// Gizlilik damgası denetimi (`src/kaynak/gizlilik.ts`): metni açılan kaynakların ortak kapısı. Sözler uydurmadır; damganın biçimi 25 Aralık 2026'da kaydedilen belediye belgelerindekidir.

import { describe, expect, test } from "vitest";

import { damgasizMetin, gizlilikDamgali, numaralariGizle } from "../../src/kaynak/gizlilik";
import { DAMGA_GORULEMEZ, HIZMETE_OZEL } from "../../src/kurumlar";

const PDF = { mime: "application/pdf", eksik: false };

const arasinda = (satir: string): string => `ÖRNEK YÖNERGE\nMADDE 1- Örnek hüküm.\n${satir}\nMADDE 2- Öbür hüküm.`;

test.each([
  "Hizmete Özel - Kişisel Veri içermez",
  "HİZMETE ÖZEL",
  "H İ Z M E T E  Ö Z E L",
  "Örnek Dairesi Başkanlığı Hizmete Özel Sayfa 3 / 9",
  "Bu tablo Örnek Programı kapsamında olmayıp hizmete özel olarak hazırlanmıştır.",
  "GİZLİ",
  "G İ Z L İ",
  "ÇOK GİZLİ",
  "Kişiye Özel",
  "GİZLİ - Kişisel Veri içerir",
  "Özel - Kişisel Veri içerir",
  "Gizlilik Derecesi: Gizli",
  "Tasnif Sınıfı : ÇOK GİZLİ",
  "Gizli Sayfa 3 / 9",
  "T.C. ÖRNEK BAŞKANLIĞI          GİZLİ",
  "Doküman No: ÖR-12 KİŞİYE ÖZEL",
  // Damga başta, ortada ya da kendi hücresinde; hücre arası iki boşluk, sekme, çizgi ya da (okuyucu sütunu yutunca) tek boşluktur.
  "GİZLİ          T.C. ÖRNEK BAŞKANLIĞI",
  "Gizli\tÖrnek Yönergesi\tSayfa 3",
  "Örnek Yönergesi | Gizli | Sayfa 3",
  "Örnek Yönergesi   Kişiye - Özel   Sayfa 3",
  "T.C. ÖRNEK BAŞKANLIĞI GİZLİ Sayfa 3 / 9",
  "T.C. ÖRNEK BAŞKANLIĞI GİZLİ DOKÜMAN NO: 12",
  "GİZLİ Örnek Başkanlığı Yönergesi",
  "ÖRNEK YÖNERGE KİŞİYE–ÖZEL 12.03.2024",
  "KİŞİYE  ÖZEL",
  "KİŞİYE_ÖZEL",
])("damga: %s", (satir) => {
  for (const metin of [satir, arasinda(satir), arasinda(satir).normalize("NFD")]) {
    expect(gizlilikDamgali(metin)).toBe(true);
    for (const b of [PDF, { ...PDF, eksik: true }, { ...PDF, mime: "application/zip" }]) expect(() => damgasizMetin(metin, b)).toThrow(expect.objectContaining({ sebep: "pdf_donusturulemedi", ayrinti: HIZMETE_OZEL }));
  }
});

test("damga iki satıra bölünmüş olsa da tanınır", () => {
  expect(gizlilikDamgali("ÖRNEK\nHizmete\nÖzel\nMADDE 1")).toBe(true);
});

test.each([
  "Tasnif Dışı - Kişisel Veri içermez",
  "Gizlilik Derecesi: Tasnif Dışı",
  "Bu yönerge gizli olmayıp, tüm birimlere dağıtılır.",
  "Gizli evrak ayrı deftere yazılır.",
  "Gizlilik dereceli evrak kilitli dolapta saklanır.",
  "Bu hizmete özellikle uyulur.",
  "Hizmete özgü araç",
  "Kişiye özel servis aracı verilmez.",
  "Gizlilik ilkesi",
  "GİZLİLİK İLKESİ",
  "Ticari sır ve gizli bilgi açıklanmaz.",
  "MADDE 5-  Oylama gizli yapılır.   Sonuç açıklanır.",
  "GİZLİLİK DERECESİ: TASNİF DIŞI",
  "T.C. ÖRNEK BELEDİYESİ GİZLİLİK DERECESİ: TASNİF DIŞI",
  "Özel",
  "Kişisel verilerin gizliliğini sağlamak",
])("hükümde geçen söz damga değildir: %s", (satir) => {
  for (const metin of [satir, arasinda(satir)]) {
    expect(gizlilikDamgali(metin)).toBe(false);
    expect(damgasizMetin(metin, PDF)).toBe(metin);
  }
});

/** Satırın belgenin gövdesinde, ilk ve son üç satırın dışında kalan hâli. */
const govdede = (...satirlar: string[]): string => ["ÖRNEK BELEDİYESİ", "ÖRNEK YÖNERGE", "BİRİNCİ BÖLÜM", ...satirlar, "MADDE 8- Örnek.", "MADDE 9- Örnek.", "MADDE 10- Örnek."].join("\n");
const TEK_BOSLUKLU = ["T.C. GİZLİ ÖRNEK BELEDİYESİ", "GİZLİ ÖRNEK YÖNERGESİ", "T.C. KİŞİYE-ÖZEL ÖRNEK BELEDİYESİ"];

test.each(TEK_BOSLUKLU)("tek boşlukla dizilmiş üst ve alt bilgi: %s belgenin başında, sonunda ya da sayfadan sayfaya yinelenen satırda damgadır", (satir) => {
  expect(gizlilikDamgali(`${satir}\n${govdede("MADDE 1- Örnek.")}`)).toBe(true);
  expect(gizlilikDamgali(`T.C.\n\nÖRNEK\n${satir}\n${govdede("MADDE 1- Örnek.")}`)).toBe(true);
  expect(gizlilikDamgali(`${govdede("MADDE 1- Örnek.")}\n${satir}\n12\n`)).toBe(true);
  expect(gizlilikDamgali(govdede(...[1, 2, 3].flatMap((n) => [`${satir} ${n}`, `MADDE ${n}- Örnek.`])))).toBe(true);
});

test.each([...TEK_BOSLUKLU, "GİZLİ EVRAK İŞLEMLERİ", "TOPLANTILAR GİZLİ YAPILIR", "Ticari sır ve GİZLİ bilgi açıklanmaz.", "KİŞİYE ÖZEL SERVİS ARACI"])("gövdede bir iki kez geçen büyük harfli söz damga değildir: %s", (satir) => {
  expect(gizlilikDamgali(govdede(satir, "MADDE 1- Örnek.", satir))).toBe(false);
});

test("verilen metinde kişisel numara maskelenir", () => {
  expect(damgasizMetin("Bilgi: ornek@ornek.test", PDF)).toBe("Bilgi: [EPOSTA]");
});

test.each([
  ["532 111 22 33", "[TELEFON]"],
  ["532-111-22-33", "[TELEFON]"],
  ["(532) 111 22 33", "[TELEFON]"],
  ["(532)111-22-33", "[TELEFON]"],
  ["90 532 111 22 33", "[TELEFON]"],
  ["Örnek Kişi 532 111 22 33, 533 444 55 66", "Örnek Kişi [TELEFON], [TELEFON]"],
  ["Cep: 5321112233", "Cep: [TELEFON]"],
  ["GSM 5321112233", "GSM [TELEFON]"],
  ["TEL.: 5321112233", "TEL.: [TELEFON]"],
  ["Cep Telefonu : 5321112233", "Cep Telefonu : [TELEFON]"],
  ["CEP NO\n5321112233", "CEP NO\n[TELEFON]"],
  ["Telefon Numarası: 5321112233", "Telefon Numarası: [TELEFON]"],
  ["0532 111 22 33", "[TELEFON]"], // ortak maske
  // Yan yana numaralar birbirinin komşu rakamı sayılmaz.
  ...[" / ", "/", " - ", "-", ", ", ",", " ", " ve ", "; "].map((ara) => [`Örnek 532 111 22 33${ara}533 444 55 66`, `Örnek [TELEFON]${ara}[TELEFON]`]),
  ["532 111 22 33 533 444 55 66 534 777 88 99", "[TELEFON] [TELEFON] [TELEFON]"],
  ["532-111-22-33-533-444-55-66", "[TELEFON]-[TELEFON]"],
  ["(532) 111 22 33/(533) 444 55 66", "[TELEFON]/[TELEFON]"],
  ["0532 111 22 33 533 444 55 66", "[TELEFON] [TELEFON]"],
  // Telefon sözünün ardında: ülke kodu, «no/numarası» eki, haneler arasında ayırıcı, süren numara.
  ["Tel: 90 5321112233", "Tel: [TELEFON]"],
  ["GSM: 905321112233", "GSM: [TELEFON]"],
  ["Cep: 90 (532) 111 22 33", "Cep: [TELEFON]"],
  ["Cep Telefonu No: 5321112233", "Cep Telefonu No: [TELEFON]"],
  ["Tel No/Numarası: 5321112233", "Tel No/Numarası: [TELEFON]"],
  ["GSM NUMARASI 5321112233", "GSM NUMARASI [TELEFON]"],
  ["Cep Tel. No'su : 5321112233", "Cep Tel. No'su : [TELEFON]"],
  ["Tel/GSM: 5321112233", "Tel/GSM: [TELEFON]"],
  ["Tel: 532 1112233", "Tel: [TELEFON]"],
  ["Tel: 532.111.22.33", "Tel: [TELEFON]"],
  ["Tel: 532/111 22 33", "Tel: [TELEFON]"],
  ["Tel: 5 3 2 1 1 1 2 2 3 3", "Tel: [TELEFON]"],
  ["Tel: 532 111 22 33 45", "Tel: [TELEFON] 45"],
  ...[" / ", "/", " - ", "-", ", ", ",", " ", " ve ", "; ", ",\n"].map((ara) => [`Cep: 5321112233${ara}5334445566 Örnek`, `Cep: [TELEFON]${ara}[TELEFON] Örnek`]),
  ["Tel: 0532 111 22 33 / 5334445566", "Tel: [TELEFON] / [TELEFON]"],
  ["Tel: 532.111.22.33 - 90 533 444 55 66 ve 534 7778899", "Tel: [TELEFON] - [TELEFON] ve [TELEFON]"],
])("başında sıfır olmayan cep numarası gizlenir: %j", (metin, beklenen) => {
  expect(numaralariGizle(metin)).toBe(beklenen);
  expect(numaralariGizle(beklenen)).toBe(beklenen);
  expect(damgasizMetin(metin, PDF)).toBe(beklenen);
});

test.each([
  "Esas No: 2024/5321 Karar No: 2025/1112233",
  "2024/532 E., 2025/111 K.",
  "Dosya No: 5321112233",
  "Sicil No 5321112233",
  "5321112233 sayılı dosya",
  "Hotel 5321112233", // «tel» sözün parçası
  "532.111.223,30 TL",
  "532 111 223 TL",
  "5 321 112 233 TL",
  "532 111 223,33 TL",
  "5.3.2021 11.22.2033",
  "532-111-22-33-44",
  "2024-532-111-22-33",
  "Toplam 12 532 111 22 33 45", // tablo satırı
  "532 111 22 33 44 55",
  "632 111 22 33",
  "TR532 111 22 33",
  "Toplam 12 532 111 22 33 533 444 55 66", // korumalar dizinin iki ucunda
  "532 111 22 33 533 444 55 66 77",
  "Tel: 5.3.2021 11.22.2033",
  "Cep 05.03.2021 - 123",
  "Telefon: 5.321.112.233 TL",
  "Telefon 5.321.112.233,50 TL",
  "Telefon gideri 5321112233",
  "Telefon 512 345 678 901",
  "Tel: 53211122334",
  "Tel: 0000\nDosya No: 5321112233",
  "Telefon faturası, Sicil No 5321112233",
  "Cep No ve Esas No: 2024/5321, Karar No: 2025/1112233",
])("olağan numara, tutar ve tarih gizlenmez: %j", (metin) => {
  expect(numaralariGizle(metin)).toBe(metin);
});

test("damganın görülemeyeceği belgenin metni verilmez: üst bilgisi okunmayan Word, bir sayfası resim olan PDF", () => {
  expect(damgasizMetin("MADDE 1- Örnek", PDF)).toBe("MADDE 1- Örnek");
  for (const b of [{ ...PDF, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, { ...PDF, mime: "text/html" }, { ...PDF, eksik: true }])
    expect(() => damgasizMetin("MADDE 1- Örnek", b), JSON.stringify(b)).toThrow(expect.objectContaining({ sebep: "pdf_donusturulemedi", ayrinti: DAMGA_GORULEMEZ }));
});

test("süre boyla doğru orantılıdır: harfsiz, uzun ve bölünmüş satırlar", () => {
  for (const parca of [". ", "g ", "h i z m e t e ", "GİZLİ x ", "GİZLİ", "GİZLİ  ", "gizli|", "Tasnif Sınıfı : ", "- ", "\n", "h\n", "T.C. GİZLİ ÖRNEK\n", "5", "532 ", "532 111 22 ", "Cep Tel No ", "tel", "tel ", "Tel: 5 ", "Tel: 532 111 22 ", "Tel: 5321112233 / ", "532 111 22 33 ", "532 111 22 33 / ", "[TELEFON] "]) {
    const metin = parca.repeat(400_000 / parca.length);
    const t = performance.now();
    gizlilikDamgali(metin);
    numaralariGizle(metin);
    expect(performance.now() - t, JSON.stringify(parca)).toBeLessThan(2_000);
  }
});

describe("telefon sözü sütun başlığındaysa satırdaki cep numarası da gizlenir", () => {
  const tablo = (satir: string, baslik = "SIRA ADI SOYADI GÖREVİ CEP TELEFONU"): string => `ÖRNEK YÖNERGE\n${baslik}\n${satir}\nMADDE 2- Öbür hüküm.`;

  test.each([
    ["1 Örnek KİŞİ Şef 5321112233", "1 Örnek KİŞİ Şef [TELEFON]"],
    ["Örnek KİŞİ Memur 532 1112233", "Örnek KİŞİ Memur [TELEFON]"],
    ["Örnek KİŞİ İşçi 532 111 2233", "Örnek KİŞİ İşçi [TELEFON]"],
    ["Örnek KİŞİ İşçi 0532/111 22 33", "Örnek KİŞİ İşçi [TELEFON]"],
    ["Örnek KİŞİ 12345 532 111 22 33", "Örnek KİŞİ 12345 [TELEFON]"],
    ["Örnek KİŞİ Şef. 5321112233 ornek@ornek.test", "Örnek KİŞİ Şef. [TELEFON] [EPOSTA]"],
    ["Örnek KİŞİ (532)1112233", "Örnek KİŞİ [TELEFON]"],
    ["Örnek KİŞİ 905321112233", "Örnek KİŞİ [TELEFON]"],
    ["Örnek KİŞİ 532.111.22.33", "Örnek KİŞİ [TELEFON]"],
    ["Örnek KİŞİ 5321112233/5334445566", "Örnek KİŞİ [TELEFON]/[TELEFON]"],
  ])("%j", (satir, beklenen) => {
    for (const baslik of ["CEP TELEFONU", "Telefonları", "Tel.", "GSM"]) {
      expect(damgasizMetin(tablo(satir, baslik), PDF), baslik).toBe(tablo(beklenen, baslik));
      expect(damgasizMetin(tablo(beklenen, baslik), PDF), baslik).toBe(tablo(beklenen, baslik));
    }
  });

  test.each(["Esas No: 2024/5321 Karar No: 2025/1112233", "5.321.112.233,50 TL", "05.03.2021 11.22.2033", "Örnek 53211122334", "Örnek 6321112233", "TR5321112233"])("başlığın altındaki olağan numara kalır: %j", (satir) => {
    expect(damgasizMetin(tablo(satir), PDF)).toBe(tablo(satir));
  });

  test("pencere: sözden önceki, sözsüz ve 3.000 karakterden uzaktaki on hane kalır; uzun tabloda bulunan numara pencereyi uzatır", () => {
    const doldur = (n: number): string => "x ".repeat(n / 2);
    const NO = "Sicil 5321112233";
    for (const metin of [NO, `${NO}\nCep telefonu`, `Telefon\n${doldur(3_100)}${NO}`]) expect(damgasizMetin(metin, PDF)).toBe(metin);
    expect(damgasizMetin(`Telefon\n${doldur(2_900)}${NO}`, PDF)).toContain("Sicil [TELEFON]");
    const satirlar = Array.from({ length: 300 }, (_, i) => `${i + 1} Örnek KİŞİ Şef 5321112233`).join("\n");
    expect(damgasizMetin(tablo(satirlar), PDF)).not.toContain("5321112233");
  });

  test("yalnız belediye yolundadır: öbür kaynakların kuralı değişmez", () => {
    expect(numaralariGizle(tablo("Örnek KİŞİ Şef 5321112233"))).toBe(tablo("Örnek KİŞİ Şef 5321112233"));
  });

  test("süre boyla doğru orantılıdır: 300 bin karakter", () => {
    for (const parca of ["tel ", "tel", "cep 5", "telefon 532 111 22 ", "5321112233 ", "532111223", "0 ", "0(5", "tel 5321112233 ", "tel 532 111 22 334 ", "gsm\n", "(532) "]) {
      const metin = parca.repeat(300_000 / parca.length);
      const t = performance.now();
      damgasizMetin(metin, PDF);
      expect(performance.now() - t, JSON.stringify(parca)).toBeLessThan(2_000);
    }
  });
});

test.each([
  ["Tel/(232) 293 12 34", "Tel/[TELEFON]"],
  ["Tel/0232/293 12 34", "Tel/[TELEFON]"],
  ["(232) 293 12 34/(232) 293 12 35", "[TELEFON]/[TELEFON]"],
  ["0232 293 12 34/0232/293 12 35", "[TELEFON]/[TELEFON]"],
  ["1.(232) 293 12 34", "1.[TELEFON]"],
])("eğik çizgi ya da sıra numarasının ardındaki telefon gizlenir: %j", (metin, beklenen) => {
  expect(numaralariGizle(metin)).toBe(beklenen);
});

test.each(["2020/532 111 22 33", "0,250 100 20 30", "500 000 00 00 TL", "512 300 45 60 72 81"])("eğik çizgili dosya numarası, ondalık sayı, tutar ve tablo satırı telefon değildir: %j", (metin) => {
  expect(numaralariGizle(metin)).toBe(metin);
});
