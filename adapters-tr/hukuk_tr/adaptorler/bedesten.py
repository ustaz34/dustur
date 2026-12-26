"""Bedesten (Adalet Bakanlığı) içtihat adaptörü (Task 5).

Uçlar (`sources/bedesten.yaml`, kova `bedesten`: 1 istek / 3,5 sn):

- `ara`: `POST https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments` → `AramaSonucu` (`Kunye` listesi).
- `getir`: `POST …/emsal-karar/getDocumentContent` → `Belge` (künyesiz: kapı önbellekten doldurur, Task 14).
- `kanarya`: manifestteki kanarya gövdesiyle `ara`.

Mevzuat işlemleri (`mevzuat_ara`, `madde_agaci`, `madde_getir`, `mevzuat_metni`, `gerekce_getir`) `bedesten_mevzuat.py`
modülünde yazılır (Task 6) ve burada yeniden dışa açılır: tek adaptör (`kimlik="bedesten"`), yedi işlem. İki modülün
ortak yardımcıları `_bedesten_ortak.py`'dedir.

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, devre kesici, User-Agent, host izin listesi ve
yönlendirme `KaynakIstemcisi`'ndedir. Modül kendisi `Adaptor` yapısına uyar (`kimlik`, `islemler`, `kanarya`) ve
import anında `kayit.kaydet` ile kaydolur.

Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md):

- Tek taraflı tarih süzgeci kaynakta YOK SAYILIR: iki alan her zaman birlikte gönderilir. Eksik başlangıç
  `ALT_SINIR_TARIHI` (bir gün değil, SENTINEL: sabit +03:00 ofsetiyle `1899-12-31T21:00:00.000Z`), eksik bitiş bugündür.
  Gerçek günlerin sınırları `Europe/Istanbul` ile hesaplanır (`zoneinfo`; sabit +03 yok; 2016 öncesi yaz/kış saati
  dahil) ve UTC olarak `YYYY-AA-GGTSS:DD:SS.mmmZ` biçiminde yazılır: gün `D` için `[D-1 21:00Z, D 20:59:59.999Z]`
  (2016 sonrası).
- Künye numaraları: canlı yanıt `esasNo`/`kararNo` metinleridir (ölçüm raporu); plan metnindeki `esasNoYil`+`esasNoSira`
  (ve karar karşılıkları) yedek olarak okunur. İkisi de `YYYY/N` biçimine normalleştirilir (`/` ya da `-`, boşluklar
  tolere edilir); biçim tutmazsa değer kırpılarak geçer ve `esas_no_bicimi` uyarısı eklenir (öğe atılmaz).
- Hata zarf içinde 200 koduyla gelir: `metadata.FMTE` doluysa ya da `metadata.FMTY` varsa ve `FMTY_BASARI` değilse
  `AdaptorHatasi("ayristirma", ...)`. `data` null ise de aynı.
- `boyut` en çok 100'dür; fazlası kırpılır ve `boyut_kirpildi` uyarısı eklenir.
- `getDocumentContent` 404 `cm-service` dönüyorsa `AdaptorHatasi("http_404", "belge_servisi")`.

`documentId` sırayla taranmaz ve üretilmez (plan "Yasak"): `getir` yalnız bir aramadan gelen kimliği okur; burada
yalnız kimliğin güvenli bir belirteç olduğu denetlenir.

Günlük: adaptör hiçbir şey yazmaz (sorgu metni ve kişi adı dahil); istek günlüğünü `KaynakIstemcisi` tutar.
"""

import re
import sys
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Any, NamedTuple

from hukuk_tr import kayit
from hukuk_tr.adaptorler._bedesten_ortak import (
    BELGE_KIMLIGI_KALIBI,
    FMTY_BASARI,  # noqa: F401  (yeniden dışa açılır)
    KAYNAK,
    UYGULAMA_ADI,
    belge_istegi,
    kimlik_denetle,
    turleri_denetle,
    veriyi_ayikla,
)
from hukuk_tr.adaptorler._ortak import (
    ekle,
    gun_oku,
    metin_ya_da_none,
    metni_denetle,
    numaralari_denetle,
    pozitif_sayi,
    sayfalama_denetle,
    tam_sayi_mi,
    tarih_coz,
    temiz_metin,
)
from hukuk_tr.adaptorler.bedesten_mevzuat import gerekce_getir, madde_agaci, madde_getir, mevzuat_ara, mevzuat_metni
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.saat import ISTANBUL, bugun
from hukuk_tr.truri import karar_uri
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, Kunye

kimlik = KAYNAK  # `Adaptor` yapısı

ARAMA_URL = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments"
BELGE_URL = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent"
RESMI_LINK_SABLONU = "https://mevzuat.adalet.gov.tr/ictihat/{document_id}"

SABIT_OFSET = timezone(timedelta(hours=3))
"""Yalnız `ALT_SINIR_TARIHI` sentinel'i için; gerçek günlerde kullanılmaz (`ISTANBUL` kullanılır)."""

ALT_SINIR_TARIHI = date(1900, 1, 1)
"""Başlangıç tarihi verilmediğinde gönderilen alt sınır. Gerçek bir gün değil SENTINEL'dir: `SABIT_OFSET` (+03:00) ile
`1899-12-31T21:00:00.000Z` olarak gönderilir (`zoneinfo` 1900 için LMT +01:56:56 verir; sentinel'e anlamsız bir saat
yazılmaz). Kullanıcı aynı günü açıkça verirse gerçek tarihtir ve `zoneinfo` ile hesaplanır. DOĞRULANMADI: canlı kaynakta
bu alt sınırın kabul edildiği henüz ölçülmedi (Task 3 canlı ölçümü)."""

AZAMI_BOYUT = 100
"""İçtihat `pageSize` üst sınırı (ölçüldü: 100 çalışıyor)."""

SIRALAMA_ALANI = "KARAR_TARIHI"
NUMARA_AZAMI_KARAKTER = 64
_NUMARA_KALIBI = re.compile(r"([0-9]{4})\s*[/-]\s*([0-9]+)")
_TUR_KALIBI = re.compile(r"[A-Za-z0-9_]{1,40}")


class _TurKurali(NamedTuple):
    """Bedesten `itemType` → künye kuralı."""

    uri_turu: str  # `karar_uri` türü
    mahkeme: str | None  # sabit kurum adı; None ise mahkeme = birimAdi (daire yok)
    ilk_derece_kaynagi: str | None = None


TUR_KURALLARI: dict[str, _TurKurali] = {
    "YARGITAYKARARI": _TurKurali("yargitay", "Yargıtay"),
    "KYB": _TurKurali("yargitay", "Yargıtay"),
    "DANISTAYKARAR": _TurKurali("danistay", "Danıştay"),
    "YERELHUKUK": _TurKurali("yerel", None, "dogrudan_metin"),
    "ISTINAFHUKUK": _TurKurali("istinaf", None),
}


# --- saat ve tarih sınırları -----------------------------------------------------------------------


def _utc_dizgisi(an: datetime) -> str:
    u = an.astimezone(UTC)
    return f"{u.year:04d}-{u.month:02d}-{u.day:02d}T{u.hour:02d}:{u.minute:02d}:{u.second:02d}.{u.microsecond // 1000:03d}Z"


def gun_basi(gun: date) -> str:
    """İstanbul'da `gun` 00:00'ının UTC karşılığı (`...T21:00:00.000Z` ya da kış saatinde `...T22:00:00.000Z`)."""
    return _utc_dizgisi(datetime(gun.year, gun.month, gun.day, tzinfo=ISTANBUL))


def gun_sonu(gun: date) -> str:
    """İstanbul'da `gun` 23:59:59.999'unun UTC karşılığı (`...T20:59:59.999Z` ya da kış saatinde `...T21:59:59.999Z`)."""
    return _utc_dizgisi(datetime(gun.year, gun.month, gun.day, 23, 59, 59, 999_000, tzinfo=ISTANBUL))


def alt_sinir_utc() -> str:
    """`ALT_SINIR_TARIHI` sentinel'inin UTC karşılığı: sabit +03:00 ofsetiyle (`1899-12-31T21:00:00.000Z`)."""
    a = ALT_SINIR_TARIHI
    return _utc_dizgisi(datetime(a.year, a.month, a.day, tzinfo=SABIT_OFSET))


# --- girdi ---------------------------------------------------------------------------------------


def _arama_govdesi(
    *,
    phrase: str | None,
    turler: list[str],
    baslangic: date | None,
    bitis: date,
    birim_adi: str | None,
    esas_yil: int | None,
    esas_sira: int | None,
    karar_yil: int | None,
    karar_sira: int | None,
    sayfa: int,
    boyut: int,
) -> dict[str, Any]:
    """Boş alanlar gönderilmez; tarih iki alanıyla birlikte yazılır (`baslangic=None`: `alt_sinir_utc()` sentinel'i)."""
    veri: dict[str, Any] = {"pageSize": boyut, "pageNumber": sayfa, "itemTypeList": turler}
    if (aranan := metin_ya_da_none(phrase)) is not None:
        veri["phrase"] = aranan
    if (birim := metin_ya_da_none(birim_adi)) is not None:
        veri["birimAdi"] = birim
    veri["kararTarihiStart"] = alt_sinir_utc() if baslangic is None else gun_basi(baslangic)
    veri["kararTarihiEnd"] = gun_sonu(bitis)
    for alan, deger in (("esasNoYil", esas_yil), ("esasNoSira", esas_sira), ("kararNoYil", karar_yil), ("kararNoSira", karar_sira)):
        if deger is not None:
            veri[alan] = deger
    veri["sortFields"] = [SIRALAMA_ALANI]
    veri["sortDirection"] = "desc"
    return {"data": veri, "applicationName": UYGULAMA_ADI, "paging": True}


# --- künye ---------------------------------------------------------------------------------------


def _numara_oku(metin: Any, yil: Any, sira: Any, uyarilar: list[str]) -> str | None:
    """Esas ya da karar numarası → `"YYYY/N"`; hiçbir biçimde yoksa `None`.

    Önce canlı biçim (`esasNo`/`kararNo` metni), yoksa/boşsa yedek (`...Yil` + `...Sira`, ikisi de pozitif tamsayı).
    Metin kırpılır; `/` ya da `-` ayırıcısı ve çevresindeki boşluklar tolere edilir (`2024-1234`, `2024 / 1234`).
    Sonuç `[0-9]{4}/[0-9]+` değilse değer olduğu gibi (denetim karakterleri boşluk, boşluklar teke, en çok
    `NUMARA_AZAMI_KARAKTER`) geçer ve `esas_no_bicimi` uyarısı eklenir: öğe atılmaz, adres üretilmez.
    """
    ham = temiz_metin(metin) if isinstance(metin, str) else ""
    if not ham:
        y, s = pozitif_sayi(yil), pozitif_sayi(sira)
        if y is None or s is None:
            return None
        ham = f"{y}/{s}"
    if eslesme := _NUMARA_KALIBI.fullmatch(ham):
        return f"{eslesme.group(1)}/{eslesme.group(2)}"
    ekle(uyarilar, "esas_no_bicimi")
    return ham[:NUMARA_AZAMI_KARAKTER]


def _tur_oku(deger: Any) -> str | None:
    """Kaynağın `itemType` değeri → tür adı; okunamıyorsa `None`.

    Canlı biçim (2026-12-20 kaydı) bir NESNEdir: `{"name": "YARGITAYKARARI", "description": "Yargıtay Kararı"}`; `name` tür kodudur (istekteki
    `itemTypeList` değerleri), `description` gösterim metnidir ve okunmaz. Düz metin de kabul edilir (sentetik fixture'ların biçimi). Başka biçimde
    (`name` yok ya da metin değil, liste, sayı, `None` ...) tahmin yürütülmez: çağıran öğeyi atlar ve `ayristirma_kaymasi_olasi` yazar.

    VARSAYIM (n=1): `name` değerinin istekteki `itemTypeList` koduyla aynı olduğu YALNIZ `YARGITAYKARARI` için gerçek kayıtla doğrulandı; öteki türlerde (KYB, DANISTAYKARAR,
    YERELHUKUK, ISTINAFHUKUK) ad farklı gelirse öğe atılmaz, `bilinmeyen_tur:<ad>` uyarısı yazılır ve `daire`/`tr_uri` None kalır.
    """
    if isinstance(deger, str):
        return deger
    if isinstance(deger, dict) and isinstance(deger.get("name"), str):
        return deger["name"]
    return None


def _kunye(oge: Any, uyarilar: list[str]) -> Kunye | None:
    """Tek arama satırından `Kunye`; kurulamıyorsa `None` (öğe atlanır) ve `uyarilar`a gerekçe yazılır."""
    if not isinstance(oge, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    belge_id, tur = oge.get("documentId"), _tur_oku(oge.get("itemType"))
    if not (isinstance(belge_id, str) and BELGE_KIMLIGI_KALIBI.fullmatch(belge_id) and tur is not None and _TUR_KALIBI.fullmatch(tur)):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # kimlik ya da tür güvenli bir belirteç değil (ya da `itemType` tanınmayan biçimde): kaynak biçimi kaymış olabilir
        return None
    esas_no = _numara_oku(oge.get("esasNo"), oge.get("esasNoYil"), oge.get("esasNoSira"), uyarilar)
    if esas_no is None:
        ekle(uyarilar, "eksik_esas_no")
        return None
    karar_no = _numara_oku(oge.get("kararNo"), oge.get("kararNoYil"), oge.get("kararNoSira"), uyarilar)
    try:
        karar_tarihi = gun_oku(oge.get("kararTarihi"))
    except (ValueError, OverflowError):  # OverflowError: 9999 yılı gibi uç değerlerde saat dilimi çevirisi
        karar_tarihi = None
        ekle(uyarilar, "ayristirma_kaymasi_olasi")

    birim = metin_ya_da_none(oge.get("birimAdi"))
    kural = TUR_KURALLARI.get(tur)
    if kural is None:
        ekle(uyarilar, f"bilinmeyen_tur:{tur}")
        mahkeme, daire, uri_turu, ilk_derece = birim or tur, None, None, None
    elif kural.mahkeme is not None:  # yüksek yargı: kurum sabit, birim daire
        mahkeme, daire, uri_turu, ilk_derece = kural.mahkeme, birim, kural.uri_turu, kural.ilk_derece_kaynagi
    else:  # ilk derece ve istinaf: birim mahkemenin kendisi
        mahkeme, daire, uri_turu, ilk_derece = birim or tur, None, kural.uri_turu, kural.ilk_derece_kaynagi

    tr_uri = None
    if uri_turu is not None and birim is not None and karar_no is not None:
        tr_uri = karar_uri(uri_turu, birim, esas_no, karar_no)  # birim: daire (yüksek yargı) ya da mahkeme (ilk derece/istinaf)
    return Kunye(
        tip="karar",
        kaynak=KAYNAK,
        kimlik=f"{KAYNAK}:{belge_id}",
        tur=tur,
        mahkeme=mahkeme,
        daire=daire,
        esas_no=esas_no,
        karar_no=karar_no,
        karar_tarihi=karar_tarihi,
        resmi_link=RESMI_LINK_SABLONU.format(document_id=belge_id),
        tr_uri=tr_uri,
        ilk_derece_kaynagi=ilk_derece,
    )


# --- işlemler ------------------------------------------------------------------------------------


async def ara(
    istemci: KaynakIstemcisi,
    *,
    phrase: str | None = None,
    turler: list[str],
    tarih_bas: date | str | None = None,
    tarih_bit: date | str | None = None,
    birim_adi: str | None = None,
    esas_yil: int | None = None,
    esas_sira: int | None = None,
    karar_yil: int | None = None,
    karar_sira: int | None = None,
    sayfa: int = 1,
    boyut: int = 10,
) -> AramaSonucu:
    """İçtihat arar (`searchDocuments`).

    Girdi: `phrase` ve `birim_adi` metin ya da `None` olmalı; boşluktan ibaret metin `None` gibi yok sayılır (gönderilmez).
    `esas_yil`, `esas_sira`, `karar_yil`, `karar_sira` `None` ya da ≥ 1 tamsayıdır (bool/float/metin geçersiz).

    Tarih: tek taraflı süzgeç kaynakta yok sayıldığından hiçbir zaman tek alan gönderilmez; eksik başlangıç
    `ALT_SINIR_TARIHI` sentinel'i (sabit +03:00), eksik bitiş bugündür (İstanbul). `tarih_bas`/`tarih_bit` `date` ya da `YYYY-AA-GG` metni olabilir.
    `boyut > AZAMI_BOYUT` kırpılır ve `boyut_kirpildi` uyarısı eklenir. `toplam` kaynağın toplamıdır
    (atlanan öğeler onu değiştirmez).

    Uyarılar: `boyut_kirpildi`; `bilinmeyen_tur:<itemType>` (öğe kalır, `daire=None`); `eksik_esas_no` (iki numara
    biçiminde de esas numarası yok: öğe atlanır); `esas_no_bicimi` (esas ya da karar numarası `YYYY/N` değil: öğe kalır,
    değer kırpılarak geçer); `ayristirma_kaymasi_olasi` (okunamayan tarih ya da kimliği/türü bozuk öğe).

    Raises:
        AdaptorHatasi: `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_tur`, `gecersiz_phrase`,
            `gecersiz_birim_adi`, `gecersiz_esas_karar_no`, `gecersiz_tarih`, `gecersiz_tarih_araligi`,
            `gecersiz_sayfalama`; FMTE/FMTY hatası; `data` yok),
            `ayristirma_kaymasi` (`emsalKararList`/`total` beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
    """
    turler = turleri_denetle(turler)
    metni_denetle(phrase, "gecersiz_phrase")
    metni_denetle(birim_adi, "gecersiz_birim_adi")
    numaralari_denetle(esas_yil=esas_yil, esas_sira=esas_sira, karar_yil=karar_yil, karar_sira=karar_sira)
    baslangic, bitis = tarih_coz(tarih_bas), tarih_coz(tarih_bit) or bugun()
    if (baslangic or ALT_SINIR_TARIHI) > bitis:
        raise AdaptorHatasi("ayristirma", "gecersiz_tarih_araligi")
    sayfalama_denetle(sayfa, boyut)
    uyarilar: list[str] = []
    if boyut > AZAMI_BOYUT:
        boyut = AZAMI_BOYUT
        ekle(uyarilar, "boyut_kirpildi")

    try:
        govde = _arama_govdesi(
            phrase=phrase,
            turler=turler,
            baslangic=baslangic,
            bitis=bitis,
            birim_adi=birim_adi,
            esas_yil=esas_yil,
            esas_sira=esas_sira,
            karar_yil=karar_yil,
            karar_sira=karar_sira,
            sayfa=sayfa,
            boyut=boyut,
        )
    except OverflowError:  # 0001 yılı gibi UTC'ye çevrilemeyen uç tarihler
        raise AdaptorHatasi("ayristirma", "gecersiz_tarih") from None
    yanit = await istemci.istek("POST", ARAMA_URL, json=govde, beklenen="json", islem="ara")
    veri = veriyi_ayikla(yanit.json)

    liste, toplam = veri.get("emsalKararList"), veri.get("total")
    if liste is None and toplam == 0:  # sıfır sonuçta liste hiç gelmeyebilir
        liste = []
    if not isinstance(liste, list) or not tam_sayi_mi(toplam) or toplam < 0:
        raise AdaptorHatasi("ayristirma_kaymasi", "emsalKararList_ya_da_total")

    ogeler = [kunye for oge in liste if (kunye := _kunye(oge, uyarilar)) is not None]
    return AramaSonucu(ogeler=ogeler, toplam=toplam, uyarilar=uyarilar)


async def getir(istemci: KaynakIstemcisi, *, document_id: str) -> Belge:
    """Bir kararın metnini getirir (`getDocumentContent`). `document_id` bir aramadan gelmelidir; üretilmez ve taranmaz.

    `data.content` base64'tür; `mimeType` HTML ise `html_metne`, PDF ise `pdf_metne` uygulanır. Ham bayt `ham_sha256`
    ve (≤ 2 MiB ise) `ham_b64` olarak taşınır. `Belge.kunye` None'dır: künyeyi kapı önbellekten doldurur (Task 14).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik` (istek atılmaz); `http_404`/`belge_servisi` (metin servisi 404
            `cm-service` döndü); `ayristirma` (FMTE/FMTY, `icerik_yok`, `base64_bozuk`, `desteklenmeyen_mime`,
            `bos_metin`, `html_cok_buyuk`: HTML `kodlama.HTML_AZAMI_KARAKTER`'i aşıyor, ayrıştırılmaz);
            `pdf_donusturulemedi`; `KaynakIstemcisi` hataları.
    """
    kimlik_denetle(document_id)
    govde = {"data": {"documentId": document_id}, "applicationName": UYGULAMA_ADI}
    return await belge_istegi(istemci, BELGE_URL, govde, "getir")


async def kanarya(istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu:
    """Manifestteki kanarya gövdesiyle `ara`'yı çağırır. Gövdedeki `YYYY-AA-GG` tarih metinleri `date`'e çevrilir; `govde` değişmez."""
    parametreler = dict(govde)
    for alan in ("tarih_bas", "tarih_bit"):
        parametreler[alan] = tarih_coz(parametreler.get(alan))
    return await ara(istemci, **parametreler)


islemler = {
    "ara": ara,
    "getir": getir,
    "mevzuat_ara": mevzuat_ara,
    "madde_agaci": madde_agaci,
    "madde_getir": madde_getir,
    "mevzuat_metni": mevzuat_metni,
    "gerekce_getir": gerekce_getir,
}

kayit.kaydet(sys.modules[__name__])
