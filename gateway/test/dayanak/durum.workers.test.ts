// Kararın andığı maddelerin karardan sonraki değişikliği (`dayanakEkleri`) ve maddeleri arşivden okuyan `maddeleriOku`. D1 yereldir (miniflare), göç ve yazma hattı gerçektir.
// Karar metinleri sentetiktir; madde metinlerinde notların yazımı kaynağınkidir.
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { maddeAdresi } from "../../src/arsiv/mevzuat-kolu";
import { D1_OKUMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import { ACIKLAMALAR, dayanakEkleri, NEDENLER, NOTLAR } from "../../src/dayanak/durum";
import { KANUN_KABUL_YILI } from "../../src/dayanak/kanun-kabul-yili";
import { maddeleriOku, parcaNo } from "../../src/dayanak/madde-oku";
import { YURURLUK_GUNU } from "../../src/dayanak/yururluk-gunu";
import { KANUN_ADLARI } from "../../src/kanun-adlari";
import { DayanakDurumu, type DayanakMaddesi, type MevzuatKunye } from "../../src/tipler";
import { baglamEnv, DB, hataliDb, kanun, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const YURUTME = "Madde 900 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
const KVKK = [
  "Madde 5 – (1) Kişisel veriler ilgili kişinin açık rızası olmaksızın işlenemez.",
  "Madde 6 – (1) Özel nitelikli kişisel veriler şunlardır.\n(2) (Mülga:2/3/2024-7499/33 md.)\n(3) (Değişik:2/3/2024-7499/33 md.) Özel nitelikli kişisel verilerin işlenmesi yasaktır.",
].join("\n");

const ab = sahteBaglam();
const yaz = (no: string, metin: string, ozel: Parameters<typeof yazBelge>[3] = {}, kunye: Record<string, unknown> = {}) => yazBelge(ab, kanun(no, kunye), `${metin}\n${YURUTME}`, { vektorle: false, ...ozel });
/** 1960 öncesi seriden kanun: kaynak kimliğiyle yazılır. */
const eskiKunye = (no: string) => ({ kaynak: "bedesten_mevzuat", kimlik: `bedesten_mevzuat:1${no}`, tertip: "3" });
const tohum = (dipnotlar: string) => ({ kaynak: "tohum", kaynak_kolu: "arsiv_tohum" as const, kaynak_veri: JSON.stringify({ veri_seti: "ornek", dipnotlar }) });

const karar = (karar_tarihi: string | null, ...atiflar: string[]) => ({ metin: `Davada ${atiflar.join(" ve ")} uyarınca hüküm kurulmuştur.`, karar_tarihi });
async function tek(tarih: string | null, ...atiflar: string[]) {
  const [ek] = await dayanakEkleri(ab, [karar(tarih, ...atiflar)]);
  DayanakDurumu.parse(ek!.dayanak_durumu);
  return { ...ek!, durum: ek!.dayanak_durumu!, ilk: ek!.dayanak_durumu!.maddeler[0] as DayanakMaddesi };
}

/** Çalıştırılan SQL metinleri. */
function izle(gercek: D1Database): { db: D1Database; sql: string[] } {
  const sql: string[] = [];
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare") return (metin: string) => (sql.push(metin), hedef.prepare(metin));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, sql };
}
const baglamla = (db: D1Database): ArsivBaglami => sahteBaglam({ env: baglamEnv(db) });
const okunanSatir = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<number>("kullanilan")) ?? 0;

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  await temizle();
});

describe("dayanakEkleri: durumlar", () => {
  test("karardan_sonraki_not_isaretlenir", async () => {
    await yaz("6698", KVKK);
    const { ilk, uyarilar, notlar, durum } = await tek("2022-05-10", "6698 sayılı Kanunun 6. maddesi");
    expect(ilk).toEqual({
      kanun_no: "6698",
      madde: "6",
      tr_uri: "tr://kanun/6698/m6",
      durum: "karardan_sonra_degisti",
      degisiklikler: [{ tarih: "2024-03-02", tur: "mulga", kapsam: "parca", metin: "Mülga:2/3/2024-7499/33 md.", kanun_no: "7499", kaynak: "metin" }],
      neden: null,
    });
    expect(uyarilar).toEqual(["underlying_norm_amended"]);
    expect(notlar).toEqual([]);
    expect(durum).toMatchObject({ toplam_madde: 1, kesildi: false });
  });

  test("kabul_ile_yururluk_arasi_belirsizdir", async () => {
    await yaz("6698", KVKK);
    const { ilk, uyarilar } = await tek("2024-04-15", "6698 sayılı Kanunun 6. maddesi");
    expect(ilk.durum).toBe("yururluk_belirsiz");
    expect(ilk.degisiklikler.map((n) => n.tarih)).toEqual(["2024-03-02"]);
    expect(uyarilar).toEqual([]);
  });

  test("eski_not_isaret_vermez", async () => {
    await yaz("6698", KVKK);
    const { ilk, uyarilar, durum } = await tek("2026-01-10", "6698 sayılı Kanunun 6. maddesi");
    expect(ilk).toMatchObject({ durum: "not_bulunamadi", degisiklikler: [], neden: null });
    expect(uyarilar).toEqual([]);
    expect(durum.aciklama).toBe("Karardan sonraki tarihi taşıyan not bulunamadı; bu, maddenin aynı kaldığını göstermez.");
  });

  test.each([
    ["bir gün önce", "2024-03-01", "karardan_sonra_degisti"],
    ["aynı gün", "2024-03-02", "yururluk_belirsiz"],
    ["tam 12 ay", "2025-03-02", "yururluk_belirsiz"],
    ["12 ay bir gün", "2025-03-03", "not_bulunamadi"],
  ])("sinir: %s", async (_ad, tarih, beklenen) => {
    await yaz("6698", KVKK);
    expect((await tek(tarih, "6698 sayılı Kanunun 6. maddesi")).ilk.durum).toBe(beklenen);
  });

  test("en_agir_durum_kazanir_ve_en_yeni_iki_not_doner", async () => {
    await yaz("6000", "Madde 5 – (Değişik: 1/2/2012-6200/1 md.) Metin.\n(2) (Ek: 3/4/2014-6500/2 md.) Metin.\n(3) (Ek: 5/6/2016-6700/3 md.) Metin.\n(4) (Ek: 7/8/2018-7100/4 md.) Metin.");
    const { ilk } = await tek("2012-06-01", "6000 sayılı Kanunun 5. maddesi");
    expect(ilk.durum).toBe("karardan_sonra_degisti");
    expect(ilk.degisiklikler.map((n) => n.tarih)).toEqual(["2018-08-07", "2016-06-05"]); // 2012-02-01 notu karardan öncedir, listelenmez
    expect(ilk.neden).toBe("karardan sonraki tarihi taşıyan 3 not var, en yeni 2 not yazıldı");
  });

  test("iptal_notunun_gunu_aciklanir", async () => {
    await yaz("6000", "Madde 5 – Birinci cümle.\n(2) (İptal: Anayasa Mahkemesinin 5/7/2018 tarihli ve E.:2018/1, K.:2018/2 sayılı Kararı ile.)");
    const { ilk, durum } = await tek("2015-06-01", "6000 sayılı Kanunun 5. maddesi");
    expect(ilk.degisiklikler).toMatchObject([{ tarih: "2018-07-05", tur: "iptal", kanun_no: null }]);
    expect(durum.aciklama).toContain(ACIKLAMALAR.iptal);
  });

  test("khk_numarasi_metin_olarak_kalir", async () => {
    await yaz("6000", "Madde 5 – (Değişik: 2/7/2018-KHK-703/9 md.) Metin.");
    expect((await tek("2015-06-01", "6000 sayılı Kanunun 5. maddesi")).ilk.degisiklikler[0]!.kanun_no).toBe("KHK-703");
  });
});

describe("dayanakEkleri: denetlenemeyenler", () => {
  test("ortak_numarada_guncel_kanunun_notu_eski_karara_yazilmaz", async () => {
    await yaz("657", "Madde 4 – (Değişik: 30/5/1974 - KHK-12/1 md.) Kamu hizmetleri memurlar eliyle görülür.");
    const { ilk, uyarilar } = await tek("1955-03-01", "657 sayılı Kanunun 4. maddesi");
    expect(ilk).toEqual({ kanun_no: "657", madde: "4", tr_uri: null, durum: "denetlenemedi", degisiklikler: [], neden: NEDENLER.kanundanEski });
    expect(uyarilar).toEqual([]);
    // Güncel kanundan sonraki kararda numara odur.
    expect((await tek("1970-03-01", "657 sayılı Kanunun 4. maddesi")).ilk.durum).toBe("karardan_sonra_degisti");
  });

  test("kanundan_eski_karar_denetlenemez", async () => {
    await yaz("6098", "Madde 352 – (Değişik: 1/2/2020-7200/1 md.) Kiracı yazılı olarak üstlenirse kira sözleşmesi sona erdirilebilir.");
    expect((await tek("2005-03-01", "6098 sayılı Kanunun 352. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.kanundanEski, degisiklikler: [] });
  });

  test("tabloda_olmayan_guncel_kanun_kendinden_kucuk_numaranin_yilindan_eski_karara_baglanmaz", async () => {
    // Güncel seride numara yılla artar. 1955 tarihli 6570 (kira) arşivde yoktur; 2014 tarihli 6570 onun yerine okunmamalı.
    await yaz("6570", "Madde 7 – (Değişik: 1/2/2020-7200/1 md.) Başkan merkezi temsil eder.");
    expect((await tek("2005-03-01", "6570 sayılı Kanunun 7. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.kanundanEski, tr_uri: null, degisiklikler: [] });
    expect((await tek("2018-03-01", "6570 sayılı Kanunun 7. maddesi")).ilk.durum).toBe("karardan_sonra_degisti");
  });

  test("tablodaki_guncel_kanunlarin_yili_numarayla_artar", () => {
    // Yıl alt sınırı buna dayanır: sırayı bozan bir satır, başka kanunların kararlarını yanlışlıkla denetim dışı bırakırdı.
    const yillar = [...KANUN_KABUL_YILI].filter(([, yil]) => yil >= 1960).sort(([a], [b]) => Number(a) - Number(b)).map(([, yil]) => yil);
    expect(yillar.length).toBeGreaterThan(30);
    expect(yillar).toEqual([...yillar].sort((a, b) => a - b));
  });

  test("numarasini_iki_kanun_tasiyorsa_denetlenmez", async () => {
    await yaz("3201", "Madde 3 – (Değişik: 1/2/2020-7200/1 md.) Borçlanma yazılı istekle yapılır.");
    await yaz("6772", "Madde 1 – İlave tediye yapılır. (Ek: 1/2/2022-7300/1 md.)", {}, eskiKunye("6772"));
    expect((await tek("2010-03-01", "3201 sayılı Kanunun 3. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.ikiKanun, tr_uri: null });
    // 2017'de aynı numarayla başka bir kanun çıktı: öncesindeki karar arşivdekini, sonrasındaki belki öbürünü anıyor.
    expect((await tek("2010-03-01", "6772 sayılı Kanunun 1. maddesi")).ilk.durum).toBe("karardan_sonra_degisti");
    expect((await tek("2019-03-01", "6772 sayılı Kanunun 1. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.ikiKanun });
  });

  test("arsivde_yalniz_eski_adasi_olan_kanunun_yerine_adasi_okunmaz", async () => {
    await yaz("6723", "Madde 1 – (Değişik: 1/2/2020-7200/1 md.) Başka bir kanunun hükmü.", {}, eskiKunye("6723")); // tabloda 2016 tarihli
    expect((await tek("2018-03-01", "6723 sayılı Kanunun 1. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.ikiKanun });
  });

  test("arsivde_olmayan_kanun_denetlenemez", async () => {
    await yaz("6698", KVKK);
    const { durum, uyarilar } = await tek("1995-03-01", "818 sayılı Kanunun 41. maddesi");
    expect(durum.maddeler).toEqual([{ kanun_no: "818", madde: "41", tr_uri: null, durum: "denetlenemedi", degisiklikler: [], neden: NEDENLER.arsivdeYok }]);
    expect(uyarilar).toEqual([]);
    expect((await tek("2020-03-01", "6698 sayılı Kanunun 77. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.arsivdeYok });
  });

  test("karar_tarihi_yoksa_denetlenemez", async () => {
    await yaz("6698", KVKK);
    expect((await tek(null, "6698 sayılı Kanunun 6. maddesi")).ilk).toMatchObject({ durum: "denetlenemedi", neden: NEDENLER.tarihYok, degisiklikler: [] });
  });

  test("kanunu_metindeki_tanimdan_cikan_madde_denetlenmez", async () => {
    await yaz("4077", "Madde 5 – (Değişik: 1/2/2030-7900/1 md.) Metin.");
    const [ek] = await dayanakEkleri(ab, [{ metin: "4077 sayılı Tüketicinin Korunması Hakkında Kanun yürürlüktedir. Mahkeme TKHK m. 5 uyarınca karar vermiştir.", karar_tarihi: "2010-03-01" }]);
    expect(ek!.dayanak_durumu!.maddeler).toMatchObject([{ kanun_no: "4077", madde: "5", durum: "denetlenemedi", neden: NEDENLER.tanimdan }]);
  });
});

describe("dayanakEkleri: aynı adlı eski kanun", () => {
  const birGunOnce = (g: string) => new Date(Date.parse(`${g}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  // Günler tablodan okunmaz, burada ayrıca yazılıdır: tablodaki bir yazım yanlışı testi de değiştirmemeli.
  const GUNLER: [no: string, gun: string][] = [
    ["5237", "2005-06-01"], ["5271", "2005-06-01"], ["4721", "2002-01-01"], ["6098", "2012-07-01"], ["6102", "2012-07-01"], ["6100", "2011-10-01"], ["4857", "2003-06-10"],
    ["6502", "2014-05-28"], ["5718", "2007-12-12"], ["2709", "1982-11-09"], ["1136", "1969-07-07"], ["193", "1961-01-01"], ["213", "1961-01-01"],
  ];
  test("yururluk_gunleri_tam_listedir", () => expect([...YURURLUK_GUNU]).toEqual(GUNLER));

  test.each(GUNLER)("numarasız ad: %s yürürlükten (%s) önceki karara bağlanmaz", async (no, gun) => {
    const satir = KANUN_ADLARI.find((k) => k.no === no)!;
    expect(KANUN_KABUL_YILI.get(no) ?? 0).toBeLessThanOrEqual(Number(gun.slice(0, 4)));
    for (const ad of [satir.ad, ...satir.kisaltmalar]) {
      // Arşiv boştur: yürürlük gününden başlayarak arşive bakılır, önceki günde bakılmaz.
      expect((await tek(birGunOnce(gun), `${ad} m. 5`)).ilk, ad).toMatchObject({ kanun_no: no, durum: "denetlenemedi", neden: NEDENLER.kanundanEski });
      expect((await tek(gun, `${ad} m. 5`)).ilk, ad).toMatchObject({ kanun_no: no, neden: `${NEDENLER.arsivdeYok}; ${NEDENLER.numarasiz}` });
    }
  });

  test("kabul_ile_yururluk_arasindaki_karara_yeni_kanunun_notu_yazilmaz", async () => {
    await yaz("6102", "Madde 5 – (Değişik: 26/6/2012-6335/2 md.) Ticari davalara asliye ticaret mahkemesi bakar.");
    const { ilk, uyarilar } = await tek("2012-03-05", "TTK'nın 5. maddesi");
    expect(ilk).toEqual({ kanun_no: "6102", madde: "5", tr_uri: null, durum: "denetlenemedi", degisiklikler: [], neden: NEDENLER.kanundanEski });
    expect(uyarilar).toEqual([]);
    expect(NEDENLER.kanundanEski).toContain("aynı numaralı ya da aynı adlı");
  });

  test.each([
    ["numara yok", "2015-12-03", "TTK'nın 336. maddesi", true],
    ["numara başka yerde yazıyor", "2015-12-03", "6102 sayılı Kanun yürürlüktedir ve TTK'nın 336. maddesi", false],
    ["aynı sayı esas numarasında", "2015-12-03", "2012/6102 esas sayılı dosya ve TTK'nın 336. maddesi", true],
    ["aynı sayı daha büyük sayının içinde", "2015-12-03", "16102 ve 61025 lira, TTK'nın 336. maddesi", true],
    ["beş yılın son günü", "2017-06-30", "TTK'nın 336. maddesi", true],
    ["beş yıl doldu", "2017-07-01", "TTK'nın 336. maddesi", false],
  ])("numarasız atıf, %s", async (_ad, tarih, metin, soylenir) => {
    await yaz("6102", "Madde 336 – (Değişik: 28/3/2023-7445/1 md.) Kuruluş belgeleri şunlardır.");
    const { ilk, uyarilar } = await tek(tarih, metin);
    expect(ilk).toMatchObject({ durum: "karardan_sonra_degisti", neden: soylenir ? NEDENLER.numarasiz : null });
    expect(uyarilar).toEqual(["underlying_norm_amended"]); // durum ve uyarı aynı kalır
  });

  test("eskisi_olmayan_kanunda_numarasiz_atif_kuskulu_degildir", async () => {
    await yaz("6698", KVKK);
    expect((await tek("2018-05-10", "KVKK'nın 6. maddesi")).ilk).toMatchObject({ durum: "karardan_sonra_degisti", neden: null });
  });
});

describe("dayanakEkleri: arşivdeki metnin eksikleri", () => {
  const ESKI_NOT = "Madde 5 – (Değişik: 1/2/2010-6000/1 md.) Metin.";

  test("kismi_kayit_soylenir_ek_sorgu_acilmaz", async () => {
    await yaz("6000", ESKI_NOT, { tamlik: "kismi" });
    const { db, sql } = izle(DB);
    const [ek] = await dayanakEkleri(baglamla(db), [karar("2024-03-01", "6000 sayılı Kanunun 5. maddesi")]);
    expect(ek!.dayanak_durumu!.maddeler[0]).toMatchObject({ durum: "not_bulunamadi", neden: NEDENLER.kismi });
    expect(sql.filter((x) => /FROM belge/.test(x) && /kaynak_kolu/.test(x))).toHaveLength(1); // imsiz madde: parça sorgusunun içinde
    expect(sql.filter((x) => /FROM parca/.test(x))).toHaveLength(1);
    // Karardan sonraki not bulunsa da başkası eksik olabilir.
    expect((await tek("2009-01-01", "6000 sayılı Kanunun 5. maddesi")).ilk).toMatchObject({ durum: "karardan_sonra_degisti", neden: NEDENLER.kismi });
  });

  test("karardan_once_alinmis_metin_soylenir", async () => {
    await yaz("6000", ESKI_NOT, { alinma_zamani: "2022-05-10T12:00:00.000+03:00" });
    expect((await tek("2022-05-11", "6000 sayılı Kanunun 5. maddesi")).ilk).toMatchObject({ durum: "not_bulunamadi", neden: NEDENLER.eskiMetin });
    expect((await tek("2022-05-10", "6000 sayılı Kanunun 5. maddesi")).ilk.neden).toBeNull();
  });

  test("tohumda_yuklemenin_degil_metnin_gunune_bakilir", async () => {
    const veri = (x: unknown) => ({ kaynak: "tohum", kaynak_kolu: "arsiv_tohum" as const, kaynak_veri: JSON.stringify(x) }); // yükleme günü 2027
    await yaz("6000", ESKI_NOT, veri({ goruntu_tarihi: "2022-05-10" }));
    expect((await tek("2024-03-01", "6000 sayılı Kanunun 5. maddesi")).ilk.neden).toBe(NEDENLER.eskiMetin);
    await yaz("6001", ESKI_NOT, veri([{ goruntu_tarihi: "2022-05-10" }, { goruntu_tarihi: "2026-05-10" }]));
    expect((await tek("2024-03-01", "6001 sayılı Kanunun 5. maddesi")).ilk.neden).toBeNull();
    await yaz("6002", ESKI_NOT, veri({}));
    expect((await tek("2024-03-01", "6002 sayılı Kanunun 5. maddesi")).ilk.neden).toBeNull(); // günü bilinmiyor, tahmin edilmez
  });

  test("ayni_numarali_iki_madde_soylenir", async () => {
    await yaz("6000", "Madde 5 – Metin.\nGeçici Madde 1 – Birinci hüküm.\nGeçici Madde 1 – (Ek: 1/2/2020-7200/1 md.) İkinci hüküm.");
    expect((await tek("2015-03-01", "6000 sayılı Kanunun geçici 1. maddesi")).ilk).toMatchObject({ madde: "geçici 1", durum: "not_bulunamadi", neden: NEDENLER.ikiMadde });
    expect((await tek("2015-03-01", "6000 sayılı Kanunun 5. maddesi")).ilk.neden).toBeNull();
  });

  test("harfli_yazim_bent_olabilir", async () => {
    await yaz("6831", "Madde 2 – Orman sınırları dışına çıkarma.", {}, eskiKunye("6831"));
    expect((await tek("2015-03-01", "6831 sayılı Kanunun 2/B maddesi")).ilk).toMatchObject({ madde: "2/B", durum: "denetlenemedi", neden: NEDENLER.bentOlabilir });
    expect((await tek("2015-03-01", "6831 sayılı Kanunun 77. maddesi")).ilk.neden).toBe(NEDENLER.arsivdeYok);
  });
});

describe("dayanakEkleri: yanıt", () => {
  test("yirmi_birinci_madde_kesilir", async () => {
    await yaz("6000", Array.from({ length: 21 }, (_, i) => `Madde ${i + 1} – Hüküm ${i + 1}.`).join("\n"));
    const { durum } = await tek("2020-01-01", ...Array.from({ length: 21 }, (_, i) => `6000 sayılı Kanunun ${21 - i}. maddesi`));
    expect(durum.maddeler.map((m) => m.madde)).toEqual(Array.from({ length: 20 }, (_, i) => `${21 - i}`)); // geçiş sırası
    expect(durum).toMatchObject({ toplam_madde: 21, kesildi: true });
    expect(durum.aciklama).toContain(ACIKLAMALAR.kesildi);
  });

  test("atif_tavani_ve_kanunu_anlasilmayan_madde_soylenir", async () => {
    const [cok, bagsiz] = await dayanakEkleri(ab, [
      karar("2020-01-01", ...Array.from({ length: 101 }, (_, i) => `6000 sayılı Kanunun ${i + 1}. maddesi`)),
      { metin: "Mahkeme aynı Kanun'un 350. maddesi uyarınca hüküm kurmuştur.", karar_tarihi: "2020-01-01" },
    ]);
    expect(cok!.dayanak_durumu!.aciklama).toContain(ACIKLAMALAR.atifKesildi);
    expect(cok!.dayanak_durumu!.aciklama).not.toContain(ACIKLAMALAR.baglanamayan);
    expect(bagsiz!.dayanak_durumu!.aciklama).toBe(`${ACIKLAMALAR.atifYok} ${ACIKLAMALAR.baglanamayan}`);
  });

  test("fikralar_tek_maddedir", async () => {
    await yaz("6698", KVKK);
    const { durum } = await tek("2022-01-01", "6698 sayılı Kanunun 6/1. maddesi", "6698 sayılı Kanunun 6/3. maddesi", "6698 sayılı Kanunun 5. maddesi");
    expect(durum.maddeler.map((m) => [m.madde, m.durum])).toEqual([["6", "karardan_sonra_degisti"], ["5", "not_bulunamadi"]]);
    expect(durum.toplam_madde).toBe(2);
  });

  test("madde_anmayan_karar_bos_liste_alir_arsive_gidilmez", async () => {
    const { db, sql } = izle(DB);
    const [ek] = await dayanakEkleri(baglamla(db), [{ metin: "Davanın reddine karar verildi.", karar_tarihi: "2020-01-01" }]);
    expect(ek).toEqual({ dayanak_durumu: { maddeler: [], toplam_madde: 0, kesildi: false, aciklama: ACIKLAMALAR.atifYok }, uyarilar: [], notlar: [] });
    expect(sql).toEqual([]);
    expect(await dayanakEkleri(baglamla(db), [])).toEqual([]);
  });

  test("kirk_karar_tek_kota_cagrisi", async () => {
    await yaz("6698", KVKK);
    await yaz("6000", "Madde 5 – (Değişik: 1/2/2010-6000/1 md.) Metin.");
    const { db, sql } = izle(DB);
    const ekler = await dayanakEkleri(baglamla(db), Array.from({ length: 40 }, (_, i) => karar(`${2000 + (i % 25)}-05-10`, "6698 sayılı Kanunun 6. maddesi", "6000 sayılı Kanunun 5. maddesi")));
    expect(ekler).toHaveLength(40);
    expect(ekler[22]!.dayanak_durumu!.maddeler[0]!.durum).toBe("karardan_sonra_degisti"); // 2022
    expect(ekler[24]!.dayanak_durumu!.maddeler[0]!.durum).toBe("yururluk_belirsiz"); // 2024: her karar kendi tarihiyle
    expect(sql.filter((s) => /UPDATE kota SET kullanilan = kullanilan \+ \?1 WHERE kalem = \?2 AND/.test(s))).toHaveLength(1);
    expect(sql.filter((s) => /FROM parca/.test(s))).toHaveLength(1);
    // Sayaçta tahmin değil gerçek okuma kalır.
    expect(await okunanSatir()).toBeGreaterThan(0);
    expect(await okunanSatir()).toBeLessThan(100);
  });

  test("d1_hatasi_ve_zaman_asimi_null_ve_not_verir", async () => {
    await yaz("6698", KVKK);
    const k = karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi");
    const { db } = hataliDb(DB, /FROM parca/);
    expect(await dayanakEkleri(baglamla(db), [k])).toEqual([{ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR.hata] }]);
    const asili = new Proxy(DB, { get: (hedef, ad) => (ad === "prepare" ? () => ({ bind: () => ({ all: () => new Promise(() => undefined) }) }) : Reflect.get(hedef, ad, hedef)) });
    expect(await dayanakEkleri(baglamla(asili), [k], 1)).toEqual([{ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR.zamanAsimi] }]);
  });

  test("okuma_kotasi_doluysa_sorgu_calismaz_not_soyler", async () => {
    await yaz("6698", KVKK);
    await dayanakEkleri(ab, [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")]); // sayaç satırını açar
    await DB.prepare("UPDATE kota SET kullanilan = ?1 WHERE kalem = 'd1_okunan_satir'").bind(D1_OKUMA_TAVANI_AYLIK).run();
    const { db, sql } = izle(DB);
    expect(await dayanakEkleri(baglamla(db), [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")])).toEqual([{ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR.kota] }]);
    expect(sql.filter((s) => /FROM parca/.test(s))).toEqual([]);
  });

  // Toplu çağrının payı ile aylık kota ayrıdır: biri sonraki çağrıda, öbürü ay sonunda açılır.
  test("cagrinin_okuma_payi_bittiyse_kota_doldu_denmez", async () => {
    await yaz("6698", KVKK);
    const paysiz = { ...ab, okumaPayi: { ayir: () => false, uzlastir: () => undefined } };
    expect(await dayanakEkleri(paysiz, [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")])).toEqual([{ dayanak_durumu: null, uyarilar: [], notlar: ["dayanak denetimi yapılamadı: bu toplu çağrının arşiv okuma payı bitti"] }]);
  });

  // Toplu çağrının süresi bittiyse arşive hiç sorulmaz: denetimin kendi iki saniyesi çağrının bitişini aşmaz.
  test("cagrinin_suresi_bittiyse_arsive_sorulmaz", async () => {
    await yaz("6698", KVKK);
    const { db, sql } = izle(DB);
    expect(await dayanakEkleri({ ...baglamla(db), kalanMs: () => 0 }, [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")])).toEqual([{ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR.zamanAsimi] }]);
    expect(sql).toEqual([]);
  });

  test("arsiv_dusunce_arsive_bakmayan_karar_yine_doner", async () => {
    const { db } = hataliDb(DB, /FROM (?:parca|belge)/);
    const [a, b] = await dayanakEkleri(baglamla(db), [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi"), karar("2005-05-10", "6098 sayılı Kanunun 352. maddesi")]);
    expect(a!.dayanak_durumu).toBeNull();
    expect(b!.dayanak_durumu!.maddeler[0]!.neden).toBe(NEDENLER.kanundanEski);
  });

  test("atiflari_cikarilamayan_karar_oburlerini_dusurmez", async () => {
    await yaz("6698", KVKK);
    const bozuk = { karar_tarihi: "2022-05-10", get metin(): string { throw new Error("ayıklayıcı düştü"); } };
    const [a, b] = await dayanakEkleri(ab, [bozuk, karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")]);
    expect(a).toEqual({ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR.atif] });
    expect(b!.uyarilar).toEqual(["underlying_norm_amended"]);
  });

  test("sabit_metinlerde_yasak_soz_yok", () => {
    const metinler = [ACIKLAMALAR, NEDENLER, NOTLAR].flatMap((x) => Object.values(x));
    expect(metinler.length).toBeGreaterThan(10);
    expect(metinler.flatMap(yasakSozBul)).toEqual([]);
  });

  test("gunluge_karar_metni_ve_atif_yazilmaz", async () => {
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: string) => void satirlar.push(s));
    const { db } = hataliDb(DB, /FROM (?:parca|belge)/);
    await dayanakEkleri(baglamla(db), [karar("2022-05-10", "6698 sayılı Kanunun 6. maddesi")]);
    expect(satirlar.map((s) => JSON.parse(s) as Record<string, unknown>)).toEqual([{ zaman: expect.any(String), olay: "dayanak_denetimi_hata", neden: "hata" }]);
  });
});

// K2 ölçümü (`tools/dayanak-olcum/k2.mjs --tohum 20261228`): yerel gerçek kararlardan seçilen 23 karar–madde çifti; her sonuç maddenin arşivdeki metninden elle doğrulandı. Burada yalnız künye, madde ve maddenin en yeni
// değişiklik notunun günü durur (null: maddede not yok). Madde metni sentetiktir: sınanan, bu kanunun bu tarihli kararda denetlenmesi ve günün doğru yere düşmesidir.
const K2: [kunye: string, karar_tarihi: string, kanun_no: string, madde: string, not_gunu: string | null, durum: DayanakMaddesi["durum"]][] = [
  ["Danıştay VDDK E. 2019/301 K. 2019/439", "2019-07-03", "2577", "27", "2022-06-01", "karardan_sonra_degisti"],
  ["Danıştay 4. Daire E. 2018/2681 K. 2020/3336", "2020-09-30", "2577", "45", "2026-07-16", "karardan_sonra_degisti"],
  ["İstanbul BAM 43. HD E. 2021/1200 K. 2025/10", "2025-01-09", "6100", "362", "2026-07-16", "karardan_sonra_degisti"],
  ["İstanbul 3. ATM E. 2022/807 K. 2024/1066", "2024-12-31", "6100", "166", "2026-07-16", "karardan_sonra_degisti"],
  ["Yargıtay 15. HD E. 2008/7454 K. 2009/1082", "2009-03-02", "492", "13", "2023-12-27", "karardan_sonra_degisti"],
  ["Yargıtay 19. HD E. 2009/150 K. 2009/1960", "2009-03-19", "6183", "21", "2018-02-28", "karardan_sonra_degisti"],
  ["Yargıtay 13. CD E. 2014/34611 K. 2015/19350", "2015-12-07", "5320", "8", "2016-07-01", "karardan_sonra_degisti"],
  ["Yargıtay 8. CD E. 2015/9178 K. 2015/25952", "2015-12-17", "5237", "170", "2025-12-24", "karardan_sonra_degisti"],
  ["Yargıtay 17. CD E. 2019/2008 K. 2019/12913", "2019-10-22", "5320", "geçici 2", "2024-03-02", "karardan_sonra_degisti"],
  ["Yargıtay 17. CD E. 2019/2008 K. 2019/12913", "2019-10-22", "5237", "32", "2025-12-24", "karardan_sonra_degisti"],
  ["Danıştay 3. Daire E. 2020/1101 K. 2020/4306", "2020-11-02", "2577", "54", "2014-06-18", "not_bulunamadi"],
  ["Danıştay 10. Daire E. 2015/3081 K. 2020/3755", "2020-10-13", "5737", "geçici 11", "2011-08-22", "not_bulunamadi"],
  ["İstanbul BAM 43. HD E. 2021/1200 K. 2025/10", "2025-01-09", "2004", "67", "2012-07-02", "not_bulunamadi"],
  ["İstanbul BAM 43. HD E. 2021/1200 K. 2025/10", "2025-01-09", "6102", "21", null, "not_bulunamadi"],
  ["Yargıtay 12. HD E. 2008/25176 K. 2009/5645", "2009-03-17", "2004", "366", "2005-03-02", "not_bulunamadi"],
  ["Yargıtay 19. HD E. 2009/150 K. 2009/1960", "2009-03-19", "2004", "107", null, "not_bulunamadi"],
  ["Yargıtay 20. HD E. 2015/2358 K. 2015/12867", "2015-12-17", "3402", "14", "2005-07-03", "not_bulunamadi"],
  ["Yargıtay 7. HD E. 2014/20720 K. 2015/27028", "2015-12-29", "2709", "141", null, "not_bulunamadi"],
  ["Yargıtay 15. CD E. 2017/28325 K. 2019/13188", "2019-11-27", "5237", "157", null, "not_bulunamadi"],
  ["Yargıtay 15. CD E. 2017/28325 K. 2019/13188", "2019-11-27", "5237", "207", null, "not_bulunamadi"],
  ["Danıştay 13. Daire E. 2012/2524 K. 2018/4227", "2018-12-20", "2577", "20/A", "2018-07-02", "yururluk_belirsiz"],
  ["Danıştay 15. Daire E. 2016/3011 K. 2018/7693", "2018-11-20", "5502", "41", "2018-07-02", "yururluk_belirsiz"],
  ["Ankara BAM 23. HD E. 2024/1892 K. 2025/92", "2025-01-29", "2004", "254", "2024-03-02", "yururluk_belirsiz"],
];

test("k2_ciftleri_beklenen_durumu_verir", async () => {
  expect(K2).toHaveLength(23);
  const gun = (g: string) => g.split("-").reverse().map(Number).join("/");
  const baslik = (m: string) => (m.startsWith("geçici ") ? `Geçici Madde ${m.slice(7)}` : `Madde ${m}`);
  for (const no of new Set(K2.map((c) => c[2]))) {
    const sirali = K2.filter((c) => c[2] === no).sort((a, b) => parseInt(a[3], 10) - parseInt(b[3], 10) || 0); // geriye giden numara başlık sayılmaz
    const metin = sirali.map(([, , , madde, g]) => `${baslik(madde)} – ${g === null ? "" : `(Değişik: ${gun(g)}-7999/1 md.) `}Hüküm.`).join("\n");
    await yaz(no, metin, {}, (KANUN_KABUL_YILI.get(no) ?? 9999) < 1960 ? eskiKunye(no) : {});
  }
  const ekler = await dayanakEkleri(ab, K2.map(([, tarih, no, madde]) => karar(tarih, `${no} sayılı Kanunun ${madde}${/\d$/.test(madde) ? "." : ""} maddesi`)));
  const okunan = ekler.map((e, i) => [K2[i]![0], ...e.dayanak_durumu!.maddeler.map((m) => [m.kanun_no, m.madde, m.degisiklikler[0]?.tarih ?? null, m.durum])]);
  expect(okunan).toEqual(K2.map(([kunye, , no, madde, g, durum]) => [kunye, [no, madde, durum === "not_bulunamadi" ? null : g, durum]]));
});

describe("maddeleriOku", () => {
  test("parca_no_arsivdeki_parcanin_numarasidir", async () => {
    // `mevzuat-kolu.ts` `parcaNumarasi` ile aynı kural (`344`, `305_a`); burada önekli madde de çözülür. Arşivin kendi parçalayıcısına bağlanır.
    const maddeler: [string, string][] = [["5", "Madde 5"], ["5/A", "Madde 5/A"], ["53/Ç", "Madde 53/Ç"], ["150/I", "Madde 150/I"], ["ek 4", "Ek Madde 4"], ["geçici 3", "Geçici Madde 3"], ["mükerrer 257", "Mükerrer Madde 257"], ["muvakkat 1", "Muvakkat Madde 1"]];
    await yaz("6000", maddeler.map(([no, baslik]) => `${baslik} – Hüküm ${no}.`).join("\n"));
    const { results } = await DB.prepare("SELECT madde_no FROM parca WHERE madde_no IS NOT NULL ORDER BY sira").all<{ madde_no: string }>();
    expect(maddeler.map(([no]) => parcaNo(no))).toEqual(results.slice(0, maddeler.length).map((r) => r.madde_no));
    const okunan = await maddeleriOku(ab, maddeler.map(([madde]) => ({ kanun_no: "6000", madde })));
    for (const [no] of maddeler) {
      expect(okunan.get(`6000/${no}`), no).toMatchObject({ kimlik: "tr://kanun/6000", metin: expect.stringContaining(`Hüküm ${no}.`), dipnotlar: null });
      expect(okunan.get(`6000/${no}`)!.tr_uri, no).toBe(maddeAdresi("tr://kanun/6000", {} as MevzuatKunye, parcaNo(no)));
    }
    expect(okunan.get("6000/53/Ç")!.tr_uri).toBeNull(); // adres harfi katlar, m53-c başka maddedir
  });

  test("anahtar_istenen_yazimdir_okunamayan_yazim_null", async () => {
    await yaz("6000", "Ek Madde 4 – Metin.");
    const o = await maddeleriOku(ab, [{ kanun_no: "06000", madde: "Ek Madde 4" }, { kanun_no: "6000", madde: "4-6" }, { kanun_no: "6000", madde: "9" }]);
    expect([...o.keys()]).toEqual(["06000/Ek Madde 4", "6000/4-6", "6000/9"]);
    expect([...o.values()].map((k) => k?.tr_uri ?? null)).toEqual(["tr://kanun/6000/ek-m4", null, null]);
  });

  test("ortak_numarada_eskisi_guncelin_yerine_okunmaz", async () => {
    await yaz("3201", "Madde 3 – Eski kanunun hükmü.", {}, eskiKunye("3201"));
    await yaz("2004", "Madde 3 – Eski kanunun hükmü.", {}, eskiKunye("2004"));
    const o = await maddeleriOku(ab, ["3201", "2004"].map((kanun_no) => ({ kanun_no, madde: "3" })));
    expect([...o].map(([a, k]) => [a, k?.kimlik ?? null])).toEqual([["3201/3", null], ["2004/3", "bedesten_mevzuat:12004"]]);
  });

  test("alt_parcalar_sirayla_birlesir", async () => {
    const fikralar = Array.from({ length: 60 }, (_, i) => `(${i + 1}) ${"Hüküm sözü ".repeat(30)}${i + 1}.`);
    await yaz("6000", `Madde 5 – ${fikralar.join("\n")}\n(61) (Ek: 1/2/2020-7200/1 md.) Son.\nMadde 6 – Öbür.`);
    expect((await DB.prepare("SELECT count(*) AS n FROM parca WHERE madde_no = '5'").first<{ n: number }>())!.n).toBeGreaterThan(1);
    const { metin } = (await maddeleriOku(ab, [{ kanun_no: "6000", madde: "5" }])).get("6000/5")!;
    expect([...metin.matchAll(/^(?:Madde 5 – )?\((\d+)\)/gm)].map((m) => Number(m[1]))).toEqual(Array.from({ length: 61 }, (_, i) => i + 1));
    expect(metin).not.toContain("Öbür");
  });

  test("bin_dokuz_yuz_altmis_oncesi_kanun_kaynak_kimligiyle_okunur", async () => {
    await yaz("2004", "Madde 89 – (Değişik: 17/7/2003-4949/21 md.) Haciz ihbarnamesi.", {}, eskiKunye("2004"));
    const { ilk } = await tek("2000-01-01", "2004 sayılı Kanunun 89. maddesi");
    expect(ilk).toMatchObject({ durum: "karardan_sonra_degisti", tr_uri: null });
  });

  test("yalniz_istenen_kanunlarin_parcalari_okunur", async () => {
    for (const no of ["6000", "6001", "6002"]) await yaz(no, Array.from({ length: 30 }, (_, i) => `Madde ${i + 1} – Hüküm.`).join("\n"));
    await maddeleriOku(ab, [{ kanun_no: "6000", madde: "5" }]);
    expect(await okunanSatir()).toBeLessThan(60); // tablo 93 satır; bütün tablo taransaydı en az o kadar olurdu
  });
});

describe("maddeleriOku: dipnotlar", () => {
  const DIPNOT = "[1] 1/2/2010 tarihli ve 6000 sayılı Kanunun 1 inci maddesiyle bu fıkra değiştirilmiştir.\n[2] 15/8/2017 tarihli ve 694 sayılı KHK’nin 9 uncu maddesiyle, bu fıkrada yer alan “üç” ibaresi “beş” şeklinde değiştirilmiştir. Bakınız: [3].\n[3] Bu dipnot bir tarih taşımaz.";
  const METIN = "Madde 5 – (1) Süre beş gündür.[2]\nMadde 6 – (1) Metin.[1]\nMadde 7 – Dipnotsuz.";

  test("tohumun_dipnotu_maddeye_dagitilir_ve_degisikligi_soyler", async () => {
    await yaz("6001", METIN, tohum(DIPNOT));
    const { db, sql } = izle(DB);
    const o = await maddeleriOku(baglamla(db), ["5", "6", "7"].map((madde) => ({ kanun_no: "6001", madde })));
    expect(o.get("6001/5")!.dipnotlar).toBe(DIPNOT.split("\n")[1]); // [3]e gönderme, tanımların başını değiştirmez
    expect(o.get("6001/6")!.dipnotlar).toBe(DIPNOT.split("\n")[0]);
    expect(o.get("6001/7")!.dipnotlar).toBeNull();
    expect(sql.filter((s) => /dipnotlar/.test(s))).toHaveLength(1);
    const { ilk, uyarilar } = await tek("2015-06-01", "6001 sayılı Kanunun 5. maddesi");
    expect(ilk).toMatchObject({ durum: "karardan_sonra_degisti", degisiklikler: [{ tarih: "2017-08-15", tur: "degisik", kapsam: "parca", kanun_no: "KHK-694", kaynak: "dipnot" }] });
    expect(uyarilar).toEqual(["underlying_norm_amended"]);
  });

  test("dipnot_imi_yoksa_dipnot_alani_okunmaz", async () => {
    await yaz("6001", METIN, tohum(DIPNOT));
    const { db, sql } = izle(DB);
    await maddeleriOku(baglamla(db), [{ kanun_no: "6001", madde: "7" }]);
    expect(sql.filter((s) => /dipnotlar/.test(s))).toEqual([]);
  });

  test("birlesik_kaynak_verisinde_son_yuklemeninki_okunur", async () => {
    await yaz("6001", METIN, tohum(DIPNOT));
    await DB.prepare("UPDATE belge SET kaynak_veri = ?1 WHERE kimlik = 'tr://kanun/6001'").bind(JSON.stringify([{ dipnotlar: "[2] Eski tanım." }, { dipnotlar: DIPNOT }])).run();
    expect((await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")!.dipnotlar).toBe(DIPNOT.split("\n")[1]);
    await DB.prepare("UPDATE belge SET kaynak_veri = 'bozuk' WHERE kimlik = 'tr://kanun/6001'").run();
    expect((await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")!.dipnotlar).toBeNull();
  });

  test("canlidan_yenilenen_metinde_tohumun_dipnotu_degil_metnin_kendi_dipnotu_okunur", async () => {
    // Numaralar iki kaynakta ayrıdır: tohumun [2]si canlı metnin [2]si değildir.
    await yaz("6001", METIN, tohum(DIPNOT));
    await yazBelge(ab, kanun("6001"), `${METIN}\n${YURUTME}\n[1] 3/3/2003 tarihli ve 4800 sayılı Kanunla bu fıkra eklenmiştir.\n[2] 4/4/2004 tarihli ve 5100 sayılı Kanunun 2 nci maddesiyle bu fıkra değiştirilmiştir.`, { vektorle: false, alinma_zamani: "2027-02-20T15:00:00.000+03:00" });
    expect(await DB.prepare("SELECT kaynak_kolu FROM belge WHERE kimlik = 'tr://kanun/6001'").first("kaynak_kolu")).toBe("canli");
    expect((await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")!.dipnotlar).toBe("[2] 4/4/2004 tarihli ve 5100 sayılı Kanunun 2 nci maddesiyle bu fıkra değiştirilmiştir.");
    expect((await tek("2015-06-01", "6001 sayılı Kanunun 5. maddesi")).ilk.durum).toBe("not_bulunamadi"); // tohumunki okunsaydı 2017 notu çıkardı
  });

  test("yurutme_maddesi_taninmayan_canli_metinde_blok_son_maddenin_parcasindadir_onun_metni_sayilmaz", async () => {
    await yazBelge(ab, kanun("6001"), `Madde 5 – (1) Süre beş gündür.[2]\nMadde 6 – (1) Son hüküm.[1]\n${DIPNOT}`, { vektorle: false });
    expect((await DB.prepare("SELECT ham FROM parca WHERE madde_no = '6'").first<{ ham: string }>())!.ham).toContain("[3] Bu dipnot");
    const o = await maddeleriOku(ab, ["5", "6"].map((madde) => ({ kanun_no: "6001", madde })));
    expect(o.get("6001/5")).toMatchObject({ dipnotlar: DIPNOT.split("\n")[1], eksikDipnot: [] });
    expect(o.get("6001/6")).toMatchObject({ metin: "Madde 6 – (1) Son hüküm.[1]", dipnotlar: DIPNOT.split("\n")[0], eksikDipnot: [] });
  });

  test("dipnot_blogu_cok_parcaliysa_hepsi_okunur_bolunen_tanimin_devami_da", async () => {
    // 657'de blok 17, 213'te 10 parçadır. Yürütme maddesi tanınınca bloğun parçaları maddesizdir; uzun tanımın devamında satır başında im yoktur.
    const uzun = Array.from({ length: 160 }, (_, i) => `${i + 1}) Eski fıkranın ${i + 1} numaralı satırı burada durur, metni aynen aktarılmıştır.`).join("\n");
    const tanimlar = Array.from({ length: 60 }, (_, i) => `[${i + 1}] ${(i % 28) + 1}/3/${1960 + i} tarihli ve ${7000 + i} sayılı Kanunun 1 inci maddesiyle, bu fıkrada yer alan “${"eski söz ".repeat(20)}” ibaresi değiştirilmiştir.`);
    tanimlar.push(`[61] Bu fıkra aşağıdaki gibi iken:\n${uzun}\n1/2/2023 tarihli ve 7440 sayılı Kanunun 2 nci maddesiyle değiştirilmiştir.`);
    await yazBelge(ab, kanun("6001"), `Madde 5 – (1) İlk.[1]\nMadde 6 – (1) Orta.[40]\nMadde 7 – (1) Son.[61]\n${YURUTME}\n${tanimlar.join("\n")}`, { vektorle: false });
    const { results } = await DB.prepare("SELECT ham FROM parca WHERE sira >= (SELECT min(sira) FROM parca WHERE instr(ham, '[1] ') > 0) ORDER BY sira").all<{ ham: string }>();
    expect(results.length).toBeGreaterThan(3);
    expect(results.filter(({ ham }) => !/^\[/m.test(ham)).length).toBeGreaterThan(0);
    const { durum } = await tek("2022-06-01", "6001 sayılı Kanunun 5. maddesi", "6001 sayılı Kanunun 6. maddesi", "6001 sayılı Kanunun 7. maddesi");
    const o = await maddeleriOku(ab, ["5", "6", "7"].map((madde) => ({ kanun_no: "6001", madde })));
    expect([...o.values()].map((k) => k!.eksikDipnot)).toEqual([[], [], []]);
    expect(o.get("6001/6")!.dipnotlar).toBe(tanimlar[39]);
    expect(durum.maddeler[2]).toMatchObject({ durum: "karardan_sonra_degisti", degisiklikler: [{ tarih: "2023-02-01", kanun_no: "7440" }] });
  });

  test("maddenin_imleri_sirasiz_da_olsa_iki_tanim_da_okunur", async () => {
    await yaz("6001", "Madde 5 – (1) Süre beş gündür.[2]\n(2) Süre uzatılabilir.[1]", tohum(DIPNOT));
    const k = (await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")!;
    expect(k.dipnotlar).toBe(DIPNOT.split("\n").slice(0, 2).join("\n"));
    expect((await tek("2009-06-01", "6001 sayılı Kanunun 5. maddesi")).ilk.degisiklikler.map((n) => n.tarih)).toEqual(["2017-08-15", "2010-02-01"]);
  });

  test("tanimi_arsivde_olmayan_dipnot_soylenir", async () => {
    await yaz("6001", "Madde 5 – (1) Süre beş gündür.[2][3]\nMadde 6 – (1) (Değişik: 1/2/2020-7200/1 md.) Metin.[4]");
    expect((await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")).toMatchObject({ dipnotlar: null, eksikDipnot: [2, 3] });
    const { durum } = await tek("2015-06-01", "6001 sayılı Kanunun 5. maddesi", "6001 sayılı Kanunun 6. maddesi");
    expect(durum.maddeler.map((m) => [m.durum, m.neden])).toEqual([
      ["not_bulunamadi", `${NEDENLER.dipnotEksik}: [2], [3]`],
      ["karardan_sonra_degisti", null], // değişiklik zaten bulundu
    ]);
  });

  test("kenar_basligindaki_im_maddenindir_ust_basligi_anlatan_tanim_degildir", async () => {
    const tanimlar = [
      "[1] 3/3/2015 tarihli ve 6600 sayılı Kanunla bu bölüm başlığı “Çeşitli Hükümler” iken metne işlendiği şekilde değiştirilmiştir.",
      "[2] 4/4/2016 tarihli ve 6700 sayılı Kanunun 2 nci maddesiyle, bu maddenin birinci fıkrasında yer alan “altı ay” ibaresi “üç yıl” şeklinde değiştirilmiştir.",
      "[3] Bu üst başlık “Süreler” iken, 5/5/2017 tarihli ve 7000 sayılı Kanunla metne işlendiği şekilde değiştirilmiştir.",
    ];
    await yaz("6001", "Madde 4 – Önceki madde.\nB) Süreler[1][3]\n1. Zamanaşımı[2]\nMadde 5 – (1) Süre üç yıldır.\nMadde 6 – (1) Metin.[3]", tohum(tanimlar.join("\n")));
    const o = await maddeleriOku(ab, ["5", "6"].map((madde) => ({ kanun_no: "6001", madde })));
    expect(o.get("6001/5")!.metin).toMatch(/^B\) Süreler\[1\]\[3\]\n1\. Zamanaşımı\[2\]\nMadde 5/);
    expect(o.get("6001/5")!.dipnotlar).toBe(tanimlar[1]);
    expect(o.get("6001/6")!.dipnotlar).toBe(tanimlar[2]); // gövdedeki imin tanımı süzülmez
    // Üst başlıktan söz etse de maddeyi anlatan tanım alınır.
    const karma = "[1] 3/3/2015 tarihli ve 6600 sayılı Kanunla bu bölümün başlığı ile bu maddenin birinci fıkrası değiştirilmiştir.";
    await yaz("6002", "Madde 4 – Önceki madde.\nB) Süreler[1]\nMadde 5 – (1) Süre üç yıldır.", tohum(karma));
    expect((await maddeleriOku(ab, [{ kanun_no: "6002", madde: "5" }])).get("6002/5")!.dipnotlar).toBe(karma);
  });

  test("ayni_numaranin_iki_tanimi_varsa_hicbiri_alinmaz", async () => {
    await yaz("6001", METIN, tohum(`${DIPNOT}\n[1] Ekli başka bir metnin dipnotu.\n[2] 1/1/2019 tarihli ve 7150 sayılı Kanunla bu madde değiştirilmiştir.\n[3] Son.`));
    expect((await maddeleriOku(ab, [{ kanun_no: "6001", madde: "5" }])).get("6001/5")!.dipnotlar).toBeNull();
  });
});
