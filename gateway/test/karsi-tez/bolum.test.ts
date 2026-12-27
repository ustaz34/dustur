// Kararın bölgeleri ve konunun geçtiği yer (`konu_yeri`): src/karsi-tez/bolum.ts. Düz Node, ağ yok; metinler sentetiktir.
import { describe, expect, test } from "vitest";

import { bolumle, konuYeri } from "../../src/karsi-tez/bolum";
import { konuSuzgeci, konuYanYana } from "../../src/karsi-tez/suzgec";

/** Bölgelerin sırası; art arda aynı olanlar bir kez. */
const bolgeler = (metin: string): string[] => bolumle(metin).parcalar.map((p) => p.bolge).filter((b, i, l) => b !== l[i - 1]);
/** `soz`ü taşıyan parçanın bölgesi. */
const bolgesi = (metin: string, soz: string): string | undefined => bolumle(metin).parcalar.find((p) => p.metin.includes(soz))?.bolge;
const T = "tahliye taahhüdü";
const gecis = (metin: string, konu = T, daire: string | null = "3. Hukuk Dairesi"): ReturnType<typeof konuYeri> => konuYeri(metin, daire, konuSuzgeci(konu), konuYanYana(konu), konu);
const yeri = (metin: string, konu = T, daire: string | null = "3. Hukuk Dairesi"): string => gecis(metin, konu, daire).yer;

const KUNYE = "MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2015\n";
const GEREGI = "Dosya incelendi, gereği düşünüldü:";
const SONUC = "SONUÇ: Yukarıda açıklanan nedenlerle hükmün BOZULMASINA, 04.03.2015 tarihinde oybirliğiyle karar verildi.";
const BASKA = "Sözleşme yazılıdır.";
/** Başlıksız eski Yargıtay kararı: işaretten önceki yer ve mahkemenin sözleri. */
const eski = (once: string, sonra: string): string => `${KUNYE}\n${once}\n${GEREGI}\n${sonra}\n${SONUC}`;
/** Yeni biçim: numaralı bölümler. */
const yeni = (gerekce: string): string => `I. DAVA\nDava açılmıştır.\nIII. GEREKÇE\n${gerekce}\nIV. KARAR\nHükmün ONANMASINA karar verildi.`;
const DEGER = "degerlendirme";
const DISINDA = "degerlendirme_disinda";

describe("bolumle", () => {
  test("basliksiz_yargitay_karari_cumle_cumle_ayrilir", () => {
    const m = eski(
      "Hükmün temyizen incelenmesi süresinde yapılmıştır.",
      [
        "Taraflar arasındaki alacak davasında yerel sözler vardır.",
        "Davacı vekili, kira bedelinin ödenmediğini ileri sürmüştür.",
        "Mahkemece davanın kabulüne karar verilmiş, hüküm davalı tarafından temyiz edilmiştir.",
        "Uyuşmazlık, sözleşmenin geçerli olup olmadığı noktasında toplanmaktadır.",
        "Somut olayda sözleşme yazılı biçimde yapılmak zorundadır.",
      ].join(" "),
    );
    expect(bolgesi(m, "Örnek Mahkemesi")).toBe("kunye");
    expect(bolgesi(m, "temyizen incelenmesi")).toBe("bilinmiyor"); // işaretten önce: kimin sözü olduğu belli değil
    expect(bolgesi(m, "Taraflar arasındaki")).toBe("ozet");
    expect(bolgesi(m, "ileri sürmüştür")).toBe("taraf");
    expect(bolgesi(m, "Mahkemece")).toBe("aktarim");
    expect(bolgesi(m, "Uyuşmazlık")).toBe("degerlendirme"); // çözülecek soruyu mahkeme kurar
    expect(bolgesi(m, "Somut olayda")).toBe("degerlendirme");
    expect(bolgesi(m, "BOZULMASINA")).toBe("hukum");
  });

  test("uyusmazlik_cumlesi_tarafi_davayi_ve_mahkemeyi_ansa_da_mahkemenin_sozudur", () => {
    for (const c of [
      "Taraflar arasındaki uyuşmazlık, davalının taahhüdünün geçerli olup olmadığı noktasında toplanmaktadır.",
      "Uyuşmazlık, davacının talep ettiği bedelin istenip istenemeyeceği hususundadır.",
      "Uyuşmazlık, yerel mahkemenin reddedilen istem hakkındaki değerlendirmesinin yerinde olup olmadığına ilişkindir.",
    ])
      expect(bolgesi(eski("", c), "yuşmazlık"), c).toBe("degerlendirme");
    expect(bolgesi(eski("", "Uyuşmazlık çıkınca davacı bedelin ödenmesini talep etmiştir."), "yuşmazlık")).toBe("taraf"); // soruyu kurmuyor
    for (const c of ["Uyuşmazlık, kira bedelinin tespiti istemine ilişkindir.", "Uyuşmazlık, kira bedelinin tespitine ilişkindir."]) expect(bolgesi(eski("", c), "yuşmazlık"), c).toBe("bilinmiyor"); // davanın türünü mü soruyu mu yazdığı belli değil
  });

  test("numarali_basliklar_bolumunu_belirler", () => {
    const m = [
      "I. DAVA", "Kiralananın boşaltılması istemidir.",
      "II. CEVAP", "Sözleşme sona ermemiştir.",
      "III. İLK DERECE MAHKEMESİ KARARI", "Dava yerindedir.",
      "IV. TEMYİZ", "Dosya geldi.",
      "V. İLGİLİ HUKUK", "Kiracı yazılı olarak boşaltmayı üstlenebilir.",
      "VI. GEREKÇE", "Taahhüt serbest iradeyle verilmiştir.",
      "VII. KARAR", "Açıklanan nedenlerle temyiz olunan kararın ONANMASINA,",
      "KARŞI OY", "Çoğunluğun görüşüne katılmıyorum.",
    ].join("\n");
    const govde = ["Kiralananın", "Sözleşme sona", "Dava yerindedir", "Dosya geldi", "Kiracı yazılı", "Taahhüt serbest", "ONANMASINA", "katılmıyorum"];
    expect(govde.map((s) => bolgesi(m, s))).toEqual(["ozet", "taraf", "aktarim", "aktarim", "mevzuat", "degerlendirme", "hukum", "karsi_oy"]);
  });

  test("istinafin_gerekcesi_ve_sonucu_yargitayin_degildir", () => {
    const m = [
      "IV. İSTİNAF", "A. İstinaf Yoluna Başvuranlar", "Davalı vekili başvurmuştur.",
      "B. İstinaf Sebepleri", "Bedel yüksektir.",
      "C. Gerekçe ve Sonuç", "Taahhüt geçersizdir.",
      "V. TEMYİZ", "A. Temyiz Yoluna Başvuranlar", "Davacı vekili başvurmuştur.",
      "C. Gerekçe", "1. Uyuşmazlık ve Hukuki Nitelendirme", "Olay açıktır.", "2. İlgili Hukuk", "Kanunun ilgili maddeleri.", "3. Değerlendirme", "Taahhüt geçerlidir.",
      "VI. KARAR", "Kararın BOZULMASINA,",
    ].join("\n");
    expect(["Bedel yüksektir", "geçersizdir", "Olay açıktır", "Kanunun ilgili", "geçerlidir", "BOZULMASINA"].map((s) => bolgesi(m, s))).toEqual(["taraf", "aktarim", "degerlendirme", "mevzuat", "degerlendirme", "hukum"]);
  });

  test("danistay_basliklari", () => {
    const uzun = (soz: string): string => `${soz} ${"açıklaması dosyadaki belgelerden anlaşılmaktadır ve ".repeat(4)}bitmiştir.`;
    const m = [
      `İSTEMİN KONUSU : ${uzun("Encümen işlemi")}`,
      "YARGILAMA SÜRECİ :", "İşlem yerinde görülmüştür.",
      "TEMYİZ EDENİN İDDİALARI :", "İşlem yerinde değildir.",
      "KARŞI TARAFIN SAVUNMASI : Savunma verilmemiştir.",
      "DANIŞTAY TETKİK HÂKİMİ ÖRNEK KİŞİ'NİN DÜŞÜNCESİ : İstemin reddi gerekir.",
      "TÜRK MİLLETİ ADINA", "Karar veren daire dosyayı ele aldı, işin gereği görüşüldü:",
      "İNCELEME VE GEREKÇE:", "Yapı izinsizdir.",
      "İLGİLİ MEVZUAT:", "Aykırı yapıya ceza verilir.",
      "HUKUKİ DEĞERLENDİRME:", "Ceza ölçülüdür.",
      "KARAR SONUCU:", "Açıklanan nedenlerle istemin reddine,",
    ].join("\n");
    const sozler = ["Encümen", "yerinde görülmüştür", "yerinde değildir", "Savunma verilmemiştir", "Yapı izinsizdir", "Aykırı yapıya", "Ceza ölçülüdür", "istemin reddine"];
    expect(sozler.map((s) => bolgesi(m, s))).toEqual(["ozet", "aktarim", "taraf", "taraf", "degerlendirme", "mevzuat", "degerlendirme", "hukum"]);
  });

  test("ceza_kararinin_bolumleri", () => {
    const m = [
      "I. HUKUKÎ SÜREÇ", "Yargılama yapılmıştır.", "II. TEMYİZ SEBEPLERİ", "Ceza ağırdır.",
      "III. OLAY VE OLGULAR", "A. İlk Derece Mahkemesinin Kabulü", "Eylem sabittir.",
      "IV. GEREKÇE", "Vekâlet ücreti yönünden", "Miktar az belirlenmiştir.", "V. KARAR", "Hükmün ONANMASINA,",
    ].join("\n");
    expect(["Yargılama yap", "ağırdır", "sabittir", "az belirlenmiştir", "ONANMASINA"].map((s) => bolgesi(m, s))).toEqual(["aktarim", "taraf", "aktarim", "degerlendirme", "hukum"]);
  });

  test("kisa_degerli_baslik_yalniz_kendi_satirini_etiketler", () => {
    const m = `DAVA TÜRÜ : Alacak\nDAVACI : Örnek Kişi\n${GEREGI}\nSözleşme geçerlidir.`;
    expect(bolgesi(m, "Alacak")).toBe("ozet");
    expect(bolgesi(m, "Örnek Kişi")).toBe("taraf");
    expect(bolgesi(m, "Sözleşme geçerlidir")).toBe("degerlendirme");
    expect(bolgesi(`${GEREGI}\nDAVA TÜRÜ : Alacak\nSözleşme geçerlidir.`, "Sözleşme geçerlidir")).toBe("degerlendirme");
  });

  test("numarali_karar_basligi_hukumdur_numarasizi_govdenin_basidir", () => {
    expect(bolgesi("III. GEREKÇE\nTaahhüt geçerlidir.\nIV. KARAR\nHarç alınmasına yer yoktur.", "Harç")).toBe("hukum");
    expect(bolgesi("K A R A R\nTaahhüt geçerlidir.", "Taahhüt")).toBe("degerlendirme");
  });

  test("baslik_sozuyle_baslayan_cumle_baslik_degildir", () => {
    const m = `GEREKÇE\nTaahhüt geçerlidir.\nCevap dilekçesi verilmesi süreye bağlıdır.\nBedel yüksektir.`;
    expect(bolgesi(m, "Bedel")).toBe("degerlendirme");
  });

  test("geregi_dusunuldu_onceki_basligi_kapatir", () => {
    expect(bolgeler(`CEVAP\nSözleşme bitmiştir.\n${GEREGI}\nSözleşme geçerlidir.`)).toEqual(["taraf", "degerlendirme"]);
  });

  test("isaret_yoksa_basliksiz_yer_bilinmez", () => {
    const { parcalar, isaretli } = bolumle(`${KUNYE}\nSözleşme geçerlidir.`);
    expect(isaretli).toBe(false);
    expect(parcalar.at(-1)!.bolge).toBe("bilinmiyor");
    // Taraf ve aktarım cümlesi işaretsiz yerde de kendini belli eder.
    expect(bolgesi("Davacı vekili geçersizliği ileri sürmüştür.", "Davacı")).toBe("taraf");
    // Künyedeki «HÜKÜM» incelenen hükümdür, mahkemeninki değil: kısa değerli başlık işaret sayılmaz.
    const ceza = `SUÇ : Hırsızlık\nHÜKÜM : Beraat\nKARAR NO : 2015/3`;
    expect(bolumle(ceza)).toMatchObject({ isaretli: false, parcalar: [{ bolge: "ozet", metin: " Hırsızlık" }, { bolge: "aktarim", metin: " Beraat" }, { bolge: "kunye", metin: "KARAR NO : 2015/3" }] });
    expect(bolgesi(`${ceza}\n${GEREGI}\nHÜKÜM : Ret`, "Ret")).toBe("hukum");
    // «… sayılı Kanuna / Muhalefet» diye kırılmış künye karşı oy değildir.
    expect(bolgesi(`SUÇ : 1111 sayılı Kanuna\nMUHALEFET\n${GEREGI}\nSözleşme geçerlidir.`, "Sözleşme geçerlidir")).toBe("degerlendirme");
  });

  test("hicbir_soz_yitmez", () => {
    const m = eski(
      "Davacı vekili gelmiştir. Duruşma yapıldı.",
      `Sözleşme geçerlidir. Taahhüt yazılıdır. Mahkemece “${"taahhüt serbest iradeyle verilmiştir ".repeat(3)}” gerekçesiyle dava reddedilmiş ise de, süre geçmemiştir. Alman Medeni Kanunu § 249 ve “${"kiracı söz verebilir ".repeat(4)}” § 250 karşılaştırılmıştır.`,
    );
    const birlesik = bolumle(m).parcalar.map((p) => p.metin).join(" ");
    for (const s of m.split(/\s+/u).filter((x) => x !== "" && !/^SONUÇ:$|:$/.test(x))) expect(birlesik, s).toContain(s);
    expect(bolumle("").parcalar).toEqual([]);
  });
});

/** Her satır: [ad, metin, beklenen, konu?, daire?]. */
type Satir = [string, string, string, string?, string?];
const dene = (satirlar: Satir[]): void => {
  test.each(satirlar)("%s", (_ad, metin, beklenen, konu = T, daire = "3. Hukuk Dairesi") => {
    expect(yeri(metin, konu, daire)).toBe(beklenen);
  });
};

describe("aktarılan söz mahkemenin değerlendirmesi değildir", () => {
  const iddia = (ara: string): string => eski("", `Davacı vekili, ${ara}ileri sürmüştür. ${BASKA}`);
  dene([
    ["taraf, yalın", iddia("tahliye taahhüdü bulunduğunu "), DISINDA],
    ["taraf, noktalı tarih", iddia("01.02.2015 tarihli tahliye taahhüdü bulunduğunu "), DISINDA],
    ["taraf, tek haneli tarih", iddia("1. 2. 2015 günlü tahliye taahhüdü bulunduğunu "), DISINDA],
    ["taraf, üç nokta ile adsızlaştırma", iddia("davalı ...'ın tahliye taahhüdü verdiğini "), DISINDA],
    ["taraf, ardı büyük harfli üç nokta", iddia("davalı ... Örnek'in tahliye taahhüdü verdiğini "), DISINDA],
    ["taraf, üç nokta imi", iddia("davalı …'ın tahliye taahhüdü verdiğini "), DISINDA],
    ["taraf, kanun kısaltması", iddia("6098 S.K. uyarınca tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, binlik ayırıcı", iddia("10.000 TL bedelli sözleşmede tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, ondalık ayırıcı", iddia("1.5 yıl sonra tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, sıra sayısı", iddia("352. Madde uyarınca tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, baş harf", iddia("davalı A. K. tarafından tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, şirket kısaltması", iddia("Örnek İnş. San. ve Tic. Ltd. Şti. ile yapılan sözleşmede tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, A.Ş.", iddia("Örnek A.Ş. Genel Müdürüne tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, md. ve No.", iddia("TBK 352. md. Uyarınca, Örnek Sok. No. 5 için tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, Dr. ve vb.", iddia("Dr. Örnek vb. Kişilerin önünde tahliye taahhüdü verildiğini "), DISINDA],
    ["taraf, konu kırık satırdan önce", iddia("tahliye taahhüdünün\nkiracı tarafından verildiğini "), DISINDA],
    ["taraf, satır kırık", iddia("sözleşmenin yapıldığını, kiracının\ntahliye taahhüdü verdiğini "), DISINDA],
    ["taraf, boş satırla kırık", iddia("sözleşmenin yapıldığını, kiracının\n\ntahliye taahhüdü verdiğini "), DISINDA],
    ["taraf, 500 karakterden uzun", iddia(`tahliye taahhüdü bulunduğunu, ${"kiracının borcunu ödemediğini ve sözleşmeye uymadığını, ".repeat(12)}`), DISINDA],
    ["alt mahkeme, üç nokta", eski("", `Mahkemece, davalı ...'ın verdiği tahliye taahhüdünün geçersiz olduğu gerekçesiyle davanın reddine karar verilmiştir. ${BASKA}`), DISINDA],
    ["alt mahkeme, noktalı tarih", eski("", `İlk derece mahkemesince, 01.02.2015 tarihli tahliye taahhüdünün geçersiz olduğu gerekçesiyle davanın reddine karar verilmiştir. ${BASKA}`), DISINDA],
    ["alt mahkeme, 600 karakterden uzun", eski("", `Mahkemece, tahliye taahhüdünün geçersiz olduğu, ${"kiracının baskı altında kaldığı ve iradesinin serbest olmadığı, ".repeat(12)}bu nedenle davanın reddine karar verilmiştir. ${BASKA}`), DISINDA],
    ["alt mahkeme, özne öbür satırda", eski("", `Mahkemece;\ntahliye taahhüdünün geçersiz olduğu gerekçesiyle davanın reddine karar verilmiş, hüküm davacı tarafından temyiz edilmiştir. ${BASKA}`), DISINDA],
    ["bitişik cümle", eski("", `Davacı tahliye taahhüdüne dayanarak tahliye istemiştir.Mahkemece dava reddedilmiştir.${BASKA}`), DISINDA],
    ["dava türü, noktalı virgül", yeni(`Dava; tahliye taahhüdüne dayalı işlemin iptali istemiyle açılmıştır.\n${BASKA}`), DISINDA],
    ["dava türü, «gününde verilen dilekçe»", `MAHKEMESİ : Örnek Mahkemesi\nDavacı vekili tarafından, davalı aleyhine 01.02.2015 gününde verilen dilekçe ile tahliye taahhüdüne dayalı tahliye istenmesi üzerine yapılan duruşma sonunda verilen hüküm temyiz edilmekle gereği düşünüldü:\n${BASKA}\n${SONUC}`, DISINDA],
    ["dava türü, taraflar arasındaki dava", eski("", `Taraflar arasındaki tahliye taahhüdüne dayalı davanın yargılaması yapılmıştır. ${BASKA}`), DISINDA],
    ["dava türü, istemine ilişkindir", eski("", `Dava, tahliye taahhüdüne dayalı tahliye istemine ilişkindir. ${BASKA}`), DISINDA],
    ["dava türü, çoğul ve numaralı", eski("", `1- Dava, tahliye taahhüdüne dayalı tahliye ve alacak istemlerine ilişkindir. ${BASKA}`), DISINDA],
    ["dava türü, asıl dava", eski("", `Asıl dava, tahliye taahhüdünün iptaline ilişkindir. ${BASKA}`), DISINDA],
    ["dava türü, ilişkin olup", eski("", `Nitelendirmeye göre istek tahliye taahhüdüne dayalı tahliye istemine ilişkin olup, sözleşme yazılıdır.`), DISINDA],
    ["dosya geçmişi, «karar verildiği anlaşılmaktadır»", yeni(`Dosyanın incelenmesinden, tahliye taahhüdüne dayanan davanın reddine karar verildiği anlaşılmaktadır. ${BASKA}`), DISINDA],
    ["dosya geçmişi, «talep ettiği görülmüştür»", yeni(`Davacının tahliye taahhüdüne dayanarak tahliye talep ettiği görülmüştür. ${BASKA}`), DISINDA],
    ["tarafın temyizinin konusu", eski("", `Davalı vekilinin temyizi tahliye taahhüdünün geçersizliğine yöneliktir. ${BASKA}`), DISINDA],
    ["tarafın temyiz itirazlarının konusu", yeni(`Davalının temyiz itirazları tahliye taahhüdüne ilişkindir. ${BASKA}`), DISINDA],
    ["dosyanın gelişi", eski("", `Tahliye taahhüdüne dayanan davaya ait dosya Daireye verilmekle incelendi.\n${BASKA}`), DISINDA],
    ["alt mahkemenin gerekçesindeki tartma sözü", eski("", `Bölge Adliye Mahkemesince, tahliye taahhüdünün geçersiz sayılmasında isabetsizlik olmadığı gerekçesiyle başvurunun reddine karar verilmiştir. ${BASKA}`), DISINDA],
    ["önceki onama", eski("", `Dairemizce tahliye taahhüdüne ilişkin itirazların reddi ile hükmün onanmasına karar verilmiştir. ${BASKA}`), DISINDA],
    ["tarafın yapmadığı istem", yeni(`Davacı tahliye taahhüdüne dayalı tahliye isteminde bulunmamış, bedel istemiştir. ${BASKA}`), DISINDA],
    ["incelenen hükmün uzun künyesi", `SUÇ : Hırsızlık\nHÜKÜM : Sanığın tahliye taahhüdü nedeniyle ${"ayrı ayrı cezalandırılmasına, ".repeat(8)}\n${GEREGI}\n${BASKA}\n${SONUC}`, DISINDA],
    ["gerekçe içinde iki kesme imiyle kanun metni", yeni("Kanun'un 352. maddesinde ''Kiracı tahliye taahhüdü vermişse kiraya veren sözleşmeyi bir ay içinde sona erdirebilir.'' denilmektedir.\nSomut olayda temyiz süresi geçmiştir."), DISINDA],
    ["kanun metninin sunuşu", yeni("Kanun'un \"Tahliye taahhüdü\" başlıklı 352. maddesi, “Kiracı yazılı söz vermişse kiraya veren sözleşmeyi bir ay içinde sona erdirebilir” hükmünü içermektedir.\nSomut olayda temyiz süresi geçmiştir."), DISINDA],
    ["gerekçe içinde kanun metni", yeni("6098 sayılı Kanun'un 352. maddesi; “Kiracı tahliye taahhüdü vermişse kiraya veren sözleşmeyi bir ay içinde sona erdirebilir” hükmünü içermektedir.\nSomut olayda temyiz süresi geçmiştir."), DISINDA],
    ["gerekçe içinde düz tırnaklı kanun metni", yeni("Kanun'un 352. maddesinde \"Kiracı tahliye taahhüdü vermişse kiraya veren sözleşmeyi bir ay içinde sona erdirebilir.\" denilmektedir.\nSomut olayda temyiz süresi geçmiştir."), DISINDA],
    ["aktarılan bozma ilamı", eski("", `Dairemizin 01.02.2015 tarihli ilamı ile “tahliye taahhüdünün geçerli olduğu kabul edilmelidir, dava bu nedenle kabul edilmelidir” denilerek bozulmuştur. ${BASKA}`), DISINDA],
    ["çok satırlı bozma ilamı alıntısı", `${GEREGI}\nDairemizin ilamıyla karar şu gerekçeyle bozulmuştur:\n“Kiracı yazılı söz vermiştir ve bu söz bağlayıcıdır.\nTahliye taahhüdü geçerlidir.”\nBozmaya uyulmuştur.\nHükmün ONANMASINA karar verildi.`, DISINDA],
    ["ayraç ve üç noktayla alıntı", `${GEREGI}\nKarar Özel Dairenin ilamıyla;\n(...Tahliye taahhüdü geçerlidir. Mahkemenin aksine değerlendirmesi doğru değildir. Hükmün bozulması gerekir...)\ngerekçesiyle bozulmuştur.\nTemyiz süresi geçmiştir.\nSONUÇ: Dilekçenin REDDİNE`, DISINDA, T, "Hukuk Genel Kurulu"],
    ["Özel Daire kararı başlığı", "Özel Daire Kararı:\n8. Yargıtay 3. Hukuk Dairesince; “Tahliye taahhüdü geçerlidir” gerekçesiyle bozulmuştur.\nIII. GEREKÇE\n12. Temyiz süresi geçmiştir.\nIV. SONUÇ:\nHükmün BOZULMASINA", DISINDA, T, "Hukuk Genel Kurulu"],
    ["istinafın gerekçesi", `IV. İSTİNAF\nC. Gerekçe ve Sonuç\nTahliye taahhüdü geçerlidir.\nV. TEMYİZ\nC. Gerekçe\n${BASKA}`, DISINDA],
    ["AYM, başvurucunun iddiaları", "V. İNCELEME VE GEREKÇE\nA. Mülkiyet Hakkı\n1. Başvurucunun İddiaları\n25. Kamulaştırma bedeli düşüktür.\n2. Değerlendirme\n26. Başvuru süresinde değildir.\nVI. HÜKÜM\nBaşvurunun KABUL EDİLEMEZ OLDUĞUNA", DISINDA, "kamulaştırma bedeli", "Birinci Bölüm"],
    ["AYM, başvurucunun iddiaları ve Bakanlık görüşü", "GEREKÇE\n1. Başvurucunun İddiaları ve Bakanlık Görüşü\n25. Kamulaştırma bedeli düşüktür.\n2. Değerlendirme\n26. Başvuru süresinde değildir.", DISINDA, "kamulaştırma bedeli", "Birinci Bölüm"],
    ["AYM, itirazın gerekçesi", "II. ESASIN İNCELENMESİ\nA. İtirazın Gerekçesi\n5. Disiplin cezası ölçüsüzdür.\nGEREKÇE\nKural uygulanacak kural değildir.\nIV. HÜKÜM\nİtirazın REDDİNE", DISINDA, "disiplin cezası", "Genel Kurul"],
  ]);
});

/** Cümleyi bitirmeyen noktalar; konu noktadan ÖNCE geçer: cümle orada bölünseydi yüklemi görülmez, gerekçe başlığının altında mahkemenin sözü sayılırdı. */
describe("cümleyi bitirmeyen nokta özneyi ve yüklemi ayırmaz", () => {
  const ARALAR: [string, string][] = [
    ["noktalı tarih", "01.02.2015 tarihinde"], ["tek haneli tarih", "1. 2. 2015 günü"], ["üç nokta", "davalı ...'ın eliyle"], ["üç nokta, ardı büyük harf", "davalı ... Örnek tarafından"], ["söze bitişik üç nokta", "davalı Örn... Kişi tarafından"],
    ["üç nokta imi", "davalı … Örnek tarafından"], ["S.K.", "6098 S.K. Uyarınca"], ["binlik ayırıcı", "10.000 TL için"], ["ondalık ayırıcı", "1.5 Yıl sonra"], ["sıra sayısı", "352. Madde uyarınca"], ["baş harf", "davalı A. K. Tarafından"],
    ["bent harfi", "TBK 352/1-a. Maddesi uyarınca"], ["şirket", "Örnek İnş. San. ve Tic. Ltd. Şti. Tarafından"], ["A.Ş.", "Örnek A.Ş. Genel Müdürünce"], ["md.", "TBK 352. md. Uyarınca"], ["No.", "Örnek Sok. No. 5 Adresinde"],
    ["Dr.", "Dr. Örnek tarafından"], ["vb.", "komşu vb. Kişilerin önünde"], ["T.C.", "T.C. Örnek Bakanlığı önünde"],
  ];
  test.each(ARALAR)("%s", (_ad, ara) => {
    const cumle = `Davacı vekili, tahliye taahhüdünün ${ara} verildiğini ileri sürmüştür. ${BASKA}`;
    for (const m of [eski("", cumle), yeni(cumle)]) expect(yeri(m)).toBe(DISINDA);
  });
});

describe("mahkemenin kendi sözü dışarıda sayılmaz", () => {
  dene([
    ["ceza onama kalıbı", yeni("Yargılama sürecindeki işlemlerin kanuna uygun olarak yapıldığı, aşamalarda ileri sürülen iddia ve savunmaların tartışıldığı, eylemin sanık tarafından gerçekleştirildiğinin sabit olduğu, haksız tahrik indiriminin isabetli olduğu anlaşıldığından ileri sürülen temyiz sebepleri yerinde görülmemiştir."), DEGER, "haksız tahrik indirimi", "1. Ceza Dairesi"],
    ["bozma cümlesi, gerekirken", eski("", "Mahkemece, tahliye taahhüdünün geçerli olduğu kabul edilerek davanın kabulüne karar verilmesi gerekirken yazılı gerekçeyle reddi doğru görülmemiştir."), DEGER],
    ["ise de, sonrası", eski("", "Mahkemece tahliye taahhüdünün geçersiz olduğu gerekçesiyle dava reddedilmiş ise de, tahliye taahhüdü serbest iradeyle verildiğinden geçerlidir."), DEGER],
    ["ise de, öncesi aktarımdır", eski("", `Mahkemece tahliye taahhüdünün geçersiz olduğu gerekçesiyle dava reddedilmiş ise de, karar eksik incelemeye dayanır. ${BASKA}`), DISINDA],
    ["bitişik «-mişse de»", eski("", "Davacı temerrüde dayanmışsa da tahliye taahhüdü serbest iradeyle verildiğinden geçerlidir."), DEGER],
    ["taraflar arasındaki … davalı", eski("", "Taraflar arasındaki tahliye taahhüdü, davalının serbest iradesiyle verildiğinden geçerlidir."), DEGER],
    ["tarafın istemi hakkında yargı", eski("", "Tahliye taahhüdü geçerli olduğundan davacının tahliye talep etmesinde hukuka aykırılık yoktur."), DEGER],
    ["tek cümle onama", eski("", "Davalının tahliye taahhüdünün baskıyla alındığı iddiasıyla ilgili delil sunmamasına göre hükmün onanması gerekir."), DEGER],
    ["tarafın itirazının reddi", eski("", "Davacının tahliye taahhüdüne ilişkin temyiz itirazları yerinde değildir."), DEGER],
    ["başlıksız onama cümlesi", `${GEREGI}\nDosyadaki yazılara göre davacının tahliye taahhüdüne ilişkin temyiz itirazlarının reddiyle hükmün ONANMASINA, 04.03.2015 tarihinde oybirliğiyle karar verildi.`, DEGER],
    ["onama cümlesi, «karar verilmiştir»", eski("", "Yerinde görülmeyen tahliye taahhüdüne ilişkin temyiz itirazlarının reddi ile hükmün onanmasına karar verilmiştir."), DEGER],
    ["alt mahkemenin kararı hakkında varılan yargı", eski("", "Mahkemece tahliye taahhüdünün geçersiz sayılması isabetsizdir."), DEGER],
    ["alt mahkemece verilen karar hakkında varılan yargı", eski("", "Mahkemece verilen kararın tahliye taahhüdü yönünden yerinde olduğu anlaşılmaktadır."), DEGER],
    ["olgudan varılan yargı", eski("", "Tahliye taahhüdünün geçerli olduğu anlaşılmaktadır."), DEGER],
    ["tebliğnameye katılmama", eski("", "Tahliye taahhüdünün geçersiz sayılması karşısında tebliğnamedeki düşünceye iştirak edilmemiştir."), DEGER],
    ["çoğul ad yüklemi", eski("", "Kiracılar tahliye taahhüdünden birlikte sorumludurlar."), DEGER],
    ["kanun metninden sonraki uzun yargı", yeni("Kanun'un 352. maddesindeki “Kiracı yazılı söz vermişse kiraya veren sözleşmeyi bir ay içinde sona erdirebilir” kuralı karşısında somut olaydaki tahliye taahhüdü, serbest iradeyle verildiğinden kiracıyı bağlar."), DEGER],
    ["«dosya görüşüldü» işareti", `${KUNYE}\nSuç tarihine göre dosya görüşüldü:\nTahliye taahhüdü geçerlidir.`, DEGER],
    ["numaralı bozma nedeni", eski("", "1- Sanık hakkında haksız tahrik indiriminin uygulanması gerektiğinin gözetilmemesi,\n2- Eksik inceleme ile karar verilmesi,\nBozmayı gerektirmiş, hükmün BOZULMASINA karar verildi."), DEGER, "haksız tahrik indirimi", "1. Ceza Dairesi"],
    ["ayrı duran bozma nedeni", eski("", "1- Sanık hakkında haksız tahrik indiriminin uygulanmaması;\n2- Eksik inceleme ile karar verilmesi;\nBozmayı gerektirmiştir."), DEGER, "haksız tahrik indirimi", "1. Ceza Dairesi"],
    ["çerçeve cümlesi", eski("", "Davacının tahliye taahhüdüne yönelik temyiz itirazlarına gelince;\nTaahhüt yazılıdır."), DEGER],
    ["kuralı anlatan cümle", eski("", "Tahliye taahhüdü 6098 sayılı Kanunun 352. maddesinde düzenlenmiştir."), DEGER],
    ["gerekçe başlığında öznesiz anlatı", yeni("Tahliye taahhüdü noterde düzenlenmiştir."), DEGER],
    ["uyuşmazlık", eski("", "Uyuşmazlık, tahliye taahhüdünün geçerli olup olmadığı noktasında toplanmaktadır."), DEGER],
    ["hüküm fıkrası", `${GEREGI}\n${BASKA}\nSONUÇ: Tahliye taahhüdü geçersiz olduğundan hükmün BOZULMASINA`, DEGER],
    ["kısa tırnaklı terim alıntı değildir", eski("", "Belgenin “tahliye taahhüdü” başlığını taşıması yeterlidir."), DEGER],
    ["içtihadı birleştirme", "YARGITAY İÇTİHADI BİRLEŞTİRME BÜYÜK GENEL KURULU\nI. GİRİŞ\nDaireler arasında görüş ayrılığı vardır.\nII. GEREKÇE\nTahliye taahhüdü yazılı olmalıdır.\nSONUÇ:\nTahliye taahhüdünün yazılı olması gerektiğine", DEGER, T, "İçtihadı Birleştirme Büyük Genel Kurulu"],
  ]);
});

describe("kimin sözü olduğu okunamayan yer belirsizdir", () => {
  dene([
    ["bölüm işareti yok", `${KUNYE}\nTahliye taahhüdü geçerlidir.`, "belirsiz"],
    ["işaretsiz metinde mahkeme adı", `${KUNYE}\nÖrnek Tahliye Taahhüdü Mahkemesi görevlidir.`, "belirsiz"],
    ["işaretsiz metinde taraf sözü", `${KUNYE}\nDavacı vekili tahliye taahhüdü bulunduğunu ileri sürmüştür.`, "belirsiz"],
    ["yalnız işaretten önceki başlıksız yerde", eski("Tahliye taahhüdüne bakılmıştır.", BASKA), "belirsiz"],
    ["işaretten önce yargı bildiren cümle", eski("Tahliye taahhüdü geçerlidir.", BASKA), "belirsiz"],
    ["davanın türünü yazan uyuşmazlık cümlesi", eski("", `Uyuşmazlık, tahliye taahhüdüne dayalı tahliye istemine ilişkindir. ${BASKA}`), "belirsiz"],
    ["yarısı okunamayan cümlede", eski("", "Kiracı taahhüt vermiştir. Tahliye kararı yerindedir."), "belirsiz"],
    ["başlıksız gövdede öznesiz anlatı", eski("", `Tahliye taahhüdü noterde düzenlenmiş görünümdeydi. ${BASKA}`), "belirsiz"],
    ["alt mahkemenin kararını tartan aktarım", eski("", `Mahkemece tahliye taahhüdünün geçerliliği gözetilmeden davanın reddine karar verilmiştir. ${BASKA}`), "belirsiz"],
    ["alt mahkemenin vardığı sonuç", eski("", `Mahkemece, tahliye taahhüdünün geçersiz olduğu sonucuna varılmıştır. ${BASKA}`), "belirsiz"],
    ["alt mahkemenin anladığı", yeni(`İlk derece mahkemesince tahliye taahhüdünün baskıyla alındığı anlaşılmıştır. ${BASKA}`), "belirsiz"],
    ["başka yerde bulunması yeter", eski("Tahliye taahhüdüne bakılmıştır.", "Tahliye taahhüdü geçerlidir."), DEGER],
  ]);
});

describe("karşı oy mahkemenin değerlendirmesi değildir", () => {
  const govde = `${GEREGI}\nTemyiz süresi geçmiştir.\nSONUÇ: Dilekçenin REDDİNE oybirliğiyle karar verildi.\n`;
  /** Başlık hükümden hemen sonra gelmese de tanınmalıdır: son söz yazılmamış karar. */
  const sozsuz = `${GEREGI}\nTemyiz süresi geçmiştir.\nSONUÇ: Dilekçenin REDDİNE\n`;
  const basliklar = ["KARŞI OY", "KARŞIOY", "KARŞIOY YAZISI", "K A R Ş I O Y", "K A R Ş I  O Y", "MUHALEFET ŞERHİ", "MUHALEFET", "KARŞI DÜŞÜNCE", "(M) KARŞI OY", "(X) KARŞI OY", "KARŞI OY GEREKÇESİ", "- KARŞI OY -", "FARKLI GEREKÇE", "DEĞİŞİK GEREKÇE", "AZINLIK GÖRÜŞÜ", "“KARŞI OY”", '"KARŞI OY"'];
  test.each(basliklar)("%s", (b) => {
    for (const m of [govde, sozsuz]) expect(yeri(`${m}${b}\nTahliye taahhüdü geçerlidir.`)).toBe(DISINDA);
  });
  dene([
    ["karşı oyun kendi gerekçe başlığı", `${sozsuz}KARŞI OY\nI. GEREKÇE\nTahliye taahhüdü geçerlidir.`, DISINDA],
    ["Ceza Genel Kurulu, başlıksız", `CEZA GENEL KURULU KARARI\nDava zamanaşımı gerçekleşmiştir.\nÇoğunluk görüşüne katılmayan Genel Kurul Üyesi; "Haksız tahrik indirimi uygulanmalıdır." düşüncesiyle karşı oy kullanmıştır.\nSONUÇ:\nHükmün BOZULMASINA`, DISINDA, "haksız tahrik indirimi", "Ceza Genel Kurulu"],
    ["Ceza Genel Kurulu, birden çok cümle", `CEZA GENEL KURULU KARARI\nDava zamanaşımı gerçekleşmiştir.\nÇoğunluk görüşüne katılmayan iki Üye ise; eylemin ağır olduğu düşüncesindedir. Haksız tahrik indirimi uygulanmalıdır. Bu düşüncelerle karşı oy kullanmışlardır.\nSONUÇ:\nHükmün BOZULMASINA`, DISINDA, "haksız tahrik indirimi", "Ceza Genel Kurulu"],
    ["hükümden sonra başlıksız", `${govde}Tahliye taahhüdü geçerlidir. Çoğunluğun görüşüne katılmıyorum.`, DISINDA],
    ["hükümden sonra kimin olduğu yazmayan metin", `${govde}Tahliye taahhüdü geçerlidir.`, "belirsiz"],
  ]);
});

describe("konuYeri", () => {
  describe("alinti", () => {
    const alinti = (sonra: string, konu = T): string | null => gecis(eski("Davacı vekili tahliye taahhüdü bulunduğunu ileri sürmüştür.", sonra), konu).alinti;

    test("konunun_gectigi_gerekce_cumlesi_birebir_alinir", () => {
      expect(gecis(eski("", `${BASKA} Kiracının verdiği   tahliye\ntaahhüdü geçerlidir. ${BASKA}`))).toEqual({ yer: DEGER, alinti: "Kiracının verdiği tahliye taahhüdü geçerlidir." });
    });

    const DOLGU = "kira bedelinin ödendiği tarih ve sözleşmenin süresi de gözetilerek ";

    test("uzun_cumle_bastan_kisalir_yuklemi_hep_kalir", () => {
      // Yüklem kesilseydi mahkemenin reddettiği görüş onun sözü gibi dururdu.
      const RED = "tahliye taahhüdünün geçerli olduğu ve kiraya verenin icra takibi yoluyla tahliye isteyebileceği yönündeki mahkeme kabulü yerinde değildir.";
      const a = alinti(`Dosyada ${DOLGU.repeat(6)}${RED}`)!;
      expect(a).toMatch(/^… /u);
      expect(a.endsWith(RED)).toBe(true);
      expect(a.length).toBeLessThanOrEqual(244);
      expect(alinti(`Tahliye taahhüdü ${DOLGU.repeat(8)}geçerli değildir.`)).toBe(`Tahliye taahhüdü ${DOLGU.repeat(8)}geçerli değildir.`); // 240'ı aşar, sonu yine kesilmez
      expect(alinti(`Dosyada ${DOLGU.repeat(12)}geçersiz olan tahliye taahhüdü.`)).toMatch(/^… .* tahliye taahhüdü\.$/u);
    });

    test("konudan_cumlenin_sonuna_kadari_sigmiyorsa_alinti_yoktur", () => {
      // Yer yine okunur; karar alıntısı olmadığı için gösterilmez, sayılır (`ele.ts`).
      expect(gecis(eski("", `Tahliye taahhüdü ${DOLGU.repeat(20)}geçerlidir.`))).toEqual({ yer: DEGER, alinti: null });
    });

    test("cumle_surerken_kesilmez_mahkemenin_olmayan_basi_gosterilir", () => {
      expect(alinti("Tahliye taahhüdü geçersizdir; davacı bunu ileri sürmüştür.")).toMatch(/davacı bunu ileri sürmüştür\.$/u);
      expect(alinti("Davacı taahhüdün baskıyla alındığını ileri sürmüş ise de, tahliye taahhüdü geçerlidir.")).toMatch(/tahliye taahhüdü geçerlidir\.$/u);
      expect(alinti("Tahliye taahhüdünün geçerli olduğu,\nbu nedenle davanın kabulü yerinde değildir.")).toMatch(/yerinde değildir\.$/u); // virgülle biten satır
      expect(alinti("Bu nedenle tahliye taahhüdü geçerlidir,\nKARŞI OY\nTaahhüt baskı altında alınmıştır ve geçersizdir.") ?? "").not.toContain("baskı"); // karşı oy mahkemenin sözü değildir
    });

    test("ayni_cumlede_daginik_gecen_konu_alintilanir_ayri_cumlelerdeki_alintilanmaz", () => {
      expect(gecis(eski("", "Kiracının tahliyesi için verdiği taahhüt geçersizdir."))).toEqual({ yer: "belirsiz", alinti: "Kiracının tahliyesi için verdiği taahhüt geçersizdir." });
      expect(gecis(eski("", "Kiracının tahliyesi gerekir. Taahhüt geçerlidir."))).toEqual({ yer: "belirsiz", alinti: null });
    });

    test("konu_mahkemenin_sozunde_degilse_alinti_yoktur", () => {
      expect(gecis(eski("", `Davacı vekili tahliye taahhüdü bulunduğunu ileri sürmüştür. ${BASKA}`))).toEqual({ yer: DISINDA, alinti: null });
      expect(gecis("Tahliye taahhüdü geçerlidir.")).toEqual({ yer: "belirsiz", alinti: null }); // bölümler okunamadı
      expect(gecis(`${eski("", BASKA)} Tahliye taahhüdü geçerlidir.`)).toEqual({ yer: "belirsiz", alinti: null }); // kimin sözü olduğu okunamadı
    });
  });

  test("mahkeme_adi_silinince_aktarim_belirsiz_sayilmaz", () => {
    // Ad bölümlemeden önce silinseydi cümlenin alt mahkemeyi anlattığı görülmezdi.
    expect(yeri(eski("", `Örnek 3. İdare Mahkemesinin kararında tahliye taahhüdünün geçersiz olduğu belirtilmiştir. ${BASKA}`))).toBe(DISINDA);
  });

  test("bolgelere_dagilmis_sozler_bir_arada_gecmis_sayilmaz", () => {
    expect(yeri(eski("", "Davacı vekili taahhüt bulunduğunu ileri sürmüştür. Tahliye kararı yerindedir."))).toBe(DISINDA);
    // Aradan çıkarılan taraf sözünün iki yanı bitişik sayılmaz.
    const taraf = `Davacı vekili, kira bedelinin ödenmediğini, ${"kiracının borcunu ödemediğini ve sözleşmeye uymadığını, ".repeat(6)}ileri sürmüştür.`;
    expect(yeri(eski("", `Taahhüt senedi noterde düzenlenmelidir.\nDavacı vekili tahliye taahhüdü bulunduğunu ileri sürmüştür.\n${taraf}\nCezaevinden tahliye tarihi araştırılmalıdır.`))).toBe(DISINDA);
  });

  test("konunun_kendisi_kanun_ya_da_mahkeme_adi_tasiyorsa_o_adlar_silinmez", () => {
    // Silinseydi konu mahkemenin sözünde hiç bulunmaz, kararların hepsi elenirdi.
    for (const [konu, c] of [
      ['"3194 sayılı İmar Kanunu"', "Yapı 3194 sayılı İmar Kanunu uyarınca ruhsata bağlıdır."], ['"6183 sayılı Kanun" ödeme emri', "6183 sayılı Kanun uyarınca düzenlenen ödeme emri geçerlidir."],
      ["planlı alanlar yönetmeliği", "Planlı Alanlar Yönetmeliği uygulanır."], ["tüketici mahkemesi görevi", "Tüketici Mahkemesi görevi kamu düzenindendir."],
    ] as const)
      expect(yeri(eski("", `${c} ${BASKA}`), konu), konu).toBe(DEGER);
    expect(yeri(eski("", `Yargıtay Hukuk Genel Kurulunun kanuna uygun kararı da bu yöndedir. ${BASKA}`), "genel kurul kararı kanuna aykırılık")).toBe(DISINDA); // öbür adlar yine silinir
  });

  test("mahkeme_ve_kanun_adi_icindeki_gecis_sayilmaz", () => {
    const kurul = (c: string, daire: string | null = "11. Hukuk Dairesi"): string => yeri(eski("", `${c} ${BASKA}`), "genel kurul kararı", daire);
    expect(kurul("Şirketin genel kurul kararı iptal edilebilir.")).toBe(DEGER);
    for (const c of [
      "Yargıtay Hukuk Genel Kurulunun kararı da bu yöndedir.", "HUKUK GENEL KURULU KARARI da bu yöndedir.", "Yargıtay İçtihadı Birleştirme Büyük Genel Kurulunun kararı bağlayıcıdır.",
      "Danıştay İdari Dava Daireleri Genel Kurulu kararı da bu yöndedir.",
    ])
      expect(kurul(c), c).toBe(DISINDA);
    // Kurul kararında yalın «Genel Kurul» kararı veren kuruldur; şirketinki değildir.
    for (const d of ["Hukuk Genel Kurulu", "CEZA GENEL KURULU"]) expect(kurul("Genel Kurulun kararı oybirliğiyledir.", d)).toBe(DISINDA);
    expect(kurul("Genel Kurulun kararı oybirliğiyledir.")).toBe(DEGER);
    expect(kurul("Alınan kooperatif Genel Kurulu kararı geçersizdir.", "Hukuk Genel Kurulu")).toBe(DEGER);

    const kanun = (c: string): string => yeri(eski("", `${c} ${BASKA}`), "kişisel verilerin korunması", null);
    expect(kanun("6698 sayılı Kişisel Verilerin Korunması Kanunu yürürlüktedir.")).toBe(DISINDA);
    expect(kanun("Kişisel verilerin korunması anayasal haktır.")).toBe(DEGER);
    expect(yeri(eski("", `Örnek Tahliye Taahhüdü Mahkemesi görevlidir. ${BASKA}`))).toBe(DISINDA);
  });
});

describe("konu mahkemenin tek cümlesinde yan yana geçmiyorsa belirsizdir", () => {
  const govde = (c: string): string => eski("", c);
  /** Dört sözcüklü konu: ikişer ikişer yan yana, aynı cümlede. */
  const UZUN = "kıdem tazminatı zamanaşımı süresi";
  dene([
    ["yan yana", govde("Tahliye taahhüdü geçerlidir."), DEGER],
    ["hükümde yan yana", yeni(BASKA).replace("Hükmün ONANMASINA", "Tahliye taahhüdü nedeniyle davanın KABULÜNE"), DEGER],
    ["ayrı cümlelerde", govde("Kiracının tahliyesi gerekir. Verdiği taahhüt geçerlidir."), "belirsiz"],
    ["ayrı paragraflarda", govde("Kiracının tahliyesi gerekir.\nVerdiği taahhüt geçerlidir."), "belirsiz"],
    ["cümle sınırının iki yanında", govde("Doğru olan tahliyedir. Taahhüt geçerlidir."), "belirsiz"],
    ["noktasız biten satırın iki yanında", yeni("Çözülecek sorun tahliye:\nTaahhüt geçerlidir."), "belirsiz"],
    ["okunamayan yan cümlenin iki yanında", govde("Doğru olan tahliyedir; dosya getirtilmiş, taahhüt geçerlidir."), "belirsiz"],
    ["aynı cümlede ayrık", govde("Kiracının tahliyesi için verdiği yazılı taahhüt geçerlidir."), "belirsiz"],
    ["ters sırada", govde("Verilen taahhüt tahliye sebebi olarak yeterlidir."), "belirsiz"],
    ["arasında mahkeme adı", govde("Cezaevinden tahliye Örnek Mahkemesinin taahhüdü beklenmeden istenmelidir."), "belirsiz"],
    ["arasında uzun alıntı", govde(`Tahliye “${"kiracının sözü yazılı olmalıdır ".repeat(3)}” taahhüt edilmiş olsa da geçersizdir.`), DISINDA],
    ["bir cümlede ayrık, öbüründe yan yana", govde("Tahliye için taahhüt gerekir. Tahliye taahhüdü geçerlidir."), DEGER],
    // İş bölümü kararı davanın türünü söyler, konuyu değerlendirmez.
    ["iş bölümü cümlesinde, bulunmaktadır", govde("Dava, tahliye taahhüdüne dayalı tahliye istemine ilişkin olduğundan inceleme görevi Yargıtay 6. Hukuk Dairesine ait bulunmaktadır."), "belirsiz"],
    ["iş bölümü cümlesinde, aittir", yeni("Dava, tahliye taahhüdüne dayalı isteme yönelik olduğundan inceleme görevi 6. Hukuk Dairesine aittir."), "belirsiz"],
    ["aitlik dava türü cümlesi değildir", govde("Tahliye taahhüdünün geçersiz olduğunu ispat yükü kiracıya aittir."), DEGER],
    ["durak sözcük araya girer", govde("Tapunun iptali ile tescili gerekir."), DEGER, "tapu iptali ve tescil"],
    ["üçüncü sözcük ayrık", govde("Tapu iptali için tarafların başvurusu ve tescil kaydı gerekir."), "belirsiz", "tapu iptali ve tescil"],
    ["ikişer ikişer, aynı cümlede", govde("Kıdem tazminatı bakımından zamanaşımı süresi dolmamıştır."), DEGER, UZUN],
    ["ikişer ikişer, ayrı cümlelerde", govde("Kıdem tazminatı yanlış hesaplanmıştır. Zamanaşımı süresi dolmamıştır."), "belirsiz", UZUN],
    ["yarısı tarafın sözünde", govde("Davacı vekili kıdem tazminatı istemiş, zamanaşımı süresi dolmamıştır."), DISINDA, UZUN],
  ]);

  const ARALAR = ["4857 s. Kanun'un 32. md. Uyarınca", "9. HD. 2019/123 E. 2020/45 K. Sayılı ilamı ve", "01.02.2019 Tarihi vb. Olgular karşısında", "4857 S.K. m. 32 f. 1 ve bkz. Örnek s. 45", "Örnek Ltd. Şti. Yönünden"];
  test.each(ARALAR)("kisaltma ve tarih cumleyi kesmez: %s", (ara) => {
    expect(yeri(govde(`Kıdem tazminatı bakımından ${ara} zamanaşımı süresi dolmamıştır.`), UZUN)).toBe(DEGER);
  });
});

describe("süre", () => {
  const N = 400_000;
  const doldur = (soz: string, n = N): string => soz.repeat(Math.ceil(n / soz.length)).slice(0, n);
  /** Konu yalnız bir mahkemenin adında geçer: bölümleme de iki bakış da ad silme de baştan sona koşar. */
  const ADDA = "Örnek Tahliye Taahhüdü Mahkemesi görevlidir.\n";
  const olc = (kotu: string, basi = `Gereği düşünüldü:\n${ADDA}`): number => {
    const suz = konuSuzgeci(T);
    const yan = konuYanYana(T);
    const bas = performance.now();
    konuYeri(`${basi}${kotu}`, "Hukuk Genel Kurulu", suz, yan, T);
    return performance.now() - bas;
  };
  const KOTU: [string, (n: number) => string][] = [
    ["noktasız taraf sözü", (n) => doldur("davacı ", n)],
    ["noktasız alt mahkeme", (n) => doldur("yerel mahkeme ", n)],
    ["noktasız uyuşmazlık", (n) => doldur("uyuşmazlık ", n)],
    ["noktasız dava", (n) => doldur("taraflar arasındaki ", n)],
    ["tek uzun sözcük", (n) => doldur("A", n)],
    ["büyük harfli sözler", (n) => doldur("KANUNA GÖRE VERİLEN KARAR ", n)],
    ["adın bitmeyen başı", (n) => doldur("Türk ve İle ", n)],
    ["tek boşluk dizisi", (n) => `Gereği düşünüldü.${doldur(" ", n)}x`],
    ["boş satırlar", (n) => doldur("\n", n)],
    ["başlık satırları", (n) => doldur("I. II. III. a) b) DAVA\n", n)],
    ["olağan cümleler", (n) => doldur("Davacı vekili sözleşmenin geçersiz olduğunu ileri sürmüştür. Mahkemece dava reddedilmiştir. Taahhüt geçerlidir.\n", n)],
    ["yan cümleler", (n) => doldur("talep etmiş, reddedilmiş ise de, ", n)],
    ["üç noktalar", (n) => doldur("davalı ... ", n)],
    ["kısaltmalar", (n) => doldur("Ltd. Şti. ", n)],
    ["açık kalan tırnaklar", (n) => doldur('"Kira ', n)],
    ["kısa alıntılar", (n) => doldur("“kira bedeli” ", n)],
    ["uzun alıntılar", (n) => doldur(`Kanunda “${"kiracı söz verebilir ".repeat(4)}” denilir. `, n)],
    ["açık kalan ayraçlar", (n) => doldur("(...(((", n)],
    ["işaretler", (n) => doldur("dosya incelendi ", n)],
    ["kırık satırlar", (n) => doldur("kira sözleşmesi ve\n", n)],
    ["dağınık konu", (n) => doldur("Kiracının tahliyesi için verdiği taahhüt geçerlidir. ", n)],
    ["noktasız dağınık konu", (n) => doldur("tahliye ve ve ve için ", n)],
  ];

  test("kirk_uzun_kararin_ek_islemcisi", () => {
    // 25 bin karakterlik 40 karar: yerel kararların en uzun yüzde biri. Gerekteki sınır 300 ms'dir; `MAKINE_PAYI` yüklü makine içindir, süre bu makinede sınırın altındadır.
    // GitHub koşucusunun hızı bilinmiyor ve değişkendir: orada pay geniştir, asıl sınırı yerel koşu ölçer. Karesel büyümeyi aşağıdaki sınama ayrıca yakalar.
    const MAKINE_PAYI = process.env.CI ? 6 : 1.5;
    const karar = `${doldur("Davacı vekili taahhüdün geçersiz olduğunu ileri sürmüştür. Mahkemece dava reddedilmiştir. ", 8_000)}\nDosya incelendi, gereği düşünüldü:\n${ADDA}${doldur("Kiracının verdiği yazılı söz serbest iradeyle verilmiştir. Yargıtay Hukuk Genel Kurulu da bu yöndedir. ", 17_000)}`;
    // Kırk karar aynı metindir: tek kararın en kısa süresi ölçülür. Toplamda, makine doluyken araya giren her iş sayılırdı.
    const sureler = Array.from({ length: 160 }, () => olc(karar, KUNYE));
    expect(40 * Math.min(...sureler.slice(40))).toBeLessThanOrEqual(300 * MAKINE_PAYI); // ilk kırkı ısınma
  });

  test.each(KOTU)("dogrusaldir: %s", (_ad, metin) => {
    expect(olc(metin(N / 16))).toBeLessThan(500); // ısınma; karesel kalıp bütün boyda dakikalarca sürerdi, burada düşer
    const ceyrek = Math.min(olc(metin(N / 4)), olc(metin(N / 4)));
    const tam = Math.min(olc(metin(N)), olc(metin(N)));
    expect(tam).toBeLessThan(1_500);
    if (tam > 100) expect(tam / ceyrek).toBeLessThan(10); // doğrusalda 4, karesinde 16
  });
});
