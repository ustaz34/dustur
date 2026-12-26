// Kanun maddesinin arşivdeki metni, ağsız ve arşivsiz: tohumun satırları, arşive yazılırken geçtikleri işlevlerden geçirilir. `sureler-dogrula.mjs` alıntıyı bu metinde arar, izi bu metinden alır.
//
// Ham satır yetmez. Veri seti bazı maddelerin son cümlesini sonraki maddenin başlık hücresine koyar, arşiv onu yerine geri koyar (`denizMetni`); satır, sonraki maddenin başlığını da taşıyabilir. Ham satırın izi
// 27.017 düz kanun maddesinin 328'inde arşivinkinden ayrıdır (24 Aralık 2026 ölçümü): öyle bir maddeye bağlanan süreyi araç her hesapta «madde değişmiş» deyip durdururdu.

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
const gateway = await import(`data:text/javascript;base64,${Buffer.from(paket.outputFiles[0].contents).toString("base64")}`);
export const { maddeIzi, normalMetin } = gateway;

const SUTUNLAR = ["mevzuat_id", "tur", "mevzuat_no", "madde_no", "madde_baslik", "metin"];

/** Önbellekteki sabit tohumun satırları. Hiç indirmez: dosya yoksa ya da sabitlenen dosya değilse `TohumHatasi` atar. */
export async function tohumSatirlari(onbellek = ONBELLEK_DIZINI) {
  const yol = join(onbellek, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`);
  const bayt = existsSync(yol) ? readFileSync(yol) : null;
  if (bayt === null || createHash("sha256").update(bayt).digest("hex") !== TOHUM.sha256) throw new TohumHatasi("tohum_onbellekte_yok");
  return parquetReadObjects({ file: bayt.buffer.slice(bayt.byteOffset, bayt.byteOffset + bayt.byteLength), columns: SUTUNLAR, compressors });
}

/** Bir kanun belgesinin arşiv parçaları: `belgeYaz`ın hazırlığı (`sicak-depo.ts` `metniHazirla`), parçaların madde numarasıyla. */
function arsivParcalari(satirlar) {
  const metin = gateway.denizMetni(satirlar.map((s) => ({ baslik: s.madde_baslik, metin: s.metin })));
  const { parcalar } = gateway.parcala(gateway.maskele(gateway.satirlaraHazirla(metin, "mevzuat")).metin, "mevzuat");
  // hazırlığa adım eklenirse burada fark edilir; sessizce ayrılan yol yanlış iz yazardı
  if (gateway.arsivMetni(metin, "mevzuat")?.metin !== parcalar.map((p) => p.ham).join("\n\n")) throw new Error("arşiv kanunu başka türlü hazırlıyor: arsiv-metni.mjs `arsivParcalari`, sicak-depo.ts `metniHazirla` ile eşitlenmeli");
  return parcalar;
}

/**
 * Tohum satırlarından madde arayan işlev. Aynı numaralı iki kanun olabilir (1960 öncesi ve sonrası) ve tohum tertibi taşımaz; bir belgede aynı numara iki kez de yazılmış olabilir. Hangisi olduğu
 * belli değilse seçilmez, `sorun` döner.
 * @returns {(tr_uri: string) => { metin: string, fikra?: string, bent?: string } | { sorun: string }}
 */
export function maddeBulucu(satirlar) {
  const kanunlar = new Map();
  const belgeleri = (no) => {
    if (!kanunlar.has(no)) {
      const kanun = satirlar.filter((s) => s.tur === "KANUN" && s.mevzuat_no === no && typeof s.metin === "string" && s.metin.trim() !== "");
      kanunlar.set(no, Map.groupBy(kanun, (s) => s.mevzuat_id).values().map((belge) => ({ satirlar: belge, parcalar: arsivParcalari(belge) })).toArray());
    }
    return kanunlar.get(no);
  };
  return (tr_uri) => {
    const anahtar = gateway.maddeAnahtari(tr_uri);
    if (anahtar === null) return { sorun: "adres bir kanun maddesi göstermiyor" };
    const { no, onek, fikra, bent } = gateway.ayristir(tr_uri).parcalar;
    if (onek !== undefined) return { sorun: "ek ve geçici maddeler sınanamaz: numaraları bir kanunda birden çok kez geçebilir" };
    const belgeler = belgeleri(no);
    // harfli madde, ana maddenin satırına gömülü olabilir (7201 m.7/a): arşivdeki gibi parçanın numarasına bakılır
    const metinler = new Set(belgeler.map((b) => gateway.maddeMetni(b.parcalar.filter((p) => p.madde_no === anahtar.madde))).filter((m) => m !== null));
    const satirMetinleri = new Set(belgeler.flatMap((b) => b.satirlar).filter((s) => String(s.madde_no).toLowerCase().replace("/", "_") === anahtar.madde).map((s) => s.metin));
    if (metinler.size > 1 || satirMetinleri.size > 1) return { sorun: "tohumda bu numarayla birden çok metin var" };
    const [metin] = metinler;
    return metin === undefined ? { sorun: "madde tohumda yok" } : { metin, fikra, bent };
  };
}
