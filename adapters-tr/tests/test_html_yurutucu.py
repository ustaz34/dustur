"""Sınırlı CPU yürütücüsü ve HTML ayrıştırmanın olay döngüsü dışına alınması (P3 düzeltme turu 1, I1/I2).

Kanıtlanan: (1) CPU işi HER boyutta sınırlı, adlı havuzda çalışır (olay döngüsünde ve varsayılan yürütücüde değil); (2) aynı anda en çok
`is_parcacigi` iş çalışır; (3) çağıranı zaman aşımına uğrayan iş kuyruktaysa HİÇ başlamaz, çalışıyorsa iptal işaretçisini görür; yani
zaman aşımından sonra da eşzamanlı CPU işi sınırdadır; (4) `kapat`/`hepsini_kapat` kuyruğu atar ve çalışan işleri durdurur.
Servis düzeyindeki karşılığı (`zaman_asimi`) `test_servis.py`'dedir.
"""

import asyncio
import threading
import time

import pytest

from hukuk_tr import kodlama, yurutucu
from hukuk_tr.yurutucu import SinirliYurutucu


@pytest.fixture
def havuz():
    y = SinirliYurutucu("test-yurutucu", 2)
    yield y
    y.kapat()


class Olcer:
    """Eşzamanlı çalışan iş sayısını ve başlayan iş sayısını iş parçacığı güvenli sayar."""

    def __init__(self) -> None:
        self._kilit = threading.Lock()
        self.calisan = self.en_cok = self.baslayan = 0

    def gir(self) -> None:
        with self._kilit:
            self.baslayan += 1
            self.calisan += 1
            self.en_cok = max(self.en_cok, self.calisan)

    def cik(self) -> None:
        with self._kilit:
            self.calisan -= 1


# --- SinirliYurutucu ------------------------------------------------------------------------------------


async def test_havuz_tembel_kurulur_adli_is_parcaciginda_calisir_olay_dongusunde_degil(havuz):
    assert havuz._havuz is None  # içe aktarmak/kurmak iş parçacığı başlatmaz
    ad = await havuz.calistir(lambda: threading.current_thread().name)
    assert ad.startswith("test-yurutucu") and ad != threading.current_thread().name


async def test_en_cok_is_parcacigi_kadar_is_ayni_anda_calisir(havuz):
    olcer = Olcer()

    def is_() -> int:
        olcer.gir()
        try:
            time.sleep(0.02)
            return 1
        finally:
            olcer.cik()

    sonuclar = await asyncio.gather(*(havuz.calistir(is_) for _ in range(12)))
    assert sum(sonuclar) == 12 and 1 <= olcer.en_cok <= 2


async def test_kuyruktaki_iptal_edilmis_is_hic_baslamaz():
    y = SinirliYurutucu("test-tek", 1)
    serbest = threading.Event()
    basladi: list[str] = []
    try:
        a = asyncio.create_task(y.calistir(lambda: serbest.wait(30)))
        await asyncio.sleep(0.05)  # A çalışıyor, tek iş parçacığı meşgul
        b = asyncio.create_task(y.calistir(lambda: basladi.append("b")))
        await asyncio.sleep(0.05)  # B kuyrukta
        b.cancel()
        with pytest.raises(asyncio.CancelledError):
            await b
        serbest.set()
        assert await a is True
        await y.calistir(lambda: None)  # kuyruk FIFO: B bu noktadan önce çıkarıldı
        assert basladi == []
    finally:
        serbest.set()
        y.kapat()


async def test_calisan_is_cagiran_iptal_edilince_iptal_isaretcisini_gorur(havuz):
    gordu = threading.Event()

    def is_(*, iptal) -> None:
        while not iptal():
            time.sleep(0.001)
        gordu.set()

    gorev = asyncio.create_task(havuz.calistir_iptalli(is_))
    await asyncio.sleep(0.05)
    assert not gordu.is_set()
    gorev.cancel()
    with pytest.raises(asyncio.CancelledError):
        await gorev
    assert await asyncio.to_thread(gordu.wait, 5)


async def test_zaman_asimindan_sonra_eszamanli_cpu_isi_sinirda_kalir(havuz):
    """I2: 20 çağıran, her biri 0,05 sn sınırıyla, 0,3 sn süren (işbirliği yapmayan) işi ister. Yalnız ilk 2 iş başlar; kuyruktaki 18'inin çağıranı
    zaman aşımına uğrayınca işleri iptal edilir ve havuz boşalınca bile başlamaz. Hiçbir an 2'den fazla iş çalışmaz."""
    olcer = Olcer()

    def is_() -> None:
        olcer.gir()
        try:
            time.sleep(0.3)
        finally:
            olcer.cik()

    sonuclar = await asyncio.gather(*(asyncio.wait_for(havuz.calistir(is_), 0.05) for _ in range(20)), return_exceptions=True)
    assert all(isinstance(s, TimeoutError) for s in sonuclar)
    await asyncio.sleep(0.8)  # çalışan 2 iş biter; kuyruktaki iptal edilmişler çıkarılır
    assert olcer.baslayan == 2 and olcer.en_cok == 2 and olcer.calisan == 0


async def test_kapat_calisani_durdurur_kuyrugu_atar_ve_havuz_yeniden_kurulur():
    y = SinirliYurutucu("test-kapat", 1)
    gordu = threading.Event()
    basladi: list[str] = []

    def uzun(*, iptal) -> None:
        while not iptal():
            time.sleep(0.001)
        gordu.set()

    a = asyncio.create_task(y.calistir_iptalli(uzun))
    await asyncio.sleep(0.05)
    b = asyncio.create_task(y.calistir(lambda: basladi.append("b")))
    await asyncio.sleep(0.05)
    y.kapat()
    assert await asyncio.to_thread(gordu.wait, 5)  # çalışan iş iptal işaretçisini gördü
    assert (await asyncio.gather(a, b, return_exceptions=True))[1].__class__ is asyncio.CancelledError  # kuyruktaki iş atıldı
    assert basladi == []
    assert await y.calistir(lambda: "yeniden") == "yeniden"  # sonraki kullanımda havuz yeniden kurulur
    y.kapat()


async def test_hepsini_kapat_kayitli_butun_yurutuculeri_kapatir():
    bir, iki = SinirliYurutucu("test-bir", 1), SinirliYurutucu("test-iki", 1)
    await bir.calistir(lambda: None)
    await iki.calistir(lambda: None)
    assert bir._havuz is not None and iki._havuz is not None
    yurutucu.hepsini_kapat()
    assert bir._havuz is None and iki._havuz is None


def test_yurutucu_kayitta_zayif_tutulur():
    import gc
    import weakref

    gecici = weakref.ref(SinirliYurutucu("test-gecici", 1))
    gc.collect()
    assert gecici() is None and gecici not in [weakref.ref(y) for y in yurutucu._TUMU]


# --- kodlama: HTML ayrıştırma ------------------------------------------------------------------------


def test_html_yurutucusu_iki_is_parcacigi_ve_adli():
    assert kodlama.HTML_AYRISTIRMA_IS_PARCACIGI == 2
    assert kodlama.HTML_YURUTUCU.is_parcacigi == 2 and kodlama.HTML_YURUTUCU.ad == "html-ayristirma"
    assert kodlama.HTML_YURUTUCU in yurutucu._TUMU  # hizmet kapanışında kapatılır


@pytest.mark.parametrize("html", ["<p>kısa</p>", "<p>" + "kelime " * 10_000 + "</p>"], ids=["kucuk", "buyuk"])
async def test_html_metne_asenkron_her_boyutta_yurutucuda_calisir(html, monkeypatch):
    kim: list[str] = []
    gercek = kodlama._metne

    def gozcu(*a, **k):
        kim.append(threading.current_thread().name)
        return gercek(*a, **k)

    monkeypatch.setattr(kodlama, "_metne", gozcu)
    assert await kodlama.html_metne_asenkron(html) == kodlama.html_metne(html)
    assert len(kim) == 2 and kim[0].startswith("html-ayristirma") and kim[1] == threading.current_thread().name  # 2.: eşzamanlı karşılaştırma


async def test_html_metne_asenkron_cagiran_iptal_edilince_calisan_ayristirma_erken_biter(monkeypatch):
    bitti = threading.Event()
    sonuc: list[BaseException | str] = []
    gercek = kodlama._metne

    def gozcu(html, iptal=None):
        try:
            sonuc.append(gercek(html, iptal))
        except BaseException as e:  # noqa: BLE001 - iptal istisnasını kaydeder
            sonuc.append(e)
        finally:
            bitti.set()

    monkeypatch.setattr(kodlama, "_metne", gozcu)
    belge = "<p>x</p>" * 900_000  # tavanın (8 milyon) altında ama saniyelerce sürer: iptal edilmeseydi iş parçacığı o kadar meşgul kalırdı
    gorev = asyncio.create_task(kodlama.html_metne_asenkron(belge))
    await asyncio.sleep(0.2)
    gorev.cancel()
    bas = time.perf_counter()
    with pytest.raises(asyncio.CancelledError):
        await gorev
    assert await asyncio.to_thread(bitti.wait, 5)
    assert time.perf_counter() - bas < 2.0
    assert len(sonuc) == 1 and isinstance(sonuc[0], kodlama._Iptal)


async def test_zaman_asimina_ugrayan_cok_sayida_cagrida_ayristirma_sayisi_sinirda_kalir(monkeypatch):
    olcer = Olcer()
    gercek = kodlama._metne
    birak = threading.Event()  # son çağıran da vazgeçene dek iki iş parçacığı dolu kalır: kaç işin başladığı makinenin hızına bağlı olmasın

    def gozcu(html, iptal=None):
        olcer.gir()
        try:
            birak.wait(30)
            return gercek(html, iptal)
        finally:
            olcer.cik()

    monkeypatch.setattr(kodlama, "_metne", gozcu)
    belge = "<p>x</p>" * 400_000
    try:
        sonuclar = await asyncio.gather(*(asyncio.wait_for(kodlama.html_metne_asenkron(belge), 0.05) for _ in range(40)), return_exceptions=True)
    finally:
        birak.set()
    assert all(isinstance(s, TimeoutError) for s in sonuclar)
    son = time.perf_counter() + 10
    while olcer.calisan > 0 and time.perf_counter() < son:
        await asyncio.sleep(0.02)
    await asyncio.sleep(0.2)  # vazgeçilmiş iş kuyruktan başlayacaksa şimdi başlar
    assert olcer.en_cok <= kodlama.HTML_AYRISTIRMA_IS_PARCACIGI  # eşzamanlı ayrıştırma hiçbir an sınırı aşmaz
    assert olcer.baslayan == kodlama.HTML_AYRISTIRMA_IS_PARCACIGI and olcer.calisan == 0  # kuyruktaki 38 iş hiç başlamaz; çalışanlar iptali görüp bitti


async def test_buyuk_girdide_olay_dongusu_ilerler():
    """Ayrıştırma iş parçacığındadır: o sürede olay döngüsü başka görevleri çalıştırır (GIL her 5 ms'de devredilir)."""
    belge = "<p>kelime</p>" * 150_000
    tikler = 0
    bitti = False

    async def tik():
        nonlocal tikler
        while not bitti:
            await asyncio.sleep(0)
            tikler += 1

    gorev = asyncio.create_task(tik())
    bas = time.perf_counter()
    metin = await kodlama.html_metne_asenkron(belge)
    sure = time.perf_counter() - bas
    bitti = True
    await gorev
    assert metin.startswith("kelime\nkelime") and sure > 0.05 and tikler > 10
