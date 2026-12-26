// Workers testleri için ortak bekçi ortamı (Task 17): sahte bekçi saati, sahte kaynak çağırıcısı ve bekçi alma.
//
// `bekci.workers.test.ts`'in kurduğu düzenin (bkz. onun başlığı) paylaşılan hali. Kuralların özeti:
// - Ağ yok: bekçilere `kaynakCagir` alanından SAHTE bir kaynak çağırıcısı verilir (üretimde süreç içi `kaynakCagirAyrintili`); sahte çağırıcı isteği kaydeder ve
//   yanıtı `ortam.yanitlayici` belirler (doğrudan `{sonuc, retryAfterSn}`; HTTP/tel biçimi yoktur). Global `fetch` casusu bir güvencedir: çağrılırsa adres
//   `beklenmeyenAdresler`e yazılır ve hata fırlatır (test `ortamiBitir`de bunun boş olduğunu doğrular).
// - Sahte saat yalnız BEKÇİNİN bağlamında kullanılır (`bekciAl`): bekçinin kurduğu `bekle` zamanlayıcıları `atla` ile ilerler. Test bağlamındaki kod
//   (araç, `kanaryaCalistir`) için ayrı, kendiliğinden akmayan `SabitSaat` verilir (Durable Object'in devamını başka bağlamdan çözülen söz sürmez).
// - HER KOVANIN bekçisi KENDİ sahte saatini alır (`ortam.saatler`). Tek ortak saat olsaydı `tamamlat` bir kovanın bekleme hedefine atlarken başka bir
//   kovanın bekçisi `#isle`nin write-ahead penceresinde (yazmaOncesi → put → sync) olabilirdi; saat yazma sırasında sıçrayınca üretim koruması
//   (`bekci_depo_yavas`) devreye girer ve çağrı sahte bir `erisilemedi` olurdu. Saatler birbirinden bağımsız atladığı için bu yarış yoktur.
//   Üretimde de her kovanın kendi bekçisi vardır: bu düzen yalnız test saatini kovaya bölerek üretimle aynı yalıtımı sağlar.
// - `ortamiBitir`: `bekci_depo_yavas`, `bekci_ic_hata` ya da `bekci_depo_hatasi` günlüğü görülürse test düşer (üretim korumaları sessizce geçmez).
// - Sıra: eşzamanlı bekçi çağrılarının SIRASI belirsizdir; testler sıralı/anahtarlı karşılaştırır, sıra varsaymaz.
//   (Aynı kovadaki iki çağrının aralığı ise bekçinin garantisidir ve `zaman` damgalarıyla doğrulanır.)

import { abortAllDurableObjects, listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";

import type { BekciManifestleri, KovaBekcisi, Saat } from "../../src/bekci";
import type { kaynakCagirAyrintili, TrIsciYaniti } from "../../src/kaynak/cagir";
import type { Sebep } from "../../src/tipler";
import testManifestleri from "../manifestler/aktif.json";
import { ornekArama } from "./kunye-ornek";

/** Bütün sahte saatlerin başlangıcı: 2026-12-19 12:00 İstanbul (09:00 UTC). Bu dosyada "şimdi" için tek kaynak. */
export const BASLANGIC = Date.UTC(2026, 11, 19, 9, 0, 0);

export const gercekBekle = (ms: number) => new Promise<void>((coz) => setTimeout(coz, ms));

/** Bekçinin kendi bağlamında kullandığı sahte saat: `bekle` hedef sanal zamana varılana kadar gerçek 1 ms'lik zamanlayıcılarla yoklar. */
export class SahteSaat implements Saat {
  now = BASLANGIC;
  private hedefler = new Set<{ an: number }>();

  simdi(): number {
    return this.now;
  }

  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    const hedef = { an: this.now + ms };
    this.hedefler.add(hedef);
    iptal?.addEventListener("abort", () => this.hedefler.delete(hedef), { once: true }); // iptal edilen hedefe `atla` sıçramasın
    return new Promise((coz) => {
      const yokla = () => {
        if (this.now < hedef.an && iptal?.aborted !== true) return void setTimeout(yokla, 1);
        this.hedefler.delete(hedef);
        coz();
      };
      setTimeout(yokla, 1);
    });
  }

  /** En yakın bekleyen zamanlayıcının hedefine atlar; bekleyen yoksa `false`. */
  atla(): boolean {
    if (this.hedefler.size === 0) return false;
    this.now = Math.max(this.now, Math.min(...[...this.hedefler].map((h) => h.an)));
    return true;
  }
}

/** Test bağlamındaki kod için: kendiliğinden akmaz; `bekle` yalnız iptalle çözülür (araç/federasyon bütçesi zamanlayıcıda kalmaz). */
export class SabitSaat implements Saat {
  constructor(public now: number = BASLANGIC) {}
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      iptal?.addEventListener("abort", () => coz(), { once: true });
    });
  }
}

/**
 * Verilen çağrılar bitene kadar gerçek zamanda kısa aralıklarla bekler; bir bekçi bir zamanlayıcıda uyuyorsa KENDİ sanal saatini ona atlatır.
 * Her kovanın saati bağımsız atlar (bkz. dosya başı): başka bir kovanın saati bu kovanın bekleme hedefine sıçramaz.
 */
export async function tamamlat<T extends readonly Promise<unknown>[]>(ortam: KaynakOrtami, ...sozler: [...T]): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  let bitti = false;
  const hepsi = Promise.all(sozler);
  hepsi.then(
    () => (bitti = true),
    () => (bitti = true),
  );
  for (let tur = 0; !bitti; tur++) {
    if (tur > 5000) throw new Error("tamamlat: çağrılar bitmedi (kilitlenme?)");
    await Promise.race([hepsi.catch(() => undefined), gercekBekle(2)]);
    if (!bitti) for (const saat of ortam.saatler.values()) saat.atla();
  }
  return (await hepsi) as { -readonly [K in keyof T]: Awaited<T[K]> };
}

/** Bütün kovaların sahte saatlerini `ms` ilerletir (devre süresi geçirmek için; bekleyen zamanlayıcı yokken). */
export function ilerle(ortam: KaynakOrtami, ms: number): void {
  for (const saat of ortam.saatler.values()) saat.now += ms;
}

// --- sahte kaynak çağırıcısı -----------------------------------------------------------------------------

export type IstekKaydi = { kaynak: string; islem: string; govde: unknown; zaman: number };
export type Yanitlayici = (istek: IstekKaydi) => TrIsciYaniti | Promise<TrIsciYaniti>;

/** Başarılı kaynak sonucu (`{tamam: true, veri}`). */
export const basari = (veri: unknown): TrIsciYaniti => ({ sonuc: { tamam: true, veri }, retryAfterSn: null });
/**
 * Arama sonucu: `toplam` kayıtlık; dönen öğe sayısı da `toplam` kadardır (en çok 25) ve öğeler `kaynak`ın künye türünde TAM künyelerdir (`kunye-ornek.ts`). Kanarya sağlık ölçütü `toplam`a,
 * dönen öğe sayısına, kayma uyarısına VE adaptörün bildirdiği künye alanlarının doluluğuna bakar (`kanarya-sonucu.ts`): ögesiz ama `toplam`ı dolu bir yanıt gerçek bir adaptör çıktısı
 * değil, ayrıştırma kaymasıdır (ayrıştırma kayması için `KAYMA_ARAMASI`). `kaynak` verilmezse karar künyesi (resmi_gazete/mevzuat_gov için kaynak adı verilmelidir).
 */
export const ARAMA = (toplam = 1, kaynak?: string): TrIsciYaniti => basari(ornekArama(kaynak, toplam));
/** Ayrıştırma kayması: kaynak `toplam` bildirir, adaptör hiçbir öğeyi ayrıştıramaz ve `ayristirma_kaymasi_olasi` yazar (Bedesten `itemType` olayı). */
export const KAYMA_ARAMASI = (toplam = 3470): TrIsciYaniti => basari({ ogeler: [], toplam, uyarilar: ["ayristirma_kaymasi_olasi"] });
/** Kaynak hatası. `ayrinti` yoksa (ya da null ise) anahtar hiç yazılmaz: gerçek çağırıcının (`kaynakCagirAyrintili`) hata yanıtıyla aynı biçim. */
export const hata = (sebep: string, ayrinti: string | null = null, retryAfterSn: number | null = null): TrIsciYaniti => ({
  sonuc: ayrinti === null ? { tamam: false, sebep: sebep as Sebep } : { tamam: false, sebep: sebep as Sebep, ayrinti },
  retryAfterSn,
});

export type KaynakOrtami = {
  /** Kova → o kovanın bekçisine verilen sahte saat (`bekciAl` kurar). Saatler birbirinden bağımsız ilerler. */
  saatler: Map<string, SahteSaat>;
  istekler: IstekKaydi[];
  /** Bekçiden gelen hata günlükleri (`console.error`): `ortamiBitir` bunlardan biri varsa testi düşürür. */
  bekciHatalari: string[];
  beklenmeyenAdresler: string[];
  /** Kova → aynı anda uçuştaki en çok istek (kaynağa giden). */
  enFazlaEszamanli: Map<string, number>;
  yanitlayici: Yanitlayici;
};

const kovaDe = (kaynak: string): string => (testManifestleri.kaynaklar as Record<string, { kova: string }>)[kaynak]?.kova ?? kaynak;

/** `bekciAl`ın bekçilere verdiği sahte kaynak çağırıcısı (her `ortamiKur` çağrısında o ortama bağlanır). */
let cagirici: typeof kaynakCagirAyrintili;

/** Her testte çağrılır (`beforeEach`): bekçi depoları ve bellekleri temizlenir, sahte kaynak çağırıcısı kurulur. */
export async function ortamiKur(): Promise<KaynakOrtami> {
  for (const kimlik of await listDurableObjectIds(env.BEKCI)) {
    await runInDurableObject(env.BEKCI.get(kimlik), (_bekci: KovaBekcisi, durum) => durum.storage.deleteAll());
  }
  await abortAllDurableObjects();
  const ortam: KaynakOrtami = {
    saatler: new Map(),
    istekler: [],
    bekciHatalari: [],
    beklenmeyenAdresler: [],
    enFazlaEszamanli: new Map(),
    yanitlayici: (istek) => ARAMA(1, istek.kaynak),
  };
  const uctaki = new Map<string, number>();
  // Bekçinin sabit hata satırları (`{olay:"bekci_…", kova}`) sessizce geçmez: üretim korumaları (örn. `bekci_depo_yavas`) test düzeninden tetiklenmişse
  // test düşer. Bekçi test ile aynı izolede koşar; casus çağrıyı yine de asıl `console.error`'a iletir.
  const gercekHata = console.error.bind(console);
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    for (const a of args) if (typeof a === "string" && BEKCI_HATA_SATIRI.test(a)) ortam.bekciHatalari.push(a);
    gercekHata(...args);
  });
  // Hermetik güvence: kaynak çağrıları sahte çağırıcıdan geçer (aşağıda); bir `fetch` çıkarsa bu bir sızıntıdır ve test düşer.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    ortam.beklenmeyenAdresler.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
  cagirici = async (_env, kaynak, islem, govde) => {
    const kova = kovaDe(kaynak);
    // Zaman damgası, isteği gönderen kovanın KENDİ sahte saatindendir (kova saati henüz kurulmadıysa başlangıç anı).
    const kayit: IstekKaydi = { kaynak, islem, govde, zaman: ortam.saatler.get(kova)?.simdi() ?? BASLANGIC };
    ortam.istekler.push(kayit);
    const n = (uctaki.get(kova) ?? 0) + 1;
    uctaki.set(kova, n);
    ortam.enFazlaEszamanli.set(kova, Math.max(ortam.enFazlaEszamanli.get(kova) ?? 0, n));
    try {
      await gercekBekle(3); // bekçi sıralamasa iki istek burada çakışırdı
      return await ortam.yanitlayici(kayit);
    } finally {
      uctaki.set(kova, (uctaki.get(kova) ?? 1) - 1);
    }
  };
  return ortam;
}

const BEKCI_HATA_SATIRI = /"olay":"bekci_(depo_yavas|ic_hata|katman_yuklenemedi|depo_hatasi)"/;

/** `afterEach`: casuslar kaldırılır; beklenmeyen ağ çağrısı ya da bekçi hata günlüğü varsa test düşer. */
export function ortamiBitir(ortam: KaynakOrtami): void {
  vi.restoreAllMocks();
  if (ortam.beklenmeyenAdresler.length > 0) throw new Error(`beklenmeyen ağ çağrısı: ${ortam.beklenmeyenAdresler.join(", ")}`);
  if (ortam.bekciHatalari.length > 0) throw new Error(`bekçi hata günlüğü: ${ortam.bekciHatalari.join(" ")}`);
}

/**
 * `kova` için bekçi kök bağlamasından alınır (üretimdeki gibi `idFromName(kova)`); kovanın KENDİ sahte saati (ilk çağrıda kurulur, sonra aynısı) ve test
 * manifestleri koyulur.
 */
export async function bekciAl(ortam: KaynakOrtami, kova: string, manifestler: BekciManifestleri = testManifestleri): Promise<DurableObjectStub<KovaBekcisi>> {
  let saat = ortam.saatler.get(kova);
  if (saat === undefined) {
    saat = new SahteSaat();
    ortam.saatler.set(kova, saat);
  }
  const bu = saat;
  const stub = env.BEKCI.get(env.BEKCI.idFromName(kova));
  await runInDurableObject(stub, (bekci: KovaBekcisi) => {
    bekci.saat = bu;
    bekci.manifestler = manifestler;
    // Üretimdeki çağırıcı süreç içi `kaynakCagirAyrintili`'dir; bekçi davranışı bu ortamda sahte çağırıcı üzerinden sınanır.
    bekci.kaynakCagir = cagirici;
  });
  return stub;
}

/** Manifestlerdeki bütün kovaların bekçileri hazırlanır (kanarya ve federasyon çağrıları kovaya göre dağılır). */
export async function butunBekcileriHazirla(ortam: KaynakOrtami, manifestler: BekciManifestleri = testManifestleri): Promise<void> {
  for (const kova of new Set(Object.values(manifestler.kaynaklar).map((m) => m.kova))) await bekciAl(ortam, kova, manifestler);
}
