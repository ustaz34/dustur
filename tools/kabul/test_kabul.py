"""kabul.py testleri (Task 18, Step 1; son inceleme 4/5 M-11 ve 5/5 I-5 ile Cloudflare-only mimariye uyarlandı).

Hiçbir gerçek sunucuya gitmez: her test 127.0.0.1 üzerinde, rastgele portta, iş parçacıklı bir SAHTE MCP sunucusu kurar
(`FakeMCP`). Sahte sunucu şunları simüle eder: doğru ya da kaymış `tools/list`, K2 başarı/IP engeli/kaynak_aktif_degil yanıtları,
K3 kapalı kaynak kayıtları, K5/K7 için kapı bekçisinin `wrangler tail` günlüğü (iyi/kötü aralık, sızıntı var/yok). Sunucu yalnız bu dosyadaki
`Thread`/sunucu nesneleri üzerinden durdurulur (hiçbir süreç PID ya da adla öldürülmez).

K4 desenleri bu dosyada da yazılmaz (CI taraması bu dosyayı da tarar): kötü örnekler çalışma anında parçalardan kurulur.
"""

import copy
import dataclasses
import datetime as dt
import itertools
import json
import random
import re
import shutil
import socket
import sys
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kabul  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
SOZLESME = REPO / "contract" / "araclar.json"
DESENLER = REPO / ".github" / "k4-desenler.txt"
MANIFEST = Path("gateway") / "src" / "uretilen" / "manifestler.json"
TZ03 = dt.timezone(dt.timedelta(hours=3))
JETON = "tok-ZXCV-90ab-QWER"
OTURUM = "oturum-1"
SURUM = "2025-03-26"
# Kapının kendi ürettiği `karar_ara` zarfları: [Bedesten'in durumu][arşiv kolu boş mu dolu mu; `k7`: K7'nin sorgusu, AYM yanıt vermiş]. Elle yazılmaz (`gateway/test/kabul-zarflari.test.ts`).
KAPI_ZARFLARI = json.loads((Path(__file__).resolve().parent / "kapi_zarflari.json").read_text(encoding="utf-8"))
ARSIV = ("arsiv_bos", "arsiv_dolu")


# --- sahte MCP sunucusu --------------------------------------------------------------------------------------------------


def kapi_zarfi(durum: str, arsiv: str) -> dict:
    return copy.deepcopy(KAPI_ZARFLARI[durum][arsiv])


def kunye(kaynak: str, kimlik: str, link: str = "https://ornek.adalet.gov.tr/k/1", tip: str = "karar") -> dict:
    if tip == "rg":
        return {"tip": "rg", "kaynak": kaynak, "kimlik": kimlik, "tarih": "2026-12-18", "sira": 1, "baslik": "B", "url": link, "bicim": "htm", "resmi_link": link}
    if tip == "mevzuat":
        return {"tip": "mevzuat", "kaynak": kaynak, "kimlik": kimlik, "mevzuat_no": "6098", "ad": "A", "tur": "Kanun", "resmi_link": link}
    return {
        "tip": "karar", "kaynak": kaynak, "kimlik": kimlik, "tur": "YARGITAYKARARI", "mahkeme": "Yargıtay", "daire": None,
        "esas_no": "2024/1", "karar_no": "2024/2", "karar_tarihi": "2024-01-02", "resmi_link": link, "es_kimlikler": [],
    }


def zarf(durum: str = "sonuc_var", sebep: str | None = None, sonuclar: list | None = None, durumlar: list | None = None) -> dict:
    return {
        "durum": durum, "sebep": sebep, "uyari": [], "kaynak": "test", "kaynaklar_durumu": durumlar or [], "sorgu": {},
        "sorgu_yorumu": {"notlar": []}, "toplam": len(sonuclar or []), "kapsam_notu": None, "sonuclar": sonuclar or [],
        "belgeler": [], "agent_action_hint": "auto_proceed", "olcum_zamani": "2026-12-20T01:00:00+03:00",
    }


def hata_zarfi(sebep: str, kaynak: str = "bedesten") -> dict:
    return zarf("kaynak_erisilemedi", sebep, [], [{"kaynak": kaynak, "durum": "erisilemedi", "sebep": sebep, "toplam": None}])


def reddedildi(ayrinti: str | None) -> dict:
    """Bedesten'in `hiz_siniri` yanıtı. `ayrinti`: kapının notu (`jeton_yok`: bekçi sorguyu almadı; `HTTP 429`: kaynak geri çevirdi); None: kova devresi açık (kapı ayrıntı yazmaz)."""
    durum = {None: "acik_devre", "HTTP 429": "kaynak_429"}.get(ayrinti, ayrinti)
    if durum in KAPI_ZARFLARI:
        return kapi_zarfi(durum, "arsiv_bos")
    z = hata_zarfi("hiz_siniri")
    z["sorgu_yorumu"]["notlar"].append(f"ayrinti.bedesten: {ayrinti}")
    return z


def tamam(kaynak: str, n: int) -> dict:
    return {"kaynak": kaynak, "durum": "tamam", "sebep": None, "toplam": n}


def json_satir(d: dict) -> str:
    return json.dumps(d)


class _Isleyici(BaseHTTPRequestHandler):
    def log_message(self, *_a) -> None:  # sessiz
        pass

    def _yaz(self, kod: int, govde: bytes = b"", tur: str = "application/json", ek: dict | None = None) -> None:
        self.send_response(kod)
        self.send_header("Content-Type", tur)
        for ad, deger in (ek or {}).items():
            self.send_header(ad, deger)
        self.end_headers()
        self.wfile.write(govde)

    def _rpc(self, kimlik, sonuc=None, hata=None, ek=None) -> None:
        nesne = {"jsonrpc": "2.0", "id": kimlik}
        if hata is not None:
            nesne["error"] = hata
        else:
            nesne["result"] = sonuc
        if self.server.fake.sse:
            bildirim = {"jsonrpc": "2.0", "method": "notifications/message", "params": {"level": "info", "data": "x"}}
            govde = f": ping\n\nevent: message\ndata: {json.dumps(bildirim)}\n\nevent: message\ndata: {json.dumps(nesne, ensure_ascii=False)}\n\n"
            self._yaz(200, govde.encode(), "text/event-stream", ek)
        else:
            self._yaz(200, json.dumps(nesne, ensure_ascii=False).encode(), "application/json", ek)

    def do_DELETE(self) -> None:
        self.server.fake.istekler.append("DELETE")
        self._yaz(200)

    def do_POST(self) -> None:
        fake: FakeMCP = self.server.fake
        ham = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if fake.yonlendir:
            self.send_response(307)
            self.send_header("Location", "http://127.0.0.1:9/baska")
            self.end_headers()
            return
        if self.headers.get("Authorization") != f"Bearer {fake.token}":
            return self._yaz(401, b'{"error":"invalid_token"}')
        mesaj = json.loads(ham)
        yontem = mesaj.get("method")
        with fake.kilit:
            fake.istekler.append(yontem)
        if yontem == "initialize":
            return self._rpc(mesaj["id"], {"protocolVersion": SURUM, "capabilities": {"tools": {}}, "serverInfo": {"name": "sahte", "version": "0"}}, ek={"Mcp-Session-Id": OTURUM})
        if self.headers.get("Mcp-Session-Id") != OTURUM or self.headers.get("MCP-Protocol-Version") != SURUM:
            return self._yaz(400, b'{"error":"oturum"}')
        if "id" not in mesaj:  # bildirim
            return self._yaz(202)
        if yontem == "tools/list":
            return self._rpc(mesaj["id"], {"tools": fake.araclar})
        if yontem == "tools/call":
            ad, girdi = mesaj["params"]["name"], mesaj["params"].get("arguments", {})
            if fake.arac_401:  # oturum ortasında token süresi doldu
                return self._yaz(401, b'{"error":"invalid_token"}')
            if ad == fake.kesik_arac:  # başlıkları ve gövdenin ilk baytlarını yazıp takılır: istemci zaman aşımına uğrar
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", "5000")
                self.end_headers()
                self.wfile.write(b'{"jsonrpc"')
                self.wfile.flush()
                time.sleep(fake.kesik_bekleme)
                return
            with fake.kilit:
                fake.cagrilar.append((ad, copy.deepcopy(girdi)))
            if ad not in {a["name"] for a in fake.araclar}:
                return self._rpc(mesaj["id"], hata={"code": -32602, "message": "bilinmeyen araç"})
            z = fake.zarf_uret(ad, girdi)
            sonuc = {"content": [{"type": "text", "text": json.dumps(z, ensure_ascii=False)}], "structuredContent": z, "isError": False}
            if fake.metin_olarak:
                sonuc.pop("structuredContent")
            if fake.arac_hatasi:
                sonuc = {"content": [{"type": "text", "text": "Beklenmeyen hata"}], "isError": True}
            return self._rpc(mesaj["id"], sonuc)
        return self._rpc(mesaj["id"], hata={"code": -32601, "message": "yok"})


def kvkk_kunyesi(link: str) -> dict:
    """KVKK Kurul kararı künyesi: esas numarası YOKTUR (`esas_no` boş dizgi, bilerek)."""
    k = kunye("kvkk", "kvkk:2024-2196", link)
    k.update({"tur": "KVKK_KURUL_KARARI", "mahkeme": "Kişisel Verileri Koruma Kurulu", "esas_no": "", "karar_no": "2024/2196"})
    return k


KURULLAR = ["reklam", "rekabet", "spk"]
IKINCI_DILIM = ["cigm", "higm", "bilirkisilik", "arabuluculuk", "hsk", "yuksekogretim", "csgb", "rtuk", "tbb"]
"""Tur 17'nin `kurum_karari_ara` kurumları; onuncusu Uyuşmazlık Mahkemesi'dir, `karar_ara`dadır."""
IKI_B = ["tihek", "kgk", "bedk"]
VALILIKLER = ["sanliurfavalilik", "mersinvalilik", "giresunvalilik"]
BELEDIYELER = ["bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye"]
VERI_KAYNAKLARI = {
    "ab_baskanligi": "www.ab.gov.tr", "disisleri_arsiv": "dagm.mfa.gov.tr", "cte_istatistik": "cte.adalet.gov.tr", "izmir_acik_veri": "acikveri.bizizmir.com", "adana_bam": "adanabam.adalet.gov.tr",
    "ankara_bam": "rayp.adalet.gov.tr", "ankara_bim": "rayp.adalet.gov.tr", "erzurum_bam": "rayp.adalet.gov.tr", "ankara_meclis": "s.ankara.bel.tr", "hcch": "www.hcch.net", "untc": "treaties.un.org",
    "tbmm": "acikerisim.tbmm.gov.tr", "cellar": "eur-lex.europa.eu", "clout": "docs.un.org",
    "tufe": "www.tcmb.gov.tr",
}
"""`resmi_veri` kaynakları (Tur 18) ve resmî adreslerinin ana makinesi."""
TUR_34 = ["btk", "sayistay", "tcmb", "bddk"]
"""Tur 34'ün `kurum_karari_ara` kurumları; aynı turun AİHM'i (`hudoc`) `karar_ara`dadır."""
KAPALI_OLABILEN = ("uyusmazlik", "hcch")
"""Depodaki manifestte kapalı olabilen kaynaklar: vakalarını açıkken de sınayabilmek için testler onları etkin sayar (`kapali_olabilen_acik`)."""
BUTUN_KAYNAKLAR = ["bedesten", "aym", "kvkk", "resmi_gazete", "mevzuat_gov", *KURULLAR, "uyusmazlik", *IKINCI_DILIM, *IKI_B, *VALILIKLER, *BELEDIYELER, *VERI_KAYNAKLARI, *TUR_34, "hudoc"]
YOKLANANLAR = ["uyusmazlik", "rtuk", "tbb"]
YOKLAMALAR = [f"{k} (anlamsız söz)" for k in YOKLANANLAR]
KONU_YOKLAMALARI = [f"{k} (çok sözcüklü konu)" for k in ("rtuk", "tbb")]
K2_CAGRISI = len(BUTUN_KAYNAKLAR) + 3 + 2
# Kurum → (belgenin numarası, resmî adresin ana makinesi). Numarası `None` olan kurum belgelerine numara yazmaz.
_IKINCI_BELGELER = {
    "cigm": ("169", "cigm.adalet.gov.tr"), "higm": (None, "higm.adalet.gov.tr"), "bilirkisilik": ("2025/1", "bilirkisilik.adalet.gov.tr"), "arabuluculuk": ("2026", "adb.adalet.gov.tr"),
    "hsk": (None, "www.hsk.gov.tr"), "yuksekogretim": (None, "www.yok.gov.tr"), "csgb": ("2026-2027", "www.csgb.gov.tr"),
    "kgk": (None, "www.kgk.gov.tr"), "bedk": (None, "bedk.adalet.gov.tr"),
    "sanliurfavalilik": ("2026/5", "www.sanliurfa.gov.tr"), "mersinvalilik": ("2026/2", "www.mersin.gov.tr"), "giresunvalilik": (None, "www.giresun.gov.tr"),
    "bursabelediye": ("A002.Y.001", "www.bursa.bel.tr"), "kayseribelediye": (None, "kayseri.bel.tr"), "gaziantepbelediye": (None, "dosya.gaziantep.bel.tr"), "denizlibelediye": (None, "www2.denizli.bel.tr"),
    "tcmb": (None, "www.tcmb.gov.tr"),
    "btk": ("2026/DK-YED/289", "www.btk.gov.tr"),
    "bddk": ("11601", "www.bddk.org.tr"),
}


def ikinci_dilim_kunyesi(kurum: str, link: str | None) -> dict:
    """RTÜK, Barolar Birliği ve TİHEK kararı `karar`dır (RTÜK ile TİHEK'in esas numarası yoktur), öbürleri `kurum_belgesi`dir."""
    if kurum in ("rtuk", "tbb", "tihek"):
        no, esas, adres = {"rtuk": ("2026/45-5", "", "https://www.rtuk.gov.tr/ust-kurul-kararlari/sentetik"), "tbb": ("2026/907", "2026/115", "https://www.barobirlik.org.tr/disiplin-kararlari/1"),
                          "tihek": ("2026/95", "", "https://www.tihek.gov.tr/public/images/kararlar/sentetik.pdf")}[kurum]
        return {**kunye(kurum, f"{kurum}:{no.replace('/', '-')}", link or adres), "tur": "SENTETIK_KARAR", "mahkeme": "Sentetik Kurul", "esas_no": esas, "karar_no": no}
    sayi, host = _IKINCI_BELGELER[kurum]
    return {
        "tip": "kurum_belgesi", "kaynak": kurum, "kimlik": f"{kurum}:{'b202610081201' if sayi is None else sayi.replace('/', '-')}", "kurum": "Sentetik Kurum", "tur": "BELGE", "sayi": sayi, "tarih": None,
        "baslik": "Sentetik belge", "metin_durumu": "acilabilir", "resmi_link": link or f"https://{host}/sentetik.pdf", "tr_uri": None,
    }


def kurum_kunyesi(kurum: str, link: str | None) -> dict:
    """İlk üç kurulun `kurum_karari_ara` künyesi: Rekabet kararı `karar`dır (esas numarası boş), Reklam Kurulu ve SPK bülteni `kurum_belgesi`dir."""
    if kurum == "sayistay":  # daire kararında esas numarası yoktur
        k = kunye("sayistay", "sayistay:k1", link or "https://www.sayistay.gov.tr/KararlarDaire/Detay/1")
        return {**k, "tur": "SENTETIK_KARAR", "mahkeme": "Sayıştay", "esas_no": "", "karar_no": "1"}
    if kurum in (*IKINCI_DILIM, *IKI_B, *VALILIKLER, *BELEDIYELER, *TUR_34):
        return ikinci_dilim_kunyesi(kurum, link)
    if kurum == "rekabet":
        k = kunye("rekabet", "rekabet:26-40-1108-475", link or "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501")
        return {**k, "tur": "REKABET_KURULU_KARARI", "mahkeme": "Rekabet Kurulu", "esas_no": "", "karar_no": "26-40/1108-475"}
    sayi, ad, adres = {"reklam": ("374", "Reklam Kurulu", "https://ticaret.gov.tr/data/sentetik/374.pdf"), "spk": ("2026/92", "Sermaye Piyasası Kurulu", "https://spk.gov.tr/data/sentetik/2026-92.pdf")}[kurum]
    return {
        "tip": "kurum_belgesi", "kaynak": kurum, "kimlik": f"{kurum}:{sayi.replace('/', '-')}", "kurum": ad, "tur": "BULTEN", "sayi": sayi, "tarih": None,
        "baslik": f"{sayi} sayılı bülten", "metin_durumu": "acilabilir", "resmi_link": link or adres, "tr_uri": None,
    }


def veri_kunyesi(kaynak: str, link: str | None) -> dict:
    return {
        "tip": "resmi_veri", "kaynak": kaynak, "kimlik": f"{kaynak}:24", "kurum": "Sentetik Kurum", "veri_turu": "istatistik", "tarih": None, "baslik": "Sentetik öge", "metin_durumu": "verilmiyor",
        "resmi_link": link or f"https://{VERI_KAYNAKLARI[kaynak]}/sentetik.pdf", "bilgi": {},
    }


def kapali_zarfi(kurum: str, sebep: str) -> dict:
    """Kapalı kaynak kaydı: kapı kaynağa HİÇ gitmeden manifestten yanıtlar (`kapsam_notu: kaynak_kapali`)."""
    z = hata_zarfi(sebep, kurum)
    z["kapsam_notu"] = "kaynak_kapali"
    return z


class _Sunucu(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # standart kütüphanede 5'tir: K5'in aynı anda açtığı 20 bağlantı, sunucu yetişemezse düşerdi


class FakeMCP:
    def __init__(self, *, sse: bool = False) -> None:
        self.token = JETON
        self.sse = sse
        self.yonlendir = False
        self.metin_olarak = False
        self.arac_401 = False
        self.arac_hatasi = False
        self.kesik_arac: str | None = None
        self.kesik_bekleme = 3.0
        self.araclar = json.loads(SOZLESME.read_text(encoding="utf-8"))["araclar"]
        self.istekler: list[str] = []
        self.cagrilar: list[tuple[str, dict]] = []
        self.kilit = threading.Lock()
        # K2
        self.k2_hatalar: dict[str, str] = {}  # kaynak → sebep
        self.k2_link: str | None = None
        self.k2_yanlis_kaynak = False  # aym sorgusuna yalnız bedesten künyesi gelir (hedef kaynak künyesiz)
        self.k2_eksik_alan: str | None = None  # her künyeden bu alan silinir
        self.k2_aktif_degil: set[str] = set()  # manifestte `olculecek` kaynaklar: kapı kaynak_aktif_degil döner
        self.k2_plan_disi: set[str] = set()  # kapının plana almadığı kaynaklar: künye de `kaynaklar_durumu` satırı da yok
        self.k2_notlar: list = []  # her K2 zarfının `sorgu_yorumu.notlar`ına eklenir
        self.k2_uyarilar: dict[str, list[str]] = {}  # kaynak → o kaynağa sorulan K2 zarfının uyarıları
        self.aramayi_yok_sayan: set[str] = set()  # anlamsız söze de listesini döndüren kaynaklar
        self.konu_basligi: dict[str, str | None] = {}  # kaynak → çok sözcüklü konuya gelen ilk kararın konusu; yoksa aranan konu
        # K3: kapalı kaynak kayıtları (kapı manifestten yanıtlar); sırayla verilecek zarflar (doluysa her araç çağrısı sıradakini alır)
        self.kapali: dict[str, str] = {"gib": "izin_bekliyor", "kik": "kaynak_aktif_degil", "seddk": "tls"}
        self.k3_zarflari: list[dict] = []
        # K5 / K7 kapı günlüğü (wrangler tail) simülasyonu
        self.tail: Path | None = None
        self.aralik: float | None = None  # None: şimdiki zaman; sayı: sentetik aralıklı zaman damgası
        jeton = json.loads((REPO / MANIFEST).read_text(encoding="utf-8"))["kaynaklar"]["bedesten"]["hiz"]["jeton"]
        self.jeton: tuple[int, float] | None = (jeton["kapasite"], jeton["dolum_sn"])  # sentetik aralıkta bekçinin jeton kovası, manifestteki değerlerle; None: kova yok
        self.log_azami = 11  # kapı bekçisi 1 uçuş + 10 kuyruk geçirir; kalanı kaynağa gitmeden hiz_siniri döner
        # Bedesten sorgularının yanıtı `KAPI_ZARFLARI`ndandır:
        self.yanit = "tamam"  # kaynağa gönderilen sorgununki
        self.ret = "jeton_yok"  # bekçinin göndermediği sorgununki
        self.arsiv = "arsiv_bos"  # `arsiv_dolu`: arşiv her sorguya sonuç verir
        self.kaynak_429: int | None = None  # bu sıradaki (0'dan) gönderime kaynak 429 verir: devre açılır, sırada bekleyenler gönderilmeden döner
        self.ret_gecikmesi = 0.0
        self.sizdir_tail = False
        self.tail_canli = False  # True: tail'e bekçi `gonderildi` olayları (wrangler tail --format json biçimi) yazılır
        self.tail_dusur: set[int] = set()  # `wrangler tail`in teslim etmediği gönderimlerin sırası (0'dan)
        self._anlar: list[float] = []  # bekçinin gönderim anları
        self.sunucu = _Sunucu(("127.0.0.1", 0), _Isleyici)
        self.sunucu.fake = self
        self.is_parcacigi = threading.Thread(target=self.sunucu.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
        self.is_parcacigi.start()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.sunucu.server_address[1]}/mcp"

    def kapat(self) -> None:
        self.sunucu.shutdown()
        self.sunucu.server_close()
        self.is_parcacigi.join(timeout=5)

    # --- araç yanıtları

    def _sonraki_an(self) -> float | None:
        """Bekçinin sıradaki `ara` gönderiminin sentetik anı (`kilit` altında). None: kapı sorguyu almaz (kuyruk dolu ya da 45 sn içinde başlayamaz)."""
        n = len(self._anlar)
        if n >= self.log_azami:
            return None
        if n == 0:
            return time.time()
        an = self._anlar[-1] + self.aralik
        if self.jeton is not None:  # i. gönderimden bu yana n - i + 1 gönderim olur: kapasiteyi aşan her biri i'den sonra tam bir dolum ister
            kapasite, dolum = self.jeton
            an = max(an, *(onceki + (n - i + 1 - kapasite) * dolum for i, onceki in enumerate(self._anlar)))
        return an if an - self._anlar[0] <= 45 else None

    def _bekci(self, girdi: dict) -> str:
        """Bedesten sorgusunun kapıdaki sonu (`KAPI_ZARFLARI` anahtarı); gönderilen sorgu (tail yazılıyorsa) bekçinin günlüğüne düşer."""
        if self.tail is None:
            return self.yanit
        with self.kilit:
            n = len(self._anlar)
            an = time.time() if self.aralik is None else self._sonraki_an()
            if an is None:
                return self.ret
            self._anlar.append(an)
            if self.kaynak_429 is not None and n > self.kaynak_429:
                return "acik_devre"
            with self.tail.open("a", encoding="utf-8") as f:
                if self.sizdir_tail:
                    f.write(f"(log) sorgu={girdi.get('metin')}\n")
                if self.tail_canli and n not in self.tail_dusur:
                    f.write(_tail_satirlari([dt.datetime.fromtimestamp(an, TZ03)]))
                if n == self.kaynak_429:
                    f.write(_devre_satiri(dt.datetime.fromtimestamp(an + 0.4, TZ03)))
        return self.yanit if n != self.kaynak_429 else "kaynak_429"

    def zarf_uret(self, ad: str, girdi: dict) -> dict:
        with self.kilit:
            if self.k3_zarflari:
                return self.k3_zarflari.pop(0)
        if ad == "karar_ara" and girdi.get("mahkeme_duzeyi") not in (["anayasa"], ["uyusmazlik"], ["aihm"]):
            durum = self._bekci(girdi)
            if durum == self.ret:
                time.sleep(self.ret_gecikmesi)
            if str(girdi.get("metin", "")).startswith("zq"):  # K7: sonuç beklenmeyen sorgu
                return kapi_zarfi("bos" if durum == "tamam" else durum, "k7")
            if durum != "tamam" or (self.tail is not None and girdi.get("bedesten_turler")):
                return kapi_zarfi(durum, self.arsiv)
        return self._k2(ad, girdi)

    def _k2(self, ad: str, girdi: dict) -> dict:
        z = self._k2_zarfi(ad, girdi)
        z["sorgu_yorumu"]["notlar"] += self.k2_notlar
        z["uyari"] += [u for d in z["kaynaklar_durumu"] for u in self.k2_uyarilar.get(d["kaynak"], [])]
        return z

    def _k2_zarfi(self, ad: str, girdi: dict) -> dict:
        link = self.k2_link
        hatalar = self.k2_hatalar

        def bolum(kaynak: str, ornek: dict) -> tuple[list, dict | None]:
            if kaynak in self.k2_plan_disi:
                return [], None
            if kaynak in self.k2_aktif_degil:
                return [], {"kaynak": kaynak, "durum": "erisilemedi", "sebep": "kaynak_aktif_degil", "toplam": None}
            if kaynak in hatalar:
                return [], {"kaynak": kaynak, "durum": "erisilemedi", "sebep": hatalar[kaynak], "toplam": None}
            return [ornek], tamam(kaynak, 1)

        if kabul.K2_ANLAMSIZ_SOZ in (girdi.get("metin"), girdi.get("sorgu")):
            aranan = girdi.get("kurum", "uyusmazlik")
            if not {aranan} & (self.aramayi_yok_sayan | set(hatalar) | self.k2_aktif_degil):
                return zarf("sonuc_yok", None, [], [tamam(aranan, 0)])
        if ad == "karar_ara" and girdi.get("bedesten_turler"):
            s, d = bolum("bedesten", kunye("bedesten", "bedesten:1", link or "https://mevzuat.adalet.gov.tr/ictihat/1"))
            durumlar = [d]
        elif ad == "karar_ara" and girdi.get("mahkeme_duzeyi") == ["anayasa"]:
            if self.k2_yanlis_kaynak:
                s, d = bolum("bedesten", kunye("bedesten", "bedesten:1"))
            else:
                s, d = bolum("aym", kunye("aym", "aym:NormDenetimi:u", link or "https://normkararlarbilgibankasi.anayasa.gov.tr/ND/2020/1"))
            durumlar = [d]
        elif ad == "karar_ara" and girdi.get("mahkeme_duzeyi") == ["uyusmazlik"]:
            s, d = bolum("uyusmazlik", kunye("uyusmazlik", "uyusmazlik:2026-510", link or "https://kararlar.uyusmazlik.gov.tr/Uploads/2026-510.pdf"))
            durumlar = [d]
        elif ad == "karar_ara" and girdi.get("mahkeme_duzeyi") == ["aihm"]:
            s, d = bolum("hudoc", {**kunye("hudoc", "hudoc:001-1", link or "https://hudoc.echr.coe.int/tur?i=001-1"), "tur": "AIHM", "esas_no": "1/08"})
            durumlar = [d]
        elif ad == "kurum_karari_ara":
            kurum = girdi.get("kurum")
            if kurum in self.kapali:
                return kapali_zarfi(kurum, self.kapali[kurum])
            ornek = kvkk_kunyesi(link or "https://www.kvkk.gov.tr/Icerik/7525/Karar-Ozeti") if kurum == "kvkk" else kurum_kunyesi(kurum, link)
            if " " in girdi.get("sorgu", ""):
                ornek["daire"] = self.konu_basligi.get(kurum, f"Sentetik {girdi['sorgu'].upper()}")  # Python'un büyük harfi: `ticari` → `TICARI`
            s, d = bolum(kurum, ornek)
            durumlar = [d]
        elif ad == "resmi_veri":
            s, d = bolum(girdi["kaynak"], veri_kunyesi(girdi["kaynak"], link))
            durumlar = [d]
        elif ad == "resmi_gazete_ara":
            s, d = bolum("resmi_gazete", kunye("resmi_gazete", "rg:20261218-1", link or "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.htm", "rg"))
            durumlar = [d]
        elif ad == "mevzuat_ara":
            s1, d1 = bolum("bedesten", kunye("bedesten", "bedesten_mevzuat:1", tip="mevzuat"))
            s2, d2 = bolum("mevzuat_gov", kunye("mevzuat_gov", "mevzuat_gov:kanun.5.6098", link or "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6098&MevzuatTur=1&MevzuatTertip=5", "mevzuat"))
            s, durumlar = s1 + s2, [d1, d2]
        else:
            return zarf("sonuc_yok", None, [], [])
        durumlar = [d for d in durumlar if d is not None]
        if self.k2_eksik_alan:
            for k in s:
                k.pop(self.k2_eksik_alan, None)
        if not s:
            sebepler = [d["sebep"] for d in durumlar if d["durum"] == "erisilemedi"]
            return hata_zarfi(sebepler[0], durumlar[0]["kaynak"]) if sebepler else zarf("sonuc_yok", None, [], durumlar)
        if "kimlik" in girdi:  # açılan belgenin künyesi belgenin içindedir (gateway/src/araclar/resmi-veri.ts)
            return {**zarf("sonuc_var", None, [], durumlar), "belgeler": [{"kunye": k, "metin": "sentetik"} for k in s]}
        return zarf("sonuc_var", None, s, durumlar)


@pytest.fixture
def fake():
    sunucu = FakeMCP()
    yield sunucu
    sunucu.kapat()


@pytest.fixture(autouse=True)
def kapali_olabilen_acik(monkeypatch):
    """Testler `KAPALI_OLABILEN` kaynakları etkin sayar, depodaki manifest ne derse desin. Kapalı hâlini `_manifestli_depo(…, uyusmazlik="olculecek")` ile koşan testler sınar."""
    oku = kabul.manifest_durumu
    monkeypatch.setattr(kabul, "manifest_durumu", lambda kok, kaynak: "aktif" if Path(kok) == REPO and kaynak in KAPALI_OLABILEN else oku(kok, kaynak))


@pytest.fixture
def istemci(fake):
    i = kabul.MCPIstemci(fake.url, fake.token, zaman_asimi=10)
    i.baslat()
    yield i
    i.kapat()


@pytest.fixture(autouse=True)
def hiz_beklemeleri(monkeypatch) -> list[float]:
    """Betiğin `hiz_siniri` sonrası uzun beklemeleri: gerçekten beklenmez, kaydedilir (kısa beklemeler gerçektir). Bitmeyen yineleme testi kilitlemez, düşürür."""
    bekle, uzunlar = time.sleep, []

    def uyu(sn: float) -> None:
        if sn < 30:
            return bekle(sn)
        uzunlar.append(sn)
        assert len(uzunlar) <= 10, "yineleme bitmiyor"

    monkeypatch.setattr(kabul.time, "sleep", uyu)
    return uzunlar


def _tail_satirlari(zamanlar: list[dt.datetime], olay_adi: str = "gonderildi", kova: str = "bedesten", islem: str = "ara", **alanlar) -> str:
    """`wrangler tail --format json` biçimi: iç JSON kaçışlı dizgi olarak `logs[].message[]` içinde."""
    satirlar = []
    for t in zamanlar:
        olay = {"zaman": t.isoformat(timespec="milliseconds"), "kova": kova, "kaynak": kova, "islem": islem, "olay": olay_adi, **alanlar}
        satirlar.append(json.dumps({"outcome": "ok", "logs": [{"message": [json.dumps(olay)], "level": "log"}]}))
    return "\n".join(satirlar) + "\n"


def _devre_satiri(an: dt.datetime, kova: str = "bedesten", sebep: str = "hiz_siniri") -> str:
    return _tail_satirlari([an], "devre_acildi", kova, sebep=sebep, sure_sn=120, kaynak_retry_after_sn=None)


def bos_cikti(_m: str) -> None:
    pass


# --- yardımcılar ----------------------------------------------------------------------------------------------------------


def test_derin_esit_bool_ve_sayi_ayrimi():
    assert kabul.derin_esit({"a": [1, 2.0, "x"]}, {"a": [1, 2, "x"]})
    assert not kabul.derin_esit({"a": True}, {"a": 1})
    assert not kabul.derin_esit([1, 2], [2, 1])
    assert kabul.derin_esit({"a": 1, "b": 2}, {"b": 2, "a": 1})  # anahtar sırası önemsiz


def test_ilk_fark_yolu_deger_icermez():
    a = {"properties": {"metin": {"maxLength": 250}}}
    b = {"properties": {"metin": {"maxLength": 999}}}
    yol = kabul.ilk_fark(a, b)
    assert yol == "properties.metin.maxLength"
    assert "250" not in yol and "999" not in yol


# --- MCP istemcisi --------------------------------------------------------------------------------------------------------


def test_el_sikisma_sirasi_ve_oturum(fake, istemci):
    istemci.araclari_listele()
    assert fake.istekler[:3] == ["initialize", "notifications/initialized", "tools/list"]


def test_sse_yaniti_ayristirilir():
    f = FakeMCP(sse=True)
    try:
        i = kabul.MCPIstemci(f.url, f.token, zaman_asimi=10)
        i.baslat()
        assert len(i.araclari_listele()) == len(f.araclar)
    finally:
        f.kapat()


def test_yanlis_token_401_ve_token_mesajda_yok(fake):
    i = kabul.MCPIstemci(fake.url, "yanlis-jeton-ornegi", zaman_asimi=10)
    with pytest.raises(kabul.MCPHatasi) as e:
        i.baslat()
    assert "401" in str(e.value)
    assert "yanlis-jeton-ornegi" not in str(e.value)


def test_yonlendirme_izlenmez(fake):
    fake.yonlendir = True
    i = kabul.MCPIstemci(fake.url, fake.token, zaman_asimi=10)
    with pytest.raises(kabul.MCPHatasi) as e:
        i.baslat()
    assert "307" in str(e.value) or "yönlendirme" in str(e.value)


def test_duz_http_yalniz_loopback(fake):
    with pytest.raises(kabul.MCPHatasi):
        kabul.MCPIstemci("http://ornek.invalid/mcp", "x")
    kabul.MCPIstemci(fake.url, "x")  # loopback serbest


def test_yapisal_icerik_yoksa_metinden_zarf_okunur(fake, istemci):
    fake.metin_olarak = True
    s = istemci.arac_cagir("kaynak_saglik", {})
    assert s.zarf is not None and s.zarf["durum"] == "sonuc_yok"


# --- K1 ------------------------------------------------------------------------------------------------------------------


def test_k1_gecti(istemci):
    s = kabul.k1_sozlesme(istemci, SOZLESME)
    assert s.sonuc == kabul.GECTI, s.kanit


def test_k1_kayma_kaldi_yol_ile(fake, istemci):
    fake.araclar[0]["inputSchema"]["properties"]["boyut"]["maximum"] = 7
    s = kabul.k1_sozlesme(istemci, SOZLESME)
    assert s.sonuc == kabul.KALDI
    metin = "\n".join(s.kanit)
    assert fake.araclar[0]["name"] in metin and "properties.boyut.maximum" in metin


def test_k1_eksik_ve_fazla_arac_kaldi(fake, istemci):
    silinen = fake.araclar.pop()["name"]
    fake.araclar.append({"name": "uydurma_arac", "inputSchema": {"type": "object"}})
    s = kabul.k1_sozlesme(istemci, SOZLESME)
    metin = "\n".join(s.kanit)
    assert s.sonuc == kabul.KALDI and silinen in metin and "uydurma_arac" in metin


def test_k1_bos_sozlesme_kaldi(istemci, tmp_path):
    bos = tmp_path / "araclar.json"
    bos.write_text('{"araclar": []}', encoding="utf-8")
    s = kabul.k1_sozlesme(istemci, bos)
    assert s.sonuc == kabul.KALDI and "boş" in s.ozet


# --- K2 ------------------------------------------------------------------------------------------------------------------


def test_k2_vaka_kumesi_yargitay_yok_kapali_kaynak_sorgulanmaz():
    """Yargıtay manifestte `kapali`: kapalı kaynağa sorgu atmak kabulü KALDI yapardı (son inceleme 5/5 I-5)."""
    assert [v.ad for v in kabul.K2_VAKALARI] == BUTUN_KAYNAKLAR
    for v in kabul.K2_VAKALARI:
        assert v.kaynak != "yargitay"
        assert v.girdi.get("mahkeme_duzeyi") != ["yuksek_yargi"]
    assert all(v.aktif for v in kabul.K2_VAKALARI)  # manifestte aktif olmayan kurum vakası çağrı atılmadan atlanır (`manifeste_bak`)
    assert [v.kaynak for v in kabul.K2_VAKALARI if v.manifeste_bak] == [*KURULLAR, "uyusmazlik", *IKINCI_DILIM, *IKI_B, *VALILIKLER, *BELEDIYELER, *VERI_KAYNAKLARI, *TUR_34, "hudoc"]
    assert [v.kaynak for v in kabul.K2_VAKALARI if v.yedek] == ["mevzuat_gov"]


def test_k2_vaka_kumesi_manifestle_uyumlu():
    """K2'nin `aktif` beklentisi sources/*.yaml `durum` alanıyla birebir: kayma (kaynak etkinleşti ya da kapandı) testte yakalanır."""
    import re as _re

    durumlar = {}
    for yol in (REPO / "sources").glob("*.yaml"):
        m = _re.search(r"^durum:\s*(\w+)", yol.read_text(encoding="utf-8"), flags=_re.MULTILINE)
        if m and yol.stem != "kapali":
            durumlar[yol.stem] = m.group(1)
    for v in kabul.K2_VAKALARI:
        if v.manifeste_bak:  # tek satırla kapatılabilir (`durum: olculecek`): vaka durumu koşarken manifestten okur
            assert durumlar[v.kaynak] in ("aktif", "olculecek"), (v.kaynak, durumlar[v.kaynak])
        else:
            assert durumlar[v.kaynak] == ("aktif" if v.aktif else "olculecek"), (v.kaynak, durumlar[v.kaynak])
    assert durumlar["yargitay"] == "kapali"
    assert {k for k, d in durumlar.items() if d == "aktif"} <= {v.kaynak for v in kabul.K2_VAKALARI}  # yeni açılan kaynak kabulün dışında kalmaz


def test_k2_kaynaklar_calisiyorsa_gecti(fake, istemci):
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert [a.ad for a in s.alt] == [*BUTUN_KAYNAKLAR, *YOKLAMALAR, *KONU_YOKLAMALARI]
    assert all(a.sonuc == kabul.GECTI for a in s.alt)
    assert s.ozet == f"{len(BUTUN_KAYNAKLAR)}/{len(BUTUN_KAYNAKLAR)} kaynak künye + resmî link döndürdü; anlamsız sözle arama yoklaması: 3/3; çok sözcüklü konu yoklaması: 2/2"
    assert [c[0] for c in fake.cagrilar] == ["karar_ara", "karar_ara", "kurum_karari_ara", "resmi_gazete_ara", "mevzuat_ara", *["kurum_karari_ara"] * 3, "karar_ara", *["kurum_karari_ara"] * (9 + 3 + 3 + 4), *["resmi_veri"] * len(VERI_KAYNAKLARI), *["kurum_karari_ara"] * len(TUR_34), "karar_ara", "karar_ara", *["kurum_karari_ara"] * 4]
    assert [c[1]["kurum"] for c in fake.cagrilar if set(c[1]) == {"kurum"}] == ["kvkk", *KURULLAR, *IKINCI_DILIM, *IKI_B, *VALILIKLER, *BELEDIYELER, *TUR_34]  # sorgusuz liste: kurum başına bir çağrı
    kanit = "\n".join(x for a in s.alt for x in a.kanit)
    assert "www.resmigazete.gov.tr" in kanit and "www.kvkk.gov.tr" in kanit  # link host'u kanıtta


def test_k2_kvkk_esas_no_bos_olabilir_ama_alan_olmalidir(fake, istemci):
    """Kurul kararlarında esas numarası yoktur (boş dizgi); alan hiç yoksa künye yine eksiktir."""
    s = kabul.k2_kaynaklar(istemci)
    assert {a.ad: a.sonuc for a in s.alt}["kvkk"] == kabul.GECTI
    fake.k2_eksik_alan = "esas_no"
    durum = {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci).alt}
    assert durum["kvkk"] == kabul.KALDI and durum["bedesten"] == kabul.KALDI and durum["rekabet"] == kabul.KALDI


def _manifestli_depo(kok: Path, **durumlar: str) -> Path:
    """Yalnız kapının manifest paketini taşıyan depo kökü; `durumlar`daki kaynakların `durum`u değiştirilmiştir."""
    paket = json.loads((REPO / MANIFEST).read_text(encoding="utf-8"))
    for kaynak, durum in {**dict.fromkeys(KAPALI_OLABILEN, "aktif"), **durumlar}.items():
        paket["kaynaklar"][kaynak]["durum"] = durum
    yol = kok / MANIFEST
    yol.parent.mkdir(parents=True)
    yol.write_text(json.dumps(paket, ensure_ascii=False), encoding="utf-8")
    return kok


def test_k2_kurul_bulteninin_tarihi_bos_olabilir(fake, istemci):
    """Eski bültenlerin tarihi listede yoktur: `tarih: null` eksik künye değildir."""
    durum = {a.ad: a for a in kabul.k2_kaynaklar(istemci).alt}
    for ad, host in (("reklam", "ticaret.gov.tr"), ("rekabet", "www.rekabet.gov.tr"), ("spk", "spk.gov.tr")):
        assert durum[ad].sonuc == kabul.GECTI, durum[ad].kanit
        assert f"{ad} künyesi: 1 (künye + resmî link tam: 1)" in "\n".join(durum[ad].kanit) and host in "\n".join(durum[ad].kanit)


def test_k2_numara_yazmayan_kurumun_belgesi_eksik_kunye_degildir(fake, istemci):
    """HSK, HİGM ve YÖK belgelerinde numara yazmaz (`sayi: null`); numara yazan kurumda boş numara eksik künyedir. Alan hiç yoksa hepsinde eksiktir."""
    durum = {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci).alt}
    assert all(durum[ad] == kabul.GECTI for ad in IKINCI_DILIM), durum
    for kurum in ("hsk", "higm", "yuksekogretim", "cigm", "csgb"):
        z = fake._k2("kurum_karari_ara", {"kurum": kurum})
        z["sonuclar"][0]["sayi"] = None
        fake.k3_zarflari = [z]
        assert kabul._k2_vaka(istemci, _k2_vakasi(kurum)).sonuc == (kabul.KALDI if kurum in ("cigm", "csgb") else kabul.GECTI), kurum
    fake.k2_eksik_alan = "sayi"
    assert kabul._k2_vaka(istemci, _k2_vakasi("hsk")).sonuc == kabul.KALDI


def test_k2_gov_tr_disindaki_resmi_adresler_manifestinkidir():
    """Ek ana makine kapının politikasındaki listeyle aynıdır ve tam adıyla geçer; soneki ya da üst alan adı geçmez."""
    from hukuk_tr import manifest as mf

    assert kabul.EK_RESMI_HOSTLAR == mf.EK_IZINLI_HOSTLAR
    assert not kabul.BAGLANTI_HOSTLARI & mf.EK_IZINLI_HOSTLAR  # yalnız bağlantı: kapı oraya istek gönderemez
    assert kabul._resmi_link_mi("https://www.barobirlik.org.tr/disiplin-kararlari/1")
    assert kabul._resmi_link_mi("https://s.ankara.bel.tr/s3/x.docx")
    for link in ("http://www.barobirlik.org.tr/x", "https://barobirlik.org.tr/x", "https://x.www.barobirlik.org.tr/x", "https://www.barobirlik.org.tr.example.com/x", "https://ankara.bel.tr/x", "https://x.bel.tr/x"):
        assert not kabul._resmi_link_mi(link), link


def test_k2_yalniz_baglantisi_verilen_adres_resmidir_ama_politikada_yoktur():
    """CLOUT özetlerinin adresi `docs.un.org`dur: bağlantısı resmî sayılır, kapı oraya istek gönderemez (izin belgesi kapsamı)."""
    from hukuk_tr import manifest as mf

    assert kabul.BAGLANTI_HOSTLARI == {"docs.un.org", "eur-lex.europa.eu"}
    assert not kabul.BAGLANTI_HOSTLARI & mf.EK_IZINLI_HOSTLAR
    assert kabul._resmi_link_mi("https://docs.un.org/A/CN.9/SER.C/ABSTRACTS/9999")
    for link in ("http://docs.un.org/x", "https://un.org/x", "https://x.docs.un.org/x", "https://undocs.org/x", "https://docs.un.org.example.com/x"):
        assert not kabul._resmi_link_mi(link), link


def test_k2_manifestte_kapali_kurul_atlanir_ve_soylenir(fake, istemci, tmp_path):
    """Tutmayan kurul tek satırla kapatılır (`durum: olculecek`): vakası çağrı atmaz, atlandığını söyler ve GECTI sayılmaz; öbürleri sürer."""
    s = kabul.k2_kaynaklar(istemci, _manifestli_depo(tmp_path, reklam="olculecek"))
    durum = {a.ad: a for a in s.alt}
    kanit = "\n".join(durum["reklam"].kanit)
    assert durum["reklam"].sonuc == kabul.DOGRULANMADI and "atlandı" in kanit and "olculecek" in kanit
    assert {"kurum": "reklam"} not in [g for _, g in fake.cagrilar]
    assert durum["rekabet"].sonuc == durum["spk"].sonuc == kabul.GECTI
    assert s.sonuc == kabul.DOGRULANMADI and "reklam" in s.ozet


def test_k2_uyusmazlik_kapaliysa_sorulmaz(fake, istemci, tmp_path):
    """Kaynak kapatılırsa betikte değişecek bir şey yoktur."""
    s = kabul.k2_kaynaklar(istemci, _manifestli_depo(tmp_path, uyusmazlik="olculecek"))
    durum = {a.ad: a.sonuc for a in s.alt}
    assert durum.pop("uyusmazlik") == durum.pop("uyusmazlik (anlamsız söz)") == kabul.DOGRULANMADI and set(durum.values()) == {kabul.GECTI}
    assert ["uyusmazlik"] not in [g.get("mahkeme_duzeyi") for _, g in fake.cagrilar]


def test_k2_kurul_manifestte_aktif_ama_kapida_kapaliysa_kaldi(fake, istemci):
    """Depodaki manifest `aktif` derken kapı `kaynak_aktif_degil` diyorsa kapı eski manifestle yayındadır."""
    fake.k2_aktif_degil = {"spk"}
    assert {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci).alt}["spk"] == kabul.KALDI


def test_k2_manifest_okunamazsa_kurul_sorulur(fake, istemci, tmp_path):
    """Yanlış --depo-koku kurulu sessizce atlatmaz."""
    assert {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci, tmp_path).alt}["reklam"] == kabul.GECTI


@pytest.fixture
def pasif_kaynaklar(monkeypatch):
    """resmi_gazete ve mevzuat_gov geri kapatılmış (`olculecek`) olsaydı: kapalı kaynak yolu bugün hiçbir gerçek vakada kullanılmıyor, geri kapatma için sınanır."""
    pasif = {"resmi_gazete", "mevzuat_gov"}
    monkeypatch.setattr(kabul, "K2_VAKALARI", tuple(dataclasses.replace(v, aktif=False, yedek=False) if v.kaynak in pasif else v for v in kabul.K2_VAKALARI))


def test_k2_yedek_kaynak_sorulmadiysa_dogrulanmadi_gecti_ya_da_kaldi_degil(fake, istemci):
    """mevzuat_ara mevzuat.gov.tr'ye yalnız Bedesten sonuç vermezse sorar: sağlıklı kapıda satırı ve künyesi yoktur. Arıza değil, kanıt da değil."""
    fake.k2_plan_disi = {"mevzuat_gov"}
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a for a in s.alt}
    assert durum["mevzuat_gov"].sonuc == kabul.DOGRULANMADI, durum["mevzuat_gov"].kanit
    assert "yedek" in "\n".join(durum["mevzuat_gov"].kanit) and "kaynak_saglik" in "\n".join(durum["mevzuat_gov"].kanit)
    assert s.sonuc == kabul.DOGRULANMADI and "mevzuat_gov" in s.ozet


def test_k2_yedek_soruldu_ama_yanit_vermediyse_kaldi(fake, istemci):
    fake.k2_plan_disi = {"mevzuat_gov"}
    fake.k2_notlar = ["yedek: mevzuat.gov.tr'den yanıt alınamadı (zaman_asimi)"]
    assert _k2_alt(istemci, "mevzuat_gov").sonuc == kabul.KALDI


def test_k2_yedek_kurali_kapinin_not_onekine_dayanir():
    kapi = (REPO / "gateway" / "src" / "araclar" / "mevzuat.ts").read_text(encoding="utf-8")
    assert f"`{kabul.YEDEK_ONEKI} mevzuat.gov.tr'den yanıt alınamadı (" in kapi


@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_olculecek_kaynaklar_dogrulanmadi_kaldi_degil(fake, istemci):
    """resmi_gazete ve mevzuat_gov manifestte `olculecek`: kapı kaynak_aktif_degil döner; bu arıza değil ama kanıt da değil → DOGRULANMADI."""
    fake.k2_aktif_degil = {"resmi_gazete", "mevzuat_gov"}
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    durum = {a.ad: a for a in s.alt}
    assert [durum[ad].sonuc for ad in ("bedesten", "aym", "kvkk")] == [kabul.GECTI] * 3
    for ad in ("resmi_gazete", "mevzuat_gov"):
        assert durum[ad].sonuc == kabul.DOGRULANMADI
        assert "olculecek" in "\n".join(durum[ad].kanit) and "kaynak_aktif_degil" in "\n".join(durum[ad].kanit)
    assert "DOGRULANMADI" in s.ozet and "resmi_gazete" in s.ozet and "mevzuat_gov" in s.ozet


def test_k2_aktif_kaynak_aktif_degil_donerse_kaldi(fake, istemci):
    """Manifestte `aktif` beklenen kaynakta kapı kaynak_aktif_degil dönerse manifest/kapı sürümü kaymıştır: KALDI (DOGRULANMADI'ya düşmez)."""
    fake.k2_aktif_degil = {"aym", "kvkk"}
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a.sonuc for a in s.alt}
    assert s.sonuc == kabul.KALDI and durum["aym"] == kabul.KALDI and durum["kvkk"] == kabul.KALDI and durum["bedesten"] == kabul.GECTI


def test_k2_olculecek_kaynak_arizasi_dogrulanmadi_sayilmaz(fake, istemci):
    """Beklenen `kaynak_aktif_degil` dışındaki bir sebep (tls, IP engeli …) gerçek arızadır: KALDI."""
    fake.k2_hatalar = {"resmi_gazete": "tls", "mevzuat_gov": "baglanti_kesildi"}
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a for a in s.alt}
    assert s.sonuc == kabul.KALDI
    assert durum["resmi_gazete"].sonuc == kabul.KALDI and "tls" in "\n".join(durum["resmi_gazete"].kanit)
    assert durum["mevzuat_gov"].sonuc == kabul.KALDI and "IP engeli" in "\n".join(durum["mevzuat_gov"].kanit)


def _kapsam_disi(kaynaklar: str) -> str:
    """Kapının pasif kaynak notu (gateway/src/araclar/mevzuat.ts, gateway/src/federasyon.ts `planNotlari`)."""
    return f"kapsam_disi: {kaynaklar}: kaynak aktif olmadığı için sorgulanmadı"


def _k2_alt(istemci, ad: str) -> "kabul.AltSonuc":
    return {a.ad: a for a in kabul.k2_kaynaklar(istemci).alt}[ad]


@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_pasif_kaynak_kapsam_disi_notuyla_dogrulanmadi(fake, istemci):
    """Canlı gözlem: kapı pasif mevzuat_gov'u plana almaz (`kaynaklar_durumu`nda satırı yok), yalnız `kapsam_disi` notunu yazar. Arıza değil, kanıt da değil."""
    fake.k2_plan_disi = {"mevzuat_gov"}
    fake.k2_notlar = [_kapsam_disi("mevzuat_gov (olculecek)")]
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a for a in s.alt}
    assert durum["mevzuat_gov"].sonuc == kabul.DOGRULANMADI, durum["mevzuat_gov"].kanit
    kanit = "\n".join(durum["mevzuat_gov"].kanit)
    assert "kapsam_disi" in kanit and "olculecek" in kanit and "sorgulanmadı" in kanit and "kabul kanıtı YOK" in kanit  # neden yazılır
    assert "KALDI sayılır" not in kanit
    assert all(durum[ad].sonuc == kabul.GECTI for ad in ("bedesten", "aym", "kvkk", "resmi_gazete"))  # not başka kaynağı etkilemez
    assert s.sonuc == kabul.DOGRULANMADI and "mevzuat_gov" in s.ozet


@pytest.mark.parametrize("kaynaklar", ["danistay (olculecek), mevzuat_gov (izin_bekliyor)", "mevzuat_gov (kapali), yargitay (kapali)"])
@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_pasif_kaynak_notu_birden_cok_kaynak_tasiyabilir(fake, istemci, kaynaklar):
    fake.k2_plan_disi = {"mevzuat_gov"}
    fake.k2_notlar = [_kapsam_disi(kaynaklar)]
    assert _k2_alt(istemci, "mevzuat_gov").sonuc == kabul.DOGRULANMADI


@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_pasif_kaynak_not_yoksa_ve_kunye_gelmediyse_kaldi(fake, istemci):
    """Kapı nedenini söylemiyorsa sessiz boşluk arızadır: «pasif» diye gizlenmez."""
    fake.k2_plan_disi = {"mevzuat_gov"}
    a = _k2_alt(istemci, "mevzuat_gov")
    assert a.sonuc == kabul.KALDI and "0 künye KALDI sayılır" in "\n".join(a.kanit)


@pytest.mark.parametrize(
    "notlar",
    [
        [_kapsam_disi("yargitay (kapali)")],  # başka kaynak
        [_kapsam_disi("eski_mevzuat_gov (olculecek), mevzuat_gov2 (olculecek)")],  # adı yalnız benzeyen kaynaklar
        ["yok_sayilan_filtre: mevzuat_gov (olculecek)"],  # başka not
        ["not: kapsam_disi: mevzuat_gov (olculecek): x"],  # önek notun başında değil
        ["kapsam_disi: başka konu: mevzuat_gov (olculecek)"],  # ad, kaynak listesinde değil açıklamada
        ["kapsam_disi: mevzuat_gov"],  # manifest durumu yazılmamış
        [None, 5, {"kapsam_disi": "mevzuat_gov (olculecek)"}],  # dizgi olmayan not
    ],
)
@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_pasif_kaynakta_yalniz_kendi_kapsam_disi_notu_sayilir(fake, istemci, notlar):
    fake.k2_plan_disi = {"mevzuat_gov"}
    fake.k2_notlar = notlar
    assert _k2_alt(istemci, "mevzuat_gov").sonuc == kabul.KALDI


def test_k2_notlar_yoksa_ya_da_bozuksa_cokmez(fake, istemci):
    vaka = next(v for v in kabul.K2_VAKALARI if v.kaynak == "mevzuat_gov")
    for yorum in (None, {}, {"notlar": None}, {"notlar": "kapsam_disi: mevzuat_gov (olculecek): x"}, "metin"):
        z = zarf("sonuc_yok", None, [], [tamam("bedesten", 0)])
        z["sorgu_yorumu"] = yorum
        fake.k3_zarflari = [z]
        a = kabul._k2_vaka(istemci, vaka)
        assert a.sonuc == kabul.KALDI and "0 künye KALDI sayılır" in "\n".join(a.kanit), yorum


@pytest.mark.parametrize("kunyeli", [False, True])
def test_k2_aktif_kaynakta_kapsam_disi_notu_kaldi(fake, istemci, kunyeli):
    """`aktif` beklenen kaynağı kapı plana almamışsa manifest/kapı sürümü kaymıştır. Künye (arşivden) gelse bile kaynak sorgulanmadığından GECTI değildir."""
    fake.k2_plan_disi = set() if kunyeli else {"aym"}
    fake.k2_notlar = [_kapsam_disi("aym (olculecek)")]
    a = _k2_alt(istemci, "aym")
    assert a.sonuc == kabul.KALDI
    kanit = "\n".join(a.kanit)
    assert "kapsam_disi" in kanit and "manifest" in kanit and "DOGRULANMADI" not in kanit


@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_pasif_kaynakta_not_varsa_kunye_kanit_sayilmaz(fake, istemci):
    """Kapı kaynağı sorgulamadığını söylüyorsa o kaynağın adını taşıyan künye canlı kanıt değildir."""
    fake.k2_notlar = [_kapsam_disi("mevzuat_gov (olculecek)")]
    assert _k2_alt(istemci, "mevzuat_gov").sonuc == kabul.DOGRULANMADI


def test_k2_kapsam_disi_notu_kapinin_yazdigi_bicimle_ayni():
    """Not biçimi kapı kaynağında değişirse K2 sessizce KALDI'ya döner: öneki ve `<kaynak> (<durum>)` biçimini kaynaktan doğrula."""
    mevzuat = (REPO / "gateway" / "src" / "araclar" / "mevzuat.ts").read_text(encoding="utf-8")
    federasyon = (REPO / "gateway" / "src" / "federasyon.ts").read_text(encoding="utf-8")
    assert f"`{kabul.KAPSAM_DISI_ONEKI}mevzuat_gov (${{govManifesti.durum}}): kaynak aktif olmadığı için sorgulanmadı`" in mevzuat
    assert f'`{kabul.KAPSAM_DISI_ONEKI}${{kesisenPasifler.map(([kimlik, man]) => `${{kimlik}} (${{man.durum}})`).join(", ")}}: kaynak aktif olmadığı için sorgulanmadı`' in federasyon


def test_k2_ip_engeli_kaldi_sebep_ile(fake, istemci):
    fake.k2_hatalar = {"aym": "baglanti_kesildi", "kvkk": "insan_dogrulamasi"}
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.KALDI
    durum = {a.ad: a for a in s.alt}
    assert durum["bedesten"].sonuc == kabul.GECTI and durum["resmi_gazete"].sonuc == kabul.GECTI
    for ad, sebep in (("aym", "baglanti_kesildi"), ("kvkk", "insan_dogrulamasi")):
        assert durum[ad].sonuc == kabul.KALDI
        metin = "\n".join(durum[ad].kanit)
        assert sebep in metin and "IP engeli" in metin


def _k2_cagrilari(fake, arac: str = "karar_ara", **alanlar) -> int:
    return sum(ad == arac and alanlar.items() <= girdi.items() for ad, girdi in fake.cagrilar)


@pytest.mark.parametrize("ayrinti", ["jeton_yok", "kuyruk_dolu", "HTTP 429", None])
def test_k2_hiz_sinirinda_60_sn_bekleyip_bir_kez_yineler(fake, istemci, hiz_beklemeleri, ayrinti):
    """Kova başka sorgularla boşalmış olabilir: bu kaynağın arızası değildir. İkinci yanıt kesindir."""
    fake.k3_zarflari = [reddedildi(ayrinti)]  # ilk K2 sorgusu (bedesten)
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert hiz_beklemeleri == [60] and _k2_cagrilari(fake, bedesten_turler=["YARGITAYKARARI"]) == 2 and len(fake.cagrilar) == K2_CAGRISI + 1
    kanit = {a.ad: "\n".join(a.kanit) for a in s.alt}
    assert "60 s beklendi" in kanit["bedesten"] and "bir kez yinelendi" in kanit["bedesten"]
    assert all("yinelendi" not in kanit[ad] for ad in ("aym", "kvkk", "resmi_gazete", "mevzuat_gov"))


def test_k2_hiz_siniri_surerse_kaldi_ve_ucuncu_kez_denenmez(fake, istemci, hiz_beklemeleri):
    fake.k3_zarflari = [reddedildi("jeton_yok"), reddedildi("jeton_yok")]
    a = _k2_alt(istemci, "bedesten")
    assert a.sonuc == kabul.KALDI
    assert hiz_beklemeleri == [60] and _k2_cagrilari(fake, bedesten_turler=["YARGITAYKARARI"]) == 2
    kanit = "\n".join(a.kanit)
    assert "hiz_siniri" in kanit and "jeton_yok" in kanit and "bir kez yinelendi" in kanit
    assert "IP engeli" not in kanit  # sorguyu kaynak değil kapının kendi sınırı geri çevirdi


def test_k2_kaynagin_kendi_hiz_siniri_ip_engeli_olabilir(fake, istemci, hiz_beklemeleri):
    fake.k2_hatalar = {"aym": "hiz_siniri"}
    a = _k2_alt(istemci, "aym")
    assert a.sonuc == kabul.KALDI and "IP engeli" in "\n".join(a.kanit)
    assert hiz_beklemeleri == [60] and _k2_cagrilari(fake, mahkeme_duzeyi=["anayasa"]) == 2


@pytest.mark.parametrize("sebep", ["baglanti_kesildi", "insan_dogrulamasi", "zaman_asimi", "http_403", "tls"])
def test_k2_baska_sebepte_beklemez(fake, istemci, hiz_beklemeleri, sebep):
    fake.k2_hatalar = {"bedesten": sebep, "kvkk": sebep}
    durum = {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci).alt}
    assert durum["bedesten"] == durum["kvkk"] == kabul.KALDI
    assert hiz_beklemeleri == [] and len(fake.cagrilar) == K2_CAGRISI


@pytest.mark.usefixtures("pasif_kaynaklar")
def test_k2_plan_disi_kaynak_icin_beklemez(fake, istemci, hiz_beklemeleri):
    """`mevzuat_ara`nın Bedesten kolu hız sınırındadır ama vaka mevzuat_gov'u sınar; kapı onu zaten sorgulamıyor."""
    fake.k2_plan_disi = {"mevzuat_gov"}
    fake.k2_notlar = [_kapsam_disi("mevzuat_gov (olculecek)")]
    fake.k2_hatalar = {"bedesten": "hiz_siniri"}
    durum = {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci).alt}
    assert durum["mevzuat_gov"] == kabul.DOGRULANMADI and durum["bedesten"] == kabul.KALDI
    assert _k2_cagrilari(fake, "mevzuat_ara") == 1 and hiz_beklemeleri == [60]  # yalnız bedesten vakası


def test_k2_kunye_geldiyse_kismi_hiz_siniri_icin_beklemez(fake, istemci, hiz_beklemeleri):
    vaka = next(v for v in kabul.K2_VAKALARI if v.kaynak == "aym")
    link = "https://normkararlarbilgibankasi.anayasa.gov.tr/ND/2020/1"
    fake.k3_zarflari = [zarf("sonuc_var", None, [kunye("aym", "aym:NormDenetimi:u", link)], [tamam("aym", 1), _erisilemedi("aym", "hiz_siniri")])]
    assert kabul._k2_vaka(istemci, vaka).sonuc == kabul.GECTI
    assert hiz_beklemeleri == [] and len(fake.cagrilar) == 1


def _k2_vakasi(kaynak: str) -> "kabul.K2Vaka":
    return next(v for v in kabul.K2_VAKALARI if v.kaynak == kaynak)


# Bedesten'in durumu → (K2'nin hükmü, 60 sn'lik bekleme sayısı)
K2_BEDESTEN = {
    "tamam": ("GECTI", 0),
    "bos": ("KALDI", 0),
    "jeton_yok": ("KALDI", 1),
    "kuyruk_dolu": ("KALDI", 1),
    "kaynak_429": ("KALDI", 1),
    "acik_devre": ("KALDI", 1),
    "tls": ("KALDI", 0),
    "arac_butcesi": ("KALDI", 0),
}


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize("durum", KAPI_ZARFLARI)
def test_k2_arsiv_ne_hukmu_ne_yinelemeyi_degistirir(fake, istemci, hiz_beklemeleri, durum, arsiv):
    """Arşiv sonuç verince zarf, Bedesten düşmüş olsa da `sonuc_var`dır ve künyeleri `kaynak: bedesten` taşır. Kaynağın çalıştığına yalnız canlı künye kanıttır."""
    beklenen, bekleme = K2_BEDESTEN[durum]
    fake.k3_zarflari = [kapi_zarfi(durum, arsiv), kapi_zarfi(durum, arsiv)]
    a = kabul._k2_vaka(istemci, _k2_vakasi("bedesten"))
    assert a.sonuc == beklenen, a.kanit
    assert hiz_beklemeleri == [60] * bekleme and len(fake.cagrilar) == 1 + bekleme
    canli = int(durum == "tamam")
    arsivden = 0 if arsiv == "arsiv_bos" else 2 - canli  # ikisi de arşivde; canlıdan da gelen karar canlı sayılır
    kanit = "\n".join(a.kanit)
    assert f"bedesten künyesi: {canli} (künye + resmî link tam: {canli})" in kanit
    assert f"arşivden gelen bedesten künyesi: {arsivden};" in kanit if arsivden else "arşivden gelen" not in kanit


def test_k2_arsivli_retten_sonra_canli_kunye_gelirse_gecti(fake, istemci, hiz_beklemeleri):
    fake.k3_zarflari = [kapi_zarfi("jeton_yok", "arsiv_dolu"), kapi_zarfi("tamam", "arsiv_dolu")]
    a = kabul._k2_vaka(istemci, _k2_vakasi("bedesten"))
    assert a.sonuc == kabul.GECTI and hiz_beklemeleri == [60] and "bir kez yinelendi" in "\n".join(a.kanit)


@pytest.mark.parametrize("vaka", kabul.K2_VAKALARI, ids=lambda v: v.ad)
@pytest.mark.parametrize("kol", ["arsiv_sicak", "arsiv_soguk", "arsiv_tohum"])
def test_k2_arsiv_kunyesi_hicbir_kaynakta_kanit_degildir(fake, istemci, vaka, kol):
    """Kaynak yanıt vermedi, künyesi arşivden geldi: aktif kaynak KALDI, henüz aktif olmayan DOGRULANMADI."""
    z = fake._k2(vaka.arac, vaka.girdi)
    for k in [*z["sonuclar"], *(b["kunye"] for b in z["belgeler"])]:  # kimlikle açılan belgenin künyesi `belgeler`dedir (hcch)
        k["kaynak_kolu"] = kol
    z["kaynaklar_durumu"] = [_erisilemedi(vaka.kaynak, "zaman_asimi" if vaka.aktif else "kaynak_aktif_degil"), tamam("arsiv", 1)]
    fake.k3_zarflari = [z]
    a = kabul._k2_vaka(istemci, vaka)
    assert a.sonuc == (kabul.KALDI if vaka.aktif else kabul.DOGRULANMADI), a.kanit
    assert f"arşivden gelen {vaka.kaynak} künyesi: 1;" in "\n".join(a.kanit)


@pytest.mark.parametrize("vaka", kabul.K2_VAKALARI, ids=lambda v: v.ad)
@pytest.mark.parametrize("kol", [None, "canli"])
def test_k2_kaynak_kolu_bos_ya_da_canliysa_kunye_kanittir(fake, istemci, vaka, kol):
    z = fake._k2(vaka.arac, vaka.girdi)
    for k in z["sonuclar"]:
        k["kaynak_kolu"] = kol
    fake.k3_zarflari = [z]
    assert kabul._k2_vaka(istemci, vaka).sonuc == kabul.GECTI


def test_k2_arsiv_kunyesinin_eksigi_canli_kunyeye_yazilmaz(fake, istemci):
    """Eksik alan uyarısı ve link denetimi yalnız canlı künyeye bakar; canlı künye bozuksa arşivinki onu kurtarmaz."""
    canli, arsivden = 0, 1
    for bozuk, beklenen in ((arsivden, kabul.GECTI), (canli, kabul.KALDI)):
        z = kapi_zarfi("tamam", "arsiv_dolu")
        z["sonuclar"][bozuk]["resmi_link"] = "https://ornek.invalid/1"
        fake.k3_zarflari = [z]
        a = kabul._k2_vaka(istemci, _k2_vakasi("bedesten"))
        assert a.sonuc == beklenen and "UYARI" not in "\n".join(a.kanit), a.kanit
        assert ("ornek.invalid" in "\n".join(a.kanit)) == (bozuk == canli), a.kanit  # link host'ları da yalnız canlı künyenindir


def test_kaynak_kolu_degerleri_kapi_kaynagiyla_ayni():
    """Kapıya yeni bir canlı kol eklenirse betik onu sessizce arşiv sayar ve çalışan kaynağa KALDI derdi."""
    kollar = re.search(r"KAYNAK_KOLLARI = \[([^\]]+)\] as const", (REPO / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8"))
    assert kollar and re.findall(r'"(\w+)"', kollar.group(1)) == ["canli", "arsiv_sicak", "arsiv_soguk", "arsiv_tohum"]


def test_k2_hedef_kaynak_yoksa_baska_kaynak_yetmez(fake, istemci):
    fake.k2_yanlis_kaynak = True  # aym sorgusuna yalnız bedesten künyesi gelir
    s = kabul.k2_kaynaklar(istemci)
    aym = {a.ad: a for a in s.alt}["aym"]
    assert aym.sonuc == kabul.KALDI and "künyesi: 0" in "\n".join(aym.kanit)


def test_k2_resmi_olmayan_link_kaldi(fake, istemci):
    fake.k2_link = "https://sahte.example.com/karar/1"
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.KALDI
    assert any(a.sonuc == kabul.KALDI and "resmî link" in "\n".join(a.kanit) for a in s.alt)


@pytest.mark.parametrize(
    "link",
    ["http://www.mevzuat.gov.tr/x", "https://evilgov.tr/x", "https://gov.tr.evil.example/x", "https://example.com/x", "ftp://x.gov.tr/a", "   ", "gov.tr"],
)
def test_k2_resmi_link_kurali_sikidir(fake, istemci, link):
    fake.k2_link = link
    s = kabul.k2_kaynaklar(istemci)
    assert s.sonuc == kabul.KALDI
    assert all(a.sonuc == kabul.KALDI for a in s.alt if a.ad not in (*YOKLAMALAR, *KONU_YOKLAMALARI)), [(a.ad, a.sonuc) for a in s.alt]  # yoklamada bağlantı denetlenmez


def test_k2_alt_alan_adli_resmi_link_gecer(fake, istemci):
    fake.k2_link = "https://alt.alan.ornek.gov.tr/k/1"
    assert kabul.k2_kaynaklar(istemci).sonuc == kabul.GECTI


@pytest.mark.parametrize("alan", ["esas_no", "mahkeme", "tur", "kimlik", "mevzuat_no", "ad", "tarih", "kurum", "baslik", "sayi", "metin_durumu", "veri_turu"])
def test_k2_kunye_zorunlu_alan_eksikse_kaldi(fake, istemci, alan):
    fake.k2_eksik_alan = alan
    s = kabul.k2_kaynaklar(istemci)
    karar = {"bedesten", "aym", "kvkk", "rekabet", "uyusmazlik", "rtuk", "tbb", "tihek", "sayistay", "hudoc"}
    veri = set(VERI_KAYNAKLARI)
    bulten = {"reklam", "spk", *IKINCI_DILIM, *IKI_B, *VALILIKLER, *BELEDIYELER, *TUR_34} - karar  # bültenin tarihi boş olabilir: kaynak yazmıyorsa uydurulmaz
    etkilenen = {"esas_no": karar, "mahkeme": karar, "tur": karar | bulten | {"mevzuat_gov"}, "kimlik": karar | bulten | veri | {"resmi_gazete", "mevzuat_gov"}, "mevzuat_no": {"mevzuat_gov"},
                 "ad": {"mevzuat_gov"}, "tarih": {"resmi_gazete"}, "kurum": bulten | veri, "baslik": bulten | veri, "sayi": bulten, "metin_durumu": bulten | veri, "veri_turu": veri}[alan]
    kaldi = {a.ad for a in s.alt if a.sonuc == kabul.KALDI}
    assert kaldi == etkilenen, kaldi
    assert any("künye alanı eksik" in "\n".join(a.kanit) for a in s.alt if a.ad in etkilenen)


def test_k2_tek_kaynagin_ag_istisnasi_digerlerinin_kanitini_silmez(fake):
    fake.kesik_arac = "resmi_gazete_ara"  # gövdenin yarısında takılır → zaman aşımı
    fake.kesik_bekleme = 3.0
    i = kabul.MCPIstemci(fake.url, fake.token, zaman_asimi=1)
    i.baslat()
    s = kabul.k2_kaynaklar(i)
    durum = {a.ad: a for a in s.alt}
    assert [a.ad for a in s.alt] == [*BUTUN_KAYNAKLAR, *YOKLAMALAR, *KONU_YOKLAMALARI]
    assert durum["resmi_gazete"].sonuc == kabul.KALDI and "zaman aşımı" in "\n".join(durum["resmi_gazete"].kanit)
    assert all(durum[ad].sonuc == kabul.GECTI for ad in ("bedesten", "aym", "kvkk", "mevzuat_gov"))
    assert all(durum[ad].kanit for ad in durum)


def test_k2_kanitta_sorgu_metni_yok(fake, istemci):
    s = kabul.k2_kaynaklar(istemci)
    rapor = "\n".join(s.kanit + [x for a in s.alt for x in a.kanit]).lower()
    assert "kira" not in rapor and "borçlar" not in rapor and "2026-12-18" not in rapor and "kamulaştırma" not in rapor and kabul.K2_ANLAMSIZ_SOZ not in rapor
    assert not [v.girdi["sorgu"] for v in kabul.K2_KONU_YOKLAMALARI if v.girdi["sorgu"] in rapor]


def test_k2_uygulanmamis_olabilen_sorgu_gecti_sayilmaz(fake, istemci):
    """Kapı «site aramayı uygulamamış olabilir» diyorsa (`filtre_yok_sayildi`) dönen künye aramanın çalıştığına kanıt değildir."""
    fake.k2_uyarilar = {"uyusmazlik": ["ayristirma_kaymasi_olasi", "filtre_yok_sayildi"], "bedesten": ["sonuc_tavani_kesildi"]}
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a for a in s.alt}
    assert durum["uyusmazlik"].sonuc == s.sonuc == kabul.DOGRULANMADI and "filtre_yok_sayildi" in "\n".join(durum["uyusmazlik"].kanit)
    assert durum["bedesten"].sonuc == kabul.GECTI  # başka uyarı hükmü değiştirmez
    assert "uyusmazlik" in s.ozet and f"{len(BUTUN_KAYNAKLAR) - 1}/{len(BUTUN_KAYNAKLAR)} kaynak" in s.ozet


@pytest.mark.parametrize("kaynak", YOKLANANLAR)
def test_k2_anlamsiz_soze_uyarisiz_sonuc_kaldi(fake, istemci, kaynak):
    """Site aramayı yok sayıp listesini döndürürse sorgusuz liste isteyen asıl vaka bunu göremez; yoklama görür. Kapı uyardıysa okur yanılmaz: GECTI, ama kanıt söyler."""
    ad = f"{kaynak} (anlamsız söz)"
    fake.aramayi_yok_sayan = {kaynak}
    s = kabul.k2_kaynaklar(istemci)
    durum = {a.ad: a.sonuc for a in s.alt}
    assert durum.pop(ad) == s.sonuc == kabul.KALDI and set(durum.values()) == {kabul.GECTI}
    assert ad in s.ozet and "yoklaması: 2/3" in s.ozet
    fake.k2_uyarilar = {kaynak: ["filtre_yok_sayildi"]}
    a = _k2_alt(istemci, ad)
    assert a.sonuc == kabul.GECTI and "UYARI" in "\n".join(a.kanit) and "filtre_yok_sayildi" in "\n".join(a.kanit)


def test_k2_anlamsiz_soz_yoklamasi_yanitsiz_kaldiysa_gecmez(fake, istemci, hiz_beklemeleri):
    """0 sonuç ancak kaynak yanıt verdiyse kanıttır: düşen, kapalı ya da sorulmayan kaynağın boşluğu değildir."""
    vaka = next(v for v in kabul.K2_YOKLAMALARI if v.kaynak == "rtuk")
    fake.k2_hatalar = {"rtuk": "http_503"}
    a = kabul._k2_yoklama(istemci, vaka)
    assert a.sonuc == kabul.KALDI and "http_503" in "\n".join(a.kanit)
    fake.k2_hatalar = {}
    fake.k3_zarflari = [zarf("sonuc_yok", None, [], [tamam("tbb", 0)])]
    assert kabul._k2_yoklama(istemci, vaka).sonuc == kabul.KALDI  # yanıt başka kaynağın
    fake.k3_zarflari = [hata_zarfi("hiz_siniri", "rtuk")]
    assert kabul._k2_yoklama(istemci, vaka).sonuc == kabul.GECTI and hiz_beklemeleri == [60]
    fake.arac_hatasi = True
    assert kabul._k2_yoklama(istemci, vaka).sonuc == kabul.KALDI


def test_k2_anlamsiz_soz_yoklamasinda_arsivin_yakin_sonucu_sayilmaz(fake, istemci):
    """Anlamca arama anlamsız söze de en yakın arşiv kararını verir: canlı kaynağın aramasıyla ilgisi yoktur."""
    vaka = next(v for v in kabul.K2_YOKLAMALARI if v.kaynak == "uyusmazlik")
    fake.k3_zarflari = [zarf("sonuc_var", None, [{**kunye("uyusmazlik", "uyusmazlik:2026-510"), "kaynak_kolu": "arsiv_anlam"}], [tamam("uyusmazlik", 0)])]
    assert kabul._k2_yoklama(istemci, vaka).sonuc == kabul.GECTI


def test_k2_yoklamalari_sozle_arayan_ve_aradigini_gostermeyen_kaynaklardir():
    """Söz hiçbir kaynakta geçmeyecek biçimdedir; kapalı kaynağa sorulmaz."""
    assert [v.kaynak for v in kabul.K2_YOKLAMALARI] == YOKLANANLAR and [v.ad for v in kabul.K2_YOKLAMALARI] == YOKLAMALAR
    for v in kabul.K2_YOKLAMALARI:
        assert v.manifeste_bak and kabul.K2_ANLAMSIZ_SOZ in v.girdi.values()
        assert next(a for a in kabul.K2_VAKALARI if a.kaynak == v.kaynak).arac == v.arac


@pytest.mark.parametrize("kaynak", ["rtuk", "tbb"])
def test_k2_cok_sozcuklu_konunun_ilk_karari_konuyu_tasimiyorsa_elle_bakilir(fake, istemci, kaynak):
    """Rekabet Kurulu'nun sitesi tırnaksız sorguda sözcüklerin hepsini aramıyordu (25 Aralık 2026): ilk karar konuyu taşımıyordu. Künyede görülmeyen konu kararda geçebilir: KALDI değil, ELLE."""
    ad = f"{kaynak} (çok sözcüklü konu)"
    konu = next(v for v in kabul.K2_KONU_YOKLAMALARI if v.ad == ad).girdi["sorgu"]
    ilk, son = konu.split()
    for baslik in (konu, konu.upper(), konu.replace("i", "İ").upper(), f"Radyoda {konu}na aykırılık"):
        fake.konu_basligi = {kaynak: baslik}
        assert _k2_alt(istemci, ad).sonuc == kabul.GECTI, baslik
    for baslik in (f"{ilk} tanıtım", f"{son} ve {ilk}", f"{ilk} yayın ve {son}", "", None):
        fake.konu_basligi = {kaynak: baslik}
        s = kabul.k2_kaynaklar(istemci)
        a = next(a for a in s.alt if a.ad == ad)
        kanit = "\n".join(a.kanit)
        assert a.sonuc == s.sonuc == kabul.ELLE and "çok sözcüklü konu yoklaması: 1/2" in s.ozet and f"ELLE: {ad}" in s.ozet
        assert {"rtuk": "rtuk:2026-45-5", "tbb": "tbb:2026-907"}[kaynak] in kanit and "toplam=" in kanit  # bakılacak karar


def test_k2_konu_yoklamasi_sonucsuz_ve_yanitsiz_kaldiysa_gecmez(fake, istemci):
    vaka = next(v for v in kabul.K2_KONU_YOKLAMALARI if v.kaynak == "rtuk")
    fake.k3_zarflari = [zarf("sonuc_yok", None, [], [tamam("rtuk", 0)])]
    a = kabul._k2_konu_yoklama(istemci, vaka)
    assert a.sonuc == kabul.ELLE and "hiç karar gelmedi" in "\n".join(a.kanit)
    fake.k2_hatalar = {"rtuk": "http_503"}
    a = kabul._k2_konu_yoklama(istemci, vaka)
    assert a.sonuc == kabul.KALDI and "http_503" in "\n".join(a.kanit)
    fake.arac_hatasi = True
    assert kabul._k2_konu_yoklama(istemci, vaka).sonuc == kabul.KALDI


def test_k2_konu_yoklamalari_cok_sozcukludur_ve_kapali_kaynaga_sorulmaz(fake, istemci, tmp_path):
    assert [v.ad for v in kabul.K2_KONU_YOKLAMALARI] == KONU_YOKLAMALARI
    assert all(v.manifeste_bak and len(v.girdi["sorgu"].split()) > 1 for v in kabul.K2_KONU_YOKLAMALARI)
    paket = tmp_path / kabul.MANIFEST_PAKETI
    paket.parent.mkdir(parents=True)
    paket.write_text(json.dumps({"kaynaklar": {"rtuk": {"durum": "olculecek"}, "tbb": {"durum": "olculecek"}}}), encoding="utf-8")
    durum = {a.ad: a.sonuc for a in kabul.k2_kaynaklar(istemci, tmp_path).alt}
    assert {durum[ad] for ad in KONU_YOKLAMALARI} == {kabul.DOGRULANMADI}
    assert not [g for _, g in fake.cagrilar if g.get("kurum") in ("rtuk", "tbb")]


# --- K3 ------------------------------------------------------------------------------------------------------------------


def test_k3_vaka_kumesi_kapali_kaynaklar():
    """Otomatik vakalar: manifestte kapalı kaynakların hata yolu (kaynağa istek gitmez). Kaynak ARIZASI vakaları canlıda üretilemez: ayrı liste."""
    assert {v.kurum: v.beklenen_sebep for v in kabul.K3_VAKALARI} == {"gib": "izin_bekliyor", "kik": "kaynak_aktif_degil", "seddk": "tls"}
    assert {ad for ad, _ in kabul.K3_DOGRULANMAYAN} == {"tls_ariza", "429", "captcha", "dns", "tr_isci_cevrimdisi"}
    assert all(v.girdi == {"kurum": v.kurum} for v in kabul.K3_VAKALARI)


def test_k3_vaka_kumesi_kapali_yamli_ile_uyumlu():
    """Her otomatik vakanın kurumu sources/kapali.yaml'da kayıtlı ve sebebi aynı (kayıt kayarsa kabul de kayar)."""
    import re as _re

    metin = (REPO / "sources" / "kapali.yaml").read_text(encoding="utf-8")
    kayitlar = dict(_re.findall(r"kimlik:\s*(\w+)\n\s+ad:.*\n\s+sebep:\s*(\w+)", metin))
    assert kayitlar, "kapali.yaml biçimi değişti"
    for v in kabul.K3_VAKALARI:
        assert kayitlar.get(v.kurum) == v.beklenen_sebep, (v.kurum, kayitlar.get(v.kurum))


def test_k3_kapali_kaynaklar_gecer_arizalar_dogrulanmadi(fake, istemci):
    s = kabul.k3_hata_yollari(istemci)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit  # otomatik vakalar GECTI; canlıda üretilemeyenler DOGRULANMADI: genel sonuç GECTI olamaz
    assert [(a.ad, a.sonuc) for a in s.alt[:3]] == [("izin_bekliyor", kabul.GECTI), ("kaynak_aktif_degil", kabul.GECTI), ("tls", kabul.GECTI)]
    assert {a.ad for a in s.alt if a.sonuc == kabul.DOGRULANMADI} == {"tls_ariza", "429", "captcha", "dns", "tr_isci_cevrimdisi"}
    assert fake.cagrilar == [("kurum_karari_ara", {"kurum": "gib"}), ("kurum_karari_ara", {"kurum": "kik"}), ("kurum_karari_ara", {"kurum": "seddk"})]
    assert "3/3" in s.ozet and "5 kaynak arızası" in s.ozet


def test_k3_ariza_vakalari_canli_kanit_sayilmaz(fake, istemci):
    s = kabul.k3_hata_yollari(istemci)
    for a in s.alt:
        if a.sonuc == kabul.DOGRULANMADI:
            metin = "\n".join(a.kanit)
            assert "canlıda üretilemez" in metin and "vitest" in metin and "DEĞİLDİR" in metin


def test_k3_sonuc_yok_asla_kabul_edilmez(fake, istemci):
    fake.k3_zarflari = [zarf("sonuc_yok", None, [], []) for _ in kabul.K3_VAKALARI]
    s = kabul.k3_hata_yollari(istemci)
    assert s.sonuc == kabul.KALDI
    assert all(a.sonuc == kabul.KALDI and "sonuc_yok" in "\n".join(a.kanit) for a in s.alt[:3])


def test_k3_yanlis_sebep_kaldi(fake, istemci):
    fake.k3_zarflari = [kapali_zarfi(v.kurum, "zaman_asimi") for v in kabul.K3_VAKALARI]
    s = kabul.k3_hata_yollari(istemci)
    assert s.sonuc == kabul.KALDI
    assert "zaman_asimi" in "\n".join(s.alt[0].kanit)


def test_k3_kapsam_notu_kaynak_kapali_olmali(fake, istemci):
    fake.k3_zarflari = [hata_zarfi(v.beklenen_sebep, v.kurum) for v in kabul.K3_VAKALARI]  # kapsam_notu yok
    s = kabul.k3_hata_yollari(istemci)
    assert s.sonuc == kabul.KALDI and all("kaynak_kapali" in "\n".join(a.kanit) for a in s.alt[:3])


def test_k3_kapali_kaynaktan_sonuc_gelirse_kaldi(fake, istemci):
    z = kapali_zarfi("gib", "izin_bekliyor")
    z["sonuclar"] = [kunye("gib", "gib:1")]
    fake.k3_zarflari = [z, kapali_zarfi("kik", "kaynak_aktif_degil"), kapali_zarfi("seddk", "tls")]
    s = kabul.k3_hata_yollari(istemci)
    assert s.alt[0].sonuc == kabul.KALDI and s.alt[1].sonuc == kabul.GECTI and s.sonuc == kabul.KALDI


def test_k3_arac_hatasi_kaldi(fake, istemci):
    fake.arac_hatasi = True
    s = kabul.k3_hata_yollari(istemci)
    assert s.sonuc == kabul.KALDI and all(a.sonuc == kabul.KALDI for a in s.alt[:3])


def test_k3_tr_isci_altyapisi_kaldirildi():
    """TR işçisi emekli: onay istemi, işçi yeniden başlatma talimatı ve BOZMA yok (son inceleme 4/5 M-11)."""
    for ad in ("konsol_onayi", "istem_metni", "k3_atlandi", "K3_SURE_SINIRI_SN"):
        assert not hasattr(kabul, ad), ad
    assert "bozma" not in kabul.K3Vaka.__dataclass_fields__
    kaynak = Path(kabul.__file__).read_text(encoding="utf-8")
    assert "HUKUK_TR_ORTAM" not in kaynak and "BOZMA=" not in kaynak


# --- K4 ------------------------------------------------------------------------------------------------------------------


def _depo_kur(kok: Path) -> Path:
    (kok / ".github").mkdir(parents=True)
    shutil.copy(DESENLER, kok / ".github" / "k4-desenler.txt")
    (kok / "src").mkdir()
    (kok / "src" / "temiz.py").write_text("import ssl\nctx = ssl.create_default_context()\n", encoding="utf-8")
    return kok


def test_k4_temiz_depo_gecti(tmp_path):
    kok = _depo_kur(tmp_path / "depo")
    s = kabul.k4_tarama(kok)
    assert s.sonuc == kabul.GECTI and "0 eşleşme" in "\n".join(s.kanit)


def test_k4_kotu_desen_kaldi_dosya_satir_ile(tmp_path):
    kok = _depo_kur(tmp_path / "depo")
    kotu = "ctx.verify_mode = ssl." + "CERT_" + "NONE"  # parçalı: bu dosya taramada temiz kalır
    (kok / "src" / "kotu.py").write_text("x = 1\n" + kotu + "\n", encoding="utf-8")
    (kok / "src" / "kotu2.ts").write_text("const a = { reject" + "Unauthorized: true };\n", encoding="utf-8")
    s = kabul.k4_tarama(kok)
    metin = "\n".join(s.kanit).replace("\\", "/")
    assert s.sonuc == kabul.KALDI
    assert "src/kotu.py:2" in metin and "src/kotu2.ts:1" in metin
    assert "CERT_" + "NONE" not in metin  # satır içeriği yazılmaz


def test_k4_dislanan_dizinler(tmp_path):
    """CI ile aynı dışlamalar: bağımlılık/önbellek dizinleri ve kuralı anlatan spec/plan belgeleri (superpowers); yerelde ek olarak .claude/.superpowers."""
    kok = _depo_kur(tmp_path / "depo")
    kotu = "NODE_TLS_" + "REJECT_UNAUTHORIZED=0"
    for yol in ("node_modules/x.js", ".venv/a.py", ".wrangler/b.js", ".git/hook.sh", "docs/superpowers/plan.md", ".claude/worktrees/w.py", ".superpowers/sdd/r.md"):
        p = kok / yol
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(kotu + "\n", encoding="utf-8")
    s = kabul.k4_tarama(kok)
    assert s.sonuc == kabul.GECTI, s.kanit


@pytest.mark.parametrize(
    "yol",
    ["docs/belge.md", ".github/workflows/x.yml", ".github/z.py", "src/not.md", "src/gizli.txt", "kurulum.sh", "wrangler.toml", "a.yaml", "src/x.cjs", "src/y.cts", "ayar.json", "src/Dockerfile", "Dockerfile"],
)
def test_k4_ci_kapsami_belge_is_akisi_toml_dockerfile_dahil(tmp_path, yol):
    """CI K4 taraması .md/.txt/.yml/.toml/.json/Dockerfile'ı da kapsar (son inceleme 5/5 M-6): bunlardaki ihlal KALDI."""
    kok = _depo_kur(tmp_path / "depo")
    p = kok / yol
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("NODE_TLS_" + "REJECT_UNAUTHORIZED=0\n", encoding="utf-8")
    s = kabul.k4_tarama(kok)
    assert s.sonuc == kabul.KALDI, yol
    assert yol.replace("\\", "/") in "\n".join(s.kanit).replace("\\", "/")


def test_k4_kapsam_disi_uzantilar_taranmaz(tmp_path):
    kok = _depo_kur(tmp_path / "depo")
    (kok / "src" / "ikili.bin").write_text("NODE_TLS_" + "REJECT_UNAUTHORIZED=0\n", encoding="utf-8")
    (kok / "src" / "Dockerfile.eski").write_text("NODE_TLS_" + "REJECT_UNAUTHORIZED=0\n", encoding="utf-8")
    assert kabul.k4_tarama(kok).sonuc == kabul.GECTI


def test_k4_desen_dosyasinin_kendisi_atlanir_baska_txt_atlanmaz(tmp_path):
    kok = _depo_kur(tmp_path / "depo")  # .github/k4-desenler.txt desenleri düz yazar: tarama kendini bayraklamamalı
    assert kabul.k4_tarama(kok).sonuc == kabul.GECTI
    (kok / "src" / "kopya.txt").write_text((kok / ".github" / "k4-desenler.txt").read_text(encoding="utf-8"), encoding="utf-8")
    assert kabul.k4_tarama(kok).sonuc == kabul.KALDI


def test_k4_kapsami_ci_isiyle_ayni():
    """kabul K4 ile CI K4 AYNI kapsamı taramalı: ikisi ayrışırsa 'kabul geçti, CI kırıldı' (ya da tersi) olur."""
    ci = (REPO / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    is_metni = ci.split("  k4:\n", 1)[1].split("\n  gitleaks:", 1)[0]
    include = set(re.findall(r"--include='([^']+)'", is_metni))
    dislanan = set(re.findall(r"--exclude-dir=(\S+)", is_metni))
    beklenen_include = {f"*{u}" for u in kabul.K4_UZANTILAR} | set(kabul.K4_DOSYA_ADLARI)
    assert include == beklenen_include
    assert dislanan == set(kabul.K4_DISLANAN_DIZINLER) - set(kabul.K4_YEREL_DISLANAN)
    assert f"--exclude={kabul.K4_DESEN_DOSYASI_ADI}" in is_metni


def test_k4_gercek_depo_temiz():
    """Depodaki dosyaların hiçbiri TLS doğrulamasını kapatan desen içermez (CI K4 ile aynı kapsam, aynı desen dosyası)."""
    s = kabul.k4_tarama(REPO)
    assert s.sonuc == kabul.GECTI, s.kanit


def test_k4_hic_dosya_taranmadiysa_kaldi(tmp_path):
    kok = tmp_path / "depo"
    (kok / ".github").mkdir(parents=True)
    shutil.copy(DESENLER, kok / ".github" / "k4-desenler.txt")  # taranacak kaynak dosya yok (yanlış --depo-koku)
    s = kabul.k4_tarama(kok)
    assert s.sonuc == kabul.KALDI and "hiç dosya taranmadı" in "\n".join(s.kanit)


def test_k4_desen_dosyasi_yoksa_kaldi(tmp_path):
    (tmp_path / "depo").mkdir()
    s = kabul.k4_tarama(tmp_path / "depo")
    assert s.sonuc == kabul.KALDI and "çalışamadı" in "\n".join(s.kanit)


# --- K5 ------------------------------------------------------------------------------------------------------------------


def _k5_tail(fake, tmp_path, *, canli: bool = True, aralik: float = 3.6) -> Path:
    fake.tail = tmp_path / "tail.txt"
    fake.tail.write_text("", encoding="utf-8")
    fake.tail_canli = canli
    fake.aralik = aralik
    return fake.tail


def test_sahte_sunucu_k5in_butun_baglantilarini_bekletebilir(fake):
    """K5 20 bağlantıyı aynı anda açar. Sahte sunucu yavaş bir makinede henüz hiçbirini almamışken bile hepsi kuyruğa sığmalıdır: sığmayan bağlantı düşer ve K5 «iletişim
    hatası» ile KALDI der (GitHub'da böyle oldu; standart kütüphanenin kuyruğu 5'tir)."""
    al, ac = fake.sunucu.get_request, threading.Event()
    fake.sunucu.get_request = lambda: (ac.wait(30), al())[1]
    acik: list[socket.socket] = []
    try:
        for _ in range(kabul.K5_SORGU_SAYISI):
            acik.append(socket.create_connection(fake.sunucu.server_address, timeout=2))
    except OSError as h:
        pytest.fail(f"{len(acik)} bağlantıdan sonra kuyruk doldu: {type(h).__name__}")
    finally:
        for s in acik:
            s.close()
        ac.set()


def test_k5_tail_yoksa_dogrulanmadi_ve_sorgu_atilmaz(fake, istemci):
    s = kabul.k5_hiz(istemci, None, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and fake.cagrilar == []
    kanit = "\n".join(s.kanit)
    assert "--tail-dosyasi" in kanit and "wrangler tail" in kanit and "--isci-gunlugu" not in kanit
    assert "TR işçisi" not in kanit  # işçi emekli: talimat artık işçiden söz etmez (yalnız emekli notu başka yerde)


def test_k5_imza_isci_gunlugu_yok():
    import inspect

    assert list(inspect.signature(kabul.k5_hiz).parameters) == ["istemci", "tail_dosyasi", "depo_koku", "gunluk_bekleme"]
    assert list(inspect.signature(kabul.k7_sizinti).parameters) == ["istemci", "tail_dosyasi", "depo_koku", "gunluk_bekleme"]
    for ad in ("k5_gunluk_denetle", "_gunlukte_taze_satir", "_json_satirlari", "K5_ISCI_TALIMATI"):
        assert not hasattr(kabul, ad), ad


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize("yanit", ["tamam", "bos"])
def test_k5_iyi_aralik_gecti(fake, istemci, tmp_path, yanit, arsiv):
    """Bedesten'in 0 sonuçlu yanıtı da yanıttır. Arşivin sonuç vermesi dağılımı değiştirmez."""
    tail = _k5_tail(fake, tmp_path)
    fake.yanit, fake.arsiv = yanit, arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert len(fake.cagrilar) == 20 and all(c[0] == "karar_ara" for c in fake.cagrilar)
    assert all(c[1]["bedesten_turler"] == ["YARGITAYKARARI"] for c in fake.cagrilar)
    assert len({c[1]["metin"] for c in fake.cagrilar}) == 20  # tek uçuş birleştirmesi olmasın diye hepsi farklı
    kanit = "\n".join(s.kanit)
    assert "erisilemedi/hiz_siniri/jeton_yok=13, tamam=7" in kanit  # kapıda reddedilenler ayrıntısıyla sayılır
    assert "bekçi gönderim aralıkları" in kanit and "jeton kovası" in kanit and "en çok 7" in kanit
    assert "jeton" in s.ozet


def test_k5_kotu_aralik_kaldi(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path, aralik=1.0)
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI
    assert "3,5" in "\n".join(s.kanit) and "bekçi" in "\n".join(s.kanit).lower()


def test_k5_bekci_baska_kova_ve_bozuk_satirlar_yok_sayilir(tmp_path):
    simdi = dt.datetime.now(TZ03)
    tail = tmp_path / "tail.txt"
    metin = "wrangler tail bağlandı (JSON değil)\n"
    metin += _tail_satirlari([simdi, simdi + dt.timedelta(seconds=0.5)], kova="aym")  # başka kova: yok sayılır
    metin += _tail_satirlari([simdi], olay_adi="cevap")  # başka olay
    metin += _tail_satirlari([simdi, simdi + dt.timedelta(seconds=3.6)])
    tail.write_text(metin, encoding="utf-8")
    sonuc, kanit, _ = kabul.k5_bekci_denetle(tail, simdi - dt.timedelta(seconds=5), simdi + dt.timedelta(seconds=10))
    assert sonuc == kabul.GECTI, kanit
    assert "pencerede 2 gonderildi" in kanit[0]


def test_k5_bekci_ihlal_kismi_satirla_da_kaldi(tmp_path):
    """Aralık ihlali kanıtlanmışsa satır sayısı yetersiz olsa da KALDI (kanıt yetersizliği ihlali örtmez)."""
    simdi = dt.datetime.now(TZ03)
    tail = tmp_path / "tail.txt"
    tail.write_text(_tail_satirlari([simdi, simdi + dt.timedelta(seconds=1)]), encoding="utf-8")
    sonuc, _, _ = kabul.k5_bekci_denetle(tail, simdi - dt.timedelta(seconds=5), simdi + dt.timedelta(seconds=10), en_az=20)
    assert sonuc == kabul.KALDI


def test_k5_bekci_eksik_satir_dogrulanmadi(tmp_path):
    """tail örneklemesi/gecikmesi: beklenenden az satır varsa 'aralıklar temiz' kanıt değildir → DOGRULANMADI (KALDI değil)."""
    simdi = dt.datetime.now(TZ03)
    tail = tmp_path / "tail.txt"
    tail.write_text(_tail_satirlari([simdi + dt.timedelta(seconds=4 * i) for i in range(3)]), encoding="utf-8")
    t0, t1 = simdi - dt.timedelta(seconds=1), simdi + dt.timedelta(seconds=20)
    assert kabul.k5_bekci_denetle(tail, t0, t1, en_az=3)[0] == kabul.GECTI
    sonuc, kanit, _ = kabul.k5_bekci_denetle(tail, t0, t1, en_az=11)
    assert sonuc == kabul.DOGRULANMADI and "en az 11" in "\n".join(kanit)


def test_k5_bekci_pencere_t0dan_baslar_60_sn_oncesi_degil(tmp_path):
    simdi = dt.datetime.now(TZ03)
    tail = tmp_path / "tail.txt"
    tail.write_text(_tail_satirlari([simdi - dt.timedelta(seconds=30 - 4 * i) for i in range(5)]), encoding="utf-8")  # 30..14 sn önce
    sonuc, kanit, _ = kabul.k5_bekci_denetle(tail, simdi, simdi + dt.timedelta(seconds=5))
    assert sonuc == kabul.DOGRULANMADI and "pencerede 0" in "\n".join(kanit)


def _k5_araliklarla(tmp_path, araliklar: list[float], en_az: int) -> tuple[str, list[str], str]:
    """Verilen aralıklarla (sn) `len(araliklar) + 1` gönderim satırı yazar ve denetler."""
    an = dt.datetime.now(TZ03)
    zamanlar = [an]
    for a in araliklar:
        an += dt.timedelta(seconds=a)
        zamanlar.append(an)
    tail = tmp_path / "tail.txt"
    tail.write_text(_tail_satirlari(zamanlar), encoding="utf-8")
    return kabul.k5_bekci_denetle(tail, zamanlar[0], zamanlar[-1], en_az=en_az)


@pytest.mark.parametrize(
    ("araliklar", "en_az", "beklenen"),
    [
        # Canlı gözlem: beklenen 6 satırın 5'i geldi, bütün aralıklar ≥ 3,51 sn. Kayıp satırın yeri belliyse (iki yanı ≥ 3,5 sn) hız kanıtlıdır.
        ([3.51, 3.51, 7.02, 3.51], 6, kabul.GECTI),
        ([3.51, 3.51, 3.51, 3.51], 6, kabul.DOGRULANMADI),  # kayba yer yok: ya ilk/son satır ya da gizlenmiş bir ihlal
        # sınır: kayıp satırın iki yanındaki aralık ≥ 2 × 3,5 sn
        ([3.6, 7.0, 3.6, 3.6], 6, kabul.GECTI),
        ([3.6, 6.999, 3.6, 3.6], 6, kabul.DOGRULANMADI),
        # iki kayıp: ayrı aralıklarda (7 + 7) ya da aynı aralıkta (3 × 3,5)
        ([7.0, 3.6, 7.0, 3.6, 3.6, 3.6, 3.6], 10, kabul.GECTI),
        ([7.0, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6], 10, kabul.DOGRULANMADI),
        ([10.5, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6], 10, kabul.GECTI),
        ([10.499, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6], 10, kabul.DOGRULANMADI),
        # en az %80: 10'da 8 yeter, 7 yetmez; 11'de 9 yeter, 8 yetmez (aralıklar kaybı taşısa da)
        ([14.0, 3.6, 3.6, 3.6, 3.6, 3.6], 10, kabul.DOGRULANMADI),
        ([10.5] + [3.6] * 7, 11, kabul.GECTI),
        ([14.0] + [3.6] * 6, 11, kabul.DOGRULANMADI),
        # en az 5: 5'te 4 satır %80'dir ama yetmez
        ([7.0, 3.6, 3.6], 5, kabul.DOGRULANMADI),
        # ihlal her durumda KALDI: ne satır kaybı ne geniş bir aralık onu örter
        ([7.0, 2.0, 3.6, 3.6], 6, kabul.KALDI),
        ([2.0], 11, kabul.KALDI),
        # eksik yoksa bugünkü gibi: fazla satır da sorun değil
        ([3.6] * 5, 6, kabul.GECTI),
        ([3.6] * 6, 6, kabul.GECTI),
    ],
)
def test_k5_satir_kaybina_dayanikli_ama_gevsek_degil(tmp_path, araliklar, en_az, beklenen):
    sonuc, kanit, ozet = _k5_araliklarla(tmp_path, araliklar, en_az)
    assert sonuc == beklenen, kanit
    eksik = en_az - (len(araliklar) + 1)
    if eksik > 0 and beklenen != kabul.KALDI:
        assert f"eksik satır: {eksik}" in "\n".join(kanit)  # eksik satır sayısı kanıta yazılır
        assert ozet
    elif beklenen == kabul.GECTI:
        assert "eksik satır" not in "\n".join(kanit) and ozet == ""


def test_k5_kayip_satir_ihlali_gizleyebilir_nedeni_yazilir(tmp_path):
    """Yeterli satır var ama kayba yer yok: neden, 'yeterli satır yok' değil gizlenmiş olabilecek ihlaldir."""
    sonuc, kanit, ozet = _k5_araliklarla(tmp_path, [3.6] * 4, 6)
    assert sonuc == kabul.DOGRULANMADI
    assert "gizle" in ozet and "yeterli bekçi satırı yok" not in ozet
    assert "KANIT YOK" in "\n".join(kanit) and "2 × 3,5" in "\n".join(kanit)


def test_k5_tail_bir_satir_dusurduyse_gecti_ve_eksik_yazilir(fake, istemci, tmp_path):
    """Uçtan uca: 7 gönderimin 4.'sü tail'de yok; komşu aralık 7,2 sn → GECTI, eksik satır hem kanıtta hem özette."""
    tail = _k5_tail(fake, tmp_path)
    fake.tail_dusur = {3}
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert "pencerede 6 gonderildi" in "\n".join(s.kanit) and "eksik satır: 1" in "\n".join(s.kanit)
    assert "1 satır eksik" in s.ozet


@pytest.mark.parametrize("dusen", [0, 6])
def test_k5_ilk_ya_da_son_satir_dustuyse_dogrulanmadi(fake, istemci, tmp_path, dusen):
    """Kaybın yeri gözlenemiyorsa (ilk/son satır) hız kanıtlanmış sayılmaz; özet nedeni söyler."""
    tail = _k5_tail(fake, tmp_path)
    fake.tail_dusur = {dusen}
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    assert "gizle" in s.ozet and "bekçi satırı yok" not in s.ozet
    assert "DOGRULANMADI nedeni" in "\n".join(s.kanit)


def test_k5_cok_satir_dustuyse_dogrulanmadi(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path)
    fake.tail_dusur = {1, 3}  # 7'de 5: %80'in altında (aralıklar 7,2 sn olsa da)
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "eksik satır: 2" in "\n".join(s.kanit)
    assert "yeterli bekçi satırı yok" in s.ozet


def test_k5_tail_olu_dogrulanmadi_gecti_degil(fake, istemci, tmp_path):
    """--tail-dosyasi verildi ama bekçi satırı yok (ölü/boş tail): sorgular işlense de K5 GECTI olmaz."""
    tail = _k5_tail(fake, tmp_path, canli=False)
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI
    kanit = "\n".join(s.kanit)
    assert "KANIT YOK" in kanit and "DOGRULANMADI nedeni" in kanit
    assert "bekçi satırı yok" in s.ozet


def test_k5_tail_tek_bekci_satiri_yetmez(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path, canli=False)
    tail.write_text(_tail_satirlari([dt.datetime.now(TZ03)]), encoding="utf-8")
    assert kabul.k5_hiz(istemci, tail, gunluk_bekleme=0).sonuc == kabul.DOGRULANMADI


def test_k5_eski_tail_satirlari_pencere_disinda_dogrulanmadi(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path, canli=False)
    eski = dt.datetime.now(TZ03) - dt.timedelta(hours=1)
    tail.write_text(_tail_satirlari([eski + dt.timedelta(seconds=4 * i) for i in range(5)]), encoding="utf-8")
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "pencerede 0" in "\n".join(s.kanit)


def test_k5_tum_sorgular_401_tail_dolu_olsa_da_kaldi(fake, istemci, tmp_path):
    """Token süresi doldu (401): 20 sorgunun hiçbiri kapıdan kaynağa gitmedi; tail'deki (eski K2 benzeri) aralıklı satırlar GECTI üretemez."""
    tail = _k5_tail(fake, tmp_path, canli=False)
    tail.write_text(_tail_satirlari([dt.datetime.now(TZ03) + dt.timedelta(seconds=4 * i) for i in range(4)]), encoding="utf-8")
    fake.arac_401 = True
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI
    kanit = "\n".join(s.kanit)
    assert "iletisim_hatasi=20" in kanit and "DENEY GEÇERSİZ" in kanit
    assert "HTTP 401" in kanit and "×20" in kanit and fake.token not in kanit  # hatanın türü kanıtta: «iletişim hatası» tek başına nedeni söylemez


def test_k5_arac_hatasi_varsa_asla_gecti_degil(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path)
    fake.arac_hatasi = True
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "arac_hatasi=20" in "\n".join(s.kanit)


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize("ret", ["jeton_yok", "kuyruk_dolu", "acik_devre"])
def test_k5_sorgular_kaynaga_ulasmadiysa_kaldi(fake, istemci, tmp_path, ret, arsiv):
    """Devre K5'ten önce açılmışsa bütün sorgular gönderilmeden döner; arşiv onlara yanıt verse de kapı hiçbirini kaynağa geçirmemiştir."""
    tail = _k5_tail(fake, tmp_path)
    fake.log_azami, fake.ret, fake.arsiv = 0, ret, arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and s.ozet == "sorgular kaynağa ulaşmadı", s.kanit


@pytest.mark.parametrize("arsiv", ARSIV)
def test_k5_her_sorgu_kaynakta_duserse_kaldi(fake, istemci, tmp_path, arsiv):
    tail = _k5_tail(fake, tmp_path)
    fake.yanit, fake.arsiv = "tls", arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and s.ozet == "sorgular kaynağa ulaşmadı" and "erisilemedi/tls=7" in "\n".join(s.kanit), s.kanit


def test_k5_bedesten_satiri_olmayan_yanit_kaynaga_ulasmis_sayilmaz(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path)
    z = kapi_zarfi("jeton_yok", "arsiv_dolu")
    z["kaynaklar_durumu"] = [d for d in z["kaynaklar_durumu"] if d["kaynak"] != "bedesten"]
    fake.k3_zarflari = [copy.deepcopy(z) for _ in range(20)]
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and s.ozet == "sorgular kaynağa ulaşmadı" and "bedesten_satiri_yok=20" in "\n".join(s.kanit), s.kanit


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize("sira", [6, 5, 0])
def test_k5_pencerede_devre_acildiysa_gecti_yok(fake, istemci, tmp_path, sira, arsiv):
    """Kural tutuldu ama kaynak yine 429 verdi: kovanın önlemek için konduğu şey oldu. İlk gönderim bile 429 alsa neden «kaynağa ulaşmadı» değildir."""
    tail = _k5_tail(fake, tmp_path)
    fake.kaynak_429, fake.arsiv = sira, arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    assert "devre açıldı (hiz_siniri)" in s.ozet and "ulaşmadı" not in s.ozet
    dagilim = f"erisilemedi/hiz_siniri={7 - sira}, erisilemedi/hiz_siniri/jeton_yok=13" + (f", tamam={sira}" if sira else "")
    assert dagilim in "\n".join(s.kanit)


@pytest.mark.parametrize("arsiv", ARSIV)
def test_k5_devre_acildiysa_ihlal_yine_kaldi(fake, istemci, tmp_path, arsiv):
    """429'un nedeni bekçinin jetonsuz gönderimiyse hüküm kesindir."""
    tail = _k5_tail(fake, tmp_path)
    fake.jeton, fake.log_azami, fake.kaynak_429, fake.arsiv = None, 7, 5, arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "ihlal" in s.ozet, s.kanit


def test_k5_devre_satiri_yalniz_bu_kovada_ve_pencerede_sayilir(fake, istemci, tmp_path):
    tail = _k5_tail(fake, tmp_path)
    simdi = dt.datetime.now(TZ03)
    onceki = _devre_satiri(simdi - dt.timedelta(seconds=30)) + _devre_satiri(simdi + dt.timedelta(seconds=5), kova="aym")
    tail.write_text(onceki, encoding="utf-8")
    assert kabul.k5_hiz(istemci, tail, gunluk_bekleme=0).sonuc == kabul.GECTI
    fake._anlar.clear()
    # yanıtlar kusursuz görünse de satır yeter; tanınmayan sebep rapora yazılmaz
    tail.write_text(_devre_satiri(simdi + dt.timedelta(seconds=5), sebep="x y z"), encoding="utf-8")
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "devre açıldı" in s.ozet and "x y z" not in s.ozet + "\n".join(s.kanit), s.kanit


@pytest.mark.parametrize("sebep", ["hiz_siniri", "baglanti_kesildi"])
def test_k5_jeton_kurali_olmayan_kapida_da_devre_acildiysa_gecti_yok(fake, istemci, tmp_path, sebep):
    kok = _manifest_yaz(tmp_path / "depo", jeton=None)
    tail = _k5_tail(fake, tmp_path)
    fake.jeton, fake.ret = None, "kuyruk_dolu"
    tail.write_text(_devre_satiri(dt.datetime.now(TZ03) + dt.timedelta(seconds=5), sebep=sebep), encoding="utf-8")
    s = kabul.k5_hiz(istemci, tail, depo_koku=kok, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and f"devre açıldı ({sebep})" in s.ozet and "jeton" not in s.ozet, "\n".join(s.kanit)


def test_k5_asgari_islenen_sabiti_5():
    assert kabul.K5_ASGARI_ISLENEN == 5


@pytest.mark.parametrize(
    ("islenen", "beklenen"),
    [(1, kabul.DOGRULANMADI), (2, kabul.DOGRULANMADI), (3, kabul.DOGRULANMADI), (4, kabul.DOGRULANMADI), (5, kabul.GECTI), (7, kabul.GECTI)],
)
def test_k5_islenen_yanit_asgari_sinirin_altindaysa_dogrulanmadi(fake, istemci, tmp_path, islenen, beklenen):
    """Kaynağa ulaşan yanıt sayısı < 5 ise tail kusursuz olsa bile hız eşzamanlılık altında denenmiş sayılmaz."""
    tail = _k5_tail(fake, tmp_path)
    fake.log_azami = islenen  # kapı yalnız bu kadar sorguyu kaynağa geçirir (kova K5 başlarken dolu değil); kalanı hiz_siniri/jeton_yok
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == beklenen, s.kanit
    if beklenen == kabul.DOGRULANMADI:
        assert f"yalnız {islenen} yanıt" in s.ozet or "bekçi satırı yok" in s.ozet


def test_k5_en_az_islenen_yanit_sayisina_bagli_entegrasyon(fake, istemci, tmp_path):
    """20 sorgunun 7'si işlendi ama tail'de pencerede yalnız 3 aralıklı satır var: eşik işlenen sayısına bağlı → DOGRULANMADI (eşik 2'ye inerse GECTI olurdu)."""
    tail = _k5_tail(fake, tmp_path, canli=False)
    tail.write_text(_tail_satirlari([dt.datetime.now(TZ03) + dt.timedelta(seconds=4 * i) for i in range(3)]), encoding="utf-8")
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    kanit = "\n".join(s.kanit)
    assert s.sonuc == kabul.DOGRULANMADI and "en az 7" in kanit


# --- K5: jeton kovası ------------------------------------------------------------------------------------------------------


def _manifest_yaz(kok: Path, *, kanarya_islemi: str = "ara", **jeton_degisikligi) -> Path:
    """Üretilen manifest paketinin kopyasını `kok` altına yazar; `jeton=None` alanı siler, öbür adlar Bedesten'in `hiz.jeton` alanını değiştirir. `KAPALI_OLABILEN` kaynaklar etkin sayılır."""
    paket = json.loads((REPO / MANIFEST).read_text(encoding="utf-8"))
    bedesten = paket["kaynaklar"]["bedesten"]
    bedesten["kanarya"]["islem"] = kanarya_islemi
    if jeton_degisikligi == {"jeton": None}:
        del bedesten["hiz"]["jeton"]
    else:
        bedesten["hiz"]["jeton"].update(jeton_degisikligi)
    for kaynak in KAPALI_OLABILEN:
        paket["kaynaklar"][kaynak]["durum"] = "aktif"
    (kok / MANIFEST).parent.mkdir(parents=True)
    (kok / MANIFEST).write_text(json.dumps(paket), encoding="utf-8")
    return kok


def test_jeton_siniri_manifestten_okunur(tmp_path):
    """Sınırı değiştirmek manifestte tek satırdır: betikte ikinci bir kopyası yoktur. Kanarya, manifestteki işlemi üzerinden sayılır."""
    hiz = json.loads((REPO / MANIFEST).read_text(encoding="utf-8"))["kaynaklar"]["bedesten"]["hiz"]
    s = kabul.jeton_siniri(REPO)
    assert (s.islemler, s.kapasite, s.dolum_sn) == ({"ara", "getir", "kanarya"}, hiz["jeton"]["kapasite"], hiz["jeton"]["dolum_sn"])
    assert s.azami_basari == 7  # 5 jeton + 45 sn'de 2 dolum
    s = kabul.jeton_siniri(_manifest_yaz(tmp_path / "a", kanarya_islemi="mevzuat_ara", islemler=["ara"], kapasite=3, dolum_sn=7.5))
    assert (s.islemler, s.kapasite, s.dolum_sn, s.azami_basari) == ({"ara"}, 3, 7.5, 9)  # kanaryanın işlemi listede yok
    # K5 yalnız `ara` gönderir: `ara` jeton istemiyorsa kovanın K5'e sözü yoktur
    assert kabul.jeton_siniri(_manifest_yaz(tmp_path / "b", jeton=None)) is None
    assert kabul.jeton_siniri(_manifest_yaz(tmp_path / "c", islemler=["getir"])) is None


def test_bekci_sabitleri_kapi_kaynagiyla_ayni():
    """Bekletme sınırı ve ret kodlarının listesi `bekci-reddi.ts`tedir (bekçi, kanarya ve zarf notu onu okur); bekçinin yazdığı kodlar ve betiğin tanıdıkları ondan ayrılmaz."""
    bekci, red = ((REPO / "gateway" / "src" / ad).read_text(encoding="utf-8") for ad in ("bekci.ts", "bekci-reddi.ts"))
    azami = re.search(r"BEKLEME_AZAMI_MS = ([\d_]+);", red)
    assert azami and int(azami.group(1).replace("_", "")) == kabul.BEKCI_BEKLEME_SN * 1000
    assert re.search(r'^import \{ BEKLEME_AZAMI_MS\b.*from "\./bekci-reddi";$', bekci, re.M) and "BEKLEME_AZAMI_MS =" not in bekci
    assert set(re.findall(r'basarisiz\("hiz_siniri", "(\w+)"(?: satisfies \w+)?\)', bekci)) == kabul.KAPI_RETLERI
    liste = re.search(r"BEKCI_RETLERI = \[([^\]]+)\]", red)
    # `istek_payi` toplu çağrının kendi payıdır: bekçi yazmaz, betiğin tekli çağrılarında çıkmaz; çıkarsa betik onu beklenen ret saymamalı
    assert liste and set(re.findall(r'"(\w+)"', liste.group(1))) == kabul.KAPI_RETLERI | {"istek_payi"}


def _sinir(kapasite: int = 5, dolum_sn: float = 20) -> "kabul.JetonSiniri":
    return kabul.JetonSiniri(frozenset({"ara", "getir", "kanarya"}), kapasite, dolum_sn)


def _k5_anlarla(tmp_path, anlar: list, en_az: int | None = None, sinir="varsayilan", bitis: float | None = None) -> tuple[str, list[str], str]:
    """Verilen saniyelerde (K5'in başından, öncesi eksi; `(saniye, islem)` de olur, varsayılan işlem `ara`) gönderim satırı yazar ve denetler. `en_az` verilmezse satır eksik değildir."""
    t0 = dt.datetime.now(TZ03)
    satirlar = [a if isinstance(a, tuple) else (a, "ara") for a in anlar]
    tail = tmp_path / "tail.txt"
    tail.write_text("".join(_tail_satirlari([t0 + dt.timedelta(seconds=sn)], islem=islem) for sn, islem in satirlar), encoding="utf-8")
    t1 = t0 + dt.timedelta(seconds=satirlar[-1][0] if bitis is None else bitis)
    return kabul.k5_bekci_denetle(tail, t0, t1, en_az=en_az or sum(islem == "ara" and sn >= -1 for sn, islem in satirlar), sinir=_sinir() if sinir == "varsayilan" else sinir)


# Kova doluyken 20 eşzamanlı `ara`: beş jeton 3,5 sn arayla, sonra 20 sn'de bir dolum; 45 sn içinde başlayamayan alınmaz.
PATLAMA = [0, 3.5, 7, 10.5, 14, 20, 40]


@pytest.mark.parametrize(
    ("anlar", "beklenen"),
    [
        (PATLAMA, "GECTI"),
        ([0, 3.5, 7, 10.5, 14, 17.5], "KALDI"),  # 6. jeton ancak 20. saniyede dolar; aralık kuralı (3,5 sn) bozulmadı
        # günlük payı 0,25 sn
        ([0, 3.5, 7, 10.5, 14, 19.75], "GECTI"),
        ([0, 3.5, 7, 10.5, 14, 19.74], "KALDI"),
        # harcanana kadar geçen yarım dolum kaybolmaz: 7. jeton yine 40. saniyede
        ([0, 3.5, 7, 10.5, 14, 30, 40], "GECTI"),
        ([0, 3.5, 7, 10.5, 14, 30, 39.7], "KALDI"),
        # kapasiteden fazlası birikmez
        ([0, 100, 103.5, 107, 110.5, 114, 117.5], "KALDI"),
        # `ara`, `getir` ve kanarya aynı kovadan harcar; mevzuat işlemleri harcamaz
        ([0, 3.5, 7, 10.5, (14, "getir"), (17.5, "mevzuat_ara"), 21], "GECTI"),
        ([0, 3.5, 7, 10.5, 14, (17.5, "getir")], "KALDI"),
        ([0, 3.5, (7, "getir"), (10.5, "getir"), 14, (17.5, "kanarya")], "KALDI"),
    ],
)
def test_k5_jeton_kovasi_gonderim_satirlarindan_benzetilir(tmp_path, anlar, beklenen):
    sonuc, kanit, _ = _k5_anlarla(tmp_path, anlar)
    assert sonuc == beklenen, kanit
    metin = "\n".join(kanit)
    assert "jeton kovası" in metin and ("İHLAL" in metin) == (beklenen == "KALDI")
    assert _k5_anlarla(tmp_path, anlar, sinir=None)[0] == "GECTI"  # manifestte `hiz.jeton` yoksa yalnız aralık denetlenir


@pytest.mark.parametrize(
    ("onceki", "anlar", "beklenen"),
    [
        # İnceleyicinin senaryosu: pencereden önceki 30 sn'de 5 gönderim, ardından dolu kovaymış gibi 7 gönderim. Harcamayı unutan bekçi böyle görünür.
        ([-30, -26, -22, -18, -14], PATLAMA, "KALDI"),
        # aynı 5 gönderimden sonra kuralı tutan bekçi: −14'te 0,8 jeton kalır, 0'da 1,5 olur; sonrası jeton doldukça
        ([-30, -26, -22, -18, -14], [0, 10, 30], "GECTI"),
        ([-30, -26, -22, -18, -14], [0, 9.7, 30], "KALDI"),
        # −86'da 0,7 jeton kaldıysa kova 0'da tam doludur; bir saniye geçse 6. gönderime 0,95 jeton kalır
        ([-100, -96.5, -93, -89.5, -86], PATLAMA, "GECTI"),
        ([-99, -95.5, -92, -88.5, -85], PATLAMA, "KALDI"),
        # `getir` ve kanarya da harcar, mevzuat harcamaz
        ([(-3.5, "getir")], PATLAMA, "KALDI"),
        ([(-3.5, "kanarya")], PATLAMA, "KALDI"),
        ([(-3.5, "mevzuat_ara")], PATLAMA, "GECTI"),
        # pencereden önceki aşım (ör. kuralsız eski kapı) K5'in hükmü değildir ve borcu pencereye taşınmaz: −32'deki son gönderimden sonra kova yalnız boş sayılır
        ([-60 + 3.5 * i for i in range(9)], [0, 8, 28], "GECTI"),
        ([-60 + 3.5 * i for i in range(9)], [0, 7.5, 28], "KALDI"),
        # tail satırları sırasız gelebilir (M-8): zaman sırasıyla kova 0'da tam doludur
        ([-20, -60], [3.5, 0, *PATLAMA[2:]], "GECTI"),
    ],
)
def test_k5_pencereden_onceki_gonderimler_kovayi_harcar(tmp_path, onceki, anlar, beklenen):
    sonuc, kanit, _ = _k5_anlarla(tmp_path, [*onceki, *anlar])
    assert sonuc == beklenen, kanit
    metin = "\n".join(kanit)
    assert f"pencerede {len(anlar)} gonderildi satırı" in metin and f"en az {len(anlar)} beklenir" in metin  # sayıma girmezler
    harcayan = sum(not isinstance(a, tuple) or a[1] != "mevzuat_ara" for a in onceki)
    assert (f"dosyada pencereden önce {harcayan} jetonlu gönderim" in metin) == (harcayan > 0)
    assert ("pencereden önceki gönderimler jeton sınırını aşıyor" in metin) == (len(onceki) == 9)  # hükme girmez ama gizlenmez


def test_k5_pencereden_onceki_gonderimler_eksik_satiri_doldurmaz_ama_kovayi_daraltir(tmp_path):
    """[0; 3,5; 10,5; 14; 20; 40]: 7. saniyenin satırı eksik. Dolu kovayla kayıp yer bulur; hemen önce bir jeton harcanmışsa bulamaz (0,825 jeton)."""
    eksikli = [a for a in PATLAMA if a != 7]
    assert _k5_anlarla(tmp_path, eksikli, en_az=7)[0] == "GECTI"
    sonuc, kanit, ozet = _k5_anlarla(tmp_path, [-16.5, *eksikli], en_az=7)
    assert sonuc == "DOGRULANMADI" and "eksik satır: 1" in "\n".join(kanit) and "gizle" in ozet, kanit


def test_k5_harcamayi_unutan_kapi_kaldi(fake, istemci, tmp_path):
    """Uçtan uca (M-4): sahte bekçi pencereden önceki gönderimleri bilmez, kovayı dolu sanır."""
    tail = _k5_tail(fake, tmp_path)
    simdi = dt.datetime.now(TZ03)
    tail.write_text(_tail_satirlari([simdi - dt.timedelta(seconds=30 - 4 * i) for i in range(5)]), encoding="utf-8")
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "ihlal" in s.ozet, s.kanit


@pytest.mark.parametrize(
    ("anlar", "sinandi"),
    [
        (PATLAMA, True),
        (PATLAMA[:6], True),
        (PATLAMA[:5], False),  # beş birikmiş jeton: hiçbir iş beklemedi
        ([0, 3.5, 7, 10.5, 60], False),  # geç gelen iş jetonu hazır buldu
        ([-16, -12, -8, -4, 0, 4, 24], True),  # kova pencereden önce harcanmış: az başarı da bekletmeyi gösterir
        ([-30, -26, -22, -18, 0], False),
        ([0, 3.5, 7, 10.5, 14, (20, "getir")], True),
        ([0, 3.5, 7, 10.5, 14, (20, "mevzuat_ara")], False),
        # 5. gönderimden sonra kalan jeton 3,5 sn içinde doluyor: aralık beklenirken doldu, jeton beklenmedi
        ([0, 4.5, 9, 13.5, 18, 21.5], False),
    ],
)
def test_k5_bekletme_gorulmediyse_kanita_yazilir(tmp_path, anlar, sinandi):
    """Hiçbir işi bekletmeyip kova boşalınca hepsini geri çeviren kapı da kuralı bozmaz (M-5): hüküm aynı kalır, kanıt bunu söyler."""
    sonuc, kanit, _ = _k5_anlarla(tmp_path, anlar)
    assert sonuc == "GECTI", kanit
    assert ("bekletme sınanmadı" in "\n".join(kanit)) == (not sinandi), kanit


@pytest.mark.parametrize(("bitis", "sinandi"), [(20, True), (19, False)])
def test_k5_bittikten_sonraki_gonderim_bekletmeyi_gostermez(tmp_path, bitis, sinandi):
    """Tail K5'ten sonra da okunur: 20. saniyede jeton bekleyip giden sorgu, K5 daha önce bittiyse başkasınındır."""
    sonuc, kanit, _ = _k5_anlarla(tmp_path, PATLAMA[:6], bitis=bitis)
    assert sonuc == "GECTI" and ("bekletme sınanmadı" in "\n".join(kanit)) == (not sinandi), kanit


def test_k5_hic_gonderim_yoksa_bekletmeden_soz_edilmez(tmp_path):
    """Boş tail için söylenecek tek şey kanıt olmadığıdır."""
    sonuc, kanit, _ = _k5_anlarla(tmp_path, [(0, "mevzuat_ara")], en_az=5)
    assert sonuc == "DOGRULANMADI" and "KANIT YOK" in "\n".join(kanit) and "bekletme" not in "\n".join(kanit), kanit


@pytest.mark.parametrize(("gecen", "sinandi"), [(5, False), (7, True)])
def test_k5_bes_basari_gecti_ama_bekletme_sinanmadi(fake, istemci, tmp_path, monkeypatch, gecen, sinandi):
    tail, t0 = _k5_tail(fake, tmp_path), dt.datetime.now(TZ03)
    saat = iter([t0, t0 + dt.timedelta(seconds=46)])  # sahte bekçi beklemeden yanıtlar ama 7. gönderimi 44. saniyeye yazar: K5 o kadar sürmüş sayılır
    monkeypatch.setattr(kabul, "_simdi", lambda: next(saat))
    fake.log_azami = gecen
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI and ("bekletme sınanmadı" in "\n".join(s.kanit)) == (not sinandi), s.kanit


def test_k5_jeton_ihlali_satir_eksik_olsa_da_kesindir(tmp_path):
    """Satır kaybı sayımı yalnız AZALTIR: kalan satırlar bile sınırı aşıyorsa ihlal kesindir."""
    sonuc, kanit, _ = _k5_anlarla(tmp_path, [0, 3.5, 7, 10.5, 14, 17.5], en_az=20)
    assert sonuc == "KALDI", kanit


@pytest.mark.parametrize(
    ("dusen", "beklenen"),
    [
        (0, "DOGRULANMADI"),
        (1, "GECTI"),
        (2, "GECTI"),
        (3, "GECTI"),
        (4, "GECTI"),
        (5, "DOGRULANMADI"),  # 20. saniyenin satırı yok: 17,5'te, yani jetonsuz gönderilmiş olabilir
        (6, "DOGRULANMADI"),
    ],
)
def test_k5_eksik_satir_jeton_ihlalini_gizleyebiliyorsa_dogrulanmadi(tmp_path, dusen, beklenen):
    """Eksik satırla «ihlal yok» ancak kayıp gönderim sığdığı HİÇBİR yerde kovayı aşmıyorsa söylenir."""
    sonuc, kanit, ozet = _k5_anlarla(tmp_path, [a for i, a in enumerate(PATLAMA) if i != dusen], en_az=7, bitis=41)
    assert sonuc == beklenen, kanit
    assert "eksik satır: 1" in "\n".join(kanit)
    assert "gizle" in ozet if beklenen == "DOGRULANMADI" else "1 satır eksik" in ozet


def test_k5_baska_islemin_satiri_eksik_ara_satirini_doldurmaz(tmp_path):
    """K5 yalnız `ara` gönderir: araya giren bir mevzuat isteğinin satırı sayıyı tamamlayıp eksiği gizlememeli."""
    sonuc, kanit, ozet = _k5_anlarla(tmp_path, [0, 3.5, 7, 10.5, 14, (23.5, "mevzuat_ara"), 40], en_az=7)
    assert sonuc == "DOGRULANMADI" and "eksik satır: 1" in "\n".join(kanit) and "gizle" in ozet


def _asim(anlar: list[float], kapasite: int, dolum: int) -> bool:
    """Kova tanımının kapalı biçimi (betikteki benzetimden bağımsız): hiçbir aralıkta kapasite + dolandan fazla gönderim olmaz; 0,25 sn günlük payı."""
    return any((j - i + 1 - kapasite) * dolum > anlar[j] - anlar[i] + 0.25 for i in range(len(anlar)) for j in range(i, len(anlar)))


def test_k5_kayip_satir_patlamanin_hemen_onunde_olabilir(tmp_path):
    """40. saniyede başlayan 5'lik patlamadan 3,5 sn önce kaybolan satır 6. gönderimdir; 0. saniyeye yakın olsaydı aşım olmazdı."""
    sonuc, _, ozet = _k5_anlarla(tmp_path, [0, 40, 43.5, 47, 50.5, 54], en_az=7)
    assert sonuc == "DOGRULANMADI" and "gizle" in ozet


@pytest.mark.parametrize("eksik", [1, 2])
def test_k5_kayip_satirin_her_yeri_denenmis_gibidir(eksik):
    """Betik kayıp satır için yalnız uç yerleri (komşuya yaslı) dener; yarım saniyelik ızgarada HER yeri deneyen kaba kuvvetle aynı sonucu vermeli (pencereden önceki 0–4 gönderimle)."""
    rastgele, t0, gorulen = random.Random(20261222), dt.datetime.now(TZ03), Counter()

    def aralik() -> float:  # patlama (3,5–4,5 sn) ve uzun aralık karışık
        return rastgele.choice([rastgele.randint(7, 9), rastgele.randint(7, 70)]) / 2

    for _ in range(800):
        anlar = list(itertools.accumulate((aralik() for _ in range(4)), initial=0.0))
        alt, ust = -rastgele.randint(0, 10) / 2, anlar[-1] + rastgele.randint(0, 10) / 2
        onceki = [alt - x for x in itertools.accumulate(aralik() for _ in range(rastgele.randint(0, 4)))][::-1]
        kapasite, dolum = rastgele.randint(1, 5), rastgele.randint(5, 30)
        if _asim([*onceki, *anlar], kapasite, dolum):
            continue  # görülen satırlar zaten aşıyor: soru sorulmaz
        bos = [x / 2 for x in range(round(alt * 2), round(ust * 2) + 1) if all(abs(x / 2 - a) >= 3.5 for a in anlar)]
        beklenen = any(all(b - a >= 3.5 for a, b in itertools.pairwise(ek)) and _asim(sorted([*onceki, *anlar, *ek]), kapasite, dolum) for ek in itertools.combinations(bos, eksik))
        once, z = ([t0 + dt.timedelta(seconds=a) for a in x] for x in (onceki, anlar))
        gelen = kabul._kayip_satir_kovayi_asabilir_mi(z, z, eksik, _sinir(kapasite, dolum), t0 + dt.timedelta(seconds=alt), t0 + dt.timedelta(seconds=ust), once)
        assert gelen == beklenen, (onceki, anlar, kapasite, dolum, alt, ust)
        gorulen[beklenen, bool(onceki)] += 1
    assert len(gorulen) == 4 and min(gorulen.values()) >= 25, gorulen  # iki sonuç da, önceki gönderim varken ve yokken sınandı


def test_k5_kapi_jeton_sinirindan_cok_gecirdiyse_kaldi(fake, istemci, tmp_path):
    """Jeton kuralı olmayan (eski) kapı 11 sorgu geçirir: tail ölü olsa bile yanıt sayısı bunu kanıtlar."""
    tail = _k5_tail(fake, tmp_path, canli=False)
    fake.jeton, fake.ret = None, "kuyruk_dolu"
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "11" in s.ozet and "en çok 7" in s.ozet, s.kanit


def test_k5_kapi_jetonsuz_gonderdiyse_kaldi(fake, istemci, tmp_path):
    """Altı gönderim yanıt sayısı bakımından olağandır; jetonsuz gönderimi tail satırları gösterir."""
    tail = _k5_tail(fake, tmp_path)
    fake.jeton, fake.log_azami = None, 6
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "günlüğünde ihlal" in s.ozet
    assert "İHLAL" in "\n".join(s.kanit) and "jeton" in "\n".join(s.kanit)


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize("ret", ["acik_devre", "kaynak_429", "kuyruk_dolu"])
def test_k5_jeton_yok_disinda_hiz_siniri_beklenen_dagilim_degildir(fake, istemci, tmp_path, ret, arsiv):
    """Kapı kuralını tuttu ama sorguları kaynak (429, açık devre) ya da dolu kuyruk geri çevirdi: kovanın işe yaradığı görülmedi (devre satırı tail'den düşmüş olsa da)."""
    tail = _k5_tail(fake, tmp_path)
    fake.log_azami, fake.ret, fake.arsiv = 6, ret, arsiv
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    assert "14 sorgu" in s.ozet and "jeton_yok" in s.ozet and "429" in s.ozet


def test_k5_kaynaga_giden_basarisiz_sorgu_dagilimi_bozmaz(fake, istemci, tmp_path):
    """Kaynağın tek tük hatası (zaman aşımı) hız sınırı değildir: başarı sayısı azalır, dağılım bozulmaz."""
    tail = _k5_tail(fake, tmp_path)
    fake.k3_zarflari = [hata_zarfi("zaman_asimi")]
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI and "zaman_asimi=1" in "\n".join(s.kanit), s.kanit


@pytest.mark.parametrize("arsiv", ARSIV)
def test_k5_jeton_yok_reddi_hemen_gelmeli(fake, istemci, tmp_path, monkeypatch, arsiv):
    """Umutsuz bekleme olmamalı: bekletip reddeden kapı beklenen dağılımı vermiş sayılmaz."""
    assert kabul.K5_HEMEN_SN == 10
    tail = _k5_tail(fake, tmp_path)
    fake.ret_gecikmesi, fake.arsiv = 0.4, arsiv
    assert kabul.k5_hiz(istemci, tail, gunluk_bekleme=0).sonuc == kabul.GECTI
    fake._anlar.clear()
    tail.write_text("", encoding="utf-8")
    monkeypatch.setattr(kabul, "K5_HEMEN_SN", 0.2)
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "hemen" in s.ozet, "\n".join(s.kanit)


@pytest.mark.parametrize(
    ("sureler", "islenen", "neden"),
    [
        ([0.3, 10], 7, None),
        ([0.3, 10.1], 7, "hemen gelmedi (1 sorgu, en geç 10.1 s"),
        ([45, 0.3, 30], 6, "hemen gelmedi (2 sorgu, en geç 45.0 s"),
        # 45 sn'yi kuyrukta dolduran sorgu: kapının aldığı 7'den biriyse olağandır (`bekci.ts` `#isle`), 8.'yse kapı umutsuz sorguyu baştan geri çevirmiyordur
        ([0.3, 45.1], 6, None),
        ([0.3, 45.1], 7, "8 sorguyu kuyruğa aldı"),
        ([46] * 14, 6, "20 sorguyu kuyruğa aldı"),
        ([], 7, None),
    ],
)
def test_k5_ret_ya_hemen_ya_da_45_sn_dolunca_gelir(sureler, islenen, neden):
    kanit, gelen = kabul._k5_ret_denetle(sureler, islenen, 0, 7)
    assert neden in gelen if neden else gelen == "", gelen
    assert ("kuyrukta" in "\n".join(kanit)) == any(s > 45 for s in sureler)
    assert ("hemen geri çevrildi" in "\n".join(kanit)) == any(s <= 10 for s in sureler)


def test_k5_ret_denetimi_hukme_girer(fake, istemci, tmp_path, monkeypatch):
    gelen = []
    monkeypatch.setattr(kabul, "_k5_ret_denetle", lambda sureler, islenen, butcede, azami: gelen.append((len(sureler), islenen, butcede, azami)) or (["ret kanıtı"], "ret nedeni"))
    s = kabul.k5_hiz(istemci, _k5_tail(fake, tmp_path), gunluk_bekleme=0)
    assert gelen == [(13, 7, 0, 7)] and s.sonuc == kabul.DOGRULANMADI and s.ozet == "ret nedeni" and "ret kanıtı" in s.kanit


@pytest.mark.parametrize("arsiv", ARSIV)
@pytest.mark.parametrize(
    ("gecen", "butcede", "neden"),
    [
        (7, 13, "kapı 20 sorguyu kuyruğa aldı (en çok 7 beklenir; 13 sorgu araç bütçesi dolana dek bekletildi): başlayamayacak sorguyu hemen geri çevirmiyor"),
        (7, 1, "kapı 8 sorguyu kuyruğa aldı (en çok 7 beklenir; 1 sorgu araç bütçesi dolana dek bekletildi): başlayamayacak sorguyu hemen geri çevirmiyor"),
        (6, 1, None),  # sağlam kapı: aldığı 7 sorgudan birinin sırası gecikti
    ],
)
def test_k5_arac_butcesi_dolan_sorgu_kuyruga_alinmis_sayilir(fake, istemci, tmp_path, gecen, butcede, neden, arsiv):
    """Başlayamayacak sorguyu 50 sn tutan kapının gönderimleri kurala uyar; umutsuz beklemeyi yalnız yanıtlar gösterir (M-7)."""
    tail = _k5_tail(fake, tmp_path)
    fake.log_azami, fake.arsiv = gecen, arsiv
    fake.k3_zarflari = [kapi_zarfi("arac_butcesi", arsiv) for _ in range(butcede)]
    s = kabul.k5_hiz(istemci, tail, gunluk_bekleme=0)
    assert s.sonuc == (kabul.DOGRULANMADI if neden else kabul.GECTI) and neden in (None, s.ozet), s.kanit
    assert f"erisilemedi/zaman_asimi/arac_butcesi={butcede}" in "\n".join(s.kanit), s.kanit


def test_k5_siniri_verilen_depodan_okur(fake, istemci, tmp_path):
    kok = _manifest_yaz(tmp_path / "depo", kapasite=2, dolum_sn=30)
    tail = _k5_tail(fake, tmp_path)
    fake.jeton = (2, 30.0)
    s = kabul.k5_hiz(istemci, tail, depo_koku=kok, gunluk_bekleme=0)  # 0; 3,6; 30: azami 3 başarı, asgari 5 aranmaz
    assert s.sonuc == kabul.GECTI and "tamam=3" in "\n".join(s.kanit), s.kanit
    fake._anlar.clear()
    tail.write_text("", encoding="utf-8")
    fake.jeton = (5, 20.0)
    s = kabul.k5_hiz(istemci, tail, depo_koku=kok, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI, s.kanit


@pytest.mark.parametrize("jeton", [{"jeton": None}, {"islemler": ["getir"]}])
def test_k5_ara_jeton_istemiyorsa_yalniz_aralik_denetlenir(fake, istemci, tmp_path, jeton):
    kok = _manifest_yaz(tmp_path / "depo", **jeton)
    tail = _k5_tail(fake, tmp_path)
    fake.jeton, fake.ret = None, "kuyruk_dolu"
    s = kabul.k5_hiz(istemci, tail, depo_koku=kok, gunluk_bekleme=0)
    kanit = "\n".join(s.kanit)
    assert s.sonuc == kabul.GECTI and "tamam=11" in kanit and "kuyruk_dolu=9" in kanit, s.kanit
    assert "jeton" not in kanit + s.ozet


@pytest.mark.parametrize("icerik", [None, "{", "[]", '{"kaynaklar": {}}', '{"kaynaklar": {"bedesten": {"hiz": {"jeton": {"islemler": ["ara"]}}}}}'])
def test_k5_sinir_okunamazsa_kaldi_ve_sorgu_atilmaz(fake, istemci, tmp_path, icerik):
    """Sınır bilinmeden kova denetlenemez; denetim sessizce atlanmaz."""
    if icerik is not None:
        (tmp_path / MANIFEST).parent.mkdir(parents=True)
        (tmp_path / MANIFEST).write_text(icerik, encoding="utf-8")
    s = kabul.k5_hiz(istemci, _k5_tail(fake, tmp_path), depo_koku=tmp_path, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and "manifestler.json" in "\n".join(s.kanit) and fake.cagrilar == []


def test_k5_ve_k7_talimati_powershell_notunu_dogrulanmadi_diye_isaretler():
    for metin in (kabul.K5_ELLE_TALIMATI, kabul.K7_ELLE_TALIMATI):
        assert "PowerShell 5.1" in metin and "DOĞRULANMADI" in metin and "cmd /c" in metin
        assert "wrangler tail --format json" in metin and "--tail-dosyasi" in metin
        assert "isci" not in metin.lower() and "işçi" not in metin.lower()


# --- K6 ------------------------------------------------------------------------------------------------------------------


def test_k6_elle_ve_talimat():
    s = kabul.k6_ajan()
    assert s.sonuc == kabul.ELLE
    metin = "\n".join(s.kanit)
    assert "kunye_dogrula" in metin and "kaynak_aktif_degil" in metin
    assert "Yargıtay kısmı" not in metin  # Yargıtay kaynağı kapalı: içtihat beklentisi Bedesten üzerinden anlatılır
    assert "Bedesten" in metin


# --- K7 ------------------------------------------------------------------------------------------------------------------


def _k7_hazirla(fake, tmp_path):
    fake.tail = tmp_path / "tail.txt"
    fake.tail.write_text("", encoding="utf-8")
    fake.tail_canli = True  # kapı bekçisi sorgu sırasında tail'e `gonderildi` yazar


def test_k7_sizinti_yok_gecti_nonce_yazilmaz(fake, istemci, tmp_path):
    _k7_hazirla(fake, tmp_path)
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert "kaynaklar_durumu: aym=tamam(0), aym=tamam(0), bedesten=tamam(0), hudoc=tamam(0), uyusmazlik=tamam(0)" in s.kanit
    assert "kvkk" in s.kanit[-1]  # `karar_ara` kaynağı değildir: K7'nin neyi sınamadığı da yazılır
    metin = fake.cagrilar[-1][1]["metin"]
    assert metin.startswith("zq") and len(metin) >= 12
    assert fake.cagrilar[-1][0] == "karar_ara"
    assert metin not in "\n".join(s.kanit)
    assert "0 eşleşme" in "\n".join(s.kanit)


def test_k7_bos_tail_dogrulanmadi_gecti_degil(fake, istemci, tmp_path):
    """wrangler tail oturumu düşmüş / dosya hiç yazılmamış: sorgu penceresinde taze bekçi olayı yoksa 0 eşleşme kanıt değildir."""
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI
    kanit = "\n".join(s.kanit)
    assert "gonderildi" in kanit and "tail canlı değil" in kanit
    assert fake.cagrilar[-1][1]["metin"] not in kanit


def test_k7_tail_yalniz_eski_olaylar_iceriyorsa_dogrulanmadi(fake, istemci, tmp_path):
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    fake.tail.write_text(_tail_satirlari([dt.datetime.now(TZ03) - dt.timedelta(minutes=5)]), encoding="utf-8")
    assert kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0).sonuc == kabul.DOGRULANMADI


def test_k7_tail_taze_ama_gonderildi_olmayan_satirlar_canlilik_sayilmaz(fake, istemci, tmp_path):
    """Tail'de taze satırlar var ama bekçi `gonderildi` olayı değil (başka olay): tail canlı kanıtı değil → DOGRULANMADI."""
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    taze = dt.datetime.now(TZ03) + dt.timedelta(seconds=5)  # sorgu penceresi içinde
    fake.tail.write_text("".join(_tail_satirlari([taze], olay_adi=o) for o in ("arac_hatasi", "cevap", "gonderildi_degil", "istek")), encoding="utf-8")
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "tail canlı değil" in "\n".join(s.kanit)


def test_k7_tail_dogrulanmadi_iletisi_saat_farkini_da_anar(fake, istemci, tmp_path):
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    kanit = "\n".join(s.kanit)
    assert s.sonuc == kabul.DOGRULANMADI
    assert "yerel saat ile bulut saati 1 sn'den fazla farklı olabilir" in kanit


def test_k7_sizinti_tail_canli_olmasa_da_kaldi_kalir(fake, istemci, tmp_path):
    """Eşleşme varsa tail canlılığı ne olursa olsun KALDI (DOGRULANMADI'ya düşmez)."""
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    fake.sizdir_tail = True
    fake.aralik = None
    assert kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0).sonuc == kabul.KALDI


def _erisilemedi(kaynak: str, sebep: str) -> dict:
    return {"kaynak": kaynak, "durum": "erisilemedi", "sebep": sebep, "toplam": None}


def _k7_zarfla(fake, istemci, tmp_path, z: dict, *, tail_taze: bool, depo_koku: Path = REPO) -> "kabul.KSonuc":
    """K7 sorgusuna `z` zarfı döner; `tail_taze`: pencerede (başka bir sorguya ait) taze bekçi satırı var."""
    _k7_hazirla(fake, tmp_path)
    if tail_taze:
        fake.tail.write_text(_tail_satirlari([dt.datetime.now(TZ03) + dt.timedelta(seconds=1)]), encoding="utf-8")
    fake.k3_zarflari = [z, copy.deepcopy(z)]  # hız sınırında sorgu bir kez yinelenir: ikinci yanıt da aynı
    return kabul.k7_sizinti(istemci, fake.tail, depo_koku=depo_koku, gunluk_bekleme=0)


def test_k7_sorgusu_karar_aranin_butun_aktif_kaynaklarina_gider():
    """`anayasa`, `uyusmazlik` ve `aihm` düzeyi yazılmazsa kapı o mahkemeleri sormaz (`gateway/test/kabul-zarflari.test.ts` planı kapının planlayıcısından doğrular)."""
    karar_ara = next(a for a in json.loads(SOZLESME.read_text(encoding="utf-8"))["araclar"] if a["name"] == "karar_ara")
    girdi = kabul.k7_girdisi("zq0")
    assert sorted(girdi["mahkeme_duzeyi"]) == sorted(karar_ara["inputSchema"]["properties"]["mahkeme_duzeyi"]["items"]["enum"])
    assert girdi["metin"] == "zq0" and set(girdi) == {"metin", "mahkeme_duzeyi"}
    assert kabul.k7_kaynaklari() == ("bedesten", "aym", "uyusmazlik", "hudoc")


@pytest.mark.parametrize("tail_taze", [False, True])
@pytest.mark.parametrize("sebep", ["hiz_siniri", "insan_dogrulamasi", "http_403", "http_418", "http_428", "baglanti_kesildi"])
def test_k7_devre_acikken_dogrulanmadi_nedeni_acik_yazilir(fake, istemci, tmp_path, sebep, tail_taze):
    """Devre açık: sorgu kaynağa hiç gitmedi. Neden 'tail canlı değil' değildir; pencerede başka sorgunun satırı olsa da bu sorgu için kanıt yoktur."""
    s = _k7_zarfla(fake, istemci, tmp_path, zarf("kaynak_erisilemedi", sebep, [], [_erisilemedi(k, sebep) for k in kabul.k7_kaynaklari()]), tail_taze=tail_taze)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    assert "kaynağa gitmedi" in s.ozet and "devre açık" in s.ozet and f"bedesten={sebep}" in s.ozet and f"aym={sebep}" in s.ozet
    kanit = "\n".join(s.kanit)
    assert "--sadece K7" in kanit and "devre_acildi" in kanit  # ne yapılacağı ve sürenin nerede görüldüğü
    assert "tail canlı değil" not in s.ozet + kanit


def test_k7_devre_acikken_arsiv_satiri_kaynak_sayilmaz(fake, istemci, tmp_path):
    """Kapının arşivi yanıt verse de sorgu canlı kaynağa gitmemiştir."""
    arsivli = kapi_zarfi("acik_devre", "arsiv_dolu")
    arsivli["kaynaklar_durumu"] += [_erisilemedi(k, "hiz_siniri") for k in ("aym", "uyusmazlik", "hudoc")]
    s = _k7_zarfla(fake, istemci, tmp_path, arsivli, tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and s.ozet == "nonce sorgusu kaynağa gitmedi: devre açık (bedesten=hiz_siniri, aym=hiz_siniri, uyusmazlik=hiz_siniri, hudoc=hiz_siniri)"


def _ayrintili(z: dict, *notlar: str) -> dict:
    z["sorgu_yorumu"]["notlar"] += notlar
    return z


def _k7_zarfi(bedesten: str = "bos", aym: list[dict] | None = None, *notlar: str) -> dict:
    """K7 sorgusunun zarfı. `aym` verilirse AYM'nin (iki parça, iki satır) satırlarının yerine geçer."""
    z = kapi_zarfi(bedesten, "k7")
    if aym is not None:
        z["kaynaklar_durumu"] = aym + [d for d in z["kaynaklar_durumu"] if d["kaynak"] != "aym"]
    return _ayrintili(z, *notlar)


def test_k7_cok_parcali_kaynak_nedende_bir_kez_yazilir(fake, istemci, tmp_path):
    """AYM parça başına bir `kaynaklar_durumu` satırı taşır."""
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi("bos", [_erisilemedi("aym", "hiz_siniri")] * 2), tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and s.ozet == "nonce sorgusu bazı kaynaklara gitmedi: devre açık (aym=hiz_siniri)", s.kanit


@pytest.mark.parametrize(
    ("bedesten", "neden"),
    [("jeton_yok", "kapının hız sınırı (bedesten=jeton_yok)"), ("kuyruk_dolu", "kapının hız sınırı (bedesten=kuyruk_dolu)"), ("acik_devre", "devre açık (bedesten=hiz_siniri)")],
)
def test_k7_aktif_bir_kaynaga_gidilmediyse_dogrulanmadi(fake, istemci, tmp_path, hiz_beklemeleri, bedesten, neden):
    """AYM'ye gidilmesi Bedesten yolunun günlüğünü sınamaz (M-3). Hız sınırıysa K2'deki gibi bir kez yinelenir."""
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi(bedesten), tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and s.ozet == f"nonce sorgusu bazı kaynaklara gitmedi: {neden}", s.kanit
    assert "kaynaklar_durumu: aym=tamam(0), aym=tamam(0), bedesten=erisilemedi(hiz_siniri), hudoc=tamam(0), uyusmazlik=tamam(0)" in s.kanit  # her kaynağın durumu
    assert len(_k7_sorgulari(fake)) == 2 and hiz_beklemeleri == [60]


def test_k7_bir_kaynaga_gidilmediyse_de_once_sizinti_aranir(fake, istemci, tmp_path, monkeypatch):
    monkeypatch.setattr(kabul.secrets, "token_hex", lambda _n: "0123456789abcdef")
    _k7_hazirla(fake, tmp_path)
    fake.tail.write_text("(log) sorgu=zq0123456789abcdef\n", encoding="utf-8")
    fake.k3_zarflari = [_k7_zarfi("jeton_yok"), _k7_zarfi("jeton_yok")]
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and any(k.startswith("kaynaklar_durumu: ") for k in s.kanit)


def test_k7_farkli_nedenler_ayri_yazilir(fake, istemci, tmp_path):
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi("jeton_yok", [_erisilemedi("aym", "http_403")] * 2), tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and s.ozet == "nonce sorgusu bazı kaynaklara gitmedi: kapının hız sınırı (bedesten=jeton_yok); devre açık (aym=http_403)"


@pytest.mark.parametrize("kaynak", ["uyusmazlik", "hudoc"])
def test_k7_bir_kaynak_sorulmadiysa_gecti_denmez(fake, istemci, tmp_path, kaynak):
    """Sorgu metni Uyuşmazlık Mahkemesi'nin formuna ve HUDOC'un adresine de yazılır: o yol sınanmadan «sızmıyor» denmez."""
    z = _k7_zarfi("bos")
    z["kaynaklar_durumu"] = [d for d in z["kaynaklar_durumu"] if d["kaynak"] != kaynak]
    s = _k7_zarfla(fake, istemci, tmp_path, z, tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and f"{kaynak}=" in s.ozet, s.kanit


def test_k7_uyusmazlik_kapaliysa_beklenmez(fake, istemci, tmp_path, monkeypatch, capsys):
    """Manifestte kapalı kaynağı kapı plana almaz: satırının olmaması eksik kanıt değildir, sınanmış gibi de yazılmaz."""
    kok = _manifestli_depo(tmp_path / "depo", uyusmazlik="olculecek")
    z = _k7_zarfi("bos")
    z["kaynaklar_durumu"] = [d for d in z["kaynaklar_durumu"] if d["kaynak"] != "uyusmazlik"]
    s = _k7_zarfla(fake, istemci, tmp_path, z, tail_taze=True, depo_koku=kok)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert "karar_ara (bedesten, aym, hudoc);" in s.kanit[-1] and "uyusmazlik" not in s.kanit[-1]
    fake.k3_zarflari = [z]
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kabul.main(["--mcp-url", fake.url, "--depo-koku", str(kok), "--tail-dosyasi", str(fake.tail), "--gunluk-bekleme", "0", "--sadece", "K7"])
    assert "bazı kaynaklara gitmedi" not in capsys.readouterr().out


@pytest.mark.parametrize("aym", [[], [_erisilemedi("aym", "kaynak_aktif_degil")]])
def test_k7_plana_alinmayan_aktif_kaynak_gidilmis_sayilmaz(fake, istemci, tmp_path, hiz_beklemeleri, aym):
    """Kapı aktif olması gereken kaynağı hiç sormadıysa (satırı yok ya da `kaynak_aktif_degil`) onun günlük yolu sınanmamıştır; beklemek de işe yaramaz."""
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi("bos", aym), tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and "bazı kaynaklara gitmedi" in s.ozet and "aym=" in s.ozet, s.kanit
    assert hiz_beklemeleri == [] and len(_k7_sorgulari(fake)) == 1


@pytest.mark.parametrize("ayrinti", sorted(kabul.KAPI_ICI_HATALAR))
def test_k7_kapi_ici_hatada_gidildigi_varsayilmaz(fake, istemci, tmp_path, ayrinti):
    """Bekçiye ulaşılamadı ya da aracın süresi doldu: sorgunun kaynağa gittiği bilinmiyor."""
    sebep = {"bekci_rpc": "tr_isci_cevrimdisi", "arac_butcesi": "zaman_asimi"}.get(ayrinti, "ayristirma")
    z = _k7_zarfi("bos", [_erisilemedi("aym", sebep)] * 2, f"ayrinti.aym: {ayrinti}")
    s = _k7_zarfla(fake, istemci, tmp_path, z, tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI and f"aym={ayrinti}" in s.ozet and "devre açık" not in s.ozet, s.kanit


def test_kapi_ici_hata_kodlari_kapi_kaynagiyla_ayni():
    """Bekçinin ve federasyonun, istek kaynağa gitmeden ya da gittiği bilinmeden yazdığı ayrıntılar."""
    bekci, federasyon = ((REPO / "gateway" / "src" / ad).read_text(encoding="utf-8") for ad in ("bekci.ts", "federasyon.ts"))
    kodlar = set(re.findall(r'basarisiz\("ayristirma", "(\w+)"\)', bekci)) | set(re.findall(r'ayrinti: "(bekci_\w+)"', federasyon)) | set(re.findall(r'hata\("zaman_asimi", "(\w+)"\)', federasyon))
    assert kodlar == kabul.KAPI_ICI_HATALAR


@pytest.mark.parametrize(
    "z",
    [
        _k7_zarfi("bos"),
        _k7_zarfi("tamam"),
        # 429'u bu sorgunun kendisi aldı: kaynağa gitti (kapı ayrıntı notu yazar), satırı tail'dedir
        _k7_zarfi("kaynak_429"),
        # devre açmayan sebep: kaynağa gidilmiştir
        _k7_zarfi("tls"),
        # AYM'nin bir parçasını bekçi, öbürünü kaynak geri çevirdi ya da yalnız biri düştü: sorgu yine kaynağa gitti
        _k7_zarfi("bos", [_erisilemedi("aym", "hiz_siniri")] * 2, "ayrinti.aym: kuyruk_dolu", "ayrinti.aym: HTTP 429"),
        _k7_zarfi("bos", [tamam("aym", 0), _erisilemedi("aym", "hiz_siniri")], "ayrinti.aym: kuyruk_dolu"),
    ],
)
def test_k7_sorgu_butun_kaynaklara_gittiyse_olagan_denetim_surer(fake, istemci, tmp_path, z):
    canli = _k7_zarfla(fake, istemci, tmp_path, copy.deepcopy(z), tail_taze=True)
    assert canli.sonuc == kabul.GECTI, canli.kanit
    olu = _k7_zarfla(fake, istemci, tmp_path, copy.deepcopy(z), tail_taze=False)
    assert olu.sonuc == kabul.DOGRULANMADI and "tail canlı değil" in olu.ozet and "devre açık" not in olu.ozet


def _k7_sorgulari(fake) -> list[str]:
    return [girdi["metin"] for ad, girdi in fake.cagrilar if ad == "karar_ara"]


@pytest.mark.parametrize("ayrinti", ["jeton_yok", "kuyruk_dolu", None])
def test_k7_sorgu_kaynaga_gitmediyse_60_sn_sonra_bir_kez_yinelenir(fake, istemci, tmp_path, hiz_beklemeleri, ayrinti):
    """K2 kovayı boşaltmış ya da devre yeni kapanıyor olabilir. Aynı nonce kullanılır: ilk denemenin sızıntısı da aranır."""
    _k7_hazirla(fake, tmp_path)
    fake.k3_zarflari = [reddedildi(ayrinti)]
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.GECTI, s.kanit
    sorgular = _k7_sorgulari(fake)
    assert len(sorgular) == 2 and len(set(sorgular)) == 1 and hiz_beklemeleri == [60]
    assert "bir kez yinelendi" in "\n".join(s.kanit)


@pytest.mark.parametrize("ayrinti", ["jeton_yok", "kuyruk_dolu"])
def test_k7_ikinci_denemede_de_gitmediyse_dogrulanmadi(fake, istemci, tmp_path, hiz_beklemeleri, ayrinti):
    """Kapının kendi reddi açık devre değildir; `ayrinti` notu taşıdığı için «kaynağa gitti» de sayılmaz (pencerede başka sorgunun satırı olsa bile)."""
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi(ayrinti), tail_taze=True)
    assert s.sonuc == kabul.DOGRULANMADI, s.kanit
    assert "gitmedi" in s.ozet and f"bedesten={ayrinti}" in s.ozet and "devre açık" not in s.ozet
    assert "--sadece K7" in "\n".join(s.kanit)
    assert len(_k7_sorgulari(fake)) == 2 and hiz_beklemeleri == [60]


@pytest.mark.parametrize("ayrinti", ["HTTP 429", "engel_sonrasi_bos"])
def test_k7_sorgu_kaynaga_gittiyse_yinelenmez(fake, istemci, tmp_path, hiz_beklemeleri, ayrinti):
    """Kanıt eldedir (satırı tail'de). İkinci sorgu açık devreye çarpar, «kaynağa gitti» kanıtını bozardı."""
    s = _k7_zarfla(fake, istemci, tmp_path, _k7_zarfi("acik_devre", None, f"ayrinti.bedesten: {ayrinti}"), tail_taze=True)
    assert s.sonuc == kabul.GECTI, s.kanit
    assert len(_k7_sorgulari(fake)) == 1 and hiz_beklemeleri == []


@pytest.mark.parametrize("sebep", ["insan_dogrulamasi", "http_403", "baglanti_kesildi"])
def test_k7_devre_baska_sebeple_aciksa_beklemez(fake, istemci, tmp_path, hiz_beklemeleri, sebep):
    s = _k7_zarfla(fake, istemci, tmp_path, hata_zarfi(sebep), tail_taze=False)
    assert s.sonuc == kabul.DOGRULANMADI and "devre açık" in s.ozet
    assert len(_k7_sorgulari(fake)) == 1 and hiz_beklemeleri == []


def test_k7_penceresi_yanitlanan_denemeden_baslar(fake, istemci, tmp_path, monkeypatch):
    """60 sn'lik beklemede başkasının gönderimi tail'e düşebilir: bu, ikinci sorgunun kaynağa gittiğini göstermez."""
    saat = [dt.datetime.now(TZ03)]
    monkeypatch.setattr(kabul, "_simdi", lambda: saat[0])
    monkeypatch.setattr(kabul.time, "sleep", lambda sn: saat.__setitem__(0, saat[0] + dt.timedelta(seconds=sn)))
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    fake.tail.write_text(_tail_satirlari([saat[0] + dt.timedelta(seconds=30)]), encoding="utf-8")
    fake.k3_zarflari = [reddedildi("jeton_yok")]
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and "tail canlı değil" in s.ozet, s.kanit


def test_k7_sizinti_devre_acik_olsa_da_kaldi(fake, istemci, tmp_path, monkeypatch):
    monkeypatch.setattr(kabul.secrets, "token_hex", lambda _n: "0123456789abcdef")
    _k7_hazirla(fake, tmp_path)
    fake.tail.write_text("(log) sorgu=zq0123456789abcdef\n", encoding="utf-8")
    fake.k3_zarflari = [hata_zarfi("hiz_siniri")]
    assert kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0).sonuc == kabul.KALDI


def test_devre_acan_sebepler_kapi_bekcisiyle_ayni():
    """Liste kapı kaynağından doğrulanır (gateway/src/bekci.ts): bekçiye sebep eklenirse K7 onu 'devre açık' diye tanımaz."""
    metin = (REPO / "gateway" / "src" / "bekci.ts").read_text(encoding="utf-8")
    kume = re.search(r"DEVRE_ACAN_SEBEPLER: ReadonlySet<string> = new Set\(\[([^\]]+)\]\)", metin)
    assert kume and 'sebep === "baglanti_kesildi"' in metin
    assert set(re.findall(r'"(\w+)"', kume.group(1))) | {"baglanti_kesildi"} == kabul.DEVRE_ACAN_SEBEPLER


@pytest.mark.parametrize("bayrak", ["--zaman-asimi=gizli-belirtec-123", "--gunluk-bekleme=gizli-belirtec-123", "--k3=gizli-belirtec-123", "--zaman-asimi=0", "--zaman-asimi=nan", "--gunluk-bekleme=-1", "--gunluk-bekleme=inf"])
def test_yanlis_bayraga_yazilan_deger_ekrana_basilmaz(bayrak, capsys):
    """argparse geçersiz sayıyı ve değersiz bayrağa yazılan sözü iletide yinelerdi; kullanıcı oraya belirteci yapıştırmış olabilir."""
    with pytest.raises(SystemExit) as h:
        kabul._argumanlar().parse_args(["--mcp-url", "https://x", bayrak])
    c = capsys.readouterr()
    assert h.value.code == kabul.CIKIS_KULLANIM and "gizli-belirtec-123" not in c.out + c.err


def test_gunluk_bekleme_varsayilani_en_az_10_sn_ve_ayarlanabilir():
    assert kabul.GUNLUK_BEKLEME_VARSAYILAN >= 10
    assert kabul._argumanlar().parse_args(["--mcp-url", "https://x"]).gunluk_bekleme >= 10
    assert kabul._argumanlar().parse_args(["--mcp-url", "https://x", "--gunluk-bekleme", "3"]).gunluk_bekleme == 3


def test_k7_tail_cikti_sizintisi_kaldi(fake, istemci, tmp_path):
    _k7_hazirla(fake, tmp_path)
    fake.sizdir_tail = True
    s = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI
    assert fake.cagrilar[-1][1]["metin"] not in "\n".join(s.kanit)
    assert "eşleşme" in "\n".join(s.kanit)


def test_k7_dosya_verilmediyse_dogrulanmadi_ve_talimat(fake, istemci):
    s = kabul.k7_sizinti(istemci, None, gunluk_bekleme=0)
    assert s.sonuc == kabul.DOGRULANMADI and fake.cagrilar == []
    assert "wrangler tail" in "\n".join(s.kanit)


def test_k7_eksik_dosya_yolu_kaldi_ve_sorgu_atilmaz(fake, istemci, tmp_path):
    s = kabul.k7_sizinti(istemci, tmp_path / "yok2.txt", gunluk_bekleme=0)
    assert s.sonuc == kabul.KALDI and fake.cagrilar == []


def test_k7_utf16_tail_dosyasi_okunur(fake, istemci, tmp_path):
    """Windows PowerShell 5.1 `>` yönlendirmesi UTF-16 yazabilir: betik BOM'dan algılar (sızıntı da UTF-16 dosyada aranır)."""
    _k7_hazirla(fake, tmp_path)
    fake.tail_canli = False
    fake.sizdir_tail = True
    fake.aralik = None
    fake.tail.write_text("", encoding="utf-8")
    sonuc_ilk = kabul.k7_sizinti(istemci, fake.tail, gunluk_bekleme=0)
    assert sonuc_ilk.sonuc == kabul.KALDI
    metin = fake.tail.read_text(encoding="utf-8")
    fake.tail.write_bytes(b"\xff\xfe" + metin.encode("utf-16-le"))
    nonce = fake.cagrilar[-1][1]["metin"]
    assert kabul._nonce_say(fake.tail, nonce) == 1


# --- sözleşmeye uyum: betiğin gönderdiği girdi alanları gerçek araç şemasında var ------------------------------------------


def test_betigin_girdileri_sozlesmedeki_alanlarla_uyumlu():
    araclar = {a["name"]: a["inputSchema"]["properties"] for a in json.loads(SOZLESME.read_text(encoding="utf-8"))["araclar"]}
    girdiler = [(v.arac, v.girdi) for v in (*kabul.K2_VAKALARI, *kabul.K2_YOKLAMALARI, *kabul.K2_KONU_YOKLAMALARI)] + [(v.arac, v.girdi) for v in kabul.K3_VAKALARI]
    girdiler += list(kabul.k5_girdileri()) + [("karar_ara", kabul.k7_girdisi("zqabcdef12345678"))]
    assert len(girdiler) == K2_CAGRISI + 3 + 20 + 1  # K2'nin vakaları ve yoklamaları, K3, K5, K7
    for arac, girdi in girdiler:
        assert arac in araclar
        assert set(girdi) <= set(araclar[arac]), (arac, set(girdi) - set(araclar[arac]))


# --- CLI ------------------------------------------------------------------------------------------------------------------


def test_cli_k1_k2_k6_elle_cikis_2_rapor_ve_token_sizmaz(fake, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    cikti = tmp_path / "alt" / "rapor.md"
    kod = kabul.main(["--mcp-url", fake.url, "--cikti", str(cikti), "--sadece", "K1,K2,K6"])
    out, err = capsys.readouterr()
    assert kod == 2  # KALDI yok ama K6 ELLE (K2'de olculecek kaynak yok: hepsi GECTI)
    rapor = cikti.read_text(encoding="utf-8")
    for metin in (rapor, out, err):
        assert fake.token not in metin
        assert "kira" not in metin.lower()
    assert rapor.startswith("# ") and "GECTI" in rapor and "ELLE" in rapor
    assert "| K1 |" in rapor and "| K6 |" in rapor


def test_cli_stdout_markdown_varsayilan(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--sadece", "K1"])
    out, _ = capsys.readouterr()
    assert kod == 0 and out.startswith("# ") and "K1" in out


def test_cli_kayma_cikis_1(fake, monkeypatch, capsys):
    fake.araclar.pop()
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--sadece", "K1"])
    assert kod == 1
    assert "KALDI" in capsys.readouterr().out


@pytest.mark.parametrize("bicim", [["--token", JETON], ["--token=" + JETON]])
def test_cli_token_bayragi_kaldirildi_reddedilir_ve_yazilmaz(fake, monkeypatch, capsys, bicim):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)  # ortamda geçerli token olsa bile bayrak kullanılamaz
    kod = kabul.main(["--mcp-url", fake.url, *bicim, "--sadece", "K1"])
    out, err = capsys.readouterr()
    assert kod == 64 and fake.cagrilar == [] and fake.istekler == []
    assert "kaldırıldı" in err and "HUKUK_MCP_TOKEN" in err
    assert fake.token not in out and fake.token not in err


def test_cli_tanimsiz_bayrak_degeri_yazdirilmaz(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    with pytest.raises(SystemExit) as e:
        kabul.main(["--mcp-url", fake.url, "--tok", fake.token])  # kısaltma kapalı + tanınmayan bayrak
    out, err = capsys.readouterr()
    assert e.value.code == 64
    assert fake.token not in out and fake.token not in err


def test_cli_token_yoksa_cikis_64(fake, monkeypatch, capsys):
    monkeypatch.delenv("HUKUK_MCP_TOKEN", raising=False)
    assert kabul.main(["--mcp-url", fake.url, "--sadece", "K1"]) == 64
    assert "HUKUK_MCP_TOKEN" in capsys.readouterr().err


def test_cli_loopback_disi_duz_http_reddedilir(monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", "x")
    assert kabul.main(["--mcp-url", "http://ornek.invalid/mcp", "--sadece", "K1"]) == 64
    assert "https" in capsys.readouterr().err


def test_cli_yetkisiz_token_kaldi_cikis_1(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", "yanlis-jeton-ornegi")
    kod = kabul.main(["--mcp-url", fake.url, "--sadece", "K1,K2"])
    out, err = capsys.readouterr()
    assert kod == 1 and "401" in out
    assert "yanlis-jeton-ornegi" not in out + err


def test_cli_k3_her_zaman_calisir_dogrulanmadi_cikis_2(fake, monkeypatch, capsys):
    """K3 artık işçi yeniden başlatma/onay istemez: bayraksız çalışır, kapalı kaynaklar GECTI, kaynak arızası vakaları DOGRULANMADI (çıkış 2)."""
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--sadece", "K3"])
    out, err = capsys.readouterr()
    assert kod == 2 and "DOGRULANMADI" in out and "GECTI" in out
    assert [c[1]["kurum"] for c in fake.cagrilar] == ["gib", "kik", "seddk"]
    assert "HUKUK_TR_ORTAM" not in out + err


def test_cli_k3_bayragi_kullanimdan_kalkti_uyarir_ama_calisir(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--k3", "--sadece", "K3"])
    out, err = capsys.readouterr()
    assert kod == 2 and "--k3" in err and "kullanımdan kalktı" in err
    assert len(fake.cagrilar) == 3


def test_cli_isci_gunlugu_bayragi_kullanimdan_kalkti_yok_sayilir(fake, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    yok = tmp_path / "yok-isci.log"
    kod = kabul.main(["--mcp-url", fake.url, "--isci-gunlugu", str(yok), "--sadece", "K7"])
    out, err = capsys.readouterr()
    assert kod == 2 and "--isci-gunlugu" in err and "kullanımdan kalktı" in err
    assert "DOGRULANMADI" in out and fake.cagrilar == []  # tail verilmedi: sorgu atılmadı; eksik işçi dosyası hata sayılmaz


def test_cli_k5_k7_tail_olmadan_ag_acmaz_dogrulanmadi_cikis_2(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--sadece", "K5,K7"])
    out, _ = capsys.readouterr()
    assert kod == 2 and out.count("DOGRULANMADI") >= 2
    assert fake.istekler == [] and fake.cagrilar == []  # ağa hiç çıkılmadı


def test_cli_k4_k7_depo_koku_ve_dosyalar(fake, tmp_path, monkeypatch, capsys):
    kok = _depo_kur(tmp_path / "depo")
    _k7_hazirla(fake, tmp_path)
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kod = kabul.main(["--mcp-url", fake.url, "--depo-koku", str(kok), "--tail-dosyasi", str(fake.tail), "--gunluk-bekleme", "0", "--sadece", "K4,K7"])
    out, _ = capsys.readouterr()
    assert kod == 0
    assert out.count("**GECTI**") >= 2


def test_cli_cikis_kodlari_0_1_2(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    assert kabul.main(["--mcp-url", fake.url, "--sadece", "K1"]) == 0  # hepsi GECTI
    assert kabul.main(["--mcp-url", fake.url, "--sadece", "K1,K6"]) == 2  # KALDI yok, ELLE var
    fake.araclar.pop()
    assert kabul.main(["--mcp-url", fake.url, "--sadece", "K1,K6"]) == 1  # KALDI, ELLE'den baskın
    out = capsys.readouterr().out
    assert "Çıkış kodu: 0" in out and "Çıkış kodu: 2" in out and "Çıkış kodu: 1" in out
    assert "0 = hepsi GECTI; 1 = KALDI var; 2 = KALDI yok ama ELLE ya da DOGRULANMADI var" in out


def test_cli_yardim_cikis_kodlarini_belgeler(capsys):
    with pytest.raises(SystemExit) as e:
        kabul.main(["--help"])
    out = " ".join(capsys.readouterr().out.split())  # argparse satırları kaydırır
    assert e.value.code == 0
    assert "2 = KALDI yok ama ELLE ya da DOGRULANMADI var" in out and "--token" not in out and "--host-yaz" in out


def test_cli_rapor_kapi_adini_yazmaz_host_yaz_ile_yazar(fake, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    host = "127.0.0.1"
    kabul.main(["--mcp-url", fake.url, "--cikti", str(tmp_path / "a.md"), "--sadece", "K1"])
    out, err = capsys.readouterr()
    rapor = (tmp_path / "a.md").read_text(encoding="utf-8")
    assert "Kapı: <kapı>" in rapor
    assert host not in rapor and host not in out and host not in err
    kabul.main(["--mcp-url", fake.url, "--cikti", str(tmp_path / "b.md"), "--sadece", "K1", "--host-yaz"])
    assert f"Kapı: http://{host}:" in (tmp_path / "b.md").read_text(encoding="utf-8")


def test_cli_k5_k7_varsayilan_bekleme_ayarlanabilir_bayragi_var(fake, tmp_path, monkeypatch, capsys):
    kok = _depo_kur(tmp_path / "depo")
    _k7_hazirla(fake, tmp_path)
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    gecen = []
    monkeypatch.setattr(kabul.time, "sleep", lambda n: gecen.append(n))
    kabul.main(["--mcp-url", fake.url, "--depo-koku", str(kok), "--tail-dosyasi", str(fake.tail), "--sadece", "K7"])
    assert gecen and gecen[0] >= 10
    gecen.clear()
    kabul.main(["--mcp-url", fake.url, "--depo-koku", str(kok), "--tail-dosyasi", str(fake.tail), "--gunluk-bekleme", "4", "--sadece", "K7"])
    assert gecen[0] == 4


def _k5_k7_kos(fake, tmp_path, monkeypatch, sadece: str) -> tuple[str, list[str]]:
    kok = _manifest_yaz(_depo_kur(tmp_path / "depo"))
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    cikti = tmp_path / "rapor.md"
    kabul.main(["--mcp-url", fake.url, "--depo-koku", str(kok), "--sozlesme", str(SOZLESME), "--tail-dosyasi", str(fake.tail), "--gunluk-bekleme", "0", "--cikti", str(cikti), "--sadece", sadece])
    rapor = cikti.read_text(encoding="utf-8")
    return rapor, re.findall(r"^\| (K\d) \|", rapor, flags=re.MULTILINE)


@pytest.mark.parametrize("sadece", ["K5,K7", "K7,K5", "K1,K2,K3,K4,K5,K6,K7"])
def test_cli_k7_k5ten_once_kosar_rapor_sirasi_degismez(fake, tmp_path, monkeypatch, capsys, sadece):
    """K5'in 20 sorgusu devreyi açtırabilir: K7 ondan önce koşar. Rapor ve özet sırası K1…K7 kalır."""
    _k5_tail(fake, tmp_path)
    _rapor, tablo = _k5_k7_kos(fake, tmp_path, monkeypatch, sadece)
    sorgular = [girdi["metin"] for ad, girdi in fake.cagrilar if ad == "karar_ara"][-21:]
    assert sorgular[0].startswith("zq") and sorted(sorgular[1:]) == sorted(kabul.K5_KELIMELER)
    assert tablo == sorted(sadece.split(","))
    ozetler = [s.split()[0] for s in capsys.readouterr().out.splitlines() if re.match(r"K\d ", s)]
    assert ozetler == sorted(sadece.split(","))


def test_cli_k7_satiri_k5in_eksik_satirini_ortmez(fake, tmp_path, monkeypatch, capsys):
    """K7'nin `gonderildi` satırı K5 penceresine (başlangıçtan 1 sn öncesi) düşerse düşen bir satırın yerini doldurup eksiği gizlerdi."""
    _k5_tail(fake, tmp_path)
    fake.tail_dusur = {3}  # 0: K7; 1–6: K5 (K7 bir jeton harcadı)
    rapor, _ = _k5_k7_kos(fake, tmp_path, monkeypatch, "K5,K7")
    assert "pencerede 5 gonderildi" in rapor and "eksik satır: 1" in rapor


def test_cli_tam_kosu_ara_sayisini_artirmaz(fake, tmp_path, monkeypatch, hiz_beklemeleri):
    """Hız sınırına takılmayan koşuda hiçbir sorgu yinelenmez: Bedesten'e K2'den 1, K7'den 1 ve K5'ten kovanın geçirdiği kadar `ara` gider."""
    _k5_tail(fake, tmp_path)
    rapor, tablo = _k5_k7_kos(fake, tmp_path, monkeypatch, "K1,K2,K3,K4,K5,K6,K7")
    assert len(tablo) == 7 and "KALDI**" not in rapor and hiz_beklemeleri == []
    assert sum(ad == "karar_ara" for ad, _ in fake.cagrilar) == 5 + 1 + 20  # K2'nin ikincisi AYM'ye, sonraki ikisi Uyuşmazlık Mahkemesi'ne, birisi AİHM'e gider
    assert "tamam=" in rapor and len(fake._anlar) <= 1 + 1 + 7


def test_surum_artirildi_ve_raporda_yazilir(fake, monkeypatch, capsys):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    kabul.main(["--mcp-url", fake.url, "--sadece", "K1"])
    assert kabul.SURUM == "0.9.0"
    assert "tools/kabul/kabul.py 0.9.0" in capsys.readouterr().out


def test_ci_is_akisinda_kabul_testleri_adimi_var():
    ci = (REPO / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    adapters_isi = ci.split("\n  gateway:")[0]
    assert "pytest ../tools/kabul" in adapters_isi
    assert "Kabul betiği testleri" in adapters_isi


def test_dogrulanmadi_sonucu_oncelik_ve_cikis_kodu():
    gecti, kaldi, elle, dogr = kabul.GECTI, kabul.KALDI, kabul.ELLE, kabul.DOGRULANMADI
    alt = lambda *sonuclar: [kabul.AltSonuc(f"a{i}", x) for i, x in enumerate(sonuclar)]  # noqa: E731
    assert kabul._toplu_sonuc(alt(gecti, dogr)) == dogr
    assert kabul._toplu_sonuc(alt(dogr, elle)) == elle  # öncelik: KALDI > ELLE > DOGRULANMADI > GECTI
    assert kabul._toplu_sonuc(alt(dogr, elle, kaldi)) == kaldi
    assert kabul._toplu_sonuc(alt(gecti, gecti)) == gecti

    def ks(sonuc):
        return kabul.KSonuc("K9", "b", sonuc, "ö")

    assert kabul.cikis_kodu([ks(gecti)]) == 0
    assert kabul.cikis_kodu([ks(gecti), ks(dogr)]) == 2  # DOGRULANMADI ile 'hepsi geçti' denmez
    assert kabul.cikis_kodu([ks(elle), ks(dogr)]) == 2
    assert kabul.cikis_kodu([ks(dogr), ks(kaldi)]) == 1


def test_rapor_dogrulanmadi_sayar_ve_gecti_demez():
    r = kabul.rapor_uret([kabul.KSonuc("K1", "b", kabul.GECTI, "ö"), kabul.KSonuc("K5", "b", kabul.DOGRULANMADI, "ö")], "<kapı>", "2026-12-21T10:00:00+03:00")
    assert "1 GECTI, 0 KALDI, 0 ELLE, 1 DOGRULANMADI" in r
    assert "Genel: **DOGRULANMADI**" in r
    assert "kapı kanıtı sayılmaz" in r and "Çıkış kodu: 2" in r


def test_cli_bilinmeyen_k_kodu_cikis_64(fake, monkeypatch):
    monkeypatch.setenv("HUKUK_MCP_TOKEN", fake.token)
    assert kabul.main(["--mcp-url", fake.url, "--sadece", "K9"]) == 64
