// Kanunun değişiklik günlüğü (`tarihceKur`), dipnotun tırnak içindeki eski ve yeni sözü (`ibareler`) ve yürürlük çizelgesi (`cizelgeOku`). Notların ve çizelgenin yazımı kaynağınkidir; cümleler kısaltılmış ya da sentetiktir.
import { describe, expect, test } from "vitest";

import { maddeNoCoz } from "../../src/araclar/madde-ayikla";
import { cizelgeOku, cizelgeyiBul } from "../../src/dayanak/cizelge";
import { ibareler, maddeyeDokunur, tarihceKur, yeniOnce, type Tarihce } from "../../src/dayanak/tarihce";

const kur = (parcalar: [string | null, string][], dipnotlar: string | null = null, cizelge: string | null = null): Tarihce =>
  tarihceKur({ parcalar: parcalar.map(([madde_no, ham]) => ({ madde_no, ham })), dipnotlar, cizelge });
/** Kaydın kısa hâli: gün, düzenleme, `madde:tür[yer]` listesi. */
const oz = (t: Tarihce) => t.kayitlar.map((k) => [k.tarih, `${k.degistiren.tur} ${k.degistiren.no}`, k.degisiklikler.map((d) => `${d.madde}:${d.tur}${d.yer === null ? "" : `[${d.yer}]`}`).join(" ")]);

describe("tarihceKur", () => {
  test("ayni_gun_ayni_kanun_tek_kayittir_ve_eskiden_yeniye_siralanir", () => {
    const t = kur([
      ["2", "Madde 2 – İşçi tanımı.\n(Ek fıkra: 1/7/2006-5538/18 md.) Birinci ek.\n(Ek fıkra: 1/7/2006-5538/18 md.) İkinci ek."],
      ["3", "Madde 3 – (Değişik: 15/5/2008-5763/1 md.)\nBildirim."],
      ["20", "Madde 20 – (1) Fesih.\n(2) (Mülga: 1/7/2006-5538/19 md.)"],
    ]);
    expect(oz(t)).toEqual([
      ["2006-07-01", "kanun 5538", "2:ek[fıkra] 2:ek[fıkra] 20:mulga[(2)]"],
      ["2008-05-15", "kanun 5763", "3:degisik[maddenin bütünü]"],
    ]);
    expect(t).toMatchObject({ okunamayan: [], eksikDipnot: [], cizelge: "yok", ikiMetinli: [] });
    expect(t.kayitlar[0]).toMatchObject({ gunTuru: "kabul", yururluk: [] });
  });

  test.each([
    ["noktalı virgülle bölünmüş", "(İptal onüçüncü fıkra: Anayasa Mahkemesinin 12/6/2020 tarihli ve E.:2019/74; K.:2020/29 sayılı Kararı ile)", "aym E. 2019/74, K. 2020/29"],
    ["kesme işaretli", "(İptal: Anayasa Mahkemesi’nin 12/6/2020 tarihli ve E: 2010/52, K: 2011/113 sayılı Kararı ile.)", "aym E. 2010/52, K. 2011/113"],
    ["sayısı yazılmamış", "(İptal: Anayasa Mahkemesinin 12/6/2020 tarihli Kararı ile.)", "aym null"],
  ])("iptal kararının sayısı: %s", (_ad, not, beklenen) => {
    const t = kur([["81", `Madde 81 – Metin.\n${not}`]]);
    expect(oz(t)).toEqual([["2020-06-12", beklenen, expect.stringMatching(/^81:iptal/)]]);
    expect(t.kayitlar[0]!.gunTuru).toBe("karar");
  });

  test("iptal_ve_yeniden_duzenleme_ayri_kayittir", () => {
    const t = kur([["104", "Madde 104 – (1) Metin.\n(2) (İptal: Anayasa Mahkemesinin 23/11/2005 tarihli ve E: 2005/103, K: 2005/89 sayılı kararı ile; Yeniden düzenleme: 18/6/2014-6545/60 md.) Metin."]]);
    expect(oz(t)).toEqual([
      ["2005-11-23", "aym E. 2005/103, K. 2005/89", "104:iptal[(2)]"],
      ["2014-06-18", "kanun 6545", "104:yeniden_duzenleme[(2)]"],
    ]);
  });

  test("khk_ve_resmi_gazete_gunlu_not", () => {
    const t = kur([["39", "Madde 39 – Metin.\n(Mülga ikinci fıkra: 2/7/2018-KHK-700/145 md.)\n(Değişik fıkra:RG-31/12/2024-32769) Metin."]]);
    expect(t.kayitlar.map((k) => [k.tarih, k.gunTuru, k.degistiren])).toEqual([
      ["2018-07-02", "kabul", { tur: "khk", no: "700" }],
      ["2024-12-31", "resmi_gazete", { tur: "diger", no: null }],
    ]);
  });

  test("tarihi_okunamayan_not_uydurulmaz_sayilir", () => {
    const t = kur([["5", "Madde 5 – (Ek: 17/8/1883-2880/32 md.) Metin.\n(Mülga)\n(Değişik ikinci fıkra) Metin.\nBu fıkra (ek 3 üncü madde hükmü) ile (iptal davası) hakkındadır."]]);
    expect(t.kayitlar).toEqual([]);
    expect(t.okunamayan.map((o) => [o.madde, o.not])).toEqual([
      ["5", "(Ek: 17/8/1883-2880/32 md.)"],
      ["5", "(Mülga)"],
      ["5", "(Değişik ikinci fıkra)"],
    ]);
  });

  test("dipnottaki_eski_ve_yeni_soz_birebir_verilir", () => {
    const t = kur(
      [["814", "Madde 814 – (1) Zamanaşımı üç yıldır.[7]\n(2) Cirantaların istemleri.[8] [9]"]],
      "[7] 31/1/2012 tarihli ve 6273 sayılı Kanunun 7 nci maddesiyle, bu maddenin birinci fıkrasında yer alan “altı ay” ibaresi “üç yıl” şeklinde değiştirilmiştir.\n[8] 31/1/2012 tarihli ve 6273 sayılı Kanunla bu fıkra değiştirilmiştir.",
    );
    expect(t.kayitlar).toHaveLength(1);
    expect(t.kayitlar[0]!.degisiklikler.map(({ tur, yer, eski, yeni }) => ({ tur, yer, eski, yeni }))).toEqual([
      { tur: "degisik", yer: "birinci fıkra", eski: "altı ay", yeni: "üç yıl" },
      { tur: "degisik", yer: "(2)", eski: null, yeni: null },
    ]);
    expect(t.eksikDipnot).toEqual([{ madde: "814", araliklar: expect.any(Array), no: 9 }]);
  });

  test("iki_kanunun_dipnotunda_soz_kendi_kanununa_yazilir", () => {
    const t = kur(
      [["23", "Geçici Madde 23 – Süre uzatılır.[1]"]],
      "[1] 1/2/2010 tarihli ve 6000 sayılı Kanunla “2009” ibaresi “2012” şeklinde ve 3/3/2013 tarihli ve 6400 sayılı Kanunla “2012” ibaresi “2015” şeklinde değiştirilmiştir.",
    );
    expect(t.kayitlar.map((k) => [k.degistiren.no, ...k.degisiklikler.map((d) => [d.eski, d.yeni])])).toEqual([
      ["6000", ["2009", "2012"]],
      ["6400", ["2012", "2015"]],
    ]);
  });

  // Ayraçların yazımı kaynağınkidir (5271 m.286, 1479 ek 2, 5434 ek 67 ve geçici 135, 2839 m.4, 657 m.178, 1136 m.30).
  test.each<[string, string, string[]]>([
    ["mahkeme adıyla başlayan", "(Anayasa Mahkemesinin 27/12/2018 tarihli ve E.:2018/71 K.:2018/118 sayılı Kararı ile İptal; Yeniden Düzenleme:20/2/2019-7165/7 md.)", ["2018-12-27 aym E. 2018/71, K. 2018/118 iptal", "2019-02-20 kanun 7165 yeniden_duzenleme"]],
    ["noktayla bölünmüş", "(Ek: 19/4/1979 - 2229/33 md. Mülga: 31/5/2006-5510/106 md.)", ["1979-04-19 kanun 2229 ek", "2006-05-31 kanun 5510 mulga"]],
    ["virgülle bölünmüş", "(İptal: Anayasa Mahkemesinin 5/5/1992 tarihli ve E. 1991/33, K. 1992/32 sayılı Kararı ile, Yeniden düzenleme: 18/5/1994 - KHK-527/8 md.)", ["1992-05-05 aym E. 1991/33, K. 1992/32 iptal", "1994-05-18 khk 527 yeniden_duzenleme"]],
    ["çengelle bölünmüş", "(Yeniden düzenleme: 2/5/2001 - 4667/19 md.¸ Mülga: 28/11/2006-5558/1 md.)", ["2001-05-02 kanun 4667 yeniden_duzenleme", "2006-11-28 kanun 5558 mulga"]],
    ["teselsül, noktayla", "(8/7/1971 – 1425/7 md. İle gelen Geçici 3 üncü madde hükmü olup madde numarası teselsül ettirilmiştir. Mülga: 23/6/1983 – 2853/2 md.)", ["1983-06-23 kanun 2853 mulga"]],
    ["teselsül, iki işlem", "(29/11/1984 – KHK – 243/50 md. İle gelen Ek Madde hükmü olup madde numarası teselsül ettirilmiştir. Değişik: 21/4/2005 – 5335/3 md. ; Mülga: 31/5/2006-5510/106 md.)", ["2005-04-21 kanun 5335 degisik", "2006-05-31 kanun 5510 mulga"]],
    ["iki noktası yinelenmiş", "(Ek: 6/7/1995-KHK-562/16 md. ; Mülga: : 31/5/2006-5510/106 md.)", ["1995-07-06 khk 562 ek", "2006-05-31 kanun 5510 mulga"]],
    ["kabul değişiklik değildir", "(Değişik: 16/5/1983 - KHK 69/2 md.; Aynen kabül: 8/1/1985 - 3145/2 md.)", ["1983-05-16 khk 69 degisik"]],
    ["karar sayısı kanun sayılmaz", "(İptal: 23/10/1972 tarihli ve 7/5225 sayılı Bakanlar Kurulu Kararı.)", ["1972-10-23 diger null iptal"]],
    ["mahkemenin adından sonra bölünmüş", "(Ek cümle : 22/10/2009-5922/1 md.; İptal: Anayasa Mahkemesi’nin; 10/2/2011 tarihli ve E.: 2009/88, K.:2011/39 sayılı Kararı ile.)", ["2009-10-22 kanun 5922 ek", "2011-02-10 aym E. 2009/88, K. 2011/39 iptal"]],
  ])("ayraçtaki bütün işlemler okunur: %s", (_ad, not, beklenen) => {
    const t = kur([["286", `Madde 286 – ${not} Metin.`]]);
    expect(t.kayitlar.map((k) => `${k.tarih} ${k.degistiren.tur} ${k.degistiren.no} ${k.degisiklikler.map((d) => d.tur).join(" ")}`)).toEqual(beklenen);
    expect(t.okunamayan).toEqual([]);
  });

  test("virgulden_sonraki_islemin_kendi_yeri_vardir", () => {
    const t = kur([["80", "Madde 80 – (1) Metin. (Ek cümle: 13/2/2011-6111/37 md., Değişik üçüncü cümle: 23/2/2017-6824/14 md.) Metin."]]);
    expect(oz(t).map((x) => x[2])).toEqual(["80:ek[cümle]", "80:degisik[üçüncü cümle]"]);
  });

  test.each([
    ["günü bozuk ikinci işlem", "(Ek: 1/7/2006-5538/18 md.; Mülga: 31/2/2010-6000/1 md.)", 1],
    ["tanınmayan işlem", "(Mülga: 11/12/1935-2862/14 md.; Yeniden Yürürlük: 29/1/1936-2908/1 md.)", 1],
    ["işlemi yazılmamış ilk not", "(25/8/1999 - 4447/17 md. ; Mülga: 31/5/2006-5510/106 md. )", 1],
    ["fıkraları önden sayan", "(Fıkra iki ve üç: Ek: 19/2/1980 - 2261/1 md.; Mülga: 2/6/2007-5681/6 md.)", 0],
  ])("ayraçta okunamayan işlem sessizce düşmez: %s", (_ad, not, kayit) => {
    const t = kur([["17", `Madde 17 – ${not} Metin.`]]);
    expect(t.kayitlar).toHaveLength(kayit);
    expect(t.okunamayan.map((o) => o.madde)).toEqual(["17"]);
  });

  test("aynen_kabul_ve_metindeki_ayraclar_okunamayan_sayilmaz", () => {
    const t = kur([["4", "Madde 4 – (Ek: 13/8/1993-KHK-513/1 md.; Aynen Kabul: 22/2/1994 - 3974/1 md.) Metin (ek 3 üncü madde: 5 gün) ve (26/9/2004 tarihli ve 5237 sayılı Kanun ile ilgili olup yerine işlenmiştir.)"]]);
    expect(t.kayitlar.map((k) => k.degistiren.no)).toEqual(["513"]);
    expect(t.okunamayan).toEqual([]);
  });

  const dipnotlu = (tanim: string, metin = "Madde 5 – (1) Birinci.[1]\n(2) İkinci.") => kur([["5", metin]], `[1] ${tanim}`);
  const islemler = (t: Tarihce) => t.kayitlar.flatMap((k) => k.degisiklikler.map(({ tur, yer, eski, yeni }) => [tur, yer, eski, yeni]));
  test.each<[string, string, (string | null)[][]]>([
    ["değiştirme ve ekleme", "1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesiyle, bu maddenin birinci fıkrasında yer alan “altı ay” ibaresi “bir yıl” şeklinde değiştirilmiş ve ikinci fıkrasına “şef” ibaresinden sonra gelmek üzere “veya müdür” ibaresi eklenmiştir.", [["degisik", "birinci fıkra", "altı ay", "bir yıl"], ["ek", "ikinci fıkra", null, "veya müdür"]]],
    ["değiştirme ve kaldırma", "2/7/2018 tarihli ve 700 sayılı Kanun Hükmünde Kararnamenin 5 inci maddesiyle, bu maddede yer alan “Bakanlar Kurulu” ibaresi “Cumhurbaşkanı” şeklinde değiştirilmiş, üçüncü fıkrası yürürlükten kaldırılmıştır.", [["degisik", null, "Bakanlar Kurulu", "Cumhurbaşkanı"], ["mulga", "üçüncü fıkra", null, null]]],
    ["kaldırma ve değiştirme", "1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesiyle, bu maddenin ikinci fıkrası yürürlükten kaldırılmış ve birinci fıkrasında yer alan “on” ibaresi “yirmi” şeklinde değiştirilmiştir.", [["mulga", "ikinci fıkra", null, null], ["degisik", "birinci fıkra", "on", "yirmi"]]],
  ])("çok fiilli dipnotta her işlem kendi yeriyle yazılır: %s", (_ad, tanim, beklenen) => {
    expect(islemler(dipnotlu(tanim))).toEqual(beklenen);
  });

  test("tek_fiilli_dipnotta_iki_yer_varsa_yer_yazilmaz", () => {
    const t = dipnotlu("1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesiyle, bu maddenin birinci fıkrasında yer alan “on” ibaresi “yirmi” ve ikinci fıkrasında yer alan “beş” ibaresi “altı” şeklinde değiştirilmiştir.");
    expect(islemler(t)).toEqual([["degisik", null, "on", "yirmi"], ["degisik", null, "beş", "altı"]]);
    expect(t.kayitlar[0]!.degisiklikler[0]!.not).toContain("ikinci fıkrasında yer alan");
  });

  test("birlikte_sayilan_fikralar_bolunmez", () => {
    const t = dipnotlu("1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesinin ikinci fıkrasıyla, bu maddenin birinci ve üçüncü fıkralarında yer alan “on” ibareleri “yirmi” şeklinde değiştirilmiştir.");
    expect(islemler(t)).toEqual([["degisik", "birinci ve üçüncü fıkra", "on", "yirmi"]]);
  });

  test("sira_sayisinin_noktasi_islemi_bolmez", () => {
    // 6023 m.18
    const t = kur([["18", "Madde 18 – Metin.\n(4, 5, 6. ncı fıkralar mülga: 8/1/1985-3144/27 md.)\n(Ek fıkra: 1/7/2006-5538/18 md., 4, 5, 6. ncı fıkralar mülga: 31/5/2008-5770/3 md.)"]]);
    expect(oz(t).map((x) => x[2])).toEqual(["18:mulga[4, 5, 6. ncı fıkralar]", "18:ek[fıkra]"]);
    expect(t.okunamayan).toHaveLength(1); // ikinci ayraçtaki mülga bölünemiyor: düşmez, sayılır
  });

  test("gun_turu_gunu_kabul_diye_veren_nottan_alinir", () => {
    const t = kur([["3", "Madde 3 – Metin.[1]"], ["5", "Madde 5 – (Ek: 29/11/2018-7153/5 md.) Metin."]], "[1] 29/11/2018 tarihli ve 30621 sayılı Resmî Gazete’de yayımlanan 7153 sayılı Kanunla bu fıkra değiştirilmiştir.");
    expect(t.kayitlar.map((k) => [k.tarih, k.gunTuru, k.degisiklikler.length])).toEqual([["2018-11-29", "kabul", 2]]);
  });

  test.each([
    ["maddenin fıkrasından sonra", "bu maddenin birinci fıkrasından sonra gelmek üzere fıkra eklenmiştir."],
    ["bu fıkradan sonra", "bu fıkradan sonra gelmek üzere fıkra eklenmiştir."],
    ["iki işlemden biri", "bu maddenin birinci fıkrasından sonra gelmek üzere fıkra eklenmiş ve diğer fıkralar buna göre yeniden düzenlenmiştir."],
  ])("yeni fıkranın yeri önceki fıkra değildir: %s", (_ad, soz) => {
    expect(islemler(dipnotlu(`1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesiyle, ${soz}`))[0]).toEqual(["ek", null, null, null]);
  });

  test.each(["metinden", "madde metninden"])("kaldirilan_hukmun_%s_cikarilmasi_ayri_islem_degildir", (soz) => {
    expect(islemler(dipnotlu(`1/7/2022 tarihli ve 7417 sayılı Kanunun 5 inci maddesiyle, bu maddenin ikinci fıkrası yürürlükten kaldırılmış ve ${soz} çıkarılmıştır.`))).toEqual([["mulga", "ikinci fıkra", null, null]]);
  });

  test("resmi_gazete_gunu_kabul_gunu_sayilmaz", () => {
    const karar = dipnotlu("1/7/2022 tarihli ve 31883 sayılı Resmî Gazete’de yayımlanan 5760 sayılı Cumhurbaşkanı Kararı ile bu fıkrada yer alan “on” ibaresi “yirmi” şeklinde değiştirilmiştir.");
    expect(karar.kayitlar.map((k) => [k.tarih, k.gunTuru, k.degistiren.tur])).toEqual([["2022-07-01", "resmi_gazete", "diger"]]);
    const kanun = dipnotlu("28/12/2019 tarihli ve 30992 sayılı Resmî Gazete’de yayımlanan 7200 sayılı Kanunla bu fıkra değiştirilmiştir.");
    expect(kanun.kayitlar.map((k) => [k.tarih, k.gunTuru, k.degistiren.no])).toEqual([["2019-12-28", "resmi_gazete", "7200"]]);
  });

  test("resmi_gazete_gunlu_dipnot_ayni_kanunun_kabul_gunlu_kaydina_katilir", () => {
    const t = dipnotlu("28/12/2019 tarihli ve 30992 sayılı Resmî Gazete’de yayımlanan 7200 sayılı Kanunla bu fıkra değiştirilmiştir.", "Madde 5 – (1) Birinci.[1]\n(2) (Değişik: 20/12/2019-7200/1 md.) İkinci.");
    expect(oz(t)).toEqual([["2019-12-20", "kanun 7200", expect.any(String)]]);
    expect(t.kayitlar[0]!.degisiklikler).toHaveLength(2);
    expect(t.kayitlar[0]!.gunTuru).toBe("kabul");
  });

  test("canli_metnin_sonundaki_dipnot_blogu_maddeden_ayrilir", () => {
    const t = kur([
      ["1", "Madde 1 – Metin.[1]"],
      ["2", "Madde 2 – Bu Kanunu Cumhurbaşkanı yürütür.\n[1] 1/2/2010 tarihli ve 6000 sayılı Kanunla bu maddede yer alan “özürlü” ibaresi “engelli” şeklinde değiştirilmiştir."],
      [null, "[2] 3/3/2013 tarihli ve 6400 sayılı Kanunla bu fıkra eklenmiştir."],
    ]);
    expect(oz(t)).toEqual([["2010-02-01", "kanun 6000", "1:degisik"]]);
    expect(t.kayitlar[0]!.degisiklikler[0]).toMatchObject({ eski: "özürlü", yeni: "engelli" });
  });

  test("tarife_ve_islenemeyen_hukum_son_maddenin_sayilmaz", () => {
    const t = kur([
      ["gecici_1", "Geçici Madde 1 – (Ek: 1/2/2010-6000/1 md.) Metin.\n(1) SAYILI TARİFE[4]\nYargı harçları\n1. (Değişik: 3/3/2013-6400/2 md.) Başvurma harcı"],
      [null, "a) (Ek: 3/3/2013-6400/3 md.) Karar harcı"],
      ["gecici_1", "9/6/1932 TARİHLİ VE 2004 SAYILI KANUNA İŞLENEMEYEN HÜKÜMLER\nGeçici Madde 1 – (Değişik: 5/5/2015-6600/4 md.) Başka kanunun hükmü."],
      ["104", "Madde 104 – (Ek: 5/5/2015-6600/5 md.) Başka kanunun maddesi."],
    ]);
    expect(oz(t)).toEqual([
      ["2010-02-01", "kanun 6000", "geçici 1:ek[maddenin bütünü]"],
      ["2013-03-03", "kanun 6400", "null:degisik[(1) SAYILI TARİFE, 1.] null:ek[(1) SAYILI TARİFE, a)]"],
      ["2015-05-05", "kanun 6600", "null:degisik[kanuna işlenemeyen hüküm] null:ek[kanuna işlenemeyen hüküm]"],
    ]);
    expect(t.ikiMetinli).toEqual([]);
  });

  test("topluca_baslik_aradaki_maddeye_de_dokunur", () => {
    const t = kur([["6", "Madde 6 – 11 - (Mülga: 16/5/2006-5502/43 md.)"]]);
    const d = t.kayitlar[0]!.degisiklikler[0]!;
    expect([d.madde, ...["6", "8", "11", "12"].map((m) => maddeyeDokunur(d, maddeNoCoz(m)!))]).toEqual(["6–11", true, true, true, false]);
  });

  test("yururluk_cizelgesi_kanunuyla_eslesir_notu_olmayan_kanun_ayri_kayittir", () => {
    const t = kur([
      ["47", "Madde 47 – (Değişik: 10/9/2014-6552/1 md.) Metin."],
      ["91", "Madde 91 – Bu Kanunu Cumhurbaşkanı yürütür.\n5846 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN\nMEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ\nGÖSTERİR LİSTE\nDeğiştiren Kanunun Numarası\nYürürlüğe Giriş\nTarihi\n5571\n44 ve Ek Madde 12\n13/1/2007\n6552\n47\n11/9/2014\nKHK/700\n31, 42\n(9/7/2018)"],
    ]);
    expect(t.cizelge).toBe("okundu");
    expect(t.kayitlar.map((k) => [k.tarih, k.gunTuru, k.degistiren.no, k.yururluk.map((y) => [y.gun, y.maddeler])])).toEqual([
      ["2014-09-10", "kabul", "6552", [["2014-09-11", "47"]]],
      [null, null, "5571", [["2007-01-13", "44 ve Ek Madde 12"]]],
      [null, null, "700", [["2018-07-09", "31, 42"]]],
    ]);
  });
});

describe("günü ya da numarası bilinmeyen kayıt", () => {
  test("numarasi_da_degisikligi_de_olmayan_kayit_yazilmaz", () => {
    const t = kur([["1", "Madde 1 – (Değişik: 15/5/2008-5763/1 md.) Metin."]], null, "Anayasa Mahkemesi Kararının Numarası\n4857 Sayılı Kanunun Değiştirilen Maddeleri\n1.\n5763\n26/5/2008\n26/5/2008\n1\nAnayasa Mahkemesinin 3 üncü maddeyi iptal eden kararı\n3\n1/1/2009");
    expect(t.kayitlar).toHaveLength(1);
    expect(t.okunamayan.map((o) => o.not)).toEqual(["çizelge: 3: 1/1/2009"]); // sütun adları sayılmaz
    const sirali = kur([["1", "Madde 1 – (Değişik: 15/5/2008-5763/1 md.) Metin."]], null, "1.\n5763\n26/5/2008\n26/5/2008\n1\n2.\n5838 sayılı Kanunun 32 nci maddesi\n28/2/2009\n28/2/2009\n1\nAnayasa Mahkemesi Kararı\n1\n2/10/2013");
    expect(kur([["1", "Madde 1 – Metin."]], null, "1.\n5838 sayılı Kanunun 32 nci maddesi\n28/2/2009\n28/2/2009\n1")).toMatchObject({ kayitlar: [], cizelge: "okunamadi", okunamayan: [{}] });
    expect(sirali.kayitlar).toHaveLength(1);
    expect(sirali.okunamayan.map((o) => o.not)).toEqual(["çizelge: 5838 sayılı Kanunun 32 nci maddesi | 1: 28/2/2009", "çizelge: 1: 2/10/2013"]);
    expect(t.kayitlar[0]).toMatchObject({ degistiren: { no: "5763" }, yururluk: [{ gun: "2008-05-26", metin: "26/5/2008", maddeler: "1" }] });
  });

  test("kabul_gunu_bilinmeyen_kayit_iki_sirada_da_sondadir", () => {
    const t = kur([["1", "Madde 1 – (Değişik: 15/5/2008-5763/1 md.) Metin.\n(Ek fıkra: 18/6/2014-6545/2 md.) Metin."]], null, "6217\n3\n14/4/2011\n5378\n2\n7/7/2005\n7074\n4\nyayımını izleyen aybaşında");
    const ad = (l: readonly { tarih: string | null; degistiren: { no: string | null } }[]) => l.map((k) => `${k.tarih} ${k.degistiren.no}`);
    expect(ad(t.kayitlar)).toEqual(["2008-05-15 5763", "2014-06-18 6545", "null 5378", "null 6217", "null 7074"]);
    expect(ad(yeniOnce(t.kayitlar))).toEqual(["2014-06-18 6545", "2008-05-15 5763", "null 6217", "null 5378", "null 7074"]);
  });
});

describe("ibareler", () => {
  const cift = (t: string) => ibareler(t).map(({ eski, yeni }) => [eski, yeni]);
  test.each<[string, string, (string | null)[][]]>([
    ["olarak", "Bu fıkrada yer alan “%40” oranı, 1/2/2010 tarihli ve 6000 sayılı Kanunla “%50” olarak değiştirilmiştir.", [["%40", "%50"]]],
    ["iki çift tek fiil", "… maddesiyle birinci fıkrasında yer alan “bir” ibaresi “iki”, ikinci fıkrasında yer alan “üç” ibaresi “dört” şeklinde değiştirilmiştir.", [["bir", "iki"], ["üç", "dört"]]],
    ["çıkarma", "… bu maddede yer alan “veya eşya” ibaresi madde metninden çıkarılmıştır.", [["veya eşya", null]]],
    ["çıkarılan liste", "… bu maddede yer alan “a”, “b” ve “c” ibareleri madde metninden çıkarılmıştır.", [["a", null], ["b", null], ["c", null]]],
    ["ekleme", "… “işçi” ibaresinden sonra gelmek üzere “veya memur” ibaresi eklenmiştir.", [[null, "veya memur"]]],
    ["başlık iken", "Bu maddenin başlığı “Özürlü istihdamı” iken, 6/2/2014 tarihli ve 6518 sayılı Kanunla metne işlendiği şekilde değiştirilmiştir.", [["Özürlü istihdamı", null]]],
    ["iptal", "… fıkrada yer alan “bir ay” ibaresi Anayasa Mahkemesinin … Kararı ile iptal edilmiştir.", [["bir ay", null]]],
    ["büyük harf korunur", "“İstanbul” ibaresi “Ankara” şeklinde değiştirilmiştir.", [["İstanbul", "Ankara"]]],
    ["eşleşmesi belirsiz listeler verilmez", "“a” ve “b” ibareleri “c” ve “d” şeklinde değiştirilmiştir.", []],
    ["yalnız anılan söz", "“Kurum” ibaresinin uygulanmasına ilişkin olarak bakınız.", []],
  ])("%s", (_ad, tanim, beklenen) => {
    expect(cift(tanim)).toEqual(beklenen);
  });
});

describe("cizelgeOku", () => {
  const oku = (satirlar: string[], bilinen: string[] = [], sonMadde = 150) => cizelgeOku(satirlar.join("\n"), new Set(bilinen), sonMadde).map((s) => [s.kanun_no ?? s.diger ?? s.aym?.karar, s.maddeler, s.gun, s.metin]);

  test("bir_kanunun_birden_cok_satiri_ve_madde_numarasi_kanun_sanilmaz", () => {
    expect(oku(["4444", "63, Geçici Madde 5", "14/8/1999", "85", "1/1/2000", "4503", "Mükerrer 138", "5/2/2000"])).toEqual([
      ["4444", "63, Geçici Madde 5", "1999-08-14", "14/8/1999"],
      ["4444", "85", "2000-01-01", "1/1/2000"],
      ["4503", "Mükerrer 138", "2000-02-05", "5/2/2000"],
    ]);
  });

  test("bolunmus_hucrede_hangi_gun_hangi_maddenin_bilinmez", () => {
    expect(oku(["903", "4 ve 5 inci maddeler", "Diğer Maddeler", "1/3/1968", "24/7/1967"])).toEqual([["903", "4 ve 5 inci maddeler | Diğer Maddeler", null, "1/3/1968 | 24/7/1967"]]);
  });

  test("iki_gun_tasiyan_hucrede_gun_secilmez_ayractaki_gun_okunur", () => {
    expect(oku(["5281", "13", "1/1/2005 tarihinden geçerli olmak üzere 31/12/2004", "6487", "28", "13/2/2013 tarihinden başlayarak", "altı ay sonra", "(13/8/2013)"])).toEqual([
      ["5281", "13", null, "1/1/2005 tarihinden geçerli olmak üzere 31/12/2004"],
      ["6487", "28", "2013-08-13", "13/2/2013 tarihinden başlayarak altı ay sonra (13/8/2013)"],
    ]);
  });

  test("cumhurbaskani_karari_kanun_sayilmaz", () => {
    expect(oku(["7155", "29/A", "1/6/2019", "1314 sayılı Cumhurbaşkanı Kararı", "8 Sayılı Tarife", "19/7/2019", "10382", "8 Sayılı Tarife", "9/9/2025"])).toEqual([
      ["7155", "29/A", "2019-06-01", "1/6/2019"],
      ["1314 sayılı Cumhurbaşkanı Kararı", "8 Sayılı Tarife", "2019-07-19", "19/7/2019"],
      ["10382", "8 Sayılı Tarife", "2025-09-09", "9/9/2025"],
    ]);
  });

  test("bozuk_satirdan_sonraki_hucreler_onceki_kanuna_yazilmaz", () => {
    expect(oku(["Anayasa Mahkemesinin 8/9/2022 Tarihli ve E: 2022/61, K: 2022/101 Sayılı Kararı", "32", "6/7/2023", "7491 13, 59 28/12/2023 98, 102", "Ek Madde 1", "28/12/2023", "7496", "8 Sayılı Tarife", "1/3/2024"])).toEqual([
      ["2022/101", "32", "2023-07-06", "6/7/2023"],
      [undefined, "7491 13, 59 28/12/2023 98, 102 | Ek Madde 1", null, "28/12/2023"],
      ["7496", "8 Sayılı Tarife", "2024-03-01", "1/3/2024"],
    ]);
  });

  test("bos_hucre_ve_yururlugu_olaya_bagli_satir", () => {
    expect(oku(["2936", "—", "5/11/1983", "2588", "1, 5", "Bölge idare mahkemelerinin göreve başladıkları tarihte", "58, 59", "1/3/1982"])).toEqual([
      ["2936", null, "1983-11-05", "5/11/1983"],
      ["2588", "1, 5", null, "Bölge idare mahkemelerinin göreve başladıkları tarihte"],
      ["2588", "58, 59", "1982-03-01", "1/3/1982"],
    ]);
  });

  // 4857'nin canlı metnindeki eski düzen (26 Aralık 2026): satır başında sıra numarası, iki gün sütunu, maddeler sonda; yeni kanunların satırları numarasızdır. Hücreler uydurmadır.
  const ESKI_DUZEN = [
    ["Sıra No", "Değiştiren Kanunun Numarası", "Yürürlüğe Giriş Tarihi", "Anayasa Mahkemesi Kararının Numarası", "4857 Sayılı Kanunun Değiştirilen Maddeleri"],
    ["1.", "4884", "17/6/2003", "17/6/2003", "3"],
    ["2.", "5378", "7/7/2005", "7/7/2005", "108"],
    ["3.", "5538", "12/7/2006", "1/8/2006", "2"],
    ["4.", "5754", "8/5/2008", "8/5/2008", "32, 102"],
    ["5.", "5763", "26/5/2008", "26/5/2008", "2, 3", "Geçici Madde 1"],
    ["6111", "74", "25/2/2011"],
    ["6552", "36", "11/9/2014", "41, 53", "1/1/2015"],
  ];
  const ESKI_DUZEN_OKUNAN = [
    ["4884", "3", "2003-06-17", "17/6/2003"],
    ["5378", "108", "2005-07-07", "7/7/2005"],
    ["5538", "2", null, "12/7/2006 | 1/8/2006"], // hangisi yürürlük günü bilinmiyor
    ["5754", "32, 102", "2008-05-08", "8/5/2008"],
    ["5763", "2, 3 | Geçici Madde 1", "2008-05-26", "26/5/2008"],
    ["6111", "74", "2011-02-25", "25/2/2011"],
    ["6552", "36", "2014-09-11", "11/9/2014"],
    ["6552", "41, 53", "2015-01-01", "1/1/2015"],
  ];
  test.each([
    ["hücreler satır satır", ESKI_DUZEN.flat()],
    ["hücreler dikey çizgiyle", ESKI_DUZEN.map((s) => s.join(" | "))],
    ["hepsi tek satırda", [ESKI_DUZEN.flat().join(" | ")]],
  ])("eski düzende sıra numarası ve sütun adı kayıt olmaz: %s", (_ad, satirlar) => {
    expect(oku(satirlar, [], 122)).toEqual(ESKI_DUZEN_OKUNAN);
    expect(oku(satirlar, ["4884", "5378", "5754"], 122)).toEqual(ESKI_DUZEN_OKUNAN);
  });

  test("sira_numarasi_olmadan_da_gunu_onde_satir_tek_satirdir", () => {
    expect(oku(["5378", "7/7/2005", "7/7/2005", "108", "5538", "12/7/2006", "2", "1/1/2007", "5", "6111", "74", "25/2/2011"])).toEqual([
      ["5378", "108", "2005-07-07", "7/7/2005"],
      // Tek günle başlayıp maddeyle bitiyor: gün mü önde, ilk madde hücresi mi boş, bilinmez.
      ["5538", null, null, "12/7/2006"],
      ["5538", "2", null, null],
      ["5538", null, null, "1/1/2007"],
      ["5538", "5", null, null],
      ["6111", "74", "2011-02-25", "25/2/2011"],
    ]);
  });

  // Boş hücre metinde iz bırakmaz: satır günle başlıyor görünür.
  test.each<[string, string[], (string | null | undefined)[][]]>([
    ["son günü boş", ["2588", "1/3/1982", "58, 59"], [["2588", null, null, "1/3/1982"], ["2588", "58, 59", null, null]]],
    ["ilk maddesi boş", ["1.", "6552", "11/9/2014", "41, 53", "1/1/2015"], [["6552", null, "2014-09-11", "11/9/2014"], ["6552", "41, 53", "2015-01-01", "1/1/2015"]]],
    ["ardından düz metin", ["7566", "19/12/2025", "Bu Kanunun uygulanmasına ilişkin not."], [["7566", null, null, "19/12/2025"], ["7566", "Bu Kanunun uygulanmasına ilişkin not.", null, null]]],
    ["eski düzende son maddesi boş", ["2.", "5378", "7/7/2005", "7/7/2005", "108", "1/1/2006", "1/1/2006"], [["5378", null, null, "7/7/2005"], ["5378", "108", null, null], ["5378", null, null, "1/1/2006"]]],
    ["eski düzende bir günü boş", ["2.", "5378", "7/7/2005", "7/7/2005", "108", "1/1/2006", "5"], [["5378", null, null, "7/7/2005"], ["5378", "108", null, null], ["5378", null, null, "1/1/2006"], ["5378", "5", null, null]]],
  ])("bos_hucreli_satirda_gun_baska_maddeye_yazilmaz: %s", (_ad, satirlar, beklenen) => {
    expect(oku(satirlar)).toEqual(beklenen);
  });

  test.each<[string, string[], (string | null | undefined)[][]]>([
    // 500 sayılı Kanun'un çizelgesi
    ["günü tanınmayan satırdan sonra KHK", ["KHK/351", "1", "Yayımı olan 30/12/1988 tarihini takip eden aybaşı", "KHK/467", "1", "24/12/1991"], [["KHK-351", "1", null, "Yayımı olan 30/12/1988 tarihini takip eden aybaşı"], ["KHK-467", "1", "1991-12-24", "24/12/1991"]]],
    // 6643 sayılı Kanun'un çizelgesi
    ["İptal: ile başlayan karar", ["KHK/700", "1, 5", "9/7/2018", "İptal: Anayasa Mahkemesi’nin 22/9/2021 tarihli ve E.: 2021/16, K.: 2021/62 sayılı Kararı", "30", "Yayımlanmasından başlayarak dokuz ay sonra (21/7/2022)"], [["KHK-700", "1, 5", "2018-07-09", "9/7/2018"], ["2021/62", "30", "2022-07-21", "Yayımlanmasından başlayarak dokuz ay sonra (21/7/2022)"]]],
    ["günü önde satırdan sonra KHK", ["5378", "7/7/2005", "7/7/2005", "108", "KHK/700", "9/7/2018", "9/7/2018", "21"], [["5378", "108", "2005-07-07", "7/7/2005"], ["KHK-700", "21", "2018-07-09", "9/7/2018"]]],
    ["günü boş satırdan sonra mahkeme kararı", ["6495", "1", "Anayasa Mahkemesi Kararı", "3", "2/10/2013"], [["6495", "1", null, null], [undefined, "3", null, "2/10/2013"]]],
    ["hücreleri boş kanundan sonra kanun", ["6552", "6111", "74", "25/2/2011"], [[undefined, "6552", null, null], ["6111", "74", "2011-02-25", "25/2/2011"]]],
    ["noktasız sıra numarası", ["1", "5378", "7/7/2005", "7/7/2005", "108", "2", "5538", "12/7/2006", "12/7/2006", "2", "3", "5754", "8/5/2008", "8/5/2008", "32"], [["5378", "108", "2005-07-07", "7/7/2005"], ["5538", "2", "2006-07-12", "12/7/2006"], ["5754", "32", "2008-05-08", "8/5/2008"]]],
    ["hücreleri boş kanundan sonra eski küçük numaralı kanun", ["5378", "903", "5", "1/3/1968"], [["5378", "903 | 5", null, "1/3/1968"]]],
    ["günü boş satırdan sonra eski küçük numaralı kanun", ["5378", "108", "903", "5", "1/3/1968"], [["5378", "108 | 903 | 5", null, "1/3/1968"]]],
  ])("gun_onceki_duzenlemeye_yapismaz: %s", (_ad, satirlar, beklenen) => {
    expect(oku(satirlar)).toEqual(beklenen);
  });

  test.each<[string, string[], (string | null | undefined)[][]]>([
    ["sayısız mahkeme kararı", ["KHK/662", "5", "2/11/2011", "Anayasa Mahkemesi Kararı", "1, 5", "2/10/2013", "6495", "1", "2/8/2013"], [["KHK-662", "5", "2011-11-02", "2/11/2011"], [undefined, "1, 5", null, "2/10/2013"], ["6495", "1", "2013-08-02", "2/8/2013"]]],
    ["üç satıra bölünmüş karar", ["Anayasa Mahkemesinin", "29/1/2012 tarihli ve E:2011/106,", "K:2012/192 sayılı kararı", "1, 5", "2/10/2013"], [["2012/192", "1, 5", "2013-10-02", "2/10/2013"]]],
    ["sayısız karar sonraki kararın sayısını almaz", ["KHK/662", "5", "2/11/2011", "Anayasa Mahkemesi Kararı", "2/10/2013", "Anayasa Mahkemesinin E:2011/106, K:2012/192 sayılı kararı", "7", "1/1/2014"], [["KHK-662", "5", "2011-11-02", "2/11/2011"], [undefined, null, null, "2/10/2013"], ["2012/192", "7", "2014-01-01", "1/1/2014"]]],
    ["maddesi sıra numarasına benzeyen satır", ["5.", "5763", "26/5/2008", "26/5/2008", "2, 3", "6111", "6.", "25/2/2011"], [["5763", "2, 3", "2008-05-26", "26/5/2008"], ["6111", "6.", "2011-02-25", "25/2/2011"]]],
    ["maddesi sıra numarasına benzeyen, günü boş satır", ["6552", "4.", "6111", "74", "25/2/2011"], [["6552", "4.", null, null], ["6111", "74", "2011-02-25", "25/2/2011"]]],
    ["numarası tanınmayan sıralı satır", ["1.", "5378", "7/7/2005", "7/7/2005", "108", "2.", "5838 sayılı Kanunun 32 nci maddesi", "28/2/2009", "28/2/2009", "5", "3.", "6111", "25/2/2011", "25/2/2011", "74"], [["5378", "108", "2005-07-07", "7/7/2005"], [undefined, "5838 sayılı Kanunun 32 nci maddesi | 5", null, "28/2/2009"], ["6111", "74", "2011-02-25", "25/2/2011"]]],
    ["numarası boş sıralı satır", ["1.", "5378", "7/7/2005", "7/7/2005", "108", "2.", "28/2/2009", "28/2/2009", "5"], [["5378", "108", "2005-07-07", "7/7/2005"], [undefined, "5", null, "28/2/2009"]]],
    ["hücresi olmayan satır", ["6552", "KHK/700", "31", "9/7/2018"], [[undefined, "6552", null, null], ["KHK-700", "31", "2018-07-09", "9/7/2018"]]],
    // 6458 ve 652'nin çizelgeleri: madde listesi başlık sanılıp çizelge orada bitiyordu.
    ["uzun madde listesi başlık değildir", ["6735", "3, 21, 27, 31, 33, 34, 36, 38, 41, 105", "13/8/2016", "7079", "EK MADDE 6, GEÇİCİ MADDE 13, GEÇİCİ MADDE 14", "8/3/2018", "KHK/676", "53", "29/10/2016", "5434 SAYILI KANUNA EKLİ CETVELLER", "7070", "5", "8/3/2018"], [["6735", "3, 21, 27, 31, 33, 34, 36, 38, 41, 105", "2016-08-13", "13/8/2016"], ["7079", "EK MADDE 6, GEÇİCİ MADDE 13, GEÇİCİ MADDE 14", "2018-03-08", "8/3/2018"], ["KHK-676", "53", "2016-10-29", "29/10/2016"]]],
    // 6964'ün çizelgesi: 1960'ın 32 sayılı Kanunu madde numarasından ayırt edilemez.
    ["numarası madde sanılan ilk satır", ["Yürürlüğe Giriş", "Tarihi", "32", "Geçici Madde 2", "29/7/1960", "1330", "4, 5", "20/1/1971"], [[undefined, "Geçici Madde 2", null, "29/7/1960"], ["1330", "4, 5", "1971-01-20", "20/1/1971"]]],
    ["cetvel adı günün devamı değildir", ["6552", "3", "1/1/2015", "(1) sayılı cetvel", "1/1/2016"], [["6552", "3", "2015-01-01", "1/1/2015"], ["6552", "(1) sayılı cetvel", "2016-01-01", "1/1/2016"]]],
  ])("satir_sessizce_dusmez: %s", (_ad, satirlar, beklenen) => {
    expect(oku(satirlar)).toEqual(beklenen);
  });

  test("satira_bolunmus_mahkeme_karari_numarasini_yitirmez", () => {
    expect(oku(["Anayasa Mahkemesi’nin 18/7/2012 tarihli ve E.: 2011/113", "K.: 2012/108 sayılı Kararı", "12", "1/7/2013"])).toEqual([["2012/108", "12", "2013-07-01", "1/7/2013"]]);
    // 4708'in çizelgesi
    expect(oku(["KHK/662", "5, 6", "2/11/2011", "Anayasa Mahkemesinin", "29/1/2012 tarihli ve E:2011/106, K:2012/192 sayılı yürürlüğün durdurulması kararı", "1, 5", "Yayımlandığı 2/4/2013 tarihinden itibaren 6 ay sonra", "(2/10/2013)", "6495", "1", "2/8/2013"])).toEqual([
      ["KHK-662", "5, 6", "2011-11-02", "2/11/2011"],
      ["2012/192", "1, 5", "2013-10-02", "Yayımlandığı 2/4/2013 tarihinden itibaren 6 ay sonra (2/10/2013)"],
      ["6495", "1", "2013-08-02", "2/8/2013"],
    ]);
  });

  test("ayri_alandaki_cizelge_ayracli_ya_da_json_olabilir", () => {
    const satir = [["6552", "47", "2014-09-11", "11/9/2014"]];
    expect(oku(["| Kanun | Maddeler | Tarih |", "| --- | --- | --- |", "| 6552 | 47 | 11/9/2014 |"])).toEqual(satir);
    expect(oku([JSON.stringify([{ kanun: 6552, maddeler: "47", yururluk: "11/9/2014" }])])).toEqual(satir);
  });

  test("cizelge_basligi_yururlukten_kaldirilanlar_listesi_degildir", () => {
    expect(cizelgeyiBul("657 SAYILI KANUNDA EK VE DEĞİŞİKLİK YAPAN MEVZUATIN YÜRÜRLÜKTEN KALDIRDIĞI KANUN VE HÜKÜMLERİ GÖSTERİR LİSTE\n1327")).toBeNull();
    expect(cizelgeyiBul("492 SAYILI KANUNDA DEĞİŞİKLİK YAPAN MEVZUATIN\nVEYA ANAYASA MAHKEMESİ KARARLARININ\nYÜRÜRLÜĞE GİRİŞ TARİHLERİNİ GÖSTERİR LİSTE\n903")).toBe("\n903");
  });

  test("sure_uzunlukla_dogrusaldir", () => {
    const olc = (n: number): number => {
      const metin = "“a” ibaresi (Değişik: “b „ [1] (Mülga ".repeat(n);
      const bas = performance.now();
      kur([["1", `Madde 1 – ${metin}`]], `[1] ${metin}`);
      ibareler(metin);
      cizelgeOku(metin.replace(/ /g, "\n"), new Set(), 5);
      return performance.now() - bas;
    };
    olc(200);
    expect(olc(8000)).toBeLessThan(4000);
  });
});
