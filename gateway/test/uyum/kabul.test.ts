// Uyum katmanı kabul testi (Task 9, Adım 2): U1–U6. Düz Node, ağ yok.
//
// Girdiler, motoru ve kuralları yazanlardan AYRI bir ajanın, motor çıktısını görmeden yazdığı beklentilerdir (commit f1e112c):
//   contract/fixtures/uyum-profilleri.json  (20 profil + beklenen kural kimliği kümeleri)
//   contract/fixtures/uyum-semalari.json    (10 şema/paket listesi + beklenen işaretler)
// Motor ve kurallar GERÇEK derlenmiş katalogdur (`src/uretilen/kurallar.json`); sentetik kural yoktur.
//
// FARK KURALI (planın kuralı): beklenti ile motor ayrışırsa ne fikstür ne kural DEĞİŞTİRİLİR; test beklentiye göre yazılıdır ve KIRMIZI KALABİLİR.
// Kırmızı bir test "motor yanlış" ya da "beklenti yanlış" demek değildir: kararı denetleyici verir.
//
// Belirsiz girdiler (`beklenen.belirsiz`): U1 iddiasından HARİÇTİR (ne fazla ne eksik sayılır) ama motorun gerçek çıktısı (yükümlülük / koşullu[alanlar] / yok)
// toplanır. Toplanan tablo test çıktısına yazılmaz; `KABUL_FARK_JSON=<dosya>` ortam değişkeni verilirse koşunun sonunda o dosyaya JSON olarak yazılır (varsayılan: yazılmaz).
//
// `bekleyen_sema_alanlari` taşıyan profiller (p16–p20): profil şeması (zod `ProjeProfili` VE `proje-profili.schema.json`) bu alanları tanıyana kadar ATLANIR; tanıdığı anda
// kendiliğinden koşar. Koşul şemadan programatik okunur, elle bayrak yoktur.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test, vi } from "vitest";

import { semaTaraZarfi, uyumKontrolZarfi, YANIT_BAYT_HEDEFI, type UyumKaynagi } from "../../src/araclar/uyum";
import type { FederasyonBaglami } from "../../src/federasyon";
import type { UyumSonucu } from "../../src/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { uyumDegerlendir, type UyumDegerlendirmesi, type YukumlulukKaydi } from "../../src/uyum/motor";
import { dayanakBaglantisi, mevzuatBaglantisiMi } from "../../src/uyum/resmi-link";
import { katalogSiniflandirmasi, semaTara, type SemaIsareti, type SemaTablo, type SemaTaramasi } from "../../src/uyum/sema";
import { Katalog, ProjeProfili, type Dayanak } from "../../src/uyum/tipler";

// --- fikstürler ----------------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const okuJson = <T>(...yol: string[]): T => JSON.parse(readFileSync(join(KOK, ...yol), "utf-8")) as T;

type Beklenen = {
  yukumlulukler: string[];
  /** kural kimliği → netleştiren profil alanları */
  kosullu: Record<string, string[]>;
  olmamali: string[];
  /** kural kimliği → neden: U1 karşılaştırmasından muaf */
  belirsiz: Record<string, string>;
  /** kural kimliği → Kanun maddesine ve örneğin olgusuna dayanan neden */
  gerekce: Record<string, string>;
};
type ProfilOrnegi = { kimlik: string; profil: Record<string, unknown>; bekleyen_sema_alanlari?: string[]; beklenen: Beklenen };
type ProfilFiksturu = {
  profiller: ProfilOrnegi[];
  taslak_kurallar_beklenmez: string[];
  odeme_bekleyen_kimlikler: { kimlikler: string[]; yeni_kimlik_esleme: Record<string, string> };
};

type BeklenenIsaret = { yer: string; sinif: string | null; ozel_nitelikli?: boolean; guven?: string; yurt_disi?: boolean };
type KabulEdilir = { yer: string; sinif_eger_isaretlenirse?: string | string[] };
type KatkiBeklentisi = { alan: string; deger: unknown };
type KatkiAyrintisi = KatkiBeklentisi & { verilen: unknown; uygulandi: boolean; celisiyor: boolean; kaynak_sayisi_en_az: number };
type SemaBeklenen = {
  isaretler: BeklenenIsaret[];
  kabul_edilir: KabulEdilir[];
  isaretlenmemeli: Array<string | { yer: string }>;
  yasak_yerler?: string[];
  sema_taranan?: { tablo: number; sutun: number };
  her_yer_bir_kez?: boolean;
  profil_katkisi?: KatkiBeklentisi[];
  yasak_profil_katkisi?: KatkiBeklentisi[];
  profil_katkisi_ayrintili?: KatkiAyrintisi[];
  motor?: { profil: Record<string, unknown>; yukumlulukler_icerir?: string[]; kosullu_icerir?: Record<string, string[]>; yukumlulukler_icermemeli?: string[] };
  belirsiz?: Record<string, string>;
};
type SemaOrnegi = { kimlik: string; girdi: { sema?: string | SemaTablo[]; paketler?: string[]; profil?: Record<string, unknown>; isaretci: boolean }; beklenen: SemaBeklenen };
type SemaFiksturu = { yanlis_pozitif_orani_esigi: number; semalar: SemaOrnegi[] };

const PROFIL_FIKSTURU = okuJson<ProfilFiksturu>("contract", "fixtures", "uyum-profilleri.json");
const SEMA_FIKSTURU = okuJson<SemaFiksturu>("contract", "fixtures", "uyum-semalari.json");
const PROFIL_ORNEKLERI = PROFIL_FIKSTURU.profiller;
const SEMA_ORNEKLERI = SEMA_FIKSTURU.semalar;

// --- katalog, sözlük, profil şeması --------------------------------------------------------------------------------------------

const KATALOG: Katalog = Katalog.parse(kurallarJson as unknown);
const SOZLUK = katalogSiniflandirmasi(kurallarJson as unknown);
const KAYNAK: UyumKaynagi = { katalog: KATALOG, siniflandirma: SOZLUK, ipuclari: [] };
const KATALOGDAKI_KIMLIKLER: ReadonlySet<string> = new Set(KATALOG.kurallar.map((k) => k.kimlik));
const TASLAK_KIMLIKLER: readonly string[] = KATALOG.kurallar.filter((k) => k.durum === "taslak").map((k) => k.kimlik);
const SIMDI = new Date("2026-12-21T09:00:00Z");

/** Profil şemasının tanıdığı alanlar: zod `ProjeProfili` ile `proje-profili.schema.json` ikisi de tanımalı. */
const ZOD_ALANLARI: ReadonlySet<string> = new Set(Object.keys(ProjeProfili.shape));
const JSON_SEMA_ALANLARI: ReadonlySet<string> = new Set(Object.keys(okuJson<{ properties: Record<string, unknown> }>("contract", "schemas", "proje-profili.schema.json").properties));
/** Profilin bekleyen şema alanlarının hepsi artık tanınıyor mu (bekleyen alanı olmayan profil için daima true). */
const sematanir = (o: ProfilOrnegi): boolean => (o.bekleyen_sema_alanlari ?? []).every((a) => ZOD_ALANLARI.has(a) && JSON_SEMA_ALANLARI.has(a));

// --- kimlik çözümü: katalogda henüz olmayan ödeme kuralları -----------------------------------------------------------------------
// Fikstür kuralı (`katalogda_olmayan_kimlikler`): `odeme_bekleyen_kimlikler` katalogda yoksa ilgili beklenti atlanır; eski kimlik katalogda yeni adıyla varsa (`yeni_kimlik_esleme`) eşlenir.

const ODEME_BEKLEYEN: ReadonlySet<string> = new Set(PROFIL_FIKSTURU.odeme_bekleyen_kimlikler.kimlikler);
const YENI_KIMLIK = PROFIL_FIKSTURU.odeme_bekleyen_kimlikler.yeni_kimlik_esleme;
const kimlikCoz = (id: string): string => {
  if (KATALOGDAKI_KIMLIKLER.has(id)) return id;
  const yeni = YENI_KIMLIK[id];
  return yeni !== undefined && KATALOGDAKI_KIMLIKLER.has(yeni) ? yeni : id;
};
/** Beklenti kimliği karşılaştırılabilir mi: katalogdadır (eşlemeyle ya da doğrudan) ya da bekleyen ödeme kuralı değildir (o zaman katalogda OLMAMASI bir farktır). */
const karsilastirilabilir = (id: string): boolean => KATALOGDAKI_KIMLIKLER.has(kimlikCoz(id)) || !ODEME_BEKLEYEN.has(id);
const beklenenKimlikler = (ids: readonly string[]): string[] => ids.filter(karsilastirilabilir).map(kimlikCoz).sort();

// --- bağımsız beklentisi henüz yazılmamış kurallar --------------------------------------------------------------------------------------
// Fikstürdeki beklentiyi motoru ve kuralı yazan ajan kurmaz (FARK KURALI). Yeni kuralın beklentisini bağımsız inceleme yazana kadar kimliği burada durur ve U1'in «fazla» sayımına girmez.
// Beklenti fikstüre girince aşağıdaki sağlık testi kırılır ve kimlik buradan silinir. 28. turun sekiz kuralının beklentisi 28 Aralık 2026'da girdi: liste boştur.
const BAGIMSIZ_BEKLENTISI_YOK: ReadonlySet<string> = new Set<string>([]);

// --- yardımcılar -------------------------------------------------------------------------------------------------------------------

const sirali = <T extends string>(xs: Iterable<T>): T[] => [...xs].sort();

/** Her seviyede donduran yardımcı: motor girdisini değiştirirse (strict modda) TypeError verir. */
function derinDondur<T>(x: T): T {
  if (x !== null && typeof x === "object" && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x as Record<string, unknown>)) derinDondur(v);
  }
  return x;
}
const DONUK_KATALOG: Katalog = derinDondur(Katalog.parse(kurallarJson as unknown));

const profilOku = (o: ProfilOrnegi): ProjeProfili => derinDondur(ProjeProfili.parse(o.profil));

const motorYaniti = new Map<string, UyumDegerlendirmesi>();
/** Motor çıktısı (profil başına bir kez hesaplanır; U2 ayrıca 100 tekrarla belirliliği sınar). */
function degerlendir(o: ProfilOrnegi): UyumDegerlendirmesi {
  let d = motorYaniti.get(o.kimlik);
  if (d === undefined) {
    d = uyumDegerlendir(DONUK_KATALOG, profilOku(o), { simdi: SIMDI });
    motorYaniti.set(o.kimlik, d);
  }
  return d;
}

type Sonuc = "yukumluluk" | `kosullu[${string}]` | "yok";
/** Motorun bir kural kimliği için verdiği hüküm. */
function hukum(d: UyumDegerlendirmesi, kimlik: string): Sonuc {
  if (d.yukumlulukler.some((r) => r.kimlik === kimlik)) return "yukumluluk";
  const k = d.kosullu.find((r) => r.kimlik === kimlik);
  return k === undefined ? "yok" : `kosullu[${sirali(k.netlestiren_alanlar).join(",")}]`;
}

/** Araç katmanı (`uyum_kontrol`/`sema_tara`) için en küçük bağlam: saat sabit, ağ ve depo yok (`isaretci: false` hiçbir çağrı yapmaz). */
const ARAC_BAGLAMI = {
  env: {},
  manifestler: {},
  saat: { simdi: () => SIMDI.getTime(), bekle: async () => undefined },
} as unknown as FederasyonBaglami;

const sonucuAl = (zarf: { sonuclar: unknown[] }): UyumSonucu => {
  expect(zarf.sonuclar).toHaveLength(1);
  return zarf.sonuclar[0] as UyumSonucu;
};
const aracYaniti = async (o: ProfilOrnegi): Promise<UyumSonucu> => sonucuAl(await uyumKontrolZarfi(ARAC_BAGLAMI, { profil: o.profil, isaretci: false }, KAYNAK));

const semaGirdisi = (o: SemaOrnegi): { sema?: string | SemaTablo[]; paketler?: string[] } => ({
  ...(o.girdi.sema === undefined ? {} : { sema: o.girdi.sema }),
  ...(o.girdi.paketler === undefined ? {} : { paketler: o.girdi.paketler }),
});
const semaTarat = (o: SemaOrnegi): SemaTaramasi => semaTara(semaGirdisi(o), SOZLUK);

// --- fark kaydı (isteğe bağlı JSON çıktısı) --------------------------------------------------------------------------------------------

type BelirsizKaydi = { profil: string; kimlik: string; neden: string; gercek: Sonuc };
type ProfilFarki = { fazla: string[]; eksik: string[]; kosullu_fazla: Record<string, string[]>; kosullu_eksik: Record<string, string[]>; kosullu_alan_farki: Record<string, { beklenen: string[]; gercek: string[] }>; olmamali_ihlali: Array<{ kimlik: string; gercek: Sonuc }> };
const RAPOR = {
  katalog_surumu: KATALOG.katalog_surumu,
  /** Profil kimliği → U1 farkları (yalnız fark olanlar). */
  u1: {} as Record<string, ProfilFarki>,
  /** Her belirsiz girdi için motorun gerçek hükmü. */
  belirsiz: [] as BelirsizKaydi[],
  atlanan_profiller: [] as string[],
  /** Şema beklentisi farkları ve belirsiz şema girdilerinin gerçek çıktısı. */
  sema: {} as Record<string, Record<string, unknown>>,
  sayilar: {} as Record<string, number>,
};
const semaKaydi = (kimlik: string): Record<string, unknown> => (RAPOR.sema[kimlik] ??= {});

afterAll(() => {
  const yol = process.env["KABUL_FARK_JSON"];
  if (yol !== undefined && yol !== "") writeFileSync(yol, JSON.stringify(RAPOR, null, 2), "utf-8");
});

// =====================================================================================================================================
// Fikstür sağlığı (testin dayandığı varsayımlar)
// =====================================================================================================================================

describe("kabul: fikstür ve katalog", () => {
  test("20 profil ve 10 şema örneği var", () => {
    expect(PROFIL_ORNEKLERI).toHaveLength(20);
    expect(SEMA_ORNEKLERI).toHaveLength(10);
  });

  test("bekleyen şema alanı olmayan her profil HEAD profil şemasına uyar (zod)", () => {
    for (const o of PROFIL_ORNEKLERI.filter((p) => p.bekleyen_sema_alanlari === undefined)) {
      const s = ProjeProfili.safeParse(o.profil);
      expect(s.success, `${o.kimlik}: ${s.success ? "" : JSON.stringify(s.error.issues)}`).toBe(true);
    }
  });

  test("örnek profiller kendi içinde çelişmez: motor hiçbirine profil_celiskisi uyarısı vermez", () => {
    const celisen = PROFIL_ORNEKLERI.filter(sematanir)
      .map((o) => [o.kimlik, degerlendir(o).uyarilar.filter((u) => u.startsWith("profil_celiskisi:"))] as const)
      .filter(([, uyarilar]) => uyarilar.length > 0);
    expect(celisen).toEqual([]);
  });

  // Yanlış profil değerini U1 yakalamaz: beklenen küme de o değere göre yazılır. p11 «elektronik ticaret faaliyeti yok» sözüyle, p13 hiç neden yazılmadan false kalmıştı; oysa ikisi de hizmetini internetten sunuyor.
  test("elektronik_ticaret false olan her örnek nedenini maddeye bağlar ve hangi olgunun değeri true yapacağını söyler", () => {
    const KIMLIK = "e_ticaret.kayit.bilgi_belge_saklama";
    const eksik = PROFIL_ORNEKLERI.filter((o) => o.profil["elektronik_ticaret"] === false)
      .filter((o) => {
        const neden = o.beklenen.gerekce[KIMLIK] ?? "";
        return !(o.beklenen.olmamali.includes(KIMLIK) && neden.includes("m.2/1-a") && neden.includes("alan true olurdu"));
      })
      .map((o) => o.kimlik);
    expect(eksik).toEqual([]);
  });

  test("beklenen kimliklerin hepsi katalogda (bekleyen ödeme kuralları hariç)", () => {
    const eksikler: string[] = [];
    for (const o of PROFIL_ORNEKLERI) {
      const b = o.beklenen;
      for (const id of [...b.yukumlulukler, ...Object.keys(b.kosullu), ...b.olmamali, ...Object.keys(b.belirsiz)]) {
        if (!karsilastirilabilir(id)) continue; // bekleyen ödeme kuralı (katalogda henüz yok)
        if (!KATALOGDAKI_KIMLIKLER.has(kimlikCoz(id))) eksikler.push(`${o.kimlik}: ${id}`);
      }
    }
    expect(eksikler).toEqual([]);
  });

  test("beklentisi bekleyen kural listesi bayatlamaz: her kimlik katalogda, bağımsız incelemesi yapılmamış (kaynak_dogrulandi) ve fikstürde hiç geçmiyor", () => {
    const fiksturde = new Set(PROFIL_ORNEKLERI.flatMap((o) => [...o.beklenen.yukumlulukler, ...Object.keys(o.beklenen.kosullu), ...o.beklenen.olmamali, ...Object.keys(o.beklenen.belirsiz)]));
    for (const kimlik of BAGIMSIZ_BEKLENTISI_YOK) {
      expect(KATALOG.kurallar.find((k) => k.kimlik === kimlik)?.durum, kimlik).toBe("kaynak_dogrulandi");
      expect(fiksturde.has(kimlik), `${kimlik}: beklentisi yazılmış, listeden silin`).toBe(false);
    }
  });

  test("taslak kural beklenmez: beklenen kümelerde ve belirsizde taslak kimlik yok", () => {
    const taslaklar = new Set([...PROFIL_FIKSTURU.taslak_kurallar_beklenmez, ...TASLAK_KIMLIKLER]);
    const bulunan: string[] = [];
    for (const o of PROFIL_ORNEKLERI) {
      for (const id of [...o.beklenen.yukumlulukler, ...Object.keys(o.beklenen.kosullu)]) if (taslaklar.has(id)) bulunan.push(`${o.kimlik}: ${id}`);
    }
    expect(bulunan).toEqual([]);
  });

  test("katalogda taslak kural var (U3 anlamlı)", () => {
    expect(TASLAK_KIMLIKLER.length).toBeGreaterThan(0);
  });
});

// =====================================================================================================================================
// U1: birebir küme (fazla ya da eksik yok)
// =====================================================================================================================================

describe("U1: beklenen kural kümeleri birebir", () => {
  for (const o of PROFIL_ORNEKLERI) {
    const calisir = sematanir(o);
    if (!calisir) RAPOR.atlanan_profiller.push(o.kimlik);
    const t = test.skipIf(!calisir);
    const belirsizler = (): Set<string> => new Set(Object.keys(o.beklenen.belirsiz).map(kimlikCoz));

    t(`${o.kimlik}: yukumlulukler kümesi = beklenen (belirsiz hariç)`, () => {
      const d = degerlendir(o);
      const gercek = sirali(d.yukumlulukler.map((r) => r.kimlik).filter((id) => !belirsizler().has(id) && !BAGIMSIZ_BEKLENTISI_YOK.has(id)));
      const beklenen = beklenenKimlikler(o.beklenen.yukumlulukler);
      const fazla = gercek.filter((id) => !beklenen.includes(id));
      const eksik = beklenen.filter((id) => !gercek.includes(id));
      if (fazla.length > 0 || eksik.length > 0) {
        const f = (RAPOR.u1[o.kimlik] ??= bosFark());
        f.fazla.push(...fazla);
        f.eksik.push(...eksik);
      }
      expect({ fazla, eksik }).toEqual({ fazla: [], eksik: [] });
    });

    t(`${o.kimlik}: kosullu kimlikleri ve netleştiren alanlar = beklenen (belirsiz hariç)`, () => {
      const d = degerlendir(o);
      const gercek = new Map(d.kosullu.filter((r) => !belirsizler().has(r.kimlik) && !BAGIMSIZ_BEKLENTISI_YOK.has(r.kimlik)).map((r) => [r.kimlik, sirali(r.netlestiren_alanlar)]));
      const beklenen = new Map(
        Object.entries(o.beklenen.kosullu)
          .filter(([id]) => karsilastirilabilir(id))
          .map(([id, alanlar]) => [kimlikCoz(id), sirali(alanlar)] as const),
      );
      const fazla = Object.fromEntries([...gercek].filter(([id]) => !beklenen.has(id)));
      const eksik = Object.fromEntries([...beklenen].filter(([id]) => !gercek.has(id)));
      const alanFarki = Object.fromEntries(
        [...beklenen].filter(([id, alanlar]) => gercek.has(id) && gercek.get(id)!.join() !== alanlar.join()).map(([id, alanlar]) => [id, { beklenen: alanlar, gercek: gercek.get(id)! }]),
      );
      const f = (RAPOR.u1[o.kimlik] ??= bosFark());
      Object.assign(f.kosullu_fazla, fazla);
      Object.assign(f.kosullu_eksik, eksik);
      Object.assign(f.kosullu_alan_farki, alanFarki);
      expect({ fazla, eksik, alanFarki }).toEqual({ fazla: {}, eksik: {}, alanFarki: {} });
    });

    t(`${o.kimlik}: olmamali kuralları ne yükümlülük ne koşullu`, () => {
      const d = degerlendir(o);
      const ihlal = o.beklenen.olmamali
        .filter(karsilastirilabilir)
        .map(kimlikCoz)
        .map((kimlik) => ({ kimlik, gercek: hukum(d, kimlik) }))
        .filter((x) => x.gercek !== "yok");
      if (ihlal.length > 0) (RAPOR.u1[o.kimlik] ??= bosFark()).olmamali_ihlali.push(...ihlal);
      expect(ihlal).toEqual([]);
    });

    t(`${o.kimlik}: belirsiz girdilerin gerçek hükmü toplanır (iddia yok; hepsi katalogda)`, () => {
      const d = degerlendir(o);
      for (const [kimlik, neden] of Object.entries(o.beklenen.belirsiz)) {
        expect(KATALOGDAKI_KIMLIKLER.has(kimlikCoz(kimlik)), `belirsiz kimlik katalogda yok: ${kimlik}`).toBe(true);
        RAPOR.belirsiz.push({ profil: o.kimlik, kimlik: kimlikCoz(kimlik), neden, gercek: hukum(d, kimlikCoz(kimlik)) });
      }
      // belirsiz kimlikler beklenen kümelerle çakışmamalı (fikstür tutarlılığı)
      const belirli = new Set([...o.beklenen.yukumlulukler, ...Object.keys(o.beklenen.kosullu), ...o.beklenen.olmamali]);
      expect(Object.keys(o.beklenen.belirsiz).filter((id) => belirli.has(id))).toEqual([]);
    });
  }
});

function bosFark(): ProfilFarki {
  return { fazla: [], eksik: [], kosullu_fazla: {}, kosullu_eksik: {}, kosullu_alan_farki: {}, olmamali_ihlali: [] };
}

// =====================================================================================================================================
// U2: 100 tekrar birebir aynı çıktı
// =====================================================================================================================================

describe("U2: 100 tekrar birebir", () => {
  const TEKRAR = 100;
  for (const o of PROFIL_ORNEKLERI) {
    test.skipIf(!sematanir(o))(`${o.kimlik}: ${TEKRAR} tekrar derin eşit ve bayt bayt aynı (donmuş girdiyle)`, () => {
      const profil = profilOku(o); // derin donmuş: motor girdiyi değiştirirse TypeError
      const ilk = uyumDegerlendir(DONUK_KATALOG, profil, { simdi: SIMDI });
      const ilkMetin = JSON.stringify(ilk);
      for (let i = 1; i < TEKRAR; i++) {
        const sonraki = uyumDegerlendir(DONUK_KATALOG, profil, { simdi: SIMDI });
        expect(sonraki).toEqual(ilk);
        expect(JSON.stringify(sonraki)).toBe(ilkMetin);
      }
    });
  }

  test("katalog sırası çıktıyı etkilemez (ters sıralı katalog aynı çıktı)", () => {
    const ters: Katalog = { katalog_surumu: KATALOG.katalog_surumu, kurallar: [...KATALOG.kurallar].reverse() };
    for (const o of PROFIL_ORNEKLERI.filter(sematanir)) {
      expect(uyumDegerlendir(ters, profilOku(o), { simdi: SIMDI }), o.kimlik).toEqual(degerlendir(o));
    }
  });

  for (const o of SEMA_ORNEKLERI) {
    test(`${o.kimlik}: sema_tara ${TEKRAR} tekrar derin eşit`, () => {
      const ilk = semaTarat(o);
      for (let i = 1; i < TEKRAR; i++) expect(semaTarat(o)).toEqual(ilk);
    });
  }
});

// =====================================================================================================================================
// U3: hiçbir yanıtta `taslak` durumlu kural yok
// =====================================================================================================================================

describe("U3: taslak kural dönmez", () => {
  for (const o of PROFIL_ORNEKLERI) {
    test.skipIf(!sematanir(o))(`${o.kimlik}: motor çıktısında taslak durumlu ya da taslak kimlikli kural yok`, () => {
      const d = uyumDegerlendir(DONUK_KATALOG, profilOku(o), { simdi: SIMDI, sorular: ["veri_nerede_durabilir"] });
      const donenler = [...d.yukumlulukler, ...d.kosullu];
      expect(donenler.filter((r) => r.durum === "taslak").map((r) => r.kimlik)).toEqual([]);
      expect(donenler.filter((r) => TASLAK_KIMLIKLER.includes(r.kimlik)).map((r) => r.kimlik)).toEqual([]);
      expect((d.veri_yeri?.gerekce ?? []).filter((id) => TASLAK_KIMLIKLER.includes(id))).toEqual([]);
    });

    test.skipIf(!sematanir(o))(`${o.kimlik}: uyum_kontrol yanıtında taslak kural yok (tam kayıt, özet, grup, veri yeri)`, async () => {
      const s = await uyumKontrolZarfi(ARAC_BAGLAMI, { profil: o.profil, sorular: ["veri_nerede_durabilir"], isaretci: false }, KAYNAK).then(sonucuAl);
      const metin = JSON.stringify(s);
      expect(metin).not.toContain('"durum":"taslak"');
      for (const id of TASLAK_KIMLIKLER) expect(metin, `taslak kimlik yanıtta: ${id}`).not.toContain(id);
    });
  }

  test("her `alanlar` süzgeci ve veri yeri sorusuyla da taslak dönmez (gerçek katalog, tüm alanlar × tüm profiller)", () => {
    const alanlar = [...new Set(KATALOG.kurallar.map((k) => k.alan))];
    const bulunan: string[] = [];
    for (const o of PROFIL_ORNEKLERI.filter(sematanir)) {
      for (const alan of alanlar) {
        const d = uyumDegerlendir(DONUK_KATALOG, profilOku(o), { simdi: SIMDI, alanlar: [alan], sorular: ["veri_nerede_durabilir"] });
        for (const r of [...d.yukumlulukler, ...d.kosullu]) if (r.durum === "taslak" || TASLAK_KIMLIKLER.includes(r.kimlik)) bulunan.push(`${o.kimlik}/${alan}: ${r.kimlik}`);
      }
    }
    expect(bulunan).toEqual([]);
  });
});

// =====================================================================================================================================
// U4: dönen her kuralın her dayanağında metin_sha256, dogrulama_tarihi ve resmi_link dolu
// =====================================================================================================================================

const SHA = /^[0-9a-f]{64}$/;
const TARIH = /^\d{4}-\d{2}-\d{2}$/;

/** Kuralın dayanakları + istisna dayanakları. */
const butunDayanaklar = (r: Pick<YukumlulukKaydi, "dayanaklar" | "istisnalar">): Dayanak[] => [...r.dayanaklar, ...r.istisnalar.map((i) => i.dayanak)];
/** Eksik alanların listesi (boşsa dayanak tamdır). */
function dayanakEksikleri(d: Dayanak): string[] {
  const eksik: string[] = [];
  if (d.metin_sha256 === null || !SHA.test(d.metin_sha256)) eksik.push("metin_sha256");
  if (d.dogrulama_tarihi === null || !TARIH.test(d.dogrulama_tarihi)) eksik.push("dogrulama_tarihi");
  const link = dayanakBaglantisi({ tr_uri: d.tr_uri, tertip: d.tertip, resmi_link: d.resmi_link });
  if (link === null || !mevzuatBaglantisiMi(link)) eksik.push("resmi_link");
  return eksik;
}

describe("U4: dayanakta sha, tarih ve resmi_link", () => {
  test("motorun döndürdüğü her kural (15+ profil, yükümlülük ve koşullu) tam dayanaklıdır", () => {
    const sorunlar: string[] = [];
    let kuralSayisi = 0;
    let dayanakSayisi = 0;
    for (const o of PROFIL_ORNEKLERI.filter(sematanir)) {
      const d = degerlendir(o);
      for (const r of [...d.yukumlulukler, ...d.kosullu]) {
        kuralSayisi++;
        expect(r.dayanaklar.length, `${o.kimlik}/${r.kimlik}: dayanak yok`).toBeGreaterThan(0);
        for (const dy of butunDayanaklar(r)) {
          dayanakSayisi++;
          const eksik = dayanakEksikleri(dy);
          if (eksik.length > 0) sorunlar.push(`${o.kimlik}/${r.kimlik} ${dy.tr_uri}: ${eksik.join(",")}`);
        }
      }
    }
    RAPOR.sayilar["u4_kontrol_edilen_kural"] = kuralSayisi;
    RAPOR.sayilar["u4_kontrol_edilen_dayanak"] = dayanakSayisi;
    expect(kuralSayisi).toBeGreaterThan(0);
    expect(sorunlar).toEqual([]);
  });

  test("katalogdaki dönebilir (taslak olmayan) her kural tam dayanaklıdır", () => {
    const sorunlar: string[] = [];
    for (const k of KATALOG.kurallar.filter((r) => r.durum !== "taslak")) {
      for (const dy of butunDayanaklar({ dayanaklar: k.dayanaklar, istisnalar: k.istisnalar ?? [] })) {
        const eksik = dayanakEksikleri(dy);
        if (eksik.length > 0) sorunlar.push(`${k.kimlik} ${dy.tr_uri}: ${eksik.join(",")}`);
      }
    }
    expect(sorunlar).toEqual([]);
  });

  for (const o of PROFIL_ORNEKLERI) {
    test.skipIf(!sematanir(o))(`${o.kimlik}: uyum_kontrol yanıtındaki tam kayıtların dayanakları dolu (resmi_link yanıttaki değer)`, async () => {
      const s = await aracYaniti(o);
      const sorunlar: string[] = [];
      for (const r of [...s.yukumlulukler, ...s.kosullu]) {
        for (const dy of [...r.dayanaklar, ...r.istisnalar.map((i) => i.dayanak)]) {
          const eksik: string[] = [];
          if (dy.metin_sha256 === null || !SHA.test(dy.metin_sha256)) eksik.push("metin_sha256");
          if (dy.dogrulama_tarihi === null || !TARIH.test(dy.dogrulama_tarihi)) eksik.push("dogrulama_tarihi");
          if (dy.resmi_link === null || !mevzuatBaglantisiMi(dy.resmi_link)) eksik.push("resmi_link");
          if (eksik.length > 0) sorunlar.push(`${r.kimlik} ${dy.tr_uri}: ${eksik.join(",")}`);
        }
      }
      expect(sorunlar).toEqual([]);
    });
  }
});

// =====================================================================================================================================
// U5: motor ağsız
// =====================================================================================================================================

describe("U5: motor ağsız", () => {
  test("fetch çağrılırsa hata atan sahteyle tüm profiller ve şemalar geçer; fetch hiç çağrılmaz", async () => {
    const cagrilar: unknown[] = [];
    vi.stubGlobal("fetch", (...girdi: unknown[]): never => {
      cagrilar.push(girdi[0]);
      throw new Error("U5: motor ağa çıktı (globalThis.fetch çağrıldı)");
    });
    try {
      for (const o of PROFIL_ORNEKLERI.filter(sematanir)) {
        const d = uyumDegerlendir(DONUK_KATALOG, profilOku(o), { simdi: SIMDI, sorular: ["veri_nerede_durabilir"] });
        expect(d.uyarilar[0], o.kimlik).toBe("hukuki_gorus_degildir");
        await aracYaniti(o); // araç yolu da (işaretçi kapalı)
      }
      for (const o of SEMA_ORNEKLERI) {
        semaTarat(o);
        const zarf = await semaTaraZarfi(ARAC_BAGLAMI, { ...semaGirdisi(o), ...(o.girdi.profil === undefined ? {} : { profil: o.girdi.profil }), isaretci: false }, KAYNAK);
        expect(zarf.sonuclar, o.kimlik).toHaveLength(1);
      }
      expect(cagrilar).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// =====================================================================================================================================
// U6: sema_tara işaretleri ve yanlış pozitif oranı
// =====================================================================================================================================

const isaretBul = (t: SemaTaramasi, yer: string): SemaIsareti | undefined => t.isaretler.find((i) => i.yer === yer);
const yerAdi = (x: string | { yer: string }): string => (typeof x === "string" ? x : x.yer);
const sutunMu = (yer: string): boolean => !yer.startsWith("paket:");

describe("U6: sema_tara", () => {
  describe("zorunlu işaretler (geri çağırma)", () => {
    for (const o of SEMA_ORNEKLERI) {
      test(`${o.kimlik}: her zorunlu işaret var ve beklenen sınıf, güven, özel nitelik, yurt_disi tutar`, () => {
        const t = semaTarat(o);
        const sorunlar: string[] = [];
        for (const b of o.beklenen.isaretler) {
          const i = isaretBul(t, b.yer);
          if (i === undefined) {
            sorunlar.push(`${b.yer}: İŞARET YOK`);
            continue;
          }
          if (b.sinif !== null && i.sinif !== b.sinif) sorunlar.push(`${b.yer}: sinif beklenen=${b.sinif} gercek=${i.sinif}`);
          if (b.ozel_nitelikli !== undefined && i.ozel_nitelikli !== b.ozel_nitelikli) sorunlar.push(`${b.yer}: ozel_nitelikli beklenen=${String(b.ozel_nitelikli)} gercek=${String(i.ozel_nitelikli)}`);
          if (b.guven !== undefined && b.guven !== "herhangi" && i.guven !== b.guven) sorunlar.push(`${b.yer}: guven beklenen=${b.guven} gercek=${i.guven}`);
          if (b.yurt_disi !== undefined && i.yurt_disi !== b.yurt_disi) sorunlar.push(`${b.yer}: yurt_disi beklenen=${String(b.yurt_disi)} gercek=${String(i.yurt_disi)}`);
        }
        if (sorunlar.length > 0) semaKaydi(o.kimlik)["zorunlu_isaret_farklari"] = sorunlar;
        expect(sorunlar).toEqual([]);
      });
    }

    test("zorunlu işaret beklentisi anlamlı: fikstürde zorunlu işaret var", () => {
      expect(SEMA_ORNEKLERI.reduce((t, o) => t + o.beklenen.isaretler.length, 0)).toBeGreaterThan(0);
    });
  });

  describe("yanlış pozitif oranı", () => {
    test("isaretlenmemeli sütunlarda işaretleme oranı < %10 (kabul_edilir sayılmaz; 10 şemanın toplamı)", () => {
      let toplam = 0;
      let isaretlenen = 0;
      const ayrinti: Record<string, { sutun: number; isaretlenen: string[] }> = {};
      for (const o of SEMA_ORNEKLERI) {
        const t = semaTarat(o);
        const sutunlar = o.beklenen.isaretlenmemeli.map(yerAdi).filter(sutunMu);
        const yanlis = sutunlar.filter((yer) => isaretBul(t, yer) !== undefined);
        toplam += sutunlar.length;
        isaretlenen += yanlis.length;
        ayrinti[o.kimlik] = { sutun: sutunlar.length, isaretlenen: yanlis };
        if (yanlis.length > 0) semaKaydi(o.kimlik)["yanlis_pozitifler"] = yanlis.map((yer) => `${yer} → ${isaretBul(t, yer)!.sinif}/${isaretBul(t, yer)!.guven}`);
      }
      const oran = isaretlenen / toplam;
      RAPOR.sayilar["u6_isaretlenmemeli_sutun"] = toplam;
      RAPOR.sayilar["u6_yanlis_pozitif_sutun"] = isaretlenen;
      RAPOR.sema["_yanlis_pozitif_orani"] = { toplam, isaretlenen, oran, esik: SEMA_FIKSTURU.yanlis_pozitif_orani_esigi, ayrinti };
      expect(toplam).toBeGreaterThan(0);
      expect(oran, `yanlış pozitif ${isaretlenen}/${toplam} = ${oran.toFixed(4)}`).toBeLessThan(SEMA_FIKSTURU.yanlis_pozitif_orani_esigi);
    });

    test("(ek) isaretlenmemeli paketler işaretlenmez", () => {
      const yanlis: string[] = [];
      for (const o of SEMA_ORNEKLERI) {
        const t = semaTarat(o);
        for (const yer of o.beklenen.isaretlenmemeli.map(yerAdi).filter((y) => !sutunMu(y))) if (isaretBul(t, yer) !== undefined) yanlis.push(`${o.kimlik}: ${yer}`);
      }
      expect(yanlis).toEqual([]);
    });
  });

  describe("(ek) beklenen ayrıntılar: kabul_edilir sınıfı, yasak yerler, tek işaret, taranan sayılar, profil katkısı", () => {
    for (const o of SEMA_ORNEKLERI) {
      test(`${o.kimlik}: kabul_edilir sınıf koşulu, yasak yerler, her yer bir kez`, () => {
        const t = semaTarat(o);
        const sorunlar: string[] = [];
        for (const k of o.beklenen.kabul_edilir) {
          const i = isaretBul(t, k.yer);
          if (i !== undefined && k.sinif_eger_isaretlenirse !== undefined && !([] as string[]).concat(k.sinif_eger_isaretlenirse).includes(i.sinif ?? "")) sorunlar.push(`kabul_edilir ${k.yer}: sinif beklenen=${([] as string[]).concat(k.sinif_eger_isaretlenirse).join("|")} gercek=${i.sinif}`);
        }
        for (const yer of o.beklenen.yasak_yerler ?? []) if (isaretBul(t, yer) !== undefined) sorunlar.push(`yasak yer işaretlendi: ${yer}`);
        if (o.beklenen.her_yer_bir_kez === true) {
          // (yer, sınıf) çifti bir kez: tarayıcı bilinçli çok sınıflıdır (aynı yer iki ayrı sınıfla işaretlenebilir; ör. iletisim + cocuk); aynı sınıfla iki kez işaretlemek hatadır (task-9-kararlar.md, şema s04)
          const sayac = new Map<string, number>();
          for (const i of t.isaretler) sayac.set(`${i.yer} [${i.sinif ?? ""}]`, (sayac.get(`${i.yer} [${i.sinif ?? ""}]`) ?? 0) + 1);
          for (const [yer, n] of sayac) if (n > 1) sorunlar.push(`(yer, sınıf) ${n} kez işaretlendi: ${yer}`);
        }
        if (sorunlar.length > 0) semaKaydi(o.kimlik)["ayrinti_farklari"] = sorunlar;
        expect(sorunlar).toEqual([]);
      });

      test(`${o.kimlik}: sema_taranan tablo/sütun sayıları ve profil katkısı`, () => {
        const t = semaTarat(o);
        const sorunlar: string[] = [];
        if (o.beklenen.sema_taranan !== undefined) {
          if (t.taranan.tablo !== o.beklenen.sema_taranan.tablo) sorunlar.push(`taranan.tablo beklenen=${o.beklenen.sema_taranan.tablo} gercek=${t.taranan.tablo}`);
          if (t.taranan.sutun !== o.beklenen.sema_taranan.sutun) sorunlar.push(`taranan.sutun beklenen=${o.beklenen.sema_taranan.sutun} gercek=${t.taranan.sutun}`);
        }
        const katki = t.profil_katkisi as Record<string, unknown>;
        for (const k of o.beklenen.profil_katkisi ?? []) if (katki[k.alan] !== k.deger) sorunlar.push(`profil_katkisi.${k.alan} beklenen=${JSON.stringify(k.deger)} gercek=${JSON.stringify(katki[k.alan])}`);
        for (const k of o.beklenen.yasak_profil_katkisi ?? []) if (katki[k.alan] === k.deger) sorunlar.push(`yasak profil_katkisi üretildi: ${k.alan}=${JSON.stringify(k.deger)}`);
        if (sorunlar.length > 0) semaKaydi(o.kimlik)["sayi_ve_katki_farklari"] = sorunlar;
        expect(sorunlar).toEqual([]);
      });
    }
  });

  describe("(ek) araç yolu: verilen profille birleşim ve motor alt kümesi", () => {
    for (const o of SEMA_ORNEKLERI.filter((x) => x.beklenen.motor !== undefined || x.beklenen.profil_katkisi_ayrintili !== undefined)) {
      test(`${o.kimlik}: profil katkısı ayrıntısı ve motor yükümlülük/koşullu alt kümesi`, async () => {
        const verilen = o.beklenen.motor?.profil ?? o.girdi.profil;
        const zarf = await semaTaraZarfi(ARAC_BAGLAMI, { ...semaGirdisi(o), ...(verilen === undefined ? {} : { profil: verilen }), isaretci: false }, KAYNAK);
        const s = sonucuAl(zarf);
        const sorunlar: string[] = [];
        for (const b of o.beklenen.profil_katkisi_ayrintili ?? []) {
          const k = (s.profil_katkisi ?? []).find((x) => x.alan === b.alan);
          if (k === undefined) {
            sorunlar.push(`profil_katkisi.${b.alan}: KATKI YOK`);
            continue;
          }
          if (k.deger !== b.deger) sorunlar.push(`${b.alan}.deger beklenen=${JSON.stringify(b.deger)} gercek=${JSON.stringify(k.deger)}`);
          if (k.verilen !== b.verilen) sorunlar.push(`${b.alan}.verilen beklenen=${JSON.stringify(b.verilen)} gercek=${JSON.stringify(k.verilen)}`);
          if (k.uygulandi !== b.uygulandi) sorunlar.push(`${b.alan}.uygulandi beklenen=${String(b.uygulandi)} gercek=${String(k.uygulandi)}`);
          if (k.celisiyor !== b.celisiyor) sorunlar.push(`${b.alan}.celisiyor beklenen=${String(b.celisiyor)} gercek=${String(k.celisiyor)}`);
          if (k.kaynak_sayisi < b.kaynak_sayisi_en_az) sorunlar.push(`${b.alan}.kaynak_sayisi beklenen>=${b.kaynak_sayisi_en_az} gercek=${k.kaynak_sayisi}`);
        }
        const m = o.beklenen.motor;
        if (m !== undefined) {
          // Yanıt boyut bütçesi tam listeyi kırpabilir; bu yüzden birleşik profil yanıttan alınır ve motor tam listeyle yeniden çalıştırılır.
          const d = uyumDegerlendir(DONUK_KATALOG, ProjeProfili.parse(s.profil), { simdi: SIMDI });
          const yuk = new Set(d.yukumlulukler.map((r) => r.kimlik));
          for (const id of m.yukumlulukler_icerir ?? []) if (!yuk.has(id)) sorunlar.push(`motor: yükümlülük eksik ${id} (gercek=${hukum(d, id)})`);
          for (const id of m.yukumlulukler_icermemeli ?? []) if (yuk.has(id)) sorunlar.push(`motor: yükümlülük olmamalıydı ${id}`);
          for (const [id, alanlar] of Object.entries(m.kosullu_icerir ?? {})) {
            const k = d.kosullu.find((r) => r.kimlik === id);
            if (k === undefined) sorunlar.push(`motor: koşullu eksik ${id} (gercek=${hukum(d, id)})`);
            else if (sirali(k.netlestiren_alanlar).join() !== sirali(alanlar).join()) sorunlar.push(`motor: koşullu ${id} alanlar beklenen=${sirali(alanlar).join()} gercek=${sirali(k.netlestiren_alanlar).join()}`);
          }
        }
        // belirsiz şema girdilerinin gerçek çıktısı (iddia yok): fark dosyasına
        semaKaydi(o.kimlik)["arac_yolu"] = { uyarilar: zarf.uyari, profil: s.profil, profil_katkisi: s.profil_katkisi };
        if (sorunlar.length > 0) semaKaydi(o.kimlik)["arac_yolu_farklari"] = sorunlar;
        expect(sorunlar).toEqual([]);
      });
    }

    test("belirsiz şema girdilerinin gerçek çıktısı toplanır (iddia yok)", () => {
      for (const o of SEMA_ORNEKLERI) {
        const t = semaTarat(o);
        semaKaydi(o.kimlik)["belirsiz_beklenti"] = o.beklenen.belirsiz ?? null;
        semaKaydi(o.kimlik)["gercek"] = {
          taranan: t.taranan,
          uyarilar: t.uyarilar,
          profil_katkisi: t.profil_katkisi,
          isaretler: t.isaretler.length,
          paket_isaretleri: t.isaretler.filter((i) => !sutunMu(i.yer)).map((i) => `${i.yer}:${i.sinif}:yurt_disi=${String(i.yurt_disi)}${i.dogrulanmadi === true ? ":dogrulanmadi" : ""}`),
          cocuk_isaretleri: t.isaretler.filter((i) => i.sinif === "cocuk").map((i) => i.yer),
        };
        const kabul: Record<string, string> = {};
        for (const k of o.beklenen.kabul_edilir) {
          const i = isaretBul(t, k.yer);
          kabul[k.yer] = i === undefined ? "isaretlenmedi" : `${i.sinif}/${i.guven}`;
        }
        semaKaydi(o.kimlik)["kabul_edilir_gercek"] = kabul;
      }
      expect(Object.keys(RAPOR.sema).length).toBeGreaterThan(0);
    });
  });
});

// =====================================================================================================================================
// Yer: kural metni uzayınca örnek profillerde tam kayıt düşmez (kit planı, Görev 3d)
// =====================================================================================================================================

describe("yer: örnek profillerde tam kayıt sayısı azalmaz", () => {
  // [varsayılan, isaretci: false, veri yeri sorusu]. Yanıt YANIT_BAYT_HEDEFI ile sınırlıdır; sığmayan kuralın yalnız başlığı döner ve ajan yükümlülüğün metnini görmez.
  // Sığmayan uzun kural atlanıp sonraki yazıldığı için yanıt hedefe yakın dolar: kısa bir not bile bir kaydı düşürebilir. Sayı azalırsa önce metin kısalır; yine sığmıyorsa sayı nedeniyle birlikte değişir.
  // Artarsa tablo güncellenir.
  // 28. tur: sekiz yeni kural (pazaryeri, abonelik, ödeme, MASAK) dönen her profile kural başına ≈ 430 bayt özet ekler; başlıklar ve kimlikler kısaltıldı, yine sığmayan kayıtların sayısı aşağıda değişti.
  // Onayı düşen kural bu sayıları değiştirir (on bir kural inceleme beklerken p01 [2, 3, 2], p07 [1, 1, 1], p18 [1, 1, 0] idi). Ölçüldü: pay durumundur, metnin uzaması hiçbir kaydı düşürmedi.
  const EN_AZ: Record<string, readonly [number, number, number]> = {
    "p01-yerel-magaza-tr": [3, 2, 2], // ilk ikisi yer değiştirebilir: öncelikli `kvkk.imha.sebeplerin_ortadan_kalkmasi` (3,9 KB) sığar ya da sığmaz, kısa kurallar buna göre yer bulur
    "p02-magaza-yurtdisi-standart-sozlesme": [2, 2, 1],
    "p03-b2c-pazaryeri": [1, 1, 0], // 28. tur: [1, 1, 1] idi
    "p04-b2b-tedarik-platformu": [1, 1, 1], // 28. tur: [2, 1, 1] idi
    "p05-saglik-randevu-yurtdisi-acik-riza": [3, 4, 3],
    "p06-grup-ik-platformu-bcr": [2, 2, 4],
    "p07-mobil-oyun-taahhutname": [1, 2, 1], // 28. tur: [2, 2, 1] idi
    "p08-sosyal-forum-push-log-yok": [2, 2, 2],
    "p09-wifi-hotspot-operatoru": [2, 2, 2],
    "p10-prototip-kisisel-veri-bilinmiyor": [3, 3, 4], // 4'tü: yer açılınca öncelikli `kvkk.ilgili_kisi.haklar` (6,6 KB) sığdı, arkasındaki iki kısa kural alan grubuna indi
    "p11-kurumsal-saas-yurtdisi-bilinmiyor": [3, 3, 3],
    "p12-yazilim-ajansi-rol-ozel-kamu-bilinmiyor": [4, 4, 3],
    "p13-kamu-yazilim-tedarikcisi-isleyen": [3, 3, 2],
    "p14-kamu-vatandas-portali-sorumlu": [2, 2, 4],
    "p15-anonim-acik-veri-api": [3, 3, 3],
    "p16-banka-mobil-sube": [2, 2, 1], // 28. tur: [3, 3, 2] idi
    "p17-banka-hizmet-saglayicisi-isleyen": [2, 2, 2],
    "p18-odeme-ve-e-para-kurulusu": [1, 1, 1], // 28. tur: [2, 2, 2] idi
    "p19-psp-kullanan-fintech": [2, 2, 2],
    "p20-kritik-altyapi-yazilim-tedarikcisi": [4, 4, 3],
  };
  const KIPLER: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ["varsayılan", {}],
    ["isaretci: false", { isaretci: false }],
    ["veri yeri", { isaretci: false, sorular: ["veri_nerede_durabilir"] }],
  ];

  test("tablo 20 örnek profilin hepsini sayar", () => {
    expect(Object.keys(EN_AZ).sort()).toEqual(PROFIL_ORNEKLERI.map((o) => o.kimlik).sort());
  });

  test.each(PROFIL_ORNEKLERI.map((o) => [o.kimlik, o] as const))("%s", async (kimlik, o) => {
    for (const [i, [kip, ek]] of KIPLER.entries()) {
      const zarf = await uyumKontrolZarfi(ARAC_BAGLAMI, { profil: o.profil, ...ek }, KAYNAK);
      const s = sonucuAl(zarf);
      expect(Buffer.byteLength(JSON.stringify(zarf), "utf8"), `${kip}: yanıt baytı`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(s.yukumlulukler.length + s.kosullu.length, `${kip}: tam kayıt`).toBeGreaterThanOrEqual(EN_AZ[kimlik]![i]!);
    }
  });
});
