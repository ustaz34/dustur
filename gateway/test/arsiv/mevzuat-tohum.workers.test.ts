// Mevzuat tohumu Workflow'u (Görev 9): src/arsiv/ice-aktarma/mevzuat-tohum.ts (+ parquet.ts `parquetAc`). Yerel D1 (`arsiv_sicak`, göçle kurulur) üzerinde GERÇEK `belgeYaz` ile; AĞ YOKTUR: Hugging Face `ab.hf`
// sahtesidir ve bu dosyada üretilen sentetik Parquet baytlarını Range yanıtlarıyla verir (yazıcı: parquet-yazici.ts). Metinler sentetiktir; kısa kanun numaraları (9001 …) gerçek bir kanunla karışmaz.
// `step` sahtesi Workflow anlamını taklit eder (sahte-adim.ts): sonuç ada göre önbelleğe alınır, yeniden deneme yapılmaz.

import { env } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { afterEach, describe, expect, test, vi } from "vitest";

import { donemBasi, sonrakiDonemBasi } from "../../src/arsiv/kota";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import {
  ATIF_AZAMI_ADET,
  BEDESTEN_KAYNAGI,
  BEDESTEN_KIMLIK_ONEKI,
  BEDESTEN_RESMI_LINK_SABLONU,
  BELGELER_DIZIN_SEMASI,
  BELGELER_SEMASI,
  GUNLUK_KIMLIK_AZAMI,
  IZINLI_LISANSLAR,
  KANUN_URI_ONEKI,
  KAYNAK_ALAN_AZAMI,
  MADDELER_SEMASI,
  MVDELIBAS_PARTI_BELGE,
  MevzuatTohum,
  PARTI_AZAMI_BELGE,
  TOHUMLAR,
  TOHUM_DURUM_ADI,
  isaretliMi,
  mevzuatTohumuAktar,
  tohumUrl,
  type Tohumlar,
} from "../../src/arsiv/ice-aktarma/mevzuat-tohum";
import { parquetAc, parquetSatirGruplari, satirGrubuOku } from "../../src/arsiv/ice-aktarma/parquet";
import { belgeYaz, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import { KIMLIK_ONEKI, MEVZUAT_RESMI_LINK_SABLONU } from "../../src/kaynak/adaptorler/bedesten-mevzuat";
import { KAYNAK } from "../../src/kaynak/bedesten-ortak";
import { kunyedenUri } from "../../src/tr-uri";
import { MevzuatKunye } from "../../src/tipler";
import { parquetYaz, type Hucre, type Kolon, type YazilanParquet } from "./parquet-yazici";
import { SahteAdim } from "./sahte-adim";

const DB = env.ARSIV_SICAK;
const SAAT0 = new Date("2027-01-20T12:00:00.000Z");
const SAAT0_ISO = "2027-01-20T12:00:00.000Z";

// --- sentetik mevzuat -------------------------------------------------------------------------------------------------

type Kanun = {
  id: string;
  tur: string;
  no: string;
  ad: string;
  /** `baslik`: `madde_baslik` hücresi (verilmezse boş). */
  maddeler: Array<[maddeNo: string, metin: string, baslik?: string]>;
  /** `mevzuat.parquet` `islenemeyen`: GERÇEK biçim METİN ("" = işlenemeyen hüküm yok; dolu metin belgeyi `kismi` yapar). */
  islenemeyen?: string;
  /** `mevzuat.parquet` `tertip` (INT64): 3 = 1960 öncesi, 4 ve 5 = 1960 sonrası (varsayılan 5). `null`: hücre boş (gerçek dosyada boş yok; savunma). */
  tertip?: number | null;
  degisiklik?: string | null;
  dipnot?: string | null;
  rg?: string | null;
};

const A: Kanun = {
  id: "900001",
  tur: "KANUN",
  no: "9001",
  ad: "TEST HUKUK KANUNU",
  maddeler: [
    ["1", "Madde 1 – Bu Kanunun amacı, deneme amaçlı sentetik metni düzenlemektir."],
    ["2", "Madde 2 – Bu Kanun, bütün sentetik belgeleri kapsar."],
    ["5", "Madde 5 – Sentetik hüküm beş."],
    ["5/A", "Madde 5/A- (Ek: 2/12/2016 - 6764/27 md.)\nBeş numaralı maddeye ek sentetik hüküm."],
    ["ek 1", "Ek Madde 1 – (Ek: 17/10/1996-4199/43 md.) Ek sentetik hüküm."],
    ["geçici 1", "Geçici Madde 1 – Geçici sentetik hüküm."],
  ],
  degisiklik: "DEĞİŞİKLİK TABLOSU A: 2016-6764 sentetik",
  dipnot: "DİPNOTLAR A: [1] sentetik dipnot",
  rg: "7 Nisan 2016",
};
const B: Kanun = {
  id: "900002",
  tur: "CB_KARARNAME",
  no: "7",
  ad: "TEST CUMHURBAŞKANLIĞI KARARNAMESİ",
  maddeler: [
    ["1", "MADDE 1 - (1) Sentetik kararname birinci hüküm."],
    ["2", "MADDE 2 - (1) Sentetik kararname ikinci hüküm."],
  ],
  rg: "",
};
const C: Kanun = {
  id: "900003",
  tur: "KANUN",
  no: "9003",
  ad: "ÖRNEK İŞLENEMEYEN KANUN",
  maddeler: [
    ["1", "Madde 1 – İşlenemeyen belgenin ayrıştırılabilen birinci hükmü."],
    ["2", "Madde 2 – İşlenemeyen belgenin ayrıştırılabilen ikinci hükmü."],
  ],
  islenemeyen: "9/7/1982 TARİH VE 2692 SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜM (sentetik)",
};
/** Aynı kanun numarası (9004), iki ayrı seride iki ayrı kanun: ESKİ tertip 3 (1960 öncesi, 2 madde), YENİ tertip 4 (1960 sonrası, 3 madde). */
const D_ESKI: Kanun = { id: "900004", tur: "KANUN", no: "9004", ad: "ESKİ SERİ DÖRDÜNCÜ KANUN", tertip: 3, maddeler: [["1", "Madde 1 – Eski seri birinci."], ["2", "Madde 2 – Eski seri ikinci."]] };
const D_YENI: Kanun = {
  id: "900005",
  tur: "KANUN",
  no: "9004",
  ad: "YENİ SERİ DÖRDÜNCÜ KANUN",
  tertip: 4,
  maddeler: [["1", "Madde 1 – Yeni seri birinci."], ["2", "Madde 2 – Yeni seri ikinci."], ["3", "Madde 3 – Yeni seri üçüncü."]],
};
/** `mevzuat.parquet`ta var, `maddeler.parquet`ta yok. */
const MADDESIZ: Kanun = { id: "900099", tur: "KANUN", no: "9099", ad: "MADDESİZ KANUN", maddeler: [] };

const MADDE_KOLONLARI: Kolon[] = [
  { ad: "mevzuat_id", tur: "string" },
  { ad: "tur", tur: "string" },
  { ad: "mevzuat_no", tur: "string" },
  { ad: "mevzuat_adi", tur: "string" },
  { ad: "madde_no", tur: "string" },
  { ad: "madde_baslik", tur: "string", opsiyonel: true },
  { ad: "metin", tur: "string" },
];
const BELGE_KOLONLARI: Kolon[] = [
  { ad: "mevzuat_id", tur: "string" },
  { ad: "tur", tur: "string" },
  { ad: "mevzuat_no", tur: "string" },
  { ad: "mevzuat_adi", tur: "string" },
  { ad: "rg_tarihi", tur: "string", opsiyonel: true },
  { ad: "rg_sayisi", tur: "string", opsiyonel: true },
  { ad: "tertip", tur: "int64", opsiyonel: true },
  { ad: "metin", tur: "string" },
  { ad: "degisiklik_tablosu", tur: "string" },
  { ad: "dipnotlar", tur: "string" },
  { ad: "islenemeyen", tur: "string" },
];

/** `maddeler.parquet`: satırlar belge sırasıyla; `grupBoyu` verilirse o kadar satırlık satır gruplarına bölünür. */
function maddelerDosyasi(kanunlar: Kanun[], grupBoyu?: number): YazilanParquet {
  const satirlar: Hucre[][] = kanunlar.flatMap((k) => k.maddeler.map(([no, metin, baslik]): Hucre[] => [k.id, k.tur, k.no, k.ad, no, baslik ?? null, metin]));
  const gruplar = grupBoyu === undefined ? [satirlar] : Array.from({ length: Math.ceil(satirlar.length / grupBoyu) }, (_, i) => satirlar.slice(i * grupBoyu, (i + 1) * grupBoyu));
  return parquetYaz(MADDE_KOLONLARI, gruplar.length === 0 ? [[]] : gruplar);
}

function belgelerDosyasi(kanunlar: Kanun[]): YazilanParquet {
  const satirlar = kanunlar.map((k): Hucre[] => [
    k.id,
    k.tur,
    k.no,
    k.ad,
    k.rg ?? null,
    null,
    k.tertip === undefined ? 5 : k.tertip,
    k.maddeler.map(([, m]) => m).join("\n"),
    k.degisiklik ?? "", // gerçek dosyada "" = yok (boş değer yok)
    k.dipnot ?? "",
    k.islenemeyen ?? "",
  ]);
  return parquetYaz(BELGE_KOLONLARI, [satirlar]);
}

// --- sahte Hugging Face, bağlam ------------------------------------------------------------------------------------------

type HfIstegi = { url: string; aralik: [number, number] | undefined };
const HF_KALIBI = /^https:\/\/huggingface\.co\/datasets\/([^/]+\/[^/]+)\/resolve\/([0-9a-f]{40})\/(.+)$/;

class SahteHf {
  readonly istekler: HfIstegi[] = [];
  readonly #dosyalar = new Map<string, Uint8Array>();

  /** `depo`, `commit` ve depo içi `yol` ile bir dosya kaydeder (yol DÜZ yazılır; istek yolu çözülerek aranır). */
  kaydet(depo: string, commit: string, yol: string, p: YazilanParquet): this {
    this.#dosyalar.set(`${depo}@${commit}/${yol}`, p.bayt);
    return this;
  }

  readonly hf: ArsivBaglami["hf"] = async (url, aralik) => {
    this.istekler.push({ url, aralik });
    const m = HF_KALIBI.exec(url);
    const bayt = m === null ? undefined : this.#dosyalar.get(`${m[1]}@${m[2]}/${decodeURIComponent(m[3] as string)}`);
    if (bayt === undefined) return new Response("yok", { status: 404 });
    if (aralik === undefined) throw new Error("test: aralıksız GET beklenmiyordu (dosyalar asla bütün indirilmez)");
    const [ilk, son] = aralik;
    const sonGercek = Math.min(son, bayt.byteLength - 1);
    return new Response(bayt.slice(ilk, sonGercek + 1), { status: 206, headers: { "content-range": `bytes ${ilk}-${sonGercek}/${bayt.byteLength}` } });
  };
}

type Ortam = { ab: ArsivBaglami; hf: SahteHf; saat: { simdi: Date }; adim: () => SahteAdim };

function ortam(hf: SahteHf = new SahteHf()): Ortam {
  const saat = { simdi: new Date(SAAT0) };
  const yasak = (): never => {
    throw new Error("mevzuat tohumu bu dikişe dokunmamalı");
  };
  const ab = {
    env: { ARSIV_SICAK: DB },
    embed: yasak,
    vektor: { upsert: yasak, query: yasak, deleteByIds: yasak },
    hf: hf.hf,
    saat: () => new Date(saat.simdi),
  } as unknown as ArsivBaglami;
  return { ab, hf, saat, adim: () => new SahteAdim(saat) };
}

const DENIZ = TOHUMLAR.deniz1923;

/** Deniz1923 dosyalarını (`maddeler.parquet`, `mevzuat.parquet`) sabit commit altında kaydeder. */
function denizHf(kanunlar: Kanun[], belgeKanunlari: Kanun[] = kanunlar, hf: SahteHf = new SahteHf()): SahteHf {
  return hf.kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, maddelerDosyasi(kanunlar)).kaydet(DENIZ.depo, DENIZ.commit, DENIZ.belgeler, belgelerDosyasi(belgeKanunlari));
}

// --- mvdelibas (sütun adları DOĞRULANMAMIŞTIR: bkz. MVDELIBAS_SEMASI) ----------------------------------------------------------

const MVD_COMMIT = "b".repeat(40);
const MVD_DOSYA = "data/train-00000-of-00001.parquet";
const MVD_TOHUM: Tohumlar["mvdelibas"] = { depo: "mvdelibas/tr-mevzuat-kulliyat", commit: MVD_COMMIT, lisans: "public-domain-fsek-md-31", dosyalar: [MVD_DOSYA], goruntuTarihi: "2026-12-18" };
const TEST_TOHUMLARI: Tohumlar = { deniz1923: DENIZ, mvdelibas: MVD_TOHUM };

type Paragraf = { belge_id: string; tur: string | null; no: string | null; ad: string | null; metin: string; atif: string | null };
const MVD_KOLONLARI: Kolon[] = [
  { ad: "belge_id", tur: "string" },
  { ad: "tur", tur: "string", opsiyonel: true },
  { ad: "mevzuat_no", tur: "string", opsiyonel: true },
  { ad: "mevzuat_adi", tur: "string", opsiyonel: true },
  { ad: "metin", tur: "string" },
  { ad: "atif", tur: "string", opsiyonel: true },
];
const mvdSatiri = (p: Paragraf): Hucre[] => [p.belge_id, p.tur, p.no, p.ad, p.metin, p.atif];
const paragraflar = (belgeId: string, tur: string | null, no: string | null, ad: string | null, metinler: string[], atif: string | null = null): Paragraf[] =>
  metinler.map((metin) => ({ belge_id: belgeId, tur, no, ad, metin, atif }));

function mvdelibasHf(paragraf: Paragraf[], grupBoyu?: number, hf: SahteHf = new SahteHf()): SahteHf {
  const satirlar = paragraf.map(mvdSatiri);
  const gruplar = grupBoyu === undefined ? [satirlar] : Array.from({ length: Math.ceil(satirlar.length / grupBoyu) }, (_, i) => satirlar.slice(i * grupBoyu, (i + 1) * grupBoyu));
  return hf.kaydet(MVD_TOHUM.depo, MVD_COMMIT, MVD_DOSYA, parquetYaz(MVD_KOLONLARI, gruplar));
}

// --- D1 yardımcıları -----------------------------------------------------------------------------------------------------

afterEach(async () => {
  vi.restoreAllMocks();
  // `parca` önce: silme tetikleyicisi FTS girdilerini de siler.
  await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
});

type BelgeSatiri = {
  kimlik: string;
  tur: string;
  kaynak: string;
  kaynak_kolu: string;
  tamlik: string;
  indeks_durumu: string;
  alinma_zamani: string;
  kunye_json: string;
  kaynak_veri: string | null;
  ham_sha256: string | null;
};
const belgeler = async (): Promise<BelgeSatiri[]> =>
  (await DB.prepare("SELECT kimlik, tur, kaynak, kaynak_kolu, tamlik, indeks_durumu, alinma_zamani, kunye_json, kaynak_veri, ham_sha256 FROM belge ORDER BY kimlik").all<BelgeSatiri>()).results;
const belge = async (kimlik: string): Promise<BelgeSatiri | null> => (await belgeler()).find((b) => b.kimlik === kimlik) ?? null;
const maddeNolari = async (kimlik: string): Promise<Array<string | null>> =>
  (await DB.prepare("SELECT madde_no FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(kimlik).all<{ madde_no: string | null }>()).results.map((r) => r.madde_no);
const parcaMetinleri = async (kimlik: string): Promise<string[]> =>
  (await DB.prepare("SELECT ham FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(kimlik).all<{ ham: string }>()).results.map((r) => r.ham);
const parcaSayisi = async (): Promise<number> => (await DB.prepare("SELECT COUNT(*) AS n FROM parca").first<{ n: number }>())?.n ?? -1;
async function durumu(): Promise<{ durum: string; [k: string]: unknown } | null> {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(TOHUM_DURUM_ADI).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as { durum: string });
}
const kunyeOku = (b: BelgeSatiri): MevzuatKunye => MevzuatKunye.parse(JSON.parse(b.kunye_json));
const kaynakVeri = (b: BelgeSatiri): Record<string, unknown> => JSON.parse(b.kaynak_veri ?? "null") as Record<string, unknown>;

// --- testler -------------------------------------------------------------------------------------------------------------

describe("Deniz1923 madde düzeyi", () => {
  test("deniz_maddeleri_madde_duzeyinde", async () => {
    const o = ortam(denizHf([A, B, C, D_ESKI, D_YENI], [A, B, C, D_ESKI, D_YENI, MADDESIZ]));
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});

    // A: Kanun → `tr://kanun/9001`; her madde bir parça, madde numaraları `parcala` biçiminde (5/A → 5_a, Ek/Geçici önekli).
    const a = (await belge("tr://kanun/9001")) as BelgeSatiri;
    expect(a).toMatchObject({ tur: "mevzuat", kaynak: "deniz1923", kaynak_kolu: "arsiv_tohum", tamlik: "tam", indeks_durumu: "vektor_bekliyor" });
    expect(await maddeNolari("tr://kanun/9001")).toEqual(["1", "2", "5", "5_a", "ek_1", "gecici_1"]);
    expect(kunyeOku(a)).toMatchObject({
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: "bedesten_mevzuat:900001",
      mevzuat_no: "9001",
      ad: "TEST HUKUK KANUNU",
      tur: "KANUN",
      tr_uri: "tr://kanun/9001",
      resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/900001",
    });
    // Okuma yolu: belge `tr://kanun/9001` ile getirilir; metin maddelerin parçalarıdır.
    const okunan = await sicakBelgeGetir(o.ab, "tr://kanun/9001");
    expect(okunan).toMatchObject({ tamlik: "tam", kaynak_kolu: "arsiv_tohum" });
    expect(okunan?.metin).toContain("Madde 5/A");
    expect(okunan?.metin).toContain("Geçici Madde 1");

    // B: Kanun dışı tür → künye kimliği (`bedesten_mevzuat:<mevzuat_id>`), iki madde = iki parça.
    expect(await maddeNolari("bedesten_mevzuat:900002")).toEqual(["1", "2"]);
    expect(kunyeOku((await belge("bedesten_mevzuat:900002")) as BelgeSatiri)).toMatchObject({ tur: "CB_KARARNAME", mevzuat_no: "7", tr_uri: null });

    // ESKİ seri (tertip 3) 9004 kaynak kimliğiyle, YENİ seri (tertip 4) `tr://kanun/9004` ile yazılır: çakışmazlar.
    expect(sonuc.deniz1923).toMatchObject({ belge: 5, yeni: 5, guncellendi: 0, atlandi: 0, parca: 6 + 2 + 2 + 2 + 3, kismi: 1, kesildi: 0, hata: 0, canli_var: 0, satir: 6 + 2 + 2 + 2 + 3, maddesiz: 1 });
    expect(sonuc.deniz1923).toMatchObject({ eski_seri: 1, seri_bilinmiyor: 0, cakisma: 0, cakisma_numara: 0, seri_ile_cozulen: 0 });
    expect(kunyeOku((await belge("bedesten_mevzuat:900004")) as BelgeSatiri)).toMatchObject({ mevzuat_no: "9004", tertip: "3", tr_uri: null, ad: D_ESKI.ad });
    expect(await parcaSayisi()).toBe(15);
    expect((await durumu())?.durum).toBe("tamam");
  });

  test("rg_tarihi_guvenilmez_alan_kullanilmaz", async () => {
    const o = ortam(denizHf([A, B]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    const a = (await belge("tr://kanun/9001")) as BelgeSatiri;
    // Kaynakta rg_tarihi "7 Nisan 2016" (karışık biçim) vardı: künyeye HİÇ taşınmaz.
    // `tertip` güvenilirdir (boş yok) ve künyeye canlı Bedesten künyesiyle aynı biçimde (metin) yazılır; `rg_tarihi`/`rg_sayisi`/`gerekce_id` yazılmaz.
    expect(kunyeOku(a)).toMatchObject({ rg_tarihi: null, rg_sayisi: null, tertip: "5", gerekce_id: null });
    expect(a.kunye_json).not.toContain("Nisan");
    expect(a.kaynak_veri).not.toContain("Nisan");
    // `degisiklik_tablosu` ve `dipnotlar` ham metin olarak kaynak_veri JSON'unda.
    expect(kaynakVeri(a)).toMatchObject({ mevzuat_id: "900001", degisiklik_tablosu: A.degisiklik, dipnotlar: A.dipnot });
    // Alanı olmayan belgede bu anahtarlar yoktur.
    expect(Object.keys(kaynakVeri((await belge("bedesten_mevzuat:900002")) as BelgeSatiri))).not.toContain("dipnotlar");
    // Dosya `rg_tarihi` sütununu içerir ama okuma şemalarında YOKTUR (sütun yığını hiç indirilmez/çözülmez); tam metin (`metin`) da belgeler dosyasından okunmaz.
    expect(BELGELER_SEMASI.sutunlar).not.toContain("rg_tarihi");
    expect(MADDELER_SEMASI.sutunlar).not.toContain("rg_tarihi");
    expect(BELGELER_SEMASI.sutunlar).not.toContain("metin");
    expect(BELGELER_SEMASI.sutunlar).not.toContain("tam_metin");
    expect(BELGELER_DIZIN_SEMASI.sutunlar).toEqual(["mevzuat_id", "tertip"]);
    expect(BELGELER_DIZIN_SEMASI.zorunlu).toContain("tertip");
    const dosya = await parquetAc(o.ab, tohumUrl(DENIZ.depo, DENIZ.commit, DENIZ.belgeler), BELGELER_SEMASI);
    for await (const s of dosya.oku(0, 1)) expect(Object.keys(s).sort()).toEqual(["degisiklik_tablosu", "dipnotlar", "islenemeyen", "mevzuat_id"]);
  });

  test("islenemeyen_belgeler_kismi", async () => {
    const o = ortam(denizHf([A, C]));
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(await belge("tr://kanun/9003")).toMatchObject({ tamlik: "kismi", kaynak_kolu: "arsiv_tohum", indeks_durumu: "vektor_bekliyor" });
    expect(await belge("tr://kanun/9001")).toMatchObject({ tamlik: "tam" });
    expect(sonuc.deniz1923?.kismi).toBe(1);
    // Kısmi belge parçaları yine yazılır (madde düzeyi arama için).
    expect(await maddeNolari("tr://kanun/9003")).toEqual(["1", "2"]);
    expect((await sicakBelgeGetir(o.ab, "tr://kanun/9003"))?.tamlik).toBe("kismi");
  });

  test("isaretli_hucre_turleri", () => {
    // Gerçek sütun METİNDİR (`""` = yok, dolu metin = işlenemeyen hüküm); öteki türler savunma amaçlı kabul edilir.
    expect(isaretliMi("9/7/1982 TARİH VE 2692 SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜM")).toBe(true);
    for (const v of [true, 1, 2n, "evet", "true", " Var ", ["hata"]]) expect(isaretliMi(v)).toBe(true);
    for (const v of [false, 0, 0n, "", " ", "0", "false", "Hayır", "hayir", "yok", "no", [], null, undefined, {}, Number.NaN]) expect(isaretliMi(v)).toBe(false);
  });

  test("islenemeyen_gercek_metin_bicimi_bos_metin_tam_dolu_metin_kismi", async () => {
    // Gerçek `mevzuat.parquet` biçimi: `islenemeyen` UTF8, boş değer YOK; "" = yok → `tam`, dolu metin → `kismi`. `maddeler.parquet`ta bu sütun bulunmaz ve okunmaz.
    expect(A.islenemeyen).toBeUndefined();
    const o = ortam(denizHf([A, B, C]));
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(await belge("tr://kanun/9001")).toMatchObject({ tamlik: "tam" });
    expect(await belge("bedesten_mevzuat:900002")).toMatchObject({ tamlik: "tam" });
    expect(await belge("tr://kanun/9003")).toMatchObject({ tamlik: "kismi" });
    expect(sonuc.deniz1923?.kismi).toBe(1);
    expect(MADDELER_SEMASI.sutunlar).not.toContain("islenemeyen");
    const dosya = await parquetAc(o.ab, tohumUrl(DENIZ.depo, DENIZ.commit, DENIZ.belgeler), BELGELER_SEMASI);
    const degerler: unknown[] = [];
    for await (const r of dosya.oku(0, 3)) degerler.push(r.islenemeyen);
    expect(degerler).toEqual(["", "", C.islenemeyen]);
  });

  test("atif_ve_lisans_saklanir", async () => {
    const o = ortam(denizHf([A]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    const a = (await belge("tr://kanun/9001")) as BelgeSatiri;
    expect(kaynakVeri(a)).toMatchObject({ veri_seti: "Deniz1923/turk-hukuku-endeksi", hf_commit: DENIZ.commit, goruntu_tarihi: "2026-12-15", lisans: "CC0-1.0", kaynak_dosya: "mevzuat/maddeler.parquet" });
    // Görüntü tarihi sabit commit'in veri seti tarihidir (`alinma_zamani` içe aktarma zamanıdır): bayatlık bu alandan hesaplanır.
    expect(DENIZ.goruntuTarihi).toBe("2026-12-15");
    expect(DENIZ.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(DENIZ.commit).toBe("2dc6169aeac1fa82ed39763c928c92f166ce2233"); // Görev 3 ölçümüyle (uyum kural-dogrula da bunu kullanır) aynı commit
    // Tarih (alma zamanı) belge sütunundadır; kaynak_veri kararlıdır (zaman damgası yok).
    expect(a.kaynak_veri).not.toMatch(/20\d\d-\d\d-\d\dT/);
  });

  test("alinma_zamani_ice_aktarma_zamani_ve_utc", async () => {
    const o = ortam(denizHf([A, B]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    for (const b of await belgeler()) {
      // Tohum commit'inin tarihi değil, içe aktarma zamanı; UTC `Z`.
      expect(b.alinma_zamani).toBe(SAAT0_ISO);
      expect(b.alinma_zamani).toMatch(/Z$/);
    }
  });

  test("zaman_adimi_yeniden_denemede_ayni_kalir", async () => {
    // Parti adımı (D1 hatası) yeniden denendiğinde `zaman:` adımı önbellekten gelir: `alinma_zamani` değişmez, önceden yazılan belge yeniden yazılmaz.
    const o = ortam(denizHf([A, B, C]));
    const adim = o.adim();
    let cagri = 0;
    const yaz = vi.fn(async (ab: ArsivBaglami, g: Parameters<typeof belgeYaz>[1]) => {
      cagri++;
      if (cagri === 2) throw new Error("d1_gecici_hata_sahte");
      return await belgeYaz(ab, g);
    }) as unknown as typeof belgeYaz;
    await expect(mevzuatTohumuAktar(o.ab, adim.step, {}, { belgeYaz: yaz })).rejects.toThrow("d1_gecici_hata_sahte");
    expect(await belgeler()).toHaveLength(1);
    expect((await durumu())?.durum).toBe("durdu:hata");

    // Workflow, başarısız adımı yeniden dener (önceki adımlar önbellekte): saat ilerlemiş olsa da zaman aynıdır.
    o.saat.simdi = new Date("2027-01-20T18:00:00.000Z");
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, {}, { belgeYaz: yaz });
    expect(sonuc.deniz1923).toMatchObject({ belge: 3, yeni: 2, atlandi: 1, guncellendi: 0 });
    for (const b of await belgeler()) expect(b.alinma_zamani).toBe(SAAT0_ISO);
    expect(adim.adimlar.filter((a) => a === "deniz1923:zaman:0")).toHaveLength(2);
  });

  test("hf_commit_sabit_ve_aralikli", async () => {
    const hf = denizHf([A, B]);
    const o = ortam(hf);
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(hf.istekler.length).toBeGreaterThan(0);
    for (const i of hf.istekler) {
      expect(i.url).toMatch(/\/resolve\/[0-9a-f]{40}\//);
      expect(i.url).not.toMatch(/\/(main|master)\//);
      expect(i.aralik).toBeDefined(); // bütün indirme yok
    }
    expect(new Set(hf.istekler.map((i) => HF_KALIBI.exec(i.url)?.[3]))).toEqual(new Set(["mevzuat/maddeler.parquet", "mevzuat/mevzuat.parquet"]));
    expect(new Set(hf.istekler.map((i) => HF_KALIBI.exec(i.url)?.[2]))).toEqual(new Set([DENIZ.commit]));
  });

  test("kimlik_cakismasi_ayni_seride_hicbiri_yazilmaz", async () => {
    // Aynı kanun numarası (9004), AYNI seri (tertip 5): hangisinin doğru olduğu bilinemez; madde sayısı ne olursa olsun HİÇBİRİ yazılmaz (sezgisel kazanan yok). Dosya sırası sonucu değiştirmez.
    const ikizBir: Kanun = { ...D_YENI, tertip: 5 };
    const ikizIki: Kanun = { ...D_ESKI, tertip: 5 };
    for (const sira of [[ikizBir, ikizIki], [ikizIki, ikizBir]]) {
      const o = ortam(denizHf([A, ...sira]));
      const gunluk = vi.spyOn(console, "log");
      const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
      expect(sonuc.deniz1923).toMatchObject({ belge: 1, yeni: 1, cakisma: 2, cakisma_numara: 1, seri_ile_cozulen: 0, eski_seri: 0 });
      expect(await belge("tr://kanun/9004")).toBeNull();
      expect(await belge("bedesten_mevzuat:900004")).toBeNull();
      expect(await belge("bedesten_mevzuat:900005")).toBeNull();
      expect((await belgeler()).map((b) => b.kimlik)).toEqual(["tr://kanun/9001"]);
      // Günlük: kimlik ve BÜTÜN belge kimlikleri (metin yok).
      const satirlar = gunluk.mock.calls.map((c) => String(c[0])).filter((m) => m.includes("kimlik_cakismasi"));
      expect(satirlar).toHaveLength(1);
      expect(satirlar[0]).toContain("tr://kanun/9004");
      expect(satirlar[0]).toContain("900004:t5:n2");
      expect(satirlar[0]).toContain("900005:t5:n3");
      expect(satirlar[0]).toContain("hicbiri_yazilmadi");
      expect(satirlar[0]).not.toContain("Madde");
      vi.restoreAllMocks();
      await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
    }
  });

  test("kanun_serisi_eski_seri_kaynak_kimligiyle_yazilir_tertibi_bilinmeyen_atlanir", async () => {
    // Çakışma yok: 9005 yalnız eski seride (tertip 3) VAR (modern ikizi tohumda yok): `tr://kanun/9005` altına yazılırsa "9005 sayılı Kanun" yanlış kanuna giderdi → kaynak kimliğiyle yazılır.
    const eskiTek: Kanun = { id: "900020", tur: "KANUN", no: "9005", ad: "YALNIZ ESKİ SERİ KANUN", tertip: 3, maddeler: [["1", "Madde 1 – Yalnız eski seri hüküm."]] };
    const dortluk: Kanun = { id: "900021", tur: "KANUN", no: "9006", ad: "DÖRDÜNCÜ TERTİP KANUN", tertip: 4, maddeler: [["1", "Madde 1 – Dördüncü tertip hüküm."]] };
    const tertipsiz: Kanun = { id: "900022", tur: "KANUN", no: "9007", ad: "TERTİBİ BOŞ KANUN", tertip: null, maddeler: [["1", "Madde 1 – Tertibi boş hüküm."]] };
    const satirsiz: Kanun = { id: "900023", tur: "KANUN", no: "9008", ad: "BELGELER DOSYASINDA SATIRI OLMAYAN KANUN", maddeler: [["1", "Madde 1 – Satırsız hüküm."]] };
    const tuzukEski: Kanun = { id: "900024", tur: "TUZUK", no: "12", ad: "ESKİ TERTİP TÜZÜK", tertip: 3, maddeler: [["1", "Madde 1 – Tüzük hükmü."]] };
    const o = ortam(denizHf([A, eskiTek, dortluk, tertipsiz, satirsiz, tuzukEski], [A, eskiTek, dortluk, tertipsiz, tuzukEski]));
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect((await belgeler()).map((b) => b.kimlik)).toEqual(["bedesten_mevzuat:900020", "bedesten_mevzuat:900024", "tr://kanun/9001", "tr://kanun/9006"]);
    expect(sonuc.deniz1923).toMatchObject({ belge: 4, yeni: 4, eski_seri: 1, seri_bilinmiyor: 2, cakisma: 0, cakisma_numara: 0, seri_ile_cozulen: 0 });
    // Künyedeki tertip: kanunda ve kanun dışında metin olarak.
    expect(kunyeOku((await belge("tr://kanun/9006")) as BelgeSatiri)).toMatchObject({ tertip: "4", tr_uri: "tr://kanun/9006" });
    expect(kunyeOku((await belge("bedesten_mevzuat:900024")) as BelgeSatiri)).toMatchObject({ tertip: "3", tr_uri: null }); // Kanun dışı: seri süzgeci yok
    expect(kunyeOku((await belge("tr://kanun/9001")) as BelgeSatiri).tertip).toBe("5");
  });

  test("ayni_numarali_iki_seri_ayri_kimliklerle_yazilir_dosya_sirasindan_bagimsiz", async () => {
    // 9004: ESKİ (tertip 3, 2 madde) ↔ YENİ (tertip 4, 3 madde); `tr://kanun/9004` madde sayısına değil seriye bağlıdır: ters madde sayısıyla (güncel olan KÜÇÜK) da güncel olanındır.
    const kucukGuncel: Kanun = { ...D_ESKI, id: "900031", ad: "KÜÇÜK AMA GÜNCEL", tertip: 5, maddeler: [["1", "Madde 1 – Küçük güncel."]] };
    const buyukEski: Kanun = { ...D_YENI, id: "900032", ad: "BÜYÜK AMA ESKİ", tertip: 3, maddeler: [["1", "Madde 1 – Büyük eski bir."], ["2", "Madde 2 – Büyük eski iki."], ["3", "Madde 3 – Büyük eski üç."]] };
    for (const sira of [[D_ESKI, D_YENI], [D_YENI, D_ESKI], [kucukGuncel, buyukEski], [buyukEski, kucukGuncel]]) {
      const o = ortam(denizHf(sira));
      const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
      expect(sonuc.deniz1923).toMatchObject({ belge: 2, eski_seri: 1, cakisma: 0, cakisma_numara: 0, seri_ile_cozulen: 0 });
      const yazilan = sira.find((k) => k.tertip !== 3) as Kanun;
      expect(kunyeOku((await belge("tr://kanun/9004")) as BelgeSatiri)).toMatchObject({ kimlik: `bedesten_mevzuat:${yazilan.id}`, ad: yazilan.ad, tertip: String(yazilan.tertip) });
      const eski = sira.find((k) => k.tertip === 3) as Kanun;
      expect(kunyeOku((await belge(`bedesten_mevzuat:${eski.id}`)) as BelgeSatiri)).toMatchObject({ ad: eski.ad, tertip: "3", tr_uri: null });
      expect(await belgeler()).toHaveLength(2);
      await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
    }
  });

  test("gecersiz_dustur_tertibi_kendi_sayacinda_sayilir_eski_seri_ile_karismaz", async () => {
    // Düstur tertipleri 1–5'tir. 0/6/99 gibi aralık dışı değerler `eski_seri` DEĞİL `seri_gecersiz` olarak sayılır (bozuk bir sütun "eski seri" kalabalığının içinde saklanmasın) ve yazılmaz; 1–3 kaynak kimliğiyle yazılır.
    const kanunT = (id: string, no: string, tertip: number | null): Kanun => ({ id, tur: "KANUN", no, ad: `TERTİP ${tertip} KANUNU`, tertip, maddeler: [["1", `Madde 1 – Tertip ${tertip} sentetik hüküm.`]] });
    const gecersiz = [kanunT("900060", "9060", 0), kanunT("900061", "9061", 6), kanunT("900062", "9062", 99)];
    const eski = [kanunT("900063", "9063", 1), kanunT("900064", "9064", 2), kanunT("900065", "9065", 3)];
    const bilinmeyen = kanunT("900066", "9066", null);
    const o = ortam(denizHf([A, ...gecersiz, ...eski, bilinmeyen]));
    const gunluk = vi.spyOn(console, "log");
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(sonuc.deniz1923).toMatchObject({ belge: 4, yeni: 4, seri_gecersiz: 3, eski_seri: 3, seri_bilinmiyor: 1, cakisma: 0 });
    expect((await belgeler()).map((b) => b.kimlik)).toEqual(["bedesten_mevzuat:900063", "bedesten_mevzuat:900064", "bedesten_mevzuat:900065", "tr://kanun/9001"]);
    const ozet = gunluk.mock.calls.map((c) => String(c[0])).find((m) => m.includes("kanun_serisi_ozeti"));
    expect(JSON.parse(ozet as string)).toMatchObject({ seri_gecersiz: 3, eski_seri: 3, seri_bilinmiyor: 1 });

    // Sınır: 1960 sonrası serinin yazılabilir listede olmayan tertibi (liste [4] iken 5) eski seri değildir, yazılmaz.
    await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
    const dort = kanunT("900067", "9067", 4);
    const bes = kanunT("900068", "9068", 5);
    const o2 = ortam(denizHf([dort, bes]));
    const dar: Tohumlar = { ...TEST_TOHUMLARI, deniz1923: { ...DENIZ, guncelKanunTertipleri: [4] } };
    const sonuc2 = await mevzuatTohumuAktar(o2.ab, o2.adim().step, {}, { tohumlar: dar });
    expect(sonuc2.deniz1923).toMatchObject({ belge: 1, eski_seri: 0, seri_gecersiz: 1, seri_bilinmiyor: 0 });
    expect((await belgeler()).map((b) => b.kimlik)).toEqual(["tr://kanun/9067"]);
  });

  test("eski_seri_canlidan_okunmussa_tohum_ezmez_ayni_kimlikte_birlesir", async () => {
    const canli: MevzuatKunye = { ...kunyeOnce(D_ESKI), tertip: "3", tr_uri: null };
    const o = ortam(denizHf([D_ESKI]));
    await belgeYaz(o.ab, { belge: { kunye: canli, mime: "text/plain", metin: "MADDE 1- Canlıdan okunan metin.", ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] }, kaynak: "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: "2027-01-19T10:00:00.000Z", vektorle: false });
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(sonuc.deniz1923).toMatchObject({ canli_var: 1, yeni: 0, guncellendi: 0, eski_seri: 1 });
    expect((await belgeler()).map((b) => b.kimlik)).toEqual(["bedesten_mevzuat:900004"]);
    expect((await sicakBelgeGetir(o.ab, "bedesten_mevzuat:900004"))?.metin).toContain("Canlıdan okunan");
  });

  test("ayni_mevzuat_id_cakisan_tertiplerle_tekrarlanirsa_belge_yazilmaz_dosya_sirasindan_bagimsiz", async () => {
    // `mevzuat.parquet`ta aynı `mevzuat_id` iki satırda ve tertipleri ÇELİŞKİLİ: ilk satır kazanırsa sonuç dosya sırasına bağlı olurdu (3 sonra 5 → yazılmaz, 5 sonra 3 → yazılırdı). Belge atlanır, sayılır ve günlüğe yazılır.
    const kanunX: Kanun = { id: "900050", tur: "KANUN", no: "9050", ad: "ÇELİŞKİLİ TERTİPLİ KANUN", maddeler: [["1", "Madde 1 – Çelişkili tertipli hüküm."]] };
    const tuzukY: Kanun = { id: "900051", tur: "TUZUK", no: "51", ad: "ÇELİŞKİLİ TERTİPLİ TÜZÜK", maddeler: [["1", "Madde 1 – Çelişkili tüzük hükmü."]] }; // kanun dışı: künyeye tertip girdiği için o da sıraya bağlı olurdu
    const bosluklu: Kanun = { id: "900052", tur: "KANUN", no: "9052", ad: "BOŞ İLE DOLU TERTİP", maddeler: [["1", "Madde 1 – Boş ve dolu tertipli hüküm."]] };
    const ozdes: Kanun = { id: "900053", tur: "KANUN", no: "9053", ad: "ÖZDEŞ İKİ SATIR", maddeler: [["1", "Madde 1 – Özdeş tertipli iki satır."]] }; // aynı tertip iki kez: çelişki değil
    const maddeKanunlari = [A, kanunX, tuzukY, bosluklu, ozdes];
    const satirlar = (ilk: number, ikinci: number): Kanun[] => [
      A,
      { ...kanunX, tertip: ilk },
      { ...kanunX, tertip: ikinci },
      { ...tuzukY, tertip: ilk },
      { ...tuzukY, tertip: ikinci },
      { ...bosluklu, tertip: ilk === 3 ? null : 5 },
      { ...bosluklu, tertip: ilk === 3 ? 5 : null },
      { ...ozdes, tertip: 5 },
      { ...ozdes, tertip: 5 },
    ];
    for (const [ilk, ikinci] of [[3, 5], [5, 3]] as const) {
      const o = ortam(denizHf(maddeKanunlari, satirlar(ilk, ikinci)));
      const gunluk = vi.spyOn(console, "log");
      const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
      expect(sonuc.deniz1923, `${ilk},${ikinci}`).toMatchObject({ belge: 2, yeni: 2, tertip_celiskisi: 3, cakisma: 0, cakisma_numara: 0, eski_seri: 0, seri_bilinmiyor: 0 });
      expect((await belgeler()).map((b) => b.kimlik), `${ilk},${ikinci}`).toEqual(["tr://kanun/9001", "tr://kanun/9053"]);
      // Günlük: çelişkili belgelerin `mevzuat_id`leri (metin yok).
      const satir = gunluk.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('"olay":"tertip_celiskisi"'));
      expect(satir, `${ilk},${ikinci}`).toHaveLength(1);
      const j = JSON.parse(satir[0] as string) as Record<string, unknown>;
      expect(j).toMatchObject({ olay: "tertip_celiskisi", belge: 3 });
      expect(String(j.kimlikler).split(",")).toEqual(["900050", "900051", "900052"]);
      expect(satir[0]).not.toContain("Madde");
      vi.restoreAllMocks();
      await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
    }
  });

  test("tertip_celiskisi_gunlugu_kimlik_sayisini_sinirlar_sayac_tam_kalir", async () => {
    // Çok sayıda çelişkili belge satır boyutunu şişirmesin: günlük en çok GUNLUK_KIMLIK_AZAMI (100) `mevzuat_id` taşır ve `kesik: true` der; sayaç her zaman tamdır.
    const adet = GUNLUK_KIMLIK_AZAMI + 1;
    const kanunlar = Array.from({ length: adet }, (_, i): Kanun => ({ id: String(920000 + i), tur: "TUZUK", no: String(100 + i), ad: `ÇELİŞKİLİ TÜZÜK ${i}`, maddeler: [["1", `Madde 1 – Çelişkili tüzük hükmü ${i}.`]] }));
    const satirlar = kanunlar.flatMap((k): Kanun[] => [{ ...k, tertip: 3 }, { ...k, tertip: 5 }]);
    const o = ortam(denizHf([A, ...kanunlar], [A, ...satirlar]));
    const gunluk = vi.spyOn(console, "log");
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(sonuc.deniz1923).toMatchObject({ belge: 1, yeni: 1, tertip_celiskisi: adet });
    const satir = gunluk.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('"olay":"tertip_celiskisi"'));
    expect(satir).toHaveLength(1);
    const j = JSON.parse(satir[0] as string) as { belge: number; kimlikler: string; kesik: boolean };
    expect(j).toMatchObject({ belge: adet, kesik: true });
    expect(j.kimlikler.split(",")).toEqual(kanunlar.slice(0, GUNLUK_KIMLIK_AZAMI).map((k) => k.id)); // ilk 100, dosya sırasıyla
  });

  test("yeniden_calistirma_tekrar_yazmaz", async () => {
    const o = ortam(denizHf([A, B, C]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    const rowidler = (await DB.prepare("SELECT MIN(rowid) AS en_az, MAX(rowid) AS en_cok, COUNT(*) AS n FROM parca").first())!;
    const ilkSha = (await belgeler()).map((b) => [b.kimlik, b.ham_sha256]);

    // Yeni Workflow örneği, daha sonraki bir zaman: aynı içerik "atlandi" (parçalar yeniden yazılmaz); yalnız taze zaman ileri alınır.
    o.saat.simdi = new Date("2027-01-21T09:30:00.000Z");
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    expect(sonuc.deniz1923).toMatchObject({ belge: 3, yeni: 0, guncellendi: 0, atlandi: 3, parca: 0 });
    expect(await DB.prepare("SELECT MIN(rowid) AS en_az, MAX(rowid) AS en_cok, COUNT(*) AS n FROM parca").first()).toEqual(rowidler);
    expect((await belgeler()).map((b) => [b.kimlik, b.ham_sha256])).toEqual(ilkSha);
    expect((await belge("tr://kanun/9001"))?.alinma_zamani).toBe("2027-01-21T09:30:00.000Z");
  });

  test("canli_tam_kayit_tohumla_ezilmez_kismi_tamamlanir", async () => {
    const o = ortam(denizHf([A, D_YENI]));
    const canliYaz = (k: Kanun, tamlik: "tam" | "kismi", metin: string, ozet: string): Promise<unknown> =>
      belgeYaz(o.ab, {
        belge: { kunye: kunyeOnce(k), mime: "text/plain", metin, ham_sha256: ozet.repeat(64), ham_b64: null, uyarilar: [] },
        kaynak: "bedesten",
        kaynak_kolu: "arsiv_sicak",
        tamlik,
        alinma_zamani: "2027-01-19T10:00:00.000Z",
        vektorle: true,
      });
    // A için canlıdan okunmuş TAM kayıt; D_YENI (9004) için canlıdan okunmuş KISMİ (tek madde) kayıt.
    await canliYaz(A, "tam", "Madde 1 – Canlıdan okunan taze metin.", "a");
    await canliYaz(D_YENI, "kismi", "Madde 1 – Canlıdan okunan tek madde.", "b");
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    // Taze, TAM canlı kayıt bayat tohumla ezilmez; kısmi canlı kaydın yerini TAM tohum alır.
    expect(sonuc.deniz1923).toMatchObject({ canli_var: 1, belge: 1, guncellendi: 1, yeni: 0 });
    expect(await belge("tr://kanun/9001")).toMatchObject({ kaynak: "bedesten", kaynak_kolu: "arsiv_sicak", tamlik: "tam", ham_sha256: "a".repeat(64) });
    expect(await belge("tr://kanun/9004")).toMatchObject({ kaynak: "deniz1923", kaynak_kolu: "arsiv_tohum", tamlik: "tam" });
  });

  test("kaynak_veri_boyut_siniri", async () => {
    const buyuk: Kanun = { ...A, dipnot: "ş".repeat(KAYNAK_ALAN_AZAMI + 5000), degisiklik: "kısa tablo" };
    const o = ortam(denizHf([buyuk]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    const veri = kaynakVeri((await belge("tr://kanun/9001")) as BelgeSatiri);
    expect((veri.dipnotlar as string).length).toBe(KAYNAK_ALAN_AZAMI);
    expect(veri).toMatchObject({ degisiklik_tablosu: "kısa tablo", kesik: ["dipnotlar"] });
  });

  test("parti_siniri_belge_sayisi", async () => {
    // PARTI_AZAMI_BELGE + 10 tek maddelik belge: iki parti; her belge yazılır.
    const adet = PARTI_AZAMI_BELGE + 10;
    const kanunlar = Array.from({ length: adet }, (_, i): Kanun => ({ id: String(910000 + i), tur: "KANUN", no: String(9100 + i), ad: `PARTİ KANUNU ${i}`, maddeler: [["1", `Madde 1 – Parti deneme hükmü ${i}.`]] }));
    const o = ortam(denizHf(kanunlar));
    const adim = o.adim();
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, {});
    expect(sonuc.deniz1923).toMatchObject({ belge: adet, yeni: adet, parti: 2 });
    expect(adim.adimlar.filter((a) => a.startsWith("deniz1923:parti:"))).toEqual(["deniz1923:parti:0:0", "deniz1923:parti:1:0"]);
    expect(await belgeler()).toHaveLength(adet);
  });
});

/** Künye (canlı kayıt denemeleri için): tohumla aynı biçimde, yalnız farklı kaynak. */
function kunyeOnce(k: Kanun): MevzuatKunye {
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${k.id}`,
    mevzuat_no: k.no,
    ad: k.ad,
    tur: k.tur,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${k.id}`,
    tr_uri: `tr://kanun/${k.no}`,
  });
}

describe("madde başlığı (madde_baslik)", () => {
  /** Tek kanunluk tohumun parçaları. */
  async function parcalari(maddeler: Kanun["maddeler"]): Promise<string[]> {
    const o = ortam(denizHf([{ id: "900050", tur: "KANUN", no: "9050", ad: "BAŞLIKLI KANUN", maddeler }]));
    await mevzuatTohumuAktar(o.ab, o.adim().step, {});
    return parcaMetinleri("tr://kanun/9050");
  }

  test("baslik_kaynaktaki_gibi_maddenin_ustunde_kendi_parcasindadir", async () => {
    // Veri seti üst üste iki başlığı tek satırda birleştirir (TBK m.343); kaynakta ayrı satırlardır. Dipnot imleri olduğu gibi kalır.
    const parcalar = await parcalari([
      ["342", "MADDE 342 - Güvence üç aylık kira bedelini aşamaz.", "D. Kiracının güvence vermesi2"],
      ["343", "MADDE 343 - Kiracı aleyhine değişiklik yapılamaz.", "E. Kira bedeli I. Genel olarak2"],
      ["344", "MADDE 344 - Anlaşmalar geçerlidir.", "II. Belirlenmesi2[3][4]"],
      ["345", "MADDE 345 - Dava her zaman açılabilir."],
    ]);
    expect(parcalar).toEqual([
      "D. Kiracının güvence vermesi2\nMADDE 342 - Güvence üç aylık kira bedelini aşamaz.",
      "E. Kira bedeli\nI. Genel olarak2\nMADDE 343 - Kiracı aleyhine değişiklik yapılamaz.",
      "II. Belirlenmesi2[3][4]\nMADDE 344 - Anlaşmalar geçerlidir.",
      "MADDE 345 - Dava her zaman açılabilir.",
    ]);
    expect(await maddeNolari("tr://kanun/9050")).toEqual(["342", "343", "344", "345"]);
  });

  test("hucredeki_onceki_maddenin_cumlesi_onceki_maddeye_doner", async () => {
    // TMK m.734'ün hücresi m.733'ün son fıkrasıyla başlar: veri seti dipnot imiyle biten fıkrayı başlık sanmış, m.733'ün metninden de düşürmüş.
    const parcalar = await parcalari([
      ["733", "Madde 733 - Satış hak sahibine bildirilir.", "b. Feragat"],
      ["734", "Madde 734 - Hak dava açılarak kullanılır.", "Önalım hakkı satıştan bir yıl geçmekle düşer.[39] c. Kullanılması"],
      ["735", "Madde 735 - Sözleşme şerh verilir.", "3. Sözleşmeden doğan önalım hakkı"],
      ["736", "Madde 736 - Alım hakkı.", "a) (Mülga: 9/7/2008-5784/21 md.) 4. Alım hakkı"],
      ["737", "Madde 737 - Komşu hakkı.", "Kurul belirler.8 II. Komşu hakkı"],
      ["738", "Madde 738 - Kazı.", "Malikler müteselsilen sorumludurlar Kazı ve yapılar:"], // kaynakta noktası unutulmuş (488 m.12)
    ]);
    expect(parcalar).toEqual([
      "b. Feragat\nMadde 733 - Satış hak sahibine bildirilir.\n\nÖnalım hakkı satıştan bir yıl geçmekle düşer.[39]",
      "c. Kullanılması\nMadde 734 - Hak dava açılarak kullanılır.",
      "3. Sözleşmeden doğan önalım hakkı\nMadde 735 - Sözleşme şerh verilir.\n\na) (Mülga: 9/7/2008-5784/21 md.)",
      "4. Alım hakkı\nMadde 736 - Alım hakkı.\n\nKurul belirler.8",
      "II. Komşu hakkı\nMadde 737 - Komşu hakkı.\n\nMalikler müteselsilen sorumludurlar",
      "Kazı ve yapılar:\nMadde 738 - Kazı.",
    ]);
  });

  test.each<[string, string]>([
    ["önceki maddenin bentleri (383 sayılı KHK m.12)", "a) Proje Dairesi Başkanlığı b) Araştırma Dairesi Başkanlığı Proje Dairesi Başkanlığı"],
    ["kaldırılmış madde satırı (5434 ek m.23)", "Ek madde 22 – (8/7/1971 – 1425/2 md. ile gelen madde teselsül ettirilmiştir. ; Mülga: 31/5/2006-5510/106 md.)"],
    ["yazımı bozuk madde satırı (3146 m.34)", "Bakanlığın düzenleme görev ve yetkisi adde 34 – (Mülga: 2/7/2018-KHK-703/4 md.)"],
    ["önceki maddeye eklenmiş bent (CBK 13 m.6)", "d) (Ek: RG-9/11/2018-30590-C.K.-21/1 md.) İSEDAK Genel Müdürlüğü"],
    ["cetvel artığı (2464 m.66)", "Harcın Tutarı En az En çok 0,01 0,03 Harcın ödenmesi:"],
    ["kanunun künyesiyle birleşmiş (633 m.1)", `${"Kuruluş ve Görevleri Hakkında ".repeat(7)}Kanun[1]`],
    ["kuralın başlık saymadığı satır (5199 m.31)", "Yerel yönetimlerin sorumluluğu (Değişik başlık: 30/7/2024-7527/13 md.)[32]"],
    ["bölüm satırı", "ÜÇÜNCÜ BÖLÜM"],
  ])("maddenin_basligi_oldugu_anlasilmayan_hucre_konmaz: %s", async (_ad, baslik) => {
    // Konsaydı önceki maddenin parçasına girer ya da onun hükmünü bu maddenin başlığı yapardı.
    const maddeler: Kanun["maddeler"] = [["1", "MADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", "Kapsam"], ["3", "MADDE 3 - c.", baslik], ["4", "MADDE 4 - d.", "Tanımlar"]];
    expect(await parcalari(maddeler)).toEqual(["Amaç\nMADDE 1 - a.", "Kapsam\nMADDE 2 - b.", "MADDE 3 - c.", "Tanımlar\nMADDE 4 - d."]);
  });

  test.each<[string, string, string]>([
    ["son bendin ardından gelen bent (CBK 1 m.263)", "MADDE 2 - Görevler:\nb) Bir,\nc) İki,", "ç) Bakan tarafından verilen görevleri yapmak Sivil Toplum Genel Müdürlüğü"],
    ["iki noktadan sonraki cetvel (2692 m.25)", "MADDE 2 - Yaş hadleri aşağıda belirtilmiştir:", "Rütbe Yaş Haddi Teğmen 49 Yüzbaşı 55 Yürürlük"],
  ])("onceki_maddenin_yarim_kalan_metnini_surduren_hucre_konmaz: %s", async (_ad, onceki, baslik) => {
    expect(await parcalari([["1", "MADDE 1 - a.", "Amaç"], ["2", onceki, "Kapsam"], ["3", "MADDE 3 - c.", baslik]])).toEqual(["Amaç\nMADDE 1 - a.", `Kapsam\n${onceki}`, "MADDE 3 - c."]);
  });

  test("onceki_bendi_surdurmeyen_harfli_baslik_konur", async () => {
    // TMK m.150: önceki maddenin son bendi `2.`, bu maddenin başlığı `3. Aldatma`dır; harfli başlık da sıra atlıyorsa başlıktır.
    const parcalar = await parcalari([["1", "MADDE 1 - Hâller:\n1. Bir.\n2. İki.", "Amaç"], ["2", "MADDE 2 - Hâller:\na) Bir.", "3. Aldatma"], ["3", "MADDE 3 - c.", "c) Süre"]]);
    expect(parcalar).toEqual(["Amaç\nMADDE 1 - Hâller:\n1. Bir.\n2. İki.", "3. Aldatma\nMADDE 2 - Hâller:\na) Bir.", "c) Süre\nMADDE 3 - c."]);
  });

  test.each<[string, string]>([
    ["noktayla biten başlık (İİK m.121)", "Paraya çevirmenin diğer tarzı. İştirak halinde mülkiyet hisseleri:"],
    ["yüklem olmayan -ebilir (5346 m.4)", "Yenilenebilir Kaynaklardan Elde Edilen Enerjinin Belgelendirilmesi"],
    ["noktayla biten çoğul başlık", "Müşterek hükümler. Kapsam"],
    ["`-nır` ile biten ad (6750 m.8)", "Rehinli Taşınır Sicili"],
  ])("cumle_olmayan_basligin_basi_onceki_maddeye_gitmez: %s", async (_ad, baslik) => {
    expect(await parcalari([["1", "MADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", baslik]])).toEqual(["Amaç\nMADDE 1 - a.", `${baslik}\nMADDE 2 - b.`]);
  });

  test("dipnotsuz_cumle_yuklemle_bitiyorsa_onceki_maddeye_doner", async () => {
    expect(await parcalari([["1", "MADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", "Ayrıca aynı sayıda yedek üye seçilir. Kapsam"]])).toEqual(["Amaç\nMADDE 1 - a.\n\nAyrıca aynı sayıda yedek üye seçilir.", "Kapsam\nMADDE 2 - b."]);
  });

  test("bitisik_iki_dipnot_cumlenin_sonunu_gizlemez", async () => {
    // 2575 m.15: `20` ve `21` iki dipnottur, arada ayraç yok.
    expect(await parcalari([["14", "Madde 14 – 1. Başkan seçilir.", "Daire başkanları"], ["15", "Madde 15 – 1. Genel Kurul toplanır.", "4. Noksanlıklar tamamlanır. Bu üyeler önceden tespit edilir.2021 Danıştay genel kurulu"]])).toEqual([
      "Daire başkanları\nMadde 14 – 1. Başkan seçilir.\n\n4. Noksanlıklar tamamlanır. Bu üyeler önceden tespit edilir.2021",
      "Danıştay genel kurulu\nMadde 15 – 1. Genel Kurul toplanır.",
    ]);
  });

  test.each<[string, string, string]>([
    ["ardında başlık var (859034 m.4)", "Bayrak üreten işletmeler T.S.E. belgesi almak zorundadır.”", "Bayrağın standartları"],
    ["hücrenin tamamı (5615 m.29)", '"Oranı, döner sermayeler itibariyle %1’e kadar indirmeye Maliye Bakanı yetkilidir."', ""],
  ])("noktanin_ardinda_kapanis_tirnagi_olan_cumle_onceki_maddeye_doner: %s", async (_ad, cumle, baslik) => {
    expect(await parcalari([["3", "Madde 3 – a.", "Bayrağın yapımı"], ["4", "Madde 4 – b.", `${cumle} ${baslik}`], ["5", "Madde 5 – c.", "Bayrağın renkleri"]])).toEqual([
      `Bayrağın yapımı\nMadde 3 – a.\n\n${cumle}`,
      baslik === "" ? "Madde 4 – b." : `${baslik}\nMadde 4 – b.`,
      "Bayrağın renkleri\nMadde 5 – c.",
    ]);
  });

  test.each<[string, string]>([
    ["ardında başka cümle yok (6197 m.46)", "Bu Kanunda yazılı olan idarî para cezaları mahallî mülkî amir tarafından verilir"],
    ["önünde noktalı cümle var (6343 m.31)", "Ayrıca yedek üye seçilir. Asıl üyelerden açılan yerlere en çok oy alan yedek üye getirilir"],
  ])("noktasi_unutulmus_cumle_hucrenin_sonundaysa_onceki_maddeye_doner: %s", async (_ad, hucre) => {
    // Başlık sanılırsa önceki maddenin hükmü bu maddenin başlığı olur.
    expect(await parcalari([["1", "MADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", hucre], ["3", "MADDE 3 - c.", "Kapsam"]])).toEqual([`Amaç\nMADDE 1 - a.\n\n${hucre}`, "MADDE 2 - b.", "Kapsam\nMADDE 3 - c."]);
  });

  test.each<[string, string, string]>([
    ["TMK m.718", "Kamulaştırma hâlinde mülkiyetin ne zaman sona ereceği özel kanunla belirlenir", "İKİNCİ AYIRIM TAŞINMAZ MÜLKİYETİNİN İÇERİĞİ VE KISITLAMALARI A. Taşınmaz mülkiyetinin içeriği I. Kapsam"],
    ["virgülle (3824 m.18)", "Bu maddenin uygulama usul ve esasları Maliye ve Gümrük Bakanlığınca belirlenir,", "ALTINCI BÖLÜM Gelir ve Kurumlar Vergileri Üzerinden Alınan Fonların Birleştirilmesine İlişkin Hükümler"],
  ])("bolum_satirinin_onundeki_noktasiz_cumle_onceki_maddeye_doner: %s", async (_ad, cumle, baslik) => {
    expect(await parcalari([["717", "Madde 717 - a.", "C. Taşınmaz mülkiyetinin kaybı"], ["718", "Madde 718 - b.", `${cumle} ${baslik}`]])).toEqual([`C. Taşınmaz mülkiyetinin kaybı\nMadde 717 - a.\n\n${cumle}`, `${baslik}\nMadde 718 - b.`]);
  });

  test("bolum_satirinin_onundeki_cumle_bu_maddenin_basligi_olmaz", async () => {
    // 6320 m.8: bölüm satırından sonrası başlık olamayacak kadar uzun. Cümle geri verilseydi `MADDE` satırının üstünde kalır, m.8'in başlığı sayılırdı.
    const hucre = `Uzman çavuşların cezai muameleleri Askeri Ceza ve Askeri Muhakeme Usulü kanunlarına tabidir ÜÇÜNCÜ BÖLÜM ${"Uzman çavuşların aylık ücretleri ve diğer hakları ".repeat(4)}`;
    expect((await parcalari([["7", "Madde 7 – a.", "Astlık münasebetleri"], ["8", "Madde 8 – b.", hucre], ["9", "Madde 9 – c.", "Terfi"]]))[1]).toBe("Madde 8 – b.");
  });

  test("bolum_satirina_dek_suren_liste_butunuyle_onceki_maddeye_doner", async () => {
    // CBK 1 m.38: kaldırılmış `ç)` bendi listenin sonu değildir; ardındaki kuruluşlar da m.37'nindir.
    const parcalar = await parcalari([
      ["37", "MADDE 37 - (1) Bağlı kuruluşlar:[29]", "Bağlı kuruluşlar"],
      ["38", "MADDE 38 - (1) Bakanlığın görevleri.", "a) Arşiv Başkanlığı b) (Mülga: RG-15/7/2018-30479 - CK-4/799 md.) c) İletişim Başkanlığı ç) (Ek: RG-8/1/2025-32776 - CK-177/12 md.) Siber Güvenlik Başkanlığı d) Türkiye Varlık Fonu ALTINCI KISIM BAKANLIKLAR"],
      ["39", "MADDE 39 - (1) Birimler.", "Hizmet birimleri"],
    ]);
    expect(parcalar[0]).toBe("Bağlı kuruluşlar\nMADDE 37 - (1) Bağlı kuruluşlar:[29]\n\na) Arşiv Başkanlığı b) (Mülga: RG-15/7/2018-30479 - CK-4/799 md.) c) İletişim Başkanlığı ç) (Ek: RG-8/1/2025-32776 - CK-177/12 md.) Siber Güvenlik Başkanlığı d) Türkiye Varlık Fonu");
    expect(parcalar[1]).toMatch(/MADDE 38 - \(1\) Bakanlığın görevleri\.$/);
    expect(parcalar[1]).not.toContain("Varlık Fonu");
  });

  test("bittigi_yer_bilinmeyen_listenin_hicbir_bendi_geri_verilmez", async () => {
    // Son bent ile başlık arasında ayraç yok. `b)`de kesilen liste, önceki maddede tam listeymiş gibi dururdu.
    const hucre = "a) Arşiv Başkanlığı b) (Mülga: 2/7/2018-KHK-703/4 md.) c) İletişim Başkanlığı Hizmet birimleri";
    expect(await parcalari([["1", "MADDE 1 - Kuruluşlar:", "Amaç"], ["2", "MADDE 2 - b.", hucre], ["3", "MADDE 3 - c.", "Kapsam"]])).toEqual(["Amaç\nMADDE 1 - Kuruluşlar:", "MADDE 2 - b.", "Kapsam\nMADDE 3 - c."]);
  });

  test.each<[string, string, string, string]>([
    ["birden çok cümle sonu varsa sonuncusundan (3568 m.33)", "Bu oranın yarısından az olanlar nazara alınmaz.", "Temsilciler, her odanın olağan genel kurul toplantısında üç yıl için seçilir. Yeniden Seçilmek mümkündür.[14]", "Birlik Genel Kurulunun görevleri"],
    ["önceki madde iki noktayla bitse de (4721 m.418)", "Aşağıdaki kişiler vasiliği kabul etmeyebilirler:", "4. Üzerinde vasilik görevi olanlar, 5. Cumhurbaşkanı, bakanlar, hâkimlik ve savcılık mesleği mensupları.[29]", "VI. Vasiliğe engel olan sebepler"],
    ["120 karakterden uzun başlık da konur (2802 m.32)", "Bu uygulamada alt derecede geçen süre üst derecede geçmiş sayılır.", "Öğrenime başlayanlar bu madde hükümlerine göre öğrenimlerine devam edebilirler.[38]", "DÖRDÜNCÜ BÖLÜM[39] Birinci Sınıfa Ayrılma Koşul ve Yöntemleri ile Birinci Sınıf Hâkim ve Savcıların Çalışmalarının Değerlendirilmesi Birinci sınıfa ayrılma koşulları:"],
  ])("hucre_onceki_maddenin_bittigi_yerden_kesilir: %s", async (_ad, onceki, cumle, baslik) => {
    expect(await parcalari([["1", `MADDE 1 - ${onceki}`, "Amaç"], ["2", "MADDE 2 - b.", `${cumle} ${baslik}`]])).toEqual([`Amaç\nMADDE 1 - ${onceki}\n\n${cumle}`, `${baslik}\nMADDE 2 - b.`]);
  });

  test("cumleden_sonra_gelen_harfli_baslik_liste_sayilmaz", async () => {
    expect(await parcalari([["147", "MADDE 147 - (1) Rapor hazırlanır.", "b) Birleşme raporu"], ["148", "MADDE 148 - (1) Rapor denetlenir.", "Şirketler rapordan vazgeçebilirler.[27] c) Raporun denetlenmesi"]])).toEqual([
      "b) Birleşme raporu\nMADDE 147 - (1) Rapor hazırlanır.\n\nŞirketler rapordan vazgeçebilirler.[27]",
      "c) Raporun denetlenmesi\nMADDE 148 - (1) Rapor denetlenir.",
    ]);
  });

  test("onceki_maddede_zaten_duran_cumle_yinelenmez", async () => {
    expect(await parcalari([["1", "MADDE 1 - Kural geçerlidir.", "Amaç"], ["2", "MADDE 2 - b.", "Kural geçerlidir. Kapsam"]])).toEqual(["Amaç\nMADDE 1 - Kural geçerlidir.", "Kapsam\nMADDE 2 - b."]);
  });

  test("yakininda_baska_baslik_olmayan_satir_konmaz_oncekinin_parcasinda_kalmaz", async () => {
    // `parcala` biçimi kesin olmayan satırı ancak iki maddelik komşuluğunda başka başlık varsa başlık sayar.
    expect(await parcalari([["1", "MADDE 1 - a."], ["2", "MADDE 2 - b.", "Kapsam"], ["3", "MADDE 3 - c."]])).toEqual(["MADDE 1 - a.", "MADDE 2 - b.", "MADDE 3 - c."]);
  });

  test("madde_metni_basligiyla_basliyorsa_yinelenmez", async () => {
    expect(await parcalari([["1", "Amaç\nMADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", "Kapsam"]])).toEqual(["Amaç\nMADDE 1 - a.", "Kapsam\nMADDE 2 - b."]);
  });

  test("basliksiz_yuklenmis_kanun_yeniden_yuklenince_bir_kez_yazilir", async () => {
    const maddeler: Kanun["maddeler"] = [["1", "MADDE 1 - a.", "Amaç"], ["2", "MADDE 2 - b.", "Kapsam"]];
    const kanun: Kanun = { id: "900050", tur: "KANUN", no: "9050", ad: "BAŞLIKLI KANUN", maddeler };
    const kos = async (k: Kanun, gun: string) => {
      const o = ortam(denizHf([k]));
      o.saat.simdi = new Date(gun);
      return (await mevzuatTohumuAktar(o.ab, o.adim().step, {})).deniz1923;
    };
    await kos({ ...kanun, maddeler: maddeler.map(([no, metin]) => [no, metin]) }, "2027-01-20T12:00:00.000Z");
    expect(await parcaMetinleri("tr://kanun/9050")).toEqual(["MADDE 1 - a.", "MADDE 2 - b."]);
    expect(await kos(kanun, "2027-01-21T12:00:00.000Z")).toMatchObject({ guncellendi: 1, atlandi: 0, parca: 2 });
    expect(await parcaMetinleri("tr://kanun/9050")).toEqual(["Amaç\nMADDE 1 - a.", "Kapsam\nMADDE 2 - b."]);
    expect(await kos(kanun, "2027-01-22T12:00:00.000Z")).toMatchObject({ guncellendi: 0, atlandi: 1, parca: 0 });
  });
});

describe("mvdelibas paragraf düzeyi", () => {
  test("mvdelibas_paragraf_yalniz_fts", async () => {
    const hf = mvdelibasHf([
      ...paragraflar("m2", "YONETMELIK", "123", "TEST YÖNETMELİĞİ", ["Birinci paragraf sentetik.", "İkinci paragraf sentetik.", "Üçüncü paragraf sentetik."], "Atıf-m2"),
      ...paragraflar("m3", "KANUN", "9100", "SADECE ÖZET KANUN", ["Kanun paragrafı bir.", "Kanun paragrafı iki."], "Atıf-m3"),
    ]);
    const o = ortam(hf);
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });

    // Belge kimliği `belge_id`'den (Kanun dışı: künye kimliği `mvdelibas:<belge_id>`); yalnız FTS, kısmi.
    const m2 = (await belge("mvdelibas:m2")) as BelgeSatiri;
    expect(m2).toMatchObject({ kaynak: "mvdelibas", kaynak_kolu: "arsiv_tohum", tamlik: "kismi", indeks_durumu: "yalniz_fts", tur: "mevzuat" });
    expect(kunyeOku(m2)).toMatchObject({ kaynak: "mvdelibas", kimlik: "mvdelibas:m2", tur: "YONETMELIK", mevzuat_no: "123", ad: "TEST YÖNETMELİĞİ", rg_tarihi: null, tr_uri: null });
    // Kanun: `tr://kanun/<no>` (kanun_N atfı), yine kısmi ve yalnız FTS.
    expect(await belge("tr://kanun/9100")).toMatchObject({ kaynak: "mvdelibas", tamlik: "kismi", indeks_durumu: "yalniz_fts" });
    expect(sonuc.mvdelibas).toMatchObject({ belge: 2, yeni: 2, kismi: 2, satir: 5 });
    expect(sonuc.deniz1923).toBeNull();
    // Hiçbir belge vektör bekleyen değildir.
    expect((await belgeler()).filter((b) => b.indeks_durumu !== "yalniz_fts")).toEqual([]);
    expect((await sicakBelgeGetir(o.ab, "mvdelibas:m2"))?.tamlik).toBe("kismi");
  });

  test("kanun_ikinci_kaynaktan_tekrar_yazilmaz", async () => {
    const hf = mvdelibasHf(
      [...paragraflar("m1", "KANUN", "9001", "TEST HUKUK KANUNU", ["Ağır eski paragraf bir.", "Ağır eski paragraf iki."]), ...paragraflar("m2", "YONETMELIK", "123", "YÖNETMELİK", ["Yönetmelik paragrafı."])],
      undefined,
      denizHf([A]),
    );
    const o = ortam(hf);
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["deniz1923", "mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });

    // mvdelibas'taki kanun (9001) Deniz1923'te var: atlandı. Deniz kaydı olduğu gibi kalır; `mvdelibas:m1` oluşmaz.
    expect(sonuc.mvdelibas).toMatchObject({ ikinci_kaynak: 1, belge: 1, yeni: 1 });
    expect(await belge("tr://kanun/9001")).toMatchObject({ kaynak: "deniz1923", tamlik: "tam", indeks_durumu: "vektor_bekliyor" });
    expect(await maddeNolari("tr://kanun/9001")).toEqual(["1", "2", "5", "5_a", "ek_1", "gecici_1"]);
    expect(await belge("mvdelibas:m1")).toBeNull();
    expect(await belge("mvdelibas:m2")).not.toBeNull();
  });

  test("kanun_tohum1_sonra_gelirse_kismi_tohumun_ustune_yazilir", async () => {
    // mvdelibas yalnız kendi başına çalışırsa kanun yazılır (Tohum 1 henüz yok); Deniz1923 sonradan gelince TAM kayıt kısmiyi değiştirir.
    const hf = mvdelibasHf(paragraflar("m1", "KANUN", "9001", "TEST HUKUK KANUNU", ["Kısmi paragraf."]), undefined, denizHf([A]));
    const o = ortam(hf);
    await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });
    expect(await belge("tr://kanun/9001")).toMatchObject({ kaynak: "mvdelibas", tamlik: "kismi" });
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["deniz1923"] }, { tohumlar: TEST_TOHUMLARI });
    expect(sonuc.deniz1923).toMatchObject({ guncellendi: 1, yeni: 0 });
    expect(await belge("tr://kanun/9001")).toMatchObject({ kaynak: "deniz1923", tamlik: "tam", indeks_durumu: "vektor_bekliyor" });
  });

  test("atif_ve_lisans_saklanir", async () => {
    const hf = mvdelibasHf([
      ...paragraflar("m2", "YONETMELIK", "123", "YÖNETMELİK", ["Bir.", "İki."], "6098 sayılı Kanun m. 1"),
      { belge_id: "m2", tur: "YONETMELIK", no: "123", ad: "YÖNETMELİK", metin: "Üç.", atif: "Başka atıf" },
    ]);
    const o = ortam(hf);
    await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });
    const veri = kaynakVeri((await belge("mvdelibas:m2")) as BelgeSatiri);
    expect(veri).toEqual({ veri_seti: "mvdelibas/tr-mevzuat-kulliyat", hf_commit: MVD_COMMIT, goruntu_tarihi: "2026-12-18", lisans: "public-domain-fsek-md-31", belge_id: "m2", atif: ["6098 sayılı Kanun m. 1", "Başka atıf"] });
    expect(ATIF_AZAMI_ADET).toBeGreaterThan(1);
  });

  test("imlec_belge_sinirindan_surer", async () => {
    // 2·MVDELIBAS_PARTI_BELGE + 10 belge × 2 paragraf, 3'er satırlık satır grupları (belgeler grup sınırlarında bölünür): üç parti; hiçbir belge ikiye bölünmez.
    const adet = 2 * MVDELIBAS_PARTI_BELGE + 10;
    const hepsi = Array.from({ length: adet }, (_, i) => paragraflar(`b${String(i).padStart(4, "0")}`, "YONETMELIK", String(1000 + i), `YÖNETMELİK ${i}`, [`Birinci paragraf ${i}.`, `İkinci paragraf ${i}.`])).flat();
    const o = ortam(mvdelibasHf(hepsi, 3));
    const adim = o.adim();
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });
    expect(sonuc.mvdelibas).toMatchObject({ belge: adet, yeni: adet, satir: 2 * adet, parti: 3 });
    expect(adim.adimlar.filter((a) => a.startsWith("mvdelibas:parti:"))).toEqual([
      "mvdelibas:parti:0:0:0",
      `mvdelibas:parti:0:${2 * MVDELIBAS_PARTI_BELGE}:0`,
      `mvdelibas:parti:0:${4 * MVDELIBAS_PARTI_BELGE}:0`,
    ]);
    const tum = await belgeler();
    expect(tum).toHaveLength(adet);
    // Her belge iki paragrafı da içerir (bölünmedi).
    for (const b of [tum[0], tum[MVDELIBAS_PARTI_BELGE], tum[adet - 1]] as BelgeSatiri[]) {
      const m = await sicakBelgeGetir(o.ab, b.kimlik);
      expect(m?.metin).toMatch(/Birinci paragraf \d+\.[\s\S]*İkinci paragraf \d+\./);
    }
  });

  test("bos_paragraf_belgesi_atlanir_ve_kimliksiz_satir_durdurur", async () => {
    const bos = mvdelibasHf([...paragraflar("m1", "YONETMELIK", "1", "BOŞ", [" ", "\n"]), ...paragraflar("m2", "YONETMELIK", "2", "DOLU", ["Dolu paragraf."])]);
    const o = ortam(bos);
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI });
    expect(sonuc.mvdelibas).toMatchObject({ bos: 1, belge: 1, yeni: 1 });

    const kimliksiz = mvdelibasHf([{ belge_id: "  ", tur: null, no: null, ad: null, metin: "x", atif: null }]);
    const o2 = ortam(kimliksiz);
    await expect(mevzuatTohumuAktar(o2.ab, o2.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI })).rejects.toThrow("mvdelibas_belge_id_yok");
  });

  test("zorunlu_sutun_yoksa_kalici_hata", async () => {
    // `belge_id` sütunu olmayan dosya: kaynak durur (`parquet_sutun_yok`), yeniden denenmez.
    const yanlis = parquetYaz([{ ad: "metin", tur: "string" }], [[["x"]]]);
    const o = ortam(new SahteHf().kaydet(MVD_TOHUM.depo, MVD_COMMIT, MVD_DOSYA, yanlis));
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:hata");
  });
});

describe("kota, tavan ve kapalı başarısız", () => {
  test("d1_aylik_tavan_bekler_ve_surer", async () => {
    const o = ortam(denizHf([A, B, C]));
    let cagri = 0;
    const yaz = vi.fn(async (ab: ArsivBaglami, g: Parameters<typeof belgeYaz>[1]) => {
      cagri++;
      if (cagri === 2) return { kimlik: "x", durum: "kota" as const, parca: 0, uyari: "d1_yazma_kotasi" as const };
      return await belgeYaz(ab, g);
    }) as unknown as typeof belgeYaz;
    const adim = o.adim();
    let uykudaki: string | undefined;
    adim.uykuda = async () => {
      uykudaki = (await durumu())?.durum;
    };
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, {}, { belgeYaz: yaz });
    // 2. belgede kota doldu: `beklemede:kota` yazıldı, bir sonraki dönem başına kadar uyundu, parti baştan koştu (1. belge zaten yazılı: "atlandi").
    expect(adim.uykular).toHaveLength(1);
    expect(adim.uykular[0]?.tarih.toISOString()).toBe(sonrakiDonemBasi("d1_yazilan_satir", SAAT0).toISOString());
    expect(uykudaki).toBe("beklemede:kota");
    expect(sonuc.bekleme).toBe(1);
    // Sayaçlar yarım kalan geçişi ÇİFT saymaz (belge/atlandi/satir yalnız son geçişten; yazılanlar yeni'ye bir kez): A birinci geçişte yazıldı, ikincide "atlandi" görünür ama yeni'den düşülür.
    expect(sonuc.deniz1923).toMatchObject({ belge: 3, yeni: 3, atlandi: 0, guncellendi: 0, parca: 6 + 2 + 2, satir: 6 + 2 + 2, kismi: 1 });
    expect(await belgeler()).toHaveLength(3);
    // Aynı `zaman` adımı: yeniden koşan parti aynı `alinma_zamani`'yla yazdığından ilk belge güncellenmez.
    expect(sonuc.deniz1923?.guncellendi).toBe(0);
    expect((await durumu())?.durum).toBe("tamam");
    expect(adim.adimlar).toContain("deniz1923:parti:0:1");
  });

  test.each([
    [46_900_000, []],
    [47_000_000, [0]],
  ])("toplu_yukleme_alt_tavanini_doldurmusken_tohum_ust_tavana_dek_yazar: sayaç %d, uykularda yazılı belge %j", async (dolu, uykularda) => {
    // Sayaç toplu yükleme (`korpus-aktar`, alt tavan 45 milyon) ile ortaktır; tohum kapı gibi 47 milyona dek yazar.
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", SAAT0), dolu).run();
    const o = ortam(denizHf([A, B, C]));
    const adim = o.adim();
    const yazili: number[] = [];
    adim.uykuda = async () => {
      yazili.push((await belgeler()).length);
    };
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, {}); // gerçek belgeYaz
    expect(yazili).toEqual(uykularda);
    expect(sonuc.deniz1923).toMatchObject({ belge: 3, yeni: 3 });
  });

  /** Aylık D1 yazma sayacını `SAAT0`ın döneminde üst tavana getirir: tohumun ilk partisi uykuya geçer. */
  const sayaciDoldur = (): Promise<unknown> =>
    DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, 47000000)").bind(donemBasi("d1_yazilan_satir", SAAT0)).run();

  test("uyku_ani_gecmisse_uyumadan_surer", async () => {
    // Kota dönem sınırından hemen önce dolar, durum yazımı sınırdan sonra biter: `sleepUntil` geçmiş anı reddeder, beklenecek bir şey de kalmamıştır.
    const SINIR = sonrakiDonemBasi("d1_yazilan_satir", SAAT0).getTime();
    await sayaciDoldur();
    const o = ortam(denizHf([A, B, C]));
    o.saat.simdi = new Date(SINIR - 100);
    const adim = o.adim();
    adim.sonra = async (ad) => {
      if (ad.startsWith("bekle-durum:")) o.saat.simdi = new Date(SINIR + 100);
    };
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, {});
    expect(adim.uykular).toEqual([]);
    expect(sonuc).toMatchObject({ bekleme: 1, deniz1923: { belge: 3, yeni: 3 } });
    expect((await durumu())?.durum).toBe("tamam");
  });

  test("uyku_ani_gelmeden_dusen_uyku_hatasi_yukselir", async () => {
    await sayaciDoldur();
    const o = ortam(denizHf([A, B, C]));
    const adim = o.adim();
    adim.uykuda = vi.fn<(tarih: Date) => Promise<void>>().mockRejectedValueOnce(new Error("motor_hatasi_sahte")); // bir kez: hatayı yutan kod döngüye girmez, iş biter ve test düşer
    await expect(mevzuatTohumuAktar(o.ab, adim.step, {})).rejects.toThrow("motor_hatasi_sahte");
    expect((await durumu())?.durum).toBe("durdu:hata");
    expect(await belgeler()).toEqual([]);
  });

  test("mvdelibas_kota_beklemesinde_sayaclar_cift_saymaz", async () => {
    const hf = mvdelibasHf([
      ...paragraflar("m1", "YONETMELIK", "1", "BİR", ["Bir paragraf."]),
      ...paragraflar("m2", "YONETMELIK", "2", "İKİ", ["İki paragraf.", "İki ikinci."]),
      ...paragraflar("m3", "YONETMELIK", "3", "ÜÇ", ["Üç paragraf."]),
    ]);
    const o = ortam(hf);
    let cagri = 0;
    const yaz = vi.fn(async (ab: ArsivBaglami, g: Parameters<typeof belgeYaz>[1]) => {
      cagri++;
      if (cagri === 2) return { kimlik: "x", durum: "kota" as const, parca: 0, uyari: "d1_yazma_kotasi" as const };
      return await belgeYaz(ab, g);
    }) as unknown as typeof belgeYaz;
    const adim = o.adim();
    const sonuc = await mevzuatTohumuAktar(o.ab, adim.step, { kaynaklar: ["mvdelibas"] }, { tohumlar: TEST_TOHUMLARI, belgeYaz: yaz });
    expect(adim.uykular).toHaveLength(1);
    // m1 birinci geçişte yazıldı; ikinci geçişte "atlandi" görünür ama yeni'den düşülür: her sayaç bir kez sayılır.
    expect(sonuc.mvdelibas).toMatchObject({ belge: 3, yeni: 3, atlandi: 0, guncellendi: 0, satir: 4, kismi: 3 });
    expect(await belgeler()).toHaveLength(3);
  });

  // --- kota beklemesinde sayaçlar: kesintisiz koşuyla aynı ---------------------------------------------------------------------------------------------------

  type KaynakAdi = "deniz1923" | "mvdelibas";
  const SIFIRLA = (): Promise<unknown> => DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);

  /**
   * (İsteğe bağlı) `once` içeriğini kesintisiz yükler; sonra `simdi` içeriğini içe aktarır. `kes` verilirse o sıradaki (1 tabanlı) `belgeYaz` çağrısı `kota` döner (parti yarım kalır, bir dönem uyunur, baştan koşar);
   * `uyariEkle`: yazan (`yeni`/`guncellendi`) her sonuca `tavan_denetimi_yapilamadi` konur. Ayrıca uykudayken `uykuda` çalışır. İkinci içe aktarmanın kaynak sonucunu ve uyku sayısını döner.
   */
  async function kesintiliKosu(
    kaynak: KaynakAdi,
    o: { once?: () => SahteHf; simdi: () => SahteHf; kes?: number; uyariEkle?: boolean; uykuda?: (ab: ArsivBaglami) => Promise<void> },
  ): Promise<{ sonuc: NonNullable<Awaited<ReturnType<typeof mevzuatTohumuAktar>>["deniz1923"]>; uykular: number }> {
    await SIFIRLA();
    const yuk = kaynak === "deniz1923" ? {} : { kaynaklar: ["mvdelibas"] };
    if (o.once !== undefined) {
      const ilk = ortam(o.once());
      await mevzuatTohumuAktar(ilk.ab, ilk.adim().step, yuk, { tohumlar: TEST_TOHUMLARI });
    }
    const ort = ortam(o.simdi());
    ort.saat.simdi = new Date("2027-01-21T12:00:00.000Z"); // ikinci içe aktarma ertesi gün: tohum kayıtlarının `alinma_zamani` ilerler
    let cagri = 0;
    const yaz = (async (ab: ArsivBaglami, g: Parameters<typeof belgeYaz>[1]) => {
      cagri++;
      if (cagri === o.kes) return { kimlik: "x", durum: "kota" as const, parca: 0, uyari: "d1_yazma_kotasi" as const };
      const s = await belgeYaz(ab, g);
      return o.uyariEkle === true && (s.durum === "yeni" || s.durum === "guncellendi") ? { ...s, uyari: "tavan_denetimi_yapilamadi" as const } : s;
    }) as unknown as typeof belgeYaz;
    const adim = ort.adim();
    if (o.uykuda !== undefined) adim.uykuda = async () => o.uykuda!(ort.ab);
    const sonuc = await mevzuatTohumuAktar(ort.ab, adim.step, yuk, { tohumlar: TEST_TOHUMLARI, belgeYaz: yaz });
    return { sonuc: sonuc[kaynak]!, uykular: adim.uykular.length };
  }

  const degisti = (k: Kanun): Kanun => ({ ...k, maddeler: k.maddeler.map(([no, m]): [string, string] => [no, `${m} (değişti)`]) });
  const mvdBir = (son: string): Paragraf[] => [
    ...paragraflar("m1", "YONETMELIK", "1", "BİR", [`Bir paragraf ${son}.`]),
    ...paragraflar("m2", "YONETMELIK", "2", "İKİ", [`İki paragraf ${son}.`, `İki ikinci ${son}.`]),
    ...paragraflar("m3", "YONETMELIK", "3", "ÜÇ", [`Üç paragraf ${son}.`]),
  ];

  test("kota_beklemesinde_guncellenen_belgeler_kesintisiz_kosuyla_ayni_sayilir", async () => {
    // M18 (hayatta kalan mutant): ilk geçişte `guncellendi` yazılan belge yeniden koşuda "atlandi" görünür; sayaç yine de bir kez ve `guncellendi` olarak sayılır.
    for (const kaynak of ["deniz1923", "mvdelibas"] as const) {
      const once = kaynak === "deniz1923" ? () => denizHf([A, B, C]) : () => mvdelibasHf(mvdBir("v1"));
      const simdi = kaynak === "deniz1923" ? () => denizHf([degisti(A), degisti(B), degisti(C)]) : () => mvdelibasHf(mvdBir("v2"));
      const kontrol = await kesintiliKosu(kaynak, { once, simdi });
      const kesik = await kesintiliKosu(kaynak, { once, simdi, kes: 2 });
      expect(kontrol.uykular, kaynak).toBe(0);
      expect(kesik.uykular, kaynak).toBe(1);
      expect(kontrol.sonuc, kaynak).toMatchObject({ belge: 3, guncellendi: 3, yeni: 0, atlandi: 0 });
      expect(kesik.sonuc, kaynak).toEqual(kontrol.sonuc); // bütün sayaçlar (parça, satır, kısmi, …) kesintisiz koşuyla aynı
    }
  });

  test("kota_beklemesinde_tavan_denetimi_uyarilari_kesintisiz_kosuyla_ayni_sayilir", async () => {
    // M19 (hayatta kalan mutant): ilk geçişte yazılan belgenin `tavan_denetimi_yapilamadi` uyarısı yeniden koşuda yoktur (belge "atlandi"); yine de toplamda bir kez sayılır.
    for (const kaynak of ["deniz1923", "mvdelibas"] as const) {
      const simdi = kaynak === "deniz1923" ? () => denizHf([A, B, C]) : () => mvdelibasHf(mvdBir("v1"));
      const kontrol = await kesintiliKosu(kaynak, { simdi, uyariEkle: true });
      const kesik = await kesintiliKosu(kaynak, { simdi, uyariEkle: true, kes: 2 });
      expect(kontrol.sonuc, kaynak).toMatchObject({ belge: 3, yeni: 3, uyari: 3 });
      expect(kesik.uykular, kaynak).toBe(1);
      expect(kesik.sonuc, kaynak).toEqual(kontrol.sonuc);
    }
  });

  /** `canli_var` denemeleri için: künyesi `kunyeOnce(k)` olan TAM, canlıdan okunmuş kaydı `zaman`da yazar (tohumun `alinma_zamani`ndan SONRA: tohum kaydının yerini alır). */
  const canliTamYaz = (ab: ArsivBaglami, k: Kanun, zaman: string): Promise<unknown> =>
    belgeYaz(ab, { belge: { kunye: kunyeOnce(k), mime: "text/plain", metin: `Madde 1 – Canlıdan okunan taze metin ${k.id}.`, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] }, kaynak: "bedesten", kaynak_kolu: "arsiv_sicak", tamlik: "tam", alinma_zamani: zaman, vektorle: true });

  test("kota_uykusunda_canli_kayit_gelirse_atlandi_negatife_dusmez", async () => {
    // N4: A birinci geçişte yazıldı (`yeni`); uykuda canlıdan TAM bir A kaydı geldi. Son geçişte A `canli_var`dır (atlandi DEĞİL): eski kod yine de `yeni`yi `atlandi`dan düşüp -1 yazardı.
    const k = await kesintiliKosu("deniz1923", { simdi: () => denizHf([A, B, C]), kes: 2, uykuda: async (ab) => void (await canliTamYaz(ab, A, "2027-02-01T00:00:00.000Z")) });
    expect(k.uykular).toBe(1);
    // Üç belge de bir kez yazıldı (A, ilk geçişte); A'nın şimdiki sahibi canlı kayıttır.
    expect(k.sonuc).toMatchObject({ belge: 2, yeni: 3, atlandi: 0, guncellendi: 0, canli_var: 1 });
    expect(await belge("tr://kanun/9001")).toMatchObject({ kaynak: "bedesten", kaynak_kolu: "arsiv_sicak" });
    expect(await belgeler()).toHaveLength(3);
  });

  test("kota_uykusunda_canli_kayit_gelen_belge_baska_atlananlari_azaltmaz", async () => {
    // N4 (doğru sayım): A önceden yüklü ve içeriği aynı (her koşuda `atlandi`); B ilk geçişte yazıldı, uykuda canlı TAM B kaydı geldi (son geçişte `canli_var`). Eski kod B için düşeceği 1'i A'dan düşer
    // ve `atlandi: 0` yazardı; doğrusu A'nın `atlandi` sayılmasıdır. (Yalnız "negatife düşmesin" diye 0'a kırpmak bu hatayı gizlerdi.)
    const k = await kesintiliKosu("deniz1923", { once: () => denizHf([A]), simdi: () => denizHf([A, B, C]), kes: 3, uykuda: async (ab) => void (await canliTamYaz(ab, B, "2027-02-01T00:00:00.000Z")) });
    expect(k.uykular).toBe(1);
    expect(k.sonuc).toMatchObject({ belge: 2, yeni: 2, atlandi: 1, guncellendi: 0, canli_var: 1 }); // A atlandı; B (ilk geçişte) ve C yazıldı; B şimdi canlı
    expect(await belge("bedesten_mevzuat:900002")).toMatchObject({ kaynak: "bedesten", kaynak_kolu: "arsiv_sicak" });
  });

  test("sicak_tavan_durdurur", async () => {
    const o = ortam(denizHf([A]));
    const yaz = vi.fn(async () => ({ kimlik: "x", durum: "kota" as const, parca: 0, uyari: "sicak_tavan" as const })) as unknown as typeof belgeYaz;
    const adim = o.adim();
    await expect(mevzuatTohumuAktar(o.ab, adim.step, {}, { belgeYaz: yaz })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:sicak_tavan");
    expect(adim.uykular).toEqual([]); // beklemek çözmez
    expect(await belgeler()).toEqual([]);
  });

  test("varsayilan_yalniz_deniz_ve_mvdelibas_sabitlenmeden_calismaz", async () => {
    // Varsayılan yük: yalnız Deniz1923 (mvdelibas'a hiç istek gitmez).
    const hf = denizHf([A]);
    const o = ortam(hf);
    const sonuc = await mevzuatTohumuAktar(o.ab, o.adim().step, undefined);
    expect(sonuc.mvdelibas).toBeNull();
    expect(hf.istekler.every((i) => i.url.includes("Deniz1923/turk-hukuku-endeksi"))).toBe(true);

    // Üretim sabitlerinde mvdelibas'ın commit'i yoktur: açıkça istense bile durur, HF'ye gidilmez.
    expect(TOHUMLAR.mvdelibas.commit).toBeNull();
    const o2 = ortam();
    await expect(mevzuatTohumuAktar(o2.ab, o2.adim().step, { kaynaklar: ["mvdelibas"] })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:tohum_commit_sabit_degil");
    expect(o2.hf.istekler).toEqual([]);
  });

  test("lisans_izin_listesinde_degilse_ve_dosya_yoksa_durur", async () => {
    expect(IZINLI_LISANSLAR).toEqual(["CC0-1.0", "public-domain-fsek-md-31"]);
    const hf = mvdelibasHf(paragraflar("m1", "YONETMELIK", "1", "Y", ["p"]));
    for (const lisans of ["CC-BY-NC-4.0", "cc-by-nc-sa-4.0", "", "unknown", "cc0-1.0"]) {
      const o = ortam(hf);
      const t: Tohumlar = { ...TEST_TOHUMLARI, mvdelibas: { ...MVD_TOHUM, lisans } };
      await expect(mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: t })).rejects.toBeInstanceOf(NonRetryableError);
      expect((await durumu())?.durum).toBe("durdu:tohum_lisansi_uygun_degil");
    }
    expect(hf.istekler).toEqual([]);
    // Deniz1923 için de aynı denetim; ticari olmayan lisanslı kaynak hiçbir koşulda alınmaz.
    const o = ortam(denizHf([A]));
    const nc: Tohumlar = { ...TEST_TOHUMLARI, deniz1923: { ...DENIZ, lisans: "CC-BY-NC-4.0" } };
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {}, { tohumlar: nc })).rejects.toBeInstanceOf(NonRetryableError);
    expect(o.hf.istekler).toEqual([]);
    // Commit 40 haneli değilse ya da dosya listesi boşsa durur.
    for (const [t, neden] of [
      [{ ...TEST_TOHUMLARI, mvdelibas: { ...MVD_TOHUM, commit: "main" } }, "tohum_commit_sabit_degil"],
      [{ ...TEST_TOHUMLARI, mvdelibas: { ...MVD_TOHUM, dosyalar: [] } }, "tohum_dosyalari_belirsiz"],
    ] as const) {
      const oo = ortam(hf);
      await expect(mevzuatTohumuAktar(oo.ab, oo.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: t })).rejects.toBeInstanceOf(NonRetryableError);
      expect((await durumu())?.durum).toBe(`durdu:${neden}`);
    }
    expect(hf.istekler).toEqual([]);
  });

  test("gecersiz_yuk_reddedilir", async () => {
    const o = ortam();
    for (const yuk of [{ kaynaklar: ["morfagen"] }, { kaynaklar: "deniz1923" as unknown as string[] }]) {
      await expect(mevzuatTohumuAktar(o.ab, o.adim().step, yuk)).rejects.toBeInstanceOf(NonRetryableError);
    }
    // Boş liste: hiçbir kaynak çalışmaz, ağ yok.
    expect(await mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: [] })).toMatchObject({ deniz1923: null, mvdelibas: null, bekleme: 0 });
    expect(o.hf.istekler).toEqual([]);
  });
});

describe("veri biçimi hataları", () => {
  test("maddeler_belge_sirasiyla_gruplu_olmali", async () => {
    // Aynı `mevzuat_id` ardışık değilse madde sırası güvenilmezdir: durur.
    const gruplu = parquetYaz(MADDE_KOLONLARI, [[
      ...[A.maddeler[0]!].map(([no, m]): Hucre[] => [A.id, A.tur, A.no, A.ad, no, null, m]),
      ...[B.maddeler[0]!].map(([no, m]): Hucre[] => [B.id, B.tur, B.no, B.ad, no, null, m]),
      ...[A.maddeler[1]!].map(([no, m]): Hucre[] => [A.id, A.tur, A.no, A.ad, no, null, m]),
    ]]);
    const hf = new SahteHf().kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, gruplu).kaydet(DENIZ.depo, DENIZ.commit, DENIZ.belgeler, belgelerDosyasi([A, B]));
    const o = ortam(hf);
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {})).rejects.toThrow("maddeler_gruplu_degil");
    expect((await durumu())?.durum).toBe("durdu:hata");
    expect(await belgeler()).toEqual([]);
  });

  test("zorunlu_sutun_yoksa_kalici_hata", async () => {
    // `metin` sütunu olmayan maddeler dosyası: dizin (yalnız kimlik sütunları) geçer, parti adımı `parquet_sutun_yok` ile kalıcı olarak durur; hiçbir belge yazılmaz.
    const metinsiz = parquetYaz(MADDE_KOLONLARI.filter((k) => k.ad !== "metin"), [[[A.id, A.tur, A.no, A.ad, "1", null]]]);
    const o = ortam(new SahteHf().kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, metinsiz).kaydet(DENIZ.depo, DENIZ.commit, DENIZ.belgeler, belgelerDosyasi([A])));
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {})).rejects.toThrow("parquet_sutun_yok");
    expect(await belgeler()).toEqual([]);
    expect((await durumu())?.durum).toBe("durdu:hata");

    // `mevzuat_id` sütunu olmayan belgeler dosyası: dizin adımında durur.
    const kimliksiz = parquetYaz(BELGE_KOLONLARI.filter((k) => k.ad !== "mevzuat_id"), [[["KANUN", "9001", "AD", null, null, 5n, "metin", "", "", ""]]]);
    const o2 = ortam(new SahteHf().kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, maddelerDosyasi([A])).kaydet(DENIZ.depo, DENIZ.commit, DENIZ.belgeler, kimliksiz));
    await expect(mevzuatTohumuAktar(o2.ab, o2.adim().step, {})).rejects.toThrow("parquet_sutun_yok");

    // `tertip` sütunu olmayan belgeler dosyası: kanun serisi doğrulanamaz, dizin adımında durur (hiçbir belge yazılmaz; kapalı başarısız).
    const tertipsiz = parquetYaz(BELGE_KOLONLARI.filter((k) => k.ad !== "tertip"), [[[A.id, A.tur, A.no, A.ad, null, null, "metin", "", "", ""]]]);
    const o3 = ortam(new SahteHf().kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, maddelerDosyasi([A])).kaydet(DENIZ.depo, DENIZ.commit, DENIZ.belgeler, tertipsiz));
    await expect(mevzuatTohumuAktar(o3.ab, o3.adim().step, {})).rejects.toThrow("parquet_sutun_yok");
    expect(await belgeler()).toEqual([]);
  });

  test("belgeler_dosyasi_okunamazsa_tam_diye_yazilmaz", async () => {
    // `mevzuat.parquet` yoksa (404, kalıcı) belge, `islenemeyen` bayrağını bilmeden `tam` yazılmaz: durur.
    const hf = new SahteHf().kaydet(DENIZ.depo, DENIZ.commit, DENIZ.maddeler, maddelerDosyasi([A]));
    const o = ortam(hf);
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {})).rejects.toBeInstanceOf(NonRetryableError);
    expect(await belgeler()).toEqual([]);
    expect((await durumu())?.durum).toBe("durdu:hata");
  });
});

describe("sınıf ve sabitler", () => {
  test("sinif_ve_dis_aktarim", async () => {
    // Workflow sınıfı içe aktarma Worker'ının girişinden dışa aktarılır (wrangler.ice-aktarma.jsonc `class_name`), kapı girişinden DEĞİL; `run` yükü doğru işler (boş kaynak listesi: ağ yok).
    const giris = await import("../../src/ice-aktarma-giris");
    expect(giris.MevzuatTohum).toBe(MevzuatTohum);
    expect(await import("../../src/index")).not.toHaveProperty("MevzuatTohum");
    expect(Object.getPrototypeOf(MevzuatTohum).name).toBe("WorkflowEntrypoint");
    const a = new SahteAdim({ simdi: new Date(SAAT0) });
    const sonuc = await MevzuatTohum.prototype.run.call({ env } as never, { payload: { kaynaklar: [] }, timestamp: new Date(), instanceId: "t" } as never, a.step);
    expect(sonuc).toMatchObject({ deniz1923: null, mvdelibas: null });
    expect(a.adimlar).toEqual(["durum:tamam"]);
    expect((await durumu())?.durum).toBe("tamam");
  });

  test("kunye_sabitleri_canli_bedesten_ile_ayni", () => {
    expect(BEDESTEN_KAYNAGI).toBe(KAYNAK);
    expect(BEDESTEN_KIMLIK_ONEKI).toBe(KIMLIK_ONEKI);
    expect(BEDESTEN_RESMI_LINK_SABLONU).toBe(MEVZUAT_RESMI_LINK_SABLONU);
  });

  test("kanun_uri_oneki_ve_guncel_tertipler", () => {
    // Seri süzgeci `belgeKimligi`nin kanun URI'sine bağlıdır: önek `kunyedenUri` çıktısıyla aynı olmalı.
    expect(kunyedenUri(kunyeOnce(A))).toBe(`${KANUN_URI_ONEKI}9001`);
    expect(kunyedenUri(kunyeOnce({ ...B, tur: "CB_KARARNAME" }))).toBeNull();
    // Düstur tertipleri (gerçek veriden doğrulandı): 3 = 1960 öncesi; 4 (1960–61) ve 5 = 1960 sonrası.
    expect(DENIZ.guncelKanunTertipleri).toEqual([4, 5]);
  });

  test("goruntu_tarihi_gecerli_degilse_kaynak_calismaz", async () => {
    for (const tarih of ["", "2026-12", "15.12.2026", "2026-13-45", "yarın"]) {
      const o = ortam(denizHf([A]));
      const t: Tohumlar = { ...TEST_TOHUMLARI, deniz1923: { ...DENIZ, goruntuTarihi: tarih } };
      await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {}, { tohumlar: t })).rejects.toBeInstanceOf(NonRetryableError);
      expect((await durumu())?.durum).toBe("durdu:tohum_goruntu_tarihi_gecersiz");
      expect(o.hf.istekler).toEqual([]);
    }
    // mvdelibas: commit sabitlenirken tarih de kaydedilmelidir.
    const o = ortam(mvdelibasHf(paragraflar("m1", "YONETMELIK", "1", "Y", ["p"])));
    const t: Tohumlar = { ...TEST_TOHUMLARI, mvdelibas: { ...MVD_TOHUM, goruntuTarihi: null } };
    await expect(mevzuatTohumuAktar(o.ab, o.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: t })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:tohum_goruntu_tarihi_gecersiz");
    expect(o.hf.istekler).toEqual([]);
  });

  test("goruntu_tarihi_takvimde_olmayan_gunu_reddeder_artik_yili_kabul_eder", async () => {
    // V8'in `Date.parse`ı `2026-02-31` gibi var olmayan günleri "taşırarak" kabul eder; katı (gidiş-dönüş) denetim bunları reddeder.
    for (const tarih of ["2026-02-31", "2026-02-29", "2026-04-31", "2026-06-31", "2100-02-29", "2026-00-10", "2026-01-00"]) {
      const o = ortam(denizHf([A]));
      const t: Tohumlar = { ...TEST_TOHUMLARI, deniz1923: { ...DENIZ, goruntuTarihi: tarih } };
      await expect(mevzuatTohumuAktar(o.ab, o.adim().step, {}, { tohumlar: t }), tarih).rejects.toBeInstanceOf(NonRetryableError);
      expect((await durumu())?.durum, tarih).toBe("durdu:tohum_goruntu_tarihi_gecersiz");
      expect(o.hf.istekler, tarih).toEqual([]);
    }
    // mvdelibas aynı denetimi kullanır.
    const om = ortam(mvdelibasHf(paragraflar("m1", "YONETMELIK", "1", "Y", ["p"])));
    const tm: Tohumlar = { ...TEST_TOHUMLARI, mvdelibas: { ...MVD_TOHUM, goruntuTarihi: "2026-02-31" } };
    await expect(mevzuatTohumuAktar(om.ab, om.adim().step, { kaynaklar: ["mvdelibas"] }, { tohumlar: tm })).rejects.toBeInstanceOf(NonRetryableError);
    expect((await durumu())?.durum).toBe("durdu:tohum_goruntu_tarihi_gecersiz");
    expect(om.hf.istekler).toEqual([]);

    // Gerçek günler kabul edilir: artık yıl 29 Şubat (2028, 2000) ve ay sonları; kayıt `kaynak_veri.goruntu_tarihi`ne aynen yazılır.
    for (const tarih of ["2028-02-29", "2000-02-29", "2026-12-31", "2026-02-28"]) {
      await DB.batch([DB.prepare("DELETE FROM parca"), DB.prepare("DELETE FROM belge"), DB.prepare("DELETE FROM kota"), DB.prepare("DELETE FROM is_durumu")]);
      const o = ortam(denizHf([A]));
      const t: Tohumlar = { ...TEST_TOHUMLARI, deniz1923: { ...DENIZ, goruntuTarihi: tarih } };
      await mevzuatTohumuAktar(o.ab, o.adim().step, {}, { tohumlar: t });
      expect(kaynakVeri((await belge("tr://kanun/9001")) as BelgeSatiri).goruntu_tarihi, tarih).toBe(tarih);
    }
  });

  test("tohum_adresi_sabit_commit_ve_yol_kodlama", () => {
    expect(tohumUrl("a/b", "c".repeat(40), "mevzuat/madde ler.parquet")).toBe(`https://huggingface.co/datasets/a/b/resolve/${"c".repeat(40)}/mevzuat/madde%20ler.parquet`);
    expect(DENIZ.maddeler).toBe("mevzuat/maddeler.parquet");
    expect(DENIZ.belgeler).toBe("mevzuat/mevzuat.parquet");
  });
});

describe("parquet okuyucu (parquetAc)", () => {
  test("aralik_grup_sinirini_asar_ve_onbellegi_paylasir", async () => {
    // 3 satır grubu (4 + 4 + 3 satır); [2, 9) iki sınırı aşar. Aynı dosyadan birçok `oku` yalnız bir kez indirir (sütun yığınları önbellekte).
    const kanunlar = Array.from({ length: 11 }, (_, i): Kanun => ({ id: `91${String(i).padStart(4, "0")}`, tur: "KANUN", no: String(9300 + i), ad: `K${i}`, maddeler: [["1", `Madde 1 – metin ${i}.`]] }));
    const satirlar = kanunlar.map((k): Hucre[] => [k.id, k.tur, k.no, k.ad, "1", null, k.maddeler[0]![1]]);
    const p = parquetYaz(MADDE_KOLONLARI, [satirlar.slice(0, 4), satirlar.slice(4, 8), satirlar.slice(8)]);
    const hf = new SahteHf().kaydet("x/y", "d".repeat(40), "t.parquet", p);
    const o = ortam(hf);
    const url = tohumUrl("x/y", "d".repeat(40), "t.parquet");
    const dosya = await parquetAc(o.ab, url, { sutunlar: ["mevzuat_id", "metin"], zorunlu: ["mevzuat_id"] });
    expect(dosya.satirSayisi).toBe(11);
    expect(dosya.gruplar.map((g) => [g.bas, g.satir])).toEqual([[0, 4], [4, 4], [8, 3]]);

    const idler: string[] = [];
    for await (const s of dosya.oku(2, 9, { pencereSatir: 3 })) idler.push(String(s.mevzuat_id));
    expect(idler).toEqual(kanunlar.slice(2, 9).map((k) => k.id));
    const istekSayisi = hf.istekler.length;
    for await (const s of dosya.oku(0, 11)) expect(typeof s.metin).toBe("string");
    for await (const s of dosya.oku(10, 11)) expect(s.mevzuat_id).toBe("910010");
    expect(hf.istekler.length).toBe(istekSayisi); // sütun yığınları önbellekten
    // Boş aralık ve sınır dışı aralık.
    const bos: unknown[] = [];
    for await (const s of dosya.oku(5, 5)) bos.push(s);
    expect(bos).toEqual([]);
    expect(() => dosya.oku(0, 12)).toThrow("parquet_satir_araligi_gecersiz");
    expect(() => dosya.oku(3, 2)).toThrow("parquet_satir_araligi_gecersiz");
    expect(() => dosya.oku(0, 5, { pencereSatir: 0 })).toThrow("parquet_pencere_gecersiz");
    // Okunmayan sütun (`tur`) satırda yoktur; zorunlu sütun eksikse açılış kalıcı hata verir.
    for await (const s of dosya.oku(0, 1)) expect(Object.keys(s).sort()).toEqual(["metin", "mevzuat_id"]);
    await expect(parquetAc(o.ab, url, { sutunlar: ["mevzuat_id"], zorunlu: ["olmayan_sutun"] })).rejects.toMatchObject({ neden: "parquet_sutun_yok", kalici: true });
  });

  test("korpus_okuyucusu_varsayilan_semayla_degismedi", async () => {
    // Mevzuat dosyası korpus şemasıyla açılamaz (zorunlu `source`, `document_id`, `text` yok): varsayılan davranış korunur.
    const p = maddelerDosyasi([A]);
    const hf = new SahteHf().kaydet("x/y", "d".repeat(40), "m.parquet", p);
    const o = ortam(hf);
    const url = tohumUrl("x/y", "d".repeat(40), "m.parquet");
    await expect(parquetSatirGruplari(o.ab, url)).rejects.toMatchObject({ neden: "parquet_sutun_yok" });
    const gruplar = await parquetSatirGruplari(o.ab, url, { sutunlar: ["mevzuat_id"], zorunlu: ["mevzuat_id"] });
    expect(gruplar).toHaveLength(1);
    const satir: unknown[] = [];
    for await (const s of satirGrubuOku(o.ab, url, gruplar[0]!, { sema: { sutunlar: ["madde_no"], zorunlu: ["madde_no"] } })) satir.push(s.madde_no);
    expect(satir).toEqual(["1", "2", "5", "5/A", "ek 1", "geçici 1"]);
  });
});
