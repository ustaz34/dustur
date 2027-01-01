// `hesapla` aracı (süre hesaplayıcısı planı, Görev 9): girdi, açıklama, zarf, günlük. Hesabın kendisi `test/hesap/`te sınanır.
//
// Gömülü katalog (`src/uretilen/sureler.json`) gerçek tarih verir; tarihli yol ayrıca Görev 8'in örnek kataloğuyla ve gerçek dosyalardan kurulan katalogla, yayında olmayan süre taslaklı katalogla sınanır. Ağ yok.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { araclariKaydet } from "../../src/araclar";
import { HESAPLA_TANIMI, hesaplaAraci, HesaplaGirdisi, hesaplaZarfi } from "../../src/araclar/hesapla";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { Env } from "../../src/env";
import { girdiDogrula, GirdiHatasi, type FederasyonBaglami } from "../../src/federasyon";
import { HESAP_SURELERI, SURE_SECENEKLERI, type Gun, type HesapGirdisi, type HesapSuresi, type SureKaydi, type SureSecenegi } from "../../src/hesap/tipler";
import { girdiSorunlari, sureHesapla } from "../../src/hesap/yurut";
import { manifestler } from "../../src/manifestler";
import { trKucuk } from "../../src/turkce";
import { SUNUCU_YONERGESI } from "../../src/yonerge";
import { Zarf } from "../../src/zarf";
import { BUGUN, dosya, gercekKatalog, gercekKurallar, ornekArsiv, ornekKatalog, ornekKurallar } from "../hesap/ornek-katalog";
import { yasakSozBul } from "../yardimci/yasak-sozler";
import { ARAC_ONEKI } from "../../src/araclar/ortak";

type Json = any;

const SIMDI = Date.parse(`${BUGUN}T09:00:00Z`);
const baglam = (ek: { simdi?: number; arsiv?: ArsivBaglami | null } = {}): FederasyonBaglami =>
  ({ env: {}, manifestler, arsiv: ek.arsiv ?? null, saat: { simdi: () => ek.simdi ?? SIMDI, bekle: async () => undefined } }) as unknown as FederasyonBaglami;
const ORNEK = { katalog: ornekKatalog(), kurallar: ornekKurallar() };
/** `sureler/` dosyalarının kendisi: açıklamadaki sözler onlarla karşılaştırılır, tarihler onlardan çıkar. */
const GERCEK = { katalog: gercekKatalog(), kurallar: gercekKurallar() };
/** `cayma` taslağa çekilmiş gibi: derleyici taslak süreyi gömmez (`test/hesap/sureler-derleyici.test.ts`, `taslak_gomulmez`). */
const TASLAKLI = { ...GERCEK, katalog: { ...GERCEK.katalog, sureler: GERCEK.katalog.sureler.filter((s) => s.sure !== "cayma") } };
const sureDosyasi = (sure: HesapSuresi): SureKaydi => GERCEK.katalog.sureler.find((s) => s.sure === sure)!;
const bayt = (deger: unknown): number => new TextEncoder().encode(JSON.stringify(deger)).length;

/** Girdinin reddedildiği ileti (ajanın göreceği metin); kabul edilirse test düşer. */
function redMetni(girdi: unknown): string {
  try {
    girdiDogrula(HesaplaGirdisi, girdi);
  } catch (hata) {
    if (hata instanceof GirdiHatasi) return hata.message;
    throw hata;
  }
  throw new Error(`kabul edildi: ${JSON.stringify(girdi)}`);
}
const metin = (sonuc: Json): string => sonuc.content[0].text;

/** `hesapla`nın istemciye giden kaydı. */
async function yayimlanan(): Promise<Json> {
  const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
  araclariKaydet(server, { env: {} as Env, manifestler });
  const istemci = new Client({ name: "hesapla-testi", version: "0.0.0" });
  const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(sunucuUcu), istemci.connect(istemciUcu)]);
    return (await istemci.listTools()).tools.find((t) => t.name === "hesapla");
  } finally {
    await istemci.close();
    await server.close();
  }
}

/** Aracı, gömülü süre kataloğunun yerine verilen katalogla yeniden yükler. */
async function katalogla(katalog: unknown): Promise<typeof hesaplaAraci> {
  vi.resetModules();
  vi.doMock("../../src/uretilen/sureler.json?raw", () => ({ default: katalog }));
  return (await import("../../src/araclar/hesapla")).hesaplaAraci;
}

const gunluk: unknown[][] = [];
beforeEach(() => {
  gunluk.length = 0;
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
  for (const yol of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, yol).mockImplementation((...x) => void gunluk.push(x));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("../../src/uretilen/sureler.json?raw");
  vi.resetModules();
});

describe("hesapla: girdi", () => {
  const redsiz = (g: unknown): unknown => girdiDogrula(HesaplaGirdisi, g);

  test("gecerli_girdi_oldugu_gibi_gecer", () => {
    const dolu: HesapGirdisi = { sure: "idari_dava", baslangic: "2026-12-01", teblig: "elektronik", tatilde_gorulur: "hayir", mahkeme: "vergi" };
    expect(girdiDogrula(HesaplaGirdisi, dolu)).toEqual(dolu);
    expect(girdiDogrula(HesaplaGirdisi, { sure: "cayma", baslangic: "2026-12-01" })).toEqual({ sure: "cayma", baslangic: "2026-12-01" }); // yazılmayan koşul doldurulmaz
    for (const yanit_tarihi of ["2026-12-01", "yok"]) redsiz({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi });
  });

  test("gun_sayisi_kabul_edilmez", async () => {
    expect(redMetni({ sure: "cayma", baslangic: "2026-12-01", gun: 30 })).toContain("bilinmeyen alan: gun");
    const sonuc = await hesaplaAraci({ sure: "cayma", baslangic: "2026-12-01", gun: 30 }, baglam());
    expect(sonuc.isError).toBe(true);
    expect(metin(sonuc)).toMatch(/^Geçersiz girdi: /);
    expect(gunluk).toEqual([]);
  });

  test("olmayan_gun_reddedilir", () => {
    for (const baslangic of ["2026-02-30", "1.12.2026", "2026-12-1", "", "bugün"]) expect(redMetni({ sure: "cayma", baslangic }), baslangic).toMatch(/^baslangic: takvimde olan bir gün/);
    expect(redMetni({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "2026-11-31" })).toMatch(/^yanit_tarihi: /);
  });

  // Noktalı gün yazan yanıtı almıştır: aynı cümlede hem `yok` hem gün önerilmez.
  test("noktali_gunde_tek_oneri", () => {
    const yanitla = (yanit_tarihi: string) => redMetni({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi });
    expect(yanitla("31.12.2026")).toBe("yanit_tarihi: takvimde olan bir gün olmalı (YYYY-AA-GG): 2026-12-31 yazın");
    expect(yanitla("31.11.2026")).toBe("yanit_tarihi: takvimde olan bir gün olmalı (YYYY-AA-GG); yanıt gelmediyse yok yazın");
  });

  // Zarfın tarih kalıbı 0100–0999 yıllarını tanımaz: girdide yakalanmazsa ajan «Beklenmeyen hata… yeniden deneyin» görürdü.
  test("yanlis_yazilmis_yil_girdi_hatasidir", async () => {
    for (const baslangic of ["0226-12-01", "1899-12-31", "2101-01-01"]) {
      const sonuc = await hesaplaAraci({ sure: "cayma", baslangic }, baglam());
      expect(sonuc.isError, baslangic).toBe(true);
      expect(metin(sonuc), baslangic).toMatch(/^Geçersiz girdi: baslangic: yıl /);
    }
    expect(metin(await hesaplaAraci({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "0226-12-01" }, baglam()))).toMatch(/^Geçersiz girdi: yanit_tarihi: yıl /);
    for (const baslangic of ["1900-01-01", "2100-12-31"]) redsiz({ sure: "cayma", baslangic });
    expect(gunluk).toEqual([]);
  });

  test("yanit_erken_olamaz", () => {
    expect(redMetni({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "2026-11-09" })).toMatch(/^yanit_tarihi: .*önce olamaz$/);
    redsiz({ sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10", yanit_tarihi: "2026-11-10" });
  });

  test("listede_olmayan_deger_ve_eksik_alan_turkce_reddedilir", () => {
    for (const [alan, deger] of [["sure", "zamanasimi"], ["teblig", "kep"], ["tatilde_gorulur", true], ["mahkeme", "adli"]] as const)
      expect(redMetni({ sure: "cayma", baslangic: "2026-12-01", [alan]: deger }), alan).toContain(alan);
    expect(redMetni({ sure: "idari_para_cezasi", baslangic: "2026-12-01", kanun_no: "5326 sayılı" })).toMatch(/^kanun_no: /);
    expect(redMetni({ baslangic: "2026-12-01" })).toContain("sure");
    expect(redMetni({ sure: "cayma" })).toContain("baslangic");
  });

  // «Kaç gün» sorusunda başlangıç günü çoğu kez verilmez. Araç eksik olanı tek cümleyle söyler; gün uydurmaz, tarih vermez (araç seçimi sınavı, 26 Aralık 2026).
  test("eksik_baslangic_gunu_tek_cumleyle_soylenir", async () => {
    for (const sure of SURE_SECENEKLERI)
      for (const eksik of [{}, { baslangic: null }]) {
        const sonuc = await hesaplaAraci({ sure, ...eksik }, baglam());
        const soz = metin(sonuc);
        expect(sonuc.isError, sure).toBe(true);
        expect(soz, sure).toMatch(/^Geçersiz girdi: baslangic: başlangıç günü eksik/);
        expect(soz, sure).toContain("kullanıcıya sorun");
        expect(soz, sure).toContain("tahmin etmeyin");
        expect(soz, sure).not.toMatch(/beklenen tür|\d{4}-\d{2}-\d{2}|[.;] \p{Lu}|; |\.$/u); // tek cümle, tarih yok
        expect(yasakSozBul(soz), sure).toEqual([]);
      }
    expect(metin(await hesaplaAraci({ sure: "kabahat_cezasina_basvuru", kanun_no: "5326" }, baglam()))).toContain("(cezanın tebliğ edildiği ya da yüze karşı bildirildiği gün)");
    expect(metin(await hesaplaAraci({ sure: "hukuk_cevap_dilekcesi" }, baglam()))).toContain("(dava dilekçesinin davalıya tebliğ edildiği gün)");
    expect(gunluk).toEqual([]);
  });

  test("eksik_gunun_hangi_olay_oldugu_kesilmeden_yazilir", async () => {
    const soz = async (sure: string) => metin(await hesaplaAraci({ sure }, baglam()));
    for (const sure of ["hukuk_istinaf_temyiz", "idari_istinaf_temyiz"]) expect(await soz(sure), sure).toContain("tebliğ edildiği gün, dava vekille izleniyorsa vekile yapılan tebliğin günü)");
    expect(await soz("cayma")).toBe("Geçersiz girdi: baslangic: başlangıç günü eksik (sürenin başladığı gün, yönetmelik belirler, araç seçmez), kullanıcıya sorun, tahmin etmeyin");
    expect(await soz("idari_para_cezasi")).toContain("kanun_no");
    expect(await soz("odeme_emrine_itiraz")).toContain("borçluya tebliğ edildiği gün)");
  });

  // İki eksik iki ayrı yanıtta söylenirse ajan aracı üç kez çağırır.
  test("gunle_birlikte_eksik_kosul_da_ornek_cagriyla_soylenir", async () => {
    const soz = async (girdi: Json) => metin(await hesaplaAraci(girdi, baglam()));
    for (const [sure, alan, tarif, deger] of [
      ["idari_dava", "mahkeme", "idare ya da vergi", "idare"],
      ["kvkk_kurula_sikayet", "yanit_tarihi", "yanıtın günü, gelmediyse yok", "yok"],
    ] as const) {
      const yanit = await soz({ sure });
      expect(yanit, sure).toContain(`, ${alan} alanı da eksik, örnek: hesapla {`);
      const ornek = JSON.parse(/örnek: hesapla (\{.*\})$/u.exec(yanit)![1]!);
      expect(ornek, sure).toEqual({ sure, baslangic: "YYYY-AA-GG", [alan]: tarif });
      expect(tarif).toContain(deger); // tarifin söylediği değer tarih verir
      const ornekGirdi = { ...ornek, baslangic: "2026-12-01", [alan]: deger };
      expect((await hesaplaZarfi(baglam(), ornekGirdi, GERCEK)).sonuclar[0], sure).toMatchObject({ neden: null });
      expect(await soz({ sure, [alan]: ornekGirdi[alan] }), sure).not.toContain("alanı da eksik"); // yazılmışsa istenmez
    }
    for (const sure of ["cayma", "hukuk_cevap_dilekcesi", "listede_yok"]) expect(await soz({ sure }), sure).not.toContain("örnek:");
  });

  // Örnekteki tarif aynen gönderilirse ret iletisi ne yazılacağını söyler; tarih verilmez.
  test("tarif_aynen_gonderilirse_gecerli_degerler_soylenir", async () => {
    const soz = async (girdi: Json) => metin(await hesaplaAraci({ baslangic: "2026-12-01", ...girdi }, baglam()));
    expect(await soz({ sure: "idari_dava", mahkeme: "idare ya da vergi" })).toBe("Geçersiz girdi: mahkeme: idare ya da vergi yazın, bilmiyorsanız kullanıcıya sorun");
    expect(await soz({ sure: "kvkk_kurula_sikayet", yanit_tarihi: "yanıtın günü, gelmediyse yok" })).toMatch(/^Geçersiz girdi: yanit_tarihi: .*YYYY-AA-GG.*yok yazın/u);
    expect(await soz({ sure: "cayma", mahkeme: "idare" })).not.toContain("idare ya da vergi yazın"); // değer geçerli, alan bu sürede kullanılmaz
  });

  // 213'te kanun_no ile süre bulunmaz: gün sorulurken doğru yol da söylenir, ikinci çağrı boşa gitmez.
  test("gun_yokken_213_sorulursa_vergi_davasi_yolu_soylenir", async () => {
    const soz = async (girdi: Json) => metin(await hesaplaAraci(girdi, baglam()));
    for (const sure of ["idari_para_cezasi", "kabahat_cezasina_basvuru", "idari_dava"]) expect(await soz({ sure, kanun_no: "213" }), sure).toContain("vergi cezasında kanun_no yazmadan sure: idari_dava, mahkeme: vergi ile sorun");
    for (const girdi of [{ sure: "idari_para_cezasi", kanun_no: "5326" }, { sure: "idari_para_cezasi" }, { sure: "ceza_indirimli_odeme", kanun_no: "213" }]) expect(await soz(girdi), JSON.stringify(girdi)).not.toContain("vergi cezasında");
  });

  test("sure_alani_ek_alan_isteyenleri_bastan_soyler", () => {
    expect(HESAPLA_TANIMI.sema.shape.sure.description!.split("\n")[0]).toContain("idari_dava için mahkeme, kvkk_kurula_sikayet için yanit_tarihi alanı da zorunludur.");
  });

  test("gun_baska_alana_yazildiysa_kullaniciya_sorulmaz", async () => {
    for (const ek of [{ tarih: "2026-12-01" }, { teblig_tarihi: "01.12.2026" }, { gun: "1 Aralık 2026" }])
      for (const sure of ["cayma", "hukuk_istinaf_temyiz", "listede_yok"]) {
        const soz = metin(await hesaplaAraci({ sure, ...ek }, baglam()));
        expect(soz, sure).toContain("başka alana yazdığınız gün buysa baslangic alanına yazın");
        expect(soz, sure).not.toContain("kullanıcıya sorun");
        expect(soz, sure).toContain(`bilinmeyen alan: ${Object.keys(ek)[0]}`);
      }
    // Gün taşımayan yabancı alan ve kendi yerindeki başka gün başlangıç gününün yerini tutmaz.
    for (const girdi of [{ sure: "cayma", gun: 14 }, { sure: "cayma", kanun: "6502" }, { sure: "cayma", tarih: { toString: 1, valueOf: 1 } }, { sure: "kvkk_kurula_sikayet", yanit_tarihi: "2026-12-01" }])
      expect(metin(await hesaplaAraci(girdi, baglam())), JSON.stringify(girdi)).toContain("kullanıcıya sorun");
  });

  test("listede_olmayan_surede_gun_sayisi_da_eksiktir", async () => {
    const soz = metin(await hesaplaAraci({ sure: "listede_yok" }, baglam()));
    expect(soz).toMatch(/sürenin gün sayısı da araçta yok/);
    expect(soz).toContain("mevzuat_ara");
  });

  test("eksik_sure_soylenir_obur_sorunlar_kaybolmaz", async () => {
    expect(metin(await hesaplaAraci({ baslangic: "2026-12-01" }, baglam()))).toMatch(/^Geçersiz girdi: sure: hangi sürenin sorulduğu eksik[^;]*listede_yok[^;]*$/);
    expect(metin(await hesaplaAraci({}, baglam()))).toMatch(/sure: hangi sürenin sorulduğu eksik.*; baslangic: başlangıç günü eksik/);
    const gunlu = metin(await hesaplaAraci({ sure: "cayma", gun: 14 }, baglam()));
    expect(gunlu).toContain("baslangic: başlangıç günü eksik");
    expect(gunlu).toContain("bilinmeyen alan: gun");
    expect(metin(await hesaplaAraci({ sure: "zamanasimi", baslangic: "2026-12-01" }, baglam()))).toMatch(/^Geçersiz girdi: sure: geçersiz değer; yazılabilecekler: kvkk_basvuru_yaniti, [^;]*listede_yok[^;…]*$/); // 25'in altında: hepsi yazılır
  });

  // Gün ve numara denetimi tektir (`girdiSorunlari`); şema onu çağırır, kopyasını taşımaz.
  test("sorunlar_girdiSorunlarindan_gelir", () => {
    const kotu: HesapGirdisi = { sure: "kvkk_kurula_sikayet", baslangic: "2026-02-30", yanit_tarihi: "2026-13-01", kanun_no: "x" };
    expect(girdiSorunlari(kotu)).toHaveLength(3);
    expect(redMetni(kotu)).toBe(girdiSorunlari(kotu).join("; "));
  });
});

describe("hesapla: yayımlanan şema ve açıklama", () => {
  test("sema_siki_ve_sinirda", async () => {
    const { inputSchema } = await yayimlanan();
    expect(inputSchema.additionalProperties).toBe(false);
    expect(inputSchema.required).toEqual(["sure", "baslangic"]);
    expect(Object.keys(inputSchema.properties)).toEqual(["sure", "baslangic", "teblig", "tatilde_gorulur", "mahkeme", "kanun_no", "yanit_tarihi"]);
    expect(inputSchema.properties.sure.enum).toEqual([...SURE_SECENEKLERI]);
    expect(bayt(inputSchema)).toBeLessThanOrEqual(13_824);
    for (const [ad, alan] of Object.entries<Json>(inputSchema.properties)) expect(alan.description?.length ?? 0, ad).toBeGreaterThan(40);
  });

  // Kalıp yalnız yol gösterir, denetim `girdiSorunlari`ndadır: kalıbın reddettiğini araç da reddetmeli, aracın kabul ettiğini kalıp da kabul etmeli.
  test("yayimlanan_kaliplar_denetimle_ayni", async () => {
    const { sure: _s, ...alanlar } = (await yayimlanan()).inputSchema.properties;
    const TABAN = { sure: "kvkk_kurula_sikayet", baslangic: "2026-11-10" };
    const denemeler: [string, string[]][] = [
      ["baslangic", ["2026-11-10", "2100-12-31", "2026-11-1", "10.11.2026", "yok", ""]],
      ["yanit_tarihi", ["2026-11-10", "yok", "Yok", "gelmedi", "2026-11", ""]],
      ["kanun_no", ["5326", "6698", "1", "123456789", "0", "05326", "1234567890", "123456789012", "5326 sayılı", "53-26", ""]],
    ];
    for (const [alan, degerler] of denemeler)
      for (const deger of degerler) {
        expect(typeof alanlar[alan].pattern, alan).toBe("string");
        expect(new RegExp(alanlar[alan].pattern, "u").test(deger), `${alan}: ${JSON.stringify(deger)}`).toBe(HesaplaGirdisi.safeParse({ ...TABAN, [alan]: deger }).success);
      }
  });

  /** `sure` açıklamasındaki satır: o seçenekte `baslangic` alanına yazılacak gün. */
  function satir(sure: SureSecenegi): string {
    const aciklama = HESAPLA_TANIMI.sema.shape.sure.description!;
    return aciklama.split("\n").find((s) => s.startsWith(`${sure}: `))!.slice(sure.length + 2);
  }
  /** Satırın, başlangıç olayını anlatan bölümü ile neyin o seçenekle sorulmayacağını sayan listesi. */
  const bolumler = (sure: SureSecenegi): [olay: string, dislama: string] => {
    const [olay, dislama = ""] = satir(sure).split(" Şunlar için değil");
    return [olay!, dislama];
  };
  const kapsamaz = (sure: HesapSuresi): string => sureDosyasi(sure).kapsamaz.join(" ");

  test("sure_alani_her_secenegi_bir_kez_anlatir", () => {
    const aciklama = HESAPLA_TANIMI.sema.shape.sure.description!;
    expect(aciklama).toContain("aranan süre listede yoksa en yakınını seçmeyin, listede_yok yazın");
    const [giris, ...satirlar] = aciklama.split("\n"); // her seçenek kendi satırında
    expect(giris).toMatch(/Süreye göre baslangic alanına yazılacak gün:$/u);
    expect(satirlar.map((s) => s.split(": ")[0])).toEqual([...SURE_SECENEKLERI]);
    for (const s of SURE_SECENEKLERI) expect(satir(s), s).toMatch(/gün.*\.$/u);
    expect(bolumler("cayma")[0]).toBe("sürenin başladığı gün; yönetmelik belirler, araç seçmez, kullanıcıya sorun.");
    // Süre dosyası olmayan iki seçenek
    expect(satir("idari_para_cezasi")).toBe("cezanın tebliğ edildiği gün; süreyi araç kanun_no alanından bulur.");
    expect(satir("listede_yok")).toBe("aranan sürenin başladığı gün; hesap yapılmaz, araç ne yapılacağını söyler.");
  });

  /** Günü belirleyen sözler. Her biri hem süre dosyasının `baslangic_olayi` cümlesinde hem tablo satırında aranır: ikisinden biri başka bir olay söylerse test düşer. */
  const OLAY_SOZLERI: Record<HesapSuresi, string[]> = {
    kvkk_basvuru_yaniti: ["başvuru", "veri sorumlusuna ulaştığı gün"],
    kvkk_kurula_sikayet: ["veri sorumlusuna başvur", "yanit_tarihi alanına yazılır"],
    kvkk_kurula_belge: ["kurulun", "belge isteyen yazısının", "ulaştığı gün"],
    kvkk_kurul_karari_uygulama: ["kurul", "kararının", "tebliğ edildiği gün"],
    kvkk_standart_sozlesme_bildirimi: ["standart sözleşmenin imzalandığı gün"],
    cayma: ["başladığı gün", "yönetmelik belirler", "araç seçmez, kullanıcıya sorun"],
    mal_teslimi: ["sipariş", "satıcıya ulaştığı gün"],
    kvkk_cezasina_dava: ["kurulun", "para ceza", "tebliğ edildiği gün"],
    tuketici_cezasina_dava: ["6502 sayılı kanuna göre verilen", "para ceza", "yaptırım", "tebliğ edildiği gün"],
    kabahat_cezasina_basvuru: ["ceza", "tebliğ", "karşı bildirildiği"],
    ceza_indirimli_odeme: ["ceza", "tebliğ edildiği gün"],
    hukuk_cevap_dilekcesi: ["dava dilekçesinin davalıya tebliğ edildiği gün"],
    hukuk_istinaf_temyiz: ["gerekçeli kararın", "istinafa ya da temyize başvuracak tarafa tebliğ edildiği gün", "vekile yapılan tebliğin günü"],
    idari_dava: ["idari işlemin", "yazılı olarak", "tebliğ edildiği", "vergi davasında tebliğ yoksa 2577 m.7/2-b'de sayılan olayın günü"],
    idari_istinaf_temyiz: ["mahkeme kararının istinafa ya da temyize başvuracak tarafa tebliğ edildiği gün", "vekile yapılan tebliğin günü"],
    odeme_emrine_itiraz: ["icra dairesinin", "ödeme emrinin borçluya tebliğ edildiği gün"],
    ise_iade_arabuluculuk: ["yazılı fesih bildiriminin işçiye tebliğ edildiği gün", "ihbar süresinin bittiği gün yazılmaz"],
    ise_iade_davasi: ["işe iade için gidilen arabuluculukta anlaşma olmadığını gösteren son tutanağın düzenlendiği gün"],
    hakem_heyeti_itiraz: ["tüketici hakem heyeti kararının itiraz edecek tarafa tebliğ edildiği gün", "vekile yapılan tebliğin günü"],
  };
  const tasir = (m: string, sozler: string[]): boolean => sozler.every((soz) => trKucuk(m).includes(soz));

  test.each(HESAP_SURELERI)("baslangic_satiri_dosyadaki_olayi_soyler[%s]", (sure) => {
    for (const soz of OLAY_SOZLERI[sure]) {
      expect(tasir(sureDosyasi(sure).baslangic_olayi, [soz]), `dosya: ${soz}`).toBe(true);
      expect(tasir(satir(sure), [soz]), `satır: ${soz} <- ${satir(sure)}`).toBe(true);
      // «ulaştığı gün» sözünü «değil, gönderildiği gün» gibi bir ek bozar: günden sonra cümle biter ya da bölünür
      if (/gün(?:ü)?$/u.test(soz)) expect(trKucuk(satir(sure)).split(soz)[1], soz).toMatch(/^(?:[.,;]| \()/u);
    }
    expect(trKucuk(bolumler(sure)[0]), "olay cümlesi olumsuz").not.toContain("değil");
  });

  test("yer_degistiren_iki_satir_yakalanir", () => {
    for (const a of HESAP_SURELERI)
      for (const b of HESAP_SURELERI) if (a !== b) expect(tasir(satir(b), OLAY_SOZLERI[a]) && tasir(satir(a), OLAY_SOZLERI[b]), `${a} <-> ${b}`).toBe(false);
  });

  // Süresi daha kısa ya da başka olan işler bu altı süreyle sorulursa tarih yanlış, çoğu kez geç çıkar. Dışlama tek cümlelik bir listedir ve doğru seçeneği söyler; her sözü dosyanın `kapsamaz` alanında da aranır.
  test.each<[HesapSuresi, RegExp, string[]]>([
    [
      "idari_dava",
      /^: öbür idari para cezaları \(idari_para_cezasi yazın\); 6502 .* yaptırım \(tuketici_cezasina_dava yazın\); 6183 .* ve kanununda ayrı dava süresi yazan öbür işlemler \(listede_yok yazın\)\.$/u,
      ["idari para ceza", "idari_para_cezasi", "6502 sayılı kanuna göre verilen", "tuketici_cezasina_dava", "ödeme emri", "6183", "ivedi yargılama", "ihale, acele kamulaştırma", "2577 m.20/a", "merkezî ve ortak sınav", "m.20/b", "gümrük", "ceza", "itiraz", "4458 m.242", "sınır dışı etme", "6458 m.53/3", "2942 m.14", "dava süresi"],
    ],
    [
      "idari_istinaf_temyiz",
      /^, onlarda listede_yok yazın: ivedi .* kararın temyizi; .* kararına karşı başvuru \(.*\)\.$/u,
      ["ivedi yargılama", "2577 m.20/a", "merkezî ve ortak sınav", "m.20/b", "istinaf ya da temyiz isteminin", "reddi", "yapılmamış sayılması", "2577 m.45/2, m.48/6"],
    ],
    ["cayma", /^, onlarda listede_yok yazın: [^;]*\.$/u, ["taksitle satış sözleşmesinde cayma", "6502 m.17, m.18"]],
    ["ise_iade_arabuluculuk", /^, onlarda listede_yok yazın: [^;]*\.$/u, ["arabulucuya başvurmadan açılan davanın", "reddinden sonra", "4857 m.20/1", "büro", "yetki", "7036 m.3/9"]],
    ["ise_iade_davasi", /^, onlarda listede_yok yazın: [^;]*\.$/u, ["kıdem", "ihbar", "ücret ve izin alacağı", "arabuluculuk", "işyeri sendika temsilcisi", "işyerinde çalışmaya devam eden sendika", "yöneticisi", "6356 m.24"]],
    ["odeme_emrine_itiraz", /^, onlarda listede_yok yazın: /u, ["kambiyo", "çek, bono, poliçe", "kira", "tahliye", "2004 m.269", "6183 sayılı kanuna göre", "ödeme emri"]],
  ])("suresi_daha_kisa_olan_isler_dislanir[%s]", (sure, bicim, sozler) => {
    const [, dislama] = bolumler(sure);
    expect(dislama).toMatch(bicim);
    for (const soz of sozler) {
      expect(trKucuk(kapsamaz(sure)), `dosya: ${soz}`).toContain(soz);
      expect(trKucuk(dislama), `satır: ${soz}`).toContain(soz);
    }
  });

  // Yanıt gelmeden, gün yazılırken okunması gereken iki yönlendirme (4857 m.20/1 yazılı bildirimi varsayar; 6502 m.70/2)
  test("yazili_bildirim_yoksa_ve_iki_tebligde_hangi_gun", () => {
    expect(satir("ise_iade_arabuluculuk")).toContain("; yazılı bildirim yoksa işten çıkarıldığını öğrendiği gün; ");
    expect(sureDosyasi("ise_iade_arabuluculuk").varsayimlar.join(" ")).toContain("işten çıkarıldığını öğrendiği günü yazsın");
    expect(satir("hakem_heyeti_itiraz")).toMatch(/vekile yapılan tebliğin günü; tarafa da tebliğ edildiyse önceki gün, tebliğ yolları ayrıysa ikisi ayrı sorulur\.$/u);
  });

  // Maddenin dar ayrığı satırda da dar kalır: genişlerse kullanıcı boşuna tarihsiz kalır.
  test("dislama_maddeden_genis_degil", () => {
    // 2577 m.45/3: istinafın esastan reddi olağan temyiz süresine bağlıdır; yedi gün yalnız m.48/6 ve m.48/7'deki kararlar içindir
    expect(bolumler("idari_istinaf_temyiz")[1]).toContain("istinaf ya da temyiz isteminin esasa girilmeden reddi ya da yapılmamış sayılması kararına karşı başvuru (2577 m.45/2, m.48/6)");
    // 6100 m.346/2, m.366: hukuk davasında ret kararına karşı süre de iki haftadır
    expect(sureDosyasi("hukuk_istinaf_temyiz").uzunluk).toMatchObject({ deger: 2, birim: "hafta" });
    expect(bolumler("hukuk_istinaf_temyiz")[1]).toBe("");
    // 2577 m.20/A/1-a: ihaleden yasaklama kararı ivedi yargılamaya girmez
    expect(bolumler("idari_dava")[1]).toContain("ivedi yargılamaya giren işlem (yasaklama kararı dışında ihale, acele kamulaştırma gibi; 2577 m.20/A)");
    // 4458 m.242/4: itirazın reddine dava bu süreyledir; dışarıda kalan yalnız önceki itirazdır
    expect(bolumler("idari_dava")[1]).toContain("gümrük vergisine, cezasına ve kararına karşı dava açmadan önce yapılacak itiraz (4458 m.242)");
  });

  // 2004 m.269/1: ayrı ihtar ancak alacaklı tahliye de isterse ödeme emrine girer. Yalnız kira alacağı için gelen ödeme emri olağan yedi günlük süreye bağlıdır.
  test("olagan_kira_takibi_dislanmaz", () => {
    const [olay, dislama] = bolumler("odeme_emrine_itiraz");
    expect(olay).toMatch(/^ilamsız genel takipte .*; yalnız kira alacağı için gelen olağan ödeme emri de buradadır\.$/u);
    expect(sureDosyasi("odeme_emrine_itiraz").varsayimlar.join(" ")).toContain("ilamsız genel takip");
    expect(dislama).toContain("tahliye ihtarı da taşıyan kira takibi (2004 m.269)");
  });

  // Vergi Usul Kanunundaki cezanın davası vergi mahkemesinde, genel sürededir (213 m.377; 2577 m.7). Gümrük cezasında önce on beş günlük itiraz vardır (4458 m.242).
  test("vergi_cezasi_idari_davada_sorulur", async () => {
    const yol = (no: string) => GERCEK.katalog.ceza_yollari.find((c) => c.kanun_no === no)!;
    expect(yol("213")).toMatchObject({ ad: "Vergi Usul Kanunu", yol: "baska" });
    expect(yol("213").not).toContain("Vergi cezaları: vergi mahkemesinde dava açılır");
    expect(yol("4458").not).toContain("Önce on beş gün içinde üst makama itiraz");
    expect(bolumler("idari_dava")[0]).toContain("Vergi Usul Kanunundaki vergi cezasına dava da buradadır: mahkeme: vergi yazın, kanun_no alanını boş bırakın; gümrük cezası buraya girmez.");
    expect(HESAPLA_TANIMI.sema.shape.kanun_no.description).toContain("Ayrığı Vergi Usul Kanunundaki vergi cezasıdır: sure: idari_dava, mahkeme: vergi yazın, bu alanı boş bırakın. Gümrük cezası bu ayrığa girmez.");

    const VERGI: HesapGirdisi = { sure: "idari_dava", baslangic: "2026-11-30", teblig: "fiziki", mahkeme: "vergi" };
    const tarihi = async (g: HesapGirdisi): Promise<string | null> => ((await hesaplaZarfi(baglam(), g, GERCEK)).sonuclar[0] as Json).en_gec?.tarih ?? null;
    expect(await tarihi(VERGI)).toBe("2026-12-30");
    for (const kanun_no of ["213", "4458"]) expect(await tarihi({ ...VERGI, kanun_no }), kanun_no).toBeNull();
    const yonu = async (kanun_no: string) => ((await hesaplaZarfi(baglam(), { sure: "idari_para_cezasi", baslangic: "2026-11-30", kanun_no }, GERCEK)).sonuclar[0] as Json).ne_yapmali;
    expect(await yonu("213")).toContain('hesapla {"sure":"idari_dava","baslangic":"2026-11-30","mahkeme":"vergi"}');
    expect(await yonu("4458")).not.toContain("hesapla {");
  });

  // Tebliğle başlayan sürelerin dosyasındaki iki cümle şemada da durur: ajan onları yanıttan sonra değil, girdiyi yazarken okur.
  test("elektronik_ve_kapiya_yapistirma_gunu_alanlarda_yazar", () => {
    const { baslangic, teblig } = HESAPLA_TANIMI.sema.shape;
    const tebligli = GERCEK.katalog.sureler.filter((s) => s.kosullar.includes("teblig"));
    expect(tebligli).toHaveLength(12);
    const YAPISTIRMA = "kapıya yapıştırıldıysa yapıştırıldığı gün yazılır, zarfın alındığı gün değil";
    for (const { sure, baslangic_olayi } of tebligli) for (const soz of ["iletinin elektronik adrese ulaştığı gün", YAPISTIRMA]) expect(baslangic_olayi, sure).toContain(soz);
    expect(baslangic.description).toContain("Elektronik tebligatta iletinin elektronik adrese ulaştığı gün yazılır, tebliğ edilmiş sayıldığı gün değil; yalnız sayıldığı günü biliyorsanız teblig alanına bakın.");
    expect(baslangic.description).toContain("Bilmiyorsanız kullanıcıya sorun, tahmin etmeyin.");
    for (const cumle of [
      "elektronik: baslangic iletinin elektronik adrese ulaştığı gündür, beş günü araç ekler.",
      `fiziki: baslangic tebliğin yapıldığı gündür; ihbarname ${YAPISTIRMA}.`,
      "Elektronik tebligatın yalnız tebliğ edilmiş sayıldığı günü biliyorsanız o gün için fiziki yazın, yoksa beş gün iki kez eklenir.",
      "Yazılmazsa bilinmiyor sayılır, iki durum da hesaplanır.",
    ])
      expect(teblig.description).toContain(cumle);
  });

  // 6100 m.103/1-b, ç, ğ ve 2577 m.61/1. `hayir` geç tarih verir: ancak bilinerek yazılmalıdır.
  test("tatil_alani_emin_olmayana_hayir_yazdirmaz", () => {
    const { description } = HESAPLA_TANIMI.sema.shape.tatilde_gorulur;
    expect(description).toContain(
      "evet: 6100 m.103'teki işler (ör. işçinin açtığı dava, nafaka, velayet, çekişmesiz yargı) ya da çalışmaya ara vermeyen idare ya da vergi mahkemesi (2577 m.61/1: bölge idare mahkemesinin bulunduğu il merkezi dışında, yalnız bir idare ya da bir vergi mahkemesi olan yer).",
    );
    expect(description).toContain("hayir: yalnız böyle olmadığını biliyorsanız; icra mahkemesi, iflas ve konkordato kararlarına karşı istinaf ve temyizde hayir yazmayın.");
    expect(description).toContain("Emin değilseniz bu alanı boş bırakın: bilinmiyor sayılır, iki durum da hesaplanır.");
    for (const sure of ["hukuk_cevap_dilekcesi", "hukuk_istinaf_temyiz"] as const)
      for (const soz of ["işçinin açtığı dava, nafaka, velayet, çekişmesiz yargı", "6100 m.103/1", "Emin değilseniz hayir yazmayın"]) expect(kapsamaz(sure), sure).toContain(soz);
    expect(kapsamaz("hukuk_istinaf_temyiz")).toMatch(/İcra mahkemesi, iflas ve konkordato kararlarında .* hayir yazmayın/u);
    expect(kapsamaz("idari_dava")).toContain("Bölge idare mahkemesinin bulunduğu il merkezi dışında olup yalnız bir idare ya da bir vergi mahkemesi bulunan yerlerde mahkeme çalışmaya ara vermez (2577 m.61/1)");
  });

  test("mahkeme_ve_yanit_alanlari", () => {
    const { mahkeme, yanit_tarihi } = HESAPLA_TANIMI.sema.shape;
    expect(mahkeme.description).toBe("Yalnız idari_dava için, orada zorunlu: dava süresi iki mahkemede farklıdır. Danıştayda ilk derecede açılacak davada idare yazın. Bilmiyorsanız kullanıcıya sorun.");
    const { kosullar, uzunluk, uzunluk_vergi } = sureDosyasi("idari_dava");
    expect(kosullar).toContain("mahkeme");
    expect(uzunluk!.deger).not.toBe(uzunluk_vergi!.deger);
    expect(sureDosyasi("idari_dava").varsayimlar.join(" ")).toMatch(/Danıştayda ilk derecede açılan davada .* mahkeme alanına idare yazılır/u);
    expect(yanit_tarihi.description).toBe(
      "Yalnız kvkk_kurula_sikayet için, orada zorunlu: veri sorumlusunun yanıtının öğrenildiği gün (YYYY-AA-GG); yanıt gelmediyse yok yazın. Başvuru gününden (baslangic) önce olamaz.",
    );
    expect(sureDosyasi("kvkk_kurula_sikayet").baslangic_olayi).toContain("Yanıtı öğrendiği gün yanit_tarihi alanına yazılır; yanıt gelmediyse oraya yok yazılır.");
  });

  // 8, 9 ve 14 `kanun_no` yazılmadan da hesaplanır: kanunu sordurmak yalnız açıklamanın işidir.
  test("kanun_no_alani_kanunu_sordurur", () => {
    const { description } = HESAPLA_TANIMI.sema.shape.kanun_no;
    for (const soz of [
      "Soru para cezasıysa cezanın hangi kanundan verildiğini önce kullanıcıya sorun",
      "Bilinmiyorsa sure: idari_para_cezasi yazın ve bu alanı boş bırakın",
      "kvkk_cezasina_dava ve tuketici_cezasina_dava bu alan boşken de hesaplanır: kanunu sormadan seçmeyin.",
      "Para cezasını idari_dava ile sormayın: kanun_no yazılırsa araç tarih vermez, cezanın yolunu söyler; yazılmazsa ceza olduğunu göremez, cezaya uymayan bir tarih verebilir.",
      "Soru para cezası değilse yazmayın",
    ])
      expect(description).toContain(soz);
  });

  test("aciklama_sinirda", async () => {
    const { description, annotations, title } = await yayimlanan();
    expect(description).toBe(ARAC_ONEKI + HESAPLA_TANIMI.description);
    expect([title, annotations.readOnlyHint]).toEqual(["Son gün hesabı: itiraz, dava, cayma ve cevap süresi", true]);
    expect(description.length).toBeLessThanOrEqual(2_048);
    for (const soz of [
      "gün sayısını ezberden yazmayın, günü kendiniz saymayın",
      "Sürenin dolup dolmadığını ve kaç gün kaldığını söylemez: sonuç, verdiğiniz başlangıca ve yazılan kurala göre hesaplanan gündür",
      "kesin söz değildir",
      "İşi yapacak olan en erken güne, karşı tarafı bekleyen en geç güne göre davranır.",
      "teblig: elektronik ise baslangic iletinin adrese ulaştığı gündür, beş günü araç ekler.",
      "Tebliğ edilmiş sayıldığı günü biliyorsanız fiziki yazın.",
      "varsayimlar, belirsizlikler ve kapsamaz alanlarını kullanıcıya aktarın: tebliğin geçerliliği, eski hâle getirme, idari izin ve süreleri durduran kanunlar hesaba katılmaz.",
      "en_erken ve en_gec tarihlerinin ikisini de yazın, birini seçmeyin",
      "önce cezanın hangi kanundan verildiğini kullanıcıya sorun",
      "yerine kendi hesabınızı koymayın",
      "araç gün sayısı kabul etmez",
      "hukukçu onayı yoktur",
      "Yanıt hukuki görüş değildir.",
    ])
      expect(description).toContain(soz);
  });

  // İstemci aracı bu sözlerle bulur: açıklamada geçmeyen söz aramada çıkmaz.
  test("sorunun_sozleriyle_bulunur", async () => {
    const { description, title } = await yayimlanan();
    expect(description).toMatch(/^Düstur \(Türk hukuku\): Son gün ne zaman, en geç hangi gün, kaç gün var, süre doldu mu diye sorulduğunda çağırın\. /u);
    for (const soz of ["cayma süresi", "itiraz süresi", "istinaf ve temyiz süresi", "dava açma süresi", "cevap dilekçesi", "indirimli ödeme", "başvuruya yanıt", "işe iade davası", "arabulucuya başvuru", "tüketici hakem heyeti kararına itiraz"]) expect(description).toContain(soz);
    for (const soz of ["Son gün", "itiraz", "dava", "cayma", "süresi"]) expect(title).toContain(soz);
  });

  test("aciklama_sureleri_sayar", () => {
    const [, sayi, liste] = /listedeki (\d+) yasal süreyi kanundaki kurala göre sayar: (.*?)\. /u.exec(HESAPLA_TANIMI.description)!;
    expect(Number(sayi)).toBe(HESAP_SURELERI.length);
    for (const grup of ["KVKK (", "internetten satış (", "idari para cezası (", "dava ve icra (", "işten çıkarılma ("]) expect(liste).toContain(grup);
  });

  test("kesin_soz_ve_yasak_soz_yok", async () => {
    // «süre doldu mu» kullanıcının sorusudur; «süre doldu» hükümdür, hiçbir metinde geçmez
    const KESIN_SOZ = /son gün(?:ü)? şudur|süreniz (?:doldu|bitti|geçti)|süre (?:doldu|kaçtı)(?! mu)|kaçır(?:dınız|madınız)|hukukçu onaylı(?!\s*değil)/u;
    expect(["süre doldu mu diye", "süre doldu.", "süre doldu, muhatap"].map((m) => KESIN_SOZ.test(m))).toEqual([false, true, true]);
    const { description, title, inputSchema } = await yayimlanan();
    const metinler = [description, title, SUNUCU_YONERGESI, ...Object.values<Json>(inputSchema.properties).map((a) => a.description)];
    for (const m of metinler) {
      expect(yasakSozBul(m), m).toEqual([]);
      expect(trKucuk(m), m).not.toMatch(KESIN_SOZ);
    }
  });
});

describe("hesapla: zarf", () => {
  test("ipucu", async () => {
    const zarfi = async (g: HesapGirdisi, ab: ArsivBaglami | null = ornekArsiv()) => {
      const z = await hesaplaZarfi(baglam({ arsiv: ab }), g, ORNEK);
      expect(z.durum).toBe("sonuc_var");
      expect(z.kaynaklar_durumu).toEqual([{ kaynak: "hesap", durum: "tamam", sebep: null, toplam: null }]);
      expect([z.kaynak, z.toplam, z.sonuclar.length, z.sorgu]).toEqual(["hesap", 1, 1, g]);
      const [s] = z.sonuclar;
      if (s?.tip !== "hesap") throw new Error("hesap sonucu bekleniyordu");
      return { durum: s.durum, neden: s.neden, uyari: z.uyari, ipucu: z.agent_action_hint };
    };
    const TEK: HesapGirdisi = { sure: "odeme_emrine_itiraz", baslangic: "2026-12-23", teblig: "fiziki" };
    expect(await zarfi(TEK)).toEqual({ durum: "tek_tarih", neden: null, uyari: ["hukuki_gorus_degildir"], ipucu: "proceed_with_caveat" });
    expect(await zarfi(TEK, null)).toEqual({ durum: "tek_tarih", neden: null, uyari: ["hukuki_gorus_degildir", "metin_karsilastirilamadi"], ipucu: "proceed_with_caveat" });
    expect(await zarfi({ sure: "kvkk_cezasina_dava", baslangic: "2026-10-28" })).toEqual({ durum: "iki_tarih", neden: null, uyari: ["hukuki_gorus_degildir", "iki_tarih"], ipucu: "require_human_review" });
    expect(await zarfi({ sure: "listede_yok", baslangic: "2026-12-01" })).toEqual({ durum: "hesaplanamadi", neden: "sure_listede_yok", uyari: ["hukuki_gorus_degildir", "hesaplanamadi"], ipucu: "require_human_review" });
  });

  test("akisin_yaniti_eksiksiz_tasinir", async () => {
    const g: HesapGirdisi = { sure: "idari_para_cezasi", baslangic: "2026-10-13", teblig: "fiziki", kanun_no: "5326" };
    const akis = await sureHesapla(g, { ...ORNEK, bugun: BUGUN, ab: ornekArsiv() });
    expect(akis.notlar.length).toBeGreaterThan(0);
    const z = await hesaplaZarfi(baglam({ arsiv: ornekArsiv() }), g, ORNEK);
    expect(z.sonuclar).toEqual([{ tip: "hesap", ...akis.sonuc, validity_signal: null, bayatlik: null, consensus_signal: null }]);
    expect(z.uyari).toEqual(akis.uyarilar);
    expect(z.sorgu_yorumu.notlar).toEqual(akis.notlar);
    expect(Zarf.safeParse(z).success).toBe(true);
  });

  // Kuralın yaşı İstanbul gününe göredir: doğrulama 15 Aralık 2026, 180. gün 13 Haziran 2027.
  test("bugun_istanbul_gunudur", async () => {
    const nedeni = async (an: string) => (await hesaplaZarfi(baglam({ simdi: Date.parse(an) }), { sure: "odeme_emrine_itiraz", baslangic: "2026-12-23" }, ORNEK)).sonuclar[0] as Json;
    expect((await nedeni("2027-06-13T20:59:00Z")).neden).toBeNull();
    expect((await nedeni("2027-06-13T21:00:00Z")).neden).toBe("kural_bayat");
  });

  /** Aracın istemciye giden yanıtı; hata değildir, günlüğe bir şey yazmaz. */
  async function yanit(arac: typeof hesaplaAraci, g: HesapGirdisi): Promise<Json> {
    const sonuc: Json = await arac(g, baglam());
    expect(sonuc.isError ?? false, metin(sonuc)).toBe(false);
    const zarf = JSON.parse(metin(sonuc));
    expect(sonuc.structuredContent).toEqual(zarf);
    expect(gunluk).toEqual([]);
    return zarf.sonuclar[0];
  }

  // Üretimdeki katalogla, dört sayım rejiminde. Günler kanundan elle sayıldı, araçtan alınmadı. Uzama sürenin sayısını örter (altmış gün de doksan gün de 7 Eylül'e çıkar): ödeme emri ve idari dava
  // bu yüzden uzamasız da sayılır, sonu hafta içine gelir.
  test.each<[string, HesapGirdisi, Gun, Gun]>([
    // 6502 m.48/4: on dört gün. 1 Aralık sayılırsa 14 Aralık Pazartesi, sayılmazsa (6098 m.92) 15 Aralık Salı; kanun hangisi olduğunu yazmıyor
    ["cayma", { sure: "cayma", baslangic: "2026-12-01" }, "2026-12-14", "2026-12-15"],
    // 5326 m.27/1: on beş gün. 1 Aralık sayılırsa 15 Aralık Salı, sayılmazsa 16 Aralık Çarşamba
    ["kabahat cezası, yol listeden", { sure: "idari_para_cezasi", baslangic: "2026-12-01", teblig: "fiziki", kanun_no: "5326" }, "2026-12-15", "2026-12-16"],
    // 6100 m.127: iki hafta. 18 Aralık Cuma'nın karşılığı 1 Ocak Cuma (m.92/2), yılbaşı; izleyen ilk iş günü 4 Ocak Pazartesi (m.93)
    ["cevap dilekçesi, yılbaşı", { sure: "hukuk_cevap_dilekcesi", baslangic: "2026-12-18", teblig: "fiziki" }, "2027-01-04", "2027-01-04"],
    // 2004 m.62/1: yedi gün. 17 Aralık'ta ulaşan ileti 22 Aralık'ta tebliğ edilmiş sayılır (7201 m.7/a); 22 + 7 = 29 Aralık Salı
    ["ödeme emri, elektronik", { sure: "odeme_emrine_itiraz", baslangic: "2026-12-17", teblig: "elektronik" }, "2026-12-29", "2026-12-29"],
    // 20 + 7 = 27 Mayıs, Kurban Bayramının ilk günü; bayram 30 Mayıs Cumartesi biter (2429 m.2), 31 Mayıs Pazar, sonra 1 Haziran Pazartesi (2004 m.19/3)
    ["ödeme emri, Kurban Bayramı", { sure: "odeme_emrine_itiraz", baslangic: "2026-05-20", teblig: "fiziki" }, "2026-06-01", "2026-06-01"],
    // 2577 m.7/1: altmış gün. 11 Eylül + 60: eylülde 19, ekimde 31, kasımda 10 gün; 10 Kasım Salı
    ["idari dava", { sure: "idari_dava", baslangic: "2026-09-11", teblig: "fiziki", mahkeme: "idare" }, "2026-11-10", "2026-11-10"],
    // 1 Haziran + 60 = 31 Temmuz, ara vermenin içinde; 31 Ağustos'tan sonra yedi gün uzar: 7 Eylül Pazartesi (m.8/3)
    ["idari dava, ara verme", { sure: "idari_dava", baslangic: "2026-06-01", teblig: "fiziki", tatilde_gorulur: "hayir", mahkeme: "idare" }, "2026-09-07", "2026-09-07"],
  ])("gomulu_katalogla_tarih_verir[%s]", async (_ad, g, erken, gec) => {
    const s = await yanit(hesaplaAraci, g);
    expect(s).toMatchObject({ durum: erken === gec ? "tek_tarih" : "iki_tarih", neden: null, en_erken: { tarih: erken }, en_gec: { tarih: gec }, inceleme_notu: "ajan incelemeli; hukukçu onaylı değil" });
    expect(s.dayanaklar.length).toBeGreaterThan(0);
  });

  test("taslak_sure_tarih_vermez", async () => {
    const arac = await katalogla(TASLAKLI.katalog);
    expect(await yanit(arac, { sure: "cayma", baslangic: "2026-12-01" })).toMatchObject({ sure: "cayma", durum: "hesaplanamadi", neden: "kural_yayinda_degil", en_erken: null, en_gec: null });
    // yalnız taslak olan susar
    expect(await yanit(arac, { sure: "odeme_emrine_itiraz", baslangic: "2026-12-17", teblig: "elektronik" })).toMatchObject({ durum: "tek_tarih", en_erken: { tarih: "2026-12-29" } });
  });

  /** Gerçek süre dosyalarıyla aracın yanıtı. */
  const gercek = async (g: HesapGirdisi): Promise<Json> => (await hesaplaZarfi(baglam(), g, GERCEK)).sonuclar[0];

  // Üç sözleşme iki tarihi birbiriyle karşılaştırmaz (JSON Şema yapamaz); tutarlılık akışın çıktısında denetlenir.
  test("durum_iki_gunun_sirasiyla_tutarli: 134 örnek", async () => {
    const ornekler = JSON.parse(dosya("ornekler.json")) as { no: number; girdi: HesapGirdisi }[];
    expect(ornekler).toHaveLength(134);
    const sayi = { tek_tarih: 0, iki_tarih: 0 };
    for (const { no, girdi } of ornekler) {
      const s = await gercek(girdi);
      const [erken, gec]: Gun[] = [s.en_erken.tarih, s.en_gec.tarih];
      if (s.durum === "tek_tarih") expect(s.en_erken, String(no)).toEqual(s.en_gec);
      else expect(erken! < gec!, `${no}: ${s.durum} ${erken} ${gec}`).toBe(true);
      sayi[s.durum as keyof typeof sayi]++;
    }
    expect(Math.min(sayi.tek_tarih, sayi.iki_tarih)).toBeGreaterThan(20); // iki durum da gerçekten denendi
  });

  // Açıklamanın önlediği dört yanlış girdi: solda açıklamanın yazdırdığı, sağda ondan ayrılınca çıkan geç tarih.
  test.each<[string, HesapGirdisi, Gun[], HesapGirdisi, Gun[]]>([
    ["nafaka davası", { sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "evet" }, ["2026-07-24", "2026-07-24"], { sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" }, ["2026-09-07", "2026-09-07"]],
    ["emin olunmayan dava", { sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki" }, ["2026-07-24", "2026-09-07"], { sure: "hukuk_istinaf_temyiz", baslangic: "2026-07-10", teblig: "fiziki", tatilde_gorulur: "hayir" }, ["2026-09-07", "2026-09-07"]],
    ["elektronik tebligat", { sure: "odeme_emrine_itiraz", baslangic: "2026-12-01", teblig: "elektronik" }, ["2026-12-14", "2026-12-14"], { sure: "odeme_emrine_itiraz", baslangic: "2026-12-06", teblig: "elektronik" }, ["2026-12-18", "2026-12-18"]],
    ["sayıldığı gün, fiziki", { sure: "odeme_emrine_itiraz", baslangic: "2026-12-06", teblig: "fiziki" }, ["2026-12-14", "2026-12-14"], { sure: "odeme_emrine_itiraz", baslangic: "2026-12-06", teblig: "elektronik" }, ["2026-12-18", "2026-12-18"]],
    ["kapıya yapıştırma", { sure: "odeme_emrine_itiraz", baslangic: "2026-12-01", teblig: "fiziki" }, ["2026-12-08", "2026-12-08"], { sure: "odeme_emrine_itiraz", baslangic: "2026-12-09", teblig: "fiziki" }, ["2026-12-16", "2026-12-16"]],
    ["para cezası", { sure: "idari_para_cezasi", baslangic: "2026-11-30", teblig: "fiziki", kanun_no: "5326" }, ["2026-12-14", "2026-12-15"], { sure: "idari_dava", baslangic: "2026-11-30", teblig: "fiziki", mahkeme: "idare" }, ["2027-01-29", "2027-01-29"]],
  ])("aciklamaya_uyan_girdi_erken_gunu_verir[%s]", async (_ad, dogru, gunler, yanlis, gec) => {
    const tarihleri = async (g: HesapGirdisi) => { const s = await gercek(g); return [s.en_erken?.tarih, s.en_gec?.tarih]; };
    expect(await tarihleri(dogru)).toEqual(gunler);
    expect(await tarihleri(yanlis)).toEqual(gec);
    expect(gunler[0]! < gec[0]!).toBe(true);
  });

  test("idari_dava_ceza_numarasiyla_tarih_vermez", async () => {
    const s = await gercek({ sure: "idari_dava", baslangic: "2026-11-30", teblig: "fiziki", mahkeme: "idare", kanun_no: "5326" });
    expect(s).toMatchObject({ durum: "hesaplanamadi", neden: "baska_yol_var", en_erken: null, en_gec: null });
    expect(s.ne_yapmali).toContain("sure: kabahat_cezasina_basvuru ile yeniden sorun");
    const DEGILSE = "Soru para cezası değilse bu kanunda o işlem için ayrı bir dava süresi olup olmadığına bakın; yoksa kanun_no alanını boş bırakıp yeniden sorun."; // tasarım §4.3
    expect(s.ne_yapmali).toContain(DEGILSE);

    // 6502'nin öbür yaptırımları da aynı süreye bağlıdır: ajan idari davaya geri gönderilmez
    const yaptirim = await gercek({ sure: "idari_dava", baslangic: "2026-11-30", teblig: "fiziki", mahkeme: "idare", kanun_no: "6502" });
    expect(yaptirim).toMatchObject({ durum: "hesaplanamadi", neden: "baska_yol_var", en_gec: null });
    expect(yaptirim.ne_yapmali).toContain("sure: tuketici_cezasina_dava ile yeniden sorun");
    expect(yaptirim.ne_yapmali).not.toContain("Soru para cezası değilse");
  });

  test("tarih_yoksa_gunu_saymayin_der", async () => {
    const nedenler: Record<string, HesapGirdisi> = {
      sure_listede_yok: { sure: "listede_yok", baslangic: "2026-12-01" },
      kanun_bilinmiyor: { sure: "idari_para_cezasi", baslangic: "2026-12-01" },
      baska_yol_var: { sure: "idari_para_cezasi", baslangic: "2026-12-01", kanun_no: "213" },
      kosul_gerekli: { sure: "idari_dava", baslangic: "2026-12-01" },
      kural_o_tarihte_yoktu: { sure: "kvkk_standart_sozlesme_bildirimi", baslangic: "2020-12-01" },
    };
    const yanitlar = await Promise.all(Object.values(nedenler).map(gercek));
    yanitlar.push((await hesaplaZarfi(baglam(), { sure: "cayma", baslangic: "2026-12-01" }, TASLAKLI)).sonuclar[0]);
    expect(yanitlar.map((s) => s.neden)).toEqual([...Object.keys(nedenler), "kural_yayinda_degil"]);
    for (const s of yanitlar) expect(s.ne_yapmali.split("Günü kendiniz saymayın"), s.neden).toHaveLength(2);
  });

  test("yanit_24576_bayti_asmaz", async () => {
    // En uzun yanıt (Görev 8 raporu, 21.450 girdi): idari dava, vergi mahkemesi.
    const g: HesapGirdisi = { sure: "idari_dava", baslangic: "2026-07-18", teblig: "elektronik", mahkeme: "vergi" };
    const zarf = await hesaplaZarfi(baglam(), g, GERCEK);
    expect((zarf.sonuclar[0] as Json).neden).toBeNull();
    const akis = await sureHesapla(g, { ...GERCEK, bugun: BUGUN, ab: null });
    expect(bayt(akis)).toBeGreaterThan(16_000); // örnek gerçekten uzundur
    expect(bayt(zarf) - bayt(akis)).toBeLessThanOrEqual(1_536); // `test/hesap/yurut.test.ts`teki zarf payı
    expect(bayt(zarf)).toBeLessThanOrEqual(24_576);
  });
});

describe("hesapla: hata ve günlük", () => {
  const GIRDI = { sure: "idari_para_cezasi", baslangic: "2026-10-13", kanun_no: "5326" };

  test("bozuk_katalog_sabit_ileti_verir_gunluge_girdi_yazilmaz", async () => {
    const bozuk = ornekKatalog();
    for (const yil of ["2026", "2027"]) bozuk.takvim.dini[yil] = { ramazan: "2026-13-45", kurban: "2026-13-45" };
    await expect(hesaplaZarfi(baglam(), GIRDI, { ...ORNEK, katalog: bozuk })).rejects.toThrow(RangeError);

    const sonuc = await (await katalogla(bozuk))(GIRDI, baglam());
    expect(sonuc.isError).toBe(true);
    expect(metin(sonuc)).toBe("Beklenmeyen hata: istek işlenemedi. Biraz sonra yeniden deneyin.");
    expect(gunluk).toHaveLength(1);
    const kayit = JSON.parse(String(gunluk[0]![0]));
    expect(Object.keys(kayit)).toEqual(["zaman", "olay", "islem"]);
    expect([kayit.olay, kayit.islem]).toEqual(["arac_hatasi", "hesapla"]);
  });

  test("tarihli_yanitta_ve_arsiv_hatasinda_gunluge_girdi_yazilmaz", async () => {
    const arac = await katalogla(ornekKatalog());
    const arsiv = { env: { ARSIV_SICAK: { prepare: () => { throw new Error(`${GIRDI.baslangic} ${GIRDI.kanun_no}`); } } }, saat: () => new Date(SIMDI) } as unknown as ArsivBaglami;
    for (const ab of [ornekArsiv(), arsiv]) {
      const sonuc = await arac(GIRDI, baglam({ arsiv: ab }));
      expect(sonuc.isError ?? false, metin(sonuc)).toBe(false);
      expect(JSON.parse(metin(sonuc)).sonuclar[0].en_erken).not.toBeNull();
    }
    expect(gunluk.length).toBeGreaterThan(0); // arşiv hatası günlüğe düşer
    const yazilan = JSON.stringify(gunluk);
    for (const deger of Object.values(GIRDI)) expect(yazilan).not.toContain(deger);
  });
});

describe("hesapla: eksik bilgi susmaz (tur 44)", () => {
  test("aciklama_iki_durum_alanini_ayirir", () => {
    expect(HESAPLA_TANIMI.description).toContain("sonuclar[0].durum iki_tarih ise");
    expect(HESAPLA_TANIMI.description).toContain("sonuclar[0].durum hesaplanamadi ise");
    expect(HESAPLA_TANIMI.description.length + "Düstur (Türk hukuku): ".length).toBeLessThanOrEqual(2_048);
  });

  test("listede_yok_surenin_kurul_kararinda_olabilecegini_soyler", async () => {
    const soz = metin(await hesaplaAraci({ sure: "listede_yok", baslangic: "2026-12-01" }, baglam()));
    for (const parca of ["Kurul kararında", "kurum_karari_ara", "uyum_kontrol", "kişisel veri ihlali"]) expect(soz, parca).toContain(parca);
  });
});
