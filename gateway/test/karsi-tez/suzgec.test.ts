// Okunan metnin süzgeçleri (tur 8, Görev 8): src/karsi-tez/suzgec.ts. Metinler sentetiktir.

import { describe, expect, test } from "vitest";

import { kisaKonu, KONU_PENCERESI, konuBicimi, konuSuzgeci, konuYanYana, maddeSuzgeci } from "../../src/karsi-tez/suzgec";

describe("maddeSuzgeci", () => {
  const TBK53 = maddeSuzgeci([{ kanun_no: "6098", madde: "53" }]);
  const gecer = (metin: string, tarih: string | null = "2020-05-05", suz = TBK53): boolean => suz(metin, tarih);

  test("kanun_ve_maddeyi_birlikte_anan_gecer", () => {
    for (const metin of [
      "Türk Borçlar Kanunu'nun 53. maddesi uyarınca tazminata hükmedilmiştir.",
      "TBK m. 53 gereği destekten yoksun kalma tazminatı istenebilir.",
      "6098 sayılı Türk Borçlar Kanununun 49, 53 ve 56. maddeleri uygulanmıştır.",
    ])
      expect(gecer(metin), metin).toBe(true);
  });

  test("baska_kanunun_ayni_maddesi_gecmez", () => {
    for (const metin of [
      "5237 sayılı TCK'nın 53. maddesindeki hak yoksunluklarına karar verilmiştir.",
      "Türk Borçlar Kanunu uyarınca açılan davada 6100 sayılı HMK'nın 53. maddesi uygulanmıştır.", // kanunun adı var, madde başkasının
      "TBK m. 49 uyarınca sorumluluk vardır; TCK m. 53 uygulanmaz.",
      "818 sayılı Borçlar Kanunu'nun 53. maddesi uyarınca ceza hükmü hâkimi bağlamaz.",
      "TBK m. 153 uyarınca durma sebepleri incelenmiştir.",
      "Türk Borçlar Kanunu uyarınca 53 gün gecikme vardır.",
      "",
    ])
      expect(gecer(metin), metin).toBe(false);
  });

  test("ayni_kanun_sozu_son_anilan_kanundur", () => {
    for (const metin of [
      "Türk Borçlar Kanunu'nun 49. maddesi ile aynı Kanunun 53. maddesi uyarınca tazminat istenmiştir.",
      "6098 sayılı Kanun'un 49. maddesi uyarınca sorumluluk doğmuştur. Zarar, aynı Yasa'nın 53. maddesine göre hesaplanır.",
      "TBK'nın 49. maddesi, aynı Kanun'un 51. maddesi ve aynı Kanun'un 53. maddesi birlikte uygulanır.", // zincir
      "5237 sayılı TCK'nın 62. maddesi uygulanmıştır. TBK'nın 49. maddesi ile aynı Kanun'un 53. maddesi ayrıdır.", // öbür kanun önceki cümlede
    ])
      expect(gecer(metin), metin).toBe(true);
    for (const metin of [
      "TBK'nın 49. maddesi uygulanır. 5237 sayılı TCK'nın 62. maddesi ile aynı Kanun'un 53. maddesi ayrıdır.", // son anılan TCK'dır
      "TBK'nın 49. maddesi uygulanır. Eski Örnek Kanunu'nun 5. maddesi ile aynı Kanun'un 53. maddesi ayrıdır.", // son anılanın numarası bilinmiyor
      "Aynı Kanun'un 53. maddesi uyarınca tazminat istenmiştir.", // önünde kanun yok
      "TBK'nın 49. maddesi uygulanır. Anılan Kanun'un 53. maddesi de tartışılmıştır.", // «anılan» son anılan olmayabilir
      "5237 sayılı TCK'nın 157. maddesi ve TBK'nın 49. maddesi uyarınca, aynı Kanun'un 53. maddesi de gözetilmiştir.", // aynı cümlede iki kanun
    ])
      expect(gecer(metin), metin).toBe(false);
  });

  test("araligin_icindeki_madde_taninir", () => {
    for (const metin of ["TBK'nın 49-56. maddeleri uyarınca", "Türk Borçlar Kanunu'nun 49 ila 56. maddeleri uyarınca", "TBK'nın 49. maddesi ile aynı Kanun'un 51-55. maddeleri uyarınca"]) expect(gecer(metin), metin).toBe(true);
    for (const metin of [
      "TBK'nın 54-56. maddeleri uyarınca", // dışında
      "TBK'nın 49-76. maddeleri uyarınca", // bölümün tamamı: maddeyi andığı söylenemez
      "TBK'nın 49. maddesi uyarınca; 5237 sayılı TCK'nın 50-55. maddeleri uygulanmaz.", // başka kanunun aralığı
      "TBK'nın 49-51-55. maddeleri uyarınca", // liste: her madde ayrı yazılmış
      "TBK'nın 49-56/1. maddesi uyarınca", // 49 ile 56/1 de olabilir
      "TBK'nın 49 ile 56. maddeleri arasında", // uçların anılıp anılmadığı belli değil
      "TBK'nın geçici 49-56. maddeleri uyarınca",
      "TBK'nın 49. maddesi uyarınca; dosyanın 50-56. sayfaları incelenmiştir.",
    ])
      expect(gecer(metin), metin).toBe(false);
    // önekli madde düz aralıkta sayılmaz
    expect(maddeSuzgeci([{ kanun_no: "6098", madde: "geçici 53" }])("TBK'nın 49-56. maddeleri uyarınca", "2020-05-05")).toBe(false);
  });

  test("maddelerden_biri_yeter_ve_yazim_farki_onemsizdir", () => {
    const suz = maddeSuzgeci([{ kanun_no: "06098", madde: "352" }, { kanun_no: "4857", madde: "geç. 6" }, { kanun_no: "5237", madde: "53/a" }]);
    expect(suz("TBK'nın 352. maddesi uygulanır.", "2020-05-05")).toBe(true);
    expect(suz("4857 sayılı İş Kanunu'nun geçici 6. maddesi uyarınca", "2020-05-05")).toBe(true);
    expect(suz("4857 sayılı İş Kanunu'nun 6. maddesi uyarınca", "2020-05-05")).toBe(false);
    expect(suz("4857 sayılı İş Kanunu'nun 18. maddesi uyarınca", "2020-05-05")).toBe(false);
  });

  test("kanundan_eski_karar_gecmez", () => {
    // Eski kanun döneminde «TCK 53» 765 sayılı Kanunundur; ayıklayıcı adı 5237'ye bağlar.
    const tck = maddeSuzgeci([{ kanun_no: "5237", madde: "53" }]);
    expect(tck("TCK'nın 53. maddesi uygulanmıştır.", "2003-04-01")).toBe(false);
    expect(tck("TCK'nın 53. maddesi uygulanmıştır.", "2005-05-31")).toBe(false); // kabul edilmiş, yürürlükte değil
    expect(tck("TCK'nın 53. maddesi uygulanmıştır.", "2005-06-01")).toBe(true);
    expect(tck("TCK'nın 53. maddesi uygulanmıştır.", null)).toBe(true); // tarih bilinmiyor: karar atılmaz
  });
});

// Üçüncü canlı sınavda (26 Aralık 2026) boş kalan konular: kararlar okunmuş ama hiçbirinde konunun bütün sözcükleri gerekçenin tek cümlesinde görülmemişti.
test("kisaKonu: uzun konunun ayırt eden ilk iki sözcüğü", () => {
  expect(
    ["psikolojik taciz nedeniyle tazminat", "nişanın bozulması nedeniyle tazminat", "meslek hastalığı tazminatı", "kasko sigortası hasar bedeli", "özel usulsüzlük cezası", "boşanma nedeniyle tazminat", "Tapu iptali ve tescil"].map((k) => kisaKonu(k)?.konu),
  ).toEqual(["psikolojik taciz", "nişanın bozulması", "meslek hastalığı", "kasko sigortası", "özel usulsüzlük", "boşanma tazminat", "Tapu iptali"]);
  // Atılan sözcükler konunun hukuki sorununu taşıyabilir: yazılır. Bağlayanlar sayılmaz.
  expect(kisaKonu("haksız fiil zamanaşımı")).toEqual({ konu: "haksız fiil", atilan: ["zamanaşımı"] });
  expect(kisaKonu("yönetim kurulu üyesinin sorumluluğu")).toEqual({ konu: "yönetim kurulu", atilan: ["üyesinin", "sorumluluğu"] });
  expect(kisaKonu("boşanma nedeniyle tazminat")!.atilan).toEqual([]);
  // Dışlanan söz öneride kalır.
  expect(kisaKonu("özel usulsüzlük cezası -gümrük")).toEqual({ konu: "özel usulsüzlük -gümrük", atilan: ["cezası"] });
  expect(kisaKonu('özel usulsüzlük cezası -"gümrük vergisi"')!.konu).toBe('özel usulsüzlük -"gümrük vergisi"');
  // Söz öbeği yarıda kalıyorsa öneri verilmez (inceleme, 27 Aralık 2026).
  for (const konu of ["anonim şirket genel kurul kararının iptali", "iş sözleşmesinin haksız feshi", "işçinin haklı nedenle feshi", "boşanmada ziynet alacağı ispat", "imar para cezası iptali", "kiracının tahliyesinin istenmesi koşulu"]) expect(kisaKonu(konu), konu).toBeNull();
  // zaten kısa, tırnaklı, dışlamalı ya da maddeyle yazılmış konu kısaltılmaz: neyin atılacağını yazan bilir
  expect(["tahliye taahhüdü", "ecrimisil", '"kıdem tazminatı" fazla mesai', "kıdem tazminatı -istifa", "TBK 347 kira tespiti", "352. madde tahliye taahhüdü"].map(kisaKonu)).toEqual([null, null, null, null, null, null]);
});

describe("konuYanYana", () => {
  test.each<[string, string, boolean]>([
    ["kıdem tazminatı", "davacının kıdem tazminatına hak kazandığı", true],
    ["kıdem tazminatı", "kıdem ve tazminat", true],
    ["kıdem tazminatı", "kıdem süresine göre tazminat", false],
    ["kıdem tazminatı", "tazminat kıdem", false],
    ["kıdem tazminatı", "kıdem", false],
    ["kira bedelinin tespiti", "kira bedelinin tespiti istenmiştir", true],
    ["kira bedelinin tespiti", "kira bedelinin ve bedelin tespiti", true],
    ["kira bedelinin tespiti", "kira bedelinin sözleşmede tespiti", false],
    ["kira bedelinin tespiti", "kiranın bedelinin eksik ödendiğinin tespiti", false],
    ["boşanma kusur nafaka süre", "boşanmada kusur ile nafakanın süresi", true],
    ["boşanma kusur nafaka süre", "boşanmada kusur değil, taraflarca kararlaştırılan nafakanın süresi", true],
    ["boşanma kusur nafaka süre", "boşanmada tarafların kusuru ile nafakanın süresi", false],
    // Metnin yazımı numarayı sona, «madde»yi öne alır; öne alınan söz komşuluğu bozmaz.
    ["TBK 347", "TBK'nın 347. maddesi", true],
    ["TBK 347", "TBK'nın 3. maddesi ve HMK 347. maddesi", false],
    ['"kıdem tazminatı" zamanaşımı', "kıdem tazminatında zamanaşımı", true],
    ['"kıdem tazminatı" zamanaşımı', "kıdem tazminatı ile ihbar tazminatının zamanaşımı", false],
    ['"kıdem tazminatı" "fazla mesai"', "kıdem tazminatı bakımından fazla mesai süresi", true],
    ["kıdem tazminatı -ihbar", "kıdem tazminatı", true],
    ["ecrimisil", "ecrimisilin hesabı", true],
    ["ecrimisil", "haksız işgal", false],
  ])("%s | %s", (konu, cumle, beklenen) => {
    expect(konuYanYana(konu)(cumle)).toBe(beklenen);
  });
});

describe("konuSuzgeci", () => {
  test("butun_sozcukler_cekimleriyle_aranir", () => {
    const suz = konuSuzgeci("tahliye taahhüdü");
    expect(suz("Kiracının tahliye taahhüdünün geçersizliği ileri sürülmüştür.")).toBe(true);
    expect(suz("TAHLİYE TAAHHÜDÜ geçerlidir.")).toBe(true);
    expect(suz("Taahhütname uyarınca kiralananın tahliyesine karar verilmiştir; taahhüt geçerlidir.")).toBe(true); // yan yana olmaları gerekmez
    expect(suz("Sanığın tahliyesine karar verilmiştir.")).toBe(false);
    expect(suz("Taahhüt işlerinde ecrimisil istenemez.")).toBe(false);
    expect(suz("")).toBe(false);
  });

  /** Konuyla ilgisiz `n` sözcük. */
  const dolgu = (n: number): string => Array.from({ length: n }, (_, i) => ["bilirkişi", "raporu", "dosyaya", "sunulmuştur"][i % 4]).join(" ");

  test("sozcukler_metnin_bir_yerinde_bir_arada_gecmelidir", () => {
    const suz = konuSuzgeci("imar para cezası");
    const aralikli = (ara: number): string => `İmar mevzuatına aykırılık ${dolgu(ara)} para cezası verilmiştir.`;
    const ARADAKI = 2; // «mevzuatına aykırılık»
    expect(suz(aralikli(KONU_PENCERESI - ARADAKI - 3))).toBe(true); // imar … cezası: tam pencere
    expect(suz(aralikli(KONU_PENCERESI - ARADAKI - 2))).toBe(false);
    // Bütün sözcükler var ama ayrı yerlerde: karar konuyla ilgili olmayabilir.
    expect(suz(`İmar planı incelendi. ${dolgu(300)} Para alacağı istendi. ${dolgu(300)} Hapis cezası verildi.`)).toBe(false);
    // Uzun cümleye sığan karar elenmez; ikişer ikişer yakın olmaları yetmez.
    expect(suz(`İmar ${dolgu(40)} para cezası`)).toBe(true);
    expect(suz(`İmar ${dolgu(40)} para ${dolgu(40)} cezası`)).toBe(false);
    // Tek yer yeter; sözcüklerin sırası ve öbür geçişleri önemsizdir.
    expect(suz(`İmar planı. ${dolgu(300)} Cezası, para olarak imar mevzuatından doğar. ${dolgu(300)} Para istendi.`)).toBe(true);
    expect(suz(`İmar planı ile imar durumu. Para istendi. ${dolgu(300)} para, imar, imar, cezası`)).toBe(true);
  });

  test("uzun_metin_bir_kez_taranir", () => {
    // Bir milyon karakterde iki sözcük on binlerce kez geçer, üçüncüsü hiç yoktur: geçişleri birbiriyle karşılaştıran yol dakikalar sürerdi.
    const metin = "imar para kararı ".repeat(60_000);
    const bas = performance.now();
    expect(konuSuzgeci("imar para cezası")(metin)).toBe(false);
    expect(konuSuzgeci("imar para -tazminat")(metin)).toBe(true);
    expect(performance.now() - bas).toBeLessThan(3_000);
  });

  test("tek_sozcuk_ya_da_tek_soz_metnin_her_yerinde_aranir", () => {
    const metin = (soz: string): string => `${dolgu(500)} ${soz} ${dolgu(500)}`;
    expect(konuSuzgeci("ecrimisil")(metin("ecrimisilin"))).toBe(true);
    expect(konuSuzgeci('"işe iade"')(metin("işe iadesine"))).toBe(true);
    expect(konuSuzgeci('"işe iade"')(metin("işe alınmış, iade"))).toBe(false);
  });

  test("tirnakli_sozler_de_ayni_pencereye_girer", () => {
    for (const konu of ['"işe iade" "boşta geçen süre"', '"işe iade" boşta']) {
      const suz = konuSuzgeci(konu);
      expect(suz("İşe iade kararı uyarınca boşta geçen süre ücreti istenmiştir."), konu).toBe(true);
      expect(suz(`İşe iade istenmiştir. ${dolgu(300)} Boşta geçen süre ücreti ödenmiştir.`), konu).toBe(false);
    }
    // Yakındaki sözcükler söz olarak yan yana değildir; söz başka yerdedir.
    expect(konuSuzgeci('"işe iade" boşta')(`İşe alınmış, bedel iade edilmiş, boşta kalmıştır. ${dolgu(300)} İşe iade istenmiştir.`)).toBe(false);
  });

  test("dislanan_soz_pencereye_degil_butun_metne_bakar", () => {
    const suz = konuSuzgeci("kira tespiti -tahliye");
    expect(suz(`Kira bedelinin tespiti istenmiştir. ${dolgu(300)}`)).toBe(true);
    for (const m of [`Kira bedelinin tespiti istenmiştir. ${dolgu(300)} Tahliye istenmiştir.`, `Tahliye istenmiştir. ${dolgu(300)} Kira bedelinin tespiti istenmiştir.`]) expect(suz(m)).toBe(false);
  });

  test("tirnakli_soz_yan_yana_aranir", () => {
    const suz = konuSuzgeci('"işe iade"');
    expect(suz("Davacının işe iadesine karar verilmiştir.")).toBe(true);
    expect(suz("Davacı işe alınmış, bedel iade edilmiştir.")).toBe(false);
  });

  test("dislanan_sozcugu_tasiyan_karar_gecmez", () => {
    const suz = konuSuzgeci("taahhüt -tahliye");
    expect(suz("Taahhüt işlerinde bedel istenebilir.")).toBe(true); // dışlanan sözcüğün metinde olması gerekmez
    expect(suz("Taahhüt uyarınca kiralananın tahliyesine karar verilmiştir.")).toBe(false); // çekimi de aynı kuralla tanınır
    // Tırnaklı dışlama yan yana geçen sözdür.
    const soz = konuSuzgeci('işçi -"işe iade"');
    expect(soz("İşçinin işe iadesine karar verilmiştir.")).toBe(false);
    expect(soz("İşçi işe alınmış, bedel iade edilmiştir.")).toBe(true);
  });

  test("sozcugun_kokleyicinin_ayirdigi_cekimleri_de_bulunur", () => {
    expect(konuSuzgeci("kayıp")("Kaybın tazmini istenmiştir.")).toBe(true); // ünlü düşer: yalnız ilk iki harf aynıdır
    expect(konuSuzgeci("kira")("Kirası ödenmemiştir.")).toBe(true); // kökü «kiras» çıkar: arşivin çekim listesinden bulunur
  });

  test("durak_sozcuk_aranmaz", () => {
    expect(konuSuzgeci("nafaka ve velayet")("Nafakanın artırılması ile velayetin değiştirilmesi istenmiştir.")).toBe(true);
  });

  test("numara_madde_ve_kanun_belirtecinde_de_bulunur", () => {
    const suz = konuSuzgeci("TBK 347");
    expect(suz("TBK'nın 347. maddesi uyarınca")).toBe(true);
    expect(suz("TBK m. 347/1 uyarınca")).toBe(true);
    expect(suz("TBK'nın 1347. sırası")).toBe(false);
    expect(konuSuzgeci("6098 kira")("6098 sayılı Kanun uyarınca kira bedeli")).toBe(true);
  });

  describe("konunun_terimleri_metinle_ayni_yazima_iner", () => {
    test.each<[konu: string, metin: string]>([
      // «N sayılı Kanun»: metin `kanun 6183` olur, «sayılı» kalmaz
      ["6183 sayılı Kanun ödeme emri", "6183 sayılı Kanun uyarınca düzenlenen ödeme emrinin iptali istenmiştir."],
      ['"6183 sayılı Kanun" ödeme emri', "6183 sayılı Kanun uyarınca düzenlenen ödeme emrinin iptali istenmiştir."],
      ["3194 sayılı İmar Kanunu", "Uyuşmazlık 3194 sayılı İmar Kanunu uyarınca çıkmıştır."],
      ['"3194 sayılı İmar Kanunu"', "Uyuşmazlık 3194 sayılı İmar Kanunu uyarınca çıkmıştır."],
      ['"3194 SAYILI IMAR KANUNU"', "Uyuşmazlık 3194 sayılı İmar Kanunu uyarınca çıkmıştır."], // `İ`siz büyük yazım okunur
      ["2942 sayılı Kanun kamulaştırma", "2942 sayılı Kanun uyarınca kamulaştırma bedelinin tespiti istenmiştir."],
      ["6100 sayılı HMK 353", "6100 sayılı HMK'nın 353/1-b maddesi uyarınca"],
      ["5237 sayılı TCK 53", "5237 sayılı TCK'nın 53. maddesinin uygulanması"],
      ['"6098 S. K." kira', "6098 sayılı Kanun uyarınca kira bedeli"],
      ['"(6098 sayılı) Kanun"', "(6098 sayılı) Kanun uyarınca"],
      // madde: bütün yazımlar `madde 353` olur
      ['tahliye "352. madde"', "Kiralananın 352. madde uyarınca tahliyesi istenmiştir."],
      ['"53. madde" hak yoksunluğu', "Sanık hakkında 53. maddesindeki hak yoksunluğuna hükmedilmiştir."],
      ["49 uncu madde kusur", "Kusur, 49 uncu maddesi uyarınca aranır."],
      ['"49 uncu madde"', "49'uncu maddesi uyarınca"],
      ['"5 inci maddesi"', "5. maddesi uyarınca"],
      ["53. madde 5237 sayılı Kanun", "5237 sayılı Kanun'un 53. maddesi uyarınca"], // «madde 5237» gönderim değildir
      ["42 inci madde 24. madde", "42. maddesi ile 24. maddesi uyarınca"],
      ["256'ncı maddesi 41 inci madde", "256. maddesi ile 41. maddesi uyarınca"],
      ['"m. 353" istinaf', "İstinaf başvurusu m. 353 uyarınca reddedilmiştir."],
      ['"m.353" istinaf', "İstinaf başvurusu 353. maddesi uyarınca reddedilmiştir."],
      ['"md. 353" istinaf', "İstinaf başvurusu md.353 uyarınca reddedilmiştir."],
      ['"HMK m. 353"', "HMK'nın 353. maddesi uyarınca"],
      ['"TBK\'nın 352. maddesi"', "TBK'nın 352. maddesi uyarınca"],
      ['"m.353/1-b"', "HMK m.353/1-b uyarınca"],
      ['"53/1. madde"', "TCK'nın 53/1. maddesi uyarınca"],
      ['"geçici 6. madde" kamulaştırma', "Kamulaştırma bedeli geçici 6. maddesi uyarınca belirlenir."],
      // ardından sayı gelince `normalMetin` «53. maddesinin»i çevirmez, «53/1. maddesi»nin 1'ini madde sanır
      ['"53. maddesi" hak yoksunluğu', "Hak yoksunluğuna TCK'nın 53. maddesinin 3. fıkrası uyarınca hükmedilmiştir."],
      ['"TCK 53/1"', "TCK 53/1. maddesi uyarınca"],
      ['"353/1-b" istinaf', "İstinaf başvurusu HMK'nın 353/1. maddesinin b bendi uyarınca reddedilmiştir."],
      ['"TCK 53"', "TCK'nın 53. maddesi uyarınca"],
      ['"HUMK 440"', "H.U.M.K.'un 440. maddesi uyarınca"],
      // tek sözcük sayılan yazımlar
      ["re'sen araştırma", "Mahkemece re'sen araştırma yapılmalıdır."],
      ["resen araştırma", "Mahkemece re’sen araştırma yapılmalıdır."],
    ])("%s ~ %s", (konu, metin) => {
      expect(konuSuzgeci(konu)(`${dolgu(80)} ${metin} ${dolgu(80)}`)).toBe(true);
    });

    // Bunlar terimler çevrilmeden önce de tutuluyordu: tutulmaya devam eder.
    test.each<[konu: string, metin: string]>([
      ["6098 S.K. kira", "6098 S.K. uyarınca kira bedeli"],
      ["352. madde tahliye", "Kiralananın 352. maddesi uyarınca tahliyesi"],
      ["49'uncu madde kusur", "Kusur, 49. madde uyarınca aranır."],
      ['"madde 353" istinaf', "İstinaf başvurusu 353. maddesi uyarınca reddedilmiştir."],
      ["istinaf m. 353", "İstinaf başvurusu HMK 353 uyarınca reddedilmiştir."], // tırnaksız kısaltma zorunlu değildir
      ["istinaf md.353", "İstinaf başvurusu HMK 353 uyarınca reddedilmiştir."],
      ["HMK m.353/1-b", "HMK'nın 353/1-b maddesi uyarınca"],
      ['"353/1-b" istinaf', "İstinaf başvurusu 353/1-b maddesi uyarınca reddedilmiştir."],
      ["TCK 53/1", "TCK'nın 53/1. maddesi uyarınca"],
      ['"madde 5/A"', "Kanunun 5/A maddesi değil, madde 5/A uygulanır."],
      ['"53. maddesinin 3. fıkrası"', "TCK'nın 53. maddesinin 3. fıkrası uyarınca"],
      ['"53. madde 1. fıkra"', "TCK 53. madde 1. fıkra uyarınca"], // metin bunu «madde 1» okur, konu da
      ["2023/567 sayılı karar", "Dairenin 2023/567 sayılı kararı uyarınca"],
      ['"2023/567 sayılı karar"', "Dairenin 2023/567 sayılı kararı uyarınca"],
      ['"re’sen araştırma"', "Mahkemece resen araştırma yapılmalıdır."],
      ["53. madde -62. madde", "Sanık hakkında TCK'nın 53. maddesi uygulanmıştır."],
      ["uygulanacak madde -352. madde", "Uygulanacak madde 344. maddedir."], // işaretli sözcük önceki «madde»nin numarası değildir
      ["-tahliye 352. madde", "Kira bedelinin tespitinde 352. madde uygulanır."], // yalnız işaretli sözcük dışlanır
      ['"44. MADDE" NOT ORTALAMASI', "Yönetmeliğin 44. maddesi uyarınca not ortalaması"], // eklenen küçük harf «NOT»u işlece çevirirdi
      ["44. MADDE NOT ORTALAMASI", "Yönetmeliğin 44. maddesi uyarınca not ortalaması"],
      ['ödeme emri "6183 sayılı', "Alacak, 6183'e göre düzenlenen ödeme emriyle istenmiştir."], // kapanmayan tırnak tırnak değildir
    ])("eskisi gibi: %s ~ %s", (konu, metin) => {
      expect(konuSuzgeci(konu)(`${dolgu(80)} ${metin} ${dolgu(80)}`)).toBe(true);
    });

    test.each<[konu: string, metin: string]>([
      ['"3194 sayılı İmar Kanunu"', "3194 sayılı Kanun ile İmar Kanunu ayrı yerlerde anılmıştır."], // söz yan yana aranır
      ["6183 sayılı Kanun ödeme emri", "2577 sayılı Kanun uyarınca ödeme emrinin iptali istenmiştir."],
      ['"352. madde" tahliye', "Tahliye için 352 gün beklenmiştir."],
      ['"352. madde" tahliye', "TBK'nın 353. maddesi uyarınca tahliye istenmiştir."],
      ["49 uncu madde kusur", "Kusur oranı yüzde 49 olarak belirlenmiştir."], // «madde» yazılmıştır, aranır
      ['"2023/567 sayılı karar"', "567 sayılı Kanun ile 2023 yılı kararı"],
      ["2023/567 sayılı karar", "567 sayılı Kanun ile 2023 yılı kararı"],
      ['"TCK 53"', "TCK'nın bu maddesi 53 kez anılmıştır."], // yalnız sayının önüne alınan «madde» sözü bölmez
      ['"TCK 53"', "TCK'nın 1. maddesi, 53 gün"],
      ['"TCK hükmü"', "TCK madde hükmü"],
      ["53. madde -62. madde", "Sanık hakkında TCK'nın 53. maddesi ve 62. maddesi uygulanmıştır."],
      ["-tahliye 352. madde", "Kiralananın 352. madde uyarınca tahliyesi istenmiştir."],
    ])("tutmaz: %s ~ %s", (konu, metin) => {
      expect(konuSuzgeci(konu)(metin)).toBe(false);
    });

    test("dislanan_gonderimde_de_ayni_yazim_gecerlidir", () => {
      const KIRA = "Kira bedelinin tespiti istenmiştir.";
      const tablo: [konu: string, elenen: string[]][] = [
        ["kira -6183 sayılı", ["6183 sayılı Kanun uygulanır.", "6183 S.K. uygulanır."]],
        ['kira -"6183 sayılı Kanun"', ["6183 sayılı Kanun uygulanır."]],
        ['kira -"352. madde"', ["352. maddesi uygulanır.", "TBK m. 352 uygulanır.", "Madde 352 uygulanır."]],
        ["kira -352. madde", ["352. maddesi uygulanır.", "TBK 352 uygulanır."]],
        ["kira -352'nci madde", ["352. maddesi uygulanır."]],
        ["kira -m.352", ["352. maddesi uygulanır.", "TBK m. 352 uygulanır."]],
        ["kira -352. madde -62. madde", ["352. maddesi uygulanır.", "62. maddesi uygulanır."]],
        ["kira −352. madde", ["352. maddesi uygulanır."]], // eksinin öbür yazımları da dışlar
        ["kira -+352. madde", ["352. maddesi uygulanır."]],
        ["kira -K.D.V.", ["K.D.V. istenmiştir.", "KDV istenmiştir."]],
      ];
      for (const [konu, elenen] of tablo) {
        const suz = konuSuzgeci(konu);
        expect(suz(KIRA), konu).toBe(true); // «madde» ya da «sayılı» aranan söze dönmez
        for (const ek of elenen) expect(suz(`${KIRA} ${ek}`), `${konu} ~ ${ek}`).toBe(false);
      }
    });
  });

  test("noktali_kisaltma_noktasiz_yazimiyla_bulusur", () => {
    for (const [konu, metin] of [
      ["K.D.V. iadesi", "K.D.V. iadesi istenmiştir."],
      ["K.D.V. iadesi", "KDV iadesi istenmiştir."],
      ["KDV iadesi", "K.D.V.'nin iadesi istenmiştir."],
      ["TCK 53", "T.C.K. 53. maddesi uygulanmıştır."],
      ["TCK 53", "T.C.K'nın 53. maddesi uygulanmıştır."],
      ["TCK 53", "T.C.K.nın 53. maddesi uygulanmıştır."],
      ["T.C.K. 53", "TCK'nın 53. maddesi uygulanmıştır."],
      ['"HUMK 427"', "H.U.M.K. 427 uyarınca"],
    ] as const)
      expect(konuSuzgeci(konu)(metin), `${konu} ~ ${metin}`).toBe(true);
    // İki harfli kısaltma, ad baş harfi, tarih ve boşluklu yazım birleştirilmez: olmayan sözcük konuyu tutturmasın.
    for (const [konu, metin] of [
      ["TC kimlik", "T.C. Yargıtay 3. Hukuk Dairesi kimlik belgesi"],
      ["AŞ pay devri", "Örnek A.Ş. pay devri"],
      ["AB hukuku", "Davacı A.B. hukuku ileri sürmüştür."],
      ["ABC hukuku", "Davacı A.B. ve C.D. hukuku ileri sürmüştür."],
      ["TCK 53", "T.C. Kadıköy 53. Noterliği"],
      ["TCK 53", "T.C.KADIKÖY 53. Noterliği"],
      ["TCK 53", "T. C. K. 53 plakalı araç"],
      ["KDV 12", "K.D. 12.05.2020 tarihinde V. ile görüşmüştür."],
    ] as const)
      expect(konuSuzgeci(konu)(metin), `${konu} ~ ${metin}`).toBe(false);
    // Madde yazımı kısaltma değildir.
    expect(konuSuzgeci('"m.5"')("Kanunun m.5 hükmü")).toBe(true);
  });

  test("konu_bicimi_aranan_sozleri_sayar", () => {
    const bicim = (konu: string) => { const b = konuBicimi(konu); return [b.tekSoz, b.konuTirnakli]; };
    for (const [konu, tekSoz, tirnakli] of [
      ["ecrimisil", true, false],
      ["ecrimisil bedeli", false, false],
      ['"ecrimisil bedeli"', true, true],
      ['"işe iade" boşta', false, true],
      ['"ecrimisil"', true, false], // tırnağı kaldırmak bir şey değiştirmez
      ["ecrimisil -tahliye", true, false],
      ['ecrimisil -"işe iade"', true, false],
      ["2023/567", true, false], // tek söz olarak aranır ama tırnaklı yazılmamıştır
      ["6183 sayılı", true, false],
      ['"352. madde"', true, true],
    ] as const)
      expect(bicim(konu), konu).toEqual([tekSoz, tirnakli]);
  });

  test("uzun_iddia_ve_yazim_hatasi_ilgisiz_karari_gecirmez", () => {
    const ilgisiz = "Kira sözleşmesi uyarınca kiralananın tahliyesine karar verilmiştir.";
    expect(konuSuzgeci("tahliye tahhüdü")(ilgisiz)).toBe(false);
    expect(konuSuzgeci("kira sözleşmesiyle aynı gün alınan tahliye taahhüdü geçersizdir ve kiracıyı bağlamaz")(ilgisiz)).toBe(false);
  });
});
