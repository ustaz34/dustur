// Sentetik DOCX (zip) üreteci: yalnız testler içindir, ağ ve dosya sistemi yoktur; Node'da da workerd'de de koşar.
//
// Olağan yol `docxYap(paragraflar)`. Bozuk ve yalan söyleyen arşivler için `zipYap` her başlık alanını ayrı ayrı ezdirebilir (`merkez`, `yerel`, `son`).
// CRC ve sıkıştırma `node:zlib`dendir: okuyucunun kendi CRC'si bağımsız bir gerçeklemeyle sınanmış olur.

import { crc32, deflateRawSync } from "node:zlib";

const kodla = (s: string): Uint8Array => new TextEncoder().encode(s);

export type ZipGirdisi = {
  ad: string;
  veri: string | Uint8Array;
  /** `true`: sıkıştırılmadan saklanır (yöntem 0). */
  sakla?: boolean;
  /** Hazır deflate baytları (şişirilmiş dosya testleri); `veri` yine boy ve CRC için kullanılır. */
  sikisik?: Uint8Array;
  /** `true`: yerel başlıkta boy ve CRC sıfırdır, gerçekleri verinin ardındaki tanımlayıcıdadır (bayrak bit 3). */
  tanimlayici?: boolean;
  /** `true`: merkezî dizinde boylar ve ofset 0xFFFFFFFF'tir, gerçekleri zip64 ek alanındadır. */
  zip64?: boolean;
  /** Merkezî dizin kaydında ezilecek alanlar. */
  merkez?: Partial<{ bayrak: number; yontem: number; crc: number; sikisikBoy: number; boy: number; disk: number; ofset: number }>;
  /** Yerel başlıkta ezilecek alanlar. */
  yerel?: Partial<{ ad: string; sikisikBoy: number; boy: number }>;
};

export type ZipSecenekleri = {
  /** Arşiv notu (dizin sonu kaydının ardındaki serbest baytlar). */
  not?: Uint8Array;
  /** `true`: dizin sonu kaydı 0xFFFF/0xFFFFFFFF taşır, gerçekleri zip64 dizin sonu kaydındadır. */
  zip64?: boolean;
  /** Dizin sonu kaydında ezilecek alanlar. */
  son?: Partial<{ disk: number; dizinDiski: number; buDisktekiAdet: number; adet: number; boy: number; ofset: number }>;
};

/** Küçük uçlu alanlar: `[bayt sayısı, değer]` (2, 4, 8). */
function alanlar(...liste: readonly (readonly [2 | 4 | 8, number])[]): Uint8Array {
  const cikti = new Uint8Array(liste.reduce((t, [n]) => t + n, 0));
  const v = new DataView(cikti.buffer);
  let o = 0;
  for (const [n, deger] of liste) {
    if (n === 2) v.setUint16(o, deger, true);
    else if (n === 4) v.setUint32(o, deger, true);
    else v.setBigUint64(o, BigInt(deger), true);
    o += n;
  }
  return cikti;
}

export function birlestir(...parcalar: readonly Uint8Array[]): Uint8Array {
  const cikti = new Uint8Array(parcalar.reduce((t, p) => t + p.length, 0));
  let o = 0;
  for (const p of parcalar) {
    cikti.set(p, o);
    o += p.length;
  }
  return cikti;
}

export function zipYap(girdiler: readonly ZipGirdisi[], secenek: ZipSecenekleri = {}): Uint8Array {
  const yereller: Uint8Array[] = [];
  const merkezler: Uint8Array[] = [];
  let yer = 0;
  for (const g of girdiler) {
    const veri = typeof g.veri === "string" ? kodla(g.veri) : g.veri;
    const govde = g.sikisik ?? (g.sakla ? veri : new Uint8Array(deflateRawSync(veri)));
    const ad = kodla(g.ad);
    const yontem = g.sakla ? 0 : 8;
    const bayrak = 0x0800 | (g.tanimlayici ? 8 : 0);
    const crc = crc32(veri);
    const yerelAd = g.yerel?.ad === undefined ? ad : kodla(g.yerel.ad);
    // Yerel başlığın ek alanı merkezdekinden BİLEREK farklı boydadır (gerçek yazıcılarda da öyledir): veri başı yerel başlıktan hesaplanmalıdır.
    const yerelEk = alanlar([2, 0x7777], [2, 3], [2, 0], [2, 0]).slice(0, 7);
    const yerel = birlestir(
      alanlar(
        [4, 0x04034b50],
        [2, 20],
        [2, bayrak],
        [2, yontem],
        [4, 0x21],
        [4, g.tanimlayici ? 0 : crc],
        [4, g.yerel?.sikisikBoy ?? (g.tanimlayici ? 0 : govde.length)],
        [4, g.yerel?.boy ?? (g.tanimlayici ? 0 : veri.length)],
        [2, yerelAd.length],
        [2, yerelEk.length],
      ),
      yerelAd,
      yerelEk,
      govde,
      g.tanimlayici ? alanlar([4, 0x08074b50], [4, crc], [4, govde.length], [4, veri.length]) : new Uint8Array(0),
    );
    const ek = g.zip64 ? alanlar([2, 0x7777], [2, 0], [2, 1], [2, 24], [8, veri.length], [8, govde.length], [8, yer]) : new Uint8Array(0);
    merkezler.push(
      alanlar(
        [4, 0x02014b50],
        [2, 45],
        [2, 20],
        [2, g.merkez?.bayrak ?? bayrak],
        [2, g.merkez?.yontem ?? yontem],
        [4, 0x21],
        [4, g.merkez?.crc ?? crc],
        [4, g.merkez?.sikisikBoy ?? (g.zip64 ? 0xffffffff : govde.length)],
        [4, g.merkez?.boy ?? (g.zip64 ? 0xffffffff : veri.length)],
        [2, ad.length],
        [2, ek.length],
        [2, 0],
        [2, g.merkez?.disk ?? 0],
        [2, 0],
        [4, 0],
        [4, g.merkez?.ofset ?? (g.zip64 ? 0xffffffff : yer)],
      ),
      ad,
      ek,
    );
    yereller.push(yerel);
    yer += yerel.length;
  }
  const dizin = birlestir(...merkezler);
  const adet = girdiler.length;
  const s = secenek.son ?? {};
  const z = secenek.zip64 === true;
  const not = secenek.not ?? new Uint8Array(0);
  return birlestir(
    ...yereller,
    dizin,
    z
      ? birlestir(
          alanlar([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, adet], [8, adet], [8, dizin.length], [8, yer]),
          alanlar([4, 0x07064b50], [4, 0], [8, yer + dizin.length], [4, 1]),
        )
      : new Uint8Array(0),
    alanlar(
      [4, 0x06054b50],
      [2, s.disk ?? 0],
      [2, s.dizinDiski ?? 0],
      [2, s.buDisktekiAdet ?? (z ? 0xffff : adet)],
      [2, s.adet ?? (z ? 0xffff : adet)],
      [4, s.boy ?? (z ? 0xffffffff : dizin.length)],
      [4, s.ofset ?? (z ? 0xffffffff : yer)],
      [2, not.length],
    ),
    not,
  );
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";

/** Gövde XML'ini `word/document.xml` belgesine sarar. */
export function belgeXml(govde: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="${W}" xmlns:mc="${MC}"><w:body>${govde}<w:sectPr/></w:body></w:document>`;
}

const kacir = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Tek parçalı bir paragraf. */
export const paragraf = (metin: string): string => `<w:p><w:r><w:t xml:space="preserve">${kacir(metin)}</w:t></w:r></w:p>`;

/** Verilen XML'i `word/document.xml` olarak taşıyan DOCX. `ayar` yalnız o girdiye, `secenek` arşive uygulanır. */
export function docxXml(xml: string | Uint8Array, ayar: Partial<ZipGirdisi> = {}, secenek: ZipSecenekleri = {}): Uint8Array {
  return zipYap(
    [
      { ad: "[Content_Types].xml", veri: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
      { ad: "_rels/.rels", veri: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>' },
      { ad: "word/document.xml", veri: xml, ...ayar },
      { ad: "word/styles.xml", veri: `<w:styles xmlns:w="${W}"/>` },
    ],
    secenek,
  );
}

/** Paragraflardan DOCX baytı. */
export function docxYap(paragraflar: readonly string[], ayar: Partial<ZipGirdisi> = {}, secenek: ZipSecenekleri = {}): Uint8Array {
  return docxXml(belgeXml(paragraflar.map(paragraf).join("")), ayar, secenek);
}

// --- resim ------------------------------------------------------------------------------------------------------------

const CM = 360_000; // EMU
const DRAWING_ADLARI =
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
  'xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const VML_ADLARI = 'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** `pic:pic`: resmin kendisi. */
export const RESIM = '<pic:pic><pic:blipFill><a:blip r:embed="rId9"/></pic:blipFill><pic:spPr/></pic:pic>';

/** Koşu içinde `w:drawing`, ölçüleri cm. `ic`: `a:graphicData`nın içi; `extent` verilirse `wp:extent` etiketi olduğu gibi o olur. */
export const cizim = (en: number, boy: number, ic: string = RESIM, extent = `<wp:extent cx="${Math.round(en * CM)}" cy="${Math.round(boy * CM)}"/>`): string =>
  `<w:r><w:drawing ${DRAWING_ADLARI}><wp:inline>${extent}<wp:docPr id="1" name="x"/><a:graphic><a:graphicData uri="x">${ic}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

/** Koşu içinde eski (VML) resim. `oznitelik`: `v:shape`in öznitelikleri. */
export const eskiResim = (oznitelik: string, ic = '<v:imagedata r:id="rId9" o:title=""/>'): string => `<w:r><w:pict ${VML_ADLARI}><v:shape ${oznitelik}>${ic}</v:shape></w:pict></w:r>`;

/** Koşulardan paragraf. */
export const p = (...kosular: readonly string[]): string => `<w:p>${kosular.join("")}</w:p>`;

const MIB = 1024 * 1024;

/**
 * Açılınca `mib` MiB'lık geçerli bir `word/document.xml` veren deflate baytları (≈ 1.000:1). Bütünü belleğe hiç açılmaz: 1 MiB'lık tek boşluk bloğu tam boşaltmayla (bayt sınırında, sözlüksüz) sıkıştırılıp
 * art arda eklenir. CRC hesaplanmadığından yalnız sınırın aşıldığı testlerde kullanılır.
 */
export function sisirilmisDeflate(mib: number): Uint8Array {
  const Z_FULL_FLUSH = 3;
  const acik = (s: string | Uint8Array): Uint8Array => new Uint8Array(deflateRawSync(s, { finishFlush: Z_FULL_FLUSH }));
  const blok = acik(new Uint8Array(MIB).fill(0x20));
  const [bas, son] = belgeXml("|").split("|") as [string, string];
  return birlestir(acik(kodla(bas)), ...Array.from({ length: mib }, () => blok), new Uint8Array(deflateRawSync(kodla(son))));
}
