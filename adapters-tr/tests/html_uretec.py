"""Farksal test için tohumlu rastgele HTML üreteci (P3 düzeltme turu 1).

İki seviye (ikisinde de yeni çıkarıcı ESKİ lexbor çıkarıcısıyla BİREBİR aynı çıktıyı vermelidir; `tests/test_html_farksal.py`):

- `"A"`: geçerli belgeler (iç içe blok/satır içi/tablo/liste/tanım listesi/bağlantı, `head`, `title`, `script`, `style`, `nav`, yorum, varlık, `br`).
- `"B"`: gerçekçi özensizlik: kapatılmayan `p`/`li`/`td`/`th`/`tr`/`dt`/`dd`, büyük harf etiketler, tırnaksız/tek tırnaklı öznitelikler, `<br/>`.

KAPSAM DIŞI (eski ayrıştırıcıyla bilerek farklı davranan, `test_html_farksal.py` içinde ayrıca sabitlenen kalıplar): kapatılmamış ya da iç içe `<a>`,
`<a>` içinde blok öğe (HTML5 "adoption agency"/yeniden kurulum bağlantıyı böler/çoğaltır), tablo içindeki öğelerin tablonun önüne taşınması, numaralı
karakter başvurusuyla yazılan denetim karakterleri, `<frameset>`. Üreteç bunları üretmez.
"""

import random

KELIME = [
    "madde", "Kanun", "Türk", "5237", "ğüşiöç", "&amp;", "&lt;b&gt;", "&nbsp;", "&copy;", "&#146;", "A&B", "x &lt; y", "ve", "gereğince", "(1)", "fıkra",
]  # fmt: skip
SATIR_ICI = "b i span font em strong u small sup sub code".split()
BLOK = "p div h1 h2 h3 blockquote pre center section article".split()


def _metin(r: random.Random) -> str:
    return " ".join(r.choice(KELIME) for _ in range(r.randint(1, 5))) + r.choice(["", " ", "\n", "  \n "])


def _satir_ici(r: random.Random, d: int, sev: str, icinde_a: bool = False) -> str:
    cikti = []
    for _ in range(r.randint(1, 4)):
        x = r.random()
        if x < 0.45 or d > 3:
            cikti.append(_metin(r))
        elif x < 0.70:
            ad = r.choice(SATIR_ICI)
            cikti.append(f"<{ad}>" + _satir_ici(r, d + 1, sev, icinde_a) + f"</{ad}>")
        elif x < 0.82 and not icinde_a:
            href = r.choice(["/x", "y.htm?a=1&amp;b=2", "?q=1&copy=2", "  /z  ", "https://example.test/a%20b", "#"])
            tirnak = r.choice(['"', "'"]) if sev == "B" else '"'
            cikti.append(f"<a href={tirnak}{href}{tirnak}>" + _satir_ici(r, d + 1, sev, True) + "</a>")
        elif x < 0.88:
            cikti.append(r.choice(["<br>", "<br/>", "<BR>"]) if sev == "B" else "<br>")
        elif x < 0.93:
            cikti.append("<!-- not -->")
        elif x < 0.96:
            cikti.append("<script>var a = '<b>';</script>")
        else:
            cikti.append(r.choice(["<style>p{color:red}</style>", "<img src=a.png>", "&nbsp;"]))
    return "".join(cikti)


def _liste(r: random.Random, d: int, sev: str) -> str:
    ad = r.choice(["ul", "ol"])
    ogeler = []
    for _ in range(r.randint(1, 4)):
        ic = _satir_ici(r, d + 1, sev)
        if d < 2 and r.random() < 0.25:
            ic += _liste(r, d + 1, sev)
        ogeler.append("<li>" + ic + ("</li>" if sev == "A" or r.random() < 0.5 else ""))
    return f"<{ad}>" + "".join(ogeler) + f"</{ad}>"


def _tablo(r: random.Random, d: int, sev: str) -> str:
    parcalar = ["<table>"]
    if r.random() < 0.2:
        parcalar.append("<caption>" + _metin(r) + "</caption>")
    govde = r.random() < 0.4
    if govde:
        parcalar.append("<tbody>")
    for _ in range(r.randint(1, 3)):
        parcalar.append("<tr>")
        for _ in range(r.randint(1, 3)):
            h = r.choice(["td", "td", "th"])
            ic = _satir_ici(r, d + 1, sev)
            if d < 2 and r.random() < 0.15:
                ic += _tablo(r, d + 1, sev)
            if r.random() < 0.2:
                ic = "<p>" + ic + ("</p>" if sev == "A" or r.random() < 0.5 else "")
            parcalar.append(f"<{h}>" + ic + (f"</{h}>" if sev == "A" or r.random() < 0.5 else ""))
        parcalar.append("</tr>" if sev == "A" or r.random() < 0.5 else "")
    if govde:
        parcalar.append("</tbody>")
    parcalar.append("</table>")
    return "".join(parcalar)


def _tanim_listesi(r: random.Random, d: int, sev: str) -> str:
    parcalar = ["<dl>"]
    for _ in range(r.randint(1, 3)):
        parcalar.append("<dt>" + _satir_ici(r, d + 1, sev) + ("</dt>" if sev == "A" or r.random() < 0.5 else ""))
        parcalar.append("<dd>" + _satir_ici(r, d + 1, sev) + ("</dd>" if sev == "A" or r.random() < 0.5 else ""))
    parcalar.append("</dl>")
    return "".join(parcalar)


def _blok(r: random.Random, d: int, sev: str) -> str:
    x = r.random()
    if x < 0.40:
        ad = r.choice(BLOK)
        ic = _satir_ici(r, d, sev)
        if d < 2 and r.random() < 0.3:
            ic += _blok(r, d + 1, sev)
        kapanis = "" if ad == "p" and sev == "B" and r.random() < 0.5 else f"</{ad}>"
        return f"<{ad}>" + ic + kapanis
    if x < 0.55:
        return _liste(r, d, sev)
    if x < 0.75:
        return _tablo(r, d, sev)
    if x < 0.82:
        return _tanim_listesi(r, d, sev)
    if x < 0.90:
        return _satir_ici(r, d, sev)
    if x < 0.93:
        return "<hr>"
    if x < 0.96:
        return "<nav>menü <a href='/m'>m</a></nav>"
    return "<div>" + _blok(r, d + 1, sev) + "</div>" if d < 3 else _metin(r)


def belge(r: random.Random, seviye: str) -> str:
    """Tek bir rastgele belge (`seviye`: `"A"` ya da `"B"`)."""
    if seviye not in ("A", "B"):
        raise ValueError(seviye)
    kök = r.random()
    if kök < 0.5:
        bas = "<!DOCTYPE html><html><head><title>Başlık&amp;1</title><meta charset=utf-8><style>b{}</style><script>x()</script></head><body>"
        son = "</body></html>"
    elif kök < 0.65:
        bas, son = "<body>", "</body>"
    else:
        bas, son = "", ""
    return bas + "".join(_blok(r, 0, seviye) for _ in range(r.randint(1, 5))) + son


def belgeler(seviye: str, tohum: int, adet: int) -> list[str]:
    r = random.Random(tohum)
    return [belge(r, seviye) for _ in range(adet)]
