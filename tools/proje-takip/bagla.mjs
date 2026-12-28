#!/usr/bin/env node
// Projeyi mevzuat takibine bağlar: iki iş dosyasını yerine koyar, `BILDIRIM_ADRESI` depo değişkenini yazar; `kaldir` ikisini geri alır.
// Düstur'un klonundan, projenin dizininde çalıştırılır: node <klon>/tools/proje-takip/bagla.mjs <bilgi|kur|dene|kaldir>
// `--evet` olmadan hiçbir şey değişmez. GitHub'a yalnız `gh` ile gidilir; kabuk açılmaz, hiçbir şey indirilmez. Bağımlılığı yoktur (Node 20 ve üstü).

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { accessSync, appendFileSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const KENDI_YOLU = fileURLToPath(import.meta.url);
const KENDI_DIZINI = dirname(KENDI_YOLU);
const IS_ADI = "mevzuat-takip.yml";
const DEGISKEN = "BILDIRIM_ADRESI";
const LISTE = "docs/hukuk/abonelik.json";
const YEREL_LISTE = "docs/hukuk/abonelik.yerel.json";
const DOSYALAR = {
  is: { kaynak: IS_ADI, yol: `.github/workflows/${IS_ADI}` },
  betik: { kaynak: "mevzuat-takip.mjs", yol: ".github/scripts/mevzuat-takip.mjs" },
};
const SURE_MS = 60_000;

const KULLANIM = `Kullanım (projenin dizininde): node "${KENDI_YOLU}" <komut>
  bilgi                                            durumu JSON olarak yazar, hiçbir şey değiştirmez
  kur [--adres <hedef_kitle>] [--evet]             --evet yoksa yalnız ne yapacağını yazar
  dene                                             ana daldaki işi başlatır
  kaldir [--evet]                                  --evet yoksa yalnız ne sileceğini yazar
  --uzerine-yaz (kur, kaldir)                      değiştirilmiş iş dosyasının da üstüne yazar ya da onu da siler`;

const EVET = { evet: { type: "boolean" }, "uzerine-yaz": { type: "boolean" } };
const KOMUTLAR = { bilgi: {}, kur: { adres: { type: "string" }, ...EVET }, dene: {}, kaldir: EVET };

/** Kullanıcıya olduğu gibi gösterilen durma nedeni. */
class Dur extends Error {}

// --- süreçler ---------------------------------------------------------------------------------------------------------

const WINDOWS = process.platform === "win32";
// Windows'ta `\ad` o anki sürücüye görelidir; mutlak sayılmaz.
const mutlak = (yol) => isAbsolute(yol) && (!WINDOWS || /^(?:[a-z]:[\\/]|\\\\)/i.test(yol));
const icinde = (kok, yol) => {
  const r = relative(kok, yol);
  return r === "" || (!/^\.\.(?:[\\/]|$)/.test(r) && !isAbsolute(r));
};

/** Program aranmayacak yerler: çalışılan dizin ve üstündeki git kökleri. Ev dizini, içinde `.git` olsa da proje sayılmaz: programlar oraya kurulmuş olabilir. */
function projeDizinleri(dizin, ev) {
  const bas = realpathSync.native(dizin);
  const l = [bas, resolve(dizin)];
  for (let d = bas; ; d = dirname(d)) {
    if (ayniYol(d, ev)) break;
    if (existsSync(join(d, ".git"))) l.push(d);
    if (dirname(d) === d) break;
  }
  return l;
}

const projede = (yasak, yol) => yasak.some((k) => icinde(k, yol) || icinde(k, realpathSync.native(yol)));

/** PATH'in mutlak ve proje dışındaki girdileri. Windows çıplak adı önce çalışılan dizinde arar; projede duran bir `gh.exe` gerçeğinin yerine çalışmasın. */
const guvenliYollar = (yol, yasak) =>
  yol
    .split(delimiter)
    .map((g) => (WINDOWS ? g.replace(/^"(.*)"$/, "$1") : g))
    .filter((g) => {
      try {
        return mutlak(g) && !projede(yasak, g);
      } catch {
        return false; // Böyle bir dizin yok.
      }
    });

/** Programın mutlak yolu ya da null. */
function programiBul(ad, { yollar, yasak }) {
  for (const girdi of yollar) {
    const aday = join(girdi, WINDOWS ? `${ad}.exe` : ad);
    try {
      if (!statSync(aday).isFile()) continue;
      accessSync(aday, constants.X_OK);
      // Dizini dışarıda olan bağ projenin içini gösterebilir.
      if (!projede(yasak, aday)) return aday;
    } catch {
      // Burada yok ya da okunamıyor: sıradaki girdi.
    }
  }
  return null;
}

/** `git` ve `gh` çalıştırıcısı; her programın yeri bir kez aranır. Süzülmüş PATH alt sürece de verilir: `gh` kendi içinde `git` çalıştırır. */
export function kosucu({ dizin, ev = homedir(), yol = process.env.PATH ?? "" }) {
  const yasak = projeDizinleri(dizin, ev);
  const yollar = guvenliYollar(yol, yasak);
  const bulunan = new Map([["git", programiBul("git", { yollar, yasak })]]);
  const git = bulunan.get("git");
  const altYol = [...(git === null ? [] : [dirname(git)]), ...yollar].join(delimiter);
  return async (program, args, { cwd }) => {
    if (!bulunan.has(program)) bulunan.set(program, programiBul(program, { yollar, yasak }));
    const tam = bulunan.get(program);
    return tam === null ? { kod: "ENOENT", cikti: "", hata: "" } : kos(tam, args, { cwd, yol: altYol });
  };
}

// Alt sürece geçmeyen değişkenler: hangi depoya gidileceğini dizin belirler, ortam değil (git kancası `GIT_DIR` verir). `GIT_CEILING_DIRECTORIES` kalır, o bir sınırdır.
// Windows'ta adın yazılışı fark etmez (`Path`, `PATH`): hepsi silinir, `PATH` tek anahtarla yeniden yazılır.
const GECMEYEN = new Set(["PATH", "NODEFAULTCURRENTDIRECTORYINEXEPATH", "GH_REPO", "GH_HOST", "GH_DEBUG", "GH_FORCE_TTY", "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_PREFIX"]);

/** Kabuk açmadan çalıştırır, hata fırlatmaz. `program`: mutlak yol. `kod`: çıkış kodu, program yoksa "ENOENT", süre dolduysa null. */
function kos(program, args, { cwd, yol }) {
  const ortam = Object.entries(process.env).filter(([ad]) => !GECMEYEN.has(ad.toUpperCase()));
  const env = { ...Object.fromEntries(ortam), PATH: yol, NoDefaultCurrentDirectoryInExePath: "1", LC_ALL: "C", NO_COLOR: "1", GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" };
  return new Promise((coz) => {
    try {
      execFile(program, args, { cwd, env, encoding: "utf8", timeout: SURE_MS, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, cikti, hata) => coz({ kod: e ? (e.code ?? null) : 0, cikti, hata }));
    } catch (e) {
      // Bozuk program dosyasında hata geri çağrıyla değil, burada gelir.
      coz({ kod: e.code ?? "hata", cikti: "", hata: "" });
    }
  });
}

const maskele = (s) => s.replace(/\bgh[a-z]_\w+|\bgithub_pat_\w+/g, "…");
const ilkSatir = (s) => maskele(s.trim().split(/\r?\n/)[0] ?? "").slice(0, 300);

/** Başarısız `gh` çağrısının nedeni. Tanınmayan hata gh'nin kendi sözüyle yazılır. */
function ghNedeni({ kod, hata }) {
  if (kod === "ENOENT") return { tur: "gh_yok", soz: "`gh` (GitHub komut satırı) kurulu değil: https://cli.github.com" };
  const ek = ilkSatir(hata) ? ` (gh: ${ilkSatir(hata)})` : "";
  // gh'nin bu iletisi de «gh auth login» der; oturum hatasından önce ayrılır.
  if (/no git remotes|none of the git remotes/i.test(hata)) return { tur: "github_degil", soz: "Bu depo GitHub'da değil: git'te github.com'a giden uzak adres yok." };
  if (kod === 4 || /HTTP 401|Bad credentials/i.test(hata)) return { tur: "oturum_yok", soz: "`gh` GitHub'da oturum açmamış: `gh auth login` çalıştırın." };
  if (/rate limit/i.test(hata)) return { tur: "sinir", soz: `GitHub istek sınırı doldu, biraz sonra yeniden deneyin${ek}.` };
  if (/HTTP 403|not accessible|admin rights|permission/i.test(hata)) return { tur: "yetki", soz: `GitHub hesabınızın buna yetkisi yok${ek}.` };
  if (/HTTP 404|Could not resolve to a Repository/i.test(hata)) return { tur: "yok", soz: `GitHub bunu göstermedi: silinmiş, adı değişmiş ya da hesabınızın yetkisi yok${ek}.` };
  if (kod === null || /error connecting|internet connection|dial tcp|no such host|timeout|timed out|connection re|TLS|HTTP 5\d\d/i.test(hata)) return { tur: "ag", soz: `GitHub'a ulaşılamadı, bağlantıyı denetleyip yeniden deneyin${ek}.` };
  return { tur: "bilinmiyor", soz: `\`gh\` beklenmeyen bir hata verdi${ek || ` (çıkış kodu ${kod})`}.` };
}

const api = (yol) => ["api", "--hostname", "github.com", yol];

/** @returns `{ veri }` ya da `{ neden }` */
async function ghJson(o, args) {
  const y = await o.kos("gh", args, { cwd: o.kok ?? o.dizin });
  if (y.kod !== 0) return { neden: ghNedeni(y) };
  try {
    return { veri: JSON.parse(y.cikti) };
  } catch {
    return { neden: { tur: "bilinmiyor", soz: "`gh` okunamayan bir yanıt verdi." } };
  }
}

// --- durum ------------------------------------------------------------------------------------------------------------

const ayniYol = (a, b) => {
  try {
    return realpathSync.native(a) === realpathSync.native(b);
  } catch {
    return false;
  }
};

const KLONDA = { durdur: true, neden: "Burası Düstur'un kendi deposu: komutu bağlayacağınız projenin dizininde çalıştırın." };

/** Çalışılan dizin bu dosyanın klonu içinde mi. Git'e sorulmaz: ZIP olarak indirilen klonda `.git` yoktur, git kökü üstteki başka bir depo çıkar. */
function kendiKlonunda(dizin) {
  try {
    return icinde(realpathSync.native(join(KENDI_DIZINI, "../..")), realpathSync.native(dizin));
  } catch {
    return false;
  }
}

/** Çalışılan dizinden git köküne kadar bir düzeyde Düstur'un herhangi bir kopyası duruyor mu. Projenin altındaki `.git`siz kopyada git kökü projedir: yalnız köke bakmak yetmez. */
function kopyaninIcinde(dizin, kok) {
  for (let d = realpathSync.native(dizin); ; d = dirname(d)) {
    if (existsSync(join(d, "tools/proje-takip/bagla.mjs"))) return true;
    if (ayniYol(d, kok) || dirname(d) === d) return false;
  }
}

/** Projenin git kökü. @returns `{ kok }` ya da `{ neden, durdur }`; `durdur`: burası bağlanacak yer değil, `bilgi` de başarısız biter. */
async function projeKoku(o) {
  if (kendiKlonunda(o.dizin)) return KLONDA;
  const y = await o.kos("git", ["rev-parse", "--show-toplevel"], { cwd: o.dizin });
  if (y.kod === "ENOENT") return { neden: "`git` kurulu değil." };
  if (y.kod !== 0) return { neden: /not a git repository/i.test(y.hata) ? "Bu dizin bir git deposu değil: komutu projenizin dizininde çalıştırın ya da önce `git init` ile depo kurun." : `Git deposu okunamadı (git: ${ilkSatir(y.hata)}).` };
  const kok = resolve(y.cikti.replace(/\r?\n$/, ""));
  if (ayniYol(kok, join(KENDI_DIZINI, "../..")) || kopyaninIcinde(kok, kok) || kopyaninIcinde(o.dizin, kok)) return KLONDA;
  if (ayniYol(kok, o.ev)) return { durdur: true, neden: "Git kökü ev dizininiz çıktı: projenin kendi git deposu yok. Projenin dizininde `git init` çalıştırın." };
  return { kok };
}

/** Hedef yolu, bağları izlemeden bakar: "yok", "dosya" ya da yazılamaz olmasının nedeni. */
function hedefeBak(kok, yol) {
  const parcalar = yol.split("/");
  for (let i = 1; i <= parcalar.length; i++) {
    const parca = parcalar.slice(0, i).join("/");
    const d = lstatSync(join(kok, parca), { throwIfNoEntry: false });
    if (d === undefined) return "yok";
    if (d.isSymbolicLink()) return `\`${parca}\` bir sembolik bağ: komut bağın gösterdiği yere yazmaz.`;
    if (i < parcalar.length ? !d.isDirectory() : !d.isFile()) return i < parcalar.length ? `\`${parca}\` bir dizin değil.` : `\`${parca}\` bir dosya değil.`;
  }
  return "dosya";
}

const lf = (s) => s.replaceAll("\r\n", "\n");
const kaynakMetni = (d) => lf(readFileSync(join(KENDI_DIZINI, d.kaynak), "utf8"));

/** @returns `{ durum: "yok"|"ayni"|"farkli", engel? }`; `engel` varsa dosyaya hiç dokunulmaz. */
function dosyaDurumu(kok, d) {
  const bakis = hedefeBak(kok, d.yol);
  if (bakis === "yok") return { durum: "yok" };
  if (bakis !== "dosya") return { durum: "farkli", engel: bakis };
  try {
    return { durum: lf(readFileSync(join(kok, d.yol), "utf8")) === kaynakMetni(d) ? "ayni" : "farkli" };
  } catch (e) {
    return { durum: "farkli", engel: `\`${d.yol}\` okunamadı (${e.code ?? e.name}).` };
  }
}

/** Projenin bugünkü durumu; hiçbir şey değiştirmez. `degisken`: değer, yoksa null, bakılamadıysa undefined. */
async function durumOku(o) {
  const { kok, neden, durdur = false } = await projeKoku(o);
  const d = { kok, durdur, gh: "hazir", depo: null, degisken: undefined, yazabilir: true, dosyalar: { is: { durum: "yok" }, betik: { durum: "yok" } }, liste: false, eksikler: [], engeller: [] };
  const engel = (soz) => (d.engeller.push(soz), d.eksikler.push(soz));
  if (neden) engel(neden);

  if (kok) {
    for (const ad of Object.keys(DOSYALAR)) {
      d.dosyalar[ad] = dosyaDurumu(kok, DOSYALAR[ad]);
      if (d.dosyalar[ad].engel) engel(d.dosyalar[ad].engel);
    }
    d.liste = existsSync(join(kok, LISTE));
    if (!d.liste) d.eksikler.push(`İzleme listesi yok: \`${LISTE}\`.`);
  }

  const gorunum = await ghJson({ ...o, kok }, ["repo", "view", "--json", "nameWithOwner,url"]);
  if (gorunum.neden?.tur === "gh_yok") d.gh = "yok";
  if (gorunum.neden?.tur === "oturum_yok") d.gh = "oturum_yok";
  if (gorunum.neden && (kok || d.gh !== "hazir")) engel(gorunum.neden.soz);
  if (kok && gorunum.veri) await depoOku({ ...o, kok }, d, gorunum.veri, engel);
  if (d.degisken === undefined) d.eksikler.push(`\`${DEGISKEN}\` değişkenine bakılamadı; olup olmadığı bilinmiyor.`);
  return d;
}

async function depoOku(o, d, { nameWithOwner: ad, url }, engel) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(ad) || !String(url).startsWith("https://github.com/")) return engel("Depo github.com'da değil: bağlantı yalnız github.com ile çalışır.");
  const { veri, neden } = await ghJson(o, api(`repos/${ad}`));
  if (neden) {
    if (neden.tur === "oturum_yok") d.gh = "oturum_yok";
    return engel(`\`${ad}\` deposu okunamadı. ${neden.soz}`);
  }
  if (!Number.isSafeInteger(veri.id) || typeof veri.default_branch !== "string") return engel(`\`${ad}\` deposunun numarası ya da ana dalı okunamadı.`);
  // Açık olup olmadığı bilinmiyorsa açık sayılır.
  d.depo = { ad: veri.full_name ?? ad, no: String(veri.id), dal: veri.default_branch, acik: veri.private !== true, issues: veri.has_issues === true };
  if (!d.depo.issues) d.eksikler.push("Depoda Issues kapalı: haber kayda yazılamaz. Depo ayarlarından (Settings → Issues) açın.");
  if (veri.archived === true) engel("Depo arşivlenmiş: zamanlanmış iş çalışmaz.");
  if (veri.permissions?.push === false) engel(`\`${d.depo.ad}\` deposuna yazma yetkiniz yok. Kendi çatalınızı bağlayacaksanız önce \`gh repo set-default\` ile onu seçin.`);

  const deger = await ghJson(o, api(`repos/${d.depo.ad}/actions/variables/${DEGISKEN}`));
  if (deger.neden?.tur === "yok") d.degisken = null;
  else if (typeof deger.veri?.value === "string") d.degisken = deger.veri.value;
  else {
    const soz = deger.neden?.soz ?? "GitHub'ın değişken yanıtı okunamadı.";
    d.engeller.push(`\`${DEGISKEN}\` değişkenine bakılamadı. ${soz}`);
    d.eksikler.push(soz);
  }
}

/** Git'in gerçek durumu: açık depoda yerel liste gizli mi, iş dosyaları commit'e girebilir mi. `satirEklenecek`: `.gitignore` satırını bu komut ekleyecek, eksikliği uyarı değildir. */
async function gitEksikleri(o, { kok, depo }, { satirEklenecek = false } = {}) {
  if (!kok) return [];
  const git = (...args) => o.kos("git", args, { cwd: kok });
  const l = [];
  const yoksayma = async (yol, uyari) => {
    const { kod, hata } = await git("check-ignore", "-q", "--", yol);
    if (kod === 0 || kod === 1) uyari(kod === 0);
    else l.push(`\`${yol}\` yok sayılıyor mu, bakılamadı (git: ${ilkSatir(hata) || kod}).`);
  };
  if (depo?.acik) {
    const { kod, cikti, hata } = await git("ls-files", "--", YEREL_LISTE);
    if (kod !== 0) l.push(`Depo herkese açık; \`${YEREL_LISTE}\` git'e eklenmiş mi, bakılamadı (git: ${ilkSatir(hata) || kod}).`);
    // Git'in izlediği dosyayı `.gitignore` gizlemez.
    if (cikti.trim() !== "") l.push(`Depo herkese açık ve \`${YEREL_LISTE}\` git'e eklenmiş: \`.gitignore\` satırı onu gizlemez. \`git rm --cached ${YEREL_LISTE}\` ile çıkarın.`);
    else await yoksayma(YEREL_LISTE, (sayiliyor) => sayiliyor || satirEklenecek || l.push(`Depo herkese açık ve \`${YEREL_LISTE}\` yok sayılmıyor: commit edilirse herkes görür. \`.gitignore\`da satırı yoksa \`kur --evet\` ekler; varsa onu geri alan (\`!\` ile başlayan) kuralı kaldırın.`));
  }
  for (const { yol } of Object.values(DOSYALAR)) await yoksayma(yol, (sayiliyor) => sayiliyor && l.push(`\`${yol}\` yok sayılıyor: commit'e girmez, iş ana dala ulaşmaz. Hangi kuraldan olduğunu \`git check-ignore -v ${yol}\` gösterir.`));
  return l;
}

// --- yazma ------------------------------------------------------------------------------------------------------------

/** Sunucunun `hedef_kitle`si yolsuz bir https kökenidir ve kimlik belgesinde tam eşitlik aranır; sondaki `/` atılır. @returns köken ya da null */
export function adresiOku(ham) {
  let u;
  try {
    u = new URL(ham);
  } catch {
    return null;
  }
  return u.protocol === "https:" && u.username === "" && u.password === "" && u.pathname === "/" && !/[?#]/.test(ham) ? u.origin : null;
}

/** Yarım dosya kalmasın diye yanına yazılıp yerine taşınır. */
function dosyaYaz(kok, d) {
  const hedef = join(kok, d.yol);
  mkdirSync(dirname(hedef), { recursive: true });
  const gecici = `${hedef}.${randomUUID()}.gecici`;
  try {
    writeFileSync(gecici, kaynakMetni(d), { flag: "wx" });
    renameSync(gecici, hedef);
  } finally {
    rmSync(gecici, { force: true });
  }
}

/** `.gitignore`da eksik satırı ekleyecek metin; satır varsa null. */
function yoksayEki(kok) {
  const bakis = hedefeBak(kok, ".gitignore");
  if (bakis === "yok") return `${YEREL_LISTE}\n`;
  if (bakis !== "dosya") throw new Dur(bakis);
  const metin = readFileSync(join(kok, ".gitignore"), "utf8");
  if (metin.split(/\r?\n/).some((s) => s.trim().replace(/^\//, "") === YEREL_LISTE)) return null;
  const son = metin.includes("\r\n") ? "\r\n" : "\n";
  return `${metin === "" || metin.endsWith("\n") ? "" : son}${YEREL_LISTE}${son}`;
}

async function ghYaz(o, args) {
  const y = await o.kos("gh", args, { cwd: o.kok });
  if (y.kod !== 0) throw new Dur(ghNedeni(y).soz);
}

const depoSozu = ({ ad, no, dal, acik }) => `Depo: ${ad} (numarası ${no}, ana dal \`${dal}\`, ${acik ? "herkese açık" : "özel"})`;

/** Adımları gösterir; `--evet` varsa sırayla yapar. Yarıda kalırsa ne yapıldığını ve ne kaldığını yazar. */
async function uygula(o, adimlar, { evet, yinele }) {
  o.yaz(adimlar.length > 0 ? `Yapılacaklar:\n${adimlar.map((a) => `- ${a.soz}`).join("\n")}` : "Yapılacak bir şey yok.");
  if (!evet) {
    o.yaz("Hiçbir şey değiştirilmedi.");
    if (adimlar.length > 0) o.yaz(yinele);
    return false;
  }
  for (const [i, a] of adimlar.entries()) {
    try {
      await a.yap();
    } catch (e) {
      const liste = (l) => l.map((x) => `\`${x.ad}\``).join(", ") || "yok";
      throw new Dur(`Yarıda kaldı: ${e instanceof Dur ? e.message : `dosya yazılamadı ya da silinemedi (${e.code ?? e.name}).`}\nYapılan: ${liste(adimlar.slice(0, i))}\nKalan: ${liste(adimlar.slice(i))}\nNedeni giderip aynı komutu yeniden çalıştırın; yapılanlar yinelenmez.`);
    }
  }
  if (adimlar.length > 0) o.yaz("Yapıldı.");
  return true;
}

/** Değiştirilmiş dosya varsa ve `--uzerine-yaz` yoksa durur. */
function farkliysaDur(d, uzerineYaz, is) {
  const farkli = Object.keys(DOSYALAR).filter((ad) => d.dosyalar[ad].durum === "farkli").map((ad) => `\`${DOSYALAR[ad].yol}\``);
  if (farkli.length > 0 && !uzerineYaz) throw new Dur(`${farkli.join(" ve ")} bu Düstur sürümündekinden farklı: değiştirilmiş ya da başka sürümden kalmış. Hiçbir şey değiştirilmedi. Farka bakın; yine de ${is} isterseniz komuta \`--uzerine-yaz\` ekleyin.`);
}

const kokuYaz = (o, d) => d.kok && o.yaz(`Proje: ${d.kok}`);

const engelleriSoyle = (d) => {
  if (d.engeller.length > 0) throw new Dur(`Devam edilemiyor, hiçbir şey değiştirilmedi:\n${d.engeller.map((e) => `- ${e}`).join("\n")}`);
};

// --- komutlar ---------------------------------------------------------------------------------------------------------

async function bilgi(o) {
  const d = await durumOku(o);
  const eksikler = [...(d.kok && !ayniYol(d.kok, o.dizin) ? [`Git kökü: ${d.kok} (çalışılan dizinin üstünde)`] : []), ...d.eksikler, ...(await gitEksikleri(o, d))];
  o.yaz(JSON.stringify({ gh: d.gh, depo: d.depo, dosyalar: { is: d.dosyalar.is.durum, betik: d.dosyalar.betik.durum }, degisken: d.degisken ?? null, liste: d.liste, eksikler }, null, 2));
  return d.durdur ? 1 : 0;
}

async function kur(o, { adres: ham, evet = false, "uzerine-yaz": uzerineYaz = false }) {
  const adres = ham === undefined ? undefined : adresiOku(ham);
  if (adres === null) throw new Dur("`--adres` yolsuz bir https adresi olmalı (ör. https://bildirim.example.com): `proje_takip` aracının `depo_ekle` işleminin döndürdüğü `hedef_kitle`.");
  if (evet && adres === undefined) throw new Dur("`--evet` için `--adres` gerekir: `proje_takip` aracının `depo_ekle` işleminin döndürdüğü `hedef_kitle`. Hiçbir şey değiştirilmedi.");
  const d = await durumOku(o);
  kokuYaz(o, d);
  engelleriSoyle(d);
  farkliysaDur(d, uzerineYaz, "üstüne yazılmasını");
  const { kok, depo } = d;

  const adimlar = Object.keys(DOSYALAR)
    .filter((ad) => d.dosyalar[ad].durum !== "ayni")
    .map((ad) => ({ ad: DOSYALAR[ad].yol, soz: `\`${DOSYALAR[ad].yol}\` ${d.dosyalar[ad].durum === "yok" ? "dosyası konacak" : "dosyasının üstüne yazılacak"}`, yap: () => dosyaYaz(kok, DOSYALAR[ad]) }));
  const ek = depo.acik ? yoksayEki(kok) : null;
  if (ek !== null) adimlar.push({ ad: ".gitignore", soz: `\`.gitignore\` dosyasına \`${YEREL_LISTE}\` satırı eklenecek (depo herkese açık)`, yap: () => appendFileSync(join(kok, ".gitignore"), ek) });
  if (adres === undefined) adimlar.push({ ad: DEGISKEN, soz: `\`${DEGISKEN}\` depo değişkeni yazılacak; değeri \`--adres\` ile verilir${d.degisken === null ? "" : ` (bugünkü değeri ${d.degisken})`}`, yap: () => {} });
  else if (d.degisken !== adres)
    adimlar.push({
      ad: DEGISKEN,
      soz: `\`${DEGISKEN}\` depo değişkeni yazılacak: ${adres}${d.degisken === null ? "" : ` (bugünkü değeri ${d.degisken})`}`,
      yap: () => ghYaz({ ...o, kok }, ["variable", "set", DEGISKEN, "--body", adres, "-R", `github.com/${depo.ad}`]),
    });

  o.yaz(depoSozu(depo));
  const oldu = await uygula(o, adimlar, { evet, yinele: `Yapılması için aynı komutu ${adres === undefined ? "`--adres <hedef_kitle> --evet`" : "`--evet`"} ile çalıştırın.` });
  if (oldu)
    o.yaz(
      [
        "Sıradaki adım:",
        `1. ${[...Object.values(DOSYALAR).map((x) => x.yol), LISTE, ...(depo.acik ? [".gitignore"] : [])].map((y) => `\`${y}\``).join(", ")} dosyalarını commit edip ana dala (\`${depo.dal}\`) alın. Komut commit ve push yapmaz.`,
        `2. \`proje_takip\` aracının \`dene\` işlemini, ardından \`node "${KENDI_YOLU}" dene\` komutunu çalıştırın.`,
      ].join("\n"),
    );
  const eksikler = [...d.eksikler, ...(await gitEksikleri(o, d, { satirEklenecek: ek !== null && !oldu }))];
  if (eksikler.length > 0) o.yaz(`Eksikler:\n${eksikler.map((e) => `- ${e}`).join("\n")}`);
  return 0;
}

async function dene(o) {
  const d = await durumOku(o);
  // Bilgisayardaki dosyalar ve değişkenin okunamaması denemeyi engellemez; iş ana daldakiyle çalışır.
  if (d.depo === null) engelleriSoyle(d);
  const { kok, depo } = d;
  const g = { ...o, kok };
  const eksik = [];
  for (const { yol } of Object.values(DOSYALAR)) {
    const { neden } = await ghJson(g, api(`repos/${depo.ad}/contents/${yol}?ref=${encodeURIComponent(depo.dal)}`));
    if (neden && neden.tur !== "yok") throw new Dur(`Ana daldaki \`${yol}\` dosyasına bakılamadı. ${neden.soz}`);
    if (neden) eksik.push(`\`${yol}\``);
  }
  if (eksik.length > 0) throw new Dur(`${eksik.join(" ve ")} ana dalda (\`${depo.dal}\`) yok. Önce ana dala alın: commit edip push edin, sonra yeniden deneyin.`);
  // Bu iki ayarı okumak yetki isteyebilir; okunamazsa işi başlatmak yine denenir.
  if ((await ghJson(g, api(`repos/${depo.ad}/actions/permissions`))).veri?.enabled === false) throw new Dur("Depoda GitHub Actions kapalı: depo ayarlarından (Settings → Actions) açın.");
  const isDurumu = (await ghJson(g, api(`repos/${depo.ad}/actions/workflows/${IS_ADI}`))).veri?.state;
  if (String(isDurumu).startsWith("disabled")) throw new Dur(`İş GitHub'da kapatılmış (${isDurumu}): \`gh workflow enable ${IS_ADI}\` ile açın.`);

  await ghYaz(g, ["workflow", "run", IS_ADI, "--ref", depo.dal, "-R", `github.com/${depo.ad}`]);
  o.yaz(`İş başlatıldı (${depo.ad}, \`${depo.dal}\`). Sonucu birkaç dakika içinde: \`gh run list --workflow ${IS_ADI}\`.`);
  if (d.degisken === null) o.yaz(`\`${DEGISKEN}\` değişkeni yok: iş sunucuya ulaşamaz. Önce \`kur\` komutunu çalıştırın.`);
  if (!depo.issues) o.yaz("Depoda Issues kapalı: iş haberi yazamaz.");
  return 0;
}

async function kaldir(o, { evet = false, "uzerine-yaz": uzerineYaz = false }) {
  const d = await durumOku(o);
  kokuYaz(o, d);
  engelleriSoyle(d);
  farkliysaDur(d, uzerineYaz, "silinmesini");
  const { kok, depo } = d;
  const adimlar = Object.keys(DOSYALAR)
    .filter((ad) => d.dosyalar[ad].durum !== "yok")
    .map((ad) => ({ ad: DOSYALAR[ad].yol, soz: `\`${DOSYALAR[ad].yol}\` dosyası silinecek`, yap: () => rmSync(join(kok, DOSYALAR[ad].yol)) }));
  if (d.degisken !== null) adimlar.push({ ad: DEGISKEN, soz: `\`${DEGISKEN}\` depo değişkeni silinecek (bugünkü değeri ${d.degisken})`, yap: () => ghYaz({ ...o, kok }, ["variable", "delete", DEGISKEN, "-R", `github.com/${depo.ad}`]) });

  o.yaz(depoSozu(depo));
  const oldu = await uygula(o, adimlar, { evet, yinele: "Yapılması için aynı komutu `--evet` ile çalıştırın." });
  o.yaz(`\`${LISTE}\`, \`.gitignore\` satırı ve GitHub'daki kayıtlar olduğu gibi kalır.`);
  if (oldu) o.yaz(`Sıradaki adım:\n1. Silinen dosyaları commit edip ana dala (\`${depo.dal}\`) alın; o zamana kadar iş çalışmayı sürdürür. Komut commit ve push yapmaz.\n2. \`proje_takip\` aracının \`kaldir\` işlemiyle projeyi sunucudan silin. Bu işlem geri alınamaz.`);
  return 0;
}

// --- giriş ------------------------------------------------------------------------------------------------------------

/** @returns çıkış kodu */
export async function calistir({ argv, dizin, ev = homedir(), kos: calistirici = kosucu({ dizin, ev }), yaz = console.log, hata = console.error }) {
  const [komut, ...kalan] = argv;
  let secenekler;
  try {
    if (!Object.hasOwn(KOMUTLAR, komut ?? "")) throw new Error("komut");
    secenekler = parseArgs({ args: kalan, options: KOMUTLAR[komut], strict: true, allowPositionals: false }).values;
  } catch {
    hata(`Komut ya da seçenek anlaşılamadı.\n${KULLANIM}`);
    return 2;
  }
  try {
    return await { bilgi, kur, dene, kaldir }[komut]({ dizin, ev, kos: calistirici, yaz }, secenekler);
  } catch (e) {
    hata(e instanceof Dur ? e.message : `Beklenmeyen hata: ${maskele(String(e?.message ?? e))}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = await calistir({ argv: process.argv.slice(2), dizin: process.cwd() });
