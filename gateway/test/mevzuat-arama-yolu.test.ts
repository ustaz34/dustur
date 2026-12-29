// `mevzuat_ara`nın arama yolu: numara → ad → belge metni (şerit A, düzeltme turu 3). Düz Node, sahte bekçi; sahte kaynağın kuralları `sahte-mevzuat.ts`tedir.
//
// Neden (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md): `phrase` belge metnine de bakıyor, «6098 sayılı Türk Borçlar Kanunu» aramasında kanunun kendisi değil onu ANAN belgeler geliyordu.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { hedefCoz, MEVZUAT_ARA_TANIMI, MevzuatAraGirdisi } from "../src/araclar/mevzuat";
import type { FederasyonManifestleri } from "../src/federasyon";
import type { MevzuatKunye } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";
import { belge, BOZUK_KANARYA, kunyeler, mevzuatAraDene as ara, sahteBedesten, type Belge, type Yanit } from "./sahte-mevzuat";

const arsivKolu = vi.hoisted(() => ({ istekler: [] as { ifade: string }[] }));
vi.mock("../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/mevzuat-kolu")>()),
  arsivMevzuatAra: async (_: unknown, istek: { ifade: string }) => {
    arsivKolu.istekler.push(istek);
    return { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
  },
}));

beforeEach(() => {
  arsivKolu.istekler = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const TBK = belge("6098", "TÜRK BORÇLAR KANUNU", "kira sözleşmesi kiraya veren");
const IS = belge("4857", "İŞ KANUNU");
const DENIZ_IS = belge("854", "DENİZ İŞ KANUNU");
const KVKK = belge("6698", "KİŞİSEL VERİLERİN KORUNMASI KANUNU");
const VUK = belge("213", "VERGİ USUL KANUNU");
/** Aranan kanunları metninde ANAN belgeler; `phrase` araması bunları getirir. */
const ANANLAR = [
  belge("6101", "TÜRK BORÇLAR KANUNUNUN YÜRÜRLÜĞÜ VE UYGULAMA ŞEKLİ HAKKINDA KANUN", "11/1/2011 tarihli ve 6098 sayılı Türk Borçlar Kanunu"),
  belge("7036", "İŞ MAHKEMELERİ KANUNU", "4857 sayılı İş Kanunu ile 6098 sayılı Türk Borçlar Kanununa tabi kira"),
  belge("4632", "BİREYSEL EMEKLİLİK KANUNU", "6098 sayılı Türk Borçlar Kanunu ve 6698 sayılı Kişisel Verilerin Korunması Kanunu"),
];
const KAYNAK: Belge[] = [...ANANLAR, DENIZ_IS, TBK, IS, KVKK, VUK];
const bedesten = sahteBedesten(KAYNAK);

const BELIRSIZ = "eslesme_belirsiz";
/** Arşiv burada kapalıdır: konu ya da `icerik` araması bunu söyler. */
const ARANMADI = "konu_aranmadi";
const AD_NOTU = (ad: string) => `arama_yolu: mevzuat adlarında arandı («${ad}»); belge metinlerinde aramak için icerik: true`;
const ISLECLI = "arama_yolu: işleçli ya da tırnaklı ifade mevzuat adlarında ve belge metinlerinde birlikte arandı";
const CIKIS = "; mevzuatın kendisi için adını tırnaksız ve işleçsiz ya da mevzuat_no yazın";

// --- numara yolu -------------------------------------------------------------------------------------------------------------

describe("ifade kendi numarasıyla başlıyorsa yalnız numara aranır", () => {
  test("numaralı ad: tek istek, kanun ilk sırada; ad kaynağa gönderilmez (yanlış yazılmış ad sonucu düşürmesin)", async () => {
    for (const ifade of ["6098 sayılı Türk Borçlar Kanunu", "6098 numaralı Türk Borçlar Kanunu'nun", "6098 no'lu TÜRK BORÇLAR KANUNU", "6098 nolu Borçlar Yasası", "6098 sayılı Türk Borçlar Kanunu 344. madde", "6098"]) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ no: "6098" }]);
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
      expect(r.nolar, ifade).toEqual(["6098"]);
      expect(r.zarf.sorgu_yorumu.notlar, ifade).toContain("arama_yolu: ifadedeki numarayla arandı (6098)");
    }
  });

  test("resmî adı tırnak taşıyan numaralı ifade de; `+` ya da `-` varsa ajan kaynağın diliyle süzüyordur", async () => {
    const K2779 = belge("2779", 'BAZI KANUNLARDAKİ "DEVLET BAŞKANI" UNVANININ "CUMHURBAŞKANI" OLARAK DEĞİŞTİRİLMESİ HAKKINDA KANUN');
    const r = await ara({ ifade: '2779 sayılı Bazı Kanunlardaki "Devlet Başkanı" Unvanının "Cumhurbaşkanı" Olarak Değiştirilmesi Hakkında Kanun' }, { bedesten: sahteBedesten([...KAYNAK, K2779]) });
    expect(r.istekler).toEqual([{ no: "2779" }]);
    expect(r.nolar).toEqual(["2779"]);
    for (const ifade of ['6098 sayılı "Türk Borçlar Kanunu" -tahliye', '6098 sayılı Kanun "kira sözleşmesi"']) expect((await ara({ ifade }, { bedesten })).istekler, ifade).toEqual([{ phrase: ifade }]);
  });

  test("birden çok kanun sayılıyorsa ilk numaranın kanunu yanıt olmaz", async () => {
    const DEGISIKLIK = belge("4000", "14.7.1965 TARİHLİ VE 657 SAYILI, 8.6.1949 TARİHLİ VE 5434 SAYILI KANUNLARIN BAZI MADDELERİNDE DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN");
    const kaynak = sahteBedesten([belge("657", "DEVLET MEMURLARI KANUNU"), DEGISIKLIK]);
    const r = await ara({ ifade: "14.7.1965 tarihli ve 657 sayılı, 8.6.1949 tarihli ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "14 7 1965 tarihli ve 657 sayılı 8 6 1949 tarihli ve 5434 sayılı Kanunların Bazı Maddelerinde Değişiklik" }]);
    expect(r.nolar).toEqual(["4000"]);
  });

  test("`tur` numara isteğine de gider; numarayla anılmayan tür verilmişse ifadedeki numara kanunundur, ad aranır", async () => {
    const yonetmelik = belge("23093", "6502 SAYILI KANUN KAPSAMINDA MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ", "", "KKY");
    const kaynak = sahteBedesten([...KAYNAK, belge("6502", "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN"), yonetmelik]);
    const kanun = await ara({ ifade: "6502 sayılı Kanun", tur: "Kanun" }, { bedesten: kaynak });
    expect(kanun.govdeler).toEqual([{ mevzuat_no: "6502", turler: ["KANUN"], sayfa: 1, boyut: 20 }]);
    expect(kanun.nolar).toEqual(["6502"]);
    const r = await ara({ ifade: "6502 sayılı Kanun", tur: "Yönetmelik" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "6502 sayılı Kanun" }]);
    expect(r.govdeler[0]).toMatchObject({ turler: ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"] });
    expect(r.nolar).toEqual(["23093"]);
  });

  test("aynı numaralı türlerden ifadenin söylediği başa gelir, öbürleri kalır; küçük boyutta da", async () => {
    const ikinciler = [belge("2", "BİR GENELGE", "", "CB_GENELGE"), belge("2", "BİR KANUN HÜKMÜNDE KARARNAME", "", "KHK"), belge("2", "GENEL KADRO HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ", "", "CB_KARARNAME"), belge("2", "ESKİ KAYIT", "", "MULGA")];
    const turler = (z: Awaited<ReturnType<typeof ara>>) => z.zarf.sonuclar.map((s) => (s as MevzuatKunye).tur);
    const r = await ara({ ifade: "2 sayılı Cumhurbaşkanlığı Kararnamesi" }, { bedesten: sahteBedesten(ikinciler) });
    expect(turler(r)).toEqual(["CB_KARARNAME", "MULGA", "CB_GENELGE", "KHK"]);
    expect(r.zarf).toMatchObject({ toplam: 4, uyari: [] });
    const tek = await ara({ ifade: "2 sayılı KHK", boyut: 1 }, { bedesten: sahteBedesten(ikinciler) });
    expect(turler(tek)).toEqual(["KHK"]);
    expect(tek.zarf.toplam).toBe(4);
    expect(tek.istekler).toHaveLength(1);
  });

  test("aynı numaralı iki kanundan adı tutan başa gelir", async () => {
    const kaynak = sahteBedesten([belge("657", "MÜLGA TEŞKİLAT KANUNU"), belge("657", "DEVLET MEMURLARI KANUNU")]);
    expect(((await ara({ ifade: "657 sayılı Devlet Memurları Kanunu" }, { bedesten: kaynak })).zarf.sonuclar[0] as MevzuatKunye).ad).toBe("DEVLET MEMURLARI KANUNU");
    expect(((await ara({ ifade: "657 sayılı DMK" }, { bedesten: kaynak })).zarf.sonuclar[0] as MevzuatKunye).ad).toBe("DEVLET MEMURLARI KANUNU");
  });

  test("yazılan ad numaranın tablodaki kanununa uymuyorsa konu o kanunda aranmaz", async () => {
    const OTV = belge("4760", "ÖZEL TÜKETİM VERGİSİ KANUNU");
    const BAYRAM = { ...belge("4760", "TOPRAK BAYRAMI KANUNU"), kimlik: "bedesten_mevzuat:4760-2", tertip: "3", tr_uri: null };
    const ifade = "4760 sayılı Toprak Bayramı Kanunu tatil günü";
    const ikisi = await ara({ ifade }, { bedesten: sahteBedesten([OTV, BAYRAM]) });
    expect((ikisi.zarf.sonuclar as MevzuatKunye[]).map((k) => k.ad)).toEqual(["TOPRAK BAYRAMI KANUNU"]);
    expect(ikisi.notlar("arama_yolu: ifadede anılan kanun")).toEqual([expect.stringContaining("(4760 = TOPRAK BAYRAMI KANUNU)")]);
    // Adı tutan kanun kaynakta yoksa uyuşmazlık söylenir.
    const tek = await ara({ ifade }, { bedesten: sahteBedesten([OTV]) });
    expect(tek.zarf).toMatchObject({ uyari: [BELIRSIZ, ARANMADI], agent_action_hint: "proceed_with_caveat" });
    expect(tek.notlar("eslesme_belirsiz: ")).toEqual(["eslesme_belirsiz: 4760 = ÖZEL TÜKETİM VERGİSİ KANUNU; ifadedeki ad buna uymuyor"]);
    expect(tek.notlar("arama_yolu: ifadede anılan kanun")).toEqual([]);
  });

  test("numarayı iki kanun taşımıyorsa ad yanlış da yazılsa konu numaranın kanununda aranır", async () => {
    const r = await ara({ ifade: "6769 sayılı Marka Kanunu itiraz süresi" }, { bedesten: sahteBedesten([belge("6769", "SINAİ MÜLKİYET KANUNU")]) });
    expect(r.notlar("arama_yolu: ifadede anılan kanun")).toEqual([expect.stringContaining("(6769 = SINAİ MÜLKİYET KANUNU)")]);
  });

  test("ifadenin söylediği türde belge yoksa söylenir", async () => {
    const r = await ara({ ifade: "6098 sayılı KHK" }, { bedesten });
    expect(r.nolar).toEqual(["6098"]);
    expect(r.zarf).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 6098 numaralı Kanun Hükmünde Kararname kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir"]);
  });
});

describe("numara adın önünde, ardında ya da ayraçta yazılabilir", () => {
  const HABERLESME = belge("5809", "ELEKTRONİK HABERLEŞME KANUNU");
  const DAMGA = belge("488", "DAMGA VERGİSİ KANUNU");
  const OKUL = belge("3645", "130 OKUL KURULMASI HAKKINDA KANUN");
  const kaynak = sahteBedesten([...KAYNAK, HABERLESME, DAMGA, OKUL, belge("130", "BİRİNCİ DENEME KANUNU"), belge("40", "İKİNCİ DENEME KANUNU"), belge("489", "DAMGA İDARESİ KANUNU")]);

  test("tek istek, belge ilk sırada, uyarı yok", async () => {
    for (const ifade of ["5809 Elektronik Haberleşme Kanunu", "Elektronik Haberleşme Kanunu 5809", "Elektronik Haberleşme Kanunu (5809)", "Elektronik Haberleşme Kanunu (5809 sayılı Kanun)", "5809 s. Elektronik Haberleşme Kanunu", "488 Damga Vergisi Kanunu", "Damga Vergisi Kanunu 488", "TBK (6098)", "6098 TBK", "EHK 5809"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      const no = /\d+/u.exec(ifade)![0];
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
      expect(r.notlar("arama_yolu:"), ifade).toEqual([`arama_yolu: ifadedeki numarayla arandı (${no})`]);
    }
  });

  test("numaranın belgesi o adı taşımıyorsa yanıt o değildir: iki sonuç, eslesme_belirsiz", async () => {
    for (const ifade of ["6098 İş Kanunu", "İş Kanunu (6098)", "İş Kanunu 6098"]) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ no: "6098" }, { ad: "İş Kanunu" }]);
      expect(r.nolar, ifade).toEqual(["6098", "4857", "854"]);
      expect(r.zarf.uyari, ifade).toEqual([BELIRSIZ]);
    }
  });

  test("kısaltmanın yanındaki numarada başka türden belge kanun yerine geçmez", async () => {
    const karar = belge("6833", "BİR KARARDA DEĞİŞİKLİK YAPILMASINA DAİR KARAR (KARAR SAYISI: 6833)", "", "CB_KARAR");
    const r = await ara({ ifade: "XYK 6833" }, { bedesten: sahteBedesten([karar]) });
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 6833 numaralı Kanun kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir"]);
  });

  test("adın önündeki küçük sayı adın parçası da olabilir: o ad bulunursa belirsizlik kalmaz", async () => {
    const r = await ara({ ifade: "130 Okul Kurulması Hakkında Kanun" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "130" }, { ad: "130 Okul Kurulması Hakkında Kanun" }]);
    expect(r.nolar).toEqual(["3645"]);
    expect(r.zarf.uyari).toEqual([]);
    const ile = sahteBedesten([belge("130", "BİRİNCİ DENEME KANUNU"), belge("3646", "130 OKUL KURULMASI HAKKINDA KANUN İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN")]);
    const uzun = await ara({ ifade: "130 Okul Kurulması Hakkında Kanun" }, { bedesten: ile }); // yazılan ad, sayısıyla birlikte belgenin adında geçiyor
    expect(uzun.nolar).toEqual(["3646"]);
    expect(uzun.zarf.uyari).toEqual([]);
  });

  test("yaş ya da adet olduğu belli sayı numara diye denenmez: adı eksik yazılan kanun metin aramasıyla bulunur", async () => {
    const adli = sahteBedesten([belge("2022", "65 YAŞINI DOLDURMUŞ MUHTAÇ, GÜÇSÜZ VE KİMSESİZ TÜRK VATANDAŞLARINA AYLIK BAĞLANMASI HAKKINDA KANUN"), belge("3644", "130 İLÇE KURULMASI HAKKINDA KANUN"), belge("65", "BİRİNCİ DENEME KARARI", "", "CB_KARAR"), belge("130", "İKİNCİ DENEME KARARI", "", "CB_KARAR")]);
    const tam = await ara({ ifade: "130 İlçe Kurulması Hakkında Kanun" }, { bedesten: adli });
    expect(tam.istekler).toEqual([{ ad: "130 İlçe Kurulması Hakkında Kanun" }]);
    expect(tam.nolar).toEqual(["3644"]);
    for (const [ifade, no] of [["65 Yaşını Doldurmuş Muhtaç Türk Vatandaşlarına Aylık Bağlanması Hakkında Kanun", "2022"], ["130 ilçe kurulması kanunu", "3644"]] as const) {
      const r = await ara({ ifade }, { bedesten: adli });
      expect(r.istekler, ifade).toEqual([{ ad: ifade }, { phrase: ifade }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("bulunmazsa numara yanlıştır: ad numarasız aranır, iki sonuç birlikte döner", async () => {
    const r = await ara({ ifade: "489 Damga Vergisi Kanunu" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "489" }, { ad: "489 Damga Vergisi Kanunu" }, { ad: "Damga Vergisi Kanunu" }]);
    expect(r.nolar).toEqual(["489", "488"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 489 = DAMGA İDARESİ KANUNU; ifadedeki ad buna uymuyor"]);
    expect(r.notlar("arama_yolu:")).toEqual([AD_NOTU("Damga Vergisi Kanunu")]);
  });

  test("yıl olabilecek sayı atılmaz: başka yılın belgesi getirilmez, sayının denendiği söylenir", async () => {
    const r = await ara({ ifade: "1994 Ara Seçim Kanunu" }, { bedesten: sahteBedesten([belge("1994", "BİRİNCİ DENEME KANUNU"), belge("3500", "ARA SEÇİM KANUNU")]) });
    expect(r.istekler).toEqual([{ no: "1994" }, { ad: "1994 Ara Seçim Kanunu" }, { phrase: "1994 Ara Seçim Kanunu" }]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir", BELIRSIZ] });
    expect(r.notlar("arama_yolu:")[0]).toBe("arama_yolu: 1994 numaralı, bu adda mevzuat bulunamadı; 1994 adın parçası sayıldı");
  });
});

describe("madde atfı aramaya girmez, not maddenin çağrısını verir", () => {
  const DAMGA = belge("488", "DAMGA VERGİSİ KANUNU");
  const TCK = belge("5237", "TÜRK CEZA KANUNU");
  const IIK = { ...belge("2004", "İCRA VE İFLAS KANUNU"), tr_uri: null, tertip: "3" };
  const kaynak = sahteBedesten([...KAYNAK, DAMGA, TCK, IIK, belge("5271", "CEZA MUHAKEMESİ KANUNU"), belge("5651", "İNTERNET ORTAMINDA YAPILAN YAYINLARIN DÜZENLENMESİ HAKKINDA KANUN"), belge("375", "MEMURLAR HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK"), belge("20237", "MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ", "", "KKY"), belge("40", "İKİNCİ DENEME KANUNU"), belge("743", "TÜRK KANUNU MEDENİSİ", "", "MULGA"), belge("1475", "İŞ KANUNU")]);
  const ATIF = (yazilan: string, cagri: string) => `arama_yolu: «${yazilan}» madde atfı sayıldı, numara ve ad aramasına girmedi${cagri === "" ? "" : `; maddenin metni: ${cagri}`}`;

  test.each([
    ["TCK 141/2", { no: "5237" }, "141/2", "mevzuat_getir(tr_uri: tr://kanun/5237/m141)"],
    ["CMK 231/5", { no: "5271" }, "231/5", "mevzuat_getir(tr_uri: tr://kanun/5271/m231)"],
    ["KVKK 5/2-f", { no: "6698" }, "5/2-f", "mevzuat_getir(tr_uri: tr://kanun/6698/m5)"],
    ["4857 İş Kanunu madde 17", { no: "4857" }, "madde 17", "mevzuat_getir(tr_uri: tr://kanun/4857/m17)"],
    ["6098 sayılı Kanunun 344. maddesi", { no: "6098" }, "344. maddesi", "mevzuat_getir(tr_uri: tr://kanun/6098/m344)"],
    ["İİK m. 72", { no: "2004" }, "m. 72", "mevzuat_getir(mevzuat_no: 2004, madde: 72)"], // eski seri: `tr://` adresi yok
    ["KHK 375 madde 5", { no: "375" }, "madde 5", "mevzuat_getir(tr_uri: tr://khk/375/m5)"],
    ["Türk Borçlar Kanununun 344. maddesi", { ad: "Türk Borçlar Kanunu" }, "344. maddesi", "mevzuat_getir(tr_uri: tr://kanun/6098/m344)"], // ad yolu
    ["Mesafeli Sözleşmeler Yönetmeliği madde 9", { ad: "Mesafeli Sözleşmeler Yönetmeliği" }, "madde 9", "mevzuat_getir(tr_uri: tr://yonetmelik/20237/m9)"],
    ["5651 sayılı Kanun'un 8/A maddesi", { no: "5651" }, "8/A maddesi", "mevzuat_getir(tr_uri: tr://kanun/5651/m8-a); «A» bent ise m8"],
    ["KVKK geçici madde 1", { no: "6698" }, "geçici madde 1", ""], // adresi yok
    ["İş Kanunu m. 17", { ad: "İş Kanunu" }, "m. 17", "mevzuat_getir(tr_uri: tr://kanun/4857/m17)"], // `DENİZ İŞ KANUNU` aynı ad değildir; adı aynı 1475 eski kanundur
  ])("%s", async (ifade, istek, yazilan, cagri) => {
    const r = await ara({ ifade }, { bedesten: kaynak });
    expect(r.istekler).toEqual([istek]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu: «")).toEqual([ATIF(yazilan, cagri)]);
  });

  test("tümü büyük yazılmış ifadede de: numarası belli kanunun yanındaki sözcük kısaltmaya benzemese de onun adıdır", async () => {
    const anan = belge("6461", "BİR İDARENİN YAPISI HAKKINDA KANUN", "4734 kik ihale 2942 kamulaştırma 6098 borçlar madde 10 344"); // numara okunmazsa uyarısız ilk sırada bu gelir
    const buyuk = sahteBedesten([anan, TBK, belge("4734", "KAMU İHALE KANUNU"), belge("2942", "KAMULAŞTIRMA KANUNU")]);
    for (const [ifade, no, yazilan, madde] of [["4734 KİK 10", "4734", "10", "10"], ["4734 İHALE 10", "4734", "10", "10"], ["2942 KAMULAŞTIRMA 10", "2942", "10", "10"], ["6098 BORÇLAR 344", "6098", "344", "344"], ["4734 KİK MADDE 10", "4734", "MADDE 10", "10"]] as const) {
      const r = await ara({ ifade }, { bedesten: buyuk });
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.zarf.uyari, ifade).toEqual([]);
      expect(r.notlar("arama_yolu: «"), ifade).toEqual([ATIF(yazilan, `mevzuat_getir(tr_uri: tr://kanun/${no}/m${madde})`)]);
    }
  });

  test("numara ayrıca verilmişse ifade yalnız atıf olabilir", async () => {
    const r = await ara({ mevzuat_no: "5237", ifade: "madde 141" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "5237" }]);
    expect(r.notlar("arama_yolu:")).toEqual([ATIF("madde 141", "mevzuat_getir(tr_uri: tr://kanun/5237/m141)")]);
    // İfadedeki sayı denenmedi: not denenmiş göstermez.
    for (const [mevzuat_no, metin, sayi] of [["488", "Damga Vergisi Kanunu 40", "40"], ["4721", "TMK 743", "743"]] as const) {
      const verildi = await ara({ mevzuat_no, ifade: metin }, { bedesten: sahteBedesten([DAMGA, belge("4721", "TÜRK MEDENİ KANUNU")]) });
      expect(verildi.istekler, metin).toEqual([{ no: mevzuat_no }]);
      expect(verildi.notlar("arama_yolu:"), metin).toEqual([ATIF(sayi, `mevzuat_getir(tr_uri: tr://kanun/${mevzuat_no}/m${sayi})`)]);
    }
  });

  test("çıplak küçük sayı önce numara diye denenir; belgenin adı tutmuyorsa maddedir", async () => {
    const r = await ara({ ifade: "Damga Vergisi Kanunu 40" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "40" }, { ad: "Damga Vergisi Kanunu" }]);
    expect(r.nolar).toEqual(["488"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu:")).toEqual([AD_NOTU("Damga Vergisi Kanunu"), "arama_yolu: 40 numaralı, bu adda mevzuat bulunamadı; 40 madde atfı sayıldı, ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/488/m40)"]);
  });

  test("hangi mevzuatın maddesi olduğu kesin değilse not adres vermez", async () => {
    const iki = await ara({ ifade: "6098 sayılı İş Kanunu m. 17" }, { bedesten: kaynak }); // numara ile ad çelişiyor
    expect(iki.zarf.uyari).toEqual([BELIRSIZ]);
    expect(iki.notlar("arama_yolu: «")).toEqual([ATIF("m. 17", "")]);
    const yok = await ara({ ifade: "Olmayan Işık Kanunu m. 17" }, { bedesten: kaynak });
    expect(yok.istekler).toEqual([{ ad: "Olmayan Işık Kanunu" }, { phrase: "Olmayan Işık Kanunu" }]);
    expect(yok.notlar("arama_yolu: «")).toEqual([ATIF("m. 17", "")]);
    const iceren = await ara({ ifade: "İhale Kanunu m. 5" }, { bedesten: sahteBedesten([belge("4734", "KAMU İHALE KANUNU")]) }); // adı ifadeyi içeriyor, ama o değil
    expect(iceren.notlar("arama_yolu: «")).toEqual(["arama_yolu: «m. 5» madde atfı sayıldı, numara ve ad aramasına girmedi"]);
    const mulga = await ara({ ifade: "743 sayılı MK m. 2" }, { bedesten: kaynak }); // mülga kaydın madde adresi yok
    expect(mulga.nolar).toEqual(["743"]);
    expect(mulga.notlar("arama_yolu: «")).toEqual([ATIF("m. 2", "")]);
    const kendisi = await ara({ ifade: "Damga Vergisi Kanunu 488/40" }, { bedesten: kaynak }); // atıftaki ilk sayı bulunan kanunun numarası
    expect(kendisi.nolar).toEqual(["488"]);
    expect(kendisi.notlar("arama_yolu: «")).toEqual([ATIF("488/40", "")]);
    const hata = await ara({ ifade: "Damga Vergisi Kanunu 40" }, { bedesten: { tamam: false, sebep: "http_500" } }); // sayının ne olduğu anlaşılamadı
    expect(hata.istekler).toEqual([{ no: "40" }]);
    expect(hata.notlar("arama_yolu:")).toEqual([]);
    const butce = sahteBedesten([belge("7427", "MERKEZİ YÖNETİM BÜTÇE KANUNU"), belge("7491", "MERKEZİ YÖNETİM BÜTÇE KANUNU")]);
    expect((await ara({ ifade: "Merkezi Yönetim Bütçe Kanunu m. 5" }, { bedesten: butce })).notlar("arama_yolu: «")).toEqual([ATIF("m. 5", "")]); // adı aynı iki kanun
    const yil = await ara({ ifade: "TCK 2024" }, { bedesten: kaynak });
    expect(yil.istekler).toEqual([{ no: "5237" }]);
    expect(yil.notlar("arama_yolu: «")).toEqual(["arama_yolu: «2024» madde ya da yıl sayıldı, numara ve ad aramasına girmedi"]);
  });

  test("aynı numaralı belgelerden ifadenin türündeki yeter; ikisi de o türdeyse adresleri aynıdır", async () => {
    const KHK375 = belge("375", "DEVLET MEMURLARININ ÖDEMELERİ HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK");
    const khk = await ara({ ifade: "KHK 375 madde 5" }, { bedesten: sahteBedesten([belge("375", "BİRİNCİ DENEME KANUNU"), KHK375]) });
    expect(khk.nolar).toEqual(["375", "375"]);
    expect(khk.notlar("arama_yolu: «")).toEqual([ATIF("madde 5", "mevzuat_getir(tr_uri: tr://khk/375/m5)")]);
    const dmk = await ara({ ifade: "657 sayılı Devlet Memurları Kanunu m. 125" }, { bedesten: sahteBedesten([belge("657", "DEVLET MEMURLARI KANUNU"), { ...belge("657", "MÜLGA TEŞKİLAT KANUNU"), kimlik: "bedesten_mevzuat:657-2" }]) });
    expect(dmk.nolar).toEqual(["657", "657"]);
    expect(dmk.notlar("arama_yolu: «")).toEqual([ATIF("m. 125", "mevzuat_getir(tr_uri: tr://kanun/657/m125)")]);
  });

  test("eski kanunun numarası madde de olabilir: not öbür okumayı da verir; kaynakta yoksa söylenir", async () => {
    const r = await ara({ ifade: "TMK 743" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "743" }]);
    expect(r.nolar).toEqual(["743"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadedeki numarayla arandı (743)", "arama_yolu: 743 eski kanunun numarası sayıldı; madde 743 aranıyorsa: mevzuat_getir(mevzuat_no: 4721, madde: 743)"]);
    const yok = await ara({ ifade: "Türk Ceza Kanunu 765" }, { bedesten: kaynak });
    expect(yok.istekler).toEqual([{ no: "765" }, { ad: "Türk Ceza Kanunu" }]);
    expect(yok.zarf.uyari).toEqual([BELIRSIZ]);
    expect(yok.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 765 numaralı mevzuat kaynakta bulunamadı, ad ile arandı"]);
  });

  test("ifade addan ve atıftan fazlasıysa bölünmez: belge metinlerinde konu aranır", async () => {
    const r = await ara({ ifade: "İş Kanunu madde 17 ihbar süresi", sayfa: 2 }, { bedesten: kaynak }); // 1. sayfada kanun ile konu ayrı aranır: adli-konu-arama.test.ts
    expect(r.istekler).toEqual([{ ad: "İş Kanunu madde 17 ihbar süresi" }, { phrase: "İş Kanunu madde 17 ihbar süresi" }]);
    expect(r.notlar("arama_yolu: «")).toEqual([]);
  });
});

describe("numara ile ad birbirini tutmuyorsa iki sonuç birlikte döner", () => {
  test("numaranın gerçek adı yazılır, ad ayrıca aranır, eslesme_belirsiz düşer", async () => {
    const r = await ara({ ifade: "6098 sayılı İş Kanunu" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6098" }, { ad: "İş Kanunu" }]);
    expect(r.nolar).toEqual(["6098", "4857", "854"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", toplam: 3, uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 3 }]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 6098 = TÜRK BORÇLAR KANUNU; ifadedeki ad buna uymuyor"]);
  });

  test("ad bir kısaltmaysa onun numarası aranır", async () => {
    const r = await ara({ ifade: "213 sayılı KVKK" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "213" }, { no: "6698" }]);
    expect(r.nolar).toEqual(["213", "6698"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("eski kanunun numarası yeni kanunun adıyla yazılmışsa ad bulunsa da söylenir", async () => {
    const r = await ara({ ifade: "818 sayılı Türk Borçlar Kanunu" }, { bedesten: sahteBedesten([...KAYNAK, belge("818", "BORÇLAR KANUNU", "", "MULGA")]) });
    expect(r.nolar).toEqual(["818", "6098"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("bağlı kısaltma, tabloda olmayan kısaltma ve madde atfı uymazlık değildir: tek istek, uyarı yok", async () => {
    const kaynak = sahteBedesten([...KAYNAK, belge("5809", "ELEKTRONİK HABERLEŞME KANUNU")]);
    for (const ifade of ["213 sayılı VUK", "5809 sayılı EHK", "6098 sayılı Kanunun 344. maddesi"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toHaveLength(1);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("adın yalnız bir bölümü tutuyorsa ad da aranır; o adda belge yoksa uyarı düşmez, eksik sözcük notta söylenir", async () => {
    const r = await ara({ ifade: "4734 sayılı Kamu Görevlileri Kanunu" }, { bedesten: sahteBedesten([belge("4734", "KAMU İHALE KANUNU")]) });
    expect(r.istekler).toEqual([{ no: "4734" }, { ad: "Kamu Görevlileri Kanunu" }]);
    expect(r.nolar).toEqual(["4734"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadedeki numarayla arandı (4734 = KAMU İHALE KANUNU); bu adda geçmeyen sözcük: Görevlileri"]);
  });

  test("ad araması yanıt vermezse numaranın belgesi kalır, hata görünür", async () => {
    const r = await ara({ ifade: "6098 sayılı İş Kanunu" }, { bedesten: (istek, sira) => (sira === 1 ? bedesten(istek) : { tamam: false, sebep: "zaman_asimi" }) });
    expect(r.nolar).toEqual(["6098"]);
    expect(r.zarf.kaynaklar_durumu).toMatchObject([{ kaynak: "bedesten", durum: "tamam", toplam: 1 }, { kaynak: "bedesten", durum: "erisilemedi", sebep: "zaman_asimi" }]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
  });
});

describe("numaranın belgesi ifadedeki adı taşıyor ama adı o değilse ad da aranır", () => {
  const SOZLESME = belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU");
  const IHALE = belge("4734", "KAMU İHALE KANUNU");
  const kaynak = sahteBedesten([SOZLESME, IHALE, belge("8001", "KAMU İHALE KANUNU YÖNETMELİĞİ", "", "KKY"), belge("8002", "KAMU İHALE KANUNUNDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN")]);

  test("o ad başka bir mevzuatınsa ikisi birlikte, eslesme_belirsiz ile döner", async () => {
    for (const girdi of [{ ifade: "4735 sayılı Kamu İhale Kanunu" }, { ifade: "4735 Kamu İhale Kanunu" }, { ifade: "Kamu İhale Kanunu (4735)" }, { ifade: "Kamu İhale Kanunu", mevzuat_no: "4735" }, { ifade: "4735 sayılı Kamu İhale Kanunu", boyut: 1 }]) {
      const r = await ara(girdi, { bedesten: kaynak });
      expect(r.istekler, girdi.ifade).toEqual([{ no: "4735" }, { ad: "Kamu İhale Kanunu" }]);
      expect(r.nolar, girdi.ifade).toEqual(["4735", "4734"]); // yönetmelik ve değişiklik kanunu o adı taşımaz
      expect(r.zarf, girdi.ifade).toMatchObject({ uyari: [BELIRSIZ], toplam: 2, agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), girdi.ifade).toEqual(["eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU"]);
    }
    const fazla = await ara({ ifade: "4734 sayılı Kamu İhale Sözleşmeleri Kanunu" }, { bedesten: kaynak }); // bu kez ifadede fazla sözcük var
    expect(fazla.nolar).toEqual(["4734", "4735"]);
    expect(fazla.zarf.uyari).toEqual([BELIRSIZ]);
    const kucuk = await ara({ ifade: "40 Damga Vergisi Kanunu" }, { bedesten: sahteBedesten([belge("40", "DAMGA VERGİSİ KANUNUNUN BAZI HÜKÜMLERİ HAKKINDA KANUN"), belge("488", "DAMGA VERGİSİ KANUNU")]) });
    expect(kucuk.zarf.uyari).toEqual([BELIRSIZ]);
    expect(kucuk.nolar).toEqual(["40", "488"]);
  });

  test("sonraki sayfa adı yeniden aramaz", async () => {
    const r = await ara({ ifade: "4735 sayılı Kamu İhale Kanunu", sayfa: 2 }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "4735" }]);
    expect(r.nolar).toEqual([]);
  });

  test("adı yalnız sayısıyla ayrılan belge de başka belgedir", async () => {
    const r = await ara({ ifade: "3644 sayılı 103 İlçe Kurulması Hakkında Kanun" }, { bedesten: sahteBedesten([belge("3644", "130 İLÇE KURULMASI HAKKINDA KANUN"), belge("3392", "103 İLÇE KURULMASI HAKKINDA KANUN")]) });
    expect(r.nolar).toEqual(["3644", "3392"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("birden çok türlü adda numaranın kanunu ifadede anılmıyorsa ad bulunsa da belirsizlik kalır", async () => {
    const DEGISIKLIK = belge("7226", "BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN");
    // Kısaltılmış adı numara ayırt eder: o ad birçok kanunun adıdır, ayrıca aranırsa boşuna uyarı düşer.
    const kisa = await ara({ ifade: "7194 sayılı Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" }, { bedesten: sahteBedesten([DEGISIKLIK, belge("7194", "DİJİTAL HİZMET VERGİSİ İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN")]) });
    expect(kisa.istekler).toEqual([{ no: "7194" }]);
    expect(kisa.zarf.uyari).toEqual([]);
    const r = await ara({ ifade: "5237 sayılı Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" }, { bedesten: sahteBedesten([belge("5237", "TÜRK CEZA KANUNU"), DEGISIKLIK]) });
    expect(r.istekler).toEqual([{ no: "5237" }, { ad: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" }]);
    expect(r.nolar).toEqual(["5237", "7226"]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 5237 = TÜRK CEZA KANUNU; ifadedeki ad buna uymuyor"]);
  });

  test("ifade kanun diyor, numaranın belgesi kanun değilse türü ve adı söylenir; sonuç ve istek değişmez", async () => {
    const kaynak = sahteBedesten([belge("538", "RUHSATSIZ YAPILAR İÇİN YAPI KAYIT BELGESİ VERİLMESİ HAKKINDA KARAR", "", "CB_KARAR"), belge("551", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "MULGA_KHK"), belge("818", "BORÇLAR KANUNU", "", "MULGA"), belge("819", "ÖRNEK KONU KANUNU", "", "")]);
    const NOT = "eslesme_belirsiz: 538 = RUHSATSIZ YAPILAR İÇİN YAPI KAYIT BELGESİ VERİLMESİ HAKKINDA KARAR; ifade kanun diyor, bu belge kanun değil (tür: CB_KARAR)";
    for (const girdi of [{ ifade: "538 sayılı Yapı Kanunu" }, { ifade: "Yapı Kanunu", mevzuat_no: "538" }]) {
      const r = await ara(girdi, { bedesten: kaynak });
      expect(r.istekler, girdi.ifade).toEqual([{ no: "538" }, { ad: "Yapı Kanunu" }]);
      expect(r.nolar, girdi.ifade).toEqual(["538"]);
      expect(r.zarf, girdi.ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), girdi.ifade).toEqual([NOT]);
    }
    // Mülga kaydın ve okunamayan türün kanun olup olmadığı bilinmez; ifade kanun demiyorsa tür denetlenmez.
    for (const ifade of ["818 sayılı Borçlar Kanunu", "819 sayılı Örnek Konu Kanunu", "551 sayılı Patent Haklarının Korunması Hakkında KHK", "538 sayılı Yapı Kayıt Belgesi"]) expect((await ara({ ifade }, { bedesten: kaynak })).zarf, ifade).toMatchObject({ durum: "sonuc_var", uyari: [] });
  });

  test("adı aynıysa, tablodaysa ya da yalnız kısaltmaysa ikinci istek gitmez", async () => {
    const CBK = belge("7", "SAVUNMA SANAYİİ BAŞKANLIĞI HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 7)", "", "CB_KARARNAME");
    const YASA = belge("2108", "MUHTAR ÖDENEK VE SOSYAL GÜVENLİK YASASI");
    const kendi = sahteBedesten([SOZLESME, IHALE, CBK, YASA, belge("2577", "İDARİ YARGILAMA USULÜ KANUNU"), belge("5846", "FİKİR VE SANAT ESERLERİ KANUNU")]);
    for (const ifade of ["4735 sayılı Kamu İhale Sözleşmeleri Kanunu", "4735 sayılı kamu ihale sözleşmesi kanunu", "7 sayılı Savunma Sanayii Başkanlığı Hakkında Cumhurbaşkanlığı Kararnamesi", "2108 sayılı Muhtar Ödenek ve Sosyal Güvenlik Yasası", "2577 sayılı İYUK", "5846 sayılı FSEK", "4734 sayılı KİK"]) {
      const r = await ara({ ifade }, { bedesten: kendi });
      expect(r.istekler, ifade).toHaveLength(1);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("o adı taşıyan başka belge yoksa sonuç ve notlar değişmez", async () => {
    const r = await ara({ ifade: "5549 sayılı Suç Gelirleri Kanunu" }, { bedesten: sahteBedesten([belge("5549", "SUÇ GELİRLERİNİN AKLANMASININ ÖNLENMESİ HAKKINDA KANUN")]) });
    expect(r.istekler).toEqual([{ no: "5549" }, { ad: "Suç Gelirleri Kanunu" }]);
    expect(r.nolar).toEqual(["5549"]);
    expect(r.zarf).toMatchObject({ uyari: [], toplam: 1, agent_action_hint: "auto_proceed" });
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadedeki numarayla arandı (5549)"]);
    const icinde = await ara({ ifade: "4735 sayılı İhale Kanunu" }, { bedesten: kaynak }); // 4734'ün adı «İhale Kanunu»nu içerir ama o değildir
    expect(icinde.nolar).toEqual(["4735"]);
    expect(icinde.zarf.uyari).toEqual([]);
  });

  test("ad aranamadıysa numaranın belgesi kalır, denetlenmediği söylenir", async () => {
    const r = await ara({ ifade: "4735 sayılı Kamu İhale Kanunu" }, { bedesten: (istek, sira) => (sira === 1 ? kaynak(istek) : { tamam: false, sebep: "zaman_asimi" }) });
    expect(r.nolar).toEqual(["4735"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadedeki numarayla arandı (4735)", "arama_yolu: ifadedeki ad ayrıca aranamadı (zaman_asimi); numara ile adın aynı mevzuata ait olduğu denetlenmedi"]);
  });

  test("istek sınırı: metin araması istendiyse son istek onundur", async () => {
    const r = await ara({ ifade: "4735 sayılı Kamu İhale Kanunu", icerik: true }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "4735" }, { ad: "Kamu İhale Kanunu" }, { phrase: "4735 sayılı Kamu İhale Kanunu" }]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ, ARANMADI]);
    const iki = await ara({ ifade: "4734 sayılı Kamu Kanunu", mevzuat_no: "9999" }, { bedesten: kaynak });
    expect(iki.istekler).toEqual([{ no: "9999" }, { no: "4734" }, { ad: "Kamu Kanunu" }]);
  });
});

describe("numara kaynakta yoksa", () => {
  test("kalan ad aranır ve söylenir", async () => {
    const r = await ara({ ifade: "9999 sayılı İş Kanunu" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "9999" }, { ad: "İş Kanunu" }]);
    expect(r.nolar).toEqual(["4857", "854"]);
    expect(r.zarf).toMatchObject({ toplam: 2, uyari: [BELIRSIZ] });
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 9999 numaralı mevzuat kaynakta bulunamadı, ad ile arandı"]);
    expect((await ara({ ifade: "9999 sayılı İş Kanunu", tur: "Kanun" }, { bedesten })).notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 9999 numaralı mevzuat kaynakta (tur: Kanun) bulunamadı, ad ile arandı"]);
  });

  test("kalan ad yoksa sonuc_yok, tek istek", async () => {
    for (const ifade of ["9999 sayılı Kanun", "9999", "9999 sayılı KHK"]) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ no: "9999" }]);
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", toplam: 0, uyari: ifade.endsWith("KHK") ? [] : [BELIRSIZ] });
    }
  });

  test("numara isteği hata alırsa başka alanla yinelenmez", async () => {
    const r = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu" }, { bedesten: { tamam: false, sebep: "http_500" } });
    expect(r.istekler).toHaveLength(1);
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_500" });
    const bozuk = await ara({ ifade: "9999 sayılı İş Kanunu" }, { bedesten }, { durumlar: BOZUK_KANARYA });
    expect(bozuk.istekler).toHaveLength(1);
    expect(bozuk.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
  });
});

describe("adda birden çok tür adı varsa numara içteki kanunun da olabilir", () => {
  const YURURLUK = belge("5252", "TÜRK CEZA KANUNUNUN YÜRÜRLÜK VE UYGULAMA ŞEKLİ HAKKINDA KANUN");
  const IMAR = belge("3194", "İMAR KANUNU");
  const IMAR_DEGISIKLIK = belge("4500", "İMAR KANUNUNDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN");
  const kaynak = sahteBedesten([belge("5237", "TÜRK CEZA KANUNU"), YURURLUK, IMAR, IMAR_DEGISIKLIK, ...ANANLAR]);

  test("belgenin kendi numarası: tek istek", async () => {
    const r = await ara({ ifade: "5252 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "5252" }]);
    expect(r.nolar).toEqual(["5252"]);
  });

  test("içteki kanunun numarası: o kanun yanıt olmaz, belge adıyla gelir", async () => {
    const tabloda = await ara({ ifade: "5237 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun" }, { bedesten: kaynak });
    expect(tabloda.istekler).toEqual([{ ad: "Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun" }]);
    expect(tabloda.nolar).toEqual(["5252"]);
    expect(tabloda.notlar("arama_yolu: ifadedeki")).toEqual(["arama_yolu: ifadedeki 5237 numarası aranmadı, adı geçen ya da dayanak kanunun sayıldı"]);
    const r = await ara({ ifade: "3194 sayılı İmar Kanununda Değişiklik Yapılması Hakkında Kanun" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "3194" }, { ad: "İmar Kanununda Değişiklik Yapılması Hakkında Kanun" }]);
    expect(r.nolar).toEqual(["4500"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("numara kaynakta yoksa belge adıyla gelse de söylenir: numara içteki kanunun mu, yanlış mı bilinmez", async () => {
    const r = await ara({ ifade: "9999 sayılı İmar Kanununda Değişiklik Yapılması Hakkında Kanun" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "9999" }, { ad: "İmar Kanununda Değişiklik Yapılması Hakkında Kanun" }]);
    expect(r.nolar).toEqual(["4500"]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 9999 numaralı mevzuat kaynakta bulunamadı, ad ile arandı"]);
  });

  test("adıyla bulunan belgenin adında o numara da yazıyorsa numara içtekinindir: yalnız o belge gelir, uyarı kalmaz", async () => {
    const khk = [belge("698", "477 SAYILI KANUN İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK"), belge("294", "17/7/1963 TARİHLİ VE 278 SAYILI TÜRKİYE BİLİMSEL VE TEKNİK ARAŞTIRMA KURUMU KANUNUNUN BAZI MADDELERİNİN DEĞİŞTİRİLMESİ HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK")];
    const ictekiler = [belge("477", "DİSİPLİN MAHKEMELERİ KURULUŞU HAKKINDA KANUN"), belge("278", "TÜRKİYE BİLİMSEL VE TEKNOLOJİK ARAŞTIRMA KURUMU İLE İLGİLİ BAZI DÜZENLEMELER HAKKINDA KANUN")];
    for (const [ifade, icteki, no] of [
      ["477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında KHK", "477", "698"],
      ["17/7/1963 tarihli ve 278 sayılı Türkiye Bilimsel ve Teknik Araştırma Kurumu Kanununun Bazı Maddelerinin Değiştirilmesi Hakkında KHK", "278", "294"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([...ictekiler, ...khk]) });
      expect(r.istekler, ifade).toMatchObject([{ no: icteki }, { ad: expect.stringContaining("Kanun Hükmünde Kararname") }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    // İçteki kanun kaynakta yok; adın başındaki tarih numarayla birlikte ayrılıyor.
    const fesih = belge("3821", "16.10.1981 TARİH VE 2533 SAYILI SİYASİ PARTİLERİN FESHİNE DAİR KANUNUN YÜRÜRLÜKTEN KALDIRILMASINA VE 2820 SAYILI SİYASİ PARTİLER KANUNUNDA DEĞİŞİKLİK YAPILMASINA İLİŞKİN KANUN");
    const r = await ara({ ifade: "16.10.1981 Tarih ve 2533 sayılı Siyasi Partilerin Feshine Dair Kanunun Yürürlükten Kaldırılmasına ve 2820 sayılı Siyasi Partiler Kanununda Değişiklik Yapılmasına İlişkin Kanun" }, { bedesten: sahteBedesten([fesih]) });
    expect(r.istekler).toMatchObject([{ no: "2533" }, { ad: expect.stringMatching(/^Siyasi Partilerin Feshine/u) }]);
    expect(r.nolar).toEqual(["3821"]);
    expect(r.zarf.uyari).toEqual([]);
    // Bir sözcüğü eksik yazılınca belge metin aramasından gelir. Adı tutmayan belgenin adındaki 2533 ise belirsizliği kaldırmaz.
    const eksik = await ara({ ifade: "2533 sayılı Siyasi Partilerin Feshine Dair Kanunun Kaldırılmasına ve 2820 sayılı Siyasi Partiler Kanununda Değişiklik Yapılmasına İlişkin Kanun" }, { bedesten: sahteBedesten([fesih]) });
    expect(eksik.istekler).toHaveLength(3);
    expect(eksik.nolar).toEqual(["3821"]);
    expect(eksik.zarf.uyari).toEqual([]);
    const baska = await ara({ ifade: "2533 sayılı Örnek Konu Kanunu" }, { bedesten: sahteBedesten([{ ...fesih, metin: "örnek konu kanunu" }]) });
    expect(baska.nolar).toEqual(["3821"]);
    expect(baska.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("ad da bulunamazsa numaranın belgesi metin sonuçlarının önünde, eslesme_belirsiz ile döner", async () => {
    const r = await ara({ ifade: "3194 sayılı İmar Kanununa Ek Kanun" }, { bedesten: sahteBedesten([IMAR, belge("1111", "BİRİNCİ DENEME KANUNU", "imar kanununa ek kanun")]) });
    expect(r.istekler).toEqual([{ no: "3194" }, { ad: "İmar Kanununa Ek Kanun" }, { phrase: "İmar Kanununa Ek Kanun" }]);
    expect(r.nolar).toEqual(["3194", "1111"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 3194 = İMAR KANUNU; ifadedeki ad buna uymuyor"]);
  });

  test("belge metin aramasında adıyla bulunursa da belirsizlik kalmaz", async () => {
    const r = await ara({ ifade: "3194 sayılı İmar Kanununda Değişiklik Yapılması Kanunu" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "3194" }, { ad: "İmar Kanununda Değişiklik Yapılması Kanunu" }, { phrase: "İmar Kanununda Değişiklik Yapılması Kanunu" }]);
    expect(r.nolar).toEqual(["4500"]);
    expect(r.zarf.uyari).toEqual([]);
  });
});

describe("tebliğin ve kararın kendi numarası", () => {
  // Adlar ve numaralar canlıda ölçüldü (22 Ara 2026): tebliğin `mevzuat_no`su seri numarası değildir, Cumhurbaşkanı kararınınki karar sayısıdır.
  const teblig = (no: string, ad: string, metin = "") => belge(no, ad, metin, "TEBLIGLER");
  const karar = (no: string, ad: string, metin = "") => belge(no, ad, metin, "CB_KARAR");
  const TPKK = "TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA";
  const RUHSATSIZ = karar("538", "RUHSATSIZ YAPILAR İÇİN YAPI KAYIT BELGESİ BAŞVURU SÜRESİNİN UZATILMASI HAKKINDA KARAR (KARAR SAYISI: 538)");
  const KAYNAK: Belge[] = [
    teblig("39852", "TAHSİLAT GENEL TEBLİĞİ (SERİ: B SIRA NO: 16)"),
    teblig("39632", "TAHSİLAT GENEL TEBLİĞİ (SERİ:B SIRA NO:13)"),
    teblig("36129", "BELEDİYE GELİRLERİ KANUNU GENEL TEBLİĞİ (SERİ NO: 53)", "310 seri no lu gelir vergisi genel tebliği"),
    teblig("36122", "GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 313)", "310 seri no lu gelir vergisi genel tebliği"),
    teblig("34109", "GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO:310)"),
    teblig("40000", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 539)", "538 sıra no lu vergi usul kanunu genel tebliği"),
    teblig("39549", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)"),
    teblig("41000", "KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)'NDE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ (SERİ NO: 23)"),
    teblig("11219", "KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)"),
    teblig("24798", `${TPKK} 32 SAYILI KARARA İLİŞKİN TEBLİĞ (İHRACAT BEDELLERİ HAKKINDA) (TEBLİĞ NO: 2018-32/48)`),
    teblig("9001", "DAMGA VERGİSİ KANUNUNUN UYGULANMASINA DAİR TEBLİĞ"),
    karar("6833", `${TPKK} 32 SAYILI KARARDA DEĞİŞİKLİK YAPILMASINA DAİR KARAR (KARAR SAYISI: 6833)`),
    karar("8914391", `${TPKK} 32 SAYILI KARAR`),
    karar("7739", "2024 YILI CUMHURBAŞKANLIĞI YILLIK PROGRAMININ ONAYLANMASI HAKKINDA KARAR"),
    RUHSATSIZ,
    karar("1412", "HAM PETROL BORU HATTI PROJESİ KAPSAMINDA KAMULAŞTIRMA YAPILMASI HAKKINDA KARAR (KARAR SAYISI: 1412)"),
    belge("1412", "CEZA MUHAKEMELERİ USULÜ KANUNU", "", "MULGA"),
    belge("20237", "MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ", "", "KKY"),
    belge("488", "DAMGA VERGİSİ KANUNU"),
    VUK,
  ];
  const kaynak = sahteBedesten(KAYNAK);
  const notlari = (r: Awaited<ReturnType<typeof ara>>): string => r.zarf.sorgu_yorumu.notlar.filter((n) => /^(?:arama_yolu|eslesme_belirsiz|sorgu_dar_olabilir):/u.test(n)).join("\n");

  test.each([
    ["310 sayılı Gelir Vergisi Genel Tebliği", "310 no Gelir Vergisi Genel Tebliği", "34109"],
    ["310 seri no'lu Gelir Vergisi Genel Tebliği", "310 no Gelir Vergisi Genel Tebliği", "34109"],
    ["538 sayılı Vergi Usul Kanunu Genel Tebliği", "538 no Vergi Usul Kanunu Genel Tebliği", "39549"],
    ["538 no'lu Vergi Usul Kanunu Genel Tebliği", "538 no Vergi Usul Kanunu Genel Tebliği", "39549"],
    ["538 Sıra No.lu Vergi Usul Kanunu Genel Tebliği", "538 no Vergi Usul Kanunu Genel Tebliği", "39549"],
    ["538 sıra numaralı Vergi Usul Kanunu Genel Tebliği", "538 no Vergi Usul Kanunu Genel Tebliği", "39549"],
    ["16 sayılı Tahsilat Genel Tebliği", "16 no Tahsilat Genel Tebliği", "39852"],
    ["13 sayılı Tahsilat Genel Tebliği", "13 no Tahsilat Genel Tebliği", "39632"],
    ["48 sayılı Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karara İlişkin Tebliğ", "48 no Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karara İlişkin Tebliğ", "24798"],
    ["1 sayılı Kurumlar Vergisi Genel Tebliği", "1 no Kurumlar Vergisi Genel Tebliği", "11219"],
    ["23 sayılı Kurumlar Vergisi Genel Tebliği", "23 no Kurumlar Vergisi Genel Tebliği", "41000"], // değişiklik tebliği
  ])("tebliğ: %s → tek istek, yalnız o tebliğ", async (ifade, phrase, no) => {
    const r = await ara({ ifade }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ phrase }]);
    expect(r.nolar).toEqual([no]);
    expect(r.zarf).toMatchObject({ toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
    expect(notlari(r)).toBe(`arama_yolu: ${phrase.split(" ")[0]} tebliğin kendi numarası sayıldı, adla birlikte arandı`);
  });

  test("tebliğ, addaki yerinde: önce yazıldığı gibi; kaynak `SERİ NO` yazarken `Sıra No` yazılmışsa numara adla aranır", async () => {
    for (const [ifade, ad, no] of [
      ["Gelir Vergisi Genel Tebliği (Seri No: 310)", "Gelir Vergisi Genel Tebliği Seri No 310", "34109"],
      ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)", "Vergi Usul Kanunu Genel Tebliği Sıra No 538", "39549"],
      ["Tahsilat Genel Tebliği (Seri: B Sıra No: 16)", "Tahsilat Genel Tebliği Seri B Sıra No 16", "39852"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ ad }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    for (const [ifade, ad, phrase, no] of [
      ["Gelir Vergisi Genel Tebliği (Sıra No: 310)", "Gelir Vergisi Genel Tebliği Sıra No 310", "310 no Gelir Vergisi Genel Tebliği", "34109"],
      ["Vergi Usul Kanunu Genel Tebliği (Seri No: 538)", "Vergi Usul Kanunu Genel Tebliği Seri No 538", "538 no Vergi Kanunu Genel Tebliği", "39549"], // `usul` şapkalı kayıtlı olabilir
      ["Tahsilat Genel Tebliği (Seri No: 16)", "Tahsilat Genel Tebliği Seri No 16", "16 no Tahsilat Genel Tebliği", "39852"], // onsuz ayırt eden sözcük kalmaz
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ ad }, { phrase }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("o numaralı tebliğ bulunamazsa ad numarasız aranır; uyarı ve not bunu söyler", async () => {
    for (const [ifade, istekler] of [
      ["999 sayılı Gelir Vergisi Genel Tebliği", [{ phrase: "999 no Gelir Vergisi Genel Tebliği" }, { ad: "Gelir Vergisi Genel Tebliği" }]],
      ["Gelir Vergisi Genel Tebliği (Seri No: 999)", [{ ad: "Gelir Vergisi Genel Tebliği Seri No 999" }, { phrase: "999 no Gelir Vergisi Genel Tebliği" }, { ad: "Gelir Vergisi Genel Tebliği" }]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual(istekler);
      expect(r.nolar, ifade).toEqual(["36122", "34109"]);
      expect(r.zarf.uyari, ifade).toEqual([BELIRSIZ]);
      expect(notlari(r), ifade).toBe([AD_NOTU("Gelir Vergisi Genel Tebliği"), "eslesme_belirsiz: 999 numaralı, bu adda tebliğ bulunamadı; ad numarasız arandı"].join("\n"));
    }
    const hata = await ara({ ifade: "999 sayılı Gelir Vergisi Genel Tebliği" }, { bedesten: (istek, sira) => (sira === 1 ? kaynak(istek) : { tamam: false, sebep: "zaman_asimi" }) });
    expect(hata.notlar("arama_yolu: 999")).toEqual(["arama_yolu: 999 numaralı tebliğ aranamadı: kaynak yanıt vermedi. «Yok» demek değildir; biraz sonra yineleyin"]); // ad araması yanıt vermedi
    expect(hata.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
  });

  test("numara ilk aramada görünmediyse ama adla gelen belgede yazıyorsa o belge başa alınır, uyarı kalmaz", async () => {
    // `1` ve `no` hemen her metinde geçer: numaralı arama yirmi anan belgeyle dolar.
    const ananlar = Array.from({ length: 20 }, (_, i) => belge(`5${i}`, `${i + 100} NUMARALI ÖRNEK YÖNETMELİK`, "1 no kurumlar vergisi genel tebliği", "KKY"));
    const r = await ara({ ifade: "1 sayılı Kurumlar Vergisi Genel Tebliği" }, { bedesten: sahteBedesten([...ananlar, teblig("7937", "KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 86)"), teblig("11219", "KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 1)")]) });
    expect(r.istekler).toEqual([{ phrase: "1 no Kurumlar Vergisi Genel Tebliği" }, { ad: "Kurumlar Vergisi Genel Tebliği" }]);
    expect(r.nolar).toEqual(["11219", "7937"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("adı şapkalı kayıtlı tebliğ: numara, şapka taşıyabilecek sözcükler olmadan bir kez daha aranır; ad isteğine yer kalır", async () => {
    const kagit = (no: string) => teblig(`3${no}`, `DEĞERLİ KÂĞITLAR KANUNU GENEL TEBLİĞİ (SERİ NO: ${no})`);
    const kagitlar = sahteBedesten([kagit("56"), kagit("55"), teblig("310", "DEĞERLİ KAĞITLAR KANUNU GENEL TEBLİĞİ (SERİ NO: 10)")]);
    const r = await ara({ ifade: "55 seri no'lu Değerli Kağıtlar Kanunu Genel Tebliği" }, { bedesten: kagitlar });
    expect(r.istekler).toEqual([{ phrase: "55 no Değerli Kağıtlar Kanunu Genel Tebliği" }, { phrase: "55 no Değerli Kanunu Genel Tebliği" }]);
    expect(r.nolar).toEqual(["355"]);
    const yok = await ara({ ifade: "99 seri no'lu Değerli Kağıtlar Kanunu Genel Tebliği" }, { bedesten: kagitlar });
    expect(yok.istekler.at(-1)).toEqual({ ad: "Değerli Kağıtlar Kanunu Genel Tebliği" });
    expect(yok.istekler).toHaveLength(3);
    expect(yok.nolar).toEqual(["310"]);
    expect(yok.zarf.uyari).toEqual([BELIRSIZ]);
    // `icerik`te son istek metnindir, öncekisi adındır.
    expect((await ara({ ifade: "99 seri no'lu Değerli Kağıtlar Kanunu Genel Tebliği", icerik: true }, { bedesten: kagitlar })).istekler).toEqual([
      { phrase: "99 no Değerli Kağıtlar Kanunu Genel Tebliği" },
      { ad: "Değerli Kağıtlar Kanunu Genel Tebliği" },
      { phrase: "99 seri no Değerli Kağıtlar Kanunu Genel Tebliği" },
    ]);
  });

  test("ne numarası ne adı tutan belge varsa numaralı aramanın andığı belgeler uyarıyla döner: kaynak boş sayılmaz", async () => {
    const ananlar = sahteBedesten([teblig("1", "ÖRNEK KONU TEBLİĞİ (SERİ NO: 5)", "99 no olmayan şey tebliği"), teblig("2", "ÖRNEK KONU TEBLİĞİ (SERİ NO: 6)", "99 no olmayan şey tebliği")]);
    expect((await ara({ ifade: "Olmayan Şey Tebliği (Seri No: 99)", boyut: 1, sayfa: 2 }, { bedesten: ananlar })).nolar).toEqual(["2"]); // ajanın sayfası
    const r = await ara({ ifade: "Olmayan Şey Tebliği (Seri No: 99)" }, { bedesten: sahteBedesten([teblig("1", "ÖRNEK KONU TEBLİĞİ (SERİ NO: 5)", "99 no olmayan şey tebliği")]) });
    expect(r.istekler).toEqual([{ ad: "Olmayan Şey Tebliği Seri No 99" }, { phrase: "99 no Olmayan Şey Tebliği" }, { ad: "Olmayan Şey Tebliği" }]);
    expect(r.nolar).toEqual(["1"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(notlari(r)).toBe(
      ["arama_yolu: adında «Olmayan Şey Tebliği» geçen mevzuat bulunamadı; sonuçlar ifadeyi metninde anan belgeler olabilir", "eslesme_belirsiz: 99 numaralı, bu adda tebliğ bulunamadı; ad numarasız arandı"].join("\n"),
    );
  });

  test("adı yalnız şapkalı kayıtlı sözcüklerden oluşan tebliğ şapkalı yazımla gelir, şapkasız yazımla gelmezse uyarı düşer", async () => {
    const emlak = sahteBedesten([teblig("30002", "MİLLÎ EMLAK GENEL TEBLİĞİ (SIRA NO: 386)"), teblig("30001", "MİLLÎ EMLAK GENEL TEBLİĞİ (SIRA NO: 385)")]);
    const r = await ara({ ifade: "385 sıra no'lu Millî Emlak Genel Tebliği" }, { bedesten: emlak });
    expect(r.istekler).toEqual([{ phrase: "385 no Milli Emlak Genel Tebliği" }, { ad: "Millî Emlak Genel Tebliği" }]);
    expect(r.nolar).toEqual(["30001", "30002"]);
    expect(r.zarf.uyari).toEqual([]);
    expect((await ara({ ifade: "385 sıra no'lu Milli Emlak Genel Tebliği" }, { bedesten: emlak })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
  });

  test("karar: numara Cumhurbaşkanı kararının sayısıysa mevzuat_no ile, yalnız kararlarda aranır", async () => {
    for (const [ifade, no] of [
      ["6833 sayılı Türk Parası Kıymetini Koruma Hakkında 32 sayılı Kararda Değişiklik Yapılmasına Dair Karar", "6833"],
      ["7739 sayılı 2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar", "7739"],
      ["6833 sayılı Cumhurbaşkanı Kararı", "6833"],
      ["1412 sayılı Karar", "1412"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.govdeler[0], ifade).toMatchObject({ turler: ["CB_KARAR"] });
      expect(r.nolar, ifade).toEqual([no]); // 1412 numaralı mülga kanun gelmez
      expect(r.zarf, ifade).toMatchObject({ toplam: 1, uyari: [] });
    }
  });

  test("karar: numara adında yazıyorsa ad yerindeki numarayla aranır", async () => {
    const r = await ara({ ifade: "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "32" }, { ad: "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karar" }]);
    expect(r.nolar[0]).toBe("8914391");
    expect(r.zarf.uyari).toEqual([]);
    const yerinde = await ara({ ifade: "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karar" }, { bedesten: kaynak });
    expect(yerinde.istekler).toEqual([{ ad: "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karar" }]);
    expect(yerinde.nolar[0]).toBe("8914391");
  });

  test("karar: adı kaynaktakinden farklı yazılmışsa belge metni aramasıyla gelir; numarası da tutan karar başta ve uyarısızdır", async () => {
    // 1567 sayılı Kanun «TÜRK PARASININ …», 32 sayılı Karar «TÜRK PARASI …» diye kayıtlıdır; ikisi karıştırılır.
    for (const [ifade, istekler] of [
      ["32 sayılı Türk Parasının Kıymetini Koruma Hakkında Karar", [{ no: "32" }, { ad: "Türk Parasının Kıymetini Koruma Hakkında 32 sayılı Karar" }]],
      ["Türk Parasının Kıymetini Koruma Hakkında 32 sayılı Karar", [{ ad: "Türk Parasının Kıymetini Koruma Hakkında 32 sayılı Karar" }, { no: "32" }]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([belge("1567", "TÜRK PARASININ KIYMETİNİ KORUMA HAKKINDA KANUN", "karar"), karar("8914391", `${TPKK} 32 SAYILI KARAR`, "türk parasının kıymetini koruma")]) });
      expect(r.istekler, ifade).toEqual([...istekler, { phrase: "Türk Parasının Kıymetini Koruma Hakkında Karar" }]);
      expect(r.nolar[0], ifade).toBe("8914391");
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("karar: resmî başlıktaki `(Karar Sayısı: N)` adda yoksa karar sayısı olarak aranır", async () => {
    const adla = await ara({ ifade: "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Kararda Değişiklik Yapılmasına Dair Karar (Karar Sayısı: 6833)" }, { bedesten: kaynak });
    expect(adla.istekler).toHaveLength(1);
    expect(adla.nolar).toEqual(["6833"]);
    const program = "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar";
    const sayiyla = await ara({ ifade: `${program} (Karar Sayısı: 7739)` }, { bedesten: kaynak });
    expect(sayiyla.istekler).toEqual([{ ad: `${program} Karar Sayısı 7739` }, { no: "7739" }]);
    expect(sayiyla.nolar).toEqual(["7739"]);
    expect(sayiyla.zarf.uyari).toEqual([]);
    const adsiz = await ara({ ifade: "Cumhurbaşkanı Kararı (Karar Sayısı: 7739)" }, { bedesten: kaynak });
    expect(adsiz.istekler).toEqual([{ no: "7739" }]);
    expect(adsiz.nolar).toEqual(["7739"]);
  });

  test("yalın sayı numara sayılmaz, ama 0 sonuç kesin değildir", async () => {
    for (const ifade of ["Cumhurbaşkanı Kararı 6833", "Örnek Başlıklı Tebliğ 12"]) expect((await ara({ ifade }, { bedesten: kaynak })).zarf, ifade).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
    // Kanunun numarası adında yazmaz: adındaki yıl 0 sonucu kuşkulu yapmaz.
    expect((await ara({ ifade: "2024 Yılı Olmayan Şey Kanunu" }, { bedesten: kaynak })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: [BELIRSIZ] });
  });

  test("karar: yıllı numara kaynakta bitişik kayıtlıdır (89/14391 → 8914391)", async () => {
    for (const ifade of ["89/14391 sayılı Türk Parası Kıymetini Koruma Hakkında Karar", "7/8/1989 tarihli ve 89/14391 sayılı Bakanlar Kurulu Kararı", "Türk Parası Kıymetini Koruma Hakkında 89/14391 sayılı Karar", "Türk Parası Kıymetini Koruma Hakkında Karar (89/14391)"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ no: "8914391" }]);
      expect(r.nolar, ifade).toEqual(["8914391"]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    const yok = await ara({ ifade: "2012/3305 sayılı 2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar" }, { bedesten: kaynak });
    expect(yok.istekler).toEqual([{ no: "20123305" }, { ad: "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar" }]);
    expect(yok.nolar).toEqual(["7739"]);
    expect(yok.zarf.uyari).toEqual([BELIRSIZ]);
    expect(yok.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 2012/3305 numaralı, bu adda karar bulunamadı; ad numarasız arandı"]);
    const teblig48 = await ara({ ifade: "2018-32/48 sayılı İhracat Bedelleri Hakkında Tebliğ" }, { bedesten: kaynak });
    expect(teblig48.istekler).toHaveLength(1);
    expect(teblig48.nolar).toEqual(["24798"]);
  });

  test("karar: yerinde yazılan numara adda yoksa karar sayısıdır", async () => {
    const r = await ara({ ifade: "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında 7739 sayılı Karar" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında 7739 sayılı Karar" }, { no: "7739" }]);
    expect(r.nolar).toEqual(["7739"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("karar: o numara başka bir kararınsa yerine geçmez; adla bulunan numaralı karar yeter, bulunmazsa ikisi uyarıyla döner", async () => {
    const adla = await ara({ ifade: "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar" }, { bedesten: sahteBedesten([...KAYNAK, karar("32", "ÖRNEK ORANLARIN BELİRLENMESİ HAKKINDA KARAR")]) });
    expect(adla.nolar[0]).toBe("8914391");
    expect(adla.nolar).not.toContain("32");
    expect(adla.zarf.uyari).toEqual([]);
    const ortak = await ara({ ifade: "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar" }, { bedesten: sahteBedesten([...KAYNAK, karar("32", "TÜRK PARASI İLE İLGİLİ ÖRNEK KARAR")]) }); // sözcüklerin bir bölümü ortak
    expect(ortak.nolar[0]).toBe("8914391");
    expect(ortak.nolar).not.toContain("32");
    expect(ortak.zarf.uyari).toEqual([]);

    const r = await ara({ ifade: "538 sayılı 2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar" }, { bedesten: kaynak });
    const yalin = "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında";
    expect(r.istekler).toEqual([{ no: "538" }, { ad: `${yalin} 538 sayılı Karar` }, { phrase: `${yalin} Karar` }]);
    expect(r.nolar).toEqual(["538", "7739"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(notlari(r)).toBe(
      [
        `eslesme_belirsiz: 538 = ${RUHSATSIZ.ad}; ifadedeki ad buna uymuyor`,
        `arama_yolu: adında «${yalin} 538 sayılı Karar» geçen mevzuat bulunamadı; adı bütün sözcükleri taşıyan belge başta, öbür sonuçlar ifadeyi metninde anan belgeler olabilir`,
        "eslesme_belirsiz: 538 numaralı, bu adda karar bulunamadı; ad numarasız arandı",
      ].join("\n"),
    );
  });

  test("karar: tür süzgeci kararı dışlıyorsa numarası aranmaz, süzgeç aşılmaz", async () => {
    const r = await ara({ ifade: "538 sayılı Yapı Kayıt Belgesi Başvuru Süresi Hakkında Karar", tur: "Kanun" }, { bedesten: kaynak });
    expect(r.govdeler.map((g) => g.turler)).toEqual([["KANUN"], ["KANUN"]]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
  });

  test("karar: birden çok türlü kısaltılmış adı numara ayırt eder: tek istek", async () => {
    const r = await ara({ ifade: "6833 sayılı 32 sayılı Kararda Değişiklik Yapılmasına Dair Karar" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "6833" }]);
    expect(r.nolar).toEqual(["6833"]);
  });

  test("karar: sayının belgesi adı taşıyor ama adı o değilse o adlı karar da gelir", async () => {
    const destek = [karar("9903", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARAR"), karar("9950", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARARDA DEĞİŞİKLİK YAPILMASINA DAİR KARAR (KARAR SAYISI: 9950)")];
    const r = await ara({ ifade: "9950 sayılı Yatırımlarda Devlet Yardımları Hakkında Karar" }, { bedesten: sahteBedesten(destek) });
    expect(r.istekler).toEqual([{ no: "9950" }, { ad: "Yatırımlarda Devlet Yardımları Hakkında Karar" }]);
    expect(r.nolar).toEqual(["9950", "9903"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("numara anılan ya da dayanak kanununsa aranmaz; not belgenin kendi numarası için ne yazılacağını söyler, mevzuat_no önermez", async () => {
    for (const [ifade, ad, no, oneri] of [
      ["488 sayılı Damga Vergisi Kanununun Uygulanmasına Dair Tebliğ", "Damga Vergisi Kanununun Uygulanmasına Dair Tebliğ", "9001", "; tebliğin kendi numarasıysa «488 no'lu …» yazın"],
      ["6502 sayılı Mesafeli Sözleşmeler Yönetmeliği", "Mesafeli Sözleşmeler Yönetmeliği", "20237", ""],
      ["213 sayılı 2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar", "2024 Yılı Cumhurbaşkanlığı Yıllık Programının Onaylanması Hakkında Karar", "7739", "; kararın kendi numarasıysa «213 no'lu …» yazın"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ ad }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
      expect(notlari(r), ifade).toBe([AD_NOTU(ad), `arama_yolu: ifadedeki ${ifade.split(" ")[0]} numarası aranmadı, adı geçen ya da dayanak kanunun sayıldı${oneri}`].join("\n"));
    }
    const ikisi = await ara({ ifade: "213 sayılı Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)" }, { bedesten: kaynak }); // kendi numarası da yazılmış
    expect(ikisi.nolar).toEqual(["39549"]);
    expect(ikisi.notlar("arama_yolu: ifadedeki")).toEqual(["arama_yolu: ifadedeki 213 numarası aranmadı, adı geçen ya da dayanak kanunun sayıldı"]);
    const verildi = await ara({ ifade: "488 sayılı Damga Vergisi Kanununun Uygulanmasına Dair Tebliğ", mevzuat_no: "9001" }, { bedesten: kaynak });
    expect(verildi.istekler).toEqual([{ no: "9001" }]);
    expect(notlari(verildi)).toBe("");
    const bulundu = await ara({ ifade: "310 sayılı Gelir Vergisi Genel Tebliği", mevzuat_no: "34109" }, { bedesten: kaynak });
    expect(bulundu.istekler).toEqual([{ no: "34109" }]); // tebliğin kendi numarası ayrıca aranmaz
    expect(bulundu.nolar).toEqual(["34109"]);
  });

  test("hiçbir yolda bulunamazsa 0 sonuç kesin değildir; hiçbir not mevzuat_no önermez", async () => {
    for (const [ifade, istekler] of [
      ["999 sayılı Olmayan Şey Tebliği", [{ phrase: "999 no Olmayan Şey Tebliği" }, { ad: "Olmayan Şey Tebliği" }, { phrase: "Olmayan Şey Tebliği" }]],
      ["999 sayılı Olmayan Şey Hakkında Karar", [{ no: "999" }, { ad: "Olmayan Şey Hakkında 999 sayılı Karar" }, { phrase: "Olmayan Şey Hakkında Karar" }]],
      ["9999 sayılı Cumhurbaşkanı Kararı", [{ no: "9999" }, { ad: "9999 sayılı Cumhurbaşkanı Kararı" }, { phrase: "9999 sayılı Cumhurbaşkanı Kararı" }]],
      ["5 sayılı Olmayan Şey Yönetmeliği", [{ ad: "Olmayan Şey Yönetmeliği" }, { phrase: "Olmayan Şey Yönetmeliği" }]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual(istekler);
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
      expect(notlari(r), ifade).not.toContain("mevzuat_no");
    }
    expect((await ara({ ifade: "999 sayılı Olmayan Şey Tebliği" }, { bedesten: kaynak })).notlar("arama_yolu:")).toContain("arama_yolu: 999 numaralı, bu adda tebliğ bulunamadı; ad numarasız arandı");
    expect((await ara({ ifade: "9999 sayılı Cumhurbaşkanı Kararı" }, { bedesten: kaynak })).notlar("arama_yolu:")).toContain("arama_yolu: 9999 numaralı karar bulunamadı");
    expect((await ara({ ifade: "TPKK Hakkında 32 sayılı Karar" }, { bedesten: kaynak })).notlar("arama_yolu:")).toContain("arama_yolu: 32 numaralı, bu adda karar bulunamadı; ad numarasız arandı");
  });

  test("açılan `KHK` numaralı ifadeyi kaynağın 250 karakter sınırının ötesine taşımaz", async () => {
    const ifade = `310 no'lu KHK ${Array.from({ length: 31 }, (_, i) => `konu${i + 10}`).join(" ")} Tebliği`;
    const phrase = (await ara({ ifade }, { bedesten: kaynak })).istekler[0]!.phrase as string;
    expect(phrase).toMatch(/^310 no Kanun Hükmünde Kararname konu10 /u);
    expect(phrase.length).toBeLessThanOrEqual(250);
  });

  test("numaralı arama hata alırsa başka alanla yinelenmez", async () => {
    for (const ifade of ["310 sayılı Gelir Vergisi Genel Tebliği", "538 sayılı Vergi Usul Kanunu Genel Tebliği", "6833 sayılı Cumhurbaşkanı Kararı"]) {
      const r = await ara({ ifade }, { bedesten: { tamam: false, sebep: "http_500" } });
      expect(r.istekler, ifade).toHaveLength(1);
      expect(r.zarf, ifade).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_500" });
    }
  });

  test("madde atfının çağrısı tebliğin adresini verir; kararın madde adresi yoktur", async () => {
    const r = await ara({ ifade: "310 sayılı Gelir Vergisi Genel Tebliği madde 5" }, { bedesten: kaynak });
    expect(r.nolar).toEqual(["34109"]);
    expect(r.notlar("arama_yolu: «madde 5»")).toEqual(["arama_yolu: «madde 5» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://teblig/34109/m5)"]);
    expect((await ara({ ifade: "6833 sayılı Cumhurbaşkanı Kararı madde 5" }, { bedesten: kaynak })).notlar("arama_yolu: «madde 5»")).toEqual(["arama_yolu: «madde 5» madde atfı sayıldı, numara ve ad aramasına girmedi"]);
  });

  test("icerik: true ise son istek belge metnindedir", async () => {
    const bulunan = await ara({ ifade: "310 sayılı Gelir Vergisi Genel Tebliği", icerik: true }, { bedesten: kaynak });
    expect(bulunan.istekler).toEqual([{ phrase: "310 no Gelir Vergisi Genel Tebliği" }, { phrase: "310 sayılı Gelir Vergisi Genel Tebliği" }]);
    expect(bulunan.nolar[0]).toBe("34109");
    const karar32 = await ara({ ifade: "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar", icerik: true }, { bedesten: sahteBedesten([RUHSATSIZ]) });
    expect(karar32.istekler).toEqual([{ no: "32" }, { ad: "Türk Parası Kıymetini Koruma Hakkında 32 sayılı Karar" }, { phrase: "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar" }]);
    expect(karar32.notlar("arama_yolu: 32")).toEqual(["arama_yolu: 32 numaralı, bu adda karar bulunamadı"]); // ad hiç numarasız aranmadı
    const sureyle = "Yapı Kayıt Belgesi Başvuru Süresi Hakkında 538 sayılı Karar"; // 538'in adı bu sözcükleri taşıyor, ama fazlası da var: ad ayrıca aranırsa metne istek kalmaz
    expect((await ara({ ifade: sureyle, icerik: true }, { bedesten: kaynak })).istekler).toEqual([{ ad: sureyle }, { no: "538" }, { phrase: sureyle }]);
    expect((await ara({ ifade: "999 sayılı Olmayan Şey Tebliği", icerik: true }, { bedesten: kaynak })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir", ARANMADI] });
    const okul = await ara({ ifade: "130 Okul Kurulması Hakkında Kanun", icerik: true }, { bedesten: sahteBedesten([RUHSATSIZ]) });
    expect(okul.istekler).toEqual([{ no: "130" }, { ad: "130 Okul Kurulması Hakkında Kanun" }, { phrase: "130 Okul Kurulması Hakkında Kanun" }]);
  });

  test("sonraki sayfa aynı karardan geçer; ajanın mevzuat_no'suyla birlikte de en çok üç istek gider", async () => {
    const ikinci = await ara({ ifade: "310 sayılı Gelir Vergisi Genel Tebliği", sayfa: 2 }, { bedesten: kaynak });
    expect(ikinci.govdeler).toEqual([{ phrase: "310 no Gelir Vergisi Genel Tebliği", sayfa: 1, boyut: 20 }]);
    expect(ikinci.nolar).toEqual([]);
    const r = await ara({ ifade: "999 sayılı Olmayan Şey Hakkında Karar", mevzuat_no: "77777" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "77777" }, { no: "999" }, { ad: "Olmayan Şey Hakkında 999 sayılı Karar" }]);
    const sureyle = "Yapı Kayıt Belgesi Başvuru Süresi Hakkında 538 sayılı Karar";
    const iki = await ara({ ifade: sureyle, mevzuat_no: "77777" }, { bedesten: kaynak });
    expect(iki.istekler).toEqual([{ no: "77777" }, { ad: sureyle }, { no: "538" }]);
    expect(iki.nolar).toEqual(["538"]);
    expect(iki.notlar(BELIRSIZ)).toEqual([
      "eslesme_belirsiz: 538 = RUHSATSIZ YAPILAR İÇİN YAPI KAYIT BELGESİ BAŞVURU SÜRESİNİN UZATILMASI HAKKINDA KARAR (KARAR SAYISI: 538); numara ile adın aynı mevzuata ait olduğu denetlenmedi (istek sınırı)",
      "eslesme_belirsiz: 77777 numaralı mevzuat kaynakta bulunamadı, ad ile arandı",
    ]);
  });
});

describe("mevzuat_no parametresi", () => {
  test("ifadeyle birlikte: yalnız numara aranır, ad denetlenir", async () => {
    const r = await ara({ mevzuat_no: "6098", ifade: "Türk Borçlar Kanunu" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6098" }]);
    expect(r.nolar).toEqual(["6098"]);
    expect(r.zarf.uyari).toEqual([]);
    const yanlis = await ara({ mevzuat_no: "6098", ifade: "İş Kanunu" }, { bedesten });
    expect(yanlis.istekler).toEqual([{ no: "6098" }, { ad: "İş Kanunu" }]);
    expect(yanlis.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("tek başına: bugünkü gibi, ajanın sayfası ve boyutuyla", async () => {
    const r = await ara({ mevzuat_no: "6098", sayfa: 2, boyut: 5 }, { bedesten });
    expect(r.govdeler).toEqual([{ mevzuat_no: "6098", sayfa: 2, boyut: 5 }]);
  });

  test("ifadeden iki numara daha çıkarsa son istek yine ada kalır: not, yapılmayan aramayı yapılmış göstermez", async () => {
    const r = await ara({ mevzuat_no: "1", ifade: "213 sayılı KVKK" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "1" }, { no: "213" }, { ad: "KVKK" }]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 1 numaralı mevzuat kaynakta bulunamadı, ad ile arandı", "eslesme_belirsiz: 213 = VERGİ USUL KANUNU; ifadedeki ad buna uymuyor"]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: adında «KVKK» geçen mevzuat bulunamadı; belge metinlerinde aranmadı (istek sınırı)"]);
  });

  test("ifadede başka bir numara yazıyorsa söylenir; sonuç ve istek değişmez", async () => {
    for (const ifade of ["1475 sayılı İş Kanunu", "1475 İş Kanunu", "İş Kanunu (1475 sayılı)"]) {
      const r = await ara({ mevzuat_no: "4857", ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ no: "4857" }]);
      expect(r.nolar, ifade).toEqual(["4857"]);
      expect(r.zarf, ifade).toMatchObject({ toplam: 1, uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual(["eslesme_belirsiz: ifadede 1475 numarası yazıyor, arama 4857 ile yapıldı (İŞ KANUNU, tr://kanun/4857); 1475 denenmedi, aranan oysa mevzuat_no: 1475 yazın"]);
    }
    const teblig = (no: string, seri: string): Belge => belge(no, `GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO:${seri})`, "", "TEBLIGLER");
    const kaynak = sahteBedesten([...KAYNAK, teblig("34109", "310"), teblig("34110", "311"), belge("8914391", "TÜRK PARASI KIYMETİNİ KORUMA HAKKINDA 32 SAYILI KARAR", "", "CB_KARAR"), belge("4721", "TÜRK MEDENİ KANUNU"), belge("3713", "TERÖRLE MÜCADELE KANUNU"), belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU"), belge("4734", "KAMU İHALE KANUNU"), belge("698", "477 SAYILI KANUN İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK")]);
    const oburTeblig = await ara({ mevzuat_no: "34110", ifade: "310 sayılı Gelir Vergisi Genel Tebliği" }, { bedesten: kaynak });
    expect(oburTeblig.istekler).toEqual([{ no: "34110" }]);
    expect(oburTeblig.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: ifadede 310 numarası yazıyor, arama 34110 ile yapıldı (GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO:311)); 310 denenmedi"]);
    expect((await ara({ mevzuat_no: "34109", ifade: "310 sayılı Gelir Vergisi Genel Tebliği", sayfa: 2 }, { bedesten: kaynak })).notlar(BELIRSIZ)).toEqual([]); // belge önceki sayfada
    const ikisi = await ara({ mevzuat_no: "4735", ifade: "4734 sayılı Kamu İhale Kanunu" }, { bedesten: kaynak }); // ifadedeki numaranın belgesi adıyla geldi
    expect(ikisi.nolar).toEqual(["4735", "4734"]);
    expect(ikisi.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU"]);
    // Aynı numara, belgenin adındaki numara, madde olabilecek sayı, kısaltmanın karşılığı ve içte anılan kanunun numarası çelişki değildir.
    for (const [mevzuat_no, ifade] of [["4857", "4857 sayılı İş Kanunu"], ["34109", "310 sayılı Gelir Vergisi Genel Tebliği"], ["8914391", "32 sayılı Türk Parası Kıymetini Koruma Hakkında Karar"], ["4721", "TMK 743"], ["3713", "TMK"], ["6098", "TBK 344"], ["698", "477 sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması Hakkında KHK"]] as const) {
      expect((await ara({ mevzuat_no, ifade }, { bedesten: kaynak })).zarf, ifade).toMatchObject({ durum: "sonuc_var", uyari: [] });
    }
  });

  test("işleçli ifadeyle: ajan kaynağın diliyle süzüyor, ikisi tek istekte gider", async () => {
    const r = await ara({ mevzuat_no: "6098", ifade: "kira -tahliye" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6098", phrase: "kira -tahliye" }]);
    expect(r.nolar).toEqual(["6098"]);
    // Şapka taşıyabilecek sözcük varken de: numarasız ikinci istek başka belgeleri getirirdi.
    expect((await ara({ mevzuat_no: "6098", ifade: "milli savunma -tahliye" }, { bedesten })).istekler).toEqual([{ no: "6098", phrase: "milli savunma -tahliye" }]);
  });
});

// --- ad yolu ---------------------------------------------------------------------------------------------------------------

describe("numarasız ifade mevzuat adlarında aranır", () => {
  test("tek istek, kanun ilk sırada; not belge metinlerine bakılmadığını ve yolunu söyler", async () => {
    const r = await ara({ ifade: "İş Kanunu", boyut: 5 }, { bedesten });
    expect(r.govdeler).toEqual([{ ad: "İş Kanunu", sayfa: 1, boyut: 5 }]);
    expect(r.nolar).toEqual(["4857", "854"]);
    expect(r.zarf).toMatchObject({ toplam: 2, uyari: [], agent_action_hint: "auto_proceed" });
    expect(r.notlar("arama_yolu:")).toEqual([AD_NOTU("İş Kanunu")]);
  });

  test("hiçbir sözcük düşmez, şapka kalır; `yasa` resmî adıyla aranır ve notta görünür", async () => {
    for (const [ifade, ad] of [
      ["Hâkimler ve Savcılar Kanunu'nun", "Hâkimler ve Savcılar Kanunu"],
      ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 538)", "Vergi Usul Kanunu Genel Tebliği Sıra No 538"],
      ["İş Yasası", "İş Kanunu"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([belge("2802", "HÂKİMLER VE SAVCILAR KANUNU"), belge("538", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 538)", "", "TEBLIGLER"), IS]) });
      expect(r.istekler, ifade).toEqual([{ ad }]);
      expect(r.nolar, ifade).toHaveLength(1);
      expect(r.notlar("arama_yolu:")[0], ifade).toContain(`«${ad}»`);
    }
  });

  test("adda şapka taşıyabilecek sözcük varsa not öbür yazımın ayrı arandığını söyler", async () => {
    const r = await ara({ ifade: "Milli Eğitim" }, { bedesten: sahteBedesten([belge("1", "MİLLİ EĞİTİM TEŞKİLATI KANUNU"), belge("1739", "MİLLÎ EĞİTİM TEMEL KANUNU")]) });
    expect(r.nolar).toEqual(["1"]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: mevzuat adlarında arandı («Milli Eğitim»; kaynak şapkalı ve şapkasız yazımı ayrı sayar: Milli); belge metinlerinde aramak için icerik: true"]);
    const icerik = await ara({ ifade: "Milli Eğitim", icerik: true }, { bedesten: sahteBedesten([belge("1", "MİLLİ EĞİTİM TEŞKİLATI KANUNU"), belge("1739", "MİLLÎ EĞİTİM TEMEL KANUNU")]) });
    expect(icerik.notlar("arama_yolu:")[0]).toContain("ayrı sayar: Milli");
  });

  test("işleçli ya da tırnaklı ifade bugünkü `phrase` yolundadır; sonuçların anan belgeler olabileceği söylenir", async () => {
    for (const ifade of ["İş Kanunu -deniz", '"İş Kanunu"', "+iş +kanunu"]) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ phrase: ifade }]);
      expect(r.nolar, ifade).toContain("7036"); // adında `İş Kanunu` geçmez, metninde anar
      expect(r.notlar("arama_yolu:"), ifade).toEqual([`${ISLECLI}; sonuçlar ifadeyi metninde anan belgeler olabilir${CIKIS}`]);
    }
  });

  test("işleçli ifadenin notu mevzuatın kendisine giden yolu söyler, 0 sonuçta da; numara zaten verilmişse söylemez", async () => {
    const tirnakli = await ara({ ifade: '"6098 sayılı Borçlar Kanunu"' }, { bedesten });
    expect(tirnakli.zarf.durum).toBe("sonuc_yok");
    expect(tirnakli.notlar("arama_yolu:")).toEqual([`${ISLECLI}${CIKIS}`]);
    const teblig = await ara({ ifade: '"Vergi Usul Kanunu Genel Tebliği"' }, { bedesten }); // tebliğin bilinen numarası mevzuat_no değildir
    expect(teblig.notlar("arama_yolu:")).toEqual([`${ISLECLI}; mevzuatın kendisi için adını tırnaksız ve işleçsiz yazın`]);
    expect((await ara({ ifade: "kira -tahliye", mevzuat_no: "6098" }, { bedesten })).notlar("arama_yolu:")).toEqual([`${ISLECLI}; sonuçlar ifadeyi metninde anan belgeler olabilir`]);
    expect((await ara({ ifade: "olmayan -konu", mevzuat_no: "6098" }, { bedesten })).notlar("arama_yolu:")).toEqual([]);
    expect((await ara({ ifade: '"İş Kanunu"' }, { bedesten: { tamam: false, sebep: "http_500" } })).notlar("arama_yolu:")).toEqual([]);
  });

  test("numaranın yanındaki tırnaklı kısaltma numara yolundadır", async () => {
    const r = await ara({ ifade: '213 sayılı "VUK"' }, { bedesten });
    expect(r.istekler).toEqual([{ no: "213" }]);
    expect(r.nolar).toEqual(["213"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("noktalaması silinen ad işleç sanılmaz: geçerli ifade girdi hatasına dönmez", async () => {
    for (const icerik of [undefined, true]) {
      const r = await ara({ ifade: "Kira (NOT) tahliye", icerik }, { bedesten });
      expect(r.istekler).toEqual([{ ad: "Kira NOT tahliye" }, { phrase: "Kira NOT tahliye" }]);
      expect((await ara({ ifade: "Deneme (NOT) Kanunu", icerik }, { bedesten: sahteBedesten([belge("1", "DENEME NOT KANUNU")]) })).nolar).toEqual(["1"]);
    }
  });

  test("ad isteği hata alırsa başka alanla yinelenmez", async () => {
    const r = await ara({ ifade: "İş Kanunu" }, { bedesten: { tamam: false, sebep: "http_500" } });
    expect(r.istekler).toEqual([{ ad: "İş Kanunu" }]);
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_500" });
    expect((await ara({ ifade: "Olmayan Kanun" }, { bedesten }, { durumlar: BOZUK_KANARYA })).istekler).toHaveLength(1);
  });
});

describe("ad bulunamazsa belge metinlerinde aranır", () => {
  test("yalnız sayıdan oluşan ifade ad taşımaz: not adı tutan belgeden söz etmez, sonuçların ilgisiz olabileceği söylenir; sıra değişmez", async () => {
    const kaynak = sahteBedesten([belge("5320", "CEZA MUHAKEMESİ KANUNUNUN YÜRÜRLÜK VE UYGULAMA ŞEKLİ HAKKINDA KANUN", "5237 sayılı Kanunun 141 inci maddesi"), belge("633", "DİYANET İŞLERİ KANUNU", "5237 sayılı Kanunun 141 inci maddesi"), belge("2813", "BİLGİ TEKNOLOJİLERİ KANUNU", "5651 sayılı Kanunun 8 inci maddesi"), belge("5237", "TÜRK CEZA KANUNU")]);
    for (const [ifade, ad, nolar] of [["5237/141", "5237 141", ["633", "5320"]], ["5651 8/A", "5651 8 A", ["2813"]]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ ad }, { phrase: ad.replace(" A", "") }]);
      expect(r.nolar, ifade).toEqual(nolar);
      expect(r.notlar("arama_yolu:"), ifade).toEqual([`arama_yolu: adında «${ad}» geçen mevzuat bulunamadı; sonuçlar ifadeyi metninde anan belgeler olabilir`]);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual(["eslesme_belirsiz: ifadede ad yok, yalnız sayı var; sonuçlar bu sayıları metninde anan ilgisiz belgeler olabilir. Numarayla aramak için «N sayılı Kanun» ya da mevzuat_no yazın"]);
    }
    expect((await ara({ ifade: "5237/141", icerik: true }, { bedesten: kaynak })).zarf.uyari).toEqual([ARANMADI]); // ajan metni istedi
    expect((await ara({ ifade: "9999/141" }, { bedesten: kaynak })).zarf).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
  });

  test("not sonuçların ifadeyi anan belgeler olabileceğini söyler", async () => {
    const r = await ara({ ifade: "kiraya veren" }, { bedesten });
    expect(r.istekler).toEqual([{ ad: "kiraya veren" }, { phrase: "kiraya veren" }]);
    expect(r.nolar).toEqual(["6098"]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: adında «kiraya veren» geçen mevzuat bulunamadı; sonuçlar ifadeyi metninde anan belgeler olabilir"]);
  });

  test("baştaki numara metin isteğinden çıkar, kaynağa giden ifade notta görünür", async () => {
    const r = await ara({ ifade: "9999 sayılı Kiraya Veren Kanunu" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "9999" }, { ad: "Kiraya Veren Kanunu" }, { phrase: "Kiraya Veren Kanunu" }]);
    expect(r.notlar("sorgu_dili:")).toEqual(["sorgu_dili: kaynağa giden ifade: Kiraya Veren Kanunu"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("adı bütün sözcükleri taşıyan belge metin sonuçlarında başa alınır", async () => {
    const kaynak = sahteBedesten([belge("1111", "BİRİNCİ DENEME KANUNU", "suç gelirlerinin aklanmasının önlenmesi"), belge("5549", "SUÇ GELİRLERİNİN AKLANMASININ ÖNLENMESİ HAKKINDA KANUN")]);
    const r = await ara({ ifade: "Suç Gelirlerinin Aklanmasının Önlenmesi Kanunu" }, { bedesten: kaynak });
    expect(r.nolar).toEqual(["5549", "1111"]);
    expect(r.zarf.toplam).toBe(2);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: adında «Suç Gelirlerinin Aklanmasının Önlenmesi Kanunu» geçen mevzuat bulunamadı; adı bütün sözcükleri taşıyan belge başta, öbür sonuçlar ifadeyi metninde anan belgeler olabilir"]);
  });

  test("`Yasa`: metinde ajanın kendi sözcüğü aranır; resmî adı «YASASI» olan belge de gelir", async () => {
    const r = await ara({ ifade: "Muhtar Ödenek ve Sosyal Güvenlik Yasası" }, { bedesten: sahteBedesten([belge("2108", "MUHTAR ÖDENEK VE SOSYAL GÜVENLİK YASASI")]) });
    expect(r.istekler).toEqual([{ ad: "Muhtar Ödenek ve Sosyal Güvenlik Kanunu" }, { phrase: "Muhtar Ödenek ve Sosyal Güvenlik Yasası" }]);
    expect(r.nolar).toEqual(["2108"]);
  });

  test("metinde de yoksa sonuc_yok; `yasa` çevrildiyse dar olabilir uyarısı düşer", async () => {
    const r = await ara({ ifade: "Olmayan Şey Kanunu" }, { bedesten });
    expect(r.zarf).toMatchObject({ durum: "sonuc_yok", toplam: 0, uyari: [BELIRSIZ] });
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: adında «Olmayan Şey Kanunu» geçen mevzuat bulunamadı; belge metinlerinde yok"]);
    expect(r.notlar("yazim:")).toEqual([]);
    const yasa = await ara({ ifade: "Olmayan Şey Yasası" }, { bedesten });
    expect(yasa.zarf.uyari).toEqual(["sorgu_dar_olabilir", BELIRSIZ]);
    expect(yasa.notlar("sorgu_dar_olabilir:")[0]).toMatch(/farklı gitti.*arama_yolu.*yan yana.*mevzuat_no/u);
  });

  test("ifadenin bir bölümü gönderilmediyse 0 sonuç kesin değildir: seri numarası yazımı, dayanak kanunun numarası", async () => {
    for (const ifade of ["538 nolu Olmayan Konu Tebliği", "9999 sayılı Olmayan Konu Kanununun Uygulanmasına Dair Tebliğ"]) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
    }
  });

  test("metin isteği hata alırsa 0 sonuç «yok» sayılmaz", async () => {
    const r = await ara({ ifade: "kiraya veren" }, { bedesten: (istek, sira) => (sira === 1 ? bedesten(istek) : { tamam: false, sebep: "http_503" }) });
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: adında «kiraya veren» geçen mevzuat bulunamadı; belge metinlerinde arama yanıt vermedi"]);
  });

  test("Bedesten'e en çok üç istek gider: numara, ad, metin; şapkasız dördüncü yapılmaz", async () => {
    const r = await ara({ ifade: "9999 sayılı Milli Konu Kanunu" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "9999" }, { ad: "Milli Konu Kanunu" }, { phrase: "Milli Konu Kanunu" }]);
    expect(r.zarf.uyari).toEqual(expect.arrayContaining([BELIRSIZ, "sorgu_dar_olabilir"])); // adı şapkalı kayıtlı olabilir, bakılamadı
  });
});

// --- kanunu numarasıyla yazan kalıplar ----------------------------------------------------------------------------------------

describe("numara ile türün yanında tarih, madde ya da ayrı yazılmış ad varsa da numaranın belgesi gelir", () => {
  const KHK = (no: string, ad: string) => belge(no, `${ad} HAKKINDA KANUN HÜKMÜNDE KARARNAME`, "", "KHK");
  const CBK = (no: string, ad: string) => belge(no, `${ad} HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: ${no})`, "", "CB_KARARNAME");
  const DMK = belge("657", "DEVLET MEMURLARI KANUNU");
  const IIK = { ...belge("2004", "İCRA VE İFLAS KANUNU"), tr_uri: null, tertip: "3" };
  const BASIN = belge("5187", "BASIN KANUNU");
  /** Numara kaybolursa ilk sıraya bunlar gelir: tarihi, sayıları ve kanunların adını taşıyan başka belgeler. */
  const YANLIS = [
    belge("4359", "BİRİNCİ DENEME KANUNU", "22/5/2003 14/7/1965 9/7/2018 10/7/2018 11/1/2011 tarihli ve 4 cbk cumhurbaşkanlığı kararnamesi 375 khk kanun hükmünde kararname 2004 kanun 5 72 28 1"),
    belge("5", "İKİNCİ DENEME KANUNU"), belge("28", "ÜÇÜNCÜ DENEME KANUNU"), belge("72", "DÖRDÜNCÜ DENEME KANUNU"), CBK("5", "BEŞİNCİ DENEME"), KHK("28", "ALTINCI DENEME"),
    belge("5680", "BASIN KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "5187 sayılı kanun no"), belge("9001", "İŞ KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "4857 sayılı kanun 17"),
  ];
  const kaynak = sahteBedesten([...YANLIS, ...KAYNAK, DMK, IIK, BASIN, KHK("703", "UYUM"), KHK("375", "MEMURLARIN ÖDEMELERİ"), CBK("1", "TEŞKİLAT"), CBK("4", "BAĞLI KURULUŞLAR")]);
  const tekIstek = async (ifade: string, no: string) => {
    const r = await ara({ ifade }, { bedesten: kaynak });
    expect(r.istekler, ifade).toEqual([{ no }]);
    expect(r.nolar, ifade).toEqual([no]);
    expect(r.zarf.uyari, ifade).toEqual([]);
    return r;
  };

  test("tarihiyle anılan kanun, KHK ve kararname: aranan tarih değil numaradır", async () => {
    for (const [ifade, no] of [
      ["22/5/2003 tarihli ve 4857 sayılı Kanun", "4857"], ["14/7/1965 tarihli ve 657 sayılı Kanun", "657"], ["22.05.2003 tarih ve 4857 sayılı Kanun'un", "4857"],
      ["9/7/2018 tarihli ve 703 sayılı KHK", "703"], ["10/7/2018 tarihli ve 1 sayılı Cumhurbaşkanlığı Kararnamesi", "1"],
    ] as const) await tekIstek(ifade, no);
  });

  test("tarih ay adıyla, büyük harfle, virgülle ya da bağlaçsız da, mahkeme yazısındaki gibi `gün ve` diye de yazılabilir", async () => {
    for (const tarih of ["22 Mayıs 2003 tarihli ve", "22 MAYIS 2003 TARİHLİ VE", "22/5/2003 TARİHLİ VE", "22.05.2003 TARİH VE", "22/5/2003 tarihli,", "22 Mayıs 2003 tarihli", "22.05.2003 gün ve", "22.5.2003 GÜN VE", "22 Mayıs 2003 günlü ve", "22/5/2003 GÜNLÜ,", "22-05-2003 tarihli ve", "22/5/2003 T. ve"])
      for (const [anilan, no] of [["4857 sayılı Kanun", "4857"], ["4857 SAYILI İŞ KANUNU", "4857"], ["4857 sayılı İş Kanunu'nun", "4857"], ["703 sayılı KHK", "703"], ["1 sayılı Cumhurbaşkanlığı Kararnamesi", "1"]] as const) await tekIstek(`${tarih} ${anilan}`, no);
  });

  test("tarih yalnız numarasıyla anılan türde atılır: başka bir kurumun kararı aynı sayılı Cumhurbaşkanı kararına uyarısız dönmez", async () => {
    const CBK_KARARI = belge("10747", "BAZI TAŞINMAZLARIN ACELE KAMULAŞTIRILMASI HAKKINDA KARAR (KARAR SAYISI: 10747)", "", "CB_KARAR");
    for (const ifade of ["21 Aralık 2023 tarihli ve 10747 sayılı BDDK Kararı", "21.12.2023 gün ve 10747 sayılı SPK Kararı"]) expect((await ara({ ifade }, { bedesten: sahteBedesten([CBK_KARARI]) })).zarf.uyari, ifade).not.toEqual([]);
  });

  test("adı tarihle ve başka bir kanunun numarasıyla başlayan belge, türü yazılmasa da adıyla gelir", async () => {
    const AD = "3 MART 1340 TARİHLİ VE 431 SAYILI KANUNLA HAZİNEYE KALAN TAŞINMAZ MALLARIN DEVRİ HAKKINDA";
    const tarihli = sahteBedesten([belge("431", "HANEDANIN ÇIKARILMASINA DAİR KANUN"), belge("4071", `${AD} KANUN`)]);
    for (const ifade of [AD, `${AD} KANUN`]) {
      const r = await ara({ ifade }, { bedesten: tarihli });
      expect(r.nolar, ifade).toEqual(["4071"]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test.each([
    ["22/5/2003 tarihli ve 4857 sayılı Kanunun 17. maddesi", "4857", "17. maddesi", "tr://kanun/4857/m17"],
    ["22 Mayıs 2003 tarihli ve 4857 sayılı İş Kanununun 17. maddesi", "4857", "17. maddesi", "tr://kanun/4857/m17"],
    ["11 Ocak 2011 tarihli, 6098 sayılı Kanun (Türk Borçlar Kanunu) madde 49", "6098", "madde 49", "tr://kanun/6098/m49"],
    ["22/5/2003 T. ve 4857 S. Kanun m. 17", "4857", "m. 17", "tr://kanun/4857/m17"],
    ["4 CBK 5", "4", "5", "tr://cbk/4/m5"],
    ["4 CBK 5/1", "4", "5/1", "tr://cbk/4/m5"],
    ["375 KHK 28", "375", "28", "tr://khk/375/m28"],
    ["4857 sayılı Kanun (İş Kanunu) madde 17", "4857", "madde 17", "tr://kanun/4857/m17"],
    ["6098 sayılı Kanunun (Türk Borçlar Kanunu) 49. maddesi", "6098", "49. maddesi", "tr://kanun/6098/m49"],
    ["11/1/2011 tarihli ve 6098 sayılı Kanun (Türk Borçlar Kanunu) madde 49", "6098", "madde 49", "tr://kanun/6098/m49"],
    ["4857 sayılı Kanun: İş Kanunu m. 17", "4857", "m. 17", "tr://kanun/4857/m17"],
    ["Basın Kanunu Kanun No: 5187 madde 11", "5187", "madde 11", "tr://kanun/5187/m11"],
  ])("%s", async (ifade, no, yazilan, adres) => {
    const r = await tekIstek(ifade, no);
    expect(r.notlar("arama_yolu: «")).toEqual([`arama_yolu: «${yazilan}» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: ${adres})`]);
  });

  test("ad tür sözcüğünden sonra yazılmış: ayraçta, iki noktadan ve çizgiden sonra, `Kanun No:` önünde", async () => {
    for (const [ifade, no] of [["4857 sayılı Kanun (İş Kanunu)", "4857"], ["4857 no'lu Kanun (İş Kanunu)", "4857"], ["4857 sayılı Kanun: İş Kanunu", "4857"], ["4857 sayılı Kanun - İş Kanunu", "4857"], ["Basın Kanunu Kanun No: 5187", "5187"], ["Kanun No: 5187 Basın Kanunu", "5187"], ["BASIN KANUNU Kanun No. 5187 Kabul Tarihi: 9.6.2004", "5187"]] as const) await tekIstek(ifade, no);
  });

  test("türün önündeki yıl numara değildir; kanunun numarası yıla benzese de numaradır", async () => {
    await tekIstek("2018 KHK 703", "703");
    const r = await tekIstek("2004 Kanun 72", "2004");
    expect(r.notlar("arama_yolu: «")).toEqual(["arama_yolu: «72» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(mevzuat_no: 2004, madde: 72)"]);
  });

  test("ad başka ayraçla ya da ayraçsız yazılmışsa da numaranın belgesi uyarısız atılmaz", async () => {
    const TCK = belge("5237", "TÜRK CEZA KANUNU");
    const YURURLUK = belge("5252", "TÜRK CEZA KANUNUNUN YÜRÜRLÜK VE UYGULAMA ŞEKLİ HAKKINDA KANUN", "5237 sayılı kanun türk ceza kanunu"); // adı ifadenin bütün sözcüklerini taşıyor, tür sözcüğü de az değil
    const IS_MAHKEMELERI = belge("7036", "İŞ MAHKEMELERİ KANUNU", "4857 sayılı kanun iş mahkemeleri kanunu");
    const KIK = belge("4734", "KAMU İHALE KANUNU"), SOZLESME = belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU");
    const baska = sahteBedesten([YURURLUK, IS_MAHKEMELERI, TCK, IS, KIK, SOZLESME]);
    for (const ifade of ["5237 sayılı Kanun, Türk Ceza Kanunu m. 157", "5237 sayılı Kanun Türk Ceza Kanunu", "5237 sayılı Kanun [Türk Ceza Kanunu]", "5237 sayılı Kanun (Türk Ceza Kanunu"]) {
      const r = await ara({ ifade }, { bedesten: baska });
      expect(r.istekler, ifade).toEqual([{ no: "5237" }]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    // Ad numaranınki değilse ikisi birlikte, uyarıyla. İfadeyi yalnız metninde anan torba kanun da numaranınkini düşürmez.
    const TORBA = belge("9002", "BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", "4857 sayılı kanun iş mahkemeleri kanunu");
    for (const [ifade, belgeler, nolar] of [
      ["4857 sayılı Kanun (İş Mahkemeleri Kanunu)", baska, ["4857", "7036"]], ["4857 sayılı Kanun, İş Mahkemeleri Kanunu", baska, ["4857", "7036"]], ["4735 sayılı Kanun, Kamu İhale Kanunu", baska, ["4735"]],
      ["4857 sayılı Kanun, İş Mahkemeleri Kanunu", sahteBedesten([IS, TORBA]), ["4857", "9002"]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: belgeler });
      expect(r.nolar, ifade).toEqual(nolar);
      expect(r.zarf.uyari, ifade).toEqual([BELIRSIZ]);
    }
  });

  test("ayraçta numarasıyla başka bir mevzuat yazıyorsa uyarı kalır", async () => {
    const HMK = belge("6100", "HUKUK MUHAKEMELERİ KANUNU");
    const HUMK = belge("1086", "HUKUK USULÜ MUHAKEMELERİ KANUNU", "", "MULGA");
    const r = await ara({ ifade: "6100 sayılı Kanun (1086 sayılı Hukuk Usulü Muhakemeleri Kanunu)" }, { bedesten: sahteBedesten([HMK, HUMK]) });
    expect(r.nolar[0]).toBe("6100");
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });
});

// --- sonuç sırası --------------------------------------------------------------------------------------------------------------

describe("numaranın önündeki niteleyici numarayla aramayı engellemez (canlıda `mülga 1475 sayılı İş Kanunu m. 14` ilgisiz belgeler getiriyordu)", () => {
  test("numaranın belgesi gelir, uyarı düşmez, madde kendi kanununa bağlanır", async () => {
    const kaynak = sahteBedesten([
      belge("4301", "BİRİNCİ DENEME KANUNU", "mülga 1475 sayılı İş Kanunu, yürürlükteki 4857 sayılı Kanun, (mülga) 1475 sayılı Kanun, eski 1475 İş Kanunu"), belge("1475", "İŞ KANUNU"), belge("4857", "İŞ KANUNU"),
    ]);
    for (const [ifade, no] of [["mülga 1475 sayılı İş Kanunu m. 14", "1475"], ["(mülga) 1475 sayılı Kanun", "1475"], ["eski 1475 İş Kanunu", "1475"], ["yürürlükteki 4857 sayılı Kanun", "4857"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    const r = await ara({ ifade: "mülga 1475 sayılı İş Kanunu m. 14" }, { bedesten: kaynak });
    expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("tr://kanun/1475/m14"))).toBe(true);
  });

  test("numaranın iki kanunundan biri kalkmış kayıtsa `mülga` onu söyler", async () => {
    const kaynak = sahteBedesten([belge("6570", "İSTANBUL TAHKİM MERKEZİ KANUNU"), belge("6570", "GAYRİMENKUL KİRALARI HAKKINDA KANUN", "", "MULGA")]);
    const r = await ara({ ifade: "mülga 6570 sayılı Kanun" }, { bedesten: kaynak });
    expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur)).toEqual(["MULGA", "KANUN"]);
    expect(r.zarf.uyari).toEqual([]);
    expect((await ara({ ifade: "6570 sayılı Kanun" }, { bedesten: kaynak })).zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("kalkmış kayıt geldiyse madde ondan istenir; yürürlükteki kaydı da varsa onun adresi ayrıca yazılır", async () => {
    const kaynak = sahteBedesten([belge("506", "SOSYAL SİGORTALAR KANUNU"), belge("506", "SOSYAL SİGORTALAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("818", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("5237", "TÜRK CEZA KANUNU")]);
    const NOT = (cagri: string) => [`arama_yolu: «m. 3» madde atfı sayıldı, numara ve ad aramasına girmedi; ${cagri}`];
    const IKISI = NOT("maddenin kaldırılmış metni: mevzuat_getir(tr_uri: tr://mulga/506/m3); madde hâlâ yürürlükteyse: mevzuat_getir(tr_uri: tr://kanun/506/m3)");
    for (const [ifade, notlar] of [
      ["mülga 506 sayılı Kanun m. 3", IKISI], ["mülga 506 sayılı Kanun m. 3 ile 5237 sayılı Kanun", IKISI], ["5237 sayılı Kanun ve mülga 506 sayılı Kanun m. 3", IKISI],
      ["mülga 818 sayılı Kanun m. 3", NOT("maddenin kaldırılmış metni: mevzuat_getir(tr_uri: tr://mulga/818/m3)")], ["mülga 818 sayılı Kanun m. 3 ile 5237 sayılı Kanun", NOT("maddenin kaldırılmış metni: mevzuat_getir(tr_uri: tr://mulga/818/m3)")],
      ["506 sayılı Kanun m. 3", NOT("maddenin metni: mevzuat_getir(tr_uri: tr://kanun/506/m3)")],
    ] as const) expect((await ara({ ifade }, { bedesten: kaynak })).notlar("arama_yolu: «"), ifade).toEqual(notlar);
  });

  test("niteleyici ardına ya da araya yazılmışsa da kalkmış kanun aranır", async () => {
    const kaynak = sahteBedesten([belge("4912", "BİRİNCİ DENEME KANUNU", "Türk Ceza Kanunu eski mülga 6085 sayılı Kanun 11 5 1953 tarihli"), belge("5237", "TÜRK CEZA KANUNU"), belge("765", "TÜRK CEZA KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("6085", "SAYIŞTAY KANUNU")]);
    for (const [ifade, no, uyari] of [["Türk Ceza Kanunu (eski)", "765", [BELIRSIZ]], ["TCK (mülga) m. 125", "765", [BELIRSIZ]], ["6085 sayılı Kanun (mülga)", "6085", [BELIRSIZ]], ["11/5/1953 tarihli mülga 6085 sayılı Kanun", "6085", [BELIRSIZ]], ["765 sayılı mülga TCK", "765", []]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.istekler, r.nolar, r.zarf.uyari], ifade).toEqual([[{ no }], [no], uyari]);
    }
  });

  test("`… KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ` o kanunun adıdır: adı da yazılmışsa ayrıca aranmaz, «başka bir mevzuatın adı» denmez", async () => {
    const kaynak = sahteBedesten([
      belge("2918", "KARAYOLLARI TRAFİK KANUNU"), belge("2918", "KARAYOLLARI TRAFİK KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("5520", "KURUMLAR VERGİSİ KANUNU"), belge("5422", "KURUMLAR VERGİSİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ", "", "MULGA"),
      belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("4734", "KAMU İHALE KANUNU"), belge("5237", "TÜRK CEZA KANUNU"),
    ]);
    for (const [ifade, kayitlar] of [
      ["mülga 2918 sayılı Karayolları Trafik Kanunu m. 3", ["MULGA 2918", "KANUN 2918"]], ["mülga 5422 sayılı Kurumlar Vergisi Kanunu", ["MULGA 5422"]], ["5422 sayılı Kurumlar Vergisi Kanunu", ["MULGA 5422"]], ["5237 sayılı TCK ile mülga 2918 sayılı Karayolları Trafik Kanunu", ["KANUN 5237", "MULGA 2918", "KANUN 2918"]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.zarf.sonuclar.map((k) => `${(k as MevzuatKunye).tur} ${(k as MevzuatKunye).mevzuat_no}`), ifade).toEqual(kayitlar);
      expect([r.istekler.filter((i) => "ad" in i), r.zarf.uyari], ifade).toEqual([[], []]);
    }
    // Adı başka olan kalkmış kayıtta ad yine denetlenir
    const baska = await ara({ ifade: "mülga 4735 sayılı Kamu İhale Kanunu" }, { bedesten: kaynak });
    expect(baska.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU"]);
  });

  test("numara bugün yürürlükteki bir kanununsa o kesinmiş gibi verilmez, maddesi önerilmez; öbür kanunun yanında da", async () => {
    const kaynak = sahteBedesten([belge("6085", "SAYIŞTAY KANUNU"), belge("5237", "TÜRK CEZA KANUNU"), belge("1475", "İŞ KANUNU"), belge("506", "SOSYAL SİGORTALAR KANUNU"), belge("506", "SOSYAL SİGORTALAR KANUNU", "", "MULGA")]);
    const NOT = (yazilan: string) => `eslesme_belirsiz: ifade kalkmış bir kanunu söylüyor («${yazilan}»), 6085 = SAYIŞTAY KANUNU kaynakta kalkmış görünmüyor; aynı numaralı eski bir kanun aranıyor olabilir`;
    for (const [ifade, nolar, yazilan] of [
      ["mülga 6085 sayılı Kanun m. 3", ["6085"], "mülga 6085 sayılı Kanun"], ["eski 6085", ["6085"], "eski 6085 sayılı Kanun"], ["mülga 6085 sayılı Kanun m. 3 ile 5237 sayılı Kanun", ["6085", "5237"], "mülga 6085 sayılı Kanun"],
      ["5237 sayılı Kanun ile mülga 6085 sayılı Kanun m. 3", ["5237", "6085"], "mülga 6085 sayılı Kanun"], ["mülga 506 ve 6085 sayılı Kanunlar", ["506", "6085", "506"], "mülga 6085 sayılı Kanun"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.nolar, ifade).toEqual(nolar);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([NOT(yazilan)]);
      expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("6085/m3")), ifade).toBe(false);
    }
    // Numara kaynakta yoksa, onu metninde anan kanun için söylenmez
    const anan = await ara({ ifade: "mülga 9999 sayılı Kanun", icerik: true }, { bedesten: sahteBedesten([belge("4301", "BİRİNCİ DENEME KANUNU", "mülga 9999 sayılı Kanun")]) });
    expect([anan.nolar, anan.notlar(BELIRSIZ)]).toEqual([["4301"], ["eslesme_belirsiz: 9999 numaralı mevzuat kaynakta bulunamadı"]]);
    // Kalkmış kaydı olan ve kalktığı bilinen (1475: yalnız 14. maddesi yürürlükte) kanun söylenendir
    for (const [ifade, kayitlar] of [
      ["mülga 506 sayılı Kanun", ["MULGA 506", "KANUN 506"]], ["mülga 1475 sayılı Kanun", ["KANUN 1475"]], ["mülga 506 ve 1475 sayılı Kanunlar", ["MULGA 506", "KANUN 1475", "KANUN 506"]], ["mülga 506 sayılı Kanun ile 5237 sayılı Kanun", ["MULGA 506", "KANUN 5237", "KANUN 506"]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.zarf.sonuclar.map((k) => `${(k as MevzuatKunye).tur} ${(k as MevzuatKunye).mevzuat_no}`), ifade).toEqual(kayitlar);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });
});

describe("kalkmış kanun isteğine aynı numaralı kalkmış KHK cevap vermez", () => {
  const KMK = belge("634", "KAT MÜLKİYETİ KANUNU"), KHK = belge("634", "AVRUPA BİRLİĞİ BAKANLIĞININ TEŞKİLAT VE GÖREVLERİ HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "MULGA_KHK");
  const kaynak = sahteBedesten([KHK, belge("634", "BİR DENEME KARARI (KARAR SAYISI: 634)", "", "CB_KARAR"), KMK, belge("5237", "TÜRK CEZA KANUNU")]);
  const adlar = (r: Awaited<ReturnType<typeof ara>>) => r.zarf.sonuclar.map((k) => (k as MevzuatKunye).ad);

  test("yürürlükteki kanun başta ve uyarılı, maddesi önerilmez; öbür kanunun yanında da", async () => {
    for (const ifade of ["mülga 634 sayılı Kanun m. 3", "mülga 634", "mülga 634 sayılı Kanun m. 3 ile 5237 sayılı Kanun", "mülga 634 ve 5237 sayılı Kanunlar"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(adlar(r)[0], ifade).toBe(KMK.ad);
      expect(adlar(r), ifade).toContain(KHK.ad);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ)[0], ifade).toBe("eslesme_belirsiz: ifade kalkmış bir kanunu söylüyor («mülga 634 sayılı Kanun»), 634 = KAT MÜLKİYETİ KANUNU kaynakta kalkmış görünmüyor; aynı numaralı eski bir kanun aranıyor olabilir");
      expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("634/m3")), ifade).toBe(false);
    }
  });

  test("kanundan sonra, aynı numaralı ilgisiz karardan önce gelir; numaranın kanunu yoksa ilk sıradadır", async () => {
    const KADRO = belge("190", "GENEL KADRO VE USULÜ HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "MULGA_KHK"), OHAL = belge("702", "BİR DENEME CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 702)", "", "MULGA_CBK");
    const kararli = sahteBedesten([...["190", "634", "702"].map((no) => belge(no, `BİR DENEME KARARI (KARAR SAYISI: ${no})`, "", "CB_KARAR")), KHK, KMK, KADRO, OHAL, belge("5237", "TÜRK CEZA KANUNU")]);
    for (const [no, tur] of [["190", "MULGA_KHK"], ["702", "MULGA_CBK"]] as const) {
      for (const ifade of [`${no} sayılı Kanun`, `mülga ${no} sayılı Kanun`]) {
        const r = await ara({ ifade }, { bedesten: kararli });
        expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur), ifade).toEqual([tur, "CB_KARAR"]);
        expect(r.notlar(BELIRSIZ), ifade).toEqual([`eslesme_belirsiz: ${no} numaralı Kanun kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir`]);
      }
      expect(((await ara({ ifade: `5237 sayılı Kanun ile mülga ${no} sayılı Kanun` }, { bedesten: kararli })).zarf.sonuclar[1] as MevzuatKunye).tur).toBe(tur);
    }
    for (const [ifade, uyari] of [["634 sayılı Kanun", []], ["mülga 634 sayılı Kanun", [BELIRSIZ]], ["634 sayılı Kat Mülkiyeti Kanunu", []]] as const) {
      const r = await ara({ ifade }, { bedesten: kararli });
      expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur), ifade).toEqual(["KANUN", "MULGA_KHK", "CB_KARAR"]);
      expect(r.zarf.uyari, ifade).toEqual(uyari);
    }
    // Yazılan adın kendisi başka numaradaysa o da öncedir
    const adas = sahteBedesten([belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU"), belge("4735", "BİR DENEME HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "MULGA_KHK"), belge("4735", "BİR DENEME KARARI (KARAR SAYISI: 4735)", "", "CB_KARAR"), belge("4734", "KAMU İHALE KANUNU")]);
    expect((await ara({ ifade: "4735 sayılı Kamu İhale Kanunu" }, { bedesten: adas })).zarf.sonuclar.map((k) => `${(k as MevzuatKunye).tur} ${(k as MevzuatKunye).mevzuat_no}`)).toEqual(["KANUN 4735", "KANUN 4734", "MULGA_KHK 4735", "CB_KARAR 4735"]);
  });

  test("kalkmış kaydın türünü kodu değil asıl türü söyler: 34 sayılı kararname `MULGA` kodlu, 124 sayılı kalkmış kararname KHK değil", async () => {
    const CBK = (no: string, tur: string) => belge(no, `BİR DENEME HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ${tur === "MULGA" ? "" : ` (KARARNAME NUMARASI: ${no})`}`, "", tur);
    const kararname = sahteBedesten([CBK("34", "MULGA"), belge("34", "BİR DENEME KARARI (KARAR SAYISI: 34)", "", "CB_KARAR"), CBK("34", "CB_KARARNAME"), CBK("124", "MULGA_CBK"), belge("124", "YÜKSEKÖĞRETİM ÜST KURULUŞLARI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK"), CBK("124", "CB_KARARNAME"), belge("5237", "TÜRK CEZA KANUNU")]);
    const YOK = "eslesme_belirsiz: 34 numaralı Kanun kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir";
    const DURUYOR = "eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («mülga 124 sayılı KHK»), 124 = YÜKSEKÖĞRETİM ÜST KURULUŞLARI HAKKINDA KANUN HÜKMÜNDE KARARNAME kaynakta kalkmış görünmüyor";
    for (const [ifade, ilk, belirsiz] of [
      ["mülga 34 sayılı Kanun m. 3", "MULGA", [YOK]], ["34 sayılı Kanun m. 3", "MULGA", [YOK]], ["mülga 34 sayılı Kanun m. 3 ile 5237 sayılı Kanun", "MULGA", [YOK]], ["mülga 124 sayılı KHK m. 3", "KHK", [DURUYOR]],
      ["124 sayılı KHK", "KHK", []], ["mülga 34 sayılı CBK", "MULGA", []], ["34 sayılı CBK", "CB_KARARNAME", []], ["mülga 124 sayılı CBK", "MULGA_CBK", []], ["mülga 124 sayılı Kararname", "MULGA_CBK", []],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kararname });
      expect([(r.zarf.sonuclar[0] as MevzuatKunye).tur, r.notlar(BELIRSIZ)], ifade).toEqual([ilk, belirsiz]);
      if (belirsiz.length > 0) expect(r.notlar("arama_yolu: «"), ifade).toEqual(["arama_yolu: «m. 3» madde atfı sayıldı, numara ve ad aramasına girmedi"]);
    }
  });

  test("kaynakta yalnız kalkmış kaydı duran KHK bulunmuştur: «bulunamadı» denmez, maddesi ondan istenir", async () => {
    const patent = sahteBedesten([belge("551", "BİR DENEME KARARI (KARAR SAYISI: 551)", "", "CB_KARAR"), belge("551", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "MULGA_KHK")]);
    for (const ifade of ["551 sayılı KHK", "mülga 551 sayılı KHK", "mülga 551 sayılı KHK m. 3", "551 sayılı Kararname", "551 sayılı Patent Haklarının Korunması Hakkında KHK"]) {
      const r = await ara({ ifade }, { bedesten: patent });
      expect([r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur), r.zarf.uyari], ifade).toEqual([["MULGA_KHK", "CB_KARAR"], []]);
    }
    expect((await ara({ ifade: "mülga 551 sayılı KHK m. 3" }, { bedesten: patent })).notlar("arama_yolu: «")).toEqual(["arama_yolu: «m. 3» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin kaldırılmış metni: mevzuat_getir(tr_uri: tr://mulga/551/m3)"]);
    expect((await ara({ ifade: "551 sayılı CBK" }, { bedesten: patent })).notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 551 numaralı Cumhurbaşkanlığı Kararnamesi kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir"]);
  });

  test("adı da yazılmışsa o ad başta; ifade KHK diyorsa kalkmış KHK başta kalır", async () => {
    const adli = await ara({ ifade: "mülga 634 sayılı Kat Mülkiyeti Kanunu m. 3" }, { bedesten: kaynak });
    expect([adlar(adli)[0], adli.zarf.uyari]).toEqual([KMK.ad, []]);
    for (const ifade of ["mülga 634 sayılı KHK", "634 sayılı KHK", "mülga 634 sayılı Avrupa Birliği Bakanlığının Teşkilat ve Görevleri Hakkında KHK"]) expect(adlar(await ara({ ifade }, { bedesten: kaynak }))[0], ifade).toBe(KHK.ad);
    const numarasiz = await ara({ ifade: "mülga Avrupa Birliği Bakanlığının Teşkilat ve Görevleri Hakkında KHK" }, { bedesten: kaynak });
    expect([adlar(numarasiz), numarasiz.zarf.uyari]).toEqual([[KHK.ad], []]);
  });
});

describe("numarası yazılmamış adın önündeki niteleyici: `eski Borçlar Kanunu` yürürlükteki kanun değildir", () => {
  const TBK = belge("6098", "TÜRK BORÇLAR KANUNU");
  const TCK = belge("5237", "TÜRK CEZA KANUNU");
  const ANAN = belge("6101", "BİRİNCİ DENEME KANUNU", "eski Borçlar Kanunu, yeni Türk Ceza Kanunu, mülga Kurumlar Vergisi Kanunu");
  const KVK = belge("5520", "KURUMLAR VERGİSİ KANUNU");

  test("kalkmış kanun biliniyorsa o gelir, kesin denmez, maddesi önerilmez", async () => {
    const r = await ara({ ifade: "eski Borçlar Kanunu m. 125" }, { bedesten: sahteBedesten([ANAN, TBK, belge("818", "BORÇLAR KANUNU", "", "MULGA")]) });
    expect(r.istekler).toEqual([{ no: "818" }]);
    expect(r.nolar).toEqual(["818"]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: «eski Borçlar Kanunu» 818 sayılı Borçlar Kanunu sayıldı (yürürlükteki: 6098); aranan başka bir kalkmış kanunsa numarasını yazın"]);
    expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("mevzuat_getir("))).toBe(false);
  });

  test("kalkmış kanun kaynakta yoksa ad yürürlüktekini getirir, uyarıyla", async () => {
    const r = await ara({ ifade: "eski Borçlar Kanunu" }, { bedesten: sahteBedesten([ANAN, belge("6098", "BORÇLAR KANUNU")]) });
    expect(r.istekler).toEqual([{ no: "818" }, { ad: "Borçlar Kanunu" }]);
    expect(r.nolar).toEqual(["6098"]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: «eski Borçlar Kanunu» 818 sayılı Borçlar Kanunu sayıldı, kaynakta yok; yürürlükteki 6098 sayılı kanundur"]);
    // Numarayı taşıyan başka türden belge o kanun değildir, sonuçlara girmez
    const gvk = await ara({ ifade: "eski Gelir Vergisi Kanunu" }, { bedesten: sahteBedesten([belge("193", "GELİR VERGİSİ KANUNU"), belge("5421", "BİR KARAR (KARAR SAYISI: 5421)", "", "CB_KARAR")]) });
    expect(gvk.nolar).toEqual(["193"]);
    expect(gvk.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: «eski Gelir Vergisi Kanunu» 5421 sayılı Gelir Vergisi Kanunu sayıldı, kaynakta yok; yürürlükteki 193 sayılı kanundur"]);
  });

  test("kalkmış kanun bilinmiyorsa yürürlükteki kesinmiş gibi verilmez; kaynakta kalkmış kayıt varsa o başa gelir", async () => {
    const r = await ara({ ifade: "mülga Kurumlar Vergisi Kanunu" }, { bedesten: sahteBedesten([ANAN, KVK]) });
    expect(r.nolar).toEqual(["5520"]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («mülga Kurumlar Vergisi Kanunu»), ilk sonuç kaynakta kalkmış görünmüyor: 5520 = KURUMLAR VERGİSİ KANUNU; aranan o değilse kalkmış olanın numarasını yazın"]);
    const kayitli = await ara({ ifade: "mülga Kurumlar Vergisi Kanunu" }, { bedesten: sahteBedesten([ANAN, KVK, belge("5422", "KURUMLAR VERGİSİ KANUNU", "", "MULGA")]) });
    expect(kayitli.nolar).toEqual(["5422", "5520"]);
    expect(kayitli.zarf.uyari).toEqual([]);
  });

  test("numara tablodan geldiyse gelen kalkmış kayıt yürürlükteki kanunun kaldırılmış hükümleridir: tek başına da öbür kanunun yanında da uyarılır, maddesi önerilmez", async () => {
    const HUKUMLER = belge("5846", "FİKİR VE SANAT ESERLERİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), HUMK = belge("1086", "HUKUK USULÜ MUHAKEMELERİ KANUNU", "", "MULGA");
    const kaynak = sahteBedesten([HUKUMLER, { ...belge("5846", "FİKİR VE SANAT ESERLERİ KANUNU"), tr_uri: null, tertip: "3" }, TCK, HUMK]);
    for (const [ifade, soz] of [["mülga Fikir ve Sanat Eserleri Kanunu m. 5 ile TCK", "mülga Fikir ve Sanat Eserleri Kanunu"], ["mülga FSEK m. 5 ile TCK", "mülga FSEK"], ["TCK ve eski FSEK m. 5", "eski FSEK"], ["mülga FSEK m. 5", "mülga FSEK"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([...new Set(r.nolar)].sort(), ifade).toEqual(ifade.includes("TCK") ? ["5237", "5846"] : ["5846"]);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([`eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («${soz}»), gelen kayıt yürürlükteki 5846 sayılı kanunun kaldırılmış hükümleri; daha eski bir kanun aranıyorsa numarasını yazın`]);
      expect(r.zarf.sorgu_yorumu.notlar.some((n) => n.includes("mevzuat_getir(")), ifade).toBe(false);
    }
    // Numarası yazılmışsa ya da tablodaki kanun zaten kalkmışsa aranan odur
    for (const [ifade, no] of [["mülga 5846 sayılı Kanun ile TCK", "5846"], ["mülga 5846 sayılı FSEK", "5846"], ["mülga HUMK ile TCK", "1086"], ["mülga HUMK", "1086"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.nolar[0], r.zarf.uyari], ifade).toEqual([no, []]);
    }
  });

  test("niteleyici gerçek adın başı da olabilirse ad önce yazıldığı gibi, bulunamazsa niteleyicisiz aranır", async () => {
    const REKABET = "Rekabetin Korunması Hakkında Kanun";
    const BITKI = "Yeni Bitki Çeşitlerine Ait Islahçı Haklarının Korunmasına İlişkin Kanun";
    const kaynak = sahteBedesten([
      belge("6101", "BİRİNCİ DENEME KANUNU", `yeni ${REKABET}, eski ${REKABET}, mülga Planlı Alanlar İmar Yönetmeliği`), belge("4054", "REKABETİN KORUNMASI HAKKINDA KANUN"),
      belge("5042", "YENİ BİTKİ ÇEŞİTLERİNE AİT ISLAHÇI HAKLARININ KORUNMASINA İLİŞKİN KANUN"), belge("23722", "PLANLI ALANLAR İMAR YÖNETMELİĞİ", "", "KKY"),
    ]);
    const yeni = await ara({ ifade: `yeni ${REKABET}` }, { bedesten: kaynak });
    expect(yeni.istekler).toEqual([{ ad: `yeni ${REKABET}` }, { ad: REKABET }]);
    expect([yeni.nolar, yeni.zarf.uyari]).toEqual([["4054"], []]);
    for (const [ifade, no] of [[`eski ${REKABET}`, "4054"], ["mülga Planlı Alanlar İmar Yönetmeliği", "23722"]] as const) {
      const eski = await ara({ ifade }, { bedesten: kaynak });
      expect([eski.nolar, eski.zarf.uyari], ifade).toEqual([[no], [BELIRSIZ]]);
      expect(eski.notlar(BELIRSIZ)[0]).toContain(`ifade kalkmış bir mevzuatı söylüyor («${ifade}»)`);
    }
    const gercek = await ara({ ifade: `${BITKI} m. 5` }, { bedesten: kaynak });
    expect(gercek.istekler).toEqual([{ ad: BITKI }]);
    expect([gercek.nolar, gercek.zarf.uyari]).toEqual([["5042"], []]);
    expect(gercek.zarf.sorgu_yorumu.notlar.some((n) => n.includes("tr://kanun/5042/m5"))).toBe(true);
    // Kaynaktaki kesme işareti yüzünden adıyla değil metniyle bulunan kanunun adı zaten `Eski` diye başlıyor
    const YUGOSLAVYA = "Eski Yugoslavya`da İşlenen Bazı Suçların Kovuşturulması Hakkında Kanun";
    const metniyle = await ara({ ifade: YUGOSLAVYA }, { bedesten: sahteBedesten([belge("4912", "ESKİ YUGOSLAVYA`DA İŞLENEN BAZI SUÇLARIN KOVUŞTURULMASI HAKKINDA KANUN", YUGOSLAVYA.replace("`da", ""))]) });
    expect(metniyle.istekler.at(-1)).toHaveProperty("phrase");
    expect([metniyle.nolar, metniyle.zarf.uyari]).toEqual([["4912"], []]);
    // Eski hükümlü bir kişidir, kalkmış mevzuat değil
    const HUKUMLU = "Eski Hükümlü Çalıştırma Yönetmeliği";
    const hukumlu = await ara({ ifade: HUKUMLU }, { bedesten: sahteBedesten([belge("9101", "BİRİNCİ DENEME YÖNETMELİĞİ", HUKUMLU, "KKY")]) });
    expect(hukumlu.istekler).toEqual([{ ad: HUKUMLU }, { phrase: HUKUMLU }]);
    expect([hukumlu.nolar, hukumlu.zarf.uyari]).toEqual([["9101"], []]);
  });

  test("`eski ve yeni` iki kanundur: ikisi de yazılan sırayla gelir, madde her birine kendi kanunuyla bağlanır", async () => {
    const kaynak = sahteBedesten([ANAN, TCK, belge("765", "TÜRK CEZA KANUNU", "", "MULGA"), belge("818", "BORÇLAR KANUNU", "", "MULGA"), TBK, KVK]);
    for (const [ifade, nolar, istekler] of [
      ["eski ve yeni Türk Ceza Kanunu", ["765", "5237"], [{ no: "765" }, { no: "5237" }]], ["yeni ve eski TCK", ["5237", "765"], [{ no: "5237" }, { no: "765" }]], ["mülga ve yürürlükteki Borçlar Kanunu", ["818", "6098"], [{ no: "818" }, { no: "6098" }]],
      ["eski ve yeni Kurumlar Vergisi Kanunu", ["5520"], [{ ad: "Kurumlar Vergisi Kanunu" }]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.nolar, r.istekler], ifade).toEqual([nolar, istekler]);
      expect([r.zarf.uyari, r.notlar(BELIRSIZ)], ifade).toEqual([[BELIRSIZ], [expect.any(String)]]);
    }
    const maddeli = await ara({ ifade: "eski ve yeni TCK m. 125" }, { bedesten: kaynak });
    expect(maddeli.notlar("arama_yolu: «")).toEqual(["arama_yolu: «m. 125» madde atfı sayıldı, numara ve ad aramasına girmedi", "arama_yolu: «m. 125» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/5237/m125)"]);
    // İkisi de kalkmış diyorsa tek kanundur
    expect((await ara({ ifade: "eski ve mülga Türk Ceza Kanunu" }, { bedesten: kaynak })).nolar).toEqual(["765"]);
  });

  test("yürürlüktekini söyleyen niteleyici uyarmaz; iki kanundan biri kalkmış olabilir", async () => {
    const kaynak = sahteBedesten([ANAN, TBK, TCK, KVK, belge("818", "BORÇLAR KANUNU", "", "MULGA")]);
    const yeni = await ara({ ifade: "yeni Türk Ceza Kanunu m. 125" }, { bedesten: kaynak });
    expect(yeni.nolar[0]).toBe("5237");
    expect(yeni.zarf.uyari).toEqual([]);
    const iki = await ara({ ifade: "eski Borçlar Kanunu ile Türk Borçlar Kanunu" }, { bedesten: kaynak });
    expect(iki.nolar).toEqual(["818", "6098"]);
    expect(iki.zarf.uyari).toEqual([BELIRSIZ]);
    const adsiz = await ara({ ifade: "mülga Kurumlar Vergisi Kanunu ile 5237 sayılı TCK" }, { bedesten: kaynak });
    expect(adsiz.nolar).toEqual(["5520", "5237"]);
    expect(adsiz.zarf.uyari).toEqual([BELIRSIZ]);
  });
});

describe("tür yazılıysa yazılan numaranın o türden belgesi ve yazılan adın kendisi öbür belgelerden önce gelir", () => {
  const sira = (z: Awaited<ReturnType<typeof ara>>) => z.zarf.sonuclar.map((k) => `${(k as MevzuatKunye).tur} ${(k as MevzuatKunye).mevzuat_no}`);

  test("aynı numaralı yabancı türler, adı taşıyan kanunun ardında kalır; hiçbiri düşmez (canlıda 4735)", async () => {
    const dunya = [
      belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU"), belge("4735", "KONYA İLİ BEYŞEHİR İLÇESİNDEKİ BAZI ALANLARIN SINIRLARININ BELİRLENMESİ HAKKINDA KARAR (KARAR SAYISI: 4735)", "", "CB_KARAR"),
      belge("4735", "HARİTA VE PLANLARA İLİŞKİN ESASLAR HAKKINDA YÖNETMELİK", "", "KKY"), belge("4734", "KAMU İHALE KANUNU"),
    ];
    const r = await ara({ ifade: "4735 sayılı Kamu İhale Kanunu" }, { bedesten: sahteBedesten(dunya) });
    expect(sira(r)).toEqual(["KANUN 4735", "KANUN 4734", "CB_KARAR 4735", "KKY 4735"]);
    expect(r.zarf.toplam).toBe(4);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU"]);
    const tursuz = await ara({ ifade: "4735 sayılı Kamu İhale" }, { bedesten: sahteBedesten(dunya) }); // tür yazılmamış: sıra değişmez
    expect(sira(tursuz)).toEqual(["KANUN 4735", "CB_KARAR 4735", "KKY 4735", "KANUN 4734"]);
  });

  test("numaranın belgesi yalnız başka türdense yazılan adın kendisi başa gelir", async () => {
    const r = await ara({ ifade: "3999 sayılı Kamu İhale Kanunu" }, { bedesten: sahteBedesten([belge("3999", "BİR KARAR (KARAR SAYISI: 3999)", "", "CB_KARAR"), belge("4734", "KAMU İHALE KANUNU")]) });
    expect(sira(r)).toEqual(["KANUN 4734", "CB_KARAR 3999"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("yazılan sözleri adında taşıyan aynı numaralı KHK, o sözlerin hiçbirini taşımayan kanunun ardına düşmez", async () => {
    const dunya = [belge("351", "YÜKSEK ÖĞRENİM KREDİ KANUNU"), belge("351", "ÇEŞİTLİ KANUN VE KANUN HÜKMÜNDE KARARNAMELERDE DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK")];
    const r = await ara({ ifade: "351 sayılı Çeşitli Kanun" }, { bedesten: sahteBedesten(dunya) });
    expect(sira(r)).toEqual(["KHK 351", "KANUN 351"]);
    // Ayırt eden söz yoksa tür sayısı ayırt eder: ifade iki kanundan söz ediyor, `TAKVİM KANUNU` birinden
    const sozsuz = [belge("698", "TAKVİM KANUNU"), belge("698", "477 SAYILI KANUN İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK")];
    expect(sira(await ara({ ifade: "698 sayılı 477 Sayılı Kanun ile Bazı Kanunlarda Değişiklik Yapılması" }, { bedesten: sahteBedesten(sozsuz) }))).toEqual(["KHK 698", "KANUN 698"]);
  });

  test("sondaki ayraç atılınca adı ifadeyle aynı olan belge başa gelir, öbürlerinin sırası değişmez (canlıda 9903)", async () => {
    const dunya = [
      belge("42456", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARARLARIN UYGULANMASINA İLİŞKİN TEBLİĞ (TEBLİĞ NO: 2025/1)", "", "TEBLIGLER"),
      belge("9000", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARARLARI DEĞİŞTİREN KARAR (KARAR SAYISI: 9000)", "", "CB_KARAR"),
      belge("9903", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARAR (KARAR SAYISI: 9903)", "", "CB_KARAR"),
      belge("9001", "YATIRIMLARDA DEVLET YARDIMLARI HAKKINDA KARARLARI DEĞİŞTİREN KARAR (KARAR SAYISI: 9001)", "", "CB_KARAR"),
    ];
    const kaynak = sahteBedesten(dunya);
    const r = await ara({ ifade: "Yatırımlarda Devlet Yardımları Hakkında Karar" }, { bedesten: kaynak });
    expect(sira(r)).toEqual(["CB_KARAR 9903", "TEBLIGLER 42456", "CB_KARAR 9000", "CB_KARAR 9001"]);
    expect(r.zarf.toplam).toBe(4);
    expect(r.zarf.uyari).toEqual([]);
    const degisiklik = await ara({ ifade: "Yatırımlarda Devlet Yardımları Hakkında Kararları Değiştiren Karar" }, { bedesten: kaynak });
    expect(sira(degisiklik)).toEqual(["CB_KARAR 9000", "CB_KARAR 9001"]);
    // Yazılan kendi numarası adı aynı olan belgelerin önündedir
    const nolu = await ara({ ifade: "Yatırımlarda Devlet Yardımları Hakkında Kararları Değiştiren Karar (Karar Sayısı: 9001)" }, { bedesten: kaynak });
    expect(sira(nolu)[0]).toBe("CB_KARAR 9001");
  });
});

// --- iki kanunun kısaltması ----------------------------------------------------------------------------------------------------

describe("iki kanunun kısaltması: sonuç gelse de hangisi olduğu belirsizdir", () => {
  test("numarası yazılmış kısaltma o kanunun baş harfleriyse çelişki yoktur: `6802 GVK` Gider Vergileri Kanunu'dur", async () => {
    const kaynak = sahteBedesten([belge("6802", "GİDER VERGİLERİ KANUNU"), belge("193", "GELİR VERGİSİ KANUNU"), belge("6098", "TÜRK BORÇLAR KANUNU"), belge("5237", "TÜRK CEZA KANUNU")]);
    for (const ifade of ["6802 GVK", "6802 sayılı GVK m. 5"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).mevzuat_no), ifade).toEqual(["6802"]);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    const celiski = await ara({ ifade: "6098 sayılı TCK" }, { bedesten: kaynak });
    expect(celiski.zarf.uyari).toEqual([BELIRSIZ]);
  });

  const SPK = "kanunun da kurumun da kısaltması: SPK (6362 Sermaye Piyasası Kanunu, 2820 Siyasi Partiler Kanunu, Sermaye Piyasası Kurulu); kanunsa numarasını yazın";
  const kaynak = sahteBedesten([belge("6362", "SERMAYE PİYASASI KANUNU"), belge("2820", "SİYASİ PARTİLER KANUNU"), belge("5411", "BANKACILIK KANUNU", "spk 128 lisansı"), belge("40001", "KURUMSAL YÖNETİM TEBLİĞİ", "spk kurumsal yönetim tebliği", "TEBLIGLER")]);

  test("anan belge gelirse uyarır, ikisini de söyler; numara yazılmışsa ya da aranan tebliğse uyarmaz", async () => {
    for (const ifade of ["SPK", "SPK 128", "SPK lisansı"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.zarf.durum, ifade).toBe("sonuc_var");
      expect(r.notlar(BELIRSIZ), ifade).toEqual([`eslesme_belirsiz: ${SPK}`]);
    }
    for (const ifade of ["6362 SPK", "SPK Kurumsal Yönetim Tebliği"]) expect((await ara({ ifade }, { bedesten: kaynak })).zarf.uyari, ifade).toEqual([]);
  });

  test("hiçbir belge gelmezse yazım notu yeter", async () => {
    const r = await ara({ ifade: "SPK" }, { bedesten: sahteBedesten([]) });
    expect(r.zarf.durum).toBe("sonuc_yok");
    expect(r.zarf.sorgu_yorumu.notlar).toContain(`yazim: ${SPK}`);
    expect(r.notlar(BELIRSIZ)).toEqual([]);
  });
});

// --- kurum kısaltması (tur 28) -------------------------------------------------------------------------------------------------

describe("kurumun kısaltması açık adıyla da aranır", () => {
  // Canlıda (28 Aralık 2026): «MASAK Genel Tebliği Sıra No 19» boş, «Mali Suçları Araştırma Kurulu Genel Tebliği» sekiz tebliğ; 19 sıra numaralısının `mevzuat_no`su 38566.
  const teblig = (no: string, ad: string, metin = "") => belge(no, ad, metin, "TEBLIGLER");
  const MASAK = "MALİ SUÇLARI ARAŞTIRMA KURULU GENEL TEBLİĞİ";
  const M5 = teblig("12000", `${MASAK} (SIRA NO: 5)`);
  const M19 = teblig("38566", `${MASAK} (SIRA NO: 19)`);
  const KAYNAK: Belge[] = [M5, M19, belge("1211", "TÜRKİYE CUMHURİYET MERKEZ BANKASI KANUNU"), belge("5510", "SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU", "sosyal güvenlik kurumu prim borcu"), belge("30001", "BANKALARIN BİLGİ SİSTEMLERİ YÖNETMELİĞİ", "bddk bilgi sistemleri yönetmeliği", "KKY")];
  const kaynak = sahteBedesten(KAYNAK);
  const ACIK = { ad: "Mali Suçları Araştırma Kurulu Genel Tebliği" };
  const acikNotu = (r: Awaited<ReturnType<typeof ara>>): string[] => r.notlar("arama_yolu: «").filter((n) => n.includes("açık ad"));

  test("«MASAK Genel Tebliği Sıra No 19»: yazıldığı gibi aranan ad boş dönünce açık adıyla aranır; istenen numara başta, uyarı yok", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 19" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "MASAK Genel Tebliği Sıra No 19" }, ACIK]);
    expect(r.nolar).toEqual(["38566", "12000"]);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed" });
    expect(acikNotu(r)).toEqual(["arama_yolu: «MASAK» = Mali Suçları Araştırma Kurulu; kısaltmayla ad araması boş döndü, açık adıyla arandı"]);
    expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("tanınmayan kısaltma");
  });

  test.each([
    ["MASAK Genel Tebliği", ["12000", "38566"]],
    ["masak genel tebliği", ["12000", "38566"]],
    ["MASAK'ın Genel Tebliği", ["12000", "38566"]],
    ["MASAK Kurulu Genel Tebliği", ["12000", "38566"]],
    ["Mali Suçları Araştırma Kurulu (MASAK) Genel Tebliği", ["12000", "38566"]],
    ["Mali Suçları Araştırma Kurulu (MASAK) Genel Tebliği (Sıra No: 19)", ["38566", "12000"]],
  ])("%s: ikinci istek açık adla", async (ifade, nolar) => {
    const r = await ara({ ifade }, { bedesten: kaynak });
    expect(r.istekler).toHaveLength(2);
    expect(r.istekler[1]).toEqual({ ad: expect.stringMatching(/^Mali Suçları Araştırma Kurulu Genel Tebliği$/iu) });
    expect(r.nolar).toEqual(nolar);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("numara adın önündeyse önce numarasıyla aranır, açık ad en son", async () => {
    const r = await ara({ ifade: "19 sıra no'lu MASAK Genel Tebliği" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ phrase: "19 no MASAK Genel Tebliği" }, { ad: "MASAK Genel Tebliği" }, ACIK]);
    expect(r.nolar).toEqual(["38566", "12000"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("ajanın sayfası: istenen numara 20 kayıtlık sayfadan başa alınır, yanıt boyut kadardır", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 19", boyut: 1 }, { bedesten: kaynak });
    expect([r.nolar, r.zarf.toplam]).toEqual([["38566"], 2]);
  });

  test("kanunun adı da kurumun kısaltmasıyla yazılabilir: TCMB Kanunu", async () => {
    const r = await ara({ ifade: "TCMB Kanunu" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "TCMB Kanunu" }, { ad: "Türkiye Cumhuriyet Merkez Bankası Kanunu" }]);
    expect(r.nolar).toEqual(["1211"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("kısaltma başlıkta aynen geçiyorsa tek istek, açık ad aranmaz", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği" }, { bedesten: sahteBedesten([...KAYNAK, teblig("50000", "MASAK GENEL TEBLİĞİ (SIRA NO: 30)")]) });
    expect(r.istekler).toEqual([{ ad: "MASAK Genel Tebliği" }]);
    expect(r.nolar).toEqual(["50000"]);
    expect(acikNotu(r)).toEqual([]);
  });

  test("açık adda o numara yoksa kısaltmayla numaralı arama yine yapılır: başlığında kısaltma geçen tebliğ kaybolmaz", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği (Seri No: 30)" }, { bedesten: sahteBedesten([...KAYNAK, teblig("50000", "MASAK GENEL TEBLİĞİ (SIRA NO: 30)")]) });
    expect(r.istekler).toEqual([{ ad: "MASAK Genel Tebliği Seri No 30" }, ACIK, { phrase: "30 no MASAK Genel Tebliği" }]);
    expect(r.nolar).toEqual(["50000"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  test("o numaralı tebliğ hiç yoksa kurumun öbür tebliğleri uyarıyla gelir", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 99" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "MASAK Genel Tebliği Sıra No 99" }, ACIK, { phrase: "99 no MASAK Genel Tebliği" }]);
    expect(r.nolar).toEqual(["12000", "38566"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: 99 numaralı, bu adda tebliğ bulunamadı; ad numarasız arandı; gelenler istenen numara değildir"]);
  });

  // Açık adın tam eşleşmediği tebliğ (`… KURULU BAŞKANLIĞI …`) numaralı aramayla gelir; o sonuç açık adla okunanla da karşılaştırılır.
  const M13 = teblig("13000", "MALİ SUÇLARI ARAŞTIRMA KURULU BAŞKANLIĞI GENEL TEBLİĞİ (SIRA NO: 13)", "13 no masak genel tebliği");
  const YIRMIBES = Array.from({ length: 25 }, (_, i) => teblig(`${14000 + i + 1}`, `${MASAK} (SIRA NO: ${i + 1})`, `${i + 1} no masak genel tebliği`));

  test.each<[string, Belge[], string]>([
    ["MASAK Genel Tebliği Sıra No 13", [...KAYNAK, M13], "13000"],
    ["13 sıra no'lu MASAK Genel Tebliği", [...KAYNAK, M13], "13000"],
    ["MASAK Genel Tebliği Sıra No 24", YIRMIBES, "14024"],
  ])("%s: numaralı aramanın bulduğu tebliğ yanıttır, «bulunamadı» denmez", async (ifade, belgeler, no) => {
    const r = await ara({ ifade }, { bedesten: sahteBedesten(belgeler) });
    expect(r.nolar[0]).toBe(no);
    expect(r.zarf).toMatchObject({ durum: "sonuc_var", uyari: [] });
    expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("bulunamadı");
    expect(r.istekler.length).toBeLessThanOrEqual(3);
  });

  test.each([
    ["MASAK Genel Tebliği Sıra No 3", 5],
    ["3 sıra no'lu MASAK Genel Tebliği", 5],
    ["MASAK Genel Tebliği Sıra No 13", 1],
  ])("%s: sonraki sayfa, ilk sayfada verilen tebliğ için «bulunamadı» demez", async (ifade, boyut) => {
    const r = await ara({ ifade, boyut, sayfa: 2 }, { bedesten: sahteBedesten([...YIRMIBES.slice(0, 8).filter((b) => !ifade.endsWith("13")), ...(ifade.endsWith("13") ? [...KAYNAK, M13] : [])]) });
    expect(r.zarf.uyari).not.toContain(BELIRSIZ);
    expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("bulunamadı");
  });

  test("açık ad da boşsa eski yol kısalmaz: belge metni yine yazıldığı gibi aranır", async () => {
    const r = await ara({ ifade: "BDDK bilgi sistemleri yönetmeliği" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "BDDK bilgi sistemleri yönetmeliği" }, { ad: "Bankacılık Düzenleme ve Denetleme Kurumu bilgi sistemleri yönetmeliği" }, { phrase: "BDDK bilgi sistemleri yönetmeliği" }]);
    expect(r.nolar).toEqual(["30001"]);
    expect(acikNotu(r)).toEqual(["arama_yolu: «BDDK» = Bankacılık Düzenleme ve Denetleme Kurumu; açık adıyla ad araması da boş döndü"]);
  });

  test("konu aramasında açık ad adlarda değil, belge metni boş dönünce metinde aranır", async () => {
    const r = await ara({ ifade: "SGK prim borcu" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ ad: "SGK prim borcu" }, { phrase: "SGK prim borcu" }, { phrase: "Sosyal Güvenlik Kurumu prim borcu" }]);
    expect(r.nolar).toEqual(["5510"]);
    expect(acikNotu(r)).toEqual(["arama_yolu: «SGK» = Sosyal Güvenlik Kurumu; kısaltmayla belge metni araması boş döndü, açık adıyla arandı"]);
    const dolu = await ara({ ifade: "SGK prim borcu" }, { bedesten: sahteBedesten([belge("1", "ÖRNEK KANUN", "sgk prim borcu")]) });
    expect(dolu.istekler).toEqual([{ ad: "SGK prim borcu" }, { phrase: "SGK prim borcu" }]);
  });

  // Kısaltmayla yapılan üç istek eskisinin aynısıdır; açık adınki onların arasına girer, birini düşürmez.
  test.each<[string, Record<string, string>[]]>([
    ["MASAK Genel Tebliği Sıra No 19", [{ ad: "MASAK Genel Tebliği Sıra No 19" }, ACIK, { phrase: "19 no MASAK Genel Tebliği" }, { ad: "MASAK Genel Tebliği" }]],
    ["19 sıra no'lu MASAK Genel Tebliği", [{ phrase: "19 no MASAK Genel Tebliği" }, { ad: "MASAK Genel Tebliği" }, ACIK, { phrase: "MASAK Genel Tebliği" }]],
    ["BDDK bilgi sistemleri yönetmeliği", [{ ad: "BDDK bilgi sistemleri yönetmeliği" }, { ad: "Bankacılık Düzenleme ve Denetleme Kurumu bilgi sistemleri yönetmeliği" }, { phrase: "BDDK bilgi sistemleri yönetmeliği" }, { phrase: "Bankacılık Düzenleme ve Denetleme Kurumu bilgi sistemleri yönetmeliği" }]],
    ["SGK prim borcu", [{ ad: "SGK prim borcu" }, { phrase: "SGK prim borcu" }, { phrase: "Sosyal Güvenlik Kurumu prim borcu" }]],
  ])("hiçbir yolda bulunmazsa en çok dört istek: %s", async (ifade, istekler) => {
    expect((await ara({ ifade }, { bedesten: sahteBedesten([]) })).istekler).toEqual(istekler);
  });

  test("hiçbir yolda bulunmazsa yanıt ifadenin dar olabileceğini söyler, kısaltmaya «tanınmayan» demez", async () => {
    for (const ifade of ["MASAK Genel Tebliği Sıra No 19", "19 sıra no'lu MASAK Genel Tebliği", "BDDK bilgi sistemleri yönetmeliği", "SGK prim borcu", "TCMB hükümet usul tebliği"]) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([]) });
      expect(r.istekler.length, ifade).toBeLessThanOrEqual(4);
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
      expect(r.zarf.uyari, ifade).toContain("sorgu_dar_olabilir");
      expect(r.zarf.sorgu_yorumu.notlar.join("\n"), ifade).not.toContain("tanınmayan kısaltma");
      expect(acikNotu(r).length, ifade).toBeGreaterThan(0);
    }
  });

  test("açık adla aramaya yanıt gelmezse yokluk söylenmez", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği" }, { bedesten: (istek, sira) => (sira === 1 ? kaynak(istek) : { tamam: false, sebep: "zaman_asimi" }) });
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
    expect(acikNotu(r)).toEqual(["arama_yolu: «MASAK» = Mali Suçları Araştırma Kurulu; kısaltmayla ad araması boş döndü, açık adıyla aramaya yanıt gelmedi"]);
  });

  test("kanun kısaltması kurum sayılmaz; kanunla ortak olan yalnız ardında kurum sözü varsa açılır", async () => {
    const bos = sahteBedesten([]);
    for (const ifade of ["TBK", "HMK 107", "VUK genel tebliği", "KVKK", "KVKK yönetmeliği", "KVKK açık rıza", "SPK", "SPK lisansı", "KİK 22/D", "İş Kanunu", "taşınmazın değeri yok"]) {
      const r = await ara({ ifade }, { bedesten: bos });
      expect(acikNotu(r), ifade).toEqual([]);
      expect(JSON.stringify(r.istekler), ifade).not.toMatch(/Kurulu|Kurumu/u);
    }
    for (const [ifade, ad] of [["KVKK Kurulu tebliği", "Kişisel Verileri Koruma Kurulu tebliği"], ["SPK Tebliği", "Sermaye Piyasası Kurulu Tebliği"], ["KİK Tebliği", "Kamu İhale Kurumu Tebliği"]] as const) {
      expect((await ara({ ifade }, { bedesten: bos })).istekler, ifade).toContainEqual({ ad });
    }
  });

  test("işleçli ifade ve yalnız numara olduğu gibi aranır", async () => {
    expect((await ara({ ifade: '"MASAK" +tebliğ' }, { bedesten: sahteBedesten([]) })).istekler).toHaveLength(1);
    expect((await ara({ mevzuat_no: "38566" }, { bedesten: kaynak })).istekler).toEqual([{ no: "38566" }]);
  });

  test("uzun ifade açılınca sınırı aşıyorsa açılmaz, hata vermez", async () => {
    const r = await ara({ ifade: `MASAK ${"uzun ".repeat(47)}tebliği` }, { bedesten: sahteBedesten([]) });
    expect(r.zarf.durum).toBe("sonuc_yok");
    expect(acikNotu(r)).toEqual([]);
  });

  // --- tur 28, 2c ----------------------------------------------------------------------------------------------------------------

  type Kaynak = ReturnType<typeof sahteBedesten>;
  const DUSTU: Yanit = { tamam: false, sebep: "zaman_asimi" };
  /** `n`inci istekten başlayarak kaynak yanıt vermez. */
  const sonraDuser = (k: Kaynak, n: number) => (istek: Parameters<Kaynak>[0], sira: number) => (sira < n ? k(istek) : DUSTU);
  const notlar = (r: Awaited<ReturnType<typeof ara>>): string => r.zarf.sorgu_yorumu.notlar.join("\n");

  test.each<[string, number]>([
    ["MASAK Genel Tebliği Sıra No 19", 2],
    ["Mali Suçları Araştırma Kurulu Genel Tebliği Sıra No 19", 1],
    ["19 sıra no'lu MASAK Genel Tebliği", 2],
    ["19 sıra no'lu MASAK Genel Tebliği", 3],
    ["19 sıra no'lu MASAK Genel Tebliği", 1],
  ])("%s, %i. istekten sonra yanıt yok: «bulunamadı» denmez, «aranamadı» ve yinele denir", async (ifade, n) => {
    const r = await ara({ ifade }, { bedesten: sonraDuser(kaynak, n) });
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi" });
    expect(notlar(r)).not.toContain("bulunamadı");
    expect(notlar(r)).toContain("19 numaralı tebliğ aranamadı: kaynak yanıt vermedi. «Yok» demek değildir; biraz sonra yineleyin");
    expect(r.istekler.length).toBeLessThanOrEqual(4);
  });

  test("bir adım düşmüş, öbüründen başka tebliğler gelmiş: «bulunamadı» değil, arama tamamlanamadı", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 99" }, { bedesten: sonraDuser(kaynak, 3) });
    expect(r.nolar).toEqual(["12000", "38566"]);
    expect(notlar(r)).not.toContain("bulunamadı");
    expect(r.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: gelenler istenen numara değildir; 99 numaralı tebliğin araması tamamlanamadı (kaynak yanıt vermedi). Biraz sonra yineleyin"]);
  });

  test("açık ad isteği düşse de pay varsa kısaltmayla numaralı arama yapılır", async () => {
    const k = sahteBedesten([...KAYNAK, M13]);
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 13" }, { bedesten: (istek, sira) => (sira === 2 ? DUSTU : k(istek)) });
    expect(r.istekler).toEqual([{ ad: "MASAK Genel Tebliği Sıra No 13" }, ACIK, { phrase: "13 no MASAK Genel Tebliği" }]);
    expect(r.nolar[0]).toBe("13000");
    expect(notlar(r)).not.toContain("bulunamadı");
  });

  test("numarası kaynakta yok, ad araması düşmüş: «ad ile arandı» denmez", async () => {
    const r = await ara({ ifade: "999 sayılı Falanca Kanunu" }, { bedesten: sonraDuser(kaynak, 2) });
    expect(r.zarf.durum).toBe("kaynak_erisilemedi");
    expect(notlar(r)).not.toContain("ad ile arandı");
    expect(notlar(r)).toContain("999 numaralı mevzuat kaynakta bulunamadı; ad araması yanıt vermedi, biraz sonra yineleyin");
  });

  test.each(["Adli Sicil Kanunu", "Adli Sicil Yönetmeliği"])("%s: şapkasız yinelenen metin araması düşmüşse yokluk söylenmez", async (ifade) => {
    const r = await ara({ ifade }, { bedesten: sonraDuser(sahteBedesten([]), 3) });
    expect(r.istekler).toHaveLength(3);
    expect(notlar(r)).not.toContain("kaynakta bu adla kanun bulunamadı");
    expect(notlar(r)).toContain("arama tamamlanamadı (kaynak yanıt vermedi); «yok» demek değildir, biraz sonra yineleyin");
  });

  test.each(["MASAK Genel Tebliği Sıra No 19", "19 sıra no'lu MASAK Genel Tebliği"])("%s, icerik: true: açık adla da aranır, var olan tebliğ bulunur", async (ifade) => {
    const r = await ara({ ifade, icerik: true }, { bedesten: kaynak });
    expect(r.istekler).toContainEqual(ACIK);
    expect(r.istekler.length).toBeLessThanOrEqual(4);
    expect(r.nolar[0]).toBe("38566");
    expect(notlar(r)).not.toContain("bulunamadı;");
    expect(notlar(r)).not.toContain("tebliğ bulunamadı");
  });

  test("icerik: true, o numara hiç yok: en çok dört istek, yazıldığı gibi metin araması düşmez", async () => {
    const r = await ara({ ifade: "MASAK Genel Tebliği Sıra No 99", icerik: true }, { bedesten: kaynak });
    expect(r.istekler).toHaveLength(4);
    expect(r.istekler[3]).toEqual({ phrase: "MASAK Genel Tebliği Sıra No 99" });
    expect(notlar(r)).toContain("99 numaralı, bu adda tebliğ bulunamadı");
  });

  const BASKA19 = teblig("70019", "SOSYAL GÜVENLİK KURUMU TEBLİĞİ (SIRA NO: 19)", "masak tebliği");
  const MASAK_YON = belge("80000", "MALİ SUÇLARI ARAŞTIRMA KURULU ÇALIŞMA YÖNETMELİĞİ", "", "KKY");

  test.each(["19 sıra nolu MASAK tebliği", "MASAK Tebliği Sıra No 19"])("«Genel» yazılmamış: %s, istek artmadan bulunur", async (ifade) => {
    const r = await ara({ ifade }, { bedesten: sahteBedesten([BASKA19, MASAK_YON, ...KAYNAK]) });
    expect(r.nolar[0]).toBe("38566");
    expect(r.nolar).not.toContain("80000");
    expect(r.zarf.uyari).toEqual([]);
    expect(r.istekler.length).toBeLessThanOrEqual(3);
    expect(notlar(r)).not.toContain("bulunamadı");
  });

  test("«Genel» yazılmamış, adında Genel olmayan tebliğ de bulunur; o numara yoksa kurumun yönetmeliği tebliğ diye gelmez", async () => {
    const duz = teblig("90003", "MALİ SUÇLARI ARAŞTIRMA KURULU TEBLİĞİ (SIRA NO: 3)");
    const var_ = await ara({ ifade: "MASAK Tebliği Sıra No 3" }, { bedesten: sahteBedesten([...KAYNAK, duz]) });
    expect(var_.nolar[0]).toBe("90003");
    const yok = await ara({ ifade: "MASAK Tebliği Sıra No 99" }, { bedesten: sahteBedesten([...KAYNAK, MASAK_YON]) });
    expect(yok.nolar).not.toContain("80000");
  });

  // Kurumun yalnız adı aranıp süzülürse tebliğ ilk 20 belgenin dışında kalabiliyordu.
  test.each(["MASAK Tebliği Sıra No 3", "3 sıra nolu MASAK tebliği"])("«Genel» yazılmamış, kurumun adını 24 yönetmelik daha taşıyor: %s bulunur", async (ifade) => {
    const yonetmelikler = Array.from({ length: 24 }, (_, i) => belge(String(81_000 + i), `MALİ SUÇLARI ARAŞTIRMA KURULU ${i + 1}. YÖNETMELİĞİ`, "", "KKY"));
    const r = await ara({ ifade }, { bedesten: sahteBedesten([...yonetmelikler, teblig("90003", "MALİ SUÇLARI ARAŞTIRMA KURULU TEBLİĞİ (SIRA NO: 3)")]) });
    expect(r.nolar[0]).toBe("90003");
    expect(r.istekler.length).toBeLessThanOrEqual(4);
    expect(notlar(r)).not.toContain("tebliğ bulunamadı");
  });

  // `icerik` için ayrılan istek düz adı düşürüyor, var olan tebliğe «bulunamadı» deniyordu.
  describe.each([
    ["yanında 5 numaralı Genel Tebliğ var", [M5]],
    ["yanında 24 yönetmelik var", Array.from({ length: 24 }, (_, i) => belge(String(81_000 + i), `MALİ SUÇLARI ARAŞTIRMA KURULU ${i + 1}. YÖNETMELİĞİ`, "", "KKY"))],
  ])("«Genel» yazılmamış, icerik: true, %s", (_ad, yaninda) => {
    test.each(["MASAK Tebliği Sıra No 3", "3 sıra nolu MASAK tebliği"])("%s bulunur", async (ifade) => {
      const r = await ara({ ifade, icerik: true }, { bedesten: sahteBedesten([...yaninda, teblig("90003", "MALİ SUÇLARI ARAŞTIRMA KURULU TEBLİĞİ (SIRA NO: 3)")]) });
      expect(r.nolar[0]).toBe("90003");
      expect(r.istekler.length).toBeLessThanOrEqual(4);
      expect(notlar(r)).not.toContain("tebliğ bulunamadı");
    });
    test.each(["MASAK Tebliği Sıra No 99", "99 sıra nolu MASAK tebliği"])("%s yoksa iki adla ve metinde arandıktan sonra «bulunamadı» denir", async (ifade) => {
      const r = await ara({ ifade, icerik: true }, { bedesten: sahteBedesten(yaninda) });
      expect(r.istekler).toHaveLength(4);
      expect(r.istekler).toContainEqual({ ad: expect.stringMatching(/^Mali Suçları Araştırma Kurulu [Tt]ebliği$/u) });
      expect(r.istekler.filter((i) => "phrase" in i)).toHaveLength(1);
      expect(notlar(r)).toContain("99 numaralı, bu adda tebliğ bulunamadı");
    });
  });

  test("icerik: true verilmişken metin araması yanıtsız kaldıysa not onu yeniden önermez, tamamlanamadığını söyler", async () => {
    const k = sahteBedesten([M5]);
    const r = await ara({ ifade: "MASAK Tebliği Sıra No 3", icerik: true }, { bedesten: (istek, sira) => (sira === 4 ? DUSTU : k(istek)) });
    expect(r.istekler).toHaveLength(4);
    expect(notlar(r)).not.toContain("belge metinlerinde aramak için icerik: true");
    expect(notlar(r)).toContain("belge metinlerinde arama tamamlanamadı");
  });

  test("metinde yalnız numarayla birlikte arandıysa not «belge metinlerinde yok» demez", async () => {
    const anan = teblig("70020", "SOSYAL GÜVENLİK KURUMU TEBLİĞİ (SIRA NO: 20)", "masak tebliği");
    const r = await ara({ ifade: "3 sıra nolu MASAK tebliği" }, { bedesten: sahteBedesten([anan]) });
    expect(notlar(r)).not.toContain("belge metinlerinde yok");
    expect(notlar(r)).toContain("belge metinlerinde adıyla numarası birlikte bulunmadı");
  });

  test("«Genel» yazılmamış: aynı numaralı başka adlı tebliğ istenen diye sunulmaz; not gönderilen adı yazar", async () => {
    const sektor = teblig("90019", "MALİ SUÇLARI ARAŞTIRMA KURULU SEKTÖR TEBLİĞİ (SIRA NO: 19)");
    expect((await ara({ ifade: "MASAK Tebliği Sıra No 19" }, { bedesten: sahteBedesten([sektor]) })).zarf.agent_action_hint).not.toBe("auto_proceed");
    const r = await ara({ ifade: "MASAK Tebliği Sıra No 19" }, { bedesten: sahteBedesten([sektor, ...KAYNAK]) });
    expect(r.nolar[0]).toBe("38566");
    expect(notlar(r)).toContain("mevzuat adlarında arandı («Mali Suçları Araştırma Kurulu Genel Tebliği»");
  });
});

// --- açma adresi (tur 28) ------------------------------------------------------------------------------------------------------

describe("kanun dışı sonucun açma adresi notta yazar", () => {
  const TURLER = [["YONETMELIK", "yonetmelik"], ["CB_YONETMELIK", "yonetmelik"], ["KKY", "yonetmelik"], ["UY", "yonetmelik"], ["TEBLIGLER", "teblig"], ["CB_KARARNAME", "cbk"], ["KHK", "khk"]] as const;

  test.each(TURLER)("%s: mevzuat_getir'in kabul ettiği adres; künye değişmez", async (kod, tur) => {
    const r = await ara({ mevzuat_no: "38566" }, { bedesten: sahteBedesten([belge("38566", "ÖRNEK BELGE", "", kod)]) });
    const adres = `tr://${tur}/38566`;
    expect(r.notlar("adres:")).toEqual([`adres: mevzuat_getir(tr_uri) ile açılır, mevzuat_no yalnız kanunu açar: ${adres}`]);
    expect(hedefCoz({ tr_uri: adres } as never)).toMatchObject({ tur, no: "38566" });
    expect(r.zarf.sonuclar[0]).toMatchObject({ tr_uri: null }); // sözleşme: contract/tr-uri.md, kunyeler.json
    expect(r.zarf.uyari).toEqual([]);
  });

  test("birden çok sonuç tek notta, sonuç sırasıyla ve yinelenmeden; kanun ve mülga belge zaten adresini taşır", async () => {
    const belgeler = [belge("38566", "ÖRNEK KONU TEBLİĞİ", "", "TEBLIGLER"), belge("4857", "ÖRNEK KONU KANUNU"), belge("24038", "ÖRNEK KONU YÖNETMELİĞİ", "", "KKY"), belge("24038", "ÖRNEK KONU YÖNETMELİĞİ", "", "UY"), { ...belge("551", "ÖRNEK KONU KARARNAMESİ", "", "MULGA_KHK"), tr_uri: "tr://mulga/551" }];
    const r = await ara({ ifade: "örnek konu yönetmeliği", boyut: 10 }, { bedesten: () => ({ tamam: true, veri: { ogeler: kunyeler(belgeler), toplam: 5, uyarilar: [] } }) });
    expect(r.nolar).toEqual(["24038", "24038", "38566", "4857", "551"]);
    expect(r.notlar("adres:")).toEqual(["adres: mevzuat_getir(tr_uri) ile açılır, mevzuat_no yalnız kanunu açar: tr://yonetmelik/24038, tr://teblig/38566"]);
    expect((await ara({ ifade: "İş Kanunu" }, { bedesten })).notlar("adres:")).toEqual([]);
  });

  test.each(["TUZUK", "CB_KARAR", "CB_GENELGE"])("%s: adresi yoktur; not açılamadığını ve resmî bağlantısını söyler, adres uydurmaz", async (kod) => {
    const r = await ara({ mevzuat_no: "6833" }, { bedesten: sahteBedesten([belge("6833", "ÖRNEK BELGE", "", kod)]) });
    expect(r.notlar("adres:")).toEqual(["adres: mevzuat_getir ile açılamaz (tr:// adresi yok), metni resmî bağlantısında: 6833 (https://mevzuat.adalet.gov.tr/mevzuat/6833)"]);
    expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toMatch(/tr:\/\/[a-z]+\/6833/u);
  });

  test("açılamayan çoksa ilk beşinin bağlantısı yazılır, kalanı künyededir", async () => {
    const kararlar = Array.from({ length: 7 }, (_, i) => belge(`700${i}`, "ÖRNEK KARAR", "", "CB_KARAR"));
    const [not] = (await ara({ ifade: "örnek karar" }, { bedesten: sahteBedesten(kararlar) })).notlar("adres:");
    expect(not!.match(/https:/gu)).toHaveLength(5);
    expect(not).toMatch(/; öbür 2 belgeninki künyesindeki resmi_link$/u);
  });

  test("türü okunamayan kayda adres yazılmaz, «türün adresi yok» da denmez", async () => {
    const r = await ara({ mevzuat_no: "6833" }, { bedesten: () => ({ tamam: true, veri: { ogeler: kunyeler([belge("6833", "ÖRNEK BELGE", "", "")]), toplam: 1, uyarilar: [] } }) });
    expect(r.notlar("adres:")).toEqual([]);
  });
});

// --- aynı numaralı kanunlar ---------------------------------------------------------------------------------------------------

describe("yalnız numarasıyla anılan kanun aynı numarayı taşıyan başka bir kanun olabilir", () => {
  const ESKI = { ...belge("4483", "İZMİR TRAMVAY VE ELEKTRİK TÜRK ANONİM ŞİRKETİ HAKKINDA KANUN"), kimlik: "bedesten_mevzuat:4483-eski", tr_uri: null, tertip: "3", rg_sayisi: "5472" };
  const YENI = { ...belge("4483", "MEMURLAR VE DİĞER KAMU GÖREVLİLERİNİN YARGILANMASI HAKKINDA KANUN"), rg_sayisi: "23896" };
  const REHBER = { ...belge("6326", "TURİST REHBERLİĞİ MESLEĞİ KANUNU"), rg_sayisi: "28331" };
  const kaynak = sahteBedesten([ESKI, YENI, REHBER, { ...IS, rg_sayisi: "25134" }]);
  const ilk = (z: Awaited<ReturnType<typeof ara>>) => (z.zarf.sonuclar[0] as MevzuatKunye).ad;

  test("tarih hangisi olduğunu söylüyorsa o başa gelir, uyarı düşmez", async () => {
    for (const [ifade, ad] of [["02.12.1999 gün ve 4483 sayılı Kanun", YENI.ad], ["26 Temmuz 1943 tarihli ve 4483 sayılı Kanun", ESKI.ad], ["2/12/1999 tarihli ve 4483 sayılı Kanunun 5. maddesi", YENI.ad], ["7/6/2012 tarihli ve 6326 sayılı Kanun", REHBER.ad], ["22/5/2003 tarihli ve 4857 sayılı Kanun", "İŞ KANUNU"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(ilk(r), ifade).toBe(ad);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
  });

  test("tarih de ad da yoksa yeni serinin kanunu başta kalır, ama kesin denmez", async () => {
    for (const ifade of ["4483 sayılı Kanun", "4483 sayılı Kanunun 5. maddesi", "4483"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(ilk(r), ifade).toBe(YENI.ad);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([`eslesme_belirsiz: 4483 numarasını birden çok kanun taşıyor (${YENI.ad}; ${ESKI.ad}), ifade hangisi olduğunu söylemiyor`]);
    }
  });

  test("ad yazılmışsa ad seçer; ardında küçük harfli atıf olduğu için kısaltma sanılan büyük harfli ad da", async () => {
    for (const ifade of ["4483 sayılı Memurlar ve Diğer Kamu Görevlilerinin Yargılanması Hakkında Kanun", "4483 sayılı MEMURLAR VE DİĞER KAMU GÖREVLİLERİ madde 5"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(ilk(r), ifade).toBe(YENI.ad);
      expect(r.zarf.uyari, ifade).toEqual([]);
    }
    expect((await ara({ ifade: "4483 sayılı İZMİR TRAMVAY madde 5" }, { bedesten: kaynak })).zarf.uyari).toEqual([BELIRSIZ]); // ilk sıradaki kanunun adında yok
  });

  test("tarih başka bir kanunu gösteriyorsa gelen belge kesinmiş gibi verilmez, maddesi önerilmez", async () => {
    const r = await ara({ ifade: "7/3/1954 tarihli ve 6326 sayılı Kanunun 5. maddesi" }, { bedesten: kaynak });
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
    expect(r.notlar(BELIRSIZ)).toEqual([`eslesme_belirsiz: 6326 sayılı 7/3/1954 tarihli kanun kaynakta yok; ${REHBER.ad} aynı numaralı başka bir kanundur`]);
    expect(r.notlar("arama_yolu: «")[0]).not.toContain("mevzuat_getir");
    const iki = await ara({ ifade: "7/3/1954 tarihli ve 6326 sayılı Kanun ile 4857 sayılı İş Kanunu" }, { bedesten: kaynak });
    expect(iki.nolar).toEqual(["6326", "4857"]);
    expect(iki.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("KHK ve kararname aynı numaralı kanunla karışmaz", async () => {
    const khk = { ...belge("4483", "DENEME HAKKINDA KANUN HÜKMÜNDE KARARNAME", "", "KHK"), rg_sayisi: "20211" };
    const r = await ara({ ifade: "4483 sayılı KHK" }, { bedesten: sahteBedesten([ESKI, YENI, khk]) });
    expect(ilk(r)).toBe(khk.ad);
    expect(r.zarf.uyari).toEqual([]);
  });
});

// --- birden çok kanun --------------------------------------------------------------------------------------------------------

describe("ifadede ayrı ayrı anılan kanunların her biri kendi numarasıyla aranır", () => {
  const TTK = belge("6102", "TÜRK TİCARET KANUNU");
  const HMK = belge("6100", "HUKUK MUHAKEMELERİ KANUNU");
  const IIK = { ...belge("2004", "İCRA VE İFLAS KANUNU"), tr_uri: null, tertip: "3" };
  const KIK = belge("4734", "KAMU İHALE KANUNU"), SOZLESME = belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU");
  /** Kanunların hepsini metninde anan belge: numaralar kaybolursa ilk sıraya bu gelir. */
  const ANAN = belge("3095", "KANUNİ FAİZ VE TEMERRÜT FAİZİNE İLİŞKİN KANUN", "6098 sayılı türk borçlar kanunu ile 6102 sayılı türk ticaret kanunu ve 4734 sayılı kamu ihale kanunu 4735 sayılı sözleşmeleri 6100 hukuk muhakemeleri 2004 icra iflas 4857 iş madde 49 18 kapsamında temerrüt faizi arasındaki ilişki");
  const kaynak = sahteBedesten([ANAN, TBK, TTK, HMK, IIK, KIK, SOZLESME, IS, belge("6102", "BİR DENEME KARARI", "", "CB_KARAR"), belge("6098", "BAŞKA BİR DENEME KARARI", "", "CB_KARAR")]);
  const AYRI = (nolar: string) => `arama_yolu: ifadede birden çok kanun anılıyor, her biri ayrı arandı (${nolar}); sonuçlar ifadedeki sırayla`;
  const KISMEN = (nolar: string) => AYRI(nolar).replace("her biri ayrı arandı", "aranabilenler ayrı arandı");

  test("ikisi de gelir, ifadedeki sırayla ve öbür türlerden önce; not ikisini de söyler, uyarı düşmez", async () => {
    for (const ifade of [
      "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu", "6098 sayılı Türk Borçlar Kanunu, 6102 sayılı Türk Ticaret Kanunu", "6098 sayılı TBK ve 6102 sayılı TTK",
      "Türk Borçlar Kanunu ile Türk Ticaret Kanunu", "TBK ile TTK", "6098 ve 6102 sayılı Kanunlar", "6098 sayılı Kanun (Türk Borçlar Kanunu) ile 6102 sayılı Kanun (Türk Ticaret Kanunu)",
    ]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ no: "6098" }, { no: "6102" }]);
      expect(r.zarf.sonuclar.map((s) => (s as MevzuatKunye).ad), ifade).toEqual(["TÜRK BORÇLAR KANUNU", "TÜRK TİCARET KANUNU", "BAŞKA BİR DENEME KARARI", "BİR DENEME KARARI"]);
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_var", toplam: 4, uyari: [], agent_action_hint: "auto_proceed" });
      expect(r.zarf.sorgu_yorumu.notlar, ifade).toContain(AYRI("6098 = TÜRK BORÇLAR KANUNU, 6102 = TÜRK TİCARET KANUNU"));
    }
  });

  test("her maddenin çağrısı kendi kanunuyla yazılır", async () => {
    const r = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu madde 49 ve 6102 sayılı Türk Ticaret Kanunu madde 18" }, { bedesten: kaynak });
    expect(r.nolar.slice(0, 2)).toEqual(["6098", "6102"]);
    expect(r.notlar("arama_yolu: «")).toEqual([
      "arama_yolu: «madde 49» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/6098/m49)",
      "arama_yolu: «madde 18» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/6102/m18)",
    ]);
  });

  test("numarası bilinmeyen kanun adıyla aranır", async () => {
    const r = await ara({ ifade: "Deniz İş Kanunu m. 20 ile 6098 sayılı Türk Borçlar Kanunu" }, { bedesten: sahteBedesten([ANAN, TBK, DENIZ_IS, belge("9001", "DENİZ İŞ KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN")]) });
    expect(r.istekler).toEqual([{ ad: "Deniz İş Kanunu" }, { no: "6098" }]);
    expect(r.nolar).toEqual(["854", "6098"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.zarf.sorgu_yorumu.notlar).toContain(AYRI("854 = DENİZ İŞ KANUNU, 6098 = TÜRK BORÇLAR KANUNU"));
    expect(r.notlar("arama_yolu: «")).toEqual(["arama_yolu: «m. 20» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/854/m20)"]);
  });

  describe("adıyla aranan kanun, tek başına arandığında ne veriyorsa onu verir", () => {
    const TMK = belge("4721", "TÜRK MEDENİ KANUNU"), TCK = belge("5237", "TÜRK CEZA KANUNU");
    const TUZUK = belge("20134513", "TÜRK MEDENİ KANUNU HÜKÜMLERİNE GÖRE KURULAN VAKIFLARIN TESCİL VE İLANI HAKKINDA TÜZÜK", "", "TUZUK");
    /** Canlıda (23 Aralık 2026) mülga 818 `Borçlar Kanunu` ad aramasında yok. */
    const canli = [ANAN, TBK, TUZUK, TMK, TTK, TCK, belge("1632", "ASKERİ CEZA KANUNU"), IS, DENIZ_IS, belge("4735", "BİR DENEME KARARI (KARAR SAYISI: 4735)", "", "CB_KARAR"), SOZLESME, KIK, belge("5520", "KURUMLAR VERGİSİ KANUNU"), belge("4054", "REKABETİN KORUNMASI HAKKINDA KANUN")];
    const mulgali = [belge("818", "BORÇLAR KANUNU", "", "MULGA"), ...canli, belge("5422", "KURUMLAR VERGİSİ KANUNU", "", "MULGA")];

    test("resmî adın bir parçası yazılmışsa kanun düşmez, «bulunamadı» denmez", async () => {
      for (const [ifade, nolar, bulunan] of [
        ["İş Kanunu ve Borçlar Kanunu", ["4857", "6098"], "4857 = İŞ KANUNU, 6098 = TÜRK BORÇLAR KANUNU"], ["Borçlar Kanunu ve Türk Ticaret Kanunu", ["6098", "6102"], "6098 = TÜRK BORÇLAR KANUNU, 6102 = TÜRK TİCARET KANUNU"],
        ["Medeni Kanun ve Borçlar Kanunu", ["4721", "6098", "20134513"], "4721 = TÜRK MEDENİ KANUNU, 6098 = TÜRK BORÇLAR KANUNU"], ["TMK ve Ceza Kanunu", ["4721", "5237", "1632"], "4721 = TÜRK MEDENİ KANUNU, 5237 = TÜRK CEZA KANUNU"],
      ] as const) {
        const r = await ara({ ifade }, { bedesten: sahteBedesten([TMK, ...canli.filter((k) => k !== TMK)]) });
        expect(r.nolar, ifade).toEqual(nolar);
        expect(r.zarf, ifade).toMatchObject({ toplam: nolar.length, uyari: [], agent_action_hint: "auto_proceed" });
        expect(r.zarf.sorgu_yorumu.notlar, ifade).toContain(AYRI(bulunan));
      }
    });

    test.each([["ad aramasında mülga kayıt yok", canli], ["ad aramasında mülga 818 ve 5422 var", mulgali]])("belgeler, sıraları, uyarılar ve madde çağrısı aynı: %s", async (_, belgeler) => {
      const bedesten = sahteBedesten(belgeler);
      for (const ad of ["Borçlar Kanunu m. 49", "Medeni Kanun", "Ticaret Kanunu m. 18", "Ceza Kanunu", "Deniz İş Kanunu m. 20", "Kamu İhale Kanunu", "mülga Kurumlar Vergisi Kanunu m. 5", "eski Rekabetin Korunması Hakkında Kanun m. 4", "mülga 5520 sayılı Kanun m. 5", "4735 sayılı Kamu İhale Kanunu m. 5"]) {
        const tek = await ara({ ifade: ad }, { bedesten });
        for (const ifade of [`${ad} ile 4857 sayılı İş Kanunu`, `4857 sayılı İş Kanunu ve ${ad}`]) {
          const iki = await ara({ ifade }, { bedesten });
          expect(iki.nolar.indexOf("4857"), ifade).toBe(ifade.startsWith("4857") ? 0 : 1);
          expect(iki.nolar.filter((no) => no !== "4857"), ifade).toEqual(tek.nolar);
          expect([iki.zarf.uyari, iki.notlar(BELIRSIZ)], ifade).toEqual([tek.zarf.uyari, tek.notlar(BELIRSIZ)]);
          expect(iki.notlar("arama_yolu: «"), ifade).toEqual(tek.notlar("arama_yolu: «"));
        }
      }
    });

    test("adı o olan mevzuat yoksa söylenir: hiç belge yokken de, gelenler onu yalnız adında anarken de", async () => {
      const NOT = (ad: string) => `eslesme_belirsiz: adı «${ad}» olan mevzuat bulunamadı; ayrı çağrıda belge metinlerinde de aranır`;
      const ananlar = [belge("9002", "SENDİKALAR KANUNU UYGULAMA YÖNETMELİĞİ", "", "KKY"), belge("9003", "SENDİKALAR KANUNU İLE DENEME KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN")];
      for (const [ad, nolar] of [["Olmayan Deneme Kanunu", ["6098"]], ["Sendikalar Kanunu", ["9002", "6098", "9003"]]] as const) {
        const r = await ara({ ifade: `${ad} ile 6098 sayılı Türk Borçlar Kanunu` }, { bedesten: sahteBedesten([...canli, ...ananlar]) });
        expect(r.nolar, ad).toEqual(nolar);
        expect(r.zarf, ad).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
        expect(r.notlar(BELIRSIZ), ad).toEqual([NOT(ad)]);
      }
      // Baştan eksik yazılmış adın kanunu listedeyse denmez; adında tür sözcüğü bir kez daha geçse de
      for (const [no, tamAd, eksik] of [
        ["1156", "KANUNA MUGAYİR TAHAKKUK VE TEDİYE MUAMELATINI İHBAR EDENLERE İKRAMİYE İTASINA DAİR KANUN", "Mugayir Tahakkuk ve Tediye Muamelatını İhbar Edenlere İkramiye İtasına Dair Kanun"],
        ["4854", "BAZI KANUNLARDAKİ CEZALARIN İDARİ PARA CEZASINA DÖNÜŞTÜRÜLMESİNE DAİR KANUN", "İdari Para Cezasına Dönüştürülmesine Dair Kanun"],
      ] as const) {
        const iki = await ara({ ifade: `${eksik} m. 1 ile 4857 sayılı İş Kanunu` }, { bedesten: sahteBedesten([...canli, belge(no, tamAd)]) });
        expect(iki.istekler, no).toEqual([{ ad: eksik }, { no: "4857" }]);
        expect([iki.nolar, iki.zarf.uyari, iki.zarf.agent_action_hint], no).toEqual([[no, "4857"], [], "auto_proceed"]);
      }
      // Niteleyicisiz ikinci arama öbür kanunların isteğini yemez
      const uc = await ara({ ifade: "eski Rekabetin Korunması Hakkında Kanun, 4857 sayılı Kanun ve 6098 sayılı Kanun" }, { bedesten: sahteBedesten(canli) });
      expect(uc.istekler).toEqual([{ ad: "eski Rekabetin Korunması Hakkında Kanun" }, { no: "4857" }, { no: "6098" }]);
      expect([uc.nolar, uc.notlar(BELIRSIZ)]).toEqual([["4857", "6098"], [NOT("eski Rekabetin Korunması Hakkında Kanun")]]);
    });

    test("adında geçtiği belge yirmiden çoksa kaçının alındığı söylenir; toplam, sayfalanabilen belge sayısıdır", async () => {
      const tebligler = Array.from({ length: 25 }, (_, i) => belge(`${30000 + i}`, `HARÇLAR KANUNU GENEL TEBLİĞİ (SERİ NO: ${i + 1})`, "", "TEBLIGLER"));
      const bedesten = sahteBedesten([...canli, ...tebligler, belge("492", "HARÇLAR KANUNU")]);
      const [bir, uc] = await Promise.all([1, 3].map((sayfa) => ara({ ifade: "6098 sayılı Kanun ile Harçlar Kanunu", sayfa, boyut: 10 }, { bedesten })));
      expect(bir!.nolar.slice(0, 3)).toEqual(["6098", "492", "30000"]);
      expect([bir!.zarf.toplam, uc!.nolar]).toEqual([21, ["30018"]]);
      expect(bir!.zarf.sorgu_yorumu.notlar).toContain("arama_yolu: adında «Harçlar Kanunu» geçen 26 mevzuattan ilk 20 tanesi alındı; hepsi için adı ayrı çağrıda arayın");
    });
  });

  test("aynı kanunun iki anılışından ilki okunur: numarası tablodan geldiyse uyarı kaybolmaz", async () => {
    const kaynak = sahteBedesten([belge("5846", "FİKİR VE SANAT ESERLERİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA"), belge("5846", "FİKİR VE SANAT ESERLERİ KANUNU")]);
    const r = await ara({ ifade: "mülga FSEK m. 1 ile mülga 5846 sayılı Kanun m. 3" }, { bedesten: kaynak });
    expect([r.istekler, r.zarf.uyari, r.notlar(BELIRSIZ)]).toEqual([[{ no: "5846" }], [BELIRSIZ], [expect.stringContaining("gelen kayıt yürürlükteki 5846 sayılı kanunun kaldırılmış hükümleri")]]);
  });

  test("aynı kanun iki kez anılmışsa bir kez aranır", async () => {
    const r = await ara({ ifade: "4857 sayılı İş Kanunu m. 17 ve 4857 sayılı Kanun m. 18" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "4857" }]);
    expect(r.nolar).toEqual(["4857"]);
    expect(r.zarf.uyari).toEqual([]);
  });

  describe("aynı kanun iki kez anılmış, biri kalkmış diye: ikisi ayrı kanundur", () => {
    const KVK = belge("5520", "KURUMLAR VERGİSİ KANUNU"), SSK = belge("506", "SOSYAL SİGORTALAR KANUNU"), SSK_MULGA = belge("506", "SOSYAL SİGORTALAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "", "MULGA");
    const dunya = sahteBedesten([ANAN, KVK, IS, TBK, TTK, SSK, SSK_MULGA, belge("5520", "BİR DENEME KARARI (KARAR SAYISI: 5520)", "", "CB_KARAR")]);
    const M3 = "arama_yolu: «m. 3» madde atfı sayıldı, numara ve ad aramasına girmedi";
    const M5 = "arama_yolu: «m. 5» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/5520/m5)";

    test("kalkmış olan için uyarılır, ona yürürlüktekinin maddesi önerilmez; aynı istek iki kez gitmez", async () => {
      for (const [ifade, istek, notlar] of [
        ["Kurumlar Vergisi Kanunu m. 5 ile eski Kurumlar Vergisi Kanunu m. 3", { ad: "Kurumlar Vergisi Kanunu" }, [M5, M3]], ["eski Kurumlar Vergisi Kanunu m. 3 ile Kurumlar Vergisi Kanunu m. 5", { ad: "Kurumlar Vergisi Kanunu" }, [M3, M5]],
        ["5520 sayılı Kanun m. 5 ile mülga 5520 sayılı Kanun m. 3", { no: "5520" }, [M5, M3]], ["mülga 5520 sayılı Kanun m. 3 ve 5520 sayılı Kanun m. 5", { no: "5520" }, [M3, M5]],
      ] as const) {
        const r = await ara({ ifade }, { bedesten: dunya });
        expect(r.istekler, ifade).toEqual([istek]);
        expect(r.nolar[0], ifade).toBe("5520");
        expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
        expect(r.notlar(BELIRSIZ), ifade).toHaveLength(1);
        expect(r.notlar("arama_yolu: «"), ifade).toEqual(notlar);
        expect(r.zarf.sorgu_yorumu.notlar, ifade).toContain(AYRI("5520 = KURUMLAR VERGİSİ KANUNU"));
        expect(new Set(r.zarf.sorgu_yorumu.notlar).size, ifade).toBe(r.zarf.sorgu_yorumu.notlar.length);
      }
    });

    test("kalkmış kaydı da varsa ikisi de ifadedeki sırayla gelir; paylaşılan istek öbür kanunların payını yemez", async () => {
      for (const [ifade, turler] of [["506 sayılı Kanun ile mülga 506 sayılı Kanun", ["KANUN", "MULGA"]], ["mülga 506 sayılı Kanun ile 506 sayılı Kanun", ["MULGA", "KANUN"]]] as const) {
        const r = await ara({ ifade }, { bedesten: dunya });
        expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).tur), ifade).toEqual(turler);
        expect([r.istekler, r.zarf.uyari], ifade).toEqual([[{ no: "506" }], []]);
      }
      const dort = await ara({ ifade: "506 sayılı Kanun, mülga 506 sayılı Kanun, 6098 sayılı Kanun ve 6102 sayılı Kanun" }, { bedesten: dunya });
      expect([dort.istekler, dort.nolar, dort.zarf.uyari]).toEqual([[{ no: "506" }, { no: "6098" }, { no: "6102" }], ["506", "506", "6098", "6102"], []]);
      // Paylaşılan istek düşerse hata bir kez sayılır
      const dusen = await ara({ ifade: "506 sayılı Kanun, mülga 506 sayılı Kanun ve 6098 sayılı Kanun" }, { bedesten: (i) => ((i.govde as { mevzuat_no?: string }).mevzuat_no === "506" ? { tamam: false, sebep: "zaman_asimi" } : dunya(i)) });
      expect(dusen.nolar).toEqual(["6098"]);
      expect(dusen.zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([["bedesten", "tamam"], ["bedesten", "erisilemedi"]]);
    });
  });

  test("biri bulunamazsa ya da adı numarasına uymazsa söylenir, öbürü yine gelir", async () => {
    for (const [ifade, nolar, not] of [
      ["6098 sayılı Türk Borçlar Kanunu ile 9999 sayılı Olmayan Kanunu", ["6098", "6098"], "eslesme_belirsiz: 9999 numaralı mevzuat kaynakta bulunamadı"],
      ["9999 sayılı Kanun ile 4857 sayılı Kanun", ["4857"], "eslesme_belirsiz: 9999 numaralı mevzuat kaynakta bulunamadı"],
      ["4734 sayılı Kamu İhale Kanunu ve 4857 sayılı Türk Ticaret Kanunu", ["4734", "4857"], "eslesme_belirsiz: 4857 = İŞ KANUNU; ifadedeki ad buna uymuyor"],
      ["4857 sayılı İş Kanunu ve 4735 sayılı Kamu İhale Kanunu m. 5", ["4857", "4735", "4734"], "eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; ifadedeki ad başka bir mevzuatın adı: 4734 = KAMU İHALE KANUNU"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.nolar, ifade).toEqual(nolar);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([not]);
      expect(r.notlar("arama_yolu: «").some((n) => n.includes("mevzuat_getir")), ifade).toBe(false); // kuşkulu kanunun maddesi önerilmez
    }
  });

  test("en çok üç istek: sığmayan kanun aranmaz ve söylenir; içerik istenmişse son istek metnindir", async () => {
    const dort = await ara({ ifade: "6098 sayılı Kanun, 6102 sayılı Kanun, 6100 sayılı Kanun ve 4857 sayılı İş Kanunu" }, { bedesten: kaynak });
    expect(dort.istekler).toEqual([{ no: "6098" }, { no: "6102" }, { no: "6100" }]);
    expect(dort.nolar.slice(0, 3)).toEqual(["6098", "6102", "6100"]);
    expect(dort.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: ifadede anılan 4857 aranmadı (istek sınırı); ayrı çağrıda arayın"]);
    expect(dort.zarf.sorgu_yorumu.notlar).toContain(KISMEN("6098 = TÜRK BORÇLAR KANUNU, 6102 = TÜRK TİCARET KANUNU, 6100 = HUKUK MUHAKEMELERİ KANUNU"));
    const icerikli = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu", icerik: true }, { bedesten: kaynak });
    expect(icerikli.istekler).toEqual([{ no: "6098" }, { no: "6102" }, { phrase: "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu" }]);
    expect(icerikli.nolar).toEqual(["6098", "6102", "6098", "6102", "3095"]);
    const uclu = await ara({ ifade: "6098 sayılı Kanun, 6102 sayılı Kanun ve 6100 sayılı Kanun", icerik: true }, { bedesten: kaynak }); // üç kanun metnin isteğini yemez
    expect(uclu.istekler).toEqual([{ no: "6098" }, { no: "6102" }, { phrase: "6098 sayılı Kanun 6102 sayılı Kanun ve 6100 sayılı Kanun" }]);
    expect(uclu.notlar(BELIRSIZ)).toEqual(["eslesme_belirsiz: ifadede anılan 6100 aranmadı (istek sınırı); ayrı çağrıda arayın"]);
    expect(uclu.nolar).toContain("3095");
  });

  test("numarayla adın aynı kanun olduğunu denetleyecek istek kalmadıysa söylenir, maddesi önerilmez; öbür kanunların isteği yenmez", async () => {
    const NOT = "eslesme_belirsiz: 4735 = KAMU İHALE SÖZLEŞMELERİ KANUNU; numara ile adın aynı mevzuata ait olduğu denetlenmedi (istek sınırı)";
    for (const [girdi, istekler] of [
      [{ ifade: "4735 sayılı Kamu İhale Kanunu m. 5, 4857 sayılı Kanun ve 6098 sayılı Kanun" }, [{ no: "4735" }, { no: "4857" }, { no: "6098" }]],
      [{ ifade: "4735 sayılı Kamu İhale Kanunu m. 5 ve 4857 sayılı Kanun", icerik: true }, [{ no: "4735" }, { no: "4857" }, { phrase: "4735 sayılı Kamu İhale Kanunu 5 ve 4857 sayılı Kanun" }]],
    ] as const) {
      const r = await ara(girdi, { bedesten: kaynak });
      expect(r.istekler, girdi.ifade).toEqual(istekler);
      expect(r.zarf, girdi.ifade).toMatchObject({ uyari: "icerik" in girdi ? [BELIRSIZ, ARANMADI] : [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), girdi.ifade).toEqual([NOT]);
      expect(r.notlar("arama_yolu: «").some((n) => n.includes("mevzuat_getir")), girdi.ifade).toBe(false);
    }
    // Adı numaranın belgesininkiyle aynıysa ya da tablodaysa denetim gerekmez
    for (const ifade of ["4735 sayılı Kamu İhale Sözleşmeleri Kanunu, 4857 sayılı Kanun ve 6098 sayılı TBK", "4735 sayılı Kanun, 4857 sayılı İş Kanunu ve 6098 sayılı Kanun"]) expect((await ara({ ifade }, { bedesten: kaynak })).zarf.uyari, ifade).toEqual([]);
  });

  test("istek hata alırsa öbür kanun kalır; hangisinin aranamadığı söylenir, «her biri arandı» denmez", async () => {
    for (const [ifade, dusen, kimlik, nolar, bulunan] of [
      ["6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu", "6102", "6102", ["6098", "6098"], "6098 = TÜRK BORÇLAR KANUNU"], ["TBK ile TTK", "6098", "6098", ["6102", "6102"], "6102 = TÜRK TİCARET KANUNU"],
      ["Deniz İş Kanunu m. 20 ile 6100 sayılı Kanun", "Deniz İş Kanunu", "«Deniz İş Kanunu»", ["6100"], "6100 = HUKUK MUHAKEMELERİ KANUNU"],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: (i) => (Object.values(i.govde as object).includes(dusen) ? { tamam: false, sebep: "zaman_asimi" } : kaynak(i)) });
      expect(r.nolar, ifade).toEqual(nolar);
      expect(r.zarf.kaynaklar_durumu.map((k) => k.durum), ifade).toContain("erisilemedi");
      expect(r.zarf.agent_action_hint, ifade).toBe("proceed_with_caveat");
      expect(r.notlar("arama_yolu: ifadede "), ifade).toEqual([`arama_yolu: ifadede anılan ${kimlik} aranamadı (zaman_asimi); ayrı çağrıda arayın`, KISMEN(bulunan)]);
    }
    const hicbiri = await ara({ ifade: "TBK ile TTK" }, { bedesten: { tamam: false, sebep: "http_500" } });
    expect(hicbiri.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_500" });
    expect(hicbiri.notlar("arama_yolu: ifadede ")).toEqual(["6098", "6102"].map((no) => `arama_yolu: ifadede anılan ${no} aranamadı (http_500); ayrı çağrıda arayın`));
  });

  test("sayfa iki kanunun belgelerini birlikte dilimler", async () => {
    const [bir, iki, uc] = await Promise.all([1, 2, 3].map((sayfa) => ara({ ifade: "6098 ve 6102 sayılı Kanunlar", sayfa, boyut: 2 }, { bedesten: kaynak })));
    expect(bir!.zarf.sonuclar.map((s) => (s as MevzuatKunye).tur)).toEqual(["KANUN", "KANUN"]);
    expect(iki!.zarf.sonuclar.map((s) => (s as MevzuatKunye).tur)).toEqual(["CB_KARAR", "CB_KARAR"]);
    expect(uc!.zarf.durum).not.toBe("sonuc_yok");
  });

  test("ayrılamayan ifadede iki numara varsa ve ilk belge ikisini de anlatmıyorsa söylenir", async () => {
    const DEGISIKLIK = belge("4963", "6098 SAYILI TÜRK BORÇLAR KANUNU İLE 6102 SAYILI TÜRK TİCARET KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN");
    const NOT = "eslesme_belirsiz: ifadede birden çok numara var (6098, 6102), ilk sonuç hepsini karşılamıyor; her kanunu ayrı çağrıda mevzuat_no ile arayın";
    const konulu = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu kapsamında temerrüt faizi" }, { bedesten: kaynak });
    expect(konulu.notlar(BELIRSIZ)).toContain(NOT);
    const adi = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanununda Değişiklik Yapılmasına Dair Kanun" }, { bedesten: sahteBedesten([ANAN, TBK, TTK, DEGISIKLIK]) });
    expect(adi.nolar[0]).toBe("4963");
    expect(adi.zarf.uyari).toEqual([]);
  });

  describe("kısaltmayla ya da ardında genel bir sözle anılan ikinci kanun sessizce düşmez", () => {
    const TMK = belge("4721", "TÜRK MEDENİ KANUNU"), TCK = belge("5237", "TÜRK CEZA KANUNU"), CMK = belge("5271", "CEZA MUHAKEMESİ KANUNU");
    const genis = sahteBedesten([ANAN, TBK, TTK, HMK, IS, TMK, TCK, CMK, DENIZ_IS, belge("1475", "İŞ KANUNU")]);

    test("ikisi de gelir", async () => {
      for (const [ifade, nolar] of [
        ["4857 sayılı Kanun, TMK", ["4857", "4721"]], ["4857 sayılı Kanun, HMK", ["4857", "6100"]], ["4857 sayılı Kanun, Türk Medeni Kanunu", ["4857", "4721"]], ["4857 sayılı İş Kanunu ve TBK hükümleri", ["4857", "6098"]], ["5237 sayılı Kanun ve CMK uyarınca", ["5237", "5271"]],
        ["4857 sayılı Kanun ile TBK arasındaki ilişki", ["4857", "6098"]], ["TCK ve CMK'nın ilgili hükümlerine göre", ["5237", "5271"]], ["TBK ve 4857 sayılı Kanun kapsamında", ["6098", "4857"]], ["4857 sayılı İş Kanunu ve Deniz İş Kanunu bakımından", ["4857", "854"]], ["4857 ve 6098 sayılı Kanunlar gereğince", ["4857", "6098"]], ["4857 sayılı Kanun ve 6098 sayılı Kanun kapsamında", ["4857", "6098"]], ["TCK ve CMK ile ilgili hükümler", ["5237", "5271"]], ["TCK ile CMK ile ilgili", ["5237", "5271"]],
      ] as const) {
        const r = await ara({ ifade }, { bedesten: genis });
        expect([r.nolar, r.zarf.uyari], ifade).toEqual([nolar, []]);
      }
    });

    test("tek kanunun ardındaki genel söz ad aramasına girmez; ad bulunmazsa belge metni ifadenin aslıyla aranır", async () => {
      const IFLAS = belge("2004", "İCRA VE İFLAS KANUNU"), TASFIYE = belge("4308", "BAŞKA BİR KANUN", "İcra ve İflas Kanunu hükümleri uyarınca 4857 sayılı Kanun kapsamında Deniz İş Kanunu hükümleri");
      const kaynak3 = sahteBedesten([TASFIYE, IFLAS, IS, DENIZ_IS]);
      for (const [ifade, no] of [["İcra ve İflas Kanunu hükümleri", "2004"], ["İcra ve İflas Kanunu hükümleri uyarınca", "2004"], ["Deniz İş Kanunu hükümleri", "854"], ["4857 sayılı Kanun kapsamında", "4857"]] as const) {
        const r = await ara({ ifade }, { bedesten: kaynak3 });
        expect([r.nolar[0], r.zarf.uyari], ifade).toEqual([no, []]);
      }
      for (const [ad, soz, no] of [["zamanaşımı İcra ve İflas Kanunu", "gereğince", "2004"], ["idari para cezası Orman Kanunu", "uyarınca", "6831"]] as const) {
        const r = await ara({ ifade: `${ad} ${soz}` }, { bedesten: sahteBedesten([belge("7226", "BAŞKA BİR KANUN", ad), belge(no, no === "2004" ? "İCRA VE İFLAS KANUNU" : "ORMAN KANUNU", `${ad} ${soz}`)]) });
        expect([r.nolar[0], r.zarf.uyari], ad).toEqual([no, [ARANMADI, BELIRSIZ]]); // konu arşivindir, arşiv burada kapalı
      }
    });

    test("numaranın ardında kendi adı yazıyorsa kanun tektir", async () => {
      for (const [ifade, no] of [["4857 sayılı Kanun, İş Kanunu", "4857"], ["6098 sayılı Kanun, TBK", "6098"], ["1475 sayılı Kanun, İş Kanunu", "1475"], ["4857 sayılı Kanun uyarınca", "4857"]] as const) {
        const r = await ara({ ifade }, { bedesten: genis });
        expect([r.istekler, r.nolar, r.zarf.uyari], ifade).toEqual([[{ no }], [no], []]);
      }
    });

    test("ifade ayrılamıyorsa anılan kanunlar numaralarıyla söylenir", async () => {
      const NOT = (anilan: string) => `eslesme_belirsiz: ifadede birden çok kanun anılıyor (${anilan}), ilk sonuç hepsini karşılamıyor; her kanunu ayrı çağrıda mevzuat_no ile arayın`;
      for (const [ifade, anilan] of [
        ["4857 sayılı İş Kanunu ve TBK ihbar tazminatı", "4857, TBK = 6098"], ["5237 sayılı Kanun ve CMK tutuklama", "5237, CMK = 5271"], ["4857 sayılı Kanun ve BK hükümleri", "4857, BK = 818 ya da 6098"], ["4857 sayılı Kanun ve SPK uyarınca", "4857, SPK = 6362 ya da 2820 ya da Sermaye Piyasası Kurulu"],
      ] as const) {
        const r = await ara({ ifade }, { bedesten: genis });
        expect([r.nolar[0], r.notlar(BELIRSIZ)], ifade).toEqual([anilan.slice(0, 4), [NOT(anilan)]]);
      }
    });
  });

  describe("bir parça belirsiz diye yazılan kanun kaybolmaz", () => {
    const BULUNAMADI = (ad: string) => `eslesme_belirsiz: adı «${ad}» olan mevzuat bulunamadı; ayrı çağrıda belge metinlerinde de aranır`;
    // 4912 bütün ifadeleri metninde taşır: ifade bölünmezse ilk sonuç odur
    const ILGISIZ = belge("4912", "ESKİ YUGOSLAVYA'DA İŞLENEN SUÇLAR KANUNU", "Türk Ceza Kanunu ile eski kanun 4857 sayılı İş Kanunu ile mülga kanun Türk Borçlar Kanunu m. 49 ile eski kanun m. 41 yeni kanun ve 818 sayılı Kanun mülga KHK 213 Vergi Usul Kanunu 193 disiplin eski ve yeni TCK ile Türk Medeni Kanunu arasındaki farklar İş Kanunu ile diğer kanun");
    const kaynak2 = sahteBedesten([ILGISIZ, TBK, IS, belge("5237", "TÜRK CEZA KANUNU"), belge("4721", "TÜRK MEDENİ KANUNU"), belge("818", "BORÇLAR KANUNU", "", "MULGA"), belge("765", "TÜRK CEZA KANUNU", "", "MULGA"), belge("213", "VERGİ USUL KANUNU"), belge("193", "GELİR VERGİSİ KANUNU")]);

    test("öbür parça `eski kanun` gibi adsızsa", async () => {
      for (const [ifade, no, adsiz, istekler] of [
        ["Türk Ceza Kanunu ile eski kanun", "5237", "eski kanun", [{ no: "5237" }, { ad: "eski kanun" }]], ["eski kanun ile Türk Ceza Kanunu", "5237", "eski kanun", [{ ad: "eski kanun" }, { no: "5237" }]],
        ["4857 sayılı İş Kanunu ile mülga kanun", "4857", "mülga kanun", [{ no: "4857" }, { ad: "mülga kanun" }]], ["mülga kanun ile 4857 sayılı İş Kanunu", "4857", "mülga kanun", [{ ad: "mülga kanun" }, { no: "4857" }]],
        ["Türk Borçlar Kanunu m. 49 ile eski kanun m. 41", "6098", "eski kanun", [{ no: "6098" }, { ad: "eski kanun" }]], ["yeni kanun ve 818 sayılı Kanun", "818", "yeni kanun", [{ ad: "yeni kanun" }, { no: "818" }]],
        ["Türk Ceza Kanunu ile eski kanun arasındaki farklar", "5237", "eski kanun", [{ no: "5237" }, { ad: "eski kanun" }]], ["4857 sayılı İş Kanunu ile diğer kanun", "4857", "diğer kanun", [{ no: "4857" }, { ad: "diğer kanun" }]],
      ] as const) {
        const r = await ara({ ifade }, { bedesten: kaynak2 });
        expect([r.istekler, r.nolar, r.zarf.uyari, r.notlar(BELIRSIZ)], ifade).toEqual([istekler, [no], [BELIRSIZ], [BULUNAMADI(adsiz)]]);
      }
      // madde yalnız kendi kanununa bağlanır
      const r = await ara({ ifade: "Türk Borçlar Kanunu m. 49 ile eski kanun m. 41" }, { bedesten: kaynak2 });
      expect(r.notlar("arama_yolu: «m.")).toEqual(["arama_yolu: «m. 49» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/6098/m49)", "arama_yolu: «m. 41» madde atfı sayıldı, numara ve ad aramasına girmedi"]);
    });

    test("hiçbir parça belli değilse ifade bütünüyle metinde aranır", async () => {
      const farklar = "eski kanun ile yeni kanun arasındaki farklar";
      const r = await ara({ ifade: farklar }, { bedesten: sahteBedesten([belge("4722", "BAŞKA BİR KANUN", farklar)]) });
      expect([r.istekler, r.nolar, r.zarf.uyari]).toEqual([[{ ad: farklar }, { phrase: farklar }], ["4722"], []]);
    });

    test("ortadaki sayı ya da `eski ve yeni` belirsizse", async () => {
      const basta = await ara({ ifade: "213 Vergi Usul Kanunu 193 disiplin" }, { bedesten: kaynak2 });
      expect([basta.istekler, basta.nolar]).toEqual([[{ no: "213" }], ["213"]]);
      expect(basta.notlar(BELIRSIZ).filter((n) => !n.includes("«disiplin»"))).toEqual([]); // belirsiz olan numara değil, arşivde aranamayan konudur
      // 121'in adı ifadeyi tutar, ama numara baştakidir
      const ohal = await ara({ ifade: "2935 olağanüstü hal 121" }, { bedesten: sahteBedesten([belge("2935", "OLAĞANÜSTÜ HAL KANUNU", "2935 olağanüstü hal 121"), belge("121", "OLAĞANÜSTÜ HAL KAPSAMINDA TEDBİRLERE İLİŞKİN CUMHURBAŞKANLIĞI KARARNAMESİ", "", "CB_KARARNAME")]) });
      expect([ohal.nolar[0], ohal.istekler]).toEqual(["2935", [{ no: "2935" }]]);
      const ikinci = await ara({ ifade: "eski ve yeni TCK ile Türk Medeni Kanunu" }, { bedesten: kaynak2 });
      expect([ikinci.istekler, ikinci.nolar, ikinci.zarf.uyari]).toEqual([[{ no: "765" }, { no: "4721" }], ["765", "4721"], [BELIRSIZ]]);
    });
  });

  test("mevzuat_no verilmişse ya da tür süzgeci kanunu dışlıyorsa ifade ayrılmaz", async () => {
    const verilen = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu ile 6102 sayılı Türk Ticaret Kanunu", mevzuat_no: "6102" }, { bedesten: kaynak });
    expect(verilen.istekler[0]).toEqual({ no: "6102" });
    expect(verilen.nolar[0]).toBe("6102");
    expect(verilen.zarf.uyari).toEqual([BELIRSIZ]); // 6098 aranmadı
    const yonetmelik = await ara({ ifade: "4734 sayılı Kanun ile 4735 sayılı Kanun", tur: "Yönetmelik" }, { bedesten: kaynak });
    expect(yonetmelik.istekler.some((i) => "no" in i)).toBe(false);
  });
});

// --- kısaltma ----------------------------------------------------------------------------------------------------------------

describe("türü yazılmamış adın yanındaki sayı numarayla aranmaz: sonuç onun belgesi değilse söylenir", () => {
  const NOT = (no: string) => `eslesme_belirsiz: ${no} numarayla aranmadı; kanun numarasıysa mevzuat_no: "${no}" yazın`;
  const KIK = belge("4734", "KAMU İHALE KANUNU", "mal ve hizmet alımı");
  const SOZLESME = belge("4735", "KAMU İHALE SÖZLEŞMELERİ KANUNU", "4734 sayılı kanuna göre yapılan kamu ihale kik 10");
  const kaynak = sahteBedesten([KIK, SOZLESME, belge("657", "DEVLET MEMURLARI KANUNU"), belge("926", "BİR PERSONEL KANUNU", "657 sayılı devlet memurları kanunu")]);

  test("sıra ve istek değişmez, uyarı ve not düşer", async () => {
    for (const [ifade, no, ilk] of [["4734 KAMU İHALE 10", "4734", "4735"], ["kamu 4734 ihale", "4734", "4735"], ["4734 kik 10", "4734", "4735"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.istekler, ifade).toEqual([{ ad: ifade }, { phrase: ifade }]);
      expect(r.nolar, ifade).toEqual([ilk]);
      expect(r.zarf, ifade).toMatchObject({ uyari: [BELIRSIZ], agent_action_hint: "proceed_with_caveat" });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([NOT(no)]);
    }
  });

  test("numara başta ya da sondaysa yanındaki söz onun adı ya da konusudur: kanun numarasıyla gelir (adli-konu-arama.test.ts)", async () => {
    for (const [ifade, no] of [["4734 kamu ihale", "4734"], ["Kamu İhale 4734", "4734"], ["657 personel", "657"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.istekler, r.nolar], ifade).toEqual([[{ no }], [no]]);
    }
  });

  test("0 sonuçta, metin de aranırken ve başka mevzuat_no verilmişken de", async () => {
    const yok = await ara({ ifade: "olmayan 4734 ışık" }, { bedesten: kaynak });
    expect(yok.zarf.durum).toBe("sonuc_yok");
    expect(yok.notlar(BELIRSIZ)).toEqual([NOT("4734")]);
    expect((await ara({ ifade: "kamu 4734 ihale", icerik: true }, { bedesten: kaynak })).notlar(BELIRSIZ)).toEqual([NOT("4734")]);
    const verildi = await ara({ ifade: "4734 kamu ihale", mevzuat_no: "4735" }, { bedesten: kaynak });
    expect(verildi.nolar[0]).toBe("4735");
    expect(verildi.notlar(BELIRSIZ)).toContain(NOT("4734"));
  });

  test("ilk belge o numaranınsa ya da adında o sayı yazıyorsa düşmez", async () => {
    const kendisi = sahteBedesten([belge("4734", "KAMU İHALE KANUNU", "4734 kamu ihale"), SOZLESME]);
    const r = await ara({ ifade: "4734 kamu ihale" }, { bedesten: kendisi });
    expect(r.nolar[0]).toBe("4734");
    expect(r.zarf.uyari).toEqual([]);
    const adinda = await ara({ ifade: "4734 ihale değişiklik" }, { bedesten: sahteBedesten([belge("4964", "4734 SAYILI KAMU İHALE KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN")]) });
    expect(adinda.nolar).toEqual(["4964"]);
    expect(adinda.zarf.uyari).toEqual([]);
  });

  test("adında o numaralı kanunu anan belge gelirse düşer: ifadedeki ad o kanununsa aranan odur", async () => {
    const degistiren = belge("3821", "16.10.1981 TARİH VE 2533 SAYILI SİYASİ PARTİLERİN FESHİNE DAİR KANUNUN YÜRÜRLÜKTEN KALDIRILMASINA VE 2820 SAYILI SİYASİ PARTİLER KANUNUNDA DEĞİŞİKLİK YAPILMASINA İLİŞKİN KANUN");
    for (const ifade of ["siyasi 2820 partiler", "2820 siyasi partiler 5"]) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([{ ...degistiren, metin: `${degistiren.metin} 5` }, belge("2820", "SİYASİ PARTİLER KANUNU")]) });
      expect(r.nolar, ifade).toEqual(["3821"]);
      expect(r.notlar(BELIRSIZ), ifade).toEqual([NOT("2820")]);
    }
  });

  test("numara denmiyorsa düşmez: yıl, yaş, adet, miktar, madde; tür süzgeci kanunu dışlıyorsa; sonraki sayfada; işleçli ifadede", async () => {
    const anan = (ifade: string) => sahteBedesten([belge("7000", "BİRİNCİ DENEME KANUNU", ifade), belge("7001", "İKİNCİ DENEME KANUNU", ifade)]);
    for (const ifade of ["2023 bütçe", "65 yaş aylığı", "130 ilçe kurulması", "3600 ek gösterge", "7200 gün prim", "5000 TL ceza", "yükseköğretim 5", "100. yıl kutlaması"]) expect((await ara({ ifade }, { bedesten: anan(ifade) })).notlar(BELIRSIZ).filter((n) => n.includes("numarayla aranmadı")), ifade).toEqual([]);
    expect((await ara({ ifade: "4734 kamu ihale", tur: "Yönetmelik" }, { bedesten: sahteBedesten([belge("20001", "BİR DENEME YÖNETMELİĞİ", "4734 kamu ihale", "YONETMELIK")]) })).zarf.uyari).toEqual([]);
    expect((await ara({ ifade: "4734 kamu ihale", sayfa: 2, boyut: 1 }, { bedesten: anan("4734 kamu ihale") })).zarf.uyari).toEqual([]);
    expect((await ara({ ifade: '4734 "kamu ihale"' }, { bedesten: anan("4734 kamu ihale") })).zarf.uyari).toEqual([]);
    const icerikte = await ara({ ifade: "4734 kamu ihale", mevzuat_no: "4735", icerik: true }, { bedesten: kaynak }); // numarası verilmiş belgenin içeriği aranıyor
    expect(icerikte.nolar).toEqual(["4735"]);
    expect(icerikte.zarf.uyari).toEqual([ARANMADI]);
  });

  test("kaynak yanıt vermediyse düşmez", async () => {
    const r = await ara({ ifade: "4734 kamu ihale" }, { bedesten: { tamam: false, sebep: "http_500" } });
    expect(r.notlar(BELIRSIZ)).toEqual([]);
  });

  test("gerçek bir kanun numarası olmayan küçük sayı uyarmaz, yalnız notta söylenir", async () => {
    for (const [ifade, no] of [["158 nitelikli dolandırıcılık", "158"], ["112 acil çağrı", "112"]] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([belge("7000", "BİRİNCİ DENEME KANUNU", ifade)]) });
      expect(r.notlar(BELIRSIZ), ifade).toEqual([expect.stringContaining("hiçbir sonucun adında geçmiyor")]); // numaradan değil: gelen belge konuyu yalnız anıyor
      expect(r.zarf.sorgu_yorumu.notlar, ifade).toContain(`arama_yolu: ${no} numarayla aranmadı; kanun numarasıysa mevzuat_no: "${no}" yazın`);
    }
    const r = await ara({ ifade: "2004 ihtiyati haciz" }, { bedesten: sahteBedesten([belge("7000", "BİRİNCİ DENEME KANUNU", "2004 ihtiyati haciz")]) });
    expect(r.notlar(BELIRSIZ)).toEqual([NOT("2004")]);
  });

  test("küçük sayı, gelen belgelerden birinin numarasıysa yine uyarır", async () => {
    const kaynak = sahteBedesten([
      belge("7075", "OLAĞANÜSTÜ HAL İŞLEMLERİ KANUNU", "120 olağanüstü hal"), belge("120", "OLAĞANÜSTÜ HAL TEDBİRLERİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ", "120 olağanüstü hal", "CB_KARARNAME"),
    ]);
    const r = await ara({ ifade: "120 olağanüstü hal" }, { bedesten: kaynak });
    expect(r.zarf.sonuclar.map((k) => (k as MevzuatKunye).mevzuat_no)).toEqual(["7075", "120"]);
    expect(r.notlar(BELIRSIZ)).toEqual([NOT("120")]);
  });

  test("numara ile ad tablodaki aynı kanununsa ya da kesin numara tür sözcüğünün ardındaysa numarayla aranır", async () => {
    const memur = sahteBedesten([belge("657", "DEVLET MEMURLARI KANUNU"), belge("926", "BİR PERSONEL KANUNU", "657 devlet memurları"), belge("4857", "İŞ KANUNU"), belge("7036", "İŞ MAHKEMELERİ KANUNU", "iş kanunu 4857 ihbar")]);
    for (const [ifade, no, uyari] of [["657 devlet memurları", "657", []], ["devlet memurları 657", "657", []], ["memurları 657", "657", []], ["iş kanunu 4857 ihbar", "4857", [ARANMADI, BELIRSIZ]]] as const) { // ad eksik de olsa tablo numarayla adı doğruladı: ad ayrıca aranmaz; uyarı konunundur (arşiv kapalı)
      const r = await ara({ ifade }, { bedesten: memur });
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual(uyari);
    }
  });

  test("yersiz uyarı verilmez: kısaltma numaranın belgesinin baş harfleri, sayı miktar ya da kanun numarası olamayacak kadar büyük", async () => {
    const kaynak = sahteBedesten([
      belge("7338", "VERASET VE İNTİKAL VERGİSİ KANUNU"), belge("4760", "ÖZEL TÜKETİM VERGİSİ KANUNU"), belge("4760", "TOPRAK BAYRAMI KANUNU"), belge("5403", "BAŞKA BİR KANUN", "5000 abone 5000 aboneli 10000 nüfus 8200 abonelik"),
    ]);
    for (const [ifade, no] of [["7338 VİVK", "7338"], ["7338 sayılı VIVK", "7338"], ["4760 ÖTVK", "4760"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.nolar[0], r.zarf.uyari], ifade).toEqual([no, []]);
    }
    for (const ifade of ["5000 abone", "5000 aboneli", "10000 nüfus"]) { // uyarı numaradan değil: gelen belge konuyu yalnız metninde anıyor
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.nolar[0], r.notlar(BELIRSIZ)], ifade).toEqual(["5403", [expect.stringContaining("hiçbir sonucun adında geçmiyor")]]);
    }
    expect((await ara({ ifade: "7338 VİVK m. 5" }, { bedesten: kaynak })).notlar("arama_yolu: «m. 5»")).toEqual(["arama_yolu: «m. 5» madde atfı sayıldı, numara ve ad aramasına girmedi; maddenin metni: mevzuat_getir(tr_uri: tr://kanun/7338/m5)"]);
    // Büyük sayı yine söylenir (Cumhurbaşkanı kararının numarası olabilir), ama uyarı değildir
    expect((await ara({ ifade: "10000 nüfus" }, { bedesten: kaynak })).notlar("arama_yolu: 10000")).toEqual(['arama_yolu: 10000 numarayla aranmadı; kanun numarasıysa mevzuat_no: "10000" yazın']);
    // Baş harfler tutmuyorsa 7338'in kaynakta olmayan adaşı söylenir
    for (const ifade of ["7338 sayılı Kanun", "7338 ABCK"]) expect((await ara({ ifade }, { bedesten: kaynak })).zarf.uyari, ifade).toEqual([BELIRSIZ]);
  });

  test("kısa ad, küçük numara, konu: tablodaki kanun numarayla aranır, öbüründe numaranın belgesi ancak önündeki adı taşıyorsa odur", async () => {
    const kaynak = sahteBedesten([
      belge("1136", "AVUKATLIK KANUNU"), belge("634", "KAT MÜLKİYETİ KANUNU"), belge("2004", "İCRA VE İFLAS KANUNU"), belge("1319", "EMLAK VERGİSİ KANUNU"), belge("1512", "NOTERLİK KANUNU"), belge("1567", "TÜRK PARASININ KIYMETİNİ KORUMA HAKKINDA KANUN"),
      belge("3234", "BAŞKA BİR KANUN", "avukatlık 1136 vekalet ücreti kat mülkiyeti 634 aidat icra iflas 2004 haciz Emlak Vergisi Kanunu 1319 ihbar süresi noterlik 1512 sorumluluk hırsızlık 141 şikayet"), belge("141", "BİR KÖY KANUNU"),
    ]);
    for (const [ifade, no] of [["avukatlık 1136 vekalet ücreti", "1136"], ["AVUKATLIK 1136 VEKALET ÜCRETİ", "1136"], ["NOTERLİK 1512 SORUMLULUK", "1512"], ["kat mülkiyeti 634 aidat", "634"], ["icra iflas 2004 haciz", "2004"], ["Emlak Vergisi Kanunu 1319 ihbar süresi", "1319"], ["noterlik 1512 sorumluluk", "1512"], ["noterlik 1512", "1512"], ["türk parası 1567 kur", "1567"]] as const) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect([r.istekler, r.nolar, r.zarf.uyari], ifade).toEqual([[{ no }], [no], ifade.startsWith("Emlak Vergisi Kanunu") ? [ARANMADI, BELIRSIZ] : []]); // tam adıyla anılan kanunun yanındaki konu arşivindir, arşiv burada kapalı
    }
    // 141 numaralı kanun hırsızlıkla ilgili değil: sayı ifadenin parçasıdır, ad ve metin aramasına onunla gider
    const r = await ara({ ifade: "hırsızlık 141 şikayet" }, { bedesten: kaynak });
    expect(r.istekler).toEqual([{ no: "141" }, { ad: "hırsızlık 141 şikayet" }, { phrase: "hırsızlık 141 şikayet" }]);
    expect([r.nolar, r.zarf.uyari]).toEqual([["3234"], []]);
    expect(r.notlar("arama_yolu: 141")).toEqual(["arama_yolu: 141 numaralı, adı «hırsızlık» ile tutan mevzuat bulunamadı; 141 ifadenin parçası sayıldı"]);
    // elenen numaranın belgesi ifadeyi metninde anıyorsa da öne geçmez
    const bes = "Bireysel Emeklilik Tasarruf ve Yatırım Sistemi Kanunu 193 istisna";
    const elenen = await ara({ ifade: bes }, { bedesten: sahteBedesten([belge("4632", "BİREYSEL EMEKLİLİK TASARRUF VE YATIRIM SİSTEMİ KANUNU", bes), belge("193", "GELİR VERGİSİ KANUNU", bes)]) });
    expect([elenen.istekler, elenen.nolar, elenen.zarf.uyari]).toEqual([[{ ad: bes.replace(" 193 istisna", "") }], ["4632"], [ARANMADI, BELIRSIZ]]);
    // türüyle yazılmış ad tamdır: onun yalnız bir parçasını taşıyan belge o kanun değildir
    for (const [ifade, no, ad, baska, baskaAd] of [["Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu 506 disiplin", "5510", "SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU", "506", "SOSYAL SİGORTALAR KANUNU"], ["İş Mahkemeleri Kanunu 1475 vergi", "7036", "İŞ MAHKEMELERİ KANUNU", "1475", "İŞ KANUNU"]] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([belge(no, ad, ifade), belge(baska, baskaAd, ifade)]) });
      expect([r.nolar[0], r.zarf.uyari], ifade).toEqual([no, no === "5510" ? [ARANMADI, BELIRSIZ] : [BELIRSIZ, ARANMADI]]);
    }
  });

  test("ilk belge mevzuat.gov.tr'den de gelebilir", async () => {
    const manifestler = structuredClone(aktifJson) as unknown as FederasyonManifestleri;
    for (const no of ["4734", "4735"]) {
      const gov: Yanit = { tamam: true, veri: { ogeler: kunyeler([belge(no, "KAMU İHALE KANUNU", "", "Kanun", "mevzuat_gov")]), toplam: 1, uyarilar: [] } };
      const r = await ara({ ifade: "4734 kamu ihale" }, { bedesten: sahteBedesten([]), mevzuat_gov: gov }, { manifestler });
      expect(r.nolar, no).toEqual([no]);
      expect(r.notlar(BELIRSIZ), no).toEqual([NOT("4734")]); // Bedesten boştu: sayı orada numarayla aranmadı
    }
  });
});

describe("kısaltma ve yaygın ad numaraya çevrilir", () => {
  test("not karşılığını yazar", async () => {
    const r = await ara({ ifade: "KVKK" }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6698" }]);
    expect(r.nolar).toEqual(["6698"]);
    expect(r.zarf.uyari).toEqual([]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: KVKK = 6698 sayılı Kişisel Verilerin Korunması Kanunu; numarayla arandı"]);
    const kaynak = sahteBedesten([...KAYNAK, belge("6563", "ELEKTRONİK TİCARETİN DÜZENLENMESİ HAKKINDA KANUN"), belge("6502", "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN")]);
    for (const [ifade, no] of [["Elektronik Ticaret Kanunu", "6563"], ["Kişisel Verileri Koruma Kanunu", "6698"], ["Tüketiciyi Koruma Yasası", "6502"]] as const) {
      const yaygin = await ara({ ifade }, { bedesten: kaynak });
      expect(yaygin.istekler, ifade).toEqual([{ no }]);
      expect(yaygin.nolar, ifade).toEqual([no]);
    }
  });

  test("Türkçe karaktersiz yazılmış ad da: kaynak iki yazımı ayrı sayar", async () => {
    for (const [ifade, no, ad] of [["Turk Borclar Kanunu", "6098", "Türk Borçlar Kanunu"], ["Is Kanunu", "4857", "İş Kanunu"]] as const) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.istekler, ifade).toEqual([{ no }]);
      expect(r.nolar, ifade).toEqual([no]);
      expect(r.zarf.uyari, ifade).toEqual([]);
      expect(r.notlar("arama_yolu:"), ifade).toEqual([`arama_yolu: ${ifade} = ${no} sayılı ${ad}; numarayla arandı`]);
    }
  });

  test("mülga kanunun kısaltması: aynı numaralı başka türden belge onun yerine geçmez", async () => {
    const karar = belge("1086", "BAZI ALANLARIN RİSKLİ ALAN İLAN EDİLMESİ HAKKINDA KARAR (KARAR SAYISI: 1086)", "", "CB_KARAR");
    const mulga = belge("1086", "HUKUK USULÜ MUHAKEMELERİ KANUNU", "", "MULGA");
    const yalnizKarar = await ara({ ifade: "HUMK" }, { bedesten: sahteBedesten([karar]) });
    expect(yalnizKarar.zarf.uyari).toContain(BELIRSIZ);
    expect(yalnizKarar.notlar(BELIRSIZ)).toEqual([`eslesme_belirsiz: 1086 = ${karar.ad}; ifadedeki ad buna uymuyor`]);
    const ikisi = await ara({ ifade: "HUMK" }, { bedesten: sahteBedesten([karar, mulga]) });
    expect(ikisi.istekler).toEqual([{ no: "1086" }]);
    expect(ikisi.zarf).toMatchObject({ uyari: [], sonuclar: [{ tur: "MULGA" }, { tur: "CB_KARAR" }] });
  });

  test("resmî ad ve çok anlamlı kısaltma ad yolundadır; yönetmelik aranıyorsa kısaltma da", async () => {
    expect((await ara({ ifade: "Türk Borçlar Kanunu" }, { bedesten })).istekler).toEqual([{ ad: "Türk Borçlar Kanunu" }]);
    expect((await ara({ ifade: "BK" }, { bedesten })).istekler[0]).toEqual({ ad: "BK" });
    expect((await ara({ ifade: "KVKK", tur: "Yönetmelik" }, { bedesten })).istekler[0]).toEqual({ ad: "KVKK" });
  });
});

describe("ad bulunamadı ve ifadenin yazımı kaynağınki olmayabilir: ne yazılacağı söylenir", () => {
  const DAR = "sorgu_dar_olabilir";
  const HARF = "yazim: ifadede Türkçe karakter (ç, ğ, ı, İ, ö, ş, ü) yok, kaynak onları ayrı harf sayar; adda varsa Türkçe karakterlerle yazın";
  const TANINMAYAN = "yazim: tanınmayan kısaltma: XYK; kanunun adını ya da numarasını yazın";
  const ANAN = belge("9001", "KİRA SERTİFİKALARI TEBLİĞİ", "xyk", "TEBLIGLER");

  test("belge metinleri sonuç verdiyse not, 0 sonuçta uyarı da düşer", async () => {
    for (const [ifade, not] of [["XYK", TANINMAYAN], ["Kamu Ihale Kanunu", HARF], ["XYK'nın 107. maddesi", TANINMAYAN]] as const) {
      const yok = await ara({ ifade }, { bedesten });
      expect(yok.zarf, ifade).toMatchObject({ durum: "sonuc_yok", uyari: ifade === "Kamu Ihale Kanunu" ? [DAR, BELIRSIZ] : [DAR], agent_action_hint: "proceed_with_caveat" });
      expect(yok.notlar("yazim:"), ifade).toEqual([not]);
      expect(yok.notlar(`${DAR}:`)[0], ifade).toMatch(/tanınmayan bir kısaltma.*Türkçe karaktersiz.*yazim/u);
    }
    const anan = await ara({ ifade: "XYK" }, { bedesten: sahteBedesten([ANAN]) });
    expect(anan.nolar).toEqual(["9001"]);
    expect(anan.zarf.uyari).toEqual([]);
    expect(anan.notlar("yazim:")).toEqual([TANINMAYAN]);
  });

  test("ad ya da numara bulunduysa düşmez: adda, belge metni aramasında adıyla ya da numarayla", async () => {
    const kaynak = sahteBedesten([belge("6831", "ORMAN KANUNU"), belge("9002", "ORMAN ALANLARINDA KORUMA KANUNU"), belge("6362", "SERMAYE PİYASASI KANUNU"), belge("9003", "KOBİ TANIMI YÖNETMELİĞİ", "", "CB_YONETMELIK")]);
    for (const ifade of ["Orman Kanunu", "Orman Koruma Kanunu", "6362 sayılı XYK", "KOBİ Tanımı"]) {
      const r = await ara({ ifade }, { bedesten: kaynak });
      expect(r.nolar.length, ifade).toBeGreaterThan(0);
      expect(r.notlar("yazim:"), ifade).toEqual([]);
    }
  });

  test("tablodaki kısaltma çözülmediyse açık adı söylenir: ad içinde, başka tür aranırken, istek sınırında", async () => {
    const ACIK = (kisaltma: string, ad: string) => [`yazim: kısaltma açılmadan arandı, açık adıyla yazın: ${kisaltma} = ${ad}`];
    expect((await ara({ ifade: "538 sıra no'lu VUK Genel Tebliği" }, { bedesten })).notlar("yazim:")).toEqual(ACIK("VUK", "Vergi Usul Kanunu"));
    expect((await ara({ ifade: "KVKK", tur: "Yönetmelik" }, { bedesten })).notlar("yazim:")).toEqual(ACIK("KVKK", "Kişisel Verilerin Korunması Kanunu"));
    expect((await ara({ mevzuat_no: "1", ifade: "213 sayılı KVKK" }, { bedesten })).notlar("yazim:")).toEqual(ACIK("KVKK", "Kişisel Verilerin Korunması Kanunu"));
  });

  test("numarası verilmiş belgenin metninde bulunamayan ifadede de düşer: «belge metinlerinde yok» kesin değildir", async () => {
    const r = await ara({ mevzuat_no: "6098", ifade: "kira sozlesmesi", icerik: true }, { bedesten });
    expect(r.nolar).toEqual(["6098"]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: belge metinlerinde yok"]);
    expect(r.notlar("yazim:")).toEqual([HARF]);
  });

  test("işleçli ifadede 0 sonuçta düşer; dışlanan sözcüğe bakılmaz, sonuç varsa düşmez", async () => {
    for (const [ifade, not] of [['"Kamu Ihale Kanunu"', HARF], ["XYK -tebliğ", TANINMAYAN]] as const) {
      const r = await ara({ ifade }, { bedesten });
      expect(r.zarf, ifade).toMatchObject({ durum: "sonuc_yok", uyari: [DAR] });
      expect(r.notlar("yazim:"), ifade).toEqual([not]);
    }
    expect((await ara({ ifade: "olmayan şey -XYK" }, { bedesten })).zarf.uyari).toEqual([ARANMADI]);
    expect((await ara({ ifade: '"XYK"' }, { bedesten: sahteBedesten([ANAN]) })).notlar("yazim:")).toEqual([]);
  });
});

// --- icerik, sayfa, boyut ------------------------------------------------------------------------------------------------------

describe("icerik: true ad ve metin aramasını birleştirir", () => {
  test("adı tutanlar başta, metinden gelenler yinelenmeden arkada; toplam büyüğü; arşiv araması sürer", async () => {
    const r = await ara({ ifade: "İş Kanunu", icerik: true }, { bedesten }, { arsiv: true });
    expect(r.istekler).toEqual([{ ad: "İş Kanunu" }, { phrase: "İş Kanunu" }]);
    expect(r.nolar).toEqual(["4857", "854", "7036"]);
    expect(r.zarf.toplam).toBe(3);
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 3 }]);
    expect(r.notlar("arama_yolu:")).toEqual(["arama_yolu: mevzuat adlarında arandı («İş Kanunu»); belge metinlerinde de arandı, adı tutanlar başta"]);
    expect(arsivKolu.istekler).toMatchObject([{ ifade: "İş Kanunu" }]);
  });

  test("numaralı ifadede metin araması numarayı da taşır: o kanunu anan belgeler gelir", async () => {
    const r = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu", icerik: true }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6098" }, { phrase: "6098 sayılı Türk Borçlar Kanunu" }]);
    expect(r.nolar).toEqual(["6098", "6101", "7036", "4632"]);
    expect(r.zarf.uyari).toEqual([ARANMADI]);
  });

  test("mevzuat_no ile ifade o belgenin içeriğidir: ad denetlenmez, metin isteği numarayla süzülür", async () => {
    const r = await ara({ mevzuat_no: "6098", ifade: "kiraya veren", icerik: true }, { bedesten });
    expect(r.istekler).toEqual([{ no: "6098" }, { no: "6098", phrase: "kiraya veren" }]);
    expect(r.nolar).toEqual(["6098"]);
    expect(r.zarf.uyari).toEqual([ARANMADI]);
    const gecmiyor = await ara({ mevzuat_no: "6098", ifade: "kıdem tazminatı", icerik: true }, { bedesten });
    expect(gecmiyor.nolar).toEqual(["6098"]); // belge gelir, ifadeyi taşımadığı söylenir
    expect(gecmiyor.notlar("arama_yolu:")).toEqual(["arama_yolu: belge metinlerinde yok"]);
  });

  test("belge adıyla bulunduysa şapkasız üçüncü istek gitmez", async () => {
    const SICIL = belge("5352", "ADLİ SİCİL KANUNU");
    const r = await ara({ ifade: "Adli Sicil Kanunu", icerik: true, boyut: 1 }, { bedesten: sahteBedesten([belge("1111", "BİRİNCİ DENEME KANUNU", "adli sicil kanunu"), SICIL]) });
    expect(r.istekler).toEqual([{ ad: "Adli Sicil Kanunu" }, { phrase: "Adli Sicil Kanunu" }]);
    expect(r.nolar).toEqual(["5352", "1111"]);
  });

  test("isteklerden biri hata alırsa öbürünün sonucu kalır; hata durumda ve notta görünür", async () => {
    const hatali = (kacinci: number): Yanit => (istek, sira) => (sira === kacinci ? { tamam: false, sebep: "http_503" } : bedesten(istek));
    const metin = await ara({ ifade: "İş Kanunu", icerik: true }, { bedesten: hatali(2) });
    expect(metin.nolar).toEqual(["4857", "854"]);
    expect(metin.zarf.kaynaklar_durumu.map((k) => k.durum)).toEqual(["tamam", "erisilemedi"]);
    expect(metin.notlar("arama_yolu:")).toEqual(["arama_yolu: mevzuat adlarında arandı («İş Kanunu»); belge metinlerinde arama yanıt vermedi"]);
    const ad = await ara({ ifade: "İş Kanunu", icerik: true }, { bedesten: hatali(1) });
    expect([...ad.nolar].sort()).toEqual(["4857", "7036", "854"]);
    expect(ad.zarf.kaynaklar_durumu.map((k) => k.durum)).toEqual(["erisilemedi", "tamam"]);
    expect(ad.zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(ad.notlar("arama_yolu:")).toEqual(["arama_yolu: mevzuat adlarında arama yanıt vermedi («İş Kanunu»); belge metinlerinde de arandı, adı tutanlar başta"]);
    const numara = await ara({ ifade: "6098 sayılı Türk Borçlar Kanunu", icerik: true }, { bedesten: hatali(2) });
    expect(numara.notlar("arama_yolu:")).toEqual(["arama_yolu: ifadedeki numarayla arandı (6098)", "arama_yolu: belge metinlerinde arama yanıt vermedi"]);
  });
});

describe("sonraki sayfalar aynı yoldan gider", () => {
  const cok = Array.from({ length: 7 }, (_, i) => belge(String(100 + i), `${i}. DENEME KANUNU`, "kiraya veren"));
  const kaynak = sahteBedesten(cok);

  test("ad bulunuyorsa ad, ad toplamı 0 ise metin; aynı sayfa numarasıyla", async () => {
    const ad = await ara({ ifade: "Deneme Kanunu", sayfa: 2, boyut: 5 }, { bedesten: kaynak });
    expect(ad.govdeler).toEqual([{ ad: "Deneme Kanunu", sayfa: 2, boyut: 5 }]);
    expect(ad.nolar).toEqual(["105", "106"]);
    const metin = await ara({ ifade: "kiraya veren", sayfa: 2, boyut: 5 }, { bedesten: kaynak });
    expect(metin.govdeler).toEqual([{ ad: "kiraya veren", sayfa: 2, boyut: 5 }, { phrase: "kiraya veren", sayfa: 2, boyut: 5 }]);
    expect(metin.nolar).toEqual(["105", "106"]);
  });

  test("sayfa toplamın ötesindeyse bugünkü hata; başka alan denenmez", async () => {
    const r = await ara({ ifade: "Deneme Kanunu", sayfa: 3, boyut: 5 }, { bedesten: kaynak });
    expect(r.istekler).toHaveLength(1);
    expect(r.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
    expect(r.notlar("ayrinti.bedesten")).toEqual(["ayrinti.bedesten: sayfa_toplamin_otesinde"]);
  });

  test("numara yolunda sayfa yerelde dilimlenir: ikinci sayfa aynı sıranın devamıdır", async () => {
    const ikinciler = ["CB_GENELGE", "KHK", "CB_KARARNAME"].map((tur) => belge("2", `BİR ${tur}`, "", tur));
    const sayfa = async (n: number) => (await ara({ ifade: "2 sayılı KHK", boyut: 2, sayfa: n }, { bedesten: sahteBedesten(ikinciler) })).zarf;
    expect((await sayfa(1)).sonuclar.map((s) => (s as MevzuatKunye).tur)).toEqual(["KHK", "CB_GENELGE"]);
    expect((await sayfa(2)).sonuclar.map((s) => (s as MevzuatKunye).tur)).toEqual(["CB_KARARNAME"]);
    expect(await sayfa(3)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
  });

  test("numara ile ad uymuyorsa ikinci sayfada yalnız ad sonuçları sürer", async () => {
    const r = await ara({ ifade: "6098 sayılı Deneme Kanunu", boyut: 5, sayfa: 2 }, { bedesten: sahteBedesten([TBK, ...cok]) });
    expect(r.nolar).toEqual(["105", "106"]);
    expect(r.zarf.uyari).toEqual([BELIRSIZ]);
  });

  test("icerik: ad sonuçları bittiyse sayfa metin sonuçlarıyla sürer", async () => {
    const r = await ara({ ifade: "Deneme Kanunu", icerik: true, boyut: 5, sayfa: 2 }, { bedesten: sahteBedesten([...cok.slice(0, 4), ...Array.from({ length: 4 }, (_, i) => belge(String(200 + i), `${i}. BAŞKA BELGE`, "deneme kanunu"))]) });
    expect(r.nolar).toEqual(["201", "202", "203"]);
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 8 }]);
  });
});

// --- açıklamalar ------------------------------------------------------------------------------------------------------------

describe("açıklamalar arama yolunu söyler", () => {
  test("araç açıklaması: sıra ve metin sonucunun anlamı ilk 500 karakterde; en çok 2.048 karakter", () => {
    const d = MEVZUAT_ARA_TANIMI.description;
    expect(d.slice(0, 500)).toMatch(/Önce numara .*, sonra mevzuat adları, ad bulunamazsa belge metinleri aranır; metin sonuçları ifadeyi yalnız anan belgeler olabilir/u);
    expect(d.slice(0, 500)).toContain("arama_yolu");
    expect([...d].length).toBeLessThanOrEqual(2048);
  });

  test("ifade: örnekler anlatılan yoldan gider (numara, ad, kısaltma)", async () => {
    const m = MevzuatAraGirdisi.shape.ifade.description!;
    expect(m).toMatch(/adı ya da yaygın kısaltması .*Adın ardındaki madde atfı aranmaz.*adın bir parçası yeter.*yan yana.*Ad bulunamazsa belge metinleri aranır/u);
    const ornekler = /\(2–250 karakter; örn\. ([^)]+)\)/u.exec(m)![1]!.split(", ");
    const kaynak = sahteBedesten([...KAYNAK, belge("5237", "TÜRK CEZA KANUNU")]);
    const istekler = await Promise.all(ornekler.map(async (ifade) => (await ara({ ifade }, { bedesten: kaynak })).istekler));
    expect(istekler).toEqual([[{ no: "6098" }], [{ ad: "İş Kanunu" }], [{ no: "6698" }], [{ no: "5237" }]]);
  });
});

// --- mevzuat.gov.tr -----------------------------------------------------------------------------------------------------------

test("mevzuat.gov.tr açıkken yalnız Bedesten boşsa, bir kez ve ajanın ifadesiyle sorgulanır", async () => {
  const manifestler = structuredClone(aktifJson) as unknown as FederasyonManifestleri;
  const govIfadeleri: unknown[] = [];
  const gov: Yanit = (istek) => {
    govIfadeleri.push((istek.govde as Record<string, unknown>)["ifade"]);
    return { tamam: true, veri: { ogeler: kunyeler([belge("6098", "TÜRK BORÇLAR KANUNU", "", "Kanun", "mevzuat_gov")]), toplam: 1, uyarilar: [] } };
  };
  const r = await ara({ ifade: "6098 sayılı İş Kanunu" }, { bedesten, mevzuat_gov: gov }, { manifestler });
  expect(govIfadeleri).toEqual([]);
  expect(r.istekler).toHaveLength(2);
  expect(r.zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["bedesten"]);
  // Bedesten 0 dönse de yanıt 0 değildir: dar ifade uyarısı düşmez.
  for (const ifade of ["Olmayan Konu Yasası", "Olmayan Konu Kanunu'nun -deneme"]) expect((await ara({ ifade }, { bedesten, mevzuat_gov: gov }, { manifestler })).zarf, ifade).toMatchObject({ durum: "sonuc_var", uyari: [] });
  expect(govIfadeleri).toHaveLength(2);
});

// Yeni tebliğ kaynakta henüz yokken ajan «bulunamadı»yı «yok» sanmasın (28 Aralık 2026: VUK Genel Tebliği 599 yalnız Resmî Gazete'deydi).
describe("aranan numaralı tebliğden yalnız daha küçük numaralılar gelirse Resmî Gazete gösterilir", () => {
  const teblig = (no: string, seri: number, gun: string | null): Belge => ({ ...belge(no, `VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: ${seri})`, "", "TEBLIGLER"), rg_tarihi: gun });
  const T591 = teblig("41001", 591, "2025-12-31");
  const T593 = teblig("41002", 593, "2026-05-08");
  const IFADE = "Vergi Usul Kanunu Genel Tebliği Sıra No 599";
  const RG = "resmi_gazete:";

  test("not kaynaktaki en yeni numarayı ve gününü söyler; ek istek gitmez", async () => {
    const r = await ara({ ifade: IFADE }, { bedesten: sahteBedesten([T591, T593]) });
    expect(r.notlar(RG)).toEqual([
      "resmi_gazete: kaynaktaki en yeni 593 numaralı ve 2026-05-08 günlü; daha yeni numara yalnız Resmî Gazete'de olabilir, günü biliniyorsa resmi_gazete_ara. «Bulunamadı», 599 yok demek değildir",
    ]);
    expect(r.istekler.length).toBeLessThanOrEqual(3);
    expect(r.zarf.uyari).toContain(BELIRSIZ);
  });

  test("gün bilinmiyorsa yazılmaz", async () => {
    const r = await ara({ ifade: IFADE }, { bedesten: sahteBedesten([teblig("41002", 593, null)]) });
    expect(r.notlar(RG)[0]).toContain("en yeni 593 numaralı; daha yeni numara");
  });

  test("istenen numaradan büyüğü de geliyorsa ya da numara bulunduysa not yazılmaz", async () => {
    for (const [ifade, kaynak] of [
      ["Vergi Usul Kanunu Genel Tebliği Sıra No 592", [T591, T593]],
      ["Vergi Usul Kanunu Genel Tebliği Sıra No 593", [T591, T593]],
    ] as const) {
      const r = await ara({ ifade }, { bedesten: sahteBedesten([...kaynak]) });
      expect(r.notlar(RG), ifade).toEqual([]);
    }
  });

  test("karşılaştırılacak tebliğ yoksa «en yeni» demeden yol gösterilir", async () => {
    const r = await ara({ ifade: IFADE }, { bedesten: sahteBedesten([belge("213", "VERGİ USUL KANUNU")]) });
    expect(r.notlar(RG)).toEqual(["resmi_gazete: 599 bu aramada gelenlerde yok; daha yeni bir numaraysa Resmî Gazete'de olabilir, günü biliniyorsa resmi_gazete_ara. «Bulunamadı», 599 yok demek değildir"]);
  });

  test("kaynağın gösterdiğinden fazlası varsa «kaynaktaki en yeni» denmez", async () => {
    const cok = Array.from({ length: 30 }, (_, i) => teblig(`${42000 + i}`, 500 + i, "2020-01-01"));
    const r = await ara({ ifade: IFADE }, { bedesten: sahteBedesten(cok) });
    expect(r.notlar(RG)[0]).toContain("bu aramada gelenlerin en yenisi");
    expect(r.notlar(RG)[0]).not.toContain("kaynaktaki en yeni");
  });

  describe("tur30: yalnız aynı dizi karşılaştırılır, görülmeyen kayıt varken «yalnız Resmî Gazete» denmez", () => {
    const tb = (no: string, ad: string, gun: string): Belge => ({ ...belge(no, ad, "", "TEBLIGLER"), rg_tarihi: gun });
    const DIZISIZ = (no: number): string => `resmi_gazete: ${no} bu aramada gelenlerde yok; daha yeni bir numaraysa Resmî Gazete'de olabilir, günü biliniyorsa resmi_gazete_ara. «Bulunamadı», ${no} yok demek değildir`;
    const notu = async (ifade: string, kayitlar: Belge[], ek: Record<string, unknown> = {}): Promise<string[]> => (await ara({ ifade, ...ek }, { bedesten: sahteBedesten(kayitlar) })).notlar(RG);

    test.each([
      ["ayrı alt seriler", "Gümrük Genel Tebliği Seri No 150", [tb("51001", "GÜMRÜK GENEL TEBLİĞİ (TRANSİT REJİMİ) (SERİ NO: 8)", "2026-01-01"), tb("51002", "GÜMRÜK GENEL TEBLİĞİ (GÜMRÜK İŞLEMLERİ) (SERİ NO: 140)", "2015-01-01")]],
      ["tek alt seri ama ifadede alt konu yok", "Gümrük Genel Tebliği Seri No 150", [tb("51001", "GÜMRÜK GENEL TEBLİĞİ (TRANSİT REJİMİ) (SERİ NO: 8)", "2026-01-01")]],
      ["sıra istenir, gelen seri", "Katma Değer Vergisi Genel Tebliği Sıra No 200", [tb("51003", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SERİ NO: 123)", "2012-01-01")]],
      ["numarası büyüğün günü eski", "Vergi Usul Kanunu Genel Tebliği Sıra No 599", [tb("51004", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 593)", "2015-01-01"), tb("51005", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 591)", "2026-01-01")]],
    ])("dizi ayırt edilemiyorsa «en yeni» denmez: %s", async (_, ifade, kayitlar) => {
      const n = Number(/[0-9]+$/u.exec(ifade)![0]);
      expect(await notu(ifade, kayitlar)).toEqual([DIZISIZ(n)]);
    });

    test("ifadenin söylediği dizi öbüründen ayrılır; aynı dizinin değişiklik tebliği de sayılır", async () => {
      const kayitlar = [
        tb("51006", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SERİ NO: 123)", "2012-01-01"),
        tb("51007", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SIRA NO: 40)", "2024-01-01"),
        tb("51008", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SIRA NO: 40)'DE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ (SIRA NO: 55)", "2025-01-01"),
      ];
      expect((await notu("Katma Değer Vergisi Genel Tebliği Sıra No 200", kayitlar))[0]).toContain("kaynaktaki en yeni 55 numaralı ve 2025-01-01 günlü");
    });

    const KISALTMALI: readonly (readonly [string, string])[] = [
      ["VUK", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 200)"],
      ["KDV", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SERİ NO: 200)"],
      ["GVK", "GELİR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 200)"],
      ["KVK", "KURUMLAR VERGİSİ GENEL TEBLİĞİ (SERİ NO: 200)"],
      ["ÖTV", "ÖZEL TÜKETİM VERGİSİ GENEL TEBLİĞİ (SERİ NO: 200)"],
      ["SGK", "SOSYAL SİGORTA İŞLEMLERİ GENEL TEBLİĞİ (SIRA NO: 200)"],
      ["5510", "SOSYAL SİGORTA İŞLEMLERİ GENEL TEBLİĞİ (SIRA NO: 200)"],
    ];
    const YAZIMLAR = (k: string): string[] => [`${k} Genel Tebliği 200`, `${k} Genel Tebliği 200 No'lu`, `${k} 200 No'lu Tebliğ`, `${k} Genel Tebliği Sıra No 200`, `${k} Genel Tebliği Seri No 200`];
    const sabit = (ogeler: Belge[]) => ({ bedesten: (() => ({ tamam: true as const, veri: { ogeler: kunyeler(ogeler), toplam: ogeler.length, uyarilar: [] } })) as Yanit });

    test.each(KISALTMALI)("istenen tebliğ geldiyse «gelenlerde yok» denmez: %s", async (kisa, ad) => {
      for (const ifade of YAZIMLAR(kisa)) expect((await ara({ ifade }, sabit([tb("53200", ad, "2026-01-01")]))).notlar(RG), ifade).toEqual([]);
    });

    test.each(["VUK", "KDV", "GVK", "ÖTV", "Gelir Vergisi", "Vergi Usul Kanunu"])("gelmediyse yol gösterilir: %s", async (kisa) => {
      for (const ifade of [`${kisa} Genel Tebliği 200`, `${kisa} 200 No'lu Tebliğ`, `${kisa} Genel Tebliği Sıra No 200`, `${kisa} Genel Tebliği Seri No 200`]) {
        expect((await ara({ ifade }, sabit([]))).notlar(RG), ifade).toHaveLength(1);
      }
    });

    test("yalın yazımda yalnız anılan kanunun kendi numarası tebliğ sayılmaz", async () => {
      for (const n of [593, 595, 613]) for (const k of ["Vergi Usul Kanunu", "VUK", "Gelir Vergisi"]) expect(await notu(`${k} Genel Tebliği ${n}`, []), `${k} ${n}`).toHaveLength(1);
      for (const ifade of ["Gelir Vergisi Genel Tebliği 193", "GVK Genel Tebliği 193", "VUK Genel Tebliği 213", "Damga Vergisi Genel Tebliği 488", "Sentetik Konu Genel Tebliği 193"]) expect(await notu(ifade, []), ifade).toEqual([]);
    });

    test("uzun adda ve ifadede süre patlamaz", async () => {
      const uzun = tb("51010", `VERGİ USUL KANUNU GENEL TEBLİĞİ ${"(SERİ: ".repeat(2000)}${"no ".repeat(2000)}1${" )*".repeat(2000)}x`, "2020-01-01");
      const bas = Date.now();
      await notu(`${"genel tebliği 1 ".repeat(14)}no`, [uzun]);
      await notu("Vergi Usul Kanunu Genel Tebliği Sıra No 599", [uzun]);
      expect(Date.now() - bas).toBeLessThan(2000);
    });

    const OTUZ = Array.from({ length: 30 }, (_, i) => tb(`${43000 + i}`, `VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: ${590 - i})`, "2020-01-01"));

    test.each([
      "4734 sayılı Kamu İhale Genel Tebliği",
      "7326 sayılı Bazı Alacakların Yeniden Yapılandırılmasına İlişkin Genel Tebliğ",
      "7440 sayılı Yapılandırma Genel Tebliği",
      "6306 sayılı Afet Riski Altındaki Alanların Dönüştürülmesi Genel Tebliği",
      "599 sayılı Kamu İhale Genel Tebliği",
      "Tahsilat Genel Tebliği 6183",
      "Kamu İhale Genel Tebliği 4734",
      "Gelir Vergisi Genel Tebliği 193",
      "Vergi Usul Kanunu Genel Tebliği 213",
      "Damga Vergisi Genel Tebliği 488",
      "213 sayılı Vergi Usul Kanunu Genel Tebliği",
      "6183 No'lu Tahsilat Tebliğ",
    ])("kanun numarası tebliğ numarası sanılmaz: %s", async (ifade) => {
      expect(await notu(ifade, [belge("213", "VERGİ USUL KANUNU")])).toEqual([]);
    });

    test("«sayılı» ile okunan numarada karşılaştırmalı not kalır, dizisiz not çıkmaz", async () => {
      expect((await notu("599 sayılı Vergi Usul Kanunu Genel Tebliği", [T591, T593]))[0]).toContain("en yeni 593 numaralı");
    });

    test("yazılı biçimde de görülmeyen kayıt söylenir", async () => {
      const kayitlar = [tb("52599", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 599)", "2026-09-01"), ...OTUZ];
      const notlar = await notu("Vergi Usul Kanunu Genel Tebliği 599", kayitlar, { sayfa: 2 });
      for (const n of notlar) expect(n).toContain("görülmeyen kayıtlar");
      expect((await notu("Vergi Usul Kanunu Genel Tebliği 601", OTUZ, { sayfa: 2 }))[0]).toContain("görülmeyen kayıtlar");
    });

    test("başka tebliğin aynı numarası yol göstermeyi susturmaz; aynı adınki susturur", async () => {
      const baska = tb("52600", "KATMA DEĞER VERGİSİ GENEL TEBLİĞİ (SIRA NO: 599)", "2020-01-01");
      const kendisi = tb("52601", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 599)", "2026-09-01");
      const her = (kayit: Belge) => ({ bedesten: (() => ({ tamam: true as const, veri: { ogeler: kunyeler([kayit]), toplam: 1, uyarilar: [] } })) as Yanit });
      for (const ifade of ["Vergi Usul Kanunu Genel Tebliği 599", "VUK 599 No'lu Tebliğ"]) {
        expect((await ara({ ifade }, her(baska))).notlar(RG), ifade).toHaveLength(1);
        expect((await ara({ ifade }, her(kendisi))).notlar(RG), ifade).toEqual([]);
      }
    });

    // Tur 42: sonda tebliğ numarası yazıyorsa öndeki «N sayılı» dayanak kanunundur.
    test.each(["4458 sayılı Gümrük Genel Tebliği 200", "4458 sayılı Gümrük Tebliğ 200"])("dayanak kanunun numarası tebliğ numarası sanılmaz: %s", async (ifade) => {
      const gumruk = tb("52700", "GÜMRÜK GENEL TEBLİĞİ (SERİ NO: 200)", "2026-01-01");
      const r = await ara({ ifade }, { bedesten: sahteBedesten([gumruk]) });
      expect(r.zarf.sonuclar).toHaveLength(1);
      expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("4458 yok");
      expect(r.zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("4458 numaralı");
      expect(r.notlar(RG)).toEqual([]);
      for (const g of r.govdeler) expect(String(g["phrase"] ?? "")).not.toContain("4458 no");
    });

    test.each(["AATUHK Genel Tebliği 200", "Amme Alacaklarının Tahsil Usulü Hakkında Kanun Genel Tebliği 200"])("6183'ün genel tebliği «Tahsilat» adıyladır: %s", async (ifade) => {
      const tahsilat = tb("52701", "TAHSİLAT GENEL TEBLİĞİ (SIRA NO: 200)", "2026-01-01");
      const her = { bedesten: (() => ({ tamam: true as const, veri: { ogeler: kunyeler([tahsilat]), toplam: 1, uyarilar: [] } })) as Yanit };
      expect((await ara({ ifade }, her)).notlar(RG), "gelen").toEqual([]);
      const bos = await ara({ ifade }, { bedesten: sahteBedesten([]) });
      expect(bos.zarf.sorgu_yorumu.notlar.join("\n")).toContain("«Tahsilat Genel Tebliği 200» yazın");
    });

    test("liste kesikse ya da sayfa 1'den büyükse «yalnız Resmî Gazete'de» denmez", async () => {
      for (const sayfa of [1, 2]) {
        const notlar = await notu("Vergi Usul Kanunu Genel Tebliği Sıra No 599", OTUZ, { sayfa });
        expect(notlar.join("\n"), String(sayfa)).not.toContain("yalnız Resmî Gazete");
        expect(notlar[0], String(sayfa)).toContain("görülmeyen kayıtlar");
        if (sayfa === 2) expect(notlar[0]).not.toContain("en yeni");
      }
    });

    test("adının sonunda yıldız olan kayıt okunur", async () => {
      const yildizli = tb("51009", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 594)*", "2026-06-01");
      expect((await notu("Vergi Usul Kanunu Genel Tebliği Sıra No 599", [T593, yildizli]))[0]).toContain("en yeni 594 numaralı");
    });

    test.each(["Vergi Usul Kanunu Genel Tebliği 599", "VUK Genel Tebliği Sıra No 599", "VUK 599 No'lu Tebliğ", "VUK Genel Tebliği 599"])("aynı yol gösterme: %s", async (ifade) => {
      const notlar = await notu(ifade, [T591, T593]);
      expect(notlar).toHaveLength(1);
      expect(notlar[0]).toContain("599");
      expect(notlar[0]).toContain("resmi_gazete_ara");
    });

    test.each(["Vergi Usul Kanunu Genel Tebliği m. 599", "Vergi Usul Kanunu Genel Tebliği madde 599", "Vergi Usul Kanunu Genel Tebliği 2026", "Vergi Usul Kanunu 599", "Vergi Usul Kanunu Genel Tebliği 2025/599", "213 sayılı Vergi Usul Kanunu Genel Tebliği", "213 sayılı Kanun Genel Tebliği"])("tebliğ numarası olmayan sayıda not çıkmaz: %s", async (ifade) => {
      expect(await notu(ifade, [T591, T593])).toEqual([]);
    });
  });
});

describe("Tur 33: tür adı ve açma adresi", () => {
  test("açma adresi ilk notlardadır: uzun yanıtın sonunda kaybolmaz", async () => {
    const r = await ara({ mevzuat_no: "38566" }, { bedesten: sahteBedesten([belge("38566", "ÖRNEK BELGE", "", "TEBLIGLER")]) });
    expect(r.zarf.sorgu_yorumu.notlar[0]).toMatch(/^adres: mevzuat_getir\(tr_uri\)/u);
  });

  test("tanınmayan tür boş dönerse ilk not türü söyler", async () => {
    const r = await ara({ ifade: "kira artışı", tur: "Sirküler" }, { bedesten: sahteBedesten([]) });
    expect(r.zarf.durum).toBe("sonuc_yok");
    expect(r.zarf.sorgu_yorumu.notlar[0]).toMatch(/^tur: tanınmayan tür adı.*boş sonucun nedeni bu olabilir.*Genelge/u);
  });

  test("«genelge» Cumhurbaşkanlığı genelgesidir ve bu söylenir", async () => {
    const r = await ara({ ifade: "tasarruf tedbirleri", tur: "Genelge" }, { bedesten: sahteBedesten([]) });
    expect(r.zarf.sorgu_yorumu.notlar.join("\n")).toContain("Adalet Bakanlığı genelgeleri için kurum_karari_ara (kurum: cigm, higm), öbür kurumlarınki için kurumun kendi sitesi");
  });
});
