// Olay ile proje aboneliğinin eşleşmesi (tasarım 2026-12-27 proje aboneliği §6.3, §7.3). Başlık ve metinler gerçek kalıptadır, içerikleri uydurmadır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";

import { AD_GEREKLI, aboneligiDenetle, esles, KESIN_TURLER, okunamadiMi, SATIR_TURLERI, type SunucuAboneligi } from "../../../kaplar/bildirim/src/esles";
import { olayKur } from "../../../src/gazete/olay";
import type { Etkilenen, Olay } from "../../../src/gazete/tipler";

const KVKK = "tr://kanun/6698";

const etkilenen = (e: Partial<Etkilenen>): Etkilenen => ({ adres: null, ad: null, maddeler: null, islem: "degisti", butunuyle: false, iliski: "degisen", simdi: null, ...e });
type Ozel = Partial<Omit<Olay, "rg">> & { baslik?: string };
const olay = ({ baslik = "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", ...o }: Ozel): Olay => ({
  id: "rg:2026-12-10/0/1",
  tur: "kanun_degisikligi",
  rg: { gun: "2026-12-10", mukerrer: null, sira: 1, baslik, resmi_link: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261210-1.htm" },
  degistiren: null,
  etkilenenler: [],
  yururluk: { gun: "2026-12-10", alinti: null },
  bilinmeyenler: [],
  ...o,
});
const kanunda = (adres: string, maddeler: string[] | null, ek: Partial<Etkilenen> = {}): Olay => olay({ etkilenenler: [etkilenen({ adres, maddeler, ...ek })] });
const abone = (a: Partial<SunucuAboneligi>): SunucuAboneligi => ({ surum: 1, proje: "magaza", takip: [], konular: [], kurullar: [], ...a });
const izle = (...adresler: string[]): SunucuAboneligi => abone({ takip: adresler.map((adres) => ({ adres })) });
/** Eşleşmenin `kesinlik` ve satır başına `[takip, tur, maddeler]` özeti. */
const ozet = (o: Olay, a: SunucuAboneligi) => {
  const e = esles(o, a);
  return e === null ? null : [e.kesinlik, ...e.satirlar.map((s) => [s.takip, s.tur, s.maddeler])];
};

describe("§7.3 tablosu", () => {
  test("1. izlenen madde değişti: kesin, madde", () => {
    expect(ozet(kanunda(KVKK, ["5", "9"]), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde", ["9"]]]);
  });
  test("2. izlenen kanun değişti: kesin, kanun; değişen maddeler yazılır", () => {
    expect(ozet(kanunda(KVKK, ["5", "9"]), izle(KVKK))).toEqual(["kesin", [0, "kanun", ["5", "9"]]]);
  });
  test("3. izlenen kanun değişti, maddesi anlaşılamadı: kesin, madde_belirsiz", () => {
    expect(ozet(kanunda(KVKK, null), izle(KVKK))).toEqual(["kesin", [0, "madde_belirsiz", null]]);
  });
  test("4. kanun bütünüyle kaldırıldı ya da iptal edildi: maddeye abone olana da kesin, butunuyle", () => {
    for (const islem of ["kaldirildi", "iptal"] as const) {
      expect(ozet(kanunda(KVKK, null, { islem, butunuyle: true }), izle(KVKK, `${KVKK}/m9`))).toEqual(["kesin", [0, "butunuyle", null], [1, "butunuyle", null]]);
    }
  });
  test("5. düzenlemenin adı birebir: kesin, ad", () => {
    const o = olay({ tur: "yonetmelik", baslik: "Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", etkilenenler: [etkilenen({ ad: "Sentetik Kargo Yönetmeliği", maddeler: ["4"] })] });
    expect(ozet(o, abone({ takip: [{ adres: "tr://yonetmelik/20237", ad: "Sentetik Kargo Yönetmeliği" }] }))).toEqual(["kesin", [0, "ad", ["4"]]]);
  });
  test("6. izlenen kurulun kararı: kesin, kurul", () => {
    const o = olay({ tur: "kurul_karari", baslik: "Kişisel Verileri Koruma Kurulunun 10/12/2026 Tarihli ve 2026/2500 Sayılı Kararı" });
    expect(ozet(o, abone({ kurullar: ["Kişisel Verileri Koruma Kurulu"] }))).toEqual(["kesin", [null, "kurul", null]]);
    expect(ozet(o, abone({ kurullar: ["Rekabet Kurulu"] }))).toBeNull();
  });
  test("7. maddeye abone, kanunun başka maddesi değişti: olası, baska_madde", () => {
    expect(ozet(kanunda(KVKK, ["12"]), izle(`${KVKK}/m9`))).toEqual(["olasi", [0, "baska_madde", ["12"]]]);
  });
  test("8. maddeye abone, kanuna yeni madde eklendi: olası, baska_madde", () => {
    expect(ozet(kanunda(KVKK, ["9/A"], { islem: "eklendi" }), izle(`${KVKK}/m9`))).toEqual(["olasi", [0, "baska_madde", ["9/A"]]]);
  });
  test("9. izlenen kanuna dayanılarak çıkarıldı: olası, dayanak", () => {
    const o = olay({ tur: "yonetmelik", baslik: "Sentetik Abonelik Yönetmeliği", etkilenenler: [etkilenen({ adres: "tr://kanun/6502", islem: "eklendi", iliski: "dayanak" })] });
    expect(ozet(o, izle("tr://kanun/6502", "tr://kanun/6502/m48"))).toEqual(["olasi", [0, "dayanak", null], [1, "dayanak", null]]);
  });
  test("10. konu sözü başlıkta geçiyor: olası, konu", () => {
    const o = olay({ tur: "teblig", baslik: "Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Tebliğ" });
    expect(ozet(o, abone({ konular: ["kişisel veri"] }))).toEqual(["olasi", [null, "konu", null]]);
  });
  test("hiçbir satıra değmeyen olay null", () => {
    expect(esles(kanunda("tr://kanun/5346", ["6"]), abone({ takip: [{ adres: KVKK }, { adres: `${KVKK}/m9` }], konular: ["kişisel veri"], kurullar: ["Rekabet Kurulu"] }))).toBeNull();
  });
});

describe("birleşme", () => {
  test("hem kesin hem olası satıra uyan olay kesindir, satırların ikisi de yazılır", () => {
    expect(ozet(kanunda(KVKK, ["12"]), izle(`${KVKK}/m9`, `${KVKK}/m12`))).toEqual(["kesin", [0, "baska_madde", ["12"]], [1, "madde", ["12"]]]);
  });
  test("torba kanun dört takip satırına değer: tek eşleşme, dört satır, her satır kendi düzenlemesini gösterir", () => {
    const o = olay({ etkilenenler: ["6563", "5651", "9999", "6502", "6698"].map((no) => etkilenen({ adres: `tr://kanun/${no}`, maddeler: ["3"] })) });
    const e = esles(o, izle("tr://kanun/6698/m3", "tr://kanun/6502", "tr://kanun/5651/m3", "tr://kanun/6563"))!;
    expect(e.satirlar.map((s) => [s.takip, s.tur, s.etkilenen])).toEqual([
      [0, "madde", [4]],
      [1, "kanun", [3]],
      [2, "madde", [1]],
      [3, "kanun", [0]],
    ]);
  });
  test("satır, aboneliğin adresini yazıldığı gibi taşır; adres yoksa adını (en çok 200 karakter); kurul ve konu satırında yoktur", () => {
    const izlenenler = (o: Olay, a: SunucuAboneligi) => esles(o, a)!.satirlar.map((s) => [s.tur, s.izlenen]);
    const basliktan = olay({ baslik: "Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun", etkilenenler: [], bilinmeyenler: ["duzenleme", "metin"] });
    expect(izlenenler(basliktan, abone({ takip: [{ adres: `${KVKK}/m9` }], konular: ["kişisel veri"] }))).toEqual([["madde_belirsiz", `${KVKK}/m9`], ["konu", undefined]]);
    const uzun = `Sentetik\n ${"İşlerin Yürütülmesi ".repeat(20)}Hakkında Yönetmelik`;
    const o = olay({ tur: "yonetmelik", etkilenenler: [uzun, "Sentetik Kargo Yönetmeliği"].map((ad) => etkilenen({ ad, maddeler: ["4"] })) });
    expect(izlenenler(o, abone({ takip: [{ ad: uzun }, { adres: "tr://yonetmelik/20237", ad: "Sentetik Kargo Yönetmeliği" }] }))).toEqual([["ad", uzun.replace("\n ", " ").slice(0, 200)], ["ad", "tr://yonetmelik/20237"]]);
  });
  test("aynı kanun iki kayıtla gelir: maddeler birleşir, yinelenmez", () => {
    const o = olay({ etkilenenler: [etkilenen({ adres: KVKK, maddeler: ["5", "9"] }), etkilenen({ adres: KVKK, maddeler: ["9", "geçici 4"], islem: "eklendi" })] });
    expect(ozet(o, izle(KVKK, `${KVKK}/m9`, `${KVKK}/m6`))).toEqual(["kesin", [0, "kanun", ["5", "9", "geçici 4"]], [1, "madde", ["9"]], [2, "baska_madde", ["5", "9", "geçici 4"]]]);
  });
  test("aynı kanun hem dayanak hem değişen: değişen kazanır", () => {
    const o = olay({ etkilenenler: [etkilenen({ adres: KVKK, iliski: "dayanak" }), etkilenen({ adres: KVKK, maddeler: ["9"] })] });
    expect(ozet(o, izle(KVKK, `${KVKK}/m9`, `${KVKK}/m2`))).toEqual(["kesin", [0, "kanun", ["9"]], [1, "madde", ["9"]], [2, "baska_madde", ["9"]]]);
  });
  test("bir kaydın maddesi anlaşılamadıysa satır bunu söyler, anlaşılanlar da durur", () => {
    const o = olay({ etkilenenler: [etkilenen({ adres: KVKK, maddeler: ["5"] }), etkilenen({ adres: KVKK, maddeler: null })] });
    expect(ozet(o, izle(KVKK, `${KVKK}/m9`, `${KVKK}/m5`))).toEqual(["kesin", [0, "madde_belirsiz", ["5"]], [1, "madde_belirsiz", ["5"]], [2, "madde", ["5"]]]);
  });
});

describe("madde yazımı var olan adres çözücüyle aynıdır", () => {
  test.each([
    ["ek-m1", "ek 1"],
    ["gecici-m11", "geçici 11"],
    ["m6-a", "6/A"],
    ["mukerrer-m20", "mükerrer 20"],
    ["mukerrer-m20-b", "mükerrer 20/B"],
    ["ek-gecici-m2", "ek geçici 2"],
    ["m9/f2", "9"],
    ["m9/f2/b-c", "9"],
    // adres I ile İ'yi, muvakkat ile geçiciyi ayıramaz (`maddeNoAyni`)
    ["m309-i", "309/İ"],
    ["gecici-m3", "muvakkat 3"],
  ])("%s ↔ %s", (adres, madde) => {
    expect(ozet(kanunda("tr://kanun/193", ["1", madde]), izle(`tr://kanun/193/${adres}`))).toEqual(["kesin", [0, "madde", [madde]]]);
  });
  test("önekli madde düz maddeyle karışmaz", () => {
    expect(ozet(kanunda("tr://kanun/193", ["geçici 11"]), izle("tr://kanun/193/m11", "tr://kanun/193/ek-m11"))).toEqual(["olasi", [0, "baska_madde", ["geçici 11"]], [1, "baska_madde", ["geçici 11"]]]);
  });
  test("aynı numaralı KHK ile kanun ayrıdır; numaradaki baştaki sıfır fark sayılmaz", () => {
    expect(ozet(kanunda("tr://khk/375", ["1"]), izle("tr://kanun/375"))).toBeNull();
    expect(ozet(kanunda("tr://kanun/6698", ["1"]), izle("tr://kanun/06698"))).toEqual(["kesin", [0, "kanun", ["1"]]]);
  });
});

describe("okunamayan yan eşleşmeyi düşürmez", () => {
  test("maddeye abone, olayın maddesi anlaşılamadı: kesin, madde_belirsiz", () => {
    expect(ozet(kanunda(KVKK, null), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde_belirsiz", null]]);
    expect(ozet(kanunda(KVKK, []), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde_belirsiz", null]]);
  });
  test("madde numarası çözücünün tanımadığı biçimdeyse başka madde sanılmaz", () => {
    expect(ozet(kanunda(KVKK, ["8 ila 10"]), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde_belirsiz", null]]);
  });
  test("adres yok, ad var: kanun adıyla eşleşir (abonelikte ad yazmasa da)", () => {
    const o = (maddeler: string[] | null) => olay({ etkilenenler: [etkilenen({ ad: "Kişisel Verilerin Korunması Kanunu", maddeler })] });
    expect(ozet(o(null), izle(KVKK))).toEqual(["kesin", [0, "ad", null]]);
    expect(ozet(o(["9"]), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde", ["9"]]]);
    expect(ozet(o(["12"]), izle(`${KVKK}/m9`))).toEqual(["olasi", [0, "baska_madde", ["12"]]]);
    expect(ozet(o(null), izle(`${KVKK}/m9`))).toEqual(["kesin", [0, "madde_belirsiz", null]]);
    expect(ozet(o(null), abone({ takip: [{ ad: "KİŞİSEL VERİLERİN KORUNMASI KANUNU" }] }))).toEqual(["kesin", [0, "ad", null]]);
    expect(ozet(o(null), izle("tr://kanun/6502"))).toBeNull();
  });
  test("abonelikte yalnız ad, olayda yalnız numara: bilinen kanunda eşleşir", () => {
    expect(ozet(kanunda(KVKK, ["9"]), abone({ takip: [{ ad: "Kişisel Verilerin Korunması Kanunu" }] }))).toEqual(["kesin", [0, "ad", ["9"]]]);
    expect(ozet(kanunda(KVKK, ["9"]), abone({ takip: [{ ad: "6698 sayılı Kanun" }] }))).toEqual(["kesin", [0, "kanun", ["9"]]]);
  });
  test("aynı kanun olup olmadığı anlaşılamıyorsa olası, konu", () => {
    const o = (ad: string) => olay({ etkilenenler: [etkilenen({ ad, maddeler: ["9"] })] });
    expect(ozet(o("Sentetik Depolama Kanunu"), izle("tr://kanun/7223"))).toEqual(["olasi", [0, "konu", null]]); // izlenen kanunun adı bilinmiyor
    expect(ozet(o("Borçlar Kanunu"), izle("tr://kanun/6098"))).toEqual(["olasi", [0, "konu", null]]);
    expect(ozet(o("İş Kanunu"), izle("tr://kanun/1475/m14"))).toEqual(["olasi", [0, "konu", null]]);
    expect(ozet(o("Türk Ceza Kanunu"), izle("tr://kanun/7223"))).toBeNull(); // adın sahibi bilinen başka kanun
    expect(ozet(o("Sentetik Depolama Yönetmeliği"), izle("tr://kanun/7223"))).toBeNull();
  });
  test("seri numarası bir yanda yazıyor, öbüründe yazmıyorsa olası; ikisinde de farklıysa ayrı tebliğdir", () => {
    const o = olay({ tur: "teblig", baslik: "Sentetik Vergi Genel Tebliği (Sıra No: 575)" });
    const ad = (a: string) => abone({ takip: [{ ad: a }] });
    expect(ozet(o, ad("Sentetik Vergi Genel Tebliği (Sıra No: 575)"))).toEqual(["kesin", [0, "ad", null]]);
    expect(ozet(o, ad("Sentetik Vergi Genel Tebliği"))).toEqual(["olasi", [0, "konu", null]]);
    expect(ozet(o, ad("Sentetik Vergi Genel Tebliği (Sıra No: 474)"))).toBeNull();
    const karar = olay({ tur: "cb_karari", baslik: "Bazı Kararlarda Değişiklik", etkilenenler: [etkilenen({ ad: "3350 sayılı Karar", maddeler: ["2"] })] });
    expect(ozet(karar, ad("3350 sayılı Karar"))).toEqual(["kesin", [0, "ad", ["2"]]]);
    expect(ozet(karar, ad("9903 sayılı Karar"))).toBeNull();
  });
  test("başlıkta izlenen ad geçiyor: en az olası, konu", () => {
    const baslik = "Sentetik Kargo Yönetmeliğinin Uygulanmasına İlişkin Karar";
    const a = abone({ takip: [{ adres: "tr://yonetmelik/20237", ad: "Sentetik Kargo Yönetmeliği" }] });
    expect(ozet(olay({ tur: "cb_karari", baslik, bilinmeyenler: ["metin"] }), a)).toEqual(["olasi", [0, "konu", null]]);
    expect(ozet(olay({ tur: "cb_karari", baslik }), a)).toEqual(["olasi", [0, "konu", null]]); // metin okunsa da: üretici izlenen düzenlemeyi yazmamış olabilir
    expect(ozet(olay({ tur: "aym_iptal", baslik: "Anayasa Mahkemesinin 28/7/2026 Tarihli ve E: 2025/254, K: 2026/178 Sayılı Kararı", bilinmeyenler: ["duzenleme"] }), izle("tr://kanun/2709"))).toBeNull();
  });
  test("hangi düzenleme olduğu okunamadı: null, ama okunamadiMi söyler", () => {
    const o = olay({ tur: "aym_iptal", baslik: "Anayasa Mahkemesinin 28/7/2026 Tarihli ve E: 2025/254, K: 2026/178 Sayılı Kararı", etkilenenler: [etkilenen({ islem: "iptal" })] });
    expect(esles(o, abone({ takip: [{ adres: KVKK }], konular: ["kişisel veri"], kurullar: ["Kişisel Verileri Koruma Kurulu"] }))).toBeNull();
    expect(okunamadiMi(o)).toBe(true);
  });
  test("hangi kanunun iptal edildiği iki yoruma açıksa hiçbirine kesin haber gitmez, haftalık listeye düşer; açıksa izleyenine gider", () => {
    const iptal = (sinir: string): Olay => {
      const metin = ["ANAYASA MAHKEMESİ KARARI", "Esas Sayısı : 2025/901", "Karar Sayısı : 2026/902", "Karar Tarihi : 16/7/2026", "V. HÜKÜM", `A. 7600 sayılı Kanun’un 4. maddesinin Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE, 7082 sayılı Kanun’un 5. maddesinde öngörülen sürenin, 5271 sayılı Kanun’un 100. ${sinir} yönünden Anayasa’ya aykırı olduğuna ve İPTALİNE,`, "16/7/2026 tarihinde OYBİRLİĞİYLE karar verildi."].join("\n");
      return olayKur({ gun: "2026-12-10", mukerrer: null, sira: 4, baslik: "Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2025/901, K: 2026/902 Sayılı Kararı", resmi_link: "https://ornek.invalid/4.htm", kaynak_kalemi: null }, metin, "aym")!;
    };
    const kuskulu = iptal("maddesinde öngörülen sürenin aşılması");
    for (const adres of ["tr://kanun/7082/m5", "tr://kanun/7600/m30", "tr://kanun/5271/m100"]) expect(esles(kuskulu, izle(adres)), adres).toBeNull();
    expect(okunamadiMi(kuskulu)).toBe(true);
    const acik = iptal("maddesi");
    expect(ozet(acik, izle("tr://kanun/7082/m5"))).toEqual(["kesin", [0, "madde", ["5"]]]);
    for (const adres of ["tr://kanun/7600/m30", "tr://kanun/5271/m100"]) expect(esles(acik, izle(adres)), adres).toBeNull();
  });
  test("okunamadiMi", () => {
    expect(okunamadiMi(olay({ bilinmeyenler: ["metin"], etkilenenler: [etkilenen({ adres: KVKK })] }))).toBe(true);
    expect(okunamadiMi(olay({ bilinmeyenler: ["duzenleme"] }))).toBe(true);
    expect(okunamadiMi(olay({ etkilenenler: [etkilenen({ adres: KVKK }), etkilenen({ ad: " " })] }))).toBe(true);
    expect(okunamadiMi(olay({ etkilenenler: [etkilenen({ ad: "Yönetmelik" })] }))).toBe(true); // türü var, adı yok
    expect(okunamadiMi(olay({ etkilenenler: [] }))).toBe(true); // değişiklik kanunu, değiştirdiği yok: bilinmeyenlere yazılmamış olsa da
    expect(okunamadiMi(kanunda(KVKK, null))).toBe(false);
    expect(okunamadiMi(olay({ bilinmeyenler: ["madde", "yururluk"], etkilenenler: [etkilenen({ adres: KVKK })] }))).toBe(false);
    expect(okunamadiMi(olay({ tur: "yeni_kanun", baslik: "7602 Sentetik Kanun" }))).toBe(false);
    expect(okunamadiMi(olay({ tur: "yonetmelik", etkilenenler: [etkilenen({ adres: KVKK, iliski: "dayanak" })] }))).toBe(false);
  });
});

describe("başlıkla eşleşme", () => {
  const ad = (a: string) => abone({ takip: [{ adres: "tr://yonetmelik/20237", ad: a }] });
  test.each([
    ["Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "Sentetik Kargo Yönetmeliği"],
    ["Sentetik Kargo Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Sentetik Kargo Yönetmeliği"],
    ["Sentetik Kargo Yönetmeliği", "Sentetik Kargo Yönetmeliği"],
    // `degisiklikTemeli` «Hakkında Yönetmelik»i «Hakkında Yönetmeliği» yapar
    ["Kargo Takibi Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "Kargo Takibi Hakkında Yönetmelik"],
    ["Kargo Takibi Hakkında Yönetmeliğin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Kargo Takibi Hakkında Yönetmelik"],
    ["Sentetik Hizmet Tebliğinin Yürürlükten Kaldırılmasına İlişkin Tebliğ", "Sentetik Hizmet Tebliği"],
    ["7601 Sentetik Depolama Kanununda Değişiklik Yapılmasına Dair Kanun", "Sentetik Depolama Kanunu"],
    ["5651  Sayılı Kanun Kapsamında Sentetik Kargo Yönetmeliği", "5651 sayılı Kanun Kapsamında Sentetik Kargo Yönetmeliği"],
  ])("«%s» → %s", (baslik, a) => {
    expect(ozet(olay({ tur: "yonetmelik", baslik }), ad(a))).toEqual(["kesin", [0, "ad", null]]);
  });
  test("başlık, metinden okunan maddeyi belirsizleştirmez", () => {
    const baslik = "Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
    const a = abone({ takip: [{ adres: "tr://yonetmelik/20237/m9", ad: "Sentetik Kargo Yönetmeliği" }] });
    expect(ozet(olay({ baslik, etkilenenler: [etkilenen({ ad: "Sentetik Kargo Yönetmeliği", maddeler: ["4"] })] }), a)).toEqual(["olasi", [0, "baska_madde", ["4"]]]);
    expect(ozet(olay({ baslik }), a)).toEqual(["kesin", [0, "madde_belirsiz", null]]);
  });
  test("izlenen kanunun kendisi yayımlandı: kesin, kanun", () => {
    const o = olay({ tur: "yeni_kanun", baslik: "7602 Sentetik Depolama Kanunu", degistiren: { tur: "kanun", no: "7602" } });
    expect(ozet(o, izle("tr://kanun/7602", "tr://kanun/7602/m4", "tr://khk/7602"))).toEqual(["kesin", [0, "kanun", null], [1, "kanun", null]]);
  });
});

describe("izlenen ad ile gazetenin yazdığı ad", () => {
  const YON = "tr://yonetmelik/20237";
  const TEB = "tr://teblig/33500";
  const degisiklik = (ad: string, no = "") => `${ad} Değişiklik Yapılmasına Dair Tebliğ${no}`;
  type Beklenen = "kesin" | "olasi" | null;
  /** [abonelik satırı, başlık, metinden okunan kayıtlar, beklenen satır] */
  const dene = (takip: SunucuAboneligi["takip"][number], baslik: string, kayitlar: Partial<Etkilenen>[], o: Ozel = {}) => ozet(olay({ tur: "teblig", baslik, etkilenenler: kayitlar.map(etkilenen), ...o }), abone({ takip: [takip] }));

  describe("başlığın değiştirdiği düzenleme her tür sözünde ve ayraçtan sonra da okunur", () => {
    test.each([
      ["Sentetik Destekler Hakkında Kararda Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 10999)", "Sentetik Destekler Hakkında Karar"],
      ["Sentetik İthalat Rejimi Kararında Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 10999)", "Sentetik İthalat Rejimi Kararı"],
      ["Sentetik Teşkilat Hakkında Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 192)", "Sentetik Teşkilat Hakkında Cumhurbaşkanlığı Kararnamesi"],
      ["Sentetik Depolama Tüzüğünün Yürürlükten Kaldırılmasına Dair Karar (Karar Sayısı: 10568)", "Sentetik Depolama Tüzüğü"],
      ["Sentetik Pay Tebliği (VII-128.1)’nde Değişiklik Yapılmasına Dair Tebliğ (VII-128.1.g)", "Sentetik Pay Tebliği (VII-128.1)"],
      ["Sentetik Ürün Tebliği (Tebliğ No: 2019/15)’nin Yürürlükten Kaldırılmasına Dair Tebliğ (Tebliğ No: 2026/40)", "Sentetik Ürün Tebliği (Tebliğ No: 2019/15)"],
      ["Sentetik Ekipman Yönetmeliği (2014/35/AB)'nde Değişiklik Yapılmasına Dair Yönetmelik", "Sentetik Ekipman Yönetmeliği (2014/35/AB)"],
      ["“Sentetik Kargo Yönetmeliği”nde Değişiklik Yapılması Hakkında Yönetmelik", "Sentetik Kargo Yönetmeliği"],
      ["Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına İlişkin Yönetmelik", "Sentetik Kargo Yönetmeliği"],
      ["Sentetik Kargo Hakkında Genelgede Değişiklik Yapılmasına Dair Genelge", "Sentetik Kargo Hakkında Genelge"],
      ["2026 Yılı Sentetik Programının Uygulanmasına Dair Kararda Değişiklik Yapılmasına Dair Karar", "2026 Yılı Sentetik Programının Uygulanmasına Dair Karar"],
      ["Sentetik Belge (e-Belge) Tebliği (Sıra No: 7)’nde Değişiklik Yapılmasına Dair Tebliğ", "Sentetik Belge (e-Belge) Tebliği (Sıra No: 7)"],
      ["Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
      ["Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına ve Sentetik Depo Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik", "Sentetik Kargo Yönetmeliği"],
      ["–– 7601 Sentetik Kargo Kanununun Yürürlükten Kaldırılması Hakkında Kanun", "Sentetik Kargo Kanunu"],
    ])("«%s» → %s", (baslik, ad) => {
      expect(dene({ adres: YON, ad }, baslik, [])).toEqual(["kesin", [0, "ad", null]]);
      expect(dene({ adres: YON, ad }, baslik, [{ ad: "9999 sayılı Bakanlar Kurulu Kararı", maddeler: ["5"] }])).toEqual(["kesin", [0, "ad", null]]); // üretici başka ad yazmış
    });
    test("tablodaki kanun «Yapılması Hakkında» başlığından da kesindir; çoğul başlık tek düzenleme sayılmaz", () => {
      expect(dene({ adres: "tr://kanun/6102" }, "Türk Ticaret Kanununda Değişiklik Yapılması Hakkında Kanun", [])).toEqual(["kesin", [0, "ad", null]]);
      expect(dene({ adres: "tr://kanun/2709" }, "7588 Türkiye Cumhuriyeti Anayasasında Değişiklik Yapılması Hakkında Kanun", [])).toEqual(["kesin", [0, "ad", null]]);
      expect(dene({ adres: "tr://kanun/6102" }, "Türk Ticaret Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", [])).toEqual(["olasi", [0, "konu", null]]);
    });
    test("numarasıyla değiştirilen kanun, KHK ve CBK", () => {
      expect(dene({ adres: "tr://cbk/1", ad: "Sentetik Teşkilat Hakkında Cumhurbaşkanlığı Kararnamesi" }, "1 Sayılı Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi", [])).toEqual(["kesin", [0, "madde_belirsiz", null]]);
      expect(dene({ adres: "tr://kanun/375" }, "375 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun", [])).toBeNull();
    });
    test("metin okunamadı, izlenen kanunun adı bilinmiyor: olası; metin okunduysa ya da adın sahibi başka kanunsa değil", () => {
      const baslik = "7601 Kamu İhale Kanununda Değişiklik Yapılmasına Dair Kanun";
      expect(dene({ adres: "tr://kanun/4734" }, baslik, [], { bilinmeyenler: ["metin"] })).toEqual(["olasi", [0, "konu", null]]);
      expect(dene({ adres: "tr://kanun/7223" }, baslik, [{ adres: "tr://kanun/4734", maddeler: ["3"] }])).toBeNull();
      expect(dene({ adres: "tr://kanun/4734" }, "Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun", [], { bilinmeyenler: ["metin"] })).toBeNull();
    });
  });

  describe("ad ya da numara başlıkta geçiyorsa haber düşmez", () => {
    test.each<[SunucuAboneligi["takip"][number], string, Beklenen]>([
      [{ adres: "tr://kanun/4760" }, "Özel Tüketim Vergisi Kanununa Ekli (I) Sayılı Listede Yer Alan Mallara İlişkin Karar (Karar Sayısı: 10800)", "olasi"],
      [{ adres: "tr://kanun/4734" }, "4734 Sayılı Kamu İhale Kanununun 3 üncü Maddesinin Uygulanmasına İlişkin Karar", "olasi"], // adı bilinmiyor, numarası yazılı
      [{ adres: "tr://kanun/399" }, "399 Sayılı Kanun Hükmünde Kararnamenin Eki Cetvelin Uygulanmasına İlişkin Karar", null],
      [{ adres: "tr://khk/399", ad: "399 sayılı Kanun Hükmünde Kararname" }, "399 Sayılı Kanun Hükmünde Kararnamenin Eki Cetvelin Uygulanmasına İlişkin Karar", "olasi"],
      [{ adres: "tr://kanun/213" }, "Vergi Usul Kanunu Genel Tebliği (Sıra No: 600)", "olasi"],
      [{ ad: "Sentetik İthalat Rejimi Kararı" }, "Sentetik İthalat Rejimi Kararına Ek Karar (Karar Sayısı: 10567)", "olasi"],
      [{ adres: TEB, ad: "Sentetik Genel Tebliği (Sıra No: 509)" }, "Sentetik Genel Tebliği (Sıra No: 509)’nin Bazı Maddelerinin Değiştirilmesi Hakkında Tebliğ", "olasi"],
      [{ adres: TEB, ad: "Sentetik Genel Tebliği (Sıra No: 474)" }, "Sentetik Genel Tebliği (Sıra No: 575)’nin Bazı Maddelerinin Değiştirilmesi Hakkında Tebliğ", null],
      [{ adres: TEB, ad: "Sentetik Genel Tebliği (Sıra No: 474)" }, "Sentetik Genel Tebliği (Sıra No: 575)", null],
      [{ adres: "tr://kanun/4857" }, "Sentetik Su İşleri Kanununun Uygulanmasına İlişkin Karar", null], // «işleri» «iş» değildir
      [{ adres: "tr://kanun/4857" }, "İş Kanununun Uygulanmasına İlişkin Karar", "olasi"],
      [{ adres: TEB, ad: "Sentetik Belge (e-Belge) Uygulama Tebliği" }, "Sentetik Belge (e-Belge) Uygulama Tebliğinin Uygulanmasına İlişkin Karar", "olasi"],
      [{ adres: YON, ad: "Sentetik Kargo Yönetmeliği" }, "Sentetik Kargo Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "olasi"], // değişen, değişikliğin kendisidir
    ])("%j / «%s» → %s", (takip, baslik, beklenen) => {
      for (const bilinmeyenler of [[], ["metin"]] satisfies Olay["bilinmeyenler"][]) expect(dene(takip, baslik, [], { bilinmeyenler })).toEqual(beklenen === null ? null : [beklenen, [0, "konu", null]]);
    });
  });

  describe("tebliğin ve kararın numarası karşılaştırılır, etiketi değil", () => {
    test.each<[string, string, Beklenen]>([
      ["Sentetik Genel Tebliği (Sıra No: 311)", "Sentetik Genel Tebliği (Seri No: 311)", "kesin"],
      ["Sentetik Genel Tebliği (No: 509)", "Sentetik Genel Tebliği (Sıra No: 509)", "kesin"],
      ["509 Sıra No.lu Sentetik Genel Tebliği", "Sentetik Genel Tebliği (Sıra No: 509)", "kesin"],
      ["509 Sıra No’lu Sentetik Genel Tebliği", "Sentetik Genel Tebliği (Sıra No: 509)", "kesin"],
      ["213 sayılı Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)", "kesin"],
      ["Sentetik Gözetim Tebliği (Tebliğ No: 2004/1)", "Sentetik Gözetim Tebliği (No: 2004/1)", "kesin"],
      ["2004/1 sayılı Sentetik Gözetim Tebliği", "Sentetik Gözetim Tebliği (No: 2004/1)", "kesin"],
      ["Sentetik Destekler Hakkında Karar (Karar Sayısı: 9903)", "9903 sayılı Sentetik Destekler Hakkında Karar", "kesin"],
      ["Sentetik Destekler Hakkında Karar (Karar Sayısı: 9903)", "9903 sayılı Cumhurbaşkanı Kararı", "kesin"], // üretici kararı koyan kararın numarasını yazar
      ["Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar", "32 sayılı Karar", "kesin"],
      ["Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar (Karar Sayısı: 89/14391)", "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karar", "kesin"],
      ["Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar (Karar Sayısı: 89/14391)", "89/14391 sayılı Bakanlar Kurulu Kararı", "kesin"],
      ["Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar", "Türk Parası Kıymetini Koruma Hakkında 30 sayılı Karar", null],
      ["Sentetik Tahsilat Tebliği (Seri: A Sıra No: 1)", "Sentetik Tahsilat Tebliği (Seri: B Sıra No: 1)", null],
      ["Sentetik Destekler Hakkında Karar (Karar Sayısı: 9903)", "9904 sayılı Cumhurbaşkanı Kararı", null],
      ["Sentetik Destekler Hakkında Karar (Karar Sayısı: 9903)", "29/5/2025 tarihli ve 9903 sayılı Cumhurbaşkanı Kararı", "kesin"],
      ["Sentetik Destekler Hakkında 9903 sayılı Cumhurbaşkanı Kararı", "9903 sayılı Cumhurbaşkanı Kararı", "kesin"],
      ["Sentetik Genel Tebliği Sıra No: 509", "Sentetik Genel Tebliği (Sıra No: 509)", "kesin"], // ayraçsız
      ["509 sira no.lu Sentetik Genel Tebliği", "Sentetik Genel Tebliği (Sıra No: 509)", "kesin"],
      ["4734 sayılı Sentetik İhale Kanununa Göre Sentetik Tebliği (No: 5)", "Sentetik İhale Kanununa Göre Sentetik Tebliği (No: 5)", "kesin"], // baştaki, anılan kanunun
      ["4734 sayılı Sentetik İhale Kanununa Göre Sentetik Tebliği", "Sentetik İhale Kanununa Göre Sentetik Tebliği", "kesin"],
      ["Sentetik Destekler Hakkında Karar (Karar Sayısı: 1412)", "1412 sayılı Cumhurbaşkanı Kararı", "kesin"], // eski bir kanunun da numarası
      ["32 sayılı Karara İlişkin Tebliğ", "Karara İlişkin Tebliğ (Tebliğ No: 32)", "olasi"], // baştaki, kararın
      ["213 sayılı Vergi Usul Kanunu Genel Tebliği", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "olasi"], // baştaki, kanunun
      ["5 no'lu Sentetik Yönetmeliği", "Sentetik Yönetmeliği (No: 5)", "kesin"], // no'lu numara kanunun olmaz
      ["32 sayılı Karara İlişkin Tebliğ", "2012/3305 sayılı Karara İlişkin Tebliğ", null],
      ["Sentetik Genel Tebliği (Sıra No: 509)", "509 sayılı Tebliğ", "olasi"], // sıra numarası yalnız kendi dizisinde tektir
      ["Sentetik Genel Tebliği (Sıra No: 311)", "Sentetik Genel Tebliği (Seri No: 312)", null],
      ["Sentetik Ekipman Yönetmeliği (2014/35/AB)", "Sentetik Ekipman Yönetmeliği", "olasi"],
    ])("%s / %s → %s", (ad, yazilan, beklenen) => {
      const r = dene({ adres: TEB, ad }, "Bazı Tebliğlerde Değişiklik Yapılmasına Dair Tebliğ", [{ ad: yazilan, maddeler: ["4"] }]);
      expect(r).toEqual(beklenen === null ? null : beklenen === "kesin" ? ["kesin", [0, "ad", ["4"]]] : ["olasi", [0, "konu", null]]);
    });
    test("yönetmeliğin adının başındaki kanun numarası bir yanda eksik olabilir; iki yanda ayrıysa ayrı yönetmeliktir", () => {
      const ad = (no: string) => `${no}Sentetik Kanunun 3 üncü Maddesinin (g) Bendi Kapsamında Yapılacak Alımlara İlişkin Yönetmelik`;
      const baslik = "Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik";
      expect(dene({ adres: YON, ad: ad("4734 Sayılı ") }, baslik, [{ ad: ad(""), maddeler: ["5"] }])).toEqual(["kesin", [0, "ad", ["5"]]]);
      expect(dene({ adres: YON, ad: ad("") }, baslik, [{ ad: ad("4734 sayılı "), maddeler: ["5"] }])).toEqual(["kesin", [0, "ad", ["5"]]]);
      expect(dene({ adres: YON, ad: ad("4734 sayılı ") }, baslik, [{ ad: ad("4735 sayılı "), maddeler: ["5"] }])).toBeNull();
      const [tam] = [ad("4734 Sayılı ")];
      expect(dene({ adres: YON, ad: ad("4734 sayılı ") }, tam.replace(/Yönetmelik$/, "Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik"), [])).toEqual(["kesin", [0, "ad", null]]);
    });
  });

  describe("yazım farkı ayrı ad değildir", () => {
    test.each([
      ["Türkçe harfsiz", "Sentetik Sozlesmeler Yonetmeligi", "Sentetik Sözleşmeler Yönetmeliği"],
      ["kesme", "Sentetik Bankası'nın İşlemleri Hakkında Yönetmelik", "Sentetik Bankasının İşlemleri Hakkında Yönetmelik"],
      ["yumuşak tire", "Sentetik Sözleşmeler Yönetmeliği", "Sentetik Söz\u00adleşmeler Yönetmeliği"],
      ["sıfır genişlik", "Sentetik Sözleşmeler Yönetmeliği", "Sentetik\u200b Sözleşmeler Yönetmeliği"],
      ["ayrışık harf", "Sentetik Sözleşmeler Yönetmeliği", "Sentetik Sözleşmeler Yönetmeliği".normalize("NFD")],
    ])("%s", (_, ad, yazilan) => {
      expect(dene({ adres: YON, ad }, yazilan, [])).toEqual(["kesin", [0, "ad", null]]);
      expect(dene({ adres: YON, ad }, "Bazı Yönetmelikler", [{ ad: yazilan, maddeler: ["2"] }])).toEqual(["kesin", [0, "ad", ["2"]]]);
    });
    test("yumuşak tireli başlıkta konu ve kurul da bulunur", () => {
      const o = olay({ tur: "kurul_karari", baslik: "Kişi\u00adsel Verileri Koruma Kuru\u00adlunun 10/12/2026 Tarihli ve 2026/2500 Sayılı Kararı" });
      expect(ozet(o, abone({ konular: ["kişisel veri"], kurullar: ["Kişisel Verileri Koruma Kurulu"] }))).toEqual(["kesin", [null, "kurul", null], [null, "konu", null]]);
    });
  });

  test("kanun numarasıyla, kısaltmasıyla ya da maddesiyle yazılmış ad da eşleşir (denetim bunları adrese çevirtir)", () => {
    for (const ad of ["6698 sayılı KVKK", "Kişisel Verilerin Korunması Kanunu (6698)", "Kişisel Verilerin Korunması Kanunu (KVKK)", "6698 sayılı Kanun m. 9", "KVKK"]) {
      expect([ad, dene({ ad }, "Bazı Kanunlarda Değişiklik", [{ adres: KVKK, maddeler: ["9"] }])?.[0]]).toEqual([ad, "kesin"]);
    }
    // Adı başka kanunun numarasıyla başlayan kanun o kanun değildir.
    expect(dene({ adres: "tr://kanun/5237" }, "Bazı Kanunlarda Değişiklik", [{ ad: "5237 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun", maddeler: ["3"] }])?.[0]).not.toBe("kesin");
  });
});

describe("harfli madde ve ek cetvel", () => {
  test("adres Ç, Ğ, Ö, Ş, Ü harfini katlanmış yazar", () => {
    for (const [adres, madde] of [["m8-c", "8/Ç"], ["m8-c", "8/C"], ["m8-g", "8/Ğ"], ["m8-o", "8/Ö"], ["m8-s", "8/Ş"], ["ek-m8-u", "ek 8/Ü"]] as const) {
      expect(ozet(kanunda("tr://kanun/5809", ["1", madde]), izle(`tr://kanun/5809/${adres}`))).toEqual(["kesin", [0, "madde", [madde]]]);
    }
    expect(ozet(kanunda("tr://kanun/5809", ["8/D"]), izle("tr://kanun/5809/m8-c"))).toEqual(["olasi", [0, "baska_madde", ["8/D"]]]);
    expect(ozet(kanunda("tr://kanun/5809", ["8-ç", "Ek Madde 2"]), izle("tr://kanun/5809"))).toEqual(["kesin", [0, "kanun", ["8/Ç", "ek 2"]]]); // hep aynı yazım: şemanın kalıbı
  });
  // "ek cetvel" okunmuş bir değerdir: maddesi anlaşılamamış sayılmaz, hiçbir maddeyle de aynı değildir.
  test.each<[string, (string[] | null)[], unknown]>([
    ["", [["ek cetvel"]], ["kesin", [0, "kanun", ["ek cetvel"]]]],
    ["", [["7"], ["ek cetvel"]], ["kesin", [0, "kanun", ["7", "ek cetvel"]]]],
    ["/m9", [["ek cetvel"]], ["olasi", [0, "baska_madde", ["ek cetvel"]]]],
    ["/m9", [["7"], ["ek cetvel"]], ["olasi", [0, "baska_madde", ["7", "ek cetvel"]]]],
    ["/m9", [["7", "ek cetvel"]], ["olasi", [0, "baska_madde", ["7", "ek cetvel"]]]],
    ["/m9", [["9"], ["ek cetvel"]], ["kesin", [0, "madde", ["9"]]]],
    ["/ek-m1", [["ek cetvel"]], ["olasi", [0, "baska_madde", ["ek cetvel"]]]],
    ["/m9", [["8 ila 10", "ek cetvel"]], ["kesin", [0, "madde_belirsiz", ["ek cetvel"]]]],
    ["/m9", [["8 ila 10"]], ["kesin", [0, "madde_belirsiz", null]]],
    ["", [["?"]], ["kesin", [0, "madde_belirsiz", null]]],
    ["/m9", [null], ["kesin", [0, "madde_belirsiz", null]]],
  ])("tr://kanun/4760%s ↔ %j", (madde, kayitlar, beklenen) => {
    expect(ozet(olay({ etkilenenler: kayitlar.map((maddeler) => etkilenen({ adres: "tr://kanun/4760", maddeler })) }), izle(`tr://kanun/4760${madde}`))).toEqual(beklenen);
  });
});

describe("konu", () => {
  const konu = (baslik: string, k: string) => ozet(olay({ tur: "teblig", baslik }), abone({ konular: [k] })) !== null;
  test.each([
    ["Kişisel Verilerin Korunmasına Dair Tebliğ", "kişisel veri", true],
    ["KİŞİSEL VERİLERİN SİLİNMESİ HAKKINDA YÖNETMELİK", "Kişisel Veri", true],
    ["Kişisel Sağlık Verileri Hakkında Yönetmelik", "kişisel veri", true],
    ["Elektronik Ticaretin Düzenlenmesi Hakkında Kanun", "elektronik ticaret", true],
    ["Kredi Kartları Azami Faiz Oranları Hakkında Tebliğ", "kredi kartı", true],
    ["Taksitli Satış Sözleşmeleri (Elektronik Ticaret) Tebliği", "elektronik ticaret", true],
    ["Reklamcılık Hizmetleri Tebliği", "reklam", true],
    ["Ticaret Bakanlığı Elektronik Belge Yönetmeliği", "elektronik ticaret", false], // sıra başka
    ["Elektronik Haberleşme Cihazlarının İthalatı ve İç Ticaret Tebliği", "elektronik ticaret", false], // araları uzak
    ["İşletme Kayıtları ve Sağlık Tebliği", "iş sağlığı", false], // kısa sözcük baştan uymaz
    ["Kişisel Verilerin Korunmasına Dair Tebliğ", "veri", false],
    ["Kişisel Verilerin Korunmasına Dair Tebliğ", "", false],
    ["Kişisel Verilerin Korunmasına Dair Tebliğ", " – ", false],
    ["Elektronik Ticaret Aracı Hizmet Sağlayıcılar Hakkında Yönetmelik", "e-ticaret", true],
    ["E-Fatura Uygulaması Hakkında Tebliğ", "elektronik fatura", true],
    ["Motorlu Araçların Kiralanması Hakkında Yönetmelik", "araç kiralama", true],
    ["Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Yönetmelik", "yurt dışına aktarım", true],
    ["Yapay Zekâ Sistemlerine İlişkin Kanun", "yapay zekâ (AI)", true],
    ["Ödeme Hizmetleri Hakkında Yönetmelik", "odeme hizmeti", true], // Türkçe harfsiz
    ["Kalite Yönetmeliği", "kalite yönetim", false], // «yönetmelik» «yönetim» değildir
    ["Sentetik Balıkçılık Yönetmeliği", "yönetmelik", false],
    ["Sentetik Balıkçılık Hakkında Yönetmelik", "hakkında", false],
    ["Sentetik Balıkçılık Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "değişiklik yapılması", false],
  ])("«%s» / «%s» → %s", (baslik, k, beklenen) => {
    expect(konu(baslik, k)).toBe(beklenen);
  });
});

describe("kurul", () => {
  const kurul = (baslik: string, k: string, tur: Olay["tur"] = "kurul_karari") => ozet(olay({ tur, baslik }), abone({ kurullar: [k] })) !== null;
  test("ad ekli yazılsa da, «Kurumu» denmiş olsa da tutar; başka kurul tutmaz", () => {
    expect(kurul("Enerji Piyasası Düzenleme Kurulunun 03/12/2026 Tarihli ve 15089, 15090 Sayılı Kararları", "Enerji Piyasası Düzenleme Kurulu")).toBe(true);
    expect(kurul("Enerji Piyasası Düzenleme Kurumundan: Kurul Kararı", "Enerji Piyasası Düzenleme Kurulu")).toBe(true);
    expect(kurul("Enerji Piyasası Düzenleme Kurulu Kararı", "Enerji Piyasası Düzenleme Kurumu")).toBe(true);
    expect(kurul("Sentetik Piyasası Düzenleme Kurulu Kararı", "Enerji Piyasası Düzenleme Kurulu")).toBe(false);
    expect(kurul("Rekabet Kurulu Kararı", "Kurul")).toBe(false); // tek sözcük her kurula uyardı
  });
  test("bilinen kurul kısaltmasıyla, eski ya da yanlış adıyla ve T.C. ile yazılsa da tutar", () => {
    const KVK = "Kişisel Verileri Koruma Kurulunun 10/12/2026 Tarihli ve 2026/2500 Sayılı Kararı";
    for (const k of ["Kişisel Verileri Koruma Kurulu (KVKK)", "KVKK", "KVKK Kurulu", "Kişisel Verilerin Korunması Kurulu", "Kisisel Verileri Koruma Kurumu", "T.C. Kişisel Verileri Koruma Kurulu"]) expect([k, kurul(KVK, k)]).toEqual([k, true]);
    expect(kurul("Rekabet Kurulunun 05/11/2026 Tarihli ve 26-40/980 Sayılı Kararı", "T.C. Rekabet Kurulu")).toBe(true);
    expect(kurul("Rekabet Kurulunun 05/11/2026 Tarihli ve 26-40/980 Sayılı Kararı", "KVKK Kurulu")).toBe(false);
  });
  test("kurul kararı olmayan kalem kurul satırına girmez", () => {
    expect(kurul("Rekabet Kurulu Çalışma Yönetmeliği", "Rekabet Kurulu", "yonetmelik")).toBe(false);
  });
});

// --- abonelik denetimi --------------------------------------------------------------------------------------------------

const TAM: SunucuAboneligi = {
  surum: 1,
  proje: "magaza-uygulamasi",
  takip: [{ adres: `${KVKK}/m9` }, { adres: "tr://kanun/6563", ad: "Elektronik Ticaretin Düzenlenmesi Hakkında Kanun" }, { adres: "tr://yonetmelik/20237", ad: "Mesafeli Sözleşmeler Yönetmeliği" }, { ad: "Sentetik Tebliğ (No: 2026/3)" }],
  konular: ["elektronik ticaret", "kişisel veri", "reklam"],
  kurullar: ["Kişisel Verileri Koruma Kurulu"],
};
const sema = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../contract/schemas/proje-aboneligi.schema.json"), "utf-8"));
const semaKabul = new Ajv2020({ strict: true, unicodeRegExp: true }).compile(sema);

describe("aboneligiDenetle", () => {
  test("geçerli abonelik; şema da kabul eder", () => {
    expect(aboneligiDenetle(TAM)).toEqual({ gecerli: true, hatalar: [], uyarilar: [] });
    expect(semaKabul(TAM)).toBe(true);
  });

  const takip = (...t: unknown[]) => ({ ...TAM, takip: t });
  /** `sema: false`: hatayı şema da görür. `true`: yalnız denetim görür (adresin anlamı, adın içeriği). */
  test.each<[string, unknown, string[], boolean]>([
    ["nesne değil", [], ["abonelik"], false],
    ["null", null, ["abonelik"], false],
    ["sürüm", { ...TAM, surum: 2 }, ["surum"], false],
    ["proje boş", { ...TAM, proje: " " }, ["proje"], false],
    ["liste yok", { surum: 1, proje: "x", takip: TAM.takip }, ["konular", "kurullar"], false],
    ["bütün listeler boş", { ...TAM, takip: [], konular: [], kurullar: [] }, ["takip"], false],
    ["kökte tanınmayan alan", { ...TAM, yerler: ["src/a.ts"] }, ["yerler"], false],
    ["yerler", takip({ adres: KVKK, yerler: ["src/a.ts"] }), ["takip[0].yerler"], false],
    ["neden", takip({ adres: KVKK }, { adres: KVKK, neden: "x" }), ["takip[1].neden"], false],
    ["satır nesne değil", takip(KVKK), ["takip[0]"], false],
    ["boş satır", takip({}), ["takip[0]"], false],
    ["adres dizgi değil", takip({ adres: 6698 }), ["takip[0].adres"], false],
    ["büyük harfli tür", takip({ adres: "tr://Kanun/6698" }), ["takip[0].adres"], false],
    ["web adresi", takip({ adres: "https://www.mevzuat.gov.tr/6698" }), ["takip[0].adres"], false],
    ["sonda bölü", takip({ adres: `${KVKK}/` }), ["takip[0].adres"], false],
    ["izlenmeyen tür", takip({ adres: "tr://rg/2026-12-10/1" }), ["takip[0].adres"], false],
    ["mülga", takip({ adres: "tr://mulga/818" }), ["takip[0].adres"], false],
    ["yönetmelikte fıkra", takip({ adres: "tr://yonetmelik/20237/m5/f2", ad: "Mesafeli Sözleşmeler Yönetmeliği" }), ["takip[0].adres"], false],
    ["sıfırıncı madde", takip({ adres: `${KVKK}/m0` }), ["takip[0].adres"], true],
    ["sıfır numara", takip({ adres: "tr://kanun/000" }), ["takip[0].adres"], true],
    ["kanun dışı, adsız", takip({ adres: "tr://yonetmelik/20237" }), ["takip[0].ad"], false],
    ["ad boş", takip({ adres: KVKK, ad: "" }), ["takip[0].ad"], false],
    ["ad yalnız tür", takip({ ad: "Yönetmelik" }), ["takip[0].ad"], true],
    ["adresi yazılmamış, adı bilinmeyen kanun", takip({ ad: "Sentetik Depolama Kanunu" }), ["takip[0].adres"], true],
    ["adı bilinen kanun, adressiz", takip({ ad: "Kişisel Verilerin Korunması Kanunu" }), ["takip[0].adres"], true],
    ["numaralı kanun, adressiz", takip({ ad: "6698 sayılı KVKK" }, { ad: "6698 sayılı Kanun m. 9" }, { ad: "Kişisel Verilerin Korunması Kanunu (6698)" }, { ad: "KVKK" }), ["takip[0].adres", "takip[1].adres", "takip[2].adres", "takip[3].adres"], true],
    ["maddeyle biten ad", takip(...["Yönetmeliği m. 9", "Yönetmeliği md. 9/A", "Yönetmeliği madde 9/2", "Yönetmeliğinin 9 uncu maddesi", "Yönetmeliği 9. madde"].map((x) => ({ adres: "tr://yonetmelik/20237", ad: `Mesafeli Sözleşmeler ${x}` }))), [0, 1, 2, 3, 4].map((i) => `takip[${i}].ad`), true],
    ["Türkçe harfsiz ad", takip(...["Yonetmeligi", "Tebligi (Sıra No: 5)", "Karari", "Tuzugu", "Programi", "Statusu"].map((x) => ({ adres: "tr://yonetmelik/20237", ad: `Mesafeli Sozlesmeler ${x}` }))), [0, 1, 2, 3, 4, 5].map((i) => `takip[${i}].ad`), true],
    ["kendi başlığını tutmayan ad", takip({ ad: "Sentetik Not" }), ["takip[0].ad"], true],
    ["700 karakteri aşan ad", takip({ ad: `${"Sentetik ".repeat(80)}Tebliği` }), ["takip[0].ad"], false],
    ["yalnız tür ve dolgu sözünden konu", { ...TAM, konular: ["yönetmelik", "hakkında", "değişiklik yapılması", "usul ve esaslar", "Kanun (KVKK)"] }, ["konular[0]", "konular[1]", "konular[2]", "konular[3]", "konular[4]"], true],
    ["kurulun kısaltması, yanlış ve eksik adı", { ...TAM, kurullar: ["KVKK Kurulu", "Kişisel Verilerin Korunması Kurulu", "Enerji Piyasası Kurulu", "Rekabet Kurlu", "Rekabet Kurulu Başkanlığı", "Bankacılık Denetleme ve Düzenleme Kurulu"] }, [0, 1, 2, 3, 4, 5].map((i) => `kurullar[${i}]`), true],
    ["kurul olmayan ad", { ...TAM, kurullar: ["Sentetik Dernekler Birliği", "Kurul"] }, ["kurullar[0]", "kurullar[1]"], true],
    ["kısa konu", { ...TAM, konular: ["reklam", "veri"] }, ["konular[1]"], true],
    ["boş konu", { ...TAM, konular: [""] }, ["konular[0]"], false],
    ["tek satırda iki konu", { ...TAM, konular: ["kişisel veriler; mesafeli satış", "kişisel veriler\nmesafeli satış"] }, ["konular[0]", "konular[1]"], true],
    ["tek satırda iki kurul", { ...TAM, kurullar: ["Rekabet Kurulu; Reklam Kurulu", "Rekabet Kurulu\nReklam Kurulu"] }, ["kurullar[0]", "kurullar[1]"], true],
    ["tek sözcüklü kurul", { ...TAM, kurullar: ["KVKK"] }, ["kurullar[0]"], true],
    ["çok satır", takip(...Array.from({ length: 501 }, () => ({ adres: KVKK }))), ["takip"], false],
  ])("%s", (_, belge, satirlar, semadanGecer) => {
    const d = aboneligiDenetle(belge);
    expect(d.gecerli).toBe(false);
    expect(d.hatalar.map((h) => h.satir)).toEqual(satirlar);
    expect(d.hatalar.every((h) => h.neden.length > 5)).toBe(true);
    expect(semaKabul(belge)).toBe(semadanGecer);
  });

  test("sonda kalan ayraç geçer", () => {
    expect(aboneligiDenetle({ ...TAM, konular: ["elektronik ticaret;"], kurullar: ["Rekabet Kurulu; "] }).hatalar).toEqual([]);
  });

  test("hata doğrusunu söyler: kanunun adresi, kurulun resmî adı", () => {
    const nedenler = (b: unknown) => aboneligiDenetle(b).hatalar.map((h) => h.neden).join("\n");
    expect(nedenler(takip({ ad: "Kişisel Verilerin Korunması Kanunu" }))).toContain("`tr://kanun/6698`");
    expect(nedenler(takip({ ad: "4734 sayılı Kamu İhale Kanunu" }))).toContain("`tr://kanun/4734`");
    for (const k of ["KVKK", "KVKK Kurulu", "Kişisel Verilerin Korunması Kurulu", "Kişisel Veri Koruma Kurulu"]) expect(nedenler({ ...TAM, kurullar: [k] })).toContain("«Kişisel Verileri Koruma Kurulu»");
    expect(nedenler({ ...TAM, kurullar: ["Enerji Piyasası Kurulu"] })).toContain("«Enerji Piyasası Düzenleme Kurulu»");
    expect(nedenler({ ...TAM, kurullar: ["Rekabet Kurulu Başkanlığı"] })).toContain("«Rekabet Kurulu»");
    expect(nedenler(takip({ ad: "6362 sayılı SPK" }))).toContain("`tr://kanun/6362`");
  });
  test("resmî ad kısaltmasıyla, T.C. ile ve kurum adıyla geçerlidir", () => {
    const kurullar = ["Kişisel Verileri Koruma Kurulu (KVKK)", "T.C. Rekabet Kurulu", "Bilgi Teknolojileri ve İletişim Kurumu", "SERMAYE PİYASASI KURULU"];
    expect(aboneligiDenetle({ ...TAM, kurullar })).toEqual({ gecerli: true, hatalar: [], uyarilar: [] });
  });
  test("listede olmayan kurul geçerlidir; uyarı gözlem değil listeyi anlatır, satırın neyi yakalamadığını söyler", () => {
    const listesiz = ["Sentetik Orman Ürünleri Kurulu", "Reklam Kurulu", "Yüksek Hakem Kurulu", "Hazine ve Maliye Bakanlığı", "Türkiye Cumhuriyet Merkez Bankası", "Asgari Ücret Tespit Komisyonu"];
    const d = aboneligiDenetle({ ...TAM, kurullar: ["Rekabet Kurulu", ...listesiz] });
    expect(d.hatalar).toEqual([]);
    expect(d.uyarilar.map((u) => u.satir)).toEqual(listesiz.map((_, k) => `kurullar[${k + 1}]`));
    for (const { neden } of d.uyarilar) {
      expect(neden).toContain("Bu ad listemizde yok.");
      expect(neden).toContain("Kurul satırı yalnız kurul kararını yakalar; tebliğ ve yönetmelik için `takip` ya da `konular` yazın.");
      expect(neden).not.toContain("görülmedi");
    }
  });
  test("bilinen adın bütün sözlerini taşıyıp fazlası olan ad başka bir kurul olabilir: hata değil uyarı, benzeriyle", () => {
    const d = aboneligiDenetle({ ...TAM, kurullar: ["Yükseköğretim Kalite Kurulu", "Yükseköğretim Denetleme Kurulu", "Nükleer Düzenleme Danışma Kurulu", "Kamu İhale Üst Kurulu"] });
    expect(d.hatalar).toEqual([]);
    expect(d.uyarilar.map((u) => /«(.*?)»/u.exec(u.neden)?.[1])).toEqual(["Yükseköğretim Kurulu", "Yükseköğretim Kurulu", "Nükleer Düzenleme Kurulu", "Kamu İhale Kurulu"]);
  });
  test("kararla değişen esaslar, tarife, statü, program ve ilkeler de düzenleme türüdür", () => {
    for (const [ad, ekli] of [
      ["Sentetik Personel Çalıştırılmasına İlişkin Esaslar", "Sentetik Personel Çalıştırılmasına İlişkin Esaslarda"],
      ["Sentetik Uygulama Esasları", "Sentetik Uygulama Esaslarında"],
      ["Sentetik Asgari Ücret Tarifesi", "Sentetik Asgari Ücret Tarifesinde"],
      ["Sentetik Vakfı Statüsü", "Sentetik Vakfı Statüsünde"],
      ["Sentetik Destek Programı", "Sentetik Destek Programının"],
      ["Sentetik Yönetim İlkeleri", "Sentetik Yönetim İlkelerinde"],
    ] as const) {
      const a = abone({ takip: [{ ad }] });
      expect([ad, aboneligiDenetle(a)]).toEqual([ad, { gecerli: true, hatalar: [], uyarilar: [] }]);
      expect([ad, ozet(olay({ tur: "cb_karari", baslik: `${ekli} Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 10950)` }), a)]).toEqual([ad, ["kesin", [0, "ad", null]]]);
    }
    expect(aboneligiDenetle(abone({ takip: [{ ad: "Esaslar" }] })).gecerli).toBe(false);
  });
  test("numaralı düzenlemenin numarası adın neresinde yazarsa yazsın okunur; başkasının numarası onun sayılmaz", () => {
    const adresi = (ad: string) => /`(tr:[^`<]+)`/.exec(aboneligiDenetle(abone({ takip: [{ ad }] })).hatalar[0]?.neden ?? "")?.[1] ?? null;
    for (const [ad, no] of [
      ["7601 Sentetik Depolama Kanunu", "7601"], // gazete numarayı etiketsiz yazar
      ["7601 Kamu İhale Kanununda Değişiklik Yapılmasına Dair Kanun", "7601"],
      ["Kanun No: 7601 Sentetik Depolama Kanunu", "7601"],
      ["5510 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun (Kanun No: 7524)", "7524"],
      ["24/3/2016 tarihli ve 6698 sayılı Kanun", "6698"],
      ["1965 tarihli ve 2918 sayılı Kanun", "2918"],
      ["söz konusu 6698 sayılı Kanun", "6698"],
      ["anılan 4734 sayılı Kamu İhale Kanunu", "4734"],
      ["Bazı Kanunlarda Değişiklik Yapılmasına Dair 7194 sayılı Kanun", "7194"],
      ["(mülga) 1475 sayılı Kanun", "1475"],
      ["Kanun Numarası: 4734 Kamu İhale Kanunu", "4734"],
      ["Sentetik Depolama Kanunu (7601 sayılı Kanun)", "7601"],
      ["4500 sayılı 657 sayılı Kanunda Değişiklik Yapılması Hakkında Kanun", "4500"],
      ["657 sayılı ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik Yapılması Hakkında Kanun (4000)", "4000"],
      ["14/7/2023 tarihli ve 32239 sayılı Resmî Gazete'de yayımlanan 7456 sayılı Kanun", "7456"],
      ["Sentetik Depolama Kanunu (7601)", "7601"],
      ["6698 sayılı Kanun m. 9", "6698"],
      ["6698 sayılı Kişisel Verilerin Korunması Kanununun 9 uncu maddesi", "6698"],
    ] as const) expect([ad, adresi(ad)]).toEqual([ad, `tr://kanun/${no}`]);
    for (const ad of ["5510 sayılı ve 506 sayılı Sentetik Kanunlar", "5237 sayılı Türk Ceza Kanununun Sentetik Uygulaması Hakkında Kanun", "657 sayılı, 5434 sayılı Sentetik Kanunu", "Sentetik 818 sayılı Kanun ile 6098 sayılı Kanun", "2026 Yılı Sentetik Bütçe Kanunu", "Sentetik Yatırımların Teşviki ile 193 Sayılı Gelir Vergisi Kanununda Değişiklik Yapılması Hakkında Kanun", "Resmî Gazete'nin 6102 sayılı nüshasında yayımlanan Kanun"]) expect([ad, adresi(ad)]).toEqual([ad, null]);
    // Adında KHK geçen Cumhurbaşkanlığı kararnamesi KHK değildir.
    const cbk = olay({ tur: "cbk", etkilenenler: [etkilenen({ ad: "109 sayılı Bazı Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmasına Dair Cumhurbaşkanlığı Kararnamesi" })] });
    expect(ozet(cbk, abone({ takip: [{ adres: "tr://khk/109", ad: "Sentetik Kanun Hükmünde Kararname" }] }))).toBeNull();
    expect(ozet(cbk, abone({ takip: [{ adres: "tr://cbk/109", ad: "Sentetik Cumhurbaşkanlığı Kararnamesi" }] }))?.[0]).toBe("kesin");
  });
  test("tanınmayan son sözle biten ad geçerlidir, uyarısı vardır; kanunu anan ad kanun sayılmaz", () => {
    const a = abone({ takip: [{ ad: "Sentetik Uygulama Kılavuzu" }, { adres: "tr://teblig/5", ad: "Sentetik Sözleşmeler" }, { ad: "Sentetik Tebliği" }, { ad: "6698 sayılı Kanun Kapsamında Sentetik Kılavuz" }] });
    const d = aboneligiDenetle(a);
    expect([d.gecerli, d.hatalar, d.uyarilar.map((u) => u.satir)]).toEqual([true, [], ["takip[0].ad", "takip[1].ad", "takip[3].ad"]]);
    expect(ozet(olay({ tur: "teblig", baslik: "Sentetik Uygulama Kılavuzunda Değişiklik Yapılmasına Dair Tebliğ" }), a)).toEqual(["olasi", [0, "konu", null]]);
    expect(ozet(kanunda(KVKK, ["9"]), a)).toBeNull();
  });
  test("adların toplamı 100.000 karakteri aşan belge hiçbir ad çözülmeden reddedilir, hata sınırı söyler", () => {
    const satirlar = (kac: number, boy: number) => Array.from({ length: kac }, (_, k) => ({ adres: `tr://yonetmelik/${k + 1}`, ad: `${"x".repeat(boy - 12)} Yönetmeliği` }));
    expect(aboneligiDenetle(takip(...satirlar(200, 500))).hatalar).toEqual([]);
    const d = aboneligiDenetle(takip(...satirlar(200, 500), { ad: "Yönetmelik" }));
    expect(d.hatalar).toEqual([{ satir: "takip", neden: expect.stringContaining("100.000 karakter") }]); // son satırın kendi hatası da aranmadı
    expect(aboneligiDenetle({ ...takip({ ad: "Yönetmelik" }), takipler: [] }).hatalar.map((h) => h.satir)).toEqual(["takipler", "takip[0].ad"]); // başka hata satır denetimini durdurmaz
    expect(aboneligiDenetle(takip({ ad: "x".repeat(701) }, { ad: "Yönetmelik" })).hatalar).toEqual([{ satir: "takip[0].ad", neden: expect.stringContaining("700 karakter") }]);
  });
  test("geçerli sayılan her satır, kendi adından kurulan başlıkla eşleşir", () => {
    const adlar = [
      ["Sentetik Kargo Yönetmeliği", "Sentetik Kargo Yönetmeliğinde"],
      ["SENTETİK KARGO YÖNETMELİĞİ", "Sentetik Kargo Yönetmeliğinde"],
      ["Sentetik Sicil Hakkında Yönetmelik (VERBİS)", "Sentetik Sicil Hakkında Yönetmelikte"],
      ["509 Sıra No.lu Sentetik Genel Tebliği", "Sentetik Genel Tebliği (Sıra No: 509)’nde"],
      ["Sentetik Pay Tebliği (VII-128.1)", "Sentetik Pay Tebliği (VII-128.1)’nde"],
      ["Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar", "Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Kararda"],
      ["Sentetik Meclis İçtüzüğü", "Sentetik Meclis İçtüzüğünde"],
      ["375 sayılı Kanun Hükmünde Kararname", "375 Sayılı Kanun Hükmünde Kararnamede"],
      ["Sentetik Teşkilat Hakkında Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 1)", "Sentetik Teşkilat Hakkında Cumhurbaşkanlığı Kararnamesinde"],
    ] as const;
    for (const [ad, basi] of adlar) {
      const a = abone({ takip: [{ ad }] });
      expect([ad, aboneligiDenetle(a).hatalar]).toEqual([ad, []]);
      expect([ad, esles(olay({ tur: "teblig", baslik: `${basi} Değişiklik Yapılmasına Dair Karar` }), a)?.kesinlik]).toEqual([ad, "kesin"]);
    }
  });
  test("rastgele satırlarda da: denetimden geçen hiçbir ad, konu ve kurul kendi başlığını kaçırmaz", () => {
    const SOZ = ["Sentetik", "Kargo", "2026", "Yılı", "5", "sayılı", "(KVKK)", "(No: 5)", "(", ")", "Tebliği", "Karar", "32", "Sıra", "No.lu", "Hakkında", "ve", "e-Fatura", "T.C.", "Bankası'nın", "“Depo”", "Değişiklik", "Yapılmasına", "Dair", "İş", "a", "1/2", "–", "VII-128.1", "XIV", "Yürürlükten", "Kaldırılmasına", "Kanunun", "m.", "😀", "\u00ad"];
    const SON = { ad: ["Tebliği", "Yönetmeliği", "Yönetmelik", "Kararı", "Tebliğ (Sıra No: 7)", "Tüzüğü", "Genelgesi", "Tebliği (VII-128.1)", "Yönetmelik (2014/35/AB)"], kurul: ["Kurulu", "Kurumu", "Bankası", "Bakanlığı"] };
    let t = 2_026;
    const sec = <T,>(l: readonly T[]): T => l[(t = (Math.imul(t, 48_271) >>> 0) % 2_147_483_647) % l.length]!;
    const gecen = { ad: 0, konu: 0, kurul: 0 };
    for (let i = 0; i < 700; i++) {
      const govde = Array.from({ length: 1 + (i % 5) }, () => sec(SOZ)).join(" ");
      const [ad, kurul] = [`${govde} ${sec(SON.ad)}`, `${govde} ${sec(SON.kurul)}`];
      const satirlar = [
        ["ad", abone({ takip: [{ ad }] }), `${ad}nde Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 11)`, "cb_karari"],
        ["konu", abone({ konular: [govde] }), `Bazı ${govde.replace(/\([^)]*\)?/g, " ")} Hakkında Tebliğ`, "teblig"],
        ["kurul", abone({ kurullar: [kurul] }), `T.C. ${kurul.replace(/\([^)]*\)?/g, " ")}nun 1/1/2027 Tarihli Kararı`, "kurul_karari"],
      ] as const;
      for (const [tur, a, baslik, olayTuru] of satirlar) {
        if (!aboneligiDenetle(a).gecerli) continue;
        gecen[tur]++;
        expect([baslik, esles(olay({ tur: olayTuru, baslik }), a)]).not.toEqual([baslik, null]);
      }
    }
    expect(Math.min(...Object.values(gecen))).toBeGreaterThan(300);
  });
  test("eksik adın nedeni sabittir", () => {
    expect(aboneligiDenetle(takip({ adres: "tr://teblig/46269" })).hatalar).toEqual([{ satir: "takip[0].ad", neden: AD_GEREKLI }]);
  });
  test("hata, projeden gelen değeri yinelemez: yalnız alan adı, o da kısaltılarak", () => {
    const d = aboneligiDenetle({ ...TAM, takip: [{ adres: "gizli-deger", yerler: ["src/gizli-deger.ts"] }], ["u".repeat(5_000)]: 1 });
    expect(JSON.stringify(d)).not.toContain("gizli-deger");
    expect(JSON.stringify(d).length).toBeLessThan(1_000);
  });
});

test("satır türü kesinliği belirler ve olayla abonelik değişmez", () => {
  expect(SATIR_TURLERI.filter((t) => KESIN_TURLER.has(t))).toEqual(["butunuyle", "madde", "madde_belirsiz", "kanun", "ad", "kurul"]);
  const o = kanunda(KVKK, ["9", "9"]);
  const a = izle(KVKK);
  const once = JSON.stringify([o, a]);
  esles(o, a);
  expect(JSON.stringify([o, a])).toBe(once);
});

describe("süre: tam dolu belge ve 2.000 karakterlik başlık", () => {
  /** Boş makinede 200 ms altı hedeflenir (ölçümler raporda); eşik yüklü makineye dayansın diye geniştir. */
  const ESIK = 1_000;
  let tohum = 0;
  /** Her çağrıda yeni adlar: önceki ölçümün artığı yardım etmesin. */
  const GERCEK = [
    (n: number) => `Sentetik ${n}. Ürünün Piyasaya Arzı ve Denetimi Hakkında Yönetmelik`,
    (n: number) => `Vergi Usul Kanunu Genel Tebliği (Sıra No: ${n})`,
    (n: number) => `${n} Yılı Kapsamında İthalatta Gözetim Uygulanmasına İlişkin Tebliğ (Tebliğ No: 2004/${n})`,
    (n: number) => `${n} Sayılı Sentetik Alım Kanununun 3 üncü Maddesinin (g) Bendi Kapsamında Yapılacak Mal ve Hizmet Alımlarına İlişkin Yönetmelik`,
    (n: number) => `Belirli Gerilim Sınırları İçin Tasarlanan Elektrikli Ekipman ${n} Yönetmeliği (2014/35/AB)`,
  ];
  const DUSMANCA: Record<string, (k: number) => string> = {
    "no'lu dizisi": (k) => `${k} no'lu `,
    "sözcük sayı": () => "a 1 ",
    "sayı sayı": (k) => `${k} `,
    "ayraç dizisi": () => "(1) ",
    "açık ayraç": () => "(",
    "sayılı dizisi": () => "sayılı ",
    "N sayılı dizisi": (k) => `${k} sayılı `,
    "kanun dizisi": () => "Kanununun ",
    "değişiklik dizisi": () => "Kararında değişiklik yapılmasına dair ",
    "e- dizisi": () => "e-a ",
    boşluk: () => " ",
    "tek harf": () => "a ",
  };
  const doldur = (parca: (k: number) => string, boy: number): string => {
    let m = "";
    for (let k = 1; m.length < boy; k++) m += parca(k);
    return m.slice(0, boy);
  };
  const belge = (kac: number, ad: (n: number) => string): SunucuAboneligi => abone({ takip: Array.from({ length: kac }, () => ({ adres: `tr://yonetmelik/${++tohum}`, ad: ad(tohum) })) });
  const olc = (a: SunucuAboneligi, baslik: string): number => {
    const o = olay({ tur: "teblig", baslik, bilinmeyenler: ["metin"], etkilenenler: [etkilenen({ ad: baslik })] });
    const basla = performance.now();
    const d = aboneligiDenetle(a);
    esles(o, a);
    const sure = performance.now() - basla;
    expect(d.hatalar.filter((h) => h.neden.includes("en çok"))).toEqual([]); // sınıra takılan belge hiç çözülmezdi
    return sure;
  };
  const BASLIK = "Sentetik 7. Ürünün Piyasaya Arzı ve Denetimi Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik";

  test("500 gerçek boyda ad", () => {
    expect(olc(belge(500, (n) => GERCEK[n % 5]!(n)), BASLIK)).toBeLessThan(ESIK);
  });
  test.each(Object.entries(DUSMANCA))("düşmanca ad: %s", (_, parca) => {
    const [kisa, uzun] = [doldur(parca, 180), doldur(parca, 680)];
    expect(olc(belge(500, (n) => `x${n} ${kisa} Tebliği`), BASLIK)).toBeLessThan(ESIK);
    expect(olc(belge(140, (n) => `x${n} ${uzun} Tebliği`), BASLIK)).toBeLessThan(ESIK);
    expect(olc(belge(500, (n) => `${kisa} ${n} Karar`), BASLIK)).toBeLessThan(ESIK); // kalıp adın başında
  });
  test.each(Object.entries(DUSMANCA))("düşmanca başlık: %s", (_, parca) => {
    const baslik = doldur(parca, 2_000);
    expect(olc(belge(500, (n) => GERCEK[n % 5]!(n)), baslik)).toBeLessThan(ESIK);
    expect(olc(belge(500, (n) => `${doldur(parca, 180)} ${n} Karar`), baslik)).toBeLessThan(ESIK); // ad başlıkta uzun uzun tutar
  });
});

test("düşmanca uzun metinde süre sınırlıdır", () => {
  const N = 200_000;
  const uzunlar = ["(".repeat(N), "a ".repeat(N / 2), "sayılı ".repeat(N / 7), "Yönetmeliğinin ".repeat(N / 15), `${" ".repeat(N)}x`, "1".repeat(N), "Kurulu ".repeat(N / 7), "yürürlükten kaldırılmasına ".repeat(N / 27), "ları".repeat(N / 4)];
  const a = abone({
    takip: [{ adres: KVKK }, { adres: "tr://yonetmelik/20237", ad: "Sentetik Kargo Yönetmeliği" }, ...uzunlar.map((ad) => ({ ad }))],
    konular: ["kişisel veri", "a a a a a a a b", ...uzunlar],
    kurullar: ["Kişisel Verileri Koruma Kurulu", "Kurulu Kurulu Kurulu Rekabet", ...uzunlar],
  });
  const basla = performance.now();
  for (const u of uzunlar) {
    esles(olay({ tur: "kurul_karari", baslik: u, bilinmeyenler: ["metin"], etkilenenler: [etkilenen({ ad: u, maddeler: [u] }), etkilenen({ adres: u })] }), a);
    esles(olay({ baslik: `${u} Kanununda Değişiklik Yapılmasına Dair Kanun` }), a);
    aboneligiDenetle(abone({ proje: u, takip: [{ adres: u }, { ad: u }], konular: [u], kurullar: [u] }));
  }
  expect(performance.now() - basla).toBeLessThan(5_000);
});
