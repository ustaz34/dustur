"""mevzuat.gov.tr (Mevzuat Bilgi Sistemi) adaptörü (Task 9): Cumhurbaşkanlığı mevzuat arama ve metin.

Uçlar (`sources/mevzuat_gov.yaml`, kova `cumhurbaskanligi`: 1 istek / 3 sn; Resmî Gazete ile ORTAK kova):

- `ara`: `POST https://www.mevzuat.gov.tr/Anasayfa/MevzuatDatatable` (JSON gövde) → `AramaSonucu` (`MevzuatKunye` listesi).
- `metin`: `GET /anasayfa/MevzuatFihristDetayIframe?MevzuatTur=&MevzuatNo=&MevzuatTertip=` → `Belge` (künyesiz).
- `madde_ayikla(metin, madde_no)`: SAF yardımcı (işlem değildir, istek atmaz): bütün metinden tek maddeyi ayıklar.
- `kanarya`: manifestteki kanarya gövdesiyle `ara`.

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, devre kesici, User-Agent, host izin listesi ve yönlendirme
`KaynakIstemcisi`'ndedir. Modül kendisi `Adaptor` yapısına uyar (`kimlik`, `islemler`, `kanarya`) ve import anında `kayit.kaydet`
ile kaydolur. Günlük yazılmaz (arama ifadesi dahil). Kaynaktan bağımsız yardımcılar `_ortak.py`'dedir.

İstek disiplini: kaynak, geliştirici IP'sini bir kez engellemiş Cumhurbaşkanlığı WAF'ının arkasındadır (ölçüm raporu, 4. tur). Her
girdi KAYNAĞA GİTMEDEN doğrulanır; adaptör antiforgery belirteci aramaz, çerez ya da başlık UYDURMAZ. Çerezler `KaynakIstemcisi`'nin
bellek içi kavanozundadır; kaynak isteği reddederse hata olduğu gibi yüzeye çıkar. `.doc` yolu (OLE ikili Word) hiç kullanılmaz.

Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, mevzuat.gov.tr bölümü; tools/olcum/hedefler.yaml `mevzuat_gov_*`):

- `POST /Anasayfa/MevzuatDatatable` 200 JSON döner. `MevzuatTur` hem metin (`Kanun`) hem sayı (`1`) kabul eder: adaptör sayı yollar.
- `AranacakIfade` Base64 (UTF-8 baytları, standart alfabe, dolgulu) OLMALIDIR: düz metinde süzgeç sessizce yok sayılır (tüm kanunlar,
  852). Base64'te `AranacakYer: "Baslik"`, `GenelArama: true` ile 301 doğru sonuç döndü.
- Başlıklarda `<span style='background-color:yellow'>…</span>` vurgusu vardır: her metin alanından sarmalayıcı atılır (iç metin
  kalır) ve alan düz metne indirilir. Hiçbir başlıkta vurgu yoksa süzgeç yok sayılmış olabilir: `filtre_yok_sayildi`.
- Metin yolu: bayt UTF-8, `<meta>` Windows-1254 diyor; çözme `KaynakIstemcisi`'nde bayttan yapılır (`baytlari_coz`).
- Tertip varsayılmaz, aramadan gelir (kanunlarda 5).

DOĞRULANMADI (Task 3 Step 7 canlı ölçümü; ilgili sabitler aşağıda işaretlidir):

- İstek gövdesinin kesin biçimi (`ISTEK_*` ve `PARAMETRE_*` sabitleri): yalnız ölçülen çağrının biçimi taklit edilir.
- Yanıt sarmalayıcısı (`LISTE_ANAHTARI`, `TOPLAM_ANAHTARI`): DataTables adları. Toplam olarak `recordsFiltered` (süzgeçli toplam)
  varsayıldı; `recordsTotal` (süzgeçsiz toplam; 852 mi 301 mi hangisinin hangi alanda olduğu ölçülmedi) bilerek OKUNMAZ. Genel yedek
  anahtar denenmez: sarmalayıcı ya da toplam yoksa `ayristirma_kaymasi` (kanarya biçim kaymasını bundan anlar).
- Öğe alanları (`OGE_*`): varlığa özgü adlar; çıplak ve genel adlar (`no`, `ad`, `tur`) aday değildir. Numarası, adı ya da tertibi
  okunamayan öğe atlanır (`ayristirma_kaymasi_olasi`).
- Antiforgery/çerez gereksinimi (çerezsiz istemcide durum ölçülmedi). Gerekirse oturum bellekte tutulur (Task 4); belirteç kazınmaz.

Künye: `kimlik = mevzuat_gov:<tur>.<tertip>.<no>`, `resmi_link = https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tur>&
MevzuatTertip=<tertip>` (`<tur>` istekteki tür kodudur). `mevzuat_no` baştaki sıfırları atılmış rakam dizisidir (`kanun_no_normallestir`;
`metin` aynı normalleşmeyi uygular, böylece künyedeki numara `metin`'e olduğu gibi verilebilir). `tr_uri` yalnız tür Kanun (1) VE tertip 4 ya da 5 ise (tertip 1–3 sessiz; Düstur'un 1–5 dışındaki tertip `tertip_bilinmiyor` uyarısı)
`tr://kanun/<no>` olur; mülga mevzuat (5) tertibe bakılmadan `tr://mulga/<no>`; başka tür için adres yoktur (`None`).
"""

import base64
import re
import sys
from bisect import bisect_left
from collections.abc import Callable, Iterator
from itertools import pairwise
from typing import Any, Literal, NamedTuple, get_args
from urllib.parse import urlencode

from hukuk_tr import kayit
from hukuk_tr.adaptorler._ortak import (
    belge_kur,
    bos_mu,
    ekle,
    gun_oku,
    kanun_no_normallestir,
    sayfalama_denetle,
    tam_sayi_mi,
    temiz_metin,
)
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.kodlama import HTML_YURUTUCU, html_metne, html_metne_asenkron
from hukuk_tr.truri import TERTIP_BILINMIYOR_UYARISI, guncel_kanun_tertibi_mi, kanun_tertibi_bilinmiyor_mu, kanun_uri, mulga_turu_mu, mulga_uri
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, MevzuatKunye

KAYNAK = "mevzuat_gov"
kimlik = KAYNAK  # `Adaptor` yapısı

TABAN_URL = "https://www.mevzuat.gov.tr"
ARAMA_URL = f"{TABAN_URL}/Anasayfa/MevzuatDatatable"
METIN_URL = f"{TABAN_URL}/anasayfa/MevzuatFihristDetayIframe"
RESMI_LINK_URL = f"{TABAN_URL}/mevzuat"

Yer = Literal["Baslik", "Icerik", "Tumu"]
YERLER: tuple[str, ...] = get_args(Yer)

KANUN_KODU = 1
"""Kanun türünün kodu (`MevzuatTur=1`): `tr_uri` yalnız bu türde üretilir."""
TUR_EN_AZ, TUR_EN_COK = 1, 99
VARSAYILAN_SAYFA, VARSAYILAN_BOYUT = 0, 10
AZAMI_BOYUT = 100
"""`length` üst sınırı; aşılırsa kırpılır ve `boyut_kirpildi` yazılır."""
IFADE_EN_AZ, IFADE_EN_COK = 2, 250
NO_KALIBI = re.compile(r"[0-9]{1,6}")
"""Künyedeki (`ara` sonucu) `mevzuat_no`: en çok 6 haneli ASCII rakam dizisi (baştaki sıfırlar atılır; yalnız sıfırlar geçersiz). `metin` girdisi için bkz. `METIN_NO_KALIBI`."""
METIN_NO_KALIBI = re.compile(r"[0-9]{1,9}")
"""`metin(no=...)` girdisi: en çok 9 haneli ASCII rakam dizisi (baştaki sıfırlar atılır; yalnız sıfırlar geçersiz). Künye numarasından (`NO_KALIBI`, 6 hane) AYRIDIR: kanun dışı türlerin numaraları (ölçülen 20112226, 200915478) 6 haneyi aşar. 9 hane `KANUN_NO_AZAMI_HANE` ile aynıdır; `isci.schema.json` `metin.no` deseniyle birebir eşleşmelidir."""
TERTIP_KALIBI = re.compile(r"[0-9]{1,2}")
"""`metin(tertip=...)` girdisi ve künyedeki `tertip`: 1–2 haneli ASCII rakam dizisi. Hiçbir zaman varsayılmaz."""

AD_AZAMI_KARAKTER = 1000
TUR_AZAMI_KARAKTER = 100
RG_SAYISI_AZAMI_KARAKTER = 64
ALAN_AZAMI_KARAKTER = 4096
"""Bir yanıt alanından işlenen en çok karakter (vurgu temizleme ve HTML indirgeme çalışması sınırlı kalsın)."""

# --- istek alan adları (DOĞRULANMADI, Task 3 Step 7; ölçülen çağrının biçimi) ---------------------------

ISTEK_DRAW = "draw"
ISTEK_BASLANGIC = "start"
ISTEK_UZUNLUK = "length"
ISTEK_PARAMETRELER = "parameters"
PARAMETRE_TUR = "MevzuatTur"
PARAMETRE_IFADE = "AranacakIfade"
PARAMETRE_YER = "AranacakYer"
PARAMETRE_GENEL_ARAMA = "GenelArama"
DRAW_DEGERI = 1
"""DataTables çizim sayacı; tek istekli kullanımda sabittir."""
SORGU_TUR, SORGU_NO, SORGU_TERTIP = "MevzuatTur", "MevzuatNo", "MevzuatTertip"
"""`metin` ve `resmi_link` sorgu parametreleri (metin ucu ölçüldü; `resmi_link` sırası: no, tür, tertip)."""

# --- yanıt alan adları (DOĞRULANMADI, Task 3 Step 7) ------------------------------------------------

LISTE_ANAHTARI = "data"
TOPLAM_ANAHTARI = "recordsFiltered"
OGE_NO_ALANI = "mevzuatNo"
OGE_AD_ALANI = "mevAdi"  # `mevzuatAdi` DEĞİL (o Bedesten'in alanıdır): 23 Aralık 2026 gerçek yanıtı
OGE_TERTIP_ALANI = "mevzuatTertip"
OGE_TUR_ALANI = "mevzuatTur"
OGE_RG_TARIHI_ALANI = "resmiGazeteTarihi"
OGE_RG_SAYISI_ALANI = "resmiGazeteSayisi"

# --- vurgu ---------------------------------------------------------------------------------------

_VURGU_ACILIS = (
    r"""<span\s++style\s*+=\s*+(?P<tirnak>['"]?+)\s*+background-color\s*+:\s*+yellow\s*+;?+\s*+(?P=tirnak)\s*+>"""
)
VURGU_ACILISI = re.compile(_VURGU_ACILIS, re.IGNORECASE)
"""Vurgu açılış etiketi: tırnak biçimi (`'`, `"`, yok), boşluk ve büyük/küçük harf farkı tolere edilir.

Bütün nicelikler SAHİPLENİCİDİR (`*+`, `++`, `?+`): geri izleme yoktur, deseni girdiyle doğrusal tutar. Sahiplenicisiz eski biçimde
(`yellow\\s*;?\\s*<tırnak>\\s*>`) tırnak boşken üç bitişik `\\s*` vardı ve `>` içermeyen bir boşluk dizisinde küp (O(n³)) zaman alırdı
(n = 4096'da ≈ 35 sn). Sahiplenici biçim eşdeğerdir: her niceliği izleyen öğe (`;`, tırnak, `>`, sabit sözcük) boşluk olamaz, yani
nicelik hiçbir zaman izleyen öğeye pay bırakmak zorunda kalmaz; kabul edilen dizgi kümesi değişmez."""
_VURGU_SARMALAYICI = re.compile(_VURGU_ACILIS + r"(?P<ic>[^<]*+)</span\s*+>", re.IGNORECASE)
"""Açılış etiketi + etiketsiz iç metin + kapanış: iç metin kalır (`[^<]*+` iç içe etiketlerde eşleşmez; ardından `<` gerekir, bu yüzden
sahiplenici olması eşleşme kümesini değiştirmez ve doğrusal çalışır)."""


def _duz_metin(ham: str, azami: int | None = None) -> str:
    """Kaynağın bir metin alanı → vurgu sarmalayıcıları atılmış, HTML etiketi/varlığı indirgenmiş, boşlukları teke inmiş düz metin
    (en çok `azami` karakter)."""
    ham = _VURGU_SARMALAYICI.sub(r"\g<ic>", ham[:ALAN_AZAMI_KARAKTER])
    if "<" in ham or "&" in ham:
        # Eşzamanlı `html_metne`: bu işlev `_ogeleri_kur` aracılığıyla ayrıştırma yürütücüsünün iş parçacığında çalışır (100 öğe x çok alan olay
        # döngüsünü tutmasın; bkz. `ara`). Girdi `ALAN_AZAMI_KARAKTER` (4096) ile sınırlıdır, yani boyut tavanına (`html_cok_buyuk`) takılamaz;
        # ayrıştırıcı bozuk işaretlemede de hata vermez (ağaç kurmaz, doğrusaldır). ÖZEL OLARAK YAKALANMAZ: bir gün fırlatırsa alan sessizce ""
        # olup nedeni gizlenmesin, hata arama sonucuna kadar yükselsin (sabit sebep/ayrıntı kodu taşır, girdi değil).
        ham = html_metne(ham)
    return temiz_metin(ham, azami)


# --- girdi doğrulama (istek atılmadan) ----------------------------------------------------------------


def _ifade_denetle(ifade: Any) -> str:
    """Kırpılmış, `IFADE_EN_AZ`–`IFADE_EN_COK` karakterlik, UTF-8'e kodlanabilir metin; aksi halde `ayristirma`/`gecersiz_ifade`."""
    if not isinstance(ifade, str):
        raise AdaptorHatasi("ayristirma", "gecersiz_ifade")
    ifade = ifade.strip()
    if not IFADE_EN_AZ <= len(ifade) <= IFADE_EN_COK:
        raise AdaptorHatasi("ayristirma", "gecersiz_ifade")
    try:
        ifade.encode("utf-8")
    except UnicodeEncodeError:  # yalnız vekil (surrogate) karakter: gövde UTF-8 baytı olarak kurulamaz
        raise AdaptorHatasi("ayristirma", "gecersiz_ifade") from None
    return ifade


def _tur_denetle(tur: Any) -> None:
    """`TUR_EN_AZ`–`TUR_EN_COK` tamsayı (bool, float, metin değil); aksi halde `ayristirma`/`gecersiz_tur`."""
    if not (tam_sayi_mi(tur) and TUR_EN_AZ <= tur <= TUR_EN_COK):
        raise AdaptorHatasi("ayristirma", "gecersiz_tur")


def _yer_denetle(yer: Any) -> None:
    if not isinstance(yer, str) or yer not in YERLER:
        raise AdaptorHatasi("ayristirma", "gecersiz_yer")


def _no_denetle(no: Any) -> str:
    """`METIN_NO_KALIBI`'na tam uyan ve sıfırdan farklı numara → baştaki sıfırları atılmış hâli; aksi halde `ayristirma`/`gecersiz_no`."""
    if not isinstance(no, str) or not METIN_NO_KALIBI.fullmatch(no) or (normal := kanun_no_normallestir(no)) is None:
        raise AdaptorHatasi("ayristirma", "gecersiz_no")
    return normal


def _tertip_denetle(tertip: Any) -> str:
    if not isinstance(tertip, str) or not TERTIP_KALIBI.fullmatch(tertip):
        raise AdaptorHatasi("ayristirma", "gecersiz_tertip")
    return tertip


# --- arama sonucu: künye -------------------------------------------------------------------------------


def resmi_link(tur: int, no: str, tertip: str) -> str:
    """Mevzuatın kaynaktaki sayfası: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tur>&MevzuatTertip=<tertip>`."""
    sorgu = urlencode([(SORGU_NO, no), (SORGU_TUR, tur), (SORGU_TERTIP, tertip)])
    return f"{RESMI_LINK_URL}?{sorgu}"


def _sayi_metni(deger: Any) -> str | None:
    """Tamsayı (bool değil) ya da metin alanı → düz metin; başka tip (nesne, liste, float, bool, null) `None`."""
    if tam_sayi_mi(deger):
        return str(deger)
    return _duz_metin(deger) if isinstance(deger, str) else None


def _rakam_mi(metin: str) -> bool:
    return metin.isascii() and metin.isdigit()


def _tur_oku(deger: Any, tur: int, uyarilar: list[str]) -> str | None:
    """Öğenin tür alanı → `MevzuatKunye.tur` metni; öğe isteğin türüne ait değilse `None` (öğe atlanır).

    Alan yok/boşsa istekteki tür kodu yazılır (süzgeç türe göredir). Sayısal kod ya da kod metni istekteki türle AYNI olmalıdır:
    farklıysa kaynak türü süzmemiş demektir ve yanlış türün künyesi üretilmez (öğe atlanır). Başka metin (`Kanun`) olduğu gibi
    (düz metne indirilip) yazılır. Okunamayan tip (nesne, liste, float, bool) istekteki kodu yazar ve `ayristirma_kaymasi_olasi` ekler.
    """
    if bos_mu(deger):
        return str(tur)
    metin = _sayi_metni(deger)
    if metin is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return str(tur)
    if _rakam_mi(metin):
        return str(tur) if int(metin) == tur else None
    return metin[:TUR_AZAMI_KARAKTER] or str(tur)


def _istege_bagli_alan(deger: Any, okuyucu: Callable[[Any], Any], uyarilar: list[str]) -> Any:
    """Yoksa/boşsa `None`; dolu ama `okuyucu` okuyamıyorsa `None` ve `ayristirma_kaymasi_olasi`."""
    if bos_mu(deger):
        return None
    sonuc = okuyucu(deger)
    if sonuc is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
    return sonuc


def _rg_tarihi_oku(deger: Any) -> Any:
    metin = _sayi_metni(deger)
    if metin is None:
        return None
    try:
        return gun_oku(metin)
    except (ValueError, OverflowError):  # OverflowError: 9999 yılı gibi uç değerlerde saat dilimi çevirisi
        return None


def _rg_sayisi_oku(deger: Any) -> str | None:
    metin = _sayi_metni(deger)
    if metin is None or not metin or len(metin) > RG_SAYISI_AZAMI_KARAKTER:
        return None
    return metin


def _kunye(oge: Any, tur: int, uyarilar: list[str]) -> MevzuatKunye | None:
    """Tek arama satırından `MevzuatKunye`; kurulamıyorsa `None` (öğe atlanır) ve `uyarilar`a gerekçe yazılır."""
    if not isinstance(oge, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    ham_no, ham_ad, ham_tertip = oge.get(OGE_NO_ALANI), oge.get(OGE_AD_ALANI), oge.get(OGE_TERTIP_ALANI)
    no_metni, tertip = _sayi_metni(ham_no), _sayi_metni(ham_tertip)
    no = kanun_no_normallestir(no_metni) if no_metni is not None else None
    ad = _duz_metin(ham_ad, AD_AZAMI_KARAKTER) if isinstance(ham_ad, str) else None
    if no is None or not NO_KALIBI.fullmatch(no) or not ad or tertip is None or not TERTIP_KALIBI.fullmatch(tertip):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # numara, ad ya da tertip okunamadı: kaynak biçimi kaymış olabilir
        return None
    tur_metni = _tur_oku(oge.get(OGE_TUR_ALANI), tur, uyarilar)
    if tur_metni is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # öğe istenen türde değil
        return None
    # 12b inceleme I-1: Kanun künyesinde tertip Düstur'un 1–5 tertibi dışındaysa `tr_uri` yokluğu görünür olur (TS eşi `mevzuat-gov.ts`); eski seri (1–3) sessizdir.
    if tur == KANUN_KODU and kanun_tertibi_bilinmiyor_mu(tertip):
        ekle(uyarilar, TERTIP_BILINMIYOR_UYARISI)
    # Kanun yalnız tertip 4/5 iken adres taşır (kanun serisi koruması, Görev 12b ek 1); mülga mevzuat (`MevzuatTur=5`) tertibe bakılmadan `tr://mulga/<no>` (F5). TS eşi `mevzuat-gov.ts`.
    tr_uri = None
    if tur == KANUN_KODU:
        tr_uri = kanun_uri(no) if guncel_kanun_tertibi_mi(tertip) else None
    elif mulga_turu_mu(tur_metni):
        tr_uri = mulga_uri(no)
    return MevzuatKunye(
        tip="mevzuat",
        kaynak=KAYNAK,
        kimlik=f"{KAYNAK}:{tur}.{tertip}.{no}",
        mevzuat_no=no,
        ad=ad,
        tur=tur_metni,
        tertip=tertip,
        rg_tarihi=_istege_bagli_alan(oge.get(OGE_RG_TARIHI_ALANI), _rg_tarihi_oku, uyarilar),
        rg_sayisi=_istege_bagli_alan(oge.get(OGE_RG_SAYISI_ALANI), _rg_sayisi_oku, uyarilar),
        gerekce_id=None,
        resmi_link=resmi_link(tur, no, tertip),
        tr_uri=tr_uri,
    )


def _ogeleri_kur(liste: list[Any], tur: int, uyarilar: list[str]) -> list[MevzuatKunye]:
    """Sayfadaki her satırdan künye kurar (okunamayanlar atlanır, gerekçe `uyarilar`a yazılır). Saftır; ayrıştırma yürütücüsünün iş parçacığında çalışır."""
    return [kunye for oge in liste if (kunye := _kunye(oge, tur, uyarilar)) is not None]


# --- işlemler ------------------------------------------------------------------------------------


async def ara(
    istemci: KaynakIstemcisi,
    *,
    ifade: str,
    tur: int,
    yer: Yer = "Baslik",
    sayfa: int = VARSAYILAN_SAYFA,
    boyut: int = VARSAYILAN_BOYUT,
) -> AramaSonucu:
    """Mevzuat arar (`POST /Anasayfa/MevzuatDatatable`, JSON gövde). Tam olarak BİR istek atılır.

    Girdi: `ifade` kırpılmış 2–250 karakter; `tur` 1–99 tamsayı (1 = Kanun; bool/float/metin geçersiz); `yer` `Baslik`, `Icerik` ya da
    `Tumu`; `sayfa` ≥ 0 (0 tabanlı) ve `boyut` ≥ 1 tamsayı. `boyut > AZAMI_BOYUT` (100) kırpılır ve `boyut_kirpildi` yazılır.
    Gövde: `{draw, start = sayfa*boyut, length = boyut, parameters: {MevzuatTur: tur, AranacakIfade: base64(utf8(ifade)),
    AranacakYer: yer, GenelArama: true}}`. `toplam` kaynağın süzgeçli toplamıdır (atlanan öğeler onu değiştirmez).

    Künye ve vurgu kuralları modül notundadır. Uyarılar: `boyut_kirpildi`; `filtre_yok_sayildi` (sayfada başlık var ama hiçbirinde
    vurgu yok: kaynak ifadeyi uygulamamış olabilir); `ayristirma_kaymasi_olasi` (numarası/adı/tertibi okunamayan ya da istenen türde
    olmayan öğe atlandı; okunamayan tür, tarih ya da RG sayısı: öğe kalır).

    Raises:
        AdaptorHatasi: `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_ifade`, `gecersiz_tur`, `gecersiz_yer`,
            `gecersiz_sayfalama`; yanıt gövdesi nesne değil: `govde_nesne_degil`), `ayristirma_kaymasi`/`data_ya_da_recordsFiltered`
            (liste sarmalayıcısı ya da toplam beklenen biçimde değil) ya da `KaynakIstemcisi` hataları (antiforgery reddi dahil).
    """
    ifade = _ifade_denetle(ifade)
    _tur_denetle(tur)
    _yer_denetle(yer)
    sayfalama_denetle(sayfa, boyut, ilk_sayfa=0)
    uyarilar: list[str] = []
    if boyut > AZAMI_BOYUT:
        boyut = AZAMI_BOYUT
        ekle(uyarilar, "boyut_kirpildi")

    govde = {
        ISTEK_DRAW: DRAW_DEGERI,
        ISTEK_BASLANGIC: sayfa * boyut,
        ISTEK_UZUNLUK: boyut,
        ISTEK_PARAMETRELER: {
            PARAMETRE_TUR: tur,
            PARAMETRE_IFADE: base64.b64encode(ifade.encode("utf-8")).decode("ascii"),
            PARAMETRE_YER: yer,
            PARAMETRE_GENEL_ARAMA: True,
        },
    }
    yanit = await istemci.istek("POST", ARAMA_URL, json=govde, beklenen="json", islem="ara", yonlendirme_azami=0)
    if not isinstance(yanit.json, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    liste, toplam = yanit.json.get(LISTE_ANAHTARI), yanit.json.get(TOPLAM_ANAHTARI)
    if not isinstance(liste, list) or not tam_sayi_mi(toplam) or toplam < 0:
        raise AdaptorHatasi("ayristirma_kaymasi", f"{LISTE_ANAHTARI}_ya_da_{TOPLAM_ANAHTARI}")

    ogeler = await HTML_YURUTUCU.calistir(_ogeleri_kur, liste, tur, uyarilar)  # saf CPU işi: olay döngüsünde değil, sınırlı yürütücüde
    ham_basliklar = [ad for oge in liste if isinstance(oge, dict) and isinstance(ad := oge.get(OGE_AD_ALANI), str)]
    if ham_basliklar and not any(VURGU_ACILISI.search(baslik[:ALAN_AZAMI_KARAKTER]) for baslik in ham_basliklar):
        ekle(uyarilar, "filtre_yok_sayildi")  # sonuç var ama hiçbir ham başlıkta vurgu yok: kaynak ifadeyi uygulamamış olabilir
    return AramaSonucu(ogeler=ogeler, toplam=toplam, uyarilar=uyarilar)


_KANUN_TURU = 1
_MADDE_SATIRI = re.compile(r"^[^\S\n]*(?:[^\W\d_]+[^\S\n]+){0,2}madde(?![^\W\d_])", re.IGNORECASE | re.MULTILINE)
"""Her kanunda satır başında «Madde» vardır; hiç yoksa sayfa kanun değildir (200 kodlu engel ya da hata sayfası). TS: `MADDE_SATIRI`."""
_KISA_METIN_KARAKTER = 1000
"""Kanun dışı türde yalnız bundan KISA ve maddesiz sayfa reddedilir (tebliğ maddesiz olabilir). TS: `KISA_METIN_KARAKTER`."""


async def metin(istemci: KaynakIstemcisi, *, tur: int, no: str, tertip: str) -> Belge:
    """Bir mevzuatın bütün metnini getirir (`GET /anasayfa/MevzuatFihristDetayIframe`). Tam olarak BİR istek atılır.

    `tur` 1–99 tamsayı; `no` ≤ 9 haneli rakam dizisi (`METIN_NO_KALIBI`; baştaki sıfırlar atılır, yalnız sıfır geçersiz); `tertip` 1–2 haneli rakam dizisi.
    `tertip` ASLA varsayılmaz: bir `ara` sonucundan (künye kimliği `mevzuat_gov:<tur>.<tertip>.<no>`) gelmelidir.

    Sayfa baytlardan çözülür (ölçüldü: bayt UTF-8, meta windows-1254 der: bayt kanıtı beyanı geçer), `html_metne_asenkron` ile metne
    çevrilir (`mime="text/html"`). `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` yanıtın ÖZGÜN baytlarındandır. `Belge.kunye` None'dır.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_tur`, `gecersiz_no`, `gecersiz_tertip` (istek atılmaz); `ayristirma`/`bos_metin`
            (sayfadan metin çıkmadı), `html_cok_buyuk`, `kodlama`; `ayristirma_kaymasi`/`maddesiz_kanun` ya da `maddesiz_kisa_metin`; `KaynakIstemcisi` hataları.
    """
    _tur_denetle(tur)
    no = _no_denetle(no)
    tertip = _tertip_denetle(tertip)
    sorgu = urlencode([(SORGU_TUR, tur), (SORGU_NO, no), (SORGU_TERTIP, tertip)])
    yanit = await istemci.istek("GET", f"{METIN_URL}?{sorgu}", beklenen="html", islem="metin", yonlendirme_azami=0)
    duz = await html_metne_asenkron(yanit.metin)
    if not duz.strip():
        raise AdaptorHatasi("ayristirma", "bos_metin")
    if _MADDE_SATIRI.search(duz) is None and (tur == _KANUN_TURU or len(duz) < _KISA_METIN_KARAKTER):
        raise AdaptorHatasi("ayristirma_kaymasi", "maddesiz_kanun" if tur == _KANUN_TURU else "maddesiz_kisa_metin")
    return belge_kur(yanit.bayt, "text/html", duz)


# --- madde ayıklama (saf) ------------------------------------------------------------------------------

MADDE_METIN_AZAMI_KARAKTER = 8_000_000
"""`madde_ayikla`nın işleyeceği en uzun metin (karakter). Büyük bir kanun metni 1-3 milyon karakterdir; `GOVDE_AZAMI_BAYT` (20 MiB) sınırına
kadar uzayan bir sayfanın tamamı taranmaz. Aşılırsa `madde_ayikla` `AdaptorHatasi("ayristirma", "madde_metni_cok_buyuk")` fırlatır: "madde yok"
(`None`) DEĞİLDİR, madde aranamadı (çağıran bunu "yok" diye iletmemeli). TS karşılığı aynı değeri kullanır."""
MADDE_AZAMI_BASLIK = 100_000
"""`madde_ayikla`nın tarayacağı en çok madde başlığı (en büyük kanunlar birkaç bindir; `MADDE 1-` satırlarıyla dolu bir metin işi sınırlı tutulur).
Hedef madde bu sayıya kadar bulunmazsa (daha fazla başlık var) `AdaptorHatasi("ayristirma", "madde_basligi_siniri")`: aranamadı, "yok" değil;
bulunmuşsa sonraki başlık (sınırı aşan ilk başlık da olsa) maddeyi bitirir."""
MADDE_NO_AZAMI_KARAKTER = 32
"""`madde_no` girdisinin en uzun hâli (`" 344 / A "` gibi biçimler çok daha kısadır); uzunu `None`."""
MADDE_AZAMI_ADAY = 2 * MADDE_AZAMI_BASLIK
"""Bakılacak en çok başlık sözü ("Madde" ile başlayan satır; başlık çıkmayanlar dahil). Aşılırsa `madde_basligi_siniri`."""
_ORTAK_BASLIK_AZAMI_NUMARA = 30  # bir ortak başlıkta sayılabilecek en çok numara (gerçekte en çok 11)
_ARALIK_AZAMI_GENISLIK = 500  # gerçekte en çok 95
_TIRESIZ_ALISKANLIK = 3  # başlıklarını tiresiz yazan mevzuat (bu kadar sıralı örnek) mülga maddeleri atlayabilir:
_AZAMI_ATLAMA = 10  # sonraki numara en çok bu kadar ileride olabilir
_YURUTME_AZAMI_KARAKTER = 600  # en uzun yürütme cümlesi (gerçekte en çok 172)
_YURUTME_AZAMI_SATIR = 20  # bentli yürütme maddesinde en çok satır (gerçekte 4)

_YATAY = r"[^\S\n]"  # satır sonu hariç boşluk: başlık denetimi satır dışına taşmaz
_HARF = "A-Za-zÇĞİÖŞÜçğıöşü"  # madde harfi: Latin harfleri ve Türkçe harfler (ardışık en çok üç: `5/AB`, `792/ÇÇ`)
_TIRE = "[-\u00ad\u2010-\u2015\u2212]"  # U+00AD görünmez ama tirenin yerinde ya da önünde durabilir (canlı TBK: `MADDE 464<U+00AD>- …`)
_DEGISIKLIK_NOTU = rf"\((?=(?:EK|Ek|MÜLGA|Mülga|DEĞİŞİK|Değişik|İPTAL|İptal|Yeniden)(?![{_HARF}]))"
_NOKTA = rf"{_YATAY}*+(?:\.{_YATAY}*+)?"
_MADDE_GIRDISI = re.compile(rf"([0-9]{{1,6}})(?:[ \t]*[/-][ \t]*([{_HARF}]{{1,3}}))?")
"""`madde_ayikla` girdisi: `344`, `5/A`, `5-A`, `53/Ç` (`5 / A` da kabul; satır sonu kabul edilmez)."""
_SOZ = (
    rf"((?:(?:EK|Ek|GEÇİCİ|GEÇICI|GECICI|Geçici|Gecici|MÜKERRER|Mükerrer|MUVAKKAT|Muvakkat){_YATAY}++){{0,2}})"
    rf"(MADDE|Madde|madde|Maddde|Medde|Madda)(?![{_HARF}])"
)
"""Başlık sözü. Gruplar: önekler, "Madde" sözü (kaynakta geçen yazım hataları dahil; küçük harflisi yalnız önekle başlıktır)."""
_BASLIK_SOZU = re.compile(rf"^{_YATAY}*+{_SOZ}", re.MULTILINE)
"""Satır başındaki başlık sözü. Sonrası aşağıdaki kalıplarla parça parça okunur; boşluk satır sonunu geçmez, büyük girdide doğrusaldır."""
_SONRAKI_SOZ = re.compile(rf"\s*+{_SOZ}")  # sonraki ilk dolu satırın başındaki başlık sözü (satır sonundan okunur)
_NUMARASIZ = re.compile(rf"{_YATAY}*+{_TIRE}")
_TIREDEN_SONRA = re.compile(rf"{_YATAY}*+{_TIRE}{_YATAY}*+([0-9l]{{1,6}})(?:/([{_HARF}]{{1,3}}))?{_YATAY}*+(?={_DEGISIKLIK_NOTU})")
"""Önekli başlıkta tireden sonra yazılmış numara (`Geçici Madde – 4 (Ek: …)`): yalnız ardında değişiklik notu varsa (`– 2/2/1984 tarihli`, `– 3 (üç) ay` metindir)."""
_ACILIS = re.compile(rf"(?:{_YATAY}*+:{_YATAY}*+|{_YATAY}++)(\({_YATAY}*+)?")  # 1: açılan parantez (`Madde (7 - 8) –`)
# 1: sayı (OCR'daki `l` 1'dir), 2: `/` ile harf, 3: bitişik tek harf (`25a`); dipnotlar (`[10]`) atlanır
_NUMARA = re.compile(rf"([0-9l]{{1,6}})(?:{_YATAY}*+/{_YATAY}*+([{_HARF}]{{1,3}})|([A-Za-z]))?(?![0-9{_HARF}])(?:{_YATAY}*+\[[0-9]{{1,3}}\]){{0,4}}")
_BAG = re.compile(rf"{_YATAY}*+(?:({_TIRE}(?:{_YATAY}*+{_TIRE}){{0,2}})|,|ve|VE|(il[aâ]|İL[AÂ])){_YATAY}*+(?=[0-9l])")  # 1: tire(ler), 2: `ilâ`; öbürleri sayma
_KAPANIS = re.compile(rf"{_YATAY}*+\)")
_BITIS = re.compile(rf"{_NOKTA}(?:{_TIRE}|{_DEGISIKLIK_NOTU})")
_TIRELI_ARALIK_BITISI = re.compile(
    rf"{_NOKTA}(?:{_TIRE}(?:{_YATAY}*+{_TIRE})?{_YATAY}*+(?:\(|Mülga|MÜLGA|İptal|İPTAL|[0-9]{{1,2}}[./][0-9]{{1,2}}[./][0-9]{{4}})|{_DEGISIKLIK_NOTU})"
)
"""Tireyle bağlanan aralığın bitişi: tireden sonra parantez, "Mülga"/"İptal" ya da tarih gelmelidir (`Madde 1 – 18-19 Haziran 1986` aralık değildir)."""
_CUMLE_IMI = r"(?:\[[0-9]{1,3}\]|\([0-9]{1,2}\))"  # cümlenin sonundaki dipnot imi: `[5]`; Cumhurbaşkanlığı yönetmeliklerinde `(1)`
_PARANTEZLI_KALAN = re.compile(rf"{_YATAY}*+\([^()\n]*+(?:\([^\n]*)?\){_NOKTA}(?:{_CUMLE_IMI}{_YATAY}*+){{0,4}}(?![^\n])")
"""Satırın kalanı yalnız bir parantez (`(… yerine işlenmiştir.)`). `(altı) ay içinde … çıkarılır.(1)` değildir: ilk parantez kapanınca metin sürüyor."""
_SATIR_SONU = re.compile(rf"{_YATAY}*+(?:[.:]{_YATAY}*+)?(?![^\n])")
_TIRESIZ_METIN = re.compile(rf"{_YATAY}++(?:\(1\)|[A-ZÇĞİÖŞÜ][a-zçğıöşü])")
_ALINTI_GIRISI = re.compile(rf"aşağıdaki(?![{_HARF}])[^.\n]{{0,200}}(?:değiştirilmiş|eklenmiş|düzenlenmiş|getirilmiş)tir[.:]?(?:{_YATAY}*+{_CUMLE_IMI})*\Z")
"""Ardından alıntı geleceğini söyleyen cümlenin sonu (`… aşağıdaki şekilde değiştirilmiştir.[2]`)."""
_ACIK_ALINTI = re.compile(rf"{_YATAY}*+[“\"«][^”\"»\n]*")  # alıntıyı açıp kapatmayan satır (alıntılanan maddenin kenar başlığı)
_ALINTI_BAKIS = 300  # önceki satırın en çok bu kadarına (sonundan) bakılır
_BU = rf"(?:Bu|İşbu){_YATAY}+"
_YURUTME_GIRISI = re.compile(rf"\s*+(?:\.\s*+)?(?:{_TIRE}\s*+){{0,2}}(?:\([^()\n]{{1,200}}\)\s*+){{0,4}}(?=(?:Bu|İşbu){_YATAY})")
"""Numaranın sonu ile yürütme cümlesi arası: nokta, tire, `(1)`, değişiklik notu."""
_YURUTME_BASI = re.compile(rf"{_BU}(?:[Kk]anun|[Tt]üzü[kğ]|[Nn]izamname|[Kk]ararname|Cumhurbaşkanlığı{_YATAY}+Kararname|[Yy]önetmeli[kğ]|[Tt]ebliğ)")
"""Cümlenin başı: düzenlemenin adı. `Karar` bilerek yok: kararın ekindeki yönetmelik, kararın kendi yürütme maddesinden SONRA başlar."""
_YURUTULEN = re.compile(
    rf"(?:[Hh][üu]kümlerini|hükmünü)(?![{_HARF}])|"
    rf"\A{_BU}(?:[Kk]anunu|[Tt]üzüğü|[Nn]izamnameyi|(?:[Kk]anun{_YATAY}+[Hh]ükmünde{_YATAY}+)?[Kk]ararnameyi|Cumhurbaşkanlığı{_YATAY}+Kararnamesini|[Yy]önetmeliği|[Tt]ebliği)(?![{_HARF}])"
)
"""Yürütülen: düzenlemenin hükümleri ya da kendisi (`Bu Kanunu …`). Aranmazsa `Bu Kanundaki görevleri Bakanlık yürütür.` de yürütme maddesi sayılırdı."""
_CUMLE_SONU = rf"{_YATAY}?\.?[0-9]{{0,2}}(?:{_YATAY}?{_CUMLE_IMI}){{0,4}}\Z"  # dipnot imleri (ayracı düşmüşse `4`) cümlenindir
_CUMLE_BITISI = re.compile(rf"[^\s.]\.(?:{_YATAY}*+{_CUMLE_IMI}){{0,4}}{_YATAY}*+\n")  # noktayla biten satır, yani hüküm cümlesi (`Kapsam ......` dolgusu değil)
_YURUTME_SONU = re.compile(rf"(?:([Yy]ürütür|yerine{_YATAY}getirir)|memurdur){_CUMLE_SONU}")
"""1: `yürütür`/`yerine getirir` (neyi yürüttüğü de aranır); eski dildeki `… icraya … memurdur` tek başına yeter."""
_YURUTME_SON_SATIRI = re.compile(rf"{_YATAY}*+[Yy]ürütür{_CUMLE_SONU}")  # bentli yazımın son satırı: `Bu Kanunun; / a) … / b) … / yürütür.`
_HARF_SIRASI = "ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ"

_MaddeNo = tuple[str, str]
"""(sayı, harf): `("344", "")`, `("53", "Ç")`."""


class _Baslik(NamedTuple):
    ofset: int  # başlık satırının başı
    onek: str  # "" düz madde; "Ek", "Geçici", "Mükerrer", "Muvakkat", "Ek Geçici" …
    araliklar: list[tuple[_MaddeNo, _MaddeNo]]  # (ilk, son); boşsa başlık numarasızdır
    govde: int  # numaraların (`satir`da satırın) bittiği yer
    tiresiz: bool  # tire ya da değişiklik notu yok: başlık olduğu ancak bağlamdan anlaşıldı
    alinti: bool  # alıntı giriş cümlesinin ardında ve sırası gelmemiş: alıntı mı, numara atlayan kanunun kendi maddesi mi, ancak bütün dizide anlaşılır


def _harf_normal(harf: str) -> str:
    """Türkçe büyük harf: `ı` → `I`, `i` → `İ` (`str.upper` ikisini de `I` yapar ve 309/ı ile 309/i'yi karıştırır)."""
    return harf.replace("ı", "I").replace("i", "İ").upper()


def _madde_no_coz(madde_no: Any) -> _MaddeNo | None:
    """`"344"`, `"5/A"`, `"5-A"` → `("344", "")`, `("5", "A")` (baştaki sıfırlar atılır, harf Türkçe büyütülür); biçim bozuksa `None`."""
    if not isinstance(madde_no, str) or len(madde_no) > MADDE_NO_AZAMI_KARAKTER:
        return None
    eslesme = _MADDE_GIRDISI.fullmatch(madde_no.strip())
    if eslesme is None or int(eslesme.group(1)) < 1:
        return None
    return str(int(eslesme.group(1))), _harf_normal(eslesme.group(2) or "")


def _madde_no_tam(a: _MaddeNo, b: _MaddeNo) -> bool:
    return a == b


def _madde_no_ayni(a: _MaddeNo, b: _MaddeNo) -> bool:
    """`I` ile `İ` ayırt edilmez (ASCII yazım ve `tr://` adresi ayıramaz)."""
    return a[0] == b[0] and a[1].replace("İ", "I") == b[1].replace("İ", "I")


def _sira_anahtari(no: _MaddeNo) -> tuple[int, int, list[int]]:
    """Kanundaki sıra: önce sayı, sonra harfsiz, sonra Türk alfabesi (`8`, `8/A`, `8/Ç`, `8/ÇÇ`, `9`)."""
    return int(no[0]), len(no[1]), [_HARF_SIRASI.find(h) for h in no[1]]


def _onek_adi(yazim: str) -> str:
    adlar = {"E": "Ek", "G": "Geçici"}
    return " ".join(adlar.get(o[0]) or ("Mükerrer" if o[1] in "Üü" else "Muvakkat") for o in yazim.split())


def _numara_kur(sayi: str, harf: str | None) -> _MaddeNo:
    """Başlıkta yazılan numara; OCR'daki `l` rakamların arasında 1'dir (`4l7`)."""
    return str(int(sayi.replace("l", "1"))), _harf_normal(harf or "")


def _numaralari_oku(
    metin: str, yer: int, onekli: bool, siradaki: Callable[[int], int | None] | None = None
) -> tuple[list[tuple[_MaddeNo, _MaddeNo]], str, int] | None:
    """Başlık sözünden sonrasını okur: (aralıklar, kesinlik, son); başlık değilse `None`. Kesinlik: `guclu` biçim tek başına yeter; `satir` numaradan sonra satır biter;
    `metin` numaradan sonra tiresiz metin başlar (son ikisi ancak bağlamla başlıktır). `son`: numaraların (`satir`da satırın) bittiği yer. `siradaki`
    (bkz. `_siradaki_duz_numara`): ardında yalnız parantez olan tireli aralığı onaylar; verilmezse öyle bir satır tek maddedir."""
    if onekli:
        t = _TIREDEN_SONRA.match(metin, yer)
        if t is not None and (no := _numara_kur(t.group(1), t.group(2)))[0] != "0":
            return [(no, no)], "guclu", t.end()
        if _NUMARASIZ.match(metin, yer):
            return [], "guclu", yer
    acilis = _ACILIS.match(metin, yer)
    if acilis is None:
        return None
    parantezli = acilis.group(1) is not None
    dizi: list[tuple[_MaddeNo, str, int]] = []  # (numara, önceki bağ, numaranın sonu)
    bag, i = "", acilis.end()
    while len(dizi) < _ORTAK_BASLIK_AZAMI_NUMARA:
        n = _NUMARA.match(metin, i)
        if n is None:
            break
        dizi.append((_numara_kur(n.group(1), n.group(2) or n.group(3)), bag, n.end()))
        b = _BAG.match(metin, n.end())
        if b is None:
            break
        bag, i = ("tire" if b.group(1) is not None else "ila" if b.group(2) is not None else "sayma"), b.end()
    if not dizi or int(dizi[0][0][0]) < 1:
        return None
    ilk = dizi[0][0]

    def kapat(son: int) -> int | None:
        """Numaradan sonra başlığın bittiği yer; parantezle açılan numara parantezle kapanmalıdır."""
        if not parantezli:
            return son
        k = _KAPANIS.match(metin, son)
        return None if k is None else k.end()

    # Ortak başlık: artan en uzun baş kısım. Artmayan sayı metindendir (`61 ila 70- 4/4/2013 tarihli …`); ardında tireyle sayı gelen numarada da başlık bitmiş olabilir.
    artan = 1
    while artan < len(dizi) and _sira_anahtari(dizi[artan - 1][0]) < _sira_anahtari(dizi[artan][0]):
        artan += 1
    for k in range(artan, 1, -1):
        if k < len(dizi) and dizi[k][1] != "tire":
            continue
        parca = dizi[:k]
        no, _, son = parca[-1]
        if int(no[0]) - int(ilk[0]) > _ARALIK_AZAMI_GENISLIK:
            continue
        bitis = kapat(son)
        if bitis is None:
            continue
        tireli = any(x[1] == "tire" for x in parca)
        if not (_TIRELI_ARALIK_BITISI if tireli else _BITIS).match(metin, bitis):
            if not tireli or siradaki is None or not _PARANTEZLI_KALAN.match(metin, bitis):
                continue
            sonra = siradaki(yer)
            if sonra is not None and sonra <= int(no[0]):
                continue
        araliklar: list[tuple[_MaddeNo, _MaddeNo]] = []
        for x_no, x_bag, _ in parca:
            if x_bag in ("tire", "ila"):
                araliklar[-1] = (araliklar[-1][0], x_no)
            else:
                araliklar.append((x_no, x_no))
        return araliklar, "guclu", bitis
    son_yer = kapat(dizi[0][2])
    if son_yer is None:
        return None
    for kalip, kesinlik in ((_BITIS, "guclu"), (_SATIR_SONU, "satir"), (_TIRESIZ_METIN, "metin")):
        if m := kalip.match(metin, son_yer):
            return [(ilk, ilk)], kesinlik, m.end() if kesinlik == "satir" else son_yer
    return None


def _siradaki_duz_numara(metin: str) -> Callable[[int], int | None]:
    """`yer`den sonraki ilk düz tireli başlığın numarasını (yoksa `None`) veren arayıcı. Sorulan yer hep ilerlemelidir: son bulunan başlık geçilmediyse yanıt aynıdır,
    yeniden aranmaz; bütün sorular metinde toplam bir geçiştir (`Madde (1 - 9) (x)` satırlarıyla dolu metinde her satır sona kadar aransaydı süre kareselleşirdi)."""
    ofset, no = -1, None  # hiç kalmadıysa `ofset` metnin sonudur

    def ara(yer: int) -> int | None:
        nonlocal ofset, no
        if ofset >= yer:
            return no
        ofset, no = len(metin), None
        for m in _BASLIK_SOZU.finditer(metin, yer):
            if m.group(1) or m.group(2) == "madde":
                continue
            okuma = _numaralari_oku(metin, m.end(), False)
            if okuma is not None and okuma[1] == "guclu":
                ofset, no = m.start(), int(okuma[0][0][0][0])
                break
        return no

    return ara


def _cetvel_hucresi_mi(metin: str, satir_sonu: int) -> bool:
    """`satir_sonu`nda biten tiresiz başlık satırı bir cetvelin hücresi mi: ardındaki ilk dolu satır da YALNIZ bir madde başlığı mı?"""
    m = _SONRAKI_SOZ.match(metin, satir_sonu)
    if m is None or (not m.group(1) and m.group(2) == "madde"):
        return False
    okuma = _numaralari_oku(metin, m.end(), bool(m.group(1)))
    return okuma is not None and okuma[1] == "satir"


def _onceki_dolu_satir(metin: str, yer: int) -> tuple[int, int] | None:
    """`yer`den önceki son dolu satır: (başı, kırpılmış sonu); yoksa `None`."""
    son = yer
    while son > 0 and metin[son - 1].isspace():
        son -= 1
    return None if son == 0 else (metin.rfind("\n", 0, son) + 1, son)


def _alinti_mi(metin: str, yer: int) -> bool:
    """`yer`deki (satır başı) başlık, önceki satırın haber verdiği bir alıntının başı mı? Alıntı kendi kenar başlığıyla da açılmış olabilir (7524 m.3): o tek satır atlanır."""
    satir = _onceki_dolu_satir(metin, yer)
    if satir is not None and satir[1] - satir[0] <= _ALINTI_BAKIS and _ACIK_ALINTI.fullmatch(metin, *satir):
        satir = _onceki_dolu_satir(metin, satir[0])
    return satir is not None and _ALINTI_GIRISI.search(metin[max(satir[0], satir[1] - _ALINTI_BAKIS) : satir[1]]) is not None


def _basliklari_tara(metin: str) -> Iterator[_Baslik | None]:
    """Metindeki madde başlıkları, metin sırasıyla ve tembel. `MADDE_AZAMI_ADAY` sözden sonra tarama durur ve son öğe olarak `None` verilir: tarama YARIMDIR."""
    siradaki = _siradaki_duz_numara(metin)
    onceki_duz = tiresiz = 0
    for aday, m in enumerate(_BASLIK_SOZU.finditer(metin)):
        if aday >= MADDE_AZAMI_ADAY:
            yield None
            return
        onek = m.group(1) and _onek_adi(m.group(1))
        if not onek and m.group(2) == "madde":
            continue
        okuma = _numaralari_oku(metin, m.end(), bool(onek), None if onek else siradaki)
        if okuma is None:
            continue
        araliklar, kesinlik, bitis = okuma
        ilk = araliklar[0][0] if araliklar else None
        son = araliklar[-1][1] if araliklar else None
        if kesinlik != "guclu":
            # Tiresiz satır yalnız SIRASI gelen numaradaysa başlıktır: aynı satırlar kanun sonundaki değişiklik cetvellerinde de geçer.
            if onek or son is None or son[1]:
                continue
            atlama = int(son[0]) - onceki_duz
            if not 1 <= atlama <= (_AZAMI_ATLAMA if kesinlik == "satir" and tiresiz >= _TIRESIZ_ALISKANLIK else 1):
                continue
            if kesinlik == "satir" and _cetvel_hucresi_mi(metin, bitis):
                continue
        # Kanunun sırada beklenen maddesi (önceki düz numaranın bir fazlası ya da aynı numaranın harflisi) alıntı sayılmaz.
        sirada = not onek and ilk is not None and int(ilk[0]) == onceki_duz + (0 if ilk[1] else 1)
        alinti = not sirada and _alinti_mi(metin, m.start())
        if alinti and onek:
            continue
        if kesinlik == "satir":
            tiresiz += 1
        if not onek and son is not None and not alinti:
            onceki_duz = int(son[0])
        yield _Baslik(m.start(), onek, araliklar, bitis, kesinlik != "guclu", alinti)


def _ortak_mi(b: _Baslik) -> bool:
    """Başlık birden çok maddeyi mi adlandırıyor?"""
    return len(b.araliklar) > 1 or any(ilk != son for ilk, son in b.araliklar)


def _once(a: _Baslik, b: _Baslik) -> bool:
    """Kanun sırasında `a` (bütün numaraları) `b`den önce mi?"""
    return _sira_anahtari(a.araliklar[-1][1]) < _sira_anahtari(b.araliklar[0][0])


def _yurutme_cumlesi(metin: str, govde: int, bitis: int) -> int | None:
    """Maddenin metni (`govde`: numaranın sonu, `bitis`: maddenin sonu) mevzuatın yürütme cümlesiyse (`Bu Kanun hükümlerini Bakanlar Kurulu yürütür.`) cümlenin
    bittiği yer, değilse `None`. Yürütme maddesi kanunun son hükmüdür: ardından gelen cetvel, liste ve dipnot maddenin metni değildir."""
    giris = _YURUTME_GIRISI.match(metin, govde)
    if giris is None or giris.end() >= bitis:
        return None
    bas = giris.end()

    def satir_sonu(yer: int) -> int:
        n = metin.find("\n", yer)
        return bitis if n < 0 or n > bitis else n

    son = satir_sonu(bas)
    if son - bas > _YURUTME_AZAMI_KARAKTER:
        return None
    cumle = metin[bas:son].strip()
    if not _YURUTME_BASI.match(cumle):
        return None
    fiil = _YURUTME_SONU.search(cumle)
    if fiil is not None:
        return bas + len(cumle) if fiil.group(1) is None or _YURUTULEN.search(cumle) else None
    if not cumle.endswith(";"):
        return None
    for _ in range(_YURUTME_AZAMI_SATIR):
        if son >= bitis:
            break
        yer = son + 1
        son = satir_sonu(yer)
        satir = _onceki_dolu_satir(metin, son)
        if satir is not None and satir[0] >= yer and satir[1] - satir[0] <= _YURUTME_AZAMI_KARAKTER and _YURUTME_SON_SATIRI.match(metin[satir[0] : satir[1]]):
            return satir[1]
    return None


def _kanun_sonu(metin: str, ham: list[_Baslik], bitis: int) -> int | None:
    """Kanunun bittiği yer: ardından hemen sonraki numara gelmeyen ilk yürütme maddesinin cümle sonu (66 sayılı Kanunda m.11'den sonra m.12 gelir: kanun bitmemiştir).
    Cetvelin tiresiz satırı, başlıklarını tireyle yazan kanunun sırasını sürdürmüş sayılmaz."""
    for i, b in enumerate(ham):
        if b.onek:
            continue
        son = _yurutme_cumlesi(metin, b.govde, ham[i + 1].ofset if i + 1 < len(ham) else bitis)
        if son is None:
            continue
        j = i + 1
        while j < len(ham) and (ham[j].onek or (ham[j].tiresiz and not b.tiresiz)):
            j += 1
        if j == len(ham) or int(ham[j].araliklar[0][0][0]) != int(b.araliklar[-1][1][0]) + 1:
            return son
    return None


def _govde_basi(metin: str, ham: list[_Baslik]) -> int:
    """Metnin başında içindekiler listesi varsa gövdenin başladığı yer, yoksa 0. `ham`: kanun bitene kadarki başlıklar. Liste, tireli `Madde 1 –`den önceki en az iki başlıktır
    ve tiresiz `Madde 1 Amaç` ile başlar. Başlıklarını tiresiz yazan kanunun alıntıladığı `Madde 1 –` gövdenin başı değildir; bu yüzden iki kanıt birlikte aranır:

    - Satırların yarıdan azı hüküm (noktayla biten satır) taşır. Biri `… A.Ş.` diye bitebilir; sonuncunun ardında ön söz olabilir, o satır tartıya girmez.
    - Kanun maddelerini tireli yazar: tireli başlıkların taşıdığı madde, tiresizlerinkinin yarısından çoktur.

    Örneği görülmeyen iki sınır: satırlarının yarısı ya da çoğu noktayla biten liste tanınmaz; yürütme maddesi olmayan, maddelerinin çoğu hüküm taşımayan (mülga) tiresiz
    bir metnin ardına bütün bir kanun eklenmişse metnin kendi maddeleri liste sanılır."""

    def birinci(tiresiz: bool) -> int:
        return next((i for i, b in enumerate(ham) if b.tiresiz == tiresiz and not b.onek and b.araliklar[0][0] == ("1", "")), -1)

    def madde_sayisi(tiresiz: bool) -> int:
        return sum(int(b.araliklar[-1][1][0]) - int(b.araliklar[0][0][0]) + 1 for b in ham if not b.onek and b.tiresiz == tiresiz)

    liste, govde = birinci(True), birinci(False)
    if liste < 0 or govde <= liste + 1:
        return 0
    hukumlu = sum(_CUMLE_BITISI.search(metin, b.ofset, sonraki.ofset) is not None for b, sonraki in pairwise(ham[liste:govde]))
    return ham[govde].ofset if hukumlu * 2 < govde - 1 - liste and madde_sayisi(False) * 2 > madde_sayisi(True) else 0


def _ana_dizi(duz: list[_Baslik]) -> list[_Baslik]:
    """Düz başlıkların en uzun artan dizisi, metin sırasıyla: kanunun kendi madde sırası. Yinelenen numarada önce gelen kalır. Sabır yöntemi: `uclar[k]`, k+1 uzunluğundaki
    dizilerin en küçük numarayla biteni; `onceki[i]`, `i`nin dizideki bir öncesi (`-1`: yok)."""
    uclar: list[int] = []
    onceki: list[int] = []

    def son(i: int) -> tuple[int, int, list[int]]:
        return _sira_anahtari(duz[i].araliklar[-1][1])

    for i, b in enumerate(duz):
        yer = bisect_left(uclar, _sira_anahtari(b.araliklar[0][0]), key=son)
        onceki.append(uclar[yer - 1] if yer else -1)
        if yer == len(uclar):
            uclar.append(i)
        elif son(i) < son(uclar[yer]):
            uclar[yer] = i
    dizi: list[_Baslik] = []
    i = uclar[-1] if uclar else -1
    while i >= 0:
        dizi.append(duz[i])
        i = onceki[i]
    return dizi[::-1]


def _madde_dizini(metin: str) -> tuple[list[_Baslik], int | None, int | None]:
    """(başlıklar, kanunun bittiği yer, taramanın bittiği yer). Cetvel hücresi, alıntı ve içindekiler satırı başlıklar arasında yoktur. Son öğe yalnız tarama bir boyut
    sınırında durduysa doludur: ondan sonrası BİLİNMİYOR."""
    ham: list[_Baslik] = []
    tarama_sonu: int | None = None
    for b in _basliklari_tara(metin):
        if b is not None:
            ham.append(b)
        if b is None or len(ham) > MADDE_AZAMI_BASLIK:
            tarama_sonu = ham.pop().ofset if ham else 0  # son başlığın maddesi nerede bitiyor, bilinmiyor
            break
    kesin = [b for b in ham if not b.alinti]
    kanun_sonu = _kanun_sonu(metin, kesin, len(metin) if tarama_sonu is None else tarama_sonu)

    def bitti(b: _Baslik) -> bool:
        return kanun_sonu is not None and b.ofset >= kanun_sonu

    kanunda = [b for b in kesin if not bitti(b)]
    bas = _govde_basi(metin, kanunda)
    kalan = [b for b in ham if not b.tiresiz or (b.ofset >= bas and not bitti(b))]  # içindekiler satırı ve cetvel hücresi değil
    if len(kesin) == len(ham):
        return kalan, kanun_sonu, tarama_sonu
    # Alıntı adayı, ana sıradaki önceki ve sonraki maddenin arasına düşüyorsa kanunun kendi maddesidir (kanun numara atlamıştır); değilse başlık değildir.
    # Kanunun sırası yürütme maddesiyle biter. Daha büyük numara alıntıdır: art arda alıntılanan maddelerde giriş cümlesi yalnız ilkinin önündedir, ötekiler aday olarak tanınmaz.
    yurutme = None if kanun_sonu is None else kanunda[-1]
    dizi = _ana_dizi([b for b in kanunda if not b.onek and (not b.tiresiz or b.ofset >= bas) and (yurutme is None or b is yurutme or _once(b, yurutme))])
    basliklar: list[_Baslik] = []
    k = 0
    for b in kalan:
        if k < len(dizi) and b is dizi[k]:
            k += 1
        if not b.alinti or (0 < k < len(dizi) and _once(dizi[k - 1], b) and _once(b, dizi[k])):
            basliklar.append(b)
    return basliklar, kanun_sonu, tarama_sonu


def _kapsar(aralik: tuple[_MaddeNo, _MaddeNo], hedef: _MaddeNo, ayni: Callable[[_MaddeNo, _MaddeNo], bool]) -> bool:
    """Aralık bu maddeyi kapsıyor mu? Harfli madde ancak uçlardan biriyse ya da sayısı ÜST ucunkiyle aynıysa kapsanır (`1-13/E` 13/A'yı içerir; `6 ilâ 11` 8/A'yı içermez)."""
    ilk, son = aralik
    if ayni(ilk, hedef) or ayni(son, hedef):
        return True
    if hedef[1] and son[0] != hedef[0]:
        return False
    return _sira_anahtari(ilk) < _sira_anahtari(hedef) < _sira_anahtari(son)


def madde_ayikla(metin: str, madde_no: str) -> str | None:
    """Mevzuatın bütün metninden (`metin` işleminin çıktısı) tek maddeyi ayıklar; bulunamazsa `None`.

    İki ayrı soru vardır (B5): "bu satır önceki maddeyi BİTİRİR mi?" geniş, "bu, İSTENEN madde mi?" kesin yanıtlanır. Madde satır başındaki
    `[önek] MADDE|Madde <numaralar> <bitiş>` başlığıyla başlar ve bir sonraki başlığa kadar sürer; başlık satırı dahildir, sonuç kırpılır.

    - Numara `53`, `53/A`, `53/Ç`; ardında dipnot (`7[10]`) olabilir. Numarasız başlık yalnız önekle olur (`Geçici Madde –`).
    - Bitiş tire ya da değişiklik notudur (`(Mülga: …`). Tiresiz satır (`Madde 61`) yalnız sırası gelen numaradaysa başlıktır.
    - Metinde geçen her başlık bu mevzuatın maddesi değildir: cetvel hücresi (tiresiz satırın ardındaki ilk dolu satır da yalnız bir madde başlığı) ve alıntı
      (önceki dolu satır `aşağıdaki … değiştirilmiştir/eklenmiştir/düzenlenmiştir/getirilmiştir.` diye biter, gelen numara sıradaki değildir) başlık sayılmaz.
      Numara kanunun önceki ve sonraki maddesinin arasındaysa kanun numara atlamıştır, madde kendisinindir (m.7'den sonra m.9, ardından m.10).
    - Ortak başlık (`Madde 6 ilâ 11 –`, `Madde 25-54 – (…)`, `Madde 4, 5, 6 –`) içindeki HER maddeye aynı metni verir; hemen ardından o maddenin
      açık başlığı geliyorsa o verilir. Tireli aralığın ardından tire yerine parantez geliyorsa (`Madde 1 – 17 (… yerine işlenmiştir.)`) satırın kalanı
      yalnız o parantez olmalı ve sıradaki düz başlık (varsa) aralığı geçmelidir: `Madde 7 – 15 (onbeş) gün …` tek maddedir.
    - İçindekiler listesinin satırları başlık sayılmaz: gövdeyi açan tireli `Madde 1 –`den önceki tiresiz `Madde 1 Amaç`, `Madde 2 Kapsam` … satırları (bkz. `_govde_basi`).
    - Kanun YÜRÜTME maddesiyle biter (`Bu Kanun hükümlerini Bakanlar Kurulu yürütür.`): ardından gelen cetvel, liste, dipnot ve «işlenemeyen hükümler» o maddenin
      metni değildir, ayrılır; oradaki tiresiz satır başlık sayılmaz. Ardından gelen düz madde hemen sonraki numaradaysa kanun bitmemiştir.
    - Önekli başlıklar (`Ek`, `Geçici`, `Mükerrer`, `Muvakkat`) düz `MADDE N` olarak eşleşmez, yalnız önceki maddeyi bitirir.
    - Numara karşılaştırması sayısaldır (`0344` = `344`); harf büyük/küçük harf duyarsız ve TÜRKÇEDİR (`ı` ↔ `I`, `i` ↔ `İ`; `C` ile `Ç` ayrı
      maddedir). `I`/`İ` çiftinden yalnız biri varsa öbür yazım da onu bulur. Birden çok eşleşmede ilki alınır.

    Saf ve kaynaksızdır (istek atmaz). Üç ayrı sonuç vardır ve karıştırılmaz:

    - madde YOK: tarama tamamlandı, bu numaralı madde bulunmadı → `None` (ayrıca geçersiz girdi: metin olmayan değer ya da biçimi bozuk/`MADDE_NO_AZAMI_KARAKTER`'den
      uzun `madde_no` da `None` döner);
    - ARANAMADI (sınır aşıldı): metin `MADDE_METIN_AZAMI_KARAKTER`'den uzunsa ya da hedef madde ilk `MADDE_AZAMI_BASLIK` başlıkta bulunamamış ve metinde daha fazla
      başlık varsa tarama yarım kalır: madde varlığı bilinmez, bu yüzden `None` DEĞİL hata fırlatılır;
    - bulundu → metin (hedef bulunmuşsa onu bitiren sonraki başlık, sınırın ötesinde olsa da kullanılır).

    Girdiyle doğrusal çalışır ve işi sınırlıdır.

    Raises:
        AdaptorHatasi: `ayristirma`/`madde_metni_cok_buyuk` (metin `MADDE_METIN_AZAMI_KARAKTER`'den uzun), `ayristirma`/`madde_basligi_siniri`
            (hedef ilk `MADDE_AZAMI_BASLIK` başlıkta yok, daha çok başlık var). İkisi de "madde yok" değildir (kapı bunları `yok` diye göstermemeli).
    """
    hedef = _madde_no_coz(madde_no)
    if hedef is None or not isinstance(metin, str):
        return None
    if len(metin) > MADDE_METIN_AZAMI_KARAKTER:
        raise AdaptorHatasi("ayristirma", "madde_metni_cok_buyuk")
    basliklar, kanun_sonu, tarama_sonu = _madde_dizini(metin)

    def bul(ayni: Callable[[_MaddeNo, _MaddeNo], bool]) -> int | None:
        return next((i for i, b in enumerate(basliklar) if not b.onek and any(_kapsar(a, hedef, ayni) for a in b.araliklar)), None)

    i = bul(_madde_no_tam)
    if i is None:
        if tarama_sonu is not None:
            raise AdaptorHatasi("ayristirma", "madde_basligi_siniri")  # harfi harfine eşleşen, taranmayan kısımda olabilir
        i = bul(_madde_no_ayni)
        if i is None:
            return None
    # `Madde 1 ilâ 13 – (…)` satırının hemen ardındaki `Madde 13- …` maddenin kendisidir; araya başka başlık girdiyse aynı numara alıntıdır.
    if _ortak_mi(basliklar[i]) and i + 1 < len(basliklar):
        sonraki = basliklar[i + 1]
        if not sonraki.onek and not _ortak_mi(sonraki) and _kapsar(sonraki.araliklar[0], hedef, _madde_no_tam):
            i += 1
    bas = basliklar[i].ofset
    bitis = basliklar[i + 1].ofset if i + 1 < len(basliklar) else len(metin) if tarama_sonu is None else tarama_sonu
    return metin[bas : kanun_sonu if kanun_sonu is not None and bas < kanun_sonu < bitis else bitis].strip()


async def kanarya(istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu:
    """Manifestteki kanarya gövdesiyle `ara`'yı çağırır (`govde` değişmez)."""
    return await ara(istemci, **govde)


islemler = {
    "ara": ara,
    "metin": metin,
}

kayit.kaydet(sys.modules[__name__])
