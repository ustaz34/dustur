// `toplu_sorgu` kabul ölçütleri K2, K3, K5 ve K6 (plan Görev 7; tasarım §2, §5–§10). K4 gerçek bekçiyle `kabul.workers.test.ts`tedir.
//
// Beklentiler tasarımdandır; yürütücünün çıktısından ya da yazarının değişmezlerinden (`duzen.ts` `denetle`) alınmaz. Kaynak ve arşiv sahtedir, araç işlevleri gerçektir. Kaynağa giden her istek sonucuyla
// kaydedilir (`Kurulum.istekler`): bir iş için «yok» denmişse o işin bütün isteklerinin yanıtlanmış olması gerekir.
//
// Düşen test hata bulmuştur: beklentisi değiştirilmez, kod düzeltilir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kararAraZarfi, kararGetirZarfi } from "../../src/araclar/karar";
import { kurumKarariAraZarfi } from "../../src/araclar/kurum-karari";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { topluSorguAraci, TopluSorguGirdisi, topluSorguZarfi } from "../../src/araclar/toplu-sorgu";
import type { CagriIstegi } from "../../src/bekci";
import type { BekciUcu } from "../../src/federasyon";
import { kunyeDogrula } from "../../src/kunye-dogrula";
import { istanbulZamani, type CagriSonucu, type Kunye, type MevzuatKunye, type Sebep, type TopluIs } from "../../src/tipler";
import type { Zarf } from "../../src/zarf";
import { arama, arsivKanunu, arsivSahtesi, durul, duzen, hata, kararKunyesi, type Duzen, type Icerik, type Karar } from "./duzen";
import { bosBaslayanGirdi, girdisi, ISARETLI_KANUN, ISARETLI_KARAR, isaretliGirdi, K2_ICERIK, K3_ICERIK, KANUNLAR, karisikGirdi, sizanlar, sozcuk, yuzIs, type KabulIsi, type TekliIs } from "./kabul-girdileri";

vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({ ...(await asil<object>()), arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a) }));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({ ...(await asil<object>()), arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a) }));

type Json = any;
/** Yakalanan günlük: her `console` çağrısı bir satır; hata nesnesi yığınıyla yazılır. */
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  const yaz = (v: unknown): string => (v instanceof Error ? `${v.message} ${v.stack}` : typeof v === "string" ? v : (JSON.stringify(v) ?? String(v)));
  for (const ad of ["log", "info", "warn", "error", "debug", "trace"] as const) vi.spyOn(console, ad).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(yaz).join(" ")));
});
afterEach(() => void vi.restoreAllMocks());

// --- düzen -------------------------------------------------------------------------------------------------------------------

/** Kaynağa giden istek ve yanıtlanıp yanıtlanmadığı. */
type Istek = { kaynak: string; islem: string; govde: string; tamam: boolean };
/** İsteğin önüne giren bozma: `n` isteğin sırasıdır (0'dan), `gonder` isteği sahte kaynağa verir. */
type Araya = (n: number, istek: CagriIstegi, gonder: () => Promise<CagriSonucu>) => Promise<CagriSonucu>;
type Kurulum = { d: Duzen; istekler: Istek[]; /** Okuma payı yüzünden arşivde aranamayan sözler. */ arsivRetleri: string[]; araya: Araya | null; /** Devresi açılan kova → sebebi; bekçinin `durum()`u bildirir. */ devre: Map<string, Sebep> };

const kurulKarari = (no: string, konu: string): Kunye => ({
  ...kararKunyesi({ daire: konu, esas: "2024/1", karar: no }),
  kaynak: "kvkk",
  kimlik: `kvkk:${no.replace("/", "-")}`,
  tur: "KVKK_KURUL_KARARI",
  mahkeme: "Kişisel Verileri Koruma Kurulu",
  esas_no: "",
  resmi_link: `https://kvkk.invalid/Icerik/${no.replace("/", "-")}`,
  tr_uri: `tr://kurul/kvkk/${no.replace("/", "-")}`,
});

/** Yalnız arşivin verdiği karar. */
const arsivKarari = (k: Karar): Kunye => ({ ...kararKunyesi(k), kimlik: `korpus:${k.esas.replace("/", "-")}`, kaynak_kolu: "arsiv_soguk", alinma_zamani: "2026-12-01T00:00:00+03:00" });

/** Kaynağı ve arşivi dolduran, istekleri kaydeden düzen. */
function kur(icerik: Icerik & { kurul?: string[] }): Kurulum {
  const d = duzen(icerik);
  d.bekci.yanit("kvkk/ara", ({ govde }) => {
    const { sorgu = "" } = govde as { sorgu?: string };
    const uyan = (icerik.kurul ?? []).filter((s) => s === sorgu);
    return arama(uyan.flatMap((s) => [kurulKarari("2023/101", s), kurulKarari("2024/102", s)]));
  });
  const k: Kurulum = { d, istekler: [], arsivRetleri: [], araya: null, devre: new Map() };
  const asil = d.ctx.bekci!;
  d.ctx.bekci = (kova): BekciUcu => {
    const ucu = asil(kova);
    return {
      durum: async () => {
        const acan_sebep = k.devre.get(kova);
        return acan_sebep === undefined ? ucu.durum() : { devre: "acik", acan_sebep, acik_kadar: istanbulZamani(d.saat.now + 120_000), son_engel_zamani: istanbulZamani(d.saat.now), son_kanarya: {} };
      },
      cagir: async (istek) => {
        const kayit: Istek = { kaynak: istek.kaynak, islem: istek.islem, govde: JSON.stringify(istek.govde), tamam: false };
        const n = k.istekler.push(kayit) - 1;
        const sonuc = await (k.araya === null ? ucu.cagir(istek) : k.araya(n, istek, () => ucu.cagir(istek)));
        kayit.tamam = sonuc.tamam;
        return sonuc;
      },
    };
  };
  const { kararKolu, mevzuatKolu } = d.arsiv;
  const izle = async <T extends { uyarilar: readonly string[] }>(ifade: string, soz: Promise<T>): Promise<T> => {
    const kol = await soz;
    if (kol.uyarilar.includes("arsiv_kolu_atlandi/okuma_kotasi")) k.arsivRetleri.push(ifade);
    return kol;
  };
  d.arsiv.kararKolu = (ab, g) => izle(g.metin ?? g.esas_no ?? "", kararKolu(ab, g));
  d.arsiv.mevzuatKolu = (ab, g) => izle(g.ifade, mevzuatKolu(ab, g));
  return k;
}

/** Çağrıyı sahte saatle bitirir: iş duruldukça saat birer saniye ilerler. `sure`: çağrının sahte süresi. */
async function saatle<T>({ saat }: Duzen, cagri: Promise<T>): Promise<{ deger: T; sure: number }> {
  const bas = saat.now;
  let biten = false;
  const isaretle = (): void => void (biten = true);
  cagri.then(isaretle, isaretle);
  for (;;) {
    await durul();
    if (biten) return { deger: await cagri, sure: saat.now - bas };
    if (saat.now - bas > 90_000) throw new Error("çağrı 90 sahte saniyede bitmedi");
    await saat.ilerle(1_000);
  }
}

// --- yanıtı okuma ------------------------------------------------------------------------------------------------------------

const satirlar = (z: Zarf): TopluIs[] => z.sonuclar as TopluIs[];
const satir = (z: Zarf, ad: string): TopluIs | undefined => satirlar(z).find((s) => s.ad === ad);
const listele = (g: Json): Json[] => [...(g?.atiflar ?? []), ...(g?.aramalar ?? []), ...(g?.belgeler ?? [])];

/** Döküm satırının başında sayılan işler: `a1, a3–a6: …`, `Sorunsuz: …`, `İşler: a3[su], …`. */
function satirinIsleri(s: string): string[] {
  const bas = /^(?:Sorunsuz|İşler): (.+)$/u.exec(s)?.[1] ?? /^([^:]+): /u.exec(s)?.[1] ?? "";
  return bas.replace(/\.$/u, "").split(", ").flatMap((parca) => {
    const [ilk, son] = parca.replace(/\[[a-z]+\]/gu, "").split("–") as [string, string?];
    if (son === undefined) return [ilk];
    const [onek, no] = [ilk.replace(/\d+$/u, ""), Number(/\d+$/u.exec(ilk)![0])];
    return Array.from({ length: Number(/\d+$/u.exec(son)![0]) - no + 1 }, (_, i) => `${onek}${no + i}`);
  });
}
/** İşi anlatan döküm satırları. */
const dokumde = (z: Zarf, ad: string): string => z.dokum!.satirlar.filter((s) => satirinIsleri(s).includes(ad)).join("\n");

const icerikVar = (s: TopluIs): boolean => s.dogrulama !== null || s.kayitlar.length > 0 || s.belge_sirasi !== null;

// --- K2 ----------------------------------------------------------------------------------------------------------------------

/** Yapılamayan iş için yazılamayacak sözler. İlk üçü plandandır; öbürleri dökümün boş sonuç ve olumsuz hüküm sözleridir. */
const YOKLUK = /bulunamadı|kayıt yok|(?<!\d)0 kayıt|sonucu boş|kayıt gelmedi|tutmadı/u;

/** Yanıtın K2'ye uymayan yanları; uyuyorsa boştur. `kosmadi`: çağrının hiçbir işi başlamadı (aylık eşik), okunamayan öge de öbürleriyle geri verilir. */
function k2Ihlalleri(z: Zarf, isler: readonly KabulIsi[], k: Kurulum, o: { kosmadi: boolean; sogukKapali: boolean }): string[] {
  const ihlaller: string[] = [];
  const denetle = (tuttu: boolean, soz: string): void => void (tuttu || ihlaller.push(soz));
  denetle(Object.keys(z)[0] === "dokum" && z.dokum!.satirlar.length > 0, "döküm ilk alan değil ya da boş");
  denetle(z.agent_action_hint !== "auto_proceed", "ipucu auto_proceed");
  denetle(z.durum !== "sonuc_yok", "durum sonuc_yok");
  denetle(z.uyari.includes("toplu_eksik"), "toplu_eksik uyarısı yok");
  denetle(z.toplam === null, "farklı işlerin sayısı toplanmış");
  denetle(z.kalanlar === null || TopluSorguGirdisi.safeParse(z.kalanlar).success, "kalanlar girdi şemasından geçmiyor");

  const kalanlar = listele(z.kalanlar);
  const sayilan = { yapilamayan: 0, yarim: 0, gecersiz: 0 };
  for (const is of isler) {
    const { ad } = is.oge;
    const [s, kalan, anlatim] = [satir(z, ad), kalanlar.find((oge) => oge.ad === ad), dokumde(z, ad)];
    const denetleIs = (tuttu: boolean, soz: string): void => denetle(tuttu, `${ad}: ${soz}`);
    denetleIs(anlatim !== "", "dökümde yok");
    if (is.dolu === null && !o.kosmadi) {
      sayilan.gecersiz++;
      denetleIs(s === undefined && kalan === undefined && anlatim.includes("GEÇERSİZ"), "okunamayan öge geçersiz sayılmadı");
      denetleIs(!YOKLUK.test(anlatim), `okunamayan ögeye yokluk sözü: ${anlatim}`);
      continue;
    }
    if (kalan !== undefined) denetleIs(JSON.stringify(kalan) === JSON.stringify(is.oge), "kalanlardaki öge girdideki değil");
    const adayBekler = s?.kosu === "tam" && s.adaylar !== null && s.adaylar.arama !== "tam";
    if (s === undefined && kalan !== undefined) {
      sayilan.yapilamayan++;
      denetleIs(anlatim.includes("YAPILAMADI"), "yapılamadı, dökümde yazmıyor");
      denetleIs(!YOKLUK.test(anlatim), `yapılamayan işe yokluk sözü: ${anlatim}`);
      continue;
    }
    if (kalan !== undefined && !adayBekler) {
      sayilan.yarim++;
      denetleIs(s!.kosu === "yarim" && icerikVar(s!), "kalanlardaki işin satırı yarım değil ya da içeriksiz");
      denetleIs(anlatim.includes("YARIM") && !YOKLUK.test(anlatim), `yarım iş dökümde yanlış anlatılıyor: ${anlatim}`);
      continue;
    }
    denetleIs(s === undefined ? z.durum === "kaynak_erisilemedi" : s.kosu === "tam", "bitmemiş iş kalanlarda yok");
    denetleIs(!/YAPILAMADI|YARIM/u.test(anlatim), "bitmiş iş dökümde bitmemiş yazıyor");
    if (s !== undefined && s.ayni !== null) {
      denetleIs(satir(z, s.ayni)?.kosu === "tam", "aslı bitmemiş iş tam görünüyor");
      continue;
    }
    denetleIs(!["kaynak_erisilemedi", "butce_asildi"].includes(s?.dogrulama?.hata_kodu ?? ""), `kaynağa ulaşılamayan atıf bitmiş görünüyor: ${anlatim}`);
    // Bitmiş iş: karşılığı bulunmadan (olumsuz ya da kararsız) biten iş ancak sorulan her yer yanıtladıysa bitmiştir.
    const karsiliksiz = s === undefined || !icerikVar(s) || (s.dogrulama !== null && s.dogrulama.var !== true) || s.dogrulama?.kunye_eslesir === false || YOKLUK.test(anlatim);
    if (karsiliksiz) {
      const istekleri = k.istekler.filter((i) => is.iz.some((iz) => i.govde.includes(iz)));
      denetleIs(is.dolu === false, `kaynakta olan iş için yokluk: ${anlatim}`);
      denetleIs(istekleri.length > 0 && istekleri.every((i) => i.tamam), `isteği yanıtlanmayan iş için yokluk: ${anlatim}`);
      denetleIs(!is.arsiv || !(o.sogukKapali || k.arsivRetleri.some((soz) => is.iz.some((iz) => soz.includes(iz)))), `arşive bakılamadan bitmiş görünüyor: ${anlatim}`);
    }
    // Aday araması düştüyse «aday yok» denmez, arama kalanlardadır.
    const konu = is.oge.konu as string | undefined;
    if (konu !== undefined && s?.adaylar != null) {
      const [adaySozu] = konu.split(" ");
      const dustu = k.istekler.some((i) => !i.tamam && i.govde.includes(adaySozu!)) || k.arsivRetleri.some((soz) => soz.includes(adaySozu!));
      if (s.adaylar.kayitlar.length === 0 && dustu) denetleIs(s.adaylar.arama === "yapilamadi" && JSON.stringify(z.kalanlar).includes(adaySozu!), `aday aranamadı ama tam sayıldı: ${anlatim}`);
    }
  }
  const { istenen, tam, yarim, yapilamayan, gecersiz } = z.dokum!;
  denetle(istenen === isler.length && tam + yarim + yapilamayan + gecersiz === istenen, "döküm sayıları işlerin toplamı değil");
  denetle(JSON.stringify({ yapilamayan, yarim, gecersiz }) === JSON.stringify(sayilan), `döküm ${JSON.stringify({ yapilamayan, yarim, gecersiz })}, yanıtta ${JSON.stringify(sayilan)}`);
  // Ortak notlar işin adını taşımayabilir: adsız yokluk sözü yapılamayan işler için de okunur.
  const bitmeyenler = isler.map((i) => i.oge.ad as string).filter((ad) => kalanlar.some((oge) => oge.ad === ad));
  for (const not of z.sorgu_yorumu.notlar.filter((n) => YOKLUK.test(n))) {
    const adlari = isler.map((i) => i.oge.ad as string).filter((ad) => new RegExp(`(?<![\\w-])${ad}(?![\\w-])`, "u").test(not));
    denetle(adlari.length > 0 && !adlari.some((ad) => bitmeyenler.includes(ad)), `ortak notta yokluk sözü: ${not}`);
  }
  return ihlaller;
}

/** Bozmada yazılabilecek nedenler. İstek payı her bozmada bitebilir: düşen istek de paydan düşer. Yanlış neden ajana yanlış bekleme süresi söyler. */
const NEDENLERI: Readonly<Record<string, RegExp>> = {
  kaynak_kapali: /kaynak yanıt vermiyor|istek payı bitti/u,
  kaynak_429: /kaynak hız sınırı koydu|istek payı bitti/u,
  d1_kotasi_dolu: /aylık okuma payı doldu|arşiv okuma payı bitti|istek payı bitti/u,
  sure_bitti: /süre bitti|istek payı bitti/u,
  kuyruk_dolu: /hız sınırı; yaklaşık 45 sn sonra|istek payı bitti/u,
};
const DEVRE_SEBEPLERI: Sebep[] = ["baglanti_kesildi", "http_403", "insan_dogrulamasi", "http_503", "http_500"];
/** Beş bozma. Her biri girdinin sırasına göre biçim değiştirir: baştan ya da birkaç istekten sonra başlar, bütün kaynakları ya da birini tutar. */
const BOZMALAR: Record<string, (k: Kurulum, i: number) => { kosmadi?: boolean; sogukKapali?: boolean } | void> = {
  kaynak_kapali: (k, i) => {
    const sebep = DEVRE_SEBEPLERI[i % 5]!;
    k.araya = async (n, istek, gonder) => {
      if (n < i % 4 || (i % 2 === 1 && istek.kaynak !== "bedesten")) return gonder();
      if (!sebep.startsWith("http_5")) k.devre.set(istek.kaynak, sebep);
      return hata(sebep);
    };
  },
  kaynak_429: (k, i) => {
    k.araya = async (n, { kaynak }, gonder) => {
      if (n < i % 5) return gonder();
      k.devre.set(kaynak, "hiz_siniri");
      return hata("hiz_siniri");
    };
  },
  d1_kotasi_dolu: (k, i) => {
    if (i % 3 === 0) {
      k.d.sicak.kullanilan = 15_000_000_001; // aylık eşik: hiçbir iş koşmaz
      return { kosmadi: true };
    }
    if (i % 3 === 1) {
      k.d.sicak.batch = async () => [{}, {}, { meta: { changes: 0 } }]; // sayaç çağrı sürerken doldu: her arşiv okuması reddedilir
      return { sogukKapali: true };
    }
    k.d.arsiv.satir = 4_900_000; // ilk arama çağrının payını bitirir
  },
  sure_bitti: (k, i) => {
    k.araya = async (n, _, gonder) => {
      if (i % 2 === 0) return n < i % 5 ? gonder() : new Promise<never>(() => undefined);
      await k.d.saat.bekle(7_000 + 500 * i);
      return gonder();
    };
  },
  kuyruk_dolu: (k, i) => {
    k.araya = async (n, { islem }, gonder) => {
      if (i % 3 === 0) return n < i % 4 ? gonder() : hata("hiz_siniri", "kuyruk_dolu");
      if (i % 3 === 1) return n % 2 === 0 ? gonder() : hata("hiz_siniri", "kuyruk_dolu"); // yer arada bir açılır
      return islem === "ara" || islem === "getir" ? hata("hiz_siniri", "jeton_yok") : gonder();
    };
  },
};

function k2Duzeni(): Kurulum {
  const k = kur(K2_ICERIK);
  for (const s of K2_ICERIK.arsivKonulari) k.d.arsiv.mevzuat.set(`${s} şartları`, { ogeler: [arsivKanunu("6098", KANUNLAR[0]!.ad, "344")] });
  k.d.arsiv.kararlar.set(`"${K2_ICERIK.arsivKarari}"`, { ogeler: [arsivKarari({ daire: "8. Hukuk Dairesi", esas: "2012/15", karar: "2013/16" })] });
  return k;
}

type Kosu = { yer: string; z: Zarf; sure: number; ihlaller: string[] };
/** Beş bozma × yirmi girdi. */
async function yuzBozma(): Promise<Kosu[]> {
  const kosular: Kosu[] = [];
  for (const [bozma, uygula] of Object.entries(BOZMALAR)) {
    for (let i = 0; i < 20; i++) {
      const isler = karisikGirdi(i);
      const k = k2Duzeni();
      const o = uygula(k, i) ?? {};
      const { deger: z, sure } = await saatle(k.d, topluSorguZarfi(k.d.ctx, girdisi(isler)));
      kosular.push({ yer: `${bozma}/${i}`, z, sure, ihlaller: k2Ihlalleri(z, isler, k, { kosmadi: false, sogukKapali: false, ...o }) });
    }
  }
  return kosular;
}

describe("K2: bozmada döküm var, yok sözü yok", () => {
  let sonuc: Promise<Kosu[]> | null = null;
  const kosulariAl = (): Promise<Kosu[]> => (sonuc ??= yuzBozma());

  test("yuz_bozmada_dokum_var_yok_sozu_yok", async () => {
    const kosular = await kosulariAl();
    expect(kosular).toHaveLength(100);
    expect(kosular.flatMap(({ yer, ihlaller }) => ihlaller.map((s) => `${yer} ${s}`))).toEqual([]);
    expect(kosular.filter(({ sure }) => sure > 50_000).map(({ yer, sure }) => `${yer} ${sure} ms`)).toEqual([]);
    // Yüz koşu her sonucu görmüştür: yapılamayan, yarım, bitmiş ve olumsuz bitmiş iş.
    const say = (kosul: (z: Zarf) => boolean): number => kosular.filter(({ z }) => kosul(z)).length;
    expect(say((z) => z.dokum!.yapilamayan > 0)).toBeGreaterThanOrEqual(95);
    expect(say((z) => z.dokum!.yarim > 0)).toBeGreaterThanOrEqual(3);
    expect(say((z) => z.durum === "kaynak_erisilemedi")).toBeGreaterThanOrEqual(5);
    expect(say((z) => z.dokum!.satirlar.some((s) => s.includes("sonucu boş") || s.includes("tutmadı")))).toBeGreaterThanOrEqual(20);
  }, 120_000);

  // Yüz koşuda oluşmayan hâl (tasarım §10): içerik yok, bir iş boş bitti, öbürleri yapılamadı. Biten boş iş, bakılamayanları «sonuç yok» yapamaz.
  test("bos_biten_is_yapilamayanlari_ortmez", async () => {
    for (const yanit of [hata("http_503"), hata("hiz_siniri"), hata("hiz_siniri", "kuyruk_dolu"), hata("zaman_asimi")]) {
      const k = k2Duzeni();
      k.araya = async (n, _, gonder) => (n === 0 ? gonder() : yanit);
      const isler = bosBaslayanGirdi();
      const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, girdisi(isler)));
      expect(k2Ihlalleri(z, isler, k, { kosmadi: false, sogukKapali: false })).toEqual([]);
      expect(z.dokum).toMatchObject({ tam: 1, yarim: 0, yapilamayan: 2 });
      expect(z.durum).toBe("kaynak_erisilemedi");
      expect(dokumde(z, "bos")).toContain("sonucu boş");
    }
  });

  // Tasarım §8: ajan ne zaman yeniden göndereceğini nedenden öğrenir.
  test("bozmada_neden_dogru_yazilir", async () => {
    const yanlislar = (await kosulariAl()).flatMap(({ yer, z }) =>
      z.dokum!.satirlar.filter((s) => /YAPILAMADI|YARIM|aday aranamadı|arama yarım/u.test(s) && !NEDENLERI[yer.split("/")[0]!]!.test(s)).map((s) => `${yer} ${s}`),
    );
    expect(yanlislar).toEqual([]);
  }, 120_000);

  // Denetimin boşa dönmediğinin ölçüsü: aynı girdiler sağlam kaynakta biter ve boş dönen aramanın boş olduğu söylenir.
  test("saglam_kaynakta_ayni_girdiler_biter", async () => {
    for (let i = 0; i < 20; i++) {
      const isler = karisikGirdi(i);
      let g: Json = girdisi(isler);
      const bitenler = new Set<string>();
      for (let cagri = 1; g !== null; cagri++) {
        expect(cagri, `girdi ${i}`).toBeLessThanOrEqual(4);
        const k = k2Duzeni();
        const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, g));
        for (const { ad } of listele(g)) if (!listele(z.kalanlar).some((oge) => oge.ad === ad)) bitenler.add(ad);
        if (bitenler.has("bos") && listele(g).some((oge) => oge.ad === "bos")) expect(dokumde(z, "bos"), `girdi ${i}`).toContain("sonucu boş");
        g = z.kalanlar;
      }
      for (const is of isler) expect(bitenler.has(is.oge.ad), `girdi ${i}, ${is.oge.ad}`).toBe(true);
    }
  }, 60_000);
});

// --- K3 ----------------------------------------------------------------------------------------------------------------------

function k3Duzeni(): Duzen {
  const { d } = kur(K3_ICERIK);
  for (const [soz, kararlar] of Object.entries(K3_ICERIK.arsivdekiKararlar)) d.arsiv.kararlar.set(soz, { ogeler: kararlar.map(arsivKarari) });
  const kanunAdi = (no: string): string => KANUNLAR.find((k) => k.no === no)!.ad;
  for (const [konu, kanunlar] of Object.entries(K3_ICERIK.arsivMaddeleri)) d.arsiv.mevzuat.set(konu, { ogeler: kanunlar.map(([no, ...maddeler]) => arsivKanunu(no!, kanunAdi(no!), ...maddeler)) });
  return d;
}

/** İşin tekli araçtaki yanıtı. */
async function tekliKos({ tur, oge }: TekliIs): Promise<Zarf> {
  const d = k3Duzeni();
  const { ad: _, ...belge } = oge;
  const cagri = {
    atif: () => kunyeDogrula(d.ctx, { metin: oge.atif }),
    karar_ara: () => kararAraZarfi(d.ctx, oge.girdi),
    mevzuat_ara: () => mevzuatAraZarfi(d.ctx, oge.girdi),
    mevzuat_konusu: () => mevzuatAraZarfi(d.ctx, oge.girdi),
    kurum_karari_ara: () => kurumKarariAraZarfi(d.ctx, oge.girdi),
    belge: () => (oge.tr_uri?.startsWith("tr://kanun/") ? mevzuatGetirZarfi(d.ctx, belge) : kararGetirZarfi(d.ctx, belge)),
  }[tur];
  return (await saatle(d, cagri())).deger;
}

/** İçeriği hiç olmayan yanıtta satır yazılmaz (tasarım §10): çapa atıf, boş dönen işin satırını görünür kılar. */
const CAPA = { ad: "capa", atif: "HMK m. 5" };
/** Yüz iş on çağrıya karışık dağılır; bitmeyenler `kalanlar`dan aynen sürer. İşin adı → satırı ve satırın geldiği yanıt. */
async function topluKos(isler: readonly TekliIs[]): Promise<Map<string, { s: TopluIs; z: Zarf }>> {
  const bitenler = new Map<string, { s: TopluIs; z: Zarf }>();
  for (let c = 0; c < 10; c++) {
    let g: Json = Object.fromEntries((["atiflar", "aramalar", "belgeler"] as const).map((l) => [l, isler.filter((is, i) => i % 10 === c && is.liste === l).map((is) => is.oge)]));
    for (let cagri = 1; g !== null; cagri++) {
      if (cagri > 6) throw new Error(`${c}. dilim altı çağrıda bitmedi: ${JSON.stringify(g)}`);
      const d = k3Duzeni();
      const { deger: z } = await saatle(d, topluSorguZarfi(d.ctx, { ...g, atiflar: [CAPA, ...(g.atiflar ?? [])] }));
      for (const s of satirlar(z)) if (s.kosu === "tam") bitenler.set(s.ad, { s, z });
      g = z.kalanlar;
    }
  }
  return bitenler;
}

type HerKunye = Kunye | MevzuatKunye;
const kunyeOzeti = (kunyeler: readonly unknown[]): unknown[] => (kunyeler as HerKunye[]).map(({ kimlik, tr_uri, resmi_link }) => ({ kimlik, tr_uri, resmi_link }));
const kume = (liste: readonly string[]): string[] => [...new Set(liste)].sort();
const maddeleri = (kunyeler: readonly unknown[]): string[] => (kunyeler as MevzuatKunye[]).flatMap((k) => (k.kaynak_kolu === undefined || k.kaynak_kolu === null || k.kaynak_kolu === "canli" ? [] : (k.eslesen_maddeler ?? []).map((m) => m.tr_uri ?? m.madde_no)));

/** Doğrulamanın hükmü ve bağlantısı. Atıfın yanıttaki yazımı (`atif.metindeki`) karşılaştırılmaz: tekli araçta yalnız serbest metinden ayıklanan atıfta vardır. */
const hukum = (d: unknown): unknown => {
  const { atif: { metindeki: _, ...atif }, var: varMi, kunye_eslesir, alinti_eslesir, yururlukte, hata_kodu, resmi_link, dogrulama_kaynagi } = d as Json;
  return { atif, varMi, kunye_eslesir, alinti_eslesir, yururlukte, hata_kodu, resmi_link, dogrulama_kaynagi };
};

/** İşin toplu satırının tekli yanıttan ayrıldığı yerler (tasarım §10: `durum`, `uyari`, `toplam` ve künyeler tekli aracın verdiğidir). */
function k3Farklari(is: TekliIs, tekli: Zarf, { s, z }: { s: TopluIs; z: Zarf }): string[] {
  const farklar: string[] = [];
  const ayni = (alan: string, toplu: unknown, beklenen: unknown): void => {
    if (JSON.stringify(toplu) !== JSON.stringify(beklenen)) farklar.push(`${is.ad} ${JSON.stringify(is.oge.atif ?? is.oge.girdi ?? is.oge.tr_uri ?? is.oge.kimlik)} ${alan}: beklenen ${JSON.stringify(beklenen)}, çıkan ${JSON.stringify(toplu)}`);
  };
  ayni("durum", s.durum, tekli.durum);
  ayni("yanıtta geçmeyen uyarı", kume(tekli.uyari).filter((u) => !z.uyari.includes(u) && is.tur !== "mevzuat_konusu"), []);
  if (is.tur === "mevzuat_konusu") {
    ayni("tekliden fazla uyarı", kume(s.uyari).filter((u) => !tekli.uyari.includes(u) && u !== "bayat_veri"), []);
    ayni("arşiv maddeleri", maddeleri(s.kayitlar), maddeleri(tekli.sonuclar));
    return farklar;
  }
  ayni("uyari", kume(s.uyari), kume(tekli.uyari));
  if (is.tur === "atif") {
    ayni("hüküm", hukum(s.dogrulama), hukum(tekli.sonuclar[0]));
  } else if (is.tur === "belge") {
    const belge = s.belge_sirasi === null ? undefined : z.belgeler[s.belge_sirasi];
    ayni("künye", kunyeOzeti(belge?.kunye == null ? [] : [belge.kunye]), kunyeOzeti(tekli.belgeler[0]?.kunye == null ? [] : [tekli.belgeler[0].kunye]));
    ayni("metin", belge?.metin, tekli.belgeler[0]?.metin);
  } else {
    ayni("toplam", s.toplam, tekli.toplam);
    ayni("künyeler", kunyeOzeti(s.kayitlar), kunyeOzeti(tekli.sonuclar.slice(0, 5)));
  }
  return farklar;
}

describe("K3: toplu sonuç tekliyle aynı", () => {
  test("yuz_is_tekliyle_ayni", async () => {
    const isler = yuzIs((k) => kararKunyesi(k).kimlik);
    const sayilar = Object.fromEntries(["atif", "karar_ara", "mevzuat_ara", "mevzuat_konusu", "kurum_karari_ara", "belge"].map((tur) => [tur, isler.filter((is) => is.tur === tur).length]));
    expect(sayilar).toEqual({ atif: 40, karar_ara: 25, mevzuat_ara: 10, mevzuat_konusu: 10, kurum_karari_ara: 5, belge: 10 });
    const toplu = await topluKos(isler);
    const farklar: string[] = [];
    for (const is of isler) {
      const biten = toplu.get(is.ad);
      farklar.push(...(biten === undefined ? [`${is.ad}: toplu işte satırı yok`] : k3Farklari(is, await tekliKos(is), biten)));
    }
    expect(farklar).toEqual([]);
  }, 60_000);

  // Kaynak sorulan her isteği yanıtladı, yanıt aranan şeyi göstermedi: tekli araç nedenini ve ne yapılacağını söyler. «Kaynak yanıt vermiyor» yanlış nedendir; ajan bekler, iş `kalanlar`da aynı yanıtla döner durur.
  test("yanit_veren_kaynaga_yanit_vermiyor_denmez", async () => {
    const yanlislar: string[] = [];
    for (const g of [
      { aramalar: [{ ad: "is", arac: "karar_ara", girdi: { metin: `"${sozcuk(102)}"`, alan: ["hukuk"] } }] }, // bulunan üç karar ceza dairesinindir
      { belgeler: [{ ad: "is", tr_uri: "tr://yargitay/9-hukuk-dairesi/2020-99/2021-98" }] }, // kaynakta olmayan karar
      { belgeler: [{ ad: "is", tr_uri: "tr://kanun/6098/m400" }] }, // aralıkta, kanunun metninde olmayan madde
    ]) {
      const k = kur(K3_ICERIK);
      const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, g));
      expect(k.istekler.length).toBeGreaterThan(0);
      expect(k.istekler.every((i) => i.tamam)).toBe(true);
      if (dokumde(z, "is").includes("kaynak yanıt vermiyor")) yanlislar.push(`${JSON.stringify(g)}: ${dokumde(z, "is")} kalanlar: ${JSON.stringify(z.kalanlar)}`);
    }
    expect(yanlislar).toEqual([]);
  });
});

// --- K5 ----------------------------------------------------------------------------------------------------------------------

/** Atıfın konusu: sözü yalnız o atıfta geçer. */
const konuSozu = (no: number): string => sozcuk(900 + no);
type Atif = { ad: string; atif: string; konu?: string };
const konulu = (no: number, atif: string): Atif => ({ ad: `x${no}`, atif, konu: `${konuSozu(no)} şartları` });

/** Her konunun kaynakta kararı, arşivde maddesi ve kararı vardır: aday aransaydı bulunurdu. */
function k5Duzeni(icerik: Icerik = {}): Kurulum {
  const konular = Array.from({ length: 60 }, (_, no) => `${konuSozu(no)} şartları`);
  const k = kur({ kanunlar: KANUNLAR, ...icerik, kararlar: [...(icerik.kararlar ?? []), { daire: "3. Hukuk Dairesi", esas: "2016/51", karar: "2017/52", konular }] });
  for (const konu of konular) {
    k.d.arsiv.mevzuat.set(konu, { ogeler: [arsivKanunu("6098", KANUNLAR[0]!.ad, "344")] });
    k.d.arsiv.kararlar.set(`"${konu}"`, { ogeler: [arsivKarari({ daire: "3. Hukuk Dairesi", esas: "2014/53", karar: "2015/54" })] });
  }
  return k;
}

/** Çağrıda aday önerilen, aday aranan ya da `kalanlar`a aday araması yazılan konulu atıflar. */
function adayIzleri(z: Zarf, { istekler, d }: Kurulum, atiflar: readonly Atif[]): string[] {
  const aranan = [...istekler.map((i) => i.govde), ...d.arsiv.istekler].join("\n");
  return atiflar.filter((a) => a.konu !== undefined).flatMap(({ ad, konu }) => {
    const soz = konu!.split(" ")[0]!;
    return [
      ...((satir(z, ad)?.adaylar ?? null) === null ? [] : [`${ad}: aday yazılmış`]),
      ...(aranan.includes(soz) ? [`${ad}: konusu aranmış`] : []),
      ...(JSON.stringify(z.kalanlar?.["aramalar"] ?? []).includes(soz) ? [`${ad}: kalanlarda aday araması`] : []),
      ...(z.belgeler.length === 0 ? [] : [`${ad}: aday metni gelmiş`]),
    ];
  });
}

/** Künyesi elle kurulan kararlar: esas sırası → kaynağın o esas için döndürdüğü kayıtlar. */
function esasYaniti({ d }: Kurulum, kayitlar: Record<number, Kunye[]>): void {
  d.bekci.yanit("bedesten/ara", ({ govde }) => arama(kayitlar[(govde as { esas_sira?: number }).esas_sira ?? -1] ?? []));
}

/** Kanunun ve kararın sağlam kaynakta «tutmadı» çıkan hâli: aday aranması gereken tek biçim. */
const TUTMAYAN_KANUN = "TBK m. 950";
const tutmayanKarar = (no: number): string => `Yargıtay 9. HD, 2022/${7300 + no} E., 2023/${8300 + no} K.`;

describe("K5: bilinmiyor atıfa aday yok", () => {
  test("otuz_bilinmiyorda_aday_yok", async () => {
    const izler: string[] = [];
    const denenen: string[] = [];
    /** `yapilamayan`: hüküm verilemedi, atıf `kalanlar`a atıf olarak girer; değilse hüküm `bilinmiyor`dur ve iş bitmiştir. */
    const dene = async (kume: string, k: Kurulum, atiflar: Atif[], yapilamayan: string | null, dolgu: Atif[] = []): Promise<void> => {
      const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, { atiflar: [...dolgu, ...atiflar] }));
      for (const a of atiflar) {
        denenen.push(a.ad);
        if (yapilamayan === null) {
          expect(satir(z, a.ad)?.dogrulama?.var, `${kume} ${a.atif}`).toBe("bilinmiyor");
          expect(listele(z.kalanlar), `${kume} ${a.atif}`).toEqual([]);
        } else {
          expect(satir(z, a.ad), `${kume} ${a.atif}`).toBeUndefined();
          expect(dokumde(z, a.ad), `${kume} ${a.atif}`).toContain(`YAPILAMADI (${yapilamayan}`);
          expect((z.kalanlar as Json).atiflar, `${kume} ${a.atif}`).toContainEqual(a);
        }
      }
      izler.push(...adayIzleri(z, k, atiflar).map((iz) => `${kume} ${iz}`));
    };

    // 6 kaynak kapalı: kaynak açık olsaydı altısı da «tutmadı» çıkardı.
    for (const [i, [sebep, neden]] of ([["http_503", "kaynak yanıt vermiyor"], ["baglanti_kesildi", "kaynak yanıt vermiyor"], ["hiz_siniri", "kaynak hız sınırı koydu"]] as const).entries()) {
      const k = k5Duzeni();
      k.araya = async () => hata(sebep);
      await dene("kaynak kapalı", k, [konulu(2 * i, TUTMAYAN_KANUN), konulu(2 * i + 1, tutmayanKarar(i))], neden);
    }
    // 6 istek payı: son maddesini aşan dört dolgu atıf üçer istek harcar, on iki istek biter.
    const dolgu = ["6098", "4857", "6698", "6100"].map((no, i): Atif => ({ ad: `dolgu${i}`, atif: `${no} sayılı Kanun m. 1900` }));
    await dene("istek payı", k5Duzeni(), [konulu(6, "TCK m. 950"), konulu(7, "TCK m. 951"), konulu(8, "TCK m. 952"), ...[9, 10, 11].map((no) => konulu(no, tutmayanKarar(no)))], "istek payı bitti", dolgu);
    // 6 Danıştay: kaynak yalnız seçkidir. Çağrı başına 3 karar isteği vardır.
    const danistay = ["Danıştay 6. D., 2019/61 E., 2020/62 K.", "Danıştay 2. Daire, 2016/63 E., 2018/64 K.", "Danıştay 13. D., 2021/65 E., 2022/66 K.", "İDDK 2018/67 E., 2019/68 K.", "VDDK 2020/69 E., 2021/70 K.", "Danıştay 10. D., E. 2014/71, K. 2017/72"];
    for (const bas of [0, 3]) await dene("Danıştay", k5Duzeni(), danistay.slice(bas, bas + 3).map((a, i) => konulu(12 + bas + i, a)), null);
    // 6 kapsam dışı yıl ya da yeni karar. Bugün 24 Aralık 2026'dır.
    const kapsamDisi = ["Yargıtay 9. HD, 2008/81 E., 2009/82 K.", "Yargıtay 3. HD, 2011/83 E., 2012/84 K.", "Yargıtay 12. CD, 2010/85 E., 2011/86 K.", "Yargıtay 9. HD, 2026/87 E., 2026/88 K.", "Yargıtay 3. HD, 2025/89 E., 2026/90 K., T. 10.09.2026", "Yargıtay 2. HD, 2024/91 E., 2026/92 K."];
    for (const bas of [0, 3]) await dene("kapsam", k5Duzeni(), kapsamDisi.slice(bas, bas + 3).map((a, i) => konulu(18 + bas + i, a)), null);
    // 3 tanınmayan daire.
    await dene("daire", k5Duzeni(), ["Yargıtay 37. HD, 2019/93 E., 2020/94 K.", "Yargıtay 45. HD, 2018/95 E., 2019/96 K.", "Yargıtay 30. CD, 2017/97 E., 2018/98 K."].map((a, i) => konulu(24 + i, a)), null);
    // 3 belirsiz kayıt: iki ayrı tarihli aynı künye, başka dairede aynı numaralar, numarası okunamayan kayıt.
    const belirsiz = k5Duzeni();
    const kayit = (daire: string, sira: number, o: Partial<Kunye> = {}): Kunye => ({ ...kararKunyesi({ daire, esas: `2019/${sira}`, karar: `2020/${sira + 1}` }), ...o });
    esasYaniti(belirsiz, {
      101: [kayit("9. Hukuk Dairesi", 101, { kimlik: "bedesten:b1", karar_tarihi: "2020-02-03" }), kayit("9. Hukuk Dairesi", 101, { kimlik: "bedesten:b2", karar_tarihi: "2020-05-06" })],
      103: [kayit("22. Hukuk Dairesi", 103)],
      105: [kayit("9. Hukuk Dairesi", 105, { karar_no: "-", tr_uri: null })],
    });
    await dene("belirsiz", belirsiz, [101, 103, 105].map((sira, i) => konulu(27 + i, `Yargıtay 9. HD, 2019/${sira} E., 2020/${sira + 1} K.`)), null);

    expect(new Set(denenen).size).toBe(30);
    expect(izler).toEqual([]);
  }, 60_000);

  // Kaynağın eksik olduğu dönemde aynı esasta başka karar görülmesi de atıfı yanlışlamaz (tasarım §7): bozmadan önceki ve sonraki iki karardan yalnız biri kaynakta olabilir.
  test("kapsam_eksiginde_uyusmaz_atifa_aday_yok", async () => {
    const kararlar: Karar[] = [{ daire: "6. Daire", esas: "2019/111", karar: "2020/112" }, { daire: "9. Hukuk Dairesi", esas: "2010/113", karar: "2011/114" }, { daire: "9. Hukuk Dairesi", esas: "2024/115", karar: "2025/116" }];
    const k = k5Duzeni({ kararlar });
    const atiflar = ["Danıştay 6. D., 2019/111 E., 2020/7112 K.", "Yargıtay 9. HD, 2010/113 E., 2011/7114 K.", "Yargıtay 9. HD, 2024/115 E., 2026/7116 K."].map((a, i) => konulu(40 + i, a));
    const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, { atiflar }));
    for (const { ad } of atiflar) {
      expect(satir(z, ad)!.dogrulama, ad).toMatchObject({ hata_kodu: "kunye_uyusmaz" });
      expect(dokumde(z, ad), ad).not.toContain("tutmadı");
    }
    expect(adayIzleri(z, k, atiflar)).toEqual([]);
  });

  // Sıfırın boş olmadığının ölçüsü: aynı düzende gerçekten tutmayan atıfa aday aranır ve bulunur.
  test("tutmayan_atifta_aday_aranir", async () => {
    const k = k5Duzeni();
    const atiflar = [konulu(50, TUTMAYAN_KANUN), konulu(51, tutmayanKarar(51))];
    const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, { atiflar }));
    for (const { ad } of atiflar) {
      expect(satir(z, ad)!.dogrulama!.var, ad).toBe(false);
      expect(satir(z, ad)!.adaylar, ad).toMatchObject({ arama: "tam", soz: "aday; sözünüzü desteklediği doğrulanmadı, metnini okuyun" });
      expect(satir(z, ad)!.adaylar!.kayitlar.length, ad).toBeGreaterThan(0);
    }
    expect(adayIzleri(z, k, atiflar).length).toBeGreaterThanOrEqual(4);
  });
});

// --- K6 ----------------------------------------------------------------------------------------------------------------------

/** Yirmi çağrı: sağlam, kapalı, fırlatan ve bozuk yanıt veren kaynak; düşen depo ve arşiv; dolan paylar; geçersiz girdi. `satir`: beklenen «toplu» günlük satırı. */
const K6_CAGRILARI: { ad: string; g?: (g: Json) => unknown; kur?: (k: Kurulum) => void; satir?: 0 }[] = [
  { ad: "sağlam" },
  { ad: "yalnız atıf", g: ({ atiflar }) => ({ atiflar }) },
  { ad: "yalnız arama", g: ({ aramalar }) => ({ aramalar }) },
  { ad: "yalnız belge", g: ({ belgeler }) => ({ belgeler }) },
  { ad: "tekrar eden iş", g: ({ aramalar }) => ({ aramalar: [aramalar[0], { ...aramalar[0], ad: "isaretad-11" }] }) },
  ...(["baglanti_kesildi", "http_403", "hiz_siniri"] as const).map((sebep) => ({ ad: sebep, kur: (k: Kurulum) => void (k.araya = async () => hata(sebep, "isarethata")) })),
  { ad: "bekçi fırlatır", kur: (k) => void (k.araya = () => Promise.reject(new Error("isarethata isaretgirdi"))) },
  { ad: "bozuk yanıt", kur: (k) => void (k.araya = async () => ({ tamam: true, veri: { ogeler: [{ tip: "isarethata", ad: "isaretkunye" }], toplam: "isarethata", uyarilar: [] } })) },
  { ad: "biçimsiz yanıt", kur: (k) => void (k.araya = async () => "isarethata" as never) },
  { ad: "yanıtsız kaynak", kur: (k) => void (k.araya = () => new Promise<never>(() => undefined)) },
  { ad: "arşiv fırlatır", kur: ({ d }) => void (d.arsiv.once = () => Promise.reject(new Error("isarethata isaretgirdi"))) },
  { ad: "arşiv kolu fırlatır", kur: ({ d }) => void (d.arsiv.kararKolu = d.arsiv.mevzuatKolu = () => { throw new Error("isarethata isaretgirdi"); }) },
  { ad: "önbellek fırlatır", kur: ({ d }) => { const at = (): Promise<never> => Promise.reject(new Error("isarethata isaretkunye")); Object.assign(d.kv, { get: at, put: at, getWithMetadata: at }); } },
  { ad: "okuma payı biter", kur: ({ d }) => void (d.arsiv.satir = 4_900_000) },
  { ad: "aylık eşik", kur: ({ d }) => void (d.sicak.kullanilan = 15_000_000_001) },
  { ad: "sayaç bozuk", kur: ({ d }) => void ((d.sicak.bozuk = true), (d.sicak.batch = () => Promise.reject(new Error("isarethata")))) },
  { ad: "bütün işler geçersiz", g: ({ atiflar, aramalar }) => ({ atiflar: [atiflar[3]], aramalar: [aramalar[3]] }), satir: 0 },
  { ad: "şemaya uymaz", g: (g) => ({ ...g, isaretgirdi: "isaretgirdi", aramalar: [{ ad: "İSARETAD", arac: "isaretgirdi", girdi: {} }] }), satir: 0 },
];

describe("K6: günlük ve D1 okuması", () => {
  test("gunlukte_sorgu_yok", async () => {
    expect(K6_CAGRILARI).toHaveLength(20);
    const sizinti: string[] = [];
    let hataSatiri = 0;
    for (const { ad, g = (x: Json) => x, kur: boz = () => undefined, satir: beklenen = 1 } of K6_CAGRILARI) {
      gunluk = [];
      const k = kur({ kanunlar: [ISARETLI_KANUN], kararlar: [ISARETLI_KARAR, { ...ISARETLI_KARAR, esas: "2018/774413" }], kurul: ["isaretgirdi"] });
      k.d.arsiv.mevzuat.set("isaretgirdi şartları", { ogeler: [arsivKanunu("6098", ISARETLI_KANUN.ad, "344")], notlar: ["isaretmetin"] });
      boz(k);
      const { deger: sonuc } = await saatle(k.d, topluSorguAraci(g(isaretliGirdi()), k.d.ctx));
      await Promise.allSettled(k.d.arkaPlan);
      expect(sonuc.isError === true, ad).toBe(beklenen === 0);
      sizinti.push(...sizanlar(gunluk).map((s) => `${ad}: ${s}`));
      const topluSatirlari = gunluk.filter((s) => s.includes('"olay":"toplu"')).map((s) => JSON.parse(s) as Record<string, unknown>);
      expect(topluSatirlari, ad).toHaveLength(beklenen);
      for (const { olay: _, ...alanlar } of topluSatirlari) {
        expect(Object.keys(alanlar), ad).toEqual(["is", "tam", "yarim", "yapilamayan", "gecersiz", "istek", "karar", "satir", "sure_ms"]);
        expect(Object.values(alanlar).every((v) => typeof v === "number"), ad).toBe(true);
      }
      hataSatiri += gunluk.length - topluSatirlari.length;
    }
    expect(sizinti).toEqual([]);
    expect(hataSatiri).toBeGreaterThan(0); // bozmalar hata satırı da yazdırdı: temizlik suskunluktan değil
  }, 60_000);

  test("d1_okumasi_bes_milyonu_asmaz", async () => {
    const k = kur({ kanunlar: KANUNLAR });
    k.d.arsiv.satir = 455_000;
    const konular = Array.from({ length: 15 }, (_, i) => `${sozcuk(i)} şartları`);
    for (const konu of konular) k.d.arsiv.mevzuat.set(konu, { ogeler: [arsivKanunu("6098", KANUNLAR[0]!.ad, "344")] });
    const g = {
      atiflar: konular.slice(0, 5).map((konu, i) => ({ ad: `a${i + 1}`, atif: `TBK m. ${950 + i}`, konu })),
      aramalar: konular.slice(5).map((ifade, i) => ({ ad: `k${i + 1}`, arac: "mevzuat_ara", girdi: { ifade } })),
    };
    const { deger: z } = await saatle(k.d, topluSorguZarfi(k.d.ctx, g));
    expect(k.d.arsiv.istekler).toHaveLength(10);
    expect(k.d.sicak.kullanilan).toBe(4_550_000); // ortak sayaca yazılan gerçek okuma
    expect(JSON.parse(gunluk.find((s) => s.includes('"olay":"toplu"'))!)).toMatchObject({ satir: 4_550_000 });
    for (const { ad } of g.atiflar) expect(satir(z, ad)!.adaylar, ad).toMatchObject({ arama: "tam", kayitlar: [{ mevzuat_no: "6098" }] }); // önce adaylar
    const sigmayan = g.aramalar.slice(5);
    expect(z.kalanlar).toEqual({ aramalar: sigmayan });
    for (const { ad } of sigmayan) {
      expect(satir(z, ad), ad).toBeUndefined();
      expect(dokumde(z, ad), ad).toContain("YAPILAMADI (arşiv okuma payı bitti)");
    }
    expect(z.dokum).toMatchObject({ istenen: 15, tam: 10, yapilamayan: 5 });
  });
});
