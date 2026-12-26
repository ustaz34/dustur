"""Farksal test: yeni doğrusal çıkarıcı (`kodlama`) ESKİ lexbor çıkarıcısıyla (`lexbor_orakul`) karşılaştırılır (P3 düzeltme turu 1).

Amaç: regex süzgeçli lexbor yolunu `html.parser` tabanlı doğrusal çıkarıcıyla değiştirirken anlamın korunduğunu göstermek. Dört kaynak:

1. Depodaki BÜTÜN sentetik HTML fixture'ları (`fixtures/**/*.htm*` ve JSON içindeki HTML dizgeleri/base64 HTML gövdeleri);
2. elle seçilmiş kenar korpusu (`KENAR`): başlık/gövde sınırları, `template`/`noscript`/`xmp`/`textarea`, tablo parçaları, varlıklar, bağlantı öznitelikleri;
3. tohumlu rastgele üreteç (`html_uretec`): seviye A geçerli belgeler, seviye B gerçekçi özensiz belgeler (kapatılmamış `p`/`li`/`td`/`dt`...);
4. BELGELENMİŞ FARKLAR (`FARKLAR`): iki çıkarıcının bilerek ayrıştığı kalıplar; her biri HEM kâhin çıktısını HEM yeni çıktıyı sabitler (bir yanın değişmesi testi bozar).

`selectolax` (lexbor) yalnız geliştirme grubundadır; kurulu değilse dosya atlanır. CI `uv sync --locked` ile kurar, yani karşılaştırma her CI koşusunda çalışır.
"""

import base64
import binascii
import json
import re
from pathlib import Path

import pytest

pytest.importorskip("selectolax", reason="farksal test kâhini (lexbor) geliştirme grubundadır")

import lexbor_orakul as orakul  # noqa: E402
from html_sekilleri import mesru_buyuk_belgeler  # noqa: E402
from html_uretec import belgeler  # noqa: E402

from hukuk_tr import kodlama  # noqa: E402

FIXTURE_DIZINI = Path(__file__).parent / "fixtures"
_BASE64 = re.compile(r"^[A-Za-z0-9+/=\s]{40,}$")

KENAR = [
    '', '   ', 'foo', '<title>t</title>foo', '<title>t</title>', '<html><head><title>t</title></head><body>b</body></html>',
    '<head><title>t</title></head>x', '<div>a<template>tt</template>b</div>', '<textarea><p>x</p></textarea>',
    '<iframe>ifr <b>x</b></iframe>after', '<noscript>ns <b>x</b></noscript>after', '<p>a<noscript>q</noscript>',
    '<head><noscript>q</noscript></head>z', '<xmp><b>x</b></xmp>', '<svg><title>st</title><text>tx</text></svg>y', '<div><nav>a</div>b',
    '<p>x<nav>n</nav>y', '<nav>a<nav>b</nav>c</nav>d', '<a href=x>t<script>js</script>u</a>', '<a href=x>foo<b>bar</b>baz</a>',
    '<a href=x>a</span>b</a>', 'a</div>b', 'a</p>b', 'a</br>b', '<table>x<tr><td>c</table>d', 'a<table>b<tr><td>c</table>d', '<td>a<td>b',
    '<table><tr><td>a<td>b<tr><td>c</table>', 'x<![CDATA[y>z]]>w', '<svg><![CDATA[y]]></svg>', 'x<?php foo ?>y', 'x<!-- c -->y', 'a\x00b',
    'a&#0;b', 'a&nbsp;b', 'a&copy=b', 'a&amp b', "<a href='?a=1&copy=2'>x</a>", "<a href='?a=1&copy;2'>x</a>",
    "<a href='x?a=1&amp;b=2'>x</a>", '<a href=x>y</a><a href=z>w', '<ul><li><a href=a>1<li><a href=b>2</ul>', '<a href=x>1<a href=y>2</a>',
    "<a>no</a><a href=' '>sp</a><a href>none</a>", 'a<b', 'a < b', 'x<1', 'a<3b>c', '<br>a<br/>b<hr>c', '<pre>a\n b\n</pre>c',
    '<select><option>a<option>b</select>', '<body>a</body>b</html>c', '\xa0 a \xa0 b', '<p>a\u2028b\x85c\x1cd</p>',
    '<template><a href=x>t</a></template>', '<nav><a href=x>t</a></nav>', '<svg><a href=x>t</a></svg>',
    '<a href=x>a<template>tt</template>b</a>', '<a href=x>a<!-- c -->b</a>', '<a href=x>a<br>b</a>', '<a href=x>a</p>b</a>',
    '<a href=x>a</br>b</a>', '<a href=x>a<![CDATA[q]]>b</a>', '<a href=x>a<svg><![CDATA[q]]></svg>b</a>', '<a href=x>a<td>b</td>c</a>',
    '<table><tr><td><a href=x>a<td>b</table>', '<a href=x>a<!DOCTYPE html>b</a>', '<a href=x>a<?pi x>b</a>', '<a href=x>1<b>2</a>3</b>4',
    '<a href=x><b>1</a>2</b>', '<a href=x>a&amp;b</a>', '<a href=x>a<body>b</a>', '<a href=x>a<html>b</a>', '<a href=x>a<head>b</a>',
    '<a href="x" href="y">d</a>', '<A HREF=X>U</A>', '<a href=x/>t</a>', '<a\nhref=\nx\n>t</a>', "<a href='x\ny'>t</a>",
    '<a href="x&#10;y">t</a>', "<a href='&#x41;&#66;&bogus;&amp&lt'>t</a>", '<a href=x>&notit;</a>', "<a href='&notit;'>t</a>",
    "<a href='&not;it'>t</a>", "<a href='a&ampb'>t</a>", "<a href='a&amp=b'>t</a>", "<a href='a&amp;b'>t</a>", "<a href='a&AMP b'>t</a>",
    "<a href='&#0;&#128;&#x9F;'>t</a>", '<a href="&quot;">t</a>',
    # düzeltme turu 2, M-3: tablo bağlamında `<table>` dış tabloyu kapatır; `<td>`/`<tr>` örtük `tbody`/`tr` açar
    '<table>A<table></table>B', '<table>A<table><tr><td>c</table>B', '<table><td>Turk </tr>- a) x', '<table><tr>x<td>a</td></tr></table>y', '<table><td>a<td>b<tr><td>c</table>',
    '<table><thead><td>h</thead><tbody><td>d</table>', '<table>t<tbody>u<tr>v<td>w</td></tr></tbody>z</table>q',
]  # fmt: skip

# (ad, html, kâhin metni, yeni metin, kâhin bağlantıları, yeni bağlantılar, gerekçe)
FARKLAR = [
    (
        "sayisal_varlik_denetim_karakteri",
        "a&#1;b",
        "a\x01b",
        "ab",
        [],
        [],
        "`html.unescape` HTML5'in aksine denetim karakterine çözülen sayısal başvuruyu (U+0001...) siler; metinde görünmez karakterin yokluğu istenir.",
    ),
    (
        "sayisal_varlik_karakter_degil",
        "a&#xFFFE;b",
        "a\ufffeb",
        "ab",
        [],
        [],
        "Aynı neden: Unicode 'karakter olmayan' kod noktaları (U+FFFE, U+10FFFF...) silinir.",
    ),
    (
        "kapatilmamis_a_yeniden_kurulum",
        "<p><a href=x>t</p><p>more",
        "t\nmore",
        "t\nmore",
        [("x", "t"), ("x", "more")],
        [("x", "t")],
        "HTML5 ağaç kurucusu kapatılmamış `<a>`yı sonraki bloklarda KLONLAR ('active formatting elements' yeniden kurulumu): lexbor aynı href'li hayalet "
        "bağlantılar üretir. Akış çıkarıcısı bağlantıyı kapanışında bir kez verir; metin aynıdır. Bu yeniden kurulum aynı zamanda lexbor'un süper-doğrusal "
        "maliyet kaynağıdır (düzeltme turu 1, C1).",
    ),
    (
        "a_icinde_blok",
        "<p><a href=x>t<div>u</div>v</a>w</p>",
        "t\nu\nvw",
        "t\nu\nvw",
        [("x", "t"), ("x", "u"), ("x", "v")],
        [("x", "t")],
        "`<a>` içindeki blok öğe `<p>`yi kapatır; HTML5 bağlantıyı üç parçaya böler ('adoption agency'). Akış çıkarıcısı tek bağlantı verir (metin aynıdır).",
    ),
    (
        "frameset_belgesi",
        "<frameset><frame></frameset>x",
        "",
        "x",
        [],
        [],
        "`<frameset>` belgesinde lexbor `body` kurmaz (eski çıkarıcı boş döner); akış çıkarıcısı metni korur. Gerçek kaynaklarda çerçeve belgesi yoktur.",
    ),
    (
        "bozuk_tabloda_yetim_kapanis",
        "<ol><br>a <table></ol>a\n</table>",
        "a a",
        "a\na",
        [],
        [],
        "Tablo içinde eşsiz `</ol>`: HTML5 tablo bağlamı/foster parenting ayrıntıları (yalnız satır sonu farkı; metin aynı).",
    ),
    (
        "p_icinde_tablo_quirks_modu",
        "<p>x<table>Sube",
        "xSube",
        "x\nSube",
        [],
        [],
        "lexbor DOCTYPE'siz belgeyi quirks modunda ayrıştırır: `<table>` açık `<p>`yi kapatmaz, tablonun önüne alınan metin `<p>` içinde kalır. Bu çıkarıcı "
        "standart modu uygular (`<table>` `<p>`yi kapatır). Fark yalnız tablo içine DOĞRUDAN yazılan metinde (foster parenting) görünür; metin aynı, satır sonu farklı.",
    ),
]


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
    """JSON dizgesi HTML ise kendisi, base64 ise çözülmüş hâli."""
    cikti = []
    if "<" in dizge and ">" in dizge:
        cikti.append(dizge)
    elif _BASE64.match(dizge):
        try:
            cozulmus = kodlama.baytlari_coz(base64.b64decode(dizge, validate=False), None)[0]
        except (binascii.Error, ValueError, Exception):  # noqa: BLE001 - base64 gibi görünen sıradan metin
            return cikti
        if "<" in cozulmus and ">" in cozulmus:
            cikti.append(cozulmus)
    return cikti


def _fixture_html_korpusu() -> list[tuple[str, str]]:
    cikti: list[tuple[str, str]] = []
    for yol in sorted(FIXTURE_DIZINI.rglob("*")):
        goreli = yol.relative_to(FIXTURE_DIZINI).as_posix()
        if yol.suffix in {".htm", ".html"}:
            cikti.append((goreli, kodlama.baytlari_coz(yol.read_bytes(), None)[0]))
        elif yol.suffix == ".json":
            for sira, dizge in enumerate(_json_dizgeleri(json.loads(yol.read_text(encoding="utf-8")))):
                for aday in _html_adaylari(dizge):
                    cikti.append((f"{goreli}#{sira}", aday))
    return cikti


FIXTURE_KORPUSU = _fixture_html_korpusu()


def _kabul_htm(href: str) -> bool:
    return href.endswith((".htm", ".html"))


def _esit_mi(html: str) -> None:
    assert kodlama.html_metne(html) == orakul.metin(html), "metin"
    for kabul, azami in ((None, None), (None, 2), (_kabul_htm, None), (_kabul_htm, 1), (None, 0)):
        assert kodlama.html_baglantilari_sinirli(html, kabul, azami) == orakul.baglantilar(html, kabul, azami), f"baglanti kabul={kabul} azami={azami}"


def test_fixture_korpusu_anlamli_boyutta():
    adlar = {ad.split("#")[0] for ad, _ in FIXTURE_KORPUSU}
    assert len(FIXTURE_KORPUSU) >= 12 and {"rg/sentetik_fihrist_20261218.htm", "mevzuat_gov/sentetik_iframe_9001.htm"} <= adlar
    assert any(ad.startswith("bedesten/sentetik_belge_html.json") for ad, _ in FIXTURE_KORPUSU)  # base64 HTML gövdesi çözüldü


@pytest.mark.parametrize(("ad", "html"), FIXTURE_KORPUSU, ids=[ad for ad, _ in FIXTURE_KORPUSU])
def test_fixture_html_kâhinle_ayni(ad, html):
    _esit_mi(html)


@pytest.mark.parametrize("html", KENAR, ids=[f"k{i:02d}" for i in range(len(KENAR))])
def test_kenar_korpusu_kahinle_ayni(html):
    _esit_mi(html)


@pytest.mark.parametrize("ad", list(mesru_buyuk_belgeler()))
def test_i3_mesru_belgeler_kahinle_ayni(ad):
    _esit_mi(mesru_buyuk_belgeler()[ad])


@pytest.mark.parametrize("seviye", ["A", "B"])
@pytest.mark.parametrize("tohum", [1, 7, 31])
def test_rastgele_belgeler_kahinle_ayni(seviye, tohum):
    sayac = 0
    for html in belgeler(seviye, tohum, 400):
        _esit_mi(html)
        sayac += 1
    assert sayac == 400


@pytest.mark.parametrize(("ad", "html", "k_metin", "y_metin", "k_baglanti", "y_baglanti", "gerekce"), FARKLAR, ids=[f[0] for f in FARKLAR])
def test_belgelenmis_farklar_iki_yanda_sabit(ad, html, k_metin, y_metin, k_baglanti, y_baglanti, gerekce):
    assert orakul.metin(html) == k_metin and orakul.baglantilar(html)[0] == k_baglanti, "kâhin çıktısı değişti"
    assert kodlama.html_metne(html) == y_metin and kodlama.html_baglantilari(html) == y_baglanti, "yeni çıktı değişti"
    assert (k_metin, k_baglanti) != (y_metin, y_baglanti) and gerekce  # liste yalnız gerçek farkları içerir
