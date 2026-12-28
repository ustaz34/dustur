// Araç kaydı: bütün MCP araçları ve `tr://` kaynak şablonu burada kaydedilir (Task 15).
//
// Araçların listesi, adları ve girdi şemaları `contract/araclar.json`'dadır; etkin resmî veri kaynağı yoksa `resmi_veri` kaydedilmez
// (K1; `node scripts/araclar-sozlesme.mjs`, CI `--kontrol`): bir aracın adı ya da girdisi değişirse sözleşme yeniden üretilip commit edilir.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { AracBaglami } from "./baglam";
import { cezaTutariAraciniKaydet } from "./ceza-tutari";
import { hesaplaAraciniKaydet } from "./hesapla";
import { kararAraclariniKaydet } from "./karar";
import { karsiTezAraciniKaydet } from "./karsi-tez";
import { kaynakSablonunuKaydet } from "./kaynak";
import { kaynakSaglikAraciniKaydet } from "./kaynak-saglik";
import { kunyeDogrulaKaydet } from "./kunye-dogrula";
import { kurumKarariAraclariniKaydet } from "./kurum-karari";
import { mevzuatAraclariniKaydet } from "./mevzuat";
import { resmiGazeteAraclariniKaydet } from "./resmi-gazete";
import { resmiVeriAraciniKaydet } from "./resmi-veri";
import { mevzuatTakipAraciniKaydet } from "./mevzuat-takip";
import { projeTakipAraciniKaydet } from "./proje-takip";
import { mevzuatTarihceAraciniKaydet } from "./tarihce";
import { topluSorguKaydet } from "./toplu-sorgu";
import { uyumAraclariniKaydet } from "./uyum";
import { v1TakmaAdlariniKaydet } from "./v1-takma-adlar";
import { yetenekAraciniKaydet } from "./yetenek";

export type { AracBaglami } from "./baglam";
export { YETENEKLER } from "./yetenek";

export function araclariKaydet(server: McpServer, ctx: AracBaglami): void {
  kararAraclariniKaydet(server, ctx);
  mevzuatAraclariniKaydet(server, ctx);
  mevzuatTarihceAraciniKaydet(server, ctx);
  mevzuatTakipAraciniKaydet(server, ctx);
  projeTakipAraciniKaydet(server, ctx);
  resmiGazeteAraclariniKaydet(server, ctx);
  v1TakmaAdlariniKaydet(server, ctx);
  kurumKarariAraclariniKaydet(server, ctx);
  kunyeDogrulaKaydet(server, ctx);
  kaynakSaglikAraciniKaydet(server, ctx);
  uyumAraclariniKaydet(server, ctx);
  hesaplaAraciniKaydet(server, ctx);
  cezaTutariAraciniKaydet(server, ctx);
  topluSorguKaydet(server, ctx);
  karsiTezAraciniKaydet(server, ctx);
  resmiVeriAraciniKaydet(server, ctx);
  yetenekAraciniKaydet(server);
  kaynakSablonunuKaydet(server, ctx);
}
