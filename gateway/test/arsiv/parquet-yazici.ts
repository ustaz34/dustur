// Parquet yazıcı (testler için): hyparquet'i yalnız OKUMADA kullanırız, test verisini kendimiz yazarız. Thrift compact + Parquet v1 veri sayfası, PLAIN kodlama, sütun başına tek sayfa.
// Kodek: sıkıştırmasız (0) ya da ZSTD (6; tek ham blok = geçerli zstd çerçevesi, fzstd çözer). Korpus ve mevzuat tohumu testleri ortak kullanır.
// Ağa, Workers çalışma zamanına ya da depoya bağımlılık yoktur (saf).

const T_I32 = 5;
const T_I64 = 6;
const T_BIN = 8;
const T_LIST = 9;
const T_STRUCT = 12;

function varint(n: bigint): number[] {
  const o: number[] = [];
  let x = n;
  while (x >= 0x80n) {
    o.push(Number(x & 0x7fn) | 0x80);
    x >>= 7n;
  }
  o.push(Number(x));
  return o;
}
const zigzag = (n: number | bigint): bigint => {
  const b = BigInt(n);
  return b >= 0n ? b << 1n : (-b << 1n) - 1n;
};
type Alan = readonly [id: number, tur: number, govde: number[]];
const alanI32 = (id: number, n: number): Alan => [id, T_I32, varint(zigzag(n))];
const alanI64 = (id: number, n: number | bigint): Alan => [id, T_I64, varint(zigzag(n))];
const metinBayti = (s: string): number[] => {
  const b = Array.from(new TextEncoder().encode(s));
  return [...varint(BigInt(b.length)), ...b];
};
const alanMetin = (id: number, s: string): Alan => [id, T_BIN, metinBayti(s)];
function liste(elemTuru: number, ogeler: number[][]): number[] {
  const n = ogeler.length;
  return [...(n < 15 ? [(n << 4) | elemTuru] : [0xf0 | elemTuru, ...varint(BigInt(n))]), ...ogeler.flat()];
}
const alanListe = (id: number, elemTuru: number, ogeler: number[][]): Alan => [id, T_LIST, liste(elemTuru, ogeler)];
function yapi(alanlar: Alan[]): number[] {
  const o: number[] = [];
  let son = 0;
  for (const [id, tur, govde] of alanlar) {
    const d = id - son;
    if (d > 0 && d <= 15) o.push((d << 4) | tur);
    else o.push(tur, ...varint(zigzag(id)));
    o.push(...govde);
    son = id;
  }
  o.push(0);
  return o;
}
const alanYapi = (id: number, alanlar: Alan[]): Alan => [id, T_STRUCT, yapi(alanlar)];

export type Hucre = string | number | bigint | boolean | null;
export type Kolon = { ad: string; tur: "string" | "int32" | "int64" | "boolean"; opsiyonel?: boolean };
const PARQUET_TURU = { boolean: 0, int32: 1, int64: 2, string: 6 } as const;

function birlestir(parcalar: Uint8Array[]): Uint8Array {
  const o = new Uint8Array(parcalar.reduce((t, p) => t + p.byteLength, 0));
  let yer = 0;
  for (const p of parcalar) {
    o.set(p, yer);
    yer += p.byteLength;
  }
  return o;
}

function sayfaGovdesi(kolon: Kolon, hucreler: Hucre[]): Uint8Array {
  const parcalar: Uint8Array[] = [];
  if (kolon.opsiyonel === true) {
    const kosu: number[] = [];
    for (let i = 0; i < hucreler.length; ) {
      const v = hucreler[i] === null ? 0 : 1;
      let j = i;
      while (j < hucreler.length && (hucreler[j] === null ? 0 : 1) === v) j++;
      kosu.push(...varint(BigInt((j - i) << 1)), v);
      i = j;
    }
    const uzunluk = new Uint8Array(4);
    new DataView(uzunluk.buffer).setUint32(0, kosu.length, true);
    parcalar.push(uzunluk, Uint8Array.from(kosu));
  }
  const mantiksal: boolean[] = [];
  for (const h of hucreler) {
    if (h === null) {
      if (kolon.opsiyonel !== true) throw new Error(`zorunlu_sutun_bos:${kolon.ad}`);
      continue;
    }
    if (kolon.tur === "boolean") {
      mantiksal.push(h === true || (typeof h === "number" && h !== 0)); // bitler sütunun sonunda paketlenir
    } else if (kolon.tur === "string") {
      const b = new TextEncoder().encode(String(h));
      const bas = new Uint8Array(4);
      new DataView(bas.buffer).setUint32(0, b.length, true);
      parcalar.push(bas, b);
    } else if (kolon.tur === "int32") {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setInt32(0, Number(h), true);
      parcalar.push(b);
    } else {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setBigInt64(0, BigInt(h), true);
      parcalar.push(b);
    }
  }
  if (kolon.tur === "boolean") {
    // PLAIN BOOLEAN: değerler bit paketli, en düşük anlamlı bit önce (boş değerler atlanmıştır).
    const bitler = new Uint8Array(Math.ceil(mantiksal.length / 8));
    for (const [i, v] of mantiksal.entries()) if (v) bitler[i >> 3] = (bitler[i >> 3] ?? 0) | (1 << (i & 7));
    parcalar.push(bitler);
  }
  return birlestir(parcalar);
}

/** Tek ham bloklu geçerli zstd çerçevesi (fzstd çözer). */
function zstdHam(veri: Uint8Array): Uint8Array {
  if (veri.length > 100_000) throw new Error("zstd_test_verisi_cok_buyuk");
  const o = new Uint8Array(12 + veri.length);
  o.set([0x28, 0xb5, 0x2f, 0xfd, 0xa0]); // sihirli sayı + çerçeve başlığı: tek parça, 4 baytlık içerik boyu
  new DataView(o.buffer).setUint32(5, veri.length, true);
  const blok = 1 | (veri.length << 3); // son blok, ham (tür 0)
  o[9] = blok & 0xff;
  o[10] = (blok >> 8) & 0xff;
  o[11] = (blok >> 16) & 0xff;
  o.set(veri, 12);
  return o;
}

export type YazilanParquet = { bayt: Uint8Array; /** Her grubun sütun verisinin dosyadaki bayt aralığı [ilk, son). */ aralik: Array<[number, number]> };

export function parquetYaz(kolonlar: Kolon[], gruplar: Hucre[][][], zstd = false): YazilanParquet {
  const parcalar: Uint8Array[] = [new TextEncoder().encode("PAR1")];
  let konum = 4;
  const rgler: number[][] = [];
  const aralik: Array<[number, number]> = [];
  let toplamSatir = 0;
  for (const satirlar of gruplar) {
    const baslangic = konum;
    const chunklar: number[][] = [];
    let ham = 0;
    let sik = 0;
    for (const [ki, kolon] of kolonlar.entries()) {
      const govde = sayfaGovdesi(kolon, satirlar.map((s) => s[ki] ?? null));
      const sikGovde = zstd ? zstdHam(govde) : govde;
      const baslik = Uint8Array.from(
        yapi([alanI32(1, 0), alanI32(2, govde.length), alanI32(3, sikGovde.length), alanYapi(5, [alanI32(1, satirlar.length), alanI32(2, 0), alanI32(3, 3), alanI32(4, 3)])]),
      );
      const ofset = konum;
      parcalar.push(baslik, sikGovde);
      konum += baslik.length + sikGovde.length;
      ham += baslik.length + govde.length;
      sik += baslik.length + sikGovde.length;
      const meta: Alan[] = [
        alanI32(1, PARQUET_TURU[kolon.tur]),
        alanListe(2, T_I32, [[0], [6]]),
        alanListe(3, T_BIN, [metinBayti(kolon.ad)]),
        alanI32(4, zstd ? 6 : 0),
        alanI64(5, satirlar.length),
        alanI64(6, baslik.length + govde.length),
        alanI64(7, baslik.length + sikGovde.length),
        alanI64(9, ofset),
      ];
      chunklar.push(yapi([alanI64(2, ofset), alanYapi(3, meta)]));
    }
    rgler.push(yapi([alanListe(1, T_STRUCT, chunklar), alanI64(2, ham), alanI64(3, satirlar.length), alanI64(6, sik)]));
    aralik.push([baslangic, konum]);
    toplamSatir += satirlar.length;
  }
  const sema = [
    yapi([alanMetin(4, "schema"), alanI32(5, kolonlar.length)]),
    ...kolonlar.map((k) => yapi([alanI32(1, PARQUET_TURU[k.tur]), alanI32(3, k.opsiyonel === true ? 1 : 0), alanMetin(4, k.ad), ...(k.tur === "string" ? [alanI32(6, 0)] : [])])),
  ];
  const altbilgi = Uint8Array.from(yapi([alanI32(1, 1), alanListe(2, T_STRUCT, sema), alanI64(3, toplamSatir), alanListe(4, T_STRUCT, rgler), alanMetin(6, "korpus-test")]));
  const uzunluk = new Uint8Array(4);
  new DataView(uzunluk.buffer).setUint32(0, altbilgi.length, true);
  parcalar.push(altbilgi, uzunluk, new TextEncoder().encode("PAR1"));
  return { bayt: birlestir(parcalar), aralik };
}

