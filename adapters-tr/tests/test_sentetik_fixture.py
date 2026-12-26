"""Sentetik Getir (belge) fixture'larının `SENTETIK_AD` işaretçisi sözleşmesi (`tests/sentetik_yardimci.py`).

Her Getir fixture'ı adaptörün OKUMADIĞI bir kişi adı alanında `SENTETIK_AD` taşır ve işaretçi adaptörün `Belge`'ye taşıdığı içerikte (metin, ham
bayt) bulunmaz. İşaretçi fixture'dan silinirse ya da içeriğe karışırsa adapter testlerindeki sızıntı denetimleri hiçbir şey kanıtlamaz; bu dosya
o sessiz bozulmayı yakalar. Gerçek kişi adı hiçbir fixture'a girmez: fixture'larda yalnızca bu yer tutucu ve `SENTETİK ...` metinleri vardır.
"""

import pytest
from sentetik_yardimci import FIXTURELER, GETIR_FIXTURELERI, SENTETIK_AD, fixture_oku, tasinan_icerik


@pytest.mark.parametrize(("klasor", "ad"), GETIR_FIXTURELERI)
def test_getir_fixture_i_okunmayan_alanda_isaretci_tasir(klasor, ad):
    ham = (FIXTURELER / klasor / ad).read_text(encoding="utf-8")
    assert ham.count(SENTETIK_AD) >= 1  # işaretçi var


@pytest.mark.parametrize(("klasor", "ad"), GETIR_FIXTURELERI)
def test_isaretci_adaptorun_tasidigi_icerikte_degildir(klasor, ad):
    nesne = fixture_oku(klasor, ad)
    icerik = tasinan_icerik(klasor, nesne)
    assert icerik and SENTETIK_AD.encode("utf-8") not in icerik  # içerik taşınır: işaretçi orada olsaydı sızıntı denetimi yanlış alarm verirdi


def test_getir_fixture_listesi_klasordeki_belge_fixture_larini_kapsar():
    """Yeni bir Getir fixture'ı eklenip listeye (`GETIR_FIXTURELERI`) yazılmazsa işaretçi denetimi onu atlar: ad kalıplarıyla yakalanır."""
    belge_adlari = {
        (klasor.name, yol.name)
        for klasor in FIXTURELER.iterdir()
        if klasor.is_dir()
        for yol in klasor.glob("sentetik_*.json")
        if yol.name.startswith(("sentetik_belge", "sentetik_karar", "sentetik_detay"))
    }
    assert belge_adlari == set(GETIR_FIXTURELERI)
