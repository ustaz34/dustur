"""Servis testleri, gerçek uvicorn ile (Task 10): `hukuk_tr/servis.py` yalnız loopback'te dinleyen gerçek bir sunucuda.

Buradaki sunucular `127.0.0.1`'e (port 0 = işletim sisteminin seçtiği boş port) bağlanır; dış ağa hiçbir istek çıkmaz: kaynak istemcileri
`httpx.MockTransport`'ludur (`servis_yardimci.SahteAg`). `gercek_ag_yok` kullanılmaz çünkü loopback ad çözümlemesi gerekir.
Anahtar her testte üretilir. uvicorn, httpx, httpcore ve hukuk_tr günlükleri doğrudan dinlenir (caplog uvicorn'un `propagate=False`
günlüklerini görmez).
"""

import contextlib
import logging
import os
import re
import socket
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

import httpx
import pytest
import uvicorn
from servis_yardimci import MANIFESTLER, SahteAg, anahtar_uret, fixture, json_yanit

from hukuk_tr import http as http_modulu
from hukuk_tr import kayit, servis
from hukuk_tr.http import GUNLUK, KovaKayitDefteri
from hukuk_tr.adaptorler import yargitay

DINLENEN_GUNLUKLER = ("", "uvicorn", "uvicorn.error", "uvicorn.access", "uvicorn.asgi", "httpx", "httpcore", "hukuk_tr")
AYM_ARA = {"tip": "BireyselBasvuru", "sorgu": "kira"}


class Toplayici(logging.Handler):
    """Bir günlüğe doğrudan bağlanan kayıt toplayıcı: `(günlük adı, seviye, ileti, args, exc_info)`."""

    def __init__(self) -> None:
        super().__init__(logging.DEBUG)
        self.kayitlar: list[logging.LogRecord] = []

    def emit(self, kayit_: logging.LogRecord) -> None:
        self.kayitlar.append(kayit_)

    def metin(self) -> str:
        return "\n".join(f"{k.name}|{k.getMessage()}|{k.args}|{k.exc_text}" for k in self.kayitlar)

    def adlari(self) -> set[str]:
        return {k.name for k in self.kayitlar}


@pytest.fixture(autouse=True)
def temiz_gunlukler(monkeypatch, saat):
    """uvicorn.Config günlük kurulumu yapar ve servis uvicorn.access'i kapatır: her test sonunda eski hale döner."""
    monkeypatch.setattr(http_modulu, "KOVALAR", KovaKayitDefteri(saat=saat, uyku=saat.uyku))
    yargitay.sozluk_onbellegini_temizle()
    adlar = ("uvicorn", "uvicorn.error", "uvicorn.access", "uvicorn.asgi", "hukuk_tr")
    onceki = {ad: (logging.getLogger(ad).handlers[:], logging.getLogger(ad).level, logging.getLogger(ad).propagate, logging.getLogger(ad).disabled) for ad in adlar}
    yield
    for ad, (h, lv, yayilim, kapali) in onceki.items():
        g = logging.getLogger(ad)
        g.handlers[:], g.propagate, g.disabled = h, yayilim, kapali
        g.setLevel(lv)
    yargitay.sozluk_onbellegini_temizle()


@pytest.fixture
def ortam(monkeypatch) -> str:
    anahtar = anahtar_uret()
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", anahtar)
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ornek@ornek.test")
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(MANIFESTLER))
    for ad in ("HUKUK_TR_ORTAM", "BOZMA", "HUKUK_TR_HOST", "HUKUK_TR_PORT"):
        monkeypatch.delenv(ad, raising=False)
    return anahtar


@pytest.fixture
def ag(ortam, monkeypatch, saat) -> SahteAg:
    ag = SahteAg()
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    return ag


@contextlib.contextmanager
def sunucu(yapilandirma: uvicorn.Config, *, bekle: bool = True):
    """`yapilandirma` ile gerçek bir uvicorn sunucusunu ayrı iş parçacığında çalıştırır; `(sunucu, port)` verir."""
    s = uvicorn.Server(yapilandirma)
    cikis: list = []

    def calistir() -> None:
        try:
            s.run()
        except SystemExit as e:
            cikis.append(e.code)

    t = threading.Thread(target=calistir, daemon=True)
    t.start()
    try:
        if bekle:
            for _ in range(200):
                if s.started or not t.is_alive():
                    break
                time.sleep(0.05)
            assert s.started, f"sunucu başlamadı (çıkış: {cikis})"
            yield s, s.servers[0].sockets[0].getsockname()[1]
        else:
            t.join(30)
            yield s, cikis
    finally:
        s.should_exit = True
        t.join(15)


def servis_yapilandirmasi() -> uvicorn.Config:
    yap = servis.sunucu_yapilandirmasi()
    yap.port = 0  # boş portu işletim sistemi seçer
    return yap


@pytest.fixture
def dinle():
    toplayici = Toplayici()
    gunlukler = [logging.getLogger(ad) for ad in DINLENEN_GUNLUKLER]
    onceki_seviyeler = [g.level for g in gunlukler]
    yield toplayici
    for g, lv in zip(gunlukler, onceki_seviyeler, strict=True):
        g.removeHandler(toplayici)
        g.setLevel(lv)


def dinlemeye_basla(toplayici: Toplayici) -> None:
    """Config kurulduktan SONRA çağrılır (uvicorn kurulumda `uvicorn.access` işleyicilerini siler)."""
    for ad in DINLENEN_GUNLUKLER:
        g = logging.getLogger(ad)
        g.addHandler(toplayici)
        if ad in ("", "uvicorn", "uvicorn.error", "uvicorn.access", "uvicorn.asgi"):
            g.setLevel(logging.DEBUG)  # uvicorn günlükleri tam açıkken bile sızıntı olmamalı; httpx/httpcore/hukuk_tr üretim düzeyinde


async def _basit_asgi(scope, receive, send):
    if scope["type"] == "lifespan":
        while True:
            mesaj = await receive()
            if mesaj["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            else:
                await send({"type": "lifespan.shutdown.complete"})
                return
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"text/plain")]})
    await send({"type": "http.response.body", "body": b"tamam"})


# --- brief: uvicorn erişim günlüğü ------------------------------------------------------------------------


def test_uvicorn_erisim_gunlugu_kapali(ortam, ag, dinle):
    yap = servis_yapilandirmasi()
    assert yap.access_log is False
    dinlemeye_basla(dinle)
    with sunucu(yap) as (_, port), httpx.Client(trust_env=False, timeout=10) as c:
        yetki = {"Authorization": f"Bearer {ortam}"}
        assert c.get(f"http://127.0.0.1:{port}/v1/saglik", headers=yetki).status_code == 200
        assert c.get(f"http://127.0.0.1:{port}/v1/saglik").status_code == 401
        assert c.post(f"http://127.0.0.1:{port}/v1/yok/yok", headers=yetki, json={}).status_code == 404
    assert "uvicorn.access" not in dinle.adlari()
    for yasak in ("/v1/saglik", "GET /", "POST /", "HTTP/1.1"):
        assert yasak not in dinle.metin(), yasak  # erişim satırı (istemci adresi + istek satırı) yok


def test_kontrol_erisim_gunlugu_acikken_ayni_duzenek_satiri_yakalar(dinle):
    """Düzeneğin duyarlılığı: erişim günlüğü AÇIK bir sunucuda aynı toplayıcı istemci adresi ve istek satırını görür."""
    logging.getLogger("uvicorn.access").disabled = False
    yap = uvicorn.Config(_basit_asgi, host="127.0.0.1", port=0, access_log=True, log_level="info")
    dinlemeye_basla(dinle)
    with sunucu(yap) as (_, port), httpx.Client(trust_env=False, timeout=10) as c:
        c.get(f"http://127.0.0.1:{port}/kontrol-yolu")
    assert "uvicorn.access" in dinle.adlari() and "/kontrol-yolu" in dinle.metin()


def test_servis_uvicorn_acik_erisim_gunlugu_istense_bile_yazmaz(ortam, ag, dinle):
    """`uvicorn hukuk_tr.servis:app` (--no-access-log olmadan) biçiminde başlatılsa bile: lifespan erişim günlüğünü kapatır."""
    yap = uvicorn.Config(servis.app, host="127.0.0.1", port=0, access_log=True, log_level="info")
    logging.getLogger("uvicorn.access").disabled = False
    dinlemeye_basla(dinle)
    with sunucu(yap) as (_, port), httpx.Client(trust_env=False, timeout=10) as c:
        c.get(f"http://127.0.0.1:{port}/v1/saglik", headers={"Authorization": f"Bearer {ortam}"})
    assert "uvicorn.access" not in dinle.adlari()


# --- gerçek sunucuda kimlik, sınırlar ve günlük -------------------------------------------------------------------


def test_sunucu_yalniz_loopbackte_dinler_ve_sunucu_basligi_yok(ortam, ag):
    with sunucu(servis_yapilandirmasi()) as (s, port), httpx.Client(trust_env=False, timeout=10) as c:
        assert s.servers[0].sockets[0].getsockname()[0] == "127.0.0.1"
        r = c.get(f"http://127.0.0.1:{port}/v1/saglik", headers={"Authorization": f"Bearer {ortam}"})
        assert r.status_code == 200 and "server" not in r.headers  # server_header=False
        assert set(r.json()["kaynaklar"]) == {"aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"}


def test_gercek_http_uzerinden_kimlik_yonlendirme_ve_sinirlar(ortam, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    with sunucu(servis_yapilandirmasi()) as (_, port), httpx.Client(trust_env=False, timeout=10, base_url=f"http://127.0.0.1:{port}") as c:
        yetki = {"Authorization": f"Bearer {ortam}"}
        assert c.post("/v1/aym/ara", json=AYM_ARA).status_code == 401
        assert c.post("/v1/aym/ara", headers={"Authorization": "Bearer " + anahtar_uret()}, json=AYM_ARA).status_code == 401
        assert c.get("/v1/olmayan/yol").status_code == 401  # bilinmeyen yol da önce 401
        assert c.get("/olmayan/yol", headers=yetki).status_code == 404
        assert c.post("/v1/olmayan/yol", headers=yetki, json={}).status_code == 404
        assert c.get("/v1/aym/ara", headers=yetki).status_code == 405
        r = c.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
        assert r.status_code == 200 and r.json()["sonuc"]["ogeler"]
        # 64 KiB sınırı: Content-Length ile ve parça parça (chunked)
        assert c.post("/v1/aym/ara", headers=yetki, content=b" " * (64 * 1024 + 1)).status_code == 413
        try:
            kod = c.post("/v1/aym/ara", headers=yetki, content=(b" " * 1024 for _ in range(100))).status_code
        except httpx.TransportError:  # sunucu 413'ten sonra, istemci hâlâ yazarken bağlantıyı kapatabilir (okunmamış gövde)
            kod = 413
        assert kod == 413
        assert c.post("/v1/aym/ara", headers=yetki, content=b"{bozuk").status_code == 400


def test_gunluklerde_sorgu_metni_yok_gercek_uvicorn(ortam, ag, dinle):
    """K7, gerçek sunucuda: uvicorn, httpx, httpcore ve hukuk_tr günlükleri doğrudan dinlenir; nonce hiçbirinde geçmez."""
    nonce = "zq" + uuid.uuid4().hex[:8]
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    ag.yanit("yargitay", json_yanit(fixture("yargitay", "sentetik_arama.json")))
    yap = servis_yapilandirmasi()
    dinlemeye_basla(dinle)
    with sunucu(yap) as (_, port), httpx.Client(trust_env=False, timeout=10, base_url=f"http://127.0.0.1:{port}") as c:
        yetki = {"Authorization": f"Bearer {ortam}"}
        yanitlar = [
            c.post("/v1/aym/ara", headers=yetki, json={"tip": "BireyselBasvuru", "sorgu": nonce}),
            c.post("/v1/yargitay/ara", headers=yetki, json={"metin": nonce, "boyut": 1}),
            c.post("/v1/aym/ara", headers=yetki, json={"tip": nonce, "sorgu": nonce}),
            c.post(f"/v1/{nonce}/{nonce}?q={nonce}", headers=yetki, content=nonce.encode()),
            c.post("/v1/aym/ara", headers=yetki, content=('{"sorgu": "' + nonce).encode()),
            c.post("/v1/aym/ara", headers={"Authorization": f"Bearer {nonce}"}, json={"sorgu": nonce}),
            c.get(f"/{nonce}", headers={**yetki, "X-Zq": nonce}),
        ]
        # HTTP olmayan, nonce'lu ham bayt: uvicorn "Invalid HTTP request received" yazar ama içeriği yazmaz
        with socket.create_connection(("127.0.0.1", port), timeout=5) as ham:
            ham.sendall(f"{nonce} ??? {nonce}\r\n\r\n".encode())
            with contextlib.suppress(OSError):
                ham.recv(4096)
        time.sleep(0.2)
    assert [r.status_code for r in yanitlar] == [200, 200, 400, 404, 400, 401, 404]
    assert any("/api/kararlar" in str(i.url) and nonce in str(i.url) for _, i in ag.istekler)  # nonce kaynağa giden URL'de gerçekten var
    for r in yanitlar:
        assert nonce not in r.text and nonce not in str(dict(r.headers))
    assert nonce not in dinle.metin()
    assert ortam not in dinle.metin()
    assert "uvicorn.access" not in dinle.adlari()
    assert not [k for k in dinle.kayitlar if k.name == "httpx" or k.name == "httpcore"]  # üretim düzeyinde (WARNING) sessizdir


def test_anahtarsiz_sunucu_uvicornda_baslamaz_ve_port_acilmaz(ortam, ag, monkeypatch, dinle):
    monkeypatch.delenv("HUKUK_TR_ANAHTARI")
    yap = uvicorn.Config(servis.app, host="127.0.0.1", port=0, access_log=False, log_level="info")
    dinlemeye_basla(dinle)
    with sunucu(yap, bekle=False) as (s, cikis):
        pass
    assert s.started is False and cikis == [3]  # uvicorn: "Application startup failed. Exiting."
    assert "HUKUK_TR_ANAHTARI" in dinle.metin() and ortam not in dinle.metin()


# --- gerçek süreç: konsol betiği / python -m --------------------------------------------------------------------------


def _bos_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _temiz_ortam(**ek: str) -> dict[str, str]:
    taban = {k: v for k, v in os.environ.items() if not k.startswith("HUKUK_TR_") and k != "BOZMA"}
    return {**taban, "PYTHONIOENCODING": "utf-8", **ek}


def _konsol_betigi() -> Path | None:
    ad = "hukuk-tr.exe" if os.name == "nt" else "hukuk-tr"
    yol = Path(sys.executable).parent / ad
    return yol if yol.is_file() else None


def test_python_m_yardim_anahtar_istemeden_calisir():
    s = subprocess.run([sys.executable, "-m", "hukuk_tr.servis", "--help"], env=_temiz_ortam(), capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert s.returncode == 0 and "HUKUK_TR_ANAHTARI" in s.stdout and "uvicorn hukuk_tr.servis:app" in s.stdout


def test_konsol_betigi_yardim_ve_anahtarsiz_acilmama():
    betik = _konsol_betigi()
    if betik is None:
        pytest.skip("hukuk-tr konsol betiği kurulu değil (paket kurulmamış)")
    yardim = subprocess.run([str(betik), "--help"], env=_temiz_ortam(), capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert yardim.returncode == 0 and "HUKUK_TR_ANAHTARI" in yardim.stdout
    # EMEKLİ: bayraksız komut hiçbir şey denetlemeden ve başlatmadan çıkış 2 ile reddeder (anahtar verilmiş olsa bile)
    bayraksiz = subprocess.run(
        [str(betik)], env=_temiz_ortam(HUKUK_TR_UA_ILETISIM="a@b.test", HUKUK_TR_ANAHTARI="kisaanahtar123"), capture_output=True, text=True, encoding="utf-8", timeout=120
    )
    assert bayraksiz.returncode == 2 and "EMEKLİ" in bayraksiz.stderr and servis.EMEKLI_BAYRAGI in bayraksiz.stderr
    assert "kisaanahtar123" not in bayraksiz.stdout + bayraksiz.stderr and "hukuk-tr başlatılamadı" not in bayraksiz.stderr
    anahtarsiz = subprocess.run(
        [str(betik), servis.EMEKLI_BAYRAGI], env=_temiz_ortam(HUKUK_TR_UA_ILETISIM="a@b.test"), capture_output=True, text=True, encoding="utf-8", timeout=120
    )
    assert anahtarsiz.returncode == 2
    assert "hukuk-tr başlatılamadı" in anahtarsiz.stderr and "HUKUK_TR_ANAHTARI" in anahtarsiz.stderr
    kisa = subprocess.run(
        [str(betik), servis.EMEKLI_BAYRAGI], env=_temiz_ortam(HUKUK_TR_UA_ILETISIM="a@b.test", HUKUK_TR_ANAHTARI="kisaanahtar123"), capture_output=True, text=True, encoding="utf-8", timeout=120
    )
    assert kisa.returncode == 2 and "kisaanahtar123" not in kisa.stdout + kisa.stderr and "en az 32 bayt" in kisa.stderr


def test_hukuk_tr_sureci_loopbackte_dinler_erisim_satiri_ve_anahtar_yazmaz():
    anahtar, port = anahtar_uret(), _bos_port()
    ortam = _temiz_ortam(
        HUKUK_TR_ANAHTARI=anahtar, HUKUK_TR_UA_ILETISIM="ornek@ornek.test", HUKUK_TR_PORT=str(port), HUKUK_TR_KAYNAKLAR=str(MANIFESTLER)
    )
    surec = subprocess.Popen(
        [sys.executable, "-W", "ignore", "-m", "hukuk_tr.servis", servis.EMEKLI_BAYRAGI], env=ortam, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8"
    )
    try:
        with httpx.Client(trust_env=False, timeout=5, base_url=f"http://127.0.0.1:{port}") as c:
            yanit = None
            for _ in range(200):
                if surec.poll() is not None:
                    break
                try:
                    yanit = c.get("/v1/saglik", headers={"Authorization": f"Bearer {anahtar}"})
                    break
                except httpx.TransportError:
                    time.sleep(0.1)
            assert yanit is not None and yanit.status_code == 200, surec.poll()
            assert c.get("/v1/saglik").status_code == 401
        # loopback dışından (makinenin diğer adresi) bağlanılamaz
        try:
            diger = [a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET) if not a[4][0].startswith("127.")]
        except OSError:  # ana makine adı çözülemiyor: bu ek denetim atlanır
            diger = []
        for adres in diger[:1]:
            with pytest.raises(OSError), socket.create_connection((adres, port), timeout=2):
                pass
    finally:
        surec.terminate()
        try:
            cikti, _ = surec.communicate(timeout=15)
        except subprocess.TimeoutExpired:
            surec.kill()
            cikti, _ = surec.communicate()
    assert anahtar not in cikti
    for yasak in ("GET /v1/saglik", "HTTP/1.1"):
        assert yasak not in cikti, yasak  # uvicorn erişim satırı yok
    assert re.search(r"\d+\.\d+\.\d+\.\d+:\d+ - ", cikti) is None  # `istemci_adresi:port - "İSTEK"` biçimi yok (dinleme adresi satırı hariç)
    assert '"olay": "basladi"' in cikti and '"olay": "cevap"' in cikti  # hukuk_tr JSON günlüğü stderr'de
    assert "Uvicorn running" in cikti  # uvicorn'un kendi başlangıç iletisi duruyor


def test_host_loopback_degilse_surec_uyari_yazar_anahtar_yazmaz():
    anahtar, port = anahtar_uret(), _bos_port()
    ortam = _temiz_ortam(
        HUKUK_TR_ANAHTARI=anahtar, HUKUK_TR_UA_ILETISIM="ornek@ornek.test", HUKUK_TR_PORT=str(port), HUKUK_TR_HOST="0.0.0.0",
        HUKUK_TR_KAYNAKLAR=str(MANIFESTLER),
    )
    surec = subprocess.Popen([sys.executable, "-W", "ignore", "-m", "hukuk_tr.servis", servis.EMEKLI_BAYRAGI], env=ortam, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
    try:
        with httpx.Client(trust_env=False, timeout=5) as c:
            for _ in range(200):
                if surec.poll() is not None:
                    break
                try:
                    c.get(f"http://127.0.0.1:{port}/v1/saglik", headers={"Authorization": f"Bearer {anahtar}"})
                    break
                except httpx.TransportError:
                    time.sleep(0.1)
    finally:
        surec.terminate()
        try:
            cikti, _ = surec.communicate(timeout=15)
        except subprocess.TimeoutExpired:
            surec.kill()
            cikti, _ = surec.communicate()
    assert "loopback değil" in cikti and "0.0.0.0" in cikti
    assert anahtar not in cikti


def test_gunluk_isleyicisi_servis_surecinde_tekrar_eklenmez(ortam, ag):
    GUNLUK.handlers.clear()
    with sunucu(servis_yapilandirmasi()):
        pass
    assert len([h for h in GUNLUK.handlers if isinstance(h, logging.StreamHandler)]) == 1
