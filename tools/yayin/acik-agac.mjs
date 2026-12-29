// Açık depoya gönderilecek ağacı üretir ve denetler.
//
//   node tools/yayin/acik-agac.mjs --kaynak <commit> --hedef <boş dizin> (--yasak <dosya> | --yasaksiz) [--depo <dizin>]
//   node tools/yayin/acik-agac.mjs --denetle <dizin> (--yasak <dosya> | --yasaksiz)
//
// 1. Commit'in izlenen dosyalarını baytı baytına çıkarır (`git archive`e eş; satır sonu dönüşümü yok), `DISLANAN` yolları atlar.
// 2. Çıkan ağacı denetler. İhlalde çıkış kodu 1'dir; satırlar kuralı, dosyayı ve satır numarasını yazar, bulunan DEĞERİ yazmaz.
// 3. Depoya ve ağa dokunmaz: yalnız `git rev-parse`, `git ls-tree` ve `git cat-file` ile okur. Commit atmaz, depo açmaz, göndermez.
//
// Özel değerler (hesap adı, alt alan, kişisel adres, başka projelerin adları) bu dosyaya YAZILMAZ: `--yasak` dosyasında durur, satır başına bir düzenli ifade
// (`#` ile başlayan satır açıklamadır; büyük küçük harf ayrılmaz). O dosya depoya girmez. Çıktıda desenin yalnız sıra numarası görünür.
// Liste verilmezse, boşsa ya da okunamıyorsa betik durur: aranmamış değer «temiz» sayılmaz. Listesi olmayan (CI, katkıcı) bunu `--yasaksiz` ile açıkça söyler; öyle denetlenen ağaç gönderilmez.
//
// Çıkış kodları: 0 temiz, 1 ihlal var (ağaç gönderilmez), 2 kullanım hatası ya da eksik yasak listesi.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Yayımlanmayan yollar: iç tasarım ve plan belgeleri. Sonu `/` olan dizindir. */
export const DISLANAN = ["docs/superpowers/"];

/** En büyük dosya boyu; aşan dosya aşağıda adıyla sayılır. */
export const AZAMI_BAYT = 1024 * 1024;
const BUYUK_IZINLI = new Set(["gateway/test/kaynak/altin/html.json"]); // Python ikizinin HTML altın çıktıları

/** İkili dosya izin listesi: elle kurulan, yazı tipi gömülü olmayan küçük sınama PDF'leri. */
const IKILI_IZINLI = [/^gateway\/test\/kaynak\/altin\/pdf\/[a-z_]+\.pdf$/, /^docs\/gorsel\/[a-z-]+\.svg$/];
/** Depo görselinde izin verilenler yalnız bunlardır; başka her etiket, nitelik ya da bildirim (betik, olay, dış bağlantı, serbest stil) `etkin-svg`dir. */
const DUZ_SVG = /^\s*<svg(?: (?:xmlns|viewBox|width|height|role|aria-label)="[^"<>&]*")*\s*(?:\/>|>(?:\s|<path(?: (?:fill|d)="[#\w\s.,-]*")*\s*\/>)*<\/svg>)\s*$/;
/** Hareketli başlık: tek `<style>`, yalnız `prefers-reduced-motion:no-preference` altında ve yalnız hareket özellikleriyle; tırnak, ters bölü, `url` ve öbür `@` kuralları girmez. */
const BILDIRIM = /(?:animation(?:-delay|-timing-function)?|transform(?:-origin)?|opacity):(?![^;{}]*url)[\w .,%()-]+/.source;
const BILDIRIMLER = `\\{${BILDIRIM}(?:;${BILDIRIM})*\\}`;
const HAREKET = `(?:@media \\(prefers-reduced-motion:no-preference\\)\\{(?:\\.[a-z][a-z0-9]*${BILDIRIMLER})+\\}|@keyframes [a-z]+\\{(?:\\d{1,3}%${BILDIRIMLER})+\\})+`;
const HAREKETLI_SVG = new RegExp(`^<svg(?: (?:xmlns|viewBox|width|height|role|aria-label)="[^"<>&]*")*><style>${HAREKET}</style>(?:<g class="[a-z0-9 ]+">|</g>|<path(?: (?:class|fill|d)="[#\\w\\s.,-]*")*/>)*</svg>\\s*$`);
const IKILI_UZANTI = /\.(pdf|docx?|xlsx?|pptx?|odt|ttf|otf|ttc|woff2?|eot|png|jpe?g|gif|webp|ico|svg|bmp|tiff?|zip|gz|tgz|br|zst|7z|rar|bin|exe|dll|wasm|parquet|sqlite3?|db|mp[34]|p12|pfx|jks)$/i;

/** Özel anahtar başlığı taşıyabilen iki dosya: yapay anahtar (kendi zincirinden başka hiçbir şeyi imzalamaz; `gateway/test/fixtures/tls-koprusu/README.md`) ve bozuk PEM'in reddini sınayan dosya. */
const ANAHTAR_IZINLI = new Set(["gateway/test/fixtures/tls-koprusu/yaprak.key.pem", "gateway/test/kaplar/tls-koprusu/ca.test.ts"]);
/** Başlık satırı tek başına yeter: gövdesi bölünmüş, birleştirilmiş ya da kesilmiş anahtar da sızıntıdır. */
const OZEL_ANAHTAR = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/;

/** 32 haneli onaltılık değer taşıyabilen sınama verileri: uydurma belge kimlikleri, altın çıktılar ve PDF'in `/ID` alanı. Hesap kaynağı kimliği değildir. */
const HEX32_IZINLI = [
  /^gateway\/test\/kaynak\/altin\/(html\.json|pdf\/sifreli_[a-z_]+\.pdf)$/,
  /^gateway\/test\/doktrin\/ornek\/doaj\.json$/, // DOAJ kayıt kimlikleri (açık veri)
  /^gateway\/test\/fixtures\/kurullar\/(arac-yanitlari\.json|reklam-liste\.html)$/,
  /^gateway\/test\/kaynak\/adaptorler\/liste-belge\.test\.ts$/,
  /^adapters-tr\/tests\/fixtures\/bedesten\/sentetik_[a-z_]+\.json$/,
  /^gateway\/kaplar\/tls-koprusu\/ca\/KAYNAK\.md$/, // ara sertifikanın seri numarası
];
/** Belgede adres dışında geçebilen UUID: veri seti kartının canary işareti (kart kopyalarda korunmasını ister). */
const UUID_IZINLI = new Set(["contract/fixtures/arsiv-degerlendirme.KAYNAK.md"]);

/** Gerçek kişiye gitmeyen adres alanları: RFC 2606 adları, sınamaların uydurma alanları ve `www.` ile başlayan ana makineler (adresin kullanıcı bilgisi sınanırken geçer). */
const EPOSTA_IZINLI = /^www\.|(^|\.)(example(\.(com|net|org))?|test|invalid|localhost|local)$|(^|[.-])(ornek|deneme|gizli|evil)[a-z-]*\.|^(b\.co|x\.bel\.tr)$|\.(png|jpe?g|gif|webp|svg|parola)$/i;
/** Belge ve örneklerde geçen yer tutucu alt alanlar. */
const ALT_ALAN_IZINLI = /^(alt-alan|alt-alaniniz|hesabiniz|ornek|example|takim|takiminiz)$/i;
const YER_TUTUCU = /^$|[<>]|^(0+|x+)$|^[0-]+$|yer.?tutucu|ornek|\.invalid/i;

const DESENLER = [
  { kural: "kisisel-yol", re: /\b[A-Za-z]:(?:\\+|\/)Users(?:\\+|\/)(?![<%*…])[\p{L}\d._-]+/giu },
  { kural: "kisisel-yol", re: /(?<![\w.])\/(?:[a-zA-Z]\/Users|Users|home)\/(?!runner\b|node\b)[\p{L}\d._-]+/gu },
  { kural: "oturum-baglantisi", re: /claude\.ai\/(?:code|chat|share|project)\/[\w-]{8,}|\bsession_[0-9A-Za-z]{12,}/g },
  { kural: "ajan-kimligi", re: /(?<![0-9a-f])a(?=[0-9a-f]*\d)[0-9a-f]{16}(?![0-9a-f])/g },
  { kural: "ic-dizin", re: /\.superpowers\/sdd\/(?:\d{4}-|tur\d)|\.claude\/worktrees\/agent-/g },
  { kural: "belirtec", re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|sk-(?:ant|proj)-[\w-]{20,}|hf_[A-Za-z0-9]{30,}|xox[abps]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|cf[a-z]{1,2}t_[\w-]{30,})/g },
];
const UUID = /(?<![0-9a-f-])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-f-])/gi;
const HEX32 = /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/gi;
const EPOSTA_ALANI = /^((?:[\p{L}\d-]{1,63}\.){1,8}\p{L}{2,24})/u;

/** Kökteki README'nin tanıtım videosu: GitHub'a yüklenen dosyanın adresi, satırda tek başına (GitHub oynatıcıyı yalnız öyle kurar). Kimlik dosyanındır, hesabın değil. */
const VIDEO_SATIRI = /^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]{36}\s*$/;
/** Dosya belge ya da yapılandırma mı: UUID'nin yalnız adres içinde geçebileceği yerler. */
const belgeMi = (yol) => /\.(md|ya?ml|toml|jsonc|sql)$/i.test(yol) || yol.startsWith("docs/");
/** Belge kimliği olarak onaltılık değer ya da UUID kullanan kamu kaynakları; kimlik ancak bunların adresinde sızıntı sayılmaz. */
const KAMU_KAYNAGI = /^([a-z0-9-]+\.)*(gov|edu)\.tr$|^www\.lexology\.com$|^hudoc\.echr\.coe\.int$/i;
/** Eşleşmenin önündeki boşluksuz söz bilinen bir kamu kaynağının adresi mi. Sözdeki her ana makine izinli olmalıdır; okunamayan ya da kesilmiş adres izinli sayılmaz. */
function kamuAdresindeMi(satir, i) {
  const soz = /[^\s"'<>`()|[\]]*$/.exec(satir.slice(Math.max(0, i - 1_000), i))[0];
  const adresler = soz.includes("://") ? soz.split("://").slice(1) : [soz];
  return adresler.every((a) => {
    const makine = /^([^/?#]*)[/?#]/.exec(a)?.[1];
    return makine !== undefined && KAMU_KAYNAGI.test(makine.split("@").at(-1).replace(/:\d+$/, ""));
  });
}
/** Eşleşme Cloudflare adresinin içinde mi (panel, API, R2 ucu, yayın adresi): oradaki kimlik hesabındır, dosya izin listesinde olsa da sayılır. */
const CLOUDFLARE = /\.?(cloudflare|cloudflarestorage|cloudflareaccess)\.com|\.(workers|pages|r2)\.dev/i;
const cloudflareAdresindeMi = (satir, i, boy) => CLOUDFLARE.test(/[^\s"'<>`]*$/.exec(satir.slice(Math.max(0, i - 400), i))[0] + "#" + /^[^\s"'<>`/]*/.exec(satir.slice(i + boy, i + boy + 200))[0]);
/** `https://ad@ana.makine` biçimindeki kullanıcı bilgisi e-posta değildir. */
const kullaniciBilgisiMi = (satir, i) => /\/\/[^\s/?#"'<>]*$/.test(satir.slice(Math.max(0, i - 200), i));

function ikiliMi(yol, bayt) {
  return IKILI_UZANTI.test(yol) || bayt.subarray(0, 8000).includes(0);
}

/** `--yasak` dosyasının desenleri. Bozuk desen hatadır: sessizce atlanan desen denetlenmemiş demektir. */
export function yasakOku(metin) {
  return metin
    .split(/\r?\n/)
    .map((s, i) => ({ no: i + 1, s: s.trim() }))
    .filter(({ s }) => s !== "" && !s.startsWith("#"))
    .map(({ no, s }) => {
      try {
        return { no, re: new RegExp(s, "iu") };
      } catch {
        throw new Error(`yasak dosyası, satır ${no}: geçersiz düzenli ifade`);
      }
    });
}

/** `--yasak` dosyasının baytları. Başka kodlamada kaydedilmiş liste hiçbir şeyle eşleşmez ve ağacı temiz gösterirdi: durulur. */
export function yasakCoz(bayt) {
  if (bayt.includes(0)) throw new Error("yasak dosyasında NUL baytı var: UTF-8 olarak kaydedin");
  let metin;
  try {
    metin = new TextDecoder("utf-8", { fatal: true }).decode(bayt);
  } catch {
    throw new Error("yasak dosyası geçerli UTF-8 değil");
  }
  return yasakOku(metin);
}

function satirDenetle(yol, satir, ekle) {
  for (const { kural, re } of DESENLER) if (satir.search(re) !== -1) ekle(kural);
  for (let i = satir.indexOf("@"); i !== -1; i = satir.indexOf("@", i + 1)) {
    const alan = EPOSTA_ALANI.exec(satir.slice(i + 1, i + 200))?.[1];
    if (alan && /[\p{L}\d._%+-]$/u.test(satir.slice(Math.max(0, i - 2), i)) && !EPOSTA_IZINLI.test(alan) && !kullaniciBilgisiMi(satir, i)) ekle("eposta");
  }
  for (const m of satir.matchAll(/([a-z0-9-]+)\.workers\.dev\b/gi)) if (!ALT_ALAN_IZINLI.test(m[1])) ekle("alt-alan");
  for (const m of satir.matchAll(/([a-z0-9-]+)\.cloudflareaccess\.com\b/gi)) if (!ALT_ALAN_IZINLI.test(m[1])) ekle("alt-alan");
  const kimlikAra = (re, yapay, izinli) => {
    for (const m of satir.matchAll(re)) if (!yapay.test(m[0]) && (cloudflareAdresindeMi(satir, m.index, m[0].length) || !(izinli || kamuAdresindeMi(satir, m.index)))) ekle("hesap-kimligi");
  };
  kimlikAra(HEX32, /^(.)\1+$/, HEX32_IZINLI.some((r) => r.test(yol)));
  kimlikAra(UUID, YER_TUTUCU, !belgeMi(yol) || UUID_IZINLI.has(yol) || (yol === "README.md" && VIDEO_SATIRI.test(satir)));
  if (OZEL_ANAHTAR.test(satir) && !ANAHTAR_IZINLI.has(yol)) ekle("ozel-anahtar");
  if (/(^|\/)wrangler[^/]*\.jsonc?$/.test(yol)) wranglerSatiri(satir, ekle);
  if (yol.endsWith(".md")) for (const d of DISLANAN) if (satir.includes(d)) ekle("dislanana-isaret");
}

/** İzlenen Worker yapılandırmasında kaynak kimliği ve kuruluma özel değer yalnız yer tutucu olabilir. */
function wranglerSatiri(satir, ekle) {
  const kod = satir.replace(/^\s*\/\/.*$/, "");
  for (const m of kod.matchAll(/"(account_id|zone_id|id|preview_id|database_id|preview_database_id|service_id|store_id|ACCESS_TAKIM_ALANI|ACCESS_AUD|UA_ILETISIM|SAHIP_EPOSTA|GELISTIRME_API_ANAHTARI)"\s*:\s*"([^"]*)"/g))
    if (!YER_TUTUCU.test(m[2])) ekle("wrangler-kimlik");
  for (const m of kod.matchAll(/"MCP_RESOURCE"\s*:\s*"([^"]*)"/g)) if (!/^https:\/\/[^/]*\.invalid\//.test(m[1])) ekle("wrangler-kimlik");
}

/** Markdown'daki göreli bağlantılar ve HTML görselleri; kod blokları ve satır içi kod dışında. */
function baglantilar(metin) {
  const cikan = [];
  let blok = false;
  metin.split("\n").forEach((ham, i) => {
    if (/^\s*(```|~~~)/.test(ham)) blok = !blok;
    if (blok) return;
    const satir = ham.replace(/`[^`]*`/g, (k) => (k.includes("](") ? "" : k));
    for (const m of satir.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) cikan.push({ satir: i + 1, hedef: m[1] });
    const tanim = /^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/.exec(satir);
    if (tanim) cikan.push({ satir: i + 1, hedef: tanim[1] });
    for (const m of satir.matchAll(/<(?:img|source)\s[^>]*?\bsrc(?:set)?="([^"\s]+)"/g)) cikan.push({ satir: i + 1, hedef: m[1] });
  });
  return cikan.filter(({ hedef }) => !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(hedef));
}

/** `dosyalar`: `Map<yol, Buffer>` (yollar `/` ile). Dönen ihlaller değeri taşımaz. */
export function denetle(dosyalar, yasak = []) {
  const ihlal = [];
  const adlar = new Set(dosyalar.keys());
  const dizinler = new Set([""]);
  for (const yol of adlar) for (let d = posix.dirname(yol); d !== "."; d = posix.dirname(d)) dizinler.add(d);
  const kucuk = new Map();
  for (const [yol, bayt] of dosyalar) {
    const ekle = (kural, satir = 0, ek = "") => ihlal.push({ kural, yol, satir, ek });
    const k = yol.toLowerCase();
    if (kucuk.has(k)) ekle("ad-cakismasi");
    kucuk.set(k, yol);
    for (const { no, re } of yasak) if (re.test(yol)) ekle("yasak-dosya-adi", 0, `desen ${no}`);
    if (DISLANAN.some((d) => yol.startsWith(d))) ekle("dislanan-yol");
    if (/(^|\/)(\.env(\..+)?|\.dev\.vars(\..+)?|wrangler\.yerel[^/]*\.jsonc)$/.test(yol) && !yol.endsWith(".env.example")) ekle("yerel-dosya");
    if (bayt.length > AZAMI_BAYT && !BUYUK_IZINLI.has(yol)) ekle("buyuk-dosya");
    const ikili = ikiliMi(yol, bayt);
    if (ikili && !IKILI_IZINLI.some((r) => r.test(yol))) ekle("ikili-dosya");
    else if (yol.endsWith(".svg") && !DUZ_SVG.test(bayt.toString("utf8")) && !HAREKETLI_SVG.test(bayt.toString("utf8"))) ekle("etkin-svg");
    const metin = bayt.toString(ikili ? "latin1" : "utf8");
    metin.split("\n").forEach((satir, i) => {
      const gorulen = new Set();
      satirDenetle(yol, satir, (kural) => {
        if (!gorulen.has(kural)) ekle(kural, i + 1);
        gorulen.add(kural);
      });
      for (const { no, re } of yasak) if (re.test(satir)) ekle("yasak", i + 1, `desen ${no}`);
    });
    if (!yol.endsWith(".md")) continue;
    for (const { satir, hedef } of baglantilar(metin)) {
      let ham = hedef.replace(/[?#].*$/, "");
      try {
        ham = decodeURIComponent(ham);
      } catch {
        // bozuk kaçış: olduğu gibi aranır
      }
      // GitHub kökteki README'nin `../../actions/…` bağlantısını deponun kendi adresine çözer; iş akışı ağaçta olmalı.
      const akis = yol === "README.md" ? /^\.\.\/\.\.\/actions\/workflows\/([\w-]+\.yml)(?:\/badge\.svg)?$/.exec(ham) : null;
      if (akis && adlar.has(`.github/workflows/${akis[1]}`)) continue;
      const tam = posix.normalize(ham.startsWith("/") ? ham.slice(1) : posix.join(posix.dirname(yol), ham)).replace(/\/$/, "");
      if (!adlar.has(tam) && !dizinler.has(tam === "." ? "" : tam)) ekle("kirik-baglanti", satir);
    }
  }
  return ihlal;
}

const GIT_ORTAMI = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" };
const git = (depo, argumanlar, input) => execFileSync("git", ["-C", depo, ...argumanlar], { env: GIT_ORTAMI, input, maxBuffer: 1024 ** 3, stdio: ["pipe", "pipe", "pipe"] });

/** Commit'in izlenen dosyaları (dışlananlar çıkmış): depodaki baytlar, çalışma ağacından bağımsız. */
export function agacOku(depo, commit) {
  const kimlik = git(depo, ["rev-parse", "--verify", "--end-of-options", `${commit}^{commit}`]).toString().trim();
  const girdiler = git(depo, ["ls-tree", "-r", "-z", "--full-tree", kimlik])
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((s) => {
      const [, kip, , nesne, yol] = /^(\d+) (\w+) ([0-9a-f]+)\t([^]*)$/.exec(s);
      return { kip, nesne, yol };
    });
  const dislanan = girdiler.filter(({ yol }) => DISLANAN.some((d) => yol.startsWith(d)));
  const kalan = girdiler.filter((g) => !dislanan.includes(g));
  const olagandisi = kalan.filter(({ kip }) => kip !== "100644" && kip !== "100755");
  if (olagandisi.length > 0) throw new Error(`sembolik bağ ya da alt modül var: ${olagandisi.map((g) => g.yol).join(", ")}`);
  const cikti = git(depo, ["cat-file", "--batch"], kalan.map((g) => `${g.nesne}\n`).join(""));
  const dosyalar = new Map();
  let i = 0;
  for (const { nesne, yol } of kalan) {
    const son = cikti.indexOf(10, i);
    const [ad, tur, boy] = cikti.subarray(i, son).toString().split(" ");
    if (ad !== nesne || tur !== "blob") throw new Error(`git nesnesi okunamadı: ${yol}`);
    dosyalar.set(yol, Buffer.from(cikti.subarray(son + 1, son + 1 + Number(boy))));
    i = son + 1 + Number(boy) + 1;
  }
  return { kimlik, dosyalar, dislananSayisi: dislanan.length, calistirilabilir: kalan.filter((g) => g.kip === "100755").map((g) => g.yol) };
}

function dizinOku(kok) {
  const dosyalar = new Map();
  const gez = (alt) => {
    for (const g of readdirSync(join(kok, alt), { withFileTypes: true })) {
      if (alt === "" && g.name === ".git") continue;
      const yol = alt === "" ? g.name : `${alt}/${g.name}`;
      if (g.isDirectory()) gez(yol);
      else dosyalar.set(yol, readFileSync(join(kok, yol)));
    }
  };
  gez("");
  return dosyalar;
}

function yaz(hedef, dosyalar) {
  for (const [yol, bayt] of dosyalar) {
    const tam = join(hedef, yol);
    mkdirSync(dirname(tam), { recursive: true });
    writeFileSync(tam, bayt);
  }
}

const KULLANIM = "Kullanım: node tools/yayin/acik-agac.mjs --kaynak <commit> --hedef <boş dizin> (--yasak <dosya> | --yasaksiz) [--depo <dizin>]\n     ya da: node tools/yayin/acik-agac.mjs --denetle <dizin> (--yasak <dosya> | --yasaksiz)";

function secenekler(argv) {
  const s = {};
  const yasaksiz = argv.filter((a) => a === "--yasaksiz").length;
  argv = argv.filter((a) => a !== "--yasaksiz");
  for (let i = 0; i < argv.length; i += 2) {
    const ad = /^--(kaynak|hedef|yasak|depo|denetle)$/.exec(argv[i])?.[1];
    if (!ad || argv[i + 1] === undefined || s[ad] !== undefined) throw new Error(KULLANIM);
    s[ad] = argv[i + 1];
  }
  if (s.denetle ? s.kaynak || s.hedef || s.depo : !s.kaynak || !s.hedef) throw new Error(KULLANIM);
  if (yasaksiz + (s.yasak === undefined ? 0 : 1) !== 1) throw new Error(`--yasak <dosya> ya da --yasaksiz: tam biri verilir.\n${KULLANIM}`);
  return s;
}

function ana(argv) {
  const s = secenekler(argv);
  const yasak = s.yasak === undefined ? [] : yasakCoz(readFileSync(s.yasak));
  if (s.yasak !== undefined && yasak.length === 0) throw new Error("yasak dosyasında desen yok: hesaba özel değerler aranamaz");
  let dosyalar;
  if (s.denetle) {
    dosyalar = dizinOku(resolve(s.denetle));
  } else {
    const hedef = resolve(s.hedef);
    if (existsSync(hedef) && readdirSync(hedef).length > 0) throw new Error("--hedef boş değil");
    const agac = agacOku(resolve(s.depo ?? "."), s.kaynak);
    yaz(hedef, agac.dosyalar);
    dosyalar = agac.dosyalar;
    console.log(`Kaynak ${agac.kimlik.slice(0, 12)}: ${dosyalar.size} dosya yazıldı, ${agac.dislananSayisi} dosya dışlandı (${DISLANAN.join(", ")}).`);
    if (agac.calistirilabilir.length > 0) console.log(`Çalıştırma izni taşıyan (Windows'ta elle verilir): ${agac.calistirilabilir.join(", ")}`);
  }
  if (yasak.length === 0) console.log("UYARI: --yasaksiz verildi; hesaba özel değerler ARANMADI. Bu sonuçla ağaç gönderilmez.");
  const ihlal = denetle(dosyalar, yasak);
  for (const { kural, yol, satir, ek } of ihlal) console.log(`${kural}\t${kural === "yasak-dosya-adi" ? "(ad gizli)" : yol}${satir ? `:${satir}` : ""}${ek ? `\t${ek}` : ""}`);
  console.log(ihlal.length === 0 ? `Denetim temiz: ${dosyalar.size} dosya, ${yasak.length} yasak desen.` : `İHLAL: ${ihlal.length}. Bu ağaç gönderilmez.`);
  return ihlal.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    process.exitCode = ana(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : "bilinmeyen hata");
    process.exitCode = 2;
  }
}
