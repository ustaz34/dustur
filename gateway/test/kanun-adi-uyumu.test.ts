// Atıfta yazan kanun adı bakılan kanunun adıyla açıkça uyuşmuyor mu (`kanun-adi-uyumu.ts`)? Kuşkuda uyuşmazlık sayılmaz: testlerin çoğu sayılmayan yazımlardır.

import { describe, expect, test } from "vitest";

import { adUyusmazligi, yazilanKanunAdi } from "../src/kanun-adi-uyumu";

const TCK = "TÜRK CEZA KANUNU";
const CMK = "CEZA MUHAKEMESİ KANUNU";
const HMK = "HUKUK MUHAKEMELERİ KANUNU";
const TBK = "TÜRK BORÇLAR KANUNU";
const IS_SAGLIGI = "İŞ SAĞLIĞI VE GÜVENLİĞİ KANUNU";
const YURURLUK = "TÜRK TİCARET KANUNUNUN YÜRÜRLÜĞÜ VE UYGULAMA ŞEKLİ HAKKINDA KANUN";
const TUKETICI = "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN";
const TEROR = "TERÖRLE MÜCADELE KANUNU";
const DONUSUM = "AFET RİSKİ ALTINDAKİ ALANLARIN DÖNÜŞTÜRÜLMESİ HAKKINDA KANUN";
const KIRA = "GAYRİMENKUL KİRALARI HAKKINDA KANUN";

describe("yazilanKanunAdi", () => {
  test.each([
    ["5327 sayılı Türk Ceza Kanunu m. 3", "Türk Ceza Kanunu"],
    ["5327 sayılı Türk Ceza Kanunu'nun 3. maddesi", "Türk Ceza Kanunu"],
    ["26.9.2004 tarihli ve 5327 sayılı Türk Ceza Kanununun 3 üncü maddesinin 2. fıkrası", "Türk Ceza Kanunu"],
    ["5327 S. Türk Ceza Kanunu md 3", "Türk Ceza Kanunu"],
    ["5327 no'lu Türk Ceza Yasası'nın 3. maddesi", "Türk Ceza Yasası"],
    ["m. 3, 5327 sayılı Türk Ceza Kanunu", "Türk Ceza Kanunu"],
    ["5327 SAYILI TÜRK CEZA KANUNU MADDE 3", "TÜRK CEZA KANUNU"],
    ["Türk Ceza Kanunu (5327) m. 3", "Türk Ceza Kanunu"],
    ["TÜRK CEZA KANUNU (5327 SAYILI) MADDE 3", "TÜRK CEZA KANUNU"],
    ["5327 sayılı Tüketicinin Korunması Hakkında Kanun'un 3. maddesi", "Tüketicinin Korunması Hakkında Kanun"],
    ["5327 sayılı Türk Ticaret Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanun m. 5", "Türk Ticaret Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanun"],
    ["5327 sayılı Anayasa m. 3", "Anayasa"],
    ["5327 sayılı Türkiye Cumhuriyeti Anayasası'nın 3. maddesi", "Türkiye Cumhuriyeti Anayasası"],
    ["5327 sayılı Türk Medeni Kanun'un 3. maddesi", "Türk Medeni Kanun"],
    ["5327 sayılı Sentetik Alacakların Tahsil Usulü Hakkındaki Kanun'un 3. maddesi", "Sentetik Alacakların Tahsil Usulü Hakkındaki Kanun"],
    ["5327 SAYILI SENTETİK İŞLERE İLİŞKİN KANUN MADDE 3", "SENTETİK İŞLERE İLİŞKİN KANUN"],
    ["5327 sayılı Sentetik İşlere Dair Yasa'nın 3. maddesi", "Sentetik İşlere Dair Yasa"],
  ])("%s", (soz, ad) => {
    expect(yazilanKanunAdi(soz, "5327")).toBe(ad);
  });

  test.each([
    ["ad yok", "5327 sayılı Kanun m. 3"],
    ["ad yok, başka kanun sonra anılıyor", "5327 sayılı Kanun ve Türk Ceza Kanunu m. 3"],
    ["ad yok, söz «… dair Kanun» diye sürüyor", "5327 sayılı Kanunla bu Kanunun ek ve değişikliklerine dair Kanun m. 3"],
    ["kısaltma", "5327 sayılı TCK m. 3"],
    ["kısaltma adın içinde", "5327 sayılı KDV Kanunu m. 3"],
    ["küçük harfli kısaltma", "5327 sayılı kdv kanunu m. 3"],
    ["büyük harfli metinde kısaltma", "5327 SAYILI ÖTV KANUNU MADDE 3"],
    ["kısaltma ve başka kanun", "5327 sayılı TCK ve Ceza Muhakemesi Kanunu m. 3"],
    ["numara yazmıyor", "Türk Ceza Kanunu m. 3"],
    ["numara başka kanunun", "5237 sayılı Türk Ceza Kanunu m. 3"],
    ["numara daha uzun bir sayının içinde", "15327 sayılı Türk Ceza Kanunu m. 3"],
    ["adla numara arasında madde var", "5327 sayılı Kanunun 3. maddesi, Türk Ceza Kanunu"],
    ["ortası atılmış söz", "5327 sayılı Bazı … Yapılmasına Dair Kanun m. 3"],
    ["boş", ""],
    ...["söz konusu", "mezkûr", "bu", "işbu", "anılan", "ilgili", "özel", "torba", "yürürlükte bulunan", "yukarıda belirtilen", "adı geçen", "sözü edilen"].map((s): [string, string] => ["dolgu sözü", `5327 sayılı ${s} Kanun'un 3. maddesi`]),
    ["dolgu sözü, ekli", "5327 sayılı söz konusu Kanunu'nun 3. maddesi"],
    ["dolgu sözü, yasa", "5327 sayılı mezkûr Yasası'nın 3. maddesi"],
    ["adın sonu eksik yazılmış", "5327 sayılı Türk Ceza Kanunun 3. maddesi"], // «söz konusu Kanunun»dan ayrılmaz
  ])("ad okunmaz: %s", (_ad, soz) => {
    expect(yazilanKanunAdi(soz, "5327")).toBeNull();
  });

  test("uzun ve düşmanca söz süreyi uzatmaz", () => {
    const basla = performance.now();
    for (const soz of ["a ".repeat(4_000), `${"kanun ".repeat(1_300)}(5327`, `5327 sayılı ${"ve ".repeat(2_600)}`, "5327 sayılı ".repeat(660)]) yazilanKanunAdi(soz, "5327");
    expect(performance.now() - basla).toBeLessThan(500);
  });
});

describe("adUyusmazligi", () => {
  test.each<[string, string, string[], string | null]>([
    ["Türk Ceza Kanunu", "5327", [KIRA], "5237"],
    ["Türk Ceza Kanunu", "5271", [CMK], "5237"], // ortak sözcük var, ama ad başka bir kanunun tam adı
    ["Ceza Muhakemesi Kanunu", "5237", [TCK], "5271"],
    ["Türk Medeni Kanunu", "3713", [TEROR], "4721"], // ikisinin de kısaltması TMK
    ["Karayolları Trafik Kanunu", "4925", ["KARAYOLU TAŞIMA KANUNU"], "2918"],
    ["Bankalar Kanunu", "5237", [TCK], null], // adın sahibi yürürlükte değil
    ["Harçlar Kanunu", "5237", [TCK], null], // tabloda olmayan ad
    ["Kira Kanunu", "6570", ["İSTANBUL TAHKİM MERKEZİ KANUNU"], null],
    ["Türk Harçlar Kanunu", "5237", [TCK], null], // ortak olan yalnız «Türk»
    ["Tüketicinin Korunması Hakkındaki Kanun", "5327", [KIRA], "6502"],
  ])("uyuşmuyor: %s, %s", (yazilan, no, adlar, sahibi) => {
    expect(adUyusmazligi(yazilan, no, adlar)).toEqual({ sahibi });
  });

  test.each<[string, string, string, string[]]>([
    ["aynı ad", "Türk Ceza Kanunu", "5237", [TCK]],
    ["büyük harf", "TÜRK CEZA KANUNU", "5237", [TCK]],
    ["küçük harf", "türk ceza kanunu", "5237", [TCK]],
    ["Yasası", "Türk Ceza Yasası", "5237", [TCK]],
    ["eksik ad", "Ceza Kanunu", "5237", [TCK]],
    ["eksik ad, başka kanunun da adına benziyor", "İş Kanunu", "6331", [IS_SAGLIGI]],
    ["eski ad, yeni numara", "Borçlar Kanunu", "6098", [TBK]],
    ["yeni ad, eski numara", "Türk Borçlar Kanunu", "818", ["BORÇLAR KANUNU"]],
    ["eski usul kanununun adı, yeni numara", "Hukuk Usulü Muhakemeleri Kanunu", "6100", [HMK]],
    ["yeni usul kanununun adı, eski numara", "Hukuk Muhakemeleri Kanunu", "1086", ["HUKUK USULÜ MUHAKEMELERİ KANUNU"]],
    ["aynı adlı eski kanun", "Türk Ticaret Kanunu", "6762", ["TÜRK TİCARET KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"]],
    ["tabloda başka numarası olan aynı ad", "Vergi Usul Kanunu", "5432", ["VERGİ USUL KANUNU"]],
    ["yürürlük kanunu kısa yazılmış", "Türk Ticaret Kanunu", "6103", [YURURLUK]],
    ["yaygın ad", "Tüketici Kanunu", "6502", [TUKETICI]],
    ["yaygın ad, tabloda yok", "Kentsel Dönüşüm Kanunu", "6306", [DONUSUM]],
    ["ek farkı", "Çocuğu Koruma Kanunu", "5395", ["ÇOCUK KORUMA KANUNU"]],
    ["yazım hatası", "Türk Cezaa Kanunu", "5237", [TCK]],
    ["ortak tek sözcükte yazım hatası", "Kooparatifler Kanunu", "1163", ["KOOPERATİFLER KANUNU"]],
    ["ortak tek sözcükte harf düşmüş", "Koopratifler Kanunu", "1163", ["KOOPERATİFLER KANUNU"]],
    ["yalnız «Türk»", "Türk Kanunu", "5237", [TCK]],
    ["aynı numaralı iki kanundan biri", "Devlet Memurları Kanunu", "657", ["HARİTA KANUNU", "DEVLET MEMURLARI KANUNU"]],
    ["Anayasa", "Anayasa", "2709", ["TÜRKİYE CUMHURİYETİ ANAYASASI"]],
    ["nitelemeli", "mülga Borçlar Kanunu", "818", ["BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"]],
    ["bakılan kanunun adı bilinmiyor", "Harçlar Kanunu", "492", []],
  ])("sayılmaz: %s", (_ad, yazilan, no, adlar) => {
    expect(adUyusmazligi(yazilan, no, adlar)).toBeNull();
  });
});
