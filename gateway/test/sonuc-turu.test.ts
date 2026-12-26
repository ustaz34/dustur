// Sonuç türü (karşı görüş planı, Görev 5): hüküm özetinden tek etiket. Metinler sentetiktir; gerçek kararlardaki ölçüm `tools/sonuc-olcum/`dedir (ağsız).
import { describe, expect, test } from "vitest";

import { hukumCoz, type KararOzeti } from "../src/hukum-ozeti";
import { sonucMahkemesi, sonucTuru, type SonucMahkemesi } from "../src/sonuc-turu";

const TARIH = "2024-11-12";

/** Kanun yolu ve AYM kararının iskeleti: anlatı, hüküm bölümü, tarihli kapanış. */
function karar(hukum: string, anlati = "Dosya incelendi, gereği düşünüldü:"): string {
  return `MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2023\n\n${anlati}\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, 12.11.2024 tarihinde oybirliğiyle karar verildi.`;
}
const tur = (hukum: string, mahkeme: SonucMahkemesi = "yargitay", anlati?: string): string => sonucTuru(hukumCoz(karar(hukum, anlati), { tarih: TARIH }), mahkeme);

/** Yalnız `sonucTuru`nun okuduğu alanlar. */
const ozet = (metin: string | null, ek: Partial<KararOzeti> = {}): KararOzeti => ({
  yaz: () => metin,
  bulundu: metin !== null,
  karsiOy: false,
  birdenCok: false,
  incelenen: null,
  metin: "",
  kunyeSonu: 0,
  govdeSonu: 0,
  ...ek,
});

type Satir = [mahkeme: SonucMahkemesi, hukum: string];
const OLUMLU: Record<string, Satir[]> = {
  onama: [
    ["yargitay", "davalı vekilinin bütün temyiz itirazlarının reddiyle usul ve kanuna uygun olan hükmün ONANMASINA"],
    ["yargitay", "TEMYİZ İSTEMİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA, dava dosyasının mahkemesine gönderilmesine"],
    ["danistay", "Mahkeme kararının belirtilen GEREKÇEYLE ONANMASINA, dosyanın anılan Mahkemeye gönderilmesine"],
  ],
  duzelterek_onama: [
    ["yargitay", "hükmün 3. bendindeki \"100,00 TL\" ibaresinin çıkarılarak yerine \"50,00 TL\" yazılmasına ve hükmün bu şekliyle DÜZELTİLEREK ONANMASINA"],
    ["yargitay", "hükmün gerekçesinin DEĞİŞTİRİLEREK ve DÜZELTİLEREK ONANMASINA, peşin harcın mahsubuna"],
  ],
  bozma: [
    ["yargitay", "temyiz olunan hükmün davacı yararına BOZULMASINA, peşin harcın istek hâlinde iadesine"],
    ["danistay", "davacının temyiz isteminin kabulüne, Vergi Mahkemesi kararının BOZULMASINA, yeniden bir karar verilmek üzere dosyanın anılan Mahkemeye gönderilmesine"],
  ],
  karma: [
    ["yargitay", "asıl davaya ilişkin hükmün ONANMASINA, birleşen davaya ilişkin hükmün BOZULMASINA"],
    ["aym_norm", "Kanun'un 5. maddesinin (1) numaralı fıkrasının Anayasa'ya aykırı olduğuna ve İPTALİNE, (2) numaralı fıkrasının Anayasa'ya aykırı olmadığına ve itirazın REDDİNE"],
  ],
  istemin_reddi: [
    ["yargitay", "temyiz isteminin süre yönünden REDDİNE"],
    ["yargitay", "yerinde olmayan karar düzeltme isteğinin REDDİNE, para cezasının düzeltme isteyenden alınmasına"],
    ["bam", "süresinde yapılmayan istinaf başvurusunun USULDEN REDDİNE"],
  ],
  kaldirma: [
    ["bam", "davalının istinaf başvurusunun KABULÜNE, ilk derece mahkemesi kararının KALDIRILMASINA, davanın REDDİNE"],
    ["bim", "istinaf başvurusunun KABULÜNE, İdare Mahkemesi kararının KALDIRILMASINA, dava konusu işlemin İPTALİNE"],
  ],
  esastan_ret: [
    ["bam", "davacının istinaf başvurusunun HMK'nın 353/1-b-1 maddesi uyarınca ESASTAN REDDİNE"],
    ["yargitay", "sanık müdafiinin temyiz isteminin CMK'nın 302/1. maddesi uyarınca ESASTAN REDDİNE"],
  ],
  ihlal: [
    ["aym_bireysel", "Adil yargılanma hakkının ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA, Anayasa'nın 36. maddesinde güvence altına alınan adil yargılanma hakkının İHLAL EDİLDİĞİNE, tazminat taleplerinin REDDİNE"],
    ["aym_bireysel", "Mülkiyet hakkının İHLAL EDİLDİĞİNE, diğer ihlal iddialarının KABUL EDİLEMEZ OLDUĞUNA"],
  ],
  ihlal_yok: [
    ["aym_bireysel", "İfade özgürlüğünün ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA, Anayasa'nın 26. maddesinde güvence altına alınan ifade özgürlüğünün İHLAL EDİLMEDİĞİNE"],
    ["aym_bireysel", "Mülkiyet hakkının İHLAL EDİLMEDİĞİNE, yargılama giderlerinin başvurucu üzerinde BIRAKILMASINA"],
  ],
  iptal: [
    ["aym_norm", "Kanun'un 5. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE"],
    ["danistay", "dava konusu işlemin İPTALİNE, yargılama giderlerinin davalı idareden alınmasına"],
  ],
  ret: [
    ["aym_norm", "Kanun'un 5. maddesinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE"],
    ["danistay", "2577 sayılı Kanun'un 15/1-b maddesi uyarınca DAVANIN EHLİYET YÖNÜNDEN REDDİNE"],
    ["diger", "Davanın REDDİNE, karar harcının davacıdan alınmasına"],
  ],
  kabul_edilemez: [
    ["aym_bireysel", "Başvurunun başvuru yollarının tüketilmemesi nedeniyle KABUL EDİLEMEZ OLDUĞUNA"],
    ["aym_bireysel", "Mülkiyet hakkının ihlal edildiğine ilişkin iddianın açıkça dayanaktan yoksun olması nedeniyle KABUL EDİLEMEZ OLDUĞUNA"],
  ],
  gonderme: [
    ["yargitay", "ek tebliğname düzenlenmesi için dava dosyasının Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["yargitay", "Dairemizin GÖREVSİZLİĞİNE, dosyanın görevli Yargıtay 11. Hukuk Dairesine GÖNDERİLMESİNE"],
  ],
  usul: [
    ["yargitay", "eksikliğin tamamlanması için dosyanın mahkemesine GERİ ÇEVRİLMESİNE"],
    ["danistay", "yeniden dava açmakta serbest olmak üzere dava dilekçesinin REDDİNE"],
    ["aym_norm", "konusu kalmayan istem hakkında KARAR VERİLMESİNE YER OLMADIĞINA"],
  ],
};

describe("tek etiket", () => {
  for (const [beklenen, satirlar] of Object.entries(OLUMLU)) test.each(satirlar)(`${beklenen}: %s, %s`, (mahkeme, hukum) => expect(tur(hukum, mahkeme)).toBe(beklenen));

  test("her_turun_en_az_iki_olumlu_ornegi_var", () => {
    const turler = ["onama", "duzelterek_onama", "bozma", "karma", "istemin_reddi", "kaldirma", "esastan_ret", "ihlal", "ihlal_yok", "iptal", "ret", "kabul_edilemez", "gonderme", "usul"];
    expect(Object.keys(OLUMLU).sort()).toEqual([...turler].sort());
    for (const t of turler) expect(OLUMLU[t]!.length, t).toBeGreaterThanOrEqual(2);
  });
});

describe("onama ile istemin reddi", () => {
  test("danistay_temyiz_isteminin_reddi_onama_degildir", () => {
    expect(tur("Vergi Mahkemesi kararına yönelik TEMYİZ İSTEMİNİN REDDİNE, dosyanın anılan Mahkemeye gönderilmesine", "danistay")).toBe("istemin_reddi");
  });
  test("istemin_reddi_ile_onanmasina_birlikteyse_onama", () => {
    expect(tur("davalı idarenin temyiz isteminin reddine, dava konusu işlemin iptali yolundaki kararın ONANMASINA", "danistay")).toBe("onama");
  });
  test("karar_duzeltme_isteminin_reddi_onama_degildir", () => {
    expect(tur("Dairemizin onama kararına yönelik karar düzeltme isteminin REDDİNE")).toBe("istemin_reddi");
    expect(tur("bozma kararının düzeltilmesi yolundaki istemin REDDİNE", "danistay")).toBe("istemin_reddi");
  });
  test("gerekcede_gecen_bozma_sozu_sayilmaz", () => {
    expect(tur("önceki bozma ilamına uyularak verilen hükmün ONANMASINA")).toBe("onama");
    expect(tur("bozma nedenlerinden hiçbiri bulunmadığından anılan kararın ONANMASINA", "danistay")).toBe("onama");
  });
  test("karar_duzeltme_kabuluyle_yeni_sonuc_yazilir", () => {
    expect(tur("karar düzeltme isteminin kabulüne, Dairemizin onama ilamının KALDIRILMASINA, hükmün BOZULMASINA")).toBe("bozma");
  });
});

describe("karma", () => {
  test("bozma_ve_dusme_karmadir", () => {
    expect(tur("hükmün BOZULMASINA, sanık hakkındaki kamu davasının gerçekleşen zamanaşımı nedeniyle DÜŞMESİNE")).toBe("karma");
  });
  test("kismen_onama_kismen_bozma_karmadir", () => {
    expect(tur("kararın iptale ilişkin kısmının ONANMASINA, tazminata ilişkin kısmının BOZULMASINA", "danistay")).toBe("karma");
  });
  test("duzeltilerek_onama_ayri_turdur", () => {
    // Düzelterek onamada "bozulmasına" geçiş sözüdür: hüküm sonunda düzeltilip onanmıştır.
    expect(tur("hükmün BOZULMASINA, ancak bu husus yeniden yargılamayı gerektirmediğinden hüküm fıkrasının 2. bendinin çıkarılması suretiyle DÜZELTİLEREK ONANMASINA")).toBe("duzelterek_onama");
  });
});

describe("usul", () => {
  test("geri_cevirme_devir_dusme_usuldur", () => {
    expect(tur("noksanın giderilmesi için dosyanın yerel mahkemeye GERİ ÇEVRİLMESİNE")).toBe("usul");
    expect(tur("başvurunun DÜŞMESİNE", "aym_bireysel")).toBe("usul");
    expect(tur("sanık hakkındaki kamu davasının DÜŞMESİNE")).toBe("usul");
  });
  test("aktarilan_iptal_karari_iptal_degildir", () => {
    // Önceki ölçümün üçüncü yanlışı: iptal, başka bir kararın aktarımıdır.
    expect(tur("anılan kuralın önceki bir kararla iptaline karar verilmiş olması karşısında, itiraz hakkında yeniden KARAR VERİLMESİNE YER OLMADIĞINA", "aym_norm")).toBe("usul");
  });
});

describe("gerçek kararlarda görülen kalıplar", () => {
  test.each<[string, SonucMahkemesi, string]>([
    // bozma → düzelterek onama: araya ayrı bir hükmün incelemesi girmedikçe tek hükümdür
    ["duzelterek_onama", "yargitay", "hükmün BOZULMASINA; hüküm fıkrasına (4) numaralı bendin eklenmesi suretiyle hükmün DÜZELTİLEREK ONANMASINA"],
    ["karma", "yargitay", "tehdit suçundan kurulan hükmün BOZULMASINA; hakaret suçundan kurulan hükmün incelenmesinde, 2. bendin çıkarılması suretiyle hükmün DÜZELTİLEREK ONANMASINA"],
    ["karma", "yargitay", "Temyiz edilen hükmün 2. bentte gösterilen sebeple BOZULMASINA; bozma kapsamı dışında kalan bölümlerinin ONANMASINA"],
    // geçiş sözü tek başına yeter: araya "yönünden," girse de, "düzeltilerek" yazılmasa da
    ["duzelterek_onama", "yargitay", "hükmün BOZULMASINA; bu husus yeniden yargılamayı gerektirmediğinden, adli para cezası yönünden, gün sayısının 20'ye indirilmesi suretiyle hükmün ONANMASINA"],
    // karar düzeltme "düzelterek onama" değildir
    ["onama", "yargitay", "karar düzeltme isteminin kabulü ile önceki ilamın kaldırılmasına; hükmün ONANMASINA"],
    // bir başka tarafın istemi reddedilmiş olsa da karar bozulmuştur; Danıştay'da "temyiz isteminin reddi" o kısmı ayakta tutar
    ["bozma", "yargitay", "davalı vekilinin temyiz isteminin miktar yönünden REDDİNE; davacının temyiz itirazlarının kabulü ile hükmün BOZULMASINA"],
    ["karma", "danistay", "davacının temyiz isteminin kısmen kabulüne; kararın cezaya ilişkin kısmının BOZULMASINA; kararın öbür kısmına yönelik temyiz isteminin REDDİNE"],
    ["karma", "danistay", "davalının temyiz isteminin kabulüne; İdare Mahkemesi kararının BOZULMASINA; DAVANIN REDDİNE"],
    ["bozma", "danistay", "davacının temyiz isteminin kabulüne; davanın süre aşımı yönünden reddine ilişkin İdare Mahkemesi kararının BOZULMASINA"],
    ["karma", "yargitay", "hükmün BOZULMASINA; kamu davasının gerçekleşen zamanaşımı nedeniyle 102 ve 104. maddeler uyarınca ORTADAN KALDIRILMASINA"],
    ["bozma", "yargitay", "istinaf başvurusunun esastan reddine ilişkin Bölge Adliye Mahkemesi kararının ORTADAN KALDIRILMASINA; İlk Derece Mahkemesi kararının BOZULMASINA"],
    // K1'in tek yanlışı: bir hükmün temyizi esastan reddedilmiş, öbür hüküm bozulmuş
    ["karma", "yargitay", "kasten öldürme suçundan kurulan hükme yönelik temyiz isteminin ESASTAN REDDİNE; hırsızlık suçundan kurulan hükmün BOZULMASINA"],
    ["okunamadi", "yargitay", "hükmün BOZULMASINA; 3. bendin çıkarılması suretiyle temyiz isteminin DÜZELTİLEREK ESASTAN REDDİNE"],
    // "esastan reddine dair karar" aktarımdır: kesin karara yönelik istem usulden reddedilmiştir
    ["istemin_reddi", "yargitay", "istinaf başvurusunun esastan reddine dair kararların temyizi mümkün olmadığından, sanığın temyiz isteminin 298. madde uyarınca REDDİNE"],
    ["bozma", "yargitay", "istinaf başvurusunun esastan reddine dair karara yönelik temyiz isteminin 298. madde uyarınca REDDİNE; öbür hükmün BOZULMASINA"],
    ["onama", "yargitay", "ek kararın ONANMASINA; temyiz edenin 500,00 TL disiplin para cezası ile CEZALANDIRILMASINA"],
    ["istemin_reddi", "yargitay", "süresinden sonra verilen temyiz dilekçesinin REDDİNE"],
    ["istemin_reddi", "yargitay", "koşulları taşımayan KANUN YARARINA BOZMA İSTEMİNİN REDDİNE"],
    ["usul", "yargitay", "yerinde görülmeyen YETKİSİZLİK kararının KALDIRILMASINA"],
    ["usul", "yargitay", "dosyanın 8. Ceza Dairesi'ne DEVRİNE ve esasının bu şekilde kapatılmasına"],
    ["usul", "yargitay", "temyizden vazgeçme nedeniyle dava dosyasının İNCELENMEKSİZİN İADESİNE"],
    ["gonderme", "danistay", "DAVANIN GÖREV YÖNÜNDEN REDDİNE; dosyanın görevli Vergi Mahkemesine gönderilmesine"],
    ["ret", "danistay", "davacının görevine son verilmesine ilişkin işlemin iptali istemi yönünden DAVANIN REDDİNE; dosyanın Danıştay Başsavcılığına gönderilmesine"],
    ["karma", "danistay", "Yönetmelik'in 5. maddesinin İPTALİNE; 6. maddesi yönünden DAVANIN REDDİNE"],
    ["okunamadi", "danistay", "YÜRÜTMENİN DURDURULMASI İSTEMİNİN REDDİNE"],
    ["kaldirma", "bam", "davacının istinaf başvurusunun ESASTAN REDDİNE; davalının istinaf başvurusunun KABULÜNE; İlk derece mahkemesi kararının KALDIRILMASINA; davanın KISMEN KABULÜNE"],
    ["kaldirma", "bam", "istinaf başvurusunun kabulü ile istinafa konu kararın HMK 353/1-b-2 uyarınca kaldırılarak ihtiyati haciz konulmasına"],
    ["esastan_ret", "bam", "davalının istinaf başvurusunun HMK 353/1-b-1 maddesi uyarınca reddine"],
    ["esastan_ret", "bam", "davalının istinaf başvuru talebinin ESASTAN REDDİNE; dava dosyasının ilk derece mahkemesine gönderilmesine"],
    ["gonderme", "diger", "mahkememizin görevsizliği sebebiyle davanın USULDEN REDDİNE; görevli mahkemenin Asliye Hukuk Mahkemesi olduğunun TESPİTİNE"],
    ["ret", "diger", "davanın hukuki yarar yokluğu nedeniyle USULDEN REDDİNE"],
    ["usul", "aym_norm", "itiraz başvurusunun Mahkemenin yetkisizliği nedeniyle REDDİNE"],
    ["iptal", "aym_norm", "kuralın Anayasa'ya aykırı olduğuna ve İPTALİNE; yürürlüğün durdurulması isteminin REDDİNE"],
    ["karma", "aym_norm", "(1) numaralı fıkranın Anayasa'ya aykırı olduğuna ve İPTALİNE; yürürlükte bulunan (2) numaralı fıkraya ilişkin iptal isteminin REDDİNE"],
    ["karma", "aym_bireysel", "mülkiyet hakkının İHLAL EDİLMEDİĞİNE; makul sürede yargılanma hakkının İHLAL EDİLDİĞİNE"],
  ])("%s: %s, %s", (beklenen, mahkeme, hukum) => {
    expect(sonucTuru(ozet(hukum), mahkeme)).toBe(beklenen);
  });
  test.each<[string, SonucMahkemesi, string]>([
    // I1: anlatıdaki "bozulması / onanması" hüküm değildir
    ["onama", "yargitay", "hükmün bozulması gerektiğine ilişkin yerinde görülmeyen temyiz itirazlarının reddiyle hükmün ONANMASINA"],
    ["onama", "yargitay", "önceki hükmün bozulması üzerine yeniden kurulan hükmün ONANMASINA"],
    ["istemin_reddi", "yargitay", "önceki hükmün bozulması üzerine kurulan hükme yönelik temyiz isteminin süre yönünden REDDİNE"],
    ["istemin_reddi", "yargitay", "görevsizlik kararlarının onanmasına veya bozulmasına ilişkin kararlara karşı karar düzeltme yolu kapalı olduğundan karar düzeltme isteminin REDDİNE"],
    ["istemin_reddi", "yargitay", "önceki ilamla onanarak kesinleştiği anlaşılan hükme yönelik temyiz isteminin REDDİNE"],
    ["duzelterek_onama", "yargitay", "bendin çıkarılması suretiyle hükmün düzeltilmiş bu şekliyle ONANMASI"],
    ["bozma", "yargitay", "açıklanan nedenle hükmün BOZULMASI"],
    // aktarılan onama/bozma: "ilişkin", "dair", "yönelik", "karar verilen"
    ["istemin_reddi", "yargitay", "hükmün onanmasına ilişkin ilama karşı yapılan karar düzeltme isteminin REDDİNE"],
    ["istemin_reddi", "yargitay", "hükmün bozulmasına dair ilama karşı yapılan karar düzeltme isteminin REDDİNE"],
    ["istemin_reddi", "danistay", "kararın bozulmasına yönelik temyiz isteminin REDDİNE"],
    ["istemin_reddi", "yargitay", "bozulmasına karar verilen hükme karşı yapılan itiraz isteminin REDDİNE"],
    // I2: ek karar (temyiz istemini reddeden yan karar) bozulup kaldırıldıysa sonuç, asıl hükme verilendir
    ["onama", "yargitay", "temyiz isteminin reddine ilişkin ek kararın BOZULARAK KALDIRILMASINA; usul ve yasaya uygun hükmün ONANMASINA"],
    ["istemin_reddi", "yargitay", "mahkemenin ek kararının BOZULARAK ORTADAN KALDIRILMASINA; temyiz dilekçesinin miktardan REDDİNE"],
    ["bozma", "yargitay", "mahkemenin ek kararının BOZULARAK KALDIRILMASINA; hükmün BOZULMASINA"],
    ["bozma", "yargitay", "temyiz isteminin reddine ilişkin ek kararın BOZULMASINA"],
    // I3: düşmenin ardından müsadere
    ["karma", "yargitay", "hükmün BOZULMASINA; kamu davasının zamanaşımı nedeniyle DÜŞÜRÜLMESİNE ve dava konusu eşyanın MÜSADERESİNE"],
    ["onama", "yargitay", "kamu davasının düşmesine ve eşyanın müsaderesine ilişkin hükmün ONANMASINA"],
    // I4: yazılmayan bir hüküm kaldı ("; …"): bozma kalır, istemin reddi okunamaz
    ["bozma", "yargitay", "hükmün BOZULMASINA; …"],
    ["okunamadi", "yargitay", "temyiz isteminin REDDİNE; …"],
    ["okunamadi", "danistay", "temyiz isteminin REDDİNE; …"],
    ["bozma", "danistay", "kararın BOZULMASINA; …"],
    ["karma", "yargitay", "hükmün BOZULMASINA; kamu davasının DÜŞMESİNE; …"],
    // I5: sağ kalan bozmalar
    ["karma", "yargitay", "hükmün BOZULMASINA; sanığın BERAATİNE"],
    ["karma", "yargitay", "kararın kanun yararına BOZULMASINA; sanığın 100,00 TL adli para cezası ile CEZALANDIRILMASINA"],
    ["karma", "yargitay", "hükmün BOZULMASINA; sanığa CEZA VERİLMESİNE YER OLMADIĞINA"],
    ["okunamadi", "yargitay", "hükmün BOZULMASINA; öbür yönleri uygun olan hükmün DÜZELTİLEREK ONANMASINA"],
    ["istemin_reddi", "yargitay", "1412 sayılı Kanun'un 317. maddesi uyarınca REDDİNE"],
    ["okunamadi", "bam", "istinaf başvurusunun ESASTAN REDDİNE; hükmün ONANMASINA"],
    ["okunamadi", "diger", "Davanın KABULÜNE; fazlaya ilişkin istemin REDDİNE"],
    ["karma", "danistay", "İdare Mahkemesi kararının BOZULMASINA; dava konusu işlemin İPTALİNE"],
    // M1
    ["bozma", "yargitay", "Bölge Adliye Mahkemesi kararının asıl davanın reddi yönünden ORTADAN KALDIRILMASINA; İlk Derece Mahkemesi kararının BOZULMASINA"],
    // M2: geri çevirme, dosya araya başka bir yer girerek gönderilse de usuldür
    ["usul", "yargitay", "dosyanın incelenmeksizin mahalline İADE edilmek üzere Yargıtay Cumhuriyet Başsavcılığına GÖNDERİLMESİNE"],
    ["usul", "yargitay", "dava dosyasının mahkemesine iadesi için Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["gonderme", "yargitay", "itiraz merciince incelenmek üzere dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    // görüş eksiği için Başsavcılığa yollanan dosya gönderilmiştir: "iade" Daireye dönüştür
    ["gonderme", "yargitay", "katılanın temyizi hakkında görüş bildirilmediği anlaşılmakla ek tebliğname düzenlendikten sonra iadesi için dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["gonderme", "yargitay", "ek tebliğname düzenlenerek eksiklik giderildikten sonra Dairemize iade edilmek üzere esası incelenmeyen dosyanın Yargıtay Cumhuriyet Başsavcılığına GÖNDERİLMESİNE"],
    // tebliğ ya da dilekçe eksiği için alt mahkemeye dönen dosya, ek tebliğname istense de geri çevrilmiştir
    ["usul", "yargitay", "hükmün temyiz edilmesi hâlinde ek tebliğname düzenlendikten sonra iadesi için dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "gerekçeli kararın katılana tebliği ve ek tebliğname düzenlenmesinden sonra iadesi için dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "ek tebliğname düzenlendikten sonra iade edilmek üzere dosyanın mahalline gönderilmesi için Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "ek tebliğname düzenlendikten sonra iade edilmesi kaydıyla dosyanın Örnek Bölge Adliye Mahkemesi 2. Ceza Dairesine gönderilmek üzere Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["gonderme", "yargitay", "Bölge Adliye Mahkemesi kararına yönelik temyiz hakkında ek tebliğname düzenlendikten sonra iadesi için dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "dilekçe ve ek tebliğname ile birlikte iadesi için dosyanın mahkemesine gönderilmek üzere Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "katılanın temyiz ettiği takdirde ek tebliğname de düzenlenerek iade edilmek üzere dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "temyiz etmeleri durumunda ek tebliğname düzenlenmesinden sonra iadesinin temini için dosyanın Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    ["usul", "yargitay", "dosyanın incelenmeksizin iadesi için Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE"],
    // M3: Yargıtay bozup davayı kendisi bitirdi; yönü önemli değil
    ["karma", "yargitay", "kararın BOZULARAK ORTADAN KALDIRILMASINA; davanın REDDİNE"],
    ["karma", "yargitay", "kararın BOZULARAK ORTADAN KALDIRILMASINA; feshin GEÇERSİZLİĞİNE"],
    ["karma", "yargitay", "kararın BOZULARAK ORTADAN KALDIRILMASINA; davacının İŞE İADESİNE"],
    ["karma", "yargitay", "kararın BOZULARAK ORTADAN KALDIRILMASINA; davanın KABULÜNE"],
    ["bozma", "yargitay", "davalının temyiz itirazlarının KABULÜNE; hükmün BOZULMASINA"],
    // M4: süre, kesinlik, yetki yüzünden ret Danıştay'da da sonucu değiştirmez
    ["bozma", "danistay", "davacının temyiz isteminin süre aşımı nedeniyle REDDİNE; davalının temyiz isteminin KABULÜNE; kararın BOZULMASINA"],
    ["bozma", "danistay", "davacının temyiz isteminin İNCELENMEKSİZİN REDDİNE; kararın BOZULMASINA"],
    ["karma", "danistay", "davanın süre aşımı yönünden reddine ilişkin hüküm fıkrasına yönelik temyiz isteminin REDDİNE; kararın öbür kısmının BOZULMASINA"],
    ["bozma", "yargitay", "hükmün onanması gerektiğine ilişkin karşı tarafın yerinde görülmeyen savunmasına karşın hükmün BOZULMASINA"],
    ["istemin_reddi", "yargitay", "önceki bozma ilamı ile \"bozulmasına\" ve dosyanın yeniden görülmek üzere gönderilmesine karar verildiği anlaşılan hükme yönelik temyiz isteminin REDDİNE"],
    ["bozma", "yargitay", "temyiz isteminin reddine ilişkin ek kararın BOZULARAK ORTADAN KALDIRILMASINA; dosyanın mahkemesine GÖNDERİLMESİNE"],
    // konu sözü ret nedeni değildir
    ["karma", "danistay", "yetki belgesinin iptaline ilişkin kısmına yönelik temyiz isteminin REDDİNE; kararın öbür kısmının BOZULMASINA"],
    ["karma", "danistay", "ödeme süresinin uzatılmasına ilişkin kısmına yönelik temyiz isteminin REDDİNE; kararın öbür kısmının BOZULMASINA"],
    ["karma", "danistay", "davanın kesinlikten reddine ilişkin kısmına yönelik temyiz isteminin REDDİNE; kararın öbür kısmının BOZULMASINA"],
    ["bozma", "danistay", "davacının süresinde yapılmayan temyiz isteminin REDDİNE; kararın BOZULMASINA"],
    // dosyanın iadesi olmayan iade sözü göndermeyi usule çevirmez
    ["gonderme", "yargitay", "fazla ödenen vergi iadesi için açılan davaya ait dosyanın görevli Yargıtay 3. Hukuk Dairesine GÖNDERİLMESİNE"],
    ["gonderme", "yargitay", "dosyanın eksiklik nedeniyle iade olunduğu anlaşılmakla sehven gelen dosyanın Yargıtay 17. Ceza Dairesine GÖNDERİLMESİNE"],
    // kanun yararına bozulan ek karar incelenen kararın kendisidir
    ["karma", "yargitay", "Ağır Ceza Mahkemesinin ek kararının 5271 sayılı Kanun'un 309. maddesi uyarınca BOZULMASINA; öbür hükmün ONANMASINA"],
    // bir hüküm düz, öbürü düzeltilerek onandı
    ["duzelterek_onama", "yargitay", "asıl davada hükmün ONANMASINA; birleşen davada hükmün DÜZELTİLEREK ONANMASINA"],
    ["onama", "yargitay", "hükmün ONANMASINA; …"],
  ])("inceleme turu 1, %s: %s, %s", (beklenen, mahkeme, hukum) => {
    expect(sonucTuru(ozet(hukum), mahkeme)).toBe(beklenen);
  });
  test("ozet_en_az_uc_bin_karakterle_istenir", () => {
    // Dar bütçede kalemler düşer ve ikinci hüküm gizlenir.
    const dar = ozet("hükmün ONANMASINA", { yaz: (azami) => (azami >= 3_000 ? "asıl davada hükmün ONANMASINA; birleşen davada hükmün BOZULMASINA" : "hükmün ONANMASINA") });
    expect(sonucTuru(dar, "yargitay")).toBe("karma");
  });
  test("uzun_noktalama_dizisi_dogrusal_surer", () => {
    const uzun = ozet("hükmün ONANMASINA" + ". ".repeat(20_000) + "x");
    sonucTuru(ozet("hükmün ONANMASINA"), "yargitay"); // ısınma
    const t = performance.now();
    sonucTuru(uzun, "yargitay");
    expect(performance.now() - t).toBeLessThan(250); // karesel kırpma burada saniyeyi bulur
  });
  test("eksik_imi_ve_yineleme_sayisi_kalem_degildir", () => {
    expect(sonucTuru(ozet("hükmün ONANMASINA; …"), "yargitay")).toBe("onama");
    expect(sonucTuru(ozet("aykırı olmadığına ve itirazın REDDİNE (3 kez); …"), "aym_norm")).toBe("ret");
    expect(sonucTuru(ozet("mahkeme kararının (BOZULMASINA)"), "yargitay")).toBe("bozma");
  });
});

describe("emin olunamayan okunamadi", () => {
  test("hukum_bulunamazsa_okunamadi", () => {
    expect(sonucTuru(hukumCoz("Dosya incelendi. Davacı vekili hükmün bozulmasına karar verilmesini istemiştir."), "yargitay")).toBe("okunamadi");
    expect(sonucTuru(ozet(null), "yargitay")).toBe("okunamadi");
    // Sonuç bulundu ama sığmadı: `yaz` null döner.
    expect(sonucTuru(ozet(null, { bulundu: true }), "danistay")).toBe("okunamadi");
  });
  test("belgede_birden_cok_karar_varsa_okunamadi", () => {
    expect(sonucTuru(ozet("hükmün BOZULMASINA", { birdenCok: true }), "yargitay")).toBe("okunamadi");
  });
  test("iki_kural_celisirse_okunamadi", () => {
    // Ne kanun yolu istemi ne dava: hangisinin reddedildiği belli değil ve yanında kabul var.
    expect(tur("davanın REDDİNE, temyiz isteminin REDDİNE", "yargitay")).toBe("okunamadi");
  });
  test("ilk_derece_kabulunun_turu_yoktur", () => {
    expect(tur("Davanın KABULÜNE, 1.000,00 TL'nin davalıdan tahsiline", "diger")).toBe("okunamadi");
    expect(tur("Davanın KISMEN KABULÜNE, fazlaya ilişkin istemin REDDİNE", "diger")).toBe("okunamadi");
  });
  test("taninmayan_hukum_okunamadi", () => {
    expect(sonucTuru(ozet("yürütmenin DURDURULMASINA"), "danistay")).toBe("okunamadi");
    expect(sonucTuru(ozet(""), "yargitay")).toBe("okunamadi");
  });
});

describe("mahkeme", () => {
  test.each([
    ["YARGITAY", "Yargıtay", "yargitay"],
    ["YARGITAYKARARI", "Yargıtay", "yargitay"],
    ["KYB", "Yargıtay", "yargitay"],
    ["DANISTAYKARAR", "Danıştay", "danistay"],
    ["AYM_NORM", "Anayasa Mahkemesi", "aym_norm"],
    ["AYM_BIREYSEL", "Anayasa Mahkemesi", "aym_bireysel"],
    ["ISTINAFHUKUK", "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi", "bam"],
    ["EMSAL", "ÖRNEK BÖLGE ADLİYE MAHKEMESİ 3. HUKUK DAİRESİ", "bam"],
    ["EMSAL", "Örnek Bölge İdare Mahkemesi 2. İdari Dava Dairesi", "bim"],
    ["EMSAL", "Örnek 3. Asliye Ticaret Mahkemesi", "diger"],
    ["YERELHUKUK", "Örnek 3. Asliye Hukuk Mahkemesi", "diger"],
    ["ISTINAFCEZA", "", "bam"],
    ["BILINMEYEN", "", "diger"],
    ["KVKK_KURUL_KARARI", "Kişisel Verileri Koruma Kurulu", "diger"],
  ])("%s / %s → %s", (kunyeTuru, mahkeme, beklenen) => expect(sonucMahkemesi({ kaynak: "korpus", tur: kunyeTuru, mahkeme })).toBe(beklenen));
  test("eksik_kunye_firlatmaz", () => {
    // Sayım ham künye okur: tek bozuk kayıt işi düşürmemeli.
    for (const k of [{ kaynak: "korpus", tur: "EMSAL", mahkeme: null }, { kaynak: "korpus", tur: "EMSAL" }, { kaynak: "korpus" }]) expect(sonucMahkemesi(k as never)).toBe("diger");
  });
});
