// Madde metnindeki ve dipnotundaki değişiklik notları. Notların yazımı kaynağınkidir; tarihler, numaralar ve cümleler kısaltılmış ya da sentetiktir.
import { describe, expect, test } from "vitest";
import { degisiklikNotlari } from "../../src/dayanak/degisiklik-notu";
import { DegisiklikNotu } from "../../src/tipler";

/** Notun `metin` dışındaki alanları. */
const oz = (metin: string, dipnot?: string | null) => degisiklikNotlari(metin, dipnot).map(({ metin: _, ...n }) => n);
const NOT = { tarih: "2010-02-01", tur: "degisik", kapsam: "parca", kanun_no: "6000", kaynak: "metin" };

describe("degisiklikNotlari", () => {
  test("fikra_basindaki_degisik_parcadir", () => {
    expect(degisiklikNotlari("(3) (Değişik:2/3/2024-7499/33 md.) Özel nitelikli kişisel verilerin işlenmesi yasaktır.")).toEqual([
      { tarih: "2024-03-02", tur: "degisik", kapsam: "parca", metin: "Değişik:2/3/2024-7499/33 md.", kanun_no: "7499", kaynak: "metin" },
    ]);
  });

  test("ek_cumle_parcadir", () => {
    expect(oz("Madde 5 – (Ek cümle: 10/9/2014-6552/2 md.) Süre uzatılabilir.")).toEqual([{ ...NOT, tarih: "2014-09-10", tur: "ek", kanun_no: "6552" }]);
  });

  test("basliktaki_degisik_butundur", () => {
    expect(oz("Madde 5 – (Değişik: 1/2/2010-6000/1 md.)\nBaşvuru yazılı yapılır.")).toEqual([{ ...NOT, kapsam: "butun" }]);
  });

  test.each([
    ["büyük harfli başlık, bitişik tire", "MADDE 5- (Değişik: 1/2/2010-6000/1 md.) Metin.", "butun"],
    ["ekli madde numarası, başlıkta dipnot imi", "Ek Madde 5/A[12] – (Değişik: 1/2/2010-6000/1 md.) Metin.", "butun"],
    ["başlığın önünde kenar başlığı", "Başvuru usulü\nMadde 5 –\n(Değişik: 1/2/2010-6000/1 md.) Metin.", "butun"],
    ["«başlığı ile birlikte» bütündür", "Madde 5 – (Başlığı ile birlikte değişik: 1/2/2010-6000/1 md.) Metin.", "butun"],
    ["yalnız başlığı değişmiş", "Madde 5 – (Başlığı değişik: 1/2/2010-6000/1 md.) Metin.", "parca"],
    ["fıkra sözü başlıktan hemen sonra", "Madde 5 – (Değişik birinci fıkra: 1/2/2010-6000/1 md.) Metin.", "parca"],
    ["söz türden önce", "Madde 5 – Metin.\n(Son fıkra değişik: 1/2/2010-6000/1 md.)", "parca"],
    ["başlıktan sonra fıkra imi", "MADDE 5- (1) (Değişik: 1/2/2010-6000/1 md.) Metin.", "parca"],
    ["bent imi", "Madde 5 – Şunlar aranır:\na) (Değişik: 1/2/2010-6000/1 md.) Belge,", "parca"],
    ["Romen rakamlı bent", "Madde 5 – Şunlar aranır:\nXIII- (Değişik: 1/2/2010-6000/1 md.) Belge,", "parca"],
    ["hüküm sözü", "Madde 5 – (Değişik hüküm: 1/2/2010-6000/1 md.) Metin.", "parca"],
    ["topluca başlık", "Madde 24 ilâ 26 – (Değişik: 1/2/2010-6000/1 md.)", "butun"],
    ["tireli topluca başlık", "Madde 6 – 7 - (Değişik: 1/2/2010-6000/1 md.)", "butun"],
    ["tireli fıkra imi", "Madde 5 – 1 – (Değişik: 1/2/2010-6000/1 md.) Metin.", "parca"],
    ["numarasız fıkranın satır başı", "Madde 5 – Birinci fıkra.\n(Değişik: 1/2/2010-6000/1 md.) İkinci fıkra.", "parca"],
    ["satır ortası: neyin değiştiği anlaşılmaz", "Madde 5 – Birinci cümle. (Değişik: 1/2/2010-6000/1 md.) İkinci cümle.", "belirsiz"],
    ["başlıktan sonra yalnız kenar başlığı", "Madde 5 – Başvuru\n(Değişik: 1/2/2010-6000/1 md.) Metin.", "belirsiz"],
    ["başlıksız metnin başı", "(Değişik: 1/2/2010-6000/1 md.) Metin.", "belirsiz"],
  ])("kapsam: %s", (_ad, metin, kapsam) => {
    expect(oz(metin)).toEqual([{ ...NOT, kapsam }]);
  });

  test("bitisik_ikinci_not_ilkinin_yerindedir", () => {
    expect(oz("Madde 5 – (Ek: 5/6/1999-4400/2 md.) [7] (Değişik: 1/2/2010-6000/1 md.) Metin.").map((n) => [n.tarih, n.tur, n.kapsam])).toEqual([
      ["2010-02-01", "degisik", "butun"],
      ["1999-06-05", "ek", "butun"],
    ]);
  });

  test("basliktaki_nottan_sonra_yeni_satirdaki_not_ilk_fikranindir", () => {
    expect(oz("Madde 5 – (Değişik: 5/6/1999-4400/2 md.)\n(Değişik: 1/2/2010-6000/1 md.) Birinci fıkra.\nİkinci fıkra.").map((n) => [n.tarih, n.kapsam])).toEqual([
      ["2010-02-01", "parca"],
      ["1999-06-05", "butun"],
    ]);
  });

  test("ayni_ayractaki_ikinci_degisiklik_ilkinin_yerindedir", () => {
    expect(oz("Madde 5 – (Ek cümle: 5/6/1999-4400/2 md.; Değişik: 1/2/2010-6000/1 md.) Metin.").map((n) => n.kapsam)).toEqual(["parca", "parca"]);
  });

  test("mulga_fikra_parca_mulga_madde_butun", () => {
    expect(oz("Madde 5 – Metin.\n(Mülga fıkra: 1/2/2010-6000/1 md.)")).toEqual([{ ...NOT, tur: "mulga" }]);
    expect(oz("Madde 5 – (Mülga: 1/2/2010-6000/1 md.)")).toEqual([{ ...NOT, tur: "mulga", kapsam: "butun" }]);
  });

  test("iptal_notunda_aym_karar_tarihi_alinir", () => {
    const beklenen = { tarih: "2018-07-05", tur: "iptal", kapsam: "parca", kanun_no: null, kaynak: "metin" };
    expect(oz("(2) (İptal: Anayasa Mahkemesinin 5/7/2018 tarihli ve E.:2018/1, K.:2018/2 sayılı Kararı ile.)")).toEqual([beklenen]);
    // Resmî Gazete günü önce yazılmış olabilir.
    expect(oz("(2) (İptal: 1/9/2018 tarihli ve 30522 sayılı Resmî Gazete’de yayımlanan Anayasa Mahkemesi’nin 5/7/2018 tarihli ve E.: 2018/1 sayılı Kararı ile.)")).toEqual([beklenen]);
  });

  test("iptal_notunun_kisaltmali_yazimi", () => {
    expect(oz("Madde 5 – (Ek: 5/6/1999-4400/2 md.; İptal: Ana.Mah.nin 5/7/2018 tarih ve E.:2018/1, K.:2018/2 sayılı kararı ile)")[0]).toEqual({ tarih: "2018-07-05", tur: "iptal", kapsam: "butun", kanun_no: null, kaynak: "metin" });
  });

  test("yeniden_duzenleme_degisikten_ayri", () => {
    expect(oz("Madde 5 – (Yeniden düzenleme: 1/2/2010-6000/1 md.) Metin.")).toEqual([{ ...NOT, tur: "yeniden_duzenleme", kapsam: "butun" }]);
    expect(
      oz("Madde 5 – (İptal: Anayasa Mahkemesinin 5/7/2008 tarihli ve E.: 2008/1, K.: 2008/2 sayılı Kararı ile.; Yeniden düzenleme: 1/2/2010-6000/1 md.) Metin.").map((n) => [n.tarih, n.tur, n.kanun_no]),
    ).toEqual([
      ["2010-02-01", "yeniden_duzenleme", "6000"],
      ["2008-07-05", "iptal", null],
    ]);
  });

  test("bir_ayractaki_iki_degisiklik_iki_nottur", () => {
    expect(degisiklikNotlari("Madde 5 – (Ek: 5/6/1999-4400/2 md.; Mülga: 1/2/2010-6000/1 md.)").map((n) => [n.tarih, n.tur, n.metin])).toEqual([
      ["2010-02-01", "mulga", "Mülga: 1/2/2010-6000/1 md."],
      ["1999-06-05", "ek", "Ek: 5/6/1999-4400/2 md."],
    ]);
  });

  test("khk_numarasi_kanun_numarasiyla_karismaz_aynen_kabul_degisiklik_degildir", () => {
    expect(oz("Madde 5 – (Değişik: 3/10/2016-KHK-676/29 md.; Aynen kabul: 1/2/2018-7070/24 md.) Metin.")).toEqual([
      { ...NOT, tarih: "2016-10-03", kapsam: "butun", kanun_no: "KHK-676" },
    ]);
    expect(oz("Madde 5 – (Mülga: 2/7/2018 – KHK/703/1 md.)")[0]!.kanun_no).toBe("KHK-703");
  });

  test("yonetmelik_notunda_resmi_gazete_sayisi_kanun_numarasi_degildir", () => {
    expect(oz("MADDE 5 – (Değişik:RG-31/12/2024-32769) Metin.")).toEqual([{ ...NOT, tarih: "2024-12-31", kapsam: "butun", kanun_no: null }]);
    // Kanun metninde de böyle yazılmış not var; madde numarası taşıyorsa sayı kanunundur (5018 m.9).
    expect(oz("MADDE 5 – (Değişik:RG-16/10/2020-7254/1 md.) Metin.")[0]!.kanun_no).toBe("7254");
  });

  test("tarihsiz_not_atlanir", () => {
    expect(degisiklikNotlari("Madde 5 – (Değişik: 6000/1 md.) Metin. (Mülga) (Ek gösterge dahil)")).toEqual([]);
  });

  test("gecersiz_gun_atlanir", () => {
    expect(degisiklikNotlari("Madde 5 – (Değişik: 31/2/2020-6000/1 md.) (Ek: 17/8/1883-6000/1 md.) Metin.")).toEqual([]);
  });

  test("metin_200_karakteri_asmaz", () => {
    const [n] = degisiklikNotlari(`Madde 5 – (İptal: Anayasa Mahkemesinin 5/7/2018 tarihli ve E.: 2018/1,\n K.: 2018/2 sayılı Kararı ile “${"uzun ibare ".repeat(60)}” yönünden.) Metin.`);
    expect(n!.metin.length).toBeLessThanOrEqual(200);
    expect(n!.metin).toMatch(/^İptal: Anayasa Mahkemesinin 5\/7\/2018 tarihli ve E\.: 2018\/1, K\.: 2018\/2 .*…$/);
    expect(DegisiklikNotu.safeParse(n).success).toBe(true);
  });

  test("ayni_tarih_ve_kanun_iki_kez_donmez", () => {
    expect(oz("Madde 5 – (Değişik: 1/2/2010-6000/1 md.) Metin.\n(Ek fıkra: 1/2/2010-6000/1 md.) Metin.")).toEqual([{ ...NOT, kapsam: "butun" }]);
    // Bütünü değiştiren not, metinde sonra gelse de kalır.
    expect(oz("(2) (Ek: 1/2/2010-6000/1 md.) a\nMadde 5 – (Değişik: 1/2/2010-6000/1 md.) Metin.")).toEqual([{ ...NOT, kapsam: "butun" }]);
  });

  test("yeni_tarih_once_gelir", () => {
    expect(oz("Madde 5 – (Değişik: 5/6/1999-4400/2 md.) a\n(Ek fıkra: 2/3/2024-7499/3 md.) b\n(Mülga fıkra: 1/2/2010-6000/1 md.)").map((n) => n.tarih)).toEqual(["2024-03-02", "2010-02-01", "1999-06-05"]);
  });

  test("ayni_metne_dusen_komsu_maddenin_notu_alinmaz", () => {
    expect(degisiklikNotlari("Madde 95 – Metin.\nMadde 95/A – (Ek: 1/2/2010-6000/1 md.) Komşu.\nMükerrer Madde 96 – (Ek: 5/6/1999-4400/2 md.) Komşu.")).toEqual([]);
    // Satır başında geçen madde atfı başlık değildir.
    expect(oz("Madde 95 – Metin,\nMadde 96 hükmü uyarınca verilir.\n(Değişik fıkra: 1/2/2010-6000/1 md.) Metin.")).toEqual([NOT]);
  });

  test("iki_noktasiz_not_okunur_mulga_kanun_atfi_not_degildir", () => {
    expect(oz("(2) (Ek fıkra 1/2/2010-6000/1 md.) Metin.")).toEqual([{ ...NOT, tur: "ek" }]);
    expect(oz("(2) (Ek: 1/2/2010 tarihli ve 6000 sayılı Kanun ile) Metin.")).toEqual([{ ...NOT, tur: "ek" }]);
    expect(degisiklikNotlari("(2) Eski hükümler (mülga 22/4/1926 tarihli ve 818 sayılı Kanun) ile (para cezaları ile mülga 7/3/1954 tarihli ve 6326 sayılı Kanun) uygulanmaz.")).toEqual([]);
  });

  test("govdedeki_tarih_not_sayilmaz", () => {
    expect(degisiklikNotlari("Madde 5 – 1/1/2005 tarihinden önce doğanlara (eski hükme göre: 1/1/2004 tarihli başvuru) uygulanmaz (iptal edilenler: 31/12/2004 tarihine kadar).")).toEqual([]);
    expect(degisiklikNotlari("MADDE 5- (26/9/2004 tarihli ve 5237 sayılı Türk Ceza Kanunu ile ilgili olup yerine işlenmiştir.)")).toEqual([]);
  });

  describe("dipnot", () => {
    const madde = "MADDE 5- (1) Süre iki haftadır.[15]\n(2) Metin.";
    const kanun = (tanim: string): string => `${madde}\nMADDE 6- (1) Yürütme.\n[15] ${tanim}`;
    const DIPNOT = { tarih: "2017-07-20", tur: "degisik", kapsam: "parca", kanun_no: "7035", kaynak: "dipnot" };
    const TANIM = "20/7/2017 tarihli ve 7035 sayılı Kanunun 31 inci maddesiyle, bu maddenin birinci fıkrasında yer alan “bir ay” ibaresi “iki hafta” şeklinde değiştirilmiştir.";

    test("dipnottaki_not_kaynagini_soyler", () => {
      expect(degisiklikNotlari(madde, kanun(TANIM))).toEqual([{ ...DIPNOT, metin: TANIM }]);
      // `kaynak_veri.dipnotlar` yalnız tanımları taşır.
      expect(oz(madde, `[14] Başka maddenin notu.\n[15] ${TANIM}`)).toEqual([DIPNOT]);
      expect(degisiklikNotlari(madde, null)).toEqual([]);
      expect(degisiklikNotlari(madde, "")).toEqual([]);
    });

    test.each([
      ["ekleme", "29/4/2021 tarihli ve 7318 sayılı Kanunun 9 uncu maddesiyle, fıkraya (h) bendi eklenmiştir.", ["2021-04-29", "ek", "parca", "7318"]],
      ["Anayasa Mahkemesi iptali; önce anılan kanun değişiklik değildir", "28/11/2006 tarihli ve 5558 sayılı Kanunun 1 inci maddesiyle düzenlenen bu hüküm, Anayasa Mahkemesi’nin 15/10/2009 tarihli ve E.: 2007/16, K.: 2009/147 sayılı Kararı ile iptal edilmiştir.", ["2009-10-15", "iptal", "belirsiz", null]],
      ["bütün madde", "2/7/2018 tarihli ve 700 sayılı KHK’nin 5 inci maddesiyle, bu madde yürürlükten kaldırılmıştır.", ["2018-07-02", "mulga", "butun", "KHK-700"]],
      ["son fiil geçerlidir", "1/2/2010 tarihli ve 6000 sayılı Kanunun 1 inci maddesiyle bu fıkraya cümle eklenmiş ve ikinci cümlesi yürürlükten kaldırılmıştır.", ["2010-02-01", "mulga", "parca", "6000"]],
      ["metinden çıkarma", "1/2/2010 tarihli ve 6000 sayılı Kanunun 1 inci maddesiyle bu fıkrada yer alan “ve tüzük” ibaresi madde metninden çıkarılmıştır.", ["2010-02-01", "degisik", "parca", "6000"]],
      ["kaldırılıp metinden çıkarılan", "Bu fıkrada yer alan ibare, 27/10/1995 tarih ve 4125 sayılı Kanunun 21 inci maddesiyle yürürlükten kaldırılmış olup, metinden çıkarılmıştır.", ["1995-10-27", "mulga", "parca", "4125"]],
      ["maddenin kaldırılmasının iptali", "Anayasa Mahkemesinin 7/12/2023 tarihli ve E: 2021/125, K: 2023/213 sayılı Kararı ile bu maddenin yürürlükten kaldırılması iptal edilmiştir.", ["2023-12-07", "iptal", "butun", null]],
      ["fıkraların kaldırılmasının iptali", "Anayasa Mahkemesinin 7/12/2023 tarihli ve E: 2021/125, K: 2023/213 sayılı Kararı ile bu maddenin ikinci fıkrasının yürürlükten kaldırılması iptal edilmiştir.", ["2023-12-07", "iptal", "parca", null]],
      ["«ve»siz yazım", "2/7/2018 tarihli 703 sayılı KHK’nin 71 inci maddesiyle, bu bentte yer alan ibare değiştirilmiştir.", ["2018-07-02", "degisik", "parca", "KHK-703"]],
      ["gazetede yayımlanan kanun", "29/11/2018 tarihli ve 30621 sayılı Resmi Gazete’de yayımlanan 7153 sayılı Kanunun 5 inci maddesiyle bu fıkraya ibare eklenmiştir.", ["2018-11-29", "ek", "parca", "7153"]],
      ["iptal kararının günü, iptal edilen kanununki değil", "Anayasa Mahkemesi’nin 26/1/2012 tarihli ve E.: 2011/74, K.: 2012/15 sayılı Kararı ile; 23/7/2010 tarihli ve 6009 sayılı Kanunun 62 nci maddesinin (d) bendinde yer alan ibare iptal edilmiştir.", ["2012-01-26", "iptal", "parca", null]],
      ["iptal edilip metinden çıkarılan", "Anayasa Mahkemesinin 18/9/1991 tarih ve E.: 1990/23, K.: 1991/29 sayılı Kararıyla bu fıkra iptal edilmiş olup, metinden çıkarılmıştır.", ["1991-09-18", "iptal", "parca", null]],
      ["«iptal» demeyen mahkeme kararı", "Anayasa Mahkemesinin 17/10/2024 tarihli ve Esas No.: 2021/44; Karar No.: 2024/172 sayılı Kararı ile bu fıkranın ikinci cümlesi yürürlükten kaldırılmıştır.", ["2024-10-17", "iptal", "parca", null]],
      ["Cumhurbaşkanlığı kararnamesi: numara kanunun değildir", "31/10/2026 tarihli ve 33416 sayılı Resmî Gazete’de yayımlanan 203 sayılı Cumhurbaşkanlığı Kararnamesinin 1 inci maddesiyle bu fıkraya ibare eklenmiştir.", ["2026-10-31", "ek", "parca", null]],
    ])("tür ve tarih: %s", (_ad, tanim, beklenen) => {
      expect(oz(madde, kanun(tanim)).map((n) => [n.tarih, n.tur, n.kapsam, n.kanun_no])).toEqual([beklenen]);
    });

    test("komsu_maddenin_dipnotu_alinmaz", () => {
      // İİK m.111: aynı kayıtta 111/a da var, onun iptali m.111'in değildir.
      const iki = "Madde 111 – Metin.[15]\nMadde 111/a – (Ek: 1/2/2010-6000/1 md.) Komşu.[16]";
      const tanimlar = `[15] ${TANIM}\n[16] Anayasa Mahkemesinin 25/12/2024 tarihli ve E.: 2024/1, K.: 2024/2 sayılı Kararı ile bu fıkra iptal edilmiştir.`;
      expect(oz(iki, tanimlar)).toEqual([DIPNOT]);
      expect(oz(iki, `${iki}\n${tanimlar}`)).toEqual([DIPNOT]);
    });

    test.each([
      ["“…”", "“26.10.1994 tarihli ve 4045 sayılı Kanunun 1 inci maddesine göre”"],
      ['"…"', '"26.10.1994 tarihli ve 4045 sayılı Kanunun 1 inci maddesine göre"'],
      ["„…“", "„26.10.1994 tarihli ve 4045 sayılı Kanunun 1 inci maddesine göre“"],
      ["”…“", "”26.10.1994 tarihli ve 4045 sayılı Kanunun 1 inci maddesine göre“"],
    ])("tirnak_icindeki_kanun_degistiren_degildir: %s", (_ad, ibare) => {
      const tanim = `7/4/2021 tarihli ve 7315 sayılı Kanunun 13 üncü maddesiyle, bu fıkrada yer alan ${ibare} ibaresi “Güvenlik Soruşturması Kanununa göre” şeklinde değiştirilmiştir.`;
      expect(degisiklikNotlari(madde, kanun(tanim))).toEqual([{ ...DIPNOT, tarih: "2021-04-07", kanun_no: "7315", metin: expect.stringContaining(`yer alan ${ibare} ibaresi`) }]);
    });

    test("tirnak_icindeki_fiil_tur_vermez", () => {
      const tanim = "Anayasa Mahkemesinin 16/12/2021 tarihli ve E.: 2020/41, K.: 2021/91 sayılı Kararı ile bu bent “mülga 26/10/1994 tarihli ve 4045 sayılı Kanun uyarınca yapılan” yönünden iptal edilmiştir.";
      expect(oz(madde, kanun(tanim)).map((n) => [n.tarih, n.tur, n.kapsam, n.kanun_no])).toEqual([["2021-12-16", "iptal", "parca", null]]);
    });

    test.each([
      ["tebliğ tutarı", "Bu tutar 24/11/2026 tarihli ve 33440 sayılı Resmî Gazete’de yayımlanan Tebliğ ile belirlenmiştir."],
      ["kaldırılacak kanunlar listesi", "20/5/1955 tarih ve 6580 sayılı Kanun, uygulanma imkânı kalmadığından yürürlükten kaldırılmak üzere sevk edilecek kanunlar listesine alınmıştır."],
      ["listeden çıkarılanlar", "31/10/2016 tarihli ve 677 sayılı KHK ile bu listeden çıkarılanlara ilişkin olarak ekli cetvele bakınız."],
      ["başka kanunun maddesine ekleme", "Bu fıkra 4/1/1961 tarih ve 213 sayılı Kanunun 368 inci maddesine eklenmiş olup metne işlenmemiştir."],
      ["başka kanuna ekleme", "Mezkûr madde de 10/6/1926 tarih ve 927 sayılı Kanuna ek 5 inci madde olarak eklenmiştir."],
      ["başka kanunda düzenleme", "Mali hükümler 31/7/1970 tarih ve 1323 sayılı Kanunun 18 inci maddesinde yeniden düzenlenmiştir."],
      ["mülga kanun atfı", "1/2/2010 tarihli ve 6000 sayılı Kanunun geçici 1 inci maddesi uyarınca mülga kanunun uygulanmasına devam olunur."],
      ["olmamış değişiklik", "1/2/2010 tarihli ve 6000 sayılı Kanunla kaldırılan ibare madde metninden çıkarılmamıştır."],
    ])("degisiklik_bildirmeyen_dipnot_not_sayilmaz: %s", (_ad, tanim) => {
      expect(degisiklikNotlari(madde, kanun(tanim))).toEqual([]);
    });

    test("her_duzenleme_kendi_fiiliyle_okunur", () => {
      const tanim = "Bu fıkra 1/2/2010 tarihli ve 6000 sayılı Kanunun 1 inci maddesiyle yürürlükten kaldırılmış, daha sonra 2/3/2011 tarihli ve 6111 sayılı Kanunun 5 inci maddesiyle yeniden düzenlenmiştir.";
      expect(oz(madde, kanun(tanim)).map((n) => [n.tarih, n.tur, n.kanun_no])).toEqual([
        ["2011-03-02", "yeniden_duzenleme", "6111"],
        ["2010-02-01", "mulga", "6000"],
      ]);
    });

    test("ortak_fiil_iki_duzenlemenindir", () => {
      const tanim = "Bu ibare 25/12/2015 tarihli ve 6655 sayılı Kanunun 3 üncü maddesiyle “31/12/2020” şeklinde ve daha sonra 11/11/2020 tarihli 7256 sayılı Kanunun 24 üncü maddesiyle “31/12/2023” şeklinde değiştirilmiştir.";
      expect(oz(madde, kanun(tanim)).map((n) => [n.tarih, n.tur, n.kanun_no])).toEqual([
        ["2020-11-11", "degisik", "7256"],
        ["2015-12-25", "degisik", "6655"],
      ]);
    });

    test.each([
      ["şeklinde, virgülle", "“31/12/2015” ibaresi 25/12/2015 tarihli ve 6655 sayılı Kanunun 3 üncü maddesiyle “31/12/2020” şeklinde, 11/11/2020 tarihli ve 7256 sayılı Kanunun 24 üncü maddesiyle “31/12/2023” şeklinde değiştirilmiştir."],
      ["olarak, virgülle", "“%1” oranı 25/12/2015 tarihli ve 6655 sayılı Kanunla “%2” olarak, 11/11/2020 tarihli ve 7256 sayılı Kanunla “%3” olarak değiştirilmiştir."],
      ["şeklinde, daha sonra", "“31/12/2015” ibaresi 25/12/2015 tarihli ve 6655 sayılı Kanunla “31/12/2020” şeklinde, daha sonra 11/11/2020 tarihli ve 7256 sayılı Kanunla “31/12/2023” şeklinde değiştirilmiştir."],
      ["noktalı virgül", "“31/12/2015” ibaresi 25/12/2015 tarihli ve 6655 sayılı Kanunla “31/12/2020” şeklinde; 11/11/2020 tarihli ve 7256 sayılı Kanunla “31/12/2023” şeklinde değiştirilmiştir."],
    ])("ortak_fiil_virgulle_ayrilmis_iki_duzenlemenindir: %s", (_ad, tanim) => {
      expect(oz(madde, kanun(tanim)).map((n) => [n.tarih, n.tur, n.kanun_no])).toEqual([
        ["2020-11-11", "degisik", "7256"],
        ["2015-12-25", "degisik", "6655"],
      ]);
    });

    test("uc_duzenleme_ortak_fiil", () => {
      const tanim = "“2010” ibaresi 1/2/2010 tarihli ve 6000 sayılı Kanunla “2012” şeklinde, 3/3/2013 tarihli ve 6400 sayılı Kanunla “2015” şeklinde ve 5/5/2015 tarihli ve 6600 sayılı Kanunla “2018” şeklinde değiştirilmiştir.";
      expect(oz(madde, kanun(tanim)).map((n) => [n.kanun_no, n.tur])).toEqual([["6600", "degisik"], ["6400", "degisik"], ["6000", "degisik"]]);
    });

    // Reddedilen istem maddeyi değiştirmez; iptal eden karar bütün yazımlarıyla okunur.
    const KARAR = "Anayasa Mahkemesinin 4/7/2013 tarihli ve E.: 2012/100, K.: 2013/84 sayılı Kararı ile bu fıkranın";
    test.each(["iptali istemi reddedilmiştir", "iptali isteminin reddine karar verilmiştir", "iptal istemi reddedilmiştir", "iptal talebi reddedilmiştir", "iptal talebinin reddine karar verilmiştir", "iptali talebi reddedilmiştir", "iptaline ilişkin talep reddedilmiştir", "iptaline yönelik istemin reddine karar verilmiştir", "iptali için yapılan başvuru reddedilmiştir", "iptal edilmesi istemi reddedilmiştir", "iptali isteği reddedilmiştir", "iptal davası reddedilmiştir"])("reddedilen_istem_iptal_degildir: %s", (soz) => {
      expect(oz(madde, kanun(`${KARAR} ${soz}.`))).toEqual([]);
    });
    test.each(["iptal edilmiştir", "iptaline karar verilmiştir", "iptali istemi kabul edilerek fıkra iptal edilmiştir", "“ve” ibaresi iptal edilmiş, kalan bölümünün iptali istemi reddedilmiştir", "iptaline ve yürürlüğünün durdurulması isteminin reddine karar verilmiştir"])("iptal_eden_karar_okunur: %s", (soz) => {
      expect(oz(madde, kanun(`${KARAR} ${soz}.`)).map((n) => [n.tarih, n.tur])).toEqual([["2013-07-04", "iptal"]]);
    });

    test("fiili_olmayan_atif_ortak_fiil_almaz", () => {
      const tanim = "Bu fıkra, 1/2/2010 tarihli ve 6000 sayılı Kanunla düzenlenen usule uygun olarak 3/3/2013 tarihli ve 6400 sayılı Kanunla değiştirilmiştir.";
      expect(oz(madde, kanun(tanim)).map((n) => n.kanun_no)).toEqual(["6400"]);
    });

    test("metindeki_not_dipnottakiyle_yinelenmez", () => {
      expect(oz(`${madde}\n(3) (Ek: 20/7/2017-7035/31 md.) Metin.`, `[15] ${TANIM}`)).toEqual([{ ...DIPNOT, tur: "ek", kaynak: "metin" }]);
      // Dipnotun kapsamı geniş olsa da metindeki not kalır.
      expect(oz(`${madde}\n(3) (Ek: 20/7/2017-7035/31 md.) Metin.`, "[15] 20/7/2017 tarihli ve 7035 sayılı Kanunla bu madde değiştirilmiştir.")).toEqual([{ ...DIPNOT, tur: "ek", kaynak: "metin" }]);
      expect(oz(`${madde}\n(3) (Ek: 29/11/2018-7153/5 md.) Metin.`, "[15] 29/11/2018 tarihli ve 30621 sayılı Resmî Gazete’de yayımlanan 7153 sayılı Kanunun 5 inci maddesiyle bu fıkraya ibare eklenmiştir.")).toHaveLength(1);
    });
  });

  test("bos_ve_notsuz_metin", () => {
    expect(degisiklikNotlari("")).toEqual([]);
    expect(degisiklikNotlari("Madde 5 – Bu Kanun yayımı tarihinde yürürlüğe girer.")).toEqual([]);
  });

  test("kapanmayan_ayrac_notu_dusurmez", () => {
    expect(oz("Madde 5 – (Değişik: 1/2/2010-6000/1 md. Metin sürer.\nİkinci fıkra.")).toEqual([{ ...NOT, kapsam: "butun" }]);
  });

  // Dış kaynaktan gelen metin: süre uzunlukla doğrusal kalmalı. Sınır yavaş makineye göre geniştir; karesel tarama dakikalar sürer.
  test.each([
    ["ayraç", "("],
    ["kapanmayan not", "(ek: "],
    ["satır satır kapanmayan not", "(ek:\n"],
    ["kapanmayan tarihli not", "(ek:1/1/2020-1/1 md.;"],
    ["tür sözü", "(ek ek ek ek ek ek ek ek ek ek ek ek ek ek ek ek "],
    ["noktalı virgül", "(iptal: mahkemesi;"],
    ["tür sözü, ayraçsız", "değişik "],
    ["boşluk", " "],
    ["satır", "\n"],
    ["satır başında başlık parçası", "\nek geçici madde "],
    ["başlık", "\nMadde 1 – (Ek"],
    ["im", "[1] "],
    ["dipnot tanımı", "\n[1] 1/1/2020 tarihli ve 7000 sayılı Kanunla "],
    ["fiilli dipnot", "1/1/2020 tarihli ve 1 sayılı kanun eklenmiş "],
    ["mahkeme kararı", "1/1/2020 tarihli ve e. iptal "],
    ["iptalsiz mahkeme kararı", "1/1/2020 tarihli ve e. "],
    ["ortak fiil", "1/1/2020 tarihli ve 1 sayılı kanunla ve "],
    ["açılan tırnak", "“ "],
    ["alttan açılan tırnak", "„ "],
    ["ters tırnak", "” "],
    ["düz tırnak", '"1/1/2020 '],
    ["rakam", "1"],
    ["tarih", "1/1/2020 "],
    ["tire", "- "],
  ])("kotu_girdide_sure_dogrusal: %s", (_ad, parca) => {
    const kotu = parca.repeat(Math.ceil(200_000 / parca.length));
    const bas = performance.now();
    degisiklikNotlari(kotu, kotu);
    degisiklikNotlari(`Madde 1 – (Değişik: ${kotu}`, `[1] ${kotu}`);
    degisiklikNotlari("a[1]", `[1] ${kotu}`);
    expect(performance.now() - bas).toBeLessThan(3000);
  });
});
