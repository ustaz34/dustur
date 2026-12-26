// `kenar-basligi.ts`: maddenin kenar başlığı mevzuatın tam metninden tanınır (tur 3, Z1–Z2). Biçimler Bedesten'in tam metinlerindendir; cümleler kısaltıldı.

import { describe, expect, test } from "vitest";

import { baslikOlabilir, baslikliOfset, birlesikBasligiAyir, duzImleriAyracla, kenarBasligi, sonrakiBasliklariAt } from "../../src/araclar/kenar-basligi";
import { maddeDizini, maddeNoYaz } from "../../src/araclar/madde-ayikla";

/** `madde`nin başlığı; `satirlar` bütün metindir. */
function basligi(madde: string, ...satirlar: string[]): string | null {
  const metin = satirlar.join("\n");
  const { basliklar } = maddeDizini(metin);
  const i = basliklar.findIndex((b) => b.onek === "" && maddeNoYaz(b.araliklar[0]!.ilk) === madde);
  expect(i, `madde ${madde} metinde yok`).toBeGreaterThanOrEqual(0);
  return kenarBasligi(metin, basliklar, i);
}

describe("kenarBasligi", () => {
  test.each<[string, string]>([
    ["iki noktayla biten (213 m.4)", "Vergi dairesi:"],
    ["dipnot imli (HMK m.341)", "İstinaf yoluna başvurulabilen kararlar[44]"],
    ["iki nokta ve im (VUK m.232)", "Fatura kullanma mecburiyeti:[61][62]"],
    ["ayraçsız dipnot numarası ve im (TBK m.344)", "II. Belirlenmesi2[3][4]"],
    ["iki noktadan sonra eski numara ve im (FSEK m.47)", "8. Kamuya maletme:25[27]"],
    ["iki noktadan sonra yalnız eski numara", "8. Kamuya maletme:25"],
    ["bent işaretiyle başlayan (İİK m.68/b)", "c) İtirazın geçici olarak kaldırılması:[30]"],
    ["120 karakterden uzun (657 ek geçici m.43)", "1, 2, 3 ve 4 üncü derece görevlere 1/12/1971 tarihinden sonra atananların bu görevlerde evvelce geçen sürelerinin değerlendirilmesi:"],
  ])("tek başına kesin: %s", (_ad, baslik) => {
    expect(basligi("9", "MADDE 8- (1) Sekiz.", baslik, "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.")).toBe(baslik);
  });

  test.each<[string, string]>([
    ["cümle (926)", "Subaylığa geçenlerin rütbe yaş hadleri aşağıda belirtilmiştir:"],
    ["yüklemle biten cümle", "Rütbelere göre yaş hadleri şunlardır:"],
    ["dipnot numaralı cümle", "Rütbelere göre yaş hadleri şunlardır:25"],
    ["künyenin son satırı (4447)", "Yayımlandığı Düstur : Tertip: 5 Cilt: 39"],
    ["saat", "Başvurular en geç 17:30"],
    ["numarasız cümle", "Bu fıkraya göre ödenecek tutar aşağıdaki formüle göre hesaplanır:"],
    ["cümle (şöyle)", "Aylıkların ödenme sırası şöyle belirlenir:"],
    ["büyük harfle başlayan cümle", "Aşağıdaki hâllerde izin verilmez:"],
    ["fıkra (7405 m.19)", "(2) Spor kulüpleri, amaçlarını gerçekleştirmek üzere aşağıdaki işleri yapar:"],
    ["noktalı cümle", "Komisyon kararları kesindir."],
    ["imli cümle (213 m.74)", "İtiraz edilemez.17[44]"],
    ["ayraçsız dipnot numarasıyla biten cümle (298 m.85)", "Oy verme günü propaganda yayını yapılamaz.45"],
    [
      "aynısıyla biten cetvel satırı (657, geçici m.1'in üstü)",
      "b) 8 inci sıranın (d) bendi ile 9 uncu sırada yazılı kadro ve görevlerde fiilen altı ay çalıştıktan sonra bu Kanunun 43 üncü maddesinin ‘B’ bendinin üçüncü paragrafında belirtilen kadro ve görevlere atananlar362",
    ],
    ["bentin sonu", "b) Ruhsat;"],
  ])("maddenin kendi satırı başlık değildir: %s", (_ad, satir) => {
    expect(basligi("9", "Sekizin başlığı", "MADDE 8- (1) Sekiz.", satir, "MADDE 9- (1) Dokuz.", "Onun başlığı", "MADDE 10- (1) On.")).toBeNull();
  });

  // Noktası unutulmuş bent de harfle biter: başlık yazan kanun yakınındaki maddelere de yazar.
  test.each<[string, string[], string | null]>([
    ["bir önceki maddede başlık var", ["Yedinin başlığı", "MADDE 7- (1) Yedi.", "MADDE 8- (1) Sekiz.", "?", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.", "MADDE 11- (1) On bir."], "?"],
    ["iki sonraki maddede başlık var", ["MADDE 8- (1) Sekiz.", "?", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.", "On birin başlığı:", "MADDE 11- (1) On bir."], "?"],
    ["üç sonraki maddede", ["MADDE 8- (1) Sekiz.", "?", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.", "MADDE 11- (1) On bir.", "On ikinin başlığı:", "MADDE 12- (1) On iki."], null],
    ["hiçbir yerde", ["MADDE 8- (1) Sekiz.", "?", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On."], null],
    ["yakında yalnız bölüm adı var", ["İKİNCİ BÖLÜM", "Son Hükümler", "MADDE 8- (1) Sekiz.", "?", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On."], null],
  ])("harfle biten kısa satır ancak yakındaki bir maddenin de başlığı varsa başlıktır: %s", (_ad, satirlar, beklenen) => {
    const satir = "İdari yaptırımlar";
    expect(basligi("9", ...satirlar.map((s) => (s === "?" ? satir : s)))).toBe(beklenen === null ? null : satir);
  });

  test("harfle biten uzun satır cümledir (6458 m.31); `(1)` imi satırın sonu sayılmaz (Cumhurbaşkanı yönetmeliği)", () => {
    const oku = (satir: string): string | null => basligi("9", "Sekizin başlığı", "MADDE 8- (1) Sekiz.", satir, "MADDE 9- (1) Dokuz.", "Onun başlığı", "MADDE 10- (1) On.");
    expect(oku(`ğ) Geçerli ikamet izninin verilmesine esas olan gerekçenin ${"uzunca bir süre ".repeat(5)}değişmesi üzerine yapılacak başvurularda`)).toBeNull();
    expect(oku("Rehberlik alan öğretmeni norm kadrosu(1)(2)")).toBe("Rehberlik alan öğretmeni norm kadrosu(1)(2)");
    const uzun = "Taşıma, işleme, depolama, iletim, madeni yağ üretimi, serbest kullanıcı, ihrakiye teslim şirketi ve ihrakiye bayii"; // 5015 m.6: ölçülenlerin en uzunu, 114 karakter
    expect(oku(uzun)).toBe(uzun);
  });

  test("sonunda ayraçsız dipnot numarası olan satır da başlıktır, o da komşusunda başlık arar (TBK m.343); rakam harfe bitişik olmalıdır", () => {
    const oku = (satir: string, ...onu: string[]): string | null => basligi("9", "MADDE 8- (1) Sekiz.", satir, "MADDE 9- (1) Dokuz.", ...onu, "MADDE 10- (1) On.");
    expect(oku("I. Genel olarak2", "II. Belirlenmesi2[3][4]")).toBe("I. Genel olarak2");
    expect(oku("I. Genel olarak2")).toBeNull();
    for (const satir of ["Kadro sayısı 2", "Yıllık tutar 1.200", "3153"]) expect(oku(satir, "Onun başlığı"), satir).toBeNull();
  });

  test("bölüm satırı ve hemen altındaki ad maddenin başlığı değildir; onların altındaki satır odur", () => {
    const oku = (...ustu: string[]): string | null => basligi("9", "Sekizin başlığı", "MADDE 8- (1) Sekiz.", ...ustu, "MADDE 9- (1) Dokuz.", "Onun başlığı", "MADDE 10- (1) On.");
    expect(oku("İKİNCİ BÖLÜM", "Tahrir Komisyonu")).toBeNull(); // 213 m.77
    expect(oku("İKİNCİ BÖLÜM[13]", "Yapılan Değişiklikler[14]")).toBeNull(); // 5015 m.24
    expect(oku("ÜÇÜNCÜ KISIM")).toBeNull();
    expect(oku("BÖLÜM: 3")).toBeNull();
    expect(oku("ONBİRİNCİ KISIM", "Avukatlık Sözleşmesi[44]", "Avukatlık sözleşmesinin kapsamı[45]")).toBe("Avukatlık sözleşmesinin kapsamı[45]"); // 1136 m.163
  });

  const ustundeki = (...ustu: string[]): string | null => basligi("9", "Sekizin başlığı", "MADDE 8- (1) Sekiz.", ...ustu, "MADDE 9- (1) Dokuz.", "Onun başlığı", "MADDE 10- (1) On.");
  test.each<[string, string[]]>([
    ["Anayasa m.20", ["IV. Özel hayatın gizliliği ve korunması", "A. Özel hayatın gizliliği"]],
    ["TBK m.343", ["E. Kira bedeli", "I. Genel olarak2"]],
    ["TTK m.12", ["B) Tacir", "I - Gerçek kişiler", "1. Genel olarak"]],
    ["TTK m.145", ["4. Birleşme sözleşmesi ve birleşme raporu[26]", "a) Birleşme sözleşmesi", "aa) Birleşme sözleşmesinin yapılması"]],
  ])("üst düzey başlık, altındaki ilk başlıkla birlikte maddenindir: %s", (_ad, satirlar) => {
    expect(ustundeki(...satirlar)).toBe(satirlar.join("\n"));
  });

  test.each<[string, string, string]>([
    ["alttaki düzeyinin ilki değil", "B) Tacir", "2. Küçük ve kısıtlılar"],
    ["alttakinin numarası yok", "B) Tacir", "Genel olarak"],
    ["üsttekinin numarası yok", "Ortak hükümler", "1. Genel olarak"],
    ["üstteki aynı düzeyden", "2. Taşınırlar", "1. Genel olarak"],
    ["üstteki daha alt düzeyden: noktası unutulmuş bent", "c) Diğer belgeler", "1. Genel olarak"],
    ["üstteki cümle", "B) Tacir, ticari işletmeyi işleten kişidir.", "I - Gerçek kişiler"],
    ["üstteki bölüm satırı", "VII. BÖLÜM", "A. Uygulama alanı\n1. Genel olarak"],
  ])("üstteki satır önceki maddede kalır: %s", (_ad, ust, baslik) => {
    expect(ustundeki(ust, ...baslik.split("\n"))).toBe(baslik);
  });

  test("noktası unutulmuş cümle, yakındaki maddelerin başlığı varken de başlık değildir (6197 m.45); `-ebilir` ile biten söz olabilir", () => {
    for (const satir of ["İdarî para cezaları mahallî mülkî amir tarafından verilir", "Malikler müteselsilen sorumludurlar", "Asıl üyenin yerine yedek üye getirilir[5]"]) expect(ustundeki(satir), satir).toBeNull();
    expect(ustundeki("Kimler üye olabilir")).toBe("Kimler üye olabilir");
  });

  test("`SAYILI CETVEL` ya da `SAYILI LİSTE` ile biten satır önceki maddenin cetvelidir, başlık değildir (CBK 4 m.731)", () => {
    for (const satir of ["(III) SAYILI CETVEL", "(I) SAYILI LİSTE", "(I) SAYILI CETVEL[12]"]) expect(ustundeki(satir), satir).toBeNull();
    expect(ustundeki("(I) sayılı cetvelde değişiklik")).toBe("(I) sayılı cetvelde değişiklik");
  });

  test("ilk maddenin başlığı künyenin altındadır; tek satırlık önceki maddenin satırı başlık sayılmaz", () => {
    expect(basligi("1", "SENTETİK KANUN", "Kanun Numarası : 6698", "Amaç", "MADDE 1- (1) Bir.", "Kapsam", "MADDE 2- (1) İki.")).toBe("Amaç");
    expect(basligi("9", "Sekizin başlığı", "MADDE 8- Değiştirilen hükümler yerine işlenmiştir", "MADDE 9- (1) Dokuz.", "Onun başlığı", "MADDE 10- (1) On.")).toBeNull();
  });
});

test("baslikOlabilir: yerinde bırakılan satır için not düşürür", () => {
  expect(["IV. Özel hayatın gizliliği ve korunması", "I – Baro genel kurulu:", "İfade eder", "B. Bağlantılı sözleşme2"].map(baslikOlabilir)).toEqual([true, true, true, true]);
  expect(["Komisyon kararları kesindir.", "(2) İkinci fıkra", "3153", "b) Ruhsat;", "Karar kesindir.2"].map(baslikOlabilir)).toEqual([false, false, false, false, false]);
});

// ÖLÇÜLDÜ: art arda en çok dört bölüm başlığı gelir (TMK m.117 ile m.118 arasında); adlarıyla sekiz satır eder.
test("sonrakiBasliklariAt: bölüm satırı sondan sekizinci satıra kadar aranır, daha yukarıdaki maddenindir", () => {
  const madde = "MADDE 117- (1) Yüz on yedi.\n(2) İkinci fıkra.";
  const dortBaslik = ["İKİNCİ KİTAP", "AİLE HUKUKU", "BİRİNCİ KISIM", "EVLİLİK HUKUKU", "BİRİNCİ BÖLÜM", "EVLENME", "BİRİNCİ AYIRIM", "NİŞANLILIK"].join("\n");
  expect(sonrakiBasliklariAt(`${madde}\n${dortBaslik}`)).toBe(madde);
  const alinti = `${madde}\nBİRİNCİ KISIM${"\nAlıntılanan hüküm."}${"\nBir satır daha.".repeat(7)}`;
  expect(sonrakiBasliklariAt(alinti)).toBe(alinti);
});

test("sonrakiBasliklariAt: imli başlıklar ve bölüm satırından sonrası atılır, ilk satır hiç atılmaz", () => {
  expect(sonrakiBasliklariAt("MADDE 8- (1) Sekiz.\nİKİNCİ BÖLÜM[25]\nİstinaf[44]")).toBe("MADDE 8- (1) Sekiz.");
  for (const satir of ["İKİNCİ FASIL", "FASIL: 2", "FASIL : III", "ÜÇÜNCÜ BAP", "BİRİNCİ BAP\nİflas\nİKİNCİ FASIL[3]"]) {
    expect(sonrakiBasliklariAt(`MADDE 8- (1) Sekiz.\n${satir}\nTebligat Esasları`), satir).toBe("MADDE 8- (1) Sekiz.");
    expect(sonrakiBasliklariAt(`MADDE 8- (1) Sekiz.\n${satir}\nTebligat Esasları`, false), satir).toContain(satir); // nöbetin saklı izleri bu satırlarla alındı
  }
  expect(sonrakiBasliklariAt("MADDE 8- (1) Sekiz.\nFASIL hükümleri saklıdır")).toBe("MADDE 8- (1) Sekiz.\nFASIL hükümleri saklıdır");
  expect(sonrakiBasliklariAt("MADDE 8- Değiştirilen hükümler yerine işlenmiştir[44]")).toBe("MADDE 8- Değiştirilen hükümler yerine işlenmiştir[44]");
  expect(sonrakiBasliklariAt("MADDE 343- Değişiklik yapılamaz.\nII. Belirlenmesi2[3][4]")).toBe("MADDE 343- Değişiklik yapılamaz.");
  expect(sonrakiBasliklariAt("MADDE 74- Birinci fıkra.\nİtiraz edilemez.17[18]")).toBe("MADDE 74- Birinci fıkra.\nİtiraz edilemez.17[18]");
  expect(sonrakiBasliklariAt("MADDE 8- (1) Sekiz.\nKat başına en çok 100 m2")).toBe("MADDE 8- (1) Sekiz.\nKat başına en çok 100 m2"); // imsiz satır burada hiç atılmaz
});

test.each(["İdarî para cezaları mahallî mülkî amir tarafından verilir[9]", "(II) SAYILI LİSTE[12]"])("sonrakiBasliklariAt: sonraki maddenin başlığı sayılmayan imli satır bu maddede kalır, ikisinden birden düşmez: %s", (satir) => {
  const madde = `MADDE 8- (1) Sekiz.\n${satir}`;
  expect(basligi("9", madde, "MADDE 9- (1) Dokuz.")).toBeNull();
  expect(sonrakiBasliklariAt(madde)).toBe(madde);
  expect(sonrakiBasliklariAt(`${madde}\nİstinaf[44]`)).toBe(madde); // altındaki başlık yine atılır
});

test("baslikliOfset_basligin_ilk_satirinin_basidir_baslik_yoksa_madde_satirininki", () => {
  const metin = "KANUN ADI\n\nAmaç\nMADDE 1- a.\n\nB) Tacir\n\n  I - Gerçek kişiler\n1. Genel olarak \n\nMADDE 2- b.\nMADDE 3- c.";
  const { basliklar } = maddeDizini(metin);
  expect(basliklar.map((_b, i) => metin.slice(baslikliOfset(metin, basliklar, i)).split("\n")[0])).toEqual(["Amaç", "B) Tacir", "MADDE 3- c."]);
  expect(baslikliOfset("Amaç\nMADDE 1- a.\nKapsam\nMADDE 2- b.", maddeDizini("Amaç\nMADDE 1- a.\nKapsam\nMADDE 2- b.").basliklar, 0)).toBe(0); // metnin ilk satırı
});

test.each<[string, string[] | null]>([
  ["E. Kira bedeli I. Genel olarak2", ["E. Kira bedeli", "I. Genel olarak2"]],
  ["B) Tacir I - Gerçek kişiler 1. Genel olarak", ["B) Tacir", "I - Gerçek kişiler", "1. Genel olarak"]],
  ["e) Tazminat ödeme borcu aa) Genel olarak", ["e) Tazminat ödeme borcu", "aa) Genel olarak"]], // TTK m.1427
  ["II. Belirlenmesi2[3][4]", ["II. Belirlenmesi2[3][4]"]],
  ["Tek fiil ve çeşitli suç işlenmesi: a) Vergi suçları", ["Tek fiil ve çeşitli suç işlenmesi: a) Vergi suçları"]], // üstü numarasız: kural da üst başlık saymaz (213 m.335)
  ["a) Proje Dairesi b) Araştırma Dairesi", null], // bentler
])("birlesikBasligiAyir: %s", (satir, beklenen) => {
  expect(birlesikBasligiAyir(satir)).toEqual(beklenen);
});

describe("duzImleriAyracla: satır sonuna ayraçsız yazılmış dipnot numarası", () => {
  const ayracla = (kenar: string | null, govde: string, im = (): boolean => true): string => duzImleriAyracla(kenar === null ? govde : `${kenar}\n${govde}`, kenar, im);

  test.each([
    ["harf, ardında imler (TBK m.344)", "II. Belirlenmesi2[3][4]", "II. Belirlenmesi[2][3][4]"],
    ["iki nokta (FSEK m.47)", "8. Kamuya maletme:25[27]", "8. Kamuya maletme:[25][27]"],
    ["iki nokta, imden önce boşluk (197 m.13)", "Bildirme ve sorumluluk:36 [37]", "Bildirme ve sorumluluk:[36] [37]"],
    ["nokta", "Kapsam.3", "Kapsam.[3]"],
    ["üst düzey başlık", "E. Kira bedeli2\nI. Genel olarak3", "E. Kira bedeli[2]\nI. Genel olarak[3]"],
  ])("başlıkta harfe, iki noktaya ya da noktaya bitişik sayı: %s", (_ad, kenar, beklenen) => {
    expect(ayracla(kenar, "MADDE 9- (1) Dokuz.")).toBe(`${beklenen}\nMADDE 9- (1) Dokuz.`);
  });

  test.each([")", "”", '"', "’", "'", "»", "."])("gövdede kapanış işaretine ya da noktaya bitişik sayı: %s", (isaret) => {
    expect(ayracla("Kapsam", `MADDE 9- (1) Dokuz${isaret}13\n(2) On${isaret}14 [15]\n(3) Son.`)).toBe(`Kapsam\nMADDE 9- (1) Dokuz${isaret}[13]\n(2) On${isaret}[14] [15]\n(3) Son.`);
  });

  test.each(["Geçici Madde2", "Seri No:18", "en çok 1.13", "1/1/13", "KHK-12", "%30", "Binde 2,4", "toplam 13", "(1)1234", "(1)0", "(Mülga)13 sayılmaz", "13"])("gövdede olduğu gibi kalır: %s", (satir) => {
    expect(ayracla(null, `MADDE 9- Değerler\n${satir}\nSon satır`)).toBe(`MADDE 9- Değerler\n${satir}\nSon satır`);
  });

  test("biçimi uysa da `im`in tanımadığı sayı olduğu gibi kalır", () => {
    expect(ayracla("Kapsam2", "MADDE 9- (Mülga)13", (no?: string) => no === "13")).toBe("Kapsam2\nMADDE 9- (Mülga)[13]");
  });
});

