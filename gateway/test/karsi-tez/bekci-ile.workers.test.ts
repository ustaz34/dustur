// `karsi_tez_tara` GERÇEK bekçiyle (tur 8, Görev 12): hangi istek ne zaman gider, yanıt ne zaman döner. Bekçi (`KovaBekcisi`), D1 ve R2 gerçektir; kaynak ve saat sahtedir, ağ yoktur.
// Bekçi ile yürütücü aynı sanal saate bakar. Metinler ve künyeler sentetiktir.

import { abortAllDurableObjects, listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Bekçi kaynak katmanını ilk gönderimde yükler; Vitest onu ilk seferde ≈ 0,7 sn derler ve sanal saat o sırada atlar: önceden derlensin.
import "../../src/kanarya-alanlari";
import "../../src/kaynak/cagir";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import { PaketYazici } from "../../src/arsiv/paket";
import { daireNormal } from "../../src/arsiv/soguk";
import type { KovaBekcisi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { karsiTezTara } from "../../src/karsi-tez/yurut";
import { sha256Hex } from "../../src/ozet";
import type { Saat } from "../../src/saat";
import { AramaSonucu, type CagriSonucu, type KarsiTezSonucu, type Kunye } from "../../src/tipler";
import aktifJson from "../manifestler/aktif.json";
import { karar, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "../arsiv/sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const R2 = env.ARSIV_PAKET;
const gercekBekle = (ms: number): Promise<void> => new Promise((coz) => setTimeout(coz, ms));

/** Sanal saat: her bekleyen kendi bağlamında gerçek 1 ms'lik zamanlayıcıyla yoklar (Durable Object'in devamını başka bağlam sürdüremez). */
class SanalSaat implements Saat {
  now = 0;
  hareket = 0;
  private readonly hedefler = new Set<{ an: number }>();
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    const hedef = { an: this.now + ms };
    this.hedefler.add(hedef);
    this.hareket++;
    iptal?.addEventListener("abort", () => (this.hareket++, this.hedefler.delete(hedef)), { once: true });
    return new Promise((coz) => {
      const yokla = (): void => {
        if (this.now < hedef.an && iptal?.aborted !== true) return void setTimeout(yokla, 1);
        this.hareket++;
        this.hedefler.delete(hedef);
        coz();
      };
      setTimeout(yokla, 1);
    });
  }
  /** Bir süre hiçbir şey kıpırdamadıysa en yakın bekleyene atlar: gerçek G/Ç (D1, bekçinin deposu) sürerken saat ilerlemez. `sinir`den öteye geçmez. */
  async ilerlet(sinir = Infinity): Promise<void> {
    for (let sessiz = 0, son = this.hareket; sessiz < 12; sessiz++) {
      await gercekBekle(2);
      if (son !== this.hareket) [sessiz, son] = [0, this.hareket];
    }
    const enYakin = Math.min(sinir, ...[...this.hedefler].map((h) => h.an));
    if (Number.isFinite(enYakin)) this.now = Math.max(this.now, enYakin);
  }
}

let gun = 0;
let saat: SanalSaat;
let bas: number;
let ab: SahteBaglam;
/** Kaynağa giden istekler: ne zaman gitti, neyi sordu. */
let gidenler: { an: number; ne: string }[];
let yanitMs: number;
type Govde = { turler?: string[]; tarih_bas?: string; tarih_bit?: string };
let yanitla: (islem: string, govde: Govde) => CagriSonucu;

beforeEach(async () => {
  saat = new SanalSaat();
  bas = saat.now = Date.parse("2027-04-01T09:00:00.000Z") + ++gun * 86_400_000; // soğuk arşivin son tarihi bellekte bir saat kalır
  gidenler = [];
  yanitMs = 1_000;
  for (const kimlik of await listDurableObjectIds(env.BEKCI)) await runInDurableObject(env.BEKCI.get(kimlik), (_b: KovaBekcisi, d) => d.storage.deleteAll());
  await abortAllDurableObjects();
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  for (const o of (await R2.list()).objects) await R2.delete(o.key);
  for (const k of (await env.KUNYE_KV.list()).keys) await env.KUNYE_KV.delete(k.name); // önceki testin sınır günü
  ab = sahteBaglam({ saat: () => new Date(saat.now) });
  for (const yontem of ["log", "error", "warn", "info"] as const) vi.spyOn(console, yontem).mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// --- sahne -------------------------------------------------------------------------------------------------------------

const TAHLIYE = "tahliye taahhüdü";
const metin = (hukum: string, tarih: string, konu = TAHLIYE): string => {
  const [y, a, g] = tarih.split("-");
  return `MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2015\n\nGereği düşünüldü:\nOlayda ${konu} yerindedir.\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, ${g}.${a}.${y} tarihinde oybirliğiyle karar verildi.`;
};
type Arsivdeki = { mahkeme: "yargitay" | "danistay"; tarih: string };
const canli = (no: number, { mahkeme, tarih }: Arsivdeki): Kunye =>
  karar({
    kaynak: "bedesten", kimlik: `bedesten:${no}`, esas_no: `2019/${no}`, karar_no: `2020/${no}`, karar_tarihi: tarih, resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${no}`,
    ...(mahkeme === "danistay" ? { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire" } : { tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi" }),
  });

/** Yargıtay arşivinin sınır günü; Danıştay'ınki daha yenidir (25 Aralık 2026 ölçümü). */
const YARGITAY_SONU = "2021-11-02";
const DANISTAY_SONU = "2025-12-16";
const YARGITAYDAN = (adet: number): Arsivdeki[] => Array.from({ length: adet }, () => ({ mahkeme: "yargitay", tarih: YARGITAY_SONU }));

const DANISTAYDAN = (...tarihler: string[]): Arsivdeki[] => tarihler.map((tarih) => ({ mahkeme: "danistay", tarih }));
const kac = (adet: number, mahkeme: Arsivdeki["mahkeme"], tarih: string): Arsivdeki[] => Array.from({ length: adet }, () => ({ mahkeme, tarih }));

/** Kaynak bir aramada en çok bu kadar künye verir, en yeniden başlayarak; toplam hepsinin sayısıdır. */
const KAYNAK_SINIRI = 100;

/**
 * Sıcakta iki Anayasa Mahkemesi kararı, soğukta konunun kararları ve iki arşivi sınır gününe kadar dolduran, konuyla ilgisiz ve metinsiz künyeler. Kaynak, konunun soğuktaki kararlarını ve arşivde olmayan bir yeni Yargıtay
 * kararını bilir; istenen mahkeme türüne ve güne göre yanıtlar.
 */
async function sahneKur(arsivdekiler: readonly Arsivdeki[], konu = TAHLIYE): Promise<void> {
  for (let i = 1; i <= 2; i++) await yazBelge(ab, karar({ kimlik: `aym:BireyselBasvuru:${i}`, kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: `2015/${i}`, karar_no: null, karar_tarihi: "2015-03-04" }), metin("başvurunun REDDİNE", "2015-03-04", konu), { vektorle: false });
  const yazici = new PaketYazici();
  const paket = `t8g12-${gun}`;
  const bilinenler: Kunye[] = [canli(999, { mahkeme: "yargitay", tarih: "2027-02-10" })];
  const sogukSatiri = (no: number, a: Arsivdeki, k: Kunye, m: string, yer: { paket: string; ofset: number; uzunluk: number }, ozet: string): D1PreparedStatement =>
    SOGUK.prepare(
      `INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?10, ?11, ?12)`,
    ).bind(`${a.mahkeme}:${no}`, a.mahkeme, k.daire, daireNormal(k.daire!), k.esas_no, k.karar_no, k.karar_tarihi, [...m].length, yer.paket, yer.ofset, yer.uzunluk, ozet);
  const satirlar: D1PreparedStatement[] = [];
  for (const [i, a] of arsivdekiler.entries()) {
    const m = metin("hükmün ONANMASINA", a.tarih, konu);
    const k = canli(100 + i, a);
    bilinenler.push(k);
    satirlar.push(sogukSatiri(100 + i, a, k, m, { paket, ...(await yazici.ekle(m)) }, await sha256Hex(m)));
  }
  for (const [i, a] of [...kac(KAYNAK_SINIRI, "yargitay", YARGITAY_SONU), ...kac(KAYNAK_SINIRI, "danistay", DANISTAY_SONU)].entries()) satirlar.push(sogukSatiri(90_000 + i, a, canli(90_000 + i, a), "", { paket: "yok", ofset: 0, uzunluk: 0 }, String(i).padStart(64, "0")));
  await SOGUK.batch(satirlar);
  await R2.put(paket, yazici.bitir());
  yanitla = (islem, { turler, tarih_bas = "1900-01-01", tarih_bit = "9999-12-31" }) => {
    if (islem === "getir") return { tamam: true, veri: { kunye: null, mime: "text/html", metin: metin("hükmün BOZULMASINA", "2027-02-10", konu), ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] } };
    const ogeler = bilinenler.filter((k) => turler!.includes(k.tur!) && k.karar_tarihi! >= tarih_bas && k.karar_tarihi! <= tarih_bit).sort((a, b) => b.karar_tarihi!.localeCompare(a.karar_tarihi!));
    return { tamam: true, veri: AramaSonucu.parse({ ogeler: ogeler.slice(0, KAYNAK_SINIRI), toplam: ogeler.length, uyarilar: [] }) };
  };
}

const MANIFEST = aktifJson.kaynaklar.bedesten.hiz;
const DOLUM = MANIFEST.jeton.dolum_sn * 1_000;
const stub = () => env.BEKCI.get(env.BEKCI.idFromName("bedesten"));
/** Kovada `jeton` jeton vardır ve sonraki `sonrakiMs` sonra dolar. */
async function bekciKur(jeton: number, sonrakiMs = DOLUM): Promise<void> {
  await runInDurableObject(stub(), (_b: KovaBekcisi, d) => d.storage.put({ jeton: { jeton, an: bas - (DOLUM - sonrakiMs) } }));
  await abortAllDurableObjects();
  await runInDurableObject(stub(), (b: KovaBekcisi) => {
    b.saat = saat;
    b.manifestler = aktifJson;
    b.kaynakCagir = async (_env, _kaynak, islem, govde) => {
      const { tarih_bas = "", tarih_bit = "" } = govde as Govde;
      const ne = islem === "getir" ? "getir" : tarih_bit < "2027" && tarih_bas <= YARGITAY_SONU ? "arşivin dönemi" : "yeni kararlar";
      gidenler.push({ an: saat.now - bas, ne });
      await saat.bekle(yanitMs);
      return { sonuc: yanitla(islem, govde as Govde), retryAfterSn: null };
    };
  });
}

async function sor(g: { konu?: string; daire?: string; yil_bas?: number; yil_bit?: number } = {}): Promise<{ s: KarsiTezSonucu; notlar: string[]; donus: number }> {
  const ctx: FederasyonBaglami = {
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir: (istek) => stub().cagir(istek) as unknown as Promise<CagriSonucu>, durum: () => stub().durum() }),
    saat,
    arsiv: ab,
    arkaPlan: () => undefined,
  };
  const zarf = await karsiTezTara(ctx, KarsiTezGirdisi.parse({ konu: TAHLIYE, bolumler: ["kararlar"], ...g }));
  return { s: zarf.sonuclar[0] as KarsiTezSonucu, notlar: zarf.sorgu_yorumu.notlar, donus: saat.now - bas };
}
/** `soz` bitene kadar sanal saati ilerletir. */
async function bitir<T>(soz: Promise<T>): Promise<T> {
  let bitti = false;
  soz.then(() => (bitti = true), () => (bitti = true));
  for (let tur = 0; !bitti; tur++) {
    if (tur > 2_000) throw new Error("çağrı bitmedi");
    await saat.ilerlet();
  }
  return soz;
}
/** `0,0 arşivin dönemi` … `4,5 yanıt` (sn). */
const cizelge = (donus: number): string[] => [...gidenler.map(({ an, ne }) => `${(an / 1000).toFixed(1)} ${ne}`), `${(donus / 1000).toFixed(1)} yanıt`];
const mahkemeler = (s: KarsiTezSonucu): string => s.kapsam.find((c) => c.startsWith("Sayılan"))!;

// --- zaman çizelgeleri -----------------------------------------------------------------------------------------------------

describe("zaman çizelgesi", () => {
  test("kova dolu, kaynak 1 sn: iki arama yalnız istek aralığını bekler, araç başka yerde beklemez", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(5);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "3.5 yeni kararlar", "4.5 yanıt"]);
    expect(mahkemeler(s)).toBe("Sayılan 5 karar: Yargıtay 3, Anayasa Mahkemesi 2.");
    expect(s.canli).toMatchObject({ durum: "tamam", veri: { toplam: 1 } });
  });

  test("kova dolu, arşiv az karar verdi: kaynaktan tek karar da okunur, yanıt 12 sn'lik sürümdeki kadar sürer", async () => {
    await sahneKur(YARGITAYDAN(1));
    await bekciKur(5);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "3.5 yeni kararlar", "7.0 getir", "8.0 yanıt"]);
    expect(mahkemeler(s)).toBe("Sayılan 4 karar: Yargıtay 2, Anayasa Mahkemesi 2.");
  });

  test("iki jeton: ikisi de gider, üçüncü istek yapılmaz", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(2);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "3.5 yeni kararlar", "4.5 yanıt"]);
    expect(s.canli.durum).toBe("tamam");
  });

  test("tek jeton: arşivin dönemi alır, yeni kararlar beklemez ve aranmadığı yazar", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(1);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "1.0 yanıt"]);
    expect(mahkemeler(s)).toBe("Sayılan 5 karar: Yargıtay 3, Anayasa Mahkemesi 2.");
    expect(s.canli).toMatchObject({ durum: "yapilamadi", veri: { toplam: null } });
    expect(s.kapsam.join(" ")).toMatch(/Yeni kararların canlı araması yapılamadı \(kaynağın ortak istek sınırı dolu\): son altı ay \(.*?\) şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara aracına/);
    // Reddedilen arama jeton harcamadı: 22. saniyenin jetonu duruyor.
    gidenler = [];
    const sonraki = await bitir(sor());
    expect(cizelge(sonraki.donus)).toEqual(["22.0 arşivin dönemi", "23.0 yanıt"]);
  });

  test("kova boş: arşivin dönemi ilk jetonu bekler, yetişemeyecek yeni arama hemen vazgeçer ve jeton harcamaz", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(0);
    const { s, notlar, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["22.0 arşivin dönemi", "23.0 yanıt"]);
    expect(mahkemeler(s)).toBe("Sayılan 5 karar: Yargıtay 3, Anayasa Mahkemesi 2.");
    expect(s.canli).toMatchObject({ durum: "yapilamadi", veri: { toplam: null, istek_sayisi: 1 } }); // bekçinin geri çevirdiği arama kaynağa gitmedi
    expect(s.canli.neden).toContain("yeni kararların canlı araması yapılamadı (kaynağın ortak istek sınırı dolu)");
    expect(notlar.join(" ")).toContain("yaklaşık 45 sn sonra yeniden deneyin");
    // Sonraki jeton (44. sn) duruyor: hemen ardından gelen soru onu alır.
    gidenler = [];
    const sonraki = await bitir(sor());
    expect(cizelge(sonraki.donus)).toEqual(["44.0 arşivin dönemi", "45.0 yanıt"]);
  });

  describe("aramalar süreye sığmadıysa ne zaman yineleneceği bir kez yazar, sınırın dolu olduğu ileri sürülmez", () => {
    const SIGMADI = "bedesten: canlı arama bu sorunun süresine sığmadı (ortak sınırda ya da sırada beklemiş, kaynak geç yanıt vermiş olabilir); yaklaşık 45 sn sonra yeniden deneyin";
    const yinelemeler = (notlar: readonly string[]): string[] => notlar.filter((n) => /yeniden deneyin/.test(n));

    test("kova boş, kaynak 8 sn: yalnız ilk arama sonuç verdi", async () => {
      yanitMs = 8_000;
      await sahneKur(YARGITAYDAN(3));
      await bekciKur(0);
      const { s, notlar, donus } = await bitir(sor());
      expect(cizelge(donus)).toEqual(["22.0 arşivin dönemi", "30.0 yanıt"]);
      expect(s.canli.neden).toContain("yeni kararların canlı araması yapılamadı (süre kalmadı)");
      expect(yinelemeler(notlar)).toEqual([SIGMADI]);
    });

    test("kova boş, kaynak 17 sn: ilk arama da süresinde dönmedi", async () => {
      yanitMs = 17_000;
      await sahneKur(YARGITAYDAN(3));
      await bekciKur(0);
      const { s, notlar } = await bitir(sor());
      expect(gidenler).toEqual([{ an: 22_000, ne: "arşivin dönemi" }]);
      expect(s.canli).toMatchObject({ durum: "yapilamadi", veri: { toplam: null } });
      expect(yinelemeler(notlar)).toEqual([SIGMADI]);
    });

    test("kovada jeton var, sırada başkasının 18 sn süren isteği: dolan sınır değildir", async () => {
      yanitMs = 18_000;
      await sahneKur(YARGITAYDAN(3));
      await bekciKur(5);
      const onceki = stub().cagir({ kaynak: "bedesten", islem: "ara", govde: { tarih_bit: "2020-01-01" }, anahtar: "baskasi" });
      await stub().durum();
      const { notlar, donus } = await bitir(sor());
      await bitir(onceki);
      expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "18.0 arşivin dönemi", "36.0 yanıt"]);
      expect(yinelemeler(notlar)).toEqual([SIGMADI]);
    });

    test("iki arama da sonuç verdiyse yazmaz", async () => {
      await sahneKur(YARGITAYDAN(3));
      await bekciKur(5);
      expect(yinelemeler((await bitir(sor())).notlar)).toEqual([]);
    });
  });

  test("sıra öndekilerle doluysa araç beklemeden döner, nedenini ve ne zaman yeniden sorulacağını ilk cümlede yazar", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(0);
    const oncekiler = ["a", "b"].map((n) => stub().cagir({ kaynak: "bedesten", islem: "ara", govde: { tarih_bit: "2020-01-01", n }, anahtar: `baskasi-${n}` })); // 22. ve 44. sn'nin jetonları
    await stub().durum();
    const { s, donus } = await bitir(sor());
    expect(donus).toBe(0);
    expect(gidenler).toEqual([]);
    expect(s.canli.veri!.istek_sayisi).toBe(0);
    expect(s.kapsam[0]).toBe("Sayılan 2 kararın hepsi Anayasa Mahkemesi'nden; Yargıtay ve Danıştay kararı sayılamadı: canlı arama yapılamadı (kaynağın ortak istek sınırı dolu); yaklaşık 45 sn sonra yeniden sorun.");
    await bitir(Promise.all(oncekiler));
    expect(gidenler.map((g) => g.an)).toEqual([22_000, 44_000]); // öndekilerin jetonu yenmedi
  });

  test.each([6_000, 8_000])("kova dolu, kaynak %i ms'de yanıtlıyor: iki arama da sonuç verir ve arşivden karar okunur", async (ms) => {
    yanitMs = ms;
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(5);
    const { s, donus } = await bitir(sor());
    const sn = (x: number): string => (x / 1000).toFixed(1);
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", `${sn(ms)} yeni kararlar`, `${sn(2 * ms)} yanıt`]);
    expect(mahkemeler(s)).toBe("Sayılan 5 karar: Yargıtay 3, Anayasa Mahkemesi 2.");
    expect(s.sonuc_gruplari.durum).toBe("tamam");
    expect(s.canli.durum).toBe("tamam");
  });

  test("kova boş, kaynak 8 sn: jetonunu bekleyen aramanın yanıtı da yetişir", async () => {
    yanitMs = 8_000;
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(0);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["22.0 arşivin dönemi", "30.0 yanıt"]);
    expect(mahkemeler(s)).toContain("Yargıtay 3");
  });

  test.each([15_000, 18_000])("kaynak %i ms'de yanıtlıyor: yeni aramanın yanıtı da beklenir, jetonu boşa gitmez", async (ms) => {
    yanitMs = ms;
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(5);
    const { s, donus } = await bitir(sor());
    const sn = (x: number): string => (x / 1000).toFixed(1);
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", `${sn(ms)} yeni kararlar`, `${sn(2 * ms)} yanıt`]);
    expect(s.canli).toMatchObject({ durum: "tamam", veri: { toplam: 1, istek_sayisi: 2 } });
  });

  test("kaynak 12 sn'de yanıtlıyor: yanıtı yetişmeyecek tek kararlık okuma hiç gitmez", async () => {
    yanitMs = 12_000;
    await sahneKur(YARGITAYDAN(1)); // arşiv az karar verdi: hızlı kaynakta `getir` giderdi
    await bekciKur(5);
    const { s, donus } = await bitir(sor());
    expect(cizelge(donus)).toEqual(["0.0 arşivin dönemi", "12.0 yeni kararlar", "24.0 yanıt"]);
    expect(s.canli).toMatchObject({ durum: "tamam", veri: { kunyeler: [{ kimlik: "bedesten:999" }] } });
    expect(s.sonuc_gruplari.durum).toBe("tamam");
  });

  test("kaynak hız sınırı bildirdi: devre açıkken gitmeyen istek sayılmaz ve karar_ara önerilmez", async () => {
    await sahneKur(YARGITAYDAN(3));
    await bekciKur(5);
    yanitla = () => ({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    const ilk = await bitir(sor());
    expect(gidenler).toHaveLength(1); // ilk arama devreyi açtı, ikincisi bekçiden çıkmadı
    expect(ilk.s.canli.veri!.istek_sayisi).toBe(1);
    const ikinci = await bitir(sor());
    expect(gidenler).toHaveLength(1);
    expect(ikinci.s.canli.veri!.istek_sayisi).toBe(0);
    for (const { s } of [ilk, ikinci]) expect(JSON.stringify(s)).not.toContain("karar_ara"); // aynı devreye takılırdı
  });

  const YILLI = { yil_bas: 2022, yil_bit: 2023 };
  /** 20 soruyu `araMs` arayla sorar; ajan her yanıttan sonra `okuma` kararı kaynaktan okur (`karar_getir` gibi: başlama sınırı vermeden). `yilli`: beş soruda bir, yılları Yargıtay arşivinden sonradır. */
  async function ardisik(araMs: number, okuma: number, yilli: boolean) {
    const sonuclar: { s: KarsiTezSonucu; sure: number }[] = [];
    const okunan: boolean[] = [];
    let acik = 0;
    for (let i = 0; i < 20; i++) {
      const an = bas + i * araMs;
      while (saat.now < an) await saat.ilerlet(an);
      acik++;
      // Her soru başka konudur: aynı istekte birleşip jeton tasarruf etmezler.
      void sor({ konu: `${TAHLIYE} -ecrimisil${i}`, ...(yilli && i % 5 === 4 ? YILLI : {}) }).then(async (r) => {
        sonuclar.push({ s: r.s, sure: r.donus - i * araMs });
        for (let n = 0; n < okuma; n++) okunan.push((await stub().cagir({ kaynak: "bedesten", islem: "getir", govde: { document_id: `${i}-${n}` }, anahtar: `oku-${i}-${n}` })).tamam);
        acik--;
      });
    }
    while (acik > 0) await saat.ilerlet();
    const sureler = sonuclar.map((r) => r.sure / 1000).sort((a, b) => a - b);
    return {
      /** Arşivden üç Yargıtay ya da Danıştay kararının okunduğu soru. */
      kararli: sonuclar.filter((r) => /(?:Yargıtay|Danıştay) 3/.test(mahkemeler(r.s))).length,
      arsivArandi: gidenler.filter((g) => g.ne === "arşivin dönemi").length,
      yeniArandi: sonuclar.filter((r) => r.s.canli.veri!.toplam !== null).length,
      okunan: okunan.filter(Boolean).length,
      /** En kısa, ortanca ve en uzun yanıt. */
      sn: [sureler[0]!, sureler[10]!, sureler.at(-1)!].map((x) => Number(x.toFixed(1))),
    };
  }

  test.each([
    // 22 sn'de bir jeton: 24 sn'de araya bir, 65 sn'de üç istek sığar.
    ["24 sn (24 Aralık 2026 ölçümü)", 24_000, 0, false, { kararli: 20, arsivArandi: 20, yeniArandi: 5, okunan: 0, sn: [1, 1, 5] }],
    ["65 sn", 65_000, 0, false, { kararli: 20, arsivArandi: 20, yeniArandi: 20, okunan: 0, sn: [4.5, 4.5, 4.5] }],
    ["65 sn, soru başına iki karar_getir", 65_000, 2, false, { kararli: 20, arsivArandi: 20, yeniArandi: 4, okunan: 40, sn: [4.5, 11, 20] }],
    ["65 sn, iki karar_getir, beş soruda biri yıllı", 65_000, 2, true, { kararli: 20, arsivArandi: 16, yeniArandi: 8, okunan: 40, sn: [4.5, 11, 20] }],
  ])("ardışık 20 soru, arası %s: hepsinde arşivden karar okunur, hiçbir jeton boşa gitmez", async (_ad, araMs, okuma, yilli, beklenen) => {
    await sahneKur([...YARGITAYDAN(3), ...(yilli ? DANISTAYDAN("2022-05-10", "2023-03-01", "2023-09-20") : [])]);
    await bekciKur(5);
    const r = await ardisik(araMs, okuma, yilli);
    expect(r).toEqual(beklenen);
    expect(gidenler.filter((g) => g.ne !== "getir")).toHaveLength(r.arsivArandi + r.yeniArandi); // giden her aramanın yanıtını bekleyen vardı
  }, 120_000);
});

describe("idare hukuku konusu: arşivde yalnız Danıştay kararı var", () => {
  test.each([[0, "22.0", "23.0"], [1, "0.0", "1.0"]])("istenen yıllar Yargıtay arşivinden sonra (kovada %i jeton): tek arama jetonunu bekler, Danıştay kararları okunur", async (jeton, gitti, dondu) => {
    await sahneKur(DANISTAYDAN("2022-05-10", "2023-03-01", "2023-09-20"));
    await bekciKur(jeton);
    const { s, donus } = await bitir(sor({ yil_bas: 2022, yil_bit: 2023 }));
    expect(cizelge(donus)).toEqual([`${gitti} yeni kararlar`, `${dondu} yanıt`]);
    expect(mahkemeler(s)).toBe("Sayılan 3 karar: Danıştay 3.");
  });

  test.each([["imar planının iptali", 5], ["disiplin cezasının iptali", 0]])("%s (kovada %i jeton): mahkeme yazılmadan da Danıştay kararları okunur", async (konu, jeton) => {
    await sahneKur(DANISTAYDAN("2019-06-12", "2020-02-05", "2021-09-30"), konu);
    await bekciKur(jeton);
    const { s } = await bitir(sor({ konu }));
    expect(mahkemeler(s)).toBe("Sayılan 3 karar: Danıştay 2, Anayasa Mahkemesi 1."); // ilgisi ölçülmeyenlerden en çok üçü yazılır, sonucu ayrı olan önce
    expect(s.olculmeyen_kararlar!.veri!.kararlar.map((k) => k.kunye.mahkeme)).toEqual(["Danıştay", "Anayasa Mahkemesi", "Danıştay"]);
    // Ana liste boştur; jeton kalmadığı için aranamayan dönem varsa boşluk da kesin değildir.
    expect(s.sonuc_gruplari).toMatchObject({ durum: jeton === 0 ? "kismi" : "bos", neden: expect.stringContaining("metni okunan 2 karar gösterilmedi"), veri: { gruplar: [] } });
    expect(s.kapsam[0]).toMatch(/^Ana liste \(sonuc_gruplari\) boş: /);
    expect(s.kapsam.join(" ")).toContain("ayrıca arandı (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).");
  });

  test("kararlar Yargıtay arşivinin son gününden yeniyse yanıt yolu gösterir, o yolla okunur", async () => {
    const konu = "imar planının iptali";
    await sahneKur(DANISTAYDAN("2023-05-10", "2024-07-01", "2025-11-20"), konu);
    await bekciKur(5);
    const { s } = await bitir(sor({ konu }));
    expect(mahkemeler(s)).not.toContain("Danıştay 3");
    expect(s.kapsam.join(" ")).toContain("16 Aralık 2025 tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde yoktur.");
    const danistay = await bitir(sor({ konu, daire: "Danıştay" }));
    expect(mahkemeler(danistay.s)).toBe("Sayılan 3 karar: Danıştay 3.");
  });
});

describe("kaynak yalnız en yeni 100 künyeyi verir", () => {
  const YILLAR = { yil_bas: 2015, yil_bit: 2023 };
  const kapsam = (s: KarsiTezSonucu): string => s.kapsam.join("\n");

  test("arşivin döneminde daha çok karar varsa gelen künye sayısı ve en eski günü yazar, arşive eksik bakıldı der", async () => {
    await sahneKur([...kac(60, "danistay", "2019-06-12"), ...kac(60, "danistay", "2019-03-04"), ...kac(30, "yargitay", "2016-05-05")]);
    await bekciKur(5);
    const { s } = await bitir(sor(YILLAR));
    expect(kapsam(s)).toContain("Canlı kaynak 3 Kasım 2021 – 31 Aralık 2023 dönemi için 0 karar bildirdi");
    expect(kapsam(s)).toContain("Arşive eksik bakıldı: kaynak 150 karar bildirdi, yalnız en yeni 100 künye alındı (4 Mart 2019 – 2 Kasım 2021 dönemi)");
    expect(s.soylenemeyen.join(" ")).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    expect(s.canli.veri).toMatchObject({ toplam: 0, kunyeler: Array(5).fill({ karar_tarihi: "2019-06-12" }), not: expect.stringContaining("Künyelerin hepsi tarih_bas gününden eskidir") });
    // Öbür mahkemenin künyeleri listeye sığmadı: yanıt bunu ve yolunu yazar, o yolla okunur.
    expect(mahkemeler(s)).toBe("Sayılan 3 karar: Danıştay 2, Anayasa Mahkemesi 1.");
    expect(kapsam(s)).toContain("Metni okunan 37 karar gösterilmedi (37 karar ilgisi ölçülmeyen mahkemelerden)");
    expect(kapsam(s)).toMatch(/Yargıtay künyesi gelmedi: .*daire alanına Yargıtay yazın\./);
    expect(kapsam(s)).toContain("2018 ve öncesi için yil_bit alanına 2018 yazın; 4 Mart 2019 ve öncesindeki 2019 kararları için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2019-01-01, tarih_bit: 2019-03-04, boyut: 100).");
    const yargitay = await bitir(sor({ ...YILLAR, daire: "Yargıtay" }));
    expect(mahkemeler(yargitay.s)).toBe("Sayılan 30 karar: Yargıtay 30.");
    expect(kapsam(yargitay.s)).toContain("Kaynak 30 karar bildirdi, 30 künye alındı (en eskisi 5 Mayıs 2016).");
    expect([...yargitay.s.kapsam, ...yargitay.s.soylenemeyen].join(" ")).not.toMatch(/eksik bakıl|künyesi gelmedi/);
  });

  test("önerilen yıl aynı künyeleri değil daha eskilerini getirir", async () => {
    // En yeni 100 künye tek aydandır: 2021'i yeniden sormak onları bir daha getirirdi.
    await sahneKur([...kac(120, "yargitay", "2021-10-20"), ...kac(5, "yargitay", "2021-03-03"), ...kac(5, "yargitay", "2019-05-05")]);
    await bekciKur(5);
    const { s } = await bitir(sor());
    const [, yil, bas, bit] = /yalnız en yeni 100 künye alındı \(20 Ekim 2021 – 2 Kasım 2021 dönemi\), daha eskilerine bakılmadı\. \d+ ve öncesi için yil_bit alanına (\d+) yazın; .* \(tarih_bas: (\S+), tarih_bit: (\S+), boyut: 100\)\./.exec(kapsam(s))!;
    expect([yil, bas, bit]).toEqual(["2020", "2021-01-01", "2021-10-20"]);
    const eskiler = await bitir(sor({ yil_bit: Number(yil) }));
    expect(mahkemeler(eskiler.s)).toBe("Sayılan 7 karar: Yargıtay 5, Anayasa Mahkemesi 2.");
    expect(kapsam(eskiler.s)).not.toContain("eksik bakıldı");
  });

  test("ikinci arama jeton bulamadıysa «Danıştay kararı bildirmedi» denmez, dönemi yazar", async () => {
    await sahneKur([...YARGITAYDAN(3), ...DANISTAYDAN("2023-03-01", "2023-05-10", "2023-09-20")]);
    await bekciKur(1);
    const { s } = await bitir(sor({ yil_bas: 2020, yil_bit: 2023 }));
    expect(mahkemeler(s)).toBe("Sayılan 3 karar: Yargıtay 3.");
    expect(s.kapsam[s.kapsam.indexOf(mahkemeler(s)) + 1]).toBe("Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Aralık 2023 dönemi aranamadı; yalnız onlar için daire alanına Danıştay yazın.");
    expect(kapsam(s)).not.toContain("kararı bildirmedi");
    // Söylenen yolla okunur.
    expect(mahkemeler((await bitir(sor({ yil_bas: 2020, yil_bit: 2023, daire: "Danıştay" }))).s)).toBe("Sayılan 3 karar: Danıştay 3.");
  });

  test("tek arama arşivin günlerine bakıyorsa sınırı orada da yazar", async () => {
    await sahneKur(kac(120, "danistay", "2019-06-12"));
    await bekciKur(5);
    const { s } = await bitir(sor({ yil_bas: 2015, yil_bit: 2019 }));
    expect(kapsam(s)).toContain("Canlı kaynak 1 Ocak 2015 – 31 Aralık 2019 dönemi için 120 karar bildirdi");
    expect(kapsam(s)).toContain("Arşive eksik bakıldı: yalnız en yeni 100 künye alındı (12 Haziran 2019 – 31 Aralık 2019 dönemi), daha eskilerine bakılmadı. 2018 ve öncesi için yil_bit alanına 2018 yazın; ");
    expect(s.soylenemeyen.join(" ")).toContain("Arşive eksik bakıldığı için");
  });

  test("okuma sınırı iki mahkeme arasında bölünür", async () => {
    await sahneKur([...kac(60, "danistay", "2020-02-05"), ...kac(30, "yargitay", "2018-04-04")]);
    await bekciKur(5);
    const { s } = await bitir(sor(YILLAR));
    expect(mahkemeler(s)).toBe("Sayılan 22 karar: Yargıtay 19, Danıştay 2, Anayasa Mahkemesi 1.");
    expect(kapsam(s)).toContain("Kaynak 90 karar bildirdi, 90 künye alındı (en eskisi 4 Nisan 2018).");
    expect(kapsam(s)).not.toMatch(/eksik bakıldı|künyesi gelmedi|bildirmedi/);
    expect(s.soylenemeyen.join(" ")).toContain("Arşive eksik bakıldığı için"); // 90 künyenin 38'i okundu
  });
});
