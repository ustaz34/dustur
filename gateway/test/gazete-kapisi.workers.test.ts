// Bildirim Worker'ının kapıdaki dar girişi uçtan uca: gerçek RPC (`exports.GazeteKapisi`), gerçek bekçi ve yerel D1; kaynağın yerinde sahte çağırıcı durur, ağa çıkan istek testi düşürür. Metinler sentetiktir.
import { abortAllDurableObjects, createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { KovaBekcisi } from "../src/bekci";
import type { Env } from "../src/env";
import { GazeteKapisi } from "../src/gazete-kapisi";
import { GUNLUK_TAVAN, PAY_ADI } from "../src/gazete-kapisi-govde";
import type { KapiYaniti, KapiYuzu } from "../src/gazete/kapi-yuzu";
import type { GazeteKalemi } from "../src/gazete/tipler";
import { govdeGecerliMi } from "../src/kaynak/sema";
import { manifestler } from "../src/manifestler";
import { DB, hataliDb, kanun, sahteBaglam, temizle, yazBelge } from "./arsiv/sicak-ortak";
import { basari, bekciAl, hata, ortamiBitir, ortamiKur, tamamlat, type KaynakOrtami } from "./yardimci/bekci-ortami";

const KOVA = manifestler.kaynaklar.resmi_gazete.kova;
const TABAN = "https://www.resmigazete.gov.tr/eskiler/2026/12/";
const ab = sahteBaglam();

let ortam: KaynakOrtami;
let bekci: DurableObjectStub<KovaBekcisi>;
/** O testte günlüğe yazılan satırlar. */
let gunluk: () => string[];

/** İstanbul'da 27 Aralık 2026, 13.10. */
const SIMDI = new Date("2026-12-27T10:10:00Z");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: SIMDI });
  await temizle();
  ortam = await ortamiKur();
  const satirlar = vi.spyOn(console, "log").mockImplementation(() => undefined).mock.calls;
  const hatalar = vi.spyOn(console, "error").mock.calls; // `ortamiKur`un casusu: davranışı değişmez
  gunluk = () => [...satirlar, ...hatalar].map((a) => a.map(String).join(" "));
  bekci = await bekciAl(ortam, KOVA);
});
afterEach(() => {
  vi.useRealTimers();
  ortamiBitir(ortam);
});

/** Gerçek RPC ucu; tipi sözleşmedir (RPC tipi yanıtın birleşimini dağıtır). */
const kapi = exports.GazeteKapisi as unknown as KapiYuzu;
const sor = async <T>(soz: Promise<T>): Promise<T> => (await tamamlat(ortam, soz))[0];
/** Bağlaması değiştirilmiş kapı: RPC'siz, doğrudan. */
const dogrudan = (ek: Partial<Record<keyof Env, unknown>>): GazeteKapisi => new GazeteKapisi(createExecutionContext(), { ...env, ...ek } as Env);
const payKaydi = () => runInDurableObject(bekci, (_b: KovaBekcisi, durum) => durum.storage.list({ prefix: "pay:" }).then((m) => Object.fromEntries(m)));
const veriOf = <T>(y: KapiYaniti<T>): T => {
  if (!y.tamam) throw new Error(`beklenmeyen sebep: ${y.sebep}`);
  return y.veri;
};

const rgOgesi = (dosya: string, o: Record<string, unknown> = {}) => {
  const [, m, sira] = /^\d{8}(?:M(\d+))?(?:-(\d+))?\./.exec(dosya)!;
  const mukerrer = m === undefined ? null : Number(m);
  return { tip: "rg", kaynak: "resmi_gazete", kimlik: `rg:${dosya}`, tarih: "2026-12-27", mukerrer, sira: Number(sira ?? 0), baslik: `Sentetik ${dosya}`, url: TABAN + dosya, bicim: dosya.endsWith("pdf") ? "pdf" : "htm", resmi_link: TABAN + dosya, tr_uri: null, ...o };
};
const fihristYaniti = (dosyalar: string[], uyarilar: string[] = [], ek: Record<string, unknown> = {}) => basari({ ogeler: dosyalar.map((d) => rgOgesi(d)), toplam: dosyalar.length, uyarilar, ...ek });
const belgeYaniti = (metin: string, uyarilar: string[] = []) => basari({ kunye: null, mime: "text/html", metin, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar });
const kalem = (o: Partial<GazeteKalemi> = {}): GazeteKalemi => ({ gun: "2026-12-27", mukerrer: null, sira: 1, baslik: "Sentetik", resmi_link: `${TABAN}20261227-1.htm`, kaynak_kalemi: { url: `${TABAN}20261227-1.htm` }, ...o });

describe("günlük pay (bekçi)", () => {
  test("esanli_cagrilarda_tam_tavan_kadar_verilir", async () => {
    const sonuc = await Promise.all(Array.from({ length: 45 }, () => bekci.gunlukPay("deneme", "2026-12-27", 40)));
    expect(sonuc.filter(Boolean)).toHaveLength(40);
    expect(await payKaydi()).toEqual({ "pay:deneme": { gun: "2026-12-27", sayi: 40 } });
  });

  test("yeni_gun_eski_kaydi_siler_dunun_gec_cagrisi_sayaci_sifirlamaz", async () => {
    for (const beklenen of [true, true, false]) expect(await bekci.gunlukPay("deneme", "2026-12-27", 2)).toBe(beklenen);
    expect(await bekci.gunlukPay("deneme", "2026-12-28", 2)).toBe(true);
    expect(await payKaydi()).toEqual({ "pay:deneme": { gun: "2026-12-28", sayi: 1 } });
    expect(await bekci.gunlukPay("deneme", "2026-12-27", 2)).toBe(true);
    expect(await bekci.gunlukPay("deneme", "2026-12-28", 2)).toBe(false);
  });

  test("bekci_yeniden_baslayinca_surer_adlar_ayridir", async () => {
    expect(await bekci.gunlukPay("deneme", "2026-12-27", 1)).toBe(true);
    await abortAllDurableObjects();
    bekci = await bekciAl(ortam, KOVA);
    expect(await bekci.gunlukPay("deneme", "2026-12-27", 1)).toBe(false);
    expect(await bekci.gunlukPay("baska", "2026-12-27", 1)).toBe(true);
  });

  test("gecersiz_girdiye_pay_yoktur", async () => {
    for (const [ad, gun, tavan] of [["", "2026-12-27", 5], ["deneme", "2026-02-30", 5], ["deneme", "27.12.2026", 5], ["deneme", "2026-12-27", Number.NaN], ["deneme", "2026-12-27", 0]] as const) expect(await bekci.gunlukPay(ad, gun, tavan)).toBe(false);
    expect(await payKaydi()).toEqual({});
  });
});

describe("fihrist", () => {
  test("kalemler_mukerrerler_ve_geri_verilecek_kayit", async () => {
    ortam.yanitlayici = () => fihristYaniti(["20261227.pdf", "20261227-1.htm", "20261227-2.pdf"], ["mukerrer_sayi_var:1", "mukerrer_sayi_var:3"]);
    expect(await sor(kapi.fihrist({ gun: "2026-12-27" }))).toEqual({
      tamam: true,
      veri: {
        kalemler: [1, 2].map((sira) => {
          const adres = `${TABAN}20261227-${sira}.${sira === 1 ? "htm" : "pdf"}`;
          return { gun: "2026-12-27", mukerrer: null, sira, baslik: `Sentetik 20261227-${sira}.${sira === 1 ? "htm" : "pdf"}`, resmi_link: adres, kaynak_kalemi: { url: adres } };
        }),
        mukerrerler: [1, 3],
        sayi: null, // adaptör vermiyor
      },
    });
    expect(ortam.istekler).toMatchObject([{ kaynak: "resmi_gazete", islem: "fihrist", govde: { gun: "2026-12-27" } }]);
    expect(await payKaydi()).toEqual({ [`pay:${PAY_ADI}`]: { gun: "2026-12-27", sayi: 1 } });
  });

  test("mukerrer_sayinin_kalemi_numarasini_tasir_ve_geri_verilince_okunur", async () => {
    ortam.yanitlayici = ({ islem }) => (islem === "fihrist" ? fihristYaniti(["20261227M2-1.htm"]) : belgeYaniti("Metin."));
    const { kalemler } = veriOf(await sor(kapi.fihrist({ gun: "2026-12-27", mukerrer: 2 })));
    expect(kalemler).toMatchObject([{ mukerrer: 2, sira: 1 }]);
    expect(await sor(kapi.kalem(kalemler[0]!))).toEqual({ tamam: true, veri: { metin: "Metin.", tam: true } });
    expect(ortam.istekler.map((i) => i.govde)).toEqual([{ gun: "2026-12-27", mukerrer: 2 }, { url: `${TABAN}20261227M2-1.htm` }]);
  });

  test("asil_sayisi_olmayan_gunun_mukerrerleri_bildirilir", async () => {
    ortam.yanitlayici = () => hata("ayristirma", "yalniz_mukerrer_fihristi:1,2");
    expect(await sor(kapi.fihrist({ gun: "2026-12-27" }))).toEqual({ tamam: true, veri: { kalemler: [], mukerrerler: [1, 2], sayi: null } });
  });

  test("okunamayan_satir_bildirilir_ve_gunluge_yalniz_sayisi_yazilir", async () => {
    ortam.yanitlayici = () => fihristYaniti(["20261227-1.htm"], ["ayristirma_kaymasi_olasi"], { okunamayan_satir: 2, okunamayan_adlar: ["20261227-2-1.htm", "20261227-3.docx"] });
    expect(veriOf(await sor(kapi.fihrist({ gun: "2026-12-27" })))).toMatchObject({ kalemler: [{ sira: 1 }], okunamayan_satir: 2 });
    const satirlar = gunluk().filter((s) => s.includes("gazete_kapisi"));
    expect(satirlar.map((s) => JSON.parse(s))).toEqual([{ olay: "gazete_kapisi_eksik_liste", gun: "2026-12-27", mukerrer: null, okunamayan: 2, kesildi: false }]);
    expect(gunluk().join("\n")).not.toMatch(/Sentetik|docx/);
  });

  test("yalniz_gunun_pdf_i_bulunan_sayfa_bos_gun_sayilmaz", async () => {
    ortam.yanitlayici = () => fihristYaniti(["20261227.pdf"]);
    expect(await sor(kapi.fihrist({ gun: "2026-12-27" }))).toEqual({ tamam: false, sebep: "ayristirma_kaymasi" });
    ortam.yanitlayici = () => fihristYaniti(["20261227.pdf"], ["mukerrer_sayi_var:1"]);
    expect(veriOf(await sor(kapi.fihrist({ gun: "2026-12-27" })))).toEqual({ kalemler: [], mukerrerler: [1], sayi: null, okunamayan_satir: 1 });
  });

  test("404_bulunamadi_obur_sebepler_oldugu_gibi", async () => {
    ortam.yanitlayici = () => hata("http_404");
    expect(await sor(kapi.fihrist({ gun: "2026-12-27" }))).toEqual({ tamam: false, sebep: "bulunamadi" });
    ortam.yanitlayici = () => hata("http_502", "ayrinti disari cikmaz");
    expect(await sor(kapi.fihrist({ gun: "2026-12-26" }))).toEqual({ tamam: false, sebep: "http_502" });
  });

  test("gecersiz_gun_ve_mukerrer_pay_harcamaz", async () => {
    const girdiler = [{ gun: "2026-02-30" }, { gun: "2026-12-28" }, { gun: "1919-12-31" }, { gun: "20261227" }, { gun: null }, { gun: "2026-12-27", mukerrer: 0 }, { gun: "2026-12-27", mukerrer: 1.5 }, { gun: "2026-12-27", mukerrer: 1_000_000 }, { gun: "2026-12-27", mukerrer: "1" }];
    for (const g of girdiler) expect(await kapi.fihrist(g as { gun: string }), JSON.stringify(g)).toEqual({ tamam: false, sebep: "girdi" });
    expect(ortam.istekler).toEqual([]);
    expect(await payKaydi()).toEqual({});
  });
});

describe("kalem", () => {
  test("kirk_istekten_sonra_gunluk_tavan_ertesi_gun_yeniden", async () => {
    ortam.yanitlayici = () => belgeYaniti("Metin.");
    for (let i = 0; i < GUNLUK_TAVAN - 1; i++) expect(await bekci.gunlukPay(PAY_ADI, "2026-12-27", GUNLUK_TAVAN)).toBe(true);
    expect((await sor(kapi.kalem(kalem()))).tamam).toBe(true);
    expect(ortam.istekler).toHaveLength(1);
    expect(await kapi.kalem(kalem())).toEqual({ tamam: false, sebep: "gunluk_tavan" });
    expect(await kapi.fihrist({ gun: "2026-12-27" })).toEqual({ tamam: false, sebep: "gunluk_tavan" });
    expect(ortam.istekler).toHaveLength(1);

    vi.setSystemTime(new Date("2026-12-27T20:59:00Z")); // İstanbul'da hâlâ 27 Aralık
    expect(await kapi.kalem(kalem())).toEqual({ tamam: false, sebep: "gunluk_tavan" });
    vi.setSystemTime(new Date("2026-12-27T21:01:00Z")); // İstanbul'da 28 Aralık
    expect((await sor(kapi.kalem(kalem()))).tamam).toBe(true);
    expect(await payKaydi()).toEqual({ [`pay:${PAY_ADI}`]: { gun: "2026-12-28", sayi: 1 } });
  });

  test("geri_gelen_kayda_korlemesine_guvenilmez", async () => {
    const url = `${TABAN}20261227-1.htm`;
    const bozuk = [undefined, null, "metin", [], {}, { url: 5 }, { url, islem: "fihrist" }, { url: "https://www.resmigazete.gov.tr/" }, { url: `${url}?a=1` }, { url: "https://example.com/eskiler/2026/12/20261227-1.htm" }, { url: `${TABAN}../../20261227-1.htm` }, { url: `${TABAN}20261232-1.htm` }, { url: `${TABAN}20261228-1.htm` }, { url: `${TABAN}20261127-1.htm` }, { url: `${url}\n` }];
    for (const kaynak_kalemi of bozuk) expect(await kapi.kalem(kalem({ kaynak_kalemi })), JSON.stringify(kaynak_kalemi)).toEqual({ tamam: false, sebep: "girdi" });
    expect(await kapi.kalem(null as unknown as GazeteKalemi)).toEqual({ tamam: false, sebep: "girdi" });
    expect(ortam.istekler).toEqual([]);
    expect(await payKaydi()).toEqual({});
  });

  test("kabul_edilen_kayit_kalem_getir_semasindan_gecer", async () => {
    ortam.yanitlayici = () => belgeYaniti("Metin.");
    for (const dosya of ["20261227-1.htm", "20261227-12.pdf", "20261227M1-3.htm", "20261227.pdf"]) {
      const kaynak_kalemi = { url: TABAN + dosya };
      expect(govdeGecerliMi("resmi_gazete", "kalem_getir", kaynak_kalemi)).toBe(true);
      expect((await sor(kapi.kalem(kalem({ kaynak_kalemi })))).tamam, dosya).toBe(true);
    }
    expect(ortam.istekler.map((i) => i.islem)).toEqual(Array(4).fill("kalem_getir"));
  });

  test("govdesi_resim_ya_da_bos_olan_belge_metinsizdir", async () => {
    for (const yanit of [belgeYaniti("Resmî Gazete\nKARAR", ["govde_resim_olabilir"]), belgeYaniti(" \n"), hata("pdf_donusturulemedi", "metin_katmani_yok"), hata("pdf_donusturulemedi", "metin_resimde_olabilir"), hata("ayristirma", "bos_metin")]) {
      ortam.yanitlayici = () => yanit;
      expect(await sor(kapi.kalem(kalem())), JSON.stringify(yanit)).toEqual({ tamam: true, veri: { metin: null, tam: false } });
    }
  });

  test("bozuk_belge_ve_404_metinsiz_sayilmaz", async () => {
    for (const [yanit, sebep] of [[hata("pdf_donusturulemedi", "bozuk"), "pdf_donusturulemedi"], [hata("ayristirma_kaymasi", "kalem_degil"), "ayristirma_kaymasi"], [hata("http_404"), "bulunamadi"], [hata("zaman_asimi"), "zaman_asimi"]] as const) {
      ortam.yanitlayici = () => yanit;
      expect(await sor(kapi.kalem(kalem()))).toEqual({ tamam: false, sebep });
    }
  });

  test("kesik_metin_tam_degildir", async () => {
    ortam.yanitlayici = () => belgeYaniti("Yarım", ["boyut_kirpildi"]);
    expect(await sor(kapi.kalem(kalem()))).toEqual({ tamam: true, veri: { metin: "Yarım", tam: false } });
  });

  test("devre_acikken_acan_sebep_doner_ve_siteye_istek_gitmez", async () => {
    ortam.yanitlayici = () => hata("http_403");
    expect(await sor(kapi.kalem(kalem()))).toEqual({ tamam: false, sebep: "http_403" });
    expect(await sor(kapi.kalem(kalem()))).toEqual({ tamam: false, sebep: "http_403" });
    expect(ortam.istekler).toHaveLength(1);
  });
});

const KANUN_METNI = [
  "Madde 1 – (Değişik: 15/5/2008-5763/1 md.) Amaç.",
  "Madde 2 – (1) (Değişik: 10/12/2026-7599/3 md.) Yeni hüküm.",
  "Madde 3 – Bu Kanun yayımı tarihinde yürürlüğe girer.",
  "Madde 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
].join("\n");
const yonetmelik = (no: string, ad: string, kimlik = `bedesten_mevzuat:${no}`) => kanun(no, { kaynak: "bedesten", kimlik, ad, tur: "YONETMELIK", tertip: null, tr_uri: null });
const YONETMELIK_METNI = "MADDE 1- (1) Amaç.\nMADDE 2- (1) (Değişik:RG-24/5/2025-32909) Süre on dört gündür.\nMADDE 3- (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.";
const canli = { vektorle: false, alinma_zamani: "2026-12-20T09:00:00.000+03:00" };
const BOS = { tamam: true, veri: { metin: null, metin_gunu: null, son_degisiklik: null } };

describe("arşiv: madde, ad, islendiMi", () => {
  /** Bekçiye uzanan ilk çağrıda düşer. */
  const bekcisiz = () =>
    dogrudan({
      BEKCI: new Proxy({}, {
        get: () => {
          throw new Error("bekçi çağrıldı");
        },
      }),
    });

  test("arsiv_bosken_null_doner_hata_vermez", async () => {
    expect(await kapi.madde({ adres: "tr://kanun/5346", madde: "6" })).toEqual(BOS);
    expect(await kapi.madde({ ad: "Olmayan Yönetmelik", madde: "6" })).toEqual(BOS);
    expect(await kapi.ad("tr://yonetmelik/40863")).toEqual({ tamam: true, veri: { ad: null } });
    expect(await kapi.islendiMi({ kanun: "5346", degistiren: "7599" })).toEqual({ tamam: true, veri: { islendi: false, metin_gunu: null } });
  });

  test("bekciye_ve_kaynaga_gitmez_d1e_yazmaz", async () => {
    await yazBelge(ab, kanun("5346", { ad: "ÖRNEK ENERJİ KANUNU" }), KANUN_METNI, canli);
    const kota = () => DB.prepare("SELECT * FROM kota ORDER BY 1, 2").all().then((r) => JSON.stringify(r.results));
    const once = await kota();
    const k = bekcisiz();
    expect(veriOf(await k.madde({ adres: "tr://kanun/5346", madde: "2" })).metin).toContain("Yeni hüküm");
    expect(veriOf(await k.madde({ ad: "Olmayan Yönetmelik", madde: "2" })).metin).toBeNull();
    expect(veriOf(await k.ad("tr://kanun/5346")).ad).toBe("ÖRNEK ENERJİ KANUNU");
    expect(veriOf(await k.islendiMi({ kanun: "5346", degistiren: "7599" })).islendi).toBe(true);
    expect(await kota()).toBe(once);
    expect(ortam.istekler).toEqual([]);
    expect(await payKaydi()).toEqual({});
  });

  test("kanun_maddesi_gunu_ve_metnin_son_degisikligi", async () => {
    await yazBelge(ab, kanun("5346"), KANUN_METNI, canli);
    const y = veriOf(await kapi.madde({ adres: "tr://kanun/5346", madde: "1" }));
    expect(y).toEqual({ metin: expect.stringContaining("Amaç."), metin_gunu: "2026-12-20", son_degisiklik: "2026-12-10" });
    expect(y.metin).not.toContain("Yeni hüküm");
    for (const madde of ["99", "ek cetvel", ""]) expect(await kapi.madde({ adres: "tr://kanun/5346", madde }), madde).toEqual(BOS);
  });

  test("tohum_metninin_gunu_yukleme_gunu_degil_goruntu_gunudur", async () => {
    await yazBelge(ab, kanun("5346"), KANUN_METNI, { ...canli, kaynak: "tohum", kaynak_kolu: "arsiv_tohum", kaynak_veri: JSON.stringify({ goruntu_tarihi: "2026-12-15" }) });
    expect(veriOf(await kapi.madde({ adres: "tr://kanun/5346", madde: "1" })).metin_gunu).toBe("2026-12-15");
    expect(veriOf(await kapi.islendiMi({ kanun: "5346", degistiren: "7599" }))).toEqual({ islendi: true, metin_gunu: "2026-12-15" });
  });

  test("yonetmelik_adresle_ve_adla_bulunur", async () => {
    await yazBelge(ab, yonetmelik("20237", "ÖRNEK SÖZLEŞMELER YÖNETMELİĞİ"), YONETMELIK_METNI, canli);
    const beklenen = { metin: expect.stringContaining("on dört gündür"), metin_gunu: "2026-12-20", son_degisiklik: "2025-05-24" };
    expect(veriOf(await kapi.madde({ adres: "tr://yonetmelik/20237", madde: "2" }))).toEqual(beklenen);
    expect(veriOf(await kapi.madde({ ad: "Örnek Sözleşmeler Yönetmeliği", madde: "2" }))).toEqual(beklenen);
    expect(veriOf(await kapi.madde({ adres: null, ad: "Örnek Sözleşmeler Yönetmeliği", madde: "2" } as unknown as { madde: string }))).toEqual(beklenen); // `Etkilenen.adres` null olabilir
    expect(veriOf(await kapi.ad("tr://yonetmelik/20237")).ad).toBe("ÖRNEK SÖZLEŞMELER YÖNETMELİĞİ");
    expect(veriOf(await kapi.ad("tr://teblig/20237")).ad).toBeNull();
  });

  test("hangisi_oldugu_bilinmeyen_duzenleme_ve_madde_verilmez", async () => {
    await yazBelge(ab, yonetmelik("100", "ORTAK ADLI YÖNETMELİK", "bedesten_mevzuat:1"), YONETMELIK_METNI, canli);
    await yazBelge(ab, yonetmelik("101", "ORTAK ADLI YÖNETMELİK", "bedesten_mevzuat:2"), YONETMELIK_METNI, canli);
    await yazBelge(ab, yonetmelik("101", "BAŞKA YÖNETMELİK", "bedesten_mevzuat:3"), YONETMELIK_METNI, canli);
    expect(await kapi.madde({ ad: "Ortak Adlı Yönetmelik", madde: "2" })).toEqual(BOS);
    expect(await kapi.madde({ adres: "tr://yonetmelik/101", madde: "2" })).toEqual(BOS);
    expect(veriOf(await kapi.ad("tr://yonetmelik/101")).ad).toBeNull();

    await yazBelge(ab, kanun("5346"), "Madde 1 – Amaç.\nGeçici Madde 1 – Birinci metin.\nGeçici Madde 1 – İkinci metin.", canli);
    expect(await kapi.madde({ adres: "tr://kanun/5346", madde: "geçici 1" })).toEqual(BOS);
  });

  test("mevzuat_olmayan_adres_nulldir_eksik_girdi_girdi_hatasidir", async () => {
    expect(await kapi.madde({ adres: "tr://rg/2026-12-27/1", madde: "1" })).toEqual(BOS);
    expect(await kapi.ad("tr://kurul/kvkk/2026-1")).toEqual({ tamam: true, veri: { ad: null } });
    expect(await kapi.madde({ madde: "1" })).toEqual({ tamam: false, sebep: "girdi" });
    expect(await kapi.madde({ adres: "tr://kanun/5346" } as unknown as { madde: string })).toEqual({ tamam: false, sebep: "girdi" });
    expect(await kapi.ad(5 as unknown as string)).toEqual({ tamam: false, sebep: "girdi" });
  });

  test("islendi_mi_notta_dipnotta_ve_cizelgede_gorur", async () => {
    const govde = "Madde 1 – Amaç.\nMadde 2 – Süre altı aydır.[1]\nMadde 3 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const metinler = {
      not: KANUN_METNI,
      dipnot: `${govde}\n[1] 10/12/2026 tarihli ve 7599 sayılı Kanunun 3 üncü maddesiyle, bu maddede yer alan “üç ay” ibaresi “altı ay” şeklinde değiştirilmiştir.`,
      khk: "Madde 1 – (Değişik: 2/7/2018-KHK-7599/84 md.) Amaç.\nMadde 2 – Yürütme.",
    };
    for (const [ad, metin] of Object.entries(metinler)) {
      await temizle();
      await yazBelge(ab, kanun("5346"), metin, canli);
      for (const no of ["5346", "tr://kanun/5346"]) expect(await kapi.islendiMi({ kanun: no, degistiren: "7599" }), ad).toEqual({ tamam: true, veri: { islendi: true, metin_gunu: "2026-12-20" } });
      expect(await kapi.islendiMi({ kanun: "5346", degistiren: "7600" }), ad).toEqual({ tamam: true, veri: { islendi: false, metin_gunu: "2026-12-20" } });
    }
    // Yalnız tohumun ayrı alandaki çizelgesinde duran kanun: metinde aranarak bulunamaz.
    await temizle();
    await yazBelge(ab, kanun("5346"), govde, { ...canli, kaynak: "tohum", kaynak_kolu: "arsiv_tohum", kaynak_veri: JSON.stringify({ goruntu_tarihi: "2026-12-15", degisiklik_tablosu: "5763\n3\n26/5/2008\n7599\n2\n11/12/2026" }) });
    expect(veriOf(await kapi.islendiMi({ kanun: "5346", degistiren: "7599" })).islendi).toBe(true);
  });

  test("kismi_metinde_bulunmayan_degisiklik_islenmedi_sayilmaz", async () => {
    await yazBelge(ab, kanun("5346"), KANUN_METNI, { ...canli, tamlik: "kismi" });
    expect(veriOf(await kapi.islendiMi({ kanun: "5346", degistiren: "7600" }))).toEqual({ islendi: false, metin_gunu: null });
    expect(veriOf(await kapi.islendiMi({ kanun: "5346", degistiren: "7599" }))).toEqual({ islendi: true, metin_gunu: "2026-12-20" });
  });

  test("islendi_mi_numara_olmayan_girdiyi_reddeder", async () => {
    for (const g of [{ kanun: "İş Kanunu", degistiren: "7599" }, { kanun: "5346", degistiren: "tr://kanun/7599" }, { kanun: "tr://khk/5346", degistiren: "7599" }, { kanun: "5346" }, { kanun: "5346", degistiren: "" }]) {
      expect(await kapi.islendiMi(g as { kanun: string; degistiren: string }), JSON.stringify(g)).toEqual({ tamam: false, sebep: "girdi" });
    }
  });

  test("okunamayan_arsiv_yok_sayilmaz", async () => {
    await yazBelge(ab, kanun("5346"), KANUN_METNI, canli);
    const { db } = hataliDb(DB, /FROM (?:belge|parca)/);
    const k = dogrudan({ ARSIV_SICAK: db });
    expect(await k.madde({ adres: "tr://kanun/5346", madde: "1" })).toEqual({ tamam: false, sebep: "baglanti_kesildi" });
    expect(await k.ad("tr://kanun/5346")).toEqual({ tamam: false, sebep: "ic_hata" });
    expect(await k.islendiMi({ kanun: "5346", degistiren: "7599" })).toEqual({ tamam: false, sebep: "ic_hata" });
    expect(await dogrudan({ ARSIV_SICAK: undefined }).ad("tr://kanun/5346")).toEqual({ tamam: false, sebep: "kaynak_aktif_degil" });
    expect(gunluk().join("\n")).not.toContain("sahte_d1_hatasi");
  });
});

test("beklenmeyen_hatanin_iletisi_ne_yanitta_ne_gunlukte", async () => {
  const k = dogrudan({
    BEKCI: {
      idFromName: () => {
        throw new Error("gizli ileti");
      },
    },
  });
  expect(await k.kalem(kalem())).toEqual({ tamam: false, sebep: "ic_hata" });
  expect(gunluk()).toEqual([JSON.stringify({ olay: "gazete_kapisi_ic_hata" })]);
});

test("rpc_yuzeyi_alti_yontemdir", () => {
  expect(Object.getOwnPropertyNames(GazeteKapisi.prototype).sort()).toEqual(["ad", "arizalar", "constructor", "fihrist", "islendiMi", "kalem", "madde"]);
});
