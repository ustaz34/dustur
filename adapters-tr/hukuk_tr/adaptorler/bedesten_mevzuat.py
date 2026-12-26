"""Bedesten (Adalet Bakanlığı) mevzuat işlemleri (Task 6).

Ayrı bir adaptör değildir: `bedesten.py` bu beş işlevi yeniden dışa açar ve `kimlik="bedesten"` adaptörünün `islemler`
sözlüğüne koyar (`ara`, `getir` ile birlikte yedi işlem; `sources/bedesten.yaml`). Bu modül kayıt defterine kendisi
kaydolmaz. Ortak yardımcılar `_bedesten_ortak.py`'dedir (içtihat modülüyle aynı zarf, belge ve doğrulama kuralları).

Uçlar (kova `bedesten`: 1 istek / 3,5 sn; içtihatla aynı kova):

- `mevzuat_ara`: `POST https://bedesten.adalet.gov.tr/mevzuat/searchDocuments` → `AramaSonucu` (`MevzuatKunye` listesi).
- `madde_agaci`: `POST …/mevzuat/mevzuatMaddeTree` → `AramaSonucu` (özyinelemeli `MaddeDugumu` listesi).
- `madde_getir`: `POST …/mevzuat/getDocumentContent` (`documentType: MADDE`) → `Belge`.
- `mevzuat_metni`: `POST …/mevzuat/getDocumentContent` (`documentType: MEVZUAT`) → `Belge`.
- `gerekce_getir`: `POST …/mevzuat/getGerekceContent` → `Belge`.

Ölçülmüş gerçekler (docs/olcum/2026-12-19-tr-f12-olcumu.md):

- 6698 araması `mevzuatId 104383` ve `gerekceId: null` döndü; kayıt `kimlik="bedesten_mevzuat:104383"` olur.
- Madde ağacında bölüm düğümünün `maddeNo` değeri `null`'dır (`MaddeDugumu.madde_no` None).
- `pageSize` en çok 20'dir; 21 gönderilince HTTP 200 ama `metadata.FMTE` döner (`ayristirma`). Adaptör fazlasını 20'ye
  kırpar ve `boyut_kirpildi` uyarısı ekler; böylece 21 kaynağa hiç gitmez.
- `getDocumentContent` (`MADDE`) 404 `cm-service` döner (yedek yol Task 15'te): `AdaptorHatasi("http_404", "belge_servisi")`.
  Aynı kural `getGerekceContent` için de uygulanır.

DOĞRULANMADI (Task 3 Step 7): yalnız `mevzuatId`, `gerekceId` ve ağaçtaki `maddeNo` alan adları ölçüldü. Bu modüldeki bütün
öteki istek ve yanıt alan adları (`mevzuatNo`, `mevzuatAdi`, `mevzuatTur`, `mevzuatTertip`, `resmiGazeteTarihi`,
`resmiGazeteSayisi`, `mevzuatList`, `maddeId`, `maddeBaslik`, `children`, `documentType`, `mevzuatTurList` ...) en iyi
tahmindir ve aşağıdaki adlı sabitlerde toplanır; canlı ölçüm yanlış çıkarsa yalnız o sabitler değişir. Yanıt savunmacı
okunur: mevzuat numarası, ad ve tür için küçük bir aday anahtar kümesi vardır (Task 5'te `esasNo` ve `esasNoYil`/`Sira`'nın
birlikte kabul edilmesi gibi). Aday anahtarlar YALNIZ varlık önekli adlardır (`mevzuatNo`, `kanunNo`, `mevzuatAdi`,
`mevzuatTur`, `maddeBaslik` ...); çıplak ve genel adlar (`no`, `adi`, `tur`, `tertip`, `baslik`) aday değildir: başka bir
alanın değeri sessizce numara, ad ya da tür sanılır, yanlış bir atıf üretirdi. Değeri dolu ilk aday kullanılır (null ve
boşluktan ibaret metin "yok" sayılır); birden çok aday doluysa ve okunan değerleri farklıysa hangisinin doğru olduğu
bilinemez: alan okunamamış sayılır. Kimliği, numarası ya da adı okunamayan öğe atlanır ve `ayristirma_kaymasi_olasi`
uyarısı yazılır; çökmez. Okunamayan alan adı kayması `ayristirma_kaymasi` ya da uyarı olarak görünür, sessizce yanlış değer
üretmez. Tür nesne olarak gelirse (`{"id": 1, "name": ...}`) okunmaz (okunamayan tür: `tur=""`, Kanun sayılmaz); biçim canlıda
doğrulanınca ona özgü anahtarlarla eklenir.

`tr_uri` yalnız tür Kanun VE Düstur tertibi 4 ya da 5 ise (1960 sonrası seri; tertip 3, bilinmiyor ya da başka → `None`; tertip 1–3 sessiz, tertip yok/okunamayan/1–5 dışı `tertip_bilinmiyor` uyarısı) `tr://kanun/<no>` olur (mülga türler tertibe bakılmadan `tr://mulga/<no>`; başka tür için adres yok: `None`). Tür karşılaştırması
NFC + Türkçe küçük harf katlamasıyla yapılır; tür kodu olarak yalnız 1 (sayı ya da `"1"` metni) Kanun sayılır. Kanun numarası
`kanun_uri`'den önce normalleştirilir: baştaki sıfırlar atılır (`"06698"` → `"6698"`) ve `MevzuatKunye.mevzuat_no` da bu
normalleşmiş değerdir (künye ile adres aynı numarayı taşır); Kanun dışı türlerde numara olduğu gibi kalır (`"0123"` bir
yönetmelik numarası olabilir). Kanun numarası rakam dizisi değilse ya da yalnız sıfırlardan oluşuyorsa öğe atılmaz:
`tr_uri=None` ve `tr_uri_uretilemedi` uyarısı yazılır (`mevzuat_no` kaynaktaki hâliyle kalır).

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz; hız, devre kesici, UA ve host izin listesi
`KaynakIstemcisi`'ndedir. Günlük yazılmaz (sorgu metni dahil).
"""

import re
import unicodedata
from collections.abc import Callable
from typing import Any

from hukuk_tr.adaptorler._bedesten_ortak import (
    BELGE_KIMLIGI_KALIBI,
    KAYNAK,
    UYGULAMA_ADI,
    belge_istegi,
    kimlik_denetle,
    turleri_denetle,
    veriyi_ayikla,
)
from hukuk_tr.adaptorler._ortak import (
    bos_mu,
    ekle,
    gun_oku,
    kanun_no_normallestir,
    metin_ya_da_none,
    metni_denetle,
    sayfalama_denetle,
    tam_sayi_mi,
    temiz_metin,
)
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.truri import TERTIP_BILINMIYOR_UYARISI, guncel_kanun_tertibi_mi, kanun_tertibi_bilinmiyor_mu, kanun_uri, mulga_turu_mu, mulga_uri
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, MaddeDugumu, MevzuatKunye

KIMLIK_ONEKI = "bedesten_mevzuat"
"""`MevzuatKunye.kimlik` = `"bedesten_mevzuat:<mevzuatId>"`; `kaynak` adaptörün kimliğidir (`bedesten`)."""

# --- uçlar ----------------------------------------------------------------------------------------

MEVZUAT_ARAMA_URL = "https://bedesten.adalet.gov.tr/mevzuat/searchDocuments"
MADDE_AGACI_URL = "https://bedesten.adalet.gov.tr/mevzuat/mevzuatMaddeTree"
MEVZUAT_BELGE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getDocumentContent"
GEREKCE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getGerekceContent"
MEVZUAT_RESMI_LINK_SABLONU = "https://mevzuat.adalet.gov.tr/mevzuat/{mevzuat_id}"

AZAMI_BOYUT = 20
"""Mevzuat `pageSize` üst sınırı (ölçüldü: 21 gönderilince HTTP 200 + `FMTE`). Fazlası kırpılır."""

MEVZUAT_NO_KALIBI = re.compile(r"[0-9]{1,12}")
"""`mevzuat_ara(mevzuat_no=...)` girdisi: yalnız ASCII rakam dizisi."""

AGAC_AZAMI_DERINLIK = 50
AGAC_AZAMI_DUGUM = 10_000
"""Madde ağacı koruması: üst düzey düğümler derinlik 1'dir. Aşılırsa `AdaptorHatasi("ayristirma", ...)`."""

AD_AZAMI_KARAKTER = 1000
TUR_AZAMI_KARAKTER = 100
NUMARA_AZAMI_KARAKTER = 64
KANUN_KODU = 1
"""Tür sayısal gelirse Kanun'a karşılık gelen kod (yalnız bu kod bilinir)."""

# --- istek alan adları (DOĞRULANMADI, Task 3 Step 7; `mevzuatId` ve `gerekceId` ölçüldü) -------------

ISTEK_SAYFA_BOYUTU = "pageSize"
ISTEK_SAYFA_NO = "pageNumber"
ISTEK_ARAMA_IFADESI = "phrase"
ISTEK_MEVZUAT_ADI = "mevzuatAdi"
ISTEK_MEVZUAT_NO = "mevzuatNo"
ISTEK_TUR_LISTESI = "mevzuatTurList"
ISTEK_MEVZUAT_ID = "mevzuatId"
ISTEK_BELGE_TURU = "documentType"
ISTEK_BELGE_KIMLIGI = "id"
ISTEK_GEREKCE_ID = "gerekceId"
BELGE_TURU_MADDE = "MADDE"
BELGE_TURU_MEVZUAT = "MEVZUAT"

# --- yanıt alan adları (DOĞRULANMADI, Task 3 Step 7; `mevzuatId`, `gerekceId`, `maddeNo` ölçüldü) ------

LISTE_ANAHTARI = "mevzuatList"
TOPLAM_ANAHTARI = "total"
# Aday anahtarlar yalnız varlık önekli adlardır; çıplak ve genel adlar (`no`, `adi`, `tur`, `tertip`, `baslik`) bilerek yoktur:
# başka bir alanın değeri sessizce numara/ad/tür sanılıp yanlış atıf (`tr://kanun/3`) üretmesin.
ID_ANAHTARLARI = ("mevzuatId",)
NO_ANAHTARLARI = ("mevzuatNo", "kanunNo")
AD_ANAHTARLARI = ("mevzuatAdi", "mevzuatAd")
TUR_ANAHTARLARI = ("mevzuatTur", "mevzuatTuru")
TERTIP_ANAHTARLARI = ("mevzuatTertip",)
RG_TARIHI_ANAHTARLARI = ("resmiGazeteTarihi", "rgTarihi")
RG_SAYISI_ANAHTARLARI = ("resmiGazeteSayisi", "rgSayisi")
GEREKCE_ANAHTARLARI = ("gerekceId",)
MADDE_ID_ANAHTARLARI = ("maddeId",)
MADDE_NO_ANAHTARLARI = ("maddeNo",)
MADDE_BASLIK_ANAHTARLARI = ("maddeBaslik",)
COCUK_ANAHTARLARI = ("children",)


# --- yanıt okuma yardımcıları ---------------------------------------------------------------------


def _dolu_adaylar(oge: dict[str, Any], anahtarlar: tuple[str, ...]) -> list[Any]:
    """Aday anahtarlardan değeri dolu olanların değerleri, anahtar sırasıyla (null ve boşluktan ibaret metin atlanır)."""
    return [deger for anahtar in anahtarlar if not bos_mu(deger := oge.get(anahtar))]


def _ilk(oge: dict[str, Any], anahtarlar: tuple[str, ...]) -> Any:
    """Aday anahtarlardan değeri dolu (null ve boşluktan ibaret metin değil) ilkini döner; hiçbiri yoksa `None`."""
    adaylar = _dolu_adaylar(oge, anahtarlar)
    return adaylar[0] if adaylar else None


def _tutarli(oge: dict[str, Any], anahtarlar: tuple[str, ...], okuyucu: Callable[[Any], Any]) -> Any:
    """Dolu adayların hepsi `okuyucu` ile aynı değere okunuyorsa o değer; hiçbiri yoksa, biri okunamıyorsa ya da değerler
    çelişiyorsa `None`. İki aday farklı şey söylüyorsa hangisinin doğru olduğu bilinemez: değer üretilmez."""
    okunan = [okuyucu(deger) for deger in _dolu_adaylar(oge, anahtarlar)]
    return okunan[0] if okunan and all(o == okunan[0] for o in okunan) else None


def _kimlik_oku(deger: Any) -> str | None:
    """Kaynağın verdiği kimlik (`mevzuatId`, `maddeId`, `gerekceId`): pozitif tamsayı ya da güvenli belirteç metni."""
    if tam_sayi_mi(deger):
        metin = str(deger) if deger > 0 else ""
    elif isinstance(deger, str):
        metin = deger
    else:
        return None
    return metin if BELGE_KIMLIGI_KALIBI.fullmatch(metin) else None


def _numara_oku(deger: Any) -> str | None:
    """Mevzuat numarası, tertip, RG sayısı, madde numarası: pozitif tamsayı ya da kısa metin (denetim karakterleri temizlenir)."""
    if tam_sayi_mi(deger):
        return str(deger) if deger > 0 else None
    if isinstance(deger, str):
        metin = temiz_metin(deger)
        return metin if metin and len(metin) <= NUMARA_AZAMI_KARAKTER else None
    return None


def _ad_oku(deger: Any) -> str | None:
    """Mevzuat adı ya da madde başlığı: temizlenmiş metin (en çok `AD_AZAMI_KARAKTER`); boşsa ya da metin değilse `None`."""
    if not isinstance(deger, str):
        return None
    metin = temiz_metin(deger, AD_AZAMI_KARAKTER)
    return metin or None


def turkce_kucuk(metin: str) -> str:
    """NFC'ye normalleştirir ve Türkçe küçük harfe katlar (`İ` → `i`, `I` → `ı`); tür adı karşılaştırması içindir."""
    metin = unicodedata.normalize("NFC", metin).replace("İ", "i").replace("I", "ı")
    return metin.casefold()


def _tur_oku(deger: Any) -> tuple[str, bool] | None:
    """Mevzuat türü → `(tür metni, Kanun mu)`; okunamıyorsa `None`.

    Metin ise kendisi: Kanun, Türkçe küçük harfe katlanınca `kanun` ya da tür kodu `"1"` ise. Tamsayı (bool değil) ise kodun
    metni: Kanun, kod 1 ise. Başka her şey (boş, liste, nesne, float, bool) okunamaz: `None`.
    """
    if isinstance(deger, str):
        metin = temiz_metin(deger, TUR_AZAMI_KARAKTER)
        if not metin:
            return None
        return metin, turkce_kucuk(metin) == "kanun" or metin == str(KANUN_KODU)
    if tam_sayi_mi(deger):
        return str(deger), deger == KANUN_KODU
    return None


def _istege_bagli(oge: dict[str, Any], anahtarlar: tuple[str, ...], okuyucu: Callable[[Any], Any], uyarilar: list[str]) -> Any:
    """İsteğe bağlı alan (tertip, RG tarihi/sayısı, gerekçe kimliği, madde numarası/başlığı): yoksa/boşsa `None`, uyarı yok.

    Dolu aday varsa `_tutarli` ile okunur: hepsi `okuyucu` ile AYNI değere okunuyorsa o değer; biri okunamıyorsa ya da adaylar
    çelişiyorsa (`rgTarihi` ile `resmiGazeteTarihi` farklı günler söylüyorsa hangisinin doğru olduğu bilinemez) `None` ve
    `ayristirma_kaymasi_olasi`. Zorunlu alanlarla (numara, ad, tür) aynı tutarlılık kuralıdır; "ilk dolu aday kazanır" yoktur."""
    if not _dolu_adaylar(oge, anahtarlar):
        return None
    deger = _tutarli(oge, anahtarlar, okuyucu)
    if deger is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
    return deger


def _rg_tarihi_oku(ham: Any) -> Any:
    try:
        return gun_oku(ham)
    except (ValueError, OverflowError):  # OverflowError: 9999 yılı gibi uç değerlerde saat dilimi çevirisi
        return None


# --- mevzuat künyesi ------------------------------------------------------------------------------


def _mevzuat_kunyesi(oge: Any, uyarilar: list[str]) -> MevzuatKunye | None:
    """Tek arama satırından `MevzuatKunye`; kurulamıyorsa `None` (öğe atlanır) ve `uyarilar`a gerekçe yazılır."""
    if not isinstance(oge, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    mevzuat_id = _kimlik_oku(_ilk(oge, ID_ANAHTARLARI))
    mevzuat_no = _tutarli(oge, NO_ANAHTARLARI, _numara_oku)
    ad = _tutarli(oge, AD_ANAHTARLARI, _ad_oku)
    if mevzuat_id is None or mevzuat_no is None or ad is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # kimlik, numara ya da ad okunamadı: kaynak biçimi kaymış olabilir
        return None

    tur = _tutarli(oge, TUR_ANAHTARLARI, _tur_oku)
    if tur is None:  # tür yok/okunamadı/adaylar çelişiyor: öğe kalır, Kanun sayılmaz
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        tur_metni, kanun_mu = "", False
    else:
        tur_metni, kanun_mu = tur

    tr_uri = None
    if kanun_mu or mulga_turu_mu(tur_metni):  # mülga mevzuat (F5): `tr://mulga/<no>`
        normal_no = kanun_no_normallestir(mevzuat_no)
        if normal_no is None:  # rakam dizisi değil ya da yalnız sıfır: adres üretilmez, öğe kalır
            ekle(uyarilar, "tr_uri_uretilemedi")
        else:
            mevzuat_no, tr_uri = normal_no, (kanun_uri if kanun_mu else mulga_uri)(normal_no)  # künye ve adres aynı (normalleşmiş) numarayı taşır

    gerekce_id = _istege_bagli(oge, GEREKCE_ANAHTARLARI, _kimlik_oku, uyarilar)
    tertip = _istege_bagli(oge, TERTIP_ANAHTARLARI, _numara_oku, uyarilar)
    # Kanun serisi koruması (Görev 12b ek 1; TS eşi `bedesten-mevzuat.ts`): tertip 4/5 değilse (3 = 1960 öncesi, bilinmiyor, başka) adres üretilmez. Künye kalır, uyarı yazılmaz.
    # Mülga adres seriye bağlı değildir: mülga kayıtlarda yinelenen numara yok (ölçüldü) ve 818'in tertibi 3'tür.
    if kanun_mu and not guncel_kanun_tertibi_mi(tertip):
        tr_uri = None
    # 12b inceleme I-1: tertip BİLİNMİYORSA (alan yok/boş/okunamayan/tanınmayan) bu görünür olmalı; eski seri (1–3) sessizdir. Yalnız Kanun türü.
    if kanun_mu and kanun_tertibi_bilinmiyor_mu(tertip):
        ekle(uyarilar, TERTIP_BILINMIYOR_UYARISI)
    return MevzuatKunye(
        tip="mevzuat",
        kaynak=KAYNAK,
        kimlik=f"{KIMLIK_ONEKI}:{mevzuat_id}",
        mevzuat_no=mevzuat_no,
        ad=ad,
        tur=tur_metni,
        tertip=tertip,
        rg_tarihi=_istege_bagli(oge, RG_TARIHI_ANAHTARLARI, _rg_tarihi_oku, uyarilar),
        rg_sayisi=_istege_bagli(oge, RG_SAYISI_ANAHTARLARI, _numara_oku, uyarilar),
        gerekce_id=gerekce_id,
        resmi_link=MEVZUAT_RESMI_LINK_SABLONU.format(mevzuat_id=mevzuat_id),
        tr_uri=tr_uri,
    )


# --- işlemler -------------------------------------------------------------------------------------


def _mevzuat_no_denetle(mevzuat_no: Any) -> None:
    if mevzuat_no is not None and not (isinstance(mevzuat_no, str) and MEVZUAT_NO_KALIBI.fullmatch(mevzuat_no)):
        raise AdaptorHatasi("ayristirma", "gecersiz_mevzuat_no")


async def mevzuat_ara(
    istemci: KaynakIstemcisi,
    *,
    phrase: str | None = None,
    ad: str | None = None,
    mevzuat_no: str | None = None,
    turler: list[str] | None = None,
    sayfa: int = 1,
    boyut: int = AZAMI_BOYUT,
) -> AramaSonucu:
    """Mevzuat arar (`searchDocuments`). Hiçbir süzgeç verilmezse hepsini listeler; sayfalamayı sunucu yapar.

    Girdi: `phrase` (ad ve belge metni) ve `ad` (yalnız mevzuat adı) metin ya da `None` (boşluktan ibaret metin yok
    sayılır, gönderilmez); `mevzuat_no` `None` ya da rakam dizisi metni; `turler` `None` ya da boş olmayan metin listesi
    (kaynağın `mevzuatTurList` değerleri); `sayfa` ve `boyut` ≥ 1 tamsayı (bool/float/metin geçersiz). Boş alanlar gövdeye
    yazılmaz. `boyut > AZAMI_BOYUT` (20) kırpılır ve `boyut_kirpildi` uyarısı eklenir. `toplam` kaynağın toplamıdır
    (atlanan öğeler onu değiştirmez).

    Uyarılar: `boyut_kirpildi`; `ayristirma_kaymasi_olasi` (kimliği/numarası/adı okunamayan öğe atlandı, okunamayan tarih,
    tür ya da gerekçe kimliği); `tr_uri_uretilemedi` (tür Kanun ama numara rakam dizisi değil: öğe kalır, `tr_uri=None`).

    Raises:
        AdaptorHatasi: `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_phrase`, `gecersiz_ad`, `gecersiz_mevzuat_no`,
            `gecersiz_tur`, `gecersiz_sayfalama`; FMTE/FMTY hatası, ör. kaynak 21 kaydı reddederse; `data` yok),
            `ayristirma_kaymasi` (`mevzuatList`/`total` beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
    """
    metni_denetle(phrase, "gecersiz_phrase")
    metni_denetle(ad, "gecersiz_ad")
    _mevzuat_no_denetle(mevzuat_no)
    if turler is not None:
        turler = turleri_denetle(turler)
    sayfalama_denetle(sayfa, boyut)
    uyarilar: list[str] = []
    if boyut > AZAMI_BOYUT:
        boyut = AZAMI_BOYUT
        ekle(uyarilar, "boyut_kirpildi")

    veri: dict[str, Any] = {ISTEK_SAYFA_BOYUTU: boyut, ISTEK_SAYFA_NO: sayfa}
    if (aranan := metin_ya_da_none(phrase)) is not None:
        veri[ISTEK_ARAMA_IFADESI] = aranan
    if (aranacak_ad := metin_ya_da_none(ad)) is not None:
        veri[ISTEK_MEVZUAT_ADI] = aranacak_ad
    if mevzuat_no is not None:
        veri[ISTEK_MEVZUAT_NO] = mevzuat_no
    if turler is not None:
        veri[ISTEK_TUR_LISTESI] = turler
    govde = {"data": veri, "applicationName": UYGULAMA_ADI, "paging": True}

    yanit = await istemci.istek("POST", MEVZUAT_ARAMA_URL, json=govde, beklenen="json", islem="mevzuat_ara")
    sonuc = veriyi_ayikla(yanit.json)

    liste, toplam = sonuc.get(LISTE_ANAHTARI), sonuc.get(TOPLAM_ANAHTARI)
    if liste is None and toplam == 0:  # sıfır sonuçta liste hiç gelmeyebilir
        liste = []
    if not isinstance(liste, list) or not tam_sayi_mi(toplam) or toplam < 0:
        raise AdaptorHatasi("ayristirma_kaymasi", f"{LISTE_ANAHTARI}_ya_da_{TOPLAM_ANAHTARI}")

    ogeler = [kunye for oge in liste if (kunye := _mevzuat_kunyesi(oge, uyarilar)) is not None]
    return AramaSonucu(ogeler=ogeler, toplam=toplam, uyarilar=uyarilar)


def _agac_dugumleri(ham_liste: list[Any], derinlik: int, sayac: list[int], uyarilar: list[str]) -> list[MaddeDugumu]:
    """Aynı düzeydeki düğümleri okur. `sayac[0]` ziyaret edilen düğüm sayısıdır (atlananlar dahil)."""
    dugumler: list[MaddeDugumu] = []
    for ham in ham_liste:
        sayac[0] += 1
        if sayac[0] > AGAC_AZAMI_DUGUM:
            raise AdaptorHatasi("ayristirma", "madde_agaci_cok_buyuk")
        if derinlik > AGAC_AZAMI_DERINLIK:
            raise AdaptorHatasi("ayristirma", "madde_agaci_cok_derin")
        if (dugum := _agac_dugumu(ham, derinlik, sayac, uyarilar)) is not None:
            dugumler.append(dugum)
    return dugumler


def _agac_dugumu(ham: Any, derinlik: int, sayac: list[int], uyarilar: list[str]) -> MaddeDugumu | None:
    """Tek düğüm; kimliği okunamıyorsa düğüm alt ağacıyla birlikte atlanır (`None`) ve uyarı yazılır."""
    if not isinstance(ham, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    madde_id = _kimlik_oku(_ilk(ham, MADDE_ID_ANAHTARLARI))
    if madde_id is None:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # `madde_getir`e verilemeyecek kimlik: alt ağaç da atlanır
        return None
    madde_no = _istege_bagli(ham, MADDE_NO_ANAHTARLARI, _numara_oku, uyarilar)  # bölüm düğümünde null → None
    baslik = _istege_bagli(ham, MADDE_BASLIK_ANAHTARLARI, _ad_oku, uyarilar) or ""

    ham_cocuklar = _ilk(ham, COCUK_ANAHTARLARI)
    if ham_cocuklar is None:
        cocuklar: list[MaddeDugumu] = []
    elif isinstance(ham_cocuklar, list):
        cocuklar = _agac_dugumleri(ham_cocuklar, derinlik + 1, sayac, uyarilar)
    else:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        cocuklar = []
    return MaddeDugumu(tip="madde_dugumu", madde_id=madde_id, madde_no=madde_no, baslik=baslik, cocuklar=cocuklar)


async def madde_agaci(istemci: KaynakIstemcisi, *, mevzuat_id: str) -> AramaSonucu:
    """Bir mevzuatın madde ağacını getirir (`mevzuatMaddeTree`): özyinelemeli `MaddeDugumu` listesi.

    `mevzuat_id` bir `mevzuat_ara` sonucundaki `mevzuatId`'dir. Bölüm düğümlerinde `madde_no` `None`'dır. `toplam` üst düzey
    düğüm sayısıdır. `data` nesnesinin `children` listesi ya da doğrudan bir liste olabilir (DOĞRULANMADI). Kimliği
    okunamayan düğüm alt ağacıyla atlanır ve `ayristirma_kaymasi_olasi` yazılır. Koruma: derinlik en çok
    `AGAC_AZAMI_DERINLIK` (50), ziyaret edilen düğüm en çok `AGAC_AZAMI_DUGUM` (10 000).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `ayristirma` (FMTE/FMTY, `data_yok`,
            `madde_agaci_cok_derin`, `madde_agaci_cok_buyuk`); `ayristirma_kaymasi` (düğüm listesi yok);
            `KaynakIstemcisi` hataları.
    """
    kimlik_denetle(mevzuat_id)
    govde = {"data": {ISTEK_MEVZUAT_ID: mevzuat_id}, "applicationName": UYGULAMA_ADI}
    yanit = await istemci.istek("POST", MADDE_AGACI_URL, json=govde, beklenen="json", islem="madde_agaci")
    veri = veriyi_ayikla(yanit.json, liste_olabilir=True)

    ham_dugumler = veri if isinstance(veri, list) else _ilk(veri, COCUK_ANAHTARLARI)
    if not isinstance(ham_dugumler, list):
        raise AdaptorHatasi("ayristirma_kaymasi", "madde_agaci")
    uyarilar: list[str] = []
    dugumler = _agac_dugumleri(ham_dugumler, 1, [0], uyarilar)
    return AramaSonucu(ogeler=dugumler, toplam=len(dugumler), uyarilar=uyarilar)


async def madde_getir(istemci: KaynakIstemcisi, *, madde_id: str) -> Belge:
    """Bir maddenin metnini getirir (`getDocumentContent`, `documentType: MADDE`). `madde_id` `madde_agaci`ndan gelir.

    `Belge.kunye` None'dır (künyeyi kapı doldurur). Ölçüldü: kaynak şimdilik 404 `cm-service` döner → `http_404`/`belge_servisi`
    (yedek yol Task 15).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `http_404`/`belge_servisi`; `ayristirma` (FMTE/FMTY,
            `icerik_yok`, `base64_bozuk`, `desteklenmeyen_mime`, `bos_metin`); `pdf_donusturulemedi`; `KaynakIstemcisi` hataları.
    """
    kimlik_denetle(madde_id)
    govde = {"data": {ISTEK_BELGE_TURU: BELGE_TURU_MADDE, ISTEK_BELGE_KIMLIGI: madde_id}, "applicationName": UYGULAMA_ADI}
    return await belge_istegi(istemci, MEVZUAT_BELGE_URL, govde, "madde_getir")


async def mevzuat_metni(istemci: KaynakIstemcisi, *, mevzuat_id: str) -> Belge:
    """Bir mevzuatın bütün metnini getirir (`getDocumentContent`, `documentType: MEVZUAT`). `mevzuat_id` `mevzuat_ara`dan gelir.

    Hata sözleşmesi `madde_getir` ile aynıdır.
    """
    kimlik_denetle(mevzuat_id)
    govde = {"data": {ISTEK_BELGE_TURU: BELGE_TURU_MEVZUAT, ISTEK_BELGE_KIMLIGI: mevzuat_id}, "applicationName": UYGULAMA_ADI}
    return await belge_istegi(istemci, MEVZUAT_BELGE_URL, govde, "mevzuat_metni")


async def gerekce_getir(istemci: KaynakIstemcisi, *, gerekce_id: str) -> Belge:
    """Bir kanunun gerekçesini getirir (`getGerekceContent`). `gerekce_id` `MevzuatKunye.gerekce_id`'dir (çoğu kayıtta `null`).

    Boş (`None`, `""` ya da boşluk) `gerekce_id`: kaynağa gidilmez, `AdaptorHatasi("ayristirma", "gerekce_yok")`. Öteki
    hata sözleşmesi `madde_getir` ile aynıdır (404 `cm-service` → `http_404`/`belge_servisi`).

    Raises:
        AdaptorHatasi: `ayristirma`/`gerekce_yok` ve `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `madde_getir` hataları.
    """
    if bos_mu(gerekce_id):
        raise AdaptorHatasi("ayristirma", "gerekce_yok")
    kimlik_denetle(gerekce_id)
    govde = {"data": {ISTEK_GEREKCE_ID: gerekce_id}, "applicationName": UYGULAMA_ADI}
    return await belge_istegi(istemci, GEREKCE_URL, govde, "gerekce_getir")
