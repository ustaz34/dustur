// Konuyu başlığında taşıyan maddenin öne gelmesi (tur 6, şerit H): src/arsiv/baslik-sirasi.ts. Saf mantık: Node ortamında koşar. Alıntılar sentetiktir.

import { describe, expect, test } from "vitest";

import { basligaGore } from "../../src/arsiv/baslik-sirasi";
import type { ArsivIsabeti } from "../../src/arsiv/tipler";

/** `kimlik`: `<kanun>/<madde_no>` ya da `<kanun>/<madde_no>#<parça sırası>`; alıntı `alintiYap` biçimindedir (boşluklar tek). */
function parca(kimlik: string, alinti: string): ArsivIsabeti {
  const [, no, madde, sira] = /^([0-9]+)\/([^#]*)(?:#([0-9]+))?$/.exec(kimlik)!;
  return { belge_kimlik: `tr://kanun/${no}`, skor: 1, kaynak_kolu: "arsiv_tohum", parca_sira: Number(sira ?? 0), madde_no: madde === "" ? null : madde!, alinti };
}
const adi = (i: ArsivIsabeti): string => `${i.belge_kimlik.slice(11)}/${i.madde_no ?? ""}${i.parca_sira === 0 ? "" : `#${i.parca_sira}`}`;
const sirala = (sorgu: string, ...liste: [kimlik: string, alinti: string][]): string[] => basligaGore(liste.map((x) => parca(...x)), sorgu).map(adi);

const ANAN: [string, string] = ["5271/100", "Tutuklama nedenleri MADDE 100 - (1) Nitelikli dolandırıcılık, nitelikli dolandırıcılık suçunda …"];

test("sorgunun_butun_sozcukleri_basliginda_olan_madde_one_gelir_obek_icinde_sira_korunur", () => {
  expect(
    sirala("nitelikli dolandırıcılık", ANAN, ["5237/158", "Nitelikli dolandırıcılık Madde 158 - (1) Dolandırıcılık suçunun;"], ["5237/157", "Dolandırıcılık Madde 157 - (1) Hileli davranışlarla"], ["1/3", "Nitelikli dolandırıcılıkta ceza MADDE 3 - Ceza"]),
  ).toEqual(["5237/158", "1/3", "5271/100", "5237/157"]);
});

describe("sözcük aramanın kuralıyla eşleşir", () => {
  test.each([
    ["ayıplı mal", "Ayıplı malın tanımı"],
    ["fesih", "İşverenin feshi"],
    ["uç", "Kanadın ucu"], // kısa sözcükte ikinci harf de yumuşar
    ["KIRACININ TAHLIYESI", "Kiracının tahliyesi"],
    ["işçi ücreti".normalize("NFD"), "İşçinin ücreti"], // ayrık yazılmış harfler
    ["ali bal can dal el fil gül hal iş jet kol lale muz", "Ali bal can dal el fil gül hal iş jet kol lale"], // arama ilk 12 sözcüğe bakar
    ["ücret ve izin", "İzin ücreti"], // durak sözcük sayılmaz
    ['"kira bedeli"', "II. Kira bedeli"], // tırnaklı ifade olduğu gibi aranır
    ["KIRA ILE TAZMINAT", "Kira tazminatı"], // Türkçe klavyesi olmayan durak sözcük
    ["Cumhurbaşkanı'nın görevleri", "Cumhurbaşkanının görevleri"],
    ["dava sebeplerinin sınırlılığı", "4. Dava sebeplerinin sınırlılığı2"], // sona yapışmış dipnot rakamı
    ["bedelin belirlenmesi", "II. Bedelin belirlenmesi2[3][4]"],
    ["azami 100 m2", "Azami 100 m2"], // sözcüğün kendi rakamı
    ["salgın covid-19", "Salgın Covid-19"],
  ])("%s ↔ %s", (sorgu, baslik) => {
    expect(sirala(sorgu, ANAN, ["1/2", `${baslik} MADDE 2 - Metin.`])[0]).toBe("1/2");
  });
  test.each([
    ["kira bedeli", "Kiranın süresi"],
    ["kira bedeli", "Kira beyanı"], // başı aynı, sözcük başka
    ['"kira bedeli"', "Bedeli kira olan"],
    ['"kira bedel"', "Kira bedeli"], // tırnaklı ifadenin eki de aranır: kökü tutan yetmez
    ["mal", "Maliye"],
  ])("%s ↮ %s", (sorgu, baslik) => {
    expect(sirala(sorgu, ANAN, ["1/2", `${baslik} MADDE 2 - Metin.`])[0]).toBe("5271/100");
  });
});

describe("konunun yanında yazılan madde numarası başlıkta aranmaz", () => {
  const kira: [string, string] = ["1/2", "Kira bedeli MADDE 2 - Metin."];
  test.each(["madde 344 kira bedeli", "madde 305/A kira bedeli", "kira bedeli Madde 344"])("%s", (sorgu) => {
    expect(sirala(sorgu, ANAN, kira)[0]).toBe("1/2");
  });
  // Yalın sayı ve tırnaklı ifadenin içi konunun sözüdür; yalnız numara yazılmışsa sıra değişmez
  test.each(["30 kira bedeli", '"madde 344 kira bedeli"', "madde 344"])("%s ↮", (sorgu) => {
    expect(sirala(sorgu, ANAN, kira)[0]).toBe("5271/100");
  });
  // Kurumun asıl maddesinin başlığı `A. Tanımı` gibidir: geriye tek söz kalıyorsa numara ondan çok şey söyler
  test.each(["madde 881 ipotek", "madde 881 ipotek ile", "madde 881 ipotek, ipotek"])("tek söz kalıyorsa sıra değişmez: %s", (sorgu) => {
    const [asil, anan]: [string, string][] = [["4721/881", "A. Amacı ve niteliği MADDE 881 - İpotek"], ["4721/892", "III. İpotek hakkı MADDE 892 - Metin."]];
    expect(sirala(sorgu, asil!, anan!)).toEqual(["4721/881", "4721/892"]);
    expect(sirala("ipotek", asil!, anan!)).toEqual(["4721/892", "4721/881"]); // numara yazılmamışsa kural tek sözde de işler
    expect(sirala(`${sorgu} hakkı`, asil!, anan!)).toEqual(["4721/892", "4721/881"]);
  });
});

test("sozcuklerin_bir_kismi_yetmez_yinelenen_sozcuk_bir_kez_sayilir", () => {
  const haciz: [string, string] = ["1/2", "İhtiyati haciz MADDE 2 - Metin."];
  expect(sirala("ihtiyati haciz şartları", ANAN, haciz)[0]).toBe("5271/100"); // üçte iki: ölçümde kazandırmadı
  expect(sirala("ihtiyati haciz haciz", ANAN, haciz)[0]).toBe("1/2");
});

test.each([
  ["(Mülga: 24/3/2012-6111/5 md.)", false],
  ["(Ek: 1/1/2005-5000/2 md.) (İptal: Anayasa Mahkemesinin 1/2/2010 tarihli Kararı ile)[12]", false],
  ["(4/5/1983 tarihli ve 2822 sayılı Kanunla ilgili olup yerine işlenmiştir.)", false],
  ["((Mülga:2/7/2018-KHK-703/92 md.)", false], // kaynakta fazladan açılmış ayraç
  ["(Ek: 10/10/2011-KHK-657/11 md.; (Mülga: 2/7/2018-KHK-703/83 md.)", false],
  ["(Mülga: 26/4/2006-5491/24 md.) DÖRDÜNCÜ BÖLÜM (Mülga Bölüm Başlığı: 21/2/2001 - 4629/6 md.)", false], // 2872 m. 16
  ["(Mülga: 2/7/2018-KHK-703/41 md.) İKİNCİ BÖLÜM Teşkilatlanma Esas ve Usulleri", false], // 3046 m. 15
  ["(Mülga: 24/3/2012-6111/5 md.) FASIL : 3", false],
  ["(Mülga: 24/3/2012-6111/5 md.) Kira bedeli serbesttir. İKİNCİ BÖLÜM Genel Hükümler", true],
  ["Bu Kanunun İKİNCİ KISIM hükümleri uygulanır.", true],
  ["(Değişik: 15/6/1942-4255/1 md. Kira bedeli serbestçe belirlenir.", true], // ayraç kapanmıyor ama hüküm var
  ["(Değişik: 24/3/2012-6111/5 md.) Kira bedeli serbestçe belirlenir.", true],
  ["(1) (Mülga: 24/3/2012-6111/5 md.) (2) Kira bedeli serbestçe belirlenir.", true],
])("hukmu_kalmamis_madde_one_alinmaz: %s", (hukum, one) => {
  expect(sirala("kira bedeli", ANAN, ["1/9", `Kira bedeli MADDE 9 - ${hukum}`])[0] === "1/9").toBe(one);
});

test("hukmu_kalmamis_madde_araligi_one_alinmaz", () => {
  expect(sirala("kira bedeli", ANAN, ["1/9", "Kira bedeli Madde 9 ilâ 16 – (Mülga: 5/11/2008-5809/66 md.) FASIL : 3"])[0]).not.toBe("1/9");
});

test("numarasiz_ya_da_basligi_gorunmeyen_parca_yerinde_kalir", () => {
  // Cetvel (madde_no yok), `MADDE N` satırı alıntıya sığmayan başlık, sözcükleri yalnız metninde olan madde
  const liste: [string, string][] = [["1/", "Kira bedeli MADDE 5 - Cetvel"], ["1/6", "Kira bedeli hakkında uzun başlık"], ["1/7", "MADDE 7 - Kira bedeli"], ["1/8", "Süre MADDE 8 - Kira bedeli"]];
  expect(sirala("kira bedeli", ...liste, ["1/9", "Kira bedeli MADDE 9 - Metin."])).toEqual(["1/9", "1/", "1/6", "1/7", "1/8"]);
});

test("baslik_maddenin_kendi_satirindan_oncedir_baska_maddenin_anilmasi_kesmez", () => {
  expect(sirala("kira bedeli", ANAN, ["1/9", "Madde 5 uyarınca kira bedeli MADDE 9 - Metin."])[0]).toBe("1/9");
  expect(sirala("kira bedeli", ANAN, ["1/9", "Madde 90 ile MADDE 9 - Kira bedeli"])[0]).toBe("5271/100");
});

test.each([
  ["1/53_ç", "Kira bedeli MADDE 53/Ç - Metin."],
  ["1/8_ı", "Kira bedeli Madde 8/I - Metin."],
  ["1/8_i", "Kira bedeli Madde 8/İ - Metin."],
  ["1/41_i", "Kira bedeli MADDE 41/İ - Metin."],
  ["1/ek_4", "Kira bedeli Ek Madde 4 - Metin."],
  ["1/mukerrer_80", "Kira bedeli MÜKERRER MADDE 80 - Metin."],
])("harfli_ve_onekli_madde_satiri_taninir: %s", (kimlik, alinti) => {
  expect(sirala("kira bedeli", ANAN, [kimlik, alinti])[0]).toBe(kimlik);
});

test("onek_basliga_katilmaz", () => {
  expect(sirala("ek kira", ANAN, ["1/ek_4", "Kira Ek Madde 4 - Metin."])[0]).toBe("5271/100");
});

test("maddenin_obur_parcalari_ilk_parcanin_basligini_paylasir", () => {
  const [ilk, ikinci, baska]: [string, string][] = [["1/9", "Kira bedeli MADDE 9 - Metin."], ["1/9#1", "(5) Bedelin artırılması"], ["2/9#1", "(5) Başka kanunun aynı numaralı maddesi"]];
  expect(sirala("kira bedeli", ANAN, ikinci!, baska!, ilk!)).toEqual(["1/9#1", "1/9", "5271/100", "2/9#1"]);
  expect(sirala("kira bedeli", ANAN, ikinci!)).toEqual(["5271/100", "1/9#1"]); // ilk parça listede değil: başlık bilinmiyor
});

test.each(["gecici_3", "ek_gecici_3", "muvakkat_3"])("gecici_madde_one_alinmaz: %s", (no) => {
  const onek = { gecici_3: "Geçici Madde", ek_gecici_3: "Ek Geçici Madde", muvakkat_3: "Muvakkat Madde" }[no]!;
  expect(sirala("kira bedeli", ANAN, [`1/${no}`, `Kira bedeli ${onek} 3 - Metin.`])[0]).toBe("5271/100");
});

test("hicbir_parca_dusmez_girdi_degismez_aranacak_sozcuk_yoksa_sira_aynidir", () => {
  const liste = [ANAN, ["1/9", "Kira bedeli MADDE 9 - Metin."], ["1/9#1", "Bedel"], ["1/", "Cetvel"], ["2/1", "Kira MADDE 1 - Bedel"]].map(([k, a]) => parca(k!, a!));
  const once = [...liste];
  const sonra = basligaGore(liste, "kira bedeli");
  expect(liste).toEqual(once);
  expect(sonra).toHaveLength(liste.length);
  expect(new Set(sonra)).toEqual(new Set(liste)); // aynı nesneler
  for (const bos of ["", "  ", "?!", "ve ile"]) expect(basligaGore(liste, bos), bos).toEqual(liste);
});
