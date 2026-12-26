// Sıcak depo (Görev 5): src/arsiv/sicak-depo.ts, workerd'de gerçek yerel D1 üzerinde (göçleri test/yardimci/arsiv-gocleri.ts uygular). Gömme ve Vectorize sahtedir; ağ yoktur.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kotaAyir, kotaDurumu, type TavanGecersiz } from "../../src/arsiv/kota";
import { KOKLEYICI_SURUMU, ftsSorgusu } from "../../src/arsiv/normal";
import {
  ISLEME_SURUMU,
  MAKS_METIN_KARAKTER,
  PARCA_SATIRI,
  VEKTOR_DIZINI_SATIRI,
  SICAK_TAVAN_BAYRAGI,
  SOGUK_BOYUT_SATIRI,
  SOGUK_PLAN_BAYT,
  SICAK_TAVAN_UYARISI,
  belgeKimligi,
  belgeYaz,
  kunyeMaskele,
  sicakBelgeGetir,
  sicakTavanDurumu,
  type BelgeYazGirdisi,
  type BelgeYazSonucu,
} from "../../src/arsiv/sicak-depo";
import { D1_DEPOLAMA_TAVANI_BAYT, D1_YAZMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import { donemBasi } from "../../src/arsiv/kota";
import { GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { Kunye, type Sonuc } from "../../src/tipler";
import {
  DB,
  KANUN_METNI,
  KARAR_METNI,
  SAAT,
  ZAMAN,
  ZAMAN_UTC,
  adressizKarar,
  baglamEnv,
  belge,
  hataliDb,
  izlenenDb,
  kanun,
  karar,
  rgKalemi,
  sahteBaglam,
  temizle,
} from "./sicak-ortak";

beforeEach(temizle);
afterEach(() => {
  vi.restoreAllMocks();
});

const ab = sahteBaglam();

async function yaz(kunye: Sonuc & { kaynak: string }, metin: string, ozel: Partial<BelgeYazGirdisi> = {}, baglam = ab, tavanlar?: TavanGecersiz) {
  const girdi: BelgeYazGirdisi = {
    belge: await belge(kunye as Kunye, metin),
    kaynak: kunye.kaynak,
    kaynak_kolu: "canli",
    tamlik: "tam",
    alinma_zamani: ZAMAN,
    vektorle: true,
    ...ozel,
  };
  return belgeYaz(baglam, girdi, tavanlar);
}

type BelgeSatiri = {
  kimlik: string;
  tur: string;
  kaynak: string;
  kaynak_kolu: string;
  tamlik: string;
  alinma_zamani: string;
  ham_sha256: string | null;
  dedupe_anahtari: string | null;
  es_kimlikler_json: string;
  indeks_durumu: string;
  kokleyici: string;
  isleme_surumu: number;
  kaynak_veri: string | null;
  vektor_sayisi: number;
  kunye_json: string;
};
const belgeSatiri = async (kimlik: string): Promise<BelgeSatiri | null> => DB.prepare("SELECT * FROM belge WHERE kimlik = ?1").bind(kimlik).first<BelgeSatiri>();
const sayi = async (tablo: "belge" | "parca"): Promise<number> => (await DB.prepare(`SELECT COUNT(*) AS n FROM ${tablo}`).first<{ n: number }>())!.n;
const parcalar = async (kimlik: string): Promise<Array<{ sira: number; madde_no: string | null; ham: string; normal: string; kok: string }>> =>
  (await DB.prepare("SELECT sira, madde_no, ham, normal, kok FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(kimlik).all<{ sira: number; madde_no: string | null; ham: string; normal: string; kok: string }>()).results;
const kullanilan = async (kalem: "d1_yazilan_satir" | "vektor_saklanan"): Promise<number> =>
  (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = ?1").bind(kalem).first<{ kullanilan: number }>())?.kullanilan ?? 0;
/** FTS5 ile bulunan belge kimlikleri (kelime kolu). */
async function ftsIle(sorgu: string): Promise<string[]> {
  const ifade = ftsSorgusu(sorgu).ifade;
  if (ifade === null) return [];
  const r = await DB.prepare("SELECT DISTINCT p.belge_kimlik AS k FROM parca_fts f JOIN parca p ON p.rowid = f.rowid WHERE parca_fts MATCH ?1 ORDER BY bm25(parca_fts)").bind(ifade).all<{ k: string }>();
  return r.results.map((s) => s.k);
}
const ftsTutarli = async (): Promise<void> => {
  await DB.prepare("INSERT INTO parca_fts(parca_fts) VALUES('integrity-check')").run(); // bozuksa hata fırlatır
};

describe("belgeYaz: temel yazma", () => {
  test("yeni_belge_belge_parca_ve_fts_yazilir", async () => {
    const k = kanun();
    const s = await yaz(k, KANUN_METNI, { kaynak_veri: '{"lisans":"CC0"}' });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "yeni", parca: 4 });
    const b = (await belgeSatiri("tr://kanun/6098"))!;
    expect(b).toMatchObject({
      tur: "mevzuat",
      kaynak: "mevzuat_gov",
      kaynak_kolu: "canli",
      tamlik: "tam",
      alinma_zamani: ZAMAN_UTC, // zaman UTC (`Z`) saklanır
      dedupe_anahtari: null,
      es_kimlikler_json: "[]",
      indeks_durumu: "vektor_bekliyor",
      kokleyici: KOKLEYICI_SURUMU,
      isleme_surumu: ISLEME_SURUMU.mevzuat,
      kaynak_veri: '{"lisans":"CC0"}',
      vektor_sayisi: 0,
    });
    expect(b.ham_sha256).toMatch(/^[0-9a-f]{64}$/);
    // Parçalar: künye parçası + 3 madde; `madde_no` ve normal/kök metinleri doludur.
    const p = await parcalar("tr://kanun/6098");
    expect(p.map((x) => x.sira)).toEqual([0, 1, 2, 3]);
    expect(p.map((x) => x.madde_no)).toEqual([null, "1", "2", "3"]);
    expect(p[1]!.normal).toContain("madde_1");
    expect(p[1]!.kok).not.toBe("");
    // FTS5'te bulunur (kök sütunu: "kiracının" ≈ "kiracı").
    expect(await ftsIle("kiracı")).toEqual(["tr://kanun/6098"]);
    await ftsTutarli();
  });

  test("vektorle_false_yalniz_fts_yazilir", async () => {
    await yaz(kanun(), KANUN_METNI, { vektorle: false });
    expect((await belgeSatiri("tr://kanun/6098"))!.indeks_durumu).toBe("yalniz_fts");
  });

  test("karar_ve_rg_turleri_ve_kimlik_turetme", async () => {
    // Karar: künyeden `tr://` adresi üretilebiliyorsa o birincil anahtardır; dedupe anahtarı yalnız karara yazılır.
    const kk = karar();
    const s = await yaz(kk, KARAR_METNI);
    expect(s.kimlik).toBe("tr://yargitay/3-hukuk-dairesi/2020-100/2021-200");
    expect(belgeKimligi(kk)).toBe(s.kimlik);
    const b = (await belgeSatiri(s.kimlik))!;
    expect(b.tur).toBe("karar");
    expect(b.dedupe_anahtari).not.toBeNull();
    expect(JSON.parse(b.kunye_json)).toMatchObject({ tip: "karar", kimlik: "yargitay:1" });
    // RG: tür `rg`, dedupe anahtarı yok.
    const rg = rgKalemi();
    const r = await yaz(rg, "Resmî Gazete 20 Ocak 2027. Kanun yayımlandı.");
    expect(r).toMatchObject({ kimlik: "tr://rg/2027-01-20/1", durum: "yeni" });
    expect(await belgeSatiri(r.kimlik)).toMatchObject({ tur: "rg", dedupe_anahtari: null });
    // Adres üretilemeyen karar: künyenin kendi kimliği.
    expect((await yaz(adressizKarar("emsal:7", { esas_no: "2019/5", karar_no: "2019/9" }), KARAR_METNI)).kimlik).toBe("emsal:7");
  });

  test("desteklenmeyen_kunye_ve_gecersiz_girdi_RangeError", async () => {
    const dugum = { tip: "madde_dugumu", madde_id: "m1", madde_no: "1", baslik: "x", cocuklar: [], validity_signal: null, bayatlik: null, consensus_signal: null } as unknown as Sonuc;
    const temel = { kaynak: "k", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: ZAMAN, vektorle: true } as const;
    await expect(belgeYaz(ab, { ...temel, belge: { ...(await belge(kanun(), "x")), kunye: dugum } })).rejects.toThrow(RangeError);
    await expect(belgeYaz(ab, { ...temel, belge: { ...(await belge(kanun(), "x")), kunye: null } })).rejects.toThrow(RangeError);
    await expect(belgeYaz(ab, { ...temel, kaynak: "", belge: await belge(kanun(), KANUN_METNI) })).rejects.toThrow(RangeError);
    await expect(belgeYaz(ab, { ...temel, alinma_zamani: "", belge: await belge(kanun(), KANUN_METNI) })).rejects.toThrow(RangeError);
    await expect(belgeYaz(ab, { ...temel, alinma_zamani: "dün", belge: await belge(kanun(), KANUN_METNI) })).rejects.toThrow(RangeError);
    expect(await sayi("belge")).toBe(0);
  });

  test("bos_metin_atlanir", async () => {
    for (const metin of ["", "   \n\t  ", "—— ... ;;", "[TCKN]".slice(0, 0)]) {
      expect(await yaz(kanun(), metin), JSON.stringify(metin)).toEqual({ kimlik: "tr://kanun/6098", durum: "atlandi", parca: 0 });
    }
    expect(await sayi("belge")).toBe(0);
    expect(await sayi("parca")).toBe(0);
    expect(await kullanilan("d1_yazilan_satir")).toBe(0); // hiçbir şey yazılmadı, kota da harcanmadı
  });
});

describe("belgeYaz: maskeleme", () => {
  test("maskeli_metin_yazilir", async () => {
    const metin = "Davacı 10000000146 kimlik numaralı kişidir ve ornek@ornek.test adresine yazmıştır. Mahkeme dosyayı inceledi.";
    const s = await yaz(adressizKarar("emsal:1"), metin);
    const p = await parcalar(s.kimlik);
    expect(p.length).toBeGreaterThan(0);
    const hepsi = p.map((x) => x.ham).join(" ");
    expect(hepsi).toContain("[TCKN]");
    expect(hepsi).toContain("[EPOSTA]");
    expect(hepsi).not.toContain("10000000146");
    expect(hepsi).not.toContain("ornek@ornek.test");
    for (const x of p) {
      // `normal` ve `kok` maske belirteçlerini ve özgün sayıyı HİÇ içermez.
      expect(x.normal).not.toMatch(/tckn|eposta|10000000146|ornek/);
      expect(x.kok).not.toMatch(/tckn|eposta|10000000146|ornek/);
    }
    // Özgün kişisel veri D1'in hiçbir yerinde yoktur (FTS dahil): sayıyla arama sonuç vermez.
    expect(await ftsIle("10000000146")).toEqual([]);
    expect((await sicakBelgeGetir(ab, s.kimlik))!.metin).not.toContain("10000000146");
  });
});

// Son inceleme R1 M-6 (denetçi kararı): künye metin alanları (başlık vb.) da `maskele`'den geçer; RG atama kararı başlıkları kişi adı/numarası taşıyabilir. Yalnız SERBEST METİN alanları maskelenir
// (karar: mahkeme, daire, alt_mahkeme.ad; mevzuat: ad; rg: baslik); kimlik, adres, numara ve tarih alanlarına dokunulmaz (11 haneli bir belge numarası TCKN sağlamasına rastlayabilir).
describe("belgeYaz: künye metin alanları maskelenir (R1 M-6)", () => {
  const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli
  const SABIT = { kimlik: `bedesten:${TCKN}`, resmi_link: `https://ornek.test/${TCKN}` };

  test("rg_baslik_kunye_json_ve_geri_okunan_kunyede_maskeli", async () => {
    const k = rgKalemi({ baslik: `Atama kararı: ${TCKN} T.C. kimlik no'lu kişi ve ornek@ornek.test`, kimlik: `resmi_gazete:2027-01-20:${TCKN}`, url: `https://ornek.test/rg/${TCKN}`, resmi_link: `https://ornek.test/rg/${TCKN}` });
    const s = await yaz(k, "Atama kararı metni.");
    const b = (await belgeSatiri(s.kimlik))!;
    expect(b.kunye_json).not.toContain("ornek@ornek.test");
    const kj = JSON.parse(b.kunye_json) as Record<string, unknown>;
    expect(kj.baslik).toBe("Atama kararı: [TCKN] T.C. kimlik no'lu kişi ve [EPOSTA]");
    // Yapısal alanlar aynen: kimlik, url ve resmi_link 11 haneli sayı taşısa da dokunulmaz.
    expect(kj.kimlik).toBe(`resmi_gazete:2027-01-20:${TCKN}`);
    expect(kj.url).toBe(`https://ornek.test/rg/${TCKN}`);
    expect(kj.resmi_link).toBe(`https://ornek.test/rg/${TCKN}`);
    const geri = (await sicakBelgeGetir(ab, s.kimlik))!.kunye;
    expect(geri.tip === "rg" && geri.baslik).toBe("Atama kararı: [TCKN] T.C. kimlik no'lu kişi ve [EPOSTA]");
  });

  test("karar_mahkeme_daire_alt_mahkeme_ve_mevzuat_ad_maskelenir_numaralar_dokunulmaz", async () => {
    const kk = karar({ ...SABIT, tur: "YARGITAY", mahkeme: "Yargıtay 0532 123 45 67", daire: "3. Hukuk Dairesi ornek@ornek.test", esas_no: "2016/57111", karar_no: "2017/12345", alt_mahkeme: { ad: `Asliye Hukuk ${TCKN}`, tur: "ASLIYE_HUKUK", esas_no: "2015/1", karar_no: "2015/2" } });
    const s = await yaz(kk, "Karar metni burada.");
    const kj = JSON.parse((await belgeSatiri(s.kimlik))!.kunye_json) as Record<string, unknown> & { alt_mahkeme: Record<string, unknown> };
    expect(kj.mahkeme).toBe("Yargıtay [TELEFON]");
    expect(kj.daire).toBe("3. Hukuk Dairesi [EPOSTA]");
    expect(kj.alt_mahkeme.ad).toBe("Asliye Hukuk [TCKN]");
    expect(kj.alt_mahkeme.tur).toBe("ASLIYE_HUKUK");
    expect([kj.esas_no, kj.karar_no]).toEqual(["2016/57111", "2017/12345"]); // numaralar asla maskelenmez
    expect(kj.kimlik).toBe(SABIT.kimlik);

    const m = kanun("6102", { ad: "Türk Ticaret Kanunu TR33 0006 1005 1978 6457 8413 26", kimlik: "mevzuat_gov:kanun.5.6102" });
    const sm = await yaz(m, KANUN_METNI);
    expect((JSON.parse((await belgeSatiri(sm.kimlik))!.kunye_json) as { ad: string }).ad).toBe("Türk Ticaret Kanunu [IBAN]");
  });

  test("maskelenecek_bir_sey_yoksa_kunye_json_degismez_ve_yeniden_yazim_ozdes_kalir", async () => {
    const k = kanun();
    const once = JSON.stringify(k);
    const s = await yaz(k, KANUN_METNI);
    expect(JSON.parse((await belgeSatiri(s.kimlik))!.kunye_json)).toMatchObject(JSON.parse(once));
    expect((await yaz(k, KANUN_METNI)).durum).toBe("atlandi"); // aynı belge yine özdeş
  });

  test("kunyeMaskele_saf_gelen_kunyeyi_degistirmez_ve_idempotenttir", () => {
    const k = rgKalemi({ baslik: `Atama ${TCKN}` });
    const m1 = kunyeMaskele(k);
    expect(k.baslik).toBe(`Atama ${TCKN}`); // girdi nesnesi değişmez
    expect(m1).toMatchObject({ baslik: "Atama [TCKN]" });
    expect(kunyeMaskele(m1)).toEqual(m1);
    // Metin alanı olmayan künye türleri olduğu gibi döner.
    const dugum = { tip: "madde_dugumu", madde_id: "m1", madde_no: "1", baslik: `x ${TCKN}`, cocuklar: [], validity_signal: null, bayatlik: null, consensus_signal: null } as Sonuc;
    expect(kunyeMaskele(dugum)).toBe(dugum);
  });
});

describe("belgeYaz: satır hazırlama (parcala'ya giden metin)", () => {
  test("tek_satira_yapistirilmis_kanun_madde_sinirlarini_korur", async () => {
    const tek = "TÜRK BORÇLAR KANUNU MADDE 1 – Amaç budur. MADDE 2 – Kapsam şudur. EK MADDE 1 – Ek hüküm. GEÇİCİ MADDE 3 – Geçici hüküm.";
    const s = await yaz(kanun("6098"), tek);
    expect(s.parca).toBe(5);
    expect((await parcalar(s.kimlik)).map((p) => p.madde_no)).toEqual([null, "1", "2", "ek_1", "gecici_3"]);
  });

  test("markdown_susu_ve_crlf_madde_basliklarini_bozmaz", async () => {
    const md = ["# KANUN", "## MADDE 1 – Amaç", "**MADDE 2 –** Kapsam", "**MADDE 3** – Tanım", "__Madde 4/A –__ Özel", ""].join("\r\n");
    const s = await yaz(kanun("6098"), md);
    expect((await parcalar(s.kimlik)).map((p) => p.madde_no)).toEqual([null, "1", "2", "3", "4_a"]);
    // Süs metinden atılmıştır.
    expect((await parcalar(s.kimlik)).some((p) => p.ham.includes("**") || p.ham.includes("##") || p.ham.includes("\r"))).toBe(false);
  });
});

describe("belgeYaz: tamlık", () => {
  test("kismi_tam_ustune_yazilmaz", async () => {
    const k = kanun();
    expect((await yaz(k, KANUN_METNI, { tamlik: "tam" })).durum).toBe("yeni");
    const once = await belgeSatiri("tr://kanun/6098");
    // tam üstüne kısmi: atlanır, hiçbir şey değişmez.
    const s = await yaz(k, "MADDE 3 – Yalnız bu madde okundu.", { tamlik: "kismi", alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "atlandi", parca: 0 });
    expect(await belgeSatiri("tr://kanun/6098")).toEqual(once);
    expect(await sayi("parca")).toBe(4);
  });

  test("tam_kismi_ustune_yazilir_sonra_kismi_yine_atlanir", async () => {
    const k = kanun();
    expect((await yaz(k, "MADDE 3 – Yalnız bu madde okundu.", { tamlik: "kismi" })).durum).toBe("yeni");
    expect((await belgeSatiri("tr://kanun/6098"))!.tamlik).toBe("kismi");
    const s = await yaz(k, KANUN_METNI, { tamlik: "tam", alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "guncellendi", parca: 4 });
    expect(await belgeSatiri("tr://kanun/6098")).toMatchObject({ tamlik: "tam", alinma_zamani: "2027-01-21T07:00:00.000Z" });
    expect((await parcalar("tr://kanun/6098")).length).toBe(4); // eski parça kalmadı
    expect((await yaz(k, "MADDE 1 – Tek madde.", { tamlik: "kismi" })).durum).toBe("atlandi");
    await ftsTutarli();
  });

  test("kismi_kismi_ustune_yazilir_en_yeni_kazanir", async () => {
    const k = kanun();
    await yaz(k, "MADDE 1 – Birinci madde metni.", { tamlik: "kismi" });
    const s = await yaz(k, "MADDE 2 – İkinci madde metni.", { tamlik: "kismi", alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(s.durum).toBe("guncellendi");
    expect((await sicakBelgeGetir(ab, s.kimlik))!.metin).toContain("İkinci madde");
  });

  test("govdesi_resim_olan_belge_tam_diye_yazilmaz", async () => {
    const k = kanun("4321");
    const eksik = { ...(await belge(k as unknown as Kunye, "Yalnız üst bilgi ve imza.")), uyarilar: [GOVDE_RESIM_UYARISI] };
    const s = await yaz(k, "", { belge: eksik, tamlik: "tam" });
    expect(s).toMatchObject({ durum: "yeni" });
    expect(s).not.toHaveProperty("kesildi");
    expect((await belgeSatiri(s.kimlik))!.tamlik).toBe("kismi");
  });

  test("ayni_ham_yeniden_okununca_yanlis_tam_duzelir", async () => {
    // Saptamadan önce `tam` yazılmış kayıt: aynı PDF yeniden okununca `kismi` olur. Başka bir PDF'in eksik okuması tam metni ezmez.
    const k = kanun("4321");
    const eski = await belge(k as unknown as Kunye, "Yalnız üst bilgi ve imza.");
    const { kimlik } = await yaz(k, "", { belge: eski });
    const eksik = { ...eski, uyarilar: [GOVDE_RESIM_UYARISI] };
    expect((await yaz(k, "", { belge: { ...eksik, ham_sha256: "f".repeat(64) } })).durum).toBe("atlandi");
    expect((await yaz(k, "", { belge: eski, tamlik: "kismi" })).durum).toBe("atlandi"); // başka nedenle kısmi okuma da ezmez
    expect((await belgeSatiri(kimlik))!.tamlik).toBe("tam");
    // Metin aynıdır: parçalar yeniden yazılmaz, belge yeniden vektörlenmez; yalnız tamlık düzelir (1 satır).
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam' WHERE kimlik = ?1").bind(kimlik).run();
    const kota = await kullanilan("d1_yazilan_satir");
    const { db, kayit } = izlenenDb(DB);
    expect(await yaz(k, "", { belge: eksik, vektorle: true }, sahteBaglam({ env: baglamEnv(db) }))).toEqual({ kimlik, durum: "atlandi", parca: 0 });
    expect(kayit.satirlar).toEqual([]);
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota + 1);
    expect((await belgeSatiri(kimlik))!.indeks_durumu).toBe("tamam");
    expect((await belgeSatiri(kimlik))!.tamlik).toBe("kismi");
    expect((await yaz(k, "", { belge: eksik })).durum).toBe("atlandi"); // düzeldikten sonra yeniden yazılmaz
  });

  test("parca_tavanini_asan_belge_kesilir_ve_kismi_yazilir", async () => {
    const cok = Array.from({ length: 2005 }, (_, i) => `MADDE ${i + 1} – Hüküm ${i + 1}.`).join("\n");
    const s = await yaz(kanun("1234"), cok, { tamlik: "tam" });
    expect(s).toMatchObject({ durum: "yeni", parca: 2000, kesildi: true });
    expect((await belgeSatiri(s.kimlik))!.tamlik).toBe("kismi"); // kesik metin asla tam değildir
    expect(await sayi("parca")).toBe(2000);
  });
});

describe("belgeYaz: yeniden yazma, özdeşlik ve FTS tutarlılığı", () => {
  test("guncelleme_parcalari_degistirir_fts_tutarli_kalir", async () => {
    const k = kanun();
    await yaz(k, KANUN_METNI);
    expect(await ftsIle("tahliye")).toEqual(["tr://kanun/6098"]);
    const s = await yaz(k, "MADDE 1 – Ortaklık payı devredilir.\nMADDE 2 – Genel kurul toplanır.", { alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "guncellendi", parca: 2 });
    expect(await sayi("parca")).toBe(2);
    expect(await ftsIle("tahliye")).toEqual([]); // eski metin FTS'ten de gitti
    expect(await ftsIle("devredilir")).toEqual(["tr://kanun/6098"]);
    await ftsTutarli();
  });

  test("ayni_icerik_yeniden_gelirse_yazilmaz_yalniz_zaman_ilerler", async () => {
    const k = kanun();
    await yaz(k, KANUN_METNI);
    const kota1 = await kullanilan("d1_yazilan_satir");
    const { db, kayit } = izlenenDb(DB);
    const baglam = sahteBaglam({ env: baglamEnv(db) });
    // Aynı belge, daha taze zamanla: atlanır, parçalar yeniden yazılmaz.
    const s = await yaz(k, KANUN_METNI, { alinma_zamani: "2027-01-22T10:00:00.000+03:00" }, baglam);
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "atlandi", parca: 0 });
    expect(kayit.satirlar).toEqual([]); // hiçbir batch yok
    expect((await belgeSatiri("tr://kanun/6098"))!.alinma_zamani).toBe("2027-01-22T07:00:00.000Z");
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1 + 1); // yalnız 1 satırlık zaman güncellemesi sayıldı
    // Eski zamanla gelen (gecikmiş) yeniden deneme zamanı geriye almaz.
    await yaz(k, KANUN_METNI, { alinma_zamani: "2027-01-01T10:00:00.000+03:00" });
    expect((await belgeSatiri("tr://kanun/6098"))!.alinma_zamani).toBe("2027-01-22T07:00:00.000Z");
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1 + 1);
  });
});

describe("belgeYaz: dedupe (karar)", () => {
  const BAZ = "Mahkeme davayı inceledi ve kararını verdi.";

  test("dedupe_uzun_maskeli_kazanir", async () => {
    const kisa = adressizKarar("yargitay:11");
    const uzun = adressizKarar("bedesten:99");
    expect((await yaz(kisa, BAZ)).durum).toBe("yeni");
    const s = await yaz(uzun, `${BAZ} Gerekçe ayrıca açıklanmıştır ve hüküm kurulmuştur.`, { kaynak_kolu: "arsiv_sicak" });
    // Kayıt YERİNDE güncellendi: birincil anahtar aynı kalır, içerik gelenindir.
    expect(s).toMatchObject({ kimlik: "yargitay:11", durum: "guncellendi" });
    expect(await sayi("belge")).toBe(1);
    const b = (await belgeSatiri("yargitay:11"))!;
    expect(b.kaynak_kolu).toBe("arsiv_sicak");
    expect(JSON.parse(b.kunye_json).kimlik).toBe("bedesten:99");
    // İki kimlik de es_kimlikler'de (sütunda ve geri okunan künyede).
    expect(JSON.parse(b.es_kimlikler_json)).toEqual(expect.arrayContaining(["yargitay:11", "bedesten:99"]));
    const g = (await sicakBelgeGetir(ab, "yargitay:11"))!;
    expect(g.kunye).toMatchObject({ tip: "karar", kimlik: "bedesten:99", es_kimlikler: ["yargitay:11"] });
    expect(g.metin).toContain("Gerekçe ayrıca");
  });

  test("kisa_olan_kaybeder_kayitli_kalir_ve_es_kimlikler_genisler", async () => {
    const uzun = adressizKarar("yargitay:11");
    const kisa = adressizKarar("bedesten:99");
    await yaz(uzun, `${BAZ} Gerekçe ayrıca açıklanmıştır ve hüküm kurulmuştur.`);
    const parcaOnce = await parcalar("yargitay:11");
    const s = await yaz(kisa, BAZ);
    expect(s).toEqual({ kimlik: "yargitay:11", durum: "atlandi", parca: 0 });
    expect(await sayi("belge")).toBe(1);
    expect(await parcalar("yargitay:11")).toEqual(parcaOnce);
    expect(JSON.parse((await belgeSatiri("yargitay:11"))!.es_kimlikler_json)).toEqual(["yargitay:11", "bedesten:99"]);
    // Aynı kaybeden yeniden gelirse hiçbir şey yazılmaz (eş kimlik zaten kayıtlı).
    const { db, kayit } = izlenenDb(DB);
    const toplamOnce = await kullanilan("d1_yazilan_satir");
    expect((await yaz(kisa, BAZ, {}, sahteBaglam({ env: baglamEnv(db) }))).durum).toBe("atlandi");
    expect(kayit.satirlar).toEqual([]);
    expect(await kullanilan("d1_yazilan_satir")).toBe(toplamOnce);
  });

  test("uzunluk_maskelemeden_SONRA_olculur", async () => {
    // P özgün haliyle daha uzundur (11 haneli TC kimlik numarası) ama maskeli hali (`[TCKN]`, 6 karakter) Q'dan kısadır.
    const baz = "Mahkeme gerekçeli kararını açıkladı";
    const p = `${baz} 10000000146`;
    const q = `${baz} xxxxxxxx`;
    expect(p.length).toBeGreaterThan(q.length);
    await yaz(adressizKarar("yargitay:1"), p);
    const s = await yaz(adressizKarar("bedesten:2"), q);
    expect(s).toMatchObject({ kimlik: "yargitay:1", durum: "guncellendi" });
    expect((await sicakBelgeGetir(ab, "yargitay:1"))!.metin).toContain("xxxxxxxx");
  });

  test("esitlikte_korpus_kaynakli_kazanir", async () => {
    const m1 = `${BAZ} birinci`;
    const m2 = `${BAZ} ikincix`;
    expect(m1.length).toBe(m2.length);
    // Kayıtlı canlı, sonradan gelen eşit uzunlukta hazır açık veri (arsiv_soguk): gelen kazanır.
    await yaz(adressizKarar("yargitay:1"), m1, { kaynak_kolu: "canli" });
    const s = await yaz(adressizKarar("korpus:yargitay:5"), m2, { kaynak_kolu: "arsiv_soguk" });
    expect(s).toMatchObject({ kimlik: "yargitay:1", durum: "guncellendi" });
    expect((await belgeSatiri("yargitay:1"))!.kaynak_kolu).toBe("arsiv_soguk");
    expect((await sicakBelgeGetir(ab, "yargitay:1"))!.metin).toContain("ikincix");
    expect(JSON.parse((await belgeSatiri("yargitay:1"))!.es_kimlikler_json)).toEqual(["yargitay:1", "korpus:yargitay:5"]);
    // Tohum kaynaklı da aynı sayılır.
    await temizle();
    await yaz(adressizKarar("yargitay:1"), m1, { kaynak_kolu: "canli" });
    expect((await yaz(adressizKarar("tohum:2"), m2, { kaynak_kolu: "arsiv_tohum" })).durum).toBe("guncellendi");
    // Tersi: kayıtlı korpus, sonradan gelen eşit uzunlukta canlı: kayıtlı kalır.
    await temizle();
    await yaz(adressizKarar("korpus:yargitay:5"), m1, { kaynak_kolu: "arsiv_soguk" });
    expect(await yaz(adressizKarar("yargitay:1"), m2, { kaynak_kolu: "canli" })).toEqual({ kimlik: "korpus:yargitay:5", durum: "atlandi", parca: 0 });
    expect((await sicakBelgeGetir(ab, "korpus:yargitay:5"))!.metin).toContain("birinci");
    // Eşit uzunlukta, ikisi de canlı: kayıtlı kalır (kararlı).
    await temizle();
    await yaz(adressizKarar("yargitay:1"), m1);
    expect((await yaz(adressizKarar("bedesten:2"), m2)).durum).toBe("atlandi");
  });

  test("tam_kismiyi_yener_uzunluk_bakilmaz", async () => {
    await yaz(adressizKarar("yargitay:1"), BAZ, { tamlik: "tam" });
    // Daha uzun ama kısmi: kaybeder.
    expect((await yaz(adressizKarar("bedesten:2"), `${BAZ} ${BAZ} ${BAZ}`, { tamlik: "kismi" })).durum).toBe("atlandi");
    await temizle();
    // Kayıtlı kısmi, gelen daha kısa ama tam: kazanır.
    await yaz(adressizKarar("yargitay:1"), `${BAZ} ${BAZ} ${BAZ}`, { tamlik: "kismi" });
    const s = await yaz(adressizKarar("bedesten:2"), BAZ, { tamlik: "tam" });
    expect(s).toMatchObject({ kimlik: "yargitay:1", durum: "guncellendi" });
    expect((await belgeSatiri("yargitay:1"))!.tamlik).toBe("tam");
  });

  test("ayni_adres_uretilen_iki_kaynak_tek_kayitta_birlesir", async () => {
    // Her ikisi de `tr://yargitay/...` üretir (aynı birincil anahtar) ama künye kimlikleri farklıdır: aynı kayıt DEĞİL, rekabet.
    const a = karar({ kimlik: "yargitay:1" });
    const b = karar({ kimlik: "bedesten:77", kaynak: "bedesten" });
    await yaz(a, BAZ);
    const s = await yaz(b, `${BAZ} Daha uzun gerekçe eklendi ve açıklandı.`);
    expect(s).toMatchObject({ kimlik: "tr://yargitay/3-hukuk-dairesi/2020-100/2021-200", durum: "guncellendi" });
    expect(await sayi("belge")).toBe(1);
    expect((await sicakBelgeGetir(ab, s.kimlik))!.kunye).toMatchObject({ kimlik: "bedesten:77", es_kimlikler: ["yargitay:1"] });
  });

  // `tr://aym/…` karar numarası taşımaz: aynı numaralı iki AYRI karar da tek kayda düşer. Öbürü «aynı kararın eş kimliği» diye sunulursa ajan onu tekrar sanıp atlar.
  const [TEDBIR, ESAS, KORPUS] = ["aym:BireyselBasvuru:t1", "aym:BireyselBasvuru:e1", "korpus:aym_bb:k1"];
  const aym = (kimlik: string) => karar({ kaynak: kimlik.split(":")[0], kimlik, tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul", esas_no: "2023/4567", karar_no: null });
  test.each([
    ["iki aym: kimliği: kayıtta iki karar var", [aym(TEDBIR), aym(ESAS)], []],
    ["korpus kopyası ve iki aym: kimliği: hangisinin eş olduğu bilinemez", [aym(KORPUS), aym(TEDBIR), aym(ESAS)], []],
    ["korpus kopyası ve tek aym: kimliği (olağan hâl): eş kimlik kalır", [aym(KORPUS), aym(TEDBIR)], [TEDBIR]],
    ["AYM dışı adres karar numarasını da taşır: aynı kaynağın iki kimliği eştir", [karar({ kaynak: "bedesten", kimlik: "bedesten:1" }), karar({ kaynak: "bedesten", kimlik: "bedesten:2" })], ["bedesten:2"]],
  ])("sunulan_es_kimlikler: %s", async (_ad, kunyeler, beklenen) => {
    let adres = "";
    for (const k of kunyeler) adres = (await yaz(k, BAZ)).kimlik;
    expect((await sicakBelgeGetir(ab, adres))!.kunye).toMatchObject({ kimlik: kunyeler[0]!.kimlik, es_kimlikler: beklenen });
    // Sütun DARALTILMAZ: docs/kurulum.md §D.7 silinecek ham kopyaların klasörlerini buradan bulur.
    expect(JSON.parse((await belgeSatiri(adres))!.es_kimlikler_json)).toEqual(kunyeler.map((k) => k.kimlik));
  });

  test("farkli_mahkeme_ya_da_numara_birlesmez_ve_anahtarsiz_karar_dedupe_edilmez", async () => {
    await yaz(adressizKarar("yargitay:1"), BAZ);
    await yaz(adressizKarar("yargitay:2", { daire: "4. Hukuk Dairesi" }), BAZ);
    await yaz(adressizKarar("yargitay:3", { karar_no: "2021/201" }), BAZ);
    expect(await sayi("belge")).toBe(3);
    // Daire adı yok ve mahkeme genel: anahtar üretilmez (bilinmeyenler eşit sayılmaz).
    await yaz(adressizKarar("yargitay:4", { daire: null, mahkeme: "Yargıtay" }), BAZ);
    await yaz(adressizKarar("yargitay:5", { daire: null, mahkeme: "Yargıtay" }), `${BAZ} farklı`);
    expect(await sayi("belge")).toBe(5);
    expect((await belgeSatiri("yargitay:4"))!.dedupe_anahtari).toBeNull();
  });

  test("numarasi_tire_olan_kararin_anahtarina_tarihi_girer_tarih_ya_da_numara_hic_yoksa_anahtar_yok", async () => {
    const numarasiz = (kimlik: string, karar_tarihi: string | null, karar_no: string | null = "-") => adressizKarar(kimlik, { karar_no, karar_tarihi });
    expect((await yaz(numarasiz("bedesten:1", "2017-09-25"), BAZ)).durum).toBe("yeni");
    expect((await yaz(numarasiz("bedesten:2", "2017-11-10"), `${BAZ} Öbür karar daha uzundur.`)).durum).toBe("yeni"); // aynı esasın başka kararı
    expect((await sicakBelgeGetir(ab, "bedesten:1"))!.metin).toBe(BAZ);
    await yaz(numarasiz("yargitay:1", "2017-09-25"), BAZ); // aynı gün: aynı kararın öbür kaynaktaki kopyası
    expect(await sayi("belge")).toBe(2);
    // Tarih de yoksa ya da numara hiç yazılmamışsa bilinmeyenler eşit sayılmaz.
    for (const [kimlik, tarih, no] of [["bedesten:3", null, "-"], ["bedesten:4", null, "-"], ["bedesten:5", "2017-09-25", null]] as const) {
      await yaz(numarasiz(kimlik, tarih, no), BAZ);
      expect((await belgeSatiri(kimlik))!.dedupe_anahtari, kimlik).toBeNull();
    }
    expect(await sayi("belge")).toBe(5);
  });

  test.each([
    ["numarası «-», tarihi sonradan gelir", { karar_no: "-", karar_tarihi: null }, { karar_no: "-", karar_tarihi: "2017-09-25" }],
    ["numarası «-», bir gün yanlış tarihi düzelir", { karar_no: "-", karar_tarihi: "2017-09-24" }, { karar_no: "-", karar_tarihi: "2017-09-25" }],
    ["numarası sonradan gelir", { karar_no: null }, {}],
  ])("yeni_anahtari_baska_satirda_olan_kayit_yine_guncellenir_iki_satir_kalir: %s", async (_ad, once, sonra) => {
    await yaz(adressizKarar("bedesten:1", once), BAZ);
    await yaz(adressizKarar("yargitay:1", sonra), BAZ);
    const [yeniMetin, kopya] = [`${BAZ} Sonradan eklenen gerekçe.`, (await belgeSatiri("yargitay:1"))!];
    expect(await yaz(adressizKarar("bedesten:1", sonra), yeniMetin)).toMatchObject({ kimlik: "bedesten:1", durum: "guncellendi" });
    expect((await sicakBelgeGetir(ab, "bedesten:1"))!.metin).toBe(yeniMetin);
    expect([await sayi("belge"), (await belgeSatiri("bedesten:1"))!.dedupe_anahtari, await belgeSatiri("yargitay:1")]).toEqual([2, null, kopya]);
    await ftsTutarli();
  });

  test("eszamanli_ayni_anahtar_tek_kayit_birakir_ve_iki_kimlik_kayitlidir", async () => {
    const [a, b] = await Promise.all([yaz(adressizKarar("yargitay:1"), BAZ), yaz(adressizKarar("bedesten:2"), `${BAZ} ve devamı yazıldı`)]);
    expect(await sayi("belge")).toBe(1);
    const kayitli = (await DB.prepare("SELECT kimlik FROM belge").first<{ kimlik: string }>())!.kimlik;
    expect([a.kimlik, b.kimlik]).toEqual([kayitli, kayitli]);
    const es = JSON.parse((await belgeSatiri(kayitli))!.es_kimlikler_json) as string[];
    expect(es.sort()).toEqual(["bedesten:2", "yargitay:1"]);
    expect((await sicakBelgeGetir(ab, kayitli))!.metin).toContain("devamı"); // uzun olan kayıtlı
    await ftsTutarli();
  });
});

describe("belgeYaz: D1 yazma kotası ve depolama tavanı", () => {
  test("d1_yazma_kotasi_sayilir", async () => {
    const { db, kayit } = izlenenDb(DB);
    const baglam = sahteBaglam({ env: baglamEnv(db) });
    // Yeni karar belgesi: 3 satır/parça + belge (2) + dedupe dizini (1) + `vektor_bekliyor` kısmi dizini (1; göç 0004).
    const s = await yaz(adressizKarar("yargitay:1"), KARAR_METNI, {}, baglam);
    expect(s.durum).toBe("yeni");
    expect(kayit.satirlar).toHaveLength(1);
    // Sayaç, yazılan GERÇEK satır sayısına (meta.rows_written) eşittir: ayrılan tahmin gerçeği tutturdu.
    expect(await kullanilan("d1_yazilan_satir")).toBe(kayit.satirlar[0]);
    expect(kayit.satirlar[0]).toBe(PARCA_SATIRI * s.parca + 3 + VEKTOR_DIZINI_SATIRI);
    // Mevzuat belgesi (dedupe dizini yok): 3 satır/parça + 2 + kısmi dizin.
    const once = await kullanilan("d1_yazilan_satir");
    const m = await yaz(kanun(), KANUN_METNI, {}, baglam);
    expect(kayit.satirlar[1]).toBe(PARCA_SATIRI * m.parca + 2 + VEKTOR_DIZINI_SATIRI);
    expect(await kullanilan("d1_yazilan_satir")).toBe(once + kayit.satirlar[1]!);
    // Güncelleme: silinen eski parçalar da yazılmış satırdır; sayaç bunları da ayırır (tahmin ≥ gerçek).
    const sayacOnce = await kullanilan("d1_yazilan_satir");
    await yaz(kanun(), `${KANUN_METNI}\nMADDE 4 – Yeni madde.`, { alinma_zamani: "2027-01-21T10:00:00.000+03:00" }, baglam);
    expect(await kullanilan("d1_yazilan_satir")).toBeGreaterThanOrEqual(sayacOnce + kayit.satirlar[2]!);
  });

  test("gercek_satir_sayisi_tahmini_asarsa_fark_sayaca_eklenir", async () => {
    // Sahte D1: her batch'in rows_written değeri 2 katı rapor ediliyor (örn. FTS gölge yazımları sayılırsa).
    const { db, kayit } = izlenenDb(DB, { satirCarpani: 2 });
    const s = await yaz(kanun(), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(db) }));
    const gercek = PARCA_SATIRI * s.parca + 2 + VEKTOR_DIZINI_SATIRI;
    expect(kayit.satirlar[0]).toBe(gercek);
    expect(await kullanilan("d1_yazilan_satir")).toBe(gercek * 2); // sayaç RAPORLANAN gerçek satırdır (tahmin + fark)
  });

  test("d1_aylik_kota_dolunca_hicbir_sey_yazilmaz", async () => {
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", SAAT), D1_YAZMA_TAVANI_AYLIK - 5).run();
    const s = await yaz(kanun(), KANUN_METNI); // 4 parça × 3 + 2 = 14 > 5
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "kota", parca: 0, uyari: "d1_yazma_kotasi" });
    expect(await sayi("belge")).toBe(0);
    expect(await sayi("parca")).toBe(0);
    expect(await kullanilan("d1_yazilan_satir")).toBe(D1_YAZMA_TAVANI_AYLIK - 5); // reddedilen ayırma hiçbir şey eklemez
    // Ay değişince (18'i) kota yenilenir ve yazım sürer.
    const sonra = sahteBaglam({ saat: () => new Date("2027-02-18T00:00:00.000Z") });
    expect((await yaz(kanun(), KANUN_METNI, {}, sonra)).durum).toBe("yeni");
  });

  test("cagiranin_verdigi_tavana_her_ayirma_yolu_bakar_verilmezse_koddaki_tavan", async () => {
    // Toplu yükleme (`korpus-aktar`) kendi alt tavanını verir. Her yolda tavan sayacın o anki değeridir (bir satır bile sığmaz): tavan verilince reddedilir, verilmeyince aynı yazım geçer.
    const METIN = "Mahkeme gerekçeli kararını açıkladı ve hüküm kurulmuştur.";
    await yaz(adressizKarar("yargitay:1"), METIN);
    const yollar: Array<[ad: string, yazim: (tavanlar?: TavanGecersiz) => Promise<BelgeYazSonucu>, tavansiz: BelgeYazSonucu["durum"]]> = [
      ["özdeş belge yeniden okundu (1 satır)", (t) => yaz(adressizKarar("yargitay:1"), METIN, { alinma_zamani: "2027-01-21T10:00:00.000+03:00" }, ab, t), "atlandi"],
      ["kısa metinli öbür kaynak: yalnız eş kimlik (1 satır)", (t) => yaz(adressizKarar("bedesten:2"), "Mahkeme gerekçeli kararını açıkladı.", {}, ab, t), "atlandi"],
      ["metni değişen belge", (t) => yaz(adressizKarar("yargitay:1"), `${METIN} Karar kesindir.`, { alinma_zamani: "2027-01-22T10:00:00.000+03:00" }, ab, t), "guncellendi"],
      ["yeni belge", (t) => yaz(kanun(), KANUN_METNI, {}, ab, t), "yeni"],
    ];
    for (const [ad, yazim, tavansiz] of yollar) {
      const dolu = await kullanilan("d1_yazilan_satir");
      expect(await yazim({ d1_yazilan_satir: dolu }), ad).toMatchObject({ durum: "kota", parca: 0, uyari: "d1_yazma_kotasi" });
      expect(await kullanilan("d1_yazilan_satir"), ad).toBe(dolu); // reddedilen ayırma hiçbir şey eklemez
      expect((await yazim()).durum, ad).toBe(tavansiz);
      expect(await kullanilan("d1_yazilan_satir"), ad).toBeGreaterThan(dolu);
    }
  });

  test("kota_dolunca_guncelleme_de_yazilmaz_eski_kayit_bozulmaz", async () => {
    await yaz(kanun(), KANUN_METNI);
    const once = await belgeSatiri("tr://kanun/6098");
    const pOnce = await parcalar("tr://kanun/6098");
    await DB.prepare("UPDATE kota SET kullanilan = ?1 WHERE kalem = 'd1_yazilan_satir'").bind(D1_YAZMA_TAVANI_AYLIK).run();
    const s = await yaz(kanun(), "MADDE 1 – Tamamen yeni metin.", { alinma_zamani: "2027-01-21T10:00:00.000+03:00" });
    expect(s).toMatchObject({ durum: "kota", uyari: "d1_yazma_kotasi", parca: 0 });
    expect(await belgeSatiri("tr://kanun/6098")).toEqual(once);
    expect(await parcalar("tr://kanun/6098")).toEqual(pOnce);
  });

  test("sicak_tavan_bayragi_kurulur_ve_belgeYaz_kota_doner", async () => {
    // Sahte meta: D1 boyutu tavana ulaştı (soğuk boyut bilinmiyor: plan boyutu varsayılır, toplam tavanı aşar). İlk yazım (zaten başlamıştı) tamamlanır, sonra bayrak kurulur.
    const { db } = izlenenDb(DB, { boyut: D1_DEPOLAMA_TAVANI_BAYT });
    const sahte = sahteBaglam({ env: baglamEnv(db) });
    const ilk = await yaz(kanun("1111"), KANUN_METNI, {}, sahte);
    expect(ilk.durum).toBe("yeni");
    expect(ilk.uyari).toBeUndefined(); // bayrak başarıyla kuruldu: denetim uyarısı yok
    expect(await sicakTavanDurumu(DB)).toEqual({ aktif: true, size_after: D1_DEPOLAMA_TAVANI_BAYT, soguk_bayt: SOGUK_PLAN_BAYT, soguk_bilinen: false });
    const satir = (await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(SICAK_TAVAN_BAYRAGI).first<{ deger_json: string }>())!;
    expect(JSON.parse(satir.deger_json)).toEqual({ size_after: D1_DEPOLAMA_TAVANI_BAYT, soguk_bayt: SOGUK_PLAN_BAYT, tavan: D1_DEPOLAMA_TAVANI_BAYT });
    // Bayrak kuruluyken yeni belge YAZILMAZ ve kullanıcıya bildirilen uyarı adı `sicak_tavan`'dır.
    const parcaOnce = await sayi("parca");
    const kotaOnce = await kullanilan("d1_yazilan_satir");
    const ikinci = await yaz(kanun("2222"), KANUN_METNI);
    expect(ikinci).toEqual({ kimlik: "tr://kanun/2222", durum: "kota", parca: 0, uyari: SICAK_TAVAN_UYARISI });
    expect(SICAK_TAVAN_UYARISI).toBe("sicak_tavan");
    expect(await sayi("belge")).toBe(1);
    expect(await sayi("parca")).toBe(parcaOnce);
    expect(await kullanilan("d1_yazilan_satir")).toBe(kotaOnce); // kota da harcanmadı
    // Mevcut belgenin güncellenmesi de durur (yeni sıcağa alma durur).
    expect((await yaz(kanun("1111"), "MADDE 1 – Farklı.", { alinma_zamani: "2027-01-21T10:00:00.000+03:00" })).durum).toBe("kota");
  });

  test("sicak_tavan_bayragi_tavan_yukselince_dusar_okunamazsa_aktif_sayilir", async () => {
    const kur = (deger: string): Promise<unknown> =>
      DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2027-01-20') ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(SICAK_TAVAN_BAYRAGI, deger).run();
    await sogukBoyutuKur(0); // toplam = yalnız sıcak boyut
    // Bayrak, güncel tavanın ALTINDAKİ bir boyut taşıyorsa (tavan sabiti yükseltildi) etkisizdir.
    await kur(JSON.stringify({ size_after: D1_DEPOLAMA_TAVANI_BAYT - 1, tavan: D1_DEPOLAMA_TAVANI_BAYT - 1 }));
    expect(await sicakTavanDurumu(DB)).toEqual({ aktif: false, size_after: D1_DEPOLAMA_TAVANI_BAYT - 1, soguk_bayt: 0, soguk_bilinen: true });
    expect((await yaz(kanun(), KANUN_METNI)).durum).toBe("yeni");
    // Okunamayan bayrak kapalı başarısız: aktif.
    for (const bozuk of ["{bozuk", "null", '{"size_after":"çok"}']) {
      await kur(bozuk);
      expect(await sicakTavanDurumu(DB), bozuk).toEqual({ aktif: true, size_after: null, soguk_bayt: 0, soguk_bilinen: true });
    }
    expect((await yaz(kanun("3333"), KANUN_METNI)).durum).toBe("kota");
    // Elle kaldırılınca yazım sürer.
    await DB.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(SICAK_TAVAN_BAYRAGI).run();
    expect((await yaz(kanun("3333"), KANUN_METNI)).durum).toBe("yeni");
  });
});

const sogukBoyutuKur = (boyut: number | string): Promise<unknown> =>
  DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2027-01-20') ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json")
    .bind(SOGUK_BOYUT_SATIRI, typeof boyut === "string" ? boyut : JSON.stringify({ size_after: boyut }))
    .run();
const bayrakVar = async (): Promise<boolean> => (await DB.prepare("SELECT COUNT(*) AS n FROM is_durumu WHERE ad = ?1").bind(SICAK_TAVAN_BAYRAGI).first<{ n: number }>())!.n === 1;

describe("belgeYaz: toplam D1 tavanı (sıcak + soğuk)", () => {
  test("soguk_boyut_okunur_ve_sicak_artı_soguk_tavana_ulasinca_bayrak_kurulur", async () => {
    const soguk = 4_000_000_000;
    await sogukBoyutuKur(soguk);
    // Sıcak tek başına tavanın çok altında; toplam tavanın 1 bayt altındayken bayrak YOK.
    const alt = izlenenDb(DB, { boyut: D1_DEPOLAMA_TAVANI_BAYT - soguk - 1 });
    expect((await yaz(kanun("1111"), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(alt.db) }))).durum).toBe("yeni");
    expect(await bayrakVar()).toBe(false);
    expect(await sicakTavanDurumu(DB)).toMatchObject({ aktif: false, soguk_bayt: soguk, soguk_bilinen: true });
    // Toplam tam tavana ulaşınca (≥) bayrak kurulur; bayrak sıcak boyutu ve kullanılan soğuk boyutu taşır.
    const tam = izlenenDb(DB, { boyut: D1_DEPOLAMA_TAVANI_BAYT - soguk });
    expect((await yaz(kanun("2222"), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(tam.db) }))).durum).toBe("yeni");
    expect(await bayrakVar()).toBe(true);
    expect(await sicakTavanDurumu(DB)).toEqual({ aktif: true, size_after: D1_DEPOLAMA_TAVANI_BAYT - soguk, soguk_bayt: soguk, soguk_bilinen: true });
    expect((await yaz(kanun("3333"), KANUN_METNI)).durum).toBe("kota");
  });

  test("soguk_boyut_yoksa_plan_boyutu_varsayilir", async () => {
    const esik = D1_DEPOLAMA_TAVANI_BAYT - SOGUK_PLAN_BAYT;
    const alt = izlenenDb(DB, { boyut: esik - 1 });
    expect((await yaz(kanun("1111"), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(alt.db) }))).durum).toBe("yeni");
    expect(await bayrakVar()).toBe(false);
    const tam = izlenenDb(DB, { boyut: esik });
    await yaz(kanun("2222"), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(tam.db) }));
    expect(await bayrakVar()).toBe(true);
    expect(await sicakTavanDurumu(DB)).toMatchObject({ aktif: true, soguk_bayt: SOGUK_PLAN_BAYT, soguk_bilinen: false });
    // Soğuk boyut sonradan yazılıp (gerçek ölçüm plandan küçük) bayrağın sıcak boyutunu aşmazsa bayrak kendiliğinden düşer.
    await sogukBoyutuKur(1_000_000_000);
    expect(await sicakTavanDurumu(DB)).toMatchObject({ aktif: false, soguk_bayt: 1_000_000_000, soguk_bilinen: true });
    expect((await yaz(kanun("3333"), KANUN_METNI)).durum).toBe("yeni");
  });

  test("bozuk_soguk_boyut_plan_boyutu_sayilir_gecerli_bicimler_kabul_edilir", async () => {
    for (const bozuk of ["{bozuk", "null", "[]", '{"size_after":"çok"}', '{"size_after":-1}', "-7"]) {
      await sogukBoyutuKur(bozuk);
      expect(await sicakTavanDurumu(DB), bozuk).toMatchObject({ soguk_bayt: SOGUK_PLAN_BAYT, soguk_bilinen: false });
    }
    await sogukBoyutuKur("1234"); // düz sayı
    expect(await sicakTavanDurumu(DB)).toMatchObject({ soguk_bayt: 1234, soguk_bilinen: true });
    await sogukBoyutuKur('{"bayt":99}');
    expect(await sicakTavanDurumu(DB)).toMatchObject({ soguk_bayt: 99, soguk_bilinen: true });
    // Bozuk soğuk boyutla da yazım hattı çalışır (plan boyutu uygulanır; çökmez).
    await sogukBoyutuKur("{bozuk");
    const tam = izlenenDb(DB, { boyut: D1_DEPOLAMA_TAVANI_BAYT - SOGUK_PLAN_BAYT });
    expect((await yaz(kanun("1111"), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(tam.db) }))).durum).toBe("yeni");
    expect(await bayrakVar()).toBe(true);
  });

  test("bayrak_kuruluyken_soguk_kuculurse_yazim_yeniden_baslar", async () => {
    await sogukBoyutuKur(D1_DEPOLAMA_TAVANI_BAYT - 3_000_000_000);
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2027-01-20')")
      .bind(SICAK_TAVAN_BAYRAGI, JSON.stringify({ size_after: 3_000_000_000, tavan: D1_DEPOLAMA_TAVANI_BAYT }))
      .run();
    expect((await yaz(kanun("1111"), KANUN_METNI)).durum).toBe("kota"); // toplam tam tavanda
    await sogukBoyutuKur(1_000_000_000); // soğuk silindi/küçüldü: toplam 4,0 GB
    expect((await yaz(kanun("1111"), KANUN_METNI)).durum).toBe("yeni");
  });
});

describe("belgeYaz: D1 yazma sayacı mutabakatı ve denetim uyarısı", () => {
  const DESEN_SAYAC = /SET kullanilan = kullanilan \+ \?1 WHERE kalem = \?2$/; // `kotaEkle`nin artırma deyimi (kotaAyir'inki `AND ...` ile sürer)

  test("tahmini_asan_gercek_satirlar_kota_dolu_olsa_da_sayaca_eklenir", async () => {
    // Yazımdan önce ayırma geçecek kadar yer var (14 satır); gerçek yazım 28 satır raporlar (2×): fark (14) tavanı AŞARAK sayaca eklenmelidir: yazılmış satır geri alınamaz.
    const tahmin = PARCA_SATIRI * 4 + 2 + VEKTOR_DIZINI_SATIRI;
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", SAAT), D1_YAZMA_TAVANI_AYLIK - tahmin).run();
    const { db } = izlenenDb(DB, { satirCarpani: 2 });
    const s = await yaz(kanun(), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(db) }));
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "yeni", parca: 4 }); // yazım yapıldı, denetim tamam: uyarı yok
    expect(await kullanilan("d1_yazilan_satir")).toBe(D1_YAZMA_TAVANI_AYLIK + tahmin); // tavan AŞILDI: gerçek kullanım sayıldı
    // Sayaç tavanı aştığından sonraki yazım reddedilir.
    expect((await yaz(kanun("2222"), KANUN_METNI)).uyari).toBe("d1_yazma_kotasi");
    expect(await sayi("belge")).toBe(1);
  });

  test("sayac_mutabakati_dusarsa_yazim_korunur_ve_tavan_denetimi_yapilamadi_bildirilir", async () => {
    const { db: izli } = izlenenDb(DB, { satirCarpani: 2 });
    const { db, vurulan } = hataliDb(izli, DESEN_SAYAC);
    const s = await yaz(kanun(), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(db) }));
    expect(vurulan.sayi).toBe(1);
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "yeni", parca: 4, uyari: "tavan_denetimi_yapilamadi" });
    expect(await sayi("parca")).toBe(4); // yazım korunur
    // Sayaç yalnız ayrılan tahmini içerir (fark eklenemedi): çağıran uyarıdan bilir.
    expect(await kullanilan("d1_yazilan_satir")).toBe(PARCA_SATIRI * 4 + 2 + VEKTOR_DIZINI_SATIRI);
  });

  test("tavan_bayragi_yazilamazsa_uyari_doner_belge_yazilmis_kalir", async () => {
    const { db: izli } = izlenenDb(DB, { boyut: D1_DEPOLAMA_TAVANI_BAYT });
    const { db, vurulan } = hataliDb(izli, /INSERT INTO is_durumu/);
    const s = await yaz(kanun(), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(db) }));
    expect(vurulan.sayi).toBe(1);
    expect(s).toMatchObject({ durum: "yeni", parca: 4, uyari: "tavan_denetimi_yapilamadi" });
    expect(await sayi("belge")).toBe(1);
    expect(await bayrakVar()).toBe(false);
  });

  test("atlandi_yollarinda_da_denetim_uyarisi_tasinir", async () => {
    // Kısa olan kaybeder: yalnız es_kimlikler genişler (tek satırlık güncelleme, `run` sonucu). Gerçek satır sayısı 5 rapor edilir (tahmin 1) ve mutabakat düşer.
    await yaz(adressizKarar("yargitay:1"), `${KARAR_METNI}\n\nUzun bir ek paragraf daha kararın gerekçesinde yer almaktadır.`);
    const rapor = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") {
          return (metin: string) => {
            const g = hedef.prepare(metin);
            if (!/SET es_kimlikler_json/.test(metin)) return g;
            return {
              bind: (...d: unknown[]) => {
                const bagli = g.bind(...d);
                return { run: async () => { const r = await bagli.run(); return { ...r, meta: { ...r.meta, rows_written: 5 } }; } };
              },
            };
          };
        }
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const { db, vurulan } = hataliDb(rapor as D1Database, DESEN_SAYAC);
    const s = await yaz(adressizKarar("korpus:yargitay:5"), KARAR_METNI, { kaynak_kolu: "arsiv_soguk" }, sahteBaglam({ env: baglamEnv(db) }));
    expect(vurulan.sayi).toBe(1);
    expect(s).toEqual({ kimlik: "yargitay:1", durum: "atlandi", parca: 0, uyari: "tavan_denetimi_yapilamadi" });
    expect(JSON.parse((await belgeSatiri("yargitay:1"))!.es_kimlikler_json)).toEqual(["yargitay:1", "korpus:yargitay:5"]); // es kimlik yine de yazıldı
  });
});

describe("belgeYaz: alinma_zamani (kaynak getirme zamanı) sırası", () => {
  const T2 = "2027-01-22T10:00:00.000+03:00"; // = 07:00Z
  test("daha_eski_getirme_daha_yeni_kaydi_ezmez", async () => {
    const k = kanun();
    await yaz(k, "MADDE 1 – Yeni metin.", { alinma_zamani: T2 });
    const once = await belgeSatiri("tr://kanun/6098");
    const pOnce = await parcalar("tr://kanun/6098");
    const kota1 = await kullanilan("d1_yazilan_satir");
    // Gecikmiş eski okuma (farklı içerik, daha eski getirme zamanı): atlanır; hiçbir şey yazılmaz.
    const s = await yaz(k, "MADDE 1 – Eski metin.\nMADDE 2 – Eski ikinci.", { alinma_zamani: "2027-01-10T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "atlandi", parca: 0 });
    expect(await belgeSatiri("tr://kanun/6098")).toEqual(once);
    expect(await parcalar("tr://kanun/6098")).toEqual(pOnce);
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1);
    // Eşit zamanda farklı içerik: yazılır (sıra belirsiz değil, en son gelen kazanır).
    expect((await yaz(k, "MADDE 1 – Eşit zaman.", { alinma_zamani: T2 })).durum).toBe("guncellendi");
    // Daha yeni getirme: yazılır.
    expect((await yaz(k, "MADDE 1 – En yeni.", { alinma_zamani: "2027-01-23T10:00:00.000+03:00" })).durum).toBe("guncellendi");
    expect((await sicakBelgeGetir(ab, "tr://kanun/6098"))!.metin).toContain("En yeni");
  });

  test("farkli_ofsetler_an_olarak_karsilastirilir_metin_olarak_degil", async () => {
    const k = kanun();
    await yaz(k, "MADDE 1 – A.", { alinma_zamani: "2027-01-22T09:00:00.000Z" });
    // 11:30+03:00 = 08:30Z: metin olarak "11:30" > "09:00" ama an olarak DAHA ESKİ → atlanır.
    expect((await yaz(k, "MADDE 1 – B.", { alinma_zamani: "2027-01-22T11:30:00.000+03:00" })).durum).toBe("atlandi");
    // 12:30+03:00 = 09:30Z: daha yeni → yazılır ve UTC saklanır.
    expect((await yaz(k, "MADDE 1 – C.", { alinma_zamani: "2027-01-22T12:30:00.000+03:00" })).durum).toBe("guncellendi");
    expect((await belgeSatiri("tr://kanun/6098"))!.alinma_zamani).toBe("2027-01-22T09:30:00.000Z");
    // Ofsetsiz saniye (`Z`) da aynı biçime çevrilir.
    await yaz(k, "MADDE 1 – D.", { alinma_zamani: "2027-01-22T10:00:00Z" });
    expect((await belgeSatiri("tr://kanun/6098"))!.alinma_zamani).toBe("2027-01-22T10:00:00.000Z");
  });

  test("kayitli_kismi_daha_yeni_olsa_da_gelen_tam_onu_tamamlar", async () => {
    const k = kanun();
    await yaz(k, "MADDE 3 – Yalnız bu madde okundu.", { tamlik: "kismi", alinma_zamani: T2 });
    const s = await yaz(k, KANUN_METNI, { tamlik: "tam", alinma_zamani: "2027-01-10T10:00:00.000+03:00" });
    expect(s).toMatchObject({ durum: "guncellendi", parca: 4 });
    expect((await belgeSatiri("tr://kanun/6098"))!.tamlik).toBe("tam");
    // Ama zaten tam olan kayıt daha eski bir tam okumayla ezilmez.
    expect((await yaz(k, "MADDE 1 – Eski tam.", { tamlik: "tam", alinma_zamani: "2027-01-05T10:00:00.000+03:00" })).durum).toBe("atlandi");
  });

  test("gecersiz_zaman_bicimleri_RangeError_hicbir_sey_yazilmaz", async () => {
    for (const z of ["2027-01-20", "2027-01-20T10:00:00", "yarın", "2027-13-45T10:00:00Z", "2027-01-20 10:00:00Z", 42 as unknown as string]) {
      await expect(yaz(kanun(), KANUN_METNI, { alinma_zamani: z }), String(z)).rejects.toThrow(RangeError);
    }
    expect(await sayi("belge")).toBe(0);
  });
});

describe("belgeYaz: kesilen metin bildirilir", () => {
  test("parca_tavani_kesildi_isareti_her_sonucta_tasinir", async () => {
    const cok = Array.from({ length: 2005 }, (_, i) => `MADDE ${i + 1} – Hüküm ${i + 1}.`).join("\n");
    const s = await yaz(kanun("1234"), cok, { tamlik: "tam" });
    expect(s).toEqual({ kimlik: "tr://kanun/1234", durum: "yeni", parca: 2000, kesildi: true });
    // Aynı kesik belge yeniden gelirse atlanır; `kesildi` yine bildirilir.
    expect(await yaz(kanun("1234"), cok, { tamlik: "tam" })).toEqual({ kimlik: "tr://kanun/1234", durum: "atlandi", parca: 0, kesildi: true });
    // Kesilmeyen belgede alan YOKTUR.
    expect(await yaz(kanun("5678"), KANUN_METNI)).not.toHaveProperty("kesildi");
  });

  test("karakter_tavanini_asan_metin_kesilir_kismi_yazilir_tavanin_kendisi_kesilmez", { timeout: 120_000 }, async () => {
    expect(MAKS_METIN_KARAKTER).toBe(4_000_000);
    const baslik = "MADDE 1 – ";
    const tam = baslik + "x".repeat(MAKS_METIN_KARAKTER - baslik.length); // tam tavan uzunluğunda: kesilmez
    const a = await yaz(kanun("1111"), tam, { tamlik: "tam" });
    expect(a).not.toHaveProperty("kesildi");
    expect((await belgeSatiri(a.kimlik))!.tamlik).toBe("tam");
    const asan = baslik + "x".repeat(MAKS_METIN_KARAKTER - baslik.length + 1); // 1 karakter fazla
    const b = await yaz(kanun("2222"), asan, { tamlik: "tam" });
    expect(b).toMatchObject({ kimlik: "tr://kanun/2222", durum: "yeni", kesildi: true });
    expect(b.parca).toBeGreaterThan(0);
    expect((await belgeSatiri(b.kimlik))!.tamlik).toBe("kismi"); // kesik metin asla tam değildir
  });
});

describe("belgeYaz: kısmi kayıt küçültülmez", () => {
  test("kismi_kismi_ustune_daha_az_parcayla_yazilmaz_esit_ya_da_fazlayla_yazilir", async () => {
    const k = kanun();
    await yaz(k, "MADDE 1 – Bir.\nMADDE 2 – İki.\nMADDE 3 – Üç.", { tamlik: "kismi" });
    expect(await sayi("parca")).toBe(3);
    const once = await belgeSatiri("tr://kanun/6098");
    const kota1 = await kullanilan("d1_yazilan_satir");
    // Daha yeni ama daha az parçalı kısmi okuma: kısmi kayıt KÜÇÜLTÜLMEZ.
    const s = await yaz(k, "MADDE 1 – Bir (yeni).", { tamlik: "kismi", alinma_zamani: "2027-01-25T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "atlandi", parca: 0 });
    expect(await belgeSatiri("tr://kanun/6098")).toEqual(once);
    expect(await sayi("parca")).toBe(3);
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1);
    // Eşit parça sayısı: yazılır (en yeni kazanır); daha çok parça: yazılır.
    expect((await yaz(k, "MADDE 1 – A.\nMADDE 2 – B.\nMADDE 3 – C.", { tamlik: "kismi", alinma_zamani: "2027-01-26T10:00:00.000+03:00" })).durum).toBe("guncellendi");
    expect((await yaz(k, "MADDE 1 – A.\nMADDE 2 – B.\nMADDE 3 – C.\nMADDE 4 – D.", { tamlik: "kismi", alinma_zamani: "2027-01-27T10:00:00.000+03:00" })).durum).toBe("guncellendi");
    expect(await sayi("parca")).toBe(4);
  });

  // Küçültmeme kuralı yalnız kısmi okumaya karşıdır: düğüm metni denetlenmeden saklanmış eski kısmi kayıt (F inceleme I-3) bütün kanun okununca her durumda gider.
  test("tam_okuma_daha_cok_parcali_ve_daha_yeni_kismi_kaydi_da_ezer", async () => {
    const k = kanun();
    await yaz(k, "MADDE 183 – Yanlış.\nMADDE 183/A – Yanlış.\nMADDE 184 – Yanlış.\nMADDE 185 – Yanlış.", { tamlik: "kismi", alinma_zamani: "2027-01-28T10:00:00.000+03:00" });
    expect(await sayi("parca")).toBe(4);
    const s = await yaz(k, "MADDE 1 – Doğru.\nMADDE 2 – Doğru.", { tamlik: "tam", alinma_zamani: "2027-01-20T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "guncellendi", parca: 2 });
    expect((await belgeSatiri("tr://kanun/6098"))!.tamlik).toBe("tam");
    expect((await sicakBelgeGetir(ab, "tr://kanun/6098"))!.metin).not.toContain("Yanlış");
    expect(await sayi("parca")).toBe(2);
    await ftsTutarli();
  });
});

describe("belgeYaz: kaynak_veri birleşimi", () => {
  const ATIF_A = '{"atif":"A"}';
  const LISANS_B = '{"lisans":"B"}';
  const BAZ = "Davacı kira alacağının tahsilini istemiştir. Mahkeme davayı kısmen kabul etmiştir.";
  const veri = async (kimlik: string): Promise<unknown> => JSON.parse((await belgeSatiri(kimlik))!.kaynak_veri!);

  test("dedupe_kazanani_degisince_kaybedenin_kaynak_verisi_kaybolmaz", async () => {
    await yaz(adressizKarar("yargitay:1"), BAZ, { kaynak_veri: ATIF_A });
    expect((await belgeSatiri("yargitay:1"))!.kaynak_veri).toBe(ATIF_A); // tek kaynakta sütun özgün metindir
    // Daha uzun metinli ikinci kaynak kazanır ve kayıt yerinde güncellenir: iki kaynağın bilgisi de durur.
    const s = await yaz(adressizKarar("korpus:yargitay:5"), `${BAZ} Ek gerekçe bulunmaktadır.`, { kaynak_kolu: "arsiv_soguk", kaynak_veri: LISANS_B });
    expect(s).toMatchObject({ kimlik: "yargitay:1", durum: "guncellendi" });
    expect(await veri("yargitay:1")).toEqual([{ atif: "A" }, { lisans: "B" }]);
    expect((await belgeSatiri("yargitay:1"))!.kaynak_kolu).toBe("arsiv_soguk"); // kazanan kaynağın bilgisi
  });

  test("kaybeden_gelenin_kaynak_verisi_de_kayda_eklenir_ve_tekrar_yazimi_degistirmez", async () => {
    await yaz(adressizKarar("yargitay:1"), `${BAZ} Ek gerekçe bulunmaktadır.`, { kaynak_veri: ATIF_A });
    const { db, kayit } = izlenenDb(DB);
    const baglam = sahteBaglam({ env: baglamEnv(db) });
    const kaybeden = () => yaz(adressizKarar("korpus:yargitay:5"), BAZ, { kaynak_kolu: "arsiv_soguk", kaynak_veri: LISANS_B }, baglam);
    const s = await kaybeden();
    expect(s).toEqual({ kimlik: "yargitay:1", durum: "atlandi", parca: 0 });
    expect(await veri("yargitay:1")).toEqual([{ atif: "A" }, { lisans: "B" }]);
    expect(JSON.parse((await belgeSatiri("yargitay:1"))!.es_kimlikler_json)).toEqual(["yargitay:1", "korpus:yargitay:5"]);
    // Aynı iletinin yeniden gelmesi (kuyruk yeniden denemesi) hiçbir şey yazmaz, kota harcamaz.
    const kota1 = await kullanilan("d1_yazilan_satir");
    expect(await kaybeden()).toEqual({ kimlik: "yargitay:1", durum: "atlandi", parca: 0 });
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1);
    expect(kayit.satirlar).toEqual([]); // hiçbir batch yok (yalnız tek satırlık güncelleme)
    // Eş kimlikler değişmese bile yeni bir kaynak bilgisi (aynı kaybeden kaynaktan, farklı kaynak_veri) birleşime girer.
    const ucuncu = await yaz(adressizKarar("korpus:yargitay:5"), BAZ, { kaynak_kolu: "arsiv_soguk", kaynak_veri: '{"not":"C"}' }, baglam);
    expect(ucuncu).toEqual({ kimlik: "yargitay:1", durum: "atlandi", parca: 0 });
    expect(await veri("yargitay:1")).toEqual([{ atif: "A" }, { lisans: "B" }, { not: "C" }]);
    expect(await kullanilan("d1_yazilan_satir")).toBe(kota1 + 1);
  });

  test("ayni_kaynak_yeniden_okununca_kaynak_verisi_cogalmaz_ve_ozdes_belgede_yalniz_veri_guncellenir", async () => {
    await yaz(kanun(), KANUN_METNI, { kaynak_veri: ATIF_A });
    await yaz(kanun(), KANUN_METNI, { kaynak_veri: ATIF_A, alinma_zamani: "2027-01-22T10:00:00.000+03:00" });
    expect((await belgeSatiri("tr://kanun/6098"))!.kaynak_veri).toBe(ATIF_A);
    // Özdeş içerikle yeni bir kaynak bilgisi gelirse parçalar yeniden yazılmaz, yalnız `kaynak_veri` birleşir.
    const { db, kayit } = izlenenDb(DB);
    const s = await yaz(kanun(), KANUN_METNI, { kaynak_veri: LISANS_B, alinma_zamani: "2027-01-22T10:00:00.000+03:00" }, sahteBaglam({ env: baglamEnv(db) }));
    expect(s.durum).toBe("atlandi");
    expect(kayit.satirlar).toEqual([]);
    expect(await veri("tr://kanun/6098")).toEqual([{ atif: "A" }, { lisans: "B" }]);
    // kaynak_veri verilmeyen yazım mevcut birleşimi KORUR (silmez).
    await yaz(kanun(), "MADDE 1 – Değişti.", { alinma_zamani: "2027-01-23T10:00:00.000+03:00" });
    expect(await veri("tr://kanun/6098")).toEqual([{ atif: "A" }, { lisans: "B" }]);
  });
});

describe("belgeYaz: ISLEME_SURUMU", () => {
  test("islem_surumu_farkli_ozdes_belge_yeniden_islenir_ayni_surumde_atlanir", async () => {
    const k = kanun();
    await yaz(k, KANUN_METNI);
    expect((await belgeSatiri("tr://kanun/6098"))!.isleme_surumu).toBe(ISLEME_SURUMU.mevzuat);
    expect((await yaz(k, KANUN_METNI, { alinma_zamani: "2027-01-22T10:00:00.000+03:00" })).durum).toBe("atlandi"); // aynı sürüm: yeniden işlenmez
    // Eski sürümle (0 = göçten önceki satırlar ya da eski işleme) yazılmış satır: aynı içerik yine de bir kez yeniden işlenir.
    await DB.prepare("UPDATE belge SET isleme_surumu = ?1 WHERE kimlik = 'tr://kanun/6098'").bind(ISLEME_SURUMU.mevzuat - 1).run();
    const s = await yaz(k, KANUN_METNI, { alinma_zamani: "2027-01-23T10:00:00.000+03:00" });
    expect(s).toEqual({ kimlik: "tr://kanun/6098", durum: "guncellendi", parca: 4 });
    expect((await belgeSatiri("tr://kanun/6098"))!.isleme_surumu).toBe(ISLEME_SURUMU.mevzuat);
    expect((await yaz(k, KANUN_METNI, { alinma_zamani: "2027-01-24T10:00:00.000+03:00" })).durum).toBe("atlandi"); // artık güncel
    await ftsTutarli();
  });

  test("surum_ture_gore_ayridir_kanun_yeniden_islenir_karar_islenmez", async () => {
    // Sürüm 3 arşivdeki kararların ve kanunların bugünkü sürümüdür. Kenar başlığı yalnız kanun parçasını değiştirdi: on binlerce karar aynı parçalarla yeniden yazılmamalıdır.
    await yaz(kanun(), KANUN_METNI);
    await yaz(karar(), KARAR_METNI);
    await DB.prepare("UPDATE belge SET isleme_surumu = 3").run();
    const yeniden = { alinma_zamani: "2027-01-23T10:00:00.000+03:00" };
    expect((await yaz(kanun(), KANUN_METNI, yeniden)).durum).toBe("guncellendi");
    const { db, kayit } = izlenenDb(DB);
    expect((await yaz(karar(), KARAR_METNI, yeniden, sahteBaglam({ env: baglamEnv(db) }))).durum).toBe("atlandi");
    expect(kayit.satirlar).toEqual([]);
    expect((await DB.prepare("SELECT tur, isleme_surumu FROM belge ORDER BY tur").all()).results).toEqual([
      { tur: "karar", isleme_surumu: 3 },
      { tur: "mevzuat", isleme_surumu: 4 },
    ]);
  });
});

describe("sicakBelgeGetir", () => {
  test("yazilan_belge_geri_okunur_kismi_ve_maske_korunur", async () => {
    const k = kanun();
    await yaz(k, `${KANUN_METNI}\nMADDE 4 – Telefon 0532 123 45 67 ile aranır.`, { kaynak_kolu: "arsiv_tohum", tamlik: "kismi" });
    const g = (await sicakBelgeGetir(ab, "tr://kanun/6098"))!;
    expect(g).toMatchObject({ tamlik: "kismi", kaynak_kolu: "arsiv_tohum", alinma_zamani: ZAMAN_UTC });
    expect(g.kunye).toMatchObject({ tip: "mevzuat", mevzuat_no: "6098", ad: "Türk Borçlar Kanunu" });
    expect(g.metin).toContain("MADDE 2 – Kiralayan kiralananı");
    expect(g.metin).toContain("[TELEFON]");
    expect(g.metin).not.toContain("0532");
    // Madde başlıkları satır başında kalır: `maddeAyikla`-biçimli tüketiciler yeniden kurulmuş metinde de bulur.
    expect(g.metin.split("\n").some((s) => s.startsWith("MADDE 3 –"))).toBe(true);
  });

  test("olmayan_ya_da_gecersiz_kimlik_null", async () => {
    expect(await sicakBelgeGetir(ab, "tr://kanun/9999")).toBeNull();
    expect(await sicakBelgeGetir(ab, "")).toBeNull();
    expect(await sicakBelgeGetir(ab, undefined as unknown as string)).toBeNull();
  });

  test("bozuk_kunye_null_doner", async () => {
    await yaz(kanun(), KANUN_METNI);
    await DB.prepare("UPDATE belge SET kunye_json = '{\"tip\":\"yok\"}' WHERE kimlik = 'tr://kanun/6098'").run();
    expect(await sicakBelgeGetir(ab, "tr://kanun/6098")).toBeNull();
  });
});

describe("günlük", () => {
  test("gunluk_yalniz_kimlik_ve_sayi_tasir_metin_ya_da_maske_asla", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    const gizli = "Gizlimetin kelimesi 10000000146 ile birlikte";
    await yaz(adressizKarar("yargitay:1"), `${gizli} kararın gerekçesidir.`);
    await yaz(adressizKarar("bedesten:2"), "Kısa."); // kaybeden yol da günlüğe yazar
    await yaz(kanun(), ""); // atlanan yol
    expect(satirlar.length).toBeGreaterThan(0);
    for (const s of satirlar) {
      expect(s).not.toMatch(/Gizlimetin|10000000146|gerekçesidir|Kısa/);
      expect(() => JSON.parse(s)).not.toThrow(); // yapılandırılmış satır
    }
  });
});

describe("kota sayacı bütünlüğü", () => {
  test("kotaDurumu_yazilan_satiri_gosterir", async () => {
    const { db, kayit } = izlenenDb(DB);
    await yaz(kanun(), KANUN_METNI, {}, sahteBaglam({ env: baglamEnv(db) }));
    const d = await kotaDurumu(DB, SAAT);
    expect(d.d1_yazilan_satir.kullanilan).toBe(kayit.satirlar[0]);
    // kotaAyir doğrudan çağrısı ile aynı sayaçtır (tek kaynak).
    expect(await kotaAyir(DB, "d1_yazilan_satir", 1, SAAT)).toBe(true);
    expect((await kotaDurumu(DB, SAAT)).d1_yazilan_satir.kullanilan).toBe(kayit.satirlar[0]! + 1);
  });
});
