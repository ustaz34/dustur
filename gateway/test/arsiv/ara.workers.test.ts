// Arşiv kolu araması (Görev 6): src/arsiv/ara.ts, workerd'de gerçek yerel D1 (sıcak FTS5 + soğuk künye) üzerinde. Gömme ve Vectorize SAHTEDİR (ağ, Workers AI ve Vectorize yoktur).
// Metinler sentetiktir; sorgular ve metinler günlüğe yazılmaz (aşağıda denetlenir).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  ADAY_SAYISI,
  ARSIV_ISABET_AZAMI,
  ARSIV_KOLU_UYARILARI,
  ARSIV_KOLU_UYARI_ONEKLERI,
  ATIF_CIFT_SQL,
  ATIF_KANUN_SQL,
  ATIF_ONCELIGI_MODU,
  ATIF_SKORU,
  FTS_SQL_ILK,
  FTS_SQL_KARAR,
  FTS_SQL_MAHKEME,
  FTS_SQL_TUR,
  KANUN_BICIMLERI,
  SOGUK_KUNYE_AZAMI,
  YIL_ESIGI,
  arsivAra,
  atifCoz,
  atifPlani,
  etkinButceMs,
  kimlikAraliklari,
  rrf,
  terimKesmeNotu,
  type ArsivAramaGirdisi,
  type ArsivAramaSonucu,
} from "../../src/arsiv/ara";
import { donemBasi } from "../../src/arsiv/kota";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { daireNormal } from "../../src/arsiv/soguk";
import { ARSIV_BUTCESI_MS, D1_OKUMA_TAVANI_AYLIK, RERANKER_ACIK, RRF_K, VEKTOR_SORGU_TAVANI_GUNLUK, type ArsivIsabeti, type SogukKunye } from "../../src/arsiv/tipler";
import { vektorle } from "../../src/arsiv/vektor";
import type { Env } from "../../src/env";
import { DB, SAAT, adressizKarar, kanun, karar, rgKalemi, sahteBaglam, sahteVektor, temizle, yakinlikYaniti, yazBelge, type SahteBaglam } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;

// `anlamAra`nın çağrılıp çağrılmadığını (gerçek davranışını değiştirmeden) kaydeder: salt numara kapısı `anlamAra`dan ÖNCE kurulur. Her `anlamAra` çağrısı Vectorize'a TAM BİR sorgu gönderir (kota dolu değilse):
// kayıt `ab.vektor.query` sarmalayıcısındadır. (Görev 12a: `ara.ts` artık Worker'ın ana modül grafiğindedir (federasyon → karar-kolu → ara); bir `vi.mock("…/vektor")` ana grafik yüklendikten SONRA
// kurulduğundan `ara.ts`in zaten bağlanmış `anlamAra`sını yakalayamaz.)
const anlamAraCagrilari: unknown[][] = [];

let ab: SahteBaglam;
beforeEach(async () => {
  anlamAraCagrilari.length = 0;
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  ab = sahteBaglam();
  const sorgula = ab.depo.query;
  ab.depo.query = (...a: Parameters<typeof sorgula>) => {
    anlamAraCagrilari.push(a);
    return sorgula(...a);
  };
});
afterEach(() => {
  vi.restoreAllMocks();
});

// --- yardımcılar ------------------------------------------------------------------------------------------

const hata = (ad: string): string => `${ARSIV_KOLU_UYARI_ONEKLERI[0]}${ad}`;
/** `kararlariYaz`ın i. kararının belge kimliği (`kunyedenUri`: esas/karar numaraları tireli). */
const kid = (i: number): string => `tr://yargitay/3-hukuk-dairesi/2020-${100 + i}/2021-${200 + i}`;

/** Başvuru sorgusu: eşleşen HER parçanın `parca` ve `belge` satırına bakar (yavaş ama yalın). Hızlı biçimler buna karşı sınanır. Bağlama: (ifade, tur | null, en çok, alıntı uzunluğu). */
const BASVURU_SQL = `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?4) AS ham, b.kaynak_kolu AS kaynak_kolu, b.indeks_durumu = 'tamam' AS vektorlu, bm25(parca_fts) AS puan
  FROM parca_fts JOIN parca p ON p.rowid = parca_fts.rowid JOIN belge b ON b.kimlik = p.belge_kimlik
  WHERE parca_fts MATCH ?1 AND (?2 IS NULL OR b.tur = ?2) ORDER BY puan, parca_fts.rowid LIMIT ?3`;

/** Gerçekçi doğal dil soruları (etiket sözcüğü + yıl içerenler dahil): HİÇBİRİ salt değildir, vektör kolu çalışır (inceleme 2, §3). */
const DOGAL_SORULAR = [
  "kira sözleşmesinde tarih hatası",
  "karar düzeltme",
  "Yargıtay kararlarında manevi tazminat",
  "kararın düzeltilmesi talebi",
  "maddi tazminat 2023",
  "kanuni faiz 2024",
  "kanunsuz ceza olmaz 2023",
] as const;
/** Yalnız etiketlerden oluşan sorgular: sayı yoktur, bu yüzden salt DEĞİLDİR (vektör kolu çalışır). */
const ETIKET_YALNIZ = ["tarih", "numara", "karar", "Yargıtay kararı", "karar numarası", "hukuk genel kurulu kararı"] as const;

/** `ab.env`in yalnız verilen bağlamalarını değiştiren yeni bir ortam. */
function envKur(degisen: Partial<Record<keyof Env, unknown>>): Env {
  return Object.create(env, Object.fromEntries(Object.entries(degisen).map(([ad, deger]) => [ad, { value: deger, enumerable: true }]))) as Env;
}

/** Her `prepare`/`batch` çağrısında SQL'i kaydeden, gerçek D1'e giden sarmalayıcı. */
function izle(gercek: D1Database): { db: D1Database; sorgular: string[] } {
  const sorgular: string[] = [];
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare")
        return (sql: string) => {
          sorgular.push(sql);
          return hedef.prepare(sql);
        };
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, sorgular };
}

/** Her çağrıda fırlatan D1 (sıcak ya da soğuk katman çökmüş). */
const bozukD1 = (): D1Database =>
  ({
    prepare: () => {
      throw new Error("sahte_d1_hatasi");
    },
    batch: () => {
      throw new Error("sahte_d1_hatasi");
    },
  }) as unknown as D1Database;

/** Gerçek D1'e giden, SQL'e göre `askida` (sonuç hiç dönmez) ya da `hata` (fırlatır) uygulayan sarmalayıcı. */
function secici(gercek: D1Database, kural: (sql: string) => "askida" | "hata" | undefined): D1Database {
  return new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare")
        return (sql: string) => {
          const k = kural(sql);
          if (k === "hata") throw new Error("sahte_d1_hatasi");
          if (k === "askida") return { bind: () => ({ all: () => new Promise(() => undefined), first: () => new Promise(() => undefined), run: () => new Promise(() => undefined) }) };
          return hedef.prepare(sql);
        };
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
}

const KIRA_KARARI = "Davacı kira bedelinin tespitini istemiştir. Kiracı kira artışına itiraz etmiştir. Mahkeme kira bedelinin tespitine karar vermiştir.";
const TAZMINAT_KARARI = "Davacı haksız fiil nedeniyle manevi tazminat istemiştir. Mahkeme tazminat talebini reddetmiştir.";
const KIRA_KARARI_2 = "Kira sözleşmesinin feshi istenmiştir. Kiracı kira borcunu ödemediği için tahliye kararı verilmiştir.";

async function kararlariYaz(): Promise<void> {
  await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), KIRA_KARARI);
  await yazBelge(ab, karar({ kimlik: "yargitay:2", esas_no: "2020/102", karar_no: "2021/202" }), TAZMINAT_KARARI);
  await yazBelge(ab, karar({ kimlik: "yargitay:3", esas_no: "2020/103", karar_no: "2021/203" }), KIRA_KARARI_2);
}

/** Uzun 6098 madde 49 (bm25 uzunluk cezası alır) ve kısa 5237 madde 49: saf bm25 5237'yi öne alır, atıf önceliği 6098'i. */
async function kanunlariYaz(): Promise<void> {
  const uzun = "Kusurlu ve hukuka aykırı bir fiille başkasına zarar veren, bu zararı gidermekle yükümlüdür. Zarar gören zararın sebebini kusuru ve miktarını ispat etmelidir. Ek açıklama sözleri burada uzar.";
  await yazBelge(ab, kanun("6098"), `TÜRK BORÇLAR KANUNU\nMADDE 48 – Başka bir hüküm.\nMADDE 49 – ${uzun}\nMADDE 50 – Bir başka hüküm.`);
  await yazBelge(ab, kanun("5237", { ad: "Türk Ceza Kanunu" }), "TÜRK CEZA KANUNU\nMADDE 48 – Başka.\nMADDE 49 – Kısa hüküm.");
}

function isabet(belge: string, ozel: Partial<ArsivIsabeti> = {}): ArsivIsabeti {
  return { belge_kimlik: belge, skor: 0, kaynak_kolu: "canli", parca_sira: 0, madde_no: null, alinti: `${belge}#0`, ...ozel };
}

const sayac = async (kalem: "vektor_sorgu_gunluk"): Promise<number> =>
  (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = ?1").bind(kalem).first<{ kullanilan: number }>())?.kullanilan ?? 0;

function kunyeSatiri(i: number, ozel: Partial<SogukKunye> = {}): SogukKunye {
  return {
    corpus_id: `yargitay:${1000 + i}`,
    source: "yargitay",
    daire: "3. Hukuk Dairesi",
    esas_no: `2023/${100 + i}`,
    karar_no: `2024/${200 + i}`,
    karar_tarihi: "2024-03-15",
    metin_uzunlugu: 10,
    maskeli_sayisi: 0,
    paket: "t6-yok",
    ofset: 0,
    uzunluk: 20,
    raw_sha256: "0".repeat(64),
    ...ozel,
  };
}

async function kunyeEkle(k: SogukKunye): Promise<void> {
  await SOGUK.prepare(
    `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
  )
    .bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256)
    .run();
}

// --- RRF --------------------------------------------------------------------------------------------------

describe("rrf", () => {
  test("rrf_k60_birlestirir", () => {
    // Elle: A = [d1, d2, d3], B = [d3, d1, d4]; k = 60.
    //   d1 = 1/61 + 1/62 = 0,032522; d3 = 1/63 + 1/61 = 0,032266; d2 = 1/62 = 0,016129; d4 = 1/63 = 0,015873.
    const A = [isabet("d1", { alinti: "A-d1" }), isabet("d2", { alinti: "A-d2" }), isabet("d3", { alinti: "A-d3" })];
    const B = [isabet("d3", { alinti: "B-d3", parca_sira: 5 }), isabet("d1", { alinti: "B-d1" }), isabet("d4", { alinti: "B-d4" })];
    const sonuc = rrf([A, B]);
    expect(sonuc.map((s) => s.belge_kimlik)).toEqual(["d1", "d3", "d2", "d4"]);
    expect(sonuc[0]!.skor).toBeCloseTo(1 / 61 + 1 / 62, 12);
    expect(sonuc[1]!.skor).toBeCloseTo(1 / 63 + 1 / 61, 12);
    expect(sonuc[2]!.skor).toBeCloseTo(1 / 62, 12);
    expect(sonuc[3]!.skor).toBeCloseTo(1 / 63, 12);
    expect(RRF_K).toBe(60); // varsayılan k tipler.ts sabitidir
    // Alıntı, belgenin EN İYİ sırayı aldığı parçadan gelir: d1 A'da 1. (B'de 2.), d3 B'de 1. (A'da 3.).
    expect(sonuc.map((s) => s.alinti)).toEqual(["A-d1", "B-d3", "A-d2", "B-d4"]);
    expect(sonuc[1]!.parca_sira).toBe(5);
  });

  test("rrf_belge_duzeyine_indirir_ve_k_degisir", () => {
    // Aynı belgenin ikinci parçası sıra harcamaz ve skor eklemez: d1 = 1/(k+1), d2 = 1/(k+2) (3. DEĞİL).
    const liste = [isabet("d1", { parca_sira: 0 }), isabet("d1", { parca_sira: 1, alinti: "ikinci" }), isabet("d2")];
    const sonuc = rrf([liste], 10);
    expect(sonuc.map((s) => [s.belge_kimlik, s.parca_sira])).toEqual([["d1", 0], ["d2", 0]]);
    expect(sonuc[0]!.skor).toBeCloseTo(1 / 11, 12);
    expect(sonuc[1]!.skor).toBeCloseTo(1 / 12, 12);
  });

  test("rrf_esitlik_ilk_gorulen_ve_bos_listeler", () => {
    expect(rrf([[isabet("a")], [isabet("b")]]).map((s) => s.belge_kimlik)).toEqual(["a", "b"]);
    expect(rrf([[isabet("b")], [isabet("a")]]).map((s) => s.belge_kimlik)).toEqual(["b", "a"]);
    expect(rrf([])).toEqual([]);
    expect(rrf([[], []])).toEqual([]);
    // Tek liste: skor 1/(k+sıra), sıra korunur.
    expect(rrf([[isabet("x"), isabet("y")]]).map((s) => s.belge_kimlik)).toEqual(["x", "y"]);
  });

  test("rrf_girdiyi_degistirmez_ve_gecersiz_k_reddedilir", () => {
    const A = [isabet("d1", { skor: 7 })];
    const kopya = JSON.parse(JSON.stringify(A)) as ArsivIsabeti[];
    rrf([A]);
    expect(A).toEqual(kopya);
    for (const k of [-1, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => rrf([A], k)).toThrow(RangeError);
  });
});

// --- atıf çözümü --------------------------------------------------------------------------------------------

describe("atifCoz", () => {
  test("salt_numara_ve_atif_sorgulari", () => {
    expect(atifCoz("6098 m.49")).toEqual({ maddeler: ["49"], kanunUriler: ["tr://kanun/6098"], salt: true });
    expect(atifCoz("6098 sayılı kanunun 49. maddesi")).toEqual({ maddeler: ["49"], kanunUriler: ["tr://kanun/6098"], salt: true });
    expect(atifCoz("6098 sayılı Kanun md. 5/A")).toEqual({ maddeler: ["5_a"], kanunUriler: ["tr://kanun/6098"], salt: true });
    expect(atifCoz("6098")).toEqual({ maddeler: [], kanunUriler: ["tr://kanun/6098"], salt: true });
    expect(atifCoz("Kanun numarası 6098")).toEqual({ maddeler: [], kanunUriler: ["tr://kanun/6098"], salt: true });
    expect(atifCoz("madde 49")).toEqual({ maddeler: ["49"], kanunUriler: [], salt: true });
    // Esas/karar numarası ve tarih: salt, ama kanun numarası SAYILMAZ.
    expect(atifCoz("2023/567")).toEqual({ maddeler: [], kanunUriler: [], salt: true });
    expect(atifCoz("2023/567 sayılı kararı")).toEqual({ maddeler: [], kanunUriler: [], salt: true }); // `/` önde: kanun_567 DEĞİL (normal.ts)
  });

  test("dogal_dil_sorgusu_salt_degildir_ve_yil_kanun_sayilmaz", () => {
    expect(atifCoz("kira bedelinin tespiti").salt).toBe(false);
    expect(atifCoz("TBK m.49").salt).toBe(false); // `tbk` bir sözcük: anlam kolu çalışır
    // Doğal dil sorgusunda çıplak yıl kanun numarasına çevrilmez; yalnız `sayılı` atfı kanun sayılır.
    expect(atifCoz("2004 yılında kira artışı madde 344")).toEqual({ maddeler: ["344"], kanunUriler: [], salt: false });
    expect(atifCoz("6098 sayılı kanuna göre kira artışı")).toMatchObject({ kanunUriler: ["tr://kanun/6098"], salt: false });
    expect(atifCoz("")).toEqual({ maddeler: [], kanunUriler: [], salt: false });
  });

  test("khk_cbk_yonetmelik_niteleyicisi_kanun_numarasini_dusurur", () => {
    // `normalMetin` her `NNN sayılı`yı `kanun_NNN` yapar; KHK/CBK/yönetmelik belge kimlikleri `tr://kanun/N` DEĞİLDİR (kunyedenUri üretmez): kanun sayılmaz, anahtar araması yapılmaz.
    for (const q of [
      "375 sayılı KHK madde 5",
      "375 sayılı Kanun Hükmünde Kararname madde 5",
      "1 sayılı Cumhurbaşkanlığı Kararnamesi madde 3",
      "Cumhurbaşkanlığı Kararnamesi 1 sayılı madde 3",
      "12 sayılı CBK m.3",
      "2005 sayılı yönetmelik madde 7",
    ]) {
      const a = atifCoz(q);
      expect(a.kanunUriler, q).toEqual([]);
      expect(atifPlani(a), q).toBeNull();
    }
    // Gerçek kanun atıfları korunur (niteleyici yok; pencere dışındaki sözcükler sayılmaz).
    expect(atifCoz("6098 sayılı Türk Borçlar Kanunu madde 49").kanunUriler).toEqual(["tr://kanun/6098"]);
    expect(atifCoz("5237 sayılı Türk Ceza Kanunu m.9").kanunUriler).toEqual(["tr://kanun/5237"]);
    expect(atifCoz("6098 sayılı kanun madde 49 uyarınca kira bedelinin tespiti istenen davada hüküm kurulması gerekir ve yönetmelik").kanunUriler).toEqual(["tr://kanun/6098"]);
  });

  test("gecici_ve_ek_madde_madde_no_bicimine_eslenir", () => {
    // Saklanan `madde_no`: `gecici_5`, `ek_2_a` (parcala.ts). `geçici madde 5` düz `5`e (yanlış madde) eşlenmemeli.
    expect(atifCoz("5271 sayılı CMK geçici madde 5")).toMatchObject({ maddeler: ["gecici_5"], kanunUriler: ["tr://kanun/5271"] });
    expect(atifCoz("5271 sayılı Kanun Geçici Madde 5/A").maddeler).toEqual(["gecici_5_a"]);
    expect(atifCoz("5271 sayılı Kanun ek madde 2/A").maddeler).toEqual(["ek_2_a"]);
    // Mükerrer madde: yeni parçalar `mukerrer_298` taşır; önceki içe aktarmada metni 298'in parçasındadır, ikisi de aranır.
    expect(atifCoz("213 sayılı Kanun mükerrer 298 inci maddesi").maddeler.sort()).toEqual(["298", "mukerrer_298"]);
    expect(atifCoz("213 sayılı Kanun mükerrer madde 28").maddeler.sort()).toEqual(["28", "mukerrer_28"]);
    expect(atifCoz("193 sayılı Kanun mük. m.80").maddeler.sort()).toEqual(["80", "mukerrer_80"]);
    expect(atifCoz("2547 sayılı Kanun m.53/Ç").maddeler).toEqual(["53_ç"]);
    expect(atifCoz("5271 sayılı Kanun madde 5").maddeler).toEqual(["5"]);
    expect(atifCoz("5271 sayılı Kanun madde 5 ve geçici madde 5").maddeler.sort()).toEqual(["5", "gecici_5"]);
  });

  test("atif_modlari", () => {
    const cift = atifCoz("6098 sayılı kanunun 49. maddesi");
    const kanunYalniz = atifCoz("6098");
    const dogalKanunYalniz = atifCoz("6098 sayılı kanuna göre kira artışı");
    const dogalCift = atifCoz("6098 sayılı kanunun 344. maddesine göre kira artışı nasıl sınırlanır");
    const maddeYalniz = atifCoz("madde 49");
    const kanunPlani = { kanunUriler: ["tr://kanun/6098"], maddeler: [] };
    expect(ATIF_ONCELIGI_MODU).toBe("salt_ve_cift"); // ölçülmeden değiştirilmez
    // kapali: hiçbiri.
    for (const a of [cift, kanunYalniz, dogalKanunYalniz, dogalCift, maddeYalniz]) expect(atifPlani(a, "kapali")).toBeNull();
    // cift: yalnız kanun + madde çifti (salt olsun olmasın).
    expect(atifPlani(cift, "cift")).toEqual({ kanunUriler: ["tr://kanun/6098"], maddeler: ["49"] });
    expect(atifPlani(dogalCift, "cift")).toEqual({ kanunUriler: ["tr://kanun/6098"], maddeler: ["344"] });
    for (const a of [kanunYalniz, dogalKanunYalniz, maddeYalniz]) expect(atifPlani(a, "cift")).toBeNull();
    // salt_ve_cift: çift + SALT kanun numarası; doğal dildeki kanun-yalnız ve madde-yalnız (kanunsuz) asla.
    expect(atifPlani(cift, "salt_ve_cift")).toEqual({ kanunUriler: ["tr://kanun/6098"], maddeler: ["49"] });
    expect(atifPlani(dogalCift, "salt_ve_cift")).toEqual({ kanunUriler: ["tr://kanun/6098"], maddeler: ["344"] });
    expect(atifPlani(kanunYalniz, "salt_ve_cift")).toEqual(kanunPlani);
    expect(atifPlani(dogalKanunYalniz, "salt_ve_cift")).toBeNull();
    expect(atifPlani(maddeYalniz, "salt_ve_cift")).toBeNull(); // dizin yok: parca taraması gerekirdi
    expect(atifPlani(cift)).toEqual(atifPlani(cift, ATIF_ONCELIGI_MODU)); // varsayılan mod
  });

  test("karar_etiketi_varken_ciplak_sayi_kanun_numarasi_sayilmaz", () => {
    // N1 (inceleme 2): etiket + sayıdan ibaret karar sorgusu salt'tır (vektör kapısı) ama sayı bir YIL / esas / karar numarasıdır: `tr://kanun/N` anahtar araması YAPILMAZ.
    for (const q of [
      "Yargıtay 2004 kararları",
      "karar 2004",
      "Anayasa Mahkemesi 2021 kararları",
      "genel kurul kararı 2023",
      "Yargıtay hukuk 2023",
      "mahkeme kararı 2023",
      "daire kararı 49",
      "tarih 1923",
      "no 5",
      "sayı 5",
      "Danıştay 567 sayılı kararı",
      // Aynı sınıf, başka yazımlar: esas etiketi, zayıf mahkeme sözcüğü (yanında `kanun` yok), belirsiz etiketler (`madde`/`fıkra`/`bent`).
      "esas 2023",
      "hukuk 2023",
      "anayasa 2023", // zayıf sözcük + yıl olabilecek sayı (N10: yıl eşiği altı)
      "ceza 2023",
      "genel 2023",
      "maddesindeki 49 fıkrası",
      "bendindeki 3",
    ]) {
      const a = atifCoz(q);
      expect(a, q).toEqual({ maddeler: [], kanunUriler: [], salt: true }); // salt KALIR (vektör kapısı), kanun YOK
      expect(atifPlani(a), q).toBeNull();
    }
    // Karar etiketi varken AÇIK `N sayılı` + madde atfı hâlâ (kanun, madde) çiftidir; çıplak numara ise yine kanun sayılmaz (açık atıf için `sayılı` gerekir).
    expect(atifCoz("6098 sayılı kanunun 49. maddesi hakkında Yargıtay kararı")).toMatchObject({ maddeler: ["49"], kanunUriler: ["tr://kanun/6098"] });
    expect(atifCoz("Yargıtay kararı 6098 m.49").kanunUriler).toEqual([]);
  });

  test("kanun_etiketi_ve_yalin_numara_sorgulari_kanun_olarak_korunur", () => {
    // N1 düzeltmesi bunları BOZMAMALI: karar etiketi yok → çıplak numara kanundur (belirsiz `numara`/`no` etiketleri yanında `kanun` etiketi ister; `Ceza`/`Hukuk` zayıf sözcüklerdir, `kanun` ile birlikte karar sayılmaz).
    for (const [q, no] of [
      ["6098", "6098"],
      ["6098 sayılı", "6098"],
      ["6098 m.49", "6098"],
      ["Kanun numarası 6098", "6098"],
      ["kanun no 6098", "6098"],
      ["6098 numaralı kanun", "6098"],
      ["Ceza Kanunu 5237", "5237"],
      ["Ceza Kanunu 765", "765"], // kanun kanıtı varken `zayif` sözcük yıl eşiğine bakmaz (765 sayılı eski TCK)
      ["Hukuk Kanunu 1086", "1086"],
    ] as const) {
      const a = atifCoz(q);
      expect(a, q).toMatchObject({ kanunUriler: [`tr://kanun/${no}`], salt: true });
      expect(atifPlani(a), q).not.toBeNull();
    }
    expect(atifCoz("6098 m.49").maddeler).toEqual(["49"]);
  });

  test("kanun_kaniti_yalniz_kanun_adinin_kendi_cekim_bicimleridir", () => {
    // N9 (inceleme 3): `kanun…` ÖNEKİ salt kapısı için etikettir ama kanun KANITI değildir: türemiş sözcükler (`kanunlar`, `kanunları`, `kanuni`, `kanunsuz`, `kanunen`, `sayılır`) çıplak sayıyı kanun yapmaz.
    for (const q of ["2023 kanunları", "2004 kanunları", "kanunları 2004", "kanunlar 6098", "kanuni 2024", "kanuni 2004", "kanunsuz 2004", "kanunen 2004", "sayılır 2004"]) {
      const a = atifCoz(q);
      expect(a, q).toEqual({ maddeler: [], kanunUriler: [], salt: true }); // salt kalır (vektör kapısı), kanun YOK
      expect(atifPlani(a), q).toBeNull();
    }
    // Kanun adının KENDİ çekim biçimleri kanıttır (çıplak sayı kanun numarasıdır).
    for (const bicim of KANUN_BICIMLERI) {
      const a = atifCoz(`${bicim} 6098`);
      expect(a, bicim).toEqual({ maddeler: [], kanunUriler: ["tr://kanun/6098"], salt: true });
      expect(atifPlani(a), bicim).not.toBeNull();
    }
    for (const q of ["kanunu 2023", "2023 kanunu", "Kanun numarası 6098"]) expect(atifCoz(q).kanunUriler, q).toHaveLength(1);
  });

  test("kanun_adli_mahkeme_ve_anayasa_atiflari_kanun_olarak_bulunur", () => {
    // N10 (inceleme 3): `N sayılı` (`kanun_N`) kanun kanıtıdır, mahkeme adının hemen ardından gelen kanun adı karar etiketi değildir, yıl olamayacak kadar büyük sayı kanun numarasıdır.
    for (const [q, no] of [
      ["2709 sayılı Anayasa", "2709"],
      ["Anayasa 2709", "2709"],
      ["2797 sayılı Yargıtay Kanunu", "2797"],
      ["Yargıtay Kanunu 2797", "2797"],
      ["2575 sayılı Danıştay Kanunu", "2575"],
      ["Danıştay Kanunu 2575", "2575"],
      ["6216 sayılı Anayasa Mahkemesi Kanunu", "6216"],
      ["Anayasa Mahkemesi Kanunu 6216", "6216"],
      ["Ceza Kanunu 5237", "5237"],
    ] as const) {
      const a = atifCoz(q);
      expect(a, q).toEqual({ maddeler: [], kanunUriler: [`tr://kanun/${no}`], salt: true });
      expect(atifPlani(a), q).toEqual({ kanunUriler: [`tr://kanun/${no}`], maddeler: [] });
    }
    // Karşı denemeler: aynı sözcükler karar sorgusunda ya da yıl olabilecek sayıyla kanun yapmaz.
    for (const q of ["Anayasa Mahkemesi 2709 kararları", "Yargıtay 2797", "karar 2709", "Anayasa Mahkemesi 2021", "Yargıtay Kanunu kararları 2797"]) expect(atifCoz(q).kanunUriler, q).toEqual([]);
    // Yıl eşiği: `YIL_ESIGI` ve altı yıl olabilir (kanun değil), üstü kanun numarasıdır.
    expect(atifCoz(`Anayasa ${YIL_ESIGI}`).kanunUriler).toEqual([]);
    expect(atifCoz(`Anayasa ${YIL_ESIGI + 1}`).kanunUriler).toEqual([`tr://kanun/${YIL_ESIGI + 1}`]);
    // `numara 6098` (belirsiz etiket, kanun kanıtı yok) kabul edilmiş kayıp: parça bir atıf değildir.
    expect(atifCoz("numara 6098").kanunUriler).toEqual([]);
    // `kanun_N` kanıtı yalnız `zayif` sözcük muafiyetindedir; `belirsiz` etiket kapısını (`no 5`) AÇMAZ: `5` ikinci bir kanun numarası olmaz.
    expect(atifCoz("6098 sayılı no 5 m.3").kanunUriler).toEqual(["tr://kanun/6098"]);
  });

  test("etiket_yuzey_oneki_ile_eslesir_kokleyici_tutarsizligi_kapiyi_delmez", () => {
    // N3 (inceleme 2): kökleyici `numarasını` → `numara` ama `numarası` → `numaras`, `dairesinin` → `daire` ama `dairesi` → `daires` verir; kök kümesi bunları kaçırırdı. Yüzey önekiyle HER çekim etikettir.
    for (const q of [
      "karar numarasını 2024/100",
      "Yargıtay 3. Hukuk Dairesinin 2023/567 esas sayılı kararı",
      "esasının 2023/567 numaralı",
      "dairesindeki 2020/1234 numarası",
      "Mahkemesinin 2021/55 kararlarındaki",
      "Kurulunun 2019/12 sayısı",
      "tarihindeki 12.05.2021",
      "kararlarındaki 2023/5",
      "maddesindeki 49 fıkrası",
    ]) {
      expect(atifCoz(q).salt, q).toBe(true);
    }
    // Kök çakışması yüzünden salt sayılan HOMOGRAF sözcükler (`eden` → `e`, `dair`, `genelde` → `genel`) artık içerik sözcüğüdür: vektör kolu çalışır.
    for (const q of ["eden 2023", "dair 2023", "genelde 2023"]) expect(atifCoz(q).salt, q).toBe(false);
  });

  test("dogal_dil_sorulari_ve_yalniz_etiket_sorgulari_salt_degildir", () => {
    // N3 karşı deneme (inceleme 2, §3): önek eşleşmesi gerçek soruları salt YAPMAMALI. İçerik sözcüğü olan ya da sayısı olmayan sorgunun vektör kolu çalışır.
    for (const q of [...DOGAL_SORULAR, ...ETIKET_YALNIZ]) expect(atifCoz(q).salt, q).toBe(false);
  });
});

// --- FTS kolu -------------------------------------------------------------------------------------------------

describe("fts kolu", () => {
  test("fts_isabetleri_bm25_sirali_ve_alanlar", async () => {
    await kararlariYaz();
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(s.uyarilar).toEqual([]);
    expect(s.sogukKunyeler).toEqual([]);
    const idler = s.isabetler.map((i) => i.belge_kimlik);
    expect(idler).toHaveLength(2); // tazminat kararı hiçbir terimle eşleşmez
    expect(idler[0]).toBe(kid(1)); // üç terimle eşleşen karar önce
    const ilk = s.isabetler[0]!;
    expect(ilk).toMatchObject({ kaynak_kolu: "canli", parca_sira: 0, madde_no: null });
    expect(ilk.alinti).toContain("kira bedelinin tespitini");
    expect(ilk.skor).toBeCloseTo(1 / (RRF_K + 1), 12); // yalnız FTS listesi: RRF skoru
    expect(s.isabetler[1]!.skor).toBeCloseTo(1 / (RRF_K + 2), 12);
    // Anlam kolu da çalıştı (sorgu salt numara değil) ama D1'de `tamam` belge yok: katkısı yok.
    expect(ab.gomulenler).toHaveLength(1);
  });

  test("kokleme_sorguyu_eslestirir", async () => {
    await kararlariYaz();
    // "kiracının" kökü "kira" ile aynı kök kümesinde değil (türetme): ama "tazminatı" → "tazminat".
    const s = await arsivAra(ab, { metin: "tazminatı" });
    expect(s.isabetler.map((i) => i.belge_kimlik)).toEqual([kid(2)]);
  });

  test("sozcugun_oburkokleri_de_aranir: ünlüsü düşen, yumuşayan ve ek alınca kökü ayrılan sözcük; kökü rastlantıyla ortak olan sözcük gelmez", async () => {
    const metinler = [
      "Yoksulluk nafakasının artırılması istenmiştir.",
      "İş sözleşmesinin haklı feshine karar verilmiştir.",
      "Taşınmazın üzerindeki haczin kaldırılması gerekir.",
      "Tapu kaydı incelenmiştir.",
      "Akdeniz bölgesindeki kaya ocağı, sana ve bana aittir.", // `akde`, `ka`, `sana`: aranan sözcüklerin kısalmış kökleri
    ];
    for (const [i, m] of metinler.entries()) await yazBelge(ab, karar({ kimlik: `yargitay:${i + 1}`, esas_no: `2020/${101 + i}`, karar_no: `2021/${201 + i}` }), m, { vektorle: false });
    const bul = async (metin: string): Promise<string[]> => (await arsivAra(ab, { metin })).isabetler.map((i) => i.belge_kimlik).sort();
    expect(await bul("nafaka")).toEqual([kid(1)]);
    expect(await bul("fesih")).toEqual([kid(2)]);
    expect(await bul("haciz")).toEqual([kid(3)]);
    expect(await bul("kayıt")).toEqual([kid(4)]);
    // Sorgu sözcüğü çekimli yazılsa da: kararda «feshine», «haczin», «nafakasının» geçiyor.
    for (const [metin, no] of [["feshin", 2], ["haczi", 3], ["nafakaya", 1], ["kayıtları", 4]] as const) expect(await bul(metin), metin).toEqual([kid(no)]);
    for (const metin of ["akit", "sanat"]) expect(await bul(metin), metin).toEqual([]);
  });

  test("sozcugun_kendisi_seyrek_biciminin_onunde: bm25 seyrek terime yüksek puan verir; `feshe` geçen karar `fesih` geçenlerin önüne geçmez", async () => {
    const metinler = ["Taraflar fesih konusunda anlaşmıştır.", "Taraflar fesih hakkında görüşmüştür.", "Taraflar feshe ilişkin görüşmüştür.", ...Array(7).fill("Taraflar kira konusunda anlaşmıştır.")];
    for (const [i, m] of metinler.entries()) await yazBelge(ab, karar({ kimlik: `yargitay:${i + 1}`, esas_no: `2020/${101 + i}`, karar_no: `2021/${201 + i}` }), m, { vektorle: false });
    const idler = (await arsivAra(ab, { metin: "fesih" })).isabetler.map((i) => i.belge_kimlik);
    expect(idler).toHaveLength(3);
    expect(idler[2]).toBe(kid(3));
  });

  test("buyuk_I_ile_yazilan_sozcuk_bulunur: `Ihale` yazan «ihale» geçen kararı ve kanunu bulur", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), "İhale komisyonu kararının iptali istenmiştir.", { vektorle: false });
    await yazBelge(ab, kanun("4734"), "KAMU İHALE KANUNU\nMADDE 1 – Bu kanunun amacı ihalelerde uygulanacak esasları belirlemektir.", { vektorle: false });
    const bul = async (g: Partial<ArsivAramaGirdisi>): Promise<string[]> => (await arsivAra(ab, { metin: null, ...g })).isabetler.map((i) => i.belge_kimlik);
    expect(await bul({ metin: "Ihale", tur: "karar" })).toEqual([kid(1)]);
    expect(await bul({ metin: "Kamu Ihale Kanunu", tur: "mevzuat" })).toEqual(["tr://kanun/4734"]);
    expect(await bul({ metin: '"IHALE KOMISYONU"' })).toEqual([kid(1)]);
  });

  test("buyuk_harfli_sorguda_dogru_okunus_onde: `SINIR UYUŞMAZLIĞI` «sınır» kararlarını «sinir hastalıkları»nın önüne koyar", async () => {
    const metinler = [
      ...Array.from({ length: 30 }, (_, i) => `Taraflar arasındaki uyuşmazlık, komşu taşınmazların sınırının belirlenmesine ilişkindir. ${"Mahkemece keşif yapılmıştır. ".repeat(i % 4)}Sınır uyuşmazlığı kadastro paftasına göre çözülür.`),
      ...Array(10).fill("Davacının sinir hastalıkları servisinde tedavi gördüğü, sinir sisteminin zarar gördüğü bildirilmiştir."),
      ...Array(60).fill("Kira bedelinin tespiti istenmiştir."), // FTS5 belgelerin yarısından çoğunda geçen terime puan vermez: arşivde başka kararlar da olmalı
    ];
    for (const [i, m] of metinler.entries()) await yazBelge(ab, karar({ kimlik: `yargitay:${i + 1}`, esas_no: `2020/${101 + i}`, karar_no: `2021/${201 + i}` }), m, { vektorle: false });
    const sinirli = new Set(Array.from({ length: 30 }, (_, i) => kid(i + 1)));
    for (const metin of ["SINIR UYUŞMAZLIĞI", '"SINIR UYUŞMAZLIĞI"', "TAŞINMAZIN SINIRI", "sınır uyuşmazlığı"]) {
      const ilk10 = (await arsivAra(ab, { metin, tur: "karar" })).isabetler.slice(0, 10).map((i) => i.belge_kimlik);
      expect(ilk10.filter((k) => sinirli.has(k)), metin).toHaveLength(10);
    }
    // Yazan `I`yı `i` yerine kullandıysa öbür okunuş da bulunur.
    expect((await arsivAra(ab, { metin: "SINIR HASTALIKLARI SERVISI", tur: "karar" })).isabetler.slice(0, 10).filter((i) => !sinirli.has(i.belge_kimlik))).toHaveLength(10);
  });

  test("bitisik_gecis_onde: sözcüklerin art arda geçtiği karar, ikisini ayrı yerlerde taşıyanların önünde; ekli biçim de sayılır, sonuç sayısı değişmez", async () => {
    const metinler = [
      ...Array(8).fill("Alacağın kısmi tahsili istenmiştir. Taraflar arasındaki dava dosyası incelenmiştir."),
      "Alacaklının kısmi davanın açılmasından sonra talebini artırdığı, taraf vekillerinin dinlendiği görülmüştür.", // «dava» yazıldığı gibi geçmiyor
      ...Array(30).fill("Kira bedelinin tespiti istenmiştir."),
    ];
    for (const [i, m] of metinler.entries()) await yazBelge(ab, karar({ kimlik: `yargitay:${i + 1}`, esas_no: `2020/${101 + i}`, karar_no: `2021/${201 + i}` }), m, { vektorle: false });
    for (const metin of ["kısmi dava", "KISMI DAVA"]) {
      const idler = (await arsivAra(ab, { metin, tur: "karar" })).isabetler.map((i) => i.belge_kimlik);
      expect(idler[0], metin).toBe(kid(9));
      expect(idler, metin).toHaveLength(9); // sözcüklerden yalnız birini ya da ikisini ayrı taşıyanlar da kalır
    }
  });

  test("bas_harfi_I_yazilan_ihale_kanunu_ilk_onda: çok sayıda «kamu … kanunu» arasında 4734", async () => {
    for (let i = 0; i < 14; i++) await yazBelge(ab, kanun(String(5000 + i)), `KAMU GÖREVLİLERİ KANUNU\nMADDE 1 – Bu kanun kamu görevlilerini kapsar. Kamu kanunu sayılır.`, { vektorle: false });
    await yazBelge(ab, kanun("4734"), "KAMU İHALE KANUNU\nMADDE 1 – Bu kanunun amacı ihalelerde uygulanacak esasları belirlemektir.", { vektorle: false });
    expect((await arsivAra(ab, { metin: "Kamu Ihale Kanunu", tur: "mevzuat" })).isabetler.slice(0, 10).map((i) => i.belge_kimlik)).toContain("tr://kanun/4734");
  });

  test("hukumet_hangi_yazimla_aranirsa_aransin_iki_yazimli_karar_da_bulunur", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), "Hükûmet konağının onarımı için açılan dava.", { vektorle: false });
    await yazBelge(ab, karar({ kimlik: "yargitay:2", esas_no: "2020/102", karar_no: "2021/202" }), "Hükümet konağının onarımı için açılan dava.", { vektorle: false });
    for (const metin of ["hükûmet", "hükümet", "hükümetin", '"hükûmet konağının"', '"hükümet konağının"']) {
      expect((await arsivAra(ab, { metin })).isabetler.map((i) => i.belge_kimlik).sort(), metin).toEqual([kid(1), kid(2)]);
    }
  });

  test("tur_suzgeci_limitten_once_uygulanir", async () => {
    await kararlariYaz();
    await yazBelge(ab, kanun("6098"), "TÜRK BORÇLAR KANUNU\nMADDE 1 – Kira bedeli taraflarca belirlenir.");
    const hepsi = await arsivAra(ab, { metin: "kira" });
    expect(hepsi.isabetler.map((i) => i.belge_kimlik).sort()).toEqual(["tr://kanun/6098", kid(1), kid(3)]);
    const mevzuat = await arsivAra(ab, { metin: "kira", tur: "mevzuat" });
    expect(mevzuat.isabetler.map((i) => i.belge_kimlik)).toEqual(["tr://kanun/6098"]);
    expect(mevzuat.isabetler[0]!.madde_no).toBe("1");
    const kararlar = await arsivAra(ab, { metin: "kira", tur: "karar" });
    expect(kararlar.isabetler.map((i) => i.belge_kimlik).sort()).toEqual([kid(1), kid(3)]);
    expect((await arsivAra(ab, { metin: "kira", tur: "rg" })).isabetler).toEqual([]);
  });

  test("yalniz_fts_ve_vektor_bekleyen_belgeler_da_bulunur", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), KIRA_KARARI, { vektorle: false }); // yalniz_fts
    await yazBelge(ab, karar({ kimlik: "yargitay:3", esas_no: "2020/103", karar_no: "2021/203" }), KIRA_KARARI_2); // vektor_bekliyor
    const s = await arsivAra(ab, { metin: "kira" });
    expect(s.isabetler).toHaveLength(2);
  });

  test("tur_suzgeci_aday_sinirindan_once_uygulanir", async () => {
    // 60 kısa kanun parçası bm25'te üsttedir ve süzgeçsiz ilk ADAY_SAYISI adayı doldurur: istenen türün (karar) parçaları LIMIT'ten ÖNCE süzülmezse hiç gelmez.
    await kararlariYaz();
    for (let i = 0; i < ADAY_SAYISI + 10; i++) await yazBelge(ab, kanun(String(7000 + i)), "MADDE 1 – Kira.", { vektorle: false });
    const kararMi = (i: ArsivIsabeti): boolean => i.belge_kimlik.startsWith("tr://yargitay/");
    const suzgecsiz = await arsivAra(ab, { metin: "kira" });
    expect(suzgecsiz.isabetler.some(kararMi)).toBe(false); // adayların hepsi kanun: önkoşul (test süzgeci gerçekten sınıyor)
    const kararlar = await arsivAra(ab, { metin: "kira", tur: "karar" });
    expect(kararlar.isabetler.map((i) => i.belge_kimlik).sort()).toEqual([kid(1), kid(3)]);
    const mevzuat = await arsivAra(ab, { metin: "kira", tur: "mevzuat" });
    expect(mevzuat.isabetler).toHaveLength(ARSIV_ISABET_AZAMI);
    expect(mevzuat.isabetler.every((i) => !kararMi(i))).toBe(true);
  });

  test("iki_asamali_sorgu_join_before_limit_ile_ayni_sonuc_kumesi", async () => {
    // `tur` yokken kullanılan iki aşamalı biçim (FTS top-K → join) ile eski join-before-limit biçimi, ADAY_SAYISI'ndan çok eşleşmede AYNI sıralı kümeyi verir.
    for (let i = 0; i < 70; i++) {
      await yazBelge(ab, karar({ kimlik: `yargitay:${i + 10}`, esas_no: `2020/${300 + i}`, karar_no: `2021/${400 + i}` }), `Kira ${"sözcük ".repeat(i % 9)} uyuşmazlığı numara ${i}.`, { vektorle: false });
    }
    for (let i = 0; i < 25; i++) await yazBelge(ab, kanun(String(7000 + i)), `MADDE 1 – Kira ${"hüküm ".repeat(i % 5)}bedeli.`, { vektorle: false });
    const ifade = ftsSorgusu("kira bedeli").ifade!;
    const calistir = async (sql: string, ...bag: unknown[]): Promise<Array<{ belge_kimlik: string; sira: number; puan: number }>> =>
      (await DB.prepare(sql).bind(...bag).all<{ belge_kimlik: string; sira: number; puan: number }>()).results;
    const ilk = await calistir(FTS_SQL_ILK, ifade, ADAY_SAYISI, 800);
    const eski = await calistir(BASVURU_SQL, ifade, null, ADAY_SAYISI, 800);
    expect(ilk).toHaveLength(ADAY_SAYISI); // 95 parçanın hepsi eşleşir: top-K gerçekten kesiyor
    expect(ilk.map((r) => [r.belge_kimlik, r.sira, r.puan])).toEqual(eski.map((r) => [r.belge_kimlik, r.sira, r.puan]));
    // Sıralama bm25 artan (düşük = ilgili); eşitlikte rowid.
    for (let i = 1; i < ilk.length; i++) expect(ilk[i - 1]!.puan).toBeLessThanOrEqual(ilk[i]!.puan);
    // `arsivAra` `tur` yokken ilkini, karar aramasında belge başına tek parça getiren sorguyu kullanır (kullanılan SQL günlük/izleme ile doğrulanır).
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    await arsivAra(ab, { metin: "kira bedeli" });
    await arsivAra(ab, { metin: "kira bedeli", tur: "karar" });
    expect(sorgular.filter((q) => q === FTS_SQL_ILK)).toHaveLength(1);
    expect(sorgular.filter((q) => q === FTS_SQL_KARAR)).toHaveLength(1);
  });

  test("madde_numarali_dogal_dil_sorgusunda_karar_sozcuk_kolunda_kalir", async () => {
    // Probe A regresyonu: ADAY_SAYISI'ndan çok kanunda aynı madde numarası (m.42) varken, sorguyla eşleşen karar lexical listeden DÜŞMEMELİ (madde-yalnız öncelik katmanı olsaydı 50 kanunun m.42'si
    // adayları doldurur, karar kaybolurdu). FTS sıralaması saf bm25'tir.
    for (let i = 0; i < ADAY_SAYISI + 30; i++) await yazBelge(ab, kanun(String(7000 + i)), "MADDE 42 – Kısa hüküm.", { vektorle: false });
    await yazBelge(
      ab,
      karar({ kimlik: "aym:1", tur: "AYM_NORM", kaynak: "aym", esas_no: "2008/16", karar_no: "2008/116", daire: null, mahkeme: "Anayasa Mahkemesi" }),
      "Anayasa Mahkemesi, başörtüsü düzenlemesini Anayasa'nın 10. ve 42. maddelerine aykırı bularak iptal etmiştir. Yükseköğretimde başörtüsü yasağı kaldırılmıştır.",
      { vektorle: false },
    );
    const s = await arsivAra(ab, { metin: "2008'de Anayasa'nın 10. ve 42. maddelerinde yapılan başörtüsü düzenlemesini iptal eden Anayasa Mahkemesi kararı" });
    expect(s.uyarilar).toEqual([]);
    expect(s.isabetler[0]!.belge_kimlik).not.toMatch(/^tr:\/\/kanun\//); // ilk sırada karar (kanunların m.42'si değil)
    expect(s.isabetler.some((i) => !i.belge_kimlik.startsWith("tr://kanun/"))).toBe(true);
    expect(s.isabetler.every((i) => i.skor < ATIF_SKORU)).toBe(true); // atıf anahtar araması yok (kanun numarası yok): hiçbir isabet öncelikli değil
  });

  test("atif_cifti_basa_konur_rrf_disinda", async () => {
    await kanunlariYaz();
    // Saf bm25 (kanun yok → anahtar araması yok): kısa 5237 madde 49 önde (uzunluk normalleştirmesi).
    const bm25Yalniz = await arsivAra(ab, { metin: "hüküm madde 49" });
    expect(bm25Yalniz.isabetler[0]!.belge_kimlik).toBe("tr://kanun/5237");
    ab.gomulenler.length = 0; // yukarıdaki sorgu (salt numara DEĞİL: `hüküm` bir sözcük) gömüldü ve kota harcadı; aşağıdakiler harcamamalı
    const kotaOnce = await sayac("vektor_sorgu_gunluk");
    expect(kotaOnce).toBe(1);

    const s = await arsivAra(ab, { metin: "6098 m.49" });
    expect(s.uyarilar).toEqual([]);
    expect(s.isabetler.map((i) => i.belge_kimlik)).toEqual(["tr://kanun/6098", "tr://kanun/5237"]); // tekrar yok
    expect(s.isabetler[0]).toMatchObject({ madde_no: "49", parca_sira: 2, skor: ATIF_SKORU, kaynak_kolu: "canli" });
    expect(s.isabetler[0]!.alinti).toContain("MADDE 49");
    expect(s.isabetler[1]!.skor).toBeCloseTo(1 / (RRF_K + 1), 12); // geri kalanı FTS'in RRF skoru (atıf sonucu RRF'e girmedi: 5237 hâlâ 1. sırada sayılır)
    // Salt numara sorgusu: gömme YOK, Vectorize YOK, kota harcanmadı.
    expect(ab.gomulenler).toEqual([]);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(kotaOnce);

    const dogal = await arsivAra(ab, { metin: "6098 sayılı kanunun 49. maddesi" });
    expect(dogal.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", madde_no: "49", skor: ATIF_SKORU });
    expect(ab.gomulenler).toEqual([]); // bu da salt atıf
    expect(await sayac("vektor_sorgu_gunluk")).toBe(kotaOnce);
    // Doğal dil sorgusunda da (kanun + madde ikisi de var) çift bulunur ve başa konur; anlam kolu çalışır.
    const nl = await arsivAra(ab, { metin: "6098 sayılı kanunun 49. maddesine göre zarar veren kişinin sorumluluğu" });
    expect(nl.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", madde_no: "49", skor: ATIF_SKORU });
    expect(ab.gomulenler).toHaveLength(1);
  });

  test("atif_cifti_aday_sinirindan_bagimsiz_bulunur", async () => {
    // 6098 m.49 uzundur ve saf bm25'te ADAY_SAYISI'nın DIŞINDA kalır (daha kısa 60 başka kanunun m.49'u önde): anahtar araması yine bulur, skorlama sorgusu buna ihtiyaç duymaz.
    const uzun = Array.from({ length: 30 }, (_, i) => `sözcük${i}`).join(" ");
    await yazBelge(ab, kanun("6098"), `MADDE 48 – Başka.\nMADDE 49 – ${uzun}.\nMADDE 50 – Başka.`, { vektorle: false });
    for (let i = 0; i < ADAY_SAYISI + 10; i++) await yazBelge(ab, kanun(String(7000 + i)), "MADDE 49 – Kısa hüküm.", { vektorle: false });
    const yalniz = await arsivAra(ab, { metin: "hüküm madde 49" });
    expect(yalniz.isabetler.some((i) => i.belge_kimlik === "tr://kanun/6098")).toBe(false); // saf bm25: aday sınırının dışında
    const s = await arsivAra(ab, { metin: "6098 m.49" });
    expect(s.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", madde_no: "49", skor: ATIF_SKORU });
    expect(s.isabetler.filter((i) => i.belge_kimlik === "tr://kanun/6098")).toHaveLength(1);
  });

  test("salt_kanun_numarasi_kanunun_ilk_parcasi_ve_tur_suzgeci", async () => {
    await kanunlariYaz();
    for (const metin of ["6098", "Kanun numarası 6098"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler[0], metin).toMatchObject({ belge_kimlik: "tr://kanun/6098", parca_sira: 0, skor: ATIF_SKORU });
      expect(s.isabetler[0]!.alinti).toContain("TÜRK BORÇLAR KANUNU");
    }
    expect((await arsivAra(ab, { metin: "6098", tur: "mevzuat" })).isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", skor: ATIF_SKORU });
    expect((await arsivAra(ab, { metin: "6098", tur: "karar" })).isabetler).toEqual([]); // anahtar araması da `tur` süzgecine uyar
    expect(ab.gomulenler).toEqual([]);
    // Doğal dil sorgusundaki yalın `6098 sayılı` anahtar araması BAŞLATMAZ (yalnız salt sorguda ya da madde ile birlikte).
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    await arsivAra(ab, { metin: "6098 sayılı kanuna göre kira artışı" });
    expect(sorgular.some((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL)).toBe(false);
  });

  test("karar_etiketli_sorguda_yil_kanun_numarasi_olarak_one_cikmaz", async () => {
    // N1 (inceleme 2) regresyonu: 2004 numaralı kanun (İcra ve İflas Kanunu) VAR ve bir karar ondan söz ediyor. `Yargıtay 2004 kararları` salt'tır (etiket + sayı) ama 2004 bir YILDIR:
    // kanun `ATIF_SKORU` ile başa konmamalı (yanlış belge, en yüksek skorla, RRF dışında: sonraki hiçbir sıralama bunu düzeltemez).
    await yazBelge(ab, kanun("2004", { ad: "İcra ve İflas Kanunu" }), "İCRA VE İFLAS KANUNU\nMADDE 1 – Bu Kanun icra takiplerini düzenler.", { vektorle: false });
    await yazBelge(ab, karar({ kimlik: "yargitay:7", esas_no: "2020/107", karar_no: "2021/207" }), "Yargıtay, 2004 sayılı İcra ve İflas Kanunu uyarınca yapılan takibe ilişkin kararı onamıştır.", { vektorle: false });
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    for (const metin of ["Yargıtay 2004 kararları", "karar 2004"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.uyarilar, metin).toEqual([]);
      expect(s.isabetler[0]!.belge_kimlik, metin).toBe(kid(7)); // karar sözcük kolundan bulunur ve ilk sıradadır
      expect(s.isabetler.every((i) => i.skor < ATIF_SKORU), metin).toBe(true); // hiçbir isabet "tam eşleşme" skoruyla öne çıkmadı
    }
    expect(sorgular.some((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL)).toBe(false); // anahtar araması hiç başlamadı
    expect(anlamAraCagrilari).toHaveLength(0); // sorgu salt kalır: vektör kapısı hâlâ çalışır
    // Karşı deneme (test boş değil): aynı veride yalın `2004`, `Kanun numarası 2004` ve `2004 sayılı` kanunun kendisini başa koyar.
    for (const metin of ["2004", "Kanun numarası 2004", "2004 sayılı"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler[0], metin).toMatchObject({ belge_kimlik: "tr://kanun/2004", parca_sira: 0, skor: ATIF_SKORU });
    }
    expect(sorgular.some((q) => q === ATIF_KANUN_SQL)).toBe(true);
  });

  test("turemis_kanun_sozcugu_ve_yil_kanun_numarasi_olarak_one_cikmaz", async () => {
    // N9 (inceleme 3) regresyonu: `kanuni 2004` / `kanunlar 2004` salt'tır ama `kanun…` önekli TÜREMİŞ sözcük kanun kanıtı değildir: 2004 numaralı kanun başa konmamalı.
    await yazBelge(ab, kanun("2004", { ad: "İcra ve İflas Kanunu" }), "İCRA VE İFLAS KANUNU\nMADDE 1 – Bu Kanun icra takiplerini düzenler.", { vektorle: false });
    await yazBelge(ab, karar({ kimlik: "yargitay:7", esas_no: "2020/107", karar_no: "2021/207" }), "Yargıtay, kanuni faiz ve kanunlar uyarınca 2004 yılındaki takibe ilişkin kararı onamıştır.", { vektorle: false });
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    for (const metin of ["kanuni 2004", "kanunlar 2004", "2004 kanunları", "kanunları 2004", "sayılır 2004"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.uyarilar, metin).toEqual([]);
      expect(s.isabetler.every((i) => i.skor < ATIF_SKORU), metin).toBe(true); // hiçbir isabet "tam eşleşme" skoruyla öne çıkmadı
    }
    expect(sorgular.some((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL)).toBe(false);
    expect(anlamAraCagrilari).toHaveLength(0); // sorgular salt kalır
    // Karşı deneme (test boş değil): kanun adının KENDİ biçimleri aynı veride kanunu başa koyar.
    for (const metin of ["kanun 2004", "2004 kanunu", "kanunun 2004"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler[0], metin).toMatchObject({ belge_kimlik: "tr://kanun/2004", parca_sira: 0, skor: ATIF_SKORU });
    }
  });

  test("kanun_adli_mahkeme_ve_anayasa_atiflari_kanunu_basa_koyar", async () => {
    // N10 (inceleme 3): mahkeme/anayasa sözcüğü kanun adının parçası olan atıflar kaybolmamalı; aynı sözcüklerle bir karar da vardır ve kanundan sonra gelmelidir.
    await yazBelge(ab, kanun("2709", { ad: "Türkiye Cumhuriyeti Anayasası" }), "TÜRKİYE CUMHURİYETİ ANAYASASI\nMADDE 1 – Devletin şekli Cumhuriyettir.", { vektorle: false });
    await yazBelge(ab, kanun("2797", { ad: "Yargıtay Kanunu" }), "YARGITAY KANUNU\nMADDE 1 – Yargıtay, yüksek mahkemedir.", { vektorle: false });
    await yazBelge(ab, kanun("6216", { ad: "Anayasa Mahkemesinin Kuruluşu ve Yargılama Usulleri Hakkında Kanun" }), "ANAYASA MAHKEMESİ KANUNU\nMADDE 1 – Anayasa Mahkemesi kuruluşu.", { vektorle: false });
    await yazBelge(ab, kanun("2023", { ad: "Başka Kanun" }), "BAŞKA KANUN\nMADDE 1 – Anayasa hükmü yoktur.", { vektorle: false });
    await yazBelge(
      ab,
      karar({ kimlik: "yargitay:7", esas_no: "2020/107", karar_no: "2021/207" }),
      "Yargıtay kararı: Anayasa, Yargıtay Kanunu ve Anayasa Mahkemesi Kanunu uyarınca 2709 2797 6216 sayılı hükümler karar altına alınmıştır.",
      { vektorle: false },
    );
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    for (const [metin, kimlik] of [
      ["2709 sayılı Anayasa", "tr://kanun/2709"],
      ["Anayasa 2709", "tr://kanun/2709"],
      ["Yargıtay Kanunu 2797", "tr://kanun/2797"],
      ["2797 sayılı Yargıtay Kanunu", "tr://kanun/2797"],
      ["Anayasa Mahkemesi Kanunu 6216", "tr://kanun/6216"],
      ["6216 sayılı Anayasa Mahkemesi Kanunu", "tr://kanun/6216"],
    ] as const) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler[0], metin).toMatchObject({ belge_kimlik: kimlik, parca_sira: 0, skor: ATIF_SKORU });
      expect(s.isabetler.filter((i) => i.skor >= ATIF_SKORU), metin).toHaveLength(1); // yalnız bir "tam eşleşme"
    }
    expect(anlamAraCagrilari).toHaveLength(0); // hepsi salt: vektör kapısı hâlâ çalışır
    // Karşı deneme: yıl olabilecek sayı ve karar etiketli sorgular aynı veride kanun başa KOYMAZ.
    const oncesi = sorgular.filter((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL).length;
    for (const metin of ["Anayasa 2023", "Anayasa Mahkemesi 2709 kararları", "Yargıtay 2797"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler.every((i) => i.skor < ATIF_SKORU), metin).toBe(true);
    }
    expect(sorgular.filter((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL).length).toBe(oncesi);
  });

  test("atif_cifti_tur_suzgecine_uyar", async () => {
    // N8 (inceleme 2): (kanun, madde) anahtar araması da `tur` süzgecine uyar (`ATIF_CIFT_SQL`'den `tur` kalkarsa `tur=karar` sonucunun başına kanun sızardı).
    await yazBelge(ab, kanun("6098"), "TÜRK BORÇLAR KANUNU\nMADDE 48 – Başka bir hüküm.\nMADDE 49 – Zarar veren, zararı giderir.", { vektorle: false });
    await yazBelge(ab, karar({ kimlik: "yargitay:5", esas_no: "2020/105", karar_no: "2021/205" }), "Davacı, 6098 sayılı Kanun'un 49. maddesine dayanarak zararının tazminini istemiştir.", { vektorle: false });
    const hepsi = await arsivAra(ab, { metin: "6098 m.49" });
    expect(hepsi.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", madde_no: "49", skor: ATIF_SKORU }); // süzgeçsiz: kanun başta
    expect(hepsi.isabetler.map((i) => i.belge_kimlik)).toContain(kid(5)); // karar sözcük kolundan gelir (önkoşul: `tur=karar` boş dönmez)
    const kararlar = await arsivAra(ab, { metin: "6098 m.49", tur: "karar" });
    expect(kararlar.isabetler.map((i) => i.belge_kimlik)).toEqual([kid(5)]); // yalnız karar
    expect(kararlar.isabetler[0]!.skor).toBeLessThan(ATIF_SKORU); // kanun anahtar araması karara sızmadı
    const mevzuat = await arsivAra(ab, { metin: "6098 m.49", tur: "mevzuat" });
    expect(mevzuat.isabetler.map((i) => i.belge_kimlik)).toEqual(["tr://kanun/6098"]); // yalnız kanun
    expect(mevzuat.isabetler[0]).toMatchObject({ madde_no: "49", skor: ATIF_SKORU });
    expect((await arsivAra(ab, { metin: "6098 m.49", tur: "rg" })).isabetler).toEqual([]);
  });

  test("khk_niteleyicisi_kanun_anahtar_aramasini_baslatmaz", async () => {
    await yazBelge(ab, kanun("375"), "KANUN\nMADDE 5 – Madde hükmü.", { vektorle: false }); // tr://kanun/375 vardır; sorgu KHK 375'i soruyor
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    const s = await arsivAra(ab, { metin: "375 sayılı KHK madde 5" });
    expect(sorgular.some((q) => q === ATIF_KANUN_SQL || q === ATIF_CIFT_SQL)).toBe(false);
    expect(s.isabetler.every((i) => i.skor < ATIF_SKORU)).toBe(true); // yanlış kanunun m.5'i "tam eşleşme" diye öne çıkmadı
    // Niteleyicisiz aynı atıf çifti bulunur.
    const kanunSorgusu = await arsivAra(ab, { metin: "375 sayılı Kanun madde 5" });
    expect(kanunSorgusu.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/375", madde_no: "5", skor: ATIF_SKORU });
  });

  test("gecici_madde_gecici_no_ile_aranir", async () => {
    await yazBelge(ab, kanun("5271"), "CEZA MUHAKEMESİ KANUNU\nMADDE 5 – Adli yargıda görevli mahkemeler.\nGEÇİCİ MADDE 5 – Geçiş hükmü bu maddede düzenlenmiştir.", { vektorle: false });
    const gecici = await arsivAra(ab, { metin: "5271 sayılı kanun geçici madde 5" });
    expect(gecici.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/5271", madde_no: "gecici_5", skor: ATIF_SKORU });
    expect(gecici.isabetler[0]!.alinti).toContain("GEÇİCİ MADDE 5");
    const duz = await arsivAra(ab, { metin: "5271 sayılı kanun madde 5" });
    expect(duz.isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/5271", madde_no: "5", skor: ATIF_SKORU });
    expect(duz.isabetler[0]!.alinti).toContain("Adli yargıda");
  });

  test("mukerrer_madde_sorgusu_mukerrer_parcayi_getirir_duz_madde_yalniz_yedektir", async () => {
    // Aranan anahtarlar değil, dönen parça sınanır: düz 298 kanunda hep önce gelir, `sira`ya göre o kazanırdı (B5 incelemesi I3).
    const uzun = "Düz maddenin birden çok parçaya bölünen uzun hükmü burada sürer. ".repeat(2000); // düz 298 tek başına parça tavanını (16) doldurur
    await yazBelge(ab, kanun("213"), `VERGİ USUL KANUNU\nMadde 298 – ${uzun}\nMükerrer Madde 298 – Enflasyon düzeltmesi hükmü.\nMadde 299 – Başka hüküm.`, { vektorle: false });
    expect((await DB.prepare("SELECT count(*) AS n FROM parca WHERE madde_no = '298'").first<{ n: number }>())!.n).toBeGreaterThan(16);
    for (const metin of ["213 sayılı Kanun mükerrer 298 inci maddesi", "213 sayılı Kanun mükerrer madde 298", "213 sayılı Kanun mük. m.298"]) {
      const s = await arsivAra(ab, { metin });
      expect(s.isabetler[0], metin).toMatchObject({ belge_kimlik: "tr://kanun/213", madde_no: "mukerrer_298", skor: ATIF_SKORU });
      expect(s.isabetler[0]!.alinti, metin).toContain("Enflasyon düzeltmesi");
    }
    // Düz madde istenince düz madde gelir.
    expect((await arsivAra(ab, { metin: "213 sayılı Kanun madde 298" })).isabetler[0]).toMatchObject({ madde_no: "298", skor: ATIF_SKORU });
    // `mukerrer_80` parçası yoksa (B5'ten önce yazılmış kayıt: mükerrer metin düz maddenin parçasındadır) düz numara yedektir.
    await yazBelge(ab, kanun("193"), "GELİR VERGİSİ KANUNU\nMadde 80 – Diğer kazanç ve iratlar.\nMadde 81 – Başka hüküm.", { vektorle: false });
    expect((await arsivAra(ab, { metin: "193 sayılı Kanun mükerrer 80 inci maddesi" })).isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/193", madde_no: "80", skor: ATIF_SKORU });
  });

  test("anahtar_aramalari_dizin_kullanir_tarama_yok", async () => {
    await kararlariYaz();
    await kanunlariYaz();
    const plan = async (sql: string, ...bag: unknown[]): Promise<string> => (await DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...bag).all<{ detail: string }>()).results.map((r) => r.detail).join("\n");
    // Süzgeçsiz FTS sorgusu: FTS eşleşmesi sürücü, `parca`/`belge` yalnız anahtarla aranır, `SCAN` yok (süzgeçliler: «mahkeme ve tür süzgeci»).
    const ilk = await plan(FTS_SQL_ILK, 'kok:"kira"', ADAY_SAYISI, 800);
    expect(ilk).toMatch(/VIRTUAL TABLE INDEX/);
    expect(ilk).not.toMatch(/SCAN (?:p|b)\b/);
    expect(ilk).toMatch(/SEARCH p USING INTEGER PRIMARY KEY/);
    // Atıf anahtar aramaları: kanunun parçalarına `UNIQUE(belge_kimlik, sira)` dizini önekiyle gidilir; `parca` taranmaz.
    const cift = await plan(ATIF_CIFT_SQL, '["tr://kanun/6098"]', '["49"]', null, 800, 16);
    expect(cift).toMatch(/SEARCH p USING (?:COVERING )?INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\?\)/);
    expect(cift).not.toMatch(/SCAN (?:p|b)\b/);
    const kanunYalniz = await plan(ATIF_KANUN_SQL, '["tr://kanun/6098"]', null, 800);
    expect(kanunYalniz).toMatch(/SEARCH p USING (?:COVERING )?INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\? AND sira=\?\)/);
    expect(kanunYalniz).not.toMatch(/SCAN (?:p|b)\b/);
  });

  test("fts_kolu_butceye_baglidir_fts_zaman_asimi", async () => {
    await kararlariYaz();
    for (const k of [1, 2, 3]) expect(await vektorle(ab, kid(k))).toBe("tamam");
    ab.gomulenler.length = 0;
    const gercek = env.ARSIV_SICAK;
    // FTS sorgusu (`parca_fts MATCH`) askıda kalır; kota sayacı, D1 birleştirmesi ve atıf sorguları gerçek D1'e gider.
    ab.env = envKur({ ARSIV_SICAK: secici(gercek, (sql) => (sql.includes("parca_fts MATCH") ? "askida" : undefined)) });
    const baslangic = Date.now();
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" }, 200);
    expect(Date.now() - baslangic).toBeLessThan(1500); // askıdaki FTS sorgusu çağıranı BEKLETMEZ
    expect(s.uyarilar).toEqual([hata("fts_zaman_asimi")]);
    expect(s.isabetler.length).toBeGreaterThan(0); // isabetler anlam kolundan: diğer kollar etkilenmedi
  });

  test("fts_maliyeti_gunluge_yazilir", async () => {
    await kararlariYaz();
    const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    const olay = gunluk.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>).find((o) => o.olay === "arsiv_ara")!;
    expect(typeof olay.fts_rows_read).toBe("number");
    expect(olay.fts_rows_read as number).toBeGreaterThan(0);
    expect(typeof olay.fts_ms).toBe("number");
    expect(olay.atif_rows_read).toBeNull(); // atıf kolu çalışmadı
    // Yalnız sayılar: günlük satırı sorgu metni taşımaz.
    expect(JSON.stringify(olay)).not.toContain("kira");
  });

  test("sorgu_metni_gunluge_yazilmaz", async () => {
    await kararlariYaz();
    const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const gizli = "GIZLI-SORGU-ifadesi kira bedelinin";
    await arsivAra(ab, { metin: gizli, kunye: { daire: "3. HD", esas_no: "2023/101" } });
    const satirlar = gunluk.mock.calls.map((c) => String(c[0]));
    expect(satirlar.length).toBeGreaterThan(0);
    for (const satir of satirlar) {
      expect(satir.toLowerCase()).not.toContain("gizli");
      expect(satir).not.toContain("kira bedelinin");
      expect(satir).not.toContain("2023/101");
    }
    expect(satirlar.some((s) => s.includes('"olay":"arsiv_ara"'))).toBe(true);
  });
});

// --- mahkeme süzgeci ------------------------------------------------------------------------------------------

describe("mahkeme ve tür süzgeci", () => {
  /** Alfabetik DEĞİL: aralıkları sıralamak `kimlikAraliklari`nın işidir. */
  const MAHKEMELER = ["yerel", "aym", "emsal", "yargitay", "istinaf", "danistay"];
  const YUKSEK = ["yargitay", "danistay"];
  /** `MAHKEMELER`in bütün alt kümeleri (64). */
  const altKumeler = (): string[][] => Array.from({ length: 2 ** MAHKEMELER.length }, (_, b) => MAHKEMELER.filter((_m, i) => (b >> i) & 1));
  const aym = (i: number) => karar({ kimlik: `aym:${i}`, kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm", esas_no: `2019/${1000 + i}`, karar_no: null });
  /** Kimliğin önekinden bilinen mahkeme; `null`: önek söylemiyor. */
  const mahkemesi = (kimlik: string): string | null => (kimlik.startsWith("korpus:emsal:") ? "emsal" : (/^tr:\/\/([a-z]+)\//.exec(kimlik)?.[1] ?? null));
  type Satir = { belge_kimlik: string; sira: number; puan: number };
  const calistir = async (sql: string, ...bag: unknown[]): Promise<{ satirlar: Satir[]; okunan: number }> => {
    const s = await DB.prepare(sql)
      .bind(...bag)
      .all<Satir & { havuz?: number }>();
    return { satirlar: s.results.map(({ havuz: _havuz, ...satir }) => satir), okunan: s.meta.rows_read }; // `havuz` yalnız karar sorgusundadır
  };
  const mahkemeyle = (ifade: string, mahkemeler: readonly string[], azami = ADAY_SAYISI) => {
    const { yon, araliklar } = kimlikAraliklari(mahkemeler);
    return calistir(FTS_SQL_MAHKEME, ifade, JSON.stringify(araliklar), yon, azami, 800);
  };

  /** Her mahkemeden kararlar, adresi olmayan kararlar ve karar olmayan belgeler; kimlikler `tr://` aralığının iki yanında da var. */
  async function karisikYaz(): Promise<void> {
    const yaz = (k: Parameters<typeof yazBelge>[1], i: number) => yazBelge(ab, k, `Kira ${"sözcük ".repeat(i % 7)}bedeli uyuşmazlığı ${i}.`, { vektorle: false });
    for (let i = 0; i < 60; i++) {
      const no = (yil: number) => ({ esas_no: `${yil}/${300 + i}`, karar_no: `${yil + 1}/${400 + i}` });
      await yaz(aym(i), i);
      if (i < 20) await yaz(karar({ kimlik: `yargitay:${i}`, ...no(2010) }), i + 1);
      if (i < 12) await yaz(karar({ kimlik: `bedesten:d${i}`, tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire", ...no(2011) }), i + 2);
      if (i < 9) await yaz(karar({ kimlik: `bedesten:i${i}`, tur: "ISTINAFHUKUK", mahkeme: "İstanbul Bölge Adliye Mahkemesi", daire: null, ...no(2012) }), i + 3);
      if (i < 7) await yaz(karar({ kimlik: `bedesten:y${i}`, tur: "YERELHUKUK", mahkeme: `${i % 2 ? "Zonguldak" : "Adana"} 1. Sulh Hukuk Mahkemesi`, daire: null, ...no(2013) }), i + 4); // aralığın iki ucuna yakın adresler
      if (i < 3) await yaz(adressizKarar(`korpus:emsal:${i}`, no(2014)), i);
      if (i < 3) await yaz(karar({ kimlik: `bedesten:adressiz-${i}`, tur: "YARGITAYKARARI", daire: null, ...no(2016) }), i); // `tr://`den önce
      if (i < 3) await yaz(karar({ kimlik: `yargitay:adressiz-${i}`, daire: null, ...no(2015) }), i); // `tr://`den sonra
      if (i < 5) await yaz(kanun(String(7000 + i)), i);
      if (i < 3) await yaz(kanun(String(8000 + i), { kimlik: `mevzuat_gov:yonetmelik.${i}`, tur: "Yönetmelik" }), i);
      if (i < 3) await yaz(kanun(String(8100 + i), { kimlik: `uyap:yonetmelik.${i}`, tur: "Yönetmelik" }), i);
      if (i < 3) await yaz(rgKalemi({ kimlik: `resmi_gazete:2027-01-20:${i}`, sira: i }), i);
    }
  }

  test("mahkeme_suzgeci_aday_sinirindan_once_uygulanir", async () => {
    await kararlariYaz();
    for (let i = 0; i < ADAY_SAYISI + 10; i++) await yazBelge(ab, aym(i), "Kira.", { vektorle: false });
    const kimlikler = async (g: Partial<ArsivAramaGirdisi>): Promise<string[]> => (await arsivAra(ab, { metin: "kira", tur: "karar", ...g })).isabetler.map((i) => i.belge_kimlik);
    expect((await kimlikler({})).every((k) => k.startsWith("tr://aym/"))).toBe(true); // önkoşul: süzgeçsiz adayların hepsi AYM
    expect((await kimlikler({ mahkemeler: YUKSEK })).sort()).toEqual([kid(1), kid(3)]);
    const anayasa = await kimlikler({ mahkemeler: ["aym"] });
    expect(anayasa).toHaveLength(ARSIV_ISABET_AZAMI);
    expect(anayasa.every((k) => k.startsWith("tr://aym/"))).toBe(true);
    expect(await kimlikler({ mahkemeler: ["istinaf"] })).toEqual([]);
  });

  test("her_mahkeme_kumesinde_sonuc_bagimsiz_kuralla_ayni: bütün kararlar en iyi parçalarının puan sırasıyla, önekle süzülmüş, ilk 50", async () => {
    await karisikYaz();
    const dolgu = "Dosya kapsamındaki sentetik açıklama metni. ".repeat(60);
    for (const [i, k] of [karar({ kimlik: "yargitay:uzun", esas_no: "2017/1", karar_no: "2018/1" }), aym(900)].entries())
      await yazBelge(ab, k, Array.from({ length: 6 }, (_, n) => `${n + 1}. ${"Kira bedeli. ".repeat(1 + ((n + i) % 3))}${dolgu}`).join("\n\n"), { vektorle: false });
    const ifade = ftsSorgusu("kira bedeli").ifade!;
    const { satirlar: parcalar } = await calistir(BASVURU_SQL, ifade, "karar", 10_000, 800);
    const hepsi = parcalar.filter((s, i) => parcalar.findIndex((x) => x.belge_kimlik === s.belge_kimlik) === i);
    expect(hepsi).toHaveLength(60 + 20 + 12 + 9 + 7 + 3 + 3 + 3 + 2);
    expect(parcalar.length).toBeGreaterThan(hepsi.length + 5); // önkoşul: iki kararın birden çok parçası eşleşti
    let kesilen = 0;
    for (const mahkemeler of altKumeler()) {
      const beklenen = hepsi.filter((s) => mahkemesi(s.belge_kimlik) === null || mahkemeler.includes(mahkemesi(s.belge_kimlik)!));
      if (beklenen.length > ADAY_SAYISI) kesilen++;
      expect((await mahkemeyle(ifade, mahkemeler)).satirlar, mahkemeler.join("+") || "(boş)").toEqual(beklenen.slice(0, ADAY_SAYISI));
    }
    expect(kesilen).toBeGreaterThan(10); // aday sınırı çoğu kümede gerçekten kesiyor
  });

  test("kimlik_araliklari: AYM istenince atılacaklar toplanır, öbür hâllerde tutulacaklar; emsal öneki de buna göre girer", () => {
    const EMSAL = ["korpus:emsal:", "korpus:emsal;"];
    expect(kimlikAraliklari(["aym"])).toEqual({ yon: 0, araliklar: [["tr://", "tr://aym/"], ["tr://aym0", "tr:/0"], EMSAL] });
    expect(kimlikAraliklari(["aym", "emsal"])).toEqual({ yon: 0, araliklar: [["tr://", "tr://aym/"], ["tr://aym0", "tr:/0"]] });
    expect(kimlikAraliklari(["istinaf", "emsal"])).toEqual({ yon: 1, araliklar: [["tr://istinaf/", "tr://istinaf0"], EMSAL] });
    expect(kimlikAraliklari(["istinaf"])).toEqual({ yon: 1, araliklar: [["tr://istinaf/", "tr://istinaf0"]] });
  });

  test("aday_sayisi_ve_alinti: süzgeçli arama, eleyecek bir şey yokken süzgeçsiz aramayla aynı sonucu verir", async () => {
    // İlk kararın parçaları tek başına 20 adayı doldurur: ikinci karar ancak aday sınırı 50 ise gelir. Alıntı da kırpılmadan aynı kalmalıdır.
    const uzun = "Dosya kapsamındaki sentetik açıklama metni. ".repeat(60);
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), Array.from({ length: 30 }, (_, i) => `${i + 1}. Kira bedeli kira. ${uzun}`).join("\n\n"), { vektorle: false });
    await yazBelge(ab, karar({ kimlik: "yargitay:2", esas_no: "2020/102", karar_no: "2021/202" }), `Kira. ${uzun}`, { vektorle: false });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM parca WHERE belge_kimlik = ?1").bind(kid(1)).first("n")).toBeGreaterThan(20);
    const suzgecsiz = await arsivAra(ab, { metin: "kira bedeli", tur: "karar" });
    expect(suzgecsiz.isabetler.map((i) => i.belge_kimlik)).toEqual([kid(1), kid(2)]);
    expect((await arsivAra(ab, { metin: "kira bedeli", tur: "karar", mahkemeler: YUKSEK })).isabetler).toEqual(suzgecsiz.isabetler);
  });

  test.each([["mahkeme süzgeciyle", YUKSEK], ["süzgeçsiz", undefined]] as const)("tek_uzun_karar: 67 parçalık karar kısa kararların yerini almaz (%s)", async (_ad, mahkemeler) => {
    const dolgu = "Dosya kapsamındaki sentetik açıklama metni. ".repeat(60);
    await yazBelge(ab, karar({ kimlik: "yargitay:99", esas_no: "2020/99", karar_no: "2021/99" }), Array.from({ length: 67 }, (_, i) => `${i + 1}. Kira alacağı kira alacağı. ${dolgu}`).join("\n\n"), { vektorle: false });
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM parca").first("n")).toBeGreaterThan(ADAY_SAYISI);
    // Kısa kararlar sözü bir kez ve uzun metin içinde taşır: puanları uzun kararın bütün parçalarının gerisindedir.
    for (let i = 0; i < 12; i++) await yazBelge(ab, karar({ kimlik: `yargitay:k${i}`, esas_no: `2020/${100 + i}`, karar_no: `2021/${200 + i}` }), `Kira alacağı. ${dolgu}${dolgu.slice(0, 400)}`, { vektorle: false });
    const s = await arsivAra(ab, { metin: "kira alacağı", tur: "karar", ...(mahkemeler === undefined ? {} : { mahkemeler }) });
    expect(new Set(s.isabetler.map((i) => i.belge_kimlik)).size).toBe(13);
    expect(s.isabetler[0]!.belge_kimlik).toBe("tr://yargitay/3-hukuk-dairesi/2020-99/2021-99"); // sıra değişmez: uzun karar yine başta
    expect(s.havuzDolu).toBeUndefined();
  });

  test("sorgu_dizin_kullanir: eşleşme bir kez çalışır, `parca` ve `belge` taranmaz", async () => {
    await kararlariYaz();
    for (const mahkemeler of [YUKSEK, ["aym"], ["aym", "istinaf"]]) {
      const { yon, araliklar } = kimlikAraliklari(mahkemeler);
      const r = await DB.prepare(`EXPLAIN QUERY PLAN ${FTS_SQL_MAHKEME}`).bind('kok:"kira"', JSON.stringify(araliklar), yon, ADAY_SAYISI, 800).all<{ detail: string }>();
      const plan = r.results.map((x) => x.detail).join("\n");
      // `0:M…` eşleşmeyi bir kez çalıştırır; `0:=M…` olsaydı eşleşme (ve bm25) kümedeki HER parça için baştan koşardı: gerçek veride sorgu dakikalarca bitmedi.
      expect(plan).toMatch(/SCAN parca_fts VIRTUAL TABLE INDEX 0:M/);
      expect(plan).not.toMatch(/VIRTUAL TABLE INDEX \d+:=/);
      expect(plan).toMatch(/SEARCH pp USING COVERING INDEX sqlite_autoindex_parca_1 \(belge_kimlik>\? AND belge_kimlik<\?\)/);
      expect(plan).toMatch(/SEARCH bb USING INDEX sqlite_autoindex_belge_1 \(kimlik<\?\)/);
      expect(plan).toMatch(/SEARCH bb USING INDEX sqlite_autoindex_belge_1 \(kimlik>\?\)/);
      expect(plan).not.toMatch(/SCAN (?:p|pp|b|bb)\b/);
    }
  });

  test("okunan_satir: parça satırı yalnız havuz için okunur; eşleşme sayısıyla büyümez", async () => {
    await karisikYaz();
    const ifade = ftsSorgusu("kira bedeli").ifade!;
    const AZ = 2; // havuz (`AZ` × kat) eşleşen karar sayısının çok altında
    const basvuru = (await calistir(BASVURU_SQL, ifade, "karar", AZ, 800)).okunan;
    for (const mahkemeler of [YUKSEK, ["aym"]]) expect((await mahkemeyle(ifade, mahkemeler, AZ)).okunan, mahkemeler.join("+")).toBeLessThan(basvuru);
  });

  test("tur_suzgeci_basvuruyla_ayni: 26 sorgu, üç tür; aynı parçalar, aynı puan, aynı sıra", async () => {
    await karisikYaz();
    for (let i = 0; i < ADAY_SAYISI + 10; i++) await yazBelge(ab, kanun(String(9000 + i)), `MADDE 1 – Kira ${"sözcük ".repeat(i % 5)}bedeli ${i}.`, { vektorle: false });
    const sorgular = ["kira", "bedel", "sözcük", "uyuşmazlık", "kira bedeli", "kira sözcük bedeli uyuşmazlığı", ...Array.from({ length: 20 }, (_, i) => `${["kira", "bedeli", "sözcük", "uyuşmazlığı"][i % 4]} ${3 * i}`)];
    let kesilen = 0;
    for (const sorgu of sorgular) {
      const ifade = ftsSorgusu(sorgu).ifade!;
      for (const [tur, yon] of [["mevzuat", 1], ["karar", 0], ["rg", 1]] as const) {
        const { satirlar: beklenen } = await calistir(BASVURU_SQL, ifade, tur, ADAY_SAYISI, 800);
        if (beklenen.length === ADAY_SAYISI) kesilen++;
        expect((await calistir(tur === "karar" ? FTS_SQL_KARAR : FTS_SQL_TUR, ifade, tur, yon, ADAY_SAYISI, 800)).satirlar, `${sorgu}, ${tur}`).toEqual(beklenen); // her karar tek parça
      }
    }
    expect(kesilen).toBeGreaterThan(20); // aday sınırı çoğu sorguda gerçekten kesiyor
  });

  test("tur_suzgeci_son_aralik: kimliği ASCII'nin sonunda kalan mevzuat da bulunur; SQL elle (`wrangler d1 execute`) çalıştırılabilir", async () => {
    await yazBelge(ab, kanun("8200", { kimlik: "~son:1", tur: "Yönetmelik" }), "Kira bedeli.", { vektorle: false });
    expect((await DB.prepare("SELECT kimlik FROM belge").first("kimlik"))).toBe("~son:1"); // önkoşul: kimlik olduğu gibi yazıldı
    const bul = async (tur: "mevzuat" | "karar"): Promise<string[]> => (await arsivAra(ab, { metin: "kira", tur })).isabetler.map((i) => i.belge_kimlik);
    expect(await bul("mevzuat")).toEqual(["~son:1"]);
    expect(await bul("karar")).toEqual([]);
    expect(FTS_SQL_TUR + FTS_SQL_KARAR).not.toMatch(/[\u{10000}-\u{10FFFF}]/u); // Windows'ta wrangler U+10FFFF geçen komutta düşer
  });

  test("tur_suzgeci_dizin_kullanir: eşleşme bir kez çalışır, eşleşen parçaların satırına bakılmaz", async () => {
    await kararlariYaz();
    for (const [tur, yon] of [["mevzuat", 1], ["karar", 0]] as const) {
      const r = await DB.prepare(`EXPLAIN QUERY PLAN ${tur === "karar" ? FTS_SQL_KARAR : FTS_SQL_TUR}`).bind('kok:"kira"', tur, yon, ADAY_SAYISI, 800).all<{ detail: string }>();
      const plan = r.results.map((x) => x.detail).join("\n");
      expect(plan).toMatch(/SCAN parca_fts VIRTUAL TABLE INDEX 0:M/);
      expect(plan).not.toMatch(/VIRTUAL TABLE INDEX \d+:=/); // eşleşme kümedeki her parça için baştan koşmaz
      expect(plan).toMatch(/LIST SUBQUERY/); // küme bir kez toplanır
      expect(plan).toMatch(/SEARCH bb USING INDEX sqlite_autoindex_belge_1 \(kimlik>\? AND kimlik<\?\)/); // mahkeme adresli kararların `belge` satırı okunmaz
      expect(plan).toMatch(/SEARCH pp USING COVERING INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\?\)/);
      expect(plan).not.toMatch(/SEARCH pp USING INTEGER PRIMARY KEY|SCAN (?:p|pp|b|bb)\b/); // canlıda 8 saniyelik biçim eşleşen her parçanın satırına gidiyordu
    }
  });

  test("tur_suzgeci_kucuk_kumeyi_toplar: karar aranırken karar olmayanlar (yön 0), öbür türlerde istenen tür (yön 1)", async () => {
    await kararlariYaz();
    const baglanan: unknown[][] = [];
    const db = new Proxy(env.ARSIV_SICAK, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (sql === FTS_SQL_TUR || sql === FTS_SQL_KARAR ? { bind: (...b: unknown[]) => (baglanan.push(b.slice(1, 4)), hedef.prepare(sql).bind(...b)) } : hedef.prepare(sql));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    ab.env = envKur({ ARSIV_SICAK: db });
    for (const tur of ["karar", "mevzuat", "rg"] as const) await arsivAra(ab, { metin: "kira", tur });
    expect(baglanan).toEqual([["karar", 0, ADAY_SAYISI], ["mevzuat", 1, ADAY_SAYISI], ["rg", 1, ADAY_SAYISI]]);
  });

  test("her_turun_kendi_sorgusu: belge başına tek parça yalnız karar aramasındadır", async () => {
    await kararlariYaz();
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    const ftsler = (): string[] => sorgular.splice(0).filter((q) => q.includes("parca_fts MATCH"));
    await arsivAra(ab, { metin: "kira", tur: "karar" });
    expect(ftsler()).toEqual([FTS_SQL_KARAR]);
    await arsivAra(ab, { metin: "kira", tur: "mevzuat" });
    expect(ftsler()).toEqual([FTS_SQL_TUR]);
    await arsivAra(ab, { metin: "kira" });
    expect(ftsler()).toEqual([FTS_SQL_ILK]);
    await arsivAra(ab, { metin: "kira", tur: "karar", mahkemeler: YUKSEK });
    expect(ftsler()).toEqual([FTS_SQL_MAHKEME]);
  });

  test("vectorize_suzgeci: istenen mahkemeler anlam kolunda da topK'dan önce süzülür", async () => {
    await kararlariYaz();
    for (let i = 0; i < ADAY_SAYISI + 5; i++) await yazBelge(ab, aym(i), "Kira bedelinin tespiti.");
    for (const { kimlik } of (await DB.prepare("SELECT kimlik FROM belge").all<{ kimlik: string }>()).results) expect(await vektorle(ab, kimlik)).toBe("tamam");
    // Sözcük kolu bozuk: isabetler yalnız anlam kolundan gelir.
    ab.env = envKur({ ARSIV_SICAK: secici(env.ARSIV_SICAK, (sql) => (sql.includes("parca_fts MATCH") ? "hata" : undefined)) });
    const ara = async (g: Partial<ArsivAramaGirdisi>): Promise<string[]> => (await arsivAra(ab, { metin: "kira bedelinin tespiti", tur: "karar", ...g })).isabetler.map((i) => i.belge_kimlik);
    expect((await ara({})).every((k) => k.startsWith("tr://aym/"))).toBe(true); // önkoşul
    expect((await ara({ mahkemeler: YUKSEK })).sort()).toEqual([kid(1), kid(2), kid(3)]);
    expect(ab.depo.sorgular.at(-1)!.secenek?.filter).toEqual({ tur: { $eq: "karar" }, mahkeme_duzeyi: { $in: [...YUKSEK, "adressiz"] } });
  });

  test("atif_onceligi_etkilenmez: kanun atfı karar aramasına sızmaz, mevzuat aramasında başta kalır", async () => {
    await kanunlariYaz();
    await yazBelge(ab, karar({ kimlik: "yargitay:5", esas_no: "2020/105", karar_no: "2021/205" }), "Davacı, 6098 sayılı Kanun'un 49. maddesine dayanarak zararının tazminini istemiştir.", { vektorle: false });
    await yazBelge(ab, aym(1), "6098 sayılı Kanun'un 49. maddesi uyarınca yapılan başvuru.", { vektorle: false });
    const kararlar = await arsivAra(ab, { metin: "6098 m.49", tur: "karar", mahkemeler: YUKSEK });
    expect(kararlar.isabetler.map((i) => i.belge_kimlik)).toEqual([kid(5)]);
    expect(kararlar.isabetler[0]!.skor).toBeLessThan(ATIF_SKORU);
    expect((await arsivAra(ab, { metin: "6098 m.49", tur: "mevzuat" })).isabetler[0]).toMatchObject({ belge_kimlik: "tr://kanun/6098", madde_no: "49", skor: ATIF_SKORU });
  });

  test("okuma_kotasi_dolu_ve_zaman_asimi: uyarılar süzgeçsiz aramadakiyle aynı", async () => {
    await kararlariYaz();
    const ara = (butce?: number) => arsivAra(ab, { metin: "2020/101", tur: "karar", mahkemeler: YUKSEK }, butce); // salt numara: anlam kolu çalışmaz
    ab.env = envKur({ ARSIV_SICAK: secici(env.ARSIV_SICAK, (sql) => (sql === FTS_SQL_MAHKEME ? "askida" : undefined)) });
    expect((await ara(200)).uyarilar).toEqual([hata("fts_zaman_asimi")]);
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    expect((await ara()).uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]);
    expect(sorgular).not.toContain(FTS_SQL_MAHKEME); // kota doluyken sorgu gönderilmez
  });

  test("gecersiz_kullanim_cagiran_hatasidir: karar dışı türle, türsüz ya da boş kümeyle", async () => {
    for (const g of [{ tur: "mevzuat" as const, mahkemeler: YUKSEK }, { mahkemeler: YUKSEK }, { tur: "karar" as const, mahkemeler: [] }]) await expect(arsivAra(ab, { metin: "kira", ...g })).rejects.toThrow(RangeError);
  });
});

// --- anlam kolu ve birleştirme -------------------------------------------------------------------------------

describe("anlam kolu ve hibrit", () => {
  test("anlam_yalniz_isabeti_birlesir_ve_ortak_belge_one_gecer", async () => {
    await kararlariYaz();
    // Üç belgeyi vektörle; tazminat kararının vektörünü sorgunun vektörüne taşı: FTS'te hiç eşleşmeyen belge anlam kolundan gelir.
    for (const k of ["1", "2", "3"]) expect(await vektorle(ab, kid(Number(k)))).toBe("tamam");
    ab.gomulenler.length = 0; // `vektorle` belge parçalarını gömdü; aşağıda yalnız sorgu gömmesi sayılır
    const sorgu = "kira bedelinin tespiti";
    const tazminat = ab.depo.kayitlar.get(`${kid(2)}#0`)!;
    tazminat.values = sahteVektor(sorgu);
    const kira = ab.depo.kayitlar.get(`${kid(1)}#0`)!;
    kira.values = sahteVektor("tamamen baska sozcukler"); // anlam kolunda ikinci, FTS'te birinci
    const s = await arsivAra(ab, { metin: sorgu });
    expect(s.uyarilar).toEqual([]);
    const idler = s.isabetler.map((i) => i.belge_kimlik);
    // 201: FTS 1. + anlam sırası; 202: yalnız anlam 1.; 203: FTS 2. (+ belki anlam).
    expect(idler).toContain(kid(2));
    expect(idler.indexOf(kid(1))).toBeLessThan(idler.indexOf(kid(2)));
    // Vektör sorgusu sorgu önekiyle gömüldü ve topK = ADAY_SAYISI.
    expect(ab.gomulenler).toEqual([`task: search result | query: ${sorgu}`]);
    expect(ab.depo.sorgular).toHaveLength(1);
    expect(ab.depo.sorgular[0]!.secenek?.topK).toBe(ADAY_SAYISI);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(1);
    // Her isabetin skoru RRF skorudur (iki listenin toplamı ≤ 2/(k+1)).
    for (const i of s.isabetler) expect(i.skor).toBeLessThanOrEqual(2 / (RRF_K + 1) + 1e-12);
  });

  test("yalniz_anlam: sözcük ya da atıf kolunun getirdiği belge sayılmaz", async () => {
    await kanunlariYaz();
    for (const no of ["6098", "5237"]) expect(await vektorle(ab, `tr://kanun/${no}`)).toBe("tamam");
    const ara = async (metin: string) => (await arsivAra(ab, { metin, tur: "mevzuat" })).yalnizAnlam;
    expect(await ara("hukuka aykırı fiil")).toEqual(new Set(["tr://kanun/5237"]));
    expect(await ara("hüküm")).toBeUndefined(); // iki kanunda da geçer
    ab.env = envKur({ ARSIV_SICAK: secici(env.ARSIV_SICAK, (sql) => (sql.includes("parca_fts MATCH") ? "hata" : undefined)) });
    expect(await ara("6098 sayılı Kanun'un 49. maddesi hukuka aykırı fiil")).toEqual(new Set(["tr://kanun/5237"])); // 6098'i atıf kolu getirdi
  });

  test("iki_kume_ayri_sayilir: sözcükle bulunanlar ve yalnız anlamla bulunanlar, her biri en çok ARSIV_ISABET_AZAMI; sıra RRF sırasıdır", async () => {
    const adres = (no: number) => `tr://yargitay/3-hukuk-dairesi/2020-${no}/2021-${no}`;
    const nolar = (bas: number, adet: number) => Array.from({ length: adet }, (_, i) => bas + i);
    for (const [bas, metin] of [[101, "Kira."], [201, "Velayet."]] as const) {
      for (const no of nolar(bas, ARSIV_ISABET_AZAMI + 1)) await yazBelge(ab, karar({ kimlik: `yargitay:${no}`, esas_no: `2020/${no}`, karar_no: `2021/${no}` }), metin, { vektorle: false });
    }
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam'").run();
    vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(nolar(201, ARSIV_ISABET_AZAMI + 1).map(adres)));
    const s = await arsivAra(ab, { metin: "kira", tur: "karar" });
    expect(s.isabetler.map((i) => i.belge_kimlik)).toEqual(nolar(0, ARSIV_ISABET_AZAMI).flatMap((i) => [adres(101 + i), adres(201 + i)]));
    expect(s.yalnizAnlam).toEqual(new Set(nolar(201, ARSIV_ISABET_AZAMI).map(adres)));
  });

  test("tur_suzgeci_vectorize_filtresine_gider", async () => {
    await kararlariYaz();
    await arsivAra(ab, { metin: "kira bedelinin tespiti", tur: "karar" });
    expect(ab.depo.sorgular[0]!.secenek?.filter).toEqual({ tur: { $eq: "karar" } });
  });

  test("salt_numara_sorgusunda_embed_yok", async () => {
    await kanunlariYaz();
    const s = await arsivAra(ab, { metin: "6098 m.49" });
    expect(s.isabetler.length).toBeGreaterThan(0);
    expect(ab.gomulenler).toEqual([]);
    expect(ab.depo.sorgular).toEqual([]);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(0); // günlük sorgu kotası da harcanmaz
  });

  test("salt_numara_ve_esas_karar_kaliplarinda_anlam_ara_cagrilmaz_kota_harcanmaz", async () => {
    await kanunlariYaz();
    await kararlariYaz();
    await kunyeEkle(kunyeSatiri(1));
    const sayiSorgulari = [
      "6098",
      "6098 m.49",
      "6098 sayılı kanunun 49. maddesi",
      "2023/567", // esas/karar numarası
      "2023/101 2024/201",
      "E. 2023/567 K. 2024/100",
      "Esas No: 2023/567 Karar No: 2024/100",
      "esas 2020/101 karar 2021/201 tarih 12.05.2021",
      "12.05.2021",
      "  49  ",
      // Çekimli/bitişik etiket biçimleri (kök karşılaştırması): inceleme I2'de sızan yazımlar.
      "karar numarası 2024/100",
      "esas numarası 2023/567",
      "karar tarihi 12.05.2021",
      "2023/567 sayılı kararı",
      "Kanun numarası 6098",
      "2023/567 esas sayısı",
      "2023/567E 2024/100K",
      // N3 (inceleme 2): kökleyicinin tutarsız kırptığı çekimli etiketler (`numarasını`, `dairesinin`): yüzey önekiyle eşleşir, vektör kolu ASLA çalışmaz.
      "karar numarasını 2024/100",
      "Yargıtay 3. Hukuk Dairesinin 2023/567 esas sayılı kararı",
      "esasının 2023/567 numaralı",
      "dairesindeki 2020/1234 numarası",
      "Mahkemesinin 2021/55 kararlarındaki",
      // N1 (inceleme 2): karar etiketi + yıl/sayı da salt'tır (kanun anahtar araması yapılmaması ayrıca sınanır).
      "Yargıtay 2004 kararları",
      "karar 2004",
      "tarih 1923",
      // Mahkeme/daire adı + numara: esas/karar numarası kalıbıdır (vektör kolu çalışmaz).
      "Yargıtay 3. Hukuk Dairesi 2023/567 E.",
      "Danıştay 5. Daire 2020/1234 E., 2021/567 K.",
      "Yargıtay Hukuk Genel Kurulu 2019/12 E. 2021/345 K.",
      "Anayasa Mahkemesi 2008/16 E. 2008/116 K.",
    ];
    for (const metin of sayiSorgulari) {
      anlamAraCagrilari.length = 0;
      const s = await arsivAra(ab, { metin });
      expect(anlamAraCagrilari, metin).toHaveLength(0); // anlamAra HİÇ çağrılmadı
      expect(ab.gomulenler, metin).toEqual([]); // gömme yok
      expect(ab.depo.sorgular, metin).toEqual([]); // Vectorize sorgusu yok
      expect(s.uyarilar, metin).toEqual([]); // vektör kolunun atlanması bir HATA değildir
    }
    expect(await sayac("vektor_sorgu_gunluk")).toBe(0); // günlük sorgu kotası hiç harcanmadı
    // Yalnız FTS ve soğuk kol çalışır: numara kalıbı FTS'ten gelir, künye soğuktan.
    const s = await arsivAra(ab, { metin: "2020/101", kunye: { daire: "3. H.D.", esas_no: "2023/101" } });
    expect(s.sogukKunyeler).toEqual([kunyeSatiri(1)]);
    expect(anlamAraCagrilari).toHaveLength(0);
    expect(await sayac("vektor_sorgu_gunluk")).toBe(0);
    // Karşı deneme: içinde sözcük olan sorgu vektör kolunu çalıştırır (kapı yalnız salt numarayı tutar).
    for (const metin of ["kira 2023/567", "TBK m.49", "E. 2023/567 kira bedelinin tespiti", "Yargıtay kira bedelinin tespiti 2023/567"]) {
      anlamAraCagrilari.length = 0;
      await arsivAra(ab, { metin });
      expect(anlamAraCagrilari, metin).toHaveLength(1);
    }
    expect(await sayac("vektor_sorgu_gunluk")).toBe(4);
  });

  test("dogal_dil_sorulari_ve_yalniz_etiket_sorgulari_vektor_kolunu_calistirir", async () => {
    await kararlariYaz();
    const sorgular = [...DOGAL_SORULAR, ...ETIKET_YALNIZ];
    for (const metin of sorgular) {
      anlamAraCagrilari.length = 0;
      const s = await arsivAra(ab, { metin });
      expect(anlamAraCagrilari, metin).toHaveLength(1); // salt kapısı gerçek soruları KESMEZ
      expect(s.uyarilar, metin).toEqual([]);
    }
    expect(await sayac("vektor_sorgu_gunluk")).toBe(sorgular.length);
  });

  test("vektor_asilir_fts_doner", async () => {
    await kararlariYaz();
    ab.depo.query = () => new Promise(() => undefined); // sahte vektör HİÇ dönmez
    const baslangic = Date.now();
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" }); // varsayılan bütçe: ARSIV_BUTCESI_MS
    const gecen = Date.now() - baslangic;
    expect(gecen).toBeLessThanOrEqual(ARSIV_BUTCESI_MS + 100);
    expect(gecen).toBeGreaterThanOrEqual(ARSIV_BUTCESI_MS - 50); // bütçe dolana dek beklenir, sonra döner
    expect(s.uyarilar).toEqual([hata("vektor_zaman_asimi")]);
    expect(s.isabetler.map((i) => i.belge_kimlik)[0]).toBe(kid(1)); // isabetler FTS'ten
    expect(s.isabetler).toHaveLength(2);
  }, 15_000);

  test("verilen_butce_kisa_ise_ona_gore_zaman_asimi", async () => {
    await kararlariYaz();
    ab.depo.query = () => new Promise(() => undefined);
    const baslangic = Date.now();
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" }, 200);
    const gecen = Date.now() - baslangic;
    expect(gecen).toBeLessThan(1500); // hiç dönmeyen alt sorgu çağıranı BEKLETMEZ
    expect(s.uyarilar).toEqual([hata("vektor_zaman_asimi")]);
    expect(s.isabetler).toHaveLength(2);
  });

  test("etkin_butce_sinirlanir_ve_dogrulanir", () => {
    expect(etkinButceMs()).toBe(ARSIV_BUTCESI_MS);
    expect(etkinButceMs(250)).toBe(250);
    expect(etkinButceMs(0)).toBe(0);
    expect(etkinButceMs(60_000)).toBe(ARSIV_BUTCESI_MS); // aracın bütçesi ne olursa olsun arşiv kolu en çok ARSIV_BUTCESI_MS alır
    for (const kotu of [-1, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => etkinButceMs(kotu)).toThrow(RangeError);
  });

  test("ai_hata_fts_doner", async () => {
    await kararlariYaz();
    ab.gomme.hata = true;
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(s.uyarilar).toEqual([hata("embed")]);
    expect(s.isabetler.map((i) => i.belge_kimlik)[0]).toBe(kid(1));
    expect(ab.depo.sorgular).toEqual([]); // gömme olmadan Vectorize sorgulanmaz
  });

  test("vectorize_hatasi_vektor_uyarisi", async () => {
    await kararlariYaz();
    ab.depo.sorguHatasi = true;
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(s.uyarilar).toEqual([hata("vektor")]);
    expect(s.isabetler).toHaveLength(2);
  });

  test("vektor_sorgu_gunluk_kotasi", async () => {
    await kararlariYaz();
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('vektor_sorgu_gunluk', ?1, ?2)")
      .bind(donemBasi("vektor_sorgu_gunluk", SAAT), VEKTOR_SORGU_TAVANI_GUNLUK)
      .run();
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(s.uyarilar).toEqual([hata("kota")]);
    expect(ab.gomulenler).toEqual([]); // gömme de yapılmadı
    expect(ab.depo.sorgular).toEqual([]); // vektör sorgusu yapılmadı
    expect(await sayac("vektor_sorgu_gunluk")).toBe(VEKTOR_SORGU_TAVANI_GUNLUK); // aşılmadı
    expect(s.isabetler.map((i) => i.belge_kimlik)[0]).toBe(kid(1));
  });

  test("anlam_ara_kotayi_kendisi_ayirir_arsiv_ara_tekrar_ayirmaz", async () => {
    await kararlariYaz();
    await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(await sayac("vektor_sorgu_gunluk")).toBe(1); // tek sorgu = tek ayırma
  });

  test("reranker_kapali_ai_cagrisi_yok", async () => {
    expect(RERANKER_ACIK).toBe(false);
    await kararlariYaz();
    const aiCagrilari: unknown[] = [];
    // Gömme `ab.embed` dikişindendir; `env.AI`ya (yeniden sıralayıcının tek yolu) giden HER çağrı kaydedilir ve fırlatır.
    ab.env = envKur({
      AI: {
        run: (...a: unknown[]) => {
          aiCagrilari.push(a);
          throw new Error("ai_cagrilmamali");
        },
      },
    });
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(aiCagrilari).toEqual([]);
    expect(s.uyarilar).toEqual([]);
    expect(s.isabetler.length).toBeGreaterThan(0);
  });
});

// --- D1 hataları ----------------------------------------------------------------------------------------------

describe("hata yalıtımı", () => {
  test("d1_hata_bos_ve_uyari", async () => {
    await kararlariYaz();
    ab.env = envKur({ ARSIV_SICAK: bozukD1() });
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" }); // fırlatmamalı
    expect(s.isabetler).toEqual([]);
    expect(s.sogukKunyeler).toEqual([]);
    expect(s.uyarilar).toContain(hata("fts"));
    expect(s.uyarilar).toContain(hata("d1")); // anlam kolu da aynı D1'e (kota sayacı) dokunur ve kendi aşamasıyla düşer
    expect(ab.depo.sorgular).toEqual([]);
  });

  test("fts_d1_hatasi_anlam_kolunu_dusurmez", async () => {
    await kararlariYaz();
    for (const k of ["1", "2", "3"]) await vektorle(ab, kid(Number(k)));
    // Yalnız FTS sorgusu (parca_fts MATCH) bozuk; kota ve D1 birleştirmesi çalışır.
    const gercek = env.ARSIV_SICAK;
    const secici = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (sql: string) => {
            if (sql.includes("parca_fts MATCH")) throw new Error("sahte_fts_hatasi");
            return hedef.prepare(sql);
          };
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    ab.env = envKur({ ARSIV_SICAK: secici });
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(s.uyarilar).toEqual([hata("fts")]);
    expect(s.isabetler.length).toBeGreaterThan(0); // isabetler anlam kolundan
  });

  // N-8 (yeniden inceleme 1): sorgu terim tavanında (12) kesiliyorsa kesme sessiz kalmaz; arşiv kolunun `notlar`ında (sorgu_yorumu.notlar'a gider) sabit, sayılı not.
  test("N-8: 12'den fazla terimli sorguda arsivAra notlar'da kesmeyi bildirir (sorgu metni/terimler yazılmaz); tavan altında not yok", async () => {
    await kararlariYaz();
    const uzun = "kira bedelinin tespiti davası hakkında kiracı itirazı üzerine mahkeme kararı verilmesi gereken somut uyuşmazlık kapsamında ÖZEL-IBARE-XQZ değerlendirme";
    const s = await arsivAra(ab, { metin: uzun });
    expect(s.notlar).toEqual([terimKesmeNotu(ftsSorgusu(uzun).kesilen)]);
    expect(ftsSorgusu(uzun).kesilen).toBeGreaterThan(0);
    expect(s.notlar![0]).toMatch(/ilk 12 terim/);
    expect(s.notlar!.join(" ")).not.toMatch(/ÖZEL-IBARE|xqz|kira bedelinin/i); // sorgudan hiçbir sözcük notta yok: yalnız sayılar
    const kisa = await arsivAra(ab, { metin: "kira bedelinin tespiti" });
    expect(kisa.notlar).toBeUndefined();
    const sinirda = "kira bedel tespit dava kiracı itiraz mahkeme karar somut uyuşmazlık kapsam değerlendirme"; // tam 12 terim
    expect(ftsSorgusu(sinirda).kesilen).toBe(0);
    expect((await arsivAra(ab, { metin: sinirda })).notlar).toBeUndefined(); // tam sınır: kesme yok
  });

  test("bos_sorgu_hicbir_kolu_calistirmaz", async () => {
    await kararlariYaz();
    const { db, sorgular } = izle(env.ARSIV_SICAK);
    ab.env = envKur({ ARSIV_SICAK: db });
    for (const metin of [null, "", "   ", "---", "()"]) {
      expect(await arsivAra(ab, { metin })).toEqual({ isabetler: [], sogukKunyeler: [], uyarilar: [] });
    }
    expect(sorgular).toEqual([]);
    expect(ab.gomulenler).toEqual([]);
  });

  test("gecersiz_tur_ve_butce_cagiran_hatasidir", async () => {
    await expect(arsivAra(ab, { metin: "kira", tur: "yanlis" as never })).rejects.toThrow(RangeError);
    await expect(arsivAra(ab, { metin: "kira" }, -5)).rejects.toThrow(RangeError);
  });

  test("ayni_uyari_tekrarlanmaz", async () => {
    await kararlariYaz();
    ab.gomme.hata = true;
    const s = await arsivAra(ab, { metin: "kira" });
    expect(s.uyarilar.filter((u) => u === hata("embed"))).toHaveLength(1);
  });

  test("cok_uzun_sorgu_kesilir", async () => {
    await kararlariYaz();
    const uzun = `kira ${"x".repeat(5000)}`;
    const s = await arsivAra(ab, { metin: uzun });
    expect(s.uyarilar).toEqual([]);
    expect(ab.gomulenler[0]!.length).toBeLessThanOrEqual(2000 + 40); // önek + kesilmiş sorgu
  });
});

describe("uyarı kümesi", () => {
  test("uretilen_her_uyari_kapali_kumededir_ve_kume_eksiksiz_tetiklenir", async () => {
    const tumu = ARSIV_KOLU_UYARILARI as readonly string[];
    expect(new Set(tumu).size).toBe(tumu.length);
    for (const u of tumu) expect(ARSIV_KOLU_UYARI_ONEKLERI.some((o) => u.startsWith(o)), u).toBe(true); // her ad üç önekten biriyle başlar
    expect(ARSIV_KOLU_UYARI_ONEKLERI).toEqual(["arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/"]);
    const gorulen = new Set<string>();
    const kaydet = (s: ArsivAramaSonucu): ArsivAramaSonucu => {
      for (const u of s.uyarilar) {
        expect(tumu, u).toContain(u);
        gorulen.add(u);
      }
      return s;
    };
    const taze = async (): Promise<void> => {
      await temizle();
      await SOGUK.prepare("DELETE FROM kunye").run();
      ab = sahteBaglam();
      await kararlariYaz();
      await kanunlariYaz();
    };
    const NL = { metin: "kira bedelinin tespiti" };
    const CIFT = { metin: "6098 m.49" };
    const gercek = env.ARSIV_SICAK;

    await taze();
    ab.env = envKur({ ARSIV_SICAK: bozukD1() });
    kaydet(await arsivAra(ab, NL)); // fts + d1
    ab.env = envKur({ ARSIV_SICAK: secici(gercek, (sql) => (sql.includes("parca_fts MATCH") ? "askida" : undefined)) });
    kaydet(await arsivAra(ab, NL, 150)); // fts_zaman_asimi
    ab.env = envKur({ ARSIV_SICAK: secici(gercek, (sql) => (sql.includes("json_each(?1) k") ? "hata" : undefined)) });
    kaydet(await arsivAra(ab, CIFT)); // atif
    ab.env = envKur({ ARSIV_SICAK: secici(gercek, (sql) => (sql.includes("json_each(?1) k") ? "askida" : undefined)) });
    kaydet(await arsivAra(ab, CIFT, 150)); // atif_zaman_asimi

    await taze();
    ab.depo.query = () => new Promise(() => undefined);
    kaydet(await arsivAra(ab, NL, 150)); // vektor_zaman_asimi
    await taze();
    ab.gomme.hata = true;
    kaydet(await arsivAra(ab, NL)); // embed
    await taze();
    ab.depo.sorguHatasi = true;
    kaydet(await arsivAra(ab, NL)); // vektor
    await taze();
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('vektor_sorgu_gunluk', ?1, ?2)").bind(donemBasi("vektor_sorgu_gunluk", SAAT), VEKTOR_SORGU_TAVANI_GUNLUK).run();
    kaydet(await arsivAra(ab, NL)); // kota

    await taze();
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    kaydet(await arsivAra(ab, NL)); // atlandi/okuma_kotasi (FTS; son inceleme R1 I-1)

    await taze();
    const kunye = { daire: "3. H.D.", esas_no: "2023/101" };
    ab.env = envKur({ ARSIV_SOGUK: bozukD1() });
    kaydet(await arsivAra(ab, { metin: null, kunye })); // soguk
    ab.env = envKur({ ARSIV_SOGUK: secici(SOGUK, () => "askida") });
    kaydet(await arsivAra(ab, { metin: null, kunye }, 150)); // soguk_zaman_asimi
    ab.env = envKur({});
    kaydet(await arsivAra(ab, { metin: null, kunye: { tarih_bas: "2024-01-01" } })); // soguk_desteklenmiyor
    kaydet(await arsivAra(ab, { metin: null, tur: "rg", kunye })); // atlandi/soguk_tur
    for (let i = 0; i < SOGUK_KUNYE_AZAMI + 2; i++) await kunyeEkle(kunyeSatiri(i, { esas_no: "2023/101", karar_no: `2024/${300 + i}` }));
    kaydet(await arsivAra(ab, { metin: null, kunye })); // kesildi/soguk

    expect([...gorulen].sort()).toEqual([...tumu].sort()); // kümenin her adı tetiklendi, hiçbiri küme dışı değil
  });
});

// --- soğuk künye kolu -----------------------------------------------------------------------------------------

describe("soguk kunye kolu", () => {
  test("soguk_yalniz_kunye_alani_varsa", async () => {
    await kunyeEkle(kunyeSatiri(1));
    const { db, sorgular } = izle(SOGUK);
    ab.env = envKur({ ARSIV_SOGUK: db });
    // `kunye` yok, boş nesne ya da yalnız boşluk: soğuk sorgusu YAPILMAZ.
    for (const g of [{ metin: "kira" }, { metin: "kira", kunye: {} }, { metin: "kira", kunye: { daire: "  ", esas_no: "" } }]) {
      const s = await arsivAra(ab, g);
      expect(s.sogukKunyeler).toEqual([]);
      expect(s.uyarilar).toEqual([]);
    }
    expect(sorgular).toEqual([]);
    // Künye alanı var: sorgu yapılır, künye aynen döner, metin araması olmadan da çalışır (FTS/anlam yok).
    ab.gomulenler.length = 0;
    const s = await arsivAra(ab, { metin: null, kunye: { daire: "3. H.D.", esas_no: "2023/101" } });
    expect(sorgular).toHaveLength(1);
    expect(s.sogukKunyeler).toEqual([kunyeSatiri(1)]);
    expect(s.isabetler).toEqual([]);
    expect(s.uyarilar).toEqual([]);
    expect(ab.gomulenler).toEqual([]);
  });

  test("soguk_dizinsiz_filtre_atlanir_tarama_yok", async () => {
    await kararlariYaz();
    await kunyeEkle(kunyeSatiri(1));
    const { db, sorgular } = izle(SOGUK);
    ab.env = envKur({ ARSIV_SOGUK: db });
    // Tek uçlu tarih dizin kullanamaz: soğuk kol atlanır, uyarı yazılır, diğer kollar çalışır.
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti", kunye: { tarih_bas: "2024-01-01" } });
    expect(sorgular).toEqual([]);
    expect(s.sogukKunyeler).toEqual([]);
    expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/soguk_desteklenmiyor"]);
    expect(s.isabetler.length).toBeGreaterThan(0);
    // Yalnız kaynak, geçersiz tarih de desteklenmez.
    for (const kunye of [{ source: "yargitay" }, { daire: "3. HD", tarih_bas: "2024-13-45" }, { karar_no: "2024/201", tarih_bas: "2024-13-45" }]) {
      expect((await arsivAra(ab, { metin: null, kunye })).uyarilar).toEqual(["arsiv_kolu_atlandi/soguk_desteklenmiyor"]);
    }
    expect(sorgular).toEqual([]);
  });

  test("soguk_tarih_araligi_ve_kaynak", async () => {
    await kunyeEkle(kunyeSatiri(1, { karar_tarihi: "2024-03-15" }));
    await kunyeEkle(kunyeSatiri(2, { karar_tarihi: "2025-03-15" }));
    const s = await arsivAra(ab, { metin: null, kunye: { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" } });
    expect(s.uyarilar).toEqual([]);
    expect(s.sogukKunyeler.map((k) => k.corpus_id)).toEqual(["yargitay:1001"]);
  });

  test("soguk_yalniz_karar_icin", async () => {
    await kunyeEkle(kunyeSatiri(1));
    const { db, sorgular } = izle(SOGUK);
    ab.env = envKur({ ARSIV_SOGUK: db });
    const kunye = { daire: "3. H.D.", esas_no: "2023/101" };
    for (const tur of ["mevzuat", "rg"] as const) {
      const s = await arsivAra(ab, { metin: null, tur, kunye });
      expect(s.sogukKunyeler).toEqual([]);
      expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/soguk_tur"]); // sessiz atlama yok: çağıran hatası görünür
    }
    expect(sorgular).toEqual([]); // soğuk katman yalnız karar içerir
    const s = await arsivAra(ab, { metin: null, tur: "karar", kunye });
    expect(s.sogukKunyeler).toHaveLength(1);
    expect(s.uyarilar).toEqual([]);
    // `kunye` YOKSA `tur` ne olursa olsun uyarı da yok (soğuk kol hiç istenmedi).
    expect((await arsivAra(ab, { metin: "kira", tur: "mevzuat" })).uyarilar).not.toContain("arsiv_kolu_atlandi/soguk_tur");
  });

  test("soguk_hata_diger_kollari_dusurmez", async () => {
    await kararlariYaz();
    ab.env = envKur({ ARSIV_SOGUK: bozukD1() });
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti", kunye: { daire: "3. H.D.", esas_no: "2023/101" } });
    expect(s.uyarilar).toEqual([hata("soguk")]);
    expect(s.sogukKunyeler).toEqual([]);
    expect(s.isabetler.length).toBeGreaterThan(0);
  });

  test("soguk_zaman_asimi", async () => {
    await kararlariYaz();
    ab.env = envKur({
      ARSIV_SOGUK: {
        prepare: () => ({ bind: () => ({ all: () => new Promise(() => undefined) }) }),
      },
    });
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti", kunye: { daire: "3. H.D.", esas_no: "2023/101" } }, 200);
    expect(s.uyarilar).toEqual([hata("soguk_zaman_asimi")]);
    expect(s.isabetler.length).toBeGreaterThan(0);
  });

  test("soguk_kunyeler_kesilir_ve_uyarilir", async () => {
    for (let i = 0; i < SOGUK_KUNYE_AZAMI + 5; i++) await kunyeEkle(kunyeSatiri(i, { esas_no: "2023/100", karar_no: `2024/${200 + i}` }));
    const s = await arsivAra(ab, { metin: null, kunye: { daire: "3. H.D.", esas_no: "2023/100" } });
    expect(s.sogukKunyeler).toHaveLength(SOGUK_KUNYE_AZAMI);
    expect(s.uyarilar).toEqual(["arsiv_kolu_kesildi/soguk"]); // arşiv önekli: canlı kolun `sonuc_tavani_kesildi` uyarısıyla karışmaz
  });

  test("hepsi_birlikte_metin_ve_kunye", async () => {
    await kararlariYaz();
    await kunyeEkle(kunyeSatiri(1));
    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti", kunye: { daire: "3. H.D.", esas_no: "2023/101" } });
    expect(s.uyarilar).toEqual([]);
    expect(s.isabetler.length).toBeGreaterThan(0);
    expect(s.sogukKunyeler).toHaveLength(1);
  });

  test("isabet_sayisi_sinirlidir", async () => {
    for (let i = 0; i < ARSIV_ISABET_AZAMI + 10; i++) {
      await yazBelge(ab, karar({ kimlik: `yargitay:${i + 10}`, esas_no: `2020/${300 + i}`, karar_no: `2021/${400 + i}` }), `Kira sözleşmesi uyuşmazlığı numara ${i}.`, { vektorle: false });
    }
    const s = await arsivAra(ab, { metin: "kira" });
    expect(s.isabetler).toHaveLength(ARSIV_ISABET_AZAMI);
  });
});
