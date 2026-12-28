// D1 OKUNAN SATIR kotası (son inceleme R1 I-1): src/arsiv/okuma-kotasi.ts ve onu kullanan büyük okumalar (FTS, soğuk künye penceresi), workerd'de gerçek yerel D1 üzerinde.
//
// Karar (denetçi): akış kalemi `d1_okunan_satir` (aylık, tavan 20 milyar); büyük okumadan önce `kotaAyir(tahmin)`, sonra `meta.rows_read` ile fark `kotaEkle`/iade; dolu → arşiv alt sorgusu ATLANIR
// (`arsiv_kolu_atlandi/okuma_kotasi`), canlı kaynak etkilenmez. Sorgu metni günlüğe yazılmaz.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ARSIV_KOLU_UYARILARI, SOGUK_KUNYE_AZAMI, arsivAra, terimKesmeNotu } from "../../src/arsiv/ara";
import { arsivdenKararGetir, OKUMA_KOTASI_NOTU, OKUMA_PAYI_NOTU } from "../../src/arsiv/karar-kolu";
import { donemBasi, kotaAyir } from "../../src/arsiv/kota";
import { arsivdenKararKunyesi } from "../../src/arsiv/kunye-kolu";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { OKUMA_KOTASI_UYARISI, OkumaKotasiDolu, okumaKotasiyla } from "../../src/arsiv/okuma-kotasi";
import { arsivSagligiOku, saglikSayimlariniBosalt } from "../../src/arsiv/saglik";
import { daireNormal, sogukSorguKur } from "../../src/arsiv/soguk";
import {
  D1_OKUMA_TAHMINI_FTS,
  D1_OKUMA_TAHMINI_SOGUK_DAIRE,
  D1_OKUMA_TAHMINI_SOGUK_KUCUK,
  D1_OKUMA_TAHMINI_NUMARA,
  D1_OKUMA_TAVANI_AYLIK,
  type SogukKunye,
} from "../../src/arsiv/tipler";
import type { Env } from "../../src/env";
import { vektorle } from "../../src/arsiv/vektor";
import { DB, SAAT, kanun, karar, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const DONEM = donemBasi("d1_okunan_satir", SAAT); // 2027-01-18

let ab: SahteBaglam;
beforeEach(async () => {
  saglikSayimlariniBosalt();
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  ab = sahteBaglam();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function sayac(): Promise<{ donem_bas: string; kullanilan: number } | null> {
  return DB.prepare("SELECT donem_bas, kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first();
}
const kullanilan = async (): Promise<number> => (await sayac())?.kullanilan ?? 0;
/** Sayacı bu dönemde tavana kadar doldurur. */
async function sayaciDoldur(kalan = 0): Promise<void> {
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(DONEM, D1_OKUMA_TAVANI_AYLIK - kalan).run();
}

/** `ab.env`in yalnız verilen bağlamalarını değiştiren yeni bir ortam. */
function envKur(degisen: Partial<Record<keyof Env, unknown>>): Env {
  return Object.create(env, Object.fromEntries(Object.entries(degisen).map(([ad, deger]) => [ad, { value: deger, enumerable: true }]))) as Env;
}

/** Her `prepare` çağrısında SQL'i kaydeden, gerçek D1'e giden sarmalayıcı. */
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

const ftsSorgulari = (sorgular: string[]): string[] => sorgular.filter((s) => s.includes("parca_fts"));

// --- yardımcı ---------------------------------------------------------------------------------------------------

describe("okumaKotasiyla", () => {
  const okuma = (rows_read: unknown) => async () => ({ meta: { rows_read }, sonuc: "tamam" });

  test("tahmin_ayrilir_sorgu_calisir_gercek_rows_read_ile_uzlastirilir_fazla_ayrilan_iade_edilir", async () => {
    let ayrilanAnda = -1;
    const s = await okumaKotasiyla(ab, 150_000, async () => {
      ayrilanAnda = await kullanilan(); // sorgu çalışırken tahmin zaten ayrılmıştır (ön ayırma, tavan kapısı)
      return { meta: { rows_read: 2_000 }, sonuc: "tamam" };
    });
    expect(s.sonuc).toBe("tamam"); // sonuç olduğu gibi döner
    expect(ayrilanAnda).toBe(150_000);
    expect(await sayac()).toEqual({ donem_bas: DONEM, kullanilan: 2_000 }); // gerçek harcama: 150 000 − 148 000 iade
  });

  test("gercek_tahmini_asarsa_fark_tavana_bakmadan_eklenir", async () => {
    await okumaKotasiyla(ab, 1_000, okuma(5_000));
    expect(await kullanilan()).toBe(5_000);
    // Tavana TAM yakın sayaç: ayırma (1 000) geçer, gerçek (3 000) tavanı AŞAR (yapılmış okuma geri alınamaz); sonraki ayırma reddedilir.
    await sayaciDoldur(1_000);
    await okumaKotasiyla(ab, 1_000, okuma(3_000));
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK + 2_000);
    expect(await kotaAyir(DB, "d1_okunan_satir", 1, SAAT)).toBe(false);
  });

  test("gercek_tahmine_esitse_sayac_degismez", async () => {
    await okumaKotasiyla(ab, 700, okuma(700));
    expect(await kullanilan()).toBe(700);
  });

  test("sayac_dolunca_OkumaKotasiDolu_firlatir_sorgu_CALISMAZ_sayac_degismez", async () => {
    await sayaciDoldur(99);
    const calisti = vi.fn(okuma(1));
    await expect(okumaKotasiyla(ab, 100, calisti)).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(calisti).not.toHaveBeenCalled();
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK - 99);
    // Kalan tahmini karşılıyorsa çalışır.
    await expect(okumaKotasiyla(ab, 99, okuma(10))).resolves.toBeDefined();
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK - 99 + 10);
  });

  test("olculemeyen_rows_read_tahmini_oldugu_gibi_birakir_tavan_asilmaz", async () => {
    for (const r of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -5, 1.5, "12"]) {
      await DB.prepare("DELETE FROM kota").run();
      await okumaKotasiyla(ab, 400, okuma(r));
      expect(await kullanilan(), String(r)).toBe(400); // ölçülemeyen okuma "0" sayılmaz: tahmin (temkinli yön) kalır
    }
    await DB.prepare("DELETE FROM kota").run();
    await okumaKotasiyla(ab, 400, async () => ({ sonuc: "meta yok" }));
    expect(await kullanilan()).toBe(400);
  });

  test("sorgu_hata_verirse_hata_yayilir_tahmin_iade_edilmez_temkinli", async () => {
    await expect(
      okumaKotasiyla(ab, 250, async () => {
        throw new Error("sahte_d1_hatasi");
      }),
    ).rejects.toThrow("sahte_d1_hatasi");
    expect(await kullanilan()).toBe(250);
  });

  test("ayirma_sirasinda_D1_hatasi_yayilir_OkumaKotasiDolu_degildir", async () => {
    const bozuk = { ...ab, env: envKur({ ARSIV_SICAK: { batch: () => Promise.reject(new Error("sahte_d1_hatasi")), prepare: () => ({ bind: () => ({}) }) } }) };
    const calisti = vi.fn(okuma(1));
    const hata = await okumaKotasiyla(bozuk, 100, calisti).catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(Error);
    expect(hata).not.toBeInstanceOf(OkumaKotasiDolu);
    expect(calisti).not.toHaveBeenCalled();
  });

  test("donem_degisirse_eski_donemin_ayirmasi_yeni_donemden_dusulmez_gercek_yeni_doneme_yazilir", async () => {
    // Ayırma 2027-01-20'de (dönem 01-18); sorgu sırasında saat 02-19'a geçer (dönem 02-18): okumalar yeni dönemde yapılmıştır.
    let t = SAAT;
    const abKayan = sahteBaglam({ saat: () => t });
    await okumaKotasiyla(abKayan, 150_000, async () => {
      t = new Date("2027-02-19T00:00:00.000Z");
      return { meta: { rows_read: 3_000 } };
    });
    expect(await sayac()).toEqual({ donem_bas: "2027-02-18T00:00:00.000Z", kullanilan: 3_000 });
  });

  test("uzlastirma_basarisiz_olsa_da_sorgu_sonucu_doner_ve_gunluge_yalniz_sayi_yazilir", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void satirlar.push(String(s)));
    // İlk `batch` (ayırma) geçer; sonrası (uzlaştırma) düşer.
    let batchSayisi = 0;
    const gercek = DB;
    const db = new Proxy(gercek, {
      get(hedef, ad) {
        if (ad === "batch")
          return (d: D1PreparedStatement[]) => {
            batchSayisi++;
            return batchSayisi === 1 ? hedef.batch(d) : Promise.reject(new Error("sahte_d1_hatasi"));
          };
        if (ad === "prepare" && batchSayisi >= 1)
          return () => {
            throw new Error("sahte_d1_hatasi");
          };
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const abBozuk = { ...ab, env: envKur({ ARSIV_SICAK: db }) };
    const s = await okumaKotasiyla(abBozuk, 10, okuma(50_000)); // fark > 0: kotaEkle düşer
    expect(s.sonuc).toBe("tamam");
    const gunluk = satirlar.map((x) => JSON.parse(x) as Record<string, unknown>).find((x) => x.olay === "okuma_kotasi_uzlastirma_hatasi");
    expect(gunluk).toMatchObject({ olay: "okuma_kotasi_uzlastirma_hatasi", tahmin: 10, gercek: 50_000 });
    expect(JSON.stringify(gunluk)).not.toMatch(/sahte_d1_hatasi/); // hata iletisi yazılmaz
  });

  test("gecersiz_tahmin_RangeError_sorgu_calismaz", async () => {
    const calisti = vi.fn(okuma(1));
    for (const t of [-1, 1.5, Number.NaN, 2 ** 53]) await expect(okumaKotasiyla(ab, t, calisti), String(t)).rejects.toThrow(RangeError);
    expect(calisti).not.toHaveBeenCalled();
  });
});

// --- FTS ------------------------------------------------------------------------------------------------------------

describe("arsivAra: FTS okuma kotası", () => {
  async function belgeleriYaz(): Promise<void> {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), "Davacı kira bedelinin tespitini istemiştir. Mahkeme kira bedelinin tespitine karar vermiştir.");
    await yazBelge(ab, karar({ kimlik: "yargitay:2", esas_no: "2020/102", karar_no: "2021/202" }), "Davacı haksız fiil nedeniyle manevi tazminat istemiştir.");
  }

  test("her_FTS_sorgusu_gercek_rows_read_kadar_sayaca_yazilir_tahmin_artik_kalmaz", async () => {
    await belgeleriYaz();
    expect(await kullanilan()).toBe(0); // belge yazımı okuma sayacına dokunmaz
    const s = await arsivAra(ab, { metin: "kira bedeli" });
    expect(s.isabetler.length).toBeGreaterThan(0);
    expect(s.uyarilar).toEqual([]);
    const harcanan = await kullanilan();
    expect(harcanan).toBeGreaterThan(0);
    expect(harcanan).toBeLessThan(D1_OKUMA_TAHMINI_FTS); // tahmin gerçekle uzlaştırıldı: küçük derlemde birkaç yüz satır
    // İkinci sorgu da ekler (toplam artar).
    await arsivAra(ab, { metin: "tazminat" });
    expect(await kullanilan()).toBeGreaterThan(harcanan);
    expect(await sayac()).toMatchObject({ donem_bas: DONEM });
  });

  test("tur_filtreli_FTS_de_ayni_sayaca_yazilir", async () => {
    await belgeleriYaz();
    await arsivAra(ab, { metin: "kira bedeli", tur: "karar" });
    expect(await kullanilan()).toBeGreaterThan(0);
  });

  test("sayac_doluysa_FTS_calismaz_arsiv_kolu_atlandi_okuma_kotasi_baska_kollar_calisir", async () => {
    await belgeleriYaz();
    // Belgeler vektörlenmiş: anlam kolu çalışabilir durumda (FTS atlansa da arşiv kolu tümden ölmez).
    for (const { kimlik } of (await DB.prepare("SELECT kimlik FROM belge").all<{ kimlik: string }>()).results) expect(await vektorle(ab, kimlik)).toBe("tamam");
    await sayaciDoldur(0);
    const { db, sorgular } = izle(DB);
    ab.env = envKur({ ARSIV_SICAK: db });

    const s = await arsivAra(ab, { metin: "kira bedelinin tespiti istemi" });
    expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]); // atlandı (bilgi), hata DEĞİL
    expect(s.uyarilar.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(false);
    expect(ftsSorgulari(sorgular)).toEqual([]); // FTS sorgusu hiç gönderilmedi
    expect(s.isabetler.length).toBeGreaterThan(0); // anlam kolu hâlâ sonuç verir
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK); // reddedilen ayırma hiçbir şey eklemez
  });

  // Son inceleme 1 M-2: 12 terim tavanı notu «ilk 12 terimiyle yapıldı» der; kelime araması hiç bitmediyse bu doğru değildir.
  test("terim kesme notu yalnız kelime araması YAPILDIYSA yazılır: kota doluyken ve FTS düşünce yazılmaz", async () => {
    await belgeleriYaz();
    const uzun = "kira bedelinin tespiti istemi hakkında kiracı itirazı üzerine mahkeme kararı verilmesi gereken somut uyuşmazlık kapsamında değerlendirme";
    const { kesilen } = ftsSorgusu(uzun);
    expect(kesilen).toBeGreaterThan(0);
    expect((await arsivAra(ab, { metin: uzun })).notlar).toEqual([terimKesmeNotu(kesilen)]);

    const bozukD1 = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (sql: string) => {
            if (sql.includes("parca_fts")) throw new Error("D1_ERROR");
            return hedef.prepare(sql);
          };
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const saglam = ab.env;
    ab.env = envKur({ ARSIV_SICAK: bozukD1 });
    const dusen = await arsivAra(ab, { metin: uzun });
    expect(dusen.uyarilar).toContain("arsiv_kolu_hata/fts");
    expect(dusen.notlar).toBeUndefined();

    ab.env = saglam;
    await sayaciDoldur(0);
    const dolu = await arsivAra(ab, { metin: uzun });
    expect(dolu.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]);
    expect(dolu.notlar).toBeUndefined();
  });

  test("uyari_kapali_kumededir_atlandi_oneklidir_ve_gunluge_uyari_adi_yazilir", async () => {
    expect(ARSIV_KOLU_UYARILARI).toContain("arsiv_kolu_atlandi/okuma_kotasi");
    await belgeleriYaz();
    await sayaciDoldur(0);
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((x: unknown) => void satirlar.push(String(x)));
    const metin = "kira bedelinin tespiti ÇOK-ÖZEL-SORGU-IBARESI";
    const s = await arsivAra(ab, { metin });
    expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]);
    const hepsi = satirlar.join("\n");
    expect(hepsi).toContain('"uyari":"arsiv_kolu_atlandi/okuma_kotasi"');
    expect(hepsi).not.toContain("ÇOK-ÖZEL-SORGU-IBARESI"); // sorgu metni günlüğe yazılmaz
  });

  test("atif_anahtar_aramasi_ve_kanun_numarasi_okuma_kotasina_takilmaz", async () => {
    // Anahtar aramaları (kanun/madde çifti) tek dizin aramasıdır: kota dolu olsa da çalışır.
    await yazBelge(ab, kanun("6098"), "TÜRK BORÇLAR KANUNU\nMADDE 48 – Başka bir hüküm.\nMADDE 49 – Kusurlu fiille zarar veren zararı giderir.");
    await sayaciDoldur(0);
    const s = await arsivAra(ab, { metin: "6098 m.49" });
    expect(s.isabetler.map((i) => i.belge_kimlik)).toContain("tr://kanun/6098"); // atıf anahtar araması çalıştı
    expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]); // yalnız FTS alt sorgusu atlandı
  });
});

// --- N-1: bütçe zaman aşımında mutabakat ---------------------------------------------------------------------------

/** FTS sorgusunun sonucu `ms` geç döner (gerçek D1'den); diğer her sorgu doğrudan gider. */
function gecikenFts(gercek: D1Database, ms: number): D1Database {
  return new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare")
        return (sql: string) => {
          if (!sql.includes("parca_fts MATCH")) return hedef.prepare(sql);
          return { bind: (...b: unknown[]) => ({ all: () => new Promise((coz) => setTimeout(coz, ms)).then(() => hedef.prepare(sql).bind(...b).all()) }) };
        };
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
}

describe("N-1: bütçeyi aşıp terk edilen sorgunun okuma kotası mutabakatı", () => {
  test("terk_edilen_FTS_arkaPlana_verilir_ve_bitince_tahmin_gercek_rows_read_ile_uzlasir", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), "Davacı kira bedelinin tespitini istemiştir.");
    const yasatilan: Promise<unknown>[] = [];
    ab.arkaPlan = (is) => void yasatilan.push(is);
    ab.env = envKur({ ARSIV_SICAK: gecikenFts(DB, 400) });
    const s = await arsivAra(ab, { metin: "kira bedeli" }, 100);
    expect(s.uyarilar).toContain("arsiv_kolu_hata/fts_zaman_asimi");
    expect(await kullanilan()).toBe(D1_OKUMA_TAHMINI_FTS); // sorgu henüz sürüyor: ön ayırma duruyor
    expect(yasatilan).toHaveLength(1); // üretimde ctx.waitUntil: yanıttan sonra da uzlaştırma tamamlanır
    await Promise.all(yasatilan);
    expect(await kullanilan()).toBeGreaterThan(0);
    expect(await kullanilan()).toBeLessThan(D1_OKUMA_TAHMINI_FTS);
  });

  test("terk_edilen_is_sonradan_hata_verirse_arkaPlan_sozu_reddedilmez_ve_tahmin_kalir; arkaPlan_firlatirsa_arama_dusmez", async () => {
    const yasatilan: Promise<unknown>[] = [];
    ab.arkaPlan = (is) => void yasatilan.push(is);
    const hataliGec = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare")
          return (sql: string) =>
            sql.includes("parca_fts MATCH") ? { bind: () => ({ all: () => new Promise((_, red) => setTimeout(() => red(new Error("gec_hata")), 300)) }) } : hedef.prepare(sql);
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    ab.env = envKur({ ARSIV_SICAK: hataliGec });
    await arsivAra(ab, { metin: "kira bedeli" }, 50);
    await expect(Promise.all(yasatilan)).resolves.toBeDefined();
    expect(await kullanilan()).toBe(D1_OKUMA_TAHMINI_FTS);
    ab.arkaPlan = () => {
      throw new Error("waitUntil_yok");
    };
    await expect(arsivAra(ab, { metin: "kira bedeli" }, 50)).resolves.toMatchObject({ uyarilar: expect.arrayContaining(["arsiv_kolu_hata/fts_zaman_asimi"]) });
    await new Promise((coz) => setTimeout(coz, 400));
  });

  test("ayirma_surerken_terk_edilen_is_de_kayitlidir: kayıt ayırmadan ÖNCE yapılır (arsivAra dışındaki yarışlar da korunur)", async () => {
    const yasatilan: Promise<unknown>[] = [];
    ab.arkaPlan = (is) => void yasatilan.push(is);
    const soz = okumaKotasiyla(ab, 1000, async () => ({ meta: { rows_read: 7000 } }));
    expect(yasatilan).toHaveLength(1); // eşzamanlı: henüz hiçbir D1 yanıtı gelmedi
    void soz; // çağıran beklemeden bıraktı
    await Promise.all(yasatilan);
    expect(await kullanilan()).toBe(7000); // tahminden FAZLA okuma da sayaca girdi
  });

  test("kaynak_saglik_sayimi_zaman_asiminda_terk_edilirse_gercek_okuma_yine_sayaca_girer", async () => {
    const yasatilan: Promise<unknown>[] = [];
    ab.arkaPlan = (is) => void yasatilan.push(is);
    ab.env = envKur({
      ARSIV_SICAK: new Proxy(DB, {
        get(hedef, ad) {
          if (ad === "prepare")
            return (sql: string) =>
              sql.includes("COUNT(*) FROM parca)")
                ? { all: () => new Promise((coz) => setTimeout(() => coz({ results: [{ n: 1 }], meta: { rows_read: 900_000 } }), 400)) }
                : hedef.prepare(sql);
          const v = Reflect.get(hedef, ad, hedef);
          return typeof v === "function" ? v.bind(hedef) : v;
        },
      }),
    });
    await arsivSagligiOku(ab, 100);
    expect(yasatilan).toHaveLength(1);
    await Promise.all(yasatilan);
    expect(await kullanilan()).toBe(900_000);
  });
});

// --- soğuk künye penceresi ----------------------------------------------------------------------------------------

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

describe("soğuk künye: TÜM sorgu biçimleri okuma kotasına bağlı (R1 I-1 + SEC-2)", () => {
  const NUMARA = { esas_no: "2023/101" } as const;
  const DAIRE_TARIH = { daire: "3. H.D.", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" } as const;
  const NOKTA = { daire: "3. H.D.", esas_no: "2023/101" } as const;
  const SADECE_TARIH = { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" } as const;
  const KAYNAK_TARIH = { source: "yargitay", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" } as const;
  const SADECE_DAIRE = { daire: "3. H.D." } as const;

  test("sogukSorguKur_okuma_tahmini_her_biçimde_vardir_dizin_onekini_asan_suzgec_buyuk_tahmin_alir", () => {
    const t = (f: Parameters<typeof sogukSorguKur>[0]): number | undefined => sogukSorguKur(f, 5)?.okumaTahmini;
    // Dairesiz numara (bütün daire adları): nokta aramasından büyük, daire taramasından küçük.
    expect(t(NUMARA)).toBe(D1_OKUMA_TAHMINI_NUMARA);
    expect(t({ karar_no: "2024/1", tarih_bas: "2024-01-01", tarih_bit: "2024-01-31" })).toBe(D1_OKUMA_TAHMINI_NUMARA);
    expect(t({ daire: "HGK", esas_no: "2017/2122" })).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(t({ daire: "HGK", esas_no: "2017/2122", karar_no: "2020/5" })).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    // Daire öneki var ama tarih/kaynak süzgeci dizinsiz: daire taramasına kadar okuyabilir.
    expect(t(DAIRE_TARIH)).toBe(D1_OKUMA_TAHMINI_SOGUK_DAIRE);
    expect(t({ daire: "3. HD", source: "yargitay" })).toBe(D1_OKUMA_TAHMINI_SOGUK_DAIRE);
    expect(t({ daire: "3. HD", tarih_bas: "2024-01-01" })).toBe(D1_OKUMA_TAHMINI_SOGUK_DAIRE);
    // Dizinle sınırlanan biçimler: küçük tahmin (yine ÖLÇÜLÜR; gerçek rows_read uzlaştırır).
    expect(t(NOKTA)).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(t({ daire: "3. HD", karar_no: "2024/1" })).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(t(SADECE_DAIRE)).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(t(SADECE_TARIH)).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(t(KAYNAK_TARIH)).toBe(D1_OKUMA_TAHMINI_SOGUK_KUCUK);
    expect(D1_OKUMA_TAHMINI_SOGUK_KUCUK).toBeLessThan(D1_OKUMA_TAHMINI_NUMARA);
    expect(D1_OKUMA_TAHMINI_NUMARA).toBeLessThan(D1_OKUMA_TAHMINI_SOGUK_DAIRE);
  });

  test("dairesiz_numara_sorgusu_sayaca_yazilir_ve_sonuc_degismez", async () => {
    await kunyeEkle(kunyeSatiri(1, { karar_tarihi: "2024-03-15" }));
    const s = await arsivAra(ab, { metin: null, kunye: NUMARA });
    expect(s.sogukKunyeler.map((k) => k.corpus_id)).toEqual(["yargitay:1001"]);
    expect(s.uyarilar).toEqual([]);
    const harcanan = await kullanilan();
    expect(harcanan).toBeGreaterThan(0);
    expect(harcanan).toBeLessThan(D1_OKUMA_TAHMINI_NUMARA);
  });

  // SEC-2: daire + tarih aralığı (ve her biçim) kotayı TÜKETİR: sayaçsız büyük okuma yolu kalmadı.
  test.each([
    ["daire + tarih aralığı", DAIRE_TARIH],
    ["daire + kaynak", { daire: "3. H.D.", source: "yargitay" }],
    ["yalnız tarih aralığı", SADECE_TARIH],
    ["kaynak + tarih aralığı", KAYNAK_TARIH],
    ["yalnız daire", SADECE_DAIRE],
    ["daire + esas numarası (nokta)", NOKTA],
  ] as const)("SEC-2: %s sorgusu okuma kotasını tüketir (gerçek rows_read ile uzlaştırılmış)", async (_ad, kunye) => {
    await kunyeEkle(kunyeSatiri(1, { karar_tarihi: "2024-03-15" }));
    expect(await sayac()).toBeNull();
    const s = await arsivAra(ab, { metin: null, kunye });
    expect(s.sogukKunyeler.map((k) => k.corpus_id)).toEqual(["yargitay:1001"]);
    expect(s.uyarilar).toEqual([]);
    const harcanan = await kullanilan();
    expect(harcanan).toBeGreaterThan(0); // sayaçsız yol yok
    expect(harcanan).toBeLessThan(D1_OKUMA_TAHMINI_SOGUK_KUCUK); // tahmin gerçek ölçüyle uzlaştı: küçük derlemde birkaç satır
    // Aynı sorgu yeniden: sayaç birikir.
    await arsivAra(ab, { metin: null, kunye });
    expect(await kullanilan()).toBe(2 * harcanan);
  });

  test("SEC-2: sayaç D1'in bildirdiği gerçek rows_read'e eşittir (tahmin değil): küçük tahminli biçimde bile gerçek okuma yazılır", async () => {
    for (let i = 0; i < 30; i++) await kunyeEkle(kunyeSatiri(i, { karar_tarihi: "2024-03-15", corpus_id: `yargitay:${5000 + i}`, esas_no: `2023/${900 + i}`, karar_no: `2024/${900 + i}` }));
    for (const kunye of [SADECE_TARIH, KAYNAK_TARIH, DAIRE_TARIH]) {
      await DB.prepare("DELETE FROM kota").run();
      const q = sogukSorguKur(kunye, SOGUK_KUNYE_AZAMI + 1)!; // `arsivAra`nın kullandığı sınır
      const olcum = await SOGUK.prepare(q.sql).bind(...q.bag).all();
      expect(olcum.meta.rows_read).toBeGreaterThan(0);
      await arsivAra(ab, { metin: null, kunye });
      expect(await kullanilan(), JSON.stringify(kunye)).toBe(olcum.meta.rows_read);
    }
  });

  test.each([
    ["daire + tarih aralığı", DAIRE_TARIH],
    ["yalnız tarih aralığı", SADECE_TARIH],
    ["dairesiz esas", NUMARA],
    ["daire + esas numarası (nokta)", NOKTA],
  ] as const)("SEC-2: sayaç doluysa %s sorgusu çalışmaz: arşiv kolu atlanır (arsiv_kolu_atlandi/okuma_kotasi), canlı etkilenmez", async (_ad, kunye) => {
    await kunyeEkle(kunyeSatiri(1, { karar_tarihi: "2024-03-15" }));
    await sayaciDoldur(0);
    const { db, sorgular } = izle(SOGUK);
    ab.env = envKur({ ARSIV_SOGUK: db });
    const s = await arsivAra(ab, { metin: null, kunye });
    expect(s.sogukKunyeler).toEqual([]);
    expect(s.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]); // hata değil: caveat DEĞİL
    expect(sorgular).toEqual([]); // soğuk D1'e hiç gidilmedi
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK); // reddedilen ayırma hiçbir şey eklemez
  });

  test("SEC-2: sayaç doluyken karar_getir soğuk künye araması canlıya düşer (arşiv hatası/caveat değil); kunye_dogrula `atlandi` alır, «arşivde yok» demez", async () => {
    await kunyeEkle(kunyeSatiri(1));
    await sayaciDoldur(0);
    // karar_getir yolu: (daire, esas, karar) üçlüsü → soğuk künye araması reddedilir → `yok` (çağıran canlıya gider).
    const getir = await arsivdenKararGetir(ab, { kimlik: null, uri: null, kunye: karar({ kimlik: "yargitay:1", daire: "3. Hukuk Dairesi", esas_no: "2023/101", karar_no: "2024/201", mahkeme: "Yargıtay" }) });
    expect(getir).toEqual({ durum: "yok", notlar: [OKUMA_KOTASI_NOTU], uyarilar: [OKUMA_KOTASI_UYARISI] }); // N-2: "yok" sessiz değildir
    // kunye_dogrula yolu.
    const k = await arsivdenKararKunyesi(ab, { uri: "tr://yargitay/3-hukuk-dairesi/2023-101/2024-201", source: "yargitay", daire: "3. Hukuk Dairesi", esas_no: "2023/101", karar_no: "2024/201" });
    expect(k).toEqual({ durum: "atlandi", uyari: OKUMA_KOTASI_UYARISI }); // N-2: arama yapılmadı, "yok" denmez
    expect(ARSIV_KOLU_UYARILARI).toContain(OKUMA_KOTASI_UYARISI);
    expect(await kullanilan()).toBe(D1_OKUMA_TAVANI_AYLIK);
  });
});

// --- toplu çağrının okuma payı (`ArsivBaglami.okumaPayi`; src/toplu/pay.ts) ----------------------------------------------------------

describe("okumaPayi: çağrının kendi payı ortak sayaçtan önce sorulur", () => {
  /** `azami` satırlık pay; ne sorulduğunu ve nasıl uzlaştığını kaydeder. */
  const payKur = (azami: number) => {
    const olaylar: [string, ...number[]][] = [];
    let harcanan = 0;
    return {
      olaylar,
      harcanan: () => harcanan,
      ayir(satir: number): boolean {
        olaylar.push(["ayir", satir]);
        if (harcanan + satir > azami) return false;
        harcanan += satir;
        return true;
      },
      uzlastir(tahmin: number, gercek: number): void {
        olaylar.push(["uzlastir", tahmin, gercek]);
        harcanan += gercek - tahmin;
      },
    };
  };

  test("okumaPayi_yoksa_kota_yolu_ayni: D1'e giden sorgular ve sayaç payla ve paysız aynıdır", async () => {
    const kosu = async (pay?: ReturnType<typeof payKur>) => {
      await DB.prepare("DELETE FROM kota").run();
      const { db, sorgular } = izle(DB);
      await okumaKotasiyla({ ...ab, env: envKur({ ARSIV_SICAK: db }), ...(pay === undefined ? {} : { okumaPayi: pay }) }, 150_000, async () => ({ meta: { rows_read: 2_000 } }));
      return { sorgular, sayac: await sayac() };
    };
    const paysiz = await kosu();
    expect(paysiz.sayac).toEqual({ donem_bas: DONEM, kullanilan: 2_000 });
    const pay = payKur(1_000_000);
    expect(await kosu(pay)).toEqual(paysiz);
    expect(pay.olaylar).toEqual([["ayir", 150_000], ["uzlastir", 150_000, 2_000]]);
  });

  test("pay yetmiyorsa sorgu çalışmaz, ortak sayaca dokunulmaz; günlükteki olay ortak sayacın dolmasından ayrıdır", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void satirlar.push(String(s)));
    const { db, sorgular } = izle(DB);
    const calisti = vi.fn(async () => ({ meta: { rows_read: 1 } }));
    await expect(okumaKotasiyla({ ...ab, env: envKur({ ARSIV_SICAK: db }), okumaPayi: payKur(99) }, 100, calisti)).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(calisti).not.toHaveBeenCalled();
    expect(sorgular).toEqual([]);
    expect(satirlar.map((s) => JSON.parse(s) as Record<string, unknown>)).toEqual([{ zaman: expect.any(String), olay: "okuma_payi_dolu", tahmin: 100 }]);
  });

  test("ortak sayaç doluysa payı geri verilir; ortak sayacın uzlaştırması düşse de pay gerçek satırı görür", async () => {
    await sayaciDoldur(0);
    const dolu = payKur(1_000);
    await expect(okumaKotasiyla({ ...ab, okumaPayi: dolu }, 100, async () => ({}))).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(dolu.harcanan()).toBe(0);

    await DB.prepare("DELETE FROM kota").run();
    let batch = 0;
    const db = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "batch") return (d: D1PreparedStatement[]) => (++batch === 1 ? hedef.batch(d) : Promise.reject(new Error("sahte_d1_hatasi")));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const pay = payKur(1_000);
    await okumaKotasiyla({ ...ab, env: envKur({ ARSIV_SICAK: db }), okumaPayi: pay }, 10, async () => ({ meta: { rows_read: 50_000 } }));
    expect(pay.harcanan()).toBe(50_000);
  });

  test("karar_getir notu neyin dolduğunu söyler: çağrının payı bitince aylık kotadan söz etmez; aylık kota dolunca bugünkü not harfi harfine çıkar", async () => {
    await kunyeEkle(kunyeSatiri(1));
    const hedef = { kimlik: null, uri: null, kunye: karar({ kimlik: "yargitay:1", daire: "3. Hukuk Dairesi", esas_no: "2023/101", karar_no: "2024/201", mahkeme: "Yargıtay" }) };
    const AYLIK = "soğuk arşivin künye dizini aranmadı (aylık D1 okuma kotası dolu): karar arşivde olabilir, canlı kaynağa gidildi";
    expect(OKUMA_KOTASI_NOTU).toBe(AYLIK);

    const payBitti = await arsivdenKararGetir({ ...ab, okumaPayi: payKur(0) }, hedef);
    expect(payBitti).toEqual({ durum: "yok", notlar: [OKUMA_PAYI_NOTU], uyarilar: [OKUMA_KOTASI_UYARISI] });
    expect(OKUMA_PAYI_NOTU).toBe("soğuk arşivin künye dizini aranmadı (bu toplu çağrının arşiv okuma payı doldu): karar arşivde olabilir, canlı kaynağa gidildi");
    expect(await kullanilan()).toBe(0);

    // Aylık kota: tekli araçta (paysız) da, payı yeten toplu çağrıda da aynı not.
    await sayaciDoldur(0);
    for (const baglam of [ab, { ...ab, okumaPayi: payKur(5_000_000) }]) {
      expect(await arsivdenKararGetir(baglam, hedef)).toEqual({ durum: "yok", notlar: [AYLIK], uyarilar: [OKUMA_KOTASI_UYARISI] });
    }
  });

  test("arşiv araması payı bitince kelime kolunu atlar: arsiv_kolu_atlandi/okuma_kotasi; pay yetince gerçek satır pay ile sayaçta aynıdır", async () => {
    await yazBelge(ab, karar({ kimlik: "yargitay:1", esas_no: "2020/101", karar_no: "2021/201" }), "Davacı kira bedelinin tespitini istemiştir.");
    const dolu = await arsivAra({ ...ab, okumaPayi: payKur(D1_OKUMA_TAHMINI_FTS - 1) }, { metin: "kira bedeli" });
    expect(dolu.uyarilar).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]);
    expect(await kullanilan()).toBe(0);
    const pay = payKur(D1_OKUMA_TAHMINI_FTS);
    const s = await arsivAra({ ...ab, okumaPayi: pay }, { metin: "kira bedeli" });
    expect(s.isabetler.length).toBeGreaterThan(0);
    expect(pay.harcanan()).toBeGreaterThan(0);
    expect(pay.harcanan()).toBe(await kullanilan());
  });
});
