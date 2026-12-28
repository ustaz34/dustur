// `mevzuat_getir`: yönetmelik ve tebliğ güncel metinden okunur (Tur 26). Bedesten'in metniyle birlikte mevzuat.gov.tr'ninki de istenir, `guncel-metin.ts` seçer. Düz Node, ağ yok; metinler sentetiktir, tarihler
// ölçülen kayıttandır (20237: Bedesten 10/8/2024-32628'de kalmış, mevzuat.gov.tr 24/5/2025-32909'u da taşıyor).

import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { MEVZUAT_GETIR_TANIMI, mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import { arsivTarihiNotu, GOV_METNI_SOZU } from "../src/araclar/metin-tarihi";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import { cagriAnahtari } from "../src/cagri-anahtari";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import { sha256Hex } from "../src/ozet";
import type { Saat } from "../src/saat";
import type { Belge, CagriSonucu, MevzuatKunye, Sebep, Sonuc } from "../src/tipler";
import { saklanabilirMi, saklananIstekMi } from "../src/kaynak-onbellek";
import { ISTEK_PAYI, payKur } from "../src/toplu/pay";
import { ayristir, uret } from "../src/tr-uri";
import { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

const kapi: any = await import(/* @vite-ignore */ new URL("../scripts/kural-dogrula/kapi.mjs", import.meta.url).href);

const AD = "ÖRNEK SATIŞLAR YÖNETMELİĞİ";
const NO = "20237";
const ADRES = `tr://yonetmelik/${NO}`;
const ESKI = "(Değişik:RG-10/8/2024-32628)";
const YENI = "(Değişik:RG-24/5/2025-32909)";
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

const kunye = (o: Partial<MevzuatKunye> = {}): MevzuatKunye => ({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: `bedesten_mevzuat:9${o.mevzuat_no ?? NO}`,
  mevzuat_no: NO,
  ad: AD,
  tur: "KKY",
  tertip: "5",
  rg_tarihi: "2022-08-23",
  rg_sayisi: "31932",
  gerekce_id: null,
  resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/1",
  tr_uri: null,
  ...AYRILMIS,
  ...o,
});

/** `notlar[i]`: (i+1). maddenin sonundaki değişiklik notu; `iz` metnin hangi kaynaktan olduğunu söyler. */
const yaz = (iz: string, notlar: readonly string[], maddeler = 6, ad = AD): string =>
  [ad, "BİRİNCİ BÖLÜM", ...Array.from({ length: maddeler }, (_, i) => `MADDE ${i + 1} – (1) ${iz} metninin ${i + 1}. maddesi burada yazar.${notlar[i] === undefined ? "" : ` ${notlar[i]}`}`)].join("\n");
const BEDESTEN = yaz("Bedesten", [ESKI]);
const GOV = yaz("Güncel", [ESKI, YENI]);

const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
/** `sus`: yalnız ham baytlarda duran, metne geçmeyen parça (sayfanın üretildiği an, oturum anahtarı). */
async function belge(metin: string, sus = ""): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(metin + sus);
  const veri: Belge = { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
  return { tamam: true, veri };
}
const agac = (nolar: readonly number[]): CagriSonucu => arama(nolar.map((n) => ({ tip: "madde_dugumu", madde_id: `d${n}`, madde_no: String(n), baslik: `Madde ${n}`, cocuklar: [], ...AYRILMIS })));

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 28, 9);
  private bekleyenler = new Set<{ an: number; coz: () => void }>();
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const kayit = { an: this.now + ms, coz };
      this.bekleyenler.add(kayit);
      iptal?.addEventListener("abort", () => (this.bekleyenler.delete(kayit), coz()), { once: true });
    });
  }
  ilerlet(ms: number): void {
    this.now += ms;
    for (const k of [...this.bekleyenler]) if (k.an <= this.now) (this.bekleyenler.delete(k), k.coz());
  }
}

type Yanit = CagriSonucu | Promise<CagriSonucu> | ((istek: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>);
/** `geciken`: önbellekte bu anahtarın okunması 40 ms sürer, isteği bekçiye geç varır. */
function duzen(yanitlar: Record<string, Yanit>, geciken: string | null = null) {
  const saat = new SahteSaat();
  const giden: CagriIstegi[] = [];
  const kv = new Map<string, { deger: string; metadata: unknown }>();
  const kuyruk: { kaynak: string; kimlik: string; kunye: MevzuatKunye }[] = [];
  const arkaPlan: Promise<unknown>[] = [];
  const tum: Record<string, Yanit> = {
    "bedesten/mevzuat_ara": arama([kunye()]),
    "bedesten/mevzuat_metni": belge(BEDESTEN),
    "bedesten/madde_agaci": agac([1, 2, 3, 4, 5, 6]),
    "bedesten/madde_getir": hata("http_404"),
    "mevzuat_gov/metin": belge(GOV),
    ...yanitlar,
  };
  const ctx: FederasyonBaglami = {
    env: {
      KUNYE_KV: {
        get: async (a: string) => kv.get(a)?.deger ?? null,
        getWithMetadata: async (a: string) => (await new Promise<void>((coz) => setTimeout(coz, geciken !== null && a.endsWith(geciken) ? 40 : 0)), { value: kv.get(a)?.deger ?? null, metadata: kv.get(a)?.metadata ?? null }),
        put: async (a: string, deger: string, s?: { metadata?: unknown }) => void kv.set(a, { deger, metadata: s?.metadata ?? null }),
      } as unknown as KVNamespace,
      HAM: { head: async () => null, put: async () => ({}) } as unknown as R2Bucket,
      ARSIV_KUYRUK: { send: async (m: (typeof kuyruk)[number]) => void kuyruk.push(m) },
    } as unknown as FederasyonBaglami["env"],
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    bekci: () => ({
      cagir: async (istek) => {
        giden.push(istek);
        const y = tum[`${istek.kaynak}/${istek.islem}`];
        if (y === undefined) throw new Error(`beklenmeyen istek: ${istek.kaynak}/${istek.islem}`);
        return typeof y === "function" ? y(istek) : y;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
  };
  const sure = { yanit: 0 };
  const getir = async (girdi: Record<string, unknown> = {}, c = ctx): Promise<Zarf> => {
    const basla = saat.now;
    const z = Zarf.parse(await mevzuatGetirZarfi(c, { tr_uri: ADRES, depth: "full", ...girdi }));
    sure.yanit = saat.now - basla; // son yanıtın sahte saatle süresi
    await Promise.race([Promise.all(arkaPlan), new Promise((coz) => setTimeout(coz, 25))]); // yanıttan sonra süren istek burada beklenmez
    return z;
  };
  return { ctx, saat, giden, kuyruk, sure, arkaPlan, yanitlar: tum, getir, sira: () => giden.map((i) => `${i.kaynak}/${i.islem}`), gov: () => giden.filter((i) => i.kaynak === "mevzuat_gov") };
}
type Duzen = ReturnType<typeof duzen>;
/** Söz çözülene dek sahte saati ilerletir. Adım küçüktür ve arada gerçek süre geçer: önbellek okuması sahte saatte süresini doldurmasın. */
async function saatle<T>(d: Duzen, soz: Promise<T>): Promise<T> {
  let bitti = false;
  void soz.finally(() => (bitti = true)).catch(() => undefined);
  while (!bitti) {
    await new Promise((coz) => setTimeout(coz, 5));
    if (!bitti) d.saat.ilerlet(200);
  }
  return soz;
}
/** `ms` sonra gelen yanıt. */
const gecikmeli = (d: () => Duzen, ms: number, yanit: () => CagriSonucu | Promise<CagriSonucu>) => (): Promise<CagriSonucu> => d().saat.bekle(ms).then(yanit);
const HIC = (): Promise<CagriSonucu> => new Promise(() => undefined);
const metni = (z: Zarf): string => z.belgeler[0]?.metin ?? "";
const notu = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("güncel metin seçilir", () => {
  test("mevzuat.gov.tr'de eldekinde olmayan değişiklik varsa o metin döner; künye Bedesten'indir, not günleri söyler", async () => {
    const d = duzen({});
    const z = await d.getir();
    expect(metni(z)).toBe(GOV);
    expect(z.belgeler[0]!.kunye).toMatchObject({ kaynak: "bedesten", kimlik: `bedesten_mevzuat:9${NO}` });
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["metin_eski_olabilir"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain(
      "metin mevzuat.gov.tr'den alındı (mevzuat_gov:7.5.20237): işlenmiş son değişiklik 24/5/2025 (RG 32909); Bedesten'deki kopya 10/8/2024 (RG 32628) değişikliğinde kalmış. Güncel hâli için 24/5/2025 gününden sonrasını Resmî Gazete'de arayın",
    );
    expect(d.sira()).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/metin"]);
    expect(d.gov()[0]!.govde).toEqual({ tur: 7, no: NO, tertip: "5" });
  });

  test("iki istek birlikte gider: biri öbürünü beklemez", async () => {
    let bedesteniCoz!: () => void;
    const d = duzen({ "bedesten/mevzuat_metni": () => new Promise((coz) => (bedesteniCoz = () => void belge(BEDESTEN).then(coz))), "mevzuat_gov/metin": () => (bedesteniCoz(), belge(GOV)) });
    expect(metni(await d.getir())).toBe(GOV); // sırayla gitselerdi Bedesten hiç çözülmezdi
  });

  test("tek madde, sorgu ve arşive yazma da o metinle yürür", async () => {
    const d = duzen({});
    const m = await d.getir({ madde: "2" });
    expect(metni(m)).toBe(`MADDE 2 – (1) Güncel metninin 2. maddesi burada yazar. ${YENI}`);
    expect(notu(m)).toContain("metin mevzuat.gov.tr'den alındı (");
    expect(metni(await d.getir({ depth: undefined, sorgu: "metninin 4. maddesi" }))).toContain("Güncel metninin 4. maddesi");
    const k = duzen({});
    await k.getir({ madde: "2" });
    expect(k.kuyruk.map((i) => [i.kaynak, i.kimlik, i.kunye.kimlik])).toEqual([["mevzuat_gov", "mevzuat_gov:7.5.20237", `bedesten_mevzuat:9${NO}`]]);
  });

  test("değişiklik notu olmayan metin de mevzuat.gov.tr'den okunur, notta bu söylenir", async () => {
    const z = await duzen({ "bedesten/mevzuat_metni": belge(yaz("Bedesten", [])), "mevzuat_gov/metin": belge(yaz("Güncel", [])) }).getir();
    expect(metni(z)).toContain("Güncel");
    expect(notu(z)).toContain("metin mevzuat.gov.tr'den alındı (mevzuat_gov:7.5.20237): metinde değişiklik notu yok. Güncel hâlini Resmî Gazete'de arayın");
    expect(notu(z)).not.toContain("kopya");
  });

  test("tebliğde de böyledir", async () => {
    const ad = "ÖRNEK UYGULAMALAR TEBLİĞİ";
    const d = duzen({ "bedesten/mevzuat_ara": arama([kunye({ tur: "TEBLIGLER", ad })]), "bedesten/mevzuat_metni": belge(yaz("Bedesten", [ESKI], 6, ad)), "mevzuat_gov/metin": belge(yaz("Güncel", [YENI], 6, ad)) });
    expect(metni(await d.getir({ tr_uri: `tr://teblig/${NO}` }))).toContain("Güncel");
    expect(d.gov()[0]!.govde).toEqual({ tur: 9, no: NO, tertip: "5" });
  });
});

describe("Bedesten'in metni kalır, not nedenini söyler", () => {
  test.each<[string, Yanit, string]>([
    ["okunamadı", hata("http_503"), "mevzuat.gov.tr'deki metin kullanılmadı: okunamadı (http_503)"],
    ["engelledi", hata("hiz_siniri"), "mevzuat.gov.tr'deki metin kullanılmadı: okunamadı (hiz_siniri)"],
    ["başka belge", belge(yaz("Yabancı", [YENI], 6, "BAŞKA İŞLER YÖNETMELİĞİ")), "mevzuat.gov.tr'deki metin kullanılmadı: sayfa bu mevzuatın olduğunu göstermedi"],
    ["eksik sayfa", belge(yaz("Güncel", [YENI], 1)), "mevzuat.gov.tr'deki metin kullanılmadı: sayfa eksik göründü"],
    ["daha eski", belge(yaz("Güncel", ["(Değişik:RG-1/2/2023-32091)"])), "mevzuat.gov.tr'deki metin kullanılmadı: eldeki metin daha yeni"],
    ["değişiklik günü yok", belge(yaz("Güncel", [])), "mevzuat.gov.tr'deki metin kullanılmadı: sayfada değişiklik günü yok, eldeki metinde var: hangisinin yeni olduğu bilinmiyor"],
    ["istek sırası dolu", hata("hiz_siniri", "kuyruk_dolu"), "mevzuat.gov.tr'deki metin kullanılmadı: istek sırası dolu, biraz sonra yeniden okunabilir"],
  ])("%s", async (_ad, gov, neden) => {
    const d = duzen({ "mevzuat_gov/metin": gov });
    const z = await d.getir({ madde: "1" });
    expect(metni(z)).toContain("Bedesten metninin 1. maddesi");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]);
    expect(z.sorgu_yorumu.notlar).toContain(neden);
    expect(notu(z)).toContain("mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628)");
    expect(notu(z)).not.toContain("mevzuat.gov.tr'den alındı");
    expect(d.gov()).toHaveLength(1);
  });

  test("mevzuat.gov.tr yanıt vermezse en çok 10 saniye beklenir", async () => {
    const d = duzen({ "mevzuat_gov/metin": HIC });
    const z = await saatle(d, d.getir());
    expect(d.sure.yanit).toBeLessThan(11_000);
    expect(metni(z)).toBe(BEDESTEN);
    expect(z.sorgu_yorumu.notlar).toContain("mevzuat.gov.tr'deki metin kullanılmadı: 10 saniyede yanıt vermedi, biraz sonra yeniden okunabilir");
  });

  test("sayfa kaldırıldığını söylüyorsa söz nota yazılır, eldeki metnin yeni olduğu söylenmez", async () => {
    const soz = "Bu Yönetmelik 1/3/2026 tarihli ve 33180 sayılı Resmî Gazete'de yayımlanan Yönetmelik ile yürürlükten kaldırılmıştır.";
    const z = await duzen({ "mevzuat_gov/metin": belge(`${AD}\n${soz}\nMADDE 1 – Mülga.`) }).getir({ madde: "2" });
    expect(metni(z)).toContain("Bedesten metninin 2. maddesi");
    expect(notu(z)).toContain(`mevzuat.gov.tr'deki sayfanın başında yazıyor: «${soz}»`);
    expect(notu(z)).not.toContain("daha yeni");
    const yedek = await duzen({ "bedesten/mevzuat_metni": hata("http_404"), "mevzuat_gov/metin": belge(`${AD}\n${soz}\n${GOV.slice(GOV.indexOf("MADDE 1"))}`) }).getir({ madde: "2" });
    expect([metni(yedek).includes("Güncel metninin 2. maddesi"), notu(yedek).includes(`«${soz}»`)]).toEqual([true, true]);
  });

  test("künyede tertip yoksa istek gitmez, not nedenini söyler", async () => {
    const d = duzen({ "bedesten/mevzuat_ara": arama([kunye({ tertip: null })]) });
    const z = await d.getir();
    expect([metni(z), d.gov()]).toEqual([BEDESTEN, []]);
    expect(z.sorgu_yorumu.notlar).toContain("mevzuat.gov.tr'deki metin kullanılmadı: sorulamadı, künyede geçerli tertip yok");
  });

  // Yoksa mevzuat.gov.tr'nin bir an yanıt vermemesi, arşivdeki yeni metni eskisiyle değiştirirdi.
  test("mevzuat.gov.tr okunamadıysa Bedesten'in metni arşivdeki kaydı ezmez", async () => {
    const dusuk = duzen({ "mevzuat_gov/metin": hata("http_503") });
    await dusuk.getir();
    expect(dusuk.kuyruk).toEqual([]);
    const yabanci = duzen({ "mevzuat_gov/metin": belge(yaz("Yabancı", [YENI], 6, "BAŞKA İŞLER YÖNETMELİĞİ")) });
    await yabanci.getir();
    expect(yabanci.kuyruk.map((i) => i.kaynak)).toEqual(["bedesten"]);
  });
});

describe("istenen madde metinlerin yalnız birinde", () => {
  test("yalnız güncel metinde: ondan döner", async () => {
    const d = duzen({ "mevzuat_gov/metin": belge(yaz("Güncel", [ESKI, YENI], 8)) });
    expect(metni(await d.getir({ madde: "8" }))).toContain("Güncel metninin 8. maddesi");
  });

  test("yalnız Bedesten'de: oradan döner, eslesme_belirsiz ve nedeni yazılır; iki metin de arşive girmez", async () => {
    const d = duzen({ "bedesten/mevzuat_metni": belge(yaz("Bedesten", [ESKI], 8)) });
    const z = await d.getir({ madde: "8" });
    expect(metni(z)).toContain("Bedesten metninin 8. maddesi");
    expect(z.uyari).toEqual(["eslesme_belirsiz", "metin_eski_olabilir"]);
    expect(notu(z)).toContain("madde 8 mevzuat.gov.tr'deki metinde bulunamadı, Bedesten'deki kopyadan alındı: kaldırılmış ya da numarası değişmiş olabilir");
    expect(notu(z)).not.toContain("metin mevzuat.gov.tr'den alındı");
    expect(d.sira()).not.toContain("bedesten/madde_agaci");
    expect(d.kuyruk).toEqual([]);
  });

  test("ikisinde de yoksa yokluk güncel metinden kanıtlanır; güncel metin okunamadıysa «yok» denmez", async () => {
    const yok = await duzen({}).getir({ madde: "99" });
    expect([yok.durum, yok.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
    const bakilamadi = await duzen({ "mevzuat_gov/metin": hata("http_503") }).getir({ madde: "99" });
    expect([bakilamadi.durum, bakilamadi.sebep, bakilamadi.uyari]).toEqual(["kaynak_erisilemedi", "http_503", ["eslesme_belirsiz"]]);
    expect(notu(bakilamadi)).toContain("okunan metin güncel olmayabilir: madde 99 sonradan eklenmiş olabilir, olmadığı söylenemez");
  });
});

describe("Bedesten'in metni gelmezse", () => {
  const METINSIZ = { "bedesten/mevzuat_metni": hata("http_404") } as const;

  test("birlikte giden isteğin sonucu kullanılır, ikinci kez sorulmaz; uyarı yalnız bu yoldadır", async () => {
    const d = duzen(METINSIZ);
    const z = await d.getir({ madde: "2" });
    expect(metni(z)).toContain("Güncel metninin 2. maddesi");
    expect(z.uyari).toEqual(["bedesten_metin_servisi_yok", "metin_eski_olabilir"]);
    expect(d.sira()).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/metin"]);
  });

  test("sayfa bu mevzuatın olduğunu göstermiyorsa eslesme_belirsiz düşer, maddenin yokluğu ondan söylenmez", async () => {
    const d = duzen({ ...METINSIZ, "mevzuat_gov/metin": belge(yaz("Yabancı", [YENI], 6, "BAŞKA İŞLER YÖNETMELİĞİ")) });
    const z = await d.getir({ madde: "2" });
    expect(z.uyari).toEqual(["bedesten_metin_servisi_yok", "eslesme_belirsiz", "metin_eski_olabilir"]);
    expect(notu(z)).toContain("sayfa bu mevzuatın olduğunu göstermedi");
    expect(d.gov()).toHaveLength(1);
    expect((await d.getir({ madde: "99" })).durum).toBe("kaynak_erisilemedi");
    expect(d.kuyruk).toEqual([]); // başka belge olabilir: bu mevzuatın kaydına yazılmaz
  });

  test("madde yalnız Bedesten'in listesindeyse kaynak odur: mevzuat.gov.tr'den alındı denmez, eslesme_belirsiz düşer", async () => {
    const d = duzen({ ...METINSIZ, "bedesten/madde_agaci": agac([1, 2, 3, 4, 5, 6, 7, 8]), "bedesten/madde_getir": belge("MADDE 8 – (1) Listedeki eski madde.") });
    const z = await d.getir({ madde: "8" });
    expect(metni(z)).toBe("MADDE 8 – (1) Listedeki eski madde.");
    expect(z.uyari).toEqual(["eslesme_belirsiz", "metin_eski_olabilir"]);
    expect(notu(z)).toContain("madde 8 mevzuat.gov.tr'deki güncel metinde bulunamadı, Bedesten'in madde listesinden alındı: kaldırılmış ya da numarası değişmiş olabilir");
    expect(notu(z)).not.toContain(GOV_METNI_SOZU);
    expect(d.kuyruk.map((i) => i.kaynak)).toEqual(["mevzuat_gov"]); // doğrulanan tam metin saklanır, listenin maddesi saklanmaz
  });

  test("değişiklik yönetmeliğinin maddesi asıl yönetmeliğinki sayılmaz, onun kaydına yazılmaz", async () => {
    const d = duzen({ ...METINSIZ, "mevzuat_gov/metin": belge(yaz("Değiştiren", [], 6, `${AD}NDE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK`)) });
    const z = await d.getir({ madde: "2" });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(d.kuyruk).toEqual([]);
  });

  test("ikisi de düşerse madde listesine bakılır, mevzuat.gov.tr yeniden sorulmaz", async () => {
    const d = duzen({ ...METINSIZ, "mevzuat_gov/metin": hata("http_503"), "bedesten/madde_getir": belge("MADDE 2 – (1) Listedeki madde.") });
    const z = await d.getir({ madde: "2" });
    expect(metni(z)).toBe("MADDE 2 – (1) Listedeki madde.");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]);
    expect(d.gov()).toHaveLength(1);
    const hic = duzen({ ...METINSIZ, "mevzuat_gov/metin": hata("http_503") });
    expect([(await hic.getir()).durum, hic.gov().length]).toEqual(["kaynak_erisilemedi", 1]);
  });
});

describe("gereksiz istek yok", () => {
  test("aynı yönetmeliğin on okuması mevzuat.gov.tr'ye bir istektir; önbellekten gelen de seçilir", async () => {
    const d = duzen({});
    for (let i = 0; i < 10; i++) expect(metni(await d.getir({ madde: String((i % 6) + 1) }))).toContain("Güncel");
    expect(d.sira()).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/metin"]);
  });

  test.each([
    ["Kanun", "KANUN", "tr://kanun/20237", kunye({ tur: "KANUN", tr_uri: "tr://kanun/20237" })],
    ["KHK", "KHK", "tr://khk/20237", kunye({ tur: "KHK" })],
    ["CBK", "CB_KARARNAME", "tr://cbk/20237", kunye({ tur: "CB_KARARNAME" })],
    ["mülga", "MULGA", "tr://mulga/20237", kunye({ tur: "MULGA" })],
  ])("%s okunurken mevzuat.gov.tr'ye istek gitmez", async (_ad, _kod, tr_uri, k) => {
    const d = duzen({ "bedesten/mevzuat_ara": arama([k]) });
    const z = await d.getir({ tr_uri, madde: "1" });
    expect(metni(z)).toContain("Bedesten metninin 1. maddesi");
    expect(d.gov()).toEqual([]);
    expect(notu(z)).not.toContain("mevzuat.gov.tr");
  });

  test('nereden: "arsiv" siteye gitmez', async () => {
    const d = duzen({});
    await d.getir({ nereden: "arsiv" });
    expect(d.giden).toEqual([]);
  });
});

describe("yanıt geç gelirse", () => {
  beforeAll(async () => void (await duzen({}).getir({ madde: "2" }))); // geç yüklenen modüller sahte saatin süresini yemesin
  test("istek arka planda sürer ve saklanır: ilk okuma eldeki metni verir, sonrakiler yeni istek göndermeden güncel metni", async () => {
    const d: Duzen = duzen({ "mevzuat_gov/metin": gecikmeli(() => d, 11_000, () => belge(GOV)) });
    const ilk = await saatle(d, d.getir({ madde: "2" }));
    expect(metni(ilk)).toContain("Bedesten metninin 2. maddesi");
    await saatle(d, Promise.all(d.arkaPlan));
    for (const madde of ["2", "3"]) expect(metni(await d.getir({ madde }))).toContain(`Güncel metninin ${madde}. maddesi`);
    expect(d.gov()).toHaveLength(1);
  });

  test("altı koşut okumada sırada bekleyen yanıtlar da saklanır", async () => {
    let son = -Infinity;
    const d: Duzen = duzen({
      "bedesten/mevzuat_ara": (i) => arama([kunye({ mevzuat_no: String((i.govde as { mevzuat_no: unknown }).mevzuat_no) })]),
      "mevzuat_gov/metin": () => ((son = Math.max(d.saat.now, son + 3_000)), d.saat.bekle(son + 500 - d.saat.now).then(() => belge(GOV))),
    });
    const nolar = ["40001", "40002", "40003", "40004", "40005", "40006"];
    const oku = () => saatle(d, Promise.all(nolar.map((n) => d.getir({ tr_uri: `tr://yonetmelik/${n}`, madde: "2" }))));
    const guncel = (l: Zarf[]): number => l.filter((z) => metni(z).includes("Güncel")).length;
    expect(guncel(await oku())).toBeGreaterThanOrEqual(3);
    await saatle(d, Promise.all(d.arkaPlan));
    expect(guncel(await oku())).toBe(6);
    expect(d.gov()).toHaveLength(6);
  });

  test("hiç gelmeyen yanıt en çok kırk saniye beklenir: askıda söz kalmaz", async () => {
    const d = duzen({ "mevzuat_gov/metin": HIC });
    const basla = d.saat.now;
    await saatle(d, d.getir());
    await saatle(d, Promise.all(d.arkaPlan));
    expect(d.saat.now - basla).toBeGreaterThan(30_000);
    expect(d.saat.now - basla).toBeLessThan(41_000);
  });

  test("arka plan yoksa istek de onuncu saniyede bırakılır, yanıt onu beklemez", async () => {
    const d = duzen({ "mevzuat_gov/metin": HIC });
    const { arkaPlan: _, ...ctx } = d.ctx;
    const z = await saatle(d, d.getir({}, ctx));
    expect(metni(z)).toBe(BEDESTEN);
    expect(d.sure.yanit).toBeLessThan(11_000);
  });

  test("sırada otuz saniyeden çok bekleyecek istek hiç gitmesin diye bekçiye sınır verilir; Bedesten'e verilmez", async () => {
    const d = duzen({});
    await d.getir();
    const [ilk, ...birlikte] = d.giden.map((i) => [i.islem, i.baslama_siniri_ms]);
    expect(ilk).toEqual(["mevzuat_ara", undefined]);
    expect(Object.fromEntries(birlikte)).toEqual({ mevzuat_metni: undefined, metin: 30_000 }); // ikisi aynı anda gider, sıraları yüke bağlıdır
    expect(birlikte).toHaveLength(2);
  });

  test("aynı çağrının canlı geçişi onu ikinci kez sormaz ve beklemez", async () => {
    const d = duzen({ "mevzuat_gov/metin": hata("http_503") });
    await d.getir();
    d.yanitlar["mevzuat_gov/metin"] = HIC;
    const once = d.gov().length;
    const z = await saatle(d, d.getir({ madde: "99" })); // önbellekteki metinde yok: canlıdan yeniden okunur
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(d.sira().filter((i) => i === "bedesten/mevzuat_metni")).toHaveLength(2);
    expect([d.gov().length - once, d.sure.yanit < 11_000]).toEqual([1, true]);
  });

  describe("numarayı üç yönetmelik taşıyorsa", () => {
    const uc = ["KKY", "UY", "CB_YONETMELIK"].map((tur) => ({ ...kunye({ tur }), kimlik: `bedesten_mevzuat:9${tur}` }));
    test("ilk kaydı yanıtlamayan site öbürleri için beklenmez", async () => {
      const d = duzen({ "bedesten/mevzuat_ara": arama(uc), "mevzuat_gov/metin": HIC });
      const z = await saatle(d, d.getir({ madde: "99" }));
      expect(z.durum).toBe("kaynak_erisilemedi");
      expect(d.sira().filter((i) => i === "bedesten/mevzuat_metni")).toHaveLength(3);
      expect([d.gov().length, d.sure.yanit < 20_000]).toEqual([1, true]); // her kayıt beklenseydi 30 saniyeyi geçerdi
      expect(notu(z)).toContain("mevzuat.gov.tr'deki metin kullanılmadı: bu çağrıda daha önce yanıt vermedi, yeniden sorulmadı");
    });

    test.each<[string, Record<string, unknown>, Record<string, Yanit>]>([
      ["madde hiçbirinde yok", { madde: "99" }, {}],
      ["madde ilkinde var", { madde: "2" }, {}],
      ["bütün metin", {}, {}],
      ["Bedesten'in metni de alınamıyor", { madde: "99" }, { "bedesten/mevzuat_metni": hata("http_404") }],
      ["Bedesten'in metni de listesi de alınamıyor", { madde: "2" }, { "bedesten/mevzuat_metni": hata("http_404"), "bedesten/madde_agaci": hata("http_503") }],
      ["Bedesten'in metni boş", { madde: "99" }, { "bedesten/mevzuat_metni": belge("") }],
    ])("asılı kalan site toplamda bir kez, 10 saniye beklenir: %s", async (_durum, girdi, yanitlar) => {
      const d = duzen({ "bedesten/mevzuat_ara": arama(uc), "mevzuat_gov/metin": HIC, ...yanitlar });
      await saatle(d, d.getir(girdi));
      // İkinci bir bekleme 20 saniyeyi geçerdi. Aradaki pay sahte saatin adımlarınındır (ölçülen: 10,2–11,4 sn).
      expect([d.gov().length, d.sure.yanit >= 10_000, d.sure.yanit < 15_000]).toEqual([1, true, true]);
    });
  });
});

describe("günü gazete sayısını tutmayan not", () => {
  const TUTMAYAN = "\n(Ek:RG-28/11/2026-33944) Yeni fıkra."; // doğrusu 33444
  const SOZ = "günü gazete sayısını tutmayan bir not sayılmadı: 28/11/2026 (RG 33944)";
  test("dönen mevzuat.gov.tr metnindeyse notta yazar", async () => {
    const z = await duzen({ "mevzuat_gov/metin": belge(GOV + TUTMAYAN) }).getir();
    expect(metni(z)).toBe(GOV + TUTMAYAN);
    expect(notu(z)).toContain(`işlenmiş son değişiklik 24/5/2025 (RG 32909); ${SOZ}; Bedesten'deki kopya 10/8/2024 (RG 32628) değişikliğinde kalmış. Güncel hâli için 24/5/2025 gününden sonrasını`);
  });
  test("dönen Bedesten metnindeyse «sonraki değişiklikler metinde yok» denmez", async () => {
    const z = await duzen({ "bedesten/mevzuat_metni": belge(BEDESTEN + TUTMAYAN), "mevzuat_gov/metin": hata("http_503") }).getir();
    expect(notu(z)).toContain(`; ${SOZ}. Sonraki değişikliklerin hepsi metinde olmayabilir`);
    expect(notu(z)).not.toContain("sonraki değişiklikler metinde yok");
  });
  test("kullanılmayan sayfadaysa kullanılmama nedeninin yanında yazar", async () => {
    const z = await duzen({ "mevzuat_gov/metin": belge(yaz("Güncel", []) + TUTMAYAN) }).getir();
    expect(notu(z)).toContain(`hangisinin yeni olduğu bilinmiyor; ${SOZ}`);
  });
});

describe("ne saklanır", () => {
  const veri = (metin: string): Belge => ({ kunye: null, mime: "text/html", metin, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] });
  test("mevzuat.gov.tr'nin yalnız yönetmelik ve tebliğ metni; araması ve kanunun yedek metni saklanmaz", () => {
    const saklanir = (tur: number, islem = "metin"): boolean => saklananIstekMi("mevzuat_gov", islem, { tur, no: NO, tertip: "5" });
    expect([3, 7, 8, 9, 21].map((tur) => saklanir(tur))).toEqual([true, true, true, true, true]);
    expect([1, 4, 19].map((tur) => saklanir(tur))).toEqual([false, false, false]);
    expect(saklanir(7, "ara")).toBe(false);
  });

  test("maddesiz sayfa ancak uzunsa saklanır: kısası engel sayfası olabilir", () => {
    const olur = (metin: string): boolean => saklanabilirMi("mevzuat_gov", "metin", veri(metin));
    expect([olur(GOV), olur("Hizmet şu an verilemiyor. ".repeat(60)), olur("1.1. Amaç: bu Tebliğ uygulamayı açıklar. ".repeat(300))]).toEqual([true, false, true]);
  });
});

describe("metnin kaynağını okuyanlar", () => {
  test("kural-dogrula seçilen metnin mevzuat.gov.tr'den geldiğini nottan anlar; kalan Bedesten metni ve doğrulanamayan yedek karışmaz", async () => {
    expect(kapi.GOV_METNI_SOZU).toBe(GOV_METNI_SOZU);
    const oku = async (yanitlar: Record<string, Yanit>): Promise<unknown> => {
      const d = duzen(yanitlar);
      const istemciKur = () => ({ cagir: async (_: string, g: Record<string, unknown>) => ({ structuredContent: await d.getir(g) }), kapat: async () => undefined });
      const k = kapi.kapiKur({ url: new URL("https://kapi.test/mcp"), anahtar: "x", uret, saat: d.saat, istemciKur });
      const s = await k.getir(ayristir(`${ADRES}/m2`));
      return s.kaynak ?? s.kod;
    };
    expect(await oku({})).toBe("mevzuat_gov");
    expect(await oku({ "mevzuat_gov/metin": hata("http_503") })).toBe("bedesten");
    expect(await oku({ "bedesten/mevzuat_metni": hata("http_404") })).toBe("mevzuat_gov");
    expect(await oku({ "bedesten/mevzuat_metni": hata("http_404"), "mevzuat_gov/metin": belge(GOV.replace("MADDE 2", "EK")), "bedesten/madde_getir": belge("MADDE 2 – (1) Listedeki eski madde.") })).toBe("kapi_eslesme_belirsiz"); // metin listedendir
    expect(await oku({ "bedesten/mevzuat_metni": hata("http_404"), "mevzuat_gov/metin": belge(yaz("Yabancı", [YENI], 6, "BAŞKA İŞLER YÖNETMELİĞİ")) })).toBe("kapi_eslesme_belirsiz");
  });

  test("arşivdeki kaydın eskilik notu kaynağına göre yazılır", () => {
    expect(arsivTarihiNotu("mevzuat_gov", GOV, "2026-12-28")).toBe("arşivdeki metin mevzuat.gov.tr'dendir: işlenmiş son değişiklik 24/5/2025 (RG 32909). Güncel hâli için 24/5/2025 gününden sonrasını Resmî Gazete'de arayın");
    expect(arsivTarihiNotu("bedesten", BEDESTEN, "2026-12-28")).toContain("mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628): sonraki değişiklikler metinde yok");
  });

  test("araç açıklaması yeni davranışı söyler ve sınırı aşmaz", () => {
    expect(MEVZUAT_GETIR_TANIMI.description).toContain("Yönetmelik ve tebliğ mevzuat.gov.tr'den, olmazsa Bedesten'den okunur");
    expect(MEVZUAT_GETIR_TANIMI.description.length).toBeLessThanOrEqual(2048);
  });
});

test("bir milyon karakterlik iki metinden seçim ve madde ayıklama iki saniyeyi geçmez", async () => {
  const uzun = (iz: string, notlar: string[]): string => yaz(iz, notlar, 13_000);
  const d = duzen({ "bedesten/mevzuat_metni": belge(uzun("Bedesten", [ESKI])), "mevzuat_gov/metin": belge(uzun("Güncel", [ESKI, YENI])) });
  const basla = performance.now();
  expect(metni(await d.getir({ madde: "12999" }))).toContain("Güncel metninin 12999. maddesi");
  expect(performance.now() - basla).toBeLessThan(2_000);
});

describe("sayfalar aynı metinden sürer", () => {
  const UZUN = (iz: string, notlar: string[]): string => yaz(iz, notlar, 400);
  test("ilk sayfa Bedesten'dense, mevzuat.gov.tr sonra yanıt verse de imleç o metne uygulanır", async () => {
    const d = duzen({ "bedesten/mevzuat_metni": belge(UZUN("Bedesten", [ESKI])), "mevzuat_gov/metin": hata("http_503") });
    const ilk = await d.getir({ max_tokens: 2000 });
    const imlec = ilk.belgeler[0]!.devam_imleci!;
    d.yanitlar["mevzuat_gov/metin"] = belge(UZUN("Güncel", [ESKI, YENI]));
    const ikinci = await d.getir({ max_tokens: 2000, devam_imleci: imlec });
    expect(metni(ikinci)).toContain("Bedesten metninin");
    expect(metni(ikinci)).not.toContain("Güncel metninin");
    expect(notu(ikinci)).toContain("mevzuat.gov.tr'deki metin kullanılmadı: devam_imleci Bedesten'deki kopyanındır");
    expect(metni(await d.getir({ max_tokens: 2000 }))).toContain("Güncel metninin"); // yeni okuma güncel metindendir
  });

  test("ilk sayfa mevzuat.gov.tr'dense ikinci sayfa da ondandır", async () => {
    const d = duzen({ "bedesten/mevzuat_metni": belge(UZUN("Bedesten", [ESKI])), "mevzuat_gov/metin": belge(UZUN("Güncel", [ESKI, YENI])) });
    const imlec = (await d.getir({ max_tokens: 2000 })).belgeler[0]!.devam_imleci!;
    expect(metni(await d.getir({ max_tokens: 2000, devam_imleci: imlec }))).toContain("Güncel metninin");
    expect(d.gov()).toHaveLength(1);
  });

  // Ham baytlar her istekte oynayabilir (sayfadaki saat, oturum anahtarı); imleç metnin ofsetidir, metin aynıysa sayfa sürer.
  test.each([["mevzuat.gov.tr'nin", "Güncel"], ["Bedesten'in", "Bedesten"]])("%s baytları değişir, metni aynı kalırsa ikinci sayfa sürer", async (_ad, iz) => {
    /** Her çağrı önbelleği boş, yeni bir düzendir. */
    const kur = (sus: string): Duzen =>
      duzen({ "bedesten/mevzuat_metni": belge(UZUN("Bedesten", [ESKI]), sus), "mevzuat_gov/metin": iz === "Güncel" ? belge(UZUN("Güncel", [ESKI, YENI]), sus) : hata("http_503") });
    const tam = metni(await kur("").getir());
    const ilk = (await kur("<!-- 09.00 -->").getir({ max_tokens: 2000 })).belgeler[0]!;
    const ikinci = metni(await kur("<!-- 09.05 -->").getir({ max_tokens: 2000, devam_imleci: ilk.devam_imleci! }));
    expect(ikinci).toContain(`${iz} metninin`);
    expect(tam.startsWith(ilk.metin + ikinci)).toBe(true);
  });

  test("metin değiştiyse imleç yine reddedilir", async () => {
    const kur = (notlar: string[]): Duzen => duzen({ "bedesten/mevzuat_metni": belge(UZUN("Bedesten", [ESKI])), "mevzuat_gov/metin": belge(UZUN("Güncel", notlar)) });
    const ilk = (await kur([ESKI, YENI]).getir({ max_tokens: 2000 })).belgeler[0]!;
    await expect(kur([ESKI, YENI, "(Ek:RG-1/7/2026-33297)"]).getir({ max_tokens: 2000, devam_imleci: ilk.devam_imleci! })).rejects.toThrow(/imleç bu belgeye ait değil/);
  });
});

describe("toplu çağrının payı", () => {
  const kos = async (bos: number, bedestenGecikir = false) => {
    const d = duzen({}, bedestenGecikir ? await cagriAnahtari("bedesten", "mevzuat_metni", { mevzuat_id: `9${NO}` }) : null);
    const pay = payKur(d.ctx);
    const dolu = pay.ayir({ toplam: ISTEK_PAYI - 2 - bos, karar: 0, okuma: 0 }, []);
    const is = pay.ayir({ toplam: 2, karar: 0, okuma: 0 }, ["bedesten"], true);
    if (!dolu.tamam || !is.tamam) throw new Error("pay ayrılamadı");
    return { d, z: await d.getir({ madde: "1" }, is.pay.ctx) };
  };

  test.each([
    ["KHK", "KHK", "tr://khk/20237"],
    ["CBK", "CB_KARARNAME", "tr://cbk/20237"],
  ])("%s yedeği işin kendi payından gider: boşta pay gerekmez", async (_ad, tur, tr_uri) => {
    const d = duzen({ "bedesten/mevzuat_ara": arama([kunye({ tur })]), "bedesten/mevzuat_metni": hata("http_404") });
    const pay = payKur(d.ctx);
    const dolu = pay.ayir({ toplam: ISTEK_PAYI - 3, karar: 0, okuma: 0 }, []);
    const is = pay.ayir({ toplam: 3, karar: 0, okuma: 0 }, ["bedesten"], true);
    if (!dolu.tamam || !is.tamam) throw new Error("pay ayrılamadı");
    const z = await d.getir({ tr_uri }, is.pay.ctx);
    expect(metni(z)).toContain("Güncel metninin 1. maddesi");
    expect(is.pay.iz().reddedilen).toBe(0);
  });

  test("boşta pay varsa güncel metin istenir", async () => {
    const { d, z } = await kos(1);
    expect(metni(z)).toContain("Güncel");
    expect(d.giden).toHaveLength(3);
  });

  test.each([["Bedesten önce varırsa", false], ["mevzuat.gov.tr önce varırsa", true]])("pay bittiyse Bedesten'in yeri harcanmaz: eldeki metin uyarısıyla döner (%s)", async (_ad, bedestenGecikir) => {
    const { d, z } = await kos(0, bedestenGecikir);
    expect(metni(z)).toContain("Bedesten metninin 1. maddesi");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]);
    expect(d.sira()).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(notu(z)).toContain("mevzuat.gov.tr'deki metin kullanılmadı: bu toplu çağrıda istenemedi, ayrı bir çağrıda okunabilir");
  });
});
