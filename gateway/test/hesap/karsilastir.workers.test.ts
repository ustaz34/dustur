// Madde karşılaştırması (süre hesabı, Görev 5): süre dosyasındaki parmak izleri arşivdeki madde metniyle karşılaştırılır. D1 yerel ve gerçektir; ağ yoktur.
//
// 1960 öncesi seriden kanunların (2004, 7201) `tr://kanun/<no>` belgesi yoktur, arşivde Bedesten kimliğiyle dururlar. Kimlikler ve 7201'in gömülü 7/a biçimi gerçektir, madde metinleri kısaltılmıştır.

import { beforeEach, describe, expect, test, vi } from "vitest";

import { donemBasi } from "../../src/arsiv/kota";
import { D1_OKUMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import { arsivBelgesi, ESKI_SERI_BELGELERI, KARSILASTIRMA_BUTCESI_MS, maddeleriKarsilastir } from "../../src/hesap/karsilastir";
import { izlemeOku } from "../../src/hesap/izleme";
import { maddeIzi } from "../../src/hesap/madde-izi";
import type { SureKatalogu } from "../../src/hesap/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import surelerJson from "../../src/uretilen/sureler.json";
import type { MevzuatKunye } from "../../src/tipler";
import { baglamEnv, DB, eskiSeriKanunYaz, hataliDb, kanun, SAAT, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";

const ab = sahteBaglam();
const yalniz = { vektorle: false };

const KVKK_18 = "MADDE 18 – (3) İdari para cezası kararlarına karşı on beş gün içinde dava açılabilir.";
const KVKK_13 = "MADDE 13 – (2) Veri sorumlusu talebi en geç otuz gün içinde sonuçlandırır.";
const IYUK_8 = "Madde 8 – 1. Süreler, tebliğ, yayın veya ilan tarihini izleyen günden itibaren işlemeye başlar.";
const TEBLIGAT_7 = "Madde 7 – Tebligat uçakla veya postada kullanılan diğer seri veya hususi vasıtalarla da yaptırılabilir.";
const TEBLIGAT_7A = "Madde 7/a - (Ek : 11/1/2011-6099/2 md.) (Değişik:28/2/2018-7101/48 md.)\nElektronik yolla tebligat, muhatabın elektronik adresine ulaştığı tarihi izleyen beşinci günün sonunda yapılmış sayılır.";
const IIK_62 = "Madde 62 – (Değişik: 18/2/1965-538/33 md.)\nİtiraz etmek istiyen borçlu, itirazını yedi gün içinde bildirmeye mecburdur.";

const kvkkMetni = (m18 = KVKK_18) => `KİŞİSEL VERİLERİN KORUNMASI KANUNU\nVeri sorumlusuna başvuru\n${KVKK_13}\nKabahatler\n${m18}`;
const tebligatMetni = (m7a = TEBLIGAT_7A) => `TEBLİGAT KANUNU\nUçak, telgraf ve diğer vasıtalarla tebligat ve ücretleri:\n${TEBLIGAT_7}\nElektronik tebligat:\n${m7a}\nTebliğ evrakının nüshaları:\nMadde 8 – Tebliğ olunacak her nevi evrak iki nüshadır.`;

const kvkk = (metin = kvkkMetni()) => yazBelge(ab, kanun("6698", { ad: "KİŞİSEL VERİLERİN KORUNMASI KANUNU" }), metin, yalniz);
const iyuk = () => yazBelge(ab, kanun("2577", { ad: "İDARİ YARGILAMA USULÜ KANUNU" }), `İDARİ YARGILAMA USULÜ KANUNU\nSürelerle ilgili genel esaslar:\n${IYUK_8}`, yalniz);
/** 1960 öncesi seriden kanunun künyesi, tohumun yazdığı biçimde: kendi kimliği, tertip 3, adres yok. */
const eski = (no: string, id: string, ad: string): MevzuatKunye => kanun(no, { kaynak: "bedesten", kimlik: `bedesten_mevzuat:${id}`, ad, tur: "KANUN", tertip: "3", rg_tarihi: null, tr_uri: null });
const TEBLIGAT = eski("7201", "103234", "TEBLİGAT KANUNU");
const tebligat = (metin = tebligatMetni()) => yazBelge(ab, TEBLIGAT, metin, yalniz);
const iik = () => yazBelge(ab, eski("2004", "102993", "İCRA VE İFLAS KANUNU"), `İCRA VE İFLAS KANUNU\nİTİRAZ\n1 – Süresi ve şekli:\n${IIK_62}`, yalniz);

const bek = async (tr_uri: string, metin: string, tertip?: string) => ({ tr_uri, metin_sha256: await maddeIzi(metin), ...(tertip === undefined ? {} : { tertip }) });
const YOK = { durum: "karsilastirilamadi", degisen: [], arsiv_metin_tarihi: null, gunler: [] };
const GUNU = "2027-01-20";

/** Gerçek D1'i sarar: `belge` ve `parca` okuyan her çalıştırmanın deyimini ve okuduğu satırı kaydeder. `beklet`: deyimler bu kadar gecikir. */
function sayanDb(beklet = 0) {
  const kayit = { deyimler: [] as string[], okunan: 0 };
  const sar = (sql: string, d: D1PreparedStatement): D1PreparedStatement =>
    ({
      bind: (...x: unknown[]) => sar(sql, d.bind(...x)),
      all: async () => {
        kayit.deyimler.push(sql);
        if (beklet > 0) await new Promise((coz) => setTimeout(coz, beklet));
        const r = await d.all();
        kayit.okunan += r.meta.rows_read ?? 0;
        return r;
      },
    }) as unknown as D1PreparedStatement;
  const db = new Proxy(DB, {
    get(hedef, ad) {
      if (ad === "prepare") return (sql: string) => (/FROM (?:belge|parca)\b/u.test(sql) ? sar(sql, hedef.prepare(sql)) : hedef.prepare(sql));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { baglam: sahteBaglam({ env: baglamEnv(db) }), kayit };
}

beforeEach(async () => {
  await temizle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

test("ayni_metin_ayni", async () => {
  await kvkk();
  await iyuk();
  const beklenen = [await bek("tr://kanun/6698/m18/f3", KVKK_18, "5"), await bek("tr://kanun/6698/m13/f2", KVKK_13), await bek("tr://kanun/2577/m8/f1", IYUK_8), await bek("tr://kanun/2577/m8/f2", IYUK_8)];
  expect(await maddeleriKarsilastir(ab, beklenen)).toEqual({ durum: "ayni", degisen: [], arsiv_metin_tarihi: GUNU, gunler: [GUNU, GUNU, GUNU, GUNU] });
});

test("bir_sozcuk_degisirse_degismis", async () => {
  await kvkk(kvkkMetni(KVKK_18.replace("on beş gün", "otuz gün")));
  const beklenen = [await bek("tr://kanun/6698/m18/f3", KVKK_18), await bek("tr://kanun/6698/m18/f1", KVKK_18), await bek("tr://kanun/6698/m13/f2", KVKK_13)];
  expect(await maddeleriKarsilastir(ab, beklenen)).toEqual({ durum: "degismis", degisen: ["6698 m.18"], arsiv_metin_tarihi: GUNU, gunler: [GUNU, GUNU, GUNU] });
});

test("gorunmez_karakter_degisiklik_sayilmaz", async () => {
  await kvkk();
  // Süzgeçten önce arşive girmiş parça: sözcüğün içinde etiket harfi ve yön imi durur, okurken süzülür.
  const ham = KVKK_18.replace("beş", "be\u200e\u{e0041}ş");
  await DB.prepare("UPDATE parca SET ham = ?1 WHERE madde_no = '18'").bind(ham).run();
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18)])).toMatchObject({ durum: "ayni", degisen: [] });
});

test("madde_yoksa_degismis_sayilir", async () => {
  await kvkk();
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/6698/gecici-m3", "GEÇİCİ MADDE 3 – (2) Görülmekte olan başvurular.")])).toMatchObject({ durum: "degismis", degisen: ["6698 geçici m.3"] });
  // Başka biçimde kesilmiş madde: numarası var, madde satırı yok.
  await DB.prepare("UPDATE parca SET ham = 'Kabahatler' WHERE madde_no = '18'").run();
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18)])).toMatchObject({ durum: "degismis", degisen: ["6698 m.18"] });
});

test("kismi_kanunda_madde_yoksa_karsilastirilamadi", async () => {
  const yok = await bek("tr://kanun/6698/m900", "MADDE 900 – Eksik.");
  const [var18, var13] = [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/6698/m13", KVKK_13)];
  const kismi = (metin: string) => yazBelge(ab, kanun("6698"), metin, { ...yalniz, tamlik: "kismi" });
  await kismi(kvkkMetni());
  expect(await maddeleriKarsilastir(ab, [var18, yok])).toEqual({ ...YOK, arsiv_metin_tarihi: GUNU, gunler: [GUNU, GUNU] });
  expect(await maddeleriKarsilastir(ab, [var18, var13])).toMatchObject({ durum: "ayni" });
  // Kısmi metinde bulunan ama farklı olan madde değişmiştir; bulunmayan adıyla anılmaz.
  await temizle();
  await kismi(kvkkMetni(KVKK_18.replace("on beş gün", "otuz gün")));
  expect(await maddeleriKarsilastir(ab, [yok, var18])).toMatchObject({ durum: "degismis", degisen: ["6698 m.18"] });
});

test("kanun_yoksa_karsilastirilamadi", async () => {
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/2577/m8", IYUK_8)])).toEqual(YOK);
  await kvkk();
  // Öbürleri aynı da olsa «aynı» denmez; okunan metnin günü yine yazılır.
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/2577/m8", IYUK_8)])).toEqual({ ...YOK, arsiv_metin_tarihi: GUNU, gunler: [GUNU, null] });
  // Karşılaştırılacak madde yoksa ya da adres madde göstermiyorsa da «aynı» denmez.
  expect(await maddeleriKarsilastir(ab, [])).toEqual(YOK);
  expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/6698", KVKK_18)])).toMatchObject({ durum: "karsilastirilamadi" });
});

test("arsiv_kapaliysa_karsilastirilamadi", async () => {
  expect(await maddeleriKarsilastir(null, [await bek("tr://kanun/6698/m18", KVKK_18)])).toEqual(YOK);
});

test("d1_hatasinda_karsilastirilamadi", async () => {
  await kvkk();
  for (const desen of [/FROM belge\b/u, /FROM parca\b/u, /\bkota\b/u]) {
    const { db, vurulan } = hataliDb(DB, desen);
    expect(await maddeleriKarsilastir(sahteBaglam({ env: baglamEnv(db) }), [await bek("tr://kanun/6698/m18", "MADDE 18 – Başka.")]), String(desen)).toEqual(YOK);
    expect(vurulan.sayi, String(desen)).toBeGreaterThan(0);
  }
});

test("butce_asilirsa_karsilastirilamadi", async () => {
  await kvkk();
  const { baglam } = sayanDb(400);
  const beklenen = [await bek("tr://kanun/6698/m18", KVKK_18)];
  expect(await maddeleriKarsilastir(baglam, beklenen, { butceMs: 30 })).toEqual(YOK);
  expect(await maddeleriKarsilastir(baglam, beklenen)).toMatchObject({ durum: "ayni" });
});

test("bütçe verilmezse üç saniyedir", async () => {
  expect(KARSILASTIRMA_BUTCESI_MS).toBe(3_000);
  const asili = sahteBaglam({ env: baglamEnv(new Proxy(DB, { get: () => () => ({ bind: () => ({ all: () => new Promise(() => undefined) }) }) })) });
  const beklenen = [await bek("tr://kanun/6698/m18", KVKK_18)];
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    let sonuc: unknown = null;
    const is = maddeleriKarsilastir(asili, beklenen).then((r) => (sonuc = r));
    await vi.advanceTimersByTimeAsync(2_999);
    expect(sonuc).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await is;
    expect(sonuc).toEqual(YOK);
  } finally {
    vi.useRealTimers();
  }
});

test("düşen karşılaştırma günlüğe nedeniyle yazılır; madde ve iz yazılmaz", async () => {
  await kvkk();
  const beklenen = [await bek("tr://kanun/6698/m18", KVKK_18)];
  const gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const satirlar = () => gunluk.mock.calls.map(([s]) => String(s)).filter((s) => s.includes("hesap_karsilastirma_uyari"));
  await maddeleriKarsilastir(ab, beklenen);
  expect(satirlar()).toEqual([]);
  await maddeleriKarsilastir(sahteBaglam({ env: baglamEnv(hataliDb(DB, /FROM parca\b/u).db) }), beklenen);
  await maddeleriKarsilastir(sayanDb(300).baglam, beklenen, { butceMs: 20 });
  expect(satirlar().map((s) => JSON.parse(s) as unknown)).toEqual(["okunamadi", "zaman_asimi"].map((neden) => ({ zaman: expect.any(String), olay: "hesap_karsilastirma_uyari", neden })));
});

test("bozuk künye yalnız kendi kanununu yok sayar", async () => {
  await kvkk(kvkkMetni(KVKK_18.replace("on beş gün", "otuz gün")));
  await iyuk();
  const [m18, m13, m8] = [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/6698/m13", KVKK_13), await bek("tr://kanun/2577/m8", IYUK_8)];
  await DB.prepare("UPDATE belge SET kunye_json = '{bozuk' WHERE kimlik = 'tr://kanun/2577'").run();
  expect(await maddeleriKarsilastir(ab, [m8, m18])).toMatchObject({ durum: "degismis", degisen: ["6698 m.18"] });
  expect(await maddeleriKarsilastir(ab, [m8, m13])).toEqual({ ...YOK, arsiv_metin_tarihi: GUNU, gunler: [null, GUNU] });
});

test("dipnot_kayinca_madde_degismis_sayilmaz", async () => {
  const m61 = (no: number, sure = "yirmi temmuzdan otuz bir ağustosa kadar") => `Madde 61 – 1. İdare mahkemeleri her yıl ${sure} çalışmaya ara verirler.[${no}]`;
  const yaz = (metin: string) => yazBelge(ab, kanun("2577", { ad: "İDARİ YARGILAMA USULÜ KANUNU" }), `İDARİ YARGILAMA USULÜ KANUNU\n${metin}`, yalniz);
  const beklenen = [await bek("tr://kanun/2577/m61/f1", m61(50))];
  await yaz(m61(51));
  expect(await maddeleriKarsilastir(ab, beklenen)).toMatchObject({ durum: "ayni", degisen: [] });
  await yaz(m61(51, "bir ağustostan otuz bir ağustosa kadar"));
  expect(await maddeleriKarsilastir(ab, beklenen)).toMatchObject({ durum: "degismis", degisen: ["2577 m.61"] });
});

test("biri_degisik_biri_yoksa_degismis", async () => {
  await kvkk(kvkkMetni(KVKK_18.replace("on beş gün", "otuz gün")));
  const yok = await bek("tr://kanun/2577/m8", IYUK_8);
  const degisik = await bek("tr://kanun/6698/m18", KVKK_18);
  for (const beklenen of [[yok, degisik], [degisik, yok]]) expect(await maddeleriKarsilastir(ab, beklenen)).toMatchObject({ durum: "degismis", degisen: ["6698 m.18"] });
});

test("tek_sorguda_okur", async () => {
  await kvkk();
  await iyuk();
  await tebligat();
  const beklenen = [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/6698/m13", KVKK_13), await bek("tr://kanun/2577/m8", IYUK_8), await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A, "3")];
  const olc = async () => {
    const { baglam, kayit } = sayanDb();
    expect(await maddeleriKarsilastir(baglam, beklenen)).toMatchObject({ durum: "ayni" });
    expect(kayit.deyimler.filter((d) => /\bparca\b/u.test(d))).toHaveLength(1);
    expect(kayit.deyimler).toHaveLength(2);
    return kayit.okunan;
  };
  const once = await olc();
  // Okunan satır, arşivdeki öbür belgelerin sayısıyla büyümez (1960 öncesi kanun künyeler taranarak aranmaz).
  for (let i = 0; i < 25; i++) await yazBelge(ab, eski(`${3000 + i}`, `9${i}`, `ESKİ KANUN ${i}`), `MADDE 8 – Hüküm ${i}.`, yalniz);
  expect(await olc()).toBe(once);
});

describe("1960 öncesi seri (2004, 7201)", () => {
  test("tertip 1–3 verilince belge kaynak kimliğiyle bulunur; gömülü 7/a ayrı karşılaştırılır", async () => {
    await tebligat();
    await iik();
    const beklenen = [await bek("tr://kanun/7201/m7-a/f4", TEBLIGAT_7A, "3"), await bek("tr://kanun/2004/m62/f1", IIK_62, "3")];
    expect(await maddeleriKarsilastir(ab, beklenen)).toEqual({ durum: "ayni", degisen: [], arsiv_metin_tarihi: GUNU, gunler: [GUNU, GUNU] });
    await tebligat(tebligatMetni(TEBLIGAT_7A.replace("beşinci günün", "yedinci günün")));
    expect(await maddeleriKarsilastir(ab, beklenen)).toMatchObject({ durum: "degismis", degisen: ["7201 m.7/A"] });
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7", TEBLIGAT_7, "3")])).toMatchObject({ durum: "ayni" });
  });

  test("tertip verilmemişse ve arşivde yalnız eski seri varsa karşılaştırılamadı, değişmiş değil", async () => {
    await tebligat();
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A)])).toEqual(YOK);
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m900", "MADDE 900 – Yok.")])).toEqual(YOK);
  });

  test("aynı numaralı yeni seri kanunla hiçbir yönde karışmaz", async () => {
    const yeni = "Madde 7/a - Yeni seri kanunun hükmü.";
    await yazBelge(ab, kanun("7201", { ad: "YENİ SERİ KANUN" }), `YENİ SERİ KANUN\n${yeni}`, yalniz);
    // Arşivde yalnız yeni seri: tertip 3'ün belgesi yoktur.
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A, "3")])).toEqual(YOK);
    await tebligat();
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A, "3"), await bek("tr://kanun/7201/m7-a", yeni, "5"), await bek("tr://kanun/7201/m7-a", yeni)])).toMatchObject({ durum: "ayni" });
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7-a", yeni, "3")])).toMatchObject({ durum: "degismis" });
    expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A, "5")])).toMatchObject({ durum: "degismis" });
  });

  test("eşlemedeki kimlikte başka bir kanun, KHK ya da yeni seri duruyorsa karşılaştırılmaz", async () => {
    const beklenen = [await bek("tr://kanun/7201/m7-a", TEBLIGAT_7A, "3")];
    for (const ozel of [{ mevzuat_no: "7202" }, { tur: "KHK" }, { tertip: null }]) {
      await temizle();
      await yazBelge(ab, { ...TEBLIGAT, ...ozel }, tebligatMetni(), yalniz);
      expect(await maddeleriKarsilastir(ab, beklenen), JSON.stringify(ozel)).toEqual(YOK);
    }
    await temizle();
    await tebligat();
    await DB.prepare("UPDATE belge SET kunye_json = json_set(kunye_json, '$.tertip', '5')").run();
    expect(await maddeleriKarsilastir(ab, beklenen)).toEqual(YOK);
  });

  test("tr://kanun/<no> kimliğinde koruma öncesi yazılmış eski seri ya da tertibi bilinmeyen kanun okunmaz", async () => {
    for (const tertip of ["3", null]) {
      await temizle();
      await eskiSeriKanunYaz(ab, "6698", tertip, kvkkMetni(), yalniz);
      expect(await maddeleriKarsilastir(ab, [await bek("tr://kanun/6698/m18", KVKK_18, "5")]), String(tertip)).toEqual(YOK);
    }
  });

  test("arsivBelgesi: yalnız elle doğrulanmış eşleme; numaradan kimlik uydurulmaz", () => {
    expect(ESKI_SERI_BELGELERI).toEqual({ "2004": "bedesten_mevzuat:102993", "7201": "bedesten_mevzuat:103234" });
    expect(arsivBelgesi({ tr_uri: "tr://kanun/7201/m7-a", tertip: "3" })).toBe("bedesten_mevzuat:103234");
    expect(arsivBelgesi({ tr_uri: "tr://kanun/2577/m8", tertip: "5" })).toBe("tr://kanun/2577");
    expect(arsivBelgesi({ tr_uri: "tr://kanun/2577/m8" })).toBe("tr://kanun/2577");
    for (const d of [{ tr_uri: "tr://kanun/6183/m58", tertip: "3" }, { tr_uri: "tr://kanun/7201/m7-a", tertip: "9" }, { tr_uri: "tr://yonetmelik/46293/m3" }]) expect(arsivBelgesi(d), d.tr_uri).toBeNull();
  });
});

test("okuma kotası doluysa karşılaştırılamadı; parça okunmaz", async () => {
  await kvkk();
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
  const { baglam, kayit } = sayanDb();
  expect(await maddeleriKarsilastir(baglam, [await bek("tr://kanun/6698/m18", KVKK_18)])).toEqual(YOK);
  expect(kayit.deyimler.filter((d) => /\bparca\b/u.test(d))).toEqual([]);
});

test("nöbetin işareti, son okuması ve bekleyen kalem gerçek D1'den tek deyimle okunur", async () => {
  const kaynak = { kurallar: kurallarJson as never, katalog: surelerJson as unknown as SureKatalogu };
  const yaz = (ad: string, deger: unknown) => DB.prepare("INSERT OR REPLACE INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, 'x')").bind(ad, JSON.stringify(deger)).run();
  const dayanaklar = ["tr://kanun/7201/m7-a/f4", "tr://kanun/2004/m62/f1"].map((tr_uri, i) => ({ tr_uri, metin_sha256: "ab"[i]!.repeat(64) }));
  expect(await izlemeOku(ab, dayanaklar, kaynak)).toEqual({ degisen: [], okumalar: [null, null], okunamadi: false, bekleyen: [] });
  const kayit = (madde: string, son_okuma: string, dogrulanan: string) => ({ mevzuat_id: "1", kunye_gunu: null, son_okuma, bicim: null, maddeler: { [madde]: { iz: "0", notlar: [], dipnot: 0, dogrulanan: { [dogrulanan.repeat(16)]: "0" } } } });
  await yaz("nobet:uyum", {
    surum: 1,
    kanunlar: { "7201": kayit("7/A", "2027-01-05", "a"), "2004": kayit("62", "2027-01-03", "b") },
    degisenler: { "sure:sayim": { maddeler: { "7201 m.7/A": { neden: "metin_degisti" } }, ilk_gorulme: "2027-01-05" } },
  });
  await yaz("takip:bekleyen", { liste: [{ id: "rg:20270104-1", gun: "2027-01-04", grup: "kanun", hedefler: [{ t: "ad", r: "temel", ad: "İcra ve İflâs Kanunu" }], tekrar: [] }] });
  await yaz("takip:son_gun", { gun: "2027-01-05" });
  const deyimler: string[] = [];
  const db = new Proxy(DB, { get: (h, ad) => (ad === "prepare" ? (sql: string) => (deyimler.push(sql), h.prepare(sql)) : (Reflect.get(h, ad) as () => unknown).bind(h)) });
  expect(await izlemeOku(sahteBaglam({ env: baglamEnv(db) }), dayanaklar, kaynak)).toEqual({ degisen: [{ ad: "7201 m.7/A", okuma: "2027-01-05", gorulme: null }], okumalar: ["2027-01-05", "2027-01-03"], okunamadi: false, bekleyen: [{ kanun_no: "2004", gun: "2027-01-04" }] });
  expect(deyimler).toHaveLength(1);
});

describe("arsiv_metin_tarihi", () => {
  const beklenen = async () => [await bek("tr://kanun/6698/m18", KVKK_18), await bek("tr://kanun/2577/m8", IYUK_8)];

  test("tohumdan yüklenen metnin günü görüntü günüdür, yükleme günü değil; birden çok kanunda en eskisi yazılır", async () => {
    await yazBelge(ab, kanun("6698"), kvkkMetni(), { ...yalniz, kaynak_kolu: "arsiv_tohum", kaynak_veri: JSON.stringify({ goruntu_tarihi: "2026-12-14" }) });
    await iyuk();
    expect(await maddeleriKarsilastir(ab, await beklenen())).toEqual({ durum: "ayni", degisen: [], arsiv_metin_tarihi: "2026-12-14", gunler: ["2026-12-14", GUNU] });
  });

  test("bir kanunun metin günü bilinmiyorsa gün yazılmaz", async () => {
    await yazBelge(ab, kanun("6698"), kvkkMetni(), { ...yalniz, kaynak_kolu: "arsiv_tohum" });
    await iyuk();
    expect(await maddeleriKarsilastir(ab, await beklenen())).toEqual({ durum: "ayni", degisen: [], arsiv_metin_tarihi: null, gunler: [null, GUNU] });
  });
});
