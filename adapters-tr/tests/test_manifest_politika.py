"""Kaynak manifesti, şema ve politika doğrulayıcısı testleri (Task 2).

Gerçek manifestler `sources/` altındadır (TR işçisi emekli, 2026-12-20: hepsi `egress: worker`; `yargitay`
`durum: kapali`, diğerleri `durum: olculecek`). `tests/manifestler/` onların test
kopyalarıdır: `durum: aktif` ve politikadan geçerler; sonraki görevler bunları `HUKUK_TR_KAYNAKLAR`
ile enjekte eder. Şema `contract/schemas/kaynak-manifest.schema.json` tek şemadır; pydantic modeli onunla
aynı sözleşmeyi taşır (`test_manifest_modeli_semayla_senkron`).

Politika hataları `"<kimlik>: [<kod>] <açıklama>"` biçimindedir; testler koda bakar.
"""

import copy
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
import tomllib
import types
from datetime import date
from functools import cache
from pathlib import Path
from typing import Literal, Union, get_args, get_origin

import pytest
from jsonschema import Draft202012Validator
from pydantic import ValidationError
from referencing import Registry
from referencing.jsonschema import DRAFT202012

from hukuk_tr import manifest as mf
from hukuk_tr import zarf as zr
from hukuk_tr.manifest import (
    Hiz,
    Jeton,
    KapaliDosyasi,
    KapaliKaynak,
    Kapsam,
    Kanarya,
    KaynakManifest,
    ListeBelgeAlanlari,
    ListeBelgeAramasi,
    ListeBelgeAyari,
    VeriAyari,
    VeriSozlesmesi,
    ListeBelgeGovdesi,
    ManifestHatasi,
    Olcum,
    dogrula_hepsi,
    izin_dosyasi_var_mi,
    kapali_liste,
    kova_hatalari,
    manifest_yukle,
    politika_hatalari,
    tum_manifestler,
    yaml_oku,
)

KOK = Path(__file__).resolve().parents[2]
SEMA_YOLU = KOK / "contract" / "schemas" / "kaynak-manifest.schema.json"
GERCEK = KOK / "sources"
TEST_MANIFESTLERI = Path(__file__).resolve().parent / "manifestler"
IZINLER = KOK / "docs" / "izinler"
URETILEN = KOK / "gateway" / "src" / "uretilen" / "manifestler.json"

ETKIN = frozenset(json.loads((KOK / "gateway" / "test" / "etkin-kaynaklar.json").read_text(encoding="utf-8")))
"""Etkin kaynakların tek listesi; kapının testi de (`manifest-uretimi.test.ts`) onu okur. Kaynak açılırken ya da kapatılırken manifestin `durum` satırıyla birlikte burada bir satır değişir."""
BES = ("aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay")
KVKK = "kvkk"
"""Görev 7: kullanıcı onayıyla `aktif` ve TLS köprüsü (`egress: kap`) kullanan tek kaynak. BES'in "hiçbiri aktif değil, ham saklama açık" varsayımlarına uymaz:
kendi vakaları aşağıdaki `test_kvkk_*` testlerindedir."""
LISTE_KURULLARI = ("rekabet", "reklam", "spk")
"""Tur 13: liste sayfası okunan kurullar (`genel_adaptor`). 2026-12-24 onayıyla `aktif`, ham kopya tutulmaz; değerleri `test_liste_kurullari_*` testlerindedir."""
IKINCI_DILIM = ("arabuluculuk", "bilirkisilik", "cigm", "csgb", "higm", "hsk", "rtuk", "tbb", "yuksekogretim")
"""Tur 17: liste sayfası okunan dokuz kurum. 2026-12-25 onayıyla `aktif`, ham kopya tutulmaz; değerleri `test_ikinci_dilim_*` testlerindedir."""
UYUSMAZLIK = "uyusmazlik"
"""Tur 17: aynı dilimden, kendi uyarlayıcısıyla (`genel_adaptor: null`). 25 Aralık 2026: eski yıllardan on karardan birinde açık ad çıktı; kaynak yalnız künyeyle açık, metni verilmez (izin belgesi §6)."""
VALILIKLER = ("giresunvalilik", "mersinvalilik", "sanliurfavalilik")
"""Tur 18: genel emir listeleri. Metin yalnız Şanlıurfa'da verilir; değerleri `test_valilik_*` testlerindedir."""
BELEDIYELER = ("bursabelediye", "denizlibelediye", "gaziantepbelediye", "kayseribelediye")
"""Tur 18: yönetmelik listeleri. Metin Kayseri ile Gaziantep'te verilir; değerleri `test_belediyeler.py`dedir."""
VERI_LISTELERI = ("ab_baskanligi", "adana_bam", "ankara_bam", "ankara_bim", "ankara_meclis", "cte_istatistik", "disisleri_arsiv", "erzurum_bam")
VERI_OZEL = ("cellar", "clout", "hcch", "tbmm", "tufe", "untc")
VERI_KAYNAKLARI = (*VERI_LISTELERI, *VERI_OZEL)
"""Tur 18: kanun ve karar olmayan resmî veri (`veri` bloğu, `resmi_veri` aracı). Değerleri `test_veri_listeleri_*` testlerindedir. `VERI_OZEL` liste okumaz, kendi
uyarlayıcısı vardır (`genel_adaptor: null`): yabancı resmî kaynaklar ve TBMM'nin açık arşivi."""
ACIK_VERI = ("izmir_acik_veri",)
"""Tur 18: belediyelerin açık veri portalları; `veri` bloğu var, liste sayfası okunmaz (`genel_adaptor` yok). Değerleri `test_acik_veri_*` testlerindedir."""
AIHM = "hudoc"
TUR_34 = (AIHM, "btk", "sayistay", "tcmb", "bddk")
"""Tur 34: AİHM kararları (`.gov.tr` dışı, `EK_IZINLI_HOSTLAR`da), BTK Kurul ve Sayıştay daire kararları, TCMB mevzuatı, BDDK mevzuatı (TLS köprüsünden); kendi uyarlayıcıları vardır. 29 Aralık 2026 onayıyla `aktif`, ham kopya tutulmaz."""
IKI_B = ("tihek", "kgk", "bedk")
"""Tur 18, 2(b): `kurum_karari_ara`nın üç kurumu. Metin yalnız KGK'de verilir; değerleri `test_iki_b_*` testlerindedir."""
TUMU = tuple(sorted((*BES, KVKK, *LISTE_KURULLARI, *IKINCI_DILIM, UYUSMAZLIK, *VALILIKLER, *BELEDIYELER, *IKI_B, *VERI_KAYNAKLARI, *ACIK_VERI, *TUR_34)))
UCUNCU_DILIM_RAPORU = "docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md"
TEST_KANARYA_TARIHI = "2026-12-21"  # olcum.tarih (2026-12-21) ile aynı ya da sonrası: `tarih_sirasi` kuralı
_SIL = object()  # alanı sil


# --- yardımcılar -------------------------------------------------------------------


def _durum(kimlik: str) -> str:
    """Kaynağın beklenen `durum`u: `yargitay` kapalıdır, öbürleri `ETKIN`dedir ya da ölçülecektir."""
    return "aktif" if kimlik in ETKIN else "kapali" if kimlik == "yargitay" else "olculecek"


def _json(yol: Path):
    return json.loads(yol.read_text(encoding="utf-8"))


@cache
def _sema() -> dict:
    return _json(SEMA_YOLU)


@cache
def _dogrulayici(tanim: str | None = None) -> Draft202012Validator:
    """Bağımsız (manifest.py'den bağımsız) şema doğrulayıcısı; `tanim` `$defs` içindeki bir tanımdır."""
    sema = _sema()
    kayit = Registry().with_resource(sema["$id"], DRAFT202012.create_resource(sema))
    hedef = sema if tanim is None else {"$ref": f"{sema['$id']}#/$defs/{tanim}"}
    return Draft202012Validator(hedef, registry=kayit)


def _sema_kabul(veri, tanim: str | None = None) -> bool:
    return _dogrulayici(tanim).is_valid(veri)


def _model_kabul(model, veri) -> bool:
    try:
        model.model_validate(veri)
    except ValidationError:
        return False
    return True


def _gercek(kimlik: str) -> dict:
    return yaml_oku(GERCEK / f"{kimlik}.yaml")


def _test_kopyasi(kimlik: str) -> dict:
    return yaml_oku(TEST_MANIFESTLERI / f"{kimlik}.yaml")


def _ayarla(veri: dict, yol: str, deger) -> dict:
    """`veri`yi derin kopyalar; noktalı `yol`daki alanı değiştirir (ya da `_SIL` ise siler)."""
    veri = copy.deepcopy(veri)
    *ust, son = yol.split(".")
    hedef = veri
    for parca in ust:
        hedef = hedef[int(parca)] if isinstance(hedef, list) else hedef[parca]
    anahtar = int(son) if isinstance(hedef, list) else son
    if deger is _SIL:
        del hedef[anahtar]
    else:
        hedef[anahtar] = deger
    return veri


def _manifest(**degisiklik) -> KaynakManifest:
    """Politikadan geçen `bedesten` test kopyası; `degisiklik` noktalı yolları (`__` ile) değiştirir."""
    veri = _test_kopyasi("bedesten")
    for yol, deger in degisiklik.items():
        veri = _ayarla(veri, yol.replace("__", "."), deger)
    return KaynakManifest.model_validate(veri)


def _kodlar(hatalar: list[str]) -> set[str]:
    kodlar = set()
    for hata in hatalar:
        eslesme = re.fullmatch(r"[a-z_]+: \[([a-z_]+)\] .+", hata)
        assert eslesme, f"hata biçimi bozuk: {hata!r}"
        kodlar.add(eslesme.group(1))
    return kodlar


def _izin(dizin: Path, kimlik: str = "bedesten", tarih: str = "2026-12-19", *, robots: str = "bilinmiyor", kosullar: str = "bilinmiyor", **baslik) -> Path:
    """Makine okunur başlıklı (YAML ön madde) kullanıcı onay belgesi. `baslik` alanları ezer; değeri `None` olan alan başlıktan çıkarılır."""
    alanlar = {"kaynak": kimlik, "karar": "onaylandi", "karar_veren": "kullanici", "karar_tarihi": tarih, "robots": robots, "kosullar": kosullar}
    alanlar.update(baslik)
    satirlar = [f"{ad}: {json.dumps(deger, ensure_ascii=False)}" for ad, deger in alanlar.items() if deger is not None]
    yol = dizin / f"{kimlik}-{tarih}.md"
    yol.write_text("---\n" + "\n".join(satirlar) + "\n---\n\n# Kullanıcı onayı (test)\n", encoding="utf-8")
    return yol


def _none_temizle(deger):
    """Sözlüklerdeki None değerli anahtarları özyinelemeli atar (atlanan null alanlar eşit sayılsın)."""
    if isinstance(deger, dict):
        return {k: _none_temizle(v) for k, v in deger.items() if v is not None}
    if isinstance(deger, list):
        return [_none_temizle(v) for v in deger]
    return deger


NUMARASIZ = {"sayi": None, "esas": None, "tarih": None, "konu": None}


def _liste_ayari(**degisiklik) -> dict:
    """Geçerli bir `genel_adaptor` bloğu (sentetik; adresi `bedesten` test kopyasının izinli hostundadır). `_SIL` değerli alan çıkarılır."""
    ayar = {
        "tur": "liste_belge",
        "kurum": "Örnek Kurul",
        "tanim": "Örnek Kurul",
        "belge_turu": "ORNEK_BULTENI",
        "tip": "kurum_belgesi",
        "sinif": "karar",
        "baslik": "{sayi} sayılı örnek bülten",
        "adres": "https://mevzuat.adalet.gov.tr/bultenler/{yil}",
        "sayfa_parametresi": "s",
        "sayfa_satiri": 30,
        "baglanti": "/data/[^\"]+[.]pdf",
        "alinan": None,
        "kimlik_kalibi": None,
        "numara_uzakligi": 120,
        "alanlar": {"sayi": "([0-9]+) sayılı", "esas": None, "tarih": "([0-9.]{10})", "konu": None},
        "arama": {"yontem": "get", "metin": "metin", "baslik": "baslik", "sayi": "sayi", "sabit": {}},
        "metin": "izinli_bolumler",
        "izinli_basliklar": ["Örnek başlık"],
        "belge": None,
        "sabit_not": None,
    }
    return {ad: deger for ad, deger in {**ayar, **degisiklik}.items() if deger is not _SIL}


# --- Robots ve koşullar ------------------------------------------------------------


def test_aktif_icin_robots_izinli_ya_da_yok_404_ve_kosullar_izinli(tmp_path):
    for robots in ("izinli", "yok_404"):
        assert politika_hatalari(_manifest(robots=robots, kosullar="izinli"), tmp_path) == []
    assert _kodlar(politika_hatalari(_manifest(robots="bilinmiyor"), tmp_path)) == {"robots"}
    assert _kodlar(politika_hatalari(_manifest(kosullar="bilinmiyor"), tmp_path)) == {"kosullar"}
    # aktif olmayan kaynakta robots ve koşullar kuralı işlemez (durumlarını korurlar)
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        gri = _manifest(durum=durum, robots="bilinmiyor", kosullar="bilinmiyor")
        assert politika_hatalari(gri, tmp_path) == [], durum


def test_robots_kisitli_ya_da_yasak_aktif_olamaz(tmp_path):
    """İzin dosyası yokken `kisitli` ve `yasak` aktif olamaz (`bilinmiyor` için aşağıya bakın)."""
    for robots in ("kisitli", "yasak"):
        assert _kodlar(politika_hatalari(_manifest(robots=robots), tmp_path)) == {"robots"}, robots
        assert _kodlar(politika_hatalari(_manifest(robots=robots), tmp_path / "yok")) == {"robots"}, robots
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        for robots in ("kisitli", "yasak", "bilinmiyor"):
            assert politika_hatalari(_manifest(durum=durum, robots=robots), tmp_path) == [], (durum, robots)


def test_robots_yasak_izin_dosyasiyla_bile_aktif_olamaz(tmp_path):
    """`robots: yasak` için istisna yoktur: kullanıcı onayı (docs/izinler) da yasağı kaldırmaz (spec §11a)."""
    _izin(tmp_path, robots="yasak", kosullar="bilinmiyor")  # bedesten-2026-12-19.md
    assert izin_dosyasi_var_mi("bedesten", tmp_path)
    hatalar = politika_hatalari(_manifest(robots="yasak"), tmp_path)
    assert _kodlar(hatalar) == {"robots"}
    assert "istisna yok" in hatalar[0]
    # koşullar da bozuksa o ayrıca istisnayla kurtulur; robots yine kalır
    assert _kodlar(politika_hatalari(_manifest(robots="yasak", kosullar="bilinmiyor"), tmp_path)) == {"robots"}


@pytest.mark.parametrize("robots", ["kisitli", "bilinmiyor"])
def test_robots_kisitli_ya_da_bilinmiyor_izin_dosyasi_yoksa_aktif_olamaz(tmp_path, robots):
    m = _manifest(robots=robots)
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"robots"}
    assert _kodlar(politika_hatalari(m, tmp_path / "yok")) == {"robots"}  # izin dizini hiç yoksa da
    _izin(tmp_path, "aym")  # başka kaynağın izni kurtarmaz
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"robots"}


@pytest.mark.parametrize("robots", ["kisitli", "bilinmiyor"])
def test_robots_kisitli_ya_da_bilinmiyor_izin_dosyasiyla_aktif_olabilir(tmp_path, robots):
    """Spec §11a: `bilinmiyor`/`kisitli` durumlar yalnız kullanıcının docs/izinler onayıyla aktif olur."""
    _izin(tmp_path, "bedesten", "2026-12-19", robots=robots, kosullar="izinli")
    assert politika_hatalari(_manifest(robots=robots), tmp_path) == []
    # aynı belge koşulları da kapsar (tek onay belgesi kaynak başınadır): başlık manifestle aynı değerleri taşırsa
    _izin(tmp_path, "bedesten", "2026-12-19", robots=robots, kosullar="bilinmiyor")
    assert politika_hatalari(_manifest(robots=robots, kosullar="bilinmiyor"), tmp_path) == []


def test_mevzuat_gov_gercek_durumu_robots_ve_kosullar_bilinmiyor_izinle_aktif(tmp_path):
    """mevzuat.gov.tr: robots IP engeli yüzünden okunamadı (bilinmiyor), koşullar bilinmiyor."""
    veri = _ayarla(_test_kopyasi("mevzuat_gov"), "robots", "bilinmiyor")
    veri = _ayarla(veri, "kosullar", "bilinmiyor")
    m = KaynakManifest.model_validate(veri)
    assert (m.durum, m.robots, m.kosullar) == ("aktif", "bilinmiyor", "bilinmiyor")
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"robots", "kosullar"}  # izinsiz: ikisi de
    _izin(tmp_path, "mevzuat_gov", "2026-12-19", robots="bilinmiyor", kosullar="bilinmiyor")
    assert politika_hatalari(m, tmp_path) == []


@pytest.mark.parametrize("kosullar", ["bilinmiyor", "kisitli", "yazili_izin_gerekli"])
def test_kosullar_bilinmiyor_aktif_olamaz_izin_dosyasi_yoksa(tmp_path, kosullar):
    m = _manifest(kosullar=kosullar)
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"kosullar"}
    # izin dizini hiç yoksa da aynı sonuç
    assert _kodlar(politika_hatalari(m, tmp_path / "yok")) == {"kosullar"}


@pytest.mark.parametrize("kosullar", ["bilinmiyor", "kisitli", "yazili_izin_gerekli"])
def test_izin_dosyasi_varsa_istisna_gecerli(tmp_path, kosullar):
    m = _manifest(kosullar=kosullar)
    _izin(tmp_path, "bedesten", "2026-12-19", robots="izinli", kosullar=kosullar)
    assert politika_hatalari(m, tmp_path) == []
    assert izin_dosyasi_var_mi("bedesten", tmp_path)


def test_izin_dosyasi_adi_kimlik_ve_tarih_icermeli(tmp_path):
    m = _manifest(kosullar="bilinmiyor")
    gecersizler = [
        "aym-2026-12-19.md",  # başka kaynağın izni
        "bedesten.md",  # tarihsiz
        "bedesten-2026-13-45.md",  # takvimde olmayan ay
        "bedesten-2026-02-30.md",  # takvimde olmayan gün (biçim geçerli)
        "bedesten-19-12-2026.md",  # yanlış tarih biçimi
        "bedesten-2026-12-19.txt",  # yanlış uzantı
        "bedesten_x-2026-12-19.md",  # kimlik öneki taklidi
        "xbedesten-2026-12-19.md",
        ".gitkeep",
    ]
    for ad in gecersizler:
        (tmp_path / ad).write_text("x", encoding="utf-8")
    (tmp_path / "bedesten-2026-12-18.md").mkdir()  # dosya değil dizin
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"kosullar"}
    _izin(tmp_path, "bedesten", "2026-12-20", robots="izinli", kosullar="bilinmiyor")
    assert politika_hatalari(m, tmp_path) == []


# --- İzin belgesi İÇERİĞİ (son inceleme 4/5 I-2) -----------------------------------
# Eskiden yalnız dosya ADI aranıyordu: boş bir `yeni-9999-12-31.md` kapıyı açıyordu.

BUGUN = date(2026, 12, 21)


def _izin_hata_kodlari(m, dizin, bugun=BUGUN) -> set[str]:
    return _kodlar(politika_hatalari(m, dizin, bugun=bugun))


def test_bos_ya_da_basliksiz_izin_dosyasi_kapiyi_acmaz(tmp_path):
    m = _manifest(kosullar="bilinmiyor")
    (tmp_path / "bedesten-2026-12-19.md").write_text("", encoding="utf-8")
    assert izin_dosyasi_var_mi("bedesten", tmp_path)  # yalnız ad denetimi
    kodlar = _izin_hata_kodlari(m, tmp_path)
    assert {"kosullar", "izin_baslik"} <= kodlar
    (tmp_path / "bedesten-2026-12-19.md").write_text("# Kullanıcı onayladı (başlıksız)\n\nKarar: onaylandı\n", encoding="utf-8")
    assert "izin_baslik" in _izin_hata_kodlari(m, tmp_path)
    # başlık dosyanın BAŞINDA olmalı: gövdede '---' ile açılan blok sayılmaz
    (tmp_path / "bedesten-2026-12-19.md").write_text("# Başlık\n\n---\nkaynak: bedesten\n---\n", encoding="utf-8")
    assert "izin_baslik" in _izin_hata_kodlari(m, tmp_path)
    # kapanmayan başlık
    (tmp_path / "bedesten-2026-12-19.md").write_text("---\nkaynak: bedesten\n", encoding="utf-8")
    assert "izin_baslik" in _izin_hata_kodlari(m, tmp_path)


@pytest.mark.parametrize(
    ("baslik", "kod"),
    [
        ({"karar": "beklemede"}, "izin_baslik"),
        ({"karar": None}, "izin_baslik"),  # eksik alan
        ({"karar_veren": "ajan"}, "izin_baslik"),
        ({"karar_veren": "denetleyici"}, "izin_baslik"),
        ({"robots": "belki"}, "izin_baslik"),
        ({"kosullar": None}, "izin_baslik"),
        ({"ekstra": "x"}, "izin_baslik"),  # yazım hatası/bilinmeyen alan
        ({"karar_tarihi": "2026-02-30"}, "izin_baslik"),  # takvimde olmayan gün
        ({"karar_tarihi": "19-12-2026"}, "izin_baslik"),
        ({"ham_saklama": "evet"}, "izin_baslik"),
        ({"kaynak": "aym"}, "izin_uyusmazligi"),  # başka kaynağın belgesi dosya adını taklit ediyor
        ({"robots": "izinli"}, "izin_uyusmazligi"),  # manifestte bilinmiyor
        ({"kosullar": "izinli"}, "izin_uyusmazligi"),
        ({"robots": "kisitli"}, "izin_uyusmazligi"),
        ({"karar_tarihi": "2026-12-18"}, "izin_tarih"),  # dosya adındaki tarihle aynı değil
        ({"ham_saklama": False}, "izin_uyusmazligi"),  # manifestte ham_saklama: true
    ],
)
def test_izin_basligi_gecersiz_ya_da_manifestle_uyusmuyorsa_kapi_acilmaz(tmp_path, baslik, kod):
    m = _manifest(robots="bilinmiyor", kosullar="bilinmiyor")
    _izin(tmp_path, "bedesten", "2026-12-19", **baslik)
    kodlar = _izin_hata_kodlari(m, tmp_path)
    assert kod in kodlar, kodlar
    assert {"robots", "kosullar"} <= kodlar  # istisna verilmedi


def test_gecerli_baslik_istege_bagli_ham_saklamayi_manifestle_karsilastirir(tmp_path):
    m = _manifest(robots="bilinmiyor", kosullar="bilinmiyor")
    assert m.ham_saklama is True
    _izin(tmp_path, "bedesten", "2026-12-19", ham_saklama=True)
    assert politika_hatalari(m, tmp_path, bugun=BUGUN) == []
    _izin(tmp_path, "bedesten", "2026-12-19", ham_saklama=None)  # alan yok: kullanıcı kararı bekleyen politika, belge sessiz kalabilir
    assert politika_hatalari(m, tmp_path, bugun=BUGUN) == []


def test_gelecek_tarihli_izin_belgesi_kapiyi_acmaz(tmp_path):
    m = _manifest(kosullar="bilinmiyor")
    _izin(tmp_path, "bedesten", "9999-12-31", robots="izinli", kosullar="bilinmiyor")  # boş-adlı sahte onay saldırısının başlıklı hali
    kodlar = _izin_hata_kodlari(m, tmp_path)
    assert "izin_tarih" in kodlar and "kosullar" in kodlar
    # bugünün Türkiye tarihi geçerlidir (UTC+3: gece yarısından sonra UTC'de hâlâ dünkü gün olabilir)
    _izin(tmp_path, "bedesten", "2026-12-21", robots="izinli", kosullar="bilinmiyor")
    assert politika_hatalari(m, tmp_path, bugun=date(2026, 12, 21)) == []
    # bir gün önceki "bugün"de aynı belge gelecek tarihlidir
    assert {"izin_tarih", "kosullar"} <= _izin_hata_kodlari(m, tmp_path, bugun=date(2026, 12, 20))


def test_gecerli_belge_gecersiz_olanin_yaninda_yeterlidir(tmp_path):
    """Kaynağın birden çok belgesi olabilir (yeniden karar): biri geçerliyse kapı açıktır; eskiler yanlış olsa da kayıt olarak kalır."""
    m = _manifest(robots="izinli", kosullar="bilinmiyor")
    (tmp_path / "bedesten-2026-12-01.md").write_text("eski, başlıksız\n", encoding="utf-8")
    _izin(tmp_path, "bedesten", "2026-12-19", robots="izinli", kosullar="bilinmiyor")
    assert politika_hatalari(m, tmp_path, bugun=BUGUN) == []


def test_izin_gerekmeyen_manifestte_belge_denetlenmez(tmp_path):
    """robots/koşullar zaten `izinli` ise belge kapıyı açmaz ve aranmaz; hatalı bir belge de burada hata vermez (yalnız `dogrula_hepsi` yapıyı denetler)."""
    (tmp_path / "bedesten-2026-12-19.md").write_text("bozuk\n", encoding="utf-8")
    assert politika_hatalari(_manifest(robots="izinli", kosullar="izinli"), tmp_path, bugun=BUGUN) == []


# --- Kullanıcının yanıtını bekleyen yer tutucu (`<YANIT-…>`) ---------------------------


def _yanit_bekleyen(dizin: Path, tarih: str, metin: str = "Soruldu, yanıtı: `<YANIT-HAK-SATIRI>`.") -> Path:
    yol = _izin(dizin, "bedesten", tarih, robots="izinli", kosullar="bilinmiyor")
    yol.write_text(yol.read_text(encoding="utf-8") + f"\n{metin}\n", encoding="utf-8")
    return yol


def test_aktif_kaynagin_izin_belgesinde_yanit_bekleyen_yer_tutucu_olamaz(tmp_path):
    """Başlık geçerli olsa da kullanıcıya sorulan şey yanıtsızdır. İleti belgeyi ve bekleyen her yer tutucuyu bir kez sayar."""
    m = _manifest(robots="izinli", kosullar="bilinmiyor")
    _yanit_bekleyen(tmp_path, "2026-12-19", "Yanıtı: `<YANIT-HAK-SATIRI>`.\n\n§8'de yine <YANIT-HAK-SATIRI> ve <YANIT-SAKLAMA SÜRESİ>.")
    hatalar = politika_hatalari(m, tmp_path, bugun=BUGUN)
    assert _kodlar(hatalar) == {"izin_yanit_bekliyor"}
    assert len(hatalar) == 1
    assert "bedesten-2026-12-19.md" in hatalar[0] and "(<YANIT-HAK-SATIRI>, <YANIT-SAKLAMA SÜRESİ>)" in hatalar[0]
    _yanit_bekleyen(tmp_path, "2026-12-19", "Kullanıcı 20 Aralık 2026'da «evet» dedi; <YAYIN-TUR13> yayında doldurulur.")
    assert politika_hatalari(m, tmp_path, bugun=BUGUN) == []


@pytest.mark.parametrize("yazim", [
    "<yanıt-hak-satırı>", "<Yanıt-Hak>", "<YANİT-HAK>", "< YANIT-HAK >", "<YANIT - HAK>", "<YANIT_HAK>", "<YANIT>", "<YANIT–HAK>", "<YANIT HAK SATIRI>", "<YANIT-HAK\nSATIRI>",
])  # fmt: skip
def test_yer_tutucunun_farkli_yazimi_da_kapiyi_kapatir(tmp_path, yazim):
    """Yazım hatası kapıyı sessizce açık bırakmasın. İleti tek satırdır."""
    _yanit_bekleyen(tmp_path, "2026-12-19", f"Yanıtı: {yazim}.")
    hatalar = politika_hatalari(_manifest(robots="izinli", kosullar="bilinmiyor"), tmp_path, bugun=BUGUN)
    assert _kodlar(hatalar) == {"izin_yanit_bekliyor"}
    assert f"({' '.join(yazim.split())})" in hatalar[0]


def test_karari_bekleyen_belge_aktif_kaynagi_acmaz_kapaliyi_engellemez(tmp_path):
    """`karar: bekliyor`: site soruldu, kullanıcı daha yanıtlamadı. Yanında onaylı bir belge olsa da kaynak açılmaz."""
    m = _manifest(robots="izinli", kosullar="bilinmiyor")
    _izin(tmp_path, tarih="2026-12-20", robots="izinli", karar="bekliyor")
    for onayli in (False, True):
        if onayli:
            _izin(tmp_path, tarih="2026-12-19", robots="izinli")
        hatalar = politika_hatalari(m, tmp_path, bugun=BUGUN)
        assert _kodlar(hatalar) == {"izin_yanit_bekliyor"} and "bedesten-2026-12-20.md" in hatalar[0] and "karar: bekliyor" in hatalar[0]
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        assert "izin_yanit_bekliyor" not in _kodlar(politika_hatalari(_manifest(durum=durum, robots="izinli", kosullar="bilinmiyor"), tmp_path, bugun=BUGUN))
    [(tarih, yol)] = [b for b in mf._izin_belgeleri("bedesten", tmp_path) if b[0] == "2026-12-20"]
    assert mf.izin_belgesi_hatalari(m, yol, tarih, BUGUN, manifestle_karsilastir=False) == []
    for karar in ("bekler", "reddedildi", "", True):
        yol = _izin(tmp_path, tarih="2026-12-20", robots="izinli", karar=karar)
        assert [k for k, _ in mf.izin_belgesi_hatalari(m, yol, tarih, BUGUN, manifestle_karsilastir=False)] == ["izin_baslik"], karar


def test_yanitla_baslayan_baska_soz_yer_tutucu_degildir(tmp_path):
    _yanit_bekleyen(tmp_path, "2026-12-19", "<YANITLAR>, <YANITSIZ>, yanıt < 3 gün > ve <YAYIN-TUR13>")
    assert politika_hatalari(_manifest(robots="izinli", kosullar="bilinmiyor"), tmp_path, bugun=BUGUN) == []


@pytest.mark.parametrize("durum", ["olculecek", "izin_bekliyor", "kapali"])
def test_aktif_olmayan_kaynakta_yanit_beklenebilir(tmp_path, durum):
    _yanit_bekleyen(tmp_path, "2026-12-19")
    assert politika_hatalari(_manifest(durum=durum, robots="izinli", kosullar="bilinmiyor"), tmp_path, bugun=BUGUN) == []


@pytest.mark.parametrize("bekleyen", ["2026-12-18", "2026-12-20"])
def test_yanit_bekleyen_belge_gecerli_olanin_yaninda_da_kapiyi_kapatir(tmp_path, bekleyen):
    """Geçerli bir belge kapıyı açmaya yeter, ama öbüründe sorulan soruyu yanıtlamaz: belgenin eski ya da yeni olması fark etmez."""
    _izin(tmp_path, "bedesten", "2026-12-19", robots="izinli", kosullar="bilinmiyor")
    _yanit_bekleyen(tmp_path, bekleyen)
    hatalar = politika_hatalari(_manifest(robots="izinli", kosullar="bilinmiyor"), tmp_path, bugun=BUGUN)
    assert _kodlar(hatalar) == {"izin_yanit_bekliyor"}
    assert f"bedesten-{bekleyen}.md" in hatalar[0]


def test_izin_gerekmeyen_aktif_kaynakta_da_yanit_beklenemez(tmp_path):
    _yanit_bekleyen(tmp_path, "2026-12-19")
    assert _izin_hata_kodlari(_manifest(robots="izinli", kosullar="izinli"), tmp_path) == {"izin_yanit_bekliyor"}


# --- tarih denetimleri (aynı değişiklik) ---------------------------------------------


@pytest.mark.parametrize("durum", ["aktif", "olculecek", "izin_bekliyor", "kapali"])
def test_gelecek_tarihli_dogrulama_ve_olcum_reddedilir(tmp_path, durum):
    gecerli = _manifest(durum=durum, kanarya__elle_dogrulandi="2026-12-21", olcum__tarih="2026-12-21")
    assert "tarih_gelecek" not in _kodlar(politika_hatalari(gecerli, tmp_path, bugun=BUGUN))
    for yol in ("kanarya__elle_dogrulandi", "olcum__tarih"):
        m = _manifest(durum=durum, **{yol: "2099-01-01"})
        assert "tarih_gelecek" in _kodlar(politika_hatalari(m, tmp_path, bugun=BUGUN)), (durum, yol)


def test_elle_dogrulandi_olcum_tarihinden_once_olamaz(tmp_path):
    m = _manifest(kanarya__elle_dogrulandi="2026-12-19", olcum__tarih="2026-12-21")
    assert _kodlar(politika_hatalari(m, tmp_path, bugun=BUGUN)) == {"tarih_sirasi"}
    ayni_gun = _manifest(kanarya__elle_dogrulandi="2026-12-21", olcum__tarih="2026-12-21")
    assert politika_hatalari(ayni_gun, tmp_path, bugun=BUGUN) == []
    # biri boşsa sıra denetlenmez (olculecek kaynak: elle_dogrulandi null)
    assert politika_hatalari(_manifest(durum="olculecek", kanarya__elle_dogrulandi=None), tmp_path, bugun=BUGUN) == []


def test_varsayilan_bugun_turkiye_gunudur():
    from datetime import datetime, timedelta, timezone

    once = (datetime.now(timezone.utc) + timedelta(hours=3)).date()
    bugun = mf.bugun_tr()
    sonra = (datetime.now(timezone.utc) + timedelta(hours=3)).date()
    assert once <= bugun <= sonra


# --- Aktif olmanın diğer şartları --------------------------------------------------


def test_aktif_icin_egress_tr_kanarya_ve_olcum_tarihi_zorunlu(tmp_path):
    assert politika_hatalari(_manifest(), tmp_path) == []  # test kopyası: hepsi tamam
    assert _kodlar(politika_hatalari(_manifest(egress="olculecek"), tmp_path)) == {"egress"}
    assert _kodlar(politika_hatalari(_manifest(kanarya__elle_dogrulandi=None), tmp_path)) == {"kanarya"}
    assert _kodlar(politika_hatalari(_manifest(olcum__tarih=None), tmp_path)) == {"olcum"}
    hepsi = _manifest(egress="olculecek", kanarya__elle_dogrulandi=None, olcum__tarih=None)
    assert _kodlar(politika_hatalari(hepsi, tmp_path)) == {"egress", "kanarya", "olcum"}
    # aktif olmayanda bu şartlar aranmaz
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        yarim = _manifest(durum=durum, egress="olculecek", kanarya__elle_dogrulandi=None, olcum__tarih=None)
        assert politika_hatalari(yarim, tmp_path) == [], durum


def test_egress_worker_aktif_gecerli_tr_geriye_uyum_icin_kabul(tmp_path):
    # TR işçisi emekli (2026-12-20): kapıdaki TS adaptörlerinin sunduğu `worker` aktif kaynağın normal egress'idir.
    # Bu test Task 12'nin kaynakları aktif yapabilmesinin önkoşuludur (eskiden `egress_worker` hatası verirdi).
    assert politika_hatalari(_manifest(egress="worker", durum="aktif"), tmp_path) == []
    assert politika_hatalari(_manifest(egress="tr", durum="aktif"), tmp_path) == []  # geriye uyum
    assert politika_hatalari(_manifest(egress="kap", durum="aktif"), tmp_path) == []  # TLS köprüsü (kvkk)
    assert mf.EGRESS_AKTIF_ICIN == ("worker", "tr", "kap")
    # aktif olmayan manifestte egress zaten aranmaz
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        assert politika_hatalari(_manifest(egress="worker", durum=durum), tmp_path) == [], durum


def test_egress_worker_aktif_diger_sartlar_yine_aranir(tmp_path):
    # egress worker olması öbür aktif olma şartlarını gevşetmez: robots, koşullar, kanarya, ölçüm hâlâ denetlenir
    hepsi = _manifest(
        egress="worker",
        robots="yasak",
        kosullar="bilinmiyor",
        kanarya__elle_dogrulandi=None,
        olcum__tarih=None,
    )
    assert _kodlar(politika_hatalari(hepsi, tmp_path)) == {"robots", "kosullar", "kanarya", "olcum"}
    # ölçülmemiş egress hâlâ aktif olamaz ve eski kod artık üretilmez
    hatalar = politika_hatalari(_manifest(egress="olculecek"), tmp_path)
    assert _kodlar(hatalar) == {"egress"}
    assert "tr, worker ya da kap" in hatalar[0]
    assert not any("egress_worker" in h for h in hatalar)


# --- Kişisel veri ------------------------------------------------------------------


def test_kisisel_veri_yuksek_ham_saklama_kapali_isaretli_olmali(tmp_path):
    assert KaynakManifest.model_fields["ham_saklama"].default is True
    # ham_saklama yazılmazsa varsayılan true → yüksek kişisel veride hata
    varsayilanli = _ayarla(_test_kopyasi("bedesten"), "kisisel_veri", "yuksek")
    del varsayilanli["ham_saklama"]
    m = KaynakManifest.model_validate(varsayilanli)
    assert m.ham_saklama is True
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"kisisel_veri"}
    assert _kodlar(politika_hatalari(_manifest(kisisel_veri="yuksek", ham_saklama=True), tmp_path)) == {"kisisel_veri"}
    assert politika_hatalari(_manifest(kisisel_veri="yuksek", ham_saklama=False), tmp_path) == []
    for seviye in ("yok", "dusuk"):
        assert politika_hatalari(_manifest(kisisel_veri=seviye, ham_saklama=True), tmp_path) == [], seviye
    # durumdan bağımsız: aktif olmayan manifest de ham saklayamaz
    olculecek = _manifest(kisisel_veri="yuksek", ham_saklama=True, durum="olculecek")
    assert _kodlar(politika_hatalari(olculecek, tmp_path)) == {"kisisel_veri"}


# --- Tutarlılık --------------------------------------------------------------------


def test_kanarya_islemi_islemler_listesinde(tmp_path):
    for kimlik in BES:
        for m in (manifest_yukle(GERCEK / f"{kimlik}.yaml"), manifest_yukle(TEST_MANIFESTLERI / f"{kimlik}.yaml")):
            assert m.kanarya.islem in m.islemler, kimlik
    hatali = _manifest(kanarya__islem="var_olmayan_islem")
    assert _kodlar(politika_hatalari(hatali, tmp_path)) == {"kanarya_islem"}
    # durumdan bağımsız
    assert _kodlar(politika_hatalari(_manifest(kanarya__islem="x", durum="olculecek"), tmp_path)) == {"kanarya_islem"}


@pytest.mark.parametrize("boyut", [1, 2, 2.5, float("nan")])
def test_aktif_kaynakta_kanarya_boyutu_en_az_uc(tmp_path, boyut):
    """R-M1: `gateway/test/kanarya-alanlari.test.ts` ile aynı taban (yeniden inceleme 3 Y-M7, S6)."""
    m = _manifest(kanarya__govde__boyut=boyut)
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"kanarya_boyut"}


def test_kanarya_boyut_tabani_yalniz_aktifte_ve_boyut_yazildiysa(tmp_path):
    assert politika_hatalari(_manifest(kanarya__govde__boyut=3), tmp_path) == []
    assert politika_hatalari(_manifest(kanarya__govde__boyut=_SIL), tmp_path) == []  # adaptör varsayılanı (≥ 10)
    for durum in ("olculecek", "izin_bekliyor", "kapali"):
        assert politika_hatalari(_manifest(kanarya__govde__boyut=1, durum=durum), tmp_path) == [], durum


@pytest.mark.parametrize("durum", ["aktif", "olculecek", "kapali"])
def test_kanarya_boyutu_beklenen_en_azdan_kucuk_olamaz(tmp_path, durum):
    """B-M6: kanarya istediğinden fazla öğe bekleyemez (kalıcı `bozuk`); her durumda geçerlidir."""
    m = _manifest(durum=durum, kanarya__govde__boyut=4, kanarya__beklenen_en_az=5)
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"kanarya_boyut"}
    assert politika_hatalari(_manifest(durum=durum, kanarya__govde__boyut=5, kanarya__beklenen_en_az=5), tmp_path) == []


@pytest.mark.parametrize("host", ["evil.example.com", "gov.tr.example.com", "sahtegov.tr", "gov.tr"])
def test_izinli_host_kamu_alan_adi_olmali(tmp_path, host):
    """Yeniden inceleme 3 Y-M7, S4: her durumda; `.gov.tr` altında olmayan host izin listesine giremez."""
    for durum in ("aktif", "olculecek", "kapali"):
        m = _manifest(durum=durum, izinli_hostlar=["bedesten.adalet.gov.tr", host])
        assert _kodlar(politika_hatalari(m, tmp_path)) == {"izinli_host"}, durum


EK_HOSTLAR = {
    "dosya.gaziantep.bel.tr": ("gaziantep.bel.tr", "x.gaziantep.bel.tr", "dosya.gaziantep.bel.tr.example.com", "x.dosya.gaziantep.bel.tr", "dosya-gaziantep.bel.tr"),
    "kayseri.bel.tr": ("bel.tr", "www.kayseri.bel.tr", "kayseri.bel.tr.example.com", "x-kayseri.bel.tr"),
    "www.bddk.org.tr": ("bddk.org.tr", "ebys.bddk.org.tr", "www.bddk.org.tr.example.com", "x.www.bddk.org.tr", "www-bddk.org.tr"),
    "www.bursa.bel.tr": ("bursa.bel.tr", "x.bursa.bel.tr", "www.bursa.bel.tr.example.com", "x.www.bursa.bel.tr", "www-bursa.bel.tr"),
    "www.denizli.bel.tr": ("denizli.bel.tr", "www3.denizli.bel.tr", "www.denizli.bel.tr.example.com", "x.www.denizli.bel.tr", "www-denizli.bel.tr"),
    "www.gaziantep.bel.tr": ("gaziantep.bel.tr", "www.gaziantep.bel.tr.example.com", "x.www.gaziantep.bel.tr", "www-gaziantep.bel.tr"),
    "www2.denizli.bel.tr": ("denizli.bel.tr", "www2.denizli.bel.tr.example.com", "x.www2.denizli.bel.tr", "www2-denizli.bel.tr"),
    "acikveri.bizizmir.com": ("bizizmir.com", "x.bizizmir.com", "acikveri.bizizmir.com.example.com", "x.acikveri.bizizmir.com", "acikveri-bizizmir.com"),
    "hudoc.echr.coe.int": ("echr.coe.int", "www.echr.coe.int", "x.hudoc.echr.coe.int", "hudoc.echr.coe.int.example.com", "hudoc-echr.coe.int"),
    "publications.europa.eu": ("europa.eu", "op.europa.eu", "eur-lex.europa.eu", "x.publications.europa.eu", "publications.europa.eu.example.com", "publications-europa.eu"),
    "s.ankara.bel.tr": ("ankara.bel.tr", "x.ankara.bel.tr", "s.ankara.bel.tr.example.com", "x.s.ankara.bel.tr", "s-ankara.bel.tr"),
    "treaties.un.org": ("un.org", "www.un.org", "docs.un.org", "x.treaties.un.org", "treaties.un.org.example.com", "treaties-un.org"),
    "uncitral.un.org": ("un.org", "docs.un.org", "x.uncitral.un.org", "uncitral.un.org.example.com", "uncitral-un.org"),
    "www.ankara.bel.tr": ("ankara.bel.tr", "www.x.bel.tr", "www.ankara.bel.tr.example.com", "x.www.ankara.bel.tr", "www-ankara.bel.tr"),
    "www.barobirlik.org.tr": ("barobirlik.org.tr", "x.barobirlik.org.tr", "www.barobirlik.org.tr.example.com", "x.www.barobirlik.org.tr", "www-barobirlik.org.tr"),
    "www.hcch.net": ("hcch.net", "x.hcch.net", "x.www.hcch.net", "www.hcch.net.example.com", "www-hcch.net"),
}


@pytest.mark.parametrize("ek", EK_HOSTLAR)
def test_ek_izinli_host_yalniz_tam_adiyla_gecer(tmp_path, ek):
    """`.gov.tr` dışındaki ana makineler tam adlarıyla izinlidir: üst alan adı, başka alt alan adı ve benzer ad geçmez."""
    assert mf.EK_IZINLI_HOSTLAR == set(EK_HOSTLAR)
    for durum in ("olculecek", "aktif"):
        assert politika_hatalari(_manifest(durum=durum, izinli_hostlar=["bedesten.adalet.gov.tr", ek]), tmp_path) == [], durum
        for host in EK_HOSTLAR[ek]:
            m = _manifest(durum=durum, izinli_hostlar=["bedesten.adalet.gov.tr", host])
            assert _kodlar(politika_hatalari(m, tmp_path)) == {"izinli_host"}, (durum, host)


def test_aktif_kaynakta_olcum_raporu_zorunlu(tmp_path):
    """Rapor yoksa hostlar ölçümle karşılaştırılamaz: aktif kaynak denetimi raporu silerek atlayamaz."""
    assert _kodlar(politika_hatalari(_manifest(olcum__rapor=None), tmp_path)) == {"olcum"}
    assert politika_hatalari(_manifest(olcum__rapor=None, durum="olculecek"), tmp_path) == []


def test_ayni_kovadaki_manifestler_ayni_hizi_tasir():
    gercek = tum_manifestler()
    assert kova_hatalari(gercek) == []
    ayni = {
        "a": _manifest(kimlik="a", kova="ortak"),
        "b": _manifest(kimlik="b", kova="ortak"),
    }
    assert kova_hatalari(ayni) == []
    farkli_hiz = {**ayni, "b": _manifest(kimlik="b", kova="ortak", hiz__saniye=9.0)}
    assert _kodlar(kova_hatalari(farkli_hiz)) == {"kova_hiz"}
    farkli_devre = {**ayni, "b": _manifest(kimlik="b", kova="ortak", devre_kesici_sn=600)}
    assert _kodlar(kova_hatalari(farkli_devre)) == {"kova_hiz"}
    baska_kova = {**ayni, "b": _manifest(kimlik="b", kova="baska", hiz__saniye=9.0)}
    assert kova_hatalari(baska_kova) == []


@pytest.mark.parametrize("deger", [None, {"islemler": ["ara"], "kapasite": 5, "dolum_sn": 20}, {"islemler": ["ara", "getir"], "kapasite": 6, "dolum_sn": 20}, {"islemler": ["ara", "getir"], "kapasite": 5, "dolum_sn": 18}])
def test_ayni_kovadaki_manifestler_ayni_jeton_kovasini_tasir(deger):
    """Jeton kovası da kovanın ortak sınırıdır: biri taşıyıp öbürü taşımıyorsa ya da değerler ayrışıyorsa hatadır."""
    ayni = {"a": _manifest(kimlik="a", kova="ortak"), "b": _manifest(kimlik="b", kova="ortak")}
    assert ayni["a"].hiz.jeton is not None
    assert kova_hatalari(ayni) == []
    assert _kodlar(kova_hatalari({**ayni, "b": _manifest(kimlik="b", kova="ortak", hiz__jeton=deger)})) == {"kova_hiz"}
    assert kova_hatalari({**ayni, "b": _manifest(kimlik="b", kova="baska", hiz__jeton=deger)}) == []


@pytest.mark.parametrize("durum", ["aktif", "olculecek", "kapali"])
def test_jeton_islemleri_kaynagin_islemlerinden_olmali(tmp_path, durum):
    """Yazım hatalı işlem adı kovayı sessizce etkisiz bırakırdı: hiçbir gönderim jeton harcamaz, kaynak 429 vermeyi sürdürürdü."""
    bozuk = _manifest(durum=durum, hiz__jeton={"islemler": ["ara", "getirr"], "kapasite": 5, "dolum_sn": 20})
    hatalar = politika_hatalari(bozuk, tmp_path)
    assert _kodlar(hatalar) == {"jeton_islem"}
    assert "getirr" in hatalar[0] and "'ara'" not in hatalar[0]
    # `kanarya` ayrılmış addır, manifest işlemi değildir: kanarya kendi `kanarya.islem`i üzerinden sayılır
    assert _kodlar(politika_hatalari(_manifest(durum=durum, hiz__jeton={"islemler": ["kanarya"], "kapasite": 5, "dolum_sn": 20}), tmp_path)) == {"jeton_islem"}
    assert politika_hatalari(_manifest(durum=durum, hiz__jeton=None), tmp_path) == []


# --- Şema ve model -----------------------------------------------------------------


def test_bes_manifest_ve_kapali_listesi_semaya_uyar():
    for dizin in (GERCEK, TEST_MANIFESTLERI):
        for kimlik in BES:
            yol = dizin / f"{kimlik}.yaml"
            ham = yaml_oku(yol)
            assert ham["kimlik"] == kimlik
            assert _sema_kabul(ham), (yol, list(_dogrulayici().iter_errors(ham))[:3])
            m = manifest_yukle(yol)
            assert _sema_kabul(m.model_dump(mode="json")), yol
    assert sorted(p.stem for p in GERCEK.glob("*.yaml")) == sorted(("kapali", *TUMU))
    assert sorted(p.stem for p in TEST_MANIFESTLERI.glob("*.yaml")) == sorted(BES)
    kapali = yaml_oku(GERCEK / "kapali.yaml")
    assert _sema_kabul(kapali, "KapaliDosyasi"), list(_dogrulayici("KapaliDosyasi").iter_errors(kapali))[:3]
    assert _sema_kabul(KapaliDosyasi.model_validate(kapali).model_dump(mode="json"), "KapaliDosyasi")
    # manifest.py'nin şema yardımcıları da aynı sonucu verir
    sema_dizini = KOK / "contract" / "schemas"
    assert mf.manifest_sema_hatalari(_gercek("bedesten"), sema_dizini) == []
    assert mf.kapali_sema_hatalari(kapali, sema_dizini) == []
    assert mf.manifest_sema_hatalari(_ayarla(_gercek("bedesten"), "robots", "evet"), sema_dizini) != []


GECERSIZ_DEGISIKLIKLER = [
    ("robots", "evet"),
    ("kosullar", "yasak"),  # brief'in kosullar listesinde yok
    ("katman", "arsiv"),
    ("erisim", "tarayici"),
    ("egress", "bulut"),
    ("kisisel_veri", "orta"),
    ("durum", "askida"),
    ("kimlik", "Bedesten"),
    ("kimlik", ""),
    ("ad", ""),
    ("kova", "Kova-1"),
    ("hiz.istek", 0),
    ("hiz.saniye", 0),
    ("hiz.saniye", -1),
    ("hiz.eszamanli", 0),
    ("hiz.ekstra", 1),
    ("hiz.jeton", {}),
    ("hiz.jeton", []),
    ("hiz.jeton", 5),
    ("hiz.jeton.islemler", []),
    ("hiz.jeton.islemler", "ara"),
    ("hiz.jeton.islemler", ["Ara"]),
    ("hiz.jeton.islemler", ["ara", "ara"]),
    ("hiz.jeton.kapasite", 0),
    ("hiz.jeton.kapasite", 2.5),
    ("hiz.jeton.kapasite", "5"),
    ("hiz.jeton.dolum_sn", 0),
    ("hiz.jeton.dolum_sn", -20),
    ("hiz.jeton.dolum_sn", "20"),
    ("hiz.jeton.ekstra", 1),
    ("hiz.jeton.islemler", _SIL),
    ("hiz.jeton.kapasite", _SIL),
    ("hiz.jeton.dolum_sn", _SIL),
    ("devre_kesici_sn", 0),
    ("izinli_hostlar", []),
    ("izinli_hostlar", ""),
    ("izinli_hostlar", "bedesten.adalet.gov.tr"),  # liste değil
    ("izinli_hostlar", [""]),
    ("izinli_hostlar", ["Bedesten.adalet.gov.tr"]),  # büyük harf
    ("izinli_hostlar", ["https://bedesten.adalet.gov.tr"]),  # şema
    ("izinli_hostlar", ["bedesten.adalet.gov.tr:443"]),  # port
    ("izinli_hostlar", ["bedesten.adalet.gov.tr/api"]),  # yol
    ("izinli_hostlar", ["*.adalet.gov.tr"]),  # joker
    ("izinli_hostlar", ["10.0.0.1"]),  # IP adresi
    ("izinli_hostlar", ["127.0.0.1"]),
    ("izinli_hostlar", ["localhost"]),  # tek etiket
    ("izinli_hostlar", ["-a.gov.tr"]),
    ("izinli_hostlar", ["a..gov.tr"]),
    ("izinli_hostlar", ["a.gov.tr."]),  # sondaki nokta
    ("izinli_hostlar", ["a.gov.tr", "a.gov.tr"]),  # tekrar
    ("izinli_hostlar", [5]),
    ("ham_saklama", "true"),
    ("islemler", []),
    ("islemler", ["ara", "ara"]),
    ("islemler", ["Ara"]),
    ("kapsam", []),
    ("kapsam.0.alan", "ticaret"),
    ("kapsam.0.mahkeme_duzeyi", "kurul"),
    ("kapsam.0.bedesten_tur", []),
    ("kapsam.0.bedesten_tur", ["KYB", "KYB"]),
    ("kapsam.0.ekstra", 1),
    ("kanarya.beklenen_en_az", 0),
    ("kanarya.islem", "Ara"),
    ("kanarya.govde", "kira"),
    ("kanarya.ekstra", 1),
    ("olcum.tarih", "2026-13-01"),
    ("olcum.tarih", "19.12.2026"),
    ("olcum.ekstra", 1),
    ("payda_notu", 5),
    ("tur_esleme", ["a"]),
    ("anahtar_secret", "EVDS_ANAHTARI"),  # Aşama 3 için ayrılmış: yalnız null
    ("ekstra_alan", 1),
    ("ua_gerekcesi", None),  # kaldırıldı (2026-12-21): tarayıcı UA istisnası yoktur; boş değerle bile bilinmeyen alandır
    ("ua_gerekcesi", "kaynak yalnız tarayıcıya yanıt veriyor"),
    ("kimlik", _SIL),
    ("izinli_hostlar", _SIL),
    ("kova", _SIL),
    ("hiz", _SIL),
    ("robots", _SIL),
    ("kosullar", _SIL),
    ("kisisel_veri", _SIL),
    ("durum", _SIL),
    ("islemler", _SIL),
    ("kapsam", _SIL),
    ("kanarya", _SIL),
    ("olcum", _SIL),
    ("kanarya.govde", _SIL),
    ("kapsam.0.alan", _SIL),
    ("kapsam.0.mahkeme_duzeyi", _SIL),
    ("hiz.eszamanli", _SIL),
]


@pytest.mark.parametrize("yol,deger", GECERSIZ_DEGISIKLIKLER, ids=[f"{y}={'SIL' if d is _SIL else d!r}" for y, d in GECERSIZ_DEGISIKLIKLER])
def test_gecersiz_manifest_semada_ve_modelde_reddedilir(yol, deger):
    veri = _ayarla(_gercek("bedesten"), yol, deger)
    assert not _sema_kabul(veri), "şema kabul etti"
    assert not _model_kabul(KaynakManifest, veri), "model kabul etti"


def _sayac(**degisiklik) -> dict:
    return {"bas": "<tr", "son": "</tr>", "iceren": None, "icermeyen": None, **degisiklik}


GECERSIZ_LISTE_AYARLARI = {
    "dizge": "ozel",
    "bos_nesne": {},
    "bilinmeyen_alan": _liste_ayari(ekstra=1),
    "baglanti_eksik": _liste_ayari(baglanti=_SIL),
    "sayfa_parametresi_yazilmamis": _liste_ayari(sayfa_parametresi=_SIL),
    "baska_tur": _liste_ayari(tur="api"),
    "bos_kurum": _liste_ayari(kurum=""),
    "bos_baglanti": _liste_ayari(baglanti=""),
    "http_adres": _liste_ayari(adres="http://mevzuat.adalet.gov.tr/"),
    "bosluklu_adres": _liste_ayari(adres="https://mevzuat.adalet.gov.tr/a b"),
    "sifir_satir": _liste_ayari(sayfa_satiri=0),
    "alanlar_eksik": _liste_ayari(alanlar={"sayi": "([0-9]+)", "tarih": "([0-9.]+)", "konu": None}),
    "alanlar_fazla": _liste_ayari(alanlar={**NUMARASIZ, "sayi": "([0-9]+)", "tur": "x"}),
    "alanlar_bos_kalip": _liste_ayari(alanlar={**NUMARASIZ, "sayi": ""}),
    "arama_eksik": _liste_ayari(arama={"metin": "metin"}),
    "arama_metni_null": _liste_ayari(arama={"yontem": "get", "metin": None, "baslik": None, "sayi": None, "sabit": {}}),
    "arama_baska_yontem": _liste_ayari(arama={"yontem": "put", "metin": "m", "baslik": None, "sayi": None, "sabit": {}}),
    "arama_sabiti_dizge_degil": _liste_ayari(arama={"yontem": "post", "metin": "m", "baslik": None, "sayi": None, "sabit": {"a": 1}}),
    "tanim_uzun": _liste_ayari(tanim="x" * 61),
    "tanim_bos": _liste_ayari(tanim=""),
    "baska_tip": _liste_ayari(tip="bulten"),
    "bos_belge_turu": _liste_ayari(belge_turu=""),
    "taban_http": _liste_ayari(taban="http://mevzuat.adalet.gov.tr/"),
    "taban_yol": _liste_ayari(taban="/bultenler/"),
    "tip_yazilmamis": _liste_ayari(tip=_SIL),
    "baska_sinif": _liste_ayari(sinif="kanun"),
    "sinif_yazilmamis": _liste_ayari(sinif=_SIL),
    "bos_alinan": _liste_ayari(alinan=""),
    "bos_benzeri": _liste_ayari(benzeri=""),
    "uzun_benzeri": _liste_ayari(benzeri="x" * 201),
    "benzeri_dizge_degil": _liste_ayari(benzeri=["x"]),
    "ana_makine_listesi_bos": _liste_ayari(belge_ana_makineleri=[]),
    "ana_makine_tekrarli": _liste_ayari(belge_ana_makineleri=["dosya.x.bel.tr", "dosya.x.bel.tr"]),
    "ana_makine_semali": _liste_ayari(belge_ana_makineleri=["https://dosya.x.bel.tr"]),
    "ana_makine_portlu": _liste_ayari(belge_ana_makineleri=["dosya.x.bel.tr:8443"]),
    "ana_makine_sonek": _liste_ayari(belge_ana_makineleri=["*.x.bel.tr"]),
    "ana_makine_dizge": _liste_ayari(belge_ana_makineleri="dosya.x.bel.tr"),
    "http_duzelt_dizge": _liste_ayari(http_duzelt="evet"),
    "dosya_adindan_sayi": _liste_ayari(kimlik_dosya_adindan=1),
    "sayac_dizge": _liste_ayari(satir_sayaci="<tr"),
    "sayac_eksik": _liste_ayari(satir_sayaci={"bas": "<tr"}),
    "sayac_fazla": _liste_ayari(satir_sayaci=_sayac(ek=1)),
    "sayac_kisa": _liste_ayari(satir_sayaci=_sayac(bas="<l")),
    "sayac_uzun": _liste_ayari(satir_sayaci=_sayac(bas="x" * 201)),
    "sayac_bos_soz": _liste_ayari(satir_sayaci=_sayac(iceren="")),
    "sayac_kisa_alan": _liste_ayari(satir_sayaci=_sayac(alan_bas="<m")),
    "sayac_bos_alan_sonu": _liste_ayari(satir_sayaci=_sayac(alan_bas="<main", alan_son="")),
    "bos_kimlik_kalibi": _liste_ayari(kimlik_kalibi=""),
    "uzaklik_sifir": _liste_ayari(numara_uzakligi=0),
    "uzaklik_cok": _liste_ayari(numara_uzakligi=3001),
    "uzaklik_null": _liste_ayari(numara_uzakligi=None),
    "belge_eksik": _liste_ayari(belge={"bas": "<main>"}),
    "belge_bos_isaret": _liste_ayari(belge={"bas": "", "son": "</main>"}),
    "sabit_not_bos": _liste_ayari(sabit_not=""),
    "sabit_not_uzun": _liste_ayari(sabit_not="x" * 301),
    "baska_metin": _liste_ayari(metin="kismi"),
    "tekrarli_baslik": _liste_ayari(izinli_basliklar=["a", "a"]),
    "bos_izinli_baslik": _liste_ayari(izinli_basliklar=[""]),
    "izinli_basliklar_yazilmamis": _liste_ayari(izinli_basliklar=_SIL),
}


@pytest.mark.parametrize("ad", GECERSIZ_LISTE_AYARLARI)
def test_genel_adaptor_semasi_gecersizi_reddeder(ad):
    veri = _ayarla(_gercek("bedesten"), "genel_adaptor", GECERSIZ_LISTE_AYARLARI[ad])
    assert not _sema_kabul(veri), "şema kabul etti"
    assert not _model_kabul(KaynakManifest, veri), "model kabul etti"


@pytest.mark.parametrize(
    "degisiklik",
    [
        {},
        {"sayfa_parametresi": None, "sayfa_satiri": None, "arama": None},
        {"metin": "tam", "izinli_basliklar": []},
        {"metin": "yok", "izinli_basliklar": []},
        {"alanlar": NUMARASIZ, "kimlik_kalibi": "/documents/([0-9a-f]{13})[.]pdf$", "baslik": "{metin}", "sinif": None},
        {"kimlik_kalibi": "/(?:a|b)/([0-9]{10,24})"},
        {"tip": "karar", "baslik": "{konu}", "arama": {"yontem": "post", "metin": "m", "baslik": None, "sayi": None, "sabit": {"a": "", "b": "1"}}},
        {"tanim": "x" * 60, "alinan": "Genelge", "numara_uzakligi": 3000, "belge": {"bas": "<main>", "son": "</main>"}, "sabit_not": "x" * 300},
        {"numara_uzakligi": 1},
        {"alinan": "Nolu Genelge", "benzeri": "[iİ]lke|" + "x" * 192},
        {"alinan": "Nolu Genelge", "benzeri": None},
        {"alanlar": NUMARASIZ, "kimlik_dosya_adindan": True, "baslik": "{metin}", "sinif": "yonetmelik"},
        {"kimlik_dosya_adindan": True, "http_duzelt": True, "sinif": "genel_emir", "satir_sayaci": _sayac(iceren=".20", icermeyen="mevzuat.gov.tr", alan_bas="<main", alan_son="</main>")},
        {"kimlik_dosya_adindan": False, "kimlik_kalibi": "/([0-9]{10})", "http_duzelt": False},
        {"belge_ana_makineleri": None, "http_duzelt": None, "kimlik_dosya_adindan": None, "satir_sayaci": None},
    ],
    ids=["dolu", "tek_sayfa_aramasiz", "tam_metin", "metin_yok", "numarasiz", "numarali_ve_numarasiz", "karar_ve_form", "ust_sinirlar", "en_yakin", "benzeri_en_uzun", "benzeri_null", "dosya_adindan", "numarali_ve_dosya_adindan", "dosya_adindan_kapali", "tur18_null"],
)
def test_genel_adaptor_semasi_gecerliyi_kabul_eder(tmp_path, degisiklik):
    veri = _ayarla(_test_kopyasi("bedesten"), "genel_adaptor", _liste_ayari(**degisiklik))
    assert _sema_kabul(veri), list(_dogrulayici().iter_errors(veri))[:3]
    assert politika_hatalari(KaynakManifest.model_validate(veri), tmp_path) == []


@pytest.mark.parametrize("durum", ["aktif", "olculecek"])
@pytest.mark.parametrize(
    ("degisiklik", "ipucu"),
    [
        ({"adres": "https://ornek.gov.tr/bultenler"}, "izinli_hostlar"),
        ({"adres": "https://mevzuat.adalet.gov.tr@ornek.gov.tr/"}, "izinli_hostlar"),
        ({"adres": "https://ornek.gov.tr\\@mevzuat.adalet.gov.tr/"}, "izinli_hostlar"),
        ({"adres": "https://mevzuat.adalet.gov.tr:8443/"}, "izinli_hostlar"),
        ({"adres": "https://{yil}.adalet.gov.tr/"}, "izinli_hostlar"),
        ({"metin": "izinli_bolumler", "izinli_basliklar": []}, "izinli_basliklar"),
        ({"metin": "tam"}, "izinli_basliklar"),
        ({"metin": "yok"}, "izinli_basliklar"),
        ({"baslik": "örnek bülten"}, "{sayi}"),
        ({"baslik": "{ad} sayılı bülten"}, "{metin}"),
        ({"alanlar": NUMARASIZ}, "ikisi birden null olamaz"),
        ({"alanlar": NUMARASIZ, "tip": "karar"}, "ikisi birden null olamaz"),
        ({"alanlar": NUMARASIZ, "tip": "karar", "kimlik_kalibi": "/([0-9]{10})"}, "tip: karar"),
        ({"kimlik_kalibi": "/[0-9]{10}"}, "0 grup var"),
        ({"kimlik_kalibi": "/([0-9]{10})-([a-z]+)"}, "2 grup var"),
        ({"kimlik_kalibi": "/([0-9]{10}"}, "derlenemedi"),
        ({"alinan": "Genelge", "benzeri": "genelge("}, "benzeri"),
        ({"kimlik_dosya_adindan": True, "kimlik_kalibi": "/([0-9]{10})"}, "birlikte yazılamaz"),
        ({"alanlar": NUMARASIZ, "kimlik_dosya_adindan": False}, "ikisi birden null olamaz"),
        ({"alanlar": NUMARASIZ, "tip": "karar", "kimlik_dosya_adindan": True}, "tip: karar"),
        ({"taban": "https://ornek.gov.tr/"}, "taban"),
        ({"taban": "https://mevzuat.adalet.gov.tr@ornek.gov.tr/"}, "taban"),
        ({"taban": "https://mevzuat.adalet.gov.tr:8443/"}, "taban"),
        ({"belge_turu": _SIL}, "belge_turu"),
        ({"belge_turu": None}, "belge_turu"),
        ({"tip": "resmi_veri", "belge_turu": _SIL}, "veri bloğu"),
    ],
)
def test_genel_adaptor_politikasi(tmp_path, durum, degisiklik, ipucu):
    """Alanlar arası kurallar kaynağın durumundan bağımsızdır: hata, kaynak açılmadan görünür."""
    hatalar = politika_hatalari(_manifest(durum=durum, genel_adaptor=_liste_ayari(**degisiklik)), tmp_path)
    assert _kodlar(hatalar) == {"genel_adaptor"} and len(hatalar) == 1, hatalar
    assert ipucu in hatalar[0]


# --- `metin: yok`: kendi uyarlayıcısı olan kaynağın metni kapatılır ------------------------


@pytest.mark.parametrize("metin", ["tam", "izinli_bolumler", "", False, "yok\n"])
def test_metin_anahtari_yalniz_yok_ya_da_bos(metin):
    """Yazım hatası metni sessizce açık bırakmasın."""
    ham = _ayarla(_gercek("bedesten"), "metin", metin)
    assert not _sema_kabul(ham), "şema kabul etti"
    assert not _model_kabul(KaynakManifest, ham), "model kabul etti"


@pytest.mark.parametrize("metin", ["yok", None])
def test_metin_anahtari_gecerliyi_kabul_eder(tmp_path, metin):
    ham = _ayarla(_test_kopyasi("bedesten"), "metin", metin)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = KaynakManifest.model_validate(ham)
    assert m.metin == metin and politika_hatalari(m, tmp_path) == []
    assert KaynakManifest.model_fields["metin"].default is None  # yazılmayan anahtar metni kapatmaz


def test_metin_anahtari_genel_uyarlayicida_yazilamaz(tmp_path):
    """Orada metni bloğun kendi `metin` alanı kapatır: iki yerde yazılsaydı biri açık, biri kapalı kalabilirdi."""
    [hata] = politika_hatalari(_manifest(metin="yok", genel_adaptor=_liste_ayari()), tmp_path)
    assert "[metin]" in hata and "genel_adaptor" in hata


def test_metin_kapaliyken_kanarya_metin_isteyemez(tmp_path):
    """Kapı o işlemi geri çevirir: kanarya her gün bozuk görünürdü."""
    kanarya = {**_test_kopyasi("bedesten")["kanarya"], "islem": "getir"}
    assert _kodlar(politika_hatalari(_manifest(kanarya=kanarya), tmp_path)) == set()
    [hata] = politika_hatalari(_manifest(metin="yok", kanarya=kanarya), tmp_path)
    assert "[metin]" in hata and "kanarya" in hata


# --- `veri` bloğu (Tur 18): kanun ve karar olmayan resmî veri ------------------------


def _veri(**degisiklik) -> dict:
    """Geçerli bir `veri` bloğu (sentetik; kaynağı `bedesten` test kopyasıdır)."""
    ayar = {"tur": "istatistik", "tanim": "örnek istatistikler", "kimlik": "^bedesten:[0-9]{10}$", "ornek": "bedesten:1234567890", "sorgu": "istege_bagli", "atif": None}
    return {ad: deger for ad, deger in {**ayar, **degisiklik}.items() if deger is not _SIL}


def _veri_listesi(**degisiklik) -> dict:
    """Belgeleri `resmi_veri` olan liste: `belge_turu` yazılmaz."""
    ayar = {"tip": "resmi_veri", "belge_turu": _SIL, "sinif": None, "baslik": "{metin}", "alanlar": NUMARASIZ, "kimlik_kalibi": "/([0-9]{10})", "arama": None, "metin": "tam", "izinli_basliklar": []}
    return _liste_ayari(**{**ayar, **degisiklik})


SOZLESME = {"cid": 24, "no": 28, "ad": "Örnek Sözleşme", "tarih": "1980-10-25", "sozler": "örnek konu"}

GECERSIZ_VERI_AYARLARI = {
    "baska_tur": _veri(tur="kanun"),
    "tur_yazilmamis": _veri(tur=_SIL),
    "bos_tanim": _veri(tanim=""),
    "uzun_tanim": _veri(tanim="x" * 161),
    "bos_kimlik": _veri(kimlik=""),
    "bos_ornek": _veri(ornek=""),
    "baska_sorgu": _veri(sorgu="hayir"),
    "bos_atif": _veri(atif=""),
    "uzun_atif": _veri(atif="x" * 201),
    "atif_yazilmamis": _veri(atif=_SIL),
    "ek_alan": _veri(ek=1),
    "sozlesme_eksik": _veri(sozlesmeler=[{"cid": 24, "ad": "Örnek"}]),
    "sozlesme_fazla": _veri(sozlesmeler=[{**SOZLESME, "ek": 1}]),
    "sozlesme_cid_sifir": _veri(sozlesmeler=[{**SOZLESME, "cid": 0}]),
    "sozlesme_tarihi_bicimsiz": _veri(sozlesmeler=[{**SOZLESME, "tarih": "25.10.1980"}]),
    "sozlesme_cid_bicimsiz": _veri(sozlesmeler=[{**SOZLESME, "cid": "IV-4&x=1"}]),
    "sozlesme_resmi_adi_bos": _veri(sozlesmeler=[{**SOZLESME, "resmi_ad": ""}]),
    "sozlesmeler_bos": _veri(sozlesmeler=[]),
}


@pytest.mark.parametrize("ad", GECERSIZ_VERI_AYARLARI)
def test_veri_semasi_gecersizi_reddeder(ad):
    veri = _ayarla(_gercek("bedesten"), "veri", GECERSIZ_VERI_AYARLARI[ad])
    assert not _sema_kabul(veri), "şema kabul etti"
    assert not _model_kabul(KaynakManifest, veri), "model kabul etti"


@pytest.mark.parametrize(
    ("veri", "liste"),
    [
        (_veri(), _veri_listesi()),
        (_veri(), _veri_listesi(taban="https://mevzuat.adalet.gov.tr/", belge_turu=None)),
        (_veri(), _veri_listesi(taban=None, alanlar={**NUMARASIZ, "sayi": "([0-9]{4}/[0-9]+)"}, kimlik_kalibi=None)),
        (_veri(tanim="x" * 160, atif="x" * 200, sorgu="zorunlu", sozlesmeler=[SOZLESME]), None),  # liste okumayan kaynak: kendi uyarlayıcısı vardır
        (None, None),
    ],
    ids=["liste", "tabanli", "numarali", "liste_degil", "veri_yok"],
)
def test_veri_semasi_gecerliyi_kabul_eder(tmp_path, veri, liste):
    ham = _ayarla(_ayarla(_test_kopyasi("bedesten"), "veri", veri), "genel_adaptor", liste)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    assert politika_hatalari(KaynakManifest.model_validate(ham), tmp_path) == []


@pytest.mark.parametrize("durum", ["aktif", "olculecek"])
@pytest.mark.parametrize(
    ("veri", "ipucu"),
    [
        ({"kimlik": "bedesten:[0-9]{10}$"}, "'^bedesten:' ile başlamalı"),
        ({"kimlik": "^aym:[0-9]{10}$", "ornek": "aym:1234567890"}, "'^bedesten:' ile başlamalı"),
        ({"kimlik": "^bedesten:[0-9]{10}"}, "'$' ile bitmeli"),
        ({"kimlik": "^bedesten:[0-9]{10}\\$", "ornek": "bedesten:1234567890$"}, "'$' ile bitmeli"),
        ({"kimlik": "^bedesten:([0-9]{10}$"}, "derlenemedi"),
        ({"ornek": "bedesten:123"}, "ornek"),
        ({"ornek": "1234567890"}, "ornek"),
        ({"ornek": "bedesten:1234567890\n"}, "ornek"),
    ],
)
def test_veri_kimlik_kalibi_politikasi(tmp_path, durum, veri, ipucu):
    """Kimlik kalıbı baştan sona bağlıdır ve kaynağın adını taşır: başka kaynağın kimliği ya da kuyruklu girdi geçemez. Hata iletisi örneği yazar, o da kalıba uymalıdır."""
    hatalar = politika_hatalari(_manifest(durum=durum, veri=_veri(**veri), genel_adaptor=_veri_listesi()), tmp_path)
    assert _kodlar(hatalar) == {"veri"} and len(hatalar) == 1, hatalar
    assert ipucu in hatalar[0]


def test_veri_blogu_ile_liste_tipi_birbirini_tutar(tmp_path):
    """`tip: resmi_veri` olmayan listenin belgeleri kurum belgesi diye döner, «hukuki dayanak değildir» notu düşerdi."""
    for liste, ipucu in [(_liste_ayari(), "tip: resmi_veri"), (_veri_listesi(belge_turu="ORNEK"), "belge_turu")]:
        hatalar = politika_hatalari(_manifest(veri=_veri(), genel_adaptor=liste), tmp_path)
        assert _kodlar(hatalar) == {"genel_adaptor"} and len(hatalar) == 1, hatalar
        assert ipucu in hatalar[0]


@pytest.mark.parametrize("alan", ["bas", "son", "iceren", "icermeyen", "alan_bas"])
@pytest.mark.parametrize("soz", ['<a href="', "<A HREF=", ".pdf", ".PDF<", ".doc", ".docx", ".xls", ".zip", "https://dosya", "HTTP:", '"//dosya.'])
def test_satir_sayaci_baglantiya_bakmaz(tmp_path, alan, soz):
    """Bağlantıya ya da dosya uzantısına bakan sayaç, bağlantısı bozulan satırı saymaz: eksik satır görünmezdi."""
    hatalar = politika_hatalari(_manifest(genel_adaptor=_liste_ayari(satir_sayaci=_sayac(**{alan: soz}))), tmp_path)
    assert _kodlar(hatalar) == {"genel_adaptor"} and len(hatalar) == 1, hatalar
    assert "satir_sayaci bağlantıya bakamaz" in hatalar[0]


@pytest.mark.parametrize("soz", [r"<tr\b", r"\.(?:pdf|docx?)", r"\.(pdf)", r"\.\s*pdf", r"h\x72ef", r"[0-9]{2}\."])
def test_satir_sayaci_duz_metindir(tmp_path, soz):
    """Sayfada olduğu gibi aranır: düzenli ifade yazılırsa hiçbir satır sayılmazdı."""
    hatalar = politika_hatalari(_manifest(genel_adaptor=_liste_ayari(satir_sayaci=_sayac(iceren=soz))), tmp_path)
    assert _kodlar(hatalar) == {"genel_adaptor"} and len(hatalar) == 1, hatalar
    assert "satir_sayaci düz metindir" in hatalar[0]


def test_satir_sayaci_alan_sonu_tek_basina_yazilmaz(tmp_path):
    """Yalnız sonu yazılan alan yok sayılırdı: sayaç bütün sayfada sayar, manifesti yazan bunu görmezdi."""
    hatalar = politika_hatalari(_manifest(genel_adaptor=_liste_ayari(satir_sayaci=_sayac(alan_son="</main>"))), tmp_path)
    assert _kodlar(hatalar) == {"genel_adaptor"} and len(hatalar) == 1, hatalar
    assert "alan_bas" in hatalar[0]


def test_belge_ana_makinesi_izinli_hostlarla_ayni_kumedir(tmp_path):
    """Fazladan izinli ada listenin bağlantısı gidemez ama belgenin yönlendirmesi giderdi. Alanı yazmayan kaynakta kural işlemez."""
    liste, dosya, fazla = ucu = ["mevzuat.adalet.gov.tr", "dosya.adalet.gov.tr", "fazla.adalet.gov.tr"]
    for hostlar, ana_makineler, ipucu in [
        ([liste, dosya], [dosya], None),
        ([liste, dosya], [liste, dosya], None),
        (ucu, [dosya, fazla], None),
        (ucu, None, None),
        (ucu, [dosya], f"izinli_hostlar: {fazla!r}"),
        ([liste], ["dosya.x.bel.tr"], "'dosya.x.bel.tr' izinli_hostlar içinde yok"),
        ([liste], [liste, f"a.{liste}"], f"'a.{liste}' izinli_hostlar içinde yok"),
    ]:
        hatalar = politika_hatalari(_manifest(genel_adaptor=_liste_ayari(belge_ana_makineleri=ana_makineler), izinli_hostlar=hostlar), tmp_path)
        assert _kodlar(hatalar) == (set() if ipucu is None else {"genel_adaptor"}) and len(hatalar) == int(ipucu is not None), hatalar
        assert ipucu is None or ipucu in hatalar[0]


GECERLI_DEGISIKLIKLER = [
    ("devre_kesici_sn", _SIL),  # varsayılan 120
    ("ham_saklama", _SIL),  # varsayılan true
    ("payda_notu", _SIL),
    ("tur_esleme", _SIL),
    ("resmi_link_kalibi", _SIL),
    ("kanarya.elle_dogrulandi", _SIL),
    ("olcum.rapor", None),
    ("kapsam.0.bedesten_tur", _SIL),
    ("genel_adaptor", None),
    ("anahtar_secret", None),
    ("tur_esleme", {"YARGITAYKARARI": "YARGITAY"}),
    ("payda_notu", "Payda: Adalet İstatistikleri."),
    ("egress", "worker"),
    ("hiz.saniye", 2),
    ("hiz.jeton", _SIL),  # jeton kovası isteğe bağlıdır
    ("hiz.jeton", None),
    ("hiz.jeton.islemler", ["ara"]),
    ("hiz.jeton.kapasite", 1),
    ("hiz.jeton.dolum_sn", 0.5),
    ("izinli_hostlar", ["a.gov.tr", "b.c.d.gov.tr"]),
    ("izinli_hostlar", ["xn--r8jz45g.jp", "a-b.gov.tr", "a1.gov.tr"]),
]


@pytest.mark.parametrize("yol,deger", GECERLI_DEGISIKLIKLER, ids=[f"{y}={'SIL' if d is _SIL else d!r}" for y, d in GECERLI_DEGISIKLIKLER])
def test_gecerli_manifest_semada_ve_modelde_kabul_edilir(yol, deger):
    veri = _ayarla(_gercek("bedesten"), yol, deger)
    assert _sema_kabul(veri), list(_dogrulayici().iter_errors(veri))[:3]
    assert _model_kabul(KaynakManifest, veri)


def test_kapali_kaynak_gecersiz_degerler_reddedilir():
    taban = yaml_oku(GERCEK / "kapali.yaml")
    for yol, deger in [
        ("kapali.0.sebep", "kapali"),
        ("kapali.0.kimlik", "GIB"),
        ("kapali.0.gerekce", ""),
        ("kapali.0.resmi_sayfa", "www.gib.gov.tr"),
        ("kapali.0.resmi_sayfa", "http://www.gib.gov.tr"),
        ("kapali.0.resmi_sayfa", _SIL),
        ("kapali.0.ekstra", 1),
        ("kapali.0.ad", _SIL),
        ("kapali", []),
    ]:
        veri = _ayarla(taban, yol, deger)
        assert not _sema_kabul(veri, "KapaliDosyasi"), (yol, deger)
        assert not _model_kabul(KapaliDosyasi, veri), (yol, deger)
    # resmi_sayfa açık null geçerlidir (ilan_gov)
    assert _sema_kabul(_ayarla(taban, "kapali.0.resmi_sayfa", None), "KapaliDosyasi")


# (ad, şema yolu, kod sabiti, (model, alan))
ENUM_VAKALARI = [
    ("katman", ("properties", "katman", "enum"), mf.KATMANLAR, (KaynakManifest, "katman")),
    ("erisim", ("properties", "erisim", "enum"), mf.ERISIMLER, (KaynakManifest, "erisim")),
    ("egress", ("properties", "egress", "enum"), mf.EGRESSLER, (KaynakManifest, "egress")),
    ("robots", ("properties", "robots", "enum"), mf.ROBOTS_DEGERLERI, (KaynakManifest, "robots")),
    ("kosullar", ("properties", "kosullar", "enum"), mf.KOSULLAR, (KaynakManifest, "kosullar")),
    ("kisisel_veri", ("properties", "kisisel_veri", "enum"), mf.KISISEL_VERILER, (KaynakManifest, "kisisel_veri")),
    ("durum", ("properties", "durum", "enum"), mf.MANIFEST_DURUMLARI, (KaynakManifest, "durum")),
    ("mahkeme_duzeyi", ("$defs", "Kapsam", "properties", "mahkeme_duzeyi", "enum"), mf.MAHKEME_DUZEYLERI, (Kapsam, "mahkeme_duzeyi")),
    ("alan", ("$defs", "Kapsam", "properties", "alan", "enum"), mf.ALANLAR, (Kapsam, "alan")),
    ("kapali_sebep", ("$defs", "KapaliKaynak", "properties", "sebep", "enum"), mf.KAPALI_SEBEPLERI, (KapaliKaynak, "sebep")),
    ("metin", ("properties", "metin", "enum"), mf.METIN_KAPILARI, (KaynakManifest, "metin")),
    ("liste_belge_metni", ("$defs", "ListeBelgeAyari", "properties", "metin", "enum"), mf.LISTE_BELGE_METINLERI, (ListeBelgeAyari, "metin")),
    ("liste_belge_tipi", ("$defs", "ListeBelgeAyari", "properties", "tip", "enum"), mf.LISTE_BELGE_TIPLERI, (ListeBelgeAyari, "tip")),
    ("belge_sinifi", ("$defs", "ListeBelgeAyari", "properties", "sinif", "enum"), mf.BELGE_SINIFLARI, (ListeBelgeAyari, "sinif")),
    ("arama_yontemi", ("$defs", "ListeBelgeAramasi", "properties", "yontem", "enum"), mf.ARAMA_YONTEMLERI, (ListeBelgeAramasi, "yontem")),
    ("veri_turu", ("$defs", "VeriAyari", "properties", "tur", "enum"), zr.VERI_TURLERI, (VeriAyari, "tur")),
    ("veri_sorgusu", ("$defs", "VeriAyari", "properties", "sorgu", "enum"), mf.VERI_SORGULARI, (VeriAyari, "sorgu")),
]


def _sema_yolu(yol: tuple):
    deger = _sema()
    for parca in yol:
        deger = deger[parca]
    return deger


def _literal_degerleri(model, alan: str) -> tuple:
    """Modelin `alan` alanındaki `Literal` üyeleri (Optional açılır)."""
    degerler: list = []

    def ac(tip):
        if get_origin(tip) is Literal:
            degerler.extend(get_args(tip))
        elif get_origin(tip) in (Union, types.UnionType):
            for parca in get_args(tip):
                ac(parca)

    ac(model.model_fields[alan].annotation)
    return tuple(degerler)


@pytest.mark.parametrize("vaka", ENUM_VAKALARI, ids=[v[0] for v in ENUM_VAKALARI])
def test_manifest_enumlari_semayla_senkron(vaka):
    """Şema üyeleri = kod sabiti = modelin Literal üyeleri; üyelerin hepsi iki tarafta da kabul edilir."""
    ad, sema_yolu, sabit, (model, alan) = vaka
    sema_uyeleri = tuple(u for u in _sema_yolu(sema_yolu) if u is not None)
    assert sema_uyeleri == sabit, f"{ad}: şema ≠ sabit"
    assert _literal_degerleri(model, alan) == sabit, f"{ad}: model Literal ≠ sabit"
    assert len(sabit) >= 1


def test_mahkeme_duzeyi_nullable_semada_ve_modelde():
    """Mahkemesi olmayan kaynaklarda (mevzuat, rg) `mahkeme_duzeyi` açıkça null yazılır."""
    assert None in _sema_yolu(("$defs", "Kapsam", "properties", "mahkeme_duzeyi", "enum"))
    assert type(None) in get_args(Kapsam.model_fields["mahkeme_duzeyi"].annotation)
    assert Kapsam.model_fields["mahkeme_duzeyi"].is_required()


MODEL_TANIMLARI = [
    (KaynakManifest, None),
    (Hiz, "Hiz"),
    (Jeton, "Jeton"),
    (Kapsam, "Kapsam"),
    (Kanarya, "Kanarya"),
    (Olcum, "Olcum"),
    (KapaliKaynak, "KapaliKaynak"),
    (KapaliDosyasi, "KapaliDosyasi"),
    (ListeBelgeAyari, "ListeBelgeAyari"),
    (ListeBelgeAlanlari, "ListeBelgeAlanlari"),
    (ListeBelgeAramasi, "ListeBelgeAramasi"),
    (ListeBelgeGovdesi, "ListeBelgeGovdesi"),
    (VeriAyari, "VeriAyari"),
    (VeriSozlesmesi, "VeriSozlesmesi"),
]


@pytest.mark.parametrize("model,tanim", MODEL_TANIMLARI, ids=[m.__name__ for m, _ in MODEL_TANIMLARI])
def test_manifest_modeli_semayla_senkron(model, tanim):
    """Her modelin alan adları, zorunlu alanları ve `additionalProperties: false` kuralı şemayla aynıdır."""
    sema = _sema() if tanim is None else _sema()["$defs"][tanim]
    assert sema["additionalProperties"] is False
    assert set(sema["properties"]) == set(model.model_fields), "alan adları"
    zorunlu = {ad for ad, alan in model.model_fields.items() if alan.is_required()}
    assert set(sema.get("required", [])) == zorunlu, "zorunlu alanlar"


def test_manifest_varsayilanlari_ve_regexleri_semayla_ayni():
    sema = _sema()
    for ad in ("devre_kesici_sn", "ham_saklama"):
        assert sema["properties"][ad]["default"] == KaynakManifest.model_fields[ad].default, ad
    tanimlar = sema["$defs"]
    assert tanimlar["Tarih"]["pattern"] == zr.TARIH_KALIBI
    assert tanimlar["Tanimlayici"]["pattern"] == mf.TANIMLAYICI_KALIBI
    assert tanimlar["Host"]["pattern"] == mf.HOST_KALIBI
    assert tanimlar["KapaliKaynak"]["properties"]["resmi_sayfa"]["anyOf"][0]["pattern"] == mf.KAPALI_SAYFA_KALIBI
    assert tanimlar["ListeBelgeAyari"]["properties"]["adres"]["pattern"] == mf.KAPALI_SAYFA_KALIBI
    # kapalı kaynak sebepleri sözleşmedeki sebep listesinin altkümesidir
    assert set(mf.KAPALI_SEBEPLERI) <= set(zr.SEBEPLER)


def test_kapali_sebepler_tls_icerir_ve_seddk_tls_diye_kayitli():
    """Spec: SEDDK `kapali, sebep: tls`. `tls` bir zarf sebebidir (zarf.SEBEPLER) ama kapalı liste şemasında yoktu: kayıt yazılamıyordu."""
    assert "tls" in mf.KAPALI_SEBEPLERI and "tls" in zr.SEBEPLER
    assert "tls" in _sema()["$defs"]["KapaliKaynak"]["properties"]["sebep"]["enum"]
    kayitlar = {k.kimlik: k for k in kapali_liste()}
    assert kayitlar["seddk"].sebep == "tls"
    assert kayitlar["seddk"].resmi_sayfa == "https://www.seddk.gov.tr"
    assert kayitlar["kaysis"].resmi_sayfa == "https://kms.kaysis.gov.tr"
    # manifesti olmayan kapalı kaynakların kimliği manifest kimliğiyle çakışamaz (kapali_cakisma kuralı)
    assert not {"seddk", "kaysis"} & set(tum_manifestler())


def test_ayrilmis_alanlar_yalniz_null():
    assert KaynakManifest.model_fields["anahtar_secret"].default is None
    assert _sema()["properties"]["anahtar_secret"]["type"] == "null"
    m = KaynakManifest.model_validate(_gercek("bedesten"))
    assert m.genel_adaptor is None and m.anahtar_secret is None  # yazılmayan `genel_adaptor` null'dır


# --- Gerçek manifestlerin içeriği (brief'teki başlangıç değerleri) -----------------

BEKLENEN_HOSTLAR = {
    # kimlik: kaynağa giden isteklerin (yönlendirmeler dahil) gidebileceği hostlar
    "bedesten": ["bedesten.adalet.gov.tr", "mevzuat.adalet.gov.tr"],
    "yargitay": ["karararama-services.yargitay.gov.tr"],
    "aym": ["kararlarbilgibankasi.anayasa.gov.tr", "normkararlarbilgibankasi.anayasa.gov.tr"],
    "resmi_gazete": ["www.resmigazete.gov.tr", "resmigazete.gov.tr"],
    "mevzuat_gov": ["www.mevzuat.gov.tr", "mevzuat.gov.tr"],
}


@pytest.mark.parametrize("kimlik", BES)
def test_izinli_hostlar_gercek_ve_test_manifestlerinde_beklenen_degerler(kimlik):
    for dizin in (GERCEK, TEST_MANIFESTLERI):
        assert manifest_yukle(dizin / f"{kimlik}.yaml").izinli_hostlar == BEKLENEN_HOSTLAR[kimlik], dizin


def test_izinli_hostlar_uretilen_json_ile_ayni():
    uretilen = _json(URETILEN)["kaynaklar"]
    for kimlik in BES:
        assert uretilen[kimlik]["izinli_hostlar"] == BEKLENEN_HOSTLAR[kimlik]


BEKLENEN_POLITIKA = {
    # kimlik: (egress, robots, kosullar); TR işçisi emekli (2026-12-20): hepsi egress worker
    "bedesten": ("worker", "yok_404", "bilinmiyor"),
    "yargitay": ("worker", "yok_404", "bilinmiyor"),
    "aym": ("worker", "yok_404", "bilinmiyor"),
    "resmi_gazete": ("worker", "izinli", "bilinmiyor"),
    "mevzuat_gov": ("worker", "izinli", "bilinmiyor"),  # Task 12: robots.txt Cloudflare çıkışından okundu (2026-12-21)
}
BEKLENEN_OLCUM = {
    # kimlik: (olcum.tarih, olcum.rapor). Task 12 (2026-12-21) dört adaptörlü kaynağın robots/koşullarını Cloudflare çıkışından okudu;
    # yargitay Cloudflare çıkışından erişilemediği için o ölçümün dışında kaldı.
    "bedesten": ("2026-12-21", "docs/olcum/2026-12-21-politika.json"),
    "yargitay": ("2026-12-19", "docs/olcum/2026-12-19-tr-f12-olcumu.md"),
    "aym": ("2026-12-21", "docs/olcum/2026-12-21-politika.json"),
    "resmi_gazete": ("2026-12-21", "docs/olcum/2026-12-21-politika.json"),
    "mevzuat_gov": ("2026-12-21", "docs/olcum/2026-12-21-politika.json"),
}
BEKLENEN_DEVRE = {"resmi_gazete": 1800, "mevzuat_gov": 1800}  # ortak kova; öbür kaynaklar 120 (Tur 7 O, düzeltme 1)
BEKLENEN_ELLE_DOGRULANDI = {
    # kimlik: kanarya.elle_dogrulandi. aym ve bedesten: kaydedilmiş gerçek `aym_ara` / `bedesten_ictihat_ara` yanıtı (probe.py, 2026-12-20) üzerinde çevrimdışı doğrulandı (sources/*.yaml yorumları).
    "bedesten": "2026-12-21",
    "yargitay": None,
    "aym": "2026-12-21",
    "resmi_gazete": "2026-12-23",
    "mevzuat_gov": "2026-12-23",
}
BEKLENEN_ISLEMLER = {
    "bedesten": ["ara", "getir", "mevzuat_ara", "madde_agaci", "madde_getir", "mevzuat_metni", "gerekce_getir", "mevzuat_turleri"],
    "yargitay": ["ara", "getir", "sozluk"],
    "aym": ["ara", "getir"],
    "resmi_gazete": ["fihrist", "kalem_getir"],
    "mevzuat_gov": ["ara", "metin"],
}
BEKLENEN_KANARYA = {
    "bedesten": (
        "ara",
        {"phrase": "kira", "turler": ["YARGITAYKARARI"], "tarih_bas": "2025-01-01", "tarih_bit": "2025-12-31", "boyut": 3},  # R-M1: aktif kaynakta tek kayıtlık örnek yok (boyut ≥ 3)
        1,
    ),
    "yargitay": ("ara", {"metin": "kira", "boyut": 1}, 1),
    "aym": ("ara", {"tip": "BireyselBasvuru", "sorgu": "kira", "boyut": 3}, 1),  # R-M1 (bedesten ile aynı)
    "resmi_gazete": ("fihrist", {"gun": "dun"}, 1),  # göreli gün: kapı çözer (`gateway/src/kaynak/kanarya-govdesi.ts`)
    "mevzuat_gov": ("ara", {"ifade": "Türk Borçlar Kanunu", "tur": 1, "boyut": 3}, 1),
}
# Global Constraints hız kovaları tablosu: (kova, istek, saniye, eşzamanlılık)
BEKLENEN_KOVA = {
    "bedesten": ("bedesten", 1, 3.5, 1),
    "yargitay": ("yargitay", 1, 1.0, 1),
    "aym": ("aym", 1, 1.0, 1),
    "resmi_gazete": ("cumhurbaskanligi", 1, 3.0, 1),
    "mevzuat_gov": ("cumhurbaskanligi", 1, 3.0, 1),
}
BEKLENEN_KAPSAM = {
    "bedesten": [
        ("yuksek_yargi", "hukuk", ["YARGITAYKARARI", "KYB"], None),
        ("yuksek_yargi", "ceza", ["YARGITAYKARARI", "KYB"], None),
        ("yuksek_yargi", "idare", ["DANISTAYKARAR"], None),
        ("istinaf", "hukuk", ["ISTINAFHUKUK"], None),
        ("ilk_derece", "hukuk", ["YERELHUKUK"], None),
    ],
    "yargitay": [
        ("yuksek_yargi", "hukuk", None, None),
        ("yuksek_yargi", "ceza", None, None),
        ("ilk_derece", "ceza", None, ["Ağır Ceza", "Asliye Ceza", "Sulh Ceza", "Çocuk", "İnfaz Hakimliği"]),
        ("ilk_derece", "hukuk", None, ["İş", "Aile", "Tüketici", "Asliye Hukuk", "Asliye Ticaret", "Sulh Hukuk", "İcra"]),
        ("ilk_derece", "idare", None, ["İdare", "Vergi"]),
    ],
    "aym": [("anayasa", "anayasa", None, None)],
    "mevzuat_gov": [(None, "mevzuat", None, None)],
    "resmi_gazete": [(None, "rg", None, None)],
}


@pytest.mark.parametrize("kimlik", BES)
def test_gercek_manifest_baslangic_degerleri(kimlik):
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert m.kimlik == kimlik
    assert m.ad.strip()
    assert m.katman == "canli"
    assert m.erisim in mf.ERISIMLER
    assert (m.egress, m.robots, m.kosullar) == BEKLENEN_POLITIKA[kimlik]
    assert m.durum == _durum(kimlik)
    assert m.kisisel_veri == "dusuk" and m.ham_saklama is True
    assert m.islemler == BEKLENEN_ISLEMLER[kimlik]
    islem, govde, en_az = BEKLENEN_KANARYA[kimlik]
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az) == (islem, govde, en_az)
    elle = m.kanarya.elle_dogrulandi
    assert (None if elle is None else elle.isoformat()) == BEKLENEN_ELLE_DOGRULANDI[kimlik]
    assert (m.durum == "aktif") == (elle is not None)  # aktif kaynakta elle doğrulama zorunlu; doğrulanmamış kaynak aktif olamaz
    assert [(k.mahkeme_duzeyi, k.alan, k.bedesten_tur, k.mahkeme_turu_adlari) for k in m.kapsam] == BEKLENEN_KAPSAM[kimlik]
    # ölçüm: kontrol edilebilir bir rapora işaret eder
    assert (m.olcum.tarih.isoformat(), m.olcum.rapor) == BEKLENEN_OLCUM[kimlik]
    assert (KOK / m.olcum.rapor).is_file()
    # sonraki görevlerin dolduracağı alanlar şimdilik boş (`payda_notu` Task 17'de doldu: test_payda_notu.py)
    assert (m.tur_esleme, m.resmi_link_kalibi) == (None, None)
    assert m.devre_kesici_sn == BEKLENEN_DEVRE.get(kimlik, 120)


@pytest.mark.parametrize("kimlik", BES)
def test_kova_ve_hiz_global_constraints_tablosuna_uyar(kimlik):
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    kova, istek, saniye, eszamanli = BEKLENEN_KOVA[kimlik]
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli) == (kova, istek, saniye, eszamanli)


def test_jeton_kovasi_yalniz_bedestende():
    """Canlı ölçüm (2026-12-22): Bedesten içtihat araması ve karar metni ortak bir jeton kovasından harcar; mevzuat işlemleri ve öbür kaynaklar ölçülmüş bir sınır taşımaz.

    Ölçümle bağdaşan aralık kapasite 5,8–6,5 ve 17,4–21,1 sn'de bir dolumdur: kova ondan küçük, dolum ondan yavaş kaldıkça kapı kaynaktan önce durur."""
    jetonlar = {kimlik: m.hiz.jeton for kimlik, m in tum_manifestler().items()}
    bedesten = jetonlar.pop("bedesten")
    assert bedesten is not None
    assert (bedesten.islemler, bedesten.kapasite, bedesten.dolum_sn) == (["ara", "getir"], 5, 22)
    assert set(jetonlar.values()) == {None}


def test_gercek_manifestler_politikadan_gecer_ve_aktif_kume_beklenen():
    manifestler = tum_manifestler()
    assert sorted(manifestler) == sorted(TUMU)
    # Neden etkin: kvkk 2026-12-20 onayı; aym ve bedesten 2026-12-21 onayı + kayıtlı gerçek yanıtta kanarya (bedesten: ilk denemede kanarya 0 öğe döndü, adaptör düzelince geçti); mevzuat_gov ve
    # resmi_gazete 2026-12-23; liste kurulları 2026-12-24, ikinci ve üçüncü dilim 2026-12-25 onayı + kayıtlı gerçek liste sayfası. yargitay Cloudflare çıkışından erişilemediği için kapalı.
    assert ETKIN <= set(TUMU) and "yargitay" not in ETKIN
    for kimlik, m in manifestler.items():
        assert m.durum == _durum(kimlik), kimlik
        assert politika_hatalari(m, IZINLER) == [], kimlik


def test_kapali_liste_icerigi():
    liste = kapali_liste()
    beklenen = [
        ("gib", "GİB özelgeler", "izin_bekliyor", "robots Disallow: / (ölçüldü)"),
        ("kik", "KİK / EKAP", "kaynak_aktif_degil", "e-imza girişi"),
        ("ttsg", "Ticaret Sicil Gazetesi", "kaynak_aktif_degil", "captcha"),
        ("mersis", "MERSİS", "kaynak_aktif_degil", "giriş"),
        ("turkpatent", "TÜRKPATENT araması", "kaynak_aktif_degil", "captcha"),
        ("kap", "KAP", "kaynak_aktif_degil", "lisanslı yayın"),
        ("tuketici_hakem", "Tüketici hakem heyetleri", "kaynak_aktif_degil", "e-Devlet girişi"),
        ("ticari_veritabani", "Kazancı, Lexpera vb.", "kaynak_aktif_degil", "ticari lisans"),
        ("tkgm", "TKGM", "kaynak_aktif_degil", "kullanım koşulları yasaklıyor"),
        ("ilan_gov", "ilan.gov.tr", "kaynak_aktif_degil", "koşullar robotu ve link vermeyi yasaklıyor"),
        ("dergipark", "DergiPark", "izin_bekliyor", "robots toplu erişimi yasaklıyor"),
        # Son inceleme 4/5 M-12: ölçümde açılmayan, manifesti olmayan kaynaklar da yapılandırılmış `kaynak_kapali` açıklaması taşır
        ("seddk", "SEDDK", "tls", "sunucu TLS yapılandırması bozuk (ölçüldü: tarayıcıda ERR_SSL_PROTOCOL_ERROR, Cloudflare çıkışında 504)"),
        ("kaysis", "KAYSIS (SGK/ÇSGB genelgeleri)", "kaynak_aktif_degil", "Cloudflare çıkışından açılmıyor (ölçüldü: 522 zaman aşımı)"),
        # Üçüncü dilim (25 Aralık 2026): denendi, okunmuyor
        ("erzurummeclis", "Erzurum Büyükşehir Belediyesi meclis karar özetleri", "kaynak_aktif_degil", "belgeler robots.txt ile kapalı, listede konu yazmıyor (ölçüldü)"),
        ("izmirmeclis", "İzmir Büyükşehir Belediyesi meclis kararları", "kaynak_aktif_degil", "liste betikle doluyor, sayfa boş geliyor (ölçüldü)"),
        ("aski", "ASKİ meclis kararları", "kaynak_aktif_degil", "Cloudflare çıkışından açılmıyor (ölçüldü: 522 zaman aşımı)"),
        ("ibb", "İstanbul Büyükşehir Belediyesi meclis kararları", "kaynak_aktif_degil", "Cloudflare çıkışından açılmıyor (ölçüldü: 522 zaman aşımı)"),
        ("eskisehirbelediye", "Eskişehir Büyükşehir Belediyesi mevzuatı", "kaynak_aktif_degil", "Cloudflare çıkışından açılmıyor (ölçüldü: 20 saniyede yanıt yok)"),
        ("vgm", "Vakıflar Genel Müdürlüğü vakıf kayıtları", "kaynak_aktif_degil", "sorgu formu; kayıt ucu yönlendiriyor (ölçüldü: 302), sütunlarda telefon ve e-posta var"),
        ("ilo", "ILO sözleşmelerinin onayları (NORMLEX)", "kaynak_aktif_degil", "onay sayfası her denemede başka adrese yönlendirdi (ölçüldü: 301, 301, 302)"),
        ("trdizin", "TR Dizin makaleleri", "kaynak_aktif_degil", "arama ucu giriş istiyor (ölçüldü: 401)"),
        ("tuik", "TÜİK bültenleri ve veri portalı", "kaynak_aktif_degil", "sayfalar betikle doluyor, site haritasında bülten adresi yok (ölçüldü)"),
    ]
    assert [(k.kimlik, k.ad, k.sebep, k.gerekce) for k in liste] == beklenen
    sayfalar = {k.kimlik: k.resmi_sayfa for k in liste}
    # link verilmeyenler: ilan_gov (koşullar link vermeyi yasaklıyor), ticari_veritabani (tek satıcı seçilemez)
    assert sorted(k for k, sayfa in sayfalar.items() if sayfa is None) == ["ilan_gov", "ticari_veritabani"]
    for kimlik, sayfa in sayfalar.items():
        if sayfa is not None:
            assert sayfa.startswith("https://"), kimlik
    assert "search" in sayfalar["dergipark"]  # DergiPark: arama sayfası
    # kapalı kaynaklar aktif manifest olamaz
    assert not {k.kimlik for k in liste} & set(tum_manifestler())


# --- Yükleme: YAML, dizin, ortam ---------------------------------------------------


def test_yaml_yukleyici_tarih_dizgi_kalir_ve_bool_siki(tmp_path):
    yol = tmp_path / "x.yaml"
    yol.write_text("a: 2026-12-19\nb: yes\nc: true\nd: off\ne: null\nf: 3.5\ng: 3\n", encoding="utf-8")
    assert yaml_oku(yol) == {"a": "2026-12-19", "b": "yes", "c": True, "d": "off", "e": None, "f": 3.5, "g": 3}


def test_yaml_yukleyici_tekrarli_anahtar_ve_birlestirme_reddeder(tmp_path):
    yol = tmp_path / "x.yaml"
    yol.write_text("robots: izinli\nrobots: yasak\n", encoding="utf-8")
    with pytest.raises(ManifestHatasi, match="x.yaml"):
        yaml_oku(yol)
    yol.write_text("taban: &t {a: 1}\nm:\n  <<: *t\n", encoding="utf-8")
    with pytest.raises(ManifestHatasi, match="birleştirme"):
        yaml_oku(yol)
    yol.write_text("a: [1, 2\n", encoding="utf-8")
    with pytest.raises(ManifestHatasi, match="x.yaml"):
        yaml_oku(yol)


def test_yaml_oku_gecersiz_utf8_manifest_hatasi_verir(tmp_path):
    yol = tmp_path / "x.yaml"
    yol.write_bytes("ad: Anayasa Mahkemesi Kararları\n".encode("cp1254"))  # ı = 0xFD: geçerli UTF-8 değil
    with pytest.raises(ManifestHatasi, match=r"x\.yaml.*UTF-8"):
        yaml_oku(yol)
    with pytest.raises(ManifestHatasi, match=r"x\.yaml"):
        manifest_yukle(yol)  # UnicodeDecodeError sızmaz


def test_manifest_yukle_hata_dosya_yolunu_icerir(tmp_path):
    yol = tmp_path / "bedesten.yaml"
    yol.write_text("kimlik: bedesten\n", encoding="utf-8")  # zorunlu alanlar eksik
    with pytest.raises(ManifestHatasi, match="bedesten.yaml"):
        manifest_yukle(yol)
    yol.write_text("- bu\n- bir liste\n", encoding="utf-8")
    with pytest.raises(ManifestHatasi, match="bedesten.yaml"):
        manifest_yukle(yol)


def test_tum_manifestler_varsayilan_dizinden_okur(monkeypatch):
    monkeypatch.delenv(mf.ORTAM_DEGISKENI, raising=False)
    manifestler = tum_manifestler()
    assert list(manifestler) == sorted(TUMU)
    assert all(isinstance(m, KaynakManifest) for m in manifestler.values())
    assert mf.kaynaklar_dizini().is_dir()
    assert (mf.kaynaklar_dizini() / "bedesten.yaml").is_file()


def test_tum_manifestler_ortam_yolundan_okur(monkeypatch):
    monkeypatch.setenv(mf.ORTAM_DEGISKENI, str(TEST_MANIFESTLERI))
    manifestler = tum_manifestler()
    assert list(manifestler) == sorted(BES)
    assert {m.durum for m in manifestler.values()} == {"aktif"}
    assert {m.egress for m in manifestler.values()} == {"tr"}
    # kapali.yaml'ı olmayan ortam dizininde kapalı liste varsayılan dizinden gelir
    assert not (TEST_MANIFESTLERI / "kapali.yaml").exists()
    assert len(kapali_liste()) == 22  # 12 + seddk + kaysis (son inceleme 4/5 M-12) + üçüncü grubun dokuzu - btk (açıldı)


def test_ortam_yolu_olmayan_dizin_hata(monkeypatch, tmp_path):
    monkeypatch.setenv(mf.ORTAM_DEGISKENI, str(tmp_path / "yok"))
    with pytest.raises(ManifestHatasi, match=mf.ORTAM_DEGISKENI):
        tum_manifestler()


def test_dosya_adi_kimlikle_ayni_olmali(monkeypatch, tmp_path):
    (tmp_path / "baska_ad.yaml").write_text((GERCEK / "aym.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setenv(mf.ORTAM_DEGISKENI, str(tmp_path))
    with pytest.raises(ManifestHatasi, match="baska_ad"):
        tum_manifestler()


# --- Test manifestleri -------------------------------------------------------------


@pytest.mark.parametrize("kimlik", BES)
def test_test_manifestleri_aktif_ve_politikadan_gecer(kimlik, tmp_path):
    m = manifest_yukle(TEST_MANIFESTLERI / f"{kimlik}.yaml")
    assert (m.durum, m.egress, m.robots, m.kosullar) == ("aktif", "tr", "izinli", "izinli")
    assert m.kanarya.elle_dogrulandi is not None
    assert politika_hatalari(m, tmp_path) == []  # izin dosyasına dayanmaz


@pytest.mark.parametrize("kimlik", BES)
def test_test_manifestleri_gercekten_yalniz_politika_alanlarinda_ayrilir(kimlik):
    """Test kopyası gerçek manifestin kopyasıdır; yalnız aktif olmak için gereken alanlar farklıdır.

    Bu test kırılırsa gerçek manifest değişmiş demektir: `tests/manifestler/<kimlik>.yaml` dosyasını
    aynı değişiklikle güncelleyin (politika alanları hariç). Kanaryanın iki farkı kalıcıdır: kopyada toplam tabanı
    yoktur (sahte yanıtların toplamı küçüktür), Resmî Gazete kopyası kayıtlı fihristin gününü sorar.
    """
    beklenen = _ayarla(_gercek(kimlik), "kanarya.elle_dogrulandi", TEST_KANARYA_TARIHI)
    beklenen.update(durum="aktif", egress="tr", robots="izinli", kosullar="izinli")
    boyut = beklenen["kanarya"]["govde"].get("boyut")
    if boyut is not None:  # aktif olmanın şartı: örneklem tabanı (`kanarya_boyut`)
        beklenen["kanarya"]["govde"]["boyut"] = max(boyut, mf.KANARYA_AKTIF_ASGARI_BOYUT)
    beklenen["kanarya"].pop("beklenen_toplam", None)
    if kimlik == "resmi_gazete":
        beklenen["kanarya"].update(govde={"gun": "2026-12-18"}, beklenen_en_az=2)
    assert _test_kopyasi(kimlik) == beklenen


# --- Üretilen JSON (gateway/src/uretilen/manifestler.json) -------------------------


def test_uretilen_json_yaml_pydantic_ve_semayla_uyumlu():
    """`npm run manifest` çıktısı: kimlikler sıralı, değerler pydantic'in gördüğüyle aynı (varsayılanlar açık)."""
    uretilen = _json(URETILEN)
    assert sorted(uretilen) == ["kapali", "kaynaklar"]
    assert list(uretilen["kaynaklar"]) == sorted(TUMU)
    manifestler = tum_manifestler()
    for kimlik, ham in uretilen["kaynaklar"].items():
        assert _sema_kabul(ham), kimlik
        m = KaynakManifest.model_validate(ham)
        assert m == manifestler[kimlik], kimlik
        # varsayılanlar JSON'da da yazılı: kapı varsayılan uygulamak zorunda kalmaz
        assert _none_temizle(m.model_dump(mode="json")) == _none_temizle(ham), kimlik
        assert ham["devre_kesici_sn"] == BEKLENEN_DEVRE.get(kimlik, 120) and ham["ham_saklama"] is (kimlik not in (KVKK, *LISTE_KURULLARI, *IKINCI_DILIM, UYUSMAZLIK, *VALILIKLER, *BELEDIYELER, *IKI_B, *VERI_KAYNAKLARI, *ACIK_VERI, *TUR_34))  # kvkk: FSEK m.31 soruları açık, ham kopya tutulmaz
    assert uretilen["kapali"] == [k.model_dump(mode="json") for k in kapali_liste()]


# --- Toplu doğrulama ve CI girişi --------------------------------------------------


def _kaynaklari_kopyala(hedef: Path) -> Path:
    hedef.mkdir()
    for yol in GERCEK.glob("*.yaml"):
        (hedef / yol.name).write_text(yol.read_text(encoding="utf-8"), encoding="utf-8")
    return hedef


def test_dogrula_hepsi_gercek_kaynaklarda_temiz():
    assert dogrula_hepsi(KOK) == []


@pytest.mark.parametrize("kimlik", ["bedesten", "aym", "mevzuat_gov", "resmi_gazete"])
def test_dogrula_hepsi_egress_worker_kaynak_aktif_olabilir(tmp_path, kimlik):
    # Task 12'nin değişikliği: gerçek manifest (egress worker) aktif yapılır, robots/koşullar izinli ve elle
    # doğrulanmış kanarya girilir. sources/validate.py'nin çağırdığı dogrula_hepsi bunu geçmeli. Başlangıç durumu ne olursa olsun
    # (olculecek ya da zaten aktif) durum ve elle_dogrulandi bu testte açıkça kurulur.
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    yol = kaynak / f"{kimlik}.yaml"
    metin = yol.read_text(encoding="utf-8")
    assert "egress: worker" in metin and re.search(r"^durum: ", metin, flags=re.MULTILINE) and re.search(r"^  elle_dogrulandi: ", metin, flags=re.MULTILINE)
    metin = re.sub(r"^durum: .*$", "durum: aktif", metin, flags=re.MULTILINE)
    metin = re.sub(r"^  elle_dogrulandi: .*$", '  elle_dogrulandi: "2026-12-21"', metin, flags=re.MULTILINE)
    metin = re.sub(r"^robots: .*$", "robots: izinli", metin, flags=re.MULTILINE)
    metin = re.sub(r"^kosullar: .*$", "kosullar: izinli", metin, flags=re.MULTILINE)
    if kimlik == "mevzuat_gov":  # `boyut: 1` ile etkinleştirilemez (kanarya_boyut)
        assert "tur: 1, boyut: 3 }" in metin
        metin = metin.replace("tur: 1, boyut: 3 }", "tur: 1, boyut: 1 }")
        yol.write_text(metin, encoding="utf-8")
        assert _kodlar(dogrula_hepsi(KOK, kaynak)) == {"kanarya_boyut"}
        metin = metin.replace("tur: 1, boyut: 1 }", "tur: 1, boyut: 3 }")
    yol.write_text(metin, encoding="utf-8")
    assert manifest_yukle(yol).durum == "aktif"
    assert dogrula_hepsi(KOK, kaynak) == []


def _onaysiz_kok(tmp_path: Path) -> Path:
    """Gerçek depodan bağımsız küçük kök: şema ve ölçüm raporları gerçekten kopyalanır, `docs/izinler` BOŞTUR (hiçbir kaynağın kullanıcı onayı yok)."""
    kok = tmp_path / "kok"
    (kok / "contract").mkdir(parents=True)
    shutil.copytree(KOK / "contract" / "schemas", kok / "contract" / "schemas")
    shutil.copytree(KOK / "docs" / "olcum", kok / "docs" / "olcum")
    (kok / "docs" / "izinler").mkdir(parents=True)
    return kok


def test_dogrula_hepsi_hatalari_toplar(tmp_path):
    # Hermetik: gerçek `docs/izinler` kullanılmaz (bedesten'in kullanıcı onayı artık orada var); onay dosyası olmayan küçük bir kök kurulur.
    kok = _onaysiz_kok(tmp_path)
    assert not izin_dosyasi_var_mi("bedesten", kok / "docs" / "izinler")
    kaynak = _kaynaklari_kopyala(kok / "sources")
    # 1) politika: bedesten aktif ama koşullar bilinmiyor, egress ölçülecek (worker aktif için geçerli; bilerek bozuldu),
    #    kanarya elle doğrulanmamış. Gerçek manifestin başlangıç durumu ne olursa olsun (olculecek ya da zaten aktif + doğrulanmış) durum ve elle_dogrulandi açıkça kurulur.
    bedesten = (kaynak / "bedesten.yaml").read_text(encoding="utf-8")
    assert "egress: worker" in bedesten
    bedesten = re.sub(r"^durum: .*$", "durum: aktif", bedesten, flags=re.MULTILINE)
    bedesten = re.sub(r"^  elle_dogrulandi: .*$", "  elle_dogrulandi: null", bedesten, flags=re.MULTILINE)
    bedesten = bedesten.replace("egress: worker", "egress: olculecek")
    assert "\ndurum: aktif\n" in bedesten and "\n  elle_dogrulandi: null\n" in bedesten
    (kaynak / "bedesten.yaml").write_text(bedesten, encoding="utf-8")
    # 2) şema: aym'de bilinmeyen alan
    aym = (kaynak / "aym.yaml").read_text(encoding="utf-8")
    (kaynak / "aym.yaml").write_text(aym + "ekstra_alan: 1\n", encoding="utf-8")
    # 3) kova: yargitay hızı değişti ama başka kova (ayrı); resmi_gazete hızı mevzuat_gov ile ayrıştı
    rg = (kaynak / "resmi_gazete.yaml").read_text(encoding="utf-8")
    assert "saniye: 3" in rg
    (kaynak / "resmi_gazete.yaml").write_text(rg.replace("saniye: 3", "saniye: 7", 1), encoding="utf-8")
    # 4) kapalı liste manifest kimliğiyle çakışıyor
    kapali = (kaynak / "kapali.yaml").read_text(encoding="utf-8")
    (kaynak / "kapali.yaml").write_text(kapali.replace("kimlik: gib", "kimlik: aym", 1), encoding="utf-8")

    hatalar = dogrula_hepsi(kok, kaynak)
    metin = "\n".join(hatalar)
    assert re.search(r"bedesten: \[kosullar\]", metin)
    assert re.search(r"bedesten: \[egress\]", metin)
    assert "egress_worker" not in metin
    assert re.search(r"bedesten: \[kanarya\]", metin)
    assert re.search(r"aym\.yaml: \[sema\] .*ekstra_alan", metin)
    assert re.search(r"\[kova_hiz\]", metin)
    assert re.search(r"\[kapali_cakisma\]", metin)


def test_dogrula_hepsi_yanlis_jeton_islemini_yakalar(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    yol = kaynak / "bedesten.yaml"
    metin = yol.read_text(encoding="utf-8")
    assert "islemler: [ara, getir]" in metin
    yol.write_text(metin.replace("islemler: [ara, getir]", "islemler: [ara, fihrist]"), encoding="utf-8")
    hatalar = dogrula_hepsi(KOK, kaynak)
    assert len(hatalar) == 1 and re.search(r"bedesten: \[jeton_islem\] .*fihrist", hatalar[0])


def test_dogrula_hepsi_dosya_adi_kimlik_ve_olcum_raporu(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    aym = (kaynak / "aym.yaml").read_text(encoding="utf-8")
    (kaynak / "kopya.yaml").write_text(aym, encoding="utf-8")
    (kaynak / "yargitay.yaml").write_text(
        (kaynak / "yargitay.yaml").read_text(encoding="utf-8").replace("2026-12-19-tr-f12-olcumu.md", "yok.md"),
        encoding="utf-8",
    )
    metin = "\n".join(dogrula_hepsi(KOK, kaynak))
    assert re.search(r"kopya\.yaml: \[dosya_adi\]", metin)
    assert re.search(r"yargitay: \[olcum_rapor\]", metin)


def test_gercek_izin_belgelerinin_basliklari_manifestlerle_tutarli():
    """Depodaki bütün izin belgeleri (aktif olmayan kaynaklarınki dahil) geçerli başlık taşır ve robots/kosullar manifestle aynıdır."""
    manifestler = tum_manifestler()
    bugun = mf.bugun_tr()
    sayac = 0
    for kimlik, m in manifestler.items():
        for tarih_adi, yol in mf._izin_belgeleri(kimlik, IZINLER):
            assert mf.izin_belgesi_hatalari(m, yol, tarih_adi, bugun) == [], yol.name
            sayac += 1
    # aym, bedesten, kvkk, mevzuat_gov, rekabet, reklam, resmi_gazete, spk; ikinci dilim: arabuluculuk, bilirkisilik, cigm, csgb, higm, hsk, rtuk, tbb, uyusmazlik, yuksekogretim; valilikler; belediyeler; 2(b); resmî veri; açık veri; tur 34
    assert sayac == 18 + len(VALILIKLER) + len(BELEDIYELER) + len(IKI_B) + len(VERI_KAYNAKLARI) + len(ACIK_VERI) + len(TUR_34)
    # yetim belge yok: her belgenin kimliği bir manifest
    adlar = {p.name for p in IZINLER.glob("*.md")}
    assert adlar == {f"{k}-{t}.md" for k, m in manifestler.items() for t, _ in mf._izin_belgeleri(k, IZINLER)}


def test_dogrula_hepsi_izin_belgesi_yapisini_aktif_olmayan_kaynaklar_icin_de_denetler(tmp_path):
    kok = _onaysiz_kok(tmp_path)
    kaynak = _kaynaklari_kopyala(kok / "sources")
    # yargitay `kapali`: onay gerekmiyor; yine de var olan belgenin başlığı bozuksa rapor edilir
    (kok / "docs" / "izinler" / "yargitay-2026-12-19.md").write_text("# Başlıksız\n", encoding="utf-8")
    _izin(kok / "docs" / "izinler", "aym", "2026-12-21", robots="yok_404", kosullar="bilinmiyor", karar_veren="ajan")
    metin = "\n".join(dogrula_hepsi(kok, kaynak, bugun=BUGUN))
    assert re.search(r"yargitay: \[izin_baslik\] yargitay-2026-12-19\.md", metin)
    assert re.search(r"aym: \[izin_baslik\] aym-2026-12-21\.md: karar_veren", metin)


def test_dogrula_hepsi_yanit_bekleyen_belgeyi_bir_kez_ve_yalniz_aktif_kaynakta_bildirir(tmp_path):
    """Gerçek manifestlerle: `aym` aktif, `yargitay` kapalıdır."""
    kok = _onaysiz_kok(tmp_path)
    kaynak = _kaynaklari_kopyala(kok / "sources")
    for kimlik in ("aym", "yargitay"):
        yol = _izin(kok / "docs" / "izinler", kimlik, "2026-12-21", robots="yok_404", kosullar="bilinmiyor")
        yol.write_text(yol.read_text(encoding="utf-8") + "\nYanıtı: <YANIT-SORU>\n", encoding="utf-8")
    bekleyen = [h for h in dogrula_hepsi(kok, kaynak, bugun=BUGUN) if "[izin_yanit_bekliyor]" in h]
    assert len(bekleyen) == 1 and bekleyen[0].startswith("aym: ") and "aym-2026-12-21.md" in bekleyen[0]


def test_dogrula_hepsi_gelecek_tarih_ve_kanit_sirasi_manifestte_de_yakalanir(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    yol = kaynak / "aym.yaml"
    metin = yol.read_text(encoding="utf-8")
    metin = re.sub(r"^  elle_dogrulandi: .*$", '  elle_dogrulandi: "2099-01-01"', metin, flags=re.MULTILINE)
    yol.write_text(metin, encoding="utf-8")
    hatalar = "\n".join(dogrula_hepsi(KOK, kaynak))
    assert re.search(r"aym: \[tarih_gelecek\] kanarya\.elle_dogrulandi 2099-01-01", hatalar)


def test_olcum_raporu_docs_olcum_altinda_olmali_ve_kaynagi_anmali(tmp_path):
    kok = _onaysiz_kok(tmp_path)
    (kok / "docs" / "izinler" / ".gitkeep").write_text("", encoding="utf-8")
    kaynak = _kaynaklari_kopyala(kok / "sources")

    def hatalar_icin(rapor: str, kimlik: str = "aym") -> str:
        yol = kaynak / f"{kimlik}.yaml"
        metin = yol.read_text(encoding="utf-8")
        yol.write_text(re.sub(r"^  rapor: .*$", f"  rapor: {rapor}", metin, flags=re.MULTILINE), encoding="utf-8")
        return "\n".join(h for h in dogrula_hepsi(kok, kaynak, bugun=BUGUN) if "olcum_rapor" in h)

    assert hatalar_icin("docs/olcum/2026-12-21-politika.json") == ""  # gerçek rapor: aym'ı anıyor
    assert "docs/olcum/ altında olmalı" in hatalar_icin("docs/izinler/.gitkeep")  # depodaki herhangi bir dosya
    assert "docs/olcum/ altında olmalı" in hatalar_icin("docs/olcum/../izinler/.gitkeep")  # `..` ile kaçış
    assert "docs/olcum/ altında olmalı" in hatalar_icin("../disarida.json")
    assert "var olan bir dosya" in hatalar_icin("docs/olcum/yok.json")
    assert "bu kaynağı anmıyor" in hatalar_icin("docs/olcum/2026-12-kvkk.json")  # başka kaynağın raporu


def _aym_hatalari(tmp_path: Path, hostlar: str, rapor_metni: str) -> list[str]:
    """aym manifesti verilen host listesi ve `docs/olcum/deneme.md` raporuyla; yalnız aym'ın hataları."""
    kok = _onaysiz_kok(tmp_path)
    (kok / "docs" / "olcum" / "deneme.md").write_text(rapor_metni, encoding="utf-8")
    kaynak = _kaynaklari_kopyala(kok / "sources")
    yol = kaynak / "aym.yaml"
    metin = yol.read_text(encoding="utf-8")
    metin = re.sub(r"^izinli_hostlar: .*$", f"izinli_hostlar: [{hostlar}]", metin, flags=re.MULTILINE)
    metin = re.sub(r"^  rapor: .*$", "  rapor: docs/olcum/deneme.md", metin, flags=re.MULTILINE)
    metin = re.sub(r"^durum: .*$", "durum: olculecek", metin, flags=re.MULTILINE)
    yol.write_text(metin, encoding="utf-8")
    return [h for h in dogrula_hepsi(kok, kaynak, bugun=BUGUN) if h.startswith("aym")]


@pytest.mark.parametrize(
    "rapor",
    [
        "aym 2026-12-21",  # yalnız kimliği anan dosya (Y18)
        "aym 2026-12-21 https://www.a.anayasa.gov.tr/x",  # başka host'un sonu
        "aym 2026-12-21 https://a.anayasa.gov.tr.example.com/x",  # başka host'un başı
        "aym 2026-12-21 https://x-a.anayasa.gov.tr/x",
    ],
)
def test_izinli_host_olcum_raporunda_adiyla_gecmeli(tmp_path, rapor):
    hatalar = _aym_hatalari(tmp_path, "a.anayasa.gov.tr", rapor)
    assert _kodlar(hatalar) == {"izinli_host"}
    assert "a.anayasa.gov.tr" in hatalar[0]


@pytest.mark.parametrize("bicim", ["https://A.anayasa.gov.tr/robots.txt", "(a.anayasa.gov.tr)", "a.anayasa.gov.tr.", "a.anayasa.gov.tr:443"])
def test_raporda_adiyla_gecen_host_kabul_edilir(tmp_path, bicim):
    assert _aym_hatalari(tmp_path, "a.anayasa.gov.tr", f"2026-12-21 {bicim}") == []


def test_her_izinli_host_ayri_denetlenir(tmp_path):
    hatalar = _aym_hatalari(tmp_path, "a.anayasa.gov.tr, b.anayasa.gov.tr", "2026-12-21 a.anayasa.gov.tr")
    assert len(hatalar) == 1 and "b.anayasa.gov.tr" in hatalar[0]


def test_olcum_raporu_olcum_tarihini_anmali(tmp_path):
    hatalar = _aym_hatalari(tmp_path, "a.anayasa.gov.tr", "2026-12-20 a.anayasa.gov.tr")
    assert _kodlar(hatalar) == {"olcum_rapor"} and "2026-12-21" in hatalar[0]


def test_sonda_satir_sonu_olan_kimlik_pydantic_asamasinda_reddedilir(tmp_path):
    """M-15 (not): Python `jsonschema` `$` desenini `re.search` ile uygular, yani `"aym\\n"` ŞEMA aşamasından geçebilir (JS/ajv ve pydantic reddeder).
    Kapı `dogrula_hepsi`'nin şemadan sonra pydantic ile yeniden doğrulamasıdır; testlerde yalnız `_sema_kabul`'e güvenmeyin."""
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    yol = kaynak / "aym.yaml"
    yol.write_text(re.sub(r"^kimlik: .*$", 'kimlik: "aym\\n"', yol.read_text(encoding="utf-8"), flags=re.MULTILINE), encoding="utf-8")
    assert not _model_kabul(KaynakManifest, _ayarla(_gercek("aym"), "kimlik", "aym\n"))
    metin = "\n".join(dogrula_hepsi(KOK, kaynak))
    assert re.search(r"aym\.yaml: \[(sema|model)\]", metin), metin


def test_dogrula_hepsi_gecersiz_utf8_yaml_satiri_olarak_raporlanir(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    (kaynak / "aym.yaml").write_bytes("ad: Anayasa Mahkemesi Kararları\n".encode("cp1254"))
    (kaynak / "kapali.yaml").write_bytes("kapali: [Kararları]\n".encode("cp1254"))
    hatalar = dogrula_hepsi(KOK, kaynak)  # istisna fırlatmaz
    assert any(h.startswith("aym.yaml: [yaml] ") and "UTF-8" in h for h in hatalar), hatalar
    assert any(h.startswith("kapali.yaml: [yaml] ") and "UTF-8" in h for h in hatalar), hatalar
    sonuc = _validate_py(str(kaynak))
    assert sonuc.returncode == 1
    assert "aym.yaml: [yaml]" in sonuc.stderr


def test_dogrula_hepsi_yaml_bozuksa_ve_kapali_yoksa(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    (kaynak / "kapali.yaml").unlink()
    (kaynak / "aym.yaml").write_text("robots: izinli\nrobots: yasak\n", encoding="utf-8")
    metin = "\n".join(dogrula_hepsi(KOK, kaynak))
    assert "aym.yaml" in metin
    assert "kapali.yaml" in metin


def _validate_py(*argumanlar: str) -> subprocess.CompletedProcess:
    ortam = {**os.environ, "PYTHONIOENCODING": "utf-8"}
    ortam.pop(mf.ORTAM_DEGISKENI, None)
    return subprocess.run(
        [sys.executable, str(KOK / "sources" / "validate.py"), *argumanlar],
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=ortam,
        cwd=KOK,
    )


def test_validate_py_gercek_kaynaklarda_basarili():
    sonuc = _validate_py()
    assert sonuc.returncode == 0, sonuc.stderr
    assert "tamam" in sonuc.stdout


def test_validate_py_hatada_sifirdan_farkli_cikar(tmp_path):
    kaynak = _kaynaklari_kopyala(tmp_path / "sources")
    (kaynak / "aym.yaml").write_text(
        (kaynak / "aym.yaml").read_text(encoding="utf-8").replace("robots: yok_404", "robots: yasak").replace("durum: olculecek", "durum: aktif"),
        encoding="utf-8",
    )
    sonuc = _validate_py(str(kaynak))
    assert sonuc.returncode == 1
    assert "[robots]" in sonuc.stderr


# --- Paketleme ---------------------------------------------------------------------


def test_pyproject_kaynaklari_paket_verisi_olarak_ekler():
    ayar = tomllib.loads((KOK / "adapters-tr" / "pyproject.toml").read_text(encoding="utf-8"))
    dahil = ayar["tool"]["hatch"]["build"]["targets"]["wheel"]["force-include"]
    assert dahil == {  # manifestler, istek gövde şemaları (Task 10) ve kullanıcı onaylı politika istisnaları paket verisidir
        "../sources": "hukuk_tr/kaynaklar",
        "../contract/schemas": "hukuk_tr/sema",
        "../docs/izinler": "hukuk_tr/izinler",
    }
    assert any(b.lower().startswith("pyyaml") for b in ayar["project"]["dependencies"])


# --- KVKK (Görev 7) ----------------------------------------------------------------


def test_kvkk_manifesti_semaya_uyar_ve_degerleri_beklenen():
    yol = GERCEK / "kvkk.yaml"
    ham = yaml_oku(yol)
    assert ham["kimlik"] == KVKK
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(yol)
    assert _sema_kabul(m.model_dump(mode="json"))
    assert (m.katman, m.erisim, m.egress, m.durum) == ("canli", "html", "kap", "aktif")
    # robots.txt yok (302), koşullar sayfası yok: ikisi de `bilinmiyor`; aktiflik kullanıcı onayına (docs/izinler/kvkk-2026-12-20.md) dayanır.
    assert (m.robots, m.kosullar) == ("bilinmiyor", "bilinmiyor")
    # FSEK m.31 soruları açık: ham kopya tutulmaz.
    assert (m.kisisel_veri, m.ham_saklama) == ("dusuk", False)
    # Köprünün kendi izin listesiyle (gateway/kaplar/tls-koprusu/ortak/dogrulama.mjs) aynı iki host.
    assert m.izinli_hostlar == ["www.kvkk.gov.tr", "kvkk.gov.tr"]
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli) == ("kvkk", 1, 5.0, 1)
    assert m.devre_kesici_sn == 120
    assert m.islemler == ["ara", "getir"]
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az) == ("ara", {}, 1)
    assert m.kanarya.elle_dogrulandi is not None
    # Mahkeme değildir: karar_ara yönlendirmez, yalnız kurum_karari_* ve tr://kurul/kvkk/...
    assert [(k.mahkeme_duzeyi, k.alan, k.bedesten_tur, k.mahkeme_turu_adlari) for k in m.kapsam] == [(None, "idare", None, None)]
    assert (m.tur_esleme, m.resmi_link_kalibi) == (None, None)
    assert (m.olcum.tarih.isoformat(), m.olcum.rapor) == ("2026-12-20", "docs/olcum/2026-12-kvkk.json")
    assert (KOK / m.olcum.rapor).is_file()


def test_kvkk_politikadan_yalniz_kullanici_onayi_dosyasiyla_gecer(tmp_path):
    m = manifest_yukle(GERCEK / "kvkk.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert izin_dosyasi_var_mi(KVKK, IZINLER)
    # Onay dosyası olmadan robots ve koşullar `bilinmiyor` ile aktif olamaz (kap egress'i tek başına bir şeyi gevşetmez).
    assert _kodlar(politika_hatalari(m, tmp_path)) == {"robots", "kosullar"}


def test_kvkk_egress_kap_yalniz_aktif_icin_gecerli_ve_olculecek_degil():
    m = manifest_yukle(GERCEK / "kvkk.yaml")
    assert m.egress in mf.EGRESS_AKTIF_ICIN
    assert "kap" in mf.EGRESSLER and "olculecek" not in mf.EGRESS_AKTIF_ICIN


def test_kvkk_kovasi_baska_kaynakla_paylasilmaz():
    gercek = tum_manifestler()
    assert [k for k, m in gercek.items() if m.kova == "kvkk"] == [KVKK]
    assert kova_hatalari(gercek) == []


# --- Liste sayfası okunan kurullar (Tur 13) ----------------------------------------


@pytest.mark.parametrize(
    ("kimlik", "kova", "host", "kisisel_veri", "beklenen_en_az", "metin"),
    [
        ("reklam", "ticaret", "ticaret.gov.tr", "yuksek", 200, "tam|yok"),  # metin yaml'da tek satırla açılır ve kapanır
        ("rekabet", "rekabet", "www.rekabet.gov.tr", "dusuk", 10, "tam"),
        ("spk", "spk", "spk.gov.tr", "yuksek", 1, "tam|yok"),
    ],
)
def test_liste_kurullari_manifest_degerleri(kimlik, kova, host, kisisel_veri, beklenen_en_az, metin):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", "aktif", "yok_404", "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kova, 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == [host]  # ws.spk.gov.tr (yaptırım verisi) listede yoktur
    assert (m.kisisel_veri, m.ham_saklama) == (kisisel_veri, False)
    assert m.islemler == ["ara", "getir"]
    assert [(k.mahkeme_duzeyi, k.alan) for k in m.kapsam] == [(None, "idare")]
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi.isoformat()) == ("ara", {}, beklenen_en_az, "2026-12-24")
    assert (m.olcum.tarih.isoformat(), m.olcum.rapor) == ("2026-12-24", "docs/olcum/2026-12-24-kurul-belgeleri.md")
    assert (KOK / m.olcum.rapor).is_file()
    assert m.genel_adaptor is not None and m.genel_adaptor.metin in metin.split("|")


@pytest.mark.parametrize("kimlik", LISTE_KURULLARI)
def test_liste_kurullari_onaysiz_aktif_olamaz(tmp_path, kimlik):
    acik = KaynakManifest.model_validate(_gercek(kimlik))
    assert acik.durum == "aktif"
    assert izin_dosyasi_var_mi(kimlik, IZINLER) and politika_hatalari(acik, IZINLER) == []
    assert _kodlar(politika_hatalari(acik, tmp_path)) == {"kosullar"}  # koşullar `bilinmiyor`: açan yalnız izin belgesidir
    okunmamis = KaynakManifest.model_validate(_ayarla(_gercek(kimlik), "robots", "bilinmiyor"))
    assert _kodlar(politika_hatalari(okunmamis, tmp_path)) == {"robots", "kosullar"}


@pytest.mark.parametrize("kimlik", LISTE_KURULLARI)
def test_liste_kurullari_ham_kopya_izin_belgesine_baglidir(kimlik):
    """Onay ham kopyayı kapsamaz (tasarım §12): belgenin başlığı `ham_saklama: false` yazar, manifestte açılırsa belge kaynağı artık açmaz."""
    alanlar, hata = mf.izin_basligi_oku(IZINLER / f"{kimlik}-2026-12-24.md")
    assert hata is None and alanlar["ham_saklama"] is False
    ham = _ayarla(_ayarla(_gercek(kimlik), "ham_saklama", True), "kisisel_veri", "dusuk")
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), IZINLER)) == {"izin_uyusmazligi", "kosullar"}


# --- İkinci dilim (Tur 17) -------------------------------------------


@pytest.mark.parametrize(
    ("kimlik", "kova", "host", "robots", "kisisel_veri", "beklenen_en_az", "metin", "sinif"),
    [
        ("rtuk", "rtuk", "www.rtuk.gov.tr", "yok_404", "yuksek", 30, "yok", "karar"),
        ("tbb", "tbb", "www.barobirlik.org.tr", "yok_404", "yuksek", 10, "tam", "karar"),  # metin kapalı sözlükten verilir (izin belgesi §6)
        ("hsk", "hsk", "www.hsk.gov.tr", "yok_404", "dusuk", 6, "tam", "karar"),
        ("csgb", "csgb", "www.csgb.gov.tr", "yok_404", "dusuk", 7, "yok", None),
        ("cigm", "adalet_gm", "cigm.adalet.gov.tr", "yok_404", "dusuk", 28, "tam", "genelge"),
        ("higm", "adalet_gm", "higm.adalet.gov.tr", "yok_404", "dusuk", 9, "tam", "genelge"),
        ("arabuluculuk", "adalet_gm", "adb.adalet.gov.tr", "yok_404", "dusuk", 6, "tam", "tarife"),
        ("bilirkisilik", "adalet_gm", "bilirkisilik.adalet.gov.tr", "yok_404", "dusuk", 2, "tam", "genelge"),
        ("yuksekogretim", "yuksekogretim", "www.yok.gov.tr", "izinli", "dusuk", 7, "tam", None),
        ("uyusmazlik", "uyusmazlik", "kararlar.uyusmazlik.gov.tr", "yok_404", "yuksek", 20, None, None),  # metin kapalı sözlükten verilir (izin belgesi §6)
    ],
)
def test_ikinci_dilim_manifest_degerleri(kimlik, kova, host, robots, kisisel_veri, beklenen_en_az, metin, sinif):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum(kimlik), robots, "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kova, 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == [host]
    assert (m.kisisel_veri, m.ham_saklama) == (kisisel_veri, False)
    assert m.islemler == ["ara", "getir"]
    assert [(k.mahkeme_duzeyi, k.alan) for k in m.kapsam] == [("uyusmazlik", "uyusmazlik") if kimlik == UYUSMAZLIK else (None, "idare")]
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi.isoformat()) == ("ara", {}, beklenen_en_az, "2026-12-25")
    assert (m.olcum.tarih.isoformat(), m.olcum.rapor) == ("2026-12-25", "docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md")
    ayar = m.genel_adaptor
    assert (ayar is None, m.metin) == ((True, metin) if kimlik == UYUSMAZLIK else (False, None))  # kendi uyarlayıcısı olan kaynakta anahtar bloğun dışındadır
    assert ayar is None or (ayar.metin, ayar.sinif) == (metin, sinif)


@pytest.mark.parametrize("kimlik", [*IKINCI_DILIM, UYUSMAZLIK])
def test_ikinci_dilim_onaysiz_ve_kanaryasiz_acilamaz(tmp_path, kimlik):
    """İzin belgesi ve elle doğrulanmış kanarya olmadan `durum` satırını değiştirmek kaynağı açmaz."""
    acik = KaynakManifest.model_validate(_ayarla(_gercek(kimlik), "durum", "aktif"))
    assert politika_hatalari(acik, IZINLER) == []
    assert _kodlar(politika_hatalari(acik, tmp_path)) == {"kosullar"}  # koşullar `bilinmiyor`: açan yalnız izin belgesidir
    kanaryasiz = KaynakManifest.model_validate(_ayarla(_ayarla(_gercek(kimlik), "durum", "aktif"), "kanarya.elle_dogrulandi", None))
    assert _kodlar(politika_hatalari(kanaryasiz, IZINLER)) == {"kanarya"}


@pytest.mark.parametrize("kimlik", [*IKINCI_DILIM, UYUSMAZLIK])
def test_ikinci_dilim_ham_kopya_izin_belgesine_baglidir(kimlik):
    """Onay ham kopyayı kapsamaz: manifestte açılırsa belge kaynağı artık açmaz."""
    alanlar, hata = mf.izin_basligi_oku(IZINLER / f"{kimlik}-2026-12-25.md")
    assert hata is None and alanlar["ham_saklama"] is False
    ham = _ayarla(_ayarla(_ayarla(_gercek(kimlik), "durum", "aktif"), "ham_saklama", True), "kisisel_veri", "dusuk")
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), IZINLER)) == {"izin_uyusmazligi", "kosullar"}


# --- Resmî veri (Tur 18) -------------------------------------------------------------


@pytest.mark.parametrize(
    ("kimlik", "kova", "host", "robots", "beklenen_en_az", "tur", "metin"),
    [
        ("ab_baskanligi", "ab_baskanligi", "www.ab.gov.tr", "izinli", 100, "uluslararasi_belge", "tam"),
        ("disisleri_arsiv", "dagm", "dagm.mfa.gov.tr", "izinli", 15, "uluslararasi_belge", "yok"),
        ("cte_istatistik", "adalet_gm", "cte.adalet.gov.tr", "yok_404", 5, "istatistik", "yok"),
        ("adana_bam", "adalet_gm", "adanabam.adalet.gov.tr", "izinli", 6, "istatistik", "yok"),
        ("ankara_bam", "adalet_gm", "ankarabam.adalet.gov.tr", "izinli", 9, "istatistik", "yok"),
        ("ankara_bim", "adalet_gm", "ankarabim.adalet.gov.tr", "izinli", 6, "istatistik", "yok"),
        ("erzurum_bam", "adalet_gm", "erzurumbam.adalet.gov.tr", "izinli", 3, "istatistik", "yok"),
        ("ankara_meclis", "ankara_meclis", "www.ankara.bel.tr", "izinli", 18, "meclis_karari", "yok"),
    ],
)
def test_veri_listeleri_manifest_degerleri(kimlik, kova, host, robots, beklenen_en_az, tur, metin):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum(kimlik), robots, "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kova, 1, 5.0, 1, None, 120)
    belge_hostlari = {"ankara_bam": ["rayp.adalet.gov.tr"], "ankara_bim": ["rayp.adalet.gov.tr"], "erzurum_bam": ["rayp.adalet.gov.tr"], "ankara_meclis": ["s.ankara.bel.tr"]}.get(kimlik, [])
    assert m.izinli_hostlar == [host, *belge_hostlari]
    assert all(h.endswith(mf.IZINLI_HOST_SONEKI) or h in mf.EK_IZINLI_HOSTLAR for h in m.izinli_hostlar)
    assert m.kisisel_veri == ("yuksek" if kimlik == "ankara_meclis" else "dusuk")  # yer adı veren kararın özetinde kişi adı geçer
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"]
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, beklenen_en_az, date(2026, 12, 25))
    assert (m.olcum.tarih, m.olcum.rapor) == (date(2026, 12, 25), UCUNCU_DILIM_RAPORU)
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu, m.veri.atif, m.veri.sozlesmeler) == (tur, "istege_bagli", None, None)
    assert m.genel_adaptor is not None and (m.genel_adaptor.tip, m.genel_adaptor.belge_turu, m.genel_adaptor.metin) == ("resmi_veri", None, metin)


def test_tufe_manifest_degerleri():
    """TÜFE tablosu (Tur 43): TCMB'nin sayfası, TCMB kovası; atıf TÜİK'edir, kanarya bütün tabloyu görür."""
    ham = _gercek("tufe")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "tufe.yaml")
    assert politika_hatalari(m, IZINLER) == [] and mf._rapor_hatalari(KOK, m) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar, m.kisisel_veri) == ("canli", "html", "worker", _durum("tufe"), "izinli", "kisitli", "dusuk")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.devre_kesici_sn) == ("tcmb", 1, 5.0, 1, 120)
    assert m.izinli_hostlar == ["www.tcmb.gov.tr"] and m.ham_saklama is False and m.islemler == ["ara"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, 200, date(2026, 12, 29))
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu, m.veri.atif) == ("istatistik", "istege_bagli", "Kaynak: TÜİK, Tüketici Fiyat Endeksi (TCMB tablosundan)")
    for kimlik, uyar in {"2026-11": True, "2005-01": True, "2026-13": False, "2026-1": False, "11-2026": False}.items():
        assert (re.fullmatch(m.veri.kimlik, f"tufe:{kimlik}") is not None) is uyar, kimlik


def test_cellar_manifest_degerleri():
    """AB Yayın Ofisi: `.gov.tr` dışında, tam adıyla izinli; metin vermez, listesi yoktur, atıf ister."""
    ham = _gercek("cellar")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "cellar.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "api", "worker", _durum("cellar"), "izinli", "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == ("cellar", 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == ["publications.europa.eu"]
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {"kimlik": "cellar:32016R0679"}, 1, date(2026, 12, 25))
    assert (m.olcum.tarih, m.olcum.rapor) == (date(2026, 12, 25), "docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md")
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu, m.veri.atif, m.veri.sozlesmeler) == ("uluslararasi_belge", "zorunlu", "Kaynak: AB Yayın Ofisi, CC BY 4.0 (lisans metni okunmadı)", None)
    for kimlik, uyar in {"62018CJ0311": True, "21964A1229(01)": True, "32016R0679R(02)": False, "32016R0679\n": False, "12016E/TXT": True, "12016M/TXT": True, "32016E/TXT": False, '32016R0679"': False}.items():
        assert (re.fullmatch(m.veri.kimlik, f"cellar:{kimlik}") is not None) is uyar, kimlik


def test_hcch_manifest_degerleri():
    """Lahey taraf tabloları: ticari kullanım yasak (`kisitli`), kaynak anılır, 10 saniyede bir istek; okunan sözleşmeler manifesttedir."""
    ham = _gercek("hcch")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "hcch.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum("hcch"), "izinli", "kisitli")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == ("hcch", 1, 10.0, 1, None, 120)
    assert m.izinli_hostlar == ["www.hcch.net"]
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {"kimlik": "hcch:24"}, 1, date(2026, 12, 25))
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu) == ("uluslararasi_belge", "istege_bagli")
    assert m.veri.atif == "Kaynak: HCCH (Lahey Devletler Özel Hukuku Konferansı), www.hcch.net; ticari amaçla çoğaltılamaz"
    assert {s.cid: (s.no, str(s.tarih)) for s in m.veri.sozlesmeler} == {
        41: (12, "1961-10-05"),
        17: (14, "1965-11-15"),
        82: (20, "1970-03-18"),
        24: (28, "1980-10-25"),
        69: (33, "1993-05-29"),
        70: (34, "1996-10-19"),
        98: (37, "2005-06-30"),
        131: (38, "2007-11-23"),
        137: (41, "2019-07-02"),
    }
    for s in m.veri.sozlesmeler:
        assert re.fullmatch(m.veri.kimlik, f"hcch:{s.cid}") and f"({s.cid})" in m.payda_notu, s.cid
    for kimlik in ("hcch:0", "hcch:024", "hcch:1000", "hcch:24\n", "hcch:24&x=1"):
        assert re.fullmatch(m.veri.kimlik, kimlik) is None, kimlik


def test_clout_manifest_degerleri():
    """UNCITRAL'ın karar listesi: kullanım koşulu kısıtlı, sayfa kişi adı taşır, özetlerin sitesine istek gitmez."""
    ham = _gercek("clout")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "clout.yaml")
    assert politika_hatalari(m, IZINLER) == [] and mf._rapor_hatalari(KOK, m) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar, m.kisisel_veri) == ("canli", "html", "worker", "aktif", "izinli", "kisitli", "yuksek")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == ("clout", 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == ["uncitral.un.org"]
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, 20, date(2026, 12, 25))
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu, m.veri.sozlesmeler) == ("uluslararasi_belge", "istege_bagli", None)
    assert m.veri.atif == "Kaynak: UNCITRAL CLOUT, uncitral.un.org; ticari amaçla kullanılamaz, yeniden dağıtılamaz"
    for kimlik, uyar in {"1": True, "2355": True, "0": False, "012": False, "1128\n": False, "12a": False, "123456": False}.items():
        assert (re.fullmatch(m.veri.kimlik, f"clout:{kimlik}") is not None) is uyar, kimlik


def test_clout_izni_yaniti_ve_sorulmayan_kosulu_yazar(tmp_path):
    """Belge soruyu ve kararı, soruda yer almayan BM koşulunu da açıkça yazar; yeniden yanıt bekler hâle gelirse kaynak kapanır."""
    m = manifest_yukle(GERCEK / "clout.yaml")
    belge = (IZINLER / "clout-2026-12-25.md").read_text(encoding="utf-8")
    for soz in ("yalnız ticari olmayan kullanıma izin veriyor", "without any right to resell or redistribute them or to compile or create derivative works therefrom", "Hukukçu onayı yoktur", "Ürün olarak sunulmadan önce"):
        assert soz in belge, soz
    for eski, yeni in (("karar: onaylandi", "karar: bekliyor"), ("Kararı (25 Aralık 2026): açılsın.", "<YANIT-CLOUT>")):
        assert belge.count(eski) == 1, eski
        (tmp_path / "clout-2026-12-25.md").write_text(belge.replace(eski, yeni), encoding="utf-8")
        assert _kodlar(politika_hatalari(m, tmp_path)) == {"izin_yanit_bekliyor"}, eski


def test_tbmm_manifest_degerleri():
    """TBMM Kütüphanesi'nin açık arşivi: yalnız künye, sorgu zorunlu; robots.txt yolu 200 ile uygulama sayfası verdiğinden `bilinmiyor`."""
    ham = _gercek("tbmm")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "tbmm.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "api", "worker", "aktif", "bilinmiyor", "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == ("tbmm", 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == ["acikerisim.tbmm.gov.tr"]
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {"metin": "anayasa"}, 10, date(2026, 12, 25))
    assert mf._rapor_hatalari(KOK, m) == []
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu, m.veri.atif, m.veri.sozlesmeler) == ("yayin", "zorunlu", None, None)
    for kimlik, uyar in {"11543/4329": True, "11543/1": True, "11543/0": False, "11544/1": False, "11543/4329\n": False, "11543/4329/1": False, "4329": False}.items():
        assert (re.fullmatch(m.veri.kimlik, f"tbmm:{kimlik}") is not None) is uyar, kimlik


def test_untc_manifest_degerleri():
    """BM sözleşmelerinin taraf durumu: ticari kullanım, yeniden dağıtım ve derleme yasak (`kisitli`); numaralar ve adlar kaydedilen bölüm listesindendir."""
    ham = _gercek("untc")
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / "untc.yaml")
    assert politika_hatalari(m, IZINLER) == [] and mf._rapor_hatalari(KOK, m) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", "aktif", "izinli", "kisitli")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == ("untc", 1, 10.0, 1, None, 120)
    assert m.izinli_hostlar == ["treaties.un.org"]
    assert m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {"kimlik": "untc:IV-4"}, 1, date(2026, 12, 25))
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu) == ("uluslararasi_belge", "istege_bagli")
    assert m.veri.atif == "Kaynak: Birleşmiş Milletler Antlaşmalar Koleksiyonu, treaties.un.org; ticari amaçla kullanılamaz, yeniden dağıtılamaz"
    assert {s.cid: str(s.tarih) for s in m.veri.sozlesmeler} == {
        "IV-2": "1966-03-07",
        "IV-3": "1966-12-16",
        "IV-3-a": "2008-12-10",
        "IV-4": "1966-12-16",
        "IV-5": "1966-12-16",
        "IV-8": "1979-12-18",
        "IV-8-b": "1999-10-06",
        "IV-9": "1984-12-10",
        "IV-9-b": "2002-12-18",
        "IV-11": "1989-11-20",
        "IV-11-b": "2000-05-25",
        "IV-11-c": "2000-05-25",
        "IV-11-d": "2011-12-19",
        "IV-12": "1989-12-15",
        "IV-15": "2006-12-13",
        "IV-15-a": "2006-12-13",
    }
    for s in m.veri.sozlesmeler:
        assert re.fullmatch(m.veri.kimlik, f"untc:{s.cid}") and s.no == int(s.cid.split("-")[1]) and s.resmi_ad, s.cid
        assert ("Protocol" in s.resmi_ad) is ("Protokol" in s.ad), s.cid
        assert "-" in s.cid[3:] or "Protokol" in s.ad or f"({s.cid})" in m.payda_notu, s.cid
    assert len({s.resmi_ad for s in m.veri.sozlesmeler}) == 16  # aynı günün iki protokolü sayfanın adından ayrılır
    for kimlik, uyar in {"IV-4:Germany": True, "IV-4:Côte d'Ivoire": True, "IV-4:Iran (Islamic Republic of)": True, "IV-4:": False, "IV-4:<b>": False, "IV-04": False, "IV-4\n": False, "XXVI-4": False, "IV-4&x=1": False}.items():
        assert (re.fullmatch(m.veri.kimlik, f"untc:{kimlik}") is not None) is uyar, kimlik


@pytest.mark.parametrize("kimlik", [*VERI_LISTELERI, *ACIK_VERI, "tbmm"])
def test_resmi_veri_kaynagi_kanaryasiz_ve_olcumsuz_acilamaz(kimlik):
    """İzin belgesi kanaryanın ve ölçümün yerini tutmaz: ikisi boşsa `durum` satırı kaynağı açmaz."""
    ham = _ayarla(_ayarla(_gercek(kimlik), "durum", "aktif"), "kanarya.elle_dogrulandi", None)
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), IZINLER)) == {"kanarya"}
    ham = _ayarla(ham, "olcum", {"tarih": None, "rapor": None})
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), IZINLER)) == {"kanarya", "olcum"}


@pytest.mark.parametrize("kimlik", VERI_LISTELERI)
def test_resmi_veri_listesi_onaysiz_acilamaz(tmp_path, kimlik):
    """Koşullar `bilinmiyor`: açan yalnız izin belgesidir."""
    acik = KaynakManifest.model_validate(_ayarla(_gercek(kimlik), "durum", "aktif"))
    assert politika_hatalari(acik, IZINLER) == [] and mf._rapor_hatalari(KOK, acik) == []
    assert _kodlar(politika_hatalari(acik, tmp_path)) == {"kosullar"}


def test_cellar_aciktir():
    """Uyarlayıcının kendi sorguları kaynaktan yanıt aldı ve yanıtlar uyarlayıcıdan geçti (25 Aralık 2026)."""
    m = manifest_yukle(GERCEK / "cellar.yaml")
    assert m.durum == "aktif" and politika_hatalari(m, IZINLER) == [] and mf._rapor_hatalari(KOK, m) == []


def test_hcch_kullanicinin_yanitiyla_aciktir(tmp_path):
    """Site ticari kullanımı yasaklıyor: kaynak, bu koşulu yazan soruya verilen yanıtla açıktır. Belge yeniden yanıt bekler hâle gelirse (başlık ya da yer tutucu) kapanır."""
    m = manifest_yukle(GERCEK / "hcch.yaml")
    assert politika_hatalari(m, IZINLER) == [] and mf._rapor_hatalari(KOK, m) == []
    belge = (IZINLER / "hcch-2026-12-25.md").read_text(encoding="utf-8")
    assert "yalnız ticari olmayan kullanıma izin veriyor" in belge
    for eski, yeni in (("karar: onaylandi", "karar: bekliyor"), ("Kararı (25 Aralık 2026): açılsın.", "<YANIT-HCCH-TICARI-KOSUL>")):
        assert belge.count(eski) == 1, eski
        (tmp_path / "hcch-2026-12-25.md").write_text(belge.replace(eski, yeni), encoding="utf-8")
        assert _kodlar(politika_hatalari(m, tmp_path)) == {"izin_yanit_bekliyor"}, eski


def test_untc_izin_belgesi_sorulmayan_kosulu_yazar():
    """Soruda yalnız ticari kullanım vardı; BM'nin yeniden dağıtma ve derleme yasağı belgede açıkça yazar."""
    belge = (IZINLER / "untc-2026-12-25.md").read_text(encoding="utf-8")
    for soz in ("yalnız ticari olmayan kullanıma izin veriyor", "Kararı (25 Aralık 2026): açılsın.", "without any right to resell or redistribute them or to compile or create derivative works therefrom", "Soruda yer almayan koşul", "Hukukçu onayı yoktur"):
        assert soz in belge, soz


@pytest.mark.parametrize(("kimlik", "host", "beklenen_en_az"), [("izmir_acik_veri", "acikveri.bizizmir.com", 20)])
def test_acik_veri_manifest_degerleri(kimlik, host, beklenen_en_az):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert politika_hatalari(m, IZINLER) == []
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum(kimlik), "izinli", "izinli")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kimlik, 1, 10.0, 1, None, 120)  # robots.txt: Crawl-Delay 10
    assert m.izinli_hostlar == [host] and m.ham_saklama is False and m.islemler == ["ara", "getir"] and m.genel_adaptor is None
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, beklenen_en_az, date(2026, 12, 25))
    assert (m.olcum.tarih, m.olcum.rapor) == (date(2026, 12, 25), UCUNCU_DILIM_RAPORU) and mf._rapor_hatalari(KOK, m) == []
    assert m.veri is not None and (m.veri.tur, m.veri.sorgu) == ("acik_veri", "istege_bagli")
    assert m.veri.atif is not None and m.veri.atif.startswith("Kaynak: ") and "Açık Veri Portalı, CC BY 4.0" in m.veri.atif  # lisans atıf ister


def test_izin_belgeleri_kaynagin_bugunku_durumunu_yazar():
    """Belgenin «Durum» satırı manifestle çelişmesin: kaynak açılırken ya da kapatılırken belge de güncellenir."""
    for kimlik in (*LISTE_KURULLARI, *IKINCI_DILIM, UYUSMAZLIK, *IKI_B, *VERI_KAYNAKLARI, *ACIK_VERI):
        [(_, yol)] = mf._izin_belgeleri(kimlik, IZINLER)
        metin = yol.read_text(encoding="utf-8")
        durum = manifest_yukle(GERCEK / f"{kimlik}.yaml").durum
        assert re.search(r"^\*\*Durum: `(\w+)`", metin, re.MULTILINE)[1] == durum, kimlik
        assert re.search(rf"^- `sources/{kimlik}\.yaml`: `durum: (\w+)`", metin, re.MULTILINE)[1] == durum, kimlik


def test_izin_belgeleri_metnin_kapali_oldugunu_yazar():
    """Metni kapalı kaynağın belgesi bunu «Durum» satırında ve «Uygulama» satırında söyler; açılırsa iki söz de gider."""
    for kimlik in ("tbb", UYUSMAZLIK):
        [(_, yol)] = mf._izin_belgeleri(kimlik, IZINLER)
        metin = yol.read_text(encoding="utf-8")
        m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
        kapali = "yok" in (m.metin, m.genel_adaptor and m.genel_adaptor.metin)
        assert ("**Kararın metni verilmez** (`metin: yok`)" in re.search(r"^\*\*Durum: .*$", metin, re.MULTILINE)[0]) is kapali, kimlik
        assert ("`metin: yok` (§6)" in re.search(rf"^- `sources/{kimlik}\.yaml`: .*$", metin, re.MULTILINE)[0]) is kapali, kimlik


# --- 2(b) kurumları (Tur 18) -------------------------------------------


@pytest.mark.parametrize(
    ("kimlik", "kova", "host", "kisisel_veri", "beklenen_en_az", "metin", "sinif"),
    [
        ("tihek", "tihek", "www.tihek.gov.tr", "yuksek", 10, "tam", "karar"),  # metin kapalı sözlükten verilir (izin belgesi §6)
        ("kgk", "kgk", "www.kgk.gov.tr", "dusuk", 1, "tam", "duyuru"),  # sayfa yılbaşında yeniden başlar
        ("bedk", "adalet_gm", "bedk.adalet.gov.tr", "yuksek", 1, "yok", None),
    ],
)
def test_iki_b_manifest_degerleri(kimlik, kova, host, kisisel_veri, beklenen_en_az, metin, sinif):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum(kimlik), "yok_404", "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kova, 1, 5.0, 1, None, 120)
    assert m.izinli_hostlar == [host]
    assert (m.kisisel_veri, m.ham_saklama) == (kisisel_veri, False)
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, beklenen_en_az, date(2026, 12, 25))
    assert (m.olcum.tarih, m.olcum.rapor) == (date(2026, 12, 25), UCUNCU_DILIM_RAPORU) and mf._rapor_hatalari(KOK, m) == []
    assert m.genel_adaptor is not None and (m.genel_adaptor.metin, m.genel_adaptor.sinif) == (metin, sinif)
    assert politika_hatalari(m, IZINLER) == []


@pytest.mark.parametrize("kimlik", IKI_B)
def test_iki_b_acilmasi_izin_belgesi_kanarya_ve_olcum_ister(tmp_path, kimlik):
    """İzin belgesi kanaryanın ve ölçümün yerini tutmaz; onay ham kopyayı kapsamaz."""
    acik = _ayarla(_ayarla(_ayarla(_gercek(kimlik), "durum", "aktif"), "kanarya.elle_dogrulandi", None), "olcum", {"tarih": None, "rapor": None})
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(acik), IZINLER)) == {"kanarya", "olcum"}
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(acik), tmp_path)) == {"kosullar", "kanarya", "olcum"}
    hamli = _ayarla(_ayarla(acik, "ham_saklama", True), "kisisel_veri", "dusuk")
    assert "izin_uyusmazligi" in _kodlar(politika_hatalari(KaynakManifest.model_validate(hamli), IZINLER))


# --- Valilikler (Tur 18) -------------------------------------------


@pytest.mark.parametrize(
    ("kimlik", "host", "beklenen_en_az"),
    [("sanliurfavalilik", "www.sanliurfa.gov.tr", 9), ("mersinvalilik", "www.mersin.gov.tr", 21), ("giresunvalilik", "www.giresun.gov.tr", 10)],
)
def test_valilik_manifest_degerleri(kimlik, host, beklenen_en_az):
    ham = _gercek(kimlik)
    assert _sema_kabul(ham), list(_dogrulayici().iter_errors(ham))[:3]
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", _durum(kimlik), "kisitli", "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kimlik, 1, 5.0, 1, None, 120)  # her valilik ayrı site, ayrı kova
    assert m.izinli_hostlar == [host]
    assert (m.kisisel_veri, m.ham_saklama) == ("dusuk", False)
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az, m.kanarya.elle_dogrulandi) == ("ara", {}, beklenen_en_az, date(2026, 12, 25))
    assert (m.olcum.tarih, m.olcum.rapor) == (date(2026, 12, 25), UCUNCU_DILIM_RAPORU) and mf._rapor_hatalari(KOK, m) == []
    ayar = m.genel_adaptor
    assert ayar is not None and (ayar.sinif, ayar.tanim) == ("genel_emir", "valilik genel emirleri")
    # Metin yalnız alt sayfası serbest olan valilikte verilir ve yalnız emrin kutusundan alınır: menüde vali yardımcılarının adı yazar.
    belge = None if ayar.belge is None else (ayar.belge.bas, ayar.belge.son)
    assert (ayar.metin, belge) == (("tam", ('<div class="icerik"', "</div>")) if kimlik == "sanliurfavalilik" else ("yok", None))
    assert ayar.satir_sayaci is not None
    assert politika_hatalari(m, IZINLER) == []


@pytest.mark.parametrize("kimlik", VALILIKLER)
def test_valilik_acilmasi_izin_belgesi_kanarya_ve_olcum_ister(tmp_path, kimlik):
    """`robots: kisitli` ve `kosullar: bilinmiyor`: açan yalnız izin belgesidir; belge kanaryanın ve ölçümün yerini tutmaz."""
    ham = _ayarla(_gercek(kimlik), "durum", "aktif")
    assert _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), tmp_path)) == {"robots", "kosullar"}
    bos = KaynakManifest.model_validate(_ayarla(_ayarla(ham, "kanarya.elle_dogrulandi", None), "olcum", {"tarih": None, "rapor": None}))
    assert _kodlar(politika_hatalari(bos, IZINLER)) == {"kanarya", "olcum"}
    alanlar, hata = mf.izin_basligi_oku(IZINLER / f"{kimlik}-2026-12-25.md")
    assert hata is None and alanlar["ham_saklama"] is False


def test_belgesi_yasak_kaynakta_metin_acilamaz():
    """Belgelerin yolu `robots.txt` ile yasak: `metin` hangi durumda olursa olsun yalnız `yok`tur."""
    assert mf.BELGESI_YASAK == {"giresunvalilik", "mersinvalilik"}
    for kimlik in sorted(mf.BELGESI_YASAK):
        for durum in ("olculecek", "aktif"):
            for metin, basliklar in (("tam", []), ("izinli_bolumler", ["Konu"])):
                ham = _ayarla(_ayarla(_ayarla(_gercek(kimlik), "durum", durum), "genel_adaptor.metin", metin), "genel_adaptor.izinli_basliklar", basliklar)
                assert "belge_yasak" in _kodlar(politika_hatalari(KaynakManifest.model_validate(ham), IZINLER)), (kimlik, durum, metin)
    # Alt sayfası serbest olan valiliğin metni açıktır.
    acik = KaynakManifest.model_validate(_gercek("sanliurfavalilik"))
    assert acik.genel_adaptor is not None and acik.genel_adaptor.metin == "tam"
    assert politika_hatalari(acik, IZINLER) == []


@pytest.mark.parametrize("kimlik", VALILIKLER)
def test_valilik_izin_belgesi_durumu_ve_sayfadaki_sozu_yazar(kimlik):
    [(_, yol)] = mf._izin_belgeleri(kimlik, IZINLER)
    metin = yol.read_text(encoding="utf-8")
    durum = manifest_yukle(GERCEK / f"{kimlik}.yaml").durum
    assert re.search(r"^\*\*Durum: `(\w+)`", metin, re.MULTILINE)[1] == durum
    assert re.search(rf"^- `sources/{kimlik}\.yaml`: `durum: (\w+)`", metin, re.MULTILINE)[1] == durum
    assert re.search(r"`ham_saklama: false`, `metin: (\w+)`", metin)[1] == manifest_yukle(GERCEK / f"{kimlik}.yaml").genel_adaptor.metin
    assert '<meta name="copyright"' in metin
    for yasak in ("/kullanicilar", "/ortak_icerik", "/kurumlar", "/Kurumlar", "/Kullanicilar"):
        assert f"\nDisallow: {yasak}\n" in metin, yasak
