"""Süreç güvenliği (düzeltme turu 2, güvenlik geri bildirimi): test/ölçüm kodu KENDİ başlattığı süreçler dışında HİÇBİR sürece dokunmaz.

Neden: önceki ölçüm bekçisi Toolhelp anlık görüntüsünden ebeveyn-PID haritasıyla bir "süreç ağacı" tahmin edip her PID'e `TerminateProcess` çağırıyordu. Windows PID'leri yeniden
kullanır ve kayıtlı ebeveyn PID'i bayat olabilir: ilgisiz süreçler (masaüstü uygulamasının yardımcıları, uygulamanın kendisi) öldürülebiliyordu. Artık sınırlama ve toptan
sonlandırma işletim sisteminin iş nesnesidir (`tests/dogrusal_olcum.py` `SinirliSurec`: Windows Job Object); Linux'ta çağıranın kendi `Popen` nesnesi.

Bu dosya STATİK denetim yapar (kaynağı ayrıştırır, hiçbir süreç başlatmaz/sonlandırmaz): yasak çağrıların geri gelmesini ve yeni bir `kill`/`terminate` noktasının gözden geçirilmeden
eklenmesini engeller.
"""

import ast
import ctypes
import re
import sys
from pathlib import Path

import pytest

KOK = Path(__file__).resolve().parent.parent  # adapters-tr
BU_DOSYA = Path(__file__).resolve()

YASAK_ADLAR = frozenset(
    {
        "TerminateProcess",  # PID/tutamaç ile süreç öldürme (yalnız iş nesnesi: `TerminateJobObject`)
        "OpenProcess",  # PID'den tutamaç açma (PID yeniden kullanımı)
        "CreateToolhelp32Snapshot",  # süreç listesi/ebeveyn haritası ile "ağaç" tahmini
        "Process32First",
        "Process32FirstW",
        "Process32Next",
        "Process32NextW",
        "th32ParentProcessID",
        "th32ProcessID",
        "killpg",
        "send_signal",
        "preexec_fn",  # iş parçacıklı çağıranlarda kilitlenebilir; Linux sınırı `exec` sarmalayıcısıyla konur
        "psutil",
    }
)
YASAK_METIN = re.compile(r"taskkill|TerminateProcess|\bos\.kill\b|\bkillpg\b|OpenProcess|CreateToolhelp32Snapshot", re.IGNORECASE)
KILL_TERMINATE_IZINLI = {
    # (dosya, alıcı ifadesi): alıcı, o dosyada `subprocess.Popen(...)` ile KENDİ başlattığımız bir süreç nesnesidir (PID değil nesne; Python süreç çıkmışsa dokunmaz).
    ("tests/dogrusal_olcum.py", "alt"),
    ("tests/dogrusal_olcum.py", "self.alt"),
    ("tests/test_servis_uvicorn.py", "surec"),
}


def _kaynaklar() -> list[Path]:
    return sorted(p for p in KOK.rglob("*.py") if ".venv" not in p.parts and "__pycache__" not in p.parts and p.resolve() != BU_DOSYA)


def _belge_dizgileri(agac: ast.AST) -> set[int]:
    """Belge dizgilerinin (modül/sınıf/işlev ve öznitelik belgeleri: tek başına duran dizge ifadesi) düğüm kimlikleri: yasak adlar AÇIKLAMADA anılabilir."""
    return {id(d.value) for d in ast.walk(agac) if isinstance(d, ast.Expr) and isinstance(d.value, ast.Constant) and isinstance(d.value.value, str)}


def _bul(kaynak: Path) -> tuple[list[str], list[tuple[str, int]], bool]:
    """`(ihlaller, kill/terminate çağrıları [(alıcı, satır)], dosyada subprocess.Popen çağrısı var mı)`."""
    agac = ast.parse(kaynak.read_text(encoding="utf-8"), filename=str(kaynak))
    belgeler = _belge_dizgileri(agac)
    ihlal: list[str] = []
    cagrilar: list[tuple[str, int]] = []
    popen_var = False
    for dugum in ast.walk(agac):
        adlar: list[str] = []
        if isinstance(dugum, ast.Name):
            adlar.append(dugum.id)
        elif isinstance(dugum, ast.Attribute):
            adlar.append(dugum.attr)
            if dugum.attr == "kill" and isinstance(dugum.value, ast.Name) and dugum.value.id == "os":
                ihlal.append(f"{kaynak.name}:{dugum.lineno}: os.kill")
        elif isinstance(dugum, ast.alias):
            adlar.append(dugum.name.split(".")[0])
            adlar.append(dugum.name.split(".")[-1])
        elif isinstance(dugum, ast.keyword) and dugum.arg:
            adlar.append(dugum.arg)
        elif isinstance(dugum, ast.Constant) and isinstance(dugum.value, str) and id(dugum) not in belgeler and YASAK_METIN.search(dugum.value):
            ihlal.append(f"{kaynak.name}:{dugum.lineno}: yasak ifade içeren dizge {YASAK_METIN.search(dugum.value).group(0)!r}")
        for ad in adlar:
            if ad in YASAK_ADLAR:
                ihlal.append(f"{kaynak.name}:{getattr(dugum, 'lineno', '?')}: {ad}")
        if isinstance(dugum, ast.Call):
            islev = dugum.func
            if isinstance(islev, ast.Attribute) and islev.attr in {"kill", "terminate"} and not (isinstance(islev.value, ast.Name) and islev.value.id == "os"):
                cagrilar.append((ast.unparse(islev.value), dugum.lineno))
            if isinstance(islev, ast.Attribute) and islev.attr == "Popen" and isinstance(islev.value, ast.Name) and islev.value.id == "subprocess":
                popen_var = True
    return ihlal, cagrilar, popen_var


def test_yasak_surec_cagrilari_hicbir_yerde_yok():
    """Kaynakta `TerminateProcess`, `os.kill`, `taskkill`, `OpenProcess`, Toolhelp süreç listesi, `preexec_fn`, `send_signal`, `psutil` YOK (açıklama/belge dizgileri hariç)."""
    ihlaller = [i for k in _kaynaklar() for i in _bul(k)[0]]
    assert not ihlaller, "yasak süreç çağrıları: " + "; ".join(ihlaller)


def test_kill_ve_terminate_yalniz_kendi_popen_nesnemize_yapilir():
    """Her `.kill()`/`.terminate()` çağrısının alıcısı bilinen, gözden geçirilmiş bir `subprocess.Popen` nesnesidir; yenisi eklenirse bu test kırılır ve gözden geçirilir."""
    bilinmeyen = []
    for kaynak in _kaynaklar():
        _, cagrilar, popen_var = _bul(kaynak)
        goreli = kaynak.relative_to(KOK).as_posix()
        for alici, satir in cagrilar:
            if (goreli, alici) not in KILL_TERMINATE_IZINLI or not popen_var:
                bilinmeyen.append(f"{goreli}:{satir}: {alici}.kill/terminate")
    assert not bilinmeyen, "gözden geçirilmemiş kill/terminate: " + "; ".join(bilinmeyen)


def test_izinli_noktalar_gercekten_kullaniliyor():
    """İzin listesi bayatlamasın: listedeki her (dosya, alıcı) çiftinin kaynakta karşılığı var."""
    bulunan = set()
    for kaynak in _kaynaklar():
        goreli = kaynak.relative_to(KOK).as_posix()
        bulunan |= {(goreli, alici) for alici, _ in _bul(kaynak)[1]}
    assert KILL_TERMINATE_IZINLI <= bulunan, KILL_TERMINATE_IZINLI - bulunan


def test_sonlandirma_yalniz_is_nesnesi_ya_da_kendi_popen_nesnesi():
    """`SinirliSurec.sonlandir` Windows'ta `TerminateJobObject`, öbür yerde kendi `Popen.kill()`'idir; sınıfta başka sonlandırma API'si yok."""
    kaynak = (KOK / "tests" / "dogrusal_olcum.py").read_text(encoding="utf-8")
    assert "TerminateJobObject" in kaynak and "JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE" in kaynak and "JOB_OBJECT_LIMIT_JOB_MEMORY" in kaynak
    assert "CREATE_SUSPENDED" in kaynak and "AssignProcessToJobObject" in kaynak and "NtResumeProcess" in kaynak


@pytest.mark.skipif(sys.platform != "win32", reason="Windows Job Object yapı düzeni")
@pytest.mark.skipif(ctypes.sizeof(ctypes.c_void_p) != 8, reason="64 bit yapı düzeni")
def test_windows_is_nesnesi_yapilari_win32_duzenine_uyar():
    """`JOBOBJECT_EXTENDED_LIMIT_INFORMATION` 144 bayt (`JobMemoryLimit` 120, `PeakJobMemoryUsed` 136), temel muhasebe 48 bayt: yanlış yapı düzeni sessizce yanlış sınır koyardı."""
    import dogrusal_olcum

    api = dogrusal_olcum._win_arayuzu()
    assert ctypes.sizeof(api.GenisletilmisSinir) == 144
    assert api.GenisletilmisSinir.JobMemoryLimit.offset == 120
    assert api.GenisletilmisSinir.PeakJobMemoryUsed.offset == 136
    assert ctypes.sizeof(api.TemelMuhasebe) == 48
    assert api.TemelMuhasebe.ActiveProcesses.offset == 40
