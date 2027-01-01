// Bildirim Worker'ının HTTP yüzü (tasarım 2026-12-27 proje aboneliği §8.1, §9). Uçlar ve biçimler `yuz.ts`te yazılıdır; başka yol yoktur.
//
// Tarayıcı bu yüzü kullanmaz: CORS başlığı bilerek yoktur. Ret yanıtı neden söylemez; kayıtlı olmayan depo, belgesi bozuk istekten ayırt edilmez. Bu yüzden kimlik, isteğin geri kalanından ÖNCE denetlenir.
// Günlüğe yalnız sabit olay adı yazılır.

import type { JWTVerifyGetKey } from "jose";

import { sinirli, type Ariza } from "../../../src/ariza";
import { kimligiDogrula, KimlikDenetlenemedi } from "./oidc";
import { RED, type DefterYuzu, type HttpHatasi } from "./yuz";

const GOVDE_AZAMI_BAYT = 256 * 1_024;
const YONTEMLER: ReadonlyMap<string, string> = new Map([
  ["/v1/haberler", "GET"],
  ["/v1/abonelik", "PUT"],
  ["/v1/anahtar", "GET"],
]);

const ARIZA_SINIRI_MS = 5_000;

/**
 * `/v1/anahtar` girişsizdir: yanıt izolede bu kadar tutulur, her istek tek Durable Object'e gitmez. Anahtar yenilenince eskisi 30 gün daha birlikte imzalar (`teslimat.ts`), eski listeyi tutan alıcı
 * bu sürede haber kaçırmaz.
 */
export const ANAHTAR_TAZELIK_SN = 300;

/**
 * Başarılı yanıtın hazır gövdesi ve geçerlilik sonu (ms). Süren okuma PAYLAŞILMAZ: Workers'ta bir isteğin başlattığı G/Ç sözünü başka isteğin beklemesi takılabilir; eşzamanlı ilk isteklerin her biri
 * deftere gider. Hata saklanmaz.
 */
export type AnahtarOnbellegi = { kayit?: { govde: string; bitis: number } };
export const anahtarOnbellegi = (): AnahtarOnbellegi => ({});

type Secenekler = {
  defter: DefterYuzu;
  hedefKitle: string;
  anahtarlar: JWTVerifyGetKey;
  an: Date;
  onbellek?: AnahtarOnbellegi;
  /** Kapının arıza kaydı; null: okunamadı. */
  arizalar?: () => Promise<Ariza[] | null>;
};

const json = (durum: number, govde: unknown, ek: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(govde), { status: durum, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...ek } });
const ret = (durum: number, hata: string, ek?: Record<string, string>): Response => json(durum, { hata } satisfies HttpHatasi, ek);

export async function httpIsle(istek: Request, o: Secenekler): Promise<Response> {
  try {
    return await isle(istek, o);
  } catch (hata) {
    const [durum, kod] = hata instanceof KimlikDenetlenemedi ? ([503, "kimlik_denetlenemedi"] as const) : ([500, "ic_hata"] as const);
    console.error(JSON.stringify({ olay: `http_${kod}` }));
    return ret(durum, kod);
  }
}

async function isle(istek: Request, o: Secenekler): Promise<Response> {
  const adres = new URL(istek.url);
  const yontem = YONTEMLER.get(adres.pathname);
  if (yontem === undefined) return ret(404, "yol_yok");
  if (istek.method !== yontem) return ret(405, "yontem", { allow: yontem });

  if (adres.pathname === "/v1/anahtar") return json(200, await anahtarGovdesi(o), { "cache-control": `public, max-age=${ANAHTAR_TAZELIK_SN}` });

  const kimlik = await kimligiDogrula(istek, o);
  const proje = kimlik === null ? null : await o.defter.depoProjesi(kimlik.depoNo);
  if (kimlik === null || proje === null) return ret(401, "kimlik");

  if (adres.pathname === "/v1/haberler") {
    const sonra = siraOku(adres.searchParams.getAll("sonra"));
    if (sonra === null) return ret(400, "sonra");
    const sayfa = await o.defter.haberler(proje.projeNo, sonra);
    if (sayfa === null) return ret(401, "kimlik"); // proje bu arada silindi, artık kayıtlı değil
    // Kapı yanıt vermezse (ya da eski sürümse) alan eklenmez: betik açık arıza kaydına dokunmaz. Haberler yine gider.
    const arizalar = o.arizalar === undefined ? null : await sinirli(o.arizalar, ARIZA_SINIRI_MS, null);
    return json(200, arizalar === null ? sayfa : { ...sayfa, durum: { ...sayfa.durum, sunucu_arizalari: arizalar } });
  }

  if (kimlik.ref !== `refs/heads/${proje.dal}`) return ret(403, "dal");
  const govde = await govdeOku(istek);
  if (!govde.tamam) return ret(govde.durum, "govde");
  const y = await o.defter.abonelikYaz(proje.projeNo, govde.veri);
  if (y.tamam) return json(200, y.veri);
  if (y.neden === RED.abonelik) return json(400, { hata: y.neden, hatalar: y.hatalar } satisfies HttpHatasi);
  if (y.neden === RED.proje_yok) return ret(401, "kimlik"); // proje bu arada silindi: artık kayıtlı değil
  throw new Error("defter beklenmeyen bir nedenle reddetti");
}

async function anahtarGovdesi({ defter, an, onbellek = anahtarOnbellegi() }: Secenekler): Promise<unknown> {
  if (onbellek.kayit !== undefined && an.getTime() < onbellek.kayit.bitis) return JSON.parse(onbellek.kayit.govde);
  // Alanlar tek tek seçilir: defterin satırına eklenecek bir alan (özel anahtar) buradan çıkamaz.
  const govde = { anahtarlar: (await defter.anahtarlar()).map(({ acik, bitis }) => ({ acik, bitis })) };
  onbellek.kayit = { govde: JSON.stringify(govde), bitis: an.getTime() + ANAHTAR_TAZELIK_SN * 1_000 };
  return govde;
}

/** Yazılmamışsa 0 (baştan); tek ve düz yazılmış bir sıra değilse null. */
function siraOku(degerler: string[]): number | null {
  const [ilk = "0", ...fazla] = degerler;
  const sira = /^(?:0|[1-9]\d{0,15})$/.test(ilk) ? Number(ilk) : NaN;
  return fazla.length === 0 && Number.isSafeInteger(sira) ? sira : null;
}

/** Gövdeyi sayarak okur: `Content-Length` yanlış olabilir ya da hiç gelmez. Sınır aşılınca okuma durur. */
async function govdeOku(istek: Request): Promise<{ tamam: true; veri: unknown } | { tamam: false; durum: 400 | 413 | 415 }> {
  if (!/^application\/json *(?:;|$)/i.test(istek.headers.get("content-type") ?? "")) return { tamam: false, durum: 415 };
  if (istek.body === null) return { tamam: false, durum: 400 };
  const okuyucu = (istek.body as ReadableStream<Uint8Array>).getReader();
  const cozucu = new TextDecoder("utf-8", { fatal: true });
  let metin = "";
  let bayt = 0;
  try {
    for (;;) {
      const { done, value } = await okuyucu.read();
      if (done) break;
      bayt += value.byteLength;
      if (bayt > GOVDE_AZAMI_BAYT) {
        okuyucu.cancel().catch(() => undefined);
        return { tamam: false, durum: 413 };
      }
      metin += cozucu.decode(value, { stream: true });
    }
    return { tamam: true, veri: JSON.parse(metin + cozucu.decode()) };
  } catch {
    return { tamam: false, durum: 400 }; // bozuk JSON, UTF-8 olmayan ya da yarıda kopan gövde
  }
}
