// JSON Şema ↔ zod eşdeğerlik testi (Task 1): `contract/schemas/{kural,proje-profili}.schema.json` ile `src/uyum/tipler.ts` AYNI belgeleri kabul eder ve
// AYNI belgeleri reddeder. Üç katman:
//   1) sabit listeler (enum, alan kümeleri, zorunlu anahtarlar) iki tarafta aynı;
//   2) elle seçilmiş sınır belgeleri: beklenen sonuç açıkça yazılıdır ve iki doğrulayıcı da ona uyar;
//   3) tohumlu rastgele belgeler (geçerli ağaç + tek noktadan bozma): iki doğrulayıcının sonucu birbirine eşit olmalı.
// Ağ yok; yalnız bellek içi doğrulama.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

import {
  AKTARIM_DAYANAKLARI,
  CELISKI_TARAMALARI,
  Dayanak,
  DOGRULAMA_KAYNAKLARI,
  DONEN_DURUMLAR,
  type EsitlikTetigi,
  type IcindeTetigi,
  INTERNET_HIZMET_ROLLERI,
  ISLEME_SARTLARI,
  ISLER,
  ISLETME_TURLERI,
  Istisna,
  Kural,
  KURAL_ALANLARI,
  KURAL_DURUMLARI,
  KuralKarti,
  type ProfilAlani,
  PROFIL_ACIKLAMALARI,
  PROFIL_ALANLARI,
  Parametre,
  ProjeProfili,
  SAYISAL_ALANLAR,
  SEKTOR_ACIKLAMASI,
  SEKTORLER,
  Sektor,
  Tetik,
  TICARI_ILETI_KANALLARI,
  ULKE_KODLARI,
  VERI_ISLEME_ROLLERI,
  VERI_YERLERI,
} from "../../src/uyum/tipler";
import { ajvDayanak, ajvKural, ajvParametre, ajvProfil, ajvTetik, FIKSTUR_KOKU, GATEWAY, kuralSemasi, profilSemasi } from "./yardimci";

type Json = any;

// Derleme zamanı denetimi: ProfilAlani ile profil anahtarları aynı kümedir.
type AyniKume<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const profilAlanlariTam: AyniKume<ProfilAlani, keyof ProjeProfili> = true;

const klon = <T>(d: T): T => JSON.parse(JSON.stringify(d));
const fikstur = (goreli: string): Json => parse(readFileSync(join(FIKSTUR_KOKU, "kurallar", goreli), "utf-8"));
const KURAL_ORNEKLERI: Json[] = [
  fikstur("kvkk/kvkk.test.aktarim_bildirimi.yaml"),
  fikstur("kvkk/kvkk.test.yeterlilik_karari.yaml"),
  fikstur("odeme/odeme.test.esik_buyuk_isletme.yaml"),
];
/** İsteğe bağlı alanları (dayanakta `tertip` ve `resmi_link`, kuralda `istisnalar` ve `kart`) dolu bir kural: tek noktadan bozma testi onları da gezer. */
const ISTISNALI_KURAL: Json = (() => {
  const k = klon(KURAL_ORNEKLERI[1]);
  k.dayanaklar[0].tertip = "5";
  k.dayanaklar[0].resmi_link = "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5";
  k.istisnalar = [{ dayanak: { ...klon(k.dayanaklar[0]), tertip: "5" }, ozet: "TEST istisna özeti" }];
  k.kart = {
    isler: ["veri_toplama", "silme"],
    adim: "TEST adımı",
    dayanak: "TEST dayanağı",
    sinama: "TEST sınaması",
    acik: "TEST açık noktası",
    yanilgi: { yanlis: "TEST yanılgısı", belirti: { kisisel_veri: true }, kanit: "TEST kanıtı" },
  };
  return k;
})();
KURAL_ORNEKLERI.push(ISTISNALI_KURAL);

/** İki doğrulayıcının sonucunu döndürür (aynı belge klonlanarak verilir; Ajv belgeyi değiştirmez ama güvenli olsun). */
const ikisi = (ajv: { (d: unknown): boolean }, zod: { safeParse(d: unknown): { success: boolean } }, doc: unknown) => ({
  ajv: ajv(klon(doc)) as boolean,
  zod: zod.safeParse(klon(doc)).success,
});

// --- 1) sabit listeler -----------------------------------------------------------------------------------------------

describe("sabit listeler iki tarafta aynı", () => {
  test("profil_alanlari_ve_deger_kumeleri", () => {
    expect(profilSemasi.$defs.ProfilAlani.enum).toEqual([...PROFIL_ALANLARI]);
    expect(Object.keys(profilSemasi.properties)).toEqual([...PROFIL_ALANLARI]);
    expect(profilSemasi.$defs.Sektor.enum).toEqual([...SEKTORLER]);
    expect(profilSemasi.$defs.AktarimDayanagi.enum).toEqual([...AKTARIM_DAYANAKLARI]);
    expect(profilSemasi.$defs.VeriIslemeRolu.enum).toEqual([...VERI_ISLEME_ROLLERI]);
    expect(profilSemasi.$defs.InternetHizmetRolu.enum).toEqual([...INTERNET_HIZMET_ROLLERI]);
    expect(profilSemasi.$defs.IslemeSarti.enum).toEqual([...ISLEME_SARTLARI]); // Ş13
    expect(ISLEME_SARTLARI).toEqual(["acik_riza", "sozlesme", "kanun", "hukuki_yukumluluk", "alenilestirme", "hak_tesisi", "mesru_menfaat", "hayati_menfaat", "fiili_imkansizlik"]);
    expect(profilSemasi.$defs.IsletmeTuru.enum).toEqual([...ISLETME_TURLERI]);
    // m.9/9 Kurul izni tek değerli aktarim_dayanagi'nın değeri DEĞİL, ayrı bir boolean alandır (m.9/1-4 yollarından bağımsız ek izin)
    expect(profilSemasi.$defs.AktarimDayanagi.enum).not.toContain("kurul_izni_ciddi_zarar");
    expect(profilSemasi.properties.aktarim_kurul_izni.anyOf[0]).toEqual({ type: "boolean" });
    expect(profilSemasi.$defs.TicariIletiKanali.enum).toEqual([...TICARI_ILETI_KANALLARI]);
    expect(profilSemasi.additionalProperties).toBe(false);
    expect(profilAlanlariTam).toBe(true);
  });

  test("alan_listenin_sonunda: isletme_turu dört şemada ve zod'da son profil alanıdır; değerleri ve açıklaması iki tarafta aynıdır", () => {
    expect(ISLETME_TURLERI).toEqual(["sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"]);
    const sema = (ad: string): Json => JSON.parse(readFileSync(join(GATEWAY, "..", "contract", "schemas", ad), "utf-8"));
    const konular: string[] = sema("siniflandirma.schema.json").$defs.AramaKonusu.enum;
    const listeler: Record<string, readonly string[]> = {
      zod: PROFIL_ALANLARI,
      zod_profil: Object.keys(ProjeProfili.shape),
      profil_semasi: Object.keys(profilSemasi.properties),
      profil_alani: profilSemasi.$defs.ProfilAlani.enum,
      zarf: sema("zarf.schema.json").$defs.UyumProfilAlani.enum,
      arama_konusu: konular.slice(0, konular.indexOf("veri_nerede_durabilir")), // sorular profil alanlarından sonradır
    };
    for (const [ad, liste] of Object.entries(listeler)) expect([liste.at(-1), liste.length], ad).toEqual(["isletme_turu", PROFIL_ALANLARI.length]);
    const p = profilSemasi.properties.isletme_turu;
    expect(p.anyOf).toEqual([{ $ref: "#/$defs/IsletmeTuru" }, { $ref: "#/$defs/Bilinmiyor" }]);
    expect(p.description).toBe("Projenin sahibi. sirket: ticari işletmeli dernek/vakıf dâhil; yok: küçük, kapanmış ya da kurulacak işletmesi de olmayan.");
    expect(PROFIL_ACIKLAMALARI.isletme_turu).toBe(p.description);
    expect(ProjeProfili.shape.isletme_turu.description).toBe(p.description);
  });

  test("sema_turu_yeni_alanlar_ve_aciklamalar_iki_tarafta_ayni: açıklama metni sabitten gelir, JSON Şemada birebir kopyası vardır", () => {
    const YENI = ["odeme_hizmeti_sunma", "elektronik_para_ihraci", "banka_hizmet_saglayicisi", "kritik_altyapi", "siber_guvenlik_urun_hizmeti_sunma", "abonelik_modeli", "isleme_sartlari", "yurt_ici_aktarim"] as const;
    // iniş incelemesi: şema turundan önce var olan b2c_satis ve aracilik_hizmeti de açıklama taşır; kuralların bütünlük denetimi beş eski alana, yönetmelik denetimi yurt_disi_aktarim'a kısa tanım ekledi
    // (sabitin SONUNDA; alan sırası PROFIL_ALANLARI'nda DEĞİŞMEDİ)
    const TANIMLI = ["kisisel_veri", "ozel_nitelikli_veri", "veri_isleme_rolu", "elektronik_ticaret", "internet_hizmet_rolleri", "yurt_disi_aktarim"] as const;
    expect(Object.keys(PROFIL_ACIKLAMALARI)).toEqual([...YENI, "b2c_satis", "aracilik_hizmeti", ...TANIMLI, "isletme_turu"]);
    for (const alan of TANIMLI) {
      expect(profilSemasi.properties[alan].description, alan).toBe(PROFIL_ACIKLAMALARI[alan]); // JSON Şema ↔ sabit
      expect(ProjeProfili.shape[alan].description, alan).toBe(PROFIL_ACIKLAMALARI[alan]); // zod ↔ sabit
    }
    // yeni alanlar PROFIL_ALANLARI'nın SONUNDA (mevcut alanların sırası değişmez; sıra netleştiren_alanlar ve ipucu önceliğini etkiler)
    expect([...PROFIL_ALANLARI].slice(-YENI.length - 1, -1)).toEqual([...YENI]); // son alan ikinci turun isletme_turu'dur (`alan_listenin_sonunda`)
    for (const alan of YENI) {
      const p = profilSemasi.properties[alan];
      // Ş13 isleme_sartlari dizi alanıdır (kapalı küme dizisi ya da bilinmiyor); diğerleri mantıksal
      expect(p.anyOf, alan).toEqual([alan === "isleme_sartlari" ? { $ref: "#/$defs/IslemeSartlari" } : { type: "boolean" }, { $ref: "#/$defs/Bilinmiyor" }]);
      expect(p.description, alan).toBe(PROFIL_ACIKLAMALARI[alan]); // JSON Şema ↔ sabit
      expect(ProjeProfili.shape[alan].description, alan).toBe(PROFIL_ACIKLAMALARI[alan]); // zod ↔ sabit
      expect(PROFIL_ACIKLAMALARI[alan].length, alan).toBeGreaterThan(200); // hukuki çerçeve yazılı (kısa etiket değil)
    }
    // iniş incelemesi: eski iki alan — JSON Şema ↔ zod ↔ sabit aynı, tür DEĞİŞMEDİ (mantıksal ya da bilinmiyor), açıklama aracılık × B2C ilişkisini söyler
    for (const alan of ["b2c_satis", "aracilik_hizmeti"] as const) {
      const p = profilSemasi.properties[alan];
      expect(p.anyOf, alan).toEqual([{ type: "boolean" }, { $ref: "#/$defs/Bilinmiyor" }]);
      expect(p.description, alan).toBe(PROFIL_ACIKLAMALARI[alan]);
      expect(ProjeProfili.shape[alan].description, alan).toBe(PROFIL_ACIKLAMALARI[alan]);
      expect(PROFIL_ACIKLAMALARI[alan].length, alan).toBeGreaterThan(200);
      expect(PROFIL_ACIKLAMALARI[alan], alan).toContain(alan === "b2c_satis" ? "aracilik_hizmeti" : "b2c_satis"); // iki alan birbirini anar
      expect(PROFIL_ACIKLAMALARI[alan], alan).toContain("6502 m.48"); // {aracilik_hizmeti: true, b2c_satis: false} ⇒ aracılık sistemi kuralı neden dönmez
      expect(PROFIL_ACIKLAMALARI[alan], alan).toContain("bilinmiyor");
    }
    // Ş5: Sektor enumu DEĞİŞMEDİ, yalnız açıklama eklendi; iki tarafta aynı metin
    expect(profilSemasi.$defs.Sektor.description).toBe(SEKTOR_ACIKLAMASI);
    expect(Sektor.description).toBe(SEKTOR_ACIKLAMASI);
    expect(profilSemasi.$defs.Sektor.enum).toEqual(["e_ticaret", "fintech_odeme", "bankacilik", "saglik", "kamu", "egitim", "oyun", "saas", "diger"]);
  });

  test("her_zaman_tetigi_sema_dali: Tetik'in sekizinci dalı, kapalı nesne, yalnız sabit true", () => {
    expect(kuralSemasi.$defs.HerZamanTetigi).toMatchObject({ type: "object", additionalProperties: false, required: ["her_zaman"], properties: { her_zaman: { const: true } } });
    expect(Object.keys(kuralSemasi.$defs.HerZamanTetigi.properties)).toEqual(["her_zaman"]);
    const dallar: string[] = kuralSemasi.$defs.Tetik.anyOf.map((d: Json) => d.$ref.split("/").pop());
    expect(dallar).toEqual(["TumTetigi", "HerhangiTetigi", "DegilTetigi", "EsitlikTetigi", "IcindeTetigi", "BuyukEsitTetigi", "KucukTetigi", "HerZamanTetigi"]);
    // her_zaman bir PROFİL ALANI değildir: ne profilde ne ProfilAlani'nda yer alır
    expect(PROFIL_ALANLARI).not.toContain("her_zaman");
    expect(ikisi(ajvProfil, ProjeProfili, { her_zaman: true })).toEqual({ ajv: false, zod: false });
  });

  test("ulke_kodlari_ayni_resmi_liste", () => {
    // ISO 3166-1 alpha-2: resmî atanmış 249 kod; JSON Şema ve zod AYNI listeyi (aynı sırada) kullanır.
    expect(profilSemasi.$defs.UlkeKodu.enum).toEqual([...ULKE_KODLARI]);
    expect(ULKE_KODLARI.length).toBe(249);
    expect(new Set(ULKE_KODLARI).size).toBe(249);
    expect([...ULKE_KODLARI]).toEqual([...ULKE_KODLARI].sort());
    for (const kod of ULKE_KODLARI) expect(kod).toMatch(/^[A-Z]{2}$/);
    for (const kod of ["TR", "DE", "US", "CN", "GB", "FR", "AX", "SS", "CW", "SX", "BQ", "PS", "ME", "RS", "TL"]) expect(ULKE_KODLARI).toContain(kod);
    // atanmamış, kullanıcı atamalı ve eski kodlar yok
    for (const kod of ["ZZ", "XX", "XK", "AA", "QQ", "UK", "EU", "UN", "AN", "CS", "YU", "SU", "DD", "BU", "TP", "ZR", "FX"]) expect(ULKE_KODLARI).not.toContain(kod);

    // iki doğrulayıcı da aynı belgeleri kabul/reddeder: 26×26 olası iki harfli kodun HEPSİ (büyük harf) + küçük/tek/üç harf
    const harfler = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    let kabul = 0;
    for (const a of harfler) {
      for (const b of harfler) {
        const kod = a + b;
        const beklenen = (ULKE_KODLARI as readonly string[]).includes(kod);
        const profil = { sunucu_ulkeleri: [kod] };
        const tetik = { alan: "kullanici_ulkeleri", icinde: [kod] };
        expect({ kod, ...ikisi(ajvProfil, ProjeProfili, profil) }).toEqual({ kod, ajv: beklenen, zod: beklenen });
        expect({ kod, ...ikisi(ajvTetik, Tetik, tetik) }).toEqual({ kod, ajv: beklenen, zod: beklenen });
        if (beklenen) kabul++;
      }
    }
    expect(kabul).toBe(249);
    for (const kod of ["tr", "Tr", "tR", "T", "TUR", "", " TR", "TR ", "TR\n", "T R", "T1", "1T", "İT", 1, null]) {
      expect({ kod, ...ikisi(ajvProfil, ProjeProfili, { kullanici_ulkeleri: [kod] }) }).toEqual({ kod, ajv: false, zod: false });
    }
  });

  test("donen_durumlar_taslak_haric_hepsi", () => {
    // Yükümlülük olarak dönebilen durumlar (spec §5.1): taslak asla dönmez.
    expect([...DONEN_DURUMLAR]).toEqual(KURAL_DURUMLARI.filter((d) => d !== "taslak"));
    expect(DONEN_DURUMLAR).not.toContain("taslak");
    expect(DONEN_DURUMLAR.length).toBe(KURAL_DURUMLARI.length - 1);
    for (const d of DONEN_DURUMLAR) expect(kuralSemasi.properties.durum.enum).toContain(d);
  });

  test("tek_ajv_yapilandirmasi_kullanilir", () => {
    // Ajv ayarları ve şema yükleme YALNIZ scripts/kurallar-ajv.mjs içindedir; derleyici ve testler onu paylaşır (ayrı kopya yok).
    for (const yol of [join(GATEWAY, "scripts", "kurallar.mjs"), join(GATEWAY, "test", "uyum", "yardimci.ts"), join(GATEWAY, "test", "uyum", "esdegerlik.test.ts"), join(GATEWAY, "test", "uyum", "kurallar-derleyici.test.ts")]) {
      const metin = readFileSync(yol, "utf-8");
      expect(metin, yol).not.toMatch(/new\s+Ajv2020\s*\(/);
      expect(metin, yol).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+["']ajv/m); // ajv'yi doğrudan içe aktarmak yok (yalnız `import type` olabilir)
    }
    expect(readFileSync(join(GATEWAY, "scripts", "kurallar.mjs"), "utf-8")).toContain('from "./kurallar-ajv.mjs"');
    expect(readFileSync(join(GATEWAY, "scripts", "kurallar-ajv.mjs"), "utf-8").match(/new Ajv2020\(/g)?.length).toBe(1);
  });

  test("kural_alanlari_ve_enumlari", () => {
    expect(kuralSemasi.$defs.Alan.enum).toEqual([...KURAL_ALANLARI]);
    expect(kuralSemasi.properties.durum.enum).toEqual([...KURAL_DURUMLARI]);
    expect(kuralSemasi.properties.celiski_taramasi.enum).toEqual([...CELISKI_TARAMALARI]);
    expect(kuralSemasi.$defs.Dayanak.properties.dogrulama_kaynagi.enum).toEqual([...DOGRULAMA_KAYNAKLARI, null]);
    expect(kuralSemasi.properties.veri_yeri_etkisi.enum).toEqual([...VERI_YERLERI.filter((v) => v !== "belirlenemedi"), null]);
    expect(kuralSemasi.$defs.SayisalAlan.enum).toEqual([...SAYISAL_ALANLAR]);
    expect(kuralSemasi.$defs.Is.enum).toEqual([...ISLER]);
  });

  test("zorunlu_anahtarlar_ve_kapali_nesneler", () => {
    // isteğe bağlı alanlar (atlanabilir): kural `istisnalar`, `terfi_kilidi` (R2 I-4) ve `kart`, dayanak `tertip` ve `resmi_link`, kart `sinama`, `acik` ve `yanilgi`; geri kalan her alan zorunludur
    const kuralIsteBagli = ["istisnalar", "terfi_kilidi", "kart"];
    const dayanakIsteBagli = ["tertip", "resmi_link"];
    const kartIsteBagli = ["sinama", "acik", "yanilgi"];
    expect([...kuralSemasi.required].sort()).toEqual(Object.keys(Kural.shape).filter((a) => !kuralIsteBagli.includes(a)).sort());
    expect(Object.keys(kuralSemasi.properties).sort()).toEqual(Object.keys(Kural.shape).sort());
    expect([...kuralSemasi.$defs.Dayanak.required].sort()).toEqual(Object.keys(Dayanak.shape).filter((a) => !dayanakIsteBagli.includes(a)).sort());
    expect(Object.keys(kuralSemasi.$defs.Dayanak.properties).sort()).toEqual(Object.keys(Dayanak.shape).sort());
    expect([...kuralSemasi.$defs.Istisna.required].sort()).toEqual(Object.keys(Istisna.shape).sort());
    expect(Object.keys(kuralSemasi.$defs.Istisna.properties).sort()).toEqual(Object.keys(Istisna.shape).sort());
    expect([...kuralSemasi.$defs.Parametre.required].sort()).toEqual(Object.keys(Parametre.shape).sort());
    expect([...kuralSemasi.$defs.Kart.required].sort()).toEqual(Object.keys(KuralKarti.shape).filter((a) => !kartIsteBagli.includes(a)).sort());
    expect(Object.keys(kuralSemasi.$defs.Kart.properties).sort()).toEqual(Object.keys(KuralKarti.shape).sort());
    for (const ad of ["Dayanak", "Istisna", "Parametre", "CeliskiNotu", "Kart", "TumTetigi", "HerhangiTetigi", "DegilTetigi", "EsitlikTetigi", "BuyukEsitTetigi", "KucukTetigi", "HerZamanTetigi"]) {
      expect(kuralSemasi.$defs[ad].additionalProperties, ad).toBe(false);
    }
    expect(kuralSemasi.additionalProperties).toBe(false);
  });
});

// --- 2) elle seçilmiş sınır belgeleri --------------------------------------------------------------------------------

describe("kural belgeleri", () => {
  test("fiksturler_ikisinde_de_gecer", () => {
    for (const kural of KURAL_ORNEKLERI) expect(ikisi(ajvKural, Kural, kural), kural.kimlik).toEqual({ ajv: true, zod: true });
  });

  test("tek_noktadan_bozma_ikisinde_de_ayni_sonucu_verir", () => {
    const JUNK: unknown[] = [null, true, false, 0, 1, -1, 1.5, "", "x", [], {}, [1], { a: 1 }];
    let reddedilen = 0;
    let toplam = 0;
    const karsilastir = (doc: unknown, aciklama: string) => {
      const s = ikisi(ajvKural, Kural, doc);
      expect(s, aciklama).toEqual({ ajv: s.ajv, zod: s.ajv });
      toplam++;
      if (!s.ajv) reddedilen++;
    };
    for (const taban of KURAL_ORNEKLERI) {
      for (const anahtar of Object.keys(taban)) {
        const eksik = klon(taban);
        delete eksik[anahtar];
        karsilastir(eksik, `${taban.kimlik}: ${anahtar} silindi`);
        for (const v of JUNK) {
          const bozuk = klon(taban);
          bozuk[anahtar] = v;
          karsilastir(bozuk, `${taban.kimlik}: ${anahtar}=${JSON.stringify(v)}`);
        }
      }
      karsilastir({ ...klon(taban), ek_alan: 1 }, "bilinmeyen üst alan");

      // iç nesneler: dayanak, parametre, çelişki notu, istisna, kart
      for (const [nesneYolu, nesne] of [
        ["dayanaklar", taban.dayanaklar[0]],
        ["parametreler", taban.parametreler[0]],
        ["celiski_notu", taban.celiski_notu],
        ["istisnalar", taban.istisnalar?.[0]],
        ["kart", taban.kart],
      ] as const) {
        if (nesne === undefined || nesne === null) continue;
        const dizi = Array.isArray(taban[nesneYolu]);
        for (const anahtar of Object.keys(nesne)) {
          const yer = (doc: Json) => (dizi ? doc[nesneYolu][0] : doc[nesneYolu]);
          const eksik = klon(taban);
          delete yer(eksik)[anahtar];
          karsilastir(eksik, `${taban.kimlik}: ${nesneYolu}.${anahtar} silindi`);
          for (const v of JUNK) {
            const bozuk = klon(taban);
            yer(bozuk)[anahtar] = v;
            karsilastir(bozuk, `${taban.kimlik}: ${nesneYolu}.${anahtar}=${JSON.stringify(v)}`);
          }
        }
        const fazla = klon(taban);
        (dizi ? fazla[nesneYolu][0] : fazla[nesneYolu]).ek_alan = 1;
        karsilastir(fazla, `${taban.kimlik}: ${nesneYolu} bilinmeyen alan`);
      }
    }
    expect(toplam).toBeGreaterThan(300);
    expect(reddedilen).toBeGreaterThan(200); // test boş değil: çoğu bozma gerçekten reddedilir
  });

  // alan → [değer, beklenen]
  const SINIRLAR: Record<string, Array<[unknown, boolean]>> = {
    kimlik: [["a.b", true], ["kvkk.yurt_disi.x_1", true], ["a", false], ["A.b", false], ["a.b\n", false], ["a..b", false], [".a.b", false], ["a.b.", false], ["ğ.b", false], ["a-b.c", false], ["", false], [1, false]],
    surum: [[1, true], [2, true], [9007199254740991, true], [0, false], [-1, false], [1.5, false], [1e300, false], [9007199254740992, false], ["1", false], [null, false]],
    baslik: [["x", true], ["", false], [null, false]],
    alan: [["kvkk", true], ["bankacilik", true], ["vergi", false], ["", false], [null, false]],
    durum: [["taslak", true], ["hukukcu_onayli", true], ["onayli", false], [null, false]],
    veri_yeri_etkisi: [[null, true], ["serbest", true], ["kosullu", true], ["yurt_ici_zorunlu", true], ["belirlenemedi", false], ["", false]],
    lisans_gerektirir: [[true, true], [false, true], [null, false], ["false", false], [0, false]],
    celiski_taramasi: [["yapildi", true], ["kismi", true], ["yapilmadi", true], ["bilinmiyor", false], [null, false]],
    ilgili: [[[], true], [["a.b", "c.d"], true], [["a"], false], [[1], false], [null, false]],
    parametreler: [[[], true], [[{ ad: "x", deger: 1, birim: null, olcum_baslangici: null }], true], [[{ ad: "X", deger: 1, birim: null, olcum_baslangici: null }], false], [[{ ad: "x", deger: null, birim: null, olcum_baslangici: null }], false], [[{ ad: "x", deger: [1], birim: null, olcum_baslangici: null }], false], [[{ ad: "x", deger: "metin", birim: "gun", olcum_baslangici: "t" }], true], [[{ ad: "x", deger: true, birim: 1, olcum_baslangici: null }], false]],
    dayanaklar: [[[], false]],
    celiski_notu: [[null, true], [{ not: "x", tr_uri: [] }, true], [{ not: "x", tr_uri: ["tr://kanun/1"] }, true], [{ not: "", tr_uri: [] }, false], [{ not: "x", tr_uri: ["http://x"] }, false], [{ not: "x" }, false], [{ tr_uri: [] }, false], [{ not: "x", tr_uri: [], z: 1 }, false]],
  };

  test("kural_alanlari_sinir_degerleri", () => {
    for (const [alan, durumlar] of Object.entries(SINIRLAR)) {
      for (const [deger, beklenen] of durumlar) {
        const doc = klon(KURAL_ORNEKLERI[1]);
        if (alan === "celiski_notu") doc.celiski_taramasi = "yapildi"; // not yalnız tarama yapıldıysa anlamlı; çapraz kural ayrı testte
        doc[alan] = deger;
        expect({ alan, deger, ...ikisi(ajvKural, Kural, doc) }).toEqual({ alan, deger, ajv: beklenen, zod: beklenen });
      }
    }
  });

  const DAYANAK_SINIRLARI: Record<string, Array<[unknown, boolean]>> = {
    tr_uri: [["tr://kanun/6698/m9/f4", true], ["tr://x", true], ["tr://", false], ["tr:// x", false], ["tr://a b", false], ["tr://a\nb", false], ["http://x", false], ["TR://x", false], ["", false], [null, false]],
    alinti: [["a", true], ["a".repeat(300), true], ["a".repeat(301), false], ["😀".repeat(300), true], ["😀".repeat(301), false], ["ç".repeat(300), true], ["", false], [null, false], [300, false]],
    metin_sha256: [[null, true], ["a".repeat(64), true], ["0123456789abcdef".repeat(4), true], ["a".repeat(63), false], ["a".repeat(65), false], ["A".repeat(64), false], ["g".repeat(64), false], [`${"a".repeat(64)}\n`, false], ["", false]],
    dogrulama_tarihi: [[null, true], ["2026-12-20", true], ["1000-01-01", true], ["9999-12-31", true], ["0999-01-01", false], ["2026-13-01", false], ["2026-00-10", false], ["2026-12-32", false], ["2026-12-00", false], ["2026-1-01", false], ["2026-12-20\n", false], [" 2026-12-20", false], ["20261220", false], ["", false], [20261220, false]],
    dogrulama_kaynagi: [[null, true], ["arsiv_tohum", true], ["mevzuat_gov", true], ["bedesten", true], ["kvkk", true], ["web", false], ["", false]],
  };

  test("dayanak_sinir_degerleri", () => {
    const taban = klon(KURAL_ORNEKLERI[1].dayanaklar[0]);
    expect(ikisi(ajvDayanak, Dayanak, taban)).toEqual({ ajv: true, zod: true });
    for (const [alan, durumlar] of Object.entries(DAYANAK_SINIRLARI)) {
      for (const [deger, beklenen] of durumlar) {
        const doc = { ...klon(taban), [alan]: deger };
        const metin = typeof deger === "string" && deger.length > 40 ? `${deger.slice(0, 12)}…(${[...deger].length})` : deger;
        expect({ alan, deger: metin, ...ikisi(ajvDayanak, Dayanak, doc) }).toEqual({ alan, deger: metin, ajv: beklenen, zod: beklenen });
      }
    }
  });

  // isteğe bağlı alanlar (I-1): tertip ve resmi_link. Atlanabilir (taban belgede yok); yazılırsa deseni tutmalı. resmi_link yalnız https + mevzuat.gov.tr (www dâhil), görünür ASCII, ≤ 500.
  const RESMI_ON = "https://www.mevzuat.gov.tr/";
  const DAYANAK_ISTEGE_BAGLI_SINIRLARI: Record<string, Array<[unknown, boolean]>> = {
    tertip: [["5", true], ["3", true], ["1", true], ["12", true], ["99", true], ["0", false], ["05", false], ["100", false], ["", false], ["5\n", false], [" 5", false], ["5 ", false], ["a", false], ["٥", false], [5, false], [null, false], [["5"], false]],
    resmi_link: [
      ["https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5", true],
      ["https://mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5", true],
      [RESMI_ON, true],
      [`${RESMI_ON}${"a".repeat(500 - RESMI_ON.length)}`, true],
      [`${RESMI_ON}${"a".repeat(501 - RESMI_ON.length)}`, false],
      ["http://www.mevzuat.gov.tr/x", false],
      ["https://mevzuat.gov.tr", false],
      ["https://www.mevzuat.gov.tr", false],
      ["https://www.mevzuat.gov.tr?x=1", false],
      ["https://mevzuat.gov.tr.evil.com/x", false],
      ["https://evilmevzuat.gov.tr/x", false],
      ["https://sub.mevzuat.gov.tr/x", false],
      ["https://www.mevzuat.gov.tr@evil.com/x", false],
      ["https://user@www.mevzuat.gov.tr/x", false],
      ["https://www.mevzuat.gov.tr:443/x", false],
      ["https://www.mevzuat.gov.tr\\@evil.com/x", false],
      ["https://MEVZUAT.gov.tr/x", false],
      ["https://www.mevzuat.gov.tr/a b", false],
      ["https://www.mevzuat.gov.tr/a\n", false],
      ["https://www.mevzuat.gov.tr/a\tb", false],
      ["https://www.mevzuat.gov.tr/ç", false],
      ["https://www.mevzuat.gov.tr/\u200b", false],
      ["//www.mevzuat.gov.tr/x", false],
      ["www.mevzuat.gov.tr/x", false],
      [" https://www.mevzuat.gov.tr/x", false],
      ["https://example.com/", false],
      ["", false],
      [null, false],
      [1, false],
    ],
  };

  test("dayanak_istege_bagli_alanlari_tertip_ve_resmi_link", () => {
    const taban = klon(KURAL_ORNEKLERI[1].dayanaklar[0]);
    expect("tertip" in taban || "resmi_link" in taban).toBe(false); // taban belgede yok: alanlar atlanabilir
    for (const [alan, durumlar] of Object.entries(DAYANAK_ISTEGE_BAGLI_SINIRLARI)) {
      for (const [deger, beklenen] of durumlar) {
        const doc = { ...klon(taban), [alan]: deger };
        const metin = typeof deger === "string" && deger.length > 40 ? `${deger.slice(0, 40)}…(${[...deger].length})` : deger;
        expect({ alan, deger: metin, ...ikisi(ajvDayanak, Dayanak, doc) }).toEqual({ alan, deger: metin, ajv: beklenen, zod: beklenen });
      }
    }
    // ikisi birlikte; ve alan eklenince diğer zorunlu alanların hâlâ zorunlu olduğu
    expect(ikisi(ajvDayanak, Dayanak, { ...klon(taban), tertip: "5", resmi_link: `${RESMI_ON}x` })).toEqual({ ajv: true, zod: true });
    const eksik = { ...klon(taban), tertip: "5" } as Json;
    delete eksik.metin_sha256;
    expect(ikisi(ajvDayanak, Dayanak, eksik)).toEqual({ ajv: false, zod: false });
  });

  test("terfi_kilidi_sinir_degerleri (R2 I-4): yalnız `true` geçerli; false/metin/sayı/null reddedilir; atlanabilir (zod ↔ JSON Şema)", () => {
    for (const kural of KURAL_ORNEKLERI) {
      for (const [ad, deger, beklenen] of [["true", true, true], ["false", false, false], ["metin", "true", false], ["bir", 1, false], ["sifir", 0, false], ["null", null, false], ["dizi", [true], false], ["nesne", {}, false]] as const) {
        const doc = { ...klon(kural), terfi_kilidi: deger };
        expect({ kural: kural.kimlik, ad, ...ikisi(ajvKural, Kural, doc) }).toEqual({ kural: kural.kimlik, ad, ajv: beklenen, zod: beklenen });
      }
      const yok = klon(kural);
      delete yok.terfi_kilidi;
      expect({ kural: kural.kimlik, ...ikisi(ajvKural, Kural, yok) }).toEqual({ kural: kural.kimlik, ajv: true, zod: true });
    }
  });

  test("istisnalar_sinir_degerleri", () => {
    const dayanak = klon(KURAL_ORNEKLERI[1].dayanaklar[0]);
    const istisna = { dayanak, ozet: "TEST istisna özeti" };
    const durumlar: Array<[string, unknown, boolean]> = [
      ["bos_dizi", [], true],
      ["bir_istisna", [istisna], true],
      ["iki_istisna", [istisna, { ...istisna, ozet: "ikinci" }], true],
      ["tertipli_resmi_linkli_dayanak", [{ ...istisna, dayanak: { ...dayanak, tertip: "5", resmi_link: `${RESMI_ON}x` } }], true],
      ["bos_ozet", [{ ...istisna, ozet: "" }], false],
      ["yalniz_bosluk_ozet", [{ ...istisna, ozet: " \u200b\n" }], false],
      ["ozet_yok", [{ dayanak }], false],
      ["dayanak_yok", [{ ozet: "x" }], false],
      ["fazla_alan", [{ ...istisna, ek: 1 }], false],
      ["dayanak_eksik_alanli", [{ ...istisna, dayanak: { ...dayanak, alinti: undefined } }], false],
      ["dayanak_fazla_alanli", [{ ...istisna, dayanak: { ...dayanak, ek: 1 } }], false],
      ["dayanak_gecersiz_tertip", [{ ...istisna, dayanak: { ...dayanak, tertip: "0" } }], false],
      ["dayanak_gecersiz_resmi_link", [{ ...istisna, dayanak: { ...dayanak, resmi_link: "https://example.com/" } }], false],
      ["dayanak_dizi", [{ ...istisna, dayanak: [dayanak] }], false],
      ["null", null, false],
      ["nesne", {}, false],
      ["metin", "x", false],
      ["null_oge", [null], false],
    ];
    for (const kural of KURAL_ORNEKLERI) {
      for (const [ad, deger, beklenen] of durumlar) {
        const doc = { ...klon(kural), istisnalar: JSON.parse(JSON.stringify(deger ?? null)) };
        // JSON.stringify `undefined` alanları atar: "dayanak_eksik_alanli" gerçekten eksik alan üretir
        expect({ kural: kural.kimlik, ad, ...ikisi(ajvKural, Kural, doc) }).toEqual({ kural: kural.kimlik, ad, ajv: beklenen, zod: beklenen });
      }
      // istisnalar atlanabilir
      const yok = klon(kural);
      delete yok.istisnalar;
      expect({ kural: kural.kimlik, ...ikisi(ajvKural, Kural, yok) }).toEqual({ kural: kural.kimlik, ajv: true, zod: true });
    }
  });

  test("kart_sinir_degerleri: uzunluklar kod noktasıdır; isler 1–4 değerli, tekrarsız, kapalı liste; bilinmeyen alan ve kanıtsız yanılgı yok", () => {
    const KART: Json = ISTISNALI_KURAL.kart;
    const dene = (ad: string, kart: unknown, beklenen: boolean) => expect({ ad, ...ikisi(ajvKural, Kural, { ...klon(ISTISNALI_KURAL), kart }) }).toEqual({ ad, ajv: beklenen, zod: beklenen });
    /** Kartın bir alanını (`yanilgi.kanit` gibi iç alan da olabilir) değiştirir; `undefined` alanı siler (`klon` JSON'dur). */
    const kartla = (alan: string, deger: unknown): Json => {
      const kart = klon(KART);
      const [ust, ic] = alan.split(".") as [string, string?];
      if (ic === undefined) kart[ust] = deger;
      else kart[ust][ic] = deger;
      return klon(kart);
    };

    for (const [alan, sinir] of Object.entries({ adim: 220, dayanak: 300, sinama: 160, acik: 160, "yanilgi.yanlis": 160, "yanilgi.kanit": 200 })) {
      dene(`${alan}: ${sinir}`, kartla(alan, "😀".repeat(sinir)), true);
      dene(`${alan}: ${sinir + 1}`, kartla(alan, "😀".repeat(sinir + 1)), false);
      for (const deger of ["", " \u200b", null, 1]) dene(`${alan}: ${JSON.stringify(deger)}`, kartla(alan, deger), false);
    }

    for (const is of ISLER) dene(`isler: ${is}`, kartla("isler", [is]), true);
    dene("isler: 0 değer", kartla("isler", []), false);
    dene("isler: 4 değer", kartla("isler", ISLER.slice(0, 4)), true);
    dene("isler: 5 değer", kartla("isler", ISLER.slice(0, 5)), false);
    dene("isler: tekrar", kartla("isler", ["silme", "saklama", "silme"]), false);
    for (const deger of ["uyelik", "Silme", "bilinmiyor", null]) dene(`isler: ${deger}`, kartla("isler", ["silme", deger]), false);
    dene("isler: dizi değil", kartla("isler", "silme"), false);

    for (const alan of ["isler", "adim", "dayanak", "yanilgi.yanlis", "yanilgi.belirti", "yanilgi.kanit"]) dene(`${alan} yok`, kartla(alan, undefined), false);
    for (const alan of ["sinama", "acik", "yanilgi"]) dene(`${alan} yok`, kartla(alan, undefined), true);
    for (const alan of ["ek_alan", "yanilgi.ek_alan"]) dene(alan, kartla(alan, 1), false);
    dene("belirti: iç içe tetik", kartla("yanilgi.belirti", { tum: [{ kisisel_veri: true }, { alan: "isleme_sartlari", icinde: ["sozlesme"] }] }), true);
    dene("belirti: tetik değil", kartla("yanilgi.belirti", { kisisel_veri: "bilinmiyor" }), false);

    dene("kart yok", undefined, true);
    for (const deger of [null, [], "x", {}]) dene(`kart: ${JSON.stringify(deger)}`, deger, false);
  });

  test("parametre_ad_ve_deger_sinirlari", () => {
    const taban = { ad: "bildirim_suresi", deger: 5, birim: "is_gunu", olcum_baslangici: null };
    expect(ikisi(ajvParametre, Parametre, taban)).toEqual({ ajv: true, zod: true });
    for (const [ad, beklenen] of [["a", true], ["a_1", true], ["A", false], ["a b", false], ["", false], ["a\n", false], ["ğ", false]] as const) {
      expect({ ad, ...ikisi(ajvParametre, Parametre, { ...taban, ad }) }).toEqual({ ad, ajv: beklenen, zod: beklenen });
    }
    for (const [deger, beklenen] of [[5, true], [0, true], [-2.5, true], ["x", true], [true, true], [false, true], [null, false], [[], false], [{}, false]] as const) {
      expect({ deger, ...ikisi(ajvParametre, Parametre, { ...taban, deger }) }).toEqual({ deger, ajv: beklenen, zod: beklenen });
    }
  });

  test("celiski_notu_yalniz_tarama_yapildiysa", () => {
    const not = { not: "TEST notu", tr_uri: ["tr://kurul/2024-1"] };
    const durumlar: Array<[string, string, unknown, boolean]> = [
      ["yapildi + not", "yapildi", not, true],
      ["yapildi + null", "yapildi", null, true],
      ["kismi + not", "kismi", not, true],
      ["kismi + null", "kismi", null, true],
      ["kismi + bos not", "kismi", { not: "", tr_uri: [] }, false],
      ["yapilmadi + null", "yapilmadi", null, true],
      ["yapilmadi + not", "yapilmadi", not, false],
      ["yapilmadi + bos not", "yapilmadi", { not: "", tr_uri: [] }, false],
    ];
    for (const kural of KURAL_ORNEKLERI) {
      for (const [ad, tarama, notu, beklenen] of durumlar) {
        const doc = { ...klon(kural), celiski_taramasi: tarama, celiski_notu: notu };
        expect({ kural: kural.kimlik, ad, ...ikisi(ajvKural, Kural, doc) }).toEqual({ kural: kural.kimlik, ad, ajv: beklenen, zod: beklenen });
      }
    }
    // tarama değeri geçersizse (enum dışı) çapraz kural değil enum reddeder; iki doğrulayıcı aynı
    const bozuk = { ...klon(KURAL_ORNEKLERI[1]), celiski_taramasi: "belki", celiski_notu: not };
    expect(ikisi(ajvKural, Kural, bozuk)).toEqual({ ajv: false, zod: false });
  });

  test("metin_alanlari_yalniz_bosluktan_olusamaz", () => {
    // Yalnız boşluk (JS \s) ya da yalnız sıfır genişlikli karakterler (U+200B, U+2060, U+180E, U+FEFF) görünür metin sayılmaz
    const BOSLUKLAR = ["", " ", "   ", "\t", "\n", "\r\n", "\u00a0", "\u2003", "\u3000", "\ufeff", " \t\n ", "\u200b", "\u2060", "\u180e", "\u200b\u2060\u180e\ufeff", " \u200b \u2060\t\u180e\n\ufeff ", "\u200b".repeat(50)];
    // görünür bir karakter varsa (sıfır genişlikli olanlar etrafında bile) metin geçerlidir; U+200C/U+200D (ZWNJ/ZWJ) kelime içinde anlamlıdır ve listede değildir
    const GECERLI = ["x", " x ", "\tx\n", "ğ", "0", "\u200bx", "x\u2060", "\u180e\u200b-\ufeff", "\u200c", "\u200d", "\u00ad", "\u2800"];
    const yerler: Array<[string, (doc: Json, v: string) => void]> = [
      ["baslik", (d, v) => (d.baslik = v)],
      ["yukumluluk", (d, v) => (d.yukumluluk = v)],
      ["alinti", (d, v) => (d.dayanaklar[0].alinti = v)],
      ["celiski_notu.not", (d, v) => { d.celiski_taramasi = "yapildi"; d.celiski_notu = { not: v, tr_uri: [] }; }],
    ];
    for (const [yer, yaz] of yerler) {
      for (const v of BOSLUKLAR) {
        const doc = klon(KURAL_ORNEKLERI[1]);
        yaz(doc, v);
        expect({ yer, v, ...ikisi(ajvKural, Kural, doc) }).toEqual({ yer, v, ajv: false, zod: false });
      }
      for (const v of GECERLI) {
        const doc = klon(KURAL_ORNEKLERI[1]);
        yaz(doc, v);
        expect({ yer, v, ...ikisi(ajvKural, Kural, doc) }).toEqual({ yer, v, ajv: true, zod: true });
      }
    }
  });

  test("kok_deger_nesne_olmalidir", () => {
    for (const doc of [null, [], "kural", 1, true]) expect(ikisi(ajvKural, Kural, doc)).toEqual({ ajv: false, zod: false });
  });
});

describe("tetik belgeleri", () => {
  const GECERLI: Json[] = [
    { kisisel_veri: true },
    { kisisel_veri: false },
    { sektor: "saglik" },
    { aktarim_dayanagi: "standart_sozlesme" },
    { calisan_sayisi: 50 },
    { yillik_bilanco_tl: 0.5 },
    { cocuk_kullanici: true },
    { log_tutma: false },
    // şema turu: yeni bool alanlar ve `her_zaman` (her zaman doğru; alan taşımaz)
    { odeme_hizmeti_sunma: true },
    { elektronik_para_ihraci: false },
    { banka_hizmet_saglayicisi: true },
    { kritik_altyapi: true },
    { siber_guvenlik_urun_hizmeti_sunma: false },
    { abonelik_modeli: true },
    { yurt_ici_aktarim: false },
    { alan: "isleme_sartlari", icinde: ["acik_riza", "mesru_menfaat"] },
    { alan: "isleme_sartlari", icinde: ["fiili_imkansizlik"] },
    { her_zaman: true },
    { degil: { her_zaman: true } },
    { tum: [{ her_zaman: true }] },
    { tum: [{ her_zaman: true }, { odeme_hizmeti_sunma: true }] },
    { herhangi: [{ her_zaman: true }, { kisisel_veri: true }] },
    { alan: "sektor", icinde: ["bankacilik", "fintech_odeme"] },
    { alan: "aktarim_dayanagi", icinde: ["acik_riza"] },
    { isletme_turu: "esnaf_serbest_meslek" },
    { alan: "isletme_turu", icinde: ["sirket", "tacir_sahis"] },
    { alan: "kullanici_ulkeleri", icinde: ["TR"] },
    { alan: "sunucu_ulkeleri", icinde: ["US", "CN"] },
    { alan: "ticari_ileti", icinde: ["sms"] },
    { alan: "calisan_sayisi", ">=": 50 },
    { alan: "yillik_bilanco_tl", "<": 1e9 },
    { alan: "calisan_sayisi", ">=": -1 },
    { degil: { kisisel_veri: true } },
    { degil: { degil: { sektor: "kamu" } } },
    { tum: [{ kisisel_veri: true }] },
    { herhangi: [{ kisisel_veri: true }, { odeme_alma: true }] },
    { tum: [{ kisisel_veri: true }, { herhangi: [{ degil: { sektor: "kamu" } }, { alan: "calisan_sayisi", ">=": 3 }] }] },
  ];
  const GECERSIZ: Json[] = [
    {}, null, [], "tum", 1, true,
    { tum: [] },
    { herhangi: [] },
    { tum: "x" },
    { tum: [{}] },
    { tum: [{ kisisel_veri: true }], herhangi: [{ kisisel_veri: true }] },
    { tum: [{ kisisel_veri: true }], ek: 1 },
    { degil: [] },
    { degil: null },
    { kisisel_veri: "true" },
    { kisisel_veri: null },
    { kisisel_veri: "bilinmiyor" },
    { sektor: "bilinmiyor" },
    { sektor: "uzay" },
    { aktarim_dayanagi: "bilinmiyor" },
    { aktarim_dayanagi: "yok" },
    { calisan_sayisi: "50" },
    { calisan_sayisi: "bilinmiyor" },
    { kisisel_veri: true, odeme_alma: true },
    // `her_zaman` yalnız sabit `true`: yanlış/başka değer, ek anahtar, `alan` ile karışım, bilinmiyor yok
    { her_zaman: false },
    { her_zaman: "true" },
    { her_zaman: 1 },
    { her_zaman: null },
    { her_zaman: [] },
    { her_zaman: {} },
    { her_zaman: "bilinmiyor" },
    { her_zaman: true, kisisel_veri: true },
    { her_zaman: true, ek: 1 },
    { her_zaman: true, alan: "sektor", icinde: ["kamu"] },
    { alan: "her_zaman", icinde: [true] },
    { tum: [{ her_zaman: false }] },
    { abonelik_modeli: "evet" },
    { yurt_ici_aktarim: "bilinmiyor" },
    { isleme_sartlari: ["acik_riza"] }, // dizi alanında eşitlik yok
    { isleme_sartlari: "acik_riza" },
    { alan: "isleme_sartlari", icinde: [] },
    { alan: "isleme_sartlari", icinde: ["riza"] },
    { alan: "isleme_sartlari", icinde: ["bilinmiyor"] },
    { alan: "isleme_sartlari", icinde: "acik_riza" },
    { alan: "abonelik_modeli", icinde: [true] },
    { odeme_hizmeti_sunma: "bilinmiyor" },
    { odeme_hizmeti_sunma: "true" },
    { elektronik_para_ihraci: 1 },
    { banka_hizmet_saglayicisi: null },
    { kritik_altyapi: "evet" },
    { siber_guvenlik_urun_hizmeti_sunma: [] },
    { alan: "kritik_altyapi", icinde: [true] },
    { alan: "odeme_hizmeti_sunma", ">=": 1 },
    { bilinmeyen_alan: true },
    { kullanici_ulkeleri: ["TR"] },
    { sunucu_ulkeleri: "TR" },
    { ticari_ileti: "sms" },
    { alan: "sektor" },
    { alan: "sektor", icinde: [] },
    { alan: "sektor", icinde: ["uzay"] },
    { alan: "sektor", icinde: "saglik" },
    { alan: "sektor", icinde: ["saglik"], ek: 1 },
    { alan: "kisisel_veri", icinde: [true] },
    { alan: "calisan_sayisi", icinde: [1] },
    { alan: "aktarim_dayanagi", icinde: ["bilinmiyor"] },
    { isletme_turu: "bilinmiyor" },
    { alan: "isletme_turu", icinde: [] },
    { alan: "isletme_turu", icinde: ["sirket", "bilinmiyor"] },
    { alan: "kullanici_ulkeleri", icinde: ["tr"] },
    { alan: "kullanici_ulkeleri", icinde: ["TUR"] },
    { alan: "sunucu_ulkeleri", icinde: ["US\n"] },
    { alan: "ticari_ileti", icinde: ["fax"] },
    { alan: "yok", icinde: ["x"] },
    { alan: "kisisel_veri", ">=": 1 },
    { alan: "sektor", "<": 1 },
    { alan: "calisan_sayisi", ">=": "50" },
    { alan: "calisan_sayisi", ">=": null },
    { alan: "calisan_sayisi", ">=": 1, "<": 2 },
    { alan: "calisan_sayisi", ">=": 1, icinde: [1] },
    { alan: "calisan_sayisi" },
    { ">=": 5 },
    { icinde: ["TR"] },
  ];

  test("tetik_sinir_belgeleri", () => {
    for (const doc of GECERLI) expect({ doc, ...ikisi(ajvTetik, Tetik, doc) }).toEqual({ doc, ajv: true, zod: true });
    for (const doc of GECERSIZ) expect({ doc, ...ikisi(ajvTetik, Tetik, doc) }).toEqual({ doc, ajv: false, zod: false });
  });

  // Her profil alanı için hangi tetik şekilleri vardır: bu tablo ELLE yazılıdır ve şema, zod ve TS tipiyle üç yönlü karşılaştırılır (yeni alan/şekil eklenince burası da güncellenmek zorundadır).
  const ESITLIK_ORNEKLERI = {
    sektor: "saglik",
    kisisel_veri: true,
    veri_isleme_rolu: "isleyen",
    ozel_nitelikli_veri: false,
    cocuk_kullanici: true,
    yurt_disi_aktarim: false,
    aktarim_dayanagi: "standart_sozlesme",
    odeme_alma: true,
    elektronik_ticaret: false,
    calisan_sayisi: 50,
    yillik_bilanco_tl: 2.5e8,
    kamu_kurumu_musterisi: true,
    log_tutma: false,
    b2c_satis: true,
    aracilik_hizmeti: false,
    dijital_icerik: true,
    aktarim_kurul_izni: true,
    odeme_hizmeti_sunma: true,
    elektronik_para_ihraci: false,
    banka_hizmet_saglayicisi: true,
    kritik_altyapi: false,
    siber_guvenlik_urun_hizmeti_sunma: true,
    abonelik_modeli: true,
    yurt_ici_aktarim: false,
    isletme_turu: "sirket",
  } as const satisfies Record<string, unknown>;
  const ICINDE_ORNEKLERI = {
    sektor: ["saglik", "bankacilik"],
    aktarim_dayanagi: ["acik_riza", "arizi"],
    kullanici_ulkeleri: ["TR", "DE"],
    sunucu_ulkeleri: ["US", "CN"],
    ticari_ileti: ["sms", "push", "mesajlasma_uygulamasi"],
    internet_hizmet_rolleri: ["yer_saglayici", "sosyal_ag_saglayici"],
    isleme_sartlari: ["acik_riza", "sozlesme", "hayati_menfaat"],
    isletme_turu: ["sirket", "tacir_sahis"],
  } as const satisfies Record<string, readonly unknown[]>;

  // Derleme zamanı: TS tipleri (EsitlikTetigi, IcindeTetigi, SAYISAL_ALANLAR) tablolarla aynı alan kümesidir.
  type EsitlikAnahtarlari = EsitlikTetigi extends infer T ? (T extends unknown ? keyof T : never) : never;
  const esitlikTipiTam: AyniKume<EsitlikAnahtarlari, keyof typeof ESITLIK_ORNEKLERI> = true;
  const icindeTipiTam: AyniKume<IcindeTetigi["alan"], keyof typeof ICINDE_ORNEKLERI> = true;

  test("tetik_sekilleri_kapsami_her_profil_alani_icin", () => {
    expect(esitlikTipiTam && icindeTipiTam).toBe(true);
    const esitlik = Object.keys(ESITLIK_ORNEKLERI);
    const icinde = Object.keys(ICINDE_ORNEKLERI);
    const sayisal: readonly string[] = SAYISAL_ALANLAR;

    // 1) şema tarafı: JSON Şemanın alan kümeleri tablolarla aynı
    expect(Object.keys(kuralSemasi.$defs.EsitlikTetigi.properties).sort()).toEqual([...esitlik].sort());
    const icindeAlanlari = kuralSemasi.$defs.IcindeTetigi.anyOf.flatMap((d: Json) => (d.properties.alan.const !== undefined ? [d.properties.alan.const] : d.properties.alan.enum));
    expect([...icindeAlanlari].sort()).toEqual([...icinde].sort());
    // Kural yazarının okuduğu tablo alanları «yalnız» diye sayar: eksik alan, geçerli bir tetiği yasak gösterir.
    const satir = readFileSync(join(GATEWAY, "..", "kurallar", "README.md"), "utf-8").split(/\r?\n/).find((s) => s.startsWith("| `{ alan: sunucu_ulkeleri, icinde:"))!;
    expect([...satir.slice(satir.indexOf("yalnız")).matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!).sort(), "kurallar/README.md").toEqual([...icinde].sort());
    expect(kuralSemasi.$defs.SayisalAlan.enum).toEqual([...sayisal]);

    // 2) her profil alanı en az bir tetik şekline sahip (hiçbir alan tetikte kullanılamaz kalmaz)
    for (const alan of PROFIL_ALANLARI) {
      expect({ alan, sekiller: [esitlik.includes(alan), icinde.includes(alan), sayisal.includes(alan)].some(Boolean) }).toEqual({ alan, sekiller: true });
    }
    // dizi alanları yalnız icinde ile, sayısal alanlar eşitlik ve karşılaştırmayla, kalanlar yalnız eşitlikle
    for (const alan of ["kullanici_ulkeleri", "sunucu_ulkeleri", "ticari_ileti", "internet_hizmet_rolleri", "isleme_sartlari"]) expect({ alan, esitlik: esitlik.includes(alan) }).toEqual({ alan, esitlik: false });
    for (const alan of ["calisan_sayisi", "yillik_bilanco_tl"]) expect({ alan, icinde: icinde.includes(alan), esitlik: esitlik.includes(alan) }).toEqual({ alan, icinde: false, esitlik: true });

    // 3) davranış: 15 alan × 4 şekil × geçerli ve geçersiz değerler, iki doğrulayıcıda beklenen sonuçla
    for (const alan of PROFIL_ALANLARI) {
      const e = ESITLIK_ORNEKLERI as Record<string, unknown>;
      const i = ICINDE_ORNEKLERI as Record<string, readonly unknown[]>;
      const durumlar: Array<[string, Json, boolean]> = [
        // eşitlik: yalnız skaler alanlarda ve alanın kendi değer kümesinden
        ["esitlik", { [alan]: e[alan] ?? "x" }, alan in e],
        ["esitlik_bilinmiyor", { [alan]: "bilinmiyor" }, false],
        ["esitlik_null", { [alan]: null }, false],
        ["esitlik_dizi", { [alan]: [] }, false],
        ["esitlik_nesne", { [alan]: {} }, false],
        // icinde
        ["icinde", { alan, icinde: i[alan] ?? ["x"] }, alan in i],
        ["icinde_tek_oge", { alan, icinde: [i[alan]?.[0] ?? "x"] }, alan in i],
        ["icinde_bos", { alan, icinde: [] }, false],
        ["icinde_bilinmiyor", { alan, icinde: ["bilinmiyor"] }, false],
        ["icinde_metin", { alan, icinde: "x" }, false],
        ["icinde_fazla_alan", { alan, icinde: i[alan] ?? ["x"], ek: 1 }, false],
        // sayısal karşılaştırma
        ["buyuk_esit", { alan, ">=": 5 }, sayisal.includes(alan)],
        ["kucuk", { alan, "<": 5 }, sayisal.includes(alan)],
        ["buyuk_esit_metin", { alan, ">=": "5" }, false],
        ["kucuk_null", { alan, "<": null }, false],
        ["aralik_tek_nesnede", { alan, ">=": 1, "<": 5 }, false],
      ];
      for (const [sekil, doc, beklenen] of durumlar) {
        expect({ alan, sekil, ...ikisi(ajvTetik, Tetik, doc) }).toEqual({ alan, sekil, ajv: beklenen, zod: beklenen });
      }
    }

    // 4) değer kümesi: eşitlik ve icinde değerleri alanın kümesinden olmalı (alan başına bir yanlış değer)
    const YANLIS_ESITLIK: Record<string, unknown[]> = {
      sektor: ["uzay", 1, true],
      aktarim_dayanagi: ["yok", true, "kurul_izni_ciddi_zarar"], // m.9/9 artık dayanak değil: ayrı boolean alan
      calisan_sayisi: ["50", true, null],
      yillik_bilanco_tl: ["1", false],
      kisisel_veri: ["true", 1, 0],
      veri_isleme_rolu: ["yok", "Sorumlu", true, 1, "bilinmiyor"],
      ozel_nitelikli_veri: ["evet"],
      cocuk_kullanici: [1],
      yurt_disi_aktarim: ["false"],
      odeme_alma: [null],
      elektronik_ticaret: ["x"],
      kamu_kurumu_musterisi: [[]],
      log_tutma: [{}],
      b2c_satis: ["evet", 1],
      aracilik_hizmeti: [null, "false"],
      dijital_icerik: [[], 0],
      aktarim_kurul_izni: ["izin", 1, "bilinmiyor"],
      odeme_hizmeti_sunma: ["evet", 1, "bilinmiyor", null],
      elektronik_para_ihraci: ["false", 0, [], "bilinmiyor"],
      banka_hizmet_saglayicisi: [{}, "true", "bilinmiyor"],
      kritik_altyapi: [null, "var", "bilinmiyor"],
      siber_guvenlik_urun_hizmeti_sunma: [1, "yok", "bilinmiyor"],
      abonelik_modeli: ["evet", 1, "bilinmiyor", null],
      yurt_ici_aktarim: ["false", null, "bilinmiyor", []],
      isletme_turu: ["ticaret_sirketi", "Sirket", true, null, "bilinmiyor", ["sirket"]],
    };
    for (const [alan, degerler] of Object.entries(YANLIS_ESITLIK)) {
      for (const deger of degerler) expect({ alan, deger, ...ikisi(ajvTetik, Tetik, { [alan]: deger }) }).toEqual({ alan, deger, ajv: false, zod: false });
    }
    const YANLIS_ICINDE: Record<string, unknown[]> = {
      sektor: ["uzay", "bilinmiyor", 1],
      aktarim_dayanagi: ["yok", "bilinmiyor", 1],
      kullanici_ulkeleri: ["tr", "ZZ", "XK", "TUR", 1],
      sunucu_ulkeleri: ["us", "ZZ", null],
      ticari_ileti: ["fax", "SMS", 1, "Push"],
      internet_hizmet_rolleri: ["sunucu", "Yer_Saglayici", "yer saglayici", 1, "bilinmiyor"],
      isleme_sartlari: ["riza", "Acik_Riza", "mesru menfaat", "meşru_menfaat", 1, "bilinmiyor"],
      isletme_turu: ["tacir", "esnaf", true, "bilinmiyor"],
    };
    for (const [alan, degerler] of Object.entries(YANLIS_ICINDE)) {
      for (const deger of degerler) {
        const doc = { alan, icinde: [ICINDE_ORNEKLERI[alan as keyof typeof ICINDE_ORNEKLERI][0], deger] }; // bir geçerli + bir geçersiz öğe: tek kötü öğe bile reddeder
        expect({ alan, deger, ...ikisi(ajvTetik, Tetik, doc) }).toEqual({ alan, deger, ajv: false, zod: false });
      }
    }
  });

  test("tetik_ozyinelemesi_derin_ve_genis_agaclarda_tutarli", () => {
    let agac: Json = { kisisel_veri: true };
    for (let i = 0; i < 30; i++) agac = i % 3 === 0 ? { degil: agac } : i % 3 === 1 ? { tum: [agac, { odeme_alma: true }] } : { herhangi: [{ sektor: "kamu" }, agac] };
    expect(ikisi(ajvTetik, Tetik, agac)).toEqual({ ajv: true, zod: true });
    // en derindeki yaprağı boz
    const bozuk = klon(agac);
    let d: Json = bozuk;
    for (;;) {
      const sonraki = d.degil ?? d.tum?.[0] ?? d.herhangi?.[1];
      if (sonraki === undefined) break;
      d = sonraki;
    }
    d.kisisel_veri = "evet";
    expect(ikisi(ajvTetik, Tetik, bozuk)).toEqual({ ajv: false, zod: false });
  });
});

describe("profil belgeleri", () => {
  test("profil_sinir_degerleri", () => {
    const SINIRLAR: Record<string, Array<[unknown, boolean]>> = {
      sektor: [["saglik", true], ["bilinmiyor", true], ["uzay", false], ["", false], [null, false], [1, false]],
      kisisel_veri: [[true, true], [false, true], ["bilinmiyor", true], ["true", false], [1, false], [null, false]],
      kullanici_ulkeleri: [[["TR"], true], [[], true], ["bilinmiyor", true], [["tr"], false], [["TUR"], false], [["T"], false], [[1], false], ["TR", false], [null, false], [["TR\n"], false]],
      aktarim_dayanagi: [["arizi", true], ["kamu_kurumlari_anlasmasi", true], ["bilinmiyor", true], ["yok", false], ["kurul_izni_ciddi_zarar", false], [null, false], [true, false]],
      ticari_ileti: [[["sms"], true], [["push", "mesajlasma_uygulamasi"], true], [[], true], ["bilinmiyor", true], [["fax"], false], [["Push"], false], ["sms", false], [[null], false]],
      internet_hizmet_rolleri: [[["yer_saglayici"], true], [["icerik_saglayici", "erisim_saglayici", "toplu_kullanim_saglayici", "sosyal_ag_saglayici"], true], [[], true], ["bilinmiyor", true], [["sunucu"], false], ["yer_saglayici", false], [[null], false], [[1], false], [null, false]],
      b2c_satis: [[true, true], [false, true], ["bilinmiyor", true], ["true", false], [1, false], [null, false]],
      aracilik_hizmeti: [[true, true], [false, true], ["bilinmiyor", true], ["evet", false], [0, false], [null, false]],
      dijital_icerik: [[true, true], [false, true], ["bilinmiyor", true], [[], false], [null, false]],
      aktarim_kurul_izni: [[true, true], [false, true], ["bilinmiyor", true], ["kurul", false], [1, false], [null, false]],
      odeme_hizmeti_sunma: [[true, true], [false, true], ["bilinmiyor", true], ["evet", false], [1, false], [null, false]],
      elektronik_para_ihraci: [[true, true], [false, true], ["bilinmiyor", true], ["true", false], [0, false], [null, false]],
      banka_hizmet_saglayicisi: [[true, true], [false, true], ["bilinmiyor", true], [[], false], [null, false]],
      kritik_altyapi: [[true, true], [false, true], ["bilinmiyor", true], ["var", false], [1, false], [null, false]],
      siber_guvenlik_urun_hizmeti_sunma: [[true, true], [false, true], ["bilinmiyor", true], ["evet", false], [0, false], [null, false]],
      abonelik_modeli: [[true, true], [false, true], ["bilinmiyor", true], ["evet", false], [1, false], [null, false]],
      yurt_ici_aktarim: [[true, true], [false, true], ["bilinmiyor", true], ["true", false], [0, false], [null, false]],
      isletme_turu: [["sirket", true], ["tacir_sahis", true], ["esnaf_serbest_meslek", true], ["yok", true], ["bilinmiyor", true], ["kamu", false], [["sirket"], false], [true, false], [null, false]],
      isleme_sartlari: [[["acik_riza"], true], [[], true], [[...ISLEME_SARTLARI], true], ["bilinmiyor", true], [["riza"], false], ["acik_riza", false], [[null], false], [[["acik_riza"]], false], [null, false]],
      // R2 I-6: çalışan sayısı TAM SAYIdır (2.5 kişi olmaz); sayısal alanlar güvenli tamsayı tavanıyla sınırlıdır (1e300/Infinity benzeri değerler JSON Şemada da reddedilir)
      calisan_sayisi: [[0, true], [10, true], [2.5, false], [250.5, false], [Number.MAX_SAFE_INTEGER, true], [Number.MAX_SAFE_INTEGER + 1, false], [1e300, false], ["bilinmiyor", true], [-1, false], ["10", false], [null, false], [[], false]],
      yillik_bilanco_tl: [[0, true], [1e12, true], [2.5, true], [Number.MAX_SAFE_INTEGER, true], [Number.MAX_SAFE_INTEGER + 1, false], [1e300, false], [-0.01, false], ["bilinmiyor", true], ["x", false]],
    };
    for (const [alan, durumlar] of Object.entries(SINIRLAR)) {
      for (const [deger, beklenen] of durumlar) {
        expect({ alan, deger, ...ikisi(ajvProfil, ProjeProfili, { [alan]: deger }) }).toEqual({ alan, deger, ajv: beklenen, zod: beklenen });
      }
    }
    for (const doc of [null, [], "x", 1, true]) expect(ikisi(ajvProfil, ProjeProfili, doc)).toEqual({ ajv: false, zod: false });
    expect(ikisi(ajvProfil, ProjeProfili, { sektor: "saglik", ek: 1 })).toEqual({ ajv: false, zod: false });
  });

  test("profil_dizi_alanlarinda_tekrar_reddedilir (R2 M-7): zod `refine` ↔ JSON Şema `uniqueItems`; tekrarsız dizi ve boş dizi kabul", () => {
    const DIZILER: Record<string, string[]> = {
      kullanici_ulkeleri: ["TR", "DE"],
      sunucu_ulkeleri: ["US", "CN"],
      ticari_ileti: ["sms", "eposta"],
      internet_hizmet_rolleri: ["yer_saglayici", "icerik_saglayici"],
      isleme_sartlari: ["acik_riza", "kanun"],
    };
    for (const [alan, [a, b]] of Object.entries(DIZILER) as Array<[string, [string, string]]>) {
      for (const [ad, deger, beklenen] of [["tekrarsiz", [a, b], true], ["bos", [], true], ["tek", [a], true], ["bitisik_tekrar", [a, a], false], ["uzak_tekrar", [a, b, a], false]] as const) {
        expect({ alan, ad, ...ikisi(ajvProfil, ProjeProfili, { [alan]: [...deger] }) }).toEqual({ alan, ad, ajv: beklenen, zod: beklenen });
      }
    }
  });
});

// --- 3) tohumlu rastgele belgeler ------------------------------------------------------------------------------------

/** mulberry32: küçük, belirli, tohumlu rastgele sayı üreteci (testler tekrarlanabilir olsun). */
const rastgele = (tohum: number) => {
  let t = tohum >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
};

const SKALER_ORNEKLER: Record<string, () => unknown[]> = {
  sektor: () => [...SEKTORLER],
  kisisel_veri: () => [true, false],
  veri_isleme_rolu: () => [...VERI_ISLEME_ROLLERI],
  ozel_nitelikli_veri: () => [true, false],
  cocuk_kullanici: () => [true, false],
  yurt_disi_aktarim: () => [true, false],
  aktarim_dayanagi: () => [...AKTARIM_DAYANAKLARI],
  odeme_alma: () => [true, false],
  elektronik_ticaret: () => [true, false],
  calisan_sayisi: () => [0, 5, 50, 250],
  yillik_bilanco_tl: () => [0, 1e6, 2.5e8],
  kamu_kurumu_musterisi: () => [true, false],
  log_tutma: () => [true, false],
  b2c_satis: () => [true, false],
  aracilik_hizmeti: () => [true, false],
  dijital_icerik: () => [true, false],
  aktarim_kurul_izni: () => [true, false],
  odeme_hizmeti_sunma: () => [true, false],
  elektronik_para_ihraci: () => [true, false],
  banka_hizmet_saglayicisi: () => [true, false],
  kritik_altyapi: () => [true, false],
  siber_guvenlik_urun_hizmeti_sunma: () => [true, false],
  abonelik_modeli: () => [true, false],
  yurt_ici_aktarim: () => [true, false],
  isletme_turu: () => [...ISLETME_TURLERI],
};
const DIZI_ORNEKLER: Record<string, string[]> = {
  sektor: [...SEKTORLER],
  aktarim_dayanagi: [...AKTARIM_DAYANAKLARI],
  kullanici_ulkeleri: ["TR", "DE", "US", "CN", "GB"],
  sunucu_ulkeleri: ["TR", "DE", "US", "CN", "GB"],
  ticari_ileti: [...TICARI_ILETI_KANALLARI],
  internet_hizmet_rolleri: [...INTERNET_HIZMET_ROLLERI],
  isleme_sartlari: [...ISLEME_SARTLARI],
  isletme_turu: [...ISLETME_TURLERI],
};
const JUNK_DEGERLER: unknown[] = [null, true, false, 0, -1, 1.5, "", "x", "bilinmiyor", "TR", "tr", [], ["TR"], {}, { a: 1 }];

describe("rastgele belgeler", () => {
  test("rastgele_tetik_agaclari_ikisinde_de_ayni_sonucu_verir", { timeout: 60_000 }, () => { // tam koşuda paralel dosyalar altında 5 sn aşılabilir
    const r = rastgele(20261220);
    const sec = <T>(d: readonly T[]): T => d[Math.floor(r() * d.length)]!;

    const yaprak = (): Json => {
      if (r() < 0.05) return { her_zaman: true };
      const t = r();
      if (t < 0.5) {
        const alan = sec(Object.keys(SKALER_ORNEKLER));
        return { [alan]: sec(SKALER_ORNEKLER[alan]!()) };
      }
      if (t < 0.75) {
        const alan = sec(Object.keys(DIZI_ORNEKLER));
        const havuz = DIZI_ORNEKLER[alan]!;
        return { alan, icinde: Array.from({ length: 1 + Math.floor(r() * 3) }, () => sec(havuz)) };
      }
      return { alan: sec(SAYISAL_ALANLAR), [sec([">=", "<"])]: sec([0, 3, 50, 1e6, -1, 2.5]) };
    };
    const uret = (derinlik: number): Json => {
      if (derinlik === 0 || r() < 0.3) return yaprak();
      const t = r();
      if (t < 0.4) return { tum: Array.from({ length: 1 + Math.floor(r() * 3) }, () => uret(derinlik - 1)) };
      if (t < 0.8) return { herhangi: Array.from({ length: 1 + Math.floor(r() * 3) }, () => uret(derinlik - 1)) };
      return { degil: uret(derinlik - 1) };
    };

    /** Rastgele bir düğümü bulup tek noktadan bozar. */
    const boz = (agac: Json): Json => {
      const dugumler: Array<{ ebeveyn: Json; anahtar: string | number }> = [{ ebeveyn: { kok: agac }, anahtar: "kok" }];
      const gez = (d: Json) => {
        if (d === null || typeof d !== "object") return;
        for (const [k, v] of Object.entries(d)) {
          dugumler.push({ ebeveyn: d, anahtar: Array.isArray(d) ? Number(k) : k });
          gez(v);
        }
      };
      gez(agac);
      const { ebeveyn, anahtar } = sec(dugumler);
      const tur = r();
      if (tur < 0.35) ebeveyn[anahtar] = sec(JUNK_DEGERLER);
      else if (tur < 0.55 && !Array.isArray(ebeveyn)) delete ebeveyn[anahtar];
      else if (tur < 0.75 && !Array.isArray(ebeveyn)) {
        const deger = ebeveyn[anahtar];
        delete ebeveyn[anahtar];
        ebeveyn[sec([...PROFIL_ALANLARI, "tum", "herhangi", "degil", "her_zaman", "alan", "icinde", ">=", "<", "ek_alan"])] = deger;
      } else if (tur < 0.9 && !Array.isArray(ebeveyn)) ebeveyn[sec(["ek_alan", "tum", "alan"])] = sec(JUNK_DEGERLER);
      else if (typeof ebeveyn[anahtar] === "object" && ebeveyn[anahtar] !== null) ebeveyn[anahtar] = Array.isArray(ebeveyn[anahtar]) ? [] : {};
      const sonuc = ebeveyn === dugumler[0]!.ebeveyn ? ebeveyn.kok : agac;
      return sonuc === undefined ? {} : sonuc; // kök silindiyse boş nesne (JSON'da tanımsız değer yok)
    };

    let gecerli = 0;
    let gecersiz = 0;
    for (let i = 0; i < 3000; i++) {
      let doc = uret(1 + Math.floor(r() * 4));
      const bozulacak = r() < 0.6;
      if (bozulacak) doc = boz(klon(doc));
      const s = ikisi(ajvTetik, Tetik, doc);
      expect({ i, doc, zod: s.zod }).toEqual({ i, doc, zod: s.ajv });
      if (s.ajv) gecerli++;
      else gecersiz++;
      if (!bozulacak) expect({ i, doc, gecerli: s.ajv }).toEqual({ i, doc, gecerli: true }); // bozulmamış ağaç her zaman geçerli
    }
    expect(gecerli).toBeGreaterThan(1000);
    expect(gecersiz).toBeGreaterThan(500);
  });

  test("rastgele_profiller_ikisinde_de_ayni_sonucu_verir", { timeout: 60_000 }, () => {
    const r = rastgele(7_121_920);
    const sec = <T>(d: readonly T[]): T => d[Math.floor(r() * d.length)]!;
    const deger = (alan: string): unknown => {
      if (r() < 0.12) return "bilinmiyor";
      if (alan in SKALER_ORNEKLER) return sec(SKALER_ORNEKLER[alan]!());
      return Array.from({ length: Math.floor(r() * 3) }, () => sec(DIZI_ORNEKLER[alan] ?? []));
    };
    let gecerli = 0;
    let gecersiz = 0;
    for (let i = 0; i < 3000; i++) {
      const profil: Json = {};
      for (const alan of PROFIL_ALANLARI) if (r() < 0.5) profil[alan] = deger(alan);
      if (r() < 0.55) {
        const alanlar = Object.keys(profil);
        const hedef = alanlar.length > 0 && r() < 0.7 ? sec(alanlar) : sec([...PROFIL_ALANLARI, "ek_alan", "sektör"]);
        const t = r();
        if (t < 0.6) profil[hedef] = sec(JUNK_DEGERLER);
        else if (t < 0.8) delete profil[hedef];
        else profil[sec(["ek_alan", "Sektor", "kisisel-veri"])] = sec(JUNK_DEGERLER);
      }
      const s = ikisi(ajvProfil, ProjeProfili, profil);
      expect({ i, profil, zod: s.zod }).toEqual({ i, profil, zod: s.ajv });
      if (s.ajv) gecerli++;
      else gecersiz++;
    }
    expect(gecerli).toBeGreaterThan(800);
    expect(gecersiz).toBeGreaterThan(800);
  });
});
