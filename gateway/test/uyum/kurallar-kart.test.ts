// Kuralın `kart` alanı ve ayrı kart onayı (kit spec §6.2, §6.4, §6.5): `scripts/kurallar-kart.mjs` içerik denetimleri; `scripts/kurallar.mjs` `Kart-ozeti`, `--kart-ozet`, `--kart-zorunlu`.
// Biçim (uzunluk, kapalı iş listesi, bilinmeyen alan, kanıtsız yanılgı) şemadadır: esdegerlik.test.ts `kart_sinir_degerleri`. Testler ağa gitmez.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import { parse } from "yaml";

import { Katalog } from "../../src/uyum/tipler";
import { ajvKural, ALT_SUREC_TEST_ZAMAN_ASIMI_MS, calistir, FIKSTUR_KOKU, GATEWAY, geciciDizin, geciciTemizle, oku } from "./yardimci";

type Json = any;

const { sayiYazisi }: { sayiYazisi(n: number): string } = await import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "kural-dogrula", "dogrulama.mjs")).href);
const { kartHatalari, sureler }: { kartHatalari(kural: object): string[]; sureler(metin: string): Array<{ yazilis: string; sure: string; sira: boolean }> } = await import(
  /* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "kurallar-kart.mjs")).href
);

afterAll(geciciTemizle);

/** Kartsız, onaylı kural: fikstür kuralı; yanında başka kural aramasın diye `ilgili` boş. Alıntısı «TEST ALINTISI: bildirim beş iş günü içinde yapılır.», süre parametresi 5 iş günü. */
const K: Json = { ...parse(oku(join(FIKSTUR_KOKU, "kurallar", "kvkk", "kvkk.test.aktarim_bildirimi.yaml"))), ilgili: [] };
const KART: Json = {
  isler: ["barindirma", "veri_paylasma"],
  adim: "Aktarımı beş iş günü içinde bildirin.",
  dayanak: "bildirim beş iş günü içinde yapılır",
  sinama: "İmza tarihi kaydedilir.",
  acik: "Bildirimin biçimi yönetmeliktedir.",
  yanilgi: { yanlis: "İmzanın tek başına yettiğini sanmak", belirti: { yurt_disi_aktarim: true }, kanit: "TEST kanıtı" },
};
const KARTSIZ = K;
const KARTLI: Json = { ...K, kart: KART };

/** Bu kart alanıyla şemaya uyan bir kural; `dayanak` verilmezse kuralın alıntısının tamamıdır. */
const kart = (alan: Json, { alinti = K.dayanaklar[0].alinti, ...ek }: Json = {}): Json => {
  const kural = { ...K, ...ek, dayanaklar: [{ ...K.dayanaklar[0], alinti }], kart: { isler: ["talep_yanitlama"], adim: "Başvuruyu yanıtlayın.", dayanak: alinti, ...alan } };
  if (!ajvKural(kural)) throw new Error(`test kuralı şemaya uymuyor: ${ajvKural.errors!.map((h) => `${h.instancePath}: ${h.message}`).join("; ")}`);
  return kural;
};
const parametre = (deger: unknown, birim: string | null): Json => ({ ad: "sure", deger, birim, olcum_baslangici: null });

describe("kart içerik denetimleri", () => {
  test("kart_dayanagi_alintida_birebir_gecmeli", () => {
    expect(kartHatalari(kart({ dayanak: "alıntıda olmayan söz" }))).toEqual([expect.stringContaining("kart.dayanak")]);
    expect(kartHatalari(kart({ dayanak: "bildirim beş iş günü içinde" }))).toEqual([]);
    expect(kartHatalari(kart({ dayanak: "Bildirim beş iş günü içinde" }))).toEqual([expect.stringContaining("kart.dayanak")]); // birebir: büyük harf bile farktır
    expect(kartHatalari(K)).toEqual([]); // kart isteğe bağlıdır
  });

  test("kart_dayanagi_sozcuk_ortasindan_kesilemez: kesilen ek anlamı döndürür («işlenemez» → «işlene»)", () => {
    const alinti = "Kişisel veriler açık rıza olmaksızın işlenemez. Zafiyet veya siber olayları gecikmeksizin Başkanlığa bildirmek";
    const hatalar = (dayanak: string, metin = alinti) => kartHatalari(kart({ dayanak }, { alinti: metin }));
    for (const dayanak of ["açık rıza olmaksızın işlene", "veya siber olayları gecikmeks", "işisel veriler açık rıza", "eriler açık rıza olmaks"]) expect(hatalar(dayanak), dayanak).toEqual([expect.stringContaining("kart.dayanak: sözcük ya da sayı ortasından kesilmiş")]);
    for (const dayanak of ["açık rıza olmaksızın işlenemez", "açık rıza olmaksızın işlenemez.", "siber olayları gecikmeksizin", alinti]) expect(hatalar(dayanak), dayanak).toEqual([]);
    expect(hatalar("kaydı bir yıl", "Önkaydı bir yıllık sayılır; kaydı bir yıl tutulur")).toEqual([]); // kesik geçtiği yer de olsa bütün geçtiği yer yeter
    const ayrik = "en geç üç gün".normalize("NFD");
    expect(hatalar(ayrik.slice(0, -2), ayrik)).toEqual([expect.stringContaining("kart.dayanak: sözcük ya da sayı ortasından kesilmiş")]); // ayrık yazılmış «ü»nün ortası: «… gu» + iki nokta
  });

  test.each([
    ["En geç on beş gün içinde bildirir.", "beş gün içinde bildirir"],
    ["En geç on\nbeş gün içinde bildirir.", "beş gün içinde bildirir"],
    ["En geç 15 gün içinde bildirir.", "5 gün içinde bildirir"],
    ["Önce beş günde, sonra on beş günde bildirir.", "beş günde bildirir"], // «beş gün» alıntıda da geçer, ama bu parça «on beş»ten kesilmiş
    ["1.500 güne kadar adli para cezası", "500 güne kadar adli"],
    ["Elli bin Türk lirasından az olamaz.", "bin Türk lirasından az"],
    ["30 uncu maddesi uyarınca bildirir.", "uncu maddesi uyarınca"],
    ["Süre en az yüz yirmi gündür.", "Süre en az yüz"],
    ["beş yüz günden bin beş yüz güne kadar", "beş yüz günden bin"],
    ["TS13298 sayılı standarda uygun tutar.", "13298 sayılı standarda uygun"],
  ])("kart_dayanagi_sayiyi_bolemez: «%s» → «%s»", (alinti, dayanak) => {
    expect(kartHatalari(kart({ dayanak }, { alinti }))).toEqual([expect.stringContaining("kart.dayanak: sözcük ya da sayı ortasından kesilmiş")]);
  });

  test("kart_dayanagi_butun_sayiyla_baslar_ve_biter", () => {
    const alinti = "beş yüz günden bin beş yüz güne kadar adli para cezası; süre en çok 1.500";
    for (const dayanak of ["beş yüz günden bin beş yüz", "bin beş yüz güne kadar", "süre en çok 1.500"]) expect(kartHatalari(kart({ dayanak }, { alinti })), dayanak).toEqual([]);
  });

  test("kart_dayanagi_en_az_uc_sozcuktur: daha kısa alıntının tamamı yeter", () => {
    const KISA = [expect.stringContaining("kart.dayanak: en az üç sözcük olmalı")];
    for (const dayanak of ["e", ".", "beş iş", "bildirim"]) expect(kartHatalari(kart({ dayanak })), dayanak).toEqual(KISA);
    expect(kartHatalari(kart({ dayanak: "bildirim – beş" }, { alinti: "Yazılı bildirim – beş iş günü içinde" }))).toEqual(KISA); // tire sözcük değildir
    expect(kartHatalari(kart({ dayanak: "beş iş günü" }))).toEqual([]);
    expect(kartHatalari(kart({ dayanak: "Şifreleme zorunludur." }, { alinti: "Şifreleme zorunludur." }))).toEqual([]);
    expect(kartHatalari(kart({ dayanak: "Şifreleme" }, { alinti: "Şifreleme zorunludur." }))).toEqual(KISA);
  });

  test("kart_dayanagi_tek_alintida_gecmeli: iki maddede geçen sözün hangi maddeye ait olduğu belirsizdir", () => {
    const [ilk] = K.dayanaklar;
    const ikinci = { ...ilk, tr_uri: "tr://kanun/6698/m9/f4", alinti: "TEST: bildirim beş iş günü içinde yapılır ve kaydedilir." };
    const hatalar = (dayanak: string) => kartHatalari({ ...kart({ dayanak }), dayanaklar: [ilk, ikinci] });
    expect(hatalar("bildirim beş iş günü içinde")).toEqual([expect.stringContaining(`kart.dayanak: birden çok alıntıda geçiyor (${ilk.tr_uri}, tr://kanun/6698/m9/f4)`)]);
    expect(hatalar("içinde yapılır ve kaydedilir")).toEqual([]);
  });

  test("kart_istisnanin_alintisina_dayanamaz: kartın maddesi dayanağın adresinden gelir; istisnanın sözü ya da süresi yükümlülüğü kanıtlamaz", () => {
    const istisnalar = [{ dayanak: { ...K.dayanaklar[0], tr_uri: "tr://kanun/6698/m28/f1", alinti: "TEST istisnası on gün içinde ileri sürülür" }, ozet: "TEST istisna özeti" }];
    expect(kartHatalari(kart({ dayanak: "istisnası on gün içinde" }, { istisnalar }))).toEqual([expect.stringContaining("kart.dayanak")]);
    expect(kartHatalari(kart({ adim: "On gün içinde yanıtlayın." }, { istisnalar }))).toEqual([expect.stringContaining("on gün")]);
  });

  test("kart_suresi_alintida_ya_da_parametrede_olmali", () => {
    expect(kartHatalari(kart({ adim: "En geç otuz gün içinde yanıtlayın." }, { alinti: "… en kısa sürede …", parametreler: [] }))).toEqual([expect.stringContaining("otuz gün")]);
    expect(kartHatalari(kart({ adim: "En geç otuz gün içinde yanıtlayın." }, { alinti: "… en geç otuz gün içinde …" }))).toEqual([]);
    expect(kartHatalari(kart({ adim: "En geç 30 gün içinde yanıtlayın." }, { alinti: "…", parametreler: [parametre(30, "gun")] }))).toEqual([]);
    expect(kartHatalari(kart({ adim: "Rıza için iki ayrı kutu ve bir aydınlatma metni koyun." }))).toEqual([]); // «iki ay», «bir ay» değil
  });

  test("kart_suresi_tam_eslesir: «beş gün», ne «on beş gün»ün ne «beş iş günü»nün kanıtıdır; parametrede sayı ve birim birlikte tutar", () => {
    const hatalar = (adim: string, ek: Json) => kartHatalari(kart({ adim }, ek));
    for (const alinti of ["… en geç on beş gün içinde …", "… en geç beş iş günü içinde …", "… en geç 15 gün içinde …"]) {
      expect(hatalar("Beş gün içinde yanıtlayın.", { alinti, parametreler: [] }), alinti).toEqual([expect.stringContaining('"beş gün"')]);
      expect(hatalar("5 gün içinde yanıtlayın.", { alinti, parametreler: [] }), alinti).toEqual([expect.stringContaining('"5 gün"')]);
    }
    const PARAMETRELER: Array<[Json, string, boolean]> = [
      [parametre(5, "gun"), "Beş gün içinde yanıtlayın.", true],
      [parametre(5, "is_gunu"), "Beş iş günü içinde yanıtlayın.", true],
      [parametre(72, "saat"), "Yetmiş iki saat içinde yanıtlayın.", true],
      [parametre(6, "ay"), "6 aydan az olmamak üzere saklayın.", true],
      [parametre(1, "yil"), "Kaydı bir yıl saklayın.", true],
      [parametre(5, "is_gunu"), "Beş gün içinde yanıtlayın.", false],
      [parametre(15, "gun"), "Beş gün içinde yanıtlayın.", false],
      [parametre(5, null), "Beş gün içinde yanıtlayın.", false],
      [parametre(2, "ay"), "İki hafta içinde yanıtlayın.", false],
    ];
    for (const [p, adim, gecer] of PARAMETRELER) expect(hatalar(adim, { alinti: "…", parametreler: [p] }).length, `${p.deger} ${p.birim}: ${adim}`).toBe(gecer ? 0 : 1);
    // aynı metindeki bütün kaynaksız süreler tek iletide sayılır; kaynağı olan sayılmaz
    expect(hatalar("Üç gün içinde yanıtlayın, on yıl saklayın, iki ay sonra silin.", { alinti: "… on yıl …", parametreler: [] })).toEqual([expect.stringContaining('(bulunan: "üç gün", "iki ay")')]);
  });

  test("kart_suresi_yazim_farkiyla_atlatilamaz: büyük harf, satır sonu, bölünmez boşluk, ayrık (NFD) harf", () => {
    const DUZ = "En geç otuz gün içinde yanıtlayın.";
    for (const adim of [DUZ.toLocaleUpperCase("tr"), DUZ.replace("otuz gün", "otuz\ngün"), DUZ.replace("otuz gün", "otuz\u00a0gün"), DUZ.replace("otuz gün", "otuz  gün"), DUZ.normalize("NFD")]) {
      expect(kartHatalari(kart({ adim }, { alinti: "… en kısa sürede …", parametreler: [] })), JSON.stringify(adim)).toEqual([expect.stringContaining('"otuz gün"')]);
      expect(kartHatalari(kart({ adim }, { alinti: "… EN GEÇ OTUZ GÜN İÇİNDE …", parametreler: [] })), JSON.stringify(adim)).toEqual([]);
    }
  });

  test.each<[metin: string, okunan: string[]]>([
    // yazıyla, her büyüklükte; bitişik de
    ["yedi yüz gün adli para cezası", ["yedi yüz gün"]],
    ["yüz yirmi gün içinde", ["yüz yirmi gün"]],
    ["beşyüz günden binbeşyüz güne kadar", ["beşyüz gün", "binbeşyüz gün"]],
    ["iki buçuk yıl", ["iki buçuk yıl"]],
    ["yarım gün", ["yarım gün"]],
    // rakamla
    ["1.500 gün", ["1.500 gün"]],
    ["1,5 yıl", ["1,5 yıl"]],
    ["5 bin gün", ["5 bin gün"]],
    ["30gün", ["30 gün"]],
    // birimi bitişik (resmî metinde de geçer)
    ["otuzgün, on beşgünden, yirmi beşsenelik, üçayda", ["otuz gün", "on beş gün", "yirmi beş yıl", "üç ay"]],
    // birimler
    ["otuz takvim günü, iki takvim ayı ya da bir takvim yılında", ["otuz takvim günü", "iki takvim ayı", "bir takvim yılı"]],
    ["beş işgünü, on iş günlük süre, üç iş gününde", ["beş iş günü", "on iş günü", "üç iş günü"]],
    ["beş sene, iki seneden", ["beş yıl", "iki yıl"]],
    ["15 dakika ve 30 saniye", ["15 dakika", "30 saniye"]],
    // sıra sayısı
    ["otuzuncu günden önce", ["otuzuncu gün"]],
    ["30. gün", ["30. gün"]],
    ["30'uncu veya 30’uncu gün, 20 nci gün", ["30'uncu gün", "30’uncu gün", "20 nci gün"]],
    ["45.günden önce", ["45. gün"]],
    // Markdown vurgusu okunmaz
    ["**on** iş günü, _beş_ gün, `3`–`5` yıl", ["on iş günü", "beş gün", "3 yıl", "5 yıl"]],
    // aralıkta ve seçenekte birim her sayınındır
    ["3-5 gün", ["3 gün", "5 gün"]],
    ["3–5 gün", ["3 gün", "5 gün"]],
    ["3 – 5 iş günü", ["3 iş günü", "5 iş günü"]],
    ["üç ila beş gün", ["üç gün", "beş gün"]],
    ["üç ile beş gün", ["üç gün", "beş gün"]],
    ["500 ilâ 1.500 gün", ["500 gün", "1.500 gün"]],
    ["otuz veya kırk beş gün", ["otuz gün", "kırk beş gün"]],
    ["12, 16 ya da 24 ay", ["16 ay", "24 ay"]], // virgül bağ sayılmaz: «%25, 2022 yılı»
    ["iki ve üç yıl", ["iki yıl", "üç yıl"]],
    ["en az iki, en çok beş yıl", ["iki yıl", "beş yıl"]],
    ["en az bir en fazla üç yıl", ["bir yıl", "üç yıl"]],
    ["beş (5) iş günü", ["beş iş günü", "5 iş günü"]],
    // süre değil
    ["iki ayrı kutu ve bir aydınlatma metni", []],
    ["bir ayırt edici, iki ayık, üç aynı, dört ayar, beş aykırı, iki günlü", []],
    ["bir güncelleme, iki gündem, üç yıldız, dört saatli, beş gündüz, altı yıldırım, yedi aydın", []],
    ["bir senedi, iki senedin, üç seneti, dört senetten", []], // borç senedi
    ["2026 yılı ve 2027 yılında", []], // takvim yılı
    ["onay verin, bir onayı bekleyin, binaya girin, biraya bakın", []], // on+ay, bin+ay, bir+ay
    ["yüz yüze görüşün, birinci bende bakın", []],
    ["5 inci ve 6 ncı maddeler", []],
    // sayı değil: «belli», «elli» ile biter
    ["belli bir gün", ["bir gün"]],
    // aralık değil: sayının kendi adı var; tarih
    ["üç kanaldan alın ve beş gün bekleyin", ["beş gün"]],
    ["13/12/1960 gün ve 160 sayılı", ["1960 gün"]],
  ])("sure_her_yazimiyla_okunur: %s", (metin, okunan) => expect(sureler(metin).map((s) => s.yazilis)).toEqual(okunan));

  test("birim_cekimleriyle_okunur: çoğul, iyelik («45 gününüz var»), hal, «-lik», «-ki», ek-fiil («süre 45 günse»)", () => {
    const CEKIMLER = {
      gün: ["gün", "günü", "güne", "günde", "günden", "günün", "günle", "gününe", "gününden", "günlük", "günlüğüne", "günler", "günlerinde", "günündeki", "gününüz", "gününüzü", "günümüz", "gündür", "günse", "gündü", "günken", "günmüş", "günlükse", "günlüktü"],
      ay: ["ay", "ayı", "aya", "ayda", "aydan", "ayın", "ayında", "aylık", "aylığı", "aylar", "ayıyla", "ayınız", "ayımız", "aydır", "aysa", "aydı", "ayken", "aymış", "aylıksa"],
      yıl: ["yıl", "yılı", "yıla", "yılda", "yıldan", "yılın", "yılında", "yıllık", "yıllığına", "yılındaki", "yılınız", "yıldır", "yılsa", "yıldı"],
      saat: ["saat", "saati", "saate", "saatte", "saatten", "saatlik", "saatiniz", "saattir", "saatse", "saatti", "saatken"],
      hafta: ["hafta", "haftayı", "haftaya", "haftada", "haftadan", "haftanın", "haftayla", "haftalık", "haftası", "haftanız", "haftadır", "haftaysa", "haftaydı", "haftayken", "haftaymış"],
      dakika: ["dakika", "dakikayı", "dakikada", "dakikanın", "dakikalık", "dakikanız", "dakikaysa"],
      saniye: ["saniye", "saniyeden", "saniyelik", "saniyeniz", "saniyeyse"],
    };
    for (const [ad, sozcukler] of Object.entries(CEKIMLER)) for (const sozcuk of sozcukler) expect(sureler(`üç ${sozcuk} içinde`).map((s) => s.yazilis), sozcuk).toEqual([`üç ${ad}`]);
    for (const sozcuk of ["sene", "seneyi", "seneye", "seneden", "senelik", "senedir", "seneniz", "seneyse", "seneydi"]) expect(sureler(`üç ${sozcuk} içinde`).map((s) => s.yazilis), sozcuk).toEqual(["üç yıl"]);
  });

  test("sayi_sozcukleri_tam: parametreden yazılan her sayı (1–100) metinde okunur, sıra sayısı köküne bağlanır", () => {
    for (let n = 1; n <= 100; n++) {
      const yazilis = `${sayiYazisi(n)} gün`;
      expect(sureler(yazilis)).toEqual([{ yazilis, sure: `${sayiYazisi(n).replace(" ", "")} gün`, sira: false }]);
    }
    const SIRA = {
      bir: "birinci", iki: "ikinci", üç: "üçüncü", dört: "dördüncü", beş: "beşinci", altı: "altıncı", yedi: "yedinci", sekiz: "sekizinci", dokuz: "dokuzuncu", on: "onuncu",
      yirmi: "yirminci", otuz: "otuzuncu", kırk: "kırkıncı", elli: "ellinci", altmış: "altmışıncı", yetmiş: "yetmişinci", seksen: "sekseninci", doksan: "doksanıncı", yüz: "yüzüncü", bin: "bininci",
    };
    for (const [sayi, sira] of Object.entries(SIRA)) expect(sureler(`${sira} gün`)).toEqual([{ yazilis: `${sira} gün`, sure: `${sayi} gün`, sira: true }]);
  });

  test("kart_suresi_yuz_ve_ustunde_de_aranir: sayı bütün okunur, parçası kanıt değildir", () => {
    const hatalar = (adim: string, alinti: string) => kartHatalari(kart({ adim }, { alinti, parametreler: [] }));
    const CEZA = "… beş yüz günden bin beş yüz güne kadar adli para cezası …";
    expect(hatalar("Yedi yüz gün adli para cezası vardır.", CEZA)).toEqual([expect.stringContaining('(bulunan: "yedi yüz gün")')]);
    expect(hatalar("Yedi yüz gün adli para cezası vardır.", CEZA.replace("beş yüz günden", "yedi yüz günden"))).toEqual([]);
    expect(hatalar("Bin beş yüz güne kadar adli para cezası vardır.", CEZA)).toEqual([]);
    for (const parca of ["Yüz gün", "Beş gün", "Bin gün", "Beş yüz takvim günü"]) expect(hatalar(`${parca} bekleyin.`, CEZA), parca).toHaveLength(1);
    expect(hatalar("Yüz yirmi gün içinde yanıtlayın.", "… yirmi gün içinde …")).toEqual([expect.stringContaining('(bulunan: "yüz yirmi gün")')]);
    expect(hatalar("Yirmi gün içinde yanıtlayın.", "… yüz yirmi gün içinde …")).toEqual([expect.stringContaining('(bulunan: "yirmi gün")')]);
  });

  test.each(["3-5 gün", "3–5 gün", "üç ila beş gün", "üç ile beş gün"])("kart_araliginin_iki_ucu_da_aranir: %s", (aralik) => {
    const hatalar = (...parametreler: Json[]) => kartHatalari(kart({ adim: `Yanıtı ${aralik} içinde verin.` }, { alinti: "…", parametreler }));
    const [alt, ust] = aralik.startsWith("3") ? ["3 gün", "5 gün"] : ["üç gün", "beş gün"];
    expect(hatalar(parametre(3, "gun"), { ...parametre(5, "gun"), ad: "azami" })).toEqual([]);
    expect(hatalar(parametre(5, "gun"))).toEqual([expect.stringContaining(`(bulunan: "${alt}")`)]);
    expect(hatalar(parametre(3, "gun"))).toEqual([expect.stringContaining(`(bulunan: "${ust}")`)]);
  });

  test("kart_suresinin_sira_sayisi_tek_yonlu_kanitlanir: «otuzuncu gün»ü «otuz gün» kanıtlar; «ayın yirminci günü» ise «yirmi gün»ü kanıtlamaz", () => {
    const hatalar = (sinama: string, alinti: string, parametreler: Json[] = []) => kartHatalari(kart({ sinama }, { alinti, parametreler }));
    const SURE = "… en geç otuz gün içinde …";
    for (const sinama of ["Otuzuncu günden önce uyarı üretilir.", "Yirmi dördüncü saatte ve 24. saatte uyarı üretilir.", "24'üncü saatte, 24’üncü saatte ve 24 üncü saatte uyarı üretilir."]) expect(hatalar(sinama, SURE, [parametre(24, "saat")]), sinama).toEqual([]);
    expect(hatalar("Ellinci günden önce uyarı üretilir.", SURE)).toEqual([expect.stringContaining('kart.sinama: süre kuralın alıntılarında ya da parametrelerinde yok (bulunan: "ellinci gün")')]);

    const TARIH = "… izleyen ayın yirminci günü akşamına kadar …";
    expect(hatalar("Ayın yirminci gününden önce uyarı üretilir.", TARIH)).toEqual([]);
    expect(hatalar("Yirmi gün içinde uyarı üretilir.", TARIH)).toEqual([expect.stringContaining('(bulunan: "yirmi gün")')]);
  });

  test("kart_suresi_yazim_farkiyla_reddedilmez: bitişik ve ayrı sayı, «işgünü», «sene»; rakam ile yazı ise eşleşmez", () => {
    const hatalar = (adim: string, alinti: string) => kartHatalari(kart({ adim }, { alinti, parametreler: [] }));
    const CIFTLER = [
      ["… beş işgünü içinde …", "Beş iş günü içinde bildirin."],
      ["… beş iş günü içinde …", "Beş işgünü içinde, yani beş iş günlük sürede bildirin."],
      ["… beşyüz günden binbeşyüz güne kadar …", "Beş yüz günden bin beş yüz güne kadar adli para cezası vardır."],
      ["… beş yıl saklanır …", "Beş sene saklayın."],
      ["… ayın yirmibeşinci günü akşamına kadar …", "Ayın yirmi beşinci gününe kadar bildirin."],
    ] as const;
    for (const [alinti, adim] of CIFTLER) expect(hatalar(adim, alinti), adim).toEqual([]);
    expect(hatalar("5 iş günü içinde bildirin.", "… beş iş günü içinde …")).toEqual([expect.stringContaining('(bulunan: "5 iş günü")')]);
  });

  test.each([
    ["İmzadan sonra on iş günlük süre içinde Kuruma bildirin.", "on iş günü"],
    ["İmzadan sonra **on** iş günü içinde Kuruma bildirin.", "on iş günü"],
    ["Kaydı beş sene saklayın.", "beş yıl"],
    ["Başvuruyu 45.günden önce yanıtlayın.", "45. gün"],
    ["Süre 45. Gün sonunda biter.", "45. gün"], // rakamdan sonraki nokta cümle bitirmez
    ["Başvuruyu yanıtlamak için 45 gününüz var.", "45 gün"],
    ["Süre 45 günse hemen yanıtlayın.", "45 gün"],
  ])("kaynaksiz_sure_yazimiyla_gizlenemez: %s", (adim, sure) => {
    expect(kartHatalari(kart({ adim }))).toEqual([expect.stringContaining(`kart.adim: süre kuralın alıntılarında ya da parametrelerinde yok (bulunan: "${sure}"); rakam yalnız rakamla, yazı yalnız yazıyla eşleşir`)]);
  });

  /** Metinlerdeki okunabilir sürelerin hepsini kanıtlar: hata yalnız okunamayan sayıdan gelsin. */
  const HEPSI_KAYNAKLI: Json[] = [[2, "yil"], [5, "gun"], [16, "ay"], [24, "ay"], [30, "gun"], [48, "saat"]].map(([deger, birim], i) => ({ ...parametre(deger, birim as string), ad: `sure_${i}` }));
  const okunamayan = (metin: string, alan = "adim") => kartHatalari(kart({ [alan]: metin }, { alinti: "…", parametreler: HEPSI_KAYNAKLI }));

  test.each([
    ["Trafik bilgisini en az beş ve en çok iki yıl saklayın.", "beş"],
    ["Trafik bilgisini asgari altı, azami iki yıl saklayın.", "altı"],
    ["Trafik bilgisini beşten iki yıla kadar saklayın.", "beş"],
    ["Başvuruyu 45-günlük süre içinde yanıtlayın.", "45"],
    ["Kaydı iki tam yıl saklayın.", "iki"],
    ["Uyarıyı 24/48 saat içinde gönderin.", "24"],
    ["Kaydı 30+ gün saklayın.", "30"],
    ["Kaydı üçer ay saklayın.", "üç"],
    ["Kaydı dörder ay saklayın.", "dört"],
    ["Kaydı 12, 16 ya da 24 ay saklayın.", "12"],
    ["Kaydı «30» gün saklayın.", "30"],
    ["Kaydı 3..5 gün saklayın.", "3"],
    ["Kaydı 3 … 5 gün saklayın.", "3"],
    ["Kaydı 3 ... 5 gün saklayın.", "3"],
    ["Yanıtı üçle beş gün arasında verin.", "üç"],
    ["Yanıtı ikiyle beş gün arasında verin.", "iki"],
    ["Kaydı en az bir ve en çok ikiyıl saklayın.", "bir"],
    ["Kaydı 3'ten en çok beş tam güne kadar saklayın.", "3"], // sayının eki sözcük sayılmaz
    // sıra sayısı da sayıdır
    ["Kararı üçüncü tam günde bildirin.", "üçüncü"],
    ["Uyarıyı 45. takip eden günde üretin.", "45."],
    ["6 ncı maddeye göre 30 gün içinde yanıtlayın.", "6 ncı"],
  ])("okunamayan_sure_reddedilir: %s", (metin, sayi) => {
    for (const alan of ["adim", "sinama", "acik"]) expect(okunamayan(metin, alan)).toEqual([expect.stringContaining(`kart.${alan}: okunamayan süre: "${sayi}" («${metin}»)`)]);
  });

  test("okunamayan_sure_ayni_cumlede_dort_sozcuk_icinde_aranir", () => {
    // ileti yalnız sayının geçtiği cümleyi, yazıldığı gibi gösterir
    for (const metin of ["Kimliği doğrulayın. Kaydı İKİ tam yıl saklayın. Sonra silin.", "Kimliği doğrulayın!\nKaydı İKİ tam yıl\nsaklayın.\n"]) {
      expect(okunamayan(metin), metin).toEqual([expect.stringContaining('okunamayan süre: "iki" («Kaydı İKİ tam yıl saklayın.»)')]);
    }
    // tanımlık «bir» de sayılır: ileti nasıl düzeltileceğini söyler
    expect(okunamayan("Ödeme kayıtlarını yurt içindeki bir sunucuda iki yıl boyunca saklayın.")).toEqual([expect.stringMatching(/okunamayan süre: "bir" .*; "bir" tanımlıksa çıkarın$/)]);
    for (const metin of [
      "Beş kanalda tek tip form yıl boyunca kullanılır.", // arada dört sözcük
      "Kaydı iki vb. tam yıl saklayın.", // küçük harfle süren cümle bitmemiştir
    ]) expect(okunamayan(metin), metin).toHaveLength(1);
    for (const metin of [
      "Beş kanalda tek tip kayıt formu yıl boyunca kullanılır.", // arada beş sözcük
      "İki kanal açın. Yanıtı 30 gün içinde verin.", // başka cümle
      "6 ncı maddeye uyun (iki kanal). Yanıtı 30 gün içinde verin.", // başka cümle; «).» de cümle bitirir
      "2026'da 30 gün içinde yanıtlayın.", // takvim yılı
      "Bir içerik hukuka aykırı bulunursa ayrı kaydedin; bir güncelleme yayımlayın.", // zaman birimi değil
      "Onay kutusunu aynı gün gösterin, yüzde hesabını ay sonunda yapın.", // sayı değil: «onay», «yüzde»
    ]) expect(okunamayan(metin), metin).toEqual([]);
  });

  test("sure_taramasi_dogrusaldir: kötü niyetli 10.000 karakterlik satır 20 kat uzayınca süre karesel büyümez", () => {
    const olc = (parca: string, uzunluk: number): number => {
      const metin = `${parca.repeat(Math.ceil(uzunluk / parca.length))}x`;
      const kural = { ...KARTLI, kart: { ...KART, adim: metin } }; // şema sınırını (220) bilerek aşar
      const t0 = performance.now();
      kartHatalari(kural);
      return performance.now() - t0;
    };
    for (const parca of ["bir ", "bir", "1", "1.", "3-", "üç ila ", "beş (", "en çok ", "otuz gün ", "' ", "bir x ", "bir ((", "beş ayının", "ının", "1 a. ", "** "]) {
      expect(olc(parca, 10_000), `${parca} × 10.000`).toBeLessThan(500);
      expect(olc(parca, 200_000), `${parca} × 200.000`).toBeLessThan(2_000); // karesel tarama burada onlarca saniye sürerdi
    }
    // ek zinciri: iki türlü bölünebilen bir ek burada üstel sürerdi (24 yinelemede 2^24 deneme, saniyeler)
    for (const ek of ["ının", "ını", "ımız", "ünüz", "lık", "lar", "la", "da", "dan", "dır", "dı", "ydı", "yken", "ysa", "sın"]) {
      expect(olc(`1 ay${ek.repeat(24)}x `, 1), ek).toBeLessThan(500);
      expect(olc(`1 ay${ek.repeat(40_000)}x `, 1), `${ek} × 40.000`).toBeLessThan(2_000);
    }
  });

  test.each(["Bu tasarım uygundur.", "Bu yeterlidir.", "Böylece sorun olmaz.", "Ceza almazsınız.", "Ceza gelmez.", "Ceza çıkmaz.", "Bkz. https://ornek.org", "Bkz. http://ornek.org", "Bkz. www.ornek.org", "Bkz. tr://kanun/6698/m5"])("kart_sonuc_cumlesi_ve_adres_tasimaz: %s", (s) => {
    for (const adim of [s, s.toLocaleUpperCase("tr")]) expect(kartHatalari(kart({ adim })), adim).toEqual([expect.stringContaining("kart.adim: sonuç cümlesi ya da adres")]);
  });

  test("sure_ve_sonuc_cumlesi_sinama_ve_acikta_da_aranir_yanilgida_aranmaz: yanlış inanış zaten yanlış süreyi ya da sonucu söyler", () => {
    for (const alan of ["adim", "sinama", "acik"]) {
      expect(kartHatalari(kart({ [alan]: "Kırk gün beklenir." })), alan).toEqual([expect.stringContaining(`kart.${alan}: süre`)]);
      expect(kartHatalari(kart({ [alan]: "Bu tasarım uyumludur." })), alan).toEqual([expect.stringContaining(`kart.${alan}: sonuç cümlesi`)]);
    }
    const yanilgi = { yanlis: "«Kırk gün beklemek yeterlidir» sanmak", belirti: { kisisel_veri: true }, kanit: "TEST kanıtı: https://ornek.org" };
    expect(kartHatalari(kart({ yanilgi }))).toEqual([]);
  });

  test("kart_metninde_calisma_notu_reddedilir", () => {
    expect(kartHatalari(kart({ acik: "TODO: süre yönetmelikte" }))).toEqual([expect.stringContaining("çalışma notu")]);
    // kartın bütün metinleri
    const NOT = "İnceleme notu: doğrulanacak";
    const yanilgi = { yanlis: "x", belirti: { kisisel_veri: true }, kanit: "x" };
    const KARTLAR: Record<string, Json> = {
      "kart.adim": { adim: NOT },
      "kart.sinama": { sinama: NOT },
      "kart.acik": { acik: NOT },
      "kart.yanilgi.yanlis": { yanilgi: { ...yanilgi, yanlis: NOT } },
      "kart.yanilgi.kanit": { yanilgi: { ...yanilgi, kanit: NOT } },
    };
    for (const [yer, alan] of Object.entries(KARTLAR)) expect(kartHatalari(kart(alan)), yer).toEqual([expect.stringContaining(`${yer}: ajana giden metinde çalışma notu var (bulunan: "İnceleme notu")`)]);
    expect(kartHatalari(kart({}, { alinti: `Alıntı. ${NOT}` }))).toEqual([expect.stringContaining("kart.dayanak: ajana giden metinde çalışma notu var")]);
  });
});

describe("kart onayı ve seçenekler", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  /** Kural dosyasını yazıp `--ozet` ya da `--kart-ozet` çalıştırır. */
  const komut = (secenek: string, kural: Json) => {
    const yol = join(geciciDizin(), "kural.yaml");
    writeFileSync(yol, JSON.stringify(kural), "utf-8"); // JSON geçerli YAML'dır
    return calistir(secenek, yol);
  };
  /** Komutun yazdığı özet. Başarısız komut testi burada düşürür: iki boş çıktı «aynı özet» sayılmasın. */
  const ozetOku = (secenek: string, kural: Json): string => {
    const { stdout, stderr } = komut(secenek, kural);
    expect(stderr).toBe("");
    expect(stdout).toMatch(/^[0-9a-f]{64}\n$/);
    return stdout.trim();
  };
  const ozet = (kural: Json): string => ozetOku("--ozet", kural);
  const kartOzet = (kural: Json): string => ozetOku("--kart-ozet", kural);

  /** Yalnız bu kuralı (ve verildiyse notunu) taşıyan kökte betiği koşar: fikstür kökündeki öbür kuralların hataları karışmasın. */
  const derle = (kural: Json, not: string | null, ...secenekler: string[]) => {
    const kok = geciciDizin();
    const yol = join(kok, "kurallar", kural.alan, kural.kimlik);
    mkdirSync(dirname(yol), { recursive: true });
    writeFileSync(`${yol}.yaml`, JSON.stringify(kural), "utf-8");
    if (not !== null) writeFileSync(`${yol}.inceleme.md`, not, "utf-8");
    return { ...calistir("--kok", kok, ...secenekler), cikti: join(kok, "gateway", "src", "uretilen", "kurallar.json") };
  };
  const hataSayisi = (stderr: string): number => Number(/kurallar derlenemedi \((\d+) hata\)/.exec(stderr)?.[1] ?? Number.NaN);

  /** Kuralın hukuki onayını taşıyan not; kart satırları altına eklenir. */
  const notYaz = (kural: Json, ...kartSatirlari: string[]): string => ["# İnceleme: TEST", "", `Kural-ozeti: ${ozet(kural)}`, "", "## Karar: onay", "", ...kartSatirlari, ""].join("\n");
  const kartOnayi = (kural: Json): string[] => ["## Kart: onay", `Kart-ozeti: ${kartOzet(kural)}`];

  test("kart_kural_ozetini_degistirmez", () => expect(ozet({ ...K, kart: KART })).toBe(ozet(K)));

  test("kart_ozeti_kural_ozetine_bagli", () => {
    const yeniAdim = { ...K, kart: { ...KART, adim: "Başka bir cümle." } };
    const yeniMetin = { ...K, yukumluluk: "Başka metin.", kart: KART };
    expect(kartOzet(yeniAdim)).not.toBe(kartOzet({ ...K, kart: KART }));
    expect(ozet(yeniAdim)).toBe(ozet(K)); // hukuki onay düşmez
    expect(kartOzet(yeniMetin)).not.toBe(kartOzet({ ...K, kart: KART })); // kural değişince kart onayı da düşer
  });

  test("kart_ozeti_tarifi: README'deki tarif birebir (sıralı anahtarlar, boşluksuz JSON, sha256); durum ve doğrulama alanları kart onayını da düşürmez", () => {
    const kural = { ...K, kart: { isler: ["silme", "saklama"], dayanak: "bildirim beş iş günü", adim: "Şunu yapın." } };
    const kanonik = `{"kart":{"adim":"Şunu yapın.","dayanak":"bildirim beş iş günü","isler":["silme","saklama"]},"kural_ozeti":"${ozet(K)}"}`;
    const beklenen = createHash("sha256").update(kanonik, "utf-8").digest("hex");
    expect(kartOzet(kural)).toBe(beklenen);
    const yenilenen = { ...kural, durum: "kaynak_dogrulandi", dayanaklar: [{ ...K.dayanaklar[0], metin_sha256: "c".repeat(64), dogrulama_tarihi: "2026-12-10", dogrulama_kaynagi: "bedesten" }] };
    expect(kartOzet(yenilenen)).toBe(beklenen);
  });

  test("kart_ozet_komutu_kartsiz_kuralda_hata_verir: kartı olmayan kural için özet yazdırılmaz", () => {
    const sonuc = komut("--kart-ozet", KARTSIZ);
    expect(sonuc).toMatchObject({ status: 1, stdout: "", stderr: expect.stringContaining("kart alanı yok") });
    // iki özet birden istenirse hangisinin yazıldığı belli olmazdı
    const yol = join(geciciDizin(), "kural.yaml");
    writeFileSync(yol, JSON.stringify(KARTLI), "utf-8");
    expect(calistir("--ozet", yol, "--kart-ozet", yol)).toMatchObject({ status: 1, stdout: "", stderr: expect.stringContaining("birlikte verilemez") });
  });

  test("kart_onayli_kural_derlenir_ve_kart_kataloga_girer", () => {
    const sonuc = derle(KARTLI, notYaz(KARTLI, ...kartOnayi(KARTLI)));
    expect(sonuc).toMatchObject({ status: 0, stderr: "" });
    const katalog = Katalog.parse(JSON.parse(readFileSync(sonuc.cikti, "utf-8")));
    expect(katalog.kurallar.map((k) => k.kart)).toEqual([KART]);
  });

  test.each<[hal: string, satirlar: (ozeti: string) => string[], ileti: string, hata: number]>([
    ["satır yok", () => [], "'Kart-ozeti: <sha256>' satırı yok", 2],
    ["iki satır", (o) => ["## Kart: onay", `Kart-ozeti: ${o}`, `Kart-ozeti: ${o}`], "2 'Kart-ozeti:' satırı var", 1],
    ["iki karar", (o) => ["## Kart: duzelt", "## Kart: onay", `Kart-ozeti: ${o}`], "2 '## Kart:' satırı var", 1],
    ["## Kart: duzelt", (o) => ["## Kart: duzelt", `Kart-ozeti: ${o}`], 'bulunan: "## Kart: duzelt"', 1],
    ["eski özet", () => ["## Kart: onay", `Kart-ozeti: ${kartOzet({ ...KARTLI, kart: { ...KART, adim: "Önceki cümle." } })}`], "Kart-ozeti kuralla uyuşmuyor", 1],
    ["biçimsiz özet", (o) => ["## Kart: onay", `Kart-ozeti: ${o.toUpperCase()}`], "Kart-ozeti 64 haneli küçük harfli onaltılık olmalı", 1],
    ["kod bloğunda", (o) => ["```markdown", "## Kart: onay", `Kart-ozeti: ${o}`, "```"], "'## Kart: onay' satırı yok", 2],
    ["dalgalı çitli kod bloğunda", (o) => ["~~~ `örnek`", "## Kart: onay", `Kart-ozeti: ${o}`, "~~~~"], "'## Kart: onay' satırı yok", 2],
    ["iç içe çitli kod bloğunda", (o) => ["````", "```", "## Kart: onay", `Kart-ozeti: ${o}`, "```", "````"], "'## Kart: onay' satırı yok", 2],
    // satır başındaki «```x```» çit değil satır içi koddur; çit sanılırsa asıl bloğun açılışı kapanış sayılır ve içindeki onay görünür olur
    ["satır içi kodun ardındaki kod bloğunda", (o) => ["```x``` satır içi koddur.", "", "```", "## Kart: onay", `Kart-ozeti: ${o}`, "```"], "'## Kart: onay' satırı yok", 2],
    ["karışık çitle kapanmış sanılan kod bloğunda", (o) => ["```", "kod", "```~~", "## Kart: onay", `Kart-ozeti: ${o}`, "```"], "'## Kart: onay' satırı yok", 2],
    ["çiti yalnız CR'den sonra başlayan kod bloğunda", (o) => ["Örnek:\r```", "## Kart: onay", `Kart-ozeti: ${o}`, "```"], "'## Kart: onay' satırı yok", 2],
    ["madde imiyle açılan kod bloğunda", (o) => [`Kart-ozeti: ${o}`, "", "- ```", "", "  ## Kart: onay", "  ```"], "'## Kart: onay' satırı yok", 1],
    ["girintili onay", (o) => ["   ## Kart: onay", `Kart-ozeti: ${o}`], "'## Kart: onay' satırı yok (satır başında, kod bloğunun dışında olmalı)", 1],
    ["girintili özet", (o) => ["## Kart: onay", ` Kart-ozeti: ${o}`], "'Kart-ozeti: <sha256>' satırı yok (satır başında, kod bloğunun dışında olmalı)", 1],
    ["kapanmayan kod bloğunda", (o) => ["```", "## Kart: onay", `Kart-ozeti: ${o}`], "'## Kart: onay' satırı yok", 2],
    ["kod bloğunda ikinci karar", (o) => ["```", "## Kart: duzelt", "```", "## Kart: onay", `Kart-ozeti: ${o}`], "2 '## Kart:' satırı var", 1],
    ["girintili ikinci karar", (o) => ["   ## Kart: duzelt", "## Kart: onay", `Kart-ozeti: ${o}`], "2 '## Kart:' satırı var", 1],
    ["boşluğu fazla ikinci karar", (o) => ["##  Kart: duzelt", "## Kart: onay", `Kart-ozeti: ${o}`], "2 '## Kart:' satırı var", 1],
    ["sekmeli ikinci karar", (o) => ["##\tKart: duzelt", "## Kart: onay", `Kart-ozeti: ${o}`], "2 '## Kart:' satırı var", 1],
  ])("kart_onayi_guncel_olmali: %s", (_hal, satirlar, ileti, hata) => {
    const sonuc = derle(KARTLI, notYaz(KARTLI, ...satirlar(kartOzet(KARTLI))));
    expect(sonuc).toMatchObject({ status: 1, stderr: expect.stringContaining("Kart-ozeti") });
    expect(sonuc.stderr).toContain(ileti);
    expect(hataSayisi(sonuc.stderr)).toBe(hata);
    expect(existsSync(sonuc.cikti)).toBe(false);
  });

  test.each([
    ["yorum", "<!-- eski karar"],
    ["satır ortasında yorum", "Metin <!-- açıklama"],
    ["satır içi kodda yorum", "Nottaki `<!--` işareti kaldırıldı."],
    ["etiket", "<div hidden>"],
    ["girintili kapanış etiketi", "   </details>"],
    ["bildirim", "<!DOCTYPE html>"],
    ["işlem yönergesi", "<?php"],
    ["Türkçe harfli etiket", "<özet>"],
  ])("inceleme_notunda_html_olamaz: %s", (_ad, satir) => {
    const sonuc = derle(KARTLI, notYaz(KARTLI, ...kartOnayi(KARTLI), "", "Metin.", satir));
    expect(sonuc).toMatchObject({ status: 1, stderr: expect.stringContaining(".inceleme.md satır 11: HTML yorumu ve etiketi olamaz; yorumu ya da yer tutucuyu silin, içerik taşıyan satırı `<` ile başlatmayın") });
    expect(hataSayisi(sonuc.stderr)).toBe(1);
    expect(existsSync(sonuc.cikti)).toBe(false);
  });

  test("inceleme_notunda_html_olamaz: kod bloğunda da, taslağın notunda da; bütün satırlar tek iletide", () => {
    const not = notYaz(KARTLI, ...kartOnayi(KARTLI), "", "```html", "<pre>", "```", "Metin <!-- x -->");
    for (const durum of [KARTLI.durum, "taslak"]) {
      const sonuc = derle({ ...KARTLI, durum }, not);
      expect(sonuc, durum).toMatchObject({ status: 1, stderr: expect.stringContaining("satır 11, 13: HTML yorumu ve etiketi olamaz") });
      expect(hataSayisi(sonuc.stderr), durum).toBe(1);
    }
  });

  test("html_sayilmayan_isaret_reddedilmez: satır içi koddaki ya da satır ortasındaki `<kimlik>`, karşılaştırma, dört boşluk", () => {
    const SATIRLAR = ["`<kimlik>` satır içi koddur.", "Dosya <kimlik> ile başlar, 5 < 6.", "<6 ay> süre değildir.", "< tek başına", "", "    <div>"];
    expect(derle(KARTLI, notYaz(KARTLI, ...kartOnayi(KARTLI), "", ...SATIRLAR))).toMatchObject({ status: 0, stderr: "" });
  });

  // girintili çit liste maddesindedir ve madde bitince kapanır: ekranda ikinci çit yeni bir blok açar, notun kalanı koda düşer
  test.each<[hal: string, once: string[], satir: number]>([
    ["içeriği girintisiz", ["1. Sorgu:", "   ```sql", "SELECT 1", "   ```", ""], 9],
    ["maddeden sonra ikinci çit", ["- madde", "  ```", "  kod", "", "Metin", "```"], 11],
    ["kapanışı az girintili", ["1. Sorgu:", "   ~~~", "   kod", "  ~~~", ""], 10],
  ])("siniri_belirsiz_kod_blogu_reddedilir: %s", (_hal, once, satir) => {
    const sonuc = derle(KARTLI, notYaz(KARTLI, ...once, ...kartOnayi(KARTLI), "```"));
    expect(sonuc).toMatchObject({ status: 1, stderr: expect.stringContaining(`.inceleme.md satır ${satir}: kod bloğunun nerede bittiği belli değil; bloğu kapatın ve bütün satırlarını çiti kadar girintileyin, çiti madde imiyle aynı satırda açmayın`) });
    expect(sonuc.stderr).toContain("'## Kart: onay' satırı yok"); // sonrası okunmaz
    expect(hataSayisi(sonuc.stderr)).toBe(3);
    expect(existsSync(sonuc.cikti)).toBe(false);
  });

  test("kod_blogunun_ardindaki_onay_gecer: blok kendi çitiyle kapanır, sonrası okunur", () => {
    const [karar, ozeti] = kartOnayi(KARTLI) as [string, string];
    const BLOKLAR = [
      ["```", "örnek", "  ```"],
      ["~~~", "```", "~~~~"],
      ["```js", "örnek", "``` "],
      ["```uzun kod``` satır başında, `kod` satır içinde."],
      ["1. Sorgu:", "   ```sql", "   SELECT 1", "", "\tsekmeli", "   ```"], // girintisi temiz: liste maddesinde de dışında da aynı yerde biter
    ];
    for (const blok of BLOKLAR) expect(derle(KARTLI, notYaz(KARTLI, ...blok, "", karar, ozeti)), blok.join(" ")).toMatchObject({ status: 0, stderr: "" });
    expect(derle(KARTLI, notYaz(KARTLI, karar, "Gerekçe.", ozeti))).toMatchObject({ status: 0, stderr: "" }); // özet gerekçenin altında da sayılır
  });

  test.each<[hal: string, madde: string, bulunan: string]>([
    ["madde", "- Karar (bu bölüm): **düzelt**. Alıntı eksik.", "düzelt"],
    ["kalın etiket", "* **Karar (bu bölüm):** duzelt", "duzelt"],
    ["iç içe numaralı madde, ayraçsız", "   1) __Karar__: `ret`", "ret"],
    ["imsiz satır", "KARAR : Düzelt", "Düzelt"],
    ["onay sözcüğüyle başlayan ret", "- Karar: onay değil, alıntı eksik.", "onay değil, alıntı eksik"],
    ["değeri boş", "- Karar (bu bölüm):", ""],
  ])("maddede_yazilan_ret_notu_durdurur: %s", (_hal, madde, bulunan) => {
    const sonuc = derle(KARTSIZ, notYaz(KARTSIZ, "- Karar (bu bölüm): **onay**.", "", "## Yeniden inceleme (surum 2)", madde));
    expect(sonuc).toMatchObject({ status: 1, stderr: expect.stringContaining(`.inceleme.md satır 10: son karar maddesi 'onay' değil (bulunan: ${JSON.stringify(bulunan)}); kararı '## Karar:' satırında verin`) });
    expect(hataSayisi(sonuc.stderr)).toBe(1);
    expect(existsSync(sonuc.cikti)).toBe(false);
  });

  test("karar_maddesi_yalniz_reddeder: kapanmış ret geçmişte kalır, maddedeki onay hiçbir şeyi onaylamaz", () => {
    const RET = "- Karar (bu bölüm): **düzelt**. Alıntı eksik.";
    const ONAY = "- Karar (bu bölüm): **Onay**. Durum en çok `ajan_incelemeli` kalır.";
    const KODDA = (madde: string) => ["```markdown", madde, "```"];
    for (const satirlar of [[RET, "", "## Yeniden inceleme (surum 2)", ONAY], ["- Karar metni okunamadı: ret sayılmaz."], KODDA(RET)]) {
      expect(derle(KARTSIZ, notYaz(KARTSIZ, ...satirlar)), satirlar[0]).toMatchObject({ status: 0, stderr: "" });
    }
    // koddaki onay reddi kapatmaz, kod bloğu satır numarasını kaydırmaz
    expect(derle(KARTSIZ, notYaz(KARTSIZ, ...KODDA(ONAY), RET, "", ...KODDA(ONAY))).stderr).toContain("satır 10: son karar maddesi 'onay' değil");
    expect(derle(KARTSIZ, notYaz(KARTSIZ, ONAY).replace("## Karar: onay", "")).stderr).toContain("'## Karar: onay' satırı yok");
    expect(derle({ ...KARTSIZ, durum: "kaynak_dogrulandi" }, notYaz(KARTSIZ, RET))).toMatchObject({ status: 0, stderr: "" }); // düzeltilmekte olan kural: hukuki onay aranmaz
  });

  test("dort_boslukla_girintili_karar_satiri_koddur", () => {
    expect(derle(KARTLI, notYaz(KARTLI, "    ## Kart: duzelt", ...kartOnayi(KARTLI)))).toMatchObject({ status: 0, stderr: "" });
  });

  test("yalniz_kart_degisince_hukuki_onay_kalir_kural_degisince_iki_onay_da_duser", () => {
    const not = notYaz(KARTLI, ...kartOnayi(KARTLI));
    const kartDegisti = derle({ ...KARTLI, kart: { ...KART, adim: "Başka bir cümle." } }, not);
    expect(kartDegisti.stderr).toContain("Kart-ozeti kuralla uyuşmuyor");
    expect(kartDegisti.stderr).not.toContain("Kural-ozeti kuralla uyuşmuyor");
    expect(hataSayisi(kartDegisti.stderr)).toBe(1);
    const kuralDegisti = derle({ ...KARTLI, yukumluluk: "Başka metin." }, not);
    expect(kuralDegisti.stderr).toContain("Kart-ozeti kuralla uyuşmuyor");
    expect(kuralDegisti.stderr).toContain("Kural-ozeti kuralla uyuşmuyor");
    expect(hataSayisi(kuralDegisti.stderr)).toBe(2);
  });

  test("oksuz_kart_onayi_hata", () => {
    const [karar, ozeti] = kartOnayi(KARTLI) as [string, string];
    for (const satirlar of [[karar, ozeti], [karar], [ozeti], ["## Kart: duzelt"], ["```", karar, "```"]]) {
      const sonuc = derle(KARTSIZ, notYaz(KARTSIZ, ...satirlar));
      expect(sonuc, satirlar[0]).toMatchObject({ status: 1, stderr: expect.stringContaining("kart alanı yok") });
      expect(hataSayisi(sonuc.stderr)).toBe(1);
    }
  });

  test("kart_onayi_durumdan_bagimsiz_aranir_yalniz_taslakta_aranmaz", () => {
    const dogrulandi = { ...KARTLI, durum: "kaynak_dogrulandi" };
    expect(derle(dogrulandi, null)).toMatchObject({ status: 1, stderr: expect.stringContaining("Kart-ozeti") }); // not yok
    expect(derle(dogrulandi, "# eski not, karar yok\n")).toMatchObject({ status: 1, stderr: expect.stringContaining("Kart-ozeti") });
    expect(derle(dogrulandi, kartOnayi(KARTLI).join("\n"))).toMatchObject({ status: 0, stderr: "" }); // hukuki onay bu durumda aranmaz, kart onayı aranır
    expect(derle({ ...KARTSIZ, durum: "kaynak_dogrulandi" }, kartOnayi(KARTLI).join("\n")).stderr).toContain("kart alanı yok");

    const taslak = { ...KARTLI, durum: "taslak" };
    expect(derle(taslak, null)).toMatchObject({ status: 0, stderr: "" });
    expect(derle({ ...KARTSIZ, durum: "taslak" }, kartOnayi(KARTLI).join("\n"))).toMatchObject({ status: 0, stderr: "" }); // taslağa çekilen kuralın onay satırlarına bakılmaz
    // içerik denetimi taslakta da çalışır ve derlemeyi durdurur
    const bozuk = derle({ ...taslak, kart: { ...KART, dayanak: "alıntıda olmayan söz" } }, null);
    expect(bozuk).toMatchObject({ status: 1, stderr: expect.stringContaining("kart.dayanak") });
    expect(existsSync(bozuk.cikti)).toBe(false);
  });

  test("kart_zorunlu_yalniz_secenekle", () => {
    const not = notYaz(KARTSIZ);
    expect(derle(KARTSIZ, not)).toMatchObject({ status: 0, stderr: "" });
    expect(derle(KARTSIZ, not, "--kart-zorunlu")).toMatchObject({ status: 1, stderr: expect.stringContaining("kart alanı zorunlu") });
    expect(derle({ ...KARTSIZ, durum: "kaynak_dogrulandi" }, null, "--kart-zorunlu").stderr).toContain("kart alanı zorunlu");
    expect(derle({ ...KARTSIZ, durum: "taslak" }, null, "--kart-zorunlu")).toMatchObject({ status: 0, stderr: "" });
    expect(derle(KARTLI, notYaz(KARTLI, ...kartOnayi(KARTLI)), "--kart-zorunlu")).toMatchObject({ status: 0, stderr: "" });
  });
});
