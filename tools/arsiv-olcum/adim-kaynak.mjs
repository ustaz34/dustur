// Adım: geçici Cloudflare kaynaklarını kurar / siler. Yalnız `arsiv-olcum*` adlı kaynaklara dokunur; hesaptaki başka hiçbir kaynağa (başka proje kaynakları, ustaz-hukuk, loop-hukuk-ham) dokunulmaz.
import { randomBytes } from "node:crypto";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { wrangler, yerelOku, yerelYaz, listeler, WORKER_DIZINI } from "./lib/wrangler.mjs";
import { DEPO_KOKU } from "./lib/dosyalar.mjs";

const D1 = ["arsiv-olcum", "arsiv-olcum-yazma"];
const VEKTOR = [
  ["arsiv-olcum-256", 256],
  ["arsiv-olcum-768", 768],
  ["arsiv-olcum-1024", 1024],
];

function d1Kimligi(ad) {
  const bilgi = JSON.parse(wrangler(["d1", "list", "--json"]));
  const k = bilgi.find((d) => d.name === ad);
  return k?.uuid ?? k?.database_id ?? null;
}

export async function kaynakKur() {
  const yerel = yerelOku();
  for (const ad of D1) {
    if (d1Kimligi(ad) === null) {
      wrangler(["d1", "create", ad]);
      console.log("D1 oluşturuldu:", ad);
    }
  }
  const mevcut = wrangler(["vectorize", "list"]);
  for (const [ad, boyut] of VEKTOR) {
    if (!mevcut.includes(ad)) {
      wrangler(["vectorize", "create", ad, `--dimensions=${boyut}`, "--metric=cosine"]);
      console.log("Vectorize oluşturuldu:", ad, boyut);
    }
  }
  // Yerel (git dışı) yapılandırma: yer tutucuları gerçek kimliklerle değiştirir.
  let cfg = readFileSync(join(WORKER_DIZINI, "wrangler.jsonc"), "utf8");
  cfg = cfg.replace("<D1_ARSIV_OLCUM_KIMLIGI>", d1Kimligi("arsiv-olcum")).replace("<D1_ARSIV_OLCUM_YAZMA_KIMLIGI>", d1Kimligi("arsiv-olcum-yazma"));
  writeFileSync(join(WORKER_DIZINI, "wrangler.yerel.jsonc"), cfg);
  if (!yerel.anahtar) yerelYaz({ anahtar: randomBytes(32).toString("hex") });
  console.log("kaynaklar hazır (kimlikler yalnız git dışı yerel dosyalarda)");
}

export async function dagit(...ek) {
  const yerel = yerelOku();
  const bayrak = [];
  const iletisim = process.env.OLCUM_UA_ILETISIM ?? "";
  if (ek.includes("--link") && iletisim) bayrak.push("--var", `OLCUM_UA_ILETISIM:${iletisim}`, "--var", "OLCUM_LINK_ACIK:1");
  const cikti = wrangler(["deploy", "-c", "wrangler.yerel.jsonc", ...bayrak], { cwd: WORKER_DIZINI });
  const m = /https:\/\/[A-Za-z0-9.-]+\.workers\.dev/.exec(cikti);
  if (!m) throw new Error("deploy çıktısında workers.dev adresi bulunamadı");
  yerelYaz({ adres: m[0] });
  wrangler(["secret", "put", "OLCUM_ANAHTAR", "-c", "wrangler.yerel.jsonc"], { cwd: WORKER_DIZINI, girdi: yerel.anahtar });
  console.log("Worker dağıtıldı; adres yalnız .durum/yerel.json içinde");
}

/** Bütün geçici kaynakları siler ve `list` çıktılarıyla kanıtlar. */
export async function temizle() {
  const sonuc = [];
  const maske = (s) => s.replace(/\u001b\[[0-9;]*m/g, "").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<kimlik>").replace(/[0-9a-f]{32}/gi, "<hesap>").replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<e-posta>");
  const dene = (etiket, args) => {
    try {
      wrangler(args, { cwd: WORKER_DIZINI });
      sonuc.push(`${etiket}: silindi`);
    } catch (e) {
      const ilk = maske(String(e.stderr ?? e.message)).split("\n").find((x) => x.trim()) ?? "hata";
      sonuc.push(`${etiket}: ${/not exist|not found|does not exist|could not be found|10007|7003/i.test(String(e.stderr ?? e.message)) ? "zaten yok" : "SİLİNEMEDİ"} (${ilk.trim().slice(0, 120)})`);
    }
  };
  dene("Worker arsiv-olcum", ["delete", "--name", "arsiv-olcum", "--force"]);
  // D1 adı, çalışma dizinindeki yapılandırmadaki bağlamadan çözülür: yer tutuculu depo dosyası yerine gerçek kimlikli yerel dosya verilir.
  for (const ad of D1) dene(`D1 ${ad}`, ["d1", "delete", ad, "--skip-confirmation", "-c", "wrangler.yerel.jsonc"]);
  for (const [ad] of VEKTOR) dene(`Vectorize ${ad}`, ["vectorize", "delete", ad, "--force"]);
  console.log(sonuc.join("\n"));
  const l = listeler();
  console.log("--- wrangler d1 list ---\n" + l.d1 + "\n--- wrangler vectorize list ---\n" + l.vectorize + "\n--- wrangler r2 bucket list ---\n" + l.r2 + "\n--- wrangler deployments list --name arsiv-olcum ---\n" + l.workers);
  writeFileSync(join(DEPO_KOKU, "tools", "arsiv-olcum", ".durum", "temizlik-kaniti.txt"), sonuc.join("\n") + "\n\n" + JSON.stringify(l, null, 1));
}
