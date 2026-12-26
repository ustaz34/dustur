// Konu sözlüğü (konu araması, Görev 4): denetim (scripts/konu/sozluk-denetimi.mjs) ve eşleme (src/konu-sozlugu.ts) elle kurulmuş küçük verilerle sınanır. Kanun metni CI'da yoktur: girişlerin metne uyduğunu yerelde
// `npm run konu-sozlugu` denetler; burada YAML ile JSON'un eş olduğu ve arama terimlerinin güncelliği sınanır.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

import { SORGU_DURAK_SOZCUKLERI, ftsSorgusu, normalMetin } from "../src/arsiv/normal";
import { SOZLUK_MADDE_AZAMI, sozlukEslestir, type KonuSozlugu } from "../src/konu-sozlugu";
import uretilenJson from "../src/uretilen/konu-sozlugu.json";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const YAML_YOLU = join(GATEWAY, "..", "sozluk", "konu-sozlugu.yaml");
const INCELEME_YOLU = join(GATEWAY, "..", "sozluk", "konu-sozlugu.inceleme.md");
const betik = (...yol: string[]): Promise<any> => import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", ...yol)).href);
const { TOHUM } = await betik("kural-dogrula", "tohum.mjs");
const { ESKI_SERI, GENEL_SOZCUKLER, denetle, sozlukTerimleri } = await betik("konu", "sozluk-denetimi.mjs");
const uretilen = uretilenJson as unknown as KonuSozlugu;
const yamlMetni = readFileSync(YAML_YOLU, "utf-8").replace(/\r\n/gu, "\n");
const yamlOzeti = createHash("sha256").update(yamlMetni, "utf-8").digest("hex");

const sozcukleri = (soz: string): string[] => normalMetin(soz).split(" ").filter((s) => !(SORGU_DURAK_SOZCUKLERI as readonly string[]).includes(s));
const terimleri = (sozcuk: string): string[] => [...new Set(ftsSorgusu(sozcuk).ifade!.split(" OR "))];

describe("denetle_yakalar", () => {
  const kanun = (no: string, maddeler: Record<string, string>) => ({ no, ad: `${no} SAYILI KANUN`, maddeler: new Map(Object.entries(maddeler)) });
  const kanunlar = new Map([
    ["1", kanun("6098", { "344": "II. Belirlenmesi\nMADDE 344 – Tarafların kira  bedelinin\nbelirlenmesine ilişkin anlaşmaları …", "179_b": "MADDE 179/B – İhtiyaç hâlinde …", "12": "MADDE 12 – (Mülga: 1/1/2020-7000/1 md.)", ek_2: "EK MADDE 2 – Geçici iş ilişkisi …" })],
    ["2", kanun("2004", { "62": "Süresi ve şekli:\nMadde 62 – İtiraz etmek istiyen borçlu, itirazını, ödeme emrinin tebliği tarihinden …" })],
    ["3", kanun("657", { "28": "Madde 28 – Memurlar ticaret yapamazlar." })],
    ["4", kanun("657", { "28": "Madde 28 – Harita …" })],
  ]);
  const basliklar = { "1": { b: { "344": "Kira bedeli / Belirlenmesi" }, y: ["12"] }, "2": { b: { "62": "Gasbın önlenmesi" } }, "3": { b: { "28": "Konut kirası" } }, "4": { b: {} } };
  const saglam = { sozler: ["kira tespit"], maddeler: [{ adres: "tr://kanun/6098/m344", kanit: "KİRA bedelinin belirlenmesi" }], inceleme: "taslak" };
  const giris = (degisen: object) => ({ ...saglam, ...degisen });
  const madde = (degisen: object) => giris({ maddeler: [degisen] });
  const hatalar = (...girisler: object[]): string[] => denetle(girisler, kanunlar, basliklar);

  test("sağlam girişte hata yoktur: güncel seri, önekli ve harfli madde, 1960 öncesi, ortak numara", () => {
    expect(hatalar(saglam)).toEqual([]);
    expect(hatalar(giris({ haric: ["vergi", "kiraz"] }))).toEqual([]);
    expect(hatalar(giris({ yalin: true }))).toEqual([]);
    expect(hatalar(giris({ sozler: ["kiracının hakları"], haric: ["hakim"] }))).toEqual([]); // `hakim`in kısa kökü `hak`tır; arama onu kullanmaz
    expect(
      hatalar({
        sozler: ["ödeme emrine itiraz", "gasp"], // `gasp` yalnız girişin kendi kanununun başlığında geçiyor
        maddeler: [
          { kanun: "2004", madde: "62", kanit: "itirazını, ödeme emrinin" },
          { adres: "tr://kanun/6098/m179-b", kanit: "ihtiyaç" },
          { adres: "tr://kanun/6098/ek-m2", kanit: "geçici iş" },
          { adres: "tr://kanun/657/m28", mevzuat_id: "3", kanit: "ticaret" },
        ],
        inceleme: "ajan_incelemeli",
      }),
    ).toEqual([]);
    expect([...ESKI_SERI].sort()).toEqual(["2004", "5846", "6183", "7201"]);
  });

  test.each<[string, object[], string]>([
    ["kanun tohumda yok", [madde({ adres: "tr://kanun/9999/m1", kanit: "x" })], "«kira tespit» 9999/1: kanun tohumda yok"],
    ["madde tohumda yok", [madde({ adres: "tr://kanun/6098/m345", kanit: "x" })], "«kira tespit» 6098/345: madde tohumda yok"],
    ["ortak numarada kimlik yok", [madde({ adres: "tr://kanun/657/m28", kanit: "ticaret" })], "«kira tespit» 657/28: bu numarayı iki kanun taşıyor, `mevzuat_id` gerekli (3, 4)"],
    ["kimlik o numaranın değil", [madde({ adres: "tr://kanun/6098/m344", mevzuat_id: "3", kanit: "belirlenmesi" })], "«kira tespit» 6098/344: `mevzuat_id` 3 bu numaranın değil (1)"],
    ["1960 öncesi kanunun adresi yazılmış", [madde({ adres: "tr://kanun/2004/m62", kanit: "ödeme emrinin" })], "«kira tespit» 2004/62: 1960 öncesi kanunun adresi yoktur, `kanun` ve `madde` yazılır"],
    ["güncel kanun adressiz yazılmış", [madde({ kanun: "6098", madde: "344", kanit: "belirlenmesi" })], "«kira tespit» 6098/344: güncel kanun `adres` ile yazılır"],
    ["madde hükmü kalmamış", [madde({ adres: "tr://kanun/6098/m12", kanit: "Mülga" })], "«kira tespit» 6098/12: maddenin hükmü kalmamış"],
    ["kanıt o maddenin metninde yok", [madde({ adres: "tr://kanun/6098/m344", kanit: "kira artışı" })], "«kira tespit» 6098/344: kanıt madde metninde yok: «kira artışı»"],
    ["kanıt aynı kanunun başka maddesinde", [madde({ adres: "tr://kanun/6098/m344", kanit: "ihtiyaç" })], "«kira tespit» 6098/344: kanıt madde metninde yok: «ihtiyaç»"], // söz 179/B'de geçiyor
    ["tek sözcüklü söz başka kanunun başlığında, kökü başka çekimiyle", [giris({ sozler: ["kira"] })], "«kira»: tek sözcüklü söz başka kanunun başlığında geçiyor: 657/28 «Konut kirası»"],
    ["tek sözcüklü söz başka kanunun başlığında", [giris({ sozler: ["gasp"] })], "«gasp»: tek sözcüklü söz başka kanunun başlığında geçiyor: 2004/62 «Gasbın önlenmesi»"],
    ["aynı söz iki girişte", [saglam, giris({ sozler: ["Kira  Tespit"] })], "«Kira  Tespit»: söz iki kez yazılmış"],
    ["aynı söz, sırası değişik, bir girişte", [giris({ sozler: ["davadan feragat", "feragat davadan"] })], "«feragat davadan»: söz iki kez yazılmış"],
    ["bilinmeyen alan", [giris({ not: "x" })], "«kira tespit»: bilinmeyen alan: not"],
    ["maddede bilinmeyen alan", [madde({ adres: "tr://kanun/6098/m344", kanit: "belirlenmesi", gorus: "x" })], "«kira tespit» 6098/344: bilinmeyen alan: gorus"],
    ["inceleme iki değerin dışında", [giris({ inceleme: "hukukcu_onayli" })], "«kira tespit»: `inceleme` taslak ya da ajan_incelemeli olmalı: hukukcu_onayli"],
    ["söz yok", [giris({ sozler: [] })], "1. giriş: `sozler` boş"],
    ["madde yok", [giris({ maddeler: [] })], "«kira tespit»: `maddeler` boş"],
    ["kanıt yok", [madde({ adres: "tr://kanun/6098/m344" })], "«kira tespit» 6098/344: `kanit` boş"],
    ["adres fıkrayı gösteriyor", [madde({ adres: "tr://kanun/6098/m344/f1", kanit: "belirlenmesi" })], "«kira tespit»: madde adresi okunamıyor: tr://kanun/6098/m344/f1"],
    ["adres okunamıyor", [madde({ adres: "tr://kanun/6098", kanit: "x" })], "«kira tespit»: madde adresi okunamıyor: tr://kanun/6098"],
    ["adres ile kanun birlikte", [madde({ adres: "tr://kanun/6098/m344", kanun: "6098", madde: "344", kanit: "belirlenmesi" })], "«kira tespit»: ya `adres` ya da `kanun` ile `madde` yazılır"],
    ["yalin true değil", [giris({ yalin: false })], "«kira tespit»: `yalin` yalnız true olur: false"],
    ["yalin ile haric birlikte", [giris({ yalin: true, haric: ["vergi"] })], "«kira tespit»: `yalin` girişte `haric` gereksizdir"],
    ["haric boş", [giris({ haric: [] })], "«kira tespit»: `haric` boş"],
    ["haric liste değil", [giris({ haric: "vergi" })], "«kira tespit»: `haric` boş"],
    ["haric iki sözcüklü", [giris({ haric: ["vergi", "kamu alacağı"] })], "«kira tespit»: `haric` tek sözcük olmalı: «kamu alacağı»"],
    ["haric durak sözcük", [giris({ haric: ["ve"] })], "«kira tespit»: `haric` tek sözcük olmalı: «ve»"],
    ["haric iki kez", [giris({ haric: ["vergi", "Vergi"] })], "«kira tespit»: `haric` iki kez yazılmış: «Vergi»"],
    ["haric girişin kendi sözünde, başka çekimiyle", [giris({ sozler: ["kira artış", "kira tespiti"], haric: ["vergi", "tespit"] })], "«kira artış»: `haric` girişin kendi sözünü susturur: «tespit» («kira tespiti»)"],
    ["haric girişin kendi sözünde, kısa köklü sözcük", [giris({ sozler: ["mola hakkı"], haric: ["mola"] })], "«mola hakkı»: `haric` girişin kendi sözünü susturur: «mola» («mola hakkı»)"],
  ])("%s", (_ad, girisler, ileti) => {
    expect(hatalar(...girisler)).toEqual([ileti]);
  });
});

describe("eslesme", () => {
  const m = (madde_no: string, kanun = "6098", id = "103273") => ({ kimlik: `bedesten_mevzuat:${id}`, kanun, madde_no, tr_uri: `tr://kanun/${kanun}/m${madde_no}` });
  const girisler = [
    { sozler: ["kira tespit"], maddeler: [m("344"), m("345")] },
    { sozler: ["kira artış", "kira zammı"], maddeler: [m("344")] },
    { sozler: ["ihtiyaç nedeniyle tahliye"], maddeler: [m("350")] },
    { sozler: ["mobbing"], maddeler: [m("417")] },
    { sozler: ["kiralık işçi"], maddeler: [m("7", "4857", "102925")] },
    { sozler: ["sınır dışı edilme"], maddeler: [m("54", "6458", "103000")] },
    { sozler: ["bilirkişilik sınırlandırıcılığı"], maddeler: [m("3", "6754", "103001")] },
    { sozler: ["davadan feragat"], maddeler: [m("307", "6100", "103103")] },
    { sozler: ["vergi levhası"], maddeler: [m("344", "213", "103002")] },
    { sozler: ["izale-i şuyu"], maddeler: [m("698", "4721", "103249")] },
    { sozler: ["sanayii destekleme"], maddeler: [m("12", "3238", "103003")] },
    { sozler: ["temsil ve ilzam"], maddeler: ["1", "2", "3", "4", "5", "6"].map((no) => m(no)) },
  ];
  const sozluk: KonuSozlugu = { kaynak: { yaml_sha256: "", tohum_sha256: "" }, girisler, terimler: Object.fromEntries(girisler.flatMap((g) => g.sozler).flatMap(sozcukleri).map((s) => [s, terimleri(s)])) };
  const bul = (ifade: string): string[] => sozlukEslestir(ifade, sozluk).map((x) => x.madde_no);

  test("sözün bütün sözcükleri sorguda geçiyorsa tutar; çekimli yazım da tutar", () => {
    expect(sozlukEslestir("kira tespit davası", sozluk)).toEqual([{ soz: "kira tespit", ...m("344") }, { soz: "kira tespit", ...m("345") }]);
    expect(bul("kiranın tespiti")).toEqual(["344", "345"]);
    expect(bul("konut kirası tespiti")).toEqual(["344", "345"]); // `kirası`nın kökü `kira` değildir: yalnız `normal` terimiyle tutar
    expect(bul("mobbing nedeniyle fesih")).toEqual(["417"]);
    expect(bul("feragatin davadan sonuçları")).toEqual(["307"]);
    for (const ifade of ["kira", "tespit davası", "kiraz tespit", ""]) expect(bul(ifade), ifade).toEqual([]);
  });

  test("ikiz_unlulu_iyelik: `şuyuu`, `şuyu`nun iyelikli yazımıdır", () => {
    for (const ifade of ["izale-i şuyu", "izale-i şuyuu", "İzale-i Şuyuu davası", "IZALE-I ŞUYUU"]) expect(bul(ifade), ifade).toEqual(["698"]);
    expect(bul("sanayii destekleme fonu")).toEqual(["12"]); // sözün kendi yazımı da ikiz ünlülü olabilir
    for (const ifade of ["izale-i şuyuul", "izale-ii şuyu", "izale-i şuyuuu"]) expect(bul(ifade), ifade).toEqual([]); // yalnız sözcük sonunda bir kez; kısa belirteç (`ii`) sayıdır
  });

  // M-7
  test("sözlük bir kez hazırlanır: ikinci aramada sözler yeniden okunmaz", () => {
    let okunan = 0;
    const izlenen: KonuSozlugu = {
      ...sozluk,
      get girisler() {
        okunan++;
        return sozluk.girisler;
      },
    };
    for (const ifade of ["kira tespit", "mobbing", "kira tespit"]) sozlukEslestir(ifade, izlenen);
    expect(okunan).toBe(1);
    expect(sozlukEslestir("kira tespit", izlenen)).toEqual(sozlukEslestir("kira tespit", sozluk));
  });

  test("durak sözcük aranmaz; en çok 5 madde yazılır", () => {
    expect(SOZLUK_MADDE_AZAMI).toBe(5);
    expect(bul("ilzam ve temsil yetkisi")).toEqual(["1", "2", "3", "4", "5"]);
    expect(bul("temsil ilzam")).toEqual(["1", "2", "3", "4", "5"]);
  });

  test("en çok sözcüklü söz kazanır; eşitlikte dosya sırasıyla hepsi, her madde bir kez", () => {
    expect(bul("kira tespit davası, ihtiyaç nedeniyle tahliye")).toEqual(["350"]);
    expect(bul("mobbing kira tespit")).toEqual(["344", "345"]);
    expect(sozlukEslestir("kira artış tespit zammı", sozluk).map((x) => [x.soz, x.madde_no])).toEqual([["kira tespit", "344"], ["kira tespit", "345"]]);
    expect(bul("davadan feragat, kira zammı")).toEqual(["344", "307"]);
    expect(sozlukEslestir("kira zammı, vergi levhası", sozluk).map((x) => [x.kanun, x.madde_no])).toEqual([["6098", "344"], ["213", "344"]]); // aynı numara, başka kanun
  });

  describe("haric_sozcuk_gecerse_giris_tutmaz", () => {
    const rejimli = [
      { sozler: ["davaya cevap süresi", "cevap dilekçesi süresi"], haric: ["idari", "Hâkim"], maddeler: [m("127", "6100")] },
      { sozler: ["idari davaya cevap süresi"], maddeler: [m("16", "2577")] },
      { sozler: ["cevap süresi"], maddeler: [m("1")] },
    ];
    const s: KonuSozlugu = { kaynak: { yaml_sha256: "", tohum_sha256: "" }, girisler: rejimli, terimler: sozlukTerimleri(rejimli) };
    const ver = (ifade: string): string[] => sozlukEslestir(ifade, s).map((x) => x.madde_no);

    test("girişin hiçbir sözü tutmaz; başka giriş, kısa sözlü de olsa, tutar", () => {
      expect(ver("davaya cevap süresi")).toEqual(["127"]);
      expect(ver("idari cevap dilekçesi süresi")).toEqual(["1"]);
      expect(ver("idari davaya cevap süresi")).toEqual(["16"]);
      expect(ver("hakimin davaya cevap süresi")).toEqual(["1"]);
      expect(ver("HAKIMIN DAVAYA CEVAP SÜRESI")).toEqual(["1"]);
    });

    test("tek sözcüklü söz gibi aranır: kısa kökü başka sözcüğe değmez", () => {
      expect(terimleri("hakim")).toContain('kok:"hak"');
      expect(ver("hakkında dava açılanın davaya cevap süresi, hakları")).toEqual(["127"]);
    });
  });

  describe("yalin_giris_bilinmeyen_sozcukte_susar", () => {
    const yalinli = [
      { sozler: ["davaya cevap süresi", "boşanma davasına cevap süresi", "davaya cevap dilekçesi verme süresi"], yalin: true as const, maddeler: [m("127", "6100")] },
      { sozler: ["davaya cevap süresi kaç iş günü"], yalin: true as const, maddeler: [m("317", "6100")] },
      { sozler: ["tüketici davasına cevap süresi"], maddeler: [m("73", "6502")] },
      { sozler: ["temyize cevap süresi"], maddeler: [m("366", "6100")] },
      { sozler: ["cevap süresi"], maddeler: [m("1")] },
    ];
    const genel = ["süre", "kaç", "gün", "gündür", "nedir", "mahkeme"];
    const s: KonuSozlugu = { kaynak: { yaml_sha256: "", tohum_sha256: "" }, genel, girisler: yalinli, terimler: sozlukTerimleri(yalinli, genel) };
    const ver = (ifade: string, sozluk = s): string[] => sozlukEslestir(ifade, sozluk).map((x) => x.madde_no);

    test("sözün, girişin öbür sözlerinin, genel soru ve durak sözcükleri bilinir", () => {
      for (const ifade of ["davaya cevap süresi", "davaya cevap süresi kaç gündür", "mahkemede davaya cevap için süre nedir", "boşanmada davaya cevap süresi", "DAVAYA CEVAP SÜRESI NEDIR", "BOŞANMA İLE DAVAYA CEVAP SÜRESİ"]) expect(ver(ifade), ifade).toEqual(["127"]);
    });

    test("bilinmeyen tek sözcükte sözlük susar: daha kısa söz de yazılmaz", () => {
      for (const ifade of ["turizm davasına cevap süresi", "davaya cevap süresi kaç gün turizm", "TURIZM DAVASINA CEVAP SÜRESI", "davaya cevap süresi 30 gün"]) expect(ver(ifade), ifade).toEqual([]);
      expect(ver("turizmde cevap süresi")).toEqual(["1"]); // yalın söz geçmiyor
    });

    test("uzun ya da eşit uzunlukta başka söz yine yazılır", () => {
      expect(ver("tüketici davasına cevap süresi")).toEqual(["73"]);
      expect(ver("davaya cevap süresi, temyize cevap süresi")).toEqual(["366"]);
      for (const ifade of ["tüketici davasına cevap dilekçesi verme süresi", "tüketici davasına cevap süresi kaç iş günü"]) expect(ver(ifade), ifade).toEqual(["73"]); // ölçü, susan girişlerin geçen en kısa sözüdür
      expect(ver("davaya cevap süresi kaç iş günü")).toEqual(["317"]);
    });

    test("genel sözcük listesi olmayan sözlükte yalnız durak sözcükleri bilinir", () => {
      const { genel: _, ...listesiz } = s;
      expect(ver("davaya ve cevap süresi", listesiz)).toEqual(["127"]);
      expect(ver("davaya cevap süresi kaç gün", listesiz)).toEqual([]);
    });
  });

  test("buyuk_harfli_konu_iki_okunusuyla_tutar", () => {
    for (const ifade of ["KIRA TESPIT DAVASI", "KİRA TESPİT DAVASI", "Kira Tespit"]) expect(bul(ifade), ifade).toEqual(["344", "345"]);
    expect(bul("KIRA ARTIŞ ORANI")).toEqual(["344"]);
    expect(bul("KİRA ARTIŞ ORANI")).toEqual(["344"]);
  });

  test("i_yazilamamissa_her_i_iki_okunur: aynı sözcükte ve aynı sorguda ikisi birden geçer", () => {
    for (const ifade of ["KIRALIK IŞÇI", "KIRALIK IŞÇININ", "Kiralık Işçi", "KIRALIĞIN IŞÇISI"]) expect(bul(ifade), ifade).toEqual(["7"]);
    expect(bul("KIRASININ TESPITI, IHTIYAÇTAN")).toEqual(["344", "345"]);
    expect(bul("SINIRDAKI DIŞI EDILMESI")).toEqual(["54"]); // `sınırdaki`: düz `ı` ya da düz `i` okunuşu köke inmez
  });

  test("yalnız I belirsizdir: küçük harfle ya da İ ile yazılmışsa ayrım sürer", () => {
    expect(bul("sinir dişi edilme")).toEqual([]);
    expect(bul("IRMAK sinir dişi edilme")).toEqual([]); // yalnız `IRMAK`ın `I`sı belirsiz
    expect(bul("IRMAK kıra tespit")).toEqual([]);
    expect(bul("KİRA TESPIT")).toEqual([]); // `İ` yazabilen `I` ile `ı` demiştir
    expect(bul("KIRAZ TESPIT")).toEqual([]);
  });

  test("çok I'lı sözcük yalnız düz ı ve düz i ile okunur", () => {
    expect(bul("BILIRKIŞILIĞININ SINIRLANDIRICILIĞI")).toEqual(["3"]);
    const basla = performance.now();
    expect(bul("I".repeat(20) + " KIRA TESPITI")).toEqual(["344", "345"]);
    expect(performance.now() - basla).toBeLessThan(1000);
  });
});

describe("kisa_kok_tek_sozde_aranmaz: tek sözcüklü sözü başka sözcük doğrulamaz", () => {
  const tekler = ["gabin", "mola", "kapora", "yediemin", "taşeron", "darp", "aval", "mobbing"];
  const girisler = tekler.map((soz) => ({ sozler: [soz], maddeler: [{ kimlik: "", kanun: "", madde_no: soz, tr_uri: null }] }));
  const sozluk: KonuSozlugu = { kaynak: { yaml_sha256: "", tohum_sha256: "" }, girisler, terimler: sozlukTerimleri(girisler) };
  const bul = (ifade: string): string[] => sozlukEslestir(ifade, sozluk).map((x) => x.madde_no);

  test.each(["GAP bölge kalkınma idaresi", "gap", "molla", "mol", "kaporta hasarı"])("%s hiçbir sözü tutmaz", (ifade) => {
    expect(bul(ifade)).toEqual([]);
  });

  test.each([
    ["gabin", "gabin GABİN gabini gabine gabinde gabinden gabinin gabinler gabinlerin gabinle"],
    ["mola", "mola MOLA molası molayı molaya molada moladan molanın molalar molaların molayla"],
    ["kapora", "kapora kaporayı kaporanın kaporası kaporalar"],
    ["yediemin", "yediemin YEDIEMIN yediemini yediemine yedieminin yedieminde yedieminden yedieminler yedieminle"],
    ["taşeron", "taşeron taşeronun taşeronlar taşeronla"],
    ["darp", "darp darbı darbın darptan"], // sözcükten kısa olmayan kök (`darbı`) kalır
    ["aval", "aval avali avale avalin avaller"],
    ["mobbing", "mobbing mobbingi mobbingin mobbingden"],
  ])("%s kendisiyle ve çekimleriyle tutar", (soz, bicimler) => {
    for (const bicim of bicimler.split(" ")) expect(bul(bicim), bicim).toEqual([soz]);
  });

  test("çok sözcüklü sözün terimleri aramanınkilerdir; sözcük tek başına da sözse kısa kökü yazılmaz", () => {
    const cok = sozlukTerimleri([{ sozler: ["mola hakkı", "borcun nakli"] }]);
    expect(Object.keys(cok)).toEqual(["borcun", "hakkı", "mola", "nakli"]);
    for (const s of Object.keys(cok)) expect(cok[s], s).toEqual(terimleri(s));
    expect(cok["mola"]).toContain('kok:"mol"');
    expect(sozlukTerimleri([{ sozler: ["mola hakkı"] }, { sozler: ["mola"] }])["mola"]).not.toContain('kok:"mol"');
  });
});

describe("üretilen dosya", () => {
  const yaml = parse(yamlMetni) as { sozler: string[]; haric?: string[]; yalin?: true; maddeler: { adres?: string; kanun?: string; madde?: string }[]; inceleme: string }[];
  const yeri = (m: { adres?: string; kanun?: string; madde?: string }): string => m.adres?.replace("tr://kanun/", "") ?? `${m.kanun}/${m.madde}`;
  /** YAML'ın bütün girişleri, okunmamışlar da onaylanmış gibi: sözlerin birbirini nasıl geçtiği onaydan önce de sınanır. */
  const tumu: KonuSozlugu = {
    kaynak: { yaml_sha256: "", tohum_sha256: "" },
    terimler: sozlukTerimleri(yaml, GENEL_SOZCUKLER),
    genel: GENEL_SOZCUKLER,
    girisler: yaml.map((g) => ({ ...g, maddeler: g.maddeler.map((m) => ({ kimlik: "", kanun: "", madde_no: yeri(m), tr_uri: null })) })),
  };
  const tumuBul = (ifade: string): string[] => sozlukEslestir(ifade, tumu).map((x) => x.madde_no);

  // Süre, itiraz, dava açma, zamanaşımı ve ceza soruları: söz sorguda dağınık geçince başka rejimin maddesi verilmez.
  test.each<[string, string[]]>([
    ["idari davaya cevap süresi", ["2577/m16"]],
    ["idare mahkemesinde davaya cevap süresi", ["2577/m16"]],
    ["Danıştay'da açılan davaya cevap süresi", ["2577/m16"]],
    ["vergi davasına cevap dilekçesi süresi", ["2577/m16"]],
    ["istinafa cevap dilekçesi süresi", ["6100/m347"]],
    ["temyize cevap dilekçesi süresi", ["6100/m366", "6100/m347"]],
    ["iş davasına cevap süresi", ["6100/m317", "7036/m7"]],
    ["iş davasında istinafa cevap süresi", ["6100/m347"]],
    ["tüketici mahkemesinde davaya cevap süresi", ["6100/m317", "6502/m73"]],
    ["basit yargılamada cevap dilekçesi süresi", ["6100/m317"]],
    ["ceza hukukunda temyiz süresi", ["5271/m291"]],
    ["idare hukukunda temyiz süresi", ["2577/m46"]],
    ["vergi hukukunda temyiz süresi", ["2577/m46"]],
    ["vergi ödeme emrine itiraz", ["6183/58"]],
    ["kamu alacağı için ödeme emrine itiraz süresi", ["6183/58"]],
    ["SGK prim borcu ödeme emrine itiraz süresi", ["6183/58", "5510/m88"]],
    ["kambiyo senedine dayalı ödeme emrine itiraz süresi", ["2004/168", "2004/169", "2004/170"]],
    ["iflas yoluyla takipte ödeme emrine itiraz", ["2004/155", "2004/172"]],
    ["ipoteğin paraya çevrilmesinde ödeme emrine itiraz", ["2004/147", "2004/150"]],
    ["kira alacağı için ödeme emrine itiraz süresi", ["2004/269", "2004/62"]],
    ["ayıplı malda ihbar süresi", ["6502/m8", "6102/m23", "6098/m223"]], // rejim yazılmamış: üçü de
    ["ticari satışta ayıp ihbar süresi", ["6102/m23", "6098/m223"]],
    ["eser sözleşmesinde ayıp ihbarı süresi", ["6098/m474", "6098/m477"]],
    ["iş kazası ihbar süresi", ["5510/m13", "6331/m14"]],
    ["SGK idari para cezasına itiraz süresi", ["5510/m102"]],
    ["çevre idari para cezasına itiraz süresi", ["2872/m25"]],
    ["gümrük idari para cezasına itiraz", ["4458/m242"]],
    ["KVKK idari para cezasına itiraz", ["6698/m18"]],
    ["dernek genel kurul kararının iptali davası süresi", ["4721/m83"]],
    ["kooperatif genel kurul kararının iptali davası açma süresi", ["1163/m53"]],
    ["site genel kurul kararının iptali davası", ["634/m33"]],
    ["vergi dairesinin açtığı tasarrufun iptali davası", ["6183/24"]],
    ["vergi dairesi haciz ihbarnamesine itiraz süresi", ["6183/79"]],
    ["ilamlı takipte on yıllık zamanaşımı", ["2004/39"]],
    ["SGK prim alacağında on yıllık zamanaşımı", ["5510/m93"]],
    ["haksız fiilde on yıllık zamanaşımı", ["6098/m72"]],
    ["iş kazasında on yıllık zamanaşımı", ["6098/m146", "6098/m417"]],
    ["ivedi yargılamada davaya cevap süresi", ["2577/m20-a"]],
    ["idari davada dosyanın işlemden kaldırılması", ["2577/m6", "2577/m26"]],
    ["kadastro öncesi nedene dayalı tapu iptal ve tescil davası süresi", ["3402/m12"]],
    ["alt işveren muvazaa tespitine itiraz süresi", ["4857/m3", "4857/m2"]],
    ["uyuşturucu madde etkisinde araç kullanma cezası", ["2918/m48", "5237/m179"]],
    ["kaçak yapı cezası", ["3194/m42", "5237/m184"]],
    ["tüzel kişilerin cezai sorumluluğunun şartları", ["5237/m20", "5237/m60"]],
  ])("rejimin_kendi_maddesi: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  // Aynı kanunun komşu maddesi: süre, itiraz, dava ve zamanaşımı ayrı maddedeyse o gelir; yalın söz kendi maddesinde kalır.
  test.each<[string, string[]]>([
    ["takipsizlik kararı", ["5271/m172"]],
    ["takipsizlik kararına itiraz süresi", ["5271/m173"]],
    ["takipsizliğe itiraz", ["5271/m173"]],
    ["kovuşturmaya yer olmadığına dair karara itiraz", ["5271/m173"]],
    ["uzaklaştırma kararı", ["6284/m5"]],
    ["uzaklaştırma kararına itiraz süresi", ["6284/m9"]],
    ["önleyici tedbir kararına itiraz", ["6284/m9"]],
    ["koruyucu tedbir kararına itiraz", ["6284/m9"]],
    ["sınır dışı edilme", ["6458/m54"]],
    ["deport", ["6458/m54"]],
    ["sınır dışı etme kararına itiraz süresi", ["6458/m53"]],
    ["sınır dışı edilme kararına dava açma süresi", ["6458/m53"]],
    ["sınır dışı edilmeye itiraz", ["6458/m53"]],
    ["deport kararına itiraz", ["6458/m53"]],
    ["deport kararının iptali davası", ["6458/m53"]],
    ["soybağının reddi davası açma süresi", ["4721/m289"]],
    ["babalık davası açma süresi", ["4721/m303"]],
    ["tenkis davası zamanaşımı", ["4721/m571"]],
    ["ölüme bağlı tasarrufun iptali davası açma süresi", ["4721/m559"]],
    ["tasarrufun iptali davası hak düşürücü süre", ["2004/284"]],
    ["vergi dairesinin tasarrufun iptali davası süresi", ["6183/26"]], // 2004 m. 284 başka rejimin süresidir
    ["kamu alacağında tasarrufun iptali davası zamanaşımı", ["6183/26"]],
    ["ikrah nedeniyle iptal süresi", ["6098/m39"]],
    ["esaslı hata iptal süresi", ["6098/m39"]],
    ["taahhüdü ihlal şikayet süresi", ["2004/347"]],
    ["ihbar tazminatı zamanaşımı", ["4857/ek-m3", "4857/gecici-m8"]],
    ["ihbar tazminatında on yıllık zamanaşımı", ["4857/ek-m3", "4857/gecici-m8"]],
    ["gazetecinin ihbar tazminatı zamanaşımı", ["4857/ek-m3", "4857/gecici-m8"]], // «hangi kanuna tabi olursa olsun»
    ["fazla mesai ücreti zamanaşımı", ["4857/m32"]],
    ["satılanda gizli ayıp zamanaşımı", ["6098/m231"]],
  ])("ayni_kanunun_komsu_maddesi: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  test.each<[string, string[]]>([
    ["davaya cevap süresi kaç iş günü", ["6100/m127", "6100/m317"]],
    ["davaya kaç iş günü içinde cevap verilir", ["6100/m127", "6100/m317"]],
    ["iş davasına cevap süresi", ["6100/m317", "7036/m7"]],
    ["iş davasına cevap süresi kaç gün", ["6100/m317", "7036/m7"]],
    ["iş davasına kaç gün içinde cevap verilir", ["6100/m317", "7036/m7"]],
    ["iş davasına cevap süresi kaç iş günü", ["6100/m127", "6100/m317"]], // sözcükler ilkiyle aynı: ikisi birlikte verilir
    ["idari davaya cevap süresi kaç iş günü", ["2577/m16"]],
    ["istinafa cevap süresi kaç iş günü", ["6100/m347"]],
    ["tüketici mahkemesinde davaya cevap süresi kaç iş günü", ["6100/m317", "6502/m73"]],
  ])("is_gunu_is_davasi_degildir: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  test.each([
    "idari davada istinafa cevap dilekçesi süresi", "kıdem tazminatında on yıllık zamanaşımı", "çocuk hakkında koruyucu tedbir kararına itiraz", "idari tasarrufun iptali davası süresi", "ceza davasında temyize cevap süresi", "kira davasına cevap süresi", "idari para cezası temyiz süresi", "tüketici ayıplı mal ihbar süresi", "sigorta hasar ihbar süresi",
    "acentelik sözleşmesi feshi ihbar süresi", "kira sözleşmesinin feshinde ihbar süresi", "gazeteci ihbar süresi", "rekabet kurulu idari para cezasına itiraz", "sendika genel kurul kararının iptali", "idari tasarrufun iptali davası",
    "trafik cezası temyiz süresi", "ihale iptali idari davasında temyiz süresi", "ihale davasına cevap süresi", "trafik kazasında on yıllık zamanaşımı", "işçi alacağında on yıllık zamanaşımı", "kira alacağında on yıllık zamanaşımı", "memur işe iade", "memura mobbing", "öğrenciye okuldan uzaklaştırma kararı", "hakim ve savcı görevden uzaklaştırma kararı", "cezai ehliyet şartları",
  ])("bilinmeyen_rejimde_susar: %s", (ifade) => {
    expect(tumuBul(ifade)).toEqual([]);
  });

  test.each<[string, string[]]>([
    ["davaya cevap süresi kaç gün", ["6100/m127"]],
    ["cevap dilekçesi süresinin uzatılması", ["6100/m127"]],
    ["ilamsız icrada ödeme emrine itiraz", ["2004/62"]],
    ["işçinin istifasında ihbar süresi", ["4857/m17"]],
    ["ihbar tazminatı gelir vergisi kesintisi", ["4857/m17"]],
    ["trafik idari para cezasına itiraz", ["5326/m27"]],
    ["anonim şirket genel kurul kararının iptali", ["6102/m445"]],
    ["cezai şart (ceza koşulu) indirimi", ["6098/m179", "6098/m180", "6098/m182"]],
    ["iş sözleşmesinde cezai şart", ["6098/m179", "6098/m180", "6098/m182"]],
    ["tüzel kişinin ödeyeceği cezai şart", ["6098/m179", "6098/m180", "6098/m182"]],
    ["hırsızlık suçundan çıkarılan işçinin ihbar tazminatı", ["4857/m17"]],
    ["taşeron işçisinin ihbar tazminatı", ["4857/m17"]],
    ["aile mahkemesi hakimi uzaklaştırma kararı süresi", ["6284/m5"]],
    ["kamu ihale hakediş alacağının temliki", ["6098/m183"]],
  ])("olagan_sorguyu_susturmaz: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  // Bağımsız okumanın sorguları (2026-12-24): açık uçlu rejimde doğru madde ya da hiçbiri.
  test.each<[string, string[]]>([
    ["idari para cezasına itiraz", ["5326/m27"]],
    ["trafik idari para cezasına itiraz", ["5326/m27"]],
    ["belediye encümeni idari para cezasına itiraz", []],
    ["sgk idari para cezasına itiraz", ["5510/m102"]],
    ["epdk idari para cezasına itiraz", []],
    ["spk idari para cezasına itiraz", []],
    ["maden idari para cezasına itiraz", []],
    ["yapı denetim idari para cezasına itiraz", []],
    ["idari para cezası ödeme emrine itiraz", []],
    ["davaya cevap süresi", ["6100/m127"]],
    ["boşanma davasına cevap süresi", ["6100/m127"]],
    ["tapu iptal davasına cevap süresi", []],
    ["tam yargı davasına cevap süresi", ["2577/m16"]],
    ["tam yargı davasına cevap kaç iş günü", []],
    ["davaya cevap kaç iş günü", ["6100/m127", "6100/m317"]],
    ["velayet davasına cevap süresi", []],
    ["idari temyiz süresi", ["2577/m46"]],
    ["bölge idare mahkemesi temyiz süresi", ["2577/m46"]],
    ["riskli alan kararı idari dava temyiz süresi", []],
    ["kpss idari dava temyiz süresi", []],
    ["idari davaya cevap süresi", ["2577/m16"]],
    ["turizm tahsis idari davaya cevap süresi", []],
    ["gizli ayıp zamanaşımı", ["6098/m231"]],
    ["araçta gizli ayıp zamanaşımı", []],
    ["ticari satışta gizli ayıp zamanaşımı", []],
    ["konutta gizli ayıp zamanaşımı", ["6098/m244", "6502/m12"]],
    ["evde gizli ayıp zamanaşımı", ["6098/m244", "6502/m12"]],
    ["satın aldığım dairede gizli ayıp zamanaşımı", []],
    ["yapıda gizli ayıp zamanaşımı", ["6098/m244", "6502/m12"]],
    ["taşınmaz satışında gizli ayıp zamanaşımı", ["6098/m244", "6502/m12"]],
    ["ayıplı mal ihbarı", ["6502/m8", "6102/m23", "6098/m223"]],
    ["ayıplı mal ihbar süresi", ["6502/m8", "6102/m23", "6098/m223"]],
    ["ticari satışta ayıp ihbarı", ["6102/m23", "6098/m223"]],
  ])("okuyanin_sorgusu: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  test.each<[string, string[]]>([
    ["vakıf taşınmazında kira artış oranı", ["6098/m344"]], // 6098 m. 339: kamunun kiralarına da aynı hükümler
    ["hazine taşınmazı kira tespit davası", ["6098/m344", "6098/m345"]],
    ["iş kazası geçiren işçinin ihbar tazminatı", ["4857/m17"]],
    ["ihbar süresi nasıl hesaplanır", ["4857/m17"]],
    ["davanın ihbarı süresi", []],
    ["franchise ihbar süresi", []],
    ["meslek hastalığı ihbar süresi", []],
    ["lise uzaklaştırma kararına itiraz", []],
    ["yurttan uzaklaştırma kararına itiraz", []],
    ["işten uzaklaştırma kararına itiraz", []],
    ["6284 uzaklaştırma kararına itiraz", ["6284/m9"]],
    ["kambiyo senedine dayalı icra takibinde ödeme emrine itiraz", ["2004/168", "2004/169", "2004/170"]],
    ["ivedi yargılamada savunma süresi", ["2577/m20-a"]],
    ["hukuk davasında temyiz süresi kaç gün", ["6100/m361"]],
    ["imar hukukunda temyiz süresi", []],
    ["hukuk davasında temyize cevap süresi", ["6100/m366", "6100/m347"]],
    ["belediyenin açtığı tasarrufun iptali davası süresi", []], // belediye alacağı 6183'e tabidir
    ["davaya cevap süresi kaç gündür", ["6100/m127"]],
    ["ecrimisil ödeme emrine itiraz", []],
    ["ödeme emrine itiraz dilekçesi örneği", ["2004/62"]],
    ["vekalet ücreti on yıllık zamanaşımı", []],
    ["toplu yapı genel kurul kararının iptali", []],
    ["limited şirket genel kurul kararının iptali davası", ["6102/m622", "6102/m445"]],
    ["tam yargı davasında istinafa cevap süresi", []],
    ["sınır dışı idari gözetim kararına itiraz", []],
    ["ceza davasında basit yargılama cevap süresi", []],
  ])("okuma_notu: %s", (ifade, beklenen) => {
    expect(tumuBul(ifade)).toEqual(beklenen);
  });

  test("yalin_giriste_bilinmeyen_sozcuk_susturur, genel soru sözcüğü değiştirmez", () => {
    const yalin = yaml.filter((g) => g.yalin);
    expect(yalin.length).toBeGreaterThanOrEqual(7);
    for (const soz of yalin.flatMap((g) => g.sozler)) {
      expect(tumuBul(`${soz} zırtapoz`), soz).toEqual([]);
      for (const g of GENEL_SOZCUKLER) expect(tumuBul(`${soz} ${g}`), `${soz} ${g}`).toEqual(tumuBul(soz));
    }
  });

  test("genel_sozcukler_kisa_ve_rejimsiz: en çok 30, durak değil, hiçbir girişin `haric`inde yok", () => {
    expect(GENEL_SOZCUKLER.length).toBeLessThanOrEqual(30);
    expect(GENEL_SOZCUKLER.flatMap(sozcukleri)).toEqual([...new Set(GENEL_SOZCUKLER)]);
    const haric = new Set(yaml.flatMap((g) => g.haric ?? []).flatMap(sozcukleri));
    expect(GENEL_SOZCUKLER.filter((s: string) => haric.has(s))).toEqual([]);
  });

  test("her_soz_yalin_halde_kendi_maddelerini_verir: ne `haric` ne uzun söz onu susturur", () => {
    for (const g of tumu.girisler) for (const soz of g.sozler) expect(tumuBul(soz), soz).toEqual(expect.arrayContaining(g.maddeler.map((m) => m.madde_no)));
  });

  test.each([
    ["görevden uzaklaştırma kararı", ["657/m137", "5393/m47"]],
    ["memurun açığa alınması", ["657/m137"]], // memur: belediye maddesi yazılmaz
    ["uzaklaştırma kararı", ["6284/m5"]],
    ["taksirle adam öldürme", ["5237/m85"]],
    ["kasten adam öldürme", ["5237/m81"]],
    ["ölüme bağlı tasarrufun iptali davası", ["4721/m557"]],
    ["tasarrufun iptali davası", ["2004/277"]],
    ["hapis cezasının infazının ertelenmesi", ["5275/m16", "5275/m17"]],
    ["hapis cezasının ertelenmesi", ["5237/m51"]],
  ])("uzun_soz_obur_konuyu_getirmez: %s", (ifade, beklenen) => {
    expect(sozlukEslestir(ifade, tumu).map((x) => x.madde_no)).toEqual(beklenen);
  });

  test.each([
    ["babalık izni", ["4857/ek-m2", "657/m104"]],
    ["süt izni", ["4857/m74", "657/m104"]],
    ["fazla mesai ücreti", ["4857/m41", "657/m178"]],
    ["engelli kotası", ["4857/m30", "657/m53"]],
    ["engelli işçi çalıştırma", ["4857/m30"]], // işçi: memur maddesi yazılmaz
    ["sıra cetveline itiraz", ["2004/142", "2004/235"]],
  ])("iki_rejim_birlikte: %s", (ifade, beklenen) => {
    expect(sozlukEslestir(ifade, tumu).map((x) => x.madde_no)).toEqual(beklenen);
  });

  test("yaml_ve_json_esli: JSON yalnız incelenmiş girişleri taşır, aynı sırayla", () => {
    expect(uretilen.kaynak).toEqual({ yaml_sha256: yamlOzeti, tohum_sha256: TOHUM.sha256 });
    expect(uretilen.girisler.map((g) => ({ ...g, maddeler: g.maddeler.map((m) => m.tr_uri ?? `${m.kanun}/${m.madde_no}`) }))).toEqual(
      yaml.filter((g) => g.inceleme === "ajan_incelemeli").map(({ inceleme, ...g }) => ({ ...g, maddeler: g.maddeler.map((m) => m.adres ?? `${m.kanun}/${m.madde}`) })),
    );
    for (const { kimlik } of uretilen.girisler.flatMap((g) => g.maddeler)) expect(kimlik).toMatch(/^bedesten_mevzuat:[0-9]+$/u);
  });

  test("i_siz_buyuk_harfle_butun_sozler: olağan yazımdaki maddeleri verir", () => {
    const sozler = uretilen.girisler.flatMap((g) => g.sozler);
    expect(sozler.length).toBeGreaterThan(200);
    for (const soz of sozler) expect(sozlukEslestir(soz.toLocaleUpperCase("tr").replaceAll("İ", "I")), soz).toEqual(sozlukEslestir(soz));
  });

  test.each(["izale-i şüyu", "izalei şüyu", "izaleişüyu", "izaleişuyu", "izale-i şuyuu", "izale-i şüyuu"])("izaleisuyu_her_yazimi: %s", (soz) => {
    const buyuk = soz.toLocaleUpperCase("tr");
    for (const ifade of [soz, `${soz} davası`, buyuk, buyuk.replaceAll("İ", "I")]) expect(sozlukEslestir(ifade).map((x) => x.tr_uri), ifade).toEqual(["tr://kanun/4721/m698", "tr://kanun/4721/m699"]);
  });

  test("terimler_guncel: kök kuralı değişirse dosya yeniden üretilir", () => {
    expect(uretilen.genel).toEqual(GENEL_SOZCUKLER);
    expect(Object.keys(uretilen.terimler).sort()).toEqual([...new Set([...uretilen.girisler.flatMap((g) => [...g.sozler, ...(g.haric ?? [])]).flatMap(sozcukleri), ...GENEL_SOZCUKLER])].sort());
    expect(uretilen.terimler).toEqual(sozlukTerimleri(uretilen.girisler, GENEL_SOZCUKLER));
  });

  test("inceleme_yaml_ile_esli: kayıt YAML'ın bu hâlini onaylar ve hukukçu onayı olmadığını yazar", () => {
    const kayit = readFileSync(INCELEME_YOLU, "utf-8").replace(/\r\n/gu, "\n");
    expect(kayit.match(/^## Karar: .*$/gmu)).toEqual(["## Karar: onay"]);
    expect(kayit.match(/^YAML-sha256: .*$/gmu)).toEqual([`YAML-sha256: ${yamlOzeti}`]);
    expect(kayit).toContain("Hukukçu onayı yoktur.");
    expect(yaml.filter((g) => g.inceleme !== "ajan_incelemeli").map((g) => g.sozler[0])).toEqual([]);
  });

  test("gercek_sozluk: okunmuş girişler tutar, okumada silinen ad tutmaz", () => {
    expect(sozlukEslestir("kira tespit davası")[0]).toMatchObject({ soz: "kira tespit", tr_uri: "tr://kanun/6098/m344" });
    expect(sozlukEslestir("ödeme emrine itiraz")).toMatchObject([{ kanun: "2004", madde_no: "62", tr_uri: null }]);
    for (const ifade of ["Patentin gaspı", "marka başvurusunda rüçhan hakkı", "devre mülk", "GAP bölge kalkınma idaresi", "kaporta hasarı"]) expect(sozlukEslestir(ifade), ifade).toEqual([]);
    expect(yaml).toHaveLength(168 - 6 + 5 + 36 + 15 + 6);
  });
});

test("tohum_yoksa_yazmaz: betik ağa çıkmaz, indirmez, hata verir", () => {
  const dizin = mkdtempSync(join(tmpdir(), "konu-sozlugu-"));
  try {
    const cikti = join(dizin, "cikti.json");
    const s = spawnSync(process.execPath, [join(GATEWAY, "scripts", "konu-sozlugu.mjs"), "--onbellek", dizin, "--cikti", cikti], { cwd: GATEWAY, encoding: "utf-8", timeout: 50_000 });
    expect(s.status).toBe(1);
    expect(s.stderr).toMatch(/tohum yok/u);
    expect(existsSync(cikti)).toBe(false);
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
}, 300_000);
