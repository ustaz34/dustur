"""Anayasa Mahkemesi Kararlar Bilgi Bankası adaptörü (Task 8): norm denetimi ve bireysel başvuru kararları.

Tek uç (`sources/aym.yaml`, kova `aym`: 1 istek / sn): `POST https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search`.
Gövde ham UTF-8 baytlı JSON'dur (`data=` ile; `ensure_ascii=False`, `Content-Type: application/json; charset=utf-8`).

- `ara`: gövde `{"kararTipi", "query"?, "basvuruNo"?, "esasNo"?, "kararNo"?, "page", "size"}` → `AramaSonucu` (`Kunye` listesi).
- `getir`: aynı uç, gövde `{"kararTipi", "id", "page", "size": 1}`; metin `data[0].icerik` → `Belge` (künyesiz: kapı önbellekten doldurur).
- `aym_link(tip, uuid)`: kaynağın karar sayfası (`/kbb/pages/search/{tip}?id=<base64url("kbb:"+uuid), padding'siz>&type={tip}`).
- `kanarya`: manifestteki kanarya gövdesiyle `ara`.

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, devre kesici, User-Agent, host izin listesi ve yönlendirme
`KaynakIstemcisi`'ndedir. Modül kendisi `Adaptor` yapısına uyar (`kimlik`, `islemler`, `kanarya`) ve import anında
`kayit.kaydet` ile kaydolur. Kaynaktan bağımsız yardımcılar `_ortak.py`'dedir (Bedesten ve Yargıtay ile ortak).

Yasak: kararların PDF/Word indirme uçları ve captcha doğrulama başlığı hiçbir koşulda kullanılmaz. Adaptörün kaynağa
gönderdiği her istek yukarıdaki arama ucuna gider (`test_indirme_ucu_hic_cagrilmaz` bunu sabitler).

Kişisel veri: arama sonuçlarındaki başvuran adı alanı (`basvuruAdi`) ve başka hiçbir kişi adı alanı OKUNMAZ; künye, uyarı, hata ya
da günlük hiçbir yerde bulunmaz. Künyede kişi adı alanı zaten yoktur. `kararKonusu` ve diğer serbest metin alanları da okunmaz.

Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, AYM bölümü; tools/olcum/hedefler.yaml `aym_ara`, `aym_detay`):

- `kararTipi` `BireyselBasvuru` ya da `NormDenetimi`; `size=100` çalışır (üst sınır 100: aşılırsa kırpılır, `boyut_kirpildi`).
- Yanıtta `total` (bireysel "kira": 389; norm denetimi toplamı: 5.683) ve öğe alanları `id`, `basvuruNo`, `kararTarihi`,
  `basvuruTarihi`, `yayinTarihi`, `kararVerenBirim` (gerçek kayıtta UUID), `kararVerenBirimLabel` (okunabilir daire/bölüm adı; künyenin
  `daire`'si), `durum`. Detayda metin `data[0].icerik`'tedir: HTML ve entity'li
  (`&Uuml;`, `&nbsp;`): yalnız `html_metne` uygulanır, ayrıca `html.unescape` UYGULANMAZ (aşağıdaki karar).

DOĞRULANMADI (Task 3 Step 7 canlı ölçümü; ilgili sabitler aşağıda işaretlidir):

- Arama yanıtındaki liste sarmalayıcısının anahtarı (`LISTE_ANAHTARI`). Genel yedek (`content`, `items` ...) denenmez; anahtar
  yoksa ya da liste değilse (ya da `total` geçerli bir sayı değilse) `ayristirma_kaymasi`/`data_ya_da_total` verilir (Yargıtay'daki
  `content_ya_da_totalElements` ile aynı sebep; kanarya biçim kaymasını bundan anlar).
- Norm denetimi öğelerinin esas ve karar numarası alanları (`NORM_ESAS_ALANI`, `NORM_KARAR_ALANI`). Bireysel öğelerde esas
  numarası YALNIZ `basvuruNo`'dur; norm öğelerinde YALNIZ `esasNo`'dur (varlığa özgü adlar, genel yedek yok).
- `page` tabanı (`KAYNAK_SAYFA_TABANI`, 1 varsayıldı). Çağıranın `sayfa`'sı her zaman 1 tabanlıdır; kaynağın tabanı değişirse
  yalnız bu sabit değişir.
- Detay öğesinin `id` alanı taşıdığı: taşımıyorsa ya da istenenden farklıysa metin DÖNMEZ (`kimlik_uyusmazligi`; başka bir
  kararın metni sessizce verilmez). Taşımıyorsa bu kural ölçümden sonra gevşetilmelidir.
- Norm adresi esas numarasından üretilir (`tr://aym/norm/<esasYil>-<esasSira>`; spec: `tr://aym/<norm|bireysel>/<no>`).

Karar (plan metninden bilerek ayrılır): `icerik`'e `html.unescape` UYGULANMAZ; metin doğrudan `html_metne_asenkron`'a gider. HTML
ayrıştırıcı `&Uuml;`, `&nbsp;`, `&amp;` gibi entity'leri zaten tek kez çözer. Önceden `unescape` uygulamak çift çözme olurdu: kararın
düz metninde kaçışlı geçen `&lt;script&gt;` ya da `&lt;madde 5&gt;` gibi bir dizi etikete dönüşüp metinden düşerdi. `&lt;madde 5&gt;`
bu yüzden `<madde 5>` olarak, `&amp;lt;` ise `&lt;` olarak korunur. `ham_*` özgün `icerik` baytlarıdır (hiç değişmez).

Günlük: adaptör hiçbir şey yazmaz (sorgu metni, numaralar ve kişi adı dahil); istek günlüğünü `KaynakIstemcisi` tutar.
"""

import base64
import json
import re
import sys
from typing import Any, Literal, get_args

from hukuk_tr import kayit
from hukuk_tr.adaptorler._ortak import (
    belge_kur,
    ekle,
    gun_oku,
    kimlik_denetle,
    sayfalama_denetle,
    tam_sayi_mi,
    temiz_metin,
)
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.kodlama import html_metne_asenkron
from hukuk_tr.truri import aym_uri
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, Kunye

KAYNAK = "aym"
kimlik = KAYNAK  # `Adaptor` yapısı

TABAN_URL = "https://kararlarbilgibankasi.anayasa.gov.tr"
ARAMA_URL = f"{TABAN_URL}/api/core/public/search"
LINK_YOLU = "/kbb/pages/search"

Tip = Literal["NormDenetimi", "BireyselBasvuru"]
TIPLER: tuple[str, ...] = get_args(Tip)
NORM, BIREYSEL = "NormDenetimi", "BireyselBasvuru"
TUR_ESLEME = {NORM: "AYM_NORM", BIREYSEL: "AYM_BIREYSEL"}
"""`Kunye.tur` değeri."""
URI_TIPI = {NORM: "norm", BIREYSEL: "bireysel"}
"""`truri.aym_uri` tür anahtar sözcüğü."""
MAHKEME_ADI = "Anayasa Mahkemesi"
AD_AZAMI_KARAKTER = 200

ILK_SAYFA = 1
"""Çağıranın `sayfa` değerinin alt sınırı ve varsayılanı (sözleşme: `sayfa` 1 tabanlıdır)."""
KAYNAK_SAYFA_TABANI = 1
"""Kaynağın `page` değerinin ilk sayfa numarası. DOĞRULANMADI (Task 3 Step 7): 1 tabanlı varsayıldı. `page = sayfa - ILK_SAYFA +
KAYNAK_SAYFA_TABANI` olarak gönderilir; detay isteği ilk sayfayı ister."""
VARSAYILAN_BOYUT = 20
AZAMI_BOYUT = 100
"""`size` üst sınırı (ölçüldü; `size=100` çalışıyor)."""
SORGU_EN_COK_KARAKTER = 250

KIMLIK_KALIBI = re.compile(r"[A-Za-z0-9-]{1,64}")
"""Karar `id`'si (uuid) için güvenli belirteç kalıbı. UUID biçimi (`[0-9a-fA-F-]{36}`) yalnız bireysel örnekte ölçüldü; norm
denetimi kimlikleri ölçülmediği için biçim kasıtlı olarak daha geniş tutuldu (güvenlik: URL, JSON ve base64 için yeterince dar)."""
UUID_KALIBI = re.compile(r"[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}")
"""Kanonik UUID metni (ASCII onaltılık rakamlar). Yalnız bu biçimdeki iki kimlik büyük/küçük harf farkıyla AYNI sayılır (`kimlik_ayni_mi`)."""
NUMARA_GIRDI_KALIBI = re.compile(r"[0-9]{4}[/-][0-9]{1,9}")
"""`basvuru_no`, `esas_no` ve `karar_no` girdi biçimi: `YYYY/N` ya da `YYYY-N` (boşluk yok); `YYYY/N` olarak normalleşir."""
_NUMARA_KALIBI = re.compile(r"([0-9]{4})\s*[/-]\s*([0-9]{1,9})")
"""Kaynaktan gelen numara: ayırıcı `/` ya da `-` ve çevresindeki boşluklar tolere edilir (Bedesten ile aynı)."""
NUMARA_AZAMI_KARAKTER = 64

LISTE_ANAHTARI = "data"
"""Arama yanıtındaki öğe listesinin anahtarı. DOĞRULANMADI (Task 3 Step 7): detay yanıtındaki `data` (ölçüldü) ile aynı uç
olduğundan varsayıldı. Başka bir ad denenmez; yoksa ya da liste değilse `ayristirma_kaymasi`/`data_ya_da_total`."""
DETAY_LISTE_ANAHTARI = "data"
"""Detay yanıtındaki liste (ölçüldü: `data[0].icerik`)."""
TOPLAM_ANAHTARI = "total"
"""Kaynağın toplam sayısı (ölçüldü)."""
KIMLIK_ALANI = "id"
ICERIK_ALANI = "icerik"
TARIH_ALANI = "kararTarihi"
BIRIM_ALANI = "kararVerenBirim"
# Karar veren birim: gerçek kayıtta (2026-12-20 `aym_ara`, bireysel başvuru) `BIRIM_ALANI` birim KİMLİĞİ olan bir UUID'dir; okunabilir daire/bölüm adı `BIRIM_ETIKET_ALANI`'ndadır
# (ölçüldü). Düz metin birim adı yalnız yedektir (eski sentetik biçim; norm denetimi kayıtlarında alanın biçimi ölçülmedi): `_daire_oku`.
BIRIM_ETIKET_ALANI = "kararVerenBirimLabel"
BIREYSEL_ESAS_ALANI = "basvuruNo"
NORM_ESAS_ALANI = "esasNo"
"""DOĞRULANMADI (Task 3 Step 7): norm denetimi esas numarası alanı."""
NORM_KARAR_ALANI = "kararNo"
"""DOĞRULANMADI (Task 3 Step 7): norm denetimi karar numarası alanı."""

_JSON_BASLIKLARI = {"Content-Type": "application/json; charset=utf-8"}


# --- bağlantı ------------------------------------------------------------------------------------


def aym_link(tip: str, uuid: str) -> str:
    """Kararın kaynaktaki sayfası: `<taban>/kbb/pages/search/{tip}?id={base64url("kbb:"+uuid), padding'siz}&type={tip}`.

    Raises:
        ValueError: `tip` `NormDenetimi`/`BireyselBasvuru` değilse ya da `uuid` güvenli bir belirteç değilse (çağıran hatası).
    """
    if not isinstance(tip, str) or tip not in TIPLER:
        raise ValueError("tip NormDenetimi ya da BireyselBasvuru olmalı")
    if not isinstance(uuid, str) or not KIMLIK_KALIBI.fullmatch(uuid):
        raise ValueError("uuid güvenli bir belirteç olmalı")
    kodlu = base64.urlsafe_b64encode(f"kbb:{uuid}".encode("ascii")).decode("ascii").rstrip("=")
    return f"{TABAN_URL}{LINK_YOLU}/{tip}?id={kodlu}&type={tip}"


# --- girdi doğrulama (istek atılmadan) ----------------------------------------------------------------


def _tip_denetle(tip: Any) -> None:
    if not isinstance(tip, str) or tip not in TIPLER:
        raise AdaptorHatasi("ayristirma", "gecersiz_tip")


def _sorgu_denetle(sorgu: Any) -> str | None:
    """`None` ya da kırpılmış, boş olmayan, ≤ `SORGU_EN_COK_KARAKTER` metin; aksi halde `ayristirma`/`gecersiz_sorgu`."""
    if sorgu is None:
        return None
    if not isinstance(sorgu, str):
        raise AdaptorHatasi("ayristirma", "gecersiz_sorgu")
    sorgu = sorgu.strip()
    if not sorgu or len(sorgu) > SORGU_EN_COK_KARAKTER:
        raise AdaptorHatasi("ayristirma", "gecersiz_sorgu")
    try:
        sorgu.encode("utf-8")
    except UnicodeEncodeError:  # yalnız vekil (surrogate) karakter: gövde UTF-8 baytı olarak kurulamaz
        raise AdaptorHatasi("ayristirma", "gecersiz_sorgu") from None
    return sorgu


def _numara_denetle(deger: Any, ayrinti: str) -> str | None:
    """`None` ya da `YYYY/N`/`YYYY-N` (tam eşleşme, boşluk yok) → `YYYY/N`; aksi halde `ayristirma`/`ayrinti`."""
    if deger is None:
        return None
    if not isinstance(deger, str) or not NUMARA_GIRDI_KALIBI.fullmatch(deger):
        raise AdaptorHatasi("ayristirma", ayrinti)
    return f"{deger[:4]}/{deger[5:]}"


# --- künye ---------------------------------------------------------------------------------------


def _numara_oku(deger: Any, uyarilar: list[str]) -> str | None:
    """Kaynaktaki esas/karar numarası → `"YYYY/N"`; yoksa (metin değil ya da boş) `None`.

    `/` ya da `-` ayırıcısı ve çevresindeki boşluklar tolere edilir (`2019-12345`, `2019 / 12345`). Biçim tutmazsa değer olduğu gibi
    (denetim karakterleri boşluk, boşluklar teke, en çok `NUMARA_AZAMI_KARAKTER`) geçer ve `esas_no_bicimi` uyarısı eklenir:
    öğe atılmaz, adres üretilmez.
    """
    ham = temiz_metin(deger) if isinstance(deger, str) else ""
    if not ham:
        return None
    if eslesme := _NUMARA_KALIBI.fullmatch(ham):
        return f"{eslesme.group(1)}/{eslesme.group(2)}"
    ekle(uyarilar, "esas_no_bicimi")
    return ham[:NUMARA_AZAMI_KARAKTER]


def _daire_oku(oge: dict[str, Any]) -> str | None:
    """Daire/bölüm adı. Aday sırası: `BIRIM_ETIKET_ALANI` (gerçek kayıtta okunabilir ad), sonra `BIRIM_ALANI` (yalnız düz metinse; gerçek kayıtta UUID'dir).

    Her aday metin olmalı, temizlendikten sonra boş olmamalı ve UUID biçiminde OLMAMALIDIR: ilk geçerli aday döner, hiçbiri yoksa `None` (birim UUID'si hiçbir koşulda daire
    diye sunulmaz; ad yoksa kanarya alan kaybı olarak yakalar).
    """
    for alan in (BIRIM_ETIKET_ALANI, BIRIM_ALANI):
        ham = oge.get(alan)
        if not isinstance(ham, str):
            continue
        ad = temiz_metin(ham, AD_AZAMI_KARAKTER)
        if ad and not UUID_KALIBI.fullmatch(ad):
            return ad
    return None


def _kunye(oge: Any, tip: str, uyarilar: list[str]) -> Kunye | None:
    """Tek arama satırından `Kunye`; kurulamıyorsa `None` (öğe atlanır) ve `uyarilar`a gerekçe yazılır.

    Yalnız `KIMLIK_ALANI`, esas/karar numarası alanları, `TARIH_ALANI`, `BIRIM_ETIKET_ALANI` ve `BIRIM_ALANI` okunur: başvuran adı ve başka serbest
    metin alanları hiç okunmaz.
    """
    if not isinstance(oge, dict):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return None
    karar_id = oge.get(KIMLIK_ALANI)
    if not (isinstance(karar_id, str) and KIMLIK_KALIBI.fullmatch(karar_id)):
        ekle(uyarilar, "ayristirma_kaymasi_olasi")  # kimlik güvenli bir belirteç değil: kaynak biçimi kaymış olabilir
        return None
    esas_alani = BIREYSEL_ESAS_ALANI if tip == BIREYSEL else NORM_ESAS_ALANI
    esas_no = _numara_oku(oge.get(esas_alani), uyarilar)
    if esas_no is None:
        ekle(uyarilar, "eksik_esas_no")
        return None
    karar_no = _numara_oku(oge.get(NORM_KARAR_ALANI), uyarilar) if tip == NORM else None  # bireysel sonuçta karar numarası yok
    try:
        karar_tarihi = gun_oku(oge.get(TARIH_ALANI))
    except (ValueError, OverflowError):
        karar_tarihi = None
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
    daire = _daire_oku(oge)
    return Kunye(
        tip="karar",
        kaynak=KAYNAK,
        kimlik=f"{KAYNAK}:{tip}:{karar_id}",
        tur=TUR_ESLEME[tip],
        mahkeme=MAHKEME_ADI,
        daire=daire,
        esas_no=esas_no,
        karar_no=karar_no,
        karar_tarihi=karar_tarihi,
        resmi_link=aym_link(tip, karar_id),
        tr_uri=aym_uri(URI_TIPI[tip], esas_no),  # norm için de esas numarası; biçim bozuksa None
    )


# --- istek ---------------------------------------------------------------------------------------


async def _arama_ucuna_istek(istemci: KaynakIstemcisi, govde: dict[str, Any], islem: str) -> Any:
    """Arama ucuna ham UTF-8 baytlı JSON gövdeyle `POST` atar ve ayrıştırılmış JSON'u döner (tek istek, yeniden deneme yok)."""
    ham = json.dumps(govde, ensure_ascii=False).encode("utf-8")
    yanit = await istemci.istek("POST", ARAMA_URL, data=ham, headers=dict(_JSON_BASLIKLARI), beklenen="json", islem=islem)
    return yanit.json


# --- işlemler ------------------------------------------------------------------------------------


async def ara(
    istemci: KaynakIstemcisi,
    *,
    tip: Tip,
    sorgu: str | None = None,
    basvuru_no: str | None = None,
    esas_no: str | None = None,
    karar_no: str | None = None,
    sayfa: int = ILK_SAYFA,
    boyut: int = VARSAYILAN_BOYUT,
) -> AramaSonucu:
    """AYM kararlarını arar (`POST /api/core/public/search`).

    `tip`: tam olarak `"NormDenetimi"` ya da `"BireyselBasvuru"`. `sorgu` verilirse kırpılır; boş olmayan, ≤ 250 karakterlik
    metin olmalıdır. `basvuru_no` yalnız `BireyselBasvuru` ile; `esas_no` ve `karar_no` yalnız `NormDenetimi` ile verilebilir.
    Numaralar `YYYY/N` ya da `YYYY-N` (boşluk yok) olmalı ve gövdeye `YYYY/N` olarak yazılır. Hiçbiri zorunlu değildir
    (yalnız `tip` ile liste de alınır).

    Sayfalama: `sayfa` ≥ 1 (1 tabanlı), `boyut` ≥ 1. `boyut > AZAMI_BOYUT` kırpılır ve `boyut_kirpildi` uyarısı eklenir.

    Künye (yalnız ölçülmüş alanlardan; başvuran adı okunmaz): `daire = kararVerenBirimLabel` (okunabilir ad; `kararVerenBirim` gerçek kayıtta UUID olduğundan yalnız düz metinse yedektir,
    UUID asla daire olmaz); `esas_no` bireyselde `basvuruNo`, normde
    `esasNo`; `karar_no` yalnız normde `kararNo`; `karar_tarihi` `kararTarihi`'nden ortak gün ayrıştırıcıyla (tarih-saat değeri gün
    kısmına iner); `kimlik = aym:<tip>:<id>`; `tr_uri = tr://aym/<norm|bireysel>/<yil>-<no>` (esas numarasından);
    `resmi_link = aym_link(tip, id)`.

    Uyarılar: `boyut_kirpildi`; `eksik_esas_no` (esas numarası alanı yok ya da boş: öğe atlanır); `esas_no_bicimi` (numara
    `YYYY/N` değil: öğe kalır, `tr_uri` None); `ayristirma_kaymasi_olasi` (kimliği bozuk ya da nesne olmayan öğe: atlanır;
    okunamayan tarih: öğe kalır, `karar_tarihi` None).

    Raises:
        AdaptorHatasi: `ayristirma` (geçersiz girdi — istek atılmaz: `gecersiz_tip`, `gecersiz_sorgu`, `gecersiz_basvuru_no`,
            `gecersiz_esas_no`, `gecersiz_karar_no`, `gecersiz_parametre` (numara alanı tip ile uyumsuz), `gecersiz_sayfalama`;
            yanıt gövdesi nesne değil: `govde_nesne_degil`), `ayristirma_kaymasi`/`data_ya_da_total` (liste sarmalayıcısı ya da `total`
            beklenen biçimde değil) ya da `KaynakIstemcisi` hataları.
    """
    _tip_denetle(tip)
    sorgu = _sorgu_denetle(sorgu)
    basvuru_no = _numara_denetle(basvuru_no, "gecersiz_basvuru_no")
    esas_no = _numara_denetle(esas_no, "gecersiz_esas_no")
    karar_no = _numara_denetle(karar_no, "gecersiz_karar_no")
    if (basvuru_no is not None and tip != BIREYSEL) or ((esas_no is not None or karar_no is not None) and tip != NORM):
        raise AdaptorHatasi("ayristirma", "gecersiz_parametre")
    sayfalama_denetle(sayfa, boyut, ilk_sayfa=ILK_SAYFA)

    uyarilar: list[str] = []
    if boyut > AZAMI_BOYUT:
        boyut = AZAMI_BOYUT
        ekle(uyarilar, "boyut_kirpildi")
    govde: dict[str, Any] = {"kararTipi": tip}
    for ad, deger in (("query", sorgu), ("basvuruNo", basvuru_no), ("esasNo", esas_no), ("kararNo", karar_no)):
        if deger is not None:
            govde[ad] = deger
    govde["page"] = sayfa - ILK_SAYFA + KAYNAK_SAYFA_TABANI
    govde["size"] = boyut

    yanit = await _arama_ucuna_istek(istemci, govde, "ara")
    if not isinstance(yanit, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    liste, toplam = yanit.get(LISTE_ANAHTARI), yanit.get(TOPLAM_ANAHTARI)
    if not isinstance(liste, list) or not tam_sayi_mi(toplam) or toplam < 0:
        raise AdaptorHatasi("ayristirma_kaymasi", "data_ya_da_total")  # kanarya biçim kaymasını bu sebepten anlar (Yargıtay ile aynı)
    ogeler = [kunye for oge in liste if (kunye := _kunye(oge, tip, uyarilar)) is not None]
    return AramaSonucu(ogeler=ogeler, toplam=toplam, uyarilar=uyarilar)


def kimlik_ayni_mi(donen: Any, istenen: str) -> bool:
    """Yanıt öğesinin `id`'si istenen kimlikle aynı mı? TAM eşitlik (`==`); büyük/küçük harf katlaması yoktur.

    Tek istisna: iki taraf da kanonik UUID metniyse (`UUID_KALIBI`) harf büyüklüğü fark etmez (UUID onaltılık rakamları harf
    duyarsızdır: RFC 9562). `KIMLIK_KALIBI` UUID olmayan belirteçlere de izin verir (norm denetimi kimlikleri ölçülmedi); onlar
    harf duyarlı olabilir, katlanırsa iki ayrı kayıt birbirine karışırdı. `id` metin değilse (yok, sayı, `None`) aynı değildir.
    """
    if not isinstance(donen, str):
        return False
    if donen == istenen:
        return True
    return bool(UUID_KALIBI.fullmatch(donen) and UUID_KALIBI.fullmatch(istenen) and donen.lower() == istenen.lower())


async def getir(istemci: KaynakIstemcisi, *, tip: Tip, uuid: str) -> Belge:
    """Bir kararın metnini getirir (aynı uç, gövde `{"kararTipi", "id", "page", "size": 1}`). `uuid` bir aramadan gelen karar `id`'sidir.

    Metin `data[0].icerik`'tedir (HTML, entity'li): yalnız `html_metne_asenkron` ile `metin` olur (`mime="text/html"`); ayrıştırıcı
    entity'leri bir kez çözer, `html.unescape` ayrıca uygulanmaz (modül notu: çift çözme kaçışlı düz metni etikete çevirirdi).
    `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` `icerik`'in ÖZGÜN UTF-8 baytları üzerindendir.
    `Belge.kunye` None'dır: künyeyi kapı önbellekten doldurur (Task 14).

    Yanıt tam olarak bir öğe içermelidir ve öğenin `id`'si istenen `uuid` ile AYNI olmalıdır (`kimlik_ayni_mi`: tam eşitlik; yalnız
    iki taraf da kanonik UUID ise büyük/küçük harf farkı tolere edilir); aksi halde başka bir kararın metni verilmez. Kimlik, metne
    bakılmadan önce denetlenir.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_tip`, `gecersiz_kimlik` (istek atılmaz); `ayristirma`/`govde_nesne_degil`,
            `ayristirma_kaymasi`/`data_anahtari` (`data` liste değil), `ayristirma`/`metin_yok` (liste boş ya da tek öğe değil,
            öğe nesne değil, `icerik` yok ya da boş), `kimlik_uyusmazligi` (öğenin `id`'si yok ya da istenenden farklı), `icerik_tipi` (metin değil), `icerik_kodlama`
            (UTF-8'e kodlanamayan vekil karakter), `bos_metin` (HTML'den metin çıkmadı), `html_cok_buyuk`
            (HTML `kodlama.HTML_AZAMI_KARAKTER`'i aşıyor); `KaynakIstemcisi` hataları.
    """
    _tip_denetle(tip)
    kimlik_denetle(uuid, KIMLIK_KALIBI)
    yanit = await _arama_ucuna_istek(
        istemci, {"kararTipi": tip, "id": uuid, "page": KAYNAK_SAYFA_TABANI, "size": 1}, "getir"
    )
    if not isinstance(yanit, dict):
        raise AdaptorHatasi("ayristirma", "govde_nesne_degil")
    liste = yanit.get(DETAY_LISTE_ANAHTARI)
    if not isinstance(liste, list):
        raise AdaptorHatasi("ayristirma_kaymasi", "data_anahtari")
    if len(liste) != 1 or not isinstance(liste[0], dict):
        raise AdaptorHatasi("ayristirma", "metin_yok")
    oge = liste[0]
    if not kimlik_ayni_mi(oge.get(KIMLIK_ALANI), uuid):  # başka kararın metni asla dönmez
        raise AdaptorHatasi("ayristirma", "kimlik_uyusmazligi")
    icerik = oge.get(ICERIK_ALANI)
    if icerik is None or (isinstance(icerik, str) and not icerik.strip()):
        raise AdaptorHatasi("ayristirma", "metin_yok")
    if not isinstance(icerik, str):
        raise AdaptorHatasi("ayristirma", "icerik_tipi")
    try:
        ham = icerik.encode("utf-8")
    except UnicodeEncodeError:  # JSON'daki yalnız vekil (surrogate) karakter: geçerli bir metin değil
        raise AdaptorHatasi("ayristirma", "icerik_kodlama") from None
    metin = await html_metne_asenkron(icerik)
    if not metin.strip():
        raise AdaptorHatasi("ayristirma", "bos_metin")
    return belge_kur(ham, "text/html", metin)


async def kanarya(istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu:
    """Manifestteki kanarya gövdesiyle `ara`'yı çağırır (`govde` değişmez)."""
    return await ara(istemci, **govde)


islemler = {
    "ara": ara,
    "getir": getir,
}

kayit.kaydet(sys.modules[__name__])
