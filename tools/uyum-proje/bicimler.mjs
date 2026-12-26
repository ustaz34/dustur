// Şema ve paket dosyalarının okuyucusu: farktaki bir dosyadan tablo, sütun ve paket adlarını satır numarasıyla çıkarır. Saftır; sözlük bilmez, hiçbir adı kişisel veri saymaz.
//
// Her dosya iki kez okunur: yeni görünüm (bağlam + eklenen satırlar) ve eski görünüm (bağlam + silinen satırlar). Yalnız değişen satırda duran ad sonuca girer; bağlam satırları
// adın hangi tabloda ya da hangi bölümde olduğunu söylemek içindir. Fark bir parçadır: tablonun ya da bölümün başı görünmüyorsa `@@` başlığındaki işlev adına bakılır.
//
// SQL `gateway/src/uyum/sema.ts` ile okunur (`ddlSutunlari`): `CREATE TABLE` ve `ALTER TABLE … ADD` yazımları tek yerde tanınır. Öbür biçimler satır satır, düzenli ifadeyle okunur.
//
// Okuyucu her yazımı tanımaz. Eklenen satırda şema tanımı belirtisi olup sütun çıkmıyorsa dosya nedeniyle söylenir (`kismen`, `taninmayanSema`); sessizce «okundu» sayılmaz.

import { ddlSutunlari } from "../../gateway/src/uyum/sema.ts";

/** Tablosu farktan anlaşılmayan sütunun tablo adı. */
export const BILINMEYEN_TABLO = "?";

const adi = (yol) => yol.slice(yol.lastIndexOf("/") + 1);

/** Dosyanın türünü belirleyen uzantı (küçük harf). `.env.example` → `env`, `Dockerfile` → `dockerfile`. */
export function uzanti(yol) {
  const ad = adi(yol).toLowerCase();
  if (/^\.env(?:\.|$)|\.env$/.test(ad)) return "env";
  if (/^(?:dockerfile|containerfile)(?:\.|$)|\.dockerfile$/.test(ad)) return "dockerfile";
  return ad.includes(".") ? ad.slice(ad.lastIndexOf(".") + 1) : ad;
}

// --- taranmayan dosyalar -----------------------------------------------------------------------------------------

const REQUIREMENTS = /(?:^|\/)(?:[^/]*requirements[^/]*\.(?:txt|in)|requirements\/[^/]+\.(?:txt|in))$/i;
const OKUNAN_PAKET_DOSYASI = /(?:^|\/)(?:package\.json|pyproject\.toml|pipfile)$/i;
/** Paket bildiren ama okunmayan dosyalar: adıyla söylenir. */
const OKUNMAYAN_PAKET_DOSYASI =
  /(?:^|\/)(?:go\.mod|cargo\.toml|gemfile|[^/]+\.gemspec|composer\.json|pom\.xml|build\.gradle(?:\.kts)?|libs\.versions\.toml|pubspec\.yaml|podfile|package\.swift|[^/]+\.(?:cs|fs|vb)proj|packages\.config|directory\.packages\.props|setup\.(?:py|cfg)|environment\.ya?ml|mix\.exs|deno\.jsonc?|bower\.json|package\.yaml|[^/]+\.podspec|build\.sbt)$/i;

/** Paket listesi taşıyan dosya: içindeki adresler depo ve proje bağlantılarıdır, veri gönderilen yer değildir. */
export const paketDosyasiMi = (yol) => REQUIREMENTS.test(yol) || OKUNAN_PAKET_DOSYASI.test(yol) || OKUNMAYAN_PAKET_DOSYASI.test(yol);

const KILIT = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.lock|poetry\.lock|uv\.lock|pdm\.lock|pipfile\.lock|composer\.lock|gemfile\.lock|cargo\.lock|go\.sum|pubspec\.lock|podfile\.lock|mix\.lock|flake\.lock|packages\.lock\.json|gradle\.lockfile|package\.resolved)$/i;
const URETILMIS_DIZIN = /(?:^|\/)(?:node_modules|bower_components|site-packages|\.venv|venv|Pods|DerivedData|\.next|\.nuxt|\.output|\.svelte-kit|\.turbo|\.yarn|__generated__|__snapshots__|storybook-static)\//;
/** Bu adlar uygulama dizini de olabilir (`app/vendor/page.tsx`: satıcı sayfası): yalnız deponun ya da bir paketin kökünde üretilmiş sayılır. */
const URETILMIS_KOK = /^(?:(?:apps|packages|services)\/[^/]+\/)?(?:dist|build|out|target|vendor|coverage|public\/build)\//;
const URETILMIS_AD = /(?:\.min\.(?:js|css|mjs)|\.map|\.snap|\.bundle\.js|\.(?:generated|gen)\.\w+|\.(?:g|freezed)\.dart|\.pb\.go|_pb2(?:_grpc)?\.pyi?|\.designer\.cs)$|(?:^|\/)meta\/(?:\d+_snapshot|_journal)\.json$/i;
const TEST_DIZINI = /(?:^|\/)(?:__tests__|__mocks__|__fixtures__|tests?|specs?|e2e|cypress|playwright|fixtures|testdata|test-data|mocks|androidTest)\//;
const TEST_ADI = /(?:[._-](?:test|tests|spec|e2e|stories|story|cy|mock|fixture)\.(?:[cm]?[jt]sx?|py|rb|php|java|kt|cs|go|swift|dart|vue|svelte)|(?:^|\/)(?:test_[^/]*|conftest)\.py|[^/]Tests?\.(?:java|kt|php|cs|swift))$/;
const BELGE = /\.(?:md|mdx|markdown|rst|adoc|txt|tex|po|pot)$|(?:^|\/)(?:licen[cs]e|notice|copying|changelog|authors|contributors|codeowners|readme)$/i;
const GELISTIRME =
  /(?:^|\/)(?:\.github|\.gitlab|\.circleci|\.husky|\.vscode|\.idea|\.devcontainer|\.changeset)\/|(?:^|\/)(?:\.gitlab-ci\.ya?ml|azure-pipelines\.ya?ml|bitbucket-pipelines\.ya?ml|\.travis\.yml|jenkinsfile|\.npmrc|\.yarnrc(?:\.yml)?|\.git(?:modules|ignore|attributes)|\.pre-commit-config\.yaml|renovate\.json5?|\.renovaterc(?:\.json)?|\.editorconfig|\.eslintrc[^/]*|eslint\.config\.\w+|\.prettierrc[^/]*|prettier\.config\.\w+|[jt]sconfig[^/]*\.json|biome\.jsonc?|turbo\.json|nx\.json|(?:jest|vitest|playwright|cypress)\.config\.\w+)$/i;
const GERI_ALMA = /(?:^|[/._-])down\.sql$|(?:^|\/)(?:down|rollback|undo)\/[^/]+\.sql$|(?:^|\/)U\d[^/]*__[^/]*\.sql$/i;

/** İçeriği işaret vermeyecek dosyanın sınıfı; taranacak dosyada null. Taranmayan dosyalar ekranda adıyla söylenir. */
export function dosyaSinifi(yol) {
  if (KILIT.test(yol)) return "kilit dosyası";
  if (URETILMIS_DIZIN.test(yol) || URETILMIS_KOK.test(yol) || URETILMIS_AD.test(yol)) return "üretilmiş dosya";
  if (TEST_DIZINI.test(yol)) return "test";
  if (paketDosyasiMi(yol)) return null;
  if (TEST_ADI.test(yol)) return "test";
  if (GELISTIRME.test(yol)) return "geliştirme ayarı";
  if (BELGE.test(yol)) return "belge";
  return GERI_ALMA.test(yol) ? "geri alma betiği" : null;
}

// --- yorumlar ----------------------------------------------------------------------------------------------------

const C_AILESI = /^(?:[cm]?[jt]sx?|vue|svelte|astro|java|kts?|swift|go|rs|cc?|cpp|h|hpp|cs|php|dart|scss|less|css|gradle|groovy|scala|json[c5]?|proto)$/;
const DIYEZLI = /^(?:py|rb|sh|bash|zsh|fish|ps1|ya?ml|toml|env|conf|cfg|ini|properties|dockerfile|makefile|mk|tf|tfvars|hcl|r|pl|exs?|php|caddyfile|graphql)$/;
const HTML_AILESI = /^(?:html?|xhtml|xml|vue|svelte|astro|php|erb|ejs|hbs|cshtml|razor|jinja2?|j2|twig|plist|xaml|resx)$/;

/**
 * Satırların yorumsuz hâli (satır sayısı korunur). Dize içindeki `//` ve `#` yorum değildir. Parça bir blok yorumun ortasında başlamış olabilir: açılışı
 * görünmeyen kapanışa kadarki her şey yorumdur.
 */
export function yorumsuz(metinler, tur) {
  const c = C_AILESI.test(tur);
  const html = HTML_AILESI.test(tur);
  const diyez = DIYEZLI.test(tur);
  const tire = /^(?:sql|lua)$/.test(tur);
  const bloklar = [...(c || tire ? [["/*", "*/"]] : []), ...(html ? [["<!--", "-->"], ["{{--", "--}}"]] : [])];
  let kapanis = null;
  for (const [ac, kapa] of bloklar) {
    const ilk = metinler.findIndex((m) => m.includes(ac) || (m.trimEnd().endsWith(kapa) && !/["'`]/.test(m)));
    if (ilk !== -1 && !metinler[ilk].includes(ac)) kapanis = kapa;
  }
  let onceki = ":"; // dosyanın ya da parçanın başındaki üç tırnak belge dizesidir
  return metinler.map((m) => {
    let sonuc = "";
    let tirnak = null;
    let i = 0;
    if (kapanis === null && !/["'`/#<{-]/.test(m) && !(c && /^\s*\*/.test(m))) {
      if (m.trim() !== "") onceki = m.trimEnd();
      return m;
    }
    if (tur === "py" && kapanis === null) {
      const belge = /^\s*[rub]?("""|''')/i.exec(m);
      if (belge !== null && onceki.endsWith(":")) {
        if (m.indexOf(belge[1], belge[0].length) === -1) kapanis = belge[1];
        return "";
      }
    }
    if (c && kapanis === null && /^\s*\*(?:\s+(?!\{)|\/|$)/.test(m)) return ""; // belge yorumunun ara satırı
    while (i < m.length) {
      if (kapanis !== null) {
        const k = m.indexOf(kapanis, i);
        if (k === -1) break;
        i = k + kapanis.length;
        kapanis = null;
        continue;
      }
      const h = m[i];
      if (tirnak !== null) {
        if (h === "\\") sonuc += m[i++];
        else if (h === tirnak) tirnak = null;
        sonuc += m[i++] ?? "";
        continue;
      }
      const blok = bloklar.find(([ac]) => m.startsWith(ac, i));
      if (blok !== undefined) {
        kapanis = blok[1];
        i += blok[0].length;
        continue;
      }
      if (c && tur !== "css" && h === "/" && m[i + 1] === "/" && m[i - 1] !== ":") break;
      if (diyez && h === "#" && (i === 0 || /\s/.test(m[i - 1]))) break;
      if (tire && h === "-" && m[i + 1] === "-") break;
      // `Türkiye'den`, `don't`: iki harf arasındaki kesme işareti dize açmaz
      if (h === '"' || h === "`" || (h === "'" && !(/\p{L}/u.test(m[i - 1] ?? "") && /\p{L}/u.test(m[i + 1] ?? "")))) tirnak = h;
      sonuc += h;
      i++;
    }
    if (sonuc.trim() !== "") onceki = sonuc.trimEnd();
    return sonuc;
  });
}

// --- görünümler --------------------------------------------------------------------------------------------------

/** Dosyanın `+` (yeni) ya da `-` (eski) görünümü, parça parça: `[{ baslik, satirlar: [{ satir, metin, degisti }] }]`. */
export function gorunumler(dosya, tur) {
  const oteki = tur === "+" ? "-" : "+";
  return dosya.parcalar.map((p) => ({
    baslik: p.baslik,
    satirlar: p.satirlar.filter((s) => s.tur !== oteki).map((s) => ({ satir: tur === "+" ? s.yeni : s.eski, metin: s.metin, degisti: s.tur === tur })),
  }));
}

const girinti = (metin) => metin.length - metin.trimStart().length;

/** Bundan uzun satır (tek satırlık betik, gömülü veri) okunmaz; dosyası «okunamayan»dır. SQL dökümünde satır boyu sınırı yoktur. */
export const AZAMI_SATIR = 5000;
/** Uzun satırı da okunan dosyalar: okuyucuları her karaktere bir kez bakar. */
const SATIR_SINIRSIZ = /(?:^|\/)package\.json$|\.(?:sql|ddl|pgsql|psql|mysql|sql\.erb)$/i;
/** Dosyada okunmayacak kadar uzun bir satır değişmiş mi. */
export const uzunSatirVarMi = (dosya) => !SATIR_SINIRSIZ.test(dosya.yol) && [...dosya.eklenen, ...dosya.silinen].some((s) => s.metin.length > AZAMI_SATIR);

/** Boşluk dizileri tek boşluk: kalıplardaki art arda `\s*`ler uzun boşlukta yavaşlar. */
export const boslukKis = (metin) => metin.replace(/\s{2,}/g, " ");
const AZAMI_GIRINTI = 200;
/** Okuyuculara verilen satır: çok uzunsa boş; girintisi korunur (en çok 200), içindeki boşluk dizileri kısalır. */
const sade = (metin) => (metin.length > AZAMI_SATIR ? "" : metin.slice(Math.max(0, girinti(metin) - AZAMI_GIRINTI)).trimEnd().replace(/(\S)\s{2,}/g, "$1 "));
const sadeParcalar = (parcalar) => parcalar.map((p) => ({ baslik: sade(p.baslik), satirlar: p.satirlar.map((s) => ({ ...s, metin: sade(s.metin) })) }));

/** Göçün geri alma bölümünü boşaltır: oradaki `ADD COLUMN`, silinen bir sütunu geri koyar. Bölüm parçadan önce başlamışsa `@@` başlığı bunu söyler. Satır numaraları korunur. */
function geriAlmasiz(satirlar, geri, ileri, baslik) {
  let kapali = geri.test(baslik);
  return satirlar.map((s) => {
    if (geri.test(s.metin)) kapali = true;
    else if (ileri.test(s.metin)) kapali = false;
    return kapali ? { ...s, metin: "" } : s;
  });
}

// --- SQL ---------------------------------------------------------------------------------------------------------

// Tekrarlar sınırlıdır (en uzun gerçek ad 128 harf): kapanmayan `[` yığınında süre doğrusal kalır
const SQL_AD = '(?:"[^"\\n]{1,200}"|`[^`\\n]{1,200}`|\\[[^\\]\\n]{1,200}\\]|[\\p{L}_#@][\\p{L}\\p{N}_$#@]*)';
const SQL_YOL = `${SQL_AD}(?:\\s*\\.\\s*${SQL_AD})*`;
const TABLO_BASI = new RegExp(`\\b(?:CREATE|ALTER)\\b[^;()]{0,60}?\\bTABLE\\s+(?:(?:IF\\s+(?:NOT\\s+)?EXISTS|ONLY)\\s+)*(${SQL_YOL})`, "iu");
const YENIDEN_ADLANDIRMA = new RegExp(`\\bALTER\\s+TABLE\\s+(${SQL_YOL})\\s+RENAME\\s+TO\\s+(${SQL_AD})`, "giu");
const KOPYALAMA = new RegExp(`\\bINSERT\\s+INTO\\s+(${SQL_YOL})\\s*\\(([^()]*)\\)\\s*SELECT\\b`, "giu");
const SQL_TURLERI =
  "n?(?:var)?char|n?varchar2|character|(?:tiny|medium|long)?text|n?text|citext|(?:big|small|tiny|medium)?int(?:eger|\\d)?|(?:big|small)?serial|numeric|number|decimal|real|double|float\\d?|money|bool(?:ean)?|bit|date(?:time\\w*)?|time(?:stamp\\w*)?|interval|uuid|uniqueidentifier|jsonb?|xml|bytea|(?:tiny|medium|long)?blob|(?:var)?binary|clob|enum|year|inet|point|geo\\w+|vector";
const SUTUN_TANIMI = new RegExp(`^\\s*${SQL_AD}\\s+(?:${SQL_TURLERI})\\b`, "iu");
const IFADE_BASI = /^\s*(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|SELECT|WITH|SET|BEGIN|COMMIT|ROLLBACK|START|GRANT|REVOKE|COMMENT|TRUNCATE|PRAGMA|USE|GO|DO|DECLARE|EXEC|EXECUTE|CALL|REPLACE|MERGE|ANALYZE|VACUUM|LOCK|UNLOCK|COPY|IF|END|RETURN|LANGUAGE)\b/i;
const SQL_GERI = /^\s*--\s*(?:\+\s*(?:goose|migrate)\s+down|migrate:\s*down|down\s+migration\s*$)/i;
const SQL_ILERI = /^\s*--\s*(?:\+\s*(?:goose|migrate)\s+up|migrate:\s*up|up\s+migration\s*$)/i;

const tirnaksiz = (ad) => ad.replace(/^["`[]|["`\]]$/g, "");
const SQL_ADLARI = new RegExp(SQL_AD, "gu");
/** `"public"."Hasta"` → `Hasta`. */
const sonParca = (yol) => tirnaksiz(yol.match(SQL_ADLARI).at(-1));

/** Parça bir ifadenin ortasında başlıyorsa önüne konacak ifade başı; değilse boş metin. */
function sqlOneki(satirlar, baslik) {
  const ilk = satirlar.findIndex((s) => !/^\s*(?:--.*|#.*|\/\*.*\*\/\s*)?$/.test(s.metin));
  if (ilk === -1) return "";
  const metin = satirlar[ilk].metin;
  if (IFADE_BASI.test(metin) && !SUTUN_TANIMI.test(metin)) return "";
  const bas = TABLO_BASI.exec(baslik);
  const acik = (baslik.match(/\(/g)?.length ?? 0) > (baslik.match(/\)/g)?.length ?? 0) || !baslik.includes("(");
  if (bas !== null && acik && !/;\s*$/.test(baslik)) {
    if (/^\s*ALTER\b/i.test(bas[0])) return /^\s*(?:ADD|DROP|ALTER|MODIFY|CHANGE|RENAME|,)/i.test(metin) ? bas[0] : "";
    return /^\s*\(/.test(metin) ? bas[0] : `${bas[0]} (`;
  }
  if (baslik !== "" && IFADE_BASI.test(baslik)) return "";
  for (const s of satirlar.slice(ilk)) {
    if (SUTUN_TANIMI.test(s.metin)) return `CREATE TABLE "${BILINMEYEN_TABLO}" (`;
    if (/^\s*\)/.test(s.metin) || IFADE_BASI.test(s.metin)) return "";
  }
  return "";
}

// Okunmayan ifadelerden hangileri söylenir: tablo kuran, sütun ekleyen ya da sütunun adını, türünü değiştiren. `CREATE INDEX`, `ENABLE ROW LEVEL SECURITY`, `RENAME TO` zararsızdır
const TABLO_KURAN = /\bCREATE(?:\s+(?!(?:FOR|ON|OF)\b)[\w.[\]"]{1,60}){0,4}\s+TABLE\b(?!\s+(?:IF\s+NOT\s+EXISTS\s+)?\S{1,200}\s+PARTITION\s+OF\b)/i;
const TABLO_DEGISTIREN = /\bALTER(?:\s+\w{1,30}){0,2}\s+TABLE\b/i;
const SUTUN_DEGISTIREN =
  /\bADD\s+(?!(?:CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|INDEX|KEY|FULLTEXT|SPATIAL|EXCLUDE|PERIOD|PARTITION|DEFAULT|GENERATED|MASKED|PERSISTED|ROWGUIDCOL|SPARSE|SYSTEM|SUPPLEMENTAL|ROW|VALUE)\b|(?:HIDDEN|COLUMN)\s*(?:[,;]|$))|\bRENAME\s+(?!(?:TO|AS|INDEX|KEY|CONSTRAINT|PARTITION)\b)|\b(?:CHANGE|MODIFY)\s+(?!PARTITION\b)/i;
const SUTUN_ADI_DEGISTIREN = /\bsp_rename\b[^;]{0,400}\bCOLUMN\b/i;
/** Metninde SQL geçse de tablo değiştirmeyen ifadeler. */
const VERI_IFADESI = /^(?:COMMENT|INSERT|UPDATE|DELETE|SELECT|WITH|RAISE|PRINT|GRANT|REVOKE)\b/i;

/** Koddaki dizede `${tablo}` ya da `{tablo}` yerine konan harf: tarayıcı onu adın parçası sayar. */
const SABLON = "\u00a4";
/** Koddaki metin tablo kuruyor mu, sütun değiştiriyor mu: tablonun adını ve gövdeyi de arar; «Create table» bir düğmenin yazısı, «CREATE TABLE ve ALTER TABLE» bir açıklama olabilir. */
const KOD_TABLO_ADI = `(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+|ONLY\\s+)*(?:${SQL_YOL}|\\{\\{[^{}]{0,200}\\}\\}|[$%{:${SABLON}]\\S{0,200})`;
const KOD_TABLO_KURAN = new RegExp(`${TABLO_KURAN.source}(?:\\s+${KOD_TABLO_ADI}(?:\\s*\\(|\\s+(?:AS|LIKE|USING)\\b)|(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s*["'\`]\\s*[+.])`, "iu");
const KOD_TABLO_DEGISTIREN = new RegExp(`${TABLO_DEGISTIREN.source}\\s+${KOD_TABLO_ADI}\\s+(?:${SUTUN_DEGISTIREN.source})`, "iu");

/** Metin tablo kuruyor ya da sütun değiştiriyor mu. `kod`: metin koddan geldi. */
function semaIfadesiMi(metin, kod = false) {
  if (SUTUN_ADI_DEGISTIREN.test(metin)) return true;
  if (kod) return KOD_TABLO_KURAN.test(metin) || KOD_TABLO_DEGISTIREN.test(metin);
  const degistiren = TABLO_DEGISTIREN.exec(metin);
  return TABLO_KURAN.test(metin) || (degistiren !== null && SUTUN_DEGISTIREN.test(metin.slice(degistiren.index + degistiren[0].length)));
}

const SUTUN_EYLEMI = new RegExp(`^(?:${SUTUN_DEGISTIREN.source})`, "i");

/** `ddlSutunlari`nın okumadığı ifade, eylem ya da öğe sütun saklıyor olabilir mi. */
function soylenirMi({ tur, konum, bitis }, metin, kod) {
  if (tur === "oge" || tur === "ic") return true;
  const parca = metin.slice(konum, bitis);
  if (tur === "eylem") return SUTUN_EYLEMI.test(parca);
  if (/^SELECT\b/i.test(parca)) return /\bAS\s*$/i.test(metin.slice(Math.max(0, konum - 20), konum)); // `CREATE TABLE … (…) AS SELECT`
  return !VERI_IFADESI.test(parca) && semaIfadesiMi(parca, kod);
}

const SQL_KISMEN = "kısmen okundu: sütun ekleyen ya da değiştiren bir ifade tanınmadı";

/** Sırası `konum`u içeren satır; `baslar`: satırların metindeki başlangıçları. */
function satirSirasi(baslar, konum) {
  let [a, b] = [0, baslar.length - 1];
  while (a < b) {
    const orta = (a + b + 1) >> 1;
    if (baslar[orta] <= konum) a = orta;
    else b = orta - 1;
  }
  return a;
}

/** Bir tablo ya da sütun adının yazılan en uzun hâli; veritabanlarının sınırı 128 harftir. */
const AZAMI_AD = 128;

/**
 * Bir SQL parçasının değişen satırlarındaki sütunları: `{ sutunlar: [{ tablo, ad, satir }], gorulenSatirlar, kirpildi, kismen }`. `gorulenSatirlar`: sütun tanımı okunan değişmiş satırlar, sonuca girmeyen
 * kopyalar dâhil. `kismen`: değişen satırda sütunu okunmayan bir şema ifadesi var. `kod`: SQL koddaki bir dizeden geldi.
 */
function sqlOku(ham, baslik, geriDahil = false, kod = false) {
  const satirlar = [{ satir: 0, metin: sqlOneki(ham, baslik), degisti: false }, ...(geriDahil ? ham : geriAlmasiz(ham, SQL_GERI, SQL_ILERI, ""))];
  // `DO $$ … $$` gövdesi tarayıcı için tek bir dizedir; işaretler silinince içindeki `ALTER TABLE` okunur
  const metin = satirlar.map((s) => s.metin).join("\n").replace(/\$(?:[A-Za-z_]\w*)?\$/g, (e) => " ".repeat(e.length));
  const gorulenSatirlar = new Set();
  if (!/\btable\b|\bsp_rename\b/i.test(metin)) return { sutunlar: [], gorulenSatirlar, kirpildi: false, kismen: null };
  const okunan = ddlSutunlari(metin);
  const baslar = [];
  const degisenSayisi = [0]; // ilk `k` satırın kaçı değişmiş
  let bas = 0;
  for (const s of satirlar) {
    baslar.push(bas);
    bas += s.metin.length + 1;
    degisenSayisi.push(degisenSayisi.at(-1) + (s.degisti ? 1 : 0));
  }
  let kismen = okunan.okunmayan.some((x) => {
    const [ilk, son] = [satirSirasi(baslar, x.konum), satirSirasi(baslar, x.bitis - 1)];
    if (degisenSayisi[son + 1] === degisenSayisi[ilk]) return false;
    if (x.tur !== "acik") return soylenirMi(x, metin, kod);
    // kapanmayan tırnak ya da yorum, kalan satırları yutmuş (parça bir dizenin ortasında başlıyorsa tırnaklar kayar)
    const yutulan = satirlar.slice(ilk + 1).filter((s) => s.degisti).map((s) => s.metin);
    return yutulan.some((m) => SUTUN_TANIMI.test(m)) || semaIfadesiMi(yutulan.join("\n"), kod);
  });

  // SQLite'ta sütun eklemek için tablo yeniden kurulur: `CREATE "new_X"`, `INSERT … SELECT`, `RENAME TO "X"`. Kopyalanan sütunlar eskiden de vardı
  const yeniAdlar = new Map([...metin.matchAll(YENIDEN_ADLANDIRMA)].map((e) => [sonParca(e[1]).toLowerCase(), tirnaksiz(e[2])]));
  const kopyalanan = new Set([...metin.matchAll(KOPYALAMA)].flatMap((e) => e[2].split(",").map((a) => `${sonParca(e[1])}\u0000${tirnaksiz(a.trim())}`.toLowerCase())));

  const sutunlar = [];
  const gorulen = new Set();
  for (const { tablo, ad, konum } of okunan.sutunlar) {
    const s = satirlar[satirSirasi(baslar, konum)];
    if (!s.degisti) continue;
    if (ad.includes("\n") || (kod && ad.includes(SABLON))) {
      kismen = true; // tırnaklar kaymış, ad sonraki satırları yutmuş; ya da adı kod kuruyor
      continue;
    }
    gorulenSatirlar.add(s.satir);
    const sonAd = tablo.split(".").at(-1).replaceAll(SABLON, ""); // `[dbo.Hasta]`: şema öneki tırnağın içinde
    const tabloAdi = /[\p{L}\p{N}]/u.test(sonAd) ? sonAd : BILINMEYEN_TABLO; // `ALTER TABLE ${tablo} ADD …`
    const anahtar = `${tabloAdi}\u0000${ad}`.toLowerCase();
    const yeniAd = yeniAdlar.get(tabloAdi.toLowerCase());
    if (gorulen.has(anahtar) || (yeniAd !== undefined && kopyalanan.has(anahtar))) continue;
    gorulen.add(anahtar);
    sutunlar.push({ tablo: (yeniAd ?? tabloAdi).slice(0, AZAMI_AD), ad: ad.slice(0, AZAMI_AD), satir: s.satir });
  }
  return { sutunlar, gorulenSatirlar, kirpildi: okunan.kirpildi, kismen: kismen ? SQL_KISMEN : null };
}

/** Koddaki dizeler: `{ konum, icerik }`. Kapanmayan üç tırnak ve gömülü belge dize sayılmaz; kapanmayan şablon (ters tırnak) parçanın sonuna kadar gider ve okunmaz. */
function* dizeler(metin) {
  const kapanmaz = new Set();
  const kapanmayan = { '"': 0, "'": 0 }; // satırında kapanmayan tırnak: bu konuma kadarki aynı tırnaklar kaçışlıdır, dize açmaz
  let belgeSonlari = null; // gömülü belgenin kapanışı olabilecek satırlar: ad → konumlar
  const belgeSonu = (ad, bas) => {
    if (belgeSonlari === null) {
      belgeSonlari = new Map();
      for (const e of metin.matchAll(/^[^\S\n]{0,100}(\w{1,60})\b/gm)) {
        if (!belgeSonlari.has(e[1])) belgeSonlari.set(e[1], []);
        belgeSonlari.get(e[1]).push(e.index + e[0].length - e[1].length);
      }
    }
    const konumlar = belgeSonlari.get(ad) ?? [];
    let k = 0;
    while (k < konumlar.length && konumlar[k] < bas) k++;
    konumlar.splice(0, k); // sonraki arama daha ileriden başlar
    return konumlar[0] ?? -1;
  };
  const acan = /"""|'''|["'`]|<<<\s?['"]?(\w{1,60})['"]?\n|<<[~-]?['"]?([A-Z]\w{0,59})['"]?/g;
  for (let e = acan.exec(metin); e !== null; e = acan.exec(metin)) {
    if (e.index < (kapanmayan[e[0]] ?? 0)) continue;
    let bas = e.index + e[0].length;
    if (e[2] !== undefined) {
      const satirSonu = metin.indexOf("\n", bas);
      bas = (satirSonu === -1 ? metin.length : satirSonu) + 1; // belge sonraki satırda başlar
    }
    const belge = e[1] ?? e[2];
    let son = -1;
    if (belge !== undefined) son = belgeSonu(belge, bas);
    else if (e[0].length === 3) {
      if (!kapanmaz.has(e[0])) son = metin.indexOf(e[0], bas);
      if (son === -1) kapanmaz.add(e[0]);
    } else {
      for (son = bas; son < metin.length && metin[son] !== e[0] && (e[0] === "`" || metin[son] !== "\n"); son++) if (metin[son] === "\\") son++;
      if (metin[son] !== e[0]) {
        if (e[0] === "`") return;
        kapanmayan[e[0]] = son;
        son = -1;
      }
    }
    if (son === -1) continue;
    yield { konum: bas, icerik: metin.slice(bas, son) };
    acan.lastIndex = son + (belge ?? e[0]).length;
  }
}

const IFADE = /\$?\{[^{}\n]{1,200}\}/g;
const GOMULU_DDL = /\b(?:create|alter)\s{1,20}(?:temp\w{0,10}\s{1,20})?table\b/i;

/** Koddaki dizelerin içinde duran `CREATE TABLE` ve `ALTER TABLE` ifadeleri; `dizeSatirlari`: bu dizelerin satırları. Dize dışındaki (yorumdaki) SQL okunmaz. */
function gomuluSql(satirlar, tur) {
  const sonuc = { sutunlar: [], gorulenSatirlar: new Set(), dizeSatirlari: new Set(), kirpildi: false, kismen: null };
  if (!GOMULU_DDL.test(satirlar.map((s) => s.metin).join("\n"))) return sonuc;
  const metin = yorumsuz(satirlar.map((s) => s.metin), tur).join("\n");
  let ilk = 0; // dizenin başladığı satır
  let konum = 0;
  for (const dize of dizeler(metin)) {
    for (let k = metin.indexOf("\n", konum); k !== -1 && k < dize.konum; k = metin.indexOf("\n", konum)) (ilk++, (konum = k + 1));
    if (!GOMULU_DDL.test(dize.icerik)) continue;
    const son = dize.konum + dize.icerik.length;
    if (/\b(?:table|exists)\s*$/i.test(dize.icerik) && /^["'`]\s*[+.]/.test(metin.slice(son, son + 100))) continue; // tablonun adı değişkende: `okunmayanSqlVarMi` söyler
    const icerik = dize.icerik.replace(/\\(?:(["'`])|[nrt])/g, (_e, tirnak) => tirnak ?? " ");
    const parca = icerik.replace(IFADE, SABLON).replace(IFADE, SABLON).split("\n"); // iki kez: `${ad({ a })}`
    const s = sqlOku(parca.map((m, i) => ({ ...satirlar[ilk + i], metin: m })), "", false, true);
    for (const x of s.sutunlar) sonuc.sutunlar.push(x);
    for (const x of s.gorulenSatirlar) sonuc.gorulenSatirlar.add(x);
    for (let i = 0; i < parca.length; i++) sonuc.dizeSatirlari.add(satirlar[ilk + i].satir);
    sonuc.kirpildi ||= s.kirpildi;
    sonuc.kismen ??= s.kismen;
  }
  return sonuc;
}

// Sütun tanımına benzeyen satır: `tckn TEXT NOT NULL,`, birleştirilen dizede `"ADD COLUMN tckn varchar(11)" +`
// Kısıt sözcükleri İngilizce düz yazıda da geçer («Please double check your model»): yalnız SQL'deki yazılışı sayılır.
const KISIT_SONU = "(?=\\s*(?:$|[,()'\"`;]|(?:NOT|NULL|PRIMARY|DEFAULT|REFERENCES|UNIQUE|CHECK|COLLATE|COMMENT|CONSTRAINT|GENERATED|ON)\\b))";
const KISITLAR =
  "(?:NOT\\s+NULL|NULL|PRIMARY\\s+KEY|COLLATE|CONSTRAINT|AUTO_?INCREMENT|UNSIGNED|CHARACTER\\s+SET|GENERATED\\s+(?:ALWAYS|BY\\s+DEFAULT)\\s+AS)\\b|CHECK\\s*\\(|COMMENT\\s+\\\\?['\"]|" +
  `(?:UNIQUE|IDENTITY)\\b${KISIT_SONU}|DEFAULT\\s+(?:[^\\s\\w]|\\d|\\w[\\w.]*${KISIT_SONU})|REFERENCES\\s+${SQL_YOL}${KISIT_SONU}`;
const SUTUN_SATIRI = new RegExp(
  `^\\s*["'\`]?\\s*(?<ekle>ADD\\s+COLUMN\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?)?(?<ad>${SQL_AD})\\s+(?<tur>${SQL_TURLERI})\\b(?<boy>\\s*\\([^()]{0,40}\\))?(?<kisit>\\s+(?:${KISITLAR}).{0,500})?\\s*(?<virgul>,)?\\)?\\s*(?:["'\`][\\s+.,;)]*)?$`,
  "iu",
);
const SUTUN_EKLEYEN = new RegExp(`\\bADD\\s+COLUMN\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${SQL_AD}\\s+(?:${SQL_TURLERI})\\b`, "iu");
/** Kodda sütun adı olmayan ilk sözcükler (`return text`, `const text,`). */
const SUTUN_ADI_OLMAYAN =
  /^(?:const|let|var|val|return|case|type|new|public|private|protected|static|final|readonly|as|in|is|and|or|not|if|else|select|from|where|by|set|values|returning|returns|declare|out|distinct|order|group|on|import|export|default|yield|await|throw|delete|void|def|func|fn|the|a|an|this|that|for|with|of|to|int|bool|string|float|double|char|long|short)$/i;
/** Başka dilde anlamı olmayan SQL türleri; `text`, `date`, `int` yalnız büyük harfle yazılmışsa böyledir. */
const OZGUN_TUR = /^(?:n?varchar2?|nchar|character|(?:tiny|medium|long|n)text|citext|(?:big|small|tiny|medium)int|(?:big|small)?serial|numeric|timestamptz|datetime2|uniqueidentifier|jsonb|bytea|(?:tiny|medium|long)blob|varbinary)$/i;

/** Satır tek başına bir sütun tanımı mı: `kesin`, ancak çevresinde SQL varsa `belki`, değilse null. */
function sutunSatiriMi(metin) {
  const e = SUTUN_SATIRI.exec(metin)?.groups;
  if (e === undefined || SUTUN_ADI_OLMAYAN.test(e.ad)) return null;
  const ozgun = OZGUN_TUR.test(e.tur) || (e.tur.length > 2 && e.tur === e.tur.toUpperCase());
  return e.ekle !== undefined || e.kisit !== undefined || (ozgun && (e.virgul !== undefined || e.boy !== undefined)) ? "kesin" : "belki";
}

/** SQL okuyucusuna verilmeyen eklenen satırlarda şema ifadesi ya da sütun tanımı var mı: dize parçada bölünmüştür, birleştirilerek kurulmuştur ya da dosyanın okuyucusu yoktur. */
function okunmayanSqlVarMi(satirlar, baslik, tur, gomulu) {
  if (!satirlar.some((s) => s.degisti && (/\btable\b/i.test(s.metin) || SUTUN_EKLEYEN.test(s.metin) || SUTUN_ADI_DEGISTIREN.test(s.metin) || sutunSatiriMi(s.metin) !== null))) return false;
  const kodlar = yorumsuz(satirlar.map((s) => s.metin), tur).map((m) => m.replace(/(?:^|\s)--(?:\s.*)?$/, ""));
  let sqlVar = null; // parçada SQL olduğu başka bir yerinden belli mi
  return satirlar.some((s, i) => {
    if (!s.degisti || gomulu.gorulenSatirlar.has(s.satir)) return false;
    if (SUTUN_EKLEYEN.test(kodlar[i])) return true;
    if (gomulu.dizeSatirlari.has(s.satir)) return false; // okundu; söylenecek bir şey varsa `gomulu.kismen`dedir
    if (SUTUN_ADI_DEGISTIREN.test(kodlar[i])) return true;
    if (/\btable\b/i.test(kodlar[i])) {
      const ifade = kodlar.slice(i, i + 4).join(" ");
      if ([KOD_TABLO_KURAN, KOD_TABLO_DEGISTIREN].some((k) => (k.exec(ifade)?.index ?? Infinity) < kodlar[i].length)) return true; // ifade bu satırda başlıyor
    }
    const sutun = sutunSatiriMi(kodlar[i]);
    if (sutun !== "belki") return sutun === "kesin";
    sqlVar ??= semaIfadesiMi(baslik, true) || kodlar.some((m) => sutunSatiriMi(m) === "kesin" || (/\btable\b/i.test(m) && semaIfadesiMi(m, true)));
    return sqlVar;
  });
}

// --- Prisma ------------------------------------------------------------------------------------------------------

const PRISMA_BLOK = /^\s*(model|view|type|enum|datasource|generator)\s+(\w+)\s*\{?/;
const PRISMA_TURLERI = new Set(["String", "Boolean", "Int", "BigInt", "Float", "Decimal", "DateTime", "Json", "Bytes", "Unsupported"]);

/**
 * Farkın bütün dosyalarından toplanan tanımlar: Prisma'nın model ve enum adları (şema birden çok dosyaya bölünebilir) ile kod şemalarındaki sınıfların veritabanındaki tablo adları (`tablo`: göç yalnız
 * model adını yazar, açık ad modeldedir).
 */
export function semaTanimlari(dosyalar) {
  const tanimlar = { model: new Set(), enum: new Set(), tablo: new Map() };
  for (const d of dosyalar) {
    if (uzanti(d.yol) === "prisma") {
      for (const p of d.parcalar) {
        for (const metin of [p.baslik, ...p.satirlar.map((s) => s.metin)]) {
          const e = PRISMA_BLOK.exec(metin);
          if (e !== null) tanimlar[e[1]]?.add(e[2]);
        }
      }
    } else if (dosyaSinifi(d.yol) === null) sinifAdlariniTopla(d, tanimlar.tablo);
  }
  return tanimlar;
}

/**
 * Model alanları. İlişki alanı sütun değildir: `@relation` taşıyan, türü bir model olan ya da türü bilinmeyen liste. Türü bilinmeyen tekil alan enum sayılır; Prisma'da birebir ilişkinin öbür ucu
 * aynı farkta, kendi modelinin altında görünür.
 */
function prismaOku(parcalar, tanimlar) {
  const satirlar = parcalar.flatMap((p) => [{ metin: p.baslik, bas: true }, ...p.satirlar]);
  const sutunlar = [];
  let blok = null;
  for (const s of satirlar) {
    const metin = s.metin.replace(/\/\/.*$/, "");
    const bas = PRISMA_BLOK.exec(metin);
    if (bas !== null && (s.bas || metin.includes("{"))) blok = { tur: bas[1], tablo: { ad: bas[2] } };
    else if (s.bas || /^\s*\}/.test(metin)) blok = null;
    if (bas !== null || blok === null || !["model", "view", "type"].includes(blok.tur)) continue;
    const esleme = /@@map\(\s*(?:name\s*:\s*)?"([^"]+)"/.exec(metin);
    if (esleme !== null) blok.tablo.ad = esleme[1];
    const alan = /^\s*(\w+)\s+(\w+)(?:\([^)]*\))?(\[\])?(.*)$/.exec(metin);
    if (alan === null || !s.degisti) continue;
    const [, ad, tur, liste, kalan] = alan;
    if (/@relation\b/.test(kalan) || (!PRISMA_TURLERI.has(tur) && !tanimlar.enum.has(tur) && (liste !== undefined || tanimlar.model.has(tur)))) continue;
    sutunlar.push({ tablo: blok.tablo, ad: /(?:^|[^@])@map\(\s*(?:name\s*:\s*)?"([^"]+)"/.exec(kalan)?.[1] ?? ad, satir: s.satir });
  }
  return sutunlar.map((x) => ({ ...x, tablo: x.tablo.ad }));
}

// --- kod içindeki şema (çatılar) ---------------------------------------------------------------------------------

/**
 * Açık tabloyu tutar: tabloyu açan satırdan daha içeride olmayan ilk satırda tablo kapanır. Tablo `{ ad, sinif, acikAd }` nesnesidir: `sinif` true ise `ad` model ya da sınıf adıdır; veritabanındaki adı
 * (`acikAd`) sonradan, hatta tablo kapandıktan sonra okunabilir (`db_table`, `tableName`).
 */
class TabloDefteri {
  sutunlar = [];
  siniflar = [];
  tablo = null;
  /** Eklenen bir satır şema tanımına benziyor ama okunmadı. */
  okunmayan = false;
  #girinti = 0;
  ac(ad, metin, ek = {}) {
    this.tablo = { ad, ...ek };
    if (ek.sinif) this.siniflar.push(this.tablo);
    this.#girinti = girinti(metin);
  }
  kapat(metin) {
    if (this.tablo !== null && metin.trim() !== "" && girinti(metin) <= this.#girinti) this.tablo = null;
  }
  okunmadi(s) {
    this.okunmayan ||= s.degisti;
  }
  ekle(ad, s, tablo = this.tablo) {
    if (!s.degisti) return undefined;
    this.sutunlar.push({ tablo: tablo ?? { ad: BILINMEYEN_TABLO }, ad, satir: s.satir });
    return this.sutunlar.at(-1);
  }
}

/** Metindeki parantezler: açılanla kapananın farkı ve ilk çağrının bittiği yer (`sonu`; kapanmıyorsa -1). Dize ve satır yorumu içindekiler sayılmaz (`{ comment: "11 hane :(" }`). */
function parantezler(metin) {
  let fark = 0;
  let sonu = -1;
  let tirnak = null;
  for (let i = 0; i < metin.length; i++) {
    const h = metin[i];
    if (tirnak !== null) {
      if (h === "\\") i++;
      else if (h === tirnak) tirnak = null;
    } else if (h === "(") fark++;
    else if (h === ")") {
      if (--fark === 0 && sonu === -1) sonu = i + 1;
    }
    else if (h === '"' || h === "'" || h === "`") tirnak = h;
    else if (h === "/" && metin[i + 1] === "/") break;
  }
  return { fark, sonu };
}
/** Satırın parantez farkı; bir kez sayılır. */
const denge = (s) => (s.denge ??= parantezler(s.metin).fark);
/** Satırlara bölünen bir çağrının parantezi en çok bu kadar satır beklenir. */
const AZAMI_CAGRI = 20;

/** `i`. satırda başlayan çağrının parantezi kapanana kadarki metni, en çok on satır. */
function tamCagri(satirlar, i) {
  let j = i;
  for (let acik = denge(satirlar[i]); acik > 0 && j + 1 < satirlar.length && j < i + 9; ) acik += denge(satirlar[++j]);
  return j === i ? satirlar[i].metin : satirlar.slice(i, j + 1).map((s) => s.metin).join(" ");
}

/** Parantezi satır sonunda açık kalan çağrıyı sonraki üç satırla birleştirir (`op.add_column(⏎ 'hastalar', …`). */
const cagri = (satirlar, i) => (/\(\s*$/.test(satirlar[i].metin) ? satirlar.slice(i, i + 4).map((s) => s.metin).join(" ") : satirlar[i].metin);
/** Birleştirilen çağrıda adın durduğu satır. */
const adinSatiri = (satirlar, i, ad) => satirlar.slice(i, i + 4).find((s) => new RegExp(`["'\`:]${ad}\\b`).test(s.metin)) ?? satirlar[i];

const JS_TABLO = /(?:\b(?:pg|mysql|sqlite|mssql|singlestore|cockroach|gel)Table|\b(?:createTable(?:IfNotExists)?|alterTable)|\.table|\.define)\s*\(\s*["'`]([\w.$-]+)["'`]\s*,/;
const ADSIZ_TABLO = /\b(?:pg|mysql|sqlite|mssql|singlestore|cockroach|gel)Table\s*\(\s*$/;
const JS_INIT = /\b([A-Z]\w*)\.init\s*\(\s*\{/;
const JS_BELGE_SEMASI = /\b(\w{1,80}?)(?:Schema)?\s{0,20}(?::[^=]{1,100})?=\s{0,20}new\s{1,20}(?:\w{1,40}\.)?Schema\b[^(]{0,200}\(\s*\{/;
const JS_SINIF = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)/;
const JS_VARLIK = /^\s*@(?:Entity|Table|Schema)\b\s*(?:\(\s*(?:["'`]([^"'`]+)["'`]|\{[^}]*\b(?:name|tableName|collection)\s*:\s*["'`]([^"'`]+)["'`])?)?/;
const JS_BEZEK = /^\s*@(?:\w*Column|Property|Prop|PrimaryKey)\b/;
const JS_ALAN = /^\s*(?:(?:public|private|protected|readonly|static|declare|override)\s+)*(\w+)\s*[?!]?\s*:/;
const DRIZZLE =
  /^\s*["']?(\w+)["']?\s*:\s*(?:\w+\.)?(?:text|varchar|char|citext|integer|int|bigint|smallint|tinyint|mediumint|serial|bigserial|smallserial|boolean|bit|timestamp|date|time|datetime|interval|json|jsonb|uuid|numeric|decimal|real|double|doublePrecision|float|point|geometry|vector|inet|cidr|macaddr|blob|binary|varbinary|year|customType|\w+Enum)\s*(?:<[^>]*>)?\(\s*(?:["'`]([^"'`]+)["'`])?/;
const SEQUELIZE = /^\s*(\w+)\s*:\s*(?:\{\s*type\s*:\s*)?(?:DataTypes?|Sequelize)\./;
const MONGOOSE = /^\s*(\w+)\s*:\s*(?:\{\s*type\s*:\s*)?\[?\s*(?:\{\s*type\s*:\s*)?(?:String|Number|Date|Boolean|Buffer|Map|(?:\w+\.)*Types\.\w+)\b/;
const SECENEK_ADI = /^(?:type|default|ref|enum|required|index|unique|validate|of|allowNull|field|primaryKey|references|defaultValue)$/;
const KNEX = /\b(?:table|t|tbl|builder)\.(\w+)\(\s*["'`](\w+)["'`]/;
/** Sütun eklemeyen şema çağrıları (Knex, Laravel). */
const SUTUNSUZ_CAGRI = /^(?:drop\w*|rename\w*|index|unique|primary|foreign|fullText|spatialIndex|rawIndex|references|on|onDelete|onUpdate|inTable|comment|engine|charset|collate|after|check\w*|setNullable)$/;
/** Sütun ekleyen, şema dışı kodda karşılığı olmayan çağrı: tablosu görünmese de okunur. */
const SUTUN_CAGRISI = /^(?:\w*(?:string|text|integer|increments|char|date|datetime|time|timestamp|boolean|json|jsonb|uuid|ulid|decimal|float|double|binary|enum|enu|ipAddress|macAddress|geometry|year)(?:Tz)?|specificType|foreignId|id)$/i;
/** Alan listesinde duran ama sütun olmayan değerler: dizin, anahtar, ilişki. */
const SUTUN_OLMAYAN_DEGER = /^(?:\w+\.)*(?:\w*index|unique\w*|primaryKey|foreignKey|check|\w*policy|one|many|relations|async|function)\s*\(/i;
/** Okunmayan yazımlar: TypeORM göçündeki sütun listesi, Convex ve Astro tabloları. */
const JS_OKUNMAYAN_TABLO = /\bnew\s+Table(?:Column)?\s*\(|\bdefineTable\s*\(/;
const JS_OKUNMAYAN_ALAN = /(?:^|[{\s])name\s*:\s*["'`]|\b\w+\s*:\s*(?:v|column)\.\w+\s*\(/;
const TAM_SQL_TURU = new RegExp(`^(?:${SQL_TURLERI})$`, "i");
const JS_GERI = /\bexports\.down\b|\bfunction\s+down\b|\bconst\s+down\s*=|^\s*(?:public\s+)?(?:async\s+)?down\s*(?:\(|:)/;
const JS_ILERI = /\bexports\.up\b|\bfunction\s+up\b|\bconst\s+up\s*=|^\s*(?:public\s+)?(?:async\s+)?up\s*(?:\(|:)/;

const JS_BEZEK_ADI = /\b(?:name|fieldName|field)\s*:\s*["'`]([^"'`]+)["'`]/;
/** Modelin seçeneklerindeki tablo adı (Sequelize, Mongoose); sütunların kapandığı satırda ya da ondan sonra durur. */
const JS_TABLO_ADI = /\b(?:tableName|collection)\s*:\s*["'`]([\w.$-]+)["'`]/;

function jsOku({ baslik, satirlar }) {
  const defter = new TabloDefteri();
  let varlikAdi = null; // @Entity("hastalar"): ardından gelen sınıfın tablo adı
  let varlikAcik = 0; // @Entity({⏎ name: …: açık parantez
  let model = null; // seçenekleri sütunlardan sonra gelen model
  let bezek = null; // @Column(…) okundu, alanı bekleniyor
  let anahtarlar = []; // `iban: {`: türü ve sütun adı sonraki satırlarda
  const acTablo = (ad, metin, ek) => {
    defter.ac(ad, metin, ek);
    anahtarlar = [];
  };
  const hepsi = [{ satir: 0, metin: baslik, degisti: false }, ...satirlar];
  const okunmayanTablo = hepsi.some((s) => JS_OKUNMAYAN_TABLO.test(s.metin));
  let alanGirintisi = null; // açık tablodaki ilk alanın girintisi
  hepsi.forEach((s, i) => {
    let { metin } = s;
    if (bezek !== null && bezek.acik > 0) {
      if (i - bezek.sira < AZAMI_CAGRI) {
        bezek.ad ??= JS_BEZEK_ADI.exec(metin)?.[1] ?? null;
        bezek.acik += denge(s);
        return;
      }
      if (hepsi.slice(bezek.sira, i).some((x) => x.degisti)) defter.okunmayan = true; // parantezi kapanmadı
      bezek = null;
    }
    if (varlikAcik > 0) {
      varlikAdi ??= /\b(?:name|tableName|collection)\s*:\s*["'`]([^"'`]+)["'`]/.exec(metin)?.[1] ?? null;
      varlikAcik += denge(s);
      return;
    }
    if (model !== null) model.acikAd ??= JS_TABLO_ADI.exec(metin)?.[1];
    defter.kapat(metin);

    const varlik = JS_VARLIK.exec(metin);
    if (varlik !== null) {
      varlikAdi = varlik[1] ?? varlik[2] ?? null;
      varlikAcik = denge(s);
      if (varlikAcik > 0) return;
    }
    const sinif = JS_SINIF.exec(metin);
    if (sinif !== null) {
      acTablo(sinif[1], metin, { sinif: true, acikAd: varlikAdi ?? undefined });
      model = null;
      varlikAdi = null;
      return;
    }
    if (JS_BEZEK.test(metin)) {
      const kalan = metin.replace(JS_BEZEK, "");
      const { fark, sonu } = /^\s*\(/.test(kalan) ? parantezler(kalan) : { fark: 0, sonu: 0 };
      metin = sonu === -1 ? "" : kalan.slice(sonu);
      bezek = { ad: JS_BEZEK_ADI.exec(kalan.slice(0, kalan.length - metin.length))?.[1] ?? null, acik: sonu === -1 ? fark : 0, sira: i };
    }
    if (bezek !== null && metin.trim() !== "" && !/^\s*(?:@|\/\/|\/?\*)/.test(metin)) {
      const alan = JS_ALAN.exec(metin);
      if (alan !== null) defter.ekle(bezek.ad ?? alan[1], s);
      bezek = null;
      return;
    }

    if (okunmayanTablo && JS_OKUNMAYAN_ALAN.test(metin)) defter.okunmadi(s);
    if (/\baddColumn\b/.test(metin)) {
      const ekleme = /\baddColumn\s*\(\s*["'`](\w+)["'`]\s*,\s*(?:["'`](\w+)["'`])?/.exec(cagri(hepsi, i));
      // Kysely'de ilk değer sütun, ikincisi türdür; TypeORM'de ikincisi bir nesnedir: ikisi de okunmaz
      if (ekleme !== null) return ekleme[2] === undefined || TAM_SQL_TURU.test(ekleme[2]) ? defter.okunmadi(s) : defter.ekle(ekleme[2], adinSatiri(hepsi, i, ekleme[2]), { ad: ekleme[1] });
    }
    const tablo = /\(/.test(metin) ? (JS_TABLO.exec(cagri(hepsi, i)) ?? JS_INIT.exec(metin)) : null;
    const belge = tablo === null ? JS_BELGE_SEMASI.exec(metin) : null;
    if (tablo !== null || belge !== null) {
      const sinifli = belge !== null || /\.(?:define|init)\s*\(/.test(metin);
      acTablo((tablo ?? belge)[1], metin, { sinif: sinifli, belge: belge !== null, liste: true });
      model = sinifli ? defter.tablo : null;
      alanGirintisi = null;
      // sütunlar tabloyla aynı satırda
      const ard = metin.slice((tablo ?? belge).index + (tablo ?? belge)[0].length);
      if (/^\s*["'`]?\w+["'`]?\s*:\s*\S|\{\s*["'`]?\w+["'`]?\s*:\s*\S/.test(ard) || KNEX.test(ard)) defter.okunmadi(s);
      return;
    }
    if (ADSIZ_TABLO.test(metin)) return acTablo(BILINMEYEN_TABLO, metin); // adı görünmüyor: parça başlığı satırın yarısını taşır
    const knex = KNEX.exec(metin);
    if (knex !== null) {
      if (defter.tablo === null ? SUTUN_CAGRISI.test(knex[1]) : !SUTUNSUZ_CAGRI.test(knex[1])) defter.ekle(knex[2], s);
      return;
    }
    if (defter.tablo === null) {
      const alan = SEQUELIZE.exec(metin); // tablosu görünmüyor
      if (alan?.[1] === "type") defter.okunmadi(s);
      else if (alan !== null && !SECENEK_ADI.test(alan[1])) defter.ekle(alan[1], s);
      return;
    }

    const drizzle = DRIZZLE.exec(metin);
    if (drizzle !== null) return defter.ekle(drizzle[2] ?? drizzle[1], s);
    const alan = (defter.tablo.belge ? MONGOOSE : SEQUELIZE).exec(metin);
    const sutunAdi = defter.tablo.belge ? undefined : /\bfield\s*:\s*["'`](\w+)["'`]/.exec(metin)?.[1];
    const deger = /^\s*["'`]?(\w+)["'`]?\s*:\s*(.*)$/.exec(metin);
    if (deger !== null && defter.tablo.liste) alanGirintisi ??= girinti(metin);
    if (alan !== null && !SECENEK_ADI.test(alan[1])) return defter.ekle(sutunAdi ?? alan[1], s);
    const anahtar = anahtarlar.at(-1);
    // alanların hizasında duran ama türü tanınmayan satır (`tckn: sifreliMetin("tckn")`)
    if (deger !== null && deger[2] !== "" && deger[2] !== "{" && girinti(metin) === alanGirintisi && !SECENEK_ADI.test(deger[1]) && !SUTUN_OLMAYAN_DEGER.test(deger[2])) defter.okunmadi(s);
    if (anahtar !== undefined) {
      anahtar.sutunAdi ??= sutunAdi;
      if (alan !== null && alan[1] === "type") anahtar.sutun = defter.ekle(anahtar.ad, anahtar.s);
      else if (deger?.[1] === "type") defter.okunmadi(anahtar.s);
      if (anahtar.sutun !== undefined) anahtar.sutun.ad = anahtar.sutunAdi ?? anahtar.ad;
    }
    const acilan = /^\s*(\w+)\s*:\s*\{\s*$/.exec(metin);
    if (acilan !== null) anahtarlar.push({ ad: acilan[1], s, sutun: undefined, sutunAdi: undefined });
    else if (/^\s*\}/.test(metin)) anahtarlar.pop();
  });
  return defter;
}

const PY_GERI = /^\s*def\s+downgrade\b/;
const PY_ILERI = /^\s*def\s+upgrade\b/;
const PY_SINIF = /^\s*class\s+(\w+)\s*(?:\(([^)]*)\))?\s*:?/;
const PY_BASIT_ALAN = /^\s+(\w+)\s*:\s*[^=]+(?:=\s*(\w+)?.*)?$/;
const DJANGO_ALANI = /^\s+(\w+)\s*(?::[^=]+)?=\s*(?:\w+\.)*\w*models\.(\w+)\s*\((.*)$/;
/** Türü bilinmeyen alan (`EncryptedCharField(…)`, Tortoise'ın `fields.CharField`i): veritabanı modelinde okunmadığı söylenir. */
const PY_BASKA_ALAN = /^\s+\w+\s*(?::[^=]+)?=\s*(?:\w+\.)*\w*Field\s*\(/;
const PY_MODEL_TABANI = /\bmodels\.\w*Model\b|\bModel\b/;
const SQLALCHEMY = /^\s+(\w+)\s*(?::[^=]+)?=\s*(?:\w+\.)?(?:Column|mapped_column)\s*\(\s*(?:["'](\w+)["'])?/;

/** Django alanının veritabanındaki sütunu; çoka çok ilişkide null. */
const djangoSutunu = (ad, tur, secenek) => (/^(?:ManyToMany|Generic)/.test(tur) ? null : (/\bdb_column\s*=\s*["'](\w+)["']/.exec(secenek)?.[1] ?? (/^(?:ForeignKey|OneToOneField)$/.test(tur) ? `${ad}_id` : ad)));

function pyOku({ baslik, satirlar }) {
  const defter = new TabloDefteri();
  let islem = null; // migrations.AddField(…): model ve ad ayrı satırlarda
  const hepsi = [{ satir: 0, metin: baslik, degisti: false }, ...satirlar];
  hepsi.forEach((s, i) => {
    const { metin } = s;
    defter.kapat(metin);
    const sinif = PY_SINIF.exec(metin);
    if (sinif !== null) {
      if (defter.tablo === null) defter.ac(sinif[1], metin, { sinif: true, sqlmodel: /\btable\s*=\s*True\b/.test(sinif[2] ?? ""), model: PY_MODEL_TABANI.test(sinif[2] ?? "") });
      return;
    }

    const goc = /\bmigrations\.(\w+)\s*\(/.exec(metin);
    if (goc !== null) islem = { tur: goc[1], model: null, ad: null, s, tablo: { ad: BILINMEYEN_TABLO, sinif: true } };
    if (islem !== null) {
      islem.tablo.acikAd ??= (islem.tur === "AlterModelTable" ? /(?:^|[\s(,])table\s*=\s*["']([^"']+)["']/ : /["']db_table["']\s*:\s*["']([^"']+)["']/).exec(metin)?.[1];
      islem.model ??= /\bmodel_name\s*=\s*["'](\w+)["']/.exec(metin)?.[1] ?? null;
      const ad = /(?:^|[\s(,])name\s*=\s*["'](\w+)["']/.exec(metin)?.[1];
      if (ad !== undefined && islem.ad === null) {
        Object.assign(islem, { ad, s });
        // modelin kendisini kuran ya da adını değiştiren işlem, tanımdır
        if (/^(?:CreateModel|AlterModelTable)$/.test(islem.tur)) {
          islem.tablo.ad = ad;
          defter.siniflar.push(islem.tablo);
        }
      }
      const alan = /\bfield\s*=\s*(?:\w+\.)*(\w+)\s*\((.*)$/.exec(/\bfield\s*=/.test(metin) ? tamCagri(hepsi, i) : "");
      if (islem.tur === "AddField" && alan !== null && islem.ad !== null && islem.model !== null) {
        const sutun = djangoSutunu(islem.ad, alan[1], alan[2]);
        if (sutun !== null) defter.ekle(sutun, islem.s, { ad: islem.model, sinif: true });
      }
      const oge = /^\s*\(\s*["'](\w+)["']\s*,\s*(?:\w+\.)+(\w+)\s*\(/.exec(metin);
      if (islem.tur === "CreateModel" && oge !== null) {
        const sutun = djangoSutunu(oge[1], oge[2], tamCagri(hepsi, i));
        if (sutun !== null) defter.ekle(sutun, s, islem.tablo);
      }
      return;
    }

    const islev = /\bop\.(add_column|create_table|batch_alter_table)\s*\(/.exec(metin);
    if (islev !== null) {
      const tablo = /\bop\.\w+\s*\(\s*["'](\w+)["']/.exec(cagri(hepsi, i))?.[1] ?? BILINMEYEN_TABLO;
      defter.ac(tablo, metin);
      if (islev[1] === "add_column") {
        const sutun = /\bColumn\s*\(\s*["'](\w+)["']/.exec(cagri(hepsi, i))?.[1];
        if (sutun !== undefined) defter.ekle(sutun, adinSatiri(hepsi, i, sutun));
        defter.tablo = null;
      }
      return;
    }
    const alchemyTablosu = /=\s*(?:\w+\.)?Table\s*\(/.test(metin) ? /\bTable\s*\(\s*["']([\w.]+)["']/.exec(cagri(hepsi, i))?.[1] : undefined;
    if (alchemyTablosu !== undefined) return defter.ac(alchemyTablosu, metin);
    const ad = defter.tablo === null ? null : /^\s+(?:__tablename__|db_table)\s*(?::[^=]+)?=\s*["']([^"']+)["']/.exec(metin);
    if (ad !== null) {
      defter.tablo.acikAd = ad[1];
      return;
    }
    const django = DJANGO_ALANI.exec(metin);
    if (django !== null) {
      const sutun = djangoSutunu(django[1], django[2], tamCagri(hepsi, i));
      if (sutun !== null && !/Manager$/.test(django[2])) defter.ekle(sutun, s);
      if (defter.tablo !== null) defter.tablo.model = true;
      return;
    }
    const alchemy = SQLALCHEMY.exec(metin);
    if (alchemy !== null) return defter.ekle(alchemy[2] ?? /\b(?:Column|mapped_column)\s*\(\s*["'](\w+)["']/.exec(tamCagri(hepsi, i))?.[1] ?? alchemy[1], s);
    if (defter.tablo === null) return;
    if (defter.tablo.model && PY_BASKA_ALAN.test(metin)) return defter.okunmadi(s);
    const cagriSutunu = /\bColumn\s*\(\s*["'](\w+)["']/.exec(cagri(hepsi, i))?.[1];
    if (cagriSutunu !== undefined && /\bColumn\s*\(/.test(metin)) return defter.ekle(cagriSutunu, adinSatiri(hepsi, i, cagriSutunu));
    const basit = PY_BASIT_ALAN.exec(metin);
    if (basit !== null && !/^relationship$/i.test(basit[2] ?? "") && (defter.tablo.sqlmodel || /:\s*(?:\w+\.)?Mapped\[(?!\s*(?:list|List)\b)/.test(metin))) defter.ekle(basit[1], s);
  });
  return defter;
}

function rubyOku({ baslik, satirlar }) {
  const defter = new TabloDefteri();
  for (const s of [{ satir: 0, metin: baslik, degisti: false }, ...satirlar]) {
    defter.kapat(s.metin);
    const tablo = /\b(?:create|change)_table\s*\(?\s*[:"'](\w+)/.exec(s.metin);
    if (tablo !== null) defter.ac(tablo[1], s.metin);
    const ekleme = /\badd_column\s*\(?\s*[:"'](\w+)["']?\s*,\s*[:"'](\w+)/.exec(s.metin);
    if (ekleme !== null) defter.ekle(ekleme[2], s, { ad: ekleme[1] });
    const alan = /^\s*t\.(\w+)\s*\(?\s*((?:[:"']\w+["']?\s*,?\s*)+)/.exec(s.metin);
    if (alan === null || /^(?:index|remove\w*|rename\w*|foreign_key|check_constraint|references|belongs_to|timestamps|change\w*)$/.test(alan[1])) continue;
    for (const [, ad] of alan[2].matchAll(/[:"'](\w+)["']?\s*(?=,|$|\))/g)) defter.ekle(ad, s);
  }
  return defter;
}

function phpOku({ baslik, satirlar }) {
  const defter = new TabloDefteri();
  for (const s of [{ satir: 0, metin: baslik, degisti: false }, ...satirlar]) {
    defter.kapat(s.metin);
    const tablo = /\bSchema::(?:connection\([^)]{0,200}\)->)?(?:create|table)\(\s*["'](\w+)["']/.exec(s.metin);
    if (tablo !== null) defter.ac(tablo[1], s.metin);
    const alan = /\$\w+->(\w+)\(\s*["'](\w+)["']/.exec(s.metin);
    // tablosu görünmeyen parçada yalnız sütun kuran çağrılar
    if (alan !== null && (defter.tablo === null ? /\$table->/.test(s.metin) && SUTUN_CAGRISI.test(alan[1]) : !SUTUNSUZ_CAGRI.test(alan[1]))) defter.ekle(alan[2], s);
  }
  return defter;
}

const DILLER = [
  { uzantilar: /^[cm]?[jt]sx?$/, oku: jsOku, geri: JS_GERI, ileri: JS_ILERI },
  { uzantilar: /^py$/, oku: pyOku, geri: PY_GERI, ileri: PY_ILERI },
  { uzantilar: /^rb$/, oku: rubyOku, geri: /^\s*def\s+down\b/, ileri: /^\s*def\s+(?:up|change)\b/ },
  { uzantilar: /^php$/, oku: phpOku, geri: /\bfunction\s+down\b/, ileri: /\bfunction\s+up\b/ },
];
const SQL_TASIYAN_KOD = /^(?:[cm]?[jt]sx?|py|rb|php|go|java|kts?|cs|dart|swift|rs|scala|ex|exs)$/;

/** Bir sınıfın adının arandığı yerler, yakından uzağa: aynı dosya, aynı Django uygulaması, bütün fark. */
const tanimYerleri = (yol, sinif) => [yol, /^(.*?\w+)\/(?:models|migrations)(?:\/|\.py$)/.exec(yol)?.[1] ?? yol, ""].map((yer) => `${yer}\u0000${sinif.toLowerCase()}`);

const ACIK_AD_BELIRTISI = /\bdb_table\b|__tablename__|\btableName\b|\bcollection\b|\bAlterModelTable\b|@(?:Entity|Table|Schema)\b|\bclass\s+\w|\bCreateModel\b/;

/** Dosyadaki sınıfların veritabanındaki adlarını (yoksa sınıf adını) `harita`ya yazar; aynı yerde iki ayrı ad varsa `null`: hangisi olduğu bilinmez. */
function sinifAdlariniTopla(dosya, harita) {
  const dil = DILLER.find((d) => d.uzantilar.test(uzanti(dosya.yol)));
  if (dil === undefined || !dosya.parcalar.some((p) => ACIK_AD_BELIRTISI.test(p.baslik) || p.satirlar.some((s) => ACIK_AD_BELIRTISI.test(s.metin)))) return;
  const siniflar = sadeParcalar(gorunumler(dosya, "+")).flatMap((p) => dil.oku(p).siniflar);
  // açık adı görünen parça, aynı sınıfın yalnız adının göründüğü parçadan önce gelir
  for (const acik of [true, false]) {
    for (const t of siniflar.filter((x) => (x.acikAd !== undefined) === acik)) {
      for (const yer of tanimYerleri(dosya.yol, t.ad)) {
        const once = harita.get(yer);
        const ad = t.acikAd ?? t.ad;
        if (once === undefined || (acik && !once.acik)) harita.set(yer, { ad, acik });
        else if (acik && once.ad !== ad) once.ad = null;
      }
    }
  }
}

/** Tablonun veritabanındaki adı (`tablo`); farkta açık ad yoksa model ya da sınıf adı, `model: true` ile. Şema öneki atılır. */
function tabloAdi(tablo, yol, tanimlar) {
  let { ad, acikAd } = tablo;
  if (acikAd === undefined && tablo.sinif) {
    const tanim = tanimYerleri(yol, ad).map((yer) => tanimlar.tablo.get(yer)).find((t) => t !== undefined && t.ad !== null);
    if (tanim?.acik) acikAd = tanim.ad;
    else ad = tanim?.ad ?? ad;
  }
  return { tablo: (acikAd ?? ad).split(".").at(-1), model: tablo.sinif === true && acikAd === undefined };
}

const SEMA_KISMEN = "kısmen okundu: şema tanımının bir bölümü tanınmadı";
const GOMULU_KISMEN = "kısmen okundu: koddaki SQL parçada bölünmüş ya da birleştirilmiş; `git diff -W` ile deneyin";
const BASKA_SQL = "kısmen okundu: içindeki SQL okunmuyor";
/** Satırları tablo verisi olan dosyalar: içlerindeki SQL'e benzeyen metin şema değildir. */
const VERI_SATIRLI = /^(?:csv|tsv|svg|geojson|ndjson|jsonl|log)$/;

/** Okuyucusu dosya adından belli olmayan dosyalar: çatıların şema tanımları ve koda gömülü SQL → `{ sutunlar, kirpildi, kismen }`. */
function kodOku(parcalar, yol, geriDahil, tanimlar) {
  const tur = uzanti(yol);
  const dil = DILLER.find((d) => d.uzantilar.test(tur));
  const sonuc = { sutunlar: [], kirpildi: false, kismen: null };
  if (VERI_SATIRLI.test(tur)) return sonuc;
  const kod = SQL_TASIYAN_KOD.test(tur);
  for (const p of parcalar) {
    const satirlar = dil === undefined || geriDahil ? p.satirlar : geriAlmasiz(p.satirlar, dil.geri, dil.ileri, p.baslik);
    const okunan = dil?.oku({ baslik: p.baslik, satirlar });
    for (const x of okunan?.sutunlar ?? []) sonuc.sutunlar.push({ ...x, ...tabloAdi(x.tablo, yol, tanimlar) });
    const gomulu = gomuluSql(kod ? satirlar : [], tur);
    for (const x of gomulu.sutunlar) sonuc.sutunlar.push(x);
    sonuc.kirpildi ||= gomulu.kirpildi;
    sonuc.kismen ??= gomulu.kismen ?? (okunan?.okunmayan ? SEMA_KISMEN : okunmayanSqlVarMi(satirlar, p.baslik, tur, gomulu) ? (kod ? GOMULU_KISMEN : BASKA_SQL) : null);
  }
  return sonuc;
}

/** Şema taşıdığı uzantısından anlaşılan ama okunmayan dosyalar. */
const OKUNMAYAN_SEMA_UZANTISI = /^(?:dbml|edmx|mwb|erd|bacpac|avsc|ipynb|xlsx?|docx?)$/;
/**
 * Okuyucusu olmayan çatılar. `kesin`: eklenen satırda tek başına yeter. `belirti`: dosyanın farkta görünen herhangi bir yerinde (bağlam, `@@` başlığı) aranır; o zaman eklenen satırın bir alana
 * (`alan`) benzemesi yeter: var olan sınıfa eklenen alanın satırında çatının adı geçmez.
 */
const OKUNMAYAN_SEMA = [
  {
    uzantilar: /^cs$/,
    kesin: /\bmigrationBuilder\.(?:AddColumn|CreateTable)\b|^\s*\[(?:Table|Column)\(|\bDbSet<|\btable\.Column</,
    belirti: /^\s*\[(?:Table|Column|Key|ForeignKey|PrimaryKey)\b|\bDbSet<|\bDbContext\b|\bIEntityTypeConfiguration<|\busing\s+(?:Microsoft\.EntityFrameworkCore|System\.ComponentModel\.DataAnnotations\.Schema)\b/,
    alan: /^\s*(?:(?:public|internal|protected|private|required|virtual)\s+)+[\w<>?,.[\] ]{1,200}\s\w+\s*\{\s*(?:get|init)\b/,
  },
  {
    uzantilar: /^(?:java|kt)$/,
    kesin: /^\s*@(?:Entity|Table|Column)\b|\bobject\s+\w+\s*:\s*\w*Table\s*\(/,
    belirti: /@(?:Entity|Table|Column|MappedSuperclass|Embeddable|Document)\b|\b(?:jakarta|javax)\.persistence\b|\bobject\s+\w+\s*:\s*\w*Table\s*\(/,
    alan: /^\s*(?:@\w+(?:\([^()]{0,200}\))?\s+)*(?:(?:private|protected|public)\s+(?!static\b)(?:final\s+)?[\w<>[\],.? ]{1,200}\s\w+\s*(?:=[^=].*)?;|(?!return\b|throw\b|import\b|package\b)[A-Z][\w<>[\],.?]*\s+\w+\s*;|(?:(?:override|private|internal|lateinit|open)\s+)*va[lr]\s+\w+\s*(?::\s*[A-Z]|=\s*\w+\s*\(\s*"))/,
  },
  { uzantilar: /^go$/, kesin: /`[^`]*\b(?:gorm|bun|db|bson):"/, belirti: /`[^`]*\b(?:gorm|bun|db|bson):"|\bgorm\.Model\b|\bbun\.BaseModel\b/, alan: /^\s+[A-Z]\w*\s+[\w.*[\]]+\s*(?:`[^`]*`)?$/ },
  { uzantilar: /^exs?$/, kesin: /^\s*(?:create|alter)\s+table\(|^\s*add\s*\(?\s*:\w+\s*,/, belirti: /\buse\s+Ecto\.Schema\b|^\s*(?:embedded_)?schema\b/, alan: /^\s*field\s*\(?\s*:\w+/ },
  { uzantilar: /^rs$/, kesin: /\btable!\s*\{/, belirti: /\btable!\s*\{|\b(?:FromRow|Queryable|Insertable|DeriveEntityModel)\b|#\[sea_orm/, alan: /^\s*(?:pub\s+)?\w+\s*(?:->|:)\s*[\w:<>]+,\s*$/ },
  { uzantilar: /^dart$/, kesin: /\bextends\s+Table\b/, belirti: /\bextends\s+Table\b|@DriftDatabase\b/, alan: /\bColumn\s+get\s+\w+|\w+Column\s+get\s+\w+/ },
  { uzantilar: /^swift$/, kesin: null, belirti: /@Model\b/, alan: /^\s*(?:@\w+(?:\([^()]{0,200}\))?\s+)*(?:(?:public|private|internal)\s+)?var\s+\w+\s*:/ },
  { uzantilar: /^scala$/, kesin: /\bcolumn\[/, belirti: null, alan: null },
  { uzantilar: /^(?:xml|ya?ml|json)$/, kesin: /<(?:addColumn|createTable)\b|\b(?:addColumn|createTable)["']?\s*:/, belirti: /<(?:addColumn|createTable)\b|\b(?:addColumn|createTable)["']?\s*:/, alan: /<column\b|\bcolumn["']?\s*:/ },
];
function okunmayanSemaMi(dosya) {
  const c = OKUNMAYAN_SEMA.find((x) => x.uzantilar.test(uzanti(dosya.yol)));
  if (c === undefined) return false;
  if (c.kesin !== null && dosya.eklenen.some((s) => c.kesin.test(s.metin.slice(0, AZAMI_SATIR)))) return true;
  return c.belirti !== null && dosya.eklenen.some((s) => c.alan.test(sade(s.metin))) && dosya.parcalar.some((p) => c.belirti.test(p.baslik) || p.satirlar.some((s) => s.tur !== "-" && c.belirti.test(s.metin.slice(0, AZAMI_SATIR))));
}

// --- paket listeleri ---------------------------------------------------------------------------------------------

const JSON_BAGIMLILIK = new Set(["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]);
const PAKET_ADI = /^(?:@[\w.-]+\/)?[\w][\w.-]*$/;
/** Bölümü görünmeyen parçada bağımlılık sayılan değer: sürüm aralığı ya da paket kaynağı. */
const SURUM = /^(?:(?:[~^=]|[<>]=?\s*)?v?\d+(?:\.[\dx*]+)*(?:[-+][\w.-]+)?(?:\s.*)?|(?:workspace|npm|catalog|file|link|portal|github|git\+\w+|git|https?):.*|\*|latest|next|beta|alpha|canary|rc|nightly)$/;
const PAKET_OLMAYAN_ANAHTAR = new Set(["name", "version", "packageManager", "node", "npm", "yarn", "pnpm", "bun", "vscode", "main", "module", "types", "type", "license", "homepage", "url"]);

/** Satırdaki JSON dizeleri (tırnaksız) ve ayraçlar, sırayla. */
function* jsonParcalari(metin) {
  for (let i = 0; i < metin.length; i++) {
    const h = metin[i];
    if (h === '"') {
      let j = i + 1;
      while (j < metin.length && metin[j] !== '"') j += metin[j] === "\\" ? 2 : 1;
      if (j >= metin.length) return;
      yield { dize: metin.slice(i + 1, j) };
      i = j;
    } else if ("{}[]:,".includes(h)) yield { ayrac: h };
  }
}

function packageJsonOku(parcalar) {
  const paketler = [];
  for (const p of parcalar) {
    let yigin = p.satirlar[0]?.satir === 1 ? [] : null; // null: parça dosyanın ortasında, bölüm bilinmiyor
    let ezilen = 0; // açık `overrides` bölümü sayısı
    let son = null; // son okunan dize
    let anahtar = null; // `:` okundu, değeri bekleniyor
    for (const s of p.satirlar) {
      for (const { dize, ayrac } of jsonParcalari(s.metin)) {
        if (ayrac === ":") anahtar = son;
        else if (ayrac === "{" || ayrac === "[") {
          (yigin ??= []).push(anahtar ?? "");
          if (anahtar === "overrides") ezilen++;
          anahtar = null;
        } else if (ayrac === "}" || ayrac === "]") {
          if (yigin === null || yigin.length === 0) yigin = [""]; // bilinmeyen bölüm kapandı: üst düzeydeyiz
          else if (yigin.pop() === "overrides") ezilen--;
          anahtar = null;
        } else if (ayrac === ",") anahtar = null;
        else if (anahtar === null) son = dize;
        else {
          const bagimlilik = yigin === null ? dize.length < 200 && SURUM.test(dize) && !PAKET_OLMAYAN_ANAHTAR.has(anahtar) : JSON_BAGIMLILIK.has(yigin.at(-1)) && ezilen === 0;
          const ad = /^npm:((?:@[^/@]+\/)?[^@]+)/.exec(dize)?.[1] ?? anahtar;
          if (s.degisti && bagimlilik && ad.length <= 214 && PAKET_ADI.test(ad)) paketler.push({ ad, satir: s.satir });
          anahtar = null;
        }
      }
    }
  }
  return paketler;
}

/** `sentry-sdk[django]>=2.0 ; python_version…` → `sentry-sdk`; paket gereksinimi değilse null. */
const gereksinimAdi = (metin) => /^([A-Za-z0-9](?:[\w.-]*[A-Za-z0-9])?)\s*(?:\[[^\]]*\])?\s*(?:$|[<>=!~;,(]|@\s)/.exec(metin.trim())?.[1] ?? null;

function requirementsOku(parcalar) {
  const paketler = [];
  for (const s of parcalar.flatMap((p) => p.satirlar)) {
    const metin = s.metin.replace(/(?:^|\s)#.*$/, "").replace(/\\\s*$/, "").trim();
    const ad = /[#&]egg=([\w.-]+)/.exec(metin)?.[1] ?? (metin.startsWith("-") ? null : gereksinimAdi(metin));
    if (s.degisti && ad !== null) paketler.push({ ad, satir: s.satir });
  }
  return paketler;
}

/** TOML bölümü bağımlılık tablosu mu (`posthog = "^3.0"`); alt tabloysa paket adı `[1]`dedir. */
const TOML_TABLO = /^(?:tool\.poetry(?:\.group\.[^.]+)?\.(?:dev-)?dependencies|packages|dev-packages)(?:\.(.+))?$/;
/** Bağımlılık dizisi taşıyan (bölüm, anahtar) çiftleri; bölüm bilinmiyorsa anahtara bakılır. */
const tomlDizisiMi = (bolum, anahtar) =>
  bolum === "project.optional-dependencies" || bolum === "dependency-groups" || bolum === "tool.pdm.dev-dependencies" || ((bolum === null || bolum === "project" || bolum === "tool.uv") && /^(?:dev-)?dependencies$/.test(anahtar));

/** TOML satırı, yorumu atılmış: dize içindeki `#` yorum değildir. */
function tomlSatiri(metin) {
  if (!metin.includes("#")) return metin;
  let tirnak = null;
  for (let i = 0; i < metin.length; i++) {
    const h = metin[i];
    if (tirnak !== null) tirnak = h === tirnak ? null : tirnak;
    else if (h === "#") return metin.slice(0, i);
    else if (h === '"' || h === "'") tirnak = h;
  }
  return metin;
}

function pyprojectOku(parcalar) {
  const paketler = [];
  for (const p of parcalar) {
    let bolum = null;
    let dizi = null; // açık dizinin anahtarı
    const basDizi = /^([\w-]+)\s*=\s*\[[^\]]*$/.exec(p.baslik);
    if (basDizi !== null) dizi = basDizi[1];
    for (const s of p.satirlar) {
      const metin = tomlSatiri(s.metin);
      const ekle = (ad) => s.degisti && ad !== null && ad !== undefined && paketler.push({ ad, satir: s.satir });
      const baslik = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*$/.exec(metin);
      if (baslik !== null && dizi === null) {
        bolum = baslik[1].replaceAll('"', "");
        ekle(TOML_TABLO.exec(bolum)?.[1]);
        continue;
      }
      let kalan = metin;
      if (dizi === null) {
        const e = /^\s*["']?([\w.-]+)["']?\s*=\s*(.*)$/.exec(metin);
        if (e !== null) {
          const [, anahtar, deger] = e;
          if (deger.startsWith("[")) [dizi, kalan] = [anahtar, deger.slice(1)];
          else {
            const tablo = bolum !== null ? TOML_TABLO.test(bolum) && TOML_TABLO.exec(bolum)[1] === undefined : /^(?:["'](?:[~^*]|[<>=!]=?)|\{.*\bversion\s*=)/.test(deger) && anahtar !== "requires-python";
            if (tablo && anahtar !== "python") ekle(anahtar);
            continue;
          }
        }
      }
      if (dizi !== null || bolum === null) {
        const ogeler = [...kalan.matchAll(/"([^"]*)"|'([^']*)'/g)].map((e) => e[1] ?? e[2]);
        // bölümü ve dizisi görünmeyen parçada yalnız sürüm koşulu taşıyan öğe paket sayılır (`"E501"` bir denetim kodudur)
        for (const oge of ogeler) if (dizi !== null ? tomlDizisiMi(bolum, dizi) : /[<>=!~]=?\s*\d/.test(oge)) ekle(gereksinimAdi(oge));
        if (kalan.replace(/"[^"]*"|'[^']*'/g, "").includes("]")) dizi = null;
      }
    }
  }
  return paketler;
}

// --- dosya -------------------------------------------------------------------------------------------------------

/** SQL dışındaki bir dosyadan okunan en çok sütun; SQL'de sınırı tarayıcı koyar. Aşılırsa dosya okunamayanlara yazılır. */
const AZAMI_SUTUN = 5000;

const OKUYUCULAR = [
  { bicim: "package_json", yol: /(?:^|\/)package\.json$/i, paket: packageJsonOku },
  { bicim: "requirements", yol: REQUIREMENTS, paket: requirementsOku },
  { bicim: "pyproject", yol: /(?:^|\/)(?:pyproject\.toml|pipfile)$/i, paket: pyprojectOku },
  { bicim: "prisma", yol: /\.prisma$/i, sema: prismaOku },
  { bicim: "sql", yol: /\.(?:sql|ddl|pgsql|psql|mysql|sql\.erb)$/i, sql: true },
];

/** Dosyanın hangi okuyucuya gittiği; okuyucusu yoksa null. Uzantısı değişen dosya okunur hâle gelmiş olabilir. */
export function okuyucuAdi(yol) {
  const sira = DILLER.findIndex((d) => d.uzantilar.test(uzanti(yol)));
  return OKUYUCULAR.find((o) => o.yol.test(yol))?.bicim ?? (sira === -1 ? null : `kod ${sira}`);
}

/** Düz sütun listesini `SemaTablo[]` yapar: tablolar ilk görüldükleri sırada. */
function tablolaraAyir(sutunlar) {
  const tablolar = new Map();
  for (const { tablo, ad, satir, model } of sutunlar) {
    if (!tablolar.has(tablo)) tablolar.set(tablo, { tablo, sutunlar: [], ...(model && tablo !== BILINMEYEN_TABLO ? { model } : {}) });
    tablolar.get(tablo).sutunlar.push({ ad, satir });
  }
  return [...tablolar.values()];
}

/**
 * Farktaki bir dosyanın biçimini tanır, eklenen satırlarındaki tablo, sütun ve paketleri döndürür; silinen satırlardakiler `silinen`dedir.
 * `tanimlar`: farktaki bütün dosyaların tanımları (`semaTanimlari`).
 * `bicim` null: şema ya da paket dosyası değil. `taninmayanSema`: şema ya da paket taşıyor ama okunmuyor. `kismen`: eklenen satırlarda sütunu okunmayan bir şema tanımı var; nedeni, yoksa null.
 * `kirpildi`: sütun ya da boy sınırı aşıldı, dosya yarım okundu.
 */
export function bicimCoz(dosya, tanimlar = semaTanimlari([dosya])) {
  const okuyucu = OKUYUCULAR.find((o) => o.yol.test(dosya.yol));
  let kirpildi = false;
  let kismen = null;
  const oku = (tur, geriDahil = false) => {
    const ham = gorunumler(dosya, tur);
    const parcalar = SATIR_SINIRSIZ.test(dosya.yol) ? ham : sadeParcalar(ham);
    const okunan = okuyucu?.sql ? parcalar.map((p) => sqlOku(p.satirlar, p.baslik, geriDahil)) : okuyucu === undefined ? [kodOku(parcalar, dosya.yol, geriDahil, tanimlar)] : [{ sutunlar: okuyucu.sema?.(parcalar, tanimlar) ?? [] }];
    let sutunlar = okunan.flatMap((o) => o.sutunlar);
    kirpildi ||= okunan.some((o) => o.kirpildi);
    if (tur === "+" && !geriDahil) kismen = okunan.find((o) => o.kismen)?.kismen ?? null;
    if (!okuyucu?.sql && sutunlar.length > AZAMI_SUTUN) {
      kirpildi = true;
      sutunlar = sutunlar.slice(0, AZAMI_SUTUN);
    }
    const paketler = okuyucu?.paket?.(parcalar) ?? [];
    return { tablolar: tablolaraAyir(sutunlar), paketler: paketler.map((p) => p.ad), paketSatirlari: paketler.map((p) => p.satir) };
  };
  const yeni = oku("+");
  const silinen = oku("-");
  // geri alma bölümünde kalan sütunlar sayılmaz ama söylenir
  let geriAlma = [];
  if (dosya.parcalar.some((p) => /\bdown/i.test(p.baslik) || p.satirlar.some((s) => /\bdown/i.test(s.metin)))) {
    const sayilan = new Set(yeni.tablolar.flatMap((t) => t.sutunlar.map((s) => `${s.satir}\u0000${s.ad}`)));
    geriAlma = oku("+", true).tablolar.map((t) => ({ ...t, sutunlar: t.sutunlar.filter((s) => !sayilan.has(`${s.satir}\u0000${s.ad}`)) })).filter((t) => t.sutunlar.length > 0);
  }
  const bicim = okuyucu?.bicim ?? (yeni.tablolar.length > 0 || silinen.tablolar.length > 0 ? "kod" : null);
  const taninmayanSema = okuyucu === undefined && dosya.eklenen.length > 0 && (OKUNMAYAN_SEMA_UZANTISI.test(uzanti(dosya.yol)) || OKUNMAYAN_PAKET_DOSYASI.test(dosya.yol) || okunmayanSemaMi(dosya));
  return { bicim, ...yeni, silinen, geriAlma, taninmayanSema, kirpildi, kismen };
}
