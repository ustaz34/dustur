// K1 araç sözleşmesi (Task 17 + birleştirme C): `tools/list` ile `contract/araclar.json` birebir aynı olmalı.
//
// `contract/araclar.json`, `scripts/araclar-sozlesme.mjs` ile üretilir (gerçek `McpServer` + gerçek MCP istemcisi: bellek içi taşıma). Bu test sözleşmeyi
// betikten BAĞIMSIZ okur: kapının araç kaydını (`araclariKaydet`) kendisi bir `McpServer`a kaydeder, `tools/list`i istemciyle ister ve dosyayla
// karşılaştırır; betiğin kendisi (`--kontrol`, `--cikti`, belirlilik) alt süreç olarak sınanır. Canlı HTTP `tools/list` karşılaştırması
// `araclar.workers.test.ts`'tedir (Workers çalışma zamanı, gerçek OAuth/McpAgent yolu). Ağ yok.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterAll, describe, expect, test } from "vitest";

import { araclariKaydet } from "../src/araclar";
import { atiflariAyiklaDetay } from "../src/atif-ayikla";
import type { Env } from "../src/env";
import { KAPSAM_YILI, YAYIM_GECIKMESI_GUN } from "../src/kunye-dogrula";
import { manifestler } from "../src/manifestler";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOZLESME = join(GATEWAY, "..", "contract", "araclar.json");
const BETIK = join(GATEWAY, "scripts", "araclar-sozlesme.mjs");

// Alt süreç testleri (manifest-uretimi.test.ts ile aynı gerekçe): betik her çalışmada esbuild ile kaynağı paketler (~1 sn; yüklü makinede onlarca kat yavaşlar).
const ALT_SUREC_TEST_ZAMAN_ASIMI_MS = 120_000;
const ALT_SUREC_ZAMAN_ASIMI_MS = 100_000;

type Json = any;

const ARAC_ADLARI = [
  "aym_ara",
  "aym_getir",
  "ceza_tutari",
  "hesapla",
  "ictihat_ara",
  "ictihat_getir",
  "karar_ara",
  "karar_getir",
  "karsi_tez_tara",
  "kaynak_saglik",
  "kunye_dogrula",
  "kurum_karari_ara",
  "kurum_karari_getir",
  "mevzuat_ara",
  "mevzuat_getir",
  "mevzuat_takip",
  "mevzuat_tarihce",
  "proje_takip",
  "resmi_gazete_ara",
  "resmi_veri",
  "sema_tara",
  "toplu_sorgu",
  "uyum_kontrol",
  "yetenek_getir",
];

const gecici: string[] = [];
const geciciDizin = (): string => {
  const dizin = mkdtempSync(join(tmpdir(), "araclar-sozlesme-"));
  gecici.push(dizin);
  return dizin;
};
afterAll(() => {
  for (const dizin of gecici) rmSync(dizin, { recursive: true, force: true });
});

const lf = (metin: string): string => metin.replace(/\r\n/g, "\n");
const sozlesmeMetni = (): string => lf(readFileSync(SOZLESME, "utf-8"));
const sozlesme = (): { araclar: { name: string; inputSchema: Json }[] } => JSON.parse(sozlesmeMetni());

const calistir = (...argumanlar: string[]) => spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: ALT_SUREC_ZAMAN_ASIMI_MS });

/** Gerçek sunucu + gerçek istemci: kapının kaydettiği araçların `tools/list` çıktısı (sayfaların hepsi). */
async function aracListesi(): Promise<{ name: string; description: string; inputSchema: Json }[]> {
  const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
  araclariKaydet(server, { env: {} as Env, manifestler });
  const istemci = new Client({ name: "araclar-listesi-testi", version: "0.0.0" });
  const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
    const araclar: { name: string; description: string; inputSchema: Json }[] = [];
    let imlec: string | undefined;
    do {
      const sayfa = await istemci.listTools(imlec === undefined ? undefined : { cursor: imlec });
      araclar.push(...sayfa.tools.map((t) => ({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema })));
      imlec = sayfa.nextCursor;
    } while (imlec !== undefined);
    return araclar;
  } finally {
    await istemci.close();
    await server.close();
  }
}

/** Aracın istemciye giden açıklaması. */
async function aciklama(ad: string): Promise<string> {
  const arac = (await aracListesi()).find((a) => a.name === ad);
  expect(arac, `${ad}: tools/list içinde yok`).toBeDefined();
  return arac!.description;
}

describe("K1: tools/list ↔ contract/araclar.json", () => {
  test("test_tools_list_sozlesmeyle_birebir", async () => {
    const canli = (await aracListesi()).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const dosya = sozlesme().araclar;
    // Adlar ve girdi şemaları birebir: ad, sıra ve şemanın her alanı (açıklamalar, sınırlar, required, additionalProperties dahil)
    expect(canli.map((t) => t.name)).toEqual(ARAC_ADLARI);
    expect(dosya.map((t) => t.name)).toEqual(ARAC_ADLARI);
    for (const t of canli) {
      const kayit = dosya.find((d) => d.name === t.name);
      expect(kayit, `${t.name}: sözleşmede yok`).toBeDefined();
      expect(t.inputSchema, `${t.name}: girdi şeması sözleşmeyle aynı değil (node scripts/araclar-sozlesme.mjs ile yeniden üretin)`).toEqual(kayit!.inputSchema);
    }
    expect(Object.keys(sozlesme())).toEqual(["araclar"]);
    expect(dosya.every((t) => Object.keys(t).sort().join() === "inputSchema,name")).toBe(true); // yalnız bu iki MCP Tool alanı
  });

  test("sözleşmedeki şemalar nesne şemasıdır; araçların hepsinde ek alan yasaktır (additionalProperties:false)", () => {
    // `kurum_karari_*` da `aracKaydet` ile kaydedilir (düzeltme turu 1, I1): istisna yok, bütün araçlar aynı kuralla bağlıdır.
    for (const t of sozlesme().araclar) {
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    }
  });

  test("kurum_karari_*: bilinmeyen alan sessizce silinmez, Türkçe 'Geçersiz girdi' araç hatası döner (karar_ara ile aynı)", async () => {
    const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
    araclariKaydet(server, { env: {} as Env, manifestler });
    const istemci = new Client({ name: "araclar-listesi-testi", version: "0.0.0" });
    const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
      const ornekler: [string, Record<string, unknown>][] = [
        ["kurum_karari_ara", { kurum: "gib", yanlis_filtre: "x" }],
        ["kurum_karari_ara", { kurum: "gib", tarih_baslangıc: "2024-01-01" }], // yazım hatalı süzgeç adı
        ["kurum_karari_getir", { kurum: "gib", karar_id: "1", yanlis_filtre: "x" }],
        ["karar_ara", { metin: "x", yanlis_filtre: "x" }], // karşılaştırma: aracKaydet'in bilinen davranışı
      ];
      for (const [ad, arguments_] of ornekler) {
        const sonuc = await istemci.callTool({ name: ad, arguments: arguments_ });
        const metin = JSON.stringify(sonuc.content);
        expect(sonuc.isError, `${ad}: ${JSON.stringify(arguments_)}`).toBe(true);
        expect(metin, ad).toContain("Geçersiz girdi");
        expect(metin, ad).toContain("bilinmeyen alan");
        expect(metin, `${ad}: gönderilen değer yansıtılmaz`).not.toContain("2024-01-01");
      }
      // eksik zorunlu alan da SDK'nın İngilizce iletisiyle değil, bizim Türkçe iletimizle reddedilir
      const eksik = await istemci.callTool({ name: "kurum_karari_ara", arguments: {} });
      expect(eksik.isError).toBe(true);
      expect(JSON.stringify(eksik.content)).toContain("Geçersiz girdi");
      // geçerli girdi hâlâ çalışır (kurum kapalı kaynaklar arasında değilse kaynak_aktif_degil zarfı)
      const iyi = await istemci.callTool({ name: "kurum_karari_ara", arguments: { kurum: "bilinmeyen-kurum" } });
      expect(iyi.isError).toBeFalsy();
    } finally {
      await istemci.close();
      await server.close();
    }
  });

  test("dosya belirli biçimdedir: araçlar ada göre, nesne anahtarları sıralı, iki boşluk girinti, LF, sonda tek yeni satır", () => {
    const ham = readFileSync(SOZLESME, "utf-8").replace(/^\uFEFF/, "");
    const metin = lf(ham);
    expect(metin.endsWith("}\n")).toBe(true);
    expect(metin.endsWith("\n\n")).toBe(false);
    expect(metin).toBe(JSON.stringify(JSON.parse(metin), null, 2) + "\n"); // ayrıştırıp yeniden yazınca değişmez (girinti ve satır sonu)
    const adlar = sozlesme().araclar.map((t) => t.name);
    expect(adlar).toEqual([...adlar].sort());
    const anahtarlarSirali = (deger: Json): boolean => {
      if (Array.isArray(deger)) return deger.every(anahtarlarSirali);
      if (deger !== null && typeof deger === "object") {
        const anahtarlar = Object.keys(deger);
        return anahtarlar.every((k, i) => i === 0 || anahtarlar[i - 1]! < k) && Object.values(deger).every(anahtarlarSirali);
      }
      return true;
    };
    // kayıtta `name` başta kalır; `inputSchema` içindeki bütün nesne anahtarları sıralıdır
    for (const t of sozlesme().araclar) expect(anahtarlarSirali(t.inputSchema), t.name).toBe(true);
    expect(Object.keys(sozlesme().araclar[0]!)).toEqual(["name", "inputSchema"]);
  });
});

// İstemci uzun açıklamanın SONUNU keser ve ajan kesilen uyarıyı hiç görmez: Claude Code'da sınır 4.096 karakter, v2.1.296'dan eski sürümlerde 2.048'dir (kit tasarımı §4). Ölçü karakterdir
// (kod noktası), bayt değil. "Bu yanıt neyi kanıtlamaz" bilgisi bu yüzden ilk 500 karakterdedir.
describe("araç açıklamaları: uzunluk ve kritik bilginin yeri", () => {
  test("arac_aciklamasi_karakter_siniri", async () => {
    for (const a of await aracListesi()) expect([...a.description].length, a.name).toBeLessThanOrEqual(2_048);
  });

  test.each([
    ["uyum_kontrol", ["KARAR VERMEZ", "hukuki görüş değildir", "BOŞ LİSTE bir bulgu değildir", "hukukçu onaylı DEĞİLDİR"]],
    [
      "kunye_dogrula",
      [
        "uydurma atıfları yakalamak",
        "false (yalnız kesin kanıtla)",
        "Karar metni yalnız alinti verilirse okunur.", // yoksa gerçek numaralı ama ilgisiz karar iki `true` ile doğrulanmış sanılır
        '"yok" demek DEĞİLDİR',
        'Arşive dayanan sonuç (dogrulama_kaynagi="arsiv") canlıda doğrulanmadı', // «arşivde bulunan karar» değil: yakın esasta atıftaki karar arşivde bulunmamıştır
        "alıntı arşivle ASLA doğrulanmaz",
        "bulunmaması yokluk kanıtı DEĞİLDİR",
      ],
    ],
    ["kaynak_saglik", ["kaynaklara istek atmaz", "'yok' demek değildir"]],
    // `depth` yazılmadığında ne geleceği: ajan maddeyi ilk çağrıda almalı (canlıda ölçüldü: her madde için iki çağrı yapılıyordu)
    ["mevzuat_getir", ["(çok madde için toplu_sorgu)", "madde verilirse o maddenin tamamı", "sorgu verilirse sorguyla ilgili maddeler", "ikisi de yoksa künye ve içindekiler döner", "mevzuat_no (Kanun numarası) ya da tr_uri zorunludur"]],
    ["karar_getir", ["sorgu varsa extract", "yoksa skeleton"]],
    // Ne zaman seçileceği: on denemenin altısında ajan maddeleri tekli araçlarla, koşut çağrılarla istedi (24 Aralık 2026)
    ["toplu_sorgu", ["İki ve daha çok madde, atıf ya da arama gerekiyorsa hepsini tek çağrıda isteyin; tek iş için tekli aracı kullanın.", "belgeler (en çok 10): maddenin adresi (tr://kanun/4721/m166)"]],
  ])("kritik_bilgi_ilk_500_karakterde: %s", async (ad, parcalar) => {
    const bas = [...(await aciklama(ad))].slice(0, 500).join("");
    for (const p of parcalar) expect(bas).toContain(p);
  });

  // Başka testler bu cümleleri hiç aramaz ya da yalnız bir parçasını arar. Silinirse ajan şunları öğrenemez: kuralı olmayan konunun yeri (2026-12-22: 20 örnek profilin
  // hepsinde `kapsam_disi` dolu, 18'inde not yok), boş dizinin anlamı, `kimlikler`in öbür kuralları özete indirdiği, lisans ipucu, künyenin de eşleşmesi gerektiği,
  // doğrulanmayan atıf kaldığı, metin de gerekiyorsa hangi aracın kullanılacağı, fıkranın ne zaman denetlenemediği, ipucunun ne zaman yükseldiği, kota uyarısının caveat olmadığı.
  test.each([
    ["uyum_kontrol", "kuralı olmayan konu", "hiçbir kuralın tetiğinde geçmiyorsa alan kapsam_disi'nda, değer kapsamda_kural_yok (not) ile söylenir."],
    ["uyum_kontrol", "boş dizi", "(yazılmayan değere bağlı kural dönmez; boş dizi = hiçbiri)"],
    ["uyum_kontrol", "kimlikler", "(en çok 12; verilirse öbürleri özet kalır)"],
    ["uyum_kontrol", "lisans", "Lisans kuralı kesinse ipucu require_human_review."],
    ["kunye_dogrula", "künye", "var=true yetmez, kunye_eslesir de true olmalı."],
    ["kunye_dogrula", "ayıklanamayan atıf", "ayiklanamayan_atif_olasi: metinde sayılan ama doğrulanmayan atıf var"],
    ["kunye_dogrula", "toplu iş", "Metni de gerekiyorsa toplu_sorgu."],
    ["kunye_dogrula", "fıkra", 'Fıkra yoksa kunye_uyusmaz, numarasızsa kunye_eslesir "bilinmiyor".'],
    ["kunye_dogrula", "ipucu", 'Doğrulanamayan, arşive dayanan ya da "mulga" sonuçta, ayiklanamayan_atif_olasi ve olumsuz_bulgu_var uyarılarında agent_action_hint en az proceed_with_caveat olur.'],
    ["kaynak_saglik", "kota", "Tavanının %80'ine ulaşan her kota kalemi için kota_yuzde_80:<kalem> uyarısı eklenir (d1_yazilan_satir'da ölçü, toplu yüklemenin bilerek durduğu sınırdan sonra kalan gündelik paydır; operasyon bilgisidir, caveat değildir)."],
    ["kaynak_saglik", "null", "null = kayıt yok ya da okunamadı; okunamadıysa nedeni notlarda"],
  ])("korunan_cumleler: %s, %s", async (ad, _konu, cumle) => {
    expect(await aciklama(ad)).toContain(cumle);
  });

  test("korunan_cumleler: kunye_dogrula, alanlar: açıklamaya sığmayan kurallar tek alanda yazar (`alinti` kurallarının `atiflar`da kopyası olursa biri eskir)", async () => {
    const { metin, atiflar } = (await aracListesi()).find((a) => a.name === "kunye_dogrula")!.inputSchema.properties;
    const alinti = atiflar.items.oneOf.find((s: Json) => s.properties.tur.const === "karar").properties.alinti.description;
    for (const c of [
      `"..." / "[...]" ile bölünmüş parçalar sırayla aranır`,
      "noktalama, boşluk ve tırnak biçimi yok sayılır",
      "Tamamı aranır; yanıtta en çok 120 karakteri yazılır.",
    ])
      expect(alinti).toContain(c);
    expect(metin.description).toContain("geçersiz fıkra (0, 100+)");
    expect(atiflar.description).toContain("Daire adı yazım farkına duyarsızdır");
    expect(atiflar.description).toContain("Karar atfına alinti eklenirse karar metninde aranır. ");
    expect(atiflar.description).not.toContain("büyük-küçük harf");
  });

  test("kunye_dogrula_yazim_ornekleri_taninir: açıklamadaki ve `metin` alanındaki her örnek tek başına ayıklanır (esas ya da karar numarasız örnek hiçbir atıf vermez)", async () => {
    const arac = (await aracListesi()).find((a) => a.name === "kunye_dogrula")!;
    const aciklamada = /Tanınan yazım örnekleri: ((?:'[^']+'(?:, )?)+)/.exec(arac.description)?.[1] ?? "";
    const alanda = /Öbür yazım örnekleri: (.+?)\. '2024/.exec(arac.inputSchema.properties.metin.description)?.[1] ?? "";
    const ornekler = [...aciklamada.matchAll(/'([^']+)'/g), ...alanda.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    expect(ornekler.length).toBeGreaterThanOrEqual(9);
    for (const o of ornekler) expect(atiflariAyiklaDetay(o).atiflar.length, o).toBeGreaterThan(0);
  });

  test("kunye_dogrula_esikleri_kodla_ayni: «yok» eşiğinin yılı ve günü sabitlerle aynıdır; kaldırılmış hüküm ve ayıklanan söz anlatılır", async () => {
    const metin = await aciklama("kunye_dogrula");
    const esik = /Yargıtay kararı (\d{4}) ya da sonrasına ait ve en az (\d+) günlükse var=false/.exec(metin);
    expect([Number(esik?.[1]), Number(esik?.[2])]).toEqual([KAPSAM_YILI["Yargıtay"], YAYIM_GECIKMESI_GUN]);
    expect(KAPSAM_YILI["Danıştay"]).toBeNull(); // yıl alırsa «Danıştay'da kaynak eksik» cümlesi de değişir
    for (const c of ['yururlukte="mulga"', "atif.metindeki çıkarıldığı sözü gösterir"]) expect(metin).toContain(c);
    expect(metin).not.toMatch(/yururlukte hep|Kanun atıfına şimdilik/); // eski, artık yanlış cümleler
  });
});

describe("araclar-sozlesme.mjs", () => {
  test("--kontrol: depodaki sözleşme güncel (çıkış 0)", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
    const r = calistir("--kontrol");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("güncel");
  });

  test("üretim belirlidir ve depodaki dosyayla bayt bayt aynıdır; iki çalışma aynı çıktıyı verir", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
    const dizin = geciciDizin();
    const a = join(dizin, "a.json");
    const b = join(dizin, "b.json");
    expect(calistir("--cikti", a).status).toBe(0);
    expect(calistir("--cikti", b).status).toBe(0);
    expect(readFileSync(a, "utf-8")).toBe(readFileSync(b, "utf-8"));
    expect(lf(readFileSync(a, "utf-8"))).toBe(sozlesmeMetni());
  });

  test("--kontrol: bayat sözleşmeyi yakalar (şema değişikliği, ad değişikliği, eksik dosya) ve CRLF'i tolere eder", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
    const dizin = geciciDizin();
    const hedef = join(dizin, "araclar.json");

    const dene = (icerik: string | null) => {
      if (icerik !== null) writeFileSync(hedef, icerik, "utf-8");
      return calistir("--kontrol", "--cikti", hedef);
    };

    expect(dene(null).status).toBe(1); // dosya yok
    expect(dene(null).stderr).toMatch(/dosya yok/);

    const guncel = sozlesmeMetni();
    const degismis: Json = JSON.parse(guncel);
    degismis.araclar[0].inputSchema.properties = { ...degismis.araclar[0].inputSchema.properties, yeni_alan: { type: "string" } };
    const bayatSema = dene(JSON.stringify(degismis, null, 2) + "\n");
    expect(bayatSema.status).toBe(1);
    expect(bayatSema.stderr).toMatch(/güncel değil/);

    const eksik: Json = JSON.parse(guncel);
    eksik.araclar.pop();
    expect(dene(JSON.stringify(eksik, null, 2) + "\n").status).toBe(1);

    expect(dene(guncel.replace(/\n/g, "\r\n")).status).toBe(0); // autocrlf CRLF bırakmış olabilir
    expect(dene(`\uFEFF${guncel}`).status).toBe(0); // BOM tolere edilir
  });

  describe("geçici dizinler (node_modules/.cache/araclar-sozlesme-*)", () => {
    const GECICI_KOK = join(GATEWAY, "node_modules", ".cache");
    const artiklar = (): string[] => (existsSync(GECICI_KOK) ? readdirSync(GECICI_KOK).filter((ad) => ad.startsWith("araclar-sozlesme-")).sort() : []);
    const kalan: string[] = [];
    // Başka test dosyaları (ör. `--kontrol` koşan uyum testleri) aynı betiği EŞZAMANLI çalıştırabilir: onların canlı geçici dizini anlık görüntüde "yeni" görünür.
    // Eşzamanlı süreç bitince kendi dizinini siler; bizim çocuğumuzun bıraktığı artık ise hiç kaybolmaz (ESKI_DIZIN_MS dolmadan). Bu yüzden yeni dizinlerin
    // kaybolması belirli bir süre beklenir; süre sonunda hâlâ duran dizin gerçek artıktır.
    const yeniArtiklarKaybolur = async (once: Set<string>): Promise<string[]> => {
      const bitis = Date.now() + 60_000;
      let yeni = artiklar().filter((ad) => !once.has(ad));
      while (yeni.length > 0 && Date.now() < bitis) {
        await new Promise((r) => setTimeout(r, 250));
        yeni = artiklar().filter((ad) => !once.has(ad));
      }
      return yeni;
    };
    afterAll(() => {
      for (const yol of kalan) rmSync(yol, { recursive: true, force: true });
    });

    test("başarılı çalışma geçici dizin bırakmaz", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS + 60_000 }, async () => {
      const once = new Set(artiklar());
      expect(calistir("--kontrol").status).toBe(0);
      expect(await yeniArtiklarKaybolur(once)).toEqual([]);
    });

    test("hata yolunda da (üretim çalıştıktan sonra çıktı yazılamıyor) geçici dizin bırakılmaz", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS + 60_000 }, async () => {
      // `--cikti` bir DİZİNİ gösteriyor: yazma `uret()`ten sonra patlar (EISDIR); geçici dizin yine de silinmiş olmalı, hata Türkçe değil ama çıkış kodu sıfır olmamalı
      const once = new Set(artiklar());
      const r = calistir("--cikti", geciciDizin());
      expect(r.status).not.toBe(0);
      expect(await yeniArtiklarKaybolur(once)).toEqual([]);
    });

    test("önceki bir çalışmadan (öldürülen süreç) kalan ESKİ dizin silinir; yeni olan (başka bir sürece ait olabilir) ve başka önekli dizinler kalır", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
      mkdirSync(GECICI_KOK, { recursive: true });
      const eski = mkdtempSync(join(GECICI_KOK, "araclar-sozlesme-test-eski-"));
      const yeni = mkdtempSync(join(GECICI_KOK, "araclar-sozlesme-test-yeni-"));
      const baska = mkdtempSync(join(GECICI_KOK, "baska-arac-test-"));
      kalan.push(eski, yeni, baska);
      writeFileSync(join(eski, "kapi.mjs"), "// artık", "utf-8"); // dizin değişim zamanı en son: dosya yazmak onu "şimdi"ye çeker
      const ikiSaatOnce = new Date(Date.now() - 2 * 60 * 60 * 1000);
      utimesSync(eski, ikiSaatOnce, ikiSaatOnce);
      utimesSync(baska, ikiSaatOnce, ikiSaatOnce); // eski ama bu betiğin öneki değil: dokunulmaz

      expect(calistir("--kontrol").status).toBe(0);
      expect(existsSync(eski), "eski artık dizin silinmeli").toBe(false);
      expect(existsSync(yeni), "yeni dizin (eşzamanlı çalışan sürece ait olabilir) kalmalı").toBe(true);
      expect(existsSync(baska), "başka önekli dizine dokunulmamalı").toBe(true);
    });
  });

  test("bilinmeyen seçenek ve eksik değer çıkış 1 ile Türkçe ileti verir", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
    const bilinmeyen = calistir("--yanlis");
    expect(bilinmeyen.status).toBe(1);
    expect(bilinmeyen.stderr).toMatch(/bilinmeyen seçenek/);
    const eksik = calistir("--cikti");
    expect(eksik.status).toBe(1);
    expect(eksik.stderr).toMatch(/değer gerekli/);
  });
});
