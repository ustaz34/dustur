"""Gerçek entry-point kaydı (Task 10): `pyproject.toml` `[project.entry-points."hukuk_tr.adaptorler"]`.

`test_kayit.py` kurulu paketin girişlerini süzer (hermetik kalması için); burada tersi denetlenir: beş gerçek adaptör kayıtlıdır,
yüklenir ve `Adaptor` yapısına uyar.
"""

import importlib.metadata
from pathlib import Path

import pytest

from hukuk_tr import kayit, servis
from hukuk_tr.manifest import tum_manifestler

BEKLENEN = {
    "bedesten": "hukuk_tr.adaptorler.bedesten",
    "yargitay": "hukuk_tr.adaptorler.yargitay",
    "aym": "hukuk_tr.adaptorler.aym",
    "resmi_gazete": "hukuk_tr.adaptorler.resmi_gazete",
    "mevzuat_gov": "hukuk_tr.adaptorler.mevzuat_gov",
}
MANIFESTLER = Path(__file__).parent / "manifestler"


def _gercek_girisler() -> dict[str, str]:
    return {
        g.name: g.value
        for g in importlib.metadata.entry_points(group=kayit.ENTRY_POINT_GRUBU)
        if g.dist is not None and g.dist.name == "hukuk-tr"
    }


def test_bes_gercek_adaptor_entry_pointi_kayitli():
    assert _gercek_girisler() == BEKLENEN


def test_gercek_entry_pointler_yuklenir_ve_adaptor_yapisina_uyar(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    yuklenen = kayit.entry_pointleri_yukle()
    assert sorted(yuklenen) == sorted(BEKLENEN)
    assert set(kayit.ADAPTORLER) == set(BEKLENEN)
    for kimlik, adaptor in kayit.ADAPTORLER.items():
        assert isinstance(adaptor, kayit.Adaptor)
        assert adaptor.kimlik == kimlik
        assert adaptor.islemler and all(callable(f) for f in adaptor.islemler.values())
    assert kayit.entry_pointleri_yukle() == yuklenen  # ikinci yükleme zararsız


def test_her_gercek_adaptorun_manifesti_var_ve_islemleri_adaptorde(monkeypatch):
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(MANIFESTLER))
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    kayit.entry_pointleri_yukle()
    manifestler = tum_manifestler()
    assert set(manifestler) == set(kayit.ADAPTORLER)
    for kimlik, m in manifestler.items():
        ts_yalniz = {ad for kaynak, ad in servis.TS_YALNIZ_ISLEMLER if kaynak == kimlik}  # yalnız TS adaptöründe uygulanan işlemler (TR işçisi emekli)
        assert set(m.islemler) - ts_yalniz <= set(kayit.ADAPTORLER[kimlik].islemler), kimlik


def test_konsol_betigi_hukuk_tr_servis_mainine_gider():
    betikler = {g.name: g.value for g in importlib.metadata.entry_points(group="console_scripts") if g.name == "hukuk-tr"}
    assert betikler == {"hukuk-tr": "hukuk_tr.servis:main"}


@pytest.mark.parametrize("kimlik", sorted(BEKLENEN))
def test_adaptor_modulu_yuklenince_kendini_ayni_nesneyle_kaydeder(kimlik, monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    kayit.entry_pointleri_yukle()
    import importlib

    assert kayit.ADAPTORLER[kimlik] is importlib.import_module(BEKLENEN[kimlik])
