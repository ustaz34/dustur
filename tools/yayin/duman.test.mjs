// `duman.mjs` sınamaları: yerel sahte MCP sunucusu (127.0.0.1); dışarıya istek gitmez.
//   node --test tools/yayin/duman.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { CAGRILAR, SURE_AZAMI_MS, dumanKos } from "./duman.mjs";

const BETIK = fileURLToPath(new URL("./duman.mjs", import.meta.url));
const ANAHTAR = "SAHTE-anahtar-yalniz-sinama-icin-uydurma-deger-xyz";

/** Her çağrının beklentisini karşılayan zarf. */
function iyiZarf(cagri) {
  // Alan biçimli beklenti (`"var":true`) gerçek alan olarak konur; dizgi içinde kaçışlanmış hâli aranan söz değildir.
  const alanlar = { kunye_dogrula: { var: true }, hesapla: { en_erken: { tarih: "2027-01-17" } } };
  const alan = alanlar[cagri.arac] ?? { ozet: cagri.yer === "zarf" ? "" : cagri.gecmeli };
  const sonuc = { tip: "x", ...alan };
  return {
    durum: cagri.durumlar[0],
    sebep: null,
    sorgu: cagri.girdi,
    sorgu_yorumu: { notlar: cagri.yer === "zarf" ? [cagri.gecmeli] : [] },
    sonuclar: [sonuc],
    belgeler: [],
  };
}

const sunucular = [];
after(() => {
  for (const s of sunucular) {
    s.closeAllConnections();
    s.close();
  }
});

/** `davranis(ad, kacinci)`: "iyi" (varsayılan) | zarf nesnesi | "aski" | "arac_hatasi". `durum`: HTTP durum kodu her isteğe. */
async function sahte({ davranis = () => "iyi", durum = null, yonlendir = null } = {}) {
  const gunluk = { cagrilar: [], baslatma: 0, yetkiler: [] };
  const sayac = new Map();
  const sunucu = createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      gunluk.yetkiler.push(istek.headers.authorization);
      if (durum !== null) {
        yanit.writeHead(durum, { "content-type": "text/plain" });
        // Sunucu, başlığı yankılasa bile anahtar çıktıya girmemeli.
        yanit.end(`yetkisiz: ${istek.headers.authorization} ${istek.headers.host}`);
        return;
      }
      if (yonlendir !== null) {
        yanit.writeHead(307, { location: yonlendir }).end();
        return;
      }
      if (istek.method === "DELETE") {
        yanit.writeHead(200).end();
        return;
      }
      const ileti = JSON.parse(govde);
      if (ileti.method === "initialize") {
        gunluk.baslatma += 1;
        yanit.writeHead(200, { "content-type": "application/json", "mcp-session-id": `oturum-${gunluk.baslatma}` });
        yanit.end(JSON.stringify({ jsonrpc: "2.0", id: ileti.id, result: { protocolVersion: "2025-03-26", capabilities: {} } }));
        return;
      }
      if (ileti.id === undefined) {
        yanit.writeHead(202).end();
        return;
      }
      const { name, arguments: girdi } = ileti.params;
      gunluk.cagrilar.push({ name, girdi, oturum: istek.headers["mcp-session-id"] });
      const kacinci = (sayac.get(name) ?? 0) + 1;
      sayac.set(name, kacinci);
      const ne = davranis(name, kacinci);
      if (ne === "aski") return;
      if (ne === "cok_buyuk") {
        // Geçerli yanıt, 6 MiB dolgunun ardından gelir: boy sınırı yoksa çağrı geçerdi.
        yanit.writeHead(200, { "content-type": "text/event-stream" });
        for (let i = 0; i < 6; i++) yanit.write(`: ${"x".repeat(1024 * 1024)}\n\n`);
        yanit.write(`data: ${JSON.stringify({ jsonrpc: "2.0", id: ileti.id, result: { structuredContent: iyiZarf(CAGRILAR.find((c) => c.arac === name)), content: [] } })}\n\n`);
        return;
      }
      const cagri = CAGRILAR.find((c) => c.arac === name);
      const sonuc = ne === "arac_hatasi" ? { isError: true, content: [{ type: "text", text: `hata ${ANAHTAR}` }] } : { structuredContent: ne === "iyi" ? iyiZarf(cagri) : ne, content: [] };
      // Kapı akış (SSE) döner ve akışı açık tutabilir: istemci yanıtı görünce beklemeyi bırakmalı.
      yanit.writeHead(200, { "content-type": "text/event-stream" });
      yanit.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: ileti.id, result: sonuc })}\n\n`);
    });
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  sunucular.push(sunucu);
  return { adres: `http://127.0.0.1:${sunucu.address().port}/mcp`, gunluk };
}

async function kos(sunucu, ek = {}) {
  const satirlar = [];
  const kod = await dumanKos({ adres: sunucu.adres, anahtar: ANAHTAR, yaz: (s) => satirlar.push(s), bekleMs: 1, ...ek });
  return { kod, satirlar, metin: satirlar.join("\n") };
}

const sizintiYok = (metin, adres) => {
  assert.ok(!metin.includes(ANAHTAR), "anahtar çıktıda");
  assert.ok(!metin.includes("127.0.0.1"), "adres çıktıda");
  if (adres !== undefined) assert.ok(!metin.includes(new URL(adres).host), "sunucu adı çıktıda");
};

test("sekiz_cagri_veri_olarak_yazilidir", () => {
  assert.deepEqual(
    CAGRILAR.map((c) => c.arac),
    ["kaynak_saglik", "mevzuat_getir", "mevzuat_ara", "karar_getir", "kunye_dogrula", "hesapla", "uyum_kontrol", "kurum_karari_getir"],
  );
  assert.equal(SURE_AZAMI_MS, 30_000);
  for (const c of CAGRILAR) {
    assert.ok(c.durumlar.length > 0 && c.gecmeli.length > 0, c.arac);
    assert.ok(!c.durumlar.includes("kaynak_erisilemedi"), c.arac);
    // Aranan söz girdinin yankısından gelmemeli: yankı (`sorgu`) aranan yerin dışındadır.
    assert.ok(c.yer === "zarf" || c.yer === "icerik", c.arac);
  }
});

test("basari: sekiz satır, sonda 8/8, çıkış 0", async () => {
  const s = await sahte();
  const r = await kos(s);
  assert.equal(r.kod, 0, r.metin);
  assert.equal(r.satirlar.filter((x) => x.startsWith("GEÇTİ")).length, 8);
  assert.equal(r.satirlar.at(-1), "8/8");
  assert.equal(r.satirlar.length, 9);
  assert.equal(s.gunluk.baslatma, 1);
  assert.deepEqual(s.gunluk.cagrilar.map((c) => c.name), CAGRILAR.map((c) => c.arac));
  assert.ok(s.gunluk.cagrilar.every((c) => c.oturum === "oturum-1"));
  assert.ok(s.gunluk.yetkiler.every((y) => y === `Bearer ${ANAHTAR}`));
  sizintiYok(r.metin, s.adres);
});

test("yanlis_soz: yalnız o satır düşer, 7/8, çıkış 1", async () => {
  const s = await sahte({ davranis: (ad) => (ad === "mevzuat_getir" ? { durum: "sonuc_var", sorgu: {}, sonuclar: [], belgeler: [{ metin: "başka bir madde" }] } : "iyi") });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /DÜŞTÜ 2\/8 mevzuat_getir.*beklenen söz yok/);
  assert.equal(r.satirlar.at(-1), "7/8");
});

test("girdi_yankisi_beklenen_soz_sayilmaz", async () => {
  const cagri = CAGRILAR[1];
  const s = await sahte({ davranis: (ad) => (ad === cagri.arac ? { durum: "sonuc_var", sorgu: { x: cagri.gecmeli }, sorgu_yorumu: { notlar: [cagri.gecmeli] }, sonuclar: [], belgeler: [] } : "iyi") });
  assert.equal((await kos(s)).kod, 1);
});

test("yanlis_durum: kaynak_erisilemedi sebebiyle yazılır", async () => {
  const s = await sahte({ davranis: (ad) => (ad === "karar_getir" ? { durum: "kaynak_erisilemedi", sebep: "zaman_asimi", sonuclar: [], belgeler: [] } : "iyi") });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /DÜŞTÜ 4\/8 karar_getir.*durum=kaynak_erisilemedi, sebep=zaman_asimi/);
});

test("sunucudan_gelen_serbest_metin_yazilmaz", async () => {
  const s = await sahte({ davranis: (ad) => (ad === "karar_getir" ? { durum: ANAHTAR, sebep: ANAHTAR, sonuclar: [], belgeler: [] } : ad === "hesapla" ? "arac_hatasi" : "iyi") });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /DÜŞTÜ 6\/8 hesapla.*araç hata döndü/);
  sizintiYok(r.metin, s.adres);
});

test("sure_asimi: askıda kalan çağrı düşer, öbürleri koşar", async () => {
  const s = await sahte({ davranis: (ad) => (ad === "mevzuat_ara" ? "aski" : "iyi") });
  const r = await kos(s, { sureMs: 300 });
  assert.equal(r.kod, 1);
  assert.match(r.metin, /DÜŞTÜ 3\/8 mevzuat_ara.*süre aşıldı/);
  assert.equal(r.satirlar.at(-1), "7/8");
  sizintiYok(r.metin, s.adres);
});

test("ilk_cagri_bir_kez_yinelenir (yeni oturumla)", async () => {
  const s = await sahte({ davranis: (ad, kacinci) => (ad === "kaynak_saglik" && kacinci === 1 ? "arac_hatasi" : "iyi") });
  const r = await kos(s);
  assert.equal(r.kod, 0, r.metin);
  assert.equal(s.gunluk.baslatma, 2);
  assert.match(r.satirlar[0], /^GEÇTİ 1\/8 kaynak_saglik .*ikinci denemede/);
  assert.ok(s.gunluk.cagrilar.slice(1).every((c) => c.oturum === "oturum-2"));
});

test("yalniz_ilk_cagri_yinelenir", async () => {
  const s = await sahte({ davranis: (ad, kacinci) => (ad === "mevzuat_getir" && kacinci === 1 ? "arac_hatasi" : "iyi") });
  assert.equal((await kos(s)).kod, 1);
  assert.equal(s.gunluk.cagrilar.filter((c) => c.name === "mevzuat_getir").length, 1);
});

test("401: sekizi de düşer, anahtar ve adres yazılmaz", async () => {
  const s = await sahte({ durum: 401 });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /HTTP 401/);
  assert.equal(r.satirlar.at(-1), "0/8");
  sizintiYok(r.metin, s.adres);
});

test("baglanti_yok: hata iletisi adresi taşımaz", async () => {
  const r = await kos({ adres: "http://127.0.0.1:1/mcp" }, { sureMs: 2000 });
  assert.equal(r.kod, 1);
  assert.match(r.metin, /bağlantı kurulamadı/);
  sizintiYok(r.metin, "http://127.0.0.1:1/mcp");
});

test("sifresiz_uzak_adrese_anahtar_gonderilmez", async () => {
  const satirlar = [];
  const kod = await dumanKos({ adres: "http://ornek.invalid/mcp", anahtar: ANAHTAR, yaz: (s) => satirlar.push(s) });
  assert.equal(kod, 2);
  assert.ok(!satirlar.join("\n").includes("ornek.invalid"));
});

test("yonlendirme_izlenmez: anahtar başka adrese gitmez", async () => {
  const hedef = await sahte();
  const s = await sahte({ yonlendir: hedef.adres });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /HTTP 307/);
  assert.equal(hedef.gunluk.yetkiler.length, 0, "yönlendirilen adrese istek gitti");
  sizintiYok(r.metin, s.adres);
});

test("cok_buyuk_yanit_okunmaz (5 MiB sınırı)", async () => {
  const s = await sahte({ davranis: (ad) => (ad === "mevzuat_getir" ? "cok_buyuk" : "iyi") });
  const r = await kos(s);
  assert.equal(r.kod, 1);
  assert.match(r.metin, /DÜŞTÜ 2\/8 mevzuat_getir.*yanıt çok büyük/);
});

/** Komut satırı: sahte sunucu bu süreçte olduğundan eşzamansız çalıştırılır. */
function komut(env) {
  return new Promise((coz) => {
    const { KAPI_URL: _a, HUKUK_MCP_TOKEN: _b, ...taban } = process.env;
    const c = spawn(process.execPath, [BETIK], { env: { ...taban, ...env } });
    let cikti = "";
    c.stdout.on("data", (p) => (cikti += p));
    c.stderr.on("data", (p) => (cikti += p));
    c.on("close", (kod) => coz({ kod, cikti }));
  });
}

test("komut_satiri: ortam değişkeninden okur, başarıda 0; kök adrese /mcp eklenir", async () => {
  const s = await sahte();
  const r = await komut({ KAPI_URL: s.adres.replace(/\/mcp$/, ""), HUKUK_MCP_TOKEN: ANAHTAR });
  assert.equal(r.kod, 0, r.cikti);
  assert.match(r.cikti, /8\/8/);
  sizintiYok(r.cikti, s.adres);
});

test("komut_satiri: 401'de çıkış 1, anahtar sızmaz", async () => {
  const s = await sahte({ durum: 401 });
  const r = await komut({ KAPI_URL: s.adres, HUKUK_MCP_TOKEN: ANAHTAR });
  assert.equal(r.kod, 1);
  sizintiYok(r.cikti, s.adres);
});

test("komut_satiri: bozuk adres ve bozuk anahtar iletide görünmez", async () => {
  for (const env of [
    { KAPI_URL: "bu bir adres degil GIZLI-adres", HUKUK_MCP_TOKEN: ANAHTAR },
    { KAPI_URL: "http://127.0.0.1:1/mcp", HUKUK_MCP_TOKEN: `${ANAHTAR}\nGIZLI-ek` },
  ]) {
    const r = await komut(env);
    assert.notEqual(r.kod, 0);
    assert.ok(!r.cikti.includes("GIZLI"), r.cikti);
    sizintiYok(r.cikti);
  }
});

test("komut_satiri: değişken yoksa adlarını söyler, çıkış 2", async () => {
  const r = await komut({});
  assert.equal(r.kod, 2);
  assert.match(r.cikti, /KAPI_URL.*HUKUK_MCP_TOKEN/);
});
