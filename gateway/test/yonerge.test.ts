// Sunucunun ajana genel yönergesi (`src/yonerge.ts`, MCP `initialize` yanıtındaki `instructions`): uzunluk, ilk 500 karakter ve metnin araçlarla bağı.
//
// Yönerge elle yazılır, araçlar değişir. Metin sessizce eskimesin diye buradaki testler onu kapının gerçekten kaydettiği araçlara bağlar: metindeki her örnek çağrı
// ayrıştırılır, aracın `tools/list`te yayımlanan şemasından ve kendi sıkı zod şemasından geçirilir; metindeki her araç ve alan adı kayıtlı olmalıdır.
// `initialize` yanıtının bu metni taşıdığı `iskelet.workers.test.ts`'tedir (`index.ts` yalnız Workers'ta yüklenir). Ağ yok.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import Ajv2020 from "ajv/dist/2020.js";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { z } from "zod";

import { araclariKaydet } from "../src/araclar";
import { HesaplaGirdisi } from "../src/araclar/hesapla";
import { KararGetirGirdisi } from "../src/araclar/karar";
import { KarsiTezGirdisi } from "../src/araclar/karsi-tez";
import { KurumKarariAraGirdisi, KurumKarariGetirGirdisi } from "../src/araclar/kurum-karari";
import { MevzuatAraGirdisi, MevzuatGetirGirdisi } from "../src/araclar/mevzuat";
import { derinlikSec } from "../src/araclar/ortak";
import { TOPLU_ARAMA_ARACLARI, TopluSorguGirdisi } from "../src/araclar/toplu-sorgu";
import { SemaTaraGirdisi, UyumKontrolGirdisi } from "../src/araclar/uyum";
import { atiflariAyiklaDetay } from "../src/atif-ayikla";
import type { Env } from "../src/env";
import { KararAraGirdisi } from "../src/federasyon";
import { MAHKEME_DUZEYLERI, VARSAYILAN_DUZEYLER } from "../src/karar-sabitleri";
import { KunyeDogrulaGirdisi } from "../src/kunye-dogrula";
import { kvkkKararKimligiCoz } from "../src/kurul-kvkk";
import { manifestler } from "../src/manifestler";
import { ayristir } from "../src/tr-uri";
import { trKucuk } from "../src/turkce";
import { SUNUCU_YONERGESI, sunucuYonergesi } from "../src/yonerge";
import { AGENT_ACTION_HINTLERI } from "../src/zarf";

type Json = any;
type Cagri = { ad: string; ham: string; girdi: Record<string, Json> };

/** Claude Code'un v2.1.296'dan eski sürümleri sunucu yönergesini bu uzunlukta keser (sonrakiler 4.096 karakterde); kesilen kuralı ajan hiç görmez. */
const YONERGE_AZAMI = 2_048;
const ILK_BOLUM = 500;

/** Yönergede örneği verilen her aracın kendi sıkı girdi şeması. */
const SIKI_SEMALAR: Readonly<Record<string, z.ZodType>> = {
  hesapla: HesaplaGirdisi,
  karar_ara: KararAraGirdisi,
  karar_getir: KararGetirGirdisi,
  karsi_tez_tara: KarsiTezGirdisi,
  kunye_dogrula: KunyeDogrulaGirdisi,
  kurum_karari_ara: KurumKarariAraGirdisi,
  kurum_karari_getir: KurumKarariGetirGirdisi,
  mevzuat_ara: MevzuatAraGirdisi,
  mevzuat_getir: MevzuatGetirGirdisi,
  sema_tara: SemaTaraGirdisi,
  toplu_sorgu: TopluSorguGirdisi,
  uyum_kontrol: UyumKontrolGirdisi,
};

const DIZGE = /"(?:[^"\\]|\\.)*"/g;

/** `bas`tan başlayan argüman listesinin kapanış ayracının yeri; dizgelerin içindeki ayraçlar sayılmaz. */
function kapanis(metin: string, bas: number): number {
  let derinlik = 1;
  for (const m of metin.slice(bas).matchAll(/"(?:[^"\\]|\\.)*"|[()]/g)) {
    if (m[0] === "(") derinlik += 1;
    if (m[0] === ")") derinlik -= 1;
    if (derinlik === 0) return bas + m.index;
  }
  throw new Error(`kapanmayan çağrı: ${metin.slice(bas, bas + 60)}`);
}

/** Metindeki `ad(alan: değer, …)` çağrıları, metin sırasıyla. Değerler JSON'dur; dizge dışında bırakılmış bir yer tutucu (`{…}`) ayrıştırılamaz ve hata fırlatır. */
function cagrilar(metin: string): Cagri[] {
  const bulunan: Cagri[] = [];
  const baslangic = /([a-z0-9_]+)\(/g;
  for (let m = baslangic.exec(metin); m !== null; m = baslangic.exec(metin)) {
    const bas = m.index + m[0].length;
    const son = kapanis(metin, bas);
    const ham = metin.slice(bas, son);
    const govde = ham.replace(/"(?:[^"\\]|\\.)*"|([a-z_][a-z0-9_]*)\s*:/g, (parca: string, alan?: string) => (alan === undefined ? parca : `"${alan}":`));
    bulunan.push({ ad: m[1]!, ham: `${m[1]}(${ham})`, girdi: JSON.parse(`{${govde}}`) as Record<string, Json> });
    baslangic.lastIndex = son;
  }
  return bulunan;
}

const cagri = (ad: string): Cagri[] => cagrilar(SUNUCU_YONERGESI).filter((c) => c.ad === ad);

/** JSON Schema'daki bütün alan adları (iç içe nesneler dahil). */
function alanAdlari(sema: Json, bulunan: Set<string> = new Set()): Set<string> {
  if (Array.isArray(sema)) for (const s of sema) alanAdlari(s, bulunan);
  else if (sema !== null && typeof sema === "object") {
    if (sema.properties !== null && typeof sema.properties === "object") for (const ad of Object.keys(sema.properties)) bulunan.add(ad);
    for (const s of Object.values(sema)) alanAdlari(s, bulunan);
  }
  return bulunan;
}

const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
const istemci = new Client({ name: "yonerge-testi", version: "0.0.0" });
const araclar = new Map<string, Json>();

beforeAll(async () => {
  vi.stubGlobal("fetch", () => {
    throw new Error("ağ yasak");
  });
  araclariKaydet(server, { env: {} as Env, manifestler });
  const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
  for (const t of (await istemci.listTools()).tools) {
    const { $schema: _taslak, ...sema } = t.inputSchema as Json; // araç şemaları draft-07 bildirir, Ajv2020 onu tanımaz; kısıtlar aynıdır
    araclar.set(t.name, sema);
  }
});

afterAll(async () => {
  await istemci.close();
  await server.close();
  vi.unstubAllGlobals();
});

describe("sunucu yönergesi: uzunluk ve ilk 500 karakter", () => {
  test("yonerge_2048_karakteri_asmaz", () => {
    expect(SUNUCU_YONERGESI.length).toBeLessThanOrEqual(YONERGE_AZAMI);
    expect(SUNUCU_YONERGESI).toBe(SUNUCU_YONERGESI.trim());
    expect(SUNUCU_YONERGESI).not.toContain("\r");
  });

  test("ilk_500_karakter_sunucuyu_ve_iki_en_sik_isi_anlatir", () => {
    const bas = SUNUCU_YONERGESI.slice(0, ILK_BOLUM);
    for (const soz of ["Türk hukuku", "mevzuat", "mahkeme ve kurul kararları", "süre hesabı", "eslesen_maddeler", "false ise yazmayın."]) expect(bas).toContain(soz);
    // Bu üç çağrının hiçbiri 500. karakterde bölünmez (bölünen çağrı ayrıştırılamaz).
    expect(cagrilar(bas).map((c) => c.ad)).toEqual(["mevzuat_ara", "mevzuat_getir", "kunye_dogrula"]);
  });
});

describe("sunucu yönergesi: araçlarla bağı", () => {
  // Liste sabittir: ayrıştırıcı bir çağrıyı görmezse ya da metinden bir iş düşerse burada görünür.
  test("her_is_icin_ornek_cagri_vardir", () => {
    expect(cagrilar(SUNUCU_YONERGESI).map((c) => c.ad)).toEqual([
      "mevzuat_ara",
      "mevzuat_getir",
      "kunye_dogrula",
      "hesapla",
      "toplu_sorgu",
      "mevzuat_getir",
      "karar_ara",
      "karar_getir",
      "karsi_tez_tara",
      "kurum_karari_ara",
      "kurum_karari_getir",
      "uyum_kontrol",
      "sema_tara",
    ]);
  });

  test("her_ornek_cagri_aracin_semasindan_gecer", () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
    for (const c of cagrilar(SUNUCU_YONERGESI)) {
      const yayimlanan = araclar.get(c.ad);
      expect(yayimlanan, `${c.ad}: kayıtlı araç değil`).toBeDefined();
      const dogrula = ajv.compile(yayimlanan);
      expect(dogrula(c.girdi), `${c.ham}: ${ajv.errorsText(dogrula.errors)}`).toBe(true);
      const siki = SIKI_SEMALAR[c.ad];
      expect(siki, `${c.ad}: sıkı şeması bu testte tanımlı değil`).toBeDefined();
      const sonuc = siki!.safeParse(c.girdi);
      expect(sonuc.success, `${c.ham}: ${sonuc.success ? "" : sonuc.error.message}`).toBe(true);
    }
  });

  // Alt çizgili her söz kayıtlı bir araç, şemalardaki bir alan ya da bir ipucu değeridir (örneklerin dizgeleri dışında): yanlış yazılan ya da kaldırılan ad burada kalır.
  test("metindeki_her_arac_ve_alan_adi_gercektir", () => {
    const zarf = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "contract", "schemas", "zarf.schema.json"), "utf-8"));
    const alanlar = alanAdlari([...araclar.values(), zarf]);
    const bilinen = new Set<string>([...araclar.keys(), ...alanlar, ...AGENT_ACTION_HINTLERI]);
    const sozler = [...new Set(SUNUCU_YONERGESI.replace(DIZGE, "").match(/[a-z0-9]+(?:_[a-z0-9]+)+/g) ?? [])];
    expect(sozler.filter((s) => !bilinen.has(s))).toEqual([]);
    const araclarMetinde = new Set(SUNUCU_YONERGESI.replace(DIZGE, "").match(/[a-z0-9_]+/g)?.filter((s) => araclar.has(s))); // `hesapla`nın adında alt çizgi yoktur
    expect([...araclarMetinde].sort()).toEqual(Object.keys(SIKI_SEMALAR).sort()); // eski adlar (v1) yönergede yoktur: kendi açıklamaları söyler
    for (const alan of ["uyari", "agent_action_hint", "tr_uri", "resmi_link", "eslesen_maddeler", "var", "kunye_eslesir", "daire", "mahkeme_duzeyi", "kimlik", "dokum"]) {
      expect(SUNUCU_YONERGESI, alan).toMatch(new RegExp(`(?<![\\p{L}_])${alan}(?![\\p{L}_])`, "u"));
      expect(alanlar.has(alan), `${alan}: şemalarda yok`).toBe(true);
    }
  });
});

describe("sunucu yönergesi: şemaların sınayamadığı sözler", () => {
  // Kural cümleleri bütün yazılır: tek sözcüğü değişen kural (`verin` → `vermeyin`) tersini söyler.
  test("kurallar_metinde_durur", () => {
    for (const soz of [
      "Maddeler eslesen_maddeler'de; metni: mevzuat_getir(",
      "Bütün taslak verilebilir. Kanun, Yargıtay ve Danıştay atfı, var ve kunye_eslesir true ise vardır; sözünüzü destekliyor mu, metnine bakın. false ise yazmayın.",
      "Konu tırnaklı 2–4 sözcük; daire, daire alanına.",
      '\n- Birden çok madde, atıf ya da arama: tek toplu_sorgu(belgeler:[{ad:"a",tr_uri:"tr://kanun/4721/m166"},{ad:"b",tr_uri:"tr://kanun/4721/m174"}]). Önce dokum\'u okuyun.\n',
      "\n- Tek madde: mevzuat_getir(",
      '\n- Kurul kararı, genelge: kurum_karari_ara(kurum:"kvkk",',
      "\n- Farklı sonuçlu kararlar, maddenin istisnası, makaleler: karsi_tez_tara(",
      "Sayıyı paydasıyla yazın.",
      "Metni kimlikle: karar_getir(",
      "Kararda bitişik 1–3 sözcük; metni kimlikle: kurum_karari_getir(",
      "Yazılımın katalogdaki yükümlülükleri: uyum_kontrol(",
      "Şeması: sema_tara(",
      "- Son gün, en geç ne zaman, kaç gün, süre doldu mu: önce hesapla(",
      "Gün sayısını ezberden yazmayın.",
      "- Konu araması sözcüklere bakar: madde uymuyorsa kanunun diliyle arayın.",
      "- uyari ve agent_action_hint'e uyun (proceed_with_caveat: çekinceyi yazın; require_human_review: insana danışın).",
      '- Boş arama, erişilemeyen kaynak ve "bilinmiyor" ne varlık ne yokluk kanıtıdır.',
      "- Kararın özetine değil metnine dayanın.",
      "- Kullanıcıya künye, varsa resmi_link verin; tr_uri değil.",
      "- Yanıtlar hukuki görüş değildir.",
    ]) {
      expect(SUNUCU_YONERGESI).toContain(soz);
    }
  });

  // `kunye_dogrula` atıfın varlığına bakar, sözü desteklediğine bakmaz: kira tespiti için yanlış yazılan `TBK m. 347` de iki `true` alır. Yanıtın kesinliğini söyleyen söz ajanı bu yüzden yanıltır.
  test("yonerge_guvence_vermez", () => {
    expect(trKucuk(SUNUCU_YONERGESI)).not.toMatch(/kesin|garanti|güvenilir|eksiksiz|doğrulanmış|doğrudur|uygundur/u);
  });

  // Değer dizidir: `mahkeme_duzeyi: "anayasa"` reddedilir. Uyuşmazlık Mahkemesi yalnız kaynağı etkinken sayılır.
  test.each(["aktif", "olculecek"])("mahkeme_duzeyi_sozu_kodun_degerleridir: uyusmazlik %s", (durum) => {
    const m = structuredClone(manifestler);
    m.kaynaklar.uyusmazlik.durum = durum;
    const diziler = /Yalnız Yargıtay ve Danıştay aranır; öbürleri için mahkeme_duzeyi: ([^.]+)\./u.exec(sunucuYonergesi(m))?.[1] ?? "";
    const duzeyler = (diziler.match(/\[[^\]]*\]/gu) ?? []).map((dizi) => JSON.parse(dizi) as string[]);
    for (const mahkeme_duzeyi of duzeyler) expect(KararAraGirdisi.safeParse({ metin: "kira", mahkeme_duzeyi }).success, JSON.stringify(mahkeme_duzeyi)).toBe(true);
    expect(VARSAYILAN_DUZEYLER).toEqual(["yuksek_yargi"]);
    expect([...VARSAYILAN_DUZEYLER, ...duzeyler.flat()].sort()).toEqual(MAHKEME_DUZEYLERI.filter((d) => durum === "aktif" || d !== "uyusmazlik").sort());
  });
});

// Şemadan geçen örnek yine de boş ya da yanıltıcı olabilir; burada her örneğin anlattığı işi gerçekten istediği sınanır.
describe("sunucu yönergesi: örnekler anlattıkları işi ister", () => {
  // Konu sözleri ölçülerek seçildi (23 Aralık 2026, 1.140 mevzuatlık yerel arşiv). `haksız fiil zamanaşımı`: ilk kayıt 6098, ilk maddesi 72'dir ve metni `mevzuat_getir` örneğinin istediği maddedir.
  // Söz değişirse yeniden ölçülür: sıra arşivin metnine bağlıdır, buradaki testler onu göremez.
  test("konu_ornegi_ile_madde_ornekleri_birbirini_tutar", () => {
    const [konudan, bilinen, ...baska] = cagri("mevzuat_getir");
    expect(baska).toEqual([]);
    expect(cagri("mevzuat_ara").map((c) => c.girdi)).toEqual([{ ifade: "haksız fiil zamanaşımı" }]);
    expect(ayristir(konudan!.girdi.tr_uri)).toEqual({ tur: "kanun", parcalar: { no: "6098", madde: "72" } });
    expect(bilinen!.girdi).toEqual({ mevzuat_no: "6098", madde: "344" });
  });

  // Yazılmayan `depth`in varsayılanı araca ve isteğe göre değişir; ajan örneği kopyalayınca iskelet değil metin almalıdır. Tek madde isteğinde varsayılan zaten metindir (`mevzuat_getir` örnekleri), kararda iskelettir.
  test("getir_ornekleri_metni_getirir", () => {
    for (const c of cagri("mevzuat_getir")) {
      const madde = c.girdi.madde ?? (ayristir(c.girdi.tr_uri) as Json).parcalar.madde;
      expect(madde, `${c.ham}: maddesiz istek iskelet döner`).toBeTruthy();
      expect(derinlikSec(c.girdi, true), c.ham).toBe("full");
    }
    for (const c of cagri("karar_getir")) expect(c.girdi.depth, c.ham).toBe("full");
  });

  // Yönerge kanunun diline örnek vermez: ajan onu arama alanının kendi açıklamasında okur.
  test("kanun_dili_ornegi_alanin_aciklamasindadir", () => {
    expect(araclar.get("mevzuat_ara").properties.kanun_dili.description).toContain("boşanmada mal paylaşımı için: mal rejiminin tasfiyesi");
  });

  // Toplu iş karşı görüş taraması koşmaz: yönerge onu toplu işin içinde göstermez.
  test("karsi_tez_toplu_iste_gosterilmez", () => {
    expect(TOPLU_ARAMA_ARACLARI).not.toContain("karsi_tez_tara");
    for (const c of cagri("toplu_sorgu")) expect(c.ham).not.toContain("karsi_tez");
  });

  test("dogrulama_ornegindeki_atif_ayiklanir", () => {
    const { atiflar } = atiflariAyiklaDetay(cagri("kunye_dogrula")[0]!.girdi.metin);
    expect(atiflar).toMatchObject([{ tur: "kanun", no: "6098", madde: "344" }]);
  });

  // Ajan denemelerinde on ajandan altısı maddeleri tek tek istedi (24 Aralık 2026): örnek bu yüzden iki maddedir. Her öğe tek maddedir, ajan örneği çoğaltır.
  test("toplu_ornegindeki_her_oge_tek_maddedir", () => {
    const [{ girdi }, ...baska] = cagri("toplu_sorgu") as [Cagri, ...Cagri[]];
    expect(baska).toEqual([]);
    expect(Object.keys(girdi)).toEqual(["belgeler"]);
    expect(girdi.belgeler.map((b: Json) => ayristir(b.tr_uri))).toEqual(["166", "174"].map((madde) => ({ tur: "kanun", parcalar: { no: "4721", madde } })));
  });

  test("karar_ornegi_tirnakli_iki_dort_sozcuktur", () => {
    const metin: string = cagri("karar_ara")[0]!.girdi.metin;
    expect(metin).toMatch(/^"[^"]+"$/);
    const sozcukler = metin.slice(1, -1).split(" ");
    expect(sozcukler.length).toBeGreaterThanOrEqual(2);
    expect(sozcukler.length).toBeLessThanOrEqual(4);
    expect(metin).not.toMatch(/emsal|içtihat|yargıtay/iu);
  });

  test("karsi_tez_ornegi_konu_ve_maddeyi_birlikte_verir", () => {
    expect(cagri("karsi_tez_tara").map((c) => c.girdi)).toEqual([{ konu: "tahliye taahhüdü", maddeler: [{ kanun_no: "6098", madde: "352" }] }]);
  });

  test("kurul_ornegi_acik_bir_kaynaktir", () => {
    const { kurum, sorgu } = cagri("kurum_karari_ara")[0]!.girdi;
    expect((manifestler.kaynaklar as Json)[kurum]?.durum).toBe("aktif");
    expect(sorgu.split(" ").length).toBeLessThanOrEqual(3);
    // Arama sonucunun `kimlik`i `karar_id` alanına yazılır.
    expect(kvkkKararKimligiCoz(cagri("kurum_karari_getir")[0]!.girdi.karar_id.replace("…", "2024-2196"))).not.toBeNull();
  });

  // Sonucun ne olduğu süre dosyalarının yayında olup olmadığına bağlıdır (`araclar/hesapla.test.ts`); burada örneğin geçerli ve ağsız olduğu sınanır.
  test("sure_ornegi_agsiz_calisir", async () => {
    expect(cagri("hesapla").map((c) => c.girdi)).toEqual([{ sure: "cayma", baslangic: "2026-12-01" }]);
    const sonuc: Json = await istemci.callTool({ name: "hesapla", arguments: cagri("hesapla")[0]!.girdi });
    expect(sonuc.isError ?? false, sonuc.content[0].text.slice(0, 200)).toBe(false);
    expect(JSON.parse(sonuc.content[0].text).sonuclar[0]).toMatchObject({ tip: "hesap", sure: "cayma" });
  });

  test("proje_ornekleri_agsiz_calisir_ve_bulgu_doner", async () => {
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const sonuc: Json = await istemci.callTool({ name: ad, arguments: cagri(ad)[0]!.girdi });
      expect(sonuc.isError ?? false, `${ad}: ${sonuc.content[0].text.slice(0, 200)}`).toBe(false);
      const zarf = JSON.parse(sonuc.content[0].text);
      expect(zarf.durum, ad).toBe("sonuc_var");
      expect(zarf.sonuclar[0].yukumlulukler.length, ad).toBeGreaterThan(0);
      // Örnek şema ve örnek paket gerçekten işaretlenir: ajan işaret vermeyen bir örnekten aracın ne yaptığını öğrenemez.
      if (ad === "sema_tara") for (const isaret of ["tckn", "openai"]) expect(JSON.stringify(zarf.sonuclar[0].sema_isaretleri)).toContain(isaret);
    }
  });
});
