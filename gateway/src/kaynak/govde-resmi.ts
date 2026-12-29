// Gövdesi resim olan PDF sayfalarının resimleri (`mevzuat_getir`, yalnız Resmî Gazete): yazıyı model resimden okur, OCR yapılmaz ve metin uydurulmaz. Pakette betikten ayrı modüldür (`resim-yukle.ts`).
//
// `pdf.ts`in «resim çözülmez» kararı metin okuma yolunda sürer. Burada belge AYRICA açılır, yalnız az metinli sayfaların büyük resimleri alınır (ölçüt `pdf-resim.ts`inki) ve sayfa sayfa gidilir: yanıta yetecek resim
// bulununca durulur. Çizim listesi biriktirilmez (`parcalariDinle`), yalnız resim çizen işlemler tutulur.
//
// Çözücü: CCITT ve JBIG2 için PDF.js'in JavaScript yedeği (Workers bayttan wasm derleyemez). JPEG 2000 çözücüsü pakette yoktur: öyle bir resim eklenemez ve bu söylenir.
// Ham bayt Worker'da zaten eldedir (`ham_b64`, ≤ 2 MiB): çözme bekçide değil kapıda yapılır; bekçinin belleği ve kuyruk yuvası bütün kaynaklarla ortaktır.

// @ts-expect-error: unpdf bu dosya için tür bildirmez
import jbig2 from "../../node_modules/unpdf/dist/pdfjs-jbig2_nowasm_fallback.mjs";
import { inflateSync } from "node:zlib";

import { atlananResimler, AZ_METIN_HARF, carp, kareninKutusu, parcalariDinle, resimPayi, type IsciKapisi, type IslemKodlari, type IslemParcasi, type Matris } from "./pdf-resim";

export type ResimParcasi = { type: "image"; data: string; mimeType: "image/png" | "image/jpeg" };

export type ResimSonucu = {
  resimler: ResimParcasi[];
  /** `resimler`in sayfaları, sırayla. */
  sayfalar: number[];
  /** Yanıta sığmayan ilk gövde resminin sırası (1'den). */
  sonraki: number | null;
  /** Bir resmi çözülemeyen, PDF.js'in sessizce düşürdüğü ya da tek başına sınıra sığmayan sayfalar. */
  atlanan: number[];
  /** Gövde parçası olabilecek bir resmi alınmayan sayfalar. */
  belirsiz: number[];
  /** Resmi yan ya da ters yerleştirilmiş sayfalar. */
  yan: number[];
  /** İncelenemeyen ilk sayfa (süre ya da işlem sınırı). */
  kesildi: number | null;
  /** Resimleri çözülünce bütçeyi aşan ya da boyu okunamayan belge: hiç açılmadı. */
  bellek: boolean;
  /** Resimlerin çözülmüş toplam boyu; okunamadıysa sonsuz. */
  bayt: number;
  /** Piksel sınırını aştığı için açılmayan resim sayısı. */
  buyuk: number;
  /** Belgedeki gövde resmi sayısı; yarıda durulduysa `null`. */
  toplam: number | null;
};

/** `pdf.ts` `pdfBelgesiAc`: PDF.js kapının betiğindeki `unpdf` ile açılır, bu modüle ikinci kez girmesin diye dışarıdan verilir. */
export type BelgeAcici = typeof import("./pdf").pdfBelgesiAc;

export const RESIM_AZAMI = 3;
export const RESIM_AZAMI_PIKSEL = 8_000_000;
export const RESIM_AZAMI_B64 = 1_500_000;
export const RESIM_SURE_MS = 15_000;
/**
 * Belgenin bütün resimlerinin PDF.js'te çözülmüş boyu en çok bu kadar olabilir. Ölçü, açmadan önce dosyadan hesaplanır: tek bitlik maske ve gri resim tek bit kalır (en/8 × boy), öbür her resim en kötü hâlde RGBA'ya
 * açılır (en × boy × 4). PDF.js sayfanın resimlerini birlikte çözer ve işçi ile ana taraf arasında kopyalar; tepe bellek bu boyun birkaç katıdır, isolate'ın sınırı 128 MB'tır.
 */
export const RESIM_BELLEK_AZAMI = 32 * 1024 * 1024;
/** Küçültülen sekiz bitlik taramanın en dar hâli: daha darı okunmaz. */
const EN_DAR_EN = 800;
const ISLEM_AZAMI = 100_000;
/** `pdf-resim.ts`in sayfa kaplama payı. */
const KAPLAMA_PAYI = 0.25;
const EN_AZ_PIKSEL = 64 * 64;

// PDF.js'in çözücü yükleyicisi (`unpdf` `registerImageDecoders`ın yeri): yalnız JBIG2/CCITT verilir, JPEG 2000 çözücüsü pakete girmez.
(globalThis as Record<symbol, unknown>)[Symbol.for("unpdf.loadImageDecoder")] ??= async (ad: string) => {
  if (ad.startsWith("jbig2")) return jbig2;
  throw new Error("cozucu_yok");
};

/** `useWasm: false`: doğrudan JavaScript çözücüsü. `OffscreenCanvas`/`ImageDecoder` varsa resim piksel yerine `ImageBitmap` olarak gelirdi. */
const PDFJS_SECENEKLERI = { maxImageSize: RESIM_AZAMI_PIKSEL, useWasm: false, isOffscreenCanvasSupported: false, isImageDecoderSupported: false };

type Cizim = { arg: unknown; yer: Matris };
type Gorsel = { data?: Uint8Array | Uint8ClampedArray | string; width: number; height: number; kind?: number } | null;
/** Çözülmüş resim: tek bitte satırlar bayta hizalı ve 1 beyazdır. */
type Pikseller = { en: number; boy: number; veri: Uint8Array; bit: 1 | 8; kanal: 1 | 3 };

// --- PNG -------------------------------------------------------------------------------------------------------------------------

const CRC = Array.from({ length: 256 }, (_, n) => {
  let x = n;
  for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1;
  return x >>> 0;
});

function parca(ad: string, veri: Uint8Array): Buffer {
  const b = Buffer.alloc(12 + veri.length);
  b.writeUInt32BE(veri.length, 0);
  b.write(ad, 4, "latin1");
  b.set(veri, 8);
  let x = 0xffffffff;
  for (let i = 4; i < 8 + veri.length; i++) x = CRC[(x ^ b[i]!) & 255]! ^ (x >>> 8);
  b.writeUInt32BE((x ^ 0xffffffff) >>> 0, 8 + veri.length);
  return b;
}

async function png({ en, boy, veri, bit, kanal }: Pikseller): Promise<string> {
  const sat = Math.ceil((en * bit * kanal) / 8);
  const ham = new Uint8Array((sat + 1) * boy); // her satırın başında süzgeç baytı (0)
  for (let y = 0; y < boy; y++) ham.set(veri.subarray(y * sat, (y + 1) * sat), y * (sat + 1) + 1);
  const idat = new Uint8Array(await new Response(new Blob([ham]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); // zlib biçimi
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(en, 0);
  ihdr.writeUInt32BE(boy, 4);
  ihdr[8] = bit;
  ihdr[9] = kanal === 3 ? 2 : 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parca("IHDR", ihdr), parca("IDAT", idat), parca("IEND", new Uint8Array(0))]).toString("base64");
}

/** İki kat küçültme (dörtlü ortalama). */
function yarim({ en, boy, veri, kanal }: Pikseller): Pikseller {
  const [w, h] = [en >> 1, boy >> 1];
  const cikti = new Uint8Array(w * h * kanal);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let k = 0; k < kanal; k++) {
        const i = (2 * y * en + 2 * x) * kanal + k;
        cikti[(y * w + x) * kanal + k] = (veri[i]! + veri[i + kanal]! + veri[i + en * kanal]! + veri[i + (en + 1) * kanal]!) >> 2;
      }
  return { en: w, boy: h, veri: cikti, bit: 8, kanal };
}

/** PDF.js'in resim nesnesinden pikseller: maske ve 1 bit gri (`kind` 1) olduğu gibi, RGB(A) üç kanal ya da (renksizse) gri. Tanınmayan `null`. */
function pikseller(g: Gorsel): Pikseller | null {
  if (g === null || !(g.data instanceof Uint8Array || g.data instanceof Uint8ClampedArray)) return null;
  const { width: en, height: boy, kind } = g;
  const veri = g.data as Uint8Array; // kırpılmış dizi de aynı okunur
  if (kind === undefined || kind === 1) return veri.length >= Math.ceil(en / 8) * boy ? { en, boy, veri, bit: 1, kanal: 1 } : null;
  if (kind !== 2 && kind !== 3) return null;
  const adim = kind === 2 ? 3 : 4;
  if (veri.length < en * boy * adim) return null;
  let gri = true;
  for (let i = 0; gri && i < en * boy * adim; i += adim) gri = veri[i] === veri[i + 1] && veri[i] === veri[i + 2];
  const kanal = gri ? 1 : 3;
  const cikti = new Uint8Array(en * boy * kanal);
  for (let i = 0; i < en * boy; i++) for (let k = 0; k < kanal; k++) cikti[i * kanal + k] = veri[i * adim + k]!;
  return { en, boy, veri: cikti, bit: 8, kanal };
}

/** Hiç yazı taşımayan resim: PDF.js'in çözücüsü bozuk akışta hata vermeden bembeyaz sayfa döndürebilir. */
function bembeyazMi({ en, boy, veri, bit, kanal }: Pikseller): boolean {
  const sat = Math.ceil((en * bit * kanal) / 8);
  const tam = bit === 1 ? en >> 3 : sat;
  const artik = bit === 1 ? (0xff00 >> (en & 7)) & 0xff : 0;
  for (let y = 0; y < boy; y++) {
    for (let x = 0; x < tam; x++) if (veri[y * sat + x] !== 0xff) return false;
    if (artik !== 0 && (veri[y * sat + tam]! & artik) !== artik) return false;
  }
  return true;
}

// --- açmadan önce ölçüm -------------------------------------------------------------------------------------------------------------

/** pdf.ts `PDF_ACILAN_AZAMI_BAYT` değeri (açılan akışların toplamı): o modülü içe aktarmak `unpdf` paketini buraya ikinci kez sokardı. */
const ACILAN_AZAMI_BAYT = 32 * 1024 * 1024;

/** Resmin PDF.js'te çözülmüş boyu; piksel sınırını aşanı açılmaz. */
const cozulenBoy = (en: number, boy: number, tekBit: boolean): number => (tekBit ? Math.ceil(en / 8) * boy : en * boy * 4);

/** Çıktı baştan ayrılan tampona yazılır; `azami`yi aşacaksa durur (`null`). */
function ascii85Coz(b: Buffer, azami: number): Buffer | null {
  const cikti = Buffer.allocUnsafe(Math.min(b.length * 4, azami) + 4);
  let [x, k, n] = [0, 0, 0];
  for (const c of b) {
    if (c === 0x7e) break; // `~>`
    if (c === 0x7a && k === 0) x = 0;
    else if (c >= 0x21 && c <= 0x75) {
      x = x * 85 + (c - 33);
      if (++k < 5) continue;
    } else continue;
    if (n + 4 > azami) return null;
    n = cikti.writeUInt32BE(x >>> 0, n);
    [x, k] = [0, 0];
  }
  if (k > 1) {
    for (let i = k; i < 5; i++) x = x * 85 + 84;
    if (n + k - 1 > azami) return null;
    for (let i = 0; i < k - 1; i++) cikti[n++] = (x >>> (24 - 8 * i)) & 255;
  }
  return cikti.subarray(0, n);
}

/**
 * Akışın süzgeçleri sırayla açılır (`Flate`, `ASCII85`, `ASCIIHex`). Çıktısı `azami`yi aşan akış `"tasti"`: belge ölçülemez. Tanınmayan süzgeç ya da bozuk akış `null`: yalnız içinde gömülü resim aranamaz.
 */
function akisiAc(veri: Buffer, suzgecler: readonly string[], azami: number): Buffer | "tasti" | null {
  try {
    for (const s of suzgecler) {
      if (s === "/FlateDecode") veri = inflateSync(veri, { finishFlush: 2 /* Z_SYNC_FLUSH */, maxOutputLength: azami || 1 });
      else if (s === "/ASCII85Decode") {
        const acik = ascii85Coz(veri, azami);
        if (acik === null) return "tasti";
        veri = acik;
      } else if (s === "/ASCIIHexDecode") veri = Buffer.from(veri.toString("latin1").split(">", 1)[0]!.replace(/\s+/g, ""), "hex");
      else return null;
      if (veri.length > azami) return "tasti";
    }
    return veri;
  } catch (hata) {
    return (hata as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "tasti" : null;
  }
}

/**
 * Dosyayı açmadan resimlerin çözülmüş toplam boyunu (`bayt`) ve piksel sınırını aşan resim sayısını (`buyuk`, PDF.js onları sessizce atlar) sayar. Akış sözlükleri hep açık yazılır (sıkıştırılmış nesne akışına giremez).
 * İçerik akışına gömülü resimler (`BI … ID`) için öbür akışlar açılıp taranır. Boyu okunamayan resim nesnesi (dolaylı `Width`/`Height`) toplamı sonsuz yapar: resim verilmez. Açılamayan öbür akışta yalnız gömülü
 * resim aranamaz; o riski `maxImageSize` ve işlem sınırı tutar. Süre (`bitis`) dolunca tarama bırakılır: sayfalar da o anda kesilir.
 */
function olc(b: Uint8Array, bitis: number): { bayt: number; buyuk: number } {
  const t = Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  let bayt = 0;
  let buyuk = 0;
  let acilan = 0;
  const ekle = (en: number, boy: number, tekBit: boolean): void => {
    if (en * boy > RESIM_AZAMI_PIKSEL) buyuk++;
    else bayt += cozulenBoy(en, boy, tekBit);
  };
  let son = 0;
  for (let yer; (yer = t.indexOf("stream", son)) !== -1 && Date.now() <= bitis; ) {
    const onceki = t.toString("latin1", son, yer);
    // Sözlük nesnenin başından (`12 0 obj`) okunur: içindeki `/Xobj1` gibi adlar onu kesmez.
    let nesne = 0;
    for (const m of onceki.matchAll(/(?<!\d)\d+\s+\d+\s+obj(?![A-Za-z])/g)) nesne = m.index;
    const sozluk = onceki.slice(nesne);
    const bas = yer + (t[yer + 6] === 0x0d ? 8 : 7);
    son = t.indexOf("endstream", bas);
    if (son === -1) son = t.length;
    const veri = t.subarray(bas, son);
    son += 9;
    if (/\/Subtype\s*\/Image(?![A-Za-z])/.test(sozluk)) {
      const en = /\/Width\s+(\d+)(\s+\d+\s+R)?/.exec(sozluk);
      const boy = /\/Height\s+(\d+)(\s+\d+\s+R)?/.exec(sozluk);
      if (en === null || boy === null || en[2] !== undefined || boy[2] !== undefined) return { bayt: Infinity, buyuk };
      // Değiştirmeyen `Decode [0 1]` (Resmî Gazete yazar) resmi tek bit bırakır.
      const gri = sozluk.replace(/\/Decode\s*\[\s*0(?:\.0)?\s+1(?:\.0)?\s*\]/, "");
      const tekBit = /\/ImageMask\s+true/.test(sozluk) || (/\/BitsPerComponent\s+1(?!\d)/.test(gri) && /\/ColorSpace\s*\/DeviceGray/.test(gri) && !/\/(?:SMask|Mask|Decode)(?![A-Za-z])/.test(gri));
      ekle(Number(en[1]), Number(boy[1]), tekBit);
      continue;
    }
    const suzgec = /\/Filter\s*(\[[^\]]*\]|\/\w+|\d+\s+\d+\s+R)/.exec(sozluk)?.[1];
    const acik = suzgec === undefined ? veri : akisiAc(veri, suzgec.match(/\/\w+/g) ?? [""], ACILAN_AZAMI_BAYT - acilan);
    if (acik === "tasti") return { bayt: Infinity, buyuk };
    if (acik === null) continue;
    if (suzgec !== undefined) acilan += acik.length;
    gomuluResimler(acik.toString("latin1"), bitis, ekle);
  }
  return { bayt, buyuk };
}

/** `BI <sözlük> ID`: tek geçiş; her `ID` en yakın `BI` ile eşlenir (400 karakter içinde). */
function gomuluResimler(metin: string, bitis: number, ekle: (en: number, boy: number, tekBit: boolean) => void): void {
  let basi = -1;
  let adet = 0;
  for (const m of metin.matchAll(/(?<![A-Za-z])BI(?=[\s/])|\sID(?=\s)/g)) {
    if (++adet % 4096 === 0 && Date.now() > bitis) return;
    if (m[0] === "BI") basi = m.index + 2;
    else if (basi >= 0 && m.index - basi <= 400) {
      const d = metin.slice(basi, m.index);
      basi = -1;
      const en = Number(/\/W(?:idth)?\s+(\d+)/.exec(d)?.[1]);
      const boy = Number(/\/H(?:eight)?\s+(\d+)/.exec(d)?.[1]);
      if (en > 0 && boy > 0) ekle(en, boy, /\/(?:IM|ImageMask)\s+true/.test(d) || (/\/(?:BPC|BitsPerComponent)\s+1(?!\d)/.test(d) && /\/(?:CS|ColorSpace)\s*\/(?:G|DeviceGray)(?![A-Za-z])/.test(d)));
    }
  }
}

/** Çözülmüş resim yanıta sığacak biçimde PNG olur. Dosyadaki JPEG'ler olduğu gibi gönderilmez: hangisinin bu sayfanın resmi olduğu kesin bilinemez, yanlış sayfanın resmi hiç gitmemeli. */
async function kodla(p: Pikseller, azami: number): Promise<ResimParcasi | null> {
  for (let r = p; ; r = yarim(r)) {
    const data = await png(r);
    if (data.length <= azami) return { type: "image", data, mimeType: "image/png" };
    if (r.bit === 1 || r.en >> 1 < EN_DAR_EN) return null;
  }
}

// --- sayfalar -------------------------------------------------------------------------------------------------------------------------

/** Sayfanın resim çizen işlemlerini yerleriyle toplar; liste parça parça verilir. */
function resimToplayici(ops: IslemKodlari, ilk: Matris): { cizimler: Cizim[]; isle: (p: IslemParcasi) => void } {
  const cizimler: Cizim[] = [];
  const yigin: Matris[] = [];
  let yer = ilk;
  const resimIslemleri = new Set([ops["paintImageXObject"], ops["paintImageMaskXObject"], ops["paintInlineImageXObject"]]);
  const isle = ({ fnArray, argsArray }: IslemParcasi): void => {
    for (let i = 0; i < fnArray.length; i += 1) {
      const islem = fnArray[i]!;
      const girdi = argsArray[i] as readonly unknown[] | null;
      if (islem === ops["save"]) yigin.push(yer);
      else if (islem === ops["restore"] || islem === ops["paintFormXObjectEnd"]) yer = yigin.pop() ?? yer;
      else if (islem === ops["transform"]) yer = carp(yer, girdi as readonly number[]);
      else if (islem === ops["paintFormXObjectBegin"]) {
        yigin.push(yer);
        const matris = girdi?.[0] as ArrayLike<number> | null | undefined;
        if (matris) yer = carp(yer, matris);
      } else if (resimIslemleri.has(islem)) cizimler.push({ arg: girdi?.[0], yer });
    }
  };
  return { cizimler, isle };
}

/** Resmin sayfadaki payı: `parca`, gövdenin kendisi ya da parçası (büyük resim, tam ene yakın şerit, yarım sütun); `belirsiz`, alınmazsa eksik bırakabilecek kadar geniş ya da uzun. Logo, mühür, imza, karekod ikisi de değildir. */
function pay(yer: Matris, en: number, boy: number): { parca: boolean; belirsiz: boolean; pay: number } {
  const k = kareninKutusu(yer, en, boy);
  if (!(k.sag > k.sol && k.alt > k.ust)) return { parca: false, belirsiz: false, pay: 0 };
  const [w, h] = [(k.sag - k.sol) / en, (k.alt - k.ust) / boy];
  return { parca: resimPayi(w, h, 1, 1).buyuk || w >= 0.5 || (w >= 0.3 && h >= 0.05), belirsiz: h >= 0.15 || w * h >= 0.03, pay: w * h };
}

/** Sayfanın gövde resimleri, çizildikleri sırayla: parçalar; hiç parça yoksa ve toplamları sayfanın dörtte birini buluyorsa (parça parça tarama) hepsi. `eksik`: parça olabilecek biri alınmadı. */
function govdeResimlerininki(cizimler: readonly Cizim[], en: number, boy: number): { secilen: Cizim[]; eksik: boolean } {
  const paylar = cizimler.map(({ yer }) => pay(yer, en, boy));
  let secilen = cizimler.filter((_, i) => paylar[i]!.parca);
  if (secilen.length === 0 && paylar.reduce((t, p) => t + p.pay, 0) >= KAPLAMA_PAYI) secilen = [...cizimler];
  return { secilen, eksik: cizimler.some((c, i) => paylar[i]!.belirsiz && !secilen.includes(c)) };
}

/** Birim kare sayfaya dik ve düz mü oturuyor (görünen koordinatta y aşağı büyür: `d` eksidir). */
const duzMu = ([a, b, c, d]: Matris): boolean => a! > 0 && d! < 0 && Math.abs(b!) < a! / 100 && Math.abs(c!) < -d! / 100;

type Havuz = { get(id: string, coz: (v: unknown) => void): unknown };

/** PDF.js nesneyi işlem listesinden sonra gönderebilir; gelmeyen nesne beklenmez. */
async function nesne(sayfa: { objs: Havuz; commonObjs: Havuz }, id: string): Promise<Gorsel> {
  let sayac: ReturnType<typeof setTimeout>;
  const bekle = new Promise<null>((coz) => (sayac = setTimeout(coz, 3_000, null)));
  try {
    return (await Promise.race([new Promise((coz) => void (id.startsWith("g_") ? sayfa.commonObjs : sayfa.objs).get(id, coz)), bekle])) as Gorsel;
  } finally {
    clearTimeout(sayac!);
  }
}

/** Çizim işleminin girdisinden resim nesnesi: ad (`paintImageXObject`), `{data: ad | baytlar}` (maske) ya da satır içi resim. */
async function gorsel(sayfa: { objs: Havuz; commonObjs: Havuz }, arg: unknown): Promise<Gorsel> {
  if (typeof arg === "string") return nesne(sayfa, arg);
  const g = arg as Gorsel;
  if (g === null || typeof g.data !== "string") return g;
  const asil = await nesne(sayfa, g.data);
  return asil === null ? null : { ...asil, width: g.width, height: g.height, kind: asil.kind };
}

/** Düşen resim denetimi en çok bu kadar sayfada yapılır: her biri sayfayı yeniden çözer. */
const DUSME_DENETIMI_AZAMI = 3;

/**
 * Boş bir `cm` de açılmayan (sınırı aşan, bozuk) resim de listede aynı görünür. Ayrımı `stopAtErrors` yapar: onunla liste hata yerinde kesilir, hatasız sayfanınkiyle aynı uzunluğa (`islem`) varmaz.
 * «Boş mu» diye bakmak yetmez: uzun sayfada hatadan önceki parçalar gönderilmiş olur. Belge ilk kuşkulu sayfada bir kez açılır. `dustuMu` reddetmez; süresini çağıran sınırlar.
 */
function dusmeDenetcisi(b: Uint8Array, ac: BelgeAcici) {
  let belge: ReturnType<BelgeAcici> | undefined;
  let [sayi, azami] = [0, 0];
  const hazirla = async (): ReturnType<BelgeAcici> => {
    const acik = await ac(b, { ...PDFJS_SECENEKLERI, stopAtErrors: true });
    parcalariDinle(acik.kapi as IsciKapisi, (p) => {
      sayi += p.fnArray.length;
      if (sayi > azami) throw new Error("islem_siniri");
    });
    return acik;
  };
  return {
    async dustuMu(no: number, islem: number): Promise<boolean> {
      [sayi, azami] = [0, islem];
      try {
        const sayfa = await (await (belge ??= hazirla())).belge.getPage(no);
        await sayfa.getOperatorList({ annotationMode: 0 });
        sayfa.cleanup();
        return sayi < islem;
      } catch {
        return true;
      }
    },
    /** Beklemez: süresi dolan açılış hiç sonuçlanmayabilir. */
    kapat(): void {
      void belge?.then((acik) => acik.kapat()).catch(() => {});
    },
  };
}

export async function govdeResimleri(b: Uint8Array, ac: BelgeAcici, secenek: { ilk?: number; azamiB64?: number; sureMs?: number; islemAzami?: number } = {}): Promise<ResimSonucu> {
  const { ilk = 1, azamiB64 = RESIM_AZAMI_B64, sureMs = RESIM_SURE_MS, islemAzami = ISLEM_AZAMI } = secenek;
  const bitis = Date.now() + sureMs;
  const { bayt, buyuk } = olc(b, bitis);
  const sonuc: ResimSonucu = { resimler: [], sayfalar: [], sonraki: null, atlanan: [], belirsiz: [], yan: [], kesildi: null, bellek: bayt > RESIM_BELLEK_AZAMI, bayt, buyuk, toplam: null };
  if (sonuc.bellek) return sonuc;
  const acik = await ac(b, PDFJS_SECENEKLERI);
  let sayac: ReturnType<typeof setTimeout> | undefined;
  const denetci = dusmeDenetcisi(b, ac);
  let denetlenen = 0;
  try {
    const ops = acik.ops;
    let toplayici = resimToplayici(ops, []);
    let dusen = atlananResimler(ops, []);
    let kalanIslem = islemAzami;
    let sinirda!: (bos: null) => void;
    const sinir = new Promise<null>((coz) => (sinirda = coz)); // kesilen listenin sözü sonuçlanmayabilir
    sayac = setTimeout(() => sinirda(null), Math.max(0, sureMs));
    parcalariDinle(acik.kapi as IsciKapisi, (p) => {
      kalanIslem -= p.fnArray.length;
      if (kalanIslem < 0) {
        sinirda(null);
        throw new Error("islem_siniri");
      }
      toplayici.isle(p);
      dusen.isle(p);
    });
    let sira = 0;
    let boyToplami = 0;
    /** Süre ya da işlem sınırı. Süre dolduysa sonraki çağrı kaldığı resimden sürer; hiçbir zaman istenenden öncesinden değil. */
    const kes = (no: number): ResimSonucu => ({ ...sonuc, kesildi: no, sonraki: kalanIslem < 0 ? null : Math.max(sira + 1, ilk) });
    for (let no = 1; no <= acik.belge.numPages; no++) {
      if (Date.now() > bitis) return kes(no);
      try {
        const sayfa = await acik.belge.getPage(no);
        const yazi = (await sayfa.getTextContent()).items.map((o) => ("str" in o ? o.str : "")).join("");
        if (yazi.replace(/\s+/g, "").length >= AZ_METIN_HARF) continue;
        const { width, height, transform } = sayfa.getViewport({ scale: 1, rotation: 0 }); // ölçüler döndürülmemiş sayfada
        toplayici = resimToplayici(ops, transform as Matris);
        dusen = atlananResimler(ops, transform as Matris);
        const onceki = kalanIslem;
        if ((await Promise.race([sinir, sayfa.getOperatorList({ annotationMode: 0 })])) === null) return kes(no);
        const islem = onceki - kalanIslem;
        // PDF.js çözemediği resmi listeye hiç koymaz: yeri, ardından bir şey çizilmemiş `cm`den bellidir.
        // Denetlenemeyen (sayfa sınırını aşan ya da süreye yetişmeyen) sayfa «eksik olabilir» sayılır.
        let denetlenemedi = false;
        if (dusen.yerler().some((yer) => pay(yer, width, height).parca)) {
          const dustu = ++denetlenen > DUSME_DENETIMI_AZAMI ? null : await Promise.race([sinir, denetci.dustuMu(no, islem)]);
          if (dustu === null) denetlenemedi = true;
          else if (dustu) sonuc.atlanan.push(no);
        }
        const { secilen, eksik } = govdeResimlerininki(toplayici.cizimler, width, height);
        if (eksik || denetlenemedi) sonuc.belirsiz.push(no);
        for (const { arg, yer } of secilen) {
          sira++;
          if (sira < ilk) continue;
          if (sonuc.resimler.length >= RESIM_AZAMI) return { ...sonuc, sonraki: sira };
          const p = pikseller(await gorsel(sayfa as unknown as { objs: Havuz; commonObjs: Havuz }, arg));
          if (p !== null && p.en * p.boy < EN_AZ_PIKSEL) continue;
          const r = p === null || bembeyazMi(p) ? null : await kodla(p, azamiB64);
          if (r === null) sonuc.atlanan.push(no);
          else if (boyToplami + r.data.length > azamiB64) return { ...sonuc, sonraki: sira };
          else {
            boyToplami += r.data.length;
            sonuc.resimler.push(r);
            sonuc.sayfalar.push(no);
            if (sayfa.rotate % 360 !== 0 || !duzMu(yer)) sonuc.yan.push(no);
          }
        }
        sayfa.cleanup();
      } catch {
        sonuc.atlanan.push(no);
      }
    }
    return { ...sonuc, toplam: sira };
  } finally {
    clearTimeout(sayac);
    denetci.kapat();
    await acik.kapat();
  }
}

/** Yanıtın notu; söylenecek bir şey yoksa `null` (bugünkü gövde-resim notu kalır). Eksik olmadığı bilinmeyen her durumda bunu söyler. */
export function resimNotu(s: ResimSonucu, ilk: number): string | null {
  const parcalar: string[] = [];
  const sayfalar = (n: readonly number[]): string => [...new Set(n)].join(", ");
  if (s.resimler.length > 0) {
    parcalar.push(
      `gövde resimdir: ${s.resimler.length} resim (sayfa ${sayfalar(s.sayfalar)}) bu yanıta eklendi; yazıyı ve sayıları oradan okuyun, resimden okuduğunuzu söyleyin. Resmi görmüyorsanız resmi_link'i açın`,
    );
    if (s.sonraki !== null) parcalar.push(`kalan resimler için aynı çağrıya resim=${s.sonraki} ekleyin`);
  } else if (s.bellek) {
    const neden = Number.isFinite(s.bayt)
      ? `sayfa resimleri açılınca ${Math.ceil(s.bayt / 1024 / 1024)} MB tutuyor, sınır ${RESIM_BELLEK_AZAMI / 1024 / 1024} MB`
      : "sayfa resimlerinin boyu okunamadı";
    parcalar.push(`${neden}: resim eklenmedi (resmi_link'ten bakın)`);
  }
  else if (s.kesildi !== null && s.sonraki !== null) parcalar.push(`süre yetmedi: resim eklenemedi; aynı çağrıyı resim=${s.sonraki} ile yineleyin`);
  else if (s.toplam !== null && s.toplam > 0 && ilk > s.toplam) parcalar.push(`resim=${ilk}: bu belgede ${s.toplam} gövde resmi var`);
  if (s.atlanan.length > 0) parcalar.push(`açılamayan ya da eklenemeyen sayfa: ${sayfalar(s.atlanan)}`);
  if (s.belirsiz.length > 0) parcalar.push(`eksik kalan olabilir (sayfa ${sayfalar(s.belirsiz)})`);
  if (s.buyuk > 0) parcalar.push(`${s.buyuk} resim çok büyük olduğu için eklenmedi`);
  if (s.kesildi !== null) parcalar.push(`${s.kesildi}. sayfa ve sonrası incelenemedi (süre ya da işlem sınırı)`);
  if (s.yan.length > 0) parcalar.push(`sayfa ${sayfalar(s.yan)} yan ya da ters olabilir`);
  if (s.atlanan.length > 0 || s.belirsiz.length > 0 || s.buyuk > 0 || s.kesildi !== null) parcalar.push("eksik kalan olabilir: resmi_link'teki belgeye bakın");
  return parcalar.length === 0 ? null : parcalar.join("; ");
}
