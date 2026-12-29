// Manifest üretimi testleri (Task 2).
//
// `npm run manifest` (scripts/manifest.mjs) `sources/*.yaml` dosyalarını `src/uretilen/manifestler.json`
// dosyasına çevirir; CI `--kontrol` ile dosyanın güncel olduğunu denetler. Şema ve politika doğrulaması
// Python tarafındadır (`adapters-tr/tests/test_manifest_politika.py`, `sources/validate.py`); aynı JSON'u
// orada pydantic ile de okuyoruz.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, test } from "vitest";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const KOK = join(GATEWAY, "..");
const BETIK = join(GATEWAY, "scripts", "manifest.mjs");
const URETILEN = join(GATEWAY, "src", "uretilen", "manifestler.json");
const KAYNAKLAR = join(KOK, "sources");

// Alt süreç testleri: her test `node scripts/manifest.mjs`ı 2–10 kez SENKRON başlatır (spawnSync). Boştaki makinede bir süreç ~0,1 sn, en uzun test ~1,3 sn sürer;
// ağır makine yükünde (başka vitest/derleme koşuları) süreç başlatma onlarca kat yavaşlar ve varsayılan 5 sn aşılır. Süre sınırı yük payıdır, sürecin
// kendisi `spawnSync` `timeout`u ile ayrıca sınırlıdır (takılan süreç testi sonsuza dek bekletmez).
const ALT_SUREC_TEST_ZAMAN_ASIMI_MS = 300_000;
const ALT_SUREC_ZAMAN_ASIMI_MS = 50_000;

/** Etkin kaynakların tek listesi; Python politika testi de onu okur. Kaynak açılırken ya da kapatılırken manifestin `durum` satırıyla birlikte orada bir satır değişir. */
const ETKIN: string[] = JSON.parse(readFileSync(join(GATEWAY, "test", "etkin-kaynaklar.json"), "utf-8"));
const KAYNAK_KIMLIKLERI = [
  ...["ab_baskanligi", "arabuluculuk", "aym", "bedesten", "bilirkisilik", "cellar", "cigm", "csgb", "cte_istatistik", "disisleri_arsiv", "hcch", "higm", "hsk", "izmir_acik_veri", "kvkk", "mevzuat_gov", "tbmm", "tcmb", "bddk", "tufe"],
  ...["rekabet", "reklam", "resmi_gazete", "rtuk", "spk", "tbb", "untc", "uyusmazlik", "yargitay", "yuksekogretim"],
  ...["giresunvalilik", "mersinvalilik", "sanliurfavalilik"],
  "clout",
  ...["bursabelediye", "denizlibelediye", "gaziantepbelediye", "kayseribelediye"],
  ...["adana_bam", "ankara_bam", "ankara_bim", "ankara_meclis", "erzurum_bam"],
  ...["tihek", "kgk", "bedk"],
  "hudoc",
  "btk",
  "sayistay",
].sort();
/** Tur 17: listesi okunan dokuz kurum (Uyuşmazlık Mahkemesi'nin kendi uyarlayıcısı vardır). */
const IKINCI_DILIM = ["arabuluculuk", "bilirkisilik", "cigm", "csgb", "higm", "hsk", "rtuk", "tbb", "yuksekogretim"];
/** Tur 18: genel emir listeleri. */
const VALILIKLER = ["giresunvalilik", "mersinvalilik", "sanliurfavalilik"];
/** Tur 18: yönetmelik listeleri. */
const BELEDIYELER = ["bursabelediye", "denizlibelediye", "gaziantepbelediye", "kayseribelediye"];
/** Tur 18, 2(b): kurumlar ve kovaları. */
const IKI_B: Record<string, string> = { tihek: "tihek", kgk: "kgk", bedk: "adalet_gm" };
/** Liste sayfası okunan kurumlar (Tur 13, 17 ve 18): `genel_adaptor` ayarı taşır, ham kopya tutulmaz. */
const LISTE_KURULLARI = ["rekabet", "reklam", "spk", ...IKINCI_DILIM, ...VALILIKLER, ...BELEDIYELER, ...Object.keys(IKI_B), "btk", "sayistay", "tcmb", "bddk"];
/** Tur 18: kanun ve karar olmayan resmî veri (`veri` bloğu), liste okuyanlar. */
const MAHKEME_RAPORLARI = ["adana_bam", "ankara_bam", "ankara_bim", "erzurum_bam"];
const VERI_LISTELERI = ["ab_baskanligi", "ankara_meclis", "cte_istatistik", "disisleri_arsiv", ...MAHKEME_RAPORLARI];
/** Tur 18: aynı araçtan, kendi uyarlayıcısıyla (`genel_adaptor: null`); yabancı resmî kaynaklar, açık veri ve TBMM'nin açık arşivi. */
const VERI_OZEL = ["cellar", "clout", "hcch", "izmir_acik_veri", "tbmm", "tufe", "untc"];
const VERI_KAYNAKLARI = [...VERI_LISTELERI, ...VERI_OZEL];

type Json = any;

const gecici: string[] = [];
const geciciDizin = (): string => {
  const dizin = mkdtempSync(join(tmpdir(), "manifest-uretimi-"));
  gecici.push(dizin);
  return dizin;
};
afterAll(() => {
  for (const dizin of gecici) rmSync(dizin, { recursive: true, force: true });
});

const calistir = (...argumanlar: string[]) =>
  spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: ALT_SUREC_ZAMAN_ASIMI_MS });

/** Satır sonu normalleştirilmiş dosya içeriği (Windows'ta autocrlf CRLF bırakabilir). */
const oku = (yol: string): string => readFileSync(yol, "utf-8").replace(/\r\n/g, "\n");

/** `sources/` kopyası (testler üzerinde oynar; gerçek dizin değişmez). */
const kaynaklariKopyala = (): string => {
  const hedef = join(geciciDizin(), "sources");
  cpSync(KAYNAKLAR, hedef, { recursive: true });
  return hedef;
};

const uret = (kaynak: string, cikti: string) => calistir("--kaynak", kaynak, "--cikti", cikti);

const anahtarlarSirali = (deger: Json): boolean => {
  if (Array.isArray(deger)) return deger.every(anahtarlarSirali);
  if (deger !== null && typeof deger === "object") {
    const anahtarlar = Object.keys(deger);
    const sirali = [...anahtarlar].sort();
    return anahtarlar.every((a, i) => a === sirali[i]) && Object.values(deger).every(anahtarlarSirali);
  }
  return true;
};

describe("manifest üretimi", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  test("test_uretilen_manifest_guncel", () => {
    const sonuc = calistir("--kontrol");
    expect(sonuc.stderr).toBe("");
    expect(sonuc.status).toBe(0);

    // aynı sonucu betik dışından da doğrula: taze üretim = commit edilen dosya
    const cikti = join(geciciDizin(), "taze.json");
    const uretim = uret(KAYNAKLAR, cikti);
    expect(uretim.status).toBe(0);
    expect(oku(cikti)).toBe(oku(URETILEN));
  });

  test("test_uretim_belirli", () => {
    const dizin = geciciDizin();
    const bir = join(dizin, "bir.json");
    const iki = join(dizin, "iki.json");
    expect(uret(KAYNAKLAR, bir).status).toBe(0);
    expect(uret(KAYNAKLAR, iki).status).toBe(0);
    const bayt = readFileSync(bir);
    expect(bayt.equals(readFileSync(iki))).toBe(true);

    const metin = bayt.toString("utf-8");
    expect(metin).not.toContain("\r"); // satır sonu her platformda LF
    expect(metin.endsWith("}\n")).toBe(true);
    expect(metin.endsWith("\n\n")).toBe(false);
    expect(metin.startsWith("\uFEFF")).toBe(false);
    expect(anahtarlarSirali(JSON.parse(metin))).toBe(true);
    expect(metin).toContain("Türk Borçlar Kanunu"); // Türkçe karakterler \u kaçışsız
  });

  test("test_uretilen_sekil", () => {
    const uretilen: Json = JSON.parse(readFileSync(URETILEN, "utf-8"));
    expect(Object.keys(uretilen).sort()).toEqual(["kapali", "kaynaklar"]);
    expect(Object.keys(uretilen.kaynaklar)).toEqual(KAYNAK_KIMLIKLERI);
    for (const [kimlik, m] of Object.entries<Json>(uretilen.kaynaklar)) {
      expect(m.kimlik).toBe(kimlik);
      // varsayılanlar yaml'da açık yazılıdır: kapı varsayılan uygulamak zorunda kalmaz
      expect(m.devre_kesici_sn).toBe(m.kova === "cumhurbaskanligi" ? 1800 : 120); // ortak kova: engelden sonra yarım saat
      expect(m.ham_saklama).toBe(!["kvkk", "uyusmazlik", "hudoc", ...LISTE_KURULLARI, ...VERI_KAYNAKLARI].includes(kimlik)); // uyusmazlik: ham bayt kişi adı taşıyabilir; kvkk: FSEK m.31 soruları açık, ham kopya tutulmaz (sources/kvkk.yaml)
      expect(m.genel_adaptor?.tur, kimlik).toBe([...LISTE_KURULLARI, ...VERI_LISTELERI].includes(kimlik) ? "liste_belge" : undefined);
      expect(m.genel_adaptor?.tip === "resmi_veri", kimlik).toBe(VERI_LISTELERI.includes(kimlik));
      expect(m.metin ?? null, kimlik).toBe(null); // metni `genel_adaptor.metin` kapatır
      expect((m.veri ?? null) !== null, kimlik).toBe(VERI_KAYNAKLARI.includes(kimlik));
      expect(Array.isArray(m.islemler) && m.islemler.length > 0).toBe(true);
      expect(Array.isArray(m.kapsam) && m.kapsam.length > 0).toBe(true);
      expect(m.islemler).toContain(m.kanarya.islem);
    }
    expect(uretilen.kapali.map((k: Json) => k.kimlik)).toEqual([
      "gib",
      "kik",
      "ttsg",
      "mersis",
      "turkpatent",
      "kap",
      "tuketici_hakem",
      "ticari_veritabani",
      "tkgm",
      "ilan_gov",
      "dergipark",
      "seddk", // son inceleme R4 M-12: tls sebebiyle kapalı
      "kaysis",
      // üçüncü dilimde denenip okunmayanlar
      "erzurummeclis",
      "izmirmeclis",
      "aski",
      "ibb",
      "eskisehirbelediye",
      "vgm",
      "ilo",
      "trdizin",
      "tuik",
    ]);
    // link verilmeyenler: ilan_gov (koşullar link vermeyi yasaklıyor), ticari_veritabani (tek satıcı seçilemez)
    const linksiz = uretilen.kapali.filter((k: Json) => k.resmi_sayfa === null).map((k: Json) => k.kimlik);
    expect(linksiz).toEqual(["ticari_veritabani", "ilan_gov"]);
  });

  test("test_uretilen_hiz_kovalari_global_constraints_tablosuna_uyar", () => {
    const { kaynaklar }: Json = JSON.parse(readFileSync(URETILEN, "utf-8"));
    const beklenen: Record<string, [string, number, number, number]> = {
      bedesten: ["bedesten", 1, 3.5, 1],
      yargitay: ["yargitay", 1, 1, 1],
      aym: ["aym", 1, 1, 1],
      resmi_gazete: ["cumhurbaskanligi", 1, 3, 1],
      mevzuat_gov: ["cumhurbaskanligi", 1, 3, 1],
      kvkk: ["kvkk", 1, 5, 1],
      reklam: ["ticaret", 1, 5, 1],
      rekabet: ["rekabet", 1, 5, 1],
      spk: ["spk", 1, 5, 1],
      // Adalet Bakanlığı'nın beş genel müdürlüğü, BEDK ve dört mahkemenin sayfaları tek kovadadır: aynı altyapı.
      ...Object.fromEntries(["arabuluculuk", "bilirkisilik", "cigm", "cte_istatistik", "higm", ...MAHKEME_RAPORLARI].map((k) => [k, ["adalet_gm", 1, 5, 1]])),
      ab_baskanligi: ["ab_baskanligi", 1, 5, 1],
      ankara_meclis: ["ankara_meclis", 1, 5, 1],
      cellar: ["cellar", 1, 5, 1],
      clout: ["clout", 1, 5, 1],
      disisleri_arsiv: ["dagm", 1, 5, 1],
      hcch: ["hcch", 1, 10, 1], // robots.txt: Crawl-delay 10
      tbmm: ["tbmm", 1, 5, 1],
      tufe: ["tcmb", 1, 5, 1], // aynı site: TCMB kovası
      izmir_acik_veri: ["izmir_acik_veri", 1, 10, 1],
      untc: ["untc", 1, 10, 1], // robots.txt: Crawl-delay 2; sayfa 3,4 MB
      ...Object.fromEntries(["btk", "csgb", "hsk", "hudoc", "rtuk", "tbb", "uyusmazlik", "yuksekogretim", "sayistay", "tcmb", "bddk", ...VALILIKLER, ...BELEDIYELER].map((k) => [k, [k, 1, 5, 1]])),
      ...Object.fromEntries(Object.entries(IKI_B).map(([k, kova]) => [k, [kova, 1, 5, 1]])),
    };
    expect(Object.keys(beklenen).sort()).toEqual(KAYNAK_KIMLIKLERI);
    // Durumlar: kullanıcı 2026-12-21'de dört kaynağı da aktif onayladı; yalnız kanaryası kaydedilmiş gerçek yanıtta doğrulanan aym ve bedesten `aktif` oldu (bedesten: ilk denemede gerçek yanıtta kanarya 0 öğe
    // döndü, itemType nesne biçimi düzeltilince geçti; mevzuat_gov/resmi_gazete: gerçek yanıt 2026-12-23'te kaydedildi, ikisi `aktif`). Yargıtay'ın doğrudan adaptörü taşınmadı (kararlar Bedesten'den gelir): `kapali`; kvkk kullanıcı onayıyla `aktif`.
    // reklam, rekabet, spk: kullanıcı 2026-12-24'te onayladı (docs/izinler/<kimlik>-2026-12-24.md); kanaryaları 23 Aralık'ta kaydedilen gerçek liste sayfalarında doğrulandı, `aktif`. İkinci ve üçüncü dilim de öyle: onay 2026-12-25 (docs/izinler/<kimlik>-2026-12-25.md), sayfalar 24 ve 25 Aralık'tan.
    // Çıkış (`egress`): kaynak çekimi kapı Worker'ının içinde yapılır (TR işçisi emekli, 2026-12-20); tek istisna kvkk: TLS köprüsü (`kap`; sunucu ara sertifikayı göndermiyor).
    for (const [kimlik, [kova, istek, saniye, eszamanli]] of Object.entries(beklenen)) {
      const m = kaynaklar[kimlik];
      expect([m.kova, m.hiz.istek, m.hiz.saniye, m.hiz.eszamanli], kimlik).toEqual([kova, istek, saniye, eszamanli]);
      expect(m.durum, kimlik).toBe(ETKIN.includes(kimlik) ? "aktif" : kimlik === "yargitay" ? "kapali" : "olculecek");
      expect(m.egress, kimlik).toBe(["kvkk", "bddk"].includes(kimlik) ? "kap" : "worker");
    }
  });

  test("test_uretilen_jeton_kovasi_yalniz_bedestende", () => {
    const { kaynaklar }: Json = JSON.parse(readFileSync(URETILEN, "utf-8"));
    expect(kaynaklar.bedesten.hiz.jeton).toEqual({ dolum_sn: 22, islemler: ["ara", "getir"], kapasite: 5 });
    for (const [kimlik, m] of Object.entries<Json>(kaynaklar)) if (kimlik !== "bedesten") expect(m.hiz, kimlik).not.toHaveProperty("jeton");
  });

  // Şema ve politika doğrulaması Python tarafındadır; jeton kovası burada AYRICA denetlenir: yazım hatalı bir işlem adı kovayı sessizce etkisiz bırakırdı ve bekçi bunu çalışırken göremez.
  test("test_yanlis_jeton_kovasi_uretimi_dusurur", () => {
    const YAZIM = "jeton: { islemler: [ara, getir], kapasite: 5, dolum_sn: 22 }";
    const kaynak = kaynaklariKopyala();
    const bedesten = join(kaynak, "bedesten.yaml");
    const ozgun = readFileSync(bedesten, "utf-8");
    expect(ozgun).toContain(YAZIM);
    const cikti = join(geciciDizin(), "manifestler.json");
    const dene = (jeton: string) => {
      writeFileSync(bedesten, ozgun.replace(YAZIM, `jeton: ${jeton}`));
      return uret(kaynak, cikti);
    };
    for (const [jeton, neden] of [
      ["{ islemler: [ara, getirr], kapasite: 5, dolum_sn: 20 }", "getirr"], // `islemler` listesinde yok
      ["{ islemler: [kanarya], kapasite: 5, dolum_sn: 20 }", "kanarya"], // ayrılmış ad, manifest işlemi değil
      ["{ islemler: [], kapasite: 5, dolum_sn: 20 }", "islemler"],
      ["{ islemler: ara, kapasite: 5, dolum_sn: 20 }", "islemler"],
      ["{ islemler: [ara, ara], kapasite: 5, dolum_sn: 20 }", "islemler"],
      ["{ islemler: [ara], kapasite: 0, dolum_sn: 20 }", "kapasite"],
      ["{ islemler: [ara], kapasite: 2.5, dolum_sn: 20 }", "kapasite"],
      ["{ islemler: [ara], dolum_sn: 20 }", "kapasite"],
      ["{ islemler: [ara], kapasite: 5, dolum_sn: 0 }", "dolum_sn"],
      ["{ islemler: [ara], kapasite: 5, dolum_sn: .inf }", "dolum_sn"],
      ['{ islemler: [ara], kapasite: 5, dolum_sn: "20" }', "dolum_sn"],
      ["{ islemler: [ara], kapasite: 5, dolum_sn: 20, pencere: 1 }", "pencere"],
      ["[ara]", "jeton"],
    ] as const) {
      const sonuc = dene(jeton);
      expect(sonuc.status, jeton).toBe(1);
      expect(sonuc.stderr, jeton).toContain("bedesten.yaml");
      expect(sonuc.stderr, jeton).toContain("hiz.jeton");
      expect(sonuc.stderr, jeton).toContain(neden);
      expect(existsSync(cikti), jeton).toBe(false);
    }
    // Olumlu kontrol: tek işlemli kova, kesirli dolum ve açık `null` (kova yok) geçerlidir.
    for (const jeton of ["{ islemler: [ara], kapasite: 1, dolum_sn: 0.5 }", "null"]) expect(dene(jeton).status, jeton).toBe(0);
    expect(JSON.parse(oku(cikti)).kaynaklar.bedesten.hiz.jeton).toBeNull();
  });

  test("test_kontrol_eski_dosyada_basarisiz_ve_yeniden_uretimle_duzelir", () => {
    const dizin = geciciDizin();
    const kaynak = kaynaklariKopyala();
    const cikti = join(dizin, "manifestler.json");
    expect(uret(kaynak, cikti).status).toBe(0);
    expect(calistir("--kaynak", kaynak, "--cikti", cikti, "--kontrol").status).toBe(0);

    // yaml değişti, JSON eski kaldı
    const bedesten = join(kaynak, "bedesten.yaml");
    writeFileSync(bedesten, readFileSync(bedesten, "utf-8").replace("robots: yok_404", "robots: izinli"));
    const eski = calistir("--kaynak", kaynak, "--cikti", cikti, "--kontrol");
    expect(eski.status).toBe(1);
    expect(eski.stderr).toContain("güncel değil");
    expect(eski.stderr).toContain("npm run manifest");
    expect(JSON.parse(oku(cikti)).kaynaklar.bedesten.robots).toBe("yok_404"); // --kontrol dosyaya yazmaz

    expect(uret(kaynak, cikti).status).toBe(0);
    expect(JSON.parse(oku(cikti)).kaynaklar.bedesten.robots).toBe("izinli"); // yeniden üretim yaml'ı yansıttı
    expect(calistir("--kaynak", kaynak, "--cikti", cikti, "--kontrol").status).toBe(0);
  });

  test("test_kontrol_dosya_yoksa_ya_da_elle_degistirilmisse_basarisiz", () => {
    const dizin = geciciDizin();
    const cikti = join(dizin, "manifestler.json");
    const yok = calistir("--kaynak", KAYNAKLAR, "--cikti", cikti, "--kontrol");
    expect(yok.status).toBe(1);
    expect(existsSync(cikti)).toBe(false);

    expect(uret(KAYNAKLAR, cikti).status).toBe(0);
    writeFileSync(cikti, oku(cikti).replace('"canli"', '"arsiv"'));
    expect(calistir("--kaynak", KAYNAKLAR, "--cikti", cikti, "--kontrol").status).toBe(1);
  });

  test("test_kontrol_satir_sonu_farkini_yok_sayar", () => {
    const cikti = join(geciciDizin(), "manifestler.json");
    expect(uret(KAYNAKLAR, cikti).status).toBe(0);
    writeFileSync(cikti, oku(cikti).replace(/\n/g, "\r\n")); // Windows'ta autocrlf
    expect(calistir("--kaynak", KAYNAKLAR, "--cikti", cikti, "--kontrol").status).toBe(0);
  });

  test("test_tekrarli_anahtar_ve_dosya_adi_uyusmazligi_basarisiz", () => {
    const cikti = join(geciciDizin(), "manifestler.json");

    const tekrar = kaynaklariKopyala();
    const aym = join(tekrar, "aym.yaml");
    writeFileSync(aym, readFileSync(aym, "utf-8") + "robots: yasak\n");
    const tekrarSonuc = uret(tekrar, cikti);
    expect(tekrarSonuc.status).toBe(1);
    expect(tekrarSonuc.stderr).toContain("aym.yaml");
    expect(existsSync(cikti)).toBe(false);

    const adUyusmaz = kaynaklariKopyala();
    cpSync(join(adUyusmaz, "aym.yaml"), join(adUyusmaz, "baska_ad.yaml"));
    const adSonuc = uret(adUyusmaz, cikti);
    expect(adSonuc.status).toBe(1);
    expect(adSonuc.stderr).toContain("baska_ad.yaml");
  });

  test("test_kaynak_dizini_bossa_ya_da_kapali_yoksa_basarisiz", () => {
    const cikti = join(geciciDizin(), "manifestler.json");
    expect(uret(geciciDizin(), cikti).status).toBe(1);
    const kapalisiz = kaynaklariKopyala();
    rmSync(join(kapalisiz, "kapali.yaml"));
    const sonuc = uret(kapalisiz, cikti);
    expect(sonuc.status).toBe(1);
    expect(sonuc.stderr).toContain("kapali.yaml");
  });
});
