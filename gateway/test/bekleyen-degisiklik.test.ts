// İleride yürürlüğe girecek değişiklik (tur 33, görev 3): kaynak onu o gün gelene dek metne işlemez, maddeye yalnız «işlenecek» diyen dipnot düşer. Ajan bunu sözle duymalı; günü geçtiği hâlde metin
// işlenmemişse metnin eski olduğu yazmalı. Düz Node; kaynak, saat, KV, R2 ve arşiv sahtedir. Dipnotlar resmî metinden (2918 [78], 2547 [90], 5510 [101]) kısaltılmıştır, gövdeler sentetiktir.

import { beforeEach, describe, expect, test, vi } from "vitest";

import { bekleyenleriOku, bekleyenOku } from "../src/araclar/bekleyen";
import { mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import { arsivMevzuatGetir } from "../src/arsiv/mevzuat-kolu";
import type { ArsivBaglami } from "../src/arsiv/baglam";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import "../src/kaynak/adaptorler/index";
import { kunyeDogrula, kunyeDogrulaDetay } from "../src/kunye-dogrula";
import { sha256Hex } from "../src/ozet";
import type { Belge, CagriSonucu, DogrulamaSonucu, MevzuatKunye } from "../src/tipler";
import { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

vi.mock("../src/arsiv/mevzuat-kolu", async (orijinal) => ({ ...(await orijinal<typeof import("../src/arsiv/mevzuat-kolu")>()), arsivMevzuatGetir: vi.fn() }));
beforeEach(() => {
  vi.mocked(arsivMevzuatGetir).mockReset();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

// --- dipnotlar --------------------------------------------------------------------------------------------------------------

const RG_2918 = "Söz konusu düzenleme, yürürlüğe girdiği tarihte Mevzuat Bilgi Sistemine işlenecek olup mezkur düzenlemeyi görmek için 27/2/2026 tarihli ve 33181 sayılı Resmî Gazete’ye bakınız.";
const D78 = `12/2/2026 tarihli ve 7574 sayılı Kanunun 28 inci maddesiyle 1/1/2027 tarihinde yürürlüğe girmek üzere bu maddede değişiklikler yapılmıştır. ${RG_2918}`;
const D90 =
  "2/4/2026 tarihli ve 7577 sayılı Kanunun 2 nci maddesiyle 1/1/2027 tarihinde yürürlüğe girmek üzere bu fıkraya “kurumları” ibaresinden sonra gelmek üzere “(13/6/2006 tarihli ve 5520 sayılı Kurumlar Vergisi Kanununun 4 üncü maddesi hariç)” ibaresi eklenmiştir. " +
  "Söz konusu düzenleme, yürürlüğe girdiği tarihte Mevzuat Bilgi Sistemine işlenecek olup mezkur düzenlemeyi görmek için 17/4/2026 tarihli ve 33227 sayılı Resmî Gazete’ye bakınız.";
const ESKI =
  "2/1/2017 tarihli ve 681 sayılı KHK’nin 74 üncü maddesiyle bu fıkrada yer alan ibare 1/3/2017 tarihinden geçerli olmak üzere değiştirilmiş; daha sonra bu hüküm 1/2/2018 tarihli ve 7073 sayılı Kanunun 73 üncü maddesiyle aynen kabul edilerek 1/3/2017 tarihinde yürürlüğe girmek üzere kanunlaşmıştır.";

describe("bekleyenOku", () => {
  test("gerçek dipnotlar: gün, değiştiren kanun ve Resmî Gazete metinden okunur", () => {
    expect(bekleyenOku({ no: 78, metin: D78 })).toEqual({ no: 78, gun: "2027-01-01", degistiren: "7574 sayılı Kanun m. 28", rg: { gun: "2026-02-27", sayi: "33181" } });
    expect(bekleyenOku({ no: 90, metin: D90 })).toEqual({ no: 90, gun: "2027-01-01", degistiren: "7577 sayılı Kanun m. 2", rg: { gun: "2026-04-17", sayi: "33227" } });
  });

  test("«işlenecek» demeyen eski dipnot bekleyen değişiklik değildir; «işlenemeyen» de", () => {
    expect(bekleyenOku({ no: 101, metin: ESKI })).toBeNull();
    expect(bekleyenOku({ no: 1, metin: "Bu hüküm Kanunun sonundaki işlenemeyen hükümler bölümündedir." })).toBeNull();
  });

  test("gün okunamıyorsa null kalır, değişiklik yine bekleyendir", () => {
    const b = bekleyenOku({ no: 5, metin: "7000 sayılı Kanunun 3 üncü maddesiyle yayımı tarihinden altı ay sonra yürürlüğe girmek üzere bu fıkra değiştirilmiştir. Söz konusu düzenleme işlenecektir." });
    expect(b).toEqual({ no: 5, gun: null, degistiren: "7000 sayılı Kanun m. 3", rg: null });
  });

  test("takvimde olmayan gün uydurulmaz", () => {
    expect(bekleyenOku({ no: 5, metin: "31/2/2027 tarihinde yürürlüğe girmek üzere değiştirilmiştir; metne işlenecektir." })?.gun).toBeNull();
  });

  test("uzun girdide süre doğrusaldır", () => {
    const uzun = `${"1/1/".repeat(50_000)}${" sayılı Kanunun".repeat(20_000)}${"tarihli ve ".repeat(20_000)} işlenecek`;
    const bas = performance.now();
    bekleyenOku({ no: 1, metin: uzun });
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

// --- sahte altyapı ----------------------------------------------------------------------------------------------------------

/** 29.12.2026 12:00 İstanbul. */
const ONCE = Date.UTC(2026, 11, 29, 9);
/** 2.1.2027 12:00 İstanbul. */
const SONRA = Date.UTC(2027, 0, 2, 9);
const SAAT = 3_600_000;

class SahteSaat implements Saat {
  now = ONCE;
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const z = ms > 1_000 ? undefined : setTimeout(() => ((this.now += ms), coz()), 20);
      iptal?.addEventListener("abort", () => (clearTimeout(z), coz()), { once: true });
    });
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  async get(a: string): Promise<string | null> {
    return this.depo.get(a)?.deger ?? null;
  }
  async getWithMetadata(a: string): Promise<{ value: string | null; metadata: unknown }> {
    return { value: this.depo.get(a)?.deger ?? null, metadata: this.depo.get(a)?.metadata ?? null };
  }
  async put(a: string, deger: string, s?: { metadata?: unknown }): Promise<void> {
    this.depo.set(a, { deger, metadata: s?.metadata ?? null });
  }
}

const TAM = [
  "Hız sınırları",
  "MADDE 51 – (1) Sürücüler hız sınırlarına uyar.[78]",
  "Ceza",
  "MADDE 52 – (1) Uymayanlara ceza verilir.",
  "EK MADDE 7- (1) Kurumlar bildirim yapar.[90]",
  "MADDE 53 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
  `[78] ${D78}`,
  `[90] ${D90}`,
].join("\n");
const ISLENMIS = TAM.replace("hız sınırlarına uyar.[78]", "yeni hız sınırlarına uyar.").replace("yapar.[90]", "yapar.").replace(/\n\[78\][\s\S]*$/u, "");

const kunye: MevzuatKunye = {
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: "bedesten_mevzuat:1",
  mevzuat_no: "2918",
  ad: "KARAYOLLARI TRAFİK KANUNU",
  tur: "KANUN",
  tertip: "5",
  rg_tarihi: "1983-10-18",
  rg_sayisi: "18195",
  gerekce_id: null,
  resmi_link: "https://mevzuat.invalid/2918",
  tr_uri: "tr://kanun/2918",
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
};

async function belge(metin: string): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(metin);
  const veri: Belge = { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: null, uyarilar: [] };
  return { tamam: true, veri };
}

function duzen(metin = TAM) {
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const durum = { metin, hata: false, istekler: [] as string[] };
  let arkaPlan: Promise<unknown>[] = [];
  const liste = (ogeler: unknown[]): CagriSonucu => ({ tamam: true, veri: { ogeler: ogeler as MevzuatKunye[], toplam: ogeler.length, uyarilar: [] } });
  const cagir = async ({ kaynak, islem }: CagriIstegi): Promise<CagriSonucu> => {
    durum.istekler.push(`${kaynak}/${islem}`);
    if (durum.hata) return { tamam: false, sebep: "http_500" };
    if (kaynak !== "bedesten") return liste([]);
    if (islem === "mevzuat_ara") return liste([kunye]);
    if (islem === "mevzuat_metni") return belge(durum.metin);
    return liste([]);
  };
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: { head: async () => null, put: async () => ({}) } as unknown as R2Bucket, ARSIV_KUYRUK: { send: async () => undefined } as unknown as never },
    manifestler: structuredClone(aktifJson) as unknown as FederasyonManifestleri,
    bekci: () => ({ cagir, durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) }),
    saat,
    arkaPlan: (s) => void arkaPlan.push(s),
    arsiv: null,
  };
  return {
    ctx,
    saat,
    durum,
    async bitir() {
      await Promise.all(arkaPlan);
      arkaPlan = [];
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

async function getir(d: Duzen, girdi: Record<string, unknown> = {}): Promise<Zarf> {
  const z = await mevzuatGetirZarfi(d.ctx, { mevzuat_no: "2918", depth: "full", ...girdi });
  expect(Zarf.safeParse(z).success).toBe(true);
  await d.bitir();
  return z;
}
const notlar = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => /bekleyen değişiklik|METİN ESKİ/u.test(n));

const BEKLEYEN_51 =
  "bekleyen değişiklik (madde 51): 7574 sayılı Kanun m. 28 ile 1/1/2027 günü yürürlüğe girecek. Değişikliğin metni bu metinde yok; buradaki söz bugün yürürlükte olandır. Resmî Gazete 27/2/2026, sayı 33181: resmi_gazete_ara ile o güne bakın (tarih: 2026-02-27)";
const ESKI_51 =
  "METİN ESKİ (madde 51): 7574 sayılı Kanun m. 28 ile yapılan değişiklik 1/1/2027 günü yürürlüğe girdi ama bu metne işlenmemiş; buradaki söz o günden öncekidir. Resmî Gazete 27/2/2026, sayı 33181: resmi_gazete_ara ile o güne bakın (tarih: 2026-02-27)";

describe("mevzuat_getir: bekleyen değişiklik", () => {
  test("gün gelmeden tek maddede uyarı ve not; metin eski sayılmaz, auto_proceed olmaz", async () => {
    const z = await getir(duzen(), { madde: "51" });
    expect(notlar(z)).toEqual([BEKLEYEN_51]);
    expect([z.uyari, z.agent_action_hint]).toEqual([["bekleyen_degisiklik"], "proceed_with_caveat"]);
  });

  test("yalnız o maddenin dipnotu söylenir; dipnotsuz maddede hiçbir şey yok", async () => {
    const z = await getir(duzen(), { madde: "ek 7" });
    expect(notlar(z)).toEqual([expect.stringContaining("bekleyen değişiklik (ek madde 7): 7577 sayılı Kanun m. 2 ile 1/1/2027")]);
    const diger = await getir(duzen(), { madde: "52" });
    expect([notlar(diger), diger.uyari, diger.agent_action_hint]).toEqual([[], [], "auto_proceed"]);
  });

  test.each<[string, number, string]>([
    ["31.12.2026 23:30", Date.UTC(2026, 11, 31, 20, 30), "bekleyen_degisiklik"],
    ["1.1.2027 00:30 (İstanbul günü)", Date.UTC(2026, 11, 31, 21, 30), "metin_eski_olabilir"],
    ["2.1.2027", SONRA, "metin_eski_olabilir"],
  ])("saat %s → %s", async (_ad, an, uyari) => {
    const d = duzen();
    d.saat.now = an;
    const z = await getir(d, { madde: "51" });
    expect(z.uyari).toContain(uyari);
    expect(z.agent_action_hint).not.toBe("auto_proceed");
    expect(notlar(z)).toEqual([uyari === "bekleyen_degisiklik" ? BEKLEYEN_51 : ESKI_51]);
  });

  test.each<[string, Record<string, unknown>]>([
    ["tam metin", { depth: "full" }],
    ["skeleton", { depth: "skeleton" }],
    ["extract", { depth: "extract", sorgu: "hız sınırları" }],
  ])("%s yolunda bekleyenlerin hepsi madde adıyla sayılır", async (_ad, girdi) => {
    const z = await getir(duzen(), girdi);
    expect(notlar(z)).toEqual([BEKLEYEN_51, expect.stringContaining("bekleyen değişiklik (ek madde 7): 7577 sayılı Kanun m. 2")]);
    expect(z.uyari).toContain("bekleyen_degisiklik");
  });

  test("kenar başlığındaki imli dipnot sonraki maddenindir", async () => {
    const metin = ["MADDE 1 – (1) Bir.", "Hız sınırları[78]", "MADDE 2 – (1) İki.", "MADDE 3 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", `[78] ${D78}`].join("\n");
    expect(notlar(await getir(duzen(metin)))).toEqual([expect.stringContaining("(madde 2)")]);
  });

  test("on ikiden onu yazılır, kalanı sayıyla; günü geçenler önce", async () => {
    const maddeler = Array.from({ length: 12 }, (_, i) => `MADDE ${i + 1} – (1) Hüküm.[${i + 1}]`);
    const tanimlar = maddeler.map((_, i) => `[${i + 1}] ${i === 11 ? D78.replace("1/1/2027", "1/6/2026") : D78}`);
    const z = await getir(duzen([...maddeler, "MADDE 13 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", ...tanimlar].join("\n")));
    expect(notlar(z)).toHaveLength(11);
    expect(notlar(z)[0]).toContain("METİN ESKİ (madde 12)");
    expect(notlar(z)[10]).toBe("2 bekleyen değişiklik daha var (dipnotlarda «işlenecek» diyenler): maddeyi tek tek isteyin");
    expect(z.uyari).toEqual(expect.arrayContaining(["metin_eski_olabilir", "bekleyen_degisiklik"]));
  });

  test("gün okunamıyorsa «bugün yürürlükte» denmez", async () => {
    const metin = TAM.replace("1/1/2027 tarihinde yürürlüğe girmek üzere bu maddede", "yayımı tarihinden bir yıl sonra yürürlüğe girmek üzere bu maddede");
    const z = await getir(duzen(metin), { madde: "51" });
    expect(notlar(z)).toEqual([expect.stringMatching(/yürürlük günü dipnottan okunamadı: yürürlüğe girip girmediği bilinmiyor/u)]);
  });
});

describe("bayat kopya", () => {
  /** 31.12.2026 23:00'te okunur, iki saat sonra yeniden sorulur. */
  async function gunDonumu(): Promise<Duzen> {
    const d = duzen();
    d.saat.now = Date.UTC(2026, 11, 31, 20);
    await getir(d, { madde: "51" });
    d.saat.now += 2 * SAAT;
    d.durum.istekler = [];
    return d;
  }

  test("önbellekteki metin, alındığı günden sonra yürürlüğe giren değişiklik taşıyorsa canlıya sorulur", async () => {
    const d = await gunDonumu();
    d.durum.metin = ISLENMIS;
    const z = await getir(d, { madde: "51" });
    expect(d.durum.istekler).toContain("bedesten/mevzuat_metni");
    expect(z.belgeler[0]!.metin).toContain("yeni hız sınırlarına");
    expect([notlar(z), z.uyari]).toEqual([[], []]);
  });

  test("canlıya sorulamıyorsa kopya eski uyarısıyla verilir", async () => {
    const d = await gunDonumu();
    d.durum.hata = true;
    const z = await getir(d, { madde: "51" });
    expect(z.durum).toBe("sonuc_var");
    expect(notlar(z)).toEqual([ESKI_51]);
    expect(z.uyari).toContain("metin_eski_olabilir");
  });

  test("gün gelmemişse önbellek yeter, canlıya sorulmaz", async () => {
    const d = duzen();
    await getir(d, { madde: "51" });
    d.durum.istekler = [];
    await getir(d, { madde: "51" });
    expect(d.durum.istekler).toEqual([]);
  });

  test("arşiv kopyası: günü geçmiş bekleyen değişiklik eski uyarısıyla verilir", async () => {
    vi.mocked(arsivMevzuatGetir).mockResolvedValue({ tur: "bulundu", kunye: { ...kunye, kaynak_kolu: "arsiv_sicak", alinma_zamani: "2026-12-20T10:00:00+03:00", tamlik: "tam" }, kaynak: "bedesten", metin: TAM, ham_sha256: "a".repeat(64), ayiklama: { tam: TAM } as never });
    for (const girdi of [{ madde: "51" }, { depth: "full" }]) {
      const d = duzen();
      d.saat.now = SONRA;
      d.durum.hata = true;
      d.ctx.arsiv = { env: {} } as ArsivBaglami;
      const z = await getir(d, girdi);
      expect(z.durum).toBe("sonuc_var");
      expect(notlar(z)[0]).toBe(ESKI_51);
      expect(z.uyari).toEqual(expect.arrayContaining(["bayat_veri", "metin_eski_olabilir"]));
    }
  });
});

describe("kunye_dogrula", () => {
  async function dogrula(d: Duzen): Promise<Zarf> {
    const z = await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "2918", madde: "51" }] });
    expect(Zarf.safeParse(z).success).toBe(true);
    await d.bitir();
    return z;
  }

  test("gün gelmeden hükmü dönen maddede not ve uyarı", async () => {
    const z = await dogrula(duzen());
    expect((z.sonuclar as DogrulamaSonucu[])[0]!.var).toBe(true);
    expect(notlar(z)).toEqual([`atif_1: ${BEKLEYEN_51}`]);
    expect(z.uyari).toContain("bekleyen_degisiklik");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("gün geçmişse metnin eski olduğu yazar", async () => {
    const d = duzen();
    d.saat.now = SONRA;
    const z = await dogrula(d);
    expect(notlar(z)).toEqual([`atif_1: ${ESKI_51}`]);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("bugün yürürlükte");
    expect(z.uyari).toContain("metin_eski_olabilir");
  });

  test("gün dönümünde önbellekteki metin canlıdan yenilenir; canlı yoksa eski uyarısıyla durur", async () => {
    for (const hata of [false, true]) {
      const d = duzen();
      d.saat.now = Date.UTC(2026, 11, 31, 20);
      await dogrula(d);
      d.saat.now += 2 * SAAT;
      d.durum.metin = ISLENMIS;
      d.durum.hata = hata;
      const z = await dogrula(d);
      expect((z.sonuclar as DogrulamaSonucu[])[0]!.var).toBe(true);
      expect(notlar(z)).toEqual(hata ? [`atif_1: ${ESKI_51}`] : []);
    }
  });
});

// --- bağımsız inceleme bulguları (I1, I2, M1, M2) ----------------------------------------------------------------------------

const SON = "Söz konusu düzenleme, yürürlüğe girdiği tarihte Mevzuat Bilgi Sistemine işlenecek olup mezkur düzenlemeyi görmek için 27/2/2026 tarihli ve 33181 sayılı Resmî Gazete’ye bakınız.";
const YENI = `12/2/2026 tarihli ve 7574 sayılı Kanunun 28 inci maddesiyle 1/1/2027 tarihinde yürürlüğe girmek üzere bu maddede değişiklikler yapılmıştır. ${SON}`;
const BEKLENEN = { no: 1, gun: "2027-01-01", degistiren: "7574 sayılı Kanun m. 28", rg: { gun: "2026-02-27", sayi: "33181" } };
const bekleyen = (ara: string): string => `12/2/2026 tarihli ve 7574 sayılı Kanunun 28 inci maddesiyle ${ara} bu maddede değişiklikler yapılmıştır. ${SON}`;
const maddeli = (dipnot: string): string => ["MADDE 1 – (1) Hüküm.[1]", "MADDE 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", `[1] ${dipnot}`].join("\n");
const sor = async (dipnot: string, an: number): Promise<Zarf> => {
  const d = duzen(maddeli(dipnot));
  d.saat.now = an;
  return getir(d, { madde: "1" });
};
const gunde = (y: number, a: number, g: number): number => Date.UTC(y, a - 1, g, 9);

describe("I1: gün, değiştiren ve Resmî Gazete aynı olaydan", () => {
  test.each<[string, string]>([
    ["işlenmiş KHK cümlesi (kanunlaşmıştır)", ESKI],
    ["geçmiş ortaç (yürürlüğe giren)", "1/7/2012 tarihinde yürürlüğe giren 6102 sayılı Kanunla bu maddede değişiklik yapılmıştır."],
    ["geçmiş ortaç (girdiği)", "6102 sayılı Kanunun 1/7/2012 tarihinde yürürlüğe girdiği dikkate alınmalıdır."],
    ["düz tırnak içi", 'Bu maddede yer alan "1/1/2020 tarihinde yürürlüğe girecek" ibaresi metinden çıkarılmıştır.'],
    ["eski «girmek üzere» olayı", "10/9/2014 tarihli ve 6552 sayılı Kanunun 40 ıncı maddesiyle, bu bentte yer alan ibare 1/4/2015 tarihinde yürürlüğe girmek üzere değiştirilmiştir."],
  ])("%s bekleyenin gününü ve kanununu değiştirmez", (_ad, eski) => {
    expect(bekleyenleriOku({ no: 1, metin: `${eski} ${YENI}` })).toEqual([BEKLENEN]);
  });
});

describe("I2: yürürlük cümlesindeki günlerin hepsi", () => {
  const IKI = bekleyen("bu maddenin birinci fıkrası 1/1/2027 tarihinde, ikinci fıkrası 1/1/2028 tarihinde yürürlüğe girmek üzere");

  test.each<[string, string]>([
    ["virgülle iki gün", IKI],
    ["«tarihlerinde»", bekleyen("1/1/2027 ve 1/1/2028 tarihlerinde yürürlüğe girmek üzere")],
  ])("%s: en erkeni geçtiyse metin eskidir, notta ikisi de yazar", async (_ad, dipnot) => {
    expect(bekleyenOku({ no: 1, metin: dipnot })).toEqual({ ...BEKLENEN, obur: ["2028-01-01"] });
    const once = await sor(dipnot, ONCE);
    expect(notlar(once)).toEqual([expect.stringContaining("1/1/2027 ve 1/1/2028 günlerinde yürürlüğe girecek")]);
    expect(once.uyari).toEqual(["bekleyen_degisiklik"]);
    const sonra = await sor(dipnot, gunde(2027, 3, 1));
    expect(notlar(sonra)).toEqual([expect.stringMatching(/^METİN ESKİ \(madde 1\).*1\/1\/2027 ve 1\/1\/2028/u)]);
    expect(sonra.uyari).toEqual(expect.arrayContaining(["metin_eski_olabilir", "bekleyen_degisiklik"]));
    expect(notlar(sonra)[0]).not.toContain("bugün yürürlükte");
  });

  test("okunamayan bir gün sözü kalmışsa «bugün yürürlükte» denmez", async () => {
    const z = await sor(bekleyen("bir bölümü 1/1/2027 tarihinde, diğer hükümleri yayımı tarihinde yürürlüğe girmek üzere"), ONCE);
    expect(notlar(z)).toEqual([expect.stringContaining("günlerin hepsi okunamadı, dipnotu okuyun")]);
    expect(notlar(z)[0]).not.toContain("bugün yürürlükte");
  });
});

describe("M1: başka gün yazımları ve göreli gün", () => {
  test.each<[string]>([["1.1.2027 tarihinde yürürlüğe girmek üzere"], ["1 Ocak 2027 tarihinde yürürlüğe girmek üzere"], ["1/1/2027 tarihinden itibaren uygulanmak üzere"]])("%s", (ara) => {
    expect(bekleyenOku({ no: 1, metin: bekleyen(ara) })).toEqual(BEKLENEN);
  });

  test("göreli gün hesaplanmaz; Resmî Gazete'den 24 ay geçince «girmiş olabilir»", async () => {
    const dipnot = bekleyen("yayımı tarihinden altı ay sonra yürürlüğe girmek üzere");
    const once = await sor(dipnot, gunde(2028, 2, 26));
    expect(notlar(once)).toEqual([expect.stringContaining("yürürlük günü dipnottan okunamadı: yürürlüğe girip girmediği bilinmiyor")]);
    expect(once.uyari).toEqual(["bekleyen_degisiklik"]);
    const sonra = await sor(dipnot, gunde(2028, 2, 27));
    expect(notlar(sonra)).toEqual([expect.stringMatching(/^METİN ESKİ OLABİLİR \(madde 1\).*yürürlüğe girmiş olabilir/u)]);
    expect(sonra.uyari).toEqual(["metin_eski_olabilir"]);
  });
});

describe("M2: gün gelmemiş değişiklik atfı kuşkulu yapmaz", () => {
  test.each<[string, string, number, boolean]>([
    ["gün gelmemiş", YENI, ONCE, false],
    ["gün geçmiş", YENI, SONRA, true],
    ["gün okunamıyor", bekleyen("yayımı tarihinden altı ay sonra yürürlüğe girmek üzere"), ONCE, true],
  ])("%s", async (_ad, dipnot, an, ihtiyat) => {
    const d = duzen(maddeli(dipnot));
    d.saat.now = an;
    const s = await kunyeDogrulaDetay(d.ctx, { atiflar: [{ tur: "kanun", no: "2918", madde: "1" }] });
    await d.bitir();
    expect([s.ihtiyat.has(0), notlar(s.zarf).length, s.zarf.uyari.length > 0]).toEqual([ihtiyat, 1, true]);
  });

  test("uzun ve çok olaylı dipnotta süre doğrusaldır", () => {
    const uzun = `${"1 Ocak 2027 tarihinde yürürlüğe girmek üzere ".repeat(5_000)}${"1.1.".repeat(50_000)}${"27/2/2026 tarihli ve 33181 sayılı Resmî Gazete. ".repeat(3_000)} işlenecek`;
    const bas = performance.now();
    bekleyenleriOku({ no: 1, metin: uzun });
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

// --- ikinci inceleme turu (I-A, I-B, küçükler) --------------------------------------------------------------------------------

const B = "12/2/2026 tarihli ve 7574 sayılı Kanunun 28 inci maddesiyle ";
const oku = (m: string): unknown[] => bekleyenleriOku({ no: 1, metin: m }).map((b) => [b.gun, b.degistiren, b.rg?.sayi]);
const TEK = [["2027-01-01", "7574 sayılı Kanun m. 28", "33181"]];

describe("I-A: Resmî Gazete'den önceki gün yürürlük günü sayılmaz", () => {
  test.each<[string, string, unknown[]]>([
    ["kabul günü (7577: Resmî Gazete 17/4/2026)", `2/4/2026 tarihinde kabul edilen 7577 sayılı Kanunun 2 nci maddesiyle 1/1/2027 tarihinde yürürlüğe girmek üzere değiştirilmiştir. ${SON.replace("27/2/2026 tarihli ve 33181", "17/4/2026 tarihli ve 33227")}`, [["2027-01-01", "7577 sayılı Kanun m. 2", "33227"]]],
    ["«ve» ile iki kanun günü", `12/2/2026 ve 2/4/2026 tarihli Kanunlarla 1/1/2027 tarihinde yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, [["2027-01-01", null, "33181"]]],
    ["aynı cümlede geçmiş yürürlük", `1/7/2012 tarihinde yürürlüğe giren 6102 sayılı Kanunla uyum için ${B}1/1/2027 tarihinde yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, TEK],
  ])("%s", (_ad, metin, beklenen) => {
    expect(oku(metin)).toEqual(beklenen);
  });

  test("Resmî Gazete okunamadıysa yalnız ileriye dönük söze bağlı gün sayılır", () => {
    const metin = `1/7/2012 tarihinde kabul edilen 6102 sayılı Kanun için ${B}1/1/2027 ve 1/1/2028 tarihlerinde yürürlüğe girmek üzere değiştirilmiştir. İşlenecektir.`;
    expect(bekleyenleriOku({ no: 1, metin })).toEqual([{ no: 1, gun: "2027-01-01", obur: ["2028-01-01"], eksik: true, degistiren: "7574 sayılı Kanun m. 28", rg: null }]);
  });

  test("bütün günler düşerse gün okunamadı", () => {
    expect(oku(`${B}1/1/2020 tarihinde yürürlüğe girmek üzere değiştirilmiştir. ${SON}`)).toEqual([[null, "7574 sayılı Kanun m. 28", "33181"]]);
  });
});

describe("I-B ve küçükler", () => {
  test.each<[string, string, unknown[]]>([
    ["günden sonra anılan kanun değiştiren değildir", `${B}1/1/2027 tarihinde 5510 sayılı Kanun kapsamındakiler için yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, TEK],
    ["«md.» cümle sonu değildir", `7574 sayılı Kanunun 28 inci md. 2 nci fıkrasıyla 1/1/2027 tarihinde yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, [["2027-01-01", "7574 sayılı Kanun", "33181"]]],
    ["«bkz.» ve «m.»", `${B}1/1/2027 tarihinde (bkz. geçici m. 5) yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, TEK],
    ["«No.»", `${B}1/1/2027 tarihinde, ekli listedeki No. 3 için yürürlüğe girmek üzere değiştirilmiştir. ${SON}`, TEK],
    [
      "iki olay, iki Resmî Gazete sonda",
      `7500 sayılı Kanunun 1 inci maddesiyle 1/1/2027 tarihinde yürürlüğe girmek üzere bir fıkra, ${B}1/7/2027 tarihinde yürürlüğe girmek üzere bir cümle eklenmiştir. Söz konusu düzenlemeler işlenecek olup 1/3/2026 tarihli ve 33100 sayılı Resmî Gazete ile 27/2/2026 tarihli ve 33181 sayılı Resmî Gazete’ye bakınız.`,
      [["2027-01-01", "7500 sayılı Kanun m. 1", "33100"], ["2027-07-01", "7574 sayılı Kanun m. 28", "33181"]],
    ],
  ])("%s", (_ad, metin, beklenen) => {
    expect(oku(metin)).toEqual(beklenen);
  });

  test("elliden çok olay okunmaz, eksik denir", () => {
    const metin = `${Array.from({ length: 60 }, (_, i) => `${7000 + i} sayılı Kanunla 1/1/2027 tarihinde yürürlüğe girmek üzere`).join(" ")} işlenecek`;
    const liste = bekleyenleriOku({ no: 1, metin });
    expect(liste).toHaveLength(50);
    expect(liste.every((b) => b.eksik === true)).toBe(true);
  });

  test.each<[string, string]>([
    ["çok söz", "1/1/2027 yürürlüğe girecek ".repeat(40_000)],
    ["cümle", "a. B".repeat(100_000)],
    ["gün ve boşluk", `${"1/1/2027)   ,  ".repeat(30_000)} yürürlüğe girecek`],
    ["gün sırası", `${"1/1/2027 ve ".repeat(80_000)} tarihli yürürlüğe girecek`],
    ["tırnak", '"“'.repeat(100_000)],
    ["gazete", "1/1/2027 tarihli ve 33181 sayılı Resmî Gazete ".repeat(10_000)],
  ])("kötü girdi 200 ms'yi aşmaz: %s", (_ad, k) => {
    const bas = performance.now();
    bekleyenleriOku({ no: 1, metin: `${k} işlenecek` });
    expect(performance.now() - bas).toBeLessThan(200);
  });
});
