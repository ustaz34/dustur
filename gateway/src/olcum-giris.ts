// Yalnız ölçüm için ayrı Worker girişi (Task 3). Ana kapı Worker'ı değildir; Task 11'in `index.ts`'ine bağlanmaz.
// Çalıştırma: wrangler.olcum.jsonc içindeki açıklamaya bakın.

import { olcumIstegi, type OlcumOrtami } from "./olcum";

export default {
  async fetch(istek: Request, ortam: OlcumOrtami): Promise<Response> {
    return olcumIstegi(istek, ortam);
  },
};
