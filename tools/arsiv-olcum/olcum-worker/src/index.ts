// Arşiv Görev 0 ölçüm Worker'ı (GEÇİCİ, atılabilir). Üretim kapısına bağlanmaz; ölçüm bitince kosu.mjs `temizle` ile silinir.
//
// Uçlar (hepsi POST + JSON; `Authorization: Bearer <OLCUM_ANAHTAR>` zorunlu; anahtar yoksa ya da yanlışsa 404):
//   /hazirla         ana D1 şemasını kurar (parca + üç FTS5 kolu: kökleyici snowball / hafif / kökleyicisiz)
//   /ice-al          parçaları D1'e yazar (normal + kök burada hesaplanır: gateway/src/arsiv/normal.ts içe aktarılır, yeniden yazılmadı)
//   /vektor-ekle     D1'deki parçaları gömer ve Vectorize'a yazar (gemma: 768 + 256; bge: 1024)
//   /vektor-durum    Vectorize indekslerinin describe() çıktısı
//   /ara             sorular için kelime kolları (FTS5 BM25) ve vektör kolları (topK 50) ham sıralamaları
//   /rerank          aday parçaları bge-reranker-base ile yeniden sıralar
//   /yazma/*         D1 `rows_written` ölçümü (planlanan şema: FTS5 dış içerik + tetikleyiciler, künye dizinleri)
//   /bellek          Parquet satır grubunu pencere pencere okur (Workflow ya da Container kararı için bellek/CPU denemesi)
//   /link            Korpus document_id → resmî bağlantı yoklaması (≤5 istek/kaynak; iletişim adresi olmadan HİÇ istek atılmaz)
//
// Günlükte sorgu metni, belge metni ve kişisel veri YOKTUR: yanıtlar yalnız sayılar, kimlikler ve süreler taşır.

import { decompress as zstdAc } from "fzstd";
import { parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { KOKLEYICILER, ftsSorgusu, kokMetin, normalMetin } from "../../../../gateway/src/arsiv/normal";

interface Env {
  AI: Ai;
  DB: D1Database;
  DB_YAZMA: D1Database;
  V256: VectorizeIndex;
  V768: VectorizeIndex;
  V1024: VectorizeIndex;
  OLCUM_ANAHTAR?: string;
  OLCUM_UA_ILETISIM?: string;
  OLCUM_LINK_ACIK?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const GEMMA = "@cf/google/embeddinggemma-2";
const BGE = "@cf/baai/bge-m3";
const RERANKER = "@cf/baai/bge-reranker-base";
const FTS_AYARI = `tokenize = "unicode61 remove_diacritics 0 tokenchars '_'"`;
const TOPK = 50;

const json = (govde: unknown, durum = 200): Response =>
  new Response(JSON.stringify(govde), { status: durum, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function yetkili(istek: Request, env: Env): Promise<boolean> {
  const anahtar = env.OLCUM_ANAHTAR;
  if (!anahtar || anahtar.length < 32) return false;
  const gelen = (istek.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const enc = new TextEncoder();
  const a = enc.encode(gelen.padEnd(anahtar.length));
  const b = enc.encode(anahtar);
  if (a.length !== b.length) return false;
  return gelen.length === anahtar.length && (crypto.subtle as Any).timingSafeEqual(a, b);
}

const topla = (xs: Array<D1Result | D1Response>): number => xs.reduce((t, r) => t + (r.meta?.rows_written ?? 0), 0);

function l2(v: number[]): number[] {
  let t = 0;
  for (const x of v) t += x * x;
  const n = Math.sqrt(t) || 1;
  return v.map((x) => x / n);
}
/** Matryoshka kesme: ilk n boyut + yeniden L2 normalleştirme (embeddinggemma-2 `dimensions` davranışıyla `/gomme-dogrula` ile karşılaştırılır). */
const kes = (v: number[], n: number): number[] => l2(v.slice(0, n));

// ---------------------------------------------------------------------------------------------------------------------
// Gömme
// ---------------------------------------------------------------------------------------------------------------------

type GommeSonucu = { vek: number[][]; token: number | null };

function vektorler(r: Any): number[][] {
  if (Array.isArray(r?.data) && r.data.length > 0 && Array.isArray(r.data[0])) return r.data as number[][];
  if (Array.isArray(r?.data) && r.data.length > 0 && r.data[0]?.embedding) return r.data.map((d: Any) => d.embedding as number[]);
  throw new Error(`gömme yanıtı beklenmeyen biçimde: ${JSON.stringify(Object.keys(r ?? {}))}`);
}
function tokenSayisi(r: Any): number | null {
  const u = r?.usage;
  if (!u) return null;
  return u.prompt_tokens ?? u.total_tokens ?? u.input_tokens ?? null;
}

const gemmaBelge = (m: string): string => `title: none | text: ${m}`;
const gemmaSorgu = (m: string): string => `task: search result | query: ${m}`;

async function gemma(env: Env, metinler: string[], boyut?: number): Promise<GommeSonucu> {
  const girdi: Any = { input: metinler };
  if (boyut !== undefined) girdi.dimensions = boyut;
  const r: Any = await env.AI.run(GEMMA as Any, girdi);
  return { vek: vektorler(r), token: tokenSayisi(r) };
}
async function bge(env: Env, metinler: string[]): Promise<GommeSonucu> {
  const r: Any = await env.AI.run(BGE as Any, { text: metinler });
  return { vek: vektorler(r), token: tokenSayisi(r) };
}

// ---------------------------------------------------------------------------------------------------------------------
// D1 ana şema + kelime kolları
// ---------------------------------------------------------------------------------------------------------------------

const KOLLAR = [
  { ad: "snowball", tablo: "fts_s" },
  { ad: "hafif", tablo: "fts_h" },
  { ad: "yok", tablo: "fts_y" },
] as const;

async function hazirla(env: Env): Promise<unknown> {
  const sorgular = [
    "CREATE TABLE IF NOT EXISTS parca (rowid INTEGER PRIMARY KEY, belge INTEGER NOT NULL, sira INTEGER NOT NULL, madde_no TEXT, ham TEXT NOT NULL)",
    ...KOLLAR.map((k) => `CREATE VIRTUAL TABLE IF NOT EXISTS ${k.tablo} USING fts5(normal, kok, content='', ${FTS_AYARI})`),
  ];
  await env.DB.batch(sorgular.map((s) => env.DB.prepare(s)));
  return { tamam: true };
}

type GelenParca = { rowid: number; belge: number; sira: number; madde_no: string | null; ham: string };

async function iceAl(env: Env, govde: { parcalar: GelenParca[] }): Promise<unknown> {
  const t0 = Date.now();
  const parcalar = govde.parcalar;
  if (!Array.isArray(parcalar) || parcalar.length === 0 || parcalar.length > 60) throw new Error("1–60 parça beklenir");
  const var_ = new Set<number>();
  {
    const yer = parcalar.map(() => "?").join(",");
    const r = await env.DB.prepare(`SELECT rowid FROM parca WHERE rowid IN (${yer})`).bind(...parcalar.map((p) => p.rowid)).all<{ rowid: number }>();
    for (const s of r.results) var_.add(s.rowid);
  }
  const yeni = parcalar.filter((p) => !var_.has(p.rowid));
  const stmts: D1PreparedStatement[] = [];
  const pIns = env.DB.prepare("INSERT INTO parca (rowid, belge, sira, madde_no, ham) VALUES (?,?,?,?,?)");
  const fIns = KOLLAR.map((k) => env.DB.prepare(`INSERT INTO ${k.tablo} (rowid, normal, kok) VALUES (?,?,?)`));
  const t1 = Date.now();
  for (const p of yeni) {
    const normal = normalMetin(p.ham);
    const kokS = kokMetin(normal, "snowball");
    const kokH = kokMetin(normal, "hafif");
    stmts.push(pIns.bind(p.rowid, p.belge, p.sira, p.madde_no, p.ham));
    stmts.push(fIns[0]!.bind(p.rowid, normal, kokS));
    stmts.push(fIns[1]!.bind(p.rowid, normal, kokH));
    stmts.push(fIns[2]!.bind(p.rowid, normal, normal)); // kökleyicisiz kol: kok sütunu = normal sütunu
  }
  const t2 = Date.now();
  let yazilan = 0;
  if (stmts.length > 0) yazilan = topla(await env.DB.batch(stmts));
  return { yeni: yeni.length, atlanan: parcalar.length - yeni.length, rows_written: yazilan, ms: { hazirlik: t2 - t1, toplam: Date.now() - t0 } };
}

/** `ftsSorgusu`'nu kökleyici kolu için kullanır: yalnız kök işlevi değiştirilir, sorgu kurma kodu (durak sözcükler, tırnak, güvenli ifade) aynen çalışır. */
function ftsIfadesi(sorgu: string, kol: (typeof KOLLAR)[number]["ad"]): string | null {
  const asil = KOKLEYICILER.snowball;
  try {
    if (kol === "hafif") KOKLEYICILER.snowball = KOKLEYICILER.hafif;
    else if (kol === "yok") KOKLEYICILER.snowball = (k: string) => k;
    return ftsSorgusu(sorgu).ifade;
  } finally {
    KOKLEYICILER.snowball = asil;
  }
}

/** `ftsSorgusu` çıktısının terimlerini AND yerine OR ile bağlar (terimler `kolon:"..."` biçimindedir; yalnız terimler arasındaki işleç değişir). */
const veyaIfadesi = (ifade: string): string => ifade.replace(/(?<=")\s+AND\s+(?=(?:kok|normal):")/g, " OR ");

type KolSonucu = { sonuc: Array<[number, number]>; ms: number; ifade_var: boolean };

async function kelimeAra(env: Env, sorgu: string): Promise<Record<string, KolSonucu>> {
  const cikti: Record<string, KolSonucu> = {};
  for (const k of KOLLAR) {
    const ifadeVe = ftsIfadesi(sorgu, k.ad);
    for (const [ek, ifade] of [["", ifadeVe], ["_veya", ifadeVe === null ? null : veyaIfadesi(ifadeVe)]] as const) {
      const t0 = Date.now();
      if (ifade === null) {
        cikti[k.ad + ek] = { sonuc: [], ms: 0, ifade_var: false };
        continue;
      }
      const r = await env.DB.prepare(`SELECT rowid, rank FROM ${k.tablo} WHERE ${k.tablo} MATCH ?1 ORDER BY rank LIMIT ${TOPK}`).bind(ifade).all<{ rowid: number; rank: number }>();
      cikti[k.ad + ek] = { sonuc: r.results.map((x) => [x.rowid, x.rank]), ms: Date.now() - t0, ifade_var: true };
    }
  }
  return cikti;
}

// ---------------------------------------------------------------------------------------------------------------------
// Vektör
// ---------------------------------------------------------------------------------------------------------------------

async function vektorEkle(env: Env, g: { model: "gemma" | "bge"; bas: number; son: number }): Promise<unknown> {
  const t0 = Date.now();
  const r = await env.DB.prepare("SELECT rowid, ham FROM parca WHERE rowid >= ?1 AND rowid <= ?2 ORDER BY rowid").bind(g.bas, g.son).all<{ rowid: number; ham: string }>();
  const satirlar = r.results;
  let token = 0;
  let tokenBilinmiyor = false;
  const ALT = 16;
  for (let i = 0; i < satirlar.length; i += ALT) {
    const kesit = satirlar.slice(i, i + ALT);
    if (g.model === "gemma") {
      const s = await gemma(env, kesit.map((x) => gemmaBelge(x.ham)));
      if (s.token === null) tokenBilinmiyor = true;
      else token += s.token;
      await env.V768.upsert(kesit.map((x, j) => ({ id: String(x.rowid), values: s.vek[j]! })));
      await env.V256.upsert(kesit.map((x, j) => ({ id: String(x.rowid), values: kes(s.vek[j]!, 256) })));
    } else {
      const s = await bge(env, kesit.map((x) => x.ham));
      if (s.token === null) tokenBilinmiyor = true;
      else token += s.token;
      await env.V1024.upsert(kesit.map((x, j) => ({ id: String(x.rowid), values: s.vek[j]! })));
    }
  }
  return { model: g.model, n: satirlar.length, token: tokenBilinmiyor ? null : token, ms: Date.now() - t0 };
}

async function vektorDurum(env: Env): Promise<unknown> {
  const d = async (i: VectorizeIndex): Promise<unknown> => (i as Any).describe();
  return { v256: await d(env.V256), v768: await d(env.V768), v1024: await d(env.V1024) };
}

/** embeddinggemma-2 `dimensions: 256` ile yerel kesme (768'in ilk 256 boyutu, L2) örtüşüyor mu? */
async function gommeDogrula(env: Env, g: { metinler: string[] }): Promise<unknown> {
  const tam = await gemma(env, g.metinler.map(gemmaBelge));
  const kisa = await gemma(env, g.metinler.map(gemmaBelge), 256);
  const cos = (a: number[], b: number[]): number => a.reduce((t, x, i) => t + x * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b));
  return {
    kosinus: tam.vek.map((v, i) => cos(kes(v, 256), kisa.vek[i]!)),
    uzunluk_768: tam.vek[0]!.length,
    uzunluk_256: kisa.vek[0]!.length,
    token_768: tam.token,
    token_256: kisa.token,
  };
}

async function vektorAra(env: Env, sorgu: string): Promise<Record<string, { sonuc: Array<[number, number]>; ms: number }>> {
  const cikti: Record<string, { sonuc: Array<[number, number]>; ms: number }> = {};
  const al = (r: VectorizeMatches): Array<[number, number]> => r.matches.map((m) => [Number(m.id), m.score]);
  {
    const t0 = Date.now();
    const q = (await gemma(env, [gemmaSorgu(sorgu)])).vek[0]!;
    const te = Date.now() - t0;
    const a = Date.now();
    const r768 = await env.V768.query(q, { topK: TOPK });
    cikti.g768 = { sonuc: al(r768), ms: te + (Date.now() - a) };
    const b = Date.now();
    const r256 = await env.V256.query(kes(q, 256), { topK: TOPK });
    cikti.g256 = { sonuc: al(r256), ms: te + (Date.now() - b) };
  }
  {
    const t0 = Date.now();
    const q = (await bge(env, [sorgu])).vek[0]!;
    const r = await env.V1024.query(q, { topK: TOPK });
    cikti.b1024 = { sonuc: al(r), ms: Date.now() - t0 };
  }
  return cikti;
}

async function ara(env: Env, g: { sorular: Array<{ kimlik: string; soru: string }>; kollar?: string[] }): Promise<unknown> {
  const kollar = g.kollar ?? ["kelime", "vektor"];
  const cikti = [];
  for (const s of g.sorular) {
    const kayit: Record<string, unknown> = { kimlik: s.kimlik };
    if (kollar.includes("kelime")) kayit.kelime = await kelimeAra(env, s.soru);
    if (kollar.includes("vektor")) kayit.vektor = await vektorAra(env, s.soru);
    cikti.push(kayit);
  }
  return { sonuclar: cikti };
}

async function rerank(env: Env, g: { soru: string; rowidler: number[] }): Promise<unknown> {
  if (g.rowidler.length === 0 || g.rowidler.length > 50) throw new Error("1–50 aday");
  const yer = g.rowidler.map(() => "?").join(",");
  const r = await env.DB.prepare(`SELECT rowid, ham FROM parca WHERE rowid IN (${yer})`).bind(...g.rowidler).all<{ rowid: number; ham: string }>();
  const harita = new Map(r.results.map((x) => [x.rowid, x.ham]));
  const adaylar = g.rowidler.filter((id) => harita.has(id));
  const t0 = Date.now();
  const yanit: Any = await env.AI.run(RERANKER as Any, { query: g.soru, contexts: adaylar.map((id) => ({ text: harita.get(id)! })), top_k: adaylar.length });
  const liste: Array<{ id: number; score: number }> = yanit.response ?? yanit.data ?? [];
  return { sira: liste.map((x) => [adaylar[x.id]!, x.score]), ms: Date.now() - t0, token_tahmini: Math.ceil(adaylar.reduce((t, id) => t + harita.get(id)!.length, 0) / 3.5) };
}

// ---------------------------------------------------------------------------------------------------------------------
// D1 yazma maliyeti (rows_written) — planlanan şema (plan Task 4)
// ---------------------------------------------------------------------------------------------------------------------

const YAZMA_SEMA = [
  `CREATE TABLE IF NOT EXISTS belge (kimlik TEXT PRIMARY KEY, tur TEXT NOT NULL CHECK (tur IN ('mevzuat','karar','rg')), kaynak TEXT NOT NULL, kaynak_kolu TEXT NOT NULL, kunye_json TEXT NOT NULL, tamlik TEXT NOT NULL, alinma_zamani TEXT NOT NULL, ham_sha256 TEXT, dedupe_anahtari TEXT, es_kimlikler_json TEXT NOT NULL DEFAULT '[]', indeks_durumu TEXT NOT NULL, kokleyici TEXT NOT NULL, kaynak_veri TEXT)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS belge_dedupe ON belge(dedupe_anahtari) WHERE dedupe_anahtari IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS parca (rowid INTEGER PRIMARY KEY, belge_kimlik TEXT NOT NULL, sira INTEGER NOT NULL, madde_no TEXT, ham TEXT NOT NULL, normal TEXT NOT NULL, kok TEXT NOT NULL, UNIQUE(belge_kimlik, sira))`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS parca_fts USING fts5(normal, kok, content='parca', content_rowid='rowid', ${FTS_AYARI})`,
  `CREATE TRIGGER IF NOT EXISTS parca_ai AFTER INSERT ON parca BEGIN INSERT INTO parca_fts(rowid, normal, kok) VALUES (new.rowid, new.normal, new.kok); END`,
  `CREATE TRIGGER IF NOT EXISTS parca_ad AFTER DELETE ON parca BEGIN INSERT INTO parca_fts(parca_fts, rowid, normal, kok) VALUES('delete', old.rowid, old.normal, old.kok); END`,
  `CREATE TRIGGER IF NOT EXISTS parca_au AFTER UPDATE ON parca BEGIN INSERT INTO parca_fts(parca_fts, rowid, normal, kok) VALUES('delete', old.rowid, old.normal, old.kok); INSERT INTO parca_fts(rowid, normal, kok) VALUES (new.rowid, new.normal, new.kok); END`,
  `CREATE TABLE IF NOT EXISTS kota (kalem TEXT PRIMARY KEY, donem_bas TEXT NOT NULL, kullanilan INTEGER NOT NULL, tavan INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS kunye (corpus_id TEXT PRIMARY KEY, source TEXT NOT NULL, daire TEXT NOT NULL, daire_normal TEXT NOT NULL, esas_no TEXT NOT NULL, karar_no TEXT, karar_tarihi TEXT, metin_uzunlugu INTEGER NOT NULL, maskeli_sayisi INTEGER NOT NULL, paket TEXT NOT NULL, ofset INTEGER NOT NULL, uzunluk INTEGER NOT NULL, raw_sha256 TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS kunye_daire_esas ON kunye(daire_normal, esas_no)`,
  `CREATE INDEX IF NOT EXISTS kunye_daire_karar ON kunye(daire_normal, karar_no)`,
  `CREATE INDEX IF NOT EXISTS kunye_tarih ON kunye(source, karar_tarihi)`,
];

async function yazmaHazirla(env: Env): Promise<unknown> {
  const r = await env.DB_YAZMA.batch(YAZMA_SEMA.map((s) => env.DB_YAZMA.prepare(s)));
  return { tamam: true, rows_written: topla(r) };
}

/** Parçaları planlanan şemaya yazar; belge ve parça satırlarının `rows_written`'ını ayrı döner. */
async function yazmaParca(env: Env, g: { belgeler: Array<{ kimlik: string; tur: string }>; parcalar: Array<{ rowid: number; belge: string; sira: number; madde_no: string | null; ham: string }> }): Promise<unknown> {
  const bIns = env.DB_YAZMA.prepare(
    "INSERT OR IGNORE INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, ham_sha256, dedupe_anahtari, es_kimlikler_json, indeks_durumu, kokleyici, kaynak_veri) VALUES (?,?,?,?,?,?,?,NULL,NULL,'[]',?,?,NULL)",
  );
  const pIns = env.DB_YAZMA.prepare("INSERT INTO parca (rowid, belge_kimlik, sira, madde_no, ham, normal, kok) VALUES (?,?,?,?,?,?,?)");
  const bSt = g.belgeler.map((b) => bIns.bind(b.kimlik, b.tur, "olcum", "arsiv_sicak", JSON.stringify({ ad: "örnek künye", tur: b.tur }), "tam", "2026-12-20T00:00:00Z", "vektor_bekliyor", "snowball@1"));
  const pSt = g.parcalar.map((p) => {
    const normal = normalMetin(p.ham);
    return pIns.bind(p.rowid, p.belge, p.sira, p.madde_no, p.ham, normal, kokMetin(normal, "snowball"));
  });
  const rb = bSt.length ? await env.DB_YAZMA.batch(bSt) : [];
  const rp = pSt.length ? await env.DB_YAZMA.batch(pSt) : [];
  return { belge_rows_written: topla(rb), parca_rows_written: topla(rp), belge: bSt.length, parca: pSt.length };
}

const DAIRELER = Array.from({ length: 150 }, (_, i) => `${(i % 30) + 1}. ${i % 2 ? "Hukuk" : "Ceza"} Dairesi ${i}`);
function kunyeSatiri(i: number): unknown[] {
  const yil = 1997 + (i % 29);
  const daire = DAIRELER[i % DAIRELER.length]!;
  const kimlik = `yargitay:${1_000_000_000 + i * 37}`;
  return [kimlik, "yargitay", daire, daire.toLowerCase().replace(/[^a-z0-9ğüşıöç]+/g, "-"), `${yil}/${(i * 7) % 50000}`, `${yil + 1}/${(i * 13) % 50000}`, `${yil + 1}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`, 2000 + (i % 40000), i % 3, `paket-${Math.floor(i / 5000)}`, (i % 5000) * 700, 500 + (i % 3000), `${(i * 2654435761 >>> 0).toString(16).padStart(8, "0")}${"ab".repeat(28)}`];
}
async function yazmaKunye(env: Env, g: { bas: number; adet: number }): Promise<unknown> {
  const SATIR_BASINA = 13;
  const KUME = Math.floor(99 / SATIR_BASINA); // 100 bağlı parametre sınırı
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < g.adet; i += KUME) {
    const n = Math.min(KUME, g.adet - i);
    const yer = Array.from({ length: n }, () => `(${Array(SATIR_BASINA).fill("?").join(",")})`).join(",");
    const degerler: unknown[] = [];
    for (let j = 0; j < n; j++) degerler.push(...kunyeSatiri(g.bas + i + j));
    stmts.push(env.DB_YAZMA.prepare(`INSERT INTO kunye VALUES ${yer}`).bind(...degerler));
  }
  const r = await env.DB_YAZMA.batch(stmts);
  return { adet: g.adet, rows_written: topla(r) };
}
async function yazmaSayim(env: Env): Promise<unknown> {
  const say = async (t: string): Promise<number> => (await env.DB_YAZMA.prepare(`SELECT count(*) AS n FROM ${t}`).first<{ n: number }>())!.n;
  return { belge: await say("belge"), parca: await say("parca"), kunye: await say("kunye") };
}

// ---------------------------------------------------------------------------------------------------------------------
// Parquet satır grubu bellek/CPU denemesi (ICE_AKTARMA_YOLU)
// ---------------------------------------------------------------------------------------------------------------------

const HF_YOL = /^data\/[a-z_]+\/train-[0-9]{5}-of-[0-9]{5}\.parquet$/;
const HF_COMMIT = /^[0-9a-f]{40}$/;

async function bellek(env: Env, g: { commit: string; yol: string; bayt: number; grup: number; pencere?: number; gzip_ornek_arali?: number }): Promise<unknown> {
  void env;
  if (!HF_COMMIT.test(g.commit) || !HF_YOL.test(g.yol)) throw new Error("geçersiz hedef");
  const url = `https://huggingface.co/datasets/mrfg/turkish-court-decisions/resolve/${g.commit}/${g.yol}`;
  let istek = 0;
  let indirilen = 0;
  const onbellek = new Map<string, ArrayBuffer>();
  const dosya = {
    byteLength: g.bayt,
    async slice(bas: number, son?: number): Promise<ArrayBuffer> {
      const anahtar = `${bas}-${son}`;
      const var_ = onbellek.get(anahtar);
      if (var_) return var_;
      const y = await fetch(url, { headers: { Range: `bytes=${bas}-${son === undefined ? "" : son - 1}`, "User-Agent": "loop-hukuk-altyapi-olcum/0.1 (arsiv gorev0 bellek denemesi)" } });
      istek++;
      if (y.status !== 206) {
        await y.body?.cancel();
        throw new Error(`HF Range yanıtı ${y.status}`);
      }
      const ab = await y.arrayBuffer();
      indirilen += ab.byteLength;
      if (ab.byteLength > 1_000_000) {
        for (const k of [...onbellek.keys()]) if ((onbellek.get(k)?.byteLength ?? 0) > 1_000_000) onbellek.delete(k); // yalnız son büyük parça (sütun yığını) tutulur
      }
      onbellek.set(anahtar, ab);
      return ab;
    },
  };
  const compressors = { ZSTD: (girdi: Uint8Array) => zstdAc(girdi) };
  const t0 = Date.now();
  const meta = await parquetMetadataAsync(dosya as Any);
  let bas = 0;
  for (let i = 0; i < g.grup; i++) bas += Number(meta.row_groups[i]!.num_rows);
  const n = Number(meta.row_groups[g.grup]!.num_rows);
  const pencere = g.pencere ?? 2000;
  const aralik = g.gzip_ornek_arali ?? 25;
  let satir = 0;
  let karakter = 0;
  let enBuyukPencereMs = 0;
  let gzipMs = 0;
  let gzipSatir = 0;
  let gzipBayt = 0;
  const ilkPencereMs: number[] = [];
  for (let b = bas; b < bas + n; b += pencere) {
    const p0 = Date.now();
    const sat = await parquetReadObjects({ file: dosya as Any, metadata: meta, compressors: compressors as Any, columns: ["text"], rowStart: b, rowEnd: Math.min(b + pencere, bas + n) });
    for (let i = 0; i < sat.length; i++) {
      const metin = (sat[i] as Any).text as string;
      satir++;
      karakter += metin.length;
      if (i % aralik === 0) {
        const z0 = Date.now();
        const akis = new Blob([metin]).stream().pipeThrough(new CompressionStream("gzip"));
        gzipBayt += (await new Response(akis).arrayBuffer()).byteLength;
        gzipMs += Date.now() - z0;
        gzipSatir++;
      }
    }
    const pm = Date.now() - p0;
    enBuyukPencereMs = Math.max(enBuyukPencereMs, pm);
    if (ilkPencereMs.length < 5) ilkPencereMs.push(pm);
  }
  return {
    tamam: true,
    satir,
    karakter,
    istek,
    indirilen_bayt: indirilen,
    sure_ms: Date.now() - t0,
    en_buyuk_pencere_ms: enBuyukPencereMs,
    ilk_pencereler_ms: ilkPencereMs,
    pencere,
    gzip: { ornek_satir: gzipSatir, ms: gzipMs, ms_satir_basina: gzipSatir ? gzipMs / gzipSatir : null, sikisma_orani: karakter && gzipSatir ? gzipBayt / karakter : null },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Bağlantı yoklaması (Bedesten, AYM Karar Bilgi Bankası). Cumhurbaşkanlığı siteleri (mevzuat.gov.tr, resmigazete.gov.tr) YOKTUR.
// ---------------------------------------------------------------------------------------------------------------------

const IZINLI_HOST = new Set(["bedesten.adalet.gov.tr", "kararlarbilgibankasi.anayasa.gov.tr"]);
let sonLinkIstegi = 0;
const LINK_ARALIGI_MS = 3500;
const SURUM = "0.1.0";

async function link(env: Env, g: { hedef: "bedesten_ara" | "bedesten_getir" | "aym_getir"; govde: Any }): Promise<unknown> {
  const iletisim = env.OLCUM_UA_ILETISIM ?? "";
  if (env.OLCUM_LINK_ACIK !== "1" || iletisim === "" || /[()\r\n]/.test(iletisim)) return { atilmadi: true, neden: "iletisim_adresi_yok_ya_da_kapali" };
  const bekle = sonLinkIstegi + LINK_ARALIGI_MS - Date.now();
  if (bekle > 0) return { atilmadi: true, neden: "hiz_siniri", bekle_ms: bekle };
  let url: string;
  let govde: unknown;
  if (g.hedef === "bedesten_ara") {
    url = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments";
    govde = { data: { ...g.govde, pageSize: 5, pageNumber: 1 }, applicationName: "UyapMevzuat", paging: true };
  } else if (g.hedef === "bedesten_getir") {
    url = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent";
    govde = { data: { documentId: String(g.govde.documentId) }, applicationName: "UyapMevzuat" };
  } else {
    url = "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search";
    govde = { kararTipi: g.govde.kararTipi, id: String(g.govde.id), page: g.govde.page ?? 1, size: 1 };
  }
  if (!IZINLI_HOST.has(new URL(url).hostname)) return { atilmadi: true, neden: "izinli_degil" };
  sonLinkIstegi = Date.now();
  const t0 = Date.now();
  let y: Response;
  try {
    y = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json; charset=utf-8", "user-agent": `loop-hukuk-altyapi/${SURUM} (+${iletisim})`, accept: "application/json" },
      body: JSON.stringify(govde),
    });
  } catch (e) {
    return { atilmadi: false, hata: String((e as Error).message).slice(0, 120), sure_ms: Date.now() - t0 };
  }
  const metin = await y.text();
  let j: Any = null;
  try {
    j = JSON.parse(metin);
  } catch {
    /* json değil */
  }
  const ozet: Record<string, unknown> = { http_kodu: y.status, sure_ms: Date.now() - t0, icerik_turu: y.headers.get("content-type"), uzunluk: metin.length };
  if (g.hedef === "bedesten_ara") {
    const liste: Any[] = j?.data?.emsalKararList ?? j?.data?.content ?? [];
    ozet.sonuc_sayisi = liste.length;
    ozet.belge_kimlikleri = liste.map((x) => String(x.documentId ?? "")).slice(0, 5);
    ozet.fmty = j?.metadata?.FMTY ?? null;
  } else if (g.hedef === "bedesten_getir") {
    ozet.icerik_var = typeof j?.data?.content === "string" && j.data.content.length > 0;
    ozet.mime = j?.data?.mimeType ?? null;
    ozet.fmty = j?.metadata?.FMTY ?? null;
    ozet.fmte = typeof j?.metadata?.FMTE === "string" ? j.metadata.FMTE.slice(0, 80) : null;
  } else {
    const liste: Any[] = Array.isArray(j?.data) ? j.data : [];
    ozet.sonuc_sayisi = liste.length;
    ozet.kimlik_eslesti = liste.length === 1 && String(liste[0]?.id) === String(g.govde.id);
    ozet.icerik_var = liste.length === 1 && typeof liste[0]?.icerik === "string" && liste[0].icerik.length > 0;
  }
  return ozet;
}

// ---------------------------------------------------------------------------------------------------------------------

export default {
  async fetch(istek: Request, env: Env): Promise<Response> {
    const url = new URL(istek.url);
    if (istek.method !== "POST" || !(await yetkili(istek, env))) return new Response("Not Found", { status: 404 });
    let govde: Any = {};
    try {
      govde = await istek.json();
    } catch {
      govde = {};
    }
    try {
      switch (url.pathname) {
        case "/hazirla":
          return json(await hazirla(env));
        case "/ice-al":
          return json(await iceAl(env, govde));
        case "/vektor-ekle":
          return json(await vektorEkle(env, govde));
        case "/vektor-durum":
          return json(await vektorDurum(env));
        case "/gomme-dogrula":
          return json(await gommeDogrula(env, govde));
        case "/ara":
          return json(await ara(env, govde));
        case "/rerank":
          return json(await rerank(env, govde));
        case "/yazma/hazirla":
          return json(await yazmaHazirla(env));
        case "/yazma/parca":
          return json(await yazmaParca(env, govde));
        case "/yazma/kunye":
          return json(await yazmaKunye(env, govde));
        case "/yazma/sayim":
          return json(await yazmaSayim(env));
        case "/bellek":
          return json(await bellek(env, govde));
        case "/link":
          return json(await link(env, govde));
        case "/gomme-kalibre": {
          // Yalnız token sayımı: D1'deki parçaları gemma ile gömer, yazmaz.
          const r = await env.DB.prepare(`SELECT rowid, ham FROM parca WHERE rowid IN (${(govde.rowidler as number[]).map(() => "?").join(",")})`).bind(...govde.rowidler).all<{ rowid: number; ham: string }>();
          const g = await gemma(env, r.results.map((x) => gemmaBelge(x.ham)));
          return json({ token: g.token, n: r.results.length });
        }
        case "/ai-deneme": {
          const g = await gemma(env, ["deneme"]);
          const b = await bge(env, ["deneme"]);
          return json({ gemma: { boyut: g.vek[0]!.length, token: g.token }, bge: { boyut: b.vek[0]!.length, token: b.token } });
        }
        default:
          return new Response("Not Found", { status: 404 });
      }
    } catch (e) {
      // Hata iletisi sorgu/belge metni taşımaz (yalnız tür ve kısa ileti).
      return json({ hata: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
    }
  },
};
