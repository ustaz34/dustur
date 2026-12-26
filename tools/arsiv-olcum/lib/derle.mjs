// gateway işlevlerini Node için paketler (esbuild gateway/node_modules içindedir).
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DEPO_KOKU, DURUM, KOK } from "./dosyalar.mjs";

export async function gatewayYerel() {
  const require = createRequire(join(DEPO_KOKU, "gateway", "package.json"));
  const esbuild = require("esbuild");
  const cikis = join(DURUM, "gateway-yerel.mjs");
  await esbuild.build({
    entryPoints: [join(KOK, "lib", "gateway-giris.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    outfile: cikis,
    logLevel: "warning",
  });
  return import(pathToFileURL(cikis).href + `?t=${Date.now()}`);
}
