// Madde izi (süre hesabı, Görev 5): adresten arşiv anahtarına, arşiv parçalarından madde metnine ve parmak izine giden saf işlevler.
//
// Kanun metinleri gerçektir (kamusal metin, kısaltılmıştır). 7201 m.7/a yerel tohumda m.7'nin satırına gömülüdür; arşive yazılırken `parcala` onu kenar başlığıyla birlikte ayrı parça yapar.

import { describe, expect, test } from "vitest";

import { parcala } from "../../src/arsiv/parcala";
import { izTutuyor, maddeAdi, maddeAnahtari, maddeIzi, maddeMetni } from "../../src/hesap/madde-izi";

const TEBLIGAT = [
  "Uçak, telgraf ve diğer vasıtalarla tebligat ve ücretleri:",
  "Madde 7 – Tebligat uçakla veya postada kullanılan diğer seri veya hususi vasıtalarla veya muhtelif işaretli telgraflarla da yaptırılabilir.",
  "Elektronik tebligat:",
  "Madde 7/a - (Ek : 11/1/2011-6099/2 md.) (Değişik:28/2/2018-7101/48 md.)",
  "Aşağıda belirtilen gerçek ve tüzel kişilere tebligatın elektronik yolla yapılması zorunludur.",
  "Elektronik yolla tebligat, muhatabın elektronik adresine ulaştığı tarihi izleyen beşinci günün sonunda yapılmış sayılır.",
  "",
  "Tebliğ evrakının nüshaları ve makbuz verilmesi:",
  "Madde 8 – Tebliğ olunacak her nevi evrak, lüzumu kadar nüshadan terekküp eder.",
].join("\n");

const parcalari = (metin: string, madde: string) => parcala(metin, "mevzuat").parcalar.filter((p) => p.madde_no === madde);

describe("maddeAnahtari", () => {
  test("anahtar_bicimleri", () => {
    expect(maddeAnahtari("tr://kanun/6100/m13/f2")).toEqual({ belge: "tr://kanun/6100", madde: "13" });
    expect(maddeAnahtari("tr://kanun/5326/m3/f1/b-a")).toEqual({ belge: "tr://kanun/5326", madde: "3" });
    expect(maddeAnahtari("tr://kanun/4854/ek-m1")).toEqual({ belge: "tr://kanun/4854", madde: "ek_1" });
    expect(maddeAnahtari("tr://kanun/6698/gecici-m3/f2")).toEqual({ belge: "tr://kanun/6698", madde: "gecici_3" });
    expect(maddeAnahtari("tr://kanun/7201/m7-a")).toEqual({ belge: "tr://kanun/7201", madde: "7_a" });
    expect(maddeAnahtari("tr://kanun/213/mukerrer-m20-b")).toEqual({ belge: "tr://kanun/213", madde: "mukerrer_20_b" });
    expect(maddeAnahtari("tr://kanun/657/ek-gecici-m5")).toEqual({ belge: "tr://kanun/657", madde: "ek_gecici_5" });
    // Maddesiz adres, numarasından arşiv kimliği türetilemeyen tür ve bozuk adres
    for (const adres of ["tr://kanun/6100", "tr://yonetmelik/46293/m3", "tr://khk/375/m2", "tr://kanun/6100/M13", "6100 m.13"]) expect(maddeAnahtari(adres), adres).toBeNull();
  });

  test("anahtar, parçalayıcının yazdığı madde numarasıdır", () => {
    const metin = ["MADDE 1 – Bir.", "Madde 7/a - (Ek: 1/1/2011-6099/2 md.) İki.", "EK MADDE 1 – Üç.", "GEÇİCİ MADDE 3 – Dört.", "MÜKERRER MADDE 20/B – Beş."].join("\n");
    const adresler = ["m1", "m7-a", "ek-m1", "gecici-m3", "mukerrer-m20-b"].map((m) => maddeAnahtari(`tr://kanun/7201/${m}`)?.madde);
    expect(parcala(metin, "mevzuat").parcalar.map((p) => p.madde_no)).toEqual(adresler);
  });
});

test("maddeAdi: fıkra ve bent atılır, önek ve harf kanundaki gibi yazılır", () => {
  expect(["m8/f2", "m7-a/f4", "ek-m1", "gecici-m3/f2", "mukerrer-m20-b"].map((m) => maddeAdi(`tr://kanun/2577/${m}`))).toEqual(["2577 m.8", "2577 m.7/A", "2577 ek m.1", "2577 geçici m.3", "2577 mükerrer m.20/B"]);
  expect(maddeAdi("tr://yonetmelik/46293/m3")).toBe("tr://yonetmelik/46293/m3");
});

describe("maddeMetni ve maddeIzi", () => {
  test("uyum kurallarının parmak iziyle aynıdır (6698 m.8, kurallar.json)", async () => {
    const metin = [
      "Kişisel verilerin aktarılması",
      "MADDE 8- (1) Kişisel veriler, ilgili kişinin açık rızası olmaksızın aktarılamaz.",
      "(2) Kişisel veriler;",
      "a) 5 inci maddenin ikinci fıkrasında,",
      "b) Yeterli önlemler alınmak kaydıyla, 6 ncı maddenin üçüncü fıkrasında,",
      "belirtilen şartlardan birinin bulunması hâlinde, ilgili kişinin açık rızası aranmaksızın aktarılabilir.",
      "(3) Kişisel verilerin aktarılmasına ilişkin diğer kanunlarda yer alan hükümler saklıdır.",
    ].join("\n");
    expect(await maddeIzi(maddeMetni(parcalari(metin, "8"))!)).toBe("2b279233a928ef23c4591169a6d203ed6f9dbe398bb3bf679d368c15165d72ec");
  });

  test("kenar_basligi_ize_girmez", async () => {
    const madde = "Madde 62 – İtiraz etmek istiyen borçlu, itirazını, ödeme emrinin tebliği tarihinden itibaren yedi gün içinde bildirmeye mecburdur.";
    const baslikli = maddeMetni([{ sira: 69, ham: `İTİRAZ\n1 – Süresi ve şekli:\n${madde}` }]);
    expect(baslikli).toBe(madde);
    expect(await maddeIzi(baslikli!)).toBe(await maddeIzi(maddeMetni([{ sira: 0, ham: madde }])!));
    // Boşluk ve satır sonu ize girmez, sözcük girer.
    expect(await maddeIzi(madde.replace("borçlu, ", "borçlu,\n  "))).toBe(await maddeIzi(madde));
    expect(await maddeIzi(madde.replace("yedi", "sekiz"))).not.toBe(await maddeIzi(madde));
  });

  test("cok_parcali_madde_sirayla_birlesir", async () => {
    const madde = `MADDE 77 – ${Array.from({ length: 900 }, (_, i) => `Bent ${i} uyarınca idari para cezası verilir.`).join("\n")}`;
    const parcalar = parcalari(`Ceza hükümleri\n${madde}\nMADDE 78 – Son.`, "77");
    expect(parcalar.length).toBeGreaterThan(2);
    const metin = maddeMetni(parcalar.toReversed());
    expect(metin!.startsWith("MADDE 77 – Bent 0 ")).toBe(true);
    expect(await maddeIzi(metin!)).toBe(await maddeIzi(madde));
  });

  test("madde_satiri_yoksa_null", () => {
    expect(maddeMetni([])).toBeNull();
    expect(maddeMetni([{ sira: 4, ham: "(1) SAYILI CETVEL\nKadro unvanı" }])).toBeNull();
    // Gövdede geçen «Madde 5 uyarınca» başlık değildir: ilk parçası eksik madde, metni varmış gibi okunmaz.
    expect(maddeMetni([{ sira: 5, ham: "Bu kanunun\nMadde 5 uyarınca verilen süresi saklıdır." }])).toBeNull();
  });

  test("bolum_basligi_ize_girmez", async () => {
    // Kaynak bölüm satırını ve bölümün adını ayrı satırlarda yazar, ikisi de önceki maddenin parçasında kalır (canlı 7201, 24 Aralık 2026). Tohumda bu satırlar yoktur ya da sonraki maddenin başlığına yapışıktır.
    const canli = TEBLIGAT.replace("yapılmış sayılır.\n", "yapılmış sayılır.\nİKİNCİ FASIL\nTebligat Esasları\n");
    expect(parcalari(canli, "7_a").at(-1)!.ham).toMatch(/\nİKİNCİ FASIL\nTebligat Esasları$/u);
    expect(maddeMetni(parcalari(canli, "7_a"))).toBe(maddeMetni(parcalari(TEBLIGAT, "7_a")));

    const madde = "MADDE 9- (5) Standart sözleşme, imzalanmasından itibaren beş iş günü içinde Kuruma bildirilir.";
    for (const kuyruk of [
      ...["FASIL", "BÖLÜM", "KISIM", "KİTAP", "BAP", "AYIRIM", "AYRIM"].map((soz) => `ÜÇÜNCÜ ${soz}\nHaklar ve Yükümlülükler`),
      "ALTINCI BÖLÜM",
      "ON BİRİNCİ BÖLÜM[75]\n\nCeza Hükümleri[76]",
      "BEŞİNCİ KISIM\n(Değişik kısım başlığı: 20/6/2001-4684/10 md.)",
      "ÜÇÜNCÜ BÖLÜM\n(…)[42]", // adı kaldırılmış bölüm (4688 m.34'ün altı)
      ...["BÖLÜM : 2", "FASIL: 3", "KISIM - II", "KISIM II", "BÖLÜM : IV[6]"], // numaralı bölüm satırı (657, 406, 6245, 5442)
      "KISIM II\nSeyahat ve Vazifenin Mahiyetine Göre Verilecek Harcırah",
      "İKİNCİ KİTAP\nÖzel Hükümler\nBİRİNCİ KISIM\nUluslararası Suçlar\nBİRİNCİ BÖLÜM\nSoykırım ve İnsanlığa Karşı Suçlar",
    ])
      expect(maddeMetni([{ sira: 0, ham: `${madde}\n${kuyruk}` }]), kuyruk).toBe(madde);
    // Maddenin kendisi değişince iz yine değişir.
    expect(await maddeIzi(maddeMetni([{ sira: 0, ham: `${madde.replace("beş", "on")}\nÜÇÜNCÜ BÖLÜM\nHaklar` }])!)).not.toBe(await maddeIzi(madde));
  });

  test("bolum_sozu_gecen_metin_kesilmez", () => {
    const cetvel = Array.from({ length: 9 }, (_, i) => `Kadro unvanı ${"ABCDEFGHI"[i]}`).join("\n");
    for (const kuyruk of [
      "(2) Bu Kanunun birinci bölümünde yazılı süreler kesindir.",
      "İKİNCİ BÖLÜM hükümleri saklıdır.",
      "(2) BİRİNCİ BÖLÜMDE YAZILI SÜRELER KESİNDİR.",
      "BİRİNCİ BÖLÜM HÜKÜMLERİ SAKLIDIR",
      "BÖLÜM : 2 hükümleri saklıdır",
      "BÖLÜM",
      "KISIM : 2\nHarcın tutarı\n1.250,00",
      "Birinci bölüm\nGenel hükümler", // yalnız büyük harfli satır bölüm satırıdır
      "BİRİNCİ BÖLÜM\nHarcın tutarı\n1.250,00", // cetvel: ardındaki satırlar başlık değil
      "BİRİNCİ BÖLÜM\nGenel hükümler\nBu bölümdeki süreler tebliğden başlar.", // ardında hüküm var
      "BİRİNCİ BÖLÜM\n(2) Süre yedi gündür (Ek: 1/1/2020-7000/1 md.)", // ardında fıkra var
      `BİRİNCİ BÖLÜM\n${cetvel}`, // satırları başlığa benzeyen uzun cetvel
    ]) {
      const metin = `MADDE 5 – (1) Süreler aşağıdadır.\n${kuyruk}`;
      expect(maddeMetni([{ sira: 0, ham: metin }]), kuyruk).toBe(metin);
    }
  });

  test("bölüm satırı sondan en çok sekizinci dolu satırdaysa atılır", () => {
    const [madde, basliklar] = ["MADDE 5 – (1) Süre yedi gündür.", ["Bir", "İki", "Üç", "Dört", "Beş", "Altı", "Yedi", "Sekiz"]];
    const metin = (n: number) => `${madde}\nBİRİNCİ BÖLÜM\n\n${basliklar.slice(0, n).join("\n\n")}`;
    expect(maddeMetni([{ sira: 0, ham: metin(7) }])).toBe(madde);
    expect(maddeMetni([{ sira: 0, ham: metin(8) }])).toBe(metin(8));
  });

  test("gömülü harfli madde ayrı parçadır: 7/a'nın değişmesi yalnız onun izini değiştirir", async () => {
    const yeni = TEBLIGAT.replace("beşinci günün", "yedinci günün");
    const izi = (metin: string, madde: string) => maddeIzi(maddeMetni(parcalari(metin, madde))!);
    expect(maddeMetni(parcalari(TEBLIGAT, "7_a"))).toMatch(/^Madde 7\/a - \(Ek : [^]*yapılmış sayılır\.$/u);
    expect(maddeMetni(parcalari(TEBLIGAT, "7"))).not.toContain("Elektronik");
    expect(await izi(yeni, "7_a")).not.toBe(await izi(TEBLIGAT, "7_a"));
    expect(await izi(yeni, "7")).toBe(await izi(TEBLIGAT, "7"));
  });
});

describe("izTutuyor", () => {
  /** 2577 m.45'in biçimi: dipnot imi cümleye bitişik ya da boşlukla ayrı durur. */
  const metin = (a: number, b: number, sure = "otuz gün") => `Madde 45 – 1. İstinaf süresi ${sure}dür; kesin kararlara karşı başvurulamaz. [${a}]\n2. İstinaf, temyizin şekline tabidir.[${b}]`;

  test("dipnot_kaymasi_degisiklik_degildir", async () => {
    const iz = await maddeIzi(metin(31, 32));
    for (const k of [0, 1, -1, 10, -10]) expect(await izTutuyor(metin(31 + k, 32 + k), iz), String(k)).toBe(true);
    // Kayma yalnız bütün imlerde aynı miktarda ve sınırın içindeyse kaymadır; eklenen ya da kalkan dipnot değişikliktir.
    for (const baska of [metin(42, 43), metin(20, 21), metin(31, 33), metin(32, 32), metin(31, 32).replace(".[32]", "."), `${metin(32, 33)}[34]`]) expect(await izTutuyor(baska, iz), baska.slice(-60)).toBe(false);
  });

  test("dipnot_kaymasi_gercek_degisikligi_ortmez", async () => {
    const iz = await maddeIzi(metin(31, 32));
    for (const k of [0, 1, 5]) expect(await izTutuyor(metin(31 + k, 32 + k, "on beş gün"), iz), String(k)).toBe(false);
    const dipnotsuz = "Madde 7 – Süre 60 gündür.";
    expect(await izTutuyor(dipnotsuz, await maddeIzi(dipnotsuz))).toBe(true);
    expect(await izTutuyor(dipnotsuz.replace("60", "61"), await maddeIzi(dipnotsuz))).toBe(false);
  });

  test("koseli_ayractaki_gercek_sayi_dipnot_sayilmaz", async () => {
    const gercek = (gun: number, im: number) => `Madde 7 – Süre [${gun}] gündür.[${im}]`;
    const iz = await maddeIzi(gercek(15, 3));
    expect(await izTutuyor(gercek(15, 4), iz)).toBe(true); // dipnot kaydı, sayı aynı
    for (const baska of [gercek(20, 3), gercek(16, 4), gercek(14, 2)]) expect(await izTutuyor(baska, iz), baska).toBe(false); // sayı değişti: dipnotla aynı miktarda bile olsa
    expect(await izTutuyor("Madde 7 – Süre [20] gündür.", await maddeIzi("Madde 7 – Süre [15] gündür."))).toBe(false);
  });

  test("kayma birden küçük dipnot numarası üretmez", async () => {
    // [1] ve [5], üç geri kaydırılsa [-2] ve [2] olur; eksi iz hesabında düşer ve «2, 2» ile karışırdı.
    expect(await izTutuyor("Madde 7 – Bir.[1] İki.[5]", await maddeIzi("Madde 7 – Bir.[2] İki.[2]"))).toBe(false);
  });

  test("kaldirilan_sayinin_yerindeki_dipnot_o_sayi_sayilmaz", async () => {
    // Mevzuat metni kaldırılan ibarenin yerine `(…)[n]` yazar; `(…)` izde düşer, geriye çıplak numara kalır.
    for (const [eski, yeni] of [
      ["Dava 15 gün içinde açılır.", "Dava (…)[18] gün içinde açılır."],
      ["En geç 2 ayda bir yapılır.", "En geç (…)[5] ayda bir yapılır."],
      ["Cezanın 2 katı uygulanır.", "Cezanın (...)[5] katı uygulanır."],
      ["Kanunun 13, 20 ve 21 inci maddeleri", "Kanunun (…)[8], 20 ve 21 inci maddeleri"],
      ["Kanunun 13, 20 ve 21 inci maddeleri", "Kanunun (…),[8] 20 ve 21 inci maddeleri"],
      ["Cezanın %25 oranında", "Cezanın %(…)[30] oranında"],
      ["Üyelerden 5 kişi", "Üyelerden ( … ) [3] kişi"],
      ["Üyelerden 3, 9 kişi", "Üyelerden (…)[3] [7] kişi"],
      ["En geç 15 gün içinde açılır.", "En geç[18] (…) gün içinde açılır."],
      ["Cezanın 2 katı uygulanır.", "Cezanın[5]( ... ) katı uygulanır."],
      ["Üyelerden 5, 12 kişi", "Üyelerden[8], [12] (…) kişi"],
    ] as const) expect(await izTutuyor(yeni, await maddeIzi(eski)), yeni).toBe(false);
    // Bedeli: böyle bir im yalnız kaymış olsa da «değişti» denir; kaldırılan sayıdan ayırt edilemez.
    expect(await izTutuyor("Dava (…)[19] gün içinde açılır.", await maddeIzi("Dava (…)[18] gün içinde açılır."))).toBe(false);
  });

  test("yerinde_sayi_durabilecek_ayrac_dipnot_sayilmaz", async () => {
    const ekli = ["gün", "günü", "günlük", "iş günü", "işgünü", "hafta", "haftalık", "ay", "ayda", "aylık", "yıl", "yıllık", "sene", "senelik", "saat", "saatinde", "dakika", "dakikalık"].map((b) => (n: number) => `Süre: [${n}] ${b} uygulanır.`);
    for (const f of [...ekli, (n: number) => `Kurul [${n}] üyeden oluşur.`, (n: number) => `(En çok) [${n}] gün`, (n: number) => `Süre onbeş ([${n}]) gündür.`, (n: number) => `Oran %[${n}] olur.`]) {
      expect(await izTutuyor(f(20), await maddeIzi(f(15))), f(20)).toBe(false);
      expect(await izTutuyor(f(15), await maddeIzi(f(15))), f(15)).toBe(true);
    }
  });

  test("sure_maddelerinin_dipnotlari_kayinca_ayni_kalir", async () => {
    // Süre dayanaklarındaki imlerin gerçek bağlamları (2429 m.2; 2577 m.45, 46, 61; 6100 m.127, 317, 361; 6502 m.48) ve birim gibi başlayan yeni satır.
    const madde = (k: number) => [`günleridir.[${21 + k}] [${22 + k}]`, `başvurulamaz. [${31 + k}]`, `temyiz edilebilir:[${34 + k}][${35 + k}]`, `devam ederler.[${50 + k}]`, `ilişkin olarak;[${53 + k}]`, `birlikte müteselsilen,[${54 + k}]`, `kesilmez.[${55 + k}]`, "Aylık ödeme günlük faiz doğurur."].join("\n");
    const iz = await maddeIzi(madde(0));
    for (const k of [1, -1, 10, -10]) expect(await izTutuyor(madde(k), iz), String(k)).toBe(true);
  });
});
