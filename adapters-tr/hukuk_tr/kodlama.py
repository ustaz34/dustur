"""Bayt → metin çözme ve HTML → metin (Task 4).

Kodlama kuralı (Global Constraints, spec §5.7.6/5): kodlama bayttan ölçülür, beyana körü körüne güvenilmez.

1. Önce sıkı UTF-8 (BOM'lu olabilir) denenir; geçerliyse sonuç budur. Sayfa `windows-1254` beyan etse bile
   baytlar geçerli UTF-8 ise UTF-8'dir (yanlış etiketli sayfalar yaygındır).
2. UTF-8 geçersizse windows-1254 kullanılır; tanımsız baytlar `\\uFFFD` olur.
3. Sonuç ≥200 harfse ve bozuk kodlama kalıpları (`Ã`, `Ä±`, `Å`, `\\uFFFD`) harflerin %0,5'inden fazlaysa
   `AdaptorHatasi("ayristirma", "kodlama")`: sessizce bozuk metin verilmez.

Geçerli UTF-8 içindeki `\\uFFFD` (kaynak metnin kendisinde kayıplı karakter) UTF-8'i geçersiz kılmaz: o metni
windows-1254 sanmak her Türkçe harfi bozardı. Böyle metin 3. adımdaki orana göre kabul ya da reddedilir.

HTML → metin ve bağlantı çıkarımı (P3 düzeltme turu 1: lexbor ağacı ve regex süzgeç yapısı KALDIRILDI)
------------------------------------------------------------------------------------------------------

**Neden.** Önceki yapı (lexbor ağacı + girdiyi ayrıştırıcıya göndermeden reddeden regex süzgeçleri) üç turda da aşıldı. Süzgeçler, ağaç
kurucusunun maliyetini girdiden TAHMİN etmeye çalışıyordu; HTML5 ağaç kurucusunun süper-doğrusal maliyet sınıfları (etkin biçimlendirme
öğeleri listesinin yeniden kurulumu, "adoption agency", yabancı öğe/ruby/optgroup yığınları...) ise her turda yeni bir girdi biçimiyle
tetikleniyordu. İnceleme C1: 40 KB'lık `<p><b x=i>t` girdisi 1,65 GB RSS'e, 256 KiB'lık iç içe `<rt>` 17,5 sn'ye çıkıyordu (düzeltme turu 1,
`tests/test_html_dogrusal.py`: eski kodda bellek izleyicisi ve süre sınırı tarafından düşürülür). Karar: ağaç yok, süzgeç yok.

**Tasarım.** Standart kütüphanenin `html.parser` AKIŞ ayrıştırıcısı (`convert_charrefs=True`) olayları (başlangıç/bitiş etiketi, veri, yorum...)
sırayla üretir; hiçbir ağaç kurulmaz. Çıkarıcı yalnız şunları tutar: açık öğelerin AD yığını (`_yigin`) ve ad başına açık sayısı (`_sayac`); her
başlangıç etiketi yığına BİR kez girer, her kapanış etiketi öğeleri BİR kez çıkarır (amortize O(1)); eşi açık olmayan kapanış etiketi HTML5 gibi yok
sayılır. Yeniden kurulum, aramalı örtük kapanış ya da yığının tamamını tarayan kural YOKTUR: örtük kapanışlar ve biçim öğesi kapanışları yığının en
üstündeki sabit sayıda öğeye bakar (`_ORTUK_PENCERE`, `_BICIM_PENCERESI`). Bu pencere yalnız yığının doğruluğunu etkiler, maliyeti sınırlar.
Metin çıkarıcısı HTML5'ten şunları uygular (hepsi `tests/test_html_cikarici.py`'de sınanır, lexbor çıktısıyla `tests/test_html_farksal.py`'de eşlenir):
`head`/`title`/`noframes` gövde değildir; `script`/`style`/`nav`/`template` alt ağacı atlanır (bağlantı çıkarımında yalnız `template`); `xmp`/`iframe`/
`noembed`/`noframes`/`script`/`style` ham metin, `title`/`textarea` kaçışlı ham metindir; `svg`/`math` içinde `<![CDATA[...]]>` metindir, HTML'de
sahte yorum; `/>` HTML öğelerinde öğeyi kapatmaz; `p`, `li`, `dd`/`dt`, başlıklar, `option`/`optgroup`, tablo parçaları ve `ruby` öğeleri örtük kapanır;
eşsiz `</p>` boş `<p>`, `</br>` bir `<br>` olur, `</body>`/`</html>` içeriği bitirmez; kapanışı görülmemiş `form` varken ikinci `form` yok sayılır; `table`
dışındaki `td`/`tr`... yok sayılır; tablo bağlamındaki METİN ve tablo-dışı öğeler tablonun ÖNÜNE yazılır ("foster parenting": yer tutucu iç içe listeler
ve çıktı hedefi, sonda yinelemesiz düzleştirilir); biçim öğesi (`a`, `b`, `font`...) kapanışı araya giren blokları kapatmaz; `<a>` içinde `<a>` ilkini
kapatır; blok/hücre ayırıcıları, boşluk indirgeme ve bağlantı metninin "metin düğümleri boşlukla birleşir" kuralı eski çıkarıcıyla aynıdır.
`href` değerinde karakter başvuruları HTML5 öznitelik kuralıyla çözülür (noktalı virgülsüz eski ad `=`/harf/rakam öncesinde çözülmez: `?a=1&copy=2`
bozulmaz); gövde metninde `html.unescape` kullanılır.

**Bilinen farklar** (eski lexbor çıkarıcısına göre; `tests/test_html_farksal.py` `FARKLAR` her birini İKİ yanıyla sabitler):
(1) denetim karakterine ya da Unicode "karakter olmayan"a çözülen sayısal başvurular (`&#1;`, `&#xFFFE;`) silinir (`html.unescape`); (2) kapatılmamış `<a>`
ya da bloklu `<a>` için lexbor, HTML5 yeniden kurulumuyla AYNI href'li hayalet bağlantılar üretir, bu çıkarıcı bağlantıyı bir kez verir (metin aynı);
(3) `<frameset>` belgesinde eski çıkarıcı boş, bu çıkarıcı metni verir; (4) lexbor DOCTYPE'siz belgeyi quirks modunda ayrıştırır: `<table>` açık `<p>`yi kapatmaz ve
tablonun önüne alınan metin (foster parenting) `<p>` içinde kalır; bu çıkarıcı standart modu uygular (`<p>x<table>Sube`: lexbor `xSube`, burada `x\nSube`; metin aynı,
yalnız satır sonu farklı); (5) tablo bağlamında eşsiz kapanış etiketi içeren belgelerde (`<ol><br>a <table></ol>a\n</table>`) yalnız satır sonu ayrıntıları ayrışabilir.
İç içe `<table>`, `<table>` doğrudan altındaki `<td>`/`<th>`/`<tr>` (örtük `tbody`/`tr`) ve tablo bağlamındaki boşluk/metin parçaları (HTML5 "in table text") MODELLENİR
(düzeltme turu 2, M-3: önceki sürümün (4) maddesi "bozuk tablolarda ayrışabilir" diye kaba bir toplamdı; kalan farklar yalnız (4) ve (5)'tir).
(6) Karakter başvurusu çözümünde 32+ basamaklı ondalık `&#...` (I-A): değeri 0x10FFFF'i aşan başvuru, HTML5 gibi, U+FFFD olur; ham metin öğelerinde (`xmp`,
`iframe`...) bu aşırı uzun başvuru da U+FFFD olur (HTML5 ham metinde çözmez; gerçek belgelerde böyle başvuru yoktur). Modellenmeyenler: `</form>`'un çocukları kapatmaması,
ikiden çok iç içe yanlış biçim öğesi için tam "adoption agency", `plaintext`, `<a>` içinde hücre sınırı geçen iç içe bağlantılar. Gerçek kaynak belgelerinde (fixture'lar ve
rastgele özensiz belgeler: `html_uretec`, seviye A/B, çok sayıda tohum) FARK YOKTUR.

**Doğrusallık ve ölçüm.** (`tests/test_html_dogrusal.py`: 131 düşmanca şekil, her biri ayrı alt süreçte; süre sınırı ve işletim sisteminin iş nesnesi (Windows: Job Object) ile sert bellek
sınırı; bellek İŞLETİM SİSTEMİNİN bildirdiği tepe çalışma kümesidir.) 1 MiB → 4 MiB'ta süre oranı ≈ 4 (doğrusal); izinli oran sınırı 6 (aşılırsa ölçüm tek başına bir kez
yinelenir). İnceleme boyutları: `<p><b x=i>t` × 3000 (40 KB) 0,04 sn (eski: 1,65 GB); iç içe `<rt>` 256 KiB 0,29 sn (eski: 17,5 sn). Tavanda (8 MB) en yavaş KABUL edilen şekil
çıplak `<` yığınıdır (≈ 14 sn; `html.parser`'ın kendisi 2 milyon `<` için ≈ 2,75 sn tutar), sonra tablo/liste yığınları (≈ 9-10 sn); `<p><b x=i>t` ≈ 7 sn.
**Bellek (tavanda, işletim sistemi tepe RSS, Windows/CPython 3.12.12; Linux/CI ölçülmedi):** olağan ve doğrusal şekiller 40-75 MB; olay başına küçük nesne üreten şekiller (çıplak
`<`, tablo/liste yığınları) en çok ≈ 228 MB (≈ 25-28 bayt/karakter); tek devasa etiket/yorum gibi YAPI SINIRINA takılan şekiller ≈ 358 MB'a kadar çıkar (aşağıda).
**DÜZELTME (düzeltme turu 2):** önceki sürümün bu notu ve raporu "tavanda en kötü bellek ≈ 464 MB / iş, ≤ 18x" diyordu; BU SAYILAR YANLIŞTI. Ölçüm, süreç içinde RSS
örnekleyen bir iş parçacığıydı; stdlib `re` tek bir uzun çağrı boyunca GIL'i tuttuğundan örnekleyici o sırada çalışamıyor, yalnız sonradan oluşan küçük listeyi görüyordu.
İşletim sistemi ölçümü AYNI şekillerde tavanda 2,2-2,4 GB tepe gösterdi (tek etikette ≈ 280-310 bayt/karakter). Ayrıca önceki bekçi yalnız `Popen.pid`'in belleğine bakıyordu:
Windows'ta venv'in `python.exe`'si gerçek yorumlayıcıyı alt süreç olarak başlatan bir başlatıcıdır (≈ 3 MB), bu yüzden sert bellek sınırı hiç tetiklenmezdi. Sınır ve toptan sonlandırma
artık PID'e değil işletim sisteminin iş nesnesine bağlıdır (`tests/dogrusal_olcum.py` `SinirliSurec`; hiçbir süreç PID'iyle aranıp öldürülmez: `tests/test_surec_guvenligi.py`).
**Bu ölçümler yalnız sentetik düşmanca girdidir; gerçek belge boyutlarının en büyüğü ELLE ölçülmelidir** (en büyük düz metin kanunun ham HTML'i): tavan (aşağıda) bu ölçülene
göre gözden geçirilmelidir.

**Yapı sınırı (düzeltme turu 2, I-B).** stdlib `html.parser`'ın başlangıç etiketi düzenli ifadeleri (`locatestarttagend_tolerant`...) TEK devasa etiketi ararken etiketin
tamamı için geri-izleme durumu tutar (≈ 300 bayt/karakter) ve bu sırada GIL'i bırakmaz (8 MB'lık tek etiket: ≈ 2,2-2,4 GB ve ≈ 2,1 sn'lik GIL tutulması). Girdiyi
önceden süzmek (etiket/tırnak sözdizimini taklit etmek) üç turda aşıldığı için YAPILMAZ; bunun yerine `_besle` girdiyi `HTML_BESLEME_PARCASI` (64 KiB) parçalarla verir ve her
beslemeden sonra AYRIŞTIRICININ KENDİ tamamlayamadığı tamponuna (`rawdata`) bakar: `HTML_YAPI_AZAMI_KARAKTER` (1 MiB) aşılırsa `ayristirma`/`html_yapi_cok_buyuk`. Düzenli
ifadelere hiçbir zaman ≈ `HTML_YAPI_AZAMI_KARAKTER + HTML_BESLEME_PARCASI` karakterden uzun pencere verilmez. Ölçüm (tavan, OS tepe): en kötü 5 şekil 2,2-2,4 GB → ≤ 358 MB, red
≈ 0,8 sn; olay döngüsünü (GIL) bekleten en uzun tek çağrı 2,1 sn → ≈ 0,3 sn (M-1; `test_en_kotu_etiket_olay_dongusunu_bir_saniyeden_uzun_durdurmaz`). Muafiyet YALNIZ bekleyen düz METİN içindir
(güvenlik incelemesi, MEDIUM): ham metin öğesinde (`script`, `style`, `xmp`, `textarea`, `title`...) ayrıştırıcı kapanış etiketine kadar metni tamponda tutar; bu tampon
kapanış etiketinin başlangıcıyla (`</script` + ayırıcı) BAŞLAMIYORSA metindir (şablon betikleri `<` ile başlayabilir; bu da metindir), BAŞLIYORSA yarım kalmış bir BİTİŞ ETİKETİdir
ve `>` gelince stdlib tüm tampon için geri-izleme yığını kurar: diğer yapılar gibi sınırlanır (`_bekleyen_yapi_mi`; eskiden `cdata_elem` kipi tümüyle muaftı ve
`<script></script a/a/...>` tavanda ≈ 2,4 GB tepe verirdi). `<` ile başlamayan, sonu tamamlanmamış karakter başvurusu yüzünden bekletilen metin (`&nbsp&nbsp...`) de muaftır. Muaf
tamponun KENDİSİ sınırlıdır: tavan girdiyi 8 MB'la sınırlar (kapanmayan `<script>` + 8 MB: ≈ 56 MB tepe) ve besleme parçası muaf tamponla birlikte en çok
`HTML_YAPI_AZAMI_KARAKTER`'e kadar büyür (parça tampon boyunca büyüseydi bekleyen metnin ardından gelen devasa etiket düzenli ifadelere tek parçada girer, ≈ 1 GB tepe verirdi).
`plaintext` stdlib'de ham metin DEĞİLDİR (olağan öğe: olağan yapı sınırı). Tamamlanmamış
yapı varken parça tamponla birlikte BÜYÜR (sabit parçada her besleme bekleyen yapıyı baştan arar ve iş tampon uzunluğunun karesiyle artardı; ikiye katlayınca toplam ≈ 2x
doğrusaldır). Çıktı parça boyutundan bağımsızdır (`test_cikti_besleme_parcasi_boyutundan_bagimsizdir`: 1 karakterlik parçalara kadar).
`HTML_YAPI_AZAMI_KARAKTER` seçimi: `<div` + 1 MiB boşluk gibi kabul edilen en büyük tek etiket ≈ 325 MB tepe verir; hedef (iş başına ≤ 400 MB) bunun altında kalır (bellek sınırla doğrusal artar:
2 MiB için ≈ 650 MB tahmin edilir, ölçülmedi). **Risk:** tek bir yapı (etiket, yorum, bildirim, CDATA) 1 MiB'ı aşan MEŞRU belge reddedilir. Bilinen en uzun MEŞRU tek yapı örneği (inceleme I3) 20 KB'lık satır içi
veri-URI'li görseldir (test: 20 KB ve 300 KB kabul; ≈ 1 MiB'ı aşan bir `img`/`meta` reddedilir; gerçek kaynaklardaki en uzun tek yapı ELLE ölçülmeli, gerekirse sınır yükseltilmelidir). Hata bilgisi sabit kodludur
(`html_yapi_cok_buyuk`; içerik taşımaz); servis 200 + sözleşme hata zarfı döner.
**Sayısal karakter başvurusu (I-A).** `html.unescape` ondalık basamakları `int()` ile okur; süreç genelinde `sys.get_int_max_str_digits()` (4300) aşılırsa çıplak `ValueError`
fırlatırdı (kaynak kontrollü `&#` + 5000 basamak → servis 500). `_ondalik_basvurulari_sinirla` 32+ basamaklı ondalık başvuruları önceden çözer (HTML5: U+FFFD); ayrıca
`_ayristir` beklenmeyen HER ayrıştırma istisnasını (içerik taşımayan) `ayristirma`/`html_ayristirilamadi` `AdaptorHatasi`'sına çevirir (iptal ve `azami` sinyalleri hariç).

**Boyut tavanı** `HTML_AZAMI_KARAKTER = 8_000_000`: en kötü doğrusal hız (≈ 1,8 sn/MiB, çıplak `<`) ile tavanda ≈ 14 sn ölçüldü (hedef ≤ 20 sn;
`test_tavan_buyuklugunde_en_yavas_kabul_edilen_sekil_hizmet_sinirinin_altinda_biter`); eski 12 milyonluk tavan bu hızda ≈ 21 sn'ye çıkardı. Tavanda iş başına bellek ≤ ≈ 358 MB
(hedef ≤ 400 MB; `test_tavanda_en_kotu_bes_sekil_isletim_sistemi_tepe_bellegi_sinirli`), tavan bu yüzden DÜŞÜRÜLMEDİ. Gerçek belgeler (düz metin kanunlar ≈ 3 milyon karakter x 1,3-2
biçimlendirme payı) tavanın altındadır.

**Olay döngüsü ve eşzamanlılık (I1/I2, M-2).** Ayrıştırma CPU işidir: olay döngüsünden `..._asenkron` işlevleri HER boyutta `HTML_YURUTUCU`'ya
(`hukuk_tr/yurutucu.py`: en çok `HTML_AYRISTIRMA_IS_PARCACIGI = 2` adlı iş parçacığı) gider; havuz doluysa iş kuyrukta bekler. Çağıran iptal edilirse
(`servis`in 45 sn sınırı: kuyrukta beklemek de bu süreye sayılır ve sınır aşılınca `zaman_asimi` döner) kuyruktaki iş HİÇ başlamaz; çalışan iş,
ayrıştırıcı her `_NABIZ_MASKESI + 1` olayda iptal işaretçisine baktığı için erken biter. Yani zaman aşımından sonra da eşzamanlı ayrıştırma sayısı
sınırdadır (`tests/test_html_yurutucu.py`, `tests/test_servis.py`). Eşzamanlı `html_metne`/`html_baglantilari` yalnız zaten bir iş parçacığında olan
çağıranlar içindir (ör. `mevzuat_gov.ara` öğe künyelerini `HTML_YURUTUCU`'da kurar; alanlar 4096 karakterle sınırlı olsa da olay döngüsünde
ayrıştırılmaz). Olay döngüsünde ayrıştırma YOKTUR. İki iş parçacığı GIL yüzünden CPU işini hızlandırmaz (iki en yavaş iş birlikte ≈ 25-28 sn < 45 sn), ama düşmanca uzun bir işin
arkasında küçük bir isteğin kuyrukta beklemesini önler; bellek artık sınırlı olduğundan (düzenli ifade yığınları GIL yüzünden art arda kurulur, toplanmaz; iki iş için ölçülen tepe
≤ ≈ 420 MB, kötümser üst sınır 358 + 228 ≈ 586 MB ≤ 800 MB hedefi) iş parçacığı sayısı 1'e DÜŞÜRÜLMEDİ (inceleme önerisinden bilinçli sapma; gerekirse tek sabit).
`baytlari_coz` olay döngüsünde çalışır (UTF-8 çözme ve bozuk-kalıp denetimi; harf sayımı yalnız bozuk kalıp varsa yapılır, M-6).

**CPython sürümü.** `html.parser` yalnız yamalı sürümlerde doğrusal ve işlev kümesi tamdır: bu modül ONLARA bağımlıdır (`pyproject.toml`
`requires-python`; içe aktarmada özellik denetimi aşağıdadır). Ölçüm: 3.12.12 doğrusal (90 KB kapanmamış `<!--` ≈ 1 ms); 3.13.5 (yamasız) aynı
girdide ≈ 6,9 sn (ikinci dereceden) ve RCDATA özellikleri yok; 3.11.9 ayrıca `<![` yığınında `AssertionError` atar. 3.13.6+ (yamalı olması beklenir) ölçülmedi: alt sınır
3.12.12'de tutuldu, 3.13.0-3.13.6 hariç tutuldu (`!=3.13.6`: yama sürümü doğrulanmadı) ve CI `python-version` 3.12.12'ye sabitlendi.
"""

import re
from collections.abc import Callable, Iterator
from html import unescape
from html.entities import html5
from html.parser import HTMLParser, attrfind_tolerant, tagfind_tolerant

from hukuk_tr.yurutucu import SinirliYurutucu
from hukuk_tr.zarf import AdaptorHatasi

if not all(hasattr(HTMLParser, ad) for ad in ("RCDATA_CONTENT_ELEMENTS", "_set_support_cdata")):  # pragma: no cover - yalnız yamasız CPython
    raise ImportError(
        "hukuk_tr.kodlama yamalı `html.parser` ister (HTML5 yorum/EOF işleme, RCDATA, `_set_support_cdata`; doğrusal çalışır): "
        "bu CPython yamasız (ölçüldü: 3.13.5 ve öncesi ikinci dereceden). Yamalı bir sürüm kullanın (>= 3.12.12); bkz. pyproject.toml `requires-python`."
    )

MOJIBAKE_KALIPLARI = ("Ã", "Ä±", "Å", "\ufffd")
MOJIBAKE_ESIK_HARF = 200
MOJIBAKE_ESIK_ORAN = 0.005

META_TARAMA_BAYT = 16384
"""`beyan_bul`un `<meta>` için baktığı en çok bayt (belgenin başı)."""
META_PENCERE_BAYT = 1024
"""Bir `<meta` başlangıcından sonra `charset` aranan en çok bayt (gerçek `<meta>` etiketleri yüz baytı geçmez)."""
_META_BASLANGIC = re.compile(rb"<meta", re.IGNORECASE)
_META_CHARSET_DEGERI = re.compile(rb"charset\s*+=\s*+[\"']?+\s*+([A-Za-z0-9_.:\-]++)", re.IGNORECASE)
"""Sahiplenicidir (geri izleme yok): boşluk, tırnak ve değer sınıfı birbirinden ayrık karakter kümeleridir, kabul edilen dizgi kümesi
değişmez. Eski desen (`<meta[^>]+?charset...`) `>` içermeyen bir `<meta<meta<meta...` yığınında her başlangıçtan sona kadar tarar ve
ikinci dereceden çalışırdı (16 KiB'ta ≈ 0,25 sn); artık her başlangıç yalnız `META_PENCERE_BAYT` bayta bakar."""
_BASLIK_CHARSET = re.compile(r"charset\s*=\s*[\"']?([^\s;\"']+)", re.IGNORECASE)


def beyan_bul(icerik_turu: str | None, bayt: bytes) -> str | None:
    """Beyan edilen kodlama: önce `Content-Type` başlığı, yoksa HTML `<meta>` (ilk 16 KiB). Küçük harfli ad ya da `None`."""
    if icerik_turu and (e := _BASLIK_CHARSET.search(icerik_turu)):
        return e.group(1).lower()
    if ad := _meta_charset(bayt[:META_TARAMA_BAYT]):
        return ad.decode("ascii").lower()
    return None


def _meta_charset(bayt: bytes) -> bytes | None:
    """İlk `<meta ... charset=<ad>` etiketinin kodlama adı. Doğrusal ve sınırlı: her `<meta` için en çok `META_PENCERE_BAYT` bayta bakılır.

    Etiketin sonu (`>`) pencere içindeyse yalnız o kadarına bakılır ve sonraki arama etiketin ardından sürer (içindeki öteki `<meta`
    başlangıçları aynı pencerede zaten görülmüştür); `>` yoksa bir sonraki `<meta` başlangıcına geçilir. `<meta` ile `charset` arasında
    en az bir bayt bulunmalıdır (eski desenle aynı: `<metacharset=x` eşleşmez).
    """
    konum = 0
    while (e := _META_BASLANGIC.search(bayt, konum)) is not None:
        bas = e.end()
        pencere = bayt[bas : bas + META_PENCERE_BAYT]
        son = pencere.find(b">")
        if son >= 0:
            pencere = pencere[:son]
        if (c := _META_CHARSET_DEGERI.search(pencere, 1)) is not None:
            return c.group(1)
        konum = bas + son + 1 if son >= 0 else bas
    return None


def baytlari_coz(b: bytes, beyan: str | None) -> tuple[str, str]:
    """`(metin, kodlama)` döner; `kodlama` `"utf-8"` ya da `"windows-1254"`.

    `beyan` (başlık/meta'dan gelen kodlama adı) yalnız ipucudur ve kararı etkilemez: bayt kanıtı beyanı geçer
    (UTF-8 baytlı sayfa `windows-1254` beyan edebilir), geri dönüş her zaman windows-1254'tür (kaynaklar Türkçedir).

    Raises:
        AdaptorHatasi: `ayristirma`/`kodlama`: sonuç bozuk kodlama kalıplarıyla dolu.
    """
    del beyan  # arayüzde var, kararda yok (yukarıdaki açıklamaya bakın)
    try:
        metin, kodlama = b.decode("utf-8-sig"), "utf-8"
    except UnicodeDecodeError:
        metin, kodlama = b.decode("cp1254", errors="replace"), "windows-1254"
    _mojibake_denetle(metin)
    return metin, kodlama


def _mojibake_denetle(metin: str) -> None:
    # Önce bozuk kalıplar sayılır (dört `str.count`, C hızında): hiç yoksa oran sıfırdır ve harfler SAYILMAZ (harf başına Python döngüsü 20 MiB'ta ≈ 1 sn
    # tutuyordu; `baytlari_coz` olay döngüsünde çalışır, düzeltme turu 2, M-6). Sonuç eski kuralla aynıdır: hata ⇔ harf ≥ eşik ve bozuk/harf > oran.
    bozuk = sum(metin.count(kalip) for kalip in MOJIBAKE_KALIPLARI)
    if not bozuk:
        return
    harf = sum(1 for c in metin if c.isalpha())
    if harf >= MOJIBAKE_ESIK_HARF and bozuk / harf > MOJIBAKE_ESIK_ORAN:
        raise AdaptorHatasi("ayristirma", "kodlama")


# --- HTML → metin ----------------------------------------------------------------------------------

_ATILAN_METIN = frozenset({"script", "style", "nav", "template"})
"""`html_metne`'nin alt ağacını (metin, ayırıcılar) atladığı öğeler. `template`: eski (lexbor) çıkarıcı içeriğini görmezdi (HTML5 ayrı belge parçası); aynı davranış korunur."""
_ATILAN_BAGLANTI = frozenset({"template"})
"""`html_baglantilari*`'nin içindeki bağlantıları ve metni görmediği öğe (eski çıkarıcıda `template` içeriği `a` aramasından da gizliydi)."""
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
_GORUNMEZ = re.compile("[\u061c\u200e\u200f\u202a-\u202e\u2061-\u2064\u2066-\u2069\ufff9-\ufffb\U000e0000-\U000e007f\U000e0100-\U000e01ef]")
"""Ekranda görünmeyen ama metinde okunan karakterler: etiket harfleri, değişke seçici ekleri, görünmez işleçler, satır arası imleri ve yön imleri. Belgeye gizli yönerge yazmaya yarar, Türkçe metinde işi yoktur."""


def gorunmezsiz(metin: str) -> str:
    """Kaynaktan gelen metinden görünmez karakterleri atar (HTML metni, bağlantı metni, PDF sayfası ve `_ortak`taki düz alan yardımcıları)."""
    return _GORUNMEZ.sub("", metin)


_BOS = frozenset(
    "area base basefont bgsound br col embed frame hr img input keygen link meta param source track wbr".split()
)
"""Boş (kapanışsız) öğeler: yığına girmez."""
_TABLO_PARCALARI = frozenset("caption col colgroup tbody td tfoot th thead tr".split())
"""`table` açık değilken HTML5 bunları yok sayar (ağaç oluşmaz); akış yorumlayıcısı da yok sayar."""
_BASLIK_ETIKETLERI = frozenset(
    "html head title meta link base basefont bgsound script style noscript template noframes".split()
)
"""Gövdeyi (`body`) başlatmayan başlangıç etiketleri: ilk başka etiket ya da boşluk dışı metin gövdeyi örtük olarak başlatır."""
_TABLO_BAGLAMI = frozenset({"table", "tbody", "thead", "tfoot", "tr"})
"""Geçerli düğüm bunlardan biriyken gelen boşluk dışı metin HTML5'te tablonun ÖNÜNE yerleştirilir ("foster parenting")."""
_FOSTER_DISI = _TABLO_PARCALARI | frozenset({"table", "form", "style", "script", "template", "input"})
"""Geçerli düğüm tablo bağlamıyken bile tabloya (ya da bağlamda) olduğu gibi eklenen başlangıç etiketleri; ÖTEKİ öğeler HTML5'te tablonun önüne alınır."""
_TABLO_BASLANGICLARI = frozenset({"table", "tr", "td", "th"})
"""Yığının üstü tablo bağlamındaysa yığını etkileyen başlangıç etiketleri (`_Ayrisici._tablo_baslangici`)."""
_GOVDE_PARCALARI = frozenset({"tbody", "thead", "tfoot"})
_BICIM = frozenset("a b big code em font i nobr s small strike strong tt u".split())
"""HTML5 biçimlendirme öğeleri: kapanış etiketleri ("adoption agency") araya giren blok öğeleri KAPATMAZ (yığından yalnız biçim öğesi çıkar)."""
_BICIM_PENCERESI = 8
"""Biçim öğesinin kapanışında yığının en üstündeki en çok bu kadar öğeye bakılır (`a` hariç: dizini bilinir); aramayı doğrusal tutar."""
_YABANCI = frozenset({"svg", "math"})
_TEKIL_ETIKETLER = frozenset({"html", "head", "body", "form"})
"""HTML5'te belge başına bir kez anlamlı başlangıç etiketleri (`form`: kapanışı görülmemiş form varken)."""
_BITIS_OZEL = frozenset({"br", "body", "html", "form"})
"""Kapanış etiketinde özel işleme giren adlar."""
_HAM_METIN = frozenset({"script", "style", "xmp", "iframe", "noembed", "noframes"})
"""İçeriği ham metin (RAWTEXT/script verisi) olan öğeler: `html.parser` yalnız `script` ve `style`ı bilir, ötekiler elle işaretlenir."""
_KACIS_METNI = frozenset({"title", "textarea"})
"""İçeriği kaçışlı ham metin (RCDATA) olan öğeler (`html.parser` kendisi işaretler; self-closing biçim için elle de işaretlenir)."""
_P_KAPATAN = frozenset(
    "address article aside blockquote center details dialog dir div dl fieldset figcaption figure footer form header hgroup hr"
    " listing main menu nav ol p pre search section summary table ul xmp".split()
)
_KAPSAM_SINIRI = frozenset("applet button caption html marquee object table td template th".split())
"""HTML5 "düğme kapsamı" sınırı: `p` kapatılırken bunun ötesine geçilmez."""
_LISTE_SINIRI = frozenset(
    "applet area article aside base basefont bgsound blockquote body br button caption center col colgroup details dir dl embed"
    " fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html iframe img input keygen link"
    " listing main marquee menu meta nav noembed noframes noscript object ol param plaintext pre script search section select source"
    " style summary table tbody td template textarea tfoot th thead title tr track ul wbr xmp".split()
)
"""`li`/`dd`/`dt` kapatılırken geçilmeyen "özel" öğeler (HTML5: `address`, `div`, `p` hariç)."""
_BASLIKLAR = frozenset("h1 h2 h3 h4 h5 h6".split())
_TABLO_SINIRI = frozenset({"table"})
_ORTUK_PENCERE = 4
"""Örtük kapanışta yığının en üstündeki en çok bu kadar öğeye bakılır (HTML5 tüm yığına bakar; sınırlı pencere işi doğrusal tutar:
yalnız yığının doğruluğunu etkiler, bkz. `_ORTUK_KAPANIS`)."""
_P_KURALI = (frozenset({"p"}), _KAPSAM_SINIRI, _ORTUK_PENCERE)
_ORTUK_KAPANIS: dict[str, tuple[tuple[frozenset[str], frozenset[str], int], ...]] = {
    **dict.fromkeys(_P_KAPATAN, (_P_KURALI,)),
    "li": ((frozenset({"li"}), _LISTE_SINIRI, _ORTUK_PENCERE), _P_KURALI),
    "dd": ((frozenset({"dd", "dt"}), _LISTE_SINIRI, _ORTUK_PENCERE), _P_KURALI),
    "dt": ((frozenset({"dd", "dt"}), _LISTE_SINIRI, _ORTUK_PENCERE), _P_KURALI),
    **dict.fromkeys(_BASLIKLAR, ((_BASLIKLAR, frozenset(), 1), _P_KURALI)),
    "option": ((frozenset({"option"}), frozenset({"select", "datalist", "optgroup"}), _ORTUK_PENCERE),),
    "optgroup": ((frozenset({"optgroup"}), frozenset({"select"}), _ORTUK_PENCERE),),
    "td": ((frozenset({"td", "th"}), _TABLO_SINIRI, _ORTUK_PENCERE),),
    "th": ((frozenset({"td", "th"}), _TABLO_SINIRI, _ORTUK_PENCERE),),
    "tr": ((frozenset({"tr"}), frozenset({"table", "tbody", "thead", "tfoot"}), _ORTUK_PENCERE),),
    "tbody": ((frozenset({"tbody", "thead", "tfoot"}), _TABLO_SINIRI, _ORTUK_PENCERE),),
    "thead": ((frozenset({"tbody", "thead", "tfoot"}), _TABLO_SINIRI, _ORTUK_PENCERE),),
    "tfoot": ((frozenset({"tbody", "thead", "tfoot"}), _TABLO_SINIRI, _ORTUK_PENCERE),),
    "rb": ((frozenset({"rb", "rp", "rt", "rtc"}), frozenset({"ruby"}), _ORTUK_PENCERE),),
    "rtc": ((frozenset({"rb", "rp", "rt", "rtc"}), frozenset({"ruby"}), _ORTUK_PENCERE),),
    "rp": ((frozenset({"rb", "rp", "rt"}), frozenset({"ruby", "rtc"}), _ORTUK_PENCERE),),
    "rt": ((frozenset({"rb", "rp", "rt"}), frozenset({"ruby", "rtc"}), _ORTUK_PENCERE),),
}
"""Başlangıç etiketinin, açık öğeyi örtük olarak kapattığı durumlar: `(kapanan öğeler, sınır öğeleri, pencere)`. HTML5 "in body" örtük
kapanışlarının sınırlı pencereli karşılığıdır: en üstteki `pencere` öğeden biri `kapanan`daysa o ve üstündekiler çıkarılır, sınır öğesine
gelinirse durulur. Tüm yığın taranmaz (tarama girdiyle doğrusal kalsın); yalnız yığının doğruluğunu (`</x>` eşleşmesi, `nav`/`a` sınırları,
örtük kapanan bloğun satır sonu) etkiler."""

HTML_AZAMI_KARAKTER = 8_000_000
"""`html_metne` ve `html_baglantilari*`nın kabul ettiği en uzun HTML (karakter); aşılırsa `ayristirma`/`html_cok_buyuk`, ayrıştırıcıya gidilmez."""
HTML_BESLEME_PARCASI = 65_536
"""Ayrıştırıcıya tek seferde verilen en çok karakter (`_besle`): her beslemeden sonra ayrıştırıcının tükenmemiş tamponuna bakılır (aşağıda)."""
HTML_YAPI_AZAMI_KARAKTER = 1_048_576
"""Ayrıştırıcının BİR yapıyı (başlangıç/bitiş etiketi, yorum, bildirim, işlem yönergesi, CDATA) tamamlayamayıp elinde tuttuğu en uzun tampon; aşılırsa
`ayristirma`/`html_yapi_cok_buyuk`. Gerekçe modül notunda (düzeltme turu 2, I-B): stdlib düzenli ifadeleri bir etiketi ararken etiketin tamamı için geri-izleme
yığını tutar (≈ 300 bayt/karakter) ve bu sırada GIL'i bırakmaz."""
HTML_AYRISTIRMA_IS_PARCACIGI = 2
"""Aynı anda çalışan en çok HTML ayrıştırma işi (`HTML_YURUTUCU`); ötekiler kuyrukta bekler (modül notu, I2)."""
HTML_YURUTUCU = SinirliYurutucu("html-ayristirma", HTML_AYRISTIRMA_IS_PARCACIGI)
_NABIZ_MASKESI = 0xFFF
"""Ayrıştırıcı her `_NABIZ_MASKESI + 1` olayda iptal işaretçisine bakar (iptal en çok bu kadar olay gecikir; olay başına maliyet ihmal edilebilir)."""


class _Iptal(Exception):
    """Çağıran iptal edildi (iş parçacığı içi; sonuç zaten atılır)."""


class _Yeter(Exception):
    """`html_baglantilari_sinirli`: üst sınır aşıldı; kalan girdi ayrıştırılmaz."""


_CHARREF = re.compile(r"&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)")
"""`html.unescape`'in kullandığı desen (aynı sınırlar)."""


def _oznitelik_kacisi_degistir(eslesme: re.Match[str]) -> str:
    s = eslesme.group(1)
    if s[0] == "#":
        return unescape("&" + s)  # sayısal başvuru: metin ve öznitelikte aynı kural
    if s in html5:
        return html5[s]
    for x in range(len(s) - 1, 1, -1):
        if s[:x] in html5:
            sonraki = s[x]
            if sonraki == "=" or (sonraki.isascii() and sonraki.isalnum()):
                return "&" + s  # HTML5 öznitelik kuralı: noktalı virgülsüz eski ad `=`/harf/rakam öncesinde çözülmez
            return html5[s[:x]] + s[x:]
    return "&" + s


def _oznitelik_kacisi(ham: str) -> str:
    """Öznitelik değerinde karakter başvurularını HTML5 kurallarıyla çözer (`html.unescape`'ten tek farkla: noktalı virgülsüz eski
    ad, ardından `=` ya da ASCII harf/rakam gelirse çözülmez; ör. `?a=1&copy=2` olduğu gibi kalır, URL'ler bozulmaz)."""
    return _CHARREF.sub(_oznitelik_kacisi_degistir, ham) if "&" in ham else ham


def _ham_oznitelik(etiket_metni: str, ad: str) -> str | None:
    """Başlangıç etiketi metninden (`get_starttag_text`) ilk `ad` özniteliğinin HAM değeri (karakter başvuruları çözülmemiş); değersiz
    ya da yoksa `None`. `html.parser`'ın kendi düzenli ifadeleriyle (aynı sınırlar, doğrusal) çıkarılır."""
    eslesme = tagfind_tolerant.match(etiket_metni, 1)
    if eslesme is None:
        return None
    k, son = eslesme.end(), len(etiket_metni)
    while k < son:
        eslesme = attrfind_tolerant.match(etiket_metni, k)
        if eslesme is None:
            return None
        adi, esittir, deger = eslesme.group(1, 2, 3)
        if adi.lower() == ad:
            if not esittir:
                return None
            if deger[:1] == "'" == deger[-1:] or deger[:1] == '"' == deger[-1:]:
                deger = deger[1:-1]
            return deger
        k = eslesme.end()
    return None


class _Ayrisici(HTMLParser):
    """Ağaç kurmayan, doğrusal tek geçişli HTML olay işleyicisi (ortak taban; modül notu).

    Açık öğelerin YALNIZ ad yığınını tutar (`_yigin`) ve ad başına açık sayısını (`_sayac`): her başlangıç etiketi bir kez eklenir, her kapanış
    etiketi öğeleri bir kez çıkarır (amortize O(1)); eşi açık olmayan kapanış etiketi HTML5 gibi yok sayılır (`</p>`/`</br>` hariç). Ağaç,
    etkin biçimlendirme öğeleri listesi ya da yeniden kurulum YOKTUR: lexbor'un süper-doğrusal maliyet sınıfları bu yüzden bu ayrıştırıcıda
    bulunmaz.
    """

    _ATILAN: frozenset[str] = frozenset()
    _OZEL: frozenset[str] = frozenset({"a"}) | _YABANCI
    """Yığına girişte/çıkışta ek iş gerektiren öğeler (`a` dizini, atlanan alt ağaç sayacı, yabancı içerik sayacı...)."""

    def __init__(self, iptal: Callable[[], bool] | None) -> None:
        super().__init__(convert_charrefs=True)
        self._set_support_cdata(False)  # `<![CDATA[` yalnız yabancı içerikte (svg/math) bölümdür; HTML'de sahte yorumdur
        self._iptal = iptal
        self._olay = 0
        self._yigin: list[str] = []
        self._sayac: dict[str, int] = {}
        self._atla = 0
        self._yabanci = 0
        self._govde = False  # gövde başladı mı (başlık etiketleri dışındaki ilk etiket ya da boşluk dışı metin başlatır)
        self._html = self._head = False  # ilk `<html>`/`<head>` görüldü (HTML5: sonrakiler yok sayılır)
        self._form = False  # HTML5 "form öğesi işaretçisi": kapanışı görülmemiş bir `<form>` varken yeni `<form>` yok sayılır
        self._a_konum = -1  # açık `<a>`nın yığındaki dizini (aynı anda en çok bir tane açık tutulur)
        self._foster: list[tuple[int, list, int]] = []  # yalnız `html_metne`: tablonun önüne alınan açık öğeler (bkz. `_MetinAyrisici`)
        self._bekleyen: list[str] = []  # yalnız `html_metne`: tablo bağlamında henüz yerleştirilmemiş metin parçaları (HTML5 "in table text"; bkz. `_MetinAyrisici`)

    # -- yığın --

    def _nabiz(self) -> None:
        """İptal yoklaması: her `_NABIZ_MASKESI + 1` olayda bir (sıcak yollar sayacı kendi içinde artırır ve yalnız maske tutunca çağırır)."""
        if self._iptal is not None and self._iptal():
            raise _Iptal

    def _ozel_it(self, tag: str) -> None:
        if tag == "a":
            self._a_konum = len(self._yigin) - 1
        elif tag in self._ATILAN:
            self._atla += 1
        elif tag in _YABANCI:
            self._yabanci += 1
            self._set_support_cdata(True)

    def _ozel_cik(self, tag: str) -> None:
        if tag == "a":
            self._a_konum = -1
        elif tag in self._ATILAN:
            self._atla -= 1
        elif tag in _YABANCI:
            self._yabanci -= 1
            if not self._yabanci:
                self._set_support_cdata(False)
        self._kapandi(tag)

    def _ortadan_sil(self, indeks: int) -> None:
        """Yığının ORTASINDAN tek bir öğeyi çıkarır; üstündeki öğeler açık kalır (HTML5 biçimlendirme öğesi kapanışı: `<b><p>x</b>y` içinde `p` açık kalır,
        `y` onun içindedir). Bu yüzden üstteki `nav`/`template` atlaması ve blok ayırıcıları biçim öğesi kapanınca bozulmaz."""
        yigin = self._yigin
        tag = yigin.pop(indeks)
        self._sayac[tag] -= 1
        if self._a_konum > indeks:
            self._a_konum -= 1
        if tag in self._OZEL:
            self._ozel_cik(tag)
        self._bitti(tag)

    def _bicim_kapat(self, tag: str) -> None:
        """Biçim öğesi (`a`, `b`, `font`...) kapanışı: öğe en üstteyse ya da ara öğe/pencere/foster durumlarında olağan çıkış; aksi halde yalnız o öğe çıkar."""
        yigin = self._yigin
        if tag == "a":
            indeks = self._a_konum
        else:
            indeks = -1
            for derinlik in range(1, min(len(yigin), _BICIM_PENCERESI) + 1):
                if yigin[-derinlik] == tag:
                    indeks = len(yigin) - derinlik
                    break
        if indeks < 0 or indeks == len(yigin) - 1 or self._foster:
            while True:
                kapanan = self._cik()
                self._bitti(kapanan)  # örtük kapanan öğelerin de bitiş ayırıcısı vardır
                if kapanan == tag:
                    return
        self._ortadan_sil(indeks)

    def _cik(self) -> str:
        tag = self._yigin.pop()
        self._sayac[tag] -= 1
        if tag in self._OZEL:
            self._ozel_cik(tag)
        return tag

    # -- olaylar --

    def _ortuk_kapat(self, tag: str) -> None:
        yigin = self._yigin
        for kapanir, sinir, pencere in _ORTUK_KAPANIS[tag]:
            for derinlik in range(1, min(len(yigin), pencere) + 1):
                ad = yigin[-derinlik]
                if ad in kapanir:
                    for _ in range(derinlik):
                        self._bitti(self._cik())  # örtük kapanan öğenin de bitiş ayırıcısı vardır (ağaçta kapanmıştır)
                    break
                if ad in sinir:
                    break

    def _tablo_baslangici(self, tag: str) -> None:
        """HTML5 "in table" kipi, yığının en üstü tablo bağlamındayken (`table`/`tbody`/`thead`/`tfoot`/`tr`):
        `<table>` dış tabloyu kapatır (kapanış etiketi gibi işlenip yeniden ele alınır); `<td>`/`<th>` örtük `tbody` ve `tr`, `<tr>` örtük `tbody`
        açar (yığına yalnız AD girer; ayırıcılar gerçek etiketlerle aynıdır)."""
        yigin = self._yigin
        ust = yigin[-1]
        if tag == "table":
            if ust in _TABLO_BAGLAMI:
                while True:
                    kapanan = self._cik()
                    self._bitti(kapanan)
                    if kapanan == "table":
                        break
        elif ust == "table":
            if tag == "tr" or tag in _HUCRE:
                self._ortuk_ac("tbody")
            if tag in _HUCRE:
                self._ortuk_ac("tr")
        elif ust in _GOVDE_PARCALARI and tag in _HUCRE:
            self._ortuk_ac("tr")

    def _ortuk_ac(self, ad: str) -> None:
        self._baslat(ad, [])
        self._yigin.append(ad)
        self._sayac[ad] = self._sayac.get(ad, 0) + 1

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._olay += 1
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._bekleyen:
            self._bekleyeni_yaz()
        sayac = self._sayac
        if tag in _TABLO_PARCALARI and not sayac.get("table"):
            return  # tablo dışında HTML5 yok sayar
        if tag in _TEKIL_ETIKETLER:
            if tag == "html":
                if self._html or self._govde:
                    return  # ikinci `<html>` (ya da gövdeden sonraki) yok sayılır (öznitelikleri birleşir)
                self._html = True
            elif tag == "head":
                if self._head or self._govde:
                    return
                self._head = True
            elif tag == "body":
                if self._govde:
                    return  # gövde zaten başladı (örtük ya da açık)
            elif self._form:  # form
                return
            else:
                self._form = True
        yigin = self._yigin
        if yigin and tag in _TABLO_BASLANGICLARI:
            self._tablo_baslangici(tag)
        if yigin and tag in _ORTUK_KAPANIS:
            self._ortuk_kapat(tag)
        if tag == "a" and sayac.get("a"):
            self._bicim_kapat("a")  # `<a>` içinde `<a>`: ilki kapanır (HTML5 biçimlendirme kuralı)
        if not self._govde and tag not in _BASLIK_ETIKETLERI:
            self._govde = True
        self._baslat(tag, attrs)
        if tag not in _BOS:
            yigin.append(tag)
            sayac[tag] = sayac.get(tag, 0) + 1
            if tag in self._OZEL:
                self._ozel_it(tag)
        if not self._yabanci:
            if tag in _HAM_METIN:
                self.set_cdata_mode(tag)
            elif tag in _KACIS_METNI:
                self.set_cdata_mode(tag, escapable=True)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        # HTML5 `/>`yi HTML öğelerinde yok sayar (öğe açık kalır); yalnız yabancı içerikte (svg/math) kendiliğinden kapanır.
        self.handle_starttag(tag, attrs)
        if self._yabanci and tag not in _BOS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        self._olay += 1
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._bekleyen:
            self._bekleyeni_yaz()
        if tag in _BITIS_OZEL:
            if tag == "br":
                self.handle_starttag("br", [])  # HTML5: `</br>` bir `<br>` başlangıcıdır
                return
            if tag == "body" or tag == "html":
                return  # HTML5: öğeyi kapatmaz; sonraki içerik gövdeye eklenmeyi sürdürür
            if tag == "form":
                self._form = False
        if not self._sayac.get(tag):
            if tag == "p":
                self._bos_p()  # eşi olmayan `</p>` boş bir `<p></p>` yaratır
            return  # eşi açık olmayan kapanış etiketi yok sayılır
        if tag in _BICIM:
            self._bicim_kapat(tag)
            return
        while True:
            kapanan = self._cik()
            self._bitti(kapanan)  # örtük kapanan öğelerin de bitiş ayırıcısı vardır (ör. `</td>` ile kapanan `<p>`)
            if kapanan == tag:
                break

    def handle_comment(self, data: str) -> None:
        self._olay += 1
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._bekleyen:
            self._bekleyeni_yaz()
        self._dugum_kes()

    def handle_pi(self, data: str) -> None:
        self.handle_comment(data)

    def handle_decl(self, decl: str) -> None:
        self._olay += 1  # gövdedeki `<!DOCTYPE>` yok sayılır
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._bekleyen:
            self._bekleyeni_yaz()

    def unknown_decl(self, data: str) -> None:
        self.handle_comment(data)
        if self._yabanci and data.startswith("CDATA["):  # yabancı içerikte CDATA bölümü metindir
            self.handle_data(data[6:])

    # -- alt sınıf kancaları --

    def _baslat(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        raise NotImplementedError

    def _bitti(self, tag: str) -> None:
        raise NotImplementedError

    def _bos_p(self) -> None:
        raise NotImplementedError

    def _bekleyeni_yaz(self) -> None:
        """Bekleyen tablo metnini yerleştirir (yalnız `html_metne`; her metin dışı olayın başında çağrılır)."""

    def _dugum_kes(self) -> None:
        """Bir metin düğümünün bittiği olay (yorum, öğe sınırı...)."""

    def _kapandi(self, tag: str) -> None:
        """Yığından bir `_OZEL` öğe çıktı."""


class _MetinAyrisici(_Ayrisici):
    """`html_metne`: metin parçalarını ve blok/hücre ayırıcılarını toplar.

    Tablo bağlamında (geçerli düğüm `table`/`tbody`/`thead`/`tfoot`/`tr`) gelen METİN ve tablo yapısı olmayan ÖĞELER HTML5'te tablonun ÖNÜNE
    yerleştirilir ("foster parenting"): her `<table>` çıktıya yerinde bir yer tutucu liste koyar (`_tablolar`), bu içerik ve ayırıcıları oraya yazılır.
    Çıktı listesi iç içe listelerden oluşur ve sonda yinelemesiz düzleştirilir; hiçbir yerde ekleme/kaydırma (O(n)) yoktur.
    """

    _ATILAN = _ATILAN_METIN
    _OZEL = _ATILAN_METIN | _YABANCI | {"a", "table"}

    def __init__(self, iptal: Callable[[], bool] | None) -> None:
        super().__init__(iptal)
        self._parcalar: list = []  # köken çıktı; iç içe yer tutucu listeler içerebilir
        self._hedef: list = self._parcalar  # şimdiki çıktı hedefi (tablonun önüne alınan öğenin alt ağacı bitene kadar o tablonun yer tutucusu)
        self._tablolar: list[list] = []  # açık her `<table>`ın yer tutucusu

    def _tablo_baglamina_don(self) -> None:
        """Tablo parçası etiketi (`td`, `tr`...) tablonun önüne alınmış öğelerin içinde gelirse HTML5 yığını tablo bağlamına temizler (öğeler kapanır)."""
        indeks, _, derinlik = self._foster[-1]
        if derinlik == len(self._tablolar):  # daha derin bir tablo açıksa etiket o tablonundur
            yigin = self._yigin
            while len(yigin) > indeks:
                self._bitti(self._cik())

    def _baslat(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self._foster and tag in _TABLO_PARCALARI:
            self._tablo_baglamina_don()
        if tag == "table":
            onune: list = []  # tablonun HTML5 ağacında ÖNÜNE yerleşecek içerik buraya toplanır
            self._tablolar.append(onune)
            if not self._atla and self._govde:
                self._hedef.append(onune)
        if self._atla or not self._govde:
            return
        hedef = self._hedef
        yigin = self._yigin
        if yigin and yigin[-1] in _TABLO_BAGLAMI and tag not in _FOSTER_DISI:
            onune = self._tablolar[-1]  # tablo bağlamında yapı-dışı öğe: tablonun önüne
            if tag in _BOS:
                hedef = onune
            else:
                self._foster.append((len(yigin), hedef, len(self._tablolar)))
                self._hedef = hedef = onune
        if tag in _BLOK:
            hedef.append("\n")
        elif tag in _HUCRE:
            hedef.append(" ")

    def _bitti(self, tag: str) -> None:
        if not self._atla and self._govde:
            if tag in _BLOK:
                self._hedef.append("\n")
            elif tag in _HUCRE:
                self._hedef.append(" ")
        if self._foster and len(self._yigin) == self._foster[-1][0]:  # tablonun önüne alınan öğe kapandı
            self._hedef = self._foster.pop()[1]

    def _bos_p(self) -> None:
        self._govde = True
        if not self._atla:
            yigin = self._yigin
            hedef = self._tablolar[-1] if yigin and yigin[-1] in _TABLO_BAGLAMI else self._hedef
            hedef.append("\n\n")

    def handle_data(self, data: str) -> None:
        self._olay += 1
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._atla:
            return
        yigin = self._yigin
        if not self._govde:
            if yigin and yigin[-1] in ("title", "noframes"):
                return  # başlık ve `noframes` içeriği gövde değildir
            if not data.strip(" \t\n\f\r"):
                return
            self._govde = True  # boşluk dışı metin gövdeyi örtük başlatır
        if len(data) == 1:  # sıcak yol (ör. etiket başlatmayan `<`): tek karakter için düzenli ifade gerekmez
            if data == "\x00":
                return
            veri = " " if data.isspace() else data
        else:
            veri = _BOSLUK.sub(" ", data.replace("\x00", "") if "\x00" in data else data)
        if yigin and yigin[-1] in _TABLO_BAGLAMI:
            self._bekleyen.append(veri)  # tablo bağlamı: yer, ardışık metin parçalarının BÜTÜNÜNE bakılarak bir sonraki olayda belirlenir
        else:
            self._hedef.append(veri)

    def _bekleyeni_yaz(self) -> None:
        """HTML5 "in table text": tablo bağlamındaki ardışık metin parçalarında boşluk dışı karakter varsa HEPSİ tablonun önüne, yoksa olduğu yerde yazılır.
        Karar parça sınırından bağımsızdır (ayrıştırıcıya girdi `HTML_BESLEME_PARCASI`'lık parçalarla verilir; metin parçalara bölünebilir)."""
        parcalar, self._bekleyen = self._bekleyen, []
        hedef = self._tablolar[-1] if any(parca.strip() for parca in parcalar) else self._hedef
        hedef.extend(parcalar)

    def _kapandi(self, tag: str) -> None:
        if tag == "table":
            self._tablolar.pop()

    def sonuc(self) -> str:
        if self._bekleyen:
            self._bekleyeni_yaz()
        metin = "".join(_duzlestir(self._parcalar))
        satirlar = (_YATAY_BOSLUK.sub(" ", gorunmezsiz(satir)).strip() for satir in metin.split("\n"))
        return "\n".join(satir for satir in satirlar if satir)


class _BaglantiAyrisici(_Ayrisici):
    """`html_baglantilari_sinirli`: `<a href>` bağlantıları ve metinleri (kabul edilenlerin metni toplanır)."""

    _ATILAN = _ATILAN_BAGLANTI
    _OZEL = _ATILAN_BAGLANTI | _YABANCI | {"a"}

    def __init__(self, kabul: Callable[[str], bool] | None, azami: int | None, iptal: Callable[[], bool] | None) -> None:
        super().__init__(iptal)
        self._kabul = kabul
        self._azami = azami
        self.baglantilar: list[tuple[str, str]] = []
        self._acik: str | None = None  # metni toplanmakta olan bağlantının href'i
        self._dugumler: list[str] = []  # biten metin düğümleri (ağaçtaki metin düğümleri; `text(separator=" ")` bunları boşlukla birleştirir)
        self._parca: list[str] = []  # sürmekte olan düğümün veri parçaları (ardışık `handle_data` aynı düğümdür)

    def _dugum_kes(self) -> None:
        if self._parca:
            self._dugumler.append("".join(self._parca))
            self._parca.clear()

    def _kapandi(self, tag: str) -> None:
        if tag == "a":
            self._baglanti_kapat()

    def _baglanti_kapat(self) -> None:
        if self._acik is None:
            return
        self._dugum_kes()
        self.baglantilar.append((self._acik, " ".join(gorunmezsiz(" ".join(self._dugumler)).split())))
        self._acik = None
        self._dugumler = []

    def _baslat(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self._atla:
            return
        if tag != "a":
            self._dugum_kes()
            return
        href = next((deger for ad, deger in attrs if ad == "href"), None)
        if not href:
            return
        if "&" in (self.get_starttag_text() or ""):
            ham = _ham_oznitelik(self.get_starttag_text() or "", "href")
            href = _oznitelik_kacisi(ham) if ham else href
        href = href.strip()
        if not href or (self._kabul is not None and not self._kabul(href)):
            return
        if self._azami is not None and len(self.baglantilar) >= self._azami:
            raise _Yeter
        self._acik = href

    def _bitti(self, tag: str) -> None:
        self._dugum_kes()

    def _bos_p(self) -> None:
        self._dugum_kes()

    def handle_data(self, data: str) -> None:
        self._olay += 1
        if not self._olay & _NABIZ_MASKESI:
            self._nabiz()
        if self._acik is not None and not self._atla:
            self._parca.append(data)

    def bitir(self) -> None:
        """Girdi bitti: kapanmamış bağlantı varsa metni şimdiye kadar toplananla kapatılır."""
        self._baglanti_kapat()


def _duzlestir(parcalar: list) -> Iterator[str]:
    """İç içe yer tutucu listeleri belge sırasıyla düzleştirir (yinelemesiz: iç içe tablo derinliği özyineleme sınırına takılmaz)."""
    yigin = [iter(parcalar)]
    while yigin:
        for oge in yigin[-1]:
            if isinstance(oge, str):
                yield oge
            else:
                yigin.append(iter(oge))
                break
        else:
            yigin.pop()


def _boyut_denetle(html: str) -> None:
    """`HTML_AZAMI_KARAKTER`'i aşan girdiyi hiçbir işlem yapmadan reddeder (`ayristirma`/`html_cok_buyuk`)."""
    if len(html) > HTML_AZAMI_KARAKTER:
        raise AdaptorHatasi("ayristirma", "html_cok_buyuk")


_UZUN_ONDALIK = re.compile(r"&#([0-9]{32,});?")
"""32 ya da daha çok basamaklı ondalık sayısal başvuru (`&#` + basamaklar + isteğe bağlı `;`). `html.unescape` ondalık basamakları `int()` ile okur ve
`int()` süreç genelinde `sys.get_int_max_str_digits()` (varsayılan 4300; en küçük izinli 640) basamağı aşan dizgide `ValueError` fırlatır (baştaki sıfırlar
da sayılır): kaynak kontrollü tek bir `&#1111…;` çıplak istisna olurdu (düzeltme turu 2, I-A). 31 basamağa kadar `int()` hiçbir ayarda fırlatmaz."""


def _uzun_ondalik_degistir(eslesme: re.Match[str]) -> str:
    anlamli = eslesme.group(1).lstrip("0")
    if 0 < len(anlamli) <= 7:  # baştaki sıfırlar atılınca değer küçük kalabilir: olağan yoldan çözülsün
        return f"&#{anlamli};"
    return "\ufffd"  # değer 0 ya da 0x10FFFF'i aşıyor: `html.unescape` ile aynı sonuç (HTML5: U+FFFD)


def _ondalik_basvurulari_sinirla(html: str) -> str:
    """`html.unescape`'in `int()` basamak sınırına takılmaması için 32+ basamaklı ondalık başvuruları önceden çözer (U+FFFD ya da kısa başvuru).
    Girdiyle doğrusaldır (`&#` bulunmayan girdide dizgiyi hiç değiştirmez). Davranış `html.unescape`'inkiyle aynıdır: değeri 0x10FFFF'i aşan
    ya da 0 olan başvuru U+FFFD olur; ham metin öğelerinde (`xmp`, `iframe`...) çözülmeyen başvuru da bu tür aşırı uzun durumda U+FFFD olur (FARKLAR)."""
    return _UZUN_ONDALIK.sub(_uzun_ondalik_degistir, html) if "&#" in html else html


def _bekleyen_yapi_mi(ayristirici: _Ayrisici) -> bool:
    """Ayrıştırıcının tamponu TAMAMLAYAMADIĞI bir yapı mı (etiket, yorum, bildirim, CDATA, bitiş etiketi), yoksa bekleyen düz METİN mi?

    Düz metin: tampon `<` ile başlamaz (`&nbsp&nbsp...`: ayrıştırıcı `&` sonrası `;`/boşluk görmeden metni yayımlamaz) ya da ham metin kipindedir (`cdata_elem`) ve
    tampon kapanış etiketinin başlangıcıyla (`</script` + ayırıcı) BAŞLAMAZ: ham metin öğesinde ayrıştırıcı kapanış etiketine kadar metni tamponda tutar (şablon betikleri
    `<` ile başlayabilir; bu da metindir). Kapanış etiketinin başlangıcıyla başlayan tampon ise yarım kalmış bir BİTİŞ ETİKETİdir: `>` gelince stdlib tüm tampon için
    düzenli ifade geri-izleme yığını kurar (güvenlik incelemesi: `<script></script` + boşluk muafiyetten yararlanıp sınırı atlatıyordu)."""
    ham = ayristirici.rawdata
    if not ham:
        return False
    if ayristirici.cdata_elem:
        return ayristirici.interesting.match(ham) is not None
    return ham[0] == "<"


def _besle(ayristirici: _Ayrisici, html: str, iptal: Callable[[], bool] | None) -> None:
    """`html`'i `HTML_BESLEME_PARCASI`'lık parçalarla besler ve ayrıştırıcıyı kapatır.

    Her beslemeden sonra ayrıştırıcının TÜKENMEMİŞ tamponuna (`rawdata`: bir yapıyı tamamlamak için beklediği kısım) bakılır; bekleyen bir YAPIYSA
    (`_bekleyen_yapi_mi`) ve `HTML_YAPI_AZAMI_KARAKTER`'i aşıyorsa `html_yapi_cok_buyuk`. Bu, ayrıştırıcının kendi tuttuğu tampondur (etiket sözdizimi taklidi yoktur): tek
    devasa etiket/yorum/bildirim/bitiş etiketi hiçbir zaman `HTML_YAPI_AZAMI_KARAKTER + HTML_BESLEME_PARCASI`'ndan fazlasını düzenli ifadelere vermez. Bekleyen düz METNİN
    geri-izleme yığını yoktur: tavanı (`HTML_AZAMI_KARAKTER`) dışında sınır sorulmaz; ama parça en çok `HTML_YAPI_AZAMI_KARAKTER` kadar büyür, böylece bekleyen metnin arkasından
    gelen bir yapı da düzenli ifadelere en çok o kadar karakterle girer.
    """
    n = len(html)
    parca = HTML_BESLEME_PARCASI
    konum = 0
    while konum < n:
        if iptal is not None and iptal():
            raise _Iptal
        ayristirici.feed(html[konum : konum + parca])
        konum += parca
        tampon = len(ayristirici.rawdata)
        if not _bekleyen_yapi_mi(ayristirici):
            # Tampon yok ya da düz METİN (ham metin öğesinin içeriği, sonu tamamlanmamış karakter başvurusu yüzünden bekletilen metin): düzenli ifade geri-izleme yığını
            # yok, sınırdan muaftır. Parça tamponla birlikte büyür (aksi halde her beslemede bekleyen metin baştan aranır) AMA en çok `HTML_YAPI_AZAMI_KARAKTER`: metnin
            # ardından gelen devasa bir yapı da parçadan uzun pencereyle düzenli ifadelere giremez.
            parca = max(HTML_BESLEME_PARCASI, min(tampon, HTML_YAPI_AZAMI_KARAKTER))
        else:
            if tampon > HTML_YAPI_AZAMI_KARAKTER:
                raise AdaptorHatasi("ayristirma", "html_yapi_cok_buyuk")
            # Tamamlanmamış yapı varsa parça tamponla birlikte BÜYÜR (her beslemede ayrıştırıcı bekleyen yapıyı baştan arar: sabit parçada iş
            # tampon uzunluğunun karesiyle artardı; ikiye katlayınca toplam ≈ 2x doğrusaldır) ama tampon + parça `HTML_YAPI_AZAMI_KARAKTER` +
            # `HTML_BESLEME_PARCASI`'nı aşmaz: düzenli ifadelere verilen pencere hiçbir zaman bundan uzun olmaz.
            parca = max(HTML_BESLEME_PARCASI, min(tampon, HTML_YAPI_AZAMI_KARAKTER + HTML_BESLEME_PARCASI - tampon))
    ayristirici.close()


def _ayristir(ayristirici: _Ayrisici, html: str, iptal: Callable[[], bool] | None) -> None:
    """`_besle` + beklenmeyen ayrıştırma istisnalarının sabit kodlu `AdaptorHatasi`'ya çevrilmesi (içerik taşımaz, günlüğe girdi sızmaz)."""
    try:
        _besle(ayristirici, _ondalik_basvurulari_sinirla(html), iptal)
    except (_Iptal, _Yeter, AdaptorHatasi):
        raise
    except Exception:  # noqa: BLE001 - stdlib ayrıştırıcısı/`html.unescape` kaynak kontrollü girdide çok çeşitli istisna atabilir (RecursionError, MemoryError dahil)
        raise AdaptorHatasi("ayristirma", "html_ayristirilamadi") from None


def _metne(html: str, iptal: Callable[[], bool] | None = None) -> str:
    """Boyut denetimi yapılmış girdinin metni (`html_metne`'nin çekirdeği; doğrusal, ağaçsız)."""
    ayristirici = _MetinAyrisici(iptal)
    _ayristir(ayristirici, html, iptal)
    return ayristirici.sonuc()


def _baglantilari_cikar(
    html: str, kabul: Callable[[str], bool] | None, azami: int | None, iptal: Callable[[], bool] | None = None
) -> tuple[list[tuple[str, str]], bool]:
    ayristirici = _BaglantiAyrisici(kabul, azami, iptal)
    try:
        _ayristir(ayristirici, html, iptal)
    except _Yeter:
        return ayristirici.baglantilar, True
    ayristirici.bitir()
    return ayristirici.baglantilar, False


def html_metne(html: str) -> str:
    """HTML'i düz metne çevirir.

    `script`, `style`, `nav` ve `template` alt ağaçlarıyla yorumlar atılır; blok öğeler (`p`, `div`, `li`, `tr`, `br`, `h1`...)
    satır sonuna çevrilir; tablo hücreleri aynı satırda boşlukla ayrılır; art arda boşluklar (NBSP dahil) teke
    iner ve boş satırlar atılır. Yalnız `body` içeriği alınır (`title` gibi `head` metni alınmaz).

    Eşzamanlı ve saftır: YALNIZ bir iş parçacığında (CPU yürütücüsü, test) çağrılır; en kötü durumda onlarca saniye sürebilir. OLAY DÖNGÜSÜNDEN
    ASLA çağrılmaz: orada `html_metne_asenkron` (boyuttan bağımsız, sınırlı yürütücüde) kullanılır.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk` (girdi `HTML_AZAMI_KARAKTER`'i aşıyor).
    """
    _boyut_denetle(html)
    return _metne(html)


async def html_metne_asenkron(html: str) -> str:
    """`html_metne`'nin olay döngüsünü bloke etmeyen sürümü: HER boyutta `HTML_YURUTUCU`'da (en çok 2 iş parçacığı) çalışır.

    Havuz doluysa iş kuyrukta bekler; çağıran iptal edilirse (ör. hizmetin 45 sn sınırı) kuyruktaki iş hiç başlamaz, çalışan iş
    iptal işaretçisini görüp erken biter. Hata davranışı `html_metne` ile aynıdır.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk`.
    """
    _boyut_denetle(html)
    return await HTML_YURUTUCU.calistir_iptalli(_metne, html)


def html_baglantilari_sinirli(
    html: str, kabul: Callable[[str], bool] | None = None, azami: int | None = None
) -> tuple[list[tuple[str, str]], bool]:
    """`html_baglantilari` + süzgeç + üst sınır: `(bağlantılar, kesildi)`.

    `kabul(href)` (kırpılmış `href` üzerinde, yalın bir işlev; verilmezse hepsi kabul) `True` dönmeyen bağlantılar atlanır ve metinleri
    hiç çıkarılmaz. `azami` verilirse (≥ 0) en çok o kadar KABUL EDİLEN bağlantı döner; sınırı aşan ilk kabul edilen bağlantı görüldüğü
    anda ayrıştırma biter ve `kesildi = True` olur (sonrakilere bakılmaz): belgede `azami`'den çok kabul edilen bağlantı varsa `True`,
    tam `azami` ya da daha azı varsa `False`. `kabul` çağıranın işlevidir ve ayrıştırmayla aynı iş parçacığında çalışır
    (`..._asenkron` yürütücüde çağırır): yan etkisiz ve hızlı olmalıdır.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk` (girdi `HTML_AZAMI_KARAKTER`'i aşıyor).
    """
    _boyut_denetle(html)
    return _baglantilari_cikar(html, kabul, azami)


def html_baglantilari(html: str) -> list[tuple[str, str]]:
    """Belgedeki `href` taşıyan her `<a>` için `(href, bağlantı metni)`, belge sırasıyla.

    `href` özniteliğin kırpılmış değeridir (boş ya da değersiz `href` atlanır); bağlantı metni iç öğelerin metnidir ve
    boşlukları teke indirilmiştir (yalnız görsel içeren bağlantıda `""`). Adres çözme, şema/host süzme ve metin kısaltma
    çağıranındır. `script`/`style` içindeki ve yorumdaki `<a ...>` metinleri etiket değil ham metin/yorumdur: görünmez.

    Eşzamanlıdır (`html_metne` ile aynı kural: olay döngüsünden `html_baglantilari_asenkron`). Süzgeç ve üst sınır gerekiyorsa
    `html_baglantilari_sinirli`.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk`.
    """
    return html_baglantilari_sinirli(html)[0]


async def html_baglantilari_asenkron(html: str) -> list[tuple[str, str]]:
    """`html_baglantilari`'nin olay döngüsünü bloke etmeyen sürümü (`html_metne_asenkron` ile aynı yürütücü ve davranış)."""
    return (await html_baglantilari_sinirli_asenkron(html))[0]


async def html_baglantilari_sinirli_asenkron(
    html: str, kabul: Callable[[str], bool] | None = None, azami: int | None = None
) -> tuple[list[tuple[str, str]], bool]:
    """`html_baglantilari_sinirli`'nin olay döngüsünü bloke etmeyen sürümü (`html_metne_asenkron` ile aynı yürütücü ve davranış)."""
    _boyut_denetle(html)
    return await HTML_YURUTUCU.calistir_iptalli(_baglantilari_cikar_iptalli, html, kabul, azami)


def _baglantilari_cikar_iptalli(
    html: str, kabul: Callable[[str], bool] | None, azami: int | None, *, iptal: Callable[[], bool]
) -> tuple[list[tuple[str, str]], bool]:
    return _baglantilari_cikar(html, kabul, azami, iptal)
