"""Kaynak manifestleri ve politika doğrulayıcısı (Task 2, spec §5.5 ve §5.9).

Manifestler tek kaynaktır: `sources/<kimlik>.yaml`. Kapı onları `npm run manifest` ile
`gateway/src/uretilen/manifestler.json` dosyasına çevirir; TR işçisi bu modülle okur. Şema
`contract/schemas/kaynak-manifest.schema.json` dosyasındadır ve buradaki pydantic modelleriyle aynı
sözleşmeyi taşır (testler eşleşmeyi denetler).

Okuma:

- `kaynaklar_dizini()`: `HUKUK_TR_KAYNAKLAR` ortam değişkeni varsa o dizin (testler ve sonraki görevler
  `tests/manifestler/` dizinini böyle enjekte eder); yoksa paket verisi (`hukuk_tr/kaynaklar/`, wheel'e
  `sources/` dizininden eklenir); o da yoksa (geliştirme ağacı) depodaki `sources/`.
- `tum_manifestler()`, `kapali_liste()`: her çağrıda dosyadan okur, önbellek tutmaz (ortam değişkeni
  çağrılar arasında değişebilir).

Doğrulama (`sources/validate.py` bu modülü çağırır):

- `manifest_sema_hatalari` / `kapali_sema_hatalari`: JSON Schema (yalnız geliştirme ağacında, `contract/` ister).
- `politika_hatalari`: tek manifestin kuralları (aktif olma şartları, kişisel veri, kanarya tutarlılığı, tarihlerin gelecekte olmaması ve sırası).
  Kullanıcı onayı (`docs/izinler/<kimlik>-<tarih>.md`) yalnız dosya adıyla değil İÇERİĞİYLE sayılır: belgenin makine okunur başlığı (`IZIN_BASLIK_ZORUNLU`)
  geçerli olmalı ve `robots`/`kosullar` değerleri manifestle aynı olmalı. Belgelerinden birinde kullanıcının yanıtı beklenen kaynak (`<YANIT-…>`) aktif olamaz.
- `kova_hatalari`: manifestler arası kural (aynı kova, aynı hız).
- `dogrula_hepsi`: hepsini toplar (izin belgelerinin yapısı ve `olcum.rapor` yolu/içeriği dahil); boş liste = temiz.

Not (şema aşaması): Python `jsonschema`, `pattern` alanlarındaki `$` işaretini `re.search` ile uygular; sonunda satır sonu olan bir dizgi (`"aym\\n"`) ŞEMA aşamasından
geçebilir, JS/ajv ve pydantic reddeder. `dogrula_hepsi` şemadan sonra pydantic ile yeniden doğruladığı için açık kapalıdır; Python test yardımcılarında yalnız şema sonucuna güvenmeyin.

Hata iletileri `"<kimlik ya da dosya>: [<kod>] <açıklama>"` biçimindedir.
"""

import json
import os
import re
from collections.abc import Hashable, Mapping
from datetime import date, datetime, timedelta, timezone
from importlib import resources
from pathlib import Path
from typing import Annotated, Any, Literal

import yaml
from pydantic import AfterValidator, Field, ValidationError

from hukuk_tr.zarf import TARIH_KALIBI, VERI_TURLERI, Tarih, _Taban

# --- sabitler (şema ile senkron; testler denetler) ---------------------------------

ORTAM_DEGISKENI = "HUKUK_TR_KAYNAKLAR"
KAPALI_DOSYASI = "kapali.yaml"
SEMA_DOSYASI = "kaynak-manifest.schema.json"

KATMANLAR = ("canli",)
ERISIMLER = ("api", "html", "pdf")
EGRESSLER = ("tr", "worker", "kap", "olculecek")
ROBOTS_DEGERLERI = ("izinli", "yok_404", "kisitli", "yasak", "bilinmiyor")
KOSULLAR = ("izinli", "kisitli", "yazili_izin_gerekli", "bilinmiyor")
KISISEL_VERILER = ("yok", "dusuk", "yuksek")
MANIFEST_DURUMLARI = ("aktif", "izin_bekliyor", "olculecek", "kapali")
MAHKEME_DUZEYLERI = ("ilk_derece", "istinaf", "yuksek_yargi", "anayasa", "uyusmazlik", "aihm")
"""`mahkeme_duzeyi` null da olabilir: mahkemesi olmayan kaynaklar (mevzuat, rg)."""
ALANLAR = ("hukuk", "ceza", "idare", "anayasa", "mevzuat", "rg", "uyusmazlik", "aihm")
KAPALI_SEBEPLERI = ("izin_bekliyor", "kaynak_aktif_degil", "tls")
"""`zarf.SEBEPLER` içinden: kapalı kaynağın zarfta döneceği sebep. `tls`: sunucunun TLS yapılandırması bozuk olduğu için hiçbir çıkıştan açılmayan kaynak (SEDDK);
TLS doğrulaması bunun için de kapatılmaz."""

ROBOTS_AKTIF_ICIN = ("izinli", "yok_404")
EGRESS_AKTIF_ICIN = ("worker", "tr", "kap")
"""Aktif kaynakta kabul edilen `egress` değerleri: `worker` (kapıdaki TS adaptörleri; TR işçisi 2026-12-20'de
emekli olduktan sonra normal değer), `kap` (yine kapıdaki TS adaptörü; istekler TLS köprüsünden geçer: kaynak sunucusu
ara sertifikayı göndermediği için Workers `fetch` 526 alır, bkz. `gateway/kaplar/tls-koprusu/`) ve `tr` (geriye uyum;
reddedilmez). `olculecek` henüz ölçülmemiştir.
Eskiden `worker` aktif kaynakta reddedilirdi (`egress_worker`): Aşama 1'de Worker tarafında adaptör yoktu, böyle
bir manifest hiçbir kodun sunmadığı bir kaynağı aktif ilan ederdi. TS adaptör–manifest uyumunu artık kapıdaki
`gateway/test/kaynak/adaptorler/kayit-butunlugu.test.ts` (ve her TS adaptörünün `test_adaptor_manifestle_uyumludur`
testi) denetler; Python tarafındaki `test_adaptor_manifestle_uyumludur` testleri emekli `adapters-tr` adaptörlerine
aittir ve kapıyı sınamaz."""

TANIMLAYICI_KALIBI = r"^[a-z][a-z0-9_]*$"
HOST_KALIBI = r"^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$"
"""Küçük harfli alan adı: en az iki etiket, şema/port/yol yok, son etiket harfle başlar (IP adresi kabul edilmez)."""
IZINLI_HOST_SONEKI = ".gov.tr"
"""`izinli_hostlar` yalnız kamu kurumlarına tahsis edilen bu alan adı altında olabilir (başkası bu sonek altında alan adı alamaz). Başka sonekli bir
kaynak gerekirse sonek genişletilmez: ana makine bilinçli olarak, kod sahibi incelemesiyle `EK_IZINLI_HOSTLAR`a tam adıyla yazılır."""
EK_IZINLI_HOSTLAR = frozenset(
    {
        "acikveri.bizizmir.com",
        "dosya.gaziantep.bel.tr",
        "hudoc.echr.coe.int",
        "kayseri.bel.tr",
        "publications.europa.eu",
        "s.ankara.bel.tr",
        "treaties.un.org",
        "uncitral.un.org",
        "www.ankara.bel.tr",
        "www.barobirlik.org.tr",
        "www.bddk.org.tr",
        "www.bursa.bel.tr",
        "www.denizli.bel.tr",
        "www.gaziantep.bel.tr",
        "www.hcch.net",
        "www2.denizli.bel.tr",
    }
)
"""`IZINLI_HOST_SONEKI` altında olmayan, tam adıyla izinli ana makineler (alt alan adı ve benzer ad geçmez); hepsi kullanıcı onayıyla (2026-12-25).

- `www.barobirlik.org.tr`: Türkiye Barolar Birliği, Avukatlık Kanunu ile kurulan kamu kurumu niteliğinde meslek kuruluşudur; alan adı `.org.tr` altındadır.
- `www.bddk.org.tr`: Bankacılık Düzenleme ve Denetleme Kurumu'nun resmî sitesi (kullanıcı onayı 2026-12-29, yalnız kendi kullanımı).
- `publications.europa.eu`: AB Yayın Ofisi (CELLAR), `resmi_veri` aracının kaynağı.
- `hudoc.echr.coe.int`: Avrupa İnsan Hakları Mahkemesi'nin karar veri tabanı (kullanıcı onayı 2026-12-29, yalnız kendi kullanımı).
- `www.hcch.net`: Lahey Devletler Özel Hukuku Konferansı'nın taraf tabloları, `resmi_veri` aracının kaynağı.
- `treaties.un.org`: Birleşmiş Milletler Antlaşmalar Koleksiyonu'nun taraf durumu sayfaları, `resmi_veri` aracının kaynağı.
- `uncitral.un.org`: BM Uluslararası Ticaret Hukuku Komisyonu'nun CLOUT karar listesi, `resmi_veri` aracının kaynağı. Özetlerin sitesi (`docs.un.org`) izinli değildir, yalnız bağlantısı yazılır.
- `acikveri.bizizmir.com`: İzmir Büyükşehir Belediyesi'nin açık veri portalı, `resmi_veri` aracının kaynağı.
- `www.ankara.bel.tr`, `s.ankara.bel.tr`: Ankara Büyükşehir Belediyesi'nin meclis kararları listesi ve belgeleri. `.bel.tr` soneki açılmaz, belediyeler tek tek yazılır.
- `www.bursa.bel.tr`, `kayseri.bel.tr`, `www.gaziantep.bel.tr`, `dosya.gaziantep.bel.tr`, `www.denizli.bel.tr`, `www2.denizli.bel.tr`: dört büyükşehir belediyesinin yönetmelik listeleri ve belgeleri."""
BELGESI_YASAK = frozenset({"giresunvalilik", "mersinvalilik"})
"""Listesi serbest, belgelerinin yolu `robots.txt` ile yasak kaynaklar: `genel_adaptor.metin` yalnız `yok` olabilir. İzin belgesi de bu yolu açmaz."""
KANARYA_AKTIF_ASGARI_BOYUT = 3
"""Aktif kaynakta yazılı `kanarya.govde.boyut` tabanı (R-M1): tek kayıtlık örnekte meşru boş tek alan kaynağı `bozuk` gösterirdi.
`gateway/test/kanarya-alanlari.test.ts` aynı tabanı üretilen manifestlerde sınar."""
KAPALI_SAYFA_KALIBI = r"^https://\S+$"
METIN_KAPILARI = ("yok",)
"""Üst düzey `metin`: `genel_adaptor` yazmayan kaynağın metni kapatılır, künyesi verilir."""
LISTE_BELGE_METINLERI = ("tam", "izinli_bolumler", "yok")
"""`genel_adaptor.metin`: belgenin metninden ne verilir."""
LISTE_BELGE_TIPLERI = ("karar", "kurum_belgesi", "resmi_veri")
"""`genel_adaptor.tip`: künyenin biçimi. `resmi_veri` yalnız `veri` bloğu olan kaynaktadır."""
VERI_SORGULARI = ("zorunlu", "istege_bagli")
"""`veri.sorgu`: kaynak sorgusuz listelenebilir mi."""
BELGE_SINIFLARI = ("karar", "genelge", "tarife", "rehber", "duyuru", "yonetmelik", "genel_emir", "teblig")
"""`genel_adaptor.sinif`: kurumun taşıdığı belgenin sınıfı; hiçbirine girmeyen belge için null."""
ARAMA_YONTEMLERI = ("get", "post")
BASLIK_YER_TUTUCULARI = ("{sayi}", "{konu}", "{metin}")
"""`genel_adaptor.baslik` içinde satırın yazdığıyla değişen sözler; en az biri bulunur."""
_BAGLANTIYA_BAKAN = re.compile(r"href|\.(?:pdf|docx?|xlsx?|zip)|https?:|//", re.IGNORECASE)
"""`genel_adaptor.satir_sayaci` sözlerinde geçemeyenler: bağlantıya bakan sayaç, bağlantısı bozulan satırı saymaz."""


class ManifestHatasi(ValueError):
    """Okunamayan ya da geçersiz manifest/kapalı liste. İleti dosya yolunu içerir."""


# --- YAML okuma --------------------------------------------------------------------

_ZAMAN_ETIKETI = "tag:yaml.org,2002:timestamp"
_BOOL_ETIKETI = "tag:yaml.org,2002:bool"


class _Yukleyici(yaml.SafeLoader):
    """`yaml.SafeLoader`, kapı tarafındaki `yaml` (npm, YAML 1.2 çekirdek şeması) ile aynı sonucu verecek biçimde sıkılaştırılmıştır.

    - Tarih ve zaman dizgi kalır (`2026-12-19` bir `date` olmaz; JSON'a aynen geçer).
    - Yalnız `true`/`false` mantıksaldır (`yes`, `no`, `on`, `off` dizgidir).
    - Tekrarlı anahtar ve birleştirme anahtarı (`<<`) hatadır.
    """

    yaml_implicit_resolvers = {
        ilk: [(etiket, desen) for etiket, desen in liste if etiket not in (_ZAMAN_ETIKETI, _BOOL_ETIKETI)]
        for ilk, liste in yaml.SafeLoader.yaml_implicit_resolvers.items()
    }

    def flatten_mapping(self, node: yaml.MappingNode) -> None:
        for anahtar_dugumu, _deger in node.value:
            if anahtar_dugumu.tag == "tag:yaml.org,2002:merge":
                raise yaml.constructor.ConstructorError(
                    None, None, "birleştirme anahtarı (<<) desteklenmez", anahtar_dugumu.start_mark
                )
        super().flatten_mapping(node)

    def construct_mapping(self, node: yaml.MappingNode, deep: bool = False) -> dict:
        self.flatten_mapping(node)  # birleştirme anahtarını anahtarlar kurulmadan önce reddeder
        gorulen: set = set()
        for anahtar_dugumu, _deger in node.value:
            anahtar = self.construct_object(anahtar_dugumu, deep=True)
            if isinstance(anahtar, Hashable):
                if anahtar in gorulen:
                    raise yaml.constructor.ConstructorError(
                        None, None, f"tekrarlı anahtar: {anahtar!r}", anahtar_dugumu.start_mark
                    )
                gorulen.add(anahtar)
        return super().construct_mapping(node, deep)


_Yukleyici.add_implicit_resolver(_BOOL_ETIKETI, re.compile(r"^(?:true|True|TRUE|false|False|FALSE)$"), list("tTfF"))


def yaml_oku(yol: Path) -> Any:
    """YAML dosyasını okur (yukarıdaki sıkı yükleyiciyle). Hata iletisi dosya yolunu içerir."""
    try:
        return yaml.load(yol.read_text(encoding="utf-8-sig"), Loader=_Yukleyici)  # noqa: S506 (SafeLoader türevi)
    except yaml.YAMLError as hata:
        raise ManifestHatasi(f"{yol}: YAML okunamadı: {hata}") from hata
    except UnicodeDecodeError as hata:
        raise ManifestHatasi(f"{yol}: dosya geçerli UTF-8 değil: {hata}") from hata
    except OSError as hata:
        raise ManifestHatasi(f"{yol}: dosya okunamadı: {hata}") from hata


# --- modeller ----------------------------------------------------------------------


def _benzersiz(liste: list[str]) -> list[str]:
    if len(set(liste)) != len(liste):
        raise ValueError("liste elemanları benzersiz olmalı")
    return liste


Tanimlayici = Annotated[str, Field(pattern=TANIMLAYICI_KALIBI)]
BosOlmayan = Annotated[str, Field(min_length=1)]
BenzersizListe = Annotated[list[BosOlmayan], Field(min_length=1), AfterValidator(_benzersiz)]
BenzersizTanimlayicilar = Annotated[list[Tanimlayici], Field(min_length=1), AfterValidator(_benzersiz)]
Host = Annotated[str, Field(pattern=HOST_KALIBI)]
BenzersizHostlar = Annotated[list[Host], Field(min_length=1), AfterValidator(_benzersiz)]


class Jeton(_Taban):
    """Jeton kovası: `islemler`deki her gönderim bir jeton harcar; en çok `kapasite` jeton birikir, `dolum_sn` saniyede bir jeton dolar (kapıda `gateway/src/bekci.ts` uygular)."""

    islemler: BenzersizTanimlayicilar
    kapasite: Annotated[int, Field(ge=1)]
    dolum_sn: Annotated[float, Field(gt=0)]


class Hiz(_Taban):
    """Kova hızı: `saniye` saniyede en çok `istek` istek; en çok `eszamanli` istek aynı anda uçuşta. `jeton`: kaynağın bazı işlemlere ayrıca uyguladığı sınır."""

    istek: Annotated[int, Field(ge=1)]
    saniye: Annotated[float, Field(gt=0)]
    eszamanli: Annotated[int, Field(ge=1)]
    jeton: Jeton | None = None


class Kapsam(_Taban):
    """Yönlendirme verisi: kaynak hangi mahkeme düzeyi ve hukuk alanı için sorgulanır."""

    mahkeme_duzeyi: Literal[*MAHKEME_DUZEYLERI] | None
    alan: Literal[*ALANLAR]
    bedesten_tur: BenzersizListe | None = None
    mahkeme_turu_adlari: BenzersizListe | None = None


class Kanarya(_Taban):
    """Sağlık kanaryası: `islem`, `govde` ile çağrılır; en az `beklenen_en_az` sonuç beklenir."""

    islem: Tanimlayici
    govde: dict[str, Any]
    beklenen_en_az: Annotated[int, Field(ge=1)]
    beklenen_toplam: Annotated[int, Field(ge=1)] | None = None
    """Kaynağın bildirdiği toplamın tabanı; dönen öge sayısına uygulanmaz."""
    elle_dogrulandi: Tarih | None = None


class Olcum(_Taban):
    """Son canlı ölçümün tarihi ve raporu (depo içi yol)."""

    tarih: Tarih | None = None
    rapor: BosOlmayan | None = None


class ListeBelgeAlanlari(_Taban):
    """Satırın METNİNDEN okunan alanların kalıpları (dosya adından okunmaz); birden çok grup `-` ile birleşir. None: listede o alan yazmaz."""

    sayi: BosOlmayan | None
    esas: BosOlmayan | None
    tarih: BosOlmayan | None
    konu: BosOlmayan | None


class ListeBelgeAramasi(_Taban):
    """Sitenin arama alanlarının adları (`baslik` ya da `sayi` None: site o aramayı yapmaz). `sabit`: aramayla hep giden alanlar."""

    yontem: Literal[*ARAMA_YONTEMLERI]
    metin: BosOlmayan
    baslik: BosOlmayan | None
    sayi: BosOlmayan | None
    sabit: dict[str, str]


class ListeSatirSayaci(_Taban):
    """Sayfa `bas` sözünde bölünür, parça `son`a (None: sonraki `bas`a) kadardır; içinde `iceren` geçen ve `icermeyen` geçmeyen parça bir satırdır. `alan_bas` yazılıysa yalnız ondan `alan_son`a (None: sayfanın sonuna) kadar sayılır. Sözler düz metindir."""

    bas: Annotated[str, Field(min_length=3, max_length=200)]
    son: Annotated[str, Field(min_length=1, max_length=200)] | None
    iceren: Annotated[str, Field(min_length=1, max_length=200)] | None
    icermeyen: Annotated[str, Field(min_length=1, max_length=200)] | None
    alan_bas: Annotated[str, Field(min_length=3, max_length=200)] | None = None
    alan_son: Annotated[str, Field(min_length=1, max_length=200)] | None = None


class ListeBelgeGovdesi(_Taban):
    """HTML belgenin gövdesini sayfada saran iki işaret."""

    bas: BosOlmayan
    son: BosOlmayan


class ListeBelgeAyari(_Taban):
    """`genel_adaptor` bloğu: liste sayfası + belge kalıbındaki kurumun farkı (kapıda `gateway/src/kurumlar.ts`). Alanlar, None olsalar da, açıkça yazılır (atlanabilenlerin
    varsayılanı None'dır): kapı bloğu varsayılan eklemeden okur. Alanlar arası kurallar `politika_hatalari` içindedir (`genel_adaptor` kodu)."""

    tur: Literal["liste_belge"]
    kurum: BosOlmayan
    tanim: Annotated[str, Field(min_length=1, max_length=60)]
    belge_turu: BosOlmayan | None = None
    tip: Literal[*LISTE_BELGE_TIPLERI]
    sinif: Literal[*BELGE_SINIFLARI] | None
    baslik: BosOlmayan
    adres: Annotated[str, Field(pattern=KAPALI_SAYFA_KALIBI)]
    taban: Annotated[str, Field(pattern=KAPALI_SAYFA_KALIBI)] | None = None
    sayfa_parametresi: BosOlmayan | None
    sayfa_satiri: Annotated[int, Field(ge=1)] | None
    baglanti: BosOlmayan
    belge_ana_makineleri: BenzersizHostlar | None = None
    http_duzelt: bool | None = None
    alinan: BosOlmayan | None
    benzeri: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    satir_sayaci: ListeSatirSayaci | None = None
    kimlik_kalibi: BosOlmayan | None
    kimlik_dosya_adindan: bool | None = None
    numara_uzakligi: Annotated[int, Field(ge=1, le=3000)]
    alanlar: ListeBelgeAlanlari
    arama: ListeBelgeAramasi | None
    metin: Literal[*LISTE_BELGE_METINLERI]
    izinli_basliklar: Annotated[list[BosOlmayan], AfterValidator(_benzersiz)]
    belge: ListeBelgeGovdesi | None
    sabit_not: Annotated[str, Field(min_length=1, max_length=300)] | None


class VeriSozlesmesi(_Taban):
    """Taraf tablosu okunan bir sözleşme: `cid` sitenin adresindeki numara (`24`, `IV-11-b`), `no` sözleşmenin kendi numarası, `resmi_ad` sayfanın yazdığı addır."""

    cid: Annotated[int, Field(ge=1)] | Annotated[str, Field(pattern=r"^[IVX]{1,6}-[1-9][0-9]?(-[a-z])?$")]
    no: Annotated[int, Field(ge=1)]
    ad: BosOlmayan
    tarih: Tarih
    sozler: BosOlmayan
    resmi_ad: BosOlmayan | None = None


class VeriAyari(_Taban):
    """`veri` bloğu: kanun ve karar olmayan resmî veri kaynağı (kapıda `gateway/src/resmi-veri/kaynaklar.ts`, `resmi_veri` aracı). Alanlar arası kurallar `politika_hatalari` içindedir (`veri` kodu)."""

    tur: Literal[*VERI_TURLERI]
    tanim: Annotated[str, Field(min_length=1, max_length=160)]
    kimlik: BosOlmayan
    ornek: BosOlmayan
    sorgu: Literal[*VERI_SORGULARI]
    atif: Annotated[str, Field(min_length=1, max_length=200)] | None
    sozlesmeler: Annotated[list[VeriSozlesmesi], Field(min_length=1)] | None = None


class KaynakManifest(_Taban):
    """`sources/<kimlik>.yaml`. Alanlar arası kurallar `politika_hatalari` ve `kova_hatalari` içindedir."""

    kimlik: Tanimlayici
    ad: BosOlmayan
    katman: Literal[*KATMANLAR]
    erisim: Literal[*ERISIMLER]
    egress: Literal[*EGRESSLER]
    kova: Tanimlayici
    hiz: Hiz
    devre_kesici_sn: Annotated[int, Field(ge=1)] = 120
    izinli_hostlar: BenzersizHostlar
    robots: Literal[*ROBOTS_DEGERLERI]
    kosullar: Literal[*KOSULLAR]
    kisisel_veri: Literal[*KISISEL_VERILER]
    ham_saklama: bool = True
    durum: Literal[*MANIFEST_DURUMLARI]
    islemler: BenzersizTanimlayicilar
    kapsam: Annotated[list[Kapsam], Field(min_length=1)]
    kanarya: Kanarya
    payda_notu: str | None = None
    tur_esleme: dict[str, Any] | None = None
    resmi_link_kalibi: str | None = None
    olcum: Olcum
    genel_adaptor: ListeBelgeAyari | None = None
    metin: Literal[*METIN_KAPILARI] | None = None
    veri: VeriAyari | None = None
    # Aşama 3 için ayrılmış (spec §5.9): yalnız None.
    anahtar_secret: None = None


class KapaliKaynak(_Taban):
    """Bilinçli olarak dışarıda bırakılan kaynak (spec §5.8.2). `resmi_sayfa` null ise ajana link verilmez."""

    kimlik: Tanimlayici
    ad: BosOlmayan
    sebep: Literal[*KAPALI_SEBEPLERI]
    gerekce: BosOlmayan
    resmi_sayfa: Annotated[str, Field(pattern=KAPALI_SAYFA_KALIBI)] | None


class KapaliDosyasi(_Taban):
    """`sources/kapali.yaml` gövdesi."""

    kapali: Annotated[list[KapaliKaynak], Field(min_length=1)]


# --- yükleme -----------------------------------------------------------------------


def _pydantic_ozeti(hata: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(p) for p in e['loc']) or '(kök)'}: {e['msg']}" for e in hata.errors(include_url=False)
    )


def manifest_yukle(yol: Path) -> KaynakManifest:
    """Tek manifest dosyasını okur ve doğrular. Geçersizse `ManifestHatasi` (iletide dosya yolu)."""
    veri = yaml_oku(yol)
    try:
        return KaynakManifest.model_validate(veri)
    except ValidationError as hata:
        raise ManifestHatasi(f"{yol}: {_pydantic_ozeti(hata)}") from hata


def kapali_yukle(yol: Path) -> list[KapaliKaynak]:
    """`kapali.yaml` dosyasını okur ve doğrular."""
    veri = yaml_oku(yol)
    try:
        return KapaliDosyasi.model_validate(veri).kapali
    except ValidationError as hata:
        raise ManifestHatasi(f"{yol}: {_pydantic_ozeti(hata)}") from hata


def _varsayilan_dizin() -> Path:
    paket = Path(str(resources.files("hukuk_tr").joinpath("kaynaklar")))
    if paket.is_dir():
        return paket
    gelistirme = Path(__file__).resolve().parents[2] / "sources"
    if gelistirme.is_dir():
        return gelistirme
    raise ManifestHatasi("kaynak manifestleri bulunamadı: paket verisi (hukuk_tr/kaynaklar) ve depo sources/ yok")


def kaynaklar_dizini() -> Path:
    """Manifestlerin okunduğu dizin: `HUKUK_TR_KAYNAKLAR` > paket verisi > depodaki `sources/`."""
    ortam = os.environ.get(ORTAM_DEGISKENI)
    if ortam:
        dizin = Path(ortam)
        if not dizin.is_dir():
            raise ManifestHatasi(f"{ORTAM_DEGISKENI}={ortam!r} bir dizin değil")
        return dizin
    return _varsayilan_dizin()


def _manifest_yollari(dizin: Path) -> list[Path]:
    return sorted(p for p in dizin.glob("*.yaml") if p.name != KAPALI_DOSYASI)


def tum_manifestler() -> dict[str, KaynakManifest]:
    """Dizindeki bütün manifestler, kimliğe göre sıralı. Dosya adı kimlikle aynı olmalıdır."""
    sonuc: dict[str, KaynakManifest] = {}
    for yol in _manifest_yollari(kaynaklar_dizini()):
        m = manifest_yukle(yol)
        if m.kimlik != yol.stem:
            raise ManifestHatasi(f"{yol}: dosya adı kimlikle ({m.kimlik!r}) aynı olmalı")
        sonuc[m.kimlik] = m
    return sonuc


def kapali_liste() -> list[KapaliKaynak]:
    """Kapalı kaynaklar (dosya sırasıyla). Dizinde `kapali.yaml` yoksa (test dizinleri) varsayılan dizinden okunur."""
    yol = kaynaklar_dizini() / KAPALI_DOSYASI
    if not yol.is_file():
        yol = _varsayilan_dizin() / KAPALI_DOSYASI
    return kapali_yukle(yol)


# --- şema --------------------------------------------------------------------------


def _sema_hatalari(veri: Any, sema_dizini: Path, tanim: str | None) -> list[str]:
    from jsonschema import Draft202012Validator  # yalnız CI/geliştirmede gerekir
    from referencing import Registry
    from referencing.jsonschema import DRAFT202012

    yol = sema_dizini / SEMA_DOSYASI
    if not yol.is_file():
        raise ManifestHatasi(f"{yol}: şema dosyası bulunamadı")
    sema = json.loads(yol.read_text(encoding="utf-8"))
    kayit = Registry().with_resource(sema["$id"], DRAFT202012.create_resource(sema))
    hedef = sema if tanim is None else {"$ref": f"{sema['$id']}#/$defs/{tanim}"}
    hatalar = sorted(
        Draft202012Validator(hedef, registry=kayit).iter_errors(veri),
        key=lambda e: [str(p) for p in e.absolute_path],
    )
    return [f"{'.'.join(str(p) for p in e.absolute_path) or '(kök)'}: {e.message[:200]}" for e in hatalar]


def manifest_sema_hatalari(veri: Any, sema_dizini: Path) -> list[str]:
    """Ham (YAML'dan okunmuş) manifest verisinin şema hataları."""
    return _sema_hatalari(veri, sema_dizini, None)


def kapali_sema_hatalari(veri: Any, sema_dizini: Path) -> list[str]:
    """Ham `kapali.yaml` verisinin şema hataları."""
    return _sema_hatalari(veri, sema_dizini, "KapaliDosyasi")


# --- politika ----------------------------------------------------------------------


def bugun_tr() -> date:
    """Türkiye'nin bugünü (UTC+3, yıl boyu sabit): bu projenin tarihleri Türkiye takvimine göre yazılır; gece yarısından sonra UTC'de hâlâ dünkü gün olabilir."""
    return (datetime.now(timezone.utc) + timedelta(hours=3)).date()


def _izin_belgeleri(kimlik: str, izinler_dizini: Path) -> list[tuple[str, Path]]:
    """`<izinler_dizini>/<kimlik>-<YYYY-AA-GG>.md` adlı dosyalar (tarih, yol), en yeni başta. Takvimde olmayan tarih ve dizinler sayılmaz."""
    if not izinler_dizini.is_dir():
        return []
    kalip = re.compile(rf"{re.escape(kimlik)}-({TARIH_KALIBI[1:-1]})\.md")
    bulunan: list[tuple[str, Path]] = []
    for yol in izinler_dizini.iterdir():
        eslesme = kalip.fullmatch(yol.name)
        if eslesme is None or not yol.is_file():
            continue
        try:
            date.fromisoformat(eslesme.group(1))
        except ValueError:
            continue
        bulunan.append((eslesme.group(1), yol))
    return sorted(bulunan, reverse=True)


def izin_dosyasi_var_mi(kimlik: str, izinler_dizini: Path) -> bool:
    """`<izinler_dizini>/<kimlik>-<YYYY-AA-GG>.md` adlı bir dosya var mı? YALNIZ AD denetimidir; kapıyı açan şey belgenin içeriğidir (`izin_belgesi_hatalari`)."""
    return bool(_izin_belgeleri(kimlik, izinler_dizini))


IZIN_BASLIK_ZORUNLU = ("kaynak", "karar", "karar_veren", "karar_tarihi", "robots", "kosullar")
IZIN_BASLIK_ISTEGE_BAGLI = ("ham_saklama",)
IZIN_KARARLARI = ("onaylandi", "bekliyor")
"""İzin belgesinin makine okunur başlığı (belgenin EN BAŞINDAKİ `---` ... `---` YAML bloğu). Son inceleme 4/5 I-2: kapı eskiden yalnız dosya adına bakıyordu.

    ---
    kaynak: aym                     # dosya adındaki kimlikle aynı
    karar: onaylandi                # ya da `bekliyor`: kullanıcıya soruldu, yanıtı yok; kaynağı açmaz (`izin_yanit_bekliyor`), kapalı kaynağın yayınını engellemez
    karar_veren: kullanici          # tek geçerli değer (BEYAN: kod başlığı kimin yazdığını doğrulayamaz; gerçek onay CODEOWNERS + dal koruması + kullanıcı incelemesi)
    karar_tarihi: "2026-12-21"      # dosya adındaki tarihle aynı; gelecekte olamaz
    robots: yok_404                 # manifestteki değerle aynı
    kosullar: bilinmiyor            # manifestteki değerle aynı
    ham_saklama: true               # İSTEĞE BAĞLI; varsa manifestteki değerle aynı olmalı (kullanıcı kararı bekleyen politika: belge sessiz kalabilir)
    ---

Başlık belgenin karar metnini değiştirmez; yalnız kapının okuyacağı değerleri makineye açar. `robots`/`kosullar` değeri manifestten ayrışırsa belge kapıyı açmaz."""


def izin_basligi_oku(yol: Path) -> tuple[dict[str, Any] | None, str | None]:
    """Belgenin başlığını okur: `(alanlar, None)` ya da `(None, hata metni)`. Başlık belgenin ilk satırında `---` ile açılmalı, `---` ile kapanmalıdır."""
    try:
        satirlar = yol.read_text(encoding="utf-8-sig").splitlines()
    except (OSError, UnicodeDecodeError) as hata:
        return None, f"okunamadı: {hata}"
    if not satirlar or satirlar[0].strip() != "---":
        return None, "makine okunur başlık yok (dosya '---' satırıyla başlamalı)"
    kapanis = next((i for i in range(1, len(satirlar)) if satirlar[i].strip() == "---"), None)
    if kapanis is None:
        return None, "başlık '---' satırıyla kapanmıyor"
    try:
        veri = yaml.load("\n".join(satirlar[1:kapanis]), Loader=_Yukleyici)  # noqa: S506 (SafeLoader türevi)
    except yaml.YAMLError as hata:
        return None, f"başlık YAML okunamadı: {hata}".replace("\n", " ")
    if not isinstance(veri, dict):
        return None, "başlık anahtar: değer listesi olmalı"
    return veri, None


YANIT_YER_TUTUCUSU = re.compile(r"<\s*YANIT(?![^\W\d_])[^<>]*>", re.IGNORECASE)
"""İzin belgesinde, kullanıcıya sorulmuş ama yanıtı daha yazılmamış sorunun yeri (`<YANIT-HAK-SATIRI>`). Harf büyüklüğüne, boşluğa ve ayraca bakılmaz: yazım hatası kapıyı açık bırakmasın. Yayında doldurulan
`<YAYIN-…>` ve başka sözcükler (`<YANITLAR>`) bu değildir."""


def _bekleyen_yanitlar(yol: Path) -> list[str]:
    """Belgede kullanıcının yanıtını bekleyenler: başlıkta `karar: bekliyor`, sonra bütün metindeki yer tutucular (tek satır, belgedeki sırayla, tekrarsız)."""
    alanlar, _hata = izin_basligi_oku(yol)
    baslikta = ["karar: bekliyor"] if alanlar is not None and alanlar.get("karar") == "bekliyor" else []
    return baslikta + list(dict.fromkeys(" ".join(y.split()) for y in YANIT_YER_TUTUCUSU.findall(yol.read_text(encoding="utf-8", errors="replace"))))


def _gecerli_tarih(deger: Any) -> bool:
    if not isinstance(deger, str) or re.fullmatch(TARIH_KALIBI, deger) is None:
        return False
    try:
        date.fromisoformat(deger)
    except ValueError:
        return False
    return True


def izin_belgesi_hatalari(m: KaynakManifest | str, yol: Path, tarih_adi: str, bugun: date, *, manifestle_karsilastir: bool = True) -> list[tuple[str, str]]:
    """Tek izin belgesinin (kod, metin) hataları. `m` yalnız kimlikse (manifest yok) ya da `manifestle_karsilastir=False` ise yalnız YAPI denetlenir.

    Kodlar: `izin_baslik` (başlık yok/bozuk/alan değeri geçersiz), `izin_uyusmazligi` (kimlik ya da robots/kosullar/ham_saklama manifestten ayrışıyor),
    `izin_tarih` (karar tarihi dosya adından ayrışıyor ya da gelecekte).
    """
    kimlik = m if isinstance(m, str) else m.kimlik
    manifest = None if isinstance(m, str) or not manifestle_karsilastir else m
    alanlar, hata = izin_basligi_oku(yol)
    if alanlar is None:
        return [("izin_baslik", str(hata))]
    hatalar: list[tuple[str, str]] = []
    bilinen = (*IZIN_BASLIK_ZORUNLU, *IZIN_BASLIK_ISTEGE_BAGLI)
    eksik = [a for a in IZIN_BASLIK_ZORUNLU if a not in alanlar]
    fazla = sorted(str(a) for a in alanlar if a not in bilinen)
    if eksik:
        hatalar.append(("izin_baslik", f"başlıkta eksik alan: {', '.join(eksik)}"))
    if fazla:
        hatalar.append(("izin_baslik", f"başlıkta bilinmeyen alan: {', '.join(fazla)}"))
    if alanlar.get("karar", "onaylandi") not in IZIN_KARARLARI:
        hatalar.append(("izin_baslik", f"karar geçersiz: {alanlar['karar']!r} (geçerli: {', '.join(IZIN_KARARLARI)})"))
    if alanlar.get("karar_veren", "kullanici") != "kullanici":
        hatalar.append(("izin_baslik", "karar_veren: kullanici olmalı (başlık yalnız bir beyandır, kimliği doğrulamaz; gerçek onay CODEOWNERS, dal koruması ve kullanıcının incelemesidir)"))
    if "kaynak" in alanlar and alanlar["kaynak"] != kimlik:
        hatalar.append(("izin_uyusmazligi", f"kaynak {alanlar['kaynak']!r} dosya adındaki kimlikle ({kimlik!r}) aynı değil"))
    if "karar_tarihi" in alanlar:
        tarih = alanlar["karar_tarihi"]
        if not _gecerli_tarih(tarih):
            hatalar.append(("izin_baslik", f"karar_tarihi takvimde var olan bir YYYY-AA-GG tarihi olmalı: {tarih!r}"))
        else:
            if tarih != tarih_adi:
                hatalar.append(("izin_tarih", f"karar_tarihi {tarih} dosya adındaki tarihle ({tarih_adi}) aynı değil"))
            if date.fromisoformat(tarih) > bugun:
                hatalar.append(("izin_tarih", f"karar_tarihi {tarih} gelecekte (bugün {bugun.isoformat()})"))
    for ad, gecerliler in (("robots", ROBOTS_DEGERLERI), ("kosullar", KOSULLAR)):
        if ad not in alanlar:
            continue
        if alanlar[ad] not in gecerliler:
            hatalar.append(("izin_baslik", f"{ad} geçersiz: {alanlar[ad]!r} (geçerli: {', '.join(gecerliler)})"))
        elif manifest is not None and alanlar[ad] != getattr(manifest, ad):
            hatalar.append(("izin_uyusmazligi", f"{ad} belgede {alanlar[ad]!r}, manifestte {getattr(manifest, ad)!r}: belge manifestin bugünkü değerini onaylamıyor"))
    if "ham_saklama" in alanlar:
        if not isinstance(alanlar["ham_saklama"], bool):
            hatalar.append(("izin_baslik", f"ham_saklama true ya da false olmalı: {alanlar['ham_saklama']!r}"))
        elif manifest is not None and alanlar["ham_saklama"] != manifest.ham_saklama:
            hatalar.append(("izin_uyusmazligi", f"ham_saklama belgede {alanlar['ham_saklama']}, manifestte {manifest.ham_saklama}"))
    return hatalar


def _grup_sayisi(kalip: str) -> int | None:
    """Kalıptaki yakalama grupları; Python'un derleyemediği kalıpta None (`kimlik_kalibi` ve `benzeri` JS'e özgü yazım gerektirmez)."""
    try:
        return re.compile(kalip).groups
    except re.error:
        return None


def _yetki(adres: str) -> str:
    """`https://` adresinin ana makine bölümü. Kullanıcı bilgisi, port ve ters bölü ayıklanmaz: o hâliyle listede yoktur, reddedilir."""
    return re.split(r"[/?#]", adres.removeprefix("https://"), maxsplit=1)[0]


def _veri_kimligi_hatasi(kimlik: str, veri: VeriAyari) -> str | None:
    """`veri.kimlik` baştan sona bağlı bir kalıptır ve kaynağın adını taşır; `veri.ornek` ona uyar. Uymayan ilk kuralın iletisi."""
    if not veri.kimlik.startswith(f"^{kimlik}:"):
        return f"kimlik kalıbı {f'^{kimlik}:'!r} ile başlamalı: {veri.kimlik!r}"
    if re.search(r"(?<!\\)(?:\\\\)*\$\Z", veri.kimlik) is None:
        return f"kimlik kalıbı '$' ile bitmeli: {veri.kimlik!r}"
    if _grup_sayisi(veri.kimlik) is None:
        return f"kimlik kalıbı derlenemedi: {veri.kimlik!r}"
    return None if re.fullmatch(veri.kimlik, veri.ornek) else f"ornek kimlik kalıbına uymuyor: {veri.ornek!r}"


def politika_hatalari(m: KaynakManifest, izinler_dizini: Path, bugun: date | None = None) -> list[str]:
    """Tek manifestin politika ve tutarlılık hataları (boş liste = temiz). `bugun` verilmezse Türkiye'nin bugünü (`bugun_tr`).

    Her durumda: kanarya işlemi ve `hiz.jeton.islemler` `islemler` içinde olmalı; `kisisel_veri: yuksek` ise `ham_saklama: false`; `kanarya.elle_dogrulandi` ve `olcum.tarih`
    gelecekte olamaz ve `elle_dogrulandi`, `olcum.tarih`'ten önce olamaz (kanıtsız ileri tarih kapıyı açmasın); `izinli_hostlar` `.gov.tr` altında ya da `EK_IZINLI_HOSTLAR`da olmalı
    (hostların ölçüm raporunda geçmesi `dogrula_hepsi` içindedir); sayısal `kanarya.govde.boyut` `beklenen_en_az`'dan küçük olamaz;
    `genel_adaptor` bloğunda `adres`in hostu `izinli_hostlar`da olmalı, `baslik` `BASLIK_YER_TUTUCULARI`ndan birini taşımalı, `izinli_basliklar` yalnız ve mutlaka `metin: izinli_bolumler` iken dolu olmalı,
    `alanlar.sayi` ile `kimlik_kalibi` ikisi birden boş olmamalı (belge kimliksiz kalırdı; `kimlik_dosya_adindan` ikisinin de yerini tutar, `kimlik_kalibi` ile birlikte yazılamaz), `tip: karar` iken
    `alanlar.sayi` dolu olmalı, `BELGESI_YASAK` kaynakta `metin: yok` olmalı, `kimlik_kalibi` tam bir grup taşımalı, `benzeri` derlenebilmeli, `satir_sayaci` sözleri düz metin olmalı ve bağlantıya bakmamalı,
    `belge_ana_makineleri` yazıldıysa `izinli_hostlar` yalnız onlar ve `adres`in hostu olmalı; `taban` `adres`in hostunda olmalı; `tip: resmi_veri` yalnız ve mutlaka `veri` bloğu olan
    kaynakta yazılmalı, `belge_turu` yalnız onda boş kalmalı. Üst düzey `metin: yok` `genel_adaptor` ile birlikte yazılamaz ve kanarya o kaynakta `getir` olamaz. `veri` bloğunda kimlik kalıbı `^<kaynak>:` ile başlamalı, `$` ile bitmeli, `ornek` ona uymalı.

    `durum: aktif` için ek şartlar (spec §11a "gri durumlu kaynaklar": `bilinmiyor`, `kisitli` ve
    `yazili_izin_gerekli` durumlarını yalnız kullanıcı onayı aktif yapar; onay `docs/izinler/` altına tarihli yazılır):

    - `robots` `izinli` ya da `yok_404` olmalı. `kisitli` ve `bilinmiyor` yalnız `<izinler_dizini>/<kimlik>-<tarih>.md`
      kullanıcı onayıyla aktif olabilir. `yasak` için istisna yoktur: onay dosyası da yasağı kaldırmaz.
    - `kosullar` `izinli` olmalı; yoksa aynı onay dosyası bulunmalı (tek dosya hem robots hem koşulları kapsar).
    - Onay dosyası yalnız ADIYLA sayılmaz: belgenin makine okunur başlığı geçerli olmalı ve `robots`/`kosullar` değerleri manifestle aynı olmalı
      (`IZIN_BASLIK_ZORUNLU`, `izin_belgesi_hatalari`). Başlıksız/uyuşmayan belgeler `izin_baslik`/`izin_uyusmazligi`/`izin_tarih` hatası verir.
    - Kaynağın HİÇBİR izin belgesinde kullanıcının yanıtını bekleyen yer tutucu (`<YANIT-…>`) ya da `karar: bekliyor` kalmamalı (`izin_yanit_bekliyor`). Geçerli bir belge kapıyı
      açmaya yeter, ama öbüründe sorulan soruyu yanıtlamaz: bu yüzden eski ve yeni bütün belgelere, onay gerekmeyen kaynakta da bakılır.
    - `egress` `worker`, `kap` ya da `tr` olmalı (`olculecek` henüz ölçülmemiştir). TR işçisi emekli olduğundan
      (2026-12-20) normal değer `worker`'dır; `kap` TLS köprüsü gerektiren kaynaklar içindir; `tr` geriye uyum için kabul edilir.
    - `kanarya.elle_dogrulandi`, `olcum.tarih` ve `olcum.rapor` dolu olmalı (rapor yoksa izinli hostlar ölçümle karşılaştırılamaz).
    - Sayısal `kanarya.govde.boyut` en az `KANARYA_AKTIF_ASGARI_BOYUT` olmalı (yazılmamışsa adaptörün varsayılanı geçerlidir).
    """
    hatalar: list[str] = []
    bugun = bugun or bugun_tr()

    def hata(kod: str, metin: str) -> None:
        hatalar.append(f"{m.kimlik}: [{kod}] {metin}")

    if m.kanarya.islem not in m.islemler:
        hata("kanarya_islem", f"kanarya işlemi {m.kanarya.islem!r} islemler listesinde yok ({', '.join(m.islemler)})")
    jeton_disi = [i for i in m.hiz.jeton.islemler if i not in m.islemler] if m.hiz.jeton is not None else []
    if jeton_disi:  # yazım hatası kovayı sessizce etkisiz bırakırdı
        hata("jeton_islem", f"hiz.jeton.islemler içinde islemler listesinde olmayan ad var: {', '.join(map(repr, jeton_disi))}")
    boyut = m.kanarya.govde.get("boyut")
    if isinstance(boyut, bool) or not isinstance(boyut, (int, float)):
        boyut = None  # yazılmamış; sayı olmayan değeri gövde şeması ve adaptör reddeder
    if boyut is not None and not boyut >= m.kanarya.beklenen_en_az:  # `not >=`: NaN de reddedilir
        hata("kanarya_boyut", f"kanarya.govde.boyut ({boyut}) beklenen_en_az'dan ({m.kanarya.beklenen_en_az}) küçük: kanarya kalıcı bozuk görünürdü")
    for host in m.izinli_hostlar:
        if not host.endswith(IZINLI_HOST_SONEKI) and host not in EK_IZINLI_HOSTLAR:
            hata("izinli_host", f"izinli host {host!r} {IZINLI_HOST_SONEKI} altında değil: kaynaklar yalnız kamu kurumu alan adlarından okunur")
    if m.kisisel_veri == "yuksek" and m.ham_saklama:
        hata("kisisel_veri", "kisisel_veri: yuksek olan kaynakta ham_saklama: false olmalı")
    for ad, deger in (("kanarya.elle_dogrulandi", m.kanarya.elle_dogrulandi), ("olcum.tarih", m.olcum.tarih)):
        if deger is not None and deger > bugun:
            hata("tarih_gelecek", f"{ad} {deger.isoformat()} gelecekte (bugün {bugun.isoformat()}): kanıt tarihi ileri yazılamaz")
    if m.kanarya.elle_dogrulandi is not None and m.olcum.tarih is not None and m.kanarya.elle_dogrulandi < m.olcum.tarih:
        hata(
            "tarih_sirasi",
            f"kanarya.elle_dogrulandi ({m.kanarya.elle_dogrulandi.isoformat()}) olcum.tarih'ten ({m.olcum.tarih.isoformat()}) önce olamaz: elle doğrulama ölçümden sonra yapılır",
        )

    if m.genel_adaptor is not None:
        ayar = m.genel_adaptor
        yetki = _yetki(ayar.adres)
        if yetki not in m.izinli_hostlar:
            hata("genel_adaptor", f"adres hostu {yetki!r} izinli_hostlar içinde yok ({', '.join(m.izinli_hostlar)})")
        if m.kimlik in BELGESI_YASAK and ayar.metin != "yok":
            hata("belge_yasak", f"metin: {ayar.metin} olamaz: belgelerin yolu robots.txt ile yasak, yalnız künye ve bağlantı verilir")
        if (ayar.metin == "izinli_bolumler") != bool(ayar.izinli_basliklar):
            hata("genel_adaptor", f"metin: {ayar.metin} iken izinli_basliklar {'boş' if not ayar.izinli_basliklar else 'dolu'} olamaz")
        if not any(yer in ayar.baslik for yer in BASLIK_YER_TUTUCULARI):
            hata("genel_adaptor", f"baslik {', '.join(BASLIK_YER_TUTUCULARI)} sözlerinden en az birini taşımalı: {ayar.baslik!r}")
        if ayar.taban is not None and _yetki(ayar.taban) != yetki:
            hata("genel_adaptor", f"taban hostu {_yetki(ayar.taban)!r} adres hostuyla ({yetki!r}) aynı olmalı")
        if (ayar.tip == "resmi_veri") != (m.veri is not None):
            hata("genel_adaptor", "tip: resmi_veri iken veri bloğu dolu olmalı" if m.veri is None else f"veri bloğu olan kaynakta tip: resmi_veri olmalı: {ayar.tip}")
        elif (ayar.tip == "resmi_veri") != (ayar.belge_turu is None):
            hata("genel_adaptor", f"tip: {ayar.tip} iken belge_turu {'boş olamaz' if ayar.belge_turu is None else 'yazılmaz'}")
        for ad in ayar.belge_ana_makineleri or ():
            if ad not in m.izinli_hostlar:
                hata("genel_adaptor", f"belge_ana_makineleri: {ad!r} izinli_hostlar içinde yok ({', '.join(m.izinli_hostlar)})")
        if ayar.belge_ana_makineleri is not None:  # fazladan ada listenin bağlantısı gidemez ama belgenin yönlendirmesi giderdi
            for ad in m.izinli_hostlar:
                if ad != yetki and ad not in ayar.belge_ana_makineleri:
                    hata("genel_adaptor", f"izinli_hostlar: {ad!r} ne listenin ne belge_ana_makineleri'nin adı")
        if ayar.kimlik_dosya_adindan and ayar.kimlik_kalibi is not None:
            hata("genel_adaptor", "kimlik_dosya_adindan ile kimlik_kalibi birlikte yazılamaz: kimliğin nereden okunduğu belirsiz kalır")
        if ayar.alanlar.sayi is None and ayar.kimlik_kalibi is None and not ayar.kimlik_dosya_adindan:
            hata("genel_adaptor", "alanlar.sayi ve kimlik_kalibi ikisi birden null olamaz: belgenin kimliği kurulamaz")
        elif ayar.tip == "karar" and ayar.alanlar.sayi is None:
            hata("genel_adaptor", "tip: karar iken alanlar.sayi null olamaz")
        if ayar.kimlik_kalibi is not None and (grup := _grup_sayisi(ayar.kimlik_kalibi)) != 1:
            hata("genel_adaptor", f"kimlik_kalibi tam bir grup taşımalı ({'derlenemedi' if grup is None else f'{grup} grup var'}): {ayar.kimlik_kalibi!r}")
        if ayar.benzeri is not None and _grup_sayisi(ayar.benzeri) is None:
            hata("genel_adaptor", f"benzeri geçerli bir düzenli ifade olmalı: {ayar.benzeri!r}")
        if ayar.satir_sayaci is not None:
            if ayar.satir_sayaci.alan_son is not None and ayar.satir_sayaci.alan_bas is None:
                hata("genel_adaptor", "satir_sayaci.alan_son yazılıysa alan_bas da yazılır")
            for alan, soz in ayar.satir_sayaci.model_dump().items():
                if soz is not None and "\\" in soz:
                    hata("genel_adaptor", f"satir_sayaci düz metindir, düzenli ifade değil: {alan}: {soz!r}")
                elif soz is not None and _BAGLANTIYA_BAKAN.search(soz):
                    hata("genel_adaptor", f"satir_sayaci bağlantıya bakamaz (adres, href, dosya uzantısı): bağlantısı bozulan satır sayılmazdı: {alan}: {soz!r}")

    if m.metin is not None and m.genel_adaptor is not None:
        hata("metin", "üst düzey metin, genel_adaptor yazan kaynakta kullanılmaz: metni bloğun kendi metin alanı kapatır")
    if m.metin == "yok" and m.kanarya.islem == "getir":
        hata("metin", "metin: yok iken kanarya getir isteyemez: kapı bu işlemi geri çevirir, kanarya kalıcı bozuk görünürdü")

    if m.veri is not None and (ileti := _veri_kimligi_hatasi(m.kimlik, m.veri)) is not None:
        hata("veri", ileti)

    if m.durum == "aktif":
        istisna_gerekir = (m.robots not in ROBOTS_AKTIF_ICIN and m.robots != "yasak") or m.kosullar != "izinli"
        onay_var = False
        if istisna_gerekir:
            belgeler = _izin_belgeleri(m.kimlik, izinler_dizini)
            sonuclar = [(yol, izin_belgesi_hatalari(m, yol, tarih_adi, bugun)) for tarih_adi, yol in belgeler]
            onay_var = any(not h for _yol, h in sonuclar)
            if belgeler and not onay_var:  # belge VAR ama hiçbiri geçerli değil: en yeni belgenin nedenleri
                yol, nedenler = sonuclar[0]
                for kod, metin in nedenler:
                    hata(kod, f"{yol.name}: {metin}")
        for _tarih, yol in _izin_belgeleri(m.kimlik, izinler_dizini):
            if bekleyen := _bekleyen_yanitlar(yol):
                hata("izin_yanit_bekliyor", f"{yol.name}: kullanıcının yanıtı bekleniyor ({', '.join(bekleyen)}); yanıt yazılmadan kaynak aktif olamaz")
        if m.robots == "yasak":
            hata("robots", "robots 'yasak' olan kaynak aktif olamaz (istisna yok: docs/izinler onayı da yasağı kaldırmaz)")
        elif m.robots not in ROBOTS_AKTIF_ICIN and not onay_var:
            hata(
                "robots",
                f"robots {m.robots!r} olan kaynak aktif olamaz: izinli ya da yok_404 olmalı ya da "
                f"docs/izinler/{m.kimlik}-<YYYY-AA-GG>.md kullanıcı onayı bulunmalı",
            )
        if m.kosullar != "izinli" and not onay_var:
            hata(
                "kosullar",
                f"kosullar {m.kosullar!r} olan kaynak aktif olamaz: izinli olmalı ya da "
                f"docs/izinler/{m.kimlik}-<YYYY-AA-GG>.md kullanıcı onayı bulunmalı",
            )
        if m.egress not in EGRESS_AKTIF_ICIN:
            hata("egress", f"egress {m.egress!r}: aktif kaynak için egress ölçülüp tr, worker ya da kap atanmış olmalı")
        if m.kanarya.elle_dogrulandi is None:
            hata("kanarya", "aktif kaynakta kanarya.elle_dogrulandi dolu olmalı (kanarya elle doğrulanmamış)")
        if m.olcum.tarih is None:
            hata("olcum", "aktif kaynakta olcum.tarih dolu olmalı")
        if m.olcum.rapor is None:
            hata("olcum", "aktif kaynakta olcum.rapor dolu olmalı (izinli_hostlar ölçüm raporuyla karşılaştırılır)")
        if boyut is not None and not boyut >= KANARYA_AKTIF_ASGARI_BOYUT:
            hata("kanarya_boyut", f"aktif kaynakta kanarya.govde.boyut en az {KANARYA_AKTIF_ASGARI_BOYUT} olmalı: {boyut}")
    return hatalar


def kova_hatalari(manifestler: Mapping[str, KaynakManifest]) -> list[str]:
    """Aynı kovadaki manifestler aynı `hiz` (`jeton` dahil) ve `devre_kesici_sn` değerini taşımalı (kova ortak sınırdır)."""
    hatalar: list[str] = []
    ilk: dict[str, KaynakManifest] = {}
    for kimlik in sorted(manifestler):
        m = manifestler[kimlik]
        onceki = ilk.setdefault(m.kova, m)
        if (m.hiz, m.devre_kesici_sn) != (onceki.hiz, onceki.devre_kesici_sn):
            hatalar.append(
                f"{m.kimlik}: [kova_hiz] kova {m.kova!r} {onceki.kimlik} ile aynı hız ve devre kesici süresini taşımalı"
            )
    return hatalar


# --- toplu doğrulama (sources/validate.py) -----------------------------------------


OLCUM_RAPOR_DIZINI = ("docs", "olcum")
RAPOR_OKUMA_SINIRI = 8 * 1024 * 1024


def _raporda_geciyor(host: str, icerik: str) -> bool:
    """`host`, küçük harfli `icerik`te bağımsız bir ana makine adı olarak geçiyor mu? Daha uzun bir adın başı, ortası ya da sonu sayılmaz
    (`www.kvkk.gov.tr` geçmesi `kvkk.gov.tr`'yi, `a.gov.tr.example.com` geçmesi `a.gov.tr`'yi kanıtlamaz)."""
    return re.search(rf"(?<![a-z0-9.-]){re.escape(host)}(?![a-z0-9-]|\.[a-z0-9])", icerik) is not None


def _rapor_hatalari(kok: Path, m: KaynakManifest) -> list[tuple[str, str]]:
    """`olcum.rapor`un (kod, metin) hataları. Rapor `kok/docs/olcum/` altında var olan bir dosya olmalı ve KAYNAĞI anmalı (kimlik ya da izinli ana makinelerden biri):
    depodaki herhangi bir dosya (ör. `docs/izinler/.gitkeep`) ölçüm kanıtı sayılmaz (son inceleme 4/5 I-2).

    Ayrıca (yeniden inceleme 3 Y-M7) rapor ölçüm gününü (`olcum.tarih`, YYYY-AA-GG) ve HER izinli host'u adıyla anmalı: ölçülmemiş bir host izin
    listesine giremez (`izinli_host`). Raporun içeriğinin doğruluğunu kod bilemez; `docs/olcum/` bu yüzden CODEOWNERS'tadır."""
    rapor = m.olcum.rapor
    if rapor is None:
        return []
    yol = (kok / rapor).resolve()
    dizin = kok.joinpath(*OLCUM_RAPOR_DIZINI).resolve()
    if not yol.is_relative_to(dizin):
        return [("olcum_rapor", f"olcum.rapor docs/olcum/ altında olmalı: {rapor}")]
    if not yol.is_file():
        return [("olcum_rapor", f"olcum.rapor deponun içinde var olan bir dosya olmalı: {rapor}")]
    try:
        with yol.open("rb") as akis:
            icerik = akis.read(RAPOR_OKUMA_SINIRI).decode("utf-8", errors="ignore").lower()
    except OSError as hata:
        return [("olcum_rapor", f"olcum.rapor okunamadı: {rapor}: {hata}")]
    hatalar: list[tuple[str, str]] = []
    if m.kimlik.lower() not in icerik and not any(host in icerik for host in m.izinli_hostlar):
        hatalar.append(("olcum_rapor", f"olcum.rapor bu kaynağı anmıyor ({m.kimlik} ya da {', '.join(m.izinli_hostlar)} geçmeli): {rapor}"))
    if m.olcum.tarih is not None and m.olcum.tarih.isoformat() not in icerik:
        hatalar.append(("olcum_rapor", f"olcum.rapor ölçüm gününü (olcum.tarih {m.olcum.tarih.isoformat()}) anmıyor: {rapor}"))
    for host in m.izinli_hostlar:
        if not _raporda_geciyor(host, icerik):
            hatalar.append(("izinli_host", f"izinli host {host!r} ölçüm raporunda adıyla geçmiyor ({rapor}): ölçülmemiş host izin listesine giremez"))
    return hatalar


def dogrula_hepsi(kok: Path, kaynaklar: Path | None = None, bugun: date | None = None) -> list[str]:
    """Depo kökündeki (`kok`) bütün kaynak manifestlerini ve kapalı listeyi doğrular; hata iletilerini döner.

    `kaynaklar` verilmezse `kok/sources` kullanılır. Şema `kok/contract/schemas`, izinler `kok/docs/izinler`
    dizinindendir; `olcum.rapor` yolları `kok`a göredir ve `docs/olcum/` altında olmalıdır. Her manifestin bütün izin belgelerinin YAPISI
    (başlık, kimlik, tarih) denetlenir; değerlerin manifestle eşitliği, belgenin kapıyı açtığı durumda (`politika_hatalari`) aranır. `bugun`: bkz. `politika_hatalari`.
    """
    kaynaklar = kaynaklar or kok / "sources"
    bugun = bugun or bugun_tr()
    sema_dizini = kok / "contract" / "schemas"
    izinler = kok / "docs" / "izinler"
    hatalar: list[str] = []
    manifestler: dict[str, KaynakManifest] = {}

    yollar = _manifest_yollari(kaynaklar)
    if not yollar:
        hatalar.append(f"{kaynaklar}: [manifest_yok] hiç manifest bulunamadı")
    for yol in yollar:
        try:
            ham = yaml_oku(yol)
        except ManifestHatasi as hata:
            hatalar.append(f"{yol.name}: [yaml] {hata}")
            continue
        sema = manifest_sema_hatalari(ham, sema_dizini)
        if sema:
            hatalar.extend(f"{yol.name}: [sema] {s}" for s in sema)
            continue
        try:
            m = KaynakManifest.model_validate(ham)
        except ValidationError as hata:  # şema geçti, model reddetti (ör. takvimde olmayan tarih)
            hatalar.append(f"{yol.name}: [model] {_pydantic_ozeti(hata)}")
            continue
        if m.kimlik != yol.stem:
            hatalar.append(f"{yol.name}: [dosya_adi] dosya adı kimlikle ({m.kimlik!r}) aynı olmalı")
            continue
        manifestler[m.kimlik] = m
        hatalar.extend(politika_hatalari(m, izinler, bugun))
        for tarih_adi, belge in sorted(_izin_belgeleri(m.kimlik, izinler)):
            yapi = izin_belgesi_hatalari(m, belge, tarih_adi, bugun, manifestle_karsilastir=False)
            hatalar.extend(f"{m.kimlik}: [{kod}] {belge.name}: {metin}" for kod, metin in yapi)
        hatalar.extend(f"{m.kimlik}: [{kod}] {metin}" for kod, metin in _rapor_hatalari(kok, m))
    hatalar.extend(kova_hatalari(manifestler))

    kapali_yolu = kaynaklar / KAPALI_DOSYASI
    if not kapali_yolu.is_file():
        hatalar.append(f"{KAPALI_DOSYASI}: [kapali] dosya yok: {kapali_yolu}")
        return hatalar
    try:
        kapali_ham = yaml_oku(kapali_yolu)
    except ManifestHatasi as hata:
        hatalar.append(f"{KAPALI_DOSYASI}: [yaml] {hata}")
        return hatalar
    sema = kapali_sema_hatalari(kapali_ham, sema_dizini)
    if sema:
        hatalar.extend(f"{KAPALI_DOSYASI}: [sema] {s}" for s in sema)
        return hatalar
    try:
        kapali = KapaliDosyasi.model_validate(kapali_ham).kapali
    except ValidationError as hata:
        hatalar.append(f"{KAPALI_DOSYASI}: [model] {_pydantic_ozeti(hata)}")
        return hatalar
    manifest_kimlikleri = {yol.stem for yol in yollar} | set(manifestler)  # geçersiz manifest de kimliği tutar
    gorulen: set[str] = set()
    for k in kapali:
        if k.kimlik in gorulen:
            hatalar.append(f"{k.kimlik}: [kapali_tekrar] kapalı listede birden çok kez var")
        gorulen.add(k.kimlik)
        if k.kimlik in manifest_kimlikleri:
            hatalar.append(f"{k.kimlik}: [kapali_cakisma] hem manifest hem kapalı kaynak olamaz")
    return hatalar
