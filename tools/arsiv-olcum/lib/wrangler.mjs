// wrangler çağrıları (gateway/node_modules içindeki wrangler). Hesap kimliği, D1 kimliği ve alt alan adresi YALNIZ .durum/yerel.json ve
// olcum-worker/wrangler.yerel.jsonc içinde (ikisi de git dışı) tutulur; hiçbiri çıktıya yazılmaz.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEPO_KOKU, DURUM, KOK } from "./dosyalar.mjs";

const GATEWAY = join(DEPO_KOKU, "gateway");
const WRANGLER = join(GATEWAY, "node_modules", "wrangler", "bin", "wrangler.js");
export const WORKER_DIZINI = join(KOK, "olcum-worker");
const YEREL = join(DURUM, "yerel.json");

export const yerelOku = () => (existsSync(YEREL) ? JSON.parse(readFileSync(YEREL, "utf8")) : {});
export const yerelYaz = (o) => writeFileSync(YEREL, JSON.stringify({ ...yerelOku(), ...o }, null, 1));

/** wrangler'ı çalıştırır; çıktıyı döner (hata olursa fırlatır). `cwd` varsayılan gateway. */
export function wrangler(args, { cwd = GATEWAY, girdi, zamanAsimi = 300_000 } = {}) {
  return execFileSync(process.execPath, [WRANGLER, ...args], {
    cwd,
    input: girdi,
    encoding: "utf8",
    timeout: zamanAsimi,
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true", NO_COLOR: "1", CI: "1" },
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Silme sonrası kanıt için liste çıktıları (ham metin; gizli kimlikler maskelenir). */
export function listeler() {
  const maske = (s) => s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<kimlik>").replace(/[0-9a-f]{32}/gi, "<hesap>").replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<e-posta>");
  const al = (args) => {
    try {
      return maske(wrangler(args));
    } catch (e) {
      return maske(String(e.stdout ?? "") + String(e.stderr ?? e.message));
    }
  };
  return {
    d1: al(["d1", "list", "--json"]),
    vectorize: al(["vectorize", "list"]),
    r2: al(["r2", "bucket", "list"]),
    workers: al(["deployments", "list", "--name", "arsiv-olcum"]),
  };
}
