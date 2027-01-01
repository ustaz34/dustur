"""`kodlama.html_metne` / `html_baglantilari*` davranış testleri (P3 düzeltme turu 1): doğrusal akış ayrıştırıcısı.

Bu dosya ayrıştırıcının NE yaptığını belirler (lexbor'a ya da başka bir kütüphaneye gerek duymaz); lexbor ile karşılaştırma
`test_html_farksal.py`, doğrusallık/bellek `test_html_dogrusal.py`, yürütücü ve olay döngüsü `test_html_yurutucu.py` içindedir.
Beklenen değerler HTML5 tarayıcı davranışına göredir ve lexbor çıktısıyla bire bir doğrulanmıştır (farklar `test_html_farksal.py`'de
ayrıca ve gerekçesiyle sabitlenmiştir).
"""

import base64
import sys

import pytest
from bedesten_yardimci import MANIFESTLER, Hat, fixture, json_yanit
from html_sekilleri import MESRU_BEKLENEN_METIN, mesru_buyuk_belgeler

from hukuk_tr import kodlama
from hukuk_tr.adaptorler import _bedesten_ortak, bedesten, yargitay
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.kodlama import html_baglantilari, html_metne
from hukuk_tr.zarf import AdaptorHatasi

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")


# --- gövde / atlanan alt ağaçlar --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<html><head><title>T</title></head><body><p>m</p></body></html>", "m"),
        ("<title>t</title>x", "x"),
        ("<script>a()</script><style>b{}</style><nav>gezinti</nav><template><p>şablon</p></template>metin", "metin"),
        ("<nav>x<a href=y>l</a></nav>z", "z"),
        ("<a href=y><nav>x</nav></a>z", "z"),
        ("<noscript>a</noscript>b", "ab"),
        ("<textarea><b>x</b></textarea>y", "<b>x</b>y"),
        ("<xmp><b>x</b></xmp>y", "<b>x</b>y"),
        ("<script/>x</script>y", "y"),  # HTML'de `/>` öğeyi kapatmaz: betik açık kalır
        ("<body>a</body>b</html>c", "abc"),
        ("x<body>y<body>z", "xyz"),
        ("<img alt=x>t", "t"),
        ("", ""),
        ("   ", ""),
        ("yalnız metin", "yalnız metin"),
        ("<p>kapanmamış <b>etiket", "kapanmamış etiket"),
    ],
)
def test_govde_ve_atlanan_alt_agaclar(girdi, beklenen):
    assert html_metne(girdi) == beklenen


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<p>a<!-- gizli -->b</p>", "ab"),
        ("<p>a<?php x ?>b</p>", "ab"),
        ("<p>a<!doctype x>b</p>", "ab"),
        ("<svg><![CDATA[a]]></svg>b", "ab"),  # yabancı içerikte CDATA bölümü metindir
        ("<p>a<![CDATA[x]]>b</p>", "ab"),  # HTML'de sahte yorumdur
        ("<![CDATA[x]]>y", "y"),
        ("<?xml a?>y", "y"),
        ("<p>&copy &copy; &amp &lt &notit; &#146;</p>", "© © & < ¬it; ’"),
        ("a&#0;b", "a\ufffdb"),
        ("<p>a</br>b</p>", "a\nb"),  # `</br>` bir `<br>` sayılır
        ("</p>x", "x"),
    ],
)
def test_yorum_islem_yonergesi_cdata_ve_varliklar(girdi, beklenen):
    assert html_metne(girdi) == beklenen


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<p>Karar&#xE0001;&#xE0049;&#xE007F; metni</p>", "Karar metni"),  # etiket harfleri: ekranda görünmez, metinde okunur
        ("<p>x&#x202E;y&#x202C; &#x2066;z&#x2069;</p>", "xy z"),
        ("<p>a&lrm;b&rlm;c&#x61C;d</p>", "abcd"),
        ("<p>a &#x202E; b</p><p>&#x202E;&#xE0041;</p>c", "a b\nc"),  # atılan karakterden çift boşluk ya da boş satır kalmaz
        ("<p>a&#xE0080;b&#x200D;c</p>", "a\U000e0080b\u200dc"),  # küme dışındaki komşu (U+E0080) ve sıfır genişlikli kalır
        ("<p>hâkim, millî, i&#x307;şçi, a&#x302;, kâ&#xAD;ğıt</p>", "hâkim, millî, i\u0307şçi, a\u0302, kâ\xadğıt"),  # şapka, birleştirici işaret ve yumuşak tire kalır
        ('<p hidden>a</p><p style="display:none">b</p>', "a\nb"),  # gizli bölüm atılmaz: resmî site açılır bölümü böyle yazıyor olabilir
    ],
)
def test_gorunmez_yonerge_karakterleri_metne_girmez(girdi, beklenen):
    assert html_metne(girdi) == beklenen


# --- blok / hücre ayırıcıları, örtük kapanışlar ---------------------------------------------------


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<p>a<p>b", "a\nb"),
        ("<ul><li>a<li>b</ul>", "a\nb"),
        ("<dl><dt>x<dd>y<dt>z</dl>", "x\ny\nz"),
        ("<h1>a<h2>b</h2>c", "a\nb\nc"),
        ("<p>x<div>y</div>z</p>", "x\ny\nz"),
        ("<br>a<br/>b", "a\nb"),
        ("<pre>a\nb</pre>c", "a b\nc"),  # `pre` içinde de boşluklar teke iner (belge notu)
        ("<select><option>a<option>b</select>c", "abc"),
        ("<ruby>a<rt>b<rt>c</ruby>d", "abcd"),
        ("<span>a</span><span>b</span>", "ab"),
        ("<b>a<p>b</b>c</p>d", "a\nbc\nd"),  # biçim öğesi kapanışı araya giren bloğu kapatmaz
    ],
)
def test_blok_ayiricilar_ve_ortuk_kapanislar(girdi, beklenen):
    assert html_metne(girdi) == beklenen


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<table><tr><td>No</td><td>Ad</td></tr><tr><td>1</td><td>Kanun</td></tr></table>", "No Ad\n1 Kanun"),
        ("<table><tr><td>a<td>b<tr><td>c</table>", "a b\nc"),
        ("<td>a</td><td>b</td>", "ab"),  # tablo dışı hücreler HTML5'te yok sayılır
        ("<tr><td>a</td></tr>b", "ab"),
        ("<td>x", "x"),
        ("x<table>y<tr><td>z</td></tr></table>w", "xy\nz\nw"),  # tablo içindeki metin tablonun önüne alınır (foster parenting)
        ("<table>y<tr><td>z</td></tr></table>", "y\nz"),
        # düzeltme turu 2, M-3: tablo bağlamında `<table>` dış tabloyu kapatır, `<td>`/`<tr>` örtük `tbody`/`tr` açar
        ("<table>A<table></table>B", "A\nB"),  # eskiden `AB`: iç `<table>` dış tabloyu kapatmıyor, `B` tablonun önüne düşüp `A`ya yapışıyordu
        ("<table>A<table><tr><td>c</table>B", "A\nc\nB"),
        ("<table><td>Turk </tr>- a) x", "- a) x\nTurk"),  # `</tr>` örtük `tr`yi kapatır; tablo bağlamındaki metin tablonun önüne düşer
        ("<table><td>a<td>b<tr><td>c</table>", "a b\nc"),
    ],
)
def test_tablolar_hucreler_ve_tablo_disi_parcalar(girdi, beklenen):
    assert html_metne(girdi) == beklenen


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("<form><form>x</form></form>", "x"),  # kapanışı görülmemiş formda ikinci `<form>` yok sayılır
        ("<form>a<form>b</form>c</form>d", "ab\ncd"),
    ],
)
def test_form_isaretcisi(girdi, beklenen):
    assert html_metne(girdi) == beklenen


# --- çıplak `<` (etiket başlatmayan): metindir -------------------------------------------------------

CIPLAK = [
    ("a < b", "a < b"),
    ("x<y", "x"),
    ("<3", "<3"),
    ("<ş", "<ş"),
    ("1 <2 ve 3> 2", "1 <2 ve 3> 2"),
    ("sonda <", "sonda <"),
    ("<<", "<<"),
    ("<>", "<>"),
    ("<<<a>b</a>", "<<b"),
    ("< p>boşluklu</p>", "< p>boşluklu"),
    ("a<b>c</b>d", "acd"),
    ("<!-- < --> x < y", "x < y"),
    ("<p>a < b &amp; c</p><p>d <e</p>", "a < b & c\nd"),
    ("<script>if (a < b) {x()}</script>metin", "metin"),
    ("<style>a<b{}</style>m", "m"),
    ("<title>t < u</title><p>m</p>", "m"),
    ("<textarea>a < b</textarea>", "a < b"),
    ('<a href="x<y">link</a>', "link"),
    ("<p title='a<b'>m</p>", "m"),
    ("<p>İ<ş</p>", "İ<ş"),
    ("<p>5 < 6 << 7 <= 8</p>", "5 < 6 << 7 <= 8"),
    ("<div><</div>", "<"),
    ("a <- b", "a <- b"),
    ("<p>x</p></", "x\n</"),
    ("<p>x</p><", "x\n<"),
    ("< /p>", "< /p>"),
    ("</ >x", "x"),
    ("<noscript>a < b</noscript>", "a < b"),
]


@pytest.mark.parametrize(("girdi", "beklenen"), CIPLAK)
def test_ciplak_kucuktur_metindir(girdi, beklenen):
    assert html_metne(girdi) == beklenen


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [("<" * 400_000, "<" * 400_000), ("< " * 200_000, ("< " * 200_000).strip()), ("<1" * 200_000, "<1" * 200_000), ("<>" * 150_000, "<>" * 150_000)],
    ids=["tek_tur", "bosluklu", "rakamli", "bos_etiket"],
)
def test_ciplak_kucuktur_yiginlari_cozulur(girdi, beklenen):
    assert html_metne(girdi) == beklenen


# --- derinlik: özyineleme yok -------------------------------------------------------------------------


@pytest.mark.parametrize(
    "birim",
    ["<div>", "<dl>", "<ul>", "<pre>", "<a>", "<b></y>", "<span></y>", "<table><tr><td>", "<font>", "<div><b><i></y></z>"],
)
def test_cok_derin_ic_ice_yapi_hata_degildir(birim):
    sonuc = html_metne(birim * 60_000 + "icerik")
    assert sonuc.endswith("icerik")


def test_cok_derin_ic_ice_tablolar_ozyinelemeden_duzlesir():
    sonuc = html_metne("<table><tr><td>" * 30_000 + "x" + "</td></tr></table>" * 30_000)
    assert sonuc == "x"


def test_binlerce_bos_acilis_ve_kapanis_metin_uretmez():
    assert html_metne("<div></div>" * 100_000) == ""


# --- M5: yüksek sayıda geçersiz-ama-zararsız varlık/yorum belgeyi reddettirmez ---------------------------


def test_60_bin_sayisal_varlikli_belge_kabul_edilir():
    """Eski hata bütçesi (`html_cok_derin`) ~60 bin `&#146;` içeren belgeyi reddedebilirdi; doğrusal ayrıştırıcıda böyle bir bütçe yoktur."""
    sonuc = html_metne("<p>" + "&#146;" * 60_000 + "</p>")
    assert sonuc == "\u2019" * 60_000


def test_cok_sayida_yorum_ve_gecersiz_varlik_kabul_edilir():
    html = "<p>" + "<!-- c -->&#1;&bogus;" * 50_000 + "x</p>"
    sonuc = html_metne(html)
    assert sonuc.endswith("x") and sonuc.count("&bogus;") == 50_000


def test_cok_oznitelikli_etiket_kabul_edilir():
    html = "<p " + " ".join(f"a{i}=1" for i in range(5_000)) + ">metin</p>"
    assert html_metne(html) == "metin"


_MESRU = mesru_buyuk_belgeler()


@pytest.mark.parametrize("ad", list(_MESRU))
def test_i3_mesru_belgeler_yanlis_reddedilmez(ad):
    """İnceleme I3: data-URI görsel, uzun `content`/`title`, satır içi SVG yolu ve etiket başlatan `<y` eski bağlamsız öznitelik geçişinde `html_cok_derin` idi."""
    assert html_metne(_MESRU[ad]) == MESRU_BEKLENEN_METIN[ad]


def test_i3_baglanti_cikarimi_uzun_title_ile_bozulmaz():
    assert html_baglantilari(_MESRU["a_title_300_sozcuk"]) == [("/x", "bağlantı")]


# --- I-A: dev sayısal karakter başvurusu (`html.unescape` ondalık `int()` 4300 basamak sınırı → ValueError) ---------------------------------

UZUN = "1" * 5000  # > 4300 basamak: stdlib `int()` ValueError ("Exceeds the limit") fırlatırdı
SIFIRLI = "0" * 5000


@pytest.mark.parametrize(
    ("html", "metin", "baglantilar"),
    [
        (f"<p>a&#{UZUN};b</p>", "a\ufffdb", []),  # 0x10FFFF'i aşan başvuru: HTML5 gibi U+FFFD
        (f"<p>a&#{UZUN}b</p>", "a\ufffdb", []),  # noktalı virgülsüz
        (f"<p>a&#{UZUN};b&#{UZUN};c&#99999999;d</p>", "a\ufffdb\ufffdc\ufffdd", []),
        (f"<textarea>x&#{UZUN};y</textarea>", "x\ufffdy", []),  # kaçışlı ham metin
        (f"<title>&#{UZUN};</title><p>m</p>", "m", []),
        (f'<p title="&#{UZUN};">m</p>', "m", []),  # öznitelik değeri
        (f'<a href="&#{UZUN};">t</a>', "t", [("\ufffd", "t")]),
        (f'<a href="/x?a=&#{UZUN};&amp;b=1">t</a>', "t", [("/x?a=\ufffd&b=1", "t")]),
        (f"<a href='&#{UZUN}'>t</a>", "t", [("\ufffd", "t")]),
        (f"<script>&#{UZUN};</script>x", "x", []),
        (f"<!-- &#{UZUN}; -->x", "x", []),
        (f"<p>&#{SIFIRLI}65;</p>", "A", []),  # baştaki sıfırlar değeri değiştirmez: 65
        (f"<p>&#{SIFIRLI};</p>", "\ufffd", []),  # değer 0: HTML5 U+FFFD
        (f"<p>&#x{UZUN};</p>", "\ufffd", []),  # onaltılı hanede sınır yok (zaten çalışıyordu)
        ("<p>&#" + "9" * 31 + ";&#" + "9" * 32 + ";&#" + "9" * 33 + ";</p>", "\ufffd\ufffd\ufffd", []),  # sınırın iki yanı aynı davranır
        ("<p>&#0000000000000000000000000000000000000000000000000000000000000066;</p>", "B", []),  # 64 hane, baştaki sıfırlarla
    ],
    ids=lambda x: (x[:24] if isinstance(x, str) else None),
)
def test_ia_dev_sayisal_basvuru_istisna_sizdirmaz(html, metin, baglantilar):
    assert html_metne(html) == metin
    assert html_baglantilari(html) == baglantilar


@pytest.mark.parametrize("sinir", [640, 4300, 0])
def test_ia_int_sinirindan_bagimsiz(sinir):
    """Süreç genelindeki `int()` basamak sınırı (`PYTHONINTMAXSTRDIGITS`, en küçük izinli değer 640; 0 = sınırsız) ne olursa olsun davranış aynıdır."""
    eski = sys.get_int_max_str_digits()
    sys.set_int_max_str_digits(sinir)
    try:
        assert html_metne(f"<p>a&#{'7' * 1000};b</p>") == "a\ufffdb"
        assert html_baglantilari(f'<a href="&#{"7" * 1000};">t</a>') == [("\ufffd", "t")]
    finally:
        sys.set_int_max_str_digits(eski)


async def test_ia_asenkron_yollar_de_istisna_sizdirmaz():
    html = f'<p>a&#{UZUN};b</p><a href="&#{UZUN};">t</a>'
    assert await kodlama.html_metne_asenkron(html) == "a\ufffdb\nt"
    assert await kodlama.html_baglantilari_asenkron(html) == [("\ufffd", "t")]
    assert await kodlama.html_baglantilari_sinirli_asenkron(html, azami=1) == ([("\ufffd", "t")], False)


def test_ia_beklenmeyen_ayristirma_istisnasi_sabit_kodlu_adaptor_hatasi_olur(monkeypatch):
    """Ayrıştırıcıdan beklenmedik bir istisna (ValueError, RecursionError, MemoryError...) çıplak sızmaz; ayrıntı sabittir ve girdiden metin taşımaz."""
    for istisna in (ValueError("GIZLI-ICERIK"), RecursionError("GIZLI-ICERIK"), MemoryError("GIZLI-ICERIK"), KeyError("GIZLI-ICERIK")):

        def patlar(self, veri, _istisna=istisna):
            raise _istisna

        with monkeypatch.context() as m:
            m.setattr(kodlama._MetinAyrisici, "feed", patlar)
            m.setattr(kodlama._BaglantiAyrisici, "feed", patlar)
            for islev in (html_metne, html_baglantilari, kodlama.html_baglantilari_sinirli):
                with pytest.raises(AdaptorHatasi) as e:
                    islev("<p>x</p>")
                assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_ayristirilamadi")
                assert "GIZLI" not in repr(e.value) and "GIZLI" not in str(e.value) and e.value.__cause__ is None


def test_ia_iptal_ve_yeter_istisnalari_dahili_kalir():
    """Çağıranın iptali ve `azami` doldu sinyali `AdaptorHatasi`'ya çevrilmez (dahili akış denetimi)."""
    with pytest.raises(kodlama._Iptal):
        kodlama._metne("<p>x</p>" * 40_000, lambda: True)
    sonuc, kesildi = kodlama.html_baglantilari_sinirli('<a href="a">1</a><a href="b">2</a>', azami=1)
    assert sonuc == [("a", "1")] and kesildi


# --- I-B: yapı sınırı (ayrıştırıcının tükenmemiş tamponu) ---------------------------------------------------------------------------------
# stdlib düzenli ifadeleri tek devasa etiketi ararken tüm etiket için geri-izleme yığını tutar (≈ 300 bayt/karakter, GIL'i bırakmadan). `_besle` girdiyi
# parçalarla verir ve her beslemeden sonra ayrıştırıcının TAMAMLAYAMADIĞI tamponuna bakar: `HTML_YAPI_AZAMI_KARAKTER`'i aşarsa `html_yapi_cok_buyuk`.
# Sınır testleri küçük değerlerle (X = 1000, parça = 100) hızlıdır; gerçek değerler `tests/test_html_dogrusal.py`'de işletim sistemi belleğiyle sınanır.

YAPI_X, YAPI_PARCA = 1_000, 100


@pytest.fixture
def kucuk_yapi_siniri(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_YAPI_AZAMI_KARAKTER", YAPI_X)
    monkeypatch.setattr(kodlama, "HTML_BESLEME_PARCASI", YAPI_PARCA)


KAPANAN_YAPILAR = {  # n karakterlik KAPANAN tek yapı (başlangıç etiketi, bitiş etiketi, yorum, bildirim, işlem yönergesi, yabancı içerikte CDATA)
    "baslangic_etiketi": lambda n: "<a " + "x" * (n - 4) + ">",
    "bitis_etiketi": lambda n: "</a" + " " * (n - 4) + ">",
    "yorum": lambda n: "<!--" + "x" * (n - 7) + "-->",
    "bildirim": lambda n: "<!x" + " " * (n - 4) + ">",
    "islem_yonergesi": lambda n: "<?x" + "y" * (n - 4) + ">",
    "cdata": lambda n: "<svg><![CDATA[" + "x" * (n - 24) + "]]></svg>",
}


@pytest.mark.parametrize("ad", KAPANAN_YAPILAR)
def test_yapi_siniri_altindaki_tek_yapi_kabul_edilir(ad, kucuk_yapi_siniri):
    girdi = "ab" + KAPANAN_YAPILAR[ad](YAPI_X - 200) + "cd"
    assert html_metne(girdi).startswith("ab")
    assert isinstance(html_baglantilari(girdi), list)


@pytest.mark.parametrize("ad", KAPANAN_YAPILAR)
def test_yapi_sinirini_belirgin_asan_tek_yapi_reddedilir(ad, kucuk_yapi_siniri):
    """`X + parça`'dan uzun KAPANAN yapı bile reddedilir (tamamlandığı beslemeden önceki tampon X'i aşar)."""
    girdi = "ab" + KAPANAN_YAPILAR[ad](YAPI_X + 2 * YAPI_PARCA) + "cd"
    for islev in (html_metne, html_baglantilari):
        with pytest.raises(AdaptorHatasi) as e:
            islev(girdi)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_yapi_cok_buyuk")
        assert e.value.__cause__ is None and "xxx" not in str(e.value) + repr(e.value)  # içerik taşımaz


@pytest.mark.parametrize(("on", "ad"), [("<a ", "etiket"), ("<!--", "yorum")])
def test_kapanmayan_yapi_tam_sinirda_kabul_bir_fazlada_reddedilir(on, ad, kucuk_yapi_siniri):
    """Bitmeyen (dosya sonuna kadar süren) yapı: tampon tam X karakterken kabul, X + 1'de ret (karar kesindir; kapanan yapıda `X + parça` payı vardır)."""
    assert html_metne("ab" + on + "x" * (YAPI_X - len(on))) == "ab"
    with pytest.raises(AdaptorHatasi) as e:
        html_metne("ab" + on + "x" * (YAPI_X + 1 - len(on)))
    assert e.value.ayrinti == "html_yapi_cok_buyuk"


def test_yapi_siniri_ham_metin_ogeleri_ve_duz_metni_etkilemez(kucuk_yapi_siniri):
    """Ham metin öğesinin (script/style/textarea/title/xmp) içeriği ve düz metin düzenli ifade yığını kurmaz: yapı sınırından muaftır."""
    uzun = "x" * (20 * YAPI_X)
    assert html_metne(f"<script>{uzun}</script>y") == "y"
    assert html_metne(f"<style>{uzun}</style>y") == "y"
    assert html_metne(f"<textarea>{uzun}</textarea>y") == uzun + "y"
    assert html_metne(f"<xmp>{uzun}</xmp>y") == uzun + "y"
    assert html_metne(f"<title>{uzun}</title>y") == "y"  # `title` gövde değildir
    assert html_metne(f"<p>{uzun}</p>") == uzun
    assert html_baglantilari(f'<script>{uzun}</script><a href="g">{uzun[:50]}</a>') == [("g", uzun[:50])]


@pytest.mark.parametrize("parca", ["&nbsp", "&notit;", "&#;", "&amp;"])
def test_yapi_siniri_tamamlanmamis_karakter_basvurusu_yuzunden_bekleyen_metni_reddetmez(parca, kucuk_yapi_siniri):
    """Ayrıştırıcı `&` sonrası `;`/boşluk görmeden metni yayımlamaz (bekleyen METİN `<` ile başlamaz): sahte `html_yapi_cok_buyuk` olmaz."""
    sonuc = html_metne(parca * (20 * YAPI_X // len(parca)))
    assert isinstance(sonuc, str)


HAM_METIN_OGELERI_DENETIMI = ("script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes")


@pytest.mark.parametrize("oge", [*HAM_METIN_OGELERI_DENETIMI, "plaintext"])
@pytest.mark.parametrize(
    "uret",
    [
        pytest.param(lambda e, x: f"<{e}></{e}" + " " * (3 * x), id="bitis_bosluk"),  # `>` yok
        pytest.param(lambda e, x: f"<{e}></{e} " + "a/" * (2 * x) + ">x", id="bitis_oznitelikli"),  # `>` en sonda
        pytest.param(lambda e, x: f"<{e}>" + "x" * (5 * x) + f"</{e} " + "a/" * (2 * x) + ">x", id="metin_sonra_bitis"),
    ],
)
def test_ham_metin_ogesinde_yarim_bitis_etiketi_yapi_siniriyla_reddedilir(oge, uret, kucuk_yapi_siniri):
    """Güvenlik incelemesi (MEDIUM): `cdata_elem` kipinde tampon `</script` + ayırıcıyla başlıyorsa bu tamamlanmamış bir BİTİŞ ETİKETİdir ve diğer yapılar gibi sınırlanır
    (eskiden tümüyle muaftı: `<script></script` + 2×X boşluk sınırı atlatıyordu). `plaintext` stdlib'de ham metin değildir: olağan yapı sınırı."""
    girdi = uret(oge, YAPI_X)
    for islev in (html_metne, html_baglantilari):
        with pytest.raises(AdaptorHatasi) as e:
            islev(girdi)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_yapi_cok_buyuk")


@pytest.mark.parametrize("oge", HAM_METIN_OGELERI_DENETIMI)
def test_ham_metin_ogesinde_bekleyen_metin_muaf_ve_kapanis_etiketi_normaldir(oge, kucuk_yapi_siniri):
    """Muafiyet yalnız BEKLEYEN ham metin içindir: kapanmayan/`<` ile başlayan/uzun içerik KABUL edilir ve olağan (kısa) kapanış etiketi normal çalışır."""
    uzun = "x" * (20 * YAPI_X)
    html_metne(f"<{oge}>{uzun}")  # kapanmayan
    html_metne(f"<{oge}>" + "<b>x</b>" * (3 * YAPI_X))  # `<` ile başlayan içerik (şablon betiği): metindir, yapı değil
    sonuc = html_metne(f"<p>a</p><{oge}>{uzun}</{oge}>b")  # öğe türüne göre içerik görünür (textarea, xmp...) ya da atlanır (script, style...); reddedilmez
    assert sonuc.startswith("a") and sonuc.endswith("b")
    assert html_metne(f"<{oge}>{uzun}</{oge} >b").endswith("b")  # kapanış etiketinde ayırıcı: kısa, tamamlanır
    html_metne(f"<{oge}>{uzun}</{oge}\t\n a=1 b=2>b")  # öznitelikli ama kısa kapanış


def test_yapi_siniri_bekleyen_metnin_arkasindaki_yapi_parca_buyumesiyle_pencereye_girmez(monkeypatch, kucuk_yapi_siniri):
    """Bekleyen METİN (`&nbsp&nbsp...`) tamponla birlikte büyüyen parçalarla beslenir; ama parça `HTML_YAPI_AZAMI_KARAKTER`'i aşmaz: aksi halde metnin ardından gelen devasa bir
    etiket, düzenli ifadelere tek parçada tümüyle girebilirdi (güvenlik incelemesi: muaf tamponun büyümesi açığı)."""
    verilenler: list[int] = []
    gercek = kodlama._MetinAyrisici.feed

    def izle(self, veri):
        verilenler.append(len(veri))
        return gercek(self, veri)

    monkeypatch.setattr(kodlama._MetinAyrisici, "feed", izle)
    metin = ("&nbsp" * (4 * YAPI_X))[: 4 * YAPI_X]
    with pytest.raises(AdaptorHatasi) as e:
        html_metne(metin + "<a " + "b/" * (3 * YAPI_X) + ">x</a>")
    assert e.value.ayrinti == "html_yapi_cok_buyuk"
    assert max(verilenler) <= YAPI_X, verilenler


def test_yapi_siniri_sonrasinda_normal_icerik_etkilenmez(kucuk_yapi_siniri):
    """Küçük yapılar ve bol içerik: sınır YAPI başınadır, belge toplamı için değil (belge toplamı `HTML_AZAMI_KARAKTER`)."""
    girdi = "<p x=1>a</p><!-- yorum --><p>b</p>" * 400
    assert len(girdi) > 10 * YAPI_X
    assert html_metne(girdi) == "\n".join(["a", "b"] * 400)


def test_yapi_siniri_sinir_kod_yolundan_bagimsiz_adaptordeki_hata_zarfi(kucuk_yapi_siniri):
    """`html_yapi_cok_buyuk`, `html_cok_buyuk` gibi sabit kodlu bir `AdaptorHatasi`'dır (servis 200 + sözleşme hata zarfına çevirir)."""
    with pytest.raises(AdaptorHatasi) as e:
        yargitay.ilk_derece_kunyesi("<a " + "x" * (3 * YAPI_X))
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_yapi_cok_buyuk")


async def test_yapi_siniri_asenkron_girislerde_de_uygulanir(kucuk_yapi_siniri):
    girdi = "<p>a</p>" + "<!--" + "x" * (3 * YAPI_X)
    for islev in (kodlama.html_metne_asenkron, kodlama.html_baglantilari_asenkron, kodlama.html_baglantilari_sinirli_asenkron):
        with pytest.raises(AdaptorHatasi) as e:
            await islev(girdi)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_yapi_cok_buyuk")


def test_yapi_siniri_gercek_degerlerde_mesru_buyuk_belgeler_kabul_edilir():
    """Gerçek sınırlar (1 MiB): 20 KB'lık veri-URI'li görsel, uzun `content`/`title`, SVG yolu, etiket başlatmayan `<y` KABUL (I3 örnekleri)."""
    assert kodlama.HTML_YAPI_AZAMI_KARAKTER == 1_048_576 and kodlama.HTML_BESLEME_PARCASI == 65_536
    for ad, belge in mesru_buyuk_belgeler().items():
        assert html_metne(belge) == MESRU_BEKLENEN_METIN[ad], ad
    # tek etiket olarak ≈ 300 KB (parçadan uzun, sınırdan kısa): kabul
    assert html_metne("<p>a</p><img alt=\"" + "q" * 300_000 + "\"><p>b</p>") == "a\nb"


# --- I-B: çıktı besleme parçası boyutundan bağımsızdır ----------------------------------------------------------------------------------------

PARCA_DENKLIK_BELGELERI = [
    "<table><td>Turk </tr>- a) x",
    "<table>- a)<td>Turk</table>x",
    "<table>A<table><tr><td>c</table>B",
    "<table> a <td>b</td>\n  c </table>",
    "<p>a&amp;b &lt;i&gt; &#x41;&#66; &copy &notit; &amp x &nbsp;y</p>",
    "<a href='x?a=1&amp;b=2&copy=3'>l&nbsp;m<b>n</b></a><a href=\"y\">z</a>",
    "<!--c--><p>x<!-- y --></p><?pi z?><!doctype a>t",
    "<script>a<b</script>t<style>x{}</style><nav>g</nav>u<textarea>&amp;<b></textarea>",
    "<svg><![CDATA[a]]></svg>b<p>c<![CDATA[d]]>e",
    "x<y z</p><p>&#" + "1" * 40 + ";&#0000000065;&#x110000;&#99999999999;",
    "<ul><li>bir<li>iki<ul><li>iç</ul></ul><dl><dt>t<dd>d</dl><ruby>a<rt>b<rp>c</ruby>",
    "<b><p>x</b>y</p><div><font color=red>a</div>b",
    "<title>t</title><body>g<body>h<frameset>f",
    "a<",
    "<a",
    '<a href="x',
    "<<<>>><</>x",
    "<p>" + "kelime &amp; " * 50 + "</p>",
]


@pytest.mark.parametrize("belge", [*PARCA_DENKLIK_BELGELERI, *mesru_buyuk_belgeler().values()], ids=lambda b: b[:30])
@pytest.mark.parametrize("parca", [1, 2, 3, 5, 7, 64, 1000])
def test_cikti_besleme_parcasi_boyutundan_bagimsizdir(belge, parca, monkeypatch):
    """Ayrıştırıcıya parça parça (1 karakterlik parçalar dahil) beslemek, tek parça beslemekle AYNI metni ve bağlantıları verir (tablo bağlamı metni,
    karakter başvuruları ve etiketler parça sınırında bölünse de)."""
    beklenen = (html_metne(belge), html_baglantilari(belge))
    monkeypatch.setattr(kodlama, "HTML_BESLEME_PARCASI", parca)
    assert (html_metne(belge), html_baglantilari(belge)) == beklenen


# --- boyut tavanı --------------------------------------------------------------------------------------


def test_boyut_tavani_tam_degerde_gecer_bir_fazlada_reddedilir(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    assert html_metne("x" * 1_000) == "x" * 1_000
    with pytest.raises(AdaptorHatasi) as e:
        html_metne("x" * 1_001)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


@pytest.mark.parametrize("giris", ["metne", "baglantilar", "baglantilar_sinirli"])
def test_boyut_tavani_her_giriste_uygulanir(giris, monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    islev = {"metne": html_metne, "baglantilar": html_baglantilari, "baglantilar_sinirli": kodlama.html_baglantilari_sinirli}[giris]
    islev("<a href='x'>y</a>" + "x" * 900)
    with pytest.raises(AdaptorHatasi) as e:
        islev("<a href='x'>y</a>" + "x" * 984)  # tam 1001 karakter
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


def test_boyut_tavani_ayrintisi_girdiden_metin_tasimaz():
    with pytest.raises(AdaptorHatasi) as e:
        html_metne("GIZLI-BELGE-METNI" * 700_000 + "<p>" * 1_000_000)
    assert "GIZLI" not in repr(e.value) and "GIZLI" not in str(e.value)


# --- iptal işaretçisi ---------------------------------------------------------------------------------


def test_iptal_isaretcisi_buyuk_girdide_ayristirmayi_erken_keser():
    sayac = 0

    def iptal() -> bool:
        nonlocal sayac
        sayac += 1
        return True

    with pytest.raises(kodlama._Iptal):
        kodlama._metne("<p>x</p>" * 40_000, iptal)
    assert sayac == 1  # ilk yoklamada kesildi
    with pytest.raises(kodlama._Iptal):
        kodlama._baglantilari_cikar('<a href="x">y</a>' * 40_000, None, None, iptal)


def test_iptal_isaretcisi_olmayan_ya_da_false_donen_cagri_etkilenmez():
    html = "<p>x</p>" * 40_000
    assert kodlama._metne(html, lambda: False) == kodlama._metne(html, None) == "\n".join(["x"] * 40_000)


# --- bağlantı çıkarımı: HTML5 öznitelik kuralları ve metin düğümleri ----------------------------------


def test_baglanti_metni_ayri_metin_dugumlerini_bosluklu_birlestirir():
    assert html_baglantilari('<a href="x">a<!--c-->b</a>') == [("x", "a b")]
    assert html_baglantilari('<a href="x">a<b>b</b>c</a>') == [("x", "a b c")]  # lexbor `text(separator=" ")` ile aynı
    assert html_baglantilari('<a href="x">a&amp;b</a>') == [("x", "a&b")]  # ardışık veri parçaları tek düğümdür


@pytest.mark.parametrize(
    ("href", "beklenen"),
    [
        ("?q=1&copy=2", "?q=1&copy=2"),  # noktalı virgülsüz eski ad + `=`: çözülmez
        ("?q=1&copy;=2", "?q=1©=2"),  # noktalı virgüllü ad her zaman çözülür
        ("?q=1&copyx", "?q=1&copyx"),  # + ASCII harf: çözülmez
        ("?q=1&copy-x", "?q=1©-x"),  # + harf/rakam/`=` olmayan: çözülür
        ("a.htm?x=1&amp;y=2", "a.htm?x=1&y=2"),
        ("a&#x2f;b", "a/b"),
        ("&amp", "&"),  # değerin sonu harf/rakam/`=` değildir: çözülür
        ("&ampx", "&ampx"),
    ],
)
def test_href_ozniteliginde_karakter_basvurulari_html5_kuralina_gore_cozulur(href, beklenen):
    ham = f'<a href="{href}">x</a>'
    assert html_baglantilari(ham) == [(beklenen, "x")]


def test_baglanti_metni_icinde_eslesmeyen_kapanis_etiketleri_yok_sayilir():
    assert html_baglantilari('<a href="x">a</b></div>b</a>') == [("x", "ab")]  # eşsiz kapanışlar ağaçta düğüm yaratmaz: metin düğümleri birleşir
    assert html_baglantilari('<a href="x">a</p>b</a>') == [("x", "a b")]  # eşsiz `</p>` boş bir `<p></p>` yaratır: düğümleri böler


def test_script_style_ve_template_icindeki_baglantilar_gorunmez():
    html = '<template><a href="t">t</a></template><script>var s = "<a href=gizli>";</script><a href="g">g</a>'
    assert html_baglantilari(html) == [("g", "g")]


def test_nav_icindeki_baglanti_html_baglantilarinda_gorunur():
    """`nav` yalnız `html_metne`'de atlanır; bağlantı çıkarımı belgenin tüm bağlantılarını görür (Resmî Gazete fihristi `nav` kullanabilir)."""
    assert html_baglantilari('<nav><a href="n">n</a></nav><a href="g">g</a>') == [("n", "n"), ("g", "g")]


# --- adaptör çağrı yerleri ------------------------------------------------------------------------------


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


async def test_boyut_tavani_asenkron_girislerde_de_uygulanir(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    for islev in (kodlama.html_metne_asenkron, kodlama.html_baglantilari_asenkron, kodlama.html_baglantilari_sinirli_asenkron):
        with pytest.raises(AdaptorHatasi) as e:
            await islev("x" * 1_001)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_yargitay_getir_html_metne_asenkron_kullanir(monkeypatch, kovalar, saat):
    cagrilar = []
    gercek = yargitay.html_metne_asenkron

    async def izle(html):
        cagrilar.append(html)
        return await gercek(html)

    monkeypatch.setattr(yargitay, "html_metne_asenkron", izle)
    hat = Hat(kovalar, saat, json_yanit({"kvtcontent": "<p>karar</p>"}), manifest=MANIFESTLER / "yargitay.yaml")
    belge = await yargitay.getir(hat.istemci, uuid="a1")
    assert (belge.metin, cagrilar) == ("karar", ["<p>karar</p>"])


async def test_bedesten_getir_html_metne_asenkron_kullanir(monkeypatch, kovalar, saat):
    cagrilar = []
    gercek = _bedesten_ortak.html_metne_asenkron

    async def izle(html):
        cagrilar.append(html)
        return await gercek(html)

    monkeypatch.setattr(_bedesten_ortak, "html_metne_asenkron", izle)
    hat = Hat(kovalar, saat, json_yanit(fixture("sentetik_belge_html.json")))
    belge = await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert "SENTETİK KARAR METNİ" in belge.metin
    assert len(cagrilar) == 1 and "SENTETİK KARAR METNİ" in cagrilar[0]


async def test_yargitay_getir_cok_derin_kvtcontent_okur(kovalar, saat):
    hat = Hat(kovalar, saat, json_yanit({"kvtcontent": "<div>" * 60_000 + "karar"}), manifest=MANIFESTLER / "yargitay.yaml")
    belge = await yargitay.getir(hat.istemci, uuid="a1")
    assert belge.metin == "karar"


async def test_yargitay_getir_tavani_asan_kvtcontent_reddedilir(kovalar, saat, monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    hat = Hat(kovalar, saat, json_yanit({"kvtcontent": "<p>" + "a" * 2_000}), manifest=MANIFESTLER / "yargitay.yaml")
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_bedesten_getir_tavani_asan_html_reddedilir(kovalar, saat, monkeypatch):
    """Düzeltme turu 2, M-7: Bedesten HTML yolunun boyut tavanı testi (Yargıtay'ınkinin eşi; önceki turda kaybolmuştu)."""
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    icerik = base64.b64encode(("<p>" + "a" * 2_000).encode()).decode()
    hat = Hat(kovalar, saat, json_yanit({"data": {"content": icerik, "mimeType": "text/html"}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_bedesten_getir_yapi_siniri_asan_html_reddedilir(kovalar, saat, monkeypatch):
    """Tek devasa etiket Bedesten yolunda da `html_yapi_cok_buyuk` olur (adaptör sabit kodlu hatayı olduğu gibi iletir)."""
    monkeypatch.setattr(kodlama, "HTML_YAPI_AZAMI_KARAKTER", 1_000)
    monkeypatch.setattr(kodlama, "HTML_BESLEME_PARCASI", 100)
    icerik = base64.b64encode(("<p>a</p><a " + "x" * 5_000 + ">b").encode()).decode()
    hat = Hat(kovalar, saat, json_yanit({"data": {"content": icerik, "mimeType": "text/html"}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_yapi_cok_buyuk")


async def test_bedesten_getir_cok_derin_html_okur(kovalar, saat):
    icerik = base64.b64encode(("<div>" * 60_000 + "karar").encode()).decode()
    hat = Hat(kovalar, saat, json_yanit({"data": {"content": icerik, "mimeType": "text/html"}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    belge = await bedesten.getir(hat.istemci, document_id="a1")
    assert belge.metin == "karar"


def test_ilk_derece_kunyesi_tavani_asan_girdide_hata_yukseltir_sessizce_none_dememeli(monkeypatch):
    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    with pytest.raises(AdaptorHatasi) as e:
        yargitay.ilk_derece_kunyesi("<p>" + "a" * 2_000)
    assert e.value.ayrinti == "html_cok_buyuk"


async def test_ilk_derece_kunyesi_asenkron_ayni_sonucu_verir():
    html = "<p>İLK DERECE MAHKEMESİ : ANKARA 5. ASLİYE HUKUK MAHKEMESİ SAYISI : 2019/12 E., 2020/34 K.</p>"
    beklenen = yargitay.ilk_derece_kunyesi(html)
    assert beklenen is not None and await yargitay.ilk_derece_kunyesi_asenkron(html) == beklenen
    assert await yargitay.ilk_derece_kunyesi_asenkron("   ") is None
