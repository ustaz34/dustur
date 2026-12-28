// Mevzuatın kademeli okuması (Tur 6, Şerit G): `extract` maddeyi seçer, `skeleton` içindekiler satırını kurar. Metinler sentetiktir; satır düzeni Bedesten'in tam metnindeki gibidir (başlık `MADDE N` satırının üstünde).

import { describe, expect, test } from "vitest";

import { derinlikUygula, EXTRACT_TAVAN_KARAKTER, SKELETON_TAVAN_TOKEN, type Derinlik, type DerinlikSecenekleri } from "../src/derinlik";
import { EK_BASLIGI } from "../src/mevzuat-derinlik";
import { Belge, Sonuc } from "../src/tipler";

const KUNYE = Sonuc.parse({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: "bedesten_mevzuat:1",
  mevzuat_no: "9999",
  ad: "ÖRNEK KİRA KANUNU",
  tur: "KANUN",
  tertip: "5",
  rg_tarihi: null,
  rg_sayisi: null,
  gerekce_id: null,
  resmi_link: "https://ornek.invalid/9999",
  tr_uri: "tr://kanun/9999",
});

const belge = (metin: string, ek: Record<string, unknown> = {}): Belge => Belge.parse({ kunye: KUNYE, mime: "text/plain", metin, ham_sha256: "a".repeat(64), ham_b64: null, ...ek });
const oku = (metin: string, d: Derinlik, o: DerinlikSecenekleri = {}, ek: Record<string, unknown> = {}) => derinlikUygula(belge(metin, ek), d, o);
const ozut = (metin: string, sorgu: string, ek: Record<string, unknown> = {}) => oku(metin, "extract", { sorgu }, ek);

const dolgu = (n: number): string => "Bu hüküm başka konudadır. ".repeat(Math.ceil(n / 26)).slice(0, n).trimEnd();
const YURUTME = "Yürütme\nMADDE 90- Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";

/** Kira kanunu: aranan konu iki maddede, sözcükleri öbürlerinde de geçiyor. */
const M1 = "Amaç\nMADDE 1- Bu Kanunun amacı kiraya veren ile kiracı arasındaki ilişkiyi düzenlemektir.";
const M2 = "Satış bedeli\nMADDE 2- Satış bedelinin ödenmesinde alıcı, bedelin tamamından sorumludur.";
const M3 = "E. Kira bedeli\nI. Genel olarak\nMADDE 3- Kira sözleşmelerinde kira bedeli dışında bir ödeme yükümlülüğü getirilemez.";
const M4 = "II. Belirlenmesi\nMADDE 4- Tarafların yenilenen kira dönemlerinde uygulanacak kira bedeline ilişkin anlaşmaları geçerlidir. Anlaşma yoksa kira bedelinin tespitini hâkim yapar.";
const M5 = "Hapis hakkı\nMADDE 5- Kiraya veren, kira bedelinin güvencesi olarak taşınırlar üzerinde hapis hakkına sahiptir.";
const KIRA = ["ÖRNEK KİRA KANUNU", "Kanun Numarası : 9999", M1, M2, M3, M4, M5, YURUTME].join("\n");

/** Mülga belgenin düzeni (765): önce değişen maddelerin eski metinleri ve değiştiren kanunun kendi hükmü, sonra kanunun son metni. Artan sıra baştakilerden kurulduğu için son metnin maddeleri «sıra dışı» kalır. */
const SON_M2 = "Madde 2 – İşlendiği zamanın kanununa göre suç sayılmayan fiilden dolayı kimseye ceza verilemez.";
const DERLEME = [
  "Madde 1 – (1/3/1926 tarih ve 765 sayılı Kanunun hükmüdür.) Sarahaten yazılmayan fiile ceza verilemez.",
  "10/6/1949 TARİHLİ VE 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:",
  "Madde 2 – Vergi cezaları dışındaki para cezaları on kat artırılır.",
  "Madde 65 – Suça teşvik eden kimse cezalandırılır.",
  "Madde 66 – Ortaklardan birinin şahsi hâli öbürlerine geçmez.",
  "Madde 67 – Cezayı artıran sebep, fiil işlendiği zaman onu bilen ortaklara da geçer.",
  "BİRİNCİ KİTAP",
  "ESASLAR",
  "Madde 1 – Açıkça suç sayılmayan fiil için kimseye ceza verilmez.",
  SON_M2,
  "Madde 3 – Türkiye'de suç işleyen kimse cezalandırılır.",
].join("\n");
const mulga = (tur: string): Record<string, unknown> => ({ kunye: { ...KUNYE, tur, tr_uri: "tr://mulga/9999" } });

describe("extract: kanunda madde seçilir", () => {
  test("en ilgili madde kenar başlığıyla, baştan ve bütün gelir; sonrakiler ilgi sırasıyla", () => {
    expect(ozut(KIRA, "kira bedelinin tespiti")).toMatchObject({ metin: M4, uyarilar: [] }); // öbürleri yalnız «kira bedeli» taşıyor: tespiti soran için ilgisiz
    const parcalar = ozut(KIRA, "kira bedeli").metin.split("\n\n");
    expect(parcalar.slice(0, 2).sort()).toEqual([M3, M4].sort()); // `E. Kira bedeli` ikisinin de üst başlığı
    expect(parcalar).toContain(M5);
    expect(parcalar).not.toContain(M1); // sorgunun tek sözcüğünü bile taşımıyor
    for (const p of parcalar) expect(p).toMatch(/^(?:.+\n)+MADDE [0-9]+- /); // her parça başlığı ve `MADDE N` satırıyla başlar
  });

  test("kök eşleşir: «feshin», «tazminatlar» yazan fesih ve tazminat maddesini bulur", () => {
    const fesih = "Fesih\nMADDE 2- Taraflar sözleşmeyi feshedebilir; feshi bildiren taraf tazminat ödemez.";
    const metin = [M1, fesih, "Sona erme\nMADDE 3- Sözleşme süre bitince sona erer.", YURUTME].join("\n");
    expect(ozut(metin, "feshin tazminatları").metin).toBe(fesih);
    // son harfi yumuşayan kök: metindeki sözcük kökün kendisiyle başlamaz
    const sorumlu = "Kapsam\nMADDE 2- İşletenin sorumluluğu zararla sınırlıdır.";
    expect(ozut([M1, sorumlu, YURUTME].join("\n"), "sorumluluk").metin).toBe(sorumlu);
  });

  test("kökleyicinin tek harfe indirdiği sözcük de eşleşir: «kaç gündür» sorusu «öğrenildiği günden» yazan maddeyi bulur", () => {
    const usul = "İtiraz\nMADDE 2- Karara itiraz edilebilir; itiraz usulü yönetmelikle belirlenir.";
    const sure = "Süre\nMADDE 3- Bu başvurular ve itiraz, kararın öğrenildiği günden başlayarak yapılır.";
    expect(ozut([M1, usul, sure, YURUTME].join("\n"), "itiraz kaç gündür").metin.split("\n\n")[0]).toBe(sure);
  });

  test("kenar başlığında geçen öne alınır; başlık önceki maddenin sonunda durduğu için ona sayılmaz", () => {
    const [a, b, c] = ["Süreler\nMADDE 2- Teminat, teminat mektubu ve teminat senedi bir ay içinde verilir.", "Teminat\nMADDE 3- Alıcı, satıcıya güvence verir.", "Devir\nMADDE 4- Hak devredilebilir."];
    const s = ozut([M1, a, b, c, YURUTME].join("\n"), "teminat");
    expect(s.metin.split("\n\n")).toEqual([b, a]);
  });

  test("üst başlık yalnız ilk maddesinin üstünde yazar ama altındaki öbür maddelerin de başlığıdır; kardeş, numarasız ya da üstü görülmemiş başlık onu kapatır", () => {
    const ilk = "A. Depozito\nI. Kural\nMADDE 2- Tutar üç aylık bedeli aşamaz.";
    const alt = "II. İadesi\nMADDE 3- Depozito kiracıya verilir.";
    const sira = (...maddeler: string[]): string[] => ozut([M1, ...maddeler, YURUTME].join("\n"), "depozito").metin.split("\n\n");
    for (const kapatan of ["B. Teslim", "Teslim"]) {
      const sonraki = `${kapatan}\nMADDE 4- Depozito teslimde istenir.`;
      expect(sira(ilk, alt, sonraki)).toEqual([alt, ilk, sonraki]);
    }
    const usulsuz = "2. Süre\nMADDE 3- Depozito kiracıya verilir."; // `1.` görülmedi: üstünde ne olduğu bilinmiyor
    expect(sira(ilk, usulsuz)).toEqual([ilk, usulsuz]);
    const yeniBolumde = "1. Süre\nMADDE 3- Depozito kiracıya verilir."; // `A. Depozito / I. Kural` önceki bölümde kaldı
    expect(sira(ilk, `İKİNCİ BÖLÜM\nTeslim\n${yeniBolumde}`)).toEqual([ilk, yeniBolumde]);
  });

  describe("bölümün adı bölümden önceki maddenin değil, bölümün ilk maddesinin üst başlığıdır", () => {
    const onceki = "Ücret\nMADDE 2- Ücret iş bitince ödenir.";
    const ilk = "A. İşgörenin hakları\nMADDE 3- Başkasının hesabına iş gören, onun yararına davranır.";
    const ikinci = "B. Giderler\nMADDE 4- Yapılan giderler geri istenebilir.";
    const bolumlu = (bolum: string, once = onceki): string => [M1, once, bolum, ilk, ikinci, YURUTME].join("\n");

    test.each([
      ["AYIRIM, adı altında (TBK m. 526)", "ALTINCI AYIRIM\nVekâletsiz İşgörme"],
      ["üst üste bölümler: üstteki de sayılır", "İKİNCİ KISIM\nVekâletsiz İşgörme\nBİRİNCİ BÖLÜM\nGenel Hükümler"],
      ["BAP ve FASIL", "ÜÇÜNCÜ BAP\nVekâletsiz İşgörme\nBİRİNCİ FASIL\nUmumi hükümler"],
      ["adı aynı satırda", "BÖLÜM II - VEKÂLETSİZ İŞGÖRME"],
      ["dipnot imli ve notlu", "ALTINCI BÖLÜM[13]\n(Ek:22/7/2020-7251/19 md.)\nVekâletsiz İşgörme[14]"],
    ])("%s", (_ad, bolum) => {
      const s = ozut(bolumlu(bolum), "vekâletsiz işgörme");
      expect([s.madde, s.metin]).toEqual(["3", ilk]); // m. 2 bu sözcükleri taşımaz; m. 4'ün üst başlığı bölümün adı sayılmaz
    });

    test("önceki maddenin cümlesi yoksa (mülga) da bölümün adı ona sayılmaz", () => {
      expect(ozut(bolumlu("ALTINCI AYIRIM\nVekâletsiz İşgörme", "MADDE 2- (Mülga: 5/5/2005-5335/2 md.)"), "vekâletsiz işgörme").madde).toBe("3");
    });

    test("kanunun ilk bölümü ilk maddenindir", () => {
      expect(ozut(["ÖRNEK KANUN", "BİRİNCİ BÖLÜM", "Vekâletsiz İşgörme", ilk, ikinci, YURUTME].join("\n"), "vekâletsiz işgörme").madde).toBe("3");
    });

    test("bölümün adını kendi metninde de taşıyan madde yine öne gelir", () => {
      const tasiyan = "Vekâletsiz işgörme\nMADDE 5- Vekâletsiz işgörme hükümleri ortaklıkta da uygulanır.";
      expect(ozut([M1, onceki, "ALTINCI AYIRIM\nVekâletsiz İşgörme", ilk, ikinci, tasiyan, YURUTME].join("\n"), "vekâletsiz işgörme").metin.split("\n\n")).toEqual([tasiyan, ilk]);
    });
  });

  test("az maddede geçen sözcük daha değerlidir", () => {
    const genel = Array.from({ length: 8 }, (_, i) => `Konu ${"abcdefgh"[i]!.repeat(3)}\nMADDE ${i + 2}- Başvuru süresi, başvuru yeri ve başvuru usulü yönetmelikle belirlenir.`);
    const ozel = "Uzlaştırma\nMADDE 10- Uzlaştırma komisyonu iki kişiden oluşur.";
    expect(ozut([M1, ...genel, ozel, YURUTME].join("\n"), "başvuru uzlaştırma").metin.split("\n\n")[0]).toBe(ozel);
  });

  test("sorgudaki komşu iki sözcüğün art arda geçtiği madde öne gelir", () => {
    const [a, b] = ["Birinci konu\nMADDE 2- Hizmet alan kişi, ayıplı olduğunu bildirdiği maldan ötürü başvurur.", "İkinci konu\nMADDE 3- Hizmet alan kişi, bildirdiği ayıplı maldan ötürü başvurur; başvurunun yeri ve usulü yönetmelikle belirlenir."];
    expect(ozut([M1, a, b, YURUTME].join("\n"), "ayıplı mal").metin.split("\n\n")[0]).toBe(b);
  });

  test("aynı sözcükleri taşıyan iki maddeden kısası öne gelir: konu onda daha yoğundur", () => {
    const [uzun, kisa] = [`Birinci konu\nMADDE 2- Depozito istenir. ${dolgu(600)}`, "İkinci konu\nMADDE 3- Depozito iade edilir."];
    expect(ozut([M1, uzun, kisa, YURUTME].join("\n"), "depozito").metin.split("\n\n")).toEqual([kisa, uzun]);
  });

  test("mevzuatın kendi adındaki sözcük aranan konunun önüne geçmez; sorgu yalnız addan oluşuyorsa aranır", () => {
    const ornek = "Örnek\nMADDE 2- Örnek, kira ve kanun sözlerinin anlamı budur: örnek.";
    const depozito = "Güvence\nMADDE 3- Kiracıdan üç aylık bedeli aşan depozito istenemez.";
    const metin = [M1, ornek, depozito, YURUTME].join("\n");
    expect(ozut(metin, "Örnek Kira Kanunu depozito").metin.split("\n\n")[0]).toBe(depozito);
    expect(ozut(metin, "örnek kira kanunu").metin.split("\n\n")[0]).toBe(ornek);
  });

  test("sığmayan ilgili maddeler tek satırda adıyla sayılır; çıktı 2.100 karakteri aşmaz", () => {
    const uzun = (no: number, baslik: string): string => `${baslik}\nMADDE ${no}- Depozito üç aylık bedeli aşamaz. ${dolgu(1200)}`;
    const [a, b, c] = ["II. Depozito2[3][4]\nMADDE 2- Depozito, depozito hesabında tutulur.", uzun(3, "B) Güvence:"), uzun(4, "")];
    const metin = [M1, a, b, c.trimStart(), uzun(5, "A. İade\nI. Süre"), "GEÇİCİ MADDE 1- Eski depozito iade edilir. " + dolgu(1500), YURUTME].join("\n");
    const s = ozut(metin, "depozito");
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    const satirlar = s.metin.split("\n");
    expect(satirlar.slice(0, 2).join("\n")).toBe(a);
    expect(satirlar.at(-1)).toMatch(/^Öbür ilgili maddeler: /);
    expect(satirlar.at(-1)).toContain("m. 5 (İade / Süre)");
    expect(satirlar.at(-1)).toContain("geçici m. 1");
    expect(satirlar.at(-1)).not.toMatch(/m\. 2(?![0-9])/); // metni verilen madde yeniden sayılmaz
    expect(s.uyarilar).toEqual([]);
  });

  test("ikinci maddenin metni, kalanların adına yer bırakmıyorsa o da adıyla sayılır", () => {
    const m = (no: number, baslik: string, uzunluk: number): string => `${baslik}\nMADDE ${no}- Depozito üç aylık bedeli aşamaz. ${dolgu(uzunluk)}`;
    const [a, b, c] = [m(2, "Güvence", 800), m(3, "Teslim", 1100), m(4, "Geri alma", 1150)];
    expect(a.length + 2 + b.length).toBeLessThan(EXTRACT_TAVAN_KARAKTER); // tek başına sığardı
    expect(ozut([M1, a, b, c, YURUTME].join("\n"), "depozito").metin).toBe(`${a}\n\nÖbür ilgili maddeler: m. 3 (Teslim), m. 4 (Geri alma)`);
  });

  test("adlar da bütçeye sığdığı kadar yazılır", () => {
    const ilk = `Depozito\nMADDE 2- Depozito, depozito hesabında tutulur. ${dolgu(1740)}`;
    const obur = Array.from({ length: 8 }, (_, i) => `Kiralananın iadesine ilişkin uzunca kenar başlığı ${"abcdefgh"[i]}\nMADDE ${i + 3}- Depozito üç ayda iade edilir. ${dolgu(400)}`);
    const s = ozut([M1, ilk, ...obur, YURUTME].join("\n"), "depozito");
    expect(s.metin.startsWith(`${ilk}\n\nÖbür ilgili maddeler: m. `)).toBe(true);
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    const yazilan = s.metin.split("\n").at(-1)!.match(/m\. [0-9]+ \(/g)!.length;
    expect(yazilan).toBeGreaterThan(1);
    expect(yazilan).toBeLessThan(obur.length);
    expect(s.notlar).toContain(`özüte sığmayan ${obur.length - yazilan} ilgili madde daha var, adları da yazılmadı: görmek için sorguyu daraltın`);
  });

  test("ne metni ne adı verilen ilgili madde sayılır: en iyi madde yer bırakmadıysa ve ilgili madde ondan çoksa da; hepsi yazıldıysa not yoktur", () => {
    const m = (no: number, uzunluk: number): string => `Depozito ${"abcdefghijklmnoprst"[no]}\nMADDE ${no}- Depozito üç ayda iade edilir. ${dolgu(uzunluk)}`;
    const notu = (n: number): string => `özüte sığmayan ${n} ilgili madde daha var, adları da yazılmadı: görmek için sorguyu daraltın`;
    const dolu = `Depozito\nMADDE 2- Depozito, depozito hesabında tutulur, depozito odur. ${dolgu(2020)}`;
    const s = ozut([M1, dolu, m(3, 1900), m(4, 1900), YURUTME].join("\n"), "depozito");
    expect(s.metin).toBe(dolu); // adlara yer kalmadı
    expect(s.notlar).toContain(notu(2));
    const cok = ozut([M1, ...Array.from({ length: 14 }, (_, i) => m(i + 2, 20)), YURUTME].join("\n"), "depozito");
    const [verilen, adli] = [cok.metin.match(/^MADDE /gmu)!.length, cok.metin.match(/(?:: |, )m\. [0-9]+/gu)?.length ?? 0];
    expect(cok.notlar).toContain(notu(14 - verilen - adli));
    expect(ozut([M1, m(2, 20), m(3, 20), YURUTME].join("\n"), "depozito").notlar.join("\n")).not.toContain("ilgili madde daha");
  });

  test("tek başına sığmayan madde: başlığı ve `MADDE N` satırı durur, sorgunun geçtiği satırlar gelir, atlanan yer «…» ile gösterilir", () => {
    const bent = (n: string, s: string): string => `(${n}) ${s} ${dolgu(700)}`;
    const uzun = ["Yasaklar", `MADDE 2- ${bent("1", "Genel ilke.")}`, bent("2", "İlgisiz fıkra."), bent("3", "Reklam yasağına uymayana ceza verilir."), bent("4", "İlgisiz fıkra."), "(5) Reklam cezası iki kat uygulanır.", "(6) Son fıkra."].join("\n");
    const s = ozut([M1, uzun, YURUTME].join("\n"), "reklam cezası");
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
    const satirlar = s.metin.split("\n");
    expect(satirlar[0]).toBe("Yasaklar");
    expect(satirlar[1]).toMatch(/^MADDE 2- \(1\) Genel ilke\..{50,}…$/);
    expect(satirlar.slice(2).map((x) => x.slice(0, 12))).toEqual(["…", "(3) Reklam y", "…", "(5) Reklam c", "…"]);
  });

  test("tek satırlık uzun madde: eşleşmenin çevresinden pencere, başlık ve maddenin başı yine durur", () => {
    const uzun = `Yasaklar\nMADDE 2- ${dolgu(3000)} Reklam cezası burada. ${dolgu(3000)}`;
    const s = ozut([M1, uzun, YURUTME].join("\n"), "reklam cezası");
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    expect(s.metin).toMatch(/^Yasaklar\nMADDE 2- .{100,}…\n….*Reklam cezası burada\..*…$/);
    expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
    // eşleşme maddenin başındaysa pencere zaten baştan başlar
    const bastan = ozut([M1, `Yasaklar\nMADDE 2- Reklam cezası burada. ${dolgu(5000)}`, YURUTME].join("\n"), "reklam cezası");
    expect(bastan.metin).toMatch(/^Yasaklar\nMADDE 2- Reklam cezası burada\. .{1900,}…$/);
  });

  test("en ilgili satır tek başına da sığmıyorsa pencereyle verilir; önünde ve ardında atlanan fıkralar yine «…» ile gösterilir", () => {
    const satirlar = (...fikralar: string[]): string[] => {
      const s = ozut([M1, "Yasaklar", ...fikralar, YURUTME].join("\n"), "reklam cezası");
      expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
      expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
      return s.metin.split("\n").map((x) => (x.length > 60 ? `${x.slice(0, 25)}~${x.slice(-25)}` : x));
    };
    const [bir, iki, dort] = ["MADDE 2- (1) Genel ilke.", "(2) İlgisiz fıkra.", "(4) Son fıkra."];
    // üçüncü fıkra birincinin hemen altındaymış gibi durmaz
    expect(satirlar(bir, iki, `(3) Reklam cezası burada. ${dolgu(5000)}`, dort)).toEqual(["Yasaklar", bir, "…", expect.stringMatching(/^\(3\) Reklam cezası burada.*…$/)]);
    expect(satirlar(bir, iki, `(3) ${dolgu(5000)} Reklam cezası burada.`, dort)).toEqual(["Yasaklar", bir, expect.stringMatching(/^….*Reklam cezası burada\.$/), "…"]);
    // sözcük sınırı yoksa pencere yerini sonuna dek doldurur: işaretin yeri de o bütçedendir
    expect(satirlar(bir, iki, `(3) Reklam cezası ${"a".repeat(5000)}`, dort)).toHaveLength(4);
    // atlanan yoksa işaret de yok
    expect(satirlar(bir, `(2) Reklam cezası burada. ${dolgu(5000)}`)).toEqual(["Yasaklar", bir, expect.stringMatching(/^\(2\) Reklam cezası burada.*…$/)]);
    // ilk satır ucu ucuna sığıyor: bütün verilir, ardındaki fıkra atlanır
    const ilk = `MADDE 2- (1) Reklam cezası burada. ${dolgu(1960)}`;
    expect(satirlar(ilk, `(2) ${dolgu(200)}`)).toEqual(["Yasaklar", `${ilk.slice(0, 25)}~${ilk.slice(-25)}`, "…"]);
  });

  test("en ilgili maddenin numarası ayrıca döner", () => {
    expect(ozut(KIRA, "kira bedelinin tespiti").madde).toBe("4");
    expect(ozut([M1, "GEÇİCİ MADDE 6- Depozito iade edilir.", YURUTME].join("\n"), "depozito").madde).toBe("geçici 6");
    expect(oku(KIRA, "full").madde).toBeUndefined();
    expect(ozut(KIRA, "kosmonot")).toMatchObject({ uyarilar: ["extract_eslesme_yok"] });
    expect(ozut(KIRA, "kosmonot").madde).toBeUndefined();
  });

  test("seçilen maddenin adını taşıyan başka başlık varsa bildirilir; numarayla istenince o madde açılmayacaksa `belirsiz`", () => {
    const [bir, iki] = ["GEÇİCİ MADDE 1- (Ek: 1/1/2020-85/3 md.) Şoför kadroları iptal edilmiştir.", "GEÇİCİ MADDE 1- (Ek: 1/1/2024-165/9 md.) Göç İdaresi kadroları ihdas edilmiştir."];
    const [once, sonra] = [[M1, bir, iki, YURUTME].join("\n"), [M1, iki, YURUTME, "KANUNA İŞLENEMEYEN HÜKÜMLER", bir].join("\n")];
    expect(ozut(once, "göç idaresi")).toMatchObject({ madde: "geçici 1", metin: expect.stringContaining(iki), ayniAdli: { sayi: 1, belirsiz: true } });
    expect(ozut(sonra, "göç idaresi")).toMatchObject({ madde: "geçici 1", ayniAdli: { sayi: 1, belirsiz: false } }); // kanunun kendi maddesi tek
    expect(ozut([M1, iki, YURUTME].join("\n"), "göç idaresi").ayniAdli).toBeUndefined();
  });

  test("kanunun maddesi olmayan metin seçilmez: yürütme maddesinden sonrası, dipnot tanımları", () => {
    const kuyruk = ["6098 SAYILI KANUNA İŞLENEMEYEN HÜKÜMLER", "GEÇİCİ MADDE 1- Depozito depozito depozito.", "[1] Depozito ibaresi değiştirilmiştir."].join("\n");
    const depozito = "Güvence\nMADDE 3- Üç aylık bedeli aşan depozito istenemez.";
    const metin = [M1, M2, depozito, "Yürürlük\nMADDE 89- Bu Kanun yayımı tarihinde yürürlüğe girer.", YURUTME, kuyruk].join("\n");
    const s = ozut(metin, "depozito");
    expect(s.madde).toBe("3");
    expect(s.metin).toBe(`${depozito}\n\n${EK_BASLIGI}\n6098 SAYILI KANUNA İŞLENEMEYEN HÜKÜMLER\nGEÇİCİ MADDE 1- Depozito depozito depozito.`); // ayrı bölümde; dipnot tanımı ek değildir
  });

  describe("maddelerden sonraki ek (cetvel, tarife, işlenemeyen hüküm)", () => {
    const TABLO = ["(1) SAYILI TABLO", "I. Akitlerle ilgili kâğıtlar", "1. Taahhütnameler", "(Binde 9,48)", "2. Kira mukavelenameleri (Mukavele süresine göre)", "(Binde 1,5)", "(Binde 1,89)", "3. Kefalet senetleri", "(Binde 7,5)"];
    const NISPET = "Nispet\nMADDE 2- Kira üzerinden alınan vergi tablodaki nispete göre hesaplanır.";
    const uzunNispet = `Nispet\nMADDE 2- Kira üzerinden alınan vergi tabloya göredir. ${dolgu(1900)}`;
    const kanun = (madde: string, ek: readonly string[]): string => [M1.replace("kiraya veren ile kiracı", "taraflar"), madde, YURUTME, ...ek].join("\n");
    const dolguSatirlari = (n: number, s: string): string[] => Array.from({ length: n }, (_, i) => `${i + 1}. ${s}`);

    test("ek, sorguyu en ilgili maddeden iyi karşılıyorsa önce gelir; satırın tutarı altındaki satırlardadır", () => {
      const s = ozut(kanun(NISPET, TABLO), "kira mukavelenameleri");
      const [ek, madde] = s.metin.split("\n\n");
      expect(ek!.startsWith(`${EK_BASLIGI}\n`)).toBe(true);
      expect(ek).toContain("2. Kira mukavelenameleri (Mukavele süresine göre)\n(Binde 1,5)\n(Binde 1,89)");
      expect([madde, s.madde, s.ekte]).toEqual([NISPET, "2", undefined]);
    });

    test("madde de aynı ölçüde karşılıyorsa madde önce, ek ardından; ikisine birden yer yoksa ekte de geçtiği bildirilir", () => {
      const sigan = ozut(kanun(NISPET, TABLO), "kira");
      expect(sigan.metin.split("\n\n").map((p) => p.split("\n")[0])).toEqual(["Nispet", EK_BASLIGI]);
      expect(sigan.ekte).toBeUndefined();
      const sigmayan = ozut(kanun(uzunNispet, TABLO), "kira");
      expect([sigmayan.metin, sigmayan.ekte]).toEqual([uzunNispet, true]);
      expect(ozut(kanun(uzunNispet, ["(1) SAYILI TABLO", "1. Taahhütnameler"]), "kira").ekte).toBeUndefined(); // ekte geçmiyor
    });

    test("ek, sorguyu en ilgili maddeden az karşılıyorsa ne verilir ne anılır", () => {
      expect(ozut(kanun(NISPET, TABLO), "kira vergisinin nispeti")).toMatchObject({ metin: NISPET, madde: "2" });
      expect(ozut(kanun(NISPET, TABLO), "kira vergisinin nispeti").ekte).toBeUndefined();
    });

    test("kalan yerde sorgunun daha az sözcüğünü toplayacaksa ek konmaz, anılır", () => {
      const uzak = ["Kira işleri", ...dolguSatirlari(20, "Taahhütnameler"), "Mukavelenameler"]; // iki sözcük arası ekin payına sığar, kalan yere sığmaz
      const madde = (n: number): string => `Nispet\nMADDE 2- Kira mukavelenamelerinden alınan vergi. ${dolgu(n)}`;
      const s = ozut(kanun(madde(1690), uzak), "kira mukavelenameleri");
      expect(EXTRACT_TAVAN_KARAKTER - s.metin.length).toBeGreaterThan(300);
      expect([s.metin, s.ekte]).toEqual([madde(1690), true]);
      expect(ozut(kanun(madde(900), uzak), "kira mukavelenameleri").metin).toBe([madde(900), "", EK_BASLIGI, ...uzak].join("\n")); // yer varken konur
    });

    test("ek verilecek kadar iyi değil ama maddeye yakınsa anılır", () => {
      const madde = "Beyan\nMADDE 2- Kefalet, rehin ve teminat beyan edilir."; // üç sözcüğün ikisi ekte de var
      const s = ozut(kanun(madde, ["(1) SAYILI TABLO", "1. Kefalet ve rehin senetleri", "(Binde 9,48)"]), "kefalet rehin teminat");
      expect([s.metin, s.ekte]).toEqual([madde, true]);
    });

    describe("parçanın hangi cetvelden geldiği", () => {
      const ISTISNA = ["(2) SAYILI TABLO[7]", "(Ek: 30/12/2004-5281/8 md.)", "Damga vergisinden istisna edilen kâğıtlar:", ...dolguSatirlari(60, "Makbuzlar"), "Esnafın kira mukavelenameleri", ...dolguSatirlari(60, "Beyannameler")];
      const TARIFE = ["(1) SAYILI TABLO", "Damga vergisine tâbi kâğıtlar", ...dolguSatirlari(60, "Taahhütnameler")];
      const DEGISIKLIK = ["9999 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN", "YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE", ...dolguSatirlari(60, "Kanun"), "(1) sayılı Tablo", "1/1/2005", ...dolguSatirlari(60, "Kanun"), "Kira mukavelenameleri satırı", "1/1/2006"];
      const ek = (...satirlar: string[][]): string[] => {
        const [parca] = ozut(kanun(uzunNispet, satirlar.flat()), "kira mukavelenameleri").metin.split("\n\n");
        expect(parca!.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER / 3);
        return parca!.split("\n");
      };

      test("cetvelin başlığı ve adı parçanın üstüne yazılır: istisna satırı vergiye tâbi sanılmaz", () => {
        const s = ek(TARIFE, ISTISNA);
        expect(s.slice(0, 5)).toEqual([EK_BASLIGI, ...ISTISNA.slice(0, 3), "…"]);
        expect(s).toContain("Esnafın kira mukavelenameleri");
        expect(s.at(-1)).toBe("…");
      });

      test("parça başlığın kendisinden ya da hemen altından başlıyorsa yinelenmez", () => {
        const kisa = [...ISTISNA.slice(0, 3), "Esnafın kira mukavelenameleri", "Son satır"];
        expect(ek(TARIFE, kisa)).toEqual([EK_BASLIGI, "…", ...kisa]);
      });

      test("numaralı başlığın altındaki numarasız başlık onun adıdır, ayrı cetvel değildir", () => {
        const liste = ["(3) SAYILI LİSTE", "ÖRNEK KURULU", "KADRO LİSTESİ"];
        expect(ek(TARIFE, [...liste, "SINIF", ...dolguSatirlari(60, "Memur"), "Kira mukavelenameleri uzmanı"]).slice(0, 5)).toEqual([EK_BASLIGI, ...liste, "…"]);
      });

      test("satırı bütçeyi aşan (birleşmiş) cetvelde de yazılır", () => {
        const s = ek(TARIFE, [...ISTISNA.slice(0, 3), `${dolgu(3000)} Esnafın kira mukavelenameleri ${dolgu(3000)}`]);
        expect(s).toEqual([EK_BASLIGI, ...ISTISNA.slice(0, 3), expect.stringMatching(/^….*Esnafın kira mukavelenameleri.*…$/)]);
      });

      test("iki cetvele yayılan parçada ikincinin başlığı parçanın içindedir", () => {
        const s = ek([...TARIFE, "Esnafın kira işleri"], ["(2) SAYILI TABLO", "Mukavelenameler", ...dolguSatirlari(60, "Beyannameler")]);
        expect(s.slice(0, 4)).toEqual([EK_BASLIGI, ...TARIFE.slice(0, 2), "…"]);
        expect(s.join("\n")).toContain("Esnafın kira işleri\n(2) SAYILI TABLO\nMukavelenameler");
      });

      test("değişiklik listesi son cetvelin parçası sayılmaz; listede adı geçen cetvel de başlık değildir", () => {
        expect(ek(TARIFE, DEGISIKLIK).slice(0, 4)).toEqual([EK_BASLIGI, ...DEGISIKLIK.slice(0, 2), "…"]);
        const kucukHarfli = ["Değiştirilen Hükümleri Gösterir Tablo:", ...DEGISIKLIK.slice(2)];
        expect(ek(TARIFE, kucukHarfli).slice(0, 3)).toEqual([EK_BASLIGI, kucukHarfli[0], "…"]);
      });

      describe("önceki cetvelin adı, cetvel bittikten sonrasına yazılmaz", () => {
        const ISLENEMEYEN = "1/7/1976 TARİHLİ VE 2000 SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜMLER";
        const GECICI = "Geçici Madde 7 – Esnafın kira mukavelenameleri yenilenir.";

        test("işlenemeyen hükümler kendi başlığıyla gelir; altındaki geçici madde de onundur", () => {
          const s = ek(TARIFE, [ISLENEMEYEN, "Geçici Madde 1 – Eski hüküm.", ...dolguSatirlari(60, "İntibak"), GECICI]);
          expect(s.slice(0, 3)).toEqual([EK_BASLIGI, ISLENEMEYEN, "…"]);
          expect(s).toContain(GECICI);
          expect(ek(TARIFE, [ISLENEMEYEN, "Bu hükümler saklıdır.", ...dolguSatirlari(60, "İntibak"), GECICI]).slice(0, 3)).toEqual([EK_BASLIGI, ISLENEMEYEN, "…"]); // alttaki cümle ad değildir
          const bolunmus = ek(TARIFE, [ISLENEMEYEN.replace(" HÜKÜMLER", ""), "HÜKÜMLER:", ...dolguSatirlari(60, "İntibak"), GECICI]);
          expect(bolunmus.slice(0, 4)).toEqual([EK_BASLIGI, ISLENEMEYEN.replace(" HÜKÜMLER", ""), "HÜKÜMLER:", "…"]);
          const kucukHarfli = "1/7/1976 Tarihli ve 2000 Sayılı Ana Kanuna İşlenemeyen Hükümler";
          expect(ek(TARIFE, [kucukHarfli, ...dolguSatirlari(60, "İntibak"), GECICI]).slice(0, 3)).toEqual([EK_BASLIGI, kucukHarfli, "…"]);
        });

        test("satırlara bölünmüş liste başlığı ilk satırından başlar: üstüne işlenemeyen hükümlerin adı yazılmaz", () => {
          const baslik = ["9999 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN", "MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ", "GÖSTERİR LİSTE"];
          const once = [...TARIFE, ISLENEMEYEN, "Geçici Madde 1 – Eski hüküm."];
          expect(ek(once, [...baslik, ...dolguSatirlari(60, "Kanun numarası"), "Kira mukavelenameleri"]).slice(0, 5)).toEqual([EK_BASLIGI, ...baslik, "…"]);
          expect(ek(once, [...baslik, "Kira mukavelenameleri"])).toEqual([EK_BASLIGI, "…", ...baslik, "Kira mukavelenameleri"]);
          const kucukHarfli = "Çeşitli Mevzuat ile Yapılan Değişiklikler Tablosu";
          expect(ek(once, [kucukHarfli, ...dolguSatirlari(60, "Kanun numarası"), "Kira mukavelenameleri"]).slice(0, 3)).toEqual([EK_BASLIGI, kucukHarfli, "…"]);
        });

        test("başlık metinle aynı satırdaysa yalnız başlık yazılır", () => {
          expect(ek(TARIFE, [`${ISLENEMEYEN} 1- ${dolgu(2000)} Esnafın kira mukavelenameleri ${dolgu(2000)}`])).toEqual([EK_BASLIGI, ISLENEMEYEN, expect.stringMatching(/^….*Esnafın kira mukavelenameleri.*…$/)]);
        });

        test("cetvelden sonraki madde satırı cetveli kapatır, parça yukarı doğru ona taşmaz", () => {
          expect(ek(TARIFE, [GECICI])).toEqual([EK_BASLIGI, "…", GECICI]);
          expect(ek(["(1) SAYILI TABLO", "Geçici Madde 6 – Eski hüküm.", "KADRO LİSTESİ", ...dolguSatirlari(60, "Memur kadroları")], ["Kira mukavelenameleri uzmanı"]).slice(0, 3)).toEqual([EK_BASLIGI, "KADRO LİSTESİ", "…"]);
          const s = ek(TARIFE, [GECICI.replace("Esnafın kira mukavelenameleri", "Beyannameler"), ...dolguSatirlari(60, "Fıkra"), "Esnafın kira mukavelenameleri"]);
          expect(s[1]).toBe("…");
          expect(s.join("\n")).not.toContain("SAYILI TABLO");
        });

        test("hücrede anılan madde cetveli kapatmaz", () => {
          const s = ek([...TARIFE, "Madde 5", "Geçici Madde 3", "94 üncü madde uyarınca verilenler", ...dolguSatirlari(60, "Beyannameler"), "Esnafın kira mukavelenameleri"]);
          expect(s.slice(0, 4)).toEqual([EK_BASLIGI, ...TARIFE.slice(0, 2), "…"]);
        });

        test("başlığın satırındaki değişiklik notu onu tanınmaz kılmaz", () => {
          const uc = "III SAYILI EK GÖSTERGE CETVELİ (Ek: 9/4/1990 – KHK – 418/17 md.)";
          const dort = "EK – IV/A Sayılı Cetvel (Değişik: 12/2/1982 – 2596/1 md.; İptal: Anayasa Mahkemesinin 5/2/1992 tarihli Kararı ile)[169]";
          const satirlar = (baslik: string): string[] => ek([uc, ...dolguSatirlari(60, "Albay")], [baslik, ...dolguSatirlari(60, "Binbaşı"), "Kira mukavelenameleri uzmanı"]);
          expect(satirlar(dort).slice(0, 3)).toEqual([EK_BASLIGI, dort, "…"]);
          expect(satirlar(`IV SAYILI CETVEL (Ek: 9/4/1990 – KHK – 418/17 md.; İptal ${dolgu(300)})`).slice(0, 3)).toEqual([EK_BASLIGI, "IV SAYILI CETVEL", "…"]); // uzun not yazılmaz
        });
      });

      test("başlık bulunamıyorsa parça olduğu gibi kalır", () => {
        const s = ek(dolguSatirlari(60, "Taahhütnameler"), ["Esnafın kira mukavelenameleri"], dolguSatirlari(60, "Beyannameler"));
        expect(s.slice(0, 2)).toEqual([EK_BASLIGI, "…"]);
        expect(s[2]).toMatch(/^[0-9]+\. Taahhütnameler$/);
      });
    });

    test("ekte de az satırda geçen sözcük daha değerlidir", () => {
      const ara = dolguSatirlari(60, "Taahhütnameler"); // iki tür satır aynı pencereye sığmaz: ikisi de sorgunun iki sözcüğünü taşır
      const tablo = [...dolguSatirlari(60, "Ticari rehin senetleri"), ...ara, "Kefalet ve rehin beyannameleri", "(Binde 9,48)", ...ara];
      expect(ozut(kanun(NISPET, tablo), "kira kefalet rehin senetleri").metin.split("\n\n")[0]).toContain("Kefalet ve rehin beyannameleri\n(Binde 9,48)");
    });

    test("ek bütçenin en çok üçte birini alır, sorgunun sözcüklerini en çok toplayan satırlardan seçilir", () => {
      const uzunEk = ["(1) SAYILI TABLO", ...dolguSatirlari(80, "Kira şerhi"), "Kira mukavelenameleri", "(Binde 1,89)", ...dolguSatirlari(80, "Mukavele örneği")];
      const s = ozut(kanun(uzunNispet, uzunEk), "kira mukavelenameleri");
      const ek = s.metin.split("\n\n")[0]!;
      expect(ek.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER / 3);
      expect(ek).toContain("Kira mukavelenameleri\n(Binde 1,89)");
      expect(ek.split("\n").slice(1).filter((x) => x === "…")).toHaveLength(2); // öncesi ve sonrası kesildi
      expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
      expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
    });

    test("tek satıra birleşmiş cetvelde eşleşmenin çevresi verilir", () => {
      const s = ozut(kanun(NISPET, [`TABLO ${dolgu(3000)} Kira mukavelenameleri Binde 1,89 ${dolgu(3000)}`]), "kira mukavelenameleri");
      const ek = s.metin.split("\n\n")[0]!;
      expect(ek).toMatch(/\n….*Kira mukavelenameleri Binde 1,89.*…$/);
      expect(ek.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER / 3);
    });
  });

  test("sorgu yalnız madde dışında geçiyorsa, metinde madde yoksa ya da belge gerekçeyse paragraf kuralı sürer", () => {
    const cetvel = [KIRA, "", "EK CETVEL: Kosmonot kadroları"].join("\n");
    expect(ozut(cetvel, "kosmonot").metin).toContain("Kosmonot kadroları");
    const teblig = "Birinci paragraf depozito içindir.\n\nİkinci paragraf başka.\n\nÜçüncü paragraf da depozito içindir.";
    expect(ozut(teblig, "depozito")).toMatchObject({ metin: "Birinci paragraf depozito içindir.\n\n[…]\n\nÜçüncü paragraf da depozito içindir.", uyarilar: [] });
    const gerekce = ["MADDE 1- Genel gerekçe.", "MADDE 2- Depozito gerekçesi.", "MADDE 3- Öbür gerekçe, depozito."].join("\n\n");
    expect(oku(gerekce, "extract", { sorgu: "depozito", gerekce: true })).toEqual({ metin: "MADDE 2- Depozito gerekçesi.\n\nMADDE 3- Öbür gerekçe, depozito.", token_tahmini: expect.any(Number), uyarilar: [], notlar: [] });
  });

  test("mülga belgede madde seçilmez, paragraf kuralı sürer: kanunun kendi maddesi orada «sıra dışı» çıkar", () => {
    const s = ozut(DERLEME, "işlendiği zamanın kanunu", mulga("MULGA"));
    expect(s.metin).toContain(SON_M2);
    expect(s).toEqual({ metin: expect.any(String), token_tahmini: expect.any(Number), uyarilar: [], notlar: [] }); // `madde` yok
  });

  test("yürürlükteki metinde kanunun sırasına oturmayan madde seçilmez", () => {
    const s = ozut(DERLEME, "işlendiği zamanın kanunu");
    expect(s.madde).toBe("67");
    expect(s.metin).not.toContain(SON_M2);
  });

  test("tek madde metni (madde + depth=extract) başlığıyla gelir", () => {
    expect(ozut(M4, "kira bedelinin tespiti")).toMatchObject({ metin: M4, madde: "4", uyarilar: [] });
  });

  test("sayfalama: aynı sorguyla sürer, başka sorgunun imleci uygulanmaz", () => {
    const tam = ozut(KIRA, "kira bedelinin tespiti");
    const ilk = oku(KIRA, "extract", { sorgu: "kira bedelinin tespiti", max_tokens: 30 });
    expect(ilk.madde).toBe("4");
    const devam = oku(KIRA, "extract", { sorgu: "kira bedelinin tespiti", devam_imleci: ilk.devam_imleci! });
    expect(ilk.metin + devam.metin).toBe(tam.metin);
    expect(() => oku(KIRA, "extract", { sorgu: "hapis hakkı", devam_imleci: ilk.devam_imleci! })).toThrow("devam_imleci_baska_istek");
  });

  test("ayrışık (NFD) metin ve şapkalı harf eşleşmeyi bozmaz", () => {
    const metin = [M1, "Kötü niyet\nMADDE 2- Mahkûmiyet hâlinde tazminat ödenir.", YURUTME].join("\n");
    expect(ozut(metin.normalize("NFD"), "mahkumiyet").metin).toBe("Kötü niyet\nMADDE 2- Mahkûmiyet hâlinde tazminat ödenir.");
    expect(ozut(metin, "MAHKÛMİYETİN").metin).toContain("MADDE 2- ");
  });
});

describe("skeleton: kanunun içindekiler satırı", () => {
  const madde = (no: number | string, baslik = ""): string => `${baslik === "" ? "" : `${baslik}\n`}MADDE ${no}- Hüküm ${no} uygulanır.`;
  const maddeler = (ilk: number, son: number): string => Array.from({ length: son - ilk + 1 }, (_, i) => madde(ilk + i)).join("\n");
  const son = (no: number): string => `Yürütme\nMADDE ${no}- Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`;
  const satir = (metin: string | readonly string[], ek: Record<string, unknown> = {}): string | undefined =>
    oku(typeof metin === "string" ? metin : metin.join("\n"), "skeleton", {}, ek).metin.split("\n").find((x) => x.startsWith("İçindekiler: "))?.slice("İçindekiler: ".length);

  test("bölüm satırı altındaki adla birleşir ve madde aralığını taşır; alt düzey üst bölümünün ardındadır", () => {
    const metin = ["ÖRNEK KANUN", "BİRİNCİ KISIM", "Genel Hükümler", "BİRİNCİ BÖLÜM", "Kaynaklar", "Amaç", madde(1), maddeler(2, 9), "İKİNCİ BÖLÜM[13]", "Hükümler[14]", maddeler(10, 20), "İKİNCİ KISIM", "Özel Hükümler", maddeler(21, 29), son(30), "GEÇİCİ MADDE 1- Eski hüküm uygulanır."];
    expect(satir(metin)).toBe("BİRİNCİ KISIM Genel Hükümler (m. 1–20); BİRİNCİ BÖLÜM Kaynaklar (m. 1–9); İKİNCİ BÖLÜM Hükümler (m. 10–20); İKİNCİ KISIM Özel Hükümler (m. 21–30)");
  });

  test("200 token tavanında en üst düzey bütünüyle yazılır, alt düzey sığdığı kadar; eksik kaldığı «…» ile gösterilir", () => {
    const SIRA = ["BİRİNCİ", "İKİNCİ", "ÜÇÜNCÜ", "DÖRDÜNCÜ", "BEŞİNCİ", "ALTINCI", "YEDİNCİ", "SEKİZİNCİ", "DOKUZUNCU", "ONUNCU", "ON BİRİNCİ", "ONİKİNCİ"];
    let no = 1;
    const kisim = (k: string): string[] => [`${k} KISIM`, `${k} kısmın adı`, ...SIRA.flatMap((b) => [`${b} BÖLÜM`, "Bölümün oldukça uzun adı", madde(no++), madde(no++)])];
    const metin = [...SIRA.slice(0, 3).flatMap(kisim), son(no)].join("\n");
    const iskelet = oku(metin, "skeleton");
    expect(iskelet.token_tahmini).toBeLessThanOrEqual(SKELETON_TAVAN_TOKEN);
    expect(iskelet.token_tahmini).toBeGreaterThan(SKELETON_TAVAN_TOKEN - 25); // yer boşa gitmez
    const girdiler = satir(metin)!.split("; ");
    expect(girdiler.filter((g) => g.includes("KISIM"))).toEqual(["BİRİNCİ KISIM BİRİNCİ kısmın adı (m. 1–24)", "İKİNCİ KISIM İKİNCİ kısmın adı (m. 25–48)", "ÜÇÜNCÜ KISIM ÜÇÜNCÜ kısmın adı (m. 49–73)"]);
    expect(girdiler[1]).toBe("BİRİNCİ BÖLÜM Bölümün oldukça uzun adı (m. 1–2)");
    expect(girdiler.at(-1)).toBe("…");
  });

  test("bölümü olmayan kanunda madde başlıkları; hiç başlık yoksa madde aralığı", () => {
    expect(satir([M1, madde(2, "Kapsam"), madde(3, "A) Tanımlar[2]"), madde("3/A", "Kira bedeli:"), "Geçiş hükmü\nGEÇİCİ MADDE 1- Eski hüküm.", son(4)])).toBe("m. 1 Amaç; m. 2 Kapsam; m. 3 Tanımlar; m. 3/A Kira bedeli; geçici m. 1 Geçiş hükmü; m. 4 Yürütme");
    expect(satir(["ÖRNEK KANUN", maddeler(1, 45)])).toBe("m. 1–45");
    expect(satir(["EK MADDE 1- Ek.", maddeler(1, 3), "GEÇİCİ MADDE 1- Bir.", "GEÇİCİ MADDE 2- İki."])).toBe("m. 1–3; ek m. 1; geçici m. 1–2");
    const uzun = satir(["Amaç", maddeler(1, 1), ...Array.from({ length: 80 }, (_, i) => madde(i + 2, `Başlık ${"abcdefghij"[i % 10]}`)), son(82)])!;
    expect(uzun).toMatch(/^m\. 1 Amaç; m\. 2 Başlık a; .*; …$/);
    expect(uzun.length).toBeLessThan(700);
  });

  test("cetvel başlıkları yazılmaz: kanun yürütme maddesiyle biter", () => {
    const cetvel = ["İHDAS EDİLEN KADROLAR", "SINIFI", "UNVANI", "KADRO", "ADEDİ", "GİH", "MÜDÜR", "1"];
    expect(satir([M1, madde(2, "Kapsam"), son(3), ...cetvel])).toBe("m. 1 Amaç; m. 2 Kapsam; m. 3 Yürütme");
    expect(satir(["BİRİNCİ BÖLÜM", "Genel Hükümler", maddeler(1, 4), "İKİNCİ BÖLÜM", "Son Hükümler", son(5), "(1) SAYILI TARİFE", "ÜÇÜNCÜ BÖLÜM", "Harçlar", ...cetvel])).toBe("BİRİNCİ BÖLÜM Genel Hükümler (m. 1–4); İKİNCİ BÖLÜM Son Hükümler (m. 5)");
  });

  test.each([
    ["KISIM - I / BÖLÜM: 1", ["KISIM - I", "Genel", "BÖLÜM: 1", "Ad", maddeler(1, 2), "BÖLÜM : 2", "İki", maddeler(3, 4), "KISIM - II", "Özel", son(5)], "KISIM - I Genel (m. 1–4); BÖLÜM: 1 Ad (m. 1–2); BÖLÜM : 2 İki (m. 3–4); KISIM - II Özel (m. 5)"],
    ["VII. BÖLÜM: baştaki bölümler metinde yok, maddeleri de", ["VII. BÖLÜM", "SİGORTA", maddeler(46, 48), "VIII. BÖLÜM", "DEĞİŞEN İBARELER", maddeler(49, 50), "IX.BÖLÜM", "DİĞER HÜKÜMLER", son(51)], "VII. BÖLÜM SİGORTA (m. 46–48); VIII. BÖLÜM DEĞİŞEN İBARELER (m. 49–50); IX.BÖLÜM DİĞER HÜKÜMLER (m. 51)"],
    ["adı aynı satırda", ["BÖLÜM I - VEBA", maddeler(1, 2), "BÖLÜM II - SARI HUMMA", son(3)], "BÖLÜM I VEBA (m. 1–2); BÖLÜM II SARI HUMMA (m. 3)"],
    ["BAP ve FASIL", ["BİRİNCİ BAP", "Usul", "BİRİNCİ FASIL", "Umumi hükümler", maddeler(1, 2), "İKİNCİ FASIL", "Tebliğ", maddeler(3, 4), "İKİNCİ BAP", "Son", son(5)], "BİRİNCİ BAP Usul (m. 1–4); BİRİNCİ FASIL Umumi hükümler (m. 1–2); İKİNCİ FASIL Tebliğ (m. 3–4); İKİNCİ BAP Son (m. 5)"],
    ["iki satırlık ad; not ve kenar başlığı ada katılmaz", ["BİRİNCİ BÖLÜM", "Lisansların Tâbi Olacağı Usul ve Esaslar, Lisans Sahiplerinin", "Hak ve Yükümlülükleri", "Esaslar", maddeler(1, 2), "İKİNCİ BÖLÜM", "(Ek:22/7/2020-7251/19 md.)", "Tahkikat", "1. Genel olarak", madde(3), "ÜÇÜNCÜ BÖLÜM", "Vergi Karnesi", "Vergi karnesi:", son(4)], "BİRİNCİ BÖLÜM Lisansların Tâbi Olacağı Usul ve Esaslar, Lisans Sahiplerinin Hak ve Yükümlülükleri (m. 1–2); İKİNCİ BÖLÜM Tahkikat (m. 3); ÜÇÜNCÜ BÖLÜM Vergi Karnesi (m. 4)"],
    ["yalnız geçici maddesi olan ve maddesi kalmamış bölüm", ["BİRİNCİ KISIM", "Genel", maddeler(1, 2), "İKİNCİ KISIM", "Kaldırılan", "(Mülga: 5/5/2005-5335/2 md.)", "ÜÇÜNCÜ KISIM", "Geçici Hükümler", "GEÇİCİ MADDE 1- Bir.", "GEÇİCİ MADDE 2- İki.", "DÖRDÜNCÜ KISIM", "Son", son(3)], "BİRİNCİ KISIM Genel (m. 1–2); İKİNCİ KISIM Kaldırılan; ÜÇÜNCÜ KISIM Geçici Hükümler (geçici m. 1–2); DÖRDÜNCÜ KISIM Son (m. 3)"],
  ])("yazım: %s", (_ad, metin, beklenen) => {
    expect(satir(metin)).toBe(beklenen);
  });

  test("bölüm satırı kaynakta düşmüşse aralık uydurulmaz: öncekinin nerede bittiği bilinmiyor", () => {
    // İKİNCİ KISIM'ın satırı yok (5434'te böyle): BİRİNCİ'nin aralığı da sonuncununki de yazılmaz
    expect(satir(["BİRİNCİ KISIM", "Kuruluş", maddeler(1, 12), "ÜÇÜNCÜ KISIM", "Haklar", madde(13), "DÖRDÜNCÜ KISIM", "Gelir", madde(14), "BEŞİNCİ KISIM", "Son", son(15)])).toBe(
      "BİRİNCİ KISIM Kuruluş; ÜÇÜNCÜ KISIM Haklar (m. 13); DÖRDÜNCÜ KISIM Gelir (m. 14); BEŞİNCİ KISIM Son",
    );
    // alt düzeyde: BİRİNCİ KISIM'ın İKİNCİ BÖLÜM'den sonrası eksik değil, çünkü üst düzey sürüyor; İKİNCİ KISIM'da ilk bölüm eksik
    expect(satir(["BİRİNCİ KISIM", "Bir", "BİRİNCİ BÖLÜM", "A", madde(1), "İKİNCİ BÖLÜM", "B", madde(2), "İKİNCİ KISIM", "İki", madde(3), "İKİNCİ BÖLÜM", "D", madde(4), "ÜÇÜNCÜ KISIM", "Üç", son(5)])).toBe(
      "BİRİNCİ KISIM Bir (m. 1–2); BİRİNCİ BÖLÜM A (m. 1); İKİNCİ BÖLÜM B (m. 2); İKİNCİ KISIM İki (m. 3–4); İKİNCİ BÖLÜM D; ÜÇÜNCÜ KISIM Üç (m. 5)",
    );
  });

  test("sonuncu bölümden sonra gelen numarasız «SON HÜKÜMLER» ayrı bölümdür: maddeleri sonuncu bölümün sayılmaz", () => {
    const kitaplar = ["BİRİNCİ KİTAP", "Bir", maddeler(1, 3), "İKİNCİ KİTAP", "İki", "BİRİNCİ KISIM", "A", maddeler(4, 6)];
    expect(satir([...kitaplar, "SON HÜKÜMLER[7]", "A. Kaldırılan kanunlar", madde(7), son(8)])).toBe("BİRİNCİ KİTAP Bir (m. 1–3); İKİNCİ KİTAP İki (m. 4–6); BİRİNCİ KISIM A (m. 4–6); SON HÜKÜMLER (m. 7–8)");
    // kendi bölümleri olabilir; ek ve geçici maddelerin başlıkları da öyledir
    expect(satir([...kitaplar, "SON HÜKÜMLER", "BİRİNCİ KISIM", "B", madde(7), "EK MADDELER", "EK MADDE 1- Ek.", "EK MADDE 2- Ek.", son(8)])).toBe(
      "BİRİNCİ KİTAP Bir (m. 1–3); İKİNCİ KİTAP İki (m. 4–6); BİRİNCİ KISIM A (m. 4–6); SON HÜKÜMLER (m. 7); BİRİNCİ KISIM B (m. 7); EK MADDELER (ek m. 1–2)",
    );
    // numaralı bölümün adıysa ayrı bölüm değildir; arada geçen başlık üst bölümü bölmez
    expect(satir(["BİRİNCİ KISIM", "Bir", maddeler(1, 3), "İKİNCİ KISIM", "SON HÜKÜMLER", son(4)])).toBe("BİRİNCİ KISIM Bir (m. 1–3); İKİNCİ KISIM SON HÜKÜMLER (m. 4)");
    expect(satir(["BİRİNCİ KISIM", "Bir", madde(1), "GEÇİCİ HÜKÜMLER", madde(2), "İKİNCİ KISIM", "İki", son(3)])).toBe("BİRİNCİ KISIM Bir (m. 1–2); İKİNCİ KISIM İki (m. 3)");
    // bir maddenin içinde sayılmışsa başlık değildir: altında madde değil metin var
    expect(satir(["BİRİNCİ KISIM", "Bir", madde(1), "İKİNCİ KISIM", "İki", "MADDE 2- Başlıklar şunlardır:", "SON HÜKÜMLER", "a) Birinci,", "b) İkinci,", "c) Üçüncü,", "d) Dördüncü.", son(3)])).toBe("BİRİNCİ KISIM Bir (m. 1); İKİNCİ KISIM İki (m. 2–3)");
  });

  test("yapısı okunamayan metinde madde başlıkları yazılır: tek bölüm satırı, birleşik satır, okunamayan sıra", () => {
    const govde = (bolum: string): string => [M1, madde(2, "Kapsam"), bolum, madde(3, "Tanımlar"), "ÜÇÜNCÜ BÖLÜM", "Cezalar", madde(4, "Ceza"), son(5)].join("\n");
    const liste = "m. 1 Amaç; m. 2 Kapsam; m. 3 Tanımlar; m. 4 Ceza; m. 5 Yürütme";
    expect(satir([M1, madde(2, "Kapsam"), "BEŞİNCİ BÖLÜM", "Cezalar", madde(3, "Tanımlar"), madde(4, "Ceza"), son(5)])).toBe(liste);
    expect(satir(["BİRİNCİ BÖLÜM", "Genel Hükümler", M1, madde(2, "Kapsam"), madde(3, "Tanımlar"), madde(4, "Ceza"), son(5)])).toBe(liste);
    expect(satir(govde("BİRİNCİ KISIM Genel Esaslar BİRİNCİ BÖLÜM Kapsam ve Tanımlar"))).toBe(liste);
    expect(satir(["BİRİNCİ BÖLÜM", "Bir", govde("SON BÖLÜM\nAd")])).toBe(liste);
  });

  test("bölümü anan cümle ve alıntılanan bölüm, kanunun bölümü değildir", () => {
    const metin = (ara: string): string[] => ["BİRİNCİ BÖLÜM", "Genel", madde(1), `MADDE 2- Şu hükümler uygulanır:\n${ara}`, "İKİNCİ BÖLÜM", "Özel", son(3)];
    const beklenen = "BİRİNCİ BÖLÜM Genel (m. 1–2); İKİNCİ BÖLÜM Özel (m. 3)";
    expect(satir(metin("a) İKİNCİ KISIM II. Bölümdeki; kişi hürriyeti ile ilgili hükümler,\nc) ÜÇÜNCÜ KISIM'daki; yasama ile ilgili hükümler."))).toBe(beklenen);
    expect(satir(metin("“DÖRDÜNCÜ BÖLÜM\nÇeşitli Hükümler”"))).toBe(beklenen);
  });

  test("süre metnin uzunluğuyla orantılı kalır: satır sonu olmayan metinde bölümü on binlerce kez anan satır", () => {
    const metin = `MADDE 1- (1) Şunlar:\n${"c) ÜÇÜNCÜ KISIM'daki; hüküm ".repeat(30_000)}`;
    const bas = performance.now();
    expect(satir(metin)).toBe("m. 1");
    expect(performance.now() - bas).toBeLessThan(5_000); // satırı her anışta baştan okuyan kural 15 sn sürüyordu
  });

  test("mülga belgede eski kural: maddeye, eski metinlerin arasındaki başka kanunun başlığı yazılmaz", () => {
    expect(satir(DERLEME, mulga("MULGA_KHK"))).toBe("BİRİNCİ KİTAP; ESASLAR");
  });

  test("tek madde metninde o maddenin başlığı; gerekçede ve maddesi olmayan metinde eski kural", () => {
    expect(satir(M4)).toBe("m. 4 Belirlenmesi");
    expect(satir("EK LİSTE\n\nBirinci satır.\n\nİKİNCİ LİSTE\n\nSon satır.")).toBe("EK LİSTE; İKİNCİ LİSTE");
    const gerekce = ["GENEL GEREKÇE", "Metin.", "MADDE GEREKÇELERİ", "MADDE 1- Amaç gösterilmiştir.", "MADDE 2- Kapsam gösterilmiştir."].join("\n");
    expect(oku(gerekce, "skeleton", { gerekce: true }).metin).toContain("İçindekiler: GENEL GEREKÇE; MADDE GEREKÇELERİ");
  });
});
