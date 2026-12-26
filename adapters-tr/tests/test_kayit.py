"""Adaptör kayıt defteri testleri (Task 4): `hukuk_tr/kayit.py`."""

import importlib
import importlib.metadata
import sys
from pathlib import Path

import pytest

from hukuk_tr import http as http_modulu
from hukuk_tr import kayit
from hukuk_tr.http import KaynakIstemcisi, YapilandirmaHatasi
from hukuk_tr.zarf import AramaSonucu

MANIFESTLER = Path(__file__).parent / "manifestler"


class SahteAdaptor:
    def __init__(self, kimlik: str = "sahte") -> None:
        self.kimlik = kimlik
        self.islemler = {"ara": self._ara}

    async def _ara(self, istemci, **govde):
        return AramaSonucu(ogeler=[], toplam=0)

    async def kanarya(self, istemci, govde: dict) -> AramaSonucu:
        return AramaSonucu(ogeler=[], toplam=0)


@pytest.fixture(autouse=True)
def temiz_kayit(monkeypatch):
    """Her test boş bir kayıt defteri ve istemci önbelleğiyle başlar (süreç geneli durum sızmaz)."""
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    monkeypatch.setattr(kayit, "_ISTEMCILER", {})
    monkeypatch.setattr(http_modulu, "KOVALAR", http_modulu.KovaKayitDefteri())


@pytest.fixture(autouse=True)
def kurulu_adaptor_girisleri_gizli(monkeypatch):
    """Kurulu `hukuk-tr` dağıtımının kendi entry-point'leri (5 gerçek adaptör) bu testlerin taramasına girmez.

    Sahte dağıtımlar yine gerçek `importlib.metadata` taramasıyla bulunur; yalnız paketin kendi girişleri süzülür. Gerçek
    girişlerin varlığı ve yüklenmesi `test_entry_pointler.py`'de denetlenir.
    """
    gercek = importlib.metadata.entry_points

    def suz(**kosullar):
        return [g for g in gercek(**kosullar) if getattr(g.dist, "name", None) != "hukuk-tr"]

    monkeypatch.setattr(importlib.metadata, "entry_points", suz)


# --- kaydet --------------------------------------------------------------------------------------


def test_kaydet_adaptoru_kimligiyle_saklar_ve_tekrari_zararsizdir():
    a = SahteAdaptor()
    kayit.kaydet(a)
    kayit.kaydet(a)  # aynı nesne: idempotent (entry_pointleri_yukle iki kez çağrılabilir)
    assert kayit.ADAPTORLER == {"sahte": a}


def test_kaydet_ayni_kimlik_baska_nesne_reddedilir():
    kayit.kaydet(SahteAdaptor())
    with pytest.raises(ValueError, match="sahte"):
        kayit.kaydet(SahteAdaptor())


@pytest.mark.parametrize(
    "bozuk",
    [
        object(),
        type("KimliksizAdaptor", (), {"islemler": {}, "kanarya": lambda self, i, g: None})(),
        type("IslemsizAdaptor", (), {"kimlik": "x", "kanarya": lambda self, i, g: None})(),
        type("KanaryasizAdaptor", (), {"kimlik": "x", "islemler": {}})(),
        type("BozukKimlik", (), {"kimlik": "Büyük Harf", "islemler": {}, "kanarya": lambda self, i, g: None})(),
        type("BozukIslem", (), {"kimlik": "x", "islemler": {"ara": 5}, "kanarya": lambda self, i, g: None})(),
    ],
)
def test_kaydet_gecersiz_adaptoru_reddeder(bozuk):
    with pytest.raises(ValueError):
        kayit.kaydet(bozuk)
    assert kayit.ADAPTORLER == {}


# --- entry point ---------------------------------------------------------------------------------


def _sahte_dagitim(tmp_path: Path, monkeypatch, girisler: str, moduller: dict[str, str]) -> None:
    """`hukuk_tr.adaptorler` grubuna giriş ekleyen sahte, yüklü bir dağıtım kurar (pip kurulumu gerekmez)."""
    dist = tmp_path / "sahte_dagitim-0.0.1.dist-info"
    dist.mkdir()
    (dist / "METADATA").write_text("Metadata-Version: 2.1\nName: sahte-dagitim\nVersion: 0.0.1\n", encoding="utf-8")
    (dist / "entry_points.txt").write_text(f"[hukuk_tr.adaptorler]\n{girisler}\n", encoding="utf-8")
    for ad, kaynak in moduller.items():
        (tmp_path / f"{ad}.py").write_text(kaynak, encoding="utf-8")
    monkeypatch.syspath_prepend(str(tmp_path))
    importlib.invalidate_caches()
    for ad in moduller:
        monkeypatch.delitem(sys.modules, ad, raising=False)


NESNE_ADAPTOR = '''
class Adaptor:
    kimlik = "ep_nesne"
    islemler = {}
    async def kanarya(self, istemci, govde):
        return None

ADAPTOR = Adaptor()
'''

MODUL_ADAPTOR = '''
kimlik = "ep_modul"
islemler = {}

async def kanarya(istemci, govde):
    return None
'''


def test_entry_point_adaptoru_yuklenir(tmp_path, monkeypatch):
    _sahte_dagitim(
        tmp_path,
        monkeypatch,
        "ep_nesne = sahte_ep_nesne:ADAPTOR\nep_modul = sahte_ep_modul",
        {"sahte_ep_nesne": NESNE_ADAPTOR, "sahte_ep_modul": MODUL_ADAPTOR},
    )
    yuklenen = kayit.entry_pointleri_yukle()
    assert sorted(yuklenen) == ["ep_modul", "ep_nesne"]
    assert set(kayit.ADAPTORLER) == {"ep_nesne", "ep_modul"}
    assert kayit.ADAPTORLER["ep_nesne"] is sys.modules["sahte_ep_nesne"].ADAPTOR
    assert kayit.ADAPTORLER["ep_modul"] is sys.modules["sahte_ep_modul"]  # modül de Adaptor olabilir
    assert kayit.entry_pointleri_yukle() == yuklenen  # ikinci çağrı aynı nesneleri bulur, hata vermez


def test_entry_point_yuklenemezse_giris_adini_tasiyan_hata(tmp_path, monkeypatch):
    _sahte_dagitim(tmp_path, monkeypatch, "kirik_ep = sahte_ep_yok_modul:ADAPTOR", {})
    with pytest.raises(RuntimeError, match="kirik_ep"):
        kayit.entry_pointleri_yukle()


def test_entry_point_adaptor_olmayan_nesne_reddedilir(tmp_path, monkeypatch):
    _sahte_dagitim(tmp_path, monkeypatch, "yanlis_ep = sahte_ep_yanlis:DEGER", {"sahte_ep_yanlis": "DEGER = 5\n"})
    with pytest.raises(RuntimeError, match="yanlis_ep"):
        kayit.entry_pointleri_yukle()
    assert kayit.ADAPTORLER == {}


def test_entry_point_yoksa_bos_liste(monkeypatch):
    monkeypatch.setattr(kayit.importlib.metadata, "entry_points", lambda **kw: [])
    assert kayit.entry_pointleri_yukle() == []


# --- istemci -------------------------------------------------------------------------------------


@pytest.fixture
def ortam(monkeypatch):
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(MANIFESTLER))
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ornek@ornek.test")


def test_istemci_kaynak_basina_surec_boyunca_tek_ornek(ortam):
    a = kayit.istemci("bedesten")
    assert isinstance(a, KaynakIstemcisi)
    assert kayit.istemci("bedesten") is a
    assert kayit.istemci("yargitay") is not a


def test_istemci_manifest_ve_ortak_kova_defterini_kullanir(ortam):
    rg = kayit.istemci("resmi_gazete")
    mv = kayit.istemci("mevzuat_gov")
    assert rg.manifest.kimlik == "resmi_gazete"
    assert rg.manifest.kova == mv.manifest.kova == "cumhurbaskanligi"
    assert rg.kovalar is mv.kovalar is http_modulu.KOVALAR  # aynı kova, aynı süreç geneli defter


def test_istemci_ua_iletisimle_kurulur(ortam):
    ua = kayit.istemci("aym").ua
    assert ua.startswith("loop-hukuk-altyapi/")
    assert ua.endswith(" (+ornek@ornek.test)")


def test_istemci_bilinmeyen_kaynak(ortam):
    with pytest.raises(ValueError, match="yok_boyle_kaynak"):
        kayit.istemci("yok_boyle_kaynak")


def test_istemci_ua_iletisimi_yoksa_yapilandirma_hatasi(monkeypatch):
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(MANIFESTLER))
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    with pytest.raises(YapilandirmaHatasi, match="HUKUK_TR_UA_ILETISIM"):
        kayit.istemci("aym")


async def test_istemcileri_kapat_onbellegi_bosaltir(ortam):
    a = kayit.istemci("aym")
    await kayit.istemcileri_kapat()
    assert kayit._ISTEMCILER == {}
    assert kayit.istemci("aym") is not a
