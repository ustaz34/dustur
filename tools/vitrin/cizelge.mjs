// Tanıtım filminin TEK zaman çizelgesi. Sahne (`sahne.mjs`) hareketi, ses (`ses.mjs`) efektleri, denetim (`film.test.mjs`) yazıların süresini buradan okur;
// ikinci bir zaman listesi yoktur. Bir hareketin sesi varsa yanında yazılıdır: hareket kayarsa ses de kayar.
//
// Zaman saniyedir. Vuruş 96/dk (0,625 sn); sahne dönümleri vuruşa oturur. Hareket anları kareye yuvarlanır ki damganın karesi ile sesi ayrılmasın.

export const EN = 1920, BOY = 1080, FPS = 30;
export const VURUS = 60 / 96;
export const SURE = 81;
export const KARE_SAYISI = Math.round(SURE * FPS);

const kareye = (t) => Math.round(t * FPS) / FPS;
const vurus = (n) => kareye(n * VURUS);

// ---------------------------------------------------------------- yumuşatma eğrileri
/** CSS'teki cubic-bezier ile aynı eğri; x'ten y'yi ikiye bölerek bulur (yakınsaması girdiden bağımsız, hep aynı sonuç). */
export function bezier(x1, y1, x2, y2) {
  const b = (a, c, s) => 3 * a * s * (1 - s) ** 2 + 3 * c * s * s * (1 - s) + s ** 3;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let a = 0, z = 1;
    for (let i = 0; i < 40; i++) { const o = (a + z) / 2; if (b(x1, x2, o) < p) a = o; else z = o; }
    return b(y1, y2, (a + z) / 2);
  };
}
/** Düşen cildin rafa değdiği an (hareket süresinin oranı): sesi buraya konur. */
export const DEGME = 0.66;
export const EGRI = {
  dogru: (p) => p,
  yumusak: bezier(0.45, 0, 0.2, 1),
  // Ağır şey geç kalkar: önce direnir, sonra hızlanır, yumuşak durur.
  agir: bezier(0.72, 0, 0.22, 1),
  cikis: bezier(0.16, 1, 0.3, 1),
  giris: bezier(0.6, 0, 0.9, 0.4),
  yavas: bezier(0.3, 0, 0.7, 1),
  yaprak: bezier(0.5, 0.05, 0.3, 1),
  // Yerçekimiyle iner, değer, bir kez kısacık seker, durur.
  dus: (p) => { if (p < DEGME) return (p / DEGME) ** 2; const q = (p - DEGME) / (1 - DEGME); return 1 - 0.045 * Math.sin(Math.PI * q) * (1 - q); },
};


// ---------------------------------------------------------------- hareketler
/** ad → { bas, son, egri, ses: [{ tur, an, siddet, derece }] }; `an` hareketin içindeki oran, ses o anda başlar. */
export const HAREKET = {};
function h(ad, bas, son, egri = "yumusak", ...ses) {
  if (HAREKET[ad]) throw new Error("hareket iki kez yazılmış: " + ad);
  HAREKET[ad] = { bas: kareye(bas), son: kareye(son), egri, ses };
}
const ses = (tur, an = 0, siddet = 1, derece = null) => ({ tur, an, siddet, derece });
/** Düşüş: `degme` anında rafa değer. */
const dusus = (ad, degme, sure, ...s) => h(ad, degme - sure * DEGME, degme + sure * (1 - DEGME), "dus", ...s);

export const CILTLER = ["D", "Ü", "S", "T", "U", "R"];
/** Rafın önünde açılan ciltler. */
export const ACILAN = ["T", "Ü", "U"];

/** Sahneler ve başladıkları vuruş. Kamera, başlık ve müzik bölümleri buradan hizalanır. */
export const SAHNE = Object.fromEntries([["acilis", 0], ["nedir", 5], ["sure", 19.5], ["karar", 46], ["uydurma", 66], ["degisim", 82], ["kod", 95.5], ["bunlar", 108.5], ["son", 122]].map(([ad, v]) => [ad, { vurus: v, bas: vurus(v) }]));
const S = (ad, sn = 0) => SAHNE[ad].bas + sn;
/** Sahnenin başından sayılan vuruş. */
const V = (ad, n) => vurus(SAHNE[ad].vurus + n);

/** Bir cildin rafta kalkıp açılması ve geri dönmesi. */
function cilt(c, cek, kapat, degme) {
  h(`${c}.cek`, cek, cek + 0.5, "agir", ses("surtunme", 0.1));
  h(`${c}.gel`, cek + 0.36, cek + 1.1, "yumusak");
  h(`${c}.don`, cek + 0.36, cek + 1.06, "yumusak");
  h(`${c}.kapak`, cek + 0.84, cek + 1.5, "yaprak", ses("kapak", 0.05));
  h(`${c}.y1`, cek + 0.97, cek + 1.6, "yaprak", ses("sayfa", 0.1, 0.7));
  h(`${c}.y2`, cek + 1.08, cek + 1.7, "yaprak", ses("sayfa", 0.15, 0.9));
  h(`${c}.kapat`, kapat, kapat + 0.42, "agir", ses("sayfa", 0.2, 0.6), ses("kapan", 0.86));
  h(`${c}.git`, kapat + 0.26, degme - 0.16, "yumusak");
  dusus(`${c}.otur`, degme, 0.42, ses("otur", DEGME));
}

// 1. Açılış: ilk kare logonun kendisidir (oynatıcılar onu durağan gösterir). Ciltler sırayla hafifçe kalkıp oturur, en son çekili duran Ü iner.
["D", "S", "T", "U", "R"].forEach((c, i) => { const an = vurus(1 + i * 0.5); h(`kalk.${c}`, an - 0.56, an - 0.24, "yumusak"); dusus(`kur.${c}`, an, 0.42, ses("otur", DEGME, 0.62 + i * 0.05)); });
dusus("kur.Ü", vurus(4), 0.48, ses("otur", DEGME));

// 2. Bu ne? Sorun: rafta olmayan bir cilt, varmış gibi gelip oturur. Çözüm: soru raftan geçip kaynaklara gider, yanıt aynı yoldan döner.
h("kam.sorun", S("nedir", -0.15), S("nedir", 0.7));
dusus("hayalet.in", S("nedir", 1.25), 0.5, ses("otur", DEGME, 0.4));
h("hayalet.cik", S("nedir", 2.95), S("nedir", 3.3));
h("kam.cizim", S("nedir", 3.0), S("nedir", 3.95));
h("cizim.ajan", S("nedir", 3.75), S("nedir", 4.1), "cikis");
h("cizim.soru", S("nedir", 4.3), S("nedir", 4.85), "yumusak", ses("nota", 0, 0.4, 8));
export const KAYNAKLAR = ["kanunlar", "yuksekMahkeme", "aym", "resmiGazete", "kurul"];
KAYNAKLAR.forEach((ad, i) => h(`cizim.${ad}`, S("nedir", 4.8 + i * 0.3125), S("nedir", 5.2 + i * 0.3125), "cikis", ses("nota", 0.4, 0.5, 9 + i)));
h("cizim.yanit1", S("nedir", 6.9), S("nedir", 7.45), "yumusak", ses("sayfa", 0.1, 0.7));
h("cizim.yanit2", S("nedir", 7.5), S("nedir", 8.0), "yumusak", ses("nota", 1, 0.6, 15));
h("cizim.oku", S("nedir", 8.0), S("nedir", 8.4), "cikis");

// 3. Yasal süreyi hesaplar
h("kam.T", S("sure", -0.1), S("sure", 0.85));
cilt("T", S("sure", 2.5), S("karar"), V("karar", 1.5));
h("T.vurgu", S("sure", 8.6), S("sure", 9.2), "yumusak", ses("isaret"));
h("T.cevir", S("sure", 9.7), S("sure", 10.4), "yaprak", ses("sayfa", 0.05));
/** On dört günün her biri: iki okuma aynı tıkla birer gün ilerler. */
export const GUNLER = Array.from({ length: 14 }, (_, i) => SAHNE.sure.bas + (16.75 + i / 6) * VURUS);
h("T.tarih", S("sure", 11.85), S("sure", 12.1), "cikis");

// 4. Mahkeme kararını bulur: üç karar yaprağı raftaki ciltlerin arkasından çıkıp öne gelir
h("kam.S", S("karar", 0.35), S("karar", 1.3));
export const KARARLAR = ["karar1", "karar2", "karar3"];
KARARLAR.forEach((ad, i) => { const an = S("karar", 2.55 + i * 0.3125); h(`${ad}.cik`, an, an + 0.36, "agir", ses("sayfa", 0.1, 0.8)); h(`${ad}.gel`, an + 0.33, an + 0.8, "yumusak", ses("nota", 0.9, 0.55, [8, 10, 12][i])); h(`${ad}.git`, S("uydurma", i * 0.06), S("uydurma", 0.5 + i * 0.06), "agir", ...(i === 0 ? [ses("sayfa", 0.1, 0.9)] : [])); });
h("karar.bag", S("karar", 7.5), S("karar", 8.1), "yumusak", ses("isaret"));

// 5. Uydurma maddeyi yakalar
h("kam.Ü", S("uydurma", 0.2), S("uydurma", 1.1));
cilt("Ü", S("uydurma", 2.0), S("degisim"), V("degisim", 1.5));
h("Ü.var", V("uydurma", 6) - 0.1, V("uydurma", 6), "giris", ses("damga", 1));
export const YAPRAKLAR = Array.from({ length: 6 }, (_, i) => `Ü.hizli${i}`);
YAPRAKLAR.forEach((ad, i) => h(ad, S("uydurma", 6.28 + i * 0.065), S("uydurma", 6.68 + i * 0.075), "yaprak", ses("sayfa", 0.1, 0.55 + i * 0.07)));
h("Ü.yok", V("uydurma", 11.5) - 0.1, V("uydurma", 11.5), "giris", ses("damga", 1), ses("bosNota", 1));

// 6. Kanunun ne zaman değiştiğini gösterir: kurdele, maddenin değişikliğini işaretler. Tektir: üç kurdele «üç kez değişti» diye okunurdu
h("kam.U", S("degisim", 0.5), S("degisim", 1.5));
cilt("U", S("degisim", 2.0), S("bunlar"), V("bunlar", 1.5));
h("U.kurdele", V("degisim", 6.5), V("degisim", 6.5) + 0.55, "cikis", ses("nota", 0, 0.65, 12));

// 7. Kodunuzu ilgilendiren maddeleri bulur: aynı cilt açık kalır, sayfası çevrilir
h("U.cevir", S("kod", 0.04), S("kod", 0.75), "yaprak", ses("sayfa", 0.05));
["U.m10", "U.m7", "U.m12"].forEach((ad, i) => h(ad, V("kod", 5.5 + i), V("kod", 5.5 + i) + 0.4, "cikis", ses("nota", 0, 0.62 + i * 0.05, [10, 12, 15][i])));

// 8. Bunları da yapar: her satırla birlikte raftan bir cilt kalkar
h("kam.liste", S("bunlar", 0.35), S("bunlar", 1.35));
export const LISTE = [["gazete", "D", 2.5], ["celiski", "S", 4], ["kurullar", "T", 7], ["plan", "R", 8.75]];
LISTE.forEach(([ad, c, v], i) => { const son = V("bunlar", i < 3 ? LISTE[i + 1][2] : 12.5) - 0.05; h(`liste.${ad}`, V("bunlar", v) - 0.15, V("bunlar", v) + 0.15, "cikis", ses("surtunme", 0, 0.7), ses("nota", 0.3, 0.6, [8, 10, 12, 13][i])); dusus(`liste.${ad}.in`, son + 0.2, 0.36, ses("otur", DEGME, 0.5)); });

// 9. Raf tamamlanır
h("kam.genel", S("son", -0.1), S("son", 0.95));
h("son.cek", V("son", 1.2), V("son", 2), "agir", ses("surtunme", 0.1, 0.8));

/** Hareketin `t` anındaki yumuşatılmış ilerlemesi (0–1). */
export function ilerleme(ad, t) {
  const x = HAREKET[ad];
  if (!x) throw new Error("çizelgede yok: " + ad);
  return EGRI[x.egri](Math.min(1, Math.max(0, (t - x.bas) / (x.son - x.bas))));
}

// ---------------------------------------------------------------- kamera
/** Kamera adımları; hedeflerin yeri `sahne.mjs`tedir, sırası ve zamanı buradadır. */
export const KAMERA = ["sorun", "cizim", "T", "S", "Ü", "U", "liste", "genel"].map((ad) => ["kam." + ad, ad]);

// ---------------------------------------------------------------- yazılar
const H = (ad) => HAREKET[ad];
/** Yazının silinmesi (sn). Bir sahnenin adı, önceki ad bütünüyle silinince belirir: ikisi aynı yerde üst üste görünmez. */
export const CIKIS = 0.15;
/** Okuma birimi sayısı: kısaltma yanındaki sayıyla birdir («m. 48», «E. 2026/3972»). `gorulen` verilirse aynı sahnede daha önce geçen sözcük yeniden sayılmaz. */
export function sozcukSayisi(metin, gorulen = null) {
  const s = metin.replace(/(^|\s)(m|E|K)\.\s+(?=\d)/g, "$1$2.").split(/\s+/).map((a) => a.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLocaleLowerCase("tr")).filter(Boolean);
  if (!gorulen) return s.length;
  return s.filter((a) => !gorulen.has(a) && gorulen.add(a)).length;
}
/**
 * Ekrandaki her yazı. `gir`: görünmeye başladığı an, `tam`: tümünün okunabildiği an, `cik`: kaybolmaya başladığı an.
 * `hiz` varsa daktilodur (harf/sn) ve `tam` harflerden hesaplanır. `sahne`: okuma planının birimi; `obek`: tek bakışta okunan küme.
 */
export const YAZI = {};
let sahne = null;
function y(ad, metin, z) {
  const k = { ad, metin, sahne, obek: ad, ...z };
  if (k.hiz) { k.harfler = daktilo(metin, k.gir, k.hiz); k.tam = k.harfler.at(-1); }
  YAZI[ad] = k;
}
/** Sahnenin adı: sahne başında gelir, sahne boyunca kalır. */
const baslik = (metin, cik) => y(sahne + ".baslik", metin, { baslik: true, gir: S(sahne, CIKIS), tam: S(sahne, 0.3), cik });

/** Harflerin zamanı: sözcük başında ve noktalamadan sonra kısa duraksama; aynı metin hep aynı ritim. */
function daktilo(metin, bas, hiz) {
  const zaman = [];
  let t = 0, tohum = metin.length * 7919;
  for (const [i, harf] of [...metin].entries()) {
    tohum = (tohum * 48271) % 2147483647;
    const onceki = metin[i - 1] ?? "";
    t += (0.72 + 0.56 * (tohum / 2147483647)) * (/[.,;?\n]/.test(onceki) ? 2.6 : onceki === " " ? 1.35 : harf === " " ? 0.7 : 1);
    zaman.push(t);
  }
  const olcek = metin.length / hiz / t;
  return zaman.map((z) => bas + z * olcek);
}

sahne = "acilis";
y("acilis", "Yapay zekâ ajanınız\nTürk hukukunu kaynağından okusun.", { gir: 0, tam: 0, cik: S("nedir", -0.1) });

sahne = "nedir";
y("sorun", "Yapay zekâ, olmayan bir kanun maddesini\nvarmış gibi yazabilir.", { gir: S("nedir", 0.05), tam: S("nedir", 0.3), cik: S("nedir", 3.05) });
y("cozum", "Düstur ona kanunun ve kararın aslını okutur.", { gir: S("nedir", 3.3), tam: S("nedir", 3.6), cik: S("sure", -0.05) });
y("ajan", "Yapay zekâ\najanınız", { obek: "cizim", gir: H("cizim.ajan").bas, tam: H("cizim.ajan").son, cik: S("sure", -0.05) });
y("dustur", "Düstur", { obek: "cizim", gir: H("cizim.ajan").bas, tam: H("cizim.ajan").son, cik: S("sure", -0.05) });
for (const [ad, metin] of [["kanunlar", "Kanunlar"], ["yuksekMahkeme", "Yargıtay ve Danıştay"], ["aym", "Anayasa Mahkemesi"], ["resmiGazete", "Resmî Gazete"], ["kurul", "Kurul kararları"]]) y(ad, metin, { obek: "cizim", gir: H(`cizim.${ad}`).bas, tam: H(`cizim.${ad}`).son, cik: S("sure", -0.05) });

sahne = "sure";
baslik("Yasal süreyi hesaplar.", H("T.kapat").bas);
y("soru", "“Müşteri 1 Aralık’ta teslim aldı.\nCayma süresi ne zaman bitiyor?”", { gir: S("sure", 1.35), hiz: 44, cik: S("sure", 11.55) });
y("alintiBasligi", "m. 48/4", { obek: "alinti", gir: H("T.y1").bas, tam: H("T.y2").son, cik: H("T.cevir").bas });
y("alinti", "«Tüketici, on dört gün içinde herhangi bir gerekçe göstermeksizin ve cezai şart ödemeksizin sözleşmeden cayma hakkına sahiptir.»", { gir: H("T.kapak").bas, tam: H("T.y2").son - 0.1, cik: H("T.cevir").bas });
y("erken", "En erken\nilk gün sayılırsa", { obek: "okuma", gir: H("T.cevir").bas, tam: H("T.cevir").son, cik: H("T.kapat").bas });
y("gec", "En geç\nilk gün sayılmazsa", { obek: "okuma", gir: H("T.cevir").bas, tam: H("T.cevir").son, cik: H("T.kapat").bas });
y("tarihErken", "14 Aralık 2026\nPazartesi", { obek: "tarih", gir: H("T.tarih").bas, tam: H("T.tarih").son, cik: H("T.kapat").bas });
y("tarihGec", "15 Aralık 2026\nSalı", { obek: "tarih", gir: H("T.tarih").bas, tam: H("T.tarih").son, cik: H("T.kapat").bas });
y("dayanak", "Dayanak: 6502 m. 48/4", { obek: "tarih", gir: S("sure", 11.87), tam: S("sure", 12.12), cik: H("T.kapat").bas });

sahne = "karar";
baslik("Mahkeme kararını bulur.", S("uydurma"));
y("kararSorusu", "“Kira tespit davasında\nYargıtay’ın son kararları neler?”", { gir: S("karar", 1.4), hiz: 40, cik: S("uydurma") });
for (const [ad, metin] of [["karar1", "5. Hukuk Dairesi, 5 Ekim 2026\nE. 2026/19903, K. 2026/14509"], ["karar2", "12. Hukuk Dairesi, 24 Eylül 2026\nE. 2026/2003, K. 2026/5643"], ["karar3", "5. Hukuk Dairesi, 21 Eylül 2026\nE. 2026/3972, K. 2026/13508"]]) y(ad, metin, { obek: "kararlar", gir: H(`${ad}.cik`).bas, tam: H(`${ad}.gel`).son, cik: S("uydurma") });
y("baglanti", "Her kararın resmî bağlantısı da gelir.", { gir: H("karar.bag").bas, tam: H("karar.bag").bas + 0.35, cik: S("uydurma") });

sahne = "uydurma";
baslik("Uydurma maddeyi yakalar.", H("Ü.kapat").bas);
y("taslak", "“Kira artışında TBK m. 344 uygulanır;\nayrıca TBK m. 999 gereği kiracı itiraz edebilir.”", { gir: S("uydurma", 1.4), hiz: 50, cik: H("Ü.kapat").bas });
y("madde344", "m. 344", { obek: "var", gir: H("Ü.kapak").bas, tam: H("Ü.y2").son - 0.1, cik: H("Ü.hizli0").bas });
y("var", "VAR", { gir: H("Ü.var").bas, tam: H("Ü.var").son, cik: H("Ü.hizli0").bas });
y("madde649", "m. 649", { obek: "yok", gir: H("Ü.hizli5").bas, tam: H("Ü.hizli5").son, cik: H("Ü.kapat").bas });
y("madde999", "m. 999", { obek: "yok", gir: H("Ü.hizli0").bas, tam: H("Ü.hizli5").son, cik: H("Ü.kapat").bas });
y("yok", "YOK", { gir: H("Ü.yok").bas, tam: H("Ü.yok").son, cik: H("Ü.kapat").bas });
y("sonMadde", "kanunun son maddesi 649", { obek: "yok", gir: H("Ü.yok").bas, tam: H("Ü.yok").son + 0.1, cik: H("Ü.kapat").bas });

sahne = "degisim";
baslik("Kanunun ne zaman değiştiğini gösterir.", S("kod"));
y("degisimSorusu", "“Kişisel verilerin yurt dışına aktarılması\nne zaman değişti?”", { gir: S("degisim", 1.7), hiz: 44, cik: S("kod") });
y("kanun9", "6698 sayılı Kanun", { obek: "degisim", gir: H("U.kapak").bas, tam: H("U.y2").son - 0.1, cik: H("U.cevir").bas });
y("madde9", "KVKK m. 9", { obek: "degisim", gir: H("U.kapak").bas, tam: H("U.y2").son - 0.1, cik: H("U.cevir").bas });
y("degisim", "2 Mart 2024’te kabul edilen\n7499 sayılı Kanunla değişti.", { obek: "degisim", gir: H("U.kurdele").bas + 0.15, tam: H("U.kurdele").bas + 0.45, cik: H("U.cevir").bas });
y("yururluk", "Yürürlük: 1 Haziran 2024", { obek: "degisim", gir: S("degisim", 5.5), tam: S("degisim", 5.8), cik: H("U.cevir").bas });

sahne = "kod";
baslik("Kodunuzu ilgilendiren maddeleri bulur.", H("U.kapat").bas);
y("kod", "<form id=\"kayit\">\n    <input name=\"telefon\">\n    <input name=\"dogum_tarihi\">", { gir: S("kod", 1.35), hiz: 50, cik: H("U.kapat").bas });
y("kanun6698", "6698 sayılı Kanun (KVKK)", { devam: true, obek: "maddeler", gir: S("kod", 2.7), tam: S("kod", 2.9), cik: H("U.kapat").bas });
y("m10", "m. 10\nAydınlatma yükümlülüğü", { obek: "maddeler", gir: H("U.m10").bas, tam: H("U.m10").son, cik: H("U.kapat").bas });
y("m7", "m. 7\nİşleme sebebi kalkınca silme", { obek: "maddeler", gir: H("U.m7").bas, tam: H("U.m7").son, cik: H("U.kapat").bas });
y("m12", "m. 12/5\nİhlali en kısa sürede bildirme", { obek: "maddeler", gir: H("U.m12").bas, tam: H("U.m12").son, cik: H("U.kapat").bas });

sahne = "bunlar";
baslik("Bunları da yapar:", S("son", -0.05));
for (const [ad, metin] of [["gazete", "Resmî Gazete’yi okur."], ["celiski", "Aynı konuda farklı sonuca varan kararları arar."], ["kurullar", "KVKK, Rekabet ve Reklam Kurulu kararlarını bulur."], ["plan", "Hukuki işin planını adım adım çıkarır."]]) y(ad, metin, { obek: "liste", gir: H(`liste.${ad}`).bas, tam: H(`liste.${ad}`).son, cik: S("son", -0.05) });

sahne = "son";
y("son", "Açık kaynak. Kendi Cloudflare hesabınıza kurun,\nClaude Code’a bağlayın, sorun.", { gir: S("son", 0.2), tam: S("son", 0.45), cik: SURE });
y("adres", "github.com/ustaz34/dustur", { obek: "son", gir: S("son", 1.3), tam: S("son", 1.6), cik: SURE });
y("uyari", "Hukuki görüş değildir.", { obek: "son", gir: S("son", 1.7), tam: S("son", 2.0), cik: SURE });

/** Yazının ekranda kaldığı süre: `okunur` tümü göründükten kaybolmaya başlayana. `gereken`: en az 2,5 sn, uzunsa sözcük başına 0,3 sn. */
export function yaziSureleri() {
  return Object.values(YAZI).map((k) => ({ ad: k.ad, sahne: k.sahne, metin: k.metin.replace(/\n */g, " / "), okunur: k.cik - k.tam, toplam: k.cik - k.gir, gereken: Math.max(2.5, sozcukSayisi(k.metin) * 0.3) }));
}

/**
 * Tek bir okurun planı: yazılar göründükleri sırayla, biri bitmeden öbürüne geçilmeden, sözcük başına 0,3 sn ile okunur. Birlikte görünen yazıların süresi böylece toplanır.
 * Daktilo yazılırken okunur, ama yazılması bitmeden bitmez. `devam`: açık kalan kitabın aynı yerindeki yazı; önceki sahnede okunan sözcükleri yeniden sayılmaz. `artan`: okuma bittikten sonra yazının ekranda kaldığı süre; eksiyse yazı okunmadan gitmiştir.
 */
export function okumaPlani() {
  const plan = []; let gorulen = new Set();
  for (const ad of Object.keys(SAHNE)) {
    const onceki = gorulen; gorulen = new Set(); let t = 0;
    for (const k of Object.values(YAZI).filter((a) => a.sahne === ad).sort((a, b) => (a.hiz ? a.gir : a.tam) - (b.hiz ? b.gir : b.tam))) {
      const bas = Math.max(t, k.hiz ? k.gir : k.tam), son = Math.max(bas + 0.3 * sozcukSayisi(k.metin, k.devam ? new Set([...gorulen, ...onceki]) : gorulen), k.hiz ? k.tam : 0);
      plan.push({ ad: k.ad, sahne: ad, obek: k.obek, bas, son, cik: k.cik, artan: k.cik - son }); t = son;
    }
  }
  return plan;
}

// ---------------------------------------------------------------- ses olayları
/** Bütün efektler, yukarıdaki kayıtlardan türetilir: hareketlerin sesi, daktilonun tuşları, günlerin tıkı. Zamana göre sıralı. */
export function olaylar() {
  const o = [];
  for (const [ad, x] of Object.entries(HAREKET)) for (const s of x.ses) o.push({ t: x.bas + (x.son - x.bas) * s.an, tur: s.tur, siddet: s.siddet, derece: s.derece, kaynak: ad });
  // Saniyede en çok on beş kadar tuş: her harfe bir tuş vızıltıya döner. Tuşun anı yine harfin kendi anıdır.
  for (const k of Object.values(YAZI)) if (k.harfler) {
    const dolu = k.harfler.map((t, i) => ({ t, harf: k.metin[i] })).filter((a) => !/\s/.test(a.harf)), adim = Math.max(2, Math.round(k.hiz / 15));
    dolu.forEach((a, i) => { if (i % adim === 0) o.push({ t: a.t, tur: "tus", siddet: 0.75 + 0.25 * ((i * 37) % 11) / 10, kaynak: k.ad }); });
  }
  GUNLER.forEach((t, i) => o.push({ t, tur: "tik", siddet: 0.7 + 0.3 * (i / 13), sira: i, kaynak: "gun" + (i + 1) }));
  return o.sort((a, b) => a.t - b.t);
}
