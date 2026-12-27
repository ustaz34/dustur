"""Python alıcı örneği (`tools/proje-takip/alici/python.py`; tasarım 2026-12-27 proje aboneliği §8.2, K8). Node ikizinin sınaması `gateway/test/proje-takip-alici.test.ts`tedir.

Örnek, kullanıcının kuracağı `cryptography` paketini ister; paket bu projenin bağımlılığı değildir. Kurulu değilse yerine aşağıdaki RFC 8032 başvuru uygulaması konur: sınama atlanmaz, imza yine gerçekten doğrulanır.
Mesajları da o uygulama imzalar. Belirtimin yayımlanmış örneği ikisini birden bağlar.
"""

import base64
import hashlib
import http.client
import importlib.util
import json
import sys
import threading
import types
from pathlib import Path

import pytest

BETIK = Path(__file__).resolve().parents[2] / "tools" / "proje-takip" / "alici" / "python.py"

# --- ed25519 (RFC 8032 §5.1, §6 başvuru uygulaması) -------------------------------------------------------------------

P = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, P - 2, P) % P
KOK_EKSI_1 = pow(2, (P - 1) // 4, P)


def _topla(a, b):
    x = (a[1] - a[0]) * (b[1] - b[0]) % P
    y = (a[1] + a[0]) * (b[1] + b[0]) % P
    z, w = 2 * a[3] * b[3] * D % P, 2 * a[2] * b[2] % P
    e, f, g, h = y - x, w - z, w + z, y + x
    return e * f % P, g * h % P, f * g % P, e * h % P


def _carp(s, n):
    sonuc = (0, 1, 1, 0)
    while s > 0:
        if s & 1:
            sonuc = _topla(sonuc, n)
        n = _topla(n, n)
        s >>= 1
    return sonuc


def _x_bul(y, isaret):
    if y >= P:
        return None
    kare = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    x = pow(kare, (P + 3) // 8, P)
    if (x * x - kare) % P != 0:
        x = x * KOK_EKSI_1 % P
    if (x * x - kare) % P != 0 or (x == 0 and isaret):
        return None
    return x if x & 1 == isaret else P - x


def _sikistir(n):
    ters = pow(n[2], P - 2, P)
    return (n[1] * ters % P | (n[0] * ters % P & 1) << 255).to_bytes(32, "little")


def _ac(b):
    y = int.from_bytes(b, "little")
    isaret, y = y >> 255, y & (1 << 255) - 1
    x = _x_bul(y, isaret)
    return None if x is None else (x, y, 1, x * y % P)


_GY = 4 * pow(5, P - 2, P) % P
_GX = _x_bul(_GY, 0)
G = (_GX, _GY, 1, _GX * _GY % P)


def _ozet_sayi(*parcalar):
    return int.from_bytes(hashlib.sha512(b"".join(parcalar)).digest(), "little") % L


def _genislet(tohum):
    h = hashlib.sha512(tohum).digest()
    return int.from_bytes(h[:32], "little") & (1 << 254) - 8 | 1 << 254, h[32:]


def acik_anahtar(tohum: bytes) -> bytes:
    return _sikistir(_carp(_genislet(tohum)[0], G))


def imza_at(tohum: bytes, mesaj: bytes) -> bytes:
    a, onek = _genislet(tohum)
    acik = _sikistir(_carp(a, G))
    r = _ozet_sayi(onek, mesaj)
    rs = _sikistir(_carp(r, G))
    return rs + ((r + _ozet_sayi(rs, acik, mesaj) * a) % L).to_bytes(32, "little")


def imza_tutuyor(acik: bytes, imza: bytes, mesaj: bytes) -> bool:
    a, r, s = _ac(acik), _ac(imza[:32]), int.from_bytes(imza[32:], "little")
    if a is None or r is None or s >= L:
        return False
    sol, sag = _carp(s, G), _topla(r, _carp(_ozet_sayi(imza[:32], acik, mesaj), a))
    return (sol[0] * sag[2] - sag[0] * sol[2]) % P == 0 and (sol[1] * sag[2] - sag[1] * sol[2]) % P == 0


def _yedek_cryptography() -> dict[str, types.ModuleType]:
    """Örneğin kullandığı iki ad."""

    class InvalidSignature(Exception):
        pass

    class Ed25519PublicKey:
        def __init__(self, b: bytes) -> None:
            self._b = b

        @classmethod
        def from_public_bytes(cls, b: bytes) -> "Ed25519PublicKey":
            return cls(b)

        def verify(self, imza: bytes, mesaj: bytes) -> None:
            if not imza_tutuyor(self._b, imza, mesaj):
                raise InvalidSignature

    adlar = ["cryptography", "cryptography.exceptions", "cryptography.hazmat", "cryptography.hazmat.primitives", "cryptography.hazmat.primitives.asymmetric", "cryptography.hazmat.primitives.asymmetric.ed25519"]
    moduller = {ad: types.ModuleType(ad) for ad in adlar}
    moduller["cryptography.exceptions"].InvalidSignature = InvalidSignature
    moduller[adlar[-1]].Ed25519PublicKey = Ed25519PublicKey
    return moduller


@pytest.fixture(scope="module")
def ornek():
    with pytest.MonkeyPatch.context() as m:
        if importlib.util.find_spec("cryptography") is None:
            for ad, modul in _yedek_cryptography().items():
                m.setitem(sys.modules, ad, modul)
        belirtim = importlib.util.spec_from_file_location("bildirim_alicisi", BETIK)
        modul = importlib.util.module_from_spec(belirtim)
        belirtim.loader.exec_module(modul)
        yield modul


# --- mesaj ------------------------------------------------------------------------------------------------------------

UC = "uc_ornek"
SIMDI = 1_799_901_780
GUN = 86_400
A, B = bytes(range(32)), bytes(range(1, 33))
HABER = {"type": "mevzuat.haber", "timestamp": "2027-01-14T04:43:00.000Z", "data": {"id": "rg:2027-01-14/0/1:p1", "baslik": "Kişisel Verilerin Korunması «ğüşıöç»"}}


def whpk(tohum: bytes) -> str:
    return "whpk_" + base64.b64encode(acik_anahtar(tohum)).decode()


def mesaj(govde=HABER, *, kimlik="rg:2027-01-14/0/1:p1", an=SIMDI, uc=UC, tohumlar=(A,)):
    ham = (govde if isinstance(govde, str) else json.dumps(govde, ensure_ascii=False)).encode()
    ozet = hashlib.sha256(f"{uc}.{kimlik}.{an}.".encode() + ham).digest()
    imzalar = " ".join("v2a," + base64.b64encode(imza_at(t, ozet)).decode() for t in tohumlar)
    return {"webhook-id": kimlik, "webhook-timestamp": str(an), "webhook-signature": imzalar}, ham


class Kurulum:
    def __init__(self, ornek, anahtarlar=None, depo=None, isle=None):
        self.gelen, self.an = [], SIMDI
        self.alici = ornek.Alici(UC, anahtarlar if anahtarlar is not None else [whpk(A)], isle or (lambda *g: self.gelen.append(g)), depo, lambda: self.an)

    def yolla(self, m):
        return self.alici.karsila(*m)


# --- sınamalar --------------------------------------------------------------------------------------------------------


def test_basvuru_uygulamasi_ve_ornek_belirtimin_imzasini_tutar(ornek):
    # https://github.com/standard-webhooks/standard-webhooks, spec/standard-webhooks.md «Asymmetric signatures»; yayımlanmış örnek, gizli değildir.
    acik = "_".join(["whpk", "uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w="])
    basliklar = {
        "webhook-id": "msg_2KWPBgLlAfxdpx2AI54pPJ85f4W",
        "webhook-timestamp": "1674087231",
        "webhook-signature": "v2a,kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==",
    }
    govde = b'{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}'
    gelen = []
    alici = ornek.Alici("ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb", [acik], lambda *g: gelen.append(g), None, lambda: 1_674_087_231)
    assert alici.karsila(basliklar, govde) == (200, None)
    assert gelen[0][1] == "contact.created" and gelen[0][3] is False
    ozet = hashlib.sha256(b"ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb.msg_2KWPBgLlAfxdpx2AI54pPJ85f4W.1674087231." + govde).digest()
    assert imza_tutuyor(base64.b64decode(acik[5:]), base64.b64decode(basliklar["webhook-signature"][4:]), ozet)


def test_dogru_mesaj_bir_kez_islenir_yinelenene_200(ornek):
    k = Kurulum(ornek)
    assert k.yolla(mesaj()) == (200, None)
    assert k.yolla(mesaj()) == (200, None)
    assert k.yolla(mesaj(an=SIMDI + 60)) == (200, None)
    assert k.gelen == [("rg:2027-01-14/0/1:p1", "mevzuat.haber", HABER["data"], True)]


def test_degismis_mesaj_reddedilir(ornek):
    k = Kurulum(ornek)
    b, govde = mesaj()
    imza = b["webhook-signature"]
    bozuklar = [
        (b, govde[:20] + bytes([govde[20] ^ 1]) + govde[21:]),
        ({**b, "webhook-id": "rg:2027-01-14/0/2:p1"}, govde),
        ({**b, "webhook-timestamp": str(SIMDI + 1)}, govde),
        ({**b, "webhook-signature": imza[:10] + ("B" if imza[10] == "A" else "A") + imza[11:]}, govde),
        ({**b, "webhook-signature": imza.replace("v2a,", "v1a,")}, govde),
        ({**b, "webhook-signature": ""}, govde),
        ({**b, "webhook-timestamp": "١٢٣"}, govde),
        ({}, govde),
    ]
    for m in bozuklar:
        assert k.yolla(m) == (401, None)
    assert k.gelen == []


@pytest.mark.parametrize(("fark", "kod"), [(-301, 401), (301, 401), (-299, 200)])
def test_zaman_bes_dakika(ornek, fark, kod):
    assert Kurulum(ornek).yolla(mesaj(an=SIMDI + fark))[0] == kod


def test_bilinmeyen_anahtar_ve_baska_uc_reddedilir(ornek):
    k = Kurulum(ornek)
    assert k.yolla(mesaj(tohumlar=(B,)))[0] == 401
    assert k.yolla(mesaj(uc="uc_baska"))[0] == 401


def test_anahtar_yenilenirken_ikisi_de_gecerli(ornek):
    m = mesaj(tohumlar=(B, A))
    assert Kurulum(ornek).yolla(m)[0] == 200
    assert Kurulum(ornek, [whpk(B)]).yolla(m)[0] == 200
    assert Kurulum(ornek, [whpk(B), whpk(A)]).yolla(mesaj())[0] == 200


@pytest.mark.parametrize("anahtarlar", [[], ["whpk_kisa"], [whpk(A) + "\n"]])
def test_bozuk_ayar_bastan_reddedilir(ornek, anahtarlar):
    with pytest.raises(ValueError, match="anahtar"):
        Kurulum(ornek, anahtarlar)


def test_sinamaya_uc_kimligiyle_hesaplanan_yanit_doner(ornek):
    k = Kurulum(ornek)
    m = mesaj({"type": "takip.sinama", "data": {"deger": "deneme"}}, kimlik="sinama:1")
    beklenen = (200, {"dogrulama": "6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo="})
    assert k.yolla(m) == beklenen
    assert k.yolla(m) == beklenen  # yeniden deneme de yanıtlanır
    assert k.gelen == []
    assert k.yolla(({**m[0], "webhook-signature": "v2a,x"}, m[1])) == (401, None)


def test_turler_taninmayan_atilmaz_kaydedilir(ornek):
    k = Kurulum(ornek)
    for i, tur in enumerate(["takip.durum", "takip.nabiz", "takip.yeni_tur"]):
        assert k.yolla(mesaj({"type": tur, "data": {}}, kimlik=f"m{i}")) == (200, None)
    assert [(g[1], g[3]) for g in k.gelen] == [("takip.durum", True), ("takip.nabiz", True), ("takip.yeni_tur", False)]


@pytest.mark.parametrize("govde", ["{", "[]", "null", '{"data":{}}', '{"type":"takip.sinama","data":[]}'])
def test_imzasi_dogru_bozuk_govde_400(ornek, govde):
    assert Kurulum(ornek).yolla(mesaj(govde)) == (400, None)


def test_program_hata_verirse_500_yeniden_gelen_islenir(ornek):
    islenen, bozuk = [], [True]

    def isle(kimlik, *_):
        if bozuk[0]:
            raise RuntimeError("veritabanı kapalı")
        islenen.append(kimlik)

    k = Kurulum(ornek, isle=isle)
    assert k.yolla(mesaj())[0] == 500
    bozuk[0] = False
    assert [k.yolla(mesaj())[0] for _ in range(2)] == [200, 200]
    assert len(islenen) == 1


def test_sekiz_gun_nabiz_gelmezse_uyarir(ornek):
    k = Kurulum(ornek)
    k.an += 8 * GUN - 1
    assert k.alici.nabiz_denetle() is None
    k.an += 1
    assert "8 gündür nabız gelmedi" in k.alici.nabiz_denetle()
    k.yolla(mesaj(an=k.an))
    assert k.alici.nabiz_denetle() is not None
    k.yolla(mesaj({"type": "takip.nabiz", "data": {"son_okuma": None}}, kimlik="nabiz:1", an=k.an))
    assert k.alici.nabiz_denetle() is None


def test_dosya_deposu_yeniden_baslayinca_unutmaz(ornek, tmp_path):
    yol = tmp_path / "durum.json"
    Kurulum(ornek, depo=ornek.DosyaDeposu(yol)).yolla(mesaj())
    ikinci = Kurulum(ornek, depo=ornek.DosyaDeposu(yol))
    ikinci.an += 60
    assert ikinci.yolla(mesaj())[0] == 200
    assert ikinci.gelen == []
    assert json.loads(yol.read_text("utf-8"))["baslangic"] == SIMDI
    yol.write_text("{", "utf-8")
    with pytest.raises(ValueError):
        Kurulum(ornek, depo=ornek.DosyaDeposu(yol))


def test_eski_kimlikler_silinir(ornek):
    depo = ornek.BellekDeposu()
    k = Kurulum(ornek, depo=depo)
    k.yolla(mesaj())
    k.an += 201 * GUN
    k.yolla(mesaj(kimlik="yeni", an=k.an))
    assert list(depo.oku()["gorulen"]) == ["yeni"]


def test_http_sinama_yaniti_ve_buyuk_govde(ornek):
    k = Kurulum(ornek)
    sunucu = ornek.sunucu_kur(k.alici, 0)
    threading.Thread(target=sunucu.serve_forever, daemon=True).start()
    try:

        def sor(yontem, basliklar, govde):
            c = http.client.HTTPConnection("127.0.0.1", sunucu.server_address[1], timeout=10)
            try:
                c.request(yontem, "/", govde, basliklar)
                y = c.getresponse()
                return y.status, y.getheader("content-type"), y.read()
            finally:
                c.close()

        kod, tur, govde = sor("POST", *mesaj({"type": "takip.sinama", "data": {"deger": "deneme"}}, kimlik="sinama:1"))
        assert (kod, tur, json.loads(govde)) == (200, "application/json", {"dogrulama": "6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo="})
        assert sor("GET", {}, None)[0] == 501
        assert sor("POST", {"content-length": "70000"}, b"")[0] == 413
    finally:
        sunucu.shutdown()
        sunucu.server_close()
