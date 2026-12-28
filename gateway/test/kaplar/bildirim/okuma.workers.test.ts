// Gazete okuması ve olay defteri (tasarım 2026-12-27 proje aboneliği §6.1–§6.3; ölçüt K11): gerçek Durable Object deposu, sahte saat, sahte kapı. Ağa çıkılmaz; başlık ve metinler uydurmadır.
// Depo, `teslimat.workers.test.ts`teki gibi kapının bir Durable Object'inden ödünç alınır.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BUGUNE_AYRILAN, ISTEK_AZAMI, Okuma } from "../../../kaplar/bildirim/src/okuma";
import type { Fihrist, KalemMetni, KapiYaniti, KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import type { GazeteKalemi } from "../../../src/gazete/tipler";

/** Başlığında «AYRIŞMAZ» geçen kalemin metni, «HİÇ» de geçiyorsa metinsiz hâli de çözümleyicide hata verir. */
vi.mock("../../../src/gazete/olay", async (ozgun) => {
  const asil = await ozgun<typeof import("../../../src/gazete/olay")>();
  const olayKur: typeof asil.olayKur = (kalem, metin, ...kalan) => {
    if (kalem.baslik.includes("AYRIŞMAZ") && (metin !== null || kalem.baslik.includes("HİÇ"))) throw new Error("gizli başlık parçası");
    return asil.olayKur(kalem, metin, ...kalan);
  };
  return { ...asil, olayKur };
});

const D9 = "2026-12-09";
const D10 = "2026-12-10";
const D11 = "2026-12-11";
const D12 = "2026-12-12";
const D13 = "2026-12-13";
const D14 = "2026-12-14";
/** İstanbul saatiyle an. */
const an = (gun: string, saat = "07:10") => new Date(`${gun}T${saat}:00+03:00`);
const gunSonra = (gun: string, n: number) => new Date(Date.parse(gun) + n * 86_400_000).toISOString().slice(0, 10);
const SAATLER = ["07:10", "13:10", "19:10", "23:10"];

const KANUN = "7599 Yenilenebilir Enerji Kaynaklarının Kullanımına İlişkin Kanunda Değişiklik Yapılmasına Dair Kanun";
const KANUN_METNI =
  "MADDE 1 – 10/5/2005 tarihli ve 5346 sayılı Kanunun 6 ncı maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) Yeni metin.”\nMADDE 2 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
const TEBLIG_METNI = "MADDE 1 – (1) Bu Tebliğin amacı deneme yapmaktır.\nMADDE 2 – (1) Bu Tebliğ yayımı tarihinde yürürlüğe girer.";
const teblig = (ad: string) => `${ad} Hakkında Tebliğ`;
const ATAMA = "Bazı Kurumlara Yapılan Atamalar Hakkında Atama Kararları";

type Yanit<T> = T | { sebep: string } | Error;
const hataMi = (y: unknown): y is { sebep: string } => typeof y === "object" && y !== null && "sebep" in y;
async function ver<T>(y: Yanit<T> | Promise<Yanit<T>>): Promise<KapiYaniti<T>> {
  const v = await y;
  if (v instanceof Error) throw v;
  return hataMi(v) ? { tamam: false, sebep: v.sebep } : { tamam: true, veri: v };
}

/** Sahte gazete: `sayilar` fihristleri (`<gün>/<mükerrer>`), `metinler` başlıktan metni verir. Bilinmeyen fihrist 404'tür, bilinmeyen metin olağan bir tebliğdir. */
class SahteKapi implements KapiYuzu {
  sayilar = new Map<string, Yanit<Fihrist>>();
  metinler = new Map<string, Yanit<KalemMetni> | Promise<Yanit<KalemMetni>>>();
  /** Bütün metin isteklerinin yanıtı; doluysa `metinler`den önce gelir. */
  herMetin: Yanit<KalemMetni> | null = null;
  islenen: (g: { kanun: string; degistiren: string }) => Yanit<{ islendi: boolean; metin_gunu: string | null }> = () => ({ islendi: false, metin_gunu: "2026-01-01" });
  /** Gelen istekler: `F <gün>/<mükerrer>` ya da `K <başlık>`. */
  istekler: string[] = [];
  yoklamalar: { kanun: string; degistiren: string }[] = [];
  /** Asıl sayının sırayla belgeleri; doluysa metin başlıktan değil adresten gelir. `okunan`: okunmak istenenler. */
  belgeler: string[] | null = null;
  okunan: string[] = [];

  sayi(gun: string, basliklar: string[], ek: { mukerrer?: number; mukerrerler?: number[]; sayi?: string | null; okunamayan_satir?: number } = {}): void {
    const { mukerrer, mukerrerler = [], sayi = null, okunamayan_satir } = ek;
    const govde = `${gun.replaceAll("-", "")}${mukerrer === undefined ? "" : `M${mukerrer}`}`;
    const kalemler = basliklar.map((baslik, i): GazeteKalemi => ({ gun, mukerrer: mukerrer ?? null, sira: i + 1, baslik, resmi_link: `https://ornek.invalid/${govde}-${i + 1}.htm`, kaynak_kalemi: { no: i + 1 } }));
    this.sayilar.set(`${gun}/${mukerrer ?? 0}`, { kalemler, mukerrerler, sayi, ...(okunamayan_satir !== undefined && { okunamayan_satir }) });
  }
  fihrist({ gun, mukerrer }: { gun: string; mukerrer?: number }) {
    this.istekler.push(`F ${gun}/${mukerrer ?? 0}`);
    return ver(this.sayilar.get(`${gun}/${mukerrer ?? 0}`) ?? { sebep: "bulunamadi" });
  }
  kalem(k: GazeteKalemi) {
    this.istekler.push(`K ${k.baslik}`);
    const belge = this.belgeler?.[k.sira - 1];
    if (belge !== undefined) this.okunan.push(belge);
    return ver(this.herMetin ?? (belge === undefined ? null : { metin: `${belge}\n${TEBLIG_METNI}`, tam: true }) ?? this.metinler.get(k.baslik) ?? { metin: k.baslik === KANUN ? KANUN_METNI : TEBLIG_METNI, tam: true });
  }
  islendiMi(g: { kanun: string; degistiren: string }) {
    this.yoklamalar.push(g);
    return ver(this.islenen(g));
  }
  madde(): never {
    throw new Error("okuma arşivden madde istemez");
  }
  ad(): never {
    throw new Error("okuma ad istemez");
  }
}

let depoNo = 0;
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.spyOn(console, "log").mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Ortam = { o: Okuma; kapi: SahteKapi; sql: SqlStorage; kur: () => Okuma };
/** Sınamayı bir Durable Object'in içinde, boş depoyla koşar. */
function icinde(is: (x: Ortam) => Promise<void>): Promise<void> {
  return runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(`okuma-${depoNo++}`)), async (_nesne, ctx) => {
    const kapi = new SahteKapi();
    const kur = () => new Okuma({ sql: ctx.storage.sql, kapi });
    await is({ o: kur(), kapi, sql: ctx.storage.sql, kur });
  });
}
const olaylar = (o: Okuma) => o.olaylar({}).map((x) => x.olay);
const kimlikler = (o: Okuma) => olaylar(o).map((x) => x.id);
const metinsizMi = (x: { bilinmeyenler: string[] }) => x.bilinmeyenler.includes("metin");
/** Defteri 9 Aralık'tan başlatır: 9'u kapanmış, 10'u okunmuş; istek listesi boşaltılır. */
async function baslat({ o, kapi }: Ortam, basliklar: string[] = [], ek: Parameters<SahteKapi["sayi"]>[2] = {}): Promise<void> {
  kapi.sayi(D9, [], { sayi: "33100" });
  kapi.sayi(D10, basliklar, { sayi: "33101", ...ek });
  await o.oku(an(D10));
  kapi.istekler.length = 0;
}

describe("günler", () => {
  test("ilk okuma dünden başlar, geriye gitmez", () =>
    icinde(async ({ o, kapi }) => {
      expect(o.durum()).toEqual({ son_okuma: null, son_tam_gun: null, acik_gunler: [], bekleyen_kalem: 0, okunamayan: 0, defter_baslangici: null });
      kapi.sayi(D9, [teblig("Dünkü")]);
      kapi.sayi(D10, [KANUN]);
      const s = await o.oku(an(D10));
      expect(kapi.istekler).toEqual([`F ${D10}/0`, `F ${D9}/0`, `K ${teblig("Dünkü")}`, `K ${KANUN}`]);
      expect(s).toEqual({ istek: 4, yeniOlay: [1, 2], acikGunler: [] });
      expect(o.durum()).toEqual({ son_okuma: an(D10).toISOString(), son_tam_gun: D9, acik_gunler: [], bekleyen_kalem: 0, okunamayan: 0, defter_baslangici: D9 });
      expect(olaylar(o)[1]).toMatchObject({ id: `rg:${D10}/0/1`, tur: "kanun_degisikligi", degistiren: { tur: "kanun", no: "7599" }, bilinmeyenler: [] });
    }));

  test("gün İstanbul gününe göredir", () =>
    icinde(async ({ o, kapi }) => {
      kapi.sayi(D11, []);
      await o.oku(new Date(`${D10}T21:30:00Z`)); // İstanbul'da 11 Aralık 00.30
      expect(kapi.istekler).toEqual([`F ${D11}/0`, `F ${D10}/0`]);
    }));

  test("gün ertesi gün yeniden okunmadan tamam olmaz", () =>
    icinde(async (x) => {
      await baslat(x);
      for (const saat of SAATLER.slice(1)) await x.o.oku(an(D10, saat));
      expect(x.o.durum().son_tam_gun).toBe(D9);
      x.kapi.sayi(D11, []);
      x.kapi.sayilar.set(`${D10}/0`, { sebep: "zaman_asimi" });
      expect((await x.o.oku(an(D11))).acikGunler).toEqual([D10]);
      expect(x.o.durum()).toMatchObject({ son_tam_gun: D9, acik_gunler: [D10] });
      x.kapi.sayi(D10, [teblig("Gece Çıkan")]);
      expect((await x.o.oku(an(D11, "13:10"))).acikGunler).toEqual([]);
      expect(x.o.durum()).toMatchObject({ son_tam_gun: D10, acik_gunler: [] });
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`]);
      x.kapi.istekler.length = 0;
      await x.o.oku(an(D11, "19:10"));
      expect(x.kapi.istekler).toEqual([`F ${D11}/0`]); // kapanan gün bir daha sorulmaz
    }));

  test("üç gün kesintiden sonra bütün günler okunur ve ancak o zaman açık gün kalmaz", () =>
    icinde(async (x) => {
      await baslat(x);
      for (const g of [D11, D12, D13, D14]) x.kapi.sayi(g, Array.from({ length: 5 }, (_, i) => teblig(`${g} ${i}`)));
      const s1 = await x.o.oku(an(D14));
      // bugünün fihristi, dün, eskiden yeniye öbür günler, sonra onların metinleri; son dört istek bugünün
      expect(x.kapi.istekler.slice(0, 5)).toEqual([D14, D13, D10, D11, D12].map((g) => `F ${g}/0`));
      expect(s1).toMatchObject({ istek: 15, acikGunler: [] });
      for (const saat of SAATLER.slice(1)) await x.o.oku(an(D14, saat));
      expect(x.o.durum()).toMatchObject({ acik_gunler: [], bekleyen_kalem: 0, son_tam_gun: D13 });
      expect(new Set(kimlikler(x.o)).size).toBe(20);
      expect(olaylar(x.o).some(metinsizMi)).toBe(false);
    }));

  test("on günden uzun kesintide sığmayan günler açık görünür, sonraki okumada sürer", () =>
    icinde(async (x) => {
      await baslat(x);
      const bugun = gunSonra(D10, 14);
      for (let i = 1; i <= 14; i++) x.kapi.sayi(gunSonra(D10, i), []);
      const s = await x.o.oku(an(bugun));
      expect(s).toEqual({ istek: 15, yeniOlay: [], acikGunler: [] }); // bugünün işi yoktu: ayrılan pay da geçmişe gitti
      x.kapi.sayi(gunSonra(D10, 34), []);
      for (let i = 15; i < 34; i++) x.kapi.sayi(gunSonra(D10, i), []);
      expect((await x.o.oku(an(gunSonra(D10, 34)))).acikGunler).toEqual([27, 28, 29, 30, 31, 32].map((i) => gunSonra(D10, i)));
      expect((await x.o.oku(an(gunSonra(D10, 34), "13:10"))).acikGunler).toEqual([]);
    }));

  test("eski günler bugünün payını yiyemez", () =>
    icinde(async (x) => {
      await baslat(x);
      const bugun = gunSonra(D10, 20);
      for (let i = 1; i < 20; i++) x.kapi.sayi(gunSonra(D10, i), []);
      x.kapi.sayi(bugun, Array.from({ length: 9 }, (_, i) => teblig(`Bugünkü ${i}`)));
      await x.o.oku(an(bugun));
      expect(x.kapi.istekler.filter((i) => i.startsWith("F ") && !i.includes(bugun))).toHaveLength(ISTEK_AZAMI - BUGUNE_AYRILAN);
      expect(x.kapi.istekler.filter((i) => i.includes(bugun) || i.includes("Bugünkü"))).toHaveLength(BUGUNE_AYRILAN);
    }));

  test("bugünün fihristi yanıtsız kalırsa bugün de açık görünür, gelince düşer", () =>
    icinde(async (x) => {
      await baslat(x);
      x.kapi.sayilar.set(`${D10}/0`, { sebep: "http_503" });
      expect((await x.o.oku(an(D10, "13:10"))).acikGunler).toEqual([D10]);
      expect(x.o.durum().son_okuma).toBe(an(D10).toISOString()); // fihrist gelmeyen okuma başarılı sayılmaz
      x.kapi.sayi(D10, []);
      expect((await x.o.oku(an(D10, "19:10"))).acikGunler).toEqual([]);
    }));
});

describe("yanıtsız günler", () => {
  test("dün yanıt gelene kadar her okumada, eski gün ilk hafta günde bir, sonra haftada bir sorulur", () =>
    icinde(async (x) => {
      await baslat(x);
      x.kapi.sayilar.set(`${D10}/0`, { sebep: "ayristirma_kaymasi" });
      const kacKez: number[] = [];
      for (let i = 1; i <= 29; i++) {
        x.kapi.sayi(gunSonra(D10, i), []);
        x.kapi.istekler.length = 0;
        for (const saat of SAATLER) expect((await x.o.oku(an(gunSonra(D10, i), saat))).acikGunler).toEqual([D10]);
        kacKez.push(x.kapi.istekler.filter((f) => f === `F ${D10}/0`).length);
      }
      expect(kacKez.slice(0, 7)).toEqual([4, 1, 1, 1, 1, 1, 1]);
      expect(kacKez.slice(7).reduce((a, b) => a + b)).toBe(3); // 14., 21. ve 28. gün
    }));

  test("site bütünüyle susmuşken geçmiş gün seyrekleşmez: dönünce bütün eksik günler o gün okunur", () =>
    icinde(async (x) => {
      await baslat(x);
      const gunler = Array.from({ length: 10 }, (_, i) => gunSonra(D10, i + 1));
      for (const g of gunler) x.kapi.sayilar.set(`${g}/0`, { sebep: "zaman_asimi" });
      const D10u = x.kapi.sayilar.get(`${D10}/0`)!;
      x.kapi.sayilar.set(`${D10}/0`, { sebep: "zaman_asimi" });
      for (const g of gunler) await x.o.oku(an(g)); // son gün 07.10'da da susuyor
      expect(x.o.durum().acik_gunler).toHaveLength(11);
      for (const g of gunler) x.kapi.sayi(g, [teblig(g)]);
      x.kapi.sayilar.set(`${D10}/0`, D10u);
      expect((await x.o.oku(an(gunler[9]!, "13:10"))).acikGunler).toEqual([]);
    }));

  test("biriken yanıtsız günler dünün yeniden okunmasını engellemez", () =>
    icinde(async (x) => {
      await baslat(x);
      const bozuk = Array.from({ length: 12 }, (_, i) => gunSonra(D10, i + 1));
      for (const g of bozuk) x.kapi.sayilar.set(`${g}/0`, { sebep: "ayristirma_kaymasi" });
      const dun = gunSonra(D10, 13);
      const bugun = gunSonra(D10, 14);
      x.kapi.sayi(dun, []);
      await x.o.oku(an(dun, "23:10"));
      x.kapi.sayi(dun, [], { mukerrerler: [1] });
      x.kapi.sayi(dun, [KANUN], { mukerrer: 1 });
      x.kapi.sayi(bugun, Array.from({ length: 8 }, (_, i) => teblig(`Bugünkü ${i}`)));
      expect((await x.o.oku(an(bugun))).acikGunler).toEqual(bozuk);
      expect(kimlikler(x.o)).toContain(`rg:${dun}/1/1`);
    }));

  test("tavan yüzünden sorulamayan eski gün aynı gün yeniden sorulur", () =>
    icinde(async (x) => {
      await baslat(x);
      x.kapi.sayi(D12, []);
      x.kapi.sayilar.set(`${D11}/0`, { sebep: "gunluk_tavan" });
      await x.o.oku(an(D12)); // D11 dün: tavan
      x.kapi.sayi(D13, []);
      await x.o.oku(an(D13));
      expect(x.o.durum().acik_gunler).toEqual([D11]);
      x.kapi.sayi(D11, []);
      expect((await x.o.oku(an(D13, "13:10"))).acikGunler).toEqual([]);
    }));

  test("bugünün mükerrer fihristi yanıtsızsa bugün de açık görünür", () =>
    icinde(async (x) => {
      x.kapi.sayilar.set(`${D10}/1`, { sebep: "zaman_asimi" });
      await baslat(x, [], { mukerrerler: [1] });
      expect(x.o.durum().acik_gunler).toEqual([D10]);
      x.kapi.sayi(D10, [], { mukerrer: 1 });
      expect((await x.o.oku(an(D10, "13:10"))).acikGunler).toEqual([]);
    }));
});

describe("404", () => {
  test("gün içinde «henüz çıkmadı»dır; ertesi sabah sayı sürekliyse yayım yoktur", () =>
    icinde(async (x) => {
      await baslat(x);
      expect((await x.o.oku(an(D11))).acikGunler).toEqual([]);
      x.kapi.sayi(D12, [], { sayi: "33.102" });
      expect((await x.o.oku(an(D12))).acikGunler).toEqual([]);
      expect(x.o.durum().son_tam_gun).toBe(D11);
      x.kapi.istekler.length = 0;
      await x.o.oku(an(D12, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D12}/0`]);
    }));

  test("gün içinde sonradan çıkan gazete okunur", () =>
    icinde(async (x) => {
      await baslat(x);
      await x.o.oku(an(D11));
      x.kapi.sayi(D11, [KANUN]);
      await x.o.oku(an(D11, "13:10"));
      expect(kimlikler(x.o)).toEqual([`rg:${D11}/0/1`]);
    }));

  test("art arda iki gün yayım yoksa ikisi de kapanır", () =>
    icinde(async (x) => {
      await baslat(x);
      await x.o.oku(an(D11));
      expect((await x.o.oku(an(D12))).acikGunler).toEqual([D11]); // daha sonraki sayı yok, bakılamadı
      x.kapi.sayi(D13, [], { sayi: "33102" });
      expect((await x.o.oku(an(D13))).acikGunler).toEqual([]);
    }));

  test.each([
    ["sayı atlıyorsa", "33103"],
    ["sayı okunamadıysa", null],
    ["sayı biçimsizse", "33102 (Mükerrer)"],
  ])("%s gün «okunamadı» diye açık kalır, günde bir yeniden sorulur", (_ad, sayi) =>
    icinde(async (x) => {
      await baslat(x);
      await x.o.oku(an(D11));
      x.kapi.sayi(D12, [], { sayi });
      for (const saat of SAATLER) expect((await x.o.oku(an(D12, saat))).acikGunler).toEqual([D11]);
      expect(x.kapi.istekler.filter((i) => i === `F ${D11}/0`)).toHaveLength(2); // 11'inde ve 12'sinde birer kez
      x.kapi.sayi(D11, [KANUN], { sayi: "33102" });
      x.kapi.sayi(D13, [], { sayi: "33104" });
      expect((await x.o.oku(an(D13))).acikGunler).toEqual([]);
      expect(kimlikler(x.o)).toEqual([`rg:${D11}/0/1`]);
    }));

  const kunyeli = (kunye: string): KalemMetni => ({ metin: `${kunye} TEBLİĞ Deneme Bakanlığından:\n${TEBLIG_METNI}`, tam: true });
  /** 10 ve 12 Aralık'ın fihristi numarasızdır, birer metinleri künyelidir; 11 Aralık 404. */
  async function komsular(x: Ortam, once: string, sonra: string, ek: Parameters<SahteKapi["sayi"]>[2] = {}): Promise<string[]> {
    x.kapi.metinler.set(teblig("Önceki"), kunyeli(once));
    x.kapi.metinler.set(teblig("Sonraki"), kunyeli(sonra));
    await baslat(x, [teblig("Önceki")], { sayi: null });
    await x.o.oku(an(D11));
    x.kapi.sayi(D12, [teblig("Sonraki")], ek);
    return (await x.o.oku(an(D12))).acikGunler;
  }
  const ONCE = "10 Aralık 2026 PERŞEMBE Resmî Gazete Sayı : 33101";
  const SONRA = "12 Aralık 2026 CUMARTESİ\nResmî Gazete\nSayı : 33102";

  test("fihrist numara vermiyorsa iki komşunun metin künyesinden okunur, gün kapanır", () =>
    icinde(async (x) => {
      expect(await komsular(x, ONCE, SONRA)).toEqual([]);
      expect(x.o.durum()).toMatchObject({ acik_gunler: [], son_tam_gun: D11 });
    }));

  test.each([
    ["künyesi yoksa", "Deneme"],
    ["numarası atlıyorsa", SONRA.replace("33102", "33103")],
    ["künyesi başka günün ise", SONRA.replace("12 Aralık", "11 Aralık")],
    ["künyesi mükerrerin ise", `${SONRA} (Mükerrer)`],
    ["künyesi ikinci mükerrerin ise", `${SONRA} (2. Mükerrer)`],
    ["numarası künye payının sonunda kesiliyorsa", `${"x".repeat(299 - SONRA.length)} ${SONRA.replace("33102", "331020")}`],
    ["künyesi metnin ilerisinde geçiyorsa", `${"x".repeat(300)} ${SONRA}`],
  ])("sonraki günün %s gün açık kalır", (_ad, sonra) => icinde(async (x) => expect(await komsular(x, ONCE, sonra)).toEqual([D11])));

  test("mükerrer kaleminin künyesi sayılmaz; fihristin verdiği numara künyeden önce gelir", () =>
    icinde(async (x) => {
      x.kapi.sayi(D12, [teblig("Mükerrerdeki")], { mukerrer: 1 });
      x.kapi.metinler.set(teblig("Mükerrerdeki"), kunyeli(SONRA));
      expect(await komsular(x, ONCE, "Deneme", { mukerrerler: [1] })).toEqual([D11]);
      expect(kimlikler(x.o)).toContain(`rg:${D12}/1/1`);
      x.kapi.sayi(D12, [teblig("Sonraki")], { sayi: "33102" });
      x.kapi.sayi(D13, []);
      expect((await x.o.oku(an(D13))).acikGunler).toEqual([]);
    }));

  test("dolu numara künyeyle değişmez", () => icinde(async (x) => expect(await komsular(x, ONCE, SONRA, { sayi: "33109" })).toEqual([D11])));

  test("iki yayımsız günde son okuma ilerler", () =>
    icinde(async (x) => {
      await baslat(x);
      for (const g of [D11, D12])
        for (const saat of SAATLER) {
          await x.o.oku(an(g, saat));
          expect(x.o.durum().son_okuma).toBe(an(g, saat).toISOString());
        }
    }));

  test("her şey 404 olursa son okuma, gelen son fihristten 96 saat sonra durur; fihrist gelince yeniden ilerler", () =>
    icinde(async (x) => {
      await baslat(x);
      x.kapi.sayilar.clear(); // site adresini değiştirmiş gibi
      const gorulen: (string | null)[] = [];
      for (let i = 1; i <= 5; i++) for (const saat of SAATLER) gorulen.push((await x.o.oku(an(gunSonra(D10, i), saat)), x.o.durum().son_okuma));
      expect(new Set(gorulen.slice(12))).toEqual(new Set([an(D13, "23:10").toISOString()])); // son fihrist 10'u 07.10'da geldi
      const bugun = gunSonra(D10, 6);
      x.kapi.sayi(bugun, []);
      await x.o.oku(an(bugun));
      expect(x.o.durum().son_okuma).toBe(an(bugun).toISOString());
      // ertesi gün o fihrist yeniden okunur; daha ertesi gün yalnız 404 gelir: 96 saat yeni fihristten sayılır
      for (const i of [1, 2]) await x.o.oku(an(gunSonra(bugun, i)));
      expect(x.kapi.istekler.at(-1)).not.toBe(`F ${bugun}/0`);
      expect(x.o.durum().son_okuma).toBe(an(gunSonra(bugun, 2)).toISOString());
    }));

  test("hiç fihrist gelmemişken 404 başarılı okuma sayılmaz", () =>
    icinde(async (x) => {
      await x.o.oku(an(D10));
      expect(x.o.durum()).toMatchObject({ son_okuma: null, defter_baslangici: null });
    }));

  test("bir haftadan eski 404 günü haftada bir sorulur ve kapanmaz", () =>
    icinde(async (x) => {
      await baslat(x);
      for (let i = 1; i <= 30; i++) {
        if (i > 1) x.kapi.sayi(gunSonra(D10, i), [], { sayi: String(33_101 + i) });
        await x.o.oku(an(gunSonra(D10, i)));
      }
      expect(x.o.durum().acik_gunler).toEqual([D11]);
      expect(x.kapi.istekler.filter((i) => i === `F ${D11}/0`)).toHaveLength(1 + 7 + 3);
    }));

  test("fihristi 404 veren mükerrer sayı günü kapatmaz", () =>
    icinde(async (x) => {
      await baslat(x, [], { mukerrerler: [1] });
      x.kapi.sayi(D11, []);
      expect((await x.o.oku(an(D11))).acikGunler).toEqual([D10]);
      x.kapi.sayi(D10, [KANUN], { mukerrer: 1 });
      x.kapi.sayi(D12, []);
      expect((await x.o.oku(an(D12))).acikGunler).toEqual([]);
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/1/1`]);
    }));
});

describe("eksik fihrist", () => {
  test("gelen kalemler işlenir, gün kapanmaz; üç gün denenir, sonra açık kalır", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN], { okunamayan_satir: 2 });
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`]);
      for (const g of [D11, D12, D13, D14, gunSonra(D14, 1)]) {
        x.kapi.sayi(g, []);
        for (const saat of SAATLER) expect((await x.o.oku(an(g, saat))).acikGunler).toEqual([D10]);
      }
      expect(x.kapi.istekler.filter((i) => i === `F ${D10}/0`)).toHaveLength(3);
      expect(x.o.durum()).toMatchObject({ acik_gunler: [D10], son_tam_gun: D14 });
      expect(x.o.olaylar({})).toHaveLength(1);
    }));

  test("sonraki gün tam gelirse gün kapanır, eksik kalem de olay olur", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN], { okunamayan_satir: 1 });
      x.kapi.sayi(D11, []);
      await x.o.oku(an(D11));
      x.kapi.sayi(D10, [KANUN, teblig("Eksik Kalan")]);
      x.kapi.sayi(D12, []);
      expect((await x.o.oku(an(D12))).acikGunler).toEqual([]);
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/2`]);
    }));

  test("eksik gelen mükerrer fihristi de günü açık tutar", () =>
    icinde(async (x) => {
      await baslat(x, [], { mukerrerler: [1] });
      x.kapi.sayi(D10, [KANUN], { mukerrer: 1, okunamayan_satir: 1 });
      x.kapi.sayi(D11, []);
      expect((await x.o.oku(an(D11))).acikGunler).toEqual([D10]);
    }));
});

describe("kalemler", () => {
  test("aynı gün ikinci okuma yalnız yeni kalemi işler", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN, ATAMA]);
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`]); // atama olay değildir
      expect(x.o.durum().bekleyen_kalem).toBe(0);
      x.kapi.sayi(D10, [KANUN, ATAMA, teblig("Yeni")]);
      const s = await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`, `K ${teblig("Yeni")}`]);
      expect(s.yeniOlay).toEqual([2]);
      expect(x.o.olaylar({ sonra: 1 }).map((y) => y.olay.id)).toEqual([`rg:${D10}/0/3`]);
    }));

  test("geç çıkan mükerrer ayrı kimlikle olay olur; aynı kanun ikisinde de değişirse iki olaydır", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      x.kapi.sayi(D10, [KANUN], { mukerrerler: [1] });
      x.kapi.sayi(D10, [KANUN], { mukerrer: 1 });
      x.kapi.sayi(D11, []);
      await x.o.oku(an(D11));
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/1/1`]);
      expect(olaylar(x.o)[1]).toMatchObject({ rg: { mukerrer: 1, sira: 1 }, etkilenenler: [{ adres: "tr://kanun/5346", maddeler: ["6"] }] });
      expect(x.o.durum().acik_gunler).toEqual([]);
    }));

  test("bugünün okunmuş mükerrerine sonraki okumada, işler bitince yeniden bakılır", () =>
    icinde(async (x) => {
      x.kapi.sayi(D10, [KANUN], { mukerrer: 1 });
      await baslat(x, [], { mukerrerler: [1] });
      x.kapi.sayi(D10, [KANUN, teblig("Eklenen")], { mukerrer: 1 });
      x.kapi.sayi(D10, [teblig("Asıldaki")], { mukerrerler: [1] });
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`, `K ${teblig("Asıldaki")}`, `F ${D10}/1`, `K ${teblig("Eklenen")}`]);
    }));

  test("okuma başına 15 istekte durur, kalan sonraki okumada sürer", () =>
    icinde(async (x) => {
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, Array.from({ length: 20 }, (_, i) => teblig(`Kalem ${i}`)));
      const s = await x.o.oku(an(D10));
      expect(s.istek).toBe(15);
      expect(x.kapi.istekler).toHaveLength(15);
      expect(x.o.durum().bekleyen_kalem).toBe(7);
      expect(x.o.olaylar({})).toHaveLength(13); // sırası gelmeyen metinsiz olay olmaz
      await x.o.oku(an(D10, "13:10"));
      expect(x.o.durum().bekleyen_kalem).toBe(0);
      expect(new Set(kimlikler(x.o)).size).toBe(20);
      expect(x.o.olaylar({})).toHaveLength(20);
    }));

  test("metni alınamayan kalem hemen metinsiz olay olur; metin gelince aynı kimlikle yeni satır yazılır", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(KANUN, { sebep: "zaman_asimi" });
      await baslat(x, [KANUN]);
      expect(x.o.olaylar({})).toMatchObject([{ sira: 1, olay: { id: `rg:${D10}/0/1`, degistiren: { no: "7599" }, bilinmeyenler: expect.arrayContaining(["metin", "yururluk"]) } }]);
      expect(x.o.durum().bekleyen_kalem).toBe(1);
      await x.o.oku(an(D10, "13:10")); // yine alınamadı: ikinci metinsiz satır yazılmaz
      expect(x.o.olaylar({})).toHaveLength(1);
      x.kapi.metinler.delete(KANUN);
      expect((await x.o.oku(an(D10, "19:10"))).yeniOlay).toEqual([2]);
      expect(x.o.olaylar({ sonra: 1 })).toMatchObject([{ sira: 2, olay: { id: `rg:${D10}/0/1`, bilinmeyenler: [], yururluk: { gun: D10 } } }]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
    }));

  test("okunamayan metin üç gün denenir, sonra okunamadı listesine geçer", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(KANUN, { sebep: "http_500" });
      await baslat(x, [KANUN]);
      for (const g of [D11, D12, D13, D14]) x.kapi.sayi(g, []);
      for (const g of [D11, D12]) for (const saat of SAATLER) await x.o.oku(an(g, saat));
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 1, okunamayan: 0 });
      x.kapi.istekler.length = 0;
      await x.o.oku(an(D13));
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
      await x.o.oku(an(D14));
      expect(x.kapi.istekler).not.toContain(`K ${KANUN}`);
      expect(x.o.olaylar({})).toHaveLength(1);
    }));

  test("gövdesi resim olan kalem yeniden denenmez, okunamadı sayılır", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(KANUN, { metin: null, tam: true });
      await baslat(x, [KANUN]);
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`]);
      expect(olaylar(x.o).map(metinsizMi)).toEqual([true]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
    }));

  test("kesik metin okunur, olay eksik olduğunu söyler", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(KANUN, { metin: KANUN_METNI, tam: false });
      await baslat(x, [KANUN]);
      expect(olaylar(x.o)).toMatchObject([{ etkilenenler: [{ maddeler: ["6"] }], bilinmeyenler: ["metin"] }]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
    }));

  test("olay olmayan karar okundu sayılır, yeniden okunmaz", () =>
    icinde(async (x) => {
      const karar = "Anayasa Mahkemesinin 1/12/2026 Tarihli ve E: 2026/10, K: 2026/20 Sayılı Kararı";
      x.kapi.metinler.set(karar, { metin: "HÜKÜM\n5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE karar verildi.", tam: true });
      await baslat(x, [karar]);
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`]);
      expect(x.o.olaylar({})).toEqual([]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
    }));
});

describe("sıra kayması", () => {
  const bas = (x: Ortam) => olaylar(x.o).map((e) => [e.id, e.rg.baslik]);
  const [A, B, Y] = [teblig("Birinci"), teblig("İkinci"), teblig("Araya Giren")];

  test("araya giren kalem atlanmaz: kapılmış sıraya 1000 eklenir, kayanlar yeniden haber olmaz", () =>
    icinde(async (x) => {
      await baslat(x, [A, B]);
      x.kapi.sayi(D10, [Y, A, B]);
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`, `K ${Y}`]);
      expect(bas(x)).toEqual([[`rg:${D10}/0/1`, A], [`rg:${D10}/0/2`, B], [`rg:${D10}/0/1001`, Y]]);
      expect(olaylar(x.o)[2]!.rg).toMatchObject({ sira: 1001, resmi_link: "https://ornek.invalid/20261210-1.htm" });
      const Z = teblig("Bir Daha");
      x.kapi.sayi(D10, [Z, Y, A, B]);
      await x.o.oku(an(D10, "19:10"));
      expect(bas(x)[3]).toEqual([`rg:${D10}/0/2001`, Z]);
      await x.o.oku(an(D10, "23:10"));
      expect(x.o.olaylar({})).toHaveLength(4);
    }));

  describe("aynı başlıklı kalemler", () => {
    const [AYNI, ARA] = [teblig("Aynı"), teblig("Araya Giren")];
    const kere = (x: Ortam, belge: string) => x.kapi.okunan.filter((b) => b === belge).length;
    const metinliler = (x: Ortam) => olaylar(x.o).filter((e) => !metinsizMi(e)).map((e) => e.id);
    /** Adresteki belgeleri ve fihristi birlikte değiştirir; belgenin adı «Aynı» ile başlıyorsa başlığı AYNI'dır. */
    const yayimla = (x: Ortam, belgeler: string[], ek: Parameters<SahteKapi["sayi"]>[2] = {}) => {
      x.kapi.belgeler = belgeler;
      x.kapi.sayi(D10, belgeler.map((b) => (b.startsWith("Aynı") ? AYNI : b.startsWith("ARA") ? ARA : teblig(b))), ek);
    };

    test("biri okunmuş, öbürü beklerken araya kalem girerse ikincisi okunur, birincisi yeniden okunmaz", () =>
      icinde(async (x) => {
        x.kapi.sayi(D9, []);
        const ilk = [...Array.from({ length: 12 }, (_, i) => `K${i}`), "Aynı 1", "Aynı 2"];
        yayimla(x, ilk);
        await x.o.oku(an(D10));
        expect([kere(x, "Aynı 1"), kere(x, "Aynı 2")]).toEqual([1, 0]); // 15 istek doldu
        yayimla(x, ["ARA", ...ilk]);
        await x.o.oku(an(D10, "13:10"));
        expect([kere(x, "Aynı 1"), kere(x, "Aynı 2"), kere(x, "ARA")]).toEqual([1, 1, 1]);
        expect(metinliler(x)).toHaveLength(15);
        expect(x.o.durum().bekleyen_kalem).toBe(0);
      }));

    test.each([
      ["önüne", ["Aynı 3", "Aynı 1", "Aynı 2"]],
      ["arasına", ["Aynı 1", "Aynı 3", "Aynı 2"]],
      ["sonuna", ["Aynı 1", "Aynı 2", "Aynı 3"]],
    ])("aynı başlıklı üçüncü kalem %s girerse o da okunur; metni aynı olan yeniden haber olmaz", (_ad, sonra) =>
      icinde(async (x) => {
        x.kapi.belgeler = ["Aynı 1", "Aynı 2"];
        await baslat(x, [AYNI, AYNI]);
        yayimla(x, sonra);
        await x.o.oku(an(D10, "13:10"));
        expect(kere(x, "Aynı 3")).toBe(1);
        expect(metinliler(x)).toHaveLength(3);
        expect(olaylar(x.o)).toHaveLength(3);
        const once = x.kapi.okunan.length;
        await x.o.oku(an(D10, "19:10"));
        expect(x.kapi.okunan).toHaveLength(once); // küme oturdu, yeniden okunmaz
      }));

    test("biri okunmuş, öbürü beklerken üçüncüsü girerse hiçbiri kaybolmaz", () =>
      icinde(async (x) => {
        x.kapi.sayi(D9, []);
        const ilk = [...Array.from({ length: 12 }, (_, i) => `K${i}`), "Aynı 1", "Aynı 2"];
        yayimla(x, ilk);
        await x.o.oku(an(D10));
        yayimla(x, [...ilk.slice(0, 12), "Aynı 3", "Aynı 1", "Aynı 2"]);
        for (const saat of ["13:10", "19:10"]) await x.o.oku(an(D10, saat));
        expect([kere(x, "Aynı 2"), kere(x, "Aynı 3")]).toEqual([1, 1]);
        expect(metinliler(x)).toHaveLength(15);
        expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
      }));

    test("eksik fihristte kaybolan, sonra dönen kalem yeniden haber olmaz", () =>
      icinde(async (x) => {
        x.kapi.belgeler = ["Aynı 1", "Aynı 2"];
        await baslat(x, [AYNI, AYNI]);
        yayimla(x, ["Aynı 2"], { okunamayan_satir: 1 });
        await x.o.oku(an(D10, "13:10"));
        yayimla(x, ["Aynı 1", "Aynı 2"]);
        for (const saat of SAATLER.slice(2)) await x.o.oku(an(D10, saat));
        expect(olaylar(x.o)).toHaveLength(2);
        expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
      }));

    test("okunamamış kalemin adresine aynı başlıklı yeni belge gelirse o da okunur", () =>
      icinde(async (x) => {
        x.kapi.metinler.set(AYNI, { metin: null, tam: true });
        await baslat(x, [AYNI]);
        x.kapi.metinler.clear();
        x.kapi.sayi(D10, [AYNI, AYNI]);
        x.kapi.kalem = async (k) => ({ tamam: true, veri: { metin: k.sira === 1 ? TEBLIG_METNI : null, tam: true } }); // resim ikinci sıraya kaydı
        await x.o.oku(an(D10, "13:10"));
        expect(metinliler(x)).toEqual([`rg:${D10}/0/1`]);
        expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
      }));

    test("eksik fihristte görünmeyen okunmuş kalem dönünce ikinci kez haber olmaz; değişmeyen eksik fihrist yeniden okutmaz", () =>
      icinde(async (x) => {
        await baslat(x, [A, B]);
        x.kapi.sayi(D10, [A], { okunamayan_satir: 1 });
        await x.o.oku(an(D10, "13:10"));
        x.kapi.sayi(D10, [A, B]);
        for (const saat of ["19:10", "23:10"]) await x.o.oku(an(D10, saat));
        expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/2`]);
        expect(x.o.durum().bekleyen_kalem).toBe(0);
        x.kapi.sayi(D10, [A, B], { okunamayan_satir: 1 });
        await x.o.oku(an(D10, "23:20"));
        x.kapi.istekler.length = 0;
        await x.o.oku(an(D10, "23:30"));
        expect(x.kapi.istekler).toEqual([`F ${D10}/0`]);
      }));

    test("resim gövdeli kalem küme değişince yeniden denenir ama yeniden haber olmaz", () =>
      icinde(async (x) => {
        x.kapi.metinler.set(AYNI, { metin: null, tam: true });
        await baslat(x, [AYNI]);
        x.kapi.sayi(D10, [AYNI, AYNI]);
        await x.o.oku(an(D10, "13:10"));
        expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/2`]);
        expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 2 });
      }));
  });

  test("asıl sayının sayfasında geçen mükerrer kalemi, mükerrerin kendi fihristiyle çakışmaz", () =>
    icinde(async (x) => {
      const asilda = (x.kapi.sayi(D10, [A, A, B], { mukerrer: 1 }), x.kapi.sayilar.get(`${D10}/1`) as Fihrist);
      x.kapi.sayi(D9, []);
      x.kapi.sayilar.set(`${D10}/0`, { kalemler: [asilda.kalemler[0]!], mukerrerler: [1], sayi: null });
      for (const saat of SAATLER) await x.o.oku(an(D10, saat));
      expect(kimlikler(x.o).sort()).toEqual([1, 2, 3].map((n) => `rg:${D10}/1/${n}`));
      expect(x.kapi.istekler.filter((i) => i.startsWith("K "))).toHaveLength(3); // asıl sayfanın tek A'sı ikinci A'yı düşürmez, yeniden de okutmaz
    }));

  test("başlığı düzeltilen kalem bir kez daha okunur, ikinci kez haber olmaz", () =>
    icinde(async (x) => {
      x.kapi.belgeler = ["Taşıma", "Öbür"];
      await baslat(x, [teblig("Sentetk Taşıma"), B]);
      x.kapi.sayi(D10, [teblig("Sentetik Taşıma"), B]);
      for (const saat of SAATLER.slice(1)) await x.o.oku(an(D10, saat));
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/2`]);
      expect(x.kapi.okunan).toEqual(["Taşıma", "Öbür", "Taşıma"]);
    }));

  test("aynı başlıklı iki kalem ayrı kalemdir; başlığın yalnız boşluğu ve harf boyu değişirse aynıdır", () =>
    icinde(async (x) => {
      await baslat(x, [A]);
      x.kapi.belgeler = ["Yeni Belge"]; // ilk sıradaki belge değişti, ikincisi eskisi
      x.kapi.sayi(D10, [`${A.replace("Birinci", "BİRİNCİ")}  `, A]);
      await x.o.oku(an(D10, "13:10"));
      expect(kimlikler(x.o)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/1001`]);
    }));

  test("bekleyen kalemin metni yeni adresinden istenir", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(A, { sebep: "zaman_asimi" });
      await baslat(x, [A]);
      x.kapi.metinler.delete(A);
      x.kapi.sayi(D10, [Y, A]);
      const istenen: string[] = [];
      const asil = x.kapi.kalem.bind(x.kapi);
      x.kapi.kalem = (k) => (istenen.push(k.resmi_link.slice(-5)), asil(k));
      await x.o.oku(an(D10, "13:10"));
      expect(istenen).toEqual(["1.htm", "2.htm"]);
      expect(olaylar(x.o).filter((e) => e.id === `rg:${D10}/0/1`).map((e) => [e.rg.baslik, metinsizMi(e)])).toEqual([[A, true], [A, false]]);
    }));

  test("fihristten kalkan bekleyen kaleme, yerine gelen belgenin metni yazılmaz", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(A, { sebep: "zaman_asimi" });
      await baslat(x, [A]);
      x.kapi.metinler.delete(A);
      x.kapi.sayi(D10, [Y]);
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`, `K ${Y}`]);
      expect(olaylar(x.o).map((e) => [e.id, metinsizMi(e)])).toEqual([[`rg:${D10}/0/1`, true], [`rg:${D10}/0/1001`, false]]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
    }));
});

describe("fihrist değişirken hiçbir kalem kaybolmaz", () => {
  const AYNI = teblig("Aynı");
  /** Adresi ve metni olan belge. Metin değişiklik cümlesi taşır: olaydan hangi belgenin okunduğu anlaşılır. */
  type Belge = { ad: string; baslik: string; adres: number };
  const ADLAR = ["Ada", "Boğaz", "Cadde", "Dere", "Ekin", "Fidan", "Geyik", "Harman", "Irmak", "Kaya", "Liman", "Meşe", "Nehir", "Orman", "Pınar"];
  const belgeMetni = (ad: string) => `MADDE 1 – 1/1/2020 tarihli ve 31000 sayılı Resmî Gazete’de yayımlanan ${ad} Yönetmeliğinin 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 5 – ${ad} yeni.”`;
  /** 10 Aralık'ın asıl sayısını `belgeler`den kurar; `gizli` belgenin satırı okunamaz. `susan` doğruysa metin zaman aşımına uğrar. */
  function site({ kapi }: Ortam) {
    const s = { belgeler: [] as Belge[], gizli: null as string | null, susan: (_ad: string): boolean => false, yayimla: () => {}, okunan: [] as string[] };
    s.yayimla = () => {
      const kalemler = s.belgeler.filter((b) => b.ad !== s.gizli).map((b): GazeteKalemi => ({ gun: D10, mukerrer: null, sira: b.adres, baslik: b.baslik, resmi_link: `https://ornek.invalid/${b.ad}.htm`, kaynak_kalemi: null }));
      kapi.sayilar.set(`${D10}/0`, { kalemler: kalemler.sort((a, b) => a.sira - b.sira), mukerrerler: [], sayi: null, okunamayan_satir: s.gizli === null ? 0 : 1 });
    };
    kapi.kalem = async (k) => {
      const b = s.belgeler.find((x) => x.adres === k.sira);
      if (b === undefined) return { tamam: false, sebep: "bulunamadi" };
      if (s.susan(b.ad)) return { tamam: false, sebep: "zaman_asimi" };
      s.okunan.push(b.ad);
      return { tamam: true, veri: { metin: belgeMetni(b.ad), tam: true } };
    };
    return s;
  }
  const metinliAdlar = (o: Okuma) => o.olaylar({ azami: 5_000 }).filter((x) => !metinsizMi(x.olay)).map((x) => ADLAR.find((ad) => JSON.stringify(x.olay.etkilenenler).includes(`${ad} `)) ?? "?");

  test("bekleyen aynı başlıklıdan biri kalkıp sonraki okumada başkası gelirse yeni gelen okunur", () =>
    icinde(async (x) => {
      const s = site(x);
      const adim = async (saat: string, belgeler: Belge[]) => ((s.belgeler = belgeler), s.yayimla(), await x.o.oku(an(D10, saat)));
      x.kapi.sayi(D9, []);
      const [B1, B2, B3] = [1, 2, 3].map((adres): Belge => ({ ad: ADLAR[adres - 1]!, baslik: AYNI, adres }));
      s.susan = () => true;
      await adim("07:10", [B1!, B2!]);
      s.susan = () => false;
      await adim("13:10", [B2!]);
      await adim("19:10", [B2!, B3!]);
      expect(metinliAdlar(x.o).sort()).toEqual(["Boğaz", "Cadde"]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 }); // kalkan ilk belge hiç okunmadı: «okundu» görünmez
    }));

  test("tek başlıklı kalemin yerine, satırı okunamaz olurken aynı başlıklı başkası gelirse o da okunur", () =>
    icinde(async (x) => {
      const s = site(x);
      x.kapi.sayi(D9, []);
      s.belgeler = [{ ad: "Ada", baslik: AYNI, adres: 1 }];
      s.yayimla();
      await x.o.oku(an(D10));
      s.belgeler = [{ ad: "Boğaz", baslik: AYNI, adres: 1 }, { ad: "Ada", baslik: AYNI, adres: 2 }];
      s.gizli = "Ada"; // satırı bir daha okunamaz
      s.yayimla();
      for (const saat of ["13:10", "19:10"]) await x.o.oku(an(D10, saat));
      for (const g of [D11, D12, D13, D14]) {
        x.kapi.sayi(g, []);
        await x.o.oku(an(g));
      }
      expect(metinliAdlar(x.o)).toEqual(["Ada", "Boğaz"]);
    }));

  test("eksik fihristte satırı okunamayan kalemin yerine gelen aynı başlıklı kalem okunur", () =>
    icinde(async (x) => {
      const s = site(x);
      x.kapi.sayi(D9, []);
      s.belgeler = [1, 2].map((adres) => ({ ad: ADLAR[adres - 1]!, baslik: AYNI, adres }));
      s.yayimla();
      await x.o.oku(an(D10));
      s.belgeler.push({ ad: "Cadde", baslik: AYNI, adres: 3 });
      s.gizli = "Boğaz";
      s.yayimla();
      await x.o.oku(an(D10, "13:10"));
      expect(metinliAdlar(x.o)).toEqual(["Ada", "Boğaz", "Cadde"]);
    }));

  test.each<[string, string, string[]]>([
    ["başlığı düzeltilen", "Düzeltilmiş", ["1"]],
    ["kümesi büyüyen", "Aynı", ["1", "2", "2"]],
  ])("%s kalemin yeniden okunması zaman aşımına uğrarsa eski kalem ikinci kez haber olmaz", (_ad, yeniAd, beklenen) =>
    icinde(async (x) => {
      const s = site(x);
      x.kapi.sayi(D9, []);
      s.belgeler = [{ ad: "Ada", baslik: AYNI, adres: 1 }];
      s.yayimla();
      await x.o.oku(an(D10));
      s.belgeler[0]!.baslik = teblig(yeniAd);
      if (yeniAd === "Aynı") s.belgeler.push({ ad: "Boğaz", baslik: AYNI, adres: 2 });
      s.yayimla();
      s.susan = () => true;
      await x.o.oku(an(D10, "13:10"));
      s.susan = () => false;
      await x.o.oku(an(D10, "19:10"));
      expect(kimlikler(x.o)).toEqual(beklenen.map((n) => `rg:${D10}/0/${n}`)); // yeni gelenin haberi beklemez: metinsiz, sonra metinli
    }));

  test.each(["eksik", "bulunamadi", "zaman_asimi"])("geçmiş günün fihristi o gün %s kaldıysa kalemi bayat adresten istenmez", (hal) =>
    icinde(async (x) => {
      const s = site(x);
      const fihristi = `${D10}/0`;
      x.kapi.sayi(D9, []);
      for (const g of [D11, D12, D13]) x.kapi.sayi(g, []);
      const ada: Belge = { ad: "Ada", baslik: teblig("Bir"), adres: 1 };
      const bogaz: Belge = { ad: "Boğaz", baslik: teblig("İki"), adres: 2 };
      s.belgeler = [ada, bogaz];
      s.susan = () => true;
      s.yayimla();
      await x.o.oku(an(D10));
      if (hal === "eksik") {
        const f = x.kapi.sayilar.get(fihristi) as Fihrist;
        x.kapi.sayilar.set(fihristi, { ...f, okunamayan_satir: 1 });
      } else x.kapi.sayilar.set(fihristi, { sebep: hal });
      await x.o.oku(an(D12)); // o günün fihristi bugün bir daha sorulmaz
      s.susan = () => false;
      s.belgeler = [{ ad: "Dere", baslik: teblig("Üç"), adres: 1 }, { ...ada, adres: 2 }, { ...bogaz, adres: 3 }];
      await x.o.oku(an(D12, "13:10"));
      expect(metinliAdlar(x.o)).toEqual([]);
      s.yayimla();
      await x.o.oku(an(D13));
      const basliklar = olaylar(x.o).filter((e) => !metinsizMi(e)).map((e, i) => [metinliAdlar(x.o)[i], e.rg.baslik]);
      expect(basliklar.sort()).toEqual([["Ada", teblig("Bir")], ["Boğaz", teblig("İki")], ["Dere", teblig("Üç")]]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, acik_gunler: [] });
    }));

  test("kendi fihristi hiç gelmeyen mükerrerin asıl sayfada geçen kalemi ertesi gün okunur", () =>
    icinde(async (x) => {
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, [AYNI], { mukerrer: 1 });
      const { kalemler } = x.kapi.sayilar.get(`${D10}/1`) as Fihrist;
      x.kapi.sayilar.delete(`${D10}/1`);
      x.kapi.sayilar.set(`${D10}/0`, { kalemler, mukerrerler: [1], sayi: null });
      await x.o.oku(an(D10));
      x.kapi.sayi(D11, []);
      await x.o.oku(an(D11));
      expect(olaylar(x.o).map((e) => [e.id, metinsizMi(e)])).toEqual([[`rg:${D10}/1/1`, false]]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, acik_gunler: [D10] });
    }));

  describe("kendi fihristi gelmeyen mükerrerin asıl sayfada geçen kalemi aynı gün okunur", () => {
    /** Asıl sayfa mükerrerin belgelerini de listeler; metin adresten gelir. */
    const kurulu = (x: Ortam, kendi: Yanit<Fihrist>) => {
      const s = { belgeler: [] as Belge[], susan: false, istenen: [] as string[], yayimla: () => {}, fihrist: (): Fihrist => ({ kalemler: s.belgeler.map((b): GazeteKalemi => ({ gun: D10, mukerrer: 1, sira: b.adres, baslik: b.baslik, resmi_link: `https://ornek.invalid/${b.ad}.htm`, kaynak_kalemi: null })), mukerrerler: [], sayi: null }) };
      s.yayimla = () => void x.kapi.sayilar.set(`${D10}/0`, { ...s.fihrist(), mukerrerler: [1] });
      x.kapi.sayi(D9, []);
      x.kapi.sayilar.set(`${D10}/1`, kendi);
      x.kapi.kalem = async (k) => {
        const ad = s.belgeler.find((b) => b.adres === k.sira)!.ad;
        s.istenen.push(ad);
        return s.susan ? { tamam: false, sebep: "zaman_asimi" } : { tamam: true, veri: { metin: belgeMetni(ad), tam: true } };
      };
      return s;
    };
    const ADA: Belge = { ad: "Ada", baslik: teblig("Bir"), adres: 1 };

    test.each(["bulunamadi", "zaman_asimi"])("%s: haber bir kez çıkar, fihristi sonra gelse de yinelenmez", (sebep) =>
      icinde(async (x) => {
        const s = kurulu(x, { sebep });
        s.belgeler = [ADA, { ad: "Boğaz", baslik: teblig("İki"), adres: 2 }];
        s.yayimla();
        await x.o.oku(an(D10));
        expect(metinliAdlar(x.o)).toEqual(["Ada", "Boğaz"]);
        await x.o.oku(an(D10, "13:10"));
        expect(s.istenen).toEqual(["Ada", "Boğaz"]);
        x.kapi.sayilar.set(`${D10}/1`, s.fihrist());
        await x.o.oku(an(D10, "19:10"));
        x.kapi.sayi(D11, []);
        await x.o.oku(an(D11));
        expect(s.istenen).toEqual(["Ada", "Boğaz"]); // başlığı, adresi ve sayısı aynı: okunmuş kalem yeniden istenmez
        expect(olaylar(x.o).map((e) => [e.id, metinsizMi(e)])).toEqual([1, 2].map((n) => [`rg:${D10}/1/${n}`, false]));
        expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0, acik_gunler: [] });
      }));

    test("fihristi sonra başka adresle ya da eksik gelirse okunmuş kalem yeniden okunur", async () => {
      for (const degis of [(s: ReturnType<typeof kurulu>) => void (s.belgeler = [{ ad: "Boğaz", baslik: ADA.baslik, adres: 1 }, { ...ADA, adres: 2 }]), (_s: ReturnType<typeof kurulu>, f: Fihrist) => void (f.okunamayan_satir = 1)])
        await icinde(async (x) => {
          const s = kurulu(x, { sebep: "bulunamadi" });
          s.belgeler = [ADA];
          s.yayimla();
          await x.o.oku(an(D10));
          const f0 = s.fihrist();
          degis(s, f0);
          x.kapi.sayilar.set(`${D10}/1`, { ...f0, kalemler: s.fihrist().kalemler });
          s.istenen.length = 0;
          await x.o.oku(an(D10, "13:10"));
          expect(s.istenen.sort()).toEqual(s.belgeler.map((b) => b.ad).sort());
        });
    });

    describe("asıl sayfada başlığı iki yerde geçen kalemin adresi bilinmez", () => {
      const AYNISI = teblig("Aynı");
      /** Ada okunamadan yeri kayar; yerine Dere gelir, aynı başlıklı Boğaz eklenir. */
      const kaymis = async (x: Ortam) => {
        const s = kurulu(x, { sebep: "bulunamadi" });
        s.belgeler = [{ ad: "Ada", baslik: AYNISI, adres: 1 }];
        s.susan = true;
        s.yayimla();
        await x.o.oku(an(D10));
        s.susan = false;
        s.belgeler = [{ ad: "Dere", baslik: teblig("Yeni"), adres: 1 }, { ad: "Ada", baslik: AYNISI, adres: 2 }, { ad: "Boğaz", baslik: AYNISI, adres: 3 }];
        s.yayimla();
        await x.o.oku(an(D10, "13:10"));
        return s;
      };
      const metinliler = (x: Ortam) => olaylar(x.o).filter((e) => !metinsizMi(e)).map((e, i) => [e.rg.baslik, metinliAdlar(x.o)[i]]);
      const gunuOku = async (x: Ortam, gun: string) => {
        x.kapi.sayi(gun, []);
        for (const saat of SAATLER) await x.o.oku(an(gun, saat));
      };

      test("geçmiş günde de eski adresten istenmez; üç gün sonunda okunamadı olur", () =>
        icinde(async (x) => {
          const s = await kaymis(x);
          // 10 Aralık'ta metni alınamadı: ilk gün odur.
          for (const gun of [D11, D12]) {
            await gunuOku(x, gun);
            expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 1, okunamayan: 0 });
          }
          await gunuOku(x, D13);
          expect(s.istenen).toEqual(["Ada", "Dere"]);
          expect(metinliler(x)).toEqual([[teblig("Yeni"), "Dere"]]);
          // Ada'nın haberi metinsiz ve tektir; fihristi gelmeyen gün açık kalır, Boğaz'ı o söyler.
          expect(olaylar(x.o).filter(metinsizMi).map((e) => [e.id, e.rg.baslik])).toEqual([[`rg:${D10}/1/1`, AYNISI]]);
          expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1, acik_gunler: [D10] });
        }));

      test.each([[D12, "beklerken"], [gunSonra(D14, 1), "okunamadı sayıldıktan sonra"]])("fihristi %s günü, %s gelirse ikisi de kendi metniyle okunur", (gelis) =>
        icinde(async (x) => {
          const s = await kaymis(x);
          for (let gun = D11; gun < gelis; gun = gunSonra(gun, 1)) await gunuOku(x, gun);
          x.kapi.sayilar.set(`${D10}/1`, s.fihrist());
          await gunuOku(x, gelis);
          expect(metinliler(x).sort()).toEqual([[AYNISI, "Ada"], [AYNISI, "Boğaz"], [teblig("Yeni"), "Dere"]]);
          expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0, acik_gunler: [] });
        }));

      test("sitenin hiç yanıt vermediği gün sayılmaz", () =>
        icinde(async (x) => {
          await kaymis(x);
          await gunuOku(x, D11);
          const sayilar = new Map(x.kapi.sayilar);
          for (const anahtar of [`${D10}/0`, `${D10}/1`, `${D11}/0`, `${D12}/0`]) x.kapi.sayilar.set(anahtar, { sebep: "zaman_asimi" });
          for (const saat of SAATLER) await x.o.oku(an(D12, saat));
          x.kapi.sayilar = sayilar;
          await gunuOku(x, D13);
          expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 1, okunamayan: 0 });
          await gunuOku(x, D14);
          expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
        }));

      test("ertesi gün yeri yine kayarsa yeni adresinden istenir; bekleyen kalmayınca asıl sayfa bir daha sorulmaz", () =>
        icinde(async (x) => {
          const s = kurulu(x, { sebep: "bulunamadi" });
          s.belgeler = [ADA];
          s.susan = true;
          s.yayimla();
          await x.o.oku(an(D10));
          x.kapi.sayi(D11, []);
          await x.o.oku(an(D11));
          s.susan = false;
          s.belgeler = [{ ad: "Boğaz", baslik: teblig("İki"), adres: 1 }, { ...ADA, adres: 2 }];
          s.yayimla();
          await x.o.oku(an(D11, "13:10"));
          expect(metinliler(x).sort()).toEqual([[teblig("Bir"), "Ada"], [teblig("İki"), "Boğaz"]]);
          x.kapi.istekler.length = 0;
          for (const saat of ["19:10", "23:10"]) await x.o.oku(an(D11, saat));
          expect(x.kapi.istekler.filter((i) => i.startsWith(`F ${D10}/0`))).toEqual([]);
        }));

      test("adresi asıl sayfada görülen kalem her gün istenir, üç gün sonunda okunamadı olur", () =>
        icinde(async (x) => {
          const s = kurulu(x, { sebep: "bulunamadi" });
          s.belgeler = [ADA];
          s.susan = true;
          s.yayimla();
          for (const saat of SAATLER) await x.o.oku(an(D10, saat));
          for (const gun of [D11, D12]) {
            s.istenen.length = 0;
            await gunuOku(x, gun);
            expect(s.istenen.length, gun).toBeGreaterThan(0);
          }
          await gunuOku(x, D13);
          expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
        }));
    });

    test("asıl sayfada yeri kayan kalem yeni adresinden istenir; asıl sayfa gelmezse istenmez", () =>
      icinde(async (x) => {
        const s = kurulu(x, { sebep: "bulunamadi" });
        s.belgeler = [ADA];
        s.susan = true;
        s.yayimla();
        await x.o.oku(an(D10));
        s.susan = false;
        s.belgeler = [{ ad: "Boğaz", baslik: teblig("İki"), adres: 1 }, { ...ADA, adres: 2 }];
        x.kapi.sayilar.set(`${D10}/0`, { sebep: "zaman_asimi" });
        s.istenen.length = 0;
        await x.o.oku(an(D10, "13:10"));
        expect(s.istenen).toEqual([]);
        s.yayimla();
        await x.o.oku(an(D10, "19:10"));
        const metinliler = olaylar(x.o).filter((e) => !metinsizMi(e)).map((e, i) => [metinliAdlar(x.o)[i], e.rg.baslik]);
        expect(metinliler.sort()).toEqual([["Ada", teblig("Bir")], ["Boğaz", teblig("İki")]]);
      }));
  });

  test("öne giren yeni kalem alınamazsa haberi, eskisi tanınınca aynı okumada çıkar", () =>
    icinde(async (x) => {
      const s = site(x);
      x.kapi.sayi(D9, []);
      s.belgeler = [{ ad: "Ada", baslik: AYNI, adres: 1 }, { ad: "Cadde", baslik: teblig("Başka"), adres: 2 }];
      s.yayimla();
      await x.o.oku(an(D10));
      s.belgeler = [{ ad: "Boğaz", baslik: AYNI, adres: 1 }, { ad: "Ada", baslik: AYNI, adres: 2 }, { ad: "Cadde", baslik: teblig("Başka"), adres: 3 }];
      s.yayimla();
      s.susan = (ad) => ad === "Boğaz";
      await x.o.oku(an(D10, "13:10"));
      expect(olaylar(x.o).map((e) => [e.id, metinsizMi(e)])).toEqual([[`rg:${D10}/0/1`, false], [`rg:${D10}/0/2`, false], [`rg:${D10}/0/1001`, true]]);
    }));

  test("bekletilen metinsiz haber, kalem kesin okunamadı olunca çıkar", () =>
    icinde(async (x) => {
      const s = site(x);
      x.kapi.sayi(D9, []);
      s.belgeler = [{ ad: "Ada", baslik: AYNI, adres: 1 }];
      s.yayimla();
      await x.o.oku(an(D10));
      s.belgeler[0]!.baslik = teblig("Düzeltilmiş");
      s.yayimla();
      s.susan = () => true;
      await x.o.oku(an(D10, "13:10"));
      for (const g of [D11, D12, D13]) {
        expect(x.o.olaylar({})).toHaveLength(1);
        x.kapi.sayi(g, []);
        await x.o.oku(an(g));
      }
      expect(olaylar(x.o).map(metinsizMi)).toEqual([false, true]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 1 });
    }));

  test("rastgele değişen fihristte görülen her kalem olay ya da bekleyendir, aynı metin iki kez haber olmaz", { timeout: 60_000 }, async () => {
    const SENARYO = 300;
    for (let tohum = 1; tohum <= SENARYO; tohum++) {
      let t = tohum * 0x9e3779b1;
      const r = (n: number): number => {
        t = (t + 0x6d2b79f5) | 0;
        let y = Math.imul(t ^ (t >>> 15), 1 | t);
        y = (y + Math.imul(y ^ (y >>> 7), 61 | y)) ^ y;
        return ((y ^ (y >>> 14)) >>> 0) % n;
      };
      const iz: string[] = [];
      await icinde(async (x) => {
        const s = site(x);
        let no = 0;
        const baslik = () => [AYNI, AYNI, teblig("Başka"), teblig("Üçüncü")][r(4)]!;
        const yeni = (adres: number): Belge => ({ ad: ADLAR[no++]!, baslik: baslik(), adres });
        const sonrasi = (adres: number, n: number) => s.belgeler.forEach((b) => (b.adres += b.adres >= adres ? n : 0));
        const son = () => Math.max(0, ...s.belgeler.map((b) => b.adres));
        for (let i = r(4); i >= 0; i--) s.belgeler.push(yeni(son() + 1));
        const gorulen = new Map<string, Set<string>>(); // belge → görüldüğü başlıklar
        x.kapi.sayi(D9, []);
        for (let adim = 0; adim < 8; adim++) {
          const [secilen, ne] = [s.belgeler[r(Math.max(1, s.belgeler.length))], adim === 0 ? 9 : r(8)];
          if (ne <= 1) s.belgeler.push(yeni(son() + 1));
          else if (ne === 2) {
            const adres = 1 + r(son() + 1);
            sonrasi(adres, 1);
            s.belgeler.push(yeni(adres));
          } else if (secilen !== undefined && (ne === 3 || ne === 4)) {
            s.belgeler = s.belgeler.filter((b) => b !== secilen);
            if (ne === 4) sonrasi(secilen.adres, -1); // 3'te adres boş kalır
          } else if (secilen !== undefined && ne === 5) secilen.baslik = r(2) === 0 ? baslik() : teblig(`Düzeltilmiş ${adim}`);
          s.gizli = r(4) === 0 ? (s.belgeler[r(Math.max(1, s.belgeler.length))]?.ad ?? null) : null;
          const susanlar = [0, 0, 1, 2][r(4)]!;
          s.susan = susanlar === 0 ? () => false : susanlar === 1 ? () => true : (ad) => ADLAR.indexOf(ad) % 2 === tohum % 2;
          s.yayimla();
          iz.push(`${ne}|${s.belgeler.map((b) => `${b.adres}:${b.ad}:${b.baslik.slice(0, 4)}${b.ad === s.gizli ? "?" : ""}`).join(" ")}|${susanlar}`);
          const fihrist = x.kapi.sayilar.get(`${D10}/0`)!;
          // değişiklik görülene kadar site bir daha değişmez: iki değişikliğin aynı okumaya düşmesi ayırt edilemez (dosya başı)
          if (r(6) === 0) {
            x.kapi.sayilar.set(`${D10}/0`, { sebep: "zaman_asimi" });
            await x.o.oku(an(D10, `${String(1 + 2 * adim).padStart(2, "0")}:10`));
            x.kapi.sayilar.set(`${D10}/0`, fihrist);
          }
          await x.o.oku(an(D10, `${String(2 + 2 * adim).padStart(2, "0")}:10`));
          for (const b of s.belgeler) if (b.ad !== s.gizli) gorulen.set(b.ad, (gorulen.get(b.ad) ?? new Set()).add(b.baslik));
        }
        const temsil = (ad: string, basliklar: Set<string>): boolean =>
          metinliAdlar(x.o).includes(ad) ||
          x.o.olaylar({ azami: 5_000 }).some(({ olay }) => metinsizMi(olay) && basliklar.has(olay.rg.baslik)) ||
          x.sql.exec<{ baslik: string }>("SELECT baslik FROM okuma_kalem WHERE durum = 'bekliyor'").toArray().some((k) => basliklar.has(k.baslik));
        const senaryo = () => `tohum ${tohum}\n${iz.join("\n")}\n${metinliAdlar(x.o).join(" ")}`;
        for (const [ad, basliklar] of gorulen) expect(temsil(ad, basliklar), `${ad} kayıp: ${senaryo()}`).toBe(true);
        // site düzelir, gün kapanır: duran her belge tam bir kez metniyle haberdir
        s.gizli = null;
        s.susan = () => false;
        s.yayimla();
        for (const g of [D11, D12, D13]) {
          x.kapi.sayi(g, []);
          await x.o.oku(an(g));
        }
        const adlar = metinliAdlar(x.o);
        expect(new Set(adlar).size, `aynı metin iki kez: ${senaryo()}`).toBe(adlar.length);
        expect(s.belgeler.filter((b) => !adlar.includes(b.ad)).map((b) => b.ad), `metni çıkmayan: ${senaryo()}`).toEqual([]);
        expect(x.o.durum(), senaryo()).toMatchObject({ bekleyen_kalem: 0, acik_gunler: [] });
      });
    }
  });
});

describe("kapı hataları", () => {
  test("kapı günlük tavan dedi diye kalem okunamadı sayılmaz, metinsiz olay da yazılmaz", () =>
    icinde(async (x) => {
      x.kapi.herMetin = { sebep: "gunluk_tavan" };
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, [KANUN, teblig("Öbürü")]);
      const s = await x.o.oku(an(D10));
      expect(s).toEqual({ istek: 2, yeniOlay: [], acikGunler: [] });
      expect(x.kapi.istekler).toHaveLength(3); // tavandan sonra başka istek denenmez
      await x.o.oku(an(D10, "23:10"));
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 2, okunamayan: 0 });
      expect(x.o.olaylar({})).toEqual([]);
      x.kapi.herMetin = null;
      x.kapi.sayi(D11, []);
      await x.o.oku(an(D11)); // ertesi gün metin hemen gelirse metinsiz satır hiç yazılmaz
      expect(olaylar(x.o).map(metinsizMi)).toEqual([false, false]);
    }));

  test("tavan yüzünden ertesi güne sarkan kalem metinsiz olay olur, günlerce sürse de denenmeye devam eder", () =>
    icinde(async (x) => {
      x.kapi.herMetin = { sebep: "gunluk_tavan" };
      await baslat(x, [KANUN]);
      for (const g of [D11, D12, D13, D14]) {
        x.kapi.sayi(g, []);
        await x.o.oku(an(g));
        expect(olaylar(x.o).map(metinsizMi)).toEqual([true]);
      }
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 1, okunamayan: 0 });
      x.kapi.herMetin = null;
      await x.o.oku(an(D14, "13:10"));
      expect(olaylar(x.o).map(metinsizMi)).toEqual([true, false]);
    }));

  test("site engel gösterirse okuma durur; metni istenemeyen kalemler metinsiz haber olur", () =>
    icinde(async (x) => {
      x.kapi.herMetin = { sebep: "insan_dogrulamasi" };
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, [teblig("Bir"), teblig("İki"), teblig("Üç")]);
      const s = await x.o.oku(an(D10));
      expect(x.kapi.istekler).toHaveLength(3);
      expect(s.istek).toBe(3);
      expect(olaylar(x.o).map(metinsizMi)).toEqual([true, true, true]);
      expect(x.o.durum().bekleyen_kalem).toBe(3);
    }));

  test.each(["hiz_siniri", "baglanti_kesildi"])("%s okumayı durdurur; sırası gelmeyen kalem metinsiz haber olmadan sonraki okumayı bekler", (sebep) =>
    icinde(async (x) => {
      x.kapi.herMetin = { sebep };
      await baslat(x, [teblig("Bir"), teblig("İki")]);
      expect(olaylar(x.o).map((e) => [e.rg.baslik, metinsizMi(e)])).toEqual([[teblig("Bir"), true]]);
      x.kapi.herMetin = null;
      await x.o.oku(an(D10, "13:10"));
      expect(x.kapi.istekler).toEqual([`F ${D10}/0`, `K ${teblig("İki")}`, `K ${teblig("Bir")}`]);
      expect(olaylar(x.o).map(metinsizMi)).toEqual([true, false, false]);
    }));

  test("bağlantı kesikken okuma başına bir metin denenir; akşam düzelince o gün çıkan da görülür", () =>
    icinde(async (x) => {
      const gunduz = Array.from({ length: 12 }, (_, i) => teblig(`Kalem ${i}`));
      x.kapi.herMetin = { sebep: "baglanti_kesildi" };
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, gunduz);
      const istek: number[] = [];
      for (const saat of SAATLER.slice(0, 3)) istek.push((await x.o.oku(an(D10, saat))).istek);
      expect(istek).toEqual([3, 2, 2]);
      x.kapi.herMetin = null;
      x.kapi.sayi(D10, [...gunduz, KANUN]);
      await x.o.oku(an(D10, "23:10"));
      expect(olaylar(x.o)).toContainEqual(expect.objectContaining({ id: `rg:${D10}/0/13`, bilinmeyenler: [] }));
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 0 });
    }));

  test("fırlatan kapı okumayı düşürmez", () =>
    icinde(async (x) => {
      x.kapi.sayilar.set(`${D9}/0`, new Error("gizli ayrıntı"));
      x.kapi.sayi(D10, [KANUN]);
      x.kapi.metinler.set(KANUN, new Error("gizli ayrıntı"));
      expect(await x.o.oku(an(D10))).toEqual({ istek: 3, yeniOlay: [1], acikGunler: [D9] });
      x.kapi.sayilar.set(`${D10}/0`, { kalemler: null } as unknown as Fihrist);
      expect((await x.o.oku(an(D10, "13:10"))).acikGunler).toEqual([D9, D10]);
      expect(gunluk.join()).not.toContain("gizli");
    }));

  test("dönmeyen kapı çağrısı 120 saniyede yanıtsız sayılır; okuma sürer, sonraki okuma kilitlenmez", () =>
    icinde(async (x) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      let gecGel: (y: KalemMetni) => void = () => {};
      x.kapi.metinler.set(KANUN, new Promise<KalemMetni>((coz) => (gecGel = coz)));
      const asil = x.kapi.fihrist.bind(x.kapi);
      x.kapi.fihrist = (g) => (g.gun === D9 ? (x.kapi.istekler.push("asılı"), new Promise(() => {})) : asil(g));
      x.kapi.sayi(D10, [KANUN, teblig("Öbürü")]);
      let bitti = false;
      const okuma = x.o.oku(an(D10)).finally(() => (bitti = true));
      await vi.advanceTimersByTimeAsync(239_999);
      expect(bitti).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await okuma).toEqual({ istek: 4, yeniOlay: [1, 2], acikGunler: [D9] });
      expect(olaylar(x.o).map((e) => [e.rg.baslik, metinsizMi(e)])).toEqual([[KANUN, true], [teblig("Öbürü"), false]]);
      expect(vi.getTimerCount()).toBe(0);
      gecGel({ metin: KANUN_METNI, tam: true });
      await vi.advanceTimersByTimeAsync(0);
      expect(x.o.olaylar({})).toHaveLength(2); // geç gelen yanıt atılır
      x.kapi.fihrist = asil;
      x.kapi.sayi(D9, []);
      expect(await x.o.oku(an(D10, "13:10"))).toEqual({ istek: 3, yeniOlay: [3], acikGunler: [] });
      expect(vi.getTimerCount()).toBe(0);
    }));

  test("ayrıştırılamayan kalem metinsiz olay olur, sayılır ve öbürlerini durdurmaz", () =>
    icinde(async (x) => {
      const basliklar = [teblig("AYRIŞMAZ"), teblig("HİÇ AYRIŞMAZ"), teblig("Sağlam")];
      await baslat(x, basliklar);
      expect(olaylar(x.o).map((e) => [e.rg.baslik, e.tur, metinsizMi(e)])).toEqual([[basliklar[0], "teblig", true], [basliklar[1], "teblig", true], [basliklar[2], "teblig", false]]);
      expect(x.o.durum()).toMatchObject({ bekleyen_kalem: 0, okunamayan: 2 });
      await x.o.oku(an(D10, "13:10"));
      expect(x.o.olaylar({})).toHaveLength(3);
    }));

  test("yarıda kesilen okuma aynı kalemi iki kez olay yapmaz", () =>
    icinde(async (x) => {
      const ikinci = teblig("Asılı");
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, [KANUN, ikinci]);
      x.kapi.metinler.set(ikinci, new Promise(() => {}));
      void x.o.oku(an(D10));
      await vi.waitFor(() => expect(x.kapi.istekler).toContain(`K ${ikinci}`));
      expect(x.o.olaylar({})).toHaveLength(1);
      x.kapi.metinler.delete(ikinci);
      const yeni = x.kur(); // nesne düştü, aynı depoyla yeniden kuruldu
      await yeni.oku(an(D10, "13:10"));
      expect(kimlikler(yeni)).toEqual([`rg:${D10}/0/1`, `rg:${D10}/0/2`]);
    }));

  test("aynı anda gelen iki çağrı tek okumadır", () =>
    icinde(async (x) => {
      x.kapi.sayi(D9, []);
      x.kapi.sayi(D10, [KANUN]);
      const [a, b] = await Promise.all([x.o.oku(an(D10)), x.o.oku(an(D10))]);
      expect(a).toEqual(b);
      expect(x.kapi.istekler).toHaveLength(3);
    }));

  test("günlüğe başlık ve metin yazılmaz", () =>
    icinde(async (x) => {
      x.kapi.metinler.set(teblig("Bozuk"), { sebep: "http_500" });
      await baslat(x, [KANUN, teblig("Bozuk"), teblig("AYRIŞMAZ")], { okunamayan_satir: 1 });
      expect(gunluk.length).toBeGreaterThan(3);
      for (const s of gunluk) for (const [alan, deger] of Object.entries(JSON.parse(s) as object)) expect([alan, deger]).toEqual([expect.stringMatching(/^(olay|id|gun|mukerrer|satir|sayi|istek|yeni_olay|acik_gun)$/), typeof deger === "number" ? deger : expect.stringMatching(/^([a-z_]+|rg:[0-9/-]+|\d{4}-\d\d-\d\d)$/)]);
    }));
});

describe("defter", () => {
  test("olaylar sıraya, güne ve sayfaya göre süzülür", () =>
    icinde(async (x) => {
      await baslat(x, [teblig("Bir"), teblig("İki")]);
      x.kapi.sayi(D11, [teblig("Üç"), teblig("Dört")]);
      await x.o.oku(an(D11));
      const sira = (g: Parameters<Okuma["olaylar"]>[0]) => x.o.olaylar(g).map((y) => y.sira);
      expect(sira({})).toEqual([1, 2, 3, 4]);
      expect(sira({ sonra: 1 })).toEqual([2, 3, 4]);
      expect(sira({ gunden: D11 })).toEqual([3, 4]);
      expect(sira({ sonra: 3, gunden: D11 })).toEqual([4]);
      expect(sira({ sonra: 1, azami: 2 })).toEqual([2, 3]);
    }));

  test("olaylar iki yıl saklanır, silinen sıra yeniden verilmez", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      x.kapi.sayi("2028-12-10", []);
      await x.o.oku(an("2028-12-10"));
      expect(x.o.olaylar({})).toHaveLength(1);
      x.kapi.sayi("2028-12-13", [teblig("Yeni")]);
      const s = await x.o.oku(an("2028-12-13"));
      expect(s.yeniOlay).toEqual([2]);
      expect(kimlikler(x.o)).toEqual(["rg:2028-12-13/0/1"]);
    }));
});

describe("metne işlenme", () => {
  const ILERI_METIN = KANUN_METNI.replace("yayımı tarihinde", "1/2/2027 tarihinde");
  const haller = (o: Okuma) => o.islenmeler({ sonra: 0 }).map(({ adres, hal, metin_gunu }) => [adres, hal, metin_gunu]);

  test("işlenen değişiklik günlük yoklanır, bir kez yazılır, sonra sorulmaz", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      for (const saat of SAATLER) await x.o.islenmeYokla(an(D10, saat));
      expect(x.kapi.yoklamalar).toEqual([{ kanun: "5346", degistiren: "7599" }]);
      expect(haller(x.o)).toEqual([]);
      x.kapi.islenen = () => ({ islendi: true, metin_gunu: D11 });
      for (const g of [D11, D12, D13]) await x.o.islenmeYokla(an(g));
      expect(x.kapi.yoklamalar).toHaveLength(2);
      expect(x.o.islenmeler({ sonra: 0 })).toEqual([{ sira: 1, olay_id: `rg:${D10}/0/1`, adres: "tr://kanun/5346", hal: "islendi", metin_gunu: D11 }]);
      expect(x.o.islenmeler({ sonra: 1 })).toEqual([]);
    }));

  test("30 günde işlenmezse bir kez «eski» yazılır, haftada bire iner, sonra işlenirse o da yazılır", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      for (let i = 0; i < 30; i++) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(x.kapi.yoklamalar).toHaveLength(30);
      expect(haller(x.o)).toEqual([]);
      for (let i = 30; i < 58; i++) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(x.kapi.yoklamalar).toHaveLength(30 + 4);
      expect(haller(x.o)).toEqual([["tr://kanun/5346", "eski", "2026-01-01"]]);
      x.kapi.islenen = () => ({ islendi: true, metin_gunu: "2027-02-05" });
      for (let i = 58; i < 70; i++) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(haller(x.o)).toEqual([["tr://kanun/5346", "eski", "2026-01-01"], ["tr://kanun/5346", "islendi", "2027-02-05"]]);
      expect(x.kapi.yoklamalar).toHaveLength(30 + 5);
    }));

  test("yoklama 180 günde biter", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      await x.o.islenmeYokla(an(gunSonra(D10, 30)));
      await x.o.islenmeYokla(an(gunSonra(D10, 179)));
      expect(x.kapi.yoklamalar).toHaveLength(2);
      for (const i of [180, 187, 400]) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(x.kapi.yoklamalar).toHaveLength(2);
    }));

  test("süre ileri tarihli değişiklikte yürürlükten, geçmişe yürütülende yayımdan sayılır", () =>
    icinde(async (x) => {
      const gecmis = KANUN.replace("7599", "7600");
      x.kapi.metinler.set(KANUN, { metin: ILERI_METIN, tam: true });
      x.kapi.metinler.set(gecmis, { metin: KANUN_METNI.replace("yayımı tarihinde", "1/1/2026 tarihinde"), tam: true });
      await baslat(x, [KANUN, gecmis]);
      expect(olaylar(x.o).map((e) => e.yururluk.gun)).toEqual(["2027-02-01", "2026-01-01"]);
      const eskiler = () => x.o.islenmeler({ sonra: 0 }).map((i) => i.olay_id);
      await x.o.islenmeYokla(an(D10));
      expect(eskiler()).toEqual([]);
      await x.o.islenmeYokla(an(gunSonra(D10, 30)));
      expect(eskiler()).toEqual([`rg:${D10}/0/2`]);
      await x.o.islenmeYokla(an(gunSonra("2027-02-01", 29)));
      expect(eskiler()).toHaveLength(1);
      await x.o.islenmeYokla(an(gunSonra("2027-02-01", 30)));
      expect(eskiler()).toEqual([`rg:${D10}/0/2`, `rg:${D10}/0/1`]);
    }));

  test("yalnız kanunla değişen kanun yoklanır: yönetmelik, dayanak ve iptal yoklanmaz", () =>
    icinde(async (x) => {
      const yonetmelik = "Deneme İşleri Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
      const iptal = "Anayasa Mahkemesinin 1/12/2026 Tarihli ve E: 2026/11, K: 2026/21 Sayılı Kararı";
      x.kapi.metinler.set(yonetmelik, { metin: "MADDE 1 – 1/1/2020 tarihli ve 31000 sayılı Resmî Gazete’de yayımlanan Deneme İşleri Yönetmeliğinin 4 üncü maddesi yürürlükten kaldırılmıştır.\nDayanak\nMADDE 2 – (1) Bu Yönetmelik, 6502 sayılı Kanunun 48 inci maddesine dayanılarak hazırlanmıştır.", tam: true });
      x.kapi.metinler.set(iptal, { metin: "HÜKÜM\n5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE karar verildi.", tam: true });
      await baslat(x, [yonetmelik, iptal]);
      expect(olaylar(x.o).map((e) => e.tur)).toEqual(["yonetmelik", "aym_iptal"]);
      expect(olaylar(x.o).every((e) => e.etkilenenler.some((k) => k.adres?.startsWith("tr://kanun/")))).toBe(true);
      await x.o.islenmeYokla(an(D11));
      expect(x.kapi.yoklamalar).toEqual([]);
    }));

  test("yanıtsız yoklama hâl yazmaz, kaydı düşürmez", () =>
    icinde(async (x) => {
      await baslat(x, [KANUN]);
      const gun31 = gunSonra(D10, 31);
      for (const y of [{ sebep: "http_500" }, new Error("gizli")]) {
        x.kapi.islenen = () => y;
        await x.o.islenmeYokla(an(gun31));
      }
      expect(haller(x.o)).toEqual([]);
      x.kapi.islenen = () => ({ islendi: false, metin_gunu: "2026-01-01" });
      await x.o.islenmeYokla(an(gun31, "13:10"));
      expect(haller(x.o)).toEqual([["tr://kanun/5346", "eski", "2026-01-01"]]);
    }));

  test("dönmeyen yoklama 20 saniyede bırakılır, hâl yazmaz; öbür kayıtlar yoklanır", () =>
    icinde(async (x) => {
      const ikinci = KANUN.replace("7599", "7600");
      x.kapi.metinler.set(ikinci, { metin: KANUN_METNI, tam: true });
      await baslat(x, [KANUN, ikinci]);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const asil = x.kapi.islendiMi.bind(x.kapi);
      x.kapi.islenen = () => ({ islendi: true, metin_gunu: D11 });
      x.kapi.islendiMi = (g) => (g.degistiren === "7599" ? new Promise(() => {}) : asil(g));
      let bitti = false;
      const yoklama = x.o.islenmeYokla(an(D11)).finally(() => (bitti = true));
      await vi.advanceTimersByTimeAsync(19_999);
      expect(bitti).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await yoklama;
      expect(x.o.islenmeler({ sonra: 0 }).map((i) => i.olay_id)).toEqual([`rg:${D10}/0/2`]);
      expect(vi.getTimerCount()).toBe(0);
      x.kapi.islendiMi = asil;
      await x.o.islenmeYokla(an(D11, "13:10"));
      expect(x.o.islenmeler({ sonra: 1 }).map((i) => i.olay_id)).toEqual([`rg:${D10}/0/1`]);
    }));

  test("arşivde metni olmayan kanun için «eski» denmez; metin sonradan gelirse denir, gelmezse yoklama yine biter", () =>
    icinde(async (x) => {
      const ikinci = KANUN.replace("7599", "7600");
      x.kapi.metinler.set(ikinci, { metin: KANUN_METNI, tam: true });
      await baslat(x, [KANUN, ikinci]);
      x.kapi.islenen = () => ({ islendi: false, metin_gunu: null });
      for (const i of [31, 32, 38]) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(x.kapi.yoklamalar).toHaveLength(2 * 2); // 30. günden sonra haftada bir
      expect(haller(x.o)).toEqual([]);
      x.kapi.islenen = ({ degistiren }) => ({ islendi: false, metin_gunu: degistiren === "7599" ? "2027-01-10" : null });
      for (const i of [45, 52, 200, 207]) await x.o.islenmeYokla(an(gunSonra(D10, i)));
      expect(x.o.islenmeler({ sonra: 0 })).toEqual([{ sira: 1, olay_id: `rg:${D10}/0/1`, adres: "tr://kanun/5346", hal: "eski", metin_gunu: "2027-01-10" }]);
      expect(x.kapi.yoklamalar).toHaveLength(2 * 4);
    }));

  test("metni sonradan gelen olay ikinci bir yoklama kaydı açmaz", () =>
    icinde(async (x) => {
      const numarali = "7601 5346 Sayılı Kanunda Değişiklik Yapılmasına Dair Kanun";
      x.kapi.metinler.set(numarali, { sebep: "zaman_asimi" });
      await baslat(x, [numarali]);
      await x.o.islenmeYokla(an(D10));
      expect(x.kapi.yoklamalar).toEqual([{ kanun: "5346", degistiren: "7601" }]);
      x.kapi.metinler.set(numarali, { metin: ILERI_METIN, tam: true });
      await x.o.oku(an(D10, "13:10"));
      await x.o.islenmeYokla(an(gunSonra(D10, 31)));
      expect(x.kapi.yoklamalar).toHaveLength(2);
      expect(haller(x.o)).toEqual([]); // süre metindeki yürürlükten sayıldı
    }));
});
