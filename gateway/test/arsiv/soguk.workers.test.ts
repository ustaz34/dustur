// Arşiv soğuk katmanı (Görev 7): src/arsiv/soguk.ts. Yerel D1 (`arsiv_soguk` şeması göçle kurulur) ve yerel R2 üzerinde; ağ yoktur. Metinler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

import kunyeler from "../../../contract/fixtures/tr-uri/kunyeler.json";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { ArsivPaketHatasi, PaketYazici, UYE_AZAMI_BAYT } from "../../src/arsiv/paket";
import {
  AYM_KARARLAR_ADRESI,
  BEDESTEN_ICTIHAT_ADRESI,
  KORPUS_ARAMA_SAYFASI,
  KORPUS_KAYNAKLARI,
  KORPUS_LINK_KURALI,
  SOGUK_FILTRE_AZAMI_KARAKTER,
  SOGUK_SINIR_AZAMI,
  SogukSorguHatasi,
  daireNormal,
  esasNormal,
  korpusKunyesi,
  sogukKarariGetir,
  sogukKunyeAra,
  sogukKunyeGetir,
  sogukMetinGetir,
  sogukSorguDestekleniyorMu,
  sogukSorguKur,
  type SogukKunyeFiltresi,
} from "../../src/arsiv/soguk";
import type { SogukKunye } from "../../src/arsiv/tipler";
import { sha256Hex } from "../../src/ozet";
import { RESMI_LINK_SABLONU } from "../../src/kaynak/adaptorler/bedesten";
import { TABAN_URL as AYM_TABAN_URL } from "../../src/kaynak/adaptorler/aym";
import { Kunye } from "../../src/tipler";
import { kararUri } from "../../src/tr-uri";

const SOGUK = env.ARSIV_SOGUK;
const R2 = env.ARSIV_PAKET;
const r2Anahtarlari: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await SOGUK.prepare("DELETE FROM kunye").run();
  if (r2Anahtarlari.length > 0) await R2.delete(r2Anahtarlari.splice(0));
});

// --- yardımcılar ------------------------------------------------------------------------------------------------

type R2Cagrisi = { yontem: "get" | "head"; anahtar: string; secenek?: unknown };

/**
 * Yalnız soğuk katmanın dokunduğu bağlamaları taşıyan bağlam (soguk.ts başka bir şeye erişirse test düşer). `paket` verilirse R2 yerine o kullanılır. `ARSIV_SICAK`: dairesiz esas/karar penceresi D1 okunan satır
 * kotasına bağlıdır (sayaç sıcak D1'deki `kota` tablosundadır; son inceleme R1 I-1); diğer sorgular ona hiç dokunmaz.
 */
function baglam(paket: unknown = R2): ArsivBaglami {
  const yasak = (): never => {
    throw new Error("soguk katman bu dikişe dokunmamalı");
  };
  return { env: { ARSIV_SOGUK: SOGUK, ARSIV_PAKET: paket, ARSIV_SICAK: env.ARSIV_SICAK }, embed: yasak, vektor: { upsert: yasak, query: yasak }, hf: yasak, saat: () => new Date("2026-12-20T09:00:00.000Z") } as unknown as ArsivBaglami;
}

/** Gerçek R2'ye giden, çağrıları kaydeden ince sarmalayıcı. */
function izleyenKova(cagrilar: R2Cagrisi[]): R2Bucket {
  return {
    get: (anahtar: string, secenek?: unknown) => {
      cagrilar.push({ yontem: "get", anahtar, secenek });
      return R2.get(anahtar, secenek as R2GetOptions);
    },
    head: (anahtar: string) => {
      cagrilar.push({ yontem: "head", anahtar });
      return R2.head(anahtar);
    },
  } as unknown as R2Bucket;
}

function ornekKunye(i: number, ozel: Partial<SogukKunye> = {}): SogukKunye {
  return {
    corpus_id: `yargitay:${1000 + i}`,
    source: "yargitay",
    daire: "3. Hukuk Dairesi",
    esas_no: `2023/${100 + i}`,
    karar_no: `2024/${200 + i}`,
    karar_tarihi: "2024-03-15",
    metin_uzunlugu: 10,
    maskeli_sayisi: 0,
    paket: "t7-yok",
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

async function kunyeleriEkle(liste: SogukKunye[]): Promise<void> {
  for (const k of liste) await kunyeEkle(k);
}

/** Metinleri tek pakete yazar, R2'ye koyar ve her biri için künye (paket/ofset/uzunluk dolu) döner. */
async function paketKur(anahtar: string, metinler: string[], ozel: Partial<SogukKunye> = {}): Promise<{ kunyeler: SogukKunye[]; bayt: Uint8Array }> {
  const yazici = new PaketYazici();
  const kunyeler: SogukKunye[] = [];
  for (const [i, m] of metinler.entries()) {
    const a = await yazici.ekle(m);
    // `raw_sha256` gerçek özettir (`sogukKarariGetir` künye↔üye bütünlüğünü bununla doğrular; Görev 12a ek 4).
    kunyeler.push(ornekKunye(i, { paket: anahtar, ofset: a.ofset, uzunluk: a.uzunluk, metin_uzunlugu: [...m].length, raw_sha256: await sha256Hex(m), ...ozel }));
  }
  const bayt = yazici.bitir();
  await R2.put(anahtar, bayt);
  r2Anahtarlari.push(anahtar);
  return { kunyeler, bayt };
}

function sozde(uzunluk: number, alfabe: string, tohum = 1): string {
  let x = tohum >>> 0;
  const parcalar: string[] = [];
  for (let bas = 0; bas < uzunluk; bas += 8192) {
    const n = Math.min(8192, uzunluk - bas);
    const kod = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      kod[i] = alfabe.charCodeAt((x >>> 8) % alfabe.length);
    }
    parcalar.push(String.fromCharCode(...kod));
  }
  return parcalar.join("");
}

async function hataAl(is: Promise<unknown>): Promise<unknown> {
  try {
    await is;
  } catch (hata) {
    return hata;
  }
  throw new Error("hata_bekleniyordu");
}

const paketHatasi = (hata: unknown): { sebep: string; ayrinti: string | null; durum: string } => {
  expect(hata).toBeInstanceOf(ArsivPaketHatasi);
  const h = hata as ArsivPaketHatasi;
  return { sebep: h.sebep, ayrinti: h.ayrinti, durum: h.durum };
};

// --- daireNormal -------------------------------------------------------------------------------------------------

describe("daireNormal", () => {
  test("daire_esleme", () => {
    // Brief: üç yazım aynı değeri verir.
    const uc = ["3. H.D.", "3. Hukuk Dairesi", "3. HUKUK DAİRESİ"].map(daireNormal);
    expect(new Set(uc).size).toBe(1);
    expect(uc[0]).toBe("3-hukuk-dairesi");

    const eslesmeler: Array<[string, string[]]> = [
      ["3-hukuk-dairesi", ["3. HD", "3.HD", "3 hd", "3. h.d.", "3. H. D.", "3. HUKUK DAIRESI", "  3.   Hukuk   Dairesi  ", "(Kapatılan) 3. Hukuk Dairesi", "(Kapatılan)3. H.D.", "3-hukuk-dairesi"]],
      ["15-ceza-dairesi", ["15. Ceza Dairesi", "(Kapatılan) 15. Ceza Dairesi", "15. C.D.", "15. CD", "15. CEZA DAİRESİ"]],
      ["hukuk-genel-kurulu", ["Hukuk Genel Kurulu", "HGK", "H.G.K.", "hgk", "HUKUK GENEL KURULU"]],
      ["ceza-genel-kurulu", ["Ceza Genel Kurulu", "CGK", "C.G.K.", "CEZA GENEL KURULU"]],
      ["ictihadi-birlestirme-buyuk-genel-kurulu", ["İçtihadı Birleştirme Büyük Genel Kurulu", "İBBGK", "İ.B.B.G.K.", "ICTIHADI BIRLESTIRME BUYUK GENEL KURULU"]],
      ["ictihadi-birlestirme-hukuk-genel-kurulu", ["İçtihadı Birleştirme Hukuk Genel Kurulu", "İBHGK"]],
      ["ictihadi-birlestirme-ceza-genel-kurulu", ["İçtihadı Birleştirme Ceza Genel Kurulu", "İBCGK"]],
      ["hukuk-daireleri-baskanlar-kurulu", ["Hukuk Daireleri Başkanlar Kurulu", "HDBK", "H.D.B.K."]],
      ["ceza-daireleri-baskanlar-kurulu", ["Ceza Daireleri Başkanlar Kurulu", "CDBK"]],
      ["5-daire", ["5. Daire", "5. D.", "5.D", "5 d", "5. DAİRE"]],
      ["13-daire", ["13. Daire", "13. D."]],
      ["idare-dava-daireleri-kurulu", ["İdare Dava Daireleri Kurulu", "İDDK", "İ.D.D.K.", "İdari Dava Daireleri Kurulu", "IDARI DAVA DAIRELERI KURULU"]],
      ["vergi-dava-daireleri-kurulu", ["Vergi Dava Daireleri Kurulu", "VDDK"]],
      ["ictihatlari-birlestirme-kurulu", ["İçtihatları Birleştirme Kurulu", "İBK"]],
      ["birinci-bolum", ["Birinci Bölüm", "1. Bölüm", "1 bolum"]],
      ["ikinci-bolum", ["İkinci Bölüm", "2. Bölüm"]],
      ["genel-kurul", ["Genel Kurul", "GENEL KURUL"]],
      ["istanbul-bolge-adliye-mahkemesi-13-hukuk-dairesi", ["İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", "İstanbul Bölge Adliye Mahkemesi 13. H.D."]],
    ];
    for (const [beklenen, girdiler] of eslesmeler) for (const g of girdiler) expect(daireNormal(g), g).toBe(beklenen);
  });

  test("farkli_daireler_ayri_anahtar_verir", () => {
    const anahtarlar = ["3. Hukuk Dairesi", "13. Hukuk Dairesi", "3. Ceza Dairesi", "3. Daire", "Hukuk Genel Kurulu", "Ceza Genel Kurulu", "Hukuk Daireleri Başkanlar Kurulu", "Danıştay 15. Daire Başkanlığı", "15. Daire"].map(daireNormal);
    expect(new Set(anahtarlar).size).toBe(anahtarlar.length);
    // Başkanlık yazımı bilinçli olarak 15. Daire ile aynı sayılmaz.
    expect(daireNormal("Danıştay 15. Daire Başkanlığı")).toBe("danistay-15-daire-baskanligi");
  });

  test("daire_normal_tr_uri_birim_slugiyla_ayni_ve_idempotent", () => {
    // Korpusun gerçek `court` yazımları (ölçüm örnekleminden) ve canlı yazımlar: anahtar, kararUri'nin adrese koyduğu birim slug'ıdır.
    const adlar = [
      "12. Hukuk Dairesi", "10. Ceza Dairesi", "Hukuk Genel Kurulu", "Ceza Genel Kurulu", "Hukuk Daireleri Başkanlar Kurulu", "Ceza Daireleri Başkanlar Kurulu",
      "13. Daire", "İdare Dava Daireleri Kurulu", "Vergi Dava Daireleri Kurulu", "Danıştay 15. Daire Başkanlığı", "(Kapatılan) 15. Ceza Dairesi", "(Kapatılan)11. Hukuk Dairesi",
      "İçtihadı Birleştirme Büyük Genel Kurulu", "Hâkimler ve Savcılar Kurulu", "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", "Bakırköy 1. Asliye Ticaret Mahkemesi",
      "Birinci Bölüm", "Genel Kurul",
    ];
    for (const ad of adlar) {
      const uri = kararUri("yargitay", ad, "2023/567", "2024/42");
      expect(uri, ad).toBe(`tr://yargitay/${daireNormal(ad)}/2023-567/2024-42`);
      expect(daireNormal(daireNormal(ad)), ad).toBe(daireNormal(ad));
    }
  });

  test("canli_kunye_fixture_birimleriyle_ayni", () => {
    let sayi = 0;
    for (const satir of kunyeler.satirlar) {
      const s = satir.sonuc as { tip: string; daire: string | null; tr_uri: string | null };
      if (s.tip !== "karar" || s.daire === null || s.tr_uri === null || !/^tr:\/\/(yargitay|danistay)\//.test(s.tr_uri)) continue;
      expect(daireNormal(s.daire), s.daire).toBe(s.tr_uri.split("/")[3]);
      sayi++;
    }
    expect(sayi).toBeGreaterThanOrEqual(8);
  });

  test("gecersiz_girdi_bos_anahtar_verir", () => {
    for (const g of ["", "   ", "---", "...", "()", undefined, null, 42]) expect(daireNormal(g as unknown as string)).toBe("");
  });
});

// --- künye sorguları ---------------------------------------------------------------------------------------------

describe("sogukKunyeAra", () => {
  const plan = async (f: SogukKunyeFiltresi): Promise<string> => {
    const s = sogukSorguKur(f, 10);
    expect(s).not.toBeNull();
    const r = await SOGUK.prepare(`EXPLAIN QUERY PLAN ${s!.sql}`)
      .bind(...s!.bag)
      .all<{ detail: string }>();
    return r.results.map((x) => x.detail).join(" | ");
  };

  test("kunye_sorgulari_dizin_kullanir", async () => {
    const aralik = { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" };
    const vakalar: Array<[string, SogukKunyeFiltresi, string]> = [
      ["daire+esas", { daire: "3. H.D.", esas_no: "2023/567" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ["daire+karar", { daire: "3. H.D.", karar_no: "2024/42" }, "USING INDEX kunye_daire_karar (daire_normal=? AND karar_no=?)"],
      ["daire+esas+karar", { daire: "3. H.D.", esas_no: "2023/567", karar_no: "2024/42" }, "USING INDEX kunye_daire_esas"],
      ["daire", { daire: "HGK" }, "USING INDEX kunye_daire_esas (daire_normal=?)"],
      ["daire+tarih", { daire: "3. H.D.", ...aralik }, "USING INDEX kunye_daire_esas (daire_normal=?)"],
      ["daire+source+tarih", { daire: "3. H.D.", source: "yargitay", ...aralik }, "USING INDEX kunye_daire_esas (daire_normal=?)"],
      ["source+tarih", { source: "yargitay", ...aralik }, "USING INDEX kunye_tarih (source=? AND karar_tarihi>? AND karar_tarihi<?)"],
      ["tarih (tüm kaynaklar)", aralik, "USING INDEX kunye_tarih (source=? AND karar_tarihi>? AND karar_tarihi<?)"],
      ["dairesiz esas", { esas_no: "2023/567" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ["dairesiz karar", { karar_no: "2024/42" }, "USING INDEX kunye_daire_karar (daire_normal=? AND karar_no=?)"],
      ["dairesiz esas+karar", { esas_no: "2023/567", karar_no: "2024/42" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ["dairesiz esas+tarih+source", { ...aralik, source: "yargitay", esas_no: "2023/567" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ["kurul+esas", { daire: "HGK", esas_no: "2017/(7)22-2122" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ["kurul+esas+karar", { daire: "HGK", esas_no: "2017/2122", karar_no: "2020/5" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
    ];
    for (const [ad, f, beklenen] of vakalar) {
      const p = await plan(f);
      expect(p, ad).toContain(beklenen);
      expect(p, ad).not.toMatch(/\bSCAN kunye\b/); // 11M satırlık tablo asla taranmaz
    }
  });

  test("kaynaklar: dairesiz sorgu yalnız verilen kaynakları tarar ve dizinde kalır; `source` ya da daire varken yok sayılır", async () => {
    const aralik = { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" };
    for (const kaynaklar of [["yargitay", "danistay"], ["emsal"], ["aym_norm", "aym_bb"]] as const) {
      for (const [f, dizin] of [
        [aralik, "USING INDEX kunye_tarih (source=? AND karar_tarihi>? AND karar_tarihi<?)"],
        [{ ...aralik, esas_no: "2023/567" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      ] as const) {
        const p = await plan({ ...f, kaynaklar });
        expect(p, kaynaklar.join("+")).toContain(dizin);
        expect(p).not.toMatch(/\bSCAN kunye\b/);
      }
      expect(sogukSorguKur({ ...aralik, kaynaklar }, 10)!.bag).toEqual([...kaynaklar, "2024-01-01", "2024-12-31", 10]);
    }
    expect(sogukSorguKur({ ...aralik, kaynaklar: KORPUS_KAYNAKLARI }, 10)).toEqual(sogukSorguKur(aralik, 10));
    // Daire öneki dizini zaten sınırlar; kaynak koşulu orada, daire başka kaynağınsa, bütün daireyi okuturdu.
    for (const f of [{ source: "yargitay", ...aralik }, { daire: "3. HD" }, { daire: "3. HD", esas_no: "2023/567" }]) expect(sogukSorguKur({ ...f, kaynaklar: ["emsal"] }, 10)).toEqual(sogukSorguKur(f, 10));
    expect(sogukSorguDestekleniyorMu({ kaynaklar: ["emsal"] })).toBe(false); // tek başına bir arama koşulu değildir
  });

  test("K2 (tur 4): Danıştay birimi arşivdeki iki etiketiyle de aranır: tek sorgu, iki dizin öneki, aynı okuma tahmini; Yargıtay'ın ve tanınmayan adın SQL'i değişmez", async () => {
    const aralik = { tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" };
    const DAIRE15 = ["15-daire", "danistay-15-daire-baskanligi"];
    for (const daire of ["15. Daire", "15. D.", "15. Dairesi", "Danıştay 15. Daire", "Danıştay 15. Daire Başkanlığı", "15-daire", "danistay-15-daire-baskanligi"]) {
      const s = sogukSorguKur({ daire, esas_no: "2017/609" }, 5)!;
      expect(s.sql, daire).toContain("INDEXED BY kunye_daire_esas WHERE daire_normal IN (?1, ?2) AND esas_no = ?3 LIMIT ?4");
      expect(s.bag, daire).toEqual([...DAIRE15, "2017/609", 5]);
    }
    for (const [ad, kurul] of [["İDDK", "idare"], ["DANIŞTAY İDARİ DAVA DAİRELERİ KURULU", "idare"], ["VDDK", "vergi"], ["DANIŞTAY VERGİ DAVA DAİRELERİ KURULU", "vergi"]] as const) {
      expect(sogukSorguKur({ daire: ad }, 5)!.bag, ad).toEqual([`${kurul}-dava-daireleri-kurulu`, `danistay-${kurul}-dava-daireleri-kurulu`, 5]);
    }
    for (const daire of ["9. Hukuk Dairesi", "15. Ceza Dairesi", "Yargıtay 15. Daire Başkanlığı", "Danıştay 9. Hukuk Dairesi", "İstanbul Bölge İdare Mahkemesi 5. İdare Dava Dairesi", "Birinci Bölüm"]) {
      const s = sogukSorguKur({ daire, esas_no: "2017/609" }, 5)!;
      expect(s.sql, daire).toContain("INDEXED BY kunye_daire_esas WHERE daire_normal = ?1 AND esas_no = ?2 LIMIT ?3");
      expect(s.bag, daire).toEqual([daireNormal(daire), "2017/609", 5]);
    }
    // Okuma tahmini tek etiketlininkiyle aynıdır (ikinci etiket bütün birimlerde 7.548 künye) ve her biçim dizinde kalır.
    for (const [f, dizin] of [
      [{ esas_no: "2017/609" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      [{ karar_no: "2018/6467" }, "USING INDEX kunye_daire_karar (daire_normal=? AND karar_no=?)"],
      [{ esas_no: "2017/609", karar_no: "2018/6467", source: "danistay" }, "USING INDEX kunye_daire_esas (daire_normal=? AND esas_no=?)"],
      [{}, "USING INDEX kunye_daire_esas (daire_normal=?)"],
      [aralik, "USING INDEX kunye_daire_esas (daire_normal=?)"],
    ] as const) {
      const p = await plan({ daire: "15. Daire", ...f });
      expect(p, JSON.stringify(f)).toContain(dizin);
      expect(p, JSON.stringify(f)).not.toMatch(/\bSCAN kunye\b/);
      expect(sogukSorguKur({ daire: "15. Daire", ...f }, 5)!.okumaTahmini, JSON.stringify(f)).toBe(sogukSorguKur({ daire: "9. HD", ...f }, 5)!.okumaTahmini);
    }

    const DANISTAY = { source: "danistay", esas_no: "2017/609", karar_tarihi: "2024-03-15" };
    await kunyeleriEkle([
      ornekKunye(1, { ...DANISTAY, corpus_id: "danistay:1", daire: "15. Daire", karar_no: "2018/1" }),
      ornekKunye(2, { ...DANISTAY, corpus_id: "danistay:2", daire: "Danıştay 15. Daire Başkanlığı", karar_no: "2018/2" }),
      ornekKunye(3, { ...DANISTAY, corpus_id: "danistay:3", daire: "Danıştay 14. Daire Başkanlığı", karar_no: "2018/3" }),
      ornekKunye(4, { ...DANISTAY, corpus_id: "danistay:4", daire: "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU", karar_no: "2018/4" }),
    ]);
    for (const daire of ["15. Daire", "Danıştay 15. Daire Başkanlığı"]) {
      expect(kimlikler(await sogukKunyeAra(baglam(), { daire, esas_no: "2017/609" }, 10)), daire).toEqual(["danistay:1", "danistay:2"]);
      expect(kimlikler(await sogukKunyeAra(baglam(), { daire, ...aralik }, 10)), daire).toEqual(["danistay:1", "danistay:2"]);
      expect(kimlikler(await sogukKunyeAra(baglam(), { daire, karar_no: "2018/2" }, 10)), daire).toEqual(["danistay:2"]);
    }
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "İDDK", esas_no: "2017/609" }, 10))).toEqual(["danistay:4"]);
  });

  test("dizin_adi_sorguda_zorlanir", () => {
    expect(sogukSorguKur({ daire: "3. HD", esas_no: "2023/1" }, 5)!.sql).toContain("INDEXED BY kunye_daire_esas");
    expect(sogukSorguKur({ daire: "3. HD", karar_no: "2024/1" }, 5)!.sql).toContain("INDEXED BY kunye_daire_karar");
    expect(sogukSorguKur({ tarih_bas: "2024-01-01", tarih_bit: "2024-01-31" }, 5)!.sql).toContain("INDEXED BY kunye_tarih");
  });

  async function veriKur(): Promise<void> {
    await kunyeleriEkle([
      ornekKunye(1, { daire: "3. Hukuk Dairesi", esas_no: "2023/567", karar_no: "2024/42", karar_tarihi: "2024-03-15" }),
      ornekKunye(2, { daire: "3. Hukuk Dairesi", esas_no: "2023/568", karar_no: "2024/43", karar_tarihi: "2024-03-16" }),
      ornekKunye(3, { daire: "13. Hukuk Dairesi", esas_no: "2023/567", karar_no: "2024/42", karar_tarihi: "2024-03-17" }),
      ornekKunye(4, { daire: "Hukuk Genel Kurulu", esas_no: "2019/1", karar_no: "2020/9", karar_tarihi: "2020-01-31" }),
      ornekKunye(5, { corpus_id: "danistay:55", source: "danistay", daire: "13. Daire", esas_no: "2022/9", karar_no: "2023/8", karar_tarihi: "2024-03-15" }),
      ornekKunye(6, { corpus_id: "aym_bb:u-1", source: "aym_bb", daire: "Birinci Bölüm", esas_no: "2012/388", karar_no: null, karar_tarihi: "2012-12-25" }),
      ornekKunye(7, { corpus_id: "aym_norm:u-2", source: "aym_norm", daire: "", esas_no: "2010/1", karar_no: "2011/2", karar_tarihi: null }),
    ]);
  }
  const kimlikler = (liste: SogukKunye[]): string[] => liste.map((k) => k.corpus_id).sort();

  test("daire_ve_esas_no_kayitli_yazimdan_bagimsiz_bulur", async () => {
    await veriKur();
    for (const daire of ["3. H.D.", "3. Hukuk Dairesi", "3. HUKUK DAİRESİ", "3. hd"]) {
      expect(kimlikler(await sogukKunyeAra(baglam(), { daire, esas_no: "2023/567" }, 10)), daire).toEqual(["yargitay:1001"]);
    }
    // numara yazımı: 2023-567 ve 2023 / 567 korpus biçimine iner.
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023-567" }, 10))).toEqual(["yargitay:1001"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: " 2023 / 567 " }, 10))).toEqual(["yargitay:1001"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023/0567", karar_no: "2024/042" }, 10))).toEqual(["yargitay:1001"]); // başı sıfırlı sıra
    // 13. daire ve 3. daire karışmaz.
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "13. HD", esas_no: "2023/567" }, 10))).toEqual(["yargitay:1003"]);
    // Dönen satır künyenin kendisidir.
    expect((await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023/568" }, 10))[0]).toEqual(ornekKunye(2, { daire: "3. Hukuk Dairesi", esas_no: "2023/568", karar_no: "2024/43", karar_tarihi: "2024-03-16" }));
  });

  test("daire_ve_karar_no_ve_kurul_kisaltmalari", async () => {
    await veriKur();
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", karar_no: "2024/43" }, 10))).toEqual(["yargitay:1002"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "HGK", karar_no: "2020/9" }, 10))).toEqual(["yargitay:1004"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "13. D.", source: "danistay" }, 10))).toEqual(["danistay:55"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "1. Bölüm" }, 10))).toEqual(["aym_bb:u-1"]);
    // yalnız daire: o dairenin kararları.
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD" }, 10))).toEqual(["yargitay:1001", "yargitay:1002"]);
    // daire + esas + karar birlikte.
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023/567", karar_no: "2024/43" }, 10))).toEqual([]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023/567", karar_no: "2024/42" }, 10))).toEqual(["yargitay:1001"]);
  });

  test("tarih_araligi_kaynakla_ve_kaynaksiz_sinirlar_dahil_bos_tarih_haric", async () => {
    await veriKur();
    // sınırlar dahil
    expect(kimlikler(await sogukKunyeAra(baglam(), { source: "yargitay", tarih_bas: "2024-03-15", tarih_bit: "2024-03-16" }, 10))).toEqual(["yargitay:1001", "yargitay:1002"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { source: "yargitay", tarih_bas: "2024-03-16", tarih_bit: "2024-03-16" }, 10))).toEqual(["yargitay:1002"]);
    // kaynaksız: beş kaynağın hepsi; NULL tarihli (aym_norm:u-2) hiçbir aralıkta çıkmaz.
    expect(kimlikler(await sogukKunyeAra(baglam(), { tarih_bas: "2024-03-15", tarih_bit: "2024-03-15" }, 10))).toEqual(["danistay:55", "yargitay:1001"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { tarih_bas: "1990-01-01", tarih_bit: "2030-01-01" }, 10))).toHaveLength(6);
    // daire + tek uçlu tarih
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", tarih_bas: "2024-03-16" }, 10))).toEqual(["yargitay:1002"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { daire: "3. HD", tarih_bit: "2024-03-15" }, 10))).toEqual(["yargitay:1001"]);
    // dairesiz + esas no + dar aralık
    expect(kimlikler(await sogukKunyeAra(baglam(), { esas_no: "2023/567", tarih_bas: "2024-03-01", tarih_bit: "2024-03-31" }, 10))).toEqual(["yargitay:1001", "yargitay:1003"]);
    expect(kimlikler(await sogukKunyeAra(baglam(), { source: "danistay", esas_no: "2023/567", tarih_bas: "2024-03-01", tarih_bit: "2024-03-31" }, 10))).toEqual([]);
    // başlangıç bitişten sonra: boş (SQL çalışmaz)
    expect(await sogukKunyeAra(baglam(), { tarih_bas: "2024-04-01", tarih_bit: "2024-03-01" }, 10)).toEqual([]);
  });

  /** `daireler` × `adet` künye, tek ekleme isteğiyle: her daire `2021/1`…`2021/<adet>` esaslarını taşır. */
  async function cokDaire(daireler: readonly string[], adet: number): Promise<void> {
    const satirlar = daireler.flatMap((d, i) => Array.from({ length: adet }, (_, j) => [`yargitay:${100_000 + i * 1000 + j}`, d, `2021/${j + 1}`, `2022/${j + 1}`]));
    for (let i = 0; i < satirlar.length; i += 1000)
      await SOGUK.prepare(
        `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
         SELECT value ->> 0, 'yargitay', value ->> 1, value ->> 1, value ->> 2, value ->> 3, '2022-05-05', 10, 0, 'yok', 0, 20, '0' FROM json_each(?1)`,
      )
        .bind(JSON.stringify(satirlar.slice(i, i + 1000)))
        .run();
  }

  test("dairesiz numara bütün daire adlarında dizinle aranır: iki numara birlikte tutar; tarih ve kaynak süzer; baştaki sıfır bugünkü kurala uyar", async () => {
    await veriKur();
    const ara = async (f: SogukKunyeFiltresi) => kimlikler(await sogukKunyeAra(baglam(), f, 50));
    expect(await ara({ esas_no: "2023/567" })).toEqual(["yargitay:1001", "yargitay:1003"]);
    expect(await ara({ karar_no: "2024/42" })).toEqual(["yargitay:1001", "yargitay:1003"]);
    for (const esas_no of ["2023/0567", "2023-567", " 2023 / 567 "]) expect(await ara({ esas_no, karar_no: "2024/042" }), esas_no).toEqual(["yargitay:1001", "yargitay:1003"]);
    expect(await ara({ esas_no: "2023/567", karar_no: "2024/43" })).toEqual([]); // iki numara iki ayrı kararın
    expect(await ara({ esas_no: "2023/567", tarih_bas: "2024-03-17" })).toEqual(["yargitay:1003"]);
    expect(await ara({ esas_no: "2023/567", tarih_bit: "2024-03-15" })).toEqual(["yargitay:1001"]);
    expect(await ara({ esas_no: "2022/9", kaynaklar: ["yargitay"] })).toEqual([]);
    expect(await ara({ esas_no: "2022/9", kaynaklar: ["yargitay", "danistay"] })).toEqual(["danistay:55"]);
    expect(await ara({ karar_no: "2023/8", source: "danistay" })).toEqual(["danistay:55"]);
    expect(await ara({ esas_no: "2010/1" })).toEqual(["aym_norm:u-2"]); // adsız daire (`daire_normal = ''`) de taranır
    expect(await ara({ esas_no: "1999/1" })).toEqual([]);
    await SOGUK.prepare("DELETE FROM kunye").run();
    expect(await ara({ esas_no: "2023/567" })).toEqual([]); // boş dizin
  });

  test("dairesiz numara: okunan satır künye sayısıyla değil daire sayısıyla artar ve okuma tahminini aşmaz", async () => {
    const adlar = [...Array.from({ length: 93 }, (_, i) => `${i + 1}-daire`), "hukuk-genel-kurulu", "ceza-genel-kurulu"];
    await cokDaire(adlar, 60);
    const oku = async (f: SogukKunyeFiltresi) => {
      const s = sogukSorguKur(f, 100)!;
      const r = await SOGUK.prepare(s.sql).bind(...s.bag).all();
      return { adet: r.results.length, okunan: r.meta.rows_read as number, tahmin: s.okumaTahmini };
    };
    for (const f of [{ esas_no: "2021/7" }, { karar_no: "2022/7" }, { esas_no: "2021/7", karar_no: "2022/7" }]) {
      const { adet, okunan, tahmin } = await oku(f);
      expect(adet, JSON.stringify(f)).toBe(95);
      expect(okunan, JSON.stringify(f)).toBeLessThan(6 * 95); // 5.700 künye var
      expect(okunan).toBeLessThan(tahmin);
    }
    expect((await oku({ esas_no: "1990/7" })).okunan).toBeLessThan(5 * 95);
  });

  // HGK ve CGK kararı esas numarasının ortasına dairesini de yazar; arşivin künyesi yazmaz.
  test("genel kurul: soruda «2017/(7)22-2122» arşivdeki «2017/2122»dir; başka dairede yazım değişmez", async () => {
    await kunyeleriEkle([
      ornekKunye(1, { corpus_id: "yargitay:1", daire: "Hukuk Genel Kurulu", esas_no: "2017/2122", karar_no: "2020/5" }),
      ornekKunye(2, { corpus_id: "yargitay:2", daire: "Hukuk Genel Kurulu", esas_no: "2017/212", karar_no: "2020/6" }),
      ornekKunye(3, { corpus_id: "yargitay:3", daire: "Ceza Genel Kurulu", esas_no: "2017/2122", karar_no: "2019/5" }),
      ornekKunye(4, { corpus_id: "yargitay:4", daire: "9. Hukuk Dairesi", esas_no: "2017/2122", karar_no: "2018/5" }),
      ornekKunye(5, { corpus_id: "yargitay:5", daire: "9. Hukuk Dairesi", esas_no: "2017/22-2122", karar_no: "2018/6" }),
      ornekKunye(6, { corpus_id: "yargitay:6", daire: "Hukuk Genel Kurulu", esas_no: "2018/2122", karar_no: "2020/5" }),
    ]);
    const ara = async (f: SogukKunyeFiltresi) => kimlikler(await sogukKunyeAra(baglam(), f, 50));
    for (const esas_no of ["2017/2122", "2017/(7)22-2122", "2017/22-2122"]) {
      expect(await ara({ daire: "HGK", esas_no }), esas_no).toEqual(["yargitay:1"]);
      expect(await ara({ daire: "Hukuk Genel Kurulu", esas_no, karar_no: "2020/5", source: "yargitay" }), esas_no).toEqual(["yargitay:1"]);
    }
    expect(await ara({ daire: "CGK", esas_no: "2017/16.MD-2122" })).toEqual(["yargitay:3"]);
    expect(await ara({ daire: "HGK", esas_no: "2017/212" })).toEqual(["yargitay:2"]);
    expect(await ara({ esas_no: "2017/2122" })).toEqual(["yargitay:1", "yargitay:3", "yargitay:4"]);
    expect(await ara({ esas_no: "2017/2122", karar_no: "2019/5" })).toEqual(["yargitay:3"]);
    expect(await ara({ daire: "9. HD", esas_no: "2017/2122" })).toEqual(["yargitay:4"]);
    expect(await ara({ daire: "9. HD", esas_no: "2017/22-2122" })).toEqual(["yargitay:5"]);
    expect(esasNormal("2017/(7)22-02122", "HGK")).toBe("2017/2122");
    expect(esasNormal("2017/(7)22-2122", "9. Hukuk Dairesi")).toBe("2017/(7)22-2122");
    expect(esasNormal("2017/0609", "9. Hukuk Dairesi")).toBe("2017/609");
    expect(esasNormal("2017/000", "HGK")).toBe("2017/0");
    for (const uzun of [`2017/${"0".repeat(200_000)}x`, `2017/(7)22-${"0".repeat(200_000)}x`]) {
      const t = performance.now();
      expect(esasNormal(uzun, "HGK")).toBe(uzun);
      expect(performance.now() - t).toBeLessThan(500);
    }
  });

  test("sinir_uygulanir_ve_azami_degere_kirpilir", async () => {
    const liste = Array.from({ length: SOGUK_SINIR_AZAMI + 20 }, (_, i) => ornekKunye(i, { esas_no: `2023/${i}`, karar_tarihi: "2024-05-05" }));
    for (let i = 0; i < liste.length; i += 40) await SOGUK.batch(liste.slice(i, i + 40).map((k) => SOGUK.prepare("INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)").bind(k.corpus_id, k.source, k.daire, daireNormal(k.daire), k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, k.paket, k.ofset, k.uzunluk, k.raw_sha256)));
    expect(await sogukKunyeAra(baglam(), { daire: "3. HD" }, 3)).toHaveLength(3);
    expect(await sogukKunyeAra(baglam(), { daire: "3. HD" }, 1)).toHaveLength(1);
    expect(await sogukKunyeAra(baglam(), { daire: "3. HD" }, 100_000)).toHaveLength(SOGUK_SINIR_AZAMI);
  });

  test("anahtara_inmeyen_daire_bos_adli_kayitlari_getirmez", async () => {
    await veriKur(); // aym_norm:u-2 `daire_normal = ''`
    for (const daire of ["---", "...", "()"]) expect(await sogukKunyeAra(baglam(), { daire }, 10), daire).toEqual([]);
    expect(sogukSorguKur({ daire: "---" }, 10)).toBeNull();
  });

  test("girdi_baglama_ile_gecer_enjeksiyon_calismaz", async () => {
    await veriKur();
    for (const daire of ["' OR 1=1 --", "3. HD'; DROP TABLE kunye; --", "x\" OR \"1\"=\"1"]) expect(await sogukKunyeAra(baglam(), { daire }, 10)).toEqual([]);
    expect(await sogukKunyeAra(baglam(), { daire: "3. HD", esas_no: "2023/567' OR '1'='1" }, 10)).toEqual([]);
    expect(await sogukKunyeAra(baglam(), { source: "yargitay' OR '1'='1", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31" }, 10)).toEqual([]);
    expect((await SOGUK.prepare("SELECT COUNT(*) AS n FROM kunye").first<{ n: number }>())!.n).toBe(7); // tablo yerinde
  });

  test("desteklenmeyen_birlesimler_dizinsiz_taramaya_donmez", async () => {
    const reddedilen: Array<[string, SogukKunyeFiltresi, SogukSorguHatasi["neden"]]> = [
      ["bos", {}, "bos_filtre"],
      ["yalniz_bosluk", { daire: "  ", esas_no: "" }, "bos_filtre"],
      ["yalniz_kaynak", { source: "yargitay" }, "dizin_yok"],
      ["tek_uclu_tarih_dairesiz_bas", { tarih_bas: "2024-01-01" }, "dizin_yok"],
      ["tek_uclu_tarih_dairesiz_bit", { tarih_bit: "2024-01-01" }, "dizin_yok"],
      ["gecersiz_tarih_ay", { daire: "3. HD", tarih_bas: "2024-13-01" }, "tarih_gecersiz"],
      ["gecersiz_tarih_gun", { daire: "3. HD", tarih_bit: "2023-02-29" }, "tarih_gecersiz"],
      ["gecersiz_tarih_bicim", { daire: "3. HD", tarih_bas: "15.03.2024" }, "tarih_gecersiz"],
    ];
    for (const [ad, f, neden] of reddedilen) {
      const hata = await hataAl(sogukKunyeAra(baglam(), f, 10));
      expect(hata, ad).toBeInstanceOf(SogukSorguHatasi);
      expect(hata, ad).toBeInstanceOf(RangeError);
      expect((hata as SogukSorguHatasi).neden, ad).toBe(neden);
      expect(sogukSorguDestekleniyorMu(f), ad).toBe(false);
    }
    // desteklenenler: numara dairesiz de, tek uçlu ya da geniş tarihle de dizinle aranır
    for (const f of [{ esas_no: "2023/1" }, { karar_no: "2024/42" }, { source: "yargitay", esas_no: "2023/567" }, { esas_no: "2023/1", tarih_bas: "2023-01-01" }, { karar_no: "2024/1", tarih_bas: "2013-01-01", tarih_bit: "2024-01-03" }, { daire: "3. HD" }, { daire: "3. HD", esas_no: "2023/1" }, { source: "yargitay", tarih_bas: "2024-01-01", tarih_bit: "2024-01-02" }, { tarih_bas: "2024-01-01", tarih_bit: "2025-01-01" }]) {
      expect(sogukSorguDestekleniyorMu(f), JSON.stringify(f)).toBe(true);
    }
    // sınır geçersiz
    for (const sinir of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const hata = await hataAl(sogukKunyeAra(baglam(), { daire: "3. HD" }, sinir));
      expect((hata as SogukSorguHatasi).neden).toBe("sinir_gecersiz");
    }
  });

  test("filtre_alanlari_256_karakter_tavani_girdi_hatasi_sorgu_yapilmaz", async () => {
    // Görev 12a ek 6 (Task 7 Minor 5): çok uzun filtre D1 parametre hatası olarak değil, açık `SogukSorguHatasi` (RangeError) olarak yüzeye çıkar; D1'e HİÇ gidilmez.
    expect(SOGUK_FILTRE_AZAMI_KARAKTER).toBe(256);
    const uzun = "a".repeat(257);
    const tam = "a".repeat(256);
    const alanlar: Array<keyof SogukKunyeFiltresi> = ["daire", "esas_no", "karar_no", "source", "tarih_bas", "tarih_bit"];
    const prepare = vi.spyOn(SOGUK, "prepare");
    for (const alan of alanlar) {
      const f: SogukKunyeFiltresi = { daire: "3. HD", [alan]: uzun };
      const hata = await hataAl(sogukKunyeAra(baglam(), f, 10));
      expect(hata, alan).toBeInstanceOf(SogukSorguHatasi);
      expect(hata, alan).toBeInstanceOf(RangeError);
      expect((hata as SogukSorguHatasi).neden, alan).toBe("alan_cok_uzun");
      expect(() => sogukSorguKur(f, 10), alan).toThrow(SogukSorguHatasi);
      expect(sogukSorguDestekleniyorMu(f), alan).toBe(false);
    }
    expect(prepare).not.toHaveBeenCalled(); // sorgu yapılmadı
    // Kırpılmış uzunluk sayılır (baştaki/sondaki boşluk uzunluğa girmez); tam 256 karakter kabul edilir.
    expect(sogukSorguDestekleniyorMu({ daire: `   ${tam}   ` })).toBe(true);
    expect(sogukSorguKur({ daire: "3. HD", esas_no: tam }, 10)).not.toBeNull();
    // Uzun ama boşluktan ibaret alan "verilmemiş" sayılır (uzunluk hatası değil).
    expect(sogukSorguDestekleniyorMu({ daire: "3. HD", esas_no: " ".repeat(300) })).toBe(true);
    // Kod noktası ölçülür (vekil çifti 1 sayılır): 256 emoji kabul, 257 ret.
    expect(sogukSorguDestekleniyorMu({ daire: "😀".repeat(256) })).toBe(true);
    expect(sogukSorguDestekleniyorMu({ daire: "😀".repeat(257) })).toBe(false);
    prepare.mockRestore();
  });

  test("sogukKunyeGetir_birincil_anahtarla", async () => {
    await veriKur();
    expect((await sogukKunyeGetir(baglam(), "yargitay:1001"))?.esas_no).toBe("2023/567");
    expect(await sogukKunyeGetir(baglam(), "yargitay:yok")).toBeNull();
    expect(await sogukKunyeGetir(baglam(), "")).toBeNull();
    // NULL alanlar null döner.
    const bb = await sogukKunyeGetir(baglam(), "aym_bb:u-1");
    expect(bb?.karar_no).toBeNull();
    expect((await sogukKunyeGetir(baglam(), "aym_norm:u-2"))?.karar_tarihi).toBeNull();
  });
});

// --- metin ve sıcağa alma ----------------------------------------------------------------------------------------

describe("sogukMetinGetir / sogukKarariGetir", () => {
  const METINLER = [
    "birinci karar: Yargıtay 3. Hukuk Dairesi — ÇAĞRI, ığdır, ŞÜPHE, İSTİSNA.",
    "ikinci karar (hedef): kira bedelinin tespiti; ıİ çğ öü şŞ; tırnak “çift” ve ‘tek’; emoji 😀.",
    "üçüncü karar [TCKN] [IBAN] maskeli ifadeler içerir.",
  ];

  test("soguk_metin_tek_aralik_okumasiyla_gelir", async () => {
    const { kunyeler: ks } = await paketKur("t7-metin-paketi", METINLER);
    await kunyeleriEkle(ks);
    const cagrilar: R2Cagrisi[] = [];
    const sonuc = await sogukKarariGetir(baglam(izleyenKova(cagrilar)), ks[1]!.corpus_id);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.metin).toBe(METINLER[1]);
    expect(sonuc!.kunye).toEqual(ks[1]);
    // Paketin kalanı okunmadı: tek GET, yalnız hedef üyenin aralığı, `head` yok.
    expect(cagrilar).toEqual([{ yontem: "get", anahtar: "t7-metin-paketi", secenek: { range: { offset: ks[1]!.ofset, length: ks[1]!.uzunluk } } }]);
    // Üç üye de kendi aralığından açılır.
    for (const [i, k] of ks.entries()) expect(await sogukMetinGetir(baglam(), k)).toBe(METINLER[i]);
  });

  test("bilinmeyen_kimlik_null_doner_ve_r2ye_gitmez", async () => {
    const cagrilar: R2Cagrisi[] = [];
    expect(await sogukKarariGetir(baglam(izleyenKova(cagrilar)), "yargitay:yok")).toBeNull();
    expect(await sogukKarariGetir(baglam(izleyenKova(cagrilar)), "")).toBeNull();
    expect(cagrilar).toEqual([]);
  });

  test("1_25M_karakterlik_karar_uctan_uca_bayt_tam", async () => {
    const buyuk = sozde(1_250_000, "abcçdefgğhıijklmnoöprsştuüvyz ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ  .,;\n", 3);
    const { kunyeler: ks } = await paketKur("t7-buyuk-karar", ["önce", buyuk, "sonra"]);
    await kunyeleriEkle(ks);
    expect(ks[1]!.uzunluk).toBeLessThan(UYE_AZAMI_BAYT);
    const sonuc = await sogukKarariGetir(baglam(), ks[1]!.corpus_id);
    expect(sonuc!.metin.length).toBe(1_250_000);
    expect(sonuc!.metin === buyuk).toBe(true);
  });

  test("bozuk_uye_hata", async () => {
    const { kunyeler: ks, bayt } = await paketKur("t7-bozuk-paket", METINLER);
    await kunyeleriEkle(ks);
    // Orta üyenin ortasındaki bir baytı boz ve paketi yeniden yaz.
    const bozuk = bayt.slice();
    bozuk[ks[1]!.ofset + Math.floor(ks[1]!.uzunluk / 2)]! ^= 0xff;
    await R2.put("t7-bozuk-paket", bozuk);

    const hata = await hataAl(sogukKarariGetir(baglam(), ks[1]!.corpus_id));
    expect(paketHatasi(hata)).toEqual({ sebep: "ayristirma", ayrinti: "arsiv_paket", durum: "kaynak_erisilemedi" });
    expect((hata as Error).message).toBe("ayristirma: arsiv_paket");
    // Komşu üyeler etkilenmez.
    expect((await sogukKarariGetir(baglam(), ks[0]!.corpus_id))!.metin).toBe(METINLER[0]);
    expect((await sogukKarariGetir(baglam(), ks[2]!.corpus_id))!.metin).toBe(METINLER[2]);
  });

  test("kunye_uye_butunlugu_raw_sha256_uyusmazligi_arsiv_bozulmasidir_ve_sicaga_alinmaz", async () => {
    // Görev 12a ek 4 (Task 7 Minor 1): geçerli ama YANLIŞ adreste duran üye (örn. paket anahtarı künyelerden sonra yeniden yazıldı) başka kararın metni olarak dönmez.
    const { kunyeler: ks } = await paketKur("t12a-ozet-paketi", METINLER);
    const yanlisOzet = { ...ks[1]!, raw_sha256: ks[0]!.raw_sha256 }; // künye 1, üye 0'ın özetini taşıyor
    await kunyeleriEkle([ks[0]!, yanlisOzet, ks[2]!]);
    const sicagaAl = vi.fn(async () => undefined);
    const hata = await hataAl(sogukKarariGetir(baglam(), yanlisOzet.corpus_id, { sicagaAl }));
    // Arşiv bozulması `kaynak_erisilemedi(arsiv)` sınıfındadır (ayristirma/arsiv_paket), kaynak sapması DEĞİL: canlı kaynak sağlığına karışmaz.
    expect(paketHatasi(hata)).toEqual({ sebep: "ayristirma", ayrinti: "arsiv_paket", durum: "kaynak_erisilemedi" });
    expect((hata as Error).message).toBe("ayristirma: arsiv_paket"); // ileti sabit: ne metin ne özet
    expect(sicagaAl).not.toHaveBeenCalled();
    // Sağlam künyeler etkilenmez; `sogukMetinGetir` özeti doğrulamaz (özeti çağıran doğrular: korpus içe aktarma `ozet_uyusmuyor`).
    expect((await sogukKarariGetir(baglam(), ks[0]!.corpus_id))!.metin).toBe(METINLER[0]);
    expect(await sogukMetinGetir(baglam(), yanlisOzet)).toBe(METINLER[1]);
  });

  test("bos_uye_ama_metin_uzunlugu_pozitif_bozuk_sayilir", async () => {
    // Task 7 Minor 1 ("add now"): geçerli ama boş üye, künye uzunluğu > 0 diyorsa başka bir adrese kaymıştır.
    const { kunyeler: ks } = await paketKur("t12a-bos-uye", ["", "dolu karar metni"]);
    expect(await sogukMetinGetir(baglam(), { ...ks[0]!, metin_uzunlugu: 0 })).toBe(""); // gerçekten boş karar: sorun yok
    const hata = await hataAl(sogukMetinGetir(baglam(), { ...ks[0]!, metin_uzunlugu: 10 }));
    expect(paketHatasi(hata)).toEqual({ sebep: "ayristirma", ayrinti: "arsiv_paket", durum: "kaynak_erisilemedi" });
  });

  test("yanlis_kunye_araligi_bozuk_sayilir", async () => {
    const { kunyeler: ks } = await paketKur("t7-aralik-paketi", METINLER);
    const k = ks[1]!;
    const bozuklar: Array<[string, SogukKunye]> = [
      ["bir_bayt_kayik", { ...k, ofset: k.ofset + 1 }],
      ["kisa_uzunluk", { ...k, uzunluk: k.uzunluk - 3 }],
      ["komsuya_tasan_uzunluk", { ...k, uzunluk: k.uzunluk + ks[2]!.uzunluk }],
      ["paket_sonunu_asan_uzunluk", { ...k, ofset: ks[2]!.ofset, uzunluk: ks[2]!.uzunluk + 50 }],
      ["paket_disinda_ofset", { ...k, ofset: 10_000_000 }],
    ];
    for (const [ad, kk] of bozuklar) {
      const hata = await hataAl(sogukMetinGetir(baglam(), kk));
      expect(paketHatasi(hata), ad).toEqual({ sebep: "ayristirma", ayrinti: "arsiv_paket", durum: "kaynak_erisilemedi" });
    }
  });

  test("gecersiz_ofset_uzunluk_r2ye_gitmeden_reddedilir", async () => {
    const k = ornekKunye(1, { paket: "t7-herhangi" });
    const cagrilar: R2Cagrisi[] = [];
    const baglamIzli = baglam(izleyenKova(cagrilar));
    const gecersizler: Array<Partial<SogukKunye>> = [
      { ofset: -1 }, { ofset: 1.5 }, { ofset: Number.NaN }, { ofset: Number.MAX_SAFE_INTEGER + 2 },
      { uzunluk: 0 }, { uzunluk: -5 }, { uzunluk: 2.5 }, { uzunluk: UYE_AZAMI_BAYT + 1 }, { paket: "" },
    ];
    for (const g of gecersizler) expect(paketHatasi(await hataAl(sogukMetinGetir(baglamIzli, { ...k, ...g }))), JSON.stringify(g)).toMatchObject({ sebep: "ayristirma", ayrinti: "arsiv_paket" });
    expect(cagrilar).toEqual([]);
  });

  test("paket_nesnesi_yok_arsiv_paket_yok", async () => {
    const { kunyeler: ks } = await paketKur("t7-silinecek", METINLER);
    await kunyeleriEkle(ks);
    await R2.delete("t7-silinecek");
    const hata = await hataAl(sogukKarariGetir(baglam(), ks[0]!.corpus_id));
    expect(paketHatasi(hata)).toEqual({ sebep: "indeks_yok", ayrinti: "arsiv_paket_yok", durum: "kaynak_erisilemedi" });
    // Hiç yazılmamış paket adı da aynı.
    expect(paketHatasi(await hataAl(sogukMetinGetir(baglam(), ornekKunye(1, { paket: "t7-hic-yazilmadi" }))))).toMatchObject({ sebep: "indeks_yok", ayrinti: "arsiv_paket_yok" });
  });

  test("r2_hatasi_siniflandirilir_ve_ileti_sizdirmaz", async () => {
    const GIZLI = "GİZLİ-R2-İLETİSİ-anahtar-adı";
    const k = ornekKunye(1, { paket: "t7-r2-hata", ofset: 0, uzunluk: 100 });
    const kova = (get: () => Promise<unknown>, head: () => Promise<unknown>): R2Bucket => ({ get, head }) as unknown as R2Bucket;

    // get da head de düşüyor: geçici R2 hatası.
    const gecici = await hataAl(sogukMetinGetir(baglam(kova(() => Promise.reject(new Error(GIZLI)), () => Promise.reject(new Error(GIZLI)))), k));
    expect(paketHatasi(gecici)).toEqual({ sebep: "baglanti_kesildi", ayrinti: "arsiv_paket_r2", durum: "kaynak_erisilemedi" });
    expect((gecici as Error).message).not.toContain("GİZLİ");

    // get düşüyor, head nesne yok diyor.
    expect(paketHatasi(await hataAl(sogukMetinGetir(baglam(kova(() => Promise.reject(new Error(GIZLI)), () => Promise.resolve(null))), k)))).toMatchObject({ sebep: "indeks_yok", ayrinti: "arsiv_paket_yok" });

    // get düşüyor, nesne var ama aralık nesnenin dışında: künye tutarsız.
    expect(paketHatasi(await hataAl(sogukMetinGetir(baglam(kova(() => Promise.reject(new Error(GIZLI)), () => Promise.resolve({ size: 50 }))), k)))).toMatchObject({ sebep: "ayristirma", ayrinti: "arsiv_paket" });

    // get düşüyor, nesne yeterince büyük: R2 geçici hata.
    expect(paketHatasi(await hataAl(sogukMetinGetir(baglam(kova(() => Promise.reject(new Error(GIZLI)), () => Promise.resolve({ size: 5000 }))), k)))).toMatchObject({ sebep: "baglanti_kesildi", ayrinti: "arsiv_paket_r2" });

    // gövde okuması (arrayBuffer) düşerse de aynı sınıflandırma.
    const govdeHata = kova(() => Promise.resolve({ arrayBuffer: () => Promise.reject(new Error(GIZLI)) }), () => Promise.resolve({ size: 5000 }));
    expect(paketHatasi(await hataAl(sogukMetinGetir(baglam(govdeHata), k)))).toMatchObject({ sebep: "baglanti_kesildi", ayrinti: "arsiv_paket_r2" });
  });

  test("soguk_okunan_sicaga_alinir", async () => {
    const { kunyeler: ks } = await paketKur("t7-sicak-paket", METINLER);
    await kunyeleriEkle(ks);
    const cagrilar: Array<{ k: SogukKunye; metin: string }> = [];
    const arkaPlan: Array<Promise<void>> = [];
    const sonuc = await sogukKarariGetir(baglam(), ks[1]!.corpus_id, {
      sicagaAl: async (k, metin) => {
        cagrilar.push({ k, metin });
      },
      arkaPlan: (is) => arkaPlan.push(is),
    });
    expect(sonuc!.metin).toBe(METINLER[1]);
    expect(arkaPlan).toHaveLength(1);
    await arkaPlan[0]; // arka plan işi hatasız biter
    expect(cagrilar).toEqual([{ k: ks[1], metin: METINLER[1] }]);

    // `arkaPlan` verilmese de iş beklenmeden başlar ve biter.
    const ikinci: string[] = [];
    await sogukKarariGetir(baglam(), ks[2]!.corpus_id, { sicagaAl: async (_k, metin) => void ikinci.push(metin) });
    await vi.waitFor(() => expect(ikinci).toEqual([METINLER[2]]));
  });

  test("sicaga_alma_sonucu_beklenmez_sonuc_hemen_doner", async () => {
    const { kunyeler: ks } = await paketKur("t7-bekleme-paketi", METINLER);
    await kunyeleriEkle(ks);
    let kapi!: () => void;
    const acik = new Promise<void>((coz) => (kapi = coz));
    let bitti = false;
    const sonuc = await sogukKarariGetir(baglam(), ks[0]!.corpus_id, {
      sicagaAl: async () => {
        await acik;
        bitti = true;
      },
    });
    expect(sonuc!.metin).toBe(METINLER[0]);
    expect(bitti).toBe(false); // sıcağa alma sürerken sonuç döndü
    kapi();
    await vi.waitFor(() => expect(bitti).toBe(true));
  });

  test("sicaga_alma_hatasi_yutulur_ve_yalniz_kimlikle_gunluge_yazilir", async () => {
    const GIZLI = "HASSAS-HATA-ILETISI";
    const { kunyeler: ks } = await paketKur("t7-hata-paketi", METINLER);
    await kunyeleriEkle(ks);
    const gunluk = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const arkaPlan: Array<Promise<void>> = [];

    // (a) reddedilen söz, (b) eşzamanlı fırlatan işlev, (c) metin taşıyan hata iletisi
    const secenekler = [
      { sicagaAl: () => Promise.reject(new Error(`${GIZLI} ${METINLER[0]}`)) },
      { sicagaAl: (() => { throw new Error(`${GIZLI} ${METINLER[0]}`); }) as unknown as () => Promise<void> },
    ];
    for (const s of secenekler) {
      const sonuc = await sogukKarariGetir(baglam(), ks[0]!.corpus_id, { ...s, arkaPlan: (is) => arkaPlan.push(is) });
      expect(sonuc!.metin).toBe(METINLER[0]); // hata sonucu bozmaz
    }
    await Promise.all(arkaPlan); // asla reddedilmez
    expect(gunluk).toHaveBeenCalledTimes(2);
    for (const cagri of gunluk.mock.calls) {
      const satir = String(cagri[0]);
      expect(JSON.parse(satir)).toMatchObject({ olay: "soguk_sicaga_alma_hatasi", corpus_id: ks[0]!.corpus_id });
      expect(satir).not.toContain(GIZLI);
      expect(satir).not.toContain("karar"); // metinden hiçbir parça
      expect(cagri).toHaveLength(1);
    }

    // arkaPlan kaydı (waitUntil) fırlatsa da sonuç döner.
    const sonuc = await sogukKarariGetir(baglam(), ks[1]!.corpus_id, {
      sicagaAl: async () => undefined,
      arkaPlan: () => {
        throw new Error("waitUntil kapalı");
      },
    });
    expect(sonuc!.metin).toBe(METINLER[1]);
  });

  test("metin_okunamazsa_sicaga_alinmaz", async () => {
    const { kunyeler: ks } = await paketKur("t7-yok-sayilan", METINLER);
    await kunyeleriEkle(ks);
    await R2.delete("t7-yok-sayilan");
    const sicagaAl = vi.fn(async () => undefined);
    await hataAl(sogukKarariGetir(baglam(), ks[0]!.corpus_id, { sicagaAl }));
    expect(await sogukKarariGetir(baglam(), "yargitay:yok", { sicagaAl })).toBeNull();
    expect(sicagaAl).not.toHaveBeenCalled();
  });
});

// --- korpus künyesi → zarf ---------------------------------------------------------------------------------------

describe("korpusKunyesi", () => {
  const ORNEKLER: Record<(typeof KORPUS_KAYNAKLARI)[number], SogukKunye> = {
    yargitay: ornekKunye(1, { corpus_id: "yargitay:1007539600", daire: "Hukuk Genel Kurulu", esas_no: "2023/567", karar_no: "2024/42", karar_tarihi: "2024-01-31" }),
    danistay: ornekKunye(2, { corpus_id: "danistay:2001", source: "danistay", daire: "13. Daire", esas_no: "2022/9", karar_no: "2023/8", karar_tarihi: "2023-05-04" }),
    emsal: ornekKunye(3, { corpus_id: "emsal:3001", source: "emsal", daire: "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", esas_no: "2021/100", karar_no: "2022/200", karar_tarihi: "2022-06-01" }),
    aym_norm: ornekKunye(4, { corpus_id: "aym_norm:9041a7a1-6cdc", source: "aym_norm", daire: "", esas_no: "2012/30", karar_no: "2013/40", karar_tarihi: "2013-02-02" }),
    aym_bb: ornekKunye(5, { corpus_id: "aym_bb:9041a7a1-aaaa", source: "aym_bb", daire: "Birinci Bölüm", esas_no: "2012/388", karar_no: null, karar_tarihi: "2012-12-25" }),
  };

  test("korpus_kunyesi_semaya_uyar", () => {
    for (const kaynak of KORPUS_KAYNAKLARI) {
      const k = ORNEKLER[kaynak];
      const kunye = korpusKunyesi(k);
      // Şema (strictObject + alan kuralları) geçer ve çıktı kararlıdır.
      expect(Kunye.parse(kunye), kaynak).toEqual(kunye);
      expect(kunye.resmi_link.trim(), kaynak).not.toBe("");
      expect(kunye.resmi_link, kaynak).toBe(KORPUS_ARAMA_SAYFASI[kaynak]);
      expect(kunye.resmi_link_turu, kaynak).toBe("arama_sayfasi"); // Görev 12a ek 3: tek alan, `Kunye.resmi_link_turu`
      expect(kunye.kimlik, kaynak).toBe(`korpus:${k.corpus_id}`);
      expect(kunye.kaynak).toBe("korpus");
      expect(kunye.tip).toBe("karar");
      expect(kunye.esas_no).toBe(k.esas_no);
      expect(kunye.karar_no).toBe(k.karar_no);
      expect(kunye.karar_tarihi).toBe(k.karar_tarihi);
      expect(kunye.es_kimlikler).toEqual([]);
      expect([kunye.validity_signal, kunye.bayatlik, kunye.consensus_signal]).toEqual([null, null, null]);
    }
  });

  test("tr_uri_canli_kunyeyle_ayni_uretici_ve_ayni_adres", () => {
    expect(korpusKunyesi(ORNEKLER.yargitay)).toMatchObject({ tur: "YARGITAY", mahkeme: "Yargıtay", daire: "Hukuk Genel Kurulu", tr_uri: "tr://yargitay/hukuk-genel-kurulu/2023-567/2024-42" });
    expect(korpusKunyesi(ORNEKLER.danistay)).toMatchObject({ tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "13. Daire", tr_uri: "tr://danistay/13-daire/2022-9/2023-8" });
    expect(korpusKunyesi(ORNEKLER.aym_norm)).toMatchObject({ tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null, tr_uri: "tr://aym/norm/2012-30" });
    expect(korpusKunyesi(ORNEKLER.aym_bb)).toMatchObject({ tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm", karar_no: null, tr_uri: "tr://aym/bireysel/2012-388" });
    // emsal: adres tahmin edilmez; mahkeme tam ad, daire yok.
    expect(korpusKunyesi(ORNEKLER.emsal)).toMatchObject({ tur: "EMSAL", mahkeme: "İstanbul Bölge Adliye Mahkemesi 13. Hukuk Dairesi", daire: null, tr_uri: null });

    // Canlı (Bedesten/Yargıtay/AYM) künye fixture'ları: aynı alanlardan kurulan korpus künyesi AYNI tr:// adresini üretir.
    let sayi = 0;
    for (const satir of kunyeler.satirlar) {
      const s = satir.sonuc as { tip: string; tur: string; daire: string | null; esas_no: string; karar_no: string | null; tr_uri: string | null };
      if (s.tip !== "karar" || s.tr_uri === null) continue;
      const source = s.tur.startsWith("DANISTAY") ? "danistay" : s.tur === "AYM_NORM" ? "aym_norm" : s.tur === "AYM_BIREYSEL" ? "aym_bb" : /^(YARGITAY|KYB)/.test(s.tur) ? "yargitay" : null;
      if (source === null) continue; // yerel/istinaf: korpusta `emsal` (adres türetilmez)
      const k = ornekKunye(0, { corpus_id: `${source}:1`, source, daire: s.daire ?? "", esas_no: s.esas_no, karar_no: s.karar_no });
      expect(korpusKunyesi(k).tr_uri, `${s.tur} ${s.daire} ${s.esas_no}`).toBe(s.tr_uri);
      sayi++;
    }
    expect(sayi).toBeGreaterThanOrEqual(10);
    // Her daire yazımı için kararUri ile birebir.
    for (const daire of ["12. Hukuk Dairesi", "(Kapatılan) 15. Ceza Dairesi", "Ceza Daireleri Başkanlar Kurulu", "İçtihadı Birleştirme Büyük Genel Kurulu"]) {
      const k = ornekKunye(1, { daire, esas_no: "2020/12", karar_no: "2021/34" });
      expect(korpusKunyesi(k).tr_uri).toBe(kararUri("yargitay", daire, "2020/12", "2021/34"));
      expect(korpusKunyesi(k).tr_uri).toBe(`tr://yargitay/${daireNormal(daire)}/2020-12/2021-34`);
    }
  });

  test("tr_uri_uretilemiyorsa_null_ve_sema_yine_gecer", () => {
    const eksikler: Array<[string, Partial<SogukKunye>]> = [
      ["daire_bos", { daire: "" }],
      ["daire_yalniz_bosluk", { daire: "   " }],
      ["karar_no_yok", { karar_no: null }],
      ["esas_no_bicimi_bozuk", { esas_no: "123" }],
      ["bos_numara", { esas_no: "" }],
    ];
    for (const [ad, ozel] of eksikler) {
      const kunye = korpusKunyesi(ornekKunye(1, ozel));
      expect(kunye.tr_uri, ad).toBeNull();
      expect(() => Kunye.parse(kunye), ad).not.toThrow();
    }
    // AYM bireysel: karar numarası yokken adres esas numarasından kurulur.
    expect(korpusKunyesi(ornekKunye(1, { source: "aym_bb", corpus_id: "aym_bb:x", daire: "İkinci Bölüm", esas_no: "2013/9", karar_no: null })).tr_uri).toBe("tr://aym/bireysel/2013-9");
  });

  test("gecersiz_tarih_null_olur_sema_gecer", () => {
    for (const tarih of ["2024-02-30", "2024-13-01", "15.03.2024", "", "0000-00-00"]) {
      const kunye = korpusKunyesi(ornekKunye(1, { karar_tarihi: tarih }));
      expect(kunye.karar_tarihi, tarih).toBeNull();
    }
    expect(korpusKunyesi(ornekKunye(1, { karar_tarihi: null })).karar_tarihi).toBeNull();
  });

  test("künyedeki görünmez karakter atılır: adres kurulur, yanıta sızmaz", () => {
    const temiz = korpusKunyesi(ornekKunye(1, { source: "yargitay", corpus_id: "yargitay:x", daire: "3. Hukuk Dairesi", esas_no: "2023/555", karar_no: "2024/42" }));
    const kirli = korpusKunyesi(ornekKunye(1, { source: "yargitay", corpus_id: "yargitay:x", daire: "3. Hukuk\u200e Dairesi", esas_no: "2023/\u200e555", karar_no: "2024/42\u{e0061}" }));
    expect(kirli).toEqual(temiz);
    expect(kirli.tr_uri).toBe("tr://yargitay/3-hukuk-dairesi/2023-555/2024-42");
  });

  test("resmi_link_kurali_belge_linki_yalniz_bedesten_kaynaklarinda", () => {
    expect(KORPUS_LINK_KURALI).toEqual({ yargitay: "arama_sayfasi", danistay: "arama_sayfasi", emsal: "arama_sayfasi", aym_norm: "arama_sayfasi", aym_bb: "arama_sayfasi" });
    expect(Object.isFrozen(KORPUS_LINK_KURALI)).toBe(true);
    expect(Object.isFrozen(KORPUS_ARAMA_SAYFASI)).toBe(true);
    // `bedesten` kuralı: belge sayfası (document_id = corpus_id'nin kaynaktan sonraki parçası).
    const yarg = korpusKunyesi(ORNEKLER.yargitay, "bedesten");
    expect(yarg.resmi_link).toBe("https://mevzuat.adalet.gov.tr/ictihat/1007539600");
    expect(yarg.resmi_link_turu).toBe("belge");
    expect(korpusKunyesi(ORNEKLER.emsal, "bedesten").resmi_link).toBe("https://mevzuat.adalet.gov.tr/ictihat/3001");
    // AYM'nin kararı Bedesten'de değildir: kural ne olursa olsun arama sayfası.
    for (const kaynak of ["aym_norm", "aym_bb"] as const) {
      const r = korpusKunyesi(ORNEKLER[kaynak], "bedesten");
      expect(r.resmi_link).toBe(AYM_KARARLAR_ADRESI);
      expect(r.resmi_link_turu).toBe("arama_sayfasi");
    }
    // `corpus_id` kaynak önekini taşımıyorsa belge kimliği çıkarılamaz: arama sayfası.
    const oneksiz = korpusKunyesi(ornekKunye(1, { corpus_id: "1007539600" }), "bedesten");
    expect(oneksiz.resmi_link).toBe(BEDESTEN_ICTIHAT_ADRESI);
    expect(oneksiz.resmi_link_turu).toBe("arama_sayfasi");
    // Açık `arama_sayfasi` ve varsayılan aynıdır; her sonuç şemaya uyar.
    expect(korpusKunyesi(ORNEKLER.yargitay, "arama_sayfasi")).toEqual(korpusKunyesi(ORNEKLER.yargitay));
    expect(() => Kunye.parse(yarg)).not.toThrow();
  });

  test("resmi_arama_sayfalari_mevcut_adaptor_adreslerinden_turemis", () => {
    expect(RESMI_LINK_SABLONU).toBe(`${BEDESTEN_ICTIHAT_ADRESI}/{document_id}`);
    expect(AYM_KARARLAR_ADRESI).toBe(`${AYM_TABAN_URL}/`);
    for (const kaynak of KORPUS_KAYNAKLARI) expect(new URL(KORPUS_ARAMA_SAYFASI[kaynak]).protocol).toBe("https:");
  });

  test("bilinmeyen_kaynak_ve_gecersiz_belge_kimligi", () => {
    expect(() => korpusKunyesi(ornekKunye(1, { source: "baska" }))).toThrow("korpus_kaynagi_bilinmiyor");
    // Belge kimliği URL'ye güvenle girer (kaçışlanır).
    const r = korpusKunyesi(ornekKunye(1, { corpus_id: "yargitay:a/b?c#d" }), "bedesten");
    expect(r.resmi_link).toBe("https://mevzuat.adalet.gov.tr/ictihat/a%2Fb%3Fc%23d");
    expect(() => Kunye.parse(r)).not.toThrow();
  });
});
