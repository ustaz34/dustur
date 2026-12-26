"""Büyükşehir belediyelerinin yönetmelik listeleri (Tur 18): manifest değerleri, `.bel.tr` ana makineleri, izin belgeleri.

Dördü de etkindir (kullanıcı onayı, 25 Aralık 2026). Biri kapatılırsa `DURUM` ve izin belgesinin durum satırları birlikte değişir."""

import copy
import re
from pathlib import Path

import pytest

from hukuk_tr import manifest as mf
from hukuk_tr.manifest import KaynakManifest, manifest_yukle, politika_hatalari, yaml_oku

KOK = Path(__file__).resolve().parents[2]
KAYNAKLAR = KOK / "sources"
IZINLER = KOK / "docs" / "izinler"
DURUM = "aktif"

# kimlik: (ana makineler, robots, beklenen_en_az, sayfadaki hak satırı, metin)
BELEDIYELER = {
    "bursabelediye": (["www.bursa.bel.tr"], "izinli", 45, "Tüm hakkı saklıdır.", "yok"),
    "kayseribelediye": (["kayseri.bel.tr"], "izinli", 75, "Tüm Hakları Saklıdır.", "tam"),
    "gaziantepbelediye": (["www.gaziantep.bel.tr", "dosya.gaziantep.bel.tr"], "izinli", 3, "Tüm Hakları Saklıdır.", "tam"),
    "denizlibelediye": (["www.denizli.bel.tr", "www2.denizli.bel.tr"], "yok_404", 145, "Tüm hakları saklıdır.", "yok"),
}
kaynak_basina = pytest.mark.parametrize("kimlik", BELEDIYELER)


def _ham(kimlik: str, **degisen) -> dict:
    ham = copy.deepcopy(yaml_oku(KAYNAKLAR / f"{kimlik}.yaml"))
    for yol, deger in degisen.items():
        *ust, son = yol.split("__")
        hedef = ham
        for ad in ust:
            hedef = hedef[ad]
        hedef[son] = deger
    return ham


def _kodlar(hatalar: list[str]) -> set[str]:
    return {re.search(r"\[(\w+)\]", h)[1] for h in hatalar}


@kaynak_basina
def test_belediye_manifest_degerleri(kimlik):
    hostlar, robots, beklenen_en_az, _, metin = BELEDIYELER[kimlik]
    m = manifest_yukle(KAYNAKLAR / f"{kimlik}.yaml")
    assert (m.katman, m.erisim, m.egress, m.durum, m.robots, m.kosullar) == ("canli", "html", "worker", DURUM, robots, "bilinmiyor")
    assert (m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli, m.hiz.jeton, m.devre_kesici_sn) == (kimlik, 1, 5.0, 1, None, 120)  # her belediye ayrı site, ayrı kova
    assert m.izinli_hostlar == hostlar
    assert (m.kisisel_veri, m.ham_saklama) == ("dusuk", False)
    assert (m.kanarya.islem, m.kanarya.govde, m.kanarya.beklenen_en_az) == ("ara", {}, beklenen_en_az)
    ayar = m.genel_adaptor
    assert (ayar.metin, ayar.sinif, ayar.tip) == (metin, "yonetmelik", "kurum_belgesi")
    assert ayar.satir_sayaci is not None  # okunamayan satır sessiz düşmesin
    assert "belediyenin sitesindeki hâlidir; değişikliği ve yürürlüğü belediyeden doğrulayın" in ayar.sabit_not
    assert politika_hatalari(m, IZINLER) == []


@kaynak_basina
def test_belediye_ana_makineleri_yalniz_tam_adiyla_gecer(tmp_path, kimlik):
    """`.bel.tr` soneki açılmadı: yalnız onaylanan adresler geçer, belediyenin başka alt alan adı geçmez."""
    for host in BELEDIYELER[kimlik][0]:
        assert host in mf.EK_IZINLI_HOSTLAR
        ek = "www." if not host.startswith("www") else "x."
        for baska in (f"{ek}{host}", f"{host}.example.com", host.replace(".bel.tr", "-bel.tr"), f"baska.{host.split('.', 1)[1]}"):
            # yalnız ana makine kuralı sınansın: etkin kaynak boş izin dizininde `kosullar` hatası da verir
            m = KaynakManifest.model_validate(_ham(kimlik, durum="olculecek", izinli_hostlar=[*BELEDIYELER[kimlik][0], baska], genel_adaptor__belge_ana_makineleri=None))
            assert _kodlar(politika_hatalari(m, tmp_path)) == {"izinli_host"}, baska


@kaynak_basina
def test_belediye_acilmasi_izin_belgesi_kanarya_ve_olcum_ister(tmp_path, kimlik):
    """`durum` satırını değiştirmek yetmez: koşullar `bilinmiyor`, açan yalnız izin belgesidir; belge ölçümün ve elle doğrulanmış kanaryanın yerini tutmaz."""
    acik = KaynakManifest.model_validate(_ham(kimlik, durum="aktif", kanarya__elle_dogrulandi=None, olcum={"tarih": None, "rapor": None}))
    assert _kodlar(politika_hatalari(acik, IZINLER)) == {"kanarya", "olcum"}
    assert _kodlar(politika_hatalari(acik, tmp_path)) == {"kosullar", "kanarya", "olcum"}


@kaynak_basina
def test_belediye_izin_belgesi_onayi_kosulu_ve_durumu_yazar(kimlik):
    [(_, yol)] = mf._izin_belgeleri(kimlik, IZINLER)
    alanlar, hata = mf.izin_basligi_oku(yol)
    assert hata is None and alanlar["ham_saklama"] is False
    belge = yol.read_text(encoding="utf-8")
    assert re.search(r"^\*\*Durum: `(\w+)`", belge, re.MULTILINE)[1] == DURUM
    assert re.search(rf"^- `sources/{kimlik}\.yaml`: `durum: (\w+)`", belge, re.MULTILINE)[1] == DURUM
    assert f"`metin: {BELEDIYELER[kimlik][4]}`" in belge
    duz = " ".join(belge.split())
    for soz in ("Hukukçu onayı yoktur", "Kullanıcının kararı (25 Aralık 2026): açılsın.", "yalnız kullanıcının kendi kullanımı", "ürün olarak sunulmadan önce kurumdan izin istenir", BELEDIYELER[kimlik][3]):
        assert soz in duz, soz
