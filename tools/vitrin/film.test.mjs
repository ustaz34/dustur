// node --test tools/vitrin/film.test.mjs   (Chrome gerekmez)
import assert from "node:assert/strict";
import { test } from "node:test";
import { CIKIS, DEGME, EGRI, GUNLER, HAREKET, KARE_SAYISI, FPS, okumaPlani, olaylar, SAHNE, SURE, YAZI, yaziSureleri } from "./cizelge.mjs";
import { birlestir, kutular } from "./mp4.mjs";
import { YERI } from "./sahne.mjs";

const OZELLIK = ["sure", "karar", "uydurma", "degisim", "kod", "bunlar"], EPS = 1e-6;

test("süre 70–82 saniye, tam sayı kare", () => { assert.ok(SURE >= 70 && SURE <= 82); assert.ok(Math.abs(SURE * FPS - KARE_SAYISI) < 1e-6); });

test("her yazı okunacak kadar kalır: en az 2,5 sn, uzunsa sözcük başına 0,3 sn", () => {
  for (const y of yaziSureleri()) assert.ok(y.okunur + 1e-6 >= y.gereken, `${y.ad}: ${y.okunur.toFixed(2)} sn, gereken ${y.gereken.toFixed(2)}`);
});

test("birlikte görünen yazıların okuma süresi toplanır: sırayla okuyan kimse hiçbir yazıyı kaçırmaz", () => {
  for (const p of okumaPlani()) assert.ok(p.artan >= -EPS, `${p.ad}: okunması ${p.son.toFixed(2)}, gidişi ${p.cik.toFixed(2)}`);
});

test("aynı anda okunmayı bekleyen en çok iki öbek vardır", () => {
  const plan = okumaPlani();
  for (let t = 0; t < SURE; t += 1 / FPS) { const bekleyen = new Set(plan.filter((p) => YAZI[p.ad].gir <= t && t < Math.min(p.son, p.cik)).map((p) => p.sahne + "/" + p.obek)); assert.ok(bekleyen.size <= 2, `${t.toFixed(2)}: ${[...bekleyen].join(", ")}`); }
});

test("her özellik sahnesinde ad önce gelir, tek başına en az 1 sn okunur, sahne boyunca kalır", () => {
  for (const s of OZELLIK) {
    const b = YAZI[s + ".baslik"], otekiler = Object.values(YAZI).filter((y) => y.sahne === s && y !== b);
    assert.ok(b.gir - SAHNE[s].bas < 0.5, s); assert.ok(Math.min(...otekiler.map((y) => y.gir)) - b.tam >= 1 - EPS, `${s}: ad yalnız ${(Math.min(...otekiler.map((y) => y.gir)) - b.tam).toFixed(2)} sn`);
    assert.ok(b.cik >= Math.max(...otekiler.map((y) => y.cik)) - 0.05, s);
  }
});

test("rafın üstünde iki yazı aynı yerde üst üste gelmez", () => {
  const kutu = (ad) => { const b = YERI[ad], n = YAZI[ad].metin.split("\n").length; return [b.y - b.boy * 0.74, b.y + (n - 1) * (b.adim ?? 0) + b.boy * 0.2]; }, l = Object.keys(YERI);
  for (const a of l) for (const b of l) if (a < b) {
    const [x, y] = [YAZI[a], YAZI[b]], [p, q] = [kutu(a), kutu(b)], zaman = x.gir < y.cik + CIKIS - EPS && y.gir < x.cik + CIKIS - EPS;
    assert.ok(!zaman || p[1] <= q[0] || q[1] <= p[0], `${a} ile ${b}`);
  }
});

test("filmde jargon ve yayında olmayan özellik geçmez", () => {
  for (const y of Object.values(YAZI)) assert.doesNotMatch(y.metin.toLocaleLowerCase("tr"), /mcp|(^|[^\p{L}])(atıf|atf|künye|zarf|araç|arac|takip|takib|bildirim)/u, y.ad);
});

test("metinler tasarımdaki gibidir", () => {
  const m = (ad) => YAZI[ad].metin.replace(/\n */g, " / ");
  for (const [ad, s] of Object.entries({
    acilis: "Yapay zekâ ajanınız / Türk hukukunu kaynağından okusun.", sorun: "Yapay zekâ, olmayan bir kanun maddesini / varmış gibi yazabilir.", cozum: "Düstur ona kanunun ve kararın aslını okutur.",
    ajan: "Yapay zekâ / ajanınız", dustur: "Düstur", kanunlar: "Kanunlar", yuksekMahkeme: "Yargıtay ve Danıştay", aym: "Anayasa Mahkemesi", resmiGazete: "Resmî Gazete", kurul: "Kurul kararları",
    "sure.baslik": "Yasal süreyi hesaplar.", soru: "“Müşteri 1 Aralık’ta teslim aldı. / Cayma süresi ne zaman bitiyor?”", dayanak: "Dayanak: 6502 m. 48/4",
    "karar.baslik": "Mahkeme kararını bulur.", kararSorusu: "“Kira tespit davasında / Yargıtay’ın son kararları neler?”", karar1: "5. Hukuk Dairesi, 5 Ekim 2026 / E. 2026/19903, K. 2026/14509", karar2: "12. Hukuk Dairesi, 24 Eylül 2026 / E. 2026/2003, K. 2026/5643", karar3: "5. Hukuk Dairesi, 21 Eylül 2026 / E. 2026/3972, K. 2026/13508", baglanti: "Her kararın resmî bağlantısı da gelir.",
    "uydurma.baslik": "Uydurma maddeyi yakalar.", taslak: "“Kira artışında TBK m. 344 uygulanır; / ayrıca TBK m. 999 gereği kiracı itiraz edebilir.”", var: "VAR", yok: "YOK", sonMadde: "kanunun son maddesi 649",
    "degisim.baslik": "Kanunun ne zaman değiştiğini gösterir.", degisimSorusu: "“Kişisel verilerin yurt dışına aktarılması / ne zaman değişti?”", kanun9: "6698 sayılı Kanun", madde9: "KVKK m. 9", kanun6698: "6698 sayılı Kanun (KVKK)", degisim: "2 Mart 2024’te kabul edilen / 7499 sayılı Kanunla değişti.", yururluk: "Yürürlük: 1 Haziran 2024",
    "kod.baslik": "Kodunuzu ilgilendiren maddeleri bulur.", "bunlar.baslik": "Bunları da yapar:", gazete: "Resmî Gazete’yi okur.", celiski: "Aynı konuda farklı sonuca varan kararları arar.", kurullar: "KVKK, Rekabet ve Reklam Kurulu kararlarını bulur.", plan: "Hukuki işin planını adım adım çıkarır.",
    son: "Açık kaynak. Kendi Cloudflare hesabınıza kurun, / Claude Code’a bağlayın, sorun.", adres: "github.com/ustaz34/dustur", uyari: "Hukuki görüş değildir.",
  })) assert.equal(m(ad), s);
});

test("cayma yanıtı iki tarihi birlikte gösterir", () => {
  const { tarihErken: a, tarihGec: b } = YAZI;
  assert.equal(a.metin, "14 Aralık 2026\nPazartesi"); assert.equal(b.metin, "15 Aralık 2026\nSalı");
  assert.deepEqual([a.gir, a.tam, a.cik], [b.gir, b.tam, b.cik]);
  assert.equal(new Date(Date.UTC(2026, 11, 14)).getUTCDay(), 1); assert.equal(new Date(Date.UTC(2026, 11, 15)).getUTCDay(), 2);
  assert.equal(GUNLER.length, 14);
});

test("ses olayları çizelgeden türer: her tuş bir harfin, her damga hareketin kendi anında", () => {
  const o = olaylar(), harf = new Set(Object.values(YAZI).flatMap((y) => y.harfler ?? []));
  for (const e of o.filter((e) => e.tur === "tus")) assert.ok(harf.has(e.t));
  assert.deepEqual(o.filter((e) => e.tur === "damga").map((e) => e.t), [HAREKET["Ü.var"].son, HAREKET["Ü.yok"].son]);
  for (const e of o.filter((e) => e.tur === "damga")) assert.ok(Math.abs(e.t * FPS - Math.round(e.t * FPS)) < 1e-6);
  assert.deepEqual(o.filter((e) => e.tur === "tik").map((e) => e.t), GUNLER);
  assert.ok(o.every((e, i) => e.t >= 0 && e.t < SURE && (!i || e.t >= o[i - 1].t)));
});

test("eğriler 0'da başlar 1'de biter; düşen cilt rafa DEGME anında değer", () => { for (const [ad, f] of Object.entries(EGRI)) { assert.ok(Math.abs(f(0)) < 1e-6, ad); assert.ok(Math.abs(f(1) - 1) < 1e-6, ad); } assert.ok(Math.abs(EGRI.dus(DEGME) - 1) < 1e-9); });

test("birleştirici: moov başta, üst veri kutusu yok, konumlar doğru baytı gösterir", () => {
  const p = (n, v) => ({ b: new Uint8Array(n).fill(v) });
  const video = { parca: Array.from({ length: 40 }, (_, i) => ({ ...p(10 + i, 100 + (i % 50)), anahtar: i % 30 === 0 })), w: 64, h: 36, fps: 30, ayar: { description: new Uint8Array([1, 100, 0, 40]) } };
  const ses = { parca: Array.from({ length: 63 }, (_, i) => p(5 + (i % 3), 200)), hiz: 48000, kanal: 2, on: 2112, uzunluk: 64000, ayar: { description: new Uint8Array([0x11, 0x90]) } };
  const m = birlestir({ video, ses }), k = kutular(m), d = new DataView(m.buffer);
  assert.deepEqual(k.map((x) => x.ad), ["ftyp", "moov", "mdat"]);
  const izler = k[1].ic.filter((x) => x.ad === "trak"), bul = (l, ad) => { for (const x of l) { if (x.ad === ad) return x; const y = bul(x.ic, ad); if (y) return y; } };
  assert.equal(izler.length, 2);
  for (const [i, z] of izler.entries()) { const c = bul(z.ic, "stco"), n = d.getUint32(c.bas + 12); for (let j = 0; j < n; j++) { const v = m[d.getUint32(c.bas + 16 + 4 * j)]; assert.ok(i === 0 ? v >= 100 && v < 150 : v === 200); } }
  assert.equal(d.getInt32(bul(izler[1].ic, "elst").bas + 20), 2112);
  const g = Buffer.from(m).toString("latin1"); for (const ad of ["udta", "meta", "uuid"]) assert.ok(!g.includes(ad));
});
