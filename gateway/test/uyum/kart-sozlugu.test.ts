// İş kartının sözlüğü (kit spec §6.3, §6.5): `kurallar/kart/{sorular,bosluklar}.yaml` → `kurallar.json` `kart_sozlugu`. Biçimi `contract/schemas/kart-sozlugu.schema.json` ile zod `KartSozlugu`,
// içeriği `scripts/kurallar-kart.mjs` `sozlukHatalari` denetler. Gerçek sözlük YAML'dan okunur; katalogdaki kopyanın onunla aynı olduğunu `gomulu_sozluk_yaml_ile_ayni` sınar.
// `docs/uyum-kapsam.md` ile bağı: kapsam-belgesi.test.ts. Testler ağa gitmez.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import { parse } from "yaml";

import { kartSozluguDogrulayicisi, kuralDogrulayicilari } from "../../scripts/kurallar-ajv.mjs";
import { ayristir, uret } from "../../src/tr-uri";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { tetikAlanlari, tetikDegerlendir } from "../../src/uyum/tetik";
import { ISLER, KartSozlugu, Katalog, type ProfilAlani, ProjeProfili } from "../../src/uyum/tipler";
import { ALT_SUREC_TEST_ZAMAN_ASIMI_MS, calistir, DEPO_KOKU, fiksturKopyala, GATEWAY, geciciTemizle, oku } from "./yardimci";

type Json = any;

const { sozlukHatalari }: { sozlukHatalari(sozluk: Json, kurallar: Json[], secenek: { zorunlu: boolean }): string[] } = await import(
  /* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "kurallar-kart.mjs")).href
);

afterAll(geciciTemizle);

/** En küçük geçerli sözlük; testler üzerinde oynar. */
const B1: Json = { no: "B1", konu: "TEST konusu", isler: ["silme"], metin: "tohum" };
const S: Json = { sorular: { kisisel_veri: "TEST: Kişisel veri işliyor musunuz?" }, bosluklar: [B1] };
/** Kuralın `sozlukHatalari`nın baktığı alanları. */
const kural = ({ tr_uri = "tr://kanun/6698/m1", ...ek }: Json = {}): Json => ({ kimlik: "kvkk.test.deneme", durum: "ajan_incelemeli", tetik: { kisisel_veri: true }, dayanaklar: [{ tr_uri }], ...ek });
const hatalar = (sozluk: Json, kurallar: Json[] = [], zorunlu = false): string[] => sozlukHatalari({ ...S, ...sozluk }, kurallar, { zorunlu });

/** Gerçek sözlük: iki YAML dosyası. */
const yamlOku = (ad: string): Json => parse(oku(join(DEPO_KOKU, "kurallar", "kart", ad)));
const GERCEK: KartSozlugu = { ...yamlOku("sorular.yaml"), ...yamlOku("bosluklar.yaml") };
const KATALOG = Katalog.parse(kurallarJson as unknown);

describe("sözlük içerik denetimleri", () => {
  test("tetikteki_her_alanin_sorusu_var: dönebilir kuralın ya da boşluk satırının tetiğinde geçen alan, sorusu yoksa adıyla hata verir", () => {
    const ALANLAR = ["kisisel_veri", "cocuk_kullanici", "ticari_ileti", "calisan_sayisi"];
    const tetik = { tum: [{ kisisel_veri: true }, { herhangi: [{ degil: { cocuk_kullanici: true } }, { alan: "ticari_ileti", icinde: ["sms"] }] }, { alan: "calisan_sayisi", ">=": 50 }, { her_zaman: true }] };
    const sorular = (haric?: string): Json => Object.fromEntries(ALANLAR.filter((a) => a !== haric).map((a) => [a, "TEST sorusu?"]));
    expect(hatalar({ sorular: sorular(), bosluklar: [{ ...B1, tetik }] }, [kural({ tetik })])).toEqual([]);
    for (const alan of ALANLAR) {
      expect(hatalar({ sorular: sorular(alan) }, [kural({ tetik })]), alan).toEqual([expect.stringContaining(`sorular.${alan}`)]);
      expect(hatalar({ sorular: sorular(alan), bosluklar: [{ ...B1, tetik }] }), alan).toEqual([expect.stringMatching(new RegExp(`sorular\\.${alan}\\b.*B1`))]);
      expect(hatalar({ sorular: sorular(alan) }, [kural({ tetik, durum: "taslak" })]), alan).toEqual([]); // taslak dönmez: alanı sorulmaz
    }
  });

  test("kapanan_bosluk_reddedilir: kuralın dayanağı satırın adresi ya da altıysa", () => {
    const b = (adres: string) => hatalar({ bosluklar: [{ ...B1, adres }] }, [kural({ tr_uri: "tr://kanun/6698/m9/f4" })]);
    expect(b("tr://kanun/6698/m9")).toEqual([expect.stringContaining("B1")]);
    expect(b("tr://kanun/6698/m9/f4")).toEqual([expect.stringMatching(/B1.*kvkk\.test\.deneme/)]); // kapatan kural adıyla söylenir
    expect(b("tr://kanun/6698/m90")).toEqual([]); // önek tuzağı: m9 ≠ m90
    expect(hatalar({ bosluklar: [{ ...B1, adres: "tr://kanun/6698/m9" }] }, [kural({ tr_uri: "tr://kanun/6698/m90/f4" })])).toEqual([]);
    expect(hatalar({ bosluklar: [{ ...B1, adres: "tr://kanun/5651/m9" }] }, [kural({ tr_uri: "tr://kanun/5651/m9-a/f1" })])).toEqual([]); // m9 ≠ m9/A
    expect(b("tr://kanun/6698/m9/f4/b-a")).toEqual([]); // kural daha geniş maddeye dayanıyor: boşluk açık
    expect(hatalar({ bosluklar: [{ ...B1, adres: "tr://yonetmelik/20237" }] }, [kural({ tr_uri: "tr://yonetmelik/20237/m2" })])).toEqual([expect.stringContaining("B1")]); // bütün bir düzenleme
  });

  test("yalniz_taslagin_dayandigi_bosluk_acik_kalir: istisnanın dayanağı da boşluğu kapatmaz", () => {
    const bosluklar = [{ ...B1, adres: "tr://kanun/6698/m9" }];
    const tr_uri = "tr://kanun/6698/m9/f4";
    expect(hatalar({ bosluklar }, [kural({ tr_uri, durum: "taslak" })])).toEqual([]);
    expect(hatalar({ bosluklar }, [kural({ istisnalar: [{ dayanak: { tr_uri }, ozet: "TEST" }] })])).toEqual([]);
    expect(hatalar({ bosluklar }, [kural({ tr_uri, durum: "kaynak_dogrulandi" })])).toEqual([expect.stringContaining("B1")]);
  });

  test.each([
    ["taslak kuralından bekleniyor", "taslak"],
    ["TASLAĞIN konusu", "taslağ"],
    ["kvkk.test.bekleyen_kural konusu", "kvkk.test.bekleyen_kural"],
    ["Bu işlem Kanuna uygundur", "uygundur"],
    ["Ceza almaz", "ceza almaz"],
    ["tr://kanun/6698/m9 hükmü", "tr://"],
    ["İhlalin 72 saat içinde bildirimi", "72 saat"],
    ["Belgelerin on yıl saklanması", "on yıl"],
    ["İnceleme notu: kaynak bekleniyor", "İnceleme notu"],
  ])("bosluk_taslagi_ele_vermez: «%s» konu da soru da olamaz", (metin, bulunan) => {
    const kurallar = [kural({ kimlik: "kvkk.test.bekleyen_kural", durum: "taslak" })];
    expect(hatalar({ bosluklar: [{ ...B1, konu: metin }] }, kurallar)).toEqual([expect.stringMatching(/bosluklar\[0\].*B1/)]);
    expect(hatalar({ bosluklar: [{ ...B1, konu: metin }] }, kurallar)[0]).toContain(bulunan);
    expect(hatalar({ sorular: { ...S.sorular, sektor: metin } }, kurallar)).toEqual([expect.stringContaining("sorular.sektor")]);
  });

  test("kuralsiz_is_yalniz_zorunluyken_hata: işin dönebilir bir kuralı olmalı", () => {
    const kartli = (isler: readonly string[], durum = "ajan_incelemeli"): Json => kural({ durum, kart: { isler } });
    const digerleri = ISLER.filter((i) => i !== "olay_mudahalesi");
    expect(hatalar({}, [kartli(ISLER)], true)).toEqual([]);
    expect(hatalar({}, [kartli(digerleri)], true)).toEqual([expect.stringContaining("olay_mudahalesi")]);
    expect(hatalar({}, [kartli(digerleri), kartli(["olay_mudahalesi"], "taslak"), kural()], true)).toEqual([expect.stringContaining("olay_mudahalesi")]);
    expect(hatalar({}, [kartli(digerleri)], false)).toEqual([]);
  });
});

describe("derleyici sözlüğü gömer", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  const derle = (kok: string, ...ek: string[]) => calistir("--kok", kok, ...ek);
  const ciktiYolu = (kok: string): string => join(kok, "gateway", "src", "uretilen", "kurallar.json");
  const ciktiOku = (kok: string): Json => JSON.parse(readFileSync(ciktiYolu(kok), "utf-8"));
  /** Fikstürdeki dönebilir iki kuralın tetiklerinde geçen alanlar. */
  const SOZLUK: Json = {
    sorular: Object.fromEntries(["kisisel_veri", "yurt_disi_aktarim", "aktarim_dayanagi", "sunucu_ulkeleri", "sektor"].map((a) => [a, `TEST: ${a} sorusu?`])),
    bosluklar: [B1, { no: "B2", konu: "TEST kamu konusu", isler: [], tetik: { sektor: "kamu" }, adres: "tr://yonetmelik/9999", metin: "canli" }],
  };
  /** `kurallar/kart/`ı yazar: JSON, YAML'ın alt kümesidir. Metin verilirse olduğu gibi yazılır; `null` dosyayı yazmaz. */
  const kartliKok = ({ sorular = { sorular: SOZLUK.sorular }, bosluklar = { bosluklar: SOZLUK.bosluklar } }: Json = {}): string => {
    const kok = fiksturKopyala();
    mkdirSync(join(kok, "kurallar", "kart"));
    for (const [ad, icerik] of Object.entries({ "sorular.yaml": sorular, "bosluklar.yaml": bosluklar })) {
      if (icerik !== null) writeFileSync(join(kok, "kurallar", "kart", ad), typeof icerik === "string" ? icerik : JSON.stringify(icerik), "utf-8");
    }
    return kok;
  };
  const hataBekle = (kok: string, ...parcalar: string[]): string => {
    const sonuc = derle(kok);
    expect(sonuc.status).toBe(1);
    for (const parca of parcalar) expect(sonuc.stderr).toContain(parca);
    expect(existsSync(ciktiYolu(kok))).toBe(false);
    return sonuc.stderr;
  };

  test("sozluk_gomulur_ve_surume_girer: dizin yoksa alan yazılmaz; kurallar etkilenmez", () => {
    const sozluksuz = fiksturKopyala();
    expect(derle(sozluksuz).status).toBe(0);
    expect(ciktiOku(sozluksuz)).not.toHaveProperty("kart_sozlugu");

    const kok = kartliKok();
    expect(derle(kok)).toMatchObject({ status: 0, stderr: "" });
    const katalog = ciktiOku(kok);
    expect(katalog.kart_sozlugu).toEqual(SOZLUK);
    expect(katalog.kurallar).toEqual(ciktiOku(sozluksuz).kurallar);
    expect(katalog.katalog_surumu).not.toBe(ciktiOku(sozluksuz).katalog_surumu);
    expect(Katalog.safeParse(katalog).success).toBe(true);
    expect(derle(kok, "--kontrol").status).toBe(0);

    const degisen = kartliKok({ sorular: { sorular: { ...SOZLUK.sorular, sektor: "TEST: başka bir soru?" } } });
    expect(derle(degisen).status).toBe(0);
    expect(ciktiOku(degisen).katalog_surumu).not.toBe(katalog.katalog_surumu);
  });

  test("kart_dizininde_yalniz_iki_dosya: ikisi birlikte olmalı, başka her girdi hatadır", () => {
    const yabanci = kartliKok();
    writeFileSync(join(yabanci, "kurallar", "kart", "not.txt"), "x", "utf-8");
    mkdirSync(join(yabanci, "kurallar", "kart", "alt"));
    writeFileSync(join(yabanci, "kurallar", "kart", "kvkk.test.yeni.yaml"), "x: 1\n", "utf-8"); // kural sanılmaz
    const stderr = hataBekle(yabanci, "kurallar derlenemedi (3 hata)");
    for (const ad of ["not.txt", "alt", "kvkk.test.yeni.yaml"]) expect(stderr).toContain(`tanınmayan dosya/bağlantı: kart/${ad}`);

    hataBekle(kartliKok({ bosluklar: null }), "kurallar derlenemedi (1 hata)", "kurallar/kart/bosluklar.yaml: dosya yok (kart/ dizini varsa sorular.yaml ve bosluklar.yaml birlikte olmalı)");
  });

  test("hata_dosyasiyla_bildirilir: YAML, anahtar, şema ve içerik hatası; bozuk tetik tek satırdır", () => {
    hataBekle(kartliKok({ sorular: "sorular: [\n", bosluklar: { sorular: {} } }), "sorular.yaml: YAML okunamadı", "bosluklar.yaml: bilinmeyen anahtar: sorular", "bosluklar.yaml: 'bosluklar' anahtarı yok");
    hataBekle(
      kartliKok({ sorular: { sorular: { yok_alan: "TEST?", sektor: "x".repeat(141) } }, bosluklar: { bosluklar: [{ ...B1, not: "x" }, { ...B1, tetik: { sektor: "yok" } }] } }),
      "kurallar derlenemedi (4 hata)",
      "kurallar/kart/sorular.yaml: şema: /sorular: bilinmeyen alan: yok_alan",
      "kurallar/kart/sorular.yaml: şema: /sorular/sektor",
      "kurallar/kart/bosluklar.yaml: şema: /bosluklar/0: bilinmeyen alan: not",
      "kurallar/kart/bosluklar.yaml: şema: /bosluklar/1/tetik/sektor",
    );
    const dongu = "bosluklar:\n  - no: B1\n    konu: TEST konusu\n    isler: []\n    metin: tohum\n    tetik: &t\n      degil: *t\n";
    hataBekle(kartliKok({ bosluklar: dongu }), "kurallar derlenemedi (1 hata)", "kurallar/kart/bosluklar.yaml: şema: /bosluklar: belge doğrulanamadı: kendine dönen");
    hataBekle(kartliKok({ bosluklar: { bosluklar: [{ ...B1, adres: "tr://kanun/6698/m9" }] } }), "kurallar derlenemedi (1 hata)", "kurallar/kart: bosluklar[0] (B1)");
  });

  test("kart_zorunlu_secenegi_sozluge_de_uygulanir: hiçbir kuralı olmayan iş adıyla söylenir", () => {
    expect(derle(kartliKok(), "--kart-zorunlu").stderr).toContain("'olay_mudahalesi' işinin");
  });
});

describe("KartSozlugu: zod ↔ JSON Şema", () => {
  const ajvSozluk = kartSozluguDogrulayicisi(kuralDogrulayicilari().ajv);
  const bosluk = (ek: Json): Json => ({ ...S, bosluklar: [{ ...B1, ...ek }] });
  const soru = (metin: unknown, alan = "sektor"): Json => ({ ...S, sorular: { [alan]: metin } });
  const eksik = (alan: string): Json => ({ ...S, bosluklar: [Object.fromEntries(Object.entries(B1).filter(([a]) => a !== alan))] });

  test.each<[string, Json, boolean]>([
    ["en küçük", S, true],
    ["gerçek sözlük", GERCEK, true],
    ["boş sözlük", { sorular: {}, bosluklar: [] }, true],
    ["bütün isteğe bağlı alanlar", bosluk({ tetik: { herhangi: [{ sektor: "kamu" }, { alan: "calisan_sayisi", ">=": 50 }] }, adres: "tr://yonetmelik/20237", metin: "canli" }), true],
    ["işsiz satır", bosluk({ isler: [] }), true],
    ["on dört iş", bosluk({ isler: [...ISLER] }), true],
    ["aynı iş iki kez", bosluk({ isler: ["silme", "silme"] }), false],
    ["bilinmeyen iş", bosluk({ isler: ["yok"] }), false],
    ["aynı numaralı iki satır", { ...S, bosluklar: [B1, { ...B1, konu: "TEST öbür konusu" }] }, true],
    ["80 emojili konu", bosluk({ konu: "😀".repeat(80) }), true], // uzunluk kod noktasıdır
    ["81 emojili konu", bosluk({ konu: "😀".repeat(81) }), false],
    ["boşluktan konu", bosluk({ konu: "  " }), false],
    ["140 emojili soru", soru("😀".repeat(140)), true],
    ["141 emojili soru", soru("😀".repeat(141)), false],
    ["boş soru", soru(""), false],
    ["metin olmayan soru", soru(null), false],
    ["bilinmeyen alanın sorusu", soru("TEST?", "yok_alan"), false],
    ["no B0", bosluk({ no: "B0" }), false],
    ["no B01", bosluk({ no: "B01" }), false],
    ["no b1", bosluk({ no: "b1" }), false],
    ["no sonunda yeni satır", bosluk({ no: "B1\n" }), false],
    ["no B120", bosluk({ no: "B120" }), true],
    ["bozuk tetik", bosluk({ tetik: { sektor: "yok" } }), false],
    ["boş adres", bosluk({ adres: null }), false],
    ["tr:// olmayan adres", bosluk({ adres: "https://www.mevzuat.gov.tr/" }), false],
    ["bilinmeyen metin değeri", bosluk({ metin: "yok" }), false],
    ["satırda fazla alan", bosluk({ kural: "x" }), false],
    ["no eksik", eksik("no"), false],
    ["konu eksik", eksik("konu"), false],
    ["isler eksik", eksik("isler"), false],
    ["metin eksik", eksik("metin"), false],
    ["sorular eksik", { bosluklar: [] }, false],
    ["bosluklar eksik", { sorular: {} }, false],
    ["fazla üst alan", { ...S, notlar: [] }, false],
    ["kök dizi", [], false],
  ])("ikisi_ayni_karari_verir: %s", (_ad, belge, beklenen) => {
    expect(ajvSozluk(belge), JSON.stringify(ajvSozluk.errors)).toBe(beklenen);
    expect(KartSozlugu.safeParse(belge).success).toBe(beklenen);
  });
});

describe("gerçek sözlük (kurallar/kart/)", () => {
  test("gomulu_sozluk_yaml_ile_ayni", () => {
    expect((kurallarJson as Json).kart_sozlugu).toEqual(GERCEK);
  });

  test("sozluk_katalogla_tutarli: her tetik alanının sorusu var, kapanmış boşluk yok, metinler temiz", () => {
    expect(hatalar(GERCEK, KATALOG.kurallar)).toEqual([]);
    // Bağımsız denetim: alanları burada çalışma anının kendi okuyucusu sayar. Kullanılmayan soru da kalmaz.
    const tetikler = [...KATALOG.kurallar.filter((k) => k.durum !== "taslak").map((k) => k.tetik), ...GERCEK.bosluklar.flatMap((b) => b.tetik ?? [])];
    const beklenen = new Set<string>(tetikler.flatMap(tetikAlanlari));
    expect(Object.keys(GERCEK.sorular).sort()).toEqual([...beklenen].sort());
  });

  test("bosluk_adresleri_acilir: her adres ayrıştırılır ve kanoniktir", () => {
    const adresler = GERCEK.bosluklar.flatMap((b) => b.adres ?? []);
    expect(adresler.length).toBeGreaterThan(0);
    for (const adres of adresler) {
      const parcalar = ayristir(adres);
      expect(parcalar, adres).not.toBeNull();
      expect(uret(parcalar!), adres).toBe(adres);
    }
  });

  test("soru_alan_tanimindan_dar_degil: tanımın saydığı her hâl soruda da geçer; dar soruya «hayır» diyen kullanıcı kuralı sessizce düşürürdü", () => {
    const s = GERCEK.sorular;
    expect(s.odeme_hizmeti_sunma).toMatch(/ödeme emri/);
    expect(s.odeme_hizmeti_sunma).toMatch(/hesap bilgi/);
    expect(s.b2c_satis).toMatch(/satıcı/);
    expect(s.b2c_satis).toMatch(/hizmet satın alan/);
    expect(s.kritik_altyapi).toMatch(/siz ya da müşteriniz/i);
    expect(s.abonelik_modeli).toMatch(/tüketiciye abonelik/i);
    expect(s.cocuk_kullanici).toMatch(/yönelik mi/);
    expect(s.cocuk_kullanici).toMatch(/yaş sormasanız da/); // yaş sormayan uygulama «biliyor musunuz»a dürüstçe «hayır» derdi
    expect(s.cocuk_kullanici).toMatch(/bekliyor/); // yayına çıkmamış ürünün henüz kullanıcısı yoktur
    expect(s.aktarim_dayanagi).toMatch(/bağlayıcı şirket kuralları/);
    // 6698 m.6/1'in saydığı veri türleri
    for (const tur of [/ırk/, /köken/, /siyasi/, /din/, /inanç/, /kıyafet/, /dernek/, /vakıf/, /sendika/, /sağlık/, /cinsel/, /mahkûmiyet/, /biyometri/, /genetik/]) expect(s.ozel_nitelikli_veri).toMatch(tur);
    // 5651 m.2'nin rolleri: içerik, yer, erişim, toplu kullanım, sosyal ağ
    for (const rol of [/içeri[kğ]/, /barındır/, /erişim/, /internet/, /sosyal ağ/]) expect(s.internet_hizmet_rolleri).toMatch(rol);
    for (const kanal of [/SMS/, /e-posta/, /arama/, /bildirim/, /mesajlaşma/]) expect(s.ticari_ileti).toMatch(kanal);
    expect(s.aracilik_hizmeti).toMatch(/ilan/);
    expect(s.isleme_sartlari).toMatch(/hepsi/); // eksik yazılan şarta bağlı kural dönmez
  });

  test("kart_sorusu_var: isletme_turu sorusu dört değerin kapsadığı herkesi anar", () => {
    // Üç kural taslakken derleyici soruyu aramaz (dönmeyen kuralın alanı sorulmaz); soru kurallar yayımlanmadan hazır olmalı.
    // İşletmesini kapatan ya da henüz kurmayan kişi «işletme yok» derse üç kural sessizce düşer: saklama ticareti bırakanda da sürer (6102 m.82/8).
    for (const kim of [/kapanan\/kurulacak işletme dâhil/, /şirket/, /kooperatif/, /dernek/, /vakıf/, /tacir/, /esnaf/, /serbest meslek/, /çiftçi/, /işletme(niz)? yok/]) expect(GERCEK.sorular.isletme_turu).toMatch(kim);
  });

  const donebilirKural = (kimlik: string) => {
    const kural = KATALOG.kurallar.find((k) => k.kimlik === kimlik && k.durum !== "taslak");
    if (kural === undefined) throw new Error(`dönebilir kural yok: ${kimlik}`);
    return kural;
  };
  const kuralSonucu = (kimlik: string, profil: Json) => tetikDegerlendir(donebilirKural(kimlik).tetik, ProjeProfili.parse(profil)).sonuc;

  // Sözcük deseni, eksik sözün bedelini göstermez. Her satır: sorunun seslenmesi gereken proje, onu soruda anan söz, doğru yanıt, söz yokken verdiği yanıt ve motorun o yanıtla düşürdüğü kurallar.
  test.each<[proje: string, alan: ProfilAlani, sozler: RegExp[], profil: Json, dogru: unknown, dar: unknown, kurallar: string[]]>([
    ["müşterisi adına veri işleyen, kendi üyesi de olan SaaS", "veri_isleme_rolu", [/yalnız başkası adına/, /kendi üye/], { kisisel_veri: true }, "her_ikisi", "isleyen",
      ["kvkk.ilgili_kisi.haklar", "kvkk.imha.sebeplerin_ortadan_kalkmasi", "kvkk.veri_ihlali.bildirim_en_kisa_surede"]],
    ["kullanıcı içeriğini barındıran sosyal ağ", "internet_hizmet_rolleri", [/kullanıcı içeriği barındırma/], {}, ["sosyal_ag_saglayici", "yer_saglayici"], ["sosyal_ag_saglayici"],
      ["internet.yer_saglayici.hukuka_aykiri_icerik", "internet.icerik_cikarma.karar_uygulama_suresi"]],
    ["bankaya, verisine erişmeden hizmet veren tedarikçi", "banka_hizmet_saglayicisi", [/hizmet veriyor ya da/], { sektor: "saas" }, true, false, ["bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi"]],
    ["bakiyesi kullanıcılar arasında geçen uygulama", "elektronik_para_ihraci", [/kişi ya da işletme/], { sektor: "saas" }, true, false, ["odeme.izin.elektronik_para_ihraci_izni"]],
    ["güvenlik tedbiri kaydı tutan proje", "ozel_nitelikli_veri", [/sabıka/], { kisisel_veri: true }, true, false, ["kvkk.ozel_nitelikli.yeterli_onlemler"]],
    ["reklam geliriyle yaşayan ücretsiz uygulama", "elektronik_ticaret", [/reklam geliri/], {}, true, false, ["e_ticaret.hizmet_saglayici.sozlesme_oncesi_bilgi", "e_ticaret.siparis.siparis_esaslari"]],
    ["kritik altyapı olup olmadığını bilmeyen proje", "kritik_altyapi", [/«bilmiyorum» deyin/], { sektor: "saas", kamu_kurumu_musterisi: false }, "bilinmiyor", false, ["kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri"]],
    ["başka sağlayıcının kartını tanımlatan, fon tutmayan cüzdan", "odeme_hizmeti_sunma", [/cüzdan/], { sektor: "saas", elektronik_para_ihraci: false }, true, false, ["odeme.izin.odeme_hizmeti_tcmb_izni"]],
    ["yalnız kutlama iletisi gönderen işletme", "ticari_ileti", [/kutlama/], {}, ["sms"], [], ["ticari_ileti.onay.onceden_onay"]],
    ["kargo firmasına adres veren mağaza", "yurt_ici_aktarim", [/kargo/], { kisisel_veri: true }, true, false, ["kvkk.isleme.yurt_ici_aktarim"]],
  ])("dar_soru_kurali_dusurur: %s kendini soruda görmezse kuralı sessizce düşer", (_proje, alan, sozler, profil, dogru, dar, kurallar) => {
    for (const soz of sozler) expect(GERCEK.sorular[alan]).toMatch(soz);
    for (const kimlik of kurallar) {
      expect(kuralSonucu(kimlik, { ...profil, [alan]: dogru }), `${kimlik}, doğru yanıt`).not.toBe("yanlis");
      expect(kuralSonucu(kimlik, { ...profil, [alan]: dar }), `${kimlik}, dar sorunun yanıtı`).toBe("yanlis");
    }
  });

  /** Örnek profil (`contract/fixtures/uyum-profilleri.json`): alanlarını projeye bakan bir ajan doldurdu, yani doğru yanıtı taşır. */
  const ORNEKLER: { kimlik: string; profil: Json }[] = JSON.parse(oku(join(DEPO_KOKU, "contract", "fixtures", "uyum-profilleri.json"))).profiller;
  const ornek = (no: string): Json => {
    const p = ORNEKLER.find((x) => x.kimlik.startsWith(`${no}-`));
    if (p === undefined) throw new Error(`örnek profil yok: ${no}`);
    return p.profil;
  };

  // Ters yön: tanımdan geniş soruya ilgisiz proje de «evet» der ve ona düşmeyen yükümlülük döner. `profil` doğru yanıtı taşır; söz soruda olmasaydı proje `genis` yanıtını verirdi.
  test.each<[proje: string, alan: ProfilAlani, soz: RegExp, profil: Json, genis: unknown, kural: string]>([
    ["internet bağlantısı ve sosyal medya hesabı olan mağaza (p01)", "internet_hizmet_rolleri", /sunuyorsunuz/, ornek("p01"), ["icerik_saglayici", "erisim_saglayici", "sosyal_ag_saglayici"], "internet.erisim_saglayici.yukumlulukler"],
    ["müşterisinin faturasını saklayan SaaS (p19)", "internet_hizmet_rolleri", /ilan\/yorum\/site gibi/, ornek("p19"), ["icerik_saglayici", "yer_saglayici"], "internet.yer_saglayici.trafik_bilgisi_saklama"],
    ["yalnız kendi satışının bedelini alan mağaza (p01)", "odeme_hizmeti_sunma", /başkası adına para/i, ornek("p01"), true, "odeme.izin.odeme_hizmeti_tcmb_izni"],
    ["bedeli lisanslı kuruluşa tahsil ettiren pazar yeri (p03)", "odeme_hizmeti_sunma", /hesabınıza alıyor/, ornek("p03"), true, "odeme.izin.odeme_hizmeti_tcmb_izni"],
    ["iade için IBAN alan mağaza (p02)", "odeme_hizmeti_sunma", /hesap bilgisi hizmeti/, ornek("p02"), true, "odeme.izin.odeme_hizmeti_tcmb_izni"],
    ["hediye kartı yalnız kendi mağazasında geçen satıcı (p02)", "odeme_hizmeti_sunma", /başka yerde geçen kart/, ornek("p02"), true, "odeme.izin.odeme_hizmeti_tcmb_izni"],
    ["başka sağlayıcının kartını tanımlatan, bakiye tutmayan cüzdan", "elektronik_para_ihraci", /ön ödemeli bir bakiye/, { sektor: "saas", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, true, "odeme.izin.elektronik_para_ihraci_izni"],
    ["müşterileri arasında dernek olan CRM", "ozel_nitelikli_veri", /dernek\/vakıf\/sendika üyesi/, { kisisel_veri: true, ozel_nitelikli_veri: false }, true, "kvkk.ozel_nitelikli.yeterli_onlemler"],
  ])("genis_soru_kural_uydurur: %s soruya «evet» derse kendisine düşmeyen kural döner", (_proje, alan, soz, profil, genis, kural) => {
    expect(GERCEK.sorular[alan]).toMatch(soz);
    expect(kuralSonucu(kural, profil), "doğru yanıt").toBe("yanlis");
    expect(kuralSonucu(kural, { ...profil, [alan]: genis }), "geniş sorunun yanıtı").toBe("dogru");
  });

  // Tetiği yanlış olan satır kartta görünmez: tetik, düzenlemenin bağladığı projeyi dışarıda bırakırsa boşluk sessizce kaybolur. Tetiksiz satır her projede görünür.
  const gorunur = (b: KartSozlugu["bosluklar"][number], profil: Json): boolean => b.tetik === undefined || tetikDegerlendir(b.tetik, ProjeProfili.parse(profil)).sonuc === "dogru";
  const ODEME = { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false };
  const BANKA = { sektor: "bankacilik", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false };
  const SIBER = { siber_guvenlik_urun_hizmeti_sunma: true };

  test("bosluk_tetigi_muhatabini_dusurmez: konu, düzenlemenin bağladığı projede görünür, ötekinde görünmez", () => {
    for (const [konu, profil, beklenen] of [
      [/kuruluşunda kredi, faiz/, ODEME, true], // 6493 m.14/3–4 ile m.20/4 yalnız ödeme ve elektronik para kuruluşunu bağlar; fonların korunmasının kuralı vardır
      [/kuruluşunda kredi, faiz/, BANKA, false],
      [/^Bankanın ödeme aracının güvenlik/, BANKA, true], // 6493 m.31/2–3 bankayı ayırmaz; kuruluşa aynı hükmü kimlik doğrulama kuralı söyler
      [/^Bankanın ödeme aracının güvenlik/, ODEME, false],
      [/elektronik parada faiz/, { ...BANKA, elektronik_para_ihraci: true }, true], // m.20/1, 2, 5 «elektronik para ihraç eden kuruluş»u bağlar; banka da ihraç edebilir (m.18/1)
      [/elektronik parada faiz/, BANKA, false],
      [/elektronik parada faiz/, { ...ODEME, elektronik_para_ihraci: true }, false], // kuruluşun faiz yasağı «kuruluşunda kredi, faiz» satırında
      [/ödeme emri verisinin/, BANKA, true], // m.62/4 ödeme hizmeti sağlayıcısını: banka da öyledir
      [/^Ödeme kuruluşunun bilgi sistemleri/, ODEME, true], // 39081 m.31/2: bankaya yalnız veri paylaşım bölümü uygulanır
      [/^Ödeme kuruluşunun bilgi sistemleri/, BANKA, false],
      [/veri paylaşım servisleri/, BANKA, true],
      [/sır paylaşımını değerlendiren/, BANKA, true],
      [/^Pazaryerinin işlem hacmine/, { aracilik_hizmeti: true }, true], // 6563 ek m.2/1-a, 2/2–4, 4; ölçeği profil söylemiyor
      [/^Pazaryerinin işlem hacmine/, { aracilik_hizmeti: false }, false],
      [/uyum programı/, ODEME, true], // 5549 m.5–6
      [/uyum programı/, { sektor: "bankacilik", odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, true],
      [/uyum programı/, { sektor: "saas", odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, false],
      [/aklanmasını önleme.*pazaryeri/, ornek("p03"), true], // 200713012 m.4/1-y: ölçeği aşan pazaryeri; ölçeği profil söylemiyor
      [/Kamu verisinin yeri/, { sektor: "kamu", kamu_kurumu_musterisi: false }, true], // kurumun kendisi
      [/Kamu verisinin yeri/, { sektor: "saas", kamu_kurumu_musterisi: true }, true],
    ] as const) {
      const satirlar = GERCEK.bosluklar.filter((b) => konu.test(b.konu));
      expect(satirlar, String(konu)).toHaveLength(1);
      expect(gorunur(satirlar[0]!, profil), `${konu} ${JSON.stringify(profil)}`).toBe(beklenen);
    }
  });

  test("konu_muhatabinin_isinde_gorunur: numaranın en az bir satırı, düzenlemenin bağladığı projede o işin kartına girer", () => {
    for (const [no, is, profil, beklenen] of [
      ["B25", "satis", { sektor: "diger", b2c_satis: true }, true], // sigorta ve yatırım profilde «diger» sektördür
      ["B19", "satis", { sektor: "e_ticaret" }, true], // oyunun satışına altyapı sunan da oyun platformudur (5651 m.2/1-ü)
      ["B4", "odeme", { ...BANKA, elektronik_para_ihraci: true }, true], // 6493 m.20/1, 2, 5
      ["B4", "odeme", BANKA, false],
      ["B21", "odeme", ODEME, true], // aylık istatistiği ödeme kuruluşu ve banka da bildirir (23842 m.6/3)
      ["B11", "satis", SIBER, true], // konu ürünün yurt dışına satışı (7545 m.18)
      ["B18", "veri_toplama", { internet_hizmet_rolleri: ["sosyal_ag_saglayici"] }, true], // yaş doğrulama kayıt formunda işler (5651 ek m.4/7)
      ["B43", "odeme", { sektor: "diger" }, true], // kripto varlık hizmet sağlayıcısı (200713012 m.4/1-ü)
      ["B53", "barindirma", ornek("p19"), true], // kapalı müşteri verisi: soru «yer sağlayıcı» dedirtmez, kart belirsizliği söyler (5651 m.2/1-g, m)
    ] as const) expect(GERCEK.bosluklar.some((b) => b.no === no && b.isler.includes(is) && gorunur(b, profil)), `${no} ${is} ${JSON.stringify(profil)}`).toBe(beklenen);
  });

  // Derleyici kapanan boşluğu yalnız dayanağın adresinden tanır; kural yükümlülüğü dayanaksız bir cümleyle de yazabilir. O cümle kuraldan çıkarsa satır geri gelmelidir: test iki yönü de tutar.
  test("kuralin_yazdigi_yukumluluk_bosluk_diye_gorunmez: aynı projeye dönen kural söylüyorsa kart «değerlendirilmedi» demez", () => {
    const ERISIM = { internet_hizmet_rolleri: ["erisim_saglayici"] };
    for (const [kimlik, yazilan, konu, profil] of [
      ["odeme.bildirim.faaliyet_baslama_ve_degisiklik", "üyelik için Türkiye Ödeme ve Elektronik Para Kuruluşları Birliğine başvurur", /üyelik/, ODEME],
      ["internet.erisim_saglayici.yukumlulukler", "Erişim Sağlayıcıları Birliğine üye olmayan internet servis sağlayıcısı faaliyette bulunamaz", /üyelik/, ERISIM],
      ["internet.icerik_cikarma.karar_uygulama_suresi", "özel hayatın gizliliği tedbirinde (m.9/A-3)", /özel hayat/i, ERISIM],
      ["kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi", "faaliyetten önce Başkanlık onayı almalıdır (m.7/1-ç)", /faaliyetten önce onay/, SIBER],
      ["kvkk.ozel_nitelikli.yeterli_onlemler", "Bu önlemler Kurulun 31/1/2018 tarihli ve 2018/10 sayılı kararıyla belirlenmiştir; başlıca:", /istediği önlemler/, { kisisel_veri: true, ozel_nitelikli_veri: true }],
      ["kvkk.imha.sebeplerin_ortadan_kalkmasi", "işlemler kaydedilir, kayıtlar en az üç yıl saklanır", /İmhanın usulü/, { kisisel_veri: true, veri_isleme_rolu: "sorumlu" }],
      // --- 28. tur: kuralı yazılan konular
      ["e_ticaret.abonelik.sozlesme_icerigi", "Sözleşmede şu bilgiler bulunur (m.52/7; Yönetmelik m.6/1)", /zorunlu içeri/, { b2c_satis: true, abonelik_modeli: true }],
      ["e_ticaret.aracilik.satici_dogrulama", "doğrulamadığı satıcıya aracılık hizmeti sunamaz", /doğrulan/, { aracilik_hizmeti: true }],
      ["e_ticaret.aracilik.sozlesme_ve_haksiz_uygulama", "Şunlar ise her durumda haksız ticari uygulamadır", /haksız ticari|aracılık sözleşmesi/i, { aracilik_hizmeti: true }],
      ["odeme.fon.koruma_hesabi", "ödeme fonları koruma hesabına yatırılır", /fonların|koruma hesabı/, ODEME],
      ["odeme.guvenlik.kimlik_dogrulama", "güçlü kimlik doğrulama kullanılır", /kimlik doğrula|güvenlik bilgilerini/, ODEME],
      ["odeme.masak.kimlik_tespiti", "Kimlik şu hâllerde tespit edilir", /kimlik tespiti/, BANKA],
      ["odeme.masak.supheli_islem", "en geç on iş günü içinde bildirir", /şüpheli işlem/, ODEME],
    ] as const) {
      expect(donebilirKural(kimlik).yukumluluk, kimlik).toContain(yazilan);
      expect(kuralSonucu(kimlik, profil), kimlik).toBe("dogru");
      expect(GERCEK.bosluklar.filter((b) => b.isler.length > 0 && konu.test(b.konu) && gorunur(b, profil)).map((b) => `${b.no} ${b.konu}`), kimlik).toEqual([]);
    }
  });
});
