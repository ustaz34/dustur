// Doktrin deposunda konu araması (Tur 8, Görev 4): src/doktrin/ara.ts. Yerel R2 üzerinde; ağ yoktur. Başlıklar ve yazar adları sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { doktrinAra, doktrinAramaSayfalari, doktrinOnbelleginiBosalt } from "../../src/doktrin/ara";
import { DEPO_ONEKI, DOKTRIN_ONEKI, type DepoKaydi, type DoktrinDeposu } from "../../src/doktrin/depo-tipi";
import { ekDepoAnahtari, YIL_DILIMLERI } from "../../src/doktrin/openaire";
import { DoktrinKunyesi } from "../../src/tipler";

const R2 = env.ARSIV_PAKET;
const SAAT_MS = 3_600_000;
const BASLANGIC = Date.parse("2026-12-23T09:00:00.000Z");
let simdi = BASLANGIC;

// --- yardımcılar ------------------------------------------------------------------------------------------------

let sira = 0;
function kayit(baslik: string, yil: number | null = 2015, ek: Partial<DepoKaydi> = {}): DepoKaydi {
  const doi = `10.99999/deneme.${++sira}`;
  return { baslik, yazarlar: ["Deneme1 Yazar1"], dergi: "Deneme Hukuk Dergisi", yil, cilt: "1", sayi: "2", doi, link: `https://doi.org/${doi}`, lisans: null, kaynak: "crossref", kok: kokMetin(normalMetin(baslik)), ...ek };
}

/** 30 kayıt: «sözleşme» ve «kira» sık, «uyarlama» ve «taahhüt» seyrek. */
const KAYITLAR: DepoKaydi[] = [
  kayit("Tahliye Taahhüdünün Geçerliliği", 2016),
  kayit("Kiracının Temerrüt Nedeniyle Tahliyesi", 2012),
  kayit("Üçüncü Kişinin Fiilini Taahhüt", 2009),
  kayit("Kira Sözleşmesinin Devri", 2011),
  kayit("Kira Sözleşmelerinde Kefalet", 2013),
  kayit("Konut Kiralarında Sözleşmenin Yenilenmesi", 2014),
  kayit("Kira Sözleşmesinde Bağlantılı Sözleşme Yasağı", 2017),
  kayit("Finansal Kiralama ve Kira Sözleşmesi Ayrımı", 2018),
  kayit("Çatılı İşyeri Kira Sözleşmesi", 2019),
  kayit("Hasılat Kirası Sözleşmesi", 2020),
  kayit("Eser Sözleşmesinin Uyarlanması", 2010),
  kayit("İş Sözleşmesinin Feshi", 2008),
  kayit("Vekâlet Sözleşmesinde Özen Borcu", 2007),
  kayit("Hâkimin Hukuki Sorumluluğu", 2010),
  kayit("Hâkimin Hukuki Sorumluluğu Üzerine", null),
  kayit("İdarenin Hukuki Sorumluluğu ve Hâkimin Rolü", 2022),
  kayit("Boşanmada Kusur İlkesi", 2005),
  kayit("Yoksulluk Nafakasının Süresi", 2021),
  kayit("İmar Planlarının İptali", 2006),
  kayit("Kamulaştırmasız El Atma", 2004),
  kayit("Vergi Mahremiyeti", 2003),
  kayit("Marka Hakkına Tecavüz", 2002),
  kayit("Anonim Ortaklıkta Pay Devri", 2001),
  kayit("Milletlerarası Tahkimde Kamu Düzeni", 2000),
  kayit("Kişisel Verilerin Korunması", 2019),
  kayit("Ceza Muhakemesinde Gizli Soruşturmacı", 2018),
  kayit("Tüketicinin Cayma Hakkı", 2017),
  kayit("Mirasın Reddi ve Sonuçları", 2016),
  kayit("Deniz Ticaretinde Çatma", 2015),
  kayit("Anayasa Yargısında Yürürlüğü Durdurma", 2014),
];

const depo = (kayitlar: DepoKaydi[], ek: Partial<DoktrinDeposu> = {}): DoktrinDeposu => ({ surum: 1, ay: "2026-12", toplanma_tarihi: "2026-12-23", kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler: [], kayitlar, ...ek });
const anahtar = (ay: string): string => `${DEPO_ONEKI}${ay}.json.gz`;

async function yaz(d: DoktrinDeposu): Promise<void> {
  const akis = new Blob([JSON.stringify(d)]).stream().pipeThrough(new CompressionStream("gzip"));
  await R2.put(anahtar(d.ay), await new Response(akis).arrayBuffer());
}

/** Yalnız R2 ve saat taşır: arama başka bir bağlamaya (D1, vektör, gömme) dokunursa test düşer. */
function baglam(paket: unknown = R2): ArsivBaglami {
  const yasak = (): never => {
    throw new Error("doktrin araması bu dikişe dokunmamalı");
  };
  return { env: { ARSIV_PAKET: paket }, embed: yasak, vektor: { upsert: yasak, query: yasak, deleteByIds: yasak }, hf: yasak, saat: () => new Date(simdi) } as unknown as ArsivBaglami;
}

/** R2 çağrılarını sayar. */
function sayanR2(): { paket: unknown; cagrilar: string[] } {
  const cagrilar: string[] = [];
  const paket = {
    list: (s: R2ListOptions) => (cagrilar.push("list"), R2.list(s)),
    get: (a: string) => (cagrilar.push("get"), R2.get(a)),
  };
  return { paket, cagrilar };
}

const basliklar = async (konu: string, azami?: number): Promise<string[]> => {
  const s = await doktrinAra(baglam(), konu, azami);
  expect(s.basarisiz).toBeNull();
  return s.makaleler.map((m) => m.baslik);
};

beforeEach(() => {
  simdi = BASLANGIC;
  doktrinOnbelleginiBosalt();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const { objects } = await R2.list({ prefix: DOKTRIN_ONEKI });
  if (objects.length > 0) await R2.delete(objects.map((o) => o.key));
});

// --- eşleştirme ve sıra -----------------------------------------------------------------------------------------

describe("doktrinAra: eşleştirme", () => {
  beforeEach(async () => yaz(depo(KAYITLAR)));

  test("ekli_sozcuk_eslesir", async () => {
    expect(await basliklar("tahliye taahhüdü")).toEqual(["Tahliye Taahhüdünün Geçerliliği"]);
  });

  // Kökleyici bir sözcüğün çekimlerini tek köke indirmez: `sözleşmesi` → `sözleşmes`, `sözleşmelerinde` → `sözleşme`; `veri` → `ver`, `fesih` → `fesih` ama `feshi` → `feshi`.
  test("kokleyicinin_ayri_koke_indirdigi_cekimler_de_eslesir", async () => {
    expect(await basliklar("kefalet kira sözleşmesi")).toContain("Kira Sözleşmelerinde Kefalet");
    expect(await basliklar("iş sözleşmesi fesih")).toContain("İş Sözleşmesinin Feshi");
    expect(await basliklar("yoksulluk nafaka")).toEqual(["Yoksulluk Nafakasının Süresi"]);
    expect(await basliklar("kişisel veri")).toEqual(["Kişisel Verilerin Korunması"]);
    expect(await basliklar("imar planının iptal davası")).toEqual(["İmar Planlarının İptali"]);
  });

  test("koku_ortak_baska_sozcuk_eslesmez", async () => {
    // `hakkına` ile `hakkında` aynı köke (`hakk`) iner; «hak» arayan «… Hakkında» başlığını almamalı.
    doktrinOnbelleginiBosalt();
    await yaz(depo([kayit("Marka Hakkına Tecavüz"), kayit("Marka Kanunu Hakkında Düşünceler")]));
    expect(await basliklar("marka hak")).toEqual(["Marka Hakkına Tecavüz"]);
  });

  test("tek_ortak_sozcuk_yetmez", async () => {
    expect(await basliklar("tahliye harcı")).toEqual([]);
    // Durak sözcük ortak kök sayılmaz: «ve» iki başlıkta da geçer.
    expect(await basliklar("miras ve velayet")).toEqual([]);
    // Aynı sözcüğün iki çekimi tek köktür.
    expect(await basliklar("fesih feshi velayet")).toEqual([]);
  });

  test("cok_nadir_tek_sozcuk_yeter", async () => {
    // Depo binlerce kayıttır; «nadir» onun binde birinden az, en çok beş başlıktır.
    const dolgu = (n: number, soz = "Alacağın Devri"): DepoKaydi[] => Array.from({ length: n }, (_, i) => kayit(`${soz} ${i + 1}`));
    const ziynet = [kayit("Ziynet Eşyalarının İadesi", 2012), kayit("Boşanmada Ziynet Davası", 2020)];
    await yaz(depo([...dolgu(3000), ...ziynet]));
    expect(await basliklar("ziynet alacağı")).toEqual(["Boşanmada Ziynet Davası", "Ziynet Eşyalarının İadesi"]);
    // iki sözcüğü tutan önce gelir, eski olsa da
    doktrinOnbelleginiBosalt();
    await yaz(depo([...dolgu(3000), ...ziynet, kayit("Ziynet Alacağında İspat", 1999)]));
    expect(await basliklar("ziynet alacağı")).toEqual(["Ziynet Alacağında İspat", "Boşanmada Ziynet Davası", "Ziynet Eşyalarının İadesi"]);
    // yalnız tek nadir sözle gelen başlık kaç tane ve hangi söz: konusu başka olabilir
    expect((await doktrinAra(baglam(), "ziynet alacağı")).tekSozle).toEqual({ adet: 2, sozler: ["ziynet"] });
    expect((await doktrinAra(baglam(), "ziynet alacağı", 1)).tekSozle).toBeUndefined(); // verilen tek makale iki sözcüğü tutuyor
    expect((await doktrinAra(baglam(), "alacağın devri")).tekSozle).toBeUndefined();
    // altı başlıkta geçen sözcük nadir değildir; küçük depoda beş başlık da değildir
    doktrinOnbelleginiBosalt();
    await yaz(depo([...dolgu(6000), ...dolgu(6, "Ziynet Eşyası")]));
    expect(await basliklar("ziynet alacağı")).toEqual([]);
    doktrinOnbelleginiBosalt();
    await yaz(depo([...dolgu(1500), ...ziynet]));
    expect(await basliklar("ziynet alacağı")).toEqual([]);
    // sayı ve yaygın kalıp konuyu anlatmaz: nadir olsa da tek başına yetmez
    doktrinOnbelleginiBosalt();
    await yaz(depo([...dolgu(6000), kayit("9926 Sayılı Kanunun Dili"), kayit("Mülkiyet Nedir")]));
    expect(await basliklar("ziynet alacağı nedir 9926")).toEqual([]);
  });

  test("tek_koklu_konuda_bir_kok_yeter", async () => {
    expect(await basliklar("tahkim")).toEqual(["Milletlerarası Tahkimde Kamu Düzeni"]);
    expect(await basliklar("fesih feshi")).toEqual(["İş Sözleşmesinin Feshi"]);
  });

  test("nadir_sozcuk_onde", async () => {
    // İkişer kök eşleşir; «uyarlama» «kira»dan nadirdir.
    expect((await basliklar("kira sözleşmesinin uyarlanması"))[0]).toBe("Eser Sözleşmesinin Uyarlanması");
  });

  test("esitlikte_yeni_yil_onde", async () => {
    // Üçünde de aynı üç kök var; yılı bilinmeyen sona kalır.
    expect(await basliklar("hâkimin hukuki sorumluluğu")).toEqual(["İdarenin Hukuki Sorumluluğu ve Hâkimin Rolü", "Hâkimin Hukuki Sorumluluğu", "Hâkimin Hukuki Sorumluluğu Üzerine"]);
  });

  test("en_cok_bes_makale", async () => {
    expect(await basliklar("kira sözleşmesi")).toHaveLength(5);
    expect(await basliklar("kira sözleşmesi", 2)).toHaveLength(2);
    expect(await basliklar("kira sözleşmesi", 0)).toEqual([]);
    expect(await basliklar("kira sözleşmesi", 50)).toHaveLength(5);
  });

  test("aranacak_sozcuk_yoksa_bos_doner", async () => {
    for (const konu of ["", "   ", "ve ile", "?! …"]) expect(await doktrinAra(baglam(), konu)).toMatchObject({ makaleler: [], depo_tarihi: "2026-12-23", basarisiz: null });
  });

  test("kok_alani_yanita_sizmaz", async () => {
    const s = await doktrinAra(baglam(), "tahliye taahhüdü");
    expect(s.depo_tarihi).toBe("2026-12-23");
    expect(JSON.stringify(s)).not.toContain('"kok"');
    const { kok: _kok, ...beklenen } = KAYITLAR[0]!;
    expect(s.makaleler).toEqual([beklenen]);
    expect(DoktrinKunyesi.safeParse(s.makaleler[0]).success).toBe(true); // katı şema: fazla alan geçmez
  });
});

describe("doktrinAra: yaygın sözcükler", () => {
  const TURK_HUKUKUNDA = ["Evlat Edinme", "Vakıf Kurma", "Konkordato", "İpotek", "Mirasçılık"].map((b) => `Türk Hukukunda ${b}`);
  beforeEach(async () =>
    yaz(
      depo(
        [
          ...TURK_HUKUKUNDA,
          ...["Ecrimisil", "Muvazaa", "Ayıp"].map((b) => `Yargıtay Kararları Işığında ${b}`),
          ...["Kefalette Eşin Rızası", "Kira Bedelinin Tespiti", "Boşanma Hakkında Düşünceler"],
          ...["Türk Ceza Kanununda Zimmet Suçu", "Türk Ceza Kanunu ve Teşebbüs", "Türk Ceza Kanununda Hakaret Suçu"],
        ].map((b) => kayit(b)),
      ),
    ),
  );

  test("yaygin_sozcukler_iki_kok_kuralini_doldurmaz", async () => {
    expect(await basliklar("Türk hukukunda drone uçuşu")).toEqual([]);
    expect(await basliklar("Türk ceza kanunu hakaret")).toEqual(["Türk Ceza Kanununda Hakaret Suçu"]);
  });

  test("yaygin_sozcuk_yanindaki_tek_anlamli_sozcuk_yeter", async () => {
    for (const konu of ["Türk hukukunda kira", "kira hakkında", "kira nedir", "TÜRK HUKUKUNDA KIRA"]) expect(await basliklar(konu), konu).toEqual(["Kira Bedelinin Tespiti"]);
    for (const konu of ["Yargıtay kararları ışığında kefalet", "kefalet konusunda", "kefalet ile ilgili", "kefalet yönünden", "kefalet hakkındaki kanunu", "kanunun kefalet"]) expect(await basliklar(konu), konu).toEqual(["Kefalette Eşin Rızası"]);
  });

  test("yalniz_yaygin_sozcukten_konuda_kural_surer", async () => {
    expect((await basliklar("Türk hukuku")).sort()).toEqual([...TURK_HUKUKUNDA].sort());
    expect(await basliklar("Yargıtay hukuku")).toEqual([]); // hiçbir başlıkta ikisi birden yok
  });

  // `dair` ile `daire`, `nedir` ile `neden`, `hakkında` ile `hakkın` aynı köke iner: kalıp sözcük yalnız yazıldığı gibi yaygındır.
  test("yaygin_kaliba_benzeyen_sozcuk_anlamlidir", async () => {
    doktrinOnbelleginiBosalt();
    await yaz(depo(["Daire Satışında Ayıp", "Tarla Satışında Ayıp", "Haklı Neden ve Fesih", "İhbarsız Fesih", "Hakkın Devri", "Alacağın Devri"].map((b) => kayit(b))));
    expect(await basliklar("daire satışı")).toEqual(["Daire Satışında Ayıp"]);
    expect(await basliklar("hakkın devri")).toEqual(["Hakkın Devri"]);
    expect(await basliklar("neden fesih")).toEqual(["Haklı Neden ve Fesih"]);
  });
});

describe("doktrinAra: sayım ve okunuş", () => {
  const depola = (...b: (string | [string, number])[]): Promise<void> => yaz(depo(b.map((x) => (typeof x === "string" ? kayit(x) : kayit(...x)))));

  test("kan_kanun_sayilmaz", async () => {
    await depola("Organ Nakli", "Kan Naklinde Sorumluluk"); // `kanun` ile `kan` aynı köke iner
    expect(await basliklar("kan nakli")).toEqual(["Kan Naklinde Sorumluluk"]);
  });

  test("yaygin_sozcuk_puana_girer", async () => {
    await depola(["Olağan Kanun Yolları", 1995], ["Yol Kenarı Reklamları", 2025]);
    expect(await basliklar("kanun yolu")).toEqual(["Olağan Kanun Yolları", "Yol Kenarı Reklamları"]);
  });

  test("tek_terim_basligin_iki_sozcuguyle_iki_sayilmaz", async () => {
    await depola("Kiranın Kiracıya Karşı İspatı ve Kira Bedeli");
    expect(await basliklar("kira velayet")).toEqual([]);
  });

  test("basligin_tek_sozcugu_iki_terimi_karsilamaz", async () => {
    await depola("Hak Arama Özgürlüğü", "Hâkimin Takdir Yetkisi", "İdare ve Denetim", "İdari İşlemin İptali");
    expect(await basliklar("hâkimin takdir hakkı")).toEqual(["Hâkimin Takdir Yetkisi"]);
    expect(await basliklar("idarenin idari işlemi")).toEqual(["İdari İşlemin İptali"]);
  });

  test("ayni_sozcugun_cekimleri_konuda_bir_kez_sayilir", async () => {
    await depola("Davanın İhbarı", "Davada Velayet");
    expect(await basliklar("dava davanın velayet")).toEqual(["Davada Velayet"]);
    expect(await basliklar("davanın dava velayet")).toEqual(["Davada Velayet"]);
    expect(await basliklar("dava davanın")).toContain("Davanın İhbarı");
  });

  test("puan_eslesen_koklerin_toplamidir", async () => {
    await depola(...Array.from({ length: 12 }, (_, i): string => `Kira Deneme${i}`), ["Kira Tahliye Taahhüdü", 1995], ["Tahliye Taahhüdü", 2025]);
    expect((await basliklar("kira tahliye taahhüdü")).slice(0, 2)).toEqual(["Kira Tahliye Taahhüdü", "Tahliye Taahhüdü"]);
  });

  test("noktasiz_buyuk_i_iki_turlu_okunur", async () => {
    await depola("Kamu İhalesinin İptali", "İhalede Kısmi Teklif", "Sınır Tespiti");
    for (const konu of ["Ihale iptali", "IHALE IPTALI", "IHALENIN IPTALI", "İHALE İPTALİ"]) expect(await basliklar(konu), konu).toEqual(["Kamu İhalesinin İptali"]);
    expect(await basliklar("KISMI TEKLIF")).toEqual(["İhalede Kısmi Teklif"]);
    expect(await basliklar("SINIR TESPITI")).toEqual(["Sınır Tespiti"]);
  });

  test("konuda_noktali_buyuk_i_varsa_noktasizi_yalniz_i_okunur", async () => {
    await depola("Sınır İhlali", "Sinir İhlali");
    expect(await basliklar("SINIR İHLALİ")).toEqual(["Sınır İhlali"]);
  });
});

describe("doktrinAra: bozuk kayıt", () => {
  const bozuk = (baslik: string, yil: number): DepoKaydi => kayit(baslik, yil, { link: "http://ornek.invalid/1" });

  test("sozlesmeye_uymayan_kayit_verilmez", async () => {
    await yaz(depo([bozuk("Tahliye Taahhüdü", 2020), kayit("Tahliye Taahhüdünün İptali", 2010)]));
    expect(await basliklar("tahliye taahhüdü")).toEqual(["Tahliye Taahhüdünün İptali"]);
  });

  test("eslesenlerin_hepsi_elenirse_hata_der", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await yaz(depo([bozuk("Tahliye Taahhüdü", 2020), bozuk("Tahliye Taahhüdünün İptali", 2010), kayit("Vergi Mahremiyeti")]));
    expect(await doktrinAra(baglam(), "tahliye taahhüdü")).toEqual({ makaleler: [], depo_tarihi: null, basarisiz: "hata" });
    expect(await basliklar("tahliye taahhüdü", 0)).toEqual([]);
    expect(await basliklar("vergi mahremiyeti")).toEqual(["Vergi Mahremiyeti"]);
  });

  test("koku_ya_da_basligi_bozuk_kayit_aramayi_dusurmez", async () => {
    const boz = (k: DepoKaydi, ek: object): DepoKaydi => ({ ...k, ...ek }) as DepoKaydi;
    await yaz(depo([boz(kayit("Tahliye Taahhüdü", 2003), { kok: null }), boz(kayit("Tahliye Taahhüdü", 2002), { kok: 42 }), boz(kayit("Tahliye Taahhüdü", 2001), { baslik: null }), kayit("Vergi Mahremiyeti")]));
    const s = await doktrinAra(baglam(), "tahliye taahhüdü");
    expect(s.makaleler.map((m) => m.yil)).toEqual([2003, 2002]);
    expect(await basliklar("vergi mahremiyeti")).toHaveLength(1);
  });

  test("bozuk_depo_tarihi_null_olur", async () => {
    for (const [i, toplanma_tarihi] of ["dün", "2026-13-45", null].entries()) {
      doktrinOnbelleginiBosalt();
      await yaz(depo(KAYITLAR, { toplanma_tarihi: toplanma_tarihi as string }));
      const s = await doktrinAra(baglam(), "tahliye taahhüdü");
      expect([i, s.depo_tarihi, s.basarisiz, s.makaleler.length]).toEqual([i, null, null, 1]);
    }
    doktrinOnbelleginiBosalt();
    await yaz(depo(KAYITLAR, { toplanma_tarihi: "2026-12-23T02:50:00.000+03:00" }));
    expect((await doktrinAra(baglam(), "tahliye taahhüdü")).depo_tarihi).toBe("2026-12-23");
  });
});

// --- depo okuma -------------------------------------------------------------------------------------------------

describe("doktrinAra: depo", () => {
  test("depo_yoksa_depo_yok_der", async () => {
    expect(await doktrinAra(baglam(), "tahliye taahhüdü")).toEqual({ makaleler: [], depo_tarihi: null, basarisiz: "depo_yok" });
  });

  test("bozuk_gzip_hata_der_firlatmaz", async () => {
    const gunluk = [vi.spyOn(console, "log"), vi.spyOn(console, "error")].map((s) => s.mockImplementation(() => undefined));
    const HATA = { makaleler: [], depo_tarihi: null, basarisiz: "hata" };
    for (const govde of ["gzip değil", '{"surum":1}']) {
      await R2.put(anahtar("2026-12"), govde);
      expect(await doktrinAra(baglam(), "gizlikonu taahhüdü")).toEqual(HATA);
    }
    // Biçimi başka ya da boş depo «makale yok» diye okunmaz.
    for (const d of [depo(KAYITLAR, { surum: 2 as unknown as 1 }), depo([])]) {
      await yaz(d);
      expect(await doktrinAra(baglam(), "gizlikonu taahhüdü")).toEqual(HATA);
    }
    const kirik = { list: () => Promise.reject(new Error("r2 kapalı: gizlikonu")) };
    expect(await doktrinAra(baglam(kirik), "gizlikonu taahhüdü")).toEqual(HATA);
    const silinen = { list: () => Promise.resolve({ objects: [{ key: anahtar("2026-12") }] }), get: () => Promise.resolve(null) }; // listelendikten sonra silinmiş
    expect(await doktrinAra(baglam(silinen), "gizlikonu taahhüdü")).toEqual(HATA);
    // Günlük: hata görünür, konu ve depo metni görünmez.
    const yazilan = JSON.stringify(gunluk.flatMap((s) => s.mock.calls));
    expect(yazilan).toContain("doktrin_arama_hatasi");
    expect(yazilan).not.toMatch(/gizlikonu|taahhüd|Tahliye/);

    // Hata önbelleğe alınmaz: depo düzelince sonraki arama bulur.
    await yaz(depo(KAYITLAR));
    expect(await basliklar("tahliye taahhüdü")).toHaveLength(1);
  });

  test("eksik_ya_da_eski_depo_soylenir_tam_depo_soylenmez", async () => {
    const dilimYaz = async (toplanma_tarihi: string): Promise<void> => {
      const { eksik_dergiler: _, ...ek } = depo([kayit("Deneme", 2020, { kaynak: "openaire" })], { toplanma_tarihi });
      const bayt = await new Response(new Blob([JSON.stringify(ek)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
      for (const d of YIL_DILIMLERI.slice(1)) await R2.put(ekDepoAnahtari(d), bayt);
    };
    const eksik = async (): Promise<string | undefined> => {
      doktrinOnbelleginiBosalt();
      const s = await doktrinAra(baglam(), "vergi mahremiyeti");
      expect(s.basarisiz).toBeNull();
      return s.eksik;
    };
    await yaz(depo(KAYITLAR, { eksik_dergiler: ["A Dergisi", "B Dergisi"] }));
    expect(await eksik()).toBe("makale deposu eksik: 2 derginin son kayıtları yok, OpenAIRE'nin 14/14 yıl dilimi yok ya da eski");
    await dilimYaz("2026-12-20");
    await yaz(depo(KAYITLAR));
    expect(await eksik()).toBeUndefined();
    expect(await doktrinAra(baglam(), "vergi mahremiyeti")).not.toHaveProperty("eksik");
    // Dizin bellekteyken de gün ilerler.
    simdi = Date.parse("2027-02-07T09:00:00.000Z");
    expect(await eksik()).toBe("makale deposu eksik: 46 gündür yenilenmedi, OpenAIRE'nin 14/14 yıl dilimi yok ya da eski");
    // Okunamayan dilim de eksiktir: o yılların makaleleri aramada yoktur.
    simdi = BASLANGIC;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await R2.put(ekDepoAnahtari(YIL_DILIMLERI[1]!), "gzip değil");
    expect(await eksik()).toBe("makale deposu eksik: OpenAIRE'nin 1/14 yıl dilimi yok ya da eski");
  });

  test("en_yeni_ay_okunur", async () => {
    await yaz(depo([kayit("Tahliye Taahhüdünde Yeni Dönem", 2027)], { ay: "2027-01", toplanma_tarihi: "2027-01-01" }));
    await yaz(depo(KAYITLAR));
    await R2.put(`${DEPO_ONEKI}yedek.json.gz`, "depo değil");
    const s = await doktrinAra(baglam(), "tahliye taahhüdü");
    expect(s.makaleler.map((m) => m.yil)).toEqual([2027]);
    expect(s.depo_tarihi).toBe("2027-01-01");
  });

  test("ikinci_arama_r2ye_gitmez", async () => {
    await yaz(depo(KAYITLAR));
    const { paket, cagrilar } = sayanR2();
    const ab = baglam(paket);
    await doktrinAra(ab, "tahliye taahhüdü");
    expect(cagrilar).toEqual(["list", "get"]);
    simdi += SAAT_MS - 1;
    expect((await doktrinAra(ab, "vergi mahremiyeti")).makaleler).toHaveLength(1);
    expect(cagrilar).toHaveLength(2);
    // Bir saat dolunca yeni deponun gelip gelmediğine bakılır.
    await yaz(depo([kayit("Vergi Mahremiyetinin Sınırları", 2027)], { ay: "2027-01" }));
    simdi += 1;
    expect((await doktrinAra(ab, "vergi mahremiyeti")).makaleler.map((m) => m.yil)).toEqual([2027]);
    expect(cagrilar).toEqual(["list", "get", "list", "get"]);
  });

  test("surum_farkinda_kok_yeniden_hesaplanir", async () => {
    const bozukKoklu = KAYITLAR.map((k) => ({ ...k, kok: k.kok.replace(/\S+/g, "eskikok") }));
    await yaz(depo(bozukKoklu)); // sürüm aynı: depodaki kök kullanılır
    expect(await basliklar("tahliye taahhüdü")).toEqual([]);
    doktrinOnbelleginiBosalt();
    await yaz(depo(bozukKoklu, { kokleyici_surumu: "eski@0" }));
    expect(await basliklar("tahliye taahhüdü")).toEqual(["Tahliye Taahhüdünün Geçerliliği"]);
  });
});

// --- arama sayfaları --------------------------------------------------------------------------------------------

test("arama_sayfalari_konuyu_kodlar", () => {
  const ag = vi.spyOn(globalThis, "fetch");
  const sayfalar = doktrinAramaSayfalari(' "kira & şartı" (TBK\'nın) ');
  expect(sayfalar.map((s) => s.link)).toEqual(["https://dergipark.org.tr/tr/search?q=%22kira%20%26%20%C5%9Fart%C4%B1%22%20%28TBK%27n%C4%B1n%29", "https://tez.yok.gov.tr/UlusalTezMerkezi/"]);
  expect(sayfalar[1]!.ad).toContain("konuyu orada yazın");
  // Yarım kalmış (eşsiz vekil) karakter fırlatmaz.
  expect(doktrinAramaSayfalari("kira\ud83d")[0]!.link).toBe("https://dergipark.org.tr/tr/search?q=kira");
  expect(ag).not.toHaveBeenCalled();
});
