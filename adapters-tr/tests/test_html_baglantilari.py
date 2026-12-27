"""`kodlama.html_baglantilari` testleri (Task 9): Resmî Gazete fihristinin bağlantı çıkarıcısı.

`html_metne` ile aynı ayrıştırıcıyı ve sınırları paylaşır (doğrusal akış ayrıştırıcısı, `HTML_AZAMI_KARAKTER`, sınırlı yürütücü; bkz.
`test_html_cikarici.py`, `test_html_dogrusal.py`, `test_html_yurutucu.py`). Bağlantı süzme ve adres çözme çağıranındır; burada yalnız `(href, metin)` çıkarımı sınanır.
"""

import threading
import time

import pytest

from hukuk_tr import kodlama
from hukuk_tr.kodlama import html_baglantilari, html_baglantilari_asenkron, html_baglantilari_sinirli, html_baglantilari_sinirli_asenkron
from hukuk_tr.zarf import AdaptorHatasi


def test_href_ve_metin_belge_sirasiyla_cikar():
    html = '<ul><li><a href="a.htm">Bir</a></li><li><a href="b.pdf">İki <b>kalın</b></a></li></ul><p><a href="c.htm"><img src="x.gif"></a></p>'
    assert html_baglantilari(html) == [("a.htm", "Bir"), ("b.pdf", "İki kalın"), ("c.htm", "")]


def test_bosluklar_teke_iner_href_kirpilir():
    assert html_baglantilari('<a href="  x.htm \n"> çok \t\n boşluk\u00a0\u00a0var </a>') == [("x.htm", "çok boşluk var")]


def test_gorunmez_yonerge_karakterleri_baglanti_metnine_girmez():
    html = '<a href="/a">Karar&#xE0049;&#xE007F; <b>met&#x202E;ni</b></a><a href="/b">x &#x2066; y</a><a href="/c">&rlm;&#xE0041;</a><a href="/d">millî i&#x307;ş</a>'
    assert html_baglantilari(html) == [("/a", "Karar metni"), ("/b", "x y"), ("/c", ""), ("/d", "millî i\u0307ş")]


@pytest.mark.parametrize(
    "html",
    ["<a>href yok</a>", "<a href>değersiz</a>", '<a href="">boş</a>', '<a href="   ">boşluk</a>', '<a name="x" id="y">çapa</a>', "", "yalnız metin"],
)
def test_href_olmayan_ya_da_bos_baglantilar_atlanir(html):
    assert html_baglantilari(html) == []


def test_betik_stil_ve_yorum_icindeki_etiketler_baglanti_degildir():
    html = (
        "<script>var a = '<a href=\"gizli.htm\">x</a>';</script><style>a::before{content:'<a href=s.htm>'}</style>"
        '<!-- <a href="yorum.htm">y</a> --><a href="gercek.htm">Gerçek</a>'
    )
    assert html_baglantilari(html) == [("gercek.htm", "Gerçek")]


def test_varliklar_cozulur_buyuk_kucuk_harf_duyarsiz():
    assert html_baglantilari('<A HREF="a.htm?x=1&amp;y=2">A &amp; B &lt;C&gt;</A>') == [("a.htm?x=1&y=2", "A & B <C>")]


def test_bozuk_html_cokmez():
    assert html_baglantilari('<a href="a.htm">kapanmayan <b>etiket') == [("a.htm", "kapanmayan etiket")]
    assert html_baglantilari('<a href="a.htm"><a href="b.htm">iç içe</a></a>') == [("a.htm", ""), ("b.htm", "iç içe")]


def test_etiket_baslatmayan_kucuktur_isareti_duz_metindir():
    assert html_baglantilari('1 < 2 ve <5 <a href="a.htm">x</a>') == [("a.htm", "x")]


def test_asiri_buyuk_html_ayristirma_hatasi(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    with pytest.raises(AdaptorHatasi) as e:
        html_baglantilari("<div>" * 300 + '<a href="a.htm">x</a>')
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


def test_cok_derin_html_hata_degildir():
    assert html_baglantilari("<div>" * 200_000 + '<a href="a.htm">x</a>') == [("a.htm", "x")]


def test_cok_sayida_cipik_kucuktur_dogrusal():
    bas = time.perf_counter()
    assert html_baglantilari("<" * 400_000 + '<a href="a.htm">x</a>') == [("a.htm", "x")]
    assert time.perf_counter() - bas < 5.0


async def test_asenkron_her_boyutta_yurutucuda_calisir_ve_sonuc_ayni():
    kucuk = '<a href="a.htm">x</a>'
    buyuk = "<p>" + "dolgu " * 5_000 + "</p>" + kucuk
    assert await html_baglantilari_asenkron(kucuk) == html_baglantilari(kucuk) == [("a.htm", "x")]
    assert await html_baglantilari_asenkron(buyuk) == html_baglantilari(buyuk) == [("a.htm", "x")]


async def test_asenkron_hata_yutulmaz(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    with pytest.raises(AdaptorHatasi) as e:
        await html_baglantilari_asenkron("<div>" * 300 + '<a href="a.htm">x</a>')
    assert e.value.ayrinti == "html_cok_buyuk"


# --- sınırlı çıkarım (`html_baglantilari_sinirli`): süzgeç ve üst sınır ------------------------------------------------


def _baglantilar(n: int, onek: str = "k") -> str:
    return "".join(f'<a href="{onek}{i}.htm">Bağlantı {i}</a>' for i in range(1, n + 1))


def test_sinirli_sinirsiz_cagri_html_baglantilari_ile_ayni():
    html = '<a href=" a.htm ">Bir</a><a>yok</a><a href="b.htm">İki <b>x</b></a>'
    assert html_baglantilari_sinirli(html) == (html_baglantilari(html), False) == ([("a.htm", "Bir"), ("b.htm", "İki x")], False)


def test_sinirli_kabul_suzgeci_href_uzerinde_ve_yalniz_kabul_edilenin_metni_alinir():
    gorulen: list[str] = []

    def kabul(href: str) -> bool:
        gorulen.append(href)
        return href.endswith(".pdf")

    html = '<a href="a.htm">A</a><a href="b.pdf">B</a><a href=" c.pdf ">C</a><a>href yok</a>'
    sonuc, kesildi = html_baglantilari_sinirli(html, kabul=kabul)
    assert (sonuc, kesildi) == ([("b.pdf", "B"), ("c.pdf", "C")], False)
    assert gorulen == ["a.htm", "b.pdf", "c.pdf"]  # süzgece kırpılmış href gelir; hrefsiz `<a>` süzgece gitmez


@pytest.mark.parametrize(("toplam", "azami", "beklenen_sayi", "kesildi"), [(5, 10, 5, False), (5, 5, 5, False), (6, 5, 5, True), (50, 5, 5, True), (3, 0, 0, True), (0, 0, 0, False)])
def test_sinirli_azami_ve_kesildi_bayragi(toplam, azami, beklenen_sayi, kesildi):
    sonuc, bayrak = html_baglantilari_sinirli(_baglantilar(toplam), azami=azami)
    assert (len(sonuc), bayrak) == (beklenen_sayi, kesildi)
    assert [h for h, _ in sonuc] == [f"k{i}.htm" for i in range(1, beklenen_sayi + 1)]  # ilk `azami` bağlantı, belge sırasıyla


def test_sinirli_tavan_asilinca_gerisine_bakilmaz_suzgec_yeniden_cagrilmaz():
    """Tavan aşıldığı anda döngü biter: kalan bağlantılar süzgece de, metin çıkarımına da gitmez."""
    cagrilar = 0

    def kabul(href: str) -> bool:
        nonlocal cagrilar
        cagrilar += 1
        return True

    sonuc, kesildi = html_baglantilari_sinirli(_baglantilar(1000), kabul=kabul, azami=3)
    assert len(sonuc) == 3 and kesildi and cagrilar == 4  # 3 alınan + tavanı aştığını gösteren 1


def test_sinirli_tavan_yalniz_kabul_edilenleri_sayar():
    html = "".join(f'<a href="x{i}.htm">x</a>' + (f'<a href="y{i}.pdf">y</a>' if i % 10 == 0 else "") for i in range(1, 201))
    sonuc, kesildi = html_baglantilari_sinirli(html, kabul=lambda h: h.endswith(".pdf"), azami=20)
    assert len(sonuc) == 20 and not kesildi  # 20 pdf tam sığar
    sonuc, kesildi = html_baglantilari_sinirli(html, kabul=lambda h: h.endswith(".pdf"), azami=19)
    assert len(sonuc) == 19 and kesildi


def test_sinirli_buyuk_sayfada_liste_tavanla_sinirli_kalir():
    html = _baglantilar(50_000)
    bas = time.perf_counter()
    sonuc, kesildi = html_baglantilari_sinirli(html, azami=2000)
    assert len(sonuc) == 2000 and kesildi and time.perf_counter() - bas < 5.0


def test_sinirli_boyut_siniri_yine_uygulanir(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    with pytest.raises(AdaptorHatasi) as e:
        html_baglantilari_sinirli("<div>" * 300 + '<a href="a.htm">x</a>', azami=5)
    assert e.value.ayrinti == "html_cok_buyuk"


async def test_sinirli_asenkron_yurutucuda_calisir_ve_sonuc_ayni():
    kucuk = _baglantilar(5)
    buyuk = "<p>" + "dolgu " * 5_000 + "</p>" + _baglantilar(5)
    kim: list[str] = []

    def kabul(href: str) -> bool:
        kim.append(threading.current_thread().name)
        return True

    assert await html_baglantilari_sinirli_asenkron(kucuk, kabul=kabul, azami=3) == (html_baglantilari_sinirli(kucuk, azami=3)[0], True)
    sonuc, kesildi = await html_baglantilari_sinirli_asenkron(buyuk, kabul=kabul, azami=3)
    assert len(sonuc) == 3 and kesildi
    # süzgeç ve üst sınır YÜRÜTÜCÜNÜN iş parçacığında uygulanır (olay döngüsünde değil), boyuttan bağımsız
    assert kim and all(ad.startswith("html-ayristirma") for ad in kim) and threading.current_thread().name not in kim
