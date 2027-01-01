// Kapı Worker'ı (Task 11): OAuth 2.1 sağlayıcı + MCP sunucusu (McpAgent) + sahip doğrulaması.
//
// Akış:
//   /mcp           → OAuthProvider Bearer'ı doğrular (KV'deki belirteç ya da geliştirme anahtarı) → HukukMCP (Durable Object);
//                    MCP 2026-07-28 ve sonrası (`yeniSurumMu`) → durumsuz yol (yeni-protokol.ts): aynı araçlar, ek olarak yetenekler (yetenekler.ts)
//   /authorize     → varsayılan işleyici: Cloudflare Access JWT'si + sahip e-postası + onay ekranı (bkz. authorize.ts)
//   /oauth/*       → OAuthProvider (belirteç, istemci kaydı), /.well-known/* → keşif bilgileri
//                    `/oauth/register` ve `/oauth/token` önce IP başına hız sınırından geçer (R3 I-1; bağlama `OAUTH_HIZ_SINIRI`, aşımda 429);
//                    Access yapılandırılmamışken `/oauth/register` kapalıdır (403, KV'ye yazılmaz: `kayitKapaliYaniti`); ikisinin gövdesi 16 KiB ile sınırlıdır (413)
//
// Ölçüm Worker'ı (olcum-giris.ts) ayrıdır ve bu girişe bağlanmaz.
//
// AÇILIŞ: Cloudflare paketi 1 saniyede derleyip üst düzeyini çalıştıramazsa yayını reddeder (10021; docs/kurulum.md "Açılış süresi"). Araçların, kuyruğun ve cron'un kodu bu yüzden ilk kullanımda
// (`await import`), kaynak katmanı (`kaynak/`, adaptörler) bekçinin ilk gönderiminden önce (`bekci.ts`) çalıştırılır. Onların üst düzeyi isteğin içinde koşar: orada söz, akış, zamanlayıcı gibi isteğe bağlı bir nesne
// kurulmaz, kurulursa sonraki istekte hata verir.
// Ertelenen, yüklemenin kendisi değil çalıştırmadır: paketlenmiş betikte bu modüller ayrı dosya değildir, kodları `index.js`in içinde kalır ve onunla birlikte derlenir (ayrı dosya olan yalnız PDF.js ile gömülü JSON'lardır).
// Kaynak katmanını ertelemek açılış süresini ölçülebilir biçimde kısaltmadı (yerel ölçüm, 25 Aralık 2026); kazancı açılıştaki bellektir. Betiğin boyunu ancak koddan çıkarmak küçültür (`wrangler.jsonc` `alias`).

import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { env } from "cloudflare:workers";

import { arizaNotu, yonergeyeEkle } from "./ariza";
import type { ArsivMesaji } from "./arsiv/tipler";
import { varsayilanIsleyici } from "./authorize";
import type { Env } from "./env";
import { iletiGirisiniDenetle, istekOzetleri, KOPUS_ILETISI, KOPUS_ILETISI_YAZAN, kopanAkisiTamamla, type IstekOzeti, type Kimlik } from "./eski-akis";
import { erisimAyari, gelistirmeAnahtariGecerliMi } from "./erisim";
import { manifestler } from "./manifestler";
import { sunucuYonergesi } from "./yonerge";

export { KovaBekcisi } from "./bekci";
export { GazeteKapisi } from "./gazete-kapisi";
export type { Env } from "./env";

/** Her belirteç bu adrese bağlanır (RFC 9728/8707). Modül yüklenirken okunur. */
const MCP_KAYNAGI = env.MCP_RESOURCE;

/**
 * Dinamik olarak kaydolan istemcilerin ömrü (saniye): 90 gün. Kayıt kimlik doğrulamasızdır; süresi dolan kayıtlar KV'den
 * silinir, böylece sahipsiz istemciler birikmez. Kütüphanenin varsayılanı da 90 gündür; değer burada bilerek açık yazılır.
 * `/oauth/register` ve `/oauth/token` ayrıca IP başına hız sınırına tabidir (`oauthHizSiniri`; WAF kuralı workers.dev'de tanımlanamadığından kod düzeyinde).
 * Access yapılandırılmamışken kayıt hiç açılmaz (`kayitKapaliYaniti`).
 */
export const ISTEMCI_KAYIT_OMRU_SN = 90 * 24 * 60 * 60;

/** Dinamik istemci kaydı (DCR) ucu. */
const KAYIT_YOLU = "/oauth/register";
/**
 * Girişsiz iki ucun gövde sınırı. Kütüphane kayıtta 1 MiB'a izin verir (tek adres dakikada 10 MB'ı KV'ye 90 günlüğüne yazabilirdi), belirteç isteğini ise istemciyi tanımadan sınırsız okur. İkisinin de olağan isteği
 * birkaç KiB'ı geçmez.
 */
export const OAUTH_GOVDE_AZAMI_BAYT = 16 * 1024;

/** Sürüm: package.json ile elle senkron tutulur. */
const SUNUCU = { name: "loop-hukuk", title: "Düstur", version: "0.1.0" }; // `name` kayıtlı bağlantılarda durur, değişmez; ürünün adı `title`dadır
/** Bağlama kısa kurulumda yoktur (tip var der). */
const yonerge = (ortam: { ARSIV_SICAK?: unknown }): string => sunucuYonergesi(manifestler, ortam.ARSIV_SICAK !== undefined);

/**
 * MCP sunucusu. Her MCP oturumu için bir Durable Object örneği.
 * `McpAgent` agents 0.37'de "feature-frozen" işaretlidir; sözleşme (Task 11) bunu seçtiği için kullanılır ve
 * geçiş (createMcpHandler) ayrı bir karardır.
 */
export class HukukMCP extends McpAgent<Env> {
  server = new McpServer(SUNUCU, { instructions: yonerge(this.env) });

  async init(): Promise<void> {
    const [{ araclariKaydet }, not] = await Promise.all([import("./araclar"), arizaNotu(this.env.KUNYE_KV, Date.now())]);
    // Sunucu alanı eşzamanlı kurulur ve KV'yi bekleyemez; arıza varsa yönergesi ikinci satırla yeniden kurulur (araçlar ondan sonra kaydedilir).
    if (not !== null) this.server = new McpServer(SUNUCU, { instructions: yonergeyeEkle(yonerge(this.env), not) });
    // Yeniden kurulan sunucuya uygulanmalı: öncekine takılan denetim onunla birlikte gider.
    iletiGirisiniDenetle(this.server, (id) => this.ctx.waitUntil(this.ctx.storage.put(iptalAnahtari(id), true)));
    // Künye önbelleği ve ham arşiv yazımları yanıtı geciktirmesin: isolate yanıttan sonra da canlı kalır (`ctx.waitUntil`).
    araclariKaydet(this.server, { env: this.env, manifestler, arkaPlan: (is) => this.ctx.waitUntil(is) });
  }

  /** Kopan akış için (RPC): bu kimliklerden istemcinin iptal ettikleri. Kayıt okununca silinir. */
  async iptalEdilenler(kimlikler: Kimlik[]): Promise<Kimlik[]> {
    const bulunan: Kimlik[] = [];
    for (const id of kimlikler) if (await this.ctx.storage.delete(iptalAnahtari(id))) bulunan.push(id);
    return bulunan;
  }
}

/** `agents`in depo anahtarlarıyla (`__mcp_…`, `cf_…`) çakışmaz; 5 ile "5" ayrı kimliktir. */
const iptalAnahtari = (id: Kimlik): string => `iptal:${JSON.stringify(id).slice(0, 256)}`;

const eskiYol = HukukMCP.serve("/mcp");
/** `agents`in ileti sınırı; daha büyüğünü o reddeder, gövde burada okunmaz. */
const ESKI_GOVDE_AZAMI = 4 * 1024 * 1024;

/**
 * Yazabilen araçlar (`readOnlyHint` olmayanlar), sunucunun kendi `tools/list` yanıtından. Yalnız kopuşta çağrılır; öğrenilemezse `null` (her araç yazabilir sayılır).
 */
async function yazabilenAraclar(ortam: Env): Promise<ReadonlySet<string> | null> {
  try {
    const { sunucuyaSor } = await import("./yeni-protokol");
    const { araclariKaydet } = await import("./araclar");
    const sunucu = new McpServer(SUNUCU);
    araclariKaydet(sunucu, { env: ortam, manifestler, arkaPlan: () => {} });
    const yanit = await sunucuyaSor(sunucu, "tools/list", {});
    if (!("result" in yanit)) return null;
    const araclar = yanit.result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    return new Set(araclar.filter((a) => a.annotations?.readOnlyHint !== true).map((a) => a.name));
  } catch {
    return null;
  }
}

/** Yanıtsız kalan isteklerin hata iletileri; istemcinin iptal ettikleri atlanır. */
async function kopusHatalari(ortam: Env, oturum: string | null, kalan: IstekOzeti[]): Promise<{ id: Kimlik; mesaj: string }[]> {
  let iptal: Kimlik[] = [];
  try {
    if (oturum !== null) {
      const nesne = ortam.MCP_OBJECT.getByName(`streamable-http:${oturum}`) as unknown as Pick<HukukMCP, "iptalEdilenler">;
      iptal = await nesne.iptalEdilenler(kalan.map((i) => i.id));
    }
  } catch {
    // nesneye ulaşılamadı: iptal bilinmiyor, hata eklenir (iptal etmiş istemci onu yok sayar)
  }
  const kalanlar = kalan.filter((i) => !iptal.includes(i.id));
  if (kalanlar.length === 0) return [];
  const yazan = kalanlar.some((i) => i.arac !== undefined) ? await yazabilenAraclar(ortam) : null;
  return kalanlar.map(({ id, arac }) => ({ id, mesaj: arac !== undefined && (yazan === null || yazan.has(arac)) ? KOPUS_ILETISI_YAZAN : KOPUS_ILETISI }));
}

/** Eski yol: `McpAgent`in POST akışı kopup boş kapanırsa yanıtsız isteklere hata eklenir (`eski-akis.ts`). */
async function eskiYolYaniti(istek: Request, ortam: Env, ctx: ExecutionContext): Promise<Response> {
  const okunur = istek.method === "POST" && !(Number(istek.headers.get("content-length")) > ESKI_GOVDE_AZAMI);
  const kopya = okunur ? istek.clone() : null;
  const yanit = await eskiYol.fetch(istek, ortam, ctx);
  if (kopya === null) return yanit;
  if (yanit.status !== 200 || !yanit.headers.get("content-type")?.startsWith("text/event-stream")) {
    ctx.waitUntil(kopya.body?.cancel().catch(() => undefined) ?? Promise.resolve());
    return yanit;
  }
  let istekler: IstekOzeti[] = [];
  try {
    istekler = istekOzetleri(await kopya.json());
  } catch {
    return yanit;
  }
  const oturum = yanit.headers.get("mcp-session-id") ?? istek.headers.get("mcp-session-id");
  return kopanAkisiTamamla(yanit, istekler, (kalan) => kopusHatalari(ortam, oturum, kalan));
}

/**
 * İstek MCP 2026-07-28 ya da sonrasını mı konuşuyor? O sürümden beri her istek sürümünü başlıkta taşır; eski sürümlerin değerleri tarih olarak daha küçüktür, 2025-06-18 öncesi başlığı hiç göndermez.
 * Yalnız başlığa bakılır, gövde okunmaz: eski sürümle bağlanan istemcinin isteği `McpAgent`e el değmeden gider. `YENI_PROTOKOL=kapali` yeni yolu kapatır; o zaman `McpAgent` sürümü reddeder ve istemci `initialize`a döner.
 */
export const yeniSurumMu = (istek: Request, ortam: Pick<Env, "YENI_PROTOKOL">): boolean => {
  const surum = istek.headers.get("mcp-protocol-version") ?? "";
  return /^\d{4}-\d\d-\d\d$/.test(surum) && surum >= "2026-07-28" && ortam.YENI_PROTOKOL !== "kapali";
};

async function yeniYol(istek: Request, ortam: Env, ctx: ExecutionContext): Promise<Response> {
  const { yeniProtokolYaniti } = await import("./yeni-protokol");
  const { araclariKaydet, YETENEKLER } = await import("./araclar");
  // Yönerge yalnız `server/discover`da gider: öbür istekler KV'yi beklemez.
  const not = istek.headers.get("mcp-method") === "server/discover" ? await arizaNotu(ortam.KUNYE_KV, Date.now()) : null;
  return yeniProtokolYaniti(istek, {
    sunucu: SUNUCU,
    yonerge: yonergeyeEkle(yonerge(ortam), not),
    yetenekler: YETENEKLER,
    sunucuKur: () => {
      const server = new McpServer(SUNUCU);
      araclariKaydet(server, { env: ortam, manifestler, arkaPlan: (is) => ctx.waitUntil(is) });
      return server;
    },
  });
}

// Yabancı `Origin` bilerek reddedilmez: kimlik çerezle değil taşıyıcı belirteçle verildiği için tarayıcıdan sömürülemez, katı bir liste ise masaüstü istemcileri kırabilir.
const saglayici = new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: { fetch: async (istek, ortam, ctx) => (yeniSurumMu(istek, ortam) ? yeniYol(istek, ortam, ctx) : eskiYolYaniti(istek, ortam, ctx)) },
  defaultHandler: varsayilanIsleyici,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: KAYIT_YOLU,
  clientRegistrationTTL: ISTEMCI_KAYIT_OMRU_SN,
  resourceMetadata: { resource: MCP_KAYNAGI },
  // KV'de bulunmayan Bearer değerleri buraya düşer: yalnız ORTAM="gelistirme" iken geliştirme anahtarı kabul edilir;
  // başka her durumda null (401 invalid_token).
  async resolveExternalToken({ token, env: ortam }) {
    if (await gelistirmeAnahtariGecerliMi(ortam, token)) {
      return { props: { rol: "gelistirme" }, audience: MCP_KAYNAGI };
    }
    return null;
  },
});

/** Hız sınırlı (kimlik doğrulamasız) OAuth yolları; yalnız POST sayılır (CORS ön kontrolü `OPTIONS` ve keşif `GET`'leri sayılmaz). */
const HIZ_SINIRLI_YOLLAR: ReadonlySet<string> = new Set([KAYIT_YOLU, "/oauth/token"]);

/** Isolate başına durum: "bağlama yok" günlüğü her istekte değil, isolate başına BİR kez yazılır (istek başına günlük sele döner). Testler kendi nesnesini verir. */
export type HizSiniriDurumu = { baglamaYokBildirildi: boolean };
const ISOLATE_DURUMU: HizSiniriDurumu = { baglamaYokBildirildi: false };

const HEKSTET = /^[0-9a-f]{1,4}$/;

/**
 * Hız sınırı sayacı için istemci adresi anahtarı (N-5). IPv4 olduğu gibi; IPv6 `/64` ÖNEKİNE indirilir (`2001:db8:1:2::/64`): bir son kullanıcıya genellikle bir /64 verilir ve adres
 * döndürerek (aynı /64'ten 2^64 adres) sınır aşılırdı. `::ffff:a.b.c.d` (IPv4'ün IPv6 gösterimi) IPv4 anahtarıyla aynı sayaca düşer; bölge kimliği (`%eth0`) atılır. Çözülemeyen biçim
 * (bozuk adres) OLDUĞU GİBİ döner: kendi sayacını alır, başkasının sayacını paylaşmaz.
 */
export function hizSiniriAnahtari(ip: string): string {
  if (!ip.includes(":")) return ip;
  let adres = ip.toLowerCase();
  const bolge = adres.indexOf("%");
  if (bolge !== -1) adres = adres.slice(0, bolge);
  const eslenik = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(adres);
  if (eslenik !== null) return eslenik[1]!;
  if (adres.includes(".")) return ip; // başka gömülü IPv4 biçimleri çözülmez
  const bolumler = adres.split("::");
  if (bolumler.length > 2) return ip;
  const hekstetler = (m: string): string[] => (m === "" ? [] : m.split(":"));
  const bas = hekstetler(bolumler[0]!);
  const son = bolumler.length === 2 ? hekstetler(bolumler[1]!) : [];
  const eksik = 8 - bas.length - son.length;
  if (bolumler.length === 2 ? eksik < 1 : eksik !== 0) return ip;
  const tam = [...bas, ...Array<string>(bolumler.length === 2 ? eksik : 0).fill("0"), ...son];
  if (tam.length !== 8 || !tam.every((h) => HEKSTET.test(h))) return ip;
  return `${tam
    .slice(0, 4)
    .map((h) => parseInt(h, 16).toString(16))
    .join(":")}::/64`;
}

/**
 * `/oauth/register` ve `/oauth/token` için IP başına hız sınırı (R3 I-1): kayıt ucu kimlik doğrulamasızdır (DCR) ve her çağrı 90 gün TTL'li bir KV yazımıdır; kod düzeyinde sınır olmadan
 * döngüyle KV kirletilir/maliyet doğar. Workers `ratelimit` bağlaması (`OAUTH_HIZ_SINIRI`) kullanılır: WAF hız kuralı `workers.dev` ana bilgisayar adında tanımlanamaz, bağlama ek ücret getirmez.
 *
 *   - Anahtar `<yol>|<ip>` (IPv6'da `/64` öneki: `hizSiniriAnahtari`): iki uç ayrı sayaçtır; yalnız yol ve Cloudflare'in eklediği `cf-connecting-ip` girer (sorgu, gövde, başlık değeri girmez).
 *   - IP başlığı yoksa (yerel `wrangler dev`, testler) sınırlanmaz: atfedilecek istemci yoktur; Cloudflare her isteğe başlığı koyar.
 *   - Bağlama yoksa ya da çağrısı hata verirse istek GEÇER (fail-open): sınırlayıcı arızası sahibin girişini kilitlememeli; günlüğe yalnız sabit `{olay:"hiz_siniri_hatasi"}` yazılır.
 *   - Bağlamanın YOKLUĞU ise yayımlanan kapıda bir YAPILANDIRMA HATASIDIR (sınır gerçek bir bağlamadır; bayat/eksik `wrangler.yerel.jsonc` onu hatasız düşürür: `npm run yapilandirma-esitligi`
 *     bunu yakalar): isolate başına BİR kez sabit `{olay:"hiz_siniri_baglamasi_yok"}` yazılır (`console.error`; ayrıntı, IP ve yol yok). Ölçüt `ORTAM` DEĞİL `cf-connecting-ip` varlığıdır:
 *     Zero Trust öncesi geçici kurulum da herkese açık adreste `ORTAM=gelistirme` ile yayımlanır (docs/kurulum.md §A.10) ve orada da sınır gerekir. Başlıksız (yerel/test) istekte sessizdir.
 *   - 429 yanıtı, istek `Origin` taşıyorsa CORS başlıklarını da verir (OAuth sağlayıcısının kendi yanıtlarıyla aynı yansıtma politikası): tarayıcı tabanlı bir DCR istemcisi 429'u ve `Retry-After`'ı okuyabilir.
 *
 * @returns Aşımda 429 yanıtı; sınırlanmayacak/geçecek istekte `null`.
 */
export async function oauthHizSiniri(istek: Request, ortam: Pick<Env, "OAUTH_HIZ_SINIRI">, durum: HizSiniriDurumu = ISOLATE_DURUMU): Promise<Response | null> {
  if (istek.method !== "POST") return null;
  const yol = new URL(istek.url).pathname;
  if (!HIZ_SINIRLI_YOLLAR.has(yol)) return null;
  const ip = istek.headers.get("cf-connecting-ip");
  if (ip === null || ip === "") return null;
  const sinirlayici = ortam.OAUTH_HIZ_SINIRI;
  if (sinirlayici === undefined || sinirlayici === null) {
    if (!durum.baglamaYokBildirildi) {
      durum.baglamaYokBildirildi = true;
      sabitHataGunlugu("hiz_siniri_baglamasi_yok");
    }
    return null;
  }
  try {
    const { success } = await sinirlayici.limit({ key: `${yol}|${hizSiniriAnahtari(ip)}` });
    if (success) return null;
  } catch {
    sabitHataGunlugu("hiz_siniri_hatasi");
    return null;
  }
  return oauthRetYaniti(istek, 429, "rate_limited", "Çok fazla istek: bir dakika sonra yeniden deneyin", { "retry-after": "60" });
}

const KAYIT_KAPALI_METNI =
  "İstemci kaydı kapalı: bu kapıda Cloudflare Access (Zero Trust) yapılandırılmamış. Kapı sahibi docs/kurulum.md §A.7'yi tamamlayıp kapıyı yeniden yayımlamalıdır; geçici kurulumda (§A.10) kayıt gerekmez, istemci anahtarla bağlanır.";

/**
 * Access yapılandırılmamışken istemci kaydını kapatır: `/authorize` bu durumda herkese 403 verir (`sahibiDogrula`, aynı ölçüt: `erisimAyari`), yani kaydolan istemci hiçbir zaman belirteç alamaz; kayıt yalnız
 * kimlik doğrulamasız bir KV yazımı olurdu. İstek kütüphaneye hiç ulaşmaz, KV'ye dokunulmaz.
 *
 *   - Yalnız kaydın kendisi (`POST`) kapanır: CORS ön kontrolü, keşif belgeleri, `/oauth/token` ve `/mcp` (geliştirme anahtarı) değişmez.
 *   - `ORTAM` ölçüte girmez: Zero Trust öncesi geçici kurulum da herkese açık adreste `gelistirme` ile yayımlanır.
 *   - Hız sınırından SONRA çağrılır: reddedilen kayıtlar da sayılır. Günlüğe yazılmaz (kimlik doğrulamasız uç: istek başına satır günlüğü sele çevirir).
 *   - Yanıt hangi ayarın eksik olduğunu söylemez.
 *
 * @returns Kayıt kapalıysa 403 yanıtı; başka her istekte `null`.
 */
function kayitKapaliYaniti(istek: Request, ortam: Env): Response | null {
  if (istek.method !== "POST" || new URL(istek.url).pathname !== KAYIT_YOLU || erisimAyari(ortam).tamam) return null;
  return oauthRetYaniti(istek, 403, "access_denied", KAYIT_KAPALI_METNI);
}

/**
 * Kayıt ve belirteç isteğinin gövdesini kütüphaneden önce, sayarak okur (`Content-Length`e güvenilmez): sınır aşılınca okuma durur ve 413 döner, KV'ye dokunulmaz. Yarıda kopan gövde 400 alır: okuma hatası
 * dışarı çıksaydı girişsiz uçta her yabancı 500 ve günlüğe istisna yazdırabilirdi.
 *
 * @returns Sığan istekte aynı isteğin okunmuş gövdelisi; başka her istek el değmeden döner.
 */
async function oauthGovdesiniSinirla(istek: Request): Promise<Request | Response> {
  if (istek.method !== "POST" || istek.body === null || !HIZ_SINIRLI_YOLLAR.has(new URL(istek.url).pathname)) return istek;
  const okuyucu = istek.body.getReader();
  const parcalar: Uint8Array[] = [];
  let bayt = 0;
  try {
    for (;;) {
      const { done, value } = await okuyucu.read();
      if (done) break;
      bayt += value.byteLength;
      if (bayt > OAUTH_GOVDE_AZAMI_BAYT) {
        okuyucu.cancel().catch(() => undefined);
        return oauthRetYaniti(istek, 413, "invalid_request", `İstek çok büyük: en çok ${OAUTH_GOVDE_AZAMI_BAYT / 1024} KiB`);
      }
      parcalar.push(value);
    }
  } catch {
    return oauthRetYaniti(istek, 400, "invalid_request", "İstek gövdesi okunamadı");
  }
  return new Request(istek.url, { method: "POST", headers: istek.headers, body: new Blob(parcalar) });
}

/** Kapının kendi verdiği OAuth ret yanıtı (RFC 6749/7591 hata biçimi). İstek `Origin` taşıyorsa CORS başlıkları eklenir (yansıtma politikası `oauthHizSiniri`nda anlatılır). */
function oauthRetYaniti(istek: Request, durum: 400 | 403 | 413 | 429, hata: string, aciklama: string, ek: Record<string, string> = {}): Response {
  const basliklar = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...ek });
  const origin = istek.headers.get("origin");
  if (origin !== null && origin !== "") {
    basliklar.set("access-control-allow-origin", origin);
    basliklar.set("vary", "Origin");
    basliklar.set("access-control-expose-headers", "Retry-After");
  }
  return new Response(JSON.stringify({ error: hata, error_description: aciklama }), { status: durum, headers: basliklar });
}

/** Yalnız sabit olay adı yazılır (ayrıntı, hata iletisi, IP ve yol yok). */
function sabitHataGunlugu(olay: "hiz_siniri_hatasi" | "hiz_siniri_baglamasi_yok"): void {
  try {
    console.error(JSON.stringify({ olay }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

// Varsayılan dışa aktarım: HTTP isteklerini OAuth sağlayıcısı karşılar (kayıt ve belirteç uçları önce `oauthHizSiniri`'ndan, sonra `oauthGovdesiniSinirla`'dan, kayıt arada `kayitKapaliYaniti`'ndan geçer); Cron Trigger'lar kanaryaları, gece arşiv bakımını ve vektör kuyruğunu doldurmayı çalıştırır (zamanlanmis.ts); `queue` canlıdan okunan belgeleri
// arşive alır (read-through kuyruğu: arsiv/kuyruk.ts; `ustaz-arsiv-ici`, ölü mektup kuyruğu `ustaz-arsiv-ici-olu`).
export default {
  fetch: async (istek: Request, ortam: Env, ctx: ExecutionContext) => {
    const gecen = (await oauthHizSiniri(istek, ortam)) ?? kayitKapaliYaniti(istek, ortam) ?? (await oauthGovdesiniSinirla(istek));
    return gecen instanceof Response ? gecen : saglayici.fetch(gecen, ortam, ctx);
  },
  scheduled: async (denetleyici, ortam, ctx) => (await import("./zamanlanmis")).zamanlanmis(denetleyici, ortam, ctx),
  queue: async (parti: MessageBatch<ArsivMesaji>, ortam: Env) => (await import("./arsiv/kuyruk")).arsivKuyruguIsle(parti, ortam),
} satisfies ExportedHandler<Env, ArsivMesaji>;
