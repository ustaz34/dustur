// Mevzuat takibi: projenin GitHub işinde çalışır (Node 20 ve üstü, bağımlılıksız). Kurulum ve anlatım: README.md.
//
//   1. Projedeki kayıtları listeler. Liste eksik okunursa durur: hangi haberin yazıldığı bilinmeden kayıt açılmaz.
//   2. `docs/hukuk/abonelik.json`daki listeyi sunucuya yollar. Yalnız adres, ad, konu ve kurul gider; `yerler`, `neden` ve tanınmayan her alan burada kalır.
//   3. Haberleri baştan okur; daha önce yazılmamış olanlar için kayıt açar ya da önceki kaydın altına yorum yazar.
//   4. Takip aksıyorsa konu başına tek uyarı kaydı açar, düzelince kapatır.
//
// Durum tutmaz: bir haberin yazılıp yazılmadığını kaydın ilk satırındaki gizli işaretten anlar ve işareti yalnız işin kendi hesabı yazdıysa sayar.
// Anahtar yoktur: kimlik, GitHub'ın kısa ömürlü belgesidir. Belge ve GITHUB_TOKEN hiçbir çıktıya yazılmaz.
// Haberdeki metin Resmî Gazete'den alıntıdır; kayda etkisizleştirilerek yazılır (`etkisizlestir`, `basligaYaz`).

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const LISTE_YOLU = "docs/hukuk/abonelik.json";
/** Git'e girmeyen dosya: varsa etkilenen yerler kayda yazılmaz. */
const YEREL_LISTE_YOLU = "docs/hukuk/abonelik.yerel.json";
const ETIKET = "mevzuat";
const ISIN_HESABI = "github-actions[bot]";
/** Bir koşuda yazılan en çok haber (kayıt ve yorum). */
export const KOSU_AZAMI = 20;
export const BASLIK_AZAMI = 200;
export const GOVDE_AZAMI = 60_000;
/** Sunucuya ve GitHub'a okuma isteğinin denemeleri arasındaki bekleme (saniye). */
const DENEMELER_SN = [0, 5, 20];
const ISTEK_SURESI_MS = 20_000;
/** Liste yollanırken sunucu arşivde ad arar: ilk eşitleme uzun sürebilir. */
const LISTE_SURESI_MS = 45_000;
/** İki yazma isteğinin arası: GitHub art arda yazmayı sınırlar. */
const YAZMA_ARASI_MS = 1_000;
const SAYFA = 100;
const SAYFA_AZAMI = 1_000;
/** Art arda bu kadar yazma düşerse sorun haberde değil GitHub'dadır: kalanlar sonraki koşuya bırakılır. */
const ARDISIK_HATA_AZAMI = 3;
/** Kullanıcının elle kapattığı uyarı, sorun sürüyorsa bu kadar gün sonra yeniden açılır. */
const UYARI_SUSMA_GUNU = 7;
const GUN_MS = 86_400_000;

// --- dış metin --------------------------------------------------------------------------------------------------------

const AYIR = "\u200b";

/** Satır sonları `\n` olur; görünmez, yön değiştiren ve denetim karakterleri atılır. */
const duz = (ham) =>
  String(ham ?? "")
    .replace(/\r\n?|[\u2028\u2029\u0085\v\f]/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, (c) => (c === "\n" ? c : ""));

const kisalt = (metin, azami) => (metin.length <= azami ? metin : `${metin.slice(0, Math.max(0, azami - 1)).replace(/[\ud800-\udbff]$/, "").trimEnd()}…`);

/** GitHub'ın metnin içinde kendiliğinden tanıdıklarını böler: `@ad`, `#12`, `GH-12`, web adresi. Kayıt işaretleri de tanınmaz olur. */
const bol = (metin) =>
  metin
    .replace(/[@#]/g, `$&${AYIR}`)
    .replace(/(GH-)(?=\d)/gi, `$1${AYIR}`)
    .replace(/:\/\//g, `:${AYIR}//`)
    .replace(/www\./gi, (w) => `${w.slice(0, 3)}${AYIR}.`)
    .replace(/(mevzuat-)(?=haberi|uyari)/gi, `$1${AYIR}`);

/** Dış metnin kayıt gövdesine yazılan hâli: HTML, Markdown, bağlantı, anma ve satır başı komutu olarak okunmaz. Boş satırlar atılır. */
export function etkisizlestir(ham, azami = Infinity) {
  return kisalt(duz(ham).trim(), azami)
    .split("\n")
    .map((s) => s.replace(/ {2,}/g, " ").trim())
    .filter((s) => s !== "")
    .map((s) =>
      bol(s)
        .replace(/[\\`*_[\]~|$]/g, "\\$&")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replace(/^[-+=/]/, "\\$&")
        .replace(/^(\d+)(?=[.)])/, "$1\\"),
    )
    .join("\n");
}
const tekSatir = (ham, azami = Infinity) => etkisizlestir(duz(ham).replace(/\n/g, " "), azami);
const alinti = (ham, azami) =>
  etkisizlestir(ham, azami)
    .split("\n")
    .map((s) => `> ${s}`)
    .join("\n");

/** Kaydın başlığı düz metindir: HTML varlığı ve kaçış işareti olduğu gibi görünürdü. */
export function basligaYaz(ham) {
  const metin = bol(duz(ham).replace(/\s+/g, " ").trim())
    .replaceAll("<", "‹")
    .replaceAll(">", "›")
    .replaceAll("`", "'")
    .replaceAll("](", `]${AYIR}(`);
  return kisalt(metin, BASLIK_AZAMI);
}

/** Dosya yolu gibi projenin kendi sözü. */
const kod = (ham) => {
  const s = String(ham);
  return /[`\p{Cc}\p{Cf}]/u.test(s) ? tekSatir(s) : `\`${s}\``;
};

/** Resmî bağlantı; adres okunamıyorsa bağlantı kurulmaz. */
function baglanti(ham, ad = "resmî metin") {
  let u;
  try {
    u = new URL(ham);
  } catch {
    return `${ad}: bağlantı okunamadı`;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "") return `${ad}: bağlantı okunamadı`;
  return `[${ad}](${u.href.replace(/[()<>\\[\]]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)})`;
}

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
/** `2027-01-14` → `14 Ocak 2027`. */
function gunYaz(gun) {
  const e = /^(\d{4})-(\d{2})-(\d{2})/.exec(gun ?? "");
  const ay = e && AYLAR[Number(e[2]) - 1];
  return ay ? `${Number(e[3])} ${ay} ${e[1]}` : "günü okunamadı";
}
/** ISO an → İstanbul saatiyle `14 Ocak 2027 07.43`. */
function anYaz(iso) {
  const ms = Date.parse(iso ?? "");
  if (Number.isNaN(ms)) return null;
  const yerel = new Date(ms + 3 * 3_600_000).toISOString();
  return `${gunYaz(yerel)} ${yerel.slice(11, 16).replace(":", ".")}`;
}
const listele = (x) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} ve ${x.at(-1)}`);
const dizi = (x) => (Array.isArray(x) ? x : []);
const nesneMi = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const doluMetin = (x) => typeof x === "string" && x.trim() !== "";

// --- abonelik dosyası -------------------------------------------------------------------------------------------------

/** `contract/schemas/proje-aboneligi.schema.json`daki kalıp. */
const ADRES =
  /^tr:\/\/(?:kanun\/[0-9]+(?:\/(?:(?:ek|gecici|muvakkat|mukerrer|ek-gecici)-)?m[0-9]+(?:-[a-z]+)?(?:\/f[0-9]+(?:\/b-[a-z0-9]+(?:-[a-z0-9]+)*)?)?)?|(?:khk|cbk|yonetmelik|teblig)\/[0-9]+(?:\/(?:(?:ek|gecici|muvakkat|mukerrer|ek-gecici)-)?m[0-9]+(?:-[a-z]+)?)?)$/;
const UST_ALANLAR = ["surum", "proje", "takip", "konular", "kurullar"];
const SATIR_ALANLARI = ["adres", "ad", "yerler", "neden"];

/**
 * Projedeki dosyanın metni → sunucuya giden liste. Şemaya uymayan dosya yollanmaz.
 * @returns `hatalar` boşsa `yollanan` sunucuya gider, `takip` projenin kendi satırlarıdır. `yollanmayan`: tanınmadığı için ayıklanan alanların yeri.
 */
export function aboneligiHazirla(metin) {
  const hatalar = [];
  const yollanmayan = [];
  const bos = { yollanan: null, takip: null, hatalar, yollanmayan };
  const hata = (satir, neden) => void hatalar.push({ satir, neden });
  if (metin.trim() === "") return hata("dosya", "boş"), bos;
  let a;
  try {
    a = JSON.parse(metin.replace(/^\uFEFF/, ""));
  } catch {
    return hata("dosya", "JSON olarak okunamadı (eksik ya da fazla virgül, tırnak, ayraç olabilir)"), bos;
  }
  if (!nesneMi(a)) return hata("dosya", "en dışta { … } bekleniyor"), bos;

  for (const k of Object.keys(a)) if (!UST_ALANLAR.includes(k)) yollanmayan.push(k);
  if (a.surum !== 1) hata("surum", "1 olmalı");
  if (!doluMetin(a.proje) || a.proje.length > 100) hata("proje", "proje adı gerekli (en çok 100 karakter)");
  for (const [ad, azami] of [["takip", 500], ["konular", 50], ["kurullar", 50]]) {
    if (!Array.isArray(a[ad])) hata(ad, "liste gerekli (boş olabilir)");
    else if (a[ad].length > azami) hata(ad, `en çok ${azami} satır olabilir`);
  }
  dizi(a.takip).forEach((s, i) => {
    const yer = `takip[${i}]`;
    if (!nesneMi(s)) return hata(yer, "{ … } bekleniyor");
    for (const k of Object.keys(s)) if (!SATIR_ALANLARI.includes(k)) yollanmayan.push(`${yer}.${k}`);
    if (s.adres !== undefined && (typeof s.adres !== "string" || s.adres.length > 200 || !ADRES.test(s.adres))) hata(`${yer}.adres`, "adres tanınmadı: tr://kanun/6698 ya da tr://kanun/6698/m9 biçiminde olmalı");
    if (s.ad !== undefined && (!doluMetin(s.ad) || s.ad.length > 700)) hata(`${yer}.ad`, "ad boş olmayan bir metin olmalı (en çok 700 karakter)");
    if (s.adres === undefined && s.ad === undefined) hata(yer, "adres ya da ad gerekli");
    else if (s.ad === undefined && typeof s.adres === "string" && !s.adres.startsWith("tr://kanun/")) hata(`${yer}.ad`, "kanun dışı düzenlemede ad gerekli: Resmî Gazete numara değil ad yazar");
  });
  for (const ad of ["konular", "kurullar"])
    dizi(a[ad]).forEach((k, i) => {
      if (!doluMetin(k) || k.length > 200) hata(`${ad}[${i}]`, "boş olmayan bir metin olmalı (en çok 200 karakter)");
    });
  if (hatalar.length === 0 && [a.takip, a.konular, a.kurullar].every((l) => l.length === 0)) hata("takip", "liste boş: izlenecek satır, konu ya da kurul yok");
  if (hatalar.length > 0) return bos;
  return {
    yollanan: {
      surum: 1,
      proje: a.proje,
      takip: a.takip.map(({ adres, ad }) => ({ ...(adres !== undefined && { adres }), ...(ad !== undefined && { ad }) })),
      konular: [...a.konular],
      kurullar: [...a.kurullar],
    },
    takip: a.takip,
    hatalar,
    yollanmayan,
  };
}

function aboneligiOku(kok) {
  let ham;
  try {
    ham = readFileSync(join(kok, LISTE_YOLU));
  } catch (e) {
    return { yollanan: null, takip: null, hatalar: [{ satir: "dosya", neden: e?.code === "ENOENT" ? "bulunamadı" : "açılamadı" }], yollanmayan: [] };
  }
  try {
    return aboneligiHazirla(new TextDecoder("utf-8", { fatal: true }).decode(ham));
  } catch {
    return { yollanan: null, takip: null, hatalar: [{ satir: "dosya", neden: "UTF-8 değil" }], yollanmayan: [] };
  }
}

// --- haberdeki düzenleme ve projedeki yeri ----------------------------------------------------------------------------

function adresCoz(adres) {
  const e = /^tr:\/\/(kanun|khk|cbk|yonetmelik|teblig)\/0*(\d+)(?:\/((?:[a-z]+-){0,2}m\d+(?:-[a-z]+)?))?/.exec(adres ?? "");
  // Muvakkat, geçicinin eski yazımıdır.
  return e && { tur: e[1], no: e[2], duzenleme: `${e[1]}/${e[2]}`, madde: e[3]?.replace(/^muvakkat-/, "gecici-") ?? null };
}

const HARF = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
/** `geçici 11` → `gecici-m11`, `6/A` → `m6-a`: adresin madde parçası. */
function maddeYolu(madde) {
  const e = /^(?:(ek geçici|ek|geçici|muvakkat|mükerrer) )?(\d+)(?:\/(\p{L}+))?$/u.exec(madde);
  if (e === null) return null;
  const sade = (s) => s.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (h) => HARF[h]);
  const onek = e[1] === undefined ? "" : `${sade(e[1]).replace(" ", "-")}-`;
  return `${onek}m${e[2]}${e[3] === undefined ? "" : `-${sade(e[3])}`}`.replace(/^muvakkat-/, "gecici-");
}
/** `9` → `m.9`, `geçici 11` → `geçici m.11`. */
const maddeYaz = (madde) => String(madde).replace(/(^| )(\d+(?:\/\S+)?)$/u, "$1m.$2");

/** Düzenlemenin adı; son sözün eki sayılmaz (`Yönetmeliği` = `Yönetmelik`). */
const adAnahtari = (ad) =>
  duz(ad)
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/(yönetmeli|tebli|kararname|karar|kanun)\p{L}{0,3}$/u, "$1");

/** Kısa ad (başlıkta) ve uzun ad (gövdede). Dış metin taşıyabilir: yazılırken etkisizleştirilir. */
function duzenlemeAdi(e, uzun) {
  const a = adresCoz(e.adres);
  const ad = doluMetin(e.ad) ? duz(e.ad) : null;
  if (a === null) return ad ?? "adı okunamayan düzenleme";
  if (a.tur === "yonetmelik" || a.tur === "teblig") return ad ?? `${a.no} numaralı ${a.tur === "teblig" ? "tebliğ" : "yönetmelik"}`;
  if (!uzun) return { kanun: "", khk: "KHK ", cbk: "CBK " }[a.tur] + a.no;
  return `${a.no} sayılı ${{ kanun: "Kanun", khk: "KHK", cbk: "Cumhurbaşkanlığı Kararnamesi" }[a.tur]}${ad === null ? "" : ` (${ad})`}`;
}

const ISLEM = { degisti: "değişti", eklendi: "eklendi", kaldirildi: "kaldırıldı", iptal: "iptal edildi" };
function neOldu(e, uzun) {
  const ad = duzenlemeAdi(e, uzun);
  if (e.iliski === "dayanak") return `${ad} dayanak gösterildi`;
  if (e.butunuyle) return `${ad} ${e.islem === "iptal" ? "bütünüyle iptal edildi" : "yürürlükten kaldırıldı"}`;
  const islem = ISLEM[e.islem] ?? "değişti";
  const maddeler = dizi(e.maddeler).map(maddeYaz);
  if (maddeler.length === 0) return e.sigmayan_madde ? `${ad}: ${e.sigmayan_madde} madde ${islem}` : `${ad} değişti (hangi maddesi olduğu anlaşılamadı)`;
  const gosterilen = uzun ? maddeler : maddeler.slice(0, 5);
  const kalan = maddeler.length - gosterilen.length + (e.sigmayan_madde ?? 0);
  return `${ad} ${kalan > 0 ? `${gosterilen.join(", ")} ve ${kalan} madde daha` : listele(gosterilen)} ${islem}`;
}

/** Projenin satırı bu kaydı anlatıyor mu: adresle ve madde yoluyla, adres yoksa adla. */
function satirUyar(t, e, tur) {
  const [a, b] = [adresCoz(t.adres), adresCoz(e.adres)];
  if (a === null || b === null) return doluMetin(t.ad) && doluMetin(e.ad) && adAnahtari(t.ad) === adAnahtari(e.ad);
  if (a.duzenleme !== b.duzenleme) return false;
  if (a.madde === null || tur === "baska_madde" || e.iliski === "dayanak" || e.butunuyle || e.maddeler === null || e.sigmayan_madde) return true;
  return dizi(e.maddeler).some((m) => maddeYolu(m) === a.madde);
}

/** Sunucunun `izlenen`e yazdığı ad: boşlukları teke inmiş, en çok 200 karakter. */
const izlenenAdi = (ad) => ad.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, 200).replace(/[\ud800-\udbff]$/, "");

/**
 * Eşleşme satırının projedeki karşılığı. `satir.izlenen`, sunucunun eşlediği abonelik satırının adresidir (adresi yoksa `izlenenAdi`); önce onunla aranır. Yoksa ya da liste değiştiyse
 * satır, kaydın adresinden aranır. `satir.takip` sunucuya o gün yollanan listenin sırasıdır; ancak o satırın adı gazetenin başlığında ya da kaydın adında geçiyorsa kullanılır.
 */
function projeSatirlari(olay, satir, takip) {
  if (doluMetin(satir.izlenen)) {
    const ayni = takip.filter((t) => (doluMetin(t.adres) ? t.adres : izlenenAdi(t.ad ?? "")) === satir.izlenen);
    if (ayni.length > 0) return ayni;
  }
  const kayitlar = dizi(satir.etkilenen).flatMap((i) => olay.etkilenenler[i] ?? []);
  const bulunan = takip.filter((t) => kayitlar.some((e) => satirUyar(t, e, satir.tur)));
  if (bulunan.length > 0) return bulunan;
  const aday = takip[satir.takip];
  if (!doluMetin(aday?.ad)) return [];
  const ad = adAnahtari(aday.ad);
  return ad.length > 0 && [olay.rg.baslik, ...kayitlar.map((e) => e.ad)].some((m) => ` ${adAnahtari(m ?? "")} `.includes(` ${ad}`)) ? [aday] : [];
}

const OLASI_TURLER = new Set(["baska_madde", "dayanak", "konu"]);

function yerSatirlari(o, { takip, yerGizli }) {
  const baslik = "**Programında değdiği yer:**";
  const satirlar = dizi(o.eslesme?.satirlar).filter((s) => s.takip !== null);
  if (satirlar.length === 0) return [];
  if (takip === null) return [`${baslik} abonelik listesi okunamadığı için yazılamadı.`];
  if (yerGizli) return [`${baslik} ${yerGizli}`];
  const gorulen = new Set();
  const cikan = [];
  let kayip = 0;
  for (const olasi of [false, true]) {
    const yazilan = [];
    for (const s of satirlar.filter((x) => OLASI_TURLER.has(x.tur) === olasi)) {
      const bulunan = projeSatirlari(o.olay, s, takip);
      if (bulunan.length === 0) kayip++;
      for (const t of bulunan) {
        if (gorulen.has(t)) continue;
        gorulen.add(t);
        const yerler = dizi(t.yerler).filter(doluMetin).map(kod);
        const neden = doluMetin(t.neden) ? ` (neden: ${tekSatir(t.neden, 300)})` : "";
        yazilan.push(`${yerler.length > 0 ? yerler.join(", ") : `${tekSatir(t.adres ?? t.ad, 200)} için listede yer yazılı değil`}${neden}`);
      }
    }
    if (yazilan.length === 0) continue;
    const ad = olasi && o.eslesme.kesinlik === "kesin" ? "**Değebileceği başka yer:**" : baslik;
    cikan.push(yazilan.length === 1 ? `${ad} ${yazilan[0]}` : `${ad}\n${yazilan.map((y) => `- ${y}`).join("\n")}`);
  }
  if (kayip > 0) cikan.push(`Aboneliğin bu habere uyan ${kayip} satırının yeri bulunamadı; liste haberden sonra değişmiş olabilir.`);
  return cikan;
}

// --- kayıt metni ------------------------------------------------------------------------------------------------------

/** İşaretin içine girebilen kimlik: haber kimliklerinin olağan karakterleri dışındakiler kodlanır, işaret erken kapanamaz. */
const isaretKimligi = (id) => String(id).replace(/[^A-Za-z0-9:/_-]/g, (c) => encodeURIComponent(c).replace(/[^A-Za-z0-9%]/g, (d) => `%${d.charCodeAt(0).toString(16).toUpperCase()}`));
export const haberIsareti = (id) => `<!-- mevzuat-haberi:${isaretKimligi(id)} -->`;
/**
 * Arıza kaydının ikinci satırındaki gizli işaret: görülen anahtarlar (`kod` ya da `kod:ad`). `anahtar@gün`: şimdi var; `!anahtar@gün`: düştü. Gün, anahtarın son duyurulduğu gündür.
 */
const anahtarIsareti = (anahtarlar) => `<!-- mevzuat-kodlar:${[...anahtarlar].map(([a, { gun, var: suruyor }]) => `${suruyor ? "" : "!"}${a}@${gun}`).sort().join(",")} -->`;
/** anahtar → { gun, var } */
function anahtarlariOku(govde) {
  const yazili = /^<!-- mevzuat-uyari:[a-z]+(?: kapandi)? -->\r?\n\r?\n<!-- mevzuat-kodlar:([a-z0-9_:@!,-]*) -->/.exec(govde ?? "")?.[1] ?? "";
  return new Map(yazili.split(",").filter(Boolean).map((x) => {
    const [anahtar, gun = ""] = x.replace(/^!/, "").split("@");
    return [anahtar, { gun, var: !x.startsWith("!") }];
  }));
}
/** «Sık sık» ile düz arıza aynı sorundur: susturma ve yineleme sınırı ikisini tek anahtar sayar. */
const anahtarKodu = (kod) => kod.replace(/^sik_/, "");
/** Kalemin anahtarları: adı olan türde ad başına bir. */
const kalemAnahtarlari = (k) => (k.adlar.length > 0 ? k.adlar.map((ad) => `${anahtarKodu(k.kod)}:${ad}`) : [anahtarKodu(k.kod)]);
/** Tek başına kayıt açmayan tür (dünün dolan günlük kotası gün aşırı yinelenebilir): yalnız açık kayda girer. */
const kayitAcar = (anahtar) => !anahtar.startsWith("kota_dolu_dun");
/** Aynı anahtar bu kadar günde en çok bir kez yorum olur: gidip gelen kaynak e-posta yağdırmasın. */
const YINELEME_GUNU = 7;
const uyariIsareti = (konu, kapandi = false) => `<!-- mevzuat-uyari:${konu}${kapandi ? " kapandi" : ""} -->`;
/** Yalnız ilk satır okunur: alıntı oraya giremez. */
const haberIsaretiOku = (govde) => /^<!-- mevzuat-haberi:(\S+) -->/.exec(govde ?? "")?.[1] ?? null;
const uyariIsaretiOku = (govde) => {
  const e = /^<!-- mevzuat-uyari:([a-z]+)( kapandi)? -->/.exec(govde ?? "");
  return e && { konu: e[1], kapandi: e[2] !== undefined };
};

const TUR_ADI = {
  kanun_degisikligi: "Kanun değişikliği",
  yeni_kanun: "Yeni kanun",
  khk: "Kanun hükmünde kararname",
  cbk: "Cumhurbaşkanlığı kararnamesi",
  cb_karari: "Cumhurbaşkanı kararı",
  yonetmelik: "Yönetmelik",
  teblig: "Tebliğ",
  kurul_karari: "Kurul kararı",
  aym_iptal: "Anayasa Mahkemesi iptal kararı",
};
const BILINMEYEN = {
  madde: "hangi maddenin değiştiği anlaşılamadı",
  duzenleme: "hangi düzenlemenin değiştiği anlaşılamadı",
  metin: "gazetedeki metin okunamadı",
  yururluk: "yürürlük günü okunamadı",
};
/** Kesin nedenler önce yazılır. */
const ESLESME_NEDENI = {
  butunuyle: "izlediğiniz düzenlemenin tamamı kaldırıldı ya da iptal edildi",
  madde: "izlediğiniz bir maddede değişiklik var",
  kanun: "izlediğiniz düzenlemede değişiklik var",
  ad: "izlediğiniz düzenlemenin adı bu yayımda geçiyor",
  madde_belirsiz: "izlediğiniz düzenleme değişti, en az bir değişikliğin maddesi anlaşılamadı",
  kurul: "izlediğiniz bir kurulun kararı",
  baska_madde: "izlediğiniz düzenlemenin başka bir maddesi değişti ya da yeni madde eklendi",
  dayanak: "izlediğiniz düzenlemeye dayanılarak çıkarıldı",
};
const eslesmeNedeni = (s) => (s.tur === "konu" ? (s.takip === null ? "izlediğiniz bir konu sözü başlıkta geçiyor" : "izlediğiniz düzenleme olabilir, aynısı olduğu anlaşılamadı") : ESLESME_NEDENI[s.tur]);
function nedenYaz(o) {
  const satirlar = dizi(o.eslesme?.satirlar);
  const nedenler = [false, true].map((olasi) => [...new Set(satirlar.filter((s) => OLASI_TURLER.has(s.tur) === olasi).map(eslesmeNedeni).filter(Boolean))]);
  const [kesin, olasi] = nedenler.map((n) => n.join("; "));
  if (kesin === "" && olasi === "") return [];
  return [`**Neden geldi:** ${kesin === "" ? olasi : `${kesin}${olasi === "" ? "" : `. Ayrıca: ${olasi}`}`}.`];
}

/** Metin kesik okunduysa okunan bölüm haberdedir. */
const bolumuOkundu = (olay) => olay.etkilenenler.some((e) => doluMetin(e.simdi)) || doluMetin(olay.yururluk?.alinti) || doluMetin(olay.yururluk?.gun);
const bilinmeyenYaz = (olay) => listele(olay.bilinmeyenler.map((b) => (b === "metin" && bolumuOkundu(olay) ? "gazetedeki metnin bir bölümü okunamadı" : (BILINMEYEN[b] ?? tekSatir(b)))));

function degistirenAdi(d) {
  if (!nesneMi(d)) return null;
  if (d.tur === "aym") return `Anayasa Mahkemesi ${d.no}`;
  return `${d.no} sayılı ${{ kanun: "Kanun", khk: "KHK", cbk: "Cumhurbaşkanlığı Kararnamesi" }[d.tur] ?? "düzenleme"}`;
}
const gazeteYeri = (rg) => `Resmî Gazete ${gunYaz(rg.gun)}${rg.mukerrer ? ` (${rg.mukerrer}. mükerrer)` : ""}, ${rg.sira}. sıra`;
const kunye = ({ rg, degistiren }) => [gazeteYeri(rg), ...[degistirenAdi(degistiren)].filter(Boolean).map((x) => tekSatir(x)), baglanti(rg.resmi_link)].join(" · ");

/** Eşleşmenin dayandığı kayıtların sırası; satırlar hiçbir kayda dayanmıyorsa (konu, kurul) hepsi. */
function ilgiliSiralar(o) {
  const dayanilan = new Set(dizi(o.eslesme?.satirlar).flatMap((s) => dizi(s.etkilenen)));
  return o.olay.etkilenenler.map((_, i) => i).filter((i) => dayanilan.size === 0 || dayanilan.has(i));
}

const NOT_KISALDI = "metin kısaltıldı, tamamı resmî metindedir";
function eskidenYaz(e, eski, n) {
  const kanunMu = adresCoz(e.adres)?.tur === "kanun";
  if (!doluMetin(eski?.metin)) {
    if (eski?.kisaltildi) return "**Eskiden:** eski metin bu habere sığmadı.";
    return `**Eskiden:** eski metin bu haberde yok (arşivde olmayabilir ya da o an okunamamış olabilir${e.islem === "eklendi" ? "; yeni eklenen hükmün eski metni de olmayabilir" : ""}).`;
  }
  const notlar = [`metnin günü: ${eski.metin_gunu ? gunYaz(eski.metin_gunu) : "bilinmiyor"}`];
  if (eski.son_degisiklik) notlar.push(`metindeki son değişiklik: ${gunYaz(eski.son_degisiklik)}`);
  else if (!kanunMu) notlar.push("metnin taşıdığı son değişiklik bilinmiyor");
  if (eski.bekleyen_degistiren) notlar.push(`arşivdeki metin ${tekSatir(eski.bekleyen_degistiren)} sayılı değişiklikten öncedir`);
  if (eski.kisaltildi) notlar.push(NOT_KISALDI);
  return `**Eskiden** (${notlar.join("; ")}):\n${alinti(eski.metin, n)}`;
}
function simdiYaz(e, n) {
  if (doluMetin(e.simdi)) return `**Şimdi**${e.kisaltildi ? ` (${NOT_KISALDI})` : ""}:\n${alinti(e.simdi, n)}`;
  if (e.kisaltildi) return "**Şimdi:** yeni metin bu habere sığmadı, resmî metindedir.";
  if (e.islem === "kaldirildi") return "**Şimdi:** yürürlükten kaldırıldı.";
  if (e.islem === "iptal") return "**Şimdi:** iptal edildi.";
  return "**Şimdi:** yeni metin okunamadı, resmî metindedir.";
}
function yururlukYaz(y, n) {
  const parcalar = [];
  if (y?.gun) parcalar.push(`**Yürürlük:** ${gunYaz(y.gun)}`);
  if (doluMetin(y?.alinti)) parcalar.push(`${y.gun ? "**Yürürlük hükmü**" : "**Yürürlük**"}${y.kisaltildi ? ` (${NOT_KISALDI})` : ""}:\n${alinti(y.alinti, n)}`);
  if (parcalar.length === 0) parcalar.push(y?.kisaltildi ? "**Yürürlük:** hüküm bu habere sığmadı, resmî metindedir." : "**Yürürlük:** günü okunamadı, resmî metindedir.");
  return parcalar;
}

/** Bir olayın bütün ayrıntısı, paragraf paragraf. */
function olayYaz(o, baglam, n) {
  const { olay } = o;
  const p = [kunye(olay), `${TUR_ADI[olay.tur] ?? "Düzenleme"}: «${tekSatir(olay.rg.baslik, n)}»${olay.rg.kisaltildi ? ` (${NOT_KISALDI})` : ""}`];
  if (dizi(olay.bilinmeyenler).length > 0) p.push(`**Anlaşılamayan:** ${bilinmeyenYaz(olay)}. Bu haber eksiktir.`);
  p.push(...nedenYaz(o));
  const ilgili = ilgiliSiralar(o);
  for (const i of ilgili) {
    const e = olay.etkilenenler[i];
    p.push(`**${tekSatir(neOldu(e, true), n)}**`);
    if (e.iliski !== "dayanak") p.push(eskidenYaz(e, dizi(o.eskiden)[i], n), simdiYaz(e, n));
  }
  p.push(...yururlukYaz(olay.yururluk, n), ...yerSatirlari(o, baglam));
  const digerleri = [...olay.etkilenenler.filter((_, i) => !ilgili.includes(i)).map((e) => tekSatir(neOldu(e, false), 300)), ...dizi(o.diger_adresler).map((a) => tekSatir(duzenlemeAdi({ adres: a }, true)))];
  if (digerleri.length > 0) p.push(`Aynı yayımda ayrıca: ${digerleri.join("; ")}.`);
  if (o.sigmayan_kayit) p.push(`Bu habere sığmayan ${o.sigmayan_kayit} düzenleme daha var; hepsi resmî metindedir.`);
  if (o.sigmayan_satir) p.push(`Aboneliğinizin ${o.sigmayan_satir} satırı daha bu yayıma uyuyor; habere sığmadı.`);
  return p;
}

/** Günün olası haberinde bir olay: kısa, alıntısız. */
function olasiYaz(o, baglam, n) {
  const { olay } = o;
  const degisenler = ilgiliSiralar(o).map((i) => olay.etkilenenler[i]).filter((e) => e.iliski !== "dayanak");
  const onceki = baglam.kayitNo?.(o.onceki);
  return [
    `### ${tekSatir(olay.rg.baslik, Math.min(n, 300))}`,
    kunye(olay),
    ...nedenYaz(o),
    ...(degisenler.length > 0 ? [`**Ne oldu:** ${tekSatir(degisenler.map((e) => neOldu(e, false)).join("; "), n)}.`] : []),
    ...(dizi(olay.bilinmeyenler).length > 0 ? [`**Anlaşılamayan:** ${bilinmeyenYaz(olay)}.`] : []),
    ...yururlukYaz(olay.yururluk, n),
    ...yerSatirlari(o, baglam),
    ...(o.sigmayan_kayit || o.sigmayan_satir ? ["Bu yayımın ayrıntısı habere sığmadı; tamamı resmî metindedir."] : []),
    ...(onceki === undefined ? [] : [`Metni okunamamışken açılan kayıt: #${onceki}`]),
  ];
}

/** Haftalık listede, fihristi okunamadığı için kalemi bilinmeyen gün. */
const yalnizGun = (k) => !doluMetin(k.baslik);
function kalemlerYaz(haber, baglam, n) {
  const satirlar = dizi(haber.kalemler).map((k) => {
    const onceki = baglam.kayitNo?.(k.onceki);
    const ne = [k.baslik, k.aciklama].filter(doluMetin).map((x) => tekSatir(x, n)).join(" · ") || "bu günün gazetesi okunamadı";
    return `- ${gunYaz(k.gun)}: ${ne}${doluMetin(k.resmi_link) ? ` · ${baglanti(k.resmi_link)}` : ""}${onceki === undefined ? "" : ` · önceki kayıt: #${onceki}`}`;
  });
  return [...(satirlar.length > 0 ? [satirlar.join("\n")] : []), ...(haber.sigmayan ? [`Listeye sığmayan ${haber.sigmayan} kalem daha var: bu liste eksiktir.`] : [])];
}

/** `…:islendi-kanun-6698` ve `…:eski-kanun-6698`: hangi düzenlemenin metnine bakıldığı kimliktedir. */
function islenmeOku(id) {
  const e = /:(islendi|eski)-(kanun|khk|cbk|yonetmelik|teblig)-(\d+)$/.exec(id);
  return { eski: e?.[1] === "eski", adres: e === null ? null : `tr://${e[2]}/${e[3]}` };
}
function islendiYaz(haber, baglam, n) {
  const { eski, adres } = islenmeOku(haber.id);
  const olaylar = dizi(haber.olaylar);
  const kayitlar = olaylar.flatMap((o) => o.olay.etkilenenler.map((e, i) => ({ e, metin: dizi(o.eskiden)[i] }))).filter(({ e }) => (adres === null ? e.iliski !== "dayanak" : e.adres === adres));
  const adlar = kayitlar.length > 0 ? [...new Set(kayitlar.map(({ e }) => duzenlemeAdi(e, true)))] : [adres === null ? "Düzenleme" : duzenlemeAdi({ adres }, true)];
  return [
    `**${tekSatir(listele(adlar), n)}:** ${eski ? "kaynak hâlâ eski metni veriyor; yayımlanan değişiklik birleştirilmiş metinde henüz görünmüyor." : "yayımlanan değişiklik kaynağın birleştirilmiş metnine işlendi."}`,
    ...olaylar.map((o) => kunye(o.olay)),
    ...kayitlar.flatMap(({ e, metin }) => (doluMetin(metin?.metin) ? [`**${tekSatir(neOldu(e, false), n)}.** Arşivdeki metin (metnin günü: ${metin.metin_gunu ? gunYaz(metin.metin_gunu) : "bilinmiyor"}${metin.kisaltildi ? `; ${NOT_KISALDI}` : ""}):\n${alinti(metin.metin, n)}`] : [])),
    ...olaylar.flatMap((o) => yerSatirlari(o, baglam)),
  ];
}

function haberBasligi(haber) {
  const olaylar = dizi(haber.olaylar);
  const kalemSayisi = dizi(haber.kalemler).length + (haber.sigmayan ?? 0);
  if (haber.asama === "olasilar") {
    const gunler = [...new Set(olaylar.map((o) => o.olay.rg.gun))].sort();
    return `İlgili olabilecek ${olaylar.length + kalemSayisi} yayım: Resmî Gazete ${gunler.length > 1 ? `${gunYaz(gunler[0])} – ${gunYaz(gunler.at(-1))}` : gunYaz(gunler[0])}`;
  }
  if (haber.asama === "okunamayanlar") {
    const gun = dizi(haber.kalemler).filter(yalnizGun).length;
    // «Okunamayan kalem» denmez: `proje_takip durum` o adla bugüne kadarkilerin hepsini sayar, buradakiler izlenen satırlarla eşleşmeyen yenileridir.
    return `Resmî Gazete'de ${[kalemSayisi - gun > 0 || gun === 0 ? `izlediklerinizle ilgisi anlaşılamayan ${kalemSayisi - gun} kalem` : "", gun > 0 ? `okunamayan ${gun} gün` : ""].filter(Boolean).join(" ve ")}`;
  }
  const o = olaylar[0];
  if (haber.asama === "deneme") return o === undefined ? "Deneme: mevzuat takibi kuruldu" : `Deneme: ${olayBasligi(o)}`;
  if (haber.asama === "islendi") {
    const { eski, adres } = islenmeOku(haber.id);
    const e = o?.olay.etkilenenler.find((x) => x.adres === adres) ?? { adres };
    return `${duzenlemeAdi(e, false)}: ${eski ? "kaynak hâlâ eski metni veriyor" : "değişiklik metne işlendi"}`;
  }
  return o === undefined ? "Mevzuat haberi" : olayBasligi(o);
}
/** `6698 m.9 değişti`; torba kanunda sığdığı kadarı sayılır. */
function olayBasligi(o) {
  const degisenler = ilgiliSiralar(o).map((i) => o.olay.etkilenenler[i]).filter((e) => e.iliski !== "dayanak");
  const metinsiz = dizi(o.olay.bilinmeyenler).includes("metin") ? (bolumuOkundu(o.olay) ? " (metnin bir bölümü okunamadı)" : " (metni okunamadı)") : "";
  if (degisenler.length === 0) return `${TUR_ADI[o.olay.tur] ?? "Düzenleme"}${metinsiz}: ${o.olay.rg.baslik}`;
  const parcalar = degisenler.map((e) => neOldu(e, false));
  let kac = 1;
  while (kac < parcalar.length && parcalar.slice(0, kac + 1).join("; ").length <= BASLIK_AZAMI - 50) kac++;
  return `${parcalar.slice(0, kac).join("; ")}${kac < parcalar.length ? ` ve ${parcalar.length - kac} değişiklik daha` : ""}${metinsiz}`;
}

function haberParagraflari(haber, baglam, n) {
  const p = [];
  if (haber.asama === "deneme") p.push("**Bu bir denemedir.** Kurulumun çalıştığını gösterir; gerçek bir değişiklik haberi değildir.");
  if (baglam.ayriOnceki !== undefined) p.push(`Bu haber #${baglam.ayriOnceki} kaydının devamıdır; o kaydın altına yazılamadığı için ayrı açıldı.`);
  if (haber.abonelikten_once) p.push("Bu yayım, abonelik satırı eklenmeden öncedir.");
  if (haber.asama === "islendi") p.push(...islendiYaz(haber, baglam, n));
  else if (haber.asama === "olasilar") {
    p.push("Aşağıdakiler izlediğiniz konularla ilgili **olabilir**; kesin eşleşme değildir.");
    for (const o of dizi(haber.olaylar)) p.push(...olasiYaz(o, baglam, n));
    if (dizi(haber.kalemler).length > 0) p.push("### Ayrıntısı sığmayanlar");
    p.push(...kalemlerYaz(haber, baglam, n));
  } else if (haber.asama === "okunamayanlar") {
    p.push("Aşağıdakiler okunamadı ya da hangi düzenlemeye değdikleri çıkarılamadı. İzlediğiniz bir düzenlemeyle ilgili olabilirler.", ...kalemlerYaz(haber, baglam, n));
    if (!dizi(haber.kalemler).every(yalnizGun)) p.push("Bu listede izlediğiniz satırlarla eşleşmeyen ve son listeden sonra gelen kalemler var. `proje_takip` `durum` yanıtındaki «metni okunamadı» sayısı ise bugüne kadar metni okunamayan bütün kalemlerdir.");
  } else {
    for (const o of dizi(haber.olaylar)) p.push(...olayYaz(o, baglam, n));
    p.push(...kalemlerYaz(haber, baglam, n));
  }
  return p;
}

const INCELEME = "İncelemek için Claude Code'a bu kaydın numarasını yazın: «… numaralı mevzuat kaydını incele».";
const ACIKLAMA = "<sub>Bu kaydı mevzuat takibi yazdı. Değişikliği bildirir, hukuki değerlendirme içermez. `mevzuat` etiketini kaldırmayın: haberin yazıldığı ondan anlaşılır.</sub>";

/** Paragrafları sınıra sığdırır: önce alıntılar kısalır. İşaret ve künye baştadır, hiç düşmez. */
function sigdir(isaret, kur) {
  const son = [INCELEME, ACIKLAMA];
  const birlestir = (p) => [isaret, ...p, ...son].join("\n\n");
  for (const n of [Infinity, 1_500, 600, 200, 60]) {
    const govde = birlestir(kur(n));
    if (govde.length <= GOVDE_AZAMI) return govde;
  }
  const kalan = [];
  let boy = birlestir([]).length + 100;
  for (const p of kur(60)) {
    if (boy + p.length + 2 > GOVDE_AZAMI) break;
    kalan.push(p);
    boy += p.length + 2;
  }
  return birlestir([...kalan, "Kayıt burada kesildi: haberin tamamı sığmadı."]);
}

/**
 * Haberin kaydı. `takip`: projenin `abonelik.json`daki satırları, liste okunamadıysa null. `ayriOnceki`: altına yorum yazılamayan önceki kayıt. `yerGizli`: etkilenen yerler yazılmayacaksa yerine geçen söz, yoksa false. `kayitNo(id)`: o haberin yazıldığı kaydın numarası.
 * Biçimi okunamayan haber de düşmez: kimliğiyle kısa bir kayıt olur.
 */
export function kayitKur(haber, baglam) {
  const etiketler = haber.asama === "deneme" ? [ETIKET, "deneme"] : [ETIKET];
  try {
    return { baslik: basligaYaz(haberBasligi(haber)), govde: sigdir(haberIsareti(haber.id), (n) => haberParagraflari(haber, baglam, n)), etiketler };
  } catch {
    const p = ["Bir mevzuat haberi geldi ama bu betik biçimini okuyamadı. Haberin kendisi sunucudadır; Claude Code'da `proje_takip` aracının `yeni` işlemi gösterir. Betiğin yeni sürümü gerekiyor olabilir."];
    return { baslik: "Mevzuat haberi: biçimi okunamadı", govde: sigdir(haberIsareti(haber.id), () => p), etiketler };
  }
}

/** GitHub'ın ayrıntılısını kabul etmediği haberin en yalın kaydı: işaret, başlık, resmî bağlantı. Kaydın başlığında dış metin yoktur. */
function yalinKayit(haber, onceki) {
  const kalemler = [...dizi(haber.olaylar).map((o) => o?.olay?.rg), ...dizi(haber.kalemler)].filter(nesneMi).slice(0, 20);
  const govde = [
    haberIsareti(haber.id),
    `**${tekSatir(guvenliBaslik(haber), 100)}**`,
    ...(kalemler.length > 0 ? [kalemler.map((k) => `- ${gunYaz(k.gun)}: ${baglanti(k.resmi_link)}`).join("\n")] : []),
    ...(onceki === undefined ? [] : [`Önceki kayıt: #${onceki}`]),
    "GitHub bu haberin ayrıntılı kaydını kabul etmedi. Ayrıntısını Claude Code'da `proje_takip` aracının `yeni` işlemi gösterir.",
  ].join("\n\n");
  return { baslik: `Mevzuat haberi${kalemler.length > 0 ? `: Resmî Gazete ${gunYaz(kalemler[0].gun)}` : ""}`, govde, etiketler: haber.asama === "deneme" ? [ETIKET, "deneme"] : [ETIKET] };
}
function guvenliBaslik(haber) {
  try {
    return kisalt(haberBasligi(haber), BASLIK_AZAMI);
  } catch {
    return "Mevzuat haberi";
  }
}

// --- uyarılar ---------------------------------------------------------------------------------------------------------

const UYARILAR = {
  liste: { baslik: "Mevzuat takibi: liste okunamadı", duzeldi: "Düzeldi: liste okundu ve sunucuya yollandı." },
  izlenmeyen: { baslik: "Mevzuat takibi: listenin bir bölümü izlenmiyor", duzeldi: "Düzeldi: listedeki bütün satırlar izleniyor." },
  sunucu: { baslik: "Mevzuat takibi: sunucuya ulaşılamadı", duzeldi: "Düzeldi: sunucuya ulaşıldı. Arada çıkan haberler bu koşuda alındı." },
  gazete: { baslik: "Mevzuat takibi çalışmıyor: Resmî Gazete okunamıyor", duzeldi: "Düzeldi: Resmî Gazete yeniden okunuyor." },
  program: { baslik: "Mevzuat takibi: programa ulaşılamadı", duzeldi: "Düzeldi: programa bekleyen ya da teslim edilemeyen haber yok." },
  ariza: { baslik: "Düstur sunucusunda arıza", duzeldi: "Düzeldi: sunucu arıza bildirmiyor." },
  bakim: { baslik: "Düstur: bakım günü yaklaşıyor", duzeldi: "Bekleyen bakım günü kalmadı." },
};

const hataListesi = (hatalar) => dizi(hatalar).slice(0, 50).map((h) => `- ${kod(h?.satir ?? "?")}: ${tekSatir(h?.neden, 500)}`).join("\n");
/** `durum`: sunucuya ulaşılamadıysa null; o zaman orada bir liste olup olmadığı bilinmez. */
function listeUyarisi(neden, hatalar, durum) {
  const eskisi = !nesneMi(durum?.abonelik)
    ? "Sunucuda daha önce yollanmış bir liste varsa haberler onunla gelir; yoksa **hiçbir düzenleme izlenmiyor**."
    : durum.abonelik.guncelleme === null
      ? "Sunucuya daha önce liste yollanmamış: şu an **hiçbir düzenleme izlenmiyor**."
      : `Sunucu, elindeki **eski** listeyle haber vermeyi sürdürüyor: \`${LISTE_YOLU}\` dosyasına sonradan eklenenler izlenmiyor.`;
  return [neden, hataListesi(hatalar), eskisi].filter(Boolean).join("\n\n");
}

/** Sunucunun arıza kaydından bir konunun kalemleri (`bakim`: hatırlatmalar, `ariza`: kalanı); boşsa false. */
function arizaUyarisi(arizalar, konu) {
  const kalemler = arizalar
    .filter((a) => nesneMi(a) && doluMetin(a.ne) && (a.tur === "hatirlatma") === (konu === "bakim"))
    .slice(0, 30)
    .map((a) => ({
      kod: /^[a-z0-9_]{1,40}$/.test(a.kod) ? a.kod : "diger",
      adlar: dizi(a.adlar).filter((ad) => typeof ad === "string" && /^[a-z0-9_]{1,60}$/.test(ad)).slice(0, 100),
      satir: `- ${tekSatir(a.ne, 300)} (ilk gün: ${gunYaz(a.ilk_gun)})${doluMetin(a.ne_yapmali) ? `. ${tekSatir(a.ne_yapmali, 300)}` : ""}`,
    }));
  if (kalemler.length === 0) return false;
  return { giris: konu === "bakim" ? "Günü yaklaşan ya da geçen bakım işleri:" : "Sunucu şu sorunları bildiriyor:", kalemler };
}

const gunleriYaz = (gunler) => `${gunler.slice(0, 30).map(gunYaz).join(", ")}${gunler.length > 30 ? ` ve ${gunler.length - 30} gün daha` : ""}`;
/** Okuma durduysa uyarının metni. Yeniden okunuyorsa kapanış sözü: tek tek okunamayan günler ayrı uyarı olmaz, sunucu onları haftalık listede bildirir. */
function gazeteUyarisi(g) {
  const acik = dizi(g.acik_gunler);
  if (g.takip_calismiyor !== true) return { duzeldi: `${UYARILAR.gazete.duzeldi}${acik.length > 0 ? ` Şu günler hâlâ okunamadı: ${gunleriYaz(acik)}; kapanmayan gün haftalık listede bir kez bildirilir.` : ""}` };
  return [
    `Sunucu 36 saattir Resmî Gazete'yi okuyamadı. Son okuma: ${anYaz(g.son_okuma) ?? "hiç olmadı"}.`,
    ...(acik.length > 0 ? [`Henüz okunamayan günler: ${gunleriYaz(acik)}.`] : []),
    "Bu sürede haber gelmemesi, değişiklik olmadığı anlamına **gelmez**. Okuma düzelince eksik günler sırayla okunur ve haberleri yazılır.",
  ].join("\n\n");
}

/** Programın adresi yalnız ana makine adıyla yazılır; yolu gizli olabilir. `adresGizli` ise o da yazılmaz: uç, kimliğinin sonuyla ayırt edilir. */
function programUyarisi(teslimat, adresGizli) {
  const satirlar = dizi(teslimat?.uclar).flatMap((u) => {
    const s = [];
    if (u.durum === "dogrulanamadi") s.push("adres doğrulanamadı: program sınama mesajına beklenen yanıtı vermedi");
    if (u.durum === "kapali") s.push("adres kapandı: program 410 döndürdü");
    if (u.dogrulama_bekleyen > 0) s.push(`${u.dogrulama_bekleyen} haber adresin doğrulanmasını bekliyor`);
    if (u.teslim_edilemeyen > 0) s.push(`${u.teslim_edilemeyen} haber teslim edilemedi`);
    if (s.length === 0) return [];
    let makine = null;
    try {
      makine = adresGizli ? null : new URL(u.url).hostname;
    } catch {
      // adres okunamadı: uç kimliğinin sonu yeter
    }
    return [`- ${makine === null ? "" : `${kod(makine)}, `}uç …${tekSatir(String(u.uc).slice(-4))}: ${s.join("; ")}${doluMetin(u.son_neden) ? `. Son neden: ${kod(u.son_neden)}` : ""}`];
  });
  if (satirlar.length === 0) return null;
  return ["Programa yollanan mesajlar ulaşmıyor:", satirlar.join("\n"), "Haberler kaybolmadı: GitHub kayıtları açılmayı sürdürüyor. Teslim edilemeyenler `proje_takip` aracının `yeniden_yolla` işlemiyle yeniden yollanabilir."].join("\n\n");
}

// --- ağ ---------------------------------------------------------------------------------------------------------------

/** İletisi çıktıya ve kayda yazılabilir: adres, belge ve yanıt gövdesi taşımaz. */
class AgHatasi extends Error {
  /** @param kod GitHub'ın ya da sunucunun kesin yanıtı; bağlantı hatasında ve 5xx'te null: isteğin işlenip işlenmediği bilinmez. */
  constructor(ileti, kod = null) {
    super(ileti);
    this.kod = kod;
  }
}
/** Etiketi konamayan kayıt sonraki koşuda bulunamaz: her koşuda yenisi açılmasın diye yazma bütünüyle durur. */
class EtiketHatasi extends AgHatasi {}
/** Taşınmış ya da silinmiş kayıt. */
const kayitYok = (e) => e instanceof AgHatasi && [404, 410].includes(e.kod);
/** Altına yazılamayan kayıt: kilitli de olabilir. Yalnız YAZMADA sorulur; okumada 403 hız sınırı ya da izindir, orada yorum olabilir. */
const yazilamazKayit = (e) => kayitYok(e) || (e instanceof AgHatasi && e.kod === 403);

/** @returns `{ kod, veri, basliklar }`; `veri` JSON değilse undefined. Ağ hatasında, 429 ve 5xx'te yeniden denenir. */
async function iste({ getir, bekle }, ad, url, secenek, denemeler = DENEMELER_SN, sure = ISTEK_SURESI_MS) {
  let neden = "";
  let sonKod = null;
  for (const sn of denemeler) {
    if (sn > 0) await bekle(sn * 1_000);
    sonKod = null;
    try {
      const yanit = await getir(url, { redirect: "error", signal: AbortSignal.timeout(sure), ...secenek });
      const metin = await yanit.text();
      if (yanit.status !== 429 && yanit.status < 500) {
        let veri;
        try {
          veri = JSON.parse(metin);
        } catch {
          // JSON olmayan yanıtı çağıran değerlendirir
        }
        return { kod: yanit.status, veri, basliklar: yanit.headers };
      }
      neden = `HTTP ${yanit.status}`;
      if (yanit.status === 429) sonKod = 429;
    } catch (e) {
      neden = e?.name === "TimeoutError" ? "zaman aşımı" : "bağlantı kurulamadı";
    }
  }
  throw new AgHatasi(`${ad}: ${neden}${denemeler.length > 1 ? ` (${denemeler.length} deneme)` : ""}`, sonKod);
}

function githubKur(ag, ortam) {
  const kok = `${(ortam.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "")}/repos/${ortam.GITHUB_REPOSITORY}`;
  const basliklar = { authorization: `Bearer ${ortam.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "mevzuat-takip" };
  let yazildi = false;
  /** Sayfaların hepsi; biri bile okunamazsa hata. */
  async function hepsi(ad, yol) {
    const cikan = [];
    for (let sayfa = 1; sayfa <= SAYFA_AZAMI; sayfa++) {
      const { kod: durum, veri, basliklar: gelen } = await iste(ag, ad, `${kok}${yol}${yol.includes("?") ? "&" : "?"}per_page=${SAYFA}&page=${sayfa}`, { headers: basliklar });
      if (durum !== 200 || !Array.isArray(veri)) throw new AgHatasi(`${ad}: HTTP ${durum}`, durum);
      cikan.push(...veri);
      if (veri.length < SAYFA && !/rel="next"/.test(gelen?.get?.("link") ?? "")) return cikan;
    }
    throw new AgHatasi(`${ad}: çok uzun`);
  }
  /** Yazma yeniden denenmez: yanıtı kaybolan istek yerine ulaşmış olabilir, sonraki koşu listeden görür. */
  async function yolla(ad, method, yol, govde) {
    if (yazildi) await ag.bekle(YAZMA_ARASI_MS);
    yazildi = true;
    const { kod: durum, veri } = await iste(ag, ad, `${kok}${yol}`, { method, headers: { ...basliklar, "content-type": "application/json" }, body: JSON.stringify(govde) }, [0]);
    if (durum < 200 || durum > 299) throw new AgHatasi(`${ad}: HTTP ${durum}`, durum);
    return veri;
  }
  return {
    kayitlar: async () => (await hepsi("kayıt listesi", `/issues?labels=${ETIKET}&state=all&sort=created&direction=asc`)).filter((k) => k.pull_request === undefined && k.user?.login === ISIN_HESABI),
    yorumlar: async (no) => (await hepsi("yorum listesi", `/issues/${no}/comments`)).filter((y) => y.user?.login === ISIN_HESABI),
    async kayitAc({ baslik, govde, etiketler }) {
      const k = await yolla("kayıt açma", "POST", "/issues", { title: baslik, body: govde, labels: etiketler });
      if (!Number.isInteger(k?.number)) throw new AgHatasi("kayıt açma: yanıt okunamadı");
      // Etiketsiz kayıt sonraki koşuda bulunamaz, haber her koşuda yeniden yazılırdı.
      if (Array.isArray(k.labels) && !k.labels.some((e) => (e?.name ?? e) === ETIKET)) throw new EtiketHatasi(`kayıt açma: #${k.number} kaydına ${ETIKET} etiketi konamadı`);
      return k;
    },
    yorumYaz: (no, govde) => yolla("yorum yazma", "POST", `/issues/${no}/comments`, { body: govde }),
    kayitDegistir: (no, alanlar) => yolla("kayıt güncelleme", "PATCH", `/issues/${no}`, alanlar),
  };
}

/** Sunucunun reddi: 401, 403, 404… Sunucunun `hata`sı sabit koddur; iletiye yalnız o biçimdeyse girer. */
class SunucuReddi extends AgHatasi {
  constructor(ad, durum, veri) {
    super(`${ad}: HTTP ${durum}${/^[a-z_]{1,40}$/.test(veri?.hata) ? ` ${veri.hata}` : ""}`, durum);
    this.veri = nesneMi(veri) ? veri : {};
  }
}

function sunucuKur(ag, ortam) {
  let kok = null;
  try {
    const u = new URL(ortam.BILDIRIM_ADRESI);
    if (u.protocol === "https:") kok = u.origin;
  } catch {
    // aşağıda söylenir
  }
  let belge;
  /** GitHub'ın kısa ömürlü kimlik belgesi; hedef kitlesi sunucunun kökenidir. */
  async function belgeAl() {
    if (kok === null) throw new AgHatasi("`BILDIRIM_ADRESI` depo değişkeni yok ya da https adresi değil");
    if (!ortam.ACTIONS_ID_TOKEN_REQUEST_URL || !ortam.ACTIONS_ID_TOKEN_REQUEST_TOKEN) throw new AgHatasi("GitHub kimlik belgesi vermedi: iş dosyasında `id-token: write` izni yok");
    const url = new URL(ortam.ACTIONS_ID_TOKEN_REQUEST_URL);
    url.searchParams.set("audience", kok);
    const { kod: durum, veri } = await iste(ag, "kimlik belgesi", url.href, { headers: { authorization: `Bearer ${ortam.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`, accept: "application/json" } });
    if (durum !== 200 || !doluMetin(veri?.value)) throw new AgHatasi(`kimlik belgesi: HTTP ${durum}`);
    return veri.value;
  }
  async function sor(ad, method, yol, govde, sure) {
    belge ??= await belgeAl();
    const { kod: durum, veri } = await iste(ag, ad, `${kok}${yol}`, {
      method,
      headers: { authorization: `Bearer ${belge}`, accept: "application/json", "user-agent": "mevzuat-takip", ...(govde !== undefined && { "content-type": "application/json" }) },
      ...(govde !== undefined && { body: JSON.stringify(govde) }),
    }, DENEMELER_SN, sure);
    if (durum !== 200) throw new SunucuReddi(ad, durum, veri);
    if (!nesneMi(veri)) throw new AgHatasi(`${ad}: yanıt okunamadı`);
    return veri;
  }
  return {
    listeYolla: (abonelik) => sor("liste yollama", "PUT", "/v1/abonelik", abonelik, LISTE_SURESI_MS),
    /** Baştan sona bütün sayfalar. Yarıda kesilirse okunanlar `haberler`dedir, nedeni `hata`dadır. */
    async haberler() {
      const cikan = { haberler: [], durum: null, hata: null };
      try {
        for (let sonra = 0, sayfa = 0; ; sayfa++) {
          const s = await sor("haber okuma", "GET", `/v1/haberler?sonra=${sonra}`);
          if (!Array.isArray(s.haberler) || !Number.isSafeInteger(s.son) || s.haberler.some((h) => !doluMetin(h?.haber?.id))) throw new AgHatasi("haber okuma: yanıt okunamadı");
          cikan.haberler.push(...s.haberler.map((h) => h.haber));
          cikan.durum = nesneMi(s.durum) ? s.durum : null;
          if (s.dahasi !== true) return cikan;
          if (s.son <= sonra || sayfa >= SAYFA_AZAMI) throw new AgHatasi("haber okuma: sayfalar ilerlemiyor");
          sonra = s.son;
        }
      } catch (e) {
        if (!(e instanceof AgHatasi)) throw e;
        cikan.hata = e;
        return cikan;
      }
    },
  };
}

// --- koşu -------------------------------------------------------------------------------------------------------------

const uyku = (ms) => new Promise((tamam) => setTimeout(tamam, ms));

/**
 * @param g.ortam ortam değişkenleri; @param g.kok projenin dizini; @param g.getir `fetch`; @param g.bekle `(ms) => Promise`; @param g.yaz çıktı satırı
 * @returns çıkış kodu. 1: liste okunamadı ya da kabul edilmedi, kayıtlar listelenemedi, bir kayıt yazılamadı. Uyarı kaydı açılan öbür sorunlarda 0'dır: her koşuda ayrıca hata e-postası gitmesin.
 */
export async function calistir({ ortam, kok = process.cwd(), getir = fetch, bekle = uyku, yaz = console.log, simdi = Date.now }) {
  // Satır başındaki `::` ve satır içindeki `##[` GitHub'ın iş komutudur.
  const soyle = (metin) => yaz(duz(metin).replace(/\n/g, " ").replaceAll("::", ": :").replaceAll("##[", "## ["));
  if (!doluMetin(ortam.GITHUB_TOKEN) || !/^[\w.-]+\/[\w.-]+$/.test(ortam.GITHUB_REPOSITORY ?? "")) return soyle("GITHUB_TOKEN ya da GITHUB_REPOSITORY yok: betik GitHub işinin içinde çalışır."), 1;
  const ag = { getir, bekle };
  const github = githubKur(ag, ortam);
  const sunucu = sunucuKur(ag, ortam);
  let cikis = 0;

  let kayitlar;
  try {
    kayitlar = await github.kayitlar();
  } catch (e) {
    if (!(e instanceof AgHatasi)) throw e;
    soyle(`Kayıtlar listelenemedi (${e.message}). Aynı haber iki kez yazılmasın diye hiç kayıt açılmadı; depoda Issues kapalıysa açılmalıdır.`);
    return 1;
  }

  // Konu → uyarının gövdesi; false ya da `{ duzeldi }`: sorun yok; anahtar yoksa bu koşuda anlaşılamadı, açık uyarıya dokunulmaz.
  const sorun = new Map();
  const liste = aboneligiOku(kok);
  // Deponun özel olduğu açıkça bilinmiyorsa herkese açık sayılır.
  const depoOzel = ortam.DEPO_OZEL === "true";
  let yerGizli = false;
  if (existsSync(join(kok, YEREL_LISTE_YOLU))) yerGizli = "etkilenen yer bilgisayarda gösterilir.";
  // Okunamayan listenin neyi gizlediği bilinmez: gizli sayılır. Açık depoda yerel liste git'e girmez, olup olmadığı buradan görülmez.
  else if (liste.takip === null || !liste.takip.some((t) => dizi(t.yerler).some(doluMetin))) yerGizli = depoOzel ? "listede etkilenen yer yazılmamış." : "etkilenen yer listede yazmıyor; varsa bilgisayardaki `abonelik.yerel.json`dadır.";
  const adresGizli = yerGizli !== false || !depoOzel;
  if (liste.yollanmayan.length > 0) soyle(`Listede tanınmayan alanlar yollanmadı: ${liste.yollanmayan.slice(0, 10).join(", ")}`);
  let cikan = [];
  let sunucuHatasi = null;
  /** Liste sorununun nedeni ve satırları; metni sunucunun durumu gelince kurulur. */
  let listeSorunu = null;
  if (liste.yollanan === null) {
    cikis = 1;
    listeSorunu = [`\`${LISTE_YOLU}\` okunamadı:`, liste.hatalar];
    soyle(`Liste okunamadı: ${liste.hatalar.map((h) => `${h.satir}: ${h.neden}`).join("; ")}`);
  } else {
    try {
      const s = await sunucu.listeYolla(liste.yollanan);
      sorun.set("liste", false);
      const izlenmeyen = dizi(s.adi_bulunamayan);
      sorun.set("izlenmeyen", izlenmeyen.length === 0 ? false : ["Şu satırların adı bulunamadı; `ad` alanı yazılana kadar **izlenmiyorlar**:", izlenmeyen.map((a) => `- ${kod(a)}`).join("\n"), "Resmî Gazete kanun dışındaki düzenlemeyi numarasıyla değil adıyla yazar."].join("\n\n"));
      cikan = dizi(s.cikan);
      if (dizi(s.eklenen).length + cikan.length > 0) soyle(`Liste yenilendi: ${dizi(s.eklenen).length} satır eklendi, ${cikan.length} satır çıktı.`);
      for (const u of dizi(s.uyarilar)) soyle(`Listede bakılması gereken satır: ${u?.satir}: ${u?.neden}`);
    } catch (e) {
      if (!(e instanceof AgHatasi)) throw e;
      soyle(`Liste yollanamadı (${e.message}).`);
      if (e instanceof SunucuReddi && (e.kod === 400 || e.kod === 413)) {
        cikis = 1;
        listeSorunu = [`Sunucu \`${LISTE_YOLU}\` dosyasındaki listeyi kabul etmedi:`, e.veri.hatalar ?? [{ satir: "dosya", neden: e.kod === 413 ? "çok büyük" : "okunamadı" }]];
      } else if (e instanceof SunucuReddi && e.kod === 403) {
        cikis = 1;
        // Zamanlanmış iş hep varsayılan dalda koşar; elle başlatılan iş başka dalda koşmuş olabilir, o takip arızası değildir.
        if (ortam.GITHUB_EVENT_NAME === "schedule") listeSorunu = ["Sunucu listeyi yalnız projenin kayıtlı ana dalından alır; bu iş başka bir daldan koştu. Ana dalın adı değiştiyse depo `proje_takip` aracının `depo_ekle` işlemiyle yeni dal adıyla yeniden bağlanmalıdır."];
        else soyle("Liste yalnız ana daldan yenilenir: bu koşu başka daldan başlatıldı.");
      } else sunucuHatasi = e;
    }
  }

  const { haberler, durum, hata } = await sunucu.haberler();
  sunucuHatasi ??= hata;
  if (listeSorunu !== null) sorun.set("liste", listeUyarisi(...listeSorunu, durum));
  if (sunucuHatasi === null) sorun.set("sunucu", false);
  else {
    soyle(`Sunucuya ulaşılamadı (${sunucuHatasi.message}).`);
    const kimlik = sunucuHatasi instanceof SunucuReddi && sunucuHatasi.kod === 401;
    sorun.set("sunucu", [`Neden: ${sunucuHatasi.message}.`, ...(kimlik ? ["Sunucu bu deponun kimliğini kabul etmedi: depo eklenmemiş olabilir (`proje_takip` `depo_ekle`) ya da `BILDIRIM_ADRESI` yanlış."] : []), "Bu sürede haber gelmemesi, değişiklik olmadığı anlamına **gelmez**. Bağlantı düzelince arada çıkan haberler yazılır."].join("\n\n"));
  }
  if (durum !== null) {
    if (nesneMi(durum.gazete)) sorun.set("gazete", gazeteUyarisi(durum.gazete));
    if (nesneMi(durum.teslimat)) sorun.set("program", programUyarisi(durum.teslimat, adresGizli) ?? false);
    // Alan yoksa (eski sunucu ya da kapı yanıt vermedi) açık arıza kaydına dokunulmaz.
    if (Array.isArray(durum.sunucu_arizalari)) for (const konu of ["ariza", "bakim"]) sorun.set(konu, arizaUyarisi(durum.sunucu_arizalari, konu));
    if (durum.teslimat?.tavan_doldu) soyle("Programa bugün yollanabilecek haber sayısı doldu; kalanlar yarın gider.");
    if (durum.teslimat?.ic_hata) soyle("Sunucunun mesaj yollayan bölümü son koşusunda hata verdi; yeniden deneyecek.");
  }

  const sayac = { kayit: 0, yorum: 0, ertelenen: 0 };
  /** Düşen yazma öbürlerini durdurmaz; iş 1 ile biter. */
  const dustu = (ne, e) => {
    if (!(e instanceof AgHatasi) || e instanceof EtiketHatasi) throw e;
    cikis = 1;
    soyle(`${ne} GitHub'a yazılamadı (${e.message}).`);
  };
  try {
    if (cikan.length > 0) {
      const kayit = {
        baslik: basligaYaz(`Mevzuat takibi: listeden ${cikan.length} satır çıktı`),
        govde: [`\`${LISTE_YOLU}\` değiştiği için şunlar artık izlenmiyor:`, cikan.slice(0, 500).map((a) => `- ${kod(a)}`).join("\n"), "Bilerek çıkarıldıysa bu kayıt kapatılabilir."].join("\n\n").slice(0, GOVDE_AZAMI),
        etiketler: [ETIKET],
      };
      await birKezlikKayit(github, bekle, kayitlar, kayit).catch((e) => dustu(`Listeden çıkan satırlar (${cikan.slice(0, 50).join(", ")}) kayda geçmemiş olabilir ve yeniden bildirilmeyecek:`, e));
    }
    await uyarilariYaz(github, kayitlar, sorun, simdi(), dustu);
    await haberleriYaz(github, kayitlar, haberler, { takip: liste.takip, yerGizli }, sayac, { dustu, soyle });
  } catch (e) {
    if (!(e instanceof AgHatasi)) throw e;
    cikis = 1;
    soyle(`GitHub'a yazma durduruldu (${e.message}). Yazılamayan haberler sonraki koşuda yeniden denenir.`);
  }
  soyle(`${haberler.length} haber okundu; ${sayac.kayit} kayıt açıldı, ${sayac.yorum} yorum yazıldı.`);
  if (sayac.ertelenen > 0) soyle(`Bir koşuda en çok ${KOSU_AZAMI} haber yazılır; ${sayac.ertelenen} haber sonraki koşuya kaldı.`);
  return cikis;
}

/** Sunucunun bir kez söylediği haberin kaydı: sonraki koşu bilemeyeceği için burada yeniden denenir. Yanıtı kaybolan istek kaydı açmış olabilir, önce listeye bakılır. */
async function birKezlikKayit(github, bekle, kayitlar, kayit) {
  const eskiler = new Set(kayitlar.map((k) => k.number));
  for (let i = 1; ; i++) {
    try {
      await github.kayitAc(kayit);
      return;
    } catch (e) {
      if (!(e instanceof AgHatasi) || e instanceof EtiketHatasi || ![null, 403, 429].includes(e.kod)) throw e;
      const son = i >= DENEMELER_SN.length;
      if (!son) await bekle(DENEMELER_SN[i] * 1_000);
      if (e.kod === null && (await github.kayitlar()).some((k) => !eskiler.has(k.number) && satirSonu(k.body) === satirSonu(kayit.govde))) return;
      if (son) throw e;
    }
  }
}

const satirSonu = (s) => (s ?? "").replace(/\r\n/g, "\n").trim();

/** Konu başına tek açık kayıt. Düzelince işareti değişir: işareti değişmeden kapanmış kaydı kullanıcı kapatmıştır, sorun sürerken hemen yenisi açılmaz. */
async function uyarilariYaz(github, kayitlar, sorun, simdi, dustu) {
  for (const konu of Object.keys(UYARILAR)) {
    if (!sorun.has(konu)) continue;
    const kendi = kayitlar.filter((k) => {
      const i = uyariIsaretiOku(k.body);
      return i !== null && i.konu === konu && !i.kapandi;
    });
    await uyariYaz(github, kendi, konu, sorun.get(konu), simdi).catch((e) => dustu(`«${UYARILAR[konu].baslik}» uyarısı`, e));
  }
}
/**
 * `uyari`: uyarının metni ya da `{ giris, kalemler: [{ kod, adlar, satir }] }`; sorun yoksa false ya da kapanış sözüyle `{ duzeldi }`.
 * GitHub gövde düzenlemesine e-posta atmaz: kalemli kayda yeni bir anahtar girince (ya da düşen geri gelince) yalnız yenileri yorum olarak da yazılır; kullanıcının kapattığı kayıt yalnız kendi kodlarını susturur.
 */
async function uyariYaz(github, kendi, konu, uyari, simdi) {
  const kalemler = uyari?.kalemler;
  if (typeof uyari !== "string" && kalemler === undefined) {
    for (const k of kendi) {
      const alanlar = { body: satirSonu(k.body).replace(uyariIsareti(konu), uyariIsareti(konu, true)) };
      // Önce kapanır: sıra ters olsaydı kapatılamayan kayda her koşuda yorum yazılırdı.
      await github.kayitDegistir(k.number, k.state === "open" ? { ...alanlar, state: "closed", state_reason: "completed" } : alanlar);
      if (k.state !== "open") continue;
      await github.yorumYaz(k.number, uyari.duzeldi ?? UYARILAR[konu].duzeldi).catch((e) => {
        if (!yazilamazKayit(e)) throw e; // kilitli kayıt yorumsuz kapanır
      });
    }
    return;
  }
  const acik = kendi.find((k) => k.state === "open");
  const bugun = new Date(simdi).toISOString().slice(0, 10);
  const anahtarlar = [...new Set((kalemler ?? []).flatMap(kalemAnahtarlari))];
  const eskiler = anahtarlariOku(acik?.body);
  const yeni = new Set(anahtarlar.filter((a) => {
    const e = eskiler.get(a);
    return e === undefined || (!e.var && !(simdi - Date.parse(e.gun) < YINELEME_GUNU * GUN_MS));
  }));
  const isaretler = new Map([...eskiler].map(([a, e]) => [a, { gun: e.gun, var: false }]));
  for (const a of anahtarlar) isaretler.set(a, { gun: yeni.has(a) ? bugun : eskiler.get(a).gun, var: true });
  // Düşüp süresi geçen anahtar unutulur: yine gelirse yenidir.
  for (const [a, e] of isaretler) if (!e.var && !(simdi - Date.parse(e.gun) < YINELEME_GUNU * GUN_MS)) isaretler.delete(a);
  const metin = kalemler === undefined ? [uyari] : [anahtarIsareti(isaretler), uyari.giris, kalemler.map((k) => k.satir).join("\n")];
  const govde = [uyariIsareti(konu), ...metin, "Sorun düzelince bu kayıt kendiliğinden kapanır."].join("\n\n").slice(0, GOVDE_AZAMI);
  if (acik !== undefined) {
    const yeniler = (kalemler ?? []).flatMap((k) => {
      if (!kalemAnahtarlari(k).some((a) => yeni.has(a))) return [];
      const adlar = k.adlar.filter((ad) => yeni.has(`${anahtarKodu(k.kod)}:${ad}`));
      return [adlar.length === 0 ? k.satir : `${k.satir} Yeni olan: ${adlar.map((ad) => tekSatir(ad)).join(", ")}.`];
    });
    // Yorum önce yazılır: gövde önce yazılsaydı düşen yorumun anahtarı duyurulmuş sayılırdı.
    if (yeniler.length > 0) {
      await github.yorumYaz(acik.number, ["Yeni:", yeniler.join("\n")].join("\n\n").slice(0, GOVDE_AZAMI)).catch((e) => {
        if (!yazilamazKayit(e)) throw e;
      });
    }
    if (satirSonu(acik.body) !== satirSonu(govde)) await github.kayitDegistir(acik.number, { body: govde });
    return;
  }
  const susanlar = kendi.filter((k) => simdi - Date.parse(k.closed_at) < UYARI_SUSMA_GUNU * GUN_MS);
  const susan = new Set(susanlar.flatMap((k) => [...anahtarlariOku(k.body).keys()]));
  if (kalemler !== undefined && !anahtarlar.some(kayitAcar)) return;
  if (susanlar.length === 0 || anahtarlar.some((a) => kayitAcar(a) && !susan.has(a))) await github.kayitAc({ baslik: UYARILAR[konu].baslik, govde, etiketler: [ETIKET] });
}

/** Metni sonradan okunan yayım ve metne işlenme haberi, önceki haberin kaydına yorum olur. */
const yorumlukMu = (h) => doluMetin(h.onceki) && (h.asama === "islendi" || h.asama === "yayimlandi");

async function haberleriYaz(github, kayitlar, haberler, baglam, sayac, { dustu, soyle }) {
  /** İşaret kimliği → yazıldığı kayıt (kendi kaydı ya da altında yorum olduğu kayıt). */
  const yer = new Map();
  for (const k of kayitlar) {
    const id = haberIsaretiOku(k.body);
    if (id !== null && !yer.has(id)) yer.set(id, k.number);
  }
  const yorumsuz = new Set(kayitlar.filter((k) => k.comments === 0).map((k) => k.number));
  /** Kayıt → altındaki yorumların işaretleri. */
  const yorumlar = new Map();
  const yorumIsaretleri = async (no) => {
    if (!yorumlar.has(no)) yorumlar.set(no, new Set(yorumsuz.has(no) ? [] : (await github.yorumlar(no)).map((y) => haberIsaretiOku(y.body))));
    return yorumlar.get(no);
  };
  const tam = { ...baglam, kayitNo: (id) => (id === undefined || id === null ? undefined : yer.get(isaretKimligi(id))) };

  /** Yazılıp yazılmadığı bilinmeyen haberler: devamları bekler, yoksa yorum olacakken ayrı kayıt olurdu. */
  const belirsiz = new Set();
  let dusen = 0;
  let ardisik = 0;

  for (const haber of haberler) {
    const id = isaretKimligi(haber.id);
    if (yer.has(id)) continue;
    const onceki = yorumlukMu(haber) ? isaretKimligi(haber.onceki) : null;
    let hedef = onceki === null ? undefined : yer.get(onceki);
    let ayriOnceki;
    const ayir = (olurMu) => (e) => {
      if (!olurMu(e)) throw e;
      soyle(`#${hedef} kaydının altına yazılamadı (${e.message}); haber ayrı kayıt oluyor.`);
      ayriOnceki = hedef;
      hedef = undefined;
    };
    const kendiKaydi = async (kayit) => {
      const { number } = await github.kayitAc(kayit);
      yer.set(id, number);
      yorumsuz.add(number);
      sayac.kayit++;
    };
    try {
      if (hedef !== undefined) {
        const isaretler = await yorumIsaretleri(hedef).catch(ayir(kayitYok));
        if (isaretler?.has(id)) {
          yer.set(id, hedef);
          continue;
        }
      }
      if (sayac.kayit + sayac.yorum >= KOSU_AZAMI || (onceki !== null && belirsiz.has(onceki))) {
        belirsiz.add(id);
        sayac.ertelenen++;
        continue;
      }
      if (hedef !== undefined) {
        const kayit = kayitKur(haber, tam);
        const [isaret, ...govde] = kayit.govde.split("\n\n");
        // Metni okunamamış kaydın başlığı artık eskidir; kapatılmışsa asıl haber kapalı kayıtta kalmasın. Yorumdan ÖNCE: yorumun işareti haberi yazılmış sayar, sonra düşen güncelleme bir daha denenmezdi.
        if (haber.asama === "yayimlandi") await github.kayitDegistir(hedef, { title: kayit.baslik, state: "open" }).catch(ayir(yazilamazKayit));
        if (hedef !== undefined) await github.yorumYaz(hedef, [isaret, `**${tekSatir(guvenliBaslik(haber))}**`, ...govde].join("\n\n").slice(0, GOVDE_AZAMI + 1_000)).catch(ayir(yazilamazKayit));
        if (hedef !== undefined) {
          yorumlar.get(hedef).add(id);
          yer.set(id, hedef);
          sayac.yorum++;
        }
      }
      if (hedef === undefined) await kendiKaydi(kayitKur(haber, { ...tam, ayriOnceki }));
      ardisik = 0;
    } catch (e) {
      const ad = `«${guvenliBaslik(haber)}» haberi (${id})`;
      let hata = e;
      // 422: GitHub bu içeriği kabul etmiyor, sonraki koşuda da etmez. Haber ayrıntısız da olsa yazılır.
      if (e instanceof AgHatasi && e.kod === 422) {
        try {
          await kendiKaydi(yalinKayit(haber, ayriOnceki ?? hedef));
          soyle(`${ad}: ayrıntılı kaydı GitHub kabul etmedi (${e.message}); yalın kaydı açıldı.`);
          ardisik = 0;
          continue;
        } catch (e2) {
          hata = e2;
        }
      }
      dustu(ad, hata);
      dusen++;
      // 422 o haberin sorunudur; öbür hatalar GitHub'ındır ve sıradaki haberde de sürebilir.
      if (hata.kod !== 422) {
        belirsiz.add(id);
        ardisik++;
      }
      if (ardisik >= ARDISIK_HATA_AZAMI || dusen >= KOSU_AZAMI) return soyle("Yazma art arda düştü: kalan haberler sonraki koşuda denenecek.");
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = await calistir({ ortam: process.env, kok: process.env.GITHUB_WORKSPACE || process.cwd() });
  } catch (e) {
    // İleti yazılmaz: içinde adres ya da belge olabilir.
    console.error(`Mevzuat takibi beklenmeyen bir hatayla durdu (${e?.name ?? "hata"}).`);
    process.exitCode = 1;
  }
}
