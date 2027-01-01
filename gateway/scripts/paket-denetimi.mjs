// Paket denetimi: yayımlanacak kapı küçük kalsın, açılışta az iş yapsın ve paketlenmiş hâliyle çalışsın.
//
//   npm run paket-denetimi                 paketi kurar, ölçer, çalıştırır; en büyük parçaları da yazar
//   npm run paket-denetimi -- --kontrol    aynısı; sorun varsa 1 ile çıkar (CI)
//
// NEDEN: Cloudflare, derlenmesi ve üst düzeyi 1 saniyeyi aşan Worker'ı yayına almaz (10021; docs/kurulum.md "Açılış süresi"). Süre makineye göre oynadığı için burada ölçülmez; onu belirleyen üç boy sınırlanır:
// yüklemenin tamamı, derlenen betik (`index.js`) ve açılışta çalışan modüller (girişten durağan `import`la ulaşılanlar; `await import`un ardındakiler sayılmaz).
//
// PAKET ÇALIŞIYOR MU: birim testler `wrangler.jsonc`nin `alias`, `rules` ve `minify` ayarlarını görmez. Bu yüzden kurulan paket Miniflare'de açılır: araç listesi `contract/araclar.json` ile aynı olmalı, betikten
// ayrılan modülleri (gömülü JSON'lar, PDF.js) okuyan araçlar yanıt vermeli, gövde şemaları ya da PDF.js yüklenirken ölen bekçi sonraki çağrıları bozmamalı, kaynak katmanı bekçinin ilk çağrısından önce çalışmamalıdır. Ağ yok: dışarı çıkan her istek burada karşılanır (Bedesten'in «sonuç yok» yanıtı ya da örnek PDF); hesap, sır ve uzak bağlama kullanılmaz.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { jsoncCoz } from "./yapilandirma-esitligi.mjs";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KIB = 1024;

/** `toplam` 6.800 KiB: gövde resmi modülü (JBIG2/CCITT çözücüsü ≈130 KiB) ayrı yüklenir, açılışta derlenmez. */
/** Bayt. Aşılırsa önce büyüyen parçaya bakılır (`npm run paket-denetimi` listeler); sınır, büyüme gerekliyse ve Cloudflare'in bildirdiği açılış süresi rahatsa yükseltilir. Betik 29 Aralık 2026'da 3.200 → 3.300 KiB (tur 34–36 kaynakları; Cloudflare'in bildirdiği açılış 228 ms, sınır 1 sn), 1 Ocak 2027'de 3.300 → 3.350 KiB (arıza haberi, belge metni kanaryası, atıf dilbilgisi; önceki sürümün açılışı 191 ms). */
export const SINIRLAR = { toplam: 6_800 * KIB, betik: 3_350 * KIB, acilis: 1_900 * KIB };

/** Pakete betik olarak girmemesi gerekenler ve onları dışarıda tutan ayar. */
const GIRMEZ = [
  [/(?:^|\/)node_modules\/(@modelcontextprotocol\/(?:client|server)\/.*)$/, "wrangler.jsonc `alias`"],
  [/(?:^|\/)node_modules\/((?:mimetext|mime-db)\/.*)$/, "wrangler.jsonc `alias`"],
  [/(?:^|\/)node_modules\/(zod\/v4\/locales\/(?!en\.js$).*)$/, "wrangler.jsonc `alias`"],
  [/^(src\/(?:uretilen\/(?:html-varliklari|kenar-basliklari(?:\.sikisik)?|konu-sozlugu|kurallar|manifestler|sapka-sozlugu|sureler)|doktrin\/dergiler|i-kokleri|kaynak\/(?:karar|reklam|spk|tihek)-sozluk|kucuk-kanun-nolari)\.json(?:\?raw)?)$/, "wrangler.jsonc `rules` ve `?raw`"],
  [/((?:unpdf\/dist|^src\/uretilen)\/pdfjs\.mjs|^src\/(?:karsi-tez\/bolum\.ts|kaynak\/sema\.ts|(?:yeni-protokol|yetenekler)\.ts|araclar\/(?:tarihce|mevzuat-takip)-govde\.ts|uretilen\/(?:govde-semasi|isci-dogrulayici|konu-yeri|resim|tarihce|yeni-protokol|yetenekler)\.mjs|kaynak\/govde-resmi\.ts)|^yetenekler\/.*\.md(?:\?raw)?)$/, "wrangler.jsonc `build`, `find_additional_modules` ve `alias`"],
];

/**
 * Açılışta çalışmaması gereken kaynak katmanı: bekçi (`src/bekci.ts`) onu ilk gönderiminden önce `await import` ile yükler. Yalnız `sabitler.ts` serbesttir.
 * SINIR: içe aktarma ağacı, üst düzeyde yazılmış `import()`u işlevin içindekinden ayırmaz; ikisi de «dinamik»tir ama ilki açılışta çalışır. Onu paketi çalıştıran denetim yakalar (`KATMAN_IZI`).
 */
const ACILISTA_CALISMAZ = /^src\/kaynak\/(?!sabitler\.ts$)/;

const cikti = (meta) => Object.values(meta.outputs).find((c) => c.entryPoint !== undefined);
const boyu = (meta, yol) => cikti(meta).inputs[yol]?.bytesInOutput ?? 0;

/** Worker açılırken çalışan modüller: girişten durağan içe aktarmayla ulaşılanlar. */
export function acilisModulleri(meta) {
  const gorulen = new Set();
  const bekleyen = [cikti(meta).entryPoint];
  while (bekleyen.length > 0) {
    const yol = bekleyen.pop();
    if (gorulen.has(yol) || meta.inputs[yol] === undefined) continue;
    gorulen.add(yol);
    for (const { path, kind } of meta.inputs[yol].imports) if (kind !== "dynamic-import") bekleyen.push(path);
  }
  return gorulen;
}

const acilisBoyu = (meta) => [...acilisModulleri(meta)].reduce((n, yol) => n + boyu(meta, yol), 0);
const kib = (bayt) => `${Math.ceil(bayt / KIB).toLocaleString("tr-TR")} KiB`;

/** @param {{ meta: object, toplam: number, betik: number }} olcum Boylar bayttır. */
export function paketSorunlari({ meta, toplam, betik }) {
  const sorunlar = [
    ["paketin toplam boyu", toplam, SINIRLAR.toplam],
    ["betiğin boyu", betik, SINIRLAR.betik],
    ["açılışta çalışan modüllerin boyu", acilisBoyu(meta), SINIRLAR.acilis],
  ].flatMap(([ad, boy, sinir]) => (boy > sinir ? [`${ad} ${kib(boy)}, sınır ${kib(sinir)}`] : []));
  for (const yol of Object.keys(meta.inputs)) {
    if (boyu(meta, yol) === 0) continue;
    for (const [desen, ayar] of GIRMEZ) {
      const ad = desen.exec(yol)?.[1];
      if (ad !== undefined) sorunlar.push(`${ad} betiğe girmiş (${ayar} çalışmıyor)`);
    }
  }
  for (const yol of acilisModulleri(meta)) if (ACILISTA_CALISMAZ.test(yol)) sorunlar.push(`${yol} açılışta çalışıyor (kaynak katmanı durağan içe aktarılmış)`);
  return sorunlar;
}

/** Yayındaki komutun kuru koşusu; hesaba ve ağa dokunmaz. */
function paketle(dizin) {
  const wrangler = join(GATEWAY, "node_modules", "wrangler", "bin", "wrangler.js");
  const { status, stdout, stderr } = spawnSync(process.execPath, [wrangler, "deploy", "--dry-run", "--config", "wrangler.jsonc", "--outdir", dizin, `--metafile=${join(dizin, "meta.json")}`], {
    cwd: GATEWAY,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false" },
  });
  if (status !== 0) throw new Error(`wrangler deploy --dry-run başarısız:\n${stdout}\n${stderr}`);
  const moduller = readdirSync(dizin, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && d.name !== "README.md" && d.name !== "meta.json" && !d.name.endsWith(".map"))
    .map((d) => join(d.parentPath, d.name))
    .map((yol) => ({ ad: relative(dizin, yol).replaceAll("\\", "/"), icerik: readFileSync(yol) }));
  return { meta: JSON.parse(readFileSync(join(dizin, "meta.json"), "utf-8")), moduller };
}

const sirala = (d) => (Array.isArray(d) ? d.map(sirala) : d !== null && typeof d === "object" ? Object.fromEntries(Object.keys(d).sort().map((k) => [k, sirala(d[k])])) : d);

/** Her çağrı betikten ayrılmış bir modülü yükletir: `sureler` + `kurallar`, `kurallar`, `konu-sozlugu` + `kenar-basliklari` + `sapka-sozlugu`, PDF.js, `html-varliklari`, `konu-yeri`; kaynağa giden her çağrı `govde-semasi`ni. `beklenen` yanıt metninde geçmelidir. */
const CAGRILAR = [
  ["mevzuat_getir", { tr_uri: "tr://rg/2025-12-26/1" }, '"mimeType":"image/png"'], // JBIG2 çözücüsü (ayrı modül) workerd'de
  ["hesapla", { sure: "cayma", baslangic: "2026-12-01" }, '"durum":"sonuc_var"'],
  ["uyum_kontrol", { profil: {} }, '"durum":"'],
  ["mevzuat_ara", { ifade: "kira tespit" }, "Kira bedeli / "],
  ["karar_getir", { kimlik: "bedesten:2", depth: "full" }, '"mime":"application/pdf"'],
  ["karar_getir", { kimlik: "bedesten:3", depth: "full" }, "Kira çekişmesi ¬it;"],
  ["karsi_tez_tara", { konu: "kira çekişmesi", bolumler: ["kararlar"] }, '"konu_yeri":"'],
  ["mevzuat_takip", { islem: "listele" }, "takipte kanun yok"],
  ["proje_takip", { islem: "oner", kurallar: ["kvkk.aydinlatma.zorunlu_unsurlar"] }, "tr://kanun/6698/m10"],
  ["proje_takip", { islem: "durum" }, "bildirim Worker'ı kurulu değil"], // izlenen yapılandırmada bağ yoktur
  ["mevzuat_tarihce", { mevzuat_no: "4857" }, "arşiv okunamadı"], // denetimin D1'i boştur: yanıtı gövde yazar
];
/** `bedesten:3`ün metni: karakter başvuruları ancak tablo okunabiliyorsa çözülür (`&notit;`: noktalı virgülsüz eski ad). Konu gerekçede geçer ve hükmü okunur: `karsi_tez_tara` kararı gösterir. */
const HTML_KARARI = Buffer.from("<html><body><p>Gere&gbreve;i d&uuml;&scedil;&uuml;n&uuml;ld&uuml;:</p><p>Kira &ccedil;eki&scedil;mesi &notit; yersizdir.</p><p>SONU&Ccedil;: H&uuml;km&uuml;n ONANMASINA, 04.03.2025 tarihinde oybirli&gbreve;iyle karar verildi.</p></body></html>", "utf-8").toString("base64");

/** Karar araması `bedesten:3`ü getirir. */
const KARAR_ARAMASI = { emsalKararList: [{ documentId: "3", itemType: { name: "YARGITAYKARARI", description: "Yargıtay Kararı" }, birimAdi: "3. Hukuk Dairesi", esasNo: "2024/1", kararNo: "2025/1", kararTarihi: "2025-03-04T00:00:00.000+03:00" }], total: 1 };

/** Bekçinin yüklediği ayrı modüller, ilk gereken önce: her birinin ilk yüklemesi yarıda bırakılır. */
const YARIDA_KALANLAR = ["govde-semasi", "pdfjs"];
const yukleme = (ad) => `import("./uretilen/${ad}.mjs")`;

/** `src/kaynak/cagir.ts`in üst düzeyi çalışınca adı yazılan işlev (`keep_names`: esbuild her işlevin adını, modülü çalışırken `Object.defineProperty` ile geri koyar). */
const KATMAN_IZI = "kaynakCagirAyrintili";
/** `index.js`ten önce çalışır ve üst düzeyi çalışan modüllerin işlev adlarını toplar. */
const IZ_MODULU = `
const asil = Object.defineProperty;
globalThis.calisanAdlar = new Set();
Object.defineProperty = (hedef, ad, tanim) => {
  if (ad === "name") globalThis.calisanAdlar.add(tanim.value);
  return asil(hedef, ad, tanim);
};
`;

/**
 * Paketin önündeki giriş: gövde şemalarının ve PDF.js'in ilk yüklemesi başlar başlamaz yüklemeyi isteyen bekçi sıfırlanır (platformun DO sıfırlaması). Yarım kalan `import()` sözü o bağlamla ölür ve hiç sonuçlanmaz; onu saklayan kod,
 * isolate yaşadıkça kaynağa giden her çağrıyı bekletir ya da her PDF'i `pdf_donusturulemedi/bozuk` yapar. Vitest'in Workers projesinde kurulamaz: orada `alias` yoktur, modülleri de workerd değil Vite'ın çalıştırıcısı yükler ve saklar.
 *
 * Girişin varlığının ikinci nedeni: yerel workerd, girişte sınıf ve işleyici dışında bir ad (`ISTEMCI_KAYIT_OMRU_SN`) istemez; yalnız gerekenler aktarılır.
 */
const girisModulu = (siniflar) => `
import "./paket-denetimi-iz.js";
import { KovaBekcisi as Bekci } from "./index.js";
export { default, ${siniflar.filter((s) => s !== "KovaBekcisi").join(", ")} } from "./index.js";
let cagrilan;
export class KovaBekcisi extends Bekci {
  cagir(istek) {
    cagrilan = this.ctx;
    return super.cagir(istek);
  }
  async katmanCalisti() {
    return globalThis.calisanAdlar.has("${KATMAN_IZI}");
  }
}
const kalanlar = new Set(${JSON.stringify(YARIDA_KALANLAR)});
globalThis.yuklenirken = (ad, yukle) => {
  if (!kalanlar.delete(ad)) return yukle(); // yalnız ilki yarıda kalır
  const bekci = cagrilan;
  queueMicrotask(() => bekci.abort("paket denetimi: " + ad + " yüklenirken sıfırlandı")); // çağıran sözü aldıktan (saklıyorsa sakladıktan) sonra, yükleme bitmeden
  return yukle();
};
`;

const YENI_SURUM = "2026-07-28";
const YENI_BASLIKLAR = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": YENI_SURUM };

/** MCP 2026-07-28 yolu (`src/yeni-protokol.ts`, ayrı modül) paketlenmiş hâliyle: eski yolla aynı araçlar ve `yetenekler/`deki her dizin. Oturum yoktur, istekler elle kurulur. */
async function yeniProtokolSorunlari(gonder, eskiAraclar) {
  const iste = async (method) => {
    const yanit = await gonder({ jsonrpc: "2.0", id: 1, method, params: { _meta: { "io.modelcontextprotocol/protocolVersion": YENI_SURUM, "io.modelcontextprotocol/clientInfo": { name: "paket-denetimi", version: "0.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } } });
    const metin = await yanit.text();
    return yanit.status === 200 ? (JSON.parse(metin).result ?? {}) : { hata: `${yanit.status} ${metin.slice(0, 300)}` };
  };
  const [{ tools, hata }, { skills, hata: yetenekHatasi }] = [await iste("tools/list"), await iste("skills/list")];
  const dizinler = readdirSync(join(GATEWAY, "yetenekler")).sort();
  return [
    ...(JSON.stringify(sirala(tools)) === JSON.stringify(sirala(eskiAraclar)) ? [] : [`paketlenmiş kapı MCP ${YENI_SURUM} ile aynı araçları vermedi: ${hata ?? "liste farklı"}`]),
    ...(JSON.stringify(skills?.map((s) => s.frontmatter?.name).sort()) === JSON.stringify(dizinler) ? [] : [`paketlenmiş kapı yeteneklerin hepsini vermedi: ${yetenekHatasi ?? "liste farklı"}`]),
  ];
}

/** Paketi Miniflare'de açar ve gerçek MCP istemcisiyle konuşur; sorunları döner. */
async function calistir(moduller) {
  let betik = moduller.find((m) => m.ad === "index.js").icerik.toString("utf-8");
  for (const ad of YARIDA_KALANLAR) {
    if (betik.split(yukleme(ad)).length !== 2) return [`betikte ${yukleme(ad)} tam bir kez geçmiyor: ${ad} ayrı modülden yüklenmiyor ya da bu denetim güncellenmeli`];
    betik = betik.replace(yukleme(ad), (y) => `globalThis.yuklenirken("${ad}",()=>${y})`);
  }
  const { Miniflare, convertV4MiniflareOptions } = createRequire(createRequire(import.meta.url).resolve("wrangler"))("miniflare");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const ayar = jsoncCoz(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8"));
  const { PDF_ORNEKLERI } = await import("../test/kaynak/altin/pdf-ornek.ts");
  const pdf = PDF_ORNEKLERI.find((o) => o.sonuc.tur === "metin").base64;
  const { JBIG2_RESMI, resimliKarar } = await import("../test/kaynak/pdf-kur.ts");
  const adres = "https://paket.test/mcp";
  const anahtar = "yalniz-paket-denetiminde-gecerli-sahte-anahtar";
  const icerikler = { "paket-denetimi-giris.js": girisModulu(ayar.durable_objects.bindings.map((b) => b.class_name)), "paket-denetimi-iz.js": IZ_MODULU, ...Object.fromEntries(moduller.map((m) => [m.ad, m.icerik.toString("utf-8")])), "index.js": betik };
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      name: ayar.name,
      compatibilityDate: ayar.compatibility_date,
      compatibilityFlags: ayar.compatibility_flags,
      modulesRoot: "/",
      modules: Object.entries(icerikler).map(([path, contents]) => ({ type: /\.m?js$/.test(path) ? "ESModule" : "Text", path, contents })),
      bindings: { ...ayar.vars, ORTAM: "gelistirme", GELISTIRME_API_ANAHTARI: anahtar, MCP_RESOURCE: adres, UA_ILETISIM: "https://paket.invalid" },
      durableObjects: Object.fromEntries(ayar.durable_objects.bindings.map((b) => [b.name, { className: b.class_name, useSQLite: true }])),
      kvNamespaces: ayar.kv_namespaces.map((b) => b.binding),
      r2Buckets: ayar.r2_buckets.map((b) => b.binding),
      d1Databases: ayar.d1_databases.map((b) => b.binding),
      outboundService: async (istek) => {
        if (istek.url.startsWith("https://www.resmigazete.gov.tr/")) {
          return istek.url.endsWith(".pdf")
            ? new Response(resimliKarar([JBIG2_RESMI]), { headers: { "content-type": "application/pdf" } })
            : new Response('<html><body><p><a href="20251226-1.pdf">Karar</a></p></body></html>', { headers: { "content-type": "text/html" } });
        }
        const belge = async () => ((await istek.json()).data?.documentId === "3" ? { content: HTML_KARARI, mimeType: "text/html" } : { content: pdf, mimeType: "application/pdf" });
        const data = istek.url.endsWith("/getDocumentContent") ? await belge() : istek.url.endsWith("/emsal-karar/searchDocuments") ? KARAR_ARAMASI : { mevzuatList: [], total: 0 };
        return Response.json({ data, metadata: { FMTY: "SUCCESS" } });
      },
      handleStructuredLogs: () => undefined,
    }),
  );
  const istemci = new Client({ name: "paket-denetimi", version: "0.0.0" });
  try {
    await istemci.connect(new StreamableHTTPClientTransport(new URL(adres), { fetch: (url, istek) => mf.dispatchFetch(url, istek), requestInit: { headers: { authorization: `Bearer ${anahtar}` } } }));
    const { tools } = await istemci.listTools();
    const sozlesme = JSON.parse(readFileSync(join(GATEWAY, "..", "contract", "araclar.json"), "utf-8"));
    const araclar = tools.map(({ name, inputSchema }) => ({ name, inputSchema })).sort((a, b) => (a.name < b.name ? -1 : 1));
    const sorunlar = JSON.stringify(sirala({ araclar })) === JSON.stringify(sirala(sozlesme)) ? [] : ["paketlenmiş kapının araç listesi contract/araclar.json ile aynı değil"];
    const bekciler = await mf.getDurableObjectNamespace(ayar.durable_objects.bindings.find((b) => b.class_name === "KovaBekcisi").name);
    const katmanCalisti = () => bekciler.get(bekciler.idFromName("paket-denetimi")).katmanCalisti();
    if (await katmanCalisti()) sorunlar.push("kaynak katmanı bekçinin ilk çağrısından önce çalışmış: durağan içe aktarma ya da üst düzeyde `import()`");
    for (const ad of YARIDA_KALANLAR) {
      const yarida = await istemci.callTool({ name: "karar_getir", arguments: { kimlik: "bedesten:1", depth: "full" } });
      if (!JSON.stringify(yarida).includes("tr_isci_cevrimdisi")) sorunlar.push(`${ad} yüklenirken bekçi sıfırlanamadı, sonraki çağrıların denetimi boşa düştü: ${JSON.stringify(yarida.content).slice(0, 400)}`);
    }
    for (const [ad, girdi, beklenen] of CAGRILAR) {
      const yanit = await istemci.callTool({ name: ad, arguments: girdi });
      if (yanit.isError === true || !JSON.stringify([yanit.structuredContent ?? JSON.parse(yanit.content[0].text), yanit.content.slice(1)]).includes(beklenen)) sorunlar.push(`paketlenmiş kapıda ${ad} beklenen yanıtı vermedi: ${JSON.stringify(yanit.content).slice(0, 400)}`);
    }
    if (!(await katmanCalisti())) sorunlar.push(`kaynak katmanının izi (${KATMAN_IZI}) çağrılardan sonra da yok: açılış denetimi boşa düştü, güncellenmeli`);
    return [...sorunlar, ...(await yeniProtokolSorunlari((govde) => mf.dispatchFetch(adres, { method: "POST", headers: { ...YENI_BASLIKLAR, authorization: `Bearer ${anahtar}`, "mcp-method": govde.method }, body: JSON.stringify(govde) }), tools))];
  } finally {
    await istemci.close();
    await mf.dispose();
  }
}

async function main(argumanlar) {
  const kontrol = argumanlar.includes("--kontrol");
  const bilinmeyen = argumanlar.filter((a) => a !== "--kontrol");
  if (bilinmeyen.length > 0) {
    console.error(`bilinmeyen seçenek: ${bilinmeyen.join(" ")} (kullanım: --kontrol)`);
    return 1;
  }
  const dizin = mkdtempSync(join(tmpdir(), "paket-denetimi-"));
  try {
    const { meta, moduller } = paketle(dizin);
    const olcum = { meta, toplam: moduller.reduce((n, m) => n + m.icerik.length, 0), betik: moduller.find((m) => m.ad === "index.js").icerik.length };
    console.log(`toplam ${kib(olcum.toplam)} (sınır ${kib(SINIRLAR.toplam)}) · betik ${kib(olcum.betik)} (${kib(SINIRLAR.betik)}) · açılışta çalışan ${kib(acilisBoyu(meta))} (${kib(SINIRLAR.acilis)})`);
    if (!kontrol) {
      const acilis = acilisModulleri(meta);
      const buyukler = Object.keys(meta.inputs).sort((a, b) => boyu(meta, b) - boyu(meta, a)).slice(0, 25);
      for (const yol of buyukler) console.log(`${kib(boyu(meta, yol)).padStart(10)}  ${acilis.has(yol) ? "açılış" : "sonra "}  ${yol.replace(/^.*node_modules\//, "")}`);
    }
    const sorunlar = [...paketSorunlari(olcum), ...(await calistir(moduller))];
    for (const s of sorunlar) console.error(`SORUN: ${s}`);
    if (sorunlar.length === 0) console.log("paket sınırların içinde ve çalışıyor");
    return kontrol && sorunlar.length > 0 ? 1 : 0;
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
