// `toplu_sorgu` yanıt kısaltması (Görev 2): src/toplu/kisalt.ts. Saf mantık: Node ortamında koşar.
//
// Künyeler ve notlar sentetiktir; boyları gerçek yanıttaki kadardır.

import { describe, expect, test } from "vitest";

import { DOKUM_AZAMI } from "../../src/toplu/dokum";
import type { IsSatiri } from "../../src/toplu/is";
import { ZARF_AZAMI_KARAKTER } from "../../src/araclar/toplu-sorgu";
import { GOSTERILEN_AZAMI, kisalt } from "../../src/toplu/kisalt";
import { DogrulamaSonucu, Kunye, KurumBelgesi, MevzuatKunye } from "../../src/tipler";

const boy = (v: unknown): number => JSON.stringify(v).length;

/** `alinti`: eşleşen maddenin alıntısı. `no`: kaydın kimliği (aynı `no` = aynı kayıt). */
const mevzuat = (no: number, alinti: string, madde = "344"): MevzuatKunye =>
  MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${100_000 + no}`,
    mevzuat_no: String(1000 + no),
    ad: `Sentetik Sözleşmeler ve Borç İlişkileri Kanunu ${no}`,
    tur: "KANUN",
    tertip: "5",
    rg_tarihi: "2011-02-04",
    rg_sayisi: "27836",
    resmi_link: `https://mevzuat.ornek.test/mevzuat/${100_000 + no}`,
    tr_uri: `tr://kanun/${1000 + no}`,
    eslesen_maddeler: [{ madde_no: madde, tr_uri: `tr://kanun/${1000 + no}/m${madde}`, alinti, skor: 0.031 }],
    kaynak_kolu: "arsiv_tohum",
    alinma_zamani: "2026-12-20T10:00:00.000+03:00",
  });
const karar = (no: number): Kunye =>
  Kunye.parse({
    tip: "karar",
    kaynak: "bedesten",
    kimlik: `bedesten:${1_000_000_000 + no}`,
    tur: "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "3. Hukuk Dairesi",
    esas_no: `2020/${no}`,
    karar_no: `2021/${no}`,
    karar_tarihi: "2021-05-04",
    resmi_link: `https://mevzuat.ornek.test/ictihat/${1_000_000_000 + no}`,
    tr_uri: `tr://yargitay/3-hukuk-dairesi/2020-${no}/2021-${no}`,
  });

const satir = (ad: string, o: Partial<IsSatiri> = {}): IsSatiri => ({
  tip: "toplu_is",
  ad,
  arac: "mevzuat_ara",
  kosu: "tam",
  neden: null,
  ayni: null,
  durum: "sonuc_var",
  uyari: [],
  notlar: [],
  dogrulama: null,
  kayitlar: [],
  gosterilen: o.kayitlar?.length ?? 0,
  toplam: null,
  adaylar: null,
  belge_sirasi: null,
  ...o,
});
const hukum = (no: number): DogrulamaSonucu =>
  DogrulamaSonucu.parse({
    tip: "dogrulama",
    atif: { tur: "karar", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: `2020/${no}`, karar_no: `2021/${no}` },
    var: true,
    kunye_eslesir: false,
    alinti_eslesir: "bilinmiyor",
    yururlukte: "bilinmiyor",
    hata_kodu: "kunye_uyusmaz",
    resmi_link: `https://mevzuat.ornek.test/ictihat/${1_000_000_000 + no}`,
    dogrulama_kaynagi: "canli",
  });
const atif = (ad: string, no: number, o: Partial<IsSatiri> = {}) => satir(ad, { arac: "kunye_dogrula", dogrulama: hukum(no), uyari: ["olumsuz_bulgu_var"], ...o });

const alinti = (isler: readonly IsSatiri[], ad: string): string[] =>
  isler.find((i) => i.ad === ad)!.kayitlar.flatMap((k) => (k.tip === "mevzuat" ? (k.eslesen_maddeler ?? []).map((m) => m.alinti) : []));
const bul = (isler: readonly IsSatiri[], ad: string): IsSatiri => isler.find((i) => i.ad === ad)!;

/** Her adımı ayrı ayrı görebilen küçük yanıt: 2 atıf, biri ortak kayıt taşıyan 2 arama. */
const ornek = (): IsSatiri[] => [
  atif("a1", 1, { notlar: ["n".repeat(300)] }),
  atif("a2", 2, { notlar: ["kısa not"], adaylar: { arama: "tam", soz: "aday", kayitlar: [karar(11), karar(12), karar(13)], belge_sirasi: null } }),
  satir("k1", { notlar: ["m".repeat(200)], kayitlar: [1, 2, 3, 4, 5].map((n) => mevzuat(n, String(n).repeat(400))), toplam: 40, uyari: ["bayat_veri"] }),
  satir("k2", { notlar: ["m".repeat(200)], kayitlar: [5, 6, 7, 8, 9].map((n) => mevzuat(n, String(n).repeat(400))), toplam: 5 }),
];

/** `azami`yi verilen sonuçtan bir karakter küçük tutarak `ornek`te bir sonraki adımı zorlar. */
const birSonraki = (isler: readonly IsSatiri[]): IsSatiri[] => kisalt(ornek(), boy(isler) - 1).isler;

/** `ornek`in `kosul` tutan ilk kısaltma adımı. */
function adimdaki(kosul: (isler: readonly IsSatiri[]) => boolean): IsSatiri[] {
  let isler = ornek();
  for (let adim = 0; adim < 10 && !kosul(isler); adim++) isler = birSonraki(isler);
  expect(kosul(isler)).toBe(true);
  return isler;
}

describe("kısaltma sırası", () => {
  test("sigan_yanit_degismez", () => {
    const isler = ornek();
    expect(kisalt(isler, boy(isler))).toEqual({ isler, kirpilan: [], dusen: [] });
    expect(kisalt([], 100)).toEqual({ isler: [], kirpilan: [], dusen: [] });
    expect(ZARF_AZAMI_KARAKTER).toBe(35_000);
    expect(GOSTERILEN_AZAMI).toBe(5);
  });

  test("sira_tasarimdaki_gibi", () => {
    const s0 = ornek();
    // 1a. Yinelenen kaydın alıntısı düşer; öbür alıntılar, notlar ve künye sayısı durur.
    const s1 = birSonraki(s0);
    expect(alinti(s1, "k2")).toEqual(["", ...[6, 7, 8, 9].map((n) => String(n).repeat(400))]);
    expect(alinti(s1, "k1")).toEqual(alinti(s0, "k1"));
    expect(bul(s1, "k1").notlar).toHaveLength(1);
    // 1b. Alıntılar 150 karaktere iner.
    const s2 = birSonraki(s1);
    expect(alinti(s2, "k1")).toEqual([1, 2, 3, 4, 5].map((n) => `${String(n).repeat(149)}…`));
    expect(bul(s2, "k1").notlar).toHaveLength(1);
    // 2. Arama notları düşer; atıf notu durur.
    const s3 = birSonraki(s2);
    expect([bul(s3, "k1").notlar, bul(s3, "k2").notlar]).toEqual([[], []]);
    expect(bul(s3, "a1").notlar[0]).toHaveLength(300);
    expect(bul(s3, "k1").kayitlar).toHaveLength(5);
    // 3. Künye 5 → 3 → 1; `gosterilen` uyar, `toplam` durur. Aday listesi de aynı sınıra uyar.
    const s4 = birSonraki(s3);
    expect(bul(s4, "k1")).toMatchObject({ gosterilen: 3, toplam: 40 });
    expect(bul(s4, "k1").kayitlar).toHaveLength(3);
    expect(bul(s4, "k1").notlar).toEqual(["yer yetmedi: 2 künye düştü; bu aramayı tek başına sorun"]);
    expect(bul(s4, "a2").adaylar!.kayitlar).toHaveLength(3);
    expect(bul(s4, "a2").notlar).toEqual(["kısa not"]);
    const s5 = birSonraki(s4);
    expect(bul(s5, "k1").gosterilen).toBe(1);
    expect(bul(s5, "k1").kayitlar.map((k) => k.kimlik)).toEqual([mevzuat(1, "").kimlik]);
    expect(bul(s5, "a2").adaylar!.kayitlar.map((k) => k.kimlik)).toEqual([karar(11).kimlik]);
    expect(bul(s5, "a1").notlar[0]).toHaveLength(300);
    // 4. Atıf notları 120 karaktere iner.
    const s6 = birSonraki(s5);
    expect(bul(s6, "a1").notlar).toEqual([`${"n".repeat(119)}…`]);
    expect(bul(s6, "a2").notlar).toEqual(["kısa not", "yer yetmedi: 2 aday düştü"]);
    expect(s6.map((i) => i.ad)).toEqual(["a1", "a2", "k1", "k2"]);
    // 5. Son çare: sondaki arama düşer, öndeki durur.
    const s7 = birSonraki(s6);
    expect(s7.map((i) => i.ad)).toEqual(["a1", "a2", "k1"]);
  });

  test("yinelenen_alinti_once_duser", () => {
    const isler = ornek();
    const s = kisalt(isler, boy(isler) - 1);
    // Yetiyorsa yalnız yinelenen alıntı düşer; kaydın künyesi, madde numarası ve adresi kalır.
    expect(s.kirpilan).toEqual(["k2"]);
    const [ilk] = bul(s.isler, "k2").kayitlar as MevzuatKunye[];
    expect(ilk).toEqual({ ...mevzuat(5, ""), eslesen_maddeler: [{ ...mevzuat(5, "").eslesen_maddeler![0], alinti: "" }] });
  });

  test("ayni_kanunun_baska_maddesi_yinelenen_sayilmaz", () => {
    const isler = [satir("k1", { kayitlar: [mevzuat(1, "x".repeat(400), "344")] }), satir("k2", { kayitlar: [mevzuat(1, "y".repeat(400), "49")] })];
    expect(alinti(kisalt(isler, boy(isler) - 1).isler, "k2")).toEqual([`${"y".repeat(149)}…`]);
  });

  test("alintinin_ilki_dustuyse_ikincisi_kalir", () => {
    // Ortak kayıt k1'de 5., k2'de 1. sıradadır: künye 1'e inince k1'deki düşer, alıntı k2'de durmalıdır.
    const isler = adimdaki((s) => bul(s, "k1").kayitlar.length === 1);
    expect(alinti(isler, "k2")).toEqual([`${"5".repeat(149)}…`]);
  });
});

describe("bültenlerde aranan konu", () => {
  const KAPSAM = "reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373, 372. Daha eskileri için sayfa: 2.";
  const bulten = (no: number, baslik = 10): KurumBelgesi =>
    KurumBelgesi.parse({
      tip: "kurum_belgesi",
      kaynak: "reklam",
      kimlik: `reklam:${no}`,
      kurum: "Reklam Kurulu",
      tur: "REKLAM_KURULU_BULTENI",
      sayi: String(no),
      tarih: "2026-10-08",
      baslik: `${no} sayılı bülten`,
      metin_durumu: "acilabilir",
      resmi_link: `https://ticaret.ornek.test/${no}.pdf`,
      tr_uri: `tr://kurul/reklam/${no}`,
      eslesen_bolumler: Array.from({ length: baslik }, (_, i) => `2026/${i + 1} · ${"b".repeat(80)}`),
    });
  const isler = (): IsSatiri[] => [
    satir("r1", { arac: "kurum_karari_ara", notlar: [KAPSAM, "m".repeat(200)], kayitlar: [bulten(374), bulten(373, 2), bulten(372)], toplam: 3 }),
    satir("r2", { arac: "kurum_karari_ara", notlar: [KAPSAM, "m".repeat(200)], kayitlar: [bulten(374, 3)], toplam: 1 }),
  ];
  const kapsamNotlari = new Map(["r1", "r2"].map((ad) => [ad, KAPSAM]));
  const birAz = (s: readonly IsSatiri[]) => kisalt(isler(), boy(s) - 1, kapsamNotlari);

  test("once_basliklar_azalir_kapsam_notu_satirla_birlikte_duser", () => {
    // 1. Karar başlıkları 3'e iner, kaçının düştüğü yazar; notlar ve künyeler durur.
    const s1 = birAz(isler()).isler;
    expect(bul(s1, "r1").kayitlar.map((k) => (k as KurumBelgesi).eslesen_bolumler!.length)).toEqual([3, 2, 3]);
    expect(bul(s1, "r1").notlar).toEqual([KAPSAM, "m".repeat(200), "yer yetmedi: 14 karar başlığı düştü; bu aramayı tek başına sorun"]);
    expect(bul(s1, "r2")).toEqual(isler()[1]);
    // 2. Öbür notlar düşer, kapsam notu kalır.
    const s2 = birAz(s1).isler;
    expect(bul(s2, "r1").notlar).toEqual([KAPSAM, "yer yetmedi: 14 karar başlığı düştü; bu aramayı tek başına sorun"]);
    expect(bul(s2, "r2").notlar).toEqual([KAPSAM]);
    // 3. Künye sayısı iner; başlık sayısı yalnız kalan künyelerindir.
    const s3 = birAz(s2).isler;
    expect(bul(s3, "r1").kayitlar).toHaveLength(1);
    expect(bul(s3, "r1").notlar).toEqual([KAPSAM, "yer yetmedi: 2 künye düştü; bu aramayı tek başına sorun", "yer yetmedi: 7 karar başlığı düştü; bu aramayı tek başına sorun"]);
    // 4. Satır düşer: notsuz satır kalmaz.
    const son = birAz(s3);
    expect(son.isler.map((i) => i.ad)).toEqual(["r1"]);
    expect(son.dusen).toEqual(["r2"]);
    expect(bul(son.isler, "r1").notlar[0]).toBe(KAPSAM);
    // Kapsam notu verilmeyen aramada kural eskisi gibidir.
    expect(bul(kisalt(isler(), boy(s2)).isler, "r2").notlar).toEqual([]);
  });
});

describe("kısalmayanlar ve bildirilenler", () => {
  test("uyari_ve_hukum_korunur_kalan_kunyenin_linki_kisalmaz_dusen_sayisi_yazilir", () => {
    const kume = (isler: readonly IsSatiri[]) => ({
      uyari: isler.map((i) => [i.ad, i.uyari]),
      hukum: isler.map((i) => [i.ad, i.dogrulama]),
      baglanti: new Set(isler.flatMap((i) => [i.dogrulama?.resmi_link, ...i.kayitlar.map((k) => k.resmi_link), ...(i.adaylar?.kayitlar ?? []).map((k) => k.resmi_link)])),
    });
    // Künye sayısına dokunulmayan adımlarda (alıntı, arama notu) ve künyesi az olan yanıtta (atıf notu) üç küme de aynıdır.
    const once = ornek();
    let isler = once;
    for (let adim = 0; adim < 3; adim++) {
      isler = birSonraki(isler);
      expect(kume(isler)).toEqual(kume(once));
    }
    const tekKunyeli = [atif("a1", 1, { notlar: ["n".repeat(300)] }), satir("k1", { kayitlar: [mevzuat(1, "x")], uyari: ["bayat_veri", "sorgu_dar_olabilir"] })];
    const s = kisalt(tekKunyeli, boy(tekKunyeli) - 1);
    expect(s.kirpilan).toEqual(["a1"]);
    expect(kume(s.isler)).toEqual(kume(tekKunyeli));
    // Künye sayısı inince uyarı ve hüküm yine aynıdır; kalan künyenin bağlantısı kısalmaz, uydurulmaz.
    isler = adimdaki((s) => bul(s, "a1").notlar[0]!.length <= 120);
    expect(kume(isler).uyari).toEqual(kume(once).uyari);
    expect(kume(isler).hukum).toEqual(kume(once).hukum);
    for (const b of kume(isler).baglanti) expect(kume(once).baglanti).toContain(b);
    for (const i of isler) {
      const ilk = bul(once, i.ad);
      expect(i.kayitlar.length).toBeGreaterThanOrEqual(Math.min(1, ilk.kayitlar.length));
      const dusen = ilk.kayitlar.length - i.kayitlar.length, dusenAday = (ilk.adaylar?.kayitlar.length ?? 0) - (i.adaylar?.kayitlar.length ?? 0);
      expect(i.notlar.filter((n) => n.startsWith("yer yetmedi:"))).toEqual([
        ...(dusen > 0 ? [`yer yetmedi: ${dusen} künye düştü; bu aramayı tek başına sorun`] : []),
        ...(dusenAday > 0 ? [`yer yetmedi: ${dusenAday} aday düştü`] : []),
      ]);
    }
    expect(isler.flatMap((i) => i.notlar.filter((n) => n.startsWith("yer yetmedi:")))).toHaveLength(3);
  });

  test("notu dusen aramada eksik satirin sayisi uyarida kalir", () => {
    const uyari = ["ayristirma_kaymasi_olasi", "okunamayan_satir/1"];
    const is = satir("k", { arac: "kurum_karari_ara", uyari, notlar: ["örnek: listede 5 satır var, 1'i okunamadı; resmî sayfaya bakın: https://liste.invalid/"] });
    const [kalan] = kisalt([is], boy([is]) - 1).isler;
    expect(kalan).toMatchObject({ uyari, notlar: [] });
  });

  test("kirpilan_isin_adi_doner", () => {
    const isler = [satir("k1", { kayitlar: [mevzuat(1, "x".repeat(400))] }), satir("k2", { arac: "karar_ara", kayitlar: [karar(2)] }), atif("a1", 1)];
    expect(kisalt(isler, boy(isler) - 1)).toMatchObject({ kirpilan: ["k1"], dusen: [] });
    // Kısalma öncesi satırlar bozulmaz (girdi değişmez).
    const once = ornek();
    kisalt(once, 3_000);
    expect(once).toEqual(ornek());
  });

  test("son_carede_is_dusen_listesinde", () => {
    // Yalnız en kısa hâldeki iki atıfa yetecek yer.
    const azami = boy(adimdaki((s) => bul(s, "a1").notlar[0]!.length <= 120).slice(0, 2));
    const son = kisalt(ornek(), azami);
    expect(boy(son.isler)).toBeLessThanOrEqual(azami);
    expect(son.dusen).toEqual(["k1", "k2"]);
    expect(son.isler.map((i) => i.ad)).toEqual(["a1", "a2"]);
    // Düşen iş kısalan sayılmaz: dökümde «yapılamadı» yazar, «kısaltıldı» değil.
    expect(son.kirpilan).toEqual(["a1", "a2"]);
  });

  test("belge_notu_ancak_aramalar_dusunce_atiftan_once_kisalir", () => {
    const isler = [atif("a1", 1), satir("b1", { arac: "karar_getir", belge_sirasi: 0, notlar: ["b".repeat(300)] }), satir("k1", { arac: "karar_ara", kayitlar: [karar(2)] })];
    const aramasiz = isler.slice(0, 2);
    expect(kisalt(isler, boy(aramasiz))).toEqual({ isler: aramasiz, kirpilan: [], dusen: ["k1"] });
    const s = kisalt(isler, boy(aramasiz) - 1);
    expect(s).toMatchObject({ kirpilan: ["b1"], dusen: ["k1"] });
    expect(bul(s.isler, "b1").notlar).toEqual([`${"b".repeat(119)}…`]);
    expect(kisalt(isler, boy(s.isler) - 1)).toMatchObject({ kirpilan: ["b1"], dusen: ["a1", "k1"] });
  });

  test("atif_notu_azalmadan_atif_dusmez", () => {
    const notlar = ["1".repeat(300), "2".repeat(300), "3".repeat(300)];
    const isler = [
      atif("a1", 1, { notlar }),
      atif("a2", 2, { notlar: ["hüküm", "kısa ek", "bir tane daha"], adaylar: { arama: "tam", soz: "aday", kayitlar: [karar(11)], belge_sirasi: null } }),
      satir("b1", { arac: "karar_getir", belge_sirasi: 0, notlar: ["b".repeat(300)] }),
    ];
    const kisaNotlu = isler.map((i) => ({ ...i, notlar: i.notlar.map((n) => (n.length > 120 ? `${n.slice(0, 119)}…` : n)) }));
    // Önce bütün notlar kısalır; o da yetmezse ilk not kalır, öbürlerinin sayısı yazılır.
    expect(kisalt(isler, boy(kisaNotlu)).isler).toEqual(kisaNotlu);
    const s = kisalt(isler, boy(kisaNotlu) - 1);
    expect(s.dusen).toEqual([]);
    expect(bul(s.isler, "a1").notlar).toEqual([`${"1".repeat(119)}…`, "2 not daha; bu atfı tek başına sorun"]);
    // Sayı sözünden kısa notlar durur: yerine söz yazmak yanıtı uzatırdı.
    expect(bul(s.isler, "a2").notlar).toEqual(["hüküm", "kısa ek", "bir tane daha"]);
    for (const ad of ["a1", "a2"]) expect(bul(s.isler, ad)).toMatchObject({ dogrulama: bul(isler, ad).dogrulama, adaylar: bul(isler, ad).adaylar, uyari: ["olumsuz_bulgu_var"] });
    // Ancak bundan sonra sondaki atıf düşer.
    expect(kisalt(isler, boy(s.isler) - 1)).toMatchObject({ dusen: ["a2"], kirpilan: ["a1", "b1"] });
  });

  test("dusen_atif_girdideki_ogesiyle_geri_gonderilir", () => {
    // `dusen` girdinin adlarıdır: atıfın yazıldığı hâl ve `konu` yalnız girdidedir, satırdan yeniden kurulsaydı «aynen» olmazdı.
    const girdi = [1, 2, 3].map((n) => ({ ad: `a${n}`, atif: `3. HD 2020/${n} E. 2021/${n} K.`, konu: `konu ${n}` }));
    const isler = girdi.map(({ ad }, i) => atif(ad, i + 1));
    const { dusen } = kisalt(isler, boy(isler.slice(0, 1)));
    expect(girdi.filter((g) => dusen.includes(g.ad))).toEqual(girdi.slice(1));
  });

  test("asli_dusen_ayni_is_de_duser", () => {
    // Aslı düşen `ayni` satırı kalsaydı kayıtsız, «tam» bir iş gibi okunurdu.
    const isler = [satir("k4", { ayni: "k9" }), satir("k9", { kayitlar: [mevzuat(1, "x".repeat(100))] })];
    expect(kisalt(isler, boy(isler) - 150)).toEqual({ isler: [], kirpilan: [], dusen: ["k4", "k9"] });
  });

  test("vekil_cifti_bolunmez", () => {
    const isler = [satir("k1", { kayitlar: [mevzuat(1, `${"x".repeat(148)}${"😀".repeat(50)}`)] })];
    const [a] = alinti(kisalt(isler, boy(isler) - 1).isler, "k1");
    expect(a).toBe(`${"x".repeat(148)}…`);
  });
});

describe("boy", () => {
  /** Planın en kötü durumu: 20 atıf (300 karakterlik not), 5'inde 3'er aday, 10 arama × 5 künye × 400 karakterlik alıntı, 5 belge. */
  const enKotu = (): IsSatiri[] => [
    ...Array.from({ length: 20 }, (_, i) =>
      atif(`atif_uzun_ad_${100 + i}`, 4000 + i, {
        notlar: ["n".repeat(300)],
        ...(i % 4 === 0 ? { adaylar: { arama: "tam" as const, soz: "aday; sözünüzü desteklediği doğrulanmadı, metnini okuyun", kayitlar: [0, 1, 2].map((j) => karar(5000 + 3 * i + j)), belge_sirasi: null } } : {}),
      }),
    ),
    ...Array.from({ length: 10 }, (_, i) =>
      satir(`arama_uzun_a_${100 + i}`, { kayitlar: [0, 1, 2, 3, 4].map((j) => mevzuat(10 * i + j, "ö".repeat(400))), toplam: 500, notlar: ["m".repeat(300)], uyari: ["bayat_veri", "sorgu_dar_olabilir"] }),
    ),
    ...Array.from({ length: 5 }, (_, i) => satir(`belge_uzun_a_${100 + i}`, { arac: "mevzuat_getir", belge_sirasi: i, notlar: ["b".repeat(300)] })),
  ];

  test("en_kotu_durumda_yanit_sigar", () => {
    const isler = enKotu();
    expect(boy(isler)).toBeGreaterThan(ZARF_AZAMI_KARAKTER);
    // Döküm (4.000), `kalanlar` (8.000) ve zarfın öbür alanları (1.000) çıkınca işlere kalan yer.
    const azami = ZARF_AZAMI_KARAKTER - DOKUM_AZAMI - 8_000 - 1_000;
    kisalt(enKotu(), azami); // ısınma: ölçülen, derlenmemiş kod olmasın
    const bas = performance.now();
    const s = kisalt(isler, azami);
    const sure = performance.now() - bas;
    expect(boy(s.isler)).toBeLessThanOrEqual(azami);
    expect(sure).toBeLessThanOrEqual(50);
    // Hiçbir iş kaybolmaz: ya satırı vardır ya da düşenlerdedir. Hiçbir atıf hükmü ve belge satırı düşmez.
    expect([...s.isler.map((i) => i.ad), ...s.dusen].sort()).toEqual(isler.map((i) => i.ad).sort());
    expect(s.dusen.every((ad) => ad.startsWith("arama_"))).toBe(true);
    expect(s.isler.filter((i) => i.dogrulama !== null)).toHaveLength(20);
  });

  test("yirmi_iki_binde_uc_notlu_yirmi_atif_kalir", () => {
    const isler = enKotu().map((i) => (i.dogrulama === null ? i : { ...i, notlar: ["n", "o", "p"].map((h) => h.repeat(300)) }));
    const s = kisalt(isler, 22_000);
    expect(boy(s.isler)).toBeLessThanOrEqual(22_000);
    expect(s.dusen.filter((ad) => ad.startsWith("atif_"))).toEqual([]);
    const atiflar = s.isler.filter((i) => i.dogrulama !== null);
    expect(atiflar).toHaveLength(20);
    for (const a of atiflar) {
      const ilk = bul(isler, a.ad);
      expect(a.notlar.slice(0, 2)).toEqual([`${"n".repeat(119)}…`, "2 not daha; bu atfı tek başına sorun"]);
      expect(a.dogrulama).toEqual(ilk.dogrulama);
      expect(a.adaylar?.kayitlar[0]).toEqual(ilk.adaylar?.kayitlar[0]);
    }
  });

  test("azami_hicbir_boyda_asilmaz", () => {
    const isler = enKotu();
    for (const azami of [2, 500, 2_000, 5_000, 10_000, 15_000, 20_000, 25_000, 30_000, 35_000, 60_000, 200_000]) {
      const s = kisalt(isler, azami);
      expect(boy(s.isler), String(azami)).toBeLessThanOrEqual(azami);
      expect([...s.isler.map((i) => i.ad), ...s.dusen].sort()).toEqual(isler.map((i) => i.ad).sort());
      expect(s.kirpilan.filter((ad) => s.dusen.includes(ad))).toEqual([]);
      // Atıf ancak bütün aramalar düştükten, belge ancak bütün atıflar düştükten sonra düşer.
      const kalan = (on: string) => s.isler.filter((i) => i.ad.startsWith(on)).length;
      if (kalan("atif_") < 20) expect(kalan("arama_")).toBe(0);
      if (kalan("belge_") < 5) expect(kalan("atif_")).toBe(0);
    }
  });
});
