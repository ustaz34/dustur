// Toplu çağrının payları (`src/toplu/pay.ts`): çağrı başına en çok 12 canlı istek, bunun en çok 3'ü Bedesten'de karar araması ya da okuması; işler 45 sn; D1 okuması 5 milyon satır.
//
// Düz Node, ağ yok: kaynak, saat, KV ve D1 sahtedir. Manifestler GERÇEKTİR (Yargıtay kapalı, öbürleri aktif), künyeler sentetiktir. İddiaların çoğu «bekçiye ne gitti» sorusudur: sayaç ile bekçinin
// gördüğü her akışta birbirini tutmalıdır.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../src/araclar/baglam";
import { kararAraZarfi, kararGetirZarfi } from "../../src/araclar/karar";
import { kurumKarariAra } from "../../src/araclar/kurum-karari";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { OkumaKotasiDolu, okumaKotasiyla } from "../../src/arsiv/okuma-kotasi";
import { BULTEN_400, IKI_KEZ_400 } from "../../src/bekci-reddi";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { Env } from "../../src/env";
import { bekciCagir, durumAl, tekCagri, yeniButce, type FederasyonBaglami, type FederasyonManifestleri } from "../../src/federasyon";
import { yanitOnbellegi } from "../../src/kaynak-onbellek";
import { kunyeDogrula } from "../../src/kunye-dogrula";
import { manifestler } from "../../src/manifestler";
import { sha256Hex } from "../../src/ozet";
import type { Saat } from "../../src/saat";
import { SEBEPLER, type CagriSonucu, type Kunye, type MevzuatKunye, type Sebep, type Sonuc } from "../../src/tipler";
import {
  ARAMA_OKUMA_AYIRMA,
  AYLIK_OKUMA_ESIGI,
  aylikEsikAsildi,
  BULTEN_PAYI,
  ISLER_BITIS_MS,
  ISTEK_PAYI,
  KARAR_PAYI,
  OKUMA_PAYI,
  payKur,
  YENI_IS_ESIGI_MS,
  type CagriPayi,
  type Ihtiyac,
  type IsPayi,
} from "../../src/toplu/pay";

// --- sahteler ----------------------------------------------------------------------------------------------------------------

const BAS = Date.UTC(2026, 11, 23, 9, 0, 0);
const nefes = (ms = 5) => new Promise<void>((coz) => setTimeout(coz, ms));

/** Zaman yalnız `ilerle` ile geçer. */
class SahteSaat implements Saat {
  now = BAS;
  private bekleyenler: { hedef: number; coz: () => void }[] = [];
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const kayit = { hedef: this.now + ms, coz };
      this.bekleyenler.push(kayit);
      iptal?.addEventListener("abort", () => ((this.bekleyenler = this.bekleyenler.filter((b) => b !== kayit)), coz()), { once: true });
    });
  }
  async ilerle(ms: number): Promise<void> {
    this.now += ms;
    const hazir = this.bekleyenler.filter((b) => b.hedef <= this.now);
    this.bekleyenler = this.bekleyenler.filter((b) => b.hedef > this.now);
    for (const b of hazir) b.coz();
    await nefes();
  }
}

type Yanitlayici = (istek: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>;

/** Bekçinin yerinde durur: kendisine gelen her `cagir`ı ve kova başına aynı anda açık çağrı sayısını kaydeder. */
class SahteBekci {
  giden: { kova: string; istek: CagriIstegi }[] = [];
  durumSayisi = 0;
  enCokAcik: Record<string, number> = {};
  private acik: Record<string, number> = {};
  private yanitlar = new Map<string, Yanitlayici>();

  yanit(ne: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(ne, typeof y === "function" ? y : () => y);
    return this;
  }
  get izler(): string[] {
    return this.giden.map(({ istek }) => `${istek.kaynak}/${istek.islem}`);
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.giden.push({ kova, istek });
      this.acik[kova] = (this.acik[kova] ?? 0) + 1;
      this.enCokAcik[kova] = Math.max(this.enCokAcik[kova] ?? 0, this.acik[kova]!);
      try {
        await nefes(1);
        return await (this.yanitlar.get(`${istek.kaynak}/${istek.islem}`) ?? (() => arama([])))(istek);
      } finally {
        this.acik[kova]!--;
      }
    },
    durum: async (): Promise<BekciDurumu> => {
      this.durumSayisi++;
      return { devre: "kapali", son_kanarya: {} };
    },
  });
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown }): Promise<void> {
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null });
  }
}

/** `kota` tablosunun yalnız `d1_okunan_satir` satırı. `ortakSayac` ayırma, ekleme ve iadeyi uygular. */
class SahteD1 {
  kullanilan = 0;
  ayirmalar: number[] = [];
  bozuk = false;
  prepare = (sql: string) => {
    const deyim = {
      sql,
      degerler: [] as unknown[],
      bind: (...d: unknown[]) => ((deyim.degerler = d), deyim),
      all: async () => {
        if (this.bozuk) throw new Error("sahte_d1_hatasi");
        return { results: [{ kalem: "d1_okunan_satir", donem_bas: "2026-12-18T00:00:00.000Z", kullanilan: this.kullanilan }] };
      },
      run: async () => {
        this.kullanilan -= deyim.degerler[0] as number;
      },
    };
    return deyim;
  };
  batch = async (deyimler: { sql: string; degerler: unknown[] }[]) => {
    if (this.bozuk) throw new Error("sahte_d1_hatasi");
    const [miktar, , tavan = Infinity] = deyimler[2]!.degerler as [number, string, number?];
    const sigar = this.kullanilan + miktar <= tavan;
    if (sigar) {
      this.kullanilan += miktar;
      this.ayirmalar.push(miktar);
    }
    return [{}, {}, { meta: { changes: sigar ? 1 : 0 } }];
  };
}

type Duzen = { ctx: FederasyonBaglami; bekci: SahteBekci; saat: SahteSaat; kv: SahteKV; d1: SahteD1; bitir(): Promise<void> };

function duzen(): Duzen {
  const [bekci, saat, kv, d1] = [new SahteBekci(), new SahteSaat(), new SahteKV(), new SahteD1()];
  const arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: { head: async () => null, put: async () => ({}) } as unknown as R2Bucket },
    manifestler: manifestler as unknown as FederasyonManifestleri,
    bekci: bekci.ucu,
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
    arsiv: null,
  };
  return { ctx, bekci, saat, kv, d1, bitir: async () => void (await Promise.all(arkaPlan)) };
}
/** Arşivi yalnız okuma kotası kadar açar. */
const arsivli = (d: Duzen): Duzen => ({ ...d, ctx: { ...d.ctx, arsiv: { env: { ARSIV_SICAK: d.d1 }, saat: () => new Date(d.saat.now) } as unknown as ArsivBaglami } });

const arama = (ogeler: Sonuc[], toplam = ogeler.length): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar: [] } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
async function belge(metin: string): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(metin);
  return { tamam: true, veri: { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] } };
}
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const KARAR: Kunye = {
  tip: "karar",
  kaynak: "bedesten",
  kimlik: "bedesten:1",
  tur: "YARGITAYKARARI",
  mahkeme: "Yargıtay",
  daire: "3. Hukuk Dairesi",
  esas_no: "2020/1234",
  karar_no: "2021/567",
  karar_tarihi: "2021-02-03",
  resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/1",
  tr_uri: "tr://yargitay/3-hukuk-dairesi/2020-1234/2021-567",
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  ...AYRILMIS,
};
const ATIF = { tur: "karar", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2020/1234", karar_no: "2021/567" } as const;
const KANUN: MevzuatKunye = {
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: "bedesten_mevzuat:1",
  mevzuat_no: "6098",
  ad: "TÜRK BORÇLAR KANUNU",
  tur: "KANUN",
  tertip: "5",
  rg_tarihi: "2011-02-04",
  rg_sayisi: "27836",
  gerekce_id: null,
  resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/1",
  tr_uri: "tr://kanun/6098",
  ...AYRILMIS,
};
const MADDE_5: Sonuc = { tip: "madde_dugumu", madde_id: "1-5", madde_no: "5", baslik: "Madde 5", cocuklar: [], ...AYRILMIS };

const istek = (ne: string, no = 0): CagriIstegi => {
  const [kaynak, islem] = ne.split("/") as [string, string];
  return { kaynak, islem, govde: { no }, anahtar: `${ne}#${no}` };
};
const KOVALAR: Record<string, string> = { bedesten: "bedesten", aym: "aym", kvkk: "kvkk", mevzuat_gov: "cumhurbaskanligi", resmi_gazete: "cumhurbaskanligi", reklam: "ticaret", rekabet: "rekabet", spk: "spk" };
/** İşin bağlamından bekçiye tek istek (bütün kaynak çağrılarının geçtiği `bekciCagir`). */
const gonder = (is: IsPayi, ne: string, no?: number): Promise<CagriSonucu> => bekciCagir(is.ctx, KOVALAR[ne.split("/")[0]!]!, istek(ne, no));

const YOK: Ihtiyac = { toplam: 0, karar: 0, okuma: 0 };
/** Payın yettiği bilinen iş. */
function isAl(pay: CagriPayi, ihtiyac: Partial<Ihtiyac>, kovalar: string[] = []): IsPayi {
  const s = pay.ayir({ ...YOK, ...ihtiyac }, kovalar);
  if (!s.tamam) throw new Error(`pay verilmedi: ${s.neden}`);
  return s.pay;
}
const ISTEK_REDDI = hata("hiz_siniri", "istek_payi");
const SURE_REDDI = hata("zaman_asimi", "arac_butcesi");

let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.spyOn(console, "log").mockImplementation((s: unknown) => void gunluk.push(String(s)));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

// --- istek payı ------------------------------------------------------------------------------------------------------------------

describe("istek payı", () => {
  test("sabitler tasarımdaki sayılardır", () => {
    expect([ISTEK_PAYI, KARAR_PAYI, ISLER_BITIS_MS, YENI_IS_ESIGI_MS]).toEqual([12, 3, 45_000, 4_000]);
    expect([OKUMA_PAYI, ARAMA_OKUMA_AYIRMA, AYLIK_OKUMA_ESIGI]).toEqual([5_000_000, 500_000, 15_000_000_000]);
  });

  test("on_ucuncu_istek_bekciye_gitmez", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1 });
    const sonuclar = [];
    for (let i = 0; i < 13; i++) sonuclar.push(await gonder(is, "bedesten/mevzuat_ara"));
    expect(sonuclar.slice(0, 12).every((s) => s.tamam)).toBe(true);
    expect(sonuclar[12]).toEqual(ISTEK_REDDI);
    expect(d.bekci.giden).toHaveLength(12);
    expect(pay.sayim()).toEqual({ istek: 12, karar: 0, satir: 0 });
    expect(is.iz()).toEqual({ gonderilen: 12, reddedilen: 1, engelli: false, bekciReddi: false, dusen: [] });
    // Tavan işin değil çağrınındır: başka iş de alamaz.
    expect(pay.ayir({ ...YOK, toplam: 1 }, [])).toEqual({ tamam: false, neden: "istek_payi" });
  });

  test("on_ucuncu_istek_bekciye_gitmez: eşzamanlı işler ve kovalar tavanı birlikte aşamaz", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const isler = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    const kaynaklar = ["bedesten/mevzuat_ara", "aym/ara", "kvkk/ara", "mevzuat_gov/ara"];
    const s = await Promise.all(Array.from({ length: 40 }, (_, i) => gonder(isler[i % 3]!, kaynaklar[i % 4]!)));
    expect(s.filter((x) => x.tamam)).toHaveLength(12);
    expect(d.bekci.giden).toHaveLength(12);
    expect(isler.map((i) => i.iz().gonderilen).reduce((a, b) => a + b)).toBe(12);
  });

  test("dorduncu_karar_istegi_gitmez", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1, karar: 1 });
    for (const ne of ["bedesten/ara", "bedesten/getir", "bedesten/ara"]) expect((await gonder(is, ne)).tamam, ne).toBe(true);
    expect(await gonder(is, "bedesten/getir")).toEqual(ISTEK_REDDI);
    expect(await gonder(is, "bedesten/ara")).toEqual(ISTEK_REDDI);
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/getir", "bedesten/ara"]);
    expect(pay.sayim()).toEqual({ istek: 3, karar: 3, satir: 0 }); // reddedilen ne toplama ne karara yazılır
    expect(pay.ayir({ ...YOK, toplam: 1, karar: 1 }, [])).toEqual({ tamam: false, neden: "istek_payi" });
    expect((await gonder(is, "bedesten/mevzuat_ara")).tamam).toBe(true); // karar payının bitmesi öbür istekleri durdurmaz
  });

  test("mevzuat_ve_kvkk_karar_payindan_dusmez", async () => {
    // Karar payı kaynağın jeton kovasındaki işlemlerdir; Bedesten'in öbür işlemlerinin hiçbiri düşmez.
    const { islemler, hiz } = manifestler.kaynaklar.bedesten;
    expect(hiz.jeton.islemler).toEqual(["ara", "getir"]);
    const obur = islemler.filter((i) => !(hiz.jeton.islemler as string[]).includes(i));
    expect(obur).toContain("mevzuat_ara");
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1 });
    const hepsi = [...obur.map((i) => `bedesten/${i}`), "kvkk/ara", "kvkk/getir", "mevzuat_gov/ara", "mevzuat_gov/metin"];
    for (const ne of hepsi) expect((await gonder(is, ne)).tamam, ne).toBe(true);
    expect(pay.sayim()).toEqual({ istek: hepsi.length, karar: 0, satir: 0 });
  });

  test("aym_yalniz_toplamdan_duser", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 4 });
    await kararAraZarfi(is.ctx, { metin: "ifade özgürlüğü", mahkeme_duzeyi: ["anayasa"] }); // iki dava türü × iki konu isteği
    await gonder(is, "aym/getir");
    expect(d.bekci.izler).toEqual(["aym/ara", "aym/ara", "aym/ara", "aym/ara", "aym/getir"]);
    expect(pay.sayim()).toEqual({ istek: 5, karar: 0, satir: 0 });
    expect(pay.ayir({ ...YOK, toplam: 3, karar: 3 }, []).tamam).toBe(true); // karar payı hiç azalmadı
  });

  test("reddedilen_istek_iade_edilmez: bekçinin, kaynağın ve kopan bağlantının yanıtı da payı harcar", async () => {
    const d = duzen();
    const yanitlar: (() => CagriSonucu)[] = [
      () => hata("hiz_siniri", "jeton_yok"),
      () => hata("http_500"),
      () => {
        throw new Error("rpc koptu");
      },
    ];
    d.bekci.yanit("bedesten/ara", () => yanitlar.shift()!());
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 3, karar: 3 });
    for (let i = 0; i < 3; i++) expect((await gonder(is, "bedesten/ara")).tamam).toBe(false);
    expect(pay.sayim()).toEqual({ istek: 3, karar: 3, satir: 0 });
    is.birak();
    expect(pay.sayim()).toEqual({ istek: 3, karar: 3, satir: 0 });
    expect(pay.ayir({ ...YOK, toplam: 1, karar: 1 }, [])).toEqual({ tamam: false, neden: "istek_payi" });
  });

  test("durum_sayilmaz", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1 });
    const butce = yeniButce(is.ctx);
    for (let i = 0; i < 20; i++) expect(await durumAl(is.ctx, butce, "bedesten")).toMatchObject({ devre: "kapali" });
    butce.birak();
    expect(d.bekci.durumSayisi).toBe(20);
    expect(pay.sayim().istek).toBe(0);
    expect(is.iz()).toEqual({ gonderilen: 0, reddedilen: 0, engelli: false, bekciReddi: false, dusen: [] });
  });

  test("onbellekten_gelen_sayilmaz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/mevzuat_metni", () => belge("MADDE 1 – Sentetik hüküm."));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 2 });
    const oku = async () => {
      const ctx = { ...is.ctx, yanitOnbellegi: yanitOnbellegi() };
      const butce = yeniButce(ctx);
      const r = await tekCagri(ctx, butce, "bedesten", "mevzuat_metni", { mevzuat_id: "1" });
      butce.birak();
      await d.bitir();
      return r;
    };
    expect((await oku()).tamam).toBe(true);
    expect(pay.sayim().istek).toBe(1);
    expect(await oku()).toMatchObject({ tamam: true, alinma: BAS });
    expect(pay.sayim().istek).toBe(1);
  });

  test("artan_pay_geri_verilir: iş önce kendi payını, sonra boştakini harcar; başka işe ayrılana dokunamaz", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const a = isAl(pay, { toplam: 4 });
    const b = isAl(pay, { toplam: 6, karar: 3 });
    expect(pay.ayir({ ...YOK, toplam: 3 }, [])).toEqual({ tamam: false, neden: "istek_payi" }); // 2 boşta
    expect(pay.ayir({ ...YOK, toplam: 1, karar: 1 }, [])).toEqual({ tamam: false, neden: "istek_payi" }); // kararın hepsi ayrılı

    for (let i = 0; i < 6; i++) expect((await gonder(a, "aym/ara")).tamam, String(i)).toBe(true); // 4 kendi + 2 boştaki
    expect(await gonder(a, "aym/ara")).toEqual(ISTEK_REDDI); // kalan 6, b'nindir
    expect(await gonder(a, "bedesten/ara")).toEqual(ISTEK_REDDI);
    expect((await gonder(b, "bedesten/ara")).tamam).toBe(true);

    b.birak();
    b.birak(); // ikinci kez bırakmak bir şey değiştirmez
    expect(pay.sayim()).toEqual({ istek: 7, karar: 1, satir: 0 });
    expect(pay.ayir({ ...YOK, toplam: 6 }, [])).toEqual({ tamam: false, neden: "istek_payi" });
    const c = isAl(pay, { toplam: 5, karar: 2 });
    for (let i = 0; i < 5; i++) expect((await gonder(c, "aym/ara")).tamam).toBe(true);
    expect(await gonder(c, "aym/ara")).toEqual(ISTEK_REDDI);
    expect(d.bekci.giden).toHaveLength(12);
  });

  test("birakilan_is_istek_gondermez: sıradaki ve sonraki istekler reddedilir, uçuştaki tamamlanır", async () => {
    const d = duzen();
    let ac!: () => void;
    const kapi = new Promise<void>((coz) => (ac = coz));
    d.bekci.yanit("aym/ara", async () => (await kapi, arama([])));
    const pay = payKur(d.ctx);
    const [is, obur] = [isAl(pay, { toplam: 4 }), isAl(pay, { toplam: 1 })];
    const sozler = [gonder(is, "aym/ara"), gonder(is, "aym/ara"), gonder(is, "aym/getir"), gonder(obur, "aym/getir")];
    await nefes();
    is.birak();
    ac();
    const s = await Promise.all(sozler);
    expect([s[0]!.tamam, s[1], s[2], s[3]!.tamam]).toEqual([true, ISTEK_REDDI, ISTEK_REDDI, true]);
    expect(await gonder(is, "kvkk/ara")).toEqual(ISTEK_REDDI);
    expect(d.bekci.giden).toHaveLength(2); // uçuştaki ve öbür işinki
    expect(pay.sayim().istek).toBe(2);
    expect(is.iz()).toEqual({ gonderilen: 1, reddedilen: 0, engelli: false, bekciReddi: false, dusen: [] }); // iş bitti: pay yetmediği için reddedilmedi
  });

  test("yalniz_arsiv_isinde_canli_istek_reddedilir: 0 istek ayıran iş boştaki payı da kullanamaz", async () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    const is = isAl(pay, { okuma: ARAMA_OKUMA_AYIRMA });
    const z = await mevzuatAraZarfi(is.ctx, { ifade: "kira bedelinin belirlenmesi" });
    expect(d.bekci.giden).toEqual([]);
    expect(z.durum).toBe("kaynak_erisilemedi"); // hiç sorulmayan kaynak «yok» demez
    expect(is.iz()).toMatchObject({ gonderilen: 0, engelli: false, bekciReddi: false });
    expect(is.iz().reddedilen).toBeGreaterThan(0);
    expect(pay.sayim().istek).toBe(0);
    // Kovada süren uzun isteği beklemez.
    d.bekci.yanit("bedesten/ara", () => new Promise(() => undefined));
    const canli = isAl(pay, { toplam: 1, karar: 1 });
    void gonder(canli, "bedesten/ara");
    await nefes();
    expect(await gonder(is, "bedesten/mevzuat_ara")).toEqual(ISTEK_REDDI);
  });
});

// --- bekçiye giden bütün yollar ---------------------------------------------------------------------------------------------------

/** Aynı iş bir kez olduğu gibi, bir kez payla koşar. `gerekli`: bekçiye giden istekler (koşut parçaların sırası sınanmaz). */
type Akis = { ad: string; hazirla?: (b: SahteBekci) => void; kos: (ctx: FederasyonBaglami) => Promise<unknown>; giden: string[]; karar?: number };
const mevzuatli = (b: SahteBekci): void =>
  void b
    .yanit("bedesten/mevzuat_ara", arama([KANUN]))
    .yanit("bedesten/mevzuat_metni", () => belge("MADDE 5 – Sentetik hüküm."))
    .yanit("bedesten/madde_agaci", arama([MADDE_5]));
const arac = (ctx: FederasyonBaglami): AracBaglami => ({ ...ctx, env: ctx.env as Env, manifestler });

const AKISLAR: Akis[] = [
  { ad: "mevzuat araması adda ve metinde boş dönünce mevzuat.gov.tr yedeği", kos: (c) => mevzuatAraZarfi(c, { ifade: "Olmayan Deneme Kanunu" }), giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_ara", "mevzuat_gov/ara"] },
  { ad: "konu aramasının ikinci isteği", kos: (c) => kararAraZarfi(c, { metin: "kira tespit davası" }), giden: ["bedesten/ara", "bedesten/ara"], karar: 2 },
  { ad: "tırnaklı karar araması", kos: (c) => kararAraZarfi(c, { metin: '"kira tespit davası"' }), giden: ["bedesten/ara"], karar: 1 },
  { ad: "AYM'nin iki parçası, tırnaklı", kos: (c) => kararAraZarfi(c, { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["anayasa"] }), giden: ["aym/ara", "aym/ara"] },
  { ad: "AYM'nin iki parçası, konu", kos: (c) => kararAraZarfi(c, { metin: "ifade özgürlüğü", mahkeme_duzeyi: ["anayasa"] }), giden: ["aym/ara", "aym/ara", "aym/ara", "aym/ara"] },
  {
    ad: "metinde bulunmayan madde için madde ağacı",
    hazirla: mevzuatli,
    kos: (c) => kunyeDogrula(c, { atiflar: [{ tur: "kanun", no: "6098", madde: "99" }] }),
    giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci"],
  },
  { ad: "KVKK'nın kısa sözle yinelemesi", kos: (c) => kurumKarariAra({ kurum: "kvkk", sorgu: "işyerinde kamera kaydı alınması" }, arac(c)), giden: ["kvkk/ara", "kvkk/ara", "kvkk/ara"] },
  { ad: "KVKK karar metni", kos: (c) => kararGetirZarfi(c, { kimlik: "kvkk:2024-2196" }), giden: ["kvkk/getir"] },
  { ad: "karar metni, kimlikle", hazirla: (b) => void b.yanit("bedesten/getir", () => belge("Sentetik karar.")), kos: (c) => kararGetirZarfi(c, { kimlik: "bedesten:1" }), giden: ["bedesten/getir"], karar: 1 },
  {
    ad: "karar metni, adresle (önce künye araması)",
    hazirla: (b) => void b.yanit("bedesten/ara", arama([KARAR])).yanit("bedesten/getir", () => belge("Sentetik karar.")),
    kos: (c) => kararGetirZarfi(c, { tr_uri: KARAR.tr_uri! }),
    giden: ["bedesten/ara", "bedesten/getir"],
    karar: 2,
  },
  { ad: "mevzuat metni", hazirla: mevzuatli, kos: (c) => mevzuatGetirZarfi(c, { tr_uri: "tr://kanun/6098", depth: "full" }), giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"] },
  {
    ad: "mevzuat metni alınamayınca mevzuat.gov.tr yedeği",
    hazirla: (b) =>
      void b
        .yanit("bedesten/mevzuat_ara", arama([KANUN]))
        .yanit("bedesten/mevzuat_metni", hata("http_500"))
        .yanit("mevzuat_gov/ara", arama([{ ...KANUN, kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:1.5.6098" }]))
        .yanit("mevzuat_gov/metin", () => belge("MADDE 5 – Sentetik hüküm.")),
    kos: (c) => mevzuatGetirZarfi(c, { tr_uri: "tr://kanun/6098", depth: "full" }),
    giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/ara", "mevzuat_gov/metin"],
  },
  {
    ad: "metinde bulunmayan madde ağaçtan ve madde servisinden",
    hazirla: (b) => void (mevzuatli(b), b.yanit("bedesten/mevzuat_metni", () => belge("MADDE 1 – Sentetik hüküm.")).yanit("bedesten/madde_getir", () => belge("MADDE 5 – Sentetik hüküm."))),
    kos: (c) => mevzuatGetirZarfi(c, { tr_uri: "tr://kanun/6098/m5", depth: "full" }),
    giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "bedesten/madde_getir"],
  },
  {
    ad: "kanunun gerekçesi",
    hazirla: (b) => void (mevzuatli(b), b.yanit("bedesten/mevzuat_ara", arama([{ ...KANUN, gerekce_id: "G1" }])).yanit("bedesten/gerekce_getir", () => belge("Sentetik genel gerekçe."))),
    kos: (c) => mevzuatGetirZarfi(c, { tr_uri: "tr://kanun/6098", gerekce: true, depth: "full" }),
    giden: ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/gerekce_getir"],
  },
];

describe("sayaç hiçbir yan yoldan atlanmaz", () => {
  test.each(AKISLAR)("yedek_ve_ikinci_istek_sayilir: $ad", async ({ hazirla, kos, giden, karar = 0 }) => {
    const d = duzen();
    hazirla?.(d.bekci);
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1 });
    await kos(is.ctx);
    await d.bitir();
    expect([...d.bekci.izler].sort()).toEqual([...giden].sort());
    expect(pay.sayim()).toEqual({ istek: giden.length, karar, satir: 0 });
    expect(is.iz()).toMatchObject({ gonderilen: giden.length, reddedilen: 0, engelli: false, bekciReddi: false });
  });

  test.each(AKISLAR)("pay yetiyorsa yanıt payla ve paysız aynıdır: $ad", async ({ hazirla, kos }) => {
    const yanitlar = [];
    for (const payli of [false, true]) {
      const d = duzen();
      hazirla?.(d.bekci);
      yanitlar.push({ yanit: await kos(payli ? isAl(payKur(d.ctx), { toplam: 1 }).ctx : d.ctx), giden: [...d.bekci.izler].sort() });
    }
    expect(yanitlar[1]).toEqual(yanitlar[0]);
  });

  test("ic_ice_gozcu_ayni_sayaci_kullanir", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", arama([KARAR])).yanit("bedesten/getir", () => belge("Kira bedelinin tespiti istemine ilişkin sentetik karar."));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1, karar: 1 });
    const z = await kunyeDogrula(is.ctx, { atiflar: [{ ...ATIF, alinti: "kira bedelinin tespiti istemine" }] });
    expect(z.sonuclar[0]).toMatchObject({ var: true, alinti_eslesir: true });
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/getir"]);
    expect(pay.sayim()).toEqual({ istek: 2, karar: 2, satir: 0 }); // iki sarmal, tek sayım
  });

  test("bekçiye giden tek dikiş `bekciUcu`dur: kaynakta başka `cagir` ya da `env.BEKCI` yoktur", () => {
    const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
    const satirlar = readdirSync(SRC, { recursive: true, encoding: "utf-8" })
      .filter((f) => f.endsWith(".ts"))
      .flatMap((f) =>
        readFileSync(join(SRC, f), "utf-8")
          .split("\n")
          .filter((s) => !/^\s*(?:\/\/|\/?\*)/.test(s))
          .map((s) => [relative(SRC, join(SRC, f)).replaceAll("\\", "/"), s.trim()] as const),
      );
    const gecen = (kalip: RegExp): string[] => satirlar.flatMap(([f, s]) => (kalip.test(s) ? [f] : [])).sort();
    // `federasyon.ts`: `varsayilanBekci`nin stub'ı ve `bekciCagir`; `kunye-dogrula.ts`: gözcü ve uçuştaki çağrıların izi; `toplu/pay.ts`: sayaç; `toplu/kosu.ts`: belgelerin belleği, sayacın önündedir (bellekte olan sayılmaz, olmayan sayaca gider). Son üçü ucu `bekciUcu`dan alır.
    // `araclar/proje-takip-govde.ts`: bekçi değil, bildirim Worker'ı (`env.BILDIRIM`); araç toplu çağrıda yoktur, kaynağa istek göndermez. `ariza-yenile.ts`: aynı Worker, zamanlanmış iş, yalnız `durum`. `metin-kanaryasi.ts`: zamanlanmış iş, ucu `bekciUcu`dan alıp sarar.
    expect(gecen(/\.cagir\(/)).toEqual(["araclar/proje-takip-govde.ts", "ariza-yenile.ts", "federasyon.ts", "federasyon.ts", "kunye-dogrula.ts", "kunye-dogrula.ts", "metin-kanaryasi.ts", "toplu/kosu.ts", "toplu/pay.ts"]);
    expect(satirlar.flatMap(([f, s]) => (f === "araclar/proje-takip-govde.ts" && /\bbag\b/.test(s) ? (s.match(/\bbag\b(?: = [\w.]+|\.\w+)?/g) ?? []) : []))).toEqual(["bag = ctx.env.BILDIRIM", "bag", "bag.cagir"]);
    expect(satirlar.flatMap(([f, s]) => (f === "ariza-yenile.ts" && s.includes(".cagir(") ? (s.match(/\w+\.cagir\([^)]*\)/g) ?? []) : []))).toEqual(['bag.cagir("durum", {})']);
    expect(satirlar.flatMap(([f, s]) => (f === "ariza-yenile.ts" ? (s.match(/\bbag = [\w.]+/g) ?? []) : []))).toEqual(["bag = env.BILDIRIM"]);
    expect(gecen(/env\.BEKCI\b/)).toEqual(["federasyon.ts", "gazete-kapisi-govde.ts"]);
    // Dar istisna: bildirimin gövdesi bekçiyi yalnız günlük payını almak için açar, kaynağa giden isteği `tekCagri` ile yollar.
    const bildirim = satirlar.flatMap(([f, s]) => (f === "gazete-kapisi-govde.ts" ? [s] : []));
    expect(bildirim.filter((s) => /\bBEKCI\b/.test(s))).toEqual(["const bekci = b.env.BEKCI.get(b.env.BEKCI.idFromName(manifestler.kaynaklar[KAYNAK].kova));"]);
    expect(bildirim.flatMap((s) => s.match(/\bbekci\b(?:\.\w+)?/g) ?? [])).toEqual(["bekci", "bekci.gunlukPay"]); // tanımı ve tek kullanımı
    expect(bildirim.filter((s) => s.includes(".cagir("))).toEqual([]);
    expect(gecen(/\bvarsayilanBekci\(/)).toEqual(["federasyon.ts", "federasyon.ts"]); // tanımı ve `bekciUcu`
  });
});

// --- bülten --------------------------------------------------------------------------------------------------------------------------

describe("bülten payı", () => {
  const duzenle = async (): Promise<Duzen> => {
    const d = duzen();
    const metin = await belge("Sentetik bülten.");
    for (const kaynak of ["reklam", "spk", "rekabet"]) d.bekci.yanit(`${kaynak}/getir`, metin);
    return d;
  };

  test("bir çağrıda en çok üç bülten: iki kurumun ve bütün işlerin payı birdir, liste ile Rekabet kararı sayılmaz", async () => {
    const d = await duzenle();
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { toplam: 4 }), isAl(pay, { toplam: 4 })];
    for (const [is, ne, no] of [[a, "reklam/getir", 1], [a, "reklam/getir", 2], [b, "spk/getir", 1]] as const) expect((await gonder(is, ne, no)).tamam).toBe(true);
    for (const [is, ne] of [[a, "reklam/getir"], [b, "spk/getir"]] as const) expect(await gonder(is, ne, 9)).toEqual(ISTEK_REDDI);
    expect([a.iz().reddedilen, b.iz().reddedilen]).toEqual([1, 1]);
    for (const ne of ["reklam/ara", "rekabet/getir"]) expect((await gonder(b, ne)).tamam).toBe(true);
    expect(d.bekci.izler.filter((i) => i === "reklam/getir" || i === "spk/getir")).toHaveLength(BULTEN_PAYI);
    expect(pay.sayim().istek).toBe(5);
  });

  // Yeniden sorulsaydı bir bülten payın ikisini yerdi: iki bülten 400 verince iş hiçbir çağrıda bitmezdi.
  test("bültenin 400'ü ikinci kez sorulmaz, belgenin kendi sorunu sayılır", async () => {
    const d = await duzenle();
    d.bekci.yanit("reklam/getir", hata("http_400", "HTTP 400"));
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    for (const is of [a, b]) {
      expect(await gonder(is, "reklam/getir")).toEqual(hata("http_400", BULTEN_400));
      expect(is.iz()).toMatchObject({ reddedilen: 0, engelli: false, dusen: ["http_400"] });
    }
    expect([a.iz().gonderilen, b.iz().gonderilen, pay.sayim().istek]).toEqual([1, 0, 1]);
    for (const no of [2, 3]) await gonder(a, "reklam/getir", no);
    expect(await gonder(a, "reklam/getir", 4)).toEqual(ISTEK_REDDI);
    d.bekci.yanit("reklam/ara", hata("http_400"));
    await gonder(b, "reklam/ara"); // liste bülten değildir: 400'ü bir kez daha sorulur
    expect(d.bekci.izler).toEqual(["reklam/getir", "reklam/getir", "reklam/getir", "reklam/ara", "reklam/ara"]);
  });

  test("okunan bülten çağrı boyunca elde tutulur, sonraki çağrıya taşınmaz", async () => {
    const d = await duzenle();
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    const [ilk, ikinci] = await Promise.all([gonder(a, "reklam/getir"), gonder(b, "reklam/getir")]); // aynı anda isteseler de
    expect(ikinci).toEqual(ilk.tamam ? { ...ilk, veri: { ...(ilk.veri as object), ham_b64: null } } : null); // ham baytı ilk okuyan arşive vermiştir
    expect(b.iz()).toMatchObject({ gonderilen: 0, reddedilen: 0, dusen: [] });
    for (const no of [1, 2]) await gonder(a, "reklam/getir", no);
    expect((await gonder(b, "reklam/getir", 2)).tamam).toBe(true); // pay bitti, okunmuş olan yine gelir
    await gonder(isAl(payKur(d.ctx), { toplam: 1 }), "reklam/getir");
    expect(d.bekci.giden.map(({ istek: i }) => i.anahtar)).toEqual([0, 1, 2, 0].map((no) => `reklam/getir#${no}`));
  });

  test("okunamayan bülten yeniden istenmez; kaynağın sorunu elde tutulmaz", async () => {
    for (const [sebep, giden] of [["pdf_donusturulemedi", 1], ["http_404", 1], ["zaman_asimi", 2], ["http_500", 2]] as const) {
      const d = duzen();
      d.bekci.yanit("reklam/getir", hata(sebep));
      const pay = payKur(d.ctx);
      const isler = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
      for (const is of isler) expect(await gonder(is, "reklam/getir"), sebep).toEqual(hata(sebep));
      expect(d.bekci.giden, sebep).toHaveLength(giden);
      for (const is of isler) expect(is.iz(), sebep).toMatchObject({ reddedilen: 0, dusen: [sebep] });
    }
  });
});

// --- kova sırası ve kaynağın engeli ------------------------------------------------------------------------------------------------

describe("kova", () => {
  test("ayni_kovaya_ayni_anda_tek_istek", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", async () => (await nefes(10), arama([])));
    const pay = payKur(d.ctx);
    await kararAraZarfi(isAl(pay, { toplam: 2 }).ctx, { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["anayasa"] });
    expect(d.bekci.giden).toHaveLength(2);
    expect(d.bekci.enCokAcik).toEqual({ aym: 1 });
    // Sıra işler arasında da ortaktır; aynı kovayı paylaşan kaynaklar da sıraya girer.
    const [a, b] = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    await Promise.all([gonder(a, "aym/ara"), gonder(b, "aym/ara"), gonder(a, "mevzuat_gov/ara"), gonder(b, "resmi_gazete/fihrist")]);
    expect(d.bekci.enCokAcik).toEqual({ aym: 1, cumhurbaskanligi: 1 });
    // Paysız bağlamda bugünkü davranış sürer: iki parça birlikte gider.
    const p = duzen();
    p.bekci.yanit("aym/ara", async () => (await nefes(10), arama([])));
    await kararAraZarfi(p.ctx, { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["anayasa"] });
    expect(p.bekci.enCokAcik).toEqual({ aym: 2 });
  });

  test("ayni_kovaya_ayni_anda_tek_istek: hata veren çağrı sırayı kilitlemez, hata çağırana ulaşır", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", () => {
      throw new Error("rpc koptu");
    });
    const { ctx } = isAl(payKur(d.ctx), { toplam: 2 });
    const uc = ctx.bekci!("aym");
    const s = await Promise.allSettled([uc.cagir(istek("aym/ara")), uc.cagir(istek("aym/getir"))]);
    expect(s.map((x) => x.status)).toEqual(["rejected", "fulfilled"]);
  });

  test("farkli_kovalar_kosut", async () => {
    const d = duzen();
    let birak!: () => void;
    const kapi = new Promise<void>((coz) => (birak = coz));
    d.bekci.yanit("aym/ara", async () => (await kapi, arama([])));
    const is = isAl(payKur(d.ctx), { toplam: 2 });
    const bekleyen = gonder(is, "aym/ara");
    expect((await gonder(is, "kvkk/ara")).tamam).toBe(true); // AYM sürerken KVKK biter
    birak();
    expect((await bekleyen).tamam).toBe(true);
  });

  test.each([
    ["kaynağın 429'u", "hiz_siniri", "http_429", "kaynak_hizi"],
    ["429'un açtığı devre", "hiz_siniri", undefined, "kaynak_hizi"],
    ["insan doğrulaması", "insan_dogrulamasi", undefined, "kaynak_engeli"],
    ["403", "http_403", undefined, "kaynak_engeli"],
    ["418", "http_418", undefined, "kaynak_engeli"],
    ["428", "http_428", undefined, "kaynak_engeli"],
    ["kesilen bağlantı", "baglanti_kesildi", "sifirlama", "kaynak_engeli"],
  ] as const)("kaynak_engelinden_sonra_kova_kapanir: %s", async (_ad, sebep, ayrinti, neden) => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata(sebep, ayrinti));
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { toplam: 2 }, ["aym"]), isAl(pay, { toplam: 1 }, ["aym"])];
    // Sırada bekleyen ikinci istek de gitmez; bekçinin açık devrede verdiği yanıtı alır, istek payı gibi görünmez.
    expect(await Promise.all([gonder(a, "aym/ara"), gonder(a, "aym/ara")])).toEqual([hata(sebep, ayrinti), hata(sebep)]);
    expect(await gonder(b, "aym/getir")).toEqual(hata(sebep));
    expect(d.bekci.giden).toHaveLength(1);
    expect(pay.sayim().istek).toBe(1); // gitmeyen iki istek paydan düşmedi
    expect([a.iz(), b.iz()]).toEqual([{ gonderilen: 1, reddedilen: 0, engelli: neden, bekciReddi: false, dusen: [] }, { gonderilen: 0, reddedilen: 0, engelli: neden, bekciReddi: false, dusen: [] }]);
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["bedesten", "aym"])).toEqual({ tamam: false, neden });
    // Öbür kovalar ve kaynağa hiç gitmeyen iş sürer.
    expect((await gonder(isAl(pay, { toplam: 1 }, ["kvkk"]), "kvkk/ara")).tamam).toBe(true);
    expect(pay.ayir({ ...YOK, okuma: 1 }, ["aym"]).tamam).toBe(true);
  });

  test("kaynak_engelinden_sonra_kova_kapanir: 403 karar payını tüketmez, kalan iki karar isteği başka işe kalır", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("http_403"));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 3, karar: 3 }, ["bedesten"]);
    for (let i = 0; i < 3; i++) expect(await gonder(is, "bedesten/ara")).toEqual(hata("http_403"));
    is.birak();
    expect(pay.sayim()).toEqual({ istek: 1, karar: 1, satir: 0 });
    expect(pay.ayir({ ...YOK, toplam: 11, karar: 2 }, ["aym"]).tamam).toBe(true);
  });

  test("kaynak_engelinden_sonra_kova_kapanir: hız sınırı ile engel birlikteyse engel söylenir (sonra göndermek işi bitirmez)", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata("hiz_siniri")).yanit("kvkk/ara", hata("http_403")).yanit("bedesten/ara", hata("hiz_siniri"));
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { toplam: 2 }), isAl(pay, { toplam: 1, karar: 1 })];
    await gonder(a, "aym/ara");
    expect(a.iz().engelli).toBe("kaynak_hizi");
    await gonder(a, "kvkk/ara");
    expect(a.iz().engelli).toBe("kaynak_engeli");
    await gonder(a, "aym/ara"); // sonra gelen hız sınırı engeli örtmez
    expect(a.iz().engelli).toBe("kaynak_engeli");
    await gonder(b, "bedesten/ara");
    expect(b.iz().engelli).toBe("kaynak_hizi"); // başka işin engeli bu işe yazılmaz
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["aym", "kvkk"])).toEqual({ tamam: false, neden: "kaynak_engeli" });
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["kvkk", "aym"])).toEqual({ tamam: false, neden: "kaynak_engeli" });
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["aym", "bedesten"])).toEqual({ tamam: false, neden: "kaynak_hizi" });
  });

  test("kovayı kapatan sebepler bekçinin devresini açanlardır, fazlası eksiği yoktur", async () => {
    const kaynak = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "bekci.ts"), "utf8");
    const kume = /DEVRE_ACAN_SEBEPLER: ReadonlySet<string> = new Set\(\[([^\]]+)\]\)/.exec(kaynak)![1]!;
    expect(kaynak).toContain('if (sebep === "baglanti_kesildi") sure ='); // kümede değildir, daha uzun süreyle açar
    const acan = [...kume.matchAll(/"([^"]+)"/g)].map((m) => m[1]!).concat("baglanti_kesildi");
    const kapatan: string[] = [];
    for (const sebep of [...SEBEPLER, "http_403", "http_404", "http_418", "http_428", "http_500", "http_503"] as Sebep[]) {
      const d = duzen();
      d.bekci.yanit("aym/ara", hata(sebep));
      const pay = payKur(d.ctx);
      const is = isAl(pay, { toplam: 1 });
      await gonder(is, "aym/ara");
      const kapandi = !pay.ayir({ ...YOK, toplam: 1 }, ["aym"]).tamam;
      expect(is.iz().engelli !== false, sebep).toBe(kapandi);
      if (kapandi) kapatan.push(sebep);
    }
    expect(kapatan.sort()).toEqual(acan.sort());
  });

  test("kaynak_engelinden_sonra_kova_kapanir: engel, bitmiş istek payından ve süreden önce söylenir (hemen yeniden göndermek işe yaramaz)", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata("http_403"));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 12 });
    await gonder(is, "aym/ara");
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["aym"])).toEqual({ tamam: false, neden: "kaynak_engeli" });
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["kvkk"])).toEqual({ tamam: false, neden: "istek_payi" });
    d.saat.now += 44_000;
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["aym"])).toEqual({ tamam: false, neden: "kaynak_engeli" });
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["kvkk"])).toEqual({ tamam: false, neden: "sure" });
  });

  test.each(["jeton_yok", "kuyruk_dolu"])("bekci_reddi_kovayi_kapatmaz: %s", async (kod) => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("hiz_siniri", kod));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1, karar: 1 }, ["bedesten"]);
    const obur = isAl(pay, { toplam: 1 });
    expect(await gonder(is, "bedesten/ara")).toEqual(hata("hiz_siniri", kod)); // bekçinin yanıtı olduğu gibi iletilir
    expect(is.iz()).toEqual({ gonderilen: 1, reddedilen: 0, engelli: false, bekciReddi: true, dusen: [] });
    await gonder(obur, "aym/ara");
    expect(obur.iz().bekciReddi).toBe(false); // başka işin reddi bu işe yazılmaz
    expect((await gonder(is, "bedesten/mevzuat_ara")).tamam).toBe(true);
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["bedesten"]).tamam).toBe(true);
  });

  test.each([
    ["http_500", undefined],
    ["zaman_asimi", undefined],
    ["hiz_siniri", "http_429"],
    ["hiz_siniri", undefined],
    ["hiz_siniri", "istek_payi"],
  ] as const)("bekciReddi yalnız bekçinin kendi reddinde true olur: %s (%s)", async (sebep, ayrinti) => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata(sebep, ayrinti));
    const is = isAl(payKur(d.ctx), { toplam: 1 });
    await gonder(is, "aym/ara");
    expect(is.iz()).toMatchObject({ gonderilen: 1, reddedilen: 0, bekciReddi: false });
  });

  test("bekciReddi sonraki yanıtla silinmez", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("hiz_siniri", "jeton_yok"));
    const is = isAl(payKur(d.ctx), { toplam: 3, karar: 1 });
    await gonder(is, "bedesten/ara");
    expect((await gonder(is, "bedesten/mevzuat_ara")).tamam).toBe(true);
    d.bekci.yanit("aym/ara", hata("http_500"));
    await gonder(is, "aym/ara");
    expect(is.iz()).toEqual({ gonderilen: 3, reddedilen: 0, engelli: false, bekciReddi: true, dusen: ["http_500"] });
  });

  test("bekci_reddi_kovayi_kapatmaz: payın kendi reddi ve başka hatalar da kapatmaz", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata("http_500"));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 1 });
    await gonder(is, "aym/ara");
    for (let i = 0; i < 4; i++) await gonder(is, "bedesten/ara");
    expect(is.iz()).toEqual({ gonderilen: 4, reddedilen: 1, engelli: false, bekciReddi: false, dusen: ["http_500"] });
    expect(pay.ayir({ ...YOK, toplam: 1 }, ["aym", "bedesten"]).tamam).toBe(true);
  });

  // Aracın yanıtını alamadığı ek arama yalnız buradan görülür: zarf «sonuç yok» diyebilir. Kovayı kapatan ve bekçinin reddettiği istek öbür alanlardadır.
  test("yanitsiz_kalan_istek_izdedir", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", hata("ayristirma")).yanit("aym/getir", () => Promise.reject(new Error("sahte"))).yanit("kvkk/ara", hata("hiz_siniri", "jeton_yok")).yanit("bedesten/ara", hata("http_403"));
    let ac!: () => void;
    d.bekci.yanit("mevzuat_gov/ara", async () => (await new Promise<void>((coz) => (ac = coz)), arama([])));
    const is = isAl(payKur(d.ctx), { toplam: 6, karar: 1 });
    await gonder(is, "aym/ara");
    await gonder(is, "aym/getir");
    await gonder(is, "kvkk/ara");
    await gonder(is, "bedesten/ara");
    expect(is.iz().dusen).toEqual(["ayristirma", "baglanti_kesildi"]);
    const suren = gonder(is, "mevzuat_gov/ara");
    await nefes();
    expect(is.iz().dusen).toEqual(["ayristirma", "baglanti_kesildi", "zaman_asimi"]); // iş yanıtı beklemeden bitti
    ac();
    await suren;
    expect(is.iz()).toMatchObject({ dusen: ["ayristirma", "baglanti_kesildi"], bekciReddi: true, engelli: "kaynak_engeli" });
  });
});

describe("kapının kendi hatası", () => {
  const KODLAR = ["bekci_katman_yuklenemedi", "bekci_ic_hata"] as const;

  test("kapi_hatasi_izde_ayridir", async () => {
    const d = duzen();
    const is = isAl(payKur(d.ctx), { toplam: 6 });
    for (const kod of KODLAR) {
      d.bekci.yanit("aym/ara", hata("ayristirma", kod));
      expect(await gonder(is, "aym/ara")).toEqual(hata("ayristirma", kod)); // yanıt değişmez
    }
    d.bekci.yanit("aym/ara", { tamam: false } as CagriSonucu); // biçimsiz yanıt: `bekciCagir` `bekci_cevap_semasi` yapar
    expect(await gonder(is, "aym/ara")).toEqual(hata("ayristirma", "bekci_cevap_semasi"));
    for (const ayrinti of [undefined, "isci_semasi"]) {
      d.bekci.yanit("aym/ara", hata("ayristirma", ayrinti));
      await gonder(is, "aym/ara");
    }
    expect(is.iz().dusen).toEqual(["kapi_hatasi", "kapi_hatasi", "kapi_hatasi", "ayristirma", "ayristirma"]);
  });

  // Bültenin okunamayan yanıtı çağrı boyunca saklanır (yeniden istense aynısı gelir); kapının hatası bültenin değildir.
  test("bultenin_kapi_hatasi_saklanmaz", async () => {
    for (const [ayrinti, giden] of [["bekci_ic_hata", 2], ["isci_semasi", 1]] as const) {
      const d = duzen();
      d.bekci.yanit("reklam/getir", hata("ayristirma", ayrinti));
      const pay = payKur(d.ctx);
      for (let i = 0; i < 2; i++) await gonder(isAl(pay, { toplam: 1 }), "reklam/getir", 7);
      expect(d.bekci.giden, ayrinti).toHaveLength(giden);
    }
  });
});

// --- kaynağın 400'ü ---------------------------------------------------------------------------------------------------------------

describe("kaynağın 400'ü", () => {
  const RET = hata("http_400", "HTTP 400");
  /** Kaynağın sırayla vereceği yanıtlar; bitince sonuncusu yinelenir. */
  const sirayla = (d: Duzen, islem: string, ...yanitlar: CagriSonucu[]): void => {
    let i = 0;
    d.bekci.yanit(islem, () => yanitlar[Math.min(i++, yanitlar.length - 1)]!);
  };

  // Tek 400 kaynağın geçici bozukluğu olabilir: aynı istek aynı çağrıda bir kez daha sorulur, iki soru da paydan düşer.
  test("bir_kez_daha_sorulur", async () => {
    for (const [ikinci, dusen] of [[arama([]), []], [hata("http_500"), ["http_500"]]] as const) {
      const d = duzen();
      sirayla(d, "bedesten/ara", RET, ikinci);
      const pay = payKur(d.ctx);
      const is = isAl(pay, { toplam: 1, karar: 1 });
      expect(await gonder(is, "bedesten/ara")).toEqual(ikinci);
      expect(is.iz()).toEqual({ gonderilen: 2, reddedilen: 0, engelli: false, bekciReddi: false, dusen });
      expect(pay.sayim()).toMatchObject({ istek: 2, karar: 2 });
      expect(d.bekci.giden[0]).toEqual(d.bekci.giden[1]);
    }
  });

  // İkincisi de 400 ise istek hep geri çevrilir: üçüncü kez sorulmaz, ayrıntısı bunu söyler.
  test("iki_kez_400_kesindir", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", RET);
    const is = isAl(payKur(d.ctx), { toplam: 1 });
    expect(await gonder(is, "aym/ara")).toEqual(hata("http_400", IKI_KEZ_400));
    expect(is.iz()).toMatchObject({ gonderilen: 2, dusen: ["http_400"] });
  });

  // Aynı kanunu isteyen işler aynı isteği gönderir: iki kez geri çevrilmişse sonraki iş sormadan aynı yanıtı alır, payı da olmasa.
  test("iki_kez_400_alan_istek_bu_cagrida_bir_daha_gitmez", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", RET);
    const pay = payKur(d.ctx);
    const isler = Array.from({ length: 6 }, () => isAl(pay, { toplam: 1 }));
    expect(await Promise.all(isler.map((is) => gonder(is, "aym/ara")))).toEqual(isler.map(() => hata("http_400", IKI_KEZ_400)));
    expect(isler.map((is) => is.iz().gonderilen)).toEqual([2, 0, 0, 0, 0, 0]);
    for (const is of isler) expect(is.iz()).toMatchObject({ reddedilen: 0, engelli: false, bekciReddi: false, dusen: ["http_400"] });
    expect(pay.sayim().istek).toBe(2);

    // Başka istek sorulur; pay bitince de bilinen yanıt değişmez.
    await gonder(isler[1]!, "aym/ara", 1);
    expect(d.bekci.giden.map(({ istek: i }) => i.anahtar)).toEqual(["aym/ara#0", "aym/ara#0", "aym/ara#1", "aym/ara#1"]);
    for (const is of isler) is.birak();
    const son = isAl(pay, { toplam: 1 });
    for (let no = 2; (await gonder(son, "kvkk/ara", no)).tamam; no++);
    expect(pay.sayim().istek).toBe(ISTEK_PAYI);
    expect(await gonder(son, "aym/ara")).toEqual(hata("http_400", IKI_KEZ_400));
    expect(son.iz()).toMatchObject({ reddedilen: 1, dusen: ["http_400"] });

    // Çağrılar arasında bir şey saklanmaz.
    await gonder(isAl(payKur(d.ctx), { toplam: 1 }), "aym/ara");
    expect(d.bekci.izler.filter((i) => i === "aym/ara")).toHaveLength(6);
  });

  // Kova sonradan kapansa da: beklemek bu isteğin yanıtını değiştirmez.
  test("kapanan_kovada_da_iki_kez_400_kesindir", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", ({ anahtar }) => (anahtar === "aym/ara#0" ? RET : hata("hiz_siniri")));
    const pay = payKur(d.ctx);
    const [ilk, sonraki] = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    await gonder(ilk, "aym/ara");
    await gonder(ilk, "aym/ara", 1);
    expect(await gonder(sonraki, "aym/ara")).toEqual(hata("http_400", IKI_KEZ_400));
    expect(sonraki.iz()).toMatchObject({ gonderilen: 0, engelli: false, dusen: ["http_400"] });
    expect(await gonder(sonraki, "aym/ara", 2)).toEqual(hata("hiz_siniri"));
  });

  // Biten işin izi değişmez, süresi biten çağrıda neden süredir: ikisine de bilinen 400'den önce bakılır.
  test("birakilan_is_ve_biten_sure_kesin_400den_once_gelir", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", RET);
    const pay = payKur(d.ctx);
    const [ilk, birakilan, suresiz] = [isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 }), isAl(pay, { toplam: 1 })];
    await gonder(ilk, "aym/ara");
    birakilan.birak();
    expect(await gonder(birakilan, "aym/ara")).toEqual(ISTEK_REDDI);
    d.saat.now += ISLER_BITIS_MS;
    expect(await gonder(suresiz, "aym/ara")).toEqual(SURE_REDDI);
    for (const is of [birakilan, suresiz]) expect(is.iz()).toEqual({ gonderilen: 0, reddedilen: 0, engelli: false, bekciReddi: false, dusen: [] });
    expect(d.bekci.giden).toHaveLength(2);
  });

  // 400'den sonra yanıt geldiyse bozukluk geçiciydi: sonraki işin aynı isteği baştan sayılır.
  test("yaniti_gelen_istek_bastan_sayilir", async () => {
    const d = duzen();
    sirayla(d, "aym/ara", RET, arama([]), RET, arama([]), RET);
    const pay = payKur(d.ctx);
    const sonuclar = [];
    for (let i = 0; i < 3; i++) sonuclar.push(await gonder(isAl(pay, { toplam: 1 }), "aym/ara"));
    expect(sonuclar).toEqual([arama([]), arama([]), hata("http_400", IKI_KEZ_400)]);
    expect(d.bekci.giden).toHaveLength(6);
  });

  // İlk iş ikinci soruya yer bulamadıysa onu sonraki iş sorar: çağrıdaki ikinci 400 kesindir.
  test("iki_400_iki_ayri_isten_de_gelebilir", async () => {
    const d = duzen();
    d.bekci.yanit("aym/ara", RET);
    const pay = payKur(d.ctx);
    const dolduran = isAl(pay, { toplam: 11 });
    const ilk = isAl(pay, { toplam: 1 });
    expect(await gonder(ilk, "aym/ara")).toEqual(RET);
    dolduran.birak();
    const sonraki = isAl(pay, { toplam: 1 });
    expect(await gonder(sonraki, "aym/ara")).toEqual(hata("http_400", IKI_KEZ_400));
    expect([ilk.iz().dusen, sonraki.iz().dusen, d.bekci.giden.length]).toEqual([["gecici_400"], ["http_400"], 2]);
  });

  test("yeniden_sormaya_yer_yoksa_gecicidir", async () => {
    // İstek payı, karar payı, süre: üçünden biri bittiyse ikinci soru gitmez.
    for (const engel of ["istek", "karar", "sure"] as const) {
      const d = duzen();
      const pay = payKur(d.ctx);
      if (engel !== "sure") isAl(pay, engel === "istek" ? { toplam: 11 } : { toplam: 2, karar: 2 });
      d.bekci.yanit("bedesten/ara", () => ((d.saat.now += engel === "sure" ? ISLER_BITIS_MS : 0), RET));
      const is = isAl(pay, { toplam: 1, karar: 1 });
      expect(await gonder(is, "bedesten/ara"), engel).toEqual(RET);
      expect(is.iz(), engel).toMatchObject({ gonderilen: 1, reddedilen: 0, dusen: ["gecici_400"] });
    }
  });

  // İş süresi dolup bırakıldıktan sonra gelen 400 yeniden sorulmaz: yanıtını bekleyen kalmadı.
  test("birakilan_is_yeniden_sormaz", async () => {
    const d = duzen();
    let ver!: (s: CagriSonucu) => void;
    d.bekci.yanit("aym/ara", () => (d.bekci.giden.length > 1 ? RET : new Promise((coz) => (ver = coz))));
    const is = isAl(payKur(d.ctx), { toplam: 1 });
    const suren = gonder(is, "aym/ara");
    await nefes();
    is.birak();
    ver(RET);
    expect(await suren).toEqual(RET);
    expect(d.bekci.giden).toHaveLength(1);
  });

  // Yedek kaynağa ikinci soru sorulamadıysa asıl kaynağın kesin 400'ü onu örtmez: sonraki çağrıda yedek yanıt verebilir.
  test("kesin_400_gecicisini_ortmez", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/mevzuat_ara", RET).yanit("mevzuat_gov/ara", RET);
    const pay = payKur(d.ctx);
    isAl(pay, { toplam: 9 });
    const is = isAl(pay, { toplam: 1 });
    await gonder(is, "bedesten/mevzuat_ara");
    await gonder(is, "mevzuat_gov/ara");
    expect(is.iz()).toMatchObject({ gonderilen: 3, dusen: ["http_400", "gecici_400"] });
  });

  // Toplamın ötesindeki sayfayı KVKK adaptörü bekçinin içinde `http_400` yapar: kaynak yanıt vermiştir, yeniden sorulmaz.
  test("sayfa_otesi_yeniden_sorulmaz", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk/ara", hata("http_400", "sayfa_toplamin_otesinde"));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 2 });
    expect(await gonder(is, "kvkk/ara")).toEqual(hata("http_400", "sayfa_toplamin_otesinde"));
    expect(is.iz()).toMatchObject({ gonderilen: 1, dusen: ["http_400"] });
    // Kaynağın reddi sayılmaz: başka işler de aynı yanıtı alır, «iki kez geri çevirdi» denmez.
    for (let i = 0; i < 2; i++) expect(await gonder(isAl(pay, { toplam: 1 }), "kvkk/ara")).toEqual(hata("http_400", "sayfa_toplamin_otesinde"));
  });
});

// --- süre --------------------------------------------------------------------------------------------------------------------------

describe("süre", () => {
  test("sure_bitince_yeni_istek_gitmez", async () => {
    const d = duzen();
    let birak!: () => void;
    const kapi = new Promise<void>((coz) => (birak = coz));
    d.bekci.yanit("aym/ara", async () => (await kapi, arama([])));
    const pay = payKur(d.ctx);
    const is = isAl(pay, { toplam: 3 });
    const [suren, sirada] = [gonder(is, "aym/ara"), gonder(is, "aym/ara")];
    await nefes();
    d.saat.now += ISLER_BITIS_MS - 1;
    expect((await gonder(is, "kvkk/ara")).tamam).toBe(true); // son milisaniye
    d.saat.now += 1;
    birak();
    expect((await suren).tamam).toBe(true); // gitmiş istek sonucunu verir
    expect(await sirada).toEqual(SURE_REDDI); // sırası sürenin ardında geldi
    expect(await gonder(is, "kvkk/ara")).toEqual(SURE_REDDI);
    expect(d.bekci.giden).toHaveLength(2);
    expect(pay.sayim().istek).toBe(2);
    expect(is.iz()).toEqual({ gonderilen: 2, reddedilen: 0, engelli: false, bekciReddi: false, dusen: [] });
  });

  test("sure_bitince_yeni_istek_gitmez: işin kendi 50 saniyesi çağrının 45. saniyesinde biter, sonra başlayan iş de uzatmaz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", () => new Promise(() => undefined));
    const pay = payKur(d.ctx);
    d.saat.now += 30_000;
    let bitti = false;
    const z = kararAraZarfi(isAl(pay, { toplam: 1, karar: 1 }).ctx, { metin: '"kira tespit davası"' }).then((x) => ((bitti = true), x));
    await nefes(15);
    await d.saat.ilerle(14_999);
    expect(bitti).toBe(false);
    await d.saat.ilerle(1);
    expect(await z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "zaman_asimi" });
  });

  test("kirk_birinci_saniyede_yeni_is_baslamaz: bitişe 4 saniyeden az kala", () => {
    const d = duzen();
    const pay = payKur(d.ctx);
    d.saat.now = BAS + 41_000;
    expect(pay.ayir({ ...YOK, toplam: 1 }, []).tamam).toBe(true); // tam 4 sn var
    d.saat.now = BAS + 41_001;
    expect(pay.ayir({ ...YOK, toplam: 1 }, [])).toEqual({ tamam: false, neden: "sure" });
    expect(pay.ayir({ ...YOK, okuma: 1 }, [])).toEqual({ tamam: false, neden: "sure" }); // yalnız arşiv işi de
  });

  describe("arşiv de 45. saniyede durur (canlı kaynak ve D1 asılı, iş 40,9. saniyede başlar)", () => {
    const gercekBekle = setTimeout;
    const nefesGercek = (ms: number) => new Promise<void>((coz) => void gercekBekle(coz, ms));
    beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: BAS }));
    afterEach(() => void vi.useRealTimers());

    const ASILI = new Promise<never>(() => undefined);
    test.each<[ad: string, d1: "sorulur" | "sorulmaz", kos: (c: FederasyonBaglami) => Promise<unknown>]>([
      ["mevzuat_getir", "sorulmaz", (c) => mevzuatGetirZarfi(c, { tr_uri: "tr://kanun/6098", depth: "full" })],
      ["mevzuat_ara", "sorulmaz", (c) => mevzuatAraZarfi(c, { ifade: "Olmayan Deneme Kanunu" })],
      ["karar_getir", "sorulur", (c) => kararGetirZarfi(c, { tr_uri: KARAR.tr_uri! })],
      ["kunye_dogrula", "sorulur", (c) => kunyeDogrula(c, { atiflar: [ATIF] })],
    ])("%s (arşiv %s)", async (_ad, d1, kos) => {
      const d = duzen();
      d.bekci.ucu = () => ({ cagir: () => ASILI, durum: () => ASILI });
      let sorgu = 0;
      const deyim = { bind: () => deyim, all: () => ASILI, first: () => ASILI, run: () => ASILI };
      const asiliD1 = { prepare: () => (sorgu++, deyim), batch: () => ASILI };
      const { saat: _saat, ...ctx } = d.ctx; // gerçek saat, sahte zamanlayıcı
      const pay = payKur({ ...ctx, bekci: d.bekci.ucu, arsiv: { env: { ARSIV_SICAK: asiliD1, ARSIV_SOGUK: asiliD1 }, saat: () => new Date() } as unknown as ArsivBaglami });
      vi.setSystemTime(BAS + 40_900);
      let bitti = false;
      const is = kos(isAl(pay, { toplam: 2, karar: 1, okuma: 1 }).ctx).then(() => (bitti = true));
      for (let an = 40_900; an < 45_000; an += 100) {
        await nefesGercek(1);
        expect(bitti && d1 === "sorulmaz").toBe(false); // canlı kol süresini kullanır
        vi.advanceTimersByTime(100);
      }
      // Saat 45. saniyede durur: iş başka bir zamanlayıcı beklemeden dönmelidir.
      await Promise.race([is, nefesGercek(500)]);
      expect(bitti).toBe(true);
      expect(Date.now()).toBe(BAS + 45_000);
      expect(sorgu > 0 ? "sorulur" : "sorulmaz").toBe(d1);
    });
  });

  test("bağlamda daha erken bir bitiş varsa o geçerlidir", () => {
    const d = duzen();
    expect(isAl(payKur(d.ctx), {}).ctx.sonAn).toBe(BAS + 45_000);
    expect(isAl(payKur({ ...d.ctx, sonAn: BAS + 10_000 }), {}).ctx.sonAn).toBe(BAS + 10_000);
    expect(isAl(payKur({ ...d.ctx, sonAn: BAS + 90_000 }), {}).ctx.sonAn).toBe(BAS + 45_000);
  });
});

// --- D1 okuması ----------------------------------------------------------------------------------------------------------------------

/** `satir` okuyan sorgu. `sorgular`: çalışanların sayısı. */
const okur = (satir: number) => vi.fn(async () => ({ meta: { rows_read: satir } }));
const oku = (is: IsPayi, tahmin: number, sorgu: () => Promise<object>) => okumaKotasiyla(is.ctx.arsiv!, tahmin, sorgu);

describe("D1 okuma payı", () => {
  test("okuma_payi_bitince_sorgu_calismaz", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    const is = isAl(pay, { okuma: 1_000_000 });
    await oku(is, 4_900_000, okur(4_900_000)); // ayrılanı ve boştakini
    const sorgu = okur(1);
    await expect(oku(is, 100_001, sorgu)).rejects.toBeInstanceOf(OkumaKotasiDolu);
    expect(sorgu).not.toHaveBeenCalled();
    expect(d.d1.ayirmalar).toEqual([4_900_000]); // ortak sayaca hiç sorulmadı
    expect(gunluk.map((s) => JSON.parse(s) as { olay: string }).map((s) => s.olay)).toEqual(["okuma_payi_dolu"]); // ay sonuna dek dolan ortak sayaçla karışmaz
    await oku(is, 100_000, okur(100_000)); // tam sığan geçer
    expect(pay.sayim()).toEqual({ istek: 0, karar: 0, satir: 5_000_000 });
    expect(pay.ayir({ ...YOK, okuma: 1 }, [])).toEqual({ tamam: false, neden: "okuma_payi" });
    expect(pay.ayir({ ...YOK, toplam: 1 }, []).tamam).toBe(true); // okumayan iş sürer
  });

  test("okuma_gercek_satirla_uzlasir", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    const is = isAl(pay, { okuma: 500_000 });
    let suredeki = 0;
    await oku(is, 450_000, async () => ((suredeki = pay.sayim().satir), { meta: { rows_read: 220_000 } }));
    expect(suredeki).toBe(450_000); // sorgu sürerken tahmin
    expect(pay.sayim().satir).toBe(220_000);
    await oku(is, 100, okur(5_000)); // tahmini aşan okuma da yazılır
    expect(pay.sayim().satir).toBe(225_000);
    expect(d.d1.kullanilan).toBe(225_000); // ortak sayaç aynı şeyi görür
    // Ölçülemeyen ya da yarıda düşen okumada tahmin kalır (temkinli yön).
    await oku(is, 1_000, async () => ({}));
    await expect(oku(is, 2_000, () => Promise.reject(new Error("d1")))).rejects.toThrow("d1");
    expect(pay.sayim().satir).toBe(228_000);
  });

  test("okuma_gercek_satirla_uzlasir: ortak sayaç doluysa ya da yanıt vermezse sorgu çalışmadı, çağrının payı geri verilir", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    const is = isAl(pay, { okuma: 500_000 });
    const sorgu = okur(1);
    d.d1.kullanilan = 20_000_000_000;
    await expect(oku(is, 450_000, sorgu)).rejects.toBeInstanceOf(OkumaKotasiDolu);
    d.d1.bozuk = true;
    await expect(oku(is, 450_000, sorgu)).rejects.toThrow("sahte_d1_hatasi");
    expect(sorgu).not.toHaveBeenCalled();
    expect(pay.sayim().satir).toBe(0);
  });

  test("on arama 5 milyona sığar: ayrılan pay ile işin kendi okuması iki kez sayılmaz, okunmayanı geri verilir", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    // Üçü eşzamanlı, sonra teker teker; her biri ölçülen en çok satırı okur.
    const ilkUc = [1, 2, 3].map(() => isAl(pay, { okuma: ARAMA_OKUMA_AYIRMA }));
    await Promise.all(ilkUc.map((is) => oku(is, 450_000, okur(455_000))));
    for (const is of ilkUc) is.birak();
    for (let i = 3; i < 10; i++) {
      const is = isAl(pay, { okuma: ARAMA_OKUMA_AYIRMA });
      await oku(is, 450_000, okur(455_000));
      is.birak();
    }
    expect(pay.sayim().satir).toBe(4_550_000);
    expect(pay.ayir({ ...YOK, okuma: ARAMA_OKUMA_AYIRMA }, [])).toEqual({ tamam: false, neden: "okuma_payi" });
  });

  test("bir iş, başka işe ayrılan okumayı harcayamaz", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    const [a, b] = [isAl(pay, { okuma: 500_000 }), isAl(pay, { okuma: 4_000_000 })];
    await expect(oku(a, 1_000_001, okur(1))).rejects.toBeInstanceOf(OkumaKotasiDolu);
    await oku(a, 1_000_000, okur(1_000_000)); // kendi 500 bini + boştaki 500 bin
    await oku(b, 4_000_000, okur(4_000_000));
    expect(pay.sayim().satir).toBe(5_000_000);
  });

  test("iş bırakıldıktan sonra biten sorgu da sayaca gerçek satırıyla girer", async () => {
    const d = arsivli(duzen());
    const pay = payKur(d.ctx);
    const is = isAl(pay, { okuma: 500_000 });
    let coz!: (s: object) => void;
    const suren = oku(is, 450_000, () => new Promise((c) => (coz = c)));
    await nefes();
    is.birak(); // süre bütçesi sorguyu bekletmeden bıraktı
    expect(pay.sayim().satir).toBe(450_000);
    expect(pay.ayir({ ...YOK, okuma: 4_600_000 }, [])).toEqual({ tamam: false, neden: "okuma_payi" });
    coz({ meta: { rows_read: 300_000 } });
    await suren;
    expect(pay.sayim().satir).toBe(300_000);
    expect(pay.ayir({ ...YOK, okuma: 4_600_000 }, []).tamam).toBe(true);
  });

  test("arşiv bağlamı bir kez kurulur; kapalıysa bütün işlerde kapalıdır", () => {
    const d = duzen();
    expect(isAl(payKur(d.ctx), { okuma: 1 }).ctx.arsiv).toBeNull();
    let okunma = 0;
    const env = Object.defineProperty({ ...d.ctx.env }, "ARSIV_SICAK", { get: () => (okunma++, d.d1) }) as FederasyonBaglami["env"];
    const pay = payKur({ ...d.ctx, arsiv: undefined, env });
    const kurulus = okunma;
    const [a, b] = [isAl(pay, { okuma: 1 }).ctx.arsiv!, isAl(pay, { okuma: 1 }).ctx.arsiv!];
    expect(okunma).toBe(kurulus);
    expect([a.env, a.embed, a.saat, a.arkaPlan]).toEqual([b.env, b.embed, b.saat, b.arkaPlan]);
    expect(a.embed).toBe(b.embed);
  });
});

describe("aylık eşik", () => {
  test("15 milyarı geçince aşılmıştır; tam 15 milyar ve kapalı arşiv aşılmış sayılmaz", async () => {
    const d = arsivli(duzen());
    d.d1.kullanilan = AYLIK_OKUMA_ESIGI;
    expect(await aylikEsikAsildi(d.ctx)).toBe(false);
    d.d1.kullanilan = AYLIK_OKUMA_ESIGI + 1;
    expect(await aylikEsikAsildi(d.ctx)).toBe(true);
    d.saat.now = Date.UTC(2027, 0, 18); // yeni fatura dönemi
    expect(await aylikEsikAsildi(d.ctx)).toBe(false);
    expect(await aylikEsikAsildi(duzen().ctx)).toBe(false);
  });

  test("aylik_esik_okunamazsa_is_kosar: D1 hata verirse ya da hiç yanıtlamazsa", async () => {
    const d = arsivli(duzen());
    d.d1.kullanilan = AYLIK_OKUMA_ESIGI + 1;
    d.d1.bozuk = true;
    expect(await aylikEsikAsildi(d.ctx)).toBe(false);
    d.d1.prepare = (() => ({ all: () => new Promise(() => undefined) })) as never;
    const asili = aylikEsikAsildi(d.ctx);
    await nefes();
    await d.saat.ilerle(3_000);
    expect(await asili).toBe(false);
  });
});
