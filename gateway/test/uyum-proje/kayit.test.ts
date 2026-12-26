// Karar kaydının okuyucusu (`tools/uyum-proje/kayit.mjs`), şeması (`karar-kaydi.schema.json`) ve belgesi (`docs/karar-kaydi.md`). Düz Node, ağ yok; örnekler uydurmadır.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, describe, expect, test } from "vitest";
import { parse as yamlOku } from "yaml";

import { dizinOku, kaydiOku, okunmayanlar } from "../../../tools/uyum-proje/kayit.mjs";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

type Json = any;
const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ORNEKLER = join(KOK, "contract", "fixtures", "karar-kayitlari");
const metni = (yol: string): string => readFileSync(yol, "utf-8");
const adlar = (klasor: string): string[] => readdirSync(join(ORNEKLER, klasor)).sort();
const ustBolum = (metin: string): string => /^---\n([\s\S]*?)\n---\n/.exec(metin.replace(/\r\n/g, "\n"))![1]!;

const takvimGunu = (s: string): boolean => {
  const t = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
};
const sema = JSON.parse(metni(join(KOK, "contract", "schemas", "karar-kaydi.schema.json"))) as Json;
const semaKabul = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true, unicodeRegExp: true, formats: { date: takvimGunu } }).compile(sema);

const KAYIT = {
  no: "0003",
  tarih: "2027-01-12",
  varsayim: { yurt_disi_aktarim: false },
  kurallar: [{ kimlik: "kvkk.yurt_disi_aktarim.genel_sistem", surum: 6 }],
  katalog: "f299c404bf2e",
};
const yaz = (kayit: Record<string, unknown>): string => `---\n${Object.entries(kayit).map(([a, d]) => `${a}: ${JSON.stringify(d)}`).join("\n")}\n---\nSeçilen yol: Örnek.\n`;
const oku = (metin: string, ad = "0003-hata-izleme.md") => kaydiOku(metin, ad);
/** Okunamayan kaydın nedeni; okunursa test düşer. */
const neden = (metin: string, ad?: string): string => {
  const s = oku(metin, ad);
  if (s.tamam) throw new Error(`okundu: ${metin}`);
  return s.neden;
};

describe("kaydiOku", () => {
  test("bes_gecerli_kayit_okunur", () => {
    expect(adlar("gecerli")).toHaveLength(5);
    for (const ad of adlar("gecerli")) {
      const s = kaydiOku(metni(join(ORNEKLER, "gecerli", ad)), ad);
      expect(s, ad).toMatchObject({ tamam: true });
      if (s.tamam) expect(Object.keys(s.kayit)).toEqual(["no", "tarih", "varsayim", "kurallar", "katalog"]); // dosyadaki sıradan bağımsız
    }
    expect(oku(metni(join(ORNEKLER, "gecerli", "0003-hata-izleme.md")))).toEqual({ tamam: true, kayit: KAYIT });
  });

  test("gecerli_kayitlar_yaml_olarak_da_ayni", () => {
    for (const ad of adlar("gecerli")) {
      const metin = metni(join(ORNEKLER, "gecerli", ad));
      expect(kaydiOku(metin, ad), ad).toEqual({ tamam: true, kayit: yamlOku(ustBolum(metin)) });
    }
  });

  test("yasak_soz_aramasi_calisir", () => {
    expect(uyumYasakSozBul("Tarama TEMİZ geçti, sorun yok; değişmedi. Uygundur.").sort()).toEqual(["değişmedi", "geçti", "sorun yok", "temiz", "uygundur"]);
    expect(uyumYasakSozBul("Adın geçtiği satır; vazgeçti.")).toEqual([]);
  });

  test("gecersiz_kayitlar_ayri_nedenle_reddedilir", () => {
    const nedenler = Object.fromEntries(adlar("gecersiz").map((ad) => [ad, neden(metni(join(ORNEKLER, "gecersiz", ad)), ad)]));
    expect(nedenler).toEqual({
      "0001-surum-metin.md": "kurallar: surum 1 ya da daha büyük bir tam sayı olmalı",
      "0002-kimlik-desen-disi.md": "kurallar: kimlik kural kimliği biçiminde değil (örnek: kvkk.imha.sebeplerin_ortadan_kalkmasi)",
      "0003-ust-bolum-yok.md": "üst bölüm yok ya da kapanmıyor: dosya --- satırıyla başlar, alanlardan sonra ikinci bir --- satırı gelir",
      "0004-json-bozuk.md": "varsayim: değer tek satırda yazılmış JSON olmalı",
      "0005-no-uyusmuyor.md": "no, dosya adının başındaki numarayla aynı değil",
    });
    for (const n of Object.values(nedenler)) expect(uyumYasakSozBul(n), n).toEqual([]);
  });

  test("ust_bolumun_bicimi: satır sonu, BOM ve boş satır kaydı bozmaz; açık kalan, yinelenen ya da biçimsiz satır bozar", () => {
    const metin = yaz(KAYIT);
    const tamam = { tamam: true, kayit: KAYIT };
    for (const m of [metin.replace(/\n/g, "\r\n"), `\uFEFF${metin}`, metin.replace("\ntarih", "\n\ntarih"), metin.replace("---\nSeçilen", "---  \nSeçilen"), metin.trimEnd()]) expect(oku(m)).toEqual(tamam);
    expect(neden(metin.replace("---\nSeçilen", "Seçilen"))).toMatch(/^üst bölüm yok/);
    expect(neden(`\n${metin}`)).toMatch(/^üst bölüm yok/);
    expect(neden("")).toMatch(/^üst bölüm yok/);
    for (const satir of ["# açıklama", "no", 'no:"0003"', '  no: "0003"', "- 1"]) expect(neden(metin.replace("\ntarih", `\n${satir}\ntarih`)), satir).toMatch(/^üst bölümde okunamayan satır/);
    expect(neden(metin.replace("\ntarih", '\nno: "0003"\ntarih'))).toBe("no: birden çok kez yazılmış");
    expect(neden(metin.replace("\ntarih", '\nek: "x"\ntarih'))).toBe("ek: bilinmeyen alan (alanlar: no, tarih, varsayim, kurallar, katalog)");
    expect(neden(metin.replace("[{", "[\n{"))).toMatch(/^kurallar: değer tek satırda/); // çok satırlı JSON okunmaz
  });

  test("yinelenen_anahtar_reddedilir: JSON sonuncuyu alırdı", () => {
    const metin = yaz(KAYIT);
    expect(neden(metin.replace('"yurt_disi_aktarim":false', '"yurt_disi_aktarim":false,"yurt_disi_aktarim":true'))).toBe("varsayim: bir anahtar birden çok kez yazılmış");
    expect(neden(metin.replace('"surum":6', '"surum":6, "surum" : 7'))).toBe("kurallar: bir anahtar birden çok kez yazılmış");
    // aynı ad iki ayrı kayıtta ya da metin değerinin içinde yinelenme değildir
    const iki = { ...KAYIT, varsayim: { a: 'x": 1, "a": 2', b: ["a", "b"] }, kurallar: [KAYIT.kurallar[0]!, { kimlik: "kvkk.test.iki", surum: 1 }] };
    expect(oku(yaz(iki))).toEqual({ tamam: true, kayit: iki });
  });

  test("yinelenen_dizi_degeri_reddedilir: uyum_kontrol de reddeder", () => {
    expect(neden(yaz({ ...KAYIT, varsayim: { sunucu_ulkeleri: ["TR", "TR"] } }))).toBe("varsayim: dizide aynı değer birden çok kez yazılmış");
  });

  test("bir_dosyada_bir_kayit: ikinci kayıt sessizce atlanmaz", () => {
    const metin = yaz(KAYIT);
    expect(neden(metin + yaz({ ...KAYIT, no: "0004" }))).toBe("dosyada ikinci bir kayıt var: bir dosyada bir kayıt durur");
    expect(oku(`${metin}\n\`\`\`\nno: "0004"\n\`\`\`\n`).tamam).toBe(true); // kod bloğundaki örnek kayıt değildir
  });

  test("govdedeki_belge_numarasi_ikinci_kayit_degil: yalnız dört haneli numara kayıt başıdır", () => {
    for (const satir of ['no: "12/2027"', 'no: "2027/15"', 'no: "20271"', 'no: "2027" sayılı yazı']) expect(oku(`${yaz(KAYIT)}${satir}\n`), satir).toEqual({ tamam: true, kayit: KAYIT });
    for (const satir of ['no: "0004"', 'no:   "0004"  ', "no: '0004'"]) expect(neden(`${yaz(KAYIT)}${satir}\n`), satir).toMatch(/^dosyada ikinci bir kayıt var/);
  });

  test("dosya_yolu_verilebilir_ve_numara_butun_olarak_karsilastirilir", () => {
    const metin = yaz(KAYIT);
    for (const ad of ["docs/hukuk/0003-hata-izleme.md", "docs\\hukuk\\0003.md"]) expect(oku(metin, ad).tamam, ad).toBe(true);
    for (const ad of ["00031-x.md", "3-x.md", "hata-izleme.md", "0003/0004-x.md"]) expect(neden(metin, ad), ad).toMatch(/^no, dosya adının/);
  });

  test("sema_ve_okuyucu_ayni_karari_verir", () => {
    const { no: _no, ...nosuz } = KAYIT;
    const kural = (k: unknown): Record<string, unknown> => ({ ...KAYIT, kurallar: [k] });
    const varsayim = (v: unknown): Record<string, unknown> => ({ ...KAYIT, varsayim: v });
    const kimlik = KAYIT.kurallar[0]!.kimlik;
    const gecerli: Record<string, unknown>[] = [
      KAYIT,
      { ...KAYIT, kurallar: [] },
      kural({ kimlik: `a.${"b".repeat(198)}`, surum: 1 }),
      varsayim({}),
      varsayim({ a: true, b: 0, c: -1.5, d: "", e: "bilinmiyor", f: [], g: ["TR", "DE"], alan_9: 1 }),
      varsayim({ a: ["TR", "tr"], b: ["TR", "TR "], c: ["é", "e\u0301"] }), // harf, boşluk ve bileşim farkı yinelenme değildir
      { ...KAYIT, tarih: "2028-02-29" },
    ];
    const gecersiz: Record<string, unknown>[] = [
      nosuz,
      { ...KAYIT, ek: 1 },
      { ...KAYIT, no: 3 },
      { ...KAYIT, no: "003" },
      { ...KAYIT, no: "0003 " },
      { ...KAYIT, no: "\u0660\u0660\u0660\u0663" }, // ASCII olmayan rakamlar
      { ...KAYIT, tarih: "12.01.2027" },
      { ...KAYIT, tarih: "2027-02-30" },
      { ...KAYIT, tarih: "2027-02-29" },
      { ...KAYIT, tarih: null },
      { ...KAYIT, katalog: "f299c404bf2" },
      { ...KAYIT, katalog: "F299C404BF2E" },
      { ...KAYIT, katalog: 299404 },
      { ...KAYIT, kurallar: null },
      { ...KAYIT, kurallar: { kimlik, surum: 6 } },
      kural(null),
      kural(kimlik),
      kural([kimlik, 6]),
      kural({ kimlik }),
      kural({ surum: 6 }),
      kural({ kimlik, surum: 6, ad: "x" }),
      kural({ kimlik, surum: 0 }),
      kural({ kimlik, surum: 1.5 }),
      kural({ kimlik, surum: true }),
      kural({ kimlik: "kvkk", surum: 6 }),
      kural({ kimlik: `${kimlik}\n`, surum: 6 }),
      kural({ kimlik: 7, surum: 6 }),
      kural({ kimlik: `a.${"b".repeat(199)}`, surum: 1 }), // uyum_kontrol'ün kimlikler sınırı 200
      varsayim(null),
      varsayim([]),
      varsayim("yurt_disi_aktarim"),
      varsayim({ a: null }),
      varsayim({ a: { b: 1 } }),
      varsayim({ a: [1] }),
      varsayim({ a: ["TR", "TR"] }),
      varsayim({ a: ["TR", "DE", "TR"] }),
      varsayim({ "Yurt dışı": false }),
      varsayim({ _a: 1 }),
      varsayim({ "9a": 1 }),
    ];
    for (const [liste, beklenen] of [[gecerli, true], [gecersiz, false]] as const) {
      for (const o of liste) {
        expect(semaKabul(o), `şema: ${JSON.stringify(o)}`).toBe(beklenen);
        const s = oku(yaz(o), `${String(o.no).trim()}-x.md`);
        expect(s.tamam, `okuyucu: ${JSON.stringify(o)}`).toBe(beklenen);
        if (s.tamam) expect(s.kayit).toEqual(o);
      }
    }
    // JSON'da yazılabilen ama sayı olmayan büyüklük
    expect(oku(yaz(varsayim({ a: 1 })).replace('"a":1', '"a":1e999')).tamam).toBe(false);
    for (const ad of adlar("gecerli")) expect(semaKabul(yamlOku(ustBolum(metni(join(ORNEKLER, "gecerli", ad))))), ad).toBe(true);
  });
});

describe("dizinOku", () => {
  const dizinler: string[] = [];
  const dizin = (dosyalar: Record<string, string>): string => {
    const yol = mkdtempSync(join(tmpdir(), "karar-kaydi-"));
    dizinler.push(yol);
    for (const [ad, metin] of Object.entries(dosyalar)) writeFileSync(join(yol, ad), metin);
    return yol;
  };
  afterEach(() => {
    for (const yol of dizinler.splice(0)) rmSync(yol, { recursive: true, force: true });
  });

  test("kayitlar_sirali_profil_ve_okunamayan_adiyla", () => {
    const d = dizin({
      "0010-son.md": yaz({ ...KAYIT, no: "0010" }),
      "0003-hata.md": yaz(KAYIT),
      "0004-bozuk.md": yaz({ ...KAYIT, no: "0004", katalog: "x" }),
      "hata-izleme.md": yaz(KAYIT), // numarasız ad: kayıt gibi yazılmış, sessizce atlanmaz
      "README.md": "# Hukuk kayıtları\n",
      "notlar.txt": "x",
      "profil.json": `\uFEFF${JSON.stringify({ kisisel_veri: true })}`,
    });
    mkdirSync(join(d, "0005-dizin.md"));
    const s = dizinOku(d);
    expect(s.kayitlar.map((k) => k.no)).toEqual(["0003", "0010"]);
    expect(s.profil).toEqual({ kisisel_veri: true });
    expect(s.okunamayan).toEqual([
      { dosya: "0004-bozuk.md", neden: "katalog: 12 haneli katalog sürümü olmalı (yanıttaki katalog_surumu)" },
      { dosya: "0005-dizin.md", neden: "dosya okunamadı" },
      { dosya: "hata-izleme.md", neden: "no, dosya adının başındaki numarayla aynı değil" },
    ]);
  });

  test("ayni_numarali_iki_kayit_sessiz_kalmaz: iki dosyanın da adı söylenir", () => {
    const s = dizinOku(dizin({ "0003-a.md": yaz(KAYIT), "0003-b.md": yaz({ ...KAYIT, varsayim: { yurt_disi_aktarim: true } }), "0004-c.md": yaz({ ...KAYIT, no: "0004" }) }));
    expect(s.kayitlar.map((k) => [k.no, k.varsayim])).toEqual([["0003", { yurt_disi_aktarim: false }], ["0004", { yurt_disi_aktarim: false }]]);
    expect(s.okunamayan).toEqual([{ dosya: "0003-b.md", neden: "0003 numarası 0003-a.md dosyasında da var: birine yeni numara verin" }]);
  });

  test("alt_dizin_okunmaz: yerine yenisi yazılan kayıt eski/ altında kalır, bulgu üretmez", () => {
    const d = dizin({ "0007-yeni.md": yaz({ ...KAYIT, no: "0007" }) });
    mkdirSync(join(d, "eski"));
    writeFileSync(join(d, "eski", "0003-hata.md"), yaz(KAYIT));
    writeFileSync(join(d, "eski", "0004-bozuk.md"), "---\n");
    writeFileSync(join(d, "eski", "profil.json"), "{");
    expect(dizinOku(d)).toEqual({ kayitlar: [{ ...KAYIT, no: "0007" }], okunamayan: [], profil: null });
  });

  test("kayit_gibi_yazilmis_dosya_atlanmaz: adı ya da başı farklı olsa da bildirilir; sıradan dosya kayıt sayılmaz", () => {
    const metin = yaz(KAYIT);
    const s = dizinOku(dizin({
      "0003-x.markdown": metin,
      "0004-x.md.txt": yaz({ ...KAYIT, no: "0004" }),
      "0005-bozuk.markdown": "# Karar\n",
      "bosluklu.md": `\n${metin}`,
      "karar.md": `# Karar\n${metin}`,
      "README.md": `# Hukuk kayıtları\n\nÖrnek:\n\n\`\`\`\n${metin}\`\`\`\n`,
      "0008-sozlesme.txt": "Sunucu sözleşmesi",
      "0009-ek.pdf": "%PDF",
    }));
    expect(s.kayitlar.map((k) => k.no)).toEqual(["0003", "0004"]);
    expect(s.okunamayan.map((o) => o.dosya)).toEqual(["0005-bozuk.markdown", "bosluklu.md", "karar.md"]);
  });

  test("belge_numarasi_tasiyan_siradan_dosya_kayit_sayilmaz: yalnız dört haneli numara kayıt işaretidir", () => {
    const s = dizinOku(dizin({
      "README.md": "# Hukuk kayıtları\n\nno: 2027/15\n",
      "yazisma.txt": 'Gelen yazı\r\nno: "12/2027"\r\nno: 20271\r\n',
      "not.md": "Gelen yazı\nno: 2027 sayılı\n",
      "karar.md": `# Karar\r\n${yaz(KAYIT).replace(/\n/g, "\r\n")}`, // kayıt gibi yazılmış: atlanmaz
      "tirnaksiz.txt": "Karar\nno: 0004\n",
      "tek-tirnak.txt": "Karar\nno: '0004'\n",
    }));
    expect(s.kayitlar).toEqual([]);
    expect(s.okunamayan.map((o) => o.dosya)).toEqual(["karar.md", "tek-tirnak.txt", "tirnaksiz.txt"]);
  });

  test("utf8_olmayan_dosya_bozuk_harfle_okunmaz", () => {
    const d = dizin({ "README.md": "x" });
    const metin = yaz({ ...KAYIT, varsayim: { not: "ılık" } });
    writeFileSync(join(d, "0003-ansi.md"), Buffer.from(metin.replace("ılık", "\u00fdl\u00fdk"), "latin1")); // windows-1254: ı = 0xFD
    writeFileSync(join(d, "0004-utf16.md"), Buffer.from(`\uFEFF${metin}`, "utf16le"));
    writeFileSync(join(d, "utf16.md"), Buffer.from(`\uFEFF${metin}`, "utf16le"));
    writeFileSync(join(d, "notlar.md"), Buffer.from("\u00fdl\u00fdk", "latin1"));
    writeFileSync(join(d, "profil.json"), Buffer.from(`\uFEFF{"kisisel_veri": true}`, "utf16le"));
    const neden = "dosya UTF-8 değil";
    expect(dizinOku(d)).toEqual({ kayitlar: [], okunamayan: ["0003-ansi.md", "0004-utf16.md", "profil.json", "utf16.md"].map((dosya) => ({ dosya, neden })), profil: null });
  });

  test("okunmayanlar: alt dizinler, içinde kayıt olup olmadığı ve kayıt adına benzeyen dosyalar", () => {
    const d = dizin({
      "0001-a.md": yaz({ ...KAYIT, no: "0001" }),
      "0002-b.mdx": "x",
      "0003-ek.pdf": "%PDF",
      "0004-not.txt": "Sunucu sözleşmesi",
      "0005-kayit.txt": yaz({ ...KAYIT, no: "0005" }),
      "2027-plani.pdf": "x",
      "20271-x.pdf": "x",
      "README.md": "x",
      "ek.pdf": "x",
    });
    for (const ad of ["eski", "2027/ocak", "ekler", "bos", "0006-dizin.md"]) mkdirSync(join(d, ad), { recursive: true });
    writeFileSync(join(d, "eski", "eski-bicim.txt"), "Karar\nno: 0001\n");
    writeFileSync(join(d, "2027", "ocak", "0007-c.md"), yaz({ ...KAYIT, no: "0007" }));
    writeFileSync(join(d, "ekler", "README.md"), "# Ekler\n\nno: 2027/15\n");
    writeFileSync(join(d, "ekler", "0008-ek.pdf"), "x");
    writeFileSync(join(d, "ekler", "2026-01-sunucu.md"), "# Sunucu sözleşmesi özeti\n"); // üst dizinde kayıt sayılırdı; alt dizinde yalnız «no:» satırı ölçüttür
    writeFileSync(join(d, "ekler", "yedek.md"), "---\ntitle: Yedek\n---\n");
    writeFileSync(join(d, "ekler", "bicim.md"), `Örnek:\n\n\`\`\`\n${yaz(KAYIT)}\`\`\`\n`);
    expect(okunmayanlar(d)).toEqual({
      dizinler: [{ ad: "2027", kayitVar: true }, { ad: "bos", kayitVar: false }, { ad: "ekler", kayitVar: false }, { ad: "eski", kayitVar: true }],
      dosyalar: ["0002-b.mdx", "0003-ek.pdf", "0004-not.txt", "2027-plani.pdf"],
    });
    expect(dizinOku(d).okunamayan.map((o) => o.dosya)).toEqual(["0006-dizin.md"]); // orada bildirilen burada yinelenmez
    expect(okunmayanlar(join(d, "yok"))).toEqual({ dizinler: [], dosyalar: [] });
  });

  test("acilamayan_sessiz_kalmaz: alt dizindeki kopuk bağ kayıt var sayılır, üst dizindekinin adı yazılır", () => {
    const d = dizin({});
    mkdirSync(join(d, "2027", "ocak"), { recursive: true });
    mkdirSync(join(d, "ekler"));
    symlinkSync(join(d, "yok"), join(d, "2027", "ocak", "kopuk.md"), "junction");
    symlinkSync(join(d, "yok"), join(d, "ekler", "kopuk.pdf"), "junction"); // uzantısı kayıt olamaz: açılmaz
    symlinkSync(join(d, "yok"), join(d, "0002-kopuk.pdf"), "junction");
    symlinkSync(join(d, "yok"), join(d, "0003-kopuk.md"), "junction");
    expect(okunmayanlar(d)).toEqual({ dizinler: [{ ad: "2027", kayitVar: true }, { ad: "ekler", kayitVar: false }], dosyalar: ["0002-kopuk.pdf"] });
    expect(dizinOku(d).okunamayan).toEqual([{ dosya: "0003-kopuk.md", neden: "dosya okunamadı" }]);
  });

  test("profil_yoksa_null_bozuksa_okunamayanlarda", () => {
    expect(dizinOku(dizin({}))).toEqual({ kayitlar: [], okunamayan: [], profil: null });
    for (const metin of ["{", "[]", "null", '"x"']) {
      expect(dizinOku(dizin({ "profil.json": metin })), metin).toEqual({ kayitlar: [], okunamayan: [{ dosya: "profil.json", neden: "profil.json bir JSON nesnesi olmalı" }], profil: null });
    }
    expect(dizinOku(dizin({ "profil.json": '{"kisisel_veri": false, "kisisel_veri": true}' }))).toEqual({ kayitlar: [], okunamayan: [{ dosya: "profil.json", neden: "bir anahtar birden çok kez yazılmış" }], profil: null });
  });

  test("dizin_yoksa_sessiz_kalmaz", () => {
    const yol = join(dizin({}), "yok");
    expect(dizinOku(yol)).toEqual({ kayitlar: [], okunamayan: [{ dosya: yol, neden: "dizin okunamadı" }], profil: null });
  });

  test("ornek_dizin_eksiksiz_okunur", () => {
    const s = dizinOku(join(ORNEKLER, "gecerli"));
    expect(s.kayitlar).toHaveLength(5);
    expect(s.okunamayan).toEqual([]);
    expect(dizinOku(join(ORNEKLER, "gecersiz")).okunamayan).toHaveLength(5);
  });
});

describe("docs/karar-kaydi.md", () => {
  const belge = metni(join(KOK, "docs", "karar-kaydi.md"));

  test("belgedeki_ornek_okunur_ve_belge_kisadir", () => {
    const ornek = /```\n(---\n[\s\S]*?)```/.exec(belge)![1]!;
    expect(oku(ornek)).toEqual({ tamam: true, kayit: KAYIT });
    expect(belge.trimEnd().split("\n").length).toBeLessThanOrEqual(80);
    for (const alan of sema.required) expect(belge, alan).toContain(`\`${alan}\``);
    for (const parca of ["profil.json", "herkese açık", "görev"]) expect(belge, parca).toContain(parca);
  });

  test("belge_uyarinin_nasil_kapanacagini_soyler: yerine yenisi yazılan kayıt taşınır, karar aynıysa sürüm güncellenir", () => {
    expect(belge).toContain("Yerine yenisi yazılan kayıt `docs/hukuk/eski/` altına taşınır; betik orayı okumaz.");
    expect(belge).toContain("Kural ya da varsayım değişti ama karar aynı kaldıysa aynı kayıtta `surum`, `varsayim`, `katalog` ve `tarih` güncellenir.");
    expect(belge).toContain("`eski/` altındakiler dâhil son numaranın bir fazlası"); // taşınan kaydın numarası yeniden verilmesin
    for (const parca of ["Bir dosyada bir kayıt", "UTF-8", "olmayan için `yok`, bilinmeyen için `bilinmiyor`", "`alanlar` süzgeci olmadan"]) expect(belge, parca).toContain(parca);
  });
});
