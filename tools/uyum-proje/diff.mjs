// `git diff` çıktısının okuyucusu. Saf ve bağımlılıksızdır; satırları yorumlamaz, yalnız dosyaya ve satır numarasına bağlar.
//
// Parçanın kaç satır süreceğini `@@` başlığındaki sayılar belirler, satırın ilk karakterleri değil: silinen `-- yorum` satırı farkta `--- yorum` diye görünür ve dosya başlığı sanılırdı.
// Bağlam satırları ve parça başlığındaki işlev adı (`@@ … @@ CREATE TABLE hasta (`) saklanır: sütunun hangi tabloda olduğu çoğu kez yalnız oradan okunur.

/** Okunan en büyük fark. Aşan kısım okunmaz; `kesildi` ve `okunmayan` bunu söyler. */
export const AZAMI_BAYT = 10 * 1024 * 1024;

/** Yolun ve parça başlığının okunan en büyük boyu; git başlığı 80 harfte keser. */
const AZAMI_YOL = 4096;
const AZAMI_BASLIK = 500;

const PARCA_BASI = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;
/** git'in koyduğu yol önekleri: olağan `a/ b/`, `diff.mnemonicPrefix` ile `i/ w/ c/ o/`, `--no-index` ile `1/ 2/`. */
const ONEK = /^[abciow12]\//;

/** `"a/\303\266deme.sql"` → `a/ödeme.sql` (core.quotePath: baytlar sekizlik yazılır). Tırnaksız yol olduğu gibi döner. */
function tirnagiCoz(yol) {
  if (!yol.startsWith('"')) return yol;
  const kacis = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11 };
  const parcalar = [];
  for (const [, sekizlik, harf, duz] of yol.slice(1, yol.lastIndexOf('"')).matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/gu)) {
    parcalar.push(sekizlik !== undefined ? Buffer.from([parseInt(sekizlik, 8)]) : harf !== undefined ? Buffer.from(kacis[harf] === undefined ? harf : [kacis[harf]]) : Buffer.from(duz));
  }
  return Buffer.concat(parcalar).toString("utf-8");
}

/** `diff --git` satırının iki yolu aynı dosyaysa o ad; yeniden adlandırmada (iki yol farklı) null: ad `rename to` ve `+++` satırlarından okunur. */
function basliktanYol(kalan) {
  let sol;
  let sag;
  const tirnakli = /^("(?:[^"\\]|\\.)*") ("(?:[^"\\]|\\.)*")$/.exec(kalan);
  if (tirnakli !== null) [sol, sag] = [tirnagiCoz(tirnakli[1]), tirnagiCoz(tirnakli[2])];
  else {
    const orta = (kalan.length - 1) / 2;
    [sol, sag] = [kalan.slice(0, orta), kalan.slice(orta + 1)];
  }
  if (sol === sag) return sol; // diff.noprefix
  return ONEK.test(sol) && ONEK.test(sag) && sol.slice(2) === sag.slice(2) ? sol.slice(2) : null;
}

/** `--- a/x` ve `+++ b/x` satırlarındaki yol: boşluklu adın ardındaki sekme ve `diff -u`nun tarihi atılır. `/dev/null` → null. */
function satirdanYol(kalan) {
  const yol = tirnagiCoz(kalan.startsWith('"') ? kalan : kalan.replace(/\t.*$/, ""));
  return yol === "/dev/null" ? null : yol.replace(ONEK, "");
}

/** `diff.submodule=log` ve `=diff` ayarının özet satırı: `Submodule libs/x 1a2b3c4..5d6e7f8:`. */
const ALT_MODUL = /^Submodule (.+?) (?:[0-9a-f]{4,64}\.{2,3}[0-9a-f]{4,64}\b|contains (?:modified|untracked) content$)/;
/** Boş dosyanın özeti (SHA-1 ve SHA-256): silinince gösterilecek satırı yoktur. */
const BOS_OZET = /^(?:e69de29|473a0f4)/;

/** Metni bayt sınırında, satır sonundan keser. */
function kes(metin) {
  if (metin.length * 3 <= AZAMI_BAYT || Buffer.byteLength(metin, "utf-8") <= AZAMI_BAYT) return { okunan: metin, kalan: "" };
  const ham = Buffer.from(metin, "utf-8").subarray(0, AZAMI_BAYT);
  const okunan = ham.subarray(0, ham.lastIndexOf(10) + 1).toString("utf-8");
  return { okunan, kalan: metin.slice(okunan.length) };
}

/**
 * → `{ dosyalar: [{ yol, eskiYol, kopya, yeniDosya, bozuk, icerikYok, eklenen: [{ satir, metin }], silinen: [{ satir, metin }], parcalar: [{ baslik, satirlar }] }], kesildi, okunmayan }`
 *
 * `eklenen` satırı yeni, `silinen` satırı eski dosyanın numarasını taşır. `okunmayan`: sınır aşıldığında yarım kalan ve hiç okunmayan dosyalar.
 * `bozuk`: parçanın satırları başlığındaki sayıları tutmuyor, dosyanın bir bölümü okunmamış olabilir.
 * Fark olmayan metin boş `dosyalar` verir; bunun hata olup olmadığına çağıran karar verir.
 */
export function diffOku(metin) {
  const { okunan, kalan } = kes(metin.includes("\u001b[") ? metin.replace(/\u001b\[[0-9;]*[mK]/g, "") : metin);
  const dosyalar = [];
  let dosya = null;
  let parca = null;
  let eskiKalan = 0;
  let yeniKalan = 0;
  let eski = 0;
  let yeni = 0;
  const kapat = () => {
    if (parca !== null && (eskiKalan > 0 || yeniKalan > 0)) dosya.bozuk = true;
    parca = null;
  };
  const ac = (yol, icerikYok = null) => {
    kapat();
    dosya = { yol, eskiYol: null, kopya: false, yeniDosya: false, bozuk: false, icerikYok, eklenen: [], silinen: [], parcalar: [] };
    dosyalar.push(dosya);
  };
  const icerigiSilinen = new Set(); // `git diff -D`: silinen dosyanın satırları yazılmaz

  const satirlar = okunan.split("\n");
  if (satirlar.at(-1) === "") satirlar.pop();
  for (let i = 0; i < satirlar.length; i++) {
    const s = satirlar[i].endsWith("\r") ? satirlar[i].slice(0, -1) : satirlar[i];

    if (parca !== null && (eskiKalan > 0 || yeniKalan > 0)) {
      const tur = s === "" ? " " : s[0]; // boş bağlam satırının başındaki boşluğu silen araçlar vardır
      if (tur === "\\") continue; // «\ No newline at end of file»
      if (tur === "+" || tur === "-" || tur === " ") {
        const icerik = s.slice(1);
        parca.satirlar.push({ tur, eski, yeni, metin: icerik });
        if (tur === "+") dosya.eklenen.push({ satir: yeni, metin: icerik });
        if (tur === "-") dosya.silinen.push({ satir: eski, metin: icerik });
        if (tur !== "+") (eski++, eskiKalan--);
        if (tur !== "-") (yeni++, yeniKalan--);
        continue;
      }
      kapat(); // sayılar tutmuyor (elle düzenlenmiş fark): satır aşağıda başlık olarak okunur
    }

    if (s.startsWith("diff --git ")) ac(basliktanYol(s.slice(11)) ?? "");
    else if (/^diff --(?:cc|combined) /.test(s)) ac(tirnagiCoz(s.replace(/^diff --\w+ /, "")), "birleştirme farkı");
    else if (ALT_MODUL.test(s)) ac(ALT_MODUL.exec(s)[1], "alt modül");
    else if (s.startsWith("* Unmerged path ")) ac(tirnagiCoz(s.slice(16)), "birleştirmesi bitmemiş");
    else if (s.startsWith("--- ") && satirlar[i + 1]?.startsWith("+++ ")) {
      const once = satirdanYol(s.slice(4));
      const sonra = satirdanYol(satirlar[++i].replace(/\r$/, "").slice(4));
      if (dosya === null || dosya.parcalar.length > 0) ac(""); // düz `diff -u` çıktısında `diff --git` satırı yoktur
      if (dosya.yol === "") dosya.yol = sonra ?? once ?? "";
      dosya.yeniDosya = once === null;
    } else if (/^(?:commit [0-9a-f]{7,}|From [0-9a-f]{40} |-- $)/.test(s)) {
      kapat();
      dosya = null; // sıradaki commit'in iletisi (`git log -p`, `git format-patch`)
    } else if (dosya === null) continue;
    else if (/^(?:rename|copy) (?:from|to) /.test(s) && dosya.parcalar.length === 0) {
      const [, tur, yon, yol] = /^(rename|copy) (from|to) (.*)$/.exec(s);
      dosya[yon === "to" ? "yol" : "eskiYol"] = tirnagiCoz(yol);
      dosya.kopya = tur === "copy";
    }
    else if (s.startsWith("deleted file mode ") && dosya.parcalar.length === 0) icerigiSilinen.add(dosya);
    else if (s.startsWith("index ") && dosya.parcalar.length === 0 && BOS_OZET.test(s.slice(6))) icerigiSilinen.delete(dosya);
    else if (/^(?:Binary files .* differ|GIT binary patch)$/.test(s)) dosya.icerikYok = "ikili";
    else if (dosya.icerikYok === null) {
      const e = PARCA_BASI.exec(s);
      if (e === null) {
        if (/^[+-]/.test(s) && dosya.parcalar.length > 0) dosya.bozuk = true; // sayılardan fazla satır
        continue;
      }
      kapat();
      [eski, eskiKalan, yeni, yeniKalan] = [Number(e[1]), Number(e[2] ?? 1), Number(e[3]), Number(e[4] ?? 1)];
      parca = { baslik: e[5].slice(0, AZAMI_BASLIK), satirlar: [] };
      dosya.parcalar.push(parca);
    }
  }

  if (kalan === "" && dosya !== null) kapat();

  for (const d of dosyalar) {
    d.eskiYol ??= d.yol;
    if (d.yol.length > AZAMI_YOL || d.eskiYol.length > AZAMI_YOL) Object.assign(d, { yol: `${d.yol.slice(0, 200)}…`, eskiYol: `${d.eskiYol.slice(0, 200)}…`, icerikYok: "çok uzun yol" });
    if (icerigiSilinen.has(d) && d.parcalar.length === 0) d.icerikYok ??= "silinmiş, içeriği farkta yok";
    // değişen satırı olmayan parça satır farkı değildir (`--word-diff`) ya da yarımdır; sınırda kesilen son dosya `okunmayan`dadır
    if (d.parcalar.some((p) => p.satirlar.every((s) => s.tur === " ")) && (kalan === "" || d !== dosyalar.at(-1))) d.bozuk = true;
    // bütün satırlar işaretçiye aitse: tek satırı benzeyen olağan dosya içeriksiz sayılmaz
    const hepsi = (desen) => d.eklenen.length + d.silinen.length > 0 && d.parcalar.every((p) => p.satirlar.every((s) => desen.test(s.metin)));
    if (hepsi(/^Subproject commit [0-9a-f]+(?:-dirty)?$/)) d.icerikYok = "alt modül";
    else if (hepsi(/^(?:version https:\/\/git-lfs\.github\.com\/spec\/\S+|oid sha256:\S+|size \d+|ext-\d.*)$/)) d.icerikYok = "LFS işaretçisi";
  }
  const okunmayan = [];
  if (kalan !== "") {
    if (dosyalar.length > 0) okunmayan.push(dosyalar.at(-1).yol);
    for (const [, baslik] of kalan.matchAll(/^diff --git ([^\r\n]*)/gm)) okunmayan.push((basliktanYol(baslik) ?? baslik).slice(0, AZAMI_YOL));
  }
  return { dosyalar, kesildi: kalan !== "", okunmayan };
}
