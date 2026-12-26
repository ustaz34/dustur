"""Alt süreç ölçüm betiği (`tests/test_html_dogrusal.py` kullanır): bir HTML şeklini verilen boyutlarda ayrıştırır, süre ve BELLEK ölçer.

Kullanım: `python dogrusal_olcum.py <şekil> <kip> <n1> [<n2> ...]`; `kip`: `metin`, `baglanti` `metin_cift[+<ikinci şekil>]` (iki iş parçacığında EŞZAMANLI `html_metne`: hizmetteki
`HTML_AYRISTIRMA_IS_PARCACIGI` = 2 durumunun toplam belleği; ikinci şekil verilmezse iki iş parçacığı da aynı şekli ayrıştırır) ya da `metin_durak` (`html_metne` bir iş
parçacığında çalışırken başka bir "tikleyici" iş parçacığının uyanmak için beklediği EN UZUN süre: olay döngüsünün GIL yüzünden durduğu süre; `durak_sn` alanı). Çıktı (stdout, tek satır JSON):
`[{"n", "uzunluk", "saniye", "tepe_bayt", "tepe_artis_bayt", "cikti_uzunlugu", "hata", "durak_sn"}, ...]`.

BELLEK ÖLÇÜMÜ İŞLETİM SİSTEMİNDEN ALINIR (düzeltme turu 2, I-B): `tepe_bayt` sürecin ömrü boyunca ulaştığı en yüksek çalışma kümesidir (Windows:
`PeakWorkingSetSize`; Linux: `VmHWM`, yedek `ru_maxrss`). Eski ölçüm, süreç içinde RSS'i örnekleyen bir iş parçacığıydı; stdlib `re` tek bir uzun çağrı boyunca GIL'i
tuttuğundan (tek devasa etiketin düzenli ifade geri-izleme yığını) izleyici o sırada hiç çalışamıyor, yalnız sonradan oluşan küçük listeyi görüyordu:
gerçek tepe (≈ 2,2 GB) ölçülen artışın (≈ 250 MB) 5-10 katıydı. `tepe_artis_bayt`, girdi üretilmeden ÖNCEKİ tepeye göre artıştır (girdi dizgisi ve üretim
geçici belleği dahil: tutucu bir üst sınırdır). `tepe_bayt` süreç boyunca tekdüzedir; boyutlar artan sırada verilirse son boyutun değeri geçerlidir.

Sert bellek sınırı ve toptan sonlandırma ÇAĞIRANINDIR ve İŞLETİM SİSTEMİNİN iş nesnesiyle (Windows: Job Object; `SinirliSurec`) yapılır; hiçbir süreç PID'iyle bulunup
öldürülmez. (Önceki sürüm Toolhelp anlık görüntüsüyle ebeveyn-PID haritasından "süreç ağacı" tahmin edip `TerminateProcess` çağırıyordu: Windows PID'leri yeniden kullanır ve
kayıtlı ebeveyn PID'i bayat olabilir; ilgisiz süreçler, hatta masaüstü uygulamasının kendisi öldürülebiliyordu. Bu kod ve ağaç tahmini TAMAMEN kaldırıldı; `tests/test_surec_guvenligi.py`
yasak çağrıların geri gelmesini engeller.) Hata (`AdaptorHatasi`) beklenen bir sonuçtur (ör. `html_yapi_cok_buyuk`): `hata` alanına yazılır, ölçüm yine döner. Bu betik hiçbir
ağa çıkmaz ve yalnız sentetik girdi üretir.
"""

import ctypes
import functools
import json
import subprocess
import sys
import threading
import time
import types
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

_JOB_OBJECT_LIMIT_JOB_MEMORY = 0x00000200
_JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
_JOB_OBJECT_BASIC_ACCOUNTING_INFORMATION = 1
_JOB_OBJECT_EXTENDED_LIMIT_INFORMATION = 9
_CREATE_SUSPENDED = 0x00000004
LINUX_AS_CARPANI = 2
"""Linux'ta `RLIMIT_AS` (sanal adres alanı) = sert bellek sınırı × bu çarpan: sanal alan çalışma kümesinden büyüktür (kütüphaneler, ayırıcı kütükleri)."""
_LINUX_SINIRLAYICI = "import os, resource, sys; s = int(sys.argv[1]); resource.setrlimit(resource.RLIMIT_AS, (s, s)); os.execvp(sys.argv[2], sys.argv[2:])"
"""Linux'ta alt süreci başlatmadan önce kendi üzerinde `RLIMIT_AS` koyup hedef komutla DEĞİŞTİREN (`exec`) küçük sarmalayıcı: `preexec_fn` iş parçacıklı çağıranlarda (ön ölçüm havuzu)
kilitlenebildiğinden kullanılmaz."""


@functools.cache
def _win_arayuzu() -> types.SimpleNamespace:
    """Windows API bildirimleri (BİR kez, iş parçacığı güvenli): yapı sınıfları ve `argtypes` özel `WinDLL` örneklerine yazılır; çağrı başına yeniden tanımlanırsa eşzamanlı
    iş parçacıkları birbirinin `argtypes`'ını bozar (`ArgumentError`)."""
    from ctypes import wintypes

    class SayacBilgisi(ctypes.Structure):  # PROCESS_MEMORY_COUNTERS
        _fields_ = [
            ("cb", wintypes.DWORD),
            ("PageFaultCount", wintypes.DWORD),
            ("PeakWorkingSetSize", ctypes.c_size_t),
            ("WorkingSetSize", ctypes.c_size_t),
            ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
            ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
            ("PagefileUsage", ctypes.c_size_t),
            ("PeakPagefileUsage", ctypes.c_size_t),
        ]

    class GirisCikisSayaclari(ctypes.Structure):  # IO_COUNTERS
        _fields_ = [(ad, ctypes.c_uint64) for ad in ("ReadOperationCount", "WriteOperationCount", "OtherOperationCount", "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]

    class TemelSinir(ctypes.Structure):  # JOBOBJECT_BASIC_LIMIT_INFORMATION
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_int64),
            ("PerJobUserTimeLimit", ctypes.c_int64),
            ("LimitFlags", wintypes.DWORD),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", wintypes.DWORD),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", wintypes.DWORD),
            ("SchedulingClass", wintypes.DWORD),
        ]

    class GenisletilmisSinir(ctypes.Structure):  # JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        _fields_ = [
            ("BasicLimitInformation", TemelSinir),
            ("IoInfo", GirisCikisSayaclari),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    class TemelMuhasebe(ctypes.Structure):  # JOBOBJECT_BASIC_ACCOUNTING_INFORMATION
        _fields_ = [
            ("TotalUserTime", ctypes.c_int64),
            ("TotalKernelTime", ctypes.c_int64),
            ("ThisPeriodTotalUserTime", ctypes.c_int64),
            ("ThisPeriodTotalKernelTime", ctypes.c_int64),
            ("TotalPageFaultCount", wintypes.DWORD),
            ("TotalProcesses", wintypes.DWORD),
            ("ActiveProcesses", wintypes.DWORD),
            ("TotalTerminatedProcesses", wintypes.DWORD),
        ]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    ntdll = ctypes.WinDLL("ntdll")
    psapi = ctypes.WinDLL("psapi", use_last_error=True)
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel32.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel32.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
    ntdll.NtResumeProcess.argtypes = [wintypes.HANDLE]
    ntdll.NtResumeProcess.restype = ctypes.c_long
    psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(SayacBilgisi), wintypes.DWORD]
    return types.SimpleNamespace(
        SayacBilgisi=SayacBilgisi,
        GenisletilmisSinir=GenisletilmisSinir,
        TemelMuhasebe=TemelMuhasebe,
        kernel32=kernel32,
        ntdll=ntdll,
        psapi=psapi,
    )


if sys.platform == "win32":
    _win_arayuzu()  # içe aktarma anında (tek iş parçacığı): sonraki çağrılar yalnız okur


def tepe_bayt() -> int:
    """Geçerli sürecin (KENDİSİNİN) ömrü boyunca OS'un kaydettiği en yüksek çalışma kümesi (bayt)."""
    if sys.platform == "win32":
        api = _win_arayuzu()
        bilgi = api.SayacBilgisi()
        bilgi.cb = ctypes.sizeof(bilgi)
        api.psapi.GetProcessMemoryInfo(api.kernel32.GetCurrentProcess(), ctypes.byref(bilgi), bilgi.cb)
        return int(bilgi.PeakWorkingSetSize)
    try:
        with open("/proc/self/status", encoding="ascii") as f:
            if (vmhwm := vmhwm_oku(f.read())) is not None:
                return vmhwm
    except OSError:
        pass
    import resource

    return int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss) * 1024  # Linux: KiB (yedek)


def vmhwm_oku(durum_metni: str) -> int | None:
    """`/proc/<pid>/status` metninden `VmHWM` (tepe çalışma kümesi) bayt olarak; yoksa `None`. `ru_maxrss` yerine tercih edilir: `fork`/`vfork` + `exec` ile
    başlatılan alt süreçte `ru_maxrss` EBEVEYNİN exec öncesi tepesini devralabilir; `VmHWM` ise exec ile yeni belleğe sıfırlanır."""
    for satir in durum_metni.splitlines():
        if satir.startswith("VmHWM:"):
            return int(satir.split()[1]) * 1024  # kB
    return None


class SinirliSurec:
    """Çağıranın başlattığı alt süreç + SERT BELLEK SINIRI + TOPTAN SONLANDIRMA; süreçler PID'iyle aranmaz ya da öldürülmez.

    Windows: alt süreç ASKIDA başlatılır (`CREATE_SUSPENDED`), bir **Job Object**'e atanır, sonra sürdürülür. Venv'in `python.exe`'si gerçek yorumlayıcıyı ALT SÜREÇ olarak
    başlatan bir başlatıcıdır (`Popen.pid` başlatıcının PID'i, ≈ 3 MB); alt süreçler iş nesnesini devralır, yani başlatıcı + yorumlayıcı + torunlar birlikte sınırlanır. İş nesnesi
    `JOB_OBJECT_LIMIT_JOB_MEMORY` (işteki bütün süreçlerin TOPLAM taahhüt edilmiş belleği; aşılırsa bellek ayırma başarısız olur: Python'da `MemoryError`) ve
    `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` (iş tutamacı kapanınca, çağıran çökse bile, bütün süreçler ölür) taşır. Sonlandırma YALNIZ `TerminateJobObject`'tir.
    Tepe bellek `PeakJobMemoryUsed` (iş genelinde en yüksek taahhüt; çalışma kümesinden biraz büyüktür).

    Linux: `RLIMIT_AS` ile sınırlayan küçük bir sarmalayıcı (`_LINUX_SINIRLAYICI`) hedef komutla `exec` yapar (venv başlatıcısı yoktur: tek süreç); sonlandırma çağıranın KENDİ `Popen`
    nesnesinin `kill()`'idir (Python bunu süreç çıkmışsa yapmaz: yeniden kullanılmış PID'e sinyal gitmez).

    `komut` ve `popen_args` `subprocess.Popen`'a gider (`creationflags` Windows'ta `CREATE_SUSPENDED` ile birleşir).
    """

    def __init__(self, komut: list[str], *, bellek_siniri_bayt: int, **popen_args) -> None:
        self.bellek_siniri_bayt = int(bellek_siniri_bayt)
        self._is: int | None = None
        if sys.platform == "win32":
            self.alt = self._win_baslat(komut, popen_args)
        else:
            sinir = self.bellek_siniri_bayt * LINUX_AS_CARPANI
            self.alt = subprocess.Popen([sys.executable, "-c", _LINUX_SINIRLAYICI, str(sinir), *komut], **popen_args)

    def _win_baslat(self, komut: list[str], popen_args: dict) -> subprocess.Popen:
        api = _win_arayuzu()
        kernel32 = api.kernel32
        is_tutamaci = kernel32.CreateJobObjectW(None, None)
        if not is_tutamaci:
            raise OSError(ctypes.get_last_error(), "CreateJobObjectW başarısız")
        self._is = is_tutamaci
        sinir = api.GenisletilmisSinir()
        sinir.BasicLimitInformation.LimitFlags = _JOB_OBJECT_LIMIT_JOB_MEMORY | _JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        sinir.JobMemoryLimit = self.bellek_siniri_bayt
        if not kernel32.SetInformationJobObject(is_tutamaci, _JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, ctypes.byref(sinir), ctypes.sizeof(sinir)):
            hata = ctypes.get_last_error()
            self.kapat()
            raise OSError(hata, "SetInformationJobObject başarısız")
        popen_args = dict(popen_args)
        popen_args["creationflags"] = popen_args.get("creationflags", 0) | _CREATE_SUSPENDED
        try:
            alt = subprocess.Popen(komut, **popen_args)
        except BaseException:
            self.kapat()
            raise
        try:
            if not kernel32.AssignProcessToJobObject(is_tutamaci, int(alt._handle)):
                raise OSError(ctypes.get_last_error(), "AssignProcessToJobObject başarısız (süreç, iç içe iş nesnesine izin vermeyen bir işte olabilir)")
            if api.ntdll.NtResumeProcess(int(alt._handle)) != 0:
                raise OSError("NtResumeProcess başarısız")
        except BaseException:
            alt.kill()  # askıdaki, KENDİ `Popen` nesnemiz (tutamaçla: PID aramasız)
            alt.wait()
            self.kapat()
            raise
        return alt

    def poll(self) -> int | None:
        return self.alt.poll()

    @property
    def returncode(self) -> int | None:
        return self.alt.returncode

    def bekle(self, zaman_asimi_sn: float | None = None) -> int:
        return self.alt.wait(zaman_asimi_sn)

    def sonlandir(self) -> None:
        """Windows: `TerminateJobObject` (iş nesnesindeki her şey; başka hiçbir süreç etkilenmez). Linux: kendi `Popen` nesnesi. Çıkmış sürece zararsızdır."""
        if self._is is not None:
            _win_arayuzu().kernel32.TerminateJobObject(self._is, 1)
        else:
            self.alt.kill()

    def tepe_bellek_bayti(self) -> int:
        """İş genelinde en yüksek TAAHHÜT edilmiş bellek (Windows `PeakJobMemoryUsed`); Linux'ta bilinmez (0)."""
        if self._is is None:
            return 0
        api = _win_arayuzu()
        bilgi = api.GenisletilmisSinir()
        if not api.kernel32.QueryInformationJobObject(self._is, _JOB_OBJECT_EXTENDED_LIMIT_INFORMATION, ctypes.byref(bilgi), ctypes.sizeof(bilgi), None):
            return 0
        return int(bilgi.PeakJobMemoryUsed)

    def aktif_surec_sayisi(self) -> int:
        """İş nesnesinde hâlâ çalışan süreç sayısı (Windows); Linux'ta kendi sürecin çalışıp çalışmadığı (0/1)."""
        if self._is is None:
            return 1 if self.alt.poll() is None else 0
        api = _win_arayuzu()
        bilgi = api.TemelMuhasebe()
        if not api.kernel32.QueryInformationJobObject(self._is, _JOB_OBJECT_BASIC_ACCOUNTING_INFORMATION, ctypes.byref(bilgi), ctypes.sizeof(bilgi), None):
            return -1
        return int(bilgi.ActiveProcesses)

    def bosalmasini_bekle(self, zaman_asimi_sn: float = 5.0) -> int:
        """`sonlandir()` sonrası iş nesnesinin boşalmasını bekler (sonlandırma eşzamansızdır); kalan süreç sayısını döndürür (beklenen 0)."""
        bitis = time.monotonic() + zaman_asimi_sn
        while (sayi := self.aktif_surec_sayisi()) != 0 and time.monotonic() < bitis:
            time.sleep(0.02)
        return sayi

    def kapat(self) -> None:
        """İş tutamacını kapatır (`KILL_ON_JOB_CLOSE`: artakalan süreç varsa ölür). Birden çok çağrı zararsızdır."""
        if self._is is not None:
            _win_arayuzu().kernel32.CloseHandle(self._is)
            self._is = None

    def __enter__(self) -> "SinirliSurec":
        return self

    def __exit__(self, *_) -> None:
        self.sonlandir_ve_kapat()

    def sonlandir_ve_kapat(self) -> None:
        self.sonlandir()
        self.bekle()
        self.bosalmasini_bekle()
        self.kapat()


def main() -> int:
    sekil_adi, kip = sys.argv[1], sys.argv[2]
    boyutlar = [int(x) for x in sys.argv[3:]]
    from html_sekilleri import SEKILLER

    from hukuk_tr import kodlama
    from hukuk_tr.zarf import AdaptorHatasi

    kip, _, ikinci_sekil = kip.partition("+")

    def cift(girdi: str) -> str:
        """İki iş parçacığı AYNI anda `html_metne` çalıştırır (ikisi de başlamadan önce bir bariyerde buluşur); ilk hata yeniden fırlatılır.
        İkinci şekil verilmişse ikinci iş parçacığı onu (aynı `n`) ayrıştırır."""
        bariyer = threading.Barrier(2)
        ikinci_girdi = SEKILLER[ikinci_sekil](len(girdi)) if ikinci_sekil else girdi

        def is_(i):
            bariyer.wait()
            return kodlama.html_metne(girdi if i == 0 else ikinci_girdi)

        with ThreadPoolExecutor(2) as havuz:
            isler = [havuz.submit(is_, i) for i in range(2)]
        return [is_sonucu.result() for is_sonucu in isler][0]  # ilk hata yeniden fırlatılır

    durak: dict[str, float] = {}

    def durakli(girdi: str) -> str:
        """`html_metne`yi çalışan iş parçacığında yürütürken tikleyici iş parçacığının (2 ms'de bir uyanır; olay döngüsü benzeri) en uzun gecikmesini ölçer.
        Tikleyici AYRI iş parçacığıdır: ayrıştırma bu iş parçacığının GIL'ini uzun süre tutarsa ana iş parçacığı `Thread.start()` içinde bile beklerdi."""
        bitti = threading.Event()
        bosluklar: list[float] = []

        def saat() -> None:
            son = time.perf_counter()
            while not bitti.is_set():
                time.sleep(0.002)
                simdi = time.perf_counter()
                bosluklar.append(simdi - son)
                son = simdi

        sonuc: dict = {}

        def is_() -> None:
            try:
                sonuc["cikti"] = kodlama.html_metne(girdi)
            except BaseException as e:  # noqa: BLE001 - iş parçacığı sınırı: istisna ana iş parçacığında yeniden fırlatılır
                sonuc["hata"] = e

        tikleyici = threading.Thread(target=saat)
        tikleyici.start()
        time.sleep(0.05)
        calisan = threading.Thread(target=is_)
        calisan.start()
        calisan.join()
        bitti.set()
        tikleyici.join()
        durak["sn"] = max(bosluklar)
        if "hata" in sonuc:
            raise sonuc["hata"]
        return sonuc["cikti"]

    islev = {"metin": kodlama.html_metne, "baglanti": kodlama.html_baglantilari, "metin_cift": cift, "metin_durak": durakli}[kip]
    taban = tepe_bayt()  # yorumlayıcı + içe aktarmalar
    sonuc = []
    for n in boyutlar:
        girdi = SEKILLER[sekil_adi](n)
        hata = None
        cikti = None
        bas = time.perf_counter()
        try:
            cikti = islev(girdi)
        except AdaptorHatasi as e:
            hata = f"{e.sebep}/{e.ayrinti}"
        saniye = time.perf_counter() - bas
        tepe = tepe_bayt()
        sonuc.append(
            {
                "n": n,
                "uzunluk": len(girdi),
                "saniye": saniye,
                "tepe_bayt": tepe,
                "tepe_artis_bayt": max(0, tepe - taban),
                "cikti_uzunlugu": None if cikti is None else len(cikti) if isinstance(cikti, str) else sum(len(h) + len(m) for h, m in cikti),
                "hata": hata,
                "durak_sn": durak.get("sn"),
            }
        )
        del girdi, cikti
    sys.stdout.write(json.dumps(sonuc))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
