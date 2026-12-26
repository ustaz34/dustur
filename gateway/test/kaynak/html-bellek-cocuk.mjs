// HTML çıkarıcısının BELLEK kapısının alt süreci (test/kaynak/html-bellek.test.ts başlatır; elle de çalışır).
//
// Kullanım: node --max-old-space-size=<MB> test/kaynak/html-bellek-cocuk.mjs <paket.mjs> <belge>
//   <paket.mjs>: `src/kaynak/html.ts`'in esbuild paketi (`html-bellek.test.ts` üretir; elle: `npx esbuild src/kaynak/html.ts --bundle --platform=node
//   --format=esm --outfile=/tmp/html.mjs`).
//   <belge>: aşağıdaki `BELGELER` adlarından biri.
//
// Neden ayrı süreç: Workers izolatı 128 MB'tır ve V8 bellek yetersizliği (OOM) YAKALANAMAZ; kapı, belgeyi `--max-old-space-size=96` (128 MB'a karşı pay)
// altında ayrıştırır ve süreç çökerse (çıkış kodu ≠ 0) başarısız olur. Çıktının DOĞRULUĞU da burada denetlenir ama bellek-nötr biçimde (beklenen çıktı
// ayrıca kurulmaz; satır satır `startsWith`), böylece doğrulama ölçümü şişirmez.
//
// Çıktı (tek satır JSON): { ad, girdi, cikti, dogru, sn, maxRssMB }. Çıkış kodu: 0 = ayrıştırıldı (doğruluk `dogru` alanında), ≠ 0 = çöktü/hata.

import { pathToFileURL } from "node:url";

const HTML_AZAMI_KARAKTER = 8_000_000;

/** `html`yi tam `uzunluk` karaktere tamamlar (sonu boşlukla doldurulur: kapanmış belgede sondaki boşluk çıktıyı değiştirmez). */
function bosluklaTamamla(html, uzunluk) {
  return html.length >= uzunluk ? html : html + " ".repeat(uzunluk - html.length);
}

/** `metin === (satir + "\n").repeat(n - 1) + satir` (bellek-nötr). */
function satirTekrariMi(metin, satir, n) {
  let konum = 0;
  for (let i = 0; i < n; i++) {
    if (!metin.startsWith(satir, konum)) return false;
    konum += satir.length;
    if (i < n - 1) {
      if (metin.charCodeAt(konum) !== 10) return false;
      konum++;
    }
  }
  return konum === metin.length;
}

/** `metin` yalnız `kod` karakterinden oluşuyor ve `uzunluk` uzunlukta (bellek-nötr). */
function yalnizKarakterMi(metin, kod, uzunluk) {
  if (metin.length !== uzunluk) return false;
  for (let i = 0; i < metin.length; i++) if (metin.charCodeAt(i) !== kod) return false;
  return true;
}

const PARAGRAF = "<p>Madde 12 - (1) Bu Kanun hükümleri, şirketin yönetim kurulunca &amp; genel kurulca alınan ğüşiöç kararlar hakkında uygulanır.</p>\n";
const PARAGRAF_SATIRI = "Madde 12 - (1) Bu Kanun hükümleri, şirketin yönetim kurulunca & genel kurulca alınan ğüşiöç kararlar hakkında uygulanır.";
const TABLO = "<table><tr><td>Madde 12</td><td>Açıklama ğüşiöç hükmü</td></tr></table>";
const SATIR_ESI = "<tr><td>Madde 12</td><td>Açıklama ğüşiöç hükmü</td></tr>";
const TABLO_SATIRI = "Madde 12 Açıklama ğüşiöç hükmü";

/** Her belge: `uret()` girdiyi, `calistir(modul, html)` ayrıştırmayı yapıp `{ cikti, dogru }` döner (`dogru`: bellek-nötr doğrulama). */
const BELGELER = {
  // GEREKEN BELGELER (8 000 000 karakterlik Türkçe paragraf belgesi ve 3 MB'lık tablo belgesi): kapının asıl sınadığı olağan yük.
  turkce_paragraf_8m: {
    uret: () => bosluklaTamamla(PARAGRAF.repeat(Math.floor(HTML_AZAMI_KARAKTER / PARAGRAF.length)), HTML_AZAMI_KARAKTER),
    calistir: (m, html) => {
      const metin = m.htmlMetne(html);
      return { cikti: metin.length, dogru: satirTekrariMi(metin, PARAGRAF_SATIRI, Math.floor(HTML_AZAMI_KARAKTER / PARAGRAF.length)) };
    },
  },
  turkce_tablo_3m: {
    uret: () => bosluklaTamamla(TABLO.repeat(Math.floor(3_000_000 / TABLO.length)), 3_000_000),
    calistir: (m, html) => {
      const metin = m.htmlMetne(html);
      return { cikti: metin.length, dogru: satirTekrariMi(metin, TABLO_SATIRI, Math.floor(3_000_000 / TABLO.length)) };
    },
  },
  // Tek büyük tablo (her satır bir çıktı satırı): tablo yer tutucusu tek, parça sayısı büyük.
  tek_tablo_3m: {
    uret: () => {
      const n = Math.floor((3_000_000 - "<table><tbody></tbody></table>".length) / SATIR_ESI.length);
      return `<table><tbody>${SATIR_ESI.repeat(n)}</tbody></table>`;
    },
    calistir: (m, html) => {
      const metin = m.htmlMetne(html);
      const n = Math.floor((3_000_000 - "<table><tbody></tbody></table>".length) / SATIR_ESI.length);
      return { cikti: metin.length, dogru: satirTekrariMi(metin, TABLO_SATIRI, n) };
    },
  },
  // KÖTÜ NİYETLİ / UÇ BELGELER: parça başına bir `handleData` olayı (etiket başlatmayan `<`) ve uzun tek satır.
  ciplak_8m: {
    uret: () => "<".repeat(HTML_AZAMI_KARAKTER),
    calistir: (m, html) => {
      const metin = m.htmlMetne(html);
      return { cikti: metin.length, dogru: yalnizKarakterMi(metin, 0x3c, HTML_AZAMI_KARAKTER) };
    },
  },
  // Tablo bağlamında 8 milyon parça: `bekleyen` listesi (yer, bir sonraki olayda belirlenir).
  tablo_bekleyen_8m: {
    uret: () => "<table>" + "<".repeat(HTML_AZAMI_KARAKTER - "<table>".length),
    calistir: (m, html) => {
      const metin = m.htmlMetne(html);
      return { cikti: metin.length, dogru: yalnizKarakterMi(metin, 0x3c, HTML_AZAMI_KARAKTER - "<table>".length) };
    },
  },
  // Tek bağlantının metni 8 milyon parçadan oluşur (bağlantı metni parçaları).
  baglanti_tek_8m: {
    uret: () => '<a href="/x">' + "<".repeat(HTML_AZAMI_KARAKTER - '<a href="/x">'.length - "</a>".length) + "</a>",
    calistir: (m, html) => {
      const sonuc = m.htmlBaglantilari(html);
      const k = HTML_AZAMI_KARAKTER - '<a href="/x">'.length - "</a>".length;
      const dogru = sonuc.length === 1 && sonuc[0][0] === "/x" && yalnizKarakterMi(sonuc[0][1], 0x3c, k);
      return { cikti: sonuc.length === 1 ? sonuc[0][1].length : -1, dogru };
    },
  },
};

const [paket, ad] = process.argv.slice(2);
if (!paket || !BELGELER[ad]) {
  console.error(`kullanım: node html-bellek-cocuk.mjs <paket.mjs> <${Object.keys(BELGELER).join("|")}>`);
  process.exit(2);
}
const modul = await import(pathToFileURL(paket).href);
const html = BELGELER[ad].uret();
const t0 = performance.now();
const { cikti, dogru } = BELGELER[ad].calistir(modul, html);
const sn = (performance.now() - t0) / 1000;
console.log(JSON.stringify({ ad, girdi: html.length, cikti, dogru, sn: +sn.toFixed(2), maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024) }));

