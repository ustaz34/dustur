// `toplu_sorgu` sözleşmesi (toplu sorgu tasarımı 2026-12-23 §3, §8–§10): girdi, araç tanımı, `dokum`/`kalanlar`/`toplu_is` ve boş gövde. Düz Node, ağ yok; metinler sentetiktir.
// Alanların JSON Şema ve Python'la eşitliği `zarf-sozlesme.test.ts`tedir.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../src/araclar/baglam";
import {
  ARAMA_AZAMI,
  ATIF_AZAMI,
  BELGE_AZAMI,
  IS_AZAMI,
  GIRDI_AZAMI_KARAKTER,
  TOPLU_SORGU_TANIMI,
  topluGirdisiOku,
  topluSorguAraci,
  TopluSorguGirdisi,
  topluSorguKaydet,
  topluSorguZarfi,
  ZARF_AZAMI_KARAKTER,
} from "../../src/araclar/toplu-sorgu";
import { GirdiHatasi } from "../../src/federasyon";
import { manifestler } from "../../src/manifestler";
import { ajanIpucu, CAVEAT_UYARILARI, Zarf } from "../../src/zarf";

type Json = any;
const FIXTURELAR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "contract", "fixtures", "zarf");
const fixture = (ad: string): Json => JSON.parse(readFileSync(join(FIXTURELAR, `${ad}.json`), "utf-8"));

/** Tasarım §3'teki örnek. */
const ornek = (): Json => ({
  atiflar: [{ ad: "a1", atif: "TBK m. 344", konu: "kira bedelinin belirlenmesi" }],
  aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"kira tespit davası"' } }],
  belgeler: [
    { ad: "b1", tr_uri: "tr://kanun/6098/m344" },
    { ad: "b2", kimlik: "bedesten:1", sorgu: "kira tespiti" },
  ],
});

/** Girdinin reddedildiği ileti (ajanın göreceği metin); kabul edilirse test düşer. */
function redMetni(girdi: unknown): string {
  try {
    topluGirdisiOku(girdi);
  } catch (hata) {
    if (hata instanceof GirdiHatasi) return hata.sorunlar.join("; ");
    throw hata;
  }
  throw new Error("kabul edildi");
}
const kabul = (girdi: unknown): boolean => TopluSorguGirdisi.safeParse(girdi).success;
const atiflar = (n: number): Json[] => Array.from({ length: n }, (_, i) => ({ ad: `a${i + 1}`, atif: "TBK m. 344" }));

/** Hiçbir kaynağa ulaşılamayan bağlam: ağ ve bekçi fırlatır, arşiv kapalıdır. */
const ctx = (): AracBaglami =>
  ({
    env: {},
    manifestler,
    arsiv: null,
    bekci: () => {
      throw new Error("bekçiye gidildi");
    },
    saat: { simdi: () => Date.UTC(2026, 11, 24, 7), bekle: () => new Promise(() => undefined) },
  }) as unknown as AracBaglami;

const gunluk: string[] = [];
beforeEach(() => {
  gunluk.length = 0;
  vi.stubGlobal("fetch", () => {
    throw new Error("ağ yasak");
  });
  for (const ad of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, ad).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("toplu_sorgu: girdi", () => {
  test("ornek_girdi_semadan_gecer", () => {
    expect(topluGirdisiOku(ornek())).toEqual(ornek());
    for (const alan of ["atiflar", "aramalar", "belgeler"]) expect(kabul({ [alan]: ornek()[alan] }), alan).toBe(true);
    for (const arac of ["karar_ara", "mevzuat_ara", "kurum_karari_ara"]) expect(kabul({ aramalar: [{ ad: "k1", arac, girdi: {} }] }), arac).toBe(true);
  });

  test("bilinmeyen_alan_arac_hatasi", async () => {
    expect(redMetni({ ...ornek(), sorgular: [] })).toBe("bilinmeyen alan: sorgular");
    for (const alan of ["atiflar", "aramalar", "belgeler"]) {
      const g = ornek();
      g[alan][0].fazla = 1;
      expect(redMetni(g), alan).toBe(`${alan}.0: bilinmeyen alan: fazla`); // 35 işlik çağrıda hangi iş olduğu görünür
    }
    const sonuc = await topluSorguAraci({ ...ornek(), sorgular: [] }, ctx());
    expect(sonuc.isError).toBe(true);
    expect(JSON.stringify(sonuc.content)).toContain("Geçersiz girdi: ");
    expect(sonuc.structuredContent).toBeUndefined();
  });

  // Bozuk `girdi` tek işin sorunudur (tasarım §3): öbür işler koşar, burada reddedilmez.
  test("is_ici_bozuk_girdi_cagriyi_dusurmez", () => {
    expect(kabul({ aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { olmayan: 1 } }] })).toBe(true);
    for (const atif of ["", "atıf değil", "TBK m. 1 ve TBK m. 2"]) expect(kabul({ atiflar: [{ ad: "a1", atif }] }), atif).toBe(true);
    expect(kabul({ belgeler: [{ ad: "b1", tr_uri: "tr://rg/2026-12-18" }] })).toBe(true);
    for (const girdi of [undefined, null, "metin", ["x"]]) expect(redMetni({ aramalar: [{ ad: "k1", arac: "karar_ara", girdi }] })).toBe("aramalar.0.girdi: beklenen tür object");
  });

  test("uc_listede_ayni_ad_reddedilir", () => {
    const ciftler: [string, number][] = [["atiflar", 0], ["aramalar", 0], ["belgeler", 0]];
    for (const [birinci] of ciftler)
      for (const [ikinci] of ciftler) {
        const g = ornek();
        if (birinci === ikinci) g[birinci].push({ ...g[birinci][0] });
        else g[ikinci][0].ad = g[birinci][0].ad;
        expect(redMetni(g), `${birinci} + ${ikinci}`).toMatch(/\.ad: .*benzersiz/);
      }
  });

  test("ad_kalibi", () => {
    for (const ad of ["a", "a1", "aday-1", "k_2", "0123456789abcdef"]) expect(kabul({ atiflar: [{ ad, atif: "x" }] }), ad).toBe(true);
    for (const ad of ["", "A1", "ı1", "a 1", "a.1", "a1\n", "0123456789abcdefg"]) expect(redMetni({ atiflar: [{ ad, atif: "x" }] }), ad).toContain("atiflar.0.ad");
  });

  test("yirmi_bir_atif_reddedilir", () => {
    expect([ATIF_AZAMI, ARAMA_AZAMI, BELGE_AZAMI, IS_AZAMI, GIRDI_AZAMI_KARAKTER, ZARF_AZAMI_KARAKTER]).toEqual([20, 10, 10, 35, 8_000, 35_000]);
    expect(kabul({ atiflar: atiflar(20) })).toBe(true);
    expect(redMetni({ atiflar: atiflar(21) })).toContain("atiflar: en çok 20 öğe");
    const arama = (n: number) => Array.from({ length: n }, (_, i) => ({ ad: `k${i}`, arac: "karar_ara", girdi: {} }));
    expect(kabul({ aramalar: arama(10) })).toBe(true);
    expect(redMetni({ aramalar: arama(11) })).toContain("aramalar: en çok 10 öğe");
    const belge = (n: number) => Array.from({ length: n }, (_, i) => ({ ad: `b${i}`, kimlik: "bedesten:1" }));
    expect(kabul({ belgeler: belge(10) })).toBe(true);
    expect(redMetni({ belgeler: belge(11) })).toContain("belgeler: en çok 10 öğe");
    // Dökümün üst sınırı 35 işe göredir (`dokum.test.ts`: `ust_sinir_dort_bini_asmaz`): üç liste birlikte onu aşamaz.
    for (const [a, k, b] of [[20, 10, 5], [20, 5, 10], [15, 10, 10]] as const) expect(kabul({ atiflar: atiflar(a), aramalar: arama(k), belgeler: belge(b) }), `${a}+${k}+${b}`).toBe(true);
    expect(redMetni({ atiflar: atiflar(20), aramalar: arama(10), belgeler: belge(6) })).toContain("üç listede toplam en çok 35 iş olabilir");
  });

  test("alan_uzunluklari", () => {
    const atif = (ek: Json) => ({ atiflar: [{ ad: "a1", atif: "x", ...ek }] });
    expect(kabul(atif({ atif: "x".repeat(200), konu: "k".repeat(120) }))).toBe(true);
    expect(redMetni(atif({ atif: "x".repeat(201) }))).toContain("atiflar.0.atif: en çok 200 karakter");
    expect(redMetni(atif({ konu: "k".repeat(121) }))).toContain("atiflar.0.konu: en çok 120 karakter");
    const belge = (ek: Json) => ({ belgeler: [{ ad: "b1", ...ek }] });
    expect(redMetni(belge({ kimlik: "x".repeat(257) }))).toContain("belgeler.0.kimlik");
    expect(redMetni(belge({ tr_uri: "x".repeat(513) }))).toContain("belgeler.0.tr_uri");
    expect(redMetni(belge({ kimlik: "bedesten:1", sorgu: "x".repeat(251) }))).toContain("belgeler.0.sorgu");
  });

  test("izinsiz_arac_reddedilir", () => {
    for (const arac of ["resmi_gazete_ara", "karsi_tez_tara", "toplu_sorgu", "karar_getir", "kunye_dogrula", "uyum_kontrol"]) {
      expect(redMetni({ aramalar: [{ ad: "k1", arac, girdi: {} }] }), arac).toBe("aramalar.0.arac: geçersiz değer; yazılabilecekler: karar_ara, mevzuat_ara, kurum_karari_ara");
    }
  });

  // Ek söz (işin yeri, yazılabilecek araçlar) kendi iletisine gider: öbür türden sorunlar araya girince kaymaz.
  test("farkli_turde_sorunlarda_ileti_kendi_yerini_soyler", () => {
    const g: Json = { atiflar: [{ ad: "A1", atif: "x" }, { ad: "a2", atif: "x", tur: 1 }], aramalar: [{ ad: "k1", arac: "karar_getir", girdi: {} }], belgeler: [{ ad: "b1", kimlik: "bedesten:1", fazla: 1 }] };
    expect(redMetni(g)).toBe(
      [
        "atiflar.0.ad: 1–16 karakter olmalı; yalnız a-z, 0-9, _ ve - kullanılır",
        "atiflar.1: bilinmeyen alan: tur",
        "aramalar.0.arac: geçersiz değer; yazılabilecekler: karar_ara, mevzuat_ara, kurum_karari_ara",
        "belgeler.0: bilinmeyen alan: fazla",
      ].join("; "),
    );
  });

  test("sekiz_bin_karakteri_asan_reddedilir", () => {
    const g = (n: number): Json => ({ aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: "x".repeat(n) } }] });
    const pay = GIRDI_AZAMI_KARAKTER - JSON.stringify(g(0)).length;
    expect(JSON.stringify(g(pay)).length).toBe(8_000);
    expect(kabul(g(pay))).toBe(true);
    expect(redMetni(g(pay + 1))).toContain("8000 karakter");
  });

  // JSON.stringify yığını taşırır: «biraz sonra yeniden deneyin» değil, girdinin yanlış olduğu söylenir.
  test("derin_ic_ice_girdi_girdi_hatasidir", async () => {
    const derin = (n: number): Json => {
      let g: Json = {};
      for (let i = 0; i < n; i++) g = { a: g };
      return { aramalar: [{ ad: "k1", arac: "karar_ara", girdi: g }] };
    };
    expect(kabul(derin(500))).toBe(true);
    const sonuc = await topluSorguAraci(derin(20_000), ctx());
    expect(sonuc.isError).toBe(true);
    expect(JSON.stringify(sonuc.content)).toContain("bütün girdi en çok 8000 karakter");
  });

  // zod `__proto__` anahtarını sessizce düşürür: iş, ajanın yazmadığı bir girdiyle koşardı.
  test("proto_anahtari_sessizce_dusmez", () => {
    const oku = (girdi: string): Json => JSON.parse(`{"aramalar":[{"ad":"k1","arac":"karar_ara","girdi":${girdi}}]}`);
    expect(redMetni(oku('{"__proto__":{"a":1},"metin":"x"}'))).toBe("aramalar.0.girdi: __proto__ adlı alan yazılamaz");
    for (const girdi of ['{"constructor":1,"prototype":2,"toString":3}', '{"metin":{"__proto__":{"a":1}}}']) expect(JSON.stringify(topluGirdisiOku(oku(girdi))), girdi).toBe(JSON.stringify(oku(girdi)));
  });

  test("belgede_tr_uri_ve_kimlik_birlikte_reddedilir", () => {
    for (const belge of [{ ad: "b1", tr_uri: "tr://kanun/6098/m344", kimlik: "bedesten:1" }, { ad: "b1" }, { ad: "b1", sorgu: "kira" }]) expect(redMetni({ belgeler: [belge] })).toMatch(/belgeler\.0.*tam biri/);
  });

  test("bos_cagri_reddedilir", () => {
    for (const g of [{}, { atiflar: [] }, { atiflar: [], aramalar: [], belgeler: [] }]) expect(redMetni(g)).toContain("en az bir iş");
    expect(kabul({ ...ornek(), aramalar: [] })).toBe(true); // boş liste, öbürü doluysa sorun değil
  });

  // Atıf, konu ve sorgu dosyanın konusunu ele verir: ne iletide ne günlükte değeri geçer.
  test("hata_iletisi_ve_gunluk_deger_tasimaz", async () => {
    const GIZLI = "gizlisoz";
    const bozuklar: Json[] = [
      { atiflar: [{ ad: "a1", atif: GIZLI }, { ad: "a1", atif: GIZLI }] },
      { atiflar: [{ ad: GIZLI.toUpperCase(), atif: GIZLI }] },
      { atiflar: [{ ad: "a1", atif: GIZLI.repeat(30), konu: GIZLI.repeat(30) }] },
      { aramalar: [{ ad: "k1", arac: GIZLI, girdi: { [GIZLI]: GIZLI } }] },
      { aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { [GIZLI]: GIZLI.repeat(2_000) } }] },
      { aramalar: [{ ad: "k1", arac: "karar_ara", girdi: GIZLI }] },
      { belgeler: [{ ad: "b1", tr_uri: GIZLI, kimlik: GIZLI }] },
      { atiflar: GIZLI },
    ];
    for (const g of bozuklar) {
      const sonuc = await topluSorguAraci(g, ctx());
      expect(sonuc.isError).toBe(true);
      expect(JSON.stringify(sonuc).toLowerCase()).not.toContain(GIZLI);
    }
    const g = ornek();
    g.atiflar[0].atif = GIZLI;
    g.aramalar[0].girdi = { metin: GIZLI };
    expect((await topluSorguAraci(g, ctx())).isError ?? false).toBe(false);
    expect(gunluk.join("\n")).not.toContain(GIZLI);
  });
});

/** Aracın istemciye giden tanımı ve gerçek MCP yolundan bir çağrı. */
async function mcpIle<T>(is: (istemci: Client) => Promise<T>): Promise<T> {
  const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
  topluSorguKaydet(server, ctx());
  const istemci = new Client({ name: "toplu-sozlesme-testi", version: "0.0.0" });
  const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
  try {
    return await is(istemci);
  } finally {
    await istemci.close();
    await server.close();
  }
}

const ACIKLAMA =
  `İki ve daha çok madde, atıf ya da arama gerekiyorsa hepsini tek çağrıda isteyin; tek iş için tekli aracı kullanın. belgeler (en çok 10): maddenin adresi (tr://kanun/4721/m166) ya da kararın kimliği; aynı kanunun maddeleri canlı isteği paylaşır. atiflar (en çok 20): her öğe tek atıftır ("TBK m. 344", "3. HD 2020/1234 E. 2021/567 K."); atıfın yalnız varlığına ve künyesine bakılır: var olan ama yanlış yazılmış numara yakalanmaz, sözünüzü destekleyip desteklemediğini metninden siz okuyun. konu atıfla karşılaştırılmaz; yalnız atıf tutmazsa o konuda aday aranır. aramalar (en çok 10): arac ve o aracın girdisi, aynen. Üç listede toplam en çok 35 iş. Yanıtın başındaki dokum önce okunur: hangi iş yapıldı, hangisi yapılamadı, neden. Yapılamayan iş, boş dönen arama ve "bilinmiyor" hükmü "yok" demek değildir. kalanlar doluysa onu girdi olarak aynen yeniden gönderin. Adayın sözünüzü desteklediği doğrulanmamıştır: metnini okumadan kullanmayın. Bir çağrıda canlı kaynağa en çok 12 istek gider, bunun en çok 3'ü karar araması ya da okumasıdır; çok sayıda karar konusu birkaç çağrıya bölünür. Mevzuat konusu önce arşivde aranır. Sorgu ve metin günlüğe yazılmaz.`;

describe("toplu_sorgu: araç tanımı", () => {
  test("ust_duzeyde_anyof_yok", async () => {
    const [arac] = await mcpIle(async (i) => (await i.listTools()).tools);
    expect(arac!.name).toBe("toplu_sorgu");
    const sema = arac!.inputSchema as Json;
    for (const anahtar of ["anyOf", "oneOf", "allOf"]) expect(sema, anahtar).not.toHaveProperty(anahtar);
    expect(sema.type).toBe("object");
    expect(sema.additionalProperties).toBe(false);
    expect(sema.required ?? []).toEqual([]); // hangisi olursa olsun en az bir iş: açıklama ve sunucu söyler
    expect(Object.keys(sema.properties)).toEqual(["atiflar", "aramalar", "belgeler"]);
    expect([sema.properties.atiflar.maxItems, sema.properties.aramalar.maxItems, sema.properties.belgeler.maxItems]).toEqual([20, 10, 10]);
    expect(sema.properties.aramalar.items.properties.arac.enum).toEqual(["karar_ara", "mevzuat_ara", "kurum_karari_ara"]);
    for (const ad of ["atiflar", "aramalar", "belgeler"]) {
      expect(sema.properties[ad].items.additionalProperties, ad).toBe(false);
      expect(sema.properties[ad].items.properties.ad.pattern, ad).toBe("^[a-z0-9_-]{1,16}$");
    }
  });

  test("girdi_alani_acik_nesnedir", async () => {
    const [arac] = await mcpIle(async (i) => (await i.listTools()).tools);
    const { description: _aciklama, ...girdi } = (arac!.inputSchema as Json).properties.aramalar.items.properties.girdi;
    expect(girdi).toEqual({ type: "object", properties: {}, additionalProperties: {} }); // `propertyNames` yok: öbür araçların şemasında da yok
    expect((arac!.inputSchema as Json).properties.aramalar.items.required).toEqual(["ad", "arac", "girdi"]);
  });

  // Metin planın «Araç açıklaması»dır: her cümlesi bir yanlış okumayı önler, bir sözcüğü değişse de düşer.
  test("aciklama_plandaki_metindir", () => {
    const { description } = TOPLU_SORGU_TANIMI;
    expect([...description].length).toBeLessThanOrEqual(2_048);
    expect(description).toBe(ACIKLAMA);
    for (const [liste, azami] of [["atiflar", ATIF_AZAMI], ["aramalar", ARAMA_AZAMI], ["belgeler", BELGE_AZAMI]]) expect(description).toContain(`${liste} (en çok ${azami})`);
    // Alanın kendi açıklaması da aynı sınırı söyler: ajan «konuyu da verdim, sorunsuz dedi» diye okumasın.
    expect(TopluSorguGirdisi.shape.atiflar.unwrap().element.shape.konu.description).toBe("Atıf tutmazsa aday aranacak konu, 2–5 sözcük; atıfla karşılaştırılmaz. Yazılmazsa aday aranmaz.");
  });
});

describe("zarf: dokum, kalanlar, toplu_is", () => {
  const YENI = ["gecerli_toplu", "gecerli_toplu_erisilemedi", "gecerli_toplu_kayit_gelmedi"];

  test("dokum_yanitin_ilk_anahtari", async () => {
    for (const ad of YENI) {
      // Girdide sona konsa da çıktıda başa gelir: istemci yanıtı keserse döküm kalır.
      const { dokum, ...govde } = fixture(ad);
      const metin = JSON.stringify(Zarf.parse({ ...govde, dokum }));
      expect(metin.startsWith('{"dokum":'), ad).toBe(true);
      expect(Object.keys(JSON.parse(metin)).at(-1), ad).toBe("kalanlar");
    }
    const yanit: Json = await mcpIle((i) => i.callTool({ name: "toplu_sorgu", arguments: ornek() }));
    expect(yanit.content[0].text.startsWith('{"dokum":')).toBe(true);
  });

  test("toplu_is_dokumsuz_gecmez", () => {
    for (const ad of ["gecerli_toplu", "gecersiz_toplu_dokumsuz"]) {
      const { dokum: _dokum, ...veri } = fixture(ad);
      const sonuc = Zarf.safeParse(veri);
      expect(sonuc.success, ad).toBe(false);
      expect(sonuc.error!.issues.map((i) => i.path.join(".")), ad).toEqual(["dokum"]);
      expect(Zarf.safeParse({ ...veri, dokum: null }).success, ad).toBe(false);
    }
  });

  test("belge_sirasi_var_olan_belgeyi_gosterir", () => {
    const dene = (boz: (z: Json) => void): string[] => {
      const z = fixture("gecerli_toplu");
      boz(z);
      return Zarf.safeParse(z).error?.issues.map((i) => i.path.join(".")) ?? [];
    };
    const [a3, b1] = [2, 6];
    expect(dene(() => undefined)).toEqual([]);
    expect(dene((z) => (z.sonuclar[b1].belge_sirasi = 1))).toEqual([]);
    expect(dene((z) => (z.sonuclar[b1].belge_sirasi = 2))).toEqual([`sonuclar.${b1}.belge_sirasi`]);
    expect(dene((z) => (z.sonuclar[a3].adaylar.belge_sirasi = 2))).toEqual([`sonuclar.${a3}.adaylar.belge_sirasi`]);
    expect(dene((z) => (z.belgeler = []))).toEqual([`sonuclar.${a3}.adaylar.belge_sirasi`, `sonuclar.${b1}.belge_sirasi`]);
  });

  // `toplu_sorgu` çağrılmadığında hiçbir yanıtın baytı değişmez: yeni alanlar yazılmaz, eski alanların sırası aynıdır.
  test("eski_zarflar_gecerli_kalir", () => {
    const ESKI_ALANLAR = [
      "durum", "sebep", "uyari", "kaynak", "kaynaklar_durumu", "sorgu", "sorgu_yorumu", "toplam", "kapsam_notu", "sonuclar", "belgeler", "agent_action_hint", "olcum_zamani",
      "validity_signal", "bayatlik", "consensus_signal",
    ]; // prettier-ignore
    const eskiler = readdirSync(FIXTURELAR).filter((d) => d.startsWith("gecerli_") && !d.startsWith("gecerli_toplu"));
    expect(eskiler.length).toBeGreaterThanOrEqual(11);
    // `yakin_maddeler` yalnız onu taşıyan zarfta yazılır (konu aramasının kendi alanı).
    const YAKINLI = ESKI_ALANLAR.flatMap((a) => (a === "sonuclar" ? [a, "yakin_maddeler"] : [a]));
    for (const d of eskiler) expect(Object.keys(Zarf.parse(fixture(d.slice(0, -".json".length)))), d).toEqual(d === "gecerli_yakin_maddeler.json" ? YAKINLI : ESKI_ALANLAR);
  });

  test("eksik_is_uyarisiz_ve_kalansiz_gecmez", () => {
    const sorunlar = (boz: (z: Json) => void): string[] => {
      const z = fixture("gecerli_toplu");
      boz(z);
      return Zarf.safeParse(z).error?.issues.map((i) => i.path.join(".")) ?? [];
    };
    expect(sorunlar((z) => (z.uyari = []))).toEqual(["uyari"]);
    expect(sorunlar((z) => (z.kalanlar = null))).toEqual(["kalanlar"]);
    expect(sorunlar((z) => (z.dokum.istenen = 14))).toEqual(["dokum.istenen"]);
    expect(sorunlar((z) => (z.sonuclar[5].neden = null))).toEqual(["sonuclar.5.neden"]);
    expect(sorunlar((z) => (z.sonuclar[1].dogrulama.var = "bilinmiyor"))).toEqual(["sonuclar.1.adaylar"]);
  });

  test("toplu_eksik_ipucunu_dusurur", () => {
    expect(CAVEAT_UYARILARI).toContain("toplu_eksik");
    const z = { durum: "sonuc_var" as const, kaynaklar_durumu: [] };
    expect(ajanIpucu({ ...z, uyari: [] })).toBe("auto_proceed");
    expect(ajanIpucu({ ...z, uyari: ["toplu_eksik"] })).toBe("proceed_with_caveat");
    expect(ajanIpucu({ ...z, uyari: ["toplu_eksik", "kaynaklar_celisiyor"] })).toBe("require_human_review");
  });

  // `sorgu` girdiyi yinelemez, yalnız işlerin adlarını taşır (tasarım §10): girdi zaten `kalanlar`dadır ve yanıtın yarısını doldururdu.
  test("fixturedaki_kalanlar_girdidir_sorgu_yalniz_ad", () => {
    for (const ad of YENI) {
      if (fixture(ad).kalanlar === null) continue; // kayıt vermeyen kaynağa aynı girdi yeniden sorulmaz
      const { kalanlar, sorgu, dokum, sonuclar } = fixture(ad);
      expect(kabul(kalanlar), ad).toBe(true);
      expect(Object.keys(sorgu), ad).toEqual(["atiflar", "aramalar", "belgeler"]);
      const adlar = Object.values(sorgu).flat() as string[];
      for (const a of adlar) expect(a).toMatch(/^[a-z0-9_-]{1,16}$/);
      expect(adlar.length, ad).toBe(dokum.istenen);
      expect(adlar, ad).toEqual(expect.arrayContaining(sonuclar.map((s: Json) => s.ad)));
    }
  });
});

// Davranış `yurut.test.ts`tedir; burada yalnız her işi düşen çağrının sözleşmeye uyduğu aranır: ajan onu «kayıt yok» diye okumamalıdır.
describe("toplu_sorgu: hiçbir işi yapılamayan çağrı", () => {
  test("isler_kalanlarda_ve_zarf_gecerli", async () => {
    const zarf = await topluSorguZarfi(ctx(), ornek());
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", uyari: ["toplu_eksik"], toplam: null, sonuclar: [], belgeler: [], agent_action_hint: "proceed_with_caveat" });
    expect(zarf.dokum).toMatchObject({ istenen: 4, tam: 0, yarim: 0, yapilamayan: 4, gecersiz: 0 });
    expect(zarf.kalanlar).toEqual(ornek());
    expect(zarf.sorgu).toEqual({ atiflar: ["a1"], aramalar: ["k1"], belgeler: ["b1", "b2"] });
    expect(kabul(zarf.kalanlar)).toBe(true);
  });

  test("dokum_yokluk_bildirmez", async () => {
    const { satirlar } = (await topluSorguZarfi(ctx(), ornek())).dokum!;
    for (const s of satirlar) expect(s.replaceAll("«yok»", "")).not.toMatch(/yok|bulunama|0 kayıt/iu);
    expect(satirlar.filter((s) => s.includes("YAPILAMADI"))).toHaveLength(4);
  });

  test("girdi_hatasi_zarf_degil_istisnadir", async () => {
    await expect(topluSorguZarfi(ctx(), {})).rejects.toBeInstanceOf(GirdiHatasi);
  });
});
