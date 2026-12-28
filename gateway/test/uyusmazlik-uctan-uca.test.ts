// Uyuşmazlık Mahkemesi uçtan uca: araç → federasyon → GERÇEK uyarlayıcı → sahte `fetch`. Öbür kaynakların bekçi yanıtı ve arşiv kolu sahtedir: burada onlara NE GİTTİĞİ sınanır.
// Manifest gerçektir, yalnız `durum`, `metin` ve `hiz` burada yazılır: `metin` verilmezse açıktır (yayımlanan hâl), KAPALI `metin: "yok"`tur. Sayfa ve belge sentetiktir, numaralar uydurmadır; ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z as zod } from "zod";

import type { AracBaglami } from "../src/araclar/baglam";
import { kararAra, kararAraclariniKaydet, kararGetirAraci as kararGetir } from "../src/araclar/karar";
import { trKaynaginiOku } from "../src/araclar/kaynak";
import { ictihatAra, ictihatGetir, v1TakmaAdlariniKaydet } from "../src/araclar/v1-takma-adlar";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { yonlendirmeDetayi, type FederasyonManifestleri, type KararAraGirdisi } from "../src/federasyon";
import { saklananIstekMi } from "../src/kaynak-onbellek";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import type { CagriSonucu, TopluIs } from "../src/tipler";
import { ISTEK_PAYI } from "../src/toplu/pay";
import { topluYurut } from "../src/toplu/yurut";
import { sunucuYonergesi } from "../src/yonerge";
import { Zarf } from "../src/zarf";
import { pdfKur } from "./kaynak/pdf-kur";
import { bayt, bos, html, sahteAg } from "./kaynak/yardimci";

const arsiv = vi.hoisted(() => ({ aramalar: [] as { metin?: string; mahkeme_duzeyi?: string[] }[], getirmeler: 0 }));
vi.mock("../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<typeof import("../src/arsiv/karar-kolu")>()),
  arsivKararAra: async (_ab: unknown, g: { metin?: string }) => {
    arsiv.aramalar.push(g);
    return { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };
  },
  arsivdenKararGetir: async () => {
    arsiv.getirmeler += 1;
    return { durum: "yok", notlar: [] };
  },
}));

const SITE = "https://kararlar.uyusmazlik.gov.tr/";

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 25, 6, 5, 9);
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
}

const GIZLI = ["__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"].map((ad) => `<input type="hidden" name="${ad}" id="${ad}" value="x+/=" />`).join("");
/** `n` satırlık sayfa: esas `2026/<bas>`tan, karar ondan 100 eksiğinden geriye. */
function sayfa(n: number, bas: number): string {
  const satirlar = Array.from({ length: n }, (_, i) => `<tr><td>2026/${bas - i}</td><td>2026/${bas - 100 - i}</td><td>03/02/2026</td><td><a href='Uploads/2026-${bas - i}.pdf'>Görüntüle</a></td></tr>`).join("");
  return `<html><body><form method="post" action="./" id="form1">${GIZLI}<span id="lblSearchStatus">${n === 0 ? "Kayıt bulunamadı." : ""}</span>${n === 0 ? "" : `<table id="GridView1"><tr><th>Esas</th></tr>${satirlar}</table>`}</form></body></html>`;
}
/** Kod uydurmadır; satır, kararın her sayfasında yazandır. */
const KOD_SATIRI = "UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden aB3dE5f - gH/jK9m - nP+qR3s - tU5vW7= ile erişebilirsiniz.";
const BOLUMLER = ["I. DAVA KONUSU OLAY", "Davacı Uydurmaad Örneksoy tazminat istemiyle dava açmıştır.", "II. İNCELEME VE GEREKÇE", "Davanın çözümünde adli yargı görevlidir.", "III. HÜKÜM", "Başvurunun reddine KESİN OLARAK karar verildi."];
const kararPdf = (esas: string, kodSatiri = KOD_SATIRI): Uint8Array =>
  pdfKur([{ boy: [1200, 842], metin: [kodSatiri, "UYUŞMAZLIK MAHKEMESİ", `ESAS NO : ${esas}`, "KARAR NO : 2026/8478", "KARAR TR : 03/02/2026", "ÖZET: Tazminat davası.", "Davacı : A. B.", ...BOLUMLER].map((t, i) => [40, 800 - 20 * i, t] as const) }]);

function acik(durum = "aktif", metin: "yok" | null = null): Manifestler {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; hiz: object }> };
  Object.assign(m.kaynaklar["uyusmazlik"]!, { durum, metin, hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  return m as unknown as Manifestler;
}

type Istek = { yontem: string; url: string; form: Record<string, string> };
/** `aranan`: POST'a dönen sayfanın satır sayısı; `ilk`: onun ilk esas numarası (listeninki 950). `oburu`: uyuşmazlık dışındaki kaynakların yanıtı. `site`: verilirse listenin ve aramanın yanıtı. */
function duzen({
  durum = "aktif",
  metin = null,
  site,
  aranan = 3,
  ilk = 900,
  belge = () => bayt(kararPdf("2026/8510")),
  oburu = { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } },
}: { durum?: string; metin?: "yok" | null; site?: (yontem: string) => Response | Promise<Response>; aranan?: number; ilk?: number; belge?: () => Response; oburu?: CagriSonucu | ((i: CagriIstegi) => Promise<CagriSonucu>) } = {}) {
  const manifestler = acik(durum, metin);
  const istekler: Istek[] = [];
  /** Uyuşmazlık dışındaki kaynaklara giden çağrılar. */
  const oburleri: CagriIstegi[] = [];
  const ag = sahteAg(({ url, yontem, govde }) => {
    istekler.push({ yontem, url, form: govde === null ? {} : Object.fromEntries(new URLSearchParams(new TextDecoder().decode(govde))) });
    return url.endsWith(".pdf") ? belge() : site !== undefined ? site(yontem) : html(yontem === "GET" ? sayfa(20, 950) : sayfa(aranan, ilk));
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
        if (i.kaynak !== "uyusmazlik") {
          oburleri.push(i);
          return typeof oburu === "function" ? oburu(i) : oburu;
        }
        return (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: manifestler as unknown as CagirManifestleri, gunluk: () => undefined, kisaSure: i.kisa_sure === true })).sonuc;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: new SahteSaat(),
    arsiv: {},
  } as unknown as AracBaglami;
  return { baglam, istekler, oburleri, manifestler, depo };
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
const UYUSMAZLIK = { mahkeme_duzeyi: ["uyusmazlik"] };
/** Metin açıkken bu mahkemenin kararını taşıyan her yanıtta vardır. */
const AD_UYARISI = "ucuncu_kisi_adi_kalabilir";
const AD_NOTU = /^uyusmazlik: verilen metin .*yalnız bilinen sözcükler.*kişi adı burada aranamaz.*resmî bağlantıda$/;
/** Metin manifestte kapalıyken. */
const KAPALI = { metin: "yok" } as const;
const METIN_NOTU = "uyusmazlik: metin verilmiyor: bazı kararlarda kişi adı açık kalmış; resmî bağlantıdan açın";
const ESLESME_NOTU = /^uyusmazlik: arama kararın tam metninde yapılır.*nerede geçtiği.*görünmez/;

beforeEach(() => {
  arsiv.aramalar = [];
  arsiv.getirmeler = 0;
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("varsayilan_arama_uyusmazliga_gitmez", () => {
  const GIRDILER: KararAraGirdisi[] = [
    { metin: "görev uyuşmazlığı" },
    { metin: "görev, yargı yolu", alan: ["idare"] },
    { esas_no: "2026/8510" },
    { metin: "kira", daire: "Örnek Mahkemesi" },
    { metin: "kira", mahkeme_turu: ["Asliye Ticaret"] },
    { metin: "kira", sayfa: 2 },
    { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"] },
    { metin: "kira", bedesten_turler: ["YARGITAYKARARI"] },
  ];

  test.each(GIRDILER)("%j: plan, not ve uyarılar kaynak hiç yokmuş gibidir; siteye istek gitmez", async (girdi) => {
    const yoksa = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, unknown> };
    delete yoksa.kaynaklar["uyusmazlik"];
    const beklenen = yonlendirmeDetayi(girdi, yoksa as unknown as FederasyonManifestleri);
    for (const durum of ["aktif", "olculecek"]) expect(yonlendirmeDetayi(girdi, acik(durum) as unknown as FederasyonManifestleri), durum).toEqual(beklenen);

    const d = duzen();
    const z = zarfOku(await kararAra(girdi, d.baglam));
    expect(d.istekler).toEqual([]);
    expect(JSON.stringify(z)).not.toContain("uyusmazlik");
  });
});

describe("yalniz_uyusmazlik_istenince_arsive_ve_bedestene_gidilmez", () => {
  test("iki istek yalnız siteye gider; kararlar kimliği ve resmî bağlantısıyla döner", async () => {
    const d = duzen();
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", SITE], ["POST", SITE]]);
    expect(d.oburleri).toEqual([]);
    expect(arsiv.aramalar).toEqual([]);
    expect(z).toMatchObject({ durum: "sonuc_var", kaynak: "uyusmazlik", toplam: 3, kapsam_notu: null, uyari: [AD_UYARISI], agent_action_hint: "auto_proceed" });
    expect(z.sonuclar.map((s) => (s.tip === "karar" ? [s.kimlik, s.resmi_link] : []))[0]).toEqual(["uyusmazlik:2026-900:2026-800", `${SITE}Uploads/2026-900.pdf`]);
    expect(notlar(z)).toContain("ilk 20");
    expect(notlar(z)).not.toMatch(/arsiv|bedesten|sorgu_dili/);
  });

  test("dolu sayfa: toplam kesin sayı değildir", async () => {
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ aranan: 20 }).baglam));
    expect(z.sonuclar).toHaveLength(20);
    expect(z.uyari).toEqual(["sonuc_tavani_kesildi", AD_UYARISI]);
  });

  test("site aramayı uygulamayıp listeyi verdiyse kararlar bulunmuş gibi sunulmaz", async () => {
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ aranan: 20, ilk: 950 }).baglam));
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.uyari).toEqual(expect.arrayContaining(["ayristirma_kaymasi_olasi", "filtre_yok_sayildi"]));
    expect(notlar(z)).toContain("site aramayı uygulamamış olabilir; bunlar son 20 karar");
    expect(notlar(z)).toContain("sözünüz hemen her kararda geçiyor"); // aynı liste doğru sonuç da olabilir
    expect(notlar(z)).toContain("ayırt edici söz ekleyin");
    // Uygulandıysa not düşmez.
    expect(notlar(zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ aranan: 20 }).baglam)))).not.toContain("uygulamamış");
  });

  test("sonuç yoksa «yok» der; sözcükleri kapı ayırdıysa sorgunun dar olabileceğini de", async () => {
    const tek = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ aranan: 0 }).baglam));
    expect(tek).toMatchObject({ durum: "sonuc_yok", uyari: [] });
    const cok = zarfOku(await kararAra({ metin: "görev yargı", ...UYUSMAZLIK }, duzen({ aranan: 0 }).baglam));
    expect(cok).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
  });

  test("alan yazılsa da aranır: bu mahkemenin alanı yoktur", async () => {
    const d = duzen();
    const z = zarfOku(await kararAra({ metin: "görev", alan: ["ceza"], ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler).toHaveLength(2);
    expect(z).toMatchObject({ durum: "sonuc_var", kapsam_notu: null, uyari: [AD_UYARISI] });
  });

  test("kaynak kapalıyken istek gitmez ve yokluk söylenmez", async () => {
    const d = duzen({ durum: "olculecek" });
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler).toEqual([]);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kamuya_acik_kaynak_yok" });
    expect(notlar(z)).toContain("kapsam_disi: uyusmazlik (olculecek)");
  });
});

// Ajan kapalı kaynağa gönderilmez: metinler manifestteki duruma göre kurulur, kaynağı açan ya da kapatan yalnız `durum`u değiştirir.
describe("araç metinleri ve yönerge kaynağın durumunu izler", () => {
  type Tanim = { description: string; inputSchema: zod.ZodType };
  const alanlari = (t: Tanim) => (zod.toJSONSchema(t.inputSchema) as { properties: Record<string, { description: string }> }).properties;
  const kayitlar = (durum: string, metin: "yok" | null = null): Map<string, Tanim> => {
    const tanimlar = new Map<string, Tanim>();
    for (const kaydet of [kararAraclariniKaydet, v1TakmaAdlariniKaydet]) kaydet({ registerTool: (ad: string, t: Tanim) => void tanimlar.set(ad, t) } as never, duzen({ durum, metin }).baglam);
    return tanimlar;
  };
  const metinler = (durum: string, metin: "yok" | null = null): Record<"arama" | "duzey" | "kimlik" | "yonerge" | "hepsi", string> => {
    const tanimlar = kayitlar(durum, metin);
    const [ara, getir] = [tanimlar.get("karar_ara")!, tanimlar.get("karar_getir")!];
    const yonerge = sunucuYonergesi(acik(durum, metin));
    for (const m of [ara.description, getir.description]) expect(m.length).toBeLessThanOrEqual(2_048);
    expect(yonerge.length).toBeLessThanOrEqual(2_400); // sınırı ve kuyruğu: yonerge.test.ts
    const alanlar = [ara, getir].flatMap((t) => Object.values(alanlari(t)).map((a) => a.description));
    return { arama: ara.description, duzey: alanlari(ara)["mahkeme_duzeyi"]!.description, kimlik: alanlari(getir)["kimlik"]!.description, yonerge, hepsi: [ara.description, getir.description, yonerge, ...alanlar].join("\n") };
  };

  test("etkinken düzeyi, kimliği ve yönergesi yazar", () => {
    const m = metinler("aktif");
    expect(m.arama).toContain("istinaf, ilk derece, AYM ve Uyuşmazlık Mahkemesi mahkeme_duzeyi ile istenir. ");
    expect(m.duzey).toContain("istinaf, ilk_derece ve anayasa istenirse aranır, uyusmazlik (Uyuşmazlık Mahkemesi) de. ");
    expect(m.kimlik).toContain("aym:<NormDenetimi|BireyselBasvuru>:<uuid>, uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>] ya da korpus:");
    expect(m.yonerge).toContain('mahkeme_duzeyi:["istinaf"],["ilk_derece"], ["anayasa"] ya da ["uyusmazlik"]. Metni');
  });

  test("v1 takma adları karar_getir'in alan açıklamalarını aynen taşır, kaynağın her hâlinde", () => {
    for (const [durum, metin] of [["aktif", null], ["aktif", "yok"], ["olculecek", "yok"]] as const) {
      const tanimlar = kayitlar(durum, metin);
      const aciklamalari = (ad: string) => Object.entries(alanlari(tanimlar.get(ad)!)).map(([alan, a]) => [alan, a.description]);
      for (const ad of ["ictihat_getir", "aym_getir"]) {
        expect(aciklamalari(ad), `${ad} ${durum}`).toEqual(aciklamalari("karar_getir"));
        expect(JSON.stringify(aciklamalari(ad)).includes("uyusmazlik:"), `${ad} ${durum}`).toBe(durum === "aktif");
      }
    }
  });

  test("metin kapalıyken düzeyi yine yazar, metnin verilmediğini söyler", () => {
    const m = metinler("aktif", "yok");
    expect(m.arama).toBe(metinler("aktif").arama);
    expect(m.duzey).toContain("istinaf, ilk_derece ve anayasa istenirse aranır, uyusmazlik (Uyuşmazlık Mahkemesi; metni verilmez) de. ");
    expect(m.kimlik).toContain("aym:<NormDenetimi|BireyselBasvuru>:<uuid>, uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>] (yalnız künye) ya da korpus:");
    expect(m.yonerge).toBe(metinler("aktif").yonerge); // 2.048 karakter sınırında yer yok; alanın açıklaması ve yanıtın notu söyler
  });

  test.each(["yok", null] as const)("etkin değilken hiçbiri anmaz, cümleler tam kalır (metin: %s)", (metin) => {
    const m = metinler("olculecek", metin);
    expect(m.hepsi).not.toMatch(/uyu[sş]mazl[iı]k/iu);
    expect(m.arama).toContain("istinaf, ilk derece ve AYM mahkeme_duzeyi ile istenir. ");
    expect(m.duzey).toContain("istinaf, ilk_derece ve anayasa istenirse aranır. ");
    expect(m.kimlik).toContain("aym:<NormDenetimi|BireyselBasvuru>:<uuid> ya da korpus:");
    expect(m.yonerge).toContain('mahkeme_duzeyi:["istinaf"],["ilk_derece"] ya da ["anayasa"]. Metni');
  });
});

// Pay sayacı siteye giden gerçek istekle karşılaştırılır: sayaç günlük satırındadır, istekler sahte `fetch`indir.
describe("toplu_sorgu: pay, siteye giden istek sayısıdır", () => {
  const kos = async (d: ReturnType<typeof duzen>, g: Parameters<typeof topluYurut>[1]) => {
    const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const z = Zarf.parse(await topluYurut(d.baglam, g));
    const satir = gunluk.mock.calls.map(([s]) => JSON.parse(String(s)) as { olay?: string; istek?: number }).find((s) => s.olay === "toplu")!;
    return { z, sayilan: satir.istek, isi: (ad: string) => (z.sonuclar as TopluIs[]).find((s) => s.ad === ad) };
  };
  const ara = (ad: string, metin: string) => ({ ad, arac: "karar_ara" as const, girdi: { metin, ...UYUSMAZLIK } });

  test("kimlikle belge bir, arama iki istektir; ikisi de sonuç verir", async () => {
    const d = duzen({ belge: () => bayt(kararPdf("2026/510")) });
    const { z, sayilan, isi } = await kos(d, { belgeler: [{ ad: "k", kimlik: "uyusmazlik:2026-510", sorgu: "tazminat davası" }], aramalar: [ara("a", "görev")] });
    expect(isi("k")).toMatchObject({ kosu: "tam" });
    expect(z.belgeler[0]!.metin).toContain("Tazminat davası.");
    expect(isi("a")).toMatchObject({ kosu: "tam", toplam: 3, kayitlar: expect.arrayContaining([expect.objectContaining({ kimlik: "uyusmazlik:2026-900:2026-800" })]) });
    expect(z.kalanlar).toBeNull();
    // Ad uyarısının notu çağrının notlarında bir kezdir, satırlarda değildir; Reklam Kurulu'nun notu karışmaz.
    expect(z.uyari).toContain(AD_UYARISI);
    expect(z.sorgu_yorumu.notlar.filter((n) => AD_NOTU.test(n))).toHaveLength(1);
    expect(JSON.stringify([isi("k"), isi("a")])).not.toContain("kapı ad gizlemez");
    expect(notlar(z)).not.toContain("reklam:");
    expect(d.istekler.map((i) => [i.yontem, i.url]).sort()).toEqual([["GET", SITE], ["GET", `${SITE}Uploads/2026-510.pdf`], ["POST", SITE]]);
    expect(d.oburleri).toEqual([]); // Bedesten'e gidilmez
    expect(sayilan).toBe(d.istekler.length);
  });

  test("altı arama payı doldurur: yedincisi siteye gitmez, kalanlardadır", async () => {
    const d = duzen();
    const { z, sayilan, isi } = await kos(d, { aramalar: ["görev", "yargı", "ihale", "kamulaştırma", "imar", "trafik", "disiplin"].map((metin, i) => ara(`a${i + 1}`, metin)) });
    expect(d.istekler).toHaveLength(ISTEK_PAYI);
    expect(sayilan).toBe(ISTEK_PAYI);
    expect(isi("a6")).toMatchObject({ kosu: "tam" });
    expect(z.kalanlar).toMatchObject({ aramalar: [{ ad: "a7" }] });
  });
});

describe("öbür kollara giden metin değişmez", () => {
  test.each(["görev yargı yolu", 'adli yargı, "idari yargı"', "kira - tahliye", "m.347 uyarlama", "görev -vergi"])("%s", async (metin) => {
    const calistir = async (duzeyler: string[]) => {
      arsiv.aramalar = [];
      const d = duzen();
      zarfOku(await kararAra({ metin, mahkeme_duzeyi: duzeyler }, d.baglam));
      return { d, arsivMetni: arsiv.aramalar.map((a) => a.metin), oburleri: d.oburleri.map((c) => `${c.kaynak} ${JSON.stringify(c.govde)}`).sort() }; // eşzamanlı çağrıların sırası belirsizdir
    };
    const tek = await calistir(["yuksek_yargi", "anayasa"]);
    const birlikte = await calistir(["yuksek_yargi", "anayasa", "uyusmazlik"]);
    expect(tek.oburleri.length).toBeGreaterThan(2);
    expect(birlikte.oburleri).toEqual(tek.oburleri);
    expect(birlikte.arsivMetni).toEqual(tek.arsivMetni);
    expect(birlikte.arsivMetni).toHaveLength(1);
    expect(birlikte.d.istekler).toHaveLength(2);
  });
});

describe("sitenin aradığı metin: her öge virgülle ayrılır", () => {
  const giden = async (metin: string) => {
    const d = duzen();
    const z = zarfOku(await kararAra({ metin, ...UYUSMAZLIK }, d.baglam));
    return { metin: d.istekler[1]!.form["txtSearch"], z };
  };

  test.each([
    ["görev", "görev"],
    ["görev yargı yolu", "görev, yargı, yolu"],
    ['"yargı yolu" kamulaştırma', "yargı yolu, kamulaştırma"],
    ["“yargı yolu” kamulaştırma", "yargı yolu, kamulaştırma"],
    ["görev, yargı", "görev, yargı"],
    ["görev,yargı,,", "görev, yargı"],
    ['"adli, idari" görev', "adli, idari, görev"],
    ['"" görev', "görev"],
    ["+görev (yargı) - yolu.", "görev, yargı, yolu"],
    ["görev görev yargı", "görev, yargı"],
    ["2942 sayılı m.10 2021/6946", "2942, sayılı, m.10, 2021/6946"],
    // `/` ve `|` ile bitişik yazılan sözler ayrılır; tireli söz, numara, madde ve tek harfli kısaltma bölünmez.
    ["kira/tahliye", "kira, tahliye"],
    ["kira|tahliye görev;yargı", "kira, tahliye, görev, yargı"],
    ["Bağ-Kur", "Bağ-Kur"],
    ["Bağ-Kur/SSK adli–idari", "Bağ-Kur, SSK, adli–idari"],
    ["E. 2026/8510, K. 2026/8478", "E, 2026/8510, K, 2026/8478"],
    ["E.2026/8510", "E.2026/8510"],
    ["görev(yargı)", "görev, yargı"],
    ["TBK/344 657/DMK", "TBK, 344, 657, DMK"],
    ["4/B 4/1-a e-ticaret", "4/B, 4/1-a, e-ticaret"],
    ['"adli/idari yargı"', "adli/idari yargı"],
  ])("%s → %s", async (metin, beklenen) => {
    const { metin: sorgu, z } = await giden(metin);
    expect(sorgu).toBe(beklenen);
    // Yazdığından başka bir şey gittiyse ajan görür.
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("sorgu_dili:"))).toEqual(beklenen === metin ? [] : [`sorgu_dili: uyusmazlik kaynağına giden ifade: ${beklenen}`]);
  });

  test("harfi ve işareti ayrı kodlanmış metin (NFD) birleştirilir, bu fark ajana değişiklik diye yazılmaz", async () => {
    const { metin: sorgu, z } = await giden("mülkü".normalize("NFD"));
    expect(sorgu).toBe("mülkü".normalize("NFC"));
    expect(notlar(z)).not.toContain("sorgu_dili");
  });

  test("bitişik yazılıp ayrılan sözler de sorguyu daraltır", async () => {
    const z = zarfOku(await kararAra({ metin: "kira/tahliye", ...UYUSMAZLIK }, duzen({ aranan: 0 }).baglam));
    expect(z).toMatchObject({ durum: "sonuc_yok", uyari: ["sorgu_dar_olabilir"] });
  });

  test.each(['""', ",,,", "- . !", '" , "'])("aranacak sözcüğü olmayan metin (%s) girdi hatasıdır, istek gitmez", async (metin) => {
    const d = duzen();
    expect(hataMetni(await kararAra({ metin, ...UYUSMAZLIK }, d.baglam))).toContain("harf ya da rakam");
    expect(d.istekler).toEqual([]);
  });

  test("255 karakteri aşan metin sessizce kesilmez: düşen terimlerin sayısı yazılır", async () => {
    const metin = Array.from({ length: 83 }, (_, i) => String(10 + i)).join(" "); // 248 karakter; virgüllerle 330
    const { metin: sorgu, z } = await giden(metin);
    const kalan = sorgu!.split(", ");
    expect(sorgu!.length).toBeLessThanOrEqual(255);
    expect(sorgu!.length).toBeGreaterThan(250);
    expect(kalan).toEqual(metin.split(" ").slice(0, kalan.length));
    expect(notlar(z)).toContain(`uyusmazlik karakter sınırı: sondan ${83 - kalan.length} terim gönderilmedi`);
  });

  test("dışlama gönderilmez; sonuçta geçebileceği söylenir", async () => {
    const { metin: sorgu, z } = await giden("görev -vergi");
    expect(sorgu).toBe("görev");
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toContain("uyusmazlik dışlamayı (-) uygulayamaz");
  });
});

describe("numara araması", () => {
  test("esas numarası kendi kapsamında aranır; yalnız o karar döner", async () => {
    const d = duzen();
    const z = zarfOku(await kararAra({ esas_no: "2026/0899", ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler[1]!.form).toMatchObject({ txtSearch: "2026/899", rblSearchScope: "EsasNo" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [AD_UYARISI], sonuclar: [{ kimlik: "uyusmazlik:2026-899:2026-799" }] });
  });

  test("tek istekte tek alan aranır: gönderilmeyen alan söylenir", async () => {
    const d = duzen({ aranan: 20 });
    const z = zarfOku(await kararAra({ metin: "görev", esas_no: "2026/899", karar_no: "2026/799", ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler[1]!.form).toMatchObject({ txtSearch: "2026/899", rblSearchScope: "EsasNo" });
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toContain("yok_sayilan_filtre: uyusmazlik: karar_no, metin");

    const k = duzen({ aranan: 20 });
    const y = zarfOku(await kararAra({ metin: "görev", karar_no: "2026/799", ...UYUSMAZLIK }, k.baglam));
    expect(k.istekler[1]!.form).toMatchObject({ txtSearch: "2026/799", rblSearchScope: "KararNo" });
    expect(notlar(y)).toContain("yok_sayilan_filtre: uyusmazlik: metin");
  });
});

describe("site süresinde yanıt vermezse", () => {
  const asili = (): never => {
    throw new DOMException("süre", "TimeoutError");
  };
  const YAVAS = "uyusmazlik: site yavaş, arama süresinde bitmedi; kaydın olmadığını göstermez, biraz sonra yeniden deneyin";

  test("sözle aramada ne yapılacağı yazar; yeni istek atılmaz", async () => {
    const d = duzen({ site: asili });
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi", sonuclar: [], toplam: null });
    expect(notlar(z)).toContain(`${YAVAS} (daha dar bir sözle). Esas numarası belliyse aramadan açın: karar_getir, kimlik: "uyusmazlik:<esas yılı>-<esas no>". Sitenin kendi araması: ${SITE}`);
    expect(d.istekler).toHaveLength(1);
  });

  test("numarayla aramada «daha dar bir sözle» denmez; metin kapalıyken aramasız açma önerilmez", async () => {
    const numarali = notlar(zarfOku(await kararAra({ esas_no: "2026/899", ...UYUSMAZLIK }, duzen({ site: asili }).baglam)));
    expect(numarali).toContain(`${YAVAS}. Esas numarası belliyse aramadan açın: karar_getir, kimlik: "uyusmazlik:2026-899". Sitenin kendi araması: ${SITE}`);
    expect(numarali).not.toContain("daha dar");
    const kapali = notlar(zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ site: asili, ...KAPALI }).baglam)));
    expect(kapali).toContain(`${YAVAS} (daha dar bir sözle). Sitenin kendi araması: ${SITE}`);
    expect(kapali).not.toContain("aramadan açın");
  });

  test("iki numara da yazıldıysa saklı künye yaşıyla verilir; canlı istendiyse verilmez", async () => {
    const d = duzen();
    await kararAra({ esas_no: "2026/899", ...UYUSMAZLIK }, d.baglam);
    const e = duzen({ site: asili });
    for (const [k, v] of d.depo) e.depo.set(k, v);
    const girdi = { esas_no: "2026/0899", karar_no: "2026/799", ...UYUSMAZLIK };
    const z = zarfOku(await kararAra(girdi, e.baglam));
    expect(z).toMatchObject({ durum: "sonuc_var", sebep: null, toplam: 1, sonuclar: [{ kimlik: "uyusmazlik:2026-899:2026-799" }], agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toEqual(expect.arrayContaining(["bayat_veri", AD_UYARISI]));
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "uyusmazlik", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null }]);
    expect(notlar(z)).toContain('karar_getir, kimlik: "uyusmazlik:2026-899"');
    expect(notlar(z)).toContain("uyusmazlik:2026-899:2026-799 künyesi depodandır: siteden en çok 30 gün önce alındı, bu çağrıda doğrulanmadı");
    expect(e.istekler).toHaveLength(1);

    for (const g of [{ ...girdi, nereden: "canli" }, { ...girdi, karar_no: "2026/798" }, { esas_no: "2026/899", ...UYUSMAZLIK }] as KararAraGirdisi[]) {
      const y = zarfOku(await kararAra(g, e.baglam));
      expect([y.durum, y.sonuclar], JSON.stringify(g)).toEqual(["kaynak_erisilemedi", []]);
      expect(notlar(y)).toContain(YAVAS);
      expect(notlar(y)).not.toContain("depodandır");
    }
  });

  test("öbür mahkemelerle birlikte de söylenir; başka hatada söylenmez", async () => {
    const z = zarfOku(await kararAra({ metin: "görev", mahkeme_duzeyi: ["yuksek_yargi", "uyusmazlik"] }, duzen({ site: asili }).baglam));
    expect(notlar(z)).toContain(YAVAS);
    expect(notlar(zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ site: () => bos(404) }).baglam)))).not.toContain(YAVAS);
  });

  test("belge gelmediyse yeniden denemesi söylenir", async () => {
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: asili }).baglam));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(notlar(z)).toContain("uyusmazlik: site yavaş, süresinde yanıt vermedi; kaydın olmadığını göstermez, biraz sonra yeniden deneyin");
  });
});

// Araç bütçesi (50 sn) ve istek sınırları gerçek zamanlayıcılarla çalışır; hepsi sahte saate bağlanır.
const gercekSetImmediate = setImmediate;
describe("yavaş arama öbür mahkemenin sonucunu götürmez", () => {
  const BEDESTEN_KARARI = { tip: "karar", kaynak: "bedesten", kimlik: "bedesten:B1", tur: "YARGITAYKARARI", mahkeme: "Örnek Yargıtay Dairesi", esas_no: "2026/1", karar_no: "2026/2", karar_tarihi: "2026-09-01", resmi_link: "https://ornek.test/b1" };

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 15, 0, 0) });
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const k = new AbortController();
      setTimeout(() => k.abort(new DOMException("süre", "TimeoutError")), ms);
      return k.signal;
    });
  });
  afterEach(() => void vi.useRealTimers());

  const sahteZamanSaati: Saat = {
    simdi: () => Date.now(),
    bekle: (ms, iptal) =>
      new Promise((coz) => {
        const t = setTimeout(coz, ms);
        iptal?.addEventListener("abort", () => (clearTimeout(t), coz()), { once: true });
      }),
  };

  /** Saat birer saniye ilerler; önbellek anahtarının özeti (`crypto.subtle`) gerçek zamanda biter, saat onu beklemeden atlarsa istek geç ya da hiç gitmemiş görünür. */
  const birDakika = async (): Promise<void> => {
    for (let sn = 0; sn < 60; sn++) {
      await vi.advanceTimersByTimeAsync(1_000);
      for (let i = 0; i < 3; i++) await crypto.subtle.digest("SHA-256", new Uint8Array(1));
      await new Promise((coz) => void gercekSetImmediate(coz));
    }
  };

  // Toplu çağrıda belgeler bütün aramalar bitince başlar ve işler 45 sn'de kesilir: uzun arama belgenin süresini yerdi.
  test("toplu_sorgu: yanıtsız arama 20 sn'de bırakılır, birlikte istenen belge süresine sığar", async () => {
    const bas = Date.now();
    let belgeGidisi = Number.NaN;
    const d = duzen({
      site: (yontem) => (yontem === "GET" ? new Promise<Response>((coz) => void setTimeout(() => coz(html(sayfa(20, 950))), 8_000)) : new Promise<Response>(() => undefined)),
      oburu: async () => {
        belgeGidisi = (Date.now() - bas) / 1000;
        await sahteZamanSaati.bekle(6_000);
        return { tamam: true, veri: { kaynak: "bedesten", kimlik: "bedesten:1", baslik: "Karar", metin: "Örnek metin.", uyarilar: [], resmi_link: "https://ornek.test/1", alinma_zamani: "2026-12-28T15:00:00+03:00" } };
      },
    });
    (d.baglam as unknown as { saat: Saat }).saat = sahteZamanSaati;
    const bekleyen = topluYurut(d.baglam, { aramalar: [{ ad: "u", arac: "karar_ara", girdi: { metin: "görev", ...UYUSMAZLIK } }], belgeler: [{ ad: "b", kimlik: "bedesten:1" }] });
    await vi.dynamicImportSettled();
    await birDakika();
    const z = Zarf.parse(await bekleyen);
    expect(belgeGidisi).toBe(28); // form 8 sn, arama 20 sn
    expect(JSON.stringify(z)).not.toContain("süre bitti");
  });

  /** Form sayfası hemen gelir, arama `sn` saniye sürer (`null`: hiç yanıtlanmaz). */
  async function sor(sn: number | null): Promise<{ z: Zarf; gecen: number }> {
    const d = duzen({
      site: (yontem) => (yontem === "GET" ? html(sayfa(20, 950)) : new Promise<Response>((coz) => void (sn !== null && setTimeout(() => coz(html(sayfa(3, 900))), sn * 1000)))),
      oburu: { tamam: true, veri: { ogeler: [BEDESTEN_KARARI], toplam: 1, uyarilar: [] } },
    });
    (d.baglam as unknown as { saat: Saat }).saat = sahteZamanSaati;
    const bas = Date.now();
    let gecen = Number.NaN;
    const bekleyen = kararAra({ metin: "görev", mahkeme_duzeyi: ["yuksek_yargi", "uyusmazlik"] }, d.baglam).then((y) => {
      gecen = (Date.now() - bas) / 1000;
      return y;
    });
    await vi.dynamicImportSettled();
    await birDakika();
    return { z: zarfOku(await bekleyen), gecen };
  }

  test("30 sn süren arama: iki mahkemenin kararı da gelir", async () => {
    const { z, gecen } = await sor(30);
    expect(z.sonuclar.map((s) => (s.tip === "karar" ? s.kaynak : ""))).toEqual(expect.arrayContaining(["bedesten", "uyusmazlik"]));
    expect(gecen).toBeLessThan(40);
  });

  test("hiç yanıtlanmayan arama istek sınırında düşer, araç bütçesine varmaz; öbür sonuç durur", async () => {
    const { z, gecen } = await sor(null);
    expect(z.sonuclar.map((s) => (s.tip === "karar" ? s.kimlik : ""))).toEqual(["bedesten:B1"]);
    expect(z.kaynaklar_durumu).toContainEqual({ kaynak: "uyusmazlik", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null });
    expect(notlar(z)).toContain("uyusmazlik: site yavaş, arama süresinde bitmedi");
    expect(notlar(z)).not.toContain("arac_butcesi");
    expect(gecen).toBeGreaterThanOrEqual(35);
    expect(gecen).toBeLessThan(41);
  });
});

describe("uygulanamayan_suzgec_soylenir", () => {
  test("tarih ve daire gönderilmez, istek yine atılır", async () => {
    const d = duzen();
    const z = zarfOku(await kararAra({ metin: "görev", daire: "Hukuk Bölümü", tarih_bas: "2026-01-01", tarih_bit: "2026-12-31", ...UYUSMAZLIK }, d.baglam));
    expect(d.istekler).toHaveLength(2);
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toContain("yok_sayilan_filtre: uyusmazlik: daire, tarih");
  });

  test("ikinci sayfa: yalnız bu mahkeme istendiyse girdi hatası, başkasıyla birlikteyse öbürü aranır ve söylenir", async () => {
    const d = duzen();
    expect(hataMetni(await kararAra({ metin: "görev", sayfa: 2, ...UYUSMAZLIK }, d.baglam))).toContain("sayfa");
    expect(d.istekler).toEqual([]);

    const z = zarfOku(await kararAra({ metin: "görev", sayfa: 2, mahkeme_duzeyi: ["yuksek_yargi", "uyusmazlik"] }, d.baglam));
    expect(d.istekler).toEqual([]);
    expect(new Set(d.oburleri.map((c) => c.kaynak))).toEqual(new Set(["bedesten"]));
    expect(notlar(z)).toMatch(/uyusmazlik.*sayfa/);
  });
});

// Uyuşmazlık kararı Yargıtay ya da Danıştay kararı değildir: sayfada bulunması, istinaf kararlarının öne geçtiğini söyleyen notu gizlemez.
test("yüksek yargı kararı gelmediyse sıralama notu düşer", async () => {
  const istinaf = { tip: "karar", kaynak: "bedesten", kimlik: "bedesten:B1", tur: "ISTINAFHUKUK", mahkeme: "Örnek Bölge Adliye Mahkemesi 1. Hukuk Dairesi", esas_no: "2026/1", karar_no: "2026/2", karar_tarihi: "2026-09-01", resmi_link: "https://ornek.test/b1" };
  const d = duzen({ oburu: { tamam: true, veri: { ogeler: [istinaf], toplam: 500, uyarilar: [] } } });
  const z = zarfOku(await kararAra({ metin: '"görev uyuşmazlığı"', mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "uyusmazlik"] }, d.baglam));
  expect(z.sonuclar.length).toBe(4);
  expect(notlar(z)).toContain("siralama:");
});

describe("karar_getir_uyusmazlik_kimligi", () => {
  test.each(["uyusmazlik:2026-8510", "uyusmazlik:2026/8510", "uyusmazlik:2026-08510", "uyusmazlik:2026-8510:2026-8478", "uyusmazlik:2026/8510:2026/08478"])("%s: tek istek; metin ve künye belgeden, arşive bakılmaz", async (kimlik) => {
    const d = duzen();
    const z = zarfOku(await kararGetir({ kimlik, depth: "full" }, d.baglam));
    expect(d.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `${SITE}Uploads/2026-8510.pdf`]]);
    expect(arsiv.getirmeler).toBe(0);
    expect(z).toMatchObject({ durum: "sonuc_var", uyari: [AD_UYARISI], belgeler: [{ kunye: { kimlik: "uyusmazlik:2026-8510:2026-8478", karar_no: "2026/8478", karar_tarihi: "2026-02-03" } }] });
    expect(z.belgeler[0]!.metin).toContain("Tazminat davası");
    expect(JSON.stringify(z)).not.toMatch(/uydurmaad|örneksoy/iu);
  });

  test("404: yalnız bu adreste belge olmadığı söylenir, aramadaki bağlantıya yönlendirilir; başka hatada belgenin adresi yazılır", async () => {
    const yok = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: () => bos(404) }).baglam));
    expect(yok).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", belgeler: [] });
    expect(notlar(yok)).toContain("bu adreste belge yok");
    expect(notlar(yok)).toContain(`${SITE}Uploads/2026-8510.pdf`);
    expect(notlar(yok)).toContain("aramadaki resmi_link");
    expect(notlar(yok)).toMatch(/esas numarası/);
    const baska = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: () => bayt(kararPdf("2026/8511")) }).baglam));
    expect(baska).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma", belgeler: [] });
    expect(notlar(baska)).toContain("ayrinti.uyusmazlik: kimlik_uyusmazligi");
    expect(notlar(baska)).toContain(`${SITE}Uploads/2026-8510.pdf`);
  });

  test("erişim kodu ayıklanamayan karar: metnin neden verilmediği düz sözle yazar, kod yazmaz", async () => {
    const NEDEN = "uyusmazlik: metin alındı, UYAP erişim kodu ayıklanamadığı için verilmedi; kararı resmî bağlantıdan açın";
    const yarim = () => bayt(kararPdf("2026/8510", "UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden aB3dE5f - gH/jK9m"));
    const tek = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: yarim }).baglam));
    const toplu = Zarf.parse(await topluYurut(duzen({ belge: yarim }).baglam, { belgeler: [{ ad: "k", kimlik: "uyusmazlik:2026-8510", sorgu: "tazminat davası" }] }));
    expect(tek).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi", belgeler: [] });
    for (const z of [tek, toplu]) {
      expect(JSON.stringify(z)).toContain(NEDEN);
      expect(JSON.stringify(z)).toContain(`${SITE}Uploads/2026-8510.pdf`);
      expect(JSON.stringify(z)).not.toMatch(/aB3dE5f|gH\/jK9m/);
    }
    for (const belge of [() => bos(404), () => bayt(kararPdf("2026/8511"))]) expect(notlar(zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge }).baglam)))).not.toContain("metin alındı"); // başka hatada bu neden yazılmaz
  });

  test("bölümleri ayrılamayan karar: metnin neden verilmediği yazar", async () => {
    const belge = pdfKur([{ metin: [[40, 800, "ESAS NO : 2026/8510"], [40, 780, "Davacı : Uydurmaad Örneksoy"]] }]);
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: () => bayt(belge) }).baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi", belgeler: [] });
    expect(notlar(z)).toContain("gerekçesi ve sonucu ayrılamadığı için verilmedi");
    expect(JSON.stringify(z)).not.toMatch(/uydurmaad/iu);
  });

  test("kopyalama uyarısı taşıyan karar: metin hiçbir yoldan verilmez; künyesi, resmî bağlantısı ve nedeni verilir", async () => {
    const satirlar = ["ESAS NO : 2026/900", "KARAR NO : 2026/800", "KARAR TR : 03/02/2026", "Bu belgenin izinsiz kopyalan-", "ması ve dağıtılması hukuki sorumluluk gerektirir.", "ÖZET: Tazminat davası.", ...BOLUMLER];
    const belge = (): Response => bayt(pdfKur([{ boy: [1200, 842], metin: satirlar.map((t, i) => [40, 800 - 20 * i, t] as const) }]));
    const kimlik = "uyusmazlik:2026-900:2026-800";
    for (const [ad, g] of [["skeleton", { kimlik }], ["full", { kimlik, depth: "full" }], ["yalnız esas", { kimlik: "uyusmazlik:2026-900" }]] as const) {
      const z = zarfOku(await kararGetir(g, duzen({ belge }).baglam));
      expect(z, ad).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik, resmi_link: "https://kararlar.uyusmazlik.gov.tr/Uploads/2026-900.pdf" }] });
      expect(notlar(z), ad).toContain("belge izinsiz kopyalanmasını yasaklayan bir uyarı taşıyor");
      expect(JSON.stringify(z), ad).not.toMatch(/Tazminat davası|adli yargı görevlidir|Uydurmaad/iu);
    }
    const t = JSON.stringify(await topluYurut(duzen({ belge }).baglam, { belgeler: [{ ad: "b", kimlik }] }));
    expect(t).toContain("belge izinsiz kopyalanmasını yasaklayan");
    expect(t).toContain("b: metni verilmiyor, resmî bağlantısı satırında.");
    expect(t).not.toMatch(/Tazminat davası|adli yargı görevlidir|Uydurmaad/iu);
  });

  test("başlığı okunamayan belge: numaranın yalnız metinde geçtiği söylenir", async () => {
    const belge = pdfKur([{ metin: [[40, 800, "UYUŞMAZLIK MAHKEMESİ"], [40, 780, "2026/8510 esas sayılı dosyada"], ...BOLUMLER.map((t, i) => [40, 760 - 20 * i, t] as const)] }]);
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510", depth: "full" }, duzen({ belge: () => bayt(belge) }).baglam));
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("başındaki esas numarası okunamadı");
  });

  test("taranmış karar: metnin resimde kalmış olabileceği söylenir", async () => {
    const tarama = pdfKur([{ resimler: [["Govde", 40, 60, 515, 700]] }], { Govde: { en: 1700, boy: 2300 } });
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: () => bayt(tarama) }).baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
    expect(z.uyari).toContain("govde_resim_olabilir");
  });

  test("belge aynı esasın öbür kararıysa metni verilmez; karar numarası okunamıyorsa belirsizlik söylenir", async () => {
    const baska = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510:2026-9", depth: "full" }, duzen().baglam));
    expect(baska).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
    expect(notlar(baska)).toContain("bu adresteki belge K. 2026/8478 kararıdır, istenen K. 2026/9 değil");
    const numarasiz = pdfKur([{ metin: [[40, 800, "ESAS NO : 2026/8510"], [40, 780, "ÖZET: Tazminat davası."], ...BOLUMLER.map((t, i) => [40, 760 - 20 * i, t] as const)] }]);
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510:2026-9", depth: "full" }, duzen({ belge: () => bayt(numarasiz) }).baglam));
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { karar_no: null } }] });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("belgenin karar numarası okunamadı");
  });

  test("biçimi tutmayan kimlik girdi hatasıdır; ileti bu biçimi de sayar", async () => {
    const d = duzen();
    for (const kimlik of ["uyusmazlik:510", "uyusmazlik:2026-1234567", "uyusmazlik:2026-0", "uyusmazlik:2026-510:", "uyusmazlik:2026-510:8478", "uyusmazlik:2026-510:2026-8478:1"])
      expect(hataMetni(await kararGetir({ kimlik }, d.baglam)), kimlik).toContain("uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>]");
    expect(d.istekler).toEqual([]);
  });

  test("kaynak kapalıyken istek gitmez, resmî adres verilir", async () => {
    const d = duzen({ durum: "olculecek" });
    const z = zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, d.baglam));
    expect(d.istekler).toEqual([]);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(notlar(z)).toContain(`${SITE}Uploads/2026-8510.pdf`);
  });
});

describe("açık kalmış kişi adı uyarısı", () => {
  const taslar = (z: Zarf): boolean[] => [z.uyari.includes(AD_UYARISI), z.sorgu_yorumu.notlar.some((n) => AD_NOTU.test(n))];

  test("kararı taşıyan aramada ve metinde vardır; ipucunu düşürmez", async () => {
    for (const z of [
      await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen().baglam),
      await kararAra({ metin: "görev", mahkeme_duzeyi: ["yuksek_yargi", "uyusmazlik"] }, duzen().baglam),
      await ictihatAra({ mahkeme: "uyusmazlik", metin: "görev" }, duzen().baglam),
      await kararGetir({ kimlik: "uyusmazlik:2026-8510", depth: "full" }, duzen().baglam),
      await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen().baglam),
    ].map(zarfOku)) {
      expect(taslar(z)).toEqual([true, true]);
      expect(z.sorgu_yorumu.notlar.filter((n) => AD_NOTU.test(n))).toHaveLength(1);
      expect(z.agent_action_hint).toBe("auto_proceed");
    }
  });

  test("karar taşımayan yanıtta yoktur", async () => {
    for (const z of [
      await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ aranan: 0 }).baglam),
      await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ durum: "olculecek" }).baglam),
      await kararGetir({ kimlik: "uyusmazlik:2026-8510" }, duzen({ belge: () => bos(404) }).baglam),
    ].map(zarfOku))
      expect(taslar(z)).toEqual([false, false]);
  });
});

// Kod, adları kapatılmamış asıl belgeyi açıyor olabilir: hiçbir yanıtta ve hiçbir kayıtta geçmez.
describe("UYAP erişim kodu hiçbir yoldan geçmez", () => {
  const IZLER = /aB3dE5f|gH\/jK9m|nP\+qR3s|tU5vW7|vatandas\.uyap|erişebilirsiniz/;

  test("karar_getir (üç derinlik), ictihat_getir, karar_ara ve künye deposu", async () => {
    const d = duzen();
    const kimlik = "uyusmazlik:2026-8510";
    const yanitlar = [
      await kararGetir({ kimlik, depth: "full" }, d.baglam),
      await kararGetir({ kimlik, depth: "skeleton" }, d.baglam),
      await kararGetir({ kimlik, depth: "extract", sorgu: "erişebilirsiniz tazminat davası" }, d.baglam),
      await ictihatGetir({ kimlik, depth: "full" }, d.baglam),
      await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam),
    ];
    for (const [i, y] of yanitlar.entries()) {
      const { sorgu: _girdi, ...z } = zarfOku(y);
      expect(z.durum, String(i)).toBe("sonuc_var");
      expect(JSON.stringify(z), String(i)).not.toMatch(IZLER);
    }
    expect(zarfOku(yanitlar[0]!).belgeler[0]!.metin.split("\n")[0]).toBe("## Özet");
    expect(d.depo.size).toBeGreaterThan(0);
    expect(JSON.stringify([...d.depo])).not.toMatch(IZLER);
  });

  test("toplu_sorgu", async () => {
    const z = Zarf.parse(await topluYurut(duzen().baglam, { belgeler: [{ ad: "k", kimlik: "uyusmazlik:2026-8510", sorgu: "tazminat davası dokümana adresinden" }] }));
    expect(z.belgeler[0]!.metin).toContain("Tazminat davası.");
    expect(JSON.stringify(z)).not.toMatch(IZLER);
  });

  test("resources/read bu kararı okumaz: tr:// adresi yoktur", async () => {
    const d = duzen();
    for (const uri of ["tr://uyusmazlik/2026-8510", "tr://uyusmazlik/hukuk-bolumu/2026-8510/2026-8478"]) await expect(trKaynaginiOku(uri, d.baglam)).rejects.toThrow("Geçersiz kaynak adresi");
    expect(JSON.stringify(await trKaynaginiOku("tr://kurul/uyusmazlik/2026-8510", d.baglam).catch((e: Error) => e.message))).not.toMatch(IZLER);
    expect(d.istekler).toEqual([]);
  });
});

// Kapatılırsa. İkinci denetimde eski bir kararda davacının adı açık çıktı: metin hiçbir yoldan dönmez, belge istenmez.
describe("metin kapalıyken yalnız künye", () => {
  /** Yalnız esası yazan kimlik: elle yazılabilir, kararı tek başına göstermez. */
  const ESASLA = "uyusmazlik:2026-900";
  const KIMLIK = `${ESASLA}:2026-800`;
  const KUNYE = { kimlik: KIMLIK, esas_no: "2026/900", karar_no: "2026/800", karar_tarihi: "2026-02-03", resmi_link: `${SITE}Uploads/2026-900.pdf` };
  /** Belgenin yalnız metninde geçenler. */
  const BELGE_IZLERI = /Tazminat davası|A\. B\.|UYUŞMAZLIK MAHKEMESİ|aB3dE5f/;
  const belgeIstekleri = (d: ReturnType<typeof duzen>): string[] => d.istekler.map((i) => i.url).filter((u) => u.endsWith(".pdf"));
  const uzunBelge = (): Response => bayt(pdfKur([{ boy: [1200, 842], metin: ["ESAS NO : 2026/900", ...BOLUMLER.slice(0, 4), ...Array.from({ length: 28 }, (_, i) => `Tazminat davası ${i}: davanın çözümünde adli yargı görevlidir.`), ...BOLUMLER.slice(4)].map((t, i) => [40, 800 - 20 * i, t] as const) }]));
  /** Metinsiz, künyeli yanıt; `sorgu` ajanın yazdığıdır, karşılaştırılmaz. */
  const yalnizKunye = (z: Zarf): void => {
    expect(z).toMatchObject({ durum: "sonuc_var", uyari: [], belgeler: [], sonuclar: [KUNYE], agent_action_hint: "proceed_with_caveat" });
    expect(z.sorgu_yorumu.notlar).toEqual([METIN_NOTU]);
    expect(JSON.stringify({ ...z, sorgu: null })).not.toMatch(BELGE_IZLERI);
  };

  test("yayımlanan manifest: kaynak etkin, metin açık; yanıtı hiçbir sürümde saklanmadı", () => {
    expect(gercekManifestler.kaynaklar.uyusmazlik).toMatchObject({ durum: "aktif", kanarya: { islem: "ara" } });
    expect(gercekManifestler.kaynaklar.uyusmazlik).not.toHaveProperty("metin");
    for (const [islem, govde] of [["getir", { esas_no: "2026/900" }], ["ara", { metin: "görev" }], ["ara", {}]] as const) expect(saklananIstekMi("uyusmazlik", islem, govde), islem).toBe(false);
  });

  test("aramadan sonra her derinlik, sorgu, imleç ve kimlik yazımı künyeyi verir; siteye istek gitmez", async () => {
    // Açıkken alınmış gerçek bir imleç: kapandıktan sonra kalan metni getirmemeli.
    const imlec = zarfOku(await kararGetir({ kimlik: KIMLIK, depth: "full", max_tokens: 100 }, duzen({ belge: uzunBelge }).baglam)).belgeler[0]!.devam_imleci;
    expect(imlec).toEqual(expect.any(String));
    const d = duzen({ ...KAPALI, belge: uzunBelge });
    await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam);
    d.istekler.length = 0;
    for (const g of [
      {},
      { depth: "skeleton" },
      { depth: "full" },
      { depth: "extract", sorgu: "tazminat davası" },
      { sorgu: "tazminat davası" },
      { depth: "full", max_tokens: 100, devam_imleci: imlec },
      { kimlik: "uyusmazlik:2026/0900:2026/0800" },
    ])
      for (const arac of [kararGetir, ictihatGetir]) yalnizKunye(zarfOku(await arac({ kimlik: KIMLIK, ...g }, d.baglam)));
    expect(d.istekler).toEqual([]);
    expect(arsiv.getirmeler).toBe(0);
  });

  test("künye saklı değilse numarayla aranır (iki istek), belge istenmez; bulunan künye saklanır", async () => {
    const d = duzen(KAPALI);
    yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK, depth: "full" }, d.baglam)));
    expect(d.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", SITE], ["POST", SITE]]);
    expect(d.istekler[1]!.form).toMatchObject({ txtSearch: "2026/900", rblSearchScope: "EsasNo" });
    yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam)));
    expect(d.istekler).toHaveLength(2);
    // Yalnız esası yazan kimlik depodan yanıtlanmaz: aynı esası taşıyan ikinci karar depoda olmayabilir.
    yalnizKunye(zarfOku(await kararGetir({ kimlik: ESASLA }, d.baglam)));
    expect(d.istekler).toHaveLength(4);
  });

  test("aramada çıkmayan numaraya künye kurulmaz", async () => {
    const [kimlik, adres] = ["uyusmazlik:2026-8510", `${SITE}Uploads/2026-8510.pdf`];
    const yok = duzen({ ...KAPALI, aranan: 0 });
    const z = zarfOku(await kararGetir({ kimlik }, yok.baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
    expect(notlar(z)).toContain("2026/8510");
    expect(notlar(z)).toContain("esas numarasıdır, karar numarası değil");
    expect(notlar(z)).not.toContain(adres); // var olduğu bilinmeyen belgenin adresi verilmez
    // Sonuç sayfası doluysa ya da site aramayı uygulamadıysa numara görülmeyen sayfada olabilir: «yok» denmez.
    const belirsiz = duzen({ ...KAPALI, aranan: 20, ilk: 950 });
    const b = zarfOku(await kararGetir({ kimlik }, belirsiz.baglam));
    expect(b).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
    expect(b.uyari).toContain("istemci_tarafi_suzme");
    expect([...belgeIstekleri(yok), ...belgeIstekleri(belirsiz)]).toEqual([]);
  });

  // Aynı esası taşıyan ikinci karar görülmeyen sayfada olabilir: bulunan karar «hepsi bu», bulunamayan «yok» gibi görünmesin.
  describe("numara araması sayfayı doldurduysa (20 satır)", () => {
    const SAYFA_NOTU = /^uyusmazlik: .*sonraki sayfaya bakılmadı.*başka karar olabilir/;
    const sayfaNotlari = (z: Zarf): number => z.sorgu_yorumu.notlar.filter((n) => SAYFA_NOTU.test(n)).length;
    const dolu = () => duzen({ ...KAPALI, aranan: 20 }).baglam;

    test("yalnız esası yazan kimlik: karar gelir, ardına bakılmadığı yazılır", async () => {
      const z = zarfOku(await kararGetir({ kimlik: ESASLA }, dolu()));
      expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: ["istemci_tarafi_suzme"], sonuclar: [KUNYE], agent_action_hint: "proceed_with_caveat" });
      expect(sayfaNotlari(z)).toBe(1);
    });

    test("istenen karar sayfada yoksa «çıkmadı» denmez, sayım da bakılan sayfanındır", async () => {
      const z = zarfOku(await kararGetir({ kimlik: `${ESASLA}:2027-12` }, dolu()));
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(z.uyari).toContain("istemci_tarafi_suzme");
      expect(notlar(z)).toMatch(/2026\/900 \(K\. 2027\/12\).*görülemedi; bu, kararın olmadığını göstermez/);
      expect(notlar(z)).not.toContain("çıkmadı");
      expect(notlar(z)).toContain(`bakılan sayfada 2026/900 esas numarasıyla 1 karar var: ${KIMLIK}`);
      expect(sayfaNotlari(z)).toBe(1);
    });

    test("istenen kararın kendisi bulunduysa görülmeyen sayfa onu değiştirmez", async () => {
      yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK }, dolu())));
    });

    test("karar_ara: numara bulunsa da bulunmasa da söylenir; sözle aramada ve dolmayan sayfada söylenmez", async () => {
      const ara = async (girdi: KararAraGirdisi, baglam = dolu()): Promise<Zarf> => zarfOku(await kararAra({ ...girdi, ...UYUSMAZLIK } as KararAraGirdisi, baglam));
      const esasla = await ara({ esas_no: "2026/900" });
      expect(esasla).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: ["istemci_tarafi_suzme"], sonuclar: [KUNYE], agent_action_hint: "proceed_with_caveat" });
      expect(sayfaNotlari(esasla)).toBe(1);
      expect(sayfaNotlari(await ara({ metin: "görev", karar_no: "2026/800" }))).toBe(1);
      expect(sayfaNotlari(await ara({ esas_no: "2026/3" }))).toBe(1);
      expect(sayfaNotlari(await ara({ metin: "görev" }))).toBe(0);
      expect(sayfaNotlari(await ara({ esas_no: "2026/900" }, duzen(KAPALI).baglam))).toBe(0);
    });
  });

  describe("aynı esas numarasını taşıyan iki karar", () => {
    const satir = (karar: string, tarih = "03/02/2026"): string => `<tr><td>2026/900</td><td>${karar}</td><td>${tarih}</td><td><a href='Uploads/2026-900.pdf'>Görüntüle</a></td></tr>`;
    const liste = (...satirlar: string[]) => (): Response => html(`<html><body><form method="post" action="./" id="form1">${GIZLI}<table id="GridView1"><tr><th>Esas</th></tr>${satirlar.join("")}</table></form></body></html>`);
    const cift = liste(satir("2026/800"), satir("2027/12", "05/05/2026"));
    const OBURU = { ...KUNYE, kimlik: `${ESASLA}:2027-12`, karar_no: "2027/12", karar_tarihi: "2026-05-05" };
    const IKISI = `2026/900 esas numarasıyla 2 karar var: ${KIMLIK} (K. 2026/800, 2026-02-03), ${OBURU.kimlik} (K. 2027/12, 2026-05-05)`;

    test("aramadan sonra her kimlik kendi kararını verir; siteye gidilmez, uyarı yoktur", async () => {
      const d = duzen({ ...KAPALI, site: cift });
      const ara = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
      expect(ara.sonuclar).toMatchObject([KUNYE, OBURU]);
      d.istekler.length = 0;
      yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam)));
      expect(zarfOku(await kararGetir({ kimlik: OBURU.kimlik }, d.baglam))).toMatchObject({ uyari: [], toplam: 1, sonuclar: [OBURU] });
      expect(d.istekler).toEqual([]);
    });

    test("depo boşken de istenen karar gelir, öbürü karışmaz", async () => {
      const d = duzen({ ...KAPALI, site: cift });
      expect(zarfOku(await kararGetir({ kimlik: OBURU.kimlik }, d.baglam))).toMatchObject({ durum: "sonuc_var", uyari: [], toplam: 1, sonuclar: [OBURU], belgeler: [] });
    });

    // Sözle arama yalnız birini getirmiş olabilir: depodaki tek kayıt, o esasta tek karar olduğunu göstermez.
    test.each([["arama ikisini de getirdiyse", cift], ["arama yalnız birini getirdiyse", liste(satir("2027/12", "05/05/2026"))]])("yalnız esası yazan kimlik ikisini de kimlikleriyle sayar: %s", async (_ad, once) => {
      let site = once;
      const d = duzen({ ...KAPALI, site: () => site() });
      await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam);
      site = cift;
      const z = zarfOku(await kararGetir({ kimlik: ESASLA }, d.baglam));
      expect(z).toMatchObject({ durum: "sonuc_var", toplam: 2, uyari: ["eslesme_belirsiz"], sonuclar: [KUNYE, OBURU], belgeler: [], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain(IKISI);
    });

    // Eski sürüm yalnız esasla yazıyordu; o kayıt 30 gün durur.
    test("eski sürümün depoda kalan esas anahtarlı künyesi okunmaz", async () => {
      const d = duzen({ ...KAPALI, site: cift });
      d.depo.set(`k:${ESASLA}`, JSON.stringify({ ...zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam)).sonuclar[1], kimlik: ESASLA }));
      expect(zarfOku(await kararGetir({ kimlik: ESASLA }, d.baglam)).sonuclar).toMatchObject([KUNYE, OBURU]);
    });

    test("istenen karar o esasta yoksa künye verilmez, listelenenler sayılır", async () => {
      const kimlik = `${ESASLA}:2026-5`;
      const z = zarfOku(await kararGetir({ kimlik }, duzen({ ...KAPALI, site: cift }).baglam));
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain("K. 2026/5");
      expect(notlar(z)).toContain(IKISI);
      // Listedeki kararlardan birinin numarası okunamıyorsa istenen o olabilir: «yok» denmez.
      for (const karar of ["K-5", ""]) expect(zarfOku(await kararGetir({ kimlik }, duzen({ ...KAPALI, site: liste(satir("2026/800"), satir(karar)) }).baglam)), karar).toMatchObject({ sebep: "indeks_yok", sonuclar: [] });
    });

    // Karar numarası da aynıysa kimlik kararı seçmez: biri saklansaydı sonraki çağrı öbürünü uyarısız gizlerdi.
    test.each([
      ["tarihi başka", satir("2026/800", "05/05/2026"), { ...KUNYE, karar_tarihi: "2026-05-05" }],
      ["belgesi başka", satir("2026/800").replace("2026-900.pdf", "2026-900-1.pdf"), { ...KUNYE, resmi_link: `${SITE}Uploads/2026-900-1.pdf` }],
    ])("karar numarası da aynıysa ikisi de her yanıtta vardır: %s", async (_ad, ikinci, ikincisi) => {
      const AYNI = `aynı kimliği birden çok karar taşıyor: ${KIMLIK}; tarihlerinden ve resmî bağlantılarından ayırın`;
      const d = duzen({ ...KAPALI, site: liste(satir("2026/800"), ikinci) });
      const ara = zarfOku(await kararAra({ esas_no: "2026/900", ...UYUSMAZLIK }, d.baglam));
      expect(ara).toMatchObject({ toplam: 2, uyari: ["eslesme_belirsiz"], sonuclar: [KUNYE, ikincisi] });
      expect(notlar(ara)).toContain(AYNI);
      for (const kimlik of [KIMLIK, KIMLIK, ESASLA, KIMLIK]) {
        const z = zarfOku(await kararGetir({ kimlik }, d.baglam));
        expect(z, kimlik).toMatchObject({ durum: "sonuc_var", toplam: 2, uyari: ["eslesme_belirsiz"], sonuclar: [KUNYE, ikincisi] });
        expect(notlar(z)).toContain(AYNI);
        expect(notlar(z)).not.toContain("kimliğiyle açın");
      }
      const [k] = Zarf.parse(await topluYurut(d.baglam, { belgeler: [{ ad: "k", kimlik: KIMLIK }] })).sonuclar as TopluIs[];
      expect(k).toMatchObject({ toplam: 2, kayitlar: [KUNYE, ikincisi], uyari: ["eslesme_belirsiz"] });
    });

    test("aynı satır iki kez geldiyse tek karardır", async () => {
      const d = duzen({ ...KAPALI, site: liste(satir("2026/800"), satir("2026/800")) });
      const ara = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
      expect(ara.sonuclar).toMatchObject([KUNYE]);
      expect(notlar(ara)).not.toContain("aynı kimliği");
      d.istekler.length = 0;
      yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam)));
      expect(d.istekler).toEqual([]); // saklandı
      expect(zarfOku(await kararGetir({ kimlik: ESASLA }, duzen({ ...KAPALI, site: liste(satir("2026/800"), satir("2026/800")) }).baglam))).toMatchObject({ toplam: 1, uyari: [], sonuclar: [KUNYE] });
    });

    test("toplu_sorgu tek karar gibi göstermez", async () => {
      const z = Zarf.parse(await topluYurut(duzen({ ...KAPALI, site: cift }).baglam, { belgeler: [{ ad: "k", kimlik: ESASLA }] }));
      const [k] = z.sonuclar as TopluIs[];
      expect(k).toMatchObject({ kosu: "tam", toplam: 2, kayitlar: [KUNYE, OBURU], uyari: ["eslesme_belirsiz"] });
      expect(JSON.stringify(k)).toContain("2 karar var");
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
    });

    test.each([["tarihi okunamayan", satir("2026/800", "31/02/2026"), KIMLIK, "karar tarihi"], ["tarihi boş", satir("2026/800", ""), KIMLIK, "karar tarihi"], ["karar numarası okunamayan", satir("K-800"), ESASLA, "karar numarası"], ["karar numarası boş", satir(""), ESASLA, "karar numarası"]])(
      "%s künye her çağrıda uyarıyla gelir, depodan da",
      async (_ad, eksik, kimlik, soz) => {
        const d = duzen({ ...KAPALI, site: liste(eksik) });
        const ara = zarfOku(await kararAra({ esas_no: "2026/900", ...UYUSMAZLIK }, d.baglam));
        expect(ara).toMatchObject({ durum: "sonuc_var", uyari: ["ayristirma_kaymasi_olasi"], sonuclar: [{ kimlik }], agent_action_hint: "proceed_with_caveat" });
        expect(notlar(ara)).toContain(`${kimlik}: ${soz} sitenin listesinden okunamadı`);
        for (let i = 0; i < 2; i++) {
          const z = zarfOku(await kararGetir({ kimlik }, d.baglam));
          expect(z, String(i)).toMatchObject({ durum: "sonuc_var", uyari: ["ayristirma_kaymasi_olasi"], sonuclar: [{ kimlik }] });
          expect(notlar(z), String(i)).toContain(`${kimlik}: ${soz} sitenin listesinden okunamadı`);
        }
      },
    );
  });

  test("karar_ara: eksik künyeler tek notta sayılır, eksiği olmayan anılmaz", async () => {
    const satir = (esas: string, karar: string, tarih: string): string => `<tr><td>${esas}</td><td>${karar}</td><td>${tarih}</td><td><a href='Uploads/${esas.replace("/", "-")}.pdf'>Görüntüle</a></td></tr>`;
    const d = duzen({ ...KAPALI, site: () => html(`<html><body><form method="post" action="./" id="form1">${GIZLI}<table>${satir("2026/900", "2026/800", "03/02/2026")}${satir("2026/899", "", "")}${satir("2026/898", "2026/798", "")}</table></form></body></html>`) });
    const eksik = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam)).sorgu_yorumu.notlar.filter((n) => n.includes("listesinden okunamadı"));
    expect(eksik).toEqual(["uyusmazlik:2026-899: karar numarası ve karar tarihi, uyusmazlik:2026-898:2026-798: karar tarihi sitenin listesinden okunamadı; resmî bağlantıdan bakın"]);
  });

  test("resmî bağlantıya sitenin eklediği kod yanıta ve depoya girmez", async () => {
    const d = duzen({ ...KAPALI, site: () => html(sayfa(3, 900).replaceAll(".pdf'", ".pdf?kod=aB3dE5f#x'")) });
    const z = zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam));
    expect(z.sonuclar[0]).toMatchObject(KUNYE);
    yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam)));
    expect(JSON.stringify([z, ...d.depo])).not.toContain("aB3dE5f");
  });

  // Sitenin sıfırla yazılmış numarayı bulup bulmadığı denenmedi (inceleme M3): boş numara araması bunu söyler.
  test("bulunamayan numarada sıfırla yazılmış olabileceği söylenir; sözle aramada söylenmez", async () => {
    const SIFIR = /başında sıfırla yaz.*2021\/077/;
    for (const girdi of [{ esas_no: "2026/77" }, { karar_no: "2026/77" , metin: "görev" }]) expect(notlar(zarfOku(await kararAra({ ...girdi, ...UYUSMAZLIK }, duzen({ ...KAPALI, aranan: 0 }).baglam))), JSON.stringify(girdi)).toMatch(SIFIR);
    expect(notlar(zarfOku(await kararGetir({ kimlik: "uyusmazlik:2026-77" }, duzen({ ...KAPALI, aranan: 0 }).baglam)))).toMatch(SIFIR);
    expect(notlar(zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, duzen({ ...KAPALI, aranan: 0 }).baglam)))).not.toMatch(SIFIR);
    expect(notlar(zarfOku(await kararAra({ esas_no: "2026/900", ...UYUSMAZLIK }, duzen(KAPALI).baglam)))).not.toMatch(SIFIR);
  });

  test("site yanıt vermezse sebebi, metnin verilmediği ve sitenin adresi yazılır", async () => {
    const d = duzen({ ...KAPALI, site: () => bos(404) });
    const z = zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
    expect(z.sorgu_yorumu.notlar).toContain(METIN_NOTU);
    expect(notlar(z)).toContain(KUNYE.resmi_link);
    expect(notlar(z)).not.toContain("bu adreste belge yok"); // belge istenmedi
    expect(belgeIstekleri(d)).toEqual([]);
  });

  test("önbellekte metin kalmış olsa da okunmaz", async () => {
    const d = duzen(KAPALI);
    const okunan: string[] = [];
    const kv = d.baglam.env.KUNYE_KV as unknown as { getWithMetadata: (k: string) => Promise<unknown> };
    const eski = { mime: "application/pdf", metin: "Tazminat davası.", sha256: "0".repeat(64), ham_b64: null, uyarilar: [], kunye: null };
    const asil = kv.getWithMetadata;
    kv.getWithMetadata = async (k) => {
      okunan.push(k);
      return /^y\d+:/.test(k) ? { value: JSON.stringify(eski), metadata: { y: Date.UTC(2026, 11, 25, 6, 0) / 1000 } } : asil(k);
    };
    for (const depth of ["skeleton", "full"]) yalnizKunye(zarfOku(await kararGetir({ kimlik: KIMLIK, depth }, d.baglam)));
    expect(okunan.filter((k) => /^y\d+:/.test(k))).toEqual([]);
  });

  test("karar_ara ve ictihat_ara: künye gelir, not metnin neden verilmediğini ve eşleşmenin görünmeyeceğini yazar", async () => {
    for (const [arac, girdi] of [
      [kararAra, { metin: "görev", ...UYUSMAZLIK }],
      [kararAra, { metin: "görev", mahkeme_duzeyi: ["yuksek_yargi", "uyusmazlik"] }],
      [ictihatAra, { mahkeme: "uyusmazlik", metin: "görev" }],
    ] as const) {
      const d = duzen(KAPALI);
      const z = zarfOku(await arac(girdi, d.baglam));
      expect(z.sonuclar[0]).toMatchObject(KUNYE);
      expect(z.sorgu_yorumu.notlar.filter((n) => n === METIN_NOTU)).toHaveLength(1);
      expect(z.sorgu_yorumu.notlar.filter((n) => ESLESME_NOTU.test(n))).toHaveLength(1);
      // Metin yoktur, içinde ad da kalamaz: açık hâlin uyarısı ve notu düşmez.
      expect(z.uyari).not.toContain(AD_UYARISI);
      expect(notlar(z)).not.toMatch(/kapı ad gizlemez/);
      expect(z.agent_action_hint).toBe("auto_proceed");
      expect(belgeIstekleri(d)).toEqual([]);
    }
  });

  test("numara aramasında eşleşme notu yoktur; karar taşımayan yanıtta ikisi de yoktur", async () => {
    const numara = zarfOku(await kararAra({ esas_no: "2026/900", ...UYUSMAZLIK }, duzen(KAPALI).baglam));
    expect(numara.sonuclar).toMatchObject([KUNYE]);
    expect([numara.sorgu_yorumu.notlar.includes(METIN_NOTU), numara.sorgu_yorumu.notlar.some((n) => ESLESME_NOTU.test(n))]).toEqual([true, false]);
    for (const d of [duzen({ ...KAPALI, aranan: 0 }), duzen({ ...KAPALI, durum: "olculecek" })]) expect(notlar(zarfOku(await kararAra({ metin: "görev", ...UYUSMAZLIK }, d.baglam)))).not.toMatch(/metin verilmiyor|tam metninde/);
  });

  test("toplu_sorgu: künye satırdadır, iş biter; notlar bir kez yazılır, pay siteye giden istektir", async () => {
    const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const d = duzen({ ...KAPALI, belge: uzunBelge });
    const z = Zarf.parse(await topluYurut(d.baglam, { belgeler: [{ ad: "k", kimlik: KIMLIK, sorgu: "tazminat davası" }], aramalar: [{ ad: "a", arac: "karar_ara", girdi: { metin: "görev", ...UYUSMAZLIK } }] }));
    const [k, a] = ["k", "a"].map((ad) => (z.sonuclar as TopluIs[]).find((s) => s.ad === ad)!);
    expect(k).toMatchObject({ kosu: "tam", kayitlar: [KUNYE] });
    expect(a).toMatchObject({ kosu: "tam", toplam: 3 });
    expect(z).toMatchObject({ belgeler: [], kalanlar: null });
    expect(JSON.stringify(z.dokum)).toContain("metni verilmiyor");
    expect(JSON.stringify(z.dokum)).not.toContain("metni okunamadı");
    expect(z.sorgu_yorumu.notlar.filter((n) => n === METIN_NOTU)).toHaveLength(1);
    expect(z.sorgu_yorumu.notlar.filter((n) => ESLESME_NOTU.test(n))).toHaveLength(1);
    expect(JSON.stringify([k, a])).not.toMatch(/metin verilmiyor|tam metninde/);
    expect(z.uyari).not.toContain(AD_UYARISI);
    expect(JSON.stringify({ ...z, sorgu: null })).not.toMatch(BELGE_IZLERI);
    expect(belgeIstekleri(d)).toEqual([]);
    const satir = gunluk.mock.calls.map(([s]) => JSON.parse(String(s)) as { olay?: string; istek?: number }).find((s) => s.olay === "toplu")!;
    expect(satir.istek).toBe(d.istekler.length);
  });

  test("resources/read metin vermez, istek göndermez", async () => {
    const d = duzen(KAPALI);
    for (const uri of ["tr://uyusmazlik/2026-900", "tr://kurul/uyusmazlik/2026-900"]) expect(JSON.stringify(await trKaynaginiOku(uri, d.baglam).catch((e: Error) => e.message)), uri).not.toMatch(BELGE_IZLERI);
    expect(d.istekler).toEqual([]);
  });

  test("kaynak bütünüyle kapalıysa bunu söyler", async () => {
    const d = duzen({ ...KAPALI, durum: "olculecek" });
    const z = zarfOku(await kararGetir({ kimlik: KIMLIK }, d.baglam));
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(d.istekler).toEqual([]);
  });
});

describe("v1_uyusmazlik", () => {
  const girdi = { mahkeme: "uyusmazlik", metin: "görev" };

  test("kaynak açıkken karar_ara'ya eşlenir", async () => {
    const d = duzen();
    const z = zarfOku(await ictihatAra(girdi, d.baglam));
    expect(d.istekler).toHaveLength(2);
    expect(z).toMatchObject({ durum: "sonuc_var", sorgu: girdi });
    expect(z.sorgu_yorumu.notlar[0]).toBe('v1_eslemesi: ictihat_ara(mahkeme=uyusmazlik) → karar_ara(mahkeme_duzeyi=["uyusmazlik"])');
  });

  test("kaynak kapalıyken yanıt eskisi gibidir", async () => {
    const d = duzen({ durum: "olculecek" });
    const z = zarfOku(await ictihatAra(girdi, d.baglam));
    expect(d.istekler).toEqual([]);
    expect(z).toMatchObject({
      durum: "kaynak_erisilemedi",
      sebep: "kaynak_aktif_degil",
      kaynaklar_durumu: [{ kaynak: "uyusmazlik", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }],
      sorgu_yorumu: { notlar: ["v1_eslemesi: ictihat_ara(mahkeme=uyusmazlik) → uyusmazlik: Uyuşmazlık Mahkemesi kaynağı bu sürümde bağlı değil"] },
    });
  });
});
