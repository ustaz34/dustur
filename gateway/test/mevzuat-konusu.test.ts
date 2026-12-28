// `mevzuat_ara`da konu araması (tur 6, şerit K): ifade bir mevzuatı anmıyorsa arşivin madde araması varsayılan olarak çalışır ve eşleşen maddeler öne geçer. Düz Node: sahte bekçi (`sahte-mevzuat.ts`),
// arşiv kolu sahtedir; gerçek D1'le sınaması `arsiv/mevzuat-araclari.workers.test.ts`tedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { MEVZUAT_ARA_TANIMI, MevzuatAraGirdisi } from "../src/araclar/mevzuat";
import type { MevzuatKunye } from "../src/tipler";
import type { ArsivKolu } from "../src/zarf";
import { adliKonu } from "../src/adli-konu";
import { adindaGecer, ifadeTuru } from "../src/mevzuat-konusu";
import { trBuyuk, trKucuk } from "../src/turkce";
import { belge, kunyeler, mevzuatAraDene as ara, sahteBedesten, type Belge } from "./sahte-mevzuat";

const BOS: ArsivKolu = { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
const arsiv = vi.hoisted(() => ({ istekler: [] as { ifade: string; boyut?: number }[], kol: null as unknown }));
vi.mock("../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/mevzuat-kolu")>()),
  arsivMevzuatAra: async (_: unknown, istek: { ifade: string }) => {
    arsiv.istekler.push(istek);
    return arsiv.kol;
  },
}));

beforeEach(() => {
  arsiv.istekler = [];
  arsiv.kol = BOS;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const GUN = "2026-12-15T00:00:00+03:00";
/** Arşiv kolunun künyesi; `maddeler` boşsa eşleşen bölüm madde değildir (cetvel). */
const arsivKunyesi = (no: string, ad: string, ...maddeler: string[]): MevzuatKunye => ({
  ...kunyeler([belge(no, ad)])[0]!,
  kimlik: `arsiv:${no}`,
  kaynak_kolu: "arsiv_tohum",
  alinma_zamani: GUN,
  arsiv_skoru: 0.03,
  tamlik: "tam",
  ...(maddeler.length === 0 ? {} : { eslesen_maddeler: maddeler.map((m) => ({ madde_no: m, tr_uri: `tr://kanun/${no}/${m.startsWith("gecici_") ? `gecici-m${m.slice(7)}` : `m${m}`}`, alinti: "…", skor: 0.03 })) }),
});
const kol = (...ogeler: MevzuatKunye[]): ArsivKolu => ({ ...BOS, ogeler });

const ESKI_IS = arsivKunyesi("1475", "İŞ KANUNU", "14");
const IS = arsivKunyesi("4857", "İŞ KANUNU", "gecici_6");
const BELIRSIZ = "eslesme_belirsiz";
/** `kıdem tazminatı`nı yalnız metninde anan belgeler. */
const ANANLAR: Belge[] = Array.from({ length: 6 }, (_, i) => belge(`${20516 + i}`, `${i + 1}. İLGİSİZ YÖNETMELİK`, "işçiye kıdem tazminatı ödenir", "YONETMELIK"));

// --- konu kararı ---------------------------------------------------------------------------------------------------------------

describe("ifade bir mevzuatı mı anıyor, konuyu mu", () => {
  test("ne ad ne numara ne kısaltma varsa konudur", () => {
    const konular = [
      "kıdem tazminatı", "KIDEM TAZMİNATI", "kidem tazminati", "nafaka", "yıllık ücretli izin süresi", "kişisel verilerin yurt dışına aktarılması", "mesafeli sözleşmede cayma hakkı", "iş sözleşmesinin feshi",
      "kanuni faiz", "yasal önalım hakkı", "kamu ihale", "kat mülkiyeti", "Anayasa Mahkemesine bireysel başvuru",
      "SGK prim borcu", "KEP adresi", "UYAP vekalet kaydı", // tablodaki bir kanunun kısaltması değil
      "2024 asgari ücret", "65 yaş aylığı", "%25 kira artış sınırı", "7200 gün prim", "158 nitelikli dolandırıcılık", // kanun numarası olmayan sayı
      "iki ay içinde itiraz", "İŞÇİNİN İKİ AY İÇİNDE İTİRAZI", "ANAYASA MAHKEMESİNE BİREYSEL BAŞVURU", // `AY` Anayasa'nın kısaltmasıdır
      "kanun yolu", "kanuna karşı hile", "karar düzeltme", "tebliğ tarihi", "tüzük değişikliği", // ad tür sözcüğüyle başlamaz
      '"kıdem tazminatı"', "+kira +tahliye",
    ];
    for (const ifade of konular) expect(ifadeTuru(ifade), ifade).toBe("konu");
  });

  test("ad, numara, kısaltma, numaralı tebliğ ya da karar konu değildir; yanında konu yazılsa da", () => {
    const adlar = [
      "İş Kanunu", "Kamu İhale Kanunu", "iş kanunu", "6098", "6098 sayılı Kanun", "TBK 344", "tck", "TBK", "Anayasa", "Mesafeli Sözleşmeler Yönetmeliği", "375 sayılı KHK", "1 No'lu CBK", "SPK",
      "310 seri no'lu Gelir Vergisi Genel Tebliği", "Kurumsal Yönetim Tebliği", "2024 yılı Asgari Ücret Tebliği", "9903 sayılı Karar",
      "Vergi Usul Genel Tebliği", "KDV Genel Uygulama Tebliği", // belgenin adı ifadeyi yan yana taşımaz (`VERGİ USUL KANUNU GENEL TEBLİĞİ`): canlıda adıyla bulunamaması konu olduğunu göstermez
      "usulsüz tebliğ", "ilanen tebliğ", "ödeme emrinin tebliği", // bilinen sınır: sıradan anlamıyla geçen «tebliğ» de tür adı sayılır, madde araması `icerik: true` ister
      "TBK ve TMK", "İş K. ve Anayasa", "4857 ve 5510 sayılı Kanunlar", "5237/141",
      "KVKK açık rıza", "TBK'ya göre kira artışı", "hmk delil", "KVKK AÇIK RIZA", "iik itirazın iptali", "İİK İTİRAZIN İPTALİ", "vuk zamanaşımı", "İYUK DAVA AÇMA SÜRESİ", "AY temel haklar", "CMK 100 tutuklama nedenleri", "İş Kanunu kıdem tazminatı", "KTK hız sınırı", // kanunu anıyor, yanında konusu var
      "KİK itiraz süresi", "KVK zamanaşımı", // birden çok şeyin kısaltması: ne olabilecekleri notta söylenir
      "4857 kıdem tazminatı", "193 değer artışı", "5651 erişimin engellenmesi kararı",
      "m.344", "BDDK", "yönetmelik", "Kanun No: 6098", "Cumhurbaşkanı Kararı", // aranacak konu sözcüğü yok
      "CBK No: 4", "Tebliğ No: 2008-32/34", "Tebliğ Sayısı: 2008-32/34", "TEBLİĞ SAYISI: 2008-32/34", "Türk Parası Kıymetini Koruma Hakkında 32 Sayılı Karar 18", // tür sözcüğü başta ya da «karar» var, ama numaralı
    ];
    for (const ifade of adlar) expect(ifadeTuru(ifade), ifade).toBe("ad");
  });

  test("numarasız «karar» hem tür adı hem sıradan sözcüktür: okuyuş karar vermez", () => {
    for (const ifade of ["uzaklaştırma kararı", "tutuklama kararına itiraz", "İthalat Rejimi Kararı"]) expect(ifadeTuru(ifade), ifade).toBe("karar");
  });

  test("adında yan yana geçer: ek ve büyük harf fark etmez; araya sözcük giren ya da sırası değişen ad tutmaz", () => {
    expect(adindaGecer("KİŞİSEL VERİLERİN KORUNMASI KANUNU", "kişisel veri")).toBe(true);
    expect(adindaGecer("MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ", "mesafeli sözleşme")).toBe(true);
    expect(adindaGecer("İŞ KANUNU", "\"iş kanunu\"")).toBe(true);
    expect(adindaGecer("KAMULAŞTIRMA KANUNU", "kamulaştırma 15")).toBe(true); // sayı maddedir ya da numaradır, adda aranmaz
    expect(adindaGecer("İCRA VE İFLAS KANUNU", "icra iflas")).toBe(true); // bağlaç yazılmayabilir
    expect(adindaGecer("KIDEM VE İHBAR TAZMİNATI YÖNETMELİĞİ", "kıdem tazminatı")).toBe(false);
    expect(adindaGecer("VERİ KİŞİSEL", "kişisel veri")).toBe(false);
    expect(adindaGecer("BASINÇLI KAPLAR YÖNETMELİĞİ", "basın")).toBe(false); // sözcüğün parçası değil kendisi
    for (const sozsuz of ["…", "17/2", "ve"]) expect(adindaGecer("İŞ KANUNU", sozsuz), sozsuz).toBe(false);
  });
});

describe("adı kendi küçük ve büyük harfli yazımını tutar", () => {
  test.each([
    "SİVİL SAVUNMA İLE İLGİLİ TEŞKİL VE TEDBİRLER TÜZÜĞÜ",
    "TÜRKİYE ODALAR VE BORSALAR BİRLİĞİ İLE ODALAR VE BORSALAR KANUNU",
    "ADLÎ YARGI İLK DERECE MAHKEMELERİ İLE BÖLGE ADLİYE MAHKEMELERİNİN KURULUŞ, GÖREV VE YETKİLERİ HAKKINDA KANUN",
    "EURO´NUN HUKUKİ ARAÇLARA ETKİSİ İLE AKARYAKIT TÜKETİM VERGİSİ KANUNUNDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN",
    "KAMU KURUMLARININ KİRALANMASI VEYA SATIŞI HAKKINDA KANUN", // sentetik: arşivde adında «veya» geçen mevzuat yok
    "GENEL KADRO VE USULÜ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 2)",
    "SAĞLIK BAKANLIĞI TEFTİŞ KURULU TÜZÜĞÜ",
  ])("%s", (ad) => {
    for (const yazim of [trKucuk(ad), trBuyuk(ad)]) expect([adindaGecer(ad, yazim), adindaGecer(yazim, ad)], yazim).toEqual([true, true]);
  });
});

// --- arşivin madde araması varsayılan --------------------------------------------------------------------------------------------

describe("konuda arşivin madde araması varsayılan olarak çalışır", () => {
  test("canlı aramayla eşzamanlı başlar, ek canlı istek yoktur", async () => {
    const kaynak = sahteBedesten(ANANLAR);
    let ilkIstekte = -1;
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: (istek, sira) => (sira === 1 && (ilkIstekte = arsiv.istekler.length), kaynak(istek)) }, { arsiv: true });
    expect(ilkIstekte).toBe(1);
    expect(arsiv.istekler).toMatchObject([{ ifade: "kıdem tazminatı" }]);
    expect(r.istekler).toEqual((await ara({ ifade: "kıdem tazminatı" }, { bedesten: kaynak })).istekler);
  });

  // Canlıda (28 Aralık 2026): «19 sıra nolu MASAK tebliği» bulunuyor ama tebliği yalnız sözcükleriyle anan 10 kanunun ardında kalıyordu.
  test("icerik: true: kendi numarasıyla ya da kurumun kısaltmasıyla istenen belge arşivden eşleşen maddelerin önündedir", async () => {
    const MASAK = "MALİ SUÇLARI ARAŞTIRMA KURULU";
    const canli = sahteBedesten([
      belge("12000", `${MASAK} GENEL TEBLİĞİ (SIRA NO: 5)`, "", "TEBLIGLER"), belge("38566", `${MASAK} GENEL TEBLİĞİ (SIRA NO: 19)`, "", "TEBLIGLER"),
      belge("90003", `${MASAK} TEBLİĞİ (SIRA NO: 3)`, "", "TEBLIGLER"), belge("80000", `${MASAK} ÇALIŞMA YÖNETMELİĞİ`, "", "KKY"), belge("26000", "GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO:310)", "", "TEBLIGLER"),
    ]);
    arsiv.kol = kol(arsivKunyesi("213", "VERGİ USUL KANUNU", "1"), arsivKunyesi("7201", "TEBLİGAT KANUNU", "2"));
    for (const [ifade, no] of [
      ["19 sıra nolu MASAK tebliği", "38566"],
      ["MASAK Genel Tebliği Sıra No 19", "38566"],
      ["MASAK Tebliği Sıra No 3", "90003"],
      ["MASAK çalışma yönetmeliği", "80000"],
      ["Mali Suçları Araştırma Kurulu Genel Tebliği (Sıra No: 19)", "38566"],
      ["310 seri no'lu Gelir Vergisi Genel Tebliği", "26000"],
    ] as const) {
      const r = await ara({ ifade, icerik: true }, { bedesten: canli }, { arsiv: true });
      expect(r.nolar[0], ifade).toBe(no);
      expect(r.nolar, ifade).toEqual(expect.arrayContaining(["213", "7201"]));
    }
    const konu = await ara({ ifade: "MASAK bildirimi", icerik: true }, { bedesten: canli }, { arsiv: true });
    expect(konu.nolar[0]).toBe("213"); // konuda kurumun belgeleri öne geçmez
  });

  test("varsayılan konu aramasında canlı künye de varsa arşivden ilk 5 kanun kalır, not kaçının gösterilmediğini söyler; canlı boşsa, boyut yazılmışsa ya da icerik: true ise kesilmez", async () => {
    const YEDI = Array.from({ length: 7 }, (_, i) => `${3001 + i}`);
    arsiv.kol = kol(...YEDI.map((no) => arsivKunyesi(no, `${no}. KANUN`, "1")));
    const canli = sahteBedesten([belge("77", "İLGİSİZ YÖNETMELİK", "kıdem tazminatı uzaklaştırma kararı", "YONETMELIK")]);
    for (const [g, bedesten, n] of [
      [{ ifade: "kıdem tazminatı" }, canli, 5],
      [{ ifade: "uzaklaştırma kararı" }, canli, 5], // canlı aramadan sonra konu sayılan «karar»
      [{ ifade: "kıdem tazminatı" }, sahteBedesten([]), 7],
      [{ ifade: "Olmayan Kanunu" }, canli, 7], // konu değil: canlıda hiç künye yok
      [{ ifade: "kıdem tazminatı", boyut: 10 }, canli, 7],
      [{ ifade: "kıdem tazminatı", icerik: true }, canli, 7],
      [{ ifade: "uzaklaştırma kararı", icerik: true }, canli, 7],
    ] as const) {
      arsiv.istekler = [];
      const r = await ara(g, { bedesten }, { arsiv: true });
      expect(arsiv.istekler.map((i) => i.boyut), JSON.stringify(g)).toEqual([10]);
      expect(r.nolar.filter((no) => no !== "77"), JSON.stringify(g)).toEqual(YEDI.slice(0, n));
      expect(r.notlar("arşivden 2"), JSON.stringify(g)).toEqual(n === 7 ? [] : ["arşivden 2 mevzuatın eşleşen maddeleri gösterilmedi; hepsi için icerik: true ya da boyut yazın"]); // KHK, tüzük ve CBK de gelir
    }
    await ara({ ifade: "kıdem tazminatı", boyut: 3 }, { bedesten: canli }, { arsiv: true });
    expect(arsiv.istekler.at(-1)!.boyut).toBe(3);
  });

  test("cetvelde eşleşenleri anan not kesimden sonra yazılır: yalnız yanıtta kalan mevzuatı anar, hiçbiri kalmadıysa yazılmaz", async () => {
    const YEDI = Array.from({ length: 7 }, (_, i) => arsivKunyesi(`${3001 + i}`, `${3001 + i}. KANUN`, ...(i === 1 || i === 6 ? [] : ["1"])));
    for (const [cetvelde, g, anilan] of [[[1, 6], {}, "3002"], [[1, 6], { boyut: 10 }, "3002, 3007"], [[1, 6], { icerik: true }, "3002, 3007"], [[6], {}, null], [[], { boyut: 10 }, null]] as const) {
      arsiv.kol = { ...kol(...YEDI), maddeDisi: cetvelde.map((i) => YEDI[i]!) };
      const r = await ara({ ifade: "kıdem tazminatı", ...g }, { bedesten: sahteBedesten(ANANLAR.slice(0, 1)) }, { arsiv: true });
      expect(r.notlar("eşleşen bölüm"), JSON.stringify([cetvelde, g])).toEqual(anilan === null ? [] : [`eşleşen bölüm madde dışı (cetvel, ek): ${anilan}; tamamı için mevzuat_getir'i madde vermeden çağırın`]);
    }
  });

  test("yalnız mevzuatı anan ifadede arşive gidilmez, zarf arşivsiz yanıtla aynıdır (kanun + konu: adli-konu-arama.test.ts)", async () => {
    const kaynak = sahteBedesten([belge("4857", "İŞ KANUNU"), belge("854", "DENİZ İŞ KANUNU"), belge("6098", "TÜRK BORÇLAR KANUNU"), belge("6698", "KİŞİSEL VERİLERİN KORUNMASI KANUNU"), belge("7036", "İŞ MAHKEMELERİ KANUNU", "4857 KVKK açık rıza kıdem tazminatı")]);
    arsiv.kol = kol(ESKI_IS);
    for (const g of [{ ifade: "İş Kanunu" }, { ifade: "6098" }, { ifade: "TBK 344" }, { ifade: "kıdem tazminatı", mevzuat_no: "4857" }, { ifade: "KVKK açık rıza", mevzuat_no: "6698" }, { mevzuat_no: "4857" }]) {
      const arsivli = await ara(g, { bedesten: kaynak }, { arsiv: true });
      const arsivsiz = await ara(g, { bedesten: kaynak });
      expect(arsivli.nolar.length, JSON.stringify(g)).toBeGreaterThan(0);
      expect({ ...arsivli.zarf, olcum_zamani: "" }, JSON.stringify(g)).toEqual({ ...arsivsiz.zarf, olcum_zamani: "" });
    }
    expect(arsiv.istekler).toEqual([]);
  });

  test("numarasız «karar»: adında geçen mevzuat varsa ad odur, arşive gidilmez; yoksa konudur", async () => {
    arsiv.kol = kol(arsivKunyesi("6284", "AİLENİN KORUNMASI KANUNU", "5"));
    const ithalat = await ara({ ifade: "İthalat Rejimi Kararı" }, { bedesten: sahteBedesten([belge("3350", "İTHALAT REJİMİ KARARI", "", "CB_KARAR")]) }, { arsiv: true });
    expect([ithalat.nolar, arsiv.istekler]).toEqual([["3350"], []]);
    const uzaklastirma = await ara({ ifade: "uzaklaştırma kararı" }, { bedesten: sahteBedesten([belge("77", "İLGİSİZ YÖNETMELİK", "uzaklaştırma kararı", "YONETMELIK")]) }, { arsiv: true });
    expect([uzaklastirma.nolar, arsiv.istekler.length]).toEqual([["6284", "77"], 1]);
  });

  test("tebliğin adı eksik yazılsa da (`Vergi Usul Genel Tebliği`) canlının bulduğu tebliğler baştadır, arşive gidilmez", async () => {
    arsiv.kol = kol(arsivKunyesi("854", "DENİZ İŞ KANUNU", "20"), arsivKunyesi("3065", "KATMA DEĞER VERGİSİ KANUNU", "1"));
    const tebligler = [
      belge("7501", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 509)", "", "TEBLIGLER"),
      belge("7502", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 511)", "", "TEBLIGLER"),
      belge("7503", "KATMA DEĞER VERGİSİ GENEL UYGULAMA TEBLİĞİ", "KDV genel uygulama tebliği", "TEBLIGLER"),
      belge("7504", "KURUMSAL YÖNETİM TEBLİĞİ (II-17.1)", "", "TEBLIGLER"),
    ];
    for (const [ifade, nolar] of [["Vergi Usul Genel Tebliği", ["7501", "7502"]], ["KDV Genel Uygulama Tebliği", ["7503"]], ["Kurumsal Yönetim Tebliği", ["7504"]]] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten(tebligler) }, { arsiv: true });
      expect([r.nolar, r.notlar("eslesen_maddeler")], ifade).toEqual([nolar, []]);
    }
    expect(arsiv.istekler).toEqual([]);
  });

  test("yalnız 1. sayfada: sonraki sayfada arşive gidilmez, not düşer", async () => {
    const r = await ara({ ifade: "kıdem tazminatı", sayfa: 2, boyut: 3 }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(arsiv.istekler).toEqual([]);
    expect(r.notlar("arşiv içerik araması")).toEqual(["arşiv içerik araması yalnız 1. sayfada sorgulanır"]);
  });

  test("dışlanan terim arşive gitmez; ifadede kalan konudur", async () => {
    await ara({ ifade: "kira -tahliye" }, { bedesten: sahteBedesten([belge("1", "BİR YÖNETMELİK", "kira", "YONETMELIK")]) }, { arsiv: true });
    expect(arsiv.istekler).toMatchObject([{ ifade: "kira" }]);
    await ara({ ifade: "İskan Kanunu -yönetmelik" }, { bedesten: sahteBedesten([belge("5543", "İSKAN KANUNU")]) }, { arsiv: true });
    expect(arsiv.istekler).toHaveLength(1);
  });
});

// --- sıra ------------------------------------------------------------------------------------------------------------------------

describe("sıra: adında geçenler, eşleşen maddesi olanlar, öbür canlı kayıtlar", () => {
  test("yalnız metninde anan canlı belgeler eşleşen maddelerin ardındadır; hiçbiri düşmez, toplam değişmez", async () => {
    arsiv.kol = kol(ESKI_IS, IS);
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(r.nolar).toEqual(["1475", "4857", ...ANANLAR.map((b) => b.mevzuat_no)]);
    expect(r.zarf.toplam).toBe(8);
    expect(r.zarf).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" }); // canlı arama yanıt verdi, takip güncel
  });

  test("adında yan yana geçen canlı kayıtlar baştadır, en çok 3; fazlası öbür canlı kayıtlarla, yerinde", async () => {
    const adli = Array.from({ length: 5 }, (_, i) => belge(`${i + 1}`, `${i + 1}. KIDEM TAZMİNATI YÖNETMELİĞİ`, "", "YONETMELIK"));
    arsiv.kol = kol(ESKI_IS);
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(adli) }, { arsiv: true });
    expect(r.nolar).toEqual(["1", "2", "3", "1475", "4", "5"]);
  });

  test("adında «İLE» geçen mevzuat küçük harfle yazılınca da başta kalır", async () => {
    arsiv.kol = kol(arsivKunyesi("63150", "BAŞKA TÜZÜK", "1"));
    const kaynak = sahteBedesten([belge("631500", "SİVİL SAVUNMA İLE İLGİLİ TEŞKİL VE TEDBİRLER TÜZÜĞÜ", "", "TUZUK")]);
    for (const g of [{ ifade: "sivil savunma ile ilgili teşkil ve tedbirler" }, { ifade: "sivil savunma ile ilgili teşkil ve tedbirler tüzüğü", icerik: true }]) {
      expect((await ara(g, { bedesten: kaynak }, { arsiv: true })).nolar, g.ifade).toEqual(["631500", "63150"]);
    }
  });

  test("türü yazılmamış ad madde numarasıyla yazılınca da kanunun kendisi başta kalır", async () => {
    arsiv.kol = kol(arsivKunyesi("351", "BAŞKA KANUN", "15"));
    const kaynak = sahteBedesten([belge("2942", "KAMULAŞTIRMA KANUNU", "15"), belge("6830", "İSTİMLAK KANUNU", "kamulaştırma 15")]);
    const r = await ara({ ifade: "kamulaştırma 15" }, { bedesten: kaynak }, { arsiv: true });
    expect(r.nolar).toEqual(["2942", "351", "6830"]);
  });

  test("canlıda da bulunan kanun arşivin sırasında, canlı künyesiyle durur ve bir kez geçer", async () => {
    arsiv.kol = kol(IS, ESKI_IS);
    const kaynak = sahteBedesten([...ANANLAR.slice(0, 2), belge("1475", "İŞ KANUNU", "kıdem tazminatı"), ANANLAR[2]!, belge("4857", "İŞ KANUNU", "kıdem tazminatı")]);
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: kaynak }, { arsiv: true });
    expect(r.nolar).toEqual(["4857", "1475", "20516", "20517", "20518"]);
    expect(r.zarf.toplam).toBe(5);
    expect(r.zarf.sonuclar[0]).toMatchObject({ kimlik: "bedesten_mevzuat:4857", kaynak_kolu: "canli", eslesen_maddeler: [{ tr_uri: "tr://kanun/4857/gecici-m6" }] });
    expect(r.zarf.uyari).toEqual([]);
  });

  test("eşleşen maddesi olmayan arşiv kaydı (cetvel) canlıların ardında kalır", async () => {
    arsiv.kol = kol(arsivKunyesi("375", "CETVELLİ KANUN"), ESKI_IS);
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR.slice(0, 2)) }, { arsiv: true });
    expect(r.nolar).toEqual(["1475", "20516", "20517", "375"]);
  });

  test("mevzuatı anan ifadede canlı hiç künye vermediyse arşivin kendi sırası kalır", async () => {
    arsiv.kol = kol(arsivKunyesi("6446", "CETVELLİ KANUN"), ESKI_IS);
    const bos = { bedesten: sahteBedesten([]) };
    expect((await ara({ ifade: "VUK Genel Tebliği 509" }, bos, { arsiv: true })).nolar).toEqual(["6446", "1475"]);
    for (const g of [{ ifade: "VUK Genel Tebliği 509", icerik: true }, { ifade: "kıdem tazminatı" }]) expect((await ara(g, bos, { arsiv: true })).nolar, JSON.stringify(g)).toEqual(["1475", "6446"]);
  });

  test("icerik: true da aynı sırayı kullanır; ifadenin andığı kanun eşleşen maddelerin önündedir", async () => {
    arsiv.kol = kol(ESKI_IS, arsivKunyesi("854", "DENİZ İŞ KANUNU", "20"));
    const konu = await ara({ ifade: "kıdem tazminatı", icerik: true }, { bedesten: sahteBedesten(ANANLAR.slice(0, 2)) }, { arsiv: true });
    expect(konu.nolar).toEqual(["1475", "854", "20516", "20517"]);

    const TBK = belge("6098", "TÜRK BORÇLAR KANUNU", "344");
    const kaynak = sahteBedesten([TBK, belge("6098", "BİR İLİN KAMULAŞTIRMA KARARI", "", "CB_KARAR"), belge("7036", "İŞ MAHKEMELERİ KANUNU", "TBK 344")]);
    for (const ifade of ["TBK 344", "6098", "6098 sayılı Kanun", "Türk Borçlar Kanunu"]) expect((await ara({ ifade, icerik: true }, { bedesten: kaynak }, { arsiv: true })).nolar.slice(0, 3), ifade).toEqual(["6098", "1475", "854"]);
    expect((await ara({ ifade: "344", mevzuat_no: "6098", icerik: true }, { bedesten: kaynak }, { arsiv: true })).nolar[0]).toBe("6098");
    // Birden çok kanun anılıyorsa hepsi öndedir; madde atfı yazılmış adda kanunun adına bakılır.
    const oburleri = sahteBedesten([TBK, belge("4721", "TÜRK MEDENİ KANUNU"), belge("5326", "KABAHATLER KANUNU", "27"), belge("7036", "İŞ MAHKEMELERİ KANUNU", "Kabahatler Kanunu madde 27")]);
    for (const [ifade, nolar] of [["TBK ve TMK", ["6098", "4721"]], ["Kabahatler Kanunu madde 27", ["5326"]]] as const) {
      expect((await ara({ ifade, icerik: true }, { bedesten: oburleri }, { arsiv: true })).nolar.slice(0, nolar.length + 1), ifade).toEqual([...nolar, "1475"]);
    }
  });
});

// --- uyarı ve notlar ---------------------------------------------------------------------------------------------------------------

describe("uyarı ve notlar", () => {
  const UYARI = /^eslesme_belirsiz: «kıdem tazminatı» hiçbir sonucun adında geçmiyor ve bu yanıtta ifadenin geçtiği madde yok; /;

  test("yalnız metninde anan belgeler geldi ve arşiv madde vermediyse auto_proceed denmez", async () => {
    for (const [ad, sahte] of Object.entries({ bos: BOS, cetvel: { ...BOS, ogeler: [arsivKunyesi("375", "CETVELLİ KANUN")] } })) {
      arsiv.kol = sahte;
      const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
      expect(r.zarf.uyari, ad).toContain(BELIRSIZ);
      expect(r.zarf.agent_action_hint, ad).toBe("proceed_with_caveat");
      expect(r.notlar(BELIRSIZ), ad).toEqual([expect.stringMatching(UYARI)]);
      expect(r.nolar.slice(0, 6), ad).toEqual(ANANLAR.map((b) => b.mevzuat_no));
    }
    const ikinci = await ara({ ifade: "kıdem tazminatı", sayfa: 2, boyut: 3 }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(ikinci.zarf.uyari).toEqual([BELIRSIZ]);
    expect(ikinci.notlar(BELIRSIZ)).toEqual([expect.stringMatching(UYARI)]); // arşive sorulmadı: arşivde olmadığı söylenmez
  });

  test("bir sonucun adında geçiyorsa, arşiv madde verdiyse ya da hiç sonuç yoksa bu uyarı düşmez", async () => {
    const adli = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten([...ANANLAR, belge("5", "KIDEM TAZMİNATI FONU YÖNETMELİĞİ", "", "YONETMELIK")]) }, { arsiv: true });
    expect(adli.zarf).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" });
    // Sözcüklerin hepsi adında, yan yana değil: yine o konunun belgesidir.
    const araya = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten([belge("6", "KIDEM VE İHBAR TAZMİNATI YÖNETMELİĞİ", "kıdem tazminatı", "YONETMELIK")]) }, { arsiv: true });
    expect(araya.zarf.uyari).toEqual([]);
    const yok = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten([]) }, { arsiv: true });
    expect(yok.zarf).toMatchObject({ durum: "sonuc_yok", uyari: [] });
    arsiv.kol = kol(ESKI_IS);
    const maddeli = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(maddeli.zarf.uyari).toEqual([]);
  });

  test("yalnız anlam yakınlığıyla bulunan madde, kanunu canlıda da varken de bildirilir ve ifadenin geçtiği madde sayılmaz", async () => {
    const anlamla = arsivKunyesi("5809", "ELEKTRONİK HABERLEŞME KANUNU", "51");
    const sozcukle = arsivKunyesi("6331", "İŞ SAĞLIĞI VE GÜVENLİĞİ KANUNU", "4");
    const kaynak = sahteBedesten([belge("6331", "İŞ SAĞLIĞI VE GÜVENLİĞİ KANUNU", "mobbing"), belge("5809", "ELEKTRONİK HABERLEŞME KANUNU", "mobbing"), belge("77", "İLGİSİZ YÖNETMELİK", "mobbing", "YONETMELIK")]);
    const not = (kimlik = ""): string => `arşivden gelen 1 mevzuat yalnız anlam yakınlığıyla bulundu${kimlik}: aranan terimler geçmeyebilir, konu ilgisiz olabilir`;
    arsiv.kol = { ...kol(anlamla), yalnizAnlam: { ogeler: [anlamla], kesildi: false } };
    const yalniz = await ara({ ifade: "mobbing" }, { bedesten: kaynak }, { arsiv: true });
    expect([yalniz.nolar, yalniz.notlar("arşivden gelen"), yalniz.zarf.uyari, yalniz.zarf.agent_action_hint]).toEqual([["5809", "6331", "77"], [not()], [BELIRSIZ], "proceed_with_caveat"]);
    arsiv.kol = { ...kol(sozcukle, anlamla), yalnizAnlam: { ogeler: [anlamla], kesildi: false } };
    const ikisi = await ara({ ifade: "mobbing" }, { bedesten: kaynak }, { arsiv: true });
    expect([ikisi.nolar, ikisi.notlar("arşivden gelen"), ikisi.zarf.uyari]).toEqual([["6331", "5809", "77"], [not(" (bedesten_mevzuat:5809)")], []]);
  });

  test("not, ilk eşleşen maddenin yürürlükteki metnini getirecek çağrıyı ve kopyanın tarihini yazar", async () => {
    arsiv.kol = kol(arsivKunyesi("1475", "İŞ KANUNU", "14", "98"), IS);
    const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(r.notlar("eslesen_maddeler")).toEqual([
      "eslesen_maddeler alıntıları arşiv kopyasındandır (alınma tarihi 2026-12-15); yürürlükteki metin için mevzuat_getir(tr_uri: tr://kanun/1475/m14, depth: full)",
    ]);
    const adressiz = arsivKunyesi("5434", "HARFLİ KANUN", "53_ç", "54");
    arsiv.kol = kol({ ...adressiz, eslesen_maddeler: [{ ...adressiz.eslesen_maddeler![0]!, tr_uri: null }, adressiz.eslesen_maddeler![1]!] }, IS);
    expect((await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true })).notlar("eslesen_maddeler")[0]).toMatch(/yürürlükteki metin için mevzuat_getir$/); // sonraki maddenin adresi ilkinin yerine yazılmaz
  });

  test("arşiv kapalıysa, düştüyse ya da kotası doluysa canlı sonuç aynı kalır; neden notta ya da kaynaklar_durumu'ndadır", async () => {
    const canli = ANANLAR.map((b) => b.mevzuat_no);
    const kapali = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) });
    expect(kapali.nolar).toEqual(canli);
    expect(kapali.notlar("konu:")).toEqual(["konu: arşiv bu ortamda kapalı; madde araması yapılamadı"]);
    expect([kapali.zarf.uyari, kapali.zarf.agent_action_hint]).toEqual([["konu_aranmadi", BELIRSIZ], "proceed_with_caveat"]);
    // Kaynakta da belge yoksa «konu düzenlenmemiş» diye okunmasın; adıyla aranan mevzuat konu değildir.
    for (const g of [{ ifade: "kiracının tahliyesi" }, { ifade: "tüketici hakem heyti" }, { ifade: "kiracının tahliyesi", icerik: true }]) expect((await ara(g, { bedesten: sahteBedesten([]) })).zarf.uyari, JSON.stringify(g)).toContain("konu_aranmadi");
    for (const g of [{ ifade: "4857" }, { ifade: "Olmayan Örnek Kanunu" }, { ifade: "Olmayan Örnek Yönetmeliği" }]) expect((await ara(g, { bedesten: sahteBedesten([]) })).zarf.uyari, JSON.stringify(g)).not.toContain("konu_aranmadi");
    arsiv.kol = { ...BOS, uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"] };
    const dolu = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
    expect(dolu.zarf.uyari).toContain("konu_aranmadi");
    expect(dolu.notlar("konu_aranmadi")).toEqual(["konu_aranmadi: arşivin okuma hakkı doldu, konu kanun maddelerinde aranamadı; konunun kanununu biliyorsanız adıyla ya da numarasıyla arayın"]);
    for (const [uyari, sebep] of [["arsiv_kolu_hata/zaman_asimi", "zaman_asimi"], ["arsiv_kolu_hata/kota", "hiz_siniri"], ["arsiv_kolu_hata/beklenmeyen", "baglanti_kesildi"]] as const) {
      arsiv.kol = { ...BOS, uyarilar: [uyari], basarisiz: sebep };
      const r = await ara({ ifade: "kıdem tazminatı" }, { bedesten: sahteBedesten(ANANLAR) }, { arsiv: true });
      expect(r.nolar, uyari).toEqual(canli);
      expect(r.zarf.toplam, uyari).toBe(canli.length);
      expect(r.zarf.kaynaklar_durumu, uyari).toContainEqual({ kaynak: "arsiv", durum: "erisilemedi", sebep, toplam: null });
      expect(r.zarf.uyari, uyari).toEqual([uyari, BELIRSIZ]);
      // Eşleşen madde yoksa öne alınacak kayıt da yoktur: adında geçen canlı kayıt yerinde kalır.
      const tirnakli = await ara({ ifade: '"kamu ihale"' }, { bedesten: sahteBedesten([belge("12915", "İLGİSİZ KARAR", "kamu ihale", "CB_KARAR"), belge("4734", "KAMU İHALE KANUNU")]) }, { arsiv: true });
      expect(tirnakli.nolar, uyari).toEqual(["12915", "4734"]);
    }
  });
});

// --- açıklamalar -----------------------------------------------------------------------------------------------------------------

describe("açıklamalar", () => {
  test("araç açıklaması konu yazılabileceğini ve maddelerin yerini ilk 500 karakterde, sırayı ve madde aramasının ne zaman çalıştığını sonrasında söyler", () => {
    const d = [...MEVZUAT_ARA_TANIMI.description];
    expect(d.slice(0, 500).join("")).toContain("Konu da yazabilirsiniz (örn. kıdem tazminatı): eşleşen maddeler eslesen_maddeler'dedir");
    expect(d.slice(0, 500).join("")).toContain("kanunuyla yazılırsa (örn. TBK kira bedelinin tespiti) ilk sonuç o kanundur");
    expect(d.join("")).toContain("Madde araması arşivdedir ve yalnız 1. sayfada çalışır: ifade bir konuyu (yalnız ya da kanunuyla) anlatıyorsa, canlı arama hiç künye vermezse ya da icerik=true ise");
    expect(d.join("")).toContain("Sıra: adında ifade geçenler (en çok 3), eşleşen maddesi olanlar, öbürleri");
    expect(d.length).toBeLessThanOrEqual(2048);
  });

  test("ifade açıklamasındaki konu örnekleri konudur, öbür örnekleri değildir; icerik verilmeyince ne olacağını söyler", () => {
    const { ifade, icerik } = MevzuatAraGirdisi.shape;
    const konular = /bir konu \(örn\. ([^)]+)\)/u.exec(ifade.description!)![1]!.split(", ");
    expect(konular.map(ifadeTuru)).toEqual(["konu", "konu"]);
    expect(/\(2–250 karakter; örn\. ([^)]+)\)/u.exec(ifade.description!)![1]!.split(", ").map(ifadeTuru)).toEqual(["ad", "ad", "ad", "ad"]);
    const kanunuyla = /kanunla konu birlikte \(örn\. ([^)]+)\)/u.exec(ifade.description!)![1]!.split(", ");
    expect(kanunuyla.map((i) => adliKonu(i))).toMatchObject([{ no: "6098", konu: "kira bedelinin tespiti" }, { no: "4857", konu: "kıdem tazminatı" }]);
    expect(icerik.description).toContain("Verilmezse madde araması yalnız ifadede bir konu varsa ya da canlı arama hiç sonuç vermediyse çalışır; konuda canlı sonuç da varsa arşivden en çok 5 kanun gelir, daha çoğu için icerik: true ya da boyut yazın.");
  });
});
