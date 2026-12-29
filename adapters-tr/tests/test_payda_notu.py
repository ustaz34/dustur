"""`payda_notu` alanı (Task 17): gerçek manifestlerdeki spec §5.7.1 payda metinleri.

Alan Task 1–2'de şemaya ve pydantic modeline eklenmişti (`str | None`, varsayılan None); bu görev metinleri gerçek
manifestlere yazar. `kaynak_saglik` aracı (kapı) bu metni olduğu gibi `SaglikSonucu.payda_notu` olarak döner; bu yüzden
metinler brief'teki gibi BİREBİR sabitlenir. Şema, model ve kapının ürettiği paket (`manifestler.json`) aynı değeri taşımalıdır.
"""

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from hukuk_tr.manifest import manifest_yukle, yaml_oku

KOK = Path(__file__).resolve().parents[2]
GERCEK = KOK / "sources"
SEMA = KOK / "contract" / "schemas" / "kaynak-manifest.schema.json"
URETILEN = KOK / "gateway" / "src" / "uretilen" / "manifestler.json"

# Brief'teki metinler (spec §5.7.1); düz tırnak ve kesme işareti U+0027.
PAYDA_NOTLARI = {
    "bedesten": (
        "Yargıtay ~10,07M; Danıştay ~432 bin; istinaf hukuk ~256 bin; ilk derece hukuk ~633 bin "
        "(seçki, yıllık üretimin ~%21'i); KYB ~1.341. Payda: HSK / Adalet İstatistikleri (sayısal payda Aşama 2)."
    ),
    "yargitay": (
        "Yargıtay ~10,07M. İlk derece ceza ve idare kararlarının metni kamuya açık değil; künyesi üst karar "
        "üzerinden görünür, yalnız kanun yoluna gelenler (seçim yanlılığı)."
    ),
    "aym": "Norm denetimi + bireysel başvuru ~25.900.",
    "resmi_gazete": "Günlük fihrist ve kalemler; 2001 öncesi tek sayfa, eski PDF'ler OCR isteyebilir.",
    "mevzuat_gov": "Konsolide mevzuat metni; çelişkide Resmî Gazete esas alınır.",
    "kvkk": (
        "Kurulun yayımladığı karar özetleri (yaklaşık 350–360; Kurulun verdiği bütün kararlar değil, tam karar metni de değil). "
        "Liste sayfaları tarih sırasında değildir."
    ),
    "reklam": (
        "150–374 sayılı 225 bülten (25 Aralık 2026). Metnin verilip verilmediğini sonucun metin_durumu alanı söyler; "
        "verildiğinde de 227'den eskisi yalnız bağlantıdır. Kararların tam metni değil, basın bülteni özetidir."
    ),
    "rekabet": "Kurumun yayımladığı gerekçeli kararlar: 10.585 kayıt (23 Aralık 2026).",
    "spk": (
        "2025 ve 2026 bültenleri. Metin süzülerek verilir: kişi ve şirket adları gizlidir, "
        "kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez; tam metin resmî bağlantıdadır."
    ),
    # Tur 17 (taslak kurumlar): sayılar 24 Aralık 2026'da kaydedilen listelerdendir.
    "rtuk": (
        "Listede 510 sayfa, sayfa başına 30 karar (24 Aralık 2026). Yalnız künye, konu ve resmî bağlantı verilir: "
        "karar metni kişi adı taşıyabilir."
    ),
    "tbb": "Sitenin yayımladığı disiplin kararları, sayfa başına 10 karar; toplam sayı ölçülmedi.",
    "hsk": "Sayfadaki 7 ilke kararı (24 Aralık 2026). Listede de belgede de numara ve tarih yazmaz.",
    "csgb": (
        "Sayfadaki 7 kamu toplu sözleşmesi (24 Aralık 2026); 2020–2021 dönemi listede yok. "
        "Yalnız künye ve resmî bağlantı verilir: dosyalar büyük taramalardır."
    ),
    "cigm": "Sayfadaki 31 genelge (24 Aralık 2026). Listede tarih yazmaz.",
    "higm": (
        "Sayfadaki 11 genelge (24 Aralık 2026). Numara yalnız birinde yazar, tarih hiçbirinde; "
        "bakılan tek belge taramaydı, metni okunamadı."
    ),
    "arabuluculuk": "2020–2026 yıllarının 7 tarifesi (24 Aralık 2026).",
    "bilirkisilik": "Sayfadaki 3 genelge (24 Aralık 2026). Bakılan tek belge taramaydı, metni okunamadı.",
    "yuksekogretim": (
        "Sayfadaki 9 usul ve esas, tüzük ve yönetmelik (24 Aralık 2026). "
        "Belgelerde numara yazmaz, tarih yalnız değişiklik notlarındadır."
    ),
    # Tur 18 (taslak belediyeler): sayılar 25 Aralık 2026'da kaydedilen listelerdendir.
    "bursabelediye": "Sayfadaki 50 yönetmelik (25 Aralık 2026), hepsinde belge kodu ve tarih yazar. Tarihin kabul tarihi olduğu yazmıyor.",
    "kayseribelediye": "Sayfadaki 85 belge (25 Aralık 2026): belediyenin yönetmelikleri ve merkezî yönetmeliklerin kopyaları. Numara ve tarih yazmaz.",
    "gaziantepbelediye": "Mevzuat sayfasındaki 4 yönetmelik (25 Aralık 2026). Numara ve tarih yazmaz. Aynı sayfadaki beş kanun kopyası ve bir aydınlatma metni alınmadı.",
    "denizlibelediye": (
        "Kurumsal mevzuat sayfasındaki 162 belge (25 Aralık 2026); klasör adına göre 109'u yönerge, 53'ü yönetmelik. "
        "Numara ve tarih yazmaz."
    ),
    # Tur 18, 2(b) (taslak): sayılar 25 Aralık 2026'da kaydedilen listelerdendir.
    "tihek": (
        "Sitenin listesinde 5.105 Kurul kararı, sayfa başına 10 (25 Aralık 2026). "
        "Kararın metni kişi adları ve tanınmayan sözler gizlenerek verilir."
    ),
    "kgk": (
        "Sayfadaki 50 duyurunun 24'ü (Şubat–Kasım 2026; 25 Aralık 2026), ikisinin yalnız başlığı. Sayfa yalnız içinde "
        "bulunulan yılın en yeni 50 duyurusunu gösterir; sınav, personel ve yaptırım duyuruları alınmaz."
    ),
    "btk": "Kurulun yayımladığı kararlar (29 Aralık 2026'da 1.912); sayfa başına 10. Liste karar tarihine göre sıralı değildir.",
    "sayistay": "Sitenin daire kararları araması 29 Aralık 2026'da 22.298 satır bildiriyordu; her madde ayrı satırdır, sayfa başına 10. Yalnız künye verilir, metin verilmez.",
    "tcmb": "Bölüm sayfalarındaki belgeler; arama yalnız okunan bölümlerin başlıklarındadır.",
    "tufe": "TCMB'nin tüketici fiyatları tablosu: her ay için yıllık ve aylık % değişim, Ocak 2005'ten beri. On iki aylık ortalama tabloda yoktur, hesaplanır. Sorguya ay ya da yıl yazılır (2026-11, 11/2026, kasım 2026, 2026).",
    "bddk": "Sitenin mevzuat listelerindeki belgeler; arama yalnız okunan listelerin başlıklarındadır.",
    "bedk": (
        "Tek künye: kurumun karar kitabı (25 Aralık 2026). "
        "Kararlar tek tek yayımlanmaz; kitabın yalnız adı ve resmî bağlantısı verilir."
    ),
    # Tur 18 (taslak valilikler): sayılar 25 Aralık 2026'da kaydedilen listelerdendir.
    "sanliurfavalilik": "Sayfadaki en yeni 10 genel emir (25 Aralık 2026); daha eskisi listede yok. Tarihte yıl yazmaz.",
    "mersinvalilik": "2015–2026 yıllarının 23 genel emri (25 Aralık 2026). Yalnız künye ve resmî bağlantı verilir: belgelerin yolu robots.txt ile kapalı.",
    "giresunvalilik": "11 genel emir, 6'sında numara yazar (2021 ve 2026; 25 Aralık 2026). Tarih yazmaz. Yalnız künye ve resmî bağlantı verilir: belgelerin yolu robots.txt ile kapalı.",
    "uyusmazlik": "Sitenin listesi ve araması ilk 20 kararı gösterir; toplam sayı ölçülmedi.",
    "hudoc": "Türkiye'ye karşı Türkçe metinli kayıt sayısı 29 Aralık 2026'da 5.568; bütün HUDOC'un sayısı ölçülmedi.",
    # Tur 18 (resmî veri taslakları): sayılar 24 ve 25 Aralık 2026'da kaydedilen listelerdendir.
    "ab_baskanligi": (
        "Sitenin elektronik arşivindeki 896 belgeden 100'ü (24 Aralık 2026): ortaklık ilişkileri, ilerleme raporları, katılım ortaklığı belgeleri, "
        "2000 sonrası Ortaklık Konseyi kararları. AB'nin kendi antlaşma ve zirve belgeleri alınmaz. "
        "Ortaklık Konseyi kararlarının başlığında yalnız numara yazar: konuyla değil numarayla arayın (örn. 1/95)."
    ),
    "disisleri_arsiv": "Sayfadaki 17 kurucu antlaşma (25 Aralık 2026).",
    "cellar": (
        "AB antlaşmaları, uluslararası anlaşmalar ve AB mevzuatı künyesi ve İngilizce metniyle; ABAD kararları ve hukuk sözcüsü görüşleri yalnız künyesi ve EUR-Lex bağlantısıyla; tasarı ve düzeltme yok. "
        "Yalnız başlıklarda aranır; numarası yazılan işlemin kendisi başa konur. Sıra yeniden eskiyedir ama AB sunucusunun verdiği güne göredir, o gün yanlış olabilir: tarihi belgeden doğrulayın. Başlıklar İngilizcedir; İngilizce sözcük, CELEX, işlem numarası (2016/679) ya da dava numarası (C-26/62) yazın."
    ),
    "hcch": (
        "Dokuz Lahey sözleşmesinin taraf tablosu: imza, onay ya da katılım, yürürlük, çekince ya da beyan olup olmadığı; sözleşmenin ve çekincenin metni yok. "
        "Bağlı sözleşmeler (ayraçtaki sayı kimliktir): apostil (41), tebligat (17), delil (82), çocuk kaçırma (24), evlat edinme (69), velayet ve çocukların korunması (70), "
        "yetki anlaşması (98), nafaka (131), yabancı kararların tanınması (137). Başka Lahey sözleşmesi aranmaz; Türkiye onlara da taraf olabilir: www.hcch.net. "
        "Türkçe adlar tanıtım içindir, resmî adı Resmî Gazete'den doğrulayın."
    ),
    "clout": (
        "Listede CLOUT numarası verilmiş 1.075 karar (25 Aralık 2026); Türkiye yazan karar yok. Madde (CISG 35, m. 39(1)), ülke, yıl ya da CLOUT numarasıyla aranır; "
        "birden çok maddede hepsini, «veya» ile ya da aralıkta (35-44) herhangi birini anan kararlar verilir. Sözleşme 101 maddedir. Konu ve dosya numarası aranmaz. Fıkra yazılırsa yalnız o fıkrayı ayrıca yazan kararlar gelir. "
        "Listede tarih sütunu yok: gün yalnız 74 kararda yazıyor, yıl yalnız onlarda aranır. "
        "Dava adı kişi adı taşıyabildiği için verilmez; özet resmî bağlantıdadır. Sıra CLOUT numarasınadır, büyüğü önde."
    ),
    "tbmm": (
        "TBMM Kütüphanesi'nin açık arşivi: faaliyet ve komisyon raporları, parti programları, kitaplar, basılmış eski tutanaklar; yalnız künye ve bağlantı. "
        "Kanun teklifi, kanun gerekçesi ve güncel Genel Kurul tutanağı burada aranmaz (mevzuat ve gerekçesi için mevzuat_ara, mevzuat_getir). Aramayı sitenin "
        "kendisi yapar: söz başlıkta geçmeyebilir, sıra ilgiye göre değildir, son eklenen yayın öndedir. Birden çok sözde hepsinin mi birinin mi arandığı "
        "ölçülmedi: tek sözle arayın. yayin_yili kaydın yayın tarihi alanındandır, arşive eklenme yılı değildir."
    ),
    "untc": (
        "16 BM insan hakları sözleşmesi ve protokolünde sorulan devletin (yazılmazsa Türkiye) imza ve onay günü, çekince ya da beyan kaydı olup olmadığı; sözleşmenin ve çekincenin metni yok. "
        "Bağlı olanlar, ek protokolleriyle (ayraçtaki kimliktir): ırk ayrımcılığı (IV-2), ekonomik ve sosyal haklar (IV-3), medeni ve siyasi haklar (IV-4), kadınlara karşı ayrımcılık (IV-8), "
        "işkence (IV-9), çocuk hakları (IV-11), engelli hakları (IV-15). Başka BM sözleşmesi aranmaz; Türkiye onlara da taraf olabilir: treaties.un.org. "
        "Türkçe adlar tanıtım içindir, resmî adı Resmî Gazete'den doğrulayın."
    ),
    "adana_bam": "Yıllık faaliyet raporları: sayfada 7 rapor (2019–2025; 25 Aralık 2026). Yalnız künye ve resmî bağlantı verilir. Raporun yılı adındadır, yayım tarihi yazmaz.",
    "ankara_bam": "Yıllık faaliyet raporları: sayfada 10 rapor (2016–2025; 25 Aralık 2026). Yalnız künye ve resmî bağlantı verilir. Raporun yılı adındadır, yayım tarihi yazmaz.",
    "ankara_bim": "Yıllık faaliyet raporları: sayfada 7 rapor (2020–2025, 2020'nin iki ayrı dosyası; 25 Aralık 2026). Yalnız künye ve resmî bağlantı verilir. Raporun yılı adındadır, yayım tarihi yazmaz.",
    "ankara_meclis": "Liste 1.226 sayfa, sayfada 20 karar, yeniden eskiye (25 Aralık 2026). Bir çağrı yalnız istenen sayfayı okur. Konu araması yok: özetler kişi adı taşıyabildiği için verilmez. Karar numarası ya da gün yazılırsa o sayfada aranır; konusunu bilmek için resmî sayfaya bakın: www.ankara.bel.tr/meclis/kararlar",
    "erzurum_bam": "Yıllık faaliyet raporları: sayfada 4 rapor (2017–2020; 25 Aralık 2026). Yalnız künye ve resmî bağlantı verilir. Raporun yılı adındadır, yayım tarihi yazmaz.",
    "cte_istatistik": "Sayfadaki 6 istatistik dosyası (25 Aralık 2026). Listede tarih yazmaz; dosya yenilenince kimliği değişir.",
    "izmir_acik_veri": (
        "Portalın site haritasındaki 255 kümeden 254'ü (25 Aralık 2026): kişi listesi olan küme (meclis üyeleri) verilmez. "
        "Sorgu yalnız kümelerin kısa adında aranır, başlığa, açıklamaya ve etikete bakılmaz: ayırt edici sözlerden en az biri geçen kümeler, en uygunu önde. "
        "Bulunmayan konu yine de portalda olabilir: yakın anlamlı tek sözle ya da sorgusuz (bütün liste, 20'şer) deneyin. "
        "Başlık, açıklama ve dosya bağlantıları için kimliği açın; dosyaların içeriği okunmaz. Listedeki tarih kaydın son değiştiği gündür, verinin dönemi değil."
    ),
}


@pytest.mark.parametrize("kimlik", sorted(PAYDA_NOTLARI))
def test_gercek_manifest_payda_notunu_tasir(kimlik):
    m = manifest_yukle(GERCEK / f"{kimlik}.yaml")
    assert m.payda_notu == PAYDA_NOTLARI[kimlik]


@pytest.mark.parametrize("kimlik", sorted(PAYDA_NOTLARI))
def test_payda_notu_semadan_gecer(kimlik):
    sema = json.loads(SEMA.read_text(encoding="utf-8"))
    veri = yaml_oku(GERCEK / f"{kimlik}.yaml")
    assert isinstance(veri["payda_notu"], str) and veri["payda_notu"].strip() != ""
    Draft202012Validator(sema).validate(veri)


def test_payda_notlari_kapsam_eslemesi_tam():
    # Her gerçek manifestin notu var; sabit tablo ile manifest listesi aynı kümedir.
    assert {p.stem for p in GERCEK.glob("*.yaml") if p.stem != "kapali"} == set(PAYDA_NOTLARI)


def test_kapinin_uretilen_paketi_ayni_payda_notunu_tasir():
    paket = json.loads(URETILEN.read_text(encoding="utf-8"))
    assert {kimlik: m["payda_notu"] for kimlik, m in paket["kaynaklar"].items()} == PAYDA_NOTLARI
