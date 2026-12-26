// K1 araç sözleşmesi: kapının kayıtlı MCP araçlarının adını ve girdi JSON şemasını `contract/araclar.json` dosyasına üretir.
//
//   node scripts/araclar-sozlesme.mjs                 contract/araclar.json'ı yazar
//   node scripts/araclar-sozlesme.mjs --kontrol       dosya güncel değilse 1 ile çıkar (CI; manifest.mjs ile aynı desen)
//   --cikti <dosya>                                   çıktı yolu (testler için)
//
// Şema ELLE KOPYALANMAZ ve ikinci bir yoldan türetilmez: kapının `araclariKaydet` işlevi gerçek bir `McpServer`a kaydedilir ve araç listesi gerçek bir MCP
// istemcisiyle (bellek içi taşıma) `tools/list` olarak istenir. Yani dosyadaki her şey, canlı sunucunun istemciye verdiği `inputSchema` ile aynı koddan
// çıkar (`src/araclar/ortak.ts` `sdkSemasi`: strict zod şemasından türetilen JSON Schema). Bir aracın adı ya da girdisi değişirse sözleşme yeniden üretilip
// commit edilmelidir; CI `--kontrol` ile bunu zorlar. Kabul K1 (Task 18) canlı `tools/list` çıktısını bu dosyayla karşılaştırır.
//
// Kaynak TypeScript'tir (uzantısız içe aktarmalar, JSON modülü): çalışma zamanı derlemesi yerine `esbuild` ile tek dosyaya paketlenir. Yalnız projenin kendi
// kaynağı paketlenir; paketler (`zod`, `@modelcontextprotocol/sdk` …) dışarıda kalır ve bu betikle AYNI `node_modules` kopyasından yüklenir (paket dosyası bu
// yüzden `node_modules/.cache/araclar-sozlesme-*` altına yazılır). Geçici dizin her yolda silinir: başarı ve hata (`try/finally`), normal çıkış ve SIGINT/SIGTERM/
// SIGHUP (`temizlikKur`). Süreç zorla öldürülürse (SIGKILL, elektrik) hiçbir kanca çalışmaz; kalan dizin sonraki çalışmada bir saatten eskiyse silinir
// (`eskiDizinleriTemizle`; yeni dizine dokunulmaz: başka bir sürecin çalışan dizini olabilir).
//
// Çıktı: { araclar: [ { name, inputSchema } ] }. Belirlidir: araçlar ada göre (kod noktası sırası), `inputSchema` içindeki nesne anahtarları özyinelemeli sıralı
// (kayıtta `name` okunurluk için başta kalır), diziler (örn. `required`, `enum`) olduğu gibi, iki boşluk girinti, LF satır sonu ve sonda tek yeni satır.
// `name` ve `inputSchema` MCP `Tool` alanlarıdır (tel biçimi aynen).
// `--kontrol` satır sonlarını normalleştirerek karşılaştırır (Windows'ta autocrlf dosyayı CRLF bırakabilir).

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VARSAYILAN_CIKTI = resolve(GATEWAY, "..", "contract", "araclar.json");
const GECICI_KOK = join(GATEWAY, "node_modules", ".cache");
const GECICI_ONEK = "araclar-sozlesme-";
/** Bundan eski artık dizinler silinir (çalışma saniyeler sürer; bir saat, sürüp giden bir çalışmanın dizinine dokunmamak için geniştir). */
const ESKI_DIZIN_MS = 60 * 60 * 1000;

class UretimHatasi extends Error {}

/** Nesne anahtarlarını özyinelemeli sıralar (kod noktası sırası; yerel ayardan bağımsız). Diziler yerinde kalır. */
function sirala(deger) {
  if (Array.isArray(deger)) return deger.map(sirala);
  if (deger !== null && typeof deger === "object") {
    return Object.fromEntries(
      Object.keys(deger)
        .sort()
        .map((anahtar) => [anahtar, sirala(deger[anahtar])]),
    );
  }
  return deger;
}

const kodNoktasi = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Kapının kaynağını paketleyip yükler: `araclariKaydet` ve üretim manifestleri. */
async function kapiyiYukle(gecici) {
  const cikti = join(gecici, "kapi.mjs");
  await build({
    stdin: {
      contents: 'export { araclariKaydet } from "./src/araclar/index"; export { manifestler } from "./src/manifestler";',
      resolveDir: GATEWAY,
      sourcefile: "araclar-sozlesme-giris.ts",
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    packages: "external",
    loader: { ".md": "text" }, // yetenek metinleri (`src/yetenekler.ts`)
    outfile: cikti,
    logLevel: "silent",
  });
  return import(pathToFileURL(cikti).href);
}

/** Gerçek `McpServer` + gerçek MCP istemcisi (bellek içi taşıma): `tools/list` sayfalarının hepsini toplar. */
async function aracListesi(kapi) {
  const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

  // Sürüm yalnız `initialize` yanıtını etkiler; araç listesine girmez. Kayıt anında `env` okunmaz (araçlar çağrıldığında kullanılır).
  const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
  kapi.araclariKaydet(server, { env: {}, manifestler: kapi.manifestler });
  const istemci = new Client({ name: "araclar-sozlesme", version: "0.0.0" });
  const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
    const araclar = [];
    let imlec;
    do {
      const sayfa = await istemci.listTools(imlec === undefined ? undefined : { cursor: imlec });
      araclar.push(...sayfa.tools);
      imlec = sayfa.nextCursor;
    } while (imlec !== undefined);
    return araclar;
  } finally {
    await istemci.close();
    await server.close();
  }
}

/** Önceki (zorla öldürülen) çalışmalardan kalan, bu betiğin önekini taşıyan ve `ESKI_DIZIN_MS`ten eski dizinleri siler; hata vermez. */
function eskiDizinleriTemizle(simdi = Date.now()) {
  let adlar;
  try {
    adlar = readdirSync(GECICI_KOK);
  } catch {
    return;
  }
  for (const ad of adlar) {
    if (!ad.startsWith(GECICI_ONEK)) continue;
    const yol = join(GECICI_KOK, ad);
    try {
      const durum = statSync(yol);
      if (durum.isDirectory() && simdi - durum.mtimeMs > ESKI_DIZIN_MS) rmSync(yol, { recursive: true, force: true });
    } catch {
      // silinemedi (başka süreç siliyor ya da kilitli): bir sonraki çalışmada yeniden denenir
    }
  }
}

/**
 * `temizle`yi çıkışta ve sonlandırma sinyallerinde de çalıştırır; geri dönen işlev kancaları söker. Sinyalde süreç kendisi çıkar (Node, bir dinleyici varken
 * varsayılan sonlandırmayı yapmaz): 128 + sinyal numarası.
 */
function temizlikKur(temizle) {
  const cikis = () => temizle();
  const sinyaller = { SIGINT: 2, SIGTERM: 15, SIGHUP: 1 };
  const dinleyiciler = Object.entries(sinyaller).map(([ad, no]) => {
    const dinleyici = () => {
      temizle();
      process.exit(128 + no);
    };
    process.once(ad, dinleyici);
    return [ad, dinleyici];
  });
  process.once("exit", cikis);
  return () => {
    process.off("exit", cikis);
    for (const [ad, dinleyici] of dinleyiciler) process.off(ad, dinleyici);
  };
}

/** Çıktı metnini üretir. */
async function uret() {
  mkdirSync(GECICI_KOK, { recursive: true });
  eskiDizinleriTemizle();
  let gecici;
  const temizle = () => {
    if (gecici !== undefined) rmSync(gecici, { recursive: true, force: true });
  };
  const kancalariSok = temizlikKur(temizle);
  try {
    gecici = mkdtempSync(join(GECICI_KOK, GECICI_ONEK));
    const kapi = await kapiyiYukle(gecici);
    const tools = await aracListesi(kapi);
    if (tools.length === 0) throw new UretimHatasi("tools/list boş döndü: hiç araç kayıtlı değil");
    const adlar = tools.map((t) => t.name);
    const tekrar = adlar.filter((ad, i) => adlar.indexOf(ad) !== i);
    if (tekrar.length > 0) throw new UretimHatasi(`tools/list aynı adı birden çok kez içeriyor: ${[...new Set(tekrar)].join(", ")}`);
    const araclar = tools
      .map((t) => {
        if (t.inputSchema === null || typeof t.inputSchema !== "object") throw new UretimHatasi(`${t.name}: inputSchema yok`);
        return { name: t.name, inputSchema: sirala(t.inputSchema) };
      })
      .sort((a, b) => kodNoktasi(a.name, b.name));
    return JSON.stringify({ araclar }, null, 2) + "\n";
  } finally {
    temizle();
    kancalariSok();
  }
}

const lf = (metin) => metin.replace(/\r\n/g, "\n");

function ilkFark(a, b) {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return i + 1;
  return 0;
}

function secenekler(argumanlar) {
  const sonuc = { kontrol: false, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--kontrol") sonuc.kontrol = true;
    else if (a === "--cikti") {
      const deger = argumanlar[++i];
      if (deger === undefined) throw new UretimHatasi(`${a} için değer gerekli`);
      sonuc.cikti = resolve(deger);
    } else throw new UretimHatasi(`bilinmeyen seçenek: ${a} (kullanım: --kontrol, --cikti <dosya>)`);
  }
  return sonuc;
}

async function main(argumanlar) {
  const { kontrol, cikti } = secenekler(argumanlar);
  const yeni = await uret();
  if (kontrol) {
    const eski = existsSync(cikti) ? lf(readFileSync(cikti, "utf-8").replace(/^\uFEFF/, "")) : null;
    if (eski === yeni) {
      console.log(`${cikti}: güncel`);
      return 0;
    }
    const ayrinti = eski === null ? "dosya yok" : `ilk fark ${ilkFark(eski, yeni)}. satırda`;
    console.error(`${cikti}: güncel değil (${ayrinti}). \`node scripts/araclar-sozlesme.mjs\` çalıştırıp sonucu commit edin.`);
    return 1;
  }
  mkdirSync(dirname(cikti), { recursive: true });
  writeFileSync(cikti, yeni, "utf-8");
  console.log(`${cikti}: yazıldı`);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (hata) {
  if (!(hata instanceof UretimHatasi)) throw hata;
  console.error(hata.message);
  process.exitCode = 1;
}
