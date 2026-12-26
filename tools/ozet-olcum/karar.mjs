// Karar iskeletinin ölçümü (B1): kaç kararda hüküm özeti var, özet bir hüküm fiili taşıyor mu, künyeden (alt mahkemenin hükmünden) alınmış mı, "İncelenen karar" satırı hangi dairelerde
// geliyor, 1 MB metinde süre ne?
// Kara kutudur: yalnız `derinlikUygula(…, "skeleton")` çıktısına bakar ve denetim kalıpları modülünkilerden bağımsızdır; eski bir sürüm de `--src` ile ölçülebilir.
// Yalnız sayı yazar; karar metni yazdırmaz.
//
//   node tools/ozet-olcum/karar.mjs [--durum <dizin>] [--src <gateway/src>] [--taban <eski gateway/src>] [--suresiz]
import { parseArgs } from "node:util";

import { DURUM, GATEWAY_SRC, aymKararlari, kararlar, kucult, modul, ortanca, yuzde } from "./lib.mjs";

const { values: arg } = parseArgs({ options: { durum: { type: "string", default: DURUM }, src: { type: "string", default: GATEWAY_SRC }, taban: { type: "string" }, suresiz: { type: "boolean", default: false } } });

const kunye = (tarih) => ({
  tip: "karar", kaynak: "olcum", kimlik: "olcum:1", tur: "olcum", mahkeme: "Mahkeme", daire: null, esas_no: "2020/1", karar_no: "2021/1", karar_tarihi: tarih, resmi_link: null, tr_uri: null,
});
const iskelet = (m, metin, tarih = null) => m.derinlikUygula({ kunye: kunye(tarih), mime: "text/plain", metin, ham_sha256: "0".repeat(64), ham_b64: null, uyarilar: [] }, "skeleton").metin;

// --- bağımsız denetimler ------------------------------------------------------------------------------------------------

/**
 * Hüküm fiili: yönelme hâlinde adlaşmış fiil ("bozulmasına", "reddine", "yer olmadığına", "tevdiine") ya da "kabulü/reddi ile". Künyedeki "Mahkûmiyet" ya da "Davanın kabulü" değildir.
 * Modülün sözlüğünden bağımsızdır; tanınmayan fiil ölçüyü düşürür, yükseltmez.
 */
const FIIL =
  /\p{L}m[ae]s[ıi]na(?!\p{L})|\p{L}mesine(?!\p{L})|(?:redd|kabul|iptal|iade|fesh|tasdik|tahsil|tescil|terkin|taksim|beraat|mahk[uû]miyet|tahliye|men|tevdi|tesp?[iı]t|tesb[iı]t|ihya|iflas|devam|görevsizliğ|yetkisizliğ)\p{L}{0,6}n[ae](?!\p{L})|(?:olma|olun|edil|kalma|düş|bulunma|gerek|yapıl|veril)\p{L}{0,8}(?:ğına|ğine)(?!\p{L})|olduğuna|olduklarına|(?:kabulü|reddi|iptali)\sile(?!\p{L})|(?:onan|bozul)ması$/u;

/** Künye satırları: metnin başında, gövde başlamadan önceki `ANAHTAR : değer` satırları. */
const ANAHTAR =
  /^\s*(?:"?içtihat metni"?\s*)?(?:hüküm(?:ler)?|karar|suç(?:lar)?|suç tarihi|tebliğname[^:]{0,40}|temyiz ?eden(?:ler)?|mahkemesi?|inceleme konusu[^:]{0,40}|dava(?:cı|lı)?(?:lar)?|dava türü|sanık(?:lar)?|katılan(?:lar)?|müdahil|itiraz[^:]{0,40}|istem[^:]{0,40}|başvuru[^:]{0,40}|vekil(?:i|leri)?)\s*:\s*(?=\S)/u;
/** Alt mahkemenin hükmünü ya da suçu taşıyan anahtarlar: özet bunların değeriyle başlıyorsa künyeden alınmıştır (mahkeme ya da kanun adıyla başlaması olağandır). */
const HUKUM_ANAHTARI = /^\s*(?:"?içtihat metni"?\s*)?(?:hüküm|karar|suç|tebliğname)/u;
const GOVDE = /g\s?e\s?r\s?e\s?ğ\s?i\s{1,3}(?:d\s?ü\s?ş\s?ü\s?n|g\s?ö\s?r\s?ü\s?ş|k\s?o\s?n\s?u\s?ş)|türk milleti adına|incelen(?:di|erek)|\n\s*(?:i|ı|1)\s?[.)-]\s/u;
const duz = (s) => s.replace(/\s+/g, " ").trim();
/** Künye bölümünün sonu ve hüküm taşıyan satırlarının değerleri. */
function kunyeOku(k) {
  const bas = k.slice(0, 6000);
  const sinir = GOVDE.exec(bas)?.index ?? bas.length;
  const c = { son: 0, degerler: [] };
  for (let i = 0; i < sinir; ) {
    const nl = bas.indexOf("\n", i);
    const bit = nl < 0 ? bas.length : nl;
    const m = ANAHTAR.exec(bas.slice(i, bit));
    if (m !== null) {
      c.son = bit;
      if (HUKUM_ANAHTARI.test(m[0])) c.degerler.push(duz(bas.slice(i + m[0].length, bit)));
    }
    i = bit + 1;
  }
  return c;
}

/** Özet künyeden mi alınmış: künyedeki hükmün (suçun, tebliğnamenin) değeriyle başlıyor ya da bir parçası yalnız künyede geçiyor. */
function kunyedenMi(ozet, k) {
  const { son, degerler } = kunyeOku(k);
  if (son === 0) return false;
  const o = duz(kucult(ozet));
  if (degerler.some((x) => x.length >= 4 && o.startsWith(x.slice(0, 40)))) return true;
  const [bas, govde] = [duz(k.slice(0, son)), duz(k.slice(son))];
  return o.split(/…|; /).map(duz).filter((x) => x.length >= 8).some((x) => bas.includes(x.slice(0, 60)) && !govde.includes(x.slice(0, 60)));
}

/** Yargıtay kararının daire türü ("5. Hukuk Dairesi", "Ceza Genel Kurulu"): alt mahkemenin hükmünü ceza künyesi taşır, hukuk künyesi çoğunlukla taşımaz. */
function daireTuru(metin) {
  const m = /\d{1,2}\s?\.? ?(hukuk|ceza) dairesi|(hukuk|ceza) genel kurulu/u.exec(kucult(metin.slice(0, 600)).replace(/\s+/g, " "));
  return m === null ? "belirsiz" : m[1] !== undefined ? `${m[1]} dairesi` : `${m[2]} genel kurulu`;
}

function say(m, liste, turlu) {
  const s = { karar: liste.length, ozetli: 0, fiilli: 0, kunyeden: 0, karsiOy: 0, enUzunOzet: 0, enUzunIskelet: 0, incelenen: new Map() };
  for (const { metin, tarih } of liste) {
    const c = iskelet(m, metin, tarih);
    const tur = turlu ? daireTuru(metin) : "";
    const [n, hepsi] = s.incelenen.get(tur) ?? [0, 0];
    s.incelenen.set(tur, [n + (/^İncelenen karar: /m.test(c) ? 1 : 0), hepsi + 1]);
    s.enUzunIskelet = Math.max(s.enUzunIskelet, Math.ceil(c.length / 3.5));
    if (/^Karşı oy var$/m.test(c)) s.karsiOy++;
    const ozet = /^Hüküm özeti: (.*)$/m.exec(c)?.[1];
    if (ozet === undefined || ozet.startsWith("metinden çıkarılamadı")) continue;
    s.ozetli++;
    s.enUzunOzet = Math.max(s.enUzunOzet, ozet.length);
    if (FIIL.test(kucult(ozet))) s.fiilli++;
    if (kunyedenMi(ozet, kucult(metin))) s.kunyeden++;
  }
  return s;
}

// --- koşu ---------------------------------------------------------------------------------------------------------------

const yeni = await modul(arg.src, "derinlik.ts");
const taban = arg.taban === undefined ? null : await modul(arg.taban, "derinlik.ts");
const kaynaklar = kararlar(arg.durum);
const aym = aymKararlari(arg.durum);
if (aym.length > 0) kaynaklar.set("aym", aym);

for (const [ad, m] of [["taban", taban], ["ölçülen", yeni]]) {
  if (m === null) continue;
  console.log(`\n== ${ad}`);
  for (const [kaynak, liste] of kaynaklar) {
    const s = say(m, liste, kaynak === "yargitay");
    console.log(
      `${kaynak.padEnd(9)} karar ${String(s.karar).padStart(6)} | özetli ${String(s.ozetli).padStart(6)} ${yuzde(s.ozetli, s.karar).padStart(8)} | özetli ve hüküm fiilli ${String(s.fiilli).padStart(6)} ${yuzde(s.fiilli, s.karar).padStart(8)}` +
        ` | künyeden ${String(s.kunyeden).padStart(5)} | karşı oy imi ${String(s.karsiOy).padStart(5)} | en uzun özet ${s.enUzunOzet} karakter, iskelet ${s.enUzunIskelet} token`,
    );
    for (const [tur, [n, hepsi]] of [...s.incelenen].sort((a, b) => b[1][1] - a[1][1])) if (n > 0 || tur !== "") console.log(`${"".padEnd(9)} "İncelenen karar" ${tur.padEnd(20)} ${String(n).padStart(6)} / ${String(hepsi).padStart(6)} ${yuzde(n, hepsi).padStart(8)}`);
  }
}

if (!arg.suresiz) {
  const MB = 1_000_000;
  const KAPANIS = "\nSONUÇ: Yukarıda açıklanan nedenlerle hükmün BOZULMASINA, 12.03.2015 gününde oybirliğiyle karar verildi.\n";
  const doldur = (p) => p.repeat(Math.ceil(MB / p.length)).slice(0, MB);
  let gercek = "";
  let kapanisli = "";
  for (const { metin } of kaynaklar.get("yargitay") ?? []) {
    if (gercek.length > MB) break;
    gercek += `${metin.replace(/karar verildi/g, "karar verilmişti")}\n`;
    kapanisli += `${metin}\n`;
  }
  /** Kötü niyetli girdiler: aynı söz 1 MB boyunca, çoğu tek satırda. */
  const KOTU = ["a", "1", "karar verildi ", ".", ". A", '"', "reddine, ", "davanın REDDİNE; ", "iptale yönelik ", "ması yolundaki ", "\n", "1-\n", "KARAR\n", "İLK\nİNCELEME VE\n", "i\u0307", "\nkarşı oy ", "karşı görüş ", "karşıoy", "A ve ", "(", "1))", "dosya", "vekaletücret", "açıklanan ", "13.01.2015 ", "HÜKÜM : reddine\n", " ", "masına ", "… "];
  const girdiler = [["gerçek karar metni", gercek.slice(0, MB) + KAPANIS], ["gerçek metin, çok kapanış", kapanisli.slice(0, MB) + KAPANIS], ...KOTU.map((p) => [`tekrar ${JSON.stringify(p)}`, doldur(p) + KAPANIS])];
  for (const m of [taban, yeni]) for (let i = 0; m !== null && i < 4; i++) iskelet(m, girdiler[0][1]); // ısınma
  console.log("\n== süre: 1 MB metinde iskelet (ms, 7 koşunun ortancası)");
  let enKotu = 0;
  let enKotuArtis = 0;
  for (const [ad, metin] of girdiler) {
    const y = ortanca(() => iskelet(yeni, metin));
    const t = taban === null ? null : ortanca(() => iskelet(taban, metin));
    enKotu = Math.max(enKotu, y);
    enKotuArtis = Math.max(enKotuArtis, y - (t ?? 0));
    console.log(`${ad.padEnd(34)} ${y.toFixed(1).padStart(7)}${t === null ? "" : `   taban ${t.toFixed(1).padStart(7)}   artış ${(y - t).toFixed(1).padStart(7)}`}`);
  }
  console.log(`en yavaş ${enKotu.toFixed(1)} ms${taban === null ? "" : `, en büyük artış ${enKotuArtis.toFixed(1)} ms`}`);
}
