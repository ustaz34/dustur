// Kanun maddelerinin kenar başlıkları (konu araması, Görev 2): kural (scripts/konu/baslik.mjs) elle kurulmuş küçük kanunlarla, üretilen dosya (src/uretilen/kenar-basliklari.json) bilinen maddelerle sınanır. Tohum CI'da
// yoktur: dosyanın tohumdan üretilenle aynı olduğunu yerelde `npm run kenar-basliklari -- --kontrol` denetler. Kapının okuduğu sıkıştırılmış kopyanın (`kenar-basliklari.sikisik.json`) ona eşitliği burada sınanır; workerd'de
// test/kenar-basliklari.workers.test.ts.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, test, vi } from "vitest";

import { hukmuKalmamis, kenarBasligi } from "../src/kenar-basliklari";
import uretilen from "../src/uretilen/kenar-basliklari.json?raw";
import sikisik from "../src/uretilen/kenar-basliklari.sikisik.json?raw";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const betik = (...yol: string[]): Promise<any> => import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", ...yol)).href);
const { TOHUM } = await betik("kural-dogrula", "tohum.mjs");
const { basliklar } = await betik("konu", "baslik.mjs");

/** Kanundaki sırayla maddeler: `[madde_no, başlık satırları, hüküm]`; numara anahtardan yazılır. */
type Madde = [no: string, baslik: string, hukum?: string];
const kur = (...maddeler: Madde[]): { b: Record<string, string>; y: string[] } =>
  basliklar(new Map(maddeler.map(([no, baslik, hukum]) => [no, `${baslik === "" ? "" : `${baslik}\n`}MADDE ${no.replace("_", "/").toUpperCase()} – ${hukum ?? "Taraflar anlaşabilir."}`])));

describe("kural_ornekleri", () => {
  test("1: başlık MADDE satırından önceki sözdür; dipnot imleri atılır, boşluk teke iner, 300 karakteri aşan söz başlık sayılmaz", () => {
    expect(kur(["1", "Belirlenmesi2[3][4]"], ["2", "Dava   hakkının\n reddi2"], ["3", "Kamuya  maletme:25[27]"]).b).toEqual({ 1: "Belirlenmesi", 2: "Dava hakkının reddi", 3: "Kamuya maletme" });
    expect(kur(["1", ""], ["2", "Birim fiyat m2"]).b).toEqual({ 2: "Birim fiyat m2" });
    // 300 karakter başlıktır, 301 değildir ve başlıksız madde gibi yığını boşaltır
    expect(kur(["1", "A. Ret"], ["2", `I. ${"a".repeat(297)}`], ["3", "II. Süre"]).b).toEqual({ 1: "Ret", 2: `${"a".repeat(59)}…`, 3: "Ret / Süre" });
    expect(kur(["1", "A. Ret"], ["2", `I. ${"a".repeat(298)}`], ["3", "II. Süre"]).b).toEqual({ 1: "Ret", 3: "Süre" });
  });

  test("1: aynı satırdaki başka madde sözü maddenin kendi satırı sanılmaz", () => {
    const { b } = basliklar(new Map([["7_a", "Saklı tutulan hükümler\nMADDE 7/A – Bu Kanunun\nMADDE 9 uyarınca işlem yapılır."], ["ek_2", "Mazeret izni\nEk Madde 2 – (Ek: 4/4/2015-6645/35 md.) İşçiye izin verilir."]]));
    expect(b).toEqual({ "7_a": "Saklı tutulan hükümler", ek_2: "Mazeret izni" });
  });

  test("2: numaralar sözü düzeylere böler; rakamla ad arasında boşluk olmayabilir", () => {
    expect(kur(["1", "A. Ret I. Beyan 1. Süre a. Başlangıç aa. Uzama"]).b).toEqual({ 1: "Ret / Beyan / Süre / Başlangıç / Uzama" });
    expect(kur(["1", "a) Beyan\naa) Süre\naaa) Uzama"], ["2", "bbb) Kısalma"], ["3", "bb) Şekil"]).b).toEqual({ 1: "Beyan / Süre / Uzama", 2: "Beyan / Süre / Kısalma", 3: "Beyan / Şekil" });
    expect(kur(["1", "B) Tacir\nI - Gerçek kişiler\n1. Genel olarak"], ["2", "2.Toplanması"]).b).toEqual({ 1: "Tacir / Gerçek kişiler / Genel olarak", 2: "Tacir / Gerçek kişiler / Toplanması" });
    expect(kur(["1", "T.C. Merkez Bankası"]).b).toEqual({ 1: "T.C. Merkez Bankası" });
  });

  test("2: hem harf hem Roma rakamı olan numara, önceki harfin ardılıysa ve Roma sayısı sürmüyorsa harftir", () => {
    // C, B'nin ardılı: yeni üst başlıktır, B'nin altına girmez
    expect(kur(["1", "B. Ret\nI. Beyan"], ["2", "C. Tenkis"], ["3", "D. Denkleştirme"]).b).toEqual({ 1: "Ret / Beyan", 2: "Tenkis", 3: "Denkleştirme" });
    // I, H'nin ardılı; H ile aynı başlıkta ise onun ilk alt başlığıdır
    expect(kur(["1", "H. Takas"], ["2", "I. Yenileme"]).b).toEqual({ 1: "Takas", 2: "Yenileme" });
    expect(kur(["1", "H. Takas\nI. Koşulları"], ["2", "II. Sonucu"]).b).toEqual({ 1: "Takas / Koşulları", 2: "Takas / Sonucu" });
    // 1163 sayılı Kanun: `İ)`den sonra `I)`; 6102 m. 986: `İ)`nin ilk alt başlığı `I-`
    expect(kur(["1", "İ) Yürürlüğe girme"], ["2", "I) Yürütme"]).b).toEqual({ 1: "Yürürlüğe girme", 2: "Yürütme" });
    expect(kur(["1", "İ) Sicil\nI- Genel olarak"]).b).toEqual({ 1: "Sicil / Genel olarak" });
    // C ve D, önceki harf görülmemiş olsa da harftir
    expect(kur(["1", "D. Dahilde işleme\nI. Genel hükümler"]).b).toEqual({ 1: "Dahilde işleme / Genel hükümler" });
    // V, Ü'nün ardılı ama Roma sayısı sürüyor (IV)
    expect(kur(["1", "Ü. Takas\nIV. Beyan"], ["2", "V. Süre"]).b).toEqual({ 1: "Takas / Beyan", 2: "Takas / Süre" });
  });

  test("2: aynı başlıkta harfi Roma rakamının altına yazan kanunda (Anayasa) Roma rakamı üst düzeydir", () => {
    expect(kur(["20", "IV. Özel hayat\nA. Gizliliği"], ["22", "C. Haberleşme"], ["23", "V. Yerleşme"], ["24", "VI. Din ve vicdan\n1. Genel olarak"]).b).toEqual({ 20: "Özel hayat / Gizliliği", 22: "Özel hayat / Haberleşme", 23: "Yerleşme", 24: "Din ve vicdan / Genel olarak" });
    // `IV. … A. …` yoksa ya da tersi de geçiyorsa olağan düzen sürer
    expect(kur(["1", "C. Haberleşme"], ["2", "V. Yerleşme"]).b).toEqual({ 1: "Haberleşme", 2: "Haberleşme / Yerleşme" });
    expect(kur(["1", "A. Ret\nI. Beyan"], ["2", "II. Süre\nB. Tenkis"], ["3", "I. Şekil"]).b).toEqual({ 1: "Ret / Beyan", 2: "Tenkis", 3: "Tenkis / Şekil" });
  });

  test("3: numara baştan başlıyorsa yeni üst başlık metinde yoktur: eskisi yazılmaz", () => {
    expect(kur(["39", "D) Yükseköğretim\nI – Kapsam"], ["40", "I – Amaç"], ["41", "II – Kuruluş"]).b).toEqual({ 39: "Yükseköğretim / Kapsam", 40: "Amaç", 41: "Kuruluş" });
    expect(kur(["1", "A. Ret\nI. Beyan\n1. Süre\na. Kural"], ["2", "a. Uzama"], ["3", "1. Şekil"]).b).toEqual({ 1: "Ret / Beyan / Süre / Kural", 2: "Uzama", 3: "Şekil" });
    expect(kur(["1", "IV. Özel hayat\nA. Gizliliği"], ["2", "A. Basın"]).b).toEqual({ 1: "Özel hayat / Gizliliği", 2: "Basın" });
    // Anayasa m. 101: `1. Cumhurbaşkanı A. Adaylık ve seçimi`, önceki maddelerin üst başlığı `III. …`
    expect(kur(["93", "III. Meclis\nA. Toplanma"], ["101", "1. Cumhurbaşkanı A. Adaylık"], ["103", "C. Andiçme"]).b).toEqual({ 93: "Meclis / Toplanma", 101: "Adaylık", 103: "Andiçme" });
  });

  test("3: üst başlığı kendi satırında yazılı olan ya da ilk kez açılan alt başlıkta doğru üst başlık silinmez", () => {
    // `1.` ikinci kez geçiyor ama `II. Sonuç` onun üstünde yazılı
    expect(kur(["1", "A. Ret\nI. Beyan\n1. Süre"], ["2", "2. Şekil"], ["3", "II. Sonuç\n1. Kural"], ["4", "2. İstisna"]).b).toEqual({ 1: "Ret / Beyan / Süre", 2: "Ret / Beyan / Şekil", 3: "Ret / Sonuç / Kural", 4: "Ret / Sonuç / İstisna" });
    // `I.` ve `1.` düzeyi açık değil: üst başlık bir önceki maddenindir
    expect(kur(["1", "A. Ret"], ["2", "I. Beyan"], ["3", "1. Süre"]).b).toEqual({ 1: "Ret", 2: "Ret / Beyan", 3: "Ret / Beyan / Süre" });
  });

  test("3: yeni düzey kendinden derinleri siler, yığın sonraki maddeye taşınır; başlıksız ve numarasız madde boşaltır", () => {
    expect(kur(["1", "A. Ret\nI. Beyan\n1. Süre"], ["2", "2. Şekil"], ["3", "II. Sonuç"], ["4", "B. Tenkis"]).b).toEqual({ 1: "Ret / Beyan / Süre", 2: "Ret / Beyan / Şekil", 3: "Ret / Sonuç", 4: "Tenkis" });
    expect(kur(["1", "A. Ret"], ["2", ""], ["3", "II. Sonuç"]).b).toEqual({ 1: "Ret", 3: "Sonuç" });
    expect(kur(["1", "A. Ret"], ["2", "Yürürlük"], ["3", "II. Sonuç"]).b).toEqual({ 1: "Ret", 2: "Yürürlük", 3: "Sonuç" });
    expect(kur(["1", "BAŞLANGIÇ\nA. Hukukun uygulanması"], ["2", "I. Dürüst davranma"]).b).toEqual({ 1: "Hukukun uygulanması", 2: "Hukukun uygulanması / Dürüst davranma" });
  });

  test("4: üst başlıklar en yakından başlayarak 60 karaktere kadar eklenir; büyük harfli üst başlık atlanır, uzun son parça kesilir", () => {
    const son = (n: number): string => "c".repeat(n);
    // `Sona erme / ` 12 karakter: 48'le 60 eder ve sığar (onun üstü sığmaz), 49'la sığmaz; sığmayanın üstüne, kısa da olsa bakılmaz
    expect(kur(["1", `A. Kira\nI. Sona erme\n1. ${son(48)}`], ["2", `2. ${son(49)}`]).b).toEqual({ 1: `Sona erme / ${son(48)}`, 2: son(49) });
    expect(kur(["1", "A. Çağrı\nI. GENEL HÜKÜMLER\n1. Şekli"]).b).toEqual({ 1: "Çağrı / Şekli" });
    expect(kur(["1", `A. ${"b".repeat(60)}`], ["2", `B. ${"b".repeat(61)}`]).b).toEqual({ 1: "b".repeat(60), 2: `${"b".repeat(59)}…` });
  });

  test("5: sondaki noktalama atılır, içteki noktalı virgül virgül olur", () => {
    expect(kur(["1", "A. Ret:\nI. Süre;"], ["2", "II. Beyan ; şekli.,"], ["3", "Tanımlar :"]).b).toEqual({ 1: "Ret / Süre", 2: "Ret / Beyan, şekli", 3: "Tanımlar" });
  });

  test("6: bölüm adı taşıyan söz başlık değildir ve yığını boşaltır", () => {
    for (const soz of ["İKİNCİ BÖLÜM Hizmet şartları B. Atama", "KISIM - II Atama", "ÜÇÜNCÜ AYIRIM Atama", "BEŞİNCİ FASIL Atama", "İKİNCİ KİTAP Aile hukuku", "BİRİNCİ BAP Teşkilat I. İcra daireleri", "İKİNCİ KESİM Şikayet Tarifi ve mercii"])
      expect(kur(["1", "A. Ret"], ["2", soz], ["3", "II. Sonuç"]), soz).toEqual({ b: { 1: "Ret", 3: "Sonuç" }, y: [] });
    expect(kur(["1", "Bölüm başkanı"], ["2", "Kitap satışı"], ["3", "Kesim hakkı"], ["4", "KESİMHANELER"]).b).toEqual({ 1: "Bölüm başkanı", 2: "Kitap satışı", 3: "Kesim hakkı", 4: "KESİMHANELER" });
  });

  test("6: başlığın ilk sözcüğüyle başlayan yapışık bölüm adı atılır; kısaltma ve yinelenmeyen ad kalır", () => {
    // 2004 m. 51, 78, 50
    expect(kur(["51", "III. TATİLLER VE TALİKLER Tatiller:\n1 – Bütün borçlular hakkında:"], ["52", "2 – Ölüm halinde:"]).b).toEqual({ 51: "Tatiller / Bütün borçlular hakkında", 52: "Tatiller / Ölüm halinde" });
    expect(kur(["78", "I. HACİZ Haciz:\n1 – Talep Müddeti:"]).b).toEqual({ 78: "Haciz / Talep Müddeti" });
    expect(kur(["50", "II. YETKİ Yetki ve itirazları:"], ["52", "YARIŞMA USULÜ Yarışma usulünün uygulanması"]).b).toEqual({ 50: "Yetki ve itirazları", 52: "Yarışma usulünün uygulanması" });
    for (const baslik of ["FATİH Projesi kapsamında alımlar", "KAPALI TEKLİF USULÜ Tekliflerin hazırlanması", "HACİZ Hacizli mallar", "TED Üniversitesi"]) expect(kur(["1", baslik]).b, baslik).toEqual({ 1: baslik });
  });

  test("7: MADDE satırından sonrası yalnız değişiklik notuysa hüküm kalmamıştır, başlık yazılmaz", () => {
    const { b, y } = kur(["1", "A. Çağrı", "(Mülga: 2/7/2018-KHK-700/1 md.)"], ["2", "I. Şekli"], ["3", "II. Süre", "(Değişik: 1/1/2020-7000/1 md.) Süre on gündür."], ["4", "", "(Mülga: 1/1/2020-7000/1 md.)[5]"]);
    expect(b).toEqual({ 2: "Şekli", 3: "Süre" });
    expect(y).toEqual(["1", "4"]);
  });

  const MULGA = "(Mülga: 5/11/2008-5809/66 md.)";
  /** `madde_no` numaralı maddenin metniyle: hükmü kalmamış mı? */
  const hukumsuz = (no: string, metin: string): boolean => basliklar(new Map([[no, metin]])).y.length === 1;

  test.each([
    ["arkasında sonraki bölümün adı (2872 m. 16)", "16", `Madde 16 – ${MULGA}\nDÖRDÜNCÜ BÖLÜM\n(Mülga Bölüm Başlığı: 21/2/2001 - 4629/6 md.)`],
    ["arkasında bölüm adı ve başlığı (3046 m. 15)", "15", `Hiyerarşik kademeler:\nMadde 15 –${MULGA}\nİKİNCİ BÖLÜM\nTeşkilatlanma Esas ve Usulleri`],
    ["birden çok madde, arkasında fasıl (406 m. 2)", "2", `Madde 2 ilâ 4 – ${MULGA}\nFASIL: 2`],
    ["birden çok madde (1593 m. 170, 1475 m. 1)", "170", `Madde 170 ila 172 - ${MULGA}`],
    ["birden çok madde, sonu harfli", "1", `Madde 1 -13/E- ${MULGA}`],
    ["iki kez yazılmış (2935 ek m. 2)", "ek_2", `Ek Madde 2 – (Ek: 9/4/1990 - KHK - 413/5 md.; Mülga: 9/5/1990 - KHK - 424/12 md.)\n\nEk Madde 2 – ${MULGA}`],
    ["bendi de mülga (926 m. 121)", "121", `Madde 121 – ${MULGA}\ne) (Mülga: 29/7/1983 – 2870/19 md.)`],
    ["arkasında sonraki bölümün Roma rakamlı başlığı (6219 ek m. 2)", "ek_2", `Ek Madde 2 – ${MULGA}\nVIII - İntikal Hükümleri`],
    ["ikinci notun ayracı açılmamış (2876 m. 5)", "5", "Madde 5 – (Değişik: 26/8/1993 - KHK - 519/2 md.) İptal: Anayasa Mahkemesinin 25/11/1993 tarihli Kararı ile.)"],
    ["notun içinde iki ayraç (4301 m. 16)", "16", "Madde 16 – (3454 sayılı Kanunun 3 üncü maddesinin (a) ve (b) bentlerinde değişiklik yapılması ile ilgili olup, yerlerine işlenmiştir.)"],
    ["başka kanuna işlenmiş (4447 m. 1)", "1", "Madde 1 – 17 (17/7/1964 tarih ve 506 sayılı Kanunun çeşitli maddelerinde değişiklik yapmakta olup yerine işlenmiştir.)"],
    ["başka kanunu değiştirmeye dair (1473 m. 5)", "5", "Madde 5 – (Bu madde, 3670 sayılı Kanunun 11 inci maddesinin değiştirilmesine dair olup, mezkür madde 3238 sayılı Kanunun 18 inci maddesi ile tekrar değiştirilmiştir.)"],
    ["başka kanunla ilgili (5073 m. 14)", "14", "Madde 14 - (1/1/2005 tarihinde yürürlüğe girecek olan bu hüküm 1479 sayılı Kanun ile ilgilidir.)"],
    ["not bent harfiyle bitiyor (657 m. 190)", "190", "Madde 190 – (Mülga: 12/2/1982 - 2595/19-a)"],
    ["ayraç fazladan açılmış", "4", "Madde 4 – ((Mülga: 1/1/2020-7000/1 md.)"],
  ])("7: hüküm kalmamıştır: %s", (_ad, no, metin) => {
    expect(hukumsuz(no, metin)).toBe(true);
  });

  test.each([
    ["yalnız değişiklik notu: metin tohumda düşmüştür (926 m. 78)", "78", "Madde 78 – (Değişik: 5/2/2009-5837/19 md.)"],
    ["yalnız ek notu, dipnotlu", "95", "Madde 95 – (Ek: 20/5/1955 – 6580/1 md.)[26]"],
    ["başka kanundan taşındığını söyleyen not (406 ek m. 1)", "ek_1", "Ek Madde 1 – (21/12/1931-1900 sayılı ek Kanunun 1 inci maddesi hükmü olup, ek madde haline getirilmiştir.)"],
    ["metni «İşlenemeyen Hükümler»de duran (775 ek m. 2)", "ek_2", "Ek Madde 2 – 3- (3414 sayılı Kanunun 1 ve 2 nci maddesi olup, madde numarası teselsül ettirilmiş bu maddeler İşlenemeyen Hükümler bölümünde korunmaktadır.)"],
    ["değişiklik notundan sonra mülga bölüm adı", "16", "Madde 16 – (Değişik: 5/2/2009-5837/19 md.)\nDÖRDÜNCÜ BÖLÜM\n(Mülga Bölüm Başlığı: 21/2/2001 - 4629/6 md.)"],
    ["mülga notundan sonra hüküm (5737 m. 36)", "36", `Madde 36 – ${MULGA}\n(Mülga birinci cümle: 2/7/2018/KHK/703/102 md.) Genel Müdürlük danışmanlık alabilir.`],
    ["yeniden düzenlenmiş", "31", `Madde 31 – ${MULGA} (Yeniden Düzenleme:10/7/2025-7553/7 md.)\nÇalışma saatlerini Bakanlık belirler.`],
    ["iki kez yazılmış, ikincisinde hüküm var", "gecici_6", `Geçici Madde 6 – ${MULGA}\n\nGeçici Madde 6 – Kadrolar korunur.`],
    ["bir bendi mülga", "14", `Madde 14 – a) ${MULGA}\nb) Rehin.`],
    ["bölüm adından önce tek sözcüklük hüküm", "2", `Madde 2 – ${MULGA} Uygulanmaz.\nİKİNCİ BÖLÜM`],
  ])("7: hüküm vardır: %s", (_ad, no, metin) => {
    expect(hukumsuz(no, metin)).toBe(false);
  });

  test.each([
    ["2/6/1934 tarihli ve 2489 sayılı Kefalet Kanunu ile ilgili olup yerine işlenmiştir.", "2489 sayılı Kefalet Kanunu"], // 6487 m. 1
    ["(1) 31/12/1960 tarihli ve 193 sayılı Gelir Vergisi Kanunu ile ilgili olup yerine işlenmiştir.", "193 sayılı Gelir Vergisi Kanunu"],
    ["7/11/1984 tarihli ve 3074 sayılı Akaryakıt Tüketim Vergisi Kanununun 7 nci maddesiyle ilgili olup, yerine işlenmiştir.", "3074 sayılı Akaryakıt Tüketim Vergisi Kanunu"],
    ["(4/1/1961 tarih ve 211 sayılı Kanunun 68 inci maddesinin değiştirilmesi ile ilgili olup, yerine işlenmiştir.", "211 sayılı Kanun"],
    ["(13/12/1983 tarih ve 178 sayılı KHK'nin 8 inci maddesinin bir bendi ile ilgili olup, yerine işlenmiştir.", "178 sayılı KHK"],
    ["(4/1/1961 tarih ve 213 sayılı Kanunun mükerrer 257 nci maddesi ile ilgili olup, yerine işlenmiştir.", "213 sayılı Kanun"],
    ["27/6/1989 tarihli ve 375 sayılı Kanun Hükmünde Kararname ile ilgili olup yerine işlenmiştir.", "375 sayılı KHK"], // 6487 m. 25
    ["29.7.1970 tarihli ve 1319 sayılı Emlak Vergisi Kanununun 14 üncü Maddesine (h) bendi eklenmesiyle ilgili olup yerine işlenmiştir.", "1319 sayılı Emlak Vergisi Kanunu"],
    ["(3/6/1949 tarih ve 5422 sayılı Kanuna mükerrer 25 inci madde eklenmiş olup, yerine işlenmiştir.", "5422 sayılı Kanun"],
    ["18/5/2004 tarihli ve 5174 sayılı Türkiye Odalar ve Borsalar Birliği ile ilgili olup yerine işlenmiştir.", "5174 sayılı Türkiye Odalar ve Borsalar Birliği"],
  ])("8: ayracı eksik «yerine işlenmiştir» maddesinde işlendiği kanun yazılır: %s", (hukum, kanun) => {
    expect(kur(["1", "", hukum], ["2", "Değiştirilen hükümler", hukum])).toEqual({ b: { 1: `İşlendiği: ${kanun}`, 2: `İşlendiği: ${kanun}` }, y: [] });
  });

  test("8: başka hükmü de olan maddenin başlığı değişmez", () => {
    const DIGER = [
      "(1) (14/7/1965 tarihli ve 657 sayılı Kanun ile ilgili olup yerine işlenmiştir.) (2) Birlik, 237 sayılı Kanuna tabi değildir.",
      "2489 sayılı Kefalet Kanunu ile ilgili olup yerine işlenmiştir. Kefalet aranmaz.",
      "657 sayılı Kanun ile ilgili olup; bu madde uyarınca yerine işlenmiştir.",
      "Vergilendirme ile ilgili olup hüküm ifade eden vesikalar tebliğ edilir.",
    ];
    for (const hukum of DIGER) expect(kur(["1", "Çeşitli hükümler", hukum]).b, hukum).toEqual({ 1: "Çeşitli hükümler" });
  });

  test("7: hükmü kalmamış maddede açılan üst başlık yazılmaz (kaldırılmış olabilir); onun üstündeki ve ondan sonra açılan yazılır", () => {
    const mulga = "(Mülga: 21/1/2017-6771/16 md.)";
    // Anayasa m. 109 `II. Bakanlar Kurulu ⏎ A. Kuruluş` (mülga), m. 117, m. 118
    expect(kur(["109", "II. Bakanlar Kurulu\nA. Kuruluş", mulga], ["117", "İ. Milli Savunma\n1. Başkomutanlık"], ["118", "2. Milli Güvenlik Kurulu"]).b).toEqual({ 117: "Milli Savunma / Başkomutanlık", 118: "Milli Savunma / Milli Güvenlik Kurulu" });
    expect(kur(["1", "A. Ret\nI. Beyan"], ["2", "II. Süre\n1. Kural", mulga], ["3", "2. İstisna"]).b).toEqual({ 1: "Ret / Beyan", 3: "Ret / İstisna" });
  });
});

describe("üretilen dosya", () => {
  const veri = JSON.parse(uretilen as string) as { kaynak: unknown; kanunlar: Record<string, { b: Record<string, string>; y?: string[] }> };

  test.each([
    ["103273", "344", "Kira bedeli / Belirlenmesi"],
    ["103273", "345", "Kira bedeli / Dava açma süresi ve kararın etkisi"],
    ["103273", "352", "Dava yoluyla / Kiracıdan kaynaklanan sebeplerle"],
    ["103039", "414", "Çağrı / Çağrının şekli / Genel olarak"],
    ["103249", "286", "Soybağının reddi / Dava hakkı"],
    ["103249", "606", "Ret / Ret beyanı / Süre / Genel olarak"],
    ["102993", "62", "Süresi ve şekli"],
    ["102993", "67", "İtirazın hükümden düşürülmesi / İtirazın iptali"],
    ["102993", "51", "Tatiller / Bütün borçlular hakkında"],
    ["102993", "78", "Haciz / Talep Müddeti"],
    ["103054", "ek_2", "Mazeret izni"],
    // Roma rakamı harfin üstünde
    ["103165", "20", "Özel hayatın gizliliği ve korunması / Özel hayatın gizliliği"],
    ["103165", "24", "Din ve vicdan hürriyeti"],
    ["103165", "25", "Düşünce ve kanaat hürriyeti"],
    ["103165", "55", "Ücrette adalet sağlanması"],
    ["103165", "118", "Milli Savunma / Milli Güvenlik Kurulu"],
    // `E)` başlığı metinde yok; önceki `D) Yükseköğretim` yazılmaz
    ["104223", "39", "Yükseköğretim / Yükseköğretim planlaması"],
    ["104223", "40", "Kapsam, amaç ve görevler"],
    ["104223", "50", "Öğretmen konutları"],
    // `aaa)` düzeyi
    ["103039", "1354", "Dava açılmadan önce / Türk Bayraklı gemiler"],
    ["103039", "1436", "Sözleşmenin yapılmasında / Yazılı sorular"],
  ])("bilinen_maddeler: %s m. %s", (id, madde, baslik) => {
    expect(kenarBasligi(`bedesten_mevzuat:${id}`, madde)).toBe(baslik);
    expect(hukmuKalmamis(`bedesten_mevzuat:${id}`, madde)).toBe(false);
  });

  test("bilinen_maddeler: hükmü kalmamış maddenin ve bölüm adı yapışık maddenin başlığı yoktur", () => {
    for (const madde of ["12", "25"]) {
      expect(hukmuKalmamis("bedesten_mevzuat:102993", madde), madde).toBe(true);
      expect(kenarBasligi("bedesten_mevzuat:102993", madde), madde).toBeNull();
    }
    // arkasına bölüm adı yapışık (2872 m. 16), birden çok madde (2813 m. 9); yalnız değişiklik notu kalan 926 m. 78 hükümsüz sayılmaz
    for (const [id, madde] of [["103047", "16"], ["104897", "9"]] as const) expect(hukmuKalmamis(`bedesten_mevzuat:${id}`, madde), id).toBe(true);
    expect(hukmuKalmamis("bedesten_mevzuat:102954", "78")).toBe(false);
    // 657 m. 137 `BÖLÜM`, 2004 m. 1 `BAP`, 298 m. 116 `KESİM`
    for (const [id, madde] of [["102924", "137"], ["102993", "1"], ["103246", "116"]] as const) {
      expect(kenarBasligi(`bedesten_mevzuat:${id}`, madde), id).toBeNull();
      expect(hukmuKalmamis(`bedesten_mevzuat:${id}`, madde), id).toBe(false);
    }
  });

  test("kaynagi_sabit_tohumdur: tohum yenilenirse başlıklar da yeniden üretilir", () => {
    const { depo, commit, dosya, sha256 } = TOHUM;
    expect(veri.kaynak).toEqual({ depo, commit, dosya, sha256, lisans: "CC0-1.0" });
  });

  test("bicim: başlıklar listeye konabilir, sayılar ölçülene yakındır, dosya 1 MB'ı aşmaz", () => {
    const kanunlar = Object.values(veri.kanunlar);
    const hepsi = kanunlar.flatMap(({ b }) => Object.values(b));
    expect(hepsi.filter((b) => b.length < 1 || b.length > 60 || /;|:$|^\s|\s$|\s\s/u.test(b))).toEqual([]);
    expect(kanunlar.length).toBeGreaterThanOrEqual(900);
    expect(hepsi.length).toBeGreaterThanOrEqual(19_000);
    expect(kanunlar.reduce((n, { y }) => n + (y?.length ?? 0), 0)).toBeGreaterThanOrEqual(5_000);
    expect(kanunlar.flatMap(({ b, y }) => (y ?? []).filter((madde) => madde in b))).toEqual([]);
    expect(statSync(join(GATEWAY, "src", "uretilen", "kenar-basliklari.json")).size).toBeLessThanOrEqual(1024 * 1024);
  });

  test("bilinmeyen_kimlik_bos_doner", () => {
    for (const kimlik of ["mevzuat_gov:1.5.6098", "bedesten_mevzuat:1", "bedesten_mevzuat:constructor", "bedesten_xxxxxxx:103273", "103273", ""]) {
      expect(kenarBasligi(kimlik, "344"), kimlik).toBeNull();
      expect(hukmuKalmamis(kimlik, "344"), kimlik).toBe(false);
    }
    for (const madde of ["99999", "constructor", ""]) expect(kenarBasligi("bedesten_mevzuat:103273", madde), madde).toBeNull();
  });
});

describe("sıkıştırılmış kopya", () => {
  const SIKISIK = "../src/uretilen/kenar-basliklari.sikisik.json?raw";
  const okunur = (uretilen as string).replaceAll("\r\n", "\n");
  afterEach(() => {
    vi.doUnmock(SIKISIK);
    vi.restoreAllMocks();
    vi.resetModules();
  });

  test("ayni_metin: açılınca okunur dosyanın baytı baytına aynısıdır", () => {
    const { veri } = JSON.parse(sikisik as string) as { veri: string };
    expect(inflateRawSync(Buffer.from(veri, "base64")).toString("utf-8") === okunur).toBe(true); // `toBe` farklı iki 800 KB'lık metni yazardı
  });

  test("ayni_sonuc: okuyucu her kanunun her maddesinde okunur dosyadakini verir", () => {
    const { kanunlar } = JSON.parse(okunur) as { kanunlar: Record<string, { b: Record<string, string>; y?: string[] }> };
    const farklar: string[] = [];
    let bakilan = 0;
    for (const [id, { b, y = [] }] of Object.entries(kanunlar)) {
      const kimlik = `bedesten_mevzuat:${id}`;
      for (const madde of new Set([...Object.keys(b), ...y, "0"])) {
        bakilan++;
        if (kenarBasligi(kimlik, madde) !== (b[madde] ?? null) || hukmuKalmamis(kimlik, madde) !== y.includes(madde)) farklar.push(`${id} m. ${madde}`);
      }
    }
    expect(farklar).toEqual([]);
    expect(bakilan).toBeGreaterThan(25_000);
  });

  test("ilk_kullanimda_bir_kez_acilir", async () => {
    vi.resetModules();
    const ayristir = vi.spyOn(JSON, "parse");
    const kac = (): number => ayristir.mock.calls.filter(([m]) => m === okunur).length;
    const { kenarBasligi: oku } = await import("../src/kenar-basliklari");
    expect(oku("mevzuat_gov:1.5.6098", "344")).toBeNull(); // kimliği tutmayan soru veriyi açmaz
    expect(ayristir).not.toHaveBeenCalled();
    expect(oku("bedesten_mevzuat:103273", "344")).toBe("Kira bedeli / Belirlenmesi");
    expect(oku("bedesten_mevzuat:103273", "345")).toBe("Kira bedeli / Dava açma süresi ve kararın etkisi");
    expect(kac()).toBe(1);
  });

  // Arama hatayı yakalar ve `yakin_maddeler`siz döner: test/mevzuat-yakin-maddeler.test.ts `uretim_hatasi_aramayi_bozmaz`.
  test("acilamayan_veri_hatadir: başlıksız madde gibi sunulmaz, sonraki soru yeniden dener", async () => {
    vi.resetModules();
    const bozuk = JSON.stringify({ ...JSON.parse(sikisik as string), veri: (JSON.parse(sikisik as string) as { veri: string }).veri.slice(0, 1000) });
    vi.doMock(SIKISIK, () => ({ default: bozuk }));
    const { hukmuKalmamis: kalmamis, kenarBasligi: oku } = await import("../src/kenar-basliklari");
    expect(() => oku("bedesten_mevzuat:103273", "344")).toThrow();
    expect(() => kalmamis("bedesten_mevzuat:103273", "344")).toThrow();
  });
});

test("tohum_yoksa_yazmaz: betik ağa çıkmaz, indirmez, hata verir", () => {
  const dizin = mkdtempSync(join(tmpdir(), "kenar-basliklari-"));
  try {
    const cikti = join(dizin, "cikti.mjs");
    const s = spawnSync(process.execPath, [join(GATEWAY, "scripts", "kenar-basliklari.mjs"), "--onbellek", dizin, "--cikti", cikti], { cwd: GATEWAY, encoding: "utf-8", timeout: 50_000 });
    expect(s.status).toBe(1);
    expect(s.stderr).toMatch(/tohum yok/u);
    expect(existsSync(cikti)).toBe(false);
  } finally {
    rmSync(dizin, { recursive: true, force: true });
  }
}, 300_000);
