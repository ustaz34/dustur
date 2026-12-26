// Katalog derleyicisi testleri (Task 1): `scripts/kurallar.mjs`, `contract/schemas/kural.schema.json`, `proje-profili.schema.json`, `src/uyum/tipler.ts`.
//
// `npm run kurallar` kurallar/**/*.yaml dosyalarını src/uretilen/kurallar.json dosyasına çevirir; CI `--kontrol` ile dosyanın güncel olduğunu denetler.
// Testler fikstür kökünde (`test/uyum/fixtures/kurallar/`; yalnız test kuralları) betiği `--kok` ile çağırır. Her test fikstürün geçici bir kopyasını
// bozar; fikstürler ve gerçek `kurallar/` dizini değişmez. Testler ağa gitmez.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, test } from "vitest";
import { parse } from "yaml";

import { SAKLAMA_BIRIMLERI, SOZLUK_DIZINLERI } from "../../scripts/kurallar-ajv.mjs";
import { BEDESTEN_TUR_ID, HEDEF_TUR_KODLARI } from "../../src/mevzuat-turleri";
import { SAKLAMA_BIRIMLERI as SOZLESME_BIRIMLERI } from "../../src/tipler";
import { Katalog, Kural, ProjeProfili } from "../../src/uyum/tipler";
import {
  ajvKural,
  ajvProfil,
  ALT_SUREC_TEST_ZAMAN_ASIMI_MS,
  calistir,
  DEPO_KOKU,
  fiksturKopyala,
  FIKSTUR_KOKU,
  geciciDizin,
  geciciTemizle,
  oku,
  GATEWAY,
} from "./yardimci";

type Json = any;

afterAll(geciciTemizle);

const CIKTI = ["gateway", "src", "uretilen", "kurallar.json"];
const A = join("kurallar", "kvkk", "kvkk.test.aktarim_bildirimi.yaml"); // ajan_incelemeli (+ .inceleme.md), ilgili → B
const A_INCELEME = join("kurallar", "kvkk", "kvkk.test.aktarim_bildirimi.inceleme.md");
const B = join("kurallar", "kvkk", "kvkk.test.yeterlilik_karari.yaml"); // kaynak_dogrulandi
const C = join("kurallar", "odeme", "odeme.test.esik_buyuk_isletme.yaml"); // taslak, sha/tarih null, ilgili → B
const KIMLIKLER = ["kvkk.test.aktarim_bildirimi", "kvkk.test.yeterlilik_karari", "odeme.test.esik_buyuk_isletme"];

// Geçerli en küçük sınıflandırma sözlükleri (`kurallar/siniflandirma/`); testler üzerinde oynar.
const SUTUNLAR_YAML = "sutunlar:\n  - { desen: '(^|_)tckn(_|$)', sinif: kimlik, ozel_nitelikli: false, guven: yuksek }\n  - { desen: '(^|_)saglik(_|$)', sinif: saglik, ozel_nitelikli: true, guven: orta }\n";
const PAKETLER_YAML = 'paketler:\n  - { ad: "stripe", hizmet: odeme, yurt_disi: true }\n  - { ad: "@sentry/*", hizmet: hata_izleme, yurt_disi: true }\n';
const ARAMA_IPUCLARI_YAML = "arama_ipuclari:\n  - { konu: kisisel_veri, ifade: Kişisel Verilerin Korunması Kanunu }\n  - { konu: ticari_ileti, ifade: Ticari İletişim ve Ticari Elektronik İletiler, tur: Yönetmelik }\n";
const SUTUNLAR = join("kurallar", "siniflandirma", "sutunlar.yaml");
const PAKETLER = join("kurallar", "siniflandirma", "paketler.yaml");
const ARAMA_IPUCLARI = join("kurallar", "siniflandirma", "arama-ipuclari.yaml");
const siniflandirmaYaz = (kok: string, sutunlar = SUTUNLAR_YAML, paketler = PAKETLER_YAML, aramaIpuclari = ARAMA_IPUCLARI_YAML): void => {
  mkdirSync(join(kok, "kurallar", "siniflandirma"), { recursive: true });
  writeFileSync(join(kok, SUTUNLAR), sutunlar, "utf-8");
  writeFileSync(join(kok, PAKETLER), paketler, "utf-8");
  writeFileSync(join(kok, ARAMA_IPUCLARI), aramaIpuclari, "utf-8");
};

const derle = (kok: string, ...ek: string[]) => calistir("--kok", kok, ...ek);
const ciktiYolu = (kok: string): string => join(kok, ...CIKTI);
const ciktiOku = (kok: string): Json => JSON.parse(readFileSync(ciktiYolu(kok), "utf-8"));

/** Fikstür kopyasındaki bir dosyanın içeriğini dönüştürür. */
const degistir = (kok: string, goreli: string, donustur: (metin: string) => string): void => {
  const yol = join(kok, goreli);
  const eski = oku(yol);
  const yeni = donustur(eski);
  if (yeni === eski) throw new Error(`${goreli}: değişiklik uygulanmadı (test hatası)`);
  writeFileSync(yol, yeni, "utf-8");
};

/** Derleme başarısız olmalı: çıkış kodu 1, stderr beklenen metni taşır, çıktı dosyası yazılmamıştır. */
const hataBekle = (kok: string, ...parcalar: string[]): string => {
  const sonuc = derle(kok);
  expect(sonuc.status).toBe(1);
  for (const parca of parcalar) expect(sonuc.stderr).toContain(parca);
  expect(existsSync(ciktiYolu(kok))).toBe(false);
  return sonuc.stderr;
};

/** Hata sayısı: "kurallar derlenemedi (N hata):" başlığından. */
const hataSayisi = (stderr: string): number => Number(/kurallar derlenemedi \((\d+) hata\)/.exec(stderr)?.[1] ?? Number.NaN);

/** Bağımsız Kural-ozeti hesabı (derleyiciden ayrı yazılmış; README'deki tarifin kendisi): durum, kart ve doğrulama alanları çıkarılır, anahtarlar sıralanır, boşluksuz JSON, sha256. */
const bagimsizOzet = (kural: Json): string => {
  const sirala = (d: Json): Json =>
    Array.isArray(d)
      ? d.map(sirala)
      : d !== null && typeof d === "object"
        ? Object.fromEntries(Object.keys(d).sort().map((k) => [k, sirala(d[k])]))
        : d;
  const k = JSON.parse(JSON.stringify(kural));
  delete k.durum;
  delete k.kart; // kartın kendi onayı vardır (Kart-ozeti: kurallar-kart.test.ts)
  const dogrulamasiz = (dayanak: Json): void => {
    for (const alan of ["metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi"]) delete dayanak[alan];
  };
  for (const dayanak of k.dayanaklar) dogrulamasiz(dayanak);
  for (const istisna of k.istisnalar ?? []) dogrulamasiz(istisna.dayanak); // istisna dayanakları da aynı: yeniden doğrulama özeti bozmaz
  return createHash("sha256").update(JSON.stringify(sirala(k))).digest("hex");
};

/** Geçerli en küçük `taslak` kural (alan = kimliğin ilk parçası); testler üzerinde oynar. */
const taslakKurali = (kimlik: string, tetik = "  kisisel_veri: true\n"): string => `kimlik: ${kimlik}
surum: 1
baslik: "[TEST] ${kimlik}"
alan: ${kimlik.split(".")[0]}
tetik:
${tetik}yukumluluk: TEST yükümlülüğü.
parametreler: []
dayanaklar:
  - tr_uri: tr://kanun/6698/m9
    alinti: "TEST ALINTISI"
    metin_sha256: null
    dogrulama_tarihi: null
    dogrulama_kaynagi: null
durum: taslak
ilgili: []
veri_yeri_etkisi: null
lisans_gerektirir: false
celiski_taramasi: yapilmadi
celiski_notu: null
`;

/** `kurallar/<alan>/<kimlik>.yaml` yazar (yerleşim kurallara uygun) ve `kok`a göre yolu döndürür. */
const kuralYaz = (kok: string, kimlik: string, metin = taslakKurali(kimlik)): string => {
  const alan = kimlik.split(".")[0]!;
  const goreli = join("kurallar", alan, `${kimlik}.yaml`);
  mkdirSync(join(kok, "kurallar", alan), { recursive: true });
  writeFileSync(join(kok, goreli), metin, "utf-8");
  return goreli;
};

/** Yalnız README'li boş kök (`kurallar/` var, kural yok). */
const bosKok = (): string => {
  const kok = geciciDizin();
  mkdirSync(join(kok, "kurallar"));
  writeFileSync(join(kok, "kurallar", "README.md"), "# boş\n", "utf-8");
  return kok;
};

describe("katalog derleyicisi", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  test("gecerli_katalog_derlenir_ve_siralidir", () => {
    const kok = fiksturKopyala();
    const sonuc = derle(kok);
    expect(sonuc.stderr).toBe("");
    expect(sonuc.status).toBe(0);

    const katalog = ciktiOku(kok);
    expect(katalog.kurallar.map((k: Json) => k.kimlik)).toEqual(KIMLIKLER);
    expect(katalog.katalog_surumu).toMatch(/^[0-9a-f]{12}$/);
    expect(Object.keys(katalog)).toEqual(["katalog_surumu", "kurallar"]);
    // çıktı zod tipiyle de okunur
    expect(Katalog.safeParse(katalog).success).toBe(true);

    // belirli: aynı girdi iki kez → bayt bayt aynı dosya ve aynı sürüm
    const ikinci = join(geciciDizin(), "ikinci.json");
    expect(derle(kok, "--cikti", ikinci).status).toBe(0);
    expect(oku(ikinci)).toBe(oku(ciktiYolu(kok)));
    expect(JSON.parse(readFileSync(ikinci, "utf-8")).katalog_surumu).toBe(katalog.katalog_surumu);

    // Sıra KİMLİĞE göre, dosya yoluna göre değil: "kvkk.test.sira.alt.yaml" yolda "kvkk.test.sira.yaml"den ÖNCE gelir ama kimlikte SONRA gelir.
    const siralama = fiksturKopyala();
    kuralYaz(siralama, "kvkk.test.sira");
    kuralYaz(siralama, "kvkk.test.sira.alt");
    expect(derle(siralama).status).toBe(0);
    expect(ciktiOku(siralama).kurallar.map((k: Json) => k.kimlik)).toEqual([
      "kvkk.test.aktarim_bildirimi",
      "kvkk.test.sira",
      "kvkk.test.sira.alt",
      "kvkk.test.yeterlilik_karari",
      "odeme.test.esik_buyuk_isletme",
    ]);

    // Sürüm YAML biçimlendirmesinden bağımsızdır: anahtar sırası, yorumlar ve girinti değişse de aynı katalog.
    const bicim = fiksturKopyala();
    const satirlar = oku(join(bicim, C)).split("\n");
    writeFileSync(join(bicim, C), `# yeni yorum\n${[...satirlar.slice(2, 3), ...satirlar.slice(0, 2), ...satirlar.slice(3)].join("\n")}`, "utf-8");
    expect(oku(join(bicim, C))).not.toBe(oku(join(kok, C)));
    expect(derle(bicim).status).toBe(0);
    expect(oku(ciktiYolu(bicim))).toBe(oku(ciktiYolu(kok)));
  });

  test("katalog_surumu_icerik_degisince_degisir", () => {
    const kok = fiksturKopyala();
    expect(derle(kok).status).toBe(0);
    const once = ciktiOku(kok).katalog_surumu;

    degistir(kok, B, (m) => m.replace("surum: 1", "surum: 2"));
    expect(derle(kok).status).toBe(0);
    expect(ciktiOku(kok).katalog_surumu).not.toBe(once);
  });

  test("taslak_derlenir_ama_sha_istemez", () => {
    const kok = fiksturKopyala();
    expect(derle(kok).status).toBe(0);
    const taslak = ciktiOku(kok).kurallar.find((k: Json) => k.durum === "taslak");
    expect(taslak.kimlik).toBe("odeme.test.esik_buyuk_isletme");
    expect(taslak.dayanaklar[0].metin_sha256).toBeNull();
    expect(taslak.dayanaklar[0].dogrulama_tarihi).toBeNull();
  });

  test("dogrulanmis_kuralda_sha_eksikse_hata", () => {
    // kaynak_dogrulandi
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace(/metin_sha256: [0-9a-f]{64}/, "metin_sha256: null"));
    hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", "metin_sha256 boş", "'kaynak_dogrulandi'");

    // tarih eksik
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: null"));
    hataBekle(kok, "dogrulama_tarihi boş");

    // ajan_incelemeli de aynı şartı taşır
    kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace(/metin_sha256: [0-9a-f]{64}/, "metin_sha256: null"));
    hataBekle(kok, "metin_sha256 boş", "'ajan_incelemeli'");

    // doğrulama kaynağı (arsiv_tohum | mevzuat_gov | bedesten | kvkk) da dolu olmalı; üç alan birlikte raporlanır
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("dogrulama_kaynagi: mevzuat_gov", "dogrulama_kaynagi: null"));
    let stderr = hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "dayanaklar[0].dogrulama_kaynagi boş", "'kaynak_dogrulandi'");
    expect(hataSayisi(stderr)).toBe(1);
    kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("dogrulama_kaynagi: arsiv_tohum", "dogrulama_kaynagi: null"));
    hataBekle(kok, "dogrulama_kaynagi boş", "'ajan_incelemeli'");
    // taslakta kaynak boş olabilir (C zaten böyle)
    kok = fiksturKopyala();
    expect(derle(kok).status).toBe(0);
    // üçü birden boşsa üç hata
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace(/metin_sha256: [0-9a-f]{64}/, "metin_sha256: null").replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: null").replace("dogrulama_kaynagi: mevzuat_gov", "dogrulama_kaynagi: null"));
    stderr = hataBekle(kok, "metin_sha256 boş", "dogrulama_tarihi boş", "dogrulama_kaynagi boş");
    expect(hataSayisi(stderr)).toBe(3);

    // sha biçimi bozuksa (büyük harf / kısa) şema reddeder
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace(/metin_sha256: [0-9a-f]{64}/, "metin_sha256: ABCDEF"));
    hataBekle(kok, "metin_sha256");
  });

  test("incelemeli_kuralda_inceleme_md_yoksa_hata", () => {
    const kok = fiksturKopyala();
    rmSync(join(kok, A_INCELEME));
    hataBekle(kok, "kvkk.test.aktarim_bildirimi.inceleme.md olmalı", "'ajan_incelemeli'");

    // hukukcu_onayli da aynı şartı taşır
    const kok2 = fiksturKopyala();
    degistir(kok2, A, (m) => m.replace("durum: ajan_incelemeli", "durum: hukukcu_onayli"));
    rmSync(join(kok2, A_INCELEME));
    hataBekle(kok2, "inceleme.md olmalı", "'hukukcu_onayli'");
  });

  test("inceleme_kararı_onay_degilse_hata", () => {
    // Kural-ozeti satırı korunur: yalnız karar satırı değişir, hata yalnız karardan gelir.
    const ozetSatiri = (kok: string): string => /^Kural-ozeti: [0-9a-f]{64}$/m.exec(oku(join(kok, A_INCELEME)))![0];
    const kok = fiksturKopyala();
    writeFileSync(join(kok, A_INCELEME), `# İnceleme\n\n${ozetSatiri(kok)}\n\n## Karar: duzelt\n\nTetik istisnaları eksik.\n`, "utf-8");
    const stderr = hataBekle(kok, "'## Karar: onay' satırı yok", 'bulunan: "## Karar: duzelt"');
    expect(hataSayisi(stderr)).toBe(1);

    // dosyada hiç karar satırı yoksa da aynı
    const kok2 = fiksturKopyala();
    writeFileSync(join(kok2, A_INCELEME), `# İnceleme\n\n${ozetSatiri(kok2)}\n\nKarar yok.\n`, "utf-8");
    hataBekle(kok2, "'## Karar: onay' satırı yok");

    // 'ret' de onay değildir
    const kok3 = fiksturKopyala();
    writeFileSync(join(kok3, A_INCELEME), `# İnceleme\n\n${ozetSatiri(kok3)}\n\n## Karar: ret\n`, "utf-8");
    hataBekle(kok3, "'## Karar: onay' satırı yok");

    // CRLF satır sonu onayı bozmaz
    const kok4 = fiksturKopyala();
    writeFileSync(join(kok4, A_INCELEME), oku(join(kok4, A_INCELEME)).replace(/\n/g, "\r\n"), "utf-8");
    expect(derle(kok4).status).toBe(0);
  });

  test("inceleme_notunda_tek_karar_satiri_olmali", () => {
    // Eski bir 'duzelt' kararı notta kalmışsa ve altına 'onay' eklenmişse hangisinin geçerli olduğu belirsizdir: hata.
    const kok = fiksturKopyala();
    degistir(kok, A_INCELEME, (m) => `${m}\n## Karar: duzelt\n`);
    const stderr = hataBekle(kok, "2 '## Karar:' satırı var; tam olarak bir tane olmalı", '"## Karar: onay"', '"## Karar: duzelt"');
    expect(hataSayisi(stderr)).toBe(1);

    // iki 'onay' da tek sayılmaz
    const kok2 = fiksturKopyala();
    degistir(kok2, A_INCELEME, (m) => `${m}\n## Karar: onay\n`);
    hataBekle(kok2, "2 '## Karar:' satırı var");
  });

  test("inceleme_notunda_girintili_karar_satiri_da_sayilir", () => {
    const kok = fiksturKopyala();
    degistir(kok, A_INCELEME, (m) => `${m}\n  ## Karar: duzelt\n`);
    hataBekle(kok, "2 '## Karar:' satırı var; tam olarak bir tane olmalı");
  });

  test("inceleme_notunda_onay_iki_okumada_da_gecerli_olmali: kod bloğundaki onay sayılmaz", () => {
    const kok = fiksturKopyala();
    degistir(kok, A_INCELEME, (m) => m.replace("## Karar: onay", "```\n## Karar: onay\n```"));
    hataBekle(kok, "'## Karar: onay' satırı yok");
  });

  test("inceleme_notunda_html_olamaz: ileti satır numarasını ve ne yapılacağını söyler (CRLF'de de)", () => {
    for (const satirSonu of ["\n", "\r\n"]) {
      const kok = fiksturKopyala();
      degistir(kok, A_INCELEME, (m) => `# İnceleme\n<!-- taslak -->\n${m}`.replace(/\n/g, satirSonu));
      expect(hataSayisi(hataBekle(kok, ".inceleme.md satır 2: HTML yorumu ve etiketi olamaz; yorumu ya da yer tutucuyu silin, içerik taşıyan satırı `<` ile başlatmayın"))).toBe(1);
    }
  });

  test("incelemeli_kural_celiski_taramasi_yapilmadi_ise_hata", () => {
    // yapilmadi'ya çevirirken not da null olmalı (aksi hâlde şema reddeder); özet de değişir, o hata da beklenir
    const kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("celiski_taramasi: yapildi", "celiski_taramasi: yapilmadi").replace(/celiski_notu:\n  not: .*\n  tr_uri: .*\n/, "celiski_notu: null\n"));
    hataBekle(kok, "celiski_taramasi 'yapildi' ya da 'kismi' olmalı", "'yapilmadi'");

    // kaynak_dogrulandi için bu şart aranmaz (B zaten yapilmadi taşır ve derlenir; ilk testte doğrulandı)
    const kok2 = fiksturKopyala();
    expect(derle(kok2).status).toBe(0);
  });

  test("celiski_taramasi_kismi: ajan_incelemeli kuralda geçerli (yapildi ile eşdeğer kapı), not hem kismi hem yapildi ile yazılabilir, yapilmadi ile yazılamaz", () => {
    /** A'yı verilen tarama değerine çevirir ve inceleme notundaki Kural-ozeti'ni yeni içerikle eşitler (onay yeni özete bağlanır). */
    const kurala = (tarama: string, notuSil = false): string => {
      const kok = fiksturKopyala();
      degistir(kok, A, (m) => {
        const yeni = m.replace("celiski_taramasi: yapildi", `celiski_taramasi: ${tarama}`);
        return notuSil ? yeni.replace(/celiski_notu:\n  not: .*\n  tr_uri: .*\n/, "celiski_notu: null\n") : yeni;
      });
      const ozet = bagimsizOzet(parse(oku(join(kok, A))));
      degistir(kok, A_INCELEME, (m) => m.replace(/^Kural-ozeti: [0-9a-f]{64}$/m, `Kural-ozeti: ${ozet}`));
      return kok;
    };
    const kismiKok = kurala("kismi");
    for (const [ad, kok] of [["kismi_not_dolu", kismiKok], ["kismi_not_null", kurala("kismi", true)], ["yapildi_not_null", kurala("yapildi", true)]] as const) {
      expect({ ad, durum: derle(kok).status }).toEqual({ ad, durum: 0 });
    }
    const cikti = ciktiOku(kismiKok).kurallar as Json[];
    const a = cikti.find((k) => k.kimlik === "kvkk.test.aktarim_bildirimi")!;
    expect({ durum: a.durum, tarama: a.celiski_taramasi, not: a.celiski_notu !== null }).toEqual({ durum: "ajan_incelemeli", tarama: "kismi", not: true });
    // yapilmadi ile ajan_incelemeli hâlâ yok; hata iletisi iki geçerli değeri söyler
    hataBekle(kurala("yapilmadi", true), "celiski_taramasi 'yapildi' ya da 'kismi' olmalı (şu an 'yapilmadi')");
    // yapilmadi iken not null olmalı; kismi ile şema not kabul eder (taslakta da)
    let kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("celiski_notu: null", 'celiski_notu:\n  not: "TEST notu"\n  tr_uri: []').replace("celiski_taramasi: yapilmadi", "celiski_taramasi: kismi"));
    expect(derle(kok).status).toBe(0);
    kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("celiski_notu: null", 'celiski_notu:\n  not: "TEST notu"\n  tr_uri: []'));
    hataBekle(kok, "/celiski_notu: must be null");
    // hukukcu_onayli artık HİÇ kabul edilmez (son inceleme R2 I-5; ayrıntı: hukukcu_onayli_reddedilir); reddedilirken de çelişki taraması kapısı ayrıca söylenir
    kok = kurala("kismi");
    degistir(kok, A, (m) => m.replace("durum: ajan_incelemeli", "durum: hukukcu_onayli"));
    hataBekle(kok, "durum 'hukukcu_onayli' kabul edilmez");
    kok = kurala("yapilmadi", true);
    degistir(kok, A, (m) => m.replace("durum: ajan_incelemeli", "durum: hukukcu_onayli"));
    hataBekle(kok, "durumu 'hukukcu_onayli' olan kuralda celiski_taramasi 'yapildi' ya da 'kismi' olmalı");
    // bilinmeyen değer şemada reddedilir
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("celiski_taramasi: yapilmadi", "celiski_taramasi: belki"));
    hataBekle(kok, "celiski_taramasi");
  });

  test("hukukcu_onayli_reddedilir: hiçbir kural için kabul edilmez (kullanıcı kararı 2026-12-21: gerçek hukukçu yok); gerçek katalogda sıfır; ajan_incelemeli ve kaynak_dogrulandi etkilenmez (R2 I-5)", () => {
    // taslak, kaynak_dogrulandi ve ajan_incelemeli kuralların yanında HER durum denenir; yalnız hukukcu_onayli reddedilir
    for (const [ad, dosya, eski] of [["ajan_incelemeli_olandan", A, "ajan_incelemeli"], ["kaynak_dogrulandi_olandan", B, "kaynak_dogrulandi"], ["taslaktan", C, "taslak"]] as const) {
      const kok = fiksturKopyala();
      degistir(kok, dosya, (m) => m.replace(`durum: ${eski}`, "durum: hukukcu_onayli"));
      const stderr = hataBekle(kok, "durum 'hukukcu_onayli' kabul edilmez", "gerçek hukukçu onayı yoktur");
      expect({ ad, ham_deger_yansidi: stderr.includes("uydurma") }).toEqual({ ad, ham_deger_yansidi: false });
    }
    // geri kalan durumlar derlenir
    expect(derle(fiksturKopyala()).status).toBe(0);
    // GERÇEK katalogda sıfır hukukcu_onayli (derlenmiş dosya ve kural yamlları)
    const katalog = JSON.parse(readFileSync(join(DEPO_KOKU, "gateway", "src", "uretilen", "kurallar.json"), "utf-8")) as { kurallar: Array<{ kimlik: string; durum: string }> };
    expect(katalog.kurallar.length).toBeGreaterThan(0);
    expect(katalog.kurallar.filter((k) => k.durum === "hukukcu_onayli").map((k) => k.kimlik)).toEqual([]);
    const yamllar = readdirSync(join(DEPO_KOKU, "kurallar"), { recursive: true, withFileTypes: false }).map(String).filter((d) => d.endsWith(".yaml") && !/^(?:siniflandirma|kart|saklama)[\\/]/.test(d));
    expect(yamllar.length).toBe(katalog.kurallar.length);
    for (const y of yamllar) expect(oku(join(DEPO_KOKU, "kurallar", y)), y).not.toMatch(/^durum: hukukcu_onayli\s*$/m);
  });

  test("terfi_kilidi: taslakta geçerli (yalnız true); taslak olmayan kuralda REDDEDİLİR; şema (Ajv) ve derleyici aynı söyler; çıktıya taşınır (R2 I-4)", () => {
    // taslak + kilit: derlenir ve katalogda kilit görünür
    let kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("durum: taslak\n", "durum: taslak\nterfi_kilidi: true\n"));
    expect(derle(kok).status).toBe(0);
    const c = (ciktiOku(kok).kurallar as Json[]).find((k) => k.kimlik === "odeme.test.esik_buyuk_isletme")!;
    expect({ durum: c.durum, kilit: c.terfi_kilidi }).toEqual({ durum: "taslak", kilit: true });
    // taslak olmayan kural + kilit: derleyici reddeder (ajan_incelemeli ve kaynak_dogrulandi)
    for (const [dosya, durum] of [[A, "ajan_incelemeli"], [B, "kaynak_dogrulandi"]] as const) {
      kok = fiksturKopyala();
      degistir(kok, dosya, (m) => m.replace(`durum: ${durum}\n`, `durum: ${durum}\nterfi_kilidi: true\n`));
      hataBekle(kok, "terfi_kilidi: true olan kural 'taslak' kalmalı", `durum '${durum}'`);
    }
    // yalnız true: false / metin / sayı şemada reddedilir (anahtar adıyla)
    for (const deger of ["false", '"evet"', "1", "null"]) {
      kok = fiksturKopyala();
      degistir(kok, C, (m) => m.replace("durum: taslak\n", `durum: taslak\nterfi_kilidi: ${deger}\n`));
      hataBekle(kok, "terfi_kilidi");
    }
    // Ajv ve zod aynı hükmü verir
    const kural = parse(oku(join(FIKSTUR_KOKU, C))) as Json;
    for (const [deger, gecerli] of [[true, true], [false, false], ["evet", false], [1, false], [null, false]] as const) {
      const aday = { ...kural, terfi_kilidi: deger };
      expect({ deger, ajv: ajvKural(aday) === true, zod: Kural.safeParse(aday).success }).toEqual({ deger, ajv: gecerli, zod: gecerli });
    }
    expect(Kural.safeParse({ ...kural, terfi_kilidi: undefined }).success).toBe(true); // alan yoksa geçerli (isteğe bağlı)
  });

  test("kural_ozeti_zorunlu_ve_kuralla_eslesmeli", () => {
    const ozet = bagimsizOzet(parse(oku(join(FIKSTUR_KOKU, A))));
    // fikstürdeki not bağımsız hesapla aynı özeti taşır; derleyicinin --ozet komutu da
    expect(oku(join(FIKSTUR_KOKU, A_INCELEME))).toContain(`\nKural-ozeti: ${ozet}\n`);
    const komut = calistir("--ozet", join(FIKSTUR_KOKU, A));
    expect(komut.status).toBe(0);
    expect(komut.stdout.trim()).toBe(ozet);

    // özet satırı yok
    let kok = fiksturKopyala();
    degistir(kok, A_INCELEME, (m) => m.replace(/^Kural-ozeti: .*\n/m, ""));
    let stderr = hataBekle(kok, "'Kural-ozeti: <sha256>' satırı yok", "Kural-ozeti = sha256");
    expect(stderr).toContain("--ozet"); // hata iletisi hesaplama tarifini ve komutu söyler
    expect(hataSayisi(stderr)).toBe(1);

    // iki özet satırı
    kok = fiksturKopyala();
    degistir(kok, A_INCELEME, (m) => `${m}\nKural-ozeti: ${ozet}\n`);
    hataBekle(kok, "2 'Kural-ozeti:' satırı var");

    // biçim bozuk (kısa, büyük harf)
    for (const bozuk of ["abc", ozet.toUpperCase(), ""]) {
      kok = fiksturKopyala();
      degistir(kok, A_INCELEME, (m) => m.replace(ozet, bozuk));
      hataBekle(kok, "Kural-ozeti 64 haneli küçük harfli onaltılık olmalı", `bugünkü özeti: ${ozet}`);
    }

    // kural onaydan sonra değişti: yükümlülük metni, parametre, alıntı, tetik, sürüm, çelişki notu, ilgili → eski onay geçersiz
    const degisiklikler: Array<[string, (m: string) => string]> = [
      ["yukumluluk", (m) => m.replace("Kuruma bildirilir.", "Kuruma bildirilir ve kayda geçirilir.")],
      ["parametre", (m) => m.replace("deger: 5,", "deger: 7,")],
      ["alinti", (m) => m.replace("beş iş günü", "yedi iş günü")],
      ["tr_uri", (m) => m.replace("tr://kanun/6698/m9/f4", "tr://kanun/6698/m9/f5")],
      ["tetik", (m) => m.replace("- kisisel_veri: true", "- kisisel_veri: false")],
      ["surum", (m) => m.replace("surum: 2", "surum: 3")],
      ["celiski_notu", (m) => m.replace("çelişen bir karar bulunmadı", "çelişen bir karar bulundu")],
      ["baslik", (m) => m.replace("Yurt dışına aktarımda bildirim", "Yurt dışına aktarımda bildirim yükümlülüğü")],
      ["lisans_gerektirir", (m) => m.replace("lisans_gerektirir: false", "lisans_gerektirir: true")],
    ];
    for (const [ad, donustur] of degisiklikler) {
      kok = fiksturKopyala();
      degistir(kok, A, donustur);
      stderr = hataBekle(kok, "Kural-ozeti kuralla uyuşmuyor", `notta ${ozet}`, "eski onay geçersiz", "Kural-ozeti = sha256");
      expect({ ad, hata: hataSayisi(stderr) }).toEqual({ ad, hata: 1 });
      // düzeltme yolu: yeni özet --ozet ile hesaplanıp nota yazılınca derleme geçer
      const yeni = calistir("--ozet", join(kok, A)).stdout.trim();
      expect(yeni).not.toBe(ozet);
      degistir(kok, A_INCELEME, (m) => m.replace(ozet, yeni));
      expect({ ad, durum: derle(kok).status }).toEqual({ ad, durum: 0 });
    }

    // durum ve doğrulama alanları özete GİRMEZ: durum, sha, tarih, kaynak değişince eski onay geçerli kalır
    // (durum olarak `kaynak_dogrulandi`: `hukukcu_onayli` derleyicide reddedilir, bkz. hukukcu_onayli_reddedilir)
    kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("durum: ajan_incelemeli", "durum: kaynak_dogrulandi"));
    degistir(kok, A, (m) => m.replace(/metin_sha256: [0-9a-f]{64}/, `metin_sha256: ${"c".repeat(64)}`));
    degistir(kok, A, (m) => m.replace("dogrulama_tarihi: 2026-12-01", "dogrulama_tarihi: 2026-12-10"));
    degistir(kok, A, (m) => m.replace("dogrulama_kaynagi: arsiv_tohum", "dogrulama_kaynagi: bedesten"));
    expect(derle(kok).status).toBe(0);
    expect(calistir("--ozet", join(kok, A)).stdout.trim()).toBe(ozet);

    // YAML yazım biçimi özete girmez (anahtar sırası, yorum): aynı kural, aynı özet
    kok = fiksturKopyala();
    const satirlar = oku(join(kok, A)).split("\n");
    writeFileSync(join(kok, A), `# başka yorum\n${[satirlar[2], satirlar[1], ...satirlar.slice(3)].join("\n")}`, "utf-8");
    expect(calistir("--ozet", join(kok, A)).stdout.trim()).toBe(ozet);

    // taslak ve kaynak_dogrulandi için özet aranmaz
    kok = fiksturKopyala();
    writeFileSync(join(kok, "kurallar", "kvkk", "kvkk.test.yeterlilik_karari.inceleme.md"), "# eski not, karar yok\n", "utf-8");
    expect(derle(kok).status).toBe(0);
  });

  // --- tertip, resmi_link ve istisnalar (şema sürüm artışı, I-1) --------------------------------------------------------------------

  /** `dayanaklar[0]`ın `tr_uri` satırından hemen sonra bir satır ekler. */
  const dayanagaEkle = (satir: string) => (m: string): string => m.replace(/^(  - tr_uri: [^\n]*\n)/m, `$1    ${satir}\n`);
  const ISTISNA_YAML = (ek = "", dayanak = {}): string => {
    const d = { tr_uri: "tr://kanun/6698/m28/f1", alinti: '"TEST ISTISNA ALINTISI"', metin_sha256: "d".repeat(64), dogrulama_tarihi: "2026-12-01", dogrulama_kaynagi: "arsiv_tohum", ...dayanak };
    return `istisnalar:\n  - dayanak:\n${Object.entries(d).map(([k, v]) => `      ${k}: ${v}`).join("\n")}${ek}\n    ozet: "TEST istisna özeti"\n`;
  };

  test("tertip_ve_resmi_link_derlenir_ozete_girer_ve_kanun_numarasiyla_tutarli_olmali", () => {
    const ACIK = "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5";
    // geçerli: tertip, resmi_link ve ikisi birlikte; çıktıya olduğu gibi gömülür
    for (const [ad, satirlar] of [["tertip", ['tertip: "5"']], ["resmi_link", [`resmi_link: "${ACIK}"`]], ["ikisi", ['tertip: "5"', `resmi_link: "${ACIK}"`]]] as const) {
      const kok = fiksturKopyala();
      degistir(kok, B, (m) => satirlar.reduce((acc, s2) => dayanagaEkle(s2)(acc), m));
      expect({ ad, durum: derle(kok).status }).toEqual({ ad, durum: 0 });
      const dayanak = ciktiOku(kok).kurallar.find((k: Json) => k.kimlik === "kvkk.test.yeterlilik_karari").dayanaklar[0];
      expect({ ad, tertip: dayanak.tertip, resmi_link: dayanak.resmi_link }).toEqual({ ad, tertip: ad === "resmi_link" ? undefined : "5", resmi_link: ad === "tertip" ? undefined : ACIK });
    }
    // MevzuatNo taşımayan açık bağlantı (ör. PDF yolu) numara denetimine takılmaz; numaralı olan tr_uri ile aynı numarayı taşımalı (baştaki sıfır fark etmez)
    let kok = fiksturKopyala();
    degistir(kok, B, dayanagaEkle('resmi_link: "https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6698.pdf"'));
    expect(derle(kok).status).toBe(0);
    kok = fiksturKopyala();
    degistir(kok, B, dayanagaEkle('resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=06698&MevzuatTur=1&MevzuatTertip=5"'));
    expect(derle(kok).status).toBe(0);

    // numara başka kanunu gösteriyorsa hata (başka mevzuata bağlantı verilemez)
    for (const kotu of ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6699&MevzuatTur=1&MevzuatTertip=5", "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=abc&MevzuatTur=1&MevzuatTertip=5", "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=&MevzuatTur=1&MevzuatTertip=5"]) {
      kok = fiksturKopyala();
      degistir(kok, B, dayanagaEkle(`resmi_link: "${kotu}"`));
      const stderr = hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", "dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://kanun/<no> numarasıyla aynı olmalı");
      expect(hataSayisi(stderr)).toBe(1);
    }
    // kanun dışı dayanakta olağan numaralı bağlantı (numara, tür ve tertip taşıyan) serbesttir; numara/tür uyuşmuyorsa ya da tür/tertip eksikse hata (N-M3)
    const yonetmelik = (link: string) => (m: string): string => m.replace("tr://kanun/6698/m9/f1", "tr://yonetmelik/12345").replace(/^(  - tr_uri: [^\n]*\n)/m, `$1    resmi_link: "${link}"\n`);
    kok = fiksturKopyala();
    degistir(kok, B, yonetmelik("https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12345&MevzuatTur=7&MevzuatTertip=5"));
    expect(derle(kok).status).toBe(0);
    for (const [kotu, beklenen] of [
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12346&MevzuatTur=7&MevzuatTertip=5", "dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://yonetmelik/<no> numarasıyla aynı olmalı"],
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12345&MevzuatTur=1&MevzuatTertip=5", "dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://yonetmelik/<no> türüyle uyuşmalı (sayısal kod; beklenen: 3, 7, 8, 21)"],
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12345&MevzuatTertip=5", "dayanaklar[0].resmi_link: numaralı bağlantı MevzuatTur da taşımalı"],
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12345&MevzuatTur=7", "dayanaklar[0].resmi_link: numaralı bağlantı MevzuatTertip de taşımalı"],
      ["https://www.mevzuat.gov.tr/MevzuatMetin/1.5.12345.pdf", "dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://yonetmelik/<no> türüyle uyuşmalı"],
    ] as const) {
      kok = fiksturKopyala();
      degistir(kok, B, yonetmelik(kotu));
      hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", beklenen);
    }
    kok = fiksturKopyala();
    degistir(kok, B, yonetmelik("https://www.mevzuat.gov.tr/MevzuatMetin/7.5.12345.pdf"));
    expect(derle(kok).status).toBe(0); // yol biçimi: tür, tertip ve numara üçü de uyuşuyor

    // N-M3 (a): harf duyarsız sorgu anahtarı ve /MevzuatMetin/<tür>.<tertip>.<no>.<uzantı> yolu başka kanuna bağlantıyı sızdıramaz
    for (const kotu of [
      "https://www.mevzuat.gov.tr/File/GeneratePdf?mevzuatNo=6699&mevzuatTur=Kanun&mevzuatTertip=5",
      "https://www.mevzuat.gov.tr/mevzuat?MEVZUATNO=6699&MevzuatTur=1&MevzuatTertip=5",
      "https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6699.pdf",
      "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6699.PDF",
      "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&mevzuatno=6699&MevzuatTur=1&MevzuatTertip=5", // aynı alan iki kez: biri yanlış
    ]) {
      kok = fiksturKopyala();
      degistir(kok, B, dayanagaEkle(`resmi_link: "${kotu}"`));
      hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", "dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://kanun/<no> numarasıyla aynı olmalı");
    }
    // aynı numaralı harf duyarsız bağlantılar geçer (tür 1 ya da Kanun); kanunda tür ve tertip dayanağınkiyle uyuşmalı
    for (const iyi of [
      "https://www.mevzuat.gov.tr/File/GeneratePdf?mevzuatNo=6698&mevzuatTur=Kanun&mevzuatTertip=5",
      "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.PDF",
    ]) {
      kok = fiksturKopyala();
      degistir(kok, B, dayanagaEkle(`resmi_link: "${iyi}"`));
      expect({ iyi, durum: derle(kok).status }).toEqual({ iyi, durum: 0 });
    }
    for (const [kotu, beklenen] of [
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=4&MevzuatTertip=5", "dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://kanun/<no> türüyle uyuşmalı"],
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=3", "dayanaklar[0].resmi_link: MevzuatTertip, dayanağın tertip alanıyla (5) aynı olmalı"],
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=abc", "dayanaklar[0].resmi_link: MevzuatTertip 1–99 arası sayı olmalı"],
    ] as const) {
      kok = fiksturKopyala();
      degistir(kok, B, (m) => dayanagaEkle(`resmi_link: "${kotu}"`)(dayanagaEkle('tertip: "5"')(m)));
      hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", beklenen);
    }
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("tr://kanun/6698/m9/f1", "tr://yonetmelik/12345").replace(/^(  - tr_uri: [^\n]*\n)/m, `$1    resmi_link: "https://www.mevzuat.gov.tr/MevzuatMetin/yonetmelik.pdf"\n`));
    expect(derle(kok).status).toBe(0); // numarasız açık bağlantı: kanun dışı türün tek yolu
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("tr://kanun/6698/m9/f1", "tr://yonetmelik/12345").replace(/^(  - tr_uri: [^\n]*\n)/m, `$1    tertip: "5"\n`));
    hataBekle(kok, "dayanaklar[0].tertip: yalnız tr://kanun/<no> adresinde yazılabilir");

    // şema: tertip biçimi ve bağlantı sunucusu
    for (const [ad, satir] of [
      ["tertip_sifir", 'tertip: "0"'],
      ["tertip_sayi", "tertip: 5"],
      ["tertip_bos", 'tertip: ""'],
      ["http", 'resmi_link: "http://www.mevzuat.gov.tr/x"'],
      ["yabanci_sunucu", 'resmi_link: "https://example.com/mevzuat"'],
      ["alt_alan_adi_hilesi", 'resmi_link: "https://www.mevzuat.gov.tr.evil.example/x"'],
      ["kullanici_bilgisi", 'resmi_link: "https://www.mevzuat.gov.tr@evil.example/x"'],
      ["bosluklu", 'resmi_link: "https://www.mevzuat.gov.tr/a b"'],
      ["null", "resmi_link: null"],
    ]) {
      kok = fiksturKopyala();
      degistir(kok, B, dayanagaEkle(satir));
      const stderr = hataBekle(kok, "kurallar/kvkk/kvkk.test.yeterlilik_karari.yaml", "şema:");
      expect({ ad, hata: hataSayisi(stderr) >= 1 }).toEqual({ ad, hata: true });
    }

    // tertip ve resmi_link Kural-ozeti'ne girer: incelenmiş kuralda sonradan eklenirse eski onay geçersiz
    const ozet = bagimsizOzet(parse(oku(join(FIKSTUR_KOKU, A))));
    kok = fiksturKopyala();
    degistir(kok, A, dayanagaEkle('tertip: "5"'));
    const stderr = hataBekle(kok, "Kural-ozeti kuralla uyuşmuyor", `notta ${ozet}`);
    expect(hataSayisi(stderr)).toBe(1);
    const yeni = calistir("--ozet", join(kok, A)).stdout.trim();
    expect(yeni).toBe(bagimsizOzet(parse(oku(join(kok, A)))));
    expect(yeni).not.toBe(ozet);
  });

  test("istisnalar_derlenir_dayanaklari_kural_gibi_denetlenir_ozete_girer", () => {
    // geçerli: kaynak_dogrulandi kuralda dolu istisna dayanağı; çıktıya olduğu gibi gömülür; atlanan alan çıktıda da yoktur
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}${ISTISNA_YAML('\n      tertip: "5"')}`);
    expect(derle(kok).status).toBe(0);
    const kurallar = ciktiOku(kok).kurallar as Json[];
    const istisnali = kurallar.find((k) => k.kimlik === "kvkk.test.yeterlilik_karari")!;
    expect(istisnali.istisnalar).toEqual([
      { dayanak: { tr_uri: "tr://kanun/6698/m28/f1", alinti: "TEST ISTISNA ALINTISI", metin_sha256: "d".repeat(64), dogrulama_tarihi: "2026-12-01", dogrulama_kaynagi: "arsiv_tohum", tertip: "5" }, ozet: "TEST istisna özeti" },
    ]);
    expect(kurallar.find((k) => k.kimlik === "kvkk.test.aktarim_bildirimi")).not.toHaveProperty("istisnalar");
    // boş dizi de geçerli
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}istisnalar: []\n`);
    expect(derle(kok).status).toBe(0);

    // istisna dayanağı da kaynak doğrulaması ister: taslak olmayan kuralda üç alan dolu olmalı (ve her biri ayrı raporlanır)
    for (const [alan, deger] of [["metin_sha256", "null"], ["dogrulama_tarihi", "null"], ["dogrulama_kaynagi", "null"]] as const) {
      kok = fiksturKopyala();
      degistir(kok, B, (m) => `${m}${ISTISNA_YAML("", { [alan]: deger })}`);
      const stderr = hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", `istisnalar[0].dayanak.${alan} boş`, "'kaynak_dogrulandi'");
      expect(hataSayisi(stderr)).toBe(1);
    }
    // ... taslakta boş olabilir
    kok = fiksturKopyala();
    degistir(kok, C, (m) => `${m}${ISTISNA_YAML("", { metin_sha256: "null", dogrulama_tarihi: "null", dogrulama_kaynagi: "null" })}`);
    expect(derle(kok).status).toBe(0);
    // tarih gerçek takvim günü olmalı ve gelecekte olamaz (kuralın dayanaklarıyla aynı denetim)
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}${ISTISNA_YAML("", { dogrulama_tarihi: "2026-02-30" })}`);
    hataBekle(kok, "istisnalar[0].dayanak.dogrulama_tarihi: 2026-02-30 gerçek bir takvim günü değil");
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}${ISTISNA_YAML("", { dogrulama_tarihi: "2999-01-01" })}`);
    hataBekle(kok, "istisnalar[0].dayanak.dogrulama_tarihi: 2999-01-01 gelecekte");
    // istisna dayanağının tertip/resmi_link denetimi de aynı: kanun dışı adreste tertip, başka kanuna bağlantı
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}${ISTISNA_YAML('\n      tertip: "5"', { tr_uri: "tr://yonetmelik/1" })}`);
    hataBekle(kok, "istisnalar[0].dayanak.tertip: yalnız tr://kanun/<no> adresinde yazılabilir");
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}${ISTISNA_YAML('\n      resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=1&MevzuatTur=1&MevzuatTertip=5"')}`);
    hataBekle(kok, "istisnalar[0].dayanak.resmi_link: MevzuatNo");

    // şema: ozet boş, dayanak yok, fazla alan
    for (const bozuk of ['istisnalar:\n  - dayanak: null\n    ozet: "x"\n', 'istisnalar:\n  - ozet: "x"\n', `${ISTISNA_YAML().replace('"TEST istisna özeti"', '"   "')}`, `${ISTISNA_YAML().replace("    ozet:", "    ek: 1\n    ozet:")}`, "istisnalar: null\n", "istisnalar: {}\n"]) {
      kok = fiksturKopyala();
      degistir(kok, B, (m) => `${m}${bozuk}`);
      hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "şema:");
    }

    // Kural-ozeti: istisnanın içeriği (özet, tr_uri, alıntı, tertip) özeti değiştirir; dayanağındaki doğrulama alanları değiştirmez
    const ozetA = bagimsizOzet(parse(oku(join(FIKSTUR_KOKU, A))));
    kok = fiksturKopyala();
    degistir(kok, A, (m) => `${m}${ISTISNA_YAML()}`);
    hataBekle(kok, "Kural-ozeti kuralla uyuşmuyor", `notta ${ozetA}`, "eski onay geçersiz");
    const yeni = calistir("--ozet", join(kok, A)).stdout.trim();
    expect(yeni).toBe(bagimsizOzet(parse(oku(join(kok, A)))));
    degistir(kok, A_INCELEME, (m) => m.replace(ozetA, yeni));
    expect(derle(kok).status).toBe(0);
    // doğrulama alanları (sha, tarih, kaynak) değişince özet aynı kalır; içerik (özet metni, alıntı, tertip) değişince değişir
    const dogrulamaDegisti = oku(join(kok, A))
      .replace("metin_sha256: " + "d".repeat(64), "metin_sha256: " + "e".repeat(64))
      .replace(/(istisnalar:[\s\S]*?)dogrulama_tarihi: 2026-12-01/, "$1dogrulama_tarihi: 2026-12-10")
      .replace(/(istisnalar:[\s\S]*?)dogrulama_kaynagi: arsiv_tohum/, "$1dogrulama_kaynagi: bedesten");
    expect(dogrulamaDegisti).not.toBe(oku(join(kok, A)));
    writeFileSync(join(kok, A), dogrulamaDegisti, "utf-8");
    expect(calistir("--ozet", join(kok, A)).stdout.trim()).toBe(yeni);
    expect(derle(kok).status).toBe(0);
    for (const [ad, donustur] of [
      ["istisna_ozeti", (m: string) => m.replace("TEST istisna özeti", "TEST istisna özeti (değişti)")],
      ["istisna_alintisi", (m: string) => m.replace("TEST ISTISNA ALINTISI", "TEST ISTISNA ALINTISI 2")],
      ["istisna_tr_uri", (m: string) => m.replace("tr://kanun/6698/m28/f1", "tr://kanun/6698/m28/f2")],
    ] as const) {
      const k2 = fiksturKopyala();
      degistir(k2, A, (m) => `${m}${ISTISNA_YAML()}`);
      degistir(k2, A_INCELEME, (m) => m.replace(ozetA, calistir("--ozet", join(k2, A)).stdout.trim()));
      expect({ ad, durum: derle(k2).status }).toEqual({ ad, durum: 0 });
      rmSync(ciktiYolu(k2)); // hataBekle "çıktı yazılmadı" der: önceki başarılı derlemenin çıktısı silinir
      degistir(k2, A, donustur);
      hataBekle(k2, "Kural-ozeti kuralla uyuşmuyor");
    }
  });

  test("ozet_komutu_gecersiz_dosyada_hata_verir", () => {
    const kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("alan: kvkk", "alan: vergi"));
    const sema = calistir("--ozet", join(kok, B));
    expect(sema.status).toBe(1);
    expect(sema.stdout).toBe("");
    expect(sema.stderr).toContain("/alan");
    const yok = calistir("--ozet", join(kok, "yok.yaml"));
    expect(yok.status).toBe(1);
    expect(yok.stderr).toContain("dosya yok");
  });

  test("alinti_300_karakteri_asarsa_hata", () => {
    const alintiDegistir = (kok: string, yeni: string) =>
      degistir(kok, B, (m) => m.replace(/alinti: ".*"/, `alinti: "${yeni}"`));

    const kok = fiksturKopyala();
    alintiDegistir(kok, "a".repeat(301));
    hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "/dayanaklar/0/alinti", "300");

    // tam 300 karakter geçer
    const kok2 = fiksturKopyala();
    alintiDegistir(kok2, "a".repeat(300));
    expect(derle(kok2).status).toBe(0);

    // uzunluk kod noktasıyla sayılır: 300 emoji (600 UTF-16 birimi) geçer, 301 geçmez
    const kok3 = fiksturKopyala();
    alintiDegistir(kok3, "😀".repeat(300));
    expect(derle(kok3).status).toBe(0);
    const kok4 = fiksturKopyala();
    alintiDegistir(kok4, "😀".repeat(301));
    hataBekle(kok4, "/dayanaklar/0/alinti");
  });

  test("kimlik_dosya_adi_uyusmazsa_hata", () => {
    const kok = fiksturKopyala();
    renameSync(join(kok, B), join(kok, "kurallar", "kvkk", "kvkk.test.baska_ad.yaml"));
    hataBekle(kok, "kvkk.test.baska_ad.yaml", 'kimlik ("kvkk.test.yeterlilik_karari") dosya adıyla ("kvkk.test.baska_ad") aynı olmalı');
  });

  test("bilinmeyen_ilgili_kimlik_hata", () => {
    const kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("ilgili: [kvkk.test.yeterlilik_karari]", "ilgili: [kvkk.test.yok_boyle_kural]"));
    hataBekle(kok, 'ilgili kimlik "kvkk.test.yok_boyle_kural" katalogda yok');
  });

  test("kimlikler_tekil_olmalidir", () => {
    const kok = fiksturKopyala();
    // Yerleşim kuralı (dizin = alan, kimlik öneki = alan, kimlik = dosya adı) iki dosyanın aynı kimliği taşımasını zaten engeller; tekillik denetimi
    // yine de ayrıca çalışır. Kopya başka alan dizininde: dizin uyuşmazlığı VE tekrarlanan kimlik birlikte bildirilir.
    mkdirSync(join(kok, "kurallar", "kamu"));
    writeFileSync(join(kok, "kurallar", "kamu", "kvkk.test.yeterlilik_karari.yaml"), readFileSync(join(kok, B), "utf-8"), "utf-8");
    hataBekle(kok, 'kimlik "kvkk.test.yeterlilik_karari"', "tekil olmalı", "dizin 'kamu' kuralın alanıyla ('kvkk') aynı olmalı");
  });

  test("yerlesim_dizin_ve_kimlik_oneki_alanla_ayni_olmali", () => {
    // kurallar/<alan>/<kimlik>.yaml: dizin = alan
    let kok = fiksturKopyala();
    mkdirSync(join(kok, "kurallar", "kamu"));
    renameSync(join(kok, B), join(kok, "kurallar", "kamu", "kvkk.test.yeterlilik_karari.yaml"));
    let stderr = hataBekle(kok, "kurallar/kamu/kvkk.test.yeterlilik_karari.yaml", "dizin 'kamu' kuralın alanıyla ('kvkk') aynı olmalı");
    expect(hataSayisi(stderr)).toBe(1);

    // doğrudan kurallar/ altında (alan dizini yok)
    kok = fiksturKopyala();
    renameSync(join(kok, B), join(kok, "kurallar", "kvkk.test.yeterlilik_karari.yaml"));
    hataBekle(kok, "yerleşim kurallar/<alan>/<kimlik>.yaml olmalı (bulunan: kurallar/kvkk.test.yeterlilik_karari.yaml)");

    // alan dizininin altında alt dizin
    kok = fiksturKopyala();
    mkdirSync(join(kok, "kurallar", "kvkk", "alt"));
    renameSync(join(kok, B), join(kok, "kurallar", "kvkk", "alt", "kvkk.test.yeterlilik_karari.yaml"));
    hataBekle(kok, "yerleşim kurallar/<alan>/<kimlik>.yaml olmalı (bulunan: kurallar/kvkk/alt/kvkk.test.yeterlilik_karari.yaml)");

    // kimlik öneki alanla başlamalı: dizin ve alan 'kvkk' ama kimlik 'odeme.…'
    kok = fiksturKopyala();
    const yeniAd = join("kurallar", "kvkk", "odeme.test.yanlis_onek.yaml");
    writeFileSync(join(kok, yeniAd), taslakKurali("odeme.test.yanlis_onek").replace("alan: odeme", "alan: kvkk"), "utf-8");
    stderr = hataBekle(kok, "odeme.test.yanlis_onek.yaml", 'kimlik ("odeme.test.yanlis_onek") alanıyla (\'kvkk\') başlamalı (\'kvkk.…\')');
    expect(hataSayisi(stderr)).toBe(1);

    // alan değeri dizinden farklıysa (kimlik öneki dizinle uyumlu): dizin hatası
    kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("alan: odeme", "alan: kamu"));
    hataBekle(kok, "dizin 'odeme' kuralın alanıyla ('kamu') aynı olmalı", 'kimlik ("odeme.test.esik_buyuk_isletme") alanıyla (\'kamu\') başlamalı');

    // alan adında alt çizgi olan alanlar (e_ticaret, ticari_ileti) doğru yerleşimde geçer
    kok = fiksturKopyala();
    kuralYaz(kok, "e_ticaret.test.cayma");
    kuralYaz(kok, "ticari_ileti.test.onay");
    expect(derle(kok).status).toBe(0);
  });

  test("tetik_nesne_degilse_kural_sessizce_dusmez", () => {
    // Regresyon: tetik nesne olmayınca (null, sayı, metin, dizi; ya da tum/herhangi/degil içinde nesne olmayan öğe) Ajv'nin sekiz dal hatası da elenir ve
    // kural SESSİZCE kataloğa girmeden çıkış kodu 0 dönerdi. Her biri hata VE sıfırdan farklı çıkış kodu vermelidir; yalnız geçici dizinlere yazılır.
    const VAKALAR: Array<[string, string]> = [
      ["tetik_null", "tetik: null\n"],
      ["tetik_sayi", "tetik: 5\n"],
      ["tetik_metin", 'tetik: "kvkk"\n'],
      ["tetik_bool", "tetik: true\n"],
      ["tetik_dizi", "tetik:\n  - kisisel_veri: true\n"],
      ["tetik_bos_dizi", "tetik: []\n"],
      ["tetik_bos_nesne", "tetik: {}\n"],
      ["tum_null_oge", "tetik:\n  tum:\n    - null\n"],
      ["tum_null_ve_gecerli", "tetik:\n  tum:\n    - kisisel_veri: true\n    - null\n"],
      ["herhangi_sayi_oge", "tetik:\n  herhangi:\n    - 5\n"],
      ["herhangi_dizi_oge", "tetik:\n  herhangi:\n    - [kisisel_veri]\n"],
      ["degil_null", "tetik:\n  degil: null\n"],
      ["degil_metin", "tetik:\n  degil: evet\n"],
      ["tum_metin", "tetik:\n  tum: kisisel_veri\n"],
      ["ic_ice_null", "tetik:\n  tum:\n    - degil:\n        herhangi:\n          - null\n"],
    ];
    const kok = geciciDizin();
    mkdirSync(join(kok, "kurallar"));
    for (const [ad, tetik] of VAKALAR) {
      kuralYaz(kok, `kvkk.test.${ad}`, taslakKurali(`kvkk.test.${ad}`).replace("tetik:\n  kisisel_veri: true\n", tetik));
    }
    kuralYaz(kok, "kvkk.test.gecerli"); // geçerli bir kural da var: kısmi çıktı yazılmamalı
    const stderr = hataBekle(kok);
    expect(hataSayisi(stderr)).toBe(VAKALAR.length); // her bozuk dosya tam bir hata verdi; hiçbiri sessizce düşmedi
    for (const [ad] of VAKALAR) expect(stderr, ad).toContain(`kurallar/kvkk/kvkk.test.${ad}.yaml: şema:`);
    expect(stderr).not.toContain("kvkk.test.gecerli.yaml");
    expect(stderr).toContain("tetik bir nesne olmalı");
    expect(stderr).toContain("/tetik/tum/0: tetik bir nesne olmalı");

    // tek başına da: çıkış kodu 1 ve çıktı yok (eski sürümde 0 ve boş katalog)
    for (const tetik of ["tetik: null\n", "tetik:\n  tum:\n    - null\n"]) {
      const tekil = geciciDizin();
      mkdirSync(join(tekil, "kurallar"));
      kuralYaz(tekil, "kvkk.test.tek", taslakKurali("kvkk.test.tek").replace("tetik:\n  kisisel_veri: true\n", tetik));
      const sonuc = derle(tekil);
      expect(sonuc.status).toBe(1);
      expect(sonuc.stdout).toBe("");
      expect(existsSync(ciktiYolu(tekil))).toBe(false);
    }
  });

  test("her_zaman_tetigi_derlenir_ve_bozuk_bicimler_sessizce_dusmez", () => {
    // Şema turu Ş9: `{ her_zaman: true }` sekizinci tetik dalıdır (alan taşımaz, her profilde doğru). Geçerli biçim katalogda aynen kalır;
    // yanlış değer, ek anahtar ve `alan` düğümüyle karışım hata verir (kural sessizce düşmez) ve hata `her_zaman` dalını söyler (yedi başka dalın hatası değil).
    const gecerli = geciciDizin();
    mkdirSync(join(gecerli, "kurallar"));
    kuralYaz(gecerli, "kvkk.test.hz_tek", taslakKurali("kvkk.test.hz_tek", "  her_zaman: true\n"));
    kuralYaz(gecerli, "kvkk.test.hz_ic", taslakKurali("kvkk.test.hz_ic", "  tum:\n    - her_zaman: true\n    - degil:\n        kisisel_veri: false\n"));
    expect(derle(gecerli).status).toBe(0);
    const kurallar: Json[] = ciktiOku(gecerli).kurallar;
    expect(kurallar.find((k) => k.kimlik === "kvkk.test.hz_tek")?.tetik).toEqual({ her_zaman: true });
    expect(kurallar.find((k) => k.kimlik === "kvkk.test.hz_ic")?.tetik).toEqual({ tum: [{ her_zaman: true }, { degil: { kisisel_veri: false } }] });

    const VAKALAR: Array<[string, string, string]> = [
      ["hz_yanlis", "  her_zaman: false\n", "/tetik/her_zaman"],
      ["hz_dize", "  her_zaman: 'true'\n", "/tetik/her_zaman"],
      ["hz_sayi", "  her_zaman: 1\n", "/tetik/her_zaman"],
      ["hz_null", "  her_zaman: null\n", "/tetik/her_zaman"],
      ["hz_bilinmiyor", "  her_zaman: bilinmiyor\n", "/tetik/her_zaman"],
      ["hz_ek_anahtar", "  her_zaman: true\n  kisisel_veri: true\n", "/tetik"],
      ["hz_alan_ile", "  her_zaman: true\n  alan: sektor\n  icinde: [kamu]\n", "/tetik: bilinmeyen alan: alan"], // karışık düğüm: asıl dal her_zaman; `icinde` dallarının ek satırları (mevcut gürültü) olabilir
      ["hz_ic_yanlis", "  tum:\n    - her_zaman: false\n", "/tetik/tum/0/her_zaman"],
    ];
    const kok = geciciDizin();
    mkdirSync(join(kok, "kurallar"));
    for (const [ad, tetik] of VAKALAR) kuralYaz(kok, `kvkk.test.${ad}`, taslakKurali(`kvkk.test.${ad}`, tetik));
    const stderr = hataBekle(kok);
    expect(hataSayisi(stderr)).toBeGreaterThanOrEqual(VAKALAR.length); // her bozuk dosya en az bir hata verdi; hiçbiri sessizce düşmedi
    for (const [ad, , yol] of VAKALAR) {
      const satirlar = stderr.split("\n").filter((s) => s.includes(`kvkk.test.${ad}.yaml: şema:`));
      expect(satirlar.length, ad).toBeGreaterThanOrEqual(1);
      expect(satirlar.some((s) => s.includes(yol)), `${ad}: ${yol}`).toBe(true);
      // diğer sekiz dalın gürültüsü yok: tek hata ya da (karışık düğümde) yalnız `icinde` dallarının satırları
      if (ad !== "hz_alan_ile") expect(satirlar, ad).toHaveLength(1);
    }
  });

  test("kok_belge_nesne_degilse_hata", () => {
    // Boş dosya, liste, düz metin: kural olmayan her *.yaml hata verir (sessiz atlanmaz).
    const kok = geciciDizin();
    mkdirSync(join(kok, "kurallar", "kvkk"), { recursive: true });
    for (const [ad, metin] of [["bos", ""], ["yalniz_yorum", "# yorum\n"], ["liste", "- a\n- b\n"], ["metin", "yalniz metin\n"], ["sayi", "5\n"]] as const) {
      writeFileSync(join(kok, "kurallar", "kvkk", `kvkk.test.${ad}.yaml`), metin, "utf-8");
    }
    const stderr = hataBekle(kok);
    expect(hataSayisi(stderr)).toBeGreaterThanOrEqual(5);
    for (const ad of ["bos", "yalniz_yorum", "liste", "metin", "sayi"]) expect(stderr).toContain(`kvkk.test.${ad}.yaml`);
  });

  test("yaml_uyarisi_coklu_belge_ve_orphan_inceleme_hatadir", () => {
    // uyarı: desteklenmeyen YAML sürümü yönergesi (parse() bunu yalnız uyarı olarak yutardı)
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => `%YAML 1.3\n---\n${m}`);
    let stderr = hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "YAML uyarısı (hata sayılır)", "Unsupported YAML version");
    expect(hataSayisi(stderr)).toBe(3); // uyarı + kuralı okunamadığı için ona bağlanan iki 'ilgili' hatası (A ve C)
    expect(stderr).toContain('ilgili kimlik "kvkk.test.yeterlilik_karari" katalogda yok');

    // çok belgeli dosya
    kok = fiksturKopyala();
    degistir(kok, B, (m) => `${m}---\n${m}`);
    hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "YAML okunamadı");

    // sınıflandırma sözlüğündeki uyarı da hatadır
    kok = fiksturKopyala();
    siniflandirmaYaz(kok, `%YAML 1.3\n---\n${SUTUNLAR_YAML}`);
    hataBekle(kok, "sutunlar.yaml: YAML uyarısı (hata sayılır)");

    // öksüz inceleme notu: yanında kural dosyası olmayan .inceleme.md
    kok = fiksturKopyala();
    writeFileSync(join(kok, "kurallar", "kvkk", "kvkk.test.silinmis_kural.inceleme.md"), "## Karar: onay\n", "utf-8");
    stderr = hataBekle(kok, "kurallar/kvkk/kvkk.test.silinmis_kural.inceleme.md: öksüz inceleme notu", "kurallar/kvkk/kvkk.test.silinmis_kural.yaml yok");
    expect(hataSayisi(stderr)).toBe(1);

    // kural yeniden adlandırılınca notu geride kalır
    kok = fiksturKopyala();
    renameSync(join(kok, A), join(kok, "kurallar", "kvkk", "kvkk.test.yeni_ad.yaml"));
    hataBekle(kok, "öksüz inceleme notu", "kimlik (\"kvkk.test.aktarim_bildirimi\") dosya adıyla (\"kvkk.test.yeni_ad\") aynı olmalı");

    // taslak kuralın yanındaki not öksüz değildir
    kok = fiksturKopyala();
    writeFileSync(join(kok, "kurallar", "odeme", "odeme.test.esik_buyuk_isletme.inceleme.md"), "# taslak notu\n", "utf-8");
    expect(derle(kok).status).toBe(0);
  });

  test("celiski_notu_yalniz_tarama_yapildiysa_ve_metinler_bos_olmamali", () => {
    // celiski_notu yalnız celiski_taramasi: yapildi iken (spec §5.1); taslak kuralda da
    let kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("celiski_notu: null", 'celiski_notu:\n  not: "TEST notu"\n  tr_uri: []'));
    let stderr = hataBekle(kok, "/celiski_notu: must be null");
    expect(hataSayisi(stderr)).toBe(1);
    // tarama yapıldıysa not olabilir (taslakta da)
    kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("celiski_notu: null", 'celiski_notu:\n  not: "TEST notu"\n  tr_uri: []').replace("celiski_taramasi: yapilmadi", "celiski_taramasi: yapildi"));
    expect(derle(kok).status).toBe(0);

    // yalnız boşluktan oluşan metinler: baslik, yukumluluk, alinti, celiski_notu.not
    const bosluklar = ['" "', '"   "', '"\\t"', '"\\n"', '"\\u00a0"', '"\\u3000"', '"\\u200b"', '"\\u2060"', '"\\u180e"', '"\\ufeff"', '" \\u200b\\u2060 \\u180e"'];
    for (const bosluk of bosluklar) {
      kok = geciciDizin();
      mkdirSync(join(kok, "kurallar"));
      const yaz = (kimlik: string, donustur: (m: string) => string) => kuralYaz(kok, kimlik, donustur(taslakKurali(kimlik)));
      yaz("kvkk.test.baslik", (m) => m.replace(/baslik: .*/, `baslik: ${bosluk}`));
      yaz("kvkk.test.yukumluluk", (m) => m.replace(/yukumluluk: .*/, `yukumluluk: ${bosluk}`));
      yaz("kvkk.test.alinti", (m) => m.replace(/alinti: .*/, `alinti: ${bosluk}`));
      yaz("kvkk.test.not", (m) => m.replace("celiski_taramasi: yapilmadi", "celiski_taramasi: yapildi").replace("celiski_notu: null", `celiski_notu:\n  not: ${bosluk}\n  tr_uri: []`));
      stderr = hataBekle(kok, "kvkk.test.baslik.yaml: şema: /baslik", "kvkk.test.yukumluluk.yaml: şema: /yukumluluk", "kvkk.test.alinti.yaml: şema: /dayanaklar/0/alinti", "kvkk.test.not.yaml: şema: /celiski_notu/not");
      expect({ bosluk, hata: hataSayisi(stderr) }).toEqual({ bosluk, hata: 4 });
    }
    // boş olmayan metin geçer (başında/sonunda boşluk olsa da)
    kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace(/baslik: .*/, 'baslik: "  [TEST] boşluklu başlık  "'));
    expect(derle(kok).status).toBe(0);
  });

  test("calisma_notu_ajana_giden_metinde_kalamaz: büyük harfli «… NOTU», cümle düzeninde «İnceleme notu», TODO, FIXME her serbest metin alanında hatadır; taslak etiketi ve olağan «not» değildir", () => {
    // Regresyon: üç onaylı kuralın yükümlülüğündeki «İNCELEME NOTU (kanallar): …» uyum_kontrol yanıtında ajana aynen gidiyordu, derleyici de bunu söylemiyordu. Denetim sonra deponun kendi yazımını,
    // «İnceleme notu (…)» etiketini de kaçırdı (son inceleme S4b-M3).
    const parametre = (ek: Json): Json => ({ parametreler: [{ ad: "sure", deger: 3, birim: null, olcum_baslangici: null, ...ek }] });
    /** Alan → metni o alana koyan ek (geçerli taslak kuralın üstüne yazılır; öbür alanlar temiz kalır). */
    const ALANLAR: Record<string, (metin: string, kural: Json) => Json> = {
      baslik: (metin) => ({ baslik: metin }),
      yukumluluk: (metin) => ({ yukumluluk: metin }),
      "istisnalar[0].ozet": (metin, kural) => ({ istisnalar: [{ dayanak: kural.dayanaklar[0], ozet: metin }] }),
      "celiski_notu.not": (metin) => ({ celiski_taramasi: "kismi", celiski_notu: { not: metin, tr_uri: [] } }),
      "parametreler[0].deger": (metin) => parametre({ deger: metin }),
      "parametreler[0].birim": (metin) => parametre({ birim: metin }),
      "parametreler[0].olcum_baslangici": (metin) => parametre({ olcum_baslangici: metin }),
    };
    const VAKALAR: Array<[ad: string, alan: string, metin: string, bulunan: string[]]> = [
      // her kalıp
      ["inceleme_notu", "yukumluluk", "Onay alınır. İNCELEME NOTU (kanallar): tanım açık uçludur.", ["İNCELEME NOTU"]],
      ["yazar_notu", "yukumluluk", "Onay alınır. YAZAR NOTU: eşik doğrulanacak.", ["YAZAR NOTU"]],
      ["calisma_notu", "yukumluluk", "Onay alınır (ÇALIŞMA NOTU: istisna eksik).", ["ÇALIŞMA NOTU"]],
      ["ic_not", "yukumluluk", "İÇ NOT: kaynak bekliyor.", ["İÇ NOT"]], // metnin başında: `\b` ASCII'dir, İ'den önce sınır görmez
      ["todo", "yukumluluk", "Onay alınır. TODO: süre eklenecek.", ["TODO"]],
      ["fixme", "yukumluluk", "Onay alınır. FIXME: süre yanlış.", ["FIXME"]],
      ["iki_kalip", "yukumluluk", "TODO: süre eklenecek. KANAL İNCELEME NOTU: tanım açık uçludur.", ["TODO", "KANAL İNCELEME NOTU"]],
      ["cogul", "yukumluluk", "İNCELEME NOTLARI: tanım açık uçludur. İÇ NOTLAR: kaynak bekliyor.", ["İNCELEME NOTLARI", "İÇ NOTLAR"]],
      // cümle düzeninde yazılmış etiketler: cümle başında ve içinde, tekil ve çoğul
      ["cumle_inceleme", "yukumluluk", "İnceleme notu (kanallar): tanım açık uçludur (inceleme notları: eşik). Inceleme notu: süre.", ["İnceleme notu", "inceleme notları", "Inceleme notu"]],
      ["cumle_yazar", "yukumluluk", "Yazar notu: istisna eksik (yazar notu: eşik doğrulanacak).", ["Yazar notu", "yazar notu"]],
      ["cumle_calisma", "yukumluluk", "Çalışma Notları: istisna eksik (çalışma notu: eşik doğrulanacak).", ["Çalışma Notları", "çalışma notu"]],
      ["cumle_tetik", "yukumluluk", "Tetik notu: kanal listesi geniş tutuldu (tetik notu: daraltılacak).", ["Tetik notu", "tetik notu"]],
      ["cumle_ic_not", "yukumluluk", "İç Not: kaynak bekliyor (iç notlar: eşik doğrulanacak).", ["İç Not", "iç notlar"]],
      // Türkçe harf tuzağı: I/İ ve C/Ç karışan yazımlar, ayrık yazılmış (NFD) harfler
      ["noktasiz_inceleme", "yukumluluk", "INCELEME NOTU: tanım açık uçludur.", ["INCELEME NOTU"]],
      ["noktasiz_ic_not", "yukumluluk", "IC NOT: kaynak bekliyor.", ["IC NOT"]],
      ["noktali_fixme", "yukumluluk", "FİXME: süre yanlış.", ["FİXME"]],
      ["ayrik_ic_not", "yukumluluk", "İÇ NOT: kaynak bekliyor.".normalize("NFD"), ["İÇ NOT"]],
      // her alan
      ["baslikta", "baslik", "Önceden onay (İNCELEME NOTU: başlık kısalacak)", ["İNCELEME NOTU"]],
      ["istisna_ozetinde", "istisnalar[0].ozet", "YAZAR NOTU: istisna dar yorumlanır.", ["YAZAR NOTU"]],
      ["celiski_notunda", "celiski_notu.not", "ÇALIŞMA NOTU: içtihat taranacak.", ["ÇALIŞMA NOTU"]],
      ["parametre_degerinde", "parametreler[0].deger", "TODO", ["TODO"]],
      ["parametre_biriminde", "parametreler[0].birim", "FIXME", ["FIXME"]],
      ["parametre_olcumunde", "parametreler[0].olcum_baslangici", "İÇ NOT: tebliğ günü mü?", ["İÇ NOT"]],
      // yakalanmaz: taslak etiketi bilinçlidir; küçük harfli «not» onaylı kurallarda olağan kullanımdır; sözcük içindeki TODO / NOTU / İÇ NOT etiket değildir
      ["taslak_etiketi", "yukumluluk", "[TASLAK — DOĞRULANMADI] Veriler yurt içinde saklanır.", []],
      ["taslak_etiketi_baslikta", "baslik", "[TASLAK — DOĞRULANMADI] Verinin saklanacağı yer", []],
      ["olagan_not", "yukumluluk", "Not (İYS): ad Kanunda geçmez. Kanal notu: tanım açık uçludur (uygulama notu: adres güncel tutulur).", []],
      ["sozcuk_icinde", "yukumluluk", "METODOLOJİ BELGESİNİN DİPNOTU, KDV HARİÇ NOTER ÜCRETİNİ VE KREDİ NOTUNUN SORGUSUNU GÖSTERİR.", []],
      ["cumle_icinde", "yukumluluk", "Kurulun inceleme notunda ve denetçinin çalışma notlarında geçen süre esas alınır; kredi notu aranmaz, tutar KDV hariç not edilir.", []],
    ];
    const kok = geciciDizin();
    for (const [ad, alan, metin] of VAKALAR) {
      const kural: Json = parse(taslakKurali(`kvkk.test.${ad}`));
      kuralYaz(kok, kural.kimlik, JSON.stringify({ ...kural, ...ALANLAR[alan]!(metin, kural) })); // JSON geçerli YAML'dır
    }
    const satirlar = hataBekle(kok).split("\n");
    for (const [ad, alan, , bulunan] of VAKALAR) {
      const beklenen = `kvkk.test.${ad}.yaml: ${alan}: ajana giden metinde çalışma notu var (bulunan: ${bulunan.map((b) => JSON.stringify(b)).join(", ")})`;
      expect(satirlar.filter((s) => s.includes(`kvkk.test.${ad}.yaml`)), ad).toEqual(bulunan.length === 0 ? [] : [expect.stringContaining(beklenen)]);
    }

    // Bulgu ONAYLI kurallardaydı: onay notla birlikte verilmiş (özet güncel) olsa da kural derlenmez. Etiket katlanan satırda bölünmüş olabilir.
    const onayli = fiksturKopyala();
    const eskiOzet = bagimsizOzet(parse(oku(join(onayli, A))));
    degistir(onayli, A, (m) => m.replace("Kuruma bildirilir.", "Kuruma bildirilir. İNCELEME\n  NOTU (kanallar): tanım açık uçludur."));
    degistir(onayli, A_INCELEME, (m) => m.replace(eskiOzet, bagimsizOzet(parse(oku(join(onayli, A))))));
    const stderr = hataBekle(onayli, 'kvkk.test.aktarim_bildirimi.yaml: yukumluluk: ajana giden metinde çalışma notu var (bulunan: "İNCELEME NOTU")');
    expect(hataSayisi(stderr)).toBe(1);
  });

  test("metin_blogundaki_diyez_satiri_yorum_degildir: YAML onu metne katar, derleyici reddeder; blok DIŞINDAKİ yorum satırı ile «C#» ve «#1» yazımları serbesttir", () => {
    // `yukumluluk: >` bloğunda `#` ile başlayan satır metindir: etiketsiz bir not da işaretiyle birlikte ajana giderdi (son inceleme S4b-M3).
    const yaz = (kok: string, ad: string, satirlar: string[]): string =>
      kuralYaz(kok, `kvkk.test.${ad}`, taslakKurali(`kvkk.test.${ad}`).replace("yukumluluk: TEST yükümlülüğü.", () => satirlar.join("\n")));
    const BLOKLAR: Record<string, string[]> = {
      katlanan: ["yukumluluk: >", "  Onay alınır.", "  # eşik doğrulanacak"],
      satir_koruyan: ["yukumluluk: |", "  # eşik doğrulanacak", "  Onay alınır."],
      bosluksuz: ["yukumluluk: >", "  Onay alınır.", "  #eşik doğrulanacak"],
    };
    const kok = bosKok();
    for (const [ad, satirlar] of Object.entries(BLOKLAR)) expect(parse(oku(join(kok, yaz(kok, ad, satirlar)))).yukumluluk, ad).toContain("eşik doğrulanacak"); // YAML'ın davranışı
    const stderr = hataBekle(
      kok,
      ...Object.keys(BLOKLAR).map((ad) => `kvkk.test.${ad}.yaml: yukumluluk: ajana giden metinde çalışma notu var (bulunan: "#")`),
      "metin bloğunun DIŞINDAKİ bir YAML yorum satırına", // yalnız «yorum satırına» deseydi not yine bloğa yazılabilirdi
    );
    expect(hataSayisi(stderr)).toBe(3);

    // iletinin gösterdiği yer gerçekten serbesttir ve not oradan yanıta girmez
    const serbest = bosKok();
    yaz(serbest, "serbest", ["# İnceleme notu: eşik doğrulanacak", "yukumluluk: >", "  Örnek C# ile yazılmıştır; bkz. #1."]);
    expect(derle(serbest).status).toBe(0);
    expect(ciktiOku(serbest).kurallar[0].yukumluluk).toBe("Örnek C# ile yazılmıştır; bkz. #1.\n");
  });

  test("parametre_adlari_tekil_olmali", () => {
    const kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("  - { ad: kayit_zorunlu, deger: true, birim: null, olcum_baslangici: null }", "  - { ad: bildirim_suresi, deger: 7, birim: is_gunu, olcum_baslangici: null }"));
    // özet de değişti; bu testin konusu tekillik, özet hatası ayrıca beklenir
    const stderr = hataBekle(kok, 'kvkk.test.aktarim_bildirimi.yaml: parametreler[1].ad "bildirim_suresi" parametreler[0] ile aynı (parametre adları tekil olmalı)');
    expect(stderr).toContain("Kural-ozeti kuralla uyuşmuyor");
    // aynı ad farklı kurallarda serbesttir (fikstürde B ve A farklı kurallar; ad çakışmasız derleme birinci testte geçiyor)
    const kok2 = fiksturKopyala();
    degistir(kok2, C, (m) => m.replace("  - { ad: calisan_esigi,", "  - { ad: bildirim_suresi, deger: 1, birim: null, olcum_baslangici: null }\n  - { ad: calisan_esigi,"));
    expect(derle(kok2).status).toBe(0);
  });

  test("gelecek_tarihli_dogrulama_reddedilir", () => {
    // Gelecek bir tarih kural doğrulanmış gibi görünmesin: yıl 9999 her saat diliminde ve takvimde gelecektedir (bugünle sınır testi saat dilimine bağlı olurdu).
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: 9999-12-31"));
    const stderr = hataBekle(kok, "dayanaklar[0].dogrulama_tarihi: 9999-12-31 gelecekte", "İstanbul");
    expect(hataSayisi(stderr)).toBe(1);

    // taslakta da (yazılmışsa)
    kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace("dogrulama_tarihi: null", "dogrulama_tarihi: 9999-01-01"));
    hataBekle(kok, "9999-01-01 gelecekte");

    // bugün ve geçmiş geçer: bugünün UTC tarihi İstanbul tarihinden ya aynı ya bir gün gerideki; en geç UTC günü her zaman geçer
    kok = fiksturKopyala();
    const dun = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    degistir(kok, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", `dogrulama_tarihi: ${dun}`));
    expect(derle(kok).status).toBe(0);
  });

  test("tohum_kaydi_goruntu_gununden_sonraya_tarihlenemez: donuk görüntü, sonraki günlerin mevzuatını doğrulamış sayılmaz (istisna dayanağı dâhil)", () => {
    const kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("dogrulama_tarihi: 2026-12-01", "dogrulama_tarihi: 2026-12-16"));
    const stderr = hataBekle(kok, "dayanaklar[0].dogrulama_tarihi: 2026-12-16 tohum görüntüsünden (2026-12-15) sonra");
    expect(hataSayisi(stderr)).toBe(1);

    const istisna = fiksturKopyala();
    const ISTISNA = `istisnalar:\n  - dayanak:\n      tr_uri: tr://kanun/6698/m28/f1\n      alinti: "TEST ISTISNA ALINTISI"\n      metin_sha256: ${"d".repeat(64)}\n      dogrulama_tarihi: 2026-12-16\n      dogrulama_kaynagi: arsiv_tohum\n    ozet: "TEST istisna özeti"\n`;
    degistir(istisna, B, (m) => `${m}${ISTISNA}`);
    hataBekle(istisna, "istisnalar[0].dayanak.dogrulama_tarihi: 2026-12-16 tohum görüntüsünden (2026-12-15) sonra");

    // görüntü günü geçer; canlı kaynaktan (mevzuat_gov) doğrulanan kayıt bu sınıra bağlı değildir
    const sinirda = fiksturKopyala();
    degistir(sinirda, A, (m) => m.replace("dogrulama_tarihi: 2026-12-01", "dogrulama_tarihi: 2026-12-15"));
    degistir(sinirda, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: 2026-12-16"));
    expect(derle(sinirda).status).toBe(0);
  });

  test("dogrulama_tarihi_gercek_takvim_gunu_olmali", () => {
    const kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: 2026-02-30"));
    hataBekle(kok, "2026-02-30 gerçek bir takvim günü değil");

    // artık yıl: 2024-02-29 geçer, 2026-02-29 geçmez
    const kok2 = fiksturKopyala();
    degistir(kok2, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: 2024-02-29"));
    expect(derle(kok2).status).toBe(0);
    const kok3 = fiksturKopyala();
    degistir(kok3, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: 2026-02-29"));
    hataBekle(kok3, "gerçek bir takvim günü değil");

    // taslakta bile yazılmış tarih gerçek olmalıdır
    const kok4 = fiksturKopyala();
    degistir(kok4, C, (m) => m.replace("dogrulama_tarihi: null", "dogrulama_tarihi: 2026-04-31"));
    hataBekle(kok4, "2026-04-31 gerçek bir takvim günü değil");
  });

  test("sema_ihlalleri_okunur_hatayla_bildirilir", () => {
    // bilinmeyen kural alanı
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("lisans_gerektirir: false", "lisans_gerektirir: false\nfazladan: 1"));
    hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "bilinmeyen alan: fazladan");

    // eksik zorunlu alan (null yazılması gerekir, atlanamaz)
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("celiski_notu: null\n", ""));
    hataBekle(kok, "must have required property 'celiski_notu'");

    // tetikte yanlış değer: yalnız asıl dalın hatası gösterilir (sekiz dalın hepsi değil)
    kok = fiksturKopyala();
    degistir(kok, A, (m) => m.replace("aktarim_dayanagi: standart_sozlesme", "aktarim_dayanagi: bilinmiyor"));
    const stderr = hataBekle(kok, "/tetik/tum/2/herhangi/0/aktarim_dayanagi");
    expect(stderr.split("\n").length).toBeLessThanOrEqual(5);

    // tetikte tür uyumsuzluğu: dizi alanında eşitlik yok, sayısal olmayan alanda >= yok, tetikte 'bilinmiyor' yok
    for (const [eski, yeni] of [
      ["- kisisel_veri: true", "- ticari_ileti: sms"],
      ["- kisisel_veri: true", '- { alan: kisisel_veri, ">=": 1 }'],
      ["- kisisel_veri: true", "- kisisel_veri: bilinmiyor"],
      ["- kisisel_veri: true", "- {}"],
      ["- kisisel_veri: true", "- { kisisel_veri: true, odeme_alma: true }"],
    ] as const) {
      kok = fiksturKopyala();
      degistir(kok, A, (m) => m.replace(eski, yeni));
      hataBekle(kok, "kvkk.test.aktarim_bildirimi.yaml", "şema:");
    }

    // veri_yeri_etkisi: belirlenemedi kuralda yazılamaz
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("veri_yeri_etkisi: serbest", "veri_yeri_etkisi: belirlenemedi"));
    hataBekle(kok, "/veri_yeri_etkisi");

    // alan kapalı kümeden olmalı
    kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("alan: kvkk", "alan: vergi"));
    hataBekle(kok, "/alan");
  });

  test("yaml_hatalari_ve_uzanti_bildirilir", () => {
    // tekrarlı anahtar
    let kok = fiksturKopyala();
    degistir(kok, B, (m) => m.replace("surum: 1", "surum: 1\nsurum: 2"));
    hataBekle(kok, "kvkk.test.yeterlilik_karari.yaml", "YAML okunamadı");

    // .yml sessizce atlanmaz
    kok = fiksturKopyala();
    renameSync(join(kok, B), join(kok, "kurallar", "kvkk", "kvkk.test.yeterlilik_karari.yml"));
    hataBekle(kok, "uzantı '.yaml' (küçük harf) olmalı");

    // birden çok hata birlikte listelenir
    kok = fiksturKopyala();
    rmSync(join(kok, A_INCELEME));
    degistir(kok, B, (m) => m.replace("dogrulama_tarihi: 2026-11-30", "dogrulama_tarihi: null"));
    const stderr = hataBekle(kok, "kurallar derlenemedi (2 hata)", "inceleme.md olmalı", "dogrulama_tarihi boş");
    expect(stderr).toContain("kvkk.test.aktarim_bildirimi.yaml");
  });

  // --- I-1: izin listesi (tanınmayan girdi sessizce yok sayılmaz) ----------------------------------------------------------

  /** `kok` altına dosya yazar (üst dizinleri oluşturur). */
  const dosyaYaz = (kok: string, goreli: string, metin = "x\n"): void => {
    mkdirSync(dirname(join(kok, goreli)), { recursive: true });
    writeFileSync(join(kok, goreli), metin, "utf-8");
  };
  const TANINMAYAN = "tanınmayan dosya/bağlantı: ";

  test("taninmayan_dosyalar_sessizce_yok_sayilmaz", () => {
    // Regresyon: bunların hepsi eskiden sessizce atlanıyor, kural kataloğa girmeden çıkış 0 dönüyordu.
    const kok = fiksturKopyala();
    dosyaYaz(kok, join("kurallar", "README.md"), "# kök not\n"); // izinli: kurallar/README.md
    expect(derle(kok).status).toBe(0);
    rmSync(ciktiYolu(kok)); // başarısız derlemenin çıktı yazmadığı aşağıda denetlenir

    const YABANCILAR = [
      "kvkk/kvkk.test.yeni.yaml.txt",
      "kvkk/kvkk.test.yeni.yaml.bak",
      "kvkk/kvkk.test.yeni.yaml~",
      "kvkk/kvkk.test.yeni.json",
      "kvkk/kvkk.test.yeni",
      "kvkk/.DS_Store",
      "kvkk/README.md", // yalnız kurallar/README.md izinli
      "NOTLAR.md",
      "kvkk/kvkk.test.yeni.inceleme.MD", // (Windows'ta büyük/küçük harf duyarsız dosya sisteminde mevcut bir notun adı kullanılamaz)
      "kvkk/kvkk.test.yeni.inceleme.md.bak",
      "kvkk/kvkk.test.yeni.inceleme.txt",
      "odeme/alt/kvkk.test.derin.json",
    ];
    // geçerli bir kural içeriği taşısalar bile (kural sanılıp düşmesinler)
    const gecerliKural = taslakKurali("kvkk.test.yeni");
    for (const yol of YABANCILAR) dosyaYaz(kok, join("kurallar", ...yol.split("/")), gecerliKural);
    const stderr = hataBekle(kok);
    for (const yol of YABANCILAR) expect(stderr, yol).toContain(`${TANINMAYAN}${yol}`);
    expect(hataSayisi(stderr)).toBe(YABANCILAR.length); // başka hata yok; fikstür kuralları etkilenmedi
    expect(stderr).not.toContain("uzantı '.yaml'");
  });

  test("yanlis_yazilmis_kural_uzantilari_hatadir", () => {
    const kok = fiksturKopyala();
    // her uzantı için ayrı kök ad (Windows'ta büyük/küçük harf duyarsız dosya sisteminde ".YAML" ile ".Yaml" aynı dosya olurdu)
    const UZANTILAR = [".YAML", ".Yaml", ".yAml", ".yml", ".YML", ".Yml"];
    UZANTILAR.forEach((uzanti, i) => dosyaYaz(kok, join("kurallar", "kvkk", `kvkk.test.u${i}${uzanti}`), taslakKurali(`kvkk.test.u${i}`)));
    const stderr = hataBekle(kok);
    UZANTILAR.forEach((uzanti, i) => expect(stderr).toContain(`kurallar/kvkk/kvkk.test.u${i}${uzanti}: uzantı '.yaml' (küçük harf) olmalı`));
    expect(hataSayisi(stderr)).toBe(UZANTILAR.length);
    expect(stderr).not.toContain(TANINMAYAN); // bunlar yanlış uzantı, tanınmayan değil
  });

  test("siniflandirma_dizininde_yalniz_uc_dosya_olabilir", () => {
    const kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    expect(derle(kok).status).toBe(0);
    rmSync(ciktiYolu(kok));
    const YABANCILAR = ["ekstra.yaml", "README.md", "sutunlar.yaml.bak", "paketler.yml", "diger.YAML", "alt/ic.yaml", "kvkk.test.yeni.yaml"];
    for (const yol of YABANCILAR) dosyaYaz(kok, join("kurallar", "siniflandirma", ...yol.split("/")), "sutunlar: []\n");
    const stderr = hataBekle(kok);
    for (const yol of ["ekstra.yaml", "README.md", "sutunlar.yaml.bak", "paketler.yml", "diger.YAML", "alt", "kvkk.test.yeni.yaml"]) {
      expect(stderr, yol).toContain(`${TANINMAYAN}siniflandirma/${yol}`);
    }
    expect(hataSayisi(stderr)).toBe(7);
    // bozuk bir yabancı YAML de yalnız "tanınmayan" der (okunmaz), sözdizimi hatası vermez
    expect(stderr).not.toContain("YAML okunamadı");
  });

  test("dizin_baglantisi_ve_junction_sessizce_atlanmaz", () => {
    // Windows'ta `junction` ayrıcalık gerektirmez; Linux'ta aynı çağrı sıradan sembolik bağlantı yapar.
    const disKok = geciciDizin();
    const hedef = join(disKok, "hedef"); // içinde geçerli bir kural olan DIŞ dizin
    dosyaYaz(hedef, "kvkk.test.hayalet.yaml", taslakKurali("kvkk.test.hayalet"));

    let kok = fiksturKopyala();
    symlinkSync(hedef, join(kok, "kurallar", "kvkk_bag"), "junction");
    let stderr = hataBekle(kok, `${TANINMAYAN}kvkk_bag`);
    expect(hataSayisi(stderr)).toBe(1);
    expect(stderr).not.toContain("hayalet"); // bağlantı İZLENMEZ: hedefteki kural okunmaz

    // alan dizininin içinde bağlantı
    kok = fiksturKopyala();
    symlinkSync(hedef, join(kok, "kurallar", "kvkk", "alt_bag"), "junction");
    hataBekle(kok, `${TANINMAYAN}kvkk/alt_bag`);

    // siniflandirma/ içinde bağlantı
    kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    symlinkSync(hedef, join(kok, "kurallar", "siniflandirma", "bag"), "junction");
    stderr = hataBekle(kok, `${TANINMAYAN}siniflandirma/bag`);
    expect(hataSayisi(stderr)).toBe(1);

    // siniflandirma/ dizininin kendisi bağlantı: içi OKUNMAZ (hedefteki sözlükler bozuk olsa bile yalnız bağlantı hatası: tek hata, "YAML okunamadı" yok)
    kok = fiksturKopyala();
    const sozlukler = join(disKok, "sozlukler");
    dosyaYaz(sozlukler, "sutunlar.yaml", "sutunlar: [\n");
    dosyaYaz(sozlukler, "paketler.yaml", "paketler: [\n");
    symlinkSync(sozlukler, join(kok, "kurallar", "siniflandirma"), "junction");
    stderr = hataBekle(kok, `${TANINMAYAN}siniflandirma`);
    expect(hataSayisi(stderr)).toBe(1);
    expect(stderr).not.toContain("YAML okunamadı");

    // inceleme notu dizini göstermesin: bağlantı not yerine geçmez
    kok = fiksturKopyala();
    rmSync(join(kok, A_INCELEME));
    symlinkSync(hedef, join(kok, A_INCELEME), "junction");
    hataBekle(kok, `${TANINMAYAN}kvkk/kvkk.test.aktarim_bildirimi.inceleme.md`, "kvkk.test.aktarim_bildirimi.inceleme.md olmalı");
  });

  test("dosya_sembolik_baglantisi_sessizce_izlenmez", (ctx) => {
    const disKok = geciciDizin();
    const kok = fiksturKopyala();
    const dis = join(disKok, "dis.yaml");
    writeFileSync(dis, taslakKurali("kvkk.test.dis"), "utf-8");
    try {
      symlinkSync(dis, join(kok, "kurallar", "kvkk", "kvkk.test.dis.yaml"), "file");
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "EPERM" || (hata as NodeJS.ErrnoException).code === "EACCES") return ctx.skip("dosya sembolik bağlantısı için ayrıcalık yok");
      throw hata;
    }
    // geçerli bir kuralı gösteren bağlantı: kural olarak okunmaz, bağlantı olarak bildirilir
    let stderr = hataBekle(kok, `${TANINMAYAN}kvkk/kvkk.test.dis.yaml`);
    expect(hataSayisi(stderr)).toBe(1);
    expect(stderr).not.toContain("kvkk.test.dis\"");

    // kırık bağlantı da bildirilir
    const kok2 = fiksturKopyala();
    symlinkSync(join(disKok, "yok.yaml"), join(kok2, "kurallar", "kvkk", "kvkk.test.kirik.yaml"), "file");
    stderr = hataBekle(kok2, `${TANINMAYAN}kvkk/kvkk.test.kirik.yaml`);
    expect(hataSayisi(stderr)).toBe(1);
  });

  test("dongusel_takma_ad_yigin_izi_yazmadan_hata_verir", () => {
    // Bir takma ad (alias) kendi kabını gösterirse Ajv özyinelemesi yığını taşırırdı (ham RangeError izi); şimdi tek satırlık hata.
    const kok = fiksturKopyala();
    degistir(kok, C, (m) => m.replace(/tetik:\n(  .*\n)+yukumluluk:/, "tetik: &a\n  tum: [*a]\nyukumluluk:"));
    const stderr = hataBekle(kok, "odeme.test.esik_buyuk_isletme.yaml", "şema: belge doğrulanamadı", "döngüsel");
    expect(hataSayisi(stderr)).toBe(1);
    expect(stderr).not.toMatch(/RangeError|Maximum call stack|^\s+at /m);

    // --ozet de aynı: yığın izi yok, çıkış 1
    const ozet = calistir("--ozet", join(kok, C));
    expect(ozet.status).toBe(1);
    expect(ozet.stdout).toBe("");
    expect(ozet.stderr).toContain("döngüsel");
    expect(ozet.stderr).not.toMatch(/RangeError|Maximum call stack|^\s+at /m);

    // sınıflandırma sözlüğünde döngüsel takma ad şemaya takılır (yığın izi yok)
    const kok2 = fiksturKopyala();
    siniflandirmaYaz(kok2, "sutunlar: &a [*a]\n");
    const stderr2 = hataBekle(kok2, "sutunlar.yaml");
    expect(stderr2).not.toMatch(/RangeError|Maximum call stack|^\s+at /m);
  });

  test("siniflandirma_dizini_kural_sayilmaz", () => {
    const kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    writeFileSync(join(kok, "kurallar", "README.md"), "# not\n", "utf-8");
    expect(derle(kok).status).toBe(0);
    expect(ciktiOku(kok).kurallar.map((k: Json) => k.kimlik)).toEqual(KIMLIKLER);
  });

  test("siniflandirma_gomulur_dogrulanir_ve_surume_girer", () => {
    // dizin yoksa alan yazılmaz
    let kok = fiksturKopyala();
    expect(derle(kok).status).toBe(0);
    const bos = ciktiOku(kok);
    expect(bos).not.toHaveProperty("siniflandirma");

    // dizin varsa üç dosya birleştirilip gömülür; sürüm değişir; kurallar etkilenmez; Katalog okumayı bozmaz; --kontrol güncel
    kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    expect(derle(kok).status).toBe(0);
    const katalog = ciktiOku(kok);
    expect(katalog.siniflandirma).toEqual({
      sutunlar: [
        { desen: "(^|_)tckn(_|$)", sinif: "kimlik", ozel_nitelikli: false, guven: "yuksek" },
        { desen: "(^|_)saglik(_|$)", sinif: "saglik", ozel_nitelikli: true, guven: "orta" },
      ],
      paketler: [
        { ad: "stripe", hizmet: "odeme", yurt_disi: true },
        { ad: "@sentry/*", hizmet: "hata_izleme", yurt_disi: true },
      ],
      arama_ipuclari: [
        { konu: "kisisel_veri", ifade: "Kişisel Verilerin Korunması Kanunu" },
        { konu: "ticari_ileti", ifade: "Ticari İletişim ve Ticari Elektronik İletiler", tur: "Yönetmelik" },
      ],
    });
    expect(katalog.kurallar.map((k: Json) => k.kimlik)).toEqual(KIMLIKLER);
    expect(katalog.katalog_surumu).not.toBe(bos.katalog_surumu);
    expect(Katalog.safeParse(katalog).success).toBe(true);
    expect(derle(kok, "--kontrol").status).toBe(0);
    // sözlüklerden biri değişince sürüm de, --kontrol de değişir
    degistir(kok, PAKETLER, (m) => m.replace("yurt_disi: true }\n  - { ad: \"@sentry", "yurt_disi: false }\n  - { ad: \"@sentry"));
    expect(derle(kok, "--kontrol").status).toBe(1);
    expect(derle(kok).status).toBe(0);
    expect(ciktiOku(kok).katalog_surumu).not.toBe(katalog.katalog_surumu);
    // dosya yerleşiminden bağımsız: aynı içerik başka kökte aynı sürümü verir
    const ikinci = fiksturKopyala();
    siniflandirmaYaz(ikinci);
    degistir(ikinci, PAKETLER, (m) => m.replace("yurt_disi: true }\n  - { ad: \"@sentry", "yurt_disi: false }\n  - { ad: \"@sentry"));
    expect(derle(ikinci).status).toBe(0);
    expect(ciktiOku(ikinci).katalog_surumu).toBe(ciktiOku(kok).katalog_surumu);

    // hatalar: hiçbir çıktı yazılmaz, mesaj dosyayı ve kaydı gösterir; her çağrı (alt süreç) birden çok hatayı birlikte sınar
    const hatali = (sutunlar: string, paketler: string, ...beklenen: string[]): string => {
      const k = fiksturKopyala();
      siniflandirmaYaz(k, sutunlar, paketler);
      return hataBekle(k, ...beklenen);
    };
    const girdi = (desen: string, ek = "sinif: kimlik, ozel_nitelikli: false, guven: yuksek"): string => `  - { desen: '${desen}', ${ek} }\n`;

    // anlamsal denetimler (şemanın ifade edemedikleri)
    const anlamsal = hatali(
      "sutunlar:\n" +
        girdi("(") +
        girdi("(^|_)TCKN(_|$)") +
        girdi("(^|_)kimlik_ç(_|$)") +
        girdi("(^|_)(a+)+(_|$)") +
        girdi("(^|_)(a|b){2,}x") +
        girdi("x*") +
        girdi("id") +
        girdi("(^|_)(fiyat|tckn)(_|$)") +
        girdi("(^|_)tckn(_|$)") +
        girdi("(^|_)tckn(_|$)", "sinif: kimlik, ozel_nitelikli: false, guven: orta"),
      PAKETLER_YAML + '  - { ad: "a_b", hizmet: odeme, yurt_disi: true }\n  - { ad: "a-b", hizmet: odeme, yurt_disi: true }\n  - { ad: "stripe", hizmet: odeme, yurt_disi: true }\n',
      "sutunlar.yaml: sutunlar[0]: desen derlenemedi",
      "sutunlar[1]: desen büyük harf içeriyor",
      "sutunlar[2]: desen ASCII dışı karakter içeriyor",
      "sutunlar[3]: gruba sınırsız tekrar uygulanamaz",
      "sutunlar[4]: gruba sınırsız tekrar uygulanamaz",
      "sutunlar[5]: desen boş ada uyuyor",
      "sutunlar[6]: desen kişisel olmayan 'id' adına uyuyor",
      "sutunlar[7]: desen kişisel olmayan 'fiyat' adına uyuyor",
      "sutunlar[9]: desen sutunlar[8] ile aynı",
      'paketler.yaml: paketler[3]: ad "a-b" paketler[2] ile aynı (`_` `-` sayılır)',
      'paketler[4]: ad "stripe" paketler[0] ile aynı',
    );
    expect(anlamsal).not.toContain("sutunlar[8]:"); // ilk kayıt hatasız

    // şema denetimleri: iki dosyadan da hata gelir ve ilgili dosyaya yazılır; şema hatası varsa anlamsal denetime geçilmez
    const sema = hatali(
      "sutunlar:\n" + girdi("(^|_)a(_|$)", "sinif: din, ozel_nitelikli: false, guven: yuksek") + girdi("(^|_)b(_|$)", "sinif: kimlik, ozel_nitelikli: false, guven: dusuk") + girdi("(", "sinif: kimlik, ozel_nitelikli: false, guven: orta, ornek: x"),
      'paketler:\n  - { ad: "Stripe", hizmet: odeme, yurt_disi: true }\n  - { ad: "iyzipay", hizmet: mesajlasma, yurt_disi: false }\n  - { ad: "@sentry/*/node", hizmet: odeme, yurt_disi: true }\n  - { ad: "x", hizmet: odeme }\n',
      "kurallar derlenemedi",
      "sutunlar.yaml: şema: /sutunlar/0/sinif",
      "sutunlar.yaml: şema: /sutunlar/1/guven",
      "sutunlar.yaml: şema: /sutunlar/2: bilinmeyen alan: ornek",
      "paketler.yaml: şema: /paketler/0/ad",
      "paketler.yaml: şema: /paketler/1/hizmet",
      "paketler.yaml: şema: /paketler/2/ad",
      "paketler.yaml: şema: /paketler/3",
    );
    expect(sema).not.toContain("derlenemedi: ("); // şema hatalıyken desen denetimi çalışmadı

    // dosya düzeyi: yanlış anahtar, bozuk YAML, kök nesne değil, dosya yok
    hatali("paketler: []\n", "paketler: [\n", "sutunlar.yaml: bilinmeyen anahtar: paketler", "sutunlar.yaml: 'sutunlar' anahtarı yok", "paketler.yaml: YAML okunamadı");
    hatali("- a\n", "{}\n", "sutunlar.yaml: kök bir nesne olmalı", "paketler.yaml: 'paketler' anahtarı yok");
    kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    rmSync(join(kok, PAKETLER));
    hataBekle(kok, "paketler.yaml: dosya yok");
    // üç dosya birlikte olmalı: arama ipuçları dosyası eksikse (sözlükler tamam olsa da) derleme durur
    kok = fiksturKopyala();
    siniflandirmaYaz(kok);
    rmSync(join(kok, ARAMA_IPUCLARI));
    hataBekle(kok, "arama-ipuclari.yaml: dosya yok", "sutunlar.yaml ve paketler.yaml ve arama-ipuclari.yaml birlikte olmalı");
  });

  test("arama_ipuclari_denetimleri", () => {
    // `siniflandirmaYaz` yalnız üçüncü dosyayı değiştirir; her çağrı birden çok hatayı birlikte sınar, hiçbir çıktı yazılmaz
    const hatali = (arama: string, ...beklenen: string[]): string => {
      const k = fiksturKopyala();
      siniflandirmaYaz(k, SUTUNLAR_YAML, PAKETLER_YAML, arama);
      return hataBekle(k, ...beklenen);
    };
    const satir = (konu: string, ifade: string, ek = ""): string => `  - { konu: ${konu}, ifade: ${JSON.stringify(ifade)}${ek} }\n`;

    // şema: kapalı konu sözlüğü, ifade uzunluğu, tur, bilinmeyen alan; şema hatası varsa anlamsal denetime geçilmez
    const sema = hatali(
      "arama_ipuclari:\n" +
        satir("bilinmeyen_konu", "Kişisel Verilerin Korunması Kanunu") +
        satir("kisisel_veri", "k") +
        satir("log_tutma", "x".repeat(251)) +
        satir("odeme_alma", "Ödeme Hizmetleri", ", tur: ''") +
        satir("ticari_ileti", "Ticari", ", ornek: 1") +
        satir("sektor", "Sektör"),
      "arama-ipuclari.yaml: şema: /arama_ipuclari/0/konu",
      "arama-ipuclari.yaml: şema: /arama_ipuclari/1/ifade",
      "arama-ipuclari.yaml: şema: /arama_ipuclari/2/ifade",
      "arama-ipuclari.yaml: şema: /arama_ipuclari/3/tur",
      "arama-ipuclari.yaml: şema: /arama_ipuclari/4: bilinmeyen alan: ornek",
    );
    expect(sema).not.toContain("arama_ipuclari[5]");

    // anlamsal: tekrarlı konu; yalnız boşluktan ya da boşlukla çevrili tek karakterden oluşan ifade; boşluk-yalnız tür
    hatali(
      "arama_ipuclari:\n" +
        satir("kisisel_veri", "Kişisel Verilerin Korunması Kanunu") +
        satir("kisisel_veri", "Başka ifade") +
        satir("log_tutma", "  a  ") +
        satir("odeme_alma", "   ") +
        satir("ticari_ileti", "Ticari İletişim", ", tur: ' '"),
      "arama_ipuclari[1]: konu \"kisisel_veri\" arama_ipuclari[0] ile aynı (konu tekil olmalı)",
      "arama_ipuclari[2]: ifade kırpıldıktan sonra en az 2 karakter olmalı",
      "arama_ipuclari[3]: ifade kırpıldıktan sonra en az 2 karakter olmalı",
      "arama_ipuclari[4]: tur boş olamaz",
    );

    // dosya düzeyi: yanlış anahtar, anahtar yok, kök nesne değil, bozuk YAML
    hatali("sutunlar: []\n", "arama-ipuclari.yaml: bilinmeyen anahtar: sutunlar", "arama-ipuclari.yaml: 'arama_ipuclari' anahtarı yok");
    hatali("- a\n", "arama-ipuclari.yaml: kök bir nesne olmalı");
    hatali("arama_ipuclari: [\n", "arama-ipuclari.yaml: YAML okunamadı");

    // boş liste geçerlidir (hiçbir konu için işaretçi aranmaz) ve gömülür
    const kok = fiksturKopyala();
    siniflandirmaYaz(kok, SUTUNLAR_YAML, PAKETLER_YAML, "arama_ipuclari: []\n");
    expect(derle(kok).status).toBe(0);
    expect(ciktiOku(kok).siniflandirma.arama_ipuclari).toEqual([]);
  });

  test("bos_katalog_derlenir_ve_kok_yoksa_hata_verir", () => {
    const kok = geciciDizin();
    mkdirSync(join(kok, "kurallar"));
    writeFileSync(join(kok, "kurallar", "README.md"), "# boş\n", "utf-8");
    expect(derle(kok).status).toBe(0);
    const katalog = ciktiOku(kok);
    expect(katalog.kurallar).toEqual([]);
    expect(Katalog.safeParse(katalog).success).toBe(true);

    const yok = derle(join(geciciDizin(), "yok-dizin"));
    expect(yok.status).toBe(1);
    expect(yok.stderr).toContain("kurallar dizini yok");

    const secenek = calistir("--bilinmeyen");
    expect(secenek.status).toBe(1);
    expect(secenek.stderr).toContain("bilinmeyen seçenek");
    const eksik = calistir("--kok");
    expect(eksik.status).toBe(1);
    expect(eksik.stderr).toContain("için değer gerekli");
  });

  test("kontrol_guncel_degilse_ve_dosya_yoksa_1_doner", () => {
    const kok = fiksturKopyala();
    // dosya yok
    const yok = derle(kok, "--kontrol");
    expect(yok.status).toBe(1);
    expect(yok.stderr).toContain("güncel değil");
    expect(yok.stderr).toContain("dosya yok");

    // üret → güncel
    expect(derle(kok).status).toBe(0);
    const guncel = derle(kok, "--kontrol");
    expect(guncel.status).toBe(0);
    expect(guncel.stdout).toContain("güncel");
    expect(guncel.stderr).toBe("");

    // CRLF'e çevrilmiş dosya (autocrlf) hâlâ güncel sayılır
    writeFileSync(ciktiYolu(kok), oku(ciktiYolu(kok)).replace(/\n/g, "\r\n"), "utf-8");
    expect(derle(kok, "--kontrol").status).toBe(0);

    // bozulmuş dosya ve değişmiş kural
    writeFileSync(ciktiYolu(kok), oku(ciktiYolu(kok)).replace('"surum": 1', '"surum": 7'), "utf-8");
    const eski = derle(kok, "--kontrol");
    expect(eski.status).toBe(1);
    expect(eski.stderr).toContain("güncel değil");
    expect(eski.stderr).toContain("ilk fark");

    expect(derle(kok).status).toBe(0);
    degistir(kok, B, (m) => m.replace("surum: 1", "surum: 3"));
    expect(derle(kok, "--kontrol").status).toBe(1);

    // --kontrol hatalı kuralda da 1 döner ve dosyayı değiştirmez
    degistir(kok, B, (m) => m.replace("alan: kvkk", "alan: vergi"));
    const onceki = oku(ciktiYolu(kok));
    const hatali = derle(kok, "--kontrol");
    expect(hatali.status).toBe(1);
    expect(hatali.stderr).toContain("kurallar derlenemedi");
    expect(oku(ciktiYolu(kok))).toBe(onceki);
  });

  test("gercek_katalog_guncel_ve_test_kurali_icermez", () => {
    // CI ile aynı denetim: depodaki `kurallar/` ↔ gateway/src/uretilen/kurallar.json
    const kontrol = calistir("--kontrol");
    expect(kontrol.stderr).toBe("");
    expect(kontrol.status).toBe(0);
    expect(kontrol.stdout).toContain("güncel");

    const katalog = JSON.parse(readFileSync(join(DEPO_KOKU, "gateway", "src", "uretilen", "kurallar.json"), "utf-8"));
    expect(Katalog.safeParse(katalog).success).toBe(true);
    // Sınıflandırma sözlükleri (sema_tara) gömülüdür
    expect(katalog.siniflandirma.sutunlar.length).toBeGreaterThanOrEqual(40);
    expect(katalog.siniflandirma.paketler.length).toBeGreaterThanOrEqual(40);
    // Test kuralları yalnız fikstürlerdedir; gerçek katalog onlardan hiçbirini taşımaz.
    for (const kural of katalog.kurallar) {
      expect(KIMLIKLER).not.toContain(kural.kimlik);
      expect(kural.baslik).not.toMatch(/^\[TEST\]/);
    }
  });

  test("fiksturler_gercek_kurallar_dizininde_degil", () => {
    expect(existsSync(join(DEPO_KOKU, "kurallar", "kvkk", "kvkk.test.aktarim_bildirimi.yaml"))).toBe(false);
    expect(existsSync(join(FIKSTUR_KOKU, "kurallar"))).toBe(true);
  });
});

// Saklama sözlüğü (uyum ikinci tur tasarımı §4): `kurallar/saklama/kayitlar.yaml` → `saklama_sozlugu`. Kayıt türünü kurala bağlar; süre ve hüküm yazmaz. Yanıtı `saklama.test.ts` sınar.
describe("saklama sözlüğü", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  const YOL = "kurallar/saklama/kayitlar.yaml";
  const SURELI = "kvkk.test.sureli";
  const TASLAK = "odeme.test.esik_buyuk_isletme"; // C: fikstürdeki taslak kural
  /** Süre parametreli, dönebilir kural; metni 99999 numaralı (uydurma) yönetmeliği anar. */
  const SURELI_KURAL = taslakKurali(SURELI)
    .replace("yukumluluk: TEST yükümlülüğü.", "yukumluluk: TEST kaydı saklanır (tr://yonetmelik/99999/m1).")
    .replace(
      "parametreler: []",
      "parametreler:\n  - { ad: en_az_sure, deger: 10, birim: yil, olcum_baslangici: test_tarihi }\n  - { ad: bildirim, deger: 5, birim: is_gunu, olcum_baslangici: null }\n  - { ad: gunluk, deger: 90, birim: gun, olcum_baslangici: null }\n  - { ad: sifir, deger: 0, birim: yil, olcum_baslangici: null }\n  - { ad: yazili, deger: on, birim: yil, olcum_baslangici: null }",
    )
    .replace("metin_sha256: null", `metin_sha256: ${"a".repeat(64)}`)
    .replace("dogrulama_tarihi: null", "dogrulama_tarihi: 2026-12-01")
    .replace("dogrulama_kaynagi: null", "dogrulama_kaynagi: arsiv_tohum")
    .replace("durum: taslak", "durum: kaynak_dogrulandi");
  const DAYANAK = "tr://kanun/6698/m9"; // `taslakKurali`nın dayanağı
  const PRM: Json = { ad: "en_az_sure", rol: "en_az", dayanaklar: [DAYANAK] };
  const BAG: Json = { kimlik: SURELI, parametreler: [PRM], adresler: ["tr://yonetmelik/99999/m1"] };
  const KAYIT: Json = { kayit: "test_kaydi", ad: "TEST kaydı", kurallar: [BAG] };
  const KURALSIZ: Json = { ad: "TEST kuralsız kaydı", adres: null };

  /** Sözlüklü kök: JSON, YAML'ın alt kümesidir. */
  const kokKur = (sozluk: Json = {}): string => {
    const kok = fiksturKopyala();
    kuralYaz(kok, SURELI, SURELI_KURAL);
    mkdirSync(join(kok, "kurallar", "saklama"));
    writeFileSync(join(kok, YOL), JSON.stringify({ kayitlar: [KAYIT], kuralsiz: [KURALSIZ], ...sozluk }), "utf-8");
    return kok;
  };
  const kayitli = (ek: Json): string => kokKur({ kayitlar: [{ ...KAYIT, ...ek }] });
  const bagli = (ek: Json): string => kayitli({ kurallar: [{ ...BAG, ...ek }] });
  /** Tek hata, sözlüğün dosya adıyla ve verilen parçalarla. */
  const tekHata = (kok: string, ...parcalar: string[]): void => {
    expect(hataSayisi(hataBekle(kok, `${YOL}: `, ...parcalar))).toBe(1);
  };

  test("saklama_sozlugu_gomulur: dizin yoksa alan yazılmaz; kurallar etkilenmez, katalog okunur kalır", () => {
    const sozluksuz = fiksturKopyala();
    kuralYaz(sozluksuz, SURELI, SURELI_KURAL);
    expect(derle(sozluksuz)).toMatchObject({ status: 0, stderr: "" });
    expect(ciktiOku(sozluksuz)).not.toHaveProperty("saklama_sozlugu");

    const kok = kokKur();
    expect(derle(kok)).toMatchObject({ status: 0, stderr: "" });
    const katalog = ciktiOku(kok);
    expect(katalog.saklama_sozlugu).toEqual({ kayitlar: [KAYIT], kuralsiz: [KURALSIZ] });
    expect(katalog.kurallar).toEqual(ciktiOku(sozluksuz).kurallar); // sözlük dosyası kural sayılmaz
    expect(Katalog.safeParse(katalog).success).toBe(true);
    expect(derle(kok, "--kontrol").status).toBe(0);
  });

  test("sozluk_degisince_katalog_surumu_degisir", () => {
    const surum = (kok: string): string => {
      expect(derle(kok)).toMatchObject({ status: 0, stderr: "" });
      return ciktiOku(kok).katalog_surumu;
    };
    const sozluksuz = fiksturKopyala();
    kuralYaz(sozluksuz, SURELI, SURELI_KURAL);
    const surumler = [sozluksuz, kokKur(), bagli({ parametreler: [{ ...PRM, rol: "en_cok" }] }), kokKur({ kuralsiz: [] })].map(surum);
    expect(new Set(surumler).size).toBe(4);
  });

  test("ret_1_olmayan_kural", () => {
    tekHata(bagli({ kimlik: "kvkk.test.yok" }), "test_kaydi", "kvkk.test.yok", "katalogda yok");
  });

  test("ret_2_taslak_kural: taslağın süresi yanıta giremez", () => {
    tekHata(kayitli({ suresiz: "yok", kurallar: [{ kimlik: TASLAK, parametreler: [], adresler: [] }] }), "test_kaydi", TASLAK, "taslak");
  });

  test("ret_3_olmayan_parametre", () => {
    tekHata(bagli({ parametreler: [{ ...PRM, ad: "yok_sure" }] }), "test_kaydi", SURELI, "yok_sure");
  });

  test("ret_4_birimi_yil_ya_da_ay_olmayan_parametre: gün nedeniyle reddedilir; değeri artı bir sayı olmayan da süre değildir", () => {
    tekHata(bagli({ parametreler: [{ ...PRM, ad: "bildirim" }] }), "bildirim", "is_gunu", "yil ya da ay");
    tekHata(bagli({ parametreler: [{ ...PRM, ad: "gunluk" }] }), "gunluk", "gün birimiyle bağlanamaz", "çelişkisi görülmez");
    tekHata(bagli({ parametreler: [{ ...PRM, ad: "yazili" }] }), "yazili", '"on"', "sayı");
    tekHata(bagli({ parametreler: [{ ...PRM, ad: "sifir" }] }), "sifir", "sıfırdan büyük", "bulunan: 0");
  });

  test("ret_8_kuralin_tasimadigi_dayanak: parametrenin her dayanağı denetlenir", () => {
    tekHata(bagli({ parametreler: [{ ...PRM, dayanaklar: [DAYANAK, "tr://kanun/6698/m18"] }] }), "test_kaydi", SURELI, "en_az_sure", "tr://kanun/6698/m18", "dayanakları arasında yok");
    tekHata(bagli({ parametreler: [{ ...PRM, dayanaklar: [`${DAYANAK}/f1`] }] }), `${DAYANAK}/f1`); // aynı maddenin başka fıkrası aynı dayanak değildir
    tekHata(bagli({ parametreler: [{ ...PRM, dayanaklar: [] }] }), "şema: /kayitlar/0/kurallar/0/parametreler/0/dayanaklar");
  });

  test("ret_9_yaniltan_sozluk: kaydı olmayan sözlük, adressiz metinde, süresi varken yok", () => {
    tekHata(kokKur({ kayitlar: [] }), "şema: /kayitlar");
    const parametresiz = { ...BAG, parametreler: [] };
    const adressiz = { ...parametresiz, adresler: [] };
    tekHata(kayitli({ suresiz: "metinde", kanun_suresi_de_isler: false, kurallar: [adressiz] }), "test_kaydi", "en az bir adres");
    expect(derle(kayitli({ suresiz: "metinde", kanun_suresi_de_isler: false, kurallar: [adressiz, { ...parametresiz, kimlik: "kvkk.test.yeterlilik_karari", adresler: ["tr://kanun/6698/m7"] }] }))).toMatchObject({ status: 0, stderr: "" }); // satırda bir adres yeter
    tekHata(kayitli({ suresiz: "yok", kurallar: [parametresiz] }), "test_kaydi", SURELI, "en_az_sure, gunluk, sifir, yazili"); // hepsi adıyla; iş günü saklama birimi değildir
    expect(derle(kayitli({ suresiz: "yok", kurallar: [{ ...adressiz, kimlik: "kvkk.test.yeterlilik_karari" }] }))).toMatchObject({ status: 0, stderr: "" });
  });

  test("sabitler_tek_yerde: birim listesi sözleşmedekiyle aynıdır, sözlük dizinleri depodadır", () => {
    expect([...SAKLAMA_BIRIMLERI]).toEqual([...SOZLESME_BIRIMLERI]);
    for (const dizin of SOZLUK_DIZINLERI) expect(existsSync(join(DEPO_KOKU, "kurallar", dizin)), dizin).toBe(true);
    for (const betik of ["kurallar.mjs", "kural-dogrula.mjs"]) expect(readFileSync(join(DEPO_KOKU, "gateway", "scripts", betik), "utf-8"), betik).toMatch(/import \{[^}]*\bSOZLUK_DIZINLERI\b[^}]*\} from "\.\/kurallar-ajv\.mjs"/);
  });

  test("ret_5_adda_rakam: kanun numarası da yazılamaz; kuralsız kaydın adında ve bağın kapsamında da aranır", () => {
    expect(derle(bagli({ kapsam: "TEST belgesi" }))).toMatchObject({ status: 0, stderr: "" });
    tekHata(bagli({ kapsam: "10 yıllık TEST belgesi" }), "test_kaydi", SURELI, "10");
    tekHata(kayitli({ ad: "TEST kaydı (6563)" }), "test_kaydi", "6563");
    tekHata(kokKur({ kuralsiz: [{ ...KURALSIZ, ad: "10 yıllık TEST kaydı" }] }), "kuralsiz[0]", "10");
    tekHata(kayitli({ ad: "TEST kaydı ²" }), "test_kaydi", "²"); // rakam yalnız 0–9 değildir
  });

  test("ret_6_yukumluluk_metninde_gecmeyen_yonetmelik: numara bütün olarak aranır; kanun adresi serbesttir", () => {
    tekHata(bagli({ adresler: ["tr://yonetmelik/88888/m1"] }), "test_kaydi", "tr://yonetmelik/88888/m1", SURELI);
    tekHata(bagli({ adresler: ["tr://yonetmelik/9999/m1"] }), "tr://yonetmelik/9999/m1"); // 99999'un parçası 9999 değildir
    tekHata(bagli({ adresler: ["tr://teblig/88888/m1"] }), "tr://teblig/88888/m1"); // öbür alt düzenlemeler de
    expect(derle(bagli({ adresler: ["tr://kanun/6698/m7", "tr://yonetmelik/99999"] }))).toMatchObject({ status: 0, stderr: "" });
  });

  test("ret_7_tekrarli_kayit: aynı kayıtta aynı kural ve aynı parametre de yinelenemez", () => {
    tekHata(kokKur({ kayitlar: [KAYIT, { ...KAYIT, ad: "TEST öbür kaydı" }] }), "kayitlar[1]", "test_kaydi", "kayitlar[0]");
    tekHata(kayitli({ kurallar: [BAG, { ...BAG, parametreler: [] }] }), "test_kaydi", SURELI, "bir kez");
    tekHata(bagli({ parametreler: [PRM, { ...PRM, rol: "en_cok" }] }), "en_az_sure", "bir kez");
    expect(derle(kokKur({ kayitlar: [KAYIT, { ...KAYIT, kayit: "test_oburu" }] }))).toMatchObject({ status: 0, stderr: "" }); // bir kural iki kayda bakabilir
  });

  test("suresiz_yalniz_ve_hep_parametresiz_satirda_yazilir: süresi olmayan kayıt nedenini söyler, süresi olan söyleyemez", () => {
    const parametresiz = { ...BAG, parametreler: [] };
    for (const ek of [{ suresiz: "metinde", kanun_suresi_de_isler: true }, { suresiz: "metinde", kanun_suresi_de_isler: false }, { suresiz: "yok" }]) {
      const suresizKural = { ...parametresiz, kimlik: ek.suresiz === "yok" ? "kvkk.test.yeterlilik_karari" : SURELI, adresler: ["tr://kanun/6698/m7"] }; // «yok» diyen satırın kuralında süre olamaz (ret_9)
      expect(derle(kayitli({ ...ek, kurallar: [suresizKural] }))).toMatchObject({ status: 0, stderr: "" });
      tekHata(kayitli(ek), "şema: /kayitlar/0/suresiz");
      tekHata(kayitli({ ...ek, kurallar: [{ ...parametresiz, kimlik: "kvkk.test.yeterlilik_karari" }, BAG] }), "şema: /kayitlar/0/suresiz"); // tek kuralın süresi yeter
    }
    // «metinde»nin iki açıklaması vardır: hangisinin yazılacağı söylenmeden derlenmez, başka satırda söylenemez
    tekHata(kayitli({ suresiz: "metinde", kurallar: [parametresiz] }), "şema: /kayitlar/0: ", "kanun_suresi_de_isler");
    tekHata(kayitli({ suresiz: "yok", kanun_suresi_de_isler: true, kurallar: [parametresiz] }), "şema: /kayitlar/0/kanun_suresi_de_isler");
    tekHata(kayitli({ kurallar: [parametresiz] }), "şema: /kayitlar/0: ", "suresiz");
    tekHata(kayitli({ suresiz: "bilinmiyor", kurallar: [parametresiz] }), "şema: /kayitlar/0/suresiz");
  });

  test("saklama_dizininde_yalniz_kayitlar_yaml; bozuk dosya ve şema hatası dosya adıyla söylenir", () => {
    const yabanci = kokKur();
    writeFileSync(join(yabanci, "kurallar", "saklama", "kvkk.test.yeni.yaml"), "x: 1\n", "utf-8"); // kural sanılmaz
    expect(hataSayisi(hataBekle(yabanci, "tanınmayan dosya/bağlantı: saklama/kvkk.test.yeni.yaml"))).toBe(1);

    const bos = kokKur();
    rmSync(join(bos, YOL));
    tekHata(bos, "dosya yok");

    const fazla = kokKur({ sureler: [] });
    tekHata(fazla, "bilinmeyen anahtar: sureler (yalnız 'kayitlar', 'kuralsiz' olabilir)");
    tekHata(kokKur({ kuralsiz: undefined }), "'kuralsiz' anahtarı yok");
    tekHata(kayitli({ sure: 10 }), "şema: /kayitlar/0: bilinmeyen alan: sure"); // süre için yer yoktur
    tekHata(bagli({ parametreler: [{ ...PRM, rol: "tam" }] }), "şema: /kayitlar/0/kurallar/0/parametreler/0/rol");
  });
});

// --- profil şeması: Ajv ↔ zod ----------------------------------------------------------------------------------------

describe("proje profili şeması", () => {
  // Her örnek iki doğrulayıcıdan da geçirilir; sonuçlar birbirine ve beklenene eşit olmalıdır (ayrıntılı eşdeğerlik: esdegerlik.test.ts).
  const ORNEKLER: Array<[string, unknown, boolean]> = [
    ["bos_profil", {}, true],
    ["tek_alan", { kisisel_veri: true }, true],
    ["tam_profil", {
      sektor: "saglik",
      kisisel_veri: true,
      veri_isleme_rolu: "her_ikisi",
      ozel_nitelikli_veri: true,
      cocuk_kullanici: false,
      kullanici_ulkeleri: ["TR", "DE"],
      sunucu_ulkeleri: ["US"],
      yurt_disi_aktarim: true,
      aktarim_dayanagi: "standart_sozlesme",
      odeme_alma: false,
      elektronik_ticaret: true,
      ticari_ileti: ["sms", "eposta", "arama", "push", "mesajlasma_uygulamasi"],
      calisan_sayisi: 0,
      yillik_bilanco_tl: 1250000.5,
      kamu_kurumu_musterisi: false,
      log_tutma: true,
      b2c_satis: true,
      aracilik_hizmeti: false,
      internet_hizmet_rolleri: ["yer_saglayici", "sosyal_ag_saglayici"],
      dijital_icerik: true,
      aktarim_kurul_izni: false,
      odeme_hizmeti_sunma: false,
      elektronik_para_ihraci: false,
      banka_hizmet_saglayicisi: true,
      kritik_altyapi: false,
      siber_guvenlik_urun_hizmeti_sunma: true,
      abonelik_modeli: true,
      isleme_sartlari: ["acik_riza", "sozlesme", "kanun", "hukuki_yukumluluk", "alenilestirme", "hak_tesisi", "mesru_menfaat", "hayati_menfaat", "fiili_imkansizlik"],
      yurt_ici_aktarim: false,
      isletme_turu: "tacir_sahis",
    }, true],
    ["her_alan_bilinmiyor", {
      sektor: "bilinmiyor", kisisel_veri: "bilinmiyor", veri_isleme_rolu: "bilinmiyor", ozel_nitelikli_veri: "bilinmiyor", cocuk_kullanici: "bilinmiyor",
      kullanici_ulkeleri: "bilinmiyor", sunucu_ulkeleri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor", aktarim_dayanagi: "bilinmiyor",
      odeme_alma: "bilinmiyor", elektronik_ticaret: "bilinmiyor", ticari_ileti: "bilinmiyor", calisan_sayisi: "bilinmiyor",
      yillik_bilanco_tl: "bilinmiyor", kamu_kurumu_musterisi: "bilinmiyor", log_tutma: "bilinmiyor",
      b2c_satis: "bilinmiyor", aracilik_hizmeti: "bilinmiyor", internet_hizmet_rolleri: "bilinmiyor", dijital_icerik: "bilinmiyor", aktarim_kurul_izni: "bilinmiyor",
      odeme_hizmeti_sunma: "bilinmiyor", elektronik_para_ihraci: "bilinmiyor", banka_hizmet_saglayicisi: "bilinmiyor", kritik_altyapi: "bilinmiyor", siber_guvenlik_urun_hizmeti_sunma: "bilinmiyor",
      abonelik_modeli: "bilinmiyor", isleme_sartlari: "bilinmiyor", yurt_ici_aktarim: "bilinmiyor", isletme_turu: "bilinmiyor",
    }, true],
    ["isletme_turu_yok", { isletme_turu: "yok" }, true],
    ["isletme_turu_bilinmeyen_deger", { isletme_turu: "ticaret_sirketi" }, false],
    ["bos_ulke_dizisi", { kullanici_ulkeleri: [] }, true],
    ["veri_isleme_rolu_sorumlu", { veri_isleme_rolu: "sorumlu" }, true],
    ["veri_isleme_rolu_isleyen", { veri_isleme_rolu: "isleyen" }, true],
    ["yeni_aktarim_dayanaklari", { aktarim_dayanagi: "kamu_kurumlari_anlasmasi" }, true],
    ["m9_9_artik_dayanak_degil", { aktarim_dayanagi: "kurul_izni_ciddi_zarar" }, false],
    ["aktarim_kurul_izni_true", { aktarim_kurul_izni: true }, true],
    ["aktarim_kurul_izni_false", { aktarim_kurul_izni: false }, true],
    ["aktarim_kurul_izni_metin", { aktarim_kurul_izni: "izin" }, false],
    ["kurul_izni_ve_dayanak_birlikte", { aktarim_dayanagi: "standart_sozlesme", aktarim_kurul_izni: true }, true],
    ["abonelik_modeli_true", { abonelik_modeli: true }, true],
    ["abonelik_modeli_metin", { abonelik_modeli: "evet" }, false],
    ["yurt_ici_aktarim_false", { yurt_ici_aktarim: false }, true],
    ["yurt_ici_aktarim_sayi", { yurt_ici_aktarim: 1 }, false],
    ["isleme_sartlari_dizi", { isleme_sartlari: ["acik_riza", "mesru_menfaat"] }, true],
    ["isleme_sartlari_bos", { isleme_sartlari: [] }, true],
    ["isleme_sartlari_bilinmiyor", { isleme_sartlari: "bilinmiyor" }, true],
    ["isleme_sartlari_skaler", { isleme_sartlari: "acik_riza" }, false],
    ["isleme_sartlari_bilinmeyen_sart", { isleme_sartlari: ["riza"] }, false],
    ["odeme_hizmeti_sunma_true", { odeme_hizmeti_sunma: true }, true],
    ["odeme_hizmeti_sunma_false", { odeme_hizmeti_sunma: false }, true],
    ["odeme_hizmeti_sunma_metin", { odeme_hizmeti_sunma: "evet" }, false],
    ["elektronik_para_ihraci_true", { elektronik_para_ihraci: true }, true],
    ["elektronik_para_ihraci_sayi", { elektronik_para_ihraci: 1 }, false],
    ["banka_hizmet_saglayicisi_true", { banka_hizmet_saglayicisi: true }, true],
    ["banka_hizmet_saglayicisi_null", { banka_hizmet_saglayicisi: null }, false],
    ["banka_hizmet_saglayicisi_ve_sektor_bankacilik_ayri", { sektor: "bankacilik", banka_hizmet_saglayicisi: false }, true],
    ["kritik_altyapi_bilinmiyor", { kritik_altyapi: "bilinmiyor" }, true],
    ["kritik_altyapi_metin", { kritik_altyapi: "var" }, false],
    ["siber_guvenlik_urun_hizmeti_sunma_true", { siber_guvenlik_urun_hizmeti_sunma: true }, true],
    ["siber_guvenlik_urun_hizmeti_sunma_dizi", { siber_guvenlik_urun_hizmeti_sunma: [] }, false],
    ["internet_rolleri_dizi", { internet_hizmet_rolleri: ["yer_saglayici"] }, true],
    ["internet_rolleri_bos", { internet_hizmet_rolleri: [] }, true],
    ["internet_rolleri_bilinmeyen", { internet_hizmet_rolleri: ["sunucu"] }, false],
    ["internet_rolleri_skaler", { internet_hizmet_rolleri: "yer_saglayici" }, false],
    ["b2c_satis_metin", { b2c_satis: "evet" }, false],
    ["yeni_kanallar", { ticari_ileti: ["push", "mesajlasma_uygulamasi"] }, true],
    ["bilinmeyen_rol", { veri_isleme_rolu: "ortak" }, false],
    ["rol_buyuk_harf", { veri_isleme_rolu: "Sorumlu" }, false],
    ["rol_boolean", { veri_isleme_rolu: true }, false],
    ["rol_null", { veri_isleme_rolu: null }, false],
    ["rol_dizi", { veri_isleme_rolu: ["sorumlu"] }, false],
    ["bilinmeyen_alan", { kisisel_veri: true, bilinmeyen_alan: 1 }, false],
    ["bilinmeyen_sektor", { sektor: "uzay" }, false],
    ["boolean_yerine_metin", { kisisel_veri: "evet" }, false],
    ["kucuk_harfli_ulke", { sunucu_ulkeleri: ["us"] }, false],
    ["negatif_calisan", { calisan_sayisi: -1 }, false],
    ["bilinmeyen_iletisim_kanali", { ticari_ileti: ["fax"] }, false],
    ["null_deger", { aktarim_dayanagi: null }, false],
    ["nesne_degil", [], false],
  ];

  test("profil_semasi_bilinmeyen_alani_reddeder", () => {
    expect(ORNEKLER.length).toBeGreaterThanOrEqual(10);
    for (const [ad, profil, beklenen] of ORNEKLER) {
      const ajvSonucu = ajvProfil(JSON.parse(JSON.stringify(profil)));
      const zodSonucu = ProjeProfili.safeParse(JSON.parse(JSON.stringify(profil))).success;
      expect({ ad, ajv: ajvSonucu, zod: zodSonucu }).toEqual({ ad, ajv: beklenen, zod: beklenen });
    }
  });

  test("zod_tipi_bilinmeyen_alani_adiyla_reddeder", () => {
    const sonuc = ProjeProfili.safeParse({ kisisel_veri: true, sozlesme_turu: "x" });
    expect(sonuc.success).toBe(false);
    if (!sonuc.success) expect(JSON.stringify(sonuc.error.issues)).toContain("sozlesme_turu");
    expect(ajvProfil({ kisisel_veri: true, sozlesme_turu: "x" })).toBe(false);
    expect(ajvProfil.errors?.some((h) => h.keyword === "additionalProperties")).toBe(true);
  });
});

// ========================================================================================
// resmi_link / tertip denetimi: birim testleri (düzeltme turu 2, N-M3; scripts/kurallar-baglanti.mjs)
// ========================================================================================

const baglantiBetigi: any = await import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "kurallar-baglanti.mjs")).href);

describe("kurallar-baglanti: resmi_link numara, tür ve tertip denetimi (N-M3)", () => {
  const KANUN = "tr://kanun/6698/m12";
  const hata = (trUri: string, baglanti: string, ek: Record<string, unknown> = {}): string[] => baglantiBetigi.baglantiHatalari({ tr_uri: trUri, resmi_link: baglanti, ...ek }, "dayanaklar[0]");
  const MS = "https://www.mevzuat.gov.tr";

  test("tur_tablosu_src_mevzuat_turleri_ile_birebir: her tr:// türünün MevzuatTur kodları Bedesten tür kimlikleriyle aynı; mülga mevzuat kural dayanağı değildir", () => {
    // `mulga` (F5) bilerek yoktur: yürürlükten kalkmış metin bugünkü bir yükümlülüğün dayanağı olamaz.
    const { mulga: _mulga, ...dayanakTurleri } = HEDEF_TUR_KODLARI;
    const beklenen = Object.fromEntries(Object.entries(dayanakTurleri).map(([tur, kodlar]) => [tur, kodlar.map((k) => BEDESTEN_TUR_ID.get(k)!).sort((a, b) => a - b)]));
    const gercek = Object.fromEntries(Object.entries(baglantiBetigi.MEVZUAT_TUR_KODLARI as Record<string, number[]>).map(([tur, kodlar]) => [tur, [...kodlar].sort((a, b) => a - b)]));
    expect(gercek).toEqual(beklenen);
  });

  test("mulga_dayanagin_numarali_baglantisi_reddedilir: tablo mülga türünü tanımaz", () => {
    expect(hata("tr://mulga/818/m125", `${MS}/mevzuat?MevzuatNo=818&MevzuatTur=5&MevzuatTertip=3`)).toHaveLength(1);
  });

  test("numara_buyuk_kucuk_harfe_duyarsiz_ve_yol_bicimi_okunur", () => {
    expect(baglantiBetigi.baglantiDegerleri(`${MS}/File/GeneratePdf?mevzuatNo=6698&MEVZUATTUR=1&mEvZuAtTeRtIp=5`)).toEqual({ nolar: ["6698"], turler: ["1"], tertipler: ["5"], taninmayan: [] });
    expect(baglantiBetigi.baglantiDegerleri(`${MS}/MevzuatMetin/1.5.6698.pdf`)).toEqual({ nolar: ["6698"], turler: ["1"], tertipler: ["5"], taninmayan: [] });
    expect(baglantiBetigi.baglantiDegerleri(`${MS}/mevzuatmetin/3.5.12345.DOCX`)).toEqual({ nolar: ["12345"], turler: ["3"], tertipler: ["5"], taninmayan: [] });
    expect(baglantiBetigi.baglantiDegerleri(`${MS}/MevzuatMetin/yonetmelik.pdf`)).toEqual({ nolar: [], turler: [], tertipler: [], taninmayan: [] }); // numarasız
    expect(baglantiBetigi.baglantiDegerleri("https://[bozuk")).toBeNull();
  });

  test("R3-M3: alt klasör, yüzde kodlu, ;-sonekli, sondaki eğik çizgili ve parçalı yol biçimleri başka kanunun numarasını SIZDIRAMAZ", () => {
    const numara = "dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://kanun/<no> numarasıyla aynı olmalı (başka mevzuata bağlantı verilemez)";
    const tanimsiz = (parca: string): string =>
      `dayanaklar[0].resmi_link: yol biçimi tanınmıyor (${parca}); numaralı yol yalnız /MevzuatMetin/<tür>.<tertip>.<no>.<uzantı> biçiminde (alt klasörsüz, ASCII rakamlı) yazılabilir; ` +
      "başka yazımlar için her mevzuat türünde açık olan sorgu biçimini kullanın: https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>";
    // numarası okunabilen ve yanlış olanlar: numara hatası
    for (const kotu of [
      `${MS}/MevzuatMetin/1.5.6699.pdf/`, // sondaki eğik çizgi
      `${MS}/MevzuatMetin/1.5.6699.pdf;jsessionid=abc`, // ; yol parametresi
      `${MS}/MevzuatMetin/1.5.6699.pdf;`,
      `${MS}/MevzuatMetin/1%2E5%2E6699.pdf`, // kodlu nokta
      `${MS}/%4DevzuatMetin/1.5.6699.pdf`, // kodlu klasör adı
      `${MS}/MevzuatMetin/1.5.%36699.pdf`, // kodlu rakam
      `${MS}/MevzuatMetin%2F1.5.6699.pdf`, // kodlu eğik çizgi
      `${MS}/MevzuatMetin%5C1.5.6699.pdf`, // kodlu ters eğik çizgi
      `${MS}/MevzuatMetin/1%252E5%252E6699.pdf`, // iki kez kodlu
      `${MS}//MevzuatMetin//1.5.6699.pdf`, // çoklu eğik çizgi
      `${MS}/MevzuatMetin\\1.5.6699.pdf`, // ters eğik çizgi
      `${MS}/dosyalar/MevzuatMetin/1.5.6699.pdf`, // önek klasörü
      `${MS}/mevzuat#/MevzuatMetin/1.5.6699.pdf`, // parça (#) içinde yol
      `${MS}/mevzuat?x=1&mevzuatno=6699`,
    ]) {
      expect(hata(KANUN, kotu), kotu).toContain(numara);
    }
    // alt klasör: numara okunsa bile (hatta doğru olsa) tanınmayan yol
    expect(hata(KANUN, `${MS}/MevzuatMetin/ek/1.5.6698.pdf`)).toEqual([tanimsiz("mevzuatmetin_alt_yolu")]);
    expect(hata(KANUN, `${MS}/MevzuatMetin/ek/1.5.6699.pdf`)).toEqual([tanimsiz("mevzuatmetin_alt_yolu")]);
    expect(hata(KANUN, `${MS}/MevzuatMetin/6698.pdf`)).toEqual([tanimsiz("mevzuatmetin_alt_yolu")]); // üçlü kalıba uymayan numaralı yazım
    expect(hata(KANUN, `${MS}/MevzuatMetin/1.5.pdf`)).toEqual([tanimsiz("mevzuatmetin_alt_yolu")]);
    // çözülemeyen ya da üç kez çözülünce hâlâ kodlu kalan yol
    expect(hata(KANUN, `${MS}/MevzuatMetin/1.5.%E0%A4%A.pdf`)).toEqual([tanimsiz("yol_cozulemedi")]);
    expect(hata(KANUN, `${MS}/MevzuatMetin/1%2525252E5%2525252E6698.pdf`)).toEqual([tanimsiz("yol_cozulemedi")]);
    // R4-M3: ASCII OLMAYAN rakam (tam genişlikli, Arap-Hint, Devanagari…) hiçbir denetime takılmadan geçemez: yüzde kodlu ya da ham yazımda, her yerde (yol ya da parça) hata
    for (const [ad, rakamlar] of [
      ["tam genişlikli", ["\uFF11", "\uFF15", "\uFF16\uFF16\uFF19\uFF18"]],
      ["Arap-Hint", ["\u0661", "\u0665", "\u0666\u0666\u0669\u0668"]],
      ["Devanagari", ["\u0967", "\u096B", "\u096C\u096C\u096F\u096E"]],
    ] as const) {
      const [tur, tertip, no] = rakamlar;
      const ham = `${tur}.${tertip}.${no}`;
      const kodlu = [...ham].map((c) => (c === "." ? c : encodeURIComponent(c))).join("");
      for (const yol of [`${MS}/MevzuatMetin/${kodlu}.pdf`, `${MS}/MevzuatMetin/${ham}.pdf`, `${MS}/mevzuat/${kodlu}`, `${MS}/mevzuat#/MevzuatMetin/${kodlu}.pdf`, `${MS}/MevzuatMetin/1.5.${encodeURIComponent(no)}.pdf`]) {
        expect(hata(KANUN, yol), `${ad}: ${yol}`).toEqual([tanimsiz("ascii_disi_rakam")]);
      }
    }
    // ASCII rakam ve rakamsız Unicode metin etkilenmez (numarasız yollar serbest: yalnız ASCII dışı RAKAM reddedilir)
    expect(hata(KANUN, `${MS}/MevzuatMetin/yönetmelik.pdf`)).toEqual([]);
    expect(hata(KANUN, `${MS}/MevzuatMetin/%C3%B6zel.pdf`)).toEqual([]);

    // R4-M1 (bilinçli ret): alt klasörlü yol numarası DOĞRU olsa da reddedilir; hata iletisi doğru (sorgu) biçimi söyler
    const altKlasor = hata("tr://yonetmelik/12345", `${MS}/MevzuatMetin/yonetmelik/7.5.12345.pdf`);
    expect(altKlasor).toEqual([tanimsiz("mevzuatmetin_alt_yolu")]);
    expect(altKlasor[0]).toContain("MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>");
    // söylenen biçim gerçekten geçer (kanun dışı: numara, tür ve tertip birlikte)
    expect(hata("tr://yonetmelik/12345", `${MS}/mevzuat?MevzuatNo=12345&MevzuatTur=7&MevzuatTertip=5`)).toEqual([]);
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5`)).toEqual([]);

    // doğru numaralı ve bozulmamış yazımlar geçer (kodlama ya da ; ile de aynı mevzuat)
    for (const iyi of [`${MS}/MevzuatMetin/1.5.6698.pdf`, `${MS}/MevzuatMetin/1.5.6698.pdf/`, `${MS}/MevzuatMetin/1.5.6698.pdf;x=1`, `${MS}/%4DevzuatMetin/1%2E5%2E6698.pdf`, `${MS}/MevzuatMetin/yonetmelik.pdf`, `${MS}/File/GeneratePdf`]) {
      expect(hata(KANUN, iyi), iyi).toEqual([]);
    }
    // kanun dışı: aynı kurallar adresin türüyle (tür kodu yol parçasından okunur)
    expect(hata("tr://yonetmelik/555", `${MS}/MevzuatMetin/7.5.555.pdf/`)).toEqual([]);
    expect(hata("tr://yonetmelik/555", `${MS}/MevzuatMetin/1.5.555.pdf;x`)).toEqual(["dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://yonetmelik/<no> türüyle uyuşmalı (sayısal kod; beklenen: 3, 7, 8, 21)"]);
    expect(hata("tr://yonetmelik/555", `${MS}/MevzuatMetin/7.5.556.pdf`)[0]).toContain("MevzuatNo, dayanağın tr://yonetmelik/<no>");
  });

  test("kanun_baglantilari: dayanagin_numarasi_turu_ve_tertibiyle_tutarli_olmali", () => {
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5`)).toEqual([]);
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=06698`)).toEqual([]); // baştaki sıfır önemsiz; tür/tertip kanunda isteğe bağlı
    expect(hata(KANUN, `${MS}/MevzuatMetin/1.5.6698.pdf`, { tertip: "5" })).toEqual([]);
    expect(hata(KANUN, `${MS}/File/GeneratePdf?mevzuatNo=6698&mevzuatTur=Kanun`)).toEqual([]);
    expect(hata(KANUN, `${MS}/MevzuatMetin/yonetmelik.pdf`)).toEqual([]); // numarasız
    const numara = ["dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://kanun/<no> numarasıyla aynı olmalı (başka mevzuata bağlantı verilemez)"];
    for (const kotu of [`${MS}/mevzuat?MevzuatNo=6699`, `${MS}/mevzuat?mevzuatno=6699`, `${MS}/File/GeneratePdf?mevzuatNo=6699&mevzuatTur=Kanun`, `${MS}/MevzuatMetin/1.5.6699.pdf`, `${MS}/mevzuat?MevzuatNo=`, `${MS}/mevzuat?MevzuatNo=6698x`, `${MS}/mevzuat?MevzuatNo=6698&MevzuatNo=6699`]) {
      expect(hata(KANUN, kotu), kotu).toEqual(numara);
    }
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTur=7`)).toEqual(["dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://kanun/<no> türüyle uyuşmalı (sayısal kod; beklenen: 1)"]);
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTur=Yonetmelik`)).toHaveLength(1);
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTertip=3`, { tertip: "5" })).toEqual(["dayanaklar[0].resmi_link: MevzuatTertip, dayanağın tertip alanıyla (5) aynı olmalı"]);
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTertip=3`)).toEqual([]); // dayanakta tertip yoksa karşılaştırılacak şey yok
    expect(hata(KANUN, `${MS}/mevzuat?MevzuatNo=6698&MevzuatTertip=0`)).toEqual(["dayanaklar[0].resmi_link: MevzuatTertip 1–99 arası sayı olmalı"]);
  });

  test("kanun_disi_baglantilar: numaralı bağlantı tür ve tertip taşırsa ve uyuşursa serbest (tür tablosu adrese göre)", () => {
    const tablo: Array<[string, number[]]> = [["yonetmelik", [3, 7, 8, 21]], ["teblig", [9]], ["cbk", [19]], ["khk", [4]]];
    for (const [tur, kodlar] of tablo) {
      const uri = `tr://${tur}/555/m2`;
      for (let kod = 1; kod <= 30; kod++) {
        const sonuc = hata(uri, `${MS}/mevzuat?MevzuatNo=555&MevzuatTur=${kod}&MevzuatTertip=5`);
        expect({ tur, kod, hatali: sonuc.length > 0 }).toEqual({ tur, kod, hatali: !kodlar.includes(kod) });
        if (sonuc.length > 0) expect(sonuc).toEqual([`dayanaklar[0].resmi_link: MevzuatTur, dayanağın tr://${tur}/<no> türüyle uyuşmalı (sayısal kod; beklenen: ${kodlar.join(", ")})`]);
        // aynı bağlantı yol biçiminde de aynı karara varır
        expect({ tur, kod, yol: hata(uri, `${MS}/MevzuatMetin/${kod}.5.555.pdf`).length > 0 }).toEqual({ tur, kod, yol: !kodlar.includes(kod) });
      }
    }
    expect(hata("tr://yonetmelik/555", `${MS}/mevzuat?MevzuatNo=556&MevzuatTur=7&MevzuatTertip=5`)).toEqual(["dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://yonetmelik/<no> numarasıyla aynı olmalı (başka mevzuata bağlantı verilemez)"]);
    expect(hata("tr://yonetmelik/555", `${MS}/mevzuat?MevzuatNo=555&MevzuatTertip=5`)).toEqual(["dayanaklar[0].resmi_link: numaralı bağlantı MevzuatTur da taşımalı (tr://yonetmelik/<no> için: 3, 7, 8, 21)"]);
    expect(hata("tr://yonetmelik/555", `${MS}/mevzuat?MevzuatNo=555&MevzuatTur=7`)).toEqual(["dayanaklar[0].resmi_link: numaralı bağlantı MevzuatTertip de taşımalı"]);
    expect(hata("tr://yonetmelik/555", `${MS}/mevzuat?MevzuatNo=555&MevzuatTur=7&MevzuatTertip=100`)).toEqual(["dayanaklar[0].resmi_link: MevzuatTertip 1–99 arası sayı olmalı"]);
    expect(hata("tr://yonetmelik/555", `${MS}/MevzuatMetin/yonetmelik.pdf`)).toEqual([]); // numarasız bağlantı serbest
    // kanun dışında Kanun yazımı kabul edilmez
    expect(hata("tr://yonetmelik/555", `${MS}/mevzuat?MevzuatNo=555&MevzuatTur=Kanun&MevzuatTertip=5`)).toHaveLength(1);
  });

  test("mevzuat_olmayan_adreste_numarali_baglanti_hata_tertip_yalniz_kanunda", () => {
    expect(hata("tr://yargitay/yerel/2020/1", `${MS}/mevzuat?MevzuatNo=6698&MevzuatTur=1`)).toEqual(["dayanaklar[0].resmi_link: MevzuatNo, dayanağın tr://kanun/<no> numarasıyla aynı olmalı (başka mevzuata bağlantı verilemez)"]);
    expect(hata("tr://yargitay/yerel/2020/1", `${MS}/MevzuatMetin/belge.pdf`)).toEqual([]);
    expect(baglantiBetigi.baglantiHatalari({ tr_uri: "tr://yonetmelik/555", tertip: "5" }, "istisnalar[0].dayanak")).toEqual(["istisnalar[0].dayanak.tertip: yalnız tr://kanun/<no> adresinde yazılabilir (kanun dışı türler için resmi_link kullanılır)"]);
    expect(baglantiBetigi.baglantiHatalari({ tr_uri: KANUN, tertip: "5" }, "dayanaklar[0]")).toEqual([]);
  });
});
