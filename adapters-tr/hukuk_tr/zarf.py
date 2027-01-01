"""Ortak sözleşme tipleri (Task 1).

Bu modül `contract/schemas/zarf.schema.json` ve `contract/schemas/isci.schema.json`
dosyalarının, ayrıca TS tarafındaki `gateway/src/tipler.ts` ile `gateway/src/zarf.ts`
dosyalarının Python karşılığıdır. Üçü de `contract/fixtures/` altındaki aynı fixture'ları
doğrular.

Kurallar (üç uygulamada da aynıdır):

- Bilinmeyen alan reddedilir; tipler sıkıdır (`"5"` bir tamsayı, `"true"` bir bool sayılmaz).
  Sıkılık `_Taban.model_config` ile bütün modellere uygulanır; yeni modeller `_Taban`'dan türemelidir.
- Null alabilen iç tip alanları atlanabilir ve atlanırsa `None` sayılır. Boş liste alanları
  (`uyarilar`, `es_kimlikler`, `cocuklar`) da atlanabilir. `Zarf`'ın kendi anahtarları açıkça yazılır.
- `validity_signal`, `bayatlik` ve `consensus_signal` Aşama 2 için ayrılmıştır; Aşama 1'de yalnız
  `None` olabilir.
- `tip` ayırıcı alanı Python'da varsayılan değerle gelir; JSON'da her zaman yazılır.
"""

import re
from datetime import date, datetime
from typing import Annotated, Any, Generic, Literal, TypeVar, Union

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    model_serializer,
    model_validator,
)

# --- sabitler (şema ile senkron; testler denetler) ---------------------------------

SEBEPLER = (
    "insan_dogrulamasi",
    "zaman_asimi",
    "baglanti_kesildi",
    "ayristirma",
    "ayristirma_kaymasi",
    "tls",
    "hiz_siniri",
    "indeks_yok",
    "pdf_donusturulemedi",
    "tr_isci_cevrimdisi",
    "izin_bekliyor",
    "kaynak_aktif_degil",
)
"""`http_<kod>` dışındaki sebepler. `http_<kod>` için `HTTP_SEBEBI_KALIBI` kullanılır."""

HTTP_SEBEBI_KALIBI = r"^http_[0-9]{3}$"

KAPSAM_NOTLARI = ("kamuya_acik_kaynak_yok", "secki", "kaynak_kapali")
"""`kapsam_notu` null da olabilir. Öncelik: kamuya_acik_kaynak_yok > kaynak_kapali > secki."""

BILINEN_UYARILAR = (
    "filtre_yok_sayildi",
    "sonuc_tavani_kesildi",
    "boyut_kirpildi",
    "eslesme_belirsiz",
    "kunye_metin_tarih_uyusmaz",
    "bedesten_metin_servisi_yok",
    "fikra_duzeyi_desteklenmiyor",
    # fıkraları numaralı maddede istenen fıkra ya da bent yok (kapı: mevzuat_getir, toplu_sorgu)
    "fikra_yok",
    "ust_karar_kunyesi_secim_yanliligi",
    "kaynaklar_celisiyor",
    "ayristirma_kaymasi_olasi",
    "eksik_esas_no",
    "esas_no_bicimi",
    "tr_uri_uretilemedi",
    "tertip_bilinmiyor",
    "mulga_mevzuat",
    "metin_eski_olabilir",
    "bekleyen_degisiklik",
    "govde_resim_olabilir",
    "istemci_tarafi_suzme",
    "extract_sorgusuz",
    "extract_eslesme_yok",
    "extract_paragraf_kirpildi",
    "skeleton_kunye_tavani_asti",
    "devam_imleci_verilemedi",
    "kanarya_yok",
    "kanarya_eski",
    "ayiklanamayan_atif_olasi",
    "olumsuz_bulgu_var",
    # uyum katmanı (`uyum_kontrol`, `sema_tara`; yalnız kapıda üretilir)
    "hukuki_gorus_degildir",
    "ayristirma_kismi",
    "katalog_kapsami_yok",
    "veri_yeri_cozulmedi",
    "sutun_bulunamadi",
    "paket_bulunamadi",
    "isaretci_aranamadi",
    "girdi_kirpildi",
    "yanit_kirpildi",
    "yanit_hedefi_asildi",
    "celiski_taramasi_kismi",
    "nobet_guncel_degil",
    # arşiv katmanı (arşiv temeli; kapıda üretilir)
    "bayat_veri",
    "sicak_tavan",
    "takip_kaynak_kapali",
    "tavan_denetimi_yapilamadi",
    # karar_ara (şerit A; kapıda üretilir)
    "sorgu_dar_olabilir",
    # kararın andığı madde karardan sonra değişmiş (kapı: karar_getir, karsi_tez_tara)
    "underlying_norm_amended",
    # canlı kaynak madde numarasının harfini ayırmaz (kapı: karsi_tez_tara)
    "madde_harfi_ayrilamaz",
    # süre hesabı (kapı: hesapla)
    "iki_tarih",
    "hesaplanamadi",
    "metin_karsilastirilamadi",
    # toplu iş (kapı: toplu_sorgu)
    "toplu_eksik",
    # Reklam Kurulu metninde, SPK bülteninde ya da Uyuşmazlık Mahkemesi kararında açık kalmış bir kişi adı olabilir (bilgidir)
    "ucuncu_kisi_adi_kalabilir",
    # açılan kurum belgesinin kendi numarası okunamadı: istenen belge olduğu doğrulanamadı (kapı: karar_getir, kurum_karari_getir, toplu_sorgu)
    "kimlik_dogrulanamadi",
    # Rekabet Kurulu aramasında tam ifade bulunamadı, tırnaksız arandı (kapı: kurum_karari_ara, toplu_sorgu)
    "sorgu_genisletildi",
    # liste_belge: satır sayacı sayfadaki belgelerden azını saydı, sayfaya uymuyor; eksik satır olabilir (kapı: kurum_karari_ara)
    "satir_sayaci_uyusmuyor",
    # verilen paragraf ya da alıntı kararın kapanışından sonradır: karşı oy, çoğunluğun sözü değil (kapı: karar_getir, kunye_dogrula)
    "karsi_oy_paragrafi",
    # sorguya uyan paragrafların bir bölümü özüte sığmadı (kapı: karar_getir)
    "extract_kesildi",
    # konu kanun maddelerinde aranamadı: arşiv yok ya da boş (kapı: mevzuat_ara)
    "konu_aranmadi",
    # arşiv boş; yükleme durdu (kapı: kaynak_saglik)
    "arsiv_bos",
    "arsiv_yukleme_durdu",
)
"""`uyari` ve `uyarilar` serbest dizgi listesidir; bunlar bilinen değerlerdir.

`kanarya_yok` ve `kanarya_eski` kapıda (`kaynak_saglik`) üretilir: aktif kaynağın son kanaryası yok ya da 36 saatten eski (sağlık kanıtsız).
`mulga_mevzuat` kapıda (`mevzuat_getir`) üretilir: belge yürürlükten kaldırılmış mevzuattır (`tr://mulga/<no>`).
`metin_eski_olabilir` kapıda (`mevzuat_getir`) üretilir: belge yönetmelik ya da tebliğdir, kaynak bunların metnini güncel tutmuyor;
ya da madde, tam metinden eski olabilen madde listesinden ya da arşivin kısmi kaydından alınmıştır.
`bekleyen_degisiklik` kapıda (`mevzuat_getir`, `kunye_dogrula`) üretilir: ileride yürürlüğe girecek değişiklik metne işlenmemiş, yalnız dipnotta yazar;
`govde_resim_olabilir` kapıda üretilir: belgenin en az bir sayfasında yazının yerinde resim olabilir, dönen metin eksik olabilir (`pdf_metne` bunu saptamaz)."""

BILINEN_UYARI_ONEKLERI = (
    "bilinmeyen_tur:",
    "mukerrer_sayi_var:",
    "bayat_kural:",
    "veri_yeri_filtre_disi:",
    "yurt_disi_dogrulanmadi:",
    "profil_sema_celisiyor:",
    "profil_celiskisi:",
    "kaynagi_degisti:",
    "arsiv_kolu_hata/",
    "arsiv_kolu_atlandi/",
    "arsiv_kolu_kesildi/",
    "kota_yuzde_80:",
    "okunamayan_satir/",
    # arşivin sağlığı (kapı: kaynak_saglik)
    "takip_geride:",
    "arsiv_is_dustu:",
    "arsiv_olu_ileti:",
    "kota_dolu:",
)
"""`<önek><değer>` biçiminde gelen bilinen uyarılar (ör. `bilinmeyen_tur:YENITUR`: Bedesten'de tanınmayan `itemType`;
`mukerrer_sayi_var:2`: Resmî Gazete gün fihristi 2. mükerrer sayının fihristine bağlanıyor, `fihrist(gun, mukerrer=2)` ile sorulur).
Uyum katmanı: `bayat_kural:<kural kimliği>`, `veri_yeri_filtre_disi:<kural kimliği>`, `yurt_disi_dogrulanmadi:<paket>`,
`profil_sema_celisiyor:<profil alanı>`, `profil_celiskisi:<alan a>+<alan b>` (profilde açıkça bildirilen iki alanın değeri birbiriyle bağdaşmıyor; yalnız uyarı, sonuç değişmez),
`kaynagi_degisti:<kural kimliği>` (kuralın dayandığı madde değişmiş ya da alıntısı orada bulunamamış; kural henüz düzeltilmedi).
Arşiv katmanı: `arsiv_kolu_hata/<alt>` (arşiv kolu bir alt sorgusunda düştü; canlı kol etkilenmez), `arsiv_kolu_atlandi/<alt>` (arşiv kolu ya da bir
alt sorgusu bilerek atlandı), `arsiv_kolu_kesildi/<alt>` (arşiv sonucu kesildi), `kota_yuzde_80:<kalem>` (`kaynak_saglik`: arşiv kota kalemi tavanının %80'ine ulaştı;
operasyon bilgisi, caveat değil). `okunamayan_satir/<sayı>` (kurum listesi): sayfada sayılan ama verilemeyen satır."""

DURUMLAR = ("sonuc_var", "sonuc_yok", "kaynak_erisilemedi")
AGENT_ACTION_HINTLERI = ("auto_proceed", "proceed_with_caveat", "require_human_review")
KAYNAK_DURUMLARI = ("tamam", "erisilemedi")
ILK_DERECE_KAYNAKLARI = ("dogrudan_metin", "ust_karar_kunyesi", "ust_karardan_cikarim")
RG_BICIMLERI = ("htm", "pdf")
YURURLUKTE_DEGERLERI = ("yururlukte", "mulga", "degisti", "bilinmiyor")
HATA_KODLARI = (
    "bulunamadi",
    "kunye_uyusmaz",
    "alinti_yok",
    "metin_erisilemedi",
    "kaynak_erisilemedi",
    "butce_asildi",
)
SAGLIK_DEGERLERI = ("saglikli", "bozuk", "devre_acik", "tr_isci_cevrimdisi", "aktif_degil")
BELGE_ROLLERI = ("ana", "gerekce")
KURAL_ALANLARI = ("kvkk", "e_ticaret", "ticari_ileti", "internet", "odeme", "bankacilik", "saglik", "kamu")
DONEN_DURUMLAR = ("kaynak_dogrulandi", "ajan_incelemeli", "hukukcu_onayli")
CELISKI_TARAMALARI = ("yapilmadi", "kismi", "yapildi")
DOGRULAMA_KAYNAKLARI = ("arsiv_tohum", "mevzuat_gov", "bedesten", "kvkk")
KAYNAK_KOLLARI = ("canli", "arsiv_sicak", "arsiv_soguk", "arsiv_tohum")
"""Sonucun hangi koldan geldiği: `canli` (kaynak sitesi), `arsiv_sicak` (canlıdan okunup sıcak arşive alınmış), `arsiv_soguk` (CC0 korpus), `arsiv_tohum`
(hazır açık veri tohumu). Alan yoksa sonuç canlıdır."""
TAMLIKLAR = ("tam", "kismi")
"""`kismi` belge (tek madde okuması, kesilmiş metin) asla tam metin diye dönmez."""
RESMI_LINK_TURLERI = ("belge", "arama_sayfasi")
"""`belge`: belgenin kendi sayfası; `arama_sayfasi`: kaynağın resmî arama sayfası (ajan künye ile orada arar)."""
KUNYE_DOGRULAMA_KAYNAKLARI = ("canli", "arsiv")
"""Künyenin doğrulandığı kaynak (`kunye_dogrula`). Arşivde bulunmamak yokluk kanıtı değildir."""
SONUC_TURLERI = (
    "onama",
    "duzelterek_onama",
    "bozma",
    "karma",
    "istemin_reddi",
    "kaldirma",
    "esastan_ret",
    "ihlal",
    "ihlal_yok",
    "iptal",
    "ret",
    "kabul_edilemez",
    "gonderme",
    "usul",
    "okunamadi",
)
"""Kararın sonuç türü. `usul`: geri çevirme ve incelenmeden iade, devir, düşme, karar verilmesine yer olmadığı, görev/yetki uyuşmazlığının çözümü, dava dilekçesinin reddi.
`gonderme`: dosyanın başka bir yere gönderilmesi, tevdi (görevsizlik ve ek tebliğname için Başsavcılığa gönderme dahil)."""
DAYANAK_DURUMLARI = ("karardan_sonra_degisti", "yururluk_belirsiz", "not_bulunamadi", "denetlenemedi")
DEGISIKLIK_TURLERI = ("degisik", "ek", "mulga", "iptal", "yeniden_duzenleme")
DEGISIKLIK_KAPSAMLARI = ("butun", "parca", "belirsiz")
DEGISIKLIK_KAYNAKLARI = ("metin", "dipnot")
DOKTRIN_KAYNAKLARI = ("crossref", "doaj", "openaire")
KONU_YERLERI = ("degerlendirme", "belirsiz", "degerlendirme_disinda")
"""Konunun sözlerinin kararda geçtiği yer. `degerlendirme`: mahkemenin bir cümlesinde, yan yana; `belirsiz`: mahkemenin sözünde ama dağınık, kimin sözü olduğu okunamadı ya da etiket bu mahkemede yazılmıyor (`konu_yeri_nedeni`). Kararın konuyu çözdüğünü göstermez."""
BOLUM_DURUMLARI = ("tamam", "kismi", "bos", "istenmedi", "yapilamadi")
"""`karsi_tez_tara` bölümünün durumu; `tamam` ve `kismi` dışında `neden` zorunludur."""
SURE_SECENEKLERI = (
    "kvkk_basvuru_yaniti",
    "kvkk_kurula_sikayet",
    "kvkk_kurula_belge",
    "kvkk_kurul_karari_uygulama",
    "kvkk_standart_sozlesme_bildirimi",
    "cayma",
    "mal_teslimi",
    "kvkk_cezasina_dava",
    "tuketici_cezasina_dava",
    "kabahat_cezasina_basvuru",
    "ceza_indirimli_odeme",
    "hukuk_cevap_dilekcesi",
    "hukuk_istinaf_temyiz",
    "idari_dava",
    "idari_istinaf_temyiz",
    "odeme_emrine_itiraz",
    "ise_iade_arabuluculuk",
    "ise_iade_davasi",
    "hakem_heyeti_itiraz",
    "idari_para_cezasi",
    "listede_yok",
)
"""`hesapla`nın süreleri ve iki ek seçeneği."""
HESAP_DURUMLARI = ("tek_tarih", "iki_tarih", "hesaplanamadi")
HESAP_NEDENLERI = (
    "sure_listede_yok",
    "kanun_bilinmiyor",
    "baska_yol_var",
    "kosul_gerekli",
    "kural_yayinda_degil",
    "kural_bayat",
    "kural_o_tarihte_yoktu",
    "tatil_listesi_yok",
    "madde_degismis",
)
"""Tarih verilmemesinin nedenleri, bakılma sırasıyla."""
HESAP_OKUMALARI = ("tek", "en_erken", "en_gec")
HESAP_KARSILASTIRMA_DURUMLARI = ("ayni", "degismis", "karsilastirilamadi", "yapilmadi")
TOPLU_NEDENLERI = ("istek_payi", "sure", "hiz_siniri", "kaynak_hizi", "kaynak_engeli", "kapi_hatasi", "okuma_payi", "yer_yok", "girdi_hatasi", "ic_hata", "kayit_gelmedi")
"""`toplu_sorgu`da bir işin yapılamamasının ya da yarım kalmasının nedenleri."""
TOPLU_ARACLARI = ("kunye_dogrula", "karar_ara", "mevzuat_ara", "kurum_karari_ara", "karar_getir", "mevzuat_getir")
TOPLU_KOSULARI = ("tam", "yarim")
TOPLU_ADAY_ARAMALARI = ("tam", "yarim", "yapilamadi")
VERI_YERLERI = ("serbest", "kosullu", "yurt_ici_zorunlu", "belirlenemedi")
UYUM_VERI_YERI_FILTRE_DISI_NEDENLERI = ("tetik_bilinmiyor", "bayat")
UYUM_TETIK_DURUMLARI = ("tetiklendi", "bekliyor")
SEMA_GUVENLERI = ("yuksek", "orta")
SAKLAMA_DURUMLARI = ("tek_sure", "aralik", "birden_cok_baslangic", "sure_celiskisi", "metinde", "sure_yok", "kosullu")
SAKLAMA_ROLLERI = ("en_az", "en_cok")
SAKLAMA_BIRIMLERI = ("yil", "ay", "gun")
NOBET_DURUMLARI = ("guncel", "guncel_degil")
NOBET_NEDENLERI = ("alinti_yok", "madde_yok", "metin_degisti")
PROFIL_ALANLARI = (
    "sektor",
    "kisisel_veri",
    "veri_isleme_rolu",
    "ozel_nitelikli_veri",
    "cocuk_kullanici",
    "kullanici_ulkeleri",
    "sunucu_ulkeleri",
    "yurt_disi_aktarim",
    "aktarim_dayanagi",
    "odeme_alma",
    "elektronik_ticaret",
    "ticari_ileti",
    "calisan_sayisi",
    "yillik_bilanco_tl",
    "kamu_kurumu_musterisi",
    "log_tutma",
    "b2c_satis",
    "aracilik_hizmeti",
    "internet_hizmet_rolleri",
    "dijital_icerik",
    "aktarim_kurul_izni",
    "odeme_hizmeti_sunma",
    "elektronik_para_ihraci",
    "banka_hizmet_saglayicisi",
    "kritik_altyapi",
    "siber_guvenlik_urun_hizmeti_sunma",
    "abonelik_modeli",
    "isleme_sartlari",
    "yurt_ici_aktarim",
    "isletme_turu",
)
"""Modellerdeki `Literal` türleri bu sabitlerden türetilir; şema ile eşitliği testler denetler."""

TARIH_KALIBI = r"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"
ZAMAN_KALIBI = (
    r"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])"
    r"T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,6})?\+03:00$"
)
"""Saniyenin 1–6 haneli kesri olabilir (Python `isoformat()` mikrosaniye yazar); saat dilimi yalnız +03:00."""

RESMI_LINK_KALIBI = r"\S"
"""`resmi_link` en az bir boşluk olmayan karakter içerir."""

HAM_B64_AZAMI_BAYT = 2 * 1024 * 1024
HAM_B64_AZAMI_KARAKTER = 4 * ((HAM_B64_AZAMI_BAYT + 2) // 3)
"""2 MiB'lık ham baytın base64 uzunluğu. Daha büyük belgede `ham_b64` None olur."""


def sebep_gecerli_mi(deger: object) -> bool:
    """`sebep` değeri sabit listede ya da `http_<kod>` biçiminde mi?"""
    return isinstance(deger, str) and (deger in SEBEPLER or re.fullmatch(HTTP_SEBEBI_KALIBI, deger) is not None)


# --- ortak alan tipleri ------------------------------------------------------------


def _sebep_kontrol(deger: str) -> str:
    if not sebep_gecerli_mi(deger):
        raise ValueError(f"bilinmeyen sebep: {deger!r}")
    return deger


def _tarih_oku(deger: Any) -> date:
    if isinstance(deger, date) and not isinstance(deger, datetime):
        return deger
    if isinstance(deger, str) and re.fullmatch(TARIH_KALIBI, deger):
        try:
            return date.fromisoformat(deger)
        except ValueError as hata:
            raise ValueError("takvimde olmayan tarih") from hata
    raise ValueError("tarih YYYY-AA-GG biçiminde olmalı")


def _zaman_kontrol(deger: str) -> str:
    if re.fullmatch(ZAMAN_KALIBI, deger) is None:
        raise ValueError("zaman YYYY-AA-GGTSS:DD:SS[.f]+03:00 biçiminde olmalı (kesir 1–6 hane)")
    try:
        date.fromisoformat(deger[:10])
    except ValueError as hata:
        raise ValueError("takvimde olmayan tarih") from hata
    return deger


Sebep = Annotated[str, AfterValidator(_sebep_kontrol)]
Tarih = Annotated[date, BeforeValidator(_tarih_oku)]
IstanbulZamani = Annotated[str, AfterValidator(_zaman_kontrol)]
ResmiLink = Annotated[str, Field(pattern=RESMI_LINK_KALIBI)]
TrUri = Annotated[str, Field(pattern=r"^tr://")]
Sayac = Annotated[int, Field(ge=0)]
Uclu = bool | Literal["bilinmiyor"]
"""`true | false | "bilinmiyor"`."""
KapsamNotu = Literal[*KAPSAM_NOTLARI]


class _Taban(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


def _yalniz_true(deger: Any) -> Any:
    if deger is not True:
        raise ValueError("yalnız JSON true olabilir")
    return deger


SabitDogru = Annotated[Literal[True], BeforeValidator(_yalniz_true)]
"""`Literal[True]`, Python'da `1 == True` olduğundan `1` ve `1.0`'ı da kabul eder; JSON Schema ve zod yalnız `true` kabul eder."""


class _ArsivAlanlari(_Taban):
    """Arşiv alanları (hepsi isteğe bağlı): `Kunye`, `MevzuatKunye` ve `RGKalemi` bunlardan türer. Yoksa None."""

    kaynak_kolu: Literal[*KAYNAK_KOLLARI] | None = None
    alinma_zamani: IstanbulZamani | None = None
    arsiv_skoru: Annotated[float, Field(ge=0)] | None = None
    tamlik: Literal[*TAMLIKLAR] | None = None
    resmi_link_turu: Literal[*RESMI_LINK_TURLERI] | None = None
    dogrulama_kaynagi: Literal[*KUNYE_DOGRULAMA_KAYNAKLARI] | None = None

    @model_serializer(mode="wrap")
    def _bos_arsiv_alanlarini_yazma(self, isleyici: Any) -> dict[str, Any]:
        """Boş (None) arşiv alanları çıktıya YAZILMAZ: bu alanlar şemada isteğe bağlıdır ve Python adaptörleri onları hiç doldurmaz.
        Yazılsaydı her künye çıktısı altı `null` taşırdı (mevcut sabit çıktılar ve `additionalProperties: false` olan gömülü künyeler bozulurdu). Dolu alan yazılır."""
        veri = isleyici(self)
        for ad in ("kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik", "resmi_link_turu", "dogrulama_kaynagi", "eslesen_maddeler", "eslesen_bolumler", "sonraki_bolum", "aihm"):
            if veri.get(ad, 0) is None:
                del veri[ad]
        return veri


class _Ayrilmis(_Taban):
    """Aşama 2 için ayrılmış alanlar: Aşama 1'de yalnız None."""

    validity_signal: None = None
    bayatlik: None = None
    consensus_signal: None = None


# --- sonuç tipleri -----------------------------------------------------------------


class AltMahkeme(_Taban):
    ad: str
    tur: str
    esas_no: str | None = None
    karar_no: str | None = None


class AihmBilgisi(_Taban):
    """AİHM (HUDOC) kararının ek künyesi; yazmayan alan None."""

    dava_adi: str
    basvuru_nolari: list[str]
    belge_turu: str | None
    karar_veren: str | None
    maddeler: list[str] | None
    sonuc: list[str] | None
    onem: Annotated[int, Field(ge=1)] | None
    dil: str | None
    ceviren: str | None
    ecli: str | None


class Kunye(_ArsivAlanlari, _Ayrilmis):
    """Karar künyesi (`tip: "karar"`)."""

    tip: Literal["karar"]
    kaynak: str
    kimlik: str  # "<kaynak>:<id>"
    tur: str  # Bedesten itemType, "YARGITAY", "AYM_NORM" ya da "AYM_BIREYSEL"
    mahkeme: str
    daire: str | None = None
    esas_no: str
    karar_no: str | None = None  # AYM bireysel başvuru sonuçlarında karar numarası olmayabilir
    karar_tarihi: Tarih | None = None
    resmi_link: ResmiLink
    tr_uri: TrUri | None = None
    ilk_derece_kaynagi: Literal[*ILK_DERECE_KAYNAKLARI] | None = None
    alt_mahkeme: AltMahkeme | None = None
    es_kimlikler: list[str] = Field(default_factory=list)
    aihm: AihmBilgisi | None = None


class EslesenMadde(_Taban):
    """`mevzuat_ara` içerik aramasının bir madde isabeti (Görev 12b). `madde_no` arşivin parça numarası (`"49"`, `"5_a"`, `"53_ç"`, `"gecici_5"`, `"ek_2"`, `"mukerrer_298"`);
    `tr_uri` maddenin adresi (`…/m<n>`, önekli maddede `…/gecici-m<n>`; harfi adreste başka maddenin harfine katlanan madde (`53/Ç` → `m53-c`) ve adresi kurulamayan belge için None);
    `alinti` en çok 400 karakterlik maskeli parça alıntısı; `skor` arşiv sıra birleştirme skoru ya da atıf eşleşmesi (1): canlı sıralamayla karşılaştırılamaz."""

    madde_no: str
    tr_uri: TrUri | None
    alinti: str
    skor: Annotated[float, Field(ge=0)]


class MevzuatKunye(_ArsivAlanlari, _Ayrilmis):
    """Mevzuat künyesi (`tip: "mevzuat"`). `eslesen_maddeler` (isteğe bağlı, Görev 12b): yalnız `mevzuat_ara` içerik aramasında eşleşen madde parçaları; boşsa çıktıya yazılmaz."""

    tip: Literal["mevzuat"]
    kaynak: str
    kimlik: str  # "bedesten_mevzuat:<mevzuatId>" ya da "mevzuat_gov:<tur>.<tertip>.<no>"
    mevzuat_no: str
    ad: str
    tur: str
    tertip: str | None = None
    rg_tarihi: Tarih | None = None
    rg_sayisi: str | None = None
    gerekce_id: str | None = None
    resmi_link: ResmiLink
    tr_uri: TrUri | None = None
    eslesen_maddeler: list[EslesenMadde] | None = None


KanunNo = Annotated[str, Field(pattern=r"^[0-9]{1,5}$")]
DoluMetin = Annotated[str, Field(pattern=r"[^\s\u001C-\u001F\u0085\uFEFF]")]
"""En az bir boşluk olmayan karakter. Açıkça sayılanlar `\\s`in dilden dile değişen üyeleridir (U+FEFF yalnız JS'te boşluktur): üç ayna aynı deseni taşır."""


class _YakinMaddeYeri(_Taban):
    """Yakın maddenin yeri: ya `tr_uri` ya da (adresi olmayan 1960 öncesi kanunda) `kanun` ile `madde` birlikte.
    `madde`, `mevzuat_getir`in `madde` alanındaki yazımdır (`ek 2`, `179/B`)."""

    tr_uri: TrUri | None = None
    kanun: KanunNo | None = None
    madde: Annotated[str, Field(min_length=1, max_length=20)] | None = None
    baslik: Annotated[str, Field(min_length=1, max_length=60)] | None = None

    @model_validator(mode="after")
    def _yer_kurali(self) -> "_YakinMaddeYeri":
        kanun, madde = self.kanun is not None, self.madde is not None
        if (kanun or madde) if self.tr_uri is not None else not (kanun and madde):
            raise ValueError("ya tr_uri ya da kanun ile madde birlikte yazılır")
        return self


class YakinMaddeSozluk(_YakinMaddeYeri):
    """`soz`: konu sözlüğünün tutan sözü."""

    neden: Literal["sozluk"]
    soz: DoluMetin


class YakinMaddeKanunDili(_YakinMaddeYeri):
    """Ajanın yazdığı kanundaki adla (`kanun_dili`) bulunan madde."""

    neden: Literal["kanun_dili"]


class YakinMaddeKanunIci(_Taban):
    """Bulunan kanunun öbür maddeleri. `maddeler`: madde numarası + başlık, `; ` ile ayrılır."""

    neden: Literal["kanun_ici"]
    kanun: KanunNo
    maddeler: DoluMetin


YakinMadde = Annotated[Union[YakinMaddeSozluk, YakinMaddeKanunDili, YakinMaddeKanunIci], Field(discriminator="neden")]
"""`mevzuat_ara` konu aramasında konuya yakın olabilecek madde; eşleşmiş madde değildir (o `eslesen_maddeler`dedir)."""


class RGKalemi(_ArsivAlanlari, _Ayrilmis):
    """Resmî Gazete kalemi (`tip: "rg"`). PDF kaleminde `sira == 0`.
    `sonraki_bolum`: yalnız kapıda, uzun kalemin metni okunurken sıradaki bölümün adresi; yoksa çıktıya yazılmaz."""

    tip: Literal["rg"]
    kaynak: str
    kimlik: str
    tarih: Tarih
    mukerrer: Annotated[int, Field(ge=1)] | None = None
    sira: Sayac
    baslik: str
    url: str
    bicim: Literal[*RG_BICIMLERI]
    resmi_link: ResmiLink
    tr_uri: TrUri | None = None
    sonraki_bolum: TrUri | None = None


METIN_DURUMLARI = ("acilabilir", "izinli_bolumler", "verilmiyor", "okunamadi")
"""Kurum belgesinin metni verilebilir mi: `acilabilir` metni okunur; `izinli_bolumler` yalnız izinli bölümleri verilir; `verilmiyor` metni bilerek verilmez; `okunamadi` biçimi okunamıyor."""


class KurumBelgesi(_ArsivAlanlari, _Ayrilmis):
    """Tek karar olmayan kurum belgesi (`tip: "kurum_belgesi"`): onlarca kararı taşıyan bülten gibi. Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.
    `eslesen_bolumler` (isteğe bağlı): yalnız konu aramasında, eşleşen bölümlerin başlıkları; boşsa çıktıya yazılmaz."""

    tip: Literal["kurum_belgesi"]
    kaynak: str
    kimlik: str  # "reklam:374", "spk:2026-92"
    kurum: str  # "Reklam Kurulu"
    tur: str
    sayi: str | None = None
    tarih: Tarih | None = None  # kaynak yazmıyorsa None; tahmin edilmez
    baslik: Annotated[str, Field(min_length=1)]
    metin_durumu: Literal[*METIN_DURUMLARI]
    resmi_link: ResmiLink
    tr_uri: TrUri | None = None
    eslesen_bolumler: Annotated[list[Annotated[str, Field(min_length=1, max_length=300)]], Field(min_length=1, max_length=10)] | None = None


VERI_TURLERI = ("istatistik", "acik_veri", "meclis_karari", "uluslararasi_belge", "sicil_kaydi", "yayin")
"""`ResmiVeri.veri_turu` ve manifestin `veri.tur` değerleri."""


class ResmiVeri(_Taban):
    """Kanun ve karar olmayan resmî veri (`tip: "resmi_veri"`): antlaşma, istatistik, açık veri. Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur."""

    tip: Literal["resmi_veri"]
    kaynak: str
    kimlik: str  # "disisleri_arsiv:1771972403"
    kurum: str
    veri_turu: Literal[*VERI_TURLERI]
    tarih: Tarih | None = None  # kaynak yazmıyorsa None; tahmin edilmez
    baslik: Annotated[str, Field(min_length=1, max_length=600)]
    metin_durumu: Literal[*METIN_DURUMLARI]
    resmi_link: ResmiLink
    bilgi: Annotated[dict[str, Annotated[str, Field(max_length=4000)]], Field(max_length=12)]


class MaddeDugumu(_Ayrilmis):
    """Madde ağacı düğümü (`tip: "madde_dugumu"`). Bölüm düğümlerinde `madde_no` None."""

    tip: Literal["madde_dugumu"]
    madde_id: str
    madde_no: str | None = None
    baslik: str
    cocuklar: list["MaddeDugumu"] = Field(default_factory=list)


class HukumMetni(_Taban):
    """`DogrulamaSonucu.hukum` (Tur 31): bulunan hükmün metni; `kapsam` fıkranın mı maddenin mi olduğunu söyler."""

    metin: Annotated[str, Field(min_length=1, max_length=700)]
    kapsam: Literal["fikra", "madde"]
    kesildi: bool


class DogrulamaSonucu(_Ayrilmis):
    """`kunye_dogrula` sonucu (`tip: "dogrulama"`, Task 16). `resmi_link` isteğe bağlıdır."""

    tip: Literal["dogrulama"]
    atif: dict[str, Any]
    var: Uclu
    kunye_eslesir: Uclu
    alinti_eslesir: Uclu
    yururlukte: Literal[*YURURLUKTE_DEGERLERI]
    hata_kodu: Literal[*HATA_KODLARI] | None = None
    resmi_link: str | None = None
    dogrulama_kaynagi: Literal[*KUNYE_DOGRULAMA_KAYNAKLARI] | None = None
    """`arsiv`: bulgu arşivdeki künyeden geldi (canlı kaynak kanıt vermedi); `canli` ya da yok: canlı kaynak (Görev 12b). Boşsa çıktıya yazılmaz."""
    alinti: Annotated[str, Field(min_length=1, max_length=300)] | None = None
    """Kanun atfında bulunan maddenin ya da fıkranın sözü. Boşsa çıktıya yazılmaz."""
    hukum: HukumMetni | None = None
    """Kanun, yönetmelik ve tebliğ atfında bulunan hükmün metni (Tur 31). Boşsa çıktıya yazılmaz."""

    @model_serializer(mode="wrap")
    def _bos_istege_baglilari_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        for ad in ("dogrulama_kaynagi", "alinti", "hukum"):
            if veri.get(ad, 0) is None:
                del veri[ad]
        return veri


class ArsivKotaOlcusu(_Taban):
    """Bir kota kaleminin o anki durumu: dönemdeki (akış) ya da saklanan (stok) miktar ve kodda duran tavan."""

    kullanilan: Sayac
    tavan: Sayac


class ArsivKota(_Taban):
    """Altı kota kalemi (`gateway/src/arsiv/kota.ts` `KOTA_KALEMLERI`; `d1_okunan_satir` ve `gomme_parca_aylik` son incelemede eklendi). Bir kalem `None` ise o kalemin sayacı bozuktur (nota `arsiv_okunamadi: kota:<kalem>` düşer); diğer kalemler etkilenmez."""

    vektor_saklanan: ArsivKotaOlcusu | None
    d1_yazilan_satir: ArsivKotaOlcusu | None
    vektor_sorgu_gunluk: ArsivKotaOlcusu | None
    r2_bayt: ArsivKotaOlcusu | None
    d1_okunan_satir: ArsivKotaOlcusu | None
    gomme_parca_aylik: ArsivKotaOlcusu | None


class ArsivGeceVektor(_Taban):
    """Gece yeniden kuyruklama: `rowid` imleci, sayaç tutulan belge sayısı ve eşik aşıldığı için atlanan belge sayısı."""

    imlec: Sayac | None
    hata_sayaci: Sayac
    atlanan: Sayac


class ArsivTakipOzeti(_Taban):
    """`takip:son_ozet`: son çalıştırmanın özeti (uyarı adları + sayıları)."""

    zaman: str | None
    gun_ilk: str | None
    gun_son: str | None
    istek: Sayac | None
    guncellenen: Sayac | None
    tazelenen: Sayac | None = None
    bekleyen: Sayac | None
    uyarilar: dict[str, Sayac]


class ArsivTakipHatalari(_Taban):
    """`takip:hatalar`: kalıcı kayıt sayıları."""

    sayac: Sayac
    atlanan: Sayac
    bulunamayan: Sayac
    kesilen: Sayac


class ArsivTakip(_Taban):
    """Günlük takip durumu (`takip:*` satırları)."""

    son_gun: str | None
    son_ozet: ArsivTakipOzeti | None
    bekleyen: Sayac | None
    hatalar: ArsivTakipHatalari | None
    gunler_yok: list[str]


ArsivIsDurumu = dict[str, str | int | float | bool | None]
"""`is_durumu` satırından izin listesindeki düz alanlar + `guncelleme` (iç içe değer, uzun metin ve belge içeriği yok)."""


class ArsivSagligi(_Taban):
    """`kaynak_saglik` sonucunun `kaynak: "arsiv"` ögesindeki arşiv bölümü (Görev 13). Yalnız sayılar, durum adları ve tarihler. `null` = kayıt yok ya da okunamadı (uydurma 0 yok)."""

    sicak_parca: Sayac | None
    soguk_kunye: Sayac | None
    vektor_bekleyen: Sayac | None
    dlq: Sayac | None
    gece_vektor: ArsivGeceVektor | None
    ice_aktarma: ArsivIsDurumu | None
    tohum: ArsivIsDurumu | None
    takip: ArsivTakip | None
    kota: ArsivKota | None


class SaglikSonucu(_Ayrilmis):
    """`kaynak_saglik` sonucu (`tip: "saglik"`, Task 17). `arsiv` (isteğe bağlı, Görev 13) yalnız `kaynak: "arsiv"` ögesinde bulunur."""

    tip: Literal["saglik"]
    kaynak: str
    saglik: Literal[*SAGLIK_DEGERLERI]
    son_kanarya: dict[str, Any] | None = None
    canli_toplam: Sayac | None = None
    payda_notu: str | None = None
    arsiv: ArsivSagligi | None = None
    """Boşsa çıktıya yazılmaz (kaynak ögelerinde yoktur)."""

    @model_serializer(mode="wrap")
    def _bos_arsivi_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        if veri.get("arsiv", 0) is None:
            del veri["arsiv"]
        return veri


# --- uyum sonucu (`uyum_kontrol`, `sema_tara`; uyum katmanı spec §5.4) ------------------------------------


_UYUM_METIN = r"[^\s\u200B\u2060\u180E\uFEFF]"
"""En az bir görünür karakter (kural.schema.json Metin ile aynı)."""
UyumMetin = Annotated[str, Field(min_length=1, pattern=_UYUM_METIN)]
UyumTrUri = Annotated[str, Field(pattern=r"^tr://\S+$")]
UyumProfilAlani = Literal[*PROFIL_ALANLARI]


class UyumParametre(_Taban):
    ad: Annotated[str, Field(pattern=r"^[a-z0-9_]+$")]
    deger: int | float | str | bool
    birim: str | None
    olcum_baslangici: str | None


class UyumCeliskiNotu(_Taban):
    # `not` bir Python anahtar sözcüğü değildir (operatör adıdır); alan adı olarak kullanılabilir.
    not_: UyumMetin = Field(alias="not")
    tr_uri: list[UyumTrUri]

    model_config = ConfigDict(extra="forbid", strict=True, serialize_by_alias=True)


class UyumDayanagi(_Taban):
    """Kuralın dayanağı + `resmi_link` (kaynak sitedeki sayfa).

    Katalogdaki `tertip` ve kuraldaki `resmi_link` alanları yanıtta yoktur: bağlantı yalnız dayanak bunlardan birini taşıyorsa kurulur
    (kanun numarasından tertip çıkarılmaz); aksi hâlde None.
    """

    tr_uri: UyumTrUri
    alinti: Annotated[str, Field(min_length=1, max_length=300, pattern=_UYUM_METIN)]
    metin_sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")] | None
    dogrulama_tarihi: Tarih | None
    dogrulama_kaynagi: Literal[*DOGRULAMA_KAYNAKLARI] | None
    resmi_link: str | None


class UyumIstisna(_Taban):
    """Kuralın yükümlülüğüne getirilen kanuni istisna: kendi dayanağı ve kısa özeti. İstisna kuralı yanıttan çıkarmaz: şartlarını ajan değerlendirir."""

    dayanak: UyumDayanagi
    ozet: UyumMetin


class UyumYukumlulugu(_Taban):
    """Motorun yükümlülük kaydı. Durumu `taslak` olan kural buraya hiçbir zaman girmez; `bayat` = dayanak doğrulaması 180 günden eski."""

    kimlik: str
    surum: Annotated[int, Field(ge=1)]
    baslik: str
    alan: Literal[*KURAL_ALANLARI]
    yukumluluk: str
    parametreler: list[UyumParametre]
    dayanaklar: Annotated[list[UyumDayanagi], Field(min_length=1)]
    durum: Literal[*DONEN_DURUMLAR]
    lisans_gerektirir: bool
    celiski_taramasi: Literal[*CELISKI_TARAMALARI]
    celiski_notu: UyumCeliskiNotu | None
    inceleme_notu: Annotated[str, Field(min_length=1)]
    bayat: bool
    istisnalar: list[UyumIstisna] = Field(default_factory=list)


class UyumKosullu(UyumYukumlulugu):
    """Tetiği bilinmiyor olan kural: `netlestiren_alanlar` bilinirse sonuç belli olur; `tetik` kuralın tetiğidir."""

    netlestiren_alanlar: list[UyumProfilAlani]
    tetik: dict[str, Any]


class UyumKuralOzeti(_Taban):
    """Kuralın özeti: yanıt boyut hedefi aşılınca tam kayıt yerine yazılır.

    Yükümlülük metni, alıntı ve parametre taşımaz; kaynağa giden adresleri (`dayanak_tr_uri`: `mevzuat_getir` ile resmî metne ulaşılır) ve kuralın
    durumunu taşır. Hiçbir kural özetten de düşmez.
    """

    kimlik: str
    surum: Annotated[int, Field(ge=1)]
    baslik: str
    alan: Literal[*KURAL_ALANLARI]
    durum: Literal[*DONEN_DURUMLAR]
    bayat: bool
    lisans_gerektirir: bool
    celiski_taramasi: Literal[*CELISKI_TARAMALARI]
    dayanak_tr_uri: Annotated[list[UyumTrUri], Field(min_length=1)]
    netlestiren_alanlar: list[UyumProfilAlani]
    # tam kayıtta ne olduğu (son inceleme R2 I-1): çelişki/yürürlük notu var mı, kaç istisna ve parametre; ajan `kimlikler` ile tam kaydı isteyebilsin
    celiski_notu_var: bool
    istisna_sayisi: Sayac
    parametre_sayisi: Sayac
    # kuralın dayandığı maddelerin kısa yazımı (`6698 m.5, m.6`); eski yanıtta yoktur
    madde: str | None = None


class UyumKuralGrubu(_Taban):
    """Alan grubu: yanıt boyut hedefi çok kural yüzünden aşılınca tam kaydı ve kural başına özeti yazılamayan kuralların alan bazında sıkıştırılmış hâli.

    `sayi` o alandaki TÜM kuralları sayar (hiçbiri düşmez); `kimlikler` kuralların ilk birkaçının kimliğini listeler, `saklama` bölümü olan yanıtta sığdıkça
    hepsininkini (`sayi`dan azsa liste kırpılmıştır: kalanlara `alanlar` süzgeciyle ulaşılır); `netlestiren_alanlar` (koşullu kurallarda) bu kuralların tetiğini çözecek
    profil alanlarının birleşimidir; tetiklenmiş yükümlülük gruplarında boştur.
    """

    alan: Literal[*KURAL_ALANLARI]
    sayi: Annotated[int, Field(ge=1)]
    netlestiren_alanlar: list[UyumProfilAlani]
    kimlikler: list[str]


class UyumVeriYeriKurali(_Taban):
    """`veri_yeri` hükmünü belirleyen kural ve kaynağı (yalnız `alanlar` süzgecinin dışında kalan gerekçe kuralları için)."""

    kimlik: str
    baslik: str
    alan: Literal[*KURAL_ALANLARI]
    durum: Literal[*DONEN_DURUMLAR]
    bayat: bool
    celiski_taramasi: Literal[*CELISKI_TARAMALARI]
    inceleme_notu: Annotated[str, Field(min_length=1)]
    tetik_durumu: Literal[*UYUM_TETIK_DURUMLARI]
    dayanaklar: Annotated[list[UyumDayanagi], Field(min_length=1)]


class UyumVeriYeri(_Taban):
    """`belirlenemedi` = ÇÖZÜLMEDİ (serbest ya da uygundur değildir)."""

    deger: Literal[*VERI_YERLERI]
    gerekce: list[str]
    gerekce_kurallari: list[UyumVeriYeriKurali] = Field(default_factory=list)
    gerekce_ozeti: list[UyumKuralOzeti] = Field(default_factory=list)
    aciklama: str


class UyumVeriYeriFiltreDisi(_Taban):
    kimlik: str
    neden: Literal[*UYUM_VERI_YERI_FILTRE_DISI_NEDENLERI]
    netlestiren_alanlar: list[UyumProfilAlani]


class UyumIsaretcisi(MevzuatKunye):
    """Katalog dışı işaretçi: `kapsam_disi` konusu için `mevzuat_ara` sonucu. DOĞRULANMAMIŞTIR; yükümlülük değildir."""

    dogrulanmamis: SabitDogru
    konu: str


class UyumSemaIsareti(_Taban):
    yer: str  # "tablo.sutun" ya da "paket:ad"
    sinif: str
    ozel_nitelikli: bool
    guven: Literal[*SEMA_GUVENLERI]
    yurt_disi: bool | None = None  # yalnız paketlerde dolu
    dogrulanmadi: SabitDogru | None = None  # yalnız paketlerde: yurt_disi değeri doğrulanmadı (`false` "aktarım yok" DEMEK DEĞİLDİR)


class UyumSemaTaranan(_Taban):
    tablo: Sayac
    sutun: Sayac
    paket: Sayac


class UyumProfilKatkisiKaynagi(_Taban):
    yer: str
    guven: Literal[*SEMA_GUVENLERI]


class UyumProfilKatkisi(_Taban):
    alan: UyumProfilAlani
    deger: Uclu
    verilen: Uclu | None
    uygulandi: bool
    celisiyor: bool
    kaynak_sayisi: Sayac
    kaynaklar: list[UyumProfilKatkisiKaynagi]


class UyumKatalogKapsami(_Taban):
    donebilir_kural: Sayac
    degerlendirilen_kural: Sayac
    veri_yeri_degerlendirilen_kural: Sayac | None = None


class SaklamaTavani(_Taban):
    deger: Annotated[float, Field(gt=0)]
    birim: Literal[*SAKLAMA_BIRIMLERI]


class SaklamaSuresi(_Taban):
    """Bir kuralın bir kayıt türüne yazdığı süre; `baslangic` None ise kuralda yazmıyor demektir."""

    kimlik: str
    parametre: str
    rol: Literal[*SAKLAMA_ROLLERI]
    deger: Annotated[float, Field(gt=0)]
    birim: Literal[*SAKLAMA_BIRIMLERI]
    baslangic: str | None
    dayanak_tr_uri: Annotated[list[UyumTrUri], Field(min_length=1)]
    bekliyor: bool


class SaklamaKaydi(_Taban):
    """Bir kayıt türünün saklama bilgisi. `tek_sure` ve `aralik` durumunda `en_az` ya da `en_cok` doludur; öbür durumlarda ikisi de None'dır."""

    kayit: str
    ad: str
    durum: Literal[*SAKLAMA_DURUMLARI]
    en_az: SaklamaTavani | None
    en_cok: SaklamaTavani | None
    sureler: list[SaklamaSuresi]
    kurallar: list[str]
    adresler: list[UyumTrUri]
    netlestiren_alanlar: list[UyumProfilAlani]
    aciklama: str

    @model_validator(mode="after")
    def _tek_sayi_yalniz_tek_sure_ve_aralikta(self) -> "SaklamaKaydi":
        sayi_var = self.en_az is not None or self.en_cok is not None
        if self.durum in ("tek_sure", "aralik"):
            if not sayi_var:
                raise ValueError(f"durum={self.durum} iken en_az ya da en_cok yazılmalı")
        elif sayi_var:
            raise ValueError(f"durum={self.durum} iken en_az ve en_cok None olmalı")
        return self


class SaklamaDonmeyeni(_Taban):
    kayit: str
    ad: str
    kurallar: list[str]


class SaklamaKuralsizi(_Taban):
    ad: str
    adres: UyumTrUri | None


class UyumSaklama(_Taban):
    """`ne_kadar_saklanir` sorusunun yanıtı. `donmeyen` ve `kuralsiz` "saklama gerekmez" demek değildir."""

    kayitlar: list[SaklamaKaydi]
    donmeyen: list[SaklamaDonmeyeni]
    kuralsiz: list[SaklamaKuralsizi]
    uyari: str


class KaynakNobetiDegiseni(_Taban):
    kimlik: str
    maddeler: list[str]  # "6563 m.11"
    neden: Literal[*NOBET_NEDENLERI]
    ilk_gorulme: Tarih


class KaynakNobeti(_Taban):
    """`son_denetim` dayanılan kanunların son okumalarının en eskisidir."""

    durum: Literal[*NOBET_DURUMLARI]
    son_denetim: Tarih | None
    degisen: list[KaynakNobetiDegiseni]

    @model_validator(mode="after")
    def _guncel_tarih_ister(self) -> "KaynakNobeti":
        if self.durum == "guncel" and self.son_denetim is None:
            raise ValueError("durum=guncel iken son_denetim yazılmalı")
        return self


class UyumSonucu(_Ayrilmis):
    """`uyum_kontrol` / `sema_tara` sonucu (`tip: "uyum"`). Boş yükümlülük listesi "yükümlülük yok" ya da "uygundur" DEMEK DEĞİLDİR."""

    tip: Literal["uyum"]
    katalog_surumu: str
    katalog_kapsami: UyumKatalogKapsami
    profil: dict[str, Any]
    yukumlulukler: list[UyumYukumlulugu]
    kosullu: list[UyumKosullu]
    yukumlulukler_ozeti: list[UyumKuralOzeti] = Field(default_factory=list)
    kosullu_ozeti: list[UyumKuralOzeti] = Field(default_factory=list)
    kosullu_gruplari: list[UyumKuralGrubu] = Field(default_factory=list)
    yukumlulukler_gruplari: list[UyumKuralGrubu] = Field(default_factory=list)
    veri_yeri: UyumVeriYeri | None = None
    veri_yeri_filtre_disi: list[UyumVeriYeriFiltreDisi] = Field(default_factory=list)
    kapsam_disi: list[str]
    isaretciler: list[UyumIsaretcisi]
    sema_isaretleri: list[UyumSemaIsareti] | None = None
    sema_taranan: UyumSemaTaranan | None = None
    profil_katkisi: list[UyumProfilKatkisi] | None = None
    saklama: UyumSaklama | None = None  # yalnız `ne_kadar_saklanir` sorulduysa
    kaynak_nobeti: KaynakNobeti | None = None


# --- karşı görüş sonucu (`karsi_tez_tara`), dayanak durumu ve doktrin ---------------
# Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.

HttpsLink = Annotated[str, Field(pattern=r"^https://[^\s]+$")]
SonucTuru = Literal[*SONUC_TURLERI]


class DegisiklikNotu(_Taban):
    """Maddenin değişiklik notu. `tarih` değiştiren kanunun kabul günüdür (`iptal`de Anayasa Mahkemesi kararının günü).

    `tur: iptal`: iptal edilen bazen bir kaldırmadır; o zaman hüküm geri gelir, `metin` okunur.
    `kanun_no`: kanunsa yalnız numara, KHK ise `KHK-703`; girdi olarak kullanılmaz.
    """

    tarih: Tarih
    tur: Literal[*DEGISIKLIK_TURLERI]
    kapsam: Literal[*DEGISIKLIK_KAPSAMLARI]
    metin: Annotated[str, Field(max_length=200)]
    kanun_no: str | None = None
    kaynak: Literal[*DEGISIKLIK_KAYNAKLARI]


class DayanakMaddesi(_Taban):
    """Kararın andığı bir madde. `not_bulunamadi` maddenin aynı kaldığını göstermez.

    `karardan_sonra_degisti` en az bir not, `denetlenemedi` dolu `neden` ister.
    """

    kanun_no: str
    madde: str
    tr_uri: TrUri | None = None
    durum: Literal[*DAYANAK_DURUMLARI]
    degisiklikler: Annotated[list[DegisiklikNotu], Field(max_length=2)]
    neden: str | None = None

    @model_validator(mode="after")
    def _duruma_gore_zorunlu(self) -> "DayanakMaddesi":
        if self.durum == "karardan_sonra_degisti" and not self.degisiklikler:
            raise ValueError("durum=karardan_sonra_degisti için değişiklik notu zorunludur")
        if self.durum == "denetlenemedi" and not (self.neden or "").strip():
            raise ValueError("durum=denetlenemedi için neden zorunludur")
        return self


class DayanakDurumu(_Taban):
    maddeler: Annotated[list[DayanakMaddesi], Field(max_length=20)]
    toplam_madde: Sayac
    kesildi: bool
    aciklama: str


class DoktrinKunyesi(_Taban):
    """Makale künyesi. Özet alanı yoktur ve eklenmez (telif)."""

    baslik: str
    yazarlar: list[str]
    dergi: str
    yil: int | None = None
    cilt: str | None = None
    sayi: str | None = None
    doi: str | None = None
    link: HttpsLink
    lisans: str | None = None
    kaynak: Literal[*DOKTRIN_KAYNAKLARI]


class KararDagilimiSatiri(_Taban):
    yil: int | None = None
    daire: str
    tur: SonucTuru
    sayi: Sayac


class KararDagilimi(_Taban):
    """Arşivde bir maddeyi ANAN kararların sonuç dağılımı; `tur_toplamlari` on beş türün hepsini taşır.

    `payda` metni okunan bütün kararlardır, `okunamayan` bunun içindedir. İlk derece kararları dağılıma girmez.
    """

    kanun_no: str
    madde: str
    payda: Sayac
    okunamayan: Sayac
    tur_toplamlari: Annotated[dict[SonucTuru, Sayac], Field(min_length=len(SONUC_TURLERI))]
    satirlar: list[KararDagilimiSatiri]
    kapsam: str
    sayim_tarihi: Tarih
    surum: str


class KarsiTezKarari(_Taban):
    """`karsi_oy: None` metinden okunamadı demektir, «yok» değil. `konu_yeri` yalnız konu verildiyse yazılır; `konu_yeri_nedeni` yalnız mahkemesi ya da dairesi yüzünden etiketlenmeyen kararda. `konu_alintisi`: konunun gerekçede geçtiği cümle, metinden birebir ve cümlenin sonuyla; atlanan yer «…»."""

    kunye: Kunye
    tur: SonucTuru
    hukum_ozeti: str | None = None
    incelenen_hukum: str | None = None
    karsi_oy: bool | None = None
    dayanak_durumu: DayanakDurumu | None = None
    konu_yeri: Literal[*KONU_YERLERI] | None = None
    konu_yeri_nedeni: str | None = None
    konu_alintisi: str | None = None

    @model_serializer(mode="wrap")
    def _bos_konu_yerini_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        return {ad: deger for ad, deger in veri.items() if deger is not None or ad not in ("konu_yeri", "konu_yeri_nedeni", "konu_alintisi")}


_Veri = TypeVar("_Veri")


class Bolum(_Taban, Generic[_Veri]):
    """Yanıtın bir bölümü: biri düşerse öbürleri döner. `tamam` ve `kismi` veri taşır; öbürlerinde `neden` zorunludur."""

    durum: Literal[*BOLUM_DURUMLARI]
    neden: str | None = None
    veri: _Veri | None = None

    @model_validator(mode="after")
    def _veri_ya_da_neden_zorunlu(self) -> "Bolum[_Veri]":
        verili = self.durum in ("tamam", "kismi")
        if verili and self.veri is None:
            raise ValueError(f"durum={self.durum} için veri zorunludur")
        if not verili and not (self.neden or "").strip():
            raise ValueError(f"durum={self.durum} için neden zorunludur")
        return self


class KarsiTezGrubu(_Taban):
    tur: Literal[*(t for t in SONUC_TURLERI if t != "okunamadi")]  # sonucu okunamayanlar grup olmaz, `okunamayan`da sayılır
    karar_sayisi: Sayac
    kararlar: Annotated[list[KarsiTezKarari], Field(max_length=5)]


class KarsiTezGruplari(_Taban):
    """`okunan` gruplarda ve `ust_kararlar`da sayılan kararlardır, metni okunan bütün kararlar değil: konu verildiyse gösterilmeyenleri `neden` sayar; `okunamayan` sonucu okunamayanlardır, üst kararlar hariç (onları `ust_kararlar`ın `neden`i sayar);
    `ilk_derece` ikisine de girmez, ayrı sayılır.

    `ust_kararlar`dakiler `okunan`a dahildir.
    """

    gruplar: list[KarsiTezGrubu]
    okunan: Sayac
    okunamayan: Sayac
    ilk_derece: Sayac = 0


class KarsiTezUstKararlari(_Taban):
    kararlar: list[KarsiTezKarari]


class KarsiTezOlculmeyenKararlari(_Taban):
    """Yalnız konulu aramada: ilgisi ölçülmeyen mahkemelerin az sayıda kararı; `okunan`a girmez."""

    kararlar: Annotated[list[KarsiTezKarari], Field(max_length=3)]


class KarsiTezIstisnasi(_Taban):
    kanun_no: str
    madde: str
    fikra: str | None = None
    alinti: str


class KarsiTezCanli(_Taban):
    """`toplam` kaynağın bildirdiği sayıdır; `istek_sayisi` bu soruda yapılan canlı istek."""

    model_config = ConfigDict(extra="forbid", strict=True, serialize_by_alias=True)

    toplam: Sayac | None = None
    tarih_bas: Tarih
    tarih_bit: Tarih
    kunyeler: Annotated[list[Kunye], Field(max_length=5)]
    istek_sayisi: Sayac
    not_: str = Field(alias="not")  # `not` Python'da ayrılmış sözcüktür


class DoktrinAramaSayfasi(_Taban):
    ad: str
    link: HttpsLink


class KarsiTezDoktrin(_Taban):
    makaleler: Annotated[list[DoktrinKunyesi], Field(max_length=5)]
    arama_sayfalari: list[DoktrinAramaSayfasi]
    depo_tarihi: Tarih | None = None


class KarsiTezSonucu(_Ayrilmis):
    """`karsi_tez_tara` sonucu (`tip: "karsi_tez"`). Boş bölüm yokluk kanıtı değildir: `kapsam` neye bakıldığını yazar."""

    tip: Literal["karsi_tez"]
    sonuc_gruplari: Bolum[KarsiTezGruplari]
    ust_kararlar: Bolum[KarsiTezUstKararlari]
    dagilim: Bolum[list[KararDagilimi]]
    istisnalar: Bolum[list[KarsiTezIstisnasi]]
    canli: Bolum[KarsiTezCanli]
    doktrin: Bolum[KarsiTezDoktrin]
    olculmeyen_kararlar: Bolum[KarsiTezOlculmeyenKararlari] | None = None
    kapsam: Annotated[list[str], Field(min_length=1)]
    soylenemeyen: Annotated[list[str], Field(min_length=1)]


# --- süre hesabı sonucu (`hesapla`) --------------------------------------------------
# Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.


class HesapGunu(_Taban):
    tarih: Tarih
    gun_adi: str


class HesapBaslangici(_Taban):
    tarih: Tarih
    olay: str | None


class HesapAdimi(_Taban):
    okuma: Literal[*HESAP_OKUMALARI]
    aciklama: str
    gun: Tarih
    dayanak: str | None


class HesapKarsilastirmasi(_Taban):
    durum: Literal[*HESAP_KARSILASTIRMA_DURUMLARI]
    arsiv_metin_tarihi: Tarih | None


class HesapTatilListesi(_Taban):
    yillar: list[int]
    kaynak: str | None
    alinma_tarihi: Tarih | None


class HesapSonucu(_Ayrilmis):
    """`hesapla` sonucu (`tip: "hesap"`): başlangıçtan kanundaki kurala göre sayılan en erken ve en geç gün.

    Sonuç bugünle karşılaştırılmaz. `hesaplanamadi` tarih taşımaz, neden ve ne yapılacağını taşır; öbür iki durumda tersi.
    Null olabilen alan da yazılır.
    """

    tip: Literal["hesap"]
    sure: Literal[*SURE_SECENEKLERI]
    ad: str
    durum: Literal[*HESAP_DURUMLARI]
    en_erken: HesapGunu | None
    en_gec: HesapGunu | None
    neden: Literal[*HESAP_NEDENLERI] | None
    ne_yapmali: str | None
    baslangic: HesapBaslangici
    kullanim: str | None
    adimlar: list[HesapAdimi]
    belirsizlikler: list[str]
    varsayimlar: list[str]
    kapsamaz: list[str]
    nitelik: str | None
    dayanaklar: list[UyumDayanagi]
    surum: Annotated[int, Field(ge=1)] | None
    dogrulama_tarihi: Tarih | None
    inceleme_notu: str
    metin_karsilastirma: HesapKarsilastirmasi
    tatil_listesi: HesapTatilListesi

    @model_validator(mode="after")
    def _tarih_ya_da_neden(self) -> "HesapSonucu":
        gunler = (self.en_erken, self.en_gec)
        if self.durum == "hesaplanamadi":
            if any(g is not None for g in gunler):
                raise ValueError("durum=hesaplanamadi iken tarih yazılmaz")
            if self.neden is None or not (self.ne_yapmali or "").strip():
                raise ValueError("durum=hesaplanamadi için neden ve ne_yapmali zorunludur")
        elif None in gunler or self.neden is not None or self.ne_yapmali is not None:
            raise ValueError(f"durum={self.durum} iki tarihi de taşır, neden taşımaz")
        return self


# --- idari para cezası tutarı (`ceza_tutari`) ----------------------------------------
# Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.


class CezaAdimi(_Taban):
    oran_yili: int
    oran: Annotated[float, Field(ge=0)]
    dayanak: TrUri
    alt: Sayac | None
    ust: Sayac | None
    tek: Sayac | None


class CezaTutari(_Taban):
    ad: str
    alt: Sayac | None
    ust: Sayac | None
    tek: Sayac | None
    tutar_yili: int
    adimlar: list[CezaAdimi]


class CezaTebligi(_Taban):
    ad: str
    tr_uri: TrUri | None


class CezaKurali(_Taban):
    metin: str
    tr_uri: TrUri


class CezaTutariSonucu(_Ayrilmis):
    """`ceza_tutari` sonucu (`tip: "ceza_tutari"`): idari para cezasının istenen yıldaki tutarı.

    `resmi_teblig` doluysa tutar oradan okunur. Boş `tutarlar` «ceza yok» demek değildir: nedeni `uyarilar`dadır.
    """

    tip: Literal["ceza_tutari"]
    kanun_no: str | None
    yil: int
    resmi_teblig: CezaTebligi | None
    tutarlar: list[CezaTutari]
    kural: CezaKurali
    uyarilar: list[str]


# --- yasa geçmişi ve takip (`mevzuat_tarihce`, `mevzuat_takip`) ----------------------
# Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.


class TarihceDegistireni(_Taban):
    tur: Literal["kanun", "khk", "aym", "diger"]
    no: str | None
    ad: str | None
    tr_uri: TrUri | None


class TarihceDegisikligi(_Taban):
    """`not_metni`, `eski_metin`, `yeni_metin` yalnız tek madde sorulunca yazılır; null, metnin bu kaynakta olmadığını söyler."""

    madde: str | None
    tur: Literal[*DEGISIKLIK_TURLERI]
    yer: str | None
    not_metni: str | None = None
    eski_metin: str | None = None
    yeni_metin: str | None = None
    #: Maddenin bu değişiklikten önceki bütünü (açık derleme, resmî değil); yoksa çıktıya yazılmaz ve null olamaz.
    onceki_madde_metni: str = None  # varsayılan denetlenmez; açıkça yazılan null reddedilir

    @model_serializer(mode="wrap")
    def _bos_metni_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        if veri.get("onceki_madde_metni", 0) is None:
            del veri["onceki_madde_metni"]
        return veri


class TarihceYururlugu(_Taban):
    gun: Tarih | None
    metin: str | None
    maddeler: str | None


class TarihceGazetesi(_Taban):
    gun: Tarih
    sayi: str | None


class TarihceKaydi(_Taban):
    """Bir düzenlemenin bu yasada yaptığı bütün değişiklikler. `tarih` kabul ya da karar günüdür, yürürlük günü değildir.

    `resmi_gazete` iptal kararının yayımlandığı gazetedir; notta yazmıyorsa çıktıya yazılmaz ve null olamaz.
    """

    tarih: Tarih | None
    tarih_turu: Literal["kabul", "karar", "resmi_gazete"] | None
    degistiren: TarihceDegistireni
    degisiklikler: list[TarihceDegisikligi]
    yururluk: list[TarihceYururlugu]
    resmi_gazete: TarihceGazetesi = None  # varsayılan denetlenmez; açıkça yazılan null reddedilir

    @model_serializer(mode="wrap")
    def _bos_gazeteyi_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        if veri.get("resmi_gazete", 0) is None:
            del veri["resmi_gazete"]
        return veri


class TarihceSayimi(_Taban):
    toplam: Sayac
    ilk: Tarih | None
    son: Tarih | None
    suzulen: Sayac


class TarihceSurumu(_Taban):
    okunma_gunu: Tarih
    metin: str


class TarihceEksikleri(_Taban):
    okunamayan_not: Sayac
    tanimsiz_dipnot: Sayac
    yalniz_cizelgede: Sayac
    cizelge: Literal["okundu", "yok", "okunamadi"]


class TarihceSonucu(_Ayrilmis):
    """`mevzuat_tarihce` sonucu. `metin_gunu`nden sonraki değişiklik listede yoktur."""

    tip: Literal["tarihce"]
    mevzuat_no: str
    ad: str
    tr_uri: TrUri | None
    madde: str | None
    metin_gunu: Tarih | None
    sayim: TarihceSayimi
    kayitlar: list[TarihceKaydi]
    onceki_surumler: list[TarihceSurumu]
    eksikler: TarihceEksikleri
    devam_imleci: str | None


class TakipKaydi(_Taban):
    mevzuat_no: str
    madde: str | None
    ad: str
    tr_uri: TrUri | None
    eklenme: Tarih
    son_bakis: Tarih
    metin_gunu: Tarih | None


class TakipDegisimi(_Taban):
    mevzuat_no: str
    madde: str | None
    ad: str
    tr_uri: TrUri | None
    toplam: Sayac
    kayitlar: list[TarihceKaydi]
    notsuz_degisim: bool


class TakipBekleyeni(_Taban):
    mevzuat_no: str
    rg_gunu: Tarih
    rg_kimlik: str


class TakipSonucu(_Ayrilmis):
    """`mevzuat_takip` sonucu. `bakilan_son_gun`: gece takibinin tamamladığı son Resmî Gazete günü."""

    tip: Literal["takip"]
    islem: Literal["ekle", "listele", "cikar", "degisenler"]
    toplam: Sayac
    takipler: list[TakipKaydi]
    degisenler: list[TakipDegisimi]
    bekleyenler: list[TakipBekleyeni]
    bakilamayan: list[str]
    bakilan_son_gun: Tarih | None


class ProjeTakipHatasi(_Taban):
    satir: str
    neden: str


class ProjeTakipSonucu(_Ayrilmis):
    """`proje_takip` sonucu. `tamam` yanlışsa bildirim Worker'ı işlemi yapmadı: `neden` sabit koddur, ne yapılacağını not söyler."""

    tip: Literal["proje_takip"]
    islem: Literal["oner", "esitle", "yeni", "durum", "adres_ekle", "adres_sil", "depo_ekle", "dene", "yeniden_yolla", "kaldir"]
    tamam: bool
    neden: str | None
    hatalar: list[ProjeTakipHatasi]
    veri: dict[str, Any] | None


# --- toplu iş satırı (`toplu_sorgu`) --------------------------------------------------
# Yalnız kapıda üretilir; burada sözleşmenin aynası olarak durur.

AdayKaydi = Annotated[Union[Kunye, MevzuatKunye], Field(discriminator="tip")]
TopluKaydi = Annotated[Union[Kunye, MevzuatKunye, KurumBelgesi], Field(discriminator="tip")]
"""İşin kendi kaydı. Kurum belgesi (bülten) `kurum_karari_ara` işinden ya da metni yanıtta olmayan belgeden gelir; atıf adayı olmaz."""


class TopluAday(_Taban):
    """Tutmayan atfa konusundan bulunan adaylar. `arama` `tam` değilse «aday yok» denemez; adayın sözü desteklediği doğrulanmamıştır."""

    arama: Literal[*TOPLU_ADAY_ARAMALARI]
    soz: str
    kayitlar: Annotated[list[AdayKaydi], Field(max_length=3)]
    belge_sirasi: Sayac | None


class TopluIs(_Taban):
    """`toplu_sorgu`nun koşan bir işi (`tip: "toplu_is"`). Yapılamayan ve geçersiz işin satırı yoktur, onları `dokum` söyler.

    Null olabilen alan da yazılır. Yarım iş `neden` taşır, tam iş taşımaz; hükmü `bilinmiyor` olan atfa aday yazılmaz.
    `belge_sirasi` zarfın `belgeler` dizisindeki yerdir (0'dan başlar).
    """

    tip: Literal["toplu_is"]
    ad: str
    arac: Literal[*TOPLU_ARACLARI]
    kosu: Literal[*TOPLU_KOSULARI]
    neden: Literal[*TOPLU_NEDENLERI] | None
    ayni: str | None
    durum: Literal[*DURUMLAR] | None
    uyari: list[str]
    notlar: list[str]
    dogrulama: DogrulamaSonucu | None
    kayitlar: list[TopluKaydi]
    gosterilen: Sayac
    toplam: Sayac | None
    adaylar: TopluAday | None
    belge_sirasi: Sayac | None

    @model_validator(mode="after")
    def _neden_ve_aday(self) -> "TopluIs":
        if (self.kosu == "yarim") != (self.neden is not None):
            raise ValueError(f"kosu={self.kosu} iken neden {'dolu' if self.kosu == 'yarim' else 'null'} olmalı")
        if self.dogrulama is not None and self.dogrulama.var == "bilinmiyor" and self.adaylar is not None:
            raise ValueError("hükmü bilinmiyor olan atfa aday yazılmaz")
        return self


class TopluDokum(_Taban):
    """Toplu işin dökümü. `istenen` = `tam` + `yarim` + `yapilamayan` + `gecersiz`."""

    istenen: Sayac
    tam: Sayac
    yarim: Sayac
    yapilamayan: Sayac
    gecersiz: Sayac
    satirlar: list[str]

    @model_validator(mode="after")
    def _toplam(self) -> "TopluDokum":
        if self.istenen != self.tam + self.yarim + self.yapilamayan + self.gecersiz:
            raise ValueError("istenen, tam + yarim + yapilamayan + gecersiz toplamına eşit olmalı")
        return self


Sonuc = Annotated[
    Union[Kunye, MevzuatKunye, RGKalemi, KurumBelgesi, MaddeDugumu, DogrulamaSonucu, SaglikSonucu, UyumSonucu, KarsiTezSonucu, HesapSonucu, CezaTutariSonucu, ResmiVeri, TarihceSonucu, TakipSonucu, ProjeTakipSonucu, TopluIs],
    Field(discriminator="tip"),
]
"""`tip` alanına göre ayrılan birleşim. `resmi_link` karar, mevzuat, rg, kurum_belgesi ve resmi_veri tiplerinde zorunludur."""


# --- adaptör ve işçi tipleri -------------------------------------------------------


class AramaSonucu(_Taban):
    """Her adaptörün arama ve listeleme işleminin dönüşü.

    `guncelleme_tarihi` madde ağacının baskı günüdür (kökün tarihi; tam metin daha yeni olabilir): yalnız kapının `madde_agaci`sı doldurur, boşsa çıktıya yazılmaz.
    `okunamayan_satir` listede sayılan ama verilemeyen satırdır: kapının `liste_belge`si ve Resmî Gazete fihristi (adı tanınmayan bağlantı) doldurur, eksik yoksa yazılmaz ve null olamaz.
    `okunamayan_adlar` fihristteki o bağlantıların ilk beş dosya adıdır (yalnız `A-Z a-z 0-9 . _ % / -`, `//` yok).
    """

    ogeler: list[Sonuc]
    toplam: Sayac
    uyarilar: list[str] = Field(default_factory=list)
    guncelleme_tarihi: Tarih | None = None
    okunamayan_satir: Annotated[int, Field(ge=1)] = None  # varsayılan denetlenmez; açıkça yazılan null reddedilir
    okunamayan_adlar: Annotated[list[Annotated[str, Field(min_length=1, max_length=80, pattern=r"^/?(?:[A-Za-z0-9._%-]/?)*$")]], Field(min_length=1, max_length=5)] = None

    @model_serializer(mode="wrap")
    def _bos_alanlari_yazma(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        for ad in ("guncelleme_tarihi", "okunamayan_satir", "okunamayan_adlar"):
            if veri.get(ad, 0) is None:
                del veri[ad]
        return veri


class Belge(_Taban):
    """Adaptörün getir işleminin dönüşü. `ham_b64` yalnız ham bayt ≤ 2 MiB ise doludur."""

    kunye: Sonuc | None = None
    mime: str
    metin: str
    ham_sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    ham_b64: Annotated[str, Field(max_length=HAM_B64_AZAMI_KARAKTER)] | None = None
    uyarilar: list[str] = Field(default_factory=list)


class AdaptorHatasi(Exception):
    """Kaynak hatası. `sebep` bilinen bir sebep olmalıdır (`SEBEPLER` ya da `http_<kod>`).

    Bilinmeyen `sebep` `ValueError` fırlatır: yazım hatası sınırda değil, adaptörde yakalansın.
    """

    def __init__(self, sebep: str, ayrinti: str | None = None, retry_after_sn: int | None = None) -> None:
        if not sebep_gecerli_mi(sebep):
            raise ValueError(f"bilinmeyen sebep: {sebep!r}")
        super().__init__(sebep, ayrinti, retry_after_sn)
        self.sebep = sebep
        self.ayrinti = ayrinti
        self.retry_after_sn = retry_after_sn

    def __str__(self) -> str:
        return f"{self.sebep}: {self.ayrinti}" if self.ayrinti else self.sebep


class HataGovdesi(_Taban):
    """`IsciCevabi.hata` gövdesi; `AdaptorHatasi`'nın tel biçimi."""

    sebep: Sebep
    ayrinti: str | None = None
    retry_after_sn: Sayac | None = None


class IsciCevabi(_Taban):
    """TR işçisi HTTP yanıtı: `{"sonuc": ...}` ya da `{"hata": ...}` (tam biri).

    `sonuc` önce `AramaSonucu`, sonra `Belge` olarak denenir; ikisi de uymazsa serbest nesnedir
    (ör. kanarya ve sağlık gövdeleri). Bu yüzden bozuk bir arama ya da belge gövdesi de serbest
    nesne olarak geçer: işlemin dönüş tipini bilen çağıran `sonuc`u ayrıca `AramaSonucu` ya da
    `Belge` ile doğrulamalıdır.
    """

    sonuc: Annotated[Union[AramaSonucu, Belge, dict[str, Any]], Field(union_mode="left_to_right")] | None = None
    hata: HataGovdesi | None = None

    @model_validator(mode="after")
    def _tam_biri(self) -> "IsciCevabi":
        verilen = self.model_fields_set & {"sonuc", "hata"}
        if len(verilen) != 1:
            raise ValueError("sonuc ve hata'dan tam biri bulunmalı")
        if getattr(self, next(iter(verilen))) is None:
            raise ValueError("sonuc ya da hata null olamaz")
        return self

    @model_serializer(mode="wrap")
    def _bos_olmayani_yaz(self, isleyici: Any) -> dict[str, Any]:
        return {anahtar: deger for anahtar, deger in isleyici(self).items() if deger is not None}


# --- zarf --------------------------------------------------------------------------


class KaynakDurumu(_Taban):
    kaynak: str
    durum: Literal[*KAYNAK_DURUMLARI]
    sebep: Sebep | None = None
    toplam: Sayac | None = None


class SorguYorumu(_Taban):
    terimler: list[str] | None = None
    maddeler: list[str] | None = None
    notlar: list[str]


class BelgeGorunumu(_Taban):
    """Zarfta dönen belge. Son iki alan isteğe bağlıdır; null «bakılamadı ya da sayım yok» demektir."""

    kunye: Sonuc | None = None
    mime: str
    metin: str
    token_tahmini: Sayac
    devam_imleci: str | None = None
    rol: Literal[*BELGE_ROLLERI]
    dayanak_durumu: DayanakDurumu | None = None
    karar_dagilimi: KararDagilimi | None = None


class Zarf(_Ayrilmis):
    """Araç yanıtı zarfı (spec §6.1).

    - `kaynak_erisilemedi` ⇔ `sebep` dolu.
    - `kaynak_erisilemedi` ⇒ `sonuclar` ve `belgeler` boş (hata metni asla içerik olmaz).
    - `sonuc_yok` ⇒ `sonuclar` ve `belgeler` boş.
    - `sonuc_var` ⇒ `sonuclar` ya da `belgeler` boş değil.
    - `toplu_is` ⇒ `dokum` dolu; `belge_sirasi` `belgeler`de var olan bir yeri gösterir.
    - `dokum`da yarım ya da yapılamayan iş ⇒ `uyari`da `toplu_eksik`; yarım koşan satır sayısı `dokum.yarim`ı aşmaz.
    - Yapılamayan iş ya da nedeni `kayit_gelmedi` olmayan yarım satır ⇒ `kalanlar`da en az bir iş.
    - `yakin_maddeler` isteğe bağlıdır; boş liste yazılmaz, `kaynak_erisilemedi` iken bulunmaz.

    `dokum` ve `kalanlar` yalnız `toplu_sorgu` yanıtındadır: yoksa çıktıya yazılmaz, varsa biri başta öbürü sondadır.
    """

    dokum: TopluDokum | None = None
    durum: Literal[*DURUMLAR]
    sebep: Sebep | None = None
    uyari: list[str]
    kaynak: str  # federasyonda virgüllü liste
    kaynaklar_durumu: list[KaynakDurumu]
    sorgu: dict[str, Any]
    sorgu_yorumu: SorguYorumu
    toplam: Sayac | None
    kapsam_notu: KapsamNotu | None
    sonuclar: list[Sonuc]
    yakin_maddeler: Annotated[list[YakinMadde], Field(min_length=1, max_length=13)] | None = None
    belgeler: list[BelgeGorunumu]
    agent_action_hint: Literal[*AGENT_ACTION_HINTLERI]
    olcum_zamani: IstanbulZamani
    kalanlar: dict[str, Any] | None = None
    """None yazılmışsa yapılacak iş kalmamıştır; yazılmamışsa yanıt toplu iş değildir."""

    @model_serializer(mode="wrap")
    def _toplu_alanlari_yerinde_yaz(self, isleyici: Any) -> dict[str, Any]:
        veri = isleyici(self)
        dokum, kalanlar = veri.pop("dokum", None), veri.pop("kalanlar", None)
        bas = {} if dokum is None else {"dokum": dokum}
        son = {"kalanlar": kalanlar} if "kalanlar" in self.model_fields_set else {}
        return {**bas, **veri, **son}

    @model_validator(mode="after")
    def _toplu_kurallari(self) -> "Zarf":
        if self.dokum is None and "dokum" in self.model_fields_set:
            raise ValueError("dokum null olamaz")
        isler = [s for s in self.sonuclar if isinstance(s, TopluIs)]
        if isler and self.dokum is None:
            raise ValueError("toplu_is taşıyan zarfta dokum zorunludur")
        siralar = [s.belge_sirasi for s in isler] + [s.adaylar.belge_sirasi for s in isler if s.adaylar is not None]
        if any(sira is not None and sira >= len(self.belgeler) for sira in siralar):
            raise ValueError("belge_sirasi belgeler dizisinde olmayan bir yeri gösteriyor")
        if self.dokum is not None:
            if self.dokum.yarim + self.dokum.yapilamayan > 0 and "toplu_eksik" not in self.uyari:
                raise ValueError("yarım ya da yapılamayan iş varken toplu_eksik uyarısı zorunludur")
            listeler = [(self.kalanlar or {}).get(liste) for liste in ("atiflar", "aramalar", "belgeler")]
            yeniden_sorulur = self.dokum.yapilamayan > 0 or any(s.kosu == "yarim" and s.neden != "kayit_gelmedi" for s in isler)
            if yeniden_sorulur and not any(isinstance(liste, list) and liste for liste in listeler):
                raise ValueError("yeniden sorulacak iş varken kalanlar boş olamaz")
            # Eşitlik aranmaz: içerik yoksa yarım işin satırı yazılmaz.
            if sum(s.kosu == "yarim" for s in isler) > self.dokum.yarim:
                raise ValueError("yarım koşan satır sayısı dokum.yarim'ı aşamaz")
        return self

    @model_validator(mode="after")
    def _kurallar(self) -> "Zarf":
        if self.durum == "kaynak_erisilemedi":
            if self.sebep is None:
                raise ValueError("durum=kaynak_erisilemedi için sebep zorunludur")
        elif self.sebep is not None:
            raise ValueError("sebep yalnız durum=kaynak_erisilemedi iken bulunur")

        icerik_var = bool(self.sonuclar or self.belgeler)
        if self.durum == "kaynak_erisilemedi" and icerik_var:
            raise ValueError("durum=kaynak_erisilemedi iken sonuclar ve belgeler boş olmalı (hata metni içerik olmaz)")
        if self.durum == "kaynak_erisilemedi" and self.yakin_maddeler is not None:
            raise ValueError("durum=kaynak_erisilemedi iken yakin_maddeler bulunmaz")
        if self.durum == "sonuc_var" and not icerik_var:
            raise ValueError("durum=sonuc_var için sonuclar ya da belgeler boş olamaz")
        if self.durum == "sonuc_yok" and icerik_var:
            raise ValueError("durum=sonuc_yok iken sonuclar ve belgeler boş olmalı")
        return self
