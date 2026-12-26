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
  kalemler `M<n>` taşır (`20230508M1…`; büyük `M`).

Fihrist eşlemesi (karar; bu turun kuralı): `<a href>` değerleri fihrist adresine göre çözülür ve yalnız şunlar kalır: adres
`www.resmigazete.gov.tr/eskiler/YYYY/AA/` altında (yüzde kodlamasız, bağlantı noktasız, kullanıcı bilgisiz; sorgu ve parça atılır),
son yol parçası TAM OLARAK `YYYYMMDD[M<n>][-<N>].(htm|pdf)` ve `YYYYMMDD` istenen gün. Kalem adresi sorgu ve parçadan arınmış,
`https` olarak kurulur (yani `kalem_getir`in kabul ettiği kalıptadır). `-N` taşıyan HTM ya da PDF → `sira = N`; `-N` taşımayan PDF → `sira = 0`; başka
her şey (gün fihristinin kendisi `YYYYMMDD.htm`, başka günler, ana sayfa, dış bağlantılar, `javascript:`, `M0`,
`-0`: `sira = 0` günün PDF'ine ayrılmıştır) yok sayılır. (mukerrer, sira, bicim) tekilleştirilir ve (mukerrer ya da 0, sira) ile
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
  en uzun hâli 164 karakter, `AYRINTI_AZAMI_KARAKTER` = 200 içindedir).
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
from hukuk_tr.adaptorler._ortak import belge_kur, ekle, tam_sayi_mi, tarih_coz, temiz_metin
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

DOSYA_KALIBI = re.compile(r"([0-9]{8})(?:M([0-9]{1,6}))?(?:-([0-9]{1,6}))?\.(htm|pdf)")
"""Bir kalemin dosya adı: `YYYYMMDD[M<n>][-<N>].(htm|pdf)` (ASCII rakam; tam eşleşme). Gruplar: gün, mükerrer, sıra, biçim.
`M<n>` ve `-<N>` en çok 6 hanedir: gerçek değerler tek-iki hanedir; sınır, çok uzun rakam dizisinin `int()` sınırına takılmasını önler."""
URL_KALIBI = re.compile(
    r"https://www\.resmigazete\.gov\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:M[0-9]{1,6})?(?:-[0-9]{1,6})?\.(?:htm|pdf)"
)
"""`kalem_getir` girdisi: tam eşleşme; sorgu, parça, kullanıcı bilgisi, bağlantı noktası, `..` ve yüzde kodlaması kalıba uymaz.
Gruplar: yıl, ay, gün (`YYYYMMDD`)."""
_KONTROL_KARAKTERI = re.compile(r"[\x00-\x20\x7f]")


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


def _dosya_adi(href: str, fihrist_adresi: str, gun: date) -> str | None:
    """`href`'i fihrist adresine göre çözer; adres `www.resmigazete.gov.tr`'de ve istenen günün `/eskiler/YYYY/AA/` dizininde ise
    yolun dizin sonrası kalanı (dosya adı adayı), değilse `None` (bağlantı yok sayılır). Sorgu (`?...`) ve parça (`#...`) atılır:
    kalem adresi her zaman bunlardan arınmış kurulur (`kalem_getir` sorgulu adres kabul etmez)."""
    if _KONTROL_KARAKTERI.search(href):
        return None
    try:
        parca = urlsplit(urljoin(fihrist_adresi, href))
    except ValueError:  # bozuk adres (ör. kapanmayan IPv6 köşeli parantezi)
        return None
    dizin = f"{ESKILER_YOLU}/{gun:%Y}/{gun:%m}/"
    if parca.scheme not in ("http", "https") or parca.netloc.lower() != HOST:  # netloc: bağlantı noktası ve kullanıcı bilgisi de eler
        return None
    if not parca.path.startswith(dizin):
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
    döndürülmez: `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>` hatası verilir.

    `mukerrer=n` (≥ 1 tamsayı; ≤ 999 999) verilirse `/eskiler/YYYY/AA/YYYYAAGGM<n>.htm` istenir ve yalnız mükerrer numarası `n` olan
    kalemler (`RGKalemi.mukerrer = n`) döner; bu çağrı uyarı üretmez.

    `gun` `date` ya da `YYYY-AA-GG` metnidir (işçi gövdesinde tarihler metindir). İstanbul'da bugünden sonraki ve 1920-01-01'den
    önceki günler kaynağa gidilmeden reddedilir. Fihrist baytlardan çözülür (windows-1254); bağlantılar ve eşleme modül notundadır.
    Sonuç (mukerrer ya da 0, sira) ile sıralıdır; `toplam` döndürülen kalem sayısıdır (sayfalama yoktur). Bir sayfadan en çok
    `FIHRIST_BAGLANTI_TAVANI` = 2000 eşleşen bağlantı işlenir; aşılırsa ilk 2000'i işlenir ve `sonuc_tavani_kesildi` yazılır.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_tarih` (boş, biçimi bozuk, gelecekte ya da 1920 öncesi gün) ve
            `ayristirma`/`gecersiz_mukerrer` (0, negatif, bool, metin, float, çok büyük sayı) — ikisinde de istek atılmaz;
            `ayristirma`/`yalniz_mukerrer_fihristi:<n1,n2,…>` (günün sayfasında kalem yok, yalnız mükerrer sayıların fihristlerine
            bağlantı var; sayılar artan, en çok 20; çağıran `mukerrer=n` ile sorabilir);
            `ayristirma_kaymasi`/`fihrist_kalemi_yok` (200 yanıt, kalem de mükerrer fihristi bağlantısı da yok; ya da `mukerrer=n`
            çağrısında o sayıya ait kalem yok);
            `ayristirma`/`html_cok_buyuk`; `http_404` ve öteki `KaynakIstemcisi` hataları olduğu gibi geçer.
    """
    tarih = tarih_coz(gun)
    if tarih is None or not _gun_aralikta_mi(tarih):
        raise AdaptorHatasi("ayristirma", "gecersiz_tarih")
    mukerrer = _mukerrer_denetle(mukerrer)
    fihrist_adresi = fihrist_url(tarih, mukerrer)
    yanit = await istemci.istek("GET", fihrist_adresi, beklenen="html", islem="fihrist", yonlendirme_azami=0)

    def eslesen(href: str) -> bool:
        return _baglanti_coz(href, fihrist_adresi, tarih, mukerrer) is not None

    # Çıkarım süzgeçli ve tavanlıdır: ilgisiz bağlantıların metni çıkarılmaz, tavan aşılınca döngü biter (bütün bağlantı listesi kurulmaz).
    baglantilar, kesildi = await html_baglantilari_sinirli_asenkron(yanit.metin, eslesen, FIHRIST_BAGLANTI_TAVANI)
    kalemler, mukerrer_fihristleri = _kalemleri_ayikla(baglantilar, tarih, mukerrer)
    sayilar = mukerrer_fihristleri[:MUKERRER_UYARI_TAVANI]  # en küçük `MUKERRER_UYARI_TAVANI` sayı, artan sırada
    if not kalemler:
        if sayilar:  # gün sayfası yalnız mükerrer sayıların fihristlerine bağlanıyor: biçim kayması değil, kalemler başka sayfalarda
            raise AdaptorHatasi("ayristirma", f"yalniz_mukerrer_fihristi:{','.join(map(str, sayilar))}")
        raise AdaptorHatasi("ayristirma_kaymasi", "fihrist_kalemi_yok")
    uyarilar = [f"{MUKERRER_UYARI_ONEKI}{n}" for n in sayilar]
    if kesildi or len(mukerrer_fihristleri) > len(sayilar):  # bağlantı tavanı aşıldı ya da bazı mükerrer sayıları uyarıya sığmadı
        ekle(uyarilar, "sonuc_tavani_kesildi")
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
    return "pdf" if url.endswith(".pdf") else "htm"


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
