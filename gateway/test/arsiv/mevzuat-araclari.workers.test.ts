// Arşivin mevzuat ve Resmî Gazete araçlarına bağlanması (Görev 12b): `mevzuat_ara` içerik araması, `mevzuat_getir` arşiv yedeği, `resmi_gazete_ara` arşiv fihristi ve RG read-through üreticisi.
// Workers çalışma zamanında, tamamen yerel.
//
// Burada SAHTE yalnız dışa açılan dikişler: bekçi (`ctx.bekci`; canlı kaynak çağrıları), gömme/Vectorize (`sahteBaglam`) ve zaman. D1 (sıcak), R2 (ham), KV (künye önbelleği) gerçek yerel
// (miniflare). Ağ yoktur (global `fetch` casusu bir güvencedir). Metinler sentetiktir; TCKN geçerli sağlama toplamlı SENTETİK bir sayıdır (`10000000146`).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { gecmisModulu } from "../../src/araclar/gecmis-modulu";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { TAM_METIN_IPUCU } from "../../src/araclar/ortak";
import { terimKesmeNotu } from "../../src/arsiv/ara";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { arsivMevzuatAra, ayniMevzuat, maddeAdresi, MEVZUAT_KOLU_UYARILARI } from "../../src/arsiv/mevzuat-kolu";
import { TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_GUN_ADI, TAKIP_SON_OZET_ADI } from "../../src/arsiv/takip";
import { vektorle } from "../../src/arsiv/vektor";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import { damgalar } from "../../src/dayanak/tarihce-oku";
import { GirdiHatasi, type FederasyonBaglami } from "../../src/federasyon";
import { MaddeDugumu, MevzuatKunye, type CagriSonucu, type Sonuc } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { yasakSozBul } from "../yardimci/yasak-sozler";
import { DB, ZAMAN, baglamEnv, durumYaz, eskiSeriKanunYaz, hataliDb, kanun, rgKalemiYaz, sahteBaglam, takibiGuncelle, temizle, yakinlikYaniti, yazBelge, KANUN_METNI } from "./sicak-ortak";

const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli: maskelenmezse sızıntı olurdu

// --- düzen -----------------------------------------------------------------------------------------------------------------

type BekciKaydi = { kova: string; istek: CagriIstegi };
class SahteBekci {
  cagrilar: BekciKaydi[] = [];
  /** `kaynak/islem` → yanıt. Tanımsızsa boş arama sonucu. */
  yanitlar = new Map<string, (istek: CagriIstegi) => CagriSonucu>();
  yanit(kaynak: string, islem: string, y: CagriSonucu | ((istek: CagriIstegi) => CagriSonucu)): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });
  kaynaga(kaynak: string, islem?: string): CagriIstegi[] {
    return this.cagrilar.map((c) => c.istek).filter((i) => i.kaynak === kaynak && (islem === undefined || i.islem === islem));
  }
}
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const hata = (sebep: string): CagriSonucu => ({ tamam: false, sebep: sebep as never });

let beklenmeyen: string[];
const bekleyenler: Promise<unknown>[] = [];
const ab = sahteBaglam();

/** KV testler arasında kalır: önceki okumanın kanunu yanıt önbelleğinden (`y…`) gelip canlının yerine geçmesin. */
async function yanitOnbelleginiBosalt(): Promise<void> {
  await Promise.all(bekleyenler.splice(0));
  for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
}

beforeEach(async () => {
  beklenmeyen = [];
  await temizle();
  await takibiGuncelle();
  await yanitOnbelleginiBosalt();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    beklenmeyen.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  vi.restoreAllMocks();
  expect(beklenmeyen).toEqual([]);
});

/** Üretimdeki gibi: gerçek `env`, sahte bekçi, sahte saat dikişi (50 sn zamanlayıcı kurulmaz), `arkaPlan` sözleri toplanır. */
function baglam(bekci: SahteBekci, ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami {
  return {
    env,
    manifestler: aktifJson,
    bekci: bekci.ucu,
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv: ab,
    ...ek,
  };
}

/** Canlı Bedesten mevzuat künyesi (gerçek biçim: `tr_uri` dolu, tertip metin). */
const canliKanun = (no: string, id: string, ad: string, ozel: Record<string, unknown> = {}): MevzuatKunye =>
  MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${id}`,
    mevzuat_no: no,
    ad,
    tur: "Kanun",
    tertip: "5",
    rg_tarihi: "2011-02-04",
    rg_sayisi: "27836",
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`,
    tr_uri: `tr://kanun/${no}`,
    ...ozel,
  });

const IKI_KANUN = [
  "TÜRK BORÇLAR KANUNU",
  "MADDE 1 – Kiracı kira bedelini ödemekle yükümlüdür.",
  "MADDE 2 – Kiralayan kiralananı sözleşmede belirtilen tarihte teslim eder.",
  "MADDE 3 – Kira süresi sona erince kiralanan tahliye edilir.",
].join("\n");

/** Kenar başlıkları kaynaktaki yerinde (tohum böyle yazar; TBK m.343-345'ten kısaltılmış). */
const KENAR_BASLIKLI = [
  "E. Kira bedeli\nI. Genel olarak2\nMADDE 343 - Kiracı aleyhine değişiklik yapılamaz.",
  "II. Belirlenmesi[3][4]\nMADDE 344 - Tarafların anlaşmaları geçerlidir.",
  "III. Dava açma süresi\nMADDE 345 - Kiranın tespiti her zaman istenebilir.",
];

// --- mevzuat_ara -----------------------------------------------------------------------------------------------------------

describe("mevzuat_ara içerik araması (Görev 12b)", () => {
  test("mevzuat_ara_ad_eslesmezse_icerik: ad araması boşsa arşivin madde araması çalışır ve eslesen_maddeler dolar", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN); // sıcak: tr://kanun/6098 (tertip 5)
    const bekci = new SahteBekci(); // canlı: bedesten boş döner

    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle" });

    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sonuclar).toHaveLength(1);
    const k = zarf.sonuclar[0] as MevzuatKunye;
    expect(k).toMatchObject({ tip: "mevzuat", mevzuat_no: "6098", kaynak_kolu: "arsiv_sicak", tamlik: "tam", alinma_zamani: ZAMAN });
    expect(k.arsiv_skoru).toBeGreaterThan(0);
    expect(k.eslesen_maddeler).toBeDefined();
    expect(k.eslesen_maddeler![0]).toMatchObject({ madde_no: "1", tr_uri: "tr://kanun/6098/m1" });
    expect(k.eslesen_maddeler![0]!.alinti).toContain("Kiracı kira bedelini");
    expect(k.eslesen_maddeler![0]!.skor).toBeGreaterThan(0);
    // canlı arama yanıt verdi, takip güncel: metin eskimiş sayılmaz, yalnız nereden geldiği söylenir
    expect(zarf.uyari).toEqual([]);
    expect(zarf.agent_action_hint).toBe("auto_proceed");
    expect(zarf.sorgu_yorumu.notlar).toContain("arşiv içerik araması: 1 mevzuat (0 canlı kayıtla eşleşti, 1 yalnız arşivde; yalnız arşivdekileri canlı arama getirmedi)");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 1 });
    expect(zarf.kaynak.split(",")).toContain("arsiv");
    expect(Zarf.safeParse(zarf).success).toBe(true);
    // Bedesten'de önce adlar, sonra belge metinleri
    expect(bekci.kaynaga("bedesten", "mevzuat_ara").map((c) => c.govde)).toMatchObject([{ ad: "kira bedelini ödemekle" }, { phrase: "kira bedelini ödemekle" }]);
    expect(bekci.kaynaga("mevzuat_gov")).toEqual([]); // arşiv sonuç verdi: ortak kovaya istek gitmez (Tur 7 O)
  });

  test("aranan söz yalnız kenar başlığındaysa o madde bulunur; alıntı başlığı ve maddeyi gösterir (Tur 6 B)", async () => {
    await yazBelge(ab, kanun("6098"), KENAR_BASLIKLI.join("\n\n"));
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "bedelin belirlenmesi" });
    const [isabet] = (zarf.sonuclar[0] as MevzuatKunye).eslesen_maddeler!;
    expect(isabet).toMatchObject({ madde_no: "344", tr_uri: "tr://kanun/6098/m344", alinti: "II. Belirlenmesi[3][4] MADDE 344 - Tarafların anlaşmaları geçerlidir." });
  });

  test("eşleşen önekli maddenin adresi aynı maddeyi açar (Tur 5 H1)", async () => {
    const satirlar = ["MADDE 1 – Bir.", "MADDE 3 – Üç.", "Geçici Madde 3 – Derdest davalarda eski usul uygulanır.", "MADDE 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür."];
    await yazBelge(ab, kanun("6098"), satirlar.join("\n"));
    const ara = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "derdest davalarda eski usul" });
    const [isabet] = (ara.sonuclar[0] as MevzuatKunye).eslesen_maddeler!;
    expect(isabet).toMatchObject({ madde_no: "gecici_3", tr_uri: "tr://kanun/6098/gecici-m3" });
    const z = await mevzuatGetirZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("http_503"))), { tr_uri: isabet!.tr_uri!, depth: "full" });
    expect([z.belgeler[0]!.metin, z.sorgu_yorumu.maddeler]).toEqual([satirlar[2], ["geçici 3"]]);
  });

  test("icerik_true_her_zaman_calisir: canlı ad araması eşleşse bile madde araması yapılır; dedupe canlıyı tutar", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const canli = canliKanun("6098", "104383", "Türk Borçlar Kanunu");
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canli]));

    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", icerik: true });

    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sonuclar).toHaveLength(1); // aynı kanun tek kayıt
    const k = zarf.sonuclar[0] as MevzuatKunye;
    expect(k).toMatchObject({ kimlik: "bedesten_mevzuat:104383", kaynak: "bedesten", kaynak_kolu: "canli", alinma_zamani: ZAMAN }); // CANLI künye kazandı
    expect(k.resmi_link).toBe("https://mevzuat.adalet.gov.tr/mevzuat/104383"); // canlı künye alanları korundu
    expect(k.eslesen_maddeler?.[0]).toMatchObject({ madde_no: "1", tr_uri: "tr://kanun/6098/m1" });
    expect(zarf.uyari).not.toContain("bayat_veri"); // canlı kopya var: bayat değil
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "tamam" });
  });

  test("eslesen_maddeler varsa TEK not alıntının arşiv kopyasından olduğunu ve alınma tarihini söyler; canlı künyenin kaynak_kolu değişmez", async () => {
    const alintiNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("eslesen_maddeler"));
    await yazBelge(ab, kanun("6098"), IKI_KANUN); // ZAMAN: 2027-01-20
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canliKanun("6098", "104383", "Türk Borçlar Kanunu")]));
    const g = { ifade: "kira bedelini ödemekle", icerik: true };

    const tek = await mevzuatAraZarfi(baglam(bekci), g);
    expect((tek.sonuclar[0] as MevzuatKunye).kaynak_kolu).toBe("canli");
    expect(alintiNotlari(tek)).toEqual(["eslesen_maddeler alıntıları arşiv kopyasındandır (alınma tarihi 2027-01-20); yürürlükteki metin için mevzuat_getir(tr_uri: tr://kanun/6098/m1, depth: full)"]);

    // İkinci kanun yalnız arşivde ve daha önce alınmış: yine tek not, tarih aralığıyla.
    await yazBelge(ab, kanun("6570"), IKI_KANUN, { alinma_zamani: "2026-12-21T10:00:00.000+03:00" });
    const iki = await mevzuatAraZarfi(baglam(bekci), g);
    expect(iki.sonuclar).toHaveLength(2);
    expect(alintiNotlari(iki)).toEqual(["eslesen_maddeler alıntıları arşiv kopyasındandır (alınma tarihi 2026-12-21 – 2027-01-20); yürürlükteki metin için mevzuat_getir(tr_uri: tr://kanun/6098/m1, depth: full)"]);

    expect(alintiNotlari(await mevzuatAraZarfi(baglam(bekci), { ifade: "borçlar kanunu" }))).toEqual([]); // alıntı yok, not da yok
  });

  describe("arşivden okunan mevzuat: bayat_veri metnin yaşına değil, gece takibinin onda ne gördüğüne bakar (27 Aralık 2026 kararı)", () => {
    const saat = { simdi: () => Date.parse("2026-12-27T12:00:00+03:00"), bekle: () => new Promise<void>(() => undefined) };
    /** Tohumdan yüklenmiş, 15 Aralık günlü metin: canlıdaki kanunların çoğu böyledir. */
    const TOHUM = { kaynak_kolu: "arsiv_tohum", kaynak_veri: JSON.stringify({ goruntu_tarihi: "2026-12-15" }) } as const;
    const BAS = "arşiv metinlerinin güncelliği: ";
    const IZLENEN = "; yalnız kanunla yapılan değişiklik izlenir, Anayasa Mahkemesi iptalleri izlenmez";
    /** Takibin «görmedi» sözü; `istisna`: ayraç içindeki ek. */
    const GORMEDI = (gun = "2026-12-26", istisna = "") => `Resmî Gazete takibi ${gun} gününe kadar bekleyen değişiklik görmedi${istisna === "" ? "" : ` (${istisna})`}${IZLENEN}`;
    const GUNCEL = BAS + GORMEDI();
    type Kurulum = { metin?: Parameters<typeof yazBelge>[3]; sonGun?: string | null; bekleyen?: unknown; hatalar?: unknown; ozet?: unknown; basliklar?: Record<string, string>; ifade?: string; arsiv?: typeof ab; canli?: MevzuatKunye; yalnizArsiv?: { yanit: CagriSonucu; yazi?: string } };
    /** `yalnizArsiv`: canlı aramanın yanıtı (kanunu getirmez) ve arşivdeki metin; o zaman arşiv aramasının notu da döner. `basliklar`: arşivdeki Resmî Gazete kalemleri. */
    const dene = async ({ metin = TOHUM, sonGun = "2026-12-26", bekleyen, hatalar, ozet, basliklar = {}, ifade = "kira bedeli", arsiv = ab, canli = canliKanun("6098", "104383", "Türk Borçlar Kanunu"), yalnizArsiv }: Kurulum = {}) => {
      await temizle();
      const { mevzuat_no, ad, tur } = canli;
      await yazBelge(ab, tur === "Kanun" ? kanun(mevzuat_no, { ad }) : canli, yalnizArsiv?.yazi ?? IKI_KANUN, metin);
      for (const [id, baslik] of Object.entries(basliklar)) await rgKalemiYaz(id, baslik);
      if (sonGun !== null) await durumYaz(TAKIP_SON_GUN_ADI, JSON.stringify({ gun: sonGun }));
      if (bekleyen !== undefined) await durumYaz(TAKIP_BEKLEYEN_ADI, JSON.stringify(Array.isArray(bekleyen) ? { liste: bekleyen } : bekleyen));
      if (ozet !== undefined) await durumYaz(TAKIP_SON_OZET_ADI, JSON.stringify(ozet));
      if (hatalar !== undefined) await durumYaz(TAKIP_HATALAR_ADI, typeof hatalar === "string" ? hatalar : JSON.stringify(hatalar));
      const z = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", yalnizArsiv?.yanit ?? arama([canli])), { saat, arsiv }), { ifade, icerik: true });
      expect(z.sonuclar).toMatchObject([{ kaynak_kolu: yalnizArsiv === undefined ? "canli" : "arsiv_tohum" }]);
      expect(z.agent_action_hint).toBe(z.uyari.length === 0 ? "auto_proceed" : "proceed_with_caveat");
      const notlar = z.sorgu_yorumu.notlar.filter((n) => /güncelliği|takibi|kısmi|güncel olmayabilir|eski olabilir/u.test(n) || (yalnizArsiv !== undefined && /^(arşiv içerik araması: |eşleşen bölüm madde dışı)/u.test(n)));
      expect(yasakSozBul(notlar.join("\n"))).toEqual([]);
      return { uyari: yalnizArsiv === undefined ? z.uyari : z.uyari.filter((u) => u === "bayat_veri"), notlar }; // canlının boş yanıtı kendi uyarılarını da getirir
    };
    const uyarili = (...sozler: string[]) => ({ uyari: ["bayat_veri"], notlar: [BAS + sozler.join("; ")] });
    const uyarisiz = (not = GUNCEL) => ({ uyari: [], notlar: [not] });
    const aday = (id: string, hedefler: unknown[], ek: Record<string, unknown> = {}) => ({ id, gun: "2026-12-24", grup: "kanun", durum: "hazir", turler: [], hedefler, tekrar: [], bulundu: false, bul: 0, ...ek });
    /** Metni okunmuş kanun: hedefleri tamdır. */
    const okunmus = (id: string, hedefler: unknown[], ek: Record<string, unknown> = {}) => aday(id, hedefler, { okundu: true, ...ek });
    /** Gece takibinin, metni daha okunmamış kanun için kurduğu kayıt. */
    const okunmamis = (id: string, baslik: string, ek: Record<string, unknown> = {}) => aday(id, [{ t: "ad", ad: baslik }, { t: "metin", kalem: { baslik } }], ek);
    const kararname = (no: string, tur: "KHK" | "CB_KARARNAME" | "Tüzük", ad: string) => canliKanun(no, `9${no}`, ad, { tur, tertip: null, tr_uri: null });
    const KHK = kararname("375", "KHK", "375 SAYILI KANUN HÜKMÜNDE KARARNAME");
    const CBK = kararname("1", "CB_KARARNAME", "CUMHURBAŞKANLIĞI TEŞKİLATI HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ");

    test("tohum günlü metin, güncel takip: uyarı yok, takibin nereye kadar baktığı ve neyi izlemediği tek notta yazar", async () => {
      expect(await dene()).toEqual(uyarisiz());
      expect(await dene({ metin: { alinma_zamani: "2026-12-27T09:00:00.000+03:00" } })).toEqual(uyarisiz());
      expect(await dene({ ifade: "borçlar kanunu", sonGun: null })).toEqual({ uyari: [], notlar: [] }); // alıntı yok: künye canlınındır
    });

    test("takip 3 günden çok gerideyse uyarı (mevzuat_takip ile aynı eşik); az gerideyse kaç gün olduğu yazar", async () => {
      expect(await dene({ sonGun: "2026-12-24" })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-24", "3 gün geride")));
      expect(await dene({ sonGun: "2026-12-23" })).toEqual(uyarili("Resmî Gazete takibi 4 gün geride (son bakılan gün 2026-12-23), metinler o günden sonra değişmiş olabilir"));
    });

    test("takip hiç koşmamış ya da durumu okunamıyor: uyarı ve neden", async () => {
      expect(await dene({ sonGun: null })).toEqual(uyarili("Resmî Gazete takibi bu arşivde daha hiçbir günü tamamlamadı, metinler sonradan değişmiş olabilir"));
      const OKUNAMADI = uyarili("Resmî Gazete takibinin durumu okunamadı, metinler sonradan değişmiş olabilir");
      expect(await dene({ hatalar: "bozuk{" })).toEqual(OKUNAMADI);
      for (const bekleyen of [null, { liste: "bozuk" }, {}]) expect(await dene({ bekleyen }), JSON.stringify(bekleyen)).toEqual(OKUNAMADI); // kuyruk boş sayılmaz
      expect(await dene({ hatalar: "[]" })).toEqual(OKUNAMADI);
      expect(await dene({ arsiv: sahteBaglam({ env: baglamEnv(hataliDb(DB, /is_durumu/).db) }) })).toEqual(OKUNAMADI);
      // Yanıt vermeyen okuma aramayı en çok 1 saniye bekletir.
      const asili = new Proxy(DB, {
        get(hedef, ad) {
          if (ad === "prepare") return (sql: string) => (sql.includes("is_durumu") ? { bind: () => ({ all: () => new Promise(() => undefined) }) } : hedef.prepare(sql));
          const deger: unknown = Reflect.get(hedef, ad);
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      });
      const basla = Date.now();
      expect(await dene({ arsiv: sahteBaglam({ env: baglamEnv(asili) }) })).toEqual(OKUNAMADI);
      expect(Date.now() - basla).toBeLessThan(3_000);
    });

    const BEKLIYOR = (ne: string, adres = "tr://rg/2026-12-24/1", neyi = "6098 sayılı Kanunu") => `${neyi} ${ne} (${adres}) değiştiriyor görünüyor, arşivdeki metin değişikliği daha taşımayabilir`;

    test("kanun kuyrukta: numarasıyla, adıyla ya da yeniden denenecekler arasında; not değiştiren kanunu ve kalemi söyler", async () => {
      expect(await dene({ bekleyen: [aday("rg:20261224-1", [{ t: "no", no: "6098" }], { kanun_no: "7599" })] })).toEqual(uyarili(BEKLIYOR("7599 sayılı Kanun")));
      expect(await dene({ bekleyen: [aday("rg:20261224M2-5", [{ t: "ad", ad: "Türk Borçlar Kanunu", r: "temel" }])] })).toEqual(uyarili(BEKLIYOR("2026-12-24 günlü düzenleme", "tr://rg/2026-12-24/M2/5")));
      expect((await dene({ bekleyen: [aday("rg:20261224-1", [], { tekrar: [{ t: "no", no: "6098" }] })] })).uyari).toEqual(["bayat_veri"]);
      // Başka kanun ve aynı numaralı KHK bu kanun değildir.
      expect(await dene({ bekleyen: [okunmus("rg:20261224-1", [{ t: "no", no: "4857" }]), okunmus("rg:20261224-2", [{ t: "no", no: "6098", g: "khk" }])] })).toEqual(uyarisiz());
    });

    describe("değiştirdiği kanunlar daha okunmamış yeni kanun", () => {
      const OKUNMADI = (...kalemler: string[]) => `hangi kanunları değiştirdiği daha okunmamış yeni kanun: ${kalemler.join(", ")}`;

      test.each([
        "7599 Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun",
        "İş Kanunu ve Türk Borçlar Kanununda Değişiklik Yapılmasına Dair Kanun",
        "İş Kanunu, Türk Borçlar Kanunu ve Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun",
        "11/1/2011 Tarihli ve 6098 Sayılı Türk Borçlar Kanununda ve Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun",
      ])("başlığı alıntılanan kanunun adını taşıyorsa kanun bekliyordur (%s)", async (baslik) => {
        expect(await dene({ bekleyen: [okunmamis("rg:20261224-1", baslik, { kanun_no: "7599" })] })).toEqual(uyarili(BEKLIYOR("7599 sayılı Kanun")));
        expect((await dene({ bekleyen: [okunmamis("rg:20261224-1", baslik, { kanun_no: "7599" })], yalnizArsiv: { yanit: arama([]) } })).uyari).toEqual(["bayat_veri"]);
      });

      test("başlık değişikliği söylemiyorsa da (madde kaldıran kanun) adı geçen kanun bekliyordur", async () => {
        const kalem = aday("rg:20261224-1", [{ t: "ad", ad: "Türk Borçlar Kanununun 344 üncü Maddesinin Yürürlükten Kaldırılmasına Dair Kanun" }]);
        expect(await dene({ bekleyen: [kalem] })).toEqual(uyarili(BEKLIYOR("2026-12-24 günlü düzenleme")));
      });

      test("başlığı bu kanunu anmıyorsa da uyarı düşer, not hangi kanunun okunmadığını söyler", async () => {
        const iki = [okunmamis("rg:20261224-1", "7599 Yenilenebilir Enerji Kaynakları Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", { kanun_no: "7599" }), okunmamis("rg:20261225-2", "Deniz Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", { gun: "2026-12-25" })];
        expect(await dene({ bekleyen: iki.slice(0, 1) })).toEqual(uyarili(OKUNMADI("7599 sayılı Kanun (tr://rg/2026-12-24/1)")));
        expect(await dene({ bekleyen: iki })).toEqual(uyarili(OKUNMADI("7599 sayılı Kanun (tr://rg/2026-12-24/1)", "2026-12-25 günlü düzenleme (tr://rg/2026-12-25/2)")));
        // Metin kalemden iki hafta sonra yeniden okunmuş: değişiklik varsa taşır.
        expect(await dene({ bekleyen: [okunmamis("rg:20261205-1", "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", { gun: "2026-12-05" })], metin: { alinma_zamani: "2026-12-22T09:00:00.000+03:00" } })).toEqual(uyarisiz());
      });

      describe("metni okunamayan kanun haftalarca her aramada uyarı düşürmez, numarası ve adresiyle nota iner", () => {
        const [ID, TORBA] = ["rg:20261210-1", "7599 Örnek Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"];
        const NEREDE = "7599 sayılı Kanun (tr://rg/2026-12-10/1)";
        const kanunu = (okunamadi: unknown, baslik = TORBA) => okunmamis(ID, baslik, { gun: "2026-12-10", kanun_no: "7599", okunamadi });
        const NOTTA = (...kalemler: string[]) => uyarisiz(BAS + GORMEDI("2026-12-26", `metni okunamayan, hangi kanunları değiştirdiği bilinmeyen kanun: ${kalemler.join(", ")}`));
        const hatalar = { bulunamayan: [{ id: ID, gun: "2026-12-10", metin: true }] };

        test("süre yayımdan değil metnin okunamadığı ilk geceden sayılır: 14 gün", async () => {
          expect(await dene({ hatalar, bekleyen: [kanunu({ ilk: "2026-12-13" })] })).toEqual(NOTTA(NEREDE));
          expect(await dene({ hatalar, bekleyen: [kanunu({ ilk: "2026-12-14" })] })).toEqual(uyarili(OKUNMADI(NEREDE)));
          expect(await dene({ hatalar, bekleyen: [kanunu(undefined)] })).toEqual(uyarili(OKUNMADI(NEREDE))); // hiç denenmemiş ya da eski biçimli kayıt
          for (const bozuk of [{ ilk: 5 }, { ilk: "2026-13-45" }, "x", null]) expect((await dene({ bekleyen: [kanunu(bozuk)] })).uyari, JSON.stringify(bozuk)).toEqual(["bayat_veri"]);
        });

        test("kaynak hatası yüzünden okunamayanda 60 gün", async () => {
          expect(await dene({ bekleyen: [kanunu({ ilk: "2026-10-28", kaynak: true })] })).toEqual(NOTTA(NEREDE));
          expect(await dene({ bekleyen: [kanunu({ ilk: "2026-10-29", kaynak: true })] })).toEqual(uyarili(OKUNMADI(NEREDE)));
        });

        test("başlığında adı geçen kanun uyarmayı sürdürür", async () => {
          const baslik = "7599 Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
          expect(await dene({ bekleyen: [kanunu({ ilk: "2026-12-11" }, baslik)] })).toEqual(uyarili(BEKLIYOR("7599 sayılı Kanun", "tr://rg/2026-12-10/1")));
        });

        test("yanında yeni okunmamış kanun varsa ikisi de uyarıda yazar", async () => {
          const yeni = okunmamis("rg:20261224-1", TORBA.replace("7599", "7600"), { kanun_no: "7600" });
          expect(await dene({ bekleyen: [kanunu({ ilk: "2026-12-11" }), yeni] })).toEqual(uyarili(OKUNMADI(NEREDE, "7600 sayılı Kanun (tr://rg/2026-12-24/1)")));
        });
      });

      test("metni okunamayıp bırakılan kanun da öyledir; yeni kanunun kendisi de bulununca (kuyruktan çıkınca) yalnız notta sayılır", async () => {
        const [TORBA, IS] = ["7599 Örnek Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "7599 Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"];
        const [id, ek] = ["rg:20261224-1", { kanun_no: "7599" }];
        const hatalar = { bulunamayan: [{ id, gun: "2026-12-24" }] };
        const sirada = (baslik: string, hedefler: unknown[] = [], x = {}) => [aday(id, [{ t: "ad", ad: baslik }, ...hedefler], { ...ek, ...x })];
        expect(await dene({ hatalar, basliklar: { [id]: TORBA }, bekleyen: sirada(TORBA) })).toEqual(uyarili(OKUNMADI("7599 sayılı Kanun (tr://rg/2026-12-24/1)")));
        expect(await dene({ hatalar, basliklar: { [id]: IS }, bekleyen: sirada(IS) })).toEqual(uyarili(BEKLIYOR("7599 sayılı Kanun")));
        const SAYILIR = uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun: 1"));
        // Metni okunmuş, değiştirdiklerinden biri bulunamamış: öbürleri belli, kalem haftalarca kuyrukta kalır.
        expect(await dene({ hatalar, basliklar: { [id]: TORBA }, bekleyen: sirada(TORBA, [{ t: "no", no: "4857" }], { okundu: true }) })).toEqual(SAYILIR);
        expect(await dene({ hatalar, basliklar: { [id]: TORBA }, bekleyen: sirada(TORBA, [], { taranan: ["kanun:4857"] }) })).toEqual(SAYILIR);
        expect(await dene({ hatalar, basliklar: { [id]: TORBA } })).toEqual(SAYILIR);
        expect(await dene({ hatalar: { bulunamayan: [{ id, gun: "2026-12-24", kendi: true }] }, basliklar: { [id]: TORBA }, bekleyen: sirada(TORBA, [], { okundu: true }) })).toEqual(uyarisiz());
      });

      test("başlığında numara da geçen torbanın metni okunmadıysa numaralı hedefi onu okunmuş saymaz", async () => {
        const ad = "Askerlik Kanunu ile Diğer Bazı Kanunlarda ve 663 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun";
        const [id, no663] = ["rg:20261224-1", { t: "no", no: "663", g: "khk" }];
        const kayip = { hatalar: { bulunamayan: [{ id, gun: "2026-12-24" }] }, basliklar: { [id]: ad } };
        const sirada = (ek = {}) => [aday(id, [{ t: "ad", ad, no: "7601" }, no663], { kanun_no: "7601", ...ek })];
        const beklenen = uyarili(OKUNMADI("7601 sayılı Kanun (tr://rg/2026-12-24/1)"));
        expect(await dene({ ...kayip, bekleyen: sirada() })).toEqual(beklenen);
        expect(await dene({ bekleyen: sirada() })).toEqual(beklenen);
        expect(await dene({ bekleyen: sirada({ hedefler: [{ t: "ad", ad, no: "7601" }], tekrar: [no663] }) })).toEqual(beklenen);
        expect(await dene({ bekleyen: sirada({ okundu: true }) })).toEqual(uyarisiz());
      });

      test("adında «değişiklik» geçmeyen kanun da okunmadıysa söylenir; okunduysa ve bir şey değiştirmiyorsa söylenmez", async () => {
        const id = "rg:20261224-1";
        const iklim = (ek = {}) => [aday(id, [{ t: "ad", ad: "İklim Kanunu", no: "7600" }], ek)];
        const kendi = { hatalar: { bulunamayan: [{ id, gun: "2026-12-24", kendi: true }] }, basliklar: { [id]: "7600 İklim Kanunu" } }; // üç aramada bulunamadı
        for (const ek of [{}, kendi]) {
          expect(await dene({ ...ek, bekleyen: iklim() })).toEqual(uyarili(OKUNMADI("7600 sayılı Kanun (tr://rg/2026-12-24/1)")));
          expect(await dene({ ...ek, bekleyen: iklim({ okundu: true }) })).toEqual(uyarisiz());
          expect(await dene({ ...ek, bekleyen: iklim({ taranan: ["kanun:4857"] }) })).toEqual(uyarisiz());
        }
        expect(await dene({ bekleyen: iklim({ okundu: "evet" }) })).toMatchObject({ uyari: ["bayat_veri"] }); // yalnız `true` okunmuş demektir
      });

      test.each([
        "Türkiye Cumhuriyeti Hükümeti ile Örnek Devleti Hükümeti Arasında Hava Ulaştırma Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun",
        "Örnek Anlaşmada Değişiklik Yapılmasına Dair Protokolün Onaylanmasının Uygun Bulunmasına Dair Kanun",
        "2027 Yılı Merkezî Yönetim Bütçe Kanunu",
        "2025 Yılı Merkezî Yönetim Kesin Hesap Kanunu",
        "Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun", // değiştirdiği tek kanun yenilendi, kendisi kaynakta aranıyor
      ])("başka kanunu değiştirmesi beklenmeyen ya da değiştirdiğini adı söyleyen kanun okunmasa da uyarı düşürmez: %s", async (ad) => {
        expect(await dene({ bekleyen: [aday("rg:20261224-1", [{ t: "ad", ad, no: "7602" }])] })).toEqual(uyarisiz());
      });

      test("adı tek kanunu söylüyor ama o kanun bulunamayıp bırakılmış, metin de okunmamışsa uyarı düşer", async () => {
        const [id, ad] = ["rg:20261224-1", "Örnek Kanununda Değişiklik Yapılmasına Dair Kanun"];
        const kayip = { hatalar: { bulunamayan: [{ id, gun: "2026-12-24" }] }, basliklar: { [id]: ad } };
        const sirada = (ek = {}) => [aday(id, [{ t: "ad", ad, no: "7602" }], ek)];
        expect(await dene({ ...kayip, bekleyen: sirada() })).toEqual(uyarili(OKUNMADI("7602 sayılı Kanun (tr://rg/2026-12-24/1)")));
        expect(await dene({ ...kayip, bekleyen: sirada({ okundu: true }) })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun: 1")));
      });

      test("istisna adın bir parçasını taşıyan torba uyarı düşürür", async () => {
        for (const ad of ["2027 Yılı Merkezî Yönetim Bütçe Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "Örnek Anlaşmanın Onaylanmasının Uygun Bulunduğuna Dair Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"]) {
          expect(await dene({ bekleyen: [aday("rg:20261224-1", [{ t: "ad", ad, no: "7602" }])] }), ad).toEqual(uyarili(OKUNMADI("7602 sayılı Kanun (tr://rg/2026-12-24/1)")));
        }
      });

      test("ilgisi olmayan kalemler uyarı düşürmez: yönetmelik, tebliğ, metni okunmuş kanun, adı belli başka kanun", async () => {
        const ilgisiz = [
          aday("rg:20261224-1", [{ t: "ad", ad: "Türk Borçlar Kanunu Uygulama Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik" }, { t: "ad", ad: "Türk Borçlar Kanunu Uygulama Yönetmeliği", r: "temel" }], { grup: "yonetmelik" }),
          aday("rg:20261224-2", [{ t: "ad", ad: "Türk Borçlar Kanunu Genel Tebliği" }], { grup: "teblig" }),
          aday("rg:20261224-3", [{ t: "ad", ad: "Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" }, { t: "no", no: "4857" }], { taranan: ["kanun:6098", "kanun:4857"] }), // 6098 yenilendi, sırada yalnız 4857 var
          aday("rg:20261224-4", [{ t: "ad", ad: "Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun" }, { t: "ad", ad: "Türk Ceza Kanunu", r: "temel" }]),
        ];
        expect(await dene({ bekleyen: ilgisiz })).toEqual(uyarisiz());
      });
    });

    test("kanun işlenemeyenler arasında: metin sonradan yenilendiyse uyarı düşmez, kaynağın geç işlediği 90 gün notta kalır", async () => {
      const disarida = { disarida: [{ id: "rg:20261205-1", gun: "2026-12-05", nolar: ["5237", "6098"] }] };
      expect(await dene({ hatalar: disarida })).toEqual(uyarili("6098 sayılı Kanunu 2026-12-05 günlü düzenleme (tr://rg/2026-12-05/1) anıyor, değiştirip değiştirmediğine bakılamadı"));
      expect(await dene({ hatalar: disarida, metin: { alinma_zamani: "2026-12-22T09:00:00.000+03:00" } })).toEqual(uyarisiz());

      await temizle();
      await yazBelge(ab, kanun("6098"), IKI_KANUN, TOHUM);
      const sha = [...(await damgalar(ab, ["tr://kanun/6098"])).values()][0]!.sha;
      expect(sha).not.toBe("");
      const islenmeyen = (ozet: string, gun = "2026-12-02") => ({ islenmeyen: [{ id: `rg:${gun.replaceAll("-", "")}-1`, gun, no: "6098", sha: ozet }] });
      expect(await dene({ hatalar: islenmeyen(sha) })).toEqual(uyarili("6098 sayılı Kanunu 2026-12-02 günlü düzenleme (tr://rg/2026-12-02/1) değiştiriyor görünüyor, kaynak değişikliği metne işlemedi"));
      // Metin başka bir kanun yüzünden de yenilenmiş olabilir.
      for (const gun of ["2026-12-02", "2026-09-28"]) {
        expect(await dene({ hatalar: islenmeyen("eski-metnin-ozeti", gun) }), gun).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", `kaynağın geç işlediği, metinde olup olmadığına bakılmayan değişiklik: 6098 sayılı Kanun (tr://rg/${gun}/1)`)));
      }
      expect(await dene({ hatalar: islenmeyen("eski-metnin-ozeti", "2026-09-27") })).toEqual(uyarisiz());
    });

    test("değişikliğin metne işlenip işlenmediği anlaşılamayan mevzuat için «görmedi» denmez; metin sonradan yenilense de", async () => {
      const kayit = { id: "rg:20261202-1", gun: "2026-12-02", acilis: "2026-12-20", no: "1", sha: "a".repeat(64), g: "cbk", degistiren: "191" };
      const anlasilamayan = [kayit];
      const beklenen = uyarili(`${kayit.no} sayılı CBK'yı 2026-12-02 günlü düzenleme (tr://rg/2026-12-02/1) değiştiriyor görünüyor, değişikliğin metne işlenip işlenmediği anlaşılamadı`);
      expect(await dene({ canli: CBK, hatalar: { anlasilamayan } })).toEqual(beklenen);
      expect(JSON.stringify(beklenen)).not.toContain("görmedi");
      // aynı numaralı kanunu ve KHK'yı ilgilendirmez
      expect(await dene({ hatalar: { anlasilamayan: [{ ...kayit, no: "6098" }] } })).toEqual(uyarisiz());
      expect(await dene({ hatalar: { anlasilamayan: [{ ...kayit, no: "6098", g: undefined }] } })).toEqual(uyarili("6098 sayılı Kanunu 2026-12-02 günlü düzenleme (tr://rg/2026-12-02/1) değiştiriyor görünüyor, değişikliğin metne işlenip işlenmediği anlaşılamadı"));
    });

    describe("işlenip işlenmediği anlaşılamayan değişikliğin kaydı kalıcıdır: açıldığı günden 14 gün sonra uyarı değil nottur", () => {
      const kayit = (ek: Record<string, unknown> = {}) => ({ id: "rg:20261113-1", gun: "2026-11-13", acilis: "2026-12-13", no: "1", sha: "a".repeat(64), g: "cbk", degistiren: "191", ...ek });
      const ANLASILAMADI = (nerede: string) => `değişikliğin metne işlenip işlenmediği anlaşılamadı: ${nerede}`;
      const BAKTI = (istisna = "") => GORMEDI("2026-12-26", istisna).replace("kadar bekleyen değişiklik görmedi", "kadar baktı");

      test("uyarı ilk 14 gündür; sonra belge adresiyle nota iner, onun için «görmedi» yine denmez", async () => {
        const nota = await dene({ canli: CBK, hatalar: { anlasilamayan: [kayit()] } });
        expect(nota).toEqual(uyarisiz(`${BAS}${ANLASILAMADI("1 sayılı CBK (tr://rg/2026-11-13/1)")}; ${BAKTI()}`));
        expect(JSON.stringify(nota)).not.toContain("görmedi");
        const uyari = await dene({ canli: CBK, hatalar: { anlasilamayan: [kayit({ acilis: "2026-12-14" })] } });
        expect(uyari).toEqual(uyarili("1 sayılı CBK'yı 2026-11-13 günlü düzenleme (tr://rg/2026-11-13/1) değiştiriyor görünüyor, değişikliğin metne işlenip işlenmediği anlaşılamadı"));
      });

      test("takibin öbür istisnaları notta kalır", async () => {
        const hatalar = { anlasilamayan: [kayit()], gunler_okunamadi: [{ gun: "2026-12-22" }] };
        expect(await dene({ canli: CBK, hatalar })).toEqual(uyarisiz(`${BAS}${ANLASILAMADI("1 sayılı CBK (tr://rg/2026-11-13/1)")}; ${BAKTI("bakılamayan gün: 2026-12-22")}`));
        // metni okunmamış yeni kararname o CBK'yı değiştirmiş olabilir: uyarı ondandır, kayıt yine söylenir
        const okunmadi = await dene({ canli: CBK, hatalar, bekleyen: [okunmamis("rg:20261224-1", "7600 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", { kanun_no: "7600" })] });
        expect(okunmadi).toEqual(uyarili(ANLASILAMADI("1 sayılı CBK (tr://rg/2026-11-13/1)"), "hangi kanunları değiştirdiği daha okunmamış yeni kanun: 7600 sayılı Kanun (tr://rg/2026-12-24/1)"));
      });

      test("açılış günü olmayan ya da okunamayan kayıt yayımdan 90 gün sonrasına dek uyarır", async () => {
        const eski = (gun: string, ek = {}) => dene({ canli: CBK, hatalar: { anlasilamayan: [kayit({ id: `rg:${gun.replaceAll("-", "")}-1`, gun, acilis: undefined, ...ek })] } });
        for (const ek of [{}, { acilis: "dün" }]) expect(await eski("2026-09-28", ek)).toMatchObject({ uyari: ["bayat_veri"] });
        expect(await eski("2026-09-27")).toEqual(uyarisiz(`${BAS}${ANLASILAMADI("1 sayılı CBK (tr://rg/2026-09-27/1)")}; ${BAKTI()}`));
      });

      test("yanındaki belgeler için söz değişmez; çok kayıttan son üçünün adresi yazar", async () => {
        const { alintiTazeligi } = await gecmisModulu();
        const alinti = (no: string, g?: "cbk") => ({ no, ...(g === undefined ? {} : { g }), ad: `${no} SAYILI METİN`, kimlik: `bedesten_mevzuat:${no}`, izlenir: true, gun: "2026-12-15" });
        const bak = (anlasilamayan: unknown[], alintilar: ReturnType<typeof alinti>[], liste: unknown[] = []) =>
          alintiTazeligi(ab, { satirlar: new Map<string, Record<string, unknown>>([[TAKIP_SON_GUN_ADI, { gun: "2026-12-26" }], [TAKIP_BEKLEYEN_ADI, { liste }], [TAKIP_HATALAR_ADI, { anlasilamayan }]]), basliklar: new Map() }, alintilar, "2026-12-27", false);
        const TEK = ANLASILAMADI("1 sayılı CBK (tr://rg/2026-11-13/1)");
        expect(await bak([kayit()], [alinti("1", "cbk"), alinti("6098")])).toEqual({ eski: false, sozler: [TEK, `öbürlerinde ${GORMEDI()}`] });
        const bekleyen = [okunmus("rg:20261224-1", [{ t: "no", no: "6098" }], { kanun_no: "7599" })];
        expect(await bak([kayit()], [alinti("1", "cbk"), alinti("6098")], bekleyen)).toEqual({ eski: true, sozler: [expect.stringContaining("6098 sayılı Kanunu"), TEK, BAKTI()] });
        const dort = [1, 2, 3, 4].map((n) => kayit({ id: `rg:20261113-${n}` }));
        expect((await bak(dort, [alinti("1", "cbk")])).sozler[0]).toBe(ANLASILAMADI(`${[2, 3, 4].map((n) => `1 sayılı CBK (tr://rg/2026-11-13/${n})`).join(", ")} ve 1 değişiklik daha`));
      });

      test("adresi yazılmayan kayıtların belgeleri numarasıyla anılır, aynı belge bir kez", async () => {
        const { alintiTazeligi } = await gecmisModulu();
        const nolar = ["1", "1", "2", "3", "4", "5"];
        const alintilar = [...new Set(nolar)].map((no) => ({ no, g: "cbk" as const, ad: `${no} SAYILI METİN`, kimlik: `bedesten_mevzuat:${no}`, izlenir: true, gun: "2026-12-15" }));
        const anlasilamayan = nolar.map((no, i) => kayit({ no, id: `rg:20261113-${i + 1}` }));
        const durum = { satirlar: new Map<string, Record<string, unknown>>([[TAKIP_SON_GUN_ADI, { gun: "2026-12-26" }], [TAKIP_BEKLEYEN_ADI, { liste: [] }], [TAKIP_HATALAR_ADI, { anlasilamayan }]]), basliklar: new Map() };
        const adresler = [["3", 4], ["4", 5], ["5", 6]].map(([no, n]) => `${no} sayılı CBK (tr://rg/2026-11-13/${n})`).join(", ");
        expect((await alintiTazeligi(ab, durum, alintilar, "2026-12-27", false)).sozler[0]).toBe(ANLASILAMADI(`${adresler} ve 3 değişiklik daha (bunlarda adı geçmeyen: 1 sayılı CBK, 2 sayılı CBK)`));
      });
    });

    test("okunamayan ve kısmen okunan gün notun istisnasıdır, tek başına uyarı düşürmez", async () => {
      expect(await dene({ ozet: { kural: 2, eski_gunler: [{ gun: "2026-12-10", bilinen: [] }, { gun: "2026-11-02", bilinen: [] }] } })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "eski kurallarla okunmuş, yeniden okunacak gün: 2026-12-10")));
      expect(await dene({ hatalar: { gunler_okunamadi: [{ gun: "2026-12-22" }, { gun: "2026-12-23", sayi: 3 }], gunler_yok: ["2026-12-19"] } })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "bakılamayan gün: 2026-12-19, 2026-12-22, 2026-12-23 (3. mükerrer)")));
      const eksik = { eksik: 1, bilinen: ["rg:20261221-1"], okuma: { n: 1, gece: "2026-12-26" } };
      expect(await dene({ hatalar: { gunler_okunamadi: [{ gun: "2026-12-22" }, { gun: "2026-12-21", ...eksik }], eksik_ozet: { sayfa: 50, ilk: "2026-12-02", son: "2026-12-20" } } })).toEqual(
        uyarisiz(BAS + GORMEDI("2026-12-26", "bakılamayan gün: 2026-12-22; kısmen okunan gün: 2026-12-21; 2026-12-02 – 2026-12-20 arasında kısmen okunan sayfa: 50")),
      );
      // Metin 15 Aralık'ta okunmuş: bir aydan eski boşluk onu ilgilendirmez.
      expect(await dene({ hatalar: { gunler_okunamadi: [{ gun: "2026-11-14" }, { gun: "2026-11-15", ...eksik }, { gun: "2026-11-14", ...eksik }], eksik_ozet: { sayfa: 1, ilk: "2026-11-14", son: "2026-11-14" } } })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "kısmen okunan gün: 2026-11-15")));
      expect(await dene({ hatalar: { eksik_ozet: { sayfa: 1, ilk: "2026-12-02", son: "2026-12-02" } } })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "2026-12-02 gününde kısmen okunan sayfa: 1")));
    });

    test("işlenemeden bırakılan kalemlerden yalnız kanunlar sayılır; başlığı bu kanunu anıyorsa uyarı düşer", async () => {
      const hatalar = { bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }, { id: "rg:20261217-3", gun: "2026-12-17" }, { id: "rg:20261217-4", gun: "2026-12-17", kendi: true }], atlanan: ["rg:20261218-4"], kesilen: ["rg:20261218M1-5"] };
      const basliklar = { "rg:20261217-2": "Örnek Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik", "rg:20261217-3": "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", "rg:20261217-4": "İklim Kanunu", "rg:20261218-4": "Örnek Tebliğ", "rg:20261218M1-5": "Örnek Tebliğ (No: 2)" };
      expect(await dene({ hatalar, basliklar })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun: 1")));
      expect(await dene({ hatalar, basliklar: { ...basliklar, "rg:20261218M1-5": "Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun" } })).toEqual(
        uyarili("6098 sayılı Kanunu 2026-12-18 günlü düzenleme (tr://rg/2026-12-18/M1/5) anıyor, değiştirip değiştirmediğine bakılamadı"),
      );
      // Başlığı arşivde bulunamayan kalem kanun olabilir.
      expect(await dene({ hatalar: { atlanan: ["rg:20261218-4"] } })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun: 1")));
    });

    test("metni kısmen okunup kapanan torba: değiştirmiş olabileceği kanunlar için «görmedi» denmez, iki hafta sonra numarasıyla değil adresiyle nota iner", async () => {
      const torba = (gun: string, baslik = "7620 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", ek = {}) => {
        const id = `rg:${gun.replaceAll("-", "")}-1`;
        return { hatalar: { bulunamayan: [{ id, gun, metin: true }], ...ek }, basliklar: { [id]: baslik } };
      };
      const OKUNMADI = (gun: string) => `hangi kanunları değiştirdiği daha okunmamış yeni kanun: ${gun} günlü düzenleme (tr://rg/${gun}/1)`;
      expect(await dene(torba("2026-12-20"))).toEqual(uyarili(OKUNMADI("2026-12-20")));
      expect(await dene(torba("2026-12-14"))).toEqual(uyarili(OKUNMADI("2026-12-14")));
      expect(await dene(torba("2026-12-13"))).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "metni okunamayan, hangi kanunları değiştirdiği bilinmeyen kanun: 2026-12-13 günlü düzenleme (tr://rg/2026-12-13/1)")));
      // başlığının söylediği kanun işlenmiştir, bilinmeyen öbürleridir
      expect(await dene(torba("2026-12-20", "7620 Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"))).toEqual(uyarili(OKUNMADI("2026-12-20")));
      // kuyruktan atılan kalemde ise başlığın söylediği de işlenmemiştir
      expect(await dene(torba("2026-12-20", "7620 Türk Borçlar Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", { kesilen: ["rg:20261220-1"] }))).toEqual(
        uyarili("6098 sayılı Kanunu 2026-12-20 günlü düzenleme (tr://rg/2026-12-20/1) anıyor, değiştirip değiştirmediğine bakılamadı"),
      );
      // bütçe kanunu başka kanunu değiştirmez; kararname yalnız kararname sorulunca sayılır
      expect(await dene(torba("2026-12-20", "2027 Yılı Merkezî Yönetim Bütçe Kanunu"))).toEqual(uyarisiz());
      const CBK191 = "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 191)";
      expect(await dene(torba("2026-12-20", CBK191))).toEqual(uyarisiz());
      expect(await dene({ ...torba("2026-12-20", CBK191), canli: KHK })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun ya da kararname: 1")));
    });

    test("metnin günü bilinmiyorsa ya da takip başlamadan önceyse uyarı ve neden", async () => {
      expect(await dene({ metin: { kaynak_kolu: "arsiv_tohum" } })).toEqual(uyarili("metninin günü bilinmiyor, sonradan değişmiş olabilir: 6098"));
      expect(await dene({ metin: { alinma_zamani: "2026-11-30T09:00:00.000+03:00" } })).toEqual(uyarili("metni takibin başladığı 2026-12-01 gününden eski, aradaki değişikliğe bakılmadı: 6098"));
    });

    test("KHK ve Cumhurbaşkanlığı kararnamesi de izlenir: uyarı yalnız onu gösteren kalemde; tüzük izlenmez", async () => {
      for (const canli of [KHK, CBK]) expect(await dene({ canli }), canli.ad).toEqual(uyarisiz());
      expect(await dene({ canli: KHK, bekleyen: [aday("rg:20261224-1", [{ t: "no", no: "375", g: "khk" }], { kanun_no: "7599" })] })).toEqual(uyarili(BEKLIYOR("7599 sayılı Kanun", undefined, "375 sayılı KHK'yı")));
      // Takip, atlanan kararnameyi türüyle yazar (`disaridaAdi`); aynı numaralı kanun ya da başka tür karışmaz.
      const atlanan = (...nolar: string[]) => ({ disarida: [{ id: "rg:20261205-1", gun: "2026-12-05", nolar }] });
      expect(await dene({ canli: KHK, hatalar: atlanan("khk:375") })).toEqual(uyarili("375 sayılı KHK'yı 2026-12-05 günlü düzenleme (tr://rg/2026-12-05/1) anıyor, değiştirip değiştirmediğine bakılamadı"));
      expect(await dene({ canli: KHK, hatalar: atlanan("375", "cbk:375") })).toEqual(uyarisiz());
      expect(await dene({ canli: KHK, bekleyen: [okunmus("rg:20261224-1", [{ t: "no", no: "375" }]), okunmus("rg:20261224-2", [{ t: "no", no: "375", g: "cbk" }])] })).toEqual(uyarisiz());
      const CBK_BASLIGI = "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi (Kararname Numarası: 193)";
      expect(await dene({ canli: CBK, hatalar: { bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }] }, basliklar: { "rg:20261217-2": CBK_BASLIGI } })).toEqual(
        uyarili("1 sayılı CBK'yı 2026-12-17 günlü düzenleme (tr://rg/2026-12-17/2) anıyor, değiştirip değiştirmediğine bakılamadı"),
      );
      const torba = { hatalar: { bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }] }, basliklar: { "rg:20261217-2": "Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi" } };
      expect(await dene({ canli: CBK, ...torba })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun ya da kararname: 1")));
      expect(await dene(torba)).toEqual(uyarisiz()); // kararname kanunu değiştirmez
      const kuyrukta = { bekleyen: [okunmamis("rg:20261224-1", torba.basliklar["rg:20261217-2"], { grup: "cbk" })] };
      expect(await dene({ canli: CBK, ...kuyrukta })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun ya da kararname: 1")));
      expect(await dene(kuyrukta)).toEqual(uyarisiz());
      // Metni okunamadığı için ayrıca kayda geçmiş kararname bir kez sayılır.
      const okunamayan = { ...kuyrukta, hatalar: { bulunamayan: [{ id: "rg:20261224-1", gun: "2026-12-24", metin: true }] }, basliklar: { "rg:20261224-1": torba.basliklar["rg:20261217-2"] } };
      expect(await dene({ canli: CBK, ...okunamayan })).toEqual(uyarisiz(BAS + GORMEDI("2026-12-26", "neyi değiştirdiği bilinmeyen kanun ya da kararname: 1")));
      expect(await dene({ canli: kararname("201351", "Tüzük", "ÖRNEK TÜZÜK") })).toEqual(uyarili("yalnız kanun, KHK ve Cumhurbaşkanlığı kararnamesi izlenir, sonradan değişmiş olabilir: 201351"));
    });

    describe("kanun yalnız arşivden geldiyse ölçüt aynıdır; canlı aramanın onu getirmediği her durumda yazar", () => {
      const NOT = (son: string) => `arşiv içerik araması: 1 mevzuat (0 canlı kayıtla eşleşti, 1 yalnız arşivde; ${son})`;
      const GETIRMEDI = NOT("yalnız arşivdekileri canlı arama getirmedi");
      const KUYRUKTA = [aday("rg:20261224-1", [{ t: "no", no: "6098" }], { kanun_no: "7599" })];

      test("güncel takip: uyarı yok, not var; aynı kanun kuyrukta: uyarı ve neden", async () => {
        const yalnizArsiv = { yanit: arama([]) };
        expect(await dene({ yalnizArsiv })).toEqual({ uyari: [], notlar: [GUNCEL, GETIRMEDI] });
        expect(await dene({ yalnizArsiv, bekleyen: KUYRUKTA })).toEqual({ uyari: ["bayat_veri"], notlar: [BAS + BEKLIYOR("7599 sayılı Kanun"), GETIRMEDI] });
        expect((await dene({ yalnizArsiv, sonGun: "2026-12-19" })).uyari).toEqual(["bayat_veri"]);
      });

      test("eşleşen maddesi olmayan kayda da (cetvel) bakılır", async () => {
        const yalnizArsiv = { yanit: arama([]), yazi: "MADDE 1 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.\n(1) SAYILI CETVEL\nZürafa" };
        const CETVEL = "eşleşen bölüm madde dışı (cetvel, ek): 6098; tamamı için mevzuat_getir'i madde vermeden çağırın";
        expect(await dene({ yalnizArsiv, ifade: "zürafa" })).toEqual({ uyari: [], notlar: [CETVEL, GUNCEL, GETIRMEDI] });
        expect(await dene({ yalnizArsiv, ifade: "zürafa", bekleyen: KUYRUKTA })).toEqual({ uyari: ["bayat_veri"], notlar: [CETVEL, BAS + BEKLIYOR("7599 sayılı Kanun"), GETIRMEDI] });
      });

      test.each(["http_503", "hiz_siniri"])("canlı kaynak okunamadıysa (%s) takip güncel olsa da uyarı kalır: neden erişimdir", async (sebep) => {
        expect(await dene({ yalnizArsiv: { yanit: hata(sebep) } })).toEqual({ uyari: ["bayat_veri"], notlar: [GUNCEL, NOT("yalnız arşivdekiler canlı kaynakça doğrulanmadı")] });
      });
    });

    test("birden çok kanun: yalnız bekleyenler anlatılır, üçten sonrası numarasıyla; öbürleri için takibin sözü kalır", async () => {
      const { alintiTazeligi } = await gecmisModulu();
      const alintilar = ["6098", "4857", "5237", "2004", "6102", "6100"].map((no) => ({ no, ad: `${no} KANUN`, kimlik: `bedesten_mevzuat:${no}`, izlenir: true, gun: "2026-12-15" }));
      const bak = (...nolar: string[]) =>
        alintiTazeligi(ab, { satirlar: new Map<string, Record<string, unknown>>([[TAKIP_SON_GUN_ADI, { gun: "2026-12-26" }], [TAKIP_BEKLEYEN_ADI, { liste: [okunmus("rg:20261224-1", nolar.map((no) => ({ t: "no", no })), { kanun_no: "7599" })] }]]), basliklar: new Map() }, alintilar, "2026-12-27", false);
      expect(await bak("4857")).toEqual({ eski: true, sozler: [BEKLIYOR("7599 sayılı Kanun", undefined, "4857 sayılı Kanunu"), `öbürlerinde ${GORMEDI()}`] });
      const hepsi = await bak("6098", "4857", "5237", "2004", "6102", "6100");
      expect(hepsi.sozler.map((n) => n.slice(0, 4))).toEqual(["6098", "4857", "5237", "bekl"]);
      expect(hepsi.sozler[3]).toBe("bekleyen değişikliği olan öbürleri: 2004, 6102, 6100");
    });

    test("kısmi kayıttan alıntı uyarı düşürür; kısmi oluşu ile güncelliği aynı notta yazar", async () => {
      const KISMI = "arşivdeki kayıt kısmi, gösterilen madde eksik ya da eski olabilir, eşleşen başka maddeler de olabilir: 6098";
      const metin = { ...TOHUM, tamlik: "kismi" } as const;
      expect(await dene({ metin })).toEqual(uyarili(KISMI));
      expect(await dene({ metin, yalnizArsiv: { yanit: arama([]) } })).toMatchObject({ uyari: ["bayat_veri"], notlar: [BAS + KISMI, expect.stringContaining("canlı arama getirmedi")] });
      expect(await dene({ metin, sonGun: null })).toEqual(uyarili(KISMI)); // takibe bakmaya gerek yok
      expect(await dene({ metin, ifade: "borçlar kanunu" })).toEqual({ uyari: [], notlar: [] });

      // Yanındaki tam kayıt için takibin sözü aynı nottadır.
      await temizle();
      await durumYaz(TAKIP_SON_GUN_ADI, JSON.stringify({ gun: "2026-12-26" }));
      await yazBelge(ab, kanun("6098"), IKI_KANUN, metin);
      await yazBelge(ab, kanun("6570"), IKI_KANUN, TOHUM);
      const z = await mevzuatAraZarfi(baglam(new SahteBekci(), { saat }), { ifade: "kira bedeli" });
      expect(z.sorgu_yorumu.notlar.filter((n) => /güncelliği|kısmi|eski olabilir/u.test(n))).toEqual([`${BAS}${KISMI}; öbürlerinde ${GORMEDI()}`]);
    });
  });

  describe("canlı künye vermedi, arşiv başka belgeler verdi", () => {
    const LAFZI = "Bu Kanunun amacı iş, basın, icra ve borç ilişkilerini düzenlemektir.";
    const NOT = (ne: string, sonu: string) => `eslesme_belirsiz: aradığınız ${ne}; ${sonu}`;
    const BASKA_KANUN = "kanun bulunamadı, gelenler başka kanunlardır";
    const VAR = (kanunu: string) => `${kanunu} var, kaynak bu aramada döndürmedi: biraz sonra yeniden deneyin`;
    const YOK_DEMEK_DEGIL = "kaynak bu aramada döndürmedi, olmadığı anlamına gelmez";
    beforeEach(async () => {
      for (const [no, ad] of [["5187", "BASIN KANUNU"], ["6098", "TÜRK BORÇLAR KANUNU"], ["6331", "İŞ SAĞLIĞI VE GÜVENLİĞİ KANUNU"], ["854", "DENİZ İŞ KANUNU"]] as const) await yazBelge(ab, kanun(no, { ad }), `${ad}\nMADDE 1 – ${LAFZI}`, { vektorle: false });
    });
    const sor = async (ifade: string, yanit = arama([])) => {
      const z = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", yanit)), { ifade });
      expect(z.durum, ifade).toBe("sonuc_var");
      const notlar = z.sorgu_yorumu.notlar.filter((n) => n.startsWith("eslesme_belirsiz"));
      expect(z.uyari.includes("eslesme_belirsiz"), ifade).toBe(notlar.length > 0);
      if (notlar.length > 0) expect(z.agent_action_hint).toBe("proceed_with_caveat");
      expect(yasakSozBul(notlar.join("\n"))).toEqual([]);
      return notlar;
    };

    test.each([
      ["İŞ KANUNU", NOT(BASKA_KANUN, VAR("4857 sayılı İş Kanunu"))], // Deniz İş Kanunu ile 6331 o değildir
      ["İcra ve İflas Kanunu", NOT(BASKA_KANUN, VAR("2004 sayılı İcra ve İflas Kanunu"))],
      ["İş Kanunu borç ilişkileri", NOT(BASKA_KANUN, VAR("4857 sayılı İş Kanunu"))],
      ["Basın İlişkileri Kanunu", NOT(BASKA_KANUN, "kaynakta bu adla kanun bulunamadı; kaynak bazı kaldırılmış kanunları taşımıyor, kanunun hiç olmadığı anlamına gelmez")],
      ["375 sayılı Kanun Hükmünde Kararname basın", NOT("kanun hükmünde kararname bulunamadı, gelenler başka mevzuattır", YOK_DEMEK_DEGIL)],
      ["6098 sayılı KHK borç ilişkileri", NOT("kanun hükmünde kararname bulunamadı, gelenler başka mevzuattır", YOK_DEMEK_DEGIL)], // aynı numaralı kanun o değildir
      ["Basın İş Yönetmeliği", NOT("mevzuat bulunamadı, gelenler başka mevzuattır", YOK_DEMEK_DEGIL)],
    ])("aranan ada ya da numaraya uyan yoksa söylenir: %s", async (ifade, not) => {
      expect(await sor(ifade)).toEqual([not]);
    });

    test("canlı kaynak yanıt vermediyse nedeni odur", async () => {
      expect(await sor("İŞ KANUNU", hata("http_503"))).toEqual([NOT("kanun bu yanıtta yok, gelenler başka kanunlardır", "canlı kaynak yanıt vermedi, biraz sonra yeniden deneyin")]);
    });

    test("aranan belge arşivden geldiyse ya da konu aranıyorsa söylenmez", async () => {
      for (const ifade of ["Türk Borçlar Kanunu", "TBK borç ilişkileri", "6331 sayılı Kanun", "Basın Kanunu", "basın ve borç ilişkileri"]) expect(await sor(ifade), ifade).toEqual([]);
    });
  });

  test("arşivin sonuç sayısı kesildiyse söylenir: canlı boşken, canlıyla birlikte ve en büyük boyutta", async () => {
    const yaz = async (n: number) => {
      await temizle();
      await takibiGuncelle();
      for (let i = 0; i < n; i++) await yazBelge(ab, kanun(String(5001 + i), { ad: `Sentetik ${i} Kanunu` }), `MADDE 1 – Zürafa ${"sözcük ".repeat(i)}.`, { vektorle: false });
    };
    const sor = async (g: { boyut?: number; icerik?: boolean } = {}, canli: Sonuc[] = []) => {
      const z = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", arama(canli))), { ifade: "zürafa", ...g });
      return { sayi: z.sonuclar.length, notlar: z.sorgu_yorumu.notlar.flatMap((n) => /daha çok mevzuat eşleşti[^)]*|arşivden .*gösterilmedi/u.exec(n) ?? []) };
    };
    await yaz(10);
    expect(await sor()).toEqual({ sayi: 10, notlar: [] });
    await yaz(22);
    expect(await sor()).toEqual({ sayi: 10, notlar: ["daha çok mevzuat eşleşti, boyut ile isteyin"] });
    expect(await sor({ boyut: 3 })).toEqual({ sayi: 3, notlar: ["daha çok mevzuat eşleşti, boyut ile isteyin"] });
    expect(await sor({ boyut: 20 })).toEqual({ sayi: 20, notlar: ["daha çok mevzuat eşleşti, ifadeyi daraltın"] });
    expect(await sor({}, [canliKanun("6098", "104383", "Türk Borçlar Kanunu")])).toEqual({ sayi: 6, notlar: ["arşivden en az 5 mevzuatın eşleşen maddeleri gösterilmedi"] });
  });

  test("istenen madde kısmi kayıtta yoksa numaranın yanlış olduğu değil, kaydın eksik olduğu da söylenir", async () => {
    const sor = async (tamlik: "tam" | "kismi", ifade = "TBK 49 haksız fiil") => {
      await temizle();
      await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), IKI_KANUN, { tamlik });
      const z = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canliKanun("6098", "104383", "Türk Borçlar Kanunu")]))), { ifade });
      return z.sorgu_yorumu.notlar.filter((n) => n.includes("madde 49 yok"));
    };
    const CAGRI = "doğrulamak için mevzuat_getir(tr_uri: tr://kanun/6098/m49)";
    expect(await sor("tam")).toEqual([`eslesme_belirsiz: 6098 = Türk Borçlar Kanunu: arşivdeki metinde madde 49 yok; numara eski kanunun olabilir, ${CAGRI}`]);
    for (const ifade of ["TBK 49 haksız fiil", "TBK 49 kira bedeli"]) {
      expect(await sor("kismi", ifade), ifade).toEqual([`eslesme_belirsiz: 6098 = Türk Borçlar Kanunu: arşivdeki kayıt kısmi ve onda madde 49 yok; madde kayıtta eksik ya da numara eski kanunun olabilir, ${CAGRI}`]);
    }
  });

  test("A6: canlıya temiz ifade, arşive ajanın özgün metni gider (madde belirteci yaşar)", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    await mevzuatAraZarfi(baglam(bekci), { ifade: "Kanun'un m.3 hükmü" });
    expect(bekci.kaynaga("bedesten", "mevzuat_ara").map((c) => c.govde)).toMatchObject([{ ad: "Kanun m 3 hükmü" }, { phrase: "Kanun 3 hükmü" }]);
    expect(ab.gomulenler.at(-1)).toMatch(/Kanun'un m\.3 hükmü$/); // anlam kolu görev önekiyle gömer
  });

  test("A6: dışlanan (-) terim arşivde aranmaz; arşivin dışlamayı uygulayamadığı yalnız arşiv sonucu varken söylenir", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    const yalnizDislanan = await mevzuatAraZarfi(baglam(bekci), { ifade: "zürafa -kiralayan" }); // özgün metin gitseydi 2. madde «kiralayan»la gelirdi
    expect(bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ phrase: "zürafa -kiralayan" });
    expect(yalnizDislanan).toMatchObject({ durum: "sonuc_yok", uyari: [] });

    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "kira -tahliye" });
    expect(zarf.sonuclar).toHaveLength(1);
    expect(zarf.uyari).toContain("filtre_yok_sayildi");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("dışlamayı (-) uygulayamaz"))).toBe(true);
  });

  test("yalnız anlam yakınlığıyla bulunan mevzuat bildirilir; yanıtta başka mevzuat yoksa eslesme_belirsiz de düşer", async () => {
    ab.depo.kayitlar.clear();
    const { kimlik } = await yazBelge(ab, kanun("6098"), IKI_KANUN);
    expect(await vektorle(ab, kimlik)).toBe("tamam");
    const ara = async (g: { ifade: string; icerik?: boolean }, canli: Sonuc[] = []) => {
      const z = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", arama(canli))), g);
      return { sayi: z.sonuclar.length, uyari: z.uyari, notlar: z.sorgu_yorumu.notlar.filter((n) => n.includes("anlam yakınlığıyla")) };
    };
    const not = "arşivden gelen 1 mevzuat yalnız anlam yakınlığıyla bulundu: aranan terimler geçmeyebilir, konu ilgisiz olabilir";
    expect(await ara({ ifade: "görelilik" })).toEqual({ sayi: 1, uyari: ["eslesme_belirsiz"], notlar: [not] });
    expect(await ara({ ifade: "görelilik", icerik: true }, [canliKanun("5237", "104384", "Görelilik Kanunu")])).toEqual({ sayi: 2, uyari: [], notlar: [not] });
    expect(await ara({ ifade: "ödemekle" })).toEqual({ sayi: 1, uyari: [], notlar: [] }); // sözcükle bulundu
    // Canlı ad araması aynı kanunu bulduysa kayıt canlıdır.
    expect(await ara({ ifade: "görelilik", icerik: true }, [canliKanun("6098", "104383", "Görelilik Kanunu")])).toEqual({ sayi: 1, uyari: [], notlar: [] });
  });

  test("yalnız anlam yakınlığıyla bulunan mevzuatın en yakın 5'i gösterilir; sözcükle bulunan sayılmaz", async () => {
    const yaz = async (no: string, metin: string): Promise<string> => {
      const { kimlik } = await yazBelge(ab, kanun(no), metin);
      expect(await vektorle(ab, kimlik)).toBe("tamam");
      return kimlik;
    };
    await yaz("6098", IKI_KANUN); // «tahliye» yalnız bunda geçer
    const yakin: string[] = [];
    for (let no = 2001; no <= 2006; no++) yakin.push(await yaz(`${no}`, "MADDE 1 – Velayete ilişkin sentetik madde."));
    const ara = async (kimlikler: readonly string[], g: { boyut?: number; mevzuat_no?: string } = {}) => {
      vi.spyOn(ab.depo, "query").mockResolvedValue(yakinlikYaniti(kimlikler));
      const z = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "tahliye", ...g });
      return { nolar: z.sonuclar.map((o) => (o as MevzuatKunye).mevzuat_no), toplam: z.toplam, kesildi: z.sorgu_yorumu.notlar.includes("yalnız anlam yakınlığıyla bulunan daha uzak arşiv sonuçları listeye alınmadı") };
    };
    const HEPSI = ["6098", "2001", "2002", "2003", "2004", "2005"];
    expect(await ara(yakin.slice(0, 5))).toEqual({ nolar: HEPSI, toplam: 6, kesildi: false });
    expect(await ara(yakin)).toEqual({ nolar: HEPSI, toplam: 6, kesildi: true });
    expect(await ara(yakin, { boyut: 4 })).toEqual({ nolar: HEPSI.slice(0, 4), toplam: 4, kesildi: false });
    expect(await ara(yakin, { mevzuat_no: "2006" })).toEqual({ nolar: ["2006"], toplam: 1, kesildi: false }); // süzgecin elediği daha yakın 5 kanun sayılmaz
    // 6'ncı yakın kanun atlanır, ardından gelen ve sözcükle bulunan kanunlar gelmeye devam eder.
    for (let no = 3001; no <= 3007; no++) await yazBelge(ab, kanun(`${no}`), `MADDE 1 – Tahliye istenebilir (${no}).`, { vektorle: false });
    const r = await ara(yakin, { boyut: 20 });
    expect(r.nolar).toHaveLength(8 + 5);
    expect(r.kesildi).toBe(true);
  });

  test("canlı ad araması eşleşirse ve icerik verilmezse arşive hiç gidilmez", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const canli = canliKanun("6098", "104383", "Türk Borçlar Kanunu");
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canli]));
    const embed = ab.gomulenler.length;

    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "borçlar kanunu" });

    expect(zarf.sonuclar).toHaveLength(1);
    expect((zarf.sonuclar[0] as MevzuatKunye).eslesen_maddeler).toBeUndefined();
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).not.toContain("arsiv");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(ab.gomulenler.length).toBe(embed);
  });

  test("konu: canlıda yalnız onu anan belgeler varken eşleşen madde başa gelir, nottaki çağrı o maddeyi açar (Tur 6 K)", async () => {
    await yazBelge(ab, kanun("1475"), "İŞ KANUNU\nMADDE 13 – Bildirim süreleri.\nMADDE 14 – Kıdem tazminatı her tam yıl için ödenir.");
    const anan = (no: string) => canliKanun(no, `9${no}`, "İLGİSİZ YÖNETMELİK", { tur: "YONETMELIK", tertip: null, tr_uri: null });
    // Adında geçen yok; belge metinlerinde anan iki yönetmelik var.
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", ({ govde }) => arama((govde as { phrase?: string }).phrase === undefined ? [] : [anan("20516"), anan("20517")]));
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kıdem tazminatı" });
    expect(zarf.sonuclar.map((s) => (s as MevzuatKunye).mevzuat_no)).toEqual(["1475", "20516", "20517"]);
    expect(zarf).toMatchObject({ toplam: 3, uyari: [], agent_action_hint: "auto_proceed" });
    expect(bekci.kaynaga("bedesten", "mevzuat_ara").map((c) => c.govde)).toMatchObject([{ ad: "kıdem tazminatı" }, { phrase: "kıdem tazminatı" }]);
    const adres = /mevzuat_getir\(tr_uri: (\S+), depth: full\)/.exec(zarf.sorgu_yorumu.notlar.join("\n"))![1]!;
    const metin = await mevzuatGetirZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("http_503"))), { tr_uri: adres, depth: "full" });
    expect(metin.belgeler[0]!.metin).toBe("MADDE 14 – Kıdem tazminatı her tam yıl için ödenir.");
  });

  describe("arşivde kanun metni yoksa ya da birkaç kanun varsa konu aranmış sayılmaz (denetim, 27 Aralık 2026)", () => {
    const COZUM = "konunun kanununu biliyorsanız adıyla ya da numarasıyla arayın";
    /** Üretimdeki eşikle (`esik` verilmezse), kendi D1 sarmalayıcısıyla bağlam; `sayim`: kanunların kaç kez sayıldığı. */
    const kurulum = (esik?: number) => {
      const sayim = { sayi: 0 };
      const db = new Proxy(DB, {
        get(hedef, ad) {
          if (ad === "prepare") return (sql: string) => ((sayim.sayi += /count\(\*\) AS n FROM \(SELECT 1 FROM belge/.test(sql) ? 1 : 0), hedef.prepare(sql));
          const deger: unknown = Reflect.get(hedef, ad);
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      });
      const { yeterliKanun: _, ...arsiv } = sahteBaglam({ env: baglamEnv(db) });
      const ara = (girdi: Parameters<typeof mevzuatAraZarfi>[1]) => mevzuatAraZarfi(baglam(new SahteBekci(), { arsiv: { ...arsiv, ...(esik === undefined ? {} : { yeterliKanun: esik }) } }), girdi);
      return { ara, sayim };
    };
    const nedeni = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("konu_aranmadi"));
    const isKanunu = () => yazBelge(ab, kanun("4857", { ad: "İş Kanunu" }), "İŞ KANUNU\nMADDE 17 – Bildirim süreleri işçinin kıdemine göredir; kiracının tahliyesi bu maddede yalnız anılır.");

    test("boş arşiv", async () => {
      const { ara } = kurulum();
      for (const girdi of [{ ifade: "kiracının tahliyesi" }, { ifade: "kiracının tahliyesi", icerik: true }, { ifade: "TBK kira bedelinin tespiti" }]) {
        const z = await ara(girdi);
        expect(z, girdi.ifade).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
        expect(z.uyari, girdi.ifade).toContain("konu_aranmadi");
        expect(nedeni(z), girdi.ifade).toEqual([`konu_aranmadi: arşivde kanun metni yok, konu kanun maddelerinde aranamadı; ${COZUM}`]);
      }
    });

    test("yalnız bir kanun: sonuç gelse de gelmese de; anılan kanunun kendi maddesi geldiyse söylenmez", async () => {
      await isKanunu();
      const { ara } = kurulum();
      for (const [ifade, durum] of [["kiracının tahliyesi", "sonuc_var"], ["çocuğun velayeti", "sonuc_yok"]] as const) {
        const z = await ara({ ifade });
        expect(z, ifade).toMatchObject({ durum, agent_action_hint: "proceed_with_caveat" });
        expect(z.uyari, ifade).toContain("konu_aranmadi");
        expect(nedeni(z), ifade).toEqual([`konu_aranmadi: arşivde yalnız 1 kanunun metni var, konu öbür kanunların maddelerinde aranmadı; ${COZUM}`]);
      }
      expect((await ara({ ifade: "İş Kanunu bildirim süreleri" })).uyari).not.toContain("konu_aranmadi");
    });

    test("tür süzgeci arşivde birkaç belgeye iniyorsa konu aranmış sayılmaz", async () => {
      const { ara } = kurulum();
      const belgeler = async (tur: string, n: number) => {
        for (let i = 1; i <= n; i++) await yazBelge(ab, canliKanun(`${40000 + i}`, `${tur}${i}`, `${i}. ÖRNEK BELGE`, { tur, tertip: null, tr_uri: null }), `MADDE 1 – Yıllık izin ${i}.`, { vektorle: false });
      };
      const BELGE_COZUMU = "aradığınız belgeyi biliyorsanız adıyla arayın";
      const sor = async (tur: string) => {
        const z = await ara({ ifade: "fazla çalışma ücreti", tur });
        expect(z.uyari.includes("konu_aranmadi"), tur).toBe(nedeni(z).length > 0);
        return nedeni(z);
      };
      expect(await sor("Yönetmelik")).toEqual([`konu_aranmadi: arşivde bu türden belge metni yok, konu aranamadı; ${BELGE_COZUMU}`]);
      await belgeler("KKY", 2);
      await belgeler("KHK", 9);
      expect(await sor("Yönetmelik")).toEqual([`konu_aranmadi: arşivde bu türden yalnız 2 belgenin metni var, konu öbürlerinde aranmadı; ${BELGE_COZUMU}`]);
      expect(await sor("KHK")).toEqual([`konu_aranmadi: arşivde bu türden yalnız 9 belgenin metni var, konu öbürlerinde aranmadı; ${BELGE_COZUMU}`]);
      await belgeler("KHK", 10);
      expect(await sor("KHK")).toEqual([]); // kaynağın bu türden az belgesi vardır, tohum hepsini taşır
    });

    test("kanunlar yetiyorsa söylenmez ve bir daha sayılmaz; konu aranmıyorsa hiç sayılmaz", async () => {
      await isKanunu();
      await yazBelge(ab, kanun("6098"), IKI_KANUN);
      const { ara, sayim } = kurulum(2);
      await ara({ ifade: "4857" });
      await ara({ ifade: "kiracının tahliyesi", tur: "Yönetmelik" });
      expect(sayim.sayi).toBe(0);
      for (const ifade of ["kiracının tahliyesi", "çocuğun velayeti"]) expect((await ara({ ifade })).uyari, ifade).not.toContain("konu_aranmadi");
      expect(sayim.sayi).toBe(1);
    });
  });

  test("kanunun birden çok maddesi eşleşirse hepsi, en iyisi önce yazılır; aynı madde bir kez; nottaki çağrı ilk kaydın ilk maddesidir (Tur 6 K)", async () => {
    const dolgu = (n: number): string => "dolgu sözcüğü ".repeat(n);
    await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa ${dolgu(6)}.\nMADDE 2 – Zürafa beslenir.\nMADDE 3 – Zürafa taşınır ${dolgu(1200)}. Zürafa zürafa zürafa.\nMADDE 4 – Başka hüküm.`, { vektorle: false });
    expect(await DB.prepare("SELECT count(*) AS n FROM parca WHERE belge_kimlik = 'tr://kanun/6098' AND madde_no = '3' AND ham LIKE '%rafa%'").first("n")).toBe(2);
    await yazBelge(ab, kanun("4857"), `MADDE 7 – Zürafa ${dolgu(2)}.`, { vektorle: false });
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa" });
    const maddeler = zarf.sonuclar.map((s) => [(s as MevzuatKunye).mevzuat_no, ...((s as MevzuatKunye).eslesen_maddeler ?? []).map((m) => m.madde_no)]);
    expect(maddeler.map((m) => [m[0], [...m.slice(1)].sort()])).toEqual([["6098", ["1", "2", "3"]], ["4857", ["7"]]]);
    const ilk = (zarf.sonuclar[0] as MevzuatKunye).eslesen_maddeler!;
    expect(ilk[0]).toMatchObject({ madde_no: "2", alinti: expect.stringContaining("Zürafa beslenir") });
    expect(ilk.find((m) => m.madde_no === "3")!.alinti).not.toContain("MADDE 3"); // sözcüğün üç kez geçtiği ikinci parçanın alıntısı
    expect(ilk.map((m) => m.skor)).toEqual([...ilk.map((m) => m.skor)].sort((a, b) => b - a));
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("mevzuat_getir(tr_uri: tr://kanun/6098/m2, depth: full)");
  });

  test("varsayılan konu aramasında arşivden 5 kanun gelir; boyut: 10 ya da icerik: true ile, canlı boşsa hep 10 (Tur 6 K)", async () => {
    for (let i = 1; i <= 11; i++) await yazBelge(ab, kanun(`${3000 + i}`), "MADDE 1 – Zürafa.", { vektorle: false });
    for (const [canli, g, n] of [[1, {}, 5], [1, { boyut: 10 }, 10], [1, { icerik: true }, 10], [0, {}, 10]] as const) {
      const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama(canli === 0 ? [] : [canliKanun("7", "7", "Zürafayı Anan Kanun")]));
      const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "zürafa", ...g });
      expect([zarf.sonuclar.length, zarf.toplam], JSON.stringify([canli, g])).toEqual([n + canli, n + canli]);
    }
  });

  test("cetvelde eşleşenleri anan not, 5 kanun sınırıyla yanıttan kesileni anmaz; hiçbiri kalmadıysa yazılmaz (Tur 6 K)", async () => {
    const cetvelli = (dolgu: number): string => `MADDE 1 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.\n(1) SAYILI CETVEL\nZürafa ${"dolgu ".repeat(dolgu)}`;
    const dene = async (g: { boyut?: number }, ...ilk: string[]): Promise<{ nolar: string[]; notlar: string[] }> => {
      await temizle();
      for (const no of ilk) await yazBelge(ab, kanun(no), cetvelli(0), { vektorle: false });
      for (let i = 2; i <= 6; i++) await yazBelge(ab, kanun(`300${i}`), `MADDE 1 – Zürafa ${"dolgu ".repeat(10)}.`, { vektorle: false });
      await yazBelge(ab, kanun("3007"), cetvelli(60), { vektorle: false });
      const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canliKanun("7", "7", "Zürafayı Anan Kanun")]));
      const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "zürafa", ...g });
      return { nolar: zarf.sonuclar.map((s) => (s as MevzuatKunye).mevzuat_no).sort(), notlar: zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("eşleşen bölüm")) };
    };
    const not = (nolar: string): string => `eşleşen bölüm madde dışı (cetvel, ek): ${nolar}; tamamı için mevzuat_getir'i madde vermeden çağırın`;
    expect(await dene({}, "3001")).toEqual({ nolar: ["3001", "3002", "3003", "3004", "3005", "7"], notlar: [not("3001")] });
    expect(await dene({ boyut: 10 }, "3001")).toEqual({ nolar: ["3001", "3002", "3003", "3004", "3005", "3006", "3007", "7"], notlar: [not("3001, 3007")] });
    expect(await dene({})).toEqual({ nolar: ["3002", "3003", "3004", "3005", "3006", "7"], notlar: [] });
  });

  test("ek madde ancak aramanın en iyi 10 parçasından biriyse yazılır, kanun başına en çok 5; kanunun en iyi maddesi her sırada yazılır (Tur 6 K)", async () => {
    const dene = async (oburKanun: number): Promise<string[][]> => {
      await temizle();
      await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa.\nMADDE 2 – Zürafa ${"dolgu sözcüğü ".repeat(30)}.`, { vektorle: false });
      for (let i = 1; i <= oburKanun; i++) await yazBelge(ab, kanun(`${3000 + i}`), "MADDE 1 – Zürafa.", { vektorle: false });
      const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa", boyut: 20 });
      return zarf.sonuclar.map((s) => ((s as MevzuatKunye).eslesen_maddeler ?? []).map((m) => m.madde_no));
    };
    expect(await dene(8)).toEqual([["1", "2"], ...Array.from({ length: 8 }, () => ["1"])]); // 6098 m.2 onuncu parça
    expect(await dene(9)).toEqual(Array.from({ length: 10 }, () => ["1"])); // on birinci
    await temizle();
    await yazBelge(ab, kanun("6098"), Array.from({ length: 7 }, (_, i) => `MADDE ${i + 1} – Zürafa.`).join("\n"), { vektorle: false });
    const yedi = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa" });
    expect((yedi.sonuclar[0] as MevzuatKunye).eslesen_maddeler).toHaveLength(5); // kanun başına en çok
  });

  test("yakin_maddeler: kanunun yanıta girmeyen eşleşen maddeleri ayrı listededir, asıl yanıt değişmez (Tur 12, Görev 6)", async () => {
    await yazBelge(ab, kanun("6098"), Array.from({ length: 8 }, (_, i) => `MADDE ${i + 1} – Zürafa ${"dolgu sözcüğü ".repeat(3 * i)}.`).join("\n"), { vektorle: false });
    const { yakin_maddeler, ...zarf } = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa" });
    expect((zarf.sonuclar[0] as MevzuatKunye).eslesen_maddeler!.map((m) => m.madde_no)).toEqual(["1", "2", "3", "4", "5"]);
    expect(yakin_maddeler).toEqual([{ neden: "kanun_ici", kanun: "6098", maddeler: "6; 7; 8" }]); // bu künyenin kimliği başlık dosyasında yoktur
    const alansiz = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa" }, { yakinMaddeler: false });
    expect(alansiz).not.toHaveProperty("yakin_maddeler");
    expect([zarf.sonuclar, zarf.uyari, zarf.agent_action_hint, zarf.toplam]).toEqual([alansiz.sonuclar, alansiz.uyari, alansiz.agent_action_hint, alansiz.toplam]);
  });

  test("kanun_dili: ikinci arama asıl aramanın D1 işi bitince başlar; takılırsa yanıt kalan süre içinde, asıl sonuçlar değişmeden döner (Tur 12, Görev 6)", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Zürafa bakımı.", { vektorle: false });
    await yazBelge(ab, kanun("4721"), "MADDE 2 – Uzunboylu hayvan.", { vektorle: false });
    /** D1'e giden aramaların sırası; `asili`: ikinci FTS sorgusu hiç dönmez ve asıl arama çağrının bitmesine 2,2 sn kala biter. */
    const kos = async (kanun_dili: string | undefined, asili: boolean) => {
      const sira: string[] = [];
      let simdi = Date.now();
      const sar = (d: D1PreparedStatement, ad: string): D1PreparedStatement =>
        new Proxy(d, {
          get(hedef, alan) {
            if (alan === "bind") return (...x: unknown[]) => sar(hedef.bind(...x), ad);
            if (alan !== "all") return typeof Reflect.get(hedef, alan) === "function" ? (Reflect.get(hedef, alan) as (...x: unknown[]) => unknown).bind(hedef) : Reflect.get(hedef, alan);
            return async () => {
              sira.push(`${ad} başladı`);
              if (asili && ad === "fts" && sira.filter((s) => s === "fts başladı").length === 2) return new Promise(() => undefined);
              const s = await hedef.all();
              if (asili && ad === "künye") simdi += 47_800;
              sira.push(`${ad} bitti`);
              return s;
            };
          },
        });
      const db = new Proxy(DB, {
        get(hedef, alan) {
          if (alan === "prepare") return (sql: string) => (sql.includes("parca_fts MATCH") ? sar(hedef.prepare(sql), "fts") : sql.includes("goruntu_tarihi") ? sar(hedef.prepare(sql), "künye") : hedef.prepare(sql));
          const v = Reflect.get(hedef, alan, hedef) as unknown;
          return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(hedef) : v;
        },
      });
      const basla = Date.now();
      const zarf = await mevzuatAraZarfi(baglam(new SahteBekci(), { arsiv: sahteBaglam({ env: baglamEnv(db) }), saat: { simdi: () => simdi, bekle: () => new Promise<void>(() => undefined) } }), { ifade: "zürafa bakımı", ...(kanun_dili === undefined ? {} : { kanun_dili }) });
      return { sira, zarf, sure: Date.now() - basla };
    };
    const asil = await kos(undefined, false);
    const ASIL = ["fts başladı", "fts bitti", "künye başladı", "künye bitti"];
    expect(asil.sira).toEqual(ASIL);
    const iki = await kos("uzunboylu hayvan", false);
    expect(iki.sira).toEqual([...ASIL, ...ASIL]);
    expect(iki.zarf.yakin_maddeler).toEqual([{ neden: "kanun_dili", tr_uri: "tr://kanun/4721/m2" }]);
    const takilan = await kos("uzunboylu hayvan", true);
    expect(takilan.sira).toEqual([...ASIL, "fts başladı"]);
    expect(takilan.sure).toBeGreaterThanOrEqual(1_100);
    expect(takilan.sure).toBeLessThan(2_200);
    expect(takilan.zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("kanun_dili"))).toEqual(["kanun_dili yeni madde eklemedi (arsiv_kolu_hata/zaman_asimi)"]);
    for (const { zarf } of [iki, takilan]) expect([zarf.sonuclar, zarf.uyari, zarf.kaynaklar_durumu, zarf.agent_action_hint]).toEqual([asil.zarf.sonuclar, asil.zarf.uyari, asil.zarf.kaynaklar_durumu, asil.zarf.agent_action_hint]);
  });

  test("kanun_dili: kanunun şapkalı sözü («kanunî») şapkasızıyla aynı maddeyi getirir (Tur 12, Görev 6)", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Zürafa bakımı.", { vektorle: false });
    await yazBelge(ab, kanun("4721"), "MADDE 891 – Alacağın devri.\nMADDE 892 – Tescile tâbi olmayan kanunî ipotek, tapu kütüğüne tescil edilmeksizin doğar.\nMADDE 893 – Satıcının alacağı.", { vektorle: false });
    for (const kanun_dili of ["tescile tâbi olmayan kanunî ipotek", "tescile tabi olmayan kanuni ipotek"]) {
      const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa bakımı", kanun_dili });
      expect(zarf.yakin_maddeler, kanun_dili).toEqual([{ neden: "kanun_dili", tr_uri: "tr://kanun/4721/m892" }]);
    }
  });

  test("yakin_maddeler: kenar başlığıyla öne çıkan kanun kelime sırasında 12'den sonraysa ögesi yazılmaz, yanıt bozulmaz (Tur 12, Görev 6)", async () => {
    await yazBelge(ab, kanun("6098"), `Amaç\nMADDE 1 – Kısa.\n\nZürafa bakımı\nMADDE 2 – ${"dolgu sözcüğü ".repeat(60)}.\n\nSüre\nMADDE 3 – Zürafa ${"dolgu sözcüğü ".repeat(60)}.`, { vektorle: false });
    for (let i = 1; i <= 13; i++) await yazBelge(ab, kanun(`${3000 + i}`), "MADDE 1 – Zürafa bakımı zürafa bakımı.", { vektorle: false });
    expect([...(await arsivMevzuatAra(ab, { ifade: "zürafa bakımı", kanunIci: true })).kanunIci!.keys()]).toEqual(Array.from({ length: 12 }, (_, i) => `tr://kanun/${3001 + i}`));
    const { olcum_zamani: _a, ...zarf } = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa bakımı" });
    expect(zarf.sonuclar.slice(0, 2).map((s) => [(s as MevzuatKunye).mevzuat_no, (s as MevzuatKunye).eslesen_maddeler!.map((m) => m.madde_no)])).toEqual([["6098", ["2"]], ["3001", ["1"]]]);
    const { olcum_zamani: _b, ...alansiz } = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "zürafa bakımı" }, { yakinMaddeler: false });
    expect(JSON.stringify(zarf)).toBe(JSON.stringify(alansiz));
  });

  test("tohumdan gelen metnin tarihi yükleme günü değil veri setinin görüntü günüdür; canlıdan yenilenen kopyada değildir (Tur 6 K)", async () => {
    const tohum = (gun: string): string => JSON.stringify({ veri_seti: "deneme", goruntu_tarihi: gun });
    const GORUNTU = "2026-12-15T00:00:00.000+03:00";
    const dene = async (ozel: { kaynak_kolu: "arsiv_tohum" | "canli"; kaynak_veri?: string }): Promise<unknown[]> => {
      await temizle();
      await yazBelge(ab, kanun("6098"), IKI_KANUN, ozel);
      const ara = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "kira bedelini ödemekle" });
      const getir = await mevzuatGetirZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("http_503"))), { tr_uri: "tr://kanun/6098/m1", depth: "full" });
      const [notu] = ara.sorgu_yorumu.notlar.flatMap((n) => /alınma tarihi (\S+)\)/.exec(n)?.[1] ?? []);
      return [(ara.sonuclar[0] as MevzuatKunye).alinma_zamani, notu, (getir.belgeler[0]!.kunye as MevzuatKunye).alinma_zamani];
    };
    expect(await dene({ kaynak_kolu: "arsiv_tohum", kaynak_veri: tohum("2026-12-15") })).toEqual([GORUNTU, "2026-12-15", GORUNTU]);
    // Yeni görüntüyle yeniden yüklenen belgede iki kaynağın kaydı dizide birikir; metin sonuncununkidir.
    expect(await dene({ kaynak_kolu: "arsiv_tohum", kaynak_veri: `[${tohum("2026-06-01")},${tohum("2026-12-15")}]` })).toEqual([GORUNTU, "2026-12-15", GORUNTU]);
    expect(await dene({ kaynak_kolu: "canli", kaynak_veri: tohum("2026-12-15") })).toEqual([ZAMAN, "2027-01-20", ZAMAN]); // `kaynak_veri` yenilemede kalır, metin artık o günün değildir
    // Görüntü günü yoksa, bozuksa ya da okunamazsa yükleme günü metnin günü diye yazılmaz: belge gelir, tarih boş kalır.
    for (const kaynak_veri of [undefined, "düz metin", tohum("bozuk"), '{"veri_seti":"deneme"}']) expect(await dene({ kaynak_kolu: "arsiv_tohum", ...(kaynak_veri === undefined ? {} : { kaynak_veri }) }), kaynak_veri).toEqual([undefined, "bilinmiyor", undefined]);
    await temizle();
    await yazBelge(ab, kanun("6098"), IKI_KANUN, { kaynak_kolu: "arsiv_tohum", kaynak_veri: tohum("2026-12-15") });
    const okunmaz = {
      batch: (deyimler: D1PreparedStatement[]) => env.ARSIV_SICAK.batch(deyimler),
      prepare: (sql: string) => {
        if (sql.includes("goruntu_tarihi")) throw new Error("D1 okunamadı");
        return env.ARSIV_SICAK.prepare(sql);
      },
    } as D1Database;
    const getir = await mevzuatGetirZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("http_503")), { arsiv: { ...ab, env: { ...ab.env, ARSIV_SICAK: okunmaz } } }), { tr_uri: "tr://kanun/6098/m1", depth: "full" });
    expect(getir.belgeler.map((d) => (d.kunye as MevzuatKunye).alinma_zamani)).toEqual([undefined]);
  });

  test("yalnız mevzuat_no ile arşiv araması yapılmaz; icerik ifade ister", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    const zarf = await mevzuatAraZarfi(baglam(bekci), { mevzuat_no: "6098" });
    expect(zarf.durum).toBe("sonuc_yok");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).not.toContain("arsiv");
    await expect(mevzuatAraZarfi(baglam(bekci), { mevzuat_no: "6098", icerik: true })).rejects.toBeInstanceOf(GirdiHatasi);
  });

  test("arşivde de eşleşme yoksa zarf Aşama 1 ile aynıdır (sonuc_yok; arsiv girdisi ve not yok)", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "tamamen alakasız zürafa" });
    expect(zarf.durum).toBe("sonuc_yok");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).toEqual(["bedesten", "mevzuat_gov"]);
    expect(bekci.kaynaga("mevzuat_gov", "ara")).toHaveLength(1); // «yok» denmeden önce ikinci kaynağa bir kez bakılır (Tur 7 O)
    expect(zarf.uyari).not.toContain("bayat_veri");
  });

  test.each(["http_503", "hiz_siniri"])("Bedesten %s ve arşivde eşleşme var: sonuc_var + bayat_veri, Bedesten erişilemedi korunur; yedeğe gidilmez (0 istek)", async (sebep) => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", hata(sebep));
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sebep).toBeNull();
    expect(zarf.uyari).toContain("bayat_veri");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarf.kaynaklar_durumu.filter((d) => d.durum === "erisilemedi").map((d) => d.kaynak)).toEqual(["bedesten"]);
    expect(bekci.kaynaga("mevzuat_gov")).toEqual([]); // Tur 7 O, düzeltme 1, I-4
    expect(zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("yedek:");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "tamam" });
    expect(Zarf.safeParse(zarf).success).toBe(true);
  });

  test("arşiv hatası canlıyı bozmaz: arsiv_kolu_hata uyarısı + kaynaklar_durumu'nda arsiv erisilemedi", async () => {
    const { db } = hataliDb(DB, /FROM parca|parca_fts|MATCH/i);
    const bozukAb = sahteBaglam({ env: baglamEnv(db) });
    const canli = canliKanun("6098", "104383", "Türk Borçlar Kanunu");
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canli]));
    const zarf = await mevzuatAraZarfi(baglam(bekci, { arsiv: bozukAb }), { ifade: "borçlar", icerik: true });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sonuclar).toHaveLength(1); // canlı sonuç bozulmadı
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "erisilemedi" });
  });

  test("sayfa 2'de arşiv kolu sorgulanmaz (yalnız 1. sayfa) ve not düşer", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", icerik: true, sayfa: 2 });
    expect(zarf.sonuclar.filter((s) => s.tip === "mevzuat" && s.kaynak_kolu !== null && s.kaynak_kolu !== undefined && s.kaynak_kolu !== "canli")).toHaveLength(0);
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("1. sayfa"))).toBe(true);
  });

  test("tur ve mevzuat_no süzgeçleri arşiv sonuçlarına uygulanır", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci();
    const yanlisNo = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", mevzuat_no: "1111" });
    expect(yanlisNo.sonuclar.filter((s) => s.tip === "mevzuat" && s.kaynak_kolu === "arsiv_sicak")).toHaveLength(0);
    const dogruNo = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", mevzuat_no: "06098" });
    expect(dogruNo.sonuclar.filter((s) => s.tip === "mevzuat" && s.kaynak_kolu === "arsiv_sicak")).toHaveLength(1);
    const yanlisTur = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", tur: "Yönetmelik" });
    expect(yanlisTur.sonuclar.filter((s) => s.tip === "mevzuat" && s.kaynak_kolu === "arsiv_sicak")).toHaveLength(0);
    const dogruTur = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", tur: "Kanun" });
    expect(dogruTur.sonuclar.filter((s) => s.tip === "mevzuat" && s.kaynak_kolu === "arsiv_sicak")).toHaveLength(1);
  });

  test("seri güvenliği: canlı eski seri (tertip 3) kanun, aynı numaralı arşiv (yeni seri) kaydıyla eşleştirilmez; ikisi de görünür", async () => {
    await yazBelge(ab, kanun("9501"), IKI_KANUN); // sıcak: yeni seri 9501 (tertip 5)
    const eski = canliKanun("9501", "222", "Eski Seri Kanun", { tertip: "3", rg_tarihi: "1950-01-02" });
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([eski]));
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", icerik: true });
    const kunyeler = zarf.sonuclar.filter((s): s is MevzuatKunye => s.tip === "mevzuat");
    expect(kunyeler).toHaveLength(2);
    const canliOge = kunyeler.find((k) => k.kimlik === "bedesten_mevzuat:222")!;
    expect(canliOge.eslesen_maddeler).toBeUndefined(); // yeni serinin maddeleri eski seriye YAZILMADI
    expect(canliOge.kaynak_kolu ?? null).toBeNull();
    const arsivOge = kunyeler.find((k) => k.kaynak_kolu === "arsiv_sicak")!;
    expect(arsivOge.eslesen_maddeler?.[0]?.tr_uri).toBe("tr://kanun/9501/m1");
    expect(zarf.uyari).not.toContain("bayat_veri"); // arşivden eklenen kaydı takip güncel sayıyor
    expect(zarf.uyari).not.toContain("kaynaklar_celisiyor"); // arşiv kaydı canlıyla çelişki üretmez
  });

  test("metin maskeli kalır: alıntıda ham TCKN yok", async () => {
    await yazBelge(ab, kanun("6098"), `${IKI_KANUN}\nMADDE 4 – Sentetik madde: kiracının kimlik no ${TCKN} olarak bildirilir.`);
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "kiracının kimlik bildirilir" });
    expect(JSON.stringify(zarf)).not.toContain(TCKN);
    const k = zarf.sonuclar[0] as MevzuatKunye;
    expect(k.eslesen_maddeler?.some((m) => m.alinti.includes("[TCKN]"))).toBe(true);
  });

  test("eşleşen bölüm cetveldeyse künyede eslesen_maddeler yoktur; hangi mevzuatta ve ne yapılacağı notta yazar", async () => {
    await yazBelge(ab, kanun("6098"), `${IKI_KANUN}\nMADDE 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.\n(1) SAYILI CETVEL\nBaşmüfettiş 1 500`);
    await yazBelge(ab, kanun("4857"), "İŞ KANUNU\nMADDE 1 – Başmüfettiş denetim yapar.");
    const ara = async (ifade: string): Promise<{ maddeler: Record<string, string[] | undefined>; notlar: string[] }> => {
      const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade });
      const kunyeler = zarf.sonuclar.filter((s): s is MevzuatKunye => s.tip === "mevzuat");
      return { maddeler: Object.fromEntries(kunyeler.map((k) => [k.mevzuat_no, k.eslesen_maddeler?.map((m) => m.madde_no)])), notlar: zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("eşleşen bölüm")) };
    };
    expect(await ara("başmüfettiş")).toEqual({
      maddeler: { "6098": undefined, "4857": ["1"] },
      notlar: ["eşleşen bölüm madde dışı (cetvel, ek): 6098; tamamı için mevzuat_getir'i madde vermeden çağırın"],
    });
    expect(await ara("bedelini ödemekle")).toEqual({ maddeler: { "6098": ["1"] }, notlar: [] });
    // En iyi eşleşme cetveldeyse yanında madde yazılsa da söylenir.
    await yazBelge(ab, kanun("657"), `MADDE 1 – Danışman ${"dolgu sözcüğü ".repeat(40)}.\nMADDE 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.\n(1) SAYILI CETVEL\nDanışman 2 300`);
    expect(await ara("danışman")).toEqual({
      maddeler: { "657": ["1"] },
      notlar: ["eşleşen bölüm madde dışı (cetvel, ek): 657; tamamı için mevzuat_getir'i madde vermeden çağırın"],
    });
    // Kanunun adı da numarasız parçadır ama cetvel değildir: neden döndüğü künyeden bellidir.
    for (const ifade of ["türk borçlar", "borçlar"]) expect(await ara(ifade), ifade).toEqual({ maddeler: { "6098": undefined }, notlar: [] });
    // Metin maddeyle başlıyorsa cetvel belgenin ikinci parçasıdır.
    await yazBelge(ab, kanun("5544"), "MADDE 1 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.\n(1) SAYILI CETVEL\nMüşavir 2 300");
    expect(await ara("müşavir")).toEqual({
      maddeler: { "5544": undefined },
      notlar: ["eşleşen bölüm madde dışı (cetvel, ek): 5544; tamamı için mevzuat_getir'i madde vermeden çağırın"],
    });
  });
});

describe("mevzuat kolu birim: maddeAdresi, ayniMevzuat, uyarı kümesi", () => {
  const k = (ozel: Record<string, unknown> = {}) => canliKanun("6098", "1", "TBK", ozel);
  test("maddeAdresi: kanun kimliğinden; önekli madde kendi adresiyle; çözülemeyenler null; kanun dışı tür türünden", () => {
    expect(maddeAdresi("tr://kanun/6098", k(), "49")).toBe("tr://kanun/6098/m49");
    expect(maddeAdresi("tr://kanun/6098", k(), "5_a")).toBe("tr://kanun/6098/m5-a");
    for (const [anahtar, parca] of [["ek_2", "ek-m2"], ["gecici_5", "gecici-m5"], ["gecici_5_a", "gecici-m5-a"], ["mukerrer_28", "mukerrer-m28"], ["mukerrer_20_b", "mukerrer-m20-b"], ["ek_gecici_1", "ek-gecici-m1"], ["muvakkat_1", "muvakkat-m1"]] as const) {
      expect(maddeAdresi("tr://kanun/6098", k(), anahtar), anahtar).toBe(`tr://kanun/6098/${parca}`);
    }
    for (const cozulmeyen of ["gecici", "ek", "gecici_ek_1", "ek_mukerrer_1"]) expect(maddeAdresi("tr://kanun/6098", k(), cozulmeyen), cozulmeyen).toBeNull();
    for (const harfiKatlanan of ["53_ç", "8_ı", "mukerrer_20_ç"]) expect(maddeAdresi("tr://kanun/6098", k(), harfiKatlanan), harfiKatlanan).toBeNull(); // `m53-c` 53/C'nin adresidir
    expect(maddeAdresi("tr://kanun/6098", k(), "")).toBeNull();
    const yon = k({ tur: "YONETMELIK", tr_uri: null, mevzuat_no: "46293", kimlik: "bedesten_mevzuat:9" });
    expect(maddeAdresi("bedesten_mevzuat:9", yon, "3")).toBe("tr://yonetmelik/46293/m3");
    expect(maddeAdresi("bedesten_mevzuat:9", yon, "gecici_1")).toBe("tr://yonetmelik/46293/gecici-m1");
    const khk = k({ tur: "KHK", tr_uri: null, mevzuat_no: "375", kimlik: "bedesten_mevzuat:8" });
    expect(maddeAdresi("bedesten_mevzuat:8", khk, "1")).toBe("tr://khk/375/m1");
    expect(maddeAdresi("bedesten_mevzuat:7", k({ tr_uri: null, kimlik: "bedesten_mevzuat:7" }), "1")).toBeNull(); // kanun ama kimliği tr://kanun değil: adres tahmin edilmez
    expect(maddeAdresi("bedesten_mevzuat:6", k({ tur: "", tr_uri: null }), "1")).toBeNull();
  });

  test("ayniMevzuat: aynı kimlik; kanunda ikisi de güncel seri; kanun dışında aynı numara ve tür", () => {
    expect(ayniMevzuat(k(), k({ kimlik: "bedesten_mevzuat:1" }))).toBe(true);
    expect(ayniMevzuat(k({ kimlik: "a" }), k({ kimlik: "b", tertip: "4" }))).toBe(true);
    expect(ayniMevzuat(k({ kimlik: "a", tertip: "3" }), k({ kimlik: "b" }))).toBe(false); // eski seri güncel adaşıyla eşleşmez
    expect(ayniMevzuat(k({ kimlik: "mevzuat_gov:1.3.6098", tertip: "3" }), k({ kimlik: "bedesten_mevzuat:1", tertip: "2" }))).toBe(true); // numara eski serinin içinde tekildir: iki kaynağın kaydı aynı kanundur
    expect(ayniMevzuat(k({ kimlik: "a", tertip: "3" }), k({ kimlik: "b", tertip: null }))).toBe(false);
    expect(ayniMevzuat(k({ kimlik: "a", tertip: null }), k({ kimlik: "b" }))).toBe(false); // seri bilinmiyor
    expect(ayniMevzuat(k({ kimlik: "a", mevzuat_no: "6099" }), k({ kimlik: "b" }))).toBe(false);
    const yon = (ozel: Record<string, unknown> = {}) => k({ kimlik: "y1", tur: "YONETMELIK", tr_uri: null, mevzuat_no: "46293", ...ozel });
    expect(ayniMevzuat(yon(), yon({ kimlik: "y2" }))).toBe(true);
    expect(ayniMevzuat(yon(), yon({ kimlik: "y2", tur: "KHK" }))).toBe(false);
    // M-5: tür karşılaştırması `slug` ile (Türkçe büyük/küçük harf ve aksan farkı yok sayılır; `arsivTurSuzgeci` ile aynı): Bedesten kodu ↔ tohum/mevzuat.gov yazımı aynı yönetmeliktir
    expect(ayniMevzuat(yon(), yon({ kimlik: "y2", tur: "Yönetmelik" }))).toBe(true);
    expect(ayniMevzuat(yon({ tur: "KANUN HÜKMÜNDE KARARNAME" }), yon({ kimlik: "y2", tur: "Kanun Hükmünde Kararname" }))).toBe(true);
    expect(ayniMevzuat(yon({ tur: "YONETMELIK" }), yon({ kimlik: "y2", tur: "KHK" }))).toBe(false); // farklı tür hâlâ eşleşmez
    expect(ayniMevzuat(yon({ tur: "" }), yon({ kimlik: "y2", tur: "" }))).toBe(false); // tür okunamadı: birleştirilmez
    expect(ayniMevzuat(yon(), k({ kimlik: "z" }))).toBe(false); // kanun ≠ yönetmelik
  });

  test("MEVZUAT_KOLU_UYARILARI arsiv_kolu_hata/ önekinde ve kapalı küme", () => {
    expect(MEVZUAT_KOLU_UYARILARI.every((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
    expect([...MEVZUAT_KOLU_UYARILARI]).toEqual(["arsiv_kolu_hata/kunye", "arsiv_kolu_hata/beklenmeyen", "arsiv_kolu_hata/zaman_asimi"]);
  });

  test("N-8: mevzuat içerik aramasında 12'den fazla terim kesilirse kolun notlar'ı bunu söyler", async () => {
    const uzun = "kira bedelini ödemekle yükümlü kiracı sözleşmeyi feshetmek isteyen taraf bildirim süresi içinde yazılı ihtar göndermek zorundadır";
    const kol = await arsivMevzuatAra(sahteBaglam(), { ifade: uzun });
    expect(kol.notlar).toContain(terimKesmeNotu(ftsSorgusu(uzun).kesilen));
    const kisa = await arsivMevzuatAra(sahteBaglam(), { ifade: "kira bedeli" });
    expect(kisa.notlar.some((n) => n.startsWith("arşiv araması"))).toBe(false);
  });

  test("arsivMevzuatAra asla fırlatmaz: bütçe aşımı zaman_asimi + basarisiz", async () => {
    // Takılan D1: hiçbir sorgu dönmez. Kolun KENDİ bütçesi (30 ms) `arsivAra`nın 5 sn'sinden önce dolar.
    const askida = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return () => ({ bind: () => ({ all: () => new Promise(() => undefined), first: () => new Promise(() => undefined), run: () => new Promise(() => undefined) }) });
        if (ad === "batch") return () => new Promise(() => undefined);
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const kol = await arsivMevzuatAra(sahteBaglam({ env: baglamEnv(askida) }), { ifade: "kira bedelini ödemekle" }, 30);
    expect(kol.uyarilar).toEqual(["arsiv_kolu_hata/zaman_asimi"]);
    expect(kol.basarisiz).toBe("zaman_asimi");
    expect(kol.ogeler).toEqual([]);
  });
});

// --- mevzuat_getir ---------------------------------------------------------------------------------------------------------

import { imlecShasi } from "../../src/derinlik";
import { sha256Hex } from "../../src/ozet";
import type { Belge } from "../../src/tipler";
import { KISMI_KANUN_NOTU } from "../../src/arsiv/mevzuat-kolu";

const canliBelge = async (metin: string): Promise<Belge> => ({ kunye: null, mime: "text/plain", metin, ham_sha256: await sha256Hex(metin), ham_b64: null, uyarilar: [] });
const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });
const kanunKunyesi = (): MevzuatKunye => canliKanun("6098", "104383", "Türk Borçlar Kanunu");

/** Canlı Bedesten düşük: `mevzuat_ara` (zincirin ilk adımı) hata verir. */
const bedestenDusuk = (sebep = "http_503"): SahteBekci => new SahteBekci().yanit("bedesten", "mevzuat_ara", hata(sebep));

describe("mevzuat_getir arşiv yedeği (Görev 12b)", () => {
  test("mevzuat_getir_arsivden_bayat_veri: canlı düşük, arşivde tam kanun var → bayat_veri + proceed_with_caveat + alinma_zamani", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = bedestenDusuk();

    const zarf = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098", depth: "full" });

    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sebep).toBeNull();
    expect(zarf.uyari).toContain("bayat_veri");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarf.belgeler).toHaveLength(1);
    const b = zarf.belgeler[0]!;
    expect(b.rol).toBe("ana");
    expect(b.metin).toContain("Kiracı kira bedelini ödemekle yükümlüdür.");
    expect(b.metin).toContain("MADDE 3");
    expect(b.kunye).toMatchObject({ tip: "mevzuat", mevzuat_no: "6098", kaynak_kolu: "arsiv_sicak", tamlik: "tam", alinma_zamani: ZAMAN });
    // canlı hata kaynaklar_durumu'nda korunur; arşiv ayrı bir kaynaktır
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "http_503" });
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "tamam", sebep: null });
    expect(zarf.kaynak.split(",")).toEqual(expect.arrayContaining(["bedesten", "arsiv"]));
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("arşivden"))).toBe(true);
    expect(Zarf.safeParse(zarf).success).toBe(true);
  });

  test("tohum kaynaklı kayıt arsiv_tohum olarak sunulur", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN, { kaynak_kolu: "arsiv_tohum" });
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri: "tr://kanun/6098", depth: "full" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.kunye).toMatchObject({ kaynak_kolu: "arsiv_tohum" });
    expect(zarf.uyari).toContain("bayat_veri");
  });

  test("madde isteği: arşiv metninden yalnız o madde döner (bayat_veri; sorgu_yorumu.maddeler)", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde: "2", depth: "full" });
    expect(zarf.durum).toBe("sonuc_var");
    const metin = zarf.belgeler[0]!.metin;
    expect(metin).toContain("MADDE 2");
    expect(metin).toContain("Kiralayan kiralananı");
    expect(metin).not.toContain("MADDE 3");
    expect(metin).not.toContain("MADDE 1");
    expect(zarf.sorgu_yorumu.maddeler).toEqual(["2"]);
    expect(zarf.uyari).toContain("bayat_veri");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("arşiv kopyasında fıkra canlıyla aynı kuralla ayrılır; olmayan fıkrada kopyanın eski olabildiği söylenir", async () => {
    await yazBelge(ab, kanun("6098"), "SENTETİK KANUN\nMADDE 1 – (1) Bir.\n(2) İki.\nMADDE 2 – Numarasız.");
    const iste = (madde: string, fikra: number): Promise<Zarf> => mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde, fikra, depth: "full" });
    const [vari, yoku, numarasiz] = [await iste("1", 2), await iste("1", 3), await iste("2", 1)];
    expect(vari.sorgu_yorumu.notlar).toContain("fıkra 2: «(2) İki.»");
    expect(vari.uyari.filter((u) => u.startsWith("fikra"))).toEqual([]);
    expect(yoku.uyari).toEqual(expect.arrayContaining(["bayat_veri", "fikra_yok"]));
    expect(yoku.sorgu_yorumu.notlar).toContain("madde 1 metninde fıkra 3 yok: maddenin son fıkrası 2; dönen metin güncel olmayabilir, sonradan eklenmiş olabilir");
    expect(numarasiz.uyari).toContain("fikra_duzeyi_desteklenmiyor");
  });

  test("arşiv kopyasında da: aynı adı taşıyan maddelerden hangisinin istendiği bilinmiyorsa fıkraya «yok» denmez; yapışık fıkralar ayrılır", async () => {
    await yazBelge(ab, kanun("6098"), "SENTETİK KANUN\nMADDE 1 – (1) Dava açılır.(2) Süresi geçerse mahkeme davaları ayırır.\nGeçici Madde 2 – (1) İlki.\nGeçici Madde 2 – (1) İkincisi.\n(2) Onun ikinci fıkrası.\nMADDE 3 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.");
    const iste = (madde: string, fikra: number): Promise<Zarf> => mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde, fikra, depth: "full" });
    const adas = await iste("geçici 2", 2);
    expect(adas.uyari).toEqual(expect.arrayContaining(["eslesme_belirsiz", "fikra_duzeyi_desteklenmiyor"]));
    expect(adas.uyari).not.toContain("fikra_yok");
    expect((await iste("1", 2)).sorgu_yorumu.notlar).toContain("fıkra 2: «(2) Süresi geçerse mahkeme davaları ayırır.»");
  });

  test("depth yazılmadıysa yedek de canlıyla aynı kurala uyar: madde istendiyse metni, sorgu varsa ilgili madde ve sıradaki çağrısı, ikisi de yoksa içindekiler (Tur 6 G)", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const iste = (o: Record<string, unknown>): Promise<Zarf> => mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", ...o });
    const [madde, ozut, iskelet] = [await iste({ madde: "2" }), await iste({ sorgu: "kiralananın teslimi" }), await iste({})];
    expect([madde, ozut, iskelet].map((z) => z.sorgu.depth)).toEqual(["full", "extract", "skeleton"]);
    expect(madde.belgeler[0]!.metin).toBe((await iste({ madde: "2", depth: "full" })).belgeler[0]!.metin);
    expect(ozut.belgeler[0]!.metin).toMatch(/^MADDE 2 – Kiralayan kiralananı/);
    expect(ozut.sorgu_yorumu.notlar).toContainEqual(expect.stringMatching(/^en ilgili madde 2; .*mevzuat_getir\(.*6098/));
    expect(iskelet.belgeler[0]!.metin).toMatch(/^Künye: /);
    expect([madde, ozut, iskelet].map((z) => z.sorgu_yorumu.notlar.includes(TAM_METIN_IPUCU))).toEqual([false, false, true]);
  });

  test("seçilen maddenin adını taşıyan başka madde varsa yedek de eslesme_belirsiz der, onu numarasıyla çağırmaz (Tur 6 G)", async () => {
    const [bir, iki] = ["GEÇİCİ MADDE 1- (Ek: 1/1/2020-85/3 md.) Şoför kadroları iptal edilmiştir.", "GEÇİCİ MADDE 1- (Ek: 1/1/2024-165/9 md.) Göç İdaresi kadroları ihdas edilmiştir."];
    await yazBelge(ab, kanun("6098"), ["MADDE 1 – Bir.", bir, iki, "MADDE 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n"));
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", sorgu: "göç idaresi" });
    expect(zarf.belgeler[0]!.metin).toMatch(/^GEÇİCİ MADDE 1 ?- .*Göç İdaresi kadroları ihdas edilmiştir\.$/);
    expect(zarf.uyari).toContain("eslesme_belirsiz");
    expect(zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("en ilgili madde"))).toEqual([expect.stringMatching(/^en ilgili madde geçici 1 \(bu adı taşıyan 1 başlık daha var\)(?!.*mevzuat_getir)/)]);
  });

  test("kenar başlıklı metinde madde arşivden de canlıdaki biçimde gelir: kendi başlığı üstünde, sonrakininki altında değil (Tur 6 B)", async () => {
    const metin = KENAR_BASLIKLI.join("\n\n");
    await yazBelge(ab, kanun("6098"), metin, { kaynak_kolu: "arsiv_tohum" });
    for (const [i, madde] of ["343", "344", "345"].entries()) {
      const canli = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([kanunKunyesi()])).yanit("bedesten", "mevzuat_metni", belgeYaniti(await canliBelge(metin)));
      for (const bekci of [bedestenDusuk(), canli]) {
        const zarf = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098", madde, depth: "full" });
        expect(zarf.belgeler[0]!.metin).toBe(KENAR_BASLIKLI[i]);
      }
    }
  });

  test("arşivden ayıklanan madde canlıdakiyle aynı notları taşır: adresi, kanundaki yazımı, ortak başlığı, ayrılan cetvel, sıra dışı madde", async () => {
    const satirlar = [
      "MADDE 1 – Bir.",
      "MADDE 2 – İki.",
      "MADDE 2/İ – Noktalı harfli.",
      "MADDE 3 – Üç.",
      "MADDE 3/C – C harfli.",
      "MADDE 3/Ç – Ç harfli.",
      "MADDE 77 – Başka bir düzenlemenin maddesi.",
      "Madde 4 ilâ 6 – (Mülga: 1/1/2020-7000/1 md.)",
      "MADDE 7 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
      "(1) SAYILI CETVEL",
      "Memur 5",
    ];
    await yazBelge(ab, kanun("6098"), satirlar.join("\n"));
    const iste = async (madde: string): Promise<{ metin: string; uyari: string[]; notlar: string }> => {
      const z = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde, depth: "full" });
      return { metin: z.belgeler[0]!.metin, uyari: z.uyari, notlar: z.sorgu_yorumu.notlar.join("\n") };
    };
    // `m3-c` 3/C'nin adresidir: 3/Ç istenince o adres verilmez, nedeni söylenir.
    const cedilla = await iste("3/Ç");
    expect(cedilla.metin).toBe(satirlar[5]);
    expect(cedilla.notlar).toContain("madde 3/Ç için tr:// adresi yazılmadı: adres harfi katlar (m3-c bu maddeyi açmaz)");
    expect(cedilla.notlar).not.toContain("madde_tr_uri");
    expect((await iste("3/C")).notlar).toContain("madde_tr_uri: tr://kanun/6098/m3-c");
    const noktali = await iste("2/I");
    expect(noktali.metin).toBe(satirlar[2]);
    expect(noktali.notlar).toContain("madde 2/I kanunda 2/İ olarak yazılı");
    expect(noktali.notlar).toContain("madde_tr_uri: tr://kanun/6098/m2-i");
    expect((await iste("5")).notlar).toContain("ortak başlık (madde 4–6)");
    const yurutme = await iste("7");
    expect(yurutme.metin).toBe(satirlar[8]);
    expect(yurutme.notlar).toContain(`yürütme maddesinden sonra gelen ${satirlar.slice(9).join("\n").length} karakterlik bölüm`);
    const yabanci = await iste("77");
    expect(yabanci.uyari).toContain("eslesme_belirsiz");
    expect(yabanci.notlar).toContain("kanunun kendi madde sırasına oturmuyor");
    for (const madde of ["1", "2", "3", "3/Ç", "7"]) expect((await iste(madde)).uyari, madde).not.toContain("eslesme_belirsiz");
  });

  test("önekli madde arşiv metninden de kendi adıyla, canlıdakiyle aynı uyarı ve notlarla gelir (Tur 5 H1)", async () => {
    const satirlar = ["MADDE 1 – Bir.", "Muvakkat Madde 1 – Eski yazım.", "Ek Madde 2 – İlk ek iki.", "Ek Madde 2 – İkinci ek iki.", "MADDE 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "Geçici Madde 9 – Eklenmiş madde."];
    await yazBelge(ab, kanun("6098"), satirlar.join("\n"));
    const iste = (madde: string): Promise<Zarf> => mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde, depth: "full" });
    for (const [madde, metin, ad, uyari, not] of [
      ["geçici 1", satirlar[1], "geçici 1", ["bayat_veri"], "madde geçici 1 kanunda muvakkat 1 olarak yazılı"],
      ["muvakkat 1", satirlar[1], "geçici 1", ["bayat_veri"], "madde_tr_uri: tr://kanun/6098/gecici-m1"],
      ["Ek Madde 2", satirlar[2], "ek 2", ["bayat_veri", "eslesme_belirsiz"], "ek 2 adını taşıyan 1 başlık daha var"],
      ["geçici 9", satirlar[5], "geçici 9", ["bayat_veri", "eslesme_belirsiz"], "madde geçici 9 kanunun yürütme maddesinden sonra duruyor"],
    ] as const) {
      const z = await iste(madde);
      expect([z.belgeler[0]?.metin, z.sorgu_yorumu.maddeler, z.uyari], madde).toEqual([metin, [ad], uyari]);
      expect(z.sorgu_yorumu.notlar.join("\n"), madde).toContain(not);
    }
    expect((await iste("geçici 2")).durum).toBe("kaynak_erisilemedi"); // düz 2 onun yerine geçmez
  });

  // Tur 2, Y2: dipnotlar arşiv yolunda da eklenir; tohum kopyalarında tanım hiç yoktur (ölçüldü: 678 mevzuatta 7.971 im, 0 tanım).
  const DIPNOTLU = ["MADDE 1 – Bir.[1]", "MADDE 2 – Giderler paylaştırılır.[39]", "(2) İkinci fıkra.[40]", "İstinaf yoluna başvurulabilen kararlar[44]", "MADDE 3 – Üç.", "MADDE 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür."];
  const TANIMLAR = ["[1] Bir.", "[39] 1/1/2020 tarihli ve 7000 sayılı Kanunla değiştirilmiştir.", "[40] Anayasa Mahkemesinin 15/11/2022 tarihli Kararı ile bu fıkra iptal edilmiştir.", "[44] Başlık değiştirilmiştir."];

  test("dönen maddenin dipnotları arşiv kopyasının sonundan gelir, komşunun imli başlığı atılır; iptal notu düşer ve sayfalama arşivden sürer", async () => {
    await yazBelge(ab, kanun("6098"), [...DIPNOTLU, ...TANIMLAR].join("\n"));
    const iste = (madde: string, o: Record<string, unknown> = {}) => mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde, depth: "full", ...o });
    const beklenen = `${DIPNOTLU.slice(1, 3).join("\n")}\n\nDipnotlar:\n${TANIMLAR.slice(1, 3).join("\n")}`;
    const zarf = await iste("2");
    expect(zarf.belgeler[0]!.metin).toBe(beklenen);
    expect(zarf.sorgu_yorumu.notlar).toContain("maddenin [40] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun");
    expect(zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("dipnot açıklamaları");

    let toplam = "";
    let imlec: string | null = null;
    let sayfa = 0;
    do {
      const b: Zarf["belgeler"][number] = (await iste("2", { max_tokens: 40, ...(imlec === null ? {} : { devam_imleci: imlec }) })).belgeler[0]!;
      toplam += b.metin;
      imlec = b.devam_imleci;
    } while (imlec !== null && ++sayfa < 20);
    expect(sayfa).toBeGreaterThan(0);
    expect(toplam).toBe(beklenen);
    expect((await iste("3")).belgeler[0]!.metin).toBe(`${DIPNOTLU.slice(3, 5).join("\n")}\n\nDipnotlar:\n${TANIMLAR[3]}`); // başlığın dipnotu (tur 3, Z2)
    expect((await iste("4")).sorgu_yorumu.notlar.join("\n")).not.toContain("metne alınmadı"); // yürütme maddesinden sonra yalnız dipnot var
  });

  test("başlığa ayraçsız yazılan dipnot numarası arşiv yolunda da maddenindir (TBK m.343)", async () => {
    const satirlar = ["Kira ilişkisinin devri [2]", "MADDE 1 – Bir.", "Genel olarak2", "MADDE 2 – İki.", "Belirlenmesi2[3]", "MADDE 3 – Üç."];
    await yazBelge(ab, kanun("6098"), [...satirlar, "[2] Bu madde sekiz yıl süreyle uygulanmaz.", "[3] İbare değiştirilmiştir."].join("\n"));
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde: "2", depth: "full" });
    expect(zarf.belgeler[0]!.metin).toBe(`${satirlar.slice(2, 4).join("\n")}\n\nDipnotlar:\n[2] Bu madde sekiz yıl süreyle uygulanmaz.`);
  });

  test("dipnot tanımı taşımayan arşiv kopyasında açıklamaların kopyada olmadığı söylenir", async () => {
    await yazBelge(ab, kanun("6098"), DIPNOTLU.join("\n"), { kaynak_kolu: "arsiv_tohum" });
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde: "2", depth: "full" });
    expect(zarf.belgeler[0]!.metin).toBe(DIPNOTLU.slice(1, 3).join("\n"));
    expect(zarf.sorgu_yorumu.notlar).toContain("dipnot açıklamaları arşiv kopyasında belirlenemedi ([39], [40]): bir bölümün iptal edildiğini yalnız dipnot söylüyor olabilir; resmi_link ile doğrulayın");
  });

  test("kismi_belge_tam_kanun_istegine_donmez: yalnız kismi kayıt varsa tam kanun arşivden dönmez; kaynak_erisilemedi sebebi korunur", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 5 – Tek madde okuması.", { tamlik: "kismi" });
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503"); // canlı sebep korunur
    expect(zarf.belgeler).toEqual([]);
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).not.toContain("arsiv");
    expect(zarf.sorgu_yorumu.notlar).toContain(KISMI_KANUN_NOTU);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(JSON.stringify(zarf)).not.toContain("Tek madde okuması"); // kısmi metin hiçbir yerde sızmadı
  });

  test("kismi kayıt, içerdiği maddeyi isteyene kısmi olarak (bayat_veri + tamlik: kismi) döner", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 5 – Tek madde okuması.", { tamlik: "kismi" });
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", madde: "5", depth: "full" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.kunye).toMatchObject({ tamlik: "kismi", kaynak_kolu: "arsiv_sicak" });
    expect(zarf.belgeler[0]!.metin).toContain("Tek madde okuması");
    expect(zarf.uyari).toContain("bayat_veri");
  });

  // Tur 3, M-11. Madde listesinden okunan madde önceki sürümde `kismi` kayıt oluyordu ve kayıt bunu söylemez; liste 1512'nin 2025'te kaldırılan m.157'sini 2008 metniyle taşıyor (ölçüldü).
  test.each<["kismi" | "tam", string[], string[]]>([
    ["kismi", ["bayat_veri", "metin_eski_olabilir"], ["arşivdeki kayıt kısmi: yalnız istenen madde sunuldu; madde metni eksik ya da eski olabilir"]],
    ["tam", ["bayat_veri"], []],
  ])("canlı kaynaklar düşükken %s kayıttan dönen maddenin uyarıları %j", async (tamlik, uyarilar, kismiNotu) => {
    const metin = "Madde 157 – Eski metin.";
    await yazBelge(ab, kanun("1512"), metin, { tamlik });
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri: "tr://kanun/1512/m157", depth: "full" });
    expect(zarf.belgeler[0]).toMatchObject({ metin, kunye: { tamlik } });
    expect([zarf.uyari, zarf.agent_action_hint]).toEqual([uyarilar, "proceed_with_caveat"]);
    expect(zarf.sorgu_yorumu.notlar.filter((n) => n.includes("kısmi"))).toEqual(kismiNotu);
  });

  test("arşivde olmayan madde istenirse arşiv yokluk kanıtı sayılmaz: canlı kaynak_erisilemedi sebebi kalır", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { mevzuat_no: "6098", madde: "99", depth: "full" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("arşiv") && n.includes("99"))).toBe(true);
  });

  test("canlı metin okundu ama madde içinde tanınmadı: arşiv kopyası uyarılarıyla sunulur, not canlıya ulaşılamadığını söylemez", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const dugum = (id: string, no: string) => MaddeDugumu.parse({ tip: "madde_dugumu", madde_id: id, madde_no: no, baslik: `Madde No: ${no}` });
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([kanunKunyesi()]))
      .yanit("bedesten", "madde_agaci", arama([dugum("d1", "1"), dugum("d5", "5")]))
      .yanit("bedesten", "mevzuat_metni", belgeYaniti(await canliBelge("MADDE 1 – Birinci madde.\nBozuk başlık 2 İkinci madde.\nMADDE 5 – Beşinci madde.")));
    const iste = (madde: string) => mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098", madde, depth: "full" });

    const zarf = await iste("2");
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toContain("Kiralayan kiralananı");
    expect(zarf.uyari).toEqual(expect.arrayContaining(["eslesme_belirsiz", "bayat_veri"]));
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    const notlar = zarf.sorgu_yorumu.notlar.join("\n");
    expect(notlar).toContain("madde Bedesten metninde bulunamadı");
    expect(zarf.sorgu_yorumu.notlar).toContain("canlı metin okundu, madde içinde bulunamadı: kaldırılmış olabilir; aşağıdaki, 20/1/2027 tarihli arşiv kopyasıdır");
    expect(notlar).not.toContain("canlı kaynaklardan alınamadı");

    // Arşivde de yoksa canlının sonucu kalır; hiçbir not canlıya ulaşılamadığını söylemez.
    const yok = await iste("4");
    expect([yok.durum, yok.sebep, yok.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
    expect(yok.sorgu_yorumu.notlar).toContain("arşivde madde 4 bulunamadı: arşivde bulunmamak yokluk kanıtı değildir");
    expect(`${notlar}\n${yok.sorgu_yorumu.notlar.join("\n")}`).not.toMatch(/ulaşılamadı|kaynak erişilemedi/);
  });

  test("canlı çalışıyorsa arşive hiç gidilmez (arşiv yalnız yedek): canlı metin döner, bayat_veri yok", async () => {
    await yazBelge(ab, kanun("6098"), "MADDE 1 – ESKİ ARŞİV METNİ.");
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([kanunKunyesi()]))
      .yanit("bedesten", "mevzuat_metni", belgeYaniti(await canliBelge("MADDE 1 – CANLI GÜNCEL METİN.")));
    const zarf = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toContain("CANLI GÜNCEL METİN");
    expect(zarf.belgeler[0]!.metin).not.toContain("ESKİ ARŞİV");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).not.toContain("arsiv");
  });

  test("canlı kanıtlı 'yok' derse (sonuc_yok) arşiv devreye girmez", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([]));
    const zarf = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098" });
    expect(zarf.durum).toBe("sonuc_yok");
    expect(zarf.belgeler).toEqual([]);
  });

  test("kaynak_aktif_degil (Bedesten kapalı) da canlı düşük sayılır: arşiv yedeği devreye girer", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const m = structuredClone(aktifJson);
    m.kaynaklar.bedesten.durum = "kapali";
    const zarf = await mevzuatGetirZarfi(baglam(new SahteBekci(), { manifestler: m }), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.uyari).toContain("bayat_veri");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "kaynak_aktif_degil" });
  });

  test("arşiv de yoksa canlı zarf aynen döner (kaynak_erisilemedi; arsiv girdisi ve bayat_veri yok)", async () => {
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { mevzuat_no: "6098" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).toEqual(["bedesten"]);
  });

  test("arşiv kapalıyken (arsiv: null) davranış Aşama 1 ile aynıdır", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503"), { arsiv: null }), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("arşiv"))).toBe(false);
  });

  // Arşivdeki `tr://kanun/<no>` yürürlükteki kanunun kopyasıdır: kaldırılmış metnin yerine geçemez (F5).
  test("mülga mevzuat isteğinde arşiv yedeği denenmez: aynı numaralı yürürlükteki kopya sunulmaz", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const mulga = canliKanun("6098", "335269", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", { tur: "MULGA", tr_uri: "tr://mulga/6098" });
    for (const girdi of [{ mevzuat_no: "6098" }, { tr_uri: "tr://mulga/6098" }, { mevzuat_no: "6098", madde: "2" }]) {
      const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([mulga])).yanit("bedesten", "mevzuat_metni", hata("http_503")).yanit("mevzuat_gov", "metin", hata("http_503"));
      const zarf = await mevzuatGetirZarfi(baglam(bekci), girdi);
      expect([zarf.durum, zarf.belgeler], JSON.stringify(girdi)).toEqual(["kaynak_erisilemedi", []]);
      expect(zarf.uyari, JSON.stringify(girdi)).toContain("mulga_mevzuat");
      expect(zarf.uyari, JSON.stringify(girdi)).not.toContain("bayat_veri");
      expect(zarf.kaynaklar_durumu.map((d) => d.kaynak), JSON.stringify(girdi)).not.toContain("arsiv");
    }
    // Arama da alınamadı, kaydın türü öğrenilemedi: istenen yine mülga belgedir.
    const aramasiz = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { tr_uri: "tr://mulga/6098" });
    expect([aramasiz.durum, aramasiz.belgeler, aramasiz.uyari.includes("bayat_veri")]).toEqual(["kaynak_erisilemedi", [], false]);
  });

  describe("Kanun dışı tür (tur 23, 11): daha önce okunmuş kopya numarasından bulunur", () => {
    const METIN = "SENTETİK SİLME YÖNETMELİĞİ\nMADDE 1 – (1) Birinci madde.\nMADDE 2 – (1) Sentetik silme kuralı.\nMADDE 3 – (1) Üçüncü madde.";
    const yonetmelik = (id: string, ozel: Record<string, unknown> = {}): MevzuatKunye => canliKanun("24038", id, "SENTETİK SİLME YÖNETMELİĞİ", { tur: "KKY", tr_uri: null, ...ozel });

    test("yönetmelik maddesi arşivden yaşıyla döner; kaynağa ikinci istek gitmez", async () => {
      await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
      const bekci = bedestenDusuk("http_503");
      const zarf = await mevzuatGetirZarfi(baglam(bekci), { tr_uri: "tr://yonetmelik/24038/m2" });
      expect([zarf.durum, zarf.sebep]).toEqual(["sonuc_var", null]);
      expect(zarf.belgeler[0]!.metin).toContain("Sentetik silme kuralı");
      expect(zarf.belgeler[0]!.metin).not.toContain("Üçüncü madde");
      expect(zarf.belgeler[0]!.kunye).toMatchObject({ kimlik: "bedesten_mevzuat:9001", mevzuat_no: "24038", kaynak_kolu: "arsiv_sicak", alinma_zamani: ZAMAN });
      expect(zarf.uyari).toEqual(expect.arrayContaining(["bayat_veri", "metin_eski_olabilir"]));
      expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
      const notlar = zarf.sorgu_yorumu.notlar.join("\n");
      expect(notlar).toContain("canlı kaynaklardan alınamadı (http_503)");
      expect(notlar).toContain("aynı numarayı başka bir yönetmelik de taşıyabilir");
      expect(notlar).toContain("Resmî Gazete'de arayın");
      expect(notlar).not.toContain("tr://kanun/");
      expect(bekci.cagrilar.map(({ istek }) => `${istek.kaynak}/${istek.islem}`)).toEqual(["bedesten/mevzuat_ara"]);
    });

    test.each([
      ["mevzuat_gov", "arşivdeki metin mevzuat.gov.tr'dendir: işlenmiş son değişiklik 24/5/2025 (RG 32909). Güncel hâli için 24/5/2025 gününden sonrasını Resmî Gazete'de arayın"],
      ["bedesten", "mevzuatın tam metnine işlenmiş son değişiklik 24/5/2025 (RG 32909): sonraki değişiklikler metinde yok. Güncel hâli için o günden sonrasını Resmî Gazete'de arayın"],
    ])("eskilik notu kaydın metninin geldiği kaynağa göredir (%s)", async (kaynak, not) => {
      await yazBelge(ab, yonetmelik("9001"), METIN.replace("(1) Sentetik", "(Değişik:RG-24/5/2025-32909) (1) Sentetik"), { kaynak, tamlik: "tam", vektorle: false });
      const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { tr_uri: "tr://yonetmelik/24038/m2" });
      expect(zarf.belgeler[0]!.kunye).toMatchObject({ kaynak: "bedesten", kaynak_kolu: "arsiv_sicak" }); // künye metnin kaynağını söylemez
      expect(zarf.uyari).toEqual(expect.arrayContaining(["bayat_veri", "metin_eski_olabilir"]));
      expect(zarf.sorgu_yorumu.notlar).toContain(not);
    });

    test("bütün metin de döner; `nereden: arsiv` aynı kopyayı verir", async () => {
      await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
      for (const nereden of ["otomatik", "arsiv"]) {
        const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("zaman_asimi")), { tr_uri: "tr://yonetmelik/24038", depth: "full", nereden });
        expect([zarf.durum, zarf.belgeler[0]?.metin.includes("Üçüncü madde")], nereden).toEqual(["sonuc_var", true]);
      }
    });

    test.each([
      ["tr://teblig/24038", "TEBLIGLER"],
      ["tr://khk/24038", "KHK"],
      ["tr://cbk/24038", "CB_KARARNAME"],
    ])("%s yalnız kendi türündeki kaydı verir", async (tr_uri, tur) => {
      await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
      expect((await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri, depth: "full" })).durum).toBe("kaynak_erisilemedi");
      await yazBelge(ab, yonetmelik("9002", { tur, ad: "SENTETİK ÖBÜR TÜR" }), METIN, { tamlik: "tam", vektorle: false });
      const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri, depth: "full" });
      expect([zarf.durum, zarf.belgeler[0]?.kunye]).toMatchObject(["sonuc_var", { kimlik: "bedesten_mevzuat:9002" }]);
    });

    test("numarayı arşivde iki yönetmelik taşıyorsa hiçbiri sunulmaz, adları söylenir", async () => {
      await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
      await yazBelge(ab, yonetmelik("9002", { tur: "UY", ad: "SENTETİK ÜNİVERSİTE YÖNETMELİĞİ" }), METIN, { tamlik: "tam", vektorle: false });
      const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri: "tr://yonetmelik/24038", depth: "full" });
      expect([zarf.durum, zarf.sebep, zarf.belgeler]).toEqual(["kaynak_erisilemedi", "http_503", []]);
      expect(zarf.uyari).toContain("eslesme_belirsiz");
      expect(zarf.sorgu_yorumu.notlar.join("\n")).toMatch(/2 yönetmelik.*SENTETİK SİLME YÖNETMELİĞİ.*SENTETİK ÜNİVERSİTE YÖNETMELİĞİ/);
    });

    describe("canlı liste geldi, metin servisi düşük", () => {
      const BASKA = yonetmelik("9500", { tur: "UY", ad: "SENTETİK BAŞKA ÜNİVERSİTE YÖNETMELİĞİ" });
      const metinsiz = (...liste: MevzuatKunye[]): SahteBekci =>
        [["bedesten", "mevzuat_metni"], ["bedesten", "madde_agaci"], ["mevzuat_gov", "ara"], ["mevzuat_gov", "metin"]].reduce(
          (b, [kaynak, islem]) => b.yanit(kaynak!, islem!, hata("http_503")),
          new SahteBekci().yanit("bedesten", "mevzuat_ara", arama(liste)),
        );
      const iste = (bekci: SahteBekci) => mevzuatGetirZarfi(baglam(bekci), { tr_uri: "tr://yonetmelik/24038/m2" });

      test.each([
        ["başka kaydı", [BASKA]],
        ["iki kaydı", [BASKA, yonetmelik("9001")]],
      ])("%s gösteriyorsa arşivdeki metin verilmez, adlar yazılır", async (_, liste) => {
        await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
        const zarf = await iste(metinsiz(...liste));
        expect([zarf.durum, zarf.belgeler, zarf.uyari.includes("bayat_veri")]).toEqual(["kaynak_erisilemedi", [], false]);
        expect(zarf.uyari).toContain("eslesme_belirsiz");
        expect(zarf.sorgu_yorumu.notlar.join("\n")).toMatch(/arşivde 24038 .*SENTETİK SİLME YÖNETMELİĞİ.*canlı listede.*SENTETİK BAŞKA ÜNİVERSİTE YÖNETMELİĞİ.*verilmedi/);
      });

      // CBK 34: aynı numarayı bir de kaldırılmış kararname taşıyor. İstenen yürürlüktekidir.
      test("yürürlükteki tek kaydın yanında mülga kayıt da varsa kopya verilir", async () => {
        const cbk = yonetmelik("9001", { tur: "CB_KARARNAME", ad: "SENTETİK KARARNAME" });
        const mulga = yonetmelik("9800", { tur: "MULGA_CBK", ad: "BAŞKA KARARNAME", tr_uri: "tr://mulga/24038" });
        await yazBelge(ab, cbk, METIN, { tamlik: "tam", vektorle: false });
        const iste34 = (...liste: MevzuatKunye[]) => mevzuatGetirZarfi(baglam(metinsiz(...liste)), { tr_uri: "tr://cbk/24038/m2" });
        const zarf = await iste34(cbk, mulga);
        expect([zarf.durum, zarf.belgeler[0]?.kunye, zarf.uyari.includes("bayat_veri")]).toMatchObject(["sonuc_var", { kimlik: "bedesten_mevzuat:9001" }, true]);
        const iki = await iste34(cbk, { ...cbk, kimlik: "bedesten_mevzuat:9002", ad: "İKİNCİ KARARNAME" }, mulga);
        expect([iki.durum, iki.belgeler, iki.uyari.includes("eslesme_belirsiz")]).toEqual(["kaynak_erisilemedi", [], true]);
      });

      test("liste önbellekteyse kaynak bütünüyle düşünce de ona bakılır", async () => {
        await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
        await iste(metinsiz(BASKA));
        const zarf = await iste(bedestenDusuk());
        expect([zarf.durum, zarf.belgeler]).toEqual(["kaynak_erisilemedi", []]);
        expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("SENTETİK BAŞKA ÜNİVERSİTE YÖNETMELİĞİ");
      });

      test("arşivdeki kaydı tek başına gösteriyorsa kopya verilir, arşivde aynı numaralı başka kayıt olsa da", async () => {
        await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
        await yazBelge(ab, BASKA, METIN.replace("silme kuralı", "başka kural"), { tamlik: "tam", vektorle: false });
        const zarf = await iste(metinsiz(yonetmelik("9001")));
        expect([zarf.durum, zarf.belgeler[0]?.kunye]).toMatchObject(["sonuc_var", { kimlik: "bedesten_mevzuat:9001" }]);
        expect(zarf.belgeler[0]!.metin).toContain("Sentetik silme kuralı");
        expect(zarf.uyari).toContain("bayat_veri");
      });
    });

    test("okunmamış yönetmelik ve arşivde çıkmayan madde yok sayılmaz", async () => {
      const yok = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri: "tr://yonetmelik/24038/m2" });
      expect([yok.durum, yok.sebep, yok.uyari.includes("bayat_veri")]).toEqual(["kaynak_erisilemedi", "http_503", false]);
      expect(yok.sorgu_yorumu.notlar.join("\n")).toContain("arşivde 24038 numaralı yönetmelik yok");
      await yazBelge(ab, yonetmelik("9001"), METIN, { tamlik: "tam", vektorle: false });
      const maddesiz = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { tr_uri: "tr://yonetmelik/24038/m99" });
      expect([maddesiz.durum, maddesiz.sorgu_yorumu.notlar.some((n) => n.includes("yokluk kanıtı değildir"))]).toEqual(["kaynak_erisilemedi", true]);
    });

    test("aynı numaralı kanunun kopyası yönetmelik diye sunulmaz", async () => {
      await yazBelge(ab, kanun("6098"), IKI_KANUN);
      const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { tr_uri: "tr://yonetmelik/6098", depth: "full" });
      expect([zarf.durum, zarf.uyari.includes("bayat_veri")]).toEqual(["kaynak_erisilemedi", false]);
    });
  });

  test("seri koruması: sıcakta tertibi güncel olmayan (koruma öncesi yazılmış) kayıt arşivden sunulmaz", async () => {
    await eskiSeriKanunYaz(ab, "9501", "3", IKI_KANUN); // koruma öncesi yazılmış satır benzetimi (`belgeYaz` kapısı bilinçli yok, bkz. kanun-seri.ts; yazıcılar korur); okuma yine denetler
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { mevzuat_no: "9501", depth: "full" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("seri"))).toBe(true);
  });

  test("M-1 mevzuat_ara içerik araması da okurken seri denetler: tertibi güncel olmayan/bilinmeyen kanun satırı sunulmaz (eslesen_maddeler yeni seri adresini taşımaz)", async () => {
    await eskiSeriKanunYaz(ab, "9501", "3", IKI_KANUN); // koruma öncesi yazılmış eski seri kanun
    await eskiSeriKanunYaz(ab, "9502", null, IKI_KANUN); // tertibi bilinmeyen
    await yazBelge(ab, kanun("6098"), IKI_KANUN); // güncel seri: sunulur
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "kira bedelini ödemekle", icerik: true });
    const numaralar = zarf.sonuclar.map((s) => (s as MevzuatKunye).mevzuat_no);
    expect(numaralar).toEqual(["6098"]);
    expect(JSON.stringify(zarf)).not.toContain("tr://kanun/9501");
    expect(JSON.stringify(zarf)).not.toContain("tr://kanun/9502");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("seri") && n.includes("2"))).toBe(true); // atlanan kayıt sayısı notta
    // yalnız eski seri varsa arşivden hiçbir şey çıkmaz: zarf canlının (boş) sonucudur, yokluk kanıtı da değildir
    await temizle();
    await eskiSeriKanunYaz(ab, "9501", "3", IKI_KANUN);
    const z2 = await mevzuatAraZarfi(baglam(new SahteBekci()), { ifade: "kira bedelini ödemekle", icerik: true });
    expect(z2.sonuclar).toEqual([]);
    expect(z2.sorgu_yorumu.notlar.some((n) => n.includes("seri"))).toBe(true);
  });

  test("devam_imleci: arşiv kopyasından üretilen imleç arşivden sürer; başka kopyanın imleci arşivden sunulmaz", async () => {
    const uzun = Array.from({ length: 40 }, (_, i) => `MADDE ${i + 1} – ${"Kira sözleşmesi hükmü sentetik uzun metin. ".repeat(12)}`).join("\n");
    await yazBelge(ab, kanun("6098"), uzun);
    const ilk = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", depth: "full", max_tokens: 300 });
    expect(ilk.durum).toBe("sonuc_var");
    const imlec = ilk.belgeler[0]!.devam_imleci;
    expect(imlec).not.toBeNull();
    expect(ilk.uyari).toContain("bayat_veri");

    const devam = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", depth: "full", max_tokens: 300, devam_imleci: imlec! });
    expect(devam.durum).toBe("sonuc_var");
    expect(devam.uyari).toContain("bayat_veri");
    expect(devam.belgeler[0]!.metin).not.toBe(ilk.belgeler[0]!.metin);

    // Başka bir kopyadan (canlı) üretilmiş imleç: özet farklı → arşiv sunulmaz, canlı sebep kalır.
    const canliMetin = "MADDE 1 – CANLI KOPYA. ".repeat(400);
    const canliBekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([kanunKunyesi()]))
      .yanit("bedesten", "mevzuat_metni", belgeYaniti(await canliBelge(canliMetin)));
    const canliIlk = await mevzuatGetirZarfi(baglam(canliBekci), { mevzuat_no: "6098", depth: "full", max_tokens: 300 });
    const canliImlec = canliIlk.belgeler[0]!.devam_imleci;
    expect(canliImlec).not.toBeNull();
    expect(imlecShasi(canliImlec)).not.toBe(imlecShasi(imlec));
    const yabanciIstek = { mevzuat_no: "6098", depth: "full", max_tokens: 300, devam_imleci: canliImlec! };
    await Promise.all(bekleyenler.splice(0));
    expect((await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), yabanciIstek)).uyari).not.toContain("bayat_veri"); // aynı gün okunan canlı metin yanıt önbelleğinden sürer
    await yanitOnbelleginiBosalt();
    const yabanci = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), yabanciIstek);
    expect(yabanci.durum).toBe("kaynak_erisilemedi");
    expect(yabanci.sebep).toBe("http_503");
    expect(yabanci.uyari).not.toContain("bayat_veri");
    expect(yabanci.sorgu_yorumu.notlar.some((n) => n.includes("devam_imleci"))).toBe(true);
  });

  test("gerekce: true ile arşivden dönülürse ana metin gelir ve gerekçenin arşivde olmadığı notlanır; gerekçe imleci arşive yönlenmez", async () => {
    await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", depth: "full", gerekce: true });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler.map((b) => b.rol)).toEqual(["ana"]);
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("gerekçe") && n.includes("arşiv"))).toBe(true);
    const imlecli = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503")), { mevzuat_no: "6098", depth: "full", gerekce: true, devam_imleci: Buffer.from(JSON.stringify({ ofset: 10, sha: "a".repeat(64), b: 1 })).toString("base64url") });
    expect(imlecli.durum).toBe("kaynak_erisilemedi");
    expect(imlecli.uyari).not.toContain("bayat_veri");
  });

  test("metin maskeli kalır: arşivden dönen mevzuatta ham TCKN yok", async () => {
    await yazBelge(ab, kanun("6098"), `${IKI_KANUN}\nMADDE 4 – Sentetik madde: kimlik no ${TCKN} bildirilir.`);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk()), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.belgeler[0]!.metin).toContain("[TCKN]");
    expect(JSON.stringify(zarf)).not.toContain(TCKN);
  });

  test("arşiv hatası (D1) canlı hatasını bozmaz: kaynak_erisilemedi + arsiv erisilemedi + arsiv_kolu_hata", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE kimlik|FROM parca WHERE belge_kimlik/i);
    const zarf = await mevzuatGetirZarfi(baglam(bedestenDusuk("http_503"), { arsiv: sahteBaglam({ env: baglamEnv(db) }) }), { mevzuat_no: "6098", depth: "full" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "erisilemedi" });
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
  });
});

describe("mevzuat_getir: yeni metinde bulunamayan madde arşivdeki kopyayı ezmez (tur 2, Y4)", () => {
  const YENI = "MADDE 1 – Birinci madde.\nMADDE 5 – Beşinci madde.";
  const ARSIVDEKI = `MADDE 1 – Bir.\nMADDE 2 – ${"İkinci maddenin arşivdeki uzun metni. ".repeat(30).trim()}\nMADDE 3 – Üç.`;
  /** Canlı metin `metin`; hamı R2'ye yazılabilir, arşiv iletileri `kuyruk`ta toplanır. */
  const kur = async (metin: string, ek: Partial<FederasyonBaglami> = {}, kunye = kanunKunyesi()) => {
    const bayt = new TextEncoder().encode(metin);
    const belge: Belge = { ...(await canliBelge(metin)), ham_sha256: await sha256Hex(bayt), ham_b64: btoa(Array.from(bayt, (b) => String.fromCharCode(b)).join("")) };
    const kuyruk = new SahteKuyruk();
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([kunye]))
      .yanit("bedesten", "madde_agaci", arama(["1", "5"].map((no) => MaddeDugumu.parse({ tip: "madde_dugumu", madde_id: `d${no}`, madde_no: no, baslik: `Madde No: ${no}` }))))
      .yanit("bedesten", "madde_getir", hata("http_404"))
      .yanit("bedesten", "mevzuat_metni", belgeYaniti(belge));
    const iste = async (madde: string, o: Record<string, unknown> = {}): Promise<Zarf> => {
      const z = await mevzuatGetirZarfi(baglam(bekci, { env: kuyrukluEnv(kuyruk), ...ek }), { tr_uri: kunye.tr_uri, madde, depth: "full", ...o });
      await Promise.all(bekleyenler.splice(0));
      return z;
    };
    return { iste, istekSayisi: () => bekci.cagrilar.splice(0).length, tamliklar: () => kuyruk.gonderilen.splice(0).map((m) => ("tamlik" in m ? m.tamlik : null)), hamVar: async () => (await env.HAM.head(hamAnahtari("bedesten", kanunKunyesi().kimlik, belge.ham_sha256)!)) !== null };
  };

  test("arşivdeki kopya maddeyi taşıyorsa yeni metnin yalnız hamı saklanır: ikinci sayfa ve yinelenen istek aynı yanıtı alır", async () => {
    await yazBelge(ab, kanun("6098"), ARSIVDEKI);
    const { iste, tamliklar, hamVar } = await kur(YENI);
    const ilk = await iste("2", { max_tokens: 100 });
    expect([ilk.durum, ilk.uyari]).toEqual(["sonuc_var", ["eslesme_belirsiz", "bayat_veri"]]);
    expect([tamliklar(), await hamVar()]).toEqual([[], true]);
    const devam = await iste("2", { max_tokens: 100, devam_imleci: ilk.belgeler[0]!.devam_imleci });
    expect(devam.belgeler[0]!.metin).not.toBe(ilk.belgeler[0]!.metin);
    expect((await iste("2", { max_tokens: 100 })).belgeler).toEqual(ilk.belgeler);
    // Başka kopyanın imleci: arşiv sunulmaz ama maddeyi taşıdığı biliniyor.
    const yabanci = await iste("2", { devam_imleci: btoa(JSON.stringify({ ofset: 10, sha: "a".repeat(64), b: "x" })).replaceAll("=", "") });
    expect([yabanci.durum, tamliklar()]).toEqual(["kaynak_erisilemedi", []]);
  });

  test("madde yeni metinde bulunursa metin arşive tam olarak gider", async () => {
    await yazBelge(ab, kanun("6098"), ARSIVDEKI);
    const { iste, tamliklar } = await kur(YENI);
    expect((await iste("5")).belgeler[0]!.metin).toBe("MADDE 5 – Beşinci madde.");
    expect(tamliklar()).toEqual(["tam"]);
  });

  test("aynı gün ikinci maddesi istenen kanun yanıt önbelleğinden (gerçek KV) gelir, arşive yeniden gönderilmez", async () => {
    const { iste, istekSayisi, tamliklar } = await kur(YENI);
    expect([(await iste("5")).durum, istekSayisi(), tamliklar()]).toEqual(["sonuc_var", 2, ["tam"]]);
    const z = await iste("1");
    expect([z.belgeler[0]!.metin, istekSayisi(), tamliklar()]).toEqual(["MADDE 1 – Birinci madde.", 0, []]);
    expect(z.sorgu_yorumu.notlar.filter((n) => /^adim: bedesten\.\w+ tamam \(önbellek: \d\d\.\d\d\.\d{4} \d\d:\d\d tarihinde alındı\)$/.test(n))).toHaveLength(2);
  });

  test("arşivde o madde, sunulabilir kayıt ya da hiç kayıt yoksa yeni metin arşive gider", async () => {
    const { iste, tamliklar } = await kur(YENI);
    expect((await iste("4")).durum).toBe("kaynak_erisilemedi");
    expect(tamliklar()).toEqual(["tam"]); // kayıt yok
    await yazBelge(ab, kanun("6098"), ARSIVDEKI);
    expect((await iste("4")).durum).toBe("kaynak_erisilemedi");
    expect(tamliklar()).toEqual(["tam"]); // kayıtta m.4 yok
    await temizle();
    await eskiSeriKanunYaz(ab, "6098", "3", ARSIVDEKI);
    expect((await iste("2")).durum).toBe("kaynak_erisilemedi");
    expect(tamliklar()).toEqual(["tam"]); // kaydın serisi belirsiz: sunulmaz, korunmaz da
  });

  test("arşiv kapalıysa ya da tür Kanun değilse kopyaya bakılmaz: yeni metin arşive gider", async () => {
    await yazBelge(ab, kanun("6098"), ARSIVDEKI);
    const khk = canliKanun("6098", "104999", "Sentetik KHK", { tur: "KHK", tr_uri: "tr://khk/6098" });
    for (const { iste, tamliklar } of [await kur(YENI, { arsiv: null }), await kur(YENI, {}, khk)]) {
      expect((await iste("2")).durum).toBe("kaynak_erisilemedi");
      expect(tamliklar()).toEqual(["tam"]);
    }
  });

  test("hiç madde başlığı tanınmayan yeni metin de kopyayı ezmez; not «kaldırılmış olabilir» demez", async () => {
    await yazBelge(ab, kanun("6098"), ARSIVDEKI);
    const { iste, tamliklar } = await kur("Biçimi bozuk metin.");
    const z = await iste("2");
    expect([z.durum, tamliklar()]).toEqual(["sonuc_var", []]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("canlı kaynaklardan alınamadı (ayristirma)");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("kaldırılmış olabilir");
  });

  test("numarası ortak kanunda (657) tr:// adresi olanın metni okunamazsa onun arşiv kopyası sunulur, öbür kanunun aynı numaralı maddesi değil (F6)", async () => {
    await yazBelge(ab, kanun("657"), "MADDE 1 – Memurlar, bir.\nMADDE 5 – Memurlar, beş.");
    const harita = await canliBelge("MADDE 1 – Harita, bir.\nMADDE 5 – Harita, beş.");
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([canliKanun("657", "105418", "Harita Kanunu", { tertip: "3", tr_uri: null }), canliKanun("657", "102924", "Devlet Memurları Kanunu")]))
      .yanit("bedesten", "madde_agaci", hata("http_503"))
      .yanit("bedesten", "mevzuat_metni", ({ govde }) => ((govde as { mevzuat_id: string }).mevzuat_id === "105418" ? belgeYaniti(harita) : hata("http_503")))
      .yanit("mevzuat_gov", "ara", hata("http_503"));
    const z = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "657", madde: "5", depth: "full" });
    expect([z.durum, z.belgeler[0]!.metin]).toEqual(["sonuc_var", "MADDE 5 – Memurlar, beş."]);
    expect(z.uyari).toEqual(["eslesme_belirsiz", "bayat_veri"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/«Devlet Memurları Kanunu» \(metni okunamadı; [^)]+\); «Harita Kanunu» \(bakılmadı; [^)]+\)/);
    expect(bekci.kaynaga("bedesten", "mevzuat_metni")).toHaveLength(1);
  });

  test("arşive bakılamadıysa kopyanın maddeyi taşıdığı varsayılır", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE kimlik|FROM parca WHERE belge_kimlik/i);
    const { iste, tamliklar, hamVar } = await kur(YENI, { arsiv: sahteBaglam({ env: baglamEnv(db) }) });
    expect((await iste("2")).uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
    expect([tamliklar(), await hamVar()]).toEqual([[], true]);
  });
});

// --- resmi_gazete_ara ------------------------------------------------------------------------------------------------------

import { resmiGazeteAraZarfi } from "../../src/araclar/resmi-gazete";
import { RG_ARSIV_NOTU } from "../../src/arsiv/mevzuat-kolu";
import { istanbulZamani, RGKalemi } from "../../src/tipler";
import { rgKalemi } from "./sicak-ortak";

const gunEkle = (gun: string, n: number): string => new Date(Date.parse(`${gun}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const BUGUN = istanbulZamani(Date.now()).slice(0, 10);
const DUN = gunEkle(BUGUN, -1);
const ONCEKI = gunEkle(BUGUN, -2);

/** Sıcak depodaki RG fihrist kalemi (`takip.ts` ile aynı biçim: metin = başlık, `kismi`, vektörsüz). */
async function arsivRgKalemi(tarih: string, sira: number, baslik: string, mukerrer: number | null = null): Promise<RGKalemi> {
  const k = rgKalemi({
    tarih,
    sira,
    mukerrer,
    baslik,
    kimlik: `resmi_gazete:${tarih.replaceAll("-", "")}${mukerrer === null ? "" : `M${mukerrer}`}-${sira}`,
    url: `https://ornek.test/rg/${tarih}/${sira}`,
    resmi_link: `https://ornek.test/rg/${tarih}/${sira}`,
  });
  await yazBelge(ab, k, baslik, { tamlik: "kismi", vektorle: false });
  return k;
}
const canliRg = (tarih: string, sira: number, baslik: string): RGKalemi =>
  RGKalemi.parse({ tip: "rg", kaynak: "resmi_gazete", kimlik: `resmi_gazete:${tarih.replaceAll("-", "")}-${sira}`, tarih, mukerrer: null, sira, baslik, url: `https://www.resmigazete.gov.tr/${tarih}/${sira}`, bicim: "htm", resmi_link: `https://www.resmigazete.gov.tr/${tarih}/${sira}`, tr_uri: `tr://rg/${tarih}/${sira}` });

describe("mevzuat_getir yedeği: 200 kodlu engel sayfası kanun metni sayılmaz, arşivi ezmez (Tur 7 O, I-1)", () => {
  /** Yedeğin yanıtı GERÇEK adaptörden: engel sayfası HTTP 200 ile gelir. */
  const govMetni = async (sayfa: string, girdi = { tur: 1, no: "6098", tertip: "5" }): Promise<CagriSonucu> => {
    const istemci = new KaynakIstemcisi(aktifJson.kaynaklar.mevzuat_gov as never, "test/0.1 (+https://ornek.test)", {
      fetchFn: (async () => new Response(sayfa, { status: 200, headers: { "content-type": "text/html" } })) as never,
      gunluk: () => undefined,
    });
    try {
      return { tamam: true, veri: await metinGetir(istemci, girdi) };
    } catch (e) {
      return hata((e as { sebep: string }).sebep);
    }
  };
  const TANINAN = "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Your support ID is: 1234567890</body></html>";
  const TANINMAYAN = "<html><head><title>Bilgi</title></head><body><p>İşleminiz güvenlik nedeniyle durduruldu.</p></body></html>";
  /** İletinin saati arşiv kopyasından YENİ olmalı: eski ileti zaten yazılmaz, «ezilmedi» denetimi boşa geçerdi. */
  const SONRA = new Date(Date.parse(ZAMAN) + 86_400_000);
  const satirlar = async () => (await DB.prepare("SELECT b.kimlik, b.kaynak, b.tamlik, b.alinma_zamani, (SELECT group_concat(ham, ' | ') FROM parca p WHERE p.belge_kimlik = b.kimlik) AS metin FROM belge b").all()).results;

  test.each([
    ["bütün kanun, arşivde kopya var", TANINAN, true, "tr://kanun/6098"],
    ["bütün kanun, arşivde kopya var; cümle tanınmıyor", TANINMAYAN, true, "tr://kanun/6098"],
    ["tek madde, arşivde kopya var", TANINMAYAN, true, "tr://kanun/6098/m1"],
    ["tek madde, arşivde kopya yok", TANINMAYAN, false, "tr://kanun/6098/m1"],
    ["tek madde, arşivde kopya yok; tanınan cümle", TANINAN, false, "tr://kanun/6098/m1"],
  ])("%s", async (_ad, sayfa, arsivli, tr_uri) => {
    if (arsivli) await yazBelge(ab, kanun("6098"), IKI_KANUN);
    const once = await satirlar();
    const gonderilen: ArsivMesaji[] = [];
    const ortam = Object.create(env, { ARSIV_KUYRUK: { value: { send: async (m: ArsivMesaji) => void gonderilen.push(structuredClone(m)) }, enumerable: true } }) as typeof env;
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([canliKanun("6098", "104383", "Türk Borçlar Kanunu")]))
      .yanit("bedesten", "mevzuat_metni", hata("http_503"))
      .yanit("bedesten", "madde_agaci", hata("http_503"))
      .yanit("mevzuat_gov", "ara", arama([canliKanun("6098", "x", "TÜRK BORÇLAR KANUNU", { kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:1.5.6098", tur: "1" })]))
      .yanit("mevzuat_gov", "metin", await govMetni(sayfa));
    const z = await mevzuatGetirZarfi(baglam(bekci, { env: ortam }), { tr_uri, depth: "full" });
    await Promise.all(bekleyenler.splice(0));
    expect(bekci.kaynaga("mevzuat_gov", "metin")).toHaveLength(1); // yedek gerçekten denendi
    const iletiler = gonderilen.map((body, i) => ({ id: String(i), timestamp: SONRA, attempts: 1, body, ack: () => undefined, retry: () => undefined }));
    await arsivKuyruguIsle({ queue: "q", messages: iletiler } as unknown as MessageBatch<ArsivMesaji>, ortam, ab);
    expect(await satirlar()).toEqual(once); // sağlam kopya ezilmedi, yeni kayıt açılmadı
    if (arsivli) {
      expect(z.durum).toBe("sonuc_var");
      expect(z.belgeler[0]!.metin).toContain("Kiracı kira bedelini ödemekle yükümlüdür");
    } else {
      expect(z.durum).toBe("kaynak_erisilemedi");
    }
    expect(JSON.stringify(z)).not.toMatch(/support ID|güvenlik nedeniyle/u);
  });

  test("yönetmelik: cümlesi tanınmayan kısa sayfa arşivdeki `tam` kopyayı ezmez (düzeltme 2, Y-1)", async () => {
    const yonetmelik = canliKanun("46293", "9001", "SENTETİK YÖNETMELİK", { tur: "KKY", tertip: "5", tr_uri: null });
    await yazBelge(ab, yonetmelik, "SENTETİK YÖNETMELİK\nMADDE 1 – Sağlam arşiv metni.\nMADDE 2 – İkinci madde.", { tamlik: "tam", vektorle: false });
    const once = await satirlar();
    expect(once).toMatchObject([{ tamlik: "tam", metin: expect.stringContaining("Sağlam arşiv metni") }]);
    const gonderilen: ArsivMesaji[] = [];
    const ortam = Object.create(env, { ARSIV_KUYRUK: { value: { send: async (m: ArsivMesaji) => void gonderilen.push(structuredClone(m)) }, enumerable: true } }) as typeof env;
    const bekci = new SahteBekci()
      .yanit("bedesten", "mevzuat_ara", arama([yonetmelik]))
      .yanit("bedesten", "mevzuat_metni", hata("http_503"))
      .yanit("bedesten", "madde_agaci", hata("http_503"))
      .yanit("mevzuat_gov", "metin", await govMetni(TANINMAYAN, { tur: 7, no: "46293", tertip: "5" }));
    const z = await mevzuatGetirZarfi(baglam(bekci, { env: ortam }), { tr_uri: "tr://yonetmelik/46293", depth: "full" });
    await Promise.all(bekleyenler.splice(0));
    expect(bekci.kaynaga("mevzuat_gov", "metin")).toHaveLength(1); // yedek gerçekten denendi
    const iletiler = gonderilen.map((body, i) => ({ id: String(i), timestamp: SONRA, attempts: 1, body, ack: () => undefined, retry: () => undefined }));
    await arsivKuyruguIsle({ queue: "q", messages: iletiler } as unknown as MessageBatch<ArsivMesaji>, ortam, ab);
    expect(await satirlar()).toEqual(once);
    expect([z.durum, z.uyari.includes("bayat_veri")]).toEqual(["sonuc_var", true]); // tur 23, 11: sağlam arşiv kopyası numarasından bulunur
    expect(z.belgeler[0]!.metin).toContain("Sağlam arşiv metni");
    expect(JSON.stringify(z)).toContain("ayristirma_kaymasi"); // nedeni yanıtta yazar
    expect(JSON.stringify(z)).not.toContain("güvenlik nedeniyle");
  });
});

describe("resmi_gazete_ara arşiv fihristi (Görev 12b)", () => {
  test("rg_canli_duserse_arsiv_fihristi_bayatsiz: geçmiş gün için arşiv kalemleri bayat_veri olmadan döner", async () => {
    await arsivRgKalemi(DUN, 2, "Cumhurbaşkanı Kararı (arşiv)");
    await arsivRgKalemi(DUN, 1, "Kanun (arşiv)");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));

    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN });

    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sebep).toBeNull();
    const kalemler = zarf.sonuclar.filter((s): s is RGKalemi => s.tip === "rg");
    expect(kalemler.map((k) => [k.sira, k.baslik])).toEqual([
      [1, "Kanun (arşiv)"],
      [2, "Cumhurbaşkanı Kararı (arşiv)"],
    ]);
    expect(kalemler[0]).toMatchObject({ kaynak_kolu: "arsiv_sicak", tamlik: "kismi", alinma_zamani: ZAMAN, tr_uri: `tr://rg/${DUN}/1` });
    expect(zarf.uyari).not.toContain("bayat_veri"); // geçmiş günün fihristi değişmez
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "resmi_gazete")).toMatchObject({ durum: "erisilemedi", sebep: "http_503" });
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toEqual({ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 2 });
    expect(zarf.kaynak.split(",")).toEqual(expect.arrayContaining(["resmi_gazete", "arsiv"]));
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat"); // canlı erişilemedi
    expect(zarf.sorgu_yorumu.notlar).toContain(RG_ARSIV_NOTU);
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.startsWith("eksik_gunler:"))).toBe(false); // gün arşivden dolduruldu
    expect(zarf.toplam).toBe(2);
    expect(Zarf.safeParse(zarf).success).toBe(true);
  });

  test("bugünün fihristi arşivden dönerse bayat_veri eklenir (gün içinde büyüyebilir)", async () => {
    await arsivRgKalemi(BUGUN, 1, "Bugünkü kalem");
    const zarf = await resmiGazeteAraZarfi(baglam(new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"))), { tarih: BUGUN });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.uyari).toContain("bayat_veri");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("canlı fihrist çalışıyorsa arşive gidilmez (arşivdeki farklı kalem görünmez)", async () => {
    await arsivRgKalemi(DUN, 7, "Yalnız arşivde");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", arama([canliRg(DUN, 1, "Canlı kalem")]));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.sonuclar.map((s) => (s as RGKalemi).baslik)).toEqual(["Canlı kalem"]);
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).not.toContain("arsiv");
    expect(zarf.agent_action_hint).toBe("auto_proceed");
  });

  test("aralıkta yalnız düşen gün arşivden dolar: canlı günün kalemleri önce, arşivdekiler ardına; kaynak_kolu ayrımı korunur", async () => {
    await arsivRgKalemi(DUN, 1, "Arşiv günü kalemi");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", (i) => ((i.govde as { gun?: string }).gun === ONCEKI ? arama([canliRg(ONCEKI, 1, "Canlı gün kalemi")]) : hata("http_503")));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih_bas: ONCEKI, tarih_bit: DUN });
    expect(zarf.durum).toBe("sonuc_var");
    const kalemler = zarf.sonuclar.filter((s): s is RGKalemi => s.tip === "rg");
    expect(kalemler.map((k) => k.baslik)).toEqual(["Canlı gün kalemi", "Arşiv günü kalemi"]);
    expect(kalemler[0]!.kaynak_kolu ?? null).toBeNull();
    expect(kalemler[1]!.kaynak_kolu).toBe("arsiv_sicak");
    expect(zarf.uyari).not.toContain("bayat_veri");
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.startsWith("eksik_gunler:"))).toBe(false);
  });

  test("arşivde de olmayan düşen gün eksik_gunler olarak kalır (dürüst eksik gün)", async () => {
    await arsivRgKalemi(DUN, 1, "Arşiv günü kalemi");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih_bas: ONCEKI, tarih_bit: DUN });
    expect(zarf.durum).toBe("sonuc_var");
    const eksik = zarf.sorgu_yorumu.notlar.find((n) => n.startsWith("eksik_gunler:"));
    expect(eksik).toContain(ONCEKI);
    expect(eksik).not.toContain(DUN);
  });

  test("404 notu yalnız boş kalan gün için yazılır: arşivden dolan gün için «gazete çıkmamış olabilir» denmez", async () => {
    await arsivRgKalemi(DUN, 1, "Arşiv günü kalemi");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_404"));
    const notlar = async (girdi: Record<string, string>) => (await resmiGazeteAraZarfi(baglam(bekci), girdi)).sorgu_yorumu.notlar.join("\n");
    expect(await notlar({ tarih: DUN })).not.toContain("yayımlanmamış");
    expect(await notlar({ tarih_bas: ONCEKI, tarih_bit: DUN })).toContain("sayfası bulunamayan günde (404) gazete çıkmamış ya da henüz yayımlanmamış olabilir");
  });

  test("arşivde de yoksa Aşama 1 ile aynı: kaynak_erisilemedi, arsiv girdisi yok", async () => {
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).toEqual(["resmi_gazete"]);
    expect(zarf.uyari).not.toContain("bayat_veri");
  });

  test("mükerrer sayının fihristi: yalnız o mükerrerin kalemleri döner", async () => {
    await arsivRgKalemi(DUN, 1, "Normal sayı kalemi");
    await arsivRgKalemi(DUN, 1, "Mükerrer 1 kalemi", 1);
    await arsivRgKalemi(DUN, 1, "Mükerrer 2 kalemi", 2);
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const m1 = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN, mukerrer: 1 });
    expect(m1.sonuclar.map((s) => (s as RGKalemi).baslik)).toEqual(["Mükerrer 1 kalemi"]);
    expect((m1.sonuclar[0] as RGKalemi).tr_uri).toBe(`tr://rg/${DUN}/M1/1`);
    const normal = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN });
    expect(normal.sonuclar.map((s) => (s as RGKalemi).baslik)).toEqual(["Normal sayı kalemi"]); // mükerrer kalemleri normal sayıya karışmaz
  });

  test("künyesi anahtarla çelişen satır fihrist kalemi sayılmaz (anahtar `tr://rg/<gün>/…` ama künye başka günün)", async () => {
    await arsivRgKalemi(DUN, 1, "Doğru gün kalemi");
    await arsivRgKalemi(DUN, 2, "Çelişen kalem");
    // künye_json'daki tarihi başka bir güne çevir (anahtar DUN kalır): veri tutarsızlığı kanıt değildir, kalem sunulmaz
    await DB.prepare("UPDATE belge SET kunye_json = json_set(kunye_json, '$.tarih', ?1) WHERE kimlik = ?2").bind(ONCEKI, `tr://rg/${DUN}/2`).run();
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci), { tarih: DUN });
    expect(zarf.sonuclar.map((s) => (s as RGKalemi).baslik)).toEqual(["Doğru gün kalemi"]);
  });

  test("arşiv hatası canlı hatasını bozmaz: kaynak_erisilemedi + arsiv erisilemedi + arsiv_kolu_hata", async () => {
    const { db } = hataliDb(DB, /FROM belge WHERE tur = 'rg'/i);
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci, { arsiv: sahteBaglam({ env: baglamEnv(db) }) }), { tarih: DUN });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_503");
    expect(zarf.kaynaklar_durumu.find((d) => d.kaynak === "arsiv")).toMatchObject({ durum: "erisilemedi" });
    expect(zarf.uyari.some((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
  });

  test("arşiv kapalıyken (arsiv: null) davranış Aşama 1 ile aynıdır", async () => {
    await arsivRgKalemi(DUN, 1, "Arşiv kalemi");
    const bekci = new SahteBekci().yanit("resmi_gazete", "fihrist", hata("http_503"));
    const zarf = await resmiGazeteAraZarfi(baglam(bekci, { arsiv: null }), { tarih: DUN });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.kaynaklar_durumu.map((d) => d.kaynak)).toEqual(["resmi_gazete"]);
  });
});

// --- RG read-through üreticisi (Görev 12b ek 2) ----------------------------------------------------------------------------

import { trKaynaginiOku } from "../../src/araclar/kaynak";
import { rgKalemZarfi } from "../../src/araclar/resmi-gazete";
import { arsivKuyruguIsle } from "../../src/arsiv/kuyruk";
import { sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import type { ArsivMesaji } from "../../src/arsiv/tipler";
import { hamAnahtari } from "../../src/ham-depo";
import { metinGetir } from "../../src/kaynak/adaptorler/mevzuat-gov";
import { KaynakIstemcisi } from "../../src/kaynak/istemci";

class SahteKuyruk {
  readonly gonderilen: ArsivMesaji[] = [];
  sendHatasi = false;
  send = async (govde: ArsivMesaji): Promise<void> => {
    if (this.sendHatasi) throw new Error("sahte_kuyruk_hatasi");
    this.gonderilen.push(structuredClone(govde));
  };
}
const kuyrukluEnv = (kuyruk: SahteKuyruk): typeof env => Object.create(env, { ARSIV_KUYRUK: { value: kuyruk, enumerable: true } }) as typeof env;

const RG_HTML = "<html><body><p>Sentetik Resmî Gazete kalem metni: kira bedeli artış oranı belirlenmiştir.</p></body></html>";
async function rgBelge(html = RG_HTML, metin = "ADAPTÖRÜN-METNİ-KULLANILMAMALI"): Promise<Belge> {
  const bayt = new TextEncoder().encode(html);
  let b64 = "";
  for (const b of bayt) b64 += String.fromCharCode(b);
  return { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(bayt), ham_b64: btoa(b64), uyarilar: [] };
}
const ILETI_ZAMANI = new Date("2026-12-20T09:15:00.000Z");
function ileti(govde: unknown) {
  const m = { id: crypto.randomUUID(), timestamp: ILETI_ZAMANI, body: govde, attempts: 1, ackSayisi: 0, retryler: [] as unknown[], ack: () => void m.ackSayisi++, retry: (s?: unknown) => void m.retryler.push(s) };
  return m as unknown as Message<ArsivMesaji> & { ackSayisi: number; retryler: unknown[] };
}
const toplu = (...iletiler: Message<ArsivMesaji>[]): MessageBatch<ArsivMesaji> => ({ queue: "ustaz-arsiv-ici", messages: iletiler, retryAll: () => undefined, ackAll: () => undefined }) as unknown as MessageBatch<ArsivMesaji>;

describe("RG read-through: canlı okunan kalem arşiv kuyruğuna gider (Görev 12b ek 2)", () => {
  const rgBekci = async (kalem: RGKalemi, belge?: Belge): Promise<SahteBekci> =>
    new SahteBekci().yanit("resmi_gazete", "fihrist", arama([kalem])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(belge ?? (await rgBelge())));
  const adres = (k: RGKalemi) => ({ tarih: k.tarih, mukerrer: null, sira: k.sira });

  test("rg_kalemi_canli_okununca_ham_yazilir_ve_kuyruga_gider; tüketici sıcağa TAM olarak alır (başlık düzeyindeki kısmi kaydın yerine)", async () => {
    const kalem = canliRg(DUN, 3, "Kira bedeli artış oranı tebliği");
    await yazBelge(ab, kalem, kalem.baslik, { tamlik: "kismi", vektorle: false }); // takip.ts'nin yazdığı başlık düzeyindeki kayıt
    expect((await sicakBelgeGetir(ab, `tr://rg/${DUN}/3`))?.tamlik).toBe("kismi");
    const kuyruk = new SahteKuyruk();
    const belge = await rgBelge();
    const bekci = await rgBekci(kalem, belge);

    const zarf = await rgKalemZarfi(baglam(bekci, { env: kuyrukluEnv(kuyruk) }), adres(kalem), { depth: "full" }, {});
    expect(zarf.durum).toBe("sonuc_var");
    await Promise.all(bekleyenler.splice(0));

    // ham R2'ye yazıldı (içerik adresli) ve ileti gitti: metin iletide YOK
    expect(await env.HAM.head(hamAnahtari("resmi_gazete", kalem.kimlik, belge.ham_sha256)!)).not.toBeNull();
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toEqual({ kaynak: "resmi_gazete", kimlik: kalem.kimlik, ham_sha256: belge.ham_sha256, kunye: kalem, tamlik: "tam" });
    expect(JSON.stringify(kuyruk.gonderilen[0])).not.toContain("kira bedeli artış oranı belirlenmiştir");

    // uçtan uca: tüketici aynı `ham-metin.ts` çıkarıcısıyla metni R2'den çıkarır ve kısmi kaydı TAM ile yükseltir
    const m = ileti(kuyruk.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    const sicak = await sicakBelgeGetir(ab, `tr://rg/${DUN}/3`);
    expect(sicak?.tamlik).toBe("tam");
    expect(sicak?.metin).toContain("kira bedeli artış oranı belirlenmiştir");
    expect(sicak?.metin).not.toContain("ADAPTÖRÜN-METNİ-KULLANILMAMALI");
  });

  test("uzun kalemin bölümü (…/b<k>) arşive ve gece takibinin kayıtlarına dokunmaz; kanonik okuma tek belge yazar", async () => {
    const kalem = canliRg(DUN, 3, "Sentetik torba kanun");
    await yazBelge(ab, kalem, kalem.baslik, { tamlik: "kismi", vektorle: false }); // takibin yazdığı başlık düzeyindeki kayıt
    const satirlar = Array.from({ length: 900 }, (_, i) => `MADDE ${i + 1}- ${"sentetik kanun metni ".repeat(4)}`);
    const kuyruk = new SahteKuyruk();
    const bekci = await rgBekci(kalem, await rgBelge(`<html><body>${satirlar.map((s) => `<p>${s}</p>`).join("")}</body></html>`, satirlar.join("\n")));
    const ctx = baglam(bekci, { env: kuyrukluEnv(kuyruk) });
    const kayitlar = async () => [(await DB.prepare("SELECT * FROM belge ORDER BY kimlik").all()).results, (await DB.prepare("SELECT * FROM is_durumu ORDER BY 1").all()).results, (await env.HAM.list()).objects.map((o) => o.key)];
    const once = await kayitlar();

    const ikinci = await trKaynaginiOku(`${kalem.tr_uri}/b2`, ctx);
    await Promise.all(bekleyenler.splice(0));
    expect(ikinci.belgeler[0]!.kunye).toMatchObject({ kimlik: kalem.kimlik, tr_uri: kalem.tr_uri, sonraki_bolum: `${kalem.tr_uri}/b3` });
    expect(kuyruk.gonderilen).toEqual([]);
    expect(await kayitlar()).toEqual(once);

    // Kanonik okumanın yanıtı da sıradaki bölümü gösterir; arşive giden künye göstermez.
    expect((await trKaynaginiOku(kalem.tr_uri!, ctx)).belgeler[0]!.kunye).toMatchObject({ sonraki_bolum: `${kalem.tr_uri}/b2` });
    await Promise.all(bekleyenler.splice(0));
    expect(kuyruk.gonderilen).toEqual([expect.objectContaining({ kunye: kalem, tamlik: "tam" })]);
    await arsivKuyruguIsle(toplu(ileti(kuyruk.gonderilen[0])), env, ab);
    const rg = (await DB.prepare("SELECT kimlik, kunye_json AS kunye FROM belge WHERE tur = 'rg'").all<{ kimlik: string; kunye: string }>()).results;
    expect(rg.map((r) => r.kimlik)).toEqual([kalem.tr_uri]);
    expect(rg[0]!.kunye).not.toContain("sonraki_bolum");
    expect((await sicakBelgeGetir(ab, kalem.tr_uri!))?.metin).toContain("MADDE 900-"); // arşivdeki metin bölünmez
  });

  test("resmi_gazete olculecek iken (aktif değil) canlı okuma yapılmaz: ne ham ne ileti", async () => {
    const kalem = canliRg(DUN, 3, "Kalem");
    const kuyruk = new SahteKuyruk();
    const m = structuredClone(aktifJson) as typeof aktifJson;
    (m.kaynaklar.resmi_gazete as { durum: string }).durum = "olculecek";
    const bekci = await rgBekci(kalem);
    const zarf = await rgKalemZarfi(baglam(bekci, { env: kuyrukluEnv(kuyruk), manifestler: m }), adres(kalem), { depth: "full" }, {});
    await Promise.all(bekleyenler.splice(0));
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("kaynak_aktif_degil");
    expect(bekci.kaynaga("resmi_gazete")).toEqual([]);
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("ham_saklama kapalıysa ileti de gitmez (manifest politikası)", async () => {
    const kalem = canliRg(DUN, 3, "Kalem");
    const kuyruk = new SahteKuyruk();
    const m = structuredClone(aktifJson) as typeof aktifJson;
    (m.kaynaklar.resmi_gazete as { ham_saklama: boolean }).ham_saklama = false;
    const zarf = await rgKalemZarfi(baglam(await rgBekci(kalem), { env: kuyrukluEnv(kuyruk), manifestler: m }), adres(kalem), { depth: "full" }, {});
    await Promise.all(bekleyenler.splice(0));
    expect(zarf.durum).toBe("sonuc_var");
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("kuyruk gönderimi düşerse yanıt etkilenmez (sabit hata günlüğü)", async () => {
    const kalem = canliRg(DUN, 3, "Kalem");
    const kuyruk = new SahteKuyruk();
    kuyruk.sendHatasi = true;
    const hataSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const zarf = await rgKalemZarfi(baglam(await rgBekci(kalem, await rgBelge(RG_HTML, "Sentetik Resmî Gazete kalem metni.")), { env: kuyrukluEnv(kuyruk) }), adres(kalem), { depth: "full" }, {});
    await Promise.all(bekleyenler.splice(0));
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toContain("Sentetik Resmî Gazete kalem metni");
    expect(hataSpy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "arsiv_kuyruk_hatasi" }));
  });
});

// --- iki kanunun ortak kısaltması ---------------------------------------------------------------------------------------------

/** `TMK` 4721 ve 3713, `TTK` 6102 ve 2634, `KMK` 634 ve 5607, `KTK` 2918 ve 4925: hangisinin arandığını konu söyler (tur 6, şerit N). Metinler kısaltılmış, sentetiktir. */
describe("kısaltma yürürlükteki iki kanunu gösteriyorsa ilk sonucu konu belirler", () => {
  const KANUNLAR: Record<string, [ad: string, ...maddeler: string[]]> = {
    "4721": ["TÜRK MEDENİ KANUNU", "MADDE 5 – Bu Kanunun genel nitelikli hükümleri özel hukuk ilişkilerine uygulanır.", "MADDE 7 – Resmî sicil ve senetler, belgeledikleri olguların doğruluğuna kanıt oluşturur.", "MADDE 981 – Zilyetliğin korunması: zilyet, her türlü gasp veya saldırıyı kuvvet kullanarak defedebilir."],
    "3713": ["TERÖRLE MÜCADELE KANUNU", "MADDE 5 – Terör suçu için tayin edilecek cezalarda yarı oranında artırım yapılır.", "MADDE 7 – Terör örgütünün propagandasını yapan kişi hapis cezası ile cezalandırılır."],
    "6102": ["TÜRK TİCARET KANUNU", "MADDE 54 – Haksız rekabet: dürüstlük kuralına aykırı davranışlar haksız ve hukuka aykırıdır.", "MADDE 124 – Ticaret şirketleri kollektif, komandit, anonim, limited ve kooperatif şirketlerdir."],
    "2634": ["TURİZMİ TEŞVİK KANUNU", "MADDE 5 – Turizm yatırımı ve işletmesi belgesi almak zorunludur.", "MADDE 8 – Taşınmaz malların turizm amaçlı tahsisi yapılır."],
    "634": ["KAT MÜLKİYETİ KANUNU", "MADDE 3 – Kat mülkiyeti ve kat irtifakı arsa payına bağlıdır.", "MADDE 20 – Kat malikleri ortak gider ve avans payına katılmakla yükümlüdür."],
    "5607": ["KAÇAKÇILIKLA MÜCADELE KANUNU", "MADDE 3 – Kaçak sigara ve tütün mamulünü ülkeye sokan kişi cezalandırılır.", "MADDE 13 – Kaçak eşya müsadere edilir."],
    "2918": ["KARAYOLLARI TRAFİK KANUNU", "MADDE 50 – Hız sınırı yönetmelikte gösterilir.", "MADDE 85 – İşletenin hukuki sorumluluğu müteselsildir."],
    "5237": ["TÜRK CEZA KANUNU", "MADDE 141 – Zilyedinin rızası olmadan başkasına ait taşınır bir malı yarar sağlamak maksadıyla alan kimseye hapis cezası verilir.", "MADDE 143 – Hırsızlık suçunun gece vakti işlenmesi hâlinde ceza artırılır.", "MADDE 157 – Hileli davranışlarla bir kimseyi aldatıp onun zararına yarar sağlayan kişi cezalandırılır.", "MADDE 158 – Dolandırıcılık suçunun dinî duyguların istismarıyla işlenmesi hâlinde ceza artırılır."],
    "6698": ["KİŞİSEL VERİLERİN KORUNMASI KANUNU", "MADDE 10 – Veri sorumlusu, ilgili kişilere kimliğini ve verilerin hangi amaçla işleneceğini bildirir.", "MADDE 18 – Aydınlatma yükümlülüğünü yerine getirmeyenlere idari para cezası verilir."],
    "6098": ["TÜRK BORÇLAR KANUNU", "MADDE 344 – Kira bedelinin artışı bir önceki kira yılındaki artış oranını geçemez.", "MADDE 345 – Kira bedelinin belirlenmesine ilişkin dava her zaman açılabilir."],
    "4857": ["İŞ KANUNU", "MADDE 14 – Çağrı üzerine çalışma yazılı sözleşmeyle kararlaştırılır.", "MADDE 17 – Bildirim süresine uymayan taraf ihbar tazminatı öder.", "MADDE 120 – 1475 sayılı Kanunun kıdem tazminatı hükmü yürürlüktedir."],
    "1475": ["İŞ KANUNU", "MADDE 14 – Kıdem tazminatı: işçiye her tam yıl için otuz günlük ücreti tutarında kıdem tazminatı ödenir."],
    "5464": ["BANKA KARTLARI VE KREDİ KARTLARI KANUNU", "MADDE 12 – Hırsızlık ya da dolandırıcılık sonucu kullanılan karttan doğan zarar."],
    "5953": ["BASIN İŞ KANUNU", "MADDE 6 – Gazeteciye kıdem tazminatı kıdemi beş yılı doldurunca ödenir."],
    "4925": ["KARAYOLU TAŞIMA KANUNU", "MADDE 6 – Taşımacının sorumluluğu yolcunun araca binmesiyle başlar.", "MADDE 8 – Taşımacı eşyanın kaybından sorumludur."],
  };
  const canli = (no: string): MevzuatKunye => canliKanun(no, `c${no}`, KANUNLAR[no]![0]);
  const ara = async (ifade: string) => {
    const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", (istek) => {
      const no = String((istek.govde as { mevzuat_no?: unknown }).mevzuat_no);
      if (no === "2004") return arama([canliKanun("2004", "c2004", "İCRA VE İFLAS KANUNU")]); // arşivde metni yok
      return arama(no in KANUNLAR ? [canli(no)] : []);
    });
    const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade });
    const k = zarf.sonuclar as MevzuatKunye[];
    return { zarf, nolar: k.map((x) => x.mevzuat_no), maddeler: (k[0]!.eslesen_maddeler ?? []).map((m) => m.tr_uri), istek: bekci.kaynaga("bedesten", "mevzuat_ara").length, notu: (bas: string) => zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith(bas)) };
  };
  beforeEach(async () => {
    for (const [no, [ad, ...maddeler]] of Object.entries(KANUNLAR)) await yazBelge(ab, kanun(no, { ad }), [ad, ...maddeler].join("\n"), { vektorle: false });
    for (let i = 1; i <= 12; i++) await yazBelge(ab, kanun(`${7000 + i}`, { ad: `${i}. DENEME KANUNU` }), `${i}. DENEME KANUNU\nMADDE 1 – Bu Kanunun amacı ${i} numaralı işleri düzenlemektir.\nMADDE 7 – Yürürlük.`, { vektorle: false });
  });

  test.each([
    ["TMK 7/2 terör örgütü propagandası", "3713", "7"],
    ["KMK 3/5 kaçak sigara", "5607", "3"],
    ["TMK 5 artırım terör suçu", "3713", "5"],
    ["KTK taşımacının sorumluluğu", "4925", "6"],
  ])("%s → %s", async (ifade, no, madde) => {
    const r = await ara(ifade);
    expect([r.nolar[0], r.maddeler[0]]).toEqual([no, `tr://kanun/${no}/m${madde}`]);
    expect(r.zarf.sonuclar[0]).toMatchObject({ kaynak_kolu: "canli" });
    expect(r.istek).toBe(2);
    expect(r.notu("arama_yolu:").join()).toContain(`${no} = ${KANUNLAR[no]![0]}`);
  });

  test.each([
    ["TMK zilyetliğin korunması", "4721", "981"],
    ["KMK ortak gider", "634", "20"],
    ["KTK hız sınırı", "2918", "50"],
    ["TTK haksız rekabet", "6102", "54"],
  ])("%s → %s", async (ifade, no, madde) => {
    const r = await ara(ifade);
    expect([r.nolar[0], r.maddeler[0], r.istek]).toEqual([no, `tr://kanun/${no}/m${madde}`, 1]);
    expect(r.zarf.uyari).not.toContain("eslesme_belirsiz");
  });

  // İstenen madde konuyla eşleşmiyorsa numara başka bir kanunundur: kıdem tazminatı 1475 m. 14'tedir, 4857 m. 14 çağrı üzerine çalışmadır.
  test.each(["İş Kanunu m. 14 kıdem tazminatı", "İş K. m.14 kıdem tazminatı", "4857 m. 14 kıdem tazminatı", "4857 sayılı İş Kanunu madde 14 kıdem tazminatı", "kıdem tazminatı İş Kanunu m. 14"])("%s: öbür kanunlar kalır, uyarı söyler", async (ifade) => {
    const r = await ara(ifade);
    expect(r.nolar.slice(0, 2)).toEqual(["4857", "1475"]);
    expect((r.zarf.sonuclar[1] as MevzuatKunye).eslesen_maddeler![0]!.tr_uri).toBe("tr://kanun/1475/m14");
    expect(r.maddeler).toEqual(["tr://kanun/4857/m14", "tr://kanun/4857/m120", "tr://kanun/4857/m17"]); // istenen madde eşleşmese de başta
    expect(r.zarf).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining(["eslesme_belirsiz"]) });
    expect(r.notu("eslesme_belirsiz:")).toEqual(["eslesme_belirsiz: 4857 = İŞ KANUNU madde 14: arşivdeki metni «kıdem tazminatı» sözünü taşımıyor; maddeyi açıp doğrulayın: mevzuat_getir(tr_uri: tr://kanun/4857/m14)"]);
    expect(r.zarf.sorgu_yorumu.notlar.join()).not.toContain("maddenin metni");
  });

  // Kenar başlığı arşiv metninde yok: doğru madde konunun sözünü taşımayabilir. Yine başta gelir, «yok» denmez.
  test.each([
    ["TCK 141 hırsızlık", "5237", "141", "hırsızlık"],
    ["TCK 157 dolandırıcılık", "5237", "157", "dolandırıcılık"],
    ["KVKK m. 10 aydınlatma yükümlülüğü", "6698", "10", "aydınlatma yükümlülüğü"],
  ])("%s: metni konunun sözünü taşımayan madde başta gelir, uyarı doğrulatır", async (ifade, no, madde, soz) => {
    const r = await ara(ifade);
    expect([r.nolar[0], r.maddeler[0], r.maddeler.length > 1]).toEqual([no, `tr://kanun/${no}/m${madde}`, true]);
    if (no === "5237") expect(r.nolar).toContain("5464"); // konuyu anan öbür kanun kalır
    expect(r.zarf).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining(["eslesme_belirsiz"]) });
    expect(r.notu("eslesme_belirsiz:")).toEqual([`eslesme_belirsiz: ${no} = ${KANUNLAR[no]![0]} madde ${madde}: arşivdeki metni «${soz}» sözünü taşımıyor; maddeyi açıp doğrulayın: mevzuat_getir(tr_uri: tr://kanun/${no}/m${madde})`]);
    expect(r.zarf.sorgu_yorumu.notlar.join()).not.toMatch(/eski kanun|maddenin metni/u);
  });

  test("numara arşivdeki kanunda hiç yoksa bu söylenir; kanunun kendisi arşivde yoksa söylenmez", async () => {
    for (const [ifade, no, ilk, madde] of [["TCK 503 dolandırıcılık", "5237", "158", "503"], ["4857 m. 900 ihbar tazminatı", "4857", "17", "900"]] as const) {
      const r = await ara(ifade);
      expect([r.nolar[0], r.maddeler[0], r.nolar.length > 1, r.zarf.agent_action_hint], ifade).toEqual([no, `tr://kanun/${no}/m${ilk}`, true, "proceed_with_caveat"]);
      expect(r.notu("eslesme_belirsiz:"), ifade).toEqual([`eslesme_belirsiz: ${no} = ${KANUNLAR[no]![0]}: arşivdeki metinde madde ${madde} yok; numara eski kanunun olabilir, doğrulamak için mevzuat_getir(tr_uri: tr://kanun/${no}/m${madde})`]);
    }
    const iik = await ara("İİK 257 ihtiyati haciz");
    expect([iik.nolar[0], iik.zarf.agent_action_hint]).toEqual(["2004", "proceed_with_caveat"]);
    expect(iik.notu("eslesme_belirsiz:").join()).toMatch(/madde 257 doğrulanmadı, doğrulamak için mevzuat_getir\(/);
    expect(iik.zarf.sorgu_yorumu.notlar.join()).not.toMatch(/madde 257 yok|eski kanun|taşımıyor/u);
  });

  test("konusunu tutan madde uyarısız ve tek başına gelir", async () => {
    for (const [ifade, adres] of [["TBK 344 kira artışı", "tr://kanun/6098/m344"], ["İş Kanunu m. 17 ihbar tazminatı", "tr://kanun/4857/m17"], ["TTK 54 haksız rekabet", "tr://kanun/6102/m54"], ["1475 m. 14 kıdem tazminatı", "tr://kanun/1475/m14"]] as const) {
      const r = await ara(ifade);
      expect([r.nolar.length, r.maddeler[0], r.zarf.uyari, r.zarf.agent_action_hint], ifade).toEqual([1, adres, [], "auto_proceed"]);
      expect(r.notu("arama_yolu:"), ifade).toContain(`arama_yolu: maddenin metni: mevzuat_getir(tr_uri: ${adres})`);
    }
  });

  test("öndeki öbür kanunun künyesi canlıdan gelmezse tablodaki kanunun aynı numaralı maddesi yanıt diye verilmez", async () => {
    for (const [ifade, tablo, obur, madde] of [["TMK 7/2 terör örgütü propagandası", "4721", "3713", "7"], ["KMK 3/5 kaçak sigara", "634", "5607", "3"]] as const) {
      const bekci = new SahteBekci().yanit("bedesten", "mevzuat_ara", (istek) => ((istek.govde as { mevzuat_no?: unknown }).mevzuat_no === tablo ? arama([canli(tablo)]) : hata("http_503")));
      const zarf = await mevzuatAraZarfi(baglam(bekci), { ifade });
      expect((zarf.sonuclar as MevzuatKunye[]).slice(0, 2).map((k) => k.mevzuat_no), ifade).toEqual([tablo, obur]);
      expect(zarf, ifade).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining(["eslesme_belirsiz"]) });
      const notlar = zarf.sorgu_yorumu.notlar.join("\n");
      expect(notlar, ifade).toContain(`arşivde ${obur} sayılı kanunun maddeleriyle daha iyi eşleşti ama künyesi canlı kaynaktan alınamadı`);
      expect(notlar, ifade).toContain(`madde ${madde} doğrulanmadı`);
      expect(notlar, ifade).not.toContain("maddenin metni");
    }
  });

  test("eski seri kanuna arşivdeki aynı numaralı başka kanunun maddesi yazılmaz", async () => {
    await yazBelge(ab, kanun("3201", { ad: "YURT DIŞI HİZMETLERİN BORÇLANILMASI HAKKINDA KANUN" }), "YURT DIŞI HİZMETLERİN BORÇLANILMASI HAKKINDA KANUN\nMADDE 6 – Aylık bağlanması: borçlananlara yazılı istekleri üzerine aylık bağlanır.", { vektorle: false });
    const emniyet = canliKanun("3201", "c3201", "EMNİYET TEŞKİLAT KANUNU", { tertip: "3", tr_uri: null });
    for (const [ifade, madde] of [["Emniyet Teşkilat Kanunu m. 6 aylık bağlanması", "6"], ["Emniyet Teşkilat Kanunu m. 55 polis rütbeleri", "55"]] as const) {
      const zarf = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([emniyet]))), { ifade });
      expect(zarf.sonuclar[0], ifade).toMatchObject({ mevzuat_no: "3201", ad: "EMNİYET TEŞKİLAT KANUNU" });
      expect(zarf, ifade).toMatchObject({ agent_action_hint: "proceed_with_caveat", uyari: expect.arrayContaining(["eslesme_belirsiz"]) });
      const notlar = zarf.sorgu_yorumu.notlar.join("\n");
      expect(notlar, ifade).toContain(`madde ${madde} doğrulanmadı, doğrulamak için künyedeki resmi_link`);
      expect(notlar, ifade).not.toContain("mevzuat_getir(mevzuat_no: 3201"); // çağrı önce güncel 3201'i getirir
      expect(notlar, ifade).not.toMatch(/maddenin metni|madde [0-9]+ yok|taşımıyor/u);
    }
  });

  test("tabloda olmayan kanunun maddesi de uyarısız doğrulanır: numarası canlı yanıttan gelir", async () => {
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", arama([canli("2634")]))), { ifade: "Turizmi Teşvik Kanunu m. 8 turizm amaçlı tahsis" });
    expect(zarf).toMatchObject({ agent_action_hint: "auto_proceed", uyari: [], sonuclar: [{ mevzuat_no: "2634" }] });
    expect(zarf.sorgu_yorumu.notlar).toContain("arama_yolu: maddenin metni: mevzuat_getir(tr_uri: tr://kanun/2634/m8)");
  });

  test("kaynak yanıt vermezken de istenen maddenin eşleşmediği söylenir", async () => {
    const zarf = await mevzuatAraZarfi(baglam(new SahteBekci().yanit("bedesten", "mevzuat_ara", hata("http_503"))), { ifade: "İş Kanunu m. 14 kıdem tazminatı" });
    expect((zarf.sonuclar as MevzuatKunye[]).slice(0, 2).map((k) => k.mevzuat_no)).toEqual(["4857", "1475"]);
    expect(zarf.uyari).toContain("eslesme_belirsiz");
    expect(zarf.sorgu_yorumu.notlar.join()).toContain("madde 14: arşivdeki metni «kıdem tazminatı» sözünü taşımıyor");
  });
});
