// Arşiv gzip paket biçimi (Görev 7): src/arsiv/paket.ts, workerd'de (`CompressionStream` / `DecompressionStream`) ve yerel R2 üzerinde.
// Metinler sentetiktir (sözde rastgele); ağ yoktur.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test } from "vitest";

import { ArsivPaketHatasi, COZULMUS_AZAMI_BAYT, PAKET_HEDEF_BAYT, PaketYazici, UYE_AZAMI_BAYT, uyeCoz } from "../../src/arsiv/paket";

const R2 = env.ARSIV_PAKET;
const yazilan: string[] = [];

afterEach(async () => {
  if (yazilan.length > 0) await R2.delete(yazilan.splice(0));
});

async function r2Yaz(anahtar: string, bayt: Uint8Array): Promise<string> {
  await R2.put(anahtar, bayt);
  yazilan.push(anahtar);
  return anahtar;
}

/** R2'den yalnız `[ofset, ofset + uzunluk)` aralığını okur (tek GET). */
async function aralikOku(anahtar: string, ofset: number, uzunluk: number): Promise<Uint8Array> {
  const nesne = await R2.get(anahtar, { range: { offset: ofset, length: uzunluk } });
  expect(nesne).not.toBeNull();
  return new Uint8Array(await nesne!.arrayBuffer());
}

/** Tekrarlanabilir sözde rastgele metin: `alfabe`'den `uzunluk` kod birimi (alfabe vekil içermemeli). */
function sozde(uzunluk: number, alfabe: string, tohum = 12345): string {
  let x = tohum >>> 0;
  const parcalar: string[] = [];
  for (let bas = 0; bas < uzunluk; bas += 8192) {
    const n = Math.min(8192, uzunluk - bas);
    const kod = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      kod[i] = alfabe.charCodeAt((x >>> 8) % alfabe.length);
    }
    parcalar.push(String.fromCharCode(...kod));
  }
  return parcalar.join("");
}

const TURKCE_ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ  .,;\n";
const GURULTU_ALFABESI = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_=!#$%&()*:;<>?@[]^{|}~";

/** Tek başına gzip üyesi (test yardımcısı; üretim kodundan bağımsız). */
async function gzipBayt(bayt: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bayt]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}

async function hataAl(is: Promise<unknown>): Promise<unknown> {
  try {
    await is;
  } catch (hata) {
    return hata;
  }
  throw new Error("hata_bekleniyordu");
}

function bozukUyeHatasiMi(hata: unknown): boolean {
  if (!(hata instanceof ArsivPaketHatasi)) return false;
  return hata.sebep === "ayristirma" && hata.ayrinti === "arsiv_paket" && hata.durum === "kaynak_erisilemedi" && hata.message === "ayristirma: arsiv_paket";
}

describe("PaketYazici + uyeCoz: bağımsız gzip üyeleri", () => {
  test("uye_aralik_okumasi", async () => {
    const metinler = [
      "Yargıtay 3. Hukuk Dairesi: İSTİSNAİ ŞÜPHE, çağrı, ığdır, öğüt, ÇÖZÜM. Işık, ışık, İzmir, izmir.",
      "ikinci karar: \u0130\u015e\u011e\u00dc\u00d6\u00c7 ve küçük harfler ığüşöç; satır\r\nsonu; tab\tkarakteri",
      "üçüncü karar [TCKN] maskeli; emoji 😀 ve birleşik harf i\u0307 (i + U+0307)",
    ];
    const yazici = new PaketYazici();
    const aralik = [];
    for (const m of metinler) aralik.push(await yazici.ekle(m));
    const paket = yazici.bitir();

    // Aralıklar ardışıktır ve paketi tam kaplar.
    expect(aralik[0]!.ofset).toBe(0);
    expect(aralik[1]!.ofset).toBe(aralik[0]!.uzunluk);
    expect(aralik[2]!.ofset).toBe(aralik[0]!.uzunluk + aralik[1]!.uzunluk);
    expect(aralik[2]!.ofset + aralik[2]!.uzunluk).toBe(paket.byteLength);
    expect(yazici.uyeSayisi).toBe(3);
    expect(yazici.boyut).toBe(paket.byteLength);

    const anahtar = await r2Yaz("t7-paket-uye-aralik", paket);
    for (const [i, a] of aralik.entries()) {
      // Her üye YALNIZ kendi aralığından, R2'den tek aralık okumasıyla açılır.
      const bayt = await aralikOku(anahtar, a.ofset, a.uzunluk);
      expect(bayt.byteLength).toBe(a.uzunluk);
      expect(await uyeCoz(bayt)).toBe(metinler[i]);
      // Bellekteki paketten de aynı aralık aynı metni verir.
      expect(await uyeCoz(paket.subarray(a.ofset, a.ofset + a.uzunluk))).toBe(metinler[i]);
    }
  });

  test("metin_bayt_tam_geri_gelir_turkce_bom_vekil_bos_ve_sifir", async () => {
    const metinler = [
      "",
      "\ufeffBOM ile başlayan metin (U+FEFF atılmaz)",
      "ÇĞİÖŞÜ çğıöşü Iı İi — “tırnak” … ✓",
      "astral 😀 𝔘𝔫𝔦𝔠𝔬𝔡𝔢 𠜎",
      "NUL \u0000 ve kontrol \u0001\u001f karakterleri",
      "a\u0307 \u0130 \u0069\u0307 (NFC'ye normalleştirilmez, olduğu gibi kalır)",
      "x".repeat(100_000),
    ];
    const yazici = new PaketYazici();
    const aralik = [];
    for (const m of metinler) aralik.push(await yazici.ekle(m));
    const paket = yazici.bitir();
    for (const [i, a] of aralik.entries()) {
      const cozulen = await uyeCoz(paket.subarray(a.ofset, a.ofset + a.uzunluk));
      expect(cozulen).toBe(metinler[i]);
      expect(Array.from(new TextEncoder().encode(cozulen))).toEqual(Array.from(new TextEncoder().encode(metinler[i]!)));
    }
  });

  test("1_25M_karakterlik_metin_R2_aralik_okumasiyla_bayt_tam_geri_gelir", async () => {
    const buyuk = sozde(1_250_000, TURKCE_ALFABE, 7);
    expect(buyuk.length).toBe(1_250_000);
    const yazici = new PaketYazici();
    const once = await yazici.ekle("önceki karar");
    const orta = await yazici.ekle(buyuk);
    const sonra = await yazici.ekle("sonraki karar");
    // Tek üye hedef paket boyutunun ve üye sınırının altında kalır.
    expect(orta.uzunluk).toBeLessThan(UYE_AZAMI_BAYT);
    expect(orta.uzunluk).toBeLessThan(PAKET_HEDEF_BAYT);
    const anahtar = await r2Yaz("t7-paket-buyuk", yazici.bitir());

    const cozulen = await uyeCoz(await aralikOku(anahtar, orta.ofset, orta.uzunluk));
    expect(cozulen.length).toBe(buyuk.length);
    expect(cozulen === buyuk).toBe(true);
    // Komşu üyeler bu okumadan etkilenmez.
    expect(await uyeCoz(await aralikOku(anahtar, once.ofset, once.uzunluk))).toBe("önceki karar");
    expect(await uyeCoz(await aralikOku(anahtar, sonra.ofset, sonra.uzunluk))).toBe("sonraki karar");
  });

  test("doluMu_hedef_boyuta_ulasinca_dogru_olur", async () => {
    const yazici = new PaketYazici();
    expect(yazici.doluMu()).toBe(false);
    // Sıkıştırılması zor metin: üç 1M karakterlik üye ≈ 2,2 MB (> 2 MiB) eder.
    const toplam: number[] = [];
    for (let i = 0; i < 3; i++) {
      await yazici.ekle(sozde(1_000_000, GURULTU_ALFABESI, 100 + i));
      toplam.push(yazici.boyut);
    }
    expect(toplam[0]!).toBeLessThan(PAKET_HEDEF_BAYT);
    expect(yazici.doluMu()).toBe(yazici.boyut >= PAKET_HEDEF_BAYT);
    expect(yazici.boyut).toBeGreaterThanOrEqual(PAKET_HEDEF_BAYT);
    expect(yazici.doluMu()).toBe(true);
    // İlk iki üye henüz hedefin altındaydı: doluluk yalnız eşik aşılınca olur.
    expect(toplam[1]!).toBeLessThan(PAKET_HEDEF_BAYT);
  });

  test("eszamanli_ekle_cagri_sirasiyla_ofset_verir", async () => {
    const metinler = ["bir", "iki ".repeat(2000), "üç", "dört ".repeat(5000), "beş"];
    const yazici = new PaketYazici();
    const aralik = await Promise.all(metinler.map((m) => yazici.ekle(m)));
    let beklenen = 0;
    for (const a of aralik) {
      expect(a.ofset).toBe(beklenen);
      beklenen += a.uzunluk;
    }
    const paket = yazici.bitir();
    expect(beklenen).toBe(paket.byteLength);
    for (const [i, a] of aralik.entries()) expect(await uyeCoz(paket.subarray(a.ofset, a.ofset + a.uzunluk))).toBe(metinler[i]);
  });

  test("bitir_sonrasi_ekle_reddedilir_bekleyen_ekle_varken_bitir_hata_verir_ve_bitir_tekrarlanabilir", async () => {
    const yazici = new PaketYazici();
    const bekleyen = yazici.ekle("bekleyen");
    expect(() => yazici.bitir()).toThrow("paket_yazici_bekleyen_ekle_var");
    await bekleyen;
    const paket = yazici.bitir();
    expect(yazici.bitir()).toEqual(paket);
    await expect(yazici.ekle("geç kaldı")).rejects.toThrow("paket_yazici_bitti");
    // Yanlış tür: yığın sızdırmadan TypeError.
    await expect(new PaketYazici().ekle(42 as unknown as string)).rejects.toThrow(TypeError);
    // Boş paket geçerlidir (0 bayt).
    expect(new PaketYazici().bitir().byteLength).toBe(0);
  });

  test("uye_sinirini_asan_metin_reddedilir_ve_yazici_bozulmaz", async () => {
    const yazici = new PaketYazici();
    const ilk = await yazici.ekle("ilk");
    // Sıkıştırılması zor 6M karakter ≈ 4,9 MB > UYE_AZAMI_BAYT (4 MiB).
    await expect(yazici.ekle(sozde(6_000_000, GURULTU_ALFABESI, 9))).rejects.toThrow("paket_uyesi_cok_buyuk");
    expect(yazici.uyeSayisi).toBe(1);
    const sonra = await yazici.ekle("sonraki");
    expect(sonra.ofset).toBe(ilk.uzunluk);
    const paket = yazici.bitir();
    expect(await uyeCoz(paket.subarray(sonra.ofset, sonra.ofset + sonra.uzunluk))).toBe("sonraki");
  });
});

describe("uyeCoz: bozuk üye", () => {
  async function gecerliUye(metin = "geçerli karar metni, ığüşöç"): Promise<Uint8Array> {
    const y = new PaketYazici();
    const a = await y.ekle(metin);
    return y.bitir().slice(a.ofset, a.ofset + a.uzunluk);
  }

  test("bozuk_uye_hata", async () => {
    const uye = await gecerliUye();
    const ortaBozuk = uye.slice();
    ortaBozuk[Math.floor(ortaBozuk.length / 2)]! ^= 0xff;
    const crcBozuk = uye.slice();
    crcBozuk[crcBozuk.length - 8]! ^= 0x01; // CRC32 sonlandırıcısı
    const isizeBozuk = uye.slice();
    isizeBozuk[isizeBozuk.length - 1]! ^= 0x01; // ISIZE sonlandırıcısı
    const kesik = uye.slice(0, uye.length - 5);
    const baskaUye = await gecerliUye("ikinci üye");
    const fazla = new Uint8Array([...uye, ...baskaUye]); // aralık komşu üyeye taşıyor
    const fazlaGurultu = new Uint8Array([...uye, 1, 2, 3, 4, 5]);
    const gecersizUtf8 = await gzipBayt(new Uint8Array([0x41, 0xff, 0xfe, 0x42]));
    const gurultu = new Uint8Array(200).map((_, i) => (i * 37 + 11) & 0xff);

    const bozuklar: Array<[string, Uint8Array]> = [
      ["rastgele_bayt", gurultu],
      ["bos", new Uint8Array(0)],
      ["cok_kisa", uye.slice(0, 10)],
      ["yanlis_sihirli_sayi", new Uint8Array([0x50, 0x4b, ...uye.slice(2)])],
      ["orta_bayt_bozuk", ortaBozuk],
      ["crc_bozuk", crcBozuk],
      ["isize_bozuk", isizeBozuk],
      ["kesik", kesik],
      ["komsu_uyeye_tasan_aralik", fazla],
      ["sonda_fazla_bayt", fazlaGurultu],
      ["gecersiz_utf8", gecersizUtf8],
    ];
    for (const [ad, bayt] of bozuklar) {
      const hata = await hataAl(uyeCoz(bayt));
      expect(bozukUyeHatasiMi(hata), ad).toBe(true);
    }
    // Sağlam üye hâlâ açılır (yukarıdaki kopyalar özgün baytı bozmadı).
    expect(await uyeCoz(uye)).toBe("geçerli karar metni, ığüşöç");
  });

  test("gzip_bombasi_ve_asiri_buyuk_girdi_reddedilir", async () => {
    // 17 MiB sıfır ≈ 17 KB gzip: açılmış sınırı (16 MiB) aşar.
    const bomba = await gzipBayt(new Uint8Array(COZULMUS_AZAMI_BAYT + 1024 * 1024));
    expect(bomba.byteLength).toBeLessThan(UYE_AZAMI_BAYT);
    expect(bozukUyeHatasiMi(await hataAl(uyeCoz(bomba)))).toBe(true);
    // Sıkıştırılmış sınırı aşan girdi hiç açılmadan reddedilir.
    expect(bozukUyeHatasiMi(await hataAl(uyeCoz(new Uint8Array(UYE_AZAMI_BAYT + 1))))).toBe(true);
    // Uint8Array olmayan girdi.
    expect(bozukUyeHatasiMi(await hataAl(uyeCoz("gzip" as unknown as Uint8Array)))).toBe(true);
  });

  test("hata_iletisi_metin_tasimaz", async () => {
    const uye = await gecerliUye("GİZLİ-METİN-ÖRNEĞİ");
    uye[uye.length - 9]! ^= 0xff;
    const hata = (await hataAl(uyeCoz(uye))) as ArsivPaketHatasi;
    expect(hata.message).not.toContain("GİZLİ");
    expect(hata.name).toBe("ArsivPaketHatasi");
    expect(hata.stack ?? "").not.toContain("GİZLİ");
  });
});
