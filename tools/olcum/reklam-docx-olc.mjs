// Elde duran bir Reklam Kurulu bülteninin ölçüsü. Bülten kişi adı taşır: çıktı YALNIZ sayıdır (`<ölçü> <sayı>…`), hatada bir de hata kodu; addan, taraftan, cümleden hiçbir şey yazılmaz.
//
//   node tools/olcum/reklam-docx-olc.mjs <dosya> <bülten numarası>
//
// Kapının kendi kodunu (`belgeMetni`, `docxOku`, `reklamBulteni`) koşar. Ağa çıkmaz, dosya yazmaz; derleme `gateway/node_modules`teki esbuild ile bellekte yapılır.
//
//   numara                   1 istenen bülten, 0 numara okunamadı, -1 başka bülten (`okunan_numara` satırları okunanlardır; öbür sayılar numaraya bakılmadan ölçülür)
//   *_ms_ilk, *_ms_en_kisa   ilk koşu ve üç koşunun en kısası; bu makinenin süresidir, Worker'ın değil
//   buyuk_resim              büyük resim ve büyük eden küme sayısı; ilk 50'sinin yeri ayrı satırdadır (0'dan büyükse kapı kararların metnini vermez; `gomulu_belge` de öyle)
//   buyuk_yer <en cm> <boy cm> <sayfada kapladığı %> <karar>   tek resim; en ve boyda 0: okunamadı, bütün sayfa sayıldı
//   kume_yer <resim sayısı> <toplam kapladıkları %> <karar>    aralarında az yazı olan küçük resimler
//     <karar>: resimden önce başlamış karar sayısı; 0: ilk karardan önce (antet, kapak), 3: üçüncü kararın içinde ya da hemen ardında
//   *_maskesi, acik_adres_*  kapının vereceği metinde sayılır: maske sayısı, cadde/sokak/bulvar adresi başlayan satır sayısı (kalıp `tools/kabul/kurum_kabul.py` `_SOKAK`)
//   resimsiz_*               büyük resim ya da gömülü belge varsa kapı kararların metnini vermez; bunlar resim sayılmasa ne verileceğini söyler
//
// Çıkış kodu: 0 belge açıldı, numara doğru, karar bulundu; 1 değil; 2 yanlış kullanım ya da dosya yok.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KOSU = 3;
const EMU_CM = 360_000;
const METIN_YOK = "metni verilmedi, bültene bakın";
const ACIK_ADRES = /(?<![A-ZÇĞİÖŞÜÂÎÛa-zçğıöşüâîû0-9])(?:[A-ZÇĞİÖŞÜÂÎÛ0-9][\p{L}\p{N}_.]*\s{1,3}){1,3}(?:[Cc]adde(?:si)?|CADDE(?:Sİ)?|[Ss]oka(?:k|ğı)|SOKA(?:K|ĞI)|[Bb]ulvarı?|BULVARI?|(?:C(?:ad|AD|d)|S(?:ok|OK|k|K)|B(?:lv|LV|ulv|ULV))\.)/gu;

function dur(soz) {
  process.stderr.write(`${soz}\n`);
  process.exit(2);
}

const [dosya, sayi, ...fazla] = process.argv.slice(2);
if (dosya === undefined || !/^[1-9][0-9]{0,2}$/.test(sayi ?? "") || fazla.length > 0) dur("kullanım: node tools/olcum/reklam-docx-olc.mjs <dosya> <bülten numarası>");
let bayt;
try {
  bayt = new Uint8Array(readFileSync(dosya));
} catch (e) {
  dur(`dosya okunamadı: ${e.code}`);
}

const gateway = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "gateway");
const paket = join(gateway, "package.json");
const { outputFiles } = await createRequire(paket)("esbuild").build({
  stdin: {
    contents: `export { belgeMetni } from "./belge-metni"; export { bultenBolumleri } from "./bulten"; export { docxOku } from "./docx"; export { govdeEksikMi } from "../govde-resim"; export { AdaptorHatasi } from "./hata"; export * from "./reklam-bulteni";`,
    resolveDir: join(gateway, "src", "kaynak"),
    loader: "ts",
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  absWorkingDir: gateway,
  logLevel: "error",
  banner: { js: `import { createRequire as __cr } from "node:module"; const require = __cr(${JSON.stringify(paket)});` },
});
const kapi = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

// Buradan sonrası belgeyi görür: ne kapının günlüğü ne bir hata iletisi yazılır.
for (const ad of ["log", "info", "debug", "warn", "error"]) console[ad] = () => undefined;
globalThis.fetch = () => Promise.reject(new Error("bu betik ağa çıkmaz"));

function yaz(ad, ...degerler) {
  if (!degerler.every(Number.isFinite)) throw new TypeError("sayı değil");
  process.stdout.write(`${[ad, ...degerler].join(" ")}\n`);
}
const onda = (n) => Math.round(n * 10) / 10;
/** Hatanın yalnız kodu; kod biçiminde olmayan (belgeden söz taşıyabilecek) hata adsız yazılır. */
function hataYaz(e) {
  const kod = e instanceof kapi.AdaptorHatasi ? [e.sebep, e.ayrinti].filter(Boolean).join("/") : "";
  process.stdout.write(`hata ${/^[a-z_]+(?:\/[a-z_]+)?$/.test(kod) ? kod : "beklenmeyen"}\n`);
  process.exitCode = 1;
}
async function sureli(ad, is) {
  const sureler = [];
  let sonuc;
  for (let i = 0; i < KOSU; i++) {
    const bas = performance.now();
    sonuc = await is();
    sureler.push(performance.now() - bas);
  }
  yaz(`${ad}_ms_ilk`, Math.round(sureler[0]));
  yaz(`${ad}_ms_en_kisa`, Math.round(Math.min(...sureler)));
  return sonuc;
}
const adet = (metin, aranan) => metin.split(aranan).length - 1;

function bultenYaz(on, metin) {
  const kararlar = kapi.bultenBolumleri(metin).filter((b) => b.baslik !== kapi.NUMARA_DOGRULANMADI);
  yaz(`${on}karar`, kararlar.length);
  yaz(`${on}dosya_numarali_karar`, kararlar.filter((b) => /^[0-9]{4}\/[0-9]+/.test(b.baslik)).length);
  yaz(`${on}tarafi_okunamayan_karar`, kararlar.filter((b) => b.baslik.endsWith(" · tarafı okunamadı")).length);
  yaz(`${on}metni_verilmeyen_karar`, kararlar.filter((b) => b.govde === METIN_YOK).length);
  yaz(`${on}taraf_maskesi`, adet(metin, kapi.TARAF));
  yaz(`${on}gercek_kisi_maskesi`, adet(metin, kapi.GERCEK_KISI));
  yaz(`${on}hesap_maskesi`, adet(metin, kapi.HESAP));
  yaz(`${on}acik_adres_satiri`, new Set([...metin.matchAll(ACIK_ADRES)].map((e) => adet(metin.slice(0, e.index), "\n"))).size);
}

/** `metin`de başlamış karar sayısı. */
function kararSayisi(metin) {
  try {
    return kapi.bultenBolumleri(kapi.reklamBulteni(metin, { sayi: null, eksik: true })).length;
  } catch {
    return 0; // karar_siniri_yok
  }
}

function yerYaz({ adet, pay, en, boy, yer }, metin) {
  const son = [onda(100 * pay), kararSayisi(metin.slice(0, yer))];
  if (adet > 1) yaz("kume_yer", adet, ...son);
  else yaz("buyuk_yer", onda((en || 0) / EMU_CM), onda((boy || 0) / EMU_CM), ...son);
}

/** Bülten başka bir numara taşıyorsa hangileri: numara denetimi karar işlenmeden yapılır, baştaki metin yeter. */
function okunanNumaralar(metin) {
  const bas = metin.slice(0, 20_000);
  return Array.from({ length: 999 }, (_, i) => i + 1).filter((n) => {
    try {
      kapi.reklamBulteni(bas, { sayi: String(n), eksik: true });
      return true;
    } catch (e) {
      return e.ayrinti !== "kimlik_uyusmazligi";
    }
  });
}

async function olc() {
  yaz("dosya_bayt", bayt.length);
  let metin;
  let eksik;
  let hata;
  try {
    [metin, eksik] = await sureli("okuma", async () => {
      const uyarilar = [];
      const { metin } = await kapi.belgeMetni(bayt, uyarilar, true);
      return [metin, kapi.govdeEksikMi({ uyarilar })];
    });
  } catch (e) {
    hata = e;
  }
  yaz("acildi", Number(metin !== undefined));
  if (metin !== undefined) {
    yaz("metin_karakter", metin.length);
    yaz("metin_satir", metin.split("\n").length);
  }
  const resim = await kapi.docxOku(bayt).catch(() => null);
  yaz("docx", Number(resim !== null));
  if (resim !== null) {
    yaz("resim", resim.resim);
    yaz("buyuk_resim", resim.buyukResim);
    yaz("gomulu_belge", resim.gomulu);
    for (const y of resim.yerler) yerYaz(y, metin ?? "");
  }
  if (metin === undefined) return hataYaz(hata);

  let istenen = sayi;
  const bol = () => kapi.reklamBulteni(metin, { sayi: istenen, eksik });
  let verilen;
  try {
    verilen = await sureli("bolme", bol);
    const dogrulandi = !kapi.bultenBolumleri(verilen).some((b) => b.baslik === kapi.NUMARA_DOGRULANMADI);
    yaz("numara", Number(dogrulandi));
    if (!dogrulandi) process.exitCode = 1;
  } catch (e) {
    hataYaz(e);
    if (e.ayrinti !== "kimlik_uyusmazligi") return;
    yaz("numara", -1);
    for (const n of okunanNumaralar(metin)) yaz("okunan_numara", n);
    istenen = null;
    verilen = await sureli("bolme", bol);
  }
  bultenYaz("", verilen);
  if (eksik) bultenYaz("resimsiz_", kapi.reklamBulteni(metin, { sayi: istenen, eksik: false }));
}
await olc().catch(hataYaz);
