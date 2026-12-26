"""Düşmanca/uç HTML şekilleri (P3 düzeltme turu 1): doğrusallık, bellek ve süre testlerinin ortak girdi üreteçleri.

Her üreteç `n` (yaklaşık karakter sayısı) alır ve bir `str` döndürür. Şekiller önceki bütün inceleme turlarının bulgularını toplar:

- `C1_*`: inceleme C1 sınıfları. Etkin biçimlendirme öğelerinin yeniden kurulumu (lexbor: `<p><b x=i>t` × 3000 = 40 KB → 1,65 GB RSS)
  ve iç içe `rb/rp/rt/rtc/optgroup` (lexbor: `<rt>` × 65 536 = 256 KiB → 17,5 sn);
- `YIGIN_*`: kapanmayan etiket yığınları; `HATA_*`: ayrıştırıcı hatası üreten kalıplar (yorum, geçersiz karakter başvurusu, eşleşmeyen
  kapanış...); `OZNITELIK_*`: tek etikette 100 binlerce öznitelik; `GIZLEYICI_*`: bağlam (yorum, ham metin, sahte yorum) içinde gizlenen
  çok öznitelikli etiketler (önceki turların eski süzgeç atlatmaları);
- çıplak `<`, kapanmayan `<!--`, kapanmayan etiket/tırnak.

Bu şekiller yeni (ağaçsız) ayrıştırıcıda doğrusaldır; eski lexbor ayrıştırıcısında çoğu ikinci dereceden ya da bellek yutucudur.
"""

from collections.abc import Callable

Sekil = Callable[[int], str]


def _tekrar(parca: str) -> Sekil:
    return lambda n: parca * max(1, n // len(parca))


def _sayacli(sablon: str) -> Sekil:
    """`sablon.format(i=0, 1, 2...)` tekrarı (≈ `n` karakter): öznitelik değeri HER tekrarda farklıdır (lexbor'un "Noah'ın gemisi" budaması aynı
    öznitelikli kopyaları üçle sınırlar; inceleme C1 girdileri bu yüzden `x={i}` kullanır, sabit `x=1` hızlıdır)."""

    def uret(n: int) -> str:
        ortalama = len(sablon.format(i=n // 10))
        return "".join(sablon.format(i=i) for i in range(max(1, n // ortalama)))

    return uret


def _oznitelikler(sablon: str, ayirici: str = " ", on: str = "<a ", son: str = ">x</a>") -> Sekil:
    """Tek etikette `sablon.format(i=...)` özniteliklerinden yaklaşık `n` karakterlik bir etiket."""

    def uret(n: int) -> str:
        adet = max(1, n // (len(sablon.format(i=100_000)) + len(ayirici)))
        return on + ayirici.join(sablon.format(i=i) for i in range(adet)) + son

    return uret


def _gizleyicili(gizleyici: str, kotu: Sekil) -> Sekil:
    return lambda n: gizleyici + kotu(n) + '<p x="y">'


def _ic_ice(n: int) -> str:
    return '<a x="' + "<b " * (n // 3) + '">metin</a>'


# --- C1: etkin biçimlendirme yeniden kurulumu ve iç içe ruby/optgroup ---------------------------------------

C1_BICIMLENDIRME = {
    "p_b_oznitelikli": _sayacli("<p><b x={i}>t"),
    "li_b_oznitelikli": _sayacli("<li><b x={i}>t"),
    "dd_b_oznitelikli": _sayacli("<dd><b x={i}>t"),
    "p_font_renk": _sayacli("<p><font color={i}>t"),
    "p_i_oznitelikli": _sayacli("<p><i x={i}>t"),
    "div_b_kapanisli": _sayacli("<div><b x={i}>t</div>"),
    "big_p": _sayacli("<big x={i}><p>"),
    "tablo_b": _sayacli("<table><b x={i}>t"),
    "td_b": _sayacli("<td><b x={i}>t"),
    "td_a_href": _sayacli("<td><a href={i}>t"),
    "p_a_href": _sayacli("<p><a href={i}>t"),
}
C1_RUBY = {
    "rt": _tekrar("<rt>"),
    "rp": _tekrar("<rp>"),
    "rb": _tekrar("<rb>"),
    "rtc": _tekrar("<rtc>"),
    "optgroup": _tekrar("<optgroup>"),
    "option": _tekrar("<option>"),
    "ruby_karisik": _tekrar("<rt><rp><rb><rtc>"),
    "rt_metinli": _tekrar("<rt>x"),
}

# --- kapanmayan etiket yığınları -------------------------------------------------------------------------------

YIGIN = {
    "div": _tekrar("<div>"),
    "dl": _tekrar("<dl>"),
    "ul": _tekrar("<ul>"),
    "pre": _tekrar("<pre>"),
    "div_metinli": _tekrar("<div>x"),
    "a": _tekrar("<a>"),
    "b_artik_kapanis": _tekrar("<b></y>"),
    "karisik": _tekrar("<div><b><i></y></z>"),
    "nav": _tekrar("<nav>"),
    "template": _tekrar("<template>"),
    "tablo_ic_ice": _tekrar("<table><tr><td>"),
    "form": _tekrar("<form>"),
    "svg": _tekrar("<svg>"),
}

# --- ayrıştırıcı hatası üreten kalıplar --------------------------------------------------------------------------

HATA = {
    "ciplak_kucuktur": _tekrar("<"),
    "ciplak_kucuktur_bosluklu": _tekrar("< "),
    "kapanmayan_yorum": lambda n: "<!--" + "x" * n,
    "ic_ice_yorum": _tekrar("<!--"),
    "ic_ice_yorum_bosluklu": _tekrar("<!-- "),
    "ani_kapanan_yorum": _tekrar("<!-->"),
    "ani_kapanan_yorum_tireli": _tekrar("<!--->"),
    "kapanmayan_cdata": lambda n: "<![CDATA[" + "x" * n,
    "cdata_yigini": _tekrar("<![CDATA["),
    "ham_notit": _tekrar("&notit;"),
    "noktalivirgulsuz_varlik": _tekrar("&nbsp"),
    "bos_sayisal_varlik": _tekrar("&#;"),
    "bos_onaltili_varlik": _tekrar("&#x"),
    "yalniz_ve": _tekrar("& "),
    "eslesmeyen_b_kapanisi": _tekrar("</b>"),
    "eslesmeyen_p_kapanisi": _tekrar("</p>"),
    "bos_etiket_kapanisi": _tekrar("</br>"),
    "tablo_disi_hucre": _tekrar("<td>"),
    "yanlis_sirali_kapanis": _tekrar("<a><b></a>"),
    "islem_yonergesi": _tekrar("<?x>"),
    "bos_kapanis_etiketi": _tekrar("</>"),
    "kapanis_rakam": _tekrar("</1>"),
    "bang_diger": _tekrar("<!x>"),
    "bang_koseli": _tekrar("<![x]>"),
    "nul_baytlari": _tekrar("a\x00"),
    "nul_etiket_icinde": _tekrar("<a\x00>"),
    "yinelenen_doctype": _tekrar("<!DOCTYPE html>"),
    "sayisal_varlik_nul": _tekrar("&#0;"),
    "sayisal_varlik_aralik_disi": _tekrar("&#x110000;"),
    "sayisal_varlik_vekil": _tekrar("&#xD800;"),
    "sayisal_varlik_asiri_buyuk": _tekrar("&#99999999999;"),
    "body_tekrari": _tekrar("<body>"),
    "html_tekrari": _tekrar("<html>"),
    "head_tekrari": _tekrar("<head>"),
    "kapanmayan_etiket": lambda n: "<a x=" + "y" * n,
    "kapanmayan_tirnak_yigini": _tekrar('<a "'),
    "kapanmayan_etiket_yigini": _tekrar("<a "),
    "kapanis_etiketi_yigini": _tekrar("</a "),
    "kapanmayan_script": lambda n: "<script>" + "x" * n,
    "kapanmayan_title": lambda n: "<title>" + "x" * n,
    "kapanmayan_textarea": lambda n: "<textarea>" + "&amp;" * (n // 5),
}

# --- tek etikette çok öznitelik ----------------------------------------------------------------------------------

OZNITELIK = {
    "degerli": _oznitelikler("a{i}=1"),
    "degersiz": _oznitelikler("a{i}"),
    "tirnakli_gt": _oznitelikler('a{i}=">"'),
    "tek_tirnakli_bosluklu": _oznitelikler("a{i}='x y'"),
    "kucuktur_ile_baslayan": _oznitelikler("<x{i}"),
    "egik_cizgi_ayirici": lambda n: "<div " + "/a" * (n // 2) + ">ic</div>",
    "kapanmayan_etiket": _oznitelikler("a{i}", son=""),
    "satir_sonu_ayirici": _oznitelikler("a{i}", ayirici="\n", on="<div\n"),
    "bitisik_cift_tirnak": _oznitelikler('a{i}="1"', ayirici="", on="<div "),
    "bitisik_tek_tirnak": _oznitelikler("a{i}='1'", ayirici="", on="<div "),
    "bosluklu_esittir": _oznitelikler('a{i} = "1"'),
    "href_cok_oznitelikli_a": _oznitelikler("a{i}=1", on='<a href="/x" ', son=">metin</a>"),
    "href_varliklari": _oznitelikler("a{i}=&amp;&copy=1", on='<a href="/x&copy=1&amp;" ', son=">metin</a>"),
}

# --- TEK devasa yapı: stdlib düzenli ifadeleri (`locatestarttagend_tolerant`, `attrfind_tolerant`, `tagfind_tolerant`) bir etiketi ARADIĞI süre bütün
# etiketin geri-izleme yığınını tutar (≈ 300 bayt/karakter, GIL'i bırakmadan). Düzeltme turu 2 (I-B): ayrıştırıcının tuttuğu tamamlanmamış yapı
# tamponu `HTML_YAPI_AZAMI_KARAKTER`'i aşarsa `html_yapi_cok_buyuk`. Bu şekiller o sınıfın üyeleridir (sınırın altında KABUL, üstünde RED). -------------

TEK_YAPI = {
    "etiket_bosluk": lambda n: "<div" + " " * n + "b>",
    "etiket_egik_cizgi": lambda n: "<div" + "/" * n + ">",
    "etiket_a_b_egik": lambda n: "<a " + "b/" * (n // 2) + ">x</a>",
    "etiket_degersiz_oznitelikler": lambda n: "<a " + "b " * (n // 2) + ">x</a>",
    "etiket_degerli_oznitelikler": lambda n: "<a " + "b = c " * (n // 6) + ">x</a>",
    "etiket_kapanmayan_tek_tirnak": lambda n: "<a b='" + "x" * n,
    "etiket_kapanmayan_cift_tirnak": lambda n: '<a b="' + "x" * n,
    "kapanis_etiketi_bosluk": lambda n: "</a" + " " * n + ">",
    "yorum_kapanmayan": lambda n: "<!--" + "-" * n,
    "bildirim_kapanmayan": lambda n: "<!DOCTYPE" + " " * n,
    "islem_yonergesi_kapanmayan": lambda n: "<?x" + " " * n,
    "cdata_kapanmayan": lambda n: "<![CDATA[" + "x" * n,
    "data_uri_gorsel": lambda n: '<p>a</p><img src="data:image/png;base64,' + "QUJD/w==" * (n // 8) + '" alt=x><p>b</p>',
}

# --- bağlam içinde gizlenen çok öznitelikli etiketler (eski süzgeç atlatmaları) -------------------------------------

_GIZLEYICILER = {
    "yorum": '<!-- <b q=" -->',
    "sahte_yorum_bang": '<!x <b q=">',
    "ham_script": '<script>if(a<b q=")</script>',
    "ham_textarea": '<textarea>if(a<b q=")</textarea>',
    "ham_title": '<title>if(a<b q=")</title>',
    "ham_iframe": '<iframe>if(a<b q=")</iframe>',
    "sahte_yorum_cdata": '<![CDATA[ <b q=">',
    "ad_icinde": '<!-- <a q=" --> " x<b=" ',
}
_KOTU_ETIKETLER = {
    "degersiz": _oznitelikler("h{i}", on="<a ", son=">"),
    "tirnakli_gt": _oznitelikler('h{i}=">"', on="<a ", son=">"),
    "bitisik_tirnakli": _oznitelikler('h{i}="v"', ayirici="", on="<a ", son=">"),
}
GIZLEYICI = {
    f"{g}_{k}": _gizleyicili(_GIZLEYICILER[g], _KOTU_ETIKETLER[k]) for g in _GIZLEYICILER for k in _KOTU_ETIKETLER
}
IC_ICE = {
    "tirnak_icinde_cok_baslangic": _ic_ice,
    "ic_ice_acik_tirnaklar": _tekrar('<a x="'),
    "ad_icinde_kucuktur_zinciri": lambda n: "<a" + "<b" * (n // 2) + ">metin</a>",
}

# --- olağan belgeler (doğrusallığın alt sınırı) -------------------------------------------------------------------

OLAGAN = {
    "duz_metin": _tekrar("kelime "),
    "paragraflar": _tekrar("<p>Kanun maddesi &amp; fıkra (1)</p>\n"),
    "tablo": _tekrar("<table><tr><td>a</td><td>b</td></tr></table>"),
    "liste": _tekrar("<ul><li>bir<li>iki</ul>"),
    "baglantilar": _tekrar('<a href="/x?a=1&amp;b=2">bağlantı</a> '),
}

# --- ham metin öğeleri (güvenlik incelemesi, I-B muafiyet açığı) -----------------------------------------------------------------------
# `cdata_elem` (script/style/xmp/iframe/noembed/noframes: ham metin; textarea/title: kaçışlı ham metin) kipinde ayrıştırıcı kapanış etiketine kadar METNİ tamponda
# tutar; tampon `</script` + ayırıcıyla başlıyorsa bu artık metin değil, tamamlanmamış bir BİTİŞ ETİKETİdir ve `>` gelince stdlib `locatetagend` düzenli ifadesi
# tüm tampon için geri-izleme yığını kurar (≈ 300 bayt/karakter). `plaintext` stdlib'de ham metin DEĞİLDİR (olağan öğe olarak ayrıştırılır; modül notu).

HAM_METIN_OGELERI = ("script", "style", "textarea", "title", "xmp", "plaintext", "iframe", "noembed", "noframes")
HAM_METIN_VARYANTLARI: dict[str, Callable[[str], Sekil]] = {
    "bitis_bosluk": lambda e: lambda n: f"<{e}></{e}" + " " * n,  # `>` yok: tamamlanmamış bitiş etiketi
    "bitis_oznitelikli": lambda e: lambda n: f"<{e}></{e} " + "a/" * (n // 2) + ">x",  # `>` en sonda: tek devasa bitiş etiketi
    "metin_sonra_bitis_oznitelikli": lambda e: lambda n: f"<{e}>" + "x" * (n // 2) + f"</{e} " + "a/" * (n // 4) + ">x",  # önce metin sonra devasa bitiş etiketi
    "kapanmayan": lambda e: lambda n: f"<{e}>" + "x" * n,  # düz ham metin, hiç kapanmaz
    "etiketli_icerik": lambda e: lambda n: f"<{e}>" + "<b>x</b>" * (n // 8),  # ham metin `<` ile BAŞLAR (şablon betikleri): metin, yapı değil
}
HAM_METIN_RET_VARYANTLARI = frozenset({"bitis_bosluk", "bitis_oznitelikli", "metin_sonra_bitis_oznitelikli"})
"""Tavanda `html_yapi_cok_buyuk` ile REDDEDİLMESİ gereken varyantlar (öteki ikisi KABUL edilir: düz ham metin ve `<` ile başlayan ham metin)."""
HAM_METIN_SEKILLERI: dict[str, Sekil] = {
    f"ham_metin_{e}_{v}": uret(e) for e in HAM_METIN_OGELERI for v, uret in HAM_METIN_VARYANTLARI.items()
}
_BEKLEYEN_METIN_UZUNLUGU = 4 * 1024 * 1024
"""Tam 4 MiB: ayrıştırıcı bekleyen metni 64 KiB'tan başlayıp ikiye katlayarak tamponladığında (64 KiB × 2^k) tampon tam bu uzunluğa ulaşır ve SONRAKİ parça ardından gelen
devasa etiketle tam hizalanır (en kötü hizalama)."""
BEKLEYEN_METIN = {
    "bekleyen_metin_sonra_dev_etiket": lambda n: ("&nbsp" * (_BEKLEYEN_METIN_UZUNLUGU // 5 + 1))[:_BEKLEYEN_METIN_UZUNLUGU]
    + "<a "
    + "b/" * ((n - _BEKLEYEN_METIN_UZUNLUGU) // 2)
    + ">x</a>",
}
"""`&nbsp&nbsp...` gibi sonu tamamlanmamış karakter başvurusu yüzünden bekletilen METİN (muaf), ardından tek devasa etiket: bekleyen metnin parça büyümesi etiketi
pencereye sokmamalı."""

SEKILLER: dict[str, Sekil] = {
    **{f"c1_{ad}": f for ad, f in C1_BICIMLENDIRME.items()},
    **{f"c1_{ad}": f for ad, f in C1_RUBY.items()},
    **{f"yigin_{ad}": f for ad, f in YIGIN.items()},
    **{f"tek_{ad}": f for ad, f in TEK_YAPI.items()},
    **{f"hata_{ad}": f for ad, f in HATA.items()},
    **{f"oznitelik_{ad}": f for ad, f in OZNITELIK.items()},
    **{f"gizleyici_{ad}": f for ad, f in GIZLEYICI.items()},
    **{f"ic_ice_{ad}": f for ad, f in IC_ICE.items()},
    **{f"olagan_{ad}": f for ad, f in OLAGAN.items()},
    **HAM_METIN_SEKILLERI,
    **{f"{ad}": f for ad, f in BEKLEYEN_METIN.items()},
}

# --- hangi şekil hangi boyutta ölçülür -----------------------------------------------------------------------------
# Süre bütçesi: her şekil ayrı alt süreçte iki boyutta ölçülür (`tests/test_html_dogrusal.py`). ÇEKİRDEK (inceleme C1 sınıflarının temsilcileri, çıplak `<`,
# kapanmayan yorum, 100 binlerce öznitelik, önceki turların gizleyicileri, kapanmayan yığınlar) 1 MiB ve 4 MiB'ta; GENİŞ (kalan her kalıp) 256 KiB ve
# 1 MiB'ta ölçülür. İkisi de girdi dört katına çıkınca süre ≈ dört katı olmalıdır (ikinci dereceden büyüme 16 kat verir).

CEKIRDEK: tuple[str, ...] = (
    "c1_p_b_oznitelikli",
    "c1_li_b_oznitelikli",
    "c1_dd_b_oznitelikli",
    "c1_p_font_renk",
    "c1_p_i_oznitelikli",
    "c1_div_b_kapanisli",
    "c1_big_p",
    "c1_tablo_b",
    "c1_rt",
    "c1_rp",
    "c1_rb",
    "c1_rtc",
    "c1_optgroup",
    "hata_ciplak_kucuktur",
    "hata_kapanmayan_yorum",
    "hata_ic_ice_yorum",
    "oznitelik_degerli",
    "oznitelik_tirnakli_gt",
    "oznitelik_egik_cizgi_ayirici",
    "gizleyici_yorum_tirnakli_gt",
    "gizleyici_ham_script_tirnakli_gt",
    "gizleyici_ad_icinde_tirnakli_gt",
    "yigin_div",
    "yigin_dl",
    "yigin_tablo_ic_ice",
)
GENIS: tuple[str, ...] = tuple(ad for ad in SEKILLER if ad not in CEKIRDEK and not ad.startswith(("ham_metin_", "bekleyen_metin_")))
"""Ham metin ve bekleyen metin şekilleri tavanda ayrı testlerle ölçülür (`tests/test_html_dogrusal.py`); doğrusallık taramasına girmez."""


YAPI_SINIRINI_ASAR: frozenset[str] = frozenset(
    {
        "gizleyici_ad_icinde_bitisik_tirnakli",
        "gizleyici_ad_icinde_degersiz",
        "gizleyici_ad_icinde_tirnakli_gt",
        "gizleyici_ham_iframe_bitisik_tirnakli",
        "gizleyici_ham_iframe_degersiz",
        "gizleyici_ham_iframe_tirnakli_gt",
        "gizleyici_ham_script_bitisik_tirnakli",
        "gizleyici_ham_script_degersiz",
        "gizleyici_ham_script_tirnakli_gt",
        "gizleyici_ham_textarea_bitisik_tirnakli",
        "gizleyici_ham_textarea_degersiz",
        "gizleyici_ham_textarea_tirnakli_gt",
        "gizleyici_ham_title_bitisik_tirnakli",
        "gizleyici_ham_title_degersiz",
        "gizleyici_ham_title_tirnakli_gt",
        "gizleyici_sahte_yorum_bang_bitisik_tirnakli",
        "gizleyici_sahte_yorum_bang_degersiz",
        "gizleyici_sahte_yorum_bang_tirnakli_gt",
        "gizleyici_sahte_yorum_cdata_bitisik_tirnakli",
        "gizleyici_sahte_yorum_cdata_degersiz",
        "gizleyici_sahte_yorum_cdata_tirnakli_gt",
        "gizleyici_yorum_bitisik_tirnakli",
        "gizleyici_yorum_degersiz",
        "gizleyici_yorum_tirnakli_gt",
        "hata_cdata_yigini",
        "hata_ic_ice_yorum",
        "hata_ic_ice_yorum_bosluklu",
        "hata_kapanis_etiketi_yigini",
        "hata_kapanmayan_cdata",
        "hata_kapanmayan_etiket",
        "hata_kapanmayan_etiket_yigini",
        "hata_kapanmayan_tirnak_yigini",
        "hata_kapanmayan_yorum",
        "ic_ice_ad_icinde_kucuktur_zinciri",
        "ic_ice_ic_ice_acik_tirnaklar",
        "ic_ice_tirnak_icinde_cok_baslangic",
        "oznitelik_bitisik_cift_tirnak",
        "oznitelik_bitisik_tek_tirnak",
        "oznitelik_bosluklu_esittir",
        "oznitelik_degerli",
        "oznitelik_degersiz",
        "oznitelik_egik_cizgi_ayirici",
        "oznitelik_href_cok_oznitelikli_a",
        "oznitelik_href_varliklari",
        "oznitelik_kapanmayan_etiket",
        "oznitelik_kucuktur_ile_baslayan",
        "oznitelik_satir_sonu_ayirici",
        "oznitelik_tek_tirnakli_bosluklu",
        "oznitelik_tirnakli_gt",
        "tek_bildirim_kapanmayan",
        "tek_cdata_kapanmayan",
        "tek_data_uri_gorsel",
        "tek_etiket_a_b_egik",
        "tek_etiket_bosluk",
        "tek_etiket_degerli_oznitelikler",
        "tek_etiket_degersiz_oznitelikler",
        "tek_etiket_egik_cizgi",
        "tek_etiket_kapanmayan_cift_tirnak",
        "tek_etiket_kapanmayan_tek_tirnak",
        "tek_islem_yonergesi_kapanmayan",
        "tek_kapanis_etiketi_bosluk",
        "tek_yorum_kapanmayan",
    }
)
"""Tavan boyutunda (8 MB) `HTML_YAPI_AZAMI_KARAKTER`'i aşan TEK yapıyla (etiket, yorum, bildirim, CDATA...) sonuçlanan şekiller (62 adet; ölçüm: bütün şekiller tavan boyutunda
ayrı alt süreçte tarandı, hata `html_yapi_cok_buyuk`). Yapı sınırının altındaki boyutlarda kabul, `HTML_YAPI_AZAMI_KARAKTER` + 2 × `HTML_BESLEME_PARCASI`'nın üstünde ret ZORUNLUDUR; arada ikisi de olabilir."""

TAVAN_EN_KOTU_SEKILLER: tuple[str, ...] = (
    "tek_etiket_a_b_egik",
    "tek_etiket_bosluk",
    "tek_etiket_egik_cizgi",
    "oznitelik_egik_cizgi_ayirici",
    "tek_etiket_degersiz_oznitelikler",
)
"""Düzeltmeden ÖNCE tavanda en çok bellek tutan şekiller (tek devasa etiket; işletim sistemi tepe RSS ≈ 2,2–2,4 GB; ilk üçü inceleme raporundaki ölçüm). Düzeltmeden
sonra hepsi `html_yapi_cok_buyuk` ile reddedilir; ölçülen tepe ≤ ≈ 358 MB (`tests/test_html_dogrusal.py`)."""


def mesru_buyuk_belgeler() -> dict[str, str]:
    """İnceleme I3'ün "meşru HTML yanlış reddediliyor" örnekleri (eski bağlamsız öznitelik geçişi bunları `html_cok_derin` yapıyordu).

    Doğrusal ayrıştırıcıda hepsi KABUL edilir: öznitelik/parça sayısı sınırı yoktur. Tohum sabittir (yeniden üretilebilir).
    """
    import base64
    import random

    rng = random.Random(5)
    base64_gorsel = base64.b64encode(bytes(rng.randrange(256) for _ in range(15_000))).decode()  # `/` ve `=` içerir
    kelimeler = " ".join(f"sözcük{i}" for i in range(300))
    return {
        "data_uri_gorsel_20kb": f'<p>önce</p><img src="data:image/png;base64,{base64_gorsel}" alt="x"><p>sonra</p>',
        "meta_keywords_300_sozcuk": f'<head><meta name=keywords content="{kelimeler}"></head><p>gövde</p>',
        "a_title_300_sozcuk": f'<a href=/x title="{kelimeler}">bağlantı</a> metin',
        "svg_path_400_sayi": "<p>a</p><svg><path d=\"" + " ".join(str(i) for i in range(400)) + '"></path></svg><p>b</p>',
        "ciplak_kucuktur_sonra_300_sozcuk": f"<p>baş x<y {kelimeler} </p><p>kuyruk</p>",
    }


MESRU_BEKLENEN_METIN = {
    "data_uri_gorsel_20kb": "önce\nsonra",
    "meta_keywords_300_sozcuk": "gövde",
    "a_title_300_sozcuk": "bağlantı metin",
    "svg_path_400_sayi": "a\nb",
    "ciplak_kucuktur_sonra_300_sozcuk": "baş x\nkuyruk",
}
