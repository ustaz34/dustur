// Arşiv içe aktarma Worker'ının girişi (wrangler.ice-aktarma.jsonc). Ana kapı Worker'ı (src/index.ts, wrangler.jsonc) DEĞİLDİR ve onunla paketlenmez.
//
// Neden ayrı Worker: Workflow adımları (Parquet satır grubu: ≤ 111 bin satır, ≤ 167 MB metin; AYM sıcak kopyası) 30 sn'lik varsayılan CPU sınırına ve 10 bin alt isteğe sığmaz;
// `limits` Worker'ın TÜM çağrılarına uygulandığından, bu sınırlar kapıya konsaydı kimlik doğrulamalı MCP yüzeyi de 5 dk CPU'ya açılırdı. İçe aktarma Worker'ı dışa kapalıdır
// (`workers_dev: false`, rota, tetikleyici ve Durable Object yok; aşağıdaki `fetch` yalnız 404 döner) ve işi bitince silinebilir. Tetikleme: `wrangler workflows trigger` (docs/kurulum.md §D.4).
//
// Bu modül yalnız üç Workflow sınıfını dışa aktarır: hyparquet/fzstd ve içe aktarma modülleri bu pakete girer, kapı paketine girmez (src/index.ts bunları dışa aktarmaz).

export { KararSayimi } from "./arsiv/ice-aktarma/karar-sayimi";
export { KorpusIceAktarma } from "./arsiv/ice-aktarma/korpus";
export { MevzuatTohum } from "./arsiv/ice-aktarma/mevzuat-tohum";

export default {
  // Sıfır genel yüzey: bu Worker'a gelen her HTTP isteği 404 alır (zaten adres yok: workers.dev ve rota kapalı).
  async fetch(): Promise<Response> {
    return new Response("Not Found", { status: 404 });
  },
};
