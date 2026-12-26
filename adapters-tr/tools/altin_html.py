"""HTML → metin / bağlantı altın (golden) çıktı üreticisi (Cloudflare çıkışı, Task 2).

`hukuk_tr.kodlama` içindeki `html_metne`, `html_baglantilari` ve `html_baglantilari_sinirli`'yi AŞAĞIDAKİ girdi kümesinde çalıştırır ve sonucu
`gateway/test/kaynak/altin/html.json`'a yazar. TS tarafı (`gateway/src/kaynak/html.ts`) aynı girdilerde aynı çıktıyı vermek ZORUNDADIR
(`gateway/test/kaynak/html.test.ts`: altın kayıtlarının %100'ü).

Girdi kümesi (hepsi sabit; çıktı belirleyicidir: aynı Python sürümünde iki çalıştırma aynı dosyayı üretir):
1. Test girdileri: `tests/test_html_cikarici.py`, `tests/test_html_baglantilari.py` ve `tests/test_kodlama.py` pytest ile ÇALIŞTIRILIR; `kodlama._boyut_denetle`
   (üç genel girişin ortak ilk adımı), `_metne` ve `_baglantilari_cikar` kaydedici sarmalayıcıyla örtülür ve testlerin ayrıştırıcıya verdiği HER girdi toplanır
   (parametrize listeleri, satır içi çağrılar, yardımcıyla üretilenler; `test_html_yurutucu.py` yalnız yürütücü/iş parçacığı sınar, ayrıştırma girdisi eklemez).
   Test içinde küçültülmüş sınırlarla (monkeypatch) verilen girdiler de toplanır; altın değerleri her zaman GERÇEK sabitlerle hesaplanır.
2. `tests/test_html_farksal.py` kenar korpusu (`KENAR`) ve belgelenmiş farklar (`FARKLAR`) girdileri (lexbor çıktısı KULLANILMAZ; yalnız girdi).
3. `tests/fixtures/**/*.htm*` ve JSON içindeki HTML dizgeleri/base64 HTML gövdeleri (farksal testin `_fixture_html_korpusu`'ndaki kural).
4. `tests/html_uretec.py`: tohum 1..300; tek tohumlarda seviye A, çift tohumlarda seviye B (altın 3 MB sınırı için seviye başına 150 tohum; brief 300 tohum x 2 seviye
   istiyordu: boyut bütçesi nedeniyle azaltıldı), her tohum için `ADET_URETEC` belge (`random.Random(tohum)`).
5. `tests/html_sekilleri.py`: her düşmanca şekil küçük boyutta (`SEKIL_N`) ve `mesru_buyuk_belgeler()`.
6. Birkaç parça sınırı girdisi: 64 KiB'lık besleme parçasını aşan birleşik belgeler (`BUYUK_*`).
7. Pencere sınırları (`ORTUK_PENCERE`=4, `BICIM_PENCERESI`=8): örtük kapanış/biçim kapanışı için dolgu derinliği 0..10/12 taraması; 8. karakter başvurusu
   kenarları (noktalı virgülsüz eski adlar, `{1,32}` sınırı, yıldız-düzlem); 9. Python `str.isspace()` kümesindeki her karakter + JS'te farklı olanlar (U+FEFF...);
   10. tohumlu rastgele etiket çorbası (`CORBA_SAYISI` belge; durum makinesi köşeleri).

Her kayıt: `{kaynak, girdi, metin, baglantilar, baglantilar_sinirli_50, kesildi_50, baglantilar_htm_1, kesildi_htm_1}`; `baglantilar*` listeleri `[href, metin]` çiftleridir
(Python'daki `(href, bağlantı metni)` sırası korunur). Bir işlev `AdaptorHatasi` fırlatırsa ve üç işlevin üçü de AYNI hatayı verirse kayıt `{kaynak, girdi, hata}` olur
(`hata` = `"<sebep>/<ayrinti>"`); aksi halde işlev başına `<alan>_hata` yazılır. `parca_ciktilari` = yalnız Python çıktısı besleme parçası boyutuna (1, 7, 64) BAĞLI kayıtlarda: Python'un her parça boyutundaki çıktısı (TS aynı parçaya bağlı çıktıyı üretmelidir).

Çalıştırma (herhangi bir dizinden):
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_html.py

Notlar:
- `adapters-tr/hukuk_tr` ve `tests/` dosyaları değiştirilmez; bu betik yalnız onları okur. Ağ yok.
- Çıktı 3 MB'ın altında tutulur: büyük girdiler (`ESIK_KARAKTER` üstü) altına alınmaz; `adet`/`boyut` sabitleri bu yüzden küçük seçildi.
"""

import ast
import base64
import binascii
import json
import re
import sys
from pathlib import Path

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
sys.path.insert(0, str(ADAPTORLER))
sys.path.insert(0, str(ADAPTORLER / "tests"))

import pytest  # noqa: E402
from html_sekilleri import SEKILLER, mesru_buyuk_belgeler  # noqa: E402
from html_uretec import belgeler  # noqa: E402

from hukuk_tr import kodlama  # noqa: E402
from hukuk_tr.zarf import AdaptorHatasi  # noqa: E402

CIKTI = DEPO / "gateway" / "test" / "kaynak" / "altin" / "html.json"
SABITLER_CIKTI = DEPO / "gateway" / "test" / "kaynak" / "altin" / "html-sabitler.json"
FIXTURE_DIZINI = ADAPTORLER / "tests" / "fixtures"
TEST_DOSYALARI = ("test_html_cikarici.py", "test_html_baglantilari.py", "test_kodlama.py")

ESIK_KARAKTER = 12_000
"""Test girdilerinden bundan uzun olanlar altına alınmaz (doğrusallık/tavan girdileri; TS testinde yerel olarak üretilir)."""
TOHUMLAR = range(1, 301)
SEVIYELER = ("A", "B")
ADET_URETEC = 1
"""Tohum başına belge sayısı (boyut bütçesi: toplam altın 3 MB'ın altında)."""
SEKIL_N = 2_000
"""Düşmanca şekillerin altındaki yaklaşık boyut (karakter)."""
BUYUK_ADEDI = 1
BUYUK_AZAMI = 70_000
"""Besleme parçasını (65 536) aşan birleşik belgelerin yaklaşık boyutu: parça sınırında bölünen etiket/metin/varlık yolunu sınar."""
SINIRLI_AZAMI = 50


def _kabul_htm(href: str) -> bool:
    return href.endswith((".htm", ".html"))


# --- 1. test girdileri (pytest ile toplama) --------------------------------------------------------------


def _test_girdilerini_topla() -> tuple[dict[str, set[str]], str]:
    """Test dosyalarını çalıştırıp ayrıştırıcıya verilen girdileri toplar. `(girdi → kaynak kümesi, pytest özeti)`."""
    toplanan: dict[str, set[str]] = {}
    gecerli = {"test": "?"}

    def kaydet(girdi) -> None:
        if isinstance(girdi, str) and len(girdi) <= ESIK_KARAKTER:
            toplanan.setdefault(girdi, set()).add(gecerli["test"])

    gercek_boyut, gercek_metne, gercek_baglanti = kodlama._boyut_denetle, kodlama._metne, kodlama._baglantilari_cikar

    def boyut(html):
        kaydet(html)
        return gercek_boyut(html)

    def metne(html, *a, **k):
        kaydet(html)
        return gercek_metne(html, *a, **k)

    def baglanti(html, *a, **k):
        kaydet(html)
        return gercek_baglanti(html, *a, **k)

    class Kaydedici:
        def pytest_runtest_setup(self, item):
            gecerli["test"] = f"{Path(item.fspath).name}::{item.originalname or item.name}"

    kodlama._boyut_denetle, kodlama._metne, kodlama._baglantilari_cikar = boyut, metne, baglanti
    try:
        yollar = [str(ADAPTORLER / "tests" / ad) for ad in TEST_DOSYALARI]
        kod = pytest.main([*yollar, "-q", "--no-header", "-p", "no:cacheprovider", "-W", "ignore"], plugins=[Kaydedici()])
    finally:
        kodlama._boyut_denetle, kodlama._metne, kodlama._baglantilari_cikar = gercek_boyut, gercek_metne, gercek_baglanti
    return toplanan, f"pytest çıkış kodu {int(kod)}"


# --- 2. farksal testin kenar korpusu (lexbor yok) ---------------------------------------------------------


def _farksal_girdileri() -> list[tuple[str, str]]:
    kaynak = (ADAPTORLER / "tests" / "test_html_farksal.py").read_text(encoding="utf-8")
    agac = ast.parse(kaynak)
    cikti: list[tuple[str, str]] = []
    for dugum in agac.body:
        if isinstance(dugum, ast.Assign) and len(dugum.targets) == 1 and isinstance(dugum.targets[0], ast.Name):
            ad = dugum.targets[0].id
            if ad == "KENAR":
                for sira, html in enumerate(ast.literal_eval(dugum.value)):
                    cikti.append((f"test_html_farksal::KENAR[{sira}]", html))
            elif ad == "FARKLAR":
                for ogeler in ast.literal_eval(dugum.value):
                    cikti.append((f"test_html_farksal::FARKLAR[{ogeler[0]}]", ogeler[1]))
    return cikti


# --- 3. fixture'lar -----------------------------------------------------------------------------------------

_BASE64 = re.compile(r"^[A-Za-z0-9+/=\s]{40,}$")


def _json_dizgeleri(deger):
    if isinstance(deger, str):
        yield deger
    elif isinstance(deger, dict):
        for v in deger.values():
            yield from _json_dizgeleri(v)
    elif isinstance(deger, list):
        for v in deger:
            yield from _json_dizgeleri(v)


def _html_adaylari(dizge: str) -> list[str]:
    cikti = []
    if "<" in dizge and ">" in dizge:
        cikti.append(dizge)
    elif _BASE64.match(dizge):
        try:
            cozulmus = kodlama.baytlari_coz(base64.b64decode(dizge, validate=False), None)[0]
        except (binascii.Error, ValueError, AdaptorHatasi):
            return cikti
        if "<" in cozulmus and ">" in cozulmus:
            cikti.append(cozulmus)
    return cikti


def _fixture_girdileri() -> list[tuple[str, str]]:
    cikti: list[tuple[str, str]] = []
    for yol in sorted(FIXTURE_DIZINI.rglob("*")):
        goreli = yol.relative_to(FIXTURE_DIZINI).as_posix()
        if yol.suffix in {".htm", ".html"}:
            cikti.append((f"fixture:{goreli}", kodlama.baytlari_coz(yol.read_bytes(), None)[0]))
        elif yol.suffix == ".json":
            for sira, dizge in enumerate(_json_dizgeleri(json.loads(yol.read_text(encoding="utf-8")))):
                for aday in _html_adaylari(dizge):
                    cikti.append((f"fixture:{goreli}#{sira}", aday))
    return cikti


# --- 4-6. üreteçler ------------------------------------------------------------------------------------------


def _uretec_girdileri() -> list[tuple[str, str]]:
    cikti = []
    for tohum in TOHUMLAR:
        seviye = SEVIYELER[(tohum + 1) % 2]  # tek tohum: A, çift tohum: B (boyut bütçesi; iki seviye de 150 tohumla temsil edilir)
        for sira, html in enumerate(belgeler(seviye, tohum, ADET_URETEC)):
            cikti.append((f"html_uretec:{seviye}:{tohum}:{sira}", html))
    return cikti


def _sekil_girdileri() -> list[tuple[str, str]]:
    cikti = [(f"html_sekilleri:{ad}", uret(SEKIL_N)) for ad, uret in sorted(SEKILLER.items())]
    cikti += [(f"html_sekilleri:mesru:{ad}", html) for ad, html in sorted(mesru_buyuk_belgeler().items())]
    return cikti


def _buyuk_girdiler() -> list[tuple[str, str]]:
    """Besleme parçası sınırını (64 KiB) aşan, parça sınırlarında etiket/metin/varlık/tablo bağlamı bölünmesi olasılığı yüksek birleşik belgeler."""
    cikti = []
    for sira in range(BUYUK_ADEDI):
        parcalar, uzunluk = [], 0
        for seviye in SEVIYELER * 2:
            for html in belgeler(seviye, 1000 + sira, 40):
                parcalar.append(html)
                parcalar.append("&amp;&copy &nbsp&#146;<table>x<tr><td>a")  # `&`/`<` bekleyen yapı ve tablo bağlamı sınır yaratsın
                uzunluk += len(html) + 40
                if uzunluk >= BUYUK_AZAMI:
                    break
            if uzunluk >= BUYUK_AZAMI:
                break
        cikti.append((f"buyuk:{sira}", "".join(parcalar)))
    return cikti

# --- 7-10. sınır ve karıştırma üreteçleri (golden'ın kapsama duyarlılığı: pencere boyutları, varlıklar, boşluk kümesi, etiket çorbası) -----------------------

ORTUK_CIFTLER = (
    ("<p>a", "{d}x<p>y"), ("<p>a", "{d}x<div>y"), ("<p>a", "{d}x<ul>y"), ("<li>a", "{d}x<li>y"), ("<dd>a", "{d}x<dt>y"), ("<dt>a", "{d}x<dd>y"),
    ("<h1>a", "{d}x<h2>y"), ("<select><option>a", "{d}x<option>y"), ("<select><optgroup>a", "{d}x<optgroup>y"), ("<ruby><rb>a", "{d}x<rt>y"),
    ("<ruby><rt>a", "{d}x<rp>y"), ("<ruby><rtc>a", "{d}x<rb>y"), ("<table><tr><td>a", "{d}x<td>y"), ("<table><tr><td>a", "{d}x<tr><td>y"),
    ("<table><tbody><tr><td>a", "{d}x<tbody><tr><td>y"), ("<table><thead><tr><td>a", "{d}x<tfoot><tr><td>y"),
)  # fmt: skip
DOLGULAR = ("<b>", "<div>", "<nav>")
BICIM_ETIKETLERI = ("b", "i", "font", "u", "s", "code", "em", "strong", "small", "big", "tt", "nobr", "strike", "a")
VARLIK_ADLARI = ("amp", "AMP", "copy", "notit", "not", "lt", "gt", "nbsp", "eacute", "CounterClockwiseContourIntegral", "NotNestedGreaterGreater", "ampx")
VARLIK_SONEKLERI = ("", ";", "x", "=", "-", " ", "\U0001f600")
BOSLUKLAR = [chr(c) for c in range(0x110000) if chr(c).isspace()] + ["\ufeff", "\u180e", "\u200b", "\u2060", "\x00", "\x0e", "\x7f"]
CORBA_SAYISI = 900
CORBA_SOZLUGU = (
    "<html>", "<head>", "<body>", "</body>", "</html>", "<title>", "</title>", "<p>", "</p>", "<div>", "</div>", "<span>", "</span>", "<b>", "</b>", "<i>", "</i>",
    "<font color=red>", "</font>", "<a href=x>", "<a href='/y?a=1&copy=2'>", "<a>", "</a>", "<table>", "</table>", "<tbody>", "</tbody>", "<tr>", "</tr>", "<td>",
    "</td>", "<th>", "</th>", "<caption>", "<ul>", "</ul>", "<ol>", "<li>", "</li>", "<dl>", "<dt>", "<dd>", "<h1>", "</h1>", "<h2>", "<pre>", "</pre>",
    "<select>", "<option>", "</select>", "<optgroup>", "<ruby>", "<rt>", "<rp>", "</ruby>", "<nav>", "</nav>", "<template>", "</template>", "<script>", "</script>",
    "<style>", "</style>", "<textarea>", "</textarea>", "<svg>", "</svg>", "<math>", "<form>", "</form>", "<br>", "<br/>", "</br>", "<hr>", "<img src=a>", "<input>",
    "<!-- c -->", "<!doctype html>", "<![CDATA[x]]>", "<?pi?>", "<td/>", "<svg/>", "&amp;", "&copy ", "&nbsp;", "&#146;", "&#0;", "<", "< ", "<1", "</", "<!", "metin ", "kelime",
    " ", "\n", "  \t", "&", "&#", "\xa0", "<!-->", "<!--->", "<!---->", "<!-- x --!>", "<!x>", "<![x]>", "</ a>", "</a b>", "<a/>", "<b x=\">\">", "<p\n>",
)  # fmt: skip
CORBA_ADLARI = sorted(
    kodlama._BLOK | kodlama._P_KAPATAN | kodlama._KAPSAM_SINIRI | kodlama._LISTE_SINIRI | kodlama._BICIM | kodlama._BOS | kodlama._HAM_METIN | kodlama._KACIS_METNI
    | kodlama._TABLO_PARCALARI | kodlama._YABANCI | kodlama._ATILAN_METIN | frozenset({"noscript", "ruby", "rb", "rtc", "optgroup", "datalist", "frameset", "plaintext"})
)  # fmt: skip
"""Etiket çorbasında kullanılan öğe adları: `kodlama` kümelerinin birleşimi (her kümeye ait her ad en az bir kez çorbaya girebilir)."""


def _pencere_girdileri() -> list[tuple[str, str]]:
    cikti = []
    for ac, kapat in ORTUK_CIFTLER:
        for dolgu in DOLGULAR:
            for d in range(0, 7):
                cikti.append((f"pencere:ortuk:{ac}|{kapat}|{dolgu}|{d}", ac + dolgu * d + kapat.format(d="") + "z"))
    for etiket in BICIM_ETIKETLERI:
        for dolgu in ("<div>", "<p>"):
            for d in range(0, 11):
                href = " href=u" if etiket == "a" else ""
                cikti.append((f"pencere:bicim:{etiket}|{dolgu}|{d}", f"<{etiket}{href}>" + dolgu * d + f"x</{etiket}>y" + "m"))
    return cikti


def _varlik_girdileri() -> list[tuple[str, str]]:
    cikti = []
    for ad in VARLIK_ADLARI:
        for sonek in VARLIK_SONEKLERI:
            for uzatma in ("", "a" * 31):
                s = f"&{ad}{sonek}{uzatma}"
                cikti.append((f"varlik:{s[:48]}", f"<p>{s} t</p><a href=\"/q?{s}\">{s}</a><a href='/r?{s}x'>l</a><textarea>{s}</textarea>"))
    for n in (29, 30, 31, 32, 33, 40):  # 32+ basamaklı ondalık başvuru ön işlemi (`_ondalik_basvurulari_sinirla`): ham metin öğelerinde de uygulanır
        for rakamlar in ("0" * n + "65", "9" * n, "0" * n):
            for oge in ("xmp", "iframe", "noembed", "textarea", "p", "script"):
                cikti.append((f"varlik:ondalik:{oge}:{n}:{rakamlar[:3]}", f"<{oge}>a&#{rakamlar};b&#{rakamlar}c</{oge}>d"))
            cikti.append((f"varlik:ondalik:href:{n}:{rakamlar[:3]}", f"<a href=\"/&#{rakamlar};\">&#{rakamlar};</a>"))
    for uzunluk in range(28, 38):  # `[^...]{1,32};?` sınırı
        cikti.append((f"varlik:uzunluk:{uzunluk}", "<p>&" + "b" * uzunluk + ";z &" + "c" * uzunluk + "</p><a href=\"/&" + "d" * uzunluk + ";\">e</a>"))
        cikti.append((f"varlik:astral:{uzunluk}", "<p>&" + "\U0001f600" * uzunluk + ";z</p><a href=\"/&amp" + "\U0001f600" * (uzunluk // 2) + "\">e</a>"))
    return cikti


def _bosluk_girdileri() -> list[tuple[str, str]]:
    cikti = []
    for b in BOSLUKLAR:
        etiket = f"U+{ord(b):04X}"
        cikti.append((f"bosluk:{etiket}", f"<p>a{b}b</p><p>{b}</p><p>c{b}{b}d</p><p>{b}e{b}</p><table><tr><td>f{b}</td><td>{b}g</td></tr></table>"))
        cikti.append((f"bosluk:{etiket}:baglanti", f"<a href=\"{b}x{b}\">{b}t{b}u{b}</a><a href=y>{b}</a><a href=z>v<b>{b}</b>w</a>"))
        cikti.append((f"bosluk:{etiket}:govde_oncesi", f"{b}<title>t</title>{b}<head>{b}</head>{b}x"))
        cikti.append((f"bosluk:{etiket}:tablo", f"<table>{b}<tr>{b}<td>a</td>{b}</tr>{b}</table>{b}z"))
    return cikti


def _yorum_parca_girdileri() -> list[tuple[str, str]]:
    """Parçaya bağlı stdlib davranışı: `<!-->`/`<!--->` ardından, tamponda henüz görünmeyen bir `-->` var mı (`parse_comment`: önce `--!?>` aranır, bulunmazsa `-?>` ile anında kapanır)."""
    cikti = []
    for on in (0, 3, 60, 61, 62, 63, 64, 65):
        for acilis in ("<!-->", "<!--->"):
            for ara in (2, 70):
                cikti.append((f"yorum_parca:{on}:{acilis}:{ara}", "a" * on + acilis + "<p>b</p>" + "c" * ara + "-->d<p>e</p>"))
    return cikti


def _corba_girdileri() -> list[tuple[str, str]]:
    import random

    r = random.Random(20261220)
    cikti = []
    for sira in range(CORBA_SAYISI):
        n = r.randint(6, 45)
        parcalar = []
        for _ in range(n):
            if r.random() < 0.45:
                ad = r.choice(CORBA_ADLARI)
                parcalar.append(r.choice((f"<{ad}>", f"<{ad}>", f"</{ad}>", f"<{ad} x=1>", f"<{ad}/>")))
            else:
                parcalar.append(r.choice(CORBA_SOZLUGU))
        cikti.append((f"corba:{sira}", "".join(parcalar)))
    return cikti


# --- kayıt -----------------------------------------------------------------------------------------------------


def _hesapla(islev) -> tuple[object, str | None]:
    try:
        return islev(), None
    except AdaptorHatasi as h:
        return None, f"{h.sebep}/{h.ayrinti}"


PARCA_DENEMELERI = (1, 7, 64)
PARCA_AZAMI_GIRDI = 6_000
"""Besleme parçası bağımsızlığı denemesi (aşağıda) bu uzunluğa kadar girdilerde yapılır (1 karakterlik parçada tek devasa etiket ikinci dereceden yavaşlar)."""


def _parca_ciktilari(html: str, beklenen: tuple) -> dict | None:
    """Python çıktısı besleme parçası boyutuna bağlı mı? (`test_cikti_besleme_parcasi_boyutundan_bagimsizdir` yalnız seçili belgeleri sınar; burada altındaki HER girdi sınanır.)
    Bağlıysa (stdlib `parse_comment`: `<!-->` ardından, tamponda henüz görünmeyen bir `-->` var mı?) Python'un HER parça boyutundaki çıktısı `{parça: {metin, baglantilar}}`
    olarak döner: TS testi o kayıtta aynı parça boyutlarında AYNI (parçaya bağlı) çıktıyı üretmelidir. Bağımsızsa `None`."""
    if len(html) > PARCA_AZAMI_GIRDI:
        return None
    eski = kodlama.HTML_BESLEME_PARCASI
    ciktilar: dict = {}
    bagimli = False
    try:
        for parca in PARCA_DENEMELERI:
            kodlama.HTML_BESLEME_PARCASI = parca
            m, h_m = _hesapla(lambda: kodlama.html_metne(html))
            b, h_b = _hesapla(lambda: kodlama.html_baglantilari(html))
            if h_m is not None or h_b is not None:
                raise SystemExit(f"parça bağımlılığı denemesinde beklenmeyen hata: {h_m} {h_b}")
            if (m, h_m, b, h_b) != beklenen:
                bagimli = True
            ciktilar[str(parca)] = {"metin": m, "baglantilar": [list(c) for c in b]}
    finally:
        kodlama.HTML_BESLEME_PARCASI = eski
    return ciktilar if bagimli else None


def _kayit(kaynak: str, html: str) -> dict:
    metin, h_metin = _hesapla(lambda: kodlama.html_metne(html))
    baglantilar, h_baglanti = _hesapla(lambda: kodlama.html_baglantilari(html))
    parca_ciktilari = _parca_ciktilari(html, (metin, h_metin, baglantilar, h_baglanti))
    sinirli, h_sinirli = _hesapla(lambda: kodlama.html_baglantilari_sinirli(html, None, SINIRLI_AZAMI))
    htm, h_htm = _hesapla(lambda: kodlama.html_baglantilari_sinirli(html, _kabul_htm, 1))
    hatalar = {h_metin, h_baglanti, h_sinirli, h_htm}
    if len(hatalar) == 1 and None not in hatalar:
        kayit = {"kaynak": kaynak, "girdi": html, "hata": h_metin}
        if parca_ciktilari:
            kayit["parca_ciktilari"] = parca_ciktilari
        return kayit
    kayit = {"kaynak": kaynak, "girdi": html}
    if parca_ciktilari:
        kayit["parca_ciktilari"] = parca_ciktilari
    if h_metin is None:
        kayit["metin"] = metin
    else:
        kayit["metin_hata"] = h_metin
    if h_baglanti is None:
        kayit["baglantilar"] = [list(c) for c in baglantilar]
    else:
        kayit["baglantilar_hata"] = h_baglanti
    if h_sinirli is None:
        kayit["baglantilar_sinirli_50"] = [list(c) for c in sinirli[0]]
        kayit["kesildi_50"] = sinirli[1]
    else:
        kayit["baglantilar_sinirli_50_hata"] = h_sinirli
    if h_htm is None:
        kayit["baglantilar_htm_1"] = [list(c) for c in htm[0]]
        kayit["kesildi_htm_1"] = htm[1]
    else:
        kayit["baglantilar_htm_1_hata"] = h_htm
    return kayit


SABIT_KUMELER = (
    "ATILAN_METIN ATILAN_BAGLANTI BLOK HUCRE BOS TABLO_PARCALARI BASLIK_ETIKETLERI TABLO_BAGLAMI FOSTER_DISI TABLO_BASLANGICLARI GOVDE_PARCALARI BICIM YABANCI "
    "TEKIL_ETIKETLER BITIS_OZEL HAM_METIN KACIS_METNI P_KAPATAN KAPSAM_SINIRI LISTE_SINIRI BASLIKLAR TABLO_SINIRI"
).split()
SABIT_SAYILAR = ("BICIM_PENCERESI", "ORTUK_PENCERE")


def _sabitleri_yaz() -> int:
    """`kodlama` öğe kümeleri ve sayısal pencere sabitleri (TS `HTML_SABITLERI` bununla karşılaştırılır: kümelerdeki yazım hatasını yakalar)."""
    sabitler: dict = {ad: sorted(getattr(kodlama, "_" + ad)) for ad in SABIT_KUMELER}
    sabitler["SAYILAR"] = {ad: getattr(kodlama, "_" + ad) for ad in SABIT_SAYILAR}
    sabitler["SAYILAR"].update(
        {ad: getattr(kodlama, ad) for ad in ("HTML_AZAMI_KARAKTER", "HTML_BESLEME_PARCASI", "HTML_YAPI_AZAMI_KARAKTER")}
    )
    sabitler["ORTUK_KAPANIS"] = {
        ad: [[sorted(kapanir), sorted(sinir), pencere] for kapanir, sinir, pencere in kurallar] for ad, kurallar in sorted(kodlama._ORTUK_KAPANIS.items())
    }
    SABITLER_CIKTI.write_text(json.dumps(sabitler, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print(f"sabitler → {SABITLER_CIKTI}")
    return len(sabitler)


def main() -> int:
    _sabitleri_yaz()
    test_girdileri, ozet = _test_girdilerini_topla()
    girdiler: dict[str, set[str]] = {}

    def ekle(kaynak: str, html: str) -> None:
        if len(html) <= BUYUK_AZAMI + 20_000:
            girdiler.setdefault(html, set()).add(kaynak)

    for html, kaynaklar in test_girdileri.items():
        for k in kaynaklar:
            ekle(k, html)
    for uretec in (_farksal_girdileri, _fixture_girdileri, _uretec_girdileri, _sekil_girdileri, _buyuk_girdiler, _pencere_girdileri, _varlik_girdileri, _bosluk_girdileri, _yorum_parca_girdileri, _corba_girdileri):
        for kaynak, html in uretec():
            ekle(kaynak, html)

    # Belirleyici sıra: önce kaynak etiketi (ilk), sonra girdi. Aynı girdi birden çok kaynaktan geldiyse en küçük etiket + sayı yazılır.
    sirali = sorted(girdiler.items(), key=lambda oge: (min(oge[1]), oge[0]))
    kayitlar = []
    for html, kaynaklar in sirali:
        etiket = min(kaynaklar) + (f" (+{len(kaynaklar) - 1})" if len(kaynaklar) > 1 else "")
        kayitlar.append(_kayit(etiket, html))

    CIKTI.parent.mkdir(parents=True, exist_ok=True)
    govde = "[\n" + ",\n".join(json.dumps(k, ensure_ascii=False, separators=(",", ":")) for k in kayitlar) + "\n]\n"
    CIKTI.write_text(govde, encoding="utf-8", newline="\n")

    hatali = sum(1 for k in kayitlar if "hata" in k)
    print(f"{len(kayitlar)} kayıt ({hatali} hata kaydı), {len(govde.encode('utf-8')) / 1024:.0f} KiB → {CIKTI}")
    print(f"test girdisi: {len(test_girdileri)} ({ozet})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
