// Türkçe normalleştirme, kökleyici, güvenli FTS sorgusu ve maskeleme testleri (Arşiv temeli, Görev 1): src/arsiv/normal.ts.
// Saf mantık: Node ortamında koşar; aynı ortak örnekler workerd'de de koşar (normal.workers.test.ts).
//
// Metinler sentetiktir (gerçek kişi, karar ya da hesap bilgisi yoktur).

import { describe, expect, test } from "vitest";

import {
  FTS_SIRALAMA,
  INDEKSLENMEYEN_BELIRTECLER,
  KOKLEYICI_SURUMLERI,
  KOKLEYICI_SURUMU,
  KOKLEYICILER,
  MASKE_BELIRTECLERI,
  SORGU_DURAK_SOZCUKLERI,
  SORGU_AZAMI_TERIM,
  ftsSorgusu,
  hafifKok,
  kokMetin,
  maskele,
  maskeleCanli,
  maskeleSorgu,
  normalMetin,
  snowballKok,
} from "../../src/arsiv/normal";
import { FTS_ORNEKLERI, KIRA, KIRA_OBUR, MASKE_ORNEKLERI, NORMAL_ORNEKLERI, SNOWBALL_KOKLERI, TAHLIYE_OBUR, TAZMINAT_OBUR, agirlikli } from "./normal-ornekler";
import snowballReferans from "./snowball-referans.json";

describe("normalMetin", () => {
  test("buyuk_kucuk_ve_ayrik_nokta_ayni_belirtec", () => {
    expect(normalMetin("İSTANBUL")).toBe(normalMetin("istanbul"));
    expect(normalMetin("I\u0307STANBUL")).toBe(normalMetin("istanbul"));
    expect(normalMetin("ISLAK")).toBe("ıslak"); // Türkçe: I → ı
  });

  test("madde_ve_kanun_bicimleri_tekillesir", () => {
    for (const s of ["m.5", "m. 5", "madde 5", "MADDE 5", "Madde-5"]) expect(normalMetin(s)).toContain("madde_5");
    for (const s of ["6098 sayılı", "6098 S.K.", "6098 sayili"]) expect(normalMetin(s)).toContain("kanun_6098");
    expect(normalMetin("madde 5/A")).toContain("madde_5_a");
  });

  test("madde_ve_kanun_kenar_durumlari", () => {
    expect(normalMetin("MADDE 05")).toBe("madde_5"); // baştaki sıfır atılır
    expect(normalMetin("md. 12 / b")).toBe("madde_12_b");
    expect(normalMetin("madde 5/1")).toBe("madde_5 1"); // fıkra harf değil: yalnız madde
    expect(normalMetin("madde 5/ab")).toBe("madde_5 ab"); // tek harften uzun ek madde harfi sayılmaz
    expect(normalMetin("100 m2")).toBe("100 m2"); // metrekare madde değildir
    expect(normalMetin("6098 sayılıdır")).toBe("6098 sayılıdır"); // sözcük ortasında tekleşmez
    expect(normalMetin("0 sayılı")).toBe("0 sayılı"); // kanun numarası olamaz (kanunNoNormallestir null)
    expect(normalMetin("06098 sayılı")).toBe("kanun_6098"); // baştaki sıfır atılır
    expect(normalMetin("2 numaralı madde 5")).toBe("2 numaralı madde_5");
  });

  test("esas_numarasi_sayili_kanun_numarasina_cevrilmez", () => {
    // `2023/567 sayılı karar`: 567 esas numarasının parçasıdır (`/` önde), `kanun_567` DEĞİL. Yalnız `/` ile başlayan durum etkilenir.
    expect(normalMetin("2023/567 sayılı karar")).toBe("2023 567 sayılı karar");
    expect(normalMetin("E. 2023/567 sayılı kararı")).toBe("e 2023 567 sayılı kararı");
    expect(normalMetin("2023/567 S.K.")).not.toContain("kanun_");
    // Diğer biçimler değişmez: boşluklu, satır başı, parantez/virgül sonrası.
    for (const s of ["6098 sayılı", "(6098 sayılı", "Kanun, 6098 sayılı", "6098\nsayılı"]) expect(normalMetin(s), s).toContain("kanun_6098");
    expect(normalMetin("2023 567 sayılı")).toBe("2023 kanun_567");
  });

  test("sirali_madde_gondermeleri_madde_N_olur", () => {
    const bicimler = [
      "49. madde", "49. maddesi", "49 uncu madde", "49'uncu maddesi", "49 ncu madde", "49 ıncı madde", "49 inci madde", "49 üncü madde", "49 ncı madde",
      "49 nci madde", "49 ncü madde", "49’uncu madde", "49'UNCU MADDE", "49'üncü maddenin", "49 . madde",
    ];
    for (const s of bicimler) expect(normalMetin(s), s).toContain("madde_49");
    expect(normalMetin("TBK 49'uncu maddesi uyarınca")).toBe("tbk madde_49 uyarınca");
    expect(normalMetin("madde 49")).toBe(normalMetin("49. madde"));
    // yalnız noktalı biçimde ardından rakam geliyorsa bu bir başlıktır: önceki sayı madde olmaz
    expect(normalMetin("12.05.2020. MADDE 3 uyarınca")).toBe("12 05 2020 madde_3 uyarınca");
    expect(normalMetin("49. madde 3. fıkra")).toBe("49 madde_3 fıkra");
    // sıra eki YOKSA ve nokta da yoksa (`10 madde`: on madde) madde göndermesi sayılmaz
    expect(normalMetin("10 madde halinde")).toBe("10 madde halinde");
    expect(normalMetin("49 maddesi")).toBe("49 maddesi");
  });

  test("sapkali_unluler_duzlesir_turkce_harfler_korunur", () => {
    expect(normalMetin("Hâkim Kâtip Hükûmet Rüzgâr")).toBe("hakim katip hükumet rüzgar");
    expect(normalMetin("çğıöşü ÇĞIÖŞÜ")).toBe("çğıöşü çğıöşü");
  });

  test("apostroflu_ek_atilir_apostrof_ayirici_olur", () => {
    expect(normalMetin("Ankara'dan TBK’nın 49'uncu")).toBe("ankara tbk 49");
    expect(normalMetin("'kira' bedeli")).toBe("kira bedeli");
    expect(normalMetin("kira' bedeli")).toBe("kira bedeli");
  });

  test("maske_belirtecleri_indekslenmez", () => {
    expect(normalMetin("[TCKN] kira")).not.toContain("tckn");
    expect(normalMetin("[TCKN] kira")).toBe("kira");
    expect(normalMetin(MASKE_BELIRTECLERI.join(" "))).toBe("");
    expect(normalMetin("[IBAN]kira")).toBe("kira");
  });

  test("indekslenmeyen_belirtecler_korpusun_ad_maskesi_dahil", () => {
    expect(INDEKSLENMEYEN_BELIRTECLER).toEqual([...MASKE_BELIRTECLERI, "[AD]"]);
    expect(MASKE_BELIRTECLERI).not.toContain("[AD]"); // `maskele` [AD] ÜRETMEZ
    expect(normalMetin("[AD] kira [AD]")).toBe("kira");
    expect(normalMetin(INDEKSLENMEYEN_BELIRTECLER.join(" "))).toBe("");
    expect(normalMetin("[AD]kira[AD]")).toBe("kira");
    expect(normalMetin("[ad] kira")).toBe("ad kira"); // yalnız büyük harfli, tam belirteç; `[ad]` sıradan sözcüktür
    expect(maskele("[AD] kira")).toEqual({ metin: "[AD] kira", sayi: 0 });
  });

  test("cikti_bicimi_ve_idempotans", () => {
    for (const [girdi] of NORMAL_ORNEKLERI) {
      const n = normalMetin(girdi);
      expect(n).toBe(n.trim());
      expect(n).not.toMatch(/ {2}/);
      expect(n).toMatch(/^[\p{L}\p{N}\p{M}_ ]*$/u);
      expect(normalMetin(n), girdi).toBe(n);
    }
    expect(normalMetin("")).toBe("");
    expect(normalMetin("\n\t ")).toBe("");
  });

  test("uzun_bosluk_kosusu_sureyi_katlamaz: ayırıcı koşusunu iki niceleyici paylaşmaz", () => {
    const uzun = " ".repeat(200_000);
    for (const [girdi, cikti] of [
      [`1${uzun}x`, "1 x"],
      [`1${uzun}'${uzun}x`, "1 x"],
      [`1. madde${uzun}x`, "madde_1 x"],
      [`1. madde${uzun}-${uzun}x`, "madde_1 x"],
      [`1${uzun}'${uzun}inci madde`, "madde_1"],
      [`1. madde${uzun}:${uzun}3`, "1 madde_3"],
    ] as const) {
      const bas = performance.now();
      expect(normalMetin(girdi)).toBe(cikti);
      expect(performance.now() - bas, cikti).toBeLessThan(1_000);
    }
  });

  test("ortak_ornekler", () => {
    for (const [girdi, normal] of NORMAL_ORNEKLERI) expect(normalMetin(girdi), JSON.stringify(girdi)).toBe(normal);
  });
});

describe("kokMetin", () => {
  test("ek_ve_kok_esit", () => {
    expect(kokMetin(normalMetin("kiracının"))).toContain(kokMetin(normalMetin("kira")));
  });

  test("cekim_ekleri_ayni_koke_iner_belirtec_esitligi", () => {
    // `toContain` dizgelerde alt dizge denetimidir; FTS ise belirteç EŞİTLİĞİ ister. Bu yüzden gerçek çekimler birebir eşit olmalı.
    for (const kokleyici of ["snowball", "hafif"] as const) {
      const kira = kokMetin("kira", kokleyici);
      for (const s of ["kiranın", "kiralar", "kiraya", "kiradan", "kirayı"]) expect(kokMetin(s, kokleyici), `${kokleyici}:${s}`).toBe(kira);
      expect(kokMetin("kitabı", kokleyici)).toBe(kokMetin("kitap", kokleyici));
      expect(kokMetin("kararlar", kokleyici)).toBe(kokMetin("karar", kokleyici));
      expect(kokMetin("fiiller", kokleyici)).toBe(kokMetin("fiil", kokleyici));
    }
  });

  test("rakam_ve_altcizgi_belirtecleri_koklenmez", () => {
    expect(kokMetin("madde_5 kanun_6098 2016 kiracının")).toBe("madde_5 kanun_6098 2016 kiraç");
    expect(kokMetin("")).toBe("");
    expect(kokMetin("a")).toBe("a");
  });

  test("belirtec_sayisi_degismez_ve_bos_kok_olmaz", () => {
    for (const kokleyici of ["snowball", "hafif"] as const) {
      const girdi = "ev ad evler alacaklının hakkında a ı soyad ağaç";
      const k = kokMetin(girdi, kokleyici).split(" ");
      expect(k).toHaveLength(girdi.split(" ").length);
      for (const t of k) expect(t).not.toBe("");
    }
  });

  test("snowball_basvuru_gerceklemesiyle_ayni", () => {
    for (const [kelime, kok] of SNOWBALL_KOKLERI) expect(snowballKok(kelime), kelime).toBe(kok);
  });

  test("snowball_donmus_referans_tablosu", () => {
    // ~2.000 [sözcük, kök] çifti: rust-stemmers 'turkish' (py-rust-stemmers 0.1.5) çıktısı; üretim notu JSON başlığında.
    const ciftler = snowballReferans.ciftler as Array<[string, string]>;
    expect(ciftler.length).toBeGreaterThanOrEqual(1900);
    expect(snowballReferans.kaynak.kitaplik).toContain("rust-stemmers");
    expect(ciftler.filter(([w, k]) => w !== k).length).toBeGreaterThan(1000); // tablo gerçekten ek atılan sözcüklerle dolu
    const farklar = ciftler.filter(([w, k]) => snowballKok(w) !== k).map(([w, k]) => `${w}: beklenen ${k}, gelen ${snowballKok(w)}`);
    expect(farklar).toEqual([]);
  });

  test("snowball_kok_degeri_sabit", () => {
    // Plan başlangıçta `tazmin` bekliyordu; Snowball Türkçe `tazminat`ı değiştirmez (üç ünlü, çekim eki yok) ve `tazminatı`nı `tazminat`a indirir.
    expect(kokMetin("tazminat")).toBe("tazminat");
    expect(kokMetin("tazminatı")).toBe("tazminat");
  });

  test("hafif_kok_degerleri_sabit", () => {
    const beklenen: Array<[string, string]> = [
      ["kira", "kir"],
      ["kiranın", "kir"],
      ["kiracının", "kiraç"],
      ["kitabı", "kitap"],
      ["evlerinden", "ev"],
      ["mahkemenin", "mahk"],
      ["mahkeme", "mahk"],
      ["tazminatı", "tazminat"],
      ["haksız", "haksız"],
      ["kanunun", "kan"],
      ["ad", "ad"],
      ["ağacın", "ağaç"],
    ];
    for (const [kelime, kok] of beklenen) expect(hafifKok(kelime), kelime).toBe(kok);
  });

  test("kokleyici_kaydi_ve_surum", () => {
    expect(Object.keys(KOKLEYICILER).sort()).toEqual(["hafif", "snowball"]);
    expect(KOKLEYICILER.snowball).toBe(snowballKok);
    expect(KOKLEYICILER.hafif).toBe(hafifKok);
    expect(KOKLEYICI_SURUMLERI).toEqual({ snowball: "snowball@1", hafif: "hafif@1" });
    expect(KOKLEYICI_SURUMU).toBe("snowball@1");
    expect(kokMetin("kiracının", "snowball")).toBe(kokMetin("kiracının"));
  });

  test("cok_uzun_belirteclere_kokleyici_uygulanmaz", () => {
    const uzun = "a".repeat(200) + "lar";
    expect(kokMetin(uzun)).toBe(uzun);
  });
});

/** Metindeki tek sözcük, sorgunun FTS terimlerinden birine düşüyor mu (`kok`: dizindeki kök, `normal`: yazıldığı gibi). */
const bulur = (sorgu: string, sozcuk: string, terimler = (ftsSorgusu(sorgu).ifade ?? "").split(" OR ")): boolean => {
  const normal = normalMetin(sozcuk);
  return terimler.some((t) => t === `normal:"${normal}"` || t === `kok:"${kokMetin(normal)}"`);
};
/** Aynısı, tek sözcüklü sorgunun yalnız öbür terimleriyle: kökleyicinin zaten aynı köke indirdiği sözcük (`izin` ile `izi`) sayılmaz. */
const oburuBulur = (sorgu: string, sozcuk: string): boolean => bulur(sorgu, sozcuk, (ftsSorgusu(sorgu).ifade ?? "").split(" OR ").filter((t) => t !== `kok:"${kokMetin(normalMetin(sorgu))}"`));

describe("ftsSorgusu: sözcüğün öbür kökleri", () => {
  test.each([
    ["nafaka", ["nafaka", "nafakası", "nafakasının", "nafakaya", "nafakanın", "nafakalar", "nafakasından"]],
    ["dava", ["davası", "davanın", "davasında", "davaların"]],
    ["tahliye", ["tahliyesi", "tahliyesine", "tahliyenin", "tahliyeye"]],
    ["fesih", ["feshi", "feshin", "feshine", "feshinin", "feshe", "fesihten", "Fesih'in"]], // ünlü düşmesi
    ["haciz", ["haczi", "haczin", "haczine", "hacze", "hacizler"]],
    ["hüküm", ["hükmü", "hükmün", "hükmüne", "hükümde"]],
    ["kayıt", ["kaydı", "kaydın", "kayda", "kaydına", "kaydıyla", "kayıtları"]],
    ["akit", ["akdi", "akdin", "akdinin"]],
    ["harç", ["harcı", "harcın", "harcının", "harca"]], // ünsüz yumuşaması
    ["içtihat", ["içtihadı", "içtihadının", "içtihatlar"]],
    ["hukuk", ["hukuku", "hukukun", "hukuka"]],
    ["icap", ["icabı", "icabına", "icabının"]],
    ["zam", ["zammı", "zammın", "zammına"]], // ünsüz ikizleşmesi
    ["iptal", ["iptali", "iptaline", "iptalinin", "iptalden"]], // kalın ünlülü sözcüğe ince ek
    ["usul", ["usulü", "usulüne", "usule"]],
    ["menfaat", ["menfaati", "menfaatine", "menfaatler"]],
    ["zamanaşımı", ["zamanaşımına", "zamanaşımının", "zamanaşımından"]], // iyelikli birleşik ad
    ["tazminat", ["tazminata", "tazminatı", "tazminatın", "tazminatlar"]], // kökleyici sondaki `ta`yı ek sanır
    ["miras", ["mirasın", "mirasının", "mirasına"]],
    ["kira", ["kirası", "kiranın", "kiraya", "kiralar"]],
    // Başka sözcüğü getiren yol kapatılırken sözcüğün kendi çekimleri kalır.
    ["konut", ["konutu", "konutun", "konuta", "konutta"]],
    ["temerrüt", ["temerrüdü", "temerrüde"]],
    ["kaza", ["kazası", "kazasında", "kazaya", "kazada", "kazanın", "kazalar"]],
    ["ada", ["adası", "adaya", "adanın"]],
    ["geçit hakkı", ["geçidi", "hak", "haklar", "hakları", "hakka", "hakkın"]],
    ["şekil", ["şekli", "şeklindeki"]],
    ["boyun", ["boynunda", "boynundan"]],
    ["beyin", ["beyninde"]],
  ])("oburkokler_%s", (sorgu, bicimler) => {
    for (const b of bicimler) expect(bulur(sorgu, b), b).toBe(true);
  });

  test.each([
    ["kayıt", ["kaya", "kanı", "kata", "kayın"]], // `kaydı`nın kökü `ka`dır: kök değil, biçim aranır
    ["akit", ["Akdeniz", "aktı"]],
    ["haciz", ["haczen"]],
    ["tapu", ["tapusuz"]],
    ["miras", ["Miraç"]],
    ["sanat", ["sana"]],
    ["kat", ["kadı", "kadın"]], // tek heceli `t` yumuşamaz
    ["resim", ["resmi"]], // resmî
    ["tanık", ["tank", "tankı"]], // `nk`, `rh`, `lp` sözcük sonunda durur: ünlü düşmez
    ["tarih", ["tarhı", "tarhın"]],
    ["geçit", ["geçti"]], // düşme biçimi eyleme benziyorsa alınmaz
    ["yakıt", ["yaktı"]],
    ["kurum", ["kurma"]],
    ["alım", ["alma"]],
    ["konut", ["konuda"]], // `konud` + `a` değil, `konu` + `da`
    ["ölçüt", ["ölçüde"]],
    ["yapıt", ["yapıda"]],
    ["kanat", ["Kanada", "Kanada'da"]],
    ["aydın", ["ayda"]],
    ["ada", ["Adana", "adam"]], // kökleyici ikisini de `ada`ya indirir
    ["kaza", ["kazanmış", "kazanım"]],
    ["geçit hakkı", ["hâkim", "hâkimin"]], // ikisinin de kökü `hak`
    ["asil", ["aslında"]],
    ["ilişki", ["ilişkin"]],
    ["oyun", ["oyna"]],
    ["ayın", ["aynı"]],
    ["topla", ["toplam", "toplantı"]], // `topl` + `a` diye bölünür ama ad çekimi değildir: kendi kökü aranmaz
    ["işle", ["işlem", "işlemin"]],
  ])("oburkokler_baska_sozcugu_getirmez_%s", (sorgu, yabancilar) => {
    for (const y of yabancilar) expect(bulur(sorgu, y), y).toBe(false);
  });

  // Sorgu sözcüğü çekimli yazılmışsa (`iş sözleşmesinin feshi`) yalın biçimi bulunur, onun öbür kökleri de aranır.
  test.each([
    ["feshi", ["fesih", "feshin", "feshe"]],
    ["feshinin", ["fesih", "feshi"]],
    ["hacze", ["haciz", "haczi"]],
    ["akde", ["akit", "akdin"]],
    ["haczinin", ["haciz", "haczi", "hacizler"]],
    ["hükmün", ["hüküm", "hükmü", "hükümler"]],
    ["kaydın", ["kayıt", "kaydı", "kayda", "kayıtlar"]],
    ["akdin", ["akit", "akdi", "akitler"]],
    ["nafakasının", ["nafaka", "nafakası", "nafakalar"]],
    ["davasının", ["dava", "davası", "davalar"]],
    ["davaların", ["dava", "davası", "davanın"]],
    ["mirasının", ["miras", "mirasın"]], // `mira` + `sının` değil
    ["zamanın", ["zaman", "zamanı"]], // `zama` + `nın` değil
    ["alıcının", ["alıcı", "alıcıya", "alıcılar"]],
    ["ipoteği", ["ipotek", "ipotekler"]],
    ["vücudu", ["vücut", "vücuda"]],
    ["harcın", ["harç", "harcı", "harçlar"]],
    ["zammın", ["zam", "zammı", "zamlar"]],
    ["iptaline", ["iptal", "iptali"]],
    ["kuruma", ["kurum", "kurumlar"]], // kökleyici `kuruma`yı `kur`a indirir
    ["tahliyesinin", ["tahliye", "tahliyeye"]],
    ["primler", ["prim", "primi"]],
    ["adreslerinde", ["adres", "adresin"]], // en uzun ekler: `-lerinde`, `-larından`
    ["boynundan", ["boyun", "boynu"]],
    ["reddi", ["ret", "reddin", "reddiyle"]], // «reddiyle»nin kökü `reddi`dir: çekimli yazılan sözcüğün kendi kökü elenmez
    ["kaydı", ["kayıt", "kayda", "kaydıyla"]],
  ])("cekimli_sozcuk_yaliniyla_da_aranir_%s", (sorgu, bicimler) => {
    for (const b of bicimler) expect(bulur(sorgu, b), b).toBe(true);
  });

  test.each([
    ["altında", ["altın", "altını", "altı"]], // `alt` + `ında`: tek heceli gövde varsa bölünme belirsizdir, tahmin yok
    ["kadın", ["kat", "katı", "kadı"]],
    ["yakın", ["yakı", "yakar"]],
    ["izin", ["izi", "izler"]],
    ["resmi", ["resim", "resme"]], // çekim değil, ayrı sözcük
    ["asli", ["asil", "asıl"]],
    ["adli", ["adil"]],
    ["asla", ["asıl", "aslı"]],
    ["maliye", ["mali"]],
    ["madde", ["maddi"]], // `madit` diye bir yalın türetilmez
    ["çevre", ["çevir", "çevirdi"]],
    ["devre", ["devir", "devri"]], // «devre mülk»
    ["konuda", ["konut", "konutu"]], // `konu` + `da`, `konud` + `a` değil
    ["kira", ["kir", "kiri"]], // ünlü uyumu yok: ek değil
    ["ticari", ["ticaret", "ticarı"]],
    ["hata", ["hattı", "hattın", "hatlar"]], // `hat` ek alınca ikizleşir: `hatta`, `hata` değil
    ["hatta", ["hattı", "hat"]],
    ["ilişki", ["ilişkin", "ilişkindir"]], // `ilişk` + `i` değil
    ["hükümlü", ["hükümle"]], // `hüküml` + `ü` değil
  ])("cekime_benzeyen_sozcuk_bolunmez_%s", (sorgu, yabancilar) => {
    for (const y of yabancilar) expect(oburuBulur(sorgu, y), y).toBe(false);
  });

  test("oburkokler_yalniz_sozcukte: numara, madde, kısaltma, durak sözcük ve tırnaklı ifade olduğu gibi aranır", () => {
    for (const [sorgu, ifade] of [
      ["madde 5", 'kok:"madde_5"'],
      ["6098 sayılı", 'kok:"kanun_6098"'],
      ["2023/567", 'kok:"2023" OR kok:"567"'],
      ["TBK", 'kok:"tbk"'],
      ["ve bu", 'kok:"ve" OR kok:"bu"'],
      ["il", 'kok:"il"'], // «ile»nin yönelme eki sanılmaması için iki harfliler genişletilmez
      ['"nafaka davası"', 'normal:"nafaka davası"'],
    ] as const) expect(ftsSorgusu(sorgu).ifade, sorgu).toBe(ifade);
  });

  test("cekimli_yazilan_sozcuk_kendisi_cekilmez_ve_durak_sozcuk_uretilmez", () => {
    expect(ftsSorgusu("davasının").ifade).not.toMatch(/"davasının[a-zçğıöşü]/); // `davasınınlar` diye bir biçim aranmaz
    expect(ftsSorgusu("olanlar").ifade).not.toContain('normal:"olan"'); // durak sözcük: neredeyse her kararda geçer
  });

  const SOZCUKLER = ["nafaka", "fesih", "haciz", "kayıt", "tazminat", "tahliye", "usul", "miras", "dava", "icra", "ceza", "kira"];
  const terimleri = (s: string): string[] => ftsSorgusu(s).ifade!.split(" OR ");
  const kendi = (s: string): string => `kok:"${kokMetin(s)}"`;

  test("oburkokler_agirlik: sözcüğün kendi kökü dört kez, öbür terimleri birer kez yazılır; öbür terimi yoksa kendisi de bir kez", () => {
    for (const s of SOZCUKLER) {
      const terimler = terimleri(s);
      expect(terimler.slice(0, 4), s).toEqual(Array(4).fill(kendi(s)));
      const obur = terimler.slice(4);
      expect(obur.length, s).toBeGreaterThan(0);
      expect(new Set([kendi(s), ...obur]).size, s).toBe(obur.length + 1);
    }
    expect(ftsSorgusu("TBK").ifade).toBe('kok:"tbk"');
    // Birden çok sözcükte bütün kendi terimler (tırnaklı ifade dahil) aynı ağırlıktadır: sözcüklerin birbirine göre sırası değişmez.
    expect(ftsSorgusu('kira TBK "haksız fiil"').ifade).toBe(agirlikli('kok:"kira" OR kok:"tbk" OR normal:"haksız fiil"', KIRA_OBUR));
  });

  test("oburkokler_sekiz_sozcuge_kadar: daha uzun sorgu yalnız kendi kökleriyle aranır; tavan sözcük sayar, öbür kökleri saymaz", () => {
    const sekiz = SOZCUKLER.slice(0, 8);
    const obur = sekiz.flatMap((s) => terimleri(s).slice(4));
    expect(ftsSorgusu(sekiz.join(" "))).toEqual({ ifade: agirlikli(sekiz.map(kendi).join(" OR "), ...obur), kesilen: 0 });
    expect(ftsSorgusu(`${sekiz.join(" ")} ve`).ifade).toBe(ftsSorgusu(sekiz.join(" ")).ifade); // atılan durak sözcük sayılmaz
    for (const n of [9, SORGU_AZAMI_TERIM]) expect(ftsSorgusu(SOZCUKLER.slice(0, n).join(" "))).toEqual({ ifade: SOZCUKLER.slice(0, n).map(kendi).join(" OR "), kesilen: 0 });
    expect(ftsSorgusu(`${SOZCUKLER.join(" ")} ipotek`).kesilen).toBe(1);
  });
});

// Bitişik geçiş: `kısmi dava` yazan, iki sözcüğün art arda geçtiği kararı arar; bm25 sözcüklerin yan yana olup olmadığına bakmaz. İfade (`kok:"kısmi dav"`) yalnız puan ekler.
describe("ftsSorgusu: sözcüklerin art arda geçtiği parça öne", () => {
  const terimleri = (s: string): string[] => ftsSorgusu(s).ifade!.split(" OR ");
  const bitisik = (s: string): string[] => terimleri(s).filter((x) => /^kok:"[^"]* /.test(x));
  const kokler = (...s: string[]): string => `kok:"${s.map((x) => kokMetin(x)).join(" ")}"`;

  test("bitisik_ifade_kok_sutununda: kendi teriminin yarı ağırlığında; ekli geçişlerin kökleri de vardır", () => {
    expect(bitisik("kısmi dava").filter((x) => x === kokler("kısmi", "dava"))).toHaveLength(2); // kendi terimleri dört kez yazılır
    for (const ekli of ["davanın", "davaya", "davada", "davalar"]) expect(bitisik("kısmi dava"), ekli).toContain(kokler("kısmi", ekli)); // `dava`nın kökü `dav`, bunlarınki `dava`
    for (const ekli of ["dışına", "dışında", "dışından"]) expect(bitisik("sınır dışı"), ekli).toContain(kokler("sınır", ekli));
    expect(bitisik("miras feshi")).toEqual(expect.arrayContaining([kokler("miras", "feshi"), kokler("miras", "fesih")])); // öbür kökler de
  });

  test("bitisik_ciftler: üç ve dört sözcükte her komşu çift; komşu olmayan sözcükler birleşmez", () => {
    expect(bitisik("hak düşürücü süre")).toEqual(expect.arrayContaining([kokler("hak", "düşürücü"), kokler("düşürücü", "süre")]));
    expect(bitisik("hak düşürücü süre")).not.toContain(kokler("hak", "süre"));
    const dort = bitisik("icra inkar tazminatı davası");
    expect(dort).toEqual(expect.arrayContaining([kokler("icra", "inkar"), kokler("inkar", "tazminatı"), kokler("tazminatı", "davası")]));
    for (const uzak of [["icra", "tazminatı"], ["inkar", "davası"], ["icra", "davası"]] as const) expect(dort).not.toContain(kokler(...uzak));
  });

  test("bitisik_tek_koklu: öbür kökü olmayan sözcüklerde ifade bir kez yazılır", () => {
    for (const [s, a, b] of [["haksız tahrik", "haksız", "tahrik"], ["TBK 344", "tbk", "344"]] as const) expect(terimleri(s), s).toEqual([kokler(a), kokler(b), kokler(a, b)]);
  });

  test("bitisik_eslesen_kumeyi_buyutmez: ifadenin iki kökünden en az biri zaten tek başına aranan bir terimdir", () => {
    for (const s of ["kısmi dava", "KISMI DAVA", "sınır dışı", "kira bedelinin tespiti", "kamulaştırmasız el atma", "hükûmet konağı", "Ihale iptali", "haksız fiil tazminat zamanaşımı", "dava süre", "ceza dava"]) {
      const tek = new Set(terimleri(s).filter((x) => !/ /.test(x)));
      expect(bitisik(s).length, s).toBeGreaterThan(0);
      for (const x of bitisik(s)) expect(x.slice(5, -1).split(" ").some((k) => tek.has(`kok:"${k}"`)), `${s}: ${x}`).toBe(true);
    }
  });

  test("bitisik_buyuk_I: okunuşların ifadeleri de vardır; çift başına ifade sayısı sınırlıdır", () => {
    expect(bitisik("KISMI DAVA")).toEqual(expect.arrayContaining([kokler("kısmı", "dava"), kokler("kısmi", "dava")]));
    expect(bitisik("KIRACININ TAHLIYESI")).toContain(kokler("kiracının", "tahliyesi"));
    for (const s of ["KIRACILIK SIFATININ TESPITI ISTEMI", "ISTINAFININ ICRASININ IPTALI"]) expect(new Set(bitisik(s)).size, s).toBeLessThanOrEqual(32 * (s.split(" ").length - 1));
  });

  test("bitisik_yalniz_tirnaksiz_islecsiz_iki_dort_sozcukte: tek sözcük, tırnak, işleç, noktalama, durak sözcük ve uzun soru etkilenmez", () => {
    for (const s of ["dava", "kısmi", '"kısmi dava"', '"kısmi dava" tazminat', "+kısmi +dava", "kısmi, dava", "kısmi/dava", "kira ve tahliye", "kira bedelinin tespiti davası zamanaşımı", "ve bu", "kira  tahliye"]) expect(bitisik(s), s).toEqual([]); // sonuncusu: aradaki dışlanan sözcük çıkarılmıştır (`dislananlarsiz`)
    expect(bitisik("kısmi dava nedir?").length).toBeGreaterThan(0); // sondaki noktalama sözcükleri ayırmaz
  });
});

describe("ftsSorgusu", () => {
  /** Bitişik geçiş terimleri çıkarılmış ifade. */
  const bitisiksiz = (s: string): string => ftsSorgusu(s).ifade!.split(" OR ").filter((x) => !/^kok:"[^"]* /.test(x)).join(" OR ");
  // Her terim `normal:` ya da `kok:` sütun süzgeciyle başlayan, çift tırnaklı bir dizgidir (tırnak içinde `"` yok; iç tırnak normalleştirmede ayırıcıya döner).
  const GUVENLI = /^(?:normal|kok):"[^"]*"(?: OR (?:normal|kok):"[^"]*")*$/;

  test.each(['"', '"kira', "NEAR(a b)", "kira*", "-kira", "baslik:kira", "^kira", "( ) ;", "OR", "AND NOT", "   ", ""])("fts_sorgusu_guvenli_%s", (q) => {
    const { ifade } = ftsSorgusu(q);
    if (ifade !== null) expect(ifade).toMatch(GUVENLI); // yalnız tırnaklı terimler
  });

  test("tirnakli_ifade_normal_sutunda_tam_aranir", () => {
    // Plan `kok:"tazmin"` bekliyordu; seçilen kökleyicide (snowball@1) `tazminat` kökü `tazminat`tır.
    expect(ftsSorgusu('"haksız fiil" tazminat').ifade).toBe(agirlikli('normal:"haksız fiil" OR kok:"tazminat"', TAZMINAT_OBUR));
  });

  test("ortak_ornekler", () => {
    for (const [sorgu, ifade] of FTS_ORNEKLERI) expect(ftsSorgusu(sorgu).ifade, JSON.stringify(sorgu)).toBe(ifade);
  });

  test("terim_yoksa_null", () => {
    for (const q of ['"', '""', '" "', "( ) ;", "***", "[TCKN] [IBAN]", "   ", ""]) expect(ftsSorgusu(q).ifade, JSON.stringify(q)).toBeNull();
  });

  test("islec_ve_ozel_karakterler_terim_olur_islec_olmaz", () => {
    for (const q of ["a OR b", "a AND b NOT c", "NEAR(a b, 5)", "{kok} : x", "kira\"; DROP TABLE x; --", "\\\\ ' \" ` ´"]) {
      const { ifade } = ftsSorgusu(q);
      if (ifade !== null) {
        expect(ifade, q).toMatch(GUVENLI);
        // Tırnak dışında harf yoktur: `OR`/`AND`/`NOT`/`NEAR` yalnız `OR` bağlacı olarak ve küçük harfli tırnaklı terim olarak bulunur.
        expect(ifade.replace(/"[^"]*"/g, "").replace(/(?:normal|kok):/g, "").replace(/ OR /g, "")).toBe("");
      }
    }
  });

  test("terim_sirasi_korunur_ve_kapanmayan_tirnak_duz_metin", () => {
    expect(ftsSorgusu('b "c d" a').ifade).toBe('kok:"b" OR normal:"c d" OR kok:"a"');
    expect(ftsSorgusu('"a b c').ifade).toBe('kok:"a" OR kok:"b" OR kok:"c"');
    expect(ftsSorgusu('"a" "b').ifade).toBe('normal:"a" OR kok:"b"');
  });

  test("terim_ve_uzunluk_tavani", () => {
    const cok = Array.from({ length: 100 }, (_, i) => `sozcuk${i}`).join(" "); // rakamlı belirtecin öbür kökü yoktur: terim sayısı = sözcük sayısı
    const { ifade } = ftsSorgusu(cok);
    expect(ifade!.split(" OR ")).toHaveLength(SORGU_AZAMI_TERIM); // son inceleme R1 I-1: 32 → 12 (D1 okunan satır maliyeti eşleşen küme büyüklüğüyle orantılı)
    expect(SORGU_AZAMI_TERIM).toBe(12);
    const uzun = ftsSorgusu("a ".repeat(100_000)).ifade!;
    expect(uzun.split(" OR ").length).toBeLessThanOrEqual(SORGU_AZAMI_TERIM);
    expect(uzun).toMatch(GUVENLI);
  });

  // N-8 (yeniden inceleme 1): terim tavanı sessiz kesiyordu; kesilen terim sayısı artık bildirilir (ajan "ilk 12 terimle arandı"yı öğrenir).
  test("kesilen_terim_sayisi_bildirilir: tavan 12; tavan altı 0; atılan durak sözcükler kesilen sayılmaz", () => {
    const terimler = (n: number): string => Array.from({ length: n }, (_, i) => `sozcuk${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)}x`).join(" ");
    expect(ftsSorgusu(terimler(1)).kesilen).toBe(0);
    expect(ftsSorgusu(terimler(SORGU_AZAMI_TERIM)).kesilen).toBe(0); // tam sınır: kesme yok
    expect(ftsSorgusu(terimler(SORGU_AZAMI_TERIM + 1)).kesilen).toBe(1);
    expect(ftsSorgusu(terimler(20)).kesilen).toBe(20 - SORGU_AZAMI_TERIM);
    expect(ftsSorgusu(`ve bir ile için ${terimler(SORGU_AZAMI_TERIM)}`).kesilen).toBe(0); // durak sözcükler zaten aranmaz: kesme değil
    expect(ftsSorgusu(`"tam ifade" ${terimler(SORGU_AZAMI_TERIM)}`).kesilen).toBe(1); // tırnaklı ifade tek terim: 13 terim → 1 kesildi
    expect(ftsSorgusu("").kesilen).toBe(0);
    expect(ftsSorgusu("---").kesilen).toBe(0);
    expect(ftsSorgusu(terimler(40)).ifade!.split(" OR ")).toHaveLength(SORGU_AZAMI_TERIM); // ifade davranışı değişmedi
  });

  test("hukumet_iki_yazimiyla_aranir: dizin `hükûmet`i `hükumet` diye saklar, sorgu iki yazımı da arar; ekli biçimler dahil", () => {
    for (const s of ["hükümet", "hükûmet", "Hükumet", "HÜKÛMET", "hükûmetin", "hükümetleri", "Hükûmet'in"]) for (const b of ["hükümet", "hükûmet", "hükümeti", "Hükumetin"]) expect(bulur(s, b), `${s} ~ ${b}`).toBe(true);
    for (const b of ["hükümetçe", "hükûmetçe"]) expect(bulur("hükûmetçe", b), b).toBe(true);
    // İki yazım köklemeden ÖNCE ayrılır: `hükümete` dizinde `hüküme` kökündedir.
    for (const b of ["hükümete", "hükûmete"]) for (const s of ["hükûmete", "hükûmet"]) expect(bulur(s, b), `${s} ~ ${b}`).toBe(true);
    expect(ftsSorgusu('"hükûmet konağı" tahliye').ifade).toBe(agirlikli('normal:"hükümet konağı" OR normal:"hükumet konağı" OR kok:"tahli"', TAHLIYE_OBUR));
    // İfadenin içinde iki yazım karışıksa yazıldığı gibi de aranır.
    expect(ftsSorgusu('"hükûmet ve hükümet"').ifade).toBe('normal:"hükümet ve hükümet" OR normal:"hükumet ve hükumet" OR normal:"hükumet ve hükümet"');
    // Yalnız bu sözcük: başka şapkalı sözcük, sözcüğün ortası ve benzer başlayan sözcük eskisi gibi.
    for (const s of ["hâkim", "kâğıt", "hükmetmek", "hükmü"]) expect(ftsSorgusu(s).ifade, s).not.toMatch(/hük[üu]met/);
    expect(ftsSorgusu("antihükûmet").ifade).not.toContain("hükümet");
  });

  // Türkçe klavyesi olmayan (ya da `i`yi `I` diye büyüten) `Ihale` yazar; küçük harfe çevrilince `ıhale` olur, dizinde yalnız `ihale` vardır.
  test.each([
    ["Kamu Ihale Kanunu", ["ihale", "ihalesi"]],
    ["ITIRAZIN IPTALI", ["itirazın", "itiraz", "iptali", "iptal"]],
    ["KIRACININ TAHLIYESI", ["kiracının", "kiracı", "kiracıya", "tahliyesi"]],
    ["MIRASIN REDDI", ["mirasın", "miras", "reddi", "ret"]], // `miras` ancak uyumlu okunuştan (`mirasın`) bulunur
    ["KIDEM TAZMINATI", ["kıdem", "tazminatı", "tazminat"]],
    ["KIDEMI", ["kıdemi"]],
    ["IDARI ICRASI", ["idari", "icrası"]],
    ["ISLAH", ["ıslah", "islah"]],
    ["KISMI DAVA", ["kısmi", "kısmı"]], // ilk `I` `ı`, sondaki `i`
    ["TIBBI", ["tıbbi"]],
    ["SINAI", ["sınai"]],
    ["ZIMNI", ["zımni"]],
    ["KIŞISEL VERI", ["kişisel", "veri"]], // `Ş` yazanın iki `i`yi ayırdığını göstermez: İngilizce ayarlı büyütme de `Ş`yi korur
    ["sınır KIŞISEL", ["kişisel"]],
  ])("buyuk_I_iki_turlu_okunur_%s", (sorgu, bicimler) => {
    for (const b of bicimler) expect(bulur(sorgu, b), b).toBe(true);
  });

  test("buyuk_I_yalniz_yazilan_sozcukte: `İ`, `i` ve `ı` tek okunur; iki okunuş tavanda tek terimdir, durak sözcük yine atılır", () => {
    for (const s of ["ihale", "İhale", "İHALE"]) expect(ftsSorgusu(s).ifade, s).toBe(ftsSorgusu("ihale").ifade);
    expect(ftsSorgusu("ıslah").ifade).not.toContain('"islah');
    expect(ftsSorgusu("KIRA ILE TAHLIYE").ifade).toBe(bitisiksiz("KIRA TAHLIYE"));
    expect(ftsSorgusu("6098 SAYILI KANUN").ifade).toBe(ftsSorgusu("6098 sayılı kanun").ifade);
    const on2 = Array.from({ length: SORGU_AZAMI_TERIM }, (_, i) => `IHALE${String.fromCharCode(97 + i)}`);
    expect(ftsSorgusu(on2.join(" ")).kesilen).toBe(0);
    expect(ftsSorgusu(`${on2.join(" ")} IHALEZ`).kesilen).toBe(1);
  });

  /** Terimin ifadede kaç kez yazıldığı: bm25 yinelenen terimi yeniden puanlar, yani ağırlığıdır. */
  const agirlik = (sorgu: string, terim: string): number => ftsSorgusu(sorgu).ifade!.split(" OR ").filter((t) => t === terim).length;

  test("buyuk_I_sorguda_İ_varken_yalniz_ı: yazan iki harfi ayırıyor", () => {
    for (const [buyuk, kucuk] of [["SINIR TESPİTİ", "sınır tespiti"], ["SINIR TESPI\u0307TI\u0307", "sınır tespiti"], ["KISMİ KABUL ISLAH", "kısmi kabul ıslah"], ['"SINIR DIŞI" İŞLEMİ', '"sınır dışı" işlemi'], ['SINIR "DIŞI İŞLEM"', 'sınır "dışı işlem"'], ["İhale Itirazı", "ihale ıtirazı"]] as const) {
      expect(ftsSorgusu(buyuk).ifade, buyuk).toBe(ftsSorgusu(kucuk).ifade);
    }
  });

  test("buyuk_I_agirliklari: bütünüyle büyük harfli sözcükte öbür okunuş yarım, yalnız baş harfi büyük sözcükte eşit ağırlıktadır", () => {
    const terimler = new Set(ftsSorgusu("SINIR").ifade!.split(" OR "));
    for (const t of terimler) expect(agirlik("SINIR", t), t).toBe(t === 'kok:"sınır"' ? 4 : t === 'kok:"sinir"' ? 2 : 1);
    expect(terimler.size).toBeGreaterThan(2);
    for (const [s, i, n] of [["Ihale", "ihale", 4], ["Icra", "icra", 4], ["Iş", "iş", 1], ["Istinaf", "istinaf", 1]] as const) expect([agirlik(s, `kok:"${kokMetin(normalMetin(s))}"`), agirlik(s, `kok:"${kokMetin(i)}"`)], s).toEqual([n, n]); // son ikisinin öbür terimi yok: ağırlık gerekmez
    expect([agirlik("SINIR Ihale", 'kok:"sinir"'), agirlik("SINIR Ihale", `kok:"${kokMetin("ihale")}"`)]).toEqual([2, 4]);
    // Küçük harfli sorgunun terimleri aynı ağırlıkta kalır, öbür okunuş yalnız yeni terim ekler: `davasinda`nın kökü (`davas`) `davasında`nın öbür köklerinden biridir.
    for (const s of ["alacak davasında", "kıdem tazminatı", "sınır uyuşmazlığı"]) for (const t of new Set(ftsSorgusu(s).ifade!.split(" OR "))) expect(agirlik(s.toLocaleUpperCase("tr"), t), `${s} ${t}`).toBe(agirlik(s, t));
    // Tırnaklı ifade yalnız bütün sözcükleri kendi okunuşundaysa tam ağırlıktadır; öbür terim yoksa oran 2:1 kalır.
    expect(ftsSorgusu('"SINIR Ihalesi"').ifade).toBe([...Array(2).fill('normal:"sınır ıhalesi" OR normal:"sınır ihalesi"'), 'normal:"sinir ıhalesi" OR normal:"sinir ihalesi"'].join(" OR "));
    // Sekizden çok terimde de (öbür kökler aranmaz) oran korunur.
    const uzun = "SINIR dava tapu kayıt miras icra ceza kira tahliye";
    expect([agirlik(uzun, 'kok:"sınır"'), agirlik(uzun, `kok:"${kokMetin("dava")}"`), agirlik(uzun, 'kok:"sinir"')]).toEqual([2, 2, 1]);
  });

  test("buyuk_I_tirnakli_ifadede: her sözcük ayrı okunur; çok sayıda okunuşta ifade şişmez", () => {
    expect(ftsSorgusu('"Kamu Ihale Kanunu"').ifade).toBe('normal:"kamu ıhale kanunu" OR normal:"kamu ihale kanunu"');
    expect(ftsSorgusu('"KIDEM TAZMINATI"').ifade!.split(" OR ")).toContain('normal:"kıdem tazminatı"');
    for (const [yazilan, dogru] of [["YARGILANMA HAKKININ IHLAL EDILDIĞINI", "yargılanma hakkının ihlal edildiğini"], ["ITIRAZIN IPTALI DAVASI", "itirazın iptali davası"]]) {
      expect(ftsSorgusu(`"${yazilan}"`).ifade!.split(" OR "), yazilan).toContain(`normal:"${dogru}"`); // 24 birleşimden biri
    }
    const okunusSayisi = (n: number): number => new Set(ftsSorgusu(`"${"SINIR ".repeat(n)}"`).ifade!.split(" OR ")).size;
    expect([okunusSayisi(5), okunusSayisi(6)]).toEqual([32, 2]); // 64 birleşim sınırı aşar: bütün sözcükler aynı türlü okunur
    const uzun = ftsSorgusu(`"${"KIRACININ ".repeat(12)}"`).ifade!.split(" OR ");
    expect(uzun).toContain(`normal:"${"kiracının ".repeat(12).trim()}"`);
    expect(uzun.length).toBeLessThanOrEqual(16);
  });

  test("hukumet_terim_tavaninda_tek_terim_sayilir", () => {
    const digerleri = (n: number): string => Array.from({ length: n }, (_, i) => `a${i}`).join(" ");
    const tam = ftsSorgusu(`hükûmet ${digerleri(SORGU_AZAMI_TERIM - 1)}`);
    expect(tam.kesilen).toBe(0);
    expect(tam.ifade!.split(" OR ")).toHaveLength(SORGU_AZAMI_TERIM + 1);
    expect(ftsSorgusu(`hükûmet ${digerleri(SORGU_AZAMI_TERIM)}`).kesilen).toBe(1);
  });

  test("tirnak_ve_ozel_karakterlerden_sql_enjeksiyonu_olmaz", () => {
    // Çıktı tek bir MATCH parametresidir; yine de içinde tırnak dengesiz olamaz.
    for (const q of ['"; DROP TABLE parca; --', "' OR 1=1 --", '""" kira """', 'kira" OR "']) {
      const { ifade } = ftsSorgusu(q);
      if (ifade !== null) expect((ifade.match(/"/g) ?? []).length % 2, q).toBe(0);
    }
  });

  test("harf_rakam_icermeyen_terimler_atilir", () => {
    expect(ftsSorgusu("kira _").ifade).toBe(ftsSorgusu("kira").ifade);
    expect(ftsSorgusu("kira _").ifade).toBe(KIRA);
    expect(ftsSorgusu("_ __ ___").ifade).toBeNull();
    expect(ftsSorgusu("kira \u0301").ifade).toBe(KIRA); // yalnız birleşik işaret
    expect(ftsSorgusu('"_" "kira _"').ifade).toBe('normal:"kira"'); // tırnak içi terimde de alfanümerik olmayan belirteç düşer
    expect(ftsSorgusu("madde_5 _").ifade).toBe('kok:"madde_5"'); // `_` içeren ama harf/rakam taşıyan belirteç kalır
  });

  test("durak_sozcukler_yalniz_sorguda_ve_yalniz_tirnaksizda_atilir", () => {
    expect(ftsSorgusu("kira ve tahliye").ifade).toBe(bitisiksiz("kira tahliye")); // aradaki sözcük bitişikliği bozar
    expect(ftsSorgusu("kira ve tahliye").ifade).toBe(agirlikli('kok:"kira" OR kok:"tahli"', KIRA_OBUR, TAHLIYE_OBUR));
    expect(ftsSorgusu("kira ile bir bu şu için gibi olan mi mı mu mü ya da de ki tahliye").ifade).toBe(bitisiksiz("kira tahliye"));
    expect(ftsSorgusu("kira OR tahliye AND NOT depozito NEAR x").ifade).toBe(bitisiksiz("kira tahliye depozito x"));
    // tırnak içinde hiçbir şey atılmaz
    expect(ftsSorgusu('"kira ve tahliye"').ifade).toBe('normal:"kira ve tahliye"');
    expect(ftsSorgusu('"ve" kira').ifade).toBe(agirlikli('normal:"ve" OR kok:"kira"', KIRA_OBUR));
    // başka terim yoksa durak sözcükler korunur (sorgu boşalmaz)
    expect(ftsSorgusu("ve").ifade).toBe('kok:"ve"');
    expect(ftsSorgusu("ve bir").ifade).toBe('kok:"ve" OR kok:"bir"');
    expect(ftsSorgusu("and or not near").ifade).toBe('kok:"and" OR kok:"or" OR kok:"not" OR kok:"near"');
    // bir tırnaklı ifade "başka terim"dir: tırnaksız durak sözcükler atılır
    expect(ftsSorgusu('ve "kira bedeli"').ifade).toBe('normal:"kira bedeli"');
    // durak sözcük başka sözcüğün parçasıysa atılmaz; durak olmayan sözcük kalır
    expect(ftsSorgusu("bir birlik").ifade).toBe(ftsSorgusu("birlik").ifade);
  });

  test("cok_terimli_dogal_dil_sorgusu_OR_ile_birlesir", () => {
    // 14 sözcük; `mi` durak sözcüğü atılınca 13 terim kalır, terim üst sınırı (12) son terimi keser. `AND` ile bu sorgu hiçbir belgeyi eşleştirmezdi (ölçüm: recall@10 %0); `OR` + bm25 ile aranır.
    const soru = "Kiracı kira bedelini iki ay ödemezse ev sahibi sözleşmeyi feshedip tahliye davası açabilir mi";
    expect(soru.split(" ")).toHaveLength(14);
    const { ifade, kesilen } = ftsSorgusu(soru);
    expect(kesilen).toBe(1);
    const terimler = ifade!.split(" OR ");
    expect(terimler).toHaveLength(SORGU_AZAMI_TERIM);
    expect(ifade).not.toContain(" AND ");
    expect(ifade).toMatch(GUVENLI);
    for (const t of terimler) expect(t).toMatch(/^kok:"[^"]+"$/);
    expect(terimler).not.toContain('kok:"mi"');
    // tırnaklı ifade de tek terimdir ve `OR` ile bağlıdır (zorunlu değil, sıralamayı yükseltir)
    const ifadeli = ftsSorgusu(`"haksız fiil" ${soru}`).ifade!;
    expect(ifadeli.split(" OR ")).toHaveLength(SORGU_AZAMI_TERIM); // tırnaklı ifade + 13 terim = 14 → 12'ye kesilir; tırnaklı ifade başta olduğundan kalır
    expect(ifadeli.startsWith('normal:"haksız fiil" OR kok:"kira')).toBe(true);
    expect(ifadeli).not.toContain(" AND ");
  });

  test("siralama_ifadesi", () => {
    // `OR`'lu ifade bm25 ile sıralanmadan anlamsızdır: çağıranlar `ORDER BY bm25(parca_fts)` kullanır (düşük = daha ilgili).
    expect(FTS_SIRALAMA).toBe("bm25(parca_fts)");
  });

  test("durak_listesi_sabit", () => {
    expect([...SORGU_DURAK_SOZCUKLERI].sort()).toEqual(
      ["ve", "veya", "ile", "ya", "da", "de", "ki", "bu", "şu", "bir", "için", "mi", "mı", "mu", "mü", "gibi", "olan", "and", "or", "not", "near"].sort(),
    );
    // durak sözcükler `normalMetin` biçimindedir (küçük harf, Türkçe i/ı): sorguda büyük harfle yazılsalar da atılır
    expect(ftsSorgusu("kira VE MI Mİ MI").ifade).toBe(KIRA);
  });

  test("gecersiz_girdi_null", () => {
    expect(ftsSorgusu(undefined as unknown as string).ifade).toBeNull();
    expect(ftsSorgusu(null as unknown as string).ifade).toBeNull();
  });
});

describe("maskele", () => {
  test("maskeleme", () => {
    const r = maskele("TC 12345678950 IBAN TR330006100519786457841326 tel 0532 123 45 67 a@b.co");
    expect(r.metin).toBe("TC [TCKN] IBAN [IBAN] tel [TELEFON] [EPOSTA]");
    expect(r.sayi).toBe(4);
    expect(maskele("Esas 2016/57111 Karar 2023/6863").sayi).toBe(0); // esas/karar no maskelenmez
    expect(normalMetin("[TCKN] kira")).not.toContain("tckn"); // maske indekslenmez
  });

  test("ortak_ornekler", () => {
    for (const [girdi, metin, sayi] of MASKE_ORNEKLERI) expect(maskele(girdi), girdi).toEqual({ metin, sayi });
  });

  test("tckn_yalniz_gecerli_sagalama_toplaminda", () => {
    // 10000000146: resmî sağlamadan geçen örnek. İlk hane 0 ya da sağlama bozuk olan 11 hane maskelenmez.
    expect(maskele("10000000146").metin).toBe("[TCKN]");
    for (const gecersiz of ["12345678951", "12345678900", "11111111111", "00000000000", "01234567890", "99999999999"]) {
      expect(maskele(gecersiz), gecersiz).toEqual({ metin: gecersiz, sayi: 0 });
    }
    expect(maskele("123456789501").sayi).toBe(0); // 12 hane: 11 haneli geçerli diziyi içerse de tek sayıdır
    expect(maskele("a12345678950b").sayi).toBe(1); // harfe bitişik 11 hane maskelenir (gizlilik önceliği)
  });

  test("iban_ve_kartin_ardindaki_sozcuk_ya_da_rakam_maskeye_katilmaz", () => {
    expect(maskele("IBAN: DE89370400440532013000 ALICI")).toEqual({ metin: "IBAN: [IBAN] ALICI", sayi: 1 });
    expect(maskele("IBAN DE89 3704 0044 0532 0130 00 DEUTSCHE BANK")).toEqual({ metin: "IBAN [IBAN] DEUTSCHE BANK", sayi: 1 });
    expect(maskele("kart 4111 1111 1111 1111 12/25")).toEqual({ metin: "kart [KART] 12/25", sayi: 1 });
    expect(maskele("kart 4111 1111 1111 1111 5 adet")).toEqual({ metin: "kart [KART] 5 adet", sayi: 1 });
    // TR IBAN ve birden çok IBAN/kart yan yana
    expect(maskele("TR33 0006 1005 1978 6457 8413 26 ALICI ADI")).toEqual({ metin: "[IBAN] ALICI ADI", sayi: 1 });
    expect(maskele("GB82 WEST 1234 5698 7654 32 ve DE89370400440532013000 sube")).toEqual({ metin: "[IBAN] ve [IBAN] sube", sayi: 2 });
    expect(maskele("4111 1111 1111 1111 4111 1111 1111 1111")).toEqual({ metin: "[KART] [KART]", sayi: 2 });
    // ülke uzunluğu tabloda olmayan ülkede (`XX`) en uzun geçerli mod-97 öneki aranır; tablodakilerde (`NO`: 15) yalnız kayıt uzunluğu
    expect(maskele("NO93 8601 1117 947 hesap")).toEqual({ metin: "[IBAN] hesap", sayi: 1 });
    // IBAN değilse (mod-97 bozuk) ardındaki sözcükler de dâhil hiçbir şey maskelenmez
    expect(maskele("DE89 3704 0044 0532 0130 02 DEUTSCHE BANK")).toEqual({ metin: "DE89 3704 0044 0532 0130 02 DEUTSCHE BANK", sayi: 0 });
    expect(maskele("XX12 3456 7890 1234 5678").sayi).toBe(0); // bilinmeyen ülke, geçerli mod-97 öneki yok
    // kart: 16 haneli çekirdek Luhn'dan geçmiyorsa ve uzun biçim de geçmiyorsa dokunulmaz
    expect(maskele("kart 4111 1111 1111 1112 12/25").sayi).toBe(0);
  });

  test("kucuk_harf_tire_ve_nokta_ayiricilari", () => {
    expect(maskele("de89370400440532013000")).toEqual({ metin: "[IBAN]", sayi: 1 }); // küçük harfli yabancı IBAN
    expect(maskele("de89 3704 0044 0532 0130 00 alıcı")).toEqual({ metin: "[IBAN] alıcı", sayi: 1 });
    expect(maskele("tr33-0006-1005-1978-6457-8413-26")).toEqual({ metin: "[IBAN]", sayi: 1 }); // tireli, küçük harfli TR IBAN
    expect(maskele("TR33-0006-1005-1978-6457-8413-26")).toEqual({ metin: "[IBAN]", sayi: 1 });
    expect(maskele("4111.1111.1111.1111")).toEqual({ metin: "[KART]", sayi: 1 }); // noktalı kart
    expect(maskele("kart 4111.1111.1111.1111 12/25")).toEqual({ metin: "kart [KART] 12/25", sayi: 1 });
    expect(maskele("1.234.567.890").sayi).toBe(0); // ayırıcı noktalı sıradan sayı kart değildir
  });

  test("esas_karar_numaralari_asla_maskelenmez", () => {
    for (const s of ["2016/57111", "2023/6863", "E. 2016/57111 K. 2017/123", "2019/12345 B. No", "Esas: 2014-12345 Karar: 2015-6789"]) {
      expect(maskele(s), s).toEqual({ metin: s, sayi: 0 });
    }
  });

  test("iban_kart_telefon_eposta_bicimleri", () => {
    expect(maskele("TR33 0006 1005 1978 6457 8413 26").metin).toBe("[IBAN]");
    expect(maskele("TR330006100519786457841326").metin).toBe("[IBAN]");
    expect(maskele("TR33000610051978645784132").sayi).toBe(0); // bir hane eksik
    expect(maskele("DE89370400440532013000").metin).toBe("[IBAN]");
    expect(maskele("DE89370400440532013001").sayi).toBe(0); // mod-97 bozuk
    expect(maskele("4111 1111 1111 1111").metin).toBe("[KART]");
    expect(maskele("4111-1111-1111-1111").metin).toBe("[KART]");
    expect(maskele("4111111111111112").sayi).toBe(0); // Luhn bozuk
    for (const t of ["0532 123 45 67", "0532-123-45-67", "05321234567", "+90 532 123 45 67", "0090 532 123 45 67", "0 (212) 123 45 67", "(0212) 123 45 67"]) {
      expect(maskele(`tel ${t} son`).metin, t).toBe("tel [TELEFON] son");
    }
    expect(maskele("532 123 45 67").sayi).toBe(0); // ön eksiz sayı telefon sayılmaz
    expect(maskele("1234567890").sayi).toBe(0); // vergi kimlik no
    for (const e of ["a@b.co", "ad.soyad+x@ornek.test", "ŞÜKRÜ@örnek.test"]) expect(maskele(`x ${e}, y`).metin, e).toBe("x [EPOSTA], y");
    expect(maskele("a@b").sayi).toBe(0); // alan adında nokta yok
  });

  test("idempotent_saf_ve_belirtecler_normalMetinde_yok", () => {
    const girdi = "TC 12345678950 IBAN TR330006100519786457841326 tel 0532 123 45 67 a@b.co kart 4111 1111 1111 1111";
    const bir = maskele(girdi);
    expect(maskele(girdi)).toEqual(bir);
    expect(maskele(bir.metin)).toEqual({ metin: bir.metin, sayi: 0 });
    expect(normalMetin(bir.metin)).toBe("tc ıban tel kart"); // büyük `I` Türkçede `ı` olur; maske belirteçleri düşer
    expect(MASKE_BELIRTECLERI).toEqual(["[TCKN]", "[IBAN]", "[KART]", "[TELEFON]", "[EPOSTA]"]);
  });

  test("canli_maskenin_ek_kaliplari_arsivin_maskesine_girmez", () => {
    // Arşive yazılan metin `maskele`nin çıktısıdır; değişirse `ISLEME_SURUMU` artmalıdır.
    const g = "tel (312) 291 44 44, 532 123 45 67; T.C. Kimlik No: 12345678901";
    expect(maskele(g)).toEqual({ metin: g, sayi: 0 });
    expect(maskeleCanli(g)).toBe("tel [TELEFON], [TELEFON]; T.C. Kimlik No: [TCKN]");
  });

  test("buyuk_ve_zararli_girdide_dogrusal_sure", () => {
    const girdiler = [
      "a".repeat(300_000), // `@`sız uzun harf koşusu
      "1".repeat(300_000),
      "0 ".repeat(150_000),
      "m ".repeat(150_000) + "madde ".repeat(50_000) + "1".repeat(50_000),
      "TR33 ".repeat(60_000),
      "a@".repeat(150_000),
      "ab12 ".repeat(100_000), // her sözcük IBAN adayı: mod-97 artımlı hesaplanır
      "AB12 3456 7890 ".repeat(40_000),
      "4111 ".repeat(100_000),
      "49 ".repeat(200_000) + "uncu", // sıralı madde: sıra eki yok
      "9".repeat(500_000) + "uncu madde",
      "Kimlik ".repeat(60_000),
      "49. madde ".repeat(60_000),
      "Madde 5 uyarınca kiracının tazminat 6098 sayılı kanun, 0532 123 45 67 ".repeat(5_000),
    ];
    for (const g of girdiler) {
      const t0 = performance.now();
      maskeleCanli(g);
      normalMetin(g);
      expect(performance.now() - t0, g.slice(0, 20)).toBeLessThan(5_000);
    }
  });
});

describe("öbekli TCKN ve sorgu maskesi", () => {
  // 10000000146 sağlaması tutan uydurma numaradır.
  test("canlı maske: sağlaması tutan üçlü yazım maskelenir", () => {
    expect(maskeleCanli("numarası 100 000 001 46 olan")).toBe("numarası [TCKN] olan");
    expect(maskeleCanli("(100 000 001 46).")).toBe("([TCKN]).");
  });

  test("sorgu maskesi: başında 0 olmayan cep, öbekli ve bitişik", () => {
    for (const t of ["532 123 45 67", "5321234567", "100 000 001 46"]) expect(maskeleSorgu(`ara ${t} son`), t).toMatch(/^ara \[(TELEFON|TCKN)\] son$/);
    expect(maskeleSorgu("5321234567.")).toBe("[TELEFON].");
  });

  test("«TR» ile başlayan öbekli numara belgede durur, dışarıya giden sorguda maskelenir", () => {
    expect(maskeleCanli("TR 100 000 001 46")).toBe("TR 100 000 001 46");
    expect(maskeleSorgu("TR 100 000 001 46")).toBe("TR [TCKN]");
  });

  test.each([
    "E. 2016/57111 K. 2017/5321",
    "karar 2023/5321234567",
    "5321234567 TL alacak",
    "5.321.234.567 lira",
    "tutar 100 000 001 46 TL",
    "6098 sayılı Kanun 532. madde",
    "123456789012 barkod",
    "15321234567 sıra",
    "sicil 5761234567",
    "5111234567 dosya",
    "111 222 333 44 sıra",
    "sütunlar 100 000 001 46 200",
    "7 100 000 001 46",
    "TR12 5321234567X",
    "no A5321234567",
  ])("yanlış maskelenmez: %s", (t) => {
    expect(maskeleSorgu(t)).toBe(t);
  });

  test("arşiv maskesi değişmez", () => {
    const g = "100 000 001 46 ve 5321234567";
    expect(maskele(g)).toEqual({ metin: g, sayi: 0 });
  });
});

describe("sorgu maskesinin ayraçlı yazımları", () => {
  test.each(["532.123.45.67", "532 1234567", "532-123-45-67", "532\u00a0123\u00a045\u00a067"])("cep: %j", (t) => {
    expect(maskeleSorgu(`ara ${t} son`)).toBe("ara [TELEFON] son");
  });
  test.each(["100.000.001.46", "100-000-001-46", "100\u00a0000\u00a0001\u00a046", "100  000  001  46"])("kimlik: %j", (t) => {
    expect(maskeleSorgu(`ara ${t} son`)).toBe("ara [TCKN] son");
  });
  test.each(["100 000 001 46 Euro", "100 000 001 46 USD", "100 000 001 46 Türk Lirası", "100 000 001 46 adet", "100 000 001 46 €"])("tutar ya da adet maskelenmez: %s", (t) => {
    expect(maskeleCanli(t)).toBe(t);
    expect(maskeleSorgu(t)).toBe(t);
  });
  test.each(["532.123.456,78 TL", "532 1234567 TL", "111.222.333.44", "E. 2023/532.1234567", "01.02.2007 532", "5510 81 2026 prim", "5411 2026-12 değişiklik", "5018 12 2024", "TBK 506 507 508 5 maddeleri", "532 2019 145 sayılı karar", "540-541-542-1"])("yanlış maskelenmez: %s", (t) => {
    expect(maskeleSorgu(t)).toBe(t);
  });
  test("uzun girdide hızlı", () => {
    const once = performance.now();
    maskeleSorgu("532 ".repeat(50_000) + "100.000.".repeat(20_000) + "5".repeat(100_000));
    expect(performance.now() - once).toBeLessThan(5_000);
  });
});
