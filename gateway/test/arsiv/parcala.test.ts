// Parçalayıcı testleri (Arşiv temeli, Görev 2): src/arsiv/parcala.ts. Saf mantık: Node ortamında koşar.
//
// Metinler sentetiktir (gerçek karar ya da mevzuat metni değildir).

import { describe, expect, test } from "vitest";

import { MADDE_AZAMI_ADAY } from "../../src/araclar/madde-ayikla";
import { tokenTahmini } from "../../src/derinlik";
import { BELGE_PARCA_AZAMI, PARCA_AZAMI_TOKEN, PARCA_HEDEF_TOKEN, parcala, type ParcaTuru } from "../../src/arsiv/parcala";

const BOSLUKSUZ = (s: string) => s.replace(/\s+/g, "");
/** Eşleşmeyen (yalnız) vekil kod birimi var mı? */
const YALNIZ_VEKIL = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** Her parçanın sözleşme değişmezleri: boş değil, kırpılmış, token tavanında, vekil çifti bozuk değil, `sira` aralıksız. */
function degismezler(s: ReturnType<typeof parcala>): void {
  s.parcalar.forEach((p, i) => {
    expect(p.sira).toBe(i);
    expect(p.ham).not.toBe("");
    expect(p.ham).toBe(p.ham.trim());
    expect(tokenTahmini(p.ham)).toBeLessThanOrEqual(PARCA_AZAMI_TOKEN);
    expect(YALNIZ_VEKIL.test(p.ham)).toBe(false);
  });
  expect(s.parcalar.length).toBeLessThanOrEqual(BELGE_PARCA_AZAMI);
}

function birlesik(s: ReturnType<typeof parcala>): string {
  return BOSLUKSUZ(s.parcalar.map((p) => p.ham).join(""));
}

function sureOlc<T>(f: () => T): { deger: T; ms: number } {
  const t0 = performance.now();
  const deger = f();
  return { deger, ms: performance.now() - t0 };
}

describe("sabitler", () => {
  test("tavan_degerleri_ve_tokenTahmini_ile_tutarlilik", () => {
    expect(PARCA_AZAMI_TOKEN).toBe(2000);
    expect(BELGE_PARCA_AZAMI).toBe(2000);
    // `tokenTahmini(k) <= 2000` olan en uzun parça: bir karakter fazlası tavanı aşardı (derinlik.ts: ceil(k / 3.5)).
    const tek = parcala("a".repeat(7000), "karar");
    expect(tek.parcalar).toHaveLength(1);
    expect(tokenTahmini(tek.parcalar[0]!.ham)).toBe(2000);
    expect(parcala("a".repeat(7001), "karar").parcalar.length).toBe(2);
  });

  test("hedef_boy_sinirinda_birlesir_bir_fazlasinda_ayrilir", () => {
    expect(PARCA_HEDEF_TOKEN).toBe(1000);
    // Birleşik boy ayraç dahil: 1749 + 2 + 1749 = 3500 karakter = tam 1000 token → tek parça; bir karakter fazlası → iki parça.
    const birlesen = parcala(`${"a".repeat(1749)}\n\n${"b".repeat(1749)}`, "karar");
    expect(birlesen.parcalar).toHaveLength(1);
    expect(tokenTahmini(birlesen.parcalar[0]!.ham)).toBe(PARCA_HEDEF_TOKEN);
    expect(parcala(`${"a".repeat(1749)}\n\n${"b".repeat(1750)}`, "karar").parcalar).toHaveLength(2);
  });

  test("bilinmeyen_tur_programlama_hatasi", () => {
    expect(() => parcala("x", "yok" as unknown as ParcaTuru)).toThrow(RangeError);
  });
});

describe("mevzuat", () => {
  test("mevzuat_madde_sinirinda_boler", () => {
    const metin = [
      "TEST KANUNU",
      "Kabul Tarihi: 1/1/2026",
      "MADDE 1 – (1) Bu Kanunun amacı örnektir.",
      "Ek Madde 2 – (1) Ek madde metni.",
      "Geçici Madde 3 – (1) Geçici madde metni.",
      "MADDE 5/A – (1) Harfli madde metni.",
    ].join("\n");
    const s = parcala(metin, "mevzuat");
    expect(s.kesildi).toBe(false);
    expect(s.parcalar.map((p) => p.madde_no)).toEqual([null, "1", "ek_2", "gecici_3", "5_a"]);
    expect(s.parcalar.map((p) => p.sira)).toEqual([0, 1, 2, 3, 4]);
    expect(s.parcalar[0]!.ham).toBe("TEST KANUNU\nKabul Tarihi: 1/1/2026");
    // Başlık satırı maddeye dahildir; madde bir sonraki başlığa kadar sürer.
    expect(s.parcalar[1]!.ham).toBe("MADDE 1 – (1) Bu Kanunun amacı örnektir.");
    expect(s.parcalar[2]!.ham).toBe("Ek Madde 2 – (1) Ek madde metni.");
    expect(s.parcalar[3]!.ham).toBe("Geçici Madde 3 – (1) Geçici madde metni.");
    expect(s.parcalar[4]!.ham).toBe("MADDE 5/A – (1) Harfli madde metni.");
    degismezler(s);
  });

  test.each([
    ["MADDE 1 – Amaç", "1"],
    ["MADDE 1- Amaç", "1"],
    ["MADDE 1 - Amaç", "1"],
    ["MADDE 1 — Amaç", "1"],
    ["Madde 1", "1"],
    ["Madde 1 –", "1"],
    ["  MADDE 7 –", "7"],
    ["MADDE 05 – Amaç", "5"],
    ["Ek Madde 2 – Amaç", "ek_2"],
    ["EK MADDE 2 – Amaç", "ek_2"],
    ["Ek Madde 2", "ek_2"],
    ["Ek Madde 2/A – Amaç", "ek_2_a"],
    ["Geçici Madde 3 – Amaç", "gecici_3"],
    ["GEÇİCİ MADDE 3 – Amaç", "gecici_3"],
    ["GEÇICI MADDE 3 – Amaç", "gecici_3"],
    ["Geçici Madde 3", "gecici_3"],
    ["MADDE 5/A – Amaç", "5_a"],
    ["MADDE 5 / a – Amaç", "5_a"],
    ["Madde 12/Ab", "12_ab"],
    // B5: `madde-ayikla.ts` ile aynı başlıklar. Tanınmayan başlık önceki maddenin parçasına karışıyor, isabet yanlış madde numarasıyla etiketleniyordu.
    ["Madde 53/Ç- Amaç", "53_ç"],
    ["MADDE 8/I- Amaç", "8_ı"], // sorgu tarafıyla aynı Türkçe küçük harf (`normalMetin`)
    ["MADDE 8/İ- Amaç", "8_i"],
    ["Mükerrer Madde 28 – Amaç", "mukerrer_28"],
    ["MÜKERRER MADDE 28/A- Amaç", "mukerrer_28_a"],
    ["Geçici Madde – Amaç", "gecici"],
    ["Ek Madde - Amaç", "ek"],
    ["Geçici Madde – 4 (Ek : 20/6/2001 - 4684/8 md.)", "gecici_4"], // 3096: numara tireden sonra; yalnız ardında değişiklik notu varsa
    ["GEÇİCİ MADDE - 5/A (Mülga: x)", "gecici_5_a"],
    ["Geçici Madde – 2/2/1984 Tarihli ve 2977 Sayılı", "gecici"],
    ["Geçici Madde – 6320 sayılı Kanuna göre", "gecici"],
    ["Geçici Madde – 3 (üç) ay içinde", "gecici"],
    ["Muvakkat Madde 1 – Amaç", "muvakkat_1"],
    ["Ek Geçici Madde 5 – Amaç", "ek_gecici_5"],
    ["Geçici madde 5 – Amaç", "gecici_5"],
    ["Madde 61[10] – Amaç", "61"],
    ["MADDE 61. - (1) Amaç", "61"],
    ["Madde 61 (Mülga: x)", "61"],
    ["Madde 6 ilâ 11 – (Mülga: x)", "6"], // ortak başlık: ilk numara
    ["Madde 25-54 - (x)", "25"],
  ])("baslik_bicimi_%s", (baslik, beklenen) => {
    const s = parcala(`Önsöz.\n${baslik}\ngövde satırı.\nMADDE 99 – son`, "mevzuat"); // noktasız kısa satır kenar başlığı sayılırdı
    expect(s.parcalar.map((p) => p.madde_no)).toEqual([null, beklenen, "99"]);
    expect(s.parcalar[1]!.ham.startsWith(baslik.trim())).toBe(true);
  });

  test("crlf_satir_sonlari", () => {
    const s = parcala("Madde 1\r\nbirinci\r\n\r\nMadde 2\r\nikinci\r\n", "mevzuat");
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(["1", "2"]);
    expect(s.parcalar[0]!.ham).toBe("Madde 1\r\nbirinci");
    expect(s.parcalar[1]!.ham).toBe("Madde 2\r\nikinci");
  });

  test("baslik_olmayan_gecisler_bolmez", () => {
    const metin = [
      "MADDE 1 – (1) Birinci madde.",
      "Madde 5 uyarınca işlem yapılır.", // satır başında ama başlık değil (tire ya da satır sonu yok)
      "Bu hüküm MADDE 3 – ile ilgilidir.", // satır başında değil
      "MADDE 0 – numarasız",
      "Madde 1234567 – çok uzun numara",
      "MADDE 2 – (1) İkinci madde.",
    ].join("\n");
    const s = parcala(metin, "mevzuat");
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(["1", "2"]);
    expect(s.parcalar[0]!.ham).toContain("Madde 5 uyarınca");
    expect(s.parcalar[0]!.ham).toContain("MADDE 0 – numarasız");
  });

  test("sert_kaydirilmis_tek_basina_madde_satiri_baslik_sayilir", () => {
    // Belgelenmiş davranış: satırın tamamı yalnız "Madde 5" ise (sert kaydırılmış gövdede de) başlıktır; tiresiz biçimin bedeli budur.
    const s = parcala("Bu hüküm gereğince\nMadde 5\nuyarınca işlem yapılır.", "mevzuat");
    expect(s.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      [null, "Bu hüküm gereğince"],
      ["5", "Madde 5\nuyarınca işlem yapılır."],
    ]);
    // Aynı satırda devamı varsa ("Madde 5 uyarınca") başlık değildir.
    expect(parcala("Bu hüküm gereğince\nMadde 5 uyarınca işlem yapılır.", "mevzuat").parcalar.map((p) => p.madde_no)).toEqual([null]);
  });

  test("cetvel_satirlari_ayri_madde_parcasi_olmaz", () => {
    // 3520 sayılı Kanun'un sonundaki değişiklik cetveli: tiresiz başlık satırının ardından yine yalnız başlık geliyorsa satır cetvel hücresidir (684 parçanın 678'i böyleydi).
    const cetvel = "Ek Madde 2\n\nMadde 3\n\nEk Madde 4\n\nMadde 7\n\nEk Madde 7\n\nMadde 8";
    const s = parcala(`Madde 1 – a\n\nMadde 2 – b\n\n${cetvel}\n(fıkra üç)`, "mevzuat");
    expect(s.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      ["1", "Madde 1 – a"],
      ["2", `Madde 2 – b\n\n${cetvel.slice(0, cetvel.lastIndexOf("\n\n"))}`],
      ["8", "Madde 8\n(fıkra üç)"], // ardından metin gelen satır belgelenmiş `ciplakSatir` kuralıyla başlıktır
    ]);
  });

  test("alintilanan_madde_onu_tasiyan_maddenin_parcasinda_kalir", () => {
    // 5228 m.45: alıntı eskiden `35` etiketiyle ayrı parçaydı ve `tr://kanun/5228/m35` başka bir hükmü açıyordu.
    const metin = "Madde 45- 2918 sayılı Kanunun 35 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n\nMadde 35. - Araçların muayeneleri yapılır.\n\nMadde 46- c";
    const s = parcala(metin, "mevzuat");
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(["45", "46"]);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("yurutme_maddesinden_sonraki_cetvel_ayri_ve_numarasiz_parcadir", () => {
    // 657 m.239: `239` etiketli parçaların çoğu cetveldi; adres maddeyi açınca cetvel gelmiyor. Metin kaybolmaz, yalnız maddenin adını taşımaz.
    const madde = "MADDE 3- (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.";
    const metin = `MADDE 1- a\nEk Madde 1- b\n${madde}\n\n(1) SAYILI LİSTE\nMadde 4\n1/1/1985\nGeçici Madde 3\n11/9/2014\n\nGeçici Madde 1 – işlenemeyen hüküm\nMADDE 7- yabancı`;
    const s = parcala(metin, "mevzuat");
    expect(s.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      ["1", "MADDE 1- a"],
      ["ek_1", "Ek Madde 1- b"],
      ["3", madde],
      [null, "(1) SAYILI LİSTE\nMadde 4\n1/1/1985\nGeçici Madde 3\n11/9/2014"], // cetvel satırları ayrı madde parçası olmaz
      ["gecici_1", "Geçici Madde 1 – işlenemeyen hüküm"],
      [null, "MADDE 7- yabancı"], // başka düzenlemenin maddesi: `…/m7` bu mevzuatta başka metni (ya da hiçbir şeyi) açardı
    ]);
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("kanunun_sirasina_oturmayan_madde_parcasi_numara_tasimaz", () => {
    // Aynı numaranın ikinci başlığı (3146 m.36/A'nın iki sürümü): adres ilkini açar. İçeride alıntılanan 69, 25'i sıra dışı yapmaz.
    const metin = "MADDE 23- a\nMADDE 23- b\nMADDE 24- c\nMADDE 69- alıntı\nMADDE 25- d";
    expect(parcala(metin, "mevzuat").parcalar.map((p) => p.madde_no)).toEqual(["23", null, "24", null, "25"]);
  });

  test("icindekiler_satirlari_madde_parcasi_olmaz", () => {
    const icindekiler = "İÇİNDEKİLER\nMadde 1 Amaç\nMadde 2 Kapsam";
    expect(parcala(`${icindekiler}\nMADDE 1- a\nMADDE 2- b`, "mevzuat").parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      [null, icindekiler],
      ["1", "MADDE 1- a"],
      ["2", "MADDE 2- b"],
    ]);
  });

  test("aday_siniri_asilinca_taranmayan_metin_numarasiz_parcada_kalir", () => {
    // Son başlığın nerede bittiği bilinmiyor: kalan metin düşmez ama hiçbir maddeye mal edilmez.
    const bos = "Madde kenar başlığı\n".repeat(MADDE_AZAMI_ADAY);
    const s = parcala(`MADDE 1- a\nMADDE 2- b\n${bos}`, "mevzuat");
    expect(s.parcalar[0]).toEqual({ sira: 0, madde_no: "1", ham: "MADDE 1- a" });
    expect(s.parcalar[1]!.ham.startsWith("MADDE 2- b\nMadde kenar")).toBe(true);
    expect(new Set(s.parcalar.slice(1).map((p) => p.madde_no))).toEqual(new Set([null]));
  });

  describe("satır başı olmayan ya da işaretli başlıklar tanınmaz (çağıran satır başı normalleştirmelidir)", () => {
    const govde = "hüküm metni ve ayrıntılar ";

    test("tek_satira_yapistirilmis_kanun_madde_no_vermez_ama_sinirlar_icinde_ve_korunur", () => {
      // Başlık satırın başında değil (önce unvan): hiçbir "MADDE n –" tanınmaz.
      const tek = `TEST KANUNU ${Array.from({ length: 900 }, (_, i) => `MADDE ${i + 1} – (1) ${govde.repeat(10)}`).join(" ")}`;
      expect(tek).not.toContain("\n");
      expect(tek.length).toBeGreaterThan(200_000);
      const s = parcala(tek, "mevzuat");
      expect(s.kesildi).toBe(false);
      expect(s.parcalar.length).toBeGreaterThan(30); // 200 bin+ karakter, boyuta göre bölünür
      expect(s.parcalar.every((p) => p.madde_no === null)).toBe(true);
      degismezler(s); // her parça ≤ 2000 token, kırpılmış, vekil çifti bozuk değil, sira aralıksız
      expect(birlesik(s)).toBe(BOSLUKSUZ(tek));
    });

    test("markdown_onekli_basliklar_madde_no_vermez_ama_sinirlar_icinde_ve_korunur", () => {
      const parcalar = [
        "# TEST KANUNU",
        ...Array.from({ length: 400 }, (_, i) => `${i % 2 === 0 ? "**" : "## "}MADDE ${i + 1} –${i % 2 === 0 ? "**" : ""}\n(1) ${govde.repeat(12)}`),
        "**Ek Madde 2 –** ek", // işaretli ek madde de tanınmaz
      ];
      const metin = parcalar.join("\n");
      const s = parcala(metin, "mevzuat");
      expect(s.kesildi).toBe(false);
      expect(s.parcalar.length).toBeGreaterThan(5);
      expect(s.parcalar.every((p) => p.madde_no === null)).toBe(true);
      degismezler(s);
      expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
      // Düz başlık satırı eklenince aynı metin tanınır: işaretleme tek farktır.
      expect(parcala("## MADDE 1\ngövde\n**MADDE 2 –** gövde", "mevzuat").parcalar.map((p) => p.madde_no)).toEqual([null]);
      expect(parcala("## MADDE 1\ngövde\nMADDE 2 – gövde", "mevzuat").parcalar.map((p) => p.madde_no)).toEqual([null, "2"]);
    });
  });

  test("ayni_numara_tekrar_ederse_sira_ayirir", () => {
    const s = parcala("MADDE 1 – a\nMADDE 1 – b", "mevzuat");
    expect(s.parcalar.map((p) => [p.sira, p.madde_no])).toEqual([
      [0, "1"],
      [1, null], // `…/m1` ilk parçayı açar
    ]);
  });

  test("madde_basligi_yoksa_karar_gibi_paragraf_toplar", () => {
    // Küçük paragraflar birleşir...
    const kisa = parcala("Birinci bölüm.\n\nİkinci bölüm.", "mevzuat");
    expect(kisa.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([[null, "Birinci bölüm.\n\nİkinci bölüm."]]);
    // ...hedeften büyük paragraflar ayrı kalır; madde_no hep null.
    const buyuk = parcala(`${"a".repeat(3600)}\n\n${"b".repeat(3600)}`, "mevzuat");
    expect(buyuk.parcalar.map((p) => [p.madde_no, p.ham.length])).toEqual([
      [null, 3600],
      [null, 3600],
    ]);
  });

  test("kucuk_maddeler_birlestirilmez", () => {
    // Çok küçük ardışık maddeler (farklı madde_no) hedef boyun çok altında olsa da birleşmez: madde mevzuatta parça sınırıdır.
    const s = parcala(Array.from({ length: 30 }, (_, i) => `MADDE ${i + 1} – kısa hüküm.`).join("\n"), "mevzuat");
    expect(s.parcalar).toHaveLength(30);
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1)));
  });
});

describe("maddenin kenar başlığı kendi parçasının başındadır", () => {
  const ikili = (metin: string) => parcala(metin, "mevzuat").parcalar.map((p) => [p.madde_no, p.ham]);

  test("kaynak_basligi_madde_satirinin_ustune_yazar_onceki_maddenin_parcasinda_kalmaz", () => {
    // TBK m.342-345: m.344'ün parçası «III. Dava açma süresi …» ile bitiyordu, kendi başlığı m.343'ün parçasındaydı. Dipnot imleri olduğu gibi kalır; üst düzey başlık alttakiyle birlikte gelir.
    const metin = [
      "D. Kiracının güvence vermesi2",
      "MADDE 342- Güvence üç aylık kira bedelini aşamaz.",
      "E. Kira bedeli",
      "I. Genel olarak2",
      "MADDE 343- Kiracı aleyhine değişiklik yapılamaz.",
      "II. Belirlenmesi2[3][4]",
      "MADDE 344 - Anlaşmalar geçerlidir.",
      "Hâkim karar verir.",
      "III. Dava açma süresi ve kararın etkisi",
      "MADDE 345- Dava her zaman açılabilir.",
    ].join("\n");
    const s = parcala(metin, "mevzuat");
    expect(s.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      ["342", "D. Kiracının güvence vermesi2\nMADDE 342- Güvence üç aylık kira bedelini aşamaz."],
      ["343", "E. Kira bedeli\nI. Genel olarak2\nMADDE 343- Kiracı aleyhine değişiklik yapılamaz."],
      ["344", "II. Belirlenmesi2[3][4]\nMADDE 344 - Anlaşmalar geçerlidir.\nHâkim karar verir."],
      ["345", "III. Dava açma süresi ve kararın etkisi\nMADDE 345- Dava her zaman açılabilir."],
    ]);
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
    // Arşivden okunan metin parçaların "\n\n" ile birleşimidir (`sicakBelgeGetir`): yeniden bölününce aynı parçalar çıkar.
    expect(parcala(s.parcalar.map((p) => p.ham).join("\n\n"), "mevzuat")).toEqual(s);
  });

  test("ilk_maddenin_basligi_kunye_parcasinda_kalmaz", () => {
    const kunye = "TEST KANUNU\nKabul Tarihi : 1/1/2026";
    expect(ikili(`${kunye}\nAmaç\n\nMADDE 1- (1) a.\r\nKapsam\r\nMADDE 2- (1) b.`)).toEqual([
      [null, kunye],
      ["1", "Amaç\n\nMADDE 1- (1) a."],
      ["2", "Kapsam\r\nMADDE 2- (1) b."],
    ]);
  });

  test("bolum_satiri_ve_maddenin_kendi_son_satiri_yerinde_kalir", () => {
    // Hangi satırın başlık olduğuna `araclar/kenar-basligi.ts` karar verir: bölüm satırıyla altındaki ad ve noktayla biten satır başlık değildir.
    expect(ikili("Amaç\nMADDE 1- (1) a:\nb) Yönetmelikle düzenlenir.\nKapsam\nMADDE 2- (1) b.\nMADDE 3- (1) c.\nİKİNCİ BÖLÜM\nSon Hükümler\nMADDE 4- (1) d.")).toEqual([
      ["1", "Amaç\nMADDE 1- (1) a:\nb) Yönetmelikle düzenlenir."],
      ["2", "Kapsam\nMADDE 2- (1) b."],
      ["3", "MADDE 3- (1) c.\nİKİNCİ BÖLÜM\nSon Hükümler"],
      ["4", "MADDE 4- (1) d."],
    ]);
  });

  test("yurutme_maddesinden_sonra_gelen_maddenin_basligi_cetvelde_kalmaz_yurutme_cumlesi_baslik_sayilmaz", () => {
    const yurutme = "MADDE 2-\nBu Kanun hükümlerini Bakanlar Kurulu yürütür"; // noktası unutulmuş: biçimce başlığa benzer
    expect(ikili(`Amaç\nMADDE 1- a.\nYürütme\n${yurutme}\n(1) SAYILI CETVEL.\nİntibak\nGeçici Madde 1 – c.`)).toEqual([
      ["1", "Amaç\nMADDE 1- a."],
      ["2", `Yürütme\n${yurutme}`],
      [null, "(1) SAYILI CETVEL."],
      ["gecici_1", "İntibak\nGeçici Madde 1 – c."],
    ]);
    expect(ikili(`Amaç\nMADDE 1- a.\nYürütme\n${yurutme}\nGeçici Madde 1 – c.`)).toEqual([
      ["1", "Amaç\nMADDE 1- a."],
      ["2", `Yürütme\n${yurutme}`],
      ["gecici_1", "Geçici Madde 1 – c."],
    ]);
  });

  test("bolunen_maddenin_basligi_yalniz_ilk_parcadadir", () => {
    const metin = `Amaç\nMADDE 1- a.\nMesafeli sözleşmeler\nMADDE 2- ${"cayma hakkı ".repeat(1000)}bitti.\nYürürlük\nMADDE 3- c.`;
    const s = parcala(metin, "mevzuat");
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(["1", "2", "2", "3"]);
    expect(s.parcalar[1]!.ham.startsWith("Mesafeli sözleşmeler\nMADDE 2- cayma")).toBe(true);
    expect(s.parcalar[2]!.ham.startsWith("cayma hakkı")).toBe(true);
    expect(s.parcalar[2]!.ham.endsWith("bitti.")).toBe(true);
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("rg_ve_kararda_baslik_aranmaz", () => {
    const metin = "Amaç\nMADDE 1- a.\nKapsam\nMADDE 2- b.";
    for (const tur of ["rg", "karar"] as const) expect(parcala(metin, tur).parcalar).toEqual([{ sira: 0, madde_no: null, ham: metin }]);
  });

  test("baslikli_uzun_metin_dogrusal", () => {
    // Başlık kararı komşu maddelere de bakar: uzun maddelerle dolu metinde iş metnin boyuyla orantılı kalır.
    const metin = Array.from({ length: 1500 }, (_, i) => `Başlık ${"abc"[i % 3]}\nMADDE ${i + 1}- ${"hüküm satırı.\n".repeat(180)}`).join("");
    expect(metin.length).toBeGreaterThan(3_500_000);
    const { deger: s, ms } = sureOlc(() => parcala(metin, "mevzuat"));
    expect(ms).toBeLessThan(2000);
    expect(s.parcalar).toHaveLength(1500);
    expect(s.parcalar.every((p, i) => p.ham.startsWith(`Başlık ${"abc"[i % 3]}\nMADDE ${i + 1}- `))).toBe(true);
  });
});

describe("uzun parçalar", () => {
  test("uzun_madde_alt_parcalara_boler", () => {
    const govde = "kira bedeli ve tahliye şartları ".repeat(3000); // ~96 bin karakter
    const metin = `Önsöz\nMADDE 1 – ${govde}\nMADDE 2 – kısa`;
    const s = parcala(metin, "mevzuat");
    const bir = s.parcalar.filter((p) => p.madde_no === "1");
    expect(bir.length).toBeGreaterThan(10);
    for (const p of s.parcalar) expect(tokenTahmini(p.ham)).toBeLessThanOrEqual(PARCA_AZAMI_TOKEN);
    // Alt parçalar aynı madde_no'yu taşır, ardışıktır ve madde 2'nin parçasıyla karışmaz.
    expect(s.parcalar.map((p) => p.madde_no)).toEqual([null, ...bir.map(() => "1"), "2"]);
    expect(bir[0]!.ham.startsWith("MADDE 1 –")).toBe(true);
    expect(s.parcalar.at(-1)!.ham).toBe("MADDE 2 – kısa");
    expect(s.kesildi).toBe(false);
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("alt_parcalar_dengeli_boyda", () => {
    const s = parcala(`MADDE 1 – ${"sözcük ".repeat(2400)}`, "mevzuat"); // ~16.8 bin karakter → 3 parça
    expect(s.parcalar).toHaveLength(3);
    const boylar = s.parcalar.map((p) => p.ham.length);
    expect(Math.max(...boylar) - Math.min(...boylar)).toBeLessThan(0.3 * Math.max(...boylar));
  });

  test("kesim_once_bos_satirda_yapilir", () => {
    // Tek bir maddenin içinde (madde paragraf toplama kuralına girmez) 7000'i aşan metin: kesim iç boş satırdan olmalıdır (boşluk ya da sert kesimden değil).
    const p1 = `MADDE 1 – ${"a".repeat(3880)}.`; // 3891 karakter
    const p2 = `${"b ".repeat(2050)}`.trim(); // 4099 karakter
    const s = parcala(`${p1}\n\n${p2}`, "mevzuat");
    expect(s.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      ["1", p1],
      ["1", p2],
    ]);

    // Boş satır, daha sonraki bir satır sonuna tercih edilir (pencere içinde ikisi de varsa).
    const once = `MADDE 1 – ${"a".repeat(3000)}.`; // 3011 karakter
    const sonra = `${"b ".repeat(100)}\n${"c ".repeat(2000)}`.trim(); // satır sonu ~200. karakterde, toplam ~7200: iki ayraç da kesim penceresinde
    const tercih = parcala(`${once}\n\n${sonra}`, "mevzuat");
    expect(tercih.parcalar[0]!.ham).toBe(once);

    // Boş satır yoksa satır sonunda; o da yoksa boşlukta kesilir (sözcük ortasında değil).
    const satirli = parcala(`${"a b ".repeat(950)}\n${"c d ".repeat(950)}`, "karar");
    expect(satirli.parcalar).toHaveLength(2);
    expect(satirli.parcalar[0]!.ham.endsWith("b")).toBe(true);
    expect(satirli.parcalar[1]!.ham.startsWith("c")).toBe(true);
  });

  test("kesim_noktasi_ucta_alt_sinir_korunur", () => {
    // Tek satır sonu ilk %25'te: kesilen parçanın en az %75'i korunmalı; bu yüzden orada kesilmez (boşluğa ya da sert kesime inilir).
    const metin = `${"x".repeat(500)}\n${"y ".repeat(4500)}`;
    const s = parcala(metin, "karar");
    expect(s.parcalar[0]!.ham.length).toBeGreaterThan(0.7 * (metin.length / s.parcalar.length));
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("bosluksuz_uzun_metin_sert_keser_ve_vekil_ciftini_bolmez", () => {
    const duz = parcala("x".repeat(100_000), "karar");
    expect(duz.parcalar.length).toBe(15);
    degismezler(duz);
    expect(duz.parcalar.map((p) => p.ham).join("")).toBe("x".repeat(100_000));

    // Her parça sınırı bir vekil çiftine denk gelsin diye tek harflik ve çift harflik karakterler karıştırılır.
    for (const onek of ["", "a", "ab", "abc"]) {
      const emoji = parcala(`${onek}${"😀".repeat(20_000)}`, "karar");
      degismezler(emoji);
      expect(emoji.parcalar.map((p) => p.ham).join("")).toBe(`${onek}${"😀".repeat(20_000)}`);
    }
  });

  test("tam_sinirda_tek_parca_bir_fazlasinda_iki", () => {
    const baslik = "MADDE 1 – "; // 10 karakter
    expect(parcala(baslik + "x".repeat(6990), "mevzuat").parcalar).toHaveLength(1); // 7000 karakter
    expect(parcala(baslik + "x".repeat(6991), "mevzuat").parcalar).toHaveLength(2); // 7001 karakter
  });

  test("uzun_paragraf_alt_parcalara_boler_madde_no_null", () => {
    const s = parcala(`${"kelime ".repeat(5000)}\n\nkısa paragraf`, "karar");
    expect(s.parcalar.length).toBe(6);
    expect(s.parcalar.every((p) => p.madde_no === null)).toBe(true);
    expect(s.parcalar.at(-1)!.ham).toBe("kısa paragraf");
    degismezler(s);
  });
});

describe("karar ve rg", () => {
  test("karar_paragraf_boler", () => {
    // Her paragraf hedef boydan (3500 karakter) büyük ve bitişik ikisi hedefi aşar: parçalar tam olarak boş satırlardan (farklı ayraç biçimleriyle) bölünür.
    const [a, b, c, d] = ["a", "b", "c", "d"].map((h, i) => `${h}${i} ${"sözcük ".repeat(560)}`.trim()); // ~3900 karakter
    const metin = `${a}\n\n${b}\r\n\r\n  ${c}  \n \t \n\n\n${d}\n`;
    const s = parcala(metin, "karar");
    expect(s.kesildi).toBe(false);
    expect(s.parcalar.map((p) => p.ham)).toEqual([a, b, c, d]);
    expect(s.parcalar.map((p) => p.sira)).toEqual([0, 1, 2, 3]);
    expect(s.parcalar.every((p) => p.madde_no === null)).toBe(true);
    degismezler(s);
  });

  test("karar_kisa_paragraflar_birlestirilir", () => {
    const paragraflar = Array.from({ length: 50 }, (_, i) => `Paragraf ${i}: ${"kira bedeli ".repeat(25)}`.trim()); // 50 × ~310 karakter
    const metin = paragraflar.join("\n\n");
    const hedefKarakter = 3500;
    for (const tur of ["karar", "rg"] as const) {
      const s = parcala(metin, tur);
      expect(s.kesildi).toBe(false);
      // Paragraf başına bir parça (50) yerine hedef boyda birkaç parça.
      expect(s.parcalar.length).toBeLessThanOrEqual(6);
      expect(s.parcalar.length).toBeGreaterThanOrEqual(4);
      s.parcalar.forEach((p, i) => {
        expect(tokenTahmini(p.ham)).toBeLessThanOrEqual(PARCA_HEDEF_TOKEN); // küçük paragraflarda hedefi aşmaz
        if (i < s.parcalar.length - 1) expect(p.ham.length).toBeGreaterThanOrEqual(hedefKarakter / 2);
        expect(p.madde_no).toBeNull();
      });
      // Parçalar paragraf sınırında biter: her parça bütün paragrafları içerir ve sırayla tekrar birleştirilince paragraf listesi çıkar.
      expect(s.parcalar.flatMap((p) => p.ham.split("\n\n"))).toEqual(paragraflar);
      expect(s.parcalar.map((p) => p.sira)).toEqual(s.parcalar.map((_, i) => i));
      degismezler(s);
    }
  });

  test("hedeften_buyuk_paragraf_tek_basina_durur", () => {
    const kisa1 = "Kısa bir paragraf.";
    const orta = `orta ${"sözcük ".repeat(700)}`.trim(); // ~4900 karakter: hedeften büyük, azamiden küçük
    const kisa2 = "Başka kısa paragraf.";
    const uzun = `uzun ${"sözcük ".repeat(4000)}`.trim(); // ~28 bin karakter: azamiyi aşar
    const s = parcala([kisa1, orta, kisa2, uzun, kisa1].join("\n\n"), "karar");
    // Komşularıyla birleşmez; orta tek parça (bölünmez); uzun yalnız kendi içinde bölünür.
    const hamlar = s.parcalar.map((p) => p.ham);
    expect(hamlar.slice(0, 3)).toEqual([kisa1, orta, kisa2]);
    expect(hamlar.at(-1)).toBe(kisa1);
    const uzunParcalar = hamlar.slice(3, -1);
    expect(uzunParcalar.length).toBeGreaterThan(1);
    expect(uzunParcalar.join(" ")).toBe(uzun);
    degismezler(s);
  });

  test("paragraf_icinde_yalniz_azami_asilirsa_bolunur", () => {
    // Hedefi aşan (ama azamiyi aşmayan) paragraf içinden bölünmez, tek parçada kalır.
    const p = `${"sözcük ".repeat(900)}`.trim(); // ~6300 karakter
    const s = parcala(`${p}\n\n${p}`, "karar");
    expect(s.parcalar.map((x) => x.ham)).toEqual([p, p]);
  });

  test("sira_sifirdan_baslar_ve_araliksiz", () => {
    const mevzuat = Array.from({ length: 7 }, (_, i) => `MADDE ${i + 1} – ${"hüküm ".repeat(i * 400)}`).join("\n"); // bazı maddeler alt parçalı
    const karar = Array.from({ length: 40 }, (_, i) => `Paragraf ${i} ${"kira ".repeat(300 + i * 20)}`).join("\n\n");
    for (const [metin, tur] of [
      [mevzuat, "mevzuat"],
      [karar, "karar"],
      [karar, "rg"],
      ["tek", "karar"],
    ] as const) {
      const s = parcala(metin, tur);
      expect(s.parcalar.length).toBeGreaterThan(0);
      expect(s.parcalar[0]!.sira).toBe(0);
      expect(s.parcalar.map((p) => p.sira)).toEqual(Array.from({ length: s.parcalar.length }, (_, i) => i));
    }
    expect(parcala("tek", "karar").parcalar).toEqual([{ sira: 0, madde_no: null, ham: "tek" }]);
  });

  test("tek_satir_sonu_paragraf_ayraci_degildir", () => {
    expect(parcala("bir\niki\nüç", "karar").parcalar.map((p) => p.ham)).toEqual(["bir\niki\nüç"]);
    // İki ayrı paragraf ama küçük: birleşik tek parça, ayraç olduğu gibi kalır.
    expect(parcala("bir\n\niki", "karar").parcalar.map((p) => p.ham)).toEqual(["bir\n\niki"]);
  });

  test("rg_karar_gibi_toplar_madde_baslikli_olsa_da_madde_no_vermez", () => {
    // Küçük paragraflar birleşir...
    const kisa = parcala("RESMÎ GAZETE\n\nMADDE 1 – a\nMADDE 2 – b\n\nSon", "rg");
    expect(kisa.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([[null, "RESMÎ GAZETE\n\nMADDE 1 – a\nMADDE 2 – b\n\nSon"]]);
    // ...hedeften büyükler ayrı kalır.
    const b1 = `MADDE 1 – ${"x".repeat(3600)}`;
    const b2 = `MADDE 2 – ${"y".repeat(3600)}`;
    const buyuk = parcala(`${b1}\n\n${b2}`, "rg");
    expect(buyuk.parcalar.map((p) => [p.madde_no, p.ham])).toEqual([
      [null, b1],
      [null, b2],
    ]);
  });

  test("karar_metninde_madde_basligi_madde_no_vermez", () => {
    const s = parcala("MADDE 1 – a\nMADDE 2 – b", "karar");
    expect(s.parcalar).toEqual([{ sira: 0, madde_no: null, ham: "MADDE 1 – a\nMADDE 2 – b" }]);
  });
});

describe("boş metin", () => {
  test.each(["mevzuat", "karar", "rg"] as const)("bos_metin_parca_yok_%s", (tur) => {
    expect(parcala("", tur)).toEqual({ parcalar: [], kesildi: false });
    expect(parcala(" \n\t", tur)).toEqual({ parcalar: [], kesildi: false });
    expect(parcala("\r\n\r\n   \u00a0\u3000\n\n", tur)).toEqual({ parcalar: [], kesildi: false });
  });

  test("dize_olmayan_metin_TypeError_firlatir", () => {
    // Çalışma zamanında `undefined`/`null` (ör. eksik `ham`) boş metin sayılıp sessizce "parça yok" olmaz: çağıranın hatası görünür kalır.
    for (const tur of ["mevzuat", "karar", "rg"] as const) {
      for (const metin of [undefined, null, 5, {}, ["a"]]) {
        expect(() => parcala(metin as unknown as string, tur)).toThrow(TypeError);
      }
    }
    // Boş dize hata değildir.
    expect(parcala("", "karar")).toEqual({ parcalar: [], kesildi: false });
  });
});

describe("tavan ve başarım", () => {
  /** Yaklaşık `uzunluk` karakterlik, `paragraf` karakterlik paragraflardan oluşan metin. */
  function paragrafMetni(uzunluk: number, paragraf: number): string {
    const p = `${"tazminat ".repeat(Math.ceil(paragraf / 9))}`.slice(0, paragraf - 1).trimEnd();
    return Array.from({ length: Math.ceil(uzunluk / (paragraf + 1)) }, (_, i) => `${i} ${p}`).join("\n\n");
  }

  test("cok_uzun_karar_tavanli", () => {
    // 1,25 M karakter, ~3100 kısa paragraf: paragraf başına parça olsaydı tavana (2000) çarpardı; hedef boyda toplandığından ~360 parça verir.
    const metin = paragrafMetni(1_250_000, 400);
    expect(metin.length).toBeGreaterThanOrEqual(1_250_000);
    const { deger: s, ms } = sureOlc(() => parcala(metin, "karar"));
    expect(ms).toBeLessThan(2000);
    expect(s.parcalar.length).toBeLessThanOrEqual(BELGE_PARCA_AZAMI);
    expect(s.parcalar.length).toBeGreaterThan(300);
    expect(s.parcalar.length).toBeLessThan(500);
    expect(s.kesildi).toBe(false); // tavana varılmadıysa kesildi false; kesildi yalnız tavan dolunca true (bkz. aşağıdaki test)
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("tavan_asan_karar_kesilir_ve_basi_korunur", () => {
    // Hedef boyda toplanan parçalarla 2000 parçayı doldurmak için ~6,5 M karakter gerekir; 8 M karakterlik (1,25 M'nin ~6 katı) bir metin tavanı aşar.
    const metin = paragrafMetni(8_000_000, 400);
    const { deger: s, ms } = sureOlc(() => parcala(metin, "karar"));
    expect(ms).toBeLessThan(2000);
    expect(s.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(s.kesildi).toBe(true);
    degismezler(s);
    const bas = birlesik(s);
    expect(bas.length).toBeGreaterThan(0);
    expect(bas.length).toBeLessThan(BOSLUKSUZ(metin).length);
    expect(BOSLUKSUZ(metin).startsWith(bas)).toBe(true);
  });

  test("cok_uzun_karar_paragrafsiz_tavana_varmaz_tamami_korunur", () => {
    const satir = "Davacı vekili dava dilekçesinde kira bedelinin tespitini talep etmiştir.\n";
    const metin = satir.repeat(Math.ceil(1_250_000 / satir.length));
    const { deger: s, ms } = sureOlc(() => parcala(metin, "karar"));
    expect(ms).toBeLessThan(2000);
    expect(s.kesildi).toBe(false);
    expect(s.parcalar.length).toBeGreaterThan(150);
    expect(s.parcalar.length).toBeLessThanOrEqual(BELGE_PARCA_AZAMI);
    degismezler(s);
    expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
  });

  test("tam_tavanda_kesildi_degildir_bir_fazlasinda_kesildi", () => {
    // Madde başına bir parça: tam 2000 madde tavana tam oturur.
    const tam = Array.from({ length: BELGE_PARCA_AZAMI }, (_, i) => `MADDE ${i + 1} – hüküm`).join("\n");
    const a = parcala(tam, "mevzuat");
    expect(a.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(a.kesildi).toBe(false);
    // Sonda yalnız boşluk kalırsa kesilmiş sayılmaz.
    expect(parcala(`${tam}\n\n   \n`, "mevzuat").kesildi).toBe(false);
    const b = parcala(`${tam}\nMADDE ${BELGE_PARCA_AZAMI + 1} – bir fazla`, "mevzuat");
    expect(b.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(b.kesildi).toBe(true);
    expect(b.parcalar.at(-1)!.madde_no).toBe(String(BELGE_PARCA_AZAMI));
    expect(b.parcalar.at(-1)!.sira).toBe(BELGE_PARCA_AZAMI - 1);

    // Karar yolunda aynı sınır: hedeften büyük (birleşmeyen) 2000 paragraf tam sığar, 2001.si kesilir.
    const buyuk = (i: number) => `${i} ${"x".repeat(3600)}`;
    const paragraflar = Array.from({ length: BELGE_PARCA_AZAMI }, (_, i) => buyuk(i));
    const k = parcala(paragraflar.join("\n\n"), "karar");
    expect(k.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(k.kesildi).toBe(false);
    const k2 = parcala([...paragraflar, buyuk(BELGE_PARCA_AZAMI)].join("\n\n"), "karar");
    expect(k2.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(k2.kesildi).toBe(true);
  });

  test("cok_uzun_mevzuat_tavanli_ve_hizli", () => {
    // 10 bin kısa madde.
    const maddeler = Array.from({ length: 12_000 }, (_, i) => `MADDE ${i + 1} – ${"hüküm ".repeat(20)}`).join("\n");
    expect(maddeler.length).toBeGreaterThan(1_000_000);
    const { deger: s, ms } = sureOlc(() => parcala(maddeler, "mevzuat"));
    expect(ms).toBeLessThan(2000);
    expect(s.parcalar).toHaveLength(BELGE_PARCA_AZAMI);
    expect(s.kesildi).toBe(true);
    expect(s.parcalar.map((p) => p.madde_no)).toEqual(Array.from({ length: BELGE_PARCA_AZAMI }, (_, i) => String(i + 1)));
    expect(BOSLUKSUZ(maddeler).startsWith(birlesik(s))).toBe(true);

    // Üç dev madde: tavana varmadan tamamı parçalanır.
    const dev = ["MADDE 1 – ", "\nMADDE 2 – ", "\nMADDE 3 – "].map((b) => b + "faiz oranı ".repeat(38_000)).join("");
    const { deger: d, ms: ms2 } = sureOlc(() => parcala(dev, "mevzuat"));
    expect(ms2).toBeLessThan(2000);
    expect(d.kesildi).toBe(false);
    expect(new Set(d.parcalar.map((p) => p.madde_no))).toEqual(new Set(["1", "2", "3"]));
    degismezler(d);
    expect(birlesik(d)).toBe(BOSLUKSUZ(dev));
  });

  test("patolojik_bosluk_girdileri_dogrusal", () => {
    const girdiler = [
      `\n${" ".repeat(1_250_000)}x`,
      " \n".repeat(600_000),
      "\n ".repeat(600_000),
      `${"\n".repeat(1_250_000)}x`,
      `${"Madde ".repeat(200_000)}`,
      `MADDE${" ".repeat(1_250_000)}`,
      `MADDE 1${" ".repeat(1_250_000)}x`,
    ];
    for (const g of girdiler) {
      for (const tur of ["mevzuat", "karar", "rg"] as const) {
        const { deger: s, ms } = sureOlc(() => parcala(g, tur));
        expect(ms, `${tur} ${g.slice(0, 12).replace(/\n/g, "↵")}`).toBeLessThan(2000);
        degismezler(s);
      }
    }
  });
});

describe("metin korunumu", () => {
  test("birlesince_metin_korunur", () => {
    const mevzuat = "KANUN\n\nMADDE 1 – birinci madde.\n\n  (2) İkinci fıkra.\nEk Madde 2 – ek.\n\nGeçici Madde 3 – geçici.\nMADDE 4/B – harfli.";
    const karar = "Başlık\n\nGerekçe: kira\nsüre.\n\n\nHÜKÜM: reddine.\n";
    for (const [metin, tur] of [
      [mevzuat, "mevzuat"],
      [karar, "karar"],
      [karar, "rg"],
      [` \n${karar}\n `, "karar"],
    ] as const) {
      const s = parcala(metin, tur);
      expect(s.kesildi).toBe(false);
      expect(birlesik(s)).toBe(BOSLUKSUZ(metin));
      degismezler(s);
    }
  });

  test("kesilen_belgede_bas_korunur_ve_ardisiktir", () => {
    const metin = Array.from({ length: BELGE_PARCA_AZAMI + 500 }, (_, i) => `MADDE ${i + 1} – metin ${i}`).join("\n");
    const s = parcala(metin, "mevzuat");
    expect(s.kesildi).toBe(true);
    const b = birlesik(s);
    expect(b.length).toBeGreaterThan(0);
    expect(b.length).toBeLessThan(BOSLUKSUZ(metin).length);
    expect(BOSLUKSUZ(metin).startsWith(b)).toBe(true);
  });

  /** Sabit tohumlu sözde rastgele metinler: her türde ve her bölme yolunda (başlık, paragraf, uzun parça, vekil çifti, çeşitli boşluklar) metin korunur. */
  test("rastgele_metinlerde_birlesince_metin_korunur", () => {
    let tohum = 123456789;
    const rastgele = (n: number) => {
      tohum = (Math.imul(tohum, 1664525) + 1013904223) >>> 0;
      return tohum % n;
    };
    const parcalar = [
      "kira", "tazminat", "haksız fiil", "İSTANBUL", "ışık", "😀", "x".repeat(900), "uzun".repeat(3000),
      " ", " ", "\n", "\n", "\n\n", "\r\n\r\n", "\t", "\u00a0", "\u3000", " \n \n ",
      "MADDE 1 –", "Madde 2/A", "Ek Madde 3 –", "GEÇİCİ MADDE 4", "\nMADDE 5 – ", "\nEk Madde 6/B - ", "\nMadde 7\n",
    ];
    for (let deneme = 0; deneme < 25; deneme++) {
      const adet = 50 + rastgele(2500);
      let metin = "";
      for (let i = 0; i < adet; i++) metin += parcalar[rastgele(parcalar.length)];
      for (const tur of ["mevzuat", "karar", "rg"] as const) {
        const s = parcala(metin, tur);
        degismezler(s);
        const b = birlesik(s);
        if (s.kesildi) expect(BOSLUKSUZ(metin).startsWith(b)).toBe(true);
        else expect(b).toBe(BOSLUKSUZ(metin));
      }
    }
  });
});
