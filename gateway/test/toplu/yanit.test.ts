// `toplu_sorgu` yanıtının boyu ve her durumda tutan kuralları (`src/toplu/yanit.ts`): en kötü iki girdi, satırı düşen iş, 200 rastgele çağrı. Kurallar `duzen.ts` `denetle`dedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GIRDI_AZAMI_KARAKTER, IS_AZAMI, TopluSorguGirdisi, ZARF_AZAMI_KARAKTER } from "../../src/araclar/toplu-sorgu";
import { GirdiHatasi } from "../../src/federasyon";
import type { DogrulamaSonucu, Sebep } from "../../src/tipler";
import { ADAY_SOZU } from "../../src/toplu/aday";
import { AYLIK_OKUMA_ESIGI } from "../../src/toplu/pay";
import { belgeYeri, bosSatir, kosmadiZarfi, kosmayan, yanitiKur, type BitenIs } from "../../src/toplu/yanit";
import { topluYurut } from "../../src/toplu/yurut";
import type { BelgeGorunumu, Zarf } from "../../src/zarf";
import { arsivKanunu, arsivSahtesi, BAS, boy, denetle, duzen, hata, kararKunyesi, satirlari, type Duzen, type Kanun, type Karar } from "./duzen";

vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({ ...(await asil<object>()), arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a) }));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({ ...(await asil<object>()), arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a) }));

type Json = any;
beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const KONULAR = ["kıdem tazminatı", "ihbar süresi", "yıllık izin", "fazla çalışma", "işe iade", "cezai şart", "sebepsiz zenginleşme", "ayıplı mal", "kira tespiti", "tahliye taahhüdü"];
/** Aynı 16 karakterlik ad kalıbı: dökümde aralığa inmez, en uzun hâlidir. */
const uzunAd = (tur: string, i: number): string => `${tur}${"-is-adi-uzun-ad".slice(0, 13)}${String.fromCharCode(97 + ((i * 7) % 26))}${String.fromCharCode(97 + i)}`;
const kanunlar = (uzunluk: number): Kanun[] =>
  ["6098", "4857", "6100", "5237", "6102"].map((no) => ({ no, ad: `${no} SAYILI SENTETİK KANUN`, maddeler: ["1", "2", "3", "4", "500"], metin: ["1", "2", "3", "4", "500"].map((m) => `MADDE ${m} – ${"Sentetik hükmün \"uzun\" metni.\n".repeat(uzunluk)}`).join("\n\n") }));
const KANUNLAR = kanunlar(500);

/** Otuz beş işlik girdi, tam 8.000 karaktere tamamlanmış. */
function enBuyuk(): Json {
  const g: Json = {
    atiflar: Array.from({ length: 20 }, (_, i) => ({ ad: uzunAd("a", i), atif: `${KANUNLAR[i % 5]!.no} sayılı Kanun m. ${i < 5 ? 900 + i : 1 + (i % 4)}`, konu: KONULAR[i % 10] })),
    aramalar: KONULAR.map((ifade, i) => ({ ad: uzunAd("k", i), arac: "mevzuat_ara", girdi: { ifade } })),
    belgeler: KANUNLAR.map(({ no }, i) => ({ ad: uzunAd("b", i), tr_uri: `tr://kanun/${no}/m1` })),
  };
  for (const a of g.atiflar) a.konu += " ".repeat(Math.max(0, Math.min(120 - a.konu.length, GIRDI_AZAMI_KARAKTER - boy(g))));
  for (const a of g.atiflar) a.atif += " ".repeat(Math.max(0, Math.min(200 - a.atif.length, GIRDI_AZAMI_KARAKTER - boy(g))));
  expect([boy(g), TopluSorguGirdisi.safeParse(g).success]).toEqual([GIRDI_AZAMI_KARAKTER, true]);
  return g;
}

describe("en büyük girdide boy", () => {
  test("otuz_bes_isin_hicbiri_kosmazsa", async () => {
    const g = enBuyuk();
    const esikte = duzen({ kanunlar: KANUNLAR });
    esikte.sicak.kullanilan = AYLIK_OKUMA_ESIGI + 1;
    const kapali = duzen({ kanunlar: KANUNLAR });
    for (const ne of ["mevzuat_ara", "mevzuat_metni", "madde_agaci"]) kapali.bekci.yanit(`bedesten/${ne}`, hata("http_403"));
    kapali.arsiv.once = () => Promise.reject(new Error("sahte"));
    const zarflar = [kosmadiZarfi(g, "mesgul", BAS), await topluYurut(esikte.ctx, g), await topluYurut(kapali.ctx, g)];
    for (const z of zarflar) {
      denetle(z, g);
      expect(z.dokum).toMatchObject({ istenen: 35, yapilamayan: 35 });
      expect(z.kalanlar).toEqual(g);
      expect(boy(z)).toBeGreaterThan(GIRDI_AZAMI_KARAKTER);
      expect(boy(z)).toBeLessThan(15_000); // 8.000 `kalanlar`, 4.000 döküm, 3.000 zarf
    }
  });

  test("otuz_bes_isin_hepsi_kosarsa", async () => {
    const g = enBuyuk();
    const d = duzen({ kanunlar: KANUNLAR });
    for (const [i, ifade] of KONULAR.entries()) {
      const ogeler = Array.from({ length: 10 }, (_, j) => {
        const k = arsivKanunu(String(7000 + i * 10 + j), `SENTETİK KANUN ${i}${j} ${"UZUN AD ".repeat(12)}`, "1", "2", "3");
        return { ...k, eslesen_maddeler: k.eslesen_maddeler!.map((m) => ({ ...m, alinti: "Sentetik alıntı sözü. ".repeat(18) })) };
      });
      d.arsiv.mevzuat.set(ifade, { ogeler, notlar: [`arşiv notu ${i} ${"uzun not ".repeat(30)}`] });
    }
    // Kanunların kaydı ve metni önbelleğe girsin: ikinci çağrıda bütün doğrulama ve belgeler isteksizdir, otuz beş işin hepsi koşar.
    await topluYurut(d.ctx, { atiflar: KANUNLAR.map((k, i) => ({ ad: `a${i}`, atif: `${k.no} sayılı Kanun m. 1` })) });
    const z = await topluYurut(d.ctx, g);
    denetle(z, g);
    const { tam, yarim, yapilamayan } = z.dokum!;
    expect(tam + yarim + yapilamayan).toBe(35);
    expect(tam).toBeGreaterThan(20);
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(boy(z)).toBeGreaterThan(25_000);
    // Yeri kalmayan iş sessizce düşmez.
    if (yapilamayan > 0) expect(z.dokum!.satirlar.join(" ")).toContain("yanıtta yer kalmadı");
  });
});

// İçeriksiz yanıtta satır yazılamaz: işlerin notları zarfın notlarındadır ve otuz beş işte de yanıt sığar. Sığmayan not kısalır, iş düşmez.
test("iceriksiz_yanitin_notlari_sigar", () => {
  const g = enBuyuk();
  for (const [adet, uzunluk] of [[12, 600], [40, 200], [3, 100]] as const) {
    const notlu = (ad: string, arac: "mevzuat_ara" | "mevzuat_getir", kosu: "tam" | "yarim"): BitenIs => {
      const neden = kosu === "tam" ? null : "kayit_gelmedi";
      const notlar = Array.from({ length: adet }, (_, n) => `${ad} için ${n}. not: ${"sentetik \"söz\" ".repeat(60)}`.slice(0, uzunluk));
      return { ...kosmayan(ad, arac, "ic_hata"), kosu, neden, satir: { ...bosSatir(ad, arac, kosu, neden), durum: "kaynak_erisilemedi", notlar } };
    };
    const isler = [...g.atiflar.map((o: Json) => kosmayan(o.ad, "kunye_dogrula", "istek_payi")), ...g.aramalar.map((o: Json) => notlu(o.ad, "mevzuat_ara", "tam")), ...g.belgeler.map((o: Json) => notlu(o.ad, "mevzuat_getir", "yarim"))];
    const z = yanitiKur(g, { isler, zarflar: [], notlar: [] }, BAS);
    denetle(z, g);
    expect(z.dokum).toMatchObject({ istenen: 35, tam: 10, yarim: 5, yapilamayan: 20 });
    expect(z.kalanlar).toEqual({ atiflar: g.atiflar });
    const kisaldi = adet > 3;
    expect([z.uyari.includes("yanit_kirpildi"), z.dokum!.satirlar.join(" ").includes("kısaltıldı")]).toEqual([kisaldi, kisaldi]);
    for (const { ad } of [...g.aramalar, ...(kisaldi ? [] : g.belgeler)]) expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith(`${ad}: ${ad} için 0. not`)), ad).toBe(true);
    if (!kisaldi) expect(z.sorgu_yorumu.notlar).toHaveLength(45);
    if (adet === 12) expect(z.sorgu_yorumu.notlar.length).toBeGreaterThan(100); // önce notlar kısalır, düşen not en azdır
  }
});

// Metinler, künyeleri ve satırlarıyla birlikte sığacak boyda istenir: sığmasaydı sonuncusu «yanıtta yer kalmadı» diye düşerdi.
test("uzun_belgeler_birbirini_dusurmez", async () => {
  const g = { belgeler: ["1", "2", "3", "4", "500"].map((m, i) => ({ ad: `b${i}`, tr_uri: `tr://kanun/6098/m${m}` })) };
  const z = await topluYurut(duzen({ kanunlar: KANUNLAR }).ctx, g);
  denetle(z, g);
  expect([z.dokum!.tam, z.belgeler.length]).toEqual([5, 5]);
  expect(boy(z)).toBeGreaterThan(25_000); // yer boşa da gitmez
});

// --- girdinin yankısı --------------------------------------------------------------------------------------------------------

// Girdi yinelenmez: atıfın kendisi `kalanlar`dadır, `sorgu` yalnız adı taşır. Üç anahtar tek listeli girdide de vardır.
test("sorgu_yalniz_is_adlaridir", async () => {
  const [a1, gecersiz] = [{ ad: "a1", atif: "TBK m. 344" }, { ad: "a2", atif: "okunmayan söz" }];
  const adlar = (...atiflar: string[]): string => JSON.stringify({ atiflar, aramalar: [], belgeler: [] });
  const doluAy = duzen();
  doluAy.sicak.kullanilan = AYLIK_OKUMA_ESIGI + 1;
  const kapali = duzen();
  kapali.bekci.yanit("bedesten/mevzuat_ara", hata("http_403"));
  const kosan = await topluYurut(duzen({ kanunlar: [{ no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["344"] }] }).ctx, { atiflar: [a1] });
  expect(kosan.dokum).toMatchObject({ istenen: 1, tam: 1 });
  for (const z of [kosan, await topluYurut(doluAy.ctx, { atiflar: [a1] }), await topluYurut(kapali.ctx, { atiflar: [a1] }), kosmadiZarfi({ atiflar: [a1] }, "mesgul", BAS)]) expect(JSON.stringify(z.sorgu)).toBe(adlar("a1"));
  expect(JSON.stringify((await topluYurut(kapali.ctx, { atiflar: [a1, gecersiz] })).sorgu)).toBe(adlar("a1", "a2"));
});

// --- ipucu ---------------------------------------------------------------------------------------------------------------------

describe("ipucu", () => {
  const ipucu = (hukum: BitenIs["hukum"], ...ipuclari: Zarf["agent_action_hint"][]): string => {
    const is: BitenIs = { ...kosmayan("a1", "kunye_dogrula", "ic_hata"), kosu: "tam", neden: null, hukum, satir: { ...bosSatir("a1", "kunye_dogrula", "tam", null), durum: "sonuc_var", dogrulama: DOGRULAMA } };
    const zarf = { kaynaklar_durumu: [], uyari: [], kapsam_notu: null, sorgu_yorumu: { notlar: [] } } as unknown as Zarf;
    return yanitiKur({ atiflar: [{ ad: "a1", atif: "x" }] }, { isler: [is], zarflar: ipuclari.map((agent_action_hint) => ({ ...zarf, agent_action_hint })), notlar: [] }, BAS).agent_action_hint;
  };

  test("ipucu_sirasi", () => {
    expect(ipucu("tuttu", "auto_proceed")).toBe("auto_proceed");
    expect(ipucu("tuttu", "proceed_with_caveat", "auto_proceed")).toBe("proceed_with_caveat");
    expect(ipucu("tuttu", "require_human_review", "proceed_with_caveat")).toBe("require_human_review");
    expect(ipucu("tuttu", "auto_proceed", "require_human_review")).toBe("require_human_review");
  });

  test("tutmayan_atif_kendiliginden_kullanilmaz", () => {
    expect(ipucu("tutmadi", "auto_proceed")).toBe("proceed_with_caveat");
    expect(ipucu("tutmadi", "require_human_review")).toBe("require_human_review");
  });
});

// Bir işte düşen kaynak, öbür işte yanıt verdi diye sağlam yazılmaz; sıra fark etmez.
test("dusen_kaynak_dusmus_yazilir", () => {
  const zarfi = (durum: "tamam" | "erisilemedi"): Zarf => ({ ...yanitiKur({ atiflar: [{ ad: "a1", atif: "x" }] }, { isler: [kosmayan("a1", "kunye_dogrula", "sure")], zarflar: [], notlar: [] }, BAS), kaynaklar_durumu: [{ kaynak: "bedesten", durum, sebep: durum === "tamam" ? null : "http_500", toplam: null }] });
  for (const sira of [["erisilemedi", "tamam"], ["tamam", "erisilemedi"]] as const) {
    const z = yanitiKur({ atiflar: [{ ad: "a1", atif: "x" }] }, { isler: [kosmayan("a1", "kunye_dogrula", "sure")], zarflar: sira.map(zarfi), notlar: [] }, BAS);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "erisilemedi", sebep: "http_500", toplam: null }]);
  }
});

// --- satırı düşen iş -----------------------------------------------------------------------------------------------------------

const DOGRULAMA: DogrulamaSonucu = { tip: "dogrulama", atif: { tur: "kanun", no: "6098", madde: "900" }, var: false, kunye_eslesir: "bilinmiyor", alinti_eslesir: "bilinmiyor", yururlukte: "bilinmiyor", hata_kodu: "bulunamadi" } as unknown as DogrulamaSonucu;
const metin = (n: number): BelgeGorunumu => ({ kunye: null, mime: "text/plain", metin: "m".repeat(n), token_tahmini: 1, devam_imleci: null, rol: "ana" });

describe("sığmayan satır", () => {
  const girdi = (): Json => ({
    atiflar: [{ ad: "a1", atif: "TBK m. 900", konu: "kira" }],
    aramalar: [{ ad: "k1", arac: "karar_ara", girdi: { metin: '"x"' } }, { ad: "k2", arac: "karar_ara", girdi: { metin: '"x"' } }],
    belgeler: [{ ad: "b1", kimlik: "bedesten:1" }],
  });
  const atif = (o: Partial<BitenIs> = {}): BitenIs => {
    const satir = { ...bosSatir("a1", "kunye_dogrula", "tam", null), durum: "sonuc_var" as const, dogrulama: DOGRULAMA, notlar: ["hükmün notu"], adaylar: { arama: "tam" as const, soz: ADAY_SOZU, kayitlar: [], belge_sirasi: null } };
    return { ...kosmayan("a1", "kunye_dogrula", "ic_hata"), kosu: "tam", neden: null, hukum: "tutmadi", satir, ...o };
  };
  const arama = (ad: string, n: number, ayni: string | null = null): BitenIs => {
    const kayitlar = ayni === null ? [kararKunyesi({ daire: "3. Hukuk Dairesi", esas: "2019/1", karar: "2020/1" })] : [];
    return { ...kosmayan(ad, "karar_ara", "ic_hata"), kosu: "tam", neden: null, ayni, satir: { ...bosSatir(ad, "karar_ara", "tam", null), ayni, uyari: ["u".repeat(n)], kayitlar, gosterilen: kayitlar.length } };
  };
  const belgesi = (n: number): BitenIs => ({ ...kosmayan("b1", "karar_getir", "ic_hata"), kosu: "tam", neden: null, belge: metin(n), satir: { ...bosSatir("b1", "karar_getir", "tam", null), durum: "sonuc_var" } });
  const kurulan = (isler: BitenIs[]): Zarf => {
    const z = yanitiKur(girdi(), { isler, zarflar: [], notlar: [] }, BAS);
    denetle(z, girdi());
    return z;
  };

  test("dusen_is_ve_aynisi_kalanlara_gider", () => {
    const z = kurulan([atif(), arama("k1", 40_000), arama("k2", 0, "k1"), belgesi(100)]);
    expect(satirlari(z).map((s) => s.ad)).toEqual(["a1", "b1"]);
    expect(z.dokum!.satirlar[0]).toBe("k1, k2: YAPILAMADI (yanıtta yer kalmadı). Bu konularda «yok» denemez.");
    expect(z.kalanlar).toEqual({ aramalar: girdi().aramalar });
  });

  // Belge en son koşar: sığmayan metin yalnız kendi işini düşürür, bitmiş işler durur (tasarım §10).
  test("sigmayan_belge_yalniz_kendini_dusurur", () => {
    const g = { ...girdi(), belgeler: [{ ad: "b1", tr_uri: "tr://kanun/1/m1" }, { ad: "b2", tr_uri: "tr://kanun/1/m2" }] };
    const [b1, b2] = [belgesi(15_000), { ...belgesi(18_000), ad: "b2", satir: { ...belgesi(1).satir!, ad: "b2" } }];
    const isler = [atif({ adayBelge: metin(2_000) }), arama("k1", 3_000), arama("k2", 0, "k1"), b1, b2];
    const z = yanitiKur(g, { isler, zarflar: [], notlar: [] }, BAS);
    denetle(z, g);
    expect(satirlari(z).map((s) => s.ad)).toEqual(["a1", "k1", "k2", "b1"]);
    expect(z.belgeler.map((b) => b.metin.length)).toEqual([2_000, 15_000]);
    expect(z.kalanlar).toEqual({ belgeler: [g.belgeler[1]] });
  });

  // Metin satırıyla birlikte gider; öbür metinlerin yeri kayar.
  test("dusen_atifin_aday_metni_de_duser", () => {
    const z = kurulan([atif({ adayBelge: metin(30_000), kalanAday: { atif: "a1", arac: "karar_ara", girdi: { metin: '"kira"' } } }), arama("k1", 1), arama("k2", 0, "k1"), belgesi(5_000)]);
    expect(satirlari(z).map((s) => s.ad)).toEqual(["b1"]);
    expect([z.belgeler.length, z.belgeler[0]!.metin.length, satirlari(z)[0]!.belge_sirasi]).toEqual([1, 5_000, 0]);
    expect(z.kalanlar).toMatchObject({ atiflar: girdi().atiflar }); // atıf yeniden koşacak: aday araması ayrıca yazılmaz
    expect((z.kalanlar as Json).aramalar.map((a: Json) => a.ad)).toEqual(["k1", "k2"]);
  });

  test("iki_atifin_ayni_adayi_tek_metin", () => {
    const g = { atiflar: [{ ad: "a1", atif: "x" }, { ad: "a2", atif: "y" }] };
    const [ortak, ikinci] = [metin(10), atif()];
    const z = yanitiKur(g, { isler: [atif({ adayBelge: ortak }), { ...ikinci, ad: "a2", adayBelge: ortak, satir: { ...ikinci.satir!, ad: "a2" } }], zarflar: [], notlar: [] }, BAS);
    expect([z.belgeler.length, ...satirlari(z).map((s) => s.adaylar!.belge_sirasi)]).toEqual([1, 0, 0]);
  });

  test("belge_yeri_kalanlari_ve_satirlari_duser", () => {
    const yer = (isler: BitenIs[], bekleyen: string[]) => belgeYeri(girdi(), { isler, zarflar: [], notlar: [] }, bekleyen, BAS);
    const bos = yer([], ["b1"]);
    expect(bos).toBeGreaterThan(28_000);
    expect(bos).toBeLessThan(ZARF_AZAMI_KARAKTER - 4_000);
    expect(yer([arama("k1", 1_000)], ["b1"])).toBeLessThan(bos - 1_000);
    expect(yer([arama("k1", 40_000)], ["b1"])).toBe(0); // düşecek satır yeniden istenecektir, yerine belge konmaz
    expect(yer([], [])).toBeGreaterThan(bos); // bekleyen belge `kalanlar`da yer tutar
  });
});

// --- rastgele çağrılar ---------------------------------------------------------------------------------------------------------

describe("rastgele karışım", () => {
  test("her_yanitta_sozlesme_tutar", { timeout: 120_000 }, async () => {
    let tohum = 24122026;
    const rast = (n: number): number => {
      tohum = (Math.imul(tohum, 1103515245) + 12345) & 0x7fffffff;
      return (tohum >>> 8) % n;
    };
    const sec = <T>(l: readonly T[]): T => l[rast(l.length)]!;
    const gorulen = { yarim: 0, yapilamayan: 0, gecersiz: 0, aday: 0, kalan_aday: 0, bos: 0, erisilemedi: 0, ayni: 0, belge: 0, hatali: 0, sure: 0, yer: 0 };
    const kararlar: Karar[] = Array.from({ length: 12 }, (_, i) => ({ daire: sec(["3. Hukuk Dairesi", "12. Ceza Dairesi"]), esas: `2023/${i + 1}`, karar: `2024/${i + 1}`, konular: [KONULAR[i % 5]!], metin: "Sentetik gerekçe. ".repeat(1 + rast(900)) }));
    const kisaKanunlar = kanunlar(40);
    for (let tur = 0; tur < 200; tur++) {
      // Onda biri yalnız karşılıksız arama, onda biri uzun notlu aramalar ve on belge (hepsine yer yetmez): rastgele seçim bu iki hâle az düşer.
      const hal = tur % 10 === 0 ? "bos" : tur % 10 === 1 ? "dolu" : "karisik";
      const d: Duzen = duzen({ kanunlar: kisaKanunlar, kararlar, arsivKararlari: kararlar.slice(0, rast(5)), toplam: sec([undefined, 128]) as number });
      const [kusur, gecikme] = hal === "karisik" ? [sec([0, 0, 3, 10]), sec([0, 0, 0, 4_000, 12_000])] : [0, 0];
      const hatalar: (Sebep | "jeton_yok")[] = ["http_500", "hiz_siniri", "http_403", "jeton_yok", "zaman_asimi", "ayristirma"];
      const asil = d.bekci.ucu;
      d.ctx.bekci = (kova) => {
        const ucu = asil(kova);
        return {
          ...ucu,
          cagir: async (istek) => {
            const s = await ucu.cagir(istek);
            if (gecikme > 0) await d.saat.ilerle(rast(gecikme));
            if (rast(20) >= kusur) return s;
            if (rast(8) === 0) throw new Error("sahte");
            const h = sec(hatalar);
            return h === "jeton_yok" ? hata("hiz_siniri", h) : hata(h);
          },
        };
      };
      if (hal === "dolu") for (const k of KONULAR) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("7000", "SENTETİK", "1")], uyarilar: [`uzun_uyari/${"u".repeat(rast(2_000))}`], notlar: [`${k} ${"uzun not ".repeat(400)}`] });
      if (hal === "karisik") for (const k of KONULAR) if (rast(2) === 0) d.arsiv.mevzuat.set(k, { ogeler: Array.from({ length: 1 + rast(8) }, (_, i) => arsivKanunu(String(7000 + i), `SENTETİK ${i} ${"AD ".repeat(rast(40))}`, "1", "2")), notlar: rast(3) === 0 ? ["uzun not ".repeat(rast(300))] : [] });
      d.arsiv.satir = sec([1_000, 400_000, 1_500_000]);
      if (hal === "karisik" && rast(6) === 0) d.arsiv.once = () => (rast(2) === 0 ? Promise.reject(new Error("sahte")) : Promise.resolve());
      if (hal === "karisik" && rast(6) === 0) d.arsiv.sahipSorulunca = () => Promise.reject(new Error("sahte"));

      const atif = (): string => {
        const k = sec(kararlar);
        const daire = k.daire.replace(" Hukuk Dairesi", " HD").replace(" Ceza Dairesi", " CD");
        return sec([() => `${sec(KANUNLAR).no} sayılı Kanun m. ${sec(["1", "2", "900", "901", "17/A"])}`, () => `Yargıtay ${daire}, ${k.esas} E., ${sec([k.karar, "2024/99"])} K.`, () => `Yargıtay ${daire}, 2023/77${rast(9)} E., 2024/88${rast(9)} K.`, () => "okunmayan söz"])();
      };
      const arama = (): Json =>
        sec([
          () => ({ arac: "mevzuat_ara", girdi: { ifade: sec(KONULAR) } }),
          () => ({ arac: "mevzuat_ara", girdi: { ifade: sec(["İş Kanunu", "6098", "Karşılıksız Kanunu"]) } }),
          () => ({ arac: "karar_ara", girdi: { metin: `"${sec(KONULAR)}"` } }),
          () => ({ arac: "karar_ara", girdi: { metin: sec(KONULAR), mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] } }),
          () => ({ arac: "kurum_karari_ara", girdi: { kurum: sec(["kvkk", "btk"]), sorgu: "kamera kaydı" } }),
          () => ({ arac: "karar_ara", girdi: { olmayan: 1 } }),
        ])();
      const belge = (): Json => sec([() => ({ tr_uri: `tr://kanun/${sec(KANUNLAR).no}/m${sec(["1", "2", "900"])}` }), () => ({ kimlik: kararKunyesi(sec(kararlar)).kimlik, sorgu: sec(KONULAR) }), () => ({ kimlik: "bilinmeyen:1" })])();
      const [na, nk] = [rast(sec([4, 21])), rast(sec([4, 11]))];
      const nb = Math.min(rast(sec([6, 11])), IS_AZAMI - na - nk);
      let g: Json = {
        atiflar: Array.from({ length: na }, (_, i) => ({ ad: i === 3 ? "atif_1" : `a${i}`, atif: atif(), ...(rast(3) > 0 ? { konu: sec([...KONULAR, "*"]) } : {}) })),
        aramalar: Array.from({ length: nk }, (_, i) => ({ ad: i === 2 ? "aday-1" : `k${i}`, ...arama() })),
        belgeler: Array.from({ length: nb }, (_, i) => ({ ad: `b${i}`, ...belge() })),
      };
      if (na + nk + nb === 0) g.belgeler.push({ ad: "b0", ...belge() });
      if (tur === 2) g = { belgeler: [{ ad: "b0", kimlik: "bilinmeyen:1" }] }; // hepsi geçersiz çağrı: rastgele seçimde denk gelmeyebilir
      if (hal === "bos") g = { aramalar: Array.from({ length: 1 + rast(3) }, (_, i) => ({ ad: `k${i}`, arac: "mevzuat_ara", girdi: { ifade: `karşılıksız söz ${i}` } })) };
      if (hal === "dolu") g = { aramalar: KONULAR.map((ifade, i) => ({ ad: `k${i}`, arac: "mevzuat_ara", girdi: { ifade } })), belgeler: KANUNLAR.slice(0, 5).flatMap(({ no }) => ["1", "2"].map((m) => ({ ad: `b${no}-${m}`, tr_uri: `tr://kanun/${no}/m${m}` }))) };

      const istekOnce = d.bekci.giden.length;
      const z = await topluYurut(d.ctx, TopluSorguGirdisi.parse(g)).catch((h: unknown) => {
        if (h instanceof GirdiHatasi) return null; // işlerin hepsi geçersiz
        throw h;
      });
      if (z === null) {
        gorulen.hatali++;
        continue;
      }
      try {
        denetle(z, g);
        expect(d.bekci.giden.length - istekOnce).toBeLessThanOrEqual(12);
        expect(d.bekci.karar).toBeLessThanOrEqual(3);
        expect(d.saat.now - BAS).toBeLessThanOrEqual(60_000);
      } catch (h) {
        throw new Error(`tur ${tur}: ${(h as Error).message}\n${JSON.stringify(g)}\n${JSON.stringify(z.dokum)}`, { cause: h });
      }
      const satirlar = satirlari(z);
      const dokum = z.dokum!.satirlar.join(" ");
      gorulen.yarim += z.dokum!.yarim;
      gorulen.yapilamayan += z.dokum!.yapilamayan;
      gorulen.gecersiz += z.dokum!.gecersiz;
      gorulen.aday += satirlar.filter((s) => (s.adaylar?.kayitlar.length ?? 0) > 0).length;
      gorulen.kalan_aday += satirlar.filter((s) => s.adaylar !== null && s.adaylar.arama !== "tam").length;
      gorulen.ayni += satirlar.filter((s) => s.ayni !== null).length;
      gorulen.belge += z.belgeler.length;
      gorulen.bos += Number(z.durum === "sonuc_yok");
      gorulen.erisilemedi += Number(z.durum === "kaynak_erisilemedi");
      gorulen.sure += Number(dokum.includes("süre bitti"));
      gorulen.yer += Number(dokum.includes("yer kalmadı"));
    }
    // Rastgele çağrılar bütün yollardan geçti: geçmeseydi yukarıdaki iddialar boşa koşardı.
    for (const [yol, sayi] of Object.entries(gorulen)) expect(sayi, `${yol}: ${JSON.stringify(gorulen)}`).toBeGreaterThan(0);
  });
});
