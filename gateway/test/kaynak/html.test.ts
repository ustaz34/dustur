// HTML → metin/bağlantı çıkarıcısı testleri (Python `kodlama.py` HTML bölümünün portu; Cloudflare çıkışı, Task 2).
//
// Kaynaklar (Python testleri bu dosyaya taşındı):
// - `adapters-tr/tests/test_html_cikarici.py`, `test_html_baglantilari.py`, `test_kodlama.py` (HTML kısmı): aynı girdi ve beklenen değerler;
// - `adapters-tr/tests/test_html_dogrusal.py`: büyüme (doğrusallık) testleri aynı oranlarla (bellek ölçümü hariç, bkz. aşağıdaki not);
// - ALTIN KAYITLAR (`gateway/test/kaynak/altin/html.json`, üreteç `adapters-tr/tools/altin_html.py`): yukarıdaki testlerin ve `test_html_farksal.py`
//   kenar korpusunun girdileri, `tests/fixtures/**` içindeki HTML'ler, `html_uretec.py` tohum 1..300 (seviye A/B) ve `html_sekilleri.py` küçük örnekleri
//   Python'da çalıştırılıp çıktıları kaydedildi; burada TS çıktısı her kayıtta BİREBİR aynı olmak zorundadır (%100).
//
// Taşınmayanlar (nedenleriyle): `test_html_yurutucu.py` ve `*_asenkron` testleri (yürütücü/iş parçacığı yok: tek iş parçacıklı Worker'da senkron çağrılır);
// `test_ia_int_sinirindan_bagimsiz` (JS'te `int()` basamak sınırı yok; çıktı davranışı `test_ia_dev_sayisal_basvuru...` ile sınanır); `test_html_farksal.py`
// (lexbor kâhini harici kütüphane ister; yalnız girdileri altına alındı); `test_html_dogrusal.py` bellek ölçümleri ve Job Object/`SinirliSurec` testleri
// (Windows iş nesnesi ve işletim sistemi tepe belleği Node testinde yok; bellek sınırı Task 0'da Workers/DO üzerinde ölçülür; V8 yığın sınırı altındaki bellek kapısı `html-bellek.test.ts`'tedir); adaptör çağrı yeri testleri
// (`yargitay.getir` vb.: ilgili adaptör görevlerinde). Ağ yoktur; fixture'lar `adapters-tr/tests/fixtures`'tan doğrudan okunur.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import {
  HTML_AZAMI_KARAKTER,
  HTML_BESLEME_PARCASI,
  HTML_YAPI_AZAMI_KARAKTER,
  HTML_SABITLERI,
  HtmlIptal,
  htmlBaglantiSatirlari,
  htmlBaglantilari,
  htmlBaglantilariSinirli,
  htmlBaglantilariSinirliAyrintili,
  htmlMetne,
  kodNoktasiUzunlugu,
  pyBoslukMu,
  type HtmlSecenekleri,
} from "../../src/kaynak/html";
import {
  CEKIRDEK,
  GENIS,
  HAM_METIN_OGELERI,
  HAM_METIN_RET_VARYANTLARI,
  HAM_METIN_SEKILLERI,
  HAM_METIN_VARYANTLARI,
  MESRU_BEKLENEN_METIN,
  SEKILLER,
  TAVAN_EN_KOTU_SEKILLER,
  YAPI_SINIRINI_ASAR,
} from "./html-sekilleri";

// --- yardımcılar --------------------------------------------------------------------------------------------

const DEPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FIXTURE_DIZINI = join(DEPO, "adapters-tr", "tests", "fixtures");
const ALTIN_YOLU = join(DEPO, "gateway", "test", "kaynak", "altin", "html.json");

type Cift = [string, string];

function hataAl(islev: () => unknown): AdaptorHatasi {
  try {
    islev();
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi bekleniyordu, hata fırlatılmadı");
}

const kod = (h: AdaptorHatasi): string => `${h.sebep}/${h.ayrinti}`;

/** Sonuç ya da `AdaptorHatasi` kodu (`"<sebep>/<ayrinti>"`); başka istisna testi düşürür. */
function dene<T>(islev: () => T): { deger: T } | { hata: string } {
  try {
    return { deger: islev() };
  } catch (e) {
    if (e instanceof AdaptorHatasi) return { hata: kod(e) };
    throw e;
  }
}

const kabulHtm = (href: string): boolean => href.endsWith(".htm") || href.endsWith(".html");

// --- ALTIN KAYITLAR: Python çıktısıyla %100 eşitlik ---------------------------------------------------------------

interface AltinKayit {
  kaynak: string;
  girdi: string;
  metin?: string;
  baglantilar?: Cift[];
  baglantilar_sinirli_50?: Cift[];
  kesildi_50?: boolean;
  baglantilar_htm_1?: Cift[];
  kesildi_htm_1?: boolean;
  hata?: string;
  metin_hata?: string;
  baglantilar_hata?: string;
  baglantilar_sinirli_50_hata?: string;
  baglantilar_htm_1_hata?: string;
  /** Yalnız Python çıktısı besleme parçası boyutuna bağlı kayıtlarda: parça boyutu → Python'un o parçadaki çıktısı. */
  parca_ciktilari?: Record<string, { metin: string; baglantilar: Cift[] }>;
}

const ALTIN: AltinKayit[] = JSON.parse(readFileSync(ALTIN_YOLU, "utf-8")) as AltinKayit[];

/** Bir kaydın dört beklentisini TS çıktısıyla karşılaştırır; uyuşmayanların açıklamalarını döner (boş = eşit). `secenek`: küçük besleme parçası vb. */
function kayitKontrol(k: AltinKayit, secenek?: HtmlSecenekleri, yalnizMetinVeBaglanti = false): string[] {
  const sorunlar: string[] = [];
  const beklenenHata = (alan: "metin" | "baglantilar" | "baglantilar_sinirli_50" | "baglantilar_htm_1"): string | undefined =>
    k.hata ?? (k[`${alan}_hata` as keyof AltinKayit] as string | undefined);
  const karsilastir = (ad: string, sonuc: { deger: unknown } | { hata: string }, beklenenDeger: unknown, hata: string | undefined): void => {
    if (hata !== undefined) {
      if (!("hata" in sonuc) || sonuc.hata !== hata) sorunlar.push(`${ad}: beklenen hata ${hata}, bulunan ${JSON.stringify(sonuc).slice(0, 200)}`);
    } else if ("hata" in sonuc || JSON.stringify(sonuc.deger) !== JSON.stringify(beklenenDeger)) {
      sorunlar.push(`${ad}: beklenen ${JSON.stringify(beklenenDeger).slice(0, 200)}, bulunan ${JSON.stringify(sonuc).slice(0, 200)}`);
    }
  };
  karsilastir("metin", dene(() => htmlMetne(k.girdi, secenek)), k.metin, beklenenHata("metin"));
  karsilastir("baglantilar", dene(() => htmlBaglantilari(k.girdi, secenek)), k.baglantilar, beklenenHata("baglantilar"));
  if (!yalnizMetinVeBaglanti) {
    karsilastir(
      "baglantilar_sinirli_50",
      dene(() => {
        const s = htmlBaglantilariSinirliAyrintili(k.girdi, null, 50, secenek);
        return [s.baglantilar, s.kesildi];
      }),
      [k.baglantilar_sinirli_50, k.kesildi_50],
      beklenenHata("baglantilar_sinirli_50"),
    );
    karsilastir(
      "baglantilar_htm_1",
      dene(() => {
        const s = htmlBaglantilariSinirliAyrintili(k.girdi, kabulHtm, 1, secenek);
        return [s.baglantilar, s.kesildi];
      }),
      [k.baglantilar_htm_1, k.kesildi_htm_1],
      beklenenHata("baglantilar_htm_1"),
    );
  }
  return sorunlar;
}

function kayitlariDenetle(kayitlar: AltinKayit[], secenek?: HtmlSecenekleri, yalnizMetinVeBaglanti = false): { toplam: number; gecen: number; ozet: string } {
  let gecen = 0;
  const ozet: string[] = [];
  for (const k of kayitlar) {
    const sorunlar = kayitKontrol(k, secenek, yalnizMetinVeBaglanti);
    if (sorunlar.length === 0) {
      gecen++;
    } else if (ozet.length < 6) {
      ozet.push(`[${k.kaynak}] girdi=${JSON.stringify(k.girdi.slice(0, 120))}\n   ${sorunlar.join("\n   ")}`);
    }
  }
  return { toplam: kayitlar.length, gecen, ozet: ozet.join("\n") };
}

describe("altın kayıtlar (Python çıktısı)", () => {
  test("altın dosyası yeterince çeşitli ve boyutu sınırlı", () => {
    expect(ALTIN.length).toBeGreaterThanOrEqual(1000);
    const kaynaklar = (onek: string): number => ALTIN.filter((k) => k.kaynak.startsWith(onek)).length;
    expect(kaynaklar("html_uretec:A:")).toBeGreaterThanOrEqual(140); // tek tohumlar (seviye A) ve çift tohumlar (seviye B): 1..300; yinelenen belgeler tekilleştirilir
    expect(kaynaklar("html_uretec:B:")).toBeGreaterThanOrEqual(140);
    expect(kaynaklar("pencere:ortuk:")).toBeGreaterThan(300); // örtük kapanış / biçim kapanışı pencere taraması
    expect(kaynaklar("pencere:bicim:")).toBeGreaterThan(250);
    expect(kaynaklar("varlik:")).toBeGreaterThan(100); // karakter başvurusu kenarları
    expect(kaynaklar("bosluk:")).toBeGreaterThan(100); // Python str.isspace() kümesi + JS farklıları
    expect(kaynaklar("corba:")).toBeGreaterThan(600); // tohumlu rastgele etiket çorbası
    expect(kaynaklar("test_html_cikarici.py")).toBeGreaterThan(100);
    expect(kaynaklar("test_html_baglantilari.py")).toBeGreaterThan(10);
    expect(kaynaklar("test_kodlama.py")).toBeGreaterThanOrEqual(4);
    expect(kaynaklar("test_html_farksal")).toBeGreaterThan(80);
    expect(kaynaklar("fixture:rg/")).toBeGreaterThanOrEqual(3);
    expect(kaynaklar("fixture:mevzuat_gov/")).toBeGreaterThanOrEqual(1);
    expect(kaynaklar("fixture:bedesten/")).toBeGreaterThanOrEqual(1);
    expect(kaynaklar("html_sekilleri:")).toBeGreaterThan(100);
    expect(kaynaklar("buyuk:")).toBe(1);
    expect(statSync(ALTIN_YOLU).size).toBeLessThan(3.2 * 1024 * 1024);
  });

  test("her kayıtta metin, bağlantılar, sınırlı(50) ve süzgeçli(htm, 1) çıktı Python'la BİREBİR aynıdır (%100)", () => {
    const s = kayitlariDenetle(ALTIN);
    console.log(`altın kayıt: ${s.gecen}/${s.toplam} eşleşti (%${((100 * s.gecen) / s.toplam).toFixed(2)})`);
    expect(s.ozet).toBe("");
    expect(s.gecen).toBe(s.toplam);
  });

  test("besleme parçası boyutundan bağımsız: 1, 7, 64 ve 1000 karakterlik parçalarda da aynı (Python'da parçaya bağlı olanlar hariç; onlar aşağıda)", () => {
    const kayitlar = ALTIN.filter((k) => k.girdi.length <= 6000 && k.parca_ciktilari === undefined);
    expect(kayitlar.length).toBeGreaterThan(900);
    for (const parca of [1, 7, 64, 1000]) {
      const s = kayitlariDenetle(kayitlar, { beslemeParcasi: parca }, true);
      expect(s.ozet, `parça ${parca}`).toBe("");
      expect(s.gecen).toBe(s.toplam);
    }
  });

  test("Python'da besleme parçasına BAĞLI kayıtlar (`<!-->` ardından tamponda görünmeyen `-->`): TS aynı parça boyutlarında aynı parçaya bağlı çıktıyı üretir", () => {
    const bagli = ALTIN.filter((k) => k.parca_ciktilari !== undefined);
    expect(bagli.length).toBeGreaterThan(20);
    const uyusmayan: string[] = [];
    for (const k of bagli) {
      for (const [parca, beklenen] of Object.entries(k.parca_ciktilari ?? {})) {
        const secenek = { beslemeParcasi: Number(parca) };
        if (htmlMetne(k.girdi, secenek) !== beklenen.metin) uyusmayan.push(`${k.kaynak} parça ${parca}: metin`);
        if (JSON.stringify(htmlBaglantilari(k.girdi, secenek)) !== JSON.stringify(beklenen.baglantilar)) uyusmayan.push(`${k.kaynak} parça ${parca}: bağlantılar`);
      }
    }
    expect(uyusmayan).toEqual([]);
    // gerçekten parçaya bağlı: aynı belge farklı parçada FARKLI metin verir (Python stdlib davranışı; varsayılan parça 65 536 altına kaydedilmiştir)
    const bir = bagli.find((k) => k.kaynak.startsWith("yorum_parca:0:<!-->:2")) as AltinKayit;
    expect(htmlMetne(bir.girdi, { beslemeParcasi: 1 })).not.toBe(htmlMetne(bir.girdi, { beslemeParcasi: 1000 }));
  });

  test("büyük (64 KiB'ı aşan) birleşik belgeler besleme parçası sınırını aşar ve altınla aynıdır", () => {
    const buyukler = ALTIN.filter((k) => k.kaynak.startsWith("buyuk:"));
    expect(buyukler).toHaveLength(1);
    for (const k of buyukler) {
      expect(k.girdi.length).toBeGreaterThan(HTML_BESLEME_PARCASI);
      expect(kayitKontrol(k)).toEqual([]);
      expect(kayitKontrol(k, { beslemeParcasi: 1000 }, true)).toEqual([]);
    }
  });

  test("şekil üreteçleri Python'daki girdiyi birebir üretir (altın örnekler: n = 2000)", () => {
    const sekilKayitlari = ALTIN.filter((k) => /^html_sekilleri:(?!mesru:)/.test(k.kaynak));
    expect(sekilKayitlari.length).toBeGreaterThan(100);
    const uyusmayan: string[] = [];
    for (const k of sekilKayitlari) {
      const ad = k.kaynak.replace(/ \(\+\d+\)$/, "").slice("html_sekilleri:".length);
      const uret = SEKILLER[ad];
      if (uret === undefined) uyusmayan.push(`${ad}: TS'de yok`);
      else if (uret(2000) !== k.girdi) uyusmayan.push(`${ad}: girdi farklı`);
    }
    expect(uyusmayan).toEqual([]);
    // aynı girdiyi üreten şekiller altında tek kayıtta birleşir ("(+N)"): doğrulanan şekil sayısı toplam şekil sayısından az olabilir
    expect(new Set(sekilKayitlari.map((k) => k.kaynak.replace(/ \(\+\d+\)$/, "").slice("html_sekilleri:".length))).size).toBeGreaterThanOrEqual(
      Object.keys(SEKILLER).length - 8,
    );
  });

  test("fixture dosyaları (adapters-tr/tests/fixtures) doğrudan okunur ve altın kayıtla aynı sonucu verir", () => {
    const htmDosyalari: string[] = [];
    const gez = (dizin: string): void => {
      for (const ad of readdirSync(dizin)) {
        const yol = join(dizin, ad);
        if (statSync(yol).isDirectory()) gez(yol);
        else if (/\.html?$/.test(ad)) htmDosyalari.push(yol);
      }
    };
    gez(FIXTURE_DIZINI);
    expect(htmDosyalari.length).toBeGreaterThanOrEqual(4);
    for (const yol of htmDosyalari) {
      const goreli = yol.slice(FIXTURE_DIZINI.length + 1).replaceAll("\\", "/");
      const bayt = readFileSync(yol);
      let html: string;
      try {
        html = new TextDecoder("utf-8", { fatal: true }).decode(bayt); // UTF-8 (BOM'u atar; Python `utf-8-sig`)
      } catch {
        html = new TextDecoder("windows-1254").decode(bayt); // Python `baytlari_coz` geri dönüşü (cp1254)
      }
      const k = ALTIN.find((x) => x.kaynak.replace(/ \(\+\d+\)$/, "") === `fixture:${goreli}`);
      expect(k, `altın kayıt yok: ${goreli}`).toBeDefined();
      expect(k?.girdi === html, `fixture altın girdiyle aynı değil: ${goreli}`).toBe(true);
      expect(htmlMetne(html)).toBe(k?.metin);
      expect(htmlBaglantilari(html)).toEqual(k?.baglantilar);
    }
  });
});

describe("sabitler Python'la aynı", () => {
  const sabitler = JSON.parse(readFileSync(join(dirname(ALTIN_YOLU), "html-sabitler.json"), "utf-8")) as Record<string, unknown>;

  test.each(Object.keys(sabitler).filter((ad) => !["SAYILAR", "ORTUK_KAPANIS"].includes(ad)))("öğe kümesi %s", (ad) => {
    const ts = HTML_SABITLERI[ad as keyof typeof HTML_SABITLERI] as ReadonlySet<string>;
    expect([...ts].sort()).toEqual(sabitler[ad]);
  });

  test("örtük kapanış kuralları (ORTUK_KAPANIS)", () => {
    const beklenen = sabitler.ORTUK_KAPANIS as Record<string, Array<[string[], string[], number]>>;
    const ts: Record<string, Array<[string[], string[], number]>> = {};
    for (const [ad, kurallar] of HTML_SABITLERI.ORTUK_KAPANIS) ts[ad] = kurallar.map(([k, s, p]) => [[...k].sort(), [...s].sort(), p]);
    expect(Object.keys(ts).sort()).toEqual(Object.keys(beklenen).sort());
    expect(ts).toEqual(beklenen);
  });

  test("sayısal sabitler", () => {
    expect(sabitler.SAYILAR).toEqual({
      BICIM_PENCERESI: HTML_SABITLERI.BICIM_PENCERESI,
      ORTUK_PENCERE: HTML_SABITLERI.ORTUK_PENCERE,
      HTML_AZAMI_KARAKTER,
      HTML_BESLEME_PARCASI,
      HTML_YAPI_AZAMI_KARAKTER,
    });
  });
});

// --- Python karakter anlambilimi --------------------------------------------------------------------------------------

describe("Python str anlambilimi", () => {
  test("pyBoslukMu: Python `str.isspace()` kümesi (29 karakter; JS \\s'den farklı: U+FEFF yok, U+001C–001F ve U+0085 var)", () => {
    const beklenen = new Set([0x9, 0xa, 0xb, 0xc, 0xd, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, ...range(0x2000, 0x200a), 0x2028, 0x2029, 0x202f, 0x205f, 0x3000]);
    expect(beklenen.size).toBe(29);
    const fazla: string[] = [];
    for (let c = 0; c <= 0xffff; c++) {
      if (pyBoslukMu(c) !== beklenen.has(c)) fazla.push(c.toString(16));
    }
    expect(fazla).toEqual([]);
    expect(pyBoslukMu(0xfeff)).toBe(false);
    expect(/\s/.test("\ufeff")).toBe(true); // JS ile fark gerçek
  });

  test("kodNoktasiUzunlugu: Python len(str)", () => {
    expect(kodNoktasiUzunlugu("")).toBe(0);
    expect(kodNoktasiUzunlugu("abc")).toBe(3);
    expect(kodNoktasiUzunlugu("a😀b")).toBe(3); // vekil çifti tek karakter
    expect(kodNoktasiUzunlugu("\ud83d")).toBe(1); // yalnız yüksek vekil
    expect(kodNoktasiUzunlugu("\ude00\ud83d")).toBe(2); // ters sıra: çift değil
    expect(kodNoktasiUzunlugu("😀".repeat(1000))).toBe(1000);
  });

  test("yıldız-düzlem karakterler Python'daki gibi tek karakterdir (boyut sınırı, besleme parçası)", () => {
    const html = "<p>" + "😀".repeat(50) + "</p>";
    expect(htmlMetne(html)).toBe("😀".repeat(50));
    // 8 UTF-16 birimi = 4 kod noktası: `azamiKarakter: 4` kabul, 3 ret
    expect(htmlMetne("😀😀😀😀", { azamiKarakter: 4 })).toBe("😀😀😀😀");
    expect(kod(hataAl(() => htmlMetne("😀😀😀😀", { azamiKarakter: 3 })))).toBe("ayristirma/html_cok_buyuk");
    for (const parca of [1, 2, 3, 5, 7]) {
      expect(htmlMetne(html, { beslemeParcasi: parca })).toBe("😀".repeat(50));
      expect(htmlBaglantilari(`<a href="x">${"😀".repeat(20)}</a>`, { beslemeParcasi: parca })).toEqual([["x", "😀".repeat(20)]]);
    }
  });
});

function range(a: number, b: number): number[] {
  const r: number[] = [];
  for (let i = a; i <= b; i++) r.push(i);
  return r;
}

// --- gövde / atlanan alt ağaçlar (test_html_cikarici.py) ---------------------------------------------------------------

describe("html_metne davranışı (test_html_cikarici.py)", () => {
  const tablo = (ad: string, vakalar: Array<[string, string]>): void => {
    test.each(vakalar)(`${ad}: %j → %j`, (girdi, beklenen) => {
      expect(htmlMetne(girdi)).toBe(beklenen);
    });
  };

  tablo("gövde ve atlanan alt ağaçlar", [
    ["<html><head><title>T</title></head><body><p>m</p></body></html>", "m"],
    ["<title>t</title>x", "x"],
    ["<script>a()</script><style>b{}</style><nav>gezinti</nav><template><p>şablon</p></template>metin", "metin"],
    ["<nav>x<a href=y>l</a></nav>z", "z"],
    ["<a href=y><nav>x</nav></a>z", "z"],
    ["<noscript>a</noscript>b", "ab"],
    ["<textarea><b>x</b></textarea>y", "<b>x</b>y"],
    ["<xmp><b>x</b></xmp>y", "<b>x</b>y"],
    ["<script/>x</script>y", "y"], // HTML'de `/>` öğeyi kapatmaz: betik açık kalır
    ["<body>a</body>b</html>c", "abc"],
    ["x<body>y<body>z", "xyz"],
    ["<img alt=x>t", "t"],
    ["", ""],
    ["   ", ""],
    ["yalnız metin", "yalnız metin"],
    ["<p>kapanmamış <b>etiket", "kapanmamış etiket"],
  ]);

  tablo("yorum, işlem yönergesi, CDATA ve varlıklar", [
    ["<p>a<!-- gizli -->b</p>", "ab"],
    ["<p>a<?php x ?>b</p>", "ab"],
    ["<p>a<!doctype x>b</p>", "ab"],
    ["<svg><![CDATA[a]]></svg>b", "ab"], // yabancı içerikte CDATA bölümü metindir
    ["<p>a<![CDATA[x]]>b</p>", "ab"], // HTML'de sahte yorumdur
    ["<![CDATA[x]]>y", "y"],
    ["<?xml a?>y", "y"],
    ["<p>&copy &copy; &amp &lt &notit; &#146;</p>", "© © & < ¬it; ’"],
    ["a&#0;b", "a\ufffdb"],
    ["<p>a</br>b</p>", "a\nb"], // `</br>` bir `<br>` sayılır
    ["</p>x", "x"],
  ]);

  tablo("blok ayırıcılar ve örtük kapanışlar", [
    ["<p>a<p>b", "a\nb"],
    ["<ul><li>a<li>b</ul>", "a\nb"],
    ["<dl><dt>x<dd>y<dt>z</dl>", "x\ny\nz"],
    ["<h1>a<h2>b</h2>c", "a\nb\nc"],
    ["<p>x<div>y</div>z</p>", "x\ny\nz"],
    ["<br>a<br/>b", "a\nb"],
    ["<pre>a\nb</pre>c", "a b\nc"], // `pre` içinde de boşluklar teke iner
    ["<select><option>a<option>b</select>c", "abc"],
    ["<ruby>a<rt>b<rt>c</ruby>d", "abcd"],
    ["<span>a</span><span>b</span>", "ab"],
    ["<b>a<p>b</b>c</p>d", "a\nbc\nd"], // biçim öğesi kapanışı araya giren bloğu kapatmaz
  ]);

  tablo("tablolar, hücreler ve tablo dışı parçalar", [
    ["<table><tr><td>No</td><td>Ad</td></tr><tr><td>1</td><td>Kanun</td></tr></table>", "No Ad\n1 Kanun"],
    ["<table><tr><td>a<td>b<tr><td>c</table>", "a b\nc"],
    ["<td>a</td><td>b</td>", "ab"], // tablo dışı hücreler HTML5'te yok sayılır
    ["<tr><td>a</td></tr>b", "ab"],
    ["<td>x", "x"],
    ["x<table>y<tr><td>z</td></tr></table>w", "xy\nz\nw"], // tablo içindeki metin tablonun önüne alınır (foster parenting)
    ["<table>y<tr><td>z</td></tr></table>", "y\nz"],
    ["<table>A<table></table>B", "A\nB"], // tablo bağlamında `<table>` dış tabloyu kapatır
    ["<table>A<table><tr><td>c</table>B", "A\nc\nB"],
    ["<table><td>Turk </tr>- a) x", "- a) x\nTurk"], // `</tr>` örtük `tr`yi kapatır; tablo bağlamındaki metin tablonun önüne düşer
    ["<table><td>a<td>b<tr><td>c</table>", "a b\nc"],
  ]);

  tablo("form işaretçisi", [
    ["<form><form>x</form></form>", "x"], // kapanışı görülmemiş formda ikinci `<form>` yok sayılır
    ["<form>a<form>b</form>c</form>d", "ab\ncd"],
  ]);

  // çıplak `<` (etiket başlatmayan): metindir
  tablo("çıplak < metindir", [
    ["a < b", "a < b"],
    ["x<y", "x"],
    ["<3", "<3"],
    ["<ş", "<ş"],
    ["1 <2 ve 3> 2", "1 <2 ve 3> 2"],
    ["sonda <", "sonda <"],
    ["<<", "<<"],
    ["<>", "<>"],
    ["<<<a>b</a>", "<<b"],
    ["< p>boşluklu</p>", "< p>boşluklu"],
    ["a<b>c</b>d", "acd"],
    ["<!-- < --> x < y", "x < y"],
    ["<p>a < b &amp; c</p><p>d <e</p>", "a < b & c\nd"],
    ["<script>if (a < b) {x()}</script>metin", "metin"],
    ["<style>a<b{}</style>m", "m"],
    ["<title>t < u</title><p>m</p>", "m"],
    ["<textarea>a < b</textarea>", "a < b"],
    ['<a href="x<y">link</a>', "link"],
    ["<p title='a<b'>m</p>", "m"],
    ["<p>İ<ş</p>", "İ<ş"],
    ["<p>5 < 6 << 7 <= 8</p>", "5 < 6 << 7 <= 8"],
    ["<div><</div>", "<"],
    ["a <- b", "a <- b"],
    ["<p>x</p></", "x\n</"],
    ["<p>x</p><", "x\n<"],
    ["< /p>", "< /p>"],
    ["</ >x", "x"],
    ["<noscript>a < b</noscript>", "a < b"],
  ]);

  test.each([
    ["tek_tur", "<".repeat(400_000), "<".repeat(400_000)],
    ["bosluklu", "< ".repeat(200_000), "< ".repeat(200_000).trim()],
    ["rakamli", "<1".repeat(200_000), "<1".repeat(200_000)],
    ["bos_etiket", "<>".repeat(150_000), "<>".repeat(150_000)],
  ])("çıplak < yığınları çözülür: %s", (_ad, girdi, beklenen) => {
    expect(htmlMetne(girdi)).toBe(beklenen);
  });

  test.each(["<div>", "<dl>", "<ul>", "<pre>", "<a>", "<b></y>", "<span></y>", "<table><tr><td>", "<font>", "<div><b><i></y></z>"])(
    "çok derin iç içe yapı hata değildir: %s × 60000",
    (birim) => {
      expect(htmlMetne(birim.repeat(60_000) + "icerik").endsWith("icerik")).toBe(true);
    },
    60_000,
  );

  test("çok derin iç içe tablolar yinelemesiz düzleşir", () => {
    expect(htmlMetne("<table><tr><td>".repeat(30_000) + "x" + "</td></tr></table>".repeat(30_000))).toBe("x");
  });

  test("binlerce boş açılış ve kapanış metin üretmez", () => {
    expect(htmlMetne("<div></div>".repeat(100_000))).toBe("");
  });

  test("60 bin sayısal varlıklı belge kabul edilir", () => {
    expect(htmlMetne("<p>" + "&#146;".repeat(60_000) + "</p>")).toBe("\u2019".repeat(60_000));
  });

  test("çok sayıda yorum ve geçersiz varlık kabul edilir", () => {
    const sonuc = htmlMetne("<p>" + "<!-- c -->&#1;&bogus;".repeat(50_000) + "x</p>");
    expect(sonuc.endsWith("x")).toBe(true);
    expect(sonuc.split("&bogus;").length - 1).toBe(50_000);
  });

  test("çok öznitelikli etiket kabul edilir", () => {
    const oz = Array.from({ length: 5000 }, (_, i) => `a${i}=1`).join(" ");
    expect(htmlMetne(`<p ${oz}>metin</p>`)).toBe("metin");
  });

  test("I3: meşru büyük belgeler yanlış reddedilmez (data-URI görsel, uzun content/title, SVG yolu, etiket başlatmayan <y)", () => {
    const mesru = ALTIN.filter((k) => k.kaynak.startsWith("html_sekilleri:mesru:"));
    expect(mesru).toHaveLength(5);
    for (const k of mesru) {
      const ad = k.kaynak.replace(/ \(\+\d+\)$/, "").slice("html_sekilleri:mesru:".length);
      expect(htmlMetne(k.girdi), ad).toBe(MESRU_BEKLENEN_METIN[ad]);
    }
    const baglanti = mesru.find((k) => k.kaynak.includes("a_title_300_sozcuk"));
    expect(htmlBaglantilari((baglanti as AltinKayit).girdi)).toEqual([["/x", "bağlantı"]]);
  });
});

// --- I-A: dev sayısal karakter başvurusu -----------------------------------------------------------------------------------

describe("dev sayısal karakter başvurusu (I-A)", () => {
  const UZUN = "1".repeat(5000);
  const SIFIRLI = "0".repeat(5000);
  const vakalar: Array<[string, string, string, Cift[]]> = [
    ["0x10FFFF'i aşan başvuru U+FFFD", `<p>a&#${UZUN};b</p>`, "a\ufffdb", []],
    ["noktalı virgülsüz", `<p>a&#${UZUN}b</p>`, "a\ufffdb", []],
    ["üç başvuru", `<p>a&#${UZUN};b&#${UZUN};c&#99999999;d</p>`, "a\ufffdb\ufffdc\ufffdd", []],
    ["kaçışlı ham metin (textarea)", `<textarea>x&#${UZUN};y</textarea>`, "x\ufffdy", []],
    ["title", `<title>&#${UZUN};</title><p>m</p>`, "m", []],
    ["öznitelik değeri", `<p title="&#${UZUN};">m</p>`, "m", []],
    ["href", `<a href="&#${UZUN};">t</a>`, "t", [["\ufffd", "t"]]],
    ["href içinde varlıklar", `<a href="/x?a=&#${UZUN};&amp;b=1">t</a>`, "t", [["/x?a=\ufffd&b=1", "t"]]],
    ["tek tırnaklı href", `<a href='&#${UZUN}'>t</a>`, "t", [["\ufffd", "t"]]],
    ["script", `<script>&#${UZUN};</script>x`, "x", []],
    ["yorum", `<!-- &#${UZUN}; -->x`, "x", []],
    ["baştaki sıfırlar değeri değiştirmez (65)", `<p>&#${SIFIRLI}65;</p>`, "A", []],
    ["değer 0: U+FFFD", `<p>&#${SIFIRLI};</p>`, "\ufffd", []],
    ["onaltılı hanede sınır yok", `<p>&#x${UZUN};</p>`, "\ufffd", []],
    ["sınırın iki yanı aynı", "<p>&#" + "9".repeat(31) + ";&#" + "9".repeat(32) + ";&#" + "9".repeat(33) + ";</p>", "\ufffd\ufffd\ufffd", []],
    ["64 hane, baştaki sıfırlarla", "<p>&#0000000000000000000000000000000000000000000000000000000000000066;</p>", "B", []],
  ];
  test.each(vakalar)("%s", (_ad, html, metin, baglantilar) => {
    expect(htmlMetne(html)).toBe(metin);
    expect(htmlBaglantilari(html)).toEqual(baglantilar);
  });

  test("1000 basamaklı başvuru (int sınırından bağımsız)", () => {
    expect(htmlMetne(`<p>a&#${"7".repeat(1000)};b</p>`)).toBe("a\ufffdb");
    expect(htmlBaglantilari(`<a href="&#${"7".repeat(1000)};">t</a>`)).toEqual([["\ufffd", "t"]]);
  });

  test("sınırlı çıkarım da istisna sızdırmaz", () => {
    const html = `<p>a&#${UZUN};b</p><a href="&#${UZUN};">t</a>`;
    expect(htmlMetne(html)).toBe("a\ufffdb\nt");
    const s = htmlBaglantilariSinirliAyrintili(html, null, 1);
    expect(s).toEqual({ baglantilar: [["\ufffd", "t"]], kesildi: false });
  });
});

describe("hata sızdırmama ve iptal (I-A)", () => {
  test("beklenmeyen ayrıştırma istisnası sabit kodlu AdaptorHatasi olur; ayrıntı girdiden metin taşımaz", () => {
    for (const istisna of [new Error("GIZLI-ICERIK"), new RangeError("GIZLI-ICERIK"), new TypeError("GIZLI-ICERIK"), "GIZLI-ICERIK"]) {
      const patlar = (): boolean => {
        throw istisna;
      };
      const islevler: Array<() => unknown> = [
        () => htmlMetne("<p>x</p>", { iptal: patlar }),
        () => htmlBaglantilari("<p>x</p>", { iptal: patlar }),
        () => htmlBaglantilariSinirli("<p>x</p>", null, null, { iptal: patlar }),
        () => htmlBaglantilariSinirli('<a href="/x">y</a>', null, () => {
          throw istisna; // `kabul` süzgeci patlarsa da aynı
        }),
      ];
      for (const islev of islevler) {
        const h = hataAl(islev);
        expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "html_ayristirilamadi"]);
        expect(JSON.stringify(h) + h.message + String(h)).not.toContain("GIZLI");
        expect(h.cause).toBeUndefined();
      }
    }
  });

  test("çağıranın iptali ve `azami` doldu sinyali AdaptorHatasi'ya çevrilmez (dahili akış denetimi)", () => {
    expect(() => htmlMetne("<p>x</p>".repeat(40_000), { iptal: () => true })).toThrow(HtmlIptal);
    const s = htmlBaglantilariSinirliAyrintili('<a href="a">1</a><a href="b">2</a>', null, 1);
    expect(s.baglantilar).toEqual([["a", "1"]]);
    expect(s.kesildi).toBe(true);
  });

  test("iptal işaretçisi büyük girdide ayrıştırmayı erken keser (ilk yoklamada)", () => {
    let sayac = 0;
    const iptal = (): boolean => {
      sayac++;
      return true;
    };
    expect(() => htmlMetne("<p>x</p>".repeat(40_000), { iptal })).toThrow(HtmlIptal);
    expect(sayac).toBe(1);
    expect(() => htmlBaglantilari('<a href="x">y</a>'.repeat(40_000), { iptal })).toThrow(HtmlIptal);
  });

  test("iptal işaretçisi olmayan ya da false dönen çağrı etkilenmez", () => {
    const html = "<p>x</p>".repeat(40_000);
    const beklenen = Array.from({ length: 40_000 }, () => "x").join("\n");
    expect(htmlMetne(html, { iptal: () => false })).toBe(beklenen);
    expect(htmlMetne(html)).toBe(beklenen);
  });
});

// --- I-B: yapı sınırı ---------------------------------------------------------------------------------------------------

describe("yapı sınırı (I-B; küçültülmüş sınırlarla: X = 1000, parça = 100)", () => {
  const X = 1_000;
  const PARCA = 100;
  const KUCUK: HtmlSecenekleri = { yapiAzamiKarakter: X, beslemeParcasi: PARCA };

  const KAPANAN_YAPILAR: Record<string, (n: number) => string> = {
    baslangic_etiketi: (n) => "<a " + "x".repeat(n - 4) + ">",
    bitis_etiketi: (n) => "</a" + " ".repeat(n - 4) + ">",
    yorum: (n) => "<!--" + "x".repeat(n - 7) + "-->",
    bildirim: (n) => "<!x" + " ".repeat(n - 4) + ">",
    islem_yonergesi: (n) => "<?x" + "y".repeat(n - 4) + ">",
    cdata: (n) => "<svg><![CDATA[" + "x".repeat(n - 24) + "]]></svg>",
  };

  test.each(Object.keys(KAPANAN_YAPILAR))("sınırın altındaki tek yapı kabul edilir: %s", (ad) => {
    const girdi = "ab" + (KAPANAN_YAPILAR[ad] as (n: number) => string)(X - 200) + "cd";
    expect(htmlMetne(girdi, KUCUK).startsWith("ab")).toBe(true);
    expect(Array.isArray(htmlBaglantilari(girdi, KUCUK))).toBe(true);
  });

  test.each(Object.keys(KAPANAN_YAPILAR))("sınırı belirgin aşan tek yapı reddedilir (X + 2×parça): %s", (ad) => {
    const girdi = "ab" + (KAPANAN_YAPILAR[ad] as (n: number) => string)(X + 2 * PARCA) + "cd";
    for (const islev of [() => htmlMetne(girdi, KUCUK), () => htmlBaglantilari(girdi, KUCUK)]) {
      const h = hataAl(islev);
      expect(kod(h)).toBe("ayristirma/html_yapi_cok_buyuk");
      expect(h.cause).toBeUndefined();
      expect(h.message + JSON.stringify(h)).not.toContain("xxx"); // içerik taşımaz
    }
  });

  test.each([
    ["<a ", "etiket"],
    ["<!--", "yorum"],
  ])("kapanmayan yapı: tam sınırda kabul, bir fazlada ret (%s: %s)", (on) => {
    expect(htmlMetne("ab" + on + "x".repeat(X - on.length), KUCUK)).toBe("ab");
    expect(hataAl(() => htmlMetne("ab" + on + "x".repeat(X + 1 - on.length), KUCUK)).ayrinti).toBe("html_yapi_cok_buyuk");
  });

  test("ham metin öğeleri ve düz metin yapı sınırından muaftır", () => {
    const uzun = "x".repeat(20 * X);
    expect(htmlMetne(`<script>${uzun}</script>y`, KUCUK)).toBe("y");
    expect(htmlMetne(`<style>${uzun}</style>y`, KUCUK)).toBe("y");
    expect(htmlMetne(`<textarea>${uzun}</textarea>y`, KUCUK)).toBe(uzun + "y");
    expect(htmlMetne(`<xmp>${uzun}</xmp>y`, KUCUK)).toBe(uzun + "y");
    expect(htmlMetne(`<title>${uzun}</title>y`, KUCUK)).toBe("y"); // `title` gövde değildir
    expect(htmlMetne(`<p>${uzun}</p>`, KUCUK)).toBe(uzun);
    expect(htmlBaglantilari(`<script>${uzun}</script><a href="g">${uzun.slice(0, 50)}</a>`, KUCUK)).toEqual([["g", uzun.slice(0, 50)]]);
  });

  test.each(["&nbsp", "&notit;", "&#;", "&amp;"])("tamamlanmamış karakter başvurusu yüzünden bekleyen metni reddetmez: %s", (parca) => {
    expect(typeof htmlMetne(parca.repeat(Math.floor((20 * X) / parca.length)), KUCUK)).toBe("string");
  });

  const OGELER = ["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"];
  const YARIM_BITIS: Record<string, (e: string, x: number) => string> = {
    bitis_bosluk: (e, x) => `<${e}></${e}` + " ".repeat(3 * x), // `>` yok
    bitis_oznitelikli: (e, x) => `<${e}></${e} ` + "a/".repeat(2 * x) + ">x", // `>` en sonda
    metin_sonra_bitis: (e, x) => `<${e}>` + "x".repeat(5 * x) + `</${e} ` + "a/".repeat(2 * x) + ">x",
  };
  const matris: Array<[string, string]> = [];
  for (const e of [...OGELER, "plaintext"]) for (const v of Object.keys(YARIM_BITIS)) matris.push([e, v]);

  test.each(matris)("ham metin öğesinde yarım bitiş etiketi yapı sınırıyla reddedilir: %s / %s (plaintext olağan öğedir)", (oge, v) => {
    const girdi = (YARIM_BITIS[v] as (e: string, x: number) => string)(oge, X);
    for (const islev of [() => htmlMetne(girdi, KUCUK), () => htmlBaglantilari(girdi, KUCUK)]) {
      expect(kod(hataAl(islev))).toBe("ayristirma/html_yapi_cok_buyuk");
    }
  });

  test.each(OGELER)("ham metin öğesinde bekleyen metin muaf, olağan kapanış etiketi normaldir: %s", (oge) => {
    const uzun = "x".repeat(20 * X);
    htmlMetne(`<${oge}>${uzun}`, KUCUK); // kapanmayan
    htmlMetne(`<${oge}>` + "<b>x</b>".repeat(3 * X), KUCUK); // `<` ile başlayan içerik (şablon betiği): metindir, yapı değil
    const sonuc = htmlMetne(`<p>a</p><${oge}>${uzun}</${oge}>b`, KUCUK); // reddedilmez
    expect(sonuc.startsWith("a") && sonuc.endsWith("b")).toBe(true);
    expect(htmlMetne(`<${oge}>${uzun}</${oge} >b`, KUCUK).endsWith("b")).toBe(true); // kapanış etiketinde ayırıcı: kısa, tamamlanır
    htmlMetne(`<${oge}>${uzun}</${oge}\t\n a=1 b=2>b`, KUCUK); // öznitelikli ama kısa kapanış
  });

  test("bekleyen metnin arkasındaki yapı parça büyümesiyle pencereye girmez (verilen parça ≤ X)", () => {
    const verilenler: number[] = [];
    const metin = "&nbsp".repeat(4 * X).slice(0, 4 * X);
    const h = hataAl(() => htmlMetne(metin + "<a " + "b/".repeat(3 * X) + ">x</a>", { ...KUCUK, besleIzle: (u) => verilenler.push(u) }));
    expect(h.ayrinti).toBe("html_yapi_cok_buyuk");
    expect(Math.max(...verilenler)).toBeLessThanOrEqual(X);
  });

  test("sınır sonrasında normal içerik etkilenmez (sınır YAPI başınadır, belge toplamı için değil)", () => {
    const girdi = "<p x=1>a</p><!-- yorum --><p>b</p>".repeat(400);
    expect(girdi.length).toBeGreaterThan(10 * X);
    expect(htmlMetne(girdi, KUCUK)).toBe(Array.from({ length: 400 }, () => "a\nb").join("\n"));
  });

  test("gerçek sınırlarda (1 MiB) meşru büyük belgeler kabul edilir", () => {
    expect(HTML_YAPI_AZAMI_KARAKTER).toBe(1_048_576);
    expect(HTML_BESLEME_PARCASI).toBe(65_536);
    for (const k of ALTIN.filter((x) => x.kaynak.startsWith("html_sekilleri:mesru:"))) {
      const ad = k.kaynak.replace(/ \(\+\d+\)$/, "").slice("html_sekilleri:mesru:".length);
      expect(htmlMetne(k.girdi), ad).toBe(MESRU_BEKLENEN_METIN[ad]);
    }
    // tek etiket olarak ≈ 300 KB (parçadan uzun, sınırdan kısa): kabul
    expect(htmlMetne('<p>a</p><img alt="' + "q".repeat(300_000) + '"><p>b</p>')).toBe("a\nb");
  });

  test("tek devasa etiket gerçek sınırlarda reddedilir (1 MiB + 2 parça)", () => {
    const n = HTML_YAPI_AZAMI_KARAKTER + 2 * HTML_BESLEME_PARCASI + 10;
    expect(kod(hataAl(() => htmlMetne("<p>a</p><a " + "x".repeat(n) + ">b")))).toBe("ayristirma/html_yapi_cok_buyuk");
    expect(kod(hataAl(() => htmlBaglantilari("<a " + "b/".repeat(n / 2) + ">x</a>")))).toBe("ayristirma/html_yapi_cok_buyuk");
  });
});

// --- besleme parçası denkliği ---------------------------------------------------------------------------------------------

describe("çıktı besleme parçası boyutundan bağımsızdır", () => {
  const BELGELER = [
    "<table><td>Turk </tr>- a) x",
    "<table>- a)<td>Turk</table>x",
    "<table>A<table><tr><td>c</table>B",
    "<table> a <td>b</td>\n  c </table>",
    "<p>a&amp;b &lt;i&gt; &#x41;&#66; &copy &notit; &amp x &nbsp;y</p>",
    "<a href='x?a=1&amp;b=2&copy=3'>l&nbsp;m<b>n</b></a><a href=\"y\">z</a>",
    "<!--c--><p>x<!-- y --></p><?pi z?><!doctype a>t",
    "<script>a<b</script>t<style>x{}</style><nav>g</nav>u<textarea>&amp;<b></textarea>",
    "<svg><![CDATA[a]]></svg>b<p>c<![CDATA[d]]>e",
    "x<y z</p><p>&#" + "1".repeat(40) + ";&#0000000065;&#x110000;&#99999999999;",
    "<ul><li>bir<li>iki<ul><li>iç</ul></ul><dl><dt>t<dd>d</dl><ruby>a<rt>b<rp>c</ruby>",
    "<b><p>x</b>y</p><div><font color=red>a</div>b",
    "<title>t</title><body>g<body>h<frameset>f",
    "a<",
    "<a",
    '<a href="x',
    "<<<>>><</>x",
    "<p>" + "kelime &amp; ".repeat(50) + "</p>",
  ];
  const mesruBelgeler = (): string[] => ALTIN.filter((k) => k.kaynak.startsWith("html_sekilleri:mesru:")).map((k) => k.girdi);

  test.each([1, 2, 3, 5, 7, 64, 1000])("parça = %i", (parca) => {
    for (const belge of [...BELGELER, ...mesruBelgeler()]) {
      const beklenen = [htmlMetne(belge), htmlBaglantilari(belge)];
      expect([htmlMetne(belge, { beslemeParcasi: parca }), htmlBaglantilari(belge, { beslemeParcasi: parca })], belge.slice(0, 40)).toEqual(beklenen);
    }
  });
});

// --- boyut tavanı ------------------------------------------------------------------------------------------------------------

describe("boyut tavanı (HTML_AZAMI_KARAKTER)", () => {
  test("belgelenmiş değerler", () => {
    expect(HTML_AZAMI_KARAKTER).toBe(8_000_000);
    expect(HTML_AZAMI_KARAKTER).toBeLessThan(20 * 1024 * 1024); // kaynak yanıtı sınırının (GOVDE_AZAMI_BAYT) altında
  });

  test("tam değerde geçer, bir fazlada reddedilir (küçültülmüş tavan)", () => {
    const s = { azamiKarakter: 1_000 };
    expect(htmlMetne("x".repeat(1_000), s)).toBe("x".repeat(1_000));
    const h = hataAl(() => htmlMetne("x".repeat(1_001), s));
    expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "html_cok_buyuk"]);
  });

  test.each(["metne", "baglantilar", "baglantilar_sinirli"])("her girişte uygulanır: %s", (giris) => {
    const s = { azamiKarakter: 1_000 };
    const islev = (html: string): unknown =>
      giris === "metne" ? htmlMetne(html, s) : giris === "baglantilar" ? htmlBaglantilari(html, s) : htmlBaglantilariSinirli(html, 5, null, s);
    islev("<a href='x'>y</a>" + "x".repeat(900));
    const h = hataAl(() => islev("<a href='x'>y</a>" + "x".repeat(984))); // tam 1001 karakter
    expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "html_cok_buyuk"]);
  });

  test("gerçek tavan: 8 000 000 kabul, 8 000 001 ret; ayrıntı girdiden metin taşımaz", () => {
    expect(htmlMetne("x".repeat(HTML_AZAMI_KARAKTER))).toBe("x".repeat(HTML_AZAMI_KARAKTER));
    const h = hataAl(() => htmlMetne("x".repeat(HTML_AZAMI_KARAKTER + 1)));
    expect(kod(h)).toBe("ayristirma/html_cok_buyuk");
    const gizli = hataAl(() => htmlMetne("GIZLI-BELGE-METNI".repeat(700_000) + "<p>".repeat(1_000_000)));
    expect(JSON.stringify(gizli) + gizli.message + String(gizli)).not.toContain("GIZLI");
  });

  test("tavan KOD NOKTASI sayar: 8 000 002 UTF-16 birimi ama 4 000 001 karakter kabul edilir", () => {
    const html = "😀".repeat(4_000_001);
    expect(html.length).toBeGreaterThan(HTML_AZAMI_KARAKTER);
    expect(htmlMetne(html)).toBe(html);
    expect(kod(hataAl(() => htmlMetne("😀".repeat(8_000_001))))).toBe("ayristirma/html_cok_buyuk");
  });
});

// --- bağlantı çıkarımı (test_html_cikarici.py + test_html_baglantilari.py) ----------------------------------------------------

describe("htmlBaglantilari", () => {
  test("bağlantı metni ayrı metin düğümlerini boşlukla birleştirir", () => {
    expect(htmlBaglantilari('<a href="x">a<!--c-->b</a>')).toEqual([["x", "a b"]]);
    expect(htmlBaglantilari('<a href="x">a<b>b</b>c</a>')).toEqual([["x", "a b c"]]);
    expect(htmlBaglantilari('<a href="x">a&amp;b</a>')).toEqual([["x", "a&b"]]); // ardışık veri parçaları tek düğümdür
  });

  test.each([
    ["?q=1&copy=2", "?q=1&copy=2"], // noktalı virgülsüz eski ad + `=`: çözülmez
    ["?q=1&copy;=2", "?q=1©=2"], // noktalı virgüllü ad her zaman çözülür
    ["?q=1&copyx", "?q=1&copyx"], // + ASCII harf: çözülmez
    ["?q=1&copy-x", "?q=1©-x"], // + harf/rakam/`=` olmayan: çözülür
    ["a.htm?x=1&amp;y=2", "a.htm?x=1&y=2"],
    ["a&#x2f;b", "a/b"],
    ["&amp", "&"], // değerin sonu harf/rakam/`=` değildir: çözülür
    ["&ampx", "&ampx"],
  ])("href özniteliğinde karakter başvuruları HTML5 kuralına göre çözülür: %s", (href, beklenen) => {
    expect(htmlBaglantilari(`<a href="${href}">x</a>`)).toEqual([[beklenen, "x"]]);
  });

  test("bağlantı metni içinde eşleşmeyen kapanış etiketleri yok sayılır", () => {
    expect(htmlBaglantilari('<a href="x">a</b></div>b</a>')).toEqual([["x", "ab"]]); // eşsiz kapanışlar düğüm yaratmaz: metin düğümleri birleşir
    expect(htmlBaglantilari('<a href="x">a</p>b</a>')).toEqual([["x", "a b"]]); // eşsiz `</p>` boş bir `<p></p>` yaratır: düğümleri böler
  });

  test("script, style ve template içindeki bağlantılar görünmez", () => {
    const html = '<template><a href="t">t</a></template><script>var s = "<a href=gizli>";</script><a href="g">g</a>';
    expect(htmlBaglantilari(html)).toEqual([["g", "g"]]);
  });

  test("nav içindeki bağlantı htmlBaglantilari'nda görünür (nav yalnız htmlMetne'de atlanır)", () => {
    expect(htmlBaglantilari('<nav><a href="n">n</a></nav><a href="g">g</a>')).toEqual([
      ["n", "n"],
      ["g", "g"],
    ]);
  });

  test("href ve metin belge sırasıyla çıkar", () => {
    const html = '<ul><li><a href="a.htm">Bir</a></li><li><a href="b.pdf">İki <b>kalın</b></a></li></ul><p><a href="c.htm"><img src="x.gif"></a></p>';
    expect(htmlBaglantilari(html)).toEqual([
      ["a.htm", "Bir"],
      ["b.pdf", "İki kalın"],
      ["c.htm", ""],
    ]);
  });

  test("boşluklar teke iner, href kırpılır", () => {
    expect(htmlBaglantilari('<a href="  x.htm \n"> çok \t\n boşluk\u00a0\u00a0var </a>')).toEqual([["x.htm", "çok boşluk var"]]);
  });

  test.each(["<a>href yok</a>", "<a href>değersiz</a>", '<a href="">boş</a>', '<a href="   ">boşluk</a>', '<a name="x" id="y">çapa</a>', "", "yalnız metin"])(
    "href olmayan ya da boş bağlantılar atlanır: %j",
    (html) => {
      expect(htmlBaglantilari(html)).toEqual([]);
    },
  );

  test("betik, stil ve yorum içindeki etiketler bağlantı değildir", () => {
    const html =
      "<script>var a = '<a href=\"gizli.htm\">x</a>';</script><style>a::before{content:'<a href=s.htm>'}</style>" +
      '<!-- <a href="yorum.htm">y</a> --><a href="gercek.htm">Gerçek</a>';
    expect(htmlBaglantilari(html)).toEqual([["gercek.htm", "Gerçek"]]);
  });

  test("büyük/küçük harf duyarsız etiket ve öznitelik, varlıklar çözülür", () => {
    expect(htmlBaglantilari('<A HREF="a.htm?x=1&amp;y=2">A &amp; B &lt;C&gt;</A>')).toEqual([["a.htm?x=1&y=2", "A & B <C>"]]);
  });

  test("bozuk HTML çökmez", () => {
    expect(htmlBaglantilari('<a href="a.htm">kapanmayan <b>etiket')).toEqual([["a.htm", "kapanmayan etiket"]]);
    expect(htmlBaglantilari('<a href="a.htm"><a href="b.htm">iç içe</a></a>')).toEqual([
      ["a.htm", ""],
      ["b.htm", "iç içe"],
    ]);
  });

  test("etiket başlatmayan küçüktür işareti düz metindir", () => {
    expect(htmlBaglantilari('1 < 2 ve <5 <a href="a.htm">x</a>')).toEqual([["a.htm", "x"]]);
  });

  test("çok derin HTML hata değildir; çok sayıda çıplak < doğrusaldır", () => {
    expect(htmlBaglantilari("<div>".repeat(200_000) + '<a href="a.htm">x</a>')).toEqual([["a.htm", "x"]]);
    const bas = performance.now();
    expect(htmlBaglantilari("<".repeat(400_000) + '<a href="a.htm">x</a>')).toEqual([["a.htm", "x"]]);
    expect(performance.now() - bas).toBeLessThan(5_000);
  });

  test("aşırı büyük HTML ayrıştırma hatası", () => {
    const h = hataAl(() => htmlBaglantilari("<div>".repeat(300) + '<a href="a.htm">x</a>', { azamiKarakter: 1_000 }));
    expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "html_cok_buyuk"]);
  });
});

describe("sınırlı çıkarım: süzgeç ve üst sınır", () => {
  const baglantilar = (n: number, onek = "k"): string => Array.from({ length: n }, (_, i) => `<a href="${onek}${i + 1}.htm">Bağlantı ${i + 1}</a>`).join("");

  test("sınırsız çağrı htmlBaglantilari ile aynı", () => {
    const html = '<a href=" a.htm ">Bir</a><a>yok</a><a href="b.htm">İki <b>x</b></a>';
    const s = htmlBaglantilariSinirliAyrintili(html);
    expect(s).toEqual({ baglantilar: htmlBaglantilari(html), kesildi: false });
    expect(s.baglantilar).toEqual([
      ["a.htm", "Bir"],
      ["b.htm", "İki x"],
    ]);
    expect(htmlBaglantilariSinirli(html, null)).toEqual(s.baglantilar);
  });

  test("kabul süzgeci href üzerinde ve yalnız kabul edilenin metni alınır", () => {
    const gorulen: string[] = [];
    const kabul = (href: string): boolean => {
      gorulen.push(href);
      return href.endsWith(".pdf");
    };
    const html = '<a href="a.htm">A</a><a href="b.pdf">B</a><a href=" c.pdf ">C</a><a>href yok</a>';
    const s = htmlBaglantilariSinirliAyrintili(html, kabul);
    expect(s).toEqual({
      baglantilar: [
        ["b.pdf", "B"],
        ["c.pdf", "C"],
      ],
      kesildi: false,
    });
    expect(gorulen).toEqual(["a.htm", "b.pdf", "c.pdf"]); // süzgece kırpılmış href gelir; hrefsiz `<a>` süzgece gitmez
  });

  test.each([
    [5, 10, 5, false],
    [5, 5, 5, false],
    [6, 5, 5, true],
    [50, 5, 5, true],
    [3, 0, 0, true],
    [0, 0, 0, false],
  ])("azami ve kesildi bayrağı: toplam %i, azami %i → %i bağlantı, kesildi=%s", (toplam, azami, beklenenSayi, kesildi) => {
    const s = htmlBaglantilariSinirliAyrintili(baglantilar(toplam), null, azami);
    expect([s.baglantilar.length, s.kesildi]).toEqual([beklenenSayi, kesildi]);
    expect(s.baglantilar.map(([h]) => h)).toEqual(Array.from({ length: beklenenSayi }, (_, i) => `k${i + 1}.htm`)); // ilk `azami` bağlantı, belge sırasıyla
  });

  test("tavan aşılınca gerisine bakılmaz, süzgeç yeniden çağrılmaz", () => {
    let cagrilar = 0;
    const s = htmlBaglantilariSinirliAyrintili(baglantilar(1000), () => {
      cagrilar++;
      return true;
    }, 3);
    expect(s.baglantilar).toHaveLength(3);
    expect(s.kesildi).toBe(true);
    expect(cagrilar).toBe(4); // 3 alınan + tavanı aştığını gösteren 1
  });

  test("tavan yalnız kabul edilenleri sayar", () => {
    const html = Array.from({ length: 200 }, (_, i) => `<a href="x${i + 1}.htm">x</a>` + ((i + 1) % 10 === 0 ? `<a href="y${i + 1}.pdf">y</a>` : "")).join("");
    const pdf = (h: string): boolean => h.endsWith(".pdf");
    let s = htmlBaglantilariSinirliAyrintili(html, pdf, 20);
    expect([s.baglantilar.length, s.kesildi]).toEqual([20, false]); // 20 pdf tam sığar
    s = htmlBaglantilariSinirliAyrintili(html, pdf, 19);
    expect([s.baglantilar.length, s.kesildi]).toEqual([19, true]);
  });

  test("büyük sayfada liste tavanla sınırlı kalır", () => {
    const bas = performance.now();
    const s = htmlBaglantilariSinirliAyrintili(baglantilar(50_000), null, 2000);
    expect(s.baglantilar).toHaveLength(2000);
    expect(s.kesildi).toBe(true);
    expect(performance.now() - bas).toBeLessThan(5_000);
  });

  test("boyut sınırı yine uygulanır", () => {
    const h = hataAl(() => htmlBaglantilariSinirli("<div>".repeat(300) + '<a href="a.htm">x</a>', 5, null, { azamiKarakter: 1_000 }));
    expect(h.ayrinti).toBe("html_cok_buyuk");
  });

  test("görev arayüzü: htmlBaglantilariSinirli(html, azami) yalnız listeyi döner", () => {
    expect(htmlBaglantilariSinirli(baglantilar(5), 3)).toEqual([
      ["k1.htm", "Bağlantı 1"],
      ["k2.htm", "Bağlantı 2"],
      ["k3.htm", "Bağlantı 3"],
    ]);
  });
});

// --- bağlantı satırları (yalnız TS; liste sayfaları) ---------------------------------------------------------------------------

describe("htmlBaglantiSatirlari", () => {
  const pdf = (href: string): boolean => href.endsWith(".pdf");

  test("görünmez yönerge karakterleri iki metne de girmez", () => {
    expect(htmlBaglantiSatirlari('<p>12.12.2026&#xE0049; &#x202E;Sayı</p><a href="1.pdf">Mil&#xE0041;lî &#x2066; i&#x307;ş</a>', pdf)).toEqual([{ href: "1.pdf", metin: "Millî i\u0307ş", onceki: "12.12.2026 Sayı" }]);
  });

  test("onceki_metin_kabul_edilen_baglantidan_sonra_baslar", () => {
    const html =
      '<p>Baş <a href="/giris">Giriş</a></p><p>Birinci <a href="1.pdf">Bir</a> kuyruk</p>' + // reddedilen bağlantının metni `onceki`de kalır
      '<p>İkinci <a href="ara.htm">ara</a> not <a href="2.pdf"><b>İki</b></a></p><p>son</p>';
    expect(htmlBaglantiSatirlari(html, pdf)).toEqual([
      { href: "1.pdf", metin: "Bir", onceki: "Baş Giriş Birinci" },
      { href: "2.pdf", metin: "İki", onceki: "kuyruk İkinci ara not" },
    ]);
  });

  test("satır içi biçim öğesi ve yorum sayıyı bölmez; başka her öğe sınırı boşluktur", () => {
    expect(htmlBaglantiSatirlari('<p>37<b>4</b><!-- x --> <span>Say</span>ılı</p><a href="a.pdf">3<strong>7</strong>3</a>', pdf)).toEqual([{ href: "a.pdf", metin: "373", onceki: "374 Sayılı" }]);
    expect(htmlBaglantiSatirlari('<td>1</td><div>2</div>3<br>4<img src="x">5<option>6</option>7</p>8<a href="r">9</a>0<a href="a.pdf">x</a>', pdf)[0]!.onceki).toBe("1 2 3 4 5 6 7 8 9 0");
    expect(htmlBaglantiSatirlari('<table><tr><td>1</td><td>2</td></tr><tr><td>3<td>4</table><a href="a.pdf">x</a>', pdf)[0]!.onceki).toBe("1 2 3 4");
  });

  test("betik, stil ve şablon metni alınmaz; menü, form ve varlıklar alınır", () => {
    const html =
      '<head><title>Başlık</title><style>p{}</style></head><script>var a = "gizli";</script><template>şablon <a href="s.pdf">s</a></template>' +
      '<nav>menü</nav><form><label>Tarih</label><input value="gizli"></form>A&nbsp;&amp;\n\t B <a href="a.pdf">x<script>gizli</script></a>';
    expect(htmlBaglantiSatirlari(html, pdf)).toEqual([{ href: "a.pdf", metin: "x", onceki: "Başlık menü Tarih A & B" }]);
  });

  test("href süzgece kırpılmış ve varlıkları çözülmüş gelir; boş, değersiz ve hrefsiz bağlantı gelmez", () => {
    const gorulen: string[] = [];
    const s = htmlBaglantiSatirlari('<a>1</a><a href>2</a><a href="  ">3</a><a href=" /K?a=1&amp;b=ş ç.pdf ">4</a>', (href) => {
      gorulen.push(href);
      return true;
    });
    expect(gorulen).toEqual(["/K?a=1&b=ş ç.pdf"]);
    expect(s).toEqual([{ href: "/K?a=1&b=ş ç.pdf", metin: "4", onceki: "1 2 3" }]);
  });

  test("kapanmayan ve iç içe bağlantılar", () => {
    expect(htmlBaglantiSatirlari('a <a href="1.pdf">b <a href="2.pdf">c</a> d <a href="3.pdf">e', pdf)).toEqual([
      { href: "1.pdf", metin: "b", onceki: "a" },
      { href: "2.pdf", metin: "c", onceki: "" },
      { href: "3.pdf", metin: "e", onceki: "d" },
    ]);
    expect(htmlBaglantiSatirlari("", pdf)).toEqual([]);
  });

  test("metin ve sınır parça boyutundan bağımsızdır; boyut sınırı uygulanır", () => {
    const html = "<p>Karar <i>No</i>: 5 &amp; 6</p><a href=1.pdf>Bir</a><td>iki</td>".repeat(20);
    const beklenen = htmlBaglantiSatirlari(html, pdf);
    expect(beklenen).toHaveLength(20);
    for (const beslemeParcasi of [1, 7, 64]) expect(htmlBaglantiSatirlari(html, pdf, { beslemeParcasi })).toEqual(beklenen);
    expect(hataAl(() => htmlBaglantiSatirlari(html, pdf, { azamiKarakter: 100 })).ayrinti).toBe("html_cok_buyuk");
  });

  test.each<[string, string]>([
    ["çıplak küçüktür", "<"],
    ["kısa sözcükler", "a "],
    ["kısa öğeler", "<b>1</b><td>"],
    ["reddedilen bağlantılar", '<a href="r">1</a>'],
    ["kabul edilen bağlantılar", '<a href="1.pdf">1</a>'],
  ])("en büyük sayfada doğrusal: %s", (_ad, birim) => {
    const sure = (n: number): number => {
      const html = birim.repeat(Math.floor(n / birim.length));
      const bas = performance.now();
      htmlBaglantiSatirlari(html, pdf);
      return performance.now() - bas;
    };
    const kucuk = sure(HTML_AZAMI_KARAKTER / 4);
    const buyuk = sure(HTML_AZAMI_KARAKTER);
    expect(buyuk).toBeLessThan(25_000);
    if (kucuk >= 150) expect(buyuk / kucuk).toBeLessThan(8); // doğrusal ≈ 4, karesel ≈ 16
  }, 60_000);
});

// --- test_kodlama.py (HTML kısmı) -------------------------------------------------------------------------------------------

describe("html_metne (test_kodlama.py)", () => {
  test("script, style, nav atılır", () => {
    const html =
      "<html><head><title>Başlık</title><style>p{color:red}</style></head><body>" +
      "<nav><a href='/'>Ana sayfa</a><nav>iç</nav></nav>" +
      "<script>var gizli = 1;</script><p>Madde 1</p><script>x</script></body></html>";
    const metin = htmlMetne(html);
    expect(metin).toBe("Madde 1");
    for (const atilan of ["gizli", "color", "Ana sayfa", "iç"]) expect(metin).not.toContain(atilan);
  });

  test("blok öğeler satır sonu, satır içi öğeler bitişik", () => {
    expect(htmlMetne("<div>bir<b>kalın</b>iki</div><p>üç<br>dört</p><ul><li>a</li><li>b</li></ul><h1>Başlık</h1>sonra")).toBe("birkalıniki\nüç\ndört\na\nb\nBaşlık\nsonra");
  });

  test("boşluklar teke iner", () => {
    expect(htmlMetne("<p>  çok \t\n  boşluk\u00a0\u00a0var   </p>\n\n\n<p>ikinci</p><div> </div><div></div>")).toBe("çok boşluk var\nikinci");
  });

  test("tablo satırları ayrı, hücreler aynı satırda", () => {
    expect(htmlMetne("<table><tr><td>No</td><td>Ad</td></tr><tr><td>1</td><td>Kanun</td></tr></table>")).toBe("No Ad\n1 Kanun");
  });

  test("varlıklar çözülür ve yorumlar atılır", () => {
    expect(htmlMetne("<p>a &amp; b &lt; c &nbsp;d</p><!-- gizli yorum -->")).toBe("a & b < c d");
  });

  test("boş ve parça girdi", () => {
    expect(htmlMetne("")).toBe("");
    expect(htmlMetne("   ")).toBe("");
    expect(htmlMetne("yalnız metin")).toBe("yalnız metin");
    expect(htmlMetne("<p>kapanmamış <b>etiket")).toBe("kapanmamış etiket");
  });

  test("çok derin iç içe yapı özyineleme sınırına takılmaz", () => {
    const derinlik = 5000;
    expect(htmlMetne("<div>".repeat(derinlik) + "ic" + "</div>".repeat(derinlik)).trim()).toBe("ic");
  });
});

// --- doğrusallık (test_html_dogrusal.py'nin büyüme testleri; bellek ölçümleri hariç) ----------------------------------------------------

// Python testi her şekli AYRI alt süreçte iki boyutta ölçer ve (a) süre oranı ≤ ORAN_SINIRI (girdi 4 katına çıkınca; doğrusal ≈ 4, ikinci dereceden ≈ 16),
// (b) büyük boyutta mutlak süre ≤ MUTLAK_SURE_SN, (c) yapı sınırı kuralı (bkz. `yapiSonucuDenetle`) arar. Bellek ölçümü (işletim sistemi tepe RSS, Windows Job Object)
// Node testinde yoktur: atlanmıştır (Workers/DO bellek ve CPU sınırı Task 0 ölçümündedir).
describe("doğrusallık (büyüme testleri)", () => {
  const KIB = 1024;
  const MIB = 1024 * 1024;
  const CEKIRDEK_BOYUTLARI: [number, number] = [1 * MIB, 4 * MIB];
  const GENIS_BOYUTLARI: [number, number] = [256 * KIB, 1 * MIB];
  const TAVAN_N = HTML_AZAMI_KARAKTER - 100;
  const ORAN_SINIRI = 6.0;
  const ALT_SURE_SN = 0.15;
  const MUTLAK_SURE_SN = 25.0;
  const YAPI_HATASI = "ayristirma/html_yapi_cok_buyuk";
  const YAPI_KESIN_KABUL = Math.floor(HTML_YAPI_AZAMI_KARAKTER / 2);
  const YAPI_KESIN_RET = HTML_YAPI_AZAMI_KARAKTER + 2 * HTML_BESLEME_PARCASI;
  const ZAMAN_ASIMI = 180_000;

  interface Olcum {
    uzunluk: number;
    saniye: number;
    hata: string | null;
  }

  function olc(ad: string, n: number, kip: "metin" | "baglanti" = "metin"): Olcum {
    const html = (SEKILLER[ad] as (n: number) => string)(n);
    const uzunluk = kodNoktasiUzunlugu(html);
    const bas = performance.now();
    let hata: string | null = null;
    try {
      if (kip === "metin") htmlMetne(html);
      else htmlBaglantilari(html);
    } catch (e) {
      if (!(e instanceof AdaptorHatasi)) throw e;
      hata = kod(e);
    }
    return { uzunluk, saniye: (performance.now() - bas) / 1000, hata };
  }

  function yapiSonucuDenetle(ad: string, o: Olcum): void {
    const asar = YAPI_SINIRINI_ASAR.has(ad);
    if (o.hata === null) {
      expect(asar && o.uzunluk > YAPI_KESIN_RET, `${ad}: ${o.uzunluk} karakterlik tek yapı reddedilmeliydi (yapı sınırı çalışmıyor)`).toBe(false);
      return;
    }
    expect(asar && o.hata === YAPI_HATASI, `${ad}: beklenmeyen ayrıştırma hatası ${o.hata} (${o.uzunluk} karakter)`).toBe(true);
    expect(o.uzunluk > YAPI_KESIN_KABUL, `${ad}: ${o.uzunluk} karakter YANLIŞLIKLA reddedildi (sınır yapı başına ${HTML_YAPI_AZAMI_KARAKTER})`).toBe(true);
  }

  const oranGecer = (kucuk: Olcum, buyuk: Olcum): boolean => buyuk.saniye / kucuk.saniye <= ORAN_SINIRI;

  function denetle(ad: string, boyutlar: [number, number], kip: "metin" | "baglanti" = "metin"): void {
    let [kucuk, buyuk] = [olc(ad, boyutlar[0], kip), olc(ad, boyutlar[1], kip)];
    expect(buyuk.uzunluk, "şekil iki boyutta yeterince büyümedi").toBeGreaterThanOrEqual(3.5 * kucuk.uzunluk);
    for (const o of [kucuk, buyuk]) yapiSonucuDenetle(ad, o);
    expect(buyuk.saniye, `${ad}: ${buyuk.uzunluk} karakter ${buyuk.saniye.toFixed(1)} sn (sınır ${MUTLAK_SURE_SN})`).toBeLessThanOrEqual(MUTLAK_SURE_SN);
    if (kucuk.hata === null && buyuk.hata === null && kucuk.saniye >= ALT_SURE_SN && !oranGecer(kucuk, buyuk)) {
      // gürültü: tek başına bir kez yeniden ölç; kalıcı doğrusal dışılık ikisinde de görünür
      [kucuk, buyuk] = [olc(ad, boyutlar[0], kip), olc(ad, boyutlar[1], kip)];
      if (kucuk.hata === null && buyuk.hata === null && kucuk.saniye >= ALT_SURE_SN) {
        expect(
          oranGecer(kucuk, buyuk),
          `${ad}: doğrusal değil: ${kucuk.uzunluk} karakter ${kucuk.saniye.toFixed(2)} sn, ${buyuk.uzunluk} karakter ${buyuk.saniye.toFixed(2)} sn (oran ${(buyuk.saniye / kucuk.saniye).toFixed(1)}; yinelenen ölçümde de)`,
        ).toBe(true);
      }
    }
  }

  test("şekil kayıt defteri tutarlı", () => {
    const hepsi = new Set(Object.keys(SEKILLER));
    expect(CEKIRDEK.every((a) => hepsi.has(a))).toBe(true);
    expect(CEKIRDEK.some((a) => GENIS.includes(a))).toBe(false);
    expect([...YAPI_SINIRINI_ASAR].every((a) => hepsi.has(a))).toBe(true);
    expect(YAPI_SINIRINI_ASAR.size).toBe(62);
    expect(TAVAN_EN_KOTU_SEKILLER).toHaveLength(5);
    expect(TAVAN_EN_KOTU_SEKILLER.every((a) => hepsi.has(a))).toBe(true);
    // tek yapılı (`tek_*`) şekillerin hepsi yapı sınırına takılan ailededir
    expect(Object.keys(SEKILLER).filter((a) => a.startsWith("tek_")).every((a) => YAPI_SINIRINI_ASAR.has(a))).toBe(true);
    expect(["c1_p_b_oznitelikli", "c1_rt", "c1_optgroup", "c1_tablo_b"].every((a) => CEKIRDEK.includes(a))).toBe(true);
  });

  test.each(CEKIRDEK)("çekirdek şekil htmlMetne için doğrusal: %s (1 MiB → 4 MiB)", (ad) => {
    denetle(ad, CEKIRDEK_BOYUTLARI);
  }, ZAMAN_ASIMI);

  test.each(GENIS)("geniş şekil htmlMetne için doğrusal: %s (256 KiB → 1 MiB)", (ad) => {
    denetle(ad, GENIS_BOYUTLARI);
  }, ZAMAN_ASIMI);

  test.each([
    "c1_p_a_href",
    "c1_td_a_href",
    "c1_p_b_oznitelikli",
    "c1_rt",
    "hata_ciplak_kucuktur",
    "hata_kapanmayan_yorum",
    "oznitelik_href_cok_oznitelikli_a",
    "oznitelik_href_varliklari",
    "gizleyici_yorum_tirnakli_gt",
    "yigin_a",
    "olagan_baglantilar",
  ])("htmlBaglantilari de doğrusal: %s", (ad) => {
    denetle(ad, CEKIRDEK.includes(ad) ? CEKIRDEK_BOYUTLARI : GENIS_BOYUTLARI, "baglanti");
  }, ZAMAN_ASIMI);

  // inceleme C1: eski (lexbor) ayrıştırıcıda 40 KB'lık `<p><b x=i>t` × 3000 girdisi 1,65 GB RSS ve 6 sn; `<rt>` × 65 536 (256 KiB) 17,5 sn sürüyordu.
  test.each([
    ["c1_p_b_oznitelikli", 40_000, 1.0],
    ["c1_li_b_oznitelikli", 40_000, 1.0],
    ["c1_p_font_renk", 40_000, 1.0],
    ["c1_tablo_b", 40_000, 1.0],
    ["c1_rt", 256 * KIB, 3.0],
    ["c1_optgroup", 512 * KIB, 3.0],
  ])("inceleme C1 ölçülen boyutlar hızlıdır: %s (%i karakter ≤ %f sn)", (ad, n, sureSn) => {
    const o = olc(ad, n);
    expect(o.hata).toBeNull();
    expect(o.saniye, `${ad}: ${o.uzunluk} karakter ${o.saniye.toFixed(2)} sn`).toBeLessThanOrEqual(sureSn);
  }, ZAMAN_ASIMI);

  test("tavan büyüklüğünde en yavaş kabul edilen şekil (çıplak <, 8 MB) hizmet sınırının altında biter", () => {
    const o = olc("hata_ciplak_kucuktur", HTML_AZAMI_KARAKTER);
    expect(o.hata).toBeNull();
    expect(o.saniye, `${o.saniye.toFixed(1)} sn`).toBeLessThan(40.0);
  }, ZAMAN_ASIMI);

  test.each(TAVAN_EN_KOTU_SEKILLER)("tavanda en kötü beş şekil bir saniyelik sürede html_yapi_cok_buyuk ile reddedilir: %s", (ad) => {
    const o = olc(ad, TAVAN_N);
    expect(o.hata, `${ad}: tavanda tek yapı reddedilmedi`).toBe(YAPI_HATASI);
    expect(o.saniye, `${ad}: ret ${o.saniye.toFixed(1)} sn sürdü`).toBeLessThanOrEqual(10.0);
  }, ZAMAN_ASIMI);

  const HAM_METIN_VAKALARI: Array<[string, boolean]> = [];
  for (const e of HAM_METIN_OGELERI) {
    for (const v of Object.keys(HAM_METIN_VARYANTLARI)) {
      if (e === "plaintext" && v === "etiketli_icerik") continue; // olağan HTML (ham metinle ilgisiz)
      HAM_METIN_VAKALARI.push([`ham_metin_${e}_${v}`, HAM_METIN_RET_VARYANTLARI.has(v)]);
    }
  }

  test.each(HAM_METIN_VAKALARI)("ham metin öğeleri tavanda yapı sınırı ve süre: %s (ret=%s)", (ad, ret) => {
    expect(HAM_METIN_SEKILLERI[ad]).toBeDefined();
    const o = olc(ad, TAVAN_N);
    if (ret) expect(o.hata, `${ad}: tavanda tek bitiş etiketi reddedilmedi: ${o.hata}`).toBe(YAPI_HATASI);
    else expect(o.hata, `${ad}: meşru ham metin YANLIŞLIKLA reddedildi: ${o.hata}`).toBeNull();
    expect(o.saniye, `${ad}: ${o.saniye.toFixed(1)} sn`).toBeLessThanOrEqual(ret ? 10.0 : MUTLAK_SURE_SN);
  }, ZAMAN_ASIMI);

  test("bekleyen metin sonra dev etiket tavanda reddedilir", () => {
    const o = olc("bekleyen_metin_sonra_dev_etiket", TAVAN_N);
    expect(o.hata).toBe(YAPI_HATASI);
  }, ZAMAN_ASIMI);
});
