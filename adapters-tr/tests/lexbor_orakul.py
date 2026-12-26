"""Farksal test kâhini: ESKİ lexbor tabanlı `html_metne`/`html_baglantilari_sinirli` çekirdeği (Task P3 düzeltme turu 1).

Üretim kodu artık lexbor kullanmaz (`hukuk_tr/kodlama.py`: ağaç kurmayan, doğrusal `html.parser`). Bu dosya yalnız testlerde,
yeni çıkarıcının eski anlamı koruduğunu göstermek için eski çekirdeği AYNEN saklar: ağaç kuran HTML5 ayrıştırıcısı, `body` kökü,
`script`/`style`/`nav` atlama, blok/hücre ayırıcıları, boşluk indirgeme. Boyut tavanı ve süzgeçler YOKTUR: kâhin yalnız olağan
(düşmanca olmayan) girdilerle çağrılmalıdır (lexbor düşmanca girdide ikinci dereceden/bellek-yutucu çalışır).

`selectolax` yalnız geliştirme grubundadır (`pyproject.toml`); kurulu değilse bu modülü içe aktaran testler atlanır.
"""

import re
from collections.abc import Callable

from selectolax.lexbor import LexborHTMLParser

_ATILAN = frozenset({"script", "style", "nav"})
_BLOK = frozenset(
    {
        "address", "article", "aside", "blockquote", "body", "br", "caption", "dd", "details", "dialog", "div",
        "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
        "header", "hgroup", "hr", "li", "main", "ol", "p", "pre", "section", "summary", "table", "tbody", "tfoot",
        "thead", "tr", "ul",
    }
)  # fmt: skip
_HUCRE = frozenset({"td", "th"})
_BOSLUK = re.compile(r"\s+")
_YATAY_BOSLUK = re.compile(r"[^\S\n]+")
_SAF_KUCUKTUR = re.compile(r"<(?![A-Za-z/!?])")


def metin(html: str) -> str:
    """Eski `html_metne` (süzgeçsiz): etiket başlatmayan `<` `&lt;` kaçışıyla, ağaç lexbor ile kurulup metne çevrilir."""
    ag = LexborHTMLParser(_SAF_KUCUKTUR.sub("&lt;", html))
    kok = ag.body or ag.root
    if kok is None:
        return ""
    parcalar: list[str] = []
    yigin: list = [kok]
    while yigin:
        oge = yigin.pop()
        if isinstance(oge, str):
            parcalar.append(oge)
            continue
        etiket = oge.tag
        if etiket == "-text":
            parcalar.append(_BOSLUK.sub(" ", oge.text(deep=False)))
        elif etiket is None or etiket in _ATILAN or etiket.startswith("-"):
            continue
        else:
            kapanis = "\n" if etiket in _BLOK else " " if etiket in _HUCRE else ""
            if etiket in _BLOK:
                parcalar.append("\n")
            if kapanis:
                yigin.append(kapanis)
            yigin.extend(reversed(list(oge.iter(include_text=True))))
    satirlar = (_YATAY_BOSLUK.sub(" ", satir).strip() for satir in "".join(parcalar).split("\n"))
    return "\n".join(satir for satir in satirlar if satir)


def baglantilar(
    html: str, kabul: Callable[[str], bool] | None = None, azami: int | None = None
) -> tuple[list[tuple[str, str]], bool]:
    """Eski `html_baglantilari_sinirli` (süzgeçsiz)."""
    ag = LexborHTMLParser(_SAF_KUCUKTUR.sub("&lt;", html))
    sonuc: list[tuple[str, str]] = []
    for oge in ag.css("a"):
        href = oge.attributes.get("href")
        if not href or not href.strip():
            continue
        href = href.strip()
        if kabul is not None and not kabul(href):
            continue
        if azami is not None and len(sonuc) >= azami:
            return sonuc, True
        sonuc.append((href, " ".join(oge.text(deep=True, separator=" ", strip=False).split())))
    return sonuc, False
