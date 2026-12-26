// Tek işin koşusu (`src/toplu/kosu.ts`): neden sırası, yarış, eksik kalan arama ve arşivde denenen karar metni. Uçtan uca davranış `yurut.test.ts`tedir; burada pay istenen miktara getirilerek koşulur.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kararGetirZarfi } from "../../src/araclar/karar";
import type { BekciReddi } from "../../src/bekci-reddi";
import { DerinlikHatasi } from "../../src/derinlik";
import { GirdiHatasi } from "../../src/federasyon";
import { SEBEPLER, type Sebep } from "../../src/tipler";
import { aramaCoz, belgeCoz, type AramaAraci } from "../../src/toplu/coz";
import { aramaKos, bagliDegilMi, eksikNedeni, engelNedeni, isiKos, metinKos, sinirla, YARIS_PAYI_MS } from "../../src/toplu/kosu";
import { ISLER_BITIS_MS, payKur, type CagriPayi, type IsPayi, type KovaEngeli } from "../../src/toplu/pay";
import type { Zarf } from "../../src/zarf";
import { arsivKanunu, arsivSahtesi, duzen, hata, kararKunyesi, nefes, type Duzen, type Icerik, type Kanun, type Karar } from "./duzen";

const arsivdekiMetin = vi.hoisted(() => ({ metin: null as string | null }));
vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a),
  arsivMevzuatGetir: async () => (arsivdekiMetin.metin === null ? { tur: "yok" } : { tur: "bulundu", kunye: arsivKanunu("6098", "TÜRK BORÇLAR KANUNU"), metin: arsivdekiMetin.metin, ham_sha256: "a".repeat(64), ayiklama: null }),
}));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({
  ...(await asil<object>()),
  arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a),
  arsivdenKararGetir: async () =>
    arsivdekiMetin.metin === null
      ? { durum: "yok", notlar: [] }
      : { durum: "bulundu", kolu: "arsiv_soguk", uyarilar: [], notlar: [], belge: { kunye: kararKunyesi(KARAR), mime: "text/plain", metin: arsivdekiMetin.metin, ham_sha256: "a".repeat(64), ham_b64: "", uyarilar: [] } },
}));

beforeEach(() => {
  arsivdekiMetin.metin = null;
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const KARAR: Karar = { daire: "3. Hukuk Dairesi", esas: "2019/1", karar: "2020/1", konular: ["kira"] };
const HEMEN = { arsivde: sinirla(3), canliSirasi: Promise.resolve() };
const isi = (d: Duzen, arac: AramaAraci, girdi: unknown) => {
  const is = aramaCoz(arac, girdi, d.ctx.manifestler);
  if (!is.tamam) throw new Error(is.aciklama);
  return is;
};
const belgeIsi = (d: Duzen, b: { tr_uri?: string; kimlik?: string; sorgu?: string }) => {
  const is = belgeCoz({ ad: "b1", ...b }, d.ctx.manifestler);
  if (!is.tamam) throw new Error(is.aciklama);
  return is;
};
const tut = (pay: CagriPayi, toplam: number, karar = 0): void => expect(pay.ayir({ toplam, karar, okuma: 0 }, []).tamam).toBe(true);

describe("eksik kalma nedeni", () => {
  const zarf = (kaynaklar: Partial<Zarf["kaynaklar_durumu"][number]>[] = [{}], durum: Zarf["durum"] = "sonuc_var"): Zarf =>
    ({ durum, sebep: null, kaynaklar_durumu: kaynaklar.map((k) => ({ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 1, ...k })) }) as Zarf;
  const is = (iz: Partial<{ reddedilen: number; engelli: false | KovaEngeli; bekciReddi: boolean; dusen: string[] }>, kalan = 1): IsPayi =>
    ({ ctx: { sonAn: 1_000, saat: { simdi: () => 1_000 - kalan } }, iz: () => ({ gonderilen: 0, reddedilen: 0, engelli: false, bekciReddi: false, dusen: [], ...iz }) }) as unknown as IsPayi;
  const DUSTU = [{ durum: "erisilemedi", sebep: "http_500" }] as const;

  // Birden çok neden varsa en uzun bekleten yazılır: ajan erken gönderirse iş yine düşer (g3 incelemesi, beşinci koşul).
  test("sira", () => {
    const HIZ = { durum: "erisilemedi", sebep: "hiz_siniri" } as const;
    const ASIM = { durum: "erisilemedi", sebep: "zaman_asimi" } as const;
    const hepsi = { reddedilen: 1, engelli: "kaynak_hizi", bekciReddi: true } as const;
    expect(eksikNedeni(is({ ...hepsi, engelli: "kaynak_engeli" }, 0), zarf([HIZ]))).toBe("kaynak_engeli");
    expect(eksikNedeni(is(hepsi, 0), zarf([HIZ]))).toBe("kaynak_hizi");
    expect(eksikNedeni(is({ ...hepsi, engelli: false }, 0), zarf([HIZ]))).toBe("hiz_siniri");
    expect(eksikNedeni(is({ reddedilen: 1 }, 0), zarf([HIZ, ASIM]))).toBe("sure");
    expect(eksikNedeni(is({ reddedilen: 1 }), zarf([HIZ]))).toBe("istek_payi"); // reddedilen istek zarfta hız sınırı diye görünür
    expect(eksikNedeni(is({}), zarf())).toBeNull();
  });

  // Kaynağın düşüşü `iz()`de yoktur (5xx kovayı kapatmaz), zarftan okunur; yine her nedenin önündedir.
  test("kaynagin_dususu_oburlerinden_once", () => {
    for (const iz of [{}, { reddedilen: 1 }, { bekciReddi: true }, { reddedilen: 1, engelli: "kaynak_hizi", bekciReddi: true }] as const) {
      for (const kalan of [0, 1]) {
        expect(eksikNedeni(is(iz, kalan), zarf([...DUSTU]))).toBe("kaynak_engeli");
        expect(eksikNedeni(is(iz, kalan), zarf([{ durum: "erisilemedi", sebep: "hiz_siniri" }, ...DUSTU]))).toBe("kaynak_engeli");
      }
    }
    expect(eksikNedeni(is({}), zarf([], "kaynak_erisilemedi"))).toBe("kaynak_engeli"); // hiçbir kaynak yok
    for (const kalan of [0, 1]) expect(eksikNedeni(is({}, kalan), zarf([{ durum: "erisilemedi", sebep: "hiz_siniri" }]))).toBe("kaynak_hizi"); // bekçiye sorulmadan bilinen engel
    // Zaman aşımı süre bittiyse çağrının kendi bitişidir, bitmediyse kaynağındır.
    expect([0, 1].map((kalan) => eksikNedeni(is({}, kalan), zarf([{ durum: "erisilemedi", sebep: "zaman_asimi" }])))).toEqual(["sure", "kaynak_engeli"]);
  });

  // Kaynağın yanıt verdiği sebepler kapalı listedir; listede olmayan her sebepte kaynak yanıt vermemiş sayılır.
  test("sebebin_nedeni", () => {
    const nedenleri = Object.fromEntries([...SEBEPLER, "http_404", "http_400", "http_403", "http_500", "http_503"].map((s) => [s, engelNedeni(s as Sebep, false)]));
    expect(nedenleri).toEqual({
      ...Object.fromEntries(["indeks_yok", "http_404", "kaynak_aktif_degil", "izin_bekliyor", "ayristirma", "ayristirma_kaymasi", "pdf_donusturulemedi", "http_400"].map((s) => [s, "kayit_gelmedi"])),
      ...Object.fromEntries(["insan_dogrulamasi", "zaman_asimi", "baglanti_kesildi", "tls", "tr_isci_cevrimdisi", "http_403", "http_500", "http_503"].map((s) => [s, "kaynak_engeli"])),
      hiz_siniri: "kaynak_hizi",
    });
    expect(["istek_payi", "jeton_yok", "kuyruk_dolu"].map((s) => engelNedeni(s as BekciReddi, true))).toEqual(["istek_payi", "hiz_siniri", "hiz_siniri"]);
    expect([engelNedeni("zaman_asimi", true), engelNedeni("indeks_yok", true), engelNedeni(null, true)]).toEqual(["sure", "kayit_gelmedi", "kaynak_engeli"]);
  });

  // Bekçinin kendi hatası da zarfta `ayristirma` yazar: kaynağın okunamayan yanıtından izdeki `kapi_hatasi` ayırır. Kaynak sorumlu değildir, yeniden göndermek işe yarar.
  test("kapinin_kendi_hatasi_kayit_gelmedi_degildir", () => {
    const OKUNAMADI = [{ durum: "erisilemedi", sebep: "ayristirma" }] as const;
    expect([[], ["ayristirma"], ["kapi_hatasi"], ["ayristirma", "kapi_hatasi"]].map((dusen) => eksikNedeni(is({ dusen }), zarf([...OKUNAMADI])))).toEqual(["kayit_gelmedi", "kayit_gelmedi", "kapi_hatasi", "kapi_hatasi"]);
    expect([engelNedeni("kapi_hatasi", false), engelNedeni("kapi_hatasi", true)]).toEqual(["kapi_hatasi", "kapi_hatasi"]);
    expect(eksikNedeni(is({ dusen: ["kapi_hatasi"], bekciReddi: true }), zarf([...OKUNAMADI]))).toBe("kapi_hatasi"); // 45 sn yetmeyebilir
    expect(eksikNedeni(is({ dusen: ["kapi_hatasi"], engelli: "kaynak_hizi" }), zarf([...OKUNAMADI]))).toBe("kaynak_hizi");
    expect(eksikNedeni(is({ dusen: ["kapi_hatasi"] }), zarf([...OKUNAMADI]), true)).toBeNull(); // yalnız arşiv işi
  });

  // `http_400` iki şeydir: kapının bulduğu sayfa ötesi (kaynak yanıt verdi) ve kaynağın kendi reddi. Zarf ayırmaz, izdeki `gecici_400` ayırır.
  test("kaynagin_gecici_400u_kaynak_engelidir", () => {
    const RET = [{ durum: "erisilemedi", sebep: "http_400" }] as const;
    expect([[], ["http_400"], ["gecici_400"], ["http_400", "gecici_400"]].map((dusen) => eksikNedeni(is({ dusen }), zarf([...RET])))).toEqual(["kayit_gelmedi", "kayit_gelmedi", "kaynak_engeli", "kaynak_engeli"]);
    expect(engelNedeni("gecici_400", true)).toBe("kaynak_engeli");
  });

  // «Bağlı değil, aranmadı» yalnız sorulabilecek hiçbir kaynak yoksa söylenir: biri sorulduysa aranmıştır. Arşiv canlı kaynak değildir.
  test("bagli_kaynagi_olan_is_aranmistir", () => {
    const dusen = (...sebepler: Sebep[]) => sebepler.map((sebep) => ({ durum: "erisilemedi", sebep }) as const);
    const ARSIV = { kaynak: "arsiv", durum: "erisilemedi", sebep: "http_404" } as const;
    expect([dusen("kaynak_aktif_degil"), dusen("kaynak_aktif_degil", "izin_bekliyor"), [...dusen("kaynak_aktif_degil"), ARSIV]].map((k) => bagliDegilMi(zarf(k)))).toEqual([true, true, true]);
    expect([dusen("kaynak_aktif_degil", "http_404"), [...dusen("kaynak_aktif_degil"), {}], [{}], [ARSIV]].map((k) => bagliDegilMi(zarf(k)))).toEqual([false, false, false, false]);
    expect(bagliDegilMi({ ...zarf([]), sebep: "kaynak_aktif_degil" })).toBe(true);
  });

  // Kayıt gelmemesi en son yazılır: öbürlerinden biri varken yeniden göndermek işe yarar.
  test("kayit_gelmedi_en_sondadir", () => {
    const YOK = { durum: "erisilemedi", sebep: "indeks_yok" } as const;
    for (const [iz, kalan, neden] of [[{}, 1, "kayit_gelmedi"], [{ reddedilen: 1 }, 1, "istek_payi"], [{ bekciReddi: true }, 1, "hiz_siniri"], [{}, 0, "sure"], [{ engelli: "kaynak_hizi" }, 1, "kaynak_hizi"]] as const) expect(eksikNedeni(is(iz, kalan), zarf([YOK])), neden).toBe(neden);
  });

  test("arsiv_kaynagin_yerine_gecmez", () => expect(eksikNedeni(is({}), zarf([{}, { kaynak: "arsiv", durum: "erisilemedi", sebep: "zaman_asimi" }]))).toBeNull());

  test("yalniz_arsiv_isinde_reddedilen_eksiklik_degil", () => {
    expect(eksikNedeni(is({ reddedilen: 3 }), zarf([...DUSTU]), true)).toBeNull();
    expect(eksikNedeni(is({ reddedilen: 3 }, 0), zarf(), true)).toBe("sure");
  });
});

describe("arama", () => {
  // Bedesten üç alanda da boş döner, yedek mevzuat.gov.tr'ye pay kalmaz: zarf «sonuç yok» der, iş demez.
  test("yedege_sorulamayan_bos_arama_yapilamadi", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    tut(pay, 9);
    const is = isi(d, "mevzuat_ara", { ifade: "Hâkimler Sentetik Kanunu" });
    const s = await aramaKos(pay, d.ctx, is, HEMEN);
    expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_ara", "bedesten/mevzuat_ara"]);
    expect([s.kosu, s.neden]).toEqual(["yapilamadi", "istek_payi"]);
  });

  test("arsive_bakilamayan_bos_arama_tam_degil", async () => {
    for (const [satirPayi, hatali, neden] of [
      [0, true, "kaynak_engeli"],
      [5_000_000, false, "okuma_payi"],
    ] as const) {
      const d = duzen();
      if (hatali) d.arsiv.once = () => Promise.reject(new Error("sahte"));
      const pay = payKur(d.ctx);
      const is = isi(d, "karar_ara", { metin: '"kira"' });
      if (satirPayi > 0) d.arsiv.kararKolu = async () => ({ ogeler: [], uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"], notlar: [], basarisiz: null });
      const s = await aramaKos(pay, d.ctx, is, HEMEN);
      expect([s.kosu, s.neden]).toEqual(["yapilamadi", neden]);
    }
  });

  // Düşen ek arama kayıt getiren işi de yarım bırakır; kaynağın yanıt verip kayıt vermediği ek arama bırakmaz: yeniden göndermek aynı sonucu verir.
  test("dusen_ek_arama_kayitli_iste", async () => {
    for (const [ikinci, kosu, neden] of [[hata("http_500"), "yarim", "kaynak_engeli"], [hata("ayristirma"), "tam", null]] as const) {
      const d = duzen({ kararlar: [{ ...KARAR, konular: ["kira tespit"] }] });
      const asil = d.bekci.ucu;
      d.ctx.bekci = (kova) => ({ ...asil(kova), cagir: async (istek) => { const s = await asil(kova).cagir(istek); return d.bekci.giden.length === 2 ? ikinci : s; } });
      const s = await aramaKos(payKur(d.ctx), d.ctx, isi(d, "karar_ara", { metin: "kira tespit davası" }), HEMEN);
      expect([d.bekci.giden.length, s.zarf!.sonuclar.length]).toEqual([2, 1]);
      expect([s.kosu, s.neden]).toEqual([kosu, neden]);
    }
  });

  // Yalnız adı benzeyen kanun konunun maddesini göstermez: canlı kaynağa da sorulur.
  test("eslesen_maddesi_olmayan_arsiv_kaydi_yetmez", async () => {
    for (const [maddeler, yalnizArsiv] of [[[], false], [["1"], true]] as const) {
      const d = duzen();
      d.arsiv.mevzuat.set("kıdem tazminatı", { ogeler: [arsivKanunu("7000", "SENTETİK KANUN", ...maddeler)] });
      const s = await aramaKos(payKur(d.ctx), d.ctx, isi(d, "mevzuat_ara", { ifade: "kıdem tazminatı" }), HEMEN);
      expect([s.yalnizArsiv, d.bekci.giden.length === 0]).toEqual([yalnizArsiv, yalnizArsiv]);
    }
  });

  // Arşivin eksiği de aynı sıradadır: hatası istek payından önce, okuma payı sonra yazılır.
  test("bos_aramada_istek_payi_ve_arsiv", async () => {
    for (const [arsiv, neden] of [["hata", "kaynak_engeli"], ["okuma", "istek_payi"]] as const) {
      const d = duzen();
      if (arsiv === "hata") d.arsiv.once = () => Promise.reject(new Error("sahte"));
      else d.arsiv.mevzuatKolu = async () => ({ ogeler: [], uyarilar: ["arsiv_kolu_atlandi/okuma_kotasi"], notlar: [], basarisiz: null }) as never;
      const pay = payKur(d.ctx);
      tut(pay, 9);
      expect(await aramaKos(pay, d.ctx, isi(d, "mevzuat_ara", { ifade: "Hâkimler Sentetik Kanunu" }), HEMEN), arsiv).toMatchObject({ kosu: "yapilamadi", neden });
    }
  });

  test("konu_icin_okuma_payi_yoksa_baslamaz", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    expect(pay.ayir({ toplam: 0, karar: 0, okuma: 4_800_000 }, []).tamam).toBe(true);
    const s = await aramaKos(pay, d.ctx, isi(d, "mevzuat_ara", { ifade: "kıdem tazminatı" }), HEMEN);
    expect([s.kosu, s.neden, d.arsiv.istekler, d.bekci.giden]).toEqual(["yapilamadi", "okuma_payi", [], []]);
  });
});

describe("yarış", () => {
  // Değer sayıyla: işler bitişte eldekini verir, `kunyeDogrula` sonra devreyi de okur (en çok 1 sn). Payı 0 olsaydı bulunan hükümler atılırdı; 5 sn'yi geçseydi yanıt çağıranın 50 saniyesine yetişmezdi.
  test("yaris_payi_iki_saniyedir", () => expect([YARIS_PAYI_MS, ISLER_BITIS_MS + YARIS_PAYI_MS]).toEqual([2_000, 47_000]));

  test("bitisten_sonra_birakilir_ve_payini_verir", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    let gec: IsPayi["ctx"] | undefined;
    const soz = isiKos(pay, "karar_ara", { toplam: 12, karar: 3, okuma: 0 }, [], (ctx) => ((gec = ctx), new Promise<never>(() => undefined)));
    await d.saat.ilerle(ISLER_BITIS_MS + YARIS_PAYI_MS - 1);
    expect(await Promise.race([soz, nefes().then(() => "sürüyor")])).toBe("sürüyor"); // işin kendi bütçesinin eldekini vermesi beklenir
    await d.saat.ilerle(1);
    expect(await soz).toEqual({ tamam: false, neden: "sure", gecersiz: false });
    expect(await gec!.bekci!("bedesten").cagir({ kaynak: "bedesten", islem: "ara", govde: {}, anahtar: "x" })).toMatchObject({ tamam: false });
    expect([d.bekci.giden, d.saat.kurulu]).toEqual([[], 0]);
  });

  // Çözmede yakalanmayan girdi hatası da kullanıcının düzelteceği iştir: iç hata sayılsaydı aynen yeniden gönderilirdi.
  test("aracin_reddettigi_girdi_gecersizdir", async () => {
    const pay = payKur(duzen().ctx);
    for (const h of [new GirdiHatasi(["gizli ileti"]), new DerinlikHatasi("devam_imleci_gecersiz")]) {
      const s = await isiKos(pay, "karar_ara", { toplam: 12, karar: 0, okuma: 0 }, [], () => Promise.reject(h));
      expect(s).toEqual({ tamam: false, neden: "girdi_hatasi", gecersiz: true }); // ikinci tur, ilkinin payını geri verdiğini de gösterir
    }
    expect(console.error).not.toHaveBeenCalled();
  });

  test("beklenmeyen_hatanin_iletisi_yazilmaz", async () => {
    const d = duzen();
    const s = await isiKos(payKur(d.ctx), "karar_ara", { toplam: 1, karar: 1, okuma: 0 }, [], () => Promise.reject(new Error("gizli ileti")));
    expect(s).toEqual({ tamam: false, neden: "ic_hata", gecersiz: false });
    expect(vi.mocked(console.error).mock.calls.map(([x]) => Object.keys(JSON.parse(x as string)))).toEqual([["zaman", "olay", "islem"]]);
  });
});

describe("karar metni", () => {
  const kimlik = kararKunyesi(KARAR).kimlik;
  test("istek_payi_yokken_arsivden_gelir", async () => {
    const d = duzen({ kararlar: [KARAR] });
    arsivdekiMetin.metin = "Arşivdeki sentetik metin.";
    const pay = payKur(d.ctx);
    tut(pay, 3, 3);
    const s = await metinKos(pay, belgeIsi(d, { kimlik }));
    expect([s.kosu, s.neden, d.bekci.giden.length]).toEqual(["tam", null, 0]);
    expect(s.zarf!.belgeler).toHaveLength(1);
  });

  // Kaynağın kovası kapalıyken arşivde duran karar yine gelir: metni değişmez, istek harcamaz.
  test("kaynak_engelliyken_arsivden_gelir", async () => {
    for (const engel of ["http_403", "hiz_siniri"] as const) {
      const d = duzen({ kararlar: [KARAR] });
      arsivdekiMetin.metin = "Arşivdeki sentetik metin.";
      d.bekci.yanit("bedesten/ara", hata(engel));
      const pay = payKur(d.ctx);
      expect((await aramaKos(pay, d.ctx, isi(d, "karar_ara", { metin: '"kira"' }), HEMEN)).kosu).toBe("yapilamadi");
      const once = d.bekci.giden.length;
      const s = await metinKos(pay, belgeIsi(d, { kimlik }));
      expect([s.kosu, s.neden, s.zarf!.belgeler.length, d.bekci.giden.length - once], engel).toEqual(["tam", null, 1, 0]);
    }
  });

  test("arsivde_de_yoksa_ilk_neden_yazilir", async () => {
    const d = duzen({ kararlar: [KARAR] });
    const pay = payKur(d.ctx);
    tut(pay, 3, 3);
    expect(await metinKos(pay, belgeIsi(d, { kimlik }))).toMatchObject({ kosu: "yapilamadi", neden: "istek_payi" });
    expect(d.bekci.giden).toEqual([]);

    d.bekci.yanit("bedesten/ara", hata("http_403"));
    const engelli = payKur(d.ctx);
    await aramaKos(engelli, d.ctx, isi(d, "karar_ara", { metin: '"kira"' }), HEMEN);
    expect(await metinKos(engelli, belgeIsi(d, { kimlik }))).toMatchObject({ kosu: "yapilamadi", neden: "kaynak_engeli" });
    d.saat.now += ISLER_BITIS_MS; // süre de bitti: arşiv denemesi başlayamaz, kaynağın engeli yine önce gelir
    expect(await metinKos(engelli, belgeIsi(d, { kimlik }))).toMatchObject({ kosu: "yapilamadi", neden: "kaynak_engeli" });
  });
});

// Yer, metnin ve künyenin yanıttaki JSON'uyla ölçülür; canlı ve arşivdeki metinde, kararda ve kanunda aynıdır.
test("metin_yanittaki_boyuyla_kesilir", async () => {
  const uzayan = `MADDE 1 – ${'"söz"\n'.repeat(6_000)}`;
  const kanun = (metin: Kanun["metin"]): Kanun => ({ no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["1"], metin: metin! });
  for (const [ad, icerik, girdi, arsivde] of [
    ["canlı kanun", { kanunlar: [kanun(uzayan)] }, { tr_uri: "tr://kanun/6098/m1" }, false],
    ["arşivdeki kanun", { kanunlar: [kanun(hata("http_500"))] }, { tr_uri: "tr://kanun/6098/m1" }, true],
    ["canlı karar", { kararlar: [{ ...KARAR, metin: uzayan }] }, { kimlik: kararKunyesi(KARAR).kimlik, sorgu: "söz" }, false],
    ["arşivdeki karar", {}, { kimlik: kararKunyesi(KARAR).kimlik, sorgu: "söz" }, true],
  ] as const) {
    for (const azami of ad.endsWith("karar") ? [2_000, 2_500] : [2_500, 9_000]) { // kararın sorguyu anan bölümü en çok 2.100 karakterdir
      arsivdekiMetin.metin = arsivde ? uzayan : null;
      const d = duzen(icerik as Icerik);
      const { zarf } = await metinKos(payKur(d.ctx), belgeIsi(d, girdi), azami);
      const boyu = JSON.stringify(zarf!.belgeler[0]).length;
      expect([boyu <= azami, boyu > azami * 0.6, zarf!.belgeler[0]!.devam_imleci !== null], `${ad} ${azami}: ${boyu}`).toEqual([true, true, true]);
    }
  }
});

// Kararın `dayanak_durumu` görünüme sonradan eklenir ve madde başına 130 karakterden uzundur: metin ona yer bırakır. Alan kısalmaz, tekli araçtakiyle aynıdır.
test("dayanak_durumu_metnin_yerinden_duser", async () => {
  const anilan = Array.from({ length: 12 }, (_, i) => `6098 sayılı Kanunun ${300 + i}. maddesi`).join(", ");
  const icerik = { kararlar: [{ ...KARAR, metin: `${anilan}. ${"Sentetik gerekçe sözü. ".repeat(400)}` }] };
  const girdi = { kimlik: kararKunyesi(KARAR).kimlik, sorgu: "gerekçe" };
  const d = duzen(icerik);
  const tek = (await kararGetirZarfi(duzen(icerik).ctx, girdi)).belgeler[0]!;
  const { zarf } = await metinKos(payKur(d.ctx), belgeIsi(d, girdi), 3_300);
  const belge = zarf!.belgeler[0]!;
  expect(belge.dayanak_durumu!.maddeler).toHaveLength(12);
  expect(belge.dayanak_durumu).toEqual(tek.dayanak_durumu);
  const boylar = [JSON.stringify(belge).length, JSON.stringify(tek).length, belge.metin.length];
  expect([boylar[0]! <= 3_300, boylar[1]! > 3_300, boylar[2]! >= 500], boylar.join(" ")).toEqual([true, true, true]);
});

// Kanun değişir, karar değişmez: arşivdeki eski kanun metni işi tamamlamaz, güncelini almak için iş `kalanlar`da durur.
test("canlisi_dusen_kanunun_arsiv_kopyasi_yarimdir", async () => {
  const d = duzen({ kanunlar: [{ no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["1"], metin: hata("http_500") }] });
  const kos = () => metinKos(payKur(d.ctx), belgeIsi(d, { tr_uri: "tr://kanun/6098" }));
  expect(await kos()).toMatchObject({ kosu: "yapilamadi", neden: "kaynak_engeli" });
  arsivdekiMetin.metin = "Arşivdeki sentetik kanun metni.";
  const s = await kos();
  expect([s.kosu, s.neden, s.zarf!.belgeler.length]).toEqual(["yarim", "kaynak_engeli", 1]);
  expect(s.zarf!.uyari).toContain("bayat_veri");
});
