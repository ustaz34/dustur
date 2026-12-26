// Alıntıdaki süreleri okuyan ortak modülün (`scripts/sureler/sayi.mjs`) testleri. Derleyici ve doğrulayıcı aynı okumayı kullanır.
// Modülün tip bildirimi yoktur; dinamik `import(url)` ile (tip: any) yüklenir.

import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "vitest";

const MODUL = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "sureler", "sayi.mjs");
const { sayiDenetimi, sureleriOku } = await import(/* @vite-ignore */ pathToFileURL(MODUL).href);

/** «60 gun, 30 gun» gibi: alıntıdaki süreler, geçtikleri sırayla. */
const oku = (alinti: string): string => sureleriOku(alinti).map((s: { deger: number; birim: string }) => `${s.deger} ${s.birim}`).join(", ");

test("sureler_sirayla_okunur", () => {
  // birimi yazılmayan sayı, bağlandığı sayının birimini alır
  expect(oku("Danıştayda ve idare mahkemelerinde altmış ve vergi mahkemelerinde otuz gündür.")).toBe("60 gun, 30 gun");
  expect(oku("cevabını öğrendiği tarihten itibaren otuz ve her hâlde başvuru tarihinden itibaren altmış gün içinde")).toBe("30 gun, 60 gun");
  expect(oku("beş iş günü içinde, en geç iki hafta sonra")).toBe("5 is_gunu, 2 hafta");
  expect(oku("bir ay içinde ödenir; yirmi dört saat, bir yıl")).toBe("1 ay, 24 saat, 1 yil");
  expect(oku("otuz günü geçemez")).toBe("30 gun");
  expect(oku("on dört günlük süreyle bağlı değildir")).toBe("14 gun");
  expect(oku("İtiraz iki haftaya kadar uzatılabilir; karar bir ay içinde verilir.")).toBe("2 hafta, 1 ay");
  expect(oku("beş iş gününden az, üç iş gününde, on iş gününe, dört iş gününün, altı iş günüdür")).toBe("5 is_gunu, 3 is_gunu, 10 is_gunu, 4 is_gunu, 6 is_gunu");
  expect(oku("yirmi dört saatlik, kırk sekiz saati geçemez")).toBe("24 saat, 48 saat");
  expect(oku("doksan günlüktür, iki haftalıktır, üç aylıktır, beş yıllıktır, on saatliktir")).toBe("90 gun, 2 hafta, 3 ay, 5 yil, 10 saat");
  expect(oku("14 takvim günüdür, on takvim günü, yedi tam gün, iki tam ay")).toBe("14 gun, 10 gun, 7 gun, 2 ay");
  expect(oku("90 işgünüdür, beş işgünü içinde, üç işgününden")).toBe("90 is_gunu, 5 is_gunu, 3 is_gunu");
  expect(oku("yüz yirmi gün")).toBe("120 gun");
  expect(oku("15 gün, 2 hafta")).toBe("15 gun, 2 hafta");
  expect(oku("beş (5) iş günü")).toBe("5 is_gunu");
  expect(oku("beş (5) ve on (10) gün")).toBe("5 gun, 10 gun");
  expect(oku("yedi günün, iki haftanın, üç ayın, bir yılın, on saatin sonunda")).toBe("7 gun, 2 hafta, 3 ay, 1 yil, 10 saat");
  expect(oku("Kanunun belirlediği süreler kesindir.")).toBe("");
});

test("sure_olmayan_sayi_okunmaz", () => {
  expect(oku("bir ay içinde ödenir. Cezadan %25 oranında indirim yapılır.")).toBe("1 ay");
  for (const alinti of [
    "cezadan %25 gün indirim", // yüzde, ardında birim olsa da süre değildir
    "yüzde yirmi beş ay",
    "6/1/1982 tarihli ve 2577 sayılı Kanun",
    "saat 13.00'ten itibaren 3,5 gündür",
    "iki buçuk ay",
    "1.000 gün",
    "15 inci gün",
    "15. gün",
    "15'inci gün",
    "on güncel kayıt",
    "bir kural",
    "beş on gün", // «5–10 gün»: tek sayı değildir
  ]) {
    expect(oku(alinti), alinti).toBe("");
  }
  // miktar sözü, ardındaki sürenin birimini almaz
  for (const miktar of ["Bir veya birden fazla kişi", "Bir veya birkaçı", "Bir ya da daha çok kişi", "İki ve daha fazla kişi", "Bir veya birçok kişi", "Bir veya çok kişi", "On ve üzerinde kişi", "On ve yukarı kişi"]) {
    expect(oku(`${miktar} hakkında otuz gün içinde`), miktar).toBe("30 gun");
  }
  // belirsiz gün ve takvim yılı süre değildir
  expect(oku("süre başka bir günde başlar; herhangi bir gün; 2026 yılı")).toBe("");
  expect(oku("on takvim yaprağı, beş tam üye")).toBe("");
  // sıra sayısı araya girerse birim ona ait değildir
  expect(oku("yedi ve dokuzuncu maddelere göre on gün")).toBe("10 gun");
});

test("bitisik_yazilan_sayi_taninir", () => {
  expect(oku("en geç onbeş gün içinde")).toBe("15 gun"); // 5326 m.27/1 böyle yazar
  expect(oku("EN GEÇ ONBEŞ GÜN İÇİNDE")).toBe("15 gun");
  expect(oku("onbir gün, yirmibeş gün, otuzbir gündür")).toBe("11 gun, 25 gun, 31 gun");
  expect(oku("yüz onbeş gün, yüzonbeş gün")).toBe("115 gun, 115 gun");
  // sıra sayısı süre değildir; parçası da sayılmaz («onbeşinci» 10 değildir)
  for (const alinti of ["onbeşinci gün", "onbeş'inci gün", "onbeş’inci gün", "on beşinci gün", "on beş'inci gün", "onbeşer gün"]) expect(oku(alinti), alinti).toBe("");
  // çarpan başka bir sayı yapar; sözcüğün içindeki hece sayı değildir
  for (const alinti of ["onbeş bin gün", "onbeşbin gün", "sonbir gün"]) expect(oku(alinti), alinti).toBe("");
});

test("birinci_ve_ikinci_sure_karismaz", () => {
  const M7 = "Süre, idare mahkemelerinde altmış ve vergi mahkemelerinde otuz gündür.";
  const adres = "tr://kanun/9999/m7/f1";
  const uzunluk = (deger: number, birim = "gun") => ({ deger, birim, tr_uri: adres });
  const hatalar = (alanlar: object): string[] => sayiDenetimi({ dayanaklar: [{ tr_uri: adres, alinti: M7 }], ...alanlar }, []).hatalar;
  expect(hatalar({ uzunluk: uzunluk(60), uzunluk_vergi: uzunluk(30) })).toEqual([]);
  // ikisi de alıntıda geçer, ama yeri başkadır
  expect(hatalar({ uzunluk: uzunluk(30) })).toEqual([expect.stringMatching(/^uzunluk: .*30.*60 gun, 30 gun/)]);
  expect(hatalar({ uzunluk: uzunluk(60), uzunluk_vergi: uzunluk(60) })).toEqual([expect.stringMatching(/^uzunluk_vergi: /)]);
  expect(hatalar({ uzunluk: uzunluk(60, "ay") })).toEqual([expect.stringContaining("60 ay")]);
  expect(hatalar({ uzunluk: { ...uzunluk(60), tr_uri: "tr://kanun/9999/m8" } })).toEqual([expect.stringContaining("uzunluk.tr_uri")]);

  const kural = { kimlik: "kvkk.test.sure", durum: "ajan_incelemeli", parametreler: [{ ad: "ilk", deger: 60, birim: "gun" }, { ad: "ust", deger: 30, birim: "gun" }], dayanaklar: [{ tr_uri: adres, alinti: M7 }] };
  const bag = (parametre: string) => ({ kural: kural.kimlik, parametre, tr_uri: adres });
  const bagHatalari = (ilk: string, ikinci: string): string[] => sayiDenetimi({ dayanaklar: [], sayi_kaynagi: bag(ilk), ikinci_sinir: bag(ikinci) }, [kural]).hatalar;
  expect(bagHatalari("ilk", "ust")).toEqual([]);
  expect(bagHatalari("ust", "ilk")).toHaveLength(2);
  expect(bagHatalari("ilk", "ilk")).toEqual([expect.stringMatching(/^ikinci_sinir: .*aynı parametre/)]);
});

test("cumledeki_sure_kaynagini_soyler", () => {
  const uzunluk = { deger: 60, birim: "gun", tr_uri: "tr://kanun/2577/m7/f1" };
  const dayanaklar = [{ tr_uri: uzunluk.tr_uri, alinti: "Süre altmış ve vergi mahkemelerinde otuz gündür." }, { tr_uri: "tr://kanun/7201/m7-a", alinti: "Beşinci günün sonunda yapılmış sayılır." }];
  const hatalar = (cumle: string, alan = "kapsamaz"): string[] => sayiDenetimi({ uzunluk, dayanaklar, [alan]: alan === "kullanim" ? cumle : ["Temiz cümle.", cumle] }, []).hatalar;
  for (const serbest of [
    "Bu süre altmış gündür; vergi mahkemesinde 30 gündür.", // kendi alıntılarında geçer
    "Ödeme emrinde süre 15 gündür (6183 m.58).",
    "Merkezî sınavlarda 5 gündür (2577 m.20/B/1-f).",
    "İlanda on beş gün sonra başlar (2577 m.7/3).", // aynı maddenin alıntılanmamış fıkrası
    "İlanda on beş gün sonra başlar (2577 m.7/1, m.7/3).", // kanun numarası önceki atıftan sürer
    "Tutanaktan sonra 15 gündür (213 ek m.7).",
    "Başka sayılı işler vardır: 15 gündür (2577 ek m.7).", // ek m.7, m.7 değildir
    "Ödeme emrinde süre 15 gündür (6183 m.7/1).", // başka kanunun m.7/1'i
    // kısaltmanın noktası cümleyi bitirmez
    "Ödeme emrinde süre 15 gündür (6183 m. 58).",
    "Kamulaştırmada süre 15 gündür, bkz. 2942 m.14.",
    "Özel kanunda süre 15 gündür, ör. 6183 m.58.",
    "Süre 15 gündür; 4458 sayılı Kanunun md. 242 hükmü ile 6183 m.58 birlikte okunur.",
    "Bildirim 3 gün içinde yapılır (7201 m.7/B).",
    "Adresinden ayrılana on beş gün sonra tebliğ edilmiş sayılır (7201 m.21, m.20).",
  ]) {
    expect(hatalar(serbest), serbest).toEqual([]);
  }
  for (const hatali of [
    "Bu süre 90 gündür.",
    "Bu süre 90 gündür (2577 m.7/1).", // maddenin alıntısı dosyada: orada 90 yok
    "Bu süre 90 gündür (2577 m.7).",
    "Ayrı kural vardır (6183 m.58). Bu süre 90 gündür.", // başka cümlenin maddesi
    "Beş gün sonra tebliğ edilmiş sayılır (7201 m.7/A).",
    "Beş gün sonra tebliğ edilmiş sayılır (7201 m.7/A/4).", // dayanak fıkra göstermiyorsa bütün maddedir
    "Bu süre 90 gündür (m.58).", // hangi kanun?
    // tırnak ve ayraç da cümle sınırıdır: önceki cümlenin maddesi bu süreyi kurtarmaz
    "«Ayrı kural vardır (6183 m.58).» Bu süre 90 gündür.",
    "“Ayrı kural vardır (6183 m.58).” Bu süre 90 gündür.",
    "(Ayrı kural vardır: “6183 m.58.”) Bu süre 90 gündür.",
    "Ayrı kural vardır: 6183 m.58. (Bu süre 90 gündür.)",
    "Ayrı kural vardır: 6183 m.58. “Bu süre 90 gündür.”",
    "Ayrı kural vardır: 6183 m.58. «Bu süre 90 gündür.»",
    "Ayrı kural vardır: 6183 m.58, üçüncü kısım. Bu süre 90 gündür.", // «kısım.» kısaltma değildir
  ]) {
    expect(hatalar(hatali), hatali).toEqual([expect.stringMatching(/^kapsamaz\[1\]: .*(?:90|5) gun/)]);
  }
  expect(hatalar("Bu süre 90 gündür.", "kullanim")).toEqual([expect.stringMatching(/^kullanim: /)]);
  expect(hatalar("Bu süre 90 gündür.", "varsayimlar")).toHaveLength(1);

  // 1–7: sayı uyum kuralındadır, cümlede hiçbir süre yazılmaz
  const kural = { kimlik: "kvkk.test.sure", durum: "ajan_incelemeli", parametreler: [{ ad: "ilk", deger: 60, birim: "gun" }], dayanaklar: [dayanaklar[0]] };
  const kurala = (metin: object): string[] => sayiDenetimi({ sayi_kaynagi: { kural: kural.kimlik, parametre: "ilk", tr_uri: uzunluk.tr_uri }, dayanaklar: [], ...metin }, [kural]).hatalar;
  expect(kurala({ ad: "Yanıt süresi", kapsamaz: ["Süre başka bir günde başlayabilir (2577 m.10)."] })).toEqual([]);
  for (const alan of ["ad", "baslangic_olayi", "gecerli_baslangic_notu", "kullanim"]) expect(kurala({ [alan]: "Süre altmış gün sayıldı." }), alan).toEqual([expect.stringMatching(new RegExp(`^${alan}: .*60 gun`))]);
  for (const alan of ["varsayimlar", "kapsamaz"]) expect(kurala({ [alan]: ["Süre 15 gündür (6183 m.58)."] }), alan).toEqual([expect.stringMatching(new RegExp(`^${alan}\\[0\\]: .*15 gun`))]);
});
