// Testler için küçük sentetik PDF (`pdf-resim.test.ts`, `*.workers.test.ts`, araç testleri). Dosya ve ağ kullanmaz: iki havuzda da çalışır (`node:zlib` ikisinde de vardır).
//
// Resimlerin yalnız sözlüğü gerçektir (boy, süzgeç); verisi bir bayttır. Metin çıkarımı resmi çözmediği için yeter: çözmeye kalkan bir değişiklik burada görünür.
// Metinler standart Helvetica'dır; ASCII dışında yalnız `HARFLER` yazılabilir.

import { deflateSync } from "node:zlib";

/** Resmin piksel boyu. Varsayılan süzgeç, Resmî Gazete'nin gövde resimlerininki gibi 1 bitlik JBIG2 maskesidir. */
export type Resim = { en: number; boy: number; sozluk?: string };
/** Yer: sol alt köşe (x, y) ve kapladığı alan (en, boy); birim punto, başlangıç sayfanın sol altı. */
export type Yer = readonly [ad: string, x: number, y: number, en: number, boy: number];

export type Sayfa = {
  /** `MediaBox` eni ve boyu; varsayılan A4. */
  boy?: readonly [number, number];
  kirpma?: readonly [number, number, number, number];
  donus?: number;
  /** `[x, y, metin]` satırları, 10 punto. */
  metin?: readonly (readonly [number, number, string])[];
  resimler?: readonly Yer[];
  /** Sayfa akışına olduğu gibi eklenen işlemler. */
  ham?: string;
};

/** Form'un işlemleri; `Matrix`i birim değilse nesne olarak. */
export type Form = string | { matris: string; islemler: string };

/** Yazı tipinin kodlamasında 128'den başlayarak yer alan Türkçe harfler ve glif adları. Yalnız kullanıldıklarında yazılır: ASCII belgenin baytları (ve kilitli özetleri) değişmez. */
const HARFLER: Readonly<Record<string, string>> = {
  Ç: "Ccedilla", Ğ: "Gbreve", İ: "Idotaccent", Ö: "Odieresis", Ş: "Scedilla", Ü: "Udieresis", ç: "ccedilla", ğ: "gbreve", ı: "dotlessi", ö: "odieresis", ş: "scedilla", ü: "udieresis",
};
const HARF_SIRASI = Object.keys(HARFLER);
const pdfMetni = (t: string): string => t.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\0-\x7f]/g, (c) => `\\${(128 + HARF_SIRASI.indexOf(c)).toString(8)}`);

const JBIG2_MASKESI = "/ImageMask true /BitsPerComponent 1 /Filter /JBIG2Decode";

export function pdfKur(sayfalar: readonly Sayfa[], resimler: Readonly<Record<string, Resim>> = {}, formlar: Readonly<Record<string, Form>> = {}, desenler: Readonly<Record<string, string>> = {}): Uint8Array {
  const nesneler: string[] = [];
  const ekle = (govde: string): number => nesneler.push(govde);
  const akis = (sozluk: string, veri: string): string => `<< ${sozluk} /Length ${veri.length} >>\nstream\n${veri}\nendstream`;
  const xobjeler = [...Object.keys(resimler), ...Object.keys(formlar)].map((ad, i) => `/${ad} ${4 + i} 0 R`).join(" ");
  const ilkDesen = 4 + Object.keys(resimler).length + Object.keys(formlar).length;
  const ilkSayfa = ilkDesen + Object.keys(desenler).length;
  const desenAdlari = Object.keys(desenler).map((ad, i) => `/${ad} ${ilkDesen + i} 0 R`).join(" ");
  // Gerçek üreticilerin yazdığı `ProcSet` de vardır: `/ImageB` adı resim nesnesi değildir.
  const kaynaklar = `/Resources << /ProcSet [/PDF /Text /ImageB] /Font << /F1 3 0 R >> /XObject << ${xobjeler} >> /Pattern << ${desenAdlari} >> >>`;
  ekle("<< /Type /Catalog /Pages 2 0 R >>");
  ekle(`<< /Type /Pages /Count ${sayfalar.length} /Kids [${sayfalar.map((_, i) => `${ilkSayfa + 2 * i} 0 R`).join(" ")}] >>`);
  const turkce = sayfalar.some((s) => s.metin?.some(([, , t]) => /[^\0-\x7f]/.test(t)));
  ekle(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica${turkce ? ` /Encoding << /Type /Encoding /Differences [128 ${Object.values(HARFLER).map((ad) => `/${ad}`).join(" ")}] >>` : ""} >>`);
  for (const r of Object.values(resimler)) ekle(akis(`/Type /XObject /Subtype /Image /Width ${r.en} /Height ${r.boy} ${r.sozluk ?? JBIG2_MASKESI}`, "\0"));
  for (const f of Object.values(formlar)) ekle(akis(`/Type /XObject /Subtype /Form /BBox [0 0 2000 2000] /Matrix [${typeof f === "string" ? "1 0 0 1 0 0" : f.matris}] ${kaynaklar}`, typeof f === "string" ? f : f.islemler));
  for (const islemler of Object.values(desenler)) ekle(akis(`/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 595 842] /XStep 595 /YStep 842 ${kaynaklar}`, islemler));
  sayfalar.forEach((s, i) => {
    const [en, boy] = s.boy ?? [595, 842];
    const kutular = `/MediaBox [0 0 ${en} ${boy}]${s.kirpma === undefined ? "" : ` /CropBox [${s.kirpma.join(" ")}]`}${s.donus === undefined ? "" : ` /Rotate ${s.donus}`}`;
    ekle(`<< /Type /Page /Parent 2 0 R ${kutular} ${kaynaklar} /Contents ${ilkSayfa + 2 * i + 1} 0 R >>`);
    const cizim = [
      ...(s.metin ?? []).map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${pdfMetni(t)}) Tj ET`),
      ...(s.resimler ?? []).map(([ad, x, y, w, h]) => `q ${w} 0 0 ${h} ${x} ${y} cm /${ad} Do Q`),
      s.ham ?? "",
    ];
    ekle(akis("", cizim.join("\n")));
  });

  let cikti = "%PDF-1.5\n";
  const yerler = nesneler.map((govde, i) => {
    const yer = cikti.length;
    cikti += `${i + 1} 0 obj\n${govde}\nendobj\n`;
    return yer;
  });
  const xref = cikti.length;
  cikti += `xref\n0 ${nesneler.length + 1}\n0000000000 65535 f \n${yerler.map((y) => `${String(y).padStart(10, "0")} 00000 n \n`).join("")}`;
  cikti += `trailer\n<< /Size ${nesneler.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(cikti);
}

/**
 * Tek sayfalık PDF; sayfa içeriği `akislar`dır ve `FlateDecode` ile sıkıştırılır. `resimBoyu`: sayfanın kullanmadığı, bu kadar bayta açılan bir resim nesnesi de konur.
 */
export function sikistirilmisPdf(akislar: readonly string[], resimBoyu = 0): Uint8Array {
  const kodla = (s: string): Uint8Array => new TextEncoder().encode(s);
  const parcalar: Uint8Array[] = [];
  let boy = 0;
  const yaz = (...p: Uint8Array[]): void => p.forEach((x) => (parcalar.push(x), (boy += x.length)));
  const yerler: number[] = [];
  const nesne = (...govde: Uint8Array[]): void => (yerler.push(boy), yaz(kodla(`${yerler.length} 0 obj\n`), ...govde, kodla("\nendobj\n")));
  const akis = (sozluk: string, veri: Uint8Array): void => {
    const sikisik = new Uint8Array(deflateSync(veri));
    nesne(kodla(`<< ${sozluk}/Filter /FlateDecode /Length ${sikisik.length} >>\nstream\n`), sikisik, kodla("\nendstream"));
  };
  yaz(kodla("%PDF-1.5\n"));
  nesne(kodla("<< /Type /Catalog /Pages 2 0 R >>"));
  nesne(kodla("<< /Type /Pages /Count 1 /Kids [4 0 R] >>"));
  nesne(kodla("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"));
  nesne(kodla(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents [${akislar.map((_, i) => `${5 + i} 0 R`).join(" ")}] >>`));
  for (const a of akislar) akis("", kodla(a));
  if (resimBoyu > 0) akis(`/Type /XObject /Subtype /Image /Width 1024 /Height ${Math.ceil(resimBoyu / 1024)} /ColorSpace /DeviceGray /BitsPerComponent 8 `, new Uint8Array(resimBoyu));
  const xref = boy;
  yaz(kodla(`xref\n0 ${yerler.length + 1}\n0000000000 65535 f \n${yerler.map((y) => `${String(y).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${yerler.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const cikti = new Uint8Array(boy);
  parcalar.reduce((yer, p) => (cikti.set(p, yer), yer + p.length), 0);
  return cikti;
}

/** `adet` satır olağan metin (satır başına ≈ 70 harf), yukarıdan aşağı. */
export const satirlar = (adet: number, ust = 780, sol = 50): (readonly [number, number, string])[] =>
  Array.from({ length: adet }, (_, i) => [sol, ust - 14 * i, `${i + 1}. satir: basvurular ilgili kurumca otuz gun icinde sonuclandirilir ve ilgiliye bildirilir`] as const);

/**
 * Resmî Gazete'de 24 Aralık 2026'da görülen düzen (Karar 12142): üst bilgi, başlık, sayı, tarih ve imza metindir; arada bayrak ve iki gövde parçası resimdir. Sayfa kutusu ve ölçüler gerçeğindeki gibidir.
 */
export const kararSayfasi = (govde: readonly Yer[]): Sayfa => ({
  kirpma: [28.35, 212.6, 411.02, 830.55],
  metin: [
    [139, 791, "CUMHURBASKANI KARARI"],
    [71, 708, "Karar Sayisi: 99999"],
    [191, 624, "23 Aralik 2026"],
    [266, 564, "Ad SOYAD"],
    [277, 549, "CUMHURBASKANI"],
    [44, 815, "24 Aralik 2026 PERSEMBE Resmi Gazete Sayi : 99999"],
  ],
  resimler: [["Bayrak", 187, 730, 64, 42], ...govde],
});
export const KARAR_RESIMLERI: Readonly<Record<string, Resim>> = {
  Bayrak: { en: 354, boy: 236, sozluk: "/ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /DCTDecode" },
  Govde1: { en: 1937, boy: 297 },
  Govde2: { en: 1937, boy: 590 },
};
/** Gövdesi iki resim olan karar: metin katmanında yalnız üst bilgi, başlık ve imza vardır. */
export const govdesiResimPdf = (): Uint8Array => pdfKur([kararSayfasi([["Govde1", 44.6, 647, 348.6, 53.5], ["Govde2", 44.6, 348, 348.7, 106.2]])], KARAR_RESIMLERI);
