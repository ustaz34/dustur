// Okunan kararların sonuç türüne göre gruplanması (karşı görüş planı, Görev 6). Düz Node, ağ yok; karar metinleri ve künyeler sentetiktir.
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { hukumCoz } from "../../src/hukum-ozeti";
import { ele as eleme } from "../../src/karsi-tez/ele";
import { eleVeGrupla, grupImleri, grupla, karariOku, etiketlenmemeNedeni } from "../../src/karsi-tez/grupla";
import type { KararAdayi, OkunanKarar } from "../../src/karsi-tez/tipler";
import { KarsiTezSonucu, Kunye, type KonuYeri, type SonucTuru } from "../../src/tipler";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const TARIH = "2024-11-12";

function karar(hukum: string, { kunye = "", kapanis = "oybirliğiyle karar verildi.", ek = "" } = {}): string {
  return `MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2023\n${kunye}\nDosya incelendi, gereği düşünüldü:\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, 12.11.2024 tarihinde ${kapanis}${ek}`;
}

let sira = 0;
function kunye(ek: Partial<Kunye> = {}): Kunye {
  sira++;
  return Kunye.parse({
    tip: "karar", kaynak: "bedesten", kimlik: `bedesten:${sira}`, tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: `2024/${sira}`, karar_no: `2024/${1000 + sira}`,
    karar_tarihi: TARIH, resmi_link: `https://ornek.invalid/${sira}`, tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [], ...ek,
  });
}
const HUKUM: Partial<Record<SonucTuru, string>> = {
  onama: "hükmün ONANMASINA",
  duzelterek_onama: "hükmün bu şekliyle DÜZELTİLEREK ONANMASINA",
  bozma: "hükmün BOZULMASINA",
  karma: "asıl davaya ilişkin hükmün ONANMASINA, birleşen davaya ilişkin hükmün BOZULMASINA",
  istemin_reddi: "temyiz isteminin süre yönünden REDDİNE",
};
const aday = (metin: string, k: Partial<Kunye> = {}): KararAdayi & { metin: string } => ({ kunye: kunye(k), metin, kol: "soguk" });
const oku = (tur: SonucTuru, k: Partial<Kunye> = {}): OkunanKarar => karariOku(aday(tur === "okunamadi" ? "Kesik metin." : karar(HUKUM[tur]!), k));
const HGK = { daire: "Hukuk Genel Kurulu" } as const;
const YEREL = { tur: "YERELHUKUK", mahkeme: "Örnek 1. Asliye Hukuk Mahkemesi", daire: null } as const;

/** İki bölüm de sözleşmenin şemasından geçer. */
const Bolumler = z.strictObject({ sonuc_gruplari: KarsiTezSonucu.shape.sonuc_gruplari, ust_kararlar: KarsiTezSonucu.shape.ust_kararlar });
function gruplaVeDogrula(l: readonly OkunanKarar[], boyut = 3) {
  const s = grupla(l, boyut);
  expect(Bolumler.parse(s)).toEqual(s);
  for (const b of [s.sonuc_gruplari, s.ust_kararlar]) expect(yasakSozBul(b.neden ?? "")).toEqual([]);
  const veri = s.sonuc_gruplari.veri!;
  // Sözleşme: okunan = gruplardaki kararlar + okunamayan + ust_kararlar'dakiler.
  expect(veri.gruplar.reduce((t, g) => t + g.karar_sayisi, 0) + veri.okunamayan + (s.ust_kararlar.veri?.kararlar.length ?? 0)).toBe(veri.okunan);
  return { ...s, veri, turler: veri.gruplar.map((g) => g.tur), sayilar: Object.fromEntries(veri.gruplar.map((g) => [g.tur, g.karar_sayisi])), ust: s.ust_kararlar.veri?.kararlar ?? [] };
}
const kimlikler = (l: readonly { kunye: Kunye }[]): string[] => l.map((k) => k.kunye.kimlik);

describe("karariOku", () => {
  test("incelenen_hukum_ve_karsi_oy_ayri_alanda", () => {
    const k = karariOku(aday(karar("hükmün BOZULMASINA", { kunye: "HÜKÜM : Davanın kabulüne\n", kapanis: "oyçokluğuyla karar verildi." })));
    expect(k).toMatchObject({ tur: "bozma", karsi_oy: true, dayanak_durumu: null, ust: false });
    expect(k.hukum_ozeti).toContain("BOZULMASINA");
    expect(k.hukum_ozeti).not.toContain("kabul");
    expect(k.incelenen_hukum).toMatch(/kabul/i);
    // Hüküm okundu, karşı oy görülmedi: false. İncelenen hüküm yazmıyor: null.
    expect(karariOku(aday(karar("hükmün ONANMASINA")))).toMatchObject({ tur: "onama", karsi_oy: false, incelenen_hukum: null });
  });

  test("hukum_okunmuyorsa_alanlar_null", () => {
    // Kapanışı olmayan metinde karşı oyun yokluğu ve alt mahkemenin hükmü tek başına yazılmaz: ikisi de sonuç sanılırdı.
    expect(karariOku(aday("MAHKEMESİ : Örnek Mahkemesi\nHÜKÜM : Davanın kabulüne\n\nKesik metin."))).toMatchObject({ tur: "okunamadi", hukum_ozeti: null, incelenen_hukum: null, karsi_oy: null });
    // Karşı oy başlığı görüldüyse, hüküm okunmasa da söylenir.
    expect(karariOku(aday("MAHKEMESİ : Örnek Mahkemesi\n\nKesik metin.\n\nKARŞI OY\nÇoğunluğun görüşüne katılmıyorum."))).toMatchObject({ tur: "okunamadi", karsi_oy: true });
  });

  test("belgede_birden_cok_karar_varsa_hicbir_alan_yazilmaz", () => {
    const metin = `${karar("hükmün ONANMASINA").replaceAll("2024", "2020")}\n\n${karar("hükmün ONANMASINA", { kapanis: "oyçokluğuyla karar verildi." }).replaceAll("2024", "2021")}`;
    expect(hukumCoz(metin, { tarih: TARIH }).birdenCok).toBe(true);
    expect(karariOku(aday(metin))).toMatchObject({ tur: "okunamadi", hukum_ozeti: null, incelenen_hukum: null, karsi_oy: null });
  });

  test("kesik_ozetin_imi_silinmez", () => {
    // Gövdede ayrı bir hüküm onanmış: özet yazmadığı hükmü «; …» ile haber verir, tür yine de bozmadır.
    const k = karariOku(aday(karar("hükmün BOZULMASINA").replace("Dosya incelendi,", "Sanık hakkında tehdit suçundan kurulan hükmün ONANMASINA,\n\nHakaret suçundan kurulan hükme gelince;")));
    expect(k).toMatchObject({ tur: "bozma", hukum_ozeti: "hükmün BOZULMASINA; …" });
    expect(grupImleri(grupla([k], 3)).kesikOzet).toBe(true);
  });

  test("ust_karar_genel_kurul_ve_ictihadi_birlestirmedir", () => {
    const ust = (k: Partial<Kunye>): boolean => oku("onama", k).ust;
    for (const daire of ["Hukuk Genel Kurulu", "Ceza Genel Kurulu", "HGK", "İçtihadı Birleştirme Büyük Genel Kurulu", "İçtihatları Birleştirme Hukuk Genel Kurulu"]) expect(ust({ daire }), daire).toBe(true);
    // Danıştay'da genel kurulun yerini dava daireleri kurulları tutar; arşiv ikisini de iki adla yazar.
    for (const daire of ["İdare Dava Daireleri Kurulu", "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU", "Vergi Dava Daireleri Kurulu", "İçtihatları Birleştirme Kurulu"]) expect(ust({ tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire }), daire).toBe(true);
    expect(ust({ daire: null, mahkeme: "Yargıtay Hukuk Genel Kurulu" })).toBe(true);
    expect(ust({ tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul" })).toBe(true);
    // Norm denetimini hep Genel Kurul yapar ve künyesi bunu bazen yazar: gruplarda kalır, yoksa aynı tür karar kaynağa göre yer değiştirirdi.
    expect(ust({ tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul" })).toBe(false);
    for (const daire of ["3. Hukuk Dairesi", "Hukuk Daireleri Başkanlar Kurulu", null]) expect(ust({ daire }), String(daire)).toBe(false);
    expect(ust({ tur: "ISTINAFHUKUK", mahkeme: "Örnek Bölge Adliye Mahkemesi Genel Kurulu", daire: null })).toBe(false);
  });
});

describe("grupla", () => {
  test("ust_mahkeme_once_sonra_yeni_tarih", () => {
    const bam = { tur: "ISTINAFHUKUK", mahkeme: "Örnek Bölge Adliye Mahkemesi 1. Hukuk Dairesi", daire: null } as const;
    const ret = (k: Partial<Kunye>): OkunanKarar => karariOku(aday(karar("istinaf başvurusunun süre yönünden REDDİNE"), k));
    const l = [
      ret({ ...bam, kimlik: "bam-yeni", karar_tarihi: "2024-11-12" }),
      oku("istemin_reddi", { kimlik: "tarihsiz", karar_tarihi: null }),
      oku("istemin_reddi", { kimlik: "eski", karar_tarihi: "2019-01-01" }),
      oku("istemin_reddi", { kimlik: "yeni", karar_tarihi: "2023-01-01" }),
      ret({ ...bam, kimlik: "bam-eski", karar_tarihi: "2018-01-01" }),
    ];
    const { veri } = gruplaVeDogrula(l, 5);
    expect(veri.gruplar).toHaveLength(1);
    expect(kimlikler(veri.gruplar[0]!.kararlar)).toEqual(["yeni", "eski", "tarihsiz", "bam-yeni", "bam-eski"]);
  });

  test("boyut_tur_basinadir_karar_sayisi_tamdir", () => {
    const l = [...Array.from({ length: 7 }, () => oku("onama")), ...Array.from({ length: 2 }, () => oku("bozma"))];
    const s = gruplaVeDogrula(l, 3);
    expect(s.sayilar).toEqual({ onama: 7, bozma: 2 });
    expect(s.veri.gruplar.map((g) => [g.tur, g.kararlar.length])).toEqual([["onama", 3], ["bozma", 2]]);
    expect(s.veri).toMatchObject({ okunan: 9, okunamayan: 0, ilk_derece: 0 });
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: null });
    // Grup sırası sayıya göre değil sabittir; `ust` alanı yanıta sızmaz.
    expect(gruplaVeDogrula([...l].reverse(), 1).turler).toEqual(["onama", "bozma"]);
    expect(s.veri.gruplar[0]!.kararlar[0]).not.toHaveProperty("ust");
  });

  test("genel_kurul_ve_ictihat_birlestirme_ayri_ve_onde", () => {
    const l = [
      oku("onama"),
      oku("bozma", { ...HGK, kimlik: "hgk-yeni", karar_tarihi: "2024-01-01" }),
      oku("okunamadi", { daire: "İçtihadı Birleştirme Büyük Genel Kurulu", kimlik: "ibk", karar_tarihi: "1996-01-01" }),
      oku("bozma", { ...HGK, kimlik: "hgk-eski", karar_tarihi: "2020-01-01" }),
    ];
    const s = gruplaVeDogrula(l);
    expect(kimlikler(s.ust)).toEqual(["ibk", "hgk-yeni", "hgk-eski"]);
    expect(s.ust[0]).not.toHaveProperty("ust");
    expect(s.sayilar).toEqual({ onama: 1 }); // üst karar gruba girmez
    // Üst karar okunan sayısına girer; sonucu okunamayanı da yalnız kendi bölümünde sayılır, iki kez değil.
    expect(s.ust[0]!.tur).toBe("okunamadi");
    expect(s.veri).toMatchObject({ okunan: 4, okunamayan: 0 });
    expect(s.sonuc_gruplari.neden).toContain("okunan 4 kararın 3 tanesi üst karardır");
  });

  describe("konunun_yeri", () => {
    const D: KonuYeri = "degerlendirme", B: KonuYeri = "belirsiz", X: KonuYeri = "degerlendirme_disinda";
    const yerli = (konu_yeri: KonuYeri, tur: SonucTuru, kimlik: string, karar_tarihi: string, k: Partial<Kunye> = {}): OkunanKarar => ({ ...oku(tur, { ...k, kimlik, karar_tarihi }), tur, konu_yeri });
    const BAM = { tur: "ISTINAFHUKUK", mahkeme: "Örnek Bölge Adliye Mahkemesi", daire: "3. Hukuk Dairesi" } as const;
    const yalin = (l: readonly OkunanKarar[]): OkunanKarar[] => l.map(({ konu_yeri: _, ...k }) => k);

    test("degerlendirmede_gecen_once_gosterilir_esitlikte_bugunku_sira", () => {
      const l = [
        yerli(X, "onama", "disinda-yeni", "2024-06-01"), yerli(B, "onama", "belirsiz-yeni", "2024-05-01"), yerli(D, "onama", "icinde-eski", "2019-01-01"), yerli(D, "onama", "icinde-yeni", "2020-01-01"),
        yerli(X, "onama", "disinda-eski", "2018-01-01"), yerli(B, "onama", "belirsiz-eski", "2017-01-01"), yerli(B, "onama", "belirsiz-istinaf", "2024-07-01", BAM), yerli(X, "onama", "disinda-istinaf", "2024-08-01", BAM),
      ];
      const SIRA = ["icinde-yeni", "icinde-eski", "belirsiz-yeni", "belirsiz-eski", "disinda-yeni", "disinda-eski", "belirsiz-istinaf", "disinda-istinaf"];
      for (const girdi of [l, [...l].reverse()]) {
        const s = gruplaVeDogrula(girdi, 5);
        expect(kimlikler(s.veri.gruplar[0]!.kararlar)).toEqual(SIRA.slice(0, 5)); // sıralama seçimden öncedir
        expect(s.veri.gruplar[0]!.kararlar.map((k) => k.konu_yeri)).toEqual([D, D, B, B, X]);
      }
      // Sayılar ve gerekçeler yere bakmaz.
      const [etiketli, etiketsiz] = [gruplaVeDogrula(l, 3), gruplaVeDogrula(yalin(l), 3)];
      expect(etiketli.sayilar).toEqual({ onama: 8 });
      expect({ ...etiketli.veri, gruplar: [] }).toEqual({ ...etiketsiz.veri, gruplar: [] });
      expect(etiketli.sonuc_gruplari.neden).toBe(etiketsiz.sonuc_gruplari.neden);
      expect(kimlikler(etiketsiz.veri.gruplar[0]!.kararlar)).toEqual(["disinda-yeni", "belirsiz-yeni", "icinde-yeni"]); // istinaf en yenidir ama sondadır
      expect(etiketsiz.veri.gruplar[0]!.kararlar[0]).not.toHaveProperty("konu_yeri");
    });

    test("etiketi_yazilamayan_karar_belirsiz_gibi_siralanir", () => {
      const { konu_yeri: _, ...etiketsiz } = yerli(B, "onama", "etiketsiz", "2020-01-01");
      const l = [yerli(X, "onama", "disinda", "2024-01-01"), etiketsiz, yerli(D, "onama", "icinde", "2015-01-01")];
      for (const girdi of [l, [...l].reverse()]) expect(kimlikler(gruplaVeDogrula(girdi).veri.gruplar[0]!.kararlar)).toEqual(["icinde", "etiketsiz", "disinda"]);
    });

    test("etiket_yalniz_olcutu_tutan_dairelere_verilir_oburleri_nedenini_yazar", () => {
      const DANISTAY = { tur: "DANISTAYKARAR", mahkeme: "Danıştay" } as const;
      const TUTMADI = "ölçütü tutmadı", OLCULMEDI = "ölçülmedi", DAIRESIZ = "daire bilinmiyor";
      const KATMANLAR: [string | null, Partial<Kunye>][] = [
        [null, {}],
        [null, { tur: "KYB", daire: "11. Hukuk Dairesi" }],
        [null, { kaynak: "yargitay", tur: "YARGITAY", daire: "(Kapatılan)22. Hukuk Dairesi" }],
        [null, { daire: "4. Ceza Dairesi" }],
        // Dairenin başka yazımları da aynı dairedir.
        [null, { daire: "Yargıtay 13. Hukuk Dairesi" }],
        [null, { daire: "13. Hukuk Dairesi (Kapatılan)" }],
        [null, { daire: "Yargıtay 17. (Kapatılan) Ceza Dairesi" }],
        [OLCULMEDI, { daire: "Yargıtay Hukuk Genel Kurulu" }],
        [DAIRESIZ, { daire: null }],
        [OLCULMEDI, { daire: "Hukuk Dairesi" }], // numarası yok: hangi daire olduğu belli değil
        [OLCULMEDI, { daire: "Hukuk Daireleri Başkanlar Kurulu" }],
        [OLCULMEDI, HGK],
        [OLCULMEDI, { daire: "Ceza Genel Kurulu" }],
        [OLCULMEDI, { daire: "İçtihadı Birleştirme Büyük Genel Kurulu" }],
        [TUTMADI, { ...DANISTAY, daire: "5. Daire" }],
        [TUTMADI, { ...DANISTAY, daire: null }],
        [TUTMADI, { ...DANISTAY, daire: "İdari Dava Daireleri Kurulu" }],
        [OLCULMEDI, { kaynak: "anayasa_norm", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null }],
        [OLCULMEDI, { kaynak: "anayasa_bireysel", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: "Birinci Bölüm" }],
        [OLCULMEDI, BAM], // «3. Hukuk Dairesi» istinafın da dairesidir
        [OLCULMEDI, YEREL],
      ];
      for (const [neden, k] of KATMANLAR) expect(etiketlenmemeNedeni(kunye(k)), JSON.stringify(k)).toBe(neden);
    });

    /** Mahkemesi yüzünden etiketlenmeyen karar. */
    const nedenli = (tur: SonucTuru, kimlik: string, karar_tarihi: string, k: Partial<Kunye> = {}): OkunanKarar => ({ ...yerli(B, tur, kimlik, karar_tarihi, k), konu_yeri_nedeni: "ölçülmedi" });

    test("nedenli_belirsiz_etiketsiz_gibi_siralanir", () => {
      const DANISTAY = { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire" } as const;
      const l = [yerli(X, "onama", "disinda", "2024-01-01"), nedenli("onama", "danistay", "2020-01-01", DANISTAY), yerli(B, "onama", "belirsiz", "2019-01-01"), yerli(D, "onama", "icinde", "2015-01-01"), nedenli("onama", "istinaf", "2025-01-01", BAM)];
      const etiketsiz = l.map((k) => { const { konu_yeri: _, konu_yeri_nedeni: neden, ...kalan } = k; return neden === undefined ? k : kalan; });
      for (const girdi of [l, [...l].reverse(), etiketsiz]) expect(kimlikler(gruplaVeDogrula(girdi, 5).veri.gruplar[0]!.kararlar)).toEqual(["icinde", "danistay", "belirsiz", "disinda", "istinaf"]);
    });

    test("kopyalardan_etiketlenen_gecerlidir_kurul_karari_nedenini_korur", () => {
      const no = { esas_no: "2024/77", karar_no: "2024/88" };
      const etiketi = (...l: OkunanKarar[]): unknown[] => [l, [...l].reverse()].map((girdi) => { const s = gruplaVeDogrula(girdi); const k = [...s.veri.gruplar.flatMap((g) => g.kararlar), ...s.ust]; return k.map((x) => [x.konu_yeri, x.konu_yeri_nedeni]); });
      const [a, b] = [yerli(X, "bozma", "a:1", TARIH, no), nedenli("bozma", "b:1", TARIH, { ...no, es_kimlikler: ["a:1"], daire: null })];
      expect(etiketi(a, b)).toEqual([[[X, undefined]], [[X, undefined]]]);
      // Kopyalardan biri kurul diyorsa karar üst karardır: öbürünün etiketi yazılmaz.
      const kurul = nedenli("bozma", "c:1", TARIH, { ...no, ...HGK, es_kimlikler: ["d:1"] });
      expect(etiketi(yerli(D, "bozma", "d:1", TARIH, no), kurul)).toEqual([[[B, "ölçülmedi"]], [[B, "ölçülmedi"]]]);
    });

    test("etiketli_karar_gosterilip_gosterilmedigi_bilinir", () => {
      const { konu_yeri: _, ...etiketsiz } = yerli(B, "onama", "etiketsiz", "2020-01-01");
      const im = (l: readonly OkunanKarar[], boyut = 3): boolean => grupImleri(grupla(l, boyut)).yerVar;
      const im2 = (...l: OkunanKarar[]): boolean[] => (({ yerVar, nedenliVar }) => [yerVar, nedenliVar])(grupImleri(grupla(l, 3)));
      expect([im2(etiketsiz), im2(yerli(B, "onama", "b", "2020-01-01")), im2(nedenli("onama", "n", "2020-01-01")), im2(yerli(X, "onama", "x", "2020-01-01"), nedenli("bozma", "u", "2020-01-01", HGK))]).toEqual([[false, false], [true, false], [false, true], [true, true]]);
      expect([im([]), im([etiketsiz]), im([etiketsiz, yerli(X, "onama", "disinda", "2024-01-01")]), im([yerli(B, "bozma", "ust", "2024-01-01", HGK)])]).toEqual([false, false, true, true]);
      expect(im([etiketsiz, yerli(X, "onama", "disinda", "2024-01-01")], 1)).toBe(false); // etiketli olan gösterilmedi
    });

    test("gruplar_arasinda_karar_ve_sira_degismez", () => {
      const l = [yerli(X, "onama", "o", "2020-01-01"), yerli(D, "bozma", "b", "2019-01-01"), yerli(D, "istemin_reddi", "r", "2024-01-01")];
      const s = gruplaVeDogrula(l);
      expect(s.veri.gruplar.map((g) => [g.tur, kimlikler(g.kararlar)])).toEqual([["onama", ["o"]], ["bozma", ["b"]], ["istemin_reddi", ["r"]]]);
    });

    test("ust_kararlarda_ictihadi_birlestirme_basta_kalir", () => {
      const s = gruplaVeDogrula([
        yerli(X, "bozma", "hgk-disinda", "2024-01-01", HGK), yerli(D, "bozma", "hgk-icinde", "2015-01-01", HGK), yerli(B, "onama", "hgk-belirsiz", "2023-01-01", HGK),
        yerli(X, "okunamadi", "ibk", "1996-01-01", { daire: "İçtihadı Birleştirme Büyük Genel Kurulu" }),
      ]);
      expect(kimlikler(s.ust)).toEqual(["ibk", "hgk-icinde", "hgk-belirsiz", "hgk-disinda"]);
    });

    describe("eleme", () => {
      const DANISTAY = { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "5. Daire" } as const;
      const IBK = { daire: "İçtihadı Birleştirme Büyük Genel Kurulu" } as const;
      const alintili = (k: OkunanKarar): OkunanKarar => ({ ...k, konu_alintisi: "Konu geçerlidir." });
      const ele = (l: readonly OkunanKarar[], boyut = 5) => {
        const s = eleVeGrupla(l, boyut, eleme);
        const { olculmeyen_kararlar, ...oburleri } = s.bolumler;
        for (const b of [...Object.values(oburleri), olculmeyen_kararlar!]) expect(yasakSozBul(b.neden ?? "")).toEqual([]);
        expect(KarsiTezSonucu.shape.olculmeyen_kararlar.parse(olculmeyen_kararlar)).toEqual(olculmeyen_kararlar);
        return { ...s, gruplar: (s.bolumler.sonuc_gruplari.veri?.gruplar ?? []).map((g) => [g.tur, g.karar_sayisi, kimlikler(g.kararlar)]), ust: kimlikler(s.bolumler.ust_kararlar.veri?.kararlar ?? []), olculmeyen: kimlikler(olculmeyen_kararlar!.veri?.kararlar ?? []) };
      };

      test("ana_listeye_yalniz_konusu_mahkemenin_sozunde_gecen_karar_girer_oburleri_sayilir", () => {
        const { konu_yeri: _, ...etiketsiz } = yerli(B, "bozma", "etiketsiz", "2020-01-01");
        const l = [
          alintili(yerli(D, "onama", "icinde", "2015-01-01")), alintili(yerli(B, "onama", "daginik", "2024-01-01")), yerli(X, "onama", "disinda-1", "2024-06-01"), yerli(X, "bozma", "disinda-2", "2024-06-01"),
          yerli(B, "onama", "kimin", "2024-05-01"), etiketsiz,
        ];
        const s = ele(l);
        // Konunun cümlesi aktarılamadıysa yeri değerlendirme olan karar da girmez.
        expect(ele([yerli(D, "onama", "uzun", "2015-01-01")])).toMatchObject({ gruplar: [], gosterilmeyen: { toplam: 1, disinda: 0, sonuclar: "1 onama" } });
        expect(s.gruplar).toEqual([["onama", 2, ["icinde", "daginik"]], ["bozma", 1, ["etiketsiz"]]]); // etiketi hata yüzünden okunamayan karar düşmez
        expect(s.bolumler.sonuc_gruplari.veri).toMatchObject({ okunan: 3, okunamayan: 0 });
        expect(s.gosterilmeyen).toEqual({
          toplam: 3, disinda: 2, kimlikler: new Set(["disinda-1", "disinda-2", "kimin"]),
          sonuclar: "2 onama, 1 bozma",
          soz: "metni okunan 3 karar gösterilmedi (2 Yargıtay dairesi kararında konu yalnız iddiada, dosya geçmişinde ya da aktarılan sözde geçiyor; 1 Yargıtay dairesi kararında konu mahkemenin aktarılabilecek tek bir cümlesinde görülmedi)",
        });
        expect(s.bolumler.olculmeyen_kararlar).toMatchObject({ durum: "bos", veri: null });
      });

      test("olculmeyenler_ayri_bolumlerde_toplam_en_cok_uc_ve_yalniz_konusu_gerekcede_gorunenler", () => {
        const l = [
          alintili(yerli(D, "onama", "icinde", "2015-01-01")),
          ...[1, 2, 3, 4].map((i) => alintili(nedenli("onama", `d${i}`, `201${i}-01-01`, DANISTAY))), alintili(nedenli("bozma", "d-bozma", "2001-01-01", DANISTAY)), nedenli("iptal", "d-gorunmeyen", "2024-01-01", DANISTAY),
          alintili(nedenli("onama", "hgk", "2012-01-01", HGK)), nedenli("bozma", "hgk-gorunmeyen", "2024-01-01", HGK), alintili(nedenli("okunamadi", "ibk", "1996-01-01", IBK)), nedenli("onama", "ibk-gorunmeyen", "1999-01-01", IBK),
        ];
        for (const girdi of [l, [...l].reverse()]) {
          const s = ele(girdi);
          expect(s.gruplar).toEqual([["onama", 1, ["icinde"]]]);
          expect(s.ust).toEqual(["ibk", "hgk"]); // önce kurullar, içtihadı birleştirme başta
          expect(s.olculmeyen).toEqual(["d-bozma"]); // sonucu ayrı olan karar en yenilerin ardında kalmaz
          expect(s.bolumler.olculmeyen_kararlar!.neden).toContain("ilgisi ölçülmedi");
          expect(s.bolumler.ust_kararlar.neden).toContain("ilgisi ölçülmedi");
          expect(s.gosterilmeyen).toMatchObject({ toplam: 7, disinda: 0, soz: "metni okunan 7 karar gösterilmedi (7 karar ilgisi ölçülmeyen mahkemelerden)" });
          expect(s.bolumler.sonuc_gruplari.veri!.okunan).toBe(3); // icinde + iki üst karar; olculmeyen_kararlar ayrı sayılır
        }
      });

      test("ana_liste_bossa_olculmeyen_onun_yerine_gecmez_sonuclari_ayri_olanlar_once", () => {
        const l = [alintili(nedenli("onama", "o1", "2024-01-01", DANISTAY)), alintili(nedenli("onama", "o2", "2023-01-01", DANISTAY)), alintili(nedenli("onama", "o3", "2022-01-01", DANISTAY)), alintili(nedenli("bozma", "b1", "2010-01-01", DANISTAY)), alintili(nedenli("okunamadi", "ok", "2025-01-01", DANISTAY)), yerli(X, "onama", "disinda", "2024-01-01")];
        const s = ele(l);
        expect([s.olculmeyen, s.ust, s.gruplar]).toEqual([["o1", "b1", "o2"], [], []]);
        expect(s.bolumler.sonuc_gruplari).toMatchObject({ durum: "bos", veri: { okunan: 0 } });
        expect(s.bolumler.sonuc_gruplari.neden).toContain("gerekçesinde geçen Yargıtay dairesi kararı bulunamadı");
        const gorunmeyen = ele([nedenli("onama", "o1", "2024-01-01", DANISTAY), nedenli("bozma", "hgk", "2012-01-01", HGK)]);
        expect([gorunmeyen.olculmeyen, gorunmeyen.ust, gorunmeyen.gosterilmeyen.toplam]).toEqual([[], [], 2]);
        for (const b of [gorunmeyen.bolumler.olculmeyen_kararlar!, gorunmeyen.bolumler.ust_kararlar]) expect(b).toMatchObject({ durum: "bos", neden: expect.stringContaining("yazılmadı; ilgisi ölçülmedi") });
      });

      test("konu_verilmediyse_eleme_ve_yeni_bolum_yoktur", () => {
        const s = grupla([oku("onama"), oku("bozma", HGK), oku("onama", DANISTAY)], 5);
        expect(Object.keys(s)).toEqual(["sonuc_gruplari", "ust_kararlar"]);
        expect(s.sonuc_gruplari.veri!.okunan).toBe(3);
      });

      test("kopyalardan_birinin_alintisi_yeter", () => {
        const no = { esas_no: "2024/77", karar_no: "2024/88" };
        const [a, b] = [alintili(yerli(B, "bozma", "a:1", TARIH, no)), yerli(X, "bozma", "b:1", TARIH, no)];
        for (const girdi of [[a, b], [b, a]]) expect(ele(girdi).bolumler.sonuc_gruplari.veri!.gruplar[0]!.kararlar).toMatchObject([{ konu_yeri: B, konu_alintisi: "Konu geçerlidir." }]);
      });
    });

    test("iki_kopyadan_konunun_bulundugu_gecerlidir", () => {
      const no = { esas_no: "2024/77", karar_no: "2024/88" };
      for (const [a, b, beklenen] of [[X, D, D], [B, D, D], [X, B, B], [X, X, X]] as const) {
        const l = [yerli(a, "bozma", "a:1", TARIH, no), yerli(b, "bozma", "b:1", TARIH, no)];
        for (const girdi of [l, [...l].reverse()]) expect(gruplaVeDogrula(girdi).veri.gruplar[0]!.kararlar, `${a} ${b}`).toMatchObject([{ konu_yeri: beklenen }]);
      }
    });
  });

  test("okunamayan_ust_karar_bolumunde_ve_nedende_yazar", () => {
    const hgk = oku("okunamadi", HGK);
    const biri = gruplaVeDogrula([oku("onama"), oku("bozma", HGK), hgk]);
    expect(biri.ust_kararlar).toMatchObject({ durum: "kismi", neden: "okunan 2 üst kararın 1 tanesinin sonucu okunamadı" });
    expect(biri.sonuc_gruplari.neden).toContain("okunan 3 kararın 1 tanesinin sonucu okunamadı (bunların 1 tanesi üst karardır, okunamayan alanına girmez)");
    expect(biri.veri).toMatchObject({ okunan: 3, okunamayan: 0 });
    // Hiçbirinin sonucu okunamadıysa iki bölüm de bunu söyler; üst karar olanlar sayıdan düşmez.
    for (const l of [[hgk, oku("okunamadi", HGK), oku("okunamadi", HGK)], [oku("okunamadi"), oku("okunamadi"), hgk]]) {
      const s = gruplaVeDogrula(l);
      expect(s.sonuc_gruplari.durum).toBe("bos");
      expect(s.sonuc_gruplari.neden).toContain("okunan 3 kararın hiçbirinin sonucu okunamadı");
      expect(s.ust_kararlar.durum).toBe("kismi");
      expect(s.ust_kararlar.neden).toContain(`okunan ${s.ust.length} üst kararın hiçbirinin sonucu okunamadı`);
    }
  });

  test("okunan_gruplar_okunamayan_ve_ust_kararlarin_toplamidir", () => {
    const n = (adet: number, tur: SonucTuru, k: Partial<Kunye> = {}) => Array.from({ length: adet }, () => oku(tur, k));
    const s = gruplaVeDogrula([...n(3, "bozma"), ...n(4, "onama"), ...n(1, "okunamadi"), ...n(2, "bozma", HGK), karariOku(aday(karar("davanın REDDİNE"), YEREL))], 1);
    expect(s.sayilar).toEqual({ onama: 4, bozma: 3 });
    expect(s.veri).toMatchObject({ okunan: 10, okunamayan: 1, ilk_derece: 1 });
    expect(s.ust).toHaveLength(2);
  });

  test("ust_kararlar_kesilmez_hepsi_ustse_gruplar_bostur", () => {
    const l = [...Array.from({ length: 6 }, () => oku("onama", HGK)), oku("bozma", HGK)];
    const s = gruplaVeDogrula(l, 2); // `boyut` burada uygulanmaz: bölümün ayrı bir sayısı yoktur, kesilseydi okunan sayısı tutmazdı
    expect(s.ust).toHaveLength(7);
    expect(s.ust_kararlar).toMatchObject({ durum: "tamam", neden: null });
    // Okunanların hepsi üst karardır: gruplar boştur ama «okunamadı» denmez.
    expect(s.sonuc_gruplari).toMatchObject({ durum: "bos" });
    expect(s.sonuc_gruplari.neden).toContain("ust_kararlar");
    expect(s.sonuc_gruplari.neden).not.toContain("okunamadı");
    expect(s.veri).toMatchObject({ gruplar: [], okunan: 7, okunamayan: 0 });
  });

  test("ust_karar_yoksa_bolum_bos_ve_nedenlidir", () => {
    const { ust_kararlar } = gruplaVeDogrula([oku("onama")]);
    expect(ust_kararlar).toMatchObject({ durum: "bos", veri: null });
    expect(ust_kararlar.neden).toContain("bu kapsamda");
  });

  test("ayni_karar_iki_koldan_bir_kez_sayilir", () => {
    const no = { esas_no: "2024/77", karar_no: "2024/88" };
    const arsiv = oku("bozma", { ...no, kaynak: "korpus", kimlik: "korpus:yargitay:9", resmi_link: "https://ornek.invalid/ara", resmi_link_turu: "arama_sayfasi", kaynak_kolu: "arsiv_soguk" });
    const canli = oku("bozma", { ...no, kimlik: "bedesten:9", daire: "3. HUKUK DAİRESİ", resmi_link: "https://ornek.invalid/9" });
    for (const l of [[arsiv, canli], [canli, arsiv]]) {
      const s = gruplaVeDogrula(l);
      expect(s.sayilar).toEqual({ bozma: 1 });
      expect(s.veri.okunan).toBe(1);
      // Belge linki taşıyan künye kalır, öbürünün kimliği eş kimlik olur.
      expect(s.veri.gruplar[0]!.kararlar[0]!.kunye).toMatchObject({ kimlik: "bedesten:9", resmi_link: "https://ornek.invalid/9", es_kimlikler: ["korpus:yargitay:9"] });
    }
    // Eş kimlikle bağlı iki künye de tek karardır.
    expect(gruplaVeDogrula([oku("onama", { kimlik: "a:1" }), oku("onama", { kimlik: "b:1", es_kimlikler: ["a:1"] })]).veri.okunan).toBe(1);
    // Kopyalardan birinin metni okunamıyorsa okunan sonuç kalır.
    const okunmayan = oku("okunamadi", { ...no, kimlik: "bedesten:9" });
    for (const l of [[okunmayan, arsiv], [arsiv, okunmayan]]) {
      const s = gruplaVeDogrula(l);
      expect(s.veri).toMatchObject({ okunan: 1, okunamayan: 0 });
      expect(s.veri.gruplar[0]!.kararlar[0]).toMatchObject({ tur: "bozma", kunye: { kimlik: "bedesten:9" } });
    }
    // Kopyalar farklı okunduysa hangisinin doğru olduğu bilinmez: sonuç, gelişlerinin sırasına bağlı kalmaz.
    const [onama, bozma] = [oku("onama", { ...no, kimlik: "bedesten:9" }), oku("bozma", { ...no, kimlik: "korpus:yargitay:9" })];
    for (const l of [[onama, bozma], [bozma, onama], [onama, bozma, { ...onama }], [okunmayan, onama, bozma]]) {
      const s = gruplaVeDogrula(l);
      expect(s.sayilar).toEqual({});
      expect(s.veri).toMatchObject({ okunan: 1, okunamayan: 1 });
    }
    const celiski = gruplaVeDogrula([onama, bozma].map((k) => ({ ...k, ust: true })));
    expect(celiski.ust).toMatchObject([{ tur: "okunamadi", hukum_ozeti: null, incelenen_hukum: null, karsi_oy: null }]);
    // Aynı numara başka dairede başka karardır.
    expect(gruplaVeDogrula([oku("onama", no), oku("bozma", { ...no, daire: "4. Hukuk Dairesi" })]).veri.okunan).toBe(2);
  });

  test("okunamayan_gruba_girmez_sayilir", () => {
    const s = gruplaVeDogrula([oku("onama"), oku("okunamadi"), oku("bozma"), oku("okunamadi")]);
    expect(s.sayilar).toEqual({ onama: 1, bozma: 1 });
    expect(s.veri).toMatchObject({ okunan: 4, okunamayan: 2 });
    expect(s.sonuc_gruplari.durum).toBe("kismi");
    expect(s.sonuc_gruplari.neden).toContain("okunan 4 kararın 2 tanesinin sonucu okunamadı");
  });

  test("hepsi_okunamazsa_bos_grup_nedenini_soyler", () => {
    const s = gruplaVeDogrula([oku("okunamadi"), oku("okunamadi"), oku("okunamadi")]);
    expect(s.sonuc_gruplari.durum).toBe("bos");
    expect(s.sonuc_gruplari.neden).toContain("sonucu okunamadı");
    expect(s.sonuc_gruplari.neden).not.toContain("bulunamadı"); // «farklı sonuç bulunamadı» ile karışmaz
    expect(s.veri).toMatchObject({ gruplar: [], okunan: 3, okunamayan: 3 });
  });

  test("ilk_derece_gruplara_ve_okunana_girmez_ayri_sayilir", () => {
    const yerelRet = karariOku(aday(karar("davanın REDDİNE"), YEREL));
    const yerelKabul = karariOku(aday(karar("davanın KABULÜNE"), YEREL));
    expect([yerelRet.tur, yerelKabul.tur]).toEqual(["ret", "okunamadi"]);
    const s = gruplaVeDogrula([oku("onama"), yerelRet, yerelKabul]);
    expect(s.sayilar).toEqual({ onama: 1 });
    expect(s.veri).toMatchObject({ okunan: 1, okunamayan: 0, ilk_derece: 2 });
    expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: null });
    // Yalnız ilk derece okunduysa bölüm boştur ve nedenini söyler.
    const yalniz = gruplaVeDogrula([yerelRet, yerelKabul]);
    expect(yalniz.sonuc_gruplari.durum).toBe("bos");
    expect(yalniz.sonuc_gruplari.neden).toContain("ilk derece");
    expect(yalniz.veri).toMatchObject({ gruplar: [], okunan: 0, okunamayan: 0, ilk_derece: 2 });
  });

  test("hic_karar_okunmadiysa_bos_ve_nedenli", () => {
    const s = gruplaVeDogrula([]);
    expect(s.sonuc_gruplari.durum).toBe("bos");
    expect(s.sonuc_gruplari.neden).toContain("metni okunan karar yok");
    expect(s.veri).toEqual({ gruplar: [], okunan: 0, okunamayan: 0, ilk_derece: 0 });
  });

  test("girdi_degismez", () => {
    const l = [oku("bozma", { karar_tarihi: "2020-01-01" }), oku("bozma", { karar_tarihi: "2024-01-01" })];
    const once = structuredClone(l);
    grupla(l, 1);
    expect(l).toEqual(once);
  });
});

describe("grupImleri", () => {
  const im = (l: readonly OkunanKarar[], boyut = 3) => grupImleri(grupla(l, boyut));

  test("tek_tur_ust_kararlarla_birlikte_sayilir", () => {
    expect(im([oku("onama"), oku("onama")]).tekTur).toBe(true);
    expect(im([oku("onama"), oku("bozma")]).tekTur).toBe(false);
    expect(im([oku("onama"), oku("bozma", HGK)]).tekTur).toBe(false);
    expect(im([oku("onama", HGK), oku("onama")]).tekTur).toBe(true);
    // Okunamayan karar tür değildir; hiç tür yoksa «tek tür» de denmez.
    expect(im([oku("onama"), oku("onama"), oku("okunamadi"), oku("okunamadi", HGK)]).tekTur).toBe(true);
    expect(im([oku("okunamadi")]).tekTur).toBe(false);
    expect(im([]).tekTur).toBe(false);
  });

  test("tek_karar_ve_yalniz_karma_tek_tur_sayilmaz", () => {
    // Tek kararda karşılaştırma yoktur; `karma` zaten birden çok farklı sonuçtur.
    expect(im([oku("onama")])).toMatchObject({ tekTur: false, turSayisi: 1 });
    expect(im([oku("bozma"), ...Array.from({ length: 39 }, () => oku("okunamadi"))])).toMatchObject({ tekTur: false, turSayisi: 1, sonucuOkunan: 1, okunamayan: 39 });
    expect(im([oku("karma"), oku("karma"), oku("karma")])).toMatchObject({ tekTur: false, turSayisi: 1, sonucuOkunan: 3 });
  });

  test("sayilar_gosterilmeyeni_ve_ust_karari_da_kapsar", () => {
    const l = [...Array.from({ length: 6 }, () => oku("onama")), oku("bozma", HGK), oku("okunamadi"), oku("okunamadi", HGK)];
    expect(im(l, 1)).toMatchObject({ tekTur: false, turSayisi: 2, sonucuOkunan: 7, okunamayan: 2 });
    expect(im([])).toMatchObject({ turSayisi: 0, sonucuOkunan: 0, okunamayan: 0 });
  });

  test("kesik_ozet_yalniz_gosterilen_kararda_aranir", () => {
    const kesik = (k: Partial<Kunye> = {}): OkunanKarar => ({ ...oku("bozma", k), hukum_ozeti: "Hükmün BOZULMASINA; …" });
    expect(im([kesik()]).kesikOzet).toBe(true);
    expect(im([kesik(HGK)]).kesikOzet).toBe(true);
    expect(im([oku("bozma")]).kesikOzet).toBe(false);
    // Soldan kısalan özetin başındaki «…» gizli hüküm imi değildir.
    expect(im([{ ...oku("bozma"), hukum_ozeti: "…kararın BOZULMASINA" }]).kesikOzet).toBe(false);
    // Gösterilmeyen kararın özeti için uyarı yazılmaz.
    expect(im([oku("bozma", { karar_tarihi: "2024-01-01" }), kesik({ karar_tarihi: "2001-01-01" })], 1).kesikOzet).toBe(false);
  });

  test("gosterilen_karar_imi", () => {
    for (const l of [[oku("onama")], [oku("bozma", HGK)], [oku("okunamadi", HGK)]]) expect(im(l, 1).gosterilen).toBe(true); // sonucu okunamayan üst karar da gösterilir
    expect(im([oku("okunamadi")]).gosterilen).toBe(false); // yalnız sayılır
    expect(im([]).gosterilen).toBe(false);
  });

  test("karma_ve_ilk_derece_imi", () => {
    expect(im([oku("karma"), oku("onama")])).toMatchObject({ karmaVar: true, ilkDerece: 0 });
    expect(im([oku("karma", HGK)]).karmaVar).toBe(true);
    expect(im([oku("onama"), karariOku(aday(karar("davanın REDDİNE"), YEREL))])).toMatchObject({ karmaVar: false, ilkDerece: 1 });
  });
});
