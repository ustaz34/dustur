// `yakinMaddeler` (konu araması, Görev 6): sözlüğün, `kanun_dili` aramasının ve bulunan kanunların maddelerinden tek liste. Düz Node; sözlük sahtedir, kenar başlıkları üretilen gerçek dosyadandır.

import { describe, expect, test, vi } from "vitest";

import { yakinMaddeler } from "../src/araclar/yakin-maddeler";
import { maddeAdresi, type MevzuatKolu } from "../src/arsiv/mevzuat-kolu";
import type { MevzuatKunye } from "../src/tipler";

vi.mock("../src/uretilen/konu-sozlugu.json?raw", async () => {
  const { ftsSorgusu, normalMetin } = await import("../src/arsiv/normal");
  const m = (kanun: string, kimlik: string, madde_no: string, adresli = true) => ({ kimlik: `bedesten_mevzuat:${kimlik}`, kanun, madde_no, tr_uri: adresli ? `tr://kanun/${kanun}/m${madde_no}` : null });
  const girisler = [
    { sozler: ["kira tespit"], maddeler: [m("6098", "103273", "344"), m("6098", "103273", "345")] },
    { sozler: ["ödeme emrine itiraz"], maddeler: [m("2004", "102993", "62", false)] },
    { sozler: ["başlıksız konu"], maddeler: [m("9001", "1", "7")] },
  ];
  const sozcukler = girisler.flatMap((g) => g.sozler).flatMap((s) => normalMetin(s).split(" "));
  return { default: { kaynak: { yaml_sha256: "", tohum_sha256: "" }, girisler, terimler: Object.fromEntries(sozcukler.map((s) => [s, ftsSorgusu(s).ifade!.split(" OR ")])) } };
});

type Ozel = { tertip?: string | null; tur?: string };
/** Arşiv kolunun künyesi; `maddeler` eşleşen maddelerdir. Güncel seriden olmayan kanunun adresi yoktur. */
function kunye(no: string, id: string, maddeler: string[] = [], { tertip = "5", tur = "Kanun" }: Ozel = {}): MevzuatKunye {
  const guncel = tur === "Kanun" && (tertip === "4" || tertip === "5");
  const k: MevzuatKunye = {
    tip: "mevzuat", kaynak: "bedesten", kimlik: `bedesten_mevzuat:${id}`, mevzuat_no: no, ad: `${no} SAYILI`, tur, tertip, rg_tarihi: null, rg_sayisi: null, gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`, tr_uri: guncel ? `tr://kanun/${no}` : null, validity_signal: null, bayatlik: null, consensus_signal: null,
  };
  return maddeler.length === 0 ? k : { ...k, eslesen_maddeler: maddeler.map((m) => ({ madde_no: m, tr_uri: maddeAdresi(k.tr_uri ?? k.kimlik, k, m), alinti: "…", skor: 0.03 })) };
}
const kol = (ogeler: MevzuatKunye[], kanunIci?: Record<string, string[]>): MevzuatKolu => ({ ogeler, uyarilar: [], notlar: [], basarisiz: null, ...(kanunIci === undefined ? {} : { kanunIci: new Map(Object.entries(kanunIci)) }) });
/** Kolun künyeleri yanıtın sonuçlarıdır. */
const uret = (k: MevzuatKolu | null, dilKolu: MevzuatKolu | null = null, ifade = "sözlükte olmayan") => yakinMaddeler({ ifade, sonuclar: k?.ogeler ?? [], kol: k, dilKolu });

const TBK = "tr://kanun/6098";
const IIK = "bedesten_mevzuat:102993";

describe("kanun_ici", () => {
  test("kanun_ici_bicimi: numara ve başlık; yanıtta duran ve geçici madde yazılmaz", () => {
    expect(uret(kol([kunye("6098", "103273", ["343"])], { [TBK]: ["343", "345", "gecici_1", "352"] }))).toEqual([
      { neden: "kanun_ici", kanun: "6098", maddeler: "345 Kira bedeli / Dava açma süresi ve kararın etkisi; 352 Dava yoluyla / Kiracıdan kaynaklanan sebeplerle" },
    ]);
    // Hepsi yanıttaysa ya da geçiciyse kanun da yazılmaz.
    expect(uret(kol([kunye("6098", "103273", ["343"])], { [TBK]: ["343", "gecici_1", "ek_gecici_2", "muvakkat_3"] }))).toEqual([]);
    // Numarasız madde: `mevzuat_getir`in `madde` alanı numara ister.
    const NUMARASIZ = ["gecici", "muvakkat", "ek_gecici", "ek"];
    expect(uret(kol([kunye("6098", "103273", ["343"])], { [TBK]: ["343", ...NUMARASIZ] }))).toEqual([]);
    expect(uret(null, kol([kunye("6098", "103273", NUMARASIZ)]))).toEqual([]);
  });

  test("hukumsuz_madde_yazilmaz", () => {
    expect(uret(kol([kunye("2004", "102993", [], { tertip: "3" })], { [IIK]: ["12", "62"] }))).toEqual([{ neden: "kanun_ici", kanun: "2004", maddeler: "62 Süresi ve şekli" }]);
  });

  test("kanun numarası baştaki sıfırlar atılarak yazılır", () => {
    const [ici] = uret(kol([kunye("02004", "102993", [], { tertip: "3" })], { [IIK]: ["62"] }));
    const [dil] = uret(null, kol([kunye("02004", "102993", ["62"], { tertip: "3" })]));
    for (const y of [ici, dil]) expect(y).toMatchObject({ kanun: "2004" });
  });

  test("ilk_uc_kanun_on_madde: yönetmelik yer tutmaz, dördüncü kanun gelmez; on madde eşleşenler çıkarılmadan sayılır", () => {
    const yonetmelik = kunye("46293", "Y1", ["1"], { tertip: null, tur: "YONETMELIK" });
    const onDort = Array.from({ length: 14 }, (_, i) => `${i + 1}`);
    const k = kol([kunye("9001", "1", ["1"]), yonetmelik, kunye("9002", "2"), kunye("9003", "3"), kunye("9004", "4")], {
      "bedesten_mevzuat:Y1": ["2"],
      "tr://kanun/9004": ["1"],
      "tr://kanun/9003": ["8"],
      "tr://kanun/9002": ["gecici_1", ...onDort],
      "tr://kanun/9001": onDort,
    });
    expect(uret(k)).toEqual([
      { neden: "kanun_ici", kanun: "9001", maddeler: "2; 3; 4; 5; 6; 7; 8; 9; 10" },
      { neden: "kanun_ici", kanun: "9002", maddeler: "1; 2; 3; 4; 5; 6; 7; 8; 9; 10" },
      { neden: "kanun_ici", kanun: "9003", maddeler: "8" },
    ]);
  });

  test("ortak_numarali_eski_kanun_yazilmaz: numarayla çağrı güncel adaşını açar; yerine dördüncü kanun da gelmez", () => {
    const harita = { "bedesten_mevzuat:32": ["5"], "tr://kanun/3201": ["5"], "tr://kanun/9001": ["1"], "tr://kanun/9002": ["2"], "tr://kanun/9003": ["3"] };
    const oburleri = [kunye("9001", "1"), kunye("9002", "2"), kunye("9003", "3")];
    const kanunlari = (ilk: MevzuatKunye) => uret(kol([ilk, ...oburleri], harita)).map((y) => (y as { kanun: string }).kanun);
    expect(kanunlari(kunye("3201", "32", [], { tertip: "3" }))).toEqual(["9001", "9002"]);
    expect(kanunlari(kunye("3201", "33"))).toEqual(["3201", "9001", "9002"]);
    expect(kanunlari({ ...kunye("3201", "33"), tr_uri: null })).toEqual(["3201", "9001", "9002"]); // künyede adres yazmasa da güncel kanundur
    // `kanun_dili` aramasında da
    expect(uret(null, kol([kunye("3201", "32", ["5"], { tertip: "3" }), kunye("9001", "1", ["1"])]))).toEqual([{ neden: "kanun_dili", tr_uri: "tr://kanun/9001/m1" }]);
  });

  test("haritada_olmayan_kanun_atlanir: kenar başlığıyla ya da anlamla öne çıkan kanunun ögesi yoktur, sonrakiler gelir", () => {
    const ogeler = [kunye("6098", "103273", ["344"]), kunye("9001", "1")];
    expect(uret(kol(ogeler, { "tr://kanun/9001": ["3"], "tr://kanun/9999": ["1"] }))).toEqual([{ neden: "kanun_ici", kanun: "9001", maddeler: "3" }]);
    expect(uret(kol(ogeler, {}))).toEqual([]);
    expect(uret(kol(ogeler))).toEqual([]); // sorgu düştü ya da hiç istenmedi: harita yok
    expect(uret(null)).toEqual([]);
  });

  test("madde numarası `mevzuat_getir`in yazımındadır: ek 2, 179/B, 53/Ç", () => {
    expect(uret(kol([kunye("9001", "1")], { "tr://kanun/9001": ["ek_2", "179_b", "53_ç", "mukerrer_20_b"] }))).toEqual([{ neden: "kanun_ici", kanun: "9001", maddeler: "ek 2; 179/B; 53/Ç; mükerrer 20/B" }]);
    // Adresi olmayan maddenin `madde` alanı da öyledir: 1960 öncesi kanun, Türkçe harfli madde.
    expect(uret(null, kol([kunye("9010", "10", ["179_b", "ek_2"], { tertip: "3" }), kunye("9001", "1", ["53_ç"])]))).toEqual([
      { neden: "kanun_dili", kanun: "9010", madde: "179/B" },
      { neden: "kanun_dili", kanun: "9010", madde: "ek 2" },
      { neden: "kanun_dili", kanun: "9001", madde: "53/Ç" },
    ]);
  });
});

describe("sözlük ve kanun_dili", () => {
  test("sozluk_bicimi: güncel kanunda adres, 1960 öncesinde kanun ve madde", () => {
    expect(uret(null, null, "kira tespit davası")).toEqual([
      { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m344", baslik: "Kira bedeli / Belirlenmesi" },
      { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m345", baslik: "Kira bedeli / Dava açma süresi ve kararın etkisi" },
    ]);
    expect(uret(null, null, "ödeme emrine itiraz süresi")).toEqual([{ neden: "sozluk", soz: "ödeme emrine itiraz", kanun: "2004", madde: "62", baslik: "Süresi ve şekli" }]);
  });

  test("sira_ve_yineleme: aynı madde yalnız en üstteki ögede; sıra sozluk, kanun_dili, kanun_ici", () => {
    const k = kol([kunye("6098", "103273", ["343"])], { [TBK]: ["344", "343", "347", "352"] });
    expect(uret(k, kol([kunye("6098", "103273", ["344", "347"])]), "kira tespit davası")).toEqual([
      { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m344", baslik: "Kira bedeli / Belirlenmesi" },
      { neden: "sozluk", soz: "kira tespit", tr_uri: "tr://kanun/6098/m345", baslik: "Kira bedeli / Dava açma süresi ve kararın etkisi" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/6098/m347", baslik: "Bildirim yoluyla / Genel olarak" },
      { neden: "kanun_ici", kanun: "6098", maddeler: "352 Dava yoluyla / Kiracıdan kaynaklanan sebeplerle" },
    ]);
    // `sonuclar`da eşleşen madde üç yoldan da yazılmaz.
    const hepsi = kol([kunye("6098", "103273", ["344", "345", "347"])], { [TBK]: ["344", "345", "347"] });
    expect(uret(hepsi, kol([kunye("6098", "103273", ["344", "347"])]), "kira tespit davası")).toEqual([]);
  });

  test("canlı künyenin adresi yoksa madde kimliğinden tanınır: yanıtta duran madde yeniden yazılmaz", () => {
    const canli = { ...kunye("6098", "103273", ["344", "345"]), tertip: null, tr_uri: null };
    const k = kol([kunye("6098", "103273", ["344", "345"])], { [TBK]: ["344", "345", "352"] });
    expect(yakinMaddeler({ ifade: "kira tespit davası", sonuclar: [canli], kol: k, dilKolu: null })).toEqual([{ neden: "kanun_ici", kanun: "6098", maddeler: "352 Dava yoluyla / Kiracıdan kaynaklanan sebeplerle" }]);
  });

  test("kanun_dili_uc_bir_bir: ilk kanunun 3, sonraki ikisinin 1 maddesi; adresi olmayan kanunda kanun ve madde", () => {
    const dil = kol([kunye("9001", "1", ["1", "2", "3", "4", "5"]), kunye("2004", "102993", ["62", "67", "68", "69"], { tertip: "3" }), kunye("9003", "3", ["1", "2"]), kunye("9004", "4", ["1", "2", "3"])]);
    expect(uret(null, dil)).toEqual([
      { neden: "kanun_dili", tr_uri: "tr://kanun/9001/m1" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/9001/m2" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/9001/m3" },
      { neden: "kanun_dili", kanun: "2004", madde: "62", baslik: "Süresi ve şekli" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/9003/m1" },
    ]);
  });

  test("kanun_dili: yönetmelik sayılmaz, geçici ve hükümsüz madde yer tutmaz; yanıtta duranın yerine sıradaki alınmaz", () => {
    const yonetmelik = kunye("46293", "Y1", ["1"], { tertip: null, tur: "YONETMELIK" });
    const dil = kol([yonetmelik, kunye("6098", "103273", ["gecici_1", "344", "347", "350", "352"]), kunye("2004", "102993", ["12", "62"], { tertip: "3" })]);
    expect(uret(kol([kunye("6098", "103273", ["347"])]), dil)).toEqual([
      { neden: "kanun_dili", tr_uri: "tr://kanun/6098/m344", baslik: "Kira bedeli / Belirlenmesi" },
      { neden: "kanun_dili", tr_uri: "tr://kanun/6098/m350", baslik: "Gereksinim, yeniden inşa ve imar" },
      { neden: "kanun_dili", kanun: "2004", madde: "62", baslik: "Süresi ve şekli" },
    ]);
  });

  test("basliksiz_madde: `baslik` alanı yazılmaz, `maddeler`de yalnız numara durur", () => {
    const [s, d, i] = uret(kol([kunye("9001", "1")], { "tr://kanun/9001": ["7", "8", "9"] }), kol([kunye("9001", "1", ["8"])]), "başlıksız konu");
    expect(s).toEqual({ neden: "sozluk", soz: "başlıksız konu", tr_uri: "tr://kanun/9001/m7" });
    expect(d).toEqual({ neden: "kanun_dili", tr_uri: "tr://kanun/9001/m8" });
    for (const y of [s, d]) expect(y).not.toHaveProperty("baslik");
    expect(i).toEqual({ neden: "kanun_ici", kanun: "9001", maddeler: "9" });
  });
});
