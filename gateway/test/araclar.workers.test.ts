// Araçlar — MCP protokolü katmanı (Task 15) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// Burada sınanan: `tools/list` (araçların tam listesi + girdi şemaları), `resources/templates/list` ve `resources/read` (`tr://{+yol}`),
// geçersiz girdinin protokol üzerinden `isError` olarak dönmesi (SDK'nın İngilizce doğrulama iletisi değil, bizim Türkçe iletimiz),
// araç çıktılarının `Zarf` şemasını geçmesi. Araç mantığı (zincirler, birleştirme, bütçe) `araclar.test.ts`'te sahte bekçiyle sınanır.
//
// Aktif olmayan (`olculecek`/`kapali`/`izin_bekliyor`) kaynaklar için kaynak gerektiren çağrılar bekçiye GİTMEDEN `kaynak_aktif_degil` döner; AKTİF kaynağa (2026-12-21: aym, bedesten, kvkk) çağrı
// kapıdan geçer ama testte `UA_ILETISIM` yoktur: istek çıkmadan `ayristirma`. Bu testlerde ağ yoktur (`fetch` casusu herhangi bir çağrıda testi düşürür). Bu ayrım, kaynak gerektiren
// çağrıları sınayan testlerde (geçerli girdiler, `tr://` kaynak şablonu) SABİT bir tabloyla pinlenir: adres/araç → zarfın BEKLENEN `kaynak` değeri (`URI_KAYNAGI`, `ARAC_KAYNAGI`; virgülle
// ayrılmış kaynak listesi, ilk kaynak çağrının nedenini belirler). Beklenen neden o ilk kaynağın manifest durumundan türetilir (`ilkKaynakAktifMi`); zarfın kendi alanından DEĞİL (zarfa bakıp
// zarfı doğrulamak, yanlış yönlendirmeyi sessizce geçirirdi). `kaynak_saglik` ve `kunye_dogrula` duman testleri ise manifest durumundan BAĞIMSIZDIR (beklentiler `src/manifestler`den
// türetilir; atıfsız metin kaynağa hiç gitmez).

import { env, exports } from "cloudflare:workers";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { manifestler } from "../src/manifestler";
import { SAGLIK_DEGERLERI } from "../src/tipler";
import { Zarf } from "../src/zarf";
import sozlesme from "../../contract/araclar.json";

const KAYNAK = "https://hukuk.test/mcp";

type Json = any;

/**
 * `tr://` adresinin yönlendirildiği kaynak listesi (`zarf.kaynak`, virgülle ayrılmış): SABİT beklenti (2026-12-21 ölçümü). İlk kaynak çağrının nedenini belirler; `kurul` bir manifest kaynağı değildir.
 * Yönlendirme değişirse bu tablo bilerek güncellenir (zarfa bakıp beklentiyi türetmek yanlış yönlendirmeyi geçirirdi).
 */
const URI_KAYNAGI: Readonly<Record<string, string>> = {
  "tr://kanun/6698": "bedesten",
  "tr://kanun/6698/m5": "bedesten",
  "tr://rg/2025-12-19/2": "resmi_gazete",
  "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880": "bedesten", // kapalı yargitay künye arama planına girmez (şerit E: E1)
  "tr://aym/norm/2019-12": "aym",
  "tr://yonetmelik/12/m3": "bedesten",
  "tr://khk/375": "bedesten",
  "tr://kurul/rekabet-kurulu/24-12-10": "kurul",
};

/** Listenin İLK kaynağı manifestte `aktif` mi? Aktifse çağrı kapıdan geçer ama testte `UA_ILETISIM` yoktur (`ayristirma`); değilse bekçiye gidilmeden `kaynak_aktif_degil`/`izin_bekliyor` döner. Manifest dışı ad aktif sayılmaz. */
function ilkKaynakAktifMi(kaynaklar: string): boolean {
  const ilk = kaynaklar.split(",")[0]!;
  return Object.hasOwn(manifestler.kaynaklar, ilk) && (manifestler.kaynaklar as Record<string, { durum: string }>)[ilk]!.durum === "aktif";
}

let ucusanAdresler: string[];

// Soğuk başlangıç: ilk oturum çalışma zamanının bütün modüllerini (federasyon, zarf, tr-uri …) ilk kez dönüştürüp yükler (testte Vite dönüşümü; üretimde
// paketlenmiş olduğundan bu maliyet yoktur). Bu ~3 sn, başka test dosyalarıyla paralel koşuda testin 5 sn sınırını aşabildiği için burada ısıtılır.
beforeAll(async () => {
  await oturumAc();
}, 60_000);

beforeEach(() => {
  ucusanAdresler = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    ucusanAdresler.push(typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url);
    throw new Error("Hermetik test: ağ çağrısı yok");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  expect(ucusanAdresler).toEqual([]);
});

async function mcp(govde: unknown, oturum?: string): Promise<Response> {
  const basliklar: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${env.GELISTIRME_API_ANAHTARI}`,
  };
  if (oturum !== undefined) {
    basliklar["mcp-session-id"] = oturum;
    basliklar["mcp-protocol-version"] = LATEST_PROTOCOL_VERSION;
  }
  return exports.default.fetch(new Request(KAYNAK, { method: "POST", headers: basliklar, body: JSON.stringify(govde) }));
}

async function iletiOku(yanit: Response, id: number): Promise<Json> {
  const metin = await yanit.text();
  const tur = yanit.headers.get("content-type") ?? "";
  const iletiler: Json[] = tur.includes("text/event-stream")
    ? metin
        .split("\n")
        .filter((s) => s.startsWith("data:"))
        .map((s) => s.slice("data:".length).trim())
        .filter((s) => s.length > 0)
        .map((s) => JSON.parse(s))
    : [JSON.parse(metin)];
  const ileti = iletiler.find((i) => i.id === id);
  if (ileti === undefined) throw new Error(`yanıtta id=${id} iletisi yok: ${metin.slice(0, 300)}`);
  return ileti;
}

async function oturumAc(): Promise<string> {
  const yanit = await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "araclar-testi", version: "0.0.0" } },
  });
  expect(yanit.status).toBe(200);
  const oturum = yanit.headers.get("mcp-session-id")!;
  expect(oturum).toBeTruthy();
  const baslangic = await iletiOku(yanit, 1);
  // Kaynak (resources) yeteneği duyurulmalı.
  expect(baslangic.result.capabilities.resources).toBeDefined();
  expect(baslangic.result.capabilities.tools).toBeDefined();
  expect((await mcp({ jsonrpc: "2.0", method: "notifications/initialized" }, oturum)).status).toBe(202);
  return oturum;
}

let sonrakiId = 100;
/** JSON-RPC çağrısı; `result` ya da `error` içeren iletiyi döner. */
async function cagri(oturum: string, method: string, params: Record<string, unknown> = {}): Promise<Json> {
  const id = ++sonrakiId;
  const yanit = await mcp({ jsonrpc: "2.0", id, method, params }, oturum);
  expect(yanit.status).toBe(200);
  return iletiOku(yanit, id);
}

async function aracCagir(oturum: string, ad: string, argumanlar: Record<string, unknown>): Promise<Json> {
  const ileti = await cagri(oturum, "tools/call", { name: ad, arguments: argumanlar });
  expect(ileti.error, JSON.stringify(ileti.error)).toBeUndefined();
  return ileti.result;
}

function zarfOku(sonuc: Json): Json {
  expect(sonuc.isError ?? false, JSON.stringify(sonuc.content)).toBe(false);
  const zarf = JSON.parse(sonuc.content[0].text);
  expect(sonuc.structuredContent).toEqual(zarf);
  expect(Zarf.safeParse(zarf).success).toBe(true);
  return zarf;
}

/** Araç listesi (tam, sıralı): Aşama 1'in 13 aracı + uyum katmanının `uyum_kontrol` ve `sema_tara` araçları + `hesapla` + `toplu_sorgu` + `karsi_tez_tara` + `yetenek_getir`. */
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

describe("tools/list", () => {
  test("test_tools_list_tam_arac_listesi", async () => {
    const oturum = await oturumAc();
    const { tools } = (await cagri(oturum, "tools/list")).result as { tools: Json[] };
    expect(tools.map((t) => t.name).sort()).toEqual(ARAC_ADLARI);
    for (const arac of tools) {
      expect(arac.inputSchema.type, arac.name).toBe("object");
      expect(typeof arac.description === "string" && arac.description.length > 40, arac.name).toBe(true);
      expect(arac.annotations?.readOnlyHint, arac.name).toBe(!["mevzuat_takip", "proje_takip"].includes(arac.name)); // yalnız bu ikisi kayıt tutar
    }
  });

  test("test_tools_list_sozlesmeyle_birebir: gerçek MCP yolu (OAuth sağlayıcı → McpAgent) contract/araclar.json ile aynı adları ve girdi şemalarını verir", async () => {
    // K1. Bellek içi karşılaştırma ve betiğin kendisi `araclar-listesi.test.ts`'te; burada canlı HTTP yolunun `tools/list` çıktısı sınanır.
    const oturum = await oturumAc();
    const { tools } = (await cagri(oturum, "tools/list")).result as { tools: Json[] };
    const canli = tools.map((t) => ({ name: t.name, inputSchema: t.inputSchema })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    expect(canli.map((t) => t.name)).toEqual(ARAC_ADLARI);
    expect(sozlesme.araclar.map((t) => t.name)).toEqual(ARAC_ADLARI);
    for (const t of canli) {
      expect(t.inputSchema, `${t.name}: sözleşmeyle aynı değil (node scripts/araclar-sozlesme.mjs)`).toEqual(sozlesme.araclar.find((s) => s.name === t.name)!.inputSchema);
    }
  });

  test("girdi şemaları: ad, zorunlu alanlar, sınırlar ve açıklamalar istemciye görünür", async () => {
    const oturum = await oturumAc();
    const { tools } = (await cagri(oturum, "tools/list")).result as { tools: Json[] };
    const arac = (ad: string): Json => tools.find((t) => t.name === ad)!;

    const karar = arac("karar_getir").inputSchema;
    expect(karar.properties.depth.enum).toEqual(["skeleton", "extract", "full"]);
    for (const ad of ["karar_getir", "mevzuat_getir", "ictihat_getir", "aym_getir"]) {
      const { depth, sorgu } = arac(ad).inputSchema.properties;
      expect(depth.default, ad).toBeUndefined(); // sabit varsayılan yok: isteğe göre seçilir, kuralı açıklama söyler
      expect(depth.description, ad).toContain("Yazılmazsa: tek madde istendiyse full, sorgu varsa extract, ikisi de yoksa skeleton.");
      expect(sorgu.description, ad).toContain("depth yazılmadıysa yalnız ilgili bölümler döner (extract)");
    }
    expect(karar.properties.max_tokens).toMatchObject({ type: "integer", minimum: 1, maximum: 20000 });
    expect(karar.properties.sorgu.maxLength).toBe(250);
    expect(karar.properties.kimlik.maxLength).toBe(256);
    expect(karar.required ?? []).toEqual([]); // kimlik ya da tr_uri: açıklamada anlatılır

    const ara = arac("karar_ara").inputSchema;
    expect(ara.properties.metin.maxLength).toBe(250);
    expect(ara.properties.mahkeme_duzeyi.maxItems).toBeLessThanOrEqual(20);
    expect(ara.properties.mahkeme_duzeyi.items.enum).toEqual(["ilk_derece", "istinaf", "yuksek_yargi", "anayasa", "uyusmazlik", "aihm"]);
    expect(ara.properties.tarih_bas.pattern).toBeTruthy();

    expect(arac("ictihat_ara").inputSchema.required).toEqual(["mahkeme"]);
    expect(arac("ictihat_ara").inputSchema.properties.mahkeme.enum.sort()).toEqual(["danistay", "emsal", "istinaf", "kyb", "uyusmazlik", "yargitay", "yerel"]);
    expect(Object.keys(arac("aym_ara").inputSchema.properties).sort()).toEqual(["boyut", "esas_no", "metin", "sayfa", "tarih_bas", "tarih_bit"]);
    expect(Object.keys(arac("resmi_gazete_ara").inputSchema.properties).sort()).toEqual(["mukerrer", "sayfa", "tarih", "tarih_bas", "tarih_bit"]);
    expect(arac("mevzuat_getir").inputSchema.properties.gerekce.type).toBe("boolean");
    expect(arac("mevzuat_ara").inputSchema.properties.ifade.maxLength).toBe(250);
    // Zorunlu birleşimleri açıklamada Türkçe anlatılır.
    expect(arac("karar_getir").description).toMatch(/kimlik/);
    expect(arac("mevzuat_getir").description).toMatch(/durum/);
    expect(arac("resmi_gazete_ara").description).toMatch(/14/);
    // Ek alan kabul edilmez (sessizce yok sayılmaz): şema bunu bildirir.
    expect(arac("karar_ara").inputSchema.additionalProperties).toBe(false);
  });
});

describe("tr://{+yol} kaynak şablonu", () => {
  test("resources/templates/list şablonu ve application/json türünü bildirir", async () => {
    const oturum = await oturumAc();
    const { resourceTemplates } = (await cagri(oturum, "resources/templates/list")).result as { resourceTemplates: Json[] };
    expect(resourceTemplates).toHaveLength(1);
    expect(resourceTemplates[0].uriTemplate).toBe("tr://{+yol}");
    expect(resourceTemplates[0].mimeType).toBe("application/json");
    expect(resourceTemplates[0].description).toMatch(/tr:\/\//);
    expect(resourceTemplates[0].description).toContain("tr://kurul/reklam/374");
  });

  // Aktif `bedesten` kovasının hız aralığı (3,5 sn) her çağrıyı bekletir (istek çıkmadan hata dönse de bekçi aralığı tutar): bu test dört Bedesten çağrısı yapar, 5 sn'lik varsayılan yetmez.
  // Süre ölçümü (2026-12-21): ~14 sn; 90 sn sınırı yük altında paralel koşuyu karşılar. Her yeni aktif kaynak (kovası yavaşsa) bu testleri uzatır: o zaman sahte saat dikişi gerekir.
  test("resources/read: kanun, yönetmelik, rg, karar ve Aşama 2 (kurul) adresleri Zarf JSON'u döner (aktif olmayan kaynak: kaynak_aktif_degil; aktif kaynak: yapılandırma hatası, ağ yok)", { timeout: 90_000 }, async () => {
    const oturum = await oturumAc();
    for (const uri of Object.keys(URI_KAYNAGI)) {
      const { result } = await cagri(oturum, "resources/read", { uri });
      expect(result.contents, uri).toHaveLength(1);
      expect(result.contents[0].uri).toBe(uri);
      expect(result.contents[0].mimeType).toBe("application/json");
      const zarf = JSON.parse(result.contents[0].text);
      expect(Zarf.safeParse(zarf).success, uri).toBe(true);
      expect(zarf.durum, uri).toBe("kaynak_erisilemedi");
      // Yönlendirme SABİT tabloyla pinli; aktif kaynağa çağrı kapıdan geçer ama testte UA_ILETISIM yok: istek çıkmadan `ayristirma`. Aktif olmayan kaynak ağa hiç gitmez.
      expect(zarf.kaynak, uri).toBe(URI_KAYNAGI[uri]);
      expect(zarf.sebep, uri).toBe(ilkKaynakAktifMi(URI_KAYNAGI[uri]!) ? "ayristirma" : "kaynak_aktif_degil");
    }
  });

  test("resources/read: tr://kurul/kvkk/<yıl>-<no> KVKK kaynağına çözülür (köprü bağlaması yok: ayristirma; kaynak_aktif_degil DEĞİL)", async () => {
    const oturum = await oturumAc();
    const { result } = await cagri(oturum, "resources/read", { uri: "tr://kurul/kvkk/2024-2196" });
    const zarf = JSON.parse(result.contents[0].text);
    expect(Zarf.safeParse(zarf).success).toBe(true);
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(zarf.kaynak).toBe("kvkk");
    expect(zarf.sorgu_yorumu.notlar.some((n: string) => /^ayrinti\.kvkk: (?:kopru_yok|yapilandirma)$/.test(n))).toBe(true); // test ortamında UA_ILETISIM de yok: ikisi de istek çıkmadan açık hata
  });

  test("ayrıştırılamayan adres JSON-RPC hatası (Türkçe, yığın yok)", async () => {
    const oturum = await oturumAc();
    for (const uri of ["tr://bilinmeyen/x", "tr://kanun/ALTI", "tr://rg/2026-13-40/1", "tr://rg/2999-01-01/1", "tr://rg/1900-01-01/1"]) {
      const ileti = await cagri(oturum, "resources/read", { uri });
      expect(ileti.result, uri).toBeUndefined();
      expect(ileti.error.message, uri).toMatch(/tr:\/\//);
      expect(JSON.stringify(ileti.error), uri).not.toMatch(/ at |\.ts|stack/);
    }
  });
});

describe("araç çağrıları protokol üzerinden", () => {
  test("geçersiz girdi isError ve Türkçe iletidir; değer yansıtılmaz; bilinmeyen alan reddedilir", async () => {
    const oturum = await oturumAc();
    const gecersizler: [string, Record<string, unknown>][] = [
      ["karar_ara", {}],
      ["karar_ara", { metin: 5 }],
      ["karar_ara", { metin: "gizli-sorgu", tarih_bas: "2024-01-01" }],
      ["karar_ara", { metin: "kira", tarih_baslangic: "2024-01-01" }], // yanlış alan adı sessizce yok sayılmaz
      ["karar_getir", { kimlik: "yargitay:U1", depth: "hepsi" }],
      ["karar_getir", { kimlik: "yargitay:U1", max_tokens: 20001 }],
      ["karar_getir", { tr_uri: "tr://kanun/6698" }],
      ["mevzuat_ara", { ifade: "a" }],
      ["mevzuat_getir", { mevzuat_no: "6698", fikra: 2 }],
      ["resmi_gazete_ara", { tarih_bas: "2026-12-01", tarih_bit: "2026-12-15" }],
      ["ictihat_ara", { mahkeme: "sayistay", metin: "x" }],
      ["ictihat_ara", { metin: "x" }], // zorunlu alan eksik: SDK değil bizim Türkçe iletimiz
      ["aym_ara", { metin: "x", daire: "Birinci Bölüm" }],
      ["ictihat_getir", {}],
      ["aym_getir", { kimlik: "x".repeat(300) }],
      ["hesapla", { sure: "cayma", baslangic: "2026-12-01", gun: 30 }], // araç gün sayısı kabul etmez
      ["hesapla", { sure: "cayma", baslangic: "2026-02-30" }],
      ["toplu_sorgu", {}],
      ["toplu_sorgu", { aramalar: [{ ad: "k1", arac: "resmi_gazete_ara", girdi: {} }] }],
    ];
    for (const [ad, girdi] of gecersizler) {
      const sonuc = await aracCagir(oturum, ad, girdi);
      expect(sonuc.isError, `${ad} ${JSON.stringify(girdi)}`).toBe(true);
      expect(sonuc.structuredContent).toBeUndefined();
      const metin: string = sonuc.content[0].text;
      expect(metin, ad).toMatch(/^Geçersiz girdi: /);
      expect(metin, ad).not.toMatch(/Input validation|MCP error|at \w+\.ts/);
      expect(metin, ad).not.toContain("gizli-sorgu");
    }
    const yanlisAlan = await aracCagir(oturum, "karar_ara", { metin: "kira", tarih_baslangic: "2024-01-01" });
    expect(yanlisAlan.content[0].text).toContain("tarih_baslangic");
    const eksikAlan = await aracCagir(oturum, "ictihat_ara", { metin: "x" });
    expect(eksikAlan.content[0].text).toMatch(/^Geçersiz girdi: .*mahkeme/);
  });

  // Aktif `bedesten` kovasının hız aralığı (3,5 sn) her çağrıyı bekletir: bu test beş Bedesten çağrısı yapar, 5 sn'lik varsayılan yetmez. Süre ölçümü (2026-12-21): ~23 sn; 120 sn sınırı yük altında
  // paralel koşuyu karşılar. Her yeni aktif kaynak (kovası yavaşsa) bu testleri uzatır: o zaman sahte saat dikişi (bekçi `saat`'i) gerekir.
  test("geçerli girdiler her araçta Zarf döner (aktif olmayan kaynak: kaynak_aktif_degil; aktif kaynak: yapılandırma hatası; ağ yok)", { timeout: 120_000 }, async () => {
    const oturum = await oturumAc();
    // [araç, girdi, zarfın BEKLENEN `kaynak` değeri]: sabit tablo (2026-12-21 ölçümü), bkz. dosya başı.
    const cagrilar: [string, Record<string, unknown>, string][] = [
      ["karar_ara", { metin: "kira bedeli" }, "bedesten,arsiv"], // R3 M-4: pasif yargitay plana girmez (tek `kapsam_disi` notu)
      ["karar_getir", { kimlik: "yargitay:abc-123" }, "yargitay"],
      ["karar_getir", { tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", depth: "extract", sorgu: "kira" }, "bedesten"], // kapalı yargitay künye arama planına girmez (şerit E: E1)
      ["mevzuat_ara", { ifade: "Türk Borçlar Kanunu" }, "bedesten,arsiv"], // 2698800: içerik araması arşive de bakar; pasif mevzuat_gov plana girmez (R3 M-4)
      ["mevzuat_getir", { mevzuat_no: "6698", madde: "5" }, "bedesten"],
      ["resmi_gazete_ara", { tarih: "2026-12-10" }, "resmi_gazete"],
      ["resmi_gazete_ara", { tarih_bas: "2026-12-01", tarih_bit: "2026-12-14" }, "resmi_gazete"],
      ["ictihat_ara", { mahkeme: "yerel", metin: "kira" }, "bedesten,arsiv"],
      ["ictihat_ara", { mahkeme: "uyusmazlik", metin: "görev" }, "uyusmazlik"],
      ["ictihat_getir", { kimlik: "bedesten:abc" }, "bedesten"],
      ["aym_ara", { metin: "ifade özgürlüğü" }, "aym,arsiv"],
      ["aym_getir", { kimlik: "aym:NormDenetimi:abc-123" }, "aym"],
      ["kurum_karari_ara", { kurum: "gib" }, "gib"],
    ];
    for (const [ad, girdi, beklenenKaynak] of cagrilar) {
      const zarf = zarfOku(await aracCagir(oturum, ad, girdi));
      expect(zarf.durum, ad).toBe("kaynak_erisilemedi");
      // Yönlendirme SABİT tabloyla pinli (zarfa bakıp zarfı doğrulamak yanlış yönlendirmeyi geçirirdi); aktif kaynak (2026-12-21: aym, bedesten, kvkk) çağrısı kapıdan geçer ama testte UA_ILETISIM yok:
      // istek çıkmadan `ayristirma`. Aktif olmayan kaynak ağa hiç gitmez.
      expect(zarf.kaynak, ad).toBe(beklenenKaynak);
      expect(zarf.sebep, ad).toMatch(ilkKaynakAktifMi(beklenenKaynak) ? /^ayristirma$/ : /^(kaynak_aktif_degil|izin_bekliyor)$/);
      expect(zarf.belgeler, ad).toEqual([]);
    }
  });

  // Neden, süre dosyalarının yayında olup olmadığına bağlı olmayan tek seçenekle sınanır.
  test("hesapla protokol üzerinden çalışır: tarih yoksa nedeni ve ne yapılacağı yazar, insana danışılır", async () => {
    const zarf = zarfOku(await aracCagir(await oturumAc(), "hesapla", { sure: "listede_yok", baslangic: "2026-12-01" }));
    expect([zarf.durum, zarf.kaynak, zarf.agent_action_hint]).toEqual(["sonuc_var", "hesap", "require_human_review"]);
    expect(zarf.sonuclar[0]).toMatchObject({ tip: "hesap", durum: "hesaplanamadi", neden: "sure_listede_yok", en_erken: null, en_gec: null });
    expect(zarf.sonuclar[0].ne_yapmali).toContain("mevzuat_getir");
  });

  // Testte UA_ILETISIM yok: kanun doğrulaması istek çıkmadan düşer, arşiv kolu ise gerçek yerel D1'e sorulur. Davranışın ayrıntısı `toplu/` testlerindedir.
  // Testte kaynağın yanıtı okunamaz (`ayristirma`), arşivin anlam kolu da düşer: atıf koşmuştur, hükmü belirsizdir; arşive bakılamayan arama yapılamamıştır.
  test("toplu_sorgu protokol üzerinden çalışır: döküm yanıtın başındadır, yapılmayan iş kalanlardadır", async () => {
    const girdi = { atiflar: [{ ad: "a1", atif: "TBK m. 344" }, { ad: "a2", atif: "okunmayan söz" }], aramalar: [{ ad: "k1", arac: "mevzuat_ara", girdi: { ifade: "sentetik karşılıksız söz" } }] };
    const oturum = await oturumAc();
    for (let i = 0; i < 2; i++) {
      // İkinci çağrı oturumun açık kaldığını gösterir: `suruyor` işareti iş bitince iner.
      const sonuc = await aracCagir(oturum, "toplu_sorgu", girdi);
      expect(sonuc.content[0].text.startsWith('{"dokum":')).toBe(true);
      const zarf = zarfOku(sonuc);
      expect([zarf.durum, zarf.sebep, zarf.agent_action_hint, zarf.kalanlar]).toEqual(["sonuc_var", null, "proceed_with_caveat", { aramalar: girdi.aramalar }]);
      expect(zarf.sonuclar.map((x: Json) => [x.ad, x.kosu, x.neden, x.dogrulama?.var])).toEqual([["a1", "tam", null, "bilinmiyor"]]);
      expect(zarf.dokum).toMatchObject({ istenen: 3, tam: 1, yarim: 0, yapilamayan: 1, gecersiz: 1 });
      expect(zarf.dokum.satirlar.map((x: string) => x.split(/ \(|;/u)[0])).toEqual(["k1: YAPILAMADI", "a2: GEÇERSİZ", "a1: doğrulanamadı", "Bu yanıttan «yok» ya da «toplam şu kadar» sonucu çıkmaz."]);
    }
  });

  test("kaynak_saglik protokol üzerinden çalışır: kaynak listesi ve aktif_degil kuralı manifestlerden türetilir (üretim manifestlerinin durumuna bağlı değil)", async () => {
    const oturum = await oturumAc();
    // Beklentiler `src/manifestler`den türetilir: bir kaynak `olculecek`ten `aktif`e geçince bu test değişmez. Aktif olmayan kaynak bekçiye SORULMAZ (aktif_degil);
    // aktif kaynağın değeri bekçi durumuna bağlıdır (burada yalnız geçerli bir `saglik` değeri aranır).
    const kaynaklar = manifestler.kaynaklar as Record<string, { durum: string }>;
    const beklenenKaynaklar = Object.keys(kaynaklar).sort();
    expect(beklenenKaynaklar.length).toBeGreaterThan(0);

    const saglik = zarfOku(await aracCagir(oturum, "kaynak_saglik", { kaynak: "hepsi" }));
    expect(saglik.durum).toBe("sonuc_var");
    // Arşiv açık (testte D1 bağlamaları var): manifest kaynaklarının ARDINA `kaynak: "arsiv"` ögesi eklenir (Görev 13).
    expect(saglik.sonuclar.map((s: Json) => s.kaynak)).toEqual([...beklenenKaynaklar, "arsiv"]);
    const arsivOgesi = (saglik.sonuclar as Json[]).at(-1)!;
    // Üretim yolu uçtan uca (`arsivAl(env)` → gerçek yerel D1 ve Queue bağlamaları): arşiv ögesi SAĞLIKLI ve DLQ gerçek `metrics()` ile 0 okunur (bozuk/null kabul edilmez).
    expect(arsivOgesi.saglik, "arsiv").toBe("saglikli");
    expect(arsivOgesi.arsiv.dlq, "arsiv.dlq").toBe(0);
    expect(Object.keys(arsivOgesi.arsiv).sort()).toEqual(["dlq", "gece_vektor", "ice_aktarma", "kota", "sicak_parca", "soguk_kunye", "takip", "tohum", "vektor_bekleyen"]);
    expect(Object.keys(arsivOgesi.arsiv.kota)).toEqual(["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"]);
    for (const s of (saglik.sonuclar as Json[]).slice(0, -1)) {
      expect(s.tip).toBe("saglik");
      expect(s.arsiv, s.kaynak).toBeUndefined(); // kaynak ögelerinde arşiv bölümü yoktur
      expect(SAGLIK_DEGERLERI as readonly string[], s.kaynak).toContain(s.saglik);
      if (kaynaklar[s.kaynak]!.durum !== "aktif") {
        expect(s.saglik, s.kaynak).toBe("aktif_degil");
        expect(s.son_kanarya, s.kaynak).toBeNull();
      }
    }
    expect(saglik.sorgu_yorumu.notlar[0]).toMatch(/BAM ceza/);
    const bilinmeyenAlan = await aracCagir(oturum, "kaynak_saglik", { ekstra: 1 });
    expect(bilinmeyenAlan.isError).toBe(true);
    expect(bilinmeyenAlan.content[0].text).toMatch(/^Geçersiz girdi: .*ekstra/);
  });

  test("kunye_dogrula protokol üzerinden çalışır: girdi hatası Türkçe isError; atıfsız metin kaynağa gitmeden sonuc_yok (manifest durumundan bağımsız, 'yok' denmez)", async () => {
    const oturum = await oturumAc();
    const bos = await aracCagir(oturum, "kunye_dogrula", {});
    expect(bos.isError).toBe(true);
    expect(bos.content[0].text).toMatch(/^Geçersiz girdi: .*metin ya da atiflar/);
    const ekstra = await aracCagir(oturum, "kunye_dogrula", { metin: "x", ekstra: 1 });
    expect(ekstra.isError).toBe(true);
    expect(ekstra.content[0].text).toMatch(/^Geçersiz girdi: .*ekstra/);

    // Atıf içermeyen metin hiçbir kaynağı sormaz (üretim manifestleri `olculecek` de olsa `aktif` de olsa aynı): sonuç listesi boş, durum sonuc_yok ve neden notta.
    // (Kaynak gerektiren atıfların "var:false yalnız kesin kanıtla" davranışı `kunye-dogrula.test.ts`te sahte bekçiyle sınanır.)
    const atifsiz = zarfOku(await aracCagir(oturum, "kunye_dogrula", { metin: "Bu metinde karar ya da kanun atfı bulunmamaktadır." }));
    expect(atifsiz.durum).toBe("sonuc_yok");
    expect(atifsiz.sonuclar).toEqual([]);
    expect(atifsiz.sorgu_yorumu.notlar.join("\n")).toContain("atıf bulunamadı");
  });

  test("depth yazılmadıysa zarfın sorgu alanı seçilen derinliği gösterir (sorgu yoksa skeleton, varsa extract; v1 adında da)", async () => {
    const oturum = await oturumAc();
    for (const [ad, ek, depth] of [["karar_getir", {}, "skeleton"], ["karar_getir", { sorgu: "kira" }, "extract"], ["ictihat_getir", { sorgu: "kira" }, "extract"], ["aym_getir", {}, "skeleton"]] as const) {
      const zarf = zarfOku(await aracCagir(oturum, ad, { kimlik: "yargitay:abc-123", ...ek }));
      expect(zarf.sorgu, ad).toEqual({ kimlik: "yargitay:abc-123", ...ek, depth });
    }
  });
});
