// `mevzuat_ara`da kanunun adıyla birlikte yazılan konu (tur 6, şerit N): canlı kaynakta yalnız kanun, arşivin maddelerinde yalnız konu aranır; ilk sonuç anılan kanundur. Düz Node: sahte bekçi (`sahte-mevzuat.ts`), arşiv kolu
// sahtedir; gerçek D1'le sınaması `arsiv/ara-kanun.workers.test.ts`tedir. İfadenin okunuşu: `adli-konu.test.ts`.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { MevzuatKunye } from "../src/tipler";
import type { ArsivKolu } from "../src/zarf";
import { belge, kunyeler, mevzuatAraDene, sahteBedesten, type Belge } from "./sahte-mevzuat";

const BOS: ArsivKolu = { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
const arsiv = vi.hoisted(() => ({ istekler: [] as Record<string, unknown>[], kol: null as unknown }));
vi.mock("../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/mevzuat-kolu")>()),
  arsivMevzuatAra: async (_: unknown, { ifade, kanun, boyut }: Record<string, unknown>) => {
    arsiv.istekler.push({ ifade, ...(kanun === undefined ? {} : { kanun }), boyut });
    return arsiv.kol;
  },
}));
beforeEach(() => {
  arsiv.istekler = [];
  arsiv.kol = BOS;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const arsivKunyesi = (no: string, ad: string, ...maddeler: string[]): MevzuatKunye => ({
  ...kunyeler([belge(no, ad)])[0]!,
  kimlik: `arsiv:${no}`,
  kaynak_kolu: "arsiv_tohum",
  alinma_zamani: "2026-12-15T00:00:00+03:00",
  arsiv_skoru: 0.03,
  tamlik: "tam",
  ...(maddeler.length === 0 ? {} : { eslesen_maddeler: maddeler.map((m) => ({ madde_no: m, tr_uri: `tr://kanun/${no}/m${m}`, alinti: "…", skor: 0.03 })) }),
});
const kol = (...ogeler: MevzuatKunye[]): ArsivKolu => ({ ...BOS, ogeler });

const TBK = belge("6098", "TÜRK BORÇLAR KANUNU");
const IIK: Belge = { ...belge("2004", "İCRA VE İFLAS KANUNU"), tertip: "3", tr_uri: null };
/** İfadelerin tümünü metninde anan belge: bugün ifadenin bütünü arandığında gelen budur. */
const ANAN = belge("7036", "İŞ MAHKEMELERİ KANUNU", "TBK 6098 Türk Borçlar Kanunu 344 madde kira bedelinin tespiti İcra ve İflas Kanunu İİK 2004 257 ihtiyati haciz İmar Kanunu yapı ruhsatı 4735 Kamu İhale Kanunu itiraz");
const KAYNAK = sahteBedesten([ANAN, belge("6098", "BİR İLİN KAMULAŞTIRMA KARARI", "", "CB_KARAR"), TBK, belge("6101", "TÜRK BORÇLAR KANUNUNUN YÜRÜRLÜĞÜ VE UYGULAMA ŞEKLİ HAKKINDA KANUN"), IIK, belge("3194", "İMAR KANUNU"), belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU"), belge("4734", "KAMU İHALE KANUNU")]);
const ara = (girdi: Record<string, unknown> | string, bedesten: Parameters<typeof mevzuatAraDene>[1][string] = KAYNAK, ozel = {}) => mevzuatAraDene(typeof girdi === "string" ? { ifade: girdi } : girdi, { bedesten }, { arsiv: true, ...ozel });
const MADDELI = kol(arsivKunyesi("6098", "TÜRK BORÇLAR KANUNU", "344", "345"), arsivKunyesi("193", "GELİR VERGİSİ KANUNU", "73"));
const BELIRSIZ = "eslesme_belirsiz";

describe("canlı kaynakta yalnız kanun, arşivde yalnız konu aranır", () => {
  test("her yazımda tek canlı istek numarayladır; arşive konu ve kanun aynı anda gider, en çok 5 kayıt istenir", async () => {
    for (const ifade of ["TBK kira bedelinin tespiti", "Türk Borçlar Kanunu kira bedelinin tespiti", "Türk Borçlar Kanununa göre kira bedelinin tespiti", "6098 kira bedelinin tespiti", "6098 sayılı Kanun kira bedelinin tespiti", "kira bedelinin tespiti Türk Borçlar Kanunu", "kira bedelinin tespiti (TBK)"]) {
      arsiv.istekler = [];
      let ilkIstekte = -1;
      const r = await ara(ifade, (istek, sira) => (sira === 1 && (ilkIstekte = arsiv.istekler.length), KAYNAK(istek)));
      expect(r.istekler, ifade).toEqual([{ no: "6098" }]);
      expect(arsiv.istekler, ifade).toEqual([{ ifade: "kira bedelinin tespiti", kanun: { no: "6098" }, boyut: 5 }]);
      expect(ilkIstekte, ifade).toBe(1);
      expect(r.nolar, ifade).toEqual(["6098"]);
    }
  });

  test("boyut ya da icerik: true yazılmışsa arşivin sınırı boyuttur", async () => {
    for (const [g, boyut] of [[{ boyut: 10 }, 10], [{ boyut: 3 }, 3], [{ icerik: true }, 10]] as const) {
      arsiv.istekler = [];
      await ara({ ifade: "TBK kira bedelinin tespiti", ...g });
      expect(arsiv.istekler, JSON.stringify(g)).toEqual([{ ifade: "kira bedelinin tespiti", kanun: { no: "6098" }, boyut }]);
    }
  });

  test("tabloda olmayan kanun adıyla bulunur, arşiv numarasıyla sonra aranır", async () => {
    let ilkIstekte = -1;
    const r = await ara("İmar Kanununa göre yapı ruhsatı", (istek, sira) => (sira === 1 && (ilkIstekte = arsiv.istekler.length), KAYNAK(istek)));
    expect(r.istekler).toEqual([{ ad: "İmar Kanunu" }]);
    expect(ilkIstekte).toBe(0);
    expect(arsiv.istekler).toEqual([{ ifade: "yapı ruhsatı", kanun: { no: "3194" }, boyut: 5 }]);
    expect(r.nolar).toEqual(["3194"]);
  });

  test("tabloda olmayan numarada arşiv canlı yanıttan sonra aranır: yanındaki söz kanunun adı olabilir", async () => {
    let ilkIstekte = -1;
    const r = await ara("3194 yapı ruhsatı", (istek, sira) => (sira === 1 && (ilkIstekte = arsiv.istekler.length), KAYNAK(istek)));
    expect([r.istekler, r.nolar, ilkIstekte]).toEqual([[{ no: "3194" }], ["3194"], 0]);
    expect(arsiv.istekler).toEqual([{ ifade: "yapı ruhsatı", kanun: { no: "3194" }, boyut: 5 }]);
  });

  test("numaranın yanındaki söz kanunun adıysa aranan kanunun kendisidir: arşive gidilmez, uyarı yok", async () => {
    arsiv.kol = MADDELI;
    for (const [ifade, no] of [["3194 imar", "3194"], ["6098 borçlar", "6098"], ["4734 kamu ihale", "4734"], ["borçlar 6098", "6098"]] as const) {
      const [r, sade] = [await ara(ifade), await ara(`${no} sayılı Kanun`)];
      expect([r.istekler, r.nolar[0], r.zarf.uyari, r.zarf.agent_action_hint], ifade).toEqual([[{ no }], no, [], "auto_proceed"]);
      expect([r.nolar, r.notlar("arama_yolu:")], ifade).toEqual([sade.nolar, sade.notlar("arama_yolu:")]);
    }
    expect(arsiv.istekler).toEqual([]);
  });

  test("aynı numaralı iki kanundan adı konuyu taşıyan aranıyordur", async () => {
    const [DMK, HARITA] = [belge("657", "DEVLET MEMURLARI KANUNU"), belge("657", "HARİTA GENEL MÜDÜRLÜĞÜ İLE İLGİLİ BAZI DÜZENLEMELER HAKKINDA KANUN")];
    const kaynak = sahteBedesten([DMK, HARITA, belge("657", "DİSİPLİN İŞLEMLERİ KARARI", "", "CB_KARAR")]);
    const ilk = async (ifade: string) => ((await ara(ifade, kaynak)).zarf.sonuclar[0] as MevzuatKunye | undefined)?.ad;
    expect(await ilk("Harita Genel Müdürlüğü ile İlgili Bazı Düzenlemeler 657")).toBe(HARITA.ad);
    expect((await ara("657 harita genel müdürlüğü", kaynak)).notlar("arama_yolu: ifadede anılan kanun")).toEqual([]);
    expect([await ilk("657 disiplin cezası"), await ilk("657 disiplin")]).toEqual([DMK.ad, DMK.ad]); // tablodaki numara kararın değildir
  });

  test("numara, adı konuyu taşıyan başka türde bir belgeninse kanun aranmıyordur", async () => {
    const KARAR = belge("3350", "İTHALAT REJİMİ KARARI", "3350 ithalat rejimi", "CB_KARAR");
    const r = await ara("3350 ithalat rejimi", sahteBedesten([belge("3350", "BİR İLÇE KURULMASI HAKKINDA KANUN"), KARAR]));
    expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur)).toEqual(["CB_KARAR"]);
    expect(r.notlar("arama_yolu: ifadedeki numarayla")).toEqual([]);
    expect(arsiv.istekler.some((i) => "kanun" in i)).toBe(false);
    expect((await ara("3350 ilçe sınırları", sahteBedesten([belge("3350", "BİR İLÇE KURULMASI HAKKINDA KANUN"), KARAR]))).zarf.sonuclar.map((k) => (k as MevzuatKunye).tur)).toEqual(["KANUN"]);
  });

  test("icerik: true ise belge metinleri de konuyla aranır, sonuçları maddelerin ardındadır", async () => {
    arsiv.kol = MADDELI;
    const r = await ara({ ifade: "TBK kira bedelinin tespiti", icerik: true });
    expect(r.istekler).toEqual([{ no: "6098" }, { phrase: "kira bedelinin tespiti" }]);
    expect(r.nolar).toEqual(["6098", "193", "7036"]);
    arsiv.istekler = [];
    expect((await ara({ ifade: "TBK 344 kira bedelinin tespiti", icerik: true })).istekler).toEqual([{ no: "6098" }, { phrase: "kira bedelinin tespiti" }]); // madde numarası metinde aranmaz
  });
});

describe("sıra ve notlar", () => {
  test("ilk sonuç anılan kanundur (canlı künye, arşivin maddeleri), ardından konunun öbür kanunları; aynı numaralı karar ve ifadeyi anan belge gelmez", async () => {
    arsiv.kol = MADDELI;
    const r = await ara("TBK kira bedelinin tespiti");
    expect(r.nolar).toEqual(["6098", "193"]);
    expect(r.zarf.sonuclar[0]).toMatchObject({ kimlik: "bedesten_mevzuat:6098", kaynak_kolu: "canli", eslesen_maddeler: [{ tr_uri: "tr://kanun/6098/m344" }, { tr_uri: "tr://kanun/6098/m345" }] });
    expect(r.zarf).toMatchObject({ toplam: 2, uyari: [], durum: "sonuc_var" });
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadede anılan kanun numarayla arandı (6098 = TÜRK BORÇLAR KANUNU), konusu arşivin kanun maddelerinde («kira bedelinin tespiti»); ilk sonuç anılan kanundur, öbürleri aynı konuyu düzenleyen kanunlar"]);
    expect(r.notlar("eslesen_maddeler")).toEqual(["eslesen_maddeler alıntıları arşiv kopyasındandır (alınma tarihi 2026-12-15); yürürlükteki metin için mevzuat_getir(tr_uri: tr://kanun/6098/m344, depth: full)"]);
  });

  test("yalnız anılan kanunun maddesi geldiyse sonuç kesindir: uyarı yok, auto_proceed", async () => {
    arsiv.kol = kol(arsivKunyesi("6098", "TÜRK BORÇLAR KANUNU", "344"));
    const r = await ara("TBK kira bedelinin tespiti");
    expect(r.nolar).toEqual(["6098"]);
    expect(r.zarf).toMatchObject({ toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
  });

  test("kanunda eşleşen madde yoksa kanun yine başta, auto_proceed denmez; not kanunun içinde aramayı gösterir", async () => {
    for (const [ad, sahte] of Object.entries({ bos: BOS, oburu: kol(arsivKunyesi("193", "GELİR VERGİSİ KANUNU", "73")), cetvel: kol(arsivKunyesi("6098", "TÜRK BORÇLAR KANUNU")) })) {
      arsiv.kol = sahte;
      const r = await ara("TBK kira bedelinin tespiti");
      expect(r.nolar[0], ad).toBe("6098");
      expect(r.zarf.uyari, ad).toContain(BELIRSIZ);
      expect(r.zarf.agent_action_hint, ad).toBe("proceed_with_caveat");
      expect(r.notlar(BELIRSIZ), ad).toEqual(["eslesme_belirsiz: 6098 = TÜRK BORÇLAR KANUNU içinde «kira bedelinin tespiti» ile eşleşen madde gelmedi (arşivde bu kanunun metni olmayabilir); kanunun metninde aramak için mevzuat_getir(tr_uri: tr://kanun/6098, depth: extract, sorgu: kira bedelinin tespiti)"]);
    }
  });

  test("eski seri kanunun tr:// adresi yoktur: çağrı mevzuat_no ile yazılır; arşivdeki aynı numaralı kanun onun değildir", async () => {
    arsiv.kol = kol(arsivKunyesi("2004", "BAŞKA BİR KANUN", "5"), arsivKunyesi("6183", "AMME ALACAKLARININ TAHSİL USULÜ HAKKINDA KANUN", "13"));
    const r = await ara("İİK ihtiyati haciz");
    expect(r.nolar).toEqual(["2004", "6183"]);
    expect(r.zarf.sonuclar[0]).toMatchObject({ ad: "İCRA VE İFLAS KANUNU" });
    expect(r.notlar(BELIRSIZ)[0]).toContain("mevzuat_getir(mevzuat_no: 2004, depth: extract, sorgu: ihtiyati haciz)");
  });

  test("canlının bulduğu 1960 öncesi kanunun kimliği arşive bildirilir: numara tek başına güncel adaşını gösterir (3201)", async () => {
    const EMNIYET: Belge = { ...belge("3201", "EMNİYET TEŞKİLAT KANUNU"), tertip: "3", tr_uri: null };
    for (const ifade of ["Emniyet Teşkilat Kanunu polis rütbeleri", "3201 sayılı Emniyet Teşkilat Kanunu polis rütbeleri"]) {
      arsiv.istekler = [];
      await ara(ifade, sahteBedesten([EMNIYET]));
      expect(arsiv.istekler.at(-1), ifade).toEqual({ ifade: "polis rütbeleri", kanun: { no: "3201", kimlik: EMNIYET.kimlik }, boyut: 5 });
    }
  });

  test("madde de yazılmışsa arşivde yalnız konu aranır, madde ayrıca bildirilir; konuyu tutan maddenin metnini getirecek çağrı yazılır", async () => {
    arsiv.kol = { ...kol(arsivKunyesi("6098", "TÜRK BORÇLAR KANUNU", "344")), istenenMadde: { no: "6098", eslesme: "tutuyor" } };
    const r = await ara("TBK 344 kira bedelinin tespiti");
    expect(arsiv.istekler).toEqual([{ ifade: "kira bedelinin tespiti", kanun: { no: "6098", madde: "344" }, boyut: 5 }]);
    expect(r.nolar).toEqual(["6098"]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadede anılan kanun numarayla arandı (6098 = TÜRK BORÇLAR KANUNU), konusu arşivin kanun maddelerinde («kira bedelinin tespiti»)", "arama_yolu: maddenin metni: mevzuat_getir(tr_uri: tr://kanun/6098/m344)"]);
    expect(r.zarf.agent_action_hint).toBe("auto_proceed");
    expect((await ara("HMK 305/A tavzih", sahteBedesten([belge("6100", "HUKUK MUHAKEMELERİ KANUNU")]))).istekler).toEqual([{ no: "6100" }]);
    expect(arsiv.istekler.at(-1)).toEqual({ ifade: "tavzih", kanun: { no: "6100", madde: "305/A" }, boyut: 5 });
    // Tabloda olmayan kanunun numarası canlı yanıttan gelir; eşleşme yine onun maddesinindir
    arsiv.kol = { ...kol(arsivKunyesi("3194", "İMAR KANUNU", "21")), istenenMadde: { no: "3194", eslesme: "tutuyor" } };
    const imar = await ara("İmar Kanunu m. 21 yapı ruhsatı");
    expect([imar.istekler, imar.nolar, imar.notlar(BELIRSIZ), imar.zarf.agent_action_hint]).toEqual([[{ ad: "İmar Kanunu" }], ["3194"], [], "auto_proceed"]);
    expect(imar.notlar("arama_yolu: maddenin metni")).toEqual(["arama_yolu: maddenin metni: mevzuat_getir(tr_uri: tr://kanun/3194/m21)"]);
  });

  test("istenen madde konuyu tutmuyorsa çağrı yalnız doğrulamak içindir; ne olduğunu arşiv söyler, bilinmeyen söylenmez", async () => {
    const [KIRA, GVK] = [arsivKunyesi("6098", "TÜRK BORÇLAR KANUNU", "344", "345"), arsivKunyesi("193", "GELİR VERGİSİ KANUNU", "73")];
    const [adi, cagri] = ["eslesme_belirsiz: 6098 = TÜRK BORÇLAR KANUNU", "mevzuat_getir(tr_uri: tr://kanun/6098/m344)"];
    for (const [eslesme, not] of [
      ["tasimiyor", `${adi} madde 344: arşivdeki metni «kira bedelinin tespiti» sözünü taşımıyor; maddeyi açıp doğrulayın: ${cagri}`],
      ["zayif", `${adi} madde 344: arşivdeki metni «kira bedelinin tespiti» konusuyla zayıf eşleşiyor; maddeyi açıp doğrulayın: ${cagri}`],
      ["yok", `${adi}: arşivdeki metinde madde 344 yok; numara eski kanunun olabilir, doğrulamak için ${cagri}`],
    ] as const) {
      arsiv.kol = { ...kol(KIRA, GVK), istenenMadde: { no: "6098", eslesme } };
      const r = await ara("TBK 344 kira bedelinin tespiti");
      expect([r.nolar, r.notlar(BELIRSIZ)], eslesme).toEqual([["6098", "193"], [not]]);
      expect(r.zarf, eslesme).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining([BELIRSIZ]) });
      expect(r.notlar("arama_yolu:").join(), eslesme).not.toContain("maddenin metni");
    }
    // Arşivde metni olmayan kanun
    arsiv.kol = BOS;
    const iik = await ara("İİK 257 ihtiyati haciz");
    expect(iik.nolar).toEqual(["2004"]);
    expect(iik.notlar(BELIRSIZ)).toEqual([expect.stringMatching(/eşleşen madde gelmedi .*; madde 257 doğrulanmadı, doğrulamak için mevzuat_getir\(mevzuat_no: 2004, madde: 257\)$/u)]);
    expect(iik.notlar("arama_yolu:").join()).not.toContain("maddenin metni");
    expect(iik.zarf.agent_action_hint).toBe("proceed_with_caveat");
    // Eski seri kanunun arşivdeki adaşı (aynı numara, başka kanun): ne maddesi ne de maddesizliği anılan kanunundur
    for (const eslesme of ["tutuyor", "zayif", "tasimiyor", "yok"]) {
      arsiv.kol = { ...kol(arsivKunyesi("2004", "ARŞİVDEKİ ADAŞ KANUN", "257")), istenenMadde: { no: "2004", eslesme } };
      const adasli = await ara("İİK 257 ihtiyati haciz");
      expect([adasli.nolar, adasli.notlar(BELIRSIZ), adasli.zarf.agent_action_hint], eslesme).toEqual([["2004"], iik.notlar(BELIRSIZ), "proceed_with_caveat"]);
      expect(adasli.notlar("arama_yolu:").join(), eslesme).not.toContain("maddenin metni");
    }
  });

  test("arşiv kapalıysa ya da düştüyse kanun yine gelir", async () => {
    const kapali = await ara("TBK kira bedelinin tespiti", KAYNAK, { arsiv: false });
    expect([kapali.nolar, kapali.zarf.uyari]).toEqual([["6098"], ["konu_aranmadi", BELIRSIZ]]);
    expect(kapali.notlar("konu:")).toEqual(["konu: arşiv bu ortamda kapalı; madde araması yapılamadı"]);
    arsiv.kol = { ...BOS, uyarilar: ["arsiv_kolu_hata/zaman_asimi"], basarisiz: "zaman_asimi" };
    const dustu = await ara("TBK kira bedelinin tespiti");
    expect([dustu.nolar, dustu.zarf.uyari]).toEqual([["6098"], ["arsiv_kolu_hata/zaman_asimi", BELIRSIZ]]);
  });
});

// Hangi kanunun önde olduğunu arşiv kolu söyler (`ortak`); gerçek aramayla sınaması `arsiv/mevzuat-araclari.workers.test.ts`tedir.
describe("kısaltma yürürlükteki iki kanunu gösteriyorsa (`TMK`: 4721 ve 3713)", () => {
  const ADLARI = { "4721": "TÜRK MEDENİ KANUNU", "3713": "TERÖRLE MÜCADELE KANUNU" } as const;
  const IKISI = sahteBedesten([belge("4721", ADLARI["4721"]), belge("3713", "BİR ATAMA KARARI", "", "CB_KARAR"), belge("3713", ADLARI["3713"])]);
  const ortakKol = (oburOnde: boolean, kesin: boolean, ...ogeler: MevzuatKunye[]) => ({ ...kol(...ogeler), ortak: { oburOnde, kesin } });
  const [MEDENI, TEROR] = [arsivKunyesi("4721", ADLARI["4721"], "7", "981"), arsivKunyesi("3713", ADLARI["3713"], "7")];
  const IKI_ISTEK = [{ no: "4721" }, { no: "3713" }];

  test("konu tablodaki kanunda belirgin önde: tek istek, uyarı yok; arşive öbür kanun da bildirilir", async () => {
    arsiv.kol = ortakKol(false, true, MEDENI);
    const r = await ara("TMK zilyetliğin korunması", IKISI);
    expect(arsiv.istekler).toEqual([{ ifade: "zilyetliğin korunması", kanun: { no: "4721", obur: "3713" }, boyut: 5 }]);
    expect([r.istekler, r.nolar, r.zarf.uyari, r.zarf.agent_action_hint]).toEqual([[{ no: "4721" }], ["4721"], [], "auto_proceed"]);
  });

  test("öbür kanunda belirgin önde: ilk sonuç odur, canlı künyesiyle; tablodaki ardından gelir", async () => {
    arsiv.kol = { ...ortakKol(true, true, TEROR, MEDENI), istenenMadde: { no: "3713", eslesme: "tutuyor" } };
    const r = await ara("TMK 7/2 terör örgütü propagandası", IKISI);
    expect([r.istekler, r.nolar, r.zarf.uyari]).toEqual([IKI_ISTEK, ["3713", "4721"], []]);
    expect(r.zarf.sonuclar[0]).toMatchObject({ kaynak_kolu: "canli", tur: "KANUN", eslesen_maddeler: [{ tr_uri: "tr://kanun/3713/m7" }] });
    expect(r.notlar("arama_yolu:")).toEqual([
      "arama_yolu: «TMK» iki kanunun kısaltması: 4721 = TÜRK MEDENİ KANUNU, 3713 = TERÖRLE MÜCADELE KANUNU; konu («terör örgütü propagandası») arşivde 3713 sayılı kanunun maddeleriyle daha iyi eşleşti, ilk sonuç odur",
      "arama_yolu: maddenin metni: mevzuat_getir(tr_uri: tr://kanun/3713/m7)",
    ]);
  });

  test("öndeki öbür kanunun künyesi canlıdan gelmezse tablodaki kanunun maddesi yanıt diye verilmez, uyarı aranan kanunu söyler", async () => {
    const NOT = (soz: string): string => `eslesme_belirsiz: «TMK» iki kanunun kısaltması (4721 = TÜRK MEDENİ KANUNU, 3713); konu («${soz}») arşivde 3713 sayılı kanunun maddeleriyle daha iyi eşleşti ama künyesi canlı kaynaktan alınamadı: onu mevzuat_no ile arayın`;
    const dusen = (sebep: "zaman_asimi" | "hiz_siniri" | "http_503") => (istek: Parameters<typeof IKISI>[0], sira: number) => (sira === 2 ? ({ tamam: false, sebep } as const) : IKISI(istek));
    for (const [ad, kaynak] of [["zaman aşımı", dusen("zaman_asimi")], ["hız sınırı", dusen("hiz_siniri")], ["503", dusen("http_503")], ["boş", sahteBedesten([belge("4721", ADLARI["4721"])])]] as const) {
      arsiv.kol = { ...ortakKol(true, true, TEROR, MEDENI), istenenMadde: { no: "3713", eslesme: "tutuyor" } };
      const r = await ara("TMK 7/2 terör örgütü propagandası", kaynak);
      expect([r.istekler, r.nolar, r.zarf.agent_action_hint], ad).toEqual([IKI_ISTEK, ["4721", "3713"], "proceed_with_caveat"]);
      expect(r.notlar(BELIRSIZ), ad).toEqual([NOT("terör örgütü propagandası"), "eslesme_belirsiz: 4721 = TÜRK MEDENİ KANUNU: madde 7 doğrulanmadı, doğrulamak için mevzuat_getir(tr_uri: tr://kanun/4721/m7)"]);
      expect(r.notlar("arama_yolu:").join(), ad).not.toContain("maddenin metni");
      arsiv.kol = ortakKol(true, true, TEROR, MEDENI); // madde yazılmamışken de
      const maddesiz = await ara("TMK terör örgütü propagandası", kaynak);
      expect([maddesiz.nolar, maddesiz.notlar(BELIRSIZ), maddesiz.zarf.agent_action_hint], ad).toEqual([["4721", "3713"], [NOT("terör örgütü propagandası")], "proceed_with_caveat"]);
    }
  });

  test("hangisi olduğu kesin değilse uyarı düşer, not öbürünü numarası ve adıyla söyler", async () => {
    const NOT = "eslesme_belirsiz: «TMK» iki kanunun kısaltması (4721 = TÜRK MEDENİ KANUNU, 3713 = TERÖRLE MÜCADELE KANUNU), konu hangisinin arandığını kesin söylemiyor; ilk sonuç aradığınız değilse öbürünü mevzuat_no ile arayın";
    for (const [ad, sahte, nolar] of [["yakın", ortakKol(false, false, MEDENI, TEROR), ["4721", "3713"]], ["öbürü önde", ortakKol(true, false, TEROR, MEDENI), ["3713", "4721"]], ["hiçbiri", ortakKol(false, false), ["4721", "3713"]], ["arşiv düştü", { ...BOS, basarisiz: "zaman_asimi", uyarilar: ["arsiv_kolu_hata/zaman_asimi"] }, ["4721", "3713"]]] as const) {
      arsiv.kol = sahte;
      const r = await ara("TMK terör tanımı", IKISI);
      expect([r.istekler, r.nolar, r.zarf.agent_action_hint], ad).toEqual([IKI_ISTEK, nolar, "proceed_with_caveat"]);
      expect(r.notlar(BELIRSIZ), ad).toContain(NOT);
    }
    const kapali = await ara("TMK terör tanımı", IKISI, { arsiv: false });
    expect([kapali.nolar, kapali.notlar(BELIRSIZ)[0]]).toEqual([["4721", "3713"], NOT]);
  });

  test("öbür kanun canlıda yoksa numarasıyla söylenir; istek sınırı `icerik: true` ile de aşılmaz", async () => {
    arsiv.kol = ortakKol(false, false, MEDENI);
    const r = await ara("TMK terör tanımı", sahteBedesten([belge("4721", ADLARI["4721"])]));
    expect([r.nolar, r.notlar(BELIRSIZ)[0]]).toEqual([["4721"], expect.stringContaining("(4721 = TÜRK MEDENİ KANUNU, 3713)")]);
    expect((await ara({ ifade: "TMK terör tanımı", icerik: true }, IKISI)).istekler).toEqual([...IKI_ISTEK, { phrase: "terör tanımı" }]);
  });

  test("konu tablodaki kanunun adıysa kanun bellidir", async () => {
    const r = await ara("TMK medeni", IKISI);
    expect([r.istekler, r.nolar, r.zarf.uyari, arsiv.istekler]).toEqual([[{ no: "4721" }], ["4721"], [], []]);
  });
});

describe("kanun canlıda bulunamazsa", () => {
  test("numara kaynakta yoksa ya da ad tek kanunu göstermiyorsa ifadenin bütünü aranır; denemenin notu ve uyarısı kalmaz", async () => {
    const BUTUNU = (ifade: string) => [{ ad: ifade }, { phrase: ifade }];
    arsiv.kol = MADDELI; // kanunla başlatılmış arşiv araması da kullanılmaz: ifade mevzuatı anıyor, canlı künye var
    for (const [ifade, ilkIstek, kaynak] of [
      ["TBK kira bedelinin tespiti", { no: "6098" }, [ANAN]],
      ["TBK kira bedelinin tespiti", { no: "6098" }, [ANAN, belge("6098", "BİR İLİN KAMULAŞTIRMA KARARI", "", "CB_KARAR")]],
      ["İmar Kanunu yapı ruhsatı", { ad: "İmar Kanunu" }, [ANAN]],
      ["İmar Kanunu yapı ruhsatı", { ad: "İmar Kanunu" }, [ANAN, belge("3194", "İMAR KANUNU"), belge("6785", "İMAR KANUNU")]], // aynı adlı iki kanun
      ["İmar Kanunu yapı ruhsatı", { ad: "İmar Kanunu" }, [ANAN, belge("9", "BAZI İLLERDE İMAR KANUNU UYGULAMASI HAKKINDA KANUN")]],
    ] as const) {
      const r = await ara(ifade, sahteBedesten(kaynak));
      expect(r.istekler, ifade).toEqual([ilkIstek, ...BUTUNU(ifade)]);
      expect([r.nolar, r.zarf.uyari], ifade).toEqual([["7036"], []]);
      expect([r.notlar("arama_yolu:"), r.notlar(BELIRSIZ)], ifade).toEqual([[`arama_yolu: adında «${ifade}» geçen mevzuat bulunamadı; sonuçlar ifadeyi metninde anan belgeler olabilir`], []]);
    }
  });

  test("numara ile ad ayrı kanunlarınsa numaranın kanunu başta, adın sahibi de sonuçtadır ve uyarı söyler", async () => {
    const r = await ara("4735 sayılı Kamu İhale Kanunu itiraz");
    expect(r.istekler).toEqual([{ no: "4735" }, { ad: "Kamu İhale Kanunu" }]);
    expect(r.nolar).toEqual(["4735", "4734"]);
    expect(r.notlar(BELIRSIZ)[0]).toBe("eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU");
  });

  describe("tabloda olmayan kanunun tam adının yanındaki yalın sayı", () => {
    const kaynak = sahteBedesten([ANAN, belge("1475", "İŞ KANUNU"), belge("3194", "İMAR KANUNU"), belge("1319", "EMLAK VERGİSİ KANUNU"), belge("4483", "MEMURLAR VE DİĞER KAMU GÖREVLİLERİNİN YARGILANMASI HAKKINDA KANUN")]);

    test("belgesinin adı yazılan adı taşımıyorsa adın kanunu öndedir, arşiv onunla aranır ve uyarı söyler", async () => {
      const ILE = "ifadedeki ad başka bir mevzuatın adı: 7036 = İŞ MAHKEMELERİ KANUNU";
      for (const [ifade, ad, sahibi, sahibininAdi, uyari] of [
        ["İş Mahkemeleri Kanunu 1475 vergi", "İş Mahkemeleri Kanunu", "7036", "İŞ MAHKEMELERİ KANUNU", ILE],
        ["1475 İş Mahkemeleri Kanunu vergi", "İş Mahkemeleri Kanunu", "7036", "İŞ MAHKEMELERİ KANUNU", ILE],
        ["İmar Kanunu 1475 vergi", "İmar Kanunu", "3194", "İMAR KANUNU", "ifadedeki ad buna uymuyor"], // adın hiçbir sözü tutmuyor
      ] as const) {
        arsiv.istekler = [];
        const r = await ara(ifade, kaynak);
        expect([r.istekler, r.nolar], ifade).toEqual([[{ no: "1475" }, { ad }], [sahibi, "1475"]]);
        expect(arsiv.istekler, ifade).toEqual([{ ifade: "vergi", kanun: { no: sahibi }, boyut: 5 }]);
        expect(r.notlar(BELIRSIZ)[0], ifade).toBe(`eslesme_belirsiz: 1475 = İŞ KANUNU; ${uyari}`);
        expect(r.notlar("arama_yolu: ifadede anılan"), ifade).toEqual([expect.stringContaining(`anılan kanun adıyla arandı (${sahibi} = ${sahibininAdi})`)]);
        expect(r.zarf, ifade).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining([BELIRSIZ]) });
      }
    });

    test("belgesinin adı yazılan adı taşıyorsa ya da adın başka sahibi yoksa numaranın kanunudur", async () => {
      for (const [ifade, no, konu, istekler] of [
        ["İş Mahkemeleri Kanunu 7036 vergi", "7036", "vergi", [{ no: "7036" }]],
        ["Emlak Vergisi Kanunu 1319 ihbar süresi", "1319", "ihbar süresi", [{ no: "1319" }]],
        ["Memurların Yargılanması Kanunu 4483 soruşturma izni", "4483", "soruşturma izni", [{ no: "4483" }, { ad: "Memurların Yargılanması Kanunu" }]], // resmî ad değil
      ] as const) {
        arsiv.istekler = [];
        const r = await ara(ifade, kaynak);
        expect([r.istekler, r.nolar], ifade).toEqual([istekler, [no]]);
        expect(arsiv.istekler, ifade).toEqual([{ ifade: konu, kanun: { no, ...(no === "4483" ? { kimlik: "tr://kanun/4483" } : {}) }, boyut: 5 }]); // 4483'ü iki seri taşıyor
        expect(r.notlar(BELIRSIZ).join(), ifade).not.toContain("ifadedeki ad");
      }
    });

    test("ad kaynaktan denetlenemediyse numaranın kanunu uyarısız verilmez", async () => {
      arsiv.kol = { ...kol(arsivKunyesi("1475", "İŞ KANUNU", "14")), istenenMadde: { no: "1475", eslesme: "tutuyor" } };
      for (const [ifade, not] of [
        ["İş Mahkemeleri Kanunu 1475 m. 14 kıdem tazminatı", "ifadedeki ad («İş Mahkemeleri Kanunu») başka bir kanunun olabilir, kaynaktan denetlenemedi: onu adıyla arayın"],
        ["İmar Kanunu 1475 m. 14 kıdem tazminatı", "ifadedeki ad buna uymuyor"],
      ] as const) {
        const r = await ara(ifade, (istek, sira) => (sira === 2 ? { tamam: false, sebep: "http_503" } : kaynak(istek)));
        expect([r.istekler.length, r.nolar, r.zarf.agent_action_hint], ifade).toEqual([2, ["1475"], "proceed_with_caveat"]);
        expect(r.notlar(BELIRSIZ), ifade).toEqual([`eslesme_belirsiz: 1475 = İŞ KANUNU; ${not}`]);
      }
    });
  });

  test("kaynak yanıt vermezse istek yinelenmez; arşivin kaydı gelir ve doğrulanmadığı söylenir", async () => {
    arsiv.kol = MADDELI;
    const r = await ara("TBK kira bedelinin tespiti", { tamam: false, sebep: "zaman_asimi" });
    expect(r.istekler).toEqual([{ no: "6098" }]);
    expect(r.nolar).toEqual(["6098", "193"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(r.zarf.uyari).toContain("bayat_veri");
    expect(r.zarf.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "bedesten", durum: "erisilemedi" }));
  });
});

describe("ekli anılış başka bir belgenin adının başı olabilir", () => {
  const TUZUK = belge("4722", "TÜRK MEDENİ KANUNU HÜKÜMLERİNE GÖRE KURULAN VAKIFLARIN TESCİL VE İLANI HAKKINDA TÜZÜK", "", "TUZUK");
  const kaynak = sahteBedesten([belge("4721", "TÜRK MEDENİ KANUNU"), TUZUK, TBK]);

  test("ifade bir belgenin adında geçiyorsa bugünkü yol kalır; istek yinelenmez", async () => {
    const ifade = "Türk Medeni Kanunu Hükümlerine Göre Kurulan Vakıfların Tescil ve İlanı";
    const r = await ara(ifade, kaynak);
    expect([r.istekler, r.nolar]).toEqual([[{ ad: ifade }], ["4722"]]);
    expect(r.notlar("arama_yolu: ifadede anılan kanun")).toEqual([]);
    expect(arsiv.istekler.some((i) => "kanun" in i)).toBe(false);
  });

  test("geçmiyorsa ya da kaynak o isteğe yanıt vermediyse kanun ve konu ayrı aranır", async () => {
    const r = await ara("Türk Borçlar Kanununun kira hükümleri", kaynak);
    expect([r.istekler, r.nolar]).toEqual([[{ ad: "Türk Borçlar Kanununun kira hükümleri" }, { no: "6098" }], ["6098"]]);
    expect(arsiv.istekler).toEqual([{ ifade: "kira", kanun: { no: "6098" }, boyut: 5 }]);
    expect((await ara("Türk Borçlar Kanununun kira hükümleri", (istek, sira) => (sira === 1 ? { tamam: false, sebep: "zaman_asimi" } : kaynak(istek)))).nolar).toEqual(["6098"]);
  });
});

test("2. sayfa ifadenin bütününü arar: 1. sayfanın devamı olmadığı söylenir", async () => {
  const NOT = "arama_yolu: 2. sayfa 1. sayfanın devamı değildir: 1. sayfada anılan kanun ve konu ayrı aranır, burada ifadenin bütünü arandı; daha çok kayıt için 1. sayfayı boyut ile isteyin";
  expect((await ara({ ifade: "TBK kira bedelinin tespiti", sayfa: 2 })).notlar("arama_yolu: 2. sayfa")).toEqual([NOT]);
  for (const g of [{ ifade: "TBK kira bedelinin tespiti" }, { ifade: "Türk Borçlar Kanunu", sayfa: 2 }, { ifade: "TBK kira bedelinin tespiti", sayfa: 2, tur: "Kanun" }]) expect((await ara(g)).notlar("arama_yolu: 2. sayfa"), JSON.stringify(g)).toEqual([]);
});

describe("bu yola girmeyenler", () => {
  test("tur, mevzuat_no ya da sonraki sayfa verilmişse, ifade işleçliyse ya da kanun + konu değilse ifadenin bütünü aranır", async () => {
    arsiv.kol = MADDELI;
    for (const g of [
      { ifade: "TBK kira bedelinin tespiti", tur: "Kanun" },
      { ifade: "TBK kira bedelinin tespiti", mevzuat_no: "6098" },
      { ifade: "TBK kira bedelinin tespiti", sayfa: 2 },
      { ifade: '"TBK kira bedelinin tespiti"' },
      { ifade: "TBK kira -tahliye" },
      { ifade: "TBK 344" },
      { ifade: "TBK hükümleri" },
      { ifade: "eski Borçlar Kanunu kira bedeli" },
      { ifade: "KİK itiraz" },
    ]) {
      arsiv.istekler = [];
      const r = await ara(g);
      expect(r.notlar("arama_yolu: ifadede anılan kanun"), JSON.stringify(g)).toEqual([]);
      expect(arsiv.istekler.some((i) => "kanun" in i), JSON.stringify(g)).toBe(false);
    }
  });
});
