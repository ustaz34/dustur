// `nereden` (Tur 21 G9): ajan kararı ve mevzuatı arşivden mi canlı kaynaktan mı okuyacağını seçer. Workers çalışma zamanında, tamamen yerel.
//
// SAHTE olan yalnız dışa açılan dikişlerdir (bekçi, gömme/Vectorize, zaman); D1, R2 ve KV yerel gerçektir (miniflare). Ağ yoktur. Metinler ve künyeler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ARSIVDEN_OKUYUN_NOTU, kararAraZarfi, kararGetirZarfi } from "../../src/araclar/karar";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { topluSorguZarfi } from "../../src/araclar/toplu-sorgu";
import { ictihatAraZarfi } from "../../src/araclar/v1-takma-adlar";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { donemBasi } from "../../src/arsiv/kota";
import { D1_OKUMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import { DAIRESIZ_NOTU, FILTRE_NOTU, METIN_SICAKTA_NOTU, SAYFA_NOTU } from "../../src/arsiv/karar-kolu";
import { MEVZUAT_SAYFA_NOTU } from "../../src/arsiv/mevzuat-kolu";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import { GirdiHatasi, UYUSMAZLIK_METIN_NOTU, type FederasyonBaglami } from "../../src/federasyon";
import { kunyeKaydet } from "../../src/kunye-onbellek";
import { manifestler } from "../../src/manifestler";
import { ARSIV_OKUNAMADI, ARSIV_YOK_NOTU, ARSIVDEN_GELMEDI, YALNIZ_ARSIV_NOTU } from "../../src/nereden";
import { sha256Hex } from "../../src/ozet";
import type { Belge, CagriSonucu, MevzuatKunye, Sonuc } from "../../src/tipler";
import { arsivToplamNotu, KAYNAKLAR_ARASI_TEKRAR_NOTU, Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { baglamEnv, DB, hataliDb, kanun, KANUN_METNI, karar, sahteBaglam, SAAT, temizle, yazBelge } from "./sicak-ortak";

// --- düzen -----------------------------------------------------------------------------------------------------------------

const KAPALI_DEVRE: BekciDurumu = { devre: "kapali", son_kanarya: {} };
class SahteBekci {
  cagrilar: CagriIstegi[] = [];
  durumu: BekciDurumu = KAPALI_DEVRE;
  private yanitlar = new Map<string, CagriSonucu | ((istek: CagriIstegi) => CagriSonucu)>();
  yanit(ne: string, y: CagriSonucu | ((istek: CagriIstegi) => CagriSonucu)): this {
    this.yanitlar.set(ne, y);
    return this;
  }
  ucu = () => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push(istek);
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`) ?? arama([]);
      return typeof y === "function" ? y(istek) : y;
    },
    durum: async (): Promise<BekciDurumu> => this.durumu,
  });
}
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const JETON_YOK: CagriSonucu = { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" };

let beklenmeyen: string[];
const bekleyenler: Promise<unknown>[] = [];
const ab = sahteBaglam();

beforeEach(async () => {
  beklenmeyen = [];
  await temizle();
  await env.ARSIV_SOGUK.prepare("DELETE FROM kunye").run();
  for (const { name } of (await env.KUNYE_KV.list()).keys) await env.KUNYE_KV.delete(name);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    beklenmeyen.push(String(girdi instanceof Request ? girdi.url : girdi));
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  vi.restoreAllMocks();
  expect(beklenmeyen).toEqual([]);
});

function baglam(bekci: SahteBekci, ek: Partial<FederasyonBaglami> = {}): FederasyonBaglami {
  return {
    env,
    manifestler: aktifJson,
    bekci: bekci.ucu,
    saat: { simdi: () => SAAT.getTime(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv: ab,
    ...ek,
  };
}
/** Dokunulursa testi düşüren arşiv. */
const DOKUNULMAZ = new Proxy({} as ArsivBaglami, {
  get: (_, ad) => {
    throw new Error(`arşive dokunuldu: ${String(ad)}`);
  },
});

const ADRES = "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880";
const KUNYE = karar({ kimlik: "yargitay:AAA", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880", karar_tarihi: "2025-06-03", tr_uri: ADRES });
const ARSIV_METNI = "Davacı kira alacağının tahsilini istemiştir. Arşivdeki sentetik karar.";
const CANLI_METNI = "Davacı kira alacağının tahsilini istemiştir. Canlı kaynaktaki sentetik karar.";

async function belge(kunye: Sonuc, metin: string): Promise<CagriSonucu> {
  const veri: Belge = { kunye, mime: "text/html", metin, ham_sha256: await sha256Hex(metin), ham_b64: null, uyarilar: [] };
  return { tamam: true, veri };
}
const notlari = (z: Zarf): readonly string[] => z.sorgu_yorumu.notlar;
const canlidaOlabilir = (z: Zarf): string | undefined => notlari(z).find((n) => n.includes("canlıda olabilir"));

/** Yalnız arşive bakan yanıtın ortak kuralları: siteye istek yok, canlı kaynağın adı ve notu yok. */
function yalnizArsivden(z: Zarf, bekci: SahteBekci): void {
  expect(bekci.cagrilar).toEqual([]);
  expect(z.kaynak).toBe("arsiv");
  expect(z.kaynaklar_durumu.every((k) => k.kaynak === "arsiv")).toBe(true);
  expect(notlari(z)[0]).toBe(YALNIZ_ARSIV_NOTU);
  expect(notlari(z)).not.toContain(KAYNAKLAR_ARASI_TEKRAR_NOTU);
  expect(notlari(z)).not.toContain(arsivToplamNotu(z.sonuclar.length));
  expect(notlari(z).join("\n")).not.toMatch(/canlı kaynağa gidildi|canlı kaynaklardan alınamadı|sorgu_dili|yedek:|bedesten(?!_turler)|mevzuat\.gov/iu);
  expect(Zarf.safeParse(z).success).toBe(true);
}

/** Arşivi olmayan kurulum: siteye istek yok; arıza ya da «sonuç gelmedi» değil, arşivin olmadığı yazar. */
function arsivYok(z: Zarf, bekci: SahteBekci): void {
  expect(bekci.cagrilar).toEqual([]);
  expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kaynak: "arsiv", sonuclar: [], belgeler: [], toplam: null });
  expect(notlari(z)).toEqual([ARSIV_YOK_NOTU]);
}

// --- karar_ara ---------------------------------------------------------------------------------------------------------------

describe("karar_ara nereden", () => {
  test("yazılmazsa ve `otomatik` ise yanıt aynıdır; iki kol da çalışır", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    const kos = async (ek: object): Promise<[Zarf, number]> => {
      const bekci = new SahteBekci().yanit("yargitay/ara", arama([karar({ kimlik: "yargitay:CCC", esas_no: "2025/1", karar_no: "2025/2" })]));
      return [await kararAraZarfi(baglam(bekci), { metin: "kira alacağı", ...ek }), bekci.cagrilar.length];
    };
    const [yazilmadi, istek] = await kos({});
    const [otomatik, istek2] = await kos({ nereden: "otomatik" });
    expect(istek).toBeGreaterThan(0);
    expect(istek2).toBe(istek);
    expect(otomatik.sorgu).toEqual({ ...yazilmadi.sorgu, nereden: "otomatik" });
    expect(JSON.stringify({ ...otomatik, sorgu: null })).toBe(JSON.stringify({ ...yazilmadi, sorgu: null }));
    expect(yazilmadi.kaynaklar_durumu.map((k) => k.kaynak)).toContain("arsiv");
  });

  test("arsiv: siteye istek gitmez, yalnız arşivin kararları gelir; arşivin son günü yazar, sayı toplam gibi verilmez", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    await env.KUNYE_KV.put("s1:danistay", JSON.stringify({ sinir: "2025-12-19", enYeni: "2026-03-05", sonrasi: 30 }), { metadata: { y: Math.floor(SAAT.getTime() / 1000) } });
    await env.KUNYE_KV.put("s1:yargitay", JSON.stringify({ sinir: "2021-11-02", enYeni: "2021-11-02", sonrasi: 0 }), { metadata: { y: Math.floor(SAAT.getTime() / 1000) } });
    const bekci = new SahteBekci().yanit("yargitay/ara", arama([karar({ kimlik: "yargitay:CCC", esas_no: "2025/1", karar_no: "2025/2" })]));
    const z = await kararAraZarfi(baglam(bekci), { metin: "kira alacağı", nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar).toMatchObject([{ kimlik: "yargitay:AAA", kaynak_kolu: "arsiv_sicak" }]);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 1 }]);
    expect(z.toplam).toBeNull();
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // arşivin listesi tam değildir
    expect(z.sorgu).toEqual({ metin: "kira alacağı", nereden: "arsiv" });
    expect(notlari(z)).toContain(`${METIN_SICAKTA_NOTU}; arşivin son günü: yargitay 2 Kasım 2021, danistay 19 Aralık 2025`);
    expect(notlari(z)).toContainEqual(expect.stringContaining("varsayilan_kapsam")); // aranmayan düzeyler yine söylenir
    const sadelesen = await kararAraZarfi(baglam(bekci), { metin: "emsal karar kira alacağı", nereden: "arsiv" });
    const otomatik = await kararAraZarfi(baglam(bekci), { metin: "emsal karar kira alacağı" });
    const sadeNotu = notlari(otomatik).filter((n) => n.startsWith("metin: "));
    expect(sadeNotu.length).toBeGreaterThan(0);
    expect(notlari(sadelesen)).toEqual(expect.arrayContaining(sadeNotu)); // sorgudan çıkarılan söz arşivde de aranmadı
    expect(canlidaOlabilir(z)).toBeUndefined();
  });

  test("arsiv: boşsa «yok» denmez, canlıda olabileceği ve arşivin son günü yazar", async () => {
    const bekci = new SahteBekci().yanit("yargitay/ara", arama([KUNYE]));
    const z = await kararAraZarfi(baglam(bekci), { metin: "zürafa çiftliği", nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", toplam: null, agent_action_hint: "proceed_with_caveat" });
    expect(canlidaOlabilir(z)).toBeDefined();
    expect(notlari(z)).toContain(`${METIN_SICAKTA_NOTU}; arşivin son günü: yargitay okunamadı, danistay okunamadı`);
  });

  test.each([
    [{ metin: "kira alacağı", sayfa: 2 }, SAYFA_NOTU],
    [{ metin: "kira alacağı", bedesten_turler: ["KYB"] }, FILTRE_NOTU],
    [{ metin: "hüküm uyuşmazlığı", mahkeme_duzeyi: ["uyusmazlik"] }, ARSIVDEN_GELMEDI],
  ])("arsiv: arşivde aranamayan istek nedenini söyler (%j)", async (girdi, not) => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    const bekci = new SahteBekci();
    const z = await kararAraZarfi(baglam(bekci), { ...girdi, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlari(z)).toContain(not);
  });

  test("arsiv: dairesiz esas numarası bütün dairelerde aranır; bulunamadıysa aranamadı denmez", async () => {
    const bekci = new SahteBekci();
    const z = await kararAraZarfi(baglam(bekci), { esas_no: "2024/77", nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.sonuclar).toEqual([]);
    expect(notlari(z)).toEqual(expect.arrayContaining([ARSIVDEN_GELMEDI, DAIRESIZ_NOTU]));
    expect(notlari(z).join("\n")).not.toContain("aranamadı");
  });

  test("arsiv: arşiv okunamadıysa sebebi durur; arşiv kapalıysa söylenir", async () => {
    const bekci = new SahteBekci();
    const hatali = await kararAraZarfi(baglam(bekci, { arsiv: { ...ab, env: baglamEnv(hataliDb(DB, /FROM parca|parca_fts|FROM belge/).db), embed: () => Promise.reject(new Error("x")) } }), { metin: "kira alacağı", nereden: "arsiv" });
    yalnizArsivden(hatali, bekci);
    expect(hatali).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "baglanti_kesildi", kaynaklar_durumu: [{ kaynak: "arsiv", durum: "erisilemedi", sebep: "baglanti_kesildi" }] });
    expect([notlari(hatali).includes(ARSIV_OKUNAMADI), notlari(hatali).includes(ARSIVDEN_GELMEDI)]).toEqual([true, false]);
    const kapali = await kararAraZarfi(baglam(bekci, { arsiv: null }), { metin: "kira alacağı", nereden: "arsiv" });
    arsivYok(kapali, bekci);
  });

  test("canli: arşive hiç dokunulmaz; künyeler kaynak_kolu: canli taşır", async () => {
    const bekci = new SahteBekci().yanit("yargitay/ara", arama([karar({ kimlik: "yargitay:CCC", esas_no: "2025/1", karar_no: "2025/2" })]));
    const z = await kararAraZarfi(baglam(bekci, { arsiv: DOKUNULMAZ }), { metin: "kira alacağı", nereden: "canli" });
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar).toMatchObject([{ kimlik: "yargitay:CCC", kaynak_kolu: "canli" }]);
    expect(z.kaynaklar_durumu.map((k) => k.kaynak)).not.toContain("arsiv");
  });

  test("canli: hız hakkı yoksa arşive düşmez, ne zaman deneneceğini yazar", async () => {
    const bekci = new SahteBekci().yanit("bedesten/ara", JETON_YOK).yanit("yargitay/ara", JETON_YOK);
    const z = await kararAraZarfi(baglam(bekci, { arsiv: DOKUNULMAZ }), { metin: "kira alacağı", nereden: "canli" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri", sonuclar: [] });
    expect(notlari(z)).toContainEqual(expect.stringMatching(/bedesten: .*yaklaşık 45 sn sonra yeniden deneyin/));
    expect(notlari(z)).toContainEqual(expect.stringContaining('arşive bakılmadı (nereden: "canli")'));
  });

  // Canlı, 28 Aralık 2026: koşut alt ajanlar ortak karar sınırına takıldı, yanıtı «karar yok» diye okudu.
  describe("ortak karar sınırı doluyken", () => {
    const sor = async (girdi: object, ek: Partial<FederasyonBaglami> = {}) => {
      const z = await kararAraZarfi(baglam(new SahteBekci().yanit("bedesten/ara", JETON_YOK), ek), girdi);
      expect(Zarf.safeParse(z).success).toBe(true);
      const { notlar } = z.sorgu_yorumu;
      const eklenen = notlar.filter((n) => n.startsWith("canlı karar araması yapılamadı"));
      expect(eklenen.length).toBeLessThanOrEqual(1);
      if (eklenen.length === 1) expect(notlar[notlar.indexOf(eklenen[0]!) - 1]).toMatch(/^bedesten: .*yeniden deneyin$/);
      return { z, not: eklenen[0] };
    };
    const BILINMIYOR = "karar olup olmadığı BİLİNMİYOR; yaklaşık 45 sn sonra aynı çağrıyı yineleyin";
    // Tur 31: konu aramasının notu koşut ajanlara aramayı sıraya koymayı da söyler; numara aramasınınki söylemez.
    const SIRAYA = ". Koşut ajanlar konu arıyorsa aramaları sıraya koyun; esas ve karar numarası birlikte yazılan arama, karar arşivde kesin bulunursa bu sınırı harcamaz";

    test("konu araması: karar olup olmadığı bilinmez, arşive yollanmaz", async () => {
      for (const ek of [{}, { nereden: "canli" }, { sayfa: 2 }]) expect((await sor({ metin: "kira alacağı", ...ek })).not, JSON.stringify(ek)).toBe(`canlı karar araması yapılamadı: bu konuda ${BILINMIYOR}${SIRAYA}`);
      expect((await sor({ metin: "kira alacağı" }, { arsiv: null })).not).toBe(`canlı karar araması yapılamadı: bu konuda ${BILINMIYOR}${SIRAYA}`);
    });

    test("arşiv sonuç verdiyse canlı aramanın yerine geçmediği yazar", async () => {
      await yazBelge(ab, KUNYE, ARSIV_METNI);
      const { z, not } = await sor({ metin: "kira alacağı" });
      expect(z).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "yargitay:AAA" }] });
      expect(not).toBe(`canlı karar araması yapılamadı: bu konuda başka ${BILINMIYOR}; arşivden gelenler yalnız daha önce açılmış kararlardır, canlı aramanın yerine geçmez${SIRAYA}`);
    });

    test("numara araması: arşive bakılmadıysa arşiv önerilir, bakıldıysa (dairesiz de) önerilmez", async () => {
      const arsivOneren = async (girdi: object, ek: Partial<FederasyonBaglami> = {}) => (await sor(girdi, ek)).not!.includes('nereden: "arsiv"');
      const numara = { esas_no: "2024/512" };
      const daireli = { ...numara, daire: "9. Hukuk Dairesi" };
      expect((await sor(daireli)).not).toBe(`canlı karar araması yapılamadı: bu numarayla ${BILINMIYOR}`);
      expect(await arsivOneren({ ...daireli, nereden: "canli" })).toBe(true);
      expect(await arsivOneren(numara)).toBe(false); // dairesiz numara da arşivde arandı
      expect(await arsivOneren({ ...numara, nereden: "canli" })).toBe(true);
      expect(await arsivOneren(numara, { arsiv: null })).toBe(false);
      for (const ek of [{ sayfa: 2 }, { mahkeme_duzeyi: ["istinaf"] }, { bedesten_turler: ["KYB"] }]) expect(await arsivOneren({ ...numara, nereden: "canli", ...ek }), JSON.stringify(ek)).toBe(false);
    });

    // İnceleme, 28 Aralık 2026: ilk istek karar bulup ikincisi reddedilince parça «tamam» sayılıyor, bu not düşmüyordu.
    test("konunun ikinci isteği reddedildiyse ilkinin kararı döner, başta yarım kaldığı ve ne zaman yineleneceği yazar", async () => {
      const bekci = new SahteBekci().yanit("bedesten/ara", (i) => ((i.govde as { phrase: string }).phrase === '+"kira alacağı davası"' ? arama([KUNYE]) : JETON_YOK));
      const z = await kararAraZarfi(baglam(bekci, { arsiv: null }), { metin: "kira alacağı davası" });
      expect(bekci.cagrilar.filter((c) => c.kaynak === "bedesten")).toHaveLength(2);
      expect(z).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "yargitay:AAA" }] });
      const sira = notlari(z).indexOf("ayrinti.bedesten: jeton_yok");
      expect(notlari(z).slice(sira + 1, sira + 3)).toEqual([expect.stringMatching(/^bedesten: .*yeniden deneyin$/), `canlı karar araması yarım kaldı: bu konuda başka ${BILINMIYOR}${SIRAYA}`]);
      expect(sira).toBeLessThan(notlari(z).findIndex((n) => n.startsWith("arama_yolu:")));
      expect(notlari(z).filter((n) => /ile sorun|metin: \+/.test(n))).toEqual([]);
    });

    test("öbür kaynak karar verdiyse canlı arama «yapılamadı» denmez; ilk not reddedilen kaynağı söyler", async () => {
      const aymKarari = karar({ kaynak: "aym", kimlik: "aym:NormDenetimi:x1", tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null, tr_uri: null });
      const z = await kararAraZarfi(baglam(new SahteBekci().yanit("bedesten/ara", JETON_YOK).yanit("yargitay/ara", JETON_YOK).yanit("aym/ara", arama([aymKarari])), { arsiv: null }), { metin: "kira alacağı", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] });
      expect(notlari(z)[0]).toMatch(/^eksik_arama: bedesten \(Yargıtay, Danıştay\).* araması tamamlanamadı \(hiz_siniri\)/);
      expect(notlari(z)).toContain(`canlı karar araması yarım kaldı: bu konuda başka ${BILINMIYOR}${SIRAYA}`);
      expect(notlari(z).join("\n")).not.toMatch(/az_sonuc|canlı karar araması yapılamadı/);
    });

    test("başka kaynağın reddinde ve kaynağın kendi 429'unda eklenmez", async () => {
      const notu = async (bekci: SahteBekci, girdi: object) => notlari(await kararAraZarfi(baglam(bekci), girdi)).join("\n");
      expect(await notu(new SahteBekci().yanit("aym/ara", JETON_YOK), { metin: "ifade özgürlüğü", mahkeme_duzeyi: ["anayasa"] })).not.toContain("canlı karar araması yapılamadı");
      expect(await notu(new SahteBekci().yanit("bedesten/ara", { tamam: false, sebep: "hiz_siniri", ayrinti: "http_429" }), { metin: "kira alacağı" })).not.toContain("canlı karar araması yapılamadı");
    });
  });

  test("canli: kaynağın devresi açıksa hangi saatte kapanacağı yazar", async () => {
    const bekci = new SahteBekci().yanit("bedesten/ara", { tamam: false, sebep: "hiz_siniri" }).yanit("yargitay/ara", { tamam: false, sebep: "hiz_siniri" });
    bekci.durumu = { devre: "acik", acik_kadar: "2027-01-20T15:04:30.000+03:00", acan_sebep: "hiz_siniri", son_kanarya: {} };
    const z = await kararAraZarfi(baglam(bekci), { metin: "kira alacağı", nereden: "canli" });
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlari(z).filter((n) => n.includes("15:04"))).toEqual(["bedesten", "yargitay"].map((k) => `${k}: hız sınırı dolu, saat 15:04 geçince yeniden deneyin`));
  });

  test("ictihat_ara alanı aynen taşır; geçersiz değer girdi hatasıdır", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    const bekci = new SahteBekci();
    const z = await ictihatAraZarfi(baglam(bekci), { mahkeme: "yargitay", metin: "kira alacağı", nereden: "arsiv" });
    expect(bekci.cagrilar).toEqual([]);
    expect(z.sorgu).toEqual({ mahkeme: "yargitay", metin: "kira alacağı", nereden: "arsiv" });
    expect(z.sonuclar).toMatchObject([{ kimlik: "yargitay:AAA" }]);
    for (const nereden of ["arşiv", "", null]) await expect(kararAraZarfi(baglam(bekci), { metin: "kira", nereden })).rejects.toBeInstanceOf(GirdiHatasi);
    expect(bekci.cagrilar).toEqual([]);
  });
});

// --- karar_getir -------------------------------------------------------------------------------------------------------------

describe("karar_getir nereden", () => {
  test("arsiv: arşivdeki metin döner; arşivde yoksa canlıya sorulmaz ve bu söylenir", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    const bekci = new SahteBekci().yanit("yargitay/getir", await belge(KUNYE, CANLI_METNI)).yanit("yargitay/ara", arama([KUNYE]));
    const var1 = await kararGetirZarfi(baglam(bekci), { tr_uri: ADRES, depth: "full", nereden: "arsiv" });
    yalnizArsivden(var1, bekci);
    expect(var1.belgeler[0]).toMatchObject({ metin: ARSIV_METNI, kunye: { kaynak_kolu: "arsiv_sicak" } });
    expect(var1).toMatchObject({ durum: "sonuc_var", toplam: 1, sorgu: { nereden: "arsiv" } });

    for (const hedef of [{ tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-513/2025-881" }, { kimlik: "yargitay:YOK" }]) {
      const yok = await kararGetirZarfi(baglam(bekci), { ...hedef, nereden: "arsiv" });
      yalnizArsivden(yok, bekci);
      expect(yok).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [], agent_action_hint: "proceed_with_caveat" });
      expect(canlidaOlabilir(yok)).toBeDefined();
      expect(notlari(yok)).toContainEqual(expect.stringContaining("arşivin son günü: "));
    }
  });

  test.each(["kvkk:2024-2196", "uyusmazlik:2021-77", "spk:2026-12"])("arsiv: arşivde tutulmayan tür için istek gitmez, nedeni yazar (%s)", async (kimlik) => {
    const bekci = new SahteBekci();
    const z = await kararGetirZarfi(baglam(bekci), { kimlik, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlari(z)).toContain(ARSIVDEN_GELMEDI);
  });

  test("arsiv: korpus kararının canlı karşılığı yoktur; canlıda olabileceği söylenmez", async () => {
    const bekci = new SahteBekci();
    const z = await kararGetirZarfi(baglam(bekci), { kimlik: "korpus:yargitay:999999", nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    expect(canlidaOlabilir(z)).toBeUndefined();
  });

  test("canli: arşivde kopya olsa da metin canlıdan gelir; dayanak maddeleri yine denetlenir", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    await kunyeKaydet(env, [KUNYE]);
    const bekci = new SahteBekci().yanit("yargitay/getir", await belge(KUNYE, CANLI_METNI));
    const z = await kararGetirZarfi(baglam(bekci), { kimlik: "yargitay:AAA", depth: "full", nereden: "canli" });
    expect(bekci.cagrilar.map((c) => `${c.kaynak}/${c.islem}`)).toEqual(["yargitay/getir"]);
    expect(z.belgeler[0]).toMatchObject({ metin: CANLI_METNI, kunye: { kaynak_kolu: "canli" } });
    expect(z.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["yargitay"]);
    expect(notlari(z).join("\n")).not.toContain("arşiv kapalı");
  });

  test("canli: hız hakkı yoksa arşivdeki kopya sessizce sunulmaz; korpus kimliği nedenini söyler", async () => {
    await yazBelge(ab, KUNYE, ARSIV_METNI);
    await kunyeKaydet(env, [KUNYE]);
    const bekci = new SahteBekci().yanit("yargitay/getir", JETON_YOK);
    const z = await kararGetirZarfi(baglam(bekci), { kimlik: "yargitay:AAA", nereden: "canli" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri", belgeler: [] });
    expect(notlari(z)).toContainEqual(expect.stringMatching(/yeniden deneyin/));
    expect(notlari(z)).toContainEqual(expect.stringContaining('arşive bakılmadı (nereden: "canli")'));

    // Arşivdeki kopya ancak Bedesten'in ortak karar sınırında ve arşive bakılmadıysa önerilir.
    const bedestenli = async (ek: object, baglamEki: Partial<FederasyonBaglami> = {}) => notlari(await kararGetirZarfi(baglam(new SahteBekci().yanit("bedesten/getir", JETON_YOK), baglamEki), { kimlik: "bedesten:B1", ...ek }));
    expect(notlari(z)).not.toContain(ARSIVDEN_OKUYUN_NOTU);
    expect(await bedestenli({ nereden: "canli" })).toContain(ARSIVDEN_OKUYUN_NOTU);
    expect(await bedestenli({})).not.toContain(ARSIVDEN_OKUYUN_NOTU);
    expect(await bedestenli({ nereden: "canli" }, { arsiv: null })).not.toContain(ARSIVDEN_OKUYUN_NOTU);

    const korpus = await kararGetirZarfi(baglam(new SahteBekci()), { kimlik: "korpus:yargitay:7001", nereden: "canli" });
    expect(korpus.durum).toBe("kaynak_erisilemedi");
    expect(notlari(korpus)).toContainEqual(expect.stringMatching(/korpus kimlikleri yalnız arşivden okunur.*nereden/));
    expect(notlari(korpus).join("\n")).not.toContain("bu ortamda kapalı");
  });
});

describe("30 günlük künye deposu", () => {
  const UYUSMAZLIK = karar({ kaynak: "uyusmazlik", kimlik: "uyusmazlik:2021-77:2022-12", mahkeme: "Uyuşmazlık Mahkemesi", daire: null, esas_no: "2021/77", karar_no: "2022/12", karar_tarihi: "2022-05-05", tur: "UYUSMAZLIK", tr_uri: null } as never);
  const SPK = {
    tip: "kurum_belgesi", kaynak: "spk", kimlik: "spk:2026-9", baslik: "SPK Bülteni 2026/9", kurum: "Sermaye Piyasası Kurulu", tur: "bulten", sayi: "2026/9", tarih: "2026-02-10",
    resmi_link: "https://spk.gov.tr/data/x/2026-9.pdf", tr_uri: "tr://kurul/spk/2026-9", metin_durumu: "verilmiyor",
  } as unknown as Sonuc;

  /** Uyuşmazlık'ın ve SPK'nın metni kapalı hâli: künye ancak o zaman tek başına verilir (manifestte `metin: "yok"`). */
  const KAPALI = structuredClone(manifestler) as typeof manifestler;
  Object.assign((KAPALI.kaynaklar as unknown as Record<string, object>)["uyusmazlik"]!, { metin: "yok" });
  Object.assign(KAPALI.kaynaklar.spk.genel_adaptor!, { metin: "yok" });

  test("metni açık Uyuşmazlık kararında arsiv siteye gitmez, depodaki künyeyi belge diye vermez", async () => {
    await kunyeKaydet(env, [UYUSMAZLIK]);
    const bekci = new SahteBekci();
    const z = await kararGetirZarfi(baglam(bekci, { manifestler }), { kimlik: UYUSMAZLIK.kimlik, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sonuclar: [], belgeler: [] });
    expect(notlari(z)).toContain(ARSIVDEN_GELMEDI);
    expect(notlari(z)).not.toContain(UYUSMAZLIK_METIN_NOTU);
  });

  test.each([["uyusmazlik", UYUSMAZLIK], ["spk", SPK]])("%s, metin kapalı: arsiv depodaki künyeyi arşivin diye vermez, canli siteye sorar", async (ad, kunye) => {
    await kunyeKaydet(env, [kunye]);
    const kimlik = (kunye as { kimlik: string }).kimlik;
    const kos = async (nereden?: string): Promise<[Zarf, SahteBekci]> => {
      const bekci = new SahteBekci();
      return [await kararGetirZarfi(baglam(bekci, { manifestler: KAPALI }), { kimlik, ...(nereden === undefined ? {} : { nereden }) }), bekci];
    };
    const [yazilmadi, istek] = await kos();
    expect(yazilmadi).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik }] }); // bugünkü davranış
    expect(istek.cagrilar).toEqual([]);

    const [arsiv, kapali] = await kos("arsiv");
    yalnizArsivden(arsiv, kapali);
    expect(arsiv).toMatchObject({ durum: "kaynak_erisilemedi", sonuclar: [], belgeler: [] });
    expect(notlari(arsiv)).toContain(ARSIVDEN_GELMEDI);
    if (ad === "uyusmazlik") expect(notlari(arsiv)).toContain(UYUSMAZLIK_METIN_NOTU);
    expect(notlari(arsiv).join("\n")).not.toContain("arşivin son günü"); // Yargıtay ile Danıştay'ın günü bu kurumu anlatmaz

    await kunyeKaydet(env, [kunye]);
    const [canli, acik] = await kos("canli");
    expect(acik.cagrilar.length).toBeGreaterThan(0);
    expect(canli.sonuclar).toEqual([]); // sahte site bu kaydı vermiyor

    const toplu = await topluSorguZarfi(baglam(new SahteBekci(), { manifestler: KAPALI }) as Parameters<typeof topluSorguZarfi>[0], { belgeler: [{ ad: "b1", kimlik, nereden: "arsiv" }] });
    const dokum = JSON.stringify(toplu.dokum);
    expect(dokum).toContain("canlıda olabilir");
    expect(dokum).not.toContain("okunamadı");
  });
});

// --- mevzuat_ara -------------------------------------------------------------------------------------------------------------

const CANLI_KANUN = kanun("6098", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:104383", tr_uri: "tr://kanun/6098", gerekce_id: null });
const ilki = (z: Zarf): MevzuatKunye => z.sonuclar[0] as MevzuatKunye;

describe("mevzuat_ara nereden", () => {
  test.each([
    [{ ifade: "kira bedelini ödemekle" }, "1"],
    [{ ifade: "TBK kira bedelini ödemekle" }, "1"],
    [{ ifade: "6098 sayılı Türk Borçlar Kanunu" }, null],
    [{ ifade: "TBK" }, null],
    [{ mevzuat_no: "6098" }, null],
  ])("arsiv: konu, ad ve numara arşivden bulunur, siteye istek gitmez (%j)", async (girdi, madde) => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const bekci = new SahteBekci().yanit("bedesten/mevzuat_ara", arama([CANLI_KANUN]));
    const z = await mevzuatAraZarfi(baglam(bekci), { ...girdi, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.durum).toBe("sonuc_var");
    expect(ilki(z)).toMatchObject({ mevzuat_no: "6098", kaynak_kolu: "arsiv_sicak" });
    if (madde !== null) expect(ilki(z).eslesen_maddeler![0]).toMatchObject({ madde_no: madde });
    expect(z.sonuclar).toHaveLength(1);
    expect(z.uyari).toContain("bayat_veri");
    expect(z.toplam).toBeNull();
    expect(z.sorgu).toMatchObject({ nereden: "arsiv" });
  });

  const TMK = kanun("4721", { ad: "TÜRK MEDENÎ KANUNU" });
  const TMK_METNI = "MADDE 1 – Boşanma davasında mal rejiminin tasfiyesi istenir.\nMADDE 2 – Kira bedelini ödemekle ilgili başka hüküm.\nMADDE 166 – Evlilik birliği temelinden sarsılırsa boşanma davası açılır.";

  test.each(["7223 sayılı Kanun", "7223 sayılı Ürün Güvenliği Kanunu", "Tebligat Kanunu", "Tebligat Kanunu Uygulama Yönetmeliği", "Tebligat Kanunu 21"])("arsiv: istenen mevzuat arşivde yoksa başkası verilmez (%s)", async (ifade) => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    await yazBelge(ab, TMK, TMK_METNI);
    const bekci = new SahteBekci();
    const z = await mevzuatAraZarfi(baglam(bekci), { ifade, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
    expect(notlari(z)).toContain(ARSIVDEN_GELMEDI);
    expect(notlari(z).join("\n")).not.toContain("arşiv içerik araması");
  });

  test.each([
    ["4721 sayılı Türk Medeni Kanunu madde 166", "4721", "166"],
    ["TBK m. 1", "6098", "1"],
    ["4721 sayılı Kanun kira bedelini ödemekle", "4721", "2"],
    ["kira bedeli 141 ödemekle", "6098", "1"], // sayı kanun numarası değil: konu araması sürer
  ])("arsiv: istenen kanun bulunan maddesiyle başta gelir (%s)", async (ifade, no, madde) => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    await yazBelge(ab, TMK, TMK_METNI);
    const bekci = new SahteBekci();
    const z = await mevzuatAraZarfi(baglam(bekci), { ifade, nereden: "arsiv" });
    yalnizArsivden(z, bekci);
    expect(z.durum).toBe("sonuc_var");
    expect([ilki(z).mevzuat_no, ilki(z).eslesen_maddeler?.[0]?.madde_no]).toEqual([no, madde]);
  });

  test("arsiv: maddesi bulunamayan kanunda maddeyi açan çağrı, iki kanunun biri yoksa o yazar", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    await yazBelge(ab, TMK, TMK_METNI);
    const kos = async (ifade: string): Promise<Zarf> => {
      const bekci = new SahteBekci();
      const z = await mevzuatAraZarfi(baglam(bekci), { ifade, nereden: "arsiv" });
      yalnizArsivden(z, bekci);
      return z;
    };
    const maddesiz = await kos("Türk Medeni Kanunu 166");
    expect(maddesiz.sonuclar).toMatchObject([{ mevzuat_no: "4721" }]);
    expect(notlari(maddesiz)).toContainEqual(expect.stringMatching(/«166» madde atfı sayıldı.*maddenin metni: mevzuat_getir\(.*4721.*166/));
    const ikisi = await kos("Türk Borçlar Kanunu ve Türk Medeni Kanunu");
    expect((ikisi.sonuclar as MevzuatKunye[]).map((k) => k.mevzuat_no)).toEqual(["6098", "4721"]);
    expect((await kos("TBK m. 1 ile TBK m. 3")).sonuclar).toMatchObject([{ mevzuat_no: "6098" }]);
    expect(notlari(await kos("TBK, TMK, TCK, HMK, CMK, İİK, TTK, VUK, KMK ve İYUK"))).toContainEqual(expect.stringMatching(/yalnız ilk \d mevzuata bakıldı/));
    const biri = await kos("Türk Borçlar Kanunu ve Tebligat Kanunu");
    expect((biri.sonuclar as MevzuatKunye[]).map((k) => k.mevzuat_no)).toEqual(["6098"]);
    expect(canlidaOlabilir(biri)).toContain("Tebligat Kanunu");
  });

  test("arsiv: bulunamazsa canlıda olabileceği yazar; tür süzgeci ve sayfa kuralı geçerlidir", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const bekci = new SahteBekci().yanit("bedesten/mevzuat_ara", arama([CANLI_KANUN]));
    for (const girdi of [{ ifade: "zürafa çiftliği" }, { mevzuat_no: "4721" }, { mevzuat_no: "6098", tur: "Yönetmelik" }, { ifade: "kira bedelini ödemekle", sayfa: 2 }]) {
      const z = await mevzuatAraZarfi(baglam(bekci), { ...girdi, nereden: "arsiv" });
      yalnizArsivden(z, bekci);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
      expect(canlidaOlabilir(z)).toBeDefined();
      if ("sayfa" in girdi) expect(notlari(z)).toContain(MEVZUAT_SAYFA_NOTU);
    }
    const kapali = await mevzuatAraZarfi(baglam(bekci, { arsiv: null }), { ifade: "TBK", nereden: "arsiv" });
    arsivYok(kapali, bekci);
  });

  test("arsiv: okuma hakkı dolduysa arşive bakılamadığı söylenir", async () => {
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
    const bekci = new SahteBekci();
    for (const z of [await mevzuatAraZarfi(baglam(bekci), { ifade: "kira bedelini ödemekle", nereden: "arsiv" }), await kararAraZarfi(baglam(bekci), { metin: "kira alacağı", nereden: "arsiv" })]) {
      yalnizArsivden(z, bekci);
      expect(z.uyari).toContain("arsiv_kolu_atlandi/okuma_kotasi");
      expect(notlari(z).filter((n) => /okuma hakkı doldu/.test(n))).toHaveLength(1);
      expect(notlari(z)).not.toContain(ARSIVDEN_GELMEDI);
    }
  });

  test("arsiv: veritabanı okunamadıysa «sonuç gelmedi» denmez, okunamadığı söylenir (tur 23, 9)", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    await yazBelge(ab, TMK, TMK_METNI);
    const bozuk = (kalip: RegExp) => ({ arsiv: { ...ab, env: baglamEnv(hataliDb(DB, kalip).db), embed: () => Promise.reject(new Error("x")) } });
    const bekci = new SahteBekci();
    for (const girdi of [{ mevzuat_no: "6098" }, { ifade: "TBK" }, { ifade: "kira bedelini ödemekle" }]) {
      const z = await mevzuatAraZarfi(baglam(bekci, bozuk(/FROM belge|FROM parca|parca_fts/)), { ...girdi, nereden: "arsiv" });
      yalnizArsivden(z, bekci);
      expect(z, JSON.stringify(girdi)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "baglanti_kesildi", sonuclar: [], kaynaklar_durumu: [{ kaynak: "arsiv", durum: "erisilemedi" }] });
      expect(notlari(z), JSON.stringify(girdi)).toContain(ARSIV_OKUNAMADI);
      expect(notlari(z), JSON.stringify(girdi)).not.toContain(ARSIVDEN_GELMEDI);
    }
    const getir = await mevzuatGetirZarfi(baglam(bekci, bozuk(/FROM belge/)), { mevzuat_no: "6098", madde: "1", nereden: "arsiv" });
    expect([getir.sebep, notlari(getir).includes(ARSIV_OKUNAMADI), notlari(getir).includes(ARSIVDEN_GELMEDI)]).toEqual(["baglanti_kesildi", true, false]);
  });

  test("canli: arşive dokunulmaz; madde aramasının neden yapılmadığı doğru yazar", async () => {
    const bekci = new SahteBekci().yanit("bedesten/mevzuat_ara", arama([CANLI_KANUN]));
    const z = await mevzuatAraZarfi(baglam(bekci, { arsiv: DOKUNULMAZ }), { ifade: "kira bedelini ödemekle", nereden: "canli" });
    expect(bekci.cagrilar.length).toBeGreaterThan(0);
    expect(ilki(z)).toMatchObject({ mevzuat_no: "6098", kaynak_kolu: "canli" });
    expect(ilki(z).eslesen_maddeler ?? []).toEqual([]);
    expect(notlari(z)).toContainEqual(expect.stringMatching(/^konu: arşive bakılmadı \(nereden: "canli"\); madde araması yapılamadı/));
  });
});

// --- mevzuat_getir -----------------------------------------------------------------------------------------------------------

describe("mevzuat_getir nereden", () => {
  const CANLI_METIN = KANUN_METNI.replace("ödemekle yükümlüdür", "ödemekle yükümlüdür (yeni metin)");
  const canliBekci = async (): Promise<SahteBekci> => new SahteBekci().yanit("bedesten/mevzuat_ara", arama([CANLI_KANUN])).yanit("bedesten/mevzuat_metni", await belge(CANLI_KANUN, CANLI_METIN));

  test("arsiv: madde, kısaltma ve bütün metin arşivden gelir; bayat olabileceği yazar", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const bekci = await canliBekci();
    for (const girdi of [{ mevzuat_no: "6098", madde: "1" }, { mevzuat_no: "TBK", madde: "1" }, { tr_uri: "tr://kanun/6098/m1" }, { tr_uri: "tr://kanun/6098", depth: "full" }]) {
      const z = await mevzuatGetirZarfi(baglam(bekci), { ...girdi, nereden: "arsiv" });
      yalnizArsivden(z, bekci);
      expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, agent_action_hint: "proceed_with_caveat" });
      expect(z.belgeler[0]!.metin).toContain("Kiracı kira bedelini ödemekle yükümlüdür.");
      expect(z.belgeler[0]!.kunye).toMatchObject({ kaynak_kolu: "arsiv_sicak" });
      expect(z.uyari).toContain("bayat_veri");
      expect(notlari(z)).toContainEqual(expect.stringMatching(/^belge arşivden döndü \(arsiv_sicak, alinma_zamani 2027-01-20/));
      if (girdi.mevzuat_no === "TBK") expect(notlari(z)).toContainEqual(expect.stringMatching(/^mevzuat_no: TBK = 6098/));
    }
  });

  test("arsiv: kayıt, madde ya da tür arşivde yoksa canlıya sorulmaz ve söylenir", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const bekci = await canliBekci();
    for (const girdi of [{ mevzuat_no: "4721", madde: "1" }, { mevzuat_no: "6098", madde: "99" }, { tr_uri: "tr://yonetmelik/46293/m3" }, { tr_uri: "tr://mulga/818/m125" }]) {
      const z = await mevzuatGetirZarfi(baglam(bekci), { ...girdi, nereden: "arsiv" });
      yalnizArsivden(z, bekci);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [] });
      expect(canlidaOlabilir(z)).toBeDefined();
    }
    const kapali = await mevzuatGetirZarfi(baglam(bekci, { arsiv: null }), { mevzuat_no: "6098", madde: "1", nereden: "arsiv" });
    arsivYok(kapali, bekci);
  });

  test("canli: 12 saatlik yanıt önbelleği de okunmaz", async () => {
    const bekci = await canliBekci();
    const istek = { mevzuat_no: "6098", madde: "1" };
    await mevzuatGetirZarfi(baglam(bekci), istek);
    await Promise.all(bekleyenler.splice(0));
    const ilk = bekci.cagrilar.length;
    await mevzuatGetirZarfi(baglam(bekci), istek);
    expect(bekci.cagrilar).toHaveLength(ilk); // önbellekten
    const z = await mevzuatGetirZarfi(baglam(bekci), { ...istek, nereden: "canli" });
    expect(bekci.cagrilar).toHaveLength(2 * ilk);
    expect(z.belgeler[0]).toMatchObject({ metin: expect.stringContaining("(yeni metin)"), kunye: { kaynak_kolu: "canli" } });
    expect(notlari(z).join("\n")).not.toContain("önbellek");
  });

  test("canli: kaynak düşükse arşivdeki kopya sunulmaz", async () => {
    await yazBelge(ab, kanun("6098"), KANUN_METNI);
    const bekci = new SahteBekci().yanit("bedesten/mevzuat_ara", { tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" });
    const z = await mevzuatGetirZarfi(baglam(bekci), { mevzuat_no: "6098", madde: "1", nereden: "canli" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri", belgeler: [] });
    expect(z.uyari).not.toContain("bayat_veri");
    expect(notlari(z)).toContainEqual(expect.stringMatching(/yeniden deneyin/));
  });
});
