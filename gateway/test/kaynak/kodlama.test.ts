// Bayt kodlama testleri: `src/kaynak/kodlama.ts` (`beyanBul`, `baytlariCoz`, mojibake denetimi).
// Python karşılığı: `adapters-tr/tests/test_kodlama.py` (bayt kısmı; `html_metne` testleri Task 2'nindir). Aynı adlar ve beklentiler.

import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import {
  CP1254_TABLOSU,
  META_TARAMA_BAYT,
  MOJIBAKE_ESIK_HARF,
  MOJIBAKE_ESIK_ORAN,
  MOJIBAKE_KALIPLARI,
  baytlariCoz,
  beyanBul,
  metaCharset,
  mojibakeDenetle,
} from "../../src/kaynak/kodlama";
import { fixtureOku } from "./yardimci";

const TURKCE = "Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç. ";
const enc = new TextEncoder();
const utf8 = (s: string): Uint8Array => enc.encode(s);
const bayt = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0)); // ISO-8859-1: karakter = bayt

/** Python `cp1254` ile aynı 256 baytlık tablo (`bytes([i]).decode("cp1254", errors="replace")`; üretildi: Python 3.12, tanımsız 7 bayt U+FFFD). */
const ALTIN_CP1254 = `
0000 0001 0002 0003 0004 0005 0006 0007 0008 0009 000a 000b 000c 000d 000e 000f
0010 0011 0012 0013 0014 0015 0016 0017 0018 0019 001a 001b 001c 001d 001e 001f
0020 0021 0022 0023 0024 0025 0026 0027 0028 0029 002a 002b 002c 002d 002e 002f
0030 0031 0032 0033 0034 0035 0036 0037 0038 0039 003a 003b 003c 003d 003e 003f
0040 0041 0042 0043 0044 0045 0046 0047 0048 0049 004a 004b 004c 004d 004e 004f
0050 0051 0052 0053 0054 0055 0056 0057 0058 0059 005a 005b 005c 005d 005e 005f
0060 0061 0062 0063 0064 0065 0066 0067 0068 0069 006a 006b 006c 006d 006e 006f
0070 0071 0072 0073 0074 0075 0076 0077 0078 0079 007a 007b 007c 007d 007e 007f
20ac fffd 201a 0192 201e 2026 2020 2021 02c6 2030 0160 2039 0152 fffd fffd fffd
fffd 2018 2019 201c 201d 2022 2013 2014 02dc 2122 0161 203a 0153 fffd fffd 0178
00a0 00a1 00a2 00a3 00a4 00a5 00a6 00a7 00a8 00a9 00aa 00ab 00ac 00ad 00ae 00af
00b0 00b1 00b2 00b3 00b4 00b5 00b6 00b7 00b8 00b9 00ba 00bb 00bc 00bd 00be 00bf
00c0 00c1 00c2 00c3 00c4 00c5 00c6 00c7 00c8 00c9 00ca 00cb 00cc 00cd 00ce 00cf
011e 00d1 00d2 00d3 00d4 00d5 00d6 00d7 00d8 00d9 00da 00db 00dc 0130 015e 00df
00e0 00e1 00e2 00e3 00e4 00e5 00e6 00e7 00e8 00e9 00ea 00eb 00ec 00ed 00ee 00ef
011f 00f1 00f2 00f3 00f4 00f5 00f6 00f7 00f8 00f9 00fa 00fb 00fc 0131 015f 00ff
`
  .trim()
  .split(/\s+/)
  .map((h) => parseInt(h, 16));

/** Python `str.encode("cp1254")`: altın tablonun tersi (U+FFFD kodlanamaz). */
function cp1254Kodla(metin: string): Uint8Array {
  const ters = new Map<number, number>();
  ALTIN_CP1254.forEach((kod, b) => {
    if (kod !== 0xfffd) ters.set(kod, b);
  });
  return Uint8Array.from(metin, (c) => {
    const b = ters.get(c.codePointAt(0)!);
    if (b === undefined) throw new Error(`cp1254'te yok: ${c}`);
    return b;
  });
}

describe("windows-1254 tablosu", () => {
  test("256 baytın hepsi Python cp1254 ile birebir aynı", () => {
    expect(ALTIN_CP1254).toHaveLength(256);
    expect(Array.from(CP1254_TABLOSU)).toEqual(ALTIN_CP1254);
  });

  test("tablo üzerinden çözme: 1254 baytlarının hepsi (UTF-8 olarak geçersiz olanlar) tablo değeriyle çözülür", () => {
    // 0x80..0xFF tek başına geçerli UTF-8 değildir; ASCII (0x00..0x7F) UTF-8 yoluna düşer ve aynı sonucu verir.
    for (let b = 0x80; b <= 0xff; b += 1) {
      const [metin, kodlama] = baytlariCoz(Uint8Array.of(0x61, b, 0x62), null);
      expect(kodlama, `bayt ${b.toString(16)}`).toBe("windows-1254");
      expect(metin).toBe(`a${String.fromCharCode(ALTIN_CP1254[b])}b`);
    }
  });
});

describe("baytlariCoz", () => {
  test("utf8_bayt_1254_meta_dogru_cozulur", () => {
    // sayfa windows-1254 beyan eder ama baytlar UTF-8'dir: bayt kanıtı beyanı geçer
    const html = `<html><head><meta charset="windows-1254"></head><body>${TURKCE.repeat(10)}</body></html>`;
    expect(baytlariCoz(utf8(html), "windows-1254")).toEqual([html, "utf-8"]);
  });

  test("utf8_bom_atilir", () => {
    expect(baytlariCoz(utf8("\ufeffMerhaba İstanbul"), null)).toEqual(["Merhaba İstanbul", "utf-8"]);
  });

  test("1254_bayt_beyansiz_cozulur", () => {
    const metin = TURKCE.repeat(10);
    expect(baytlariCoz(cp1254Kodla(metin), null)).toEqual([metin, "windows-1254"]);
  });

  test("1254_bayt_yanlis_utf8_beyaniyla_da_cozulur", () => {
    const metin = TURKCE.repeat(10);
    expect(baytlariCoz(cp1254Kodla(metin), "utf-8")).toEqual([metin, "windows-1254"]);
  });

  test("gecerli_utf8_icindeki_degistirme_karakteri_utf8_kalir", () => {
    // kaynak metnin kendisinde `\uFFFD` olabilir (kayıplı eski dönüşüm); geçerli UTF-8'i 1254 sanmak her harfi bozar
    expect(baytlariCoz(utf8("Madde \ufffd işte"), null)).toEqual(["Madde \ufffd işte", "utf-8"]);
  });

  test("1254_tanimsiz_bayt_degistirme_karakteri_olur", () => {
    expect(baytlariCoz(Uint8Array.of(0x61, 0x62, 0x63, 0x81, 0x64, 0x65, 0x66), null)).toEqual(["abc\ufffddef", "windows-1254"]); // 0x81 windows-1254'te tanımsız
  });

  test("bos_bayt", () => {
    expect(baytlariCoz(new Uint8Array(0), null)).toEqual(["", "utf-8"]);
  });

  test("büyük 1254 gövde (parça sınırları) bozulmadan çözülür", () => {
    const metin = "İstanbul ığdır şöyle çok güzel. ".repeat(10_000); // ≈ 320 KB: 8 KiB parçaların sınırını çok kez geçer
    const [cozulen, kodlama] = baytlariCoz(cp1254Kodla(metin), null);
    expect(kodlama).toBe("windows-1254");
    expect(cozulen === metin).toBe(true);
  });

  test("mojibake_ayristirma_kodlama", () => {
    // UTF-8 metni latin-1 sanıp yeniden UTF-8'e çevirmek: geçerli UTF-8 ama harfler bozuk (Ã¼, Ä±, Å\x9f ...)
    const bozuk = utf8(String.fromCharCode(...utf8(TURKCE.repeat(10))));
    const hata = (() => {
      try {
        baytlariCoz(bozuk, "utf-8");
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect((hata as AdaptorHatasi).sebep).toBe("ayristirma");
    expect((hata as AdaptorHatasi).ayrinti).toBe("kodlama");
  });

  test("mojibake_esigi_ve_alt_sinir", () => {
    const govde = "a".repeat(400);
    // 400 harf için eşik: %0,5 = 2 harf; 3 bozuk kalıp eşiği aşar, 2 aşmaz
    expect(baytlariCoz(utf8(govde + "Ã".repeat(2)), null)[0].startsWith("a")).toBe(true);
    expect(() => baytlariCoz(utf8(govde + "Ã".repeat(3)), null)).toThrow(AdaptorHatasi);
    // 200 harfin altında denetim yoktur
    const kisa = "Ã".repeat(50);
    expect(baytlariCoz(utf8(kisa), null)[0]).toBe(kisa);
  });

  test.each(["Ã", "Ä±", "Å", "\ufffd"])("mojibake_her_kalip_sayilir: %j", (kalip) => {
    const govde = "a".repeat(300) + kalip.repeat(10);
    try {
      baytlariCoz(utf8(govde), null);
      expect.unreachable("hata beklenirdi");
    } catch (e) {
      expect(e).toBeInstanceOf(AdaptorHatasi);
      expect((e as AdaptorHatasi).ayrinti).toBe("kodlama");
    }
  });
});

// --- mojibake denetimi: eski kural (her zaman harf say) ile aynı sonucu verir -------------------------

/** Eski (bozuk kalıp yoksa bile harf sayan) kuralın AYNISI: yeni denetimle aynı sonucu vermelidir. */
function eskiMojibakeHataMi(metin: string): boolean {
  let harf = 0;
  for (const c of metin) if (/\p{L}/u.test(c)) harf += 1;
  if (harf < MOJIBAKE_ESIK_HARF) return false;
  let bozuk = 0;
  for (const kalip of MOJIBAKE_KALIPLARI) bozuk += metin.split(kalip).length - 1;
  return bozuk / harf > MOJIBAKE_ESIK_ORAN;
}

/** Tohumlu sahte rastgele sayı üreteci (mulberry32): testler tekrarlanabilir. */
function rastgele(tohum: number): () => number {
  let a = tohum;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("mojibake denetimi", () => {
  test("mojibake_denetimi_eski_kuralla_ayni_sonucu_verir", () => {
    const rng = rastgele(3);
    const parcalar = ["a", "ş", "Ğ", "1", " ", "\n", "Ã", "Ä±", "Å", "\ufffd", "x", "𝐀"]; // 𝐀: BMP dışı harf (vekil çifti)
    for (let n = 0; n < 3000; n += 1) {
      const uzunluk = Math.floor(rng() * 601);
      let metin = "";
      for (let i = 0; i < uzunluk; i += 1) metin += parcalar[Math.floor(rng() * parcalar.length)];
      let sonuc = false;
      try {
        mojibakeDenetle(metin);
      } catch (e) {
        if (!(e instanceof AdaptorHatasi)) throw e;
        sonuc = true;
      }
      expect(sonuc, JSON.stringify(metin.slice(0, 60))).toBe(eskiMojibakeHataMi(metin));
    }
  });

  test("harf sayımı parça sınırında vekil çiftini bölmez", () => {
    // 65 536 kod birimlik parça sınırına BMP dışı harf denk getirilir: 3 bozuk kalıp, harf sayısı sınırın tam eşiğinde.
    const bozuk = "Ã".repeat(1); // 1 harf (Ã bir harftir)
    for (const kaydirma of [0, 1, 2]) {
      const metin = "a".repeat(65_535 - kaydirma) + "𝐀".repeat(300) + bozuk;
      let sonuc = false;
      try {
        mojibakeDenetle(metin);
      } catch {
        sonuc = true;
      }
      expect(sonuc, `kaydırma ${kaydirma}`).toBe(eskiMojibakeHataMi(metin));
    }
  });

  test("mojibake_denetimi_bozuk_kalip_yoksa_harf_saymaz_ve_buyuk_metinde_hizlidir", () => {
    // Bozuk kalıp yoksa oran sıfırdır: harfler sayılmaz (yalnız dört `indexOf` taraması). Süre, aynı makinede eski kuralın süresiyle KARŞILAŞTIRILIR.
    const metin = "Kanun maddesi gereğince başvuru yapılmıştır. ".repeat(20_000).slice(0, 900_000);
    const ol = (islev: () => unknown): number => {
      const bas = performance.now();
      for (let i = 0; i < 3; i += 1) islev();
      return performance.now() - bas;
    };
    ol(() => mojibakeDenetle(metin)); // ısınma
    const yeni = ol(() => mojibakeDenetle(metin));
    const eski = ol(() => eskiMojibakeHataMi(metin));
    expect(yeni * 5, `yeni ${yeni.toFixed(1)} ms, eski ${eski.toFixed(1)} ms`).toBeLessThan(eski);
  });
});

// --- beyanBul ------------------------------------------------------------------------------------

describe("beyanBul", () => {
  test("beyan_bul_baslik_once_sonra_meta", () => {
    expect(beyanBul("text/html; charset=WINDOWS-1254", new Uint8Array(0))).toBe("windows-1254");
    expect(beyanBul("text/html", utf8('<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-9">'))).toBe("iso-8859-9");
    expect(beyanBul(null, utf8('<html><meta charset="utf-8">'))).toBe("utf-8");
    expect(beyanBul("text/html; charset=utf-8", utf8('<meta charset="windows-1254">'))).toBe("utf-8");
    expect(beyanBul("application/json", utf8("{}"))).toBeNull();
    expect(beyanBul(null, new Uint8Array(0))).toBeNull();
  });

  test.each<[string, Uint8Array | string, string | null]>([
    ["çift tırnaklı", '<meta charset="utf-8">', "utf-8"],
    ["büyük harf", "<META CHARSET=Windows-1254>", "windows-1254"],
    ["boşluk ve tek tırnak", "<meta charset = 'iso-8859-9' >", "iso-8859-9"],
    ["http-equiv", '<meta http-equiv="Content-Type" content="text/html; charset=windows-1254">', "windows-1254"],
    ["ilk etikette yok, ikincisinde var", '<meta name="x"><meta charset=utf-8>', "utf-8"],
    ["satır sonu ve sekme", '<meta name="a" content="b"\n  charset=\n\t"UTF-8">', "utf-8"],
    ["iç içe başlangıç: aynı pencerede", "<meta <meta charset=utf-8>", "utf-8"],
    ["çok öznitelik", "<meta" + " x".repeat(100) + " charset=utf-8>", "utf-8"],
    ["`<meta` ile `charset` arasında en az bir bayt şart", "<metacharset=utf-8>", null],
    ["etiketin dışındaki charset sayılmaz", '<meta name="a">charset=utf-8', null],
    ["değer yok", "<meta name=a charset=>", null],
    ["yalnız <meta>", "<meta>", null],
    ["boş", "", null],
    ["etiketsiz charset", "charset=utf-8", null],
    ["pencere dışında (gerçek etiketler 1 KiB'ı geçmez)", "<meta " + "x".repeat(2000) + " charset=utf-8>", null],
  ])("beyan_bul_meta_bicimleri: %s", (_ad, girdi, beklenen) => {
    expect(beyanBul(null, typeof girdi === "string" ? bayt(girdi) : girdi)).toBe(beklenen);
  });

  test("0xA0 (NBSP) baytı boşluk sayılmaz (Python bayt deseni `\\s` yalnız ASCII)", () => {
    expect(beyanBul(null, bayt("<meta charset\xa0=utf-8>"))).toBeNull();
    expect(beyanBul(null, bayt("<meta charset =\tutf-8>"))).toBe("utf-8");
  });

  test("beyan_bul_meta_yalniz_ilk_16_kib", () => {
    const dolgu = "x".repeat(META_TARAMA_BAYT);
    expect(beyanBul(null, bayt(dolgu + '<meta charset="utf-8">'))).toBeNull();
    expect(beyanBul(null, bayt(dolgu.slice(0, -30) + '<meta charset="utf-8">'))).toBe("utf-8");
  });
});

// --- `<meta>` kodlama beyanı: sınırlı pencere, doğrusal ----------------------------------------------

const META_KOTU: Record<string, (n: number) => string> = {
  meta_yigini: (n) => "<meta".repeat(Math.floor(n / 5)),
  meta_bosluk: (n) => "<meta ".repeat(Math.floor(n / 6)),
  meta_x: (n) => "<meta x".repeat(Math.floor(n / 7)),
  meta_tek_uzun: (n) => "<meta " + "a".repeat(n),
  meta_charset_yigini: (n) => "<meta charset".repeat(Math.floor(n / 13)),
  meta_charset_esit_yigini: (n) => "<meta charset=".repeat(Math.floor(n / 14)),
  meta_charset_esit_bosluk_yigini: (n) => ("<meta charset=" + " ".repeat(1000)).repeat(Math.max(1, Math.floor(n / 1014))),
};

/** En az süre (ms) over `tekrar` çalıştırma. */
function enAzSure(islev: () => unknown, tekrar = 5): number {
  let enAz = Infinity;
  for (let i = 0; i < tekrar; i += 1) {
    const bas = performance.now();
    islev();
    enAz = Math.min(enAz, performance.now() - bas);
  }
  return enAz;
}

describe("`<meta>` taraması kötü girdide", () => {
  test.each(Object.keys(META_KOTU))("beyan_bul_meta_kotu_girdide_hizli: %s", (ad) => {
    const girdi = bayt(META_KOTU[ad](META_TARAMA_BAYT));
    expect(enAzSure(() => beyanBul(null, girdi), 3)).toBeLessThan(500);
  });

  test.each(["meta_yigini", "meta_bosluk", "meta_x"])("meta_charset_dogrusal_buyur: %s", (ad) => {
    // `>` içermeyen `<meta` yığınında süre boyutla doğrusal artar: 8x girdi → ≪ 64x süre.
    const kucuk = bayt(META_KOTU[ad](8_192));
    const buyuk = bayt(META_KOTU[ad](65_536));
    metaCharset(kucuk); // ısınma
    metaCharset(buyuk);
    const t1 = enAzSure(() => metaCharset(kucuk), 9);
    const t2 = enAzSure(() => metaCharset(buyuk), 9);
    expect(t2, `t1 ${t1.toFixed(3)} ms, t2 ${t2.toFixed(3)} ms`).toBeLessThan(Math.max(t1, 0.5) * 30); // doğrusal ≈ 8x; ikinci derece ≈ 64x
  });
});

// --- Review Focus 1: başlıkta charset olmayan windows-1254 Resmî Gazete fihristi ----------------------

describe("Resmî Gazete fihristi", () => {
  test("rg_fihrist_baslikta_charset_yok", () => {
    const ham = fixtureOku("rg", "sentetik_fihrist_20261218.htm");
    // Fixture windows-1254'tür ve kodlama yalnız `<meta>`'dadır; başlık `text/html` (charset yok).
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(ham)).toThrow(); // gerçekten UTF-8 değil
    const beyan = beyanBul("text/html", ham);
    expect(beyan).toBe("windows-1254");
    const [metin, kodlama] = baytlariCoz(ham, beyan);
    expect(kodlama).toBe("windows-1254");
    expect(metin).toContain("Resmî Gazete");
    expect(metin).toContain("18 Aralık 2026"); // ı (0xFD)
    expect(metin).not.toContain("\ufffd");
    expect(metin).not.toMatch(/Ã|Ä±|Å|ý|þ|ð/); // mojibake izi yok
    // beyan hiç bulunmasa da sonuç aynıdır: karar bayttandır
    expect(baytlariCoz(ham, null)).toEqual([metin, "windows-1254"]);
  });

  test("fixture'ın Türkçe harfleri (İ ş ğ ı Ö Ü Ç â î) doğru çözülür", () => {
    const [metin] = baytlariCoz(fixtureOku("rg", "sentetik_fihrist_20261218.htm"), null);
    for (const beklenen of [
      "Sentetik Resmî Gazete - 18 Aralık 2026",
      "SENTETİK YASAMA BÖLÜMÜ - Cumhurbaşkanı Kararı",
      "Sentetik Tebliğ: Üçüncü Şahıslar",
      "Sentetik Danıştay İlânı",
      "Sentetik Yükseköğretim Yönetmeliği",
      "Tarihe Göre Ara",
    ]) {
      expect(metin).toContain(beklenen);
    }
  });
});
