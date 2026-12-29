// AİHM (HUDOC) uçtan uca: araç → federasyon → GERÇEK uyarlayıcı → sahte `fetch`. Adlar, numaralar ve metinler uydurmadır; yalnız yanıtın BİÇİMİ gerçektir. Ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../src/araclar/baglam";
import { kararAra, kararGetirAraci as kararGetir, KARAR_ARA_ACIKLAMALARI, manifesteGore, KARAR_ARA_TANIMI, KARAR_GETIR_TANIMI } from "../src/araclar/karar";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { yonlendirmeDetayi, type KararAraGirdisi } from "../src/federasyon";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import type { CagriSonucu } from "../src/tipler";
import { belgeCoz } from "../src/toplu/coz";
import { siteIstegi } from "../src/toplu/pay";
import { sunucuYonergesi } from "../src/yonerge";
import { Zarf } from "../src/zarf";
import { sahteAg } from "./kaynak/yardimci";

const arsiv = vi.hoisted(() => ({ aramalar: 0, getirmeler: 0 }));
vi.mock("../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/karar-kolu")>()),
  arsivKararAra: async () => {
    arsiv.aramalar += 1;
    return { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
  },
  arsivdenKararGetir: async () => {
    arsiv.getirmeler += 1;
    return { durum: "yok", notlar: [] };
  },
}));

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 29, 6, 0, 0);
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
}

type Sutunlar = Record<string, string>;
const HARIC = "(NOT (doctype=PR OR doctype=HFCOMOLD OR doctype=HECOMOLD))";
const CEVIRI = " - [Turkish Translation] by the Uydurma Ceviri Burosu";
const satir = (s: Partial<Sutunlar> & { itemid: string }): { columns: Sutunlar } => ({
  columns: {
    docname: `CASE OF ORNEKOGLU v. TÜRKİYE${CEVIRI}`,
    appno: "1111/11",
    kpdate: "2026-10-13T00:00:00",
    doctype: "HEJUD",
    doctypebranch: "CHAMBER",
    article: "6;6-1;P1-1",
    conclusion: "Violation of Article 6;No violation of Article 10",
    importance: "3",
    languageisocode: "TUR",
    ecli: "ECLI:CE:ECHR:2026:1013JUD000111111",
    ...s,
  } as Sutunlar,
});
const ing = (itemid: string, ek: Partial<Sutunlar> = {}) => satir({ itemid, docname: "CASE OF ORNEKOGLU v. TÜRKİYE", languageisocode: "ENG", ...ek });
const yanit = (satirlar: { columns: Sutunlar }[], toplam = satirlar.length): Response =>
  new Response(JSON.stringify({ resultcount: toplam, results: satirlar, message: null }), { status: 200, headers: { "content-type": "application/json; charset=utf-8" } });

function acik(durum = "aktif"): Manifestler {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  Object.assign(m.kaynaklar["hudoc"]!, { durum, hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  return m as unknown as Manifestler;
}

type Istek = { url: string; sorgu: string; parametreler: URLSearchParams };
function duzen({ durum = "aktif", site = () => yanit([satir({ itemid: "001-100001" })]), diger }: { durum?: string; site?: (i: Istek, n: number) => Response; diger?: (i: CagriIstegi) => unknown[] } = {}) {
  const manifestler = acik(durum);
  const istekler: Istek[] = [];
  const ag = sahteAg(({ url }) => {
    const u = new URL(url);
    const i = { url, sorgu: u.searchParams.get("query") ?? "", parametreler: u.searchParams };
    istekler.push(i);
    return site(i, istekler.length);
  });
  const depo = new Map<string, string>();
  const baglam = {
    env: {
      KUNYE_KV: { get: async (k: string) => depo.get(k) ?? null, getWithMetadata: async (k: string) => ({ value: depo.get(k) ?? null, metadata: null }), put: async (k: string, v: string) => void depo.set(k, v) },
      HAM: { head: async () => null, put: async () => Promise.reject(new Error("ham yazılmamalı")) },
    },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> => {
        if (i.kaynak !== "hudoc") {
          const ogeler = diger?.(i) ?? [];
          return { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } };
        }
        return (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: new SahteSaat(),
    arsiv: {},
  } as unknown as AracBaglami;
  return { baglam, istekler, manifestler, depo };
}

type Yanit = { isError?: boolean; structuredContent?: unknown; content?: unknown };
const zarfOku = (r: Yanit): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const hataMetni = (r: Yanit): string => {
  expect(r.isError, JSON.stringify(r).slice(0, 400)).toBe(true);
  return JSON.stringify(r.content);
};
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const AIHM = { mahkeme_duzeyi: ["aihm" as const] };
const ara = async (girdi: Record<string, unknown>, d = duzen()) => zarfOku(await kararAra({ ...AIHM, ...girdi }, d.baglam));
const ILK_NOT = "© ECHR-CEDH; yalnız kendi kullanımınız için.";
const TUR_NOTU = `${ILK_NOT} Türkçe metin the Uydurma Ceviri Burosu çevirisidir, AİHM'in resmî metni İngilizce ya da Fransızcadır.`;

beforeEach(() => {
  arsiv.aramalar = 0;
  arsiv.getirmeler = 0;
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("yalniz_istenince", () => {
  test.each([{ metin: "ifade özgürlüğü" }, { esas_no: "2026/6327" }, { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa", "uyusmazlik"] }, { metin: "kira", bedesten_turler: ["YARGITAYKARARI"] }] as KararAraGirdisi[])(
    "%j: plan, not ve uyarılar kaynak hiç yokmuş gibidir",
    (girdi) => {
      const yoksa = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, unknown> };
      delete yoksa.kaynaklar["hudoc"];
      expect(yonlendirmeDetayi(girdi, acik())).toEqual(yonlendirmeDetayi(girdi, yoksa as unknown as Manifestler));
    },
  );

  test("aihm istenince yalnız HUDOC'a gider, arşive bakılmaz", async () => {
    const d = duzen();
    const z = await ara({ metin: "ifade özgürlüğü" }, d);
    expect(z.sonuclar).toHaveLength(1);
    expect(d.istekler).toHaveLength(1);
    expect(new URL(d.istekler[0]!.url).origin).toBe("https://hudoc.echr.coe.int");
    expect(arsiv.aramalar).toBe(0);
  });

  test("aihm olmadan başvuru numarası eski iletiyle geri çevrilir", async () => {
    for (const girdi of [{ esas_no: "22222/08" }, { esas_no: "22222/08", mahkeme_duzeyi: ["aihm", "anayasa"] }]) {
      expect(hataMetni(await kararAra(girdi as never, duzen().baglam))).toContain('esas_no \\"YYYY/N\\" biçiminde olmalı (örn. 2026/6327)');
    }
  });
});

describe("kunye", () => {
  test("alanlar kaynaktan gelir, yazmayan alan null", async () => {
    const d = duzen({ site: () => yanit([satir({ itemid: "001-100001" }), { columns: { itemid: "001-100002", docname: "UYDURMA v. TÜRKİYE", languageisocode: "TUR" } }]) });
    const z = await ara({ metin: "mülkiyet" }, d);
    const [a, b] = z.sonuclar as { aihm: Record<string, unknown> }[];
    expect(a).toMatchObject({
      kaynak: "hudoc",
      kimlik: "hudoc:001-100001",
      mahkeme: "Avrupa İnsan Hakları Mahkemesi",
      daire: "Daire",
      esas_no: "1111/11",
      karar_tarihi: "2026-10-13",
      resmi_link: "https://hudoc.echr.coe.int/tur?i=001-100001",
    });
    expect(a!.aihm).toEqual({
      dava_adi: "CASE OF ORNEKOGLU v. TÜRKİYE",
      basvuru_nolari: ["1111/11"],
      belge_turu: "karar",
      karar_veren: "Daire",
      maddeler: ["6", "6-1", "P1-1"],
      sonuc: ["Violation of Article 6", "No violation of Article 10"],
      onem: 3,
      dil: "TUR",
      ceviren: "the Uydurma Ceviri Burosu",
      ecli: "ECLI:CE:ECHR:2026:1013JUD000111111",
    });
    expect(b!.aihm).toEqual({ dava_adi: "UYDURMA v. TÜRKİYE", basvuru_nolari: [], belge_turu: null, karar_veren: null, maddeler: null, sonuc: null, onem: null, dil: "TUR", ceviren: null, ecli: null });
    expect(b).toMatchObject({ karar_tarihi: null, daire: null, esas_no: "" });
  });

  test.each([
    ["HEDEC", "GRANDCHAMBER", "kabul edilebilirlik kararı", "Büyük Daire"],
    ["CLIN", "COMMITTEE", "hukuki özet", "Komite"],
    ["HFJUD", "CHAMBER", "karar", "Daire"],
    ["XKOD", "XDAL", "XKOD", "XDAL"],
    ["HEDEC", "ADMISSIBILITY", "kabul edilebilirlik kararı", null],
    ["CLIN", "CLIN", "hukuki özet", null],
    ["HECOM", "COMMUNICATEDCASES", "bildirim (karar değil)", null],
    ["HERES54", "EXECUTION", "infaz kararı", null],
  ])("belge türü %s, veren %s", async (doctype, doctypebranch, tur, veren) => {
    const z = await ara({ metin: "tutuklama" }, duzen({ site: () => yanit([satir({ itemid: "001-100001", doctype, doctypebranch })]) }));
    expect((z.sonuclar[0] as { aihm: unknown }).aihm).toMatchObject({ belge_turu: tur, karar_veren: veren });
  });

  test("sonuc: parantez içindeki noktalı virgül ayraç değildir", async () => {
    const z = await ara({ metin: "mülkiyet" }, duzen({ site: () => yanit([satir({ itemid: "001-100001", conclusion: "Violation of Article 7 (Article 7-1 - Uydurma ilke;Öbür uydurma ilke);No violation of Article 6 (Article 6 - A (b;c);Article 6-1 - D)" })]) }));
    expect((z.sonuclar[0] as { aihm: unknown }).aihm).toMatchObject({
      sonuc: ["Violation of Article 7 (Article 7-1 - Uydurma ilke;Öbür uydurma ilke)", "No violation of Article 6 (Article 6 - A (b;c);Article 6-1 - D)"],
    });
  });

  test("aynı esas ve tarihli iki ayrı belge birleştirilmez", async () => {
    const z = await ara({ metin: "tutuklama" }, duzen({ site: () => yanit([satir({ itemid: "001-100001" }), satir({ itemid: "001-100002", ecli: "ECLI:CE:ECHR:2026:1013JUD000111112" })]) }));
    expect(z.sonuclar).toHaveLength(2);
  });
});

describe("sorgu", () => {
  test("Türkçe metinler, sözler ve tırnaklı öbek tırnak içinde, tarih aralığı, sayfa", async () => {
    const d = duzen();
    await ara({ metin: '"ifade özgürlüğü" tutuklama', tarih_bas: "2020-01-01", tarih_bit: "2021-06-30", sayfa: 3, boyut: 20 }, d);
    const [i] = d.istekler;
    expect(i!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND "ifade özgürlüğü" AND "tutuklama" AND (kpdate>="2020-01-01T00:00:00.0Z" AND kpdate<="2021-06-30T23:59:59.0Z") AND languageisocode="TUR"`);
    expect([i!.parametreler.get("start"), i!.parametreler.get("length")]).toEqual(["40", "20"]);
    expect(i!.parametreler.get("sort")).toBe("kpdate Descending");
  });

  test("boyut 50'yi aşmaz, yanıt bunu söyler", async () => {
    const d = duzen();
    const z = await ara({ metin: "mülkiyet", boyut: 100 }, d);
    expect(d.istekler[0]!.parametreler.get("length")).toBe("50");
    expect(z.uyari).toContain("boyut_kirpildi");
  });

  test.each([
    'kira) OR (contentsitename:PRESS',
    'a" OR languageisocode="ENG',
    "respondent:FRA AND tutuklama",
    "x\\\" OR \\\"y",
    "kpdate>=1900 = <b>",
  ])("söz süzgeci değiştiremez: %s", async (metin) => {
    const d = duzen();
    await kararAra({ ...AIHM, metin }, d.baglam);
    const sorgu = d.istekler[0]!.sorgu;
    // Tırnak içleri çıkarılınca yalnız bizim kurduğumuz iskelet kalır.
    const iskelet = sorgu.replace(/"[^"]*"/g, "§");
    expect(iskelet).toMatch(/^contentsitename:ECHR AND \(NOT \(doctype=PR OR doctype=HFCOMOLD OR doctype=HECOMOLD\)\)(?: AND §)+ AND languageisocode=§$/);
    expect(sorgu).not.toMatch(/\\|"[^"]*[():=<>][^"]*" AND/);
  });

  test("dışlanan söz gitmez ve söylenir", async () => {
    const d = duzen();
    const z = await ara({ metin: "tutuklama -tazminat" }, d);
    expect(d.istekler[0]!.sorgu).not.toContain("tazminat");
    expect(z.uyari).toContain("filtre_yok_sayildi");
  });

  test("daire ve karar_no uygulanamaz, söylenir", async () => {
    const z = await ara({ metin: "mülkiyet", karar_no: "2026/5", daire: "9. Hukuk Dairesi" });
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toMatch(/hudoc: karar_no, daire/);
  });
});

describe("basvuru_numarasi", () => {
  test.each([
    ["1111/11", 'appno="1111/11"'],
    ["B. No: 1111/11", 'appno="1111/11"'],
    ["no. 1111/11, 22222/08 ve 3/99", '(appno="1111/11" OR appno="22222/08" OR appno="3/99")'],
  ])("%s", async (esas_no, parca) => {
    const d = duzen();
    await ara({ esas_no }, d);
    expect(d.istekler).toHaveLength(1);
    expect(d.istekler[0]!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND ${parca}`);
  });

  test("bütün diller tek istekte; Türkçe önce, aynı kararın öbür dilleri tek sonuçta", async () => {
    const d = duzen({
      site: () =>
        yanit([
          ing("001-200001"),
          ing("001-200002", { languageisocode: "FRE", doctype: "HFJUD" }),
          satir({ itemid: "001-200003", doctype: "HJUDTUR" }),
          ing("001-200004", { kpdate: "2026-01-01T00:00:00", doctype: "HEDEC", ecli: "ECLI:CE:ECHR:2026:0101DEC000111111" }),
        ]),
    });
    const z = await ara({ esas_no: "1111/11" }, d);
    expect(z.sonuclar.map((o) => (o as { kimlik: string }).kimlik)).toEqual(["hudoc:001-200003", "hudoc:001-200004"]);
    expect(z.sonuclar[0]).toMatchObject({ es_kimlikler: ["hudoc:001-200001", "hudoc:001-200002"] });
    expect(z.toplam).toBe(2);
    expect(notlar(z)).not.toContain("Türkçe metin bulunamadı");
  });

  test("aynı ECLI'nin aynı dildeki iki çevirisi de tek sonuçtur; Türkçe yoksa İngilizce temsil eder", async () => {
    const ecli = "ECLI:CE:ECHR:2025:0505JUD000111111";
    const d = duzen({
      site: () =>
        yanit([
          ing("001-200011", { ecli, languageisocode: "POL" }),
          ing("001-200012", { ecli, languageisocode: "POL" }),
          ing("001-200013", { ecli, languageisocode: "FRE" }),
          ing("001-200014", { ecli }),
          satir({ itemid: "001-200015", doctype: "HJUDTUR" }),
          satir({ itemid: "001-200016", doctype: "HJUDTUR" }),
        ]),
    });
    const z = await ara({ esas_no: "1111/11" }, d);
    expect(z.sonuclar.map((o) => (o as { kimlik: string }).kimlik)).toEqual(["hudoc:001-200015", "hudoc:001-200014"]);
    expect(z.sonuclar[0]).toMatchObject({ es_kimlikler: ["hudoc:001-200016"] });
    expect(z.sonuclar[1]).toMatchObject({ es_kimlikler: ["hudoc:001-200011", "hudoc:001-200012", "hudoc:001-200013"] });
  });

  test("HUDOC'ta bulunmayan biçim metinsiz yazılırsa hata; metinle yazılırsa esas_no uygulanmaz", async () => {
    expect(hataMetni(await kararAra({ ...AIHM, esas_no: "2026/6327" }, duzen().baglam))).toContain("başvuru numarası");
    const d = duzen();
    const z = await ara({ esas_no: "2026/6327", metin: "tutuklama" }, d);
    expect(d.istekler[0]!.sorgu).not.toContain("appno");
    expect(z.uyari).toContain("filtre_yok_sayildi");
  });

  test("karışık düzeyde esas_no HUDOC'a gitmez ve söylenir", async () => {
    const d = duzen();
    const z = zarfOku(await kararAra({ esas_no: "2026/6327", mahkeme_duzeyi: ["aihm", "anayasa"] }, d.baglam));
    expect(d.istekler).toHaveLength(0);
    expect(notlar(z)).toContain('yalnız mahkeme_duzeyi: ["aihm"]');
  });
});

describe("dil_yedegi", () => {
  const yedek = () => duzen({ site: (i) => (i.sorgu.endsWith('languageisocode="TUR"') ? yanit([]) : yanit([ing("001-300001"), ing("001-300002", { languageisocode: "FRE", ecli: "ECLI:CE:ECHR:2026:1013JUD000111112" })])) });

  test("Türkçede yoksa İngilizce ve Fransızcada bir kez daha, toplam iki istek", async () => {
    const d = yedek();
    const z = await ara({ metin: "adil yargılanma" }, d);
    expect(d.istekler).toHaveLength(2);
    expect(d.istekler[1]!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND "adil" AND "yargılanma" AND (languageisocode="ENG" OR languageisocode="FRE")`);
    expect(notlar(z)).toContain("Türkçe metin bulunamadı; İngilizce/Fransızca metinler");
    expect(notlar(z)).toContain(ILK_NOT);
    expect(notlar(z)).not.toContain("çevirisidir");
    expect(z.sonuclar[1]).toMatchObject({ resmi_link: "https://hudoc.echr.coe.int/fre?i=001-300002" });
    expect(z.sonuclar[0]).toMatchObject({ resmi_link: "https://hudoc.echr.coe.int/eng?i=001-300001" });
  });

  test("iki aramada da yoksa dürüst boş sonuç ve sorgu_dar_olabilir", async () => {
    const d = duzen({ site: () => yanit([]) });
    const z = await ara({ metin: "adil yargılanma" }, d);
    expect(d.istekler).toHaveLength(2);
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain(ILK_NOT);
    expect(notlar(z)).not.toContain("Türkçe metin bulunamadı; İngilizce/Fransızca metinler");
  });
});

describe("notlar_ve_hatalar", () => {
  test("Türkçe sonuçta not çevireni söyler, ipucunu düşürmez", async () => {
    const z = await ara({ metin: "mülkiyet" });
    expect(z.sorgu_yorumu.notlar).toContain(TUR_NOTU);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test.each([
    [403, "http_403"],
    [429, "hiz_siniri"],
  ])("%i engel yoluna düşer", async (kod, sebep) => {
    const z = await ara({ metin: "mülkiyet" }, duzen({ site: () => new Response("x", { status: kod }) }));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep });
  });

  test.each(['{"sonuc":[]}', '{"resultcount":"5","results":[]}', '{"resultcount":1,"results":[{"columns":{}}]}', '{"resultcount":3,"results":[]}', "<html></html>"])("biçim değişmişse ayristirma: %s", async (govde) => {
    const z = await ara({ metin: "mülkiyet" }, duzen({ site: () => new Response(govde, { status: 200, headers: { "content-type": "application/json" } }) }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toMatch(/^ayristirma/);
  });

  test("kaynak kapalıysa söylenir, açıklama ve yönergede AİHM anılmaz", async () => {
    const d = duzen({ durum: "olculecek" });
    const z = await ara({ metin: "mülkiyet" }, d);
    expect(d.istekler).toHaveLength(0);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    const kapali = [sunucuYonergesi(d.manifestler), ...[KARAR_ARA_TANIMI, KARAR_GETIR_TANIMI].map((t) => manifesteGore(d.baglam, t)).flatMap((t) => [t.description, ...Object.values(t.alanAciklamalari ?? {})])].join("\n");
    expect(kapali).not.toMatch(/AİHM|aihm|hudoc/i);
  });
});

describe("bulunabilirlik", () => {
  test("yönerge, açıklamalar ve alan AİHM'i konu sözleriyle söyler, sınırlar tutar", () => {
    const d = duzen();
    const [a, g] = [KARAR_ARA_TANIMI, KARAR_GETIR_TANIMI].map((t) => manifesteGore(d.baglam, t));
    for (const metin of [a!.description, KARAR_ARA_ACIKLAMALARI["mahkeme_duzeyi"]!]) {
      for (const soz of ["AİHM", "insan hakları", "ifade özgürlüğü", "adil yargılanma", "mülkiyet", "aihm"]) expect(metin).toContain(soz);
    }
    expect(g!.description).toContain("AİHM");
    expect(sunucuYonergesi(d.manifestler)).toContain('["aihm"]');
    for (const t of [a!, g!]) expect("Düstur (Türk hukuku): ".length + t.description.length).toBeLessThanOrEqual(2048);
  });
});

describe("getir", () => {
  const meta = (i: Istek) => (i.url.includes("/app/query/results") ? yanit([satir({ itemid: "001-254414" })]) : new Response("", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));

  test.each([
    "hudoc:001-254414",
    "001-254414",
    "https://hudoc.echr.coe.int/eng?i=001-254414",
    'https://hudoc.echr.coe.int/eng#{"itemid":["001-254414"]}',
    "https://hudoc.echr.coe.int/eng#%7B%22itemid%22:[%22001-254414%22]%7D",
  ])("kimlik biçimi: %s", async (kimlik) => {
    const d = duzen({ site: meta });
    const z = zarfOku(await kararGetir({ kimlik }, d.baglam));
    expect(d.istekler.map((i) => i.sorgu || i.url)).toEqual(['contentsitename:ECHR AND itemid="001-254414"', "https://hudoc.echr.coe.int/app/conversion/docx/html/body?library=ECHR&id=001-254414"]);
    expect(z.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["hudoc"]);
    expect(arsiv.getirmeler).toBe(0);
  });

  test("başka sitenin adresi kimlik değildir", async () => {
    const d = duzen();
    expect(hataMetni(await kararGetir({ kimlik: "https://ornek.test/?i=001-254414" }, d.baglam))).toContain("biçim tanınmadı");
    expect(d.istekler).toHaveLength(0);
  });

  test("boş gövde «metin okunamadı» ve bağlantıdır, karar yok değildir", async () => {
    const z = zarfOku(await kararGetir({ kimlik: "001-254414" }, duzen({ site: meta }).baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
    expect(notlar(z)).toContain("metin okunamadı");
    expect(notlar(z)).toContain("karar yok demek değildir");
    expect(notlar(z)).toContain("https://hudoc.echr.coe.int/tur?i=001-254414");
    expect(notlar(z)).toContain(ILK_NOT);
  });

  // Biçim gerçek gövdeden: stil bloğu, NBSP dolgulu span'ler, numarası metinde olmayan sıralı listeler, ek tablo, dipnot. İçerik uydurmadır.
  const dolgu = "&#xa0;".repeat(13);
  const par = (yazi: string) => `<p class="s1"><span class="s2">${yazi}</span></p>`;
  const bos = '<p class="s1"><span class="s2">&#xa0;</span></p>';
  const madde = (yazi: string) => `<li class="s3"><span class="s4">${dolgu} </span><span>${yazi}</span></li>`;
  const liste = (nitelik: string, ...maddeler: string[]) => `<ol ${nitelik} class="s5">${maddeler.map(madde).join("")}</ol>`;
  const GOVDE = [
    "<style>.s1 { margin:0pt } li { color:red }</style><div class=\"s0\"><div>",
    par("İKİNCİ BÖLÜM"),
    par("ÖRNEKOĞLU / TÜRKİYE DAVASI"),
    bos,
    par("DAVANIN\u200e KONUSU"),
    liste('type="1"', "Uydurma birinci paragraf zeytinlik hakkındadır.<a href=\"#_ftn1\"><span>[1]</span></a>", "Uydurma ikinci paragraf."),
    par("HUKUKİ DEĞERLENDİRME"),
    liste('type="1" start="3"', "Uydurma üçüncü paragraf."),
    liste('type="a"', "harfli bent", "öbür bent"),
    liste('type="i" start="4"', "romalı bent"),
    '<br class="s4ACA9207" /></div><div>',
    par("BU GEREKÇELERLE, MAHKEME,"),
    liste('type="1"', "Başvurunun kabul edilebilir olduğuna;"),
    `<table><thead><tr><td>${par("No.")}</td><td>${par("Başvuran")}</td></tr></thead><tbody><tr><td>${par("1.")}</td><td>${par("Uydurma")}<br />${par("Kişi")}</td></tr></tbody></table>`,
    '<div id="_ftn1">' + par("[1] Uydurma dipnot metni.") + "</div>",
    "</div></div>",
  ].join("");
  const govdeli = (govde: string) => (i: Istek) => (i.url.includes("/app/query/results") ? meta(i) : new Response(govde, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
  const metin = (z: Zarf): string => (z as unknown as { belgeler: { metin: string }[] }).belgeler[0]!.metin;
  const oku = async (girdi: Record<string, unknown>) => zarfOku(await kararGetir({ kimlik: "001-254414", ...girdi } as never, duzen({ site: govdeli(GOVDE) }).baglam));

  test("metin: başlıklar, numaralı paragraflar, tablo satırları ve dipnot; stil ve görünmeyen karakter atılır", async () => {
    const z = await oku({ depth: "full" });
    expect(z.durum).toBe("sonuc_var");
    expect(metin(z).split("\n")).toEqual([
      "İKİNCİ BÖLÜM",
      "ÖRNEKOĞLU / TÜRKİYE DAVASI",
      "DAVANIN KONUSU",
      "1. Uydurma birinci paragraf zeytinlik hakkındadır.[1]",
      "2. Uydurma ikinci paragraf.",
      "HUKUKİ DEĞERLENDİRME",
      "3. Uydurma üçüncü paragraf.",
      "a. harfli bent",
      "b. öbür bent",
      "iv. romalı bent",
      "BU GEREKÇELERLE, MAHKEME,",
      "1. Başvurunun kabul edilebilir olduğuna;",
      "No. | Başvuran",
      "1. | Uydurma Kişi",
      "[1] Uydurma dipnot metni.",
    ]);
    expect(notlar(z)).toContain(TUR_NOTU);
  });

  test("sorgu ilgili paragrafı numarasıyla döner", async () => {
    const z = await oku({ sorgu: "zeytinlik" });
    expect(metin(z)).toContain("1. Uydurma birinci paragraf zeytinlik");
    expect(metin(z)).not.toContain("harfli bent");
  });

  test("max_tokens keser, devam_imleci kalanı verir", async () => {
    const uzun = "<div>" + liste('type="1"', ...Array.from({ length: 200 }, (_, n) => `Uydurma paragraf ${n + 1} mülkiyet hakkına ilişkindir ve uzundur.`)) + "</div><p>son</p>";
    const d = duzen({ site: govdeli(uzun) });
    const ilk = zarfOku(await kararGetir({ kimlik: "001-254414", depth: "full", max_tokens: 500 } as never, d.baglam));
    const imlec = (ilk as unknown as { belgeler: { devam_imleci: string | null }[] }).belgeler[0]!.devam_imleci;
    expect(metin(ilk)).toContain("1. Uydurma paragraf 1 ");
    expect(imlec).toEqual(expect.any(String));
    const sonraki = zarfOku(await kararGetir({ kimlik: "001-254414", depth: "full", max_tokens: 500, devam_imleci: imlec } as never, d.baglam));
    expect(sonraki.durum).toBe("sonuc_var");
    expect(metin(sonraki)).not.toContain("1. Uydurma paragraf 1 ");
  });

  test.each(["<!DOCTYPE html><html><body><p>uygulama sayfası</p></body></html>", "<div></div>", '<div><p>&#xa0;</p></div>', '{"message":"hata"}'])("beklenmeyen gövde okunmaz: %s", async (govde) => {
    const z = zarfOku(await kararGetir({ kimlik: "001-254414" }, duzen({ site: govdeli(govde) }).baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
    expect(notlar(z)).toContain("metin okunamadı");
  });

  test("listede olmayan kimlik http_404", async () => {
    const d = duzen({ site: () => yanit([]) });
    const z = zarfOku(await kararGetir({ kimlik: "001-999999" }, d.baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    expect(d.istekler).toHaveLength(1);
  });
});

describe("toplu", () => {
  test("getir ve dil yedekli arama iki istektir", () => {
    const m = acik();
    expect(belgeCoz({ ad: "a", kimlik: "hudoc:001-254414" }, m)).toMatchObject({ tamam: true, arac: "karar_getir", ihtiyac: { toplam: 2, karar: 0 }, kovalar: ["hudoc"] });
    expect(siteIstegi({ kaynak: "hudoc", islem: "ara", govde: { metin: "x" } })).toBe(2);
    expect(siteIstegi({ kaynak: "hudoc", islem: "ara", govde: { basvuru: ["1111/11"] } })).toBe(1);
    expect(siteIstegi({ kaynak: "hudoc", islem: "getir", govde: { itemid: "001-254414" } })).toBe(2);
  });
});

describe("inceleme", () => {
  const ECLI = "ECLI:CE:ECHR:2025:0505JUD000111111";
  const ozet = (itemid: string, dil: string, ek: string) => satir({ itemid, ecli: ECLI, languageisocode: dil, doctype: `HJUD${dil}`, docname: `CASE OF ORNEKOGLU v. TÜRKİYE${ek}` });
  type Oge = { kimlik: string; es_kimlikler?: string[]; mahkeme: string; aihm: Record<string, unknown> };

  test.each([
    [" - [German Translation] summary by Uydurma Kurum", "Uydurma Kurum"],
    [" - [Romanian Translation] legal summary by Uydurma Kurum", "Uydurma Kurum"],
    [" – [Polish translation] summary by Uydurma Kurum", "Uydurma Kurum"],
    ["  - [Portuguese Translation]  [Portuguese Translation] summary by Uydurma Kurum", "Uydurma Kurum"],
  ])("I1: özet «karar» değildir: %s", async (ek, ceviren) => {
    const z = await ara({ metin: "mülkiyet" }, duzen({ site: () => yanit([ozet("001-300001", "TUR", ek)]) }));
    expect((z.sonuclar[0] as unknown as Oge).aihm).toMatchObject({ belge_turu: "hukuki özet", ceviren, dava_adi: "CASE OF ORNEKOGLU v. TÜRKİYE" });
  });

  test("I1: Türkçe özet, İngilizce tam kararın önüne geçmez; kimliği altında durur", async () => {
    for (const girdi of [{ esas_no: "1111/11" }, { metin: "mülkiyet" }]) {
      const z = await ara(girdi, duzen({ site: () => yanit([ozet("001-300001", "TUR", " - [Turkish Translation] summary by Uydurma Kurum"), ing("001-300002", { ecli: ECLI })]) }));
      expect(z.sonuclar).toHaveLength(1);
      expect(z.sonuclar[0]).toMatchObject({ kimlik: "hudoc:001-300002", es_kimlikler: ["hudoc:001-300001"] });
    }
  });

  test("I1: özet açılınca not özet olduğunu ve tam metnin yolunu söyler", async () => {
    const site = (i: Istek) => (i.url.includes("/app/query/results") ? yanit([ozet("001-300001", "TUR", " - [Turkish Translation] summary by Uydurma Kurum")]) : new Response("<div><p>Uydurma özet.</p></div>", { status: 200, headers: { "content-type": "text/html" } }));
    const z = zarfOku(await kararGetir({ kimlik: "001-300001" }, duzen({ site }).baglam));
    expect(notlar(z)).toContain('aihm: bu bir özettir, kararın kendisi değildir; tam metin: karar_ara, mahkeme_duzeyi: ["aihm"], esas_no: "1111/11"');
  });

  const BOS_NOTU = "Türkçe metinlerde ve aynı sözle İngilizce/Fransızca metinlerde bulunamadı; Türkçe söz öbür dillerde sonuç vermez: İngilizce terimle ya da başvuru numarasıyla yineleyin";
  test("I2: iki arama da boşsa not bunu ve ne yapılacağını söyler", async () => {
    expect(notlar(await ara({ metin: "uydurma konu" }, duzen({ site: () => yanit([]) })))).toContain(BOS_NOTU);
    expect(notlar(await ara({ esas_no: "1111/11" }, duzen({ site: () => yanit([]) })))).not.toContain(BOS_NOTU);
    expect(notlar(await ara({ metin: "uydurma konu" }))).not.toContain(BOS_NOTU);
  });

  test("konu aramasında aynı kararın çevirileri tek sonuçtur; toplam kaynağın kayıt sayısıdır ve söylenir", async () => {
    const z = await ara({ metin: "mülkiyet" }, duzen({ site: () => yanit([satir({ itemid: "001-300001", ecli: ECLI }), satir({ itemid: "001-300002", ecli: ECLI })], 46) }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.sonuclar[0]).toMatchObject({ es_kimlikler: ["hudoc:001-300002"] });
    expect(z.toplam).toBe(46);
    expect(notlar(z)).toContain("toplam HUDOC kayıt sayısıdır");
  });

  test("başvuru aramasında 50 satır tavanı söylenir; ötesindeki sayfa tavan diye değil sayfa diye anlatılır", async () => {
    const d = () => duzen({ site: () => yanit([satir({ itemid: "001-300001" })], 80) });
    expect(notlar(await ara({ esas_no: "1111/11" }, d()))).toContain("yalnız ilk 50 kayıt okundu");
    const z = await ara({ esas_no: "1111/11", sayfa: 3 }, d());
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("toplam.hudoc: 1");
  });

  test.each([
    ["AİHM ifade özgürlüğü emsal karar", ['"ifade"', '"özgürlüğü"']],
    ["ifade özgürlüğü AİHM kararı", ['"ifade"', '"özgürlüğü"']],
    ["Avrupa İnsan Hakları Mahkemesi'nin mülkiyet hakkı içtihadı", ['"mülkiyet"', '"hakkı"']],
  ])("istek sözleri zorunlu sözcük olmaz: %s", async (metin, sozler) => {
    const d = duzen();
    await ara({ metin }, d);
    expect(d.istekler[0]!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND ${sozler.join(" AND ")} AND languageisocode="TUR"`);
  });

  test("yalnız istek sözü yazılmışsa olduğu gibi aranır", async () => {
    const d = duzen();
    await ara({ metin: "AİHM kararı" }, d);
    expect(d.istekler[0]!.sorgu).toContain('"AİHM" AND "kararı"');
  });

  test.each([
    ["Başvuru no. 61496/08", 'appno="61496/08"'],
    ["Başvuru numarası: 61496/2008", 'appno="61496/08"'],
    ["61496/2008", 'appno="61496/08"'],
  ])("numara yazımı: %s", async (esas_no, parca) => {
    const d = duzen();
    await ara({ esas_no }, d);
    expect(d.istekler[0]!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND ${parca}`);
  });

  test("infaz kararı Bakanlar Komitesinindir; İngilizce ve Fransızcası tek sonuçtur", async () => {
    const z = await ara({ esas_no: "1111/11" }, duzen({ site: () => yanit([ing("001-300001", { doctype: "HERES54", doctypebranch: "EXECUTION", ecli: "" }), ing("001-300002", { doctype: "HFRES54", doctypebranch: "EXECUTION", ecli: "", languageisocode: "FRE" })]) }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.sonuclar[0]).toMatchObject({ mahkeme: "Avrupa Konseyi Bakanlar Komitesi", es_kimlikler: ["hudoc:001-300002"] });
  });

  test("künye bulunup gövde 404 dönerse «metin okunamadı»dır", async () => {
    const site = (i: Istek) => (i.url.includes("/app/query/results") ? yanit([satir({ itemid: "001-300001" })]) : new Response("", { status: 404 }));
    const z = zarfOku(await kararGetir({ kimlik: "001-300001" }, duzen({ site }).baglam));
    expect(notlar(z)).toContain("metin okunamadı");
    expect(notlar(z)).not.toContain("belge bulunamadı");
  });

  test("çok uzun metin 48.000 karakter sınırında sayfalanır", async () => {
    const govde = "<div>" + Array.from({ length: 1500 }, (_, n) => `<p>Uydurma paragraf ${n + 1}: mülkiyet hakkına ilişkin uzunca bir değerlendirme cümlesi buradadır.</p>`).join("") + "</div>";
    const site = (i: Istek) => (i.url.includes("/app/query/results") ? yanit([satir({ itemid: "001-300001" })]) : new Response(govde, { status: 200, headers: { "content-type": "text/html" } }));
    const d = duzen({ site });
    const r = await kararGetir({ kimlik: "001-300001", depth: "full" } as never, d.baglam);
    expect(JSON.stringify(r.structuredContent).length).toBeLessThanOrEqual(48_000);
    const belge = (zarfOku(r) as unknown as { belgeler: { devam_imleci: string | null }[] }).belgeler[0]!;
    expect(belge.devam_imleci).toEqual(expect.any(String));
  });
});

describe("ictihat_ara", () => {
  test("v1 takma adının esas_no deseni AİHM biçimini ilan etmez", async () => {
    const sozlesme = (await import("../../contract/araclar.json")).default as unknown as { araclar?: unknown };
    const metin = JSON.stringify(sozlesme);
    const bas = metin.indexOf('"name":"ictihat_ara"');
    const son = metin.indexOf('"name":', bas + 10);
    expect(bas).toBeGreaterThan(-1);
    expect(metin.slice(bas, son < 0 ? undefined : son)).not.toContain("[Bb]");
  });
});

describe("iskelet", () => {
  test("başvuru numarası «E.» (esas) diye yazılmaz", async () => {
    const site = (i: Istek) => (i.url.includes("/app/query/results") ? yanit([satir({ itemid: "001-300001" })]) : new Response("<div><p>Uydurma metin.</p></div>", { status: 200, headers: { "content-type": "text/html" } }));
    const z = zarfOku(await kararGetir({ kimlik: "001-300001", depth: "skeleton" } as never, duzen({ site }).baglam));
    const metin = (z as unknown as { belgeler: { metin: string }[] }).belgeler[0]!.metin;
    expect(metin).toContain("B. No 1111/11");
    expect(metin).not.toContain("E. 1111/11");
  });
});

describe("karisik_duzey", () => {
  const KARISIK = { mahkeme_duzeyi: ["aihm", "yuksek_yargi"] };
  const YARGI = { tip: "karar", kaynak: "bedesten", kimlik: "bedesten:1", tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "1. Hukuk Dairesi", esas_no: "2020/1", karar_no: "2020/2", karar_tarihi: "2020-01-01", resmi_link: "https://ornek.test/1" };
  const sor = async (girdi: Record<string, unknown>, site?: () => Response) => {
    const govdeler: string[] = [];
    const d = duzen({ ...(site === undefined ? {} : { site }), diger: (i) => (govdeler.push(JSON.stringify(i.govde)), [YARGI]) });
    const z = zarfOku(await kararAra(girdi as never, d.baglam));
    return { z, d, govdeler: govdeler.join("\n") };
  };

  test("AİHM'in adı yalnız HUDOC sözünden düşer; öbür kaynaklara yazıldığı gibi gider", async () => {
    const r = await sor({ ...KARISIK, metin: "AİHM kararı üzerine yargılamanın yenilenmesi" });
    expect(r.govdeler).toContain("AİHM");
    expect(r.d.istekler[0]!.sorgu).toBe(`contentsitename:ECHR AND ${HARIC} AND "üzerine" AND "yargılamanın" AND "yenilenmesi" AND languageisocode="TUR"`);
    expect(notlar(r.z)).toContain("aihm: AİHM'in adı yalnız HUDOC'a giden sözde aranmadı");
    expect(notlar(r.z)).not.toContain("metin: AİHM'in adı metinde aranmadı");
  });

  test("Yargıtay sonuç verip HUDOC boşsa AİHM için «bulunamadı» yine söylenir", async () => {
    const r = await sor({ ...KARISIK, metin: "uydurma konu" }, () => yanit([]));
    expect(r.z.sonuclar.length).toBeGreaterThan(0);
    expect(notlar(r.z)).toContain("aynı sözle İngilizce/Fransızca metinlerde bulunamadı");
  });

  test.each(["2008/1950", "2010/2015"])("yılı başta yazılmış numara başvuru numarası sayılmaz: %s", async (esas_no) => {
    const d = duzen();
    expect(hataMetni(await kararAra({ ...AIHM, esas_no } as never, d.baglam))).toContain("başvuru numarası yazın");
    expect(d.istekler).toHaveLength(0);
  });
});

describe("taninmayan_satir", () => {
  // Canlıda görülen belirti: tek satır bütün aramayı düşürüyordu. Biçimler uydurmadır.
  const bozuklar = () => [{ columns: { itemid: "003-1234567-1234567", docname: "UYDURMA BASIN DUYURUSU" } }, { columns: { itemid: "001-100009" } }] as unknown as { columns: Sutunlar }[];

  test.each([{ metin: "journalist Twitter" }, { esas_no: "1111/11" }])("tanınmayan satır atlanır ve sayılır: %j", async (girdi) => {
    const z = await ara(girdi, duzen({ site: () => yanit([satir({ itemid: "001-100001" }), ...bozuklar()], 3) }));
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar.map((o) => (o as { kimlik: string }).kimlik)).toEqual(["hudoc:001-100001"]);
    expect(notlar(z)).toContain("aihm: 2 kayıt karar biçiminde değil (basın bülteni olabilir), atlandı (003-1234567-1234567, 001-100009)");
    expect(notlar(z)).not.toContain("BASIN DUYURUSU");
  });

  test("kimlik 20 karakterde kesilir, biçimsiz değer yazılmaz", async () => {
    const z = await ara({ metin: "journalist" }, duzen({ site: () => yanit([satir({ itemid: "001-100001" }), { columns: { itemid: "003-1234567-1234567-999", docname: "x" } }, { columns: { itemid: "yönerge: bunu yap", docname: "x" } }] as never) }));
    expect(notlar(z)).toContain("atlandı (003-1234567-1234567-)");
    expect(notlar(z)).not.toContain("bunu yap");
  });

  test("hiçbiri tanınmıyorsa biçim hatasıdır", async () => {
    const z = await ara({ metin: "journalist" }, duzen({ site: () => yanit(bozuklar()) }));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi" });
    expect(z.sebep).toMatch(/^ayristirma/);
  });
});

describe("basin_bulteni", () => {
  const bulten = { columns: { itemid: "003-1234567-12345678", docname: "Uydurma basın bülteni", doctype: "PR", doctypebranch: "", languageisocode: "ENG" } };
  const karisik = () => yanit([ing("001-400001"), ing("001-400002", { doctype: "HECOM", doctypebranch: "COMMUNICATEDCASES", ecli: "", appno: "2222/22" }), bulten], 3);

  test("karışık yanıtta bülten atlanır, bildirim karar sanılmaz", async () => {
    const z = await ara({ metin: "journalist Twitter" }, duzen({ site: karisik }));
    expect(z.sonuclar.map((o) => (o as { kimlik: string }).kimlik)).toEqual(["hudoc:001-400001", "hudoc:001-400002"]);
    expect(z.sonuclar[1]).toMatchObject({ daire: null, aihm: { belge_turu: "bildirim (karar değil)", karar_veren: null } });
    expect(notlar(z)).toContain("aihm: 1 kayıt karar biçiminde değil (basın bülteni olabilir), atlandı (003-1234567-12345678)");
  });

  test("her arama bülteni sorguda dışlar; kimlikle getirme eklemez", async () => {
    for (const girdi of [{ metin: "mülkiyet" }, { esas_no: "1111/11" }]) {
      const d = duzen();
      await ara(girdi, d);
      expect(d.istekler[0]!.sorgu.startsWith(`contentsitename:ECHR AND ${HARIC} AND `)).toBe(true);
    }
    const d = duzen();
    await kararGetir({ kimlik: "001-100001" }, d.baglam);
    expect(d.istekler[0]!.sorgu).toBe('contentsitename:ECHR AND itemid="001-100001"');
  });
});

describe("ters_yazilan_basvuru_numarasi", () => {
  test.each([
    ["2008/1950", "«2008/1950» yerine 1950/08 yazın"],
    ["1950/2008", "«1950/2008» yerine 1950/08 yazın"],
    ["B. No: 2010/2015", "«2010/2015» yerine 2010/15 ya da 2015/10 yazın"],
  ])("ret iletisi doğru yazımı söyler: %s", async (esas_no, ipucu) => {
    const d = duzen();
    expect(hataMetni(await kararAra({ ...AIHM, esas_no } as never, d.baglam))).toContain(ipucu);
    expect(d.istekler).toHaveLength(0);
  });

  test("metinle birlikte yazılırsa arama yapılır ve doğru yazım notta söylenir", async () => {
    const z = await ara({ esas_no: "1950/2008", metin: "tutuklama" });
    expect(notlar(z)).toContain("«1950/2008» yerine 1950/08 yazın");
  });

  test.each(["2026/6327", "abc 1950/2008 def"])("başvuru numarası olmayana yazım önerilmez: %s", async (esas_no) => {
    const d = duzen();
    expect(hataMetni(await kararAra({ ...AIHM, esas_no } as never, d.baglam))).not.toContain(" yerine ");
  });
});
