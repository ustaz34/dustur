// Hugging Face aralık okuması (Görev 0). Kurallar: sabitlenmiş commit, her seferinde TEK istek, istekler arası en az HF_ARALIK_MS,
// dürüst User-Agent, TLS doğrulaması açık (Node varsayılanı). Sunucu Range isteğine 200 (bütün nesne) dönerse gövde OKUNMAZ, hata verilir:
// 5,5 GB'lık korpus asla bütün indirilmez.
import { asyncBufferFromUrl, parquetMetadataAsync } from "hyparquet";

export const KORPUS = { depo: "mrfg/turkish-court-decisions", commit: "e9062174adcdee8386b94cebd01df7264268e86b" };
export const ENDEKS = { depo: "Deniz1923/turk-hukuku-endeksi", commit: "2dc6169aeac1fa82ed39763c928c92f166ce2233" };

export const HF_ARALIK_MS = 400;
const UA = "loop-hukuk-altyapi-olcum/0.1 (arsiv gorev0 olcumu; tek istek, aralikli)";

export const sayac = { istek: 0, bayt: 0 };

let sira = Promise.resolve();
let sonIstek = 0;

/** Seri, aralıklı `fetch` sarmalayıcısı. */
export function hfFetch(url, init = {}) {
  const calis = async () => {
    const bekle = sonIstek + HF_ARALIK_MS - Date.now();
    if (bekle > 0) await new Promise((r) => setTimeout(r, bekle));
    const basliklar = new Headers(init.headers);
    basliklar.set("User-Agent", UA);
    let son;
    for (let deneme = 0; deneme < 4; deneme++) {
      sonIstek = Date.now();
      try {
        const yanit = await fetch(url, { ...init, headers: basliklar });
        sayac.istek++;
        if (yanit.status === 429 || yanit.status >= 500) {
          await yanit.body?.cancel();
          await new Promise((r) => setTimeout(r, 3000 * (deneme + 1)));
          continue;
        }
        if (basliklar.has("Range") && yanit.status === 200) {
          await yanit.body?.cancel();
          throw new Error("Range isteğine 200 döndü; bütün nesne indirilmez");
        }
        return yanit;
      } catch (e) {
        son = e;
        if (String(e?.message).includes("bütün nesne")) throw e;
        await new Promise((r) => setTimeout(r, 2000 * (deneme + 1)));
      }
    }
    throw son ?? new Error("HF isteği başarısız");
  };
  const sonuc = sira.then(calis, calis);
  sira = sonuc.catch(() => {});
  return sonuc;
}

export const dosyaUrl = (depo, commit, yol) => `https://huggingface.co/datasets/${depo}/resolve/${commit}/${yol}`;

/** Parquet dosyası için aralık okuyan AsyncBuffer. `byteLength` verilirse HEAD isteği atılmaz. */
export async function parquetDosyasi(depo, commit, yol, byteLength) {
  const url = dosyaUrl(depo, commit, yol);
  const tampon = await asyncBufferFromUrl({ url, byteLength, fetch: hfFetch });
  const sarmal = {
    byteLength: tampon.byteLength,
    async slice(bas, son) {
      const veri = await tampon.slice(bas, son);
      sayac.bayt += veri.byteLength;
      return veri;
    },
  };
  return sarmal;
}

export async function altbilgi(depo, commit, yol, byteLength) {
  const f = await parquetDosyasi(depo, commit, yol, byteLength);
  return { dosya: f, metadata: await parquetMetadataAsync(f) };
}

export async function jsonGetir(url) {
  const y = await hfFetch(url);
  if (!y.ok) throw new Error(`HF ${y.status}: ${url}`);
  return y.json();
}
