// Başsız Chrome: ayrı profille açar, yalnız bu bilgisayardaki sunucudan okur, CDP ile kapatır. Paket ve dış ağ yok.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BURASI = dirname(fileURLToPath(import.meta.url));
const YOLLAR = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Filmin kullandığı yazı tipleri (SIL Open Font License). Dosyalar depoya girmez. */
export const YAZI_TIPLERI = [["Big Shoulders", 700, "BigShoulders-Bold.ttf"], ["Instrument Sans", 700, "InstrumentSans-Bold.ttf"], ["Instrument Sans", 400, "InstrumentSans-Regular.ttf"]];
export function yaziDizini(dizin) {
  if (!dizin) throw new Error("--yazi <dizin> gerekli: " + YAZI_TIPLERI.map((y) => y[2]).join(", ") + " dosyalarının bulunduğu dizin.");
  const eksik = YAZI_TIPLERI.map((y) => y[2]).filter((d) => !existsSync(join(dizin, d)));
  if (eksik.length) throw new Error(`Yazı tipi bulunamadı: ${eksik.join(", ")}. Dizin: ${dizin}`);
  return dizin;
}

/** Sayfayı ve modülleri veren, sayfanın gönderdiği çıktıları bellekte tutan yerel sunucu. `ek`: { "/yol": dosya }. */
async function sunucu(yazi, ek) {
  const cikti = new Map();
  const s = createServer((istek, yanit) => {
    const yol = decodeURIComponent(new URL(istek.url, "http://yerel").pathname);
    if (istek.method === "POST") { const p = []; istek.on("data", (d) => p.push(d)); istek.on("end", () => { cikti.set(yol.slice(1), Buffer.concat(p)); yanit.end("tamam"); }); return; }
    const ver = (tur, govde) => { yanit.writeHead(200, { "content-type": tur, "cache-control": "no-store" }); yanit.end(govde); };
    if (yol === "/") return ver("text/html; charset=utf-8", '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>film</title><script type="module" src="/m/sayfa.mjs"></script>');
    if (/^\/m\/[a-z0-9-]+\.mjs$/.test(yol)) return ver("text/javascript; charset=utf-8", readFileSync(join(BURASI, yol.slice(3))));
    const y = YAZI_TIPLERI.find((a) => yol === "/yazi/" + a[2]); if (y && yazi) return ver("font/ttf", readFileSync(join(yazi, y[2])));
    if (ek[yol]) {
      const g = readFileSync(ek[yol]), a = /bytes=(\d+)-(\d*)/.exec(istek.headers.range ?? "");
      if (!a) { yanit.writeHead(200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": g.length }); return yanit.end(g); }
      const bas = +a[1], son = a[2] ? Math.min(+a[2], g.length - 1) : g.length - 1;
      yanit.writeHead(206, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": `bytes ${bas}-${son}/${g.length}`, "content-length": son - bas + 1 }); return yanit.end(g.subarray(bas, son + 1));
    }
    yanit.writeHead(404); yanit.end();
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { adres: `http://127.0.0.1:${s.address().port}/`, cikti, kapat: () => { s.closeAllConnections(); s.close(); } };
}

/** `is({ cagir, al })` süresince Chrome açık kalır. `cagir(kod)`: sayfada çalıştırır, değeri döner; `al(ad)`: sayfanın gönderdiği baytlar. */
export async function chromeIle({ yazi = null, profil, ek = {}, gunluk = console.log }, is) {
  const exe = YOLLAR.find((y) => y && existsSync(y));
  if (!exe) throw new Error("Chrome bulunamadı; yolunu CHROME ortam değişkeniyle verin.");
  mkdirSync(profil, { recursive: true });
  const kapi = join(profil, "DevToolsActivePort"); writeFileSync(kapi, "");
  const sun = await sunucu(yazi, ek);
  const surec = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--no-first-run", "--disable-background-networking", "--disable-component-update", "--disable-extensions", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
  const kapandi = new Promise((r) => surec.on("exit", r));
  let satir;
  for (let i = 0; i < 300 && !satir; i++) { await bekle(200); const s = readFileSync(kapi, "utf8"); if (s.includes("\n")) satir = s.split("\n"); }
  if (!satir) { sun.kapat(); throw new Error("Chrome bir dakikada açılmadı."); }
  const ws = new WebSocket(`ws://127.0.0.1:${satir[0].trim()}${satir[1].trim()}`);
  await new Promise((r, h) => { ws.onopen = r; ws.onerror = () => h(new Error("Chrome'a bağlanılamadı")); });
  let no = 0; const bekleyen = new Map();
  ws.onmessage = (m) => {
    const v = JSON.parse(m.data);
    if (v.id) { bekleyen.get(v.id)?.(v); bekleyen.delete(v.id); } else if (v.method === "Runtime.consoleAPICalled") gunluk(v.params.args.map((a) => a.value ?? a.description).join(" ")); else if (v.method === "Runtime.exceptionThrown") gunluk("sayfa hatası: " + (v.params.exceptionDetails.exception?.description ?? v.params.exceptionDetails.text));
  };
  const cdp = (method, params = {}, sessionId) => new Promise((r) => { const id = ++no; bekleyen.set(id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  try {
    const { result: { targetId } } = await cdp("Target.createTarget", { url: "about:blank" });
    const { result: { sessionId } } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    await cdp("Runtime.enable", {}, sessionId);
    await cdp("Page.navigate", { url: sun.adres }, sessionId);
    const cagir = async (kod) => {
      const y = await cdp("Runtime.evaluate", { expression: `(async () => JSON.stringify(await (${kod})))()`, awaitPromise: true, returnByValue: true }, sessionId);
      if (y.error || y.result.exceptionDetails) throw new Error("Sayfada hata: " + (y.error?.message ?? y.result.exceptionDetails.exception?.description ?? y.result.exceptionDetails.text));
      return y.result.result.value === undefined ? undefined : JSON.parse(y.result.result.value);
    };
    for (let i = 0; ; i++) { if (await cagir("Boolean(globalThis.film)").catch(() => false)) break; if (i > 150) throw new Error("Sayfa hazır olmadı."); await bekle(200); }
    await cagir("film.hazirla(" + JSON.stringify(yazi ? YAZI_TIPLERI : []) + ")");
    return await is({ cagir, al: (ad) => { const g = sun.cikti.get(ad); if (!g) throw new Error("sayfa göndermedi: " + ad); return g; } });
  } finally {
    await Promise.race([cdp("Browser.close"), bekle(3000)]); await Promise.race([kapandi, bekle(8000)]); sun.kapat(); try { ws.close(); } catch { /* zaten kapalı */ }
  }
}
