"""Altın dosya güncellik denetimi (son inceleme 4/5 M-4).

`tools/altin_*.py` üreticileri TS tarafının altın dosyalarını (`gateway/test/kaynak/altin/**`, `gateway/src/uretilen/html-varliklari.json`) Python işlevlerinden
üretir. Üreticiyi çalıştırmayı unutmak ya da Python tarafını değiştirip altını eski bırakmak TS testlerini yanıltırdı: bu testler her üreticiyi geçici bir dizine
yeniden çalıştırır ve çıktıyı depodaki dosyayla bayt bayt karşılaştırır (satır sonu farkı yok sayılır: Windows çalışma kopyası CRLF olabilir).
Depodaki hiçbir dosya yazılmaz; ağ yoktur.
"""

import hashlib
import subprocess
import sys
from pathlib import Path

import pytest

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
ARACLAR = ADAPTORLER / "tools"
sys.path.insert(0, str(ARACLAR))
import altin_kontrol  # noqa: E402

HIZLI = ("altin_html_varliklari", "altin_rg_url", "altin_rg_pdf", "altin_pdf")
HTML_VARLIKLARI = Path("gateway") / "src" / "uretilen" / "html-varliklari.json"
RG_URL = Path("gateway") / "test" / "kaynak" / "altin" / "rg-url.json"


@pytest.mark.parametrize("ad", HIZLI)
def test_altin_dosyalar_guncel(ad):
    assert altin_kontrol.kontrol(ad) == [], f"{ad}: altın dosya eski; yeniden üretin: python adapters-tr/tools/{ad}.py"


def test_altin_html_guncel_alt_surecte():
    """`altin_html` pytest'i kendi içinde çalıştırır (test girdilerini toplar): iç içe pytest.main yerine ayrı süreç."""
    s = subprocess.run(
        [sys.executable, "-X", "utf8", str(ARACLAR / "altin_kontrol.py"), "altin_html"],
        capture_output=True, text=True, encoding="utf-8", timeout=280, cwd=DEPO,
    )
    assert s.returncode == 0, (s.stdout[-1500:] + s.stderr[-1500:])
    assert "güncel" in s.stdout


def test_uretici_listesi_tools_dizinindeki_altin_betikleriyle_ayni():
    """Yeni bir `altin_*.py` eklenirse denetime de eklenmeli (yoksa güncelliği denetlenmeyen bir altın doğar)."""
    betikler = {p.stem for p in ARACLAR.glob("altin_*.py") if p.stem != "altin_kontrol"}
    assert set(altin_kontrol.URETICILER) == betikler


def _ayna(tmp_path: Path, goreli: Path) -> Path:
    """Depodaki bir dosyanın geçici ayna kopyası (altın denetimi `depo=` ile bu aynaya bakar)."""
    hedef = tmp_path / goreli
    hedef.parent.mkdir(parents=True, exist_ok=True)
    hedef.write_bytes((DEPO / goreli).read_bytes())
    return hedef


def test_eski_altin_yakalanir_html_varliklari(tmp_path):
    hedef = _ayna(tmp_path, HTML_VARLIKLARI)
    assert altin_kontrol.kontrol("altin_html_varliklari", depo=tmp_path) == []
    hedef.write_text(hedef.read_text(encoding="utf-8").replace('"amp;"', '"amp;x"', 1), encoding="utf-8")
    assert altin_kontrol.kontrol("altin_html_varliklari", depo=tmp_path) == [HTML_VARLIKLARI.as_posix()]


def test_eski_altin_yakalanir_rg_url(tmp_path):
    hedef = _ayna(tmp_path, RG_URL)
    assert altin_kontrol.kontrol("altin_rg_url", depo=tmp_path) == []
    hedef.write_text(hedef.read_text(encoding="utf-8").replace("https", "httpz", 1), encoding="utf-8")
    assert altin_kontrol.kontrol("altin_rg_url", depo=tmp_path) == [RG_URL.as_posix()]


def test_eksik_altin_dosyasi_yakalanir(tmp_path):
    assert altin_kontrol.kontrol("altin_html_varliklari", depo=tmp_path) == [HTML_VARLIKLARI.as_posix()]


def test_satir_sonu_farki_eskime_sayilmaz(tmp_path):
    hedef = _ayna(tmp_path, HTML_VARLIKLARI)
    hedef.write_bytes(hedef.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))  # çalışma kopyası CRLF
    assert altin_kontrol.kontrol("altin_html_varliklari", depo=tmp_path) == []


def test_bilinmeyen_uretici_hata():
    with pytest.raises(KeyError):
        altin_kontrol.kontrol("altin_yok")


def test_kontrol_depodaki_dosyalari_degistirmez():
    izlenen = [DEPO / HTML_VARLIKLARI, DEPO / RG_URL]
    once = [hashlib.sha256(p.read_bytes()).hexdigest() for p in izlenen]
    altin_kontrol.kontrol("altin_html_varliklari")
    altin_kontrol.kontrol("altin_rg_url")
    assert [hashlib.sha256(p.read_bytes()).hexdigest() for p in izlenen] == once
