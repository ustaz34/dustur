// Kararlarda görünen sayıların kapalı listesi (`src/kaynak/karar-sayilari.ts`). Bütün numaralar UYDURMADIR.

import { expect, test } from "vitest";

import { sayilariSuz } from "../../src/kaynak/karar-sayilari";
import { karariSuz } from "../../src/kaynak/karar-suzgeci";
import { spkMetniniSuz } from "../../src/kaynak/spk-bulteni";
import { tihekSuz } from "../../src/kaynak/tihek-karari";

test.each<[string, string]>([
  ["tarih", "08.10.2026 gün, 3/2/2026 tarihli, 08-10-2026 günü, 3 Şubat 2026 tarihinde, 2025 yılında"],
  ["kanun, KHK, yönetmelik", "9871 sayılı […] Kanunu, 987 sayılı KHK, 12345 sayılı Yönetmelik, 9871 ve 9872 sayılı Kanunlar"],
  ["adı gizlenmiş bilinen kanun", "2918 sayılı […] 110. maddesi"],
  ["başka yerde kanun diye anılan numara", "9871 sayılı Kanun uyarınca, anılan 9871 sayılı […]"],
  ["madde, fıkra, bent", "134. maddesi, 34, 134 ve 136/1. maddeleri, Kanunu’nun 158’inci maddesi, md. 344, 9871/110 md, madde 114/1-b"],
  ["esas ve karar numarası", "E:2025/1234, K:2026/907, 2026/115 E., Esas No: 907, 2026/115, 116 ve 117 esas, 907 sayılı karar"],
  ["tutar", "15.000,00 TL, 250 TL, 1.500 lira, 350,75 […], toplam 12.500 […], 100 ila 200 lira"],
  ["oran ve süre", "%100, yüzde 150, 180 gün, 120 ay, 0,75 promil, saat 14:30"],
  ["sıra, daire, mahkeme", "3. Asliye Hukuk Mahkemesi, 11. Dairesi, 101. İcra Mahkemesi"],
  ["paragraf numarası", "115. Dava açılmıştır.\n2-[…] hakkında"],
  ["adında belge sözü geçen kanun", "7201 sayılı Tebligat Kanunu, 9871 sayılı Pasaport Kanunu’nun 5. maddesi, 9872 sayılı Tebligat Kanununun 21. maddesi"],
  ["dava dosyası", "2026/115 sayılı dosya, 2026/115 esas sayılı dava dosyası, dosya no: 2026/115, E:2026/115 sayılı işlem dosyası, K. 2026/907 sayılı işlem"],
  ["satır sonunda bölünen madde", "Kanunun 134.\nmaddesi, 9871 sayılı\nKanun"],
  ["iki haneli sayı", "12 kişi, 5 adet"],
])("görünür: %s", (_ad, metin) => {
  expect(sayilariSuz(metin)).toBe(metin);
});

test.each<[string, string, string]>([
  ["sicil numarası", "sicil numarası 12345 olan", "sicil numarası […] olan"],
  ["kısa sicil numarası", "sicil no: 57 ve baro sicil 8", "sicil no: […] ve baro sicil […]"],
  ["önde duran sicil numarası", "57 sicil numaralı, 12345 baro sicil no’lu", "[…] sicil numaralı, […] baro sicil no’lu"],
  ["yıla ya da kanuna benzeyen sicil", "sicil no 1987, sicil no: 2918 sayılı, sicil 12.345", "sicil no […], sicil no: […] sayılı, sicil […]"],
  ["büro, üye, tebligat", "büro no: 45, üye numarası 678, tebligat no: 9", "büro no: […], üye numarası […], tebligat no: […]"],
  ["tutanak ve seri", "seri […] 45 sıra, tutanak no: 15, 123456 numaralı tutanak", "seri […] sıra, tutanak no: […], […] numaralı tutanak"],
  ["işlem numarası", "tarih ve 54321 sayılı işlemi ile Kanuna aykırı", "tarih ve […] sayılı işlemi ile Kanuna aykırı"],
  ["yarım plaka", "34 […] 123 plakalı araç, 06 […] 57", "[…] plakalı araç, […]"],
  ["plakadan artan", "[…] 57 plakalı, plakası 34 olan", "[…] plakalı, plakası […] olan"],
  ["maskeye bitişik", "[…]-57 ile […]/8", "[…] ile […]"],
  ["belge sözü sayıdan sonra, ardından Kanun", "54321 sayılı ceza tutanağı ile Kanuna, 987 numaralı makbuz 2918 sayılı Kanun", "[…] sayılı ceza tutanağı ile Kanuna, […] numaralı makbuz 2918 sayılı Kanun"],
  ["çekimli belge sözünün ardından mevzuat", "54321 sayılı işlemin Kanunun 134. maddesine, 54321 sayılı tutanağın Yönetmeliğin 5. maddesine", "[…] sayılı işlemin Kanunun 134. maddesine, […] sayılı tutanağın Yönetmeliğin 5. maddesine"],
  ["yalın belge sözünün ardından mevzuat", "54321 sayılı işlem Kanunun 134. maddesine, 54321 sayılı tebligat Kanunun 134. maddesine", "[…] sayılı işlem Kanunun 134. maddesine, […] sayılı tebligat Kanunun 134. maddesine"],
  ["yıl/sıra yazılmış belge", "2026/115 sayılı tutanak, 2026/115 numaralı işlem", "[…] sayılı tutanak, […] numaralı işlem"],
  ["bilinen kanunla aynı numaralı belge", "2918 sayılı işlemi, 2918 sayılı Kanun", "[…] sayılı işlemi, 2918 sayılı Kanun"],
  ["tarihe benzeyen sicil", "sicil no: 12.34.5678, sicil 08.10.2026, 45.13.2026", "sicil no: […], sicil […], […]"],
  ["tebliğ edilen", "98765 sayılı ve tebliğ edilen, 9876 numaralı tebliğ tarihli", "[…] sayılı ve tebliğ edilen, […] numaralı tebliğ tarihli"],
  ["zincir cümleyi ve satırı geçmez", "toplam 7654. 134. maddesi, 7654\n134. maddesi, 7654 134. maddesi", "toplam […]. 134. maddesi, […]\n134. maddesi, […] 134. maddesi"],
  ["zincirde uzun sayı", "543 ve 54321 ve 134. maddesi", "[…] ve […] ve 134. maddesi"],
  ["cümle başına düşen söz", "bildirilmiştir 54321. Karar, maddesi. 54321 ile", "bildirilmiştir […]. Karar, maddesi. […] ile"],
  ["bağlamsız uzun sayı", "toplam 350 metre, 7654321", "toplam […] metre, […]"],
])("gizlenir: %s", (_ad, metin, beklenen) => {
  expect(sayilariSuz(metin)).toBe(beklenen);
  expect(sayilariSuz(beklenen)).toBe(beklenen);
});

test("uzun ve düşmanca metin çabuk biter", () => {
  for (const s of ["12, ", "123 ve ", "sicil 1 ", "[…] 12 ", "9871 sayılı ", "1/2/"]) {
    const basla = performance.now();
    sayilariSuz(s.repeat(Math.ceil(100_000 / s.length)));
    expect(performance.now() - basla, s).toBeLessThan(5_000);
  }
});

test("belgenin kendi yazdığı maske dizisi süreyi katlamaz", () => {
  // Birleştirme kalıbının iki boşluğu çakışırsa her tekrar süreyi ikiye katlar: 27 tekrar saniyeler, birkaç tekrar fazlası saatler sürer.
  for (const ayrac of [" ", "  ", " - ", ". ", ""]) {
    const metin = `[…]${ayrac}`.repeat(27) + "son";
    const basla = performance.now();
    expect(sayilariSuz(metin)).toBe(metin);
    expect(performance.now() - basla, JSON.stringify(ayrac)).toBeLessThan(1_000);
  }
  // Uzun dizide de: her maskeden yeniden başlayan arama süreyi karesiyle büyütüyordu (160 bin karakter 6,8 sn).
  for (const ayrac of [" ", ". ", "-", ""]) {
    const metin = `[…]${ayrac}`.repeat(40_000) + "son";
    const basla = performance.now();
    expect(sayilariSuz(metin)).toBe(metin);
    expect(performance.now() - basla, JSON.stringify(ayrac)).toBeLessThan(1_000);
  }
});

/** Gizlenen her sayı komşusunu da gizletir. Yineleme başına bir sayı ilerleyen süzgeçte süre sayıların karesiyle büyüyordu: 8 bin karakter 16 sn. */
const ZINCIRLER: readonly (readonly [string, (n: number) => string, string])[] = [
  ["soldan sağa yıllar", (n) => "[…]" + "-2024".repeat(n) + " son", "[…] son"],
  ["sağdan sola yıllar", (n) => "ilk " + "2024-".repeat(n) + "[…]", "ilk […]"],
  ["iki yandan kısa sayılar", (n) => "[…]" + "-5".repeat(n) + "-[…]", "[…]"],
  ["plaka sözünden sağa", (n) => "plaka 34" + " - […] 34".repeat(n) + " son", "plaka […] son"],
  ["sicil sözüne doğru sola", (n) => "ilk 34 " + "[…] - 34 ".repeat(n) + "sicil", "ilk […] sicil"],
  ["zincirin ortasında tarih", (n) => "[…]" + "-2024".repeat(n) + "-12-05-2020 son", "[…]-12-05-2020 son"],
  ["ardında söz olan zincirler", (n) => `${"a […]" + "-5".repeat(100)} gün `.repeat(Math.ceil(n / 100)), ""],
];
/** [karakter, ms]. Yüksüz ölçüm bunların dörtte birinden azdır; karesel sürüm 8 bin karakterde 13 sn, 16 binde 50 sn'yi geçiyordu. Sınır yüklü ya da yavaş makineye (CI) pay bırakır. */
const SURE_SINIRI = [[4_000, 2_500], [16_000, 6_000], [160_000, 20_000]] as const;
test.each(ZINCIRLER)("sayı zinciri bütünüyle gizlenir, süre boyla orantılı kalır: %s", (_ad, kur, beklenen) => {
  for (const n of [1, 7, 60]) if (beklenen !== "") expect(sayilariSuz(kur(n))).toBe(beklenen);
  for (const [boy, sinir] of SURE_SINIRI) {
    if (beklenen === "" && boy > 16_000) continue; // sözün yakınındaki her sayıda bütün kalıplar denenir: 160 bin karakter 6 sn
    const metin = kur(Math.ceil(boy / (kur(200).length / 200)));
    const basla = performance.now();
    const cikan = sayilariSuz(metin);
    expect(performance.now() - basla, String(boy)).toBeLessThan(sinir);
    if (beklenen !== "") expect(cikan).toBe(beklenen);
  }
});

test.each<[string, (metin: string) => string, string, string]>([
  ["karar", karariSuz, "Uydurmasoy", "-2024"],
  ["SPK bülteni", spkMetniniSuz, "Uydurmasoy", "-2024"],
  ["TİHEK kararı", tihekSuz, "", "plaka 34 - hasta "],
])("bütün süzgeçte de sayı zinciri süreyi katlamaz: %s", (_ad, suz, bas, parca) => {
  for (const [boy, sinir] of SURE_SINIRI) {
    const basla = performance.now();
    const cikan = suz(bas + parca.repeat(Math.ceil(boy / parca.length)));
    expect(performance.now() - basla, String(boy)).toBeLessThan(sinir);
    expect(cikan).not.toMatch(/[0-9]/);
  }
});

test("maskeyle yan yana gelen tanınmayan sayı tek maskede birleşir, tanınan sayı ve yalnız maske dizisi değişmez", () => {
  expect(sayilariSuz("[…] […] 98765 […] sayılı")).toBe("[…] sayılı");
  expect(sayilariSuz("98765 98764 metre")).toBe("[…] metre");
  expect(sayilariSuz("[…]. […] 2026 yılı")).toBe("[…]. […] 2026 yılı");
  expect(sayilariSuz("[…], 98765")).toBe("[…], […]");
});
