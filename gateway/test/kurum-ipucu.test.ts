// `karar_ara`nın kurum ipucu (`src/kurum-ipucu.ts`): iki yönde tablo. Saf mantık, düz Node; manifestler gerçektir, sorgular sentetiktir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { kurumIpucu } from "../src/kurum-ipucu";
import { manifestler, type Manifestler } from "../src/manifestler";

const kurumlar = (metin: string, m: Manifestler = manifestler): string[] => [...(kurumIpucu(metin, m) ?? "").matchAll(/kurum:"([a-z]+)"/gu)].map((e) => e[1]!);

const OLUMLU: readonly (readonly [string, ...string[]])[] = [
  ["avukatın dosyayı takip etmemesi disiplin cezası", "tbb"],
  ["avukat dosyamı takip etmemiş ceza alır mı", "tbb"],
  ["avukatın özen yükümlülüğü ihlali", "tbb"],
  ["avukatlara verilen kınama cezası örnek karar", "tbb"],
  ["Avukatlık meslek kuralları ihlali", "tbb"],
  ["avukatlık disiplin suçu meslekten çıkarma", "tbb"],
  ["baro disiplin kurulu uyarma", "tbb"],
  ["avukatın ihmali nedeniyle dava açılmamış", "tbb"],
  ["avukatın reklam yasağı", "tbb"],
  ['"avukat disiplin"', "tbb"],
  ["avukatın takipsiz bıraktığı icra dosyası", "tbb"],
  ["aldatıcı reklam idari para cezası", "reklam"],
  ["yanıltıcı reklam", "reklam"],
  ["reklamın yanıltıcı olması", "reklam"],
  ["Reklam Kurulu cezası iptali", "reklam"],
  ["örtülü reklam influencer", "reklam"],
  ["yanıltıcı indirim reklamı", "reklam"],
  ["rekabet ihlali tazminat", "rekabet"],
  ["kartel nedeniyle zarar", "rekabet"],
  ["hâkim durumun kötüye kullanılması", "rekabet"],
  ["izinsiz birleşme cezası", "rekabet"],
  ["birleşme ve devralma izni", "rekabet"],
  ["yeniden satış fiyatının tespiti", "rekabet"],
  ["televizyon yayını idari para cezası", "rtuk"],
  ["radyo yayın ihlali lisans iptali", "rtuk"],
  ["TV kanalında yayın durdurma", "rtuk"],
  ["televizyonda çocuğun görüntüleri mozaiklenmeden yayınlandı ceza", "rtuk"],
  ["RTÜK uyarı cezası", "rtuk"],
  ["işe alımda ayrımcılık", "tihek"],
  ["cinsiyet ayrımcılığı başvurusu", "tihek"],
  ["engelli olduğu için işe alınmayan aday", "tihek"],
  ["insan onuruna aykırı muamele", "tihek"],
  ["kişisel verilerin paylaşılması", "kvkk"],
  ["veri sorumlusunun aydınlatma yükümlülüğü", "kvkk"],
  ["açık rıza olmadan kamera kaydı", "kvkk"],
  ["biyometrik veri ile mesai takibi", "kvkk"],
  ["hâkim disiplin cezası", "hsk"],
  ["savcının disiplin soruşturması", "hsk"],
  ["HSK ilke kararı", "hsk"],
  ["sermaye piyasası kurulu idari para cezası", "spk"],
  ["halka arz izahname sorumluluğu", "spk"],
  ["hisse fiyatında manipülasyon", "spk"],
  ["piyasa dolandırıcılığı", "spk"],
  ["bilgi edinme başvurusunun reddi", "bedk"],
  ["avukatın kişisel veri paylaşması disiplin", "tbb", "kvkk"],
  ["ödeme hizmeti sağlayıcısının sorumluluğu", "tcmb"],
  ["ödeme kuruluşu faaliyet izni iptali", "tcmb"],
  ["elektronik para kuruluşu özkaynak", "tcmb"],
  ["TR karekod ile ödeme", "tcmb"],
  ["kambiyo mevzuatına aykırılık idari para cezası", "tcmb"],
  ["ihracat bedellerinin yurda getirilmesi", "tcmb"],
  ["zorunlu karşılık yükümlülüğü", "tcmb"],
  ["TCMB talimatı", "tcmb"],
  ["Merkez Bankası genelgesi", "tcmb"],
  ["e-para kuruluşunun sorumluluğu", "tcmb"],
  ["6493 sayılı kanun", "tcmb"],
  ["açık bankacılık veri paylaşımı", "tcmb"],
  ["bankanın faaliyet izninin kaldırılması", "bddk"],
  ["banka kuruluş izni şartları", "bddk"],
  ["bankacılık bilgi sistemleri için bankaların yükümlülükleri ve bilgi sistemleri", "bddk"],
  ["faktoring şirketi faaliyet izni", "bddk"],
  ["tasarruf finansman şirketi tasfiyesi", "bddk"],
  ["kredi kartı taksit sayısı düzenlemesi", "bddk"],
  ["faktoring şirketleri düzenlemesi", "bddk"],
  ["tasarruf finansman şirketlerine verilen faaliyet izinleri", "bddk"],
  ["kredi kartı asgari ödeme tutarı yönetmeliği", "bddk"],
];

const OLUMSUZ: readonly string[] = [
  "avukatlık ücreti",
  "tüketici kredisi erken ödeme indirimi",
  "tüketici kredisi sözleşmesinde dosya masrafı",
  "kredi kartı borcuna itirazın iptali",
  "kredi kartı alacağı icra takibi",
  "kredi kartı dolandırıcılığı bankanın sorumluluğu",
  "banka kredi sözleşmesi kefalet",
  "faktoring alacağının tahsili itirazın iptali",
  "finansal kiralama sözleşmesinin feshi",
  "tasarruf finansman sözleşmesinden dönme",
  "kredi kartı asgari ödeme oranı temerrüt faizi",
  "kredi kartı taksit sınırı aşımı ayıplı mal",
  "faktoring sözleşmesi kurulu düzenleme şekli",
  "finansman şirketi taşıt kredisi düzenleme ücreti",
  "kredi kartı sözleşmesi limit artırımı kefilin sorumluluğu",
  "kredi kartı hesap kesim yönetmelik ticari dava zamanaşımı",
  "bankadan çekilen paranın iadesi",
  "banka hesabındaki paranın güveni kötüye kullanma suçu",
  "avukatlık ücret sözleşmesi feshi",
  "avukatlık ücretinin ödenmemesi özen",
  "vekâlet ücreti",
  "karşı vekalet ücreti disiplin",
  "avukatın azli halinde ücret",
  "avukat ile müvekkil arasındaki alacak",
  "haksız rekabet",
  "haksız rekabet tazminat davası",
  "haksız rekabet ihlali marka",
  "rekabet yasağı ihlali iş sözleşmesi",
  "rekabet etmeme taahhüdü",
  "kira tespit davası",
  "kira bedelinin uyarlanması",
  "tahliye taahhüdü",
  "boşanma davasında velayet",
  "boşanma maddi manevi tazminat",
  "işe iade davası",
  "kıdem tazminatı zamanaşımı",
  "ihbar tazminatı",
  "fazla çalışma ücreti ispatı",
  "ayrımcılık tazminatı iş sözleşmesi",
  "eşit davranma borcu",
  "trafik kazası tazminat",
  "destekten yoksun kalma tazminatı",
  "iş kazası manevi tazminat",
  "ayıplı mal televizyon iade",
  "televizyon satışında ayıp cezai şart",
  "ayıplı araç bedel iadesi",
  "tapu iptali ve tescil",
  "muris muvazaası",
  "ortaklığın giderilmesi",
  "itirazın iptali icra inkar tazminatı",
  "menfi tespit davası senet",
  "kambiyo senetlerine özgü takip",
  "takipsizlik kararına itiraz avukat",
  "kovuşturmaya yer olmadığına dair karar",
  "hakaret suçu televizyon yayını ceza",
  "televizyon programında hakaret manevi tazminat",
  "radyoaktif madde ceza",
  "kişisel verileri hukuka aykırı ele geçirme suçu",
  "kişisel verilerin kaydedilmesi TCK 135 sanık beraat",
  "hâkimin duruşmadaki tutumu",
  "hâkimin reddi",
  "hâkimin takdir yetkisi",
  "sulh hakimliği disiplin hapsi",
  "savcılık iddianamesi",
  "memur disiplin cezası iptali",
  "öğretmenin kınama cezası",
  "doktorun özen yükümlülüğü",
  "vekilin özen borcu",
  "noterin sorumluluğu",
  "vergi ziyaı cezası",
  "imar para cezası",
  "trafik idari para cezasına itiraz",
  "veraset ve intikal",
  "nafaka artırım",
  "tüketici hakem heyeti kararına itiraz",
  "arabuluculuk dava şartı",
  "komşuluk hukuku manipülasyon",
  "delil manipülasyonu",
  "reklam sözleşmesinden alacak",
  "reklam ajansı hizmet bedeli",
  "yayın yasağı kararı",
  "eser sahibinin yayın hakkı ihlali",
  // inceleme I2
  "televizyon kanalı işçisinin kıdem tazminatı iptal",
  "televizyon yayıncılığı sözleşmesi iptali",
  "tv dizisi telif ihlali yayın",
  "limited ortağın bilgi edinme talebi",
  "ortaklar arasında bilgi edinme hakkı",
  "anonim şirkette hakim durum",
  "hakim şirket ile bağlı şirket ilişkisi hakim durum",
  "hastanın açık rızası aydınlatılmış onam",
  "üst aramasında açık rıza",
  "uyuşturucu arama açık rıza",
  "biyometrik imza sahteliği",
  "biyometrik fotoğraf pasaport",
  "öğretmen disiplin savcılık",
  "savcı mütalaasına karşı disiplin",
  "işkence insan onuru AYM",
  "boşanma davasında insan onuruna aykırı davranış",
  "elektrik abonelik kaçak kullanım cezası",
  "vinç operatörü iş kazası ceza",
  "spor salonu abonelik iptali cezai şart",
  // tcmb: olağan yargı konuları
  "kambiyo senedi iptali",
  "kambiyo senetlerine dayalı alacak",
  "döviz kredisi uyarlama",
  "elektronik para ile dolandırıcılık sanık",
  "karekod ile dolandırıcılık",
  "Merkez Bankası avans faizi",
  "Merkez Bankasının uyguladığı reeskont faiz oranı",
  "TCMB döviz satış kuru üzerinden tahsil",
  "Merkez Bankası kur farkı alacağı",
  "ödeme emrine itiraz",
  "karekodlu çek",
  "karekodlu çek sahteciliği",
  "ilaç karekod takip sistemi",
  "karar no 6493",
  "E. 6493",
  "K. 6493",
  "esas 6493",
  "esas 2026/6493",
  "plaka 6493",
  "Yargıtay 11. HD 6493",
  "madde 6493",
  "2026/6493 sayılı karar",
  "2026/6493 K.",
  "6493/2 sayılı karar",
  "ödeme güçlüğü nedeniyle konkordato",
];

/** Kurumun açık adı ya da kısaltması her zaman tetikler; yaygın biçimler (inceleme I4). */
const ADLA: readonly (readonly [string, string])[] = [
  ["tbb disiplin kurulu kınama", "tbb"],
  ["Rekabet Kurumu soruşturması", "rekabet"],
  ["Rekabet Kurulu kararı iptali", "rekabet"],
  ["RTÜK kararı", "rtuk"],
  ["bilgi edinme değerlendirme kurulu itiraz", "bedk"],
  ["TİHEK kararı", "tihek"],
  ["KVKK kararı", "kvkk"],
  ["HSK kararı", "hsk"],
  ["SPK kurul kararı", "spk"],
  ["Reklam Kurulu kararı", "reklam"],
  ["Sayıştay ilamı", "sayistay"],
  ["BTK kurul kararı", "btk"],
  ["tüketiciyi yanıltan reklam", "reklam"],
  ["rekabeti engelleyen anlaşma", "rekabet"],
  ["engelli personel alımı", "tihek"],
  ["kanala program durdurma cezası", "rtuk"],
  ["avukat duruşmaya girmedi şikayet", "tbb"],
  ["duruşmaya girmeyen avukat", "tbb"],
  ["radyoda müstehcen yayın", "rtuk"],
  ["hâkimlerin meslekten ihracı", "hsk"],
  ["operatör numara taşıma şikayeti", "btk"],
  ["elektronik haberleşme idari para cezası", "btk"],
  ["gsm abonelik iptali ihlali", "btk"],
  ["telsiz kullanımı", "btk"],
  ["kamu zararı sorumluluğu", "sayistay"],
  ["sayıştay daire kararı", "sayistay"],
  ["BDDK kurul kararı", "bddk"],
  ["Bankacılık Düzenleme ve Denetleme Kurumu kararı", "bddk"],
];

/** `sayistay` ayrı daldadır: satır sahte manifestle sınanır. */
const SAYISTAYLI = { kaynaklar: { ...manifestler.kaynaklar, sayistay: { durum: "aktif" } } } as unknown as Manifestler;

describe("olumlu", () => {
  test.each(OLUMLU)("%s", (metin, ...beklenen) => expect(kurumlar(metin), metin).toEqual(beklenen));
  test("tablo en az 30 olumlu, 60 olumsuz taşır", () => {
    expect(OLUMLU.length).toBeGreaterThanOrEqual(30);
    expect(OLUMSUZ.length).toBeGreaterThanOrEqual(60);
  });
});

describe("olumsuz", () => {
  test.each(OLUMSUZ)("%s", (metin) => expect(kurumIpucu(metin, manifestler), metin).toBeNull());

  test("konu sözlüğünün yargı konularında yalnız bilinen kurul konuları tetikler", () => {
    const sozluk = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "sozluk", "konu-sozlugu.yaml"), "utf8");
    const sozler = [...sozluk.matchAll(/^- sozler: \[(.*)\]\s*$/gmu)].flatMap((e) => e[1]!.split(",").map((s) => s.trim()));
    expect(sozler.length).toBeGreaterThan(200);
    const tetikleyen = sozler.filter((s) => kurumIpucu(s, manifestler) !== null);
    for (const s of tetikleyen) expect(s, s).toMatch(/kişisel veri|veri sorumlusu|açık rıza|ayrımcılık|rekabet|reklam|sermaye piyasası|halka arz|disiplin|bilgi edinme|yayın|veri ihlali|biyometri|kvkk/iu);
  });
});

describe("kurumun adı ve yaygın biçimler", () => {
  test.each(ADLA)("%s", (metin, kurum) => expect(kurumlar(metin, SAYISTAYLI), metin).toContain(kurum));
  test("sayistay etkin değilse yazılmaz", () => {
    const kapali = { kaynaklar: { ...manifestler.kaynaklar, sayistay: undefined } } as unknown as Manifestler;
    expect(kurumIpucu("kamu zararı", kapali)).toBeNull();
  });
});

describe("hazır çağrının sorgusu eşleşen konu sözünden çıkar", () => {
  test.each([
    ["veri sorumlusunun aydınlatma yükümlülüğü", 'sorgu:"aydınlatma yükümlülüğü"'],
    ["örtülü reklam influencer", 'sorgu:"örtülü reklam"'],
    ["karşılaştırmalı reklam", 'sorgu:"karşılaştırmalı reklam"'],
    ["avukatın özen yükümlülüğünün ihlali", 'sorgu:"özen yükümlülüğü"'],
    ["avukat dosyamı takip etmemiş", 'sorgu:"takip etmeme"'],
    ["avukatın takipsiz bıraktığı icra dosyası", 'sorgu:"takipsiz bırakma"'],
    ["hâkim durumun kötüye kullanılması", 'sorgu:"hâkim durum"'],
    ["banka faaliyet izni iptali", 'sorgu:"faaliyet izni"'],
  ])("%s", (metin, beklenen) => expect(kurumIpucu(metin, manifestler), metin).toContain(beklenen));

  test.each(["kişisel verilerin paylaşılması", "avukat disiplin", "Rekabet Kurumu soruşturması"])("konu sözü çıkmıyorsa sorgu yazılmaz: %s", (metin) => {
    const not = kurumIpucu(metin, manifestler)!;
    expect(not).not.toContain("sorgu:");
    expect(not).toContain("konuyu 1–3 sözcükle yazın");
  });

  test("konu aranmayan kurumda söz de istenmez", () => expect(kurumIpucu("halka arz", manifestler)).not.toContain("1–3 sözcük"));
});

describe("ceza davası konusu", () => {
  const CEZA = [
    "kişisel verileri yayma suçunda ceza",
    "kişisel verileri ele geçirme suçundan mahkumiyet",
    "verileri hukuka aykırı ele geçirme suçuna teşebbüs açık rıza kaydı",
    "görevi kötüye kullanma kamu zararı",
    "zimmet kamu zararı",
    "telsiz kullanarak kaçakçılık sanık",
    "spk mağduru dolandırıcılık sanık beraat",
    "btk kayıtları hts delil ceza yargılaması",
  ];
  test.each(CEZA)("%s: kurul kararı önerilmez", (konu) => expect(kurumlar(konu)).toEqual([]));
  test("adı yazılan kurum olağan konuda önerilir", () => {
    expect(kurumlar("kvkk idari para cezası")).toEqual(["kvkk"]);
    expect(kurumlar("spk suç duyurusu manipülasyon hisse")).toEqual(["spk"]);
    expect(kurumlar("sayıştay kamu zararı harcırah")).toEqual(["sayistay"]);
  });
});

describe("biçim", () => {
  test("tek satır, hazır çağrı ve en çok iki kurum", () => {
    expect(kurumIpucu("avukatlık meslek kuralları", manifestler)).toBe('kurul kararları bu aramada yoktur, ayrıca bakın: avukat disiplin kararları için kurum_karari_ara(kurum:"tbb", sorgu:"meslek kuralları")');
    expect(kurumlar("avukatın kişisel veri ve ayrımcılık disiplin")).toHaveLength(2);
  });
  test("kurumda konu aranmıyorsa sorgu yazılmaz", () => expect(kurumIpucu("halka arz", manifestler)).toContain('kurum_karari_ara(kurum:"spk")'));
  test("etkin olmayan kurum yazılmaz", () => {
    const kapali = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar["tbb"]!.durum = "olculecek";
    expect(kurumIpucu("avukat disiplin", kapali as unknown as Manifestler)).toBeNull();
  });
  test("dışlanan söz tetiklemez", () => expect(kurumIpucu("tazminat -kartel", manifestler)).toBeNull());
  test("uzun girdide hızlıdır", () => {
    const bas = performance.now();
    kurumIpucu("engelli ".repeat(3000), manifestler);
    expect(performance.now() - bas).toBeLessThan(200);
  });
});

describe("tur 42: kaçırılan kurul konuları", () => {
  test.each([
    ["hamile olduğu için işe alınmadı", "tihek"],
    ["gebe olduğu gerekçesiyle işe alınmama", "tihek"],
    ["dizide sigara görüntüsü yayın cezası", "rtuk"],
    ["içeriden öğrenenlerin ticareti", "spk"],
    ["IMEI kaydı kapatma", "btk"],
    ["aldatcı reklam", "reklam"],
  ])("%s", (metin, kurum) => expect(kurumlar(metin), metin).toEqual([kurum]));

  // Her yeni sözün karşı sorguları: olağan yargı konusunda susulur.
  test.each([
    "hamile işçinin iş sözleşmesinin feshi işe iade",
    "gebelik nedeniyle fazla çalışma ücreti",
    "hamile işçi işe alınmış deneme süresinde fesih",
    "işe alınmayan adayın sözleşme öncesi kusur tazminatı",
    "Gebze işe alınmama",
    "bir dizi uyarı yayınlandı",
    "dizi oyuncusunun yayın sözleşmesi feshi cezai şart",
    "dizin yayını uyarı",
    "dizideki karakter hakaret yayın cezası",
    "içeriden yardım alarak hırsızlık",
    "içeriden öğrendiği müşteri listesiyle rakip şirkete geçen işçi",
    "içeriden öğrenilen kasa şifresiyle hırsızlık",
    "çalınan telefonun imei tespiti hırsızlık",
    "imei numarası değiştirme suçundan kayıt",
    "imei kaydı olmayan ayıplı telefon iadesi",
    "imei takibi ile yakalanan sanık",
    "eşini aldatan davalının boşanma davası",
    "aldatma nedeniyle manevi tazminat",
    "reklam ajansı hizmet bedeli aldatma",
    "kişisel veri suçundaki zincirleme hükümler",
  ])("%s: önerilmez", (metin) => expect(kurumlar(metin), metin).toEqual([]));
});

describe("tur 42 inceleme m2: yersiz ipucu", () => {
  test.each([
    "kocasının aldattığını içeriden öğrenen eş boşanma",
    "içeriden öğrenen işçinin haklı feshi",
    "gizli bilgiyi içeriden öğrenen rakip firma haksız rekabet",
    "hamile eş boşanma işe alınma nafaka",
    "gümrükte imei kaydı vergi",
    "imei kaydı silinen telefon satışı alacak",
    "dizide kanal tesisatı yayın ceza",
    // olağan davalar: yeni sözlerin yakınından geçenler
    "hamile işçinin feshi geçersizliği işe iade",
    "gebelik süresinde yıllık izin ücreti alacağı",
    "hamile kalan işçinin işe alınma tarihi kıdem hesabı",
    "doğum sonrası işe alınma taahhüdü tazminat",
    "gebe eşin terk edilmesi boşanma manevi tazminat",
    "velayet davasında gebelik iddiası",
    "içeriden kilitlenen kapıyı kırarak hırsızlık",
    "içeriden öğrenen komşunun tanıklığı boşanma",
    "içeriden öğrenen ortağın şirketten çıkarılması",
    "içeriden öğrenen çalışan müşteri çevresi haksız rekabet tazminatı",
    "içeriden öğrenen sanık nitelikli yağma",
    "ikinci el telefon imei uyuşmazlığı bedel iadesi",
    "telefonun imei kaydı ve KDV matrahı tarhiyat",
    "yurt dışından getirilen telefon imei harcı vergi iadesi",
    "imei numarasından sanığın tespiti beraat",
    "dizide rol alan oyuncunun ücret alacağı",
    "dizi film yapım sözleşmesi feshi tazminat",
    "apartmanda kanal tesisatı tazminat",
    "eşinin aldatıcı davranışı boşanma",
    "vergi ziyaı cezası iptali",
    "trafik kazası maluliyet tazminatı",
    "kira tespit davası yeni dönem",
  ])("%s", (metin) => expect(kurumlar(metin), metin).toEqual([]));

  test.each([
    ["hamile olduğu için işe alınmadı", "tihek"],
    ["dizide sigara görüntüsü yayın cezası", "rtuk"],
    ["içeriden öğrenenlerin ticareti", "spk"],
    ["içeriden öğrenen kişinin hisse alımı", "spk"],
    ["IMEI kaydı kapatma", "btk"],
    ["aldatcı reklam", "reklam"],
  ])("kaçırma kapalı kalır: %s", (metin, kurum) => expect(kurumlar(metin), metin).toEqual([kurum]));
});
