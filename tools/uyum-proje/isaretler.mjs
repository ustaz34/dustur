// Farktaki uyum işaretleri: yeni kişisel veri sütunu, yeni paket, yeni dış adres. Saftır: ağ, dosya ve saat kullanmaz.
//
// İşaret bir bulgu değil, sorulacak bir sorudur. Betik hukuk bilgisi taşımaz: sütun ve paket sözlüğü `kurallar.json`un `siniflandirma` bölümüdür, eşleşmeyi `semaTara` yapar.
// Kaçırmak kadar boş yere uyarmak da kötüdür: geliştirici ikinci boş uyarıda betiği kapatır. Bu yüzden her kural «bu ad kişisel veri mi, bu satır veri gönderiyor mu» sorusuna göre daraltılmıştır.
// Silinen rıza ve onay kutuları taranmaz: kör ölçümde boş uyarı eşiği tutmadı, sütunla eşit sayıda boş uyarı veren bu tür sonuç görüldükten sonra seçilen ölçütle çıkarıldı (`README.md`, «Ölçüm»). Çıktı bunu her koşuda söyler.

import { paketAdiKatla, semaTara } from "../../gateway/src/uyum/sema.ts";
import { AZAMI_SATIR, BILINMEYEN_TABLO, bicimCoz, boslukKis, dosyaSinifi, gorunumler, okuyucuAdi, paketDosyasiMi, semaTanimlari, uzanti, uzunSatirVarMi, yorumsuz } from "./bicimler.mjs";

/** Bir eşleşmenin öncesine en çok bu kadar bakılır: tek satırlık 10 MB'lık dosyada da süre girdiyle doğrusal kalır. Kalıplardaki tekrarlar da aynı nedenle sınırlıdır. */
const GERIYE = 300;
/** `semaTara`nın bir çağrıda aldığı en çok ad. */
const TARAMA_AZAMI = 5000;

function listeyeEkle(harita, anahtar, deger) {
  const liste = harita.get(anahtar);
  if (liste === undefined) harita.set(anahtar, [deger]);
  else liste.push(deger);
}

// --- yeni adres --------------------------------------------------------------------------------------------------

/** `//` ve ardındaki yetki bölümü (kullanıcı, konak, kapı); şema, eşleşmenin öncesinden okunur. */
const ADRES = /(?:\\?\/){2}((?:\$\{[^{}\s]{0,200}\}|\{\{[^{}\s]{0,200}\}\}|\{[^{}\s]{0,200}\}|<[^<>\s]{0,100}>|\[[0-9a-f:.]{2,45}\]|%[sd]|\*|[^\s"'`<>\\/?#()[\]{},;|*]){1,400})/gi;
const SEMA = /(?:^|[^a-z0-9+.-])([a-z][a-z0-9+.-]{0,30}):$/i;
/** Veri taşıyan şemalar; `postgresql+psycopg` gibi ekli yazımların ilk parçasına bakılır. */
const AG_SEMASI = /^(?:https?|wss?|s?ftps?|smtps?|postgres(?:ql)?|mysql|mariadb|mssql|sqlserver|mongodb|rediss?|amqps?|mqtts?|kafka|nats|grpcs?)$/;
/** Şemasız adres (`//cdn.…`) yalnız yüklenen bir kaynaksa. */
const SEMASIZ_ONCESI = /(?:\b(?:src|srcset|action|href)\s*=\s*\{?["'`]?|\burl\(\s*["']?)$/i;
/**
 * Şeması yazılmamış ana makine adı: `SMTP_HOST=smtp.…`, `host: "smtp.…"`. Kodda `config.host` gibi ifadeler de böyle görünür; bu yüzden kodda tırnak ve bilinen bir uzantı aranır.
 * Ayar dosyasında `…HOST` anahtarı yeter, uzantıya bakılmaz; iki parçalı ad (`veri.uretim`) küme içindeki bir servis olabilir, sayılmaz ama söylenir.
 */
const ANA_MAKINE =
  /(?<![\w.-])([\w.-]{0,60}(?:host|hostname|endpoint|server|url|uri|dsn))["'`]?\s{0,20}(?:=>|[:=])\s{0,20}(["'`]?)((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,8}[a-z]{2,24})(?::\d{1,5})?(?:\/[^\s"'`]{0,300})?\2\s{0,20}(?=[,;)}\]]|$)/gi;
const BILINEN_UZANTI = /\.(?:com|net|org|io|co|dev|app|ai|cloud|info|biz|eu|de|uk|us|nl|fr|tr)$/;
const TIRNAKSIZ_DEGERLI = /^(?:env|ini|cfg|conf|properties|ya?ml|toml|dockerfile)$/;

/** Özel kullanıma ayrılmış uzantılar (RFC 2606, 6761, 6762) ve `example.*`. */
const AYRILMIS = /(?:^|\.)(?:test|invalid|localhost|example|local|internal|intranet|lan|home|corp|arpa|svc)$|(?:^|\.)example\.[a-z]{2,}(?:\.[a-z]{2})?$/;
/** Bağlanılmayan kimlik adresleri: ad alanı ve şema adları. */
const AD_ALANI = /(?:^|\.)(?:w3\.org|schema\.org|json-schema\.org|schemastore\.org|ogp\.me|purl\.org|xmlsoap\.org|openxmlformats\.org)$|^(?:schemas\.(?:microsoft|android)\.com|ns\.adobe\.com|www\.apple\.com\/DTDs)$/;
const YER_TUTUCU = /(?:^|\.)(?:(?:your|my)[\w-]*(?:domain|site|app|company|host|server)|(?:domain|alanadi)(?:niz|n?ame)?|sirketiniz|siteniz)\.(?:com|net|org|app)(?:\.tr)?$/;

const OZEL_IP = [/^(?:0|10|127)\./, /^192\.168\./, /^169\.254\./, /^172\.(?:1[6-9]|2\d|3[01])\./, /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^255\./];

/** Adresin yetki bölümünden (`kullanıcı:parola@konak:kapı`) konak adı; sabit bir konak yoksa null. Şablonlu adreste değişmeyen son bölüm: `${bolge}.api.x.com` → `api.x.com`. */
function konakAyikla(yetki) {
  let k = yetki.slice(yetki.lastIndexOf("@") + 1);
  if (k.length > 255 + 200) return null; // konak adı en çok 253 harftir
  k = k.replace(/\$\{[^}]*\}|\{\{[^}]*\}\}|\{[^}]*\}|<[^<>]*>|%[sd]|\*/g, "\u0000");
  if (k.includes("\u0000")) {
    const bas = k.slice(0, k.indexOf("\u0000")).replace(/:$/, "");
    const son = k.slice(k.lastIndexOf("\u0000") + 1);
    k = /^\p{L}{2,}$/u.test(bas.split(".").at(-1)) && bas.includes(".") && !/^[.-]/.test(son) ? bas : son.includes(".") ? son.slice(son.indexOf(".") + 1) : "";
  }
  return konakDenetle(k);
}

/** Yetki bölümünün sonundaki kapı numarası; şablonla da yazılır (`:${kapi}`). */
const KAPI = /:(?:\d*|\$?\{\{?[^{}]*\}?\}|%[sd])$/;
/** Adresin sonunda, yetki bölümünden sonra kalan kısım; dizenin ya da sözcüğün sonuna kadar. */
const ADRES_KALANI = /[^\s"'`<>]{0,400}/y;

/**
 * Adresin konağı: `{ konak }` (veri gönderilebilecek bir konak yoksa null) ya da `{ belirsiz: true }`. Kodlanmamış `/`, `?`, `#` taşıyan parola yetki bölümünü erken bitirir; görünen «konak» o zaman
 * kullanıcı adının ya da parolanın parçasıdır ve yazılmaz. Belirtisi, adresin devamındaki bir `@`tir. Web adresinin yolunda `@` olağandır (`/npm/@kapsam/paket`), veritabanı adresinde değildir.
 */
function konakBul(sema, yetki, kalan) {
  const son = kalan.lastIndexOf("@");
  if (son === -1) return { konak: konakAyikla(yetki) };
  const sonraki = { konak: konakAyikla(/^[^/?#,;|()[\]{}]*/.exec(kalan.slice(son + 1))[0]) };
  const kullanici = yetki.includes("@");
  if (!kullanici && yetki.includes(":") && !KAPI.test(yetki)) return sonraki; // `kullanıcı:parola`: iki noktanın ardı kapı numarası değil
  const web = sema === undefined || /^(?:https?|wss?)$/i.test(sema);
  const sorguda = /[?#]/.test(kalan.slice(0, son));
  if (web) return kullanici || (yetki.includes(":") && sonraki.konak !== null) ? { belirsiz: true } : { konak: konakAyikla(yetki) };
  if (kullanici || yetki.includes(":")) return sorguda ? { belirsiz: true } : sonraki;
  return sorguda ? { konak: konakAyikla(yetki) } : { belirsiz: true };
}

function konakDenetle(ham) {
  const k = ham.replace(/:\d*$/, "").replace(/\.$/, "").toLowerCase();
  if (/^\[/.test(k)) return /^\[(?:::1?|f[cde][0-9a-f]*:.*)\]$/.test(k) ? null : k.slice(1, -1);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(k)) return OZEL_IP.some((d) => d.test(k)) ? null : k;
  if (!/^(?:[\p{L}\p{N}_](?:[\p{L}\p{N}_-]*[\p{L}\p{N}_])?\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)$/u.test(k)) return null; // tek parçalı ad: konteyner ya da yerel makine
  return AYRILMIS.test(k) || AD_ALANI.test(k) || YER_TUTUCU.test(k) ? null : k;
}

/** Adresten önceki metin, adrese veri gönderilmediğini gösteriyor mu: ad alanı, şema bildirimi, belge bağlantısı, projenin kendi adresi. */
const GONDERIM_DEGIL = [
  /\bxmlns(?::[\w-]+)?\s*=\s*\{?["'`]?$/i,
  /["']?(?:\$schema|\$id|\$ref|@context|xsi:schemaLocation|xsi:noNamespaceSchemaLocation)["']?\s*[:=]\s*\[?\s*["'`]?$/i,
  /<!DOCTYPE\b[^>]*$/i,
  /\]\($/, // Markdown bağlantısı
  /\blink_to\b[^;]*$/,
  /\bplaceholder\s*=\s*\{?\s*["'`]$/i,
  /\borigins?["']?\s*[:=]|\baccess-control-allow-origin\b|\bCORS_\w+\s*=/i, // sunucunun kabul ettiği kaynaklar
  /(?:\bbkz\.?|\bbak[ıi]n\w*|\bsee(?:\s+also)?|\bvisit|\brefer\s+to|\bmore\s+info(?:rmation)?|\bdetails?|\bdoc(?:s|umentation)?|\bhelp|\byard[ıi]m|\bayr[ıi]nt[ıi]\w*|\bbelgeler\w*)\s*(?:at|on|in)?\s*["']?\s*[:=]?\s*["'`<]?$/i,
  /[a-z]\s+at\s+$|\badres(?:i|ten|inden|inde|ine)\s+$/i, // cümle içinde
  /(?:^|[^\w])(?:(?:NEXT_PUBLIC|NUXT_PUBLIC|EXPO_PUBLIC|VITE|REACT_APP|GATSBY|PUBLIC)_)?(?:SITE|APP|WEB|WEBSITE|PUBLIC|FRONTEND|CLIENT|CANONICAL|NEXTAUTH)_(?:URL|URI|ORIGIN|HOST|DOMAIN)["']?\s*[:=]\s*["'`]?$/,
  /(?:^|[^\w])(?:siteUrl|appUrl|publicUrl|canonical(?:Url)?|metadataBase|homepage)["']?\s*[:=]\s*(?:new\s+URL\(\s*)?["'`]?$/,
];
const KENDI_ETIKETI = /\brel=["'](?:canonical|alternate|author|license|me)["']|\b(?:property|name)=["'](?:og|twitter|article):/i;

/** Satırlar sırayla gezilirken en son açılan etiketi (`<ad`) tutar; her karaktere bir kez bakar. */
class EtiketIzi {
  #satir = -1;
  #yer = 0;
  #i = 0;
  #konum = 0;
  constructor(satirlar) {
    this.satirlar = satirlar;
  }
  /** `i`. satırın `konum`undan önce açılan son etiketin metni: başı, adrese yakın kısmı ve ardı. On beş satırdan uzaksa null. */
  metni(i, konum) {
    for (; this.#i <= i; this.#i++, this.#konum = 0) {
      const satir = this.satirlar[this.#i];
      const son = this.#i === i ? konum : satir.length;
      for (let k = satir.indexOf("<", this.#konum); k !== -1 && k < son; k = satir.indexOf("<", k + 1)) if (/[A-Za-z]/.test(satir[k + 1] ?? "")) [this.#satir, this.#yer] = [this.#i, k];
      if (this.#i === i) {
        this.#konum = konum;
        break;
      }
    }
    if (this.#satir === -1 || i - this.#satir > 15) return null;
    const bas = this.satirlar[this.#satir].slice(this.#yer, this.#yer + GERIYE);
    const ara = this.satirlar.slice(this.#satir + 1, i + 1).map((s) => s.slice(0, GERIYE));
    const ard = [this.satirlar[i].slice(konum, konum + GERIYE), ...this.satirlar.slice(i + 1, i + 4).map((s) => s.slice(0, GERIYE))].join(" ").split(">")[0];
    return [bas, ...ara, ard].join(" ");
  }
}

/** `href` ya da `content` özelliğindeki adres kendiliğinden yüklenmez: tıklanan bağlantı, projenin kendi adresi. `<link rel="stylesheet" href>` yüklenir. */
function yuklenmeyenOzellikMi(once, iz, i, konum) {
  const ozellik = /(?:^|[^\w-])(href|content)["']?\s*[:=]\s*\{?\s*["'`]?$/i.exec(once);
  if (ozellik === null) return false;
  const href = ozellik[1].toLowerCase() === "href";
  const etiket = iz.metni(i, konum);
  if (etiket === null) return href; // etiketsiz `href: "…"`: bağlantı listesi
  return KENDI_ETIKETI.test(etiket) || (href && !/^<link\b/.test(etiket));
}

const CEVIRI = /(?:^|\/)(?:locales?|i18n|translations?|ceviriler)\/.*\.(?:json|ya?ml|[jt]s|php|properties)$|(?:^|\/)(?:lang|languages|messages|dictionaries)\/.*\.(?:json|ya?ml|php|properties)$|\.arb$/i;
/** Adresi veri olarak taşıyan dosyalar. */
const VERI_DOSYASI = /^(?:svg|csv|tsv|geojson|ndjson|jsonl)$/;
const adresTasimaz = (yol) => paketDosyasiMi(yol) || CEVIRI.test(yol) || VERI_DOSYASI.test(uzanti(yol)) || /(?:^|\/)(?:sitemap|feed|rss)[^/]*\.xml$/i.test(yol);

/** Satırdaki adresler: `{ konak, belirsiz, taninmayanSema, once, konum }`; `once` adresten önceki en çok `GERIYE` karakterdir, şemasız. */
function* adresler(metin) {
  for (const e of metin.matchAll(ADRES)) {
    const once = boslukKis(metin.slice(Math.max(0, e.index - GERIYE), e.index));
    const sema = SEMA.exec(once.slice(-33))?.[1];
    if (sema === undefined && !SEMASIZ_ONCESI.test(once)) continue;
    ADRES_KALANI.lastIndex = e.index + e[0].length;
    const { konak, belirsiz = false } = konakBul(sema, e[1], ADRES_KALANI.exec(metin)[0]);
    const taninmayanSema = sema !== undefined && !AG_SEMASI.test(sema.toLowerCase().split("+")[0]);
    if (belirsiz || konak !== null) yield { konak: konak ?? null, belirsiz, taninmayanSema, once: sema === undefined ? once : once.slice(0, -sema.length - 1), konum: e.index };
  }
}

/** Bir görünümde veri gönderilen konaklar: `[{ konak, satir, degisti, sayilmaz }]`; konağı seçilemeyen adreste `konak` null, veri gönderildiği anlaşılmayanda `sayilmaz` true. */
function adresleriOku(gorunum, tur) {
  const ham = gorunum.satirlar.map((s) => s.metin);
  if (!ham.some((m) => m.includes("//") || m.includes("\\/\\/") || /host|endpoint|server|url|uri|dsn/i.test(m))) return [];
  const satirlar = yorumsuz(ham, tur);
  const sonuc = [];
  const sayilan = new Set();
  const iz = new EtiketIzi(satirlar);
  satirlar.forEach((metin, i) => {
    if (metin.length > AZAMI_SATIR && tur !== "sql") return;
    if (tur === "dockerfile" && !/^\s*(?:ENV|ARG)\b/i.test(metin)) return; // `RUN curl …` kurulum indirmesidir
    const { satir, degisti } = gorunum.satirlar[i];
    const ekle = (konak, sayilmaz = false) => {
      if (!sayilmaz) sayilan.add(`${degisti}${konak}`);
      sonuc.push({ konak, satir, degisti, sayilmaz });
    };
    for (const { konak, belirsiz, taninmayanSema, once, konum } of adresler(metin)) {
      if (taninmayanSema || (!belirsiz && sayilan.has(`${degisti}${konak}`))) continue; // tanınmayan şema `butunAdresler`de söylenir
      // SQL'deki adres çoğu kez tablo verisidir; yalnız istek işlevinin (`net.http_post`) içindeki sayılır
      if (tur === "sql" && !/\bhttp_\w+\s*\([^;]*$|\burl\s*(?::=|=>)\s*'?$/i.test(`${(satirlar[i - 1] ?? "").slice(-GERIYE)} ${once}`)) continue;
      if (GONDERIM_DEGIL.some((d) => d.test(once)) || yuklenmeyenOzellikMi(once, iz, i, konum)) continue;
      ekle(konak);
    }
    if (tur === "sql") return;
    for (const e of metin.matchAll(ANA_MAKINE)) {
      const ayar = TIRNAKSIZ_DEGERLI.test(tur);
      const konak = e[2] !== "" || ayar ? konakDenetle(e[3]) : null;
      const bilinen = konak !== null && BILINEN_UZANTI.test(konak);
      const sayilmaz = !bilinen && !(ayar && /host(?:name)?$/i.test(e[1]) && konak?.split(".").length > 2);
      if (konak !== null && !sayilan.has(`${degisti}${konak}`) && !GONDERIM_DEGIL.some((d) => d.test(`${boslukKis(metin.slice(Math.max(0, e.index - GERIYE), e.index))}${e[1]}=`))) ekle(konak, sayilmaz);
    }
  });
  return sonuc;
}

/** Eklenen satırlarda duran bütün adresler, yorumdakiler ve veri gönderilmeyenler dâhil: hangilerinin sayılmadığı ve okunamadığı söylenir. */
const butunAdresler = (d) => d.eklenen.flatMap((s) => (/\/\/|\\\//.test(s.metin) ? [...adresler(s.metin)].map(({ konak, belirsiz }) => ({ dosya: d.yol, satir: s.satir, konak, belirsiz })) : []));

// --- sözlük ------------------------------------------------------------------------------------------------------

const parcala = (dizi, boy) => Array.from({ length: Math.ceil(dizi.length / boy) }, (_, i) => dizi.slice(i * boy, (i + 1) * boy));

/** Sütun adı → `{ siniflar, ozelNitelikli, guven }`; sözlükte karşılığı olmayan ad yer almaz. */
function sutunSiniflari(adlar, siniflandirma) {
  const sonuc = new Map();
  for (const parca of parcala([...new Set(adlar)], TARAMA_AZAMI)) {
    for (const i of semaTara({ sema: [{ tablo: "", sutunlar: parca.map((ad) => ({ ad })) }] }, siniflandirma).isaretler) {
      const ad = i.yer.slice(1);
      const o = sonuc.get(ad) ?? { siniflar: [], ozelNitelikli: false, guven: "orta" };
      o.siniflar.push(i.sinif);
      o.ozelNitelikli ||= i.ozel_nitelikli;
      if (i.guven === "yuksek") o.guven = "yuksek";
      sonuc.set(ad, o);
    }
  }
  return sonuc;
}

/** Model adı × göçteki tablo karşılaştırmalarının sınırı. */
const AZAMI_KARSILASTIRMA = 1_000_000;

const paketAnahtari = (ad) => paketAdiKatla(ad.toLowerCase());

const adKoku = (ad) => ad.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Tablonun adı modelin adından mı türemiş: çoğulu (`Musteri` → `musteriler`, `Company` → `companies`) ya da önekli hâli (`crm_musteri`). */
function modelinTablosuMu(model, tablo) {
  const [m, t] = [adKoku(model), adKoku(tablo)];
  return t === m || tablo.toLowerCase().endsWith(`_${model.toLowerCase()}`) || (m.length >= 4 && t.startsWith(m.slice(0, -1)) && t.length > m.length && t.length - m.length <= 4);
}

function yeniSutunlar(dosyalar, siniflandirma) {
  const anahtar = (x) => `${x.tablo}\u0000${x.sutun}`.toLowerCase();
  const topla = (hangi) => dosyalar.flatMap((d) => hangi(d.bicim).tablolar.flatMap((t) => t.sutunlar.map((s) => ({ dosya: d.yol, satir: s.satir, tablo: t.tablo, sutun: s.ad, model: t.model === true }))));
  const eklenen = topla((b) => b);
  const silinen = new Map(topla((b) => b.silinen).map((x) => [anahtar(x), x.sutun.toLowerCase()]));
  const eklenenler = new Set(eklenen.map(anahtar));
  // Başka tabloya taşınan ad yeni sayılmaz; silinen her sütun yalnız bir yeni sütunu karşılar
  const tasinabilir = new Map();
  for (const [a, ad] of silinen) if (!eklenenler.has(a)) tasinabilir.set(ad, (tasinabilir.get(ad) ?? 0) + 1);
  const eski = new Set(silinen.keys());
  const bilinenAdlar = new Set(eklenen.filter((x) => x.tablo !== BILINMEYEN_TABLO).map((x) => x.sutun.toLowerCase()));
  for (const x of eklenen) {
    const ad = x.sutun.toLowerCase();
    if (eski.has(anahtar(x)) || !(tasinabilir.get(ad) > 0)) continue;
    tasinabilir.set(ad, tasinabilir.get(ad) - 1);
    eski.add(anahtar(x));
  }
  const siniflar = sutunSiniflari(eklenen.map((x) => x.sutun), siniflandirma);
  // aynı sütunu göç açık tablo adıyla, model yalnız kendi adıyla yazmış olabilir
  const acikTablolar = new Map();
  for (const x of eklenen) if (!x.model && x.tablo !== BILINMEYEN_TABLO && siniflar.has(x.sutun)) listeyeEkle(acikTablolar, x.sutun.toLowerCase(), x.tablo);
  let karsilastirma = 0; // sınır dolunca birleştirme durur: sütun en çok iki kez yazar
  const gorulen = new Set();
  const sutunlar = eklenen.flatMap(({ model, ...x }) => {
    const tam = anahtar(x);
    if (!siniflar.has(x.sutun) || eski.has(tam) || gorulen.has(tam) || (x.tablo === BILINMEYEN_TABLO && bilinenAdlar.has(x.sutun.toLowerCase()))) return [];
    gorulen.add(tam);
    if (model && acikTablolar.get(x.sutun.toLowerCase())?.some((t) => ++karsilastirma <= AZAMI_KARSILASTIRMA && modelinTablosuMu(x.tablo, t))) return [];
    return [{ ...x, ...siniflar.get(x.sutun) }];
  });
  const sozlukteOlmayan = new Map(eklenen.filter((x) => !siniflar.has(x.sutun)).map((x) => [anahtar(x), x.tablo === BILINMEYEN_TABLO ? x.sutun : `${x.tablo}.${x.sutun}`]));
  return { sutunlar, okunanSutun: eklenenler.size, sozlukteOlmayanSutunlar: [...sozlukteOlmayan.values()] };
}

function yeniPaketler(dosyalar, siniflandirma) {
  const eski = new Set(dosyalar.flatMap((d) => d.bicim.silinen.paketler.map(paketAnahtari)));
  const yeni = new Map();
  for (const d of dosyalar) {
    d.bicim.paketler.forEach((paket, i) => {
      const a = paketAnahtari(paket);
      if (!eski.has(a) && !yeni.has(a)) yeni.set(a, { dosya: d.yol, satir: d.bicim.paketSatirlari[i], paket });
    });
  }
  const isaretler = new Map(parcala([...yeni.keys()], TARAMA_AZAMI).flatMap((p) => semaTara({ paketler: p }, siniflandirma).isaretler.map((i) => [i.yer.slice("paket:".length), i])));
  const paketler = [];
  const taninmayanPaketler = [];
  for (const [a, x] of yeni) {
    const i = isaretler.get(a);
    if (i === undefined) taninmayanPaketler.push(x.paket);
    else paketler.push({ ...x, hizmet: i.sinif, yurtDisi: i.yurt_disi === true, dogrulanmadi: i.dogrulanmadi === true });
  }
  return { paketler, taninmayanPaketler };
}

/** Yeni konaklar, sayılmayan konaklar, konağı seçilemeyen adreslerin yeri ve başlığı yüzünden adresi atlanan üretilmiş dosyalar. */
function yeniAdresler(dosyalar) {
  const bilinen = new Set();
  const eklenen = [];
  const adresiAtlanan = [];
  const sayilmayan = [];
  for (const d of dosyalar) {
    if (adresTasimaz(d.yol)) continue;
    for (const g of d.eski) for (const a of adresleriOku(g, d.tur)) if (a.konak !== null) bilinen.add(a.konak); // silinen ve bağlamda duran
    const yeni = d.yeni.flatMap((g) => adresleriOku(g, d.tur).filter((a) => a.degisti));
    if (d.uretilmis && yeni.length > 0) adresiAtlanan.push(d.yol);
    else {
      for (const a of yeni) {
        if (a.konak === null) continue; // aşağıda söylenir
        if (a.sayilmaz) sayilmayan.push(a.konak);
        else eklenen.push({ dosya: d.yol, satir: a.satir, konak: a.konak });
      }
    }
  }
  const adresler = eklenen.filter((a) => !bilinen.has(a.konak) && bilinen.add(a.konak));
  const hepsi = dosyalar.flatMap(butunAdresler);
  // konağı seçilemeyen adres yorumda ya da tanınmayan türde olsa da söylenir, satır başına bir kez
  const okunamayanAdresler = [...new Map(hepsi.filter((a) => a.belirsiz).map(({ dosya, satir }) => [`${dosya}\u0000${satir}`, { dosya, satir }])).values()];
  return { adresler, okunamayanAdresler, adresiAtlanan, sayilmayanKonaklar: [...new Set([...hepsi.flatMap((a) => (a.belirsiz ? [] : [a.konak])), ...sayilmayan])].filter((k) => !bilinen.has(k)) };
}

/** Göçün geri alma bölümünde kaldığı için sayılmayan, sözlükte karşılığı olan sütunlar. */
function geriAlmaSutunlari(dosyalar, siniflandirma) {
  const hepsi = dosyalar.flatMap((d) => d.bicim.geriAlma.flatMap((t) => t.sutunlar.map((s) => ({ tablo: t.tablo, ad: s.ad }))));
  const siniflar = sutunSiniflari(hepsi.map((x) => x.ad), siniflandirma);
  return [...new Set(hepsi.filter((x) => siniflar.has(x.ad)).map((x) => `${x.tablo}.${x.ad}`))];
}

const URETIM_BASLIGI = /@generated\b|\bdo not edit\b|\bcode generated by\b|\bauto-?generated (?:by|from)\b/i;
/**
 * Dosya, ilk satırlarındaki başlığa göre üretilmiş mi. Başlık değişiklikten önce de duruyorsa ya da dosya bütünüyle yeniyse sayılır: var olan dosyaya aynı değişiklikle eklenen başlık bir
 * şey gizliyor olabilir. Yalnız adres taramasını durdurur (üretilmiş istemciler adres doludur); sütun ve paket yine aranır.
 */
const uretilmisMi = (d) => d.parcalar[0]?.satirlar.slice(0, 5).some((s) => (s.tur === " " || (s.tur === "+" && d.yeniDosya)) && s.yeni <= 5 && URETIM_BASLIGI.test(s.metin)) ?? false;

/**
 * Farkı tarar. `diff`: `diffOku` sonucu; `siniflandirma`: `kurallar.json`un aynı adlı bölümü.
 * Yalnız eklenen satırdaki ad yenidir; aynı farkta silinen ad yeni sayılmaz. Farktaki her dosya ya `okunan`da sayılır ya `okunamayan`da adıyla durur; sessizce atlanan dosya yoktur.
 */
export function isaretleriBul(diff, siniflandirma) {
  const taranmayan = new Map(); // dosya → { neden, turuGeregi }; ilk neden kalır
  const okunmadi = (dosya, neden, turuGeregi = false) => taranmayan.has(dosya) || taranmayan.set(dosya, { dosya, neden, turuGeregi });
  const gorulen = new Set();
  const dosyalar = [];
  const tanimlar = semaTanimlari(diff.dosyalar);
  for (const d of diff.dosyalar) {
    gorulen.add(d.yol);
    const sinif = dosyaSinifi(d.yol);
    const eskiSinif = dosyaSinifi(d.eskiYol);
    if (sinif !== null && eskiSinif !== null) {
      okunmadi(d.yol, sinif, true);
      continue;
    }
    if (d.icerikYok !== null) {
      okunmadi(d.yol, d.icerikYok);
      continue;
    }
    // taranan dizinle taranmayan dizin arasında taşınan dosyanın değişmeyen satırları farkta görünmez
    if (d.kopya) okunmadi(d.yol, "kopyalandı; bütün içeriği farkta görünmüyor");
    else if ((sinif === null) !== (eskiSinif === null)) okunmadi(d.yol, "taşındı; bütün içeriği farkta görünmüyor");
    else if (okuyucuAdi(d.yol) !== null && okuyucuAdi(d.yol) !== okuyucuAdi(d.eskiYol)) okunmadi(d.yol, "türü değişti; bütün içeriği farkta görünmüyor");
    const tur = uzanti(d.yol);
    const bicim = bicimCoz(d, tanimlar);
    if (d.bozuk) okunmadi(d.yol, "fark bozuk ya da yarım");
    if (bicim.taninmayanSema) okunmadi(d.yol, "okunmayan biçim");
    if (bicim.kirpildi) okunmadi(d.yol, "sütun ya da boy sınırı aşıldı");
    if (uzunSatirVarMi(d)) okunmadi(d.yol, "çok uzun satır");
    if ([...d.eklenen, ...d.silinen].some((s) => s.metin.includes("\ufffd"))) okunmadi(d.yol, "bozuk harf var, UTF-8 olmayabilir");
    if (bicim.kismen !== null) okunmadi(d.yol, bicim.kismen);
    dosyalar.push({ yol: d.yol, tur, bicim, uretilmis: uretilmisMi(d), eklenen: d.eklenen, yeni: gorunumler(d, "+"), eski: gorunumler(d, "-") });
  }
  for (const yol of diff.okunmayan) {
    const sinif = dosyaSinifi(yol);
    okunmadi(yol, sinif ?? "fark sınırı aşıldı", sinif !== null);
  }
  const { adresler, okunamayanAdresler, adresiAtlanan, sayilmayanKonaklar } = yeniAdresler(dosyalar);
  for (const yol of adresiAtlanan) okunmadi(yol, "üretilmiş dosya, başlığına göre adresleri atlandı");
  return {
    ...yeniSutunlar(dosyalar, siniflandirma),
    ...yeniPaketler(dosyalar, siniflandirma),
    adresler,
    okunan: [...gorulen].filter((yol) => !taranmayan.has(yol)).length,
    okunamayan: [...taranmayan.keys()],
    nedenler: [...taranmayan.values()],
    okunamayanAdresler,
    sayilmayanKonaklar,
    geriAlmaSutunlari: geriAlmaSutunlari(dosyalar, siniflandirma),
    kesildi: diff.kesildi,
  };
}

// --- profil alanları ve karar kayıtları --------------------------------------------------------------------------

const KANALLAR = { sms: "sms", eposta: "eposta" };

/** Hangi işaret hangi profil alanını yeniden sordurur → `Map<alan, işaret[]>`. Hukuki sonuç değildir; alanın değerini insan ya da ajan belirler. */
export function etkilenenAlanlar(isaretler) {
  const alanlar = new Map();
  const ekle = (alan, isaret) => listeyeEkle(alanlar, alan, isaret);
  for (const s of isaretler.sutunlar) {
    ekle("kisisel_veri", s);
    if (s.ozelNitelikli) ekle("ozel_nitelikli_veri", s);
    if (s.siniflar.includes("cocuk")) ekle("cocuk_kullanici", s);
  }
  for (const p of isaretler.paketler) {
    ekle("kisisel_veri", p);
    ekle(p.yurtDisi ? "yurt_disi_aktarim" : "yurt_ici_aktarim", p);
    if (p.hizmet === "odeme") ekle("odeme_alma", p);
    if (KANALLAR[p.hizmet] !== undefined) ekle("ticari_ileti", p);
  }
  for (const a of isaretler.adresler) {
    ekle("yurt_disi_aktarim", a);
    ekle("yurt_ici_aktarim", a);
  }
  return alanlar;
}

/** Varsayımın değeri işaretle çelişebilir mi: `true` yazan alanı yeni bir işaret değiştirmez. */
function celisir(alan, deger, isaretler) {
  if (deger === "bilinmiyor") return true;
  if (alan === "ticari_ileti") return Array.isArray(deger) && isaretler.some((i) => !deger.includes(KANALLAR[i.hizmet]));
  return deger === false;
}

/** İşaretlerin yeniden baktırdığı karar kayıtları: `[{ no, alan, deger }]`, kayıt ve varsayım sırasıyla. */
export function etkilenenKayitlar(alanlar, kayitlar) {
  return kayitlar.flatMap((k) => Object.entries(k.varsayim).flatMap(([alan, deger]) => (alanlar.has(alan) && celisir(alan, deger, alanlar.get(alan)) ? [{ no: k.no, alan, deger }] : [])));
}

// --- ekran metni -------------------------------------------------------------------------------------------------

const SINIF_ADLARI = {
  kimlik: "kimlik verisi",
  iletisim: "iletişim verisi",
  konum: "konum verisi",
  finans: "finans verisi",
  saglik: "sağlık verisi",
  biyometrik: "biyometrik veri",
  ceza: "ceza ve güvenlik tedbiri verisi",
  cocuk: "çocuk verisi",
  cevrimici_kimlik: "çevrimiçi kimlik",
  dogum_tarihi: "doğum tarihi ya da yaş",
};
const HIZMET_ADLARI = { analitik: "analitik", hata_izleme: "hata izleme", harita: "harita", eposta: "e-posta", sms: "SMS", odeme: "ödeme", reklam: "reklam", depolama: "depolama", yapay_zeka: "yapay zekâ" };
/** Ekranda bir sınıftan en çok kaç satır yazılır; tamamı `--json` çıktısındadır. */
const EKRAN_AZAMI = 50;

/** Denetim, yön ve görünmeyen karakterler: uçbirim komutu olabilir ya da adı başka gösterir. */
const GORUNMEYEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;
export const gorunur = (metin) => String(metin).replace(GORUNMEYEN, "?");
/** `JSON.stringify` yalnız U+0020'den küçükleri kaçışla yazar; öbür görünmeyen karakterler de kaçışla yazılır, değer değişmez. */
export const jsonMetni = (deger) => JSON.stringify(deger, null, 2).replace(GORUNMEYEN, (h) => (h === "\n" ? h : `\\u${h.charCodeAt(0).toString(16).padStart(4, "0")}`));

/** Sessiz kalan tarama «silinmedi» sanılmasın diye her raporda durur. */
const ONAY_TARANMADI = "Silinen rıza ve onay kutuları TARANMADI: onay kutusu silindi mi, zorunluluğu kalktı mı, elle bakın.";

const okunanSutunCumlesi = (i) => (i.okunanSutun === 0 ? "Eklenen satırlarda sütun okunmadı." : `Eklenen ${i.okunanSutun} sütun okundu, sözlükte olmayan ${i.sozlukteOlmayanSutunlar.length}.`);

/** İşaret olmayan ama söylenmesi gerekenler; ekranda raporun içinde, `--json` ile standart hatada (`eksikNotlari`) yazar. */
function sayilmayanlar(isaretler, kisalt) {
  const satirlar = [];
  const yaz = (baslik, dizi, son = "") => dizi.length > 0 && satirlar.push(`${baslik.replace("#", String(dizi.length))}: ${kisalt(dizi).join(", ")}.${son}`);
  yaz("Sözlükte olmayan sütun #", isaretler.sozlukteOlmayanSutunlar.map(gorunur), " Adlarından kişisel veri taşıyıp taşımadıkları anlaşılmadı.");
  yaz("Okunamayan adres #", isaretler.okunamayanAdresler.map((a) => `${gorunur(a.dosya)}:${a.satir}`), " İçinde kodlanmamış parola olabilir; konağına elle bakın.");
  yaz("Sayılmayan adres # (yorum, tıklanan bağlantı, projenin kendi adresi, paket, çeviri, üretilmiş dosya, tanınmayan bağlantı türü ya da uzantı)", isaretler.sayilmayanKonaklar.map(gorunur));
  yaz("Geri alma bölümünde kaldığı için sayılmayan sütun #", isaretler.geriAlmaSutunlari.map(gorunur));
  return satirlar;
}

/** JSON biçiminde yeri olmayan bilgiler, satır satır. */
export function eksikNotlari(isaretler) {
  const okunamayan = isaretler.nedenler.filter((n) => !n.turuGeregi).map((n) => `${gorunur(n.dosya)} (${n.neden})`);
  return [
    okunanSutunCumlesi(isaretler),
    ...(okunamayan.length > 0 ? [`Okunamayan ${okunamayan.length}: ${okunamayan.join(", ")}.`] : []),
    ...(isaretler.kesildi ? ["Fark 10 MiB sınırını aşıyor, kalanı okunmadı."] : []),
    ...sayilmayanlar(isaretler, (dizi) => dizi),
  ];
}

/** Ekrana yazılacak metin. Kod satırı taşımaz: yalnız ad, dosya ve satır numarası. */
export function raporMetni(isaretler, etkilenen, { okunamayanKayitlar = [] } = {}) {
  const satirlar = [];
  const kisalt = (dizi) => (dizi.length > EKRAN_AZAMI ? [...dizi.slice(0, EKRAN_AZAMI), `… ve ${dizi.length - EKRAN_AZAMI} tane daha (tamamı --json ile)`] : dizi);
  const adli = (dizi) => dizi.map((n) => `${gorunur(n.dosya)} (${n.neden})`);
  const okunamayan = adli(isaretler.nedenler.filter((n) => !n.turuGeregi));
  const atlanan = adli(isaretler.nedenler.filter((n) => n.turuGeregi));
  satirlar.push(`Okunan ${isaretler.okunan} dosya; okunamayan ${okunamayan.length}${okunamayan.length > 0 ? `: ${okunamayan.join(", ")}` : ""}. ${okunanSutunCumlesi(isaretler)} Ağ bağlantısı kurulmadı.`);
  if (atlanan.length > 0) satirlar.push(`Atlanan ${atlanan.length}: ${kisalt(atlanan).join(", ")}.`);
  if (isaretler.kesildi) satirlar.push("Fark 10 MiB sınırını aşıyor: kalanı okunmadı. Dizin dizin tarayın (`git diff -U10 main -- src/`).");
  satirlar.push(ONAY_TARANMADI);

  const bolum = (baslik, kayitlar) => {
    const en = Math.min(40, kayitlar.reduce((n, k) => Math.max(n, k[0].length), 0));
    satirlar.push(...kisalt(kayitlar.map(([ad, aciklama, yer]) => `${baslik.padEnd(13)} ${ad.padEnd(en)}  ${aciklama}  ${yer}`)));
  };
  const yer = (x) => `${gorunur(x.dosya)}:${x.satir}`;
  // aynı sütun şema dosyasında ve göçte ayrı büyüklükte yazılmış olabilir: ekranda bir kez
  const tekil = new Map();
  for (const s of isaretler.sutunlar) {
    const anahtar = `${s.tablo}.${s.sutun}`.toLowerCase();
    if (!tekil.has(anahtar)) tekil.set(anahtar, s);
  }
  bolum("YENİ SÜTUN", [...tekil.values()].map((s) => [gorunur(s.tablo === BILINMEYEN_TABLO ? `(tablosu görünmüyor).${s.sutun}` : `${s.tablo}.${s.sutun}`), `${s.siniflar.map((x) => SINIF_ADLARI[x] ?? x).join(" ve ")}${s.ozelNitelikli ? ", özel nitelikli" : ""}, güven ${s.guven === "yuksek" ? "yüksek" : "orta"}`, yer(s)]));
  bolum("YENİ PAKET", isaretler.paketler.map((p) => [gorunur(p.paket), `${p.yurtDisi ? "yurt dışı " : ""}${HIZMET_ADLARI[p.hizmet] ?? p.hizmet}; ${p.dogrulanmadi ? "sunucu yeri doğrulanmadı" : "nerede kurulduğu görülmedi"}, kesin değil`, yer(p)]));
  bolum("YENİ ADRES", isaretler.adresler.map((a) => [gorunur(a.konak), "ülkesi bilinmiyor, sorulacak", yer(a)]));
  if (isaretler.taninmayanPaketler.length > 0) satirlar.push(`Sözlükte olmayan yeni paket ${isaretler.taninmayanPaketler.length}: ${kisalt(isaretler.taninmayanPaketler.map(gorunur)).join(", ")}. Veri gönderip göndermedikleri bilinmiyor.`);
  satirlar.push(...sayilmayanlar(isaretler, kisalt));
  for (const k of etkilenen) satirlar.push(`Kayıt ${k.no} «${gorunur(`${k.alan}: ${JSON.stringify(k.deger)}`)}» varsayımına dayanıyor: yeniden bakın.`);
  for (const k of okunamayanKayitlar) satirlar.push(`Karar kaydı okunamadı: ${gorunur(k.dosya)} (${gorunur(k.neden)}).`);
  const adVar = [isaretler.sutunlar, isaretler.paketler, isaretler.sozlukteOlmayanSutunlar, isaretler.taninmayanPaketler].some((x) => x.length > 0);
  satirlar.push(`${adVar ? "Sıradaki: bu adlarla sema_tara çağırın. " : ""}Boş liste «etkisi yok» demek değildir.`);
  return `${satirlar.join("\n")}\n`;
}
