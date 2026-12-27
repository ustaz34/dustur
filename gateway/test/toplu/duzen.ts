// Toplu iş testlerinin düzeni (`aday`, `yurut`, `oturum`): sahte bekçi, saat, KV ve arşiv. Düz Node, ağ yok; künyeler ve metinler sentetiktir, manifestler gerçektir (Yargıtay kapalı).
//
// Arşiv kollarının SQL'i burada koşmaz (o testler workers'tadır): `arsivMevzuatAra` ve `arsivKararAra` yerine `Arsiv`in yanıtları konur, D1 okuması yine gerçek `okumaKotasiyla`dan geçer. Test dosyası iki modülü
// `vi.mock` ile `mevzuatKolu` ve `kararKolu`na bağlar.

import { createHash } from "node:crypto";

import { expect } from "vitest";

import type { AracBaglami } from "../../src/araclar/baglam";
import { TopluSorguGirdisi, ZARF_AZAMI_KARAKTER } from "../../src/araclar/toplu-sorgu";
import { tarihceModulu } from "../../src/araclar/tarihce-yukle";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { MevzuatKolu } from "../../src/arsiv/mevzuat-kolu";
import { OkumaKotasiDolu, OKUMA_KOTASI_UYARISI, okumaKotasiyla } from "../../src/arsiv/okuma-kotasi";
import { daireNormal } from "../../src/arsiv/soguk";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import { manifestler } from "../../src/manifestler";
import { sha256Hex } from "../../src/ozet";
import type { Saat } from "../../src/saat";
import type { CagriSonucu, Kunye, MevzuatKunye, Sebep, Sonuc, TopluIs } from "../../src/tipler";
import { DOKUM_AZAMI } from "../../src/toplu/dokum";
import { slug } from "../../src/tr-uri";
import { Zarf, type ArsivKolu } from "../../src/zarf";

// SHA-256 asıl hâliyle iş parçacığı havuzunda koşar, `durul`un turları onu beklemez. Burada özet eşzamanlı alınır.
Object.defineProperty(crypto.subtle, "digest", {
  configurable: true,
  value: async (_: string, v: ArrayBuffer | Uint8Array): Promise<ArrayBuffer> => Uint8Array.from(createHash("sha256").update(v instanceof ArrayBuffer ? new Uint8Array(v) : v).digest()).buffer,
});

export const BAS = Date.UTC(2026, 11, 24, 9, 0, 0);
/** Sıradaki işlere yer açar. `setImmediate`: Windows'ta `setTimeout(0)` 15 ms sürer. */
// Alıntının tazeliğine bakan modül ilk aramada yüklenir; vitest onu o anda derler ve `durul`un turları derlemeyi beklemez. Burada önceden yüklenir.
await tarihceModulu();

export const nefes = (ms = 0) => new Promise<void>((coz) => void (ms === 0 ? setImmediate(coz) : setTimeout(coz, ms)));
/** Sahte işlerin hepsi durulana kadar döner. Ölçü tur sayısıdır, süre değil: gerçek milisaniye beklenseydi yüklü makinede iş yetişmezdi. Tur, en uzun istek zincirinden çoktur. */
export async function durul(tur = 300): Promise<void> {
  for (let i = 0; i < tur; i++) await nefes();
}

/** Zaman yalnız `ilerle` ile geçer; süresi dolan zamanlayıcılar o anda çözülür. */
export class SahteSaat implements Saat {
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
  /** Zamanlayıcılar süre sırasıyla çözülür, her birinden sonra işlere söz verilir. */
  async ilerle(ms: number): Promise<void> {
    const hedef = this.now + ms;
    for (;;) {
      const sirada = this.bekleyenler.filter((b) => b.hedef <= hedef).sort((a, b) => a.hedef - b.hedef)[0];
      if (sirada === undefined) break;
      this.bekleyenler = this.bekleyenler.filter((b) => b !== sirada);
      this.now = Math.max(this.now, sirada.hedef);
      sirada.coz();
      await durul(30);
    }
    this.now = hedef;
    await nefes();
  }
  /** Kurulu zamanlayıcı sayısı: biten çağrı ardında zamanlayıcı bırakmamalıdır. */
  get kurulu(): number {
    return this.bekleyenler.length;
  }
}

type Yanitlayici = (istek: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>;

/** Kendisine gelen her `cagir`ı ve kova başına aynı anda açık çağrı sayısını kaydeder. */
export class SahteBekci {
  giden: { kova: string; istek: CagriIstegi }[] = [];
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
  /** Bedesten'e giden karar aramaları ve okumaları. */
  get karar(): number {
    return this.izler.filter((i) => i === "bedesten/ara" || i === "bedesten/getir").length;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.giden.push({ kova, istek });
      this.acik[kova] = (this.acik[kova] ?? 0) + 1;
      this.enCokAcik[kova] = Math.max(this.enCokAcik[kova] ?? 0, this.acik[kova]!);
      try {
        await nefes();
        return await (this.yanitlar.get(`${istek.kaynak}/${istek.islem}`) ?? (() => arama([])))(istek);
      } finally {
        this.acik[kova]!--;
      }
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });
}

export class SahteKV {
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

export const arama = (ogeler: Sonuc[], toplam = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
export const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
export async function belge(metin: string): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(metin);
  return { tamam: true, veri: { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] } };
}
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

// --- içerik ------------------------------------------------------------------------------------------------------------------

/** `konular`: metin aramasının bu kararı bulduğu sözler. */
export type Karar = { daire: string; esas: string; karar: string; tarih?: string; konular?: string[]; metin?: string };
export const kararKunyesi = (k: Karar): Kunye => {
  const mahkeme = /hukuk|ceza/iu.test(k.daire) ? "Yargıtay" : "Danıştay";
  return {
    tip: "karar",
    kaynak: "bedesten",
    kimlik: `bedesten:${slug(k.daire)}_${k.esas.replace("/", "_")}_${k.karar.replace("/", "_")}`,
    tur: mahkeme === "Yargıtay" ? "YARGITAYKARARI" : "DANISTAYKARAR",
    mahkeme,
    daire: k.daire,
    esas_no: k.esas,
    karar_no: k.karar,
    karar_tarihi: k.tarih ?? `${k.karar.slice(0, 4)}-02-03`,
    resmi_link: `https://bedesten.invalid/ictihat/${slug(k.daire)}-${k.esas}-${k.karar}`,
    tr_uri: `tr://${slug(mahkeme)}/${slug(k.daire)}/${k.esas.replace("/", "-")}/${k.karar.replace("/", "-")}`,
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    ...AYRILMIS,
  };
};

/** `maddeler`: kanunun madde numaraları; metni bunlardan kurulur. */
export type Kanun = { no: string; ad: string; maddeler: string[]; metin?: string | CagriSonucu };
export const kanunKunyesi = (k: Pick<Kanun, "no" | "ad">, o: Partial<MevzuatKunye> = {}): MevzuatKunye => ({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: `bedesten_mevzuat:K${k.no}`,
  mevzuat_no: k.no,
  ad: k.ad,
  tur: "KANUN",
  tertip: "5",
  rg_tarihi: "2011-02-04",
  rg_sayisi: "27836",
  gerekce_id: null,
  resmi_link: `https://bedesten.invalid/mevzuat/${k.no}`,
  tr_uri: `tr://kanun/${k.no}`,
  ...AYRILMIS,
  ...o,
});
export const maddeMetni = (nolar: readonly string[]): string => nolar.map((no) => `MADDE ${no} – Sentetik hüküm ${no}.`).join("\n\n");
/** Arşivin bulduğu kanun; `maddeler` konuyla eşleşenlerdir. */
export const arsivKanunu = (no: string, ad: string, ...maddeler: string[]): MevzuatKunye =>
  kanunKunyesi({ no, ad }, {
    kimlik: `tr://kanun/${no}`,
    kaynak_kolu: "arsiv_tohum",
    alinma_zamani: "2026-12-15T00:00:00+03:00",
    arsiv_skoru: 0.03,
    tamlik: "tam",
    eslesen_maddeler: maddeler.map((m) => ({ madde_no: m, tr_uri: `tr://kanun/${no}/m${m}`, alinti: `Sentetik alıntı ${no}/${m}.`, skor: 0.03 })),
  });
const BOS_KOL: ArsivKolu = { ogeler: [], uyarilar: [], notlar: [], basarisiz: null };

// --- arşiv -------------------------------------------------------------------------------------------------------------------

/** Aylık okuma sayacı; `ortakSayac` ayırma, ekleme ve iadeyi uygular. Öbür sorgular boş döner. */
class SahteSicak {
  kullanilan = 0;
  bozuk = false;
  prepare = (sql: string) => {
    const deyim = {
      sql,
      degerler: [] as unknown[],
      bind: (...d: unknown[]) => ((deyim.degerler = d), deyim),
      all: async () => {
        if (this.bozuk) throw new Error("sahte_d1_hatasi");
        return { results: sql.includes("kota") ? [{ kalem: "d1_okunan_satir", donem_bas: "2026-12-18T00:00:00.000Z", kullanilan: this.kullanilan }] : [] };
      },
      first: async () => null,
      run: async () => {
        this.kullanilan -= deyim.degerler[0] as number;
        return {};
      },
    };
    return deyim;
  };
  batch = async (deyimler: { degerler: unknown[] }[]) => {
    const [miktar, , tavan = Infinity] = deyimler[2]!.degerler as [number, string, number?];
    const sigar = this.kullanilan + miktar <= tavan;
    if (sigar) this.kullanilan += miktar;
    return [{}, {}, { meta: { changes: sigar ? 1 : 0 } }];
  };
}

/** `konular`: ifade → arşivin yanıtı. Her arama `satir` satır okur; payı yetmeyen arama gerçek koldaki gibi uyarıyla düşer. */
export class Arsiv {
  istekler: string[] = [];
  enCokAcik = 0;
  private acik = 0;
  satir = 100_000;
  mevzuat = new Map<string, Partial<MevzuatKolu>>();
  kararlar = new Map<string, Partial<ArsivKolu>>();
  /** Aramadan önce çalışır: gecikme, hata ya da asılı kalma buradan verilir. */
  once: (ifade: string) => Promise<void> = async () => undefined;
  /** Soğuk künyedeki en yeni Yargıtay kararının günü; `null`: okunamıyor. Okunan gün bir saat bellekte kalır (`karsi-tez/aday.ts`): başka gün isteyen test saati ileri alır. */
  sonGun: string | null = "2021-11-02";
  /** Karar numarasının sahibi soğuk künyeden sorulurken; fırlatırsa D1 hatasıdır. */
  sahipSorulunca: () => Promise<void> = async () => undefined;
  private async oku(ab: ArsivBaglami, ifade: string, kol: Partial<ArsivKolu> | undefined): Promise<ArsivKolu> {
    this.istekler.push(ifade);
    this.enCokAcik = Math.max(this.enCokAcik, ++this.acik);
    try {
      await nefes();
      await this.once(ifade);
      await okumaKotasiyla(ab, 450_000, async () => ({ meta: { rows_read: this.satir } }));
      return { ...BOS_KOL, ...kol };
    } catch (h) {
      if (h instanceof OkumaKotasiDolu) return { ...BOS_KOL, uyarilar: [OKUMA_KOTASI_UYARISI] };
      return { ...BOS_KOL, uyarilar: ["arsiv_kolu_hata/beklenmeyen"], basarisiz: "baglanti_kesildi" };
    } finally {
      this.acik--;
    }
  }
  mevzuatKolu = (ab: ArsivBaglami, g: { ifade: string }) => this.oku(ab, g.ifade, this.mevzuat.get(g.ifade));
  kararKolu = (ab: ArsivBaglami, g: { metin?: string; esas_no?: string }) => this.oku(ab, g.metin ?? g.esas_no ?? "", this.kararlar.get(g.metin ?? ""));
}
/** `vi.mock` işlevlerinin baktığı arşiv: her `duzen()` yenisini koyar. */
export const arsivSahtesi = { simdiki: new Arsiv() };

// --- düzen -------------------------------------------------------------------------------------------------------------------

export type Duzen = { ctx: AracBaglami; bekci: SahteBekci; saat: SahteSaat; kv: SahteKV; sicak: SahteSicak; arsiv: Arsiv; arkaPlan: Promise<unknown>[] };
export type Icerik = { kanunlar?: Kanun[]; kararlar?: Karar[]; /** Soğuk künye dizinindeki kararlar: doğrulama arşivden bulur. */ arsivKararlari?: Karar[]; /** Kaynağın bildireceği toplam. */ toplam?: number };

/** Kaynak yalnız verilen kanunları ve kararları taşır. Arşiv açıktır ve boştur. */
export function duzen({ kanunlar = [], kararlar = [], arsivKararlari = [], toplam }: Icerik = {}): Duzen {
  const [bekci, saat, kv, sicak, arsiv] = [new SahteBekci(), new SahteSaat(), new SahteKV(), new SahteSicak(), new Arsiv()];
  arsivSahtesi.simdiki = arsiv;
  const arkaPlan: Promise<unknown>[] = [];
  const kanunu = ({ govde }: CagriIstegi): Kanun => kanunlar.find((k) => (govde as { mevzuat_id: string }).mevzuat_id === `K${k.no}`)!;
  const karari = ({ govde }: CagriIstegi): Karar | undefined => kararlar.find((k) => kararKunyesi(k).kimlik === `bedesten:${Object.values(govde as Record<string, unknown>).find((v) => typeof v === "string")}`);
  bekci
    .yanit("bedesten/mevzuat_ara", ({ govde }) => {
      const { mevzuat_no, ad } = govde as { mevzuat_no?: string; ad?: string };
      const uyan = kanunlar.filter((k) => (mevzuat_no !== undefined && k.no === mevzuat_no) || (ad !== undefined && k.ad.toLocaleLowerCase("tr").includes(ad.toLocaleLowerCase("tr"))));
      return arama(uyan.map((k) => kanunKunyesi(k)));
    })
    .yanit("bedesten/madde_agaci", (istek) => arama(kanunu(istek).maddeler.map((no) => ({ tip: "madde_dugumu", madde_id: `m${no}`, madde_no: no, baslik: `Madde ${no}`, cocuklar: [], ...AYRILMIS }))))
    .yanit("bedesten/mevzuat_metni", async (istek) => {
      const { metin, maddeler } = kanunu(istek);
      return metin === undefined || typeof metin === "string" ? belge(metin ?? maddeMetni(maddeler)) : metin;
    })
    .yanit("bedesten/ara", ({ govde }) => {
      const g = govde as { phrase?: string; esas_yil?: number; esas_sira?: number; karar_yil?: number; karar_sira?: number; turler?: string[] };
      const uyar = (no: string, yil?: number, sira?: number): boolean => yil === undefined || no === `${yil}/${sira}`;
      const uyan = kararlar.filter((k) => g.turler?.includes(kararKunyesi(k).tur) !== false && uyar(k.esas, g.esas_yil, g.esas_sira) && uyar(k.karar, g.karar_yil, g.karar_sira) && (g.phrase === undefined || (k.konular ?? []).some((s) => g.phrase!.includes(s))));
      return arama(uyan.slice(0, 10).map(kararKunyesi), g.phrase === undefined ? uyan.length : (toplam ?? uyan.length));
    })
    .yanit("bedesten/getir", async (istek) => {
      const k = karari(istek);
      return k === undefined ? hata("http_404") : belge(k.metin ?? `Sentetik karar metni. ${(k.konular ?? []).join(" ")} hakkında sentetik gerekçe.`);
    });

  const satirlar = arsivKararlari.map((k, i) => ({
    corpus_id: `yargitay:${9000 + i}`,
    source: kararKunyesi(k).mahkeme === "Yargıtay" ? "yargitay" : "danistay",
    daire: k.daire,
    esas_no: k.esas,
    karar_no: k.karar,
    karar_tarihi: kararKunyesi(k).karar_tarihi,
    metin_uzunlugu: 100,
    maskeli_sayisi: 0,
    paket: "yok",
    ofset: 0,
    uzunluk: 10,
    raw_sha256: "a".repeat(64),
    normal: daireNormal(k.daire),
  }));
  const soguk = {
    prepare: (sql: string) => {
      let bag: unknown[] = [];
      const deyim = {
        bind: (...b: unknown[]) => ((bag = b), deyim),
        all: async () => {
          if (sql.startsWith("SELECT karar_tarihi FROM kunye ")) {
            if (arsiv.sonGun === null) throw new Error("sahte_d1_hatasi");
            return { results: [{ karar_tarihi: arsiv.sonGun }], meta: { rows_read: 1 } };
          }
          const sahip = sql.includes("INDEXED BY kunye_daire_karar");
          if (sahip) await arsiv.sahipSorulunca();
          const results = satirlar.filter((k) => bag.includes(k.normal) && bag.includes(k.source) && bag.includes(k.karar_no) && (sahip || bag.includes(k.esas_no)));
          return { results, meta: { rows_read: results.length } };
        },
        first: async () => null,
      };
      return deyim;
    },
  };
  const ctx = {
    env: { KUNYE_KV: kv, HAM: { head: async () => null, get: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: bekci.ucu,
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: { env: { ARSIV_SICAK: sicak, ARSIV_SOGUK: soguk }, saat: () => new Date(saat.now) },
  } as unknown as AracBaglami;
  return { ctx, bekci, saat, kv, sicak, arsiv, arkaPlan };
}

// --- değişmezler -------------------------------------------------------------------------------------------------------------

type Json = any;
export const boy = (v: unknown): number => JSON.stringify(v).length;
export const isleri = (g: Json): Json[] => [...(g.atiflar ?? []), ...(g.aramalar ?? []), ...(g.belgeler ?? [])];
export const satirlari = (z: Zarf): TopluIs[] => z.sonuclar as TopluIs[];
export const satiri = (z: Zarf, ad: string): TopluIs => satirlari(z).find((s) => s.ad === ad)!;
export const dokumu = (z: Zarf): string => z.dokum!.satirlar.join("\n");

/** Her yanıtta tutması gerekenler. İlk beşi sözleşmenin kurallarıdır (çiğneyen yanıt bütünüyle hata olur). */
export function denetle(z: Zarf, g: Json): void {
  expect(Zarf.safeParse(z).success).toBe(true);
  const { istenen, tam, yarim, yapilamayan, gecersiz } = z.dokum!;
  const girdi = isleri(g);
  // `atif_N` iç addır, yanıtta kullanıcının adı yazar. Kullanıcının kendi `atif_1`i sayılmaz.
  const icAd = (notlar: string[]): string[] => (JSON.stringify(notlar).match(/atif_\d+/gu) ?? []).filter((ad) => !girdi.some((o) => o.ad === ad));
  expect(istenen).toBe(girdi.length);
  expect(tam + yarim + yapilamayan + gecersiz).toBe(istenen);
  if (yarim + yapilamayan > 0) expect(z.uyari).toContain("toplu_eksik");
  expect(satirlari(z).filter((s) => s.kosu === "yarim").length).toBeLessThanOrEqual(yarim);
  for (const s of satirlari(z)) {
    expect(s.kosu === "yarim", s.ad).toBe(s.neden !== null);
    if (s.dogrulama?.var === "bilinmiyor") expect(s.adaylar, s.ad).toBeNull();
    expect(s.gosterilen, s.ad).toBe(s.kayitlar.length);
    if (s.ayni !== null) expect(girdi.findIndex((o) => o.ad === s.ayni), s.ad).toBeLessThan(girdi.findIndex((o) => o.ad === s.ad));
    if (s.ayni !== null) expect(girdi.some((o) => o.ad === s.ayni)).toBe(true);
    expect(icAd(s.notlar), s.ad).toEqual([]);
    if (s.dogrulama !== null) expect(new Set(s.notlar).size, s.ad).toBe(s.notlar.length); // başa alınan not kendi yerinde yinelenmez
  }
  const adlar = satirlari(z).map((s) => s.ad);
  expect(new Set(adlar).size).toBe(adlar.length);
  expect(adlar).toEqual(girdi.map((o) => o.ad).filter((ad) => adlar.includes(ad))); // girdi sırası
  if (z.durum === "sonuc_var") expect(adlar.length).toBe(tam + yarim); // yapılamayan işin satırı yoktur, koşanınki vardır
  expect(icAd(z.sorgu_yorumu.notlar)).toEqual([]);
  // `kalanlar`: yarım ve yapılamayan işlerin hepsi, bir de aday aramaları; olduğu gibi yeniden gönderilebilir.
  if (z.kalanlar !== null) expect(TopluSorguGirdisi.safeParse(z.kalanlar).success, JSON.stringify(z.kalanlar)).toBe(true);
  const kalanlar = z.kalanlar === null ? [] : isleri(z.kalanlar);
  const adaysiz = kalanlar.filter((o) => girdi.some((x) => x.ad === o.ad));
  for (const o of adaysiz) expect(girdi).toContainEqual(o);
  for (const s of satirlari(z).filter((x) => x.kosu === "yarim")) expect(adaysiz.some((o) => o.ad === s.ad), s.ad).toBe(s.neden !== "kayit_gelmedi");
  const adayBekleyen = satirlari(z).filter((s) => s.adaylar !== null && s.adaylar.arama !== "tam").map((s) => s.ad);
  // Kaynağın yanıt verip kayıt vermediği iş yeniden gönderilmez; içeriksiz yanıtta satırı yoktur, sayısını yalnız döküm bilir.
  const bekleyenler = adaysiz.filter((o) => !adayBekleyen.includes(o.ad)).length;
  const kayitGelmeyen = satirlari(z).filter((s) => s.neden === "kayit_gelmedi").length;
  if (z.durum === "sonuc_var") expect(bekleyenler).toBe(yarim + yapilamayan - kayitGelmeyen);
  else expect([bekleyenler >= yapilamayan, bekleyenler <= yarim + yapilamayan]).toEqual([true, true]);
  expect(kalanlar.length - adaysiz.length).toBeLessThanOrEqual(adayBekleyen.length); // bitmiş aday araması yeniden istenmez
  expect(z.toplam).toBeNull();
  expect(z.sorgu).toEqual({ atiflar: (g.atiflar ?? []).map((o: Json) => o.ad), aramalar: (g.aramalar ?? []).map((o: Json) => o.ad), belgeler: (g.belgeler ?? []).map((o: Json) => o.ad) });
  expect(boy(z)).toBeLessThanOrEqual(ZARF_AZAMI_KARAKTER);
  expect(boy(z.dokum)).toBeLessThanOrEqual(DOKUM_AZAMI);
  const gosterilenBelgeler = satirlari(z).flatMap((s) => [s.belge_sirasi, s.adaylar?.belge_sirasi ?? null]).filter((n) => n !== null);
  expect(new Set(gosterilenBelgeler)).toEqual(new Set(z.belgeler.keys())); // sahipsiz metin yok
}
