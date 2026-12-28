// Projeyi mevzuat takibine bağlayan komut (`tools/proje-takip/bagla.mjs`; tasarım 2026-12-27 etkileşimli bağlama §7). `gh` taklittir, GitHub'a istek gitmez; git ve dosyalar geçici dizinde gerçektir.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";

// Yalnız okunur: burada yazan komut koşulmaz (`emniyet`).
const KOK = join(dirname(fileURLToPath(import.meta.url)), "../..");
const BETIK = join(KOK, "tools/proje-takip/bagla.mjs");
const { adresiOku, calistir, kosucu } = await import(new URL("../../tools/proje-takip/bagla.mjs", import.meta.url).href);

const ADRES = "https://bildirim.example.com";
const IS = ".github/workflows/mevzuat-takip.yml";
const TAKIP = ".github/scripts/mevzuat-takip.mjs";
const YEREL = "docs/hukuk/abonelik.yerel.json";
const lf = (s: string) => s.replaceAll("\r\n", "\n");
const kaynak = (ad: string) => lf(readFileSync(join(KOK, "tools/proje-takip", ad), "utf8"));

type Cevap = { kod: number | string | null; cikti: string; hata: string };
const tamam = (govde: unknown = ""): Cevap => ({ kod: 0, cikti: typeof govde === "string" ? govde : JSON.stringify(govde), hata: "" });
const bozuk = (hata: string, kod: number | string | null = 1): Cevap => ({ kod, cikti: "", hata });

/** Bellekteki GitHub: `gh`nin bu komutça kullanılan alt komutları. */
class SahteGh {
  depo: Record<string, unknown> = { id: 123456789, full_name: "sahip/depo", default_branch: "main", private: true, has_issues: true, archived: false, permissions: { admin: true, push: true } };
  degisken: string | null = null;
  anaDal = new Set<string>();
  actions = true;
  isDurumu = "active";
  bozan: [RegExp, Cevap][] = [];
  istekler: string[][] = [];

  get yazmalar(): string[][] {
    return this.istekler.filter(([a, b]) => (a === "variable" && b !== "get") || a === "workflow" || a === "repo" ? b !== "view" : false);
  }

  cagir(args: string[]): Cevap {
    this.istekler.push(args);
    const metin = args.join(" ");
    const bozma = this.bozan.find(([d]) => d.test(metin));
    if (bozma) return bozma[1];
    const yok = bozuk("gh: Not Found (HTTP 404)");
    if (metin.startsWith("repo view")) return tamam({ nameWithOwner: "sahip/depo", url: "https://github.com/sahip/depo" });
    if (args[0] === "api") {
      const yol = args.find((a) => a.startsWith("repos/"))!;
      if (yol === "repos/sahip/depo") return tamam(this.depo);
      if (yol === "repos/sahip/depo/actions/variables/BILDIRIM_ADRESI") return this.degisken === null ? yok : tamam({ name: "BILDIRIM_ADRESI", value: this.degisken });
      if (yol === "repos/sahip/depo/actions/permissions") return tamam({ enabled: this.actions });
      if (yol === "repos/sahip/depo/actions/workflows/mevzuat-takip.yml") return tamam({ state: this.isDurumu });
      const dosya = /^repos\/sahip\/depo\/contents\/(.+)\?ref=main$/.exec(yol)?.[1];
      if (dosya) return this.anaDal.has(dosya) ? tamam({ path: dosya }) : yok;
    }
    if (metin.startsWith("variable set BILDIRIM_ADRESI")) return (this.degisken = args[args.indexOf("--body") + 1]!), tamam();
    if (metin.startsWith("variable delete BILDIRIM_ADRESI")) return (this.degisken = null), tamam();
    if (metin.startsWith("workflow run mevzuat-takip.yml")) return tamam();
    throw new Error(`beklenmeyen gh çağrısı: ${metin}`);
  }
}

/** Ortamdaki git değişkenlerini siler, geri koyan işlevi döndürür. */
const gitOrtaminiSil = (): (() => void) => {
  const adlar = () => Object.keys(process.env).filter((ad) => /^GIT_/i.test(ad));
  const eski = adlar().map((ad) => [ad, process.env[ad]!] as const);
  for (const [ad] of eski) delete process.env[ad];
  return () => {
    for (const ad of adlar()) delete process.env[ad];
    for (const [ad, deger] of eski) process.env[ad] = deger;
  };
};

/** Geçici dizinlerin kökü; sınamalarda ev dizini sayılır, gerçek ev dizinindeki bir `.git` sonucu etkilemez. */
let tavan: string;
let gitOrtaminiGeriKoy: () => void;
let dizin: string;
let gh: SahteGh;

beforeAll(() => {
  // Takım bir git kancasından koşarsa ortamda `GIT_DIR` durur: sınamaların kendi `git init` ve `git add` çağrıları geçici dizine değil o depoya yazardı.
  gitOrtaminiGeriKoy = gitOrtaminiSil();
  tavan = realpathSync.native(mkdtempSync(join(tmpdir(), "bagla-")));
  // Geçici dizinin üstünde (ör. ev dizininde) bir git deposu varsa git ona çıkmasın.
  process.env.GIT_CEILING_DIRECTORIES = tavan;
});
afterAll(() => {
  gitOrtaminiGeriKoy();
  rmSync(tavan, { recursive: true, force: true });
});
beforeEach(() => {
  dizin = mkdtempSync(join(tavan, "proje-"));
  execFileSync("git", ["init", "-q", dizin]);
  gh = new SahteGh();
});
afterEach(() => rmSync(dizin, { recursive: true, force: true }));

/** Yazan komut yalnız geçici dizinde koşar. Git kökü beklenenin üstünde çıkarsa (ör. ev dizini bir git deposuysa) komut oraya dosya koyar ya da oradan siler. */
const emniyet = (yol: string, sinir: string) => {
  const r = relative(sinir, realpathSync.native(yol));
  if (r === "" || r.startsWith("..") || isAbsolute(r)) throw new Error(`EMNİYET: yazan komut geçici dizinin dışında koşacaktı: ${yol}`);
};

type Secenek = { yer?: string; ev?: string; sinir?: string; calistir?: typeof calistir };
const komut = async (argv: string[], o: Secenek = {}) => {
  const yer = o.yer ?? dizin;
  const ev = o.ev ?? tavan;
  const sinir = o.sinir ?? tavan;
  const yazan = argv.includes("--evet");
  if (yazan) emniyet(yer, sinir);
  let tehlike: unknown;
  const gercekKos = kosucu({ dizin: yer, ev });
  const cikti: string[] = [];
  const hatalar: string[] = [];
  const kod: number = await (o.calistir ?? calistir)({
    argv,
    dizin: yer,
    ev,
    kos: async (program: string, args: string[], s: object) => {
      if (program !== "git") return gh.cagir(args);
      const y: Cevap = await gercekKos("git", args, s);
      if (yazan && args[0] === "rev-parse" && y.kod === 0)
        try {
          emniyet(y.cikti.trim(), sinir);
        } catch (e) {
          tehlike = e;
          throw e; // Komut burada, yazmadan durur; hatayı kendi iletisine çevirdiği için aşağıda yeniden fırlatılır.
        }
      return y;
    },
    yaz: (s: string) => cikti.push(s),
    hata: (s: string) => hatalar.push(s),
  });
  if (tehlike) throw tehlike;
  return { kod, cikti: cikti.join("\n"), hata: hatalar.join("\n"), hepsi: [...cikti, ...hatalar].join("\n") };
};
const bilgi = async (o: Secenek = {}) => {
  const s = await komut(["bilgi"], o);
  return { ...s, json: JSON.parse(s.cikti) };
};
const KUR = ["kur", "--adres", ADRES, "--evet"];
const koy = (yol: string, icerik: string) => (mkdirSync(dirname(join(dizin, yol)), { recursive: true }), writeFileSync(join(dizin, yol), icerik));
const oku = (yol: string) => readFileSync(join(dizin, yol), "utf8");
/** Düstur'un geçici klonu; komut klonun kendi dosyasından koşar. `.git`siz: ZIP olarak indirilmiş kopya. */
const klonla = async (klon: string, gitli: boolean): Promise<typeof calistir> => {
  cpSync(join(KOK, "tools/proje-takip"), join(klon, "tools/proje-takip"), { recursive: true });
  mkdirSync(join(klon, "gateway"));
  if (gitli) execFileSync("git", ["init", "-q", klon]);
  return (await import(pathToFileURL(join(klon, "tools/proje-takip/bagla.mjs")).href)).calistir;
};
/** `.git` dışındaki her şey: yol → içerik. */
const goruntu = (kok = dizin, on = ""): Record<string, string> =>
  Object.fromEntries(
    readdirSync(kok, { withFileTypes: true })
      .filter((g) => g.name !== ".git")
      .flatMap((g) => (g.isDirectory() ? [[`${on}${g.name}/`, ""], ...Object.entries(goruntu(join(kok, g.name), `${on}${g.name}/`))] : [[on + g.name, g.isFile() ? readFileSync(join(kok, g.name), "utf8") : "bağ"]])),
  );

describe("bilgi", () => {
  test("tek JSON yazar, alanları tasarımdaki gibidir, hiçbir şey değişmez", async () => {
    const once = goruntu();
    const { kod, json } = await bilgi();
    expect(kod).toBe(0);
    expect(json).toEqual({
      gh: "hazir",
      depo: { ad: "sahip/depo", no: "123456789", dal: "main", acik: false, issues: true },
      dosyalar: { is: "yok", betik: "yok" },
      degisken: null,
      liste: false,
      eksikler: [expect.stringContaining("docs/hukuk/abonelik.json")],
    });
    expect(Object.keys(json)).toEqual(["gh", "depo", "dosyalar", "degisken", "liste", "eksikler"]);
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("kurulu projeyi gösterir; satır sonu farkı «farklı» sayılmaz", async () => {
    koy(IS, kaynak("mevzuat-takip.yml").replaceAll("\n", "\r\n"));
    koy(TAKIP, `${kaynak("mevzuat-takip.mjs")}// benim satırım\n`);
    koy("docs/hukuk/abonelik.json", "{}");
    gh.degisken = ADRES;
    const { json } = await bilgi();
    expect(json).toMatchObject({ dosyalar: { is: "ayni", betik: "farkli" }, degisken: ADRES, liste: true, eksikler: [] });
  });

  test("alt dizinden çalışınca git kökünü bulur", async () => {
    koy(IS, kaynak("mevzuat-takip.yml"));
    koy("src/ic/a.txt", "");
    expect((await bilgi({ yer: join(dizin, "src/ic") })).json.dosyalar.is).toBe("ayni");
  });

  test.each<[string, RegExp, Cevap, string, RegExp]>([
    ["gh kurulu değil", /./, bozuk("", "ENOENT"), "yok", /gh.*kurulu değil/],
    ["oturum yok", /./, bozuk("To get started with GitHub CLI, please run:  gh auth login", 4), "oturum_yok", /gh auth login/],
    ["oturum geçersiz", /./, bozuk("HTTP 401: Bad credentials (https://api.github.com/graphql)"), "oturum_yok", /gh auth login/],
    ["uzak adres yok", /repo view/, bozuk("no git remotes found"), "hazir", /GitHub'da değil/],
    ["uzak adres başka yerde", /repo view/, bozuk("none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`"), "hazir", /GitHub'da değil/],
    ["ağ hatası", /repo view/, bozuk("error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com"), "hazir", /ulaşılamadı/],
    ["süre doldu", /repo view/, bozuk("", null), "hazir", /ulaşılamadı/],
    ["yetki yok", /api .*repos\/sahip\/depo$/, bozuk("gh: Resource not accessible by personal access token (HTTP 403)"), "hazir", /yetki/],
    ["depo görünmüyor", /api .*repos\/sahip\/depo$/, bozuk("gh: Not Found (HTTP 404)"), "hazir", /göstermedi/],
    ["bilinmeyen hata", /repo view/, bozuk("beklenmedik bir şey"), "hazir", /beklenmedik bir şey/],
  ])("%s: ayrı söylenir, depo null kalır", async (_ad, desen, cevap, durum, soz) => {
    gh.bozan = [[desen, cevap]];
    const { kod, json } = await bilgi();
    expect(kod).toBe(0);
    expect(json).toMatchObject({ gh: durum, depo: null, degisken: null });
    expect(json.eksikler.filter((e: string) => soz.test(e))).toHaveLength(1);
    // Değişkene bakılamadı: «yok» sanılmasın.
    expect(json.eksikler.some((e: string) => /BILDIRIM_ADRESI.*bakılamadı/.test(e))).toBe(true);
  });

  test("değişken okunamazsa «yok» sayılmaz", async () => {
    gh.bozan = [[/variables/, bozuk("gh: Resource not accessible by integration (HTTP 403)")]];
    const { json } = await bilgi();
    expect(json.depo).not.toBeNull();
    expect(json.degisken).toBeNull();
    expect(json.eksikler.some((e: string) => /BILDIRIM_ADRESI.*bakılamadı/.test(e))).toBe(true);
  });

  test("Issues kapalıysa ve yazma yetkisi yoksa söyler; açık olduğu bilinmeyen depo açık sayılır", async () => {
    gh.depo = { ...gh.depo, private: undefined, has_issues: false, permissions: { push: false } };
    const { json } = await bilgi();
    expect(json.depo).toMatchObject({ acik: true, issues: false });
    expect(json.eksikler.join("\n")).toMatch(/Issues kapalı/);
    expect(json.eksikler.join("\n")).toMatch(/yazma yetkiniz/);
  });

  test("git deposu olmayan dizinde yine tek JSON yazar", async () => {
    const yer = mkdtempSync(join(tavan, "gitsiz-"));
    const { kod, json } = await bilgi({ yer });
    expect(kod).toBe(0);
    expect(json).toMatchObject({ gh: "hazir", depo: null });
    expect(json.eksikler.join("\n")).toMatch(/git deposu değil/);
    expect(readdirSync(yer)).toEqual([]);
  });

  test("gh çıktısındaki anahtar yazılmaz", async () => {
    // Uydurma anahtarlar parçalı kurulur: açık depo denetimi bütün yazılanı gerçek sanır.
    const uydurma = [["ghp", "a".repeat(36)], ["github", "pat", "b".repeat(30)]].map((p) => p.join("_"));
    gh.bozan = [[/repo view/, bozuk(`hata: ${uydurma.join(" ")}`)]];
    const { json } = await bilgi();
    expect(json.eksikler.join("\n")).toContain("hata: … …");
  });
});

describe("kur", () => {
  test("--evet olmadan yapılacakları yazar, hiçbir şey değişmez", async () => {
    gh.depo.private = false;
    koy(".gitignore", "dist\n");
    const once = goruntu();
    const { kod, cikti } = await komut(["kur", "--adres", ADRES]);
    expect(kod).toBe(0);
    for (const soz of ["sahip/depo", IS, TAKIP, "BILDIRIM_ADRESI", ADRES, YEREL, "Hiçbir şey değiştirilmedi", "--evet"]) expect(cikti).toContain(soz);
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("--evet yalnız gösterileni yapar: iki dosya, değişken, açık depoda tek satır", async () => {
    gh.depo.private = false;
    const { kod, cikti } = await komut(KUR);
    expect(kod).toBe(0);
    expect(goruntu()).toEqual({ ".github/": "", ".github/scripts/": "", [TAKIP]: kaynak("mevzuat-takip.mjs"), ".github/workflows/": "", [IS]: kaynak("mevzuat-takip.yml"), ".gitignore": `${YEREL}\n` });
    expect(gh.yazmalar).toEqual([["variable", "set", "BILDIRIM_ADRESI", "--body", ADRES, "-R", "github.com/sahip/depo"]]);
    expect(cikti).toMatch(/Sıradaki adım/);
    expect(cikti).toContain("`main`");
    expect(cikti).toContain('bagla.mjs" dene');
  });

  test("ikinci koşu bir şey değiştirmez, yine başarılıdır", async () => {
    gh.depo.private = false;
    await komut(KUR);
    const once = goruntu();
    const yazma = gh.yazmalar.length;
    expect((await komut(KUR)).kod).toBe(0);
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toHaveLength(yazma);
  });

  test("özel depoda .gitignore'a dokunmaz; açık mı bilinmiyorsa açık sayar", async () => {
    await komut(KUR);
    expect(existsSync(join(dizin, ".gitignore"))).toBe(false);
    delete gh.depo.private;
    await komut(KUR);
    expect(oku(".gitignore")).toBe(`${YEREL}\n`);
  });

  test.each([
    ["dist\n", `dist\n${YEREL}\n`],
    ["dist", `dist\n${YEREL}\n`],
    ["dist\r\nout\r\n", `dist\r\nout\r\n${YEREL}\r\n`],
    [`${YEREL}\ndist`, `${YEREL}\ndist`],
    [`/${YEREL}\r\n`, `/${YEREL}\r\n`],
    [`# ${YEREL}\n`, `# ${YEREL}\n${YEREL}\n`],
  ])(".gitignore %j → %j", async (once, sonra) => {
    gh.depo.private = false;
    koy(".gitignore", once);
    await komut(KUR);
    expect(oku(".gitignore")).toBe(sonra);
  });

  test("değiştirilmiş dosyada durur, hiçbir şey yazmaz; --uzerine-yaz ile yazar", async () => {
    koy(TAKIP, "// benim\n");
    const once = goruntu();
    for (const argv of [KUR, ["kur", "--adres", ADRES]]) {
      const { kod, hepsi } = await komut(argv);
      expect(kod).not.toBe(0);
      expect(hepsi).toContain(TAKIP);
      expect(hepsi).toContain("--uzerine-yaz");
    }
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);

    const gosteren = await komut(["kur", "--adres", ADRES, "--uzerine-yaz"]);
    expect(gosteren.cikti).toMatch(/üstüne yazılacak/);
    expect(goruntu()).toEqual(once);
    expect((await komut([...KUR, "--uzerine-yaz"])).kod).toBe(0);
    expect(oku(TAKIP)).toBe(kaynak("mevzuat-takip.mjs"));
  });

  test("açık depoda git'e eklenmiş yerel liste söylenir", async () => {
    koy(YEREL, "{}");
    execFileSync("git", ["-C", dizin, "add", YEREL], { stdio: "ignore" });
    expect((await bilgi()).json.eksikler.join("\n")).not.toContain("git rm --cached");
    gh.depo.private = false;
    expect((await bilgi()).json.eksikler.join("\n")).toContain("git rm --cached");
  });

  test("değişkenin başka bir değeri varsa eskisi de gösterilir", async () => {
    gh.degisken = "https://eski.example.com";
    const { cikti } = await komut(["kur", "--adres", ADRES]);
    expect(cikti).toContain("https://eski.example.com");
    expect(gh.degisken).toBe("https://eski.example.com");
  });

  test("değişken yazılamazsa dosyalar durur, kalan söylenir, ikinci koşu tamamlar", async () => {
    gh.bozan = [[/variable set/, bozuk("failed to set variable: HTTP 403: Resource not accessible")]];
    const ilk = await komut(KUR);
    expect(ilk.kod).not.toBe(0);
    expect(ilk.hata).toContain(`Yapılan: \`${IS}\`, \`${TAKIP}\`\nKalan: \`BILDIRIM_ADRESI\`\n`);
    expect(ilk.hepsi).toMatch(/yeniden çalıştırın/);
    expect(existsSync(join(dizin, IS)) && existsSync(join(dizin, TAKIP))).toBe(true);
    gh.bozan = [];
    expect((await komut(KUR)).kod).toBe(0);
    expect(gh.degisken).toBe(ADRES);
  });

  test.each<[string, [RegExp, Cevap]]>([
    ["gh yok", [/./, bozuk("", "ENOENT")]],
    ["oturum yok", [/./, bozuk("gh auth login", 4)]],
    ["GitHub'da değil", [/repo view/, bozuk("no git remotes found")]],
    ["ağ yok", [/repo view/, bozuk("error connecting to api.github.com")]],
    ["değişkene bakılamadı", [/variables/, bozuk("gh: HTTP 500")]],
  ])("%s: --evet ile de hiçbir şey yazmaz", async (_ad, bozma) => {
    gh.bozan = [bozma];
    const once = goruntu();
    const { kod, hata } = await komut(KUR);
    expect(kod).not.toBe(0);
    expect(hata).not.toBe("");
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("--evet adres ister; https kökeni olmayan adres reddedilir", async () => {
    const once = goruntu();
    const adressiz = await komut(["kur", "--evet"]);
    expect(adressiz.kod).not.toBe(0);
    expect(adressiz.hata).toContain("--adres");
    expect((await komut(["kur", "--evet", "--adres", "http://bildirim.example.com"])).kod).not.toBe(0);
    expect((await komut(["kur"])).kod).toBe(0);
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("sembolik bağın ve dizinin üstüne yazılmaz, --uzerine-yaz ile de", async () => {
    const dis = mkdtempSync(join(tavan, "dis-"));
    symlinkSync(dis, join(dizin, ".github"), "junction");
    const ilk = await komut([...KUR, "--uzerine-yaz"]);
    expect(ilk.kod).not.toBe(0);
    expect(ilk.hata).toMatch(/sembolik bağ/);
    expect(readdirSync(dis)).toEqual([]);

    rmSync(join(dizin, ".github"), { recursive: true });
    mkdirSync(join(dizin, IS), { recursive: true });
    expect((await komut([...KUR, "--uzerine-yaz"])).kod).not.toBe(0);
    expect(lstatSync(join(dizin, IS)).isDirectory()).toBe(true);
    expect(existsSync(join(dizin, TAKIP))).toBe(false);
    expect(gh.yazmalar).toEqual([]);
  });
});

describe("adres", () => {
  test.each([
    [ADRES, ADRES],
    [`${ADRES}/`, ADRES],
    ["https://bildirim.example.com:8443", "https://bildirim.example.com:8443"],
    ["http://bildirim.example.com", null],
    [`${ADRES}/yol`, null],
    [`${ADRES}/?a=1`, null],
    [`${ADRES}/?`, null],
    [`${ADRES}/#a`, null],
    ["https://ad:sifre@bildirim.example.com", null],
    ["bildirim.example.com", null],
    ["", null],
  ])("%s → %s", (ham, beklenen) => expect(adresiOku(ham)).toBe(beklenen));
});

describe("yanlış yer", () => {
  const herKomut = [["kur", "--adres", ADRES, "--evet"], ["kaldir", "--evet"], ["dene"]];

  test("git deposu olmayan dizinde söyler, yazmaz", async () => {
    const yer = mkdtempSync(join(tavan, "gitsiz-"));
    for (const argv of herKomut) {
      const { kod, hata } = await komut(argv, { yer });
      expect(kod).not.toBe(0);
      expect(hata).toMatch(/git deposu değil/);
    }
    expect(readdirSync(yer)).toEqual([]);
    expect(gh.yazmalar).toEqual([]);
  });

  test("emniyet: yazan komut geçici dizinin dışında koşmaz", async () => {
    await expect(komut(KUR, { yer: KOK })).rejects.toThrow("EMNİYET");
    // Çalışılan dizin sınırın içinde, git kökü dışında.
    koy("alt/ic/a.txt", "");
    const once = goruntu();
    for (const argv of [KUR, ["kaldir", "--evet"]]) await expect(komut(argv, { yer: join(dizin, "alt/ic"), sinir: join(dizin, "alt") })).rejects.toThrow("EMNİYET");
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("emniyet: ortamdaki GIT_DIR sınamaların kendi git çağrılarını başka depoya yönlendirmez", () => {
    const yem = mkdtempSync(join(tavan, "yem-"));
    execFileSync("git", ["init", "-q", yem]);
    const dizinKaydi = join(yem, ".git/index");
    const ayar = { GIT_DIR: join(yem, ".git"), GIT_WORK_TREE: yem, GIT_INDEX_FILE: dizinKaydi, git_common_dir: join(yem, ".git"), GIT_CEILING_DIRECTORIES: "eski" };
    const tavanAyari = process.env.GIT_CEILING_DIRECTORIES!;
    Object.assign(process.env, ayar);
    try {
      const geriKoy = gitOrtaminiSil();
      try {
        process.env.GIT_CEILING_DIRECTORIES = tavanAyari;
        const yeni = mkdtempSync(join(tavan, "yeni-"));
        execFileSync("git", ["init", "-q", yeni]);
        writeFileSync(join(yeni, "a.txt"), "a");
        execFileSync("git", ["-C", yeni, "add", "a.txt"], { stdio: "ignore" });
        expect(existsSync(join(yeni, ".git/index"))).toBe(true);
        expect(existsSync(dizinKaydi)).toBe(false);
      } finally {
        geriKoy();
      }
      expect(process.env).toMatchObject(ayar);
    } finally {
      for (const ad of Object.keys(ayar)) delete process.env[ad];
      process.env.GIT_CEILING_DIRECTORIES = tavanAyari;
    }
  });

  // `.git`siz klonda git kökü bir üstteki depo çıkar: komut dosyaları oraya koyardı.
  test.each([["git deposu olan", true], [".git'siz", false]])("Düstur'un %s klonunda ve alt dizininde git'e sormadan durur", async (_ad, gitli) => {
    const klon = join(dizin, "dustur");
    const calistirici = await klonla(klon, gitli);
    const once = goruntu();
    for (const yer of [klon, join(klon, "gateway")]) {
      for (const argv of [...herKomut, ["kur"], ["kaldir"]]) {
        const { kod, hata } = await komut(argv, { yer, calistir: calistirici });
        expect(kod).not.toBe(0);
        expect(hata).toMatch(/Düstur'un kendi/);
      }
      const { kod, json } = await bilgi({ yer, calistir: calistirici });
      expect(kod).not.toBe(0);
      expect(json.depo).toBeNull();
    }
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("Düstur'un başka klonunda da durur", async () => {
    koy("tools/proje-takip/bagla.mjs", "");
    for (const argv of herKomut) {
      const { kod, hata } = await komut(argv);
      expect(kod).not.toBe(0);
      expect(hata).toMatch(/Düstur'un kendi/);
    }
    expect((await bilgi()).json.depo).toBeNull();
    expect(gh.yazmalar).toEqual([]);
  });

  // `.git`siz ikinci kopyada git kökü üstteki proje çıkar: betik kendi klonunu tanır, bu kopyayı tanımazsa oraya yazardı.
  test("bir klonun betiği, projenin altındaki .git'siz başka kopyanın içinden koşarsa durur; proje kökünden çalışır", async () => {
    const calistirici = await klonla(mkdtempSync(join(tavan, "klon-a-")), true);
    const kopya = join(dizin, "araclar/dustur-kopya");
    await klonla(kopya, false);
    const once = goruntu();
    for (const yer of [kopya, join(kopya, "gateway"), join(kopya, "tools/proje-takip")]) {
      for (const argv of [...herKomut, ["kur"], ["kaldir"]]) {
        const { kod, hata } = await komut(argv, { yer, calistir: calistirici });
        expect(kod, `${yer}: ${argv.join(" ")}`).not.toBe(0);
        expect(hata).toMatch(/Düstur'un kendi/);
      }
      const { kod, json } = await bilgi({ yer, calistir: calistirici });
      expect(kod).not.toBe(0);
      expect(json.depo).toBeNull();
    }
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
    for (const yer of [join(dizin, "araclar"), dizin]) expect((await komut(["kur", "--adres", ADRES], { yer, calistir: calistirici })).kod, yer).toBe(0);
  });

  test.each([["git deposu olan", true], [".git'siz", false]])("projenin alt dizininde duran %s klondan, proje kökünde çalışır", async (_ad, gitli) => {
    const klon = join(dizin, "dustur");
    const calistirici = await klonla(klon, gitli);
    const klonOnce = goruntu(klon);
    expect((await komut(KUR, { calistir: calistirici })).kod).toBe(0);
    expect(oku(IS)).toBe(kaynak("mevzuat-takip.yml"));
    expect(oku(TAKIP)).toBe(kaynak("mevzuat-takip.mjs"));
    expect(goruntu(klon)).toEqual(klonOnce);
  });

  test("git kökü ev dizini çıkarsa durur", async () => {
    koy("proje/a.txt", "");
    const { kod, hata } = await komut(KUR, { yer: join(dizin, "proje"), ev: dizin });
    expect(kod).not.toBe(0);
    expect(hata).toMatch(/ev dizini/);
    expect(existsSync(join(dizin, ".github"))).toBe(false);
  });
});

describe("dene", () => {
  test("iş ana daldaysa başlatır", async () => {
    gh.anaDal = new Set([IS, TAKIP]);
    gh.degisken = ADRES;
    const { kod } = await komut(["dene"]);
    expect(kod).toBe(0);
    expect(gh.yazmalar).toEqual([["workflow", "run", "mevzuat-takip.yml", "--ref", "main", "-R", "github.com/sahip/depo"]]);
  });

  test("dosyalardan biri ana dalda yoksa «önce ana dala alın» der", async () => {
    gh.anaDal = new Set([IS]);
    const { kod, hata } = await komut(["dene"]);
    expect(kod).not.toBe(0);
    expect(hata).toMatch(/önce ana dala alın/i);
    expect(hata).toContain(TAKIP);
    expect(gh.yazmalar).toEqual([]);
  });

  test("ana dala bakılamadıysa «yok» demez", async () => {
    gh.bozan = [[/contents/, bozuk("error connecting to api.github.com")]];
    const { kod, hata } = await komut(["dene"]);
    expect(kod).not.toBe(0);
    expect(hata).toMatch(/ulaşılamadı/);
    expect(hata).not.toMatch(/ana dala alın/i);
  });

  test("Actions ya da iş kapalıysa söyler; ayar okunamazsa denemeyi durdurmaz", async () => {
    gh.anaDal = new Set([IS, TAKIP]);
    gh.degisken = ADRES;
    gh.actions = false;
    expect((await komut(["dene"])).hata).toMatch(/Actions kapalı/);
    gh.actions = true;
    gh.isDurumu = "disabled_inactivity";
    expect((await komut(["dene"])).hata).toContain("gh workflow enable mevzuat-takip.yml");
    expect(gh.yazmalar).toEqual([]);
    gh.isDurumu = "active";
    gh.bozan = [[/actions\/permissions/, bozuk("gh: Must have admin rights (HTTP 403)")]];
    expect((await komut(["dene"])).kod).toBe(0);
  });
});

describe("kaldir", () => {
  beforeEach(async () => {
    gh.depo.private = false;
    koy("docs/hukuk/abonelik.json", "{}");
    koy(".github/workflows/baska.yml", "a");
    await komut(KUR);
    gh.istekler = [];
  });

  test("--evet olmadan yalnız yazar", async () => {
    const once = goruntu();
    const { kod, cikti } = await komut(["kaldir"]);
    expect(kod).toBe(0);
    for (const soz of [IS, TAKIP, "BILDIRIM_ADRESI", "Hiçbir şey değiştirilmedi"]) expect(cikti).toContain(soz);
    expect(goruntu()).toEqual(once);
    expect(gh.yazmalar).toEqual([]);
  });

  test("--evet iki dosyayı ve değişkeni siler, başka hiçbir şeye dokunmaz", async () => {
    const { [IS]: _i, [TAKIP]: _t, ...kalan } = goruntu();
    const { kod, cikti } = await komut(["kaldir", "--evet"]);
    expect(kod).toBe(0);
    expect(goruntu()).toEqual(kalan);
    expect(gh.degisken).toBeNull();
    expect(gh.yazmalar).toEqual([["variable", "delete", "BILDIRIM_ADRESI", "-R", "github.com/sahip/depo"]]);
    expect(cikti).toMatch(/proje_takip.*kaldir/s);
    // İkinci koşu: yapılacak iş yok, başarılı.
    expect((await komut(["kaldir", "--evet"])).kod).toBe(0);
    expect(gh.yazmalar).toHaveLength(1);
  });

  test("değiştirilmiş dosyayı silmez, durur; --uzerine-yaz ile siler", async () => {
    koy(IS, "benim");
    const once = goruntu();
    const { kod, hata } = await komut(["kaldir", "--evet"]);
    expect(kod).not.toBe(0);
    expect(hata).toContain("--uzerine-yaz");
    expect(goruntu()).toEqual(once);
    expect(gh.degisken).toBe(ADRES);
    expect((await komut(["kaldir", "--evet", "--uzerine-yaz"])).kod).toBe(0);
    expect(existsSync(join(dizin, IS))).toBe(false);
  });

  test("değişken silinemezse kalan söylenir, ikinci koşu tamamlar; bakılamazsa hiçbir şey silinmez", async () => {
    const once = goruntu();
    gh.bozan = [[/variables/, bozuk("error connecting to api.github.com")]];
    expect((await komut(["kaldir", "--evet"])).kod).not.toBe(0);
    expect(goruntu()).toEqual(once);
    gh.bozan = [[/variable delete/, bozuk("HTTP 500")]];
    const { kod, hepsi } = await komut(["kaldir", "--evet"]);
    expect(kod).not.toBe(0);
    expect(hepsi).toMatch(/Kalan:.*BILDIRIM_ADRESI/s);
    gh.bozan = [];
    expect((await komut(["kaldir", "--evet"])).kod).toBe(0);
    expect(gh.degisken).toBeNull();
  });
});

describe("doğru depo, gerçek git durumu", () => {
  test("ortamdaki GIT_DIR ve benzerleri başka depoya yönlendirmez; GIT_CEILING_DIRECTORIES kalır", async () => {
    const baska = mkdtempSync(join(tavan, "baska-"));
    execFileSync("git", ["init", "-q", baska]);
    const yonlendiren: Record<string, string> = { GIT_DIR: join(baska, ".git"), GIT_WORK_TREE: baska, GIT_COMMON_DIR: join(baska, ".git"), GIT_INDEX_FILE: join(baska, "dizin"), GIT_OBJECT_DIRECTORY: join(baska, ".git/objects"), GIT_NAMESPACE: "baska", GIT_PREFIX: "baska/" };
    const eski = Object.keys(yonlendiren).map((ad) => [ad, process.env[ad]] as const);
    try {
      Object.assign(process.env, yonlendiren);
      expect((await komut(KUR)).kod).toBe(0);
      const y: Cevap = await kosucu({ dizin, ev: tavan, yol: dirname(process.execPath) })(basename(process.execPath, ".exe"), ["-p", "JSON.stringify(Object.keys(process.env).filter((a) => a.startsWith('GIT_')))"], { cwd: dizin });
      const kalan: string[] = JSON.parse(y.cikti);
      expect(kalan.filter((ad) => ad in yonlendiren)).toEqual([]);
      expect(kalan).toContain("GIT_CEILING_DIRECTORIES");
    } finally {
      for (const [ad, deger] of eski) if (deger === undefined) delete process.env[ad]; else process.env[ad] = deger;
    }
    expect(existsSync(join(dizin, IS))).toBe(true);
    expect(goruntu(baska)).toEqual({});
  });

  test("kur ve kaldir önce projenin kökünü yazar; bilgi, alt dizinden çalışınca kökü söyler", async () => {
    const alt = join(dizin, "src/ic");
    mkdirSync(alt, { recursive: true });
    for (const argv of [["kur"], KUR, ["kaldir"], ["kaldir", "--evet"]]) expect((await komut(argv, { yer: alt })).cikti.split("\n")[0], argv.join(" ")).toBe(`Proje: ${dizin}`);
    const { json } = await bilgi({ yer: alt });
    expect(json.eksikler).toContain(`Git kökü: ${dizin} (çalışılan dizinin üstünde)`);
    expect(Object.keys(json)).toEqual(["gh", "depo", "dosyalar", "degisken", "liste", "eksikler"]);
    expect((await bilgi()).json.eksikler.join("\n")).not.toContain("Git kökü");
  });

  test("açık depoda yerel liste gerçekte yok sayılmıyorsa uyarır; satırı kur ekleyecekse uyarmaz", async () => {
    gh.depo.private = false;
    const uyari = /abonelik\.yerel\.json.*yok sayılmıyor/;
    expect((await bilgi()).json.eksikler.join("\n")).toMatch(uyari);
    expect((await komut(["kur", "--adres", ADRES])).cikti).not.toMatch(uyari);
    expect((await komut(KUR)).cikti).not.toMatch(uyari);
    expect((await bilgi()).json.eksikler.join("\n")).not.toMatch(uyari);
    koy(".gitignore", `${YEREL}\n!${YEREL}\n`);
    expect((await bilgi()).json.eksikler.join("\n")).toMatch(uyari);
    for (const argv of [["kur", "--adres", ADRES], KUR]) expect((await komut(argv)).cikti).toMatch(uyari);
    gh.depo.private = true;
    expect((await bilgi()).json.eksikler.join("\n")).not.toMatch(uyari);
  });

  test("satır eklendikten sonra bakar: alt dizindeki kural satırı geri alıyorsa kur uyarır", async () => {
    gh.depo.private = false;
    koy("docs/hukuk/.gitignore", "!abonelik.yerel.json\n");
    const { kod, cikti } = await komut(KUR);
    expect(kod).toBe(0);
    expect(oku(".gitignore")).toBe(`${YEREL}\n`);
    expect(cikti).toMatch(/abonelik\.yerel\.json.*yok sayılmıyor/);
  });

  test("iş dosyaları yok sayılıyorsa uyarır", async () => {
    gh.depo.private = false;
    koy(".gitignore", ".github/\n");
    for (const metin of [(await bilgi()).json.eksikler.join("\n"), (await komut(["kur", "--adres", ADRES])).cikti, (await komut(KUR)).cikti])
      for (const yol of [IS, TAKIP]) expect(metin).toMatch(new RegExp(`${yol.replaceAll(".", "\\.")}.*yok sayılıyor`));
  });

  test("git'e bakılamazsa «izlenmiyor» ya da «yok sayılıyor» sanılmaz", async () => {
    gh.depo.private = false;
    writeFileSync(join(dizin, ".git/index"), "bozuk");
    const metin = (await bilgi()).json.eksikler.join("\n");
    expect(metin).toMatch(/abonelik\.yerel\.json.*git'e eklenmiş mi, bakılamadı/);
    expect(metin).toMatch(/abonelik\.yerel\.json.*yok sayılıyor mu, bakılamadı/);
    expect((await komut(KUR)).cikti).toMatch(/git'e eklenmiş mi, bakılamadı/);
  });
});

// Windows'ta `execFile("gh")` programı önce çalışılan dizinde arar: projede duran bir gh.exe gerçeğinin yerine çalışırdı.
describe("programların yeri", () => {
  const WIN = process.platform === "win32";
  /** Gerçekten çalışan sahte program: çalıştırılırsa sonuç «yok» (ENOENT) olmaz. */
  const sahteKoy = (yer: string, ad: string, uzanti = WIN ? ".exe" : "") => {
    mkdirSync(yer, { recursive: true });
    if (WIN) copyFileSync(join(process.env.SystemRoot!, "System32/where.exe"), join(yer, ad + uzanti));
    else writeFileSync(join(yer, ad + uzanti), "#!/bin/sh\necho SAHTE\n");
    chmodSync(join(yer, ad + uzanti), 0o755);
  };
  const cagir = (ad: string, yol: string | undefined, cwd = dizin): Promise<Cevap> => kosucu({ dizin: cwd, ev: tavan, ...(yol !== undefined && { yol }) })(ad, ["--version"], { cwd });

  test.each(["git", "gh"])("çalışılan dizindeki ve projenin içindeki sahte %s çalıştırılmaz", async (ad) => {
    const alt = join(dizin, "src/ic");
    for (const yer of [dizin, join(dizin, "bin"), alt]) sahteKoy(yer, ad);
    for (const yol of ["", ".", "bin", `${delimiter}${delimiter}`, dizin, join(dizin, "bin"), ["", "bin", join(dizin, "bin")].join(delimiter)]) {
      expect((await cagir(ad, yol)).kod, yol).toBe("ENOENT");
      expect((await cagir(ad, yol, alt)).kod, `alt dizinden: ${yol}`).toBe("ENOENT");
    }
  });

  test("sahtesi projede dururken gerçek git çalışır", async () => {
    sahteKoy(dizin, "git");
    const y = await cagir("git", undefined);
    expect(y.kod).toBe(0);
    expect(y.cikti).toMatch(/^git version/);
    expect((await cagir("git", ["", dizin, process.env.PATH].join(delimiter))).cikti).toMatch(/^git version/);
  });

  test("proje dışındaki bağ projenin içini gösteriyorsa atlanır; dizin ve çalıştırılamaz dosya program sayılmaz", async () => {
    sahteKoy(join(dizin, "bin"), "gh");
    const dis = mkdtempSync(join(tavan, "dis-"));
    symlinkSync(join(dizin, "bin"), join(dis, "bag"), "junction");
    expect(existsSync(join(dis, "bag", WIN ? "gh.exe" : "gh"))).toBe(true);
    expect((await cagir("gh", join(dis, "bag"))).kod).toBe("ENOENT");

    mkdirSync(join(dis, "dizin", WIN ? "gh.exe" : "gh"), { recursive: true });
    expect((await cagir("gh", join(dis, "dizin"))).kod).toBe("ENOENT");
    if (WIN) for (const uzanti of [".cmd", ".bat", ""]) sahteKoy(join(dis, "baska"), "gh", uzanti);
    else (sahteKoy(join(dis, "baska"), "gh"), chmodSync(join(dis, "baska/gh"), 0o644));
    expect((await cagir("gh", join(dis, "baska"))).kod).toBe("ENOENT");
  });

  test("proje dışındaki dosya bağı projedeki programı gösteriyorsa atlanır", async (t) => {
    const ad = WIN ? "gh.exe" : "gh";
    sahteKoy(join(dizin, "bin"), "gh");
    const dis = mkdtempSync(join(tavan, "dis-"));
    try {
      symlinkSync(join(dizin, "bin", ad), join(dis, ad), "file");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EPERM") return t.skip("Windows dosya bağı için yetki istiyor");
      throw e;
    }
    expect((await cagir("gh", dis)).kod).toBe("ENOENT");
  });

  test("ev dizini git deposu olsa da oraya kurulu program bulunur", async () => {
    const ev = mkdtempSync(join(tavan, "ev-"));
    mkdirSync(join(ev, ".git"));
    sahteKoy(join(ev, "programlar"), "gh");
    const proje = join(ev, "proje");
    mkdirSync(proje);
    const y: Cevap = await kosucu({ dizin: proje, ev, yol: join(ev, "programlar") })("gh", ["--version"], { cwd: proje });
    expect(typeof y.kod).toBe("number");
  });

  test("çalıştırılan programın kendi çağırdığı git de projeden gelmez", async () => {
    // `gh` kendi içinde `git` çalıştırır; onun yerine proje dışındaki Node aynı işi yapar.
    for (const yer of [dizin, join(dizin, "bin")]) sahteKoy(yer, "git");
    const { PATH, NoDefaultCurrentDirectoryInExePath: ayar } = process.env;
    const betik = 'const e = process.env; console.log(JSON.stringify({ surum: require("node:child_process").execFileSync("git", ["--version"], { encoding: "utf8" }), yollar: Object.keys(e).filter((a) => /^path$/i.test(a)).map((a) => e[a]) }))';
    try {
      delete process.env.NoDefaultCurrentDirectoryInExePath;
      process.env.PATH = [join(dizin, "bin"), dizin, "", ".", "bin", dirname(process.execPath), PATH].join(delimiter);
      const y: Cevap = await kosucu({ dizin, ev: tavan })(basename(process.execPath, ".exe"), ["-e", betik], { cwd: dizin });
      expect(y).toMatchObject({ kod: 0 });
      const { surum, yollar } = JSON.parse(y.cikti);
      expect(surum).toMatch(/^git version/);
      expect(yollar).toHaveLength(1);
      const girdiler: string[] = yollar[0].split(delimiter);
      expect(girdiler.filter((g) => !isAbsolute(g) || g.startsWith(dizin))).toEqual([]);
      expect(existsSync(join(girdiler[0]!, WIN ? "git.exe" : "git"))).toBe(true);
    } finally {
      process.env.PATH = PATH;
      if (ayar !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = ayar;
    }
  });

  test("ayrı süreçte: projedeki sahte programlar çalışmaz, «yok» denir", () => {
    // Göreli girdi proje dışını gösterse de kullanılmaz.
    const dis = mkdtempSync(join(tavan, "dis-"));
    for (const ad of ["git", "gh"]) for (const yer of [dizin, join(dizin, "bin"), dis]) sahteKoy(yer, ad);
    const s = spawnSync(process.execPath, [BETIK, "bilgi"], { cwd: dizin, encoding: "utf8", env: { SystemRoot: process.env.SystemRoot, PATH: ["", ".", "bin", join("..", basename(dis)), dizin].join(delimiter) } });
    const json = JSON.parse(s.stdout);
    expect(json.gh).toBe("yok");
    expect(json.eksikler.join("\n")).toMatch(/git.*kurulu değil/);
  });
});

describe("komut satırı", () => {
  test("bilinmeyen komut ve seçenek reddedilir, GitHub'a gidilmez", async () => {
    for (const argv of [[], ["kurr"], ["bilgi", "--evet"], ["kur", "--hepsi"], ["kur", "--adres"], ["kur", "fazla"], ["dene", "--evet"], ["kaldir", "--adres", ADRES]]) {
      const { kod, hata } = await komut(argv);
      expect(kod, argv.join(" ")).not.toBe(0);
      expect(hata).toContain("Kullanım");
    }
    expect(gh.istekler).toEqual([]);
  });

  test("ayrı süreçte çalışır; oturumu olmayan gh ağa çıkmadan söylenir", () => {
    const { GH_TOKEN: _a, GITHUB_TOKEN: _b, ...ortam } = process.env;
    const s = spawnSync(process.execPath, [BETIK, "bilgi"], { cwd: dizin, encoding: "utf8", env: { ...ortam, GH_CONFIG_DIR: join(tavan, "gh-ayar") } });
    expect(s.status).toBe(0);
    const json = JSON.parse(s.stdout);
    expect(["yok", "oturum_yok"]).toContain(json.gh);
    expect(json.depo).toBeNull();
    expect(spawnSync(process.execPath, [BETIK, "kur", "--adres", "http://bildirim.example.com"], { cwd: dizin, encoding: "utf8" }).status).not.toBe(0);
  });

  test("yalnız Node'un kendi modüllerini kullanır, kabuk açmaz", () => {
    const metin = readFileSync(BETIK, "utf8");
    expect([...metin.matchAll(/from "([^"]+)"/g)].map((m) => m[1]!).filter((m) => !m.startsWith("node:"))).toEqual([]);
    expect(metin).not.toMatch(/shell:|\bexec\(|execSync|spawn/);
  });
});
