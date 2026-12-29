"""Resmî Gazete adaptörü (Task 9): statik fihrist sayfaları ve kalem (HTM/PDF) metinleri.

Uçlar (`sources/resmi_gazete.yaml`, kova `cumhurbaskanligi`: 1 istek / 3 sn; mevzuat.gov.tr ile ORTAK kova; hepsi `GET`):

- `fihrist(gun, mukerrer=None)`: `/eskiler/YYYY/MM/YYYYMMDD.htm` (`mukerrer=n` verilirse `/eskiler/YYYY/MM/YYYYMMDDM<n>.htm`, o
  mükerrer sayının fihrist sayfası) → `AramaSonucu` (`RGKalemi` listesi). Çağrı başına tam OLARAK BİR istek atar.
- `kalem_getir(url)`: `fihrist` sonucundaki bir kalemin adresi → `Belge` (HTM: `html_metne`, PDF: `pdf_metne`). Künyesizdir.
- `kanarya`: manifestteki kanarya gövdesiyle `fihrist`.

Adaptör yeniden denemez, uyumaz ve `AdaptorHatasi`'yı yutmaz: hız, devre kesici, User-Agent, host izin listesi ve yönlendirme
`KaynakIstemcisi`'ndedir. Modül kendisi `Adaptor` yapısına uyar (`kimlik`, `islemler`, `kanarya`) ve import anında
`kayit.kaydet` ile kaydolur. Günlük yazılmaz. Kaynaktan bağımsız yardımcılar `_ortak.py`'dedir.

İstek disiplini: bu kaynak, geliştirici IP'sini bir kez engellemiş Cumhurbaşkanlığı WAF'ının arkasındadır (ölçüm raporu, 4. tur).
Bu yüzden her girdi KAYNAĞA GİTMEDEN doğrulanır (gelecekteki gün, 1920 öncesi gün, kalem adresi biçimi), fihrist tek istektir ve
fihristteki bağlantılar yalnız sayfanın kendi günü ve `/eskiler/` ağacı ile sınırlıdır. Ana sayfa reCAPTCHA'lıdır ve kullanılmaz.

Ölçülmüş kurallar (docs/olcum/2026-12-19-tr-f12-olcumu.md, Resmî Gazete bölümü):

- Fihrist `text/html`'dir, başlıkta charset yoktur, baytlar windows-1254'tür (UTF-8 ile çözünce 216 bozuk karakter): çözme
  `KaynakIstemcisi`'nde bayttan yapılır (`baytlari_coz`); `<meta>` ve başlık beyanı yalnız ipucudur.
- Bağlantı deseni: HTM kalemleri `YYYYMMDD-N.htm` (`sira = N`), günün PDF'i `YYYYMMDD.pdf` (`sira = 0`, `bicim = pdf`), mükerrer
  kalemler `M<n>` taşır (`20230508M1…`). Site büyük `M` yazar (27 Aralık 2026, canlı); `M` harfi ve uzantı yine de harf boyu ayırmadan tanınır.

Fihrist eşlemesi (karar; bu turun kuralı): `<a href>` değerleri fihrist adresine göre çözülür ve yalnız şunlar kalır: adres
`www.resmigazete.gov.tr/eskiler/YYYY/AA/` altında (yüzde kodlamasız, kullanıcı bilgisiz; sorgu ve parça atılır; `www`suz konak, varsayılan
port ve dizinin harf boyu aynı adres sayılır),
son yol parçası TAM OLARAK `YYYYMMDD[M<n>][-<N>].(htm|pdf)` ve `YYYYMMDD` istenen gün. Kalem adresi sorgu ve parçadan arınmış,
`https` olarak kurulur (yani `kalem_getir`in kabul ettiği kalıptadır). `-N` taşıyan HTM ya da PDF → `sira = N`; `-N` taşımayan PDF → `sira = 0`;
ilgisiz bağlantı (gün fihristinin kendisi `YYYYMMDD.htm`, başka günler, ana sayfa, dış bağlantılar, `javascript:`) yok sayılır.
Günün dizininde, adı `YYYYMMDD` ile başlayan ama bu biçime girmeyen bağlantı (`.html`, `.docx`, `-2-1.htm`, `M0`, `-0`: `sira = 0` günün
PDF'ine ayrılmıştır) ilgisiz sayılmaz: listeye giremeyen bir kalem olabilir. Farklı dosya sayısı `okunamayan_satir`a,
ilk beşinin adı `okunamayan_adlar`a, `ayristirma_kaymasi_olasi` uyarılara yazılır (`_okunamayan_dosya`). Sıra numarası listedeki bir kalemin
olan dosya (`-1-1.pdf`, `-1.zip`) o kalemin ekidir, eksik sayılmaz (`_eksik_kalem_adlari`; ek dosyalı gerçek bir günle ölçülmedi). (mukerrer, sira, bicim) tekilleştirilir ve (mukerrer ya da 0, sira) ile
sıralanır. `kimlik = rg:<YYYYMMDD>[M<n>]-<sira>`; `resmi_link` kalemin kendi adresidir. Başlık bağlantı metnidir (baştaki `––` çizgisi atılır,
boşluklar teke, en çok 500 karakter); boşsa deterministik bir yer tutucu yazılır. Hiç kalem çıkmazsa (200 yanıtta) `ayristirma_kaymasi`: bir günün
fihristi her zaman vardır, bağlantı yoksa biçim kaymıştır. `http_404` olduğu gibi geçer.

Mükerrer sayılar (ölçüm: `YYYYMMDDM<n>.htm`, `-N`'siz, kalem değil, o mükerrer sayının KENDİ fihrist sayfasıdır). Tek istek kuralı
korunarak şöyle ele alınır:

- Günün normal fihristinde böyle bir bağlantı (aynı gün, `M<n>`, `-N`'siz HTM) varsa o sayfa İSTENMEZ; sonuca `mukerrer_sayi_var:<n>`
  uyarısı (her `n` için bir kez, `n` artan sırayla, en çok `MUKERRER_UYARI_TAVANI` = 20 sayı) eklenir: çağıran gerekirse
  `fihrist(gun, mukerrer=n)` ile ayrıca (kendi isteğiyle) sorar. Gün sayfasında doğrudan listelenen mükerrer kalem bağlantıları
  (`M<n>-<N>.htm`, `M<n>.pdf`) yine kalem olarak listelenir. Sayfada HİÇ kalem yok ama mükerrer fihristi bağlantısı varsa sonuç boş
  döndürülmez ve biçim kayması da sayılmaz: `AdaptorHatasi("ayristirma", "yalniz_mukerrer_fihristi:<n1,n2,…>")` (artan, en çok 20 sayı;
  en uzun hâli 164 karakter, `AYRINTI_AZAMI_KARAKTER` = 200 içindedir). Tek ayrık: okunamayan bağlantı da varsa gün «yalnız mükerrer»
  denemez; kalemsiz sonuç, mükerrer uyarıları ve `okunamayan_satir` ile döner, çağıran onu «kalem yok» saymaz.
- `mukerrer=n` verilirse (≥ 1 tamsayı; bool, metin, 0 ve negatif `gecersiz_mukerrer`, kaynağa gitmeden) yalnız o mükerrer sayının
  fihristi (`YYYYMMDDM<n>.htm`) istenir ve yalnız mükerrer numarası `n` olan bağlantılar kalır (`mukerrer=n`); başka mükerrer sayılar ve
  normal gün kalemleri atılır, uyarı üretilmez. 200 yanıtta kalem çıkmazsa yine `ayristirma_kaymasi`.

İş sınırları (düşman ya da bozuk sayfa): bir sayfadan en çok `FIHRIST_BAGLANTI_TAVANI` = 2000 EŞLEŞEN bağlantı işlenir (yinelenenler
dahil; ilgisiz bağlantılar sayılmaz). Çıkarım (`html_baglantilari_sinirli_asenkron`) süzgeçlidir: eşleşmeyen bağlantının metni
çıkarılmaz, tavan aşılınca döngü biter ve bütün bağlantıların listesi kurulmaz. Tavan aşılırsa ilk 2000 bağlantı işlenir ve sonuca
`sonuc_tavani_kesildi` yazılır; 20'den çok farklı mükerrer fihristi sayısı varsa en küçük 20'si uyarı olur ve yine
`sonuc_tavani_kesildi` yazılır (atlanan sayı uyarısız kalmasın).

DOĞRULANMADI (Task 3 Step 7 canlı ölçümü; Cumhurbaşkanlığı IP engeli kalkınca):

- Mükerrer sayının fihrist sayfasının (`YYYYMMDDM<n>.htm`) içeriği: kalem bağlantılarının `YYYYMMDDM<n>-<N>.htm` ve `YYYYMMDDM<n>.pdf`
  biçimlerinde olduğu normal gün fihristiyle aynı desenden varsayıldı. Gün sayfasında doğrudan listelenip listelenmedikleri ölçülmedi.
- Fihristteki bağlantıların göreli mi mutlak mı olduğu (ikisi de desteklenir; mutlak `http://` aynı host/yol için `https`'e yazılır).
"""

import re
import sys
from datetime import date
from typing import Any, NamedTuple
from urllib.parse import urljoin, urlsplit

from hukuk_tr import kayit
from hukuk_tr.adaptorler._ortak import AYRINTI_AZAMI_KARAKTER, belge_kur, ekle, tam_sayi_mi, tarih_coz, temiz_metin
from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.kodlama import html_baglantilari_sinirli_asenkron, html_metne_asenkron
from hukuk_tr.pdf import pdf_metne
from hukuk_tr.saat import bugun
from hukuk_tr.truri import rg_uri
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, RGKalemi

KAYNAK = "resmi_gazete"
kimlik = KAYNAK  # `Adaptor` yapısı

HOST = "www.resmigazete.gov.tr"
TABAN_URL = f"https://{HOST}"
_KONAKLAR = frozenset({HOST, "resmigazete.gov.tr"})
"""Bağlantıda aynı site sayılan konaklar (`_site_mi`); kalem adresi hep `HOST` ile kurulur."""
_VARSAYILAN_PORT = {"http": ":80", "https": ":443"}
ESKILER_YOLU = "/eskiler"
ILK_GUN = date(1920, 1, 1)
"""Resmî Gazete'nin ilk günü 1920'dir; bundan önceki günler kaynağa gitmeden `gecersiz_tarih` olur."""
BASLIK_AZAMI_KARAKTER = 500
# Fihrist her kalemin önüne `––` koyar: başlığın parçası değildir.
BASLIK_CIZGISI = re.compile(r"^[\s–—-]+")
MUKERRER_EN_COK = 999_999
"""`mukerrer` üst sınırı: `DOSYA_KALIBI` `M<n>` için en çok 6 hane kabul eder; daha büyük sayının bağlantıları hiçbir zaman eşleşmezdi."""
MUKERRER_UYARI_ONEKI = "mukerrer_sayi_var:"
"""`mukerrer_sayi_var:<n>` uyarısının öneki (`zarf.BILINEN_UYARI_ONEKLERI` ile üç tarafta kayıtlıdır)."""
FIHRIST_BAGLANTI_TAVANI = 2000
"""Bir fihrist sayfasından işlenen en çok EŞLEŞEN bağlantı (kalem ya da mükerrer fihristi bağlantısı; yinelenenler dahil). Gerçek bir
gün en çok birkaç yüz bağlantı taşır; tavan, düşman bir sayfanın iş yükünü ve sonuç boyutunu sınırlar. Aşılırsa çıkarım orada biter ve
sonuca `sonuc_tavani_kesildi` yazılır."""
MUKERRER_UYARI_TAVANI = 20
"""Bir fihrist çağrısında yazılan en çok `mukerrer_sayi_var:<n>` uyarısı (en küçük 20 sayı); ya da `yalniz_mukerrer_fihristi:` hata
ayrıntısındaki en çok sayı. Fazlası atlanırsa sonuca `sonuc_tavani_kesildi` yazılır (hatada işaret taşınamaz)."""

DOSYA_KALIBI = re.compile(r"([0-9]{8})(?:[Mm]([0-9]{1,6}))?(?:-([0-9]{1,6}))?\.([Hh][Tt][Mm]|[Pp][Dd][Ff])")
"""Bir kalemin dosya adı: `YYYYMMDD[M<n>][-<N>].(htm|pdf)` (ASCII rakam; `M` ve uzantı harf boyu ayırmaz; tam eşleşme). Gruplar: gün, mükerrer, sıra, biçim.
`M<n>` ve `-<N>` en çok 6 hanedir: gerçek değerler tek-iki hanedir; sınır, çok uzun rakam dizisinin `int()` sınırına takılmasını önler."""
URL_KALIBI = re.compile(
    r"https://www\.resmigazete\.gov\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])"
)
"""`kalem_getir` girdisi: tam eşleşme; sorgu, parça, kullanıcı bilgisi, bağlantı noktası, `..` ve yüzde kodlaması kalıba uymaz.
Gruplar: yıl, ay, gün (`YYYYMMDD`)."""
_EK_KALIBI = re.compile(r"[0-9]{8}(?:[Mm]([0-9]{1,6}))?-([0-9]{1,6})[-_.]")
"""Bir kalemin sıra numarasıyla başlayan ad: `YYYYMMDD[M<n>]-<N>` ve ardından `-`, `_` ya da `.`. Gruplar: mükerrer, sıra."""
_GORSEL_KALIBI = re.compile(r"[0-9]{8}(?:M[0-9]{1,6})?_(?:dosyalar|files)/[^/]+\.(?:jpe?g|png|gif|bmp)", re.ASCII | re.IGNORECASE)
"""Sayfanın kendi görsellerinin klasörü: kalem değildir."""
_OKUNAMAYAN_AD_AZAMI = 5
_OKUNAMAYAN_AD_KARAKTER = 80
"""`okunamayan_adlar`: en çok beş ad, her biri en çok 80 karakter."""
_KONTROL_KARAKTERI = re.compile(r"[\x00-\x20\x7f]")
_KONTROL_KARAKTERLERI = re.compile(r"[\x00-\x20\x7f]+")


# --- adresler ------------------------------------------------------------------------------------


def fihrist_url(gun: date, mukerrer: int | None = None) -> str:
    """Bir günün fihrist sayfası: `https://www.resmigazete.gov.tr/eskiler/YYYY/AA/YYYYAAGG.htm`; `mukerrer=n` ise o mükerrer sayının
    fihrist sayfası `…/YYYYAAGGM<n>.htm`."""
    ek = f"M{mukerrer}" if mukerrer is not None else ""
    return f"{TABAN_URL}{ESKILER_YOLU}/{gun:%Y}/{gun:%m}/{gun:%Y%m%d}{ek}.htm"


def _gun_aralikta_mi(gun: date) -> bool:
    """`ILK_GUN` ≤ gün ≤ bugün (İstanbul). Kaynakta olmayan günler için istek atılmaz (WAF'a gereksiz yük)."""
    return ILK_GUN <= gun <= bugun()


# --- fihrist -------------------------------------------------------------------------------------


def _yer_tutucu_baslik(tarih: date, mukerrer: int | None, sira: int) -> str:
    """Bağlantı metni boşken yazılan deterministik başlık (kaynaktan gelen bir başlık değildir)."""
    mukerrer_metni = f" mükerrer {mukerrer}" if mukerrer is not None else ""
    ek = " PDF" if sira == 0 else f" sayfa {sira}"
    return f"Resmî Gazete {tarih.isoformat()}{mukerrer_metni}{ek}"


def _site_mi(scheme: str, netloc: str) -> bool:
    """Adres Resmî Gazete sitesinde mi: `www`lu ya da `www`suz konak, istenirse şemanın varsayılan portuyla. Başka port ve kullanıcı bilgisi elenir."""
    port = _VARSAYILAN_PORT.get(scheme)
    return port is not None and netloc.lower().removesuffix(port) in _KONAKLAR


def _dosya_adi(href: str, fihrist_adresi: str, gun: date) -> str | None:
    """`href`'i fihrist adresine göre çözer; adres Resmî Gazete sitesinde (`_site_mi`) ve istenen günün `/eskiler/YYYY/AA/` dizininde
    (harf boyu ayırmadan) ise yolun dizin sonrası kalanı (dosya adı adayı), değilse `None` (bağlantı yok sayılır). Sorgu (`?...`) ve parça (`#...`) atılır:
    kalem adresi her zaman bunlardan arınmış kurulur (`kalem_getir` sorgulu adres kabul etmez)."""
    if _KONTROL_KARAKTERI.search(href):
        return None
    try:
        parca = urlsplit(urljoin(fihrist_adresi, href))
    except ValueError:  # bozuk adres (ör. kapanmayan IPv6 köşeli parantezi)
        return None
    dizin = f"{ESKILER_YOLU}/{gun:%Y}/{gun:%m}/"
    if not _site_mi(parca.scheme, parca.netloc) or parca.path[: len(dizin)].lower() != dizin:
        return None
    return parca.path[len(dizin) :]  # yüzde kodlaması ve `/` içeren artık `DOSYA_KALIBI`'na uymaz


class _Baglanti(NamedTuple):
    """Fihristteki eşleşen bir bağlantı: `fihrist_mi` ise `YYYYMMDDM<n>.htm` (mükerrer sayının fihristi, kalem değil)."""

    fihrist_mi: bool
    dosya: str
    mukerrer: int | None
    sira: int
    bicim: str


def _baglanti_coz(href: str, fihrist_adresi: str, gun: date, hedef_mukerrer: int | None) -> _Baglanti | None:
    """Bir `href`'i sınıflar; ilgisizse `None`. `hedef_mukerrer` verilmişse (mükerrer sayının fihristi) yalnız o sayının kalemleri
    eşleşir (mükerrer fihristi bağlantıları, başka sayılar ve normal gün kalemleri ilgisizdir); verilmemişse bütün kalemler ve aynı
    günün mükerrer fihristi bağlantıları eşleşir."""
    dosya = _dosya_adi(href, fihrist_adresi, gun)
    eslesme = DOSYA_KALIBI.fullmatch(dosya) if dosya is not None else None
    if dosya is None or eslesme is None or eslesme.group(1) != f"{gun:%Y%m%d}":
        return None
    _, mukerrer_metni, sira_metni, bicim = eslesme.groups()
    bicim = bicim.lower()
    mukerrer = int(mukerrer_metni) if mukerrer_metni is not None else None
    if mukerrer == 0:
        return None
    if bicim == "htm" and sira_metni is None and mukerrer is not None:  # `YYYYMMDDM<n>.htm`: kalem değil, mükerrer fihristi
        return _Baglanti(True, dosya, mukerrer, 0, bicim) if hedef_mukerrer is None else None
    if hedef_mukerrer is not None and mukerrer != hedef_mukerrer:
        return None
    sira = int(sira_metni) if sira_metni is not None else 0
    if sira < 1 and (bicim == "htm" or sira_metni is not None):  # `-N` yok (gün fihristinin kendisi) ya da `-0` (günün PDF'inindir): kalem değil
        return None
    return _Baglanti(False, dosya, mukerrer, sira, bicim)


def _okunamayan_dosya(href: str, fihrist_adresi: str, gun: date) -> tuple[str, str] | None:
    """`_baglanti_coz`un almadığı bir `href` günün dizininde, adı istenen günün sekiz hanesiyle başlayan ama tanınmayan bir dosyayı
    gösteriyorsa `(ad, dosya)`, değilse `None`. Günün ve mükerrer sayıların fihristi, başka sayının kalemi ve sayfanın görselleri tanınır.
    Adresin içindeki boşluk ve satır sonu atılıp bakılır (tarayıcı satır sonunu atar): o bağlantı da listeye girmemiştir; `ad` onları
    `%20` gibi gösterir."""
    gun_metni = f"{gun:%Y%m%d}"
    temiz = _KONTROL_KARAKTERLERI.sub("", href)
    if gun_metni not in temiz:  # ucuz eleme: ilgisiz bağlantının adresi çözülmez
        return None
    dosya = _dosya_adi(temiz, fihrist_adresi, gun)
    if dosya is None or not dosya.startswith(gun_metni) or _GORSEL_KALIBI.fullmatch(dosya):
        return None
    if temiz != href:
        kodlu = _KONTROL_KARAKTERI.sub(lambda e: f"%{ord(e.group()):02X}", href)
        return _dosya_adi(kodlu, fihrist_adresi, gun) or dosya, dosya
    eslesme = DOSYA_KALIBI.fullmatch(dosya)
    taninan = eslesme is not None and int(eslesme.group(2) or 1) > 0 and int(eslesme.group(3) or 1) > 0
    return None if taninan else (dosya, dosya)


def _nota_giren_ad(ad: str) -> str:
    """Sayfanın yazdığı ad, ajanın okuduğu nota girer: yalnız dosya adı karakterleri kalır; `//` ve `www.` da bozulur ki ad bağlantıya
    dönüşmesin."""
    ad = re.sub(r"/{2,}", "_", re.sub(r"[^A-Za-z0-9._%/-]", "_", ad))
    return re.sub(r"(www)\.", r"\1_", ad, flags=re.IGNORECASE)[:_OKUNAMAYAN_AD_KARAKTER]


def _eksik_kalem_adlari(okunamayan: dict[str, str], kalemler: list[RGKalemi], hedef_mukerrer: int | None) -> list[str]:
    """Okunamayan bağlantılardan (`ad` → dosya) listede eksik bir kalem olabileceklerin adı, sayfadaki sırayla. Sıra numarası listedeki bir
    kalemin olan dosya o kalemin ekidir (`-1-1.pdf`), mükerrer fihristinde başka sayının dosyası da ilgisizdir: ikisi de eksik değildir.
    Üst kalemi listede olmayan ek sayılır (`-2.htm` yerine `-2-1.htm` yazılmış olabilir)."""
    listede = {(k.mukerrer, k.sira) for k in kalemler if k.sira > 0}

    def eksik_mi(dosya: str) -> bool:
        ust = _EK_KALIBI.match(dosya)
        if ust is None:
            return True
        mukerrer = int(ust.group(1)) if ust.group(1) is not None else None
        return hedef_mukerrer in (None, mukerrer) and (mukerrer, int(ust.group(2))) not in listede

    return [_nota_giren_ad(ad) for ad, dosya in okunamayan.items() if eksik_mi(dosya)]


def _kalemleri_ayikla(baglantilar: list[tuple[str, str]], gun: date, hedef_mukerrer: int | None = None) -> tuple[list[RGKalemi], list[int]]:
    """`(kalemler, mükerrer_fihristleri)`. `hedef_mukerrer` verilmişse (mükerrer sayının fihristi) yalnız o sayıya ait bağlantılar kalır;
    verilmemişse (normal gün fihristi) bütün kalemler kalır ve gün sayfasının işaret ettiği mükerrer fihrist sayfalarının (`YYYYMMDDM<n>.htm`)
    sayıları artan sırada ve tekil döner (sayfalar istenmez; uyarı/hata kararı çağıranındır, tavan dahil)."""
    fihrist_adresi = fihrist_url(gun, hedef_mukerrer)
    gun_metni = f"{gun:%Y%m%d}"
    mukerrer_fihristleri: set[int] = set()
    secilen: dict[tuple[int | None, int, str], tuple[str, str]] = {}  # (mükerrer, sıra, biçim) → (dosya, başlık)
    for href, metin in baglantilar:
        baglanti = _baglanti_coz(href, fihrist_adresi, gun, hedef_mukerrer)
        if baglanti is None:
            continue
        if baglanti.fihrist_mi:
            if baglanti.mukerrer is not None:
                mukerrer_fihristleri.add(baglanti.mukerrer)
            continue
        anahtar = (baglanti.mukerrer, baglanti.sira, baglanti.bicim)
        baslik = temiz_metin(BASLIK_CIZGISI.sub("", metin), BASLIK_AZAMI_KARAKTER)
        onceki = secilen.get(anahtar)
        if onceki is None or (not onceki[1] and baslik):  # tekrar eden bağlantı: ilki kalır, boş başlık sonrakiyle dolar
            secilen[anahtar] = (baglanti.dosya, baslik)

    kalemler = []
    # aynı sıranın hem HTM'i hem PDF'i varsa HTM kalır: kimlik ve `tr://` adresi biçim taşımaz
    secilen = {a: d for a, d in secilen.items() if a[2] == "htm" or (a[0], a[1], "htm") not in secilen}
    for (mukerrer, sira, bicim), (dosya, baslik) in sorted(secilen.items(), key=lambda oge: (oge[0][0] or 0, oge[0][1], oge[0][2])):
        url = f"{TABAN_URL}{ESKILER_YOLU}/{gun:%Y}/{gun:%m}/{dosya}"
        kalemler.append(
            RGKalemi(
                tip="rg",
                kaynak=KAYNAK,
                kimlik=f"rg:{gun_metni}{f'M{mukerrer}' if mukerrer is not None else ''}-{sira}",
                tarih=gun,
                mukerrer=mukerrer,
                sira=sira,
                baslik=baslik or _yer_tutucu_baslik(gun, mukerrer, sira),
                url=url,
                bicim=bicim,
                resmi_link=url,
                tr_uri=rg_uri(gun, mukerrer, sira),
            )
        )
    return kalemler, sorted(mukerrer_fihristleri)


def _mukerrer_denetle(mukerrer: Any) -> int | None:
    """`None` ya da 1–`MUKERRER_EN_COK` tamsayı (bool, float, metin değil); aksi halde `ayristirma`/`gecersiz_mukerrer`."""
    if mukerrer is not None and not (tam_sayi_mi(mukerrer) and 1 <= mukerrer <= MUKERRER_EN_COK):
        raise AdaptorHatasi("ayristirma", "gecersiz_mukerrer")
    return mukerrer


async def fihrist(istemci: KaynakIstemcisi, *, gun: date | str, mukerrer: int | None = None) -> AramaSonucu:
    """Bir günün Resmî Gazete kalemlerini listeler. Çağrı başına tam olarak BİR istek atılır.

    `mukerrer` verilmezse günün normal fihristi (`/eskiler/YYYY/AA/YYYYAAGG.htm`) istenir. Sayfa aynı güne ait `YYYYAAGGM<n>.htm`
    (mükerrer sayının kendi fihrist sayfası) bağlantıları taşıyorsa o sayfalar İSTENMEZ; sonucun `uyarilar` listesine her `n` için bir
    kez `mukerrer_sayi_var:<n>` yazılır (`n` artan sırayla, en çok `MUKERRER_UYARI_TAVANI` = 20; fazlası için `sonuc_tavani_kesildi`):
    çağıran gerekirse `fihrist(gun, mukerrer=n)` ile ayrıca sorar. Sayfada kalem yoksa ama mükerrer fihristi bağlantısı varsa boş sonuç
    döndürülmez: `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>` hatası verilir. Tek ayrık: okunamayan bağlantı da varsa kalemsiz sonuç
    döner (mükerrer uyarıları, `okunamayan_satir`): çağıran onu «kalem yok» saymaz.

    `mukerrer=n` (≥ 1 tamsayı; ≤ 999 999) verilirse `/eskiler/YYYY/AA/YYYYAAGGM<n>.htm` istenir ve yalnız mükerrer numarası `n` olan
    kalemler (`RGKalemi.mukerrer = n`) döner; bu çağrı mükerrer uyarısı üretmez.

    `gun` `date` ya da `YYYY-AA-GG` metnidir (işçi gövdesinde tarihler metindir). İstanbul'da bugünden sonraki ve 1920-01-01'den
    önceki günler kaynağa gidilmeden reddedilir. Fihrist baytlardan çözülür (windows-1254); bağlantılar ve eşleme modül notundadır.
    Sonuç (mukerrer ya da 0, sira) ile sıralıdır; `toplam` döndürülen kalem sayısıdır (sayfalama yoktur). Bir sayfadan en çok
    `FIHRIST_BAGLANTI_TAVANI` = 2000 eşleşen bağlantı işlenir; aşılırsa ilk 2000'i işlenir ve `sonuc_tavani_kesildi` yazılır. Günün
    dizininde okunamayan bağlantı varsa `okunamayan_satir`, `okunamayan_adlar` ve `ayristirma_kaymasi_olasi`: listede bulunmayan kalem «yok» sayılmaz.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_tarih` (boş, biçimi bozuk, gelecekte ya da 1920 öncesi gün) ve
            `ayristirma`/`gecersiz_mukerrer` (0, negatif, bool, metin, float, çok büyük sayı) — ikisinde de istek atılmaz;
            `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>` (günün sayfasında kalem yok, yalnız mükerrer sayıların fihristlerine
            bağlantı var; sayılar artan, en çok 20; çağıran `mukerrer=n` ile sorabilir);
            `ayristirma_kaymasi`/`fihrist_kalemi_yok` (200 yanıt, kalem de mükerrer fihristi bağlantısı da yok; ya da `mukerrer=n`
            çağrısında o sayıya ait kalem yok; okunamayan bağlantı varsa ardından `:<ad>,<ad>…`);
            `ayristirma`/`html_cok_buyuk`; `http_404` ve öteki `KaynakIstemcisi` hataları olduğu gibi geçer.
    """
    tarih = tarih_coz(gun)
    if tarih is None or not _gun_aralikta_mi(tarih):
        raise AdaptorHatasi("ayristirma", "gecersiz_tarih")
    mukerrer = _mukerrer_denetle(mukerrer)
    fihrist_adresi = fihrist_url(tarih, mukerrer)
    yanit = await istemci.istek("GET", fihrist_adresi, beklenen="html", islem="fihrist", yonlendirme_azami=0)

    okunamayan: dict[str, str] = {}

    def eslesen(href: str) -> bool:
        if _baglanti_coz(href, fihrist_adresi, tarih, mukerrer) is not None:
            return True
        dosya = _okunamayan_dosya(href, fihrist_adresi, tarih)
        if dosya is not None and len(okunamayan) < FIHRIST_BAGLANTI_TAVANI:
            okunamayan[dosya[0]] = dosya[1]
        return False

    # Çıkarım süzgeçli ve tavanlıdır: ilgisiz bağlantıların metni çıkarılmaz, tavan aşılınca döngü biter (bütün bağlantı listesi kurulmaz).
    baglantilar, kesildi = await html_baglantilari_sinirli_asenkron(yanit.metin, eslesen, FIHRIST_BAGLANTI_TAVANI)
    kalemler, mukerrer_fihristleri = _kalemleri_ayikla(baglantilar, tarih, mukerrer)
    sayilar = mukerrer_fihristleri[:MUKERRER_UYARI_TAVANI]  # en küçük `MUKERRER_UYARI_TAVANI` sayı, artan sırada
    eksikler = _eksik_kalem_adlari(okunamayan, kalemler, mukerrer)
    adlar = eksikler[:_OKUNAMAYAN_AD_AZAMI]
    if not kalemler:
        if not sayilar:
            raise AdaptorHatasi("ayristirma_kaymasi", ":".join(["fihrist_kalemi_yok", *([",".join(adlar)] if adlar else [])])[:AYRINTI_AZAMI_KARAKTER])
        if not adlar:  # gün sayfası yalnız mükerrer sayıların fihristlerine bağlanıyor: biçim kayması değil, kalemler başka sayfalarda
            raise AdaptorHatasi("ayristirma", f"yalniz_mukerrer_fihristi:{','.join(map(str, sayilar))}")
    uyarilar = [f"{MUKERRER_UYARI_ONEKI}{n}" for n in sayilar]
    if kesildi or len(mukerrer_fihristleri) > len(sayilar):  # bağlantı tavanı aşıldı ya da bazı mükerrer sayıları uyarıya sığmadı
        ekle(uyarilar, "sonuc_tavani_kesildi")
    if eksikler:
        ekle(uyarilar, "ayristirma_kaymasi_olasi")
        return AramaSonucu(ogeler=kalemler, toplam=len(kalemler), uyarilar=uyarilar, okunamayan_satir=len(eksikler), okunamayan_adlar=adlar)
    return AramaSonucu(ogeler=kalemler, toplam=len(kalemler), uyarilar=uyarilar)


# --- kalem metni ---------------------------------------------------------------------------------


def _url_denetle(url: Any) -> str:
    """`kalem_getir` adresini kaynağa gitmeden denetler; biçimi (`htm`/`pdf`) döner.

    Adres `URL_KALIBI`'na tam uymalı, dizin yılı/ayı dosya gününün yılı/ayı olmalı, gün takvimde var olmalı ve
    `ILK_GUN` ≤ gün ≤ bugün (İstanbul) olmalıdır.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_url`.
    """
    eslesme = URL_KALIBI.fullmatch(url) if isinstance(url, str) else None
    if eslesme is None:
        raise AdaptorHatasi("ayristirma", "gecersiz_url")
    yil, ay, gun_metni = eslesme.groups()
    try:
        gun = date(int(yil), int(ay), int(gun_metni[6:]))
    except ValueError:
        raise AdaptorHatasi("ayristirma", "gecersiz_url") from None
    if gun_metni[:6] != yil + ay or not _gun_aralikta_mi(gun):
        raise AdaptorHatasi("ayristirma", "gecersiz_url")
    return "pdf" if url.lower().endswith(".pdf") else "htm"


_GAZETE_SATIRI = re.compile(r"resm[iîİÎ]\s+gazete", re.IGNORECASE)
_KISA_KALEM_KARAKTER = 1000
"""Kalem sayfasının başında «Resmî Gazete» satırı vardır; yokluğu yalnız kısa metinde ret sebebidir (200 kodlu engel ya da hata sayfası). TS: `GAZETE_SATIRI`."""


async def kalem_getir(istemci: KaynakIstemcisi, *, url: str) -> Belge:
    """Bir kalemin metnini getirir. `url` bir `fihrist` sonucundaki `RGKalemi.url`'dir; yalnız
    `https://www.resmigazete.gov.tr/eskiler/YYYY/AA/…` altındaki adresler kabul edilir (`URL_KALIBI`).

    HTM: baytlardan çözülen metne `html_metne_asenkron` uygulanır (`mime="text/html"`). PDF: ham bayt istenir ve `pdf_metne`
    uygulanır (`mime="application/pdf"`); metin çıkmazsa (taranmış/bozuk/şifreli PDF) `pdf_donusturulemedi`. `ham_sha256` ve
    (≤ 2 MiB ise) `ham_b64` yanıtın ÖZGÜN baytlarındandır. `Belge.kunye` None'dır (künyeyi kapı doldurur).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_url` (istek atılmaz); `pdf_donusturulemedi`; `ayristirma`/`bos_metin` (HTM'den metin
            çıkmadı), `html_cok_buyuk`; `ayristirma_kaymasi`/`kalem_degil`; `KaynakIstemcisi` hataları (`http_404` dahil).
    """
    bicim = _url_denetle(url)
    if bicim == "pdf":
        yanit = await istemci.istek("GET", url, beklenen="bayt", islem="kalem_getir", yonlendirme_azami=0)
        metin = await pdf_metne(yanit.bayt)
        if not metin.strip():
            raise AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok")
        return belge_kur(yanit.bayt, "application/pdf", metin)
    yanit = await istemci.istek("GET", url, beklenen="html", islem="kalem_getir", yonlendirme_azami=0)
    metin = await html_metne_asenkron(yanit.metin)
    if not metin.strip():
        raise AdaptorHatasi("ayristirma", "bos_metin")
    if len(metin) < _KISA_KALEM_KARAKTER and _GAZETE_SATIRI.search(metin) is None:
        raise AdaptorHatasi("ayristirma_kaymasi", "kalem_degil")
    return belge_kur(yanit.bayt, "text/html", metin)


async def kanarya(istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu:
    """Manifestteki kanarya gövdesiyle `fihrist`'i çağırır. Gövdedeki `YYYY-AA-GG` günü `date`'e çevrilir; `govde` değişmez."""
    parametreler = dict(govde)
    parametreler["gun"] = tarih_coz(parametreler.get("gun"))
    return await fihrist(istemci, **parametreler)


islemler = {
    "fihrist": fihrist,
    "kalem_getir": kalem_getir,
}

kayit.kaydet(sys.modules[__name__])
