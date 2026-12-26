// `mevzuat_ara`nın şapkasız ikinci metin isteği: adı kaynakta şapkalı kayıtlı mevzuat (şerit A, N-3) ve 0 sonucun dar ifadeden gelebileceği uyarısı — düz Node, sahte bekçi ve sahte arşiv kolu.
//
// Sahte kaynağın kuralları `sahte-mevzuat.ts`tedir (ölçüldü): `â î û` ayrı harftir, ad aramasında da belge metninde de. Arama yolu ad → metin → şapkasız metindir (`mevzuat-arama-yolu.test.ts`).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { FederasyonManifestleri } from "../src/federasyon";
import type { Saat } from "../src/saat";
import type { MevzuatKunye } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";
import { belge, BOZUK_KANARYA, kunyeler, mevzuatAraDene as ara, sahteBedesten as kaynak, type Belge, type Ozel, type Yanit } from "./sahte-mevzuat";

const arsivKolu = vi.hoisted(() => ({ cagri: 0 }));
vi.mock("../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/mevzuat-kolu")>()),
  arsivMevzuatAra: async () => {
    arsivKolu.cagri++;
    return { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
  },
}));

beforeEach(() => {
  arsivKolu.cagri = 0;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const K6706 = belge("6706", "CEZAÎ KONULARDA ULUSLARARASI ADLÎ İŞ BİRLİĞİ KANUNU");
const K5352 = belge("5352", "ADLİ SİCİL KANUNU");
const GURULTU = [belge("1111", "BİRİNCİ DENEME KANUNU", "cezai konularda uluslararası adli iş birliği"), belge("2222", "İKİNCİ DENEME KANUNU", "cezai ve adli konularda uluslararası iş birliği")];
/** Yalnız şapkasız istekte gelir. */
const BASKA = belge("3333", "ÜÇÜNCÜ DENEME KANUNU", "konularda uluslararası iş birliği");
const AD_6706 = "Cezai Konularda Uluslararası Adli İş Birliği Kanunu";
const IKINCI_6706 = "Konularda Uluslararası İş Birliği Kanunu";
const UC_ISTEK = [{ ad: AD_6706 }, { phrase: AD_6706 }, { phrase: IKINCI_6706 }];

const DAR = "sorgu_dar_olabilir";
const SAPKA = "sapka: kaynak şapkalı harfi (â, î, û) ayrı harf sayar; Cezai, Adli çıkarılarak yeniden";

// --- ikinci metin isteği ------------------------------------------------------------------------------------------------

describe("adı şapkalı kayıtlı mevzuat şapkasız ikinci istekle gelir", () => {
  test("ad da metin de 0 dönerse şapka taşıyabilecek sözcükler olmadan yeniden aranır; süzgeçler aynıdır, toplam bulunan sayıdır", async () => {
    const r = await ara({ ifade: AD_6706, tur: "Kanun", boyut: 5 }, { bedesten: kaynak([K6706, K5352]) });
    expect(r.istekler).toEqual(UC_ISTEK);
    expect(r.govdeler[2]).toEqual({ ...r.govdeler[1], phrase: IKINCI_6706 });
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
    expect(r.nolar).toEqual(["6706"]);
    expect(r.notlar("sapka:")).toEqual([`${SAPKA} arandı: adı tutan 1 belge başa eklendi`]);
    expect(r.onbellek.some((k) => k.includes("6706"))).toBe(true);
  });

  test("metin sonuçları gürültüyse belge başa eklenir; toplam ilk metin isteğinin sayısı kalır, ikincinin gürültüsü eklenmez", async () => {
    const r = await ara({ ifade: AD_6706 }, { bedesten: kaynak([...GURULTU, BASKA, K6706], 37) });
    expect(r.istekler).toEqual(UC_ISTEK);
    expect(r.nolar).toEqual(["6706", "1111", "2222"]);
    expect(r.zarf.toplam).toBe(37);
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 37 }]);
  });

  test("ajanın yazdığı şapka ad aramasında kalır: ad şapkalı kayıtlıysa tek istek, şapkasız kayıtlıysa metin araması bulur", async () => {
    const sapkali = "Cezaî Konularda Uluslararası Adlî İş Birliği Kanunu";
    const tek = await ara({ ifade: sapkali }, { bedesten: kaynak([...GURULTU, K6706]) });
    expect(tek.istekler).toEqual([{ ad: sapkali }]);
    expect(tek.nolar).toEqual(["6706"]);
    const r = await ara({ ifade: "Adlî Sicil Kanunu" }, { bedesten: kaynak([belge("9999", "DENEME KANUNU", "adli sicil"), K5352]) });
    expect(r.istekler).toEqual([{ ad: "Adlî Sicil Kanunu" }, { phrase: "Adli Sicil Kanunu" }]);
    expect(r.nolar[0]).toBe("5352");
  });

  test("işleçli ifadede ad araması yoktur; dışlanan terim ikinci istekte de dışlanır", async () => {
    const yonetmelik = belge("4444", "ADLÎ SİCİL KANUNU", "yönetmelik");
    const r = await ara({ ifade: "Adli Sicil Kanunu -yönetmelik" }, { bedesten: kaynak([yonetmelik]) });
    expect(r.istekler).toEqual([{ phrase: "Adli Sicil Kanunu -yönetmelik" }, { phrase: "Sicil Kanunu -yönetmelik" }]);
    expect(r.nolar).toEqual([]);
  });

  test("ikinci yanıtın uyarıları yalnız ondan belge alındıysa taşınır", async () => {
    const uyarili = (...belgeler: Belge[]): Yanit => (istek, sira) => {
      const y = kaynak(belgeler)(istek);
      return sira === 3 && y.tamam ? { tamam: true, veri: { ...(y.veri as { ogeler: MevzuatKunye[]; toplam: number }), uyarilar: ["tertip_bilinmiyor"] } } : y;
    };
    expect((await ara({ ifade: AD_6706 }, { bedesten: uyarili(K6706) })).zarf).toMatchObject({ uyari: ["tertip_bilinmiyor"], agent_action_hint: "proceed_with_caveat" });
    expect((await ara({ ifade: AD_6706 }, { bedesten: uyarili(...GURULTU) })).zarf.uyari).toEqual([]);
  });

  test("adı tutan belge bulunamazsa ilk sonuç değişmez ve bu söylenir; çıkarılan sözcükler adda yine aranır", async () => {
    const yakinAd = belge("4444", "BAZI KONULARDA ULUSLARARASI İŞ BİRLİĞİ KANUNU"); // giden ifadenin her sözcüğünü taşır, `cezai` ile `adli`yi taşımaz
    const r = await ara({ ifade: AD_6706 }, { bedesten: kaynak([...GURULTU, BASKA, yakinAd]) });
    expect(r.istekler).toEqual(UC_ISTEK);
    expect(r.nolar).toEqual(["1111", "2222"]);
    expect(r.zarf.toplam).toBe(2);
    expect(r.notlar("sapka:")).toEqual([`${SAPKA} arandı: adı tutan belge bulunamadı`]);
  });

  test("ikinci istek belgeyi getirirse arşivin madde araması yedeğe girmez; istekler boşsa girer", async () => {
    await ara({ ifade: AD_6706 }, { bedesten: kaynak([K6706]) }, { arsiv: true });
    expect(arsivKolu.cagri).toBe(0);
    await ara({ ifade: AD_6706 }, { bedesten: kaynak([]) }, { arsiv: true });
    expect(arsivKolu.cagri).toBe(1);
  });
});

describe("`hükûmet`: üç yazımın üçü de belgeyi getirir, kayıt hangi yazımla olursa olsun", () => {
  const K7523 = belge("7523", "TÜRKİYE CUMHURİYETİ HÜKÜMETİ İLE UKRAYNA HÜKÜMETİ ARASINDA ANLAŞMANIN ONAYLANMASININ UYGUN BULUNDUĞUNA DAİR KANUN");
  const K7453 = belge("7453", "TÜRKİYE CUMHURİYETİ HÜKÛMETİ İLE ETİYOPYA HÜKÛMETİ ARASINDA ANLAŞMANIN ONAYLANMASININ UYGUN BULUNDUĞUNA DAİR KANUN");
  const ANAN = belge("1111", "BİRİNCİ DENEME KANUNU", "türkiye cumhuriyeti hükümeti ile ukrayna ve etiyopya");

  test.each([["Ukrayna", "7523"], ["Etiyopya", "7453"]])("%s", async (ulke, no) => {
    for (const yazim of ["Hükümeti", "Hükûmeti", "Hükumeti"]) {
      const r = await ara({ ifade: `Türkiye Cumhuriyeti ${yazim} ile ${ulke}` }, { bedesten: kaynak([ANAN, K7523, K7453]) });
      expect(r.nolar[0], yazim).toBe(no);
      expect(r.zarf.uyari, yazim).toEqual([]);
    }
  });

  test("not öbür yazımı bir kez söyler: ad ve metin aramasında; numara yolunda ve aile yokken düşmez", async () => {
    const YAZIM = "yazim: kaynak «Hükümeti» ile «Hükûmeti» yazımını ayrı arar; aradığınız çıkmadıysa öbür yazımla da arayın";
    const ad = await ara({ ifade: "Türkiye Cumhuriyeti Hükümeti" }, { bedesten: kaynak([K7523, K7453]) });
    expect(ad.nolar).toEqual(["7523"]);
    expect(ad.notlar("yazim:")).toEqual([YAZIM]);
    expect(ad.notlar("arama_yolu:")[0]).not.toContain("ayrı sayar"); // aynı şeyi iki kez söylemez
    expect((await ara({ ifade: "Türkiye Hükumeti ile Ukrayna" }, { bedesten: kaynak([K7523]) })).notlar("yazim:")).toEqual([YAZIM]);
    expect((await ara({ ifade: "+Hükümeti +Ukrayna" }, { bedesten: kaynak([K7523]) })).notlar("yazim:")).toEqual([YAZIM]);
    expect((await ara({ ifade: "7523 sayılı Türkiye Cumhuriyeti Hükümeti ile Ukrayna Kanunu" }, { bedesten: kaynak([K7523]) })).notlar("yazim:")).toEqual([]);
    expect((await ara({ ifade: "Adli Sicil Kanunu" }, { bedesten: kaynak([K5352]) })).notlar("yazim:")).toEqual([]);
  });
});

describe("adı tutan belge seri numarasıyla da aranan belgedir", () => {
  const IFADE = "Değerli Kağıtlar Kanunu Genel Tebliği (Seri No: 55)";
  const teblig = (no: string, ad: string, metin = "") => belge(no, `${ad} KANUNU GENEL TEBLİĞİ (SERİ NO: ${no})`, metin, "TEBLIGLER");
  const S55 = teblig("55", "DEĞERLİ KÂĞITLAR");
  const ANAN_55 = "değerli kağıtlar kanunu genel tebliği seri no 55";

  test("55'i metninde anan 56, aranan tebliğ sayılmaz: şapkalı kayıtlı 55 ikinci istekle ve tek başına gelir", async () => {
    const r = await ara({ ifade: IFADE }, { bedesten: kaynak([teblig("56", "DEĞERLİ KAĞITLAR", ANAN_55), S55]) });
    expect(r.istekler).toHaveLength(2);
    expect(r.nolar).toEqual(["55"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("yalnız 55'i anan şapkalı 56 varsa «bulunamadı» denir, 56 onun yerine geçmez", async () => {
    const r = await ara({ ifade: IFADE }, { bedesten: kaynak([teblig("56", "DEĞERLİ KÂĞITLAR", ANAN_55)]) });
    expect(r.nolar).toEqual(["56"]);
    expect(r.zarf.uyari).toEqual(["eslesme_belirsiz"]);
    expect(r.notlar("eslesme_belirsiz:")).toEqual(["eslesme_belirsiz: 55 numaralı, bu adda tebliğ bulunamadı; ad numarasız arandı"]);
  });
});

test("dışlanan şapkalı sözcük, adı şapkalı kayıtlı belgeyi de dışlar", async () => {
  const K4636 = belge("4636", "MİLLÎ SAVUNMA BAKANLIĞI AKARYAKIT İKMAL TESİSLERİ KANUNU");
  const K1325 = belge("1325", "MİLLİ SAVUNMA BAKANLIĞI GÖREV VE TEŞKİLATI KANUNU");
  const BASKA_BAKANLIK = belge("3333", "SAVUNMA BAKANLIĞI DENEME KANUNU");
  const r = await ara({ ifade: "Savunma Bakanlığı -millî" }, { bedesten: kaynak([K4636, K1325, BASKA_BAKANLIK]) });
  expect(r.nolar).toEqual(["3333"]);
  expect(r.notlar("sorgu_dili:")).toEqual(["sorgu_dili: kaynağa giden ifade: Savunma Bakanlığı -millî -milli"]);
});

describe("ikinci metin isteği yalnız gerekince gider", () => {
  const sapkasizGitmez = async (girdi: Record<string, unknown>, yanitlar: Record<string, Yanit>, istekSayisi: number, ozel: Ozel = {}) => {
    const r = await ara(girdi, yanitlar, ozel);
    expect(r.istekler, JSON.stringify(girdi)).toHaveLength(istekSayisi);
    expect(r.notlar("sapka:"), JSON.stringify(girdi)).toEqual([]);
    return r;
  };

  test("adı tutan belge metin sonucundaysa gitmez; değişiklik kanunu adı tutan sayılmaz", async () => {
    await sapkasizGitmez({ ifade: "Adlî Sicil Kanunu" }, { bedesten: kaynak([belge("9999", "DENEME KANUNU", "adli sicil"), K5352]) }, 2);
    const degisiklik = belge("5560", "ADLİ SİCİL KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "adli sicil kanunu");
    const r = await ara({ ifade: "Adli Sicil Kanunu" }, { bedesten: kaynak([degisiklik, belge("5352", "ADLÎ SİCİL KANUNU")]) });
    expect(r.nolar).toEqual(["5352", "5560"]);
  });

  test("şapka taşıyabilecek aranan sözcük yoksa, geriye ayırt edici sözcük kalmıyorsa, üç istek dolduysa ya da sayfa 1 değilse gitmez", async () => {
    for (const [girdi, istekSayisi] of [
      [{ ifade: "Türk Borçlar Kanunu" }, 2],
      [{ ifade: "Sicil Kanunu -adli" }, 1],
      [{ ifade: "İskan Kanunu" }, 2],
      [{ ifade: AD_6706, mevzuat_no: "6706" }, 3], // numara, ad, metin
      [{ ifade: AD_6706, sayfa: 2 }, 2],
      [{ mevzuat_no: "6706" }, 1],
    ] as const)
      await sapkasizGitmez(girdi, { bedesten: kaynak([]) }, istekSayisi);
  });

  test("Bedesten yanıtı sağlıklı değilse gitmez: hata, engel sonrası boş, bozuk kanarya", async () => {
    await sapkasizGitmez({ ifade: AD_6706 }, { bedesten: (istek, sira) => (sira === 1 ? kaynak([])(istek) : { tamam: false, sebep: "http_500" }) }, 2);
    expect((await sapkasizGitmez({ ifade: AD_6706 }, { bedesten: kaynak([]) }, 1, { durumlar: BOZUK_KANARYA })).zarf.durum).toBe("kaynak_erisilemedi");
  });
});

describe("ikinci metin isteği yanıt vermezse ilk sonuç bozulmaz", () => {
  test.each<[string, Yanit, string]>([
    ["kaynak hatası", { tamam: false, sebep: "zaman_asimi" }, " (zaman_asimi)"],
    ["öğe yok ama toplam var", { tamam: true, veri: { ogeler: [], toplam: 5, uyarilar: [] } }, ""],
  ])("%s: sonuçlar, durum ve toplam aynı kalır; not «aranamadı» der, «bulunamadı» demez", async (_, yanit, sebep) => {
    const r = await ara({ ifade: AD_6706 }, { bedesten: (istek, sira) => (sira < 3 ? kaynak(GURULTU, 37)(istek) : typeof yanit === "function" ? yanit(istek, sira) : yanit) });
    expect(r.istekler).toEqual(UC_ISTEK);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 37, uyari: [] });
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 37 }]);
    expect(r.nolar).toEqual(["1111", "2222"]);
    expect(r.notlar("sapka:")).toEqual([`${SAPKA} aranamadı${sebep}`]);
  });

  test("araç bütçesi dolduysa ikinci istek kaynağa gitmez; bütün istekler tek bütçeyi paylaşır ve bütçe bırakılır", async () => {
    let simdi = Date.UTC(2026, 11, 22, 9, 0, 0);
    let kurulan = 0;
    let birakilan = 0;
    const saat: Saat = {
      simdi: () => simdi,
      bekle: (_ms, iptal) => {
        kurulan++;
        return new Promise((coz) => iptal?.addEventListener("abort", () => (birakilan++, coz()), { once: true }));
      },
    };
    const r = await ara({ ifade: AD_6706 }, { bedesten: (istek, sira) => { if (sira === 2) simdi += 51_000; return kaynak(GURULTU)(istek); } }, { saat });
    expect(r.istekler).toEqual(UC_ISTEK.slice(0, 2));
    expect([kurulan, birakilan]).toEqual([1, 1]);
    expect(r.nolar).toEqual(["1111", "2222"]);
    expect(r.notlar("sapka:")[0]).toContain("yeniden aranamadı");
  });
});

// --- 0 sonuç -----------------------------------------------------------------------------------------------------------

describe("0 sonuç «mevzuat yok» demek olmayabilir: sorgu_dar_olabilir", () => {
  test("ifadeyi biz değiştirdiysek düşer (karar_ara kuralının aynısı)", async () => {
    for (const [ifade, numarayla] of [["e-ticaret yönetmeliği", false], ["Türk Borçlar Kanunu'nun", true], ["Lâyiha Usûlü Kanunu", true]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak([]) });
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", toplam: 0, uyari: [DAR], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(`${DAR}:`), ifade).toHaveLength(1);
      expect(r.notlar(`${DAR}:`)[0]!.includes("mevzuat_no"), ifade).toBe(numarayla); // yönetmeliğin bilinen numarası mevzuat_no değildir
    }
  });

  test("şapka taşıyabilecek sözcük var ama onsuz arama yapılamadıysa da düşer: hata, ayırt edici sözcük yok, üç istek doldu", async () => {
    const hatali: Yanit = (istek, sira) => (sira < 3 ? kaynak([])(istek) : { tamam: false, sebep: "http_500" });
    expect((await ara({ ifade: AD_6706 }, { bedesten: hatali })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: [DAR] });
    expect((await ara({ ifade: "İskan Kanunu" }, { bedesten: kaynak([]) })).zarf.uyari).toEqual([DAR]);
    expect((await ara({ ifade: AD_6706, mevzuat_no: "6706" }, { bedesten: kaynak([]) })).zarf.uyari).toContain(DAR);
  });

  test("istekler yanıt verdiyse ve ifade değişmediyse düşmez; sonuç varsa (ifade değişse de) ve 0 kanıt değilse de düşmez", async () => {
    expect((await ara({ ifade: "Türk Borçlar Kanunu" }, { bedesten: kaynak([]) })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: [], agent_action_hint: "auto_proceed" });
    expect((await ara({ ifade: AD_6706 }, { bedesten: kaynak([]) })).zarf.uyari).toEqual([]);
    expect((await ara({ ifade: "Adlî Sicil Kanunu" }, { bedesten: kaynak([K5352]) })).zarf.uyari).toEqual([]);
    expect((await ara({ ifade: "Adlî Sicil Kanunu" }, { bedesten: { tamam: false, sebep: "http_500" } })).zarf.uyari).toEqual([]);
    expect((await ara({ mevzuat_no: "6706" }, { bedesten: kaynak([]) })).zarf.uyari).toEqual([]);
    const ekli = await ara({ ifade: `${AD_6706}'nun` }, { bedesten: kaynak([K6706]) }); // ilk iki istek 0, belgeyi şapkasız istek getiriyor
    expect(ekli.istekler).toEqual(UC_ISTEK);
    expect(ekli.zarf).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed" });
  });
});
