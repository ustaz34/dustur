// `toplu_sorgu` kabul ölçütü K4 (plan Görev 7; tasarım §5) ve K6'nın gerçek depolarla koşan bölümü. Workers çalışma zamanında: gerçek `KovaBekcisi`, KV, R2 ve D1; kaynak ve saat sahtedir (`bekci-ortami.ts`).
//
// Beklenen sayılar tasarımdan ve `sources/bedesten.yaml`den elle yazılıdır, koddan okunmaz: 3,5 sn aralık, 5 jeton, 22 sn'de bir dolum, çağrı başına 12 istek ve 3 karar isteği.
//
// Çağrıların saati Bedesten bekçisinin sahte saatidir: bekçi beklediği aralığı atladıkça çağrıların 45 saniyesi de geçer. Böylece elli çağrının çoğu, canlıda olacağı gibi, sırada beklerken süresini doldurur.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../src/araclar/baglam";
import { topluSorguKaydet } from "../../src/araclar/toplu-sorgu";
import type { BekciUcu } from "../../src/federasyon";
import type { TrIsciYaniti } from "../../src/kaynak/cagir";
import { manifestler } from "../../src/manifestler";
import { sha256Hex } from "../../src/ozet";
import type { Saat } from "../../src/saat";
import { ARAMA, basari, bekciAl, butunBekcileriHazirla, hata, ortamiBitir, ortamiKur, tamamlat, type IstekKaydi, type KaynakOrtami, type SahteSaat } from "../yardimci/bekci-ortami";
import { ornekOge } from "../yardimci/kunye-ornek";
import { isaretliGirdi, sizanlar, sozcuk } from "./kabul-girdileri";

type Json = any;
const ARALIK_MS = 3_500;
const JETON = { kapasite: 5, dolum_ms: 22_000 };

let ortam: KaynakOrtami;
let gunluk: string[];
let hataCasusu: { mock: { calls: unknown[][] } };
beforeEach(async () => {
  ortam = await ortamiKur();
  gunluk = [];
  hataCasusu = vi.spyOn(console, "error"); // `ortamiKur`un casusudur: bekçinin hata satırlarını o toplar
  for (const ad of ["log", "info", "warn", "debug"] as const) vi.spyOn(console, ad).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
  await butunBekcileriHazirla(ortam, manifestler);
});
afterEach(() => ortamiBitir(ortam));
const hataSatirlari = (): string[] => hataCasusu.mock.calls.map((a) => a.map((v) => (v instanceof Error ? `${v.message} ${v.stack}` : String(v))).join(" "));

/** Kovanın sahte saatini okur; süresi dolan zamanlayıcı kovanın saatini ilerletmez, yalnız kendisi çözülür. */
class CagriSaati implements Saat {
  constructor(private readonly kova: SahteSaat) {}
  simdi(): number {
    return this.kova.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    const hedef = this.kova.now + ms;
    return new Promise((coz) => {
      const yokla = (): void => (iptal?.aborted === true || this.kova.now >= hedef ? coz() : void setTimeout(yokla, 5));
      yokla();
    });
  }
}

/** Kaynak: her kanun ve karar vardır; kanunların son maddesi 40'tır. */
async function yanitla({ kaynak, islem, govde }: IstekKaydi): Promise<TrIsciYaniti> {
  const g = govde as Json;
  if (islem === "mevzuat_ara") {
    const no = g.mevzuat_no ?? "4857";
    return basari({ ogeler: [{ ...ornekOge("mevzuat_gov", 1), kaynak: "bedesten", kimlik: `bedesten_mevzuat:K${no}`, mevzuat_no: no, ad: `SENTETİK KANUN ${no}`, tur: "KANUN", resmi_link: `https://bedesten.invalid/${no}`, tr_uri: `tr://kanun/${no}` }], toplam: 1, uyarilar: [] });
  }
  if (islem === "madde_agaci") return basari({ ogeler: [], toplam: 0, uyarilar: [] });
  if (islem === "ara") return ARAMA(3, kaynak);
  const metin = "MADDE 5 – isaretmetin hükmü.\n\nMADDE 40 – Yürürlük.";
  const ham = new TextEncoder().encode(metin);
  return basari({ kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: btoa(String.fromCharCode(...ham)), uyarilar: [] });
}

const arkaPlan: Promise<unknown>[] = [];
/** Oturumun bekçiye gönderdiği istekler; geri çevrilenler de sayılır. Aracın kendi sayacından bağımsızdır. */
type Giden = { istek: number; karar: number };
type Oturum = { cagir: (girdi: unknown) => Promise<CallToolResult>; giden: Giden };
/** Yeni MCP oturumu: araç kendi sunucusuna kaydedilir. `arsiv` verilmezse gerçek arşiv (D1) açıktır. */
async function oturum(o: Partial<AracBaglami> = {}): Promise<Oturum> {
  const giden: Giden = { istek: 0, karar: 0 };
  let cagir: ((girdi: unknown) => Promise<CallToolResult>) | undefined;
  const server = { registerTool: (_: string, __: unknown, islev: typeof cagir) => void (cagir = islev) } as unknown as McpServer;
  const bekciler = new Map(await Promise.all([...ortam.saatler.keys()].map(async (kova) => [kova, await bekciAl(ortam, kova, manifestler)] as const)));
  const bekci = (kova: string): BekciUcu => ({
    durum: () => bekciler.get(kova)!.durum(),
    cagir: (istek) => {
      giden.istek++;
      if (kararMi(istek)) giden.karar++;
      return bekciler.get(kova)!.cagir(istek);
    },
  });
  topluSorguKaydet(server, { env, manifestler, bekci, saat: new CagriSaati(ortam.saatler.get("bedesten")!), arkaPlan: (soz) => void arkaPlan.push(soz), ...o });
  return { cagir: (girdi) => cagir!(girdi), giden };
}

type TopluSatiri = Record<"is" | "tam" | "yarim" | "yapilamayan" | "gecersiz" | "istek" | "karar" | "satir" | "sure_ms", number>;
const topluSatirlari = (): TopluSatiri[] => gunluk.filter((s) => s.includes('"olay":"toplu"')).map((s) => JSON.parse(s) as TopluSatiri);
const topla = (sayilar: readonly number[]): number => sayilar.reduce((t, n) => t + n, 0);

const kararMi = ({ kaynak, islem }: Pick<IstekKaydi, "kaynak" | "islem">): boolean => kaynak === "bedesten" && (islem === "ara" || islem === "getir");
/** Bedesten'e giden isteklerin aralığı ve jetonu: herhangi iki gönderim arasındaki karar isteği, dolu kova ile o sürede dolanı aşamaz. */
function bedesteniDenetle(istekler: readonly IstekKaydi[]): void {
  const zamanlar = istekler.filter((i) => i.kaynak === "bedesten").map((i) => i.zaman).sort((a, b) => a - b);
  const araliklar = zamanlar.slice(1).map((z, i) => z - zamanlar[i]!);
  expect(araliklar.filter((ms) => ms < ARALIK_MS)).toEqual([]);
  const kararlar = istekler.filter(kararMi).map((i) => i.zaman).sort((a, b) => a - b);
  for (const [i, bas] of kararlar.entries()) {
    for (const [j, son] of kararlar.entries()) if (j >= i) expect(j - i + 1, `${bas}–${son} arasında karar isteği`).toBeLessThanOrEqual(JETON.kapasite + Math.floor((son - bas) / JETON.dolum_ms));
  }
}
/** Hiçbir oturum payını aşmaz ve her çağrının günlük satırı, o oturumun bekçiye gönderdiğini yazar. Satır hangi oturumun olduğunu söylemez: iki yan sıralanıp karşılaştırılır. */
function paylariDenetle(satirlar: readonly TopluSatiri[], gidenler: readonly Giden[]): void {
  for (const { istek, karar } of [...satirlar, ...gidenler]) {
    expect(istek).toBeLessThanOrEqual(12);
    expect(karar).toBeLessThanOrEqual(3);
  }
  const sirala = (liste: readonly Giden[]): string[] => liste.map(({ istek, karar }) => `istek ${istek}, karar ${karar}`).sort();
  expect(sirala(satirlar)).toEqual(sirala(gidenler));
}

const karar = (ad: string, metin: string, o: Json = {}): Json => ({ ad, arac: "karar_ara", girdi: { metin, ...o } });
/** `n`. oturumun girdisi: üçte biri karar aramasından, üçte biri atıftan başlar, üçte biri karışıktır. Sözler ve kanunlar oturuma özgüdür: önbellek ve tek uçuş istek düşürmesin. */
function oturumGirdisi(n: number): Json {
  const s = (i: number): string => sozcuk((n * 19 + i) % 1000);
  const kanun = (i: number): string => String(3000 + n * 5 + i);
  const aramalar = [karar("k1", `"${s(1)}"`), karar("k2", `${s(2)} ${s(3)}`), karar("k3", `"${s(4)}"`), karar("k4", `"${s(5)}"`, { mahkeme_duzeyi: ["anayasa"] }), { ad: "k5", arac: "mevzuat_ara", girdi: { ifade: `${s(6)} şartları` } }, { ad: "k6", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: s(7) } }];
  const atiflar = [
    ...[0, 1, 2, 3].map((i) => ({ ad: `a${i + 1}`, atif: `${kanun(i)} sayılı Kanun m. ${i % 2 === 0 ? 5 : 900}`, konu: `${s(10 + i)} şartları` })),
    { ad: "a5", atif: `Yargıtay 9. HD, 2022/${1000 + n} E., 2023/${2000 + n} K.`, konu: s(14) },
  ];
  const belgeler = [{ ad: "b1", tr_uri: `tr://kanun/${kanun(4)}/m5` }, { ad: "b2", kimlik: `bedesten:belge-${n}` }];
  return [{ aramalar }, { atiflar }, { atiflar: atiflar.slice(0, 2), aramalar: aramalar.slice(0, 2), belgeler }][n % 3];
}

describe("K4: kaynak aralığı ve istek payı", () => {
  test("elli_eszamanli_cagrida_aralik_korunur", async () => {
    ortam.yanitlayici = yanitla;
    const oturumlar = await Promise.all(Array.from({ length: 50 }, () => oturum({ arsiv: null })));
    const sonuclar = await tamamlat(ortam, ...oturumlar.map(({ cagir }, n) => cagir(oturumGirdisi(n))));
    await tamamlat(ortam, ...arkaPlan.splice(0));

    expect(sonuclar.filter((s) => s.isError === true)).toEqual([]);
    bedesteniDenetle(ortam.istekler);
    expect(ortam.enFazlaEszamanli.get("bedesten")).toBe(1);
    const satirlar = topluSatirlari();
    expect(satirlar).toHaveLength(50);
    paylariDenetle(satirlar, oturumlar.map((o) => o.giden));
    expect(topla(satirlar.map((s) => s.istek))).toBeGreaterThanOrEqual(ortam.istekler.length); // kaynağın gördüğü her istek bir çağrının payındandır
    expect(topla(satirlar.map((s) => s.karar))).toBeGreaterThanOrEqual(ortam.istekler.filter(kararMi).length);
    // Yük gerçektir: kova bütün sürede çalıştı, jeton bitti ve çağrıların çoğu geri çevrildi.
    expect(ortam.istekler.filter((i) => i.kaynak === "bedesten").length).toBeGreaterThanOrEqual(12);
    expect(ortam.istekler.filter(kararMi).length).toBeGreaterThanOrEqual(5);
    expect(satirlar.filter((s) => s.yapilamayan > 0).length).toBeGreaterThanOrEqual(25);
  }, 120_000);

  // Elli çağrıda payı bekçinin sırası sınırlar. Tek başına koşan dolu çağrı 12 isteği ve 3 karar isteğini sonuna kadar kullanır, aşmaz.
  test("yalniz_cagri_payini_doldurur_asmaz", async () => {
    ortam.yanitlayici = yanitla;
    const s = (i: number): string => sozcuk(950 + i);
    for (const girdi of [
      { aramalar: [...[0, 1, 2, 3, 4].map((i) => karar(`k${i}`, `"${s(i)}"`)), ...[5, 6, 7].map((i) => karar(`y${i}`, `${s(i)} ${s(i + 10)}`, { mahkeme_duzeyi: ["anayasa"] })), { ad: "u", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: s(20) } }] },
      { atiflar: Array.from({ length: 20 }, (_, i) => ({ ad: `a${i}`, atif: i % 4 === 3 ? `Yargıtay 9. HD, 2021/${500 + i} E., 2022/${600 + i} K.` : `${8000 + i} sayılı Kanun m. ${i % 2 === 0 ? 5 : 900}`, konu: s(30 + i) })) },
    ]) {
      gunluk = [];
      const { cagir, giden } = await oturum({ arsiv: null });
      const [sonuc] = await tamamlat(ortam, cagir(girdi));
      await tamamlat(ortam, ...arkaPlan.splice(0));
      expect(sonuc.isError).not.toBe(true);
      paylariDenetle(topluSatirlari(), [giden]);
      expect(giden.istek).toBeGreaterThanOrEqual(10);
    }
    expect(ortam.istekler.filter(kararMi).length).toBeGreaterThanOrEqual(3);
    bedesteniDenetle(ortam.istekler);
  }, 60_000);
});

describe("K6: günlük, gerçek arşiv ve depolarla", () => {
  // `kabul.test.ts`te arşiv kolları sahtedir. Burada D1, KV ve R2 gerçektir; gömme modeli yoktur, arşivin hata satırları da yazılır.
  /** Bir çağrının işaret taşıyan günlük satırları. */
  async function isaretliCagri(yanitlayici: KaynakOrtami["yanitlayici"]): Promise<string[]> {
    ortam.yanitlayici = yanitlayici;
    gunluk = [];
    const { cagir } = await oturum();
    const [sonuc] = await tamamlat(ortam, cagir(isaretliGirdi()));
    await tamamlat(ortam, ...arkaPlan.splice(0));
    expect(sonuc.isError).not.toBe(true);
    expect(topluSatirlari()).toHaveLength(1);
    expect(gunluk.length).toBeGreaterThan(3);
    return sizanlar([...gunluk, ...hataSatirlari()]);
  }

  test("gercek_arsivde_gunlukte_sorgu_yok", async () => {
    const kimliksiz = (satirlar: string[]): string[] => sizanlar(satirlar.map((s) => s.replaceAll("isaretkimlik", ""))); // kimliği alttaki test denetler
    expect(kimliksiz(await isaretliCagri(yanitla))).toEqual([]);
    expect(kimliksiz(await isaretliCagri(() => hata("http_503", "isarethata")))).toEqual([]);
  }, 60_000);

  // Günlüğe künye yazılmaz, yalnız sayılar (plan Global Constraints; tasarım §2). Karar kimliği künyedir ve bu işte ajanın girdisidir.
  test("gercek_arsivde_gunlukte_kimlik_yok", async () => {
    expect((await isaretliCagri(yanitla)).filter((s) => s.includes("isaretkimlik"))).toEqual([]);
  }, 60_000);
});
