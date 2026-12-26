// kural-dogrula: saf doğrulama mantığı (ağ, dosya ve saat yok). Normalleştirme `normalMetin` ile yapılır; bu modül onu parametre olarak alır
// (betik `src/arsiv/normal.ts`'i esbuild ile paketleyip verir), böylece burada ikinci bir normalleştirme kuralı OLMAZ.
//
// Hiçbir işlev alıntı metnini ya da madde metnini sonuç/hata iletisine koymaz; yalnız sebep KODLARI döner.

import { createHash } from "node:crypto";

/** Alıntı ≤ 300 karakter (kod noktası; şema `maxLength: 300` ile aynı). */
export const ALINTI_AZAMI = 300;
/**
 * Normalleştirilmiş alıntıda en az bu kadar belirteç olmalı: bir iki sözcüklük alıntı hemen her maddede geçer, doğrulama anlam taşımaz.
 * (`beş iş günü içinde` 4 belirteçtir.)
 */
export const ALINTI_EN_AZ_BELIRTEC = 4;

export const sha256Hex = (metin) => createHash("sha256").update(metin, "utf8").digest("hex");

/** Belirteç dizisi aramasıdır (alt dizge değil): `normalMetin` çıktıları tek boşlukla ayrılmış belirteçlerdir; `aday` yalnız tam belirteçlerle eşleşir. */
export const belirtecDizisiVar = (normalMetni, normalAday) => normalAday !== "" && ` ${normalMetni} `.includes(` ${normalAday} `);

// --- madde metni -------------------------------------------------------------------------------------------------------

const B = "[ \\t\\u00A0]"; // yatay boşluk (NBSP dahil)
const TIRE = "[-–—‒―]"; // kısa/uzun tire, U+2012 ve U+2015 dahil
const ONEK = `(?:(?:Ek|EK|Geçici|GEÇİCİ|Mükerrer|MÜKERRER)${B}+)`;
/** Madde numarası: \`9\`, \`3/a\`, \`5 /A\`, \`308/ç\`, \`22 ila 24\`, \`2 ilâ 8\` (grup 1 sayı, grup 2 harf eki). */
const NUMARA = `(\\d+)(?:${B}*\\/${B}*(\\p{L}+))?(?:${B}+(?:ila|ilâ|ILA|İLÂ|İLA)${B}+\\d+)?`;
/**
 * Madde BAŞLIĞI (satırın başında): \`MADDE 9-\`, \`Madde 8/a –\`, \`Madde 5 /A –\`, \`Madde 16/A ‒\`, \`MADDE 22 ila 24-\`, \`Ek Madde 1 ‒\`, \`Mükerrer Madde 115 –\`, \`Geçici Madde –\`,
 * \`Madde 7[10] –\`, \`MADDE 80[1] (1)\`, \`Madde 14 /A(Ek: ...)\`. Tiresiz çıplak satırlar (\`Geçici Madde 3\` + sonraki satırda tarih) başlık DEĞİLDİR: değişiklik künyesi
 * listeleridir ve metne aittir. \`Madde 7 (a) bendi\` gibi gönderme satırları da başlık sayılmaz (numara ile \`(\` arasında harf eki ya da \`[n]\` dipnotu yoktur).
 */
const BASLIK = `${B}*(?:${ONEK}?(?:MADDE|Madde)${B}+${NUMARA}(?:${B}*\\[\\d+\\])?${B}*${TIRE}|${ONEK}?(?:MADDE|Madde)${B}+${NUMARA}(?<=\\p{L})\\(|${ONEK}?(?:MADDE|Madde)${B}+${NUMARA}\\[\\d+\\]${B}*\\(|${ONEK}(?:MADDE|Madde)${B}*${TIRE})`;
const ILK_BASLIK_SATIRI = new RegExp(`^${BASLIK}`, "u");
const SONRAKI_BASLIK_SATIRI = new RegExp(`\\n${BASLIK}`, "u");

/**
 * Veri tohumunun bazı satırlarında (ör. 2004 sayılı Kanun m.3) bir sonraki maddenin başlığı ve metni aynı kayda sızmıştır (\`MADDE 3/a- (Ek: ...)\`, \`Ek Madde 1 –\`).
 * İlk başlıktan sonra satır başında İKİNCİ bir madde başlığı varsa metin o başlıktan önce kesilir. Parmak izi de kesilmiş metinden hesaplanır
 * (komşu maddenin değişikliği bu maddenin izini bozmasın, komşu maddenin cümlesi bu maddenin alıntısı olarak doğrulanmasın).
 *
 * Metin başlıkla BAŞLAMIYORSA (S2-M7; ör. kapı metninde önce maddenin üst başlığı gelir: `Kişisel verilerin işlenme şartları` + `MADDE 5- (1) ...`) bulunan ilk başlık `beklenenMadde`ninse o birinci
 * başlıktır ve kesme ondan sonraki başlıkta yapılır; başka bir maddeninse (ya da beklenen numara verilmemişse) metin orada kesilir. Numaralar `baslikMaddeNo` biçiminde karşılaştırılır.
 * @param {string} metin
 * @param {string} [beklenenMadde]  adresteki madde numarası (`5`, `53-a`)
 */
export function maddeyiKes(metin, beklenenMadde) {
  const ilk = ILK_BASLIK_SATIRI.exec(metin);
  let baslangic = ilk === null ? 0 : ilk[0].length;
  let sonraki = SONRAKI_BASLIK_SATIRI.exec(metin.slice(baslangic));
  if (ilk === null && sonraki !== null && beklenenMadde !== undefined && maddeninIlkBasligi(metin, sonraki.index, beklenenMadde)) {
    baslangic = sonraki.index + sonraki[0].length;
    sonraki = SONRAKI_BASLIK_SATIRI.exec(metin.slice(baslangic));
  }
  if (sonraki === null) return metin;
  const kesme = baslangic + sonraki.index;
  return metin.slice(0, metin[kesme - 1] === "\r" ? kesme - 1 : kesme);
}

/**
 * `konum`daki (başlığın önündeki satır sonu) tireli başlık beklenen maddenin İLK başlığı mı? Aynı numaralı tiresiz başlık (`MADDE 5` kendi satırında) ondan önce geldiyse birinci başlık odur ve bu, "sonraki"
 * başlıktır. Başlığın yalnız kendi satırına bakılır: `Ek Madde 5 –`, `Geçici Madde 5 –` ve `MADDE 5 ila 8-` düz 5. madde değildir.
 */
function maddeninIlkBasligi(metin, konum, beklenenMadde) {
  const beklenen = baslikMaddeNo(`MADDE ${beklenenMadde.replace("-", "/")}`);
  const satir = metin.slice(konum + 1).split("\n", 1)[0];
  return beklenen !== null && baslikMaddeNo(satir) === beklenen && baslikMaddeNo(metin.slice(0, konum + 1)) !== beklenen;
}

/**
 * Kapıdan dönen metnin başlık denetimi için gevşek başlık: \`MADDE 5-\`, \`MADDE 05-\`, \`MADDE 5 / A -\` ve TİRESİZ \`MADDE 5\` (metin çıkarımından sonra başlık kendi satırında kalabilir:
 * \`<h1>MADDE 1</h1>\` → "MADDE 1"). Sonrasında tire, \`[\`, \`(\` ya da satır sonu gelmelidir ("Madde 5 uyarınca ..." başlık değildir).
 */
const GEVSEK_BASLIK = new RegExp(`(?:^|\\n)${B}*(?:MADDE|Madde)${B}+0*(\\d+)(?:${B}*\\/${B}*(\\p{L}+))?(?=${B}*(?:${TIRE}|\\[|\\(|\\r?\\n|$))`, "u");

/** Metindeki İLK madde başlığının numarası, kanonik adres biçiminde (\`5\`, \`53-a\`; baştaki sıfırlar atılır); başlık yoksa \`null\`. */
export function baslikMaddeNo(metin) {
  const m = GEVSEK_BASLIK.exec(metin.replace(/^\uFEFF/, ""));
  return m === null ? null : `${m[1]}${m[2] === undefined ? "" : `-${m[2].toLowerCase()}`}`;
}

// --- sayılar -----------------------------------------------------------------------------------------------------------

const BIRLER = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const ONLAR = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
const BIRLER_KUMESI = new Set(BIRLER.slice(1));
const ONLAR_KUMESI = new Set(ONLAR.slice(1));
const CARPANLAR = new Set(["yüz", "bin", "milyon", "milyar"]);
const SAYI_SOZCUKLERI = new Set([...BIRLER_KUMESI, ...ONLAR_KUMESI, "yüz"]);

/** 1–100 arası tamsayının Türkçe yazılışı (`25` → `yirmi beş`, `100` → `yüz`); aralık dışı için `null`. */
export function sayiYazisi(n) {
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  if (n === 100) return "yüz";
  return [ONLAR[Math.floor(n / 10)], BIRLER[n % 10]].filter((s) => s !== "").join(" ");
}

/** Yazıyla sayı → değer (`yirmi beş` → 25). */
const YAZIDAN_SAYI = new Map(Array.from({ length: 100 }, (_, i) => [sayiYazisi(i + 1), i + 1]));

/**
 * `bir` hem sayı hem belirsiz tanımlıktır ("bir iş günü" ile "bir kural"): yalnız sözcüğün kendisi 1 değerini kanıtlamaz. Yazıyla `bir`, ancak ardından bir ölçü
 * sözcüğü (gün, ay, yıl, saat, hafta, iş, takvim, kez, defa, adet, kişi, lira ...; ek almış hâlleriyle: günü, yıldan, haftalık ...) gelirse 1'in kanıtı sayılır.
 * Daha dar tutmak güvenlidir (reddedilen, rakamla yazılmış alıntıyla ya da uzatılmış alıntıyla doğrulanır); daha geniş tutmak değildir.
 */
const OLCU_SOZCUGU = /^(?:gün|ay|yıl|saat|hafta|iş|takvim|kez|defa|kere|adet|kişi|lira|tl|puan)(?:ı|i|u|ü|a|e|ın|in|un|ün|da|de|dan|den|dır|dir|dur|dür|tır|tir|tur|tür|lık|lik|luk|lük)*$/u;

/**
 * Eşleşen belirteçler (`t[bas..son)`) daha büyük bir yazıyla sayının PARÇASI mı? Parçaysa eşleşme o sayıyı kanıtlamaz:
 * "yirmi beş" 5'in de 20'nin de, "on bir" 1'in, "beş yüz" ve "beş bin" 5'in, "yüz elli" 100'ün, "iki bin beş" 5'in, "bin yirmi" 20'nin, "bin yüz" 100'ün kanıtı değildir.
 * Yalnız eşleşmenin ilk/son belirteci sayı sözcüğüyse devreye girer (başka sözcükle çevrili eşleşmeye dokunmaz).
 */
function bilesikDegil(t, bas, son) {
  const ilk = t[bas];
  const sonBelirtec = t[son - 1];
  const onceki = bas > 0 ? t[bas - 1] : "";
  const sonraki = t[son] ?? "";
  if (SAYI_SOZCUKLERI.has(ilk)) {
    if (CARPANLAR.has(onceki)) return false; // "bin beş", "yüz beş", "milyon bir"
    if (ilk === "yüz" ? BIRLER_KUMESI.has(onceki) : ONLAR_KUMESI.has(onceki)) return false; // "iki yüz", "yirmi beş"
  }
  if (SAYI_SOZCUKLERI.has(sonBelirtec)) {
    if (CARPANLAR.has(sonraki) || sonraki === "buçuk") return false; // "beş bin", "beş yüz", "elli milyon", "beş buçuk"
    if (ONLAR_KUMESI.has(sonBelirtec) && BIRLER_KUMESI.has(sonraki)) return false; // "yirmi beş"
    if (sonBelirtec === "yüz" && (ONLAR_KUMESI.has(sonraki) || BIRLER_KUMESI.has(sonraki))) return false; // "yüz elli", "yüz beş"
  }
  return true;
}

/** Belirteç dizisi araması + bileşik sayı sınırı (`bilesikDegil`); `bir` için ardışık ölçü sözcüğü şartı. */
function sinirliBelirtecDizisiVar(normalMetni, kelimeler, birSarti = false) {
  const t = normalMetni.split(" ");
  for (let i = 0; i + kelimeler.length <= t.length; i++) {
    if (!kelimeler.every((k, j) => t[i + j] === k)) continue;
    if (!bilesikDegil(t, i, i + kelimeler.length)) continue;
    if (birSarti && !OLCU_SOZCUGU.test(t[i + kelimeler.length] ?? "")) continue;
    return true;
  }
  return false;
}

const yaziylaVar = (normalMetni, n) => {
  const yazi = sayiYazisi(n);
  return yazi !== null && sinirliBelirtecDizisiVar(normalMetni, yazi.split(" "), n === 1);
};

const kacis = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const binlikAyraclari = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Türkçe büyük/küçük harf duyarsız desen: JavaScript'in `i` bayrağı `İ`↔`i` ve `ı`↔`I` eşlemesini yapmaz (`I`, `i` ile eşleşir, `İ` hiçbiriyle). Bu yüzden her harf
 * Türkçe çiftiyle sınıflanır (`i`→`[iİ]`, `ı`→`[ıI]`, `ş`→`[şŞ]`); harf olmayanlar kaçışlanır. `i` bayrağı KULLANILMAZ.
 */
const TR_CIFT = { i: "iİ", İ: "iİ", ı: "ıI", I: "ıI" };
function trSinif(c) {
  if (TR_CIFT[c] !== undefined) return `[${TR_CIFT[c]}]`;
  const k = c.toLowerCase();
  const b = c.toUpperCase();
  return k === b || k.length !== 1 || b.length !== 1 ? kacis(c) : `[${k}${b}]`;
}
const trDesen = (s) => [...s].map(trSinif).join("");
/** Yalnız SİLME için gevşek desen (ASCII yazımlar da eşleşir: `Nisan`/`NISAN`, `Agustos`): fazla silmek güvenli yöndür (sayıyı daha az kanıtlar). */
const GEVSEK_HARF = { ş: "şŞsS", ğ: "ğĞgG", ı: "ıIiİ", i: "iİıI", ü: "üÜuU", ö: "öÖoO", ç: "çÇcC" };
const gevsekDesen = (s) => [...s].map((c) => (GEVSEK_HARF[c] !== undefined ? `[${GEVSEK_HARF[c]}]` : trSinif(c))).join("");

const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"].map(gevsekDesen).join("|");
/**
 * Süre/eşik OLMAYAN sayılar aramadan önce silinir (hepsi ham alıntıda, büyük/küçük harf ve Türkçe İ/I duyarsız):
 *   - madde/fıkra/kanun göndermeleri: "5 inci maddede", "5. maddesi", "m.5", "madde 5/A", "6698 sayılı";
 *   - harf ekli madde numarası: "5/A";
 *   - sözcükle yazılmış tarih: "2 Mart 2024", "5. Nisan", "5 NİSAN 2024", "5 Mart".
 */
const GONDERME = new RegExp(
  [
    String.raw`\d+(?:\/\p{L})?['’]?\s*(?:${["inci", "ıncı", "uncu", "üncü", "nci", "ncı"].map(trDesen).join("|")})(?![\p{L}])`,
    String.raw`\d+\.\s*(?:${["madde", "fıkra", "bent"].map(trDesen).join("|")})`,
    String.raw`(?:${trDesen("madde")}|${trDesen("md")}\.?|${trDesen("m")}\.)\s*\d+(?:\/\p{L})?`,
    String.raw`\d+\s+${trDesen("sayılı")}`,
    String.raw`\d+\/\p{L}`,
    String.raw`\d{1,2}\.?\s+(?:${AYLAR})(?:\s+\d{4})?`,
  ].join("|"),
  "gu",
);

/**
 * Fıkra ve bent İŞARETLERİ süre/eşik değildir: metnin başındaki ya da yeni satır/cümle sonrası işaretler (`(5) Standart sözleşme ...`, `a) 1) ...`,
 * `... bildirilir. (3) Kayıt ...`) silinir. Yalnız KONUMLA.
 */
const ISARET = /(?:^|(?<=[\n\r.;:?!]))\s*(?:(?:\(\d{1,3}\)|\d{1,3}\)|\p{L}\))\s*)+/gu;

const SAYI_SOZ = ["bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan", "yüz", "bin", "milyon", "milyar"]
  .map(trDesen)
  .join("|");
/**
 * Cümle ORTASINDAKİ `(N)` göndermedir (`aşağıdaki (5) numaralı bentte`, `Ekli (1) sayılı listede`, `(A) fıkrasının (11) numaralı bendinde`; tohumda `(N) numaralı/sayılı`
 * 1.861 kez, `beş (5)` 2 kez geçer). `(N)` YALNIZ doğrudan bir Türkçe sayı sözcüğünü izliyorsa niceliktir (`beş (5) iş günü`, `yüz yirmi (120) gün`, `on (10) misline`);
 * diğer her `(N)` silinir. Sayı sözcüğü, başka sözcüğün parçası olamaz (`birinci (3)`, `son (5)` korunmaz).
 */
const PAREN_GONDERME = new RegExp(String.raw`(?<!(?:^|[^\p{L}])(?:${SAYI_SOZ})\s*)\(\d{1,3}\)`, "gu");

/** Kalan (sayı sözcüğünü izleyen) `(N)` açılır: `beş (5) iş günü` → `beş  5  iş günü` (rakam + birim dizgesi `5 iş günü` bu metinde aranabilsin). */
const hamTemizle = (ham) => ham.replace(ISARET, " ").replace(PAREN_GONDERME, " ").replace(GONDERME, " ").replace(/\((\d{1,3})\)/g, " $1 ");

const SAYI_ONCESI = String.raw`(?<![\p{L}\p{N}_.,/-])`;
/**
 * Rakamdan sonra: harf/rakam/alt çizgi, ondalık-binlik-tarih ayracı + rakam, çarpan sözcük (`5 bin`, `5 milyon`, `5 yüz`) ve `buçuk` gelmemeli:
 * bunlarda yazılan sayı 5 DEĞİLDİR (5.000, 5.000.000, 500, 5,5).
 */
const SAYI_SONRASI = String.raw`(?![\p{L}\p{N}_]|[.,/-]\p{N}|\s+(?:${["bin", "milyon", "milyar", "yüz", "buçuk"].map(trDesen).join("|")})(?![\p{L}\p{N}_]))`;

/**
 * Rakamla yazılmış sayı, HAM alıntıda başka bir sayının parçası olmamalıdır: "2/3/2024" tarihi 2'nin, "1,5" 1'in ve 5'in, "5.000" 5'in kanıtı değildir.
 * (Normalleştirilmiş metinde noktalama boşluk olduğundan bu ayrım orada yapılamaz; bu yüzden rakamlar ham metinde aranır.) Cümle sonu noktası ("... 5.") sayıyı bozmaz.
 */
function rakamlaVar(hamMetin, aday) {
  return new RegExp(SAYI_ONCESI + kacis(aday) + SAYI_SONRASI, "u").test(hamTemizle(hamMetin));
}

/**
 * Rakam içeren dizge değer ("5 iş günü"): ham metinde aranır; Türkçe büyük/küçük harf duyarsız, sözcükler arası herhangi bir boşluk. Uçlar SINIRLIDIR: rakamla başlayan/biten
 * uçta sayı sınırları (`SAYI_ONCESI`/`SAYI_SONRASI`), harfle başlayan/biten uçta sözcük sınırı ("5 kat", "5 katılımcı"da bulunmaz). `beş (5) iş günü` alıntısı `5 iş günü`
 * değerini doğrular (`hamTemizle` sayı sözcüğünü izleyen `(5)`i açar).
 */
function karisikDizgeVar(hamMetin, hamDeger) {
  const d = hamDeger.trim();
  const desen = d.split(/\s+/).map(trDesen).join("\\s+");
  const sol = /^\d/.test(d) ? SAYI_ONCESI : /^\p{L}/u.test(d) ? String.raw`(?<![\p{L}\p{N}_])` : "";
  const sag = /\d$/.test(d) ? SAYI_SONRASI : /\p{L}$/u.test(d) ? String.raw`(?![\p{L}\p{N}_])` : "";
  return new RegExp(sol + desen + sag, "u").test(hamTemizle(hamMetin));
}

/** Dizge değer sayı gibi mi? (`"5"`, `"0,5"`, `"1.000"`, `"beş"`, `"yirmi beş"`) → değeri; değilse `null`. Sayı gibi dizgeler SAYI yolundan geçer. */
function sayiOlarakOku(ham, normalAday) {
  const d = ham.trim();
  if (/^\d{1,15}$/.test(d)) return Number(d);
  if (/^\d{1,3}(?:\.\d{3})+$/.test(d)) return Number(d.replaceAll(".", "")); // bin ayraçlı
  if (/^\d+[.,]\d+$/.test(d)) return Number(d.replace(",", "."));
  return YAZIDAN_SAYI.get(normalAday) ?? null;
}

function sayiVar(n, alintilar) {
  const adaylar = new Set([String(n), String(n).replace(".", ",")]);
  if (Number.isInteger(n) && n >= 1000) adaylar.add(binlikAyraclari(n));
  return alintilar.some((q) => [...adaylar].some((a) => rakamlaVar(q.ham, a)) || yaziylaVar(q.normal, n));
}

/**
 * Parametre değeri alıntılardan en az birinde geçiyor mu? `alintilar`: `{ ham, normal }` çiftleri (`normal` = `normalMetin(ham)`).
 * @returns {"var" | "yok" | "atlandi" | "gecersiz"}  `atlandi`: mantıksal değer, metinde aranamaz (inceleme ajanı sınar).
 *
 * Sayılar rakamla (`5`, bin ayraçlı `1.000`, ondalık `0,5`) ya da 1–100 arası yazıyla (`beş`, `yirmi beş`) geçebilir. SAYI GİBİ DİZGELER (`"5"`, `"beş"`) sayı yolundan
 * geçer ve aynı sınırlar uygulanır (`"beş"`, "on beş"in kanıtı değildir; `"5"`, "1,5" ya da "2/5/2024"ün). Rakam içeren karışık dizgeler ("5 iş günü") ham metinde sayı
 * sınırlarıyla aranır; diğer dizgeler belirteç dizisi olarak (yazıyla sayı sözcüğü içeriyorsa bileşik sayı sınırıyla). Kimlik biçimli değerler (`is_gunu`) metinde asla
 * geçmez: sayısal değer + `birim` kullanılır. Tek bir alıntıda aranır, alıntılar birleştirilmez (sınır aşan sahte eşleşme olmasın).
 */
export function parametreAlintida(deger, alintilar, normalMetin) {
  if (typeof deger === "boolean") return "atlandi";
  if (typeof deger === "number") {
    if (!Number.isFinite(deger) || deger < 0) return "gecersiz";
    return sayiVar(deger, alintilar) ? "var" : "yok";
  }
  if (typeof deger === "string") {
    const aday = normalMetin(deger);
    if (aday === "") return "gecersiz";
    const n = sayiOlarakOku(deger, aday);
    if (n !== null) return sayiVar(n, alintilar) ? "var" : "yok";
    if (/\d/.test(deger)) return alintilar.some((q) => karisikDizgeVar(q.ham, deger)) ? "var" : "yok";
    return alintilar.some((q) => sinirliBelirtecDizisiVar(q.normal, aday.split(" "))) ? "var" : "yok";
  }
  return "gecersiz";
}

// --- fıkra daraltması --------------------------------------------------------------------------------------------------

/**
 * Satırın başındaki fıkra işareti: isteğe bağlı `MADDE 12-` başlığı, isteğe bağlı değişiklik notları (`(Değişik: ... md.)`), sonra `(N)`.
 * Not grubu yalnız rakamdan oluşan `(2)` olamaz (o fıkra işaretidir).
 */
const FIKRA_ISARETI = /^\s*(?:(?:MADDE|Madde)\s+\S+\s*[-–—]\s*)?(?:\((?!\d{1,3}\))[^()\n]*\)\s*)*\((\d{1,3})\)(?=\s|$)/u;

/**
 * Madde metninden `no`. fıkranın metnini çıkarır: fıkra, `(N)` ile başlayan satırdan sonraki fıkra işaretine kadardır (bentler `a)`, `b)` önceki fıkraya aittir).
 * Dönüş: `{ durum: "bulundu", metin }` | `{ durum: "yok" }` (maddede numaralı fıkralar var, bu numara yok) | `{ durum: "numarasiz" }` (numaralı fıkra yok: eski metinler;
 * daraltılamaz, çağıran madde düzeyinde arar ve bunu bildirir).
 */
export function fikraMetni(maddeMetni, no) {
  const satirlar = maddeMetni.split("\n");
  const isaretler = [];
  satirlar.forEach((satir, i) => {
    const m = FIKRA_ISARETI.exec(satir);
    if (m !== null) isaretler.push({ i, no: Number(m[1]) });
  });
  if (isaretler.length === 0) return { durum: "numarasiz" };
  const k = isaretler.findIndex((s) => s.no === Number(no));
  if (k < 0) return { durum: "yok" };
  const son = k + 1 < isaretler.length ? isaretler[k + 1].i : satirlar.length;
  return { durum: "bulundu", metin: satirlar.slice(isaretler[k].i, son).join("\n") };
}
