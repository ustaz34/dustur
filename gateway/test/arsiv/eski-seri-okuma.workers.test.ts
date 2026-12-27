// 1960 öncesi seriden (Düstur tertibi 1–3) kanunun arşivden okunması (tur 7, Q): İİK, FSEK, 6183, Tebligat arşivde `bedesten_mevzuat:<id>` kimliğiyle durur, `tr://` adresleri yoktur.
// Sınanan: madde araması onları öbür kanunlar gibi gösterir, adıyla ya da numarasıyla anılınca öne alır, getirecek çağrı `mevzuat_no` iledir; aynı numaralı güncel kanunun maddesi hiçbir yolda onun yerine geçmez.
//
// Kanun metinleri SENTETİKTİR (numara, ad ve tertip gerçektir).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { arsivAra, ATIF_SKORU } from "../../src/arsiv/ara";
import { adiniSoyledigi, numaraninKanunlari } from "../../src/arsiv/kanun-numarasi";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { KAYNAKTA_ORTAK_NOLAR } from "../../src/ortak-numarali-kanunlar";
import { MevzuatKunye, type CagriSonucu, type Sonuc } from "../../src/tipler";
import type { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { DB, eskiSeriKanunYaz, kanun, sahteBaglam, takibiGuncelle, temizle, yazBelge } from "./sicak-ortak";

const ab = sahteBaglam();
const bekleyenler: Promise<unknown>[] = [];
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const DUSUK: CagriSonucu = { tamam: false, sebep: "http_503" };

/** Canlı Bedesten: aramaya `ogeler`i döner; `null` ise bütün kaynaklar düşüktür. */
function baglam(ogeler: MevzuatKunye[] | null): FederasyonBaglami {
  const cagir = async (i: CagriIstegi): Promise<CagriSonucu> => (ogeler === null ? DUSUK : i.kaynak === "bedesten" && i.islem === "mevzuat_ara" ? arama(ogeler) : i.islem === "ara" ? arama([]) : DUSUK);
  return {
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir, durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) }),
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv: ab,
  };
}

const eski = (no: string, id: string, ad: string, tertip = "3"): MevzuatKunye =>
  MevzuatKunye.parse({ tip: "mevzuat", kaynak: "bedesten", kimlik: `bedesten_mevzuat:${id}`, mevzuat_no: no, ad, tur: "KANUN", tertip, rg_tarihi: null, rg_sayisi: "2128", gerekce_id: null, resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`, tr_uri: null });
const IIK = eski("2004", "102993", "İCRA VE İFLAS KANUNU");
const TEBLIGAT = eski("7201", "103100", "TEBLİGAT KANUNU");
const EMNIYET = eski("3201", "103201", "EMNİYET TEŞKİLAT KANUNU");
const BORCLANMA = kanun("3201", { ad: "YURT DIŞINDA GEÇEN SÜRELERİN BORÇLANILMASI HAKKINDA KANUN", kimlik: "bedesten_mevzuat:93201", kaynak: "bedesten", tr_uri: "tr://kanun/3201" });
const yalniz = { vektorle: false };

const iik = () => yazBelge(ab, IIK, "İCRA VE İFLAS KANUNU\nMADDE 134 – İhalenin feshi şikâyet yoluyla istenir.\nMADDE 257 – İhtiyati haciz şartları: vadesi gelmiş borç.\nEK MADDE 2 – Zürafa hükmü.", yalniz);
const tebligat = () => yazBelge(ab, TEBLIGAT, "TEBLİGAT KANUNU\nMADDE 32 – Usulsüz tebliğ: muhatap öğrenmişse geçerlidir.", yalniz);
const emniyet = () => yazBelge(ab, EMNIYET, "EMNİYET TEŞKİLAT KANUNU\nMADDE 6 – Polis rütbeleri ve kıdem.\nMADDE 55 – Disiplin hükmü.", yalniz);
const borclanma = () => yazBelge(ab, BORCLANMA, "YURT DIŞINDA GEÇEN SÜRELERİN BORÇLANILMASI HAKKINDA KANUN\nMADDE 6 – Aylık bağlanması ve kıdem.", yalniz);

const kunyeleri = (z: Zarf): MevzuatKunye[] => z.sonuclar.filter((s): s is MevzuatKunye => s.tip === "mevzuat");
const notu = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const ozet = (z: Zarf): string[] => kunyeleri(z).map((k) => [k.ad.split(" ")[0], ...(k.eslesen_maddeler ?? []).map((m) => m.madde_no)].join("/"));

beforeEach(async () => {
  await temizle();
  await takibiGuncelle();
  for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  vi.restoreAllMocks();
});

describe("numaraninKanunlari", () => {
  test("numaranın güncel ve 1960 öncesi kaydını ayrı verir; koruma öncesi yazılmış kayıt ve başka tür sayılmaz", async () => {
    await iik();
    await emniyet();
    await borclanma();
    await eskiSeriKanunYaz(ab, "9501", "3", "MADDE 1 – Koruma öncesi.", yalniz);
    await yazBelge(ab, { ...IIK, kimlik: "bedesten_mevzuat:khk2004", tur: "KHK" }, "MADDE 1 – Kararname.", yalniz);
    const r = await numaraninKanunlari(ab, ["2004", "3201", "9501", "6098"]);
    expect([r.get("2004")!.guncel, r.get("2004")!.eski?.kimlik]).toEqual([null, IIK.kimlik]);
    expect([r.get("3201")!.guncel?.kimlik, r.get("3201")!.eski?.kimlik]).toEqual(["tr://kanun/3201", EMNIYET.kimlik]);
    for (const no of ["9501", "6098"]) expect(r.get(no), no).toEqual({ guncel: null, eski: null });
  });

  test("aynı numarada iki 1960 öncesi kayıt varsa hangisi olduğu bilinmez: hiçbiri verilmez", async () => {
    await iik();
    await yazBelge(ab, { ...IIK, kimlik: "bedesten_mevzuat:999" }, "MADDE 134 – Öbür kayıt.", yalniz);
    expect((await numaraninKanunlari(ab, ["2004"])).get("2004")).toEqual({ guncel: null, eski: null });
  });
});

describe("mevzuat_ara", () => {
  test("konu aramasında öbür kanunlar gibi görünür: adresi yoktur, getirecek çağrı mevzuat_no ile yazılır", async () => {
    await iik();
    const z = await mevzuatAraZarfi(baglam([]), { ifade: "ihalenin feshi" });
    expect(kunyeleri(z)).toMatchObject([{ kimlik: IIK.kimlik, mevzuat_no: "2004", ad: IIK.ad, tr_uri: null, eslesen_maddeler: [{ madde_no: "134", tr_uri: null }] }]);
    expect(notu(z)).toContain("mevzuat_getir(mevzuat_no: 2004, madde: 134)");
    const ek = await mevzuatAraZarfi(baglam([]), { ifade: "zürafa hükmü" });
    expect(notu(ek)).toContain("mevzuat_getir(mevzuat_no: 2004, madde: ek 2)");
  });

  test("canlı künye ile arşiv kaydı tek kayıtta birleşir", async () => {
    await iik();
    const z = await mevzuatAraZarfi(baglam([IIK]), { ifade: "ihalenin feshi", icerik: true });
    expect(kunyeleri(z)).toHaveLength(1);
    expect(kunyeleri(z)[0]).toMatchObject({ kimlik: IIK.kimlik, kaynak_kolu: "canli", eslesen_maddeler: [{ madde_no: "134" }] });
  });

  test.each([
    ["İİK ihtiyati haciz", IIK, "257"],
    ["İcra ve İflas Kanunu ihalenin feshi", IIK, "134"],
    ["7201 usulsüz tebliğ", TEBLIGAT, "32"],
    ["7201 sayılı Tebligat Kanunu usulsüz tebliğ", TEBLIGAT, "32"],
  ])("%s: kanun adıyla anılınca konusu onun maddelerinde aranır, canlı kaynak düşükken de", async (ifade, k, madde) => {
    await iik();
    await tebligat();
    for (const canli of [[k], null]) {
      const z = await mevzuatAraZarfi(baglam(canli), { ifade });
      expect(kunyeleri(z)[0], ifade).toMatchObject({ kimlik: k.kimlik, eslesen_maddeler: [{ madde_no: madde }] });
      expect(notu(z)).not.toContain("tr://kanun/");
    }
  });

  test("istenen madde konusunu tutuyorsa metnini getirecek çağrı uyarısız yazılır; tutmuyorsa ne olduğu söylenir", async () => {
    await iik();
    const z = await mevzuatAraZarfi(baglam([IIK]), { ifade: "İcra ve İflas Kanunu 134 ihalenin feshi" });
    expect([ozet(z), z.uyari, z.agent_action_hint]).toEqual([["İCRA/134"], [], "auto_proceed"]);
    expect(notu(z)).toContain("maddenin metni: mevzuat_getir(mevzuat_no: 2004, madde: 134)");
    const yok = await mevzuatAraZarfi(baglam([IIK]), { ifade: "İİK 900 ihalenin feshi" });
    expect(yok.uyari).toContain("eslesme_belirsiz");
    expect(notu(yok)).toContain("arşivdeki metinde madde 900 yok");
  });

  test("canlı künyenin tertibi okunamıyorsa arşivdeki güncel kanunun maddesi onun sayılmaz", async () => {
    await yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU", kimlik: "bedesten_mevzuat:4857", kaynak: "bedesten", tr_uri: "tr://kanun/4857" }), "İŞ KANUNU\nMADDE 17 – İhbar tazminatı ödenir.", yalniz);
    const z = await mevzuatAraZarfi(baglam([{ ...eski("4857", "777", "İŞ KANUNU"), tertip: null }]), { ifade: "4857 sayılı İş Kanunu m. 17 ihbar tazminatı" });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notu(z)).toContain("madde 17 doğrulanmadı");
    expect(notu(z)).not.toContain("maddenin metni:");
  });

  test("kaynağın bozuk kanun numarası aramayı düşürmez: kayıt yanıtta kalır", async () => {
    for (const no of ["123(", "[", "3201)"]) {
      const bozuk = { ...eski(no, "555", "İHALE SENTETİK KANUNU"), tur: "Kanun", tertip: "5" };
      for (const ifade of ["ihale sentetik", "3201 sayılı Kanun ihale sentetik"]) {
        const z = await mevzuatAraZarfi(baglam([bozuk]), { ifade, icerik: true });
        expect([z.durum, kunyeleri(z).map((k) => k.mevzuat_no)], `${no} ${ifade}`).toEqual(["sonuc_var", [no]]);
      }
    }
  });

  test("güncel adaşı kaynakta olmayan 1960 öncesi kanun (7338) canlı düşükken uyarıyla gelir; adı yazılmışsa uyarısızdır", async () => {
    const VERASET = eski("7338", "107338", "VERASET VE İNTİKAL VERGİSİ KANUNU");
    await yazBelge(ab, VERASET, "VERASET VE İNTİKAL VERGİSİ KANUNU\nMADDE 4 – İstisnalar şunlardır.", yalniz);
    for (const [ifade, not] of [["14/10/2021 tarihli ve 7338 sayılı Kanun m. 4", "7338 sayılı 14/10/2021 tarihli kanun kaynakta yok"], ["7338 sayılı Kanun m. 4", "7338 numarasını 14/10/2021 tarihli, kaynakta olmayan başka bir kanun da taşıyor"]] as const) {
      const z = await mevzuatAraZarfi(baglam(null), { ifade });
      expect(kunyeleri(z)[0]!.mevzuat_no, ifade).toBe("7338");
      expect(z.uyari, ifade).toContain("eslesme_belirsiz");
      expect(notu(z), ifade).toContain(not);
    }
    for (const ifade of ["7338 sayılı Veraset ve İntikal Vergisi Kanunu m. 4", "Veraset ve İntikal Vergisi Kanunu 7338"]) for (const canli of [null, [VERASET]]) {
      const z = await mevzuatAraZarfi(baglam(canli), { ifade });
      expect([kunyeleri(z)[0]?.mevzuat_no, z.uyari.includes("eslesme_belirsiz")], ifade).toEqual(["7338", false]);
    }
  });

  describe("iki seride aynı numara (3201)", () => {
    beforeEach(async () => {
      await emniyet();
      await borclanma();
    });

    test("ikisi ayrı kayıttır, her biri kendi maddesini taşır; numarayla çağrı 1960 öncesi kanun için önerilmez", async () => {
      const z = await mevzuatAraZarfi(baglam([]), { ifade: "polis rütbeleri kıdem" });
      expect(ozet(z).sort()).toEqual(["EMNİYET/6", "YURT/6"]);
      for (const k of kunyeleri(z)) expect(k.eslesen_maddeler![0]!.alinti).toContain(k.ad.startsWith("EMNİYET") ? "Polis" : "Aylık");
      expect(kunyeleri(z)[0]!.ad).toBe(EMNIYET.ad);
      expect(notu(z)).not.toContain("mevzuat_getir(mevzuat_no: 3201");
      expect(notu(z)).toMatch(/3201 numarasını .*güncel .*kanun da taşıyor/u);
    });

    test("adıyla anılan 1960 öncesi kanunun maddesi kendisinindir; güncel adaşın maddesi ona yazılmaz", async () => {
      for (const canli of [[EMNIYET], [BORCLANMA, EMNIYET]]) {
        const z = await mevzuatAraZarfi(baglam(canli), { ifade: "Emniyet Teşkilat Kanunu m. 6 polis rütbeleri" });
        expect(ozet(z)[0]).toBe("EMNİYET/6");
        expect(kunyeleri(z)[0]!.eslesen_maddeler![0]!.alinti).toContain("Polis");
        expect(notu(z)).not.toContain("mevzuat_getir(mevzuat_no: 3201");
      }
    });

    test("yalın numarada güncel seri önceliklidir ve belirsizlik söylenir", async () => {
      for (const canli of [[BORCLANMA, EMNIYET], null]) {
        const z = await mevzuatAraZarfi(baglam(canli), { ifade: "3201 sayılı Kanun aylık bağlanması" });
        expect(kunyeleri(z)[0]!.tr_uri).toBe("tr://kanun/3201");
        expect(kunyeleri(z)[0]!.eslesen_maddeler![0]!.alinti).toContain("Aylık");
        expect(z.uyari).toContain("eslesme_belirsiz");
      }
    });
  });
});

test("ortak numaranın öbür kanunu adıyla yazılmışsa ilk sıradaki güncel kanun uyarısız verilmez; ad yoksa tablodaki kanun uyarısızdır", async () => {
  await yazBelge(ab, eski("657", "105418", "HARİTA GENEL MÜDÜRLÜĞÜ HAKKINDA KANUN"), "HARİTA GENEL MÜDÜRLÜĞÜ HAKKINDA KANUN\nMADDE 5 – Haritacı kadrosu.", yalniz);
  const DMK = kanun("657", { ad: "DEVLET MEMURLARI KANUNU", kimlik: "bedesten_mevzuat:102924", kaynak: "bedesten", tr_uri: "tr://kanun/657" });
  await yazBelge(ab, DMK, "DEVLET MEMURLARI KANUNU\nMADDE 33 – Kadrosuz memur çalıştırılamaz.", yalniz);
  for (const canli of [[DMK], null]) {
    const z = await mevzuatAraZarfi(baglam(canli), { ifade: "657 sayılı Harita Genel Müdürlüğü Hakkında Kanun kadrosu" });
    expect(ozet(z).slice(0, 2)).toEqual(["DEVLET/33", "HARİTA/5"]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notu(z)).toContain("ifadedeki ad HARİTA GENEL MÜDÜRLÜĞÜ HAKKINDA KANUN");
    const yalin = await mevzuatAraZarfi(baglam(canli), { ifade: "657 sayılı Kanun kadrosu" });
    expect(yalin.uyari).not.toContain("eslesme_belirsiz");
  }
});

test("koruma öncesi tr://kanun/<no> kimliğine yazılmış 1960 öncesi kanun hiçbir yolda sunulmaz: adres başka bir kanunundur", async () => {
  await yazBelge(ab, { ...BORCLANMA, mevzuat_no: "2004", tr_uri: "tr://kanun/2004", kimlik: IIK.kimlik, ad: IIK.ad }, "İCRA VE İFLAS KANUNU\nMADDE 134 – İhalenin feshi istenir.", yalniz);
  await DB.prepare("UPDATE belge SET kunye_json = json_set(kunye_json, '$.tertip', '3', '$.tr_uri', NULL)").run();
  expect(kunyeleri(await mevzuatAraZarfi(baglam([]), { ifade: "ihalenin feshi" }))).toEqual([]);
  expect((await mevzuatGetirZarfi(baglam(null), { mevzuat_no: "2004", madde: "134" })).belgeler).toEqual([]);
});

describe("mevzuat_getir arşiv yedeği", () => {
  test("canlı kaynak düşükken 1960 öncesi kanun mevzuat_no ile arşivden verilir; adres isteğine verilmez", async () => {
    await iik();
    const z = await mevzuatGetirZarfi(baglam(null), { mevzuat_no: "2004", madde: "134", depth: "full" });
    expect([z.durum, z.belgeler[0]!.metin]).toEqual(["sonuc_var", "MADDE 134 – İhalenin feshi şikâyet yoluyla istenir."]);
    expect(z.uyari).toContain("bayat_veri");
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: IIK.kimlik, tr_uri: null });
    expect(JSON.stringify(z)).not.toContain("tr://kanun/2004");
    const adres = await mevzuatGetirZarfi(baglam(null), { tr_uri: "tr://kanun/2004/m134" });
    expect([adres.durum, adres.belgeler]).toEqual(["kaynak_erisilemedi", []]);
  });

  test("numarayı iki seri taşıyorsa güncel olan belirsizlik uyarısıyla verilir; arşivde yalnız eskisi varsa hiçbiri verilmez", async () => {
    await emniyet();
    const yalnizEski = await mevzuatGetirZarfi(baglam(null), { mevzuat_no: "3201", madde: "6", depth: "full" });
    expect([yalnizEski.durum, yalnizEski.belgeler]).toEqual(["kaynak_erisilemedi", []]);
    expect(notu(yalnizEski)).toContain("sunulmadı");
    await borclanma();
    const z = await mevzuatGetirZarfi(baglam(null), { mevzuat_no: "3201", madde: "6", depth: "full" });
    expect(z.belgeler[0]!.metin).toContain("Aylık bağlanması");
    expect(z.uyari).toEqual(expect.arrayContaining(["eslesme_belirsiz", "bayat_veri"]));
    expect(notu(z)).toContain("3201 numarasını 1960 öncesi başka bir kanun da taşıyor");
    const adres = await mevzuatGetirZarfi(baglam(null), { tr_uri: "tr://kanun/3201/m6", depth: "full" });
    expect(adres.uyari).not.toContain("eslesme_belirsiz");
  });
});

/** Atıf aramasının «tam eşleşme» saydığı maddeler, sırayla. */
const ara = async (metin: string, tur?: "mevzuat" | "karar"): Promise<string[]> => (await arsivAra(ab, { metin, ...(tur === undefined ? {} : { tur }) })).isabetler.filter((i) => i.skor === ATIF_SKORU).map((i) => `${i.belge_kimlik}/${i.madde_no}`);

describe("atıf araması", () => {
  test("1960 öncesi kanunun numarası ve maddesi tam eşleşmedir; karar aramasına karışmaz", async () => {
    await iik();
    expect(await ara("2004 sayılı Kanunun 134. maddesi", "mevzuat")).toEqual([`${IIK.kimlik}/134`]);
    expect(await ara("2004 sayılı İcra ve İflas Kanunu m. 134")).toEqual([`${IIK.kimlik}/134`]);
    expect(await ara("2004 sayılı Kanunun 134. maddesi", "karar")).toEqual([]);
  });

  test("iki seride aynı numara: ikisi de gelir, ifadedeki ad yalnız sırayı belirler; ad yoksa güncel önce", async () => {
    await emniyet();
    await borclanma();
    const [guncel, eskisi] = ["tr://kanun/3201/6", `${EMNIYET.kimlik}/6`];
    for (const ad of ["Emniyet Teşkilat Kanunu", "Emniyet Teşkilatı Kanunu", "Emniyet Teşkilat Kanunu'nun ilgili hükmü,"]) expect(await ara(`3201 sayılı ${ad} m. 6`, "mevzuat"), ad).toEqual([eskisi, guncel]);
    for (const ad of ["Yurt Dışı Borçlanma Kanunu", "Kanun", "Kanuna göre emniyet görevlisi hakkında"]) expect(await ara(`3201 sayılı ${ad} m. 6`, "mevzuat"), ad).toEqual([guncel, eskisi]);
    expect(await ara("3201 sayılı Emniyet Teşkilat Kanunu m. 900", "mevzuat")).toEqual([]);
  });

  test("ortak numarada arşivde yalnız 1960 öncesi kanun varsa mevzuat_getir yedeği gibi: ancak adı yazılınca tam eşleşmedir", async () => {
    await emniyet();
    expect(await ara("3201 sayılı Kanun m. 6", "mevzuat")).toEqual([]);
    expect(await ara("3201 sayılı Emniyet Teşkilat Kanunu m. 6", "mevzuat")).toEqual([`${EMNIYET.kimlik}/6`]);
  });

  test("öbür kanunun maddesi çok parçalıysa da güncel kanunun maddesi parça sınırında düşmez", async () => {
    await yazBelge(ab, EMNIYET, `EMNİYET TEŞKİLAT KANUNU\nMADDE 6 – ${"Polis rütbeleri ve kıdem hükmü uzundur. ".repeat(4000)}`, yalniz);
    await borclanma();
    expect((await DB.prepare("SELECT count(*) AS n FROM parca WHERE belge_kimlik = ?1 AND madde_no = '6'").bind(EMNIYET.kimlik).first<{ n: number }>())!.n).toBeGreaterThan(16);
    expect(await ara("3201 sayılı Kanun m. 6", "mevzuat")).toEqual(["tr://kanun/3201/6", `${EMNIYET.kimlik}/6`]);
  });
});

/** Kaynaktaki 14 çiftin adları: numara, 1960 öncesi kanun, güncel kanun. */
const CIFTLER = [
  ["7", "16 MART 1336 TARİHİNDEN İTİBAREN İSTANBUL HÜKÜMETİNCE AKTEDİLEN BİLCÜMLE MUKAVELAT, UHUDAT VE SAİRENİN KEENLEMYEKÜN ADDİ HAKKINDA KANUN", "ANADOLU AJANSI TÜRK ANONİM ŞİRKETİNİN 6762 SAYILI TÜRK TİCARET KANUNUNUN 272 NCİ MADDESİNDEN İSTİSNA EDİLMESİNE DAİR KANUN"],
  ["477", "MEMLEKETLERİNDE TÜRK TEBAASINDAN KAVANİN VE TEDABİRİ İSTİSNAİYEİ HARBİYEYİ REFETMİŞ OLAN DEVLETLERİN TÜRKİYE´DEKİ TEBAASINA MEVZU TEDABİRİN DE REFİNE DAİR KANUN", "DİSİPLİN MAHKEMELERİ KURULUŞU, YARGILAMA USULÜ VE DİSİPLİN SUÇ VE CEZALARI HAKKINDA KANUN"],
  ["657", "HARİTA GENEL MÜDÜRLÜĞÜ İLE İLGİLİ BAZI DÜZENLEMELER HAKKINDA KANUN", "DEVLET MEMURLARI KANUNU"],
  ["697", "GÜNÜN YİRMİDÖRT SAATE TAKSİMİNE DAİR KANUN", "ULAŞTIRMA VE HABERLEŞME HİZMETLERİNİN OLAĞANÜSTÜ HALLERDE VE SAVAŞTA NE SURETLE YÜRÜTÜLECEĞİNE DAİR KANUN"],
  ["2548", "CEZA EVLERİYLE MAHKEME BİNALARI İNŞASI KARŞILIĞI OLARAK ALINACAK HARÇLAR VE MAHKÜMLARA ÖDETTİRİLECEK YİYECEK BEDELLERİ HAKKINDA KANUN", "GEMİ SAĞLIK RESMİ KANUNU"],
  ["3201", "EMNİYET TEŞKİLAT KANUNU", "YURT DIŞINDA BULUNAN TÜRK VATANDAŞLARININ YURT DIŞINDA GEÇEN SÜRELERİNİN SOSYAL GÜVENLİKLERİ BAKIMINDAN DEĞERLENDİRİLMESİ HAKKINDA KANUN"],
  ["3259", "RUMELİ DEMİRYOLLARI İŞLETME NİZAMNAMESİNİN ZİYA VE HASAR TAZMİNATINA MÜTEALLİK BİRİNCİ BAB 29,37 42 VE İKİNCİ BAB 20 NCİ MADDELERİNDEKİ HADLERİN TADİLİNE DAİR KANUN", "İSLAM KALKINMA BANKASINA VERGİ MUAFİYETİ TANINMASI HAKKINDA KANUN"],
  ["3670", "MİLLİ PİYANGO TEŞKİLİNE DAİR KANUN", "KADININ STATÜSÜ VE SORUNLARI GENEL MÜDÜRLÜĞÜNÜN KURULMASI İLE 14/1/1970 TARİHLİ VE 1211 SAYILI VE 04/11/1981 TARİHLİ VE 2547 SAYILI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA 422 SAYILI KANUN HÜKMÜNDE KARARNAMENİN DEĞİŞTİRİLEREK KABULÜNE DAİR KANUN"],
  ["4325", "ANKARA ELEKTRİK VE HAVAGAZI VE ADANA ELEKTRİK MÜESSESELERİNİN İDARE VE İŞLETMELERİ HAKKINDA KANUN", "OLAĞANÜSTÜ HAL BÖLGESİNDE VE KALKINMADA ÖNCELİKLİ YÖRELERDE İSTİHDAM YARATILMASI VE YATIRIMLARIN TEŞVİK EDİLMESİ İLE 193 SAYILI GELİR VERGİSİ KANUNUNDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN"],
  ["4483", "İZMİR TRAMVAY VE ELEKTRİK TÜRK ANONİM ŞİRKETİ İMTİYAZİYLE TESİSATININ SATIN ALINMASINA DAİR MUKAVELENİN TASDİKİ VE BU MÜESSESENİN İŞLETİLMESİ HAKKINDA KANUN", "MEMURLAR VE DİĞER KAMU GÖREVLİLERİNİN YARGILANMASI HAKKINDA KANUN"],
  ["4760", "TOPRAK BAYRAMI KANUNU", "ÖZEL TÜKETİM VERGİSİ KANUNU"],
  ["5368", "VEREM SAVAŞI HAKKINDA KANUN", "LİSANSLI HARİTA KADASTRO MÜHENDİSLERİ VE BÜROLARI HAKKINDA KANUN"],
  ["5661", "YÜKSEK ÖĞRENİM ÖĞRENCİ YURTLARI VE AŞEVLERİ HAKKINDAKİ KANUNA EK KANUN", "TÜRKİYE CUMHURİYETİ ZİRAAT BANKASI ANONİM ŞİRKETİ VE TARIM KREDİ KOOPERATİFLERİ TARAFINDAN KULLANDIRILAN TOPLU KÖY İKRAZATI/GRUP KREDİLERİNDEN DOĞAN KEFALETİN SONA ERDİRİLMESİ HAKKINDA KANUN"],
  ["6551", "BARUT VE PATLAYICI MADDELERLE SİLAH VE TEFERRUATI VE AV MALZEMESİNİN İNHİSARDAN ÇIKARILMASI HAKKINDA KANUN", "TERÖRÜN SONA ERDİRİLMESİ VE TOPLUMSAL BÜTÜNLEŞMENİN GÜÇLENDİRİLMESİNE DAİR KANUN"],
] as const;
/** Adsız anılışın yanında geçebilecek kalıplar: çoğu bu kanunların adında da vardır. */
const KALIPLAR = ["hakkında", "ile ilgili", "uyarınca", "ile 4857 sayılı İş Kanunu arasındaki ilişki", "genel olarak bazı düzenlemeler", "değişiklik yapılması hakkında", "sona erdirilmesi ve işletilmesine dair", "Türk hukukunda disiplin suçu ve ceza", "harita mühendisi bakımından", "harita düzenlemeleri bakımından"];

describe("ortak numara: ad sayılmayan sözler (düzeltme 1)", () => {
  test("çiftler kümenin kendisidir; adı ancak ilk iki sözcüğü yan yana yazılınca söylenmiş olur", () => {
    expect(CIFTLER.map(([no]) => no)).toEqual([...KAYNAKTA_ORTAK_NOLAR]);
    for (const [no, e, g] of CIFTLER) {
      const cift = { guncel: { kimlik: "g", ad: g }, eski: { kimlik: "e", ad: e } };
      for (const kalip of KALIPLAR) expect(adiniSoyledigi(`${no} sayılı Kanun m. 2 ${kalip}`, cift), `${no} ${kalip}`).toBeNull();
      expect(adiniSoyledigi(`${no} sayılı ${e} m. 2`, cift)?.kimlik, e).toBe("e");
      expect(adiniSoyledigi(`${no} sayılı ${g} m. 2`, cift)?.kimlik, g).toBe("g");
      expect(adiniSoyledigi(`${no} sayılı ${e}, ${g}`, cift), no).toBeNull(); // ikisi de yazılmış
    }
    const memurlar = CIFTLER[9];
    expect(adiniSoyledigi("4483 sayılı Memurların Yargılanması Hakkında Kanun", { guncel: { kimlik: "g", ad: memurlar[2] }, eski: { kimlik: "e", ad: memurlar[1] } })?.kimlik).toBe("g");
  });

  describe("arşivde ikisi de varken", () => {
    beforeEach(async () => {
      for (const [no, e, g] of CIFTLER) {
        const maddeler = (ne: string): string => ["2", "4"].map((m) => `MADDE ${m} – ${ne} hüküm ${m}.`).join("\n");
        await yazBelge(ab, eski(no, `1${no}`, e), maddeler("Eski"), yalniz);
        await yazBelge(ab, kanun(no, { ad: g, kimlik: `bedesten_mevzuat:9${no}`, kaynak: "bedesten", tr_uri: `tr://kanun/${no}` }), `${maddeler("Güncel")}${no === "657" ? "\nMADDE 125 – Güncel disiplin cezaları." : ""}`, yalniz);
      }
      await yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU", kimlik: "bedesten_mevzuat:94857", kaynak: "bedesten", tr_uri: "tr://kanun/4857" }), "MADDE 4 – İş hükmü.", yalniz);
    });

    test("14 numaranın hepsinde güncel kanunun maddesi önde, 1960 öncesinin maddesi ardındadır", async () => {
      for (const [no] of CIFTLER) for (const kalip of ["", ...KALIPLAR.filter((k) => !k.includes("4857"))]) expect(await ara(`${no} sayılı Kanun m. 2 ${kalip}`, "mevzuat"), `${no} ${kalip}`).toEqual([`tr://kanun/${no}/2`, `bedesten_mevzuat:1${no}/2`]);
    });

    test("14 numaranın hepsinde 1960 öncesi kanun adıyla yazılınca öne gelir, güncel olan ardında kalır, belirsizlik söylenir", async () => {
      for (const [no, e] of CIFTLER) {
        const ad = e.split(" ").slice(0, 8).join(" ");
        expect(await ara(`${no} sayılı ${ad} m. 2`, "mevzuat"), ad).toEqual([`bedesten_mevzuat:1${no}/2`, `tr://kanun/${no}/2`]);
      }
      const z = await mevzuatAraZarfi(baglam(null), { ifade: "3201 sayılı Emniyet Teşkilat Kanunu m. 4" });
      expect(kunyeleri(z).slice(0, 2).map((k) => k.kimlik)).toEqual(["bedesten_mevzuat:13201", "bedesten_mevzuat:93201"]);
      expect(z.uyari).toContain("eslesme_belirsiz");
    });

    test.each([
      ["657 sayılı Kanun m. 4 hakkında", "657", "4", false],
      ["657 sayılı Kanunun 4. maddesi ile 4857 sayılı İş Kanunu arasındaki ilişki", "657", "4", false],
      ["2548 sayılı Kanun m. 2 hakkında", "2548", "2", true],
      ["6551 sayılı Kanun m. 2 hakkında", "6551", "2", true],
      ["657 sayılı Kanun m. 125 hakkında", "657", "125", false],
      ["657 sayılı Kanun m. 4 ve 4857 sayılı Kanun genel hükümler", "657", "4", false],
      ["657 sayılı Devlet Memurları Kanunu m. 4 genel müdürlüğü ile ilgili", "657", "4", true], // uyarı adaştan değil: maddenin metni «genel müdürlüğü» sözünü taşımıyor
    ])("%s: canlı düşükken de icerik ile de güncel kanunun maddesi ilk sonuçtur", async (ifade, no, madde, uyarili) => {
      const canli = kanun(no, { ad: CIFTLER.find((c) => c[0] === no)![2], kimlik: `bedesten_mevzuat:9${no}`, kaynak: "bedesten", tr_uri: `tr://kanun/${no}` });
      for (const z of [await mevzuatAraZarfi(baglam(null), { ifade }), await mevzuatAraZarfi(baglam([canli]), { ifade, icerik: true })]) {
        expect(kunyeleri(z)[0]).toMatchObject({ kimlik: `bedesten_mevzuat:9${no}`, eslesen_maddeler: expect.arrayContaining([expect.objectContaining({ tr_uri: `tr://kanun/${no}/m${madde}` })]) });
      }
      expect((await mevzuatAraZarfi(baglam(null), { ifade })).uyari.includes("eslesme_belirsiz")).toBe(uyarili);
      expect((await ara(ifade, "mevzuat")).filter((x) => x.startsWith("tr://"))[0]).toBe(`tr://kanun/${no}/${madde}`); // sözcük aramasının bulması yetmez: tam eşleşmedir
    });
  });
});

test("ortak numaralar kümesi 14 numaradır ve eski serinin numara aralığındadır", () => {
  expect(KAYNAKTA_ORTAK_NOLAR.size).toBe(14);
  for (const no of KAYNAKTA_ORTAK_NOLAR) expect(Number(no)).toBeLessThanOrEqual(7478);
});
