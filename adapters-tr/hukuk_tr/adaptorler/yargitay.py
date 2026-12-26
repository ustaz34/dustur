"""Yargıtay Karar Arama REST adaptörü (Task 7): Yargıtay kararlarının birincil tam metin kaynağı.

Uçlar (`sources/yargitay.yaml`, kova `yargitay`: 1 istek / sn; hepsi `GET`, host `karararama-services.yargitay.gov.tr`):

- `ara`: `/api/kararlar` → `AramaSonucu` (`Kunye` listesi).
- `getir`: `/api/kararlar/karar/{uuid}` → `Belge` (künyesiz: kapı önbellekten doldurur, Task 14).
- `sozluk`: `/api/mahkeme-turleri/all` ve `/api/daireler/all` → `{başlık: uuid}`; 24 saat önbellekli.
- `kanarya`: manifestteki kanarya gövdesiyle `ara`.
- `ilk_derece_kunyesi`: karar metninin başındaki "İLK DERECE MAHKEMESİ" satırı (saf yardımcı; `getir` çağırmaz).

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, devre kesici, User-Agent, host izin listesi ve
yönlendirme `KaynakIstemcisi`'ndedir. Modül kendisi `Adaptor` yapısına uyar (`kimlik`, `islemler`, `kanarya`) ve
import anında `kayit.kaydet` ile kaydolur. Kaynaktan bağımsız yardımcılar `_ortak.py`'dedir (Bedesten ile ortak).

Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, Yargıtay bölümü):

- Arama parametreleri: `searchText`, `page` (0 tabanlı), `size` (≤ 100), `sortOrder=tarih_desc`, tekrarlı `mahkemeTuruIds`
  ve `daireIds` (her biri ≤ 50 anahtar), `kararTarihiMin`/`kararTarihiMax` (`YYYY-AA-GG`). Yanıt: `content[]`
  (`id, daireAdi, dosyaYil, dosyaSira, kararYil, kararSira, kararTarihi, mahkemeAdi, mahkemeTuru ...`), `totalElements`.
- Sonuç tavanı 1000'dir (`page=25&size=50` → 400): `(sayfa+1)*boyut > 1000` istenirse kaynağa HİÇ istek atılmaz
  (ad çözümleme dahil); boş sonuç, `toplam=1000` ve `sonuc_tavani_kesildi` döner. Aşama 1'de dilimleme yoktur
  (spec §5.7 md. 8): pencerenin 1000'e sığan kısmı bile sunulmaz. Kaynak `totalElements > 1000` bildirirse de aynı uyarı
  eklenir (`toplam` kaynağın sayısıdır).
- Tek taraflı tarih süzgeci güvenilmezdir (yalnız `kararTarihiMin` 0 sonuç verdi; gerçek boş mu yok sayma mı ayırt
  edilemedi, yeniden ölçülecek): iki alan her zaman birlikte gönderilir. Eksik başlangıç `ALT_SINIR_TARIHI`, eksik bitiş
  bugündür (İstanbul). Düz `YYYY-AA-GG`; saat dilimi hesabı yoktur.
- Mahkeme türü ve daire süzgeçleri kaynakta uuid ile çalışır; adlar `sozluk` ile uuid'ye çevrilir. Karşılaştırma
  `truri.slug` iledir: önce başlığın tam (önekli) slug'ı. Etkin "9. Hukuk Dairesi" adıyla, kapalı olan "(Kapatılan) 9. Hukuk
  Dairesi" önekli adıyla seçilir. Yalnız ad önek taşımıyorsa ve tam eşleşme yoksa sözlükteki "(Kapatılan)" öneki atılarak
  bakılır (yalnız kapalısı varsa öneksiz ad ona düşer). Önekli ad hiçbir zaman etkine düşmez: tam başlığı yoksa
  `ayristirma`/`bilinmeyen_ad` olur. Kazanan basamakta birden çok uuid varsa `ayristirma`/`belirsiz_ad` olur (sessizce seçilmez).
- Karar metni `kvtcontent` alanında HTML'dir; `html_metne` uygulanır, ham bayt (UTF-8) `ham_sha256`/`ham_b64` olur.

DOĞRULANMADI (Task 3 Step 7 canlı ölçümü):

- `sozluk` yanıt biçimi (`SOZLUK_*` sabitleri): nesne listesi, `id` ve `title` varsayılır; `ad`/`adi` yedektir.
- Esas/karar yıl-sıra parametre adları ölçülmedi: `esas_yil`/`esas_sira`/`karar_yil`/`karar_sira` kaynağa gönderilmez;
  `searchText = "<esas_yil>/<esas_sira>"` yazılır (metin de verilmişse `searchText` metindir) ve sonuç künye
  numaralarıyla İSTEMCİ TARAFINDA süzülür (`istemci_tarafi_suzme` uyarısı).
- `resmi_link_kalibi` biçimi: `{id}` yer tutucusu varsayılır; manifestte kalıp yoksa `VARSAYILAN_RESMI_LINK` kullanılır.

Günlük: adaptör hiçbir şey yazmaz (sorgu metni ve kişi adı dahil); istek günlüğünü `KaynakIstemcisi` tutar.
"""

import re
import sys
import time
import unicodedata
from datetime import date
from typing import Any, Literal
from urllib.parse import urlencode

from hukuk_tr import kayit
from hukuk_tr.adaptorler._ortak import (
    belge_kur,
    ekle,
    gun_oku,
    kimlik_denetle,
    metin_listesi_denetle,
    metin_ya_da_none,
    metni_denetle,
    numaralari_denetle,
    pozitif_sayi,
    sayfalama_denetle,
    tam_sayi_mi,
    tarih_coz,
    temiz_metin,
)
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.kodlama import html_metne, html_metne_asenkron
from hukuk_tr.saat import bugun
from hukuk_tr.truri import karar_uri, slug
from hukuk_tr.zarf import AdaptorHatasi, AltMahkeme, AramaSonucu, Belge, Kunye

KAYNAK = "yargitay"
kimlik = KAYNAK  # `Adaptor` yapısı

TABAN_URL = "https://karararama-services.yargitay.gov.tr"
ARAMA_URL = f"{TABAN_URL}/api/kararlar"
KARAR_URL_SABLONU = f"{TABAN_URL}/api/kararlar/karar/{{uuid}}"
SOZLUK_URLLERI = {
    "mahkeme-turleri": f"{TABAN_URL}/api/mahkeme-turleri/all",
    "daireler": f"{TABAN_URL}/api/daireler/all",
}
SozlukAdi = Literal["mahkeme-turleri", "daireler"]

VARSAYILAN_RESMI_LINK = "https://karararama.yargitay.gov.tr/"
"""Manifestte `resmi_link_kalibi` yoksa her künyenin `resmi_link`'i. Kalıp varsa `RESMI_LINK_YER_TUTUCU` karar `id`'siyle değişir."""
RESMI_LINK_YER_TUTUCU = "{id}"

ALT_SINIR_TARIHI = "1900-01-01"
"""Yalnız `tarih_max` verilince `kararTarihiMin` olarak gönderilen alt sınır (`YYYY-AA-GG`; saat dilimi hesabı yok).
DOĞRULANMADI: kaynağın bu alt sınırı kabul ettiği henüz ölçülmedi (Task 3 canlı ölçümü)."""

AZAMI_BOYUT = 100
"""`size` üst sınırı (ölçüldü)."""
SONUC_TAVANI = 1000
"""Kaynağın sunduğu sonuç penceresi: `(sayfa+1)*boyut` bunu aşamaz (`page=25&size=50` → 400)."""
AZAMI_AD_SAYISI = 50
"""`mahkemeTuruIds` ve `daireIds` anahtarlarının her biri için üst sınır (ölçüldü)."""
METIN_EN_AZ_KARAKTER = 3
METIN_EN_COK_KARAKTER = 250
METIN_EN_COK_KELIME = 30
SIRALAMA = "tarih_desc"

KIMLIK_KALIBI = re.compile(r"[A-Za-z0-9-]{1,64}")
"""Karar `id`'si (uuid) ve sözlük uuid'leri için güvenli belirteç kalıbı."""
AD_AZAMI_KARAKTER = 200

SOZLUK_OMRU_SN = 24 * 60 * 60
"""Sözlük önbelleği ömrü (monoton saniye)."""

SOZLUK_KIMLIK_ALANI = "id"
SOZLUK_BASLIK_ALANLARI = ("title", "ad", "adi")
SOZLUK_LISTE_ANAHTARI = "content"
"""DOĞRULANMADI (Task 3 Step 7): sözlük yanıtının biçimi ölçülmedi. Beklenen: nesne listesi (`id`, `title`); yanıt bir
nesne ise liste yalnız `SOZLUK_LISTE_ANAHTARI` altında aranır. Başlık için `title` yoksa sırayla `ad`, `adi` denenir;
başka alan adı denenmez."""

_KAPATILAN_ONEKI = re.compile(r"\(\s*kapat[ıiIİ]lan\s*\)\s*", re.IGNORECASE)
_NUMARA_CIFTI = re.compile(r"([0-9]+)/([0-9]+)")
_DORT_HANELI_YIL = re.compile(r"[0-9]{4}")
_ILK_DERECE_SATIRI = re.compile(
    r"İLK DERECE MAHKEMESİ\s*:\s*((?:(?!SAYISI).){1,200}?)\s+SAYISI\s*:\s*([0-9]{4}/[0-9]+)\s*E\.,\s*([0-9]{4}/[0-9]+)\s*K\."
)
"""Ölçülen satır (`\\d` yerine ASCII rakam). Ad en çok 200 karakterdir ve "SAYISI" içermez: sonraki bir "SAYISI" satırına taşıp
yanlış bir ad yutmaz."""

_SOZLUK_ONBELLEGI: dict[str, tuple[float, tuple[tuple[str, str], ...]]] = {}


# --- saat ----------------------------------------------------------------------------------------


def monoton() -> float:
    """Monoton saat (sn): sözlük önbelleğinin ömrünü ölçer. Testler bunu değiştirerek zamanı ilerletir."""
    return time.monotonic()


# --- adlar ---------------------------------------------------------------------------------------


def _temiz_ad(deger: Any) -> str | None:
    """Kaynağın mahkeme/daire adı: NFC, denetim karakterleri ve boşluklar temiz, en çok `AD_AZAMI_KARAKTER`; boşsa `None`."""
    if not isinstance(deger, str):
        return None
    return temiz_metin(unicodedata.normalize("NFC", deger), AD_AZAMI_KARAKTER) or None


def kapatilan_temizle(ad: str) -> str:
    """Başındaki "(Kapatılan)" önekini (büyük/küçük harf ve boşluk duyarsız) atar: `"(Kapatılan) 9. Hukuk Dairesi"` → `"9. Hukuk Dairesi"`."""
    ad = ad.strip()
    eslesme = _KAPATILAN_ONEKI.match(ad)
    return ad[eslesme.end() :].strip() if eslesme else ad


def _ad_basamaklari(ad: str) -> tuple[str, str, bool]:
    """`(tam, onekisiz, onekli)`: `tam` "(Kapatılan)" önekini korur (`kapatilan-9-hukuk-dairesi`), `onekisiz` atar; `onekli`
    adın kendisi önek taşıyor mu.

    Öneki olmayan adda `tam == onekisiz`. Öneksiz slug boşsa (ad yalnız önek ya da noktalama) adın eşleşebileceği bir adı yoktur.
    """
    ad = unicodedata.normalize("NFC", ad).strip()
    onekisiz = slug(kapatilan_temizle(ad))
    if _KAPATILAN_ONEKI.match(ad):
        return "-".join(parca for parca in ("kapatilan", onekisiz) if parca), onekisiz, True
    return onekisiz, onekisiz, False


# --- sözlük --------------------------------------------------------------------------------------


def sozluk_onbellegini_temizle() -> None:
    """Süreç genelindeki sözlük önbelleğini boşaltır (testler için; üretimde 24 saat dolunca kendiliğinden yenilenir)."""
    _SOZLUK_ONBELLEGI.clear()


def _sozluk_basligi(oge: dict[str, Any]) -> str | None:
    """`SOZLUK_BASLIK_ALANLARI` sırasıyla ilk dolu başlık (`title`, yoksa `ad`, yoksa `adi`); yoksa `None`."""
    for alan in SOZLUK_BASLIK_ALANLARI:
        if (baslik := _temiz_ad(oge.get(alan))) is not None:
            return baslik
    return None


def _sozluk_ayikla(govde: Any) -> tuple[tuple[str, str], ...]:
    """Sözlük yanıtını `((başlık, uuid), ...)` yapar (`SOZLUK_*` sabitleri; DOĞRULANMADI).

    Biçimi bozuk öğeler (nesne değil, güvenli uuid ya da başlık yok) atlanır: ad aramada `bilinmeyen_ad` olurlar, yanlış
    bir uuid'ye eşlenmezler. Hiç geçerli öğe yoksa `ayristirma_kaymasi`.
    """
    liste = govde.get(SOZLUK_LISTE_ANAHTARI) if isinstance(govde, dict) else govde
    if not isinstance(liste, list):
        raise AdaptorHatasi("ayristirma_kaymasi", "sozluk_bicimi")
    girdiler: list[tuple[str, str]] = []
    for oge in liste:
        if not isinstance(oge, dict):
            continue
        uuid, baslik = oge.get(SOZLUK_KIMLIK_ALANI), _sozluk_basligi(oge)
        if isinstance(uuid, str) and KIMLIK_KALIBI.fullmatch(uuid) and baslik is not None and (baslik, uuid) not in girdiler:
            girdiler.append((baslik, uuid))
    if not girdiler:
        raise AdaptorHatasi("ayristirma_kaymasi", "sozluk_bicimi")
    return tuple(girdiler)


async def _sozluk_girdileri(istemci: KaynakIstemcisi, ad: str) -> tuple[tuple[str, str], ...]:
    """`ad` sözlüğünün `((başlık, uuid), ...)` girdileri: süreç genelinde 24 saat önbellekli (`istemci`den bağımsız).

    Önbellek ıskalarsa bir istek atılır (kova hızına tabidir); hata önbelleğe yazılmaz.
    """
    kayitli = _SOZLUK_ONBELLEGI.get(ad)
    if kayitli is not None and monoton() - kayitli[0] < SOZLUK_OMRU_SN:
        return kayitli[1]
    yanit = await istemci.istek("GET", SOZLUK_URLLERI[ad], beklenen="json", islem="sozluk")
    girdiler = _sozluk_ayikla(yanit.json)
    _SOZLUK_ONBELLEGI[ad] = (monoton(), girdiler)
    return girdiler


async def _adlari_coz(istemci: KaynakIstemcisi, sozluk_adi: str, adlar: list[str]) -> list[str]:
    """Adları sözlükteki uuid'lere çevirir (girdi sırası korunur, yinelenen uuid bir kez yazılır).

    Karşılaştırma `truri.slug` iledir (büyük/küçük harf ve boşluk duyarsız):

    1. Başlığın tam slug'ı: önek de sayılır. `"9. Hukuk Dairesi"` etkin olanı, `"(Kapatılan) 9. Hukuk Dairesi"` kapalı olanı bulur.
    2. Yalnız ad önek TAŞIMIYORSA ve tam eşleşme yoksa: sözlükteki "(Kapatılan)" öneki atılarak bakılır; yalnız kapalısı olan
       ada öneksiz yazılış o başlığa düşer. Önekli ad ikinci basamağa inmez: kapalı bir başlık ister ve yalnız etkini
       varsa etkine sessizce düşmez.

    Kazanan basamakta birden çok uuid varsa seçim yapılmaz.

    Raises:
        AdaptorHatasi: `ayristirma`/`bilinmeyen_ad` (eşleşme yok; önekli adın tam başlığı yok) ya da
            `ayristirma`/`belirsiz_ad` (kazanan basamakta birden çok uuid var).
    """
    tam_harita: dict[str, set[str]] = {}
    onekisiz_harita: dict[str, set[str]] = {}
    for baslik, uuid in await _sozluk_girdileri(istemci, sozluk_adi):
        tam, onekisiz, _ = _ad_basamaklari(baslik)
        tam_harita.setdefault(tam, set()).add(uuid)
        onekisiz_harita.setdefault(onekisiz, set()).add(uuid)
    idler: list[str] = []
    for ad in adlar:
        tam, onekisiz, onekli = _ad_basamaklari(ad)
        esler = tam_harita.get(tam) if onekisiz else None
        if not esler and onekisiz and not onekli:  # önekli ad yalnız tam başlığa eşleşir
            esler = onekisiz_harita.get(onekisiz)
        if not esler:
            raise AdaptorHatasi("ayristirma", "bilinmeyen_ad")
        if len(esler) > 1:
            raise AdaptorHatasi("ayristirma", "belirsiz_ad")
        (uuid,) = esler
        if uuid not in idler:
            idler.append(uuid)
    return idler


async def sozluk(istemci: KaynakIstemcisi, *, ad: SozlukAdi) -> dict[str, str]:
    """Sözlüğü `{başlık: uuid}` olarak döner: `"mahkeme-turleri"` (`/api/mahkeme-turleri/all`) ya da `"daireler"` (`/api/daireler/all`).

    Süreç genelinde 24 saat önbellekli (`sozluk_onbellegini_temizle`); her ıskalama kova hızına tabi bir istektir. Dönen
    sözlük çağırana aittir (önbellek ondan etkilenmez). Başlıklar kaynağın yazdığı gibidir ("(Kapatılan)" öneki dahil).
    Servis bunu `{"sonuc": {"sozluk": {...}}}` olarak sarar (Task 10).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_sozluk_adi` (istek atılmaz); `ayristirma`/`belirsiz_ad` (aynı başlık farklı
            uuid'lere gidiyor: sözlük bir başlık→uuid eşlemesi olarak kurulamaz); `ayristirma_kaymasi`/`sozluk_bicimi`;
            `KaynakIstemcisi` hataları.
    """
    if not (isinstance(ad, str) and ad in SOZLUK_URLLERI):
        raise AdaptorHatasi("ayristirma", "gecersiz_sozluk_adi")
    sonuc: dict[str, str] = {}
    for baslik, uuid in await _sozluk_girdileri(istemci, ad):
        if sonuc.setdefault(baslik, uuid) != uuid:
            raise AdaptorHatasi("ayristirma", "belirsiz_ad")
    return sonuc


# --- künye ---------------------------------------------------------------------------------------


def _resmi_link_kalibi(istemci: KaynakIstemcisi) -> str | None:
    """Manifestteki `resmi_link_kalibi` (yalnız `https://` ile başlıyor ve `{id}` içeriyorsa); yoksa `None`."""
    kalip = istemci.manifest.resmi_link_kalibi
    if isinstance(kalip, str) and kalip.startswith("https://") and RESMI_LINK_YER_TUTUCU in kalip:
        return kalip
    return None


def _kunye(oge: Any, uyarilar: list[str], resmi_link_kalibi: str | None) -> Kunye | None:
    """Tek arama satırından `Kunye`; kurulamıyorsa `None` (öğe atlanır) ve `uyarilar`a gerekçe yazılır. Yalnız ölçülmüş alanlar okunur."""
    if not isinstance(oge, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    karar_id = oge.get("id")
    if not (isinstance(karar_id, str) and KIMLIK_KALIBI.fullmatch(karar_id)):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # kimlik güvenli bir belirteç değil: kaynak biçimi kaymış olabilir
        return None
    esas_yil, esas_sira = pozitif_sayi(oge.get("dosyaYil")), pozitif_sayi(oge.get("dosyaSira"))
    if esas_yil is None or esas_sira is None:
        ekle(uyarilar, "eksik_esas_no")
        return None
    esas_no = f"{esas_yil}/{esas_sira}"
    karar_yil, karar_sira = pozitif_sayi(oge.get("kararYil")), pozitif_sayi(oge.get("kararSira"))
    karar_no = f"{karar_yil}/{karar_sira}" if karar_yil is not None and karar_sira is not None else None
    if not _DORT_HANELI_YIL.fullmatch(str(esas_yil)) or (karar_yil is not None and not _DORT_HANELI_YIL.fullmatch(str(karar_yil))):
        ekle(uyarilar, "esas_no_bicimi")  # öğe kalır; karar_uri 4 haneli olmayan yılla adres üretmez
    try:
        karar_tarihi = gun_oku(oge.get("kararTarihi"))
    except (ValueError, OverflowError):
        karar_tarihi = None
        ekle(uyarilar, "ayristirma_kaymasi_olasi")

    daire = _temiz_ad(oge.get("daireAdi"))
    if daire is not None:
        daire = kapatilan_temizle(daire) or None
    alt_mahkeme, ilk_derece = None, None
    if (mahkeme_adi := _temiz_ad(oge.get("mahkemeAdi"))) is not None:
        alt_mahkeme = AltMahkeme(ad=mahkeme_adi, tur=_temiz_ad(oge.get("mahkemeTuru")) or "")
        ilk_derece = "ust_karar_kunyesi"  # `ara` bunun için `ust_karar_kunyesi_secim_yanliligi` uyarısını bir kez ekler

    tr_uri = karar_uri("yargitay", daire, esas_no, karar_no) if daire is not None and karar_no is not None else None
    resmi_link = resmi_link_kalibi.replace(RESMI_LINK_YER_TUTUCU, karar_id) if resmi_link_kalibi else VARSAYILAN_RESMI_LINK
    return Kunye(
        tip="karar",
        kaynak=KAYNAK,
        kimlik=f"{KAYNAK}:{karar_id}",
        tur="YARGITAY",
        mahkeme="Yargıtay",
        daire=daire,
        esas_no=esas_no,
        karar_no=karar_no,
        karar_tarihi=karar_tarihi,
        resmi_link=resmi_link,
        tr_uri=tr_uri,
        ilk_derece_kaynagi=ilk_derece,
        alt_mahkeme=alt_mahkeme,
    )


def _numara_cifti(no: str | None) -> tuple[int, int] | None:
    eslesme = _NUMARA_CIFTI.fullmatch(no) if no is not None else None
    return (int(eslesme.group(1)), int(eslesme.group(2))) if eslesme else None


def _numara_uyar(no: str | None, yil: int | None, sira: int | None) -> bool:
    """Künye numarası `no` (`YYYY/N`), verilen `yil`/`sira` süzgecine uyar mı? Verilmeyen parça aranmaz; ikisi de yoksa uyar."""
    if yil is None and sira is None:
        return True
    cift = _numara_cifti(no)
    return cift is not None and (yil is None or cift[0] == yil) and (sira is None or cift[1] == sira)


def _suz(kunyeler: list[Kunye], esas_yil: int | None, esas_sira: int | None, karar_yil: int | None, karar_sira: int | None) -> list[Kunye]:
    """Verilen esas/karar parçalarının hepsine uyan künyeleri tutar (kaynakta bu parametrelerin adı ölçülmedi)."""
    return [k for k in kunyeler if _numara_uyar(k.esas_no, esas_yil, esas_sira) and _numara_uyar(k.karar_no, karar_yil, karar_sira)]


# --- işlemler ------------------------------------------------------------------------------------


def _arama_metni(metin: str | None, esas_yil: int | None, esas_sira: int | None) -> str:
    """`searchText`: verilen metin (kırpılmış, boşlukları teke inmiş) ya da `"<esas_yil>/<esas_sira>"`.

    Raises:
        AdaptorHatasi: `ayristirma`/`sorgu_eksik` (ikisi de yok), `ayristirma`/`sorgu_sinir_disi` (metin sınırları).
    """
    aranan = metin_ya_da_none(metin)
    if aranan is None:
        if esas_yil is None or esas_sira is None:
            raise AdaptorHatasi("ayristirma", "sorgu_eksik")
        return f"{esas_yil}/{esas_sira}"
    aranan = temiz_metin(aranan)
    if (
        not METIN_EN_AZ_KARAKTER <= len(aranan) <= METIN_EN_COK_KARAKTER
        or len(aranan.split()) > METIN_EN_COK_KELIME
        or "*" in aranan
    ):
        raise AdaptorHatasi("ayristirma", "sorgu_sinir_disi")
    return aranan


async def ara(
    istemci: KaynakIstemcisi,
    *,
    metin: str | None = None,
    mahkeme_turu_adlari: list[str] | None = None,
    daire_adlari: list[str] | None = None,
    tarih_min: date | str | None = None,
    tarih_max: date | str | None = None,
    esas_yil: int | None = None,
    esas_sira: int | None = None,
    karar_yil: int | None = None,
    karar_sira: int | None = None,
    sayfa: int = 0,
    boyut: int = 50,
) -> AramaSonucu:
    """Yargıtay kararlarını arar (`GET /api/kararlar`).

    Sorgu: `metin` ya da (`esas_yil` ve `esas_sira`) verilmelidir. `metin` kırpılır (boşluktan ibaretse verilmemiş sayılır),
    iç boşlukları teke indirilir ve 3–250 karakter, ≤ 30 kelime olmalı, `*` içermemelidir.

    Esas/karar: kaynakta bu parametrelerin adı ölçülmedi (DOĞRULANMADI), bu yüzden hiçbiri kaynağa gönderilmez.
    `metin` yoksa `searchText = "<esas_yil>/<esas_sira>"` yazılır (varsa `searchText` metindir); verilen her esas/karar
    parçası (`esas_yil`, `esas_sira`, `karar_yil`, `karar_sira`) sonuç künyelerinde İSTEMCİ TARAFINDA aranır ve
    `istemci_tarafi_suzme` uyarısı eklenir. Bu durumda `toplam` kaynağın toplamı DEĞİL, bu sayfanın süzme SONRASI öğe
    sayısıdır; eşleşen kararlar başka sayfalarda da olabilir, bu yüzden 0 sonuç "yok" demek değildir: çağıran sayfalamalıdır.

    Süzgeçler: `mahkeme_turu_adlari` ve `daire_adlari` en çok 50 adlık listelerdir; adlar `sozluk` ile uuid'ye çevrilir
    (önbellekli; eşleme `_adlari_coz` belgesindeki kuraldır: etkin "9. Hukuk Dairesi" adıyla, kapalı
    "(Kapatılan) 9. Hukuk Dairesi" önekli adıyla seçilir; önekli ad etkine düşmez, tam başlığı yoksa `bilinmeyen_ad`) ve tekrarlı `mahkemeTuruIds`/`daireIds` anahtarlarıyla
    gönderilir. `tarih_min`/`tarih_max` `date` ya da
    `YYYY-AA-GG` metnidir; biri verilirse İKİSİ de gönderilir (eksik başlangıç `ALT_SINIR_TARIHI`, eksik bitiş bugün,
    İstanbul).

    Sayfalama: `sayfa` 0 tabanlıdır. `boyut > AZAMI_BOYUT` kırpılır ve `boyut_kirpildi` uyarısı eklenir.
    `(sayfa+1)*boyut > SONUC_TAVANI` ise kaynağa hiç istek atılmaz: boş sonuç, `toplam=1000` ve `sonuc_tavani_kesildi`
    döner. Kaynak `totalElements > 1000` bildirirse de `sonuc_tavani_kesildi` eklenir.

    Uyarılar: `boyut_kirpildi`; `sonuc_tavani_kesildi`; `istemci_tarafi_suzme`; `ust_karar_kunyesi_secim_yanliligi`
    (döndürülen öğelerden biri `mahkemeAdi` doluysa: `alt_mahkeme` üst kararın künyesinden gelir; sonuç başına bir kez);
    `eksik_esas_no`
    (`dosyaYil`/`dosyaSira` yok: öğe atlanır); `esas_no_bicimi` (yıl 4 haneli değil: öğe kalır, `tr_uri` None);
    `ayristirma_kaymasi_olasi` (kimliği bozuk öğe ya da okunamayan tarih).

    Raises:
        AdaptorHatasi: `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_metin`, `gecersiz_mahkeme_turu_adlari`,
            `gecersiz_daire_adlari`, `gecersiz_esas_karar_no`, `gecersiz_tarih` (okunamayan tarih),
            `gecersiz_tarih_araligi` (başlangıç > bitiş; eksik uç `ALT_SINIR_TARIHI`/bugün sayılır), `gecersiz_sayfalama`,
            `sorgu_eksik`, `sorgu_sinir_disi`; sözlükte olmayan ya da kazanan eşleşme basamağında birden çok uuid'ye uyan
            ad: `bilinmeyen_ad`, `belirsiz_ad`), `ayristirma_kaymasi` (`content`/`totalElements` beklenen biçimde
            değil) ya da `KaynakIstemcisi` hataları.
    """
    metni_denetle(metin, "gecersiz_metin")
    if mahkeme_turu_adlari is not None:
        mahkeme_turu_adlari = metin_listesi_denetle(mahkeme_turu_adlari, "gecersiz_mahkeme_turu_adlari", azami=AZAMI_AD_SAYISI)
    if daire_adlari is not None:
        daire_adlari = metin_listesi_denetle(daire_adlari, "gecersiz_daire_adlari", azami=AZAMI_AD_SAYISI)
    numaralari_denetle(esas_yil=esas_yil, esas_sira=esas_sira, karar_yil=karar_yil, karar_sira=karar_sira)
    baslangic, bitis = tarih_coz(tarih_min), tarih_coz(tarih_max)
    if baslangic is not None or bitis is not None:
        baslangic, bitis = baslangic or tarih_coz(ALT_SINIR_TARIHI), bitis or bugun()
        if baslangic > bitis:
            raise AdaptorHatasi("ayristirma", "gecersiz_tarih_araligi")
    sayfalama_denetle(sayfa, boyut, ilk_sayfa=0)
    arama_metni = _arama_metni(metin, esas_yil, esas_sira)

    uyarilar: list[str] = []
    if boyut > AZAMI_BOYUT:
        boyut = AZAMI_BOYUT
        ekle(uyarilar, "boyut_kirpildi")
    if (sayfa + 1) * boyut > SONUC_TAVANI:  # kaynak 400 verir; dilimleme Aşama 1'de yok: istek atılmaz
        ekle(uyarilar, "sonuc_tavani_kesildi")
        return AramaSonucu(ogeler=[], toplam=SONUC_TAVANI, uyarilar=uyarilar)

    parametreler: list[tuple[str, str | int]] = [("searchText", arama_metni), ("page", sayfa), ("size", boyut), ("sortOrder", SIRALAMA)]
    if mahkeme_turu_adlari:
        parametreler += [("mahkemeTuruIds", i) for i in await _adlari_coz(istemci, "mahkeme-turleri", mahkeme_turu_adlari)]
    if daire_adlari:
        parametreler += [("daireIds", i) for i in await _adlari_coz(istemci, "daireler", daire_adlari)]
    if baslangic is not None and bitis is not None:
        parametreler += [("kararTarihiMin", baslangic.isoformat()), ("kararTarihiMax", bitis.isoformat())]
    yanit = await istemci.istek("GET", f"{ARAMA_URL}?{urlencode(parametreler)}", beklenen="json", islem="ara")

    govde = yanit.json
    if not isinstance(govde, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    liste, kaynak_toplami = govde.get("content"), govde.get("totalElements")
    if liste is None and kaynak_toplami == 0:  # sıfır sonuçta liste hiç gelmeyebilir
        liste = []
    if not isinstance(liste, list) or not tam_sayi_mi(kaynak_toplami) or kaynak_toplami < 0:
        raise AdaptorHatasi("ayristirma_kaymasi", "content_ya_da_totalElements")

    resmi_link_kalibi = _resmi_link_kalibi(istemci)
    ogeler = [kunye for oge in liste if (kunye := _kunye(oge, uyarilar, resmi_link_kalibi)) is not None]
    suzuluyor = any(deger is not None for deger in (esas_yil, esas_sira, karar_yil, karar_sira))
    if suzuluyor:
        ogeler = _suz(ogeler, esas_yil, esas_sira, karar_yil, karar_sira)
    if any(kunye.ilk_derece_kaynagi == "ust_karar_kunyesi" for kunye in ogeler):  # yalnız döndürülen öğeler için
        ekle(uyarilar, "ust_karar_kunyesi_secim_yanliligi")  # ilk derece adı üst kararın künyesinden gelir; seçimi yanlış olabilir
    toplam = kaynak_toplami
    if suzuluyor:
        toplam = len(ogeler)
        ekle(uyarilar, "istemci_tarafi_suzme")
    if kaynak_toplami > SONUC_TAVANI:
        ekle(uyarilar, "sonuc_tavani_kesildi")
    return AramaSonucu(ogeler=ogeler, toplam=toplam, uyarilar=uyarilar)


async def getir(istemci: KaynakIstemcisi, *, uuid: str) -> Belge:
    """Bir kararın metnini getirir (`GET /api/kararlar/karar/{uuid}`). `uuid` bir aramadan gelen karar `id`'sidir.

    `kvtcontent` HTML'dir: `html_metne` ile `metin` olur (`mime="text/html"`); `ham_sha256` ve (≤ 2 MiB ise) `ham_b64`
    `kvtcontent`'in UTF-8 baytları üzerindendir. `Belge.kunye` None'dır: künyeyi kapı önbellekten doldurur (Task 14).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `ayristirma`/`metin_yok` (`kvtcontent` yok ya da
            boş), `ayristirma`/`bos_metin` (HTML'den metin çıkmadı), `ayristirma`/`govde_nesne_degil`,
            `ayristirma`/`kvtcontent_kodlama`, `ayristirma`/`html_cok_buyuk` (`kvtcontent` `kodlama.HTML_AZAMI_KARAKTER`'i
            aşıyor; ayrıştırılmaz); `ayristirma_kaymasi`/`kvtcontent_tipi`
            (metin değil); `KaynakIstemcisi` hataları. `kvtcontent` her boyutta olay döngüsünden çıkarılıp sınırlı ayrıştırma yürütücüsünde çevrilir.
    """
    kimlik_denetle(uuid, KIMLIK_KALIBI)
    yanit = await istemci.istek("GET", KARAR_URL_SABLONU.format(uuid=uuid), beklenen="json", islem="getir")
    govde = yanit.json
    if not isinstance(govde, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    icerik = govde.get("kvtcontent")
    if icerik is None or (isinstance(icerik, str) and not icerik.strip()):
        raise AdaptorHatasi("ayristirma", "metin_yok")
    if not isinstance(icerik, str):
        raise AdaptorHatasi("ayristirma_kaymasi", "kvtcontent_tipi")
    try:
        ham = icerik.encode("utf-8")
    except UnicodeEncodeError:  # JSON'daki yalnız vekil (surrogate) karakter: geçerli bir metin değil
        raise AdaptorHatasi("ayristirma", "kvtcontent_kodlama") from None
    metin = await html_metne_asenkron(icerik)
    if not metin.strip():
        raise AdaptorHatasi("ayristirma", "bos_metin")
    return belge_kur(ham, "text/html", metin)


def _ilk_derece_kunyesi_oku(duz: str) -> dict[str, str] | None:
    metin = " ".join(unicodedata.normalize("NFC", duz).split())
    eslesme = _ILK_DERECE_SATIRI.search(metin)
    if eslesme is None:
        return None
    ad, esas_no, karar_no = eslesme.groups()
    return {"ad": temiz_metin(ad), "esas_no": esas_no, "karar_no": karar_no}


def ilk_derece_kunyesi(kvt_html: str) -> dict[str, str] | None:
    """Karar metnindeki "İLK DERECE MAHKEMESİ : <ad> SAYISI : <yıl/sıra> E., <yıl/sıra> K." satırını okur.

    Girdi `kvtcontent` HTML'i ya da düz metindir: `html_metne` ve boşluk normalleştirmesinden sonra aranır. `:` çevresindeki
    boşluklar isteğe bağlıdır (`MAHKEMESİ :` ve `MAHKEMESİ:` ikisi de). Saf yardımcıdır: kaynağa gitmez, `getir` çağırmaz.

    EŞZAMANLIDIR: ayrıştırma çağıranın iş parçacığında çalışır (en kötü durumda onlarca sn). Olay döngüsünden `ilk_derece_kunyesi_asenkron`
    çağrılır; bu işlev yalnız bir iş parçacığında (ya da zaten sınırlı küçük girdiyle) kullanılır.

    Returns:
        `{"ad", "esas_no", "karar_no"}` ya da satır yoksa (metin değilse de) `None`. `ad` en çok 200 karakterdir ve
        "SAYISI" içermez.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk`: girdi `kodlama.HTML_AZAMI_KARAKTER`'i aşıyor (sessizce `None` dönmez).
    """
    if not isinstance(kvt_html, str) or not kvt_html.strip():
        return None
    return _ilk_derece_kunyesi_oku(html_metne(kvt_html))


async def ilk_derece_kunyesi_asenkron(kvt_html: str) -> dict[str, str] | None:
    """`ilk_derece_kunyesi`'nin olay döngüsünü bloke etmeyen sürümü: HTML'i sınırlı ayrıştırma yürütücüsünde (`html_metne_asenkron`) çevirir.

    Raises:
        AdaptorHatasi: `ayristirma`/`html_cok_buyuk`.
    """
    if not isinstance(kvt_html, str) or not kvt_html.strip():
        return None
    return _ilk_derece_kunyesi_oku(await html_metne_asenkron(kvt_html))


async def kanarya(istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu:
    """Manifestteki kanarya gövdesiyle `ara`'yı çağırır (`govde` değişmez)."""
    return await ara(istemci, **govde)


islemler = {
    "ara": ara,
    "getir": getir,
    "sozluk": sozluk,
}

kayit.kaydet(sys.modules[__name__])
