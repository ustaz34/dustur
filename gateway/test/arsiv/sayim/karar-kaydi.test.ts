// Karar kaydı (karşı görüş planı, Görev 9). Metinler sentetiktir; gerçek kararlardaki ölçüm raporda, ağsızdır.
import { describe, expect, test } from "vitest";

import { kararKaydi } from "../../../src/arsiv/sayim/karar-kaydi";
import { sucMaddesiOlabilir, USUL_KANUNLARI, usulMu } from "../../../src/arsiv/sayim/usul-maddeleri";
import type { SogukKunye } from "../../../src/arsiv/tipler";

const kunye = (ek: Partial<SogukKunye> = {}): SogukKunye => ({
  corpus_id: "yargitay:1",
  source: "yargitay",
  daire: "3. Hukuk Dairesi",
  esas_no: "2024/1",
  karar_no: "2024/2",
  karar_tarihi: "2024-11-12",
  metin_uzunlugu: 1,
  maskeli_sayisi: 0,
  paket: "p",
  ofset: 0,
  uzunluk: 1,
  raw_sha256: "",
  ...ek,
});
const karar = (govde: string, { hukum = "hükmün ONANMASINA", ustbilgi = "MAHKEMESİ : Örnek Mahkemesi" } = {}): string =>
  `${ustbilgi}\n\nDosya incelendi, gereği düşünüldü:\n${govde}\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, oybirliğiyle karar verildi.`;
const oku = (govde: string, ek: Partial<SogukKunye> = {}) => kararKaydi(kunye(ek), karar(govde));
const CEZA = { daire: "15. Ceza Dairesi" };

describe("anılan maddeler", () => {
  test("ayni_madde_kararda_bir_kez_sayilir", () => {
    const k = oku("6098 sayılı Türk Borçlar Kanunu'nun 352. maddesi uyarınca tahliye istenmiştir. TBK'nın 352/1. maddesi ile TBK'nın 352. maddesinin 2. fıkrası ve TBK'nın 315. maddesi ayrı düzenlemelerdir.");
    expect(k.maddeler).toEqual(["6098/352", "6098/315"]);
    expect(k).toMatchObject({ tur: "onama", tarih: "2024-11-12", mahkeme: "yargitay", daire: "3-hukuk-dairesi", karsi_oy: false, usul: [], degistiren: [], suc: [] });
  });

  test("usul_maddesi_ayri_kumede", () => {
    const k = oku("HMK'nın 353. maddesi ve HUMK'nın 440. maddesi uyarınca inceleme yapılmış, TMK'nın 166. maddesi uygulanmıştır.", { karar_tarihi: "2017-03-01" });
    expect(k.usul).toEqual(["6100/353", "1086/440"]);
    expect(k.maddeler).toEqual(["4721/166"]);
  });

  test("usul_kumesi_sabittir", () => {
    // Küme sayımın anlamını belirler: bir kanunun sessizce eklenmesi ya da çıkması bütün arşivin yeniden sayılmasını ister.
    expect([...USUL_KANUNLARI].sort()).toEqual("1086 1136 1412 2575 2576 2577 2797 2949 3533 492 5235 5271 5275 5320 5521 6087 6100 6216 7036 7201".split(" "));
    expect(["362", "363", "364", "365", "366", "367", "363/A", "geçici 363"].filter((m) => usulMu("2004", m))).toEqual(["363", "364", "365", "366"]); // İİK'nın kanun yolu maddeleri
    expect(oku("İİK'nın 366. ve 82. maddeleri")).toMatchObject({ usul: ["2004/366"], maddeler: ["2004/82"] });
  });

  test("degistiren_kanun_ayri_kumede", () => {
    // Maddesi yazılmamış değiştiren kanun yalnız numarasıyla durur; değiştirilen madde kendi kümesindedir.
    const yalin = oku("HMK'nın 7499 sayılı Kanunla değişik 362. maddesi ile TBK'nın 7499 sayılı Kanun ile değişik 344. maddesi incelendi.");
    expect(yalin).toMatchObject({ degistiren: ["7499"], usul: ["6100/362"], maddeler: ["6098/344"] });

    const degistirenler: [string, string][] = [
      ["7499 sayılı Kanun'un 15. maddesiyle değişik TBK'nın 344. maddesi", "7499/15"],
      ["6545 sayılı Yasanın 81. maddesi ile değiştirilen TBK'nın 344. maddesi", "6545/81"],
      ["TBK'nın 7343 sayılı Kanun'un 12. maddesi ile eklenen 344. maddesi", "7343/12"],
      ["6763 sayılı Kanun'un 42. maddesiyle 6098 sayılı Kanun'a eklenen hüküm ve TBK'nın 344. maddesi", "6763/42"],
      ["6545 sayılı Kanun'un 9. maddesinin 2. fıkrası ile yeniden düzenlenen TBK'nın 344. maddesi", "6545/9"],
      ["6545 sayılı Kanun'un 10. maddesiyle yürürlükten kaldırılan hüküm ve TBK'nın 344. maddesi", "6545/10"],
      ["6572 sayılı Kanun'un 27. maddesi ile 6098 sayılı Kanun'un 344. maddesinde yapılan değişikliğe göre TBK'nın 344. maddesi", "6572/27"],
      ["7165 sayılı Kanun'un 8.maddesiyle değişik TBK'nın 344. maddesi", "7165/8"],
      ["7188 sayılı Kanun'un 24. maddesiyle değişik, TBK'nın 344. maddesi", "7188/24"],
      ["(7445 sayılı Kanun'un 20. maddesi ile değişik) TBK'nın 344. maddesi", "7445/20"],
      ["6745 sayılı Kanun'un 39. maddesi ile \"değişik\" TBK'nın 344. maddesi", "6745/39"],
      ["6545 sayılı Kanun'un 62. maddesi ile 2014 yılında yapılan değişikle TBK'nın 344. maddesi", "6545/62"], // kaynakta görülen yazım hatası
      ["6552 sayılı Kanun'un 100. maddesi hükmüyle eklenen TBK'nın 344. maddesi", "6552/100"],
      [`6545 sayılı Kanun'un 11. maddesi ile ${"örnek ".repeat(11)}eklenen TBK'nın 344. maddesi`, "6545/11"],
      ["6545 sayılı Kanun'un 81. maddesi ile değişik hüküm, 6545 sayılı Yasanın 81. maddesiyle eklenen fıkra ve TBK'nın 344. maddesi", "6545/81"], // iki yazımda da değiştiren
    ];
    for (const [metin, beklenen] of degistirenler) expect.soft(oku(`${metin} uygulanmıştır.`), metin).toMatchObject({ degistiren: [beklenen], maddeler: ["6098/344"] });
  });

  test("maddesiz_degistiren_kanunun_kosullari", () => {
    expect(oku("TBK'NIN 7499 SAYILI KANUN İLE DEĞİŞİK 344. MADDESİ").degistiren).toEqual(["7499"]); // Türkçe büyük harf
    expect(oku("TBK'nın 7499 sayılı Kanun İle Değişik 344. maddesi").degistiren).toEqual(["7499"]);
    expect(oku("6545 sayılı Kanun'un 81. maddesi ile eklenen TBK'nın 344. maddesi, 6545 sayılı Kanunla değişik hâliyle").degistiren).toEqual(["6545/81"]); // maddesi de anılmış
    expect(oku("TBK'nın 5271 sayılı Kanunla değişik 344. maddesi").degistiren).toEqual([]); // usul kanunu
    expect(oku("TMK'nın 6098 sayılı Kanunla değişik 2. maddesi", { karar_tarihi: "2005-03-01" })).toMatchObject({ degistiren: [], maddeler: ["4721/2"], eski_kanun_atildi: 1 });
  });

  test("uzun_listenin_kisaltilmis_sozu_metinde_bulunur", () => {
    // Listenin son maddelerinin sözü "6545 sayılı Kanun'un … 39" diye kısalır; aynı sayı başka yerde de geçer.
    const liste = Array.from({ length: 29 }, (_, i) => i + 11).join(", ");
    const k = oku(`Dosya 39 sayfadır. 6545 sayılı Kanun'un ${liste}. maddeleri ile değişik TBK'nın 344. maddesi uygulanmıştır.`);
    expect(k).toMatchObject({ maddeler: ["6098/344"], yeri_bulunamayan: 0 });
    expect(k.degistiren).toHaveLength(29);
    // Aynı liste bir yerde daha, bu kez kendisi uygulanarak geçiyorsa hiçbiri değiştiren değildir.
    const iki = oku(`6545 sayılı Kanun'un ${liste}. maddeleri ile değişik hüküm incelendi. Olayda 6545 sayılı Kanun'un ${liste}. maddeleri uygulanmıştır.`);
    expect([iki.degistiren, iki.maddeler.length]).toEqual([[], 29]);
    // Uzun adlı kanunun sözü de kısalır. Bütün geçişleri tek okumada görülür: çok yinelenen söz yazım sınırına takılmaz.
    const uzunAdli = `6545 sayılı Türk Ceza Kanunu ile Bazı Kanunlarda ve ${"Örnek Alanlara İlişkin Bazı Düzenlemelerde ".repeat(3)}Değişiklik Yapılmasına Dair Kanun'un 81. maddesi ile değişik hüküm incelendi. `;
    expect(oku(uzunAdli.repeat(7))).toMatchObject({ degistiren: ["6545/81"], maddeler: [], yeri_bulunamayan: 0 });
  });

  test("cok_yazimla_anilan_madde_denetlenemedi_sayilir", () => {
    // Her yazım metnin yeniden okunmasıdır; beşten sonra bakılmaz, madde `maddeler`de bırakılır ve sayılır.
    const yazimlar = ["6545 sayılı Kanun'un 81. maddesi", "6545 sayılı Kanunun 81. maddesi", "6545 sayılı Yasa'nın 81. maddesi", "6545 sayılı Yasanın 81. maddesi", "6545 sayılı Kanun'un 81 inci maddesi", "6545 sayılı Yasanın 81 inci maddesi", "6545 sayılı Kanun'un 81'inci maddesi"];
    const metin = (n: number): string => yazimlar.slice(0, n).map((y) => `${y} ile değişik hüküm incelendi.`).join(" ");
    expect(oku(metin(5))).toMatchObject({ degistiren: ["6545/81"], maddeler: [], yeri_bulunamayan: 0 });
    expect(oku(metin(7))).toMatchObject({ degistiren: [], maddeler: ["6545/81"], yeri_bulunamayan: 1 });
  });

  test("cok_gecen_degistiren_madde_sureyi_karesel_artirmaz", () => {
    // 1,2 milyon karakterde ~23 bin geçiş. Ayıklayıcı 200 binde durur ama geçişler bütün metinde aranır. Şimdi ~0,3 saniye; her geçişte metni yeniden tarayan kod en az 11 saniye.
    const metin = "6545 sayılı Kanun'un 81. maddesi ile değişik hüküm. ".repeat(23_200);
    const bas = performance.now();
    expect(oku(metin)).toMatchObject({ degistiren: ["6545/81"], maddeler: [], yeri_bulunamayan: 0 });
    expect(performance.now() - bas).toBeLessThan(5_000);
  });

  test("sozu_metinde_bulunamayan_madde_sayilir", () => {
    // Ayıklayıcı biçim işaretlerini atar: söz metinde aynen durmaz, değiştiren kanun denetimi yapılamaz.
    expect(oku("TBK'nın **344**. maddesi uygulanmıştır.")).toMatchObject({ maddeler: ["6098/344"], yeri_bulunamayan: 1 });
  });

  test("kendisi_uygulanan_ya_da_degistirilen_madde_degistiren_sayilmaz", () => {
    for (const metin of [
      "TBK'nın 344. maddesinde 7343 sayılı Kanunla yapılan değişiklik uygulanmıştır.", // değiştirilen maddenin kendisi
      "TBK'nın 344. maddesi ile kurulan hüküm sonradan 7343 sayılı Kanun ile değişik düzenlemeye aykırıdır.", // «ile değişik» başka kanunundur
      "TBK'nın 344. maddesi ile kurulan hüküm, değişik gerekçeyle onanmıştır.",
      "TBK'nın 344. maddesi ile kurulan hüküm, eklenen belgelerle incelenmiştir.",
      "TBK'nın 344. maddesi ile hüküm kurulmuştur. Eklenen belgeler incelenmiştir.",
      "TBK'nın 344. maddesi yollamasıyla ibarenin eklenmesi suretiyle hüküm kurulmuştur.",
      "TBK'nın 344. maddesi nedeniyle değiştirilen kira bedeli belirlenmiştir.",
      "TBK'nın 344. maddesinin 2. fıkrası ile aynı kişi adına birden fazla sözleşmenin değişik zamanlarda yapılması incelenmiştir.", // «değişik» burada «farklı» demektir
      "TBK'nın 344. maddesi ile değişik zamanlarda yapılan sözleşmeler incelenmiştir.",
      "TBK'nın 344. maddesi ile Örnek Yönetmeliğin değişik 10. maddesi uygulanmıştır.", // değişik olan yönetmeliktir
      "TBK'nın 344. maddesiyle getirilen sınır 7343 sayılı Kanunla değiştirilen hükümdür.", // «Kanunla» ikinci bağlaçtır
      `TBK'nın 344. maddesi ile ${"örnek ".repeat(12)}eklenen hüküm incelenmiştir.`, // değişiklik sözü çok uzakta
      "TBK'nın 344. maddesi ile değişik bir düzenleme yapılmıştır. Kira, Türk Borçlar Kanunu'nun 344. maddesi uyarınca belirlenir.", // ikinci anış başka yazımla
      "TBK'nın 344. maddesinin 1. fıkrası ile değişik düzenleme yapılmıştır. TBK'nın 344. maddesinin 2. fıkrası uygulanır.", // bir fıkrası değiştiren, öbürü uygulanan
      "TBK'nın 344. maddesi ile hüküm kurulmuştur. Değişik gerekçe yazılmıştır.",
      "TBK'nın 344. maddesi ile mülga 818 sayılı Kanun arasında fark yoktur.", // «mülga» sonraki kanunun sıfatıdır
      "TBK'nın 344. maddesi ile yeniden hüküm kurulmuştur.",
      "TBK'nın 344. maddesi ile getirilen sınır uygulanmıştır.", // maddenin kendi içeriği
      "TBK'nın 344. maddesi ile değişik düzenleme getirilmiştir. Olayda TBK'nın 344. maddesi uygulanmalıdır.", // bir yerde değiştiren, bir yerde uygulanan
    ])
      expect.soft(oku(metin).maddeler, metin).toEqual(["6098/344"]);
  });

  test("cezada_suc_maddesi_kunye_kismindan_okunur", () => {
    const ustbilgi = "MAHKEMESİ : Örnek Asliye Ceza Mahkemesi\nTEBLİĞNAME : 15 - 2012/158\nSUÇ : Dolandırıcılık\nHÜKÜM : TCK'nın 157/1, 62 ve 53. maddeleri ile CMK'nın 231. maddesi uyarınca mahkûmiyet";
    const metin = karar("Sanığın eylemi TCK'nın 158. maddesine de uyar.", { ustbilgi });
    const k = kararKaydi(kunye(CEZA), metin);
    expect(k.suc).toEqual(["5237/157"]); // 53 ve 62 genel hükümdür, 231 usuldür, 158 yalnız gerekçede anılmıştır (künyedeki 158 dosya numarasıdır)
    expect(k.maddeler).toEqual(["5237/157", "5237/62", "5237/53", "5237/158"]);
    expect(k.usul).toEqual(["5271/231"]);
    expect(kararKaydi(kunye(), metin).suc).toEqual([]); // hukuk dairesinde suç maddesi yoktur
  });

  test("ceza_kanununun_genel_hukumleri_suc_maddesi_degildir", () => {
    const suclar = (no: string, maddeler: string[]) => maddeler.filter((m) => sucMaddesiOlabilir(no, m));
    expect(suclar("5237", ["1", "75", "76", "157", "ek 1", "geçici 1"])).toEqual(["76", "157"]);
    expect(suclar("765", ["1", "124", "125", "ek 2", "526"])).toEqual(["125", "526"]);
    expect(suclar("6136", ["1", "13", "ek 1"])).toEqual(["1", "13", "ek 1"]); // özel kanunda sınır bilinmez
  });
});

describe("madde aralığı", () => {
  test("kisa_aralik_her_maddesiyle_sayilir", () => {
    for (const yazim of ["TBK m. 344-347", "TBK'nın 344 – 347. maddeleri", "TBK'nın 344 ila 347. maddeleri", "TBK'nın 344. ilâ 347. maddeleri", "TBK'nın 344'üncü ila 347'nci maddeleri", "m. 344-347 TBK", "TBK m. 344-347 kira hükümleri"])
      expect.soft(oku(`${yazim} uygulanmıştır.`), yazim).toMatchObject({ maddeler: ["6098/344", "6098/345", "6098/346", "6098/347"], acilmayan_aralik: 0 });
    // Sınır on maddedir, iki uç dahil.
    expect(oku("TBK'nın 341-350. maddeleri").maddeler).toHaveLength(10);
    expect(oku("HMK'nın 353-355. maddeleri").usul).toEqual(["6100/353", "6100/354", "6100/355"]);
    expect(oku("6545 sayılı Kanun'un 18-20. maddeleri ile değişik TBK'nın 344. maddesi")).toMatchObject({ degistiren: ["6545/18", "6545/19", "6545/20"], maddeler: ["6098/344"] });
  });

  test("uzun_harfli_ve_fikrali_aralik_acilmaz_sayilir", () => {
    const uclar: [string, string[]][] = [
      ["TBK'nın 341-351. maddeleri", ["6098/341", "6098/351"]],
      ["TTK'nın 1420 ila 1520. maddeleri", ["6102/1420", "6102/1520"]],
      ["TBK m. 344/A-347", ["6098/344/A", "6098/347"]],
      ["TBK m. 344-347/A", ["6098/344", "6098/347/A"]],
      ["TBK'nın geçici 1-3. maddeleri", ["6098/geçici 1", "6098/geçici 3"]],
      ["TBK'nın ek 1 ila 3. maddeleri", ["6098/ek 1", "6098/ek 3"]],
      ["TBK 50-52-53", ["6098/50", "6098/52", "6098/53"]], // tireli liste de olabilir
      ["3713 sayılı Kanun'un 3-5/1. maddesi", ["3713/3", "3713/5"]], // 3 ile 5/1 de olabilir
      ["TCK'nın 53-58/9. maddeleri", ["5237/53", "5237/58"]],
      ["TCK'nın 50-52/2-4. maddeleri", ["5237/50", "5237/52"]],
      ["TBK m. 344-347/2", ["6098/344", "6098/347"]],
      ["TBK'nın 344 ile 347. maddeleri arasında", ["6098/344", "6098/347"]], // «arasındaki fark» da olabilir
    ];
    for (const [yazim, maddeler] of uclar) expect.soft(oku(`${yazim} uygulanmıştır.`), yazim).toMatchObject({ maddeler, acilmayan_aralik: 1 });
  });

  test("acilinca_madde_okunmayan_aralik_sayilir", () => {
    // İki uç da kanunun maddesidir, ama aralığın kendisi hiçbir kanuna bağlı değildir: açılan metinden 3 ile 4 okunmaz.
    expect(oku("TBK'nın 2. ve 5. maddeleri uygulanır. Çocuklar 2-5 yaş arasındadır.")).toMatchObject({ maddeler: ["6098/2", "6098/5"], acilmayan_aralik: 1 });
  });

  test("aralik_olmayan_acilmaz_ve_sayilmaz", () => {
    const olmayan: [string, string[]][] = [
      ["TBK 347-344", ["6098/347"]],
      ["TBK m. 49/2-3", ["6098/49"]],
      ["TBK'nın 53-1. maddesi", ["6098/53"]],
      ["TBK'nın 49-50. maddeleri", ["6098/49", "6098/50"]],
      ["TBK'nın 344, 347. maddeleri", ["6098/344", "6098/347"]],
      ["TBK'nın 2. ve 5. maddeleri uyarınca 12-15.05.2015 günlerinde 2015/2-5 sayılı dosya", ["6098/2", "6098/5"]],
      ["TBK'nın 2. ve TMK'nın 5. maddeleri uyarınca 2-5", ["6098/2", "4721/5"]], // iki uç ayrı kanunların
    ];
    for (const [yazim, maddeler] of olmayan) expect.soft(oku(`${yazim} incelenmiştir.`), yazim).toMatchObject({ maddeler, acilmayan_aralik: 0 });
  });
});

describe("karşı oy yazısı", () => {
  const serhli = (govde: string, serh: string, ek: Partial<SogukKunye> = {}) => kararKaydi(kunye(ek), `${karar(govde).replace("oybirliğiyle", "oyçokluğuyla")}\n\nKARŞI OY\n${serh}`);

  test("yalniz_karsi_oyda_gecen_madde_ayri_kumede", () => {
    const k = serhli("TBK'nın 49. maddesi uyarınca", "TBK'nın 49. maddesi değil, TBK'nın 71. maddesi ve HMK'nın 266. maddesi uygulanmalıydı.");
    expect(k).toMatchObject({ tur: "onama", karsi_oy: true, maddeler: ["6098/49"], usul: [], karsi_oy_maddeler: ["6098/71", "6100/266"] });
    expect(oku("TBK'nın 49. ve 71. maddeleri").karsi_oy_maddeler).toEqual([]);
    // Numaranın hiçbir yazımı kaybolmaz; tarih ve dosya numarası madde sanılmaz.
    for (const [serh, beklenen] of [["HMK 362/1-a uyarınca kesindir.", ["6100/362"]], ["TBK m.71.", ["6098/71"]], ["TBK 71/2", ["6098/71"]], ["12.11.2024 günlü, 2024/71 sayılı dosya", []]] as const)
      expect.soft(serhli("TBK'nın 49. maddesi", serh).karsi_oy_maddeler, serh).toEqual(beklenen);
  });

  test("karsi_oydaki_kisaltma_govdedeki_tanimla_okunur", () => {
    const k = serhli("5846 sayılı Örnek Eserler Kanunu (ÖEK) 68. maddesi uyarınca", "ÖEK'nin 70. maddesi uygulanmalıydı.");
    expect(k).toMatchObject({ maddeler: ["5846/68"], karsi_oy_maddeler: ["5846/70"] });
  });

  test("karsi_oydaki_madde_de_kanunun_yasina_ve_araliga_bakar", () => {
    expect(serhli("TMK'nın 2. maddesi", "TTK'nın 5. maddesi", { karar_tarihi: "2012-03-05" })).toMatchObject({ maddeler: ["4721/2"], karsi_oy_maddeler: [], eski_kanun_atildi: 1 });
    expect(serhli("TBK'nın 49. maddesi", "TBK'nın 71-73. maddeleri")).toMatchObject({ karsi_oy_maddeler: ["6098/71", "6098/72", "6098/73"], acilmayan_aralik: 0 });
    expect(serhli("TBK'nın 341-351. maddeleri", "TBK'nın 1-20. maddeleri").acilmayan_aralik).toBe(2);
  });
});

describe("kanunun yaşı", () => {
  test("kanundan_eski_karar_baglanmaz_ve_sayilir", () => {
    const kabuldenOnce = oku("6098 sayılı Kanun'un 5. ve 6. maddeleri ile 4721 sayılı Kanun'un 2. maddesi", { karar_tarihi: "2005-03-01" });
    expect(kabuldenOnce).toMatchObject({ maddeler: ["4721/2"], eski_kanun_atildi: 2 });
    // 6102'nin kabulü 2011, yürürlüğü 1 Temmuz 2012: aradaki «TTK» 6762'dir (tasarım §6.2, 23 Aralık 2026 genişletmesi).
    expect(oku("TTK'nın 5. maddesi", { karar_tarihi: "2012-03-05" })).toMatchObject({ maddeler: [], eski_kanun_atildi: 1 });
    expect(oku("TTK'nın 5. maddesi", { karar_tarihi: "2012-07-01" })).toMatchObject({ maddeler: ["6102/5"], eski_kanun_atildi: 0 });
    // Eski kanun hiçbir kümeye girmez.
    expect(oku("HMK'nın 353. maddesi", { karar_tarihi: "2009-03-05" })).toMatchObject({ usul: [], eski_kanun_atildi: 1 });
  });

  test("tabloda_olmayan_kanun_denetlenmedi_sayilir", () => {
    const k = oku("2872 sayılı Çevre Kanunu'nun 8. ve 20. maddeleri ile TBK'nın 49. maddesi");
    expect(k).toMatchObject({ maddeler: ["2872/8", "2872/20", "6098/49"], kabul_yili_denetlenmedi: 2, eski_kanun_atildi: 0 });
    // Kabul yılı tablosunda olmayan 6502'nin yürürlük günü bilinir: denetlenmiştir.
    expect(oku("6502 sayılı Kanun'un 11. maddesi")).toMatchObject({ maddeler: ["6502/11"], kabul_yili_denetlenmedi: 0 });
    // Tarihi okunamayan kararda hiçbir kanun denetlenemez.
    for (const karar_tarihi of [null, "", "2024-13-45"]) expect(oku("TBK'nın 49. maddesi", { karar_tarihi })).toMatchObject({ tarih: null, maddeler: ["6098/49"], kabul_yili_denetlenmedi: 1 });
  });

  test("yeni_kanunun_ilk_bes_yilinda_numarasiz_atif_cekinceyle_sayilir", () => {
    const TTK = "TTK'nın 336. maddesi";
    expect(oku(TTK, { karar_tarihi: "2015-03-05" })).toMatchObject({ maddeler: ["6102/336"], eski_kanun_olabilir: ["6102/336"] });
    expect(oku(TTK, { karar_tarihi: "2017-06-30" }).eski_kanun_olabilir).toEqual(["6102/336"]);
    expect(oku(TTK, { karar_tarihi: "2017-07-01" }).eski_kanun_olabilir).toEqual([]); // beş yıl doldu
    expect(oku("HMK'nın 353. maddesi", { karar_tarihi: "2015-03-05" })).toMatchObject({ usul: ["6100/353"], eski_kanun_olabilir: ["6100/353"] });
    expect(oku(`6102 sayılı ${TTK}`, { karar_tarihi: "2015-03-05" }).eski_kanun_olabilir).toEqual([]);
    expect(oku(`${TTK} ve 2014/6102 sayılı dosya`, { karar_tarihi: "2015-03-05" }).eski_kanun_olabilir).toEqual(["6102/336"]); // esas numarası kanunu göstermez
  });
});

describe("künye ve sayaçlar", () => {
  test("mahkeme_ve_daire_kodu", () => {
    const birim = (ek: Partial<SogukKunye>) => {
      const { mahkeme, daire } = oku("", ek);
      return [mahkeme, daire];
    };
    expect(birim({ source: "danistay", daire: "15. Daire" })).toEqual(["danistay", "15-daire"]);
    expect(birim({ source: "danistay", daire: "Danıştay 15. Daire Başkanlığı" })).toEqual(["danistay", "15-daire"]); // arşivdeki ikinci etiket ayrı daire değildir
    expect(birim({ source: "aym_norm", daire: "" })).toEqual(["aym_norm", "aym_norm"]); // adsız birim boş kalmaz
    expect(birim({ source: "aym_bb", daire: "Birinci Bölüm" })).toEqual(["aym_bireysel", "birinci-bolum"]);
    expect(birim({ source: "emsal", daire: "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi" })).toEqual(["bam", "ornek-bolge-adliye-mahkemesi-3-hukuk-dairesi"]);
    expect(birim({ source: "emsal", daire: "Örnek 1. Asliye Ticaret Mahkemesi" })[0]).toBe("diger");
  });

  test("taninmayan_kaynak_ilk_derece_sayilmaz", () => {
    for (const source of ["yeni_kaynak", "", "toString"]) expect(oku("TBK'nın 49. maddesi", { source })).toMatchObject({ mahkeme: "taninmadi", tur: "okunamadi" });
    // İlk derecenin etiketleriyle de okunmaz.
    const ret = karar("TBK'nın 49. maddesi", { hukum: "davanın REDDİNE" });
    expect(["yeni_kaynak", "yargitay"].map((source) => kararKaydi(kunye({ source }), ret).tur)).toEqual(["okunamadi", "ret"]);
  });

  test("okunamayan_kararda_karsi_oy_bilinmez", () => {
    expect(kararKaydi(kunye(), "Bu belgede hüküm yoktur.")).toMatchObject({ tur: "okunamadi", karsi_oy: null });
    const oycoklugu = karar("").replace("oybirliğiyle", "oyçokluğuyla");
    expect(kararKaydi(kunye(), oycoklugu).karsi_oy).toBe(true);
    // Belgede iki karar varsa oylamanın künyedeki karara ait olduğu bilinmez.
    expect(kararKaydi(kunye(), `${oycoklugu}\n\n${oycoklugu}`)).toMatchObject({ tur: "okunamadi", karsi_oy: null });
  });

  test("okunamayan_ve_kesilen_atif_sayilir", () => {
    expect(oku("KVKK'nın 5. maddesindeki şartlar yoksa 6. maddesi uygulanır.")).toMatchObject({ maddeler: ["6698/5"], baglanamayan_madde: 1, atif_kesildi: false });
    const cok = oku(Array.from({ length: 120 }, (_, i) => `TBK'nın ${i + 1}. maddesi`).join("\n"));
    expect(cok.maddeler).toHaveLength(100);
    expect(cok.atif_kesildi).toBe(true);
    expect(oku(`${"dosya ".repeat(40_000)}TBK'nın 49. maddesi`)).toMatchObject({ maddeler: [], atif_kesildi: true });
  });

  test("uzun_metin_dogrusal_surer", () => {
    // Üst sınır yalnız asılı kalmaya karşıdır; ölçüm raporda.
    for (const parca of ["7499 sayılı Kanunla ", "TBK'nın 344. maddesi ile ", "5 sayılı 5 sayılı ", "ve 5. "]) {
      const metin = karar(parca.repeat(Math.ceil(400_000 / parca.length)));
      const bas = performance.now();
      kararKaydi(kunye(CEZA), metin);
      expect.soft(performance.now() - bas, parca).toBeLessThan(5_000);
    }
  });
});
