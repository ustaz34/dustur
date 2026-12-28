// Arşiv D1 şemaları (Görev 4): migrations/arsiv_sicak ve migrations/arsiv_soguk, workerd'de yerel D1 üzerinde (göçleri test/yardimci/arsiv-gocleri.ts uygular).
//
// Sıcak şemada FTS5 dış içerikli tablo ve tetikleyicileri, belirteçleyici ayarı (`madde_5` tek belirteç) ve CHECK kümelerinin tipler.ts ile aynılığı sınanır.
// Metinler sentetiktir.

import { applyD1Migrations, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test } from "vitest";

import { FTS_SIRALAMA, ftsSorgusu, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { INDEKS_DURUMLARI, KAYNAK_KOLLARI, TAMLIKLAR, type SogukKunye } from "../../src/arsiv/tipler";

const SICAK = env.ARSIV_SICAK;
const SOGUK = env.ARSIV_SOGUK;

type BelgeSatiri = {
  kimlik: string;
  tur?: string;
  kaynak_kolu?: string;
  tamlik?: string;
  indeks_durumu?: string;
  dedupe_anahtari?: string | null;
};

async function belgeEkle(b: BelgeSatiri): Promise<void> {
  await SICAK.prepare(
    `INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, ham_sha256, dedupe_anahtari, indeks_durumu, kokleyici)
     VALUES (?1, ?2, 'test', ?3, '{}', ?4, '2026-12-20T00:00:00.000Z', NULL, ?5, ?6, 'snowball@1')`,
  )
    .bind(b.kimlik, b.tur ?? "mevzuat", b.kaynak_kolu ?? "arsiv_sicak", b.tamlik ?? "tam", b.dedupe_anahtari ?? null, b.indeks_durumu ?? "tamam")
    .run();
}

/** Metni normalleştirir, köklerini çıkarır ve parça olarak ekler (indekslemede yapılacağı gibi). */
async function parcaEkle(belgeKimlik: string, sira: number, ham: string, maddeNo: string | null = null): Promise<number> {
  const normal = normalMetin(ham);
  const kok = kokMetin(normal);
  const r = await SICAK.prepare("INSERT INTO parca (belge_kimlik, sira, madde_no, ham, normal, kok) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(belgeKimlik, sira, maddeNo, ham, normal, kok)
    .run();
  return r.meta.last_row_id;
}

/** `ftsSorgusu` çıktısını çalıştırır; sonuç sırası bm25'tir (en ilgili ilk). */
async function ara(sorgu: string): Promise<number[]> {
  const { ifade } = ftsSorgusu(sorgu);
  if (ifade === null) return [];
  const r = await SICAK.prepare(`SELECT rowid FROM parca_fts WHERE parca_fts MATCH ?1 ORDER BY ${FTS_SIRALAMA}`).bind(ifade).all<{ rowid: number }>();
  return r.results.map((s) => s.rowid);
}

/** FTS5 dış içerikli dizinin `parca` içeriğiyle tutarlı olduğunu doğrular (tutarsızsa SQLITE_CORRUPT_VTAB ile düşer). */
async function butunlukDenetimi(): Promise<void> {
  await SICAK.prepare("INSERT INTO parca_fts(parca_fts) VALUES('integrity-check')").run();
}

async function adlar(db: D1Database, tur: "table" | "index" | "trigger", tablo?: string): Promise<string[]> {
  const sorgu =
    tablo === undefined
      ? db.prepare("SELECT name FROM sqlite_master WHERE type = ?1 ORDER BY name").bind(tur)
      : db.prepare("SELECT name FROM sqlite_master WHERE type = ?1 AND tbl_name = ?2 ORDER BY name").bind(tur, tablo);
  return (await sorgu.all<{ name: string }>()).results.map((s) => s.name);
}

afterEach(async () => {
  // Her test kendi satırlarını siler (depolama yalıtımına güvenilmez); `parca` silinince tetikleyici FTS'i de temizler.
  await SICAK.batch([SICAK.prepare("DELETE FROM parca"), SICAK.prepare("DELETE FROM belge"), SICAK.prepare("DELETE FROM kota"), SICAK.prepare("DELETE FROM is_durumu")]);
  await SOGUK.batch([SOGUK.prepare("DELETE FROM kunye"), SOGUK.prepare("DELETE FROM ice_aktarma")]);
});

describe("arsiv_sicak: şema ve FTS5", () => {
  test("sema_gocleri_uygulanir_ve_fts_tetikleyicileri_calisir", async () => {
    // Göç uygulandı: tablolar, sanal tablo ve üç tetikleyici var.
    const tablolar = await adlar(SICAK, "table");
    for (const ad of ["belge", "parca", "parca_fts", "kota", "is_durumu"]) expect(tablolar, ad).toContain(ad);
    expect(await adlar(SICAK, "trigger", "parca")).toEqual(["parca_fts_ekle", "parca_fts_guncelle", "parca_fts_sil"]);

    await belgeEkle({ kimlik: "tr://mevzuat/test-1" });
    const rowid = await parcaEkle("tr://mevzuat/test-1", 0, "Kiracı, kira bedelini ödemekle yükümlüdür.", "5");

    // Eklenince FTS bulur (hem `normal` hem `kok` sütununda: kök aramasında ek farkı yoktur).
    expect(await ara("kira bedeli")).toEqual([rowid]);
    expect(await ara("kiracıların")).toEqual([rowid]);
    await butunlukDenetimi();

    // Güncellenince eski metin bulunmaz, yeni metin bulunur.
    const yeniNormal = normalMetin("Kiralayan tazminat ödemekle yükümlüdür.");
    await SICAK.prepare("UPDATE parca SET ham = ?2, normal = ?3, kok = ?4 WHERE rowid = ?1")
      .bind(rowid, "Kiralayan tazminat ödemekle yükümlüdür.", yeniNormal, kokMetin(yeniNormal))
      .run();
    expect(await ara("kira bedeli")).toEqual([]);
    expect(await ara("tazminat")).toEqual([rowid]);
    await butunlukDenetimi();

    // Silinince bulunmaz.
    await SICAK.prepare("DELETE FROM parca WHERE rowid = ?1").bind(rowid).run();
    expect(await ara("tazminat")).toEqual([]);
    await butunlukDenetimi();
    expect((await SICAK.prepare("SELECT count(*) AS n FROM parca_fts WHERE parca_fts MATCH 'normal:tazminat'").first<{ n: number }>())?.n).toBe(0);
  });

  test("guncelleme_tetikleyicisi_yalniz_normal_ve_kok_degisince_calisir", async () => {
    const tetikleyici = (await SICAK.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'parca_fts_guncelle'").first<{ sql: string }>())?.sql ?? "";
    expect(tetikleyici).toContain("AFTER UPDATE OF normal, kok ON parca");

    await belgeEkle({ kimlik: "g1" });
    const rowid = await parcaEkle("g1", 0, "kira bedeli ödenir", "5");
    // `madde_no` ya da `ham` değişince FTS satırı yazılmaz: tek satır yazılır (parça); dizin ve arama değişmez.
    const yalnizMadde = await SICAK.prepare("UPDATE parca SET madde_no = '6' WHERE rowid = ?1").bind(rowid).run();
    const yalnizHam = await SICAK.prepare("UPDATE parca SET ham = 'baska ham' WHERE rowid = ?1").bind(rowid).run();
    const normalDegisti = await SICAK.prepare("UPDATE parca SET normal = 'kira bedeli ödenir yeni', kok = 'kira bedel ödeni yeni' WHERE rowid = ?1").bind(rowid).run();
    expect(yalnizMadde.meta.changes).toBe(1);
    expect(yalnizMadde.meta.rows_written).toBeLessThan(normalDegisti.meta.rows_written);
    expect(yalnizHam.meta.rows_written).toBe(yalnizMadde.meta.rows_written);
    expect(await ara("kira bedeli")).toEqual([rowid]);
    await butunlukDenetimi();
  });

  test("parca_upsert_on_conflict_do_update_fts_tutarli_kalir", async () => {
    // Önerilen desen: INSERT OR REPLACE DEĞİL, ON CONFLICT … DO UPDATE (UPDATE tetikleyicisini çalıştırır). Göç yorumundaki uyarıyı destekler.
    await belgeEkle({ kimlik: "u1" });
    const ilk = await parcaEkle("u1", 0, "eski metin tazminat");
    const yeniNormal = normalMetin("yeni metin bedel");
    await SICAK.prepare(
      `INSERT INTO parca (belge_kimlik, sira, madde_no, ham, normal, kok) VALUES ('u1', 0, NULL, 'yeni metin bedel', ?1, ?2)
       ON CONFLICT (belge_kimlik, sira) DO UPDATE SET ham = excluded.ham, normal = excluded.normal, kok = excluded.kok`,
    )
      .bind(yeniNormal, kokMetin(yeniNormal))
      .run();
    expect((await SICAK.prepare("SELECT count(*) AS n FROM parca WHERE belge_kimlik = 'u1'").first<{ n: number }>())?.n).toBe(1);
    expect(await ara("tazminat")).toEqual([]);
    expect(await ara("bedel")).toEqual([ilk]);
    await butunlukDenetimi();
    // DELETE + INSERT de tutarlıdır.
    await SICAK.prepare("DELETE FROM parca WHERE belge_kimlik = 'u1' AND sira = 0").run();
    const sonra = await parcaEkle("u1", 0, "tekrar eklenen metin");
    expect(await ara("bedel")).toEqual([]);
    expect(await ara("tekrar")).toEqual([sonra]);
    await butunlukDenetimi();
  });

  test("belirteclestirici_madde_5_ve_kanun_6098_tek_belirtec_Turkce_harfler_korunur", async () => {
    await belgeEkle({ kimlik: "b1" });
    const a = await parcaEkle("b1", 0, "6098 sayılı Kanun madde 5 uyarınca");
    const b = await parcaEkle("b1", 1, "madde ve beş sayısı ayrı sözcüklerdir");
    // `tokenchars '_'`: `madde_5` tek belirteçtir; yalnız `madde` içeren parça `madde_5` sorgusuna girmez, `madde` sorgusu `madde_5`'i bulmaz.
    expect(await ara('"madde 5"')).toEqual([a]);
    expect(await ara('"6098 sayılı"')).toEqual([a]);
    const tek = await SICAK.prepare(`SELECT rowid FROM parca_fts WHERE parca_fts MATCH 'normal:"madde"'`).all<{ rowid: number }>();
    expect(tek.results.map((s) => s.rowid)).toEqual([b]); // a'da `madde_5` var, `madde` belirteci yok
    // `remove_diacritics 0`: ç ğ ı ö ş ü korunur, `kıra` ile `kira` ayrı belirteçtir.
    await parcaEkle("b1", 2, "kıra çağrı");
    const yalin = await SICAK.prepare(`SELECT count(*) AS n FROM parca_fts WHERE parca_fts MATCH 'normal:"cagri"'`).first<{ n: number }>();
    expect(yalin?.n).toBe(0);
    const aksan = await SICAK.prepare(`SELECT count(*) AS n FROM parca_fts WHERE parca_fts MATCH 'normal:"çağrı"'`).first<{ n: number }>();
    expect(aksan?.n).toBe(1);
  });

  test("bm25_sirasi_daha_ilgili_parcayi_one_alir", async () => {
    await belgeEkle({ kimlik: "b2" });
    const az = await parcaEkle("b2", 0, "kira sözleşmesi hakkında genel bir hüküm ve başka birçok konu üzerine uzun bir açıklama metni");
    const cok = await parcaEkle("b2", 1, "kira kira kira bedeli");
    const sonuc = await ara("kira bedeli");
    expect(sonuc).toEqual([cok, az]);
  });

  test("belge_ve_parca_kisitlari", async () => {
    await belgeEkle({ kimlik: "k1", dedupe_anahtari: "yargitay|3 hd|2020/1|2021/2|2021-01-01" });
    // Aynı dedupe anahtarı ikinci belgeye verilemez; anahtarı olmayan (NULL) belgeler çakışmaz.
    await expect(belgeEkle({ kimlik: "k2", dedupe_anahtari: "yargitay|3 hd|2020/1|2021/2|2021-01-01" })).rejects.toThrow();
    await belgeEkle({ kimlik: "k3" });
    await belgeEkle({ kimlik: "k4" });
    // `es_kimlikler_json` varsayılanı.
    expect((await SICAK.prepare("SELECT es_kimlikler_json AS j FROM belge WHERE kimlik = 'k3'").first<{ j: string }>())?.j).toBe("[]");
    // (belge_kimlik, sira) benzersizdir.
    await parcaEkle("k3", 0, "ilk");
    await expect(parcaEkle("k3", 0, "tekrar")).rejects.toThrow();
    await parcaEkle("k3", 1, "ikinci");
    // Başarısız ekleme FTS'i bozmaz: yalnız iki parça indekslidir.
    expect((await SICAK.prepare("SELECT count(*) AS n FROM parca_fts WHERE parca_fts MATCH 'normal:ilk OR normal:ikinci'").first<{ n: number }>())?.n).toBe(2);
  });

  test("check_kumeleri_tipler_ts_ile_ayni", async () => {
    // Her TS değeri kabul edilir, kümenin dışındaki her değer reddedilir.
    let n = 0;
    for (const kaynak_kolu of KAYNAK_KOLLARI) await belgeEkle({ kimlik: `kk${n++}`, kaynak_kolu });
    for (const tamlik of TAMLIKLAR) await belgeEkle({ kimlik: `tm${n++}`, tamlik });
    for (const indeks_durumu of INDEKS_DURUMLARI) await belgeEkle({ kimlik: `id${n++}`, indeks_durumu });
    for (const tur of ["mevzuat", "karar", "rg"]) await belgeEkle({ kimlik: `tu${n++}`, tur });
    await expect(belgeEkle({ kimlik: "x1", kaynak_kolu: "baska" })).rejects.toThrow();
    await expect(belgeEkle({ kimlik: "x2", tamlik: "yarim" })).rejects.toThrow();
    await expect(belgeEkle({ kimlik: "x3", indeks_durumu: "bitti" })).rejects.toThrow();
    await expect(belgeEkle({ kimlik: "x4", tur: "ictihat" })).rejects.toThrow();
    // SQL'deki kümeler TS'tekinden FAZLA değer kabul etmez: şema metnindeki değerler tam olarak TS dizileridir.
    const sema = (await SICAK.prepare("SELECT sql FROM sqlite_master WHERE name = 'belge'").first<{ sql: string }>())?.sql ?? "";
    const kume = (sutun: string): string[] => {
      const m = new RegExp(`${sutun} TEXT NOT NULL CHECK \\(${sutun} IN \\(([^)]*)\\)\\)`).exec(sema);
      return (m?.[1] ?? "").split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
    };
    expect(kume("kaynak_kolu")).toEqual([...KAYNAK_KOLLARI]);
    expect(kume("tamlik")).toEqual([...TAMLIKLAR]);
    expect(kume("indeks_durumu")).toEqual([...INDEKS_DURUMLARI]);
  });

  test("dizinler_yazma_olcumundeki_planla_sinirli", async () => {
    // belge: birincil anahtar + dedupe + KISMİ `belge_vektor_bekliyor` (0004; gece yeniden kuyruklamanın sorgusu: yalnız `vektor_bekliyor` belgeleri dizinler, tablo taranmaz).
    // parca: (belge_kimlik, sira) benzersizliği. Başka dizin eklenmez (her dizin girdisi ayrı yazılmış satırdır).
    expect(await adlar(SICAK, "index", "belge")).toEqual(["belge_dedupe", "belge_vektor_bekliyor", "sqlite_autoindex_belge_1"]);
    expect(await adlar(SICAK, "index", "parca")).toEqual(["sqlite_autoindex_parca_1"]);
  });

  test("kota_ve_is_durumu_tablolari", async () => {
    await SICAK.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', '2026-12-18T00:00:00.000Z', 10)").run();
    await SICAK.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('tohum', '{\"sira\":1}', '2026-12-20T00:00:00.000Z')").run();
    expect((await SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").first<{ kullanilan: number }>())?.kullanilan).toBe(10);
    // Tavan tabloda tutulmaz (kodda durur): sütun yok.
    const sutunlar = (await SICAK.prepare("SELECT name FROM pragma_table_info('kota') ORDER BY cid").all<{ name: string }>()).results.map((s) => s.name);
    expect(sutunlar).toEqual(["kalem", "donem_bas", "kullanilan"]);
    expect((await SICAK.prepare("SELECT deger_json AS d FROM is_durumu WHERE ad = 'tohum'").first<{ d: string }>())?.d).toBe('{"sira":1}');
    await expect(SICAK.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', 'x', 0)").run()).rejects.toThrow(); // kalem birincil anahtar
  });

  test("gocler_tekrar_uygulanirsa_zararsiz", async () => {
    const gocler = (env as unknown as { ARSIV_SICAK_GOCLERI: D1Migration[] }).ARSIV_SICAK_GOCLERI;
    expect(gocler.map((g) => g.name)).toEqual(["0001_baslangic.sql", "0002_vektor_sayisi.sql", "0003_isleme_surumu.sql", "0004_vektor_bekleyen_dizini.sql", "0005_rg_dizini.sql"]);
    await applyD1Migrations(SICAK, gocler);
    expect(await adlar(SICAK, "trigger", "parca")).toHaveLength(3);
  });
});

describe("arsiv_soguk: künye şeması", () => {
  const ornek: SogukKunye = {
    corpus_id: "yargitay:1038874300",
    source: "yargitay",
    daire: "3. Hukuk Dairesi",
    esas_no: "2020/1234",
    karar_no: "2021/567",
    karar_tarihi: "2021-03-04",
    metin_uzunlugu: 4200,
    maskeli_sayisi: 3,
    paket: "yargitay-0001.gz",
    ofset: 1024,
    uzunluk: 900,
    raw_sha256: "a".repeat(64),
  };
  const kunyeEkle = async (k: SogukKunye, daireNormal = "3 hukuk dairesi"): Promise<void> => {
    const alanlar = Object.keys(k) as Array<keyof SogukKunye>;
    await SOGUK.prepare(
      `INSERT INTO kunye (${alanlar.join(", ")}, daire_normal) VALUES (${alanlar.map((_, i) => `?${i + 1}`).join(", ")}, ?${alanlar.length + 1})`,
    )
      .bind(...alanlar.map((a) => k[a]), daireNormal)
      .run();
  };

  test("kunye_sutunlari_SogukKunye_tipini_kapsar_ve_dizinler_uc", async () => {
    await kunyeEkle(ornek);
    const satir = await SOGUK.prepare("SELECT * FROM kunye WHERE corpus_id = ?1").bind(ornek.corpus_id).first<Record<string, unknown>>();
    expect(satir).toMatchObject(ornek);
    expect(Object.keys(satir ?? {}).sort()).toEqual([...Object.keys(ornek), "daire_normal"].sort());
    // Karar numarası ve tarih boş olabilir; diğerleri zorunlu.
    await kunyeEkle({ ...ornek, corpus_id: "yargitay:2", karar_no: null });
    await expect(SOGUK.prepare("INSERT INTO kunye (corpus_id) VALUES ('eksik')").run()).rejects.toThrow();
    // Yalnız üç ikincil dizin (künye başına 5 satır yazımı: satır + birincil anahtar + 3 dizin).
    expect(await adlar(SOGUK, "index", "kunye")).toEqual(["kunye_daire_esas", "kunye_daire_karar", "kunye_tarih", "sqlite_autoindex_kunye_1"]);
  });

  test("kunye_dizinleri_sorgularda_kullanilir", async () => {
    const plan = async (sql: string): Promise<string> =>
      (await SOGUK.prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>()).results.map((s) => s.detail).join(" | ");
    expect(await plan("SELECT * FROM kunye WHERE daire_normal = 'a' AND esas_no = 'b'")).toContain("kunye_daire_esas");
    expect(await plan("SELECT * FROM kunye WHERE daire_normal = 'a' AND karar_no = 'b'")).toContain("kunye_daire_karar");
    expect(await plan("SELECT * FROM kunye WHERE source = 'yargitay' AND karar_tarihi BETWEEN '2020-01-01' AND '2020-12-31'")).toContain("kunye_tarih");
  });

  test("ice_aktarma_tablosu", async () => {
    await SOGUK.prepare(
      "INSERT INTO ice_aktarma (dosya, hf_depo, hf_commit, dosya_sha256, satir_grubu, tamam, guncelleme) VALUES ('yargitay/0000.parquet', 'mrfg/turkish-court-decisions', 'e9062174', NULL, 3, 0, '2026-12-20T00:00:00.000Z')",
    ).run();
    const s = await SOGUK.prepare("SELECT satir_grubu, tamam, dosya_sha256 FROM ice_aktarma WHERE dosya = 'yargitay/0000.parquet'").first<{ satir_grubu: number; tamam: number; dosya_sha256: string | null }>();
    expect(s).toEqual({ satir_grubu: 3, tamam: 0, dosya_sha256: null });
    expect(await adlar(SOGUK, "table")).toEqual(expect.arrayContaining(["kunye", "ice_aktarma"]));
  });

  test("sicak_ve_soguk_ayri_veritabanlari", async () => {
    expect(await adlar(SICAK, "table")).not.toContain("kunye");
    expect(await adlar(SOGUK, "table")).not.toContain("belge");
  });
});
