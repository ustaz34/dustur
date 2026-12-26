// Kanunların arşivdeki maddeleri, ağsız ve arşivsiz: yerel tohumun satırları, arşive yazılırken geçtikleri işlevlerden geçirilir. Kenar başlıkları (`../kenar-basliklari.mjs`) bu metinden türetilir.
//
// Ham satır yetmez: kenar başlığı ayrı sütundadır, veri seti bazı maddelerin son cümlesini sonraki maddenin başlık hücresine koyar; arşiv ikisini de yerine koyar (`denizMetni`).

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

import { ONBELLEK_DIZINI, TOHUM, TohumHatasi } from "../kural-dogrula/tohum.mjs";

/** `denizMetni` bir Workflow dosyasındadır; kendisi saftır. Node'da bulunmayan `cloudflare:` modülleri boş sınıflarla karşılanır. */
const CLOUDFLARE_YOK = {
  name: "cloudflare-yok",
  setup(paketleyici) {
    paketleyici.onResolve({ filter: /^cloudflare:/ }, ({ path }) => ({ path, namespace: "cloudflare-yok" }));
    paketleyici.onLoad({ filter: /.*/, namespace: "cloudflare-yok" }, () => ({ contents: "export class WorkflowEntrypoint {}\nexport class NonRetryableError extends Error {}" }));
  },
};
const paket = await build({ entryPoints: [join(dirname(fileURLToPath(import.meta.url)), "gateway-giris.ts")], bundle: true, write: false, platform: "node", format: "esm", logLevel: "silent", plugins: [CLOUDFLARE_YOK] });
/** `gateway-giris.ts`in dışa verdikleri. */
export const gateway = await import(`data:text/javascript;base64,${Buffer.from(paket.outputFiles[0].contents).toString("base64")}`);

const SUTUNLAR = ["mevzuat_id", "tur", "mevzuat_no", "mevzuat_adi", "madde_baslik", "metin"];
const doluMu = (s) => typeof s === "string" && s.trim() !== "";

/** Önbellekteki sabit tohumun baytları. Hiç indirmez: dosya yoksa ya da sabitlenen dosya değilse `TohumHatasi` atar. */
function tohumOku(dizin) {
  const yol = join(dizin, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`);
  if (!existsSync(yol)) throw new TohumHatasi(`${yol}: tohum yok (bu betik indirmez)`);
  const bayt = readFileSync(yol);
  if (createHash("sha256").update(bayt).digest("hex") !== TOHUM.sha256) throw new TohumHatasi(`${yol}: tohumun sha256'sı sabitlenen değerle uyuşmuyor`);
  return bayt.buffer.slice(bayt.byteOffset, bayt.byteOffset + bayt.byteLength);
}

/** Bir kanunun arşiv parçaları: `belgeYaz`ın hazırlığı (`sicak-depo.ts` `metniHazirla`), parçaların madde numarasıyla. */
function arsivParcalari(satirlar) {
  const metin = gateway.denizMetni(satirlar.map((s) => ({ baslik: s.madde_baslik, metin: s.metin })));
  const { parcalar } = gateway.parcala(gateway.maskele(gateway.satirlaraHazirla(metin, "mevzuat")).metin, "mevzuat");
  // hazırlığa adım eklenirse burada fark edilir; sessizce ayrılan yol arşivde olmayan bir metnin başlıklarını yazardı
  if (gateway.arsivMetni(metin, "mevzuat")?.metin !== parcalar.map((p) => p.ham).join("\n\n")) throw new Error("arşiv kanunu başka türlü hazırlıyor: tohum-kanunlari.mjs `arsivParcalari`, sicak-depo.ts `metniHazirla` ile eşitlenmeli");
  return parcalar;
}

/**
 * Tohumdaki kanunlar (yalnız `tur === "KANUN"`). Anahtar `mevzuat_id`dir: aynı numarayı 1960 öncesinden ve sonrasından iki kanun taşıyabilir. Madde anahtarı arşivdeki parça numarasıdır (`344`, `ek_2`, `179_b`), değeri o
 * maddenin parçalarıdır, "\n\n" ile; maddeler kanundaki sıradadır. Numarasız parça (künye, cetvel, sıra dışı madde) alınmaz.
 * @returns {Promise<Map<string, { no: string, ad: string, maddeler: Map<string, string> }>>}
 */
export async function tohumKanunlari(onbellek = ONBELLEK_DIZINI) {
  const satirlar = await parquetReadObjects({ file: tohumOku(onbellek), columns: SUTUNLAR, compressors });
  const belgeler = Map.groupBy(satirlar.filter((s) => s.tur === "KANUN" && doluMu(s.metin)), (s) => String(s.mevzuat_id));
  return new Map(
    [...belgeler].map(([id, belge]) => {
      const maddeler = Map.groupBy(arsivParcalari(belge).filter((p) => p.madde_no !== null), (p) => p.madde_no);
      const ad = belge.find((s) => doluMu(s.mevzuat_adi))?.mevzuat_adi.trim() ?? "";
      return [id, { no: String(belge[0].mevzuat_no), ad, maddeler: new Map([...maddeler].map(([no, parcalar]) => [no, parcalar.map((p) => p.ham).join("\n\n")])) }];
    }),
  );
}
