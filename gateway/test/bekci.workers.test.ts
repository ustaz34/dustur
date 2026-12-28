// Kova bekçisi testleri (Task 12) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// - Ağ yok: bekçiye `kaynakCagir` alanından SAHTE bir kaynak çağırıcısı verilir (üretimde süreç içi `kaynakCagirAyrintili`); sahte çağırıcı
//   isteği kaydeder ve yanıtı test belirler (`yanitlayici`: doğrudan `{sonuc, retryAfterSn}`; HTTP/tel biçimi yoktur). Bunun yanında global `fetch`
//   casusu bir bekçi güvencesidir: hiçbir test gerçek bir adrese çıkamaz (çağrılırsa hata fırlatır ve `afterEach` testi düşürür). Ana Worker,
//   Durable Object'ler ve testler aynı izolede koştuğundan casus bekçinin `fetch` çağrılarını da yakalar (iskelet.workers.test.ts ile aynı desen).
// - Sahte saat: bekçi `saat` alanından (simdi/bekle) zamana bakar. Testler `runInDurableObject` ile oraya `SahteSaat`
//   koyar; böylece 50 çağrılık K5 testi gerçek dakikalar sürmez. `vi.useFakeTimers` kullanılmaz: Durable Object'in depo
//   G/Ç'si gerçek zamanda ilerler ve sahte zamanlayıcılarla karıştırılması kırılgandır. Sahte saat kendiliğinden akmaz;
//   yalnız bekçinin kurduğu `bekle` zamanlayıcılarına atlayarak ya da `ilerle` ile ilerler.
//   Bağlam kuralı: Workers'ta bir Durable Object'in devamını başka bir bağlamdan (test) çözülen söz sürmez ("Cannot perform
//   I/O on behalf of a different Durable Object"). Bu yüzden sahte `bekle` ve tutulan kaynak yanıtı (`askiya`) bekçinin kendi
//   bağlamında gerçek 1 ms'lik zamanlayıcıyla bir bayrağı/sanal zamanı yoklar; test yalnız bayrağı koyar ya da `now`'ı ilerletir.
// - Test yalıtımı: depo ve bellek her testte temizlenir (`beforeEach`); bekçi çıkarma (`bekciYenidenOlustur`) bellek atılıp
//   depodan yüklemeyi sınar.
// - Manifestler: `test/manifestler/aktif.json` (hepsi `aktif`, hızlar gerçek manifestlerle aynı); bekçiye aynı yoldan verilir.
// - Gerçek çağırıcı + sahte adaptör: dosya sonundaki "süreç içi çağırıcı" bloğu (zaman aşımı/istisna/retry-after/şema dışı sonuç bekçiden geçer).

import { abortAllDurableObjects, listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KISA_BEKLEME_MS, KISA_BEKLENDI } from "../src/bekci-reddi";
import { BEKLEME_AZAMI_MS, cagriAnahtari, KovaBekcisi, KUYRUK_AZAMI, YENIDEN_BASLAMA_PAYI_MS, type BekciManifestleri, type Saat } from "../src/bekci";
import type { Env } from "../src/env";
import { KANARYA_BOZUK_NEDENLERI } from "../src/kanarya-sonucu";
import { kaynakCagirAyrintili, type TrIsciYaniti } from "../src/kaynak/cagir";
import { AdaptorHatasi } from "../src/kaynak/hata";
import { adaptorBul, adaptorSil, kaydet } from "../src/kaynak/kayit";
import { KAYNAK_ARIZASI } from "../src/kaynak/sabitler";
import { manifestler as paketliManifestler } from "../src/manifestler";
import { GERCEK_SAAT } from "../src/saat";
import { istanbulZamani, ZAMAN_KALIBI, type CagriSonucu, type Sebep } from "../src/tipler";
import testManifestleri from "./manifestler/aktif.json";
import { ornekArama, ornekOge } from "./yardimci/kunye-ornek";

// --- sahte saat --------------------------------------------------------------------------

const gercekBekle = (ms: number) => new Promise<void>((coz) => setTimeout(coz, ms));

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0);
  /** Bekleyen `bekle` çağrılarının hedef zamanları. */
  private hedefler = new Set<{ an: number }>();

  simdi(): number {
    return this.now;
  }

  /**
   * Hedef sanal zamana varılana kadar bekçinin kendi bağlamında gerçek 1 ms'lik zamanlayıcılarla yoklar; söz bekçinin
   * bağlamında çözülür (bkz. `askiya`). Test yalnız `now`'ı ilerletir.
   */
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

  get bekleyenSayisi(): number {
    return this.hedefler.size;
  }

  /** En yakın bekleyen zamanlayıcının hedefi; bekleyen yoksa `null`. */
  enYakin(): number | null {
    return this.hedefler.size === 0 ? null : Math.min(...[...this.hedefler].map((h) => h.an));
  }

  /** En yakın bekleyen zamanlayıcının hedefine atlar; bekleyen yoksa `false`. */
  atla(): boolean {
    const hedef = this.enYakin();
    if (hedef === null) return false;
    this.now = Math.max(this.now, hedef);
    return true;
  }

  /** Sanal zamanı `ms` ilerletir (bekleyen zamanlayıcı yokken: devre süresi geçirmek için). */
  async ilerle(ms: number): Promise<void> {
    this.now += ms;
    await gercekBekle(3);
  }
}

/** Verilen çağrılar bitene kadar gerçek zamanda kısa aralıklarla bekler; bekçi bir zamanlayıcıda uyuyorsa sanal saati ona atlatır. */
async function tamamlat<T extends readonly Promise<unknown>[]>(saat: SahteSaat, ...sozler: [...T]): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  let bitti = false;
  const hepsi = Promise.all(sozler);
  hepsi.then(
    () => (bitti = true),
    () => (bitti = true),
  );
  for (let tur = 0; !bitti; tur++) {
    if (tur > 5000) throw new Error("tamamlat: çağrılar bitmedi (kilitlenme?)");
    await Promise.race([hepsi.catch(() => undefined), gercekBekle(2)]);
    if (!bitti) saat.atla();
  }
  return (await hepsi) as { -readonly [K in keyof T]: Awaited<T[K]> };
}

async function kosulBekle(kosul: () => boolean, ad: string): Promise<void> {
  for (let tur = 0; tur < 1000; tur++) {
    if (kosul()) return;
    await gercekBekle(2);
  }
  throw new Error(`koşul gerçekleşmedi: ${ad}`);
}

// --- sahte kaynak çağırıcısı -------------------------------------------------------------

type IstekKaydi = { kaynak: string; islem: string; govde: unknown; zaman: number };

let saatim: SahteSaat;
let istekler: IstekKaydi[];
let beklenmeyenAdresler: string[];
let yanitlayici: (istek: IstekKaydi) => TrIsciYaniti | Promise<TrIsciYaniti>;

const BILINMEYEN_ISLEM_SONUCU: CagriSonucu = { tamam: false, sebep: "ayristirma", ayrinti: "bilinmeyen_islem" };
const basari = (veri: unknown): TrIsciYaniti => ({ sonuc: { tamam: true, veri }, retryAfterSn: null });
const ARAMA = (toplam = 1, kaynak?: string): TrIsciYaniti => basari(ornekArama(kaynak, toplam));
/** Ayrıştırma kayması: kaynak `toplam` bildirir, adaptör hiçbir öğeyi ayrıştıramaz ve `ayristirma_kaymasi_olasi` yazar (Bedesten `itemType` olayı). */
const KAYMA_ARAMASI = (toplam = 3470): TrIsciYaniti => basari({ ogeler: [], toplam, uyarilar: ["ayristirma_kaymasi_olasi"] });
/** `ayrinti` yoksa (ya da null ise) anahtar hiç yazılmaz: gerçek çağırıcının (`kaynakCagirAyrintili`) hata yanıtıyla aynı biçim. */
const hata = (sebep: string, ayrinti: string | null = null, retryAfterSn: number | null = null): TrIsciYaniti => ({
  sonuc: ayrinti === null ? { tamam: false, sebep: sebep as Sebep } : { tamam: false, sebep: sebep as Sebep, ayrinti },
  retryAfterSn,
});

/** Bekçiye `kaynakCagir` alanından verilen sahte çağırıcı: isteği kaydeder (sahte saatin zamanıyla), yanıtı `yanitlayici` belirler. */
const sahteCagirici: typeof kaynakCagirAyrintili = async (_env, kaynak, islem, govde) => {
  const kayit: IstekKaydi = { kaynak, islem, govde, zaman: saatim.simdi() };
  istekler.push(kayit);
  return yanitlayici(kayit);
};

beforeEach(async () => {
  // Önceki testlerin bekçi depoları (devre, kanarya) silinir, sonra bellekteki örnekler atılır; her test temiz bekçiyle başlar.
  for (const kimlik of await listDurableObjectIds(env.BEKCI)) {
    await runInDurableObject(env.BEKCI.get(kimlik), (_bekci: KovaBekcisi, durum) => durum.storage.deleteAll());
  }
  await abortAllDurableObjects();
  saatim = new SahteSaat();
  istekler = [];
  beklenmeyenAdresler = [];
  yanitlayici = (i) => ARAMA(1, i.kaynak);
  // Hermetik güvence: kaynak çağrıları sahte çağırıcıdan geçer; bir `fetch` çıkarsa bu bir sızıntıdır.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    beklenmeyenAdresler.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  expect(beklenmeyenAdresler).toEqual([]);
});

// --- bekçi yardımcıları ------------------------------------------------------------------

type Stub = DurableObjectStub<KovaBekcisi>;

/** `kova` için bekçi kök bağlamasından alınır (üretimdeki gibi `idFromName(kova)`); sahte saat ve test manifestleri koyulur. */
async function bekciAl(kova: string, manifestler: BekciManifestleri = testManifestleri): Promise<Stub> {
  const stub = env.BEKCI.get(env.BEKCI.idFromName(kova));
  await runInDurableObject(stub, (bekci: KovaBekcisi) => {
    bekci.saat = saatim;
    bekci.manifestler = manifestler;
    // Bekçinin kuyruk/hız/devre/tek uçuş davranışı sahte çağırıcı üzerinden sınanır; üretimdeki çağırıcı süreç içi `kaynakCagirAyrintili`'dir.
    bekci.kaynakCagir = sahteCagirici;
  });
  return stub;
}

/**
 * Bekçinin bellekteki örneği atılır (depo korunur) ve yeniden oluşturulur; yeni örneğe aynı sahte saat ve manifestler verilir.
 * (`evictDurableObject` bu ortamda dönmüyor; `abortAllDurableObjects` da yalnız bellekteki durumu sıfırlar, depoya dokunmaz.)
 */
async function bekciYenidenOlustur(kova: string, manifestler?: BekciManifestleri): Promise<Stub> {
  await abortAllDurableObjects();
  return bekciAl(kova, manifestler);
}

let sayac = 0;
/** Her çağrı kendi anahtarını alır; aynı anahtar istenirse `anahtar` verilir. */
function istek(kaynak: string, islem: string, ek: { govde?: unknown; anahtar?: string } = {}) {
  const n = ++sayac;
  return { kaynak, islem, govde: ek.govde ?? { n }, anahtar: ek.anahtar ?? `anahtar-${n}-${kaynak}-${islem}` };
}

function manifestDegistir(degistir: (m: typeof testManifestleri) => void): BekciManifestleri {
  const kopya = structuredClone(testManifestleri);
  degistir(kopya);
  return kopya;
}

/**
 * Kaynak yanıtını test kontrolünde tutar: `birak` çağrılana kadar yanıt gelmez. `bekle` bekçinin bağlamında (sahte çağırıcıda) çalışır
 * ve kendi zamanlayıcısıyla yoklar; yanıt da orada üretilir. Workers'ta bir Durable Object'in devamını başka bir bağlamdan
 * (test) çözülen bir söz sürmez ("Cannot perform I/O on behalf of a different Durable Object"), bu yüzden test yalnız bir
 * bayrak koyar.
 */
function askiya(): { bekle: () => Promise<TrIsciYaniti>; birak: (uret: () => TrIsciYaniti) => void } {
  let uret: (() => TrIsciYaniti) | null = null;
  return {
    bekle: async () => {
      while (uret === null) await gercekBekle(1);
      return uret();
    },
    birak: (u) => {
      uret = u;
    },
  };
}

// ========================================================================================
// Az önce yanıt vermeyen kaynak (27 Aralık 2026)
// ========================================================================================

describe("az önce yanıt vermeyen kaynak", () => {
  const KISA: CagriSonucu = { tamam: false, sebep: "zaman_asimi", ayrinti: KISA_BEKLENDI };
  const yedekli = (islem = "ara") => ({ ...istek("bedesten", islem), arsiv_yedekli: true });
  /** Bir isteği düşürür, sonra gelen isteğin yanıtını askıda bırakır. */
  async function dusur(yanit = hata("zaman_asimi")) {
    const stub = await bekciAl("bedesten");
    yanitlayici = () => yanit;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    const askida = askiya();
    yanitlayici = () => askida.bekle();
    return { stub, askida };
  }

  test("kisa_sure isteyen çağrı çağırıcıya iletilir", async () => {
    const gorulen: unknown[] = [];
    const stub = await bekciAl("bedesten");
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      bekci.kaynakCagir = async (...girdi) => {
        gorulen.push(girdi[4]);
        return ARAMA();
      };
    });
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    await tamamlat(saatim, stub.cagir({ ...istek("bedesten", "ara"), kisa_sure: true }));
    expect(gorulen).toEqual([{ kisaSure: false }, { kisaSure: true }]);
  });

  test("arsiv_yedegi_olan_istek_kisa_beklenir_istek_yine_gider", async () => {
    for (const yanit of [hata("zaman_asimi"), hata("http_503", KAYNAK_ARIZASI)]) {
      const { stub, askida } = await dusur(yanit);
      await saatim.ilerle(10_000); // gönderim aralığı geçti: istek hemen gider
      const once = istekler.length;
      let sonuc: CagriSonucu | null = null;
      void stub.cagir(yedekli()).then((s) => (sonuc = s));
      await kosulBekle(() => istekler.length === once + 1, "istek siteye gitti"); // istek sayısı ne artar ne azalır
      await saatim.ilerle(KISA_BEKLEME_MS - 1);
      expect(sonuc).toBeNull();
      await saatim.ilerle(1);
      await kosulBekle(() => sonuc !== null, "kısa bekleyiş doldu");
      expect(sonuc).toEqual(KISA);
      expect((await stub.durum()).devre).toBe("kapali");
      // Bırakılan isteğin yanıtı gelince kaynak yeniden sağlamdır: sonraki istek tam beklenir.
      askida.birak(() => ARAMA(1));
      await gercekBekle(20);
      yanitlayici = () => ((saatim.now += KISA_BEKLEME_MS + 1), ARAMA(2));
      expect((await tamamlat(saatim, stub.cagir(yedekli())))[0]).toEqual(ARAMA(2).sonuc);
    }
  });

  test("yedegi_olmayan_istek_baska_islem_ve_bir_dakika_sonrasi_tam_beklenir", async () => {
    const gec = () => ((saatim.now += KISA_BEKLEME_MS + 1), ARAMA(2));
    for (const [ad, cagri, gecen] of [["yedeksiz", () => istek("bedesten", "ara"), 0], ["başka işlem", () => yedekli("mevzuat_ara"), 0], ["bir dakika sonra", yedekli, 60_000]] as const) {
      const { stub } = await dusur();
      await saatim.ilerle(gecen);
      yanitlayici = gec;
      expect((await tamamlat(saatim, stub.cagir(cagri())))[0], ad).toEqual(ARAMA(2).sonuc);
    }
  });

  // Toplu çağrı, kaynağın öbür servisi yanıt vermediyse bunu istekle söyler: bekçide işaret yokken de kısa beklenir, sağlam servisin yanıtı kesilmez.
  test("kisa_bekle_isareti_yalniz_arsiv_yedegi_olan_istekte_gecer", async () => {
    const stub = await bekciAl("bedesten");
    yanitlayici = async () => (await saatim.bekle(KISA_BEKLEME_MS - 1), ARAMA(1));
    expect((await tamamlat(saatim, stub.cagir({ ...yedekli(), kisa_bekle: true })))[0]).toEqual(ARAMA(1).sonuc);
    yanitlayici = async () => (await saatim.bekle(KISA_BEKLEME_MS + 1), ARAMA(2));
    expect((await tamamlat(saatim, stub.cagir({ ...yedekli(), kisa_bekle: true })))[0]).toEqual(KISA);
    expect((await tamamlat(saatim, stub.cagir({ ...istek("bedesten", "ara"), kisa_bekle: true })))[0]).toEqual(ARAMA(2).sonuc);
  });

  // Süre kaynağındır: sırada ve jeton beklerken geçen zaman sayılmaz, siteye gitmemiş istek yanıtsız sayılmaz.
  test("duzelen_kaynagin_sirasindaki_istekler_kisa_kesilmez", async () => {
    const { stub } = await dusur();
    await saatim.ilerle(20_000);
    yanitlayici = async () => (await saatim.bekle(2_000), ARAMA(2));
    const sonuclar = await tamamlat(saatim, ...[1, 2, 3, 4].map(() => stub.cagir(yedekli())));
    expect(sonuclar).toEqual(sonuclar.map(() => ARAMA(2).sonuc));
  });

  test("jeton_bekleyen_istek_kisa_kesilmez", async () => {
    const stub = await bekciAl("bedesten");
    for (let i = 0; i < 5; i++) await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    yanitlayici = () => hata("zaman_asimi");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara"))); // kova boş
    yanitlayici = async () => (await saatim.bekle(1_000), ARAMA(2));
    const bas = saatim.now;
    expect((await tamamlat(saatim, stub.cagir(yedekli())))[0]).toEqual(ARAMA(2).sonuc);
    expect(saatim.now - bas).toBeGreaterThan(KISA_BEKLEME_MS);
  });

  // Uçuştaki istek kısa kesildiyse asılıdır, siteye tek istek gidebildiğinden arkasındakiler onu beklerdi. Süreler saniyedir; saat yarım saniyelik adımlarla ilerler.
  describe("asılı istek", () => {
    const MEVZUAT = "mevzuat_ara";
    const ASILI = async () => (await saatim.bekle(20_000), hata("zaman_asimi"));
    /** Saat, bekçi bir zamanlayıcıda uyurken ilerler (süresi dolan zamanlayıcı ve başlayan gönderim beklenir): yoksa ölçülen süre makinenin hızına göre uzardı. Bekleyen iş yoksa adım büyür. */
    async function yurut(bitti: () => boolean): Promise<void> {
      for (let i = 0; i < 400 && !bitti(); i++) {
        for (let tur = 0; tur < 10 && (tur === 0 || (saatim.enYakin() ?? 0) <= saatim.now); tur++) await gercekBekle(5);
        if (!bitti()) saatim.now += saatim.bekleyenSayisi === 0 ? 10_000 : 500;
      }
      await gercekBekle(5);
    }
    /** İsteğin sonucu ve kaç saniyede geldiği. */
    const olc = (soz: Promise<CagriSonucu>): { sn?: number; sonuc?: CagriSonucu } => {
      const [bas, kayit] = [saatim.now, {} as { sn?: number; sonuc?: CagriSonucu }];
      void soz.then((sonuc) => Object.assign(kayit, { sonuc, sn: (saatim.now - bas) / 1000 }), () => undefined); // sınama biterken bekleyen çağrı bekçiyle birlikte düşer
      return kayit;
    };
    const bekle = async (...kayitlar: { sn?: number }[]): Promise<void> => yurut(() => kayitlar.every((k) => k.sn !== undefined));
    const gecir = async (sn: number): Promise<void> => {
      const an = saatim.now + sn * 1000;
      await yurut(() => saatim.now >= an);
    };
    /** Aynı kişi: her çağrı öncekinin sonucunu bekler. */
    async function artArda(stub: Stub, kac: number) {
      const kayitlar: ReturnType<typeof olc>[] = [];
      for (let i = 0; i < kac; i++) {
        kayitlar.push(olc(stub.cagir(yedekli(MEVZUAT))));
        await bekle(kayitlar[i]!);
      }
      return kayitlar;
    }

    // Kuyrukta kesilen 3. ve 5. çağrı siteye gitmez; 4. ve 6. çağrı öndeki uçuşun bitmesini de bekler.
    test("ayni_kisinin_art_arda_cagrilari_en_cok_on_iki_bucuk_saniyede_birakilir", async () => {
      const stub = await bekciAl("bedesten");
      yanitlayici = ASILI;
      const [ilk, ...oburleri] = await artArda(stub, 6);
      expect(ilk!.sn).toBeGreaterThanOrEqual(20);
      const sureler = oburleri.map((k) => k.sn!);
      expect(oburleri.map((k) => k.sonuc)).toEqual(oburleri.map(() => KISA));
      expect(Math.max(...sureler), sureler.join(", ")).toBeLessThanOrEqual(12.5);
      await gecir(40);
      expect(istekler).toHaveLength(4);
      const aralar = istekler.slice(1).map((i, n) => i.zaman - istekler[n]!.zaman);
      expect(Math.min(...aralar)).toBeGreaterThanOrEqual(3_500);
      expect((await stub.durum()).devre).toBe("kapali");
    });

    // Mevzuat servisi asılı, karar servisi sağlam: jeton istemeyen mevzuat işi kararın önüne geçer, kimsenin beklemediği iş onu bekletmemelidir.
    test("birakilan_cagrilardan_sonra_gelen_karar_yalniz_ucustaki_istegi_bekler", async () => {
      const stub = await bekciAl("bedesten");
      yanitlayici = ({ islem }) => (islem === MEVZUAT ? ASILI() : ARAMA(7));
      await artArda(stub, 6);
      const ucustaki = istekler.at(-1)!;
      const karar = olc(stub.cagir(istek("bedesten", "getir")));
      await bekle(karar);
      expect(karar.sonuc).toEqual(ARAMA(7).sonuc);
      expect([ucustaki.islem, istekler.at(-1)!.islem]).toEqual([MEVZUAT, "getir"]);
      expect(istekler.at(-1)!.zaman - ucustaki.zaman).toBeLessThanOrEqual(20_000 + 3_500);
    });

    // İş kaynak yanıtı beklenirken çıkar: pompa boşalan kuyrukla da sürer, aynı anahtar yeni iş açar.
    test("kesilen_ve_beklenmeyen_is_siteye_gitmez", async () => {
      const stub = await bekciAl("bedesten");
      yanitlayici = ASILI;
      await artArda(stub, 1);
      const onde = olc(stub.cagir(yedekli(MEVZUAT)));
      const ayni = yedekli(MEVZUAT);
      const arkada = [olc(stub.cagir(ayni)), olc(stub.cagir(ayni))];
      await bekle(onde, ...arkada);
      expect(arkada.map((k) => k.sonuc)).toEqual([KISA, KISA]);
      await gecir(40);
      expect(istekler).toHaveLength(2);
      yanitlayici = () => ARAMA(3);
      const yeniden = olc(stub.cagir(ayni));
      await bekle(yeniden);
      expect(yeniden.sonuc).toEqual(ARAMA(3).sonuc);
      expect(istekler).toHaveLength(3);
    });

    test.each([["yedekli önce", false], ["yedeksiz önce", true]])("ayni_isi_yedeksiz_biri_de_bekliyorsa_is_gider: %s", async (_, yedeksizOnce) => {
      const stub = await bekciAl("bedesten");
      yanitlayici = () => (istekler.length < 3 ? ASILI() : ARAMA(9));
      await artArda(stub, 1);
      const onde = olc(stub.cagir(yedekli(MEVZUAT)));
      const ortak = istek("bedesten", MEVZUAT);
      const cagir = (arsiv_yedekli: boolean) => olc(stub.cagir({ ...ortak, arsiv_yedekli }));
      const [ilk, ikinci] = [cagir(!yedeksizOnce), cagir(yedeksizOnce)];
      const [yedeklisi, yedeksizi] = yedeksizOnce ? [ikinci, ilk] : [ilk, ikinci];
      await bekle(onde, yedeklisi);
      expect([yedeklisi.sonuc, yedeksizi.sonuc]).toEqual([KISA, undefined]);
      await bekle(yedeksizi);
      expect(yedeksizi.sonuc).toEqual(ARAMA(9).sonuc);
      expect(istekler).toHaveLength(3);
    });

    test.each([["her biri öncekini bekler", 0], ["üç saniyede bir", 3]])("asili_kaynakta_on_bes_cagri_kuyrugu_doldurmaz: %s", async (_, aralik) => {
      const stub = await bekciAl("bedesten");
      yanitlayici = ASILI;
      const kayitlar = aralik === 0 ? await artArda(stub, 15) : [];
      while (kayitlar.length < 15) {
        kayitlar.push(olc(stub.cagir(yedekli(MEVZUAT))));
        await gecir(aralik);
      }
      await bekle(...kayitlar);
      expect(kayitlar.slice(1).map((k) => k.sonuc)).toEqual(kayitlar.slice(1).map(() => KISA));
    });

    test("bir_dususten_sonra_birlikte_gelen_dort_istek_sekiz_saniyede_birakilir", async () => {
      const stub = await bekciAl("bedesten");
      yanitlayici = ASILI;
      await bekle(olc(stub.cagir(yedekli(MEVZUAT))));
      const dort = [1, 2, 3, 4].map(() => olc(stub.cagir(yedekli(MEVZUAT))));
      const yedeksiz = olc(stub.cagir(istek("bedesten", MEVZUAT)));
      const baska = olc(stub.cagir(yedekli("mevzuat_metni")));
      await bekle(...dort);
      expect(dort.map((k) => k.sonuc)).toEqual([KISA, KISA, KISA, KISA]);
      for (const { sn } of dort) expect(sn).toBeLessThanOrEqual(9);
      expect([yedeksiz.sn, baska.sn]).toEqual([undefined, undefined]); // yedeği olmayan ve başka işlem beklemeyi sürdürür
    });

    test("kaynak_yanit_verince_kuyruktakiler_olagan_surer", async () => {
      const { stub, askida } = await dusur();
      await saatim.ilerle(10_000);
      const once = istekler.length;
      const ilk = olc(stub.cagir(yedekli(MEVZUAT)));
      await kosulBekle(() => istekler.length === once + 1, "ilki siteye gitti");
      askida.birak(() => hata("zaman_asimi")); // mevzuat aramasının ilk düşüşü: işaret kondu
      await bekle(ilk);
      const [yanit, sonraki] = [askiya(), askiya()];
      let kez = 0;
      yanitlayici = () => (kez++ === 0 ? yanit : sonraki).bekle();
      const onde = olc(stub.cagir(yedekli(MEVZUAT)));
      await bekle(onde); // kısa kesildi: uçuştaki istek asılı
      expect(onde.sonuc).toEqual(KISA);
      const arkada = olc(stub.cagir(yedekli(MEVZUAT)));
      await saatim.ilerle(5_000);
      yanit.birak(() => ARAMA(1)); // kaynak düzeldi
      await kosulBekle(() => kez === 2, "arkadaki siteye gitti");
      await saatim.ilerle(KISA_BEKLEME_MS + 2_000); // gelişinden 15 sn, gidişinden 10 sn sonra
      expect(arkada.sonuc).toBeUndefined();
      sonraki.birak(() => ARAMA(2));
      await kosulBekle(() => arkada.sonuc !== undefined, "arkadaki yanıtını aldı");
      expect(arkada.sonuc).toEqual(ARAMA(2).sonuc);
    });

    // Jetonlu işlem: arkadaki kapının jetonunu da bekliyor olabilir, onun süresi yalnız siteye gidince başlar.
    test("jeton_isteyen_kuyruk_isi_birakilmaz", async () => {
      const { stub } = await dusur();
      yanitlayici = ASILI;
      const [onde, arkada] = [olc(stub.cagir(yedekli())), olc(stub.cagir(yedekli()))];
      await bekle(onde);
      await saatim.ilerle(5_000);
      expect([onde.sonuc, arkada.sonuc]).toEqual([KISA, undefined]);
    });
  });

  // Toplu çağrının `kisa_bekle`si yalnız kendisi içindir: aynı isteğe katılan tekil çağrı sonuna dek bekler, arkadaki de asılı sayılmaz.
  test("kisa_bekle_ayni_istege_katilani_dusurmez", async () => {
    const stub = await bekciAl("bedesten");
    yanitlayici = async () => (await saatim.bekle(10_000), ARAMA(1));
    const anahtar = "ortak-anahtar";
    const ortak = { ...istek("bedesten", "mevzuat_ara", { anahtar }), arsiv_yedekli: true };
    const sonuclar = await tamamlat(saatim, stub.cagir({ ...ortak, kisa_bekle: true }), stub.cagir(ortak), stub.cagir({ ...ortak, kisa_bekle: true }), stub.cagir(yedekli("mevzuat_ara")));
    expect(sonuclar).toEqual([KISA, ARAMA(1).sonuc, KISA, ARAMA(1).sonuc]);
  });
});

// ========================================================================================
// Bağlantı ve tek uçuş
// ========================================================================================

describe("bağlantı", () => {
  test("test_tr_isci_cevrimdisi_sonucu_devreyi_acmaz_ve_sonraki_cagri_yine_gider", async () => {
    // `tr_isci_cevrimdisi` eski işçi hattının sebebidir: yeni çağrılarda üretilmez ama tel sözleşmesinde kalır; bekçi onu hâlâ "kaynağı engellemez" sayar.
    yanitlayici = () => hata("tr_isci_cevrimdisi", "ag");
    const stub = await bekciAl("bedesten");
    const sonuc = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonuc[0]).toEqual({ tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "ag" });

    // Kaynağa ulaşılamaması kaynağı engellemez: devre açılmaz, sonraki çağrı yine çağırıcıya gider.
    expect((await stub.durum()).devre).toBe("kapali");
    const ikinci = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(ikinci[0]).toEqual({ tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "ag" });
    expect(istekler).toHaveLength(2);
  });

  test("test_ayni_anahtar_esanli_iki_cagri_tek_istek", async () => {
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("bedesten");
    const c = istek("bedesten", "ara");
    const a = stub.cagir(c);
    const b = stub.cagir({ ...c }); // aynı anahtar
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    await stub.durum(); // sıralı RPC: ikinci çağrı da bekçiye ulaşmıştır
    bekleyen.birak(() => ARAMA(4));
    const [sa, sb] = await tamamlat(saatim, a, b);

    expect(istekler).toHaveLength(1);
    expect(sa).toEqual(ARAMA(4).sonuc);
    expect(sb).toEqual(sa);

    // Tek uçuş önbellek değildir: bittikten sonra aynı anahtar yeniden istek atar.
    await tamamlat(saatim, stub.cagir({ ...c }));
    expect(istekler).toHaveLength(2);
  });

  test("test_farkli_anahtarlar_birlesmez_siraya_girer", async () => {
    const stub = await bekciAl("bedesten");
    const [a, b] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")), stub.cagir(istek("bedesten", "ara")));
    expect(a.tamam && b.tamam).toBe(true);
    expect(istekler).toHaveLength(2);
  });

  test("test_tek_ucus_hatayi_da_paylasir", async () => {
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("bedesten");
    const c = istek("bedesten", "ara");
    const a = stub.cagir(c);
    const b = stub.cagir({ ...c });
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    await stub.durum();
    bekleyen.birak(() => hata("indeks_yok", "x"));
    const [sa, sb] = await tamamlat(saatim, a, b);
    expect(sa).toEqual({ tamam: false, sebep: "indeks_yok", ayrinti: "x" });
    expect(sb).toEqual(sa);
    expect(istekler).toHaveLength(1);
  });
});

// ========================================================================================
// İşlem ve kova doğrulaması
// ========================================================================================

describe("doğrulama", () => {
  const AYRISTIRMA: CagriSonucu = { tamam: false, sebep: "ayristirma", ayrinti: "bilinmeyen_islem" };

  test.each([
    ["bilinmeyen_islem", "bedesten", "yok_boyle_islem"],
    ["bilinmeyen_kaynak", "yok_kaynak", "ara"],
    ["baska_kaynagin_islemi", "bedesten", "fihrist"],
    ["prototip_anahtari", "constructor", "ara"],
    ["prototip_anahtari_2", "__proto__", "ara"],
    ["buyuk_harf", "bedesten", "ARA"],
  ])("test_%s_ayristirma_fetch_yok", async (_ad, kaynak, islem) => {
    const stub = await bekciAl("bedesten");
    expect(await stub.cagir(istek(kaynak, islem))).toEqual(AYRISTIRMA);
    expect(istekler).toHaveLength(0);
  });

  test("test_kova_uyusmazligi_ayristirma_fetch_yok", async () => {
    // Çağıran yanlış bekçiyi seçti: Yargıtay kovasına Bedesten işlemi.
    const stub = await bekciAl("yargitay");
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual(AYRISTIRMA);
    expect(istekler).toHaveLength(0);
  });

  test("test_kanarya_her_kaynakta_gecerli_islemdir", async () => {
    const stub = await bekciAl("yargitay");
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("yargitay", "kanarya", { govde: {} })));
    expect(sonuc.tamam).toBe(true);
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`)).toEqual(["yargitay/kanarya"]);
  });

  test("test_kanarya_istegine_arayanin_govdesi_gitmez", async () => {
    // Kanarya gövdesini çağırıcı kendi manifestinden alır; bekçi arayanın gövdesini taşımaz.
    const stub = await bekciAl("yargitay");
    await tamamlat(saatim, stub.cagir(istek("yargitay", "kanarya", { govde: { sizinti: "x".repeat(100) } })));
    expect(istekler[0]!.govde).toEqual({});
  });

  test("test_varsayilan_manifestler_paketli_manifestlerdir", async () => {
    const stub = env.BEKCI.get(env.BEKCI.idFromName("bedesten"));
    const ayni = await runInDurableObject(stub, (bekci: KovaBekcisi) => bekci.manifestler === paketliManifestler);
    expect(ayni).toBe(true);
  });

  test("test_varsayilan_cagirici_surec_icidir", async () => {
    // Üretimde bekçi kaynaklara kapı içinden gider. Çağırıcı, yükleyici ve manifest verilmez: kanarya, kaynak katmanını yükletip gerçek adaptörle kaynağın adresine ulaşır.
    const adresler: string[] = [];
    vi.mocked(globalThis.fetch).mockImplementation(async (girdi) => {
      adresler.push(new URL(girdi instanceof Request ? girdi.url : String(girdi)).host);
      return new Response("bakım", { status: 503 });
    });
    const stub = env.BEKCI.get(env.BEKCI.idFromName("bedesten"));
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      (bekci as unknown as { env: Env }).env = { ...env, UA_ILETISIM: "https://ornek.test" };
    });
    expect(await stub.cagir(istek("bedesten", "kanarya", { govde: {} }))).toMatchObject({ tamam: false, ayrinti: "HTTP 503" });
    expect(adresler).toEqual(["bedesten.adalet.gov.tr"]);
    expect((await stub.durum()).son_kanarya.bedesten).toMatchObject({ durum: "erisilemedi" });
  });
});

// ========================================================================================
// Kaynak katmanı ilk gönderimde yüklenir
// ========================================================================================

describe("kaynak katmanının yüklenmesi", () => {
  const YUKLENEMEDI: CagriSonucu = { tamam: false, sebep: "ayristirma", ayrinti: "bekci_katman_yuklenemedi" };

  /** Bekçinin yükleyicisini sayan bir yükleyiciyle değiştirir; `once` gerçek yüklemeden önce, bekçinin bağlamında koşar. */
  async function sayanYukleyici(stub: Stub, once: (sira: number) => Promise<void> = async () => undefined): Promise<{ sayi: number }> {
    const yukleme = { sayi: 0 };
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      const asil = bekci.kaynakKatmaniYukle;
      bekci.kaynakKatmaniYukle = async () => {
        await once(++yukleme.sayi);
        return asil();
      };
    });
    return yukleme;
  }

  test("test_yukleme_surerken_gelen_cagrilar_ayni_yuklemeyi_bekler", async () => {
    const stub = await bekciAl("bedesten");
    let birak = false;
    const yukleme = await sayanYukleyici(stub, async () => {
      while (!birak) await gercekBekle(1);
    });
    const ilk = istek("bedesten", "ara");
    const cagrilar = [stub.cagir(ilk), stub.cagir({ ...ilk }), stub.cagir(istek("bedesten", "ara")), stub.cagir(istek("bedesten", "kanarya", { govde: {} }))];
    await kosulBekle(() => yukleme.sayi === 1, "yükleme başladı");
    expect(await stub.durum()).toEqual({ devre: "kapali", son_kanarya: {} }); // yükleme sürerken bekçi yanıt verir; dört çağrı da ulaşmıştır
    expect(istekler).toEqual([]);

    birak = true;
    const sonuclar = await tamamlat(saatim, ...cagrilar);
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(yukleme.sayi).toBe(1);
    // Aynı anahtarlı ikisi tek istektir; öbürleri sırayla ve kovanın aralığıyla gider.
    expect(istekler).toHaveLength(3);
    for (let i = 1; i < istekler.length; i++) expect(istekler[i]!.zaman - istekler[i - 1]!.zaman).toBeGreaterThanOrEqual(3_500);

    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(yukleme.sayi).toBe(1); // yüklenen katman saklanır
  });

  test("test_yukleme_hatasi_cagirana_doner_ve_sonraki_cagri_yeniden_dener", async () => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    const yukleme = await sayanYukleyici(stub, async (sira) => {
      await gercekBekle(5); // ikinci çağrı yükleme sürerken gelsin
      if (sira === 1) throw new Error("kasıtlı-yükleme-hatası");
    });
    const sonuclar = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")), stub.cagir(istek("bedesten", "ara")));
    // Biri hatayı alır, sırada bekleyen kendi yüklemesini yapar ve gider.
    expect(sonuclar.filter((s) => !s.tamam)).toEqual([YUKLENEMEDI]);
    expect(yukleme.sayi).toBe(2);
    expect(istekler).toHaveLength(1);
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_katman_yuklenemedi", kova: "bedesten" })]); // öbür iç hatalardan ayrı, sabit satır; iletisi yazılmaz
    expect((await stub.durum()).devre).toBe("kapali");
  });

  test("test_yuklenemeyen_katman_jeton_harcamaz_ve_gonderim_damgasi_yazmaz", async () => {
    hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    await sayanYukleyici(stub, () => Promise.reject(new Error("kasıtlı")));
    for (const islem of ["ara", "kanarya"]) expect(await stub.cagir(istek("bedesten", islem, { govde: {} }))).toEqual(YUKLENEMEDI);
    expect(istekler).toEqual([]);
    expect(await depodanOku(stub, "son_gonderim")).toBeUndefined();
    expect(await depodanOku(stub, "jeton")).toBeUndefined();
    expect((await stub.durum()).son_kanarya).toEqual({});
  });

  test.each<[string, number, number | undefined, boolean]>([
    ["45 sn: gider", BEKLEME_AZAMI_MS, undefined, true],
    ["45 sn'yi aşan: gitmez", BEKLEME_AZAMI_MS + 1, undefined, false],
    ["isteğin kendi sınırı: gider", 25_000, 25_000, true],
    ["isteğin kendi sınırını aşan: gitmez", 25_001, 25_000, false],
  ])("test_baslama_siniri_yuklemenin_suresini_de_kapsar: %s", async (_ad, yuklemeMs, sinir, gider) => {
    const stub = await bekciAl("bedesten");
    await sayanYukleyici(stub, async () => void (saatim.now += yuklemeMs));
    const sonuc = await stub.cagir({ ...istek("bedesten", "ara"), ...(sinir === undefined ? {} : { baslama_siniri_ms: sinir }) });
    if (gider) expect(sonuc.tamam).toBe(true);
    else expect(sonuc).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" });
    expect(istekler).toHaveLength(gider ? 1 : 0);
    expect((await depodanOku(stub, "son_gonderim")) !== undefined).toBe(gider); // gitmeyen iş jeton da harcamaz
    expect((await depodanOku(stub, "jeton")) !== undefined).toBe(gider);
  });

  test("test_kaynaga_gitmeyen_cagri_katmani_yuklemez", async () => {
    yanitlayici = () => hata("hiz_siniri", "http_429");
    let stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara"))); // devre açıldı
    stub = await bekciYenidenOlustur("bedesten"); // katmanı yüklememiş yeni örnek, devre depodan
    const yukleme = await sayanYukleyici(stub);
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(await stub.cagir(istek("bedesten", "yok_boyle_islem"))).toEqual(BILINMEYEN_ISLEM_SONUCU);
    expect((await stub.durum()).devre).toBe("acik");
    expect(yukleme.sayi).toBe(0);
  });
});

// ========================================================================================
// Devre
// ========================================================================================

describe("devre", () => {
  test("test_hiz_siniri_sonrasi_devre_acik_istek_gitmez_ve_acan_sebep_doner", async () => {
    yanitlayici = () => hata("hiz_siniri", "http_429");
    const stub = await bekciAl("bedesten");
    const [ilk] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(ilk).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "http_429" });
    expect(istekler).toHaveLength(1);

    // Devre açık: farklı anahtarlar, farklı işlemler, kanarya; hiçbiri kaynağa gitmez, açan sebep döner.
    for (const c of [istek("bedesten", "ara"), istek("bedesten", "getir"), istek("bedesten", "kanarya", { govde: {} })]) {
      expect(await stub.cagir(c)).toEqual({ tamam: false, sebep: "hiz_siniri" });
    }
    expect(istekler).toHaveLength(1);
    expect(saatim.bekleyenSayisi).toBe(0); // anında döner, hız aralığı beklenmez

    const durum = await stub.durum();
    expect(durum.devre).toBe("acik");
    expect(durum.acan_sebep).toBe("hiz_siniri");
    expect(durum.acik_kadar).toBe(istanbulZamani(saatim.now + 120_000));

    // 120 sn sonra devre kapanır ve istek yine gider.
    await saatim.ilerle(119_000);
    expect((await stub.durum()).devre).toBe("acik");
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(istekler).toHaveLength(1);
    await saatim.ilerle(1_000);
    expect((await stub.durum()).devre).toBe("kapali");
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    const [sonra] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonra.tamam).toBe(true);
    expect(istekler).toHaveLength(2);
  });

  test.each(["hiz_siniri", "insan_dogrulamasi", "http_403", "http_418", "http_428"])("test_%s_devreyi_120sn_acar", async (sebep) => {
    yanitlayici = () => hata(sebep);
    const stub = await bekciAl("yargitay");
    await tamamlat(saatim, stub.cagir(istek("yargitay", "ara")));
    expect(await stub.cagir(istek("yargitay", "ara"))).toEqual({ tamam: false, sebep });
    expect(istekler).toHaveLength(1);
    expect((await stub.durum()).acan_sebep).toBe(sebep);
    await saatim.ilerle(120_000);
    expect((await stub.durum()).devre).toBe("kapali");
  });

  test.each([
    ["tr_isci_cevrimdisi", () => hata("tr_isci_cevrimdisi", "http_502")],
    ["ayristirma", () => hata("ayristirma", "gecersiz_govde")],
    ["ayristirma_kaymasi", () => hata("ayristirma_kaymasi")],
    ["zaman_asimi", () => hata("zaman_asimi")],
    ["tls", () => hata("tls")],
    ["indeks_yok", () => hata("indeks_yok")],
    ["pdf_donusturulemedi", () => hata("pdf_donusturulemedi")],
    ["kaynak_aktif_degil", () => hata("kaynak_aktif_degil")],
    ["izin_bekliyor", () => hata("izin_bekliyor")],
    ["http_500", () => hata("http_500")],
    ["http_404", () => hata("http_404")],
    ["isci_semasi_bozuk", () => hata("ayristirma", "isci_semasi")],
  ])("test_%s_devreyi_acmaz", async (_ad, uret) => {
    yanitlayici = uret;
    const stub = await bekciAl("aym");
    await tamamlat(saatim, stub.cagir(istek("aym", "ara")));
    await tamamlat(saatim, stub.cagir(istek("aym", "ara")));
    expect(istekler).toHaveLength(2); // ikinci çağrı da kaynağa gitti
    expect((await stub.durum()).devre).toBe("kapali");
  });

  test("test_kuyruk_dolu_yerel_sonucu_devreyi_acmaz", async () => {
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("aym");
    const hepsi = Array.from({ length: KUYRUK_AZAMI + 2 }, () => stub.cagir(istek("aym", "ara")));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    const dolu = await hepsi[KUYRUK_AZAMI + 1]!;
    expect(dolu).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" });
    expect((await stub.durum()).devre).toBe("kapali");
    bekleyen.birak(() => ARAMA());
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    await tamamlat(saatim, ...hepsi);
  });

  test("test_baglanti_kesildi_devreyi_30dk_acar", async () => {
    yanitlayici = () => hata("baglanti_kesildi", "sifirlama");
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 1_800_000));

    await saatim.ilerle(1_799_000);
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "baglanti_kesildi" });
    expect(istekler).toHaveLength(1);

    await saatim.ilerle(1_000);
    expect((await stub.durum()).devre).toBe("kapali");
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(istekler).toHaveLength(2);
  });

  test("test_kimlik_adi_yoksa_tek_satirlik_sabit_tanilayici_gunluk_yazilir (R3 M-6)", async () => {
    // `ctx.id.name` çalışma zamanında doldurulmazsa (adlı kimlikle alınmamış bekçi) bütün çağrılar sessizce `bilinmeyen_islem` olurdu: sabit, metinsiz tek satır yazılır.
    const hatalar = hataGunlugunuTopla();
    const stub = env.BEKCI.get(env.BEKCI.newUniqueId()); // adsız kimlik: `ctx.id.name === undefined`
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      bekci.saat = saatim;
      bekci.manifestler = testManifestleri;
      bekci.kaynakCagir = sahteCagirici;
    });
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual(BILINMEYEN_ISLEM_SONUCU);
    expect(istekler).toHaveLength(0);
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_kimlik_adi_yok" })]);
  });

  test("test_kimlik_adi_varken_ve_gecerli_cagrida_tanilayici_gunluk_yazilmaz", async () => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(await stub.cagir(istek("yok_kaynak", "ara"))).toEqual(BILINMEYEN_ISLEM_SONUCU);
    expect(hatalar).toEqual([]);
  });

  test("test_devre_suresi_manifestin_devre_kesici_sn_degerinden_kisa_olamaz", async () => {
    const manifestler = manifestDegistir((m) => {
      m.kaynaklar.bedesten.devre_kesici_sn = 300; // 120'den uzun
      m.kaynaklar.yargitay.devre_kesici_sn = 3600; // 30 dk'dan uzun
    });
    yanitlayici = () => hata("hiz_siniri");
    const bedesten = await bekciAl("bedesten", manifestler);
    await tamamlat(saatim, bedesten.cagir(istek("bedesten", "ara")));
    expect((await bedesten.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 300_000));

    yanitlayici = () => hata("baglanti_kesildi");
    const yargitay = await bekciAl("yargitay", manifestler);
    await tamamlat(saatim, yargitay.cagir(istek("yargitay", "ara")));
    expect((await yargitay.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 3_600_000));
  });

  test("test_retry_after_daha_uzunsa_o_sure_kullanilir_ve_bir_gunde_sinirlanir", async () => {
    // R3 M-2: tavan istemcideki RETRY_AFTER_AZAMI_SN (86 400 sn) ile aynıdır; eskiden bekçi 3600'de kırpar, kaynak 6 saat isterse devre 1 saatte kapanıp yeniden istek çıkardı.
    const stub = await bekciAl("bedesten");
    yanitlayici = () => hata("hiz_siniri", null, 600);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 600_000));
    await saatim.ilerle(600_000);

    yanitlayici = () => hata("hiz_siniri", null, 30); // taban 120 sn kalır
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 120_000));
    await saatim.ilerle(120_000);

    yanitlayici = () => hata("hiz_siniri", null, 6 * 3600); // 6 saat isteyen kaynak: devre 6 saat (eskiden 1 saate kırpılırdı)
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 6 * 3_600_000));
    await saatim.ilerle(6 * 3_600_000);

    yanitlayici = () => hata("hiz_siniri", null, 999_999); // bir günü aşan istek 86 400 sn'de kırpılır
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + 86_400_000));
  });

  test("test_son_engel_zamani_kaydedilir", async () => {
    const stub = await bekciAl("bedesten");
    expect(await stub.durum()).toEqual({ devre: "kapali", son_kanarya: {} }); // henüz engel yok

    yanitlayici = () => hata("http_418");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    const acilis = istanbulZamani(saatim.now);
    const durum = await stub.durum();
    expect(durum.son_engel_zamani).toBe(acilis);
    expect(durum.son_engel_zamani).toMatch(ZAMAN_KALIBI);
    expect(durum.acan_sebep).toBe("http_418");

    // Devre kapandıktan sonra da kayıt kalır (T14: "son 120 sn'de engel varsa 0 sonuç sonuc_yok sayılmaz").
    await saatim.ilerle(121_000);
    const kapali = await stub.durum();
    expect(kapali.devre).toBe("kapali");
    expect(kapali.acik_kadar).toBeUndefined();
    expect(kapali.son_engel_zamani).toBe(acilis);

    // Yeni engel kaydı güncellenir.
    yanitlayici = () => hata("insan_dogrulamasi");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect((await stub.durum()).son_engel_zamani).toBe(istanbulZamani(saatim.now));
    expect((await stub.durum()).acan_sebep).toBe("insan_dogrulamasi");
  });

  test("test_devre_ve_son_engel_bekci_yeniden_olusunca_depodan_gelir", async () => {
    yanitlayici = () => hata("hiz_siniri");
    let stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    const once = await stub.durum();
    expect(once.devre).toBe("acik");

    stub = await bekciYenidenOlustur("bedesten");
    expect(await stub.durum()).toEqual(once);
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(istekler).toHaveLength(1);
  });

  test("test_kuyruktaki_istekler_devre_acilinca_gonderilmeden_cozulur", async () => {
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("bedesten");
    const ilk = stub.cagir(istek("bedesten", "ara"));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    const kuyruktakiler = [stub.cagir(istek("bedesten", "ara")), stub.cagir(istek("bedesten", "getir")), stub.cagir(istek("bedesten", "ara"))];
    await stub.durum();

    bekleyen.birak(() => hata("insan_dogrulamasi"));
    const sonuclar = await Promise.all([ilk, ...kuyruktakiler]); // sanal saat ilerletilmez: bekleme yok
    expect(sonuclar[0]).toEqual({ tamam: false, sebep: "insan_dogrulamasi" });
    for (const s of sonuclar.slice(1)) expect(s).toEqual({ tamam: false, sebep: "insan_dogrulamasi" });
    expect(istekler).toHaveLength(1);
    expect(saatim.bekleyenSayisi).toBe(0);
  });
});

// ========================================================================================
// Devre açılış günlüğü
// ========================================================================================

describe("devre açılış günlüğü", () => {
  // Canlı gözlem: kaynak 7. ardışık istekte 429 verdi, devre 120 sn açıldı; `Retry-After` verip vermediği günlükten anlaşılamıyordu.
  /** Bütün konsol çıktısı (satır satır). */
  function gunlukTut(): string[] {
    const yazilan: string[] = [];
    for (const yontem of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
    }
    return yazilan;
  }
  const acilislar = (yazilan: readonly string[]) => yazilan.map((s) => JSON.parse(s) as Record<string, unknown>).filter((s) => s.olay === "devre_acildi");
  /** Çağırıcının engel yanıtı: `retryAfterSn` tabana yükseltilmiş süre, `ham` kaynağın gerçekten verdiği süre. */
  const engel = (sebep: string, retryAfterSn: number | null, ham: number | null = null): TrIsciYaniti => ({
    ...hata(sebep, "HTTP 429", retryAfterSn),
    ...(ham === null ? {} : { kaynakRetryAfterSn: ham }),
  });

  test.each<[string, number, number | null, number]>([
    ["kaynak süre vermedi", 120, null, 120],
    ["kaynak tabandan kısa süre istedi", 120, 30, 120],
    ["kaynak sıfır dedi", 120, 0, 120],
    ["kaynak tabandan uzun süre istedi", 600, 600, 600],
    ["kaynak bir günden uzun süre istedi", 86_400, 604_800, 86_400],
  ])("devre açılınca tek satır yazılır: %s", async (_ad, bildirilen, ham, sure) => {
    const yazilan = gunlukTut();
    yanitlayici = () => engel("hiz_siniri", bildirilen, ham);
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara", { govde: { phrase: "gizli-sorgu-metni" }, anahtar: "gizli-cagri-anahtari" })));

    expect(yazilan).toHaveLength(2); // gönderim + açılış
    expect(JSON.parse(yazilan[1]!)).toStrictEqual({
      zaman: istanbulZamani(saatim.now),
      kova: "bedesten",
      kaynak: "bedesten",
      islem: "ara",
      olay: "devre_acildi",
      sebep: "hiz_siniri",
      sure_sn: sure,
      kaynak_retry_after_sn: ham,
    });
    expect((await stub.durum()).acik_kadar).toBe(istanbulZamani(saatim.now + sure * 1000)); // yazılan süre, uygulanan süredir
    expect(yazilan.join("\n")).not.toMatch(/gizli|HTTP 429/); // sorgu, çağrı anahtarı ve hata ayrıntısı yazılmaz
  });

  test.each([
    ["hiz_siniri", 120],
    ["insan_dogrulamasi", 120],
    ["http_403", 120],
    ["http_418", 120],
    ["http_428", 120],
    ["baglanti_kesildi", 1800],
  ])("devreyi açan her sebep yazılır: %s", async (sebep, sure) => {
    const yazilan = gunlukTut();
    yanitlayici = () => engel(sebep, null);
    const stub = await bekciAl("yargitay");
    await tamamlat(saatim, stub.cagir(istek("yargitay", "ara")));
    expect(acilislar(yazilan)).toEqual([expect.objectContaining({ kova: "yargitay", kaynak: "yargitay", sebep, sure_sn: sure, kaynak_retry_after_sn: null })]);
  });

  test.each(["http_503", "http_500", "zaman_asimi", "tls", "ayristirma", "tr_isci_cevrimdisi"])("devreyi açmayan sebep yazılmaz (kaynak süre bildirse de): %s", async (sebep) => {
    const yazilan = gunlukTut();
    yanitlayici = () => engel(sebep, 30, 30);
    const stub = await bekciAl("yargitay");
    await tamamlat(saatim, stub.cagir(istek("yargitay", "ara")));
    expect((await stub.durum()).devre).toBe("kapali");
    expect(acilislar(yazilan)).toEqual([]);
  });

  test("bekleyen, katılan ve devre açıkken gelen çağrılar satır çoğaltmaz; devre yeniden açılınca yeni satır", async () => {
    const yazilan = gunlukTut();
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("bedesten");
    const ilk = istek("bedesten", "ara");
    const cagrilar = [stub.cagir(ilk), stub.cagir({ ...ilk })]; // ikincisi aynı uçuşa katılır
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    for (let i = 0; i < 3; i++) cagrilar.push(stub.cagir(istek("bedesten", "getir")));
    await stub.durum();
    bekleyen.birak(() => engel("hiz_siniri", 120, 30));
    for (const s of await Promise.all(cagrilar)) expect(s).toMatchObject({ tamam: false, sebep: "hiz_siniri" });
    for (let i = 0; i < 3; i++) expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(istekler).toHaveLength(1);
    expect(acilislar(yazilan)).toHaveLength(1);

    await saatim.ilerle(120_000);
    yanitlayici = () => engel("http_403", 120);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(acilislar(yazilan).map((s) => [s.sebep, s.kaynak_retry_after_sn])).toEqual([
      ["hiz_siniri", 30],
      ["http_403", null],
    ]);
  });

  test("ham süre çağırana dönmez: sonuç biçimi normal çağrıda da kanaryada da değişmez", async () => {
    const yazilan = gunlukTut();
    yanitlayici = () => engel("hiz_siniri", 120, 30);
    const bedesten = await bekciAl("bedesten");
    const [normal] = await tamamlat(saatim, bedesten.cagir(istek("bedesten", "ara")));
    expect(normal).toStrictEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    const yargitay = await bekciAl("yargitay");
    const [kanarya] = await tamamlat(saatim, yargitay.cagir(istek("yargitay", "kanarya", { govde: {} })));
    expect(kanarya).toStrictEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429", retryAfterSn: 120 }); // N-3: yeniden deneme kararı tabanlı süreyle
    expect(acilislar(yazilan).map((s) => [s.kova, s.islem, s.kaynak_retry_after_sn])).toEqual([
      ["bedesten", "ara", 30],
      ["yargitay", "kanarya", 30],
    ]);
    expect(await bedesten.durum()).not.toHaveProperty("kaynak_retry_after_sn");
  });

  test("satır yazılamazsa sonuç, devre ve kalıcılık etkilenmez", async () => {
    vi.spyOn(console, "log").mockImplementation((satir: unknown) => {
      if (String(satir).includes('"devre_acildi"')) throw new Error("günlük yazılamıyor");
    });
    yanitlayici = () => engel("hiz_siniri", 300, 300);
    let stub = await bekciAl("bedesten");
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonuc).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    const durum = await stub.durum();
    expect(durum).toMatchObject({ devre: "acik", acik_kadar: istanbulZamani(saatim.now + 300_000) });
    stub = await bekciYenidenOlustur("bedesten");
    expect(await stub.durum()).toEqual(durum);
  });
});

// ========================================================================================
// Kuyruk ve kova
// ========================================================================================

describe("kuyruk ve kova", () => {
  test("test_kuyruk_10u_asinca_kuyruk_dolu", async () => {
    expect(KUYRUK_AZAMI).toBe(10);
    const bekleyen = askiya();
    let ilkMi = true;
    yanitlayici = () => {
      if (!ilkMi) return ARAMA();
      ilkMi = false;
      return bekleyen.bekle();
    };
    const stub = await bekciAl("bedesten");
    const ucustaki = stub.cagir(istek("bedesten", "mevzuat_ara")); // jeton istemeyen işlem: yalnız kuyruk sınırı sınanır
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    const bekleyenler = Array.from({ length: 10 }, () => stub.cagir(istek("bedesten", "mevzuat_ara"))); // 10 bekleyen: sınır
    await stub.durum(); // hepsi bekçiye ulaştı

    // 11. bekleyen hemen kuyruk_dolu alır (ilk istek hâlâ uçuşta, sanal saat durmuş).
    const dolu = await stub.cagir(istek("bedesten", "mevzuat_ara"));
    expect(dolu).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" });
    expect(istekler).toHaveLength(1);

    bekleyen.birak(() => ARAMA());
    const sonuclar = await tamamlat(saatim, ucustaki, ...bekleyenler);
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(istekler).toHaveLength(11);
  });

  test("test_kuyrukta_beklenen_anahtara_katilmak_kuyruk_yeri_istemez", async () => {
    const bekleyen = askiya();
    let ilkMi = true;
    yanitlayici = () => {
      if (!ilkMi) return ARAMA(9);
      ilkMi = false;
      return bekleyen.bekle();
    };
    const stub = await bekciAl("bedesten");
    const ucustaki = stub.cagir(istek("bedesten", "mevzuat_ara"));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    const kuyruk = Array.from({ length: 10 }, () => istek("bedesten", "mevzuat_ara"));
    const bekleyenler = kuyruk.map((c) => stub.cagir(c));
    await stub.durum();

    // Kuyruk dolu; ama kuyruktaki bir isteğin aynısı kuyruk_dolu almaz, onun sonucunu paylaşır.
    const katilan = stub.cagir({ ...kuyruk[9]! });
    bekleyen.birak(() => ARAMA(1));
    const sonuclar = await tamamlat(saatim, ucustaki, ...bekleyenler, katilan);
    expect(sonuclar.at(-1)).toEqual(sonuclar.at(-2));
    expect(sonuclar.at(-1)).toEqual(ARAMA(9).sonuc);
    expect(istekler).toHaveLength(11);
  });

  test("test_kuyruk_sirasi_gelis_sirasidir", async () => {
    const stub = await bekciAl("yargitay");
    const gelenler = Array.from({ length: 5 }, (_, i) => istek("yargitay", "ara", { govde: { sira: i } }));
    await tamamlat(saatim, ...gelenler.map((c) => stub.cagir(c)));
    expect(istekler.map((i) => (i.govde as { sira: number }).sira)).toEqual([0, 1, 2, 3, 4]);
  });

  test("test_rg_ve_mevzuat_gov_ayni_bekci", async () => {
    // Manifestler aynı kovayı söyler (hem paketli hem test manifestlerinde) ve aynı bekçi kimliğine çıkar.
    for (const m of [paketliManifestler, testManifestleri]) {
      expect(m.kaynaklar.resmi_gazete.kova).toBe("cumhurbaskanligi");
      expect(m.kaynaklar.mevzuat_gov.kova).toBe(m.kaynaklar.resmi_gazete.kova);
    }
    expect(env.BEKCI.idFromName(testManifestleri.kaynaklar.resmi_gazete.kova).equals(env.BEKCI.idFromName(testManifestleri.kaynaklar.mevzuat_gov.kova))).toBe(true);

    // Ortak hız: ikisi aynı bekçiden geçer, gönderimleri arası kova hızından (3 sn) az olamaz.
    const stub = await bekciAl(testManifestleri.kaynaklar.resmi_gazete.kova);
    const aralik = (testManifestleri.kaynaklar.resmi_gazete.hiz.saniye / testManifestleri.kaynaklar.resmi_gazete.hiz.istek) * 1000;
    const [rg, mevzuat] = await tamamlat(
      saatim,
      stub.cagir(istek("resmi_gazete", "fihrist", { govde: { gun: "2026-12-18" } })),
      stub.cagir(istek("mevzuat_gov", "ara", { govde: { ifade: "borçlar", tur: 1 } })),
    );
    expect(rg.tamam && mevzuat.tamam).toBe(true);
    expect(istekler.map((i) => i.kaynak)).toEqual(["resmi_gazete", "mevzuat_gov"]);
    expect(istekler[1]!.zaman - istekler[0]!.zaman).toBeGreaterThanOrEqual(aralik);

    // Bedesten bekçisi bu kaynakları kabul etmez (kova uyuşmazlığı).
    const bedesten = await bekciAl("bedesten");
    expect(await bedesten.cagir(istek("resmi_gazete", "fihrist"))).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bilinmeyen_islem" });
    expect(istekler).toHaveLength(2);
  });

  test("test_kovalar_birbirinden_bagimsiz_hiz_ve_devre", async () => {
    yanitlayici = (i) => (i.kaynak === "yargitay" ? hata("hiz_siniri") : ARAMA());
    const yargitay = await bekciAl("yargitay");
    const aym = await bekciAl("aym");
    await tamamlat(saatim, yargitay.cagir(istek("yargitay", "ara")));
    expect((await yargitay.durum()).devre).toBe("acik");
    expect((await aym.durum()).devre).toBe("kapali");
    const [sonuc] = await tamamlat(saatim, aym.cagir(istek("aym", "ara")));
    expect(sonuc.tamam).toBe(true);
  });

  test.each([
    ["bedesten", "bedesten", "ara"],
    ["yargitay", "yargitay", "ara"],
    ["aym", "aym", "ara"],
    ["cumhurbaskanligi", "mevzuat_gov", "ara"],
  ])("test_%s_kovasi_manifest_hizina_gore_aralik_birakir", async (kova, kaynak, islem) => {
    const m = testManifestleri.kaynaklar[kaynak as keyof typeof testManifestleri.kaynaklar];
    const beklenenMs = (m.hiz.saniye / m.hiz.istek) * 1000;
    // Gerçek manifestle de aynı hız (test manifestleri gerçeğin kopyasıdır).
    expect(paketliManifestler.kaynaklar[kaynak as keyof typeof paketliManifestler.kaynaklar].hiz).toEqual(m.hiz);
    const stub = await bekciAl(kova);
    await tamamlat(saatim, ...Array.from({ length: 3 }, () => stub.cagir(istek(kaynak, islem))));
    const aralar = istekler.slice(1).map((e, i) => e.zaman - istekler[i]!.zaman);
    expect(aralar).toEqual([beklenenMs, beklenenMs]); // tam hız: ne hızlı ne gereksiz yavaş
  });

  test("test_elli_esanli_cagri_manifest_hizini_asmaz", async () => {
    // Bedesten hızı manifestten okunur (3,5 sn). 50 eşzamanlı çağrıdan uçuştaki + 10 bekleyen sıraya girer; kalan 39'u kuyruk_dolu alır.
    // Kaynağa giden isteklerin günlüğü hız sınırını aşmamalı. (Jeton isteyen işlemlerle aynı deneme, yani K5'in birim testi: aşağıdaki "jeton kovası" bloğu.)
    const aralik = (testManifestleri.kaynaklar.bedesten.hiz.saniye / testManifestleri.kaynaklar.bedesten.hiz.istek) * 1000;
    expect(aralik).toBe(3500);
    const gunluk: string[] = [];
    vi.spyOn(console, "log").mockImplementation((satir: unknown) => void gunluk.push(String(satir)));

    const bekleyen = askiya(); // ilk istek uçuşta tutulur: 50 çağrının hepsi bekçiye ulaştıktan sonra bırakılır
    let ilkMi = true;
    yanitlayici = () => {
      if (!ilkMi) return ARAMA();
      ilkMi = false;
      return bekleyen.bekle();
    };
    const stub = await bekciAl("bedesten");
    const cagrilar = Array.from({ length: 50 }, () => stub.cagir(istek("bedesten", "mevzuat_ara")));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    await stub.durum(); // sıralı RPC: 50 çağrı da bekçiye ulaştı
    bekleyen.birak(() => ARAMA());
    const sonuclar = await tamamlat(saatim, ...cagrilar);

    const tamamlananlar = sonuclar.filter((s) => s.tamam).length;
    const dolular = sonuclar.filter((s) => !s.tamam && s.ayrinti === "kuyruk_dolu").length;
    expect(tamamlananlar).toBe(1 + KUYRUK_AZAMI);
    expect(dolular).toBe(50 - tamamlananlar);
    expect(istekler).toHaveLength(tamamlananlar);

    // 1) Casusun gördüğü gönderim zamanları.
    const zamanlar = istekler.map((i) => i.zaman);
    for (let i = 1; i < zamanlar.length; i++) expect(zamanlar[i]! - zamanlar[i - 1]!).toBeGreaterThanOrEqual(aralik);

    // 2) Bekçi günlüğü ("bekçi günlüğüyle ölçülür"): satır başına bir gönderim, zaman damgaları arası ≥ aralık.
    const satirlar = gunluk.map((s) => JSON.parse(s) as { zaman: string; olay: string });
    expect(satirlar).toHaveLength(tamamlananlar);
    const damgalar = satirlar.map((s) => Date.parse(s.zaman));
    for (let i = 1; i < damgalar.length; i++) expect(damgalar[i]! - damgalar[i - 1]!).toBeGreaterThanOrEqual(aralik);
  });

  test("test_elli_cagri_kuyruga_sigacak_dalgalarla_hepsi_hizi_asmadan_gider", async () => {
    const aralik = 3500;
    const stub = await bekciAl("bedesten");
    const sonuclar: CagriSonucu[] = [];
    for (let dalga = 0; dalga < 5; dalga++) {
      sonuclar.push(...(await tamamlat(saatim, ...Array.from({ length: 10 }, () => stub.cagir(istek("bedesten", "mevzuat_ara"))))));
    }
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(istekler).toHaveLength(50);
    for (let i = 1; i < istekler.length; i++) expect(istekler[i]!.zaman - istekler[i - 1]!.zaman).toBeGreaterThanOrEqual(aralik);
  });
});

// ========================================================================================
// Jeton kovası (`hiz.jeton`): Bedesten'de `ara` ve `getir` ortak kovadan harcar
// ========================================================================================

describe("jeton kovası", () => {
  const JETON_YOK: CagriSonucu = { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" };
  /** `SABIT` kovada, doluyken art arda gelen jetonlu işlerin gönderim anları (sn): 5 jeton 3,5 sn aralıkla, sonrası 20 sn'de bir dolan jetonla. */
  const PATLAMA = [0, 3.5, 7, 10.5, 14, 20, 40];
  const ara = (ek: Parameters<typeof istek>[2] = {}) => istek("bedesten", "ara", ek);
  const anlar = (t0: number) => istekler.map((i) => (i.zaman - t0) / 1000);
  const islemler = () => istekler.map((i) => i.islem);
  /** Kuralların testleri kendi kovalarıyla koşar (5 jeton, 20 sn'de bir dolum): ölçülen değer manifestte değişince beklenen anlar değişmez. Manifestin kendi değerleri: «manifestteki kova» testi. */
  const araManifesti = (degistir: (jeton: { islemler: string[]; kapasite: number; dolum_sn: number }, bedesten: typeof testManifestleri.kaynaklar.bedesten) => void = () => undefined) =>
    manifestDegistir((m) => {
      Object.assign(m.kaynaklar.bedesten.hiz.jeton, { islemler: ["ara", "getir"], kapasite: 5, dolum_sn: 20 });
      degistir(m.kaynaklar.bedesten.hiz.jeton, m.kaynaklar.bedesten);
    });
  const SABIT = araManifesti();

  /** `n` çağrı, hepsi bekçiye ulaşana kadar saat durdurularak yapılır: ilk istek uçuşta tutulur, sonra bırakılır. */
  async function ayniAndaGonder(stub: Stub, cagrilar: ReturnType<typeof istek>[]): Promise<CagriSonucu[]> {
    const bekleyen = askiya();
    const sonraki = yanitlayici;
    let ilkMi = true;
    yanitlayici = (i) => {
      if (!ilkMi) return sonraki(i);
      ilkMi = false;
      return bekleyen.bekle();
    };
    const once = istekler.length;
    const sozler = cagrilar.map((c) => stub.cagir(c));
    await kosulBekle(() => istekler.length === once + 1, "ilk istek");
    await stub.durum(); // sıralı RPC: hepsi bekçiye ulaştı
    bekleyen.birak(() => ARAMA());
    return tamamlat(saatim, ...sozler);
  }
  /** `ayniAndaGonder` gibi, ama ilk işin hemen gitmesini beklemez (kova boş olabilir): saat, hepsi bekçiye ulaşınca ilerler. */
  async function birlikteGonder(stub: Stub, cagrilar: ReturnType<typeof istek>[]): Promise<CagriSonucu[]> {
    const sozler = cagrilar.map((c) => stub.cagir(c));
    await stub.durum();
    return tamamlat(saatim, ...sozler);
  }

  test("kapasite kadar hızlı ara, sonrası dolumu bekler; aralık yine 3,5 sn", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    const sonuclar = await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test("ara ve getir tek kovadan harcar ve birbirinin önüne geçmez", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    const sira = ["ara", "getir", "getir", "ara", "ara", "getir", "ara"];
    await ayniAndaGonder(stub, sira.map((i) => istek("bedesten", i)));
    expect(islemler()).toEqual(sira);
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test("dolu kovada 5 ara, ardından mevzuat_ara: mevzuat 3,5 sn sonra gider, jeton bekleyen ara onu durdurmaz", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, [...Array.from({ length: 6 }, () => ara()), istek("bedesten", "mevzuat_ara")]);
    expect(islemler()).toEqual([...Array.from({ length: 5 }, () => "ara"), "mevzuat_ara", "ara"]);
    expect(anlar(t0)).toEqual([0, 3.5, 7, 10.5, 14, 17.5, 21]); // son ara: jeton 20'de dolar, aralık 21'de biter
  });

  test("jeton dolunca en eski iş öne döner: jeton istemeyen işler ara'yı aç bırakmaz ve kendi aralarında sırayı korur", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, [...Array.from({ length: 6 }, () => ara()), ...["mevzuat_ara", "madde_getir", "mevzuat_metni"].map((i) => istek("bedesten", i))]);
    expect(islemler().slice(5)).toEqual(["mevzuat_ara", "ara", "madde_getir", "mevzuat_metni"]);
    expect(anlar(t0).slice(5)).toEqual([17.5, 21, 24.5, 28]);
  });

  test("bekleme sırasında gelen jetonsuz iş hemen gider; jetonlu iş sırasını korur", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    const bekleyen = stub.cagir(ara());
    await kosulBekle(() => saatim.bekleyenSayisi === 1, "jeton beklemesi");
    saatim.now = t0 + 18_000; // aralık doldu (14 + 3,5), jeton henüz yok (20)
    const mevzuat = await stub.cagir(istek("bedesten", "mevzuat_ara")); // sanal saat ilerletilmeden döner
    expect(mevzuat.tamam).toBe(true);
    expect(anlar(t0).at(-1)).toBe(18);
    await tamamlat(saatim, bekleyen);
    expect(islemler().slice(5)).toEqual(["mevzuat_ara", "ara"]);
    expect(anlar(t0).at(-1)).toBe(21.5);
  });

  test("biri bitince öbürünü atan istemci hiçbir zaman reddedilmez ve en çok bir dolum süresi bekler", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    for (let i = 0; i < 12; i++) {
      const once = saatim.now;
      const [sonuc] = await tamamlat(saatim, stub.cagir(ara()));
      expect(sonuc.tamam).toBe(true);
      expect(saatim.now - once).toBeLessThanOrEqual(20_000);
    }
    expect(anlar(t0)).toEqual([...PATLAMA, 60, 80, 100, 120, 140]);
  });

  test("manifestteki kova, 20 eşzamanlı ara (K5): 45 sn içinde başlayabilecek 7'si gider, 13'ü hemen jeton_yok alır; kuyruk_dolu yok, devre kapalı", async () => {
    const { jeton } = testManifestleri.kaynaklar.bedesten.hiz;
    expect(jeton).toEqual({ islemler: ["ara", "getir"], kapasite: 5, dolum_sn: 22 });
    const yazilan: string[] = [];
    for (const yontem of ["log", "warn", "error"] as const) vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
    const stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    const sonuclar = await ayniAndaGonder(stub, Array.from({ length: 20 }, () => ara()));
    expect(sonuclar.map((s) => s.tamam)).toEqual(Array.from({ length: 20 }, (_, i) => i < 7));
    for (const s of sonuclar.slice(7)) expect(s).toStrictEqual(JETON_YOK);
    expect(anlar(t0)).toEqual([0, 3.5, 7, 10.5, 14, jeton.dolum_sn, 2 * jeton.dolum_sn]);
    expect((await stub.durum()).devre).toBe("kapali"); // yerel ret devreyi açmaz
    expect(yazilan.map((s) => (JSON.parse(s) as { olay: string }).olay)).toEqual(Array.from({ length: 7 }, () => "gonderildi")); // ret günlüğe yazılmaz
  });

  test("ajana verilen öğüt doğrudur (`bekciReddiNotu`): reddedilen istek 45 sn sonra, araya başkası girmezse, kabul edilir ve en çok bir dolum bekler", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    const sirada = [stub.cagir(ara()), stub.cagir(ara())]; // 20. ve 40. sn'de gidecekler
    const ret = saatim.now;
    expect(await stub.cagir(ara())).toStrictEqual(JETON_YOK);
    await tamamlat(saatim, ...sirada); // ret anında önde duran işler o sürede biter
    expect(saatim.now - ret).toBeLessThanOrEqual(BEKLEME_AZAMI_MS);
    saatim.now = ret + BEKLEME_AZAMI_MS;
    expect((await tamamlat(saatim, stub.cagir(ara())))[0].tamam).toBe(true);
    expect(anlar(t0)).toEqual([...PATLAMA, 60]);
  });

  test("45 sn eşiği iki yönde: tam 45 sn kabul edilir, aşan hemen döner ve kuyruğa girmez", async () => {
    expect(BEKLEME_AZAMI_MS).toBe(45_000);
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara())); // sonraki jetonlar: 20, 40, 60 sn
    saatim.now = t0 + 14_999;
    const kabul = [stub.cagir(ara()), stub.cagir(ara())];
    const son = ara();
    expect(await stub.cagir(son)).toStrictEqual(JETON_YOK); // 60 − 14,999 = 45,001 sn
    expect((await stub.durum()).devre).toBe("kapali");
    saatim.now = t0 + 15_000;
    kabul.push(stub.cagir(son)); // aynı anahtar: reddedilen çağrı tek uçuş tablosunda kalmaz; 60 − 15 = 45 sn
    for (const s of await tamamlat(saatim, ...kabul)) expect(s.tamam).toBe(true);
    expect(anlar(t0).slice(5)).toEqual([20, 40, 60]);
  });

  describe("45 sn eşiği, sırası gelince yeniden (tahmin yanıt sürelerini bilemez)", () => {
    /** Tam 45 sn beklemesi gereken `ara` (jetonu 60. sn'de) ve ondan önce, 56. sn'de giden mevzuat işi. `mevzuatYaniti`, sonraki işlerin beklediği yanıttır. */
    async function gecKalanAra(mevzuatYaniti: () => Promise<TrIsciYaniti>) {
      const stub = await bekciAl("bedesten", SABIT);
      const t0 = saatim.now;
      await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
      saatim.now = t0 + 15_000;
      const [yirmi, kirk, son] = [stub.cagir(ara()), stub.cagir(ara()), stub.cagir(ara())];
      await tamamlat(saatim, yirmi, kirk);
      saatim.now = t0 + 56_000;
      yanitlayici = (i) => (i.islem === "mevzuat_ara" ? mevzuatYaniti() : ARAMA());
      const mevzuat = stub.cagir(istek("bedesten", "mevzuat_ara"));
      const [sonuc] = await tamamlat(saatim, son, mevzuat);
      return { stub, t0, sonuc };
    }
    const surede = (ms: number, uret: () => TrIsciYaniti = ARAMA) => async () => {
      saatim.now += ms;
      return uret();
    };

    test("tam 45 sn beklemiş iş gider", async () => {
      const { t0, sonuc } = await gecKalanAra(surede(4_000));
      expect(sonuc.tamam).toBe(true);
      expect(anlar(t0).slice(5)).toEqual([20, 40, 56, 60]);
    });

    test("öndeki yanıt uzadığı için 45 sn'yi aşan iş jeton harcamadan, depoya yazılmadan jeton_yok alır", async () => {
      const { stub, t0, sonuc } = await gecKalanAra(surede(4_001));
      expect(sonuc).toStrictEqual(JETON_YOK);
      expect(anlar(t0).slice(5)).toEqual([20, 40, 56]);
      expect(await depodanOku(stub, "son_gonderim")).toBe(t0 + 56_000 + YENIDEN_BASLAMA_PAYI_MS); // son yazan mevzuat işidir
      expect(await depodanOku(stub, "jeton")).toEqual({ jeton: 0, an: t0 + 40_000 + YENIDEN_BASLAMA_PAYI_MS });
      expect((await stub.durum()).devre).toBe("kapali");
      expect((await tamamlat(saatim, stub.cagir(ara())))[0].tamam).toBe(true);
      expect(anlar(t0).at(-1)).toBe(60.001); // 60. sn'nin jetonu duruyor: sonraki iş dolum beklemez
    });

    test("devre açıldıysa geç kalan iş de açan sebebi alır", async () => {
      const { sonuc } = await gecKalanAra(surede(10_000, () => hata("http_403")));
      expect(sonuc).toStrictEqual({ tamam: false, sebep: "http_403" });
    });

    test("jeton istemeyen işe eşik uygulanmaz", async () => {
      const stub = await bekciAl("bedesten", SABIT);
      const t0 = saatim.now;
      yanitlayici = (i) => surede(istekler.length === 1 ? 50_000 : 0, () => ARAMA(1, i.kaynak))();
      const sonuclar = await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")), stub.cagir(istek("bedesten", "mevzuat_ara")));
      expect(sonuclar.map((s) => s.tamam)).toEqual([true, true]);
      expect(anlar(t0)).toEqual([0, 50]);
    });
  });

  describe("isteğin kendi başlama sınırı (`baslama_siniri_ms`)", () => {
    const sinirli = (baslama_siniri_ms: unknown, ek: Parameters<typeof istek>[2] = {}) => ({ ...ara(ek), baslama_siniri_ms }) as ReturnType<typeof istek>;
    /** Beş jeton harcanmış kova, saat 15. sn'de: sonraki jetonlar 20, 40, 60. sn'de dolar. */
    async function bosKova() {
      const stub = await bekciAl("bedesten", SABIT);
      const t0 = saatim.now;
      await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
      saatim.now = t0 + 15_000;
      return { stub, t0 };
    }

    test("sınırdan geç başlayacak iş hemen jeton_yok alır ve jeton harcamaz; tam sınırda başlayacak iş gider", async () => {
      const { stub, t0 } = await bosKova();
      const depoda = await depodanOku(stub, "jeton");
      const once = saatim.now;
      expect(await stub.cagir(sinirli(4_999))).toStrictEqual(JETON_YOK);
      expect(saatim.now).toBe(once); // beklemeden
      expect(await depodanOku(stub, "jeton")).toEqual(depoda);
      expect((await stub.durum()).devre).toBe("kapali");
      const [sonuc] = await tamamlat(saatim, stub.cagir(sinirli(5_000)));
      expect(sonuc.tamam).toBe(true);
      expect(anlar(t0).slice(5)).toEqual([20]); // reddedilen iş 20. sn'nin jetonunu almadı
    });

    test("sıfır: yalnız hemen başlayabilecekse gider", async () => {
      const stub = await bekciAl("bedesten", SABIT);
      expect((await tamamlat(saatim, stub.cagir(sinirli(0))))[0].tamam).toBe(true);
      expect(await stub.cagir(sinirli(0))).toStrictEqual(JETON_YOK); // jeton var, aralık dolmadı
      expect(istekler).toHaveLength(1);
    });

    test.each([
      [0, true], // mevzuat 17,5'te gider, aralık 21'de biter: tam 6 sn
      [3_501, false], // yanıtı 21,001'de gelir
    ])("sırası gelince sınır yeniden bakılır: öndeki yanıt %i ms sürerse", async (sure, gider) => {
      const { stub, t0 } = await bosKova();
      const depoda = await depodanOku(stub, "jeton");
      const bekleyen = stub.cagir(sinirli(6_000)); // tahmin: 20. sn
      await stub.durum();
      yanitlayici = async (i) => {
        if (i.islem === "mevzuat_ara") saatim.now += sure;
        return ARAMA();
      };
      const [sonuc] = await tamamlat(saatim, bekleyen, stub.cagir(istek("bedesten", "mevzuat_ara")));
      if (gider) {
        expect(sonuc.tamam).toBe(true);
        expect(anlar(t0).slice(5)).toEqual([17.5, 21]);
        return;
      }
      expect(sonuc).toStrictEqual(JETON_YOK);
      expect(await depodanOku(stub, "jeton")).toEqual(depoda);
      expect((await tamamlat(saatim, stub.cagir(sinirli(0))))[0].tamam).toBe(true); // jeton duruyor: sonraki soru beklemez
      expect(anlar(t0).slice(5)).toEqual([17.5, 21.001]);
    });

    test("45 sn'den büyük sınır bekletmeyi uzatmaz", async () => {
      const { stub, t0 } = await bosKova();
      saatim.now = t0 + 14_999;
      const kabul = [stub.cagir(ara()), stub.cagir(ara())];
      expect(await stub.cagir(sinirli(600_000))).toStrictEqual(JETON_YOK); // 60 − 14,999 = 45,001 sn
      await tamamlat(saatim, ...kabul);
    });

    test.each([["NaN", NaN], ["negatif", -1], ["sonsuz", Infinity], ["metin", "10"], ["null", null], ["nesne", {}], ["undefined", undefined]])("geçersiz sınır (%s) çağrıyı düşürmez, 45 sn geçerlidir", async (_ad, deger) => {
      const { stub, t0 } = await bosKova();
      const kabul = [ara(), ara(), sinirli(deger)].map((c) => stub.cagir(c)); // sonuncusu tam 45 sn bekler
      expect(await stub.cagir(sinirli(deger))).toStrictEqual(JETON_YOK); // dördüncüsü 65 sn bekleyecekti
      for (const s of await tamamlat(saatim, ...kabul)) expect(s.tamam).toBe(true);
      expect(anlar(t0).slice(5)).toEqual([20, 40, 60]);
    });

    test("aynı isteğe sınırsız katılan araç, ilkinin kısa sınırıyla düşmez", async () => {
      const { stub, t0 } = await bosKova();
      const ilk = stub.cagir(sinirli(6_000, { anahtar: "ortak" }));
      const katilan = stub.cagir(ara({ anahtar: "ortak" }));
      await stub.durum();
      yanitlayici = async (i) => {
        if (i.islem === "mevzuat_ara") saatim.now += 10_000;
        return ARAMA();
      };
      const [a, b] = await tamamlat(saatim, ilk, katilan, stub.cagir(istek("bedesten", "mevzuat_ara")));
      expect([a.tamam, b.tamam]).toEqual([true, true]);
      expect(anlar(t0).slice(5)).toEqual([17.5, 27.5]);
    });

    test("kısa sınırla katılan, sınırsız bekleyenin süresini kısaltmaz; katılan sınır katıldığı andan sayılır", async () => {
      const { stub, t0 } = await bosKova();
      yanitlayici = async (i) => {
        if (i.islem === "mevzuat_ara") saatim.now += 3_501; // 21,001'de biter
        return ARAMA();
      };
      const sinirsiz = stub.cagir(ara({ anahtar: "ortak" }));
      const katilan = stub.cagir(sinirli(0, { anahtar: "ortak" }));
      const [a, b] = await tamamlat(saatim, sinirsiz, katilan, stub.cagir(istek("bedesten", "mevzuat_ara")));
      expect([a.tamam, b.tamam]).toEqual([true, true]);

      // İki kısa sınır: ikincisi 2 sn sonra katılır, iş onun sınırına (17 + 6 = 23. sn) dek bekleyebilir.
      saatim.now = t0 + 35_000;
      yanitlayici = async (i) => {
        if (i.islem === "mevzuat_ara") saatim.now += 5_000;
        return ARAMA();
      };
      const x = stub.cagir(sinirli(6_000, { anahtar: "iki" })); // jeton 40. sn'de
      await stub.durum();
      saatim.now = t0 + 37_000;
      const y = stub.cagir(sinirli(6_000, { anahtar: "iki" })); // sınırı 43. sn
      await stub.durum();
      const [sx, sy] = await tamamlat(saatim, x, y, stub.cagir(istek("bedesten", "mevzuat_ara"))); // 37'de gider, 42'de döner
      expect([sx.tamam, sy.tamam]).toEqual([true, true]);
      expect(anlar(t0).slice(-2)).toEqual([37, 42]);
    });

    describe("jeton istemeyen işte", () => {
      const KUYRUK_DOLU = { tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" };
      const metin = (baslama_siniri_ms?: number, ek: Parameters<typeof istek>[2] = {}) => ({ ...istek("bedesten", "mevzuat_ara", ek), ...(baslama_siniri_ms === undefined ? {} : { baslama_siniri_ms }) });

      test("sınır vermeyen iş sırası ne kadar uzarsa uzasın bekler", async () => {
        const stub = await bekciAl("bedesten", SABIT);
        const t0 = saatim.now;
        yanitlayici = async () => ((saatim.now += istekler.length === 1 ? 60_000 : 0), ARAMA());
        for (const s of await tamamlat(saatim, stub.cagir(metin()), stub.cagir(metin()))) expect(s.tamam).toBe(true);
        expect(anlar(t0)).toEqual([0, 60]);
      });

      test("sınırdan geç başlayacağı belliyse hemen kuyruk_dolu alır; tam sınırda başlayacak iş gider", async () => {
        const stub = await bekciAl("bedesten", SABIT);
        const t0 = saatim.now;
        const ilk = stub.cagir(metin());
        const ikinci = stub.cagir(metin(3_500));
        expect(await stub.cagir(metin(6_999))).toStrictEqual(KUYRUK_DOLU);
        expect(saatim.now).toBe(t0); // beklemeden
        for (const s of await tamamlat(saatim, ilk, ikinci)) expect(s.tamam).toBe(true);
        expect(anlar(t0)).toEqual([0, 3.5]);
      });

      test("öndeki yanıt uzayıp sınır sırada dolarsa siteye gitmez", async () => {
        const stub = await bekciAl("bedesten", SABIT);
        const t0 = saatim.now;
        yanitlayici = async () => ((saatim.now += 31_000), ARAMA());
        const [ilk, sinirliIs] = await tamamlat(saatim, stub.cagir(metin()), stub.cagir(metin(30_000)));
        expect(ilk.tamam).toBe(true);
        expect(sinirliIs).toStrictEqual(KUYRUK_DOLU);
        expect(anlar(t0)).toEqual([0]);
        expect((await stub.durum()).devre).toBe("kapali");
      });

      test("aynı isteğe sınırsız katılan varsa iş onun için gider", async () => {
        const stub = await bekciAl("bedesten", SABIT);
        const t0 = saatim.now;
        yanitlayici = async () => ((saatim.now += istekler.length === 1 ? 50_000 : 0), ARAMA());
        const sonuclar = await tamamlat(saatim, stub.cagir(metin()), stub.cagir(metin(30_000, { anahtar: "ortak" })), stub.cagir(metin(undefined, { anahtar: "ortak" })));
        expect(sonuclar.map((s) => s.tamam)).toEqual([true, true, true]);
        expect(anlar(t0)).toEqual([0, 50]);
      });
    });
  });

  test.each([
    [8, true], // 5 … 40. sn'de 8 mevzuat işi, 45. sn'de jeton ve sıra birlikte gelir: tam 45 sn
    [9, false], // 9. mevzuat işi 45. sn'yi alır, ara 50. sn'ye kalırdı
  ])("tahmin, kuyrukta önce gidecek jetonsuz işleri de sayar: %i iş", async (mevzuatSayisi, kabul) => {
    const manifestler = araManifesti((j, b) => ((b.hiz.saniye = 5), (j.kapasite = 1), (j.dolum_sn = 45)));
    const stub = await bekciAl("bedesten", manifestler);
    const t0 = saatim.now;
    const cagrilar = [ara(), ...Array.from({ length: mevzuatSayisi }, () => istek("bedesten", "mevzuat_ara")), ara()];
    const son = (await ayniAndaGonder(stub, cagrilar)).at(-1)!;
    if (kabul) expect([son.tamam, anlar(t0).at(-1)]).toEqual([true, 45]);
    else expect(son).toStrictEqual(JETON_YOK);
  });

  test("kanarya, manifestteki kanarya.islem üzerinden aynı kovadan harcar", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, [istek("bedesten", "kanarya", { govde: {} }), ...Array.from({ length: 5 }, () => ara())]);
    expect(islemler()).toEqual(["kanarya", "ara", "ara", "ara", "ara", "ara"]);
    expect(anlar(t0)).toEqual(PATLAMA.slice(0, 6));
  });

  test("kanarya işlemi jeton listesinde değilse kanarya jeton harcamaz", async () => {
    const stub = await bekciAl("bedesten", araManifesti((_j, b) => (b.kanarya.islem = "mevzuat_ara")));
    const t0 = saatim.now;
    await ayniAndaGonder(stub, [istek("bedesten", "kanarya", { govde: {} }), ...Array.from({ length: 5 }, () => ara())]);
    expect(anlar(t0)).toEqual([0, 3.5, 7, 10.5, 14, 17.5]);
  });

  test("aynı anahtarlı (tek uçuş) çağrılar bir jeton harcar", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    const c = ara();
    const sonuclar = await ayniAndaGonder(stub, [c, { ...c }, { ...c }, ...Array.from({ length: 5 }, () => ara())]);
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(anlar(t0)).toEqual(PATLAMA.slice(0, 6));
  });

  test("jeton beklerken aynı anahtarla gelen çağrı reddedilmez, sonucu paylaşır", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const cagrilar = Array.from({ length: 7 }, () => ara());
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const sozler = cagrilar.map((c) => stub.cagir(c));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    expect(await stub.cagir(ara())).toStrictEqual(JETON_YOK);
    sozler.push(stub.cagir({ ...cagrilar[6]! }));
    await stub.durum();
    bekleyen.birak(() => ARAMA());
    for (const s of await tamamlat(saatim, ...sozler)) expect(s.tamam).toBe(true);
    expect(istekler).toHaveLength(7);
  });

  test.each(["http_500", "zaman_asimi", "indeks_yok", "tls"])("başarısız kaynak yanıtı da jeton harcar: %s", async (sebep) => {
    yanitlayici = () => hata(sebep);
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    for (let i = 0; i < 6; i++) expect(await tamamlat(saatim, stub.cagir(ara()))).toEqual([{ tamam: false, sebep }]);
    expect(anlar(t0)).toEqual(PATLAMA.slice(0, 6));
  });

  test("kapasite üstüne dolmaz: uzun boşluktan sonra da patlama 5'liktir", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    await ayniAndaGonder(stub, [ara(), ara()]);
    await saatim.ilerle(6 * 3_600_000);
    const t0 = saatim.now;
    istekler = [];
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test("kısmi dolum kaybolmaz: jeton 19 sn'de yok, 20 sn'de var", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara())); // dolum ilk harcamadan (0) sayılır, son gönderimden (14) değil
    saatim.now = t0 + 19_000;
    const [altinci] = await tamamlat(saatim, stub.cagir(ara()));
    expect(altinci.tamam).toBe(true);
    expect(anlar(t0).at(-1)).toBe(20);
  });

  // --- 429 sonrası -------------------------------------------------------------------------------------------------------------

  test.each([
    ["ara", false],
    ["getir", false],
    ["mevzuat_ara", false],
    ["ara", true],
  ])("kaynaktan hiz_siniri dönünce kova boşalır, dolum o andan başlar: %s (bekçi yeniden başlar: %s)", async (islem, yenidenBaslar) => {
    // Varsayılan değerlerle (5 × 20 sn < 120 sn devre) kova devre boyunca zaten dolar; boşaldığı ancak yavaş dolumla görülür.
    const manifestler = araManifesti((j) => (j.dolum_sn = 50));
    let stub = await bekciAl("bedesten", manifestler);
    const t0 = saatim.now;
    await tamamlat(saatim, stub.cagir(ara())); // 4 jeton kaldı
    yanitlayici = () => hata("hiz_siniri", "HTTP 429");
    await tamamlat(saatim, stub.cagir(istek("bedesten", islem))); // 3,5. sn: 429, devre 123,5'e kadar açık
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    if (yenidenBaslar) {
      await abortAllDurableObjects(); // boş kova da devre gibi kalıcıdır
      stub = await bekciAl("bedesten", manifestler);
    }
    istekler = [];
    saatim.now = t0 + 123_500; // devre kapandı; bu sürede 2 jeton doldu (53,5 ve 103,5)
    const sonuclar = await ayniAndaGonder(stub, Array.from({ length: 4 }, () => ara()));
    expect(anlar(t0)).toEqual([123.5, 127, 153.5]);
    expect(sonuclar[3]).toStrictEqual(JETON_YOK); // 203,5 − 123,5 = 80 sn
  });

  test("429'dan 120 sn sonra yeniden 5'lik patlama olabilir, fazlası olamaz", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    yanitlayici = () => hata("hiz_siniri", "HTTP 429");
    await tamamlat(saatim, stub.cagir(ara()));
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    await saatim.ilerle(120_000);
    const t0 = saatim.now;
    istekler = [];
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test("devreyi açan başka sebepler (http_403) kovayı boşaltmaz", async () => {
    const manifestler = araManifesti((j) => (j.dolum_sn = 50));
    const stub = await bekciAl("bedesten", manifestler);
    const t0 = saatim.now;
    yanitlayici = () => hata("http_403");
    await tamamlat(saatim, stub.cagir(ara())); // 4 jeton kaldı; devre 120 sn
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    saatim.now = t0 + 120_000;
    istekler = [];
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara())); // 4 + 2 dolum → kapasite 5
    expect(anlar(t0)).toEqual([120, 123.5, 127, 130.5, 134]);
  });

  test("devre açılınca jeton bekleyenler de hemen, açan sebeple çözülür", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    const jetonBekleyenler = [stub.cagir(ara()), stub.cagir(istek("bedesten", "getir"))];
    await kosulBekle(() => saatim.bekleyenSayisi === 1, "jeton beklemesi");
    saatim.now = t0 + 18_000;
    yanitlayici = () => hata("insan_dogrulamasi");
    const mevzuat = stub.cagir(istek("bedesten", "mevzuat_ara"));
    for (const s of await Promise.all([mevzuat, ...jetonBekleyenler])) expect(s).toEqual({ tamam: false, sebep: "insan_dogrulamasi" }); // sanal saat ilerletilmez
    expect(istekler).toHaveLength(6);
    expect(saatim.bekleyenSayisi).toBe(0);
  });

  // --- kalıcılık ---------------------------------------------------------------------------------------------------------------

  test("bekçi yeniden başlayınca kova dolu sayılmaz", async () => {
    let stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    expect(await depodanOku(stub, "jeton")).toEqual({ jeton: 0, an: t0 + YENIDEN_BASLAMA_PAYI_MS }); // yazma-önce: pay kadar ileri tarihli
    stub = await bekciYenidenOlustur("bedesten", SABIT);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")));
    expect(anlar(t0).at(-1)).toBe(17.5); // jeton istemeyen iş yalnız aralığı bekler
    await tamamlat(saatim, stub.cagir(ara()), stub.cagir(ara()));
    expect(anlar(t0).slice(-2)).toEqual([21, 41]); // gerçek dolum 20 ve 40; pay kadar geç, asla erken değil
  });

  test("jeton beklerken yeniden başlayan bekçi yeni çağrıya erken jeton vermez", async () => {
    let stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    // RPC'siz başlatılır: bekçiyle birlikte koparılan bir RPC, test havuzunda işlenmeyen ret olarak raporlanır.
    await runInDurableObject(stub, (bekci: KovaBekcisi) => void bekci.cagir(ara()));
    await kosulBekle(() => saatim.bekleyenSayisi === 1, "jeton beklemesi");
    saatim = Object.assign(new SahteSaat(), { now: t0 + 16_000 }); // yeni saat: atılan bekçinin bekleyen zamanlayıcı kaydı taşınmasın
    stub = await bekciYenidenOlustur("bedesten", SABIT);
    await tamamlat(saatim, stub.cagir(ara()));
    expect(istekler).toHaveLength(6); // bekleyen çağrı gönderilmemişti
    expect(anlar(t0).at(-1)).toBeGreaterThanOrEqual(20);
    expect(anlar(t0).at(-1)).toBeLessThanOrEqual(21);
  });

  // Yazma gecikmesi δ ve yeniden başlama gecikmesi için tablo: yeniden başlayan bekçinin verdiği jeton, gerçek gönderimlerden hesaplanan kovadan hiçbir zaman erken değildir.
  test.each(
    (["put", "sync"] as const).flatMap((yer) =>
      [
        [0, 0],
        [400, 0],
        [400, 600],
        [999, 0],
        [999, 1],
        [999, 5_000],
        [0, 19_000],
      ].map(([delta, gecikme]) => [yer, delta!, gecikme!] as const),
    ),
  )("yazma gecikmesi (%s) %i ms, yeniden başlama %i ms: kova gerçek kovadan fazla jeton vermez", async (yer, delta, gecikme) => {
    const manifestler = araManifesti((j) => (j.kapasite = 1));
    let stub = await bekciAl("bedesten", manifestler);
    await yavasDepoKoy(stub, yer, delta);
    await tamamlat(saatim, stub.cagir(ara()));
    const gercek = istekler[0]!.zaman;
    await abortAllDurableObjects();
    stub = await bekciAl("bedesten", manifestler);
    saatim.now += gecikme;
    await tamamlat(saatim, stub.cagir(ara()));
    expect(istekler[1]!.zaman - gercek).toBeGreaterThanOrEqual(20_000);
    expect(istekler[1]!.zaman - gercek).toBeLessThanOrEqual(20_000 + YENIDEN_BASLAMA_PAYI_MS);
  });

  test.each(["put", "sync"] as const)("yazma gecikmesinde (%s) dolum, yazma anından değil gerçek gönderimden sayılır", async (yer) => {
    const stub = await bekciAl("bedesten", SABIT);
    await yavasDepoKoy(stub, yer, 400, 0); // yalnız ilk yazma 400 ms sürer
    const t0 = saatim.now;
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA.map((sn) => sn + 0.4));
  });

  // Jeton kaydı olmayan depo: eski sürüm (ya da yalnız jetonsuz iş göndermiş bekçi). Kaç jeton harcandığı bilinmez, kova son gönderimde boşalmış sayılır.
  test.each<[string, unknown, number[]]>([
    ["az önce gönderilmiş (damga pay kadar ileride)", 1_000, [20, 40]],
    ["5 sn önce", -5_000, [15, 35]],
    ["60 sn önce: üç jeton dolmuş", -60_000, [0, 3.5, 7, 20, 40]],
    ["100 sn önce: kova yeniden dolu", -100_000, PATLAMA],
    ["okunamayan damga", "bozuk", [20, 40]],
  ])("jeton kaydı yok ama gönderim damgası var: %s", async (_ad, damga, beklenen) => {
    let stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await depoyaYaz(stub, "son_gonderim", typeof damga === "number" ? t0 + damga : damga);
    stub = await bekciYenidenOlustur("bedesten", SABIT);
    const sonuclar = await birlikteGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(beklenen);
    expect(sonuclar.filter((s) => !s.tamam)).toEqual(Array.from({ length: PATLAMA.length - beklenen.length }, () => JETON_YOK));
  });

  test("hiç kaydı olmayan (ilk kurulum) bekçinin kovası doludur", async () => {
    const stub = await bekciYenidenOlustur("bedesten", SABIT);
    expect(await depodanOku(stub, "son_gonderim")).toBeUndefined();
    const t0 = saatim.now;
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test.each<[string, unknown]>([
    ["metin", "bozuk"],
    ["null", null],
    ["sayı", 5],
    ["dizi (damga listesi)", [1, 2, 3]],
    ["boş nesne", {}],
    ["jeton eksik", { an: 1 }],
    ["an eksik", { jeton: 5 }],
    ["jeton metin", { jeton: "5", an: 1 }],
    ["jeton NaN", { jeton: NaN, an: 1 }],
    ["an sonsuz", { jeton: 5, an: Infinity }],
  ])("bozuk depo kaydı istisna üretmez ve kova dolu sayılmaz: %s", async (_ad, kayit) => {
    const hatalar = hataGunlugunuTopla();
    let stub = await bekciAl("bedesten", SABIT);
    await depoyaYaz(stub, "jeton", kayit);
    stub = await bekciYenidenOlustur("bedesten", SABIT);
    const t0 = saatim.now;
    const sozler = [stub.cagir(ara()), stub.cagir(istek("bedesten", "mevzuat_ara"))];
    await stub.durum(); // ikisi de bekçiye ulaştı; saat bundan sonra ilerler
    const sonuclar = await tamamlat(saatim, ...sozler);
    expect(sonuclar.every((s) => s.tamam)).toBe(true);
    expect(islemler()).toEqual(["mevzuat_ara", "ara"]);
    expect(anlar(t0)).toEqual([0, 20]);
    expect(hatalar).toEqual([]);
  });

  test.each<[string, { jeton: number; an: number }, number[]]>([
    ["kapasiteden büyük sayı kırpılır", { jeton: 99, an: -1_000 }, [0, 3.5, 7, 10.5, 14, 20]],
    ["eksi sayı sıfırdır", { jeton: -3, an: 0 }, [20, 40]],
    ["kesirli sayı aşağı yuvarlanır", { jeton: 1.9, an: 0 }, [0, 20]],
    ["geçmişteki damga dolumu sayar", { jeton: 0, an: -45_000 }, [0, 3.5, 15]],
    ["ileri tarihli damga şimdiye kırpılır", { jeton: 0, an: 600_000 }, [20, 40]],
  ])("depodaki kayıt: %s", async (_ad, { jeton, an }, beklenen) => {
    let stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    await depoyaYaz(stub, "jeton", { jeton, an: t0 + an });
    stub = await bekciYenidenOlustur("bedesten", SABIT);
    for (const _ of beklenen) await tamamlat(saatim, stub.cagir(ara()));
    expect(anlar(t0)).toEqual(beklenen);
  });

  test("saat geri giderse damga şimdiye kırpılır: en çok bir dolum süresi beklenir", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    await ayniAndaGonder(stub, Array.from({ length: 5 }, () => ara()));
    saatim.now -= 600_000;
    const t0 = saatim.now;
    istekler = [];
    await tamamlat(saatim, stub.cagir(ara()));
    expect(anlar(t0)).toEqual([20]);
  });

  test("gerçek saatle de uyanır: jeton beklenirken gelen jetonsuz iş dolumu beklemez", async () => {
    const manifestler = araManifesti((j, b) => ((b.hiz.saniye = 0.01), (j.kapasite = 1), (j.dolum_sn = 3)));
    const stub = await bekciAl("bedesten", manifestler);
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      bekci.saat = GERCEK_SAAT;
    });
    const bas = Date.now();
    await stub.cagir(ara());
    let araDondu = false;
    const bekleyen = stub.cagir(ara()).then((s) => ((araDondu = true), s));
    await stub.durum();
    await gercekBekle(50);
    expect((await stub.cagir(istek("bedesten", "mevzuat_ara"))).tamam).toBe(true);
    expect(araDondu).toBe(false);
    expect(Date.now() - bas).toBeLessThan(2_500);
    expect((await bekleyen).tamam).toBe(true);
    expect(Date.now() - bas).toBeGreaterThanOrEqual(2_990); // jeton erken verilmedi (zamanlayıcı ~1 ms önce çalabilir)
    expect(islemler()).toEqual(["ara", "mevzuat_ara", "ara"]);
  });

  test("yazma-önce kaydı yazılamazsa istek gitmez ve jeton harcanmaz", async () => {
    hataGunlugunuTopla();
    const stub = await bekciAl("bedesten", SABIT);
    const casus = await depoBozKoy(stub, false);
    for (let i = 0; i < 3; i++) expect(await stub.cagir(ara())).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    casus.mockRestore();
    const t0 = saatim.now;
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA);
  });

  test.each(["put", "sync"] as const)("yavaş depo (%s) yüzünden gönderilmeyen iş jeton harcamaz", async (yer) => {
    hataGunlugunuTopla();
    const stub = await bekciAl("bedesten", SABIT);
    await yavasDepoKoy(stub, yer, YENIDEN_BASLAMA_PAYI_MS, YENIDEN_BASLAMA_PAYI_MS, 0); // ilk iki yazma payı aşar: iki iş de gitmez
    for (let i = 0; i < 2; i++) expect(await stub.cagir(ara())).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    expect(istekler).toEqual([]);
    const t0 = saatim.now;
    await ayniAndaGonder(stub, PATLAMA.map(() => ara()));
    expect(anlar(t0)).toEqual(PATLAMA); // beş jetonun beşi de duruyor
  });

  // --- `hiz.jeton` yoksa -------------------------------------------------------------------------------------------------------

  test.each<[string, (b: Record<string, unknown>) => void]>([
    ["alan yok", (h) => delete h.jeton],
    ["null", (h) => (h.jeton = null)],
  ])("hiz.jeton yoksa davranış eskisi gibi: yalnız aralık ve kuyruk sınırı (%s)", async (_ad, degistir) => {
    const manifestler = manifestDegistir((m) => {
      m.kaynaklar.bedesten.hiz.saniye = 5; // 10 × 5 = 50 sn: 45 sn eşiği jetonsuz kovada uygulanmaz
      degistir(m.kaynaklar.bedesten.hiz as Record<string, unknown>);
    });
    const stub = await bekciAl("bedesten", manifestler);
    const t0 = saatim.now;
    const sonuclar = await ayniAndaGonder(stub, Array.from({ length: 13 }, () => ara()));
    expect(sonuclar.filter((s) => s.tamam)).toHaveLength(1 + KUYRUK_AZAMI);
    for (const s of sonuclar.slice(1 + KUYRUK_AZAMI)) expect(s).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" });
    expect(anlar(t0)).toEqual(Array.from({ length: 11 }, (_, i) => i * 5));
    yanitlayici = () => hata("hiz_siniri", "HTTP 429");
    await tamamlat(saatim, stub.cagir(ara()));
    expect(await depodanOku(stub, "devre")).toBeDefined();
    expect(await depodanOku(stub, "jeton")).toBeUndefined(); // ne gönderimde ne 429'da
  });

  test("aralık beklerken kuyruk sınırı: sırası gelen iş dışında 10 iş bekleyebilir (eskisi gibi)", async () => {
    const stub = await bekciAl("bedesten", SABIT);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")));
    const cagrilar = Array.from({ length: 1 + KUYRUK_AZAMI }, () => stub.cagir(istek("bedesten", "mevzuat_ara"))); // hiçbiri uçuşta değil: ilki aralığı bekliyor
    expect(await stub.cagir(istek("bedesten", "mevzuat_ara"))).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" });
    for (const s of await tamamlat(saatim, ...cagrilar)) expect(s.tamam).toBe(true);
  });

  // --- değişmez kurallar, rastgele karışımda -----------------------------------------------------------------------------------

  test.each([
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
    [5, 9_000],
    [6, 9_000],
    [7, 9_000],
  ])("rastgele karışım (tohum %i, yanıt ≤ %i ms): her iş kuralların izin verdiği en erken anda, sırasıyla gider", async (tohum, azamiYanitMs) => {
    let x = tohum * 2_654_435_761;
    const rastgele = (n: number) => {
      x = (Math.imul(x ^ (x >>> 15), 2_246_822_519) + 1) >>> 0;
      return x % n;
    };
    const ISLEMLER = ["ara", "getir", "mevzuat_ara", "madde_getir"];
    const jetonlu = (islem: string) => islem === "ara" || islem === "getir";
    const stub = await bekciAl("bedesten", SABIT);
    const t0 = saatim.now;
    const yanitSureleri = Array.from({ length: 40 }, () => (azamiYanitMs === 0 ? 0 : rastgele(azamiYanitMs)));
    if (azamiYanitMs > 0) {
      yanitlayici = async (i) => {
        await saatim.bekle(yanitSureleri[(i.govde as { n: number }).n]!);
        return ARAMA();
      };
    }
    const gelisler: { an: number; islem: string }[] = [];
    for (let an = t0; gelisler.length < 40; an += rastgele(3) === 0 ? rastgele(15_000) : rastgele(1_500)) gelisler.push({ an, islem: ISLEMLER[rastgele(4)]! });

    const sonuclar: CagriSonucu[] = [];
    const sonucAnlari: number[] = [];
    let acikta = 0;
    /** Sanal saati `hedef`e götürür; aradaki her zamanlayıcıda durur ve bekçi işini bitirene (yeniden uyuyana ya da boşalana) kadar bekler. */
    const ilerle = async (hedef: number) => {
      for (;;) {
        for (let h = saatim.enYakin(); h === null ? acikta > 0 : h <= saatim.now; h = saatim.enYakin()) await gercekBekle(1);
        const sonraki = saatim.enYakin();
        if (sonraki === null || sonraki > hedef) break;
        saatim.now = sonraki;
      }
      saatim.now = Math.max(saatim.now, hedef);
    };
    for (const [n, g] of gelisler.entries()) {
      await ilerle(g.an);
      acikta++;
      void stub.cagir(istek("bedesten", g.islem, { govde: { n } })).then((s) => ((sonuclar[n] = s), (sonucAnlari[n] = saatim.now), acikta--));
      await stub.durum(); // çağrı bekçiye ulaştı
    }
    await ilerle(saatim.now + 300_000);
    expect(acikta).toBe(0);

    // Bağımsız benzetim: kesirli jetonla, gönderim sırası gözlenenden alınarak her işin gidebileceği en erken an.
    let jeton = 5;
    let jetonAni = t0;
    let onceki = -Infinity;
    let yanitBitti = -Infinity;
    const giden = istekler.map((i) => ({ an: i.zaman, islem: i.islem, n: (i.govde as { n: number }).n }));
    for (const g of giden) {
      let enErken = Math.max(gelisler[g.n]!.an, onceki + 3_500, yanitBitti);
      if (jetonlu(g.islem)) {
        enErken = Math.max(enErken, Math.round(jetonAni + Math.max(0, 1 - jeton) * 20_000));
        jeton = Math.min(5, jeton + (g.an - jetonAni) / 20_000) - 1;
        jetonAni = g.an;
        expect(jeton).toBeGreaterThan(-1e-6); // kaynağın kovası hiçbir zaman eksiye düşmez
      }
      expect(g.an, `${g.n}. çağrı (${g.islem})`).toBe(enErken); // ne erken (kural ihlali) ne geç (gereksiz bekleme)
      onceki = g.an;
      yanitBitti = g.an + yanitSureleri[g.n]!;
    }
    for (const tur of [true, false]) {
      const sira = giden.filter((g) => jetonlu(g.islem) === tur).map((g) => g.n);
      expect(sira).toEqual([...sira].sort((a, b) => a - b)); // aynı türdekiler geliş sırasıyla
    }
    const reddedilen = gelisler.flatMap((g, n) => (sonuclar[n]!.tamam ? [] : [{ ...g, sonuc: sonuclar[n]!, bekledi: sonucAnlari[n]! - g.an }]));
    expect(giden.length + reddedilen.length).toBe(40);
    expect(reddedilen.length).toBeGreaterThan(0);
    for (const r of reddedilen) {
      if (azamiYanitMs > 0 && r.bekledi === 0 && !r.sonuc.tamam && r.sonuc.ayrinti === "kuyruk_dolu") continue; // yanıtlar uzayınca sıra dolabilir: jetonsuz işe tek ret budur
      expect([jetonlu(r.islem), r.sonuc]).toEqual([true, JETON_YOK]);
    }
    for (const g of giden) if (jetonlu(g.islem)) expect(g.an - gelisler[g.n]!.an).toBeLessThanOrEqual(BEKLEME_AZAMI_MS); // jeton, çağıranı gitmiş işe harcanmaz
    const gecRetler = reddedilen.filter((r) => r.bekledi > 0);
    for (const r of gecRetler) expect(r.bekledi).toBeGreaterThan(BEKLEME_AZAMI_MS); // ret ya hemen gelir ya da 45 sn dolduktan sonra
    expect(gecRetler.length > 0).toBe(azamiYanitMs > 0);
  });
});

// ========================================================================================
// Kanarya
// ========================================================================================

describe("kanarya", () => {
  const kanarya = (kaynak: string) => istek(kaynak, "kanarya", { govde: {} });

  test("test_kanarya_sonucu_saklanir", async () => {
    yanitlayici = (i) => ARAMA(3, i.kaynak);
    const stub = await bekciAl("bedesten");
    const [sonuc] = await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
    expect(sonuc).toEqual(ARAMA(3).sonuc);
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`)).toEqual(["bedesten/kanarya"]);

    const { son_kanarya } = await stub.durum();
    expect(Object.keys(son_kanarya)).toEqual(["bedesten"]);
    expect(son_kanarya.bedesten).toEqual({
      kaynak: "bedesten",
      zaman: istanbulZamani(saatim.now),
      durum: "saglikli",
      toplam: 3,
    });
    expect(son_kanarya.bedesten!.zaman).toMatch(ZAMAN_KALIBI);
  });

  test.each([
    ["esik_tam_esit_saglikli", "bedesten", ARAMA(1), "saglikli", 1],
    ["esik_altinda_bozuk", "resmi_gazete", ARAMA(1, "resmi_gazete"), "bozuk", 1], // resmi_gazete beklenen_en_az: 2
    ["esik_ustunde_saglikli", "resmi_gazete", ARAMA(5, "resmi_gazete"), "saglikli", 5],
    ["sifir_bozuk", "bedesten", ARAMA(0), "bozuk", 0],
    // Bedesten `itemType` olayı: kaynak toplam bildirir ama hiçbir öğe ayrıştırılamadı (+ kayma uyarısı): yalnız `toplam`a bakan ölçüt "saglikli" derdi.
    ["toplam_dolu_oge_yok_kayma_uyarili_bozuk", "bedesten", KAYMA_ARAMASI(3470), "bozuk", 3470],
    ["toplam_dolu_oge_yok_uyarisiz_bozuk", "bedesten", basari({ ogeler: [], toplam: 3470, uyarilar: [] }), "bozuk", 3470],
    ["oge_yeterli_ama_kayma_uyarisi_bozuk", "bedesten", basari({ ...(ARAMA(2).sonuc as { veri: object }).veri, uyarilar: ["eksik_esas_no"] }), "bozuk", 2],
    ["oge_sayisi_esigin_altinda_bozuk", "resmi_gazete", basari({ ...(ARAMA(1, "resmi_gazete").sonuc as { veri: object }).veri, toplam: 12 }), "bozuk", 12], // resmi_gazete beklenen_en_az: 2
    ["kayma_olmayan_uyari_saglikli", "bedesten", basari({ ...(ARAMA(1).sonuc as { veri: object }).veri, uyarilar: ["boyut_kirpildi", "tr_uri_uretilemedi"] }), "saglikli", 1],
    // İnceleme B-I1: numara biçimi ve tanınmayan tür adı kayma sayılır (kanarya örneklemi küçüktür: aym/bedesten 3 kayıt); beklenen künye alanı kaybı uyarısız da bozuk yapar.
    ["esas_no_bicimi_bozuk", "bedesten", basari({ ...(ARAMA(1).sonuc as { veri: object }).veri, uyarilar: ["esas_no_bicimi"] }), "bozuk", 1],
    ["bilinmeyen_tur_bozuk", "bedesten", basari({ ...(ARAMA(1).sonuc as { veri: object }).veri, uyarilar: ["bilinmeyen_tur:YENITUR"] }), "bozuk", 1],
    ["alan_kaybi_birimAdi_daire_ve_tr_uri_bos_bozuk", "bedesten", basari({ ...ornekArama("bedesten", 1), ogeler: [{ ...ornekOge("bedesten", 1), daire: null, tr_uri: null }] }), "bozuk", 1],
    ["alan_kaybi_aym_karar_tarihi_bos_bozuk", "aym", basari({ ...ornekArama("aym", 1), ogeler: [{ ...ornekOge("aym", 1), karar_tarihi: null }] }), "bozuk", 1],
    ["alan_kaybi_yargitay_icin_alan_denetimi_yok_saglikli", "yargitay", basari({ ...ornekArama("yargitay", 1), ogeler: [{ ...ornekOge("yargitay", 1), daire: null, tr_uri: null }] }), "saglikli", 1], // adaptörü olmayan kaynakta denetim yok
    ["ogeler_yok_bozuk", "bedesten", basari({ toplam: 5, uyarilar: [] }), "bozuk", 5],
    ["toplam_yok_bozuk", "bedesten", basari({ sozluk: {} }), "bozuk", null],
    ["toplam_sayi_degil_bozuk", "bedesten", basari({ toplam: "5" }), "bozuk", null],
  ])("test_kanarya_%s", async (_ad, kaynak, yanit, durum, toplam) => {
    yanitlayici = () => yanit;
    const kova = testManifestleri.kaynaklar[kaynak as keyof typeof testManifestleri.kaynaklar].kova;
    const stub = await bekciAl(kova);
    await tamamlat(saatim, stub.cagir(kanarya(kaynak)));
    const kayit = (await stub.durum()).son_kanarya[kaynak]!;
    expect(kayit.durum).toBe(durum);
    expect(kayit.toplam).toBe(toplam);
    expect(kayit.sebep).toBeUndefined();
  });

  test("test_kanarya_erisilemedi_sebebiyle_saklanir", async () => {
    yanitlayici = () => hata("ayristirma_kaymasi", "x");
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
    expect((await stub.durum()).son_kanarya.bedesten).toEqual({
      kaynak: "bedesten",
      zaman: istanbulZamani(saatim.now),
      durum: "erisilemedi",
      toplam: null,
      sebep: "ayristirma_kaymasi",
    });
  });

  test("test_kanarya_tr_isci_cevrimdisi_donerse_erisilemedi_saklanir", async () => {
    yanitlayici = () => hata("tr_isci_cevrimdisi", "ag");
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
    expect((await stub.durum()).son_kanarya.bedesten).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "tr_isci_cevrimdisi" });
  });

  test("test_kanarya_kaynak_basina_saklanir_ve_en_sonuncu_kalir", async () => {
    const stub = await bekciAl("cumhurbaskanligi");
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    await tamamlat(saatim, stub.cagir(kanarya("resmi_gazete")), stub.cagir(kanarya("mevzuat_gov")));
    let { son_kanarya } = await stub.durum();
    expect(Object.keys(son_kanarya).sort()).toEqual(["mevzuat_gov", "resmi_gazete"]);
    expect(son_kanarya.resmi_gazete!.durum).toBe("bozuk");
    expect(son_kanarya.mevzuat_gov!.durum).toBe("saglikli");

    yanitlayici = (i) => ARAMA(2, i.kaynak);
    await tamamlat(saatim, stub.cagir(kanarya("resmi_gazete")));
    son_kanarya = (await stub.durum()).son_kanarya;
    expect(son_kanarya.resmi_gazete!.durum).toBe("saglikli");
    expect(son_kanarya.mevzuat_gov!.durum).toBe("saglikli");
  });

  // Kanarya tek işte birkaç istek atabilir (Resmî Gazete: gazetesiz günde geriye bakar). Kova Cumhurbaşkanlığı'nındır: üç saniyede birden sık istek iki siteyi de bize kapatabilir.
  test("kanaryanın son isteğinden sonraki iş de kova aralığını (3 sn) bekler; bekçi yeniden oluşsa da", async () => {
    for (const m of [paketliManifestler, testManifestleri]) for (const k of ["resmi_gazete", "mevzuat_gov"] as const) expect(m.kaynaklar[k].hiz).toMatchObject({ istek: 1, saniye: 3 });
    let stub = await bekciAl("cumhurbaskanligi");
    let sonIstek = 0;
    yanitlayici = (i) => {
      if (i.islem !== "kanarya") return ARAMA(1, i.kaynak);
      sonIstek = saatim.now += 6000; // üçüncü istek ilkinden 6 sn sonra gider
      saatim.now += 300;
      return ARAMA(2, i.kaynak);
    };
    await tamamlat(saatim, stub.cagir(kanarya("resmi_gazete")), stub.cagir(istek("mevzuat_gov", "ara", { govde: { ifade: "borçlar", tur: 1 } })));
    expect(istekler.map((i) => i.kaynak)).toEqual(["resmi_gazete", "mevzuat_gov"]);
    expect(istekler[1]!.zaman - sonIstek).toBeGreaterThanOrEqual(3000);

    await tamamlat(saatim, stub.cagir(kanarya("resmi_gazete")));
    stub = await bekciYenidenOlustur("cumhurbaskanligi");
    await tamamlat(saatim, stub.cagir(istek("mevzuat_gov", "ara", { govde: { ifade: "borçlar", tur: 1 } })));
    expect(istekler.at(-1)!.zaman - sonIstek).toBeGreaterThanOrEqual(3000);
  });

  test("istisna fırlatan kanaryadan sonra da aralık korunur", async () => {
    const stub = await bekciAl("cumhurbaskanligi");
    let sonIstek = 0;
    yanitlayici = (i) => {
      if (i.islem !== "kanarya") return ARAMA(1, i.kaynak);
      sonIstek = saatim.now += 6000;
      throw new Error("çağırıcı düştü");
    };
    await tamamlat(saatim, stub.cagir(kanarya("resmi_gazete")), stub.cagir(istek("mevzuat_gov", "ara", { govde: { ifade: "borçlar", tur: 1 } })));
    expect(istekler.at(-1)!.zaman - sonIstek).toBeGreaterThanOrEqual(3000);
  });

  test("yeniden denenen kanaryadan kaynağa yalnız günün sırası geçer; düşen günün sırası çağırana döner", async () => {
    const stub = await bekciAl("cumhurbaskanligi");
    yanitlayici = () => ({ sonuc: { tamam: false, sebep: "http_503", kanaryaSirasi: 1 }, retryAfterSn: 5 });
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("resmi_gazete", "kanarya", { govde: { sira: 1, sizinti: "x" } })));
    expect(istekler.map((i) => i.govde)).toEqual([{ sira: 1 }]);
    expect(sonuc).toStrictEqual({ tamam: false, sebep: "http_503", kanaryaSirasi: 1, retryAfterSn: 5 });
    await tamamlat(saatim, stub.cagir(istek("resmi_gazete", "kanarya", { govde: { sira: "1" } })));
    expect(istekler.at(-1)!.govde).toEqual({});
  });

  test("test_kanarya_sonucu_bekci_yeniden_olusunca_depodan_gelir", async () => {
    yanitlayici = (i) => ARAMA(3, i.kaynak);
    let stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
    const once = (await stub.durum()).son_kanarya;
    stub = await bekciYenidenOlustur("bedesten");
    expect((await stub.durum()).son_kanarya).toEqual(once);
  });

  test("test_devre_aciksa_kanarya_calismaz_ve_son_sonucun_uzerine_yazmaz", async () => {
    const stub = await bekciAl("bedesten");
    yanitlayici = (i) => ARAMA(3, i.kaynak);
    await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
    const once = (await stub.durum()).son_kanarya;

    yanitlayici = () => hata("hiz_siniri");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara"))); // devreyi açar
    expect(await stub.cagir(kanarya("bedesten"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(istekler.map((i) => i.islem)).toEqual(["kanarya", "ara"]); // ikinci kanarya gitmedi
    expect((await stub.durum()).son_kanarya).toEqual(once); // ölçülmeyen şey kaydedilmez
  });
});

// ========================================================================================
// Şema ve gizlilik
// ========================================================================================

describe("şema ve gizlilik", () => {
  test("test_hata_ayrintisiz_gelirse_ayrinti_anahtari_yok", async () => {
    yanitlayici = () => hata("indeks_yok");
    const stub = await bekciAl("bedesten");
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonuc).toStrictEqual({ tamam: false, sebep: "indeks_yok" });
  });

  test("test_cagri_anahtari_ham_govde_icermez", async () => {
    const govde = { phrase: "gizli-sorgu-metni", turler: ["YARGITAYKARARI"], kisi: "Ayşe Yılmaz" };
    const anahtar = await cagriAnahtari("bedesten", "ara", govde);
    expect(anahtar).toMatch(/^[0-9a-f]{64}$/);
    for (const parca of ["gizli", "sorgu", "metni", "YARGITAY", "Ayşe", "Yılmaz", "phrase", "turler", "bedesten", "ara"]) {
      expect(anahtar).not.toContain(parca);
    }
  });

  test("test_cagri_anahtari_kanonik_ve_ayirt_edici", async () => {
    const a = await cagriAnahtari("bedesten", "ara", { b: 1, a: { y: [1, { q: 2, p: 3 }], x: null } });
    // Anahtar sırası ve iç içe nesne sırası önemsiz.
    expect(await cagriAnahtari("bedesten", "ara", { a: { x: null, y: [1, { p: 3, q: 2 }] }, b: 1 })).toBe(a);
    // sha256(kaynak \n islem \n kanonik JSON) — kanonik JSON: anahtarlar sıralı, boşluksuz.
    const beklenen = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode('bedesten\nara\n{"a":{"x":null,"y":[1,{"p":3,"q":2}]},"b":1}')));
    expect(a).toBe([...beklenen].map((b) => b.toString(16).padStart(2, "0")).join(""));
    // Dizi sırası, değer, kaynak ve işlem ayırt edilir.
    const farkli = [
      await cagriAnahtari("bedesten", "ara", { b: 1, a: { y: [{ q: 2, p: 3 }, 1], x: null } }),
      await cagriAnahtari("bedesten", "ara", { b: 2, a: { y: [1, { q: 2, p: 3 }], x: null } }),
      await cagriAnahtari("yargitay", "ara", { b: 1, a: { y: [1, { q: 2, p: 3 }], x: null } }),
      await cagriAnahtari("bedesten", "getir", { b: 1, a: { y: [1, { q: 2, p: 3 }], x: null } }),
    ];
    expect(new Set([a, ...farkli]).size).toBe(5);
    // Ayırıcı belirsizlik yaratmaz: ("ab","c") ile ("a","bc") aynı anahtarı vermez.
    expect(await cagriAnahtari("ab", "c", {})).not.toBe(await cagriAnahtari("a", "bc", {}));
  });

  // Bozuk kanaryanın NEDENİ saklanan sonuçta/`kaynak_saglik` çıktısında yoktur (sözleşme alanı değil); operatör için günlüğe sabit, metinsiz bir kod yazılır (inceleme B-M3).
  describe("kanarya bozuk nedeni günlüğü", () => {
    function gunlukTut(): string[] {
      const yazilan: string[] = [];
      for (const yontem of ["log", "info", "warn", "error", "debug"] as const) {
        vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
      }
      return yazilan;
    }
    const kanarya = (kaynak: string) => istek(kaynak, "kanarya", { govde: {} });
    const alanKaybi = () => basari({ ...ornekArama("bedesten", 1), ogeler: [{ ...ornekOge("bedesten", 1), daire: null, tr_uri: null }] });

    test.each<[string, () => TrIsciYaniti, string]>([
      ["kayma_uyarisi", () => KAYMA_ARAMASI(3470), "kayma_uyarisi"],
      ["esik_oge", () => basari({ ogeler: [], toplam: 3470, uyarilar: [] }), "esik_oge"],
      ["esik_toplam", () => ARAMA(0), "esik_toplam"],
      ["yanit_bicimi", () => basari({ toplam: 5 }), "yanit_bicimi"],
      ["alan_kaybi", alanKaybi, "alan_kaybi"],
    ])("test_gunluk_kanarya_bozuk_nedeni_%s", async (_ad, yanit, neden) => {
      const yazilan = gunlukTut();
      yanitlayici = yanit;
      const stub = await bekciAl("bedesten");
      await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
      expect((await stub.durum()).son_kanarya.bedesten!.durum).toBe("bozuk");

      expect(yazilan).toHaveLength(2); // gönderim + bozuk nedeni
      const [gonderim, bozuk] = yazilan.map((s) => JSON.parse(s) as Record<string, unknown>);
      expect(gonderim).toMatchObject({ islem: "kanarya", olay: "gonderildi" });
      expect(Object.keys(bozuk!).sort()).toEqual(["islem", "kaynak", "kova", "neden", "olay", "zaman"]);
      expect(bozuk).toMatchObject({ kova: "bedesten", kaynak: "bedesten", islem: "kanarya", olay: "kanarya_bozuk", neden });
      expect(bozuk!.zaman).toBe(istanbulZamani(saatim.now));
      expect(KANARYA_BOZUK_NEDENLERI as readonly string[]).toContain(bozuk!.neden);
      expect(yazilan.join("\n")).not.toMatch(/daire|tr_uri|3470|sentetik|Yargıtay/); // kaynaktan gelen metin/sayı günlüğe girmez
      // Neden saklanır: `kaynak_saglik` gösterir, günlüğe bakmak gerekmez.
      expect((await stub.durum()).son_kanarya.bedesten).toEqual({ kaynak: "bedesten", zaman: istanbulZamani(saatim.now), durum: "bozuk", toplam: expect.toSatisfy((x: unknown) => x === null || typeof x === "number"), neden });

      yanitlayici = () => ARAMA(3);
      await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
      expect(Object.keys((await stub.durum()).son_kanarya.bedesten!).sort()).toEqual(["durum", "kaynak", "toplam", "zaman"]); // düzelen kanaryada eski neden kalmaz
    });

    // Manifestin kanarya bloğu bekçiye bütün geçer: yalnız en az öge sayısı geçseydi bu iki yanıt sağlıklı görünürdü.
    test.each([
      ["toplam, beklenen_toplam'ın altında", 5, 900, "esik_toplam"],
      ["tarih, sorulan aralığın dışında", 5, 3470, "aralik_disi"],
      ["toplam yeterli, tarih aralıkta", 5, 3470, null],
    ] as const)("manifestteki ölçütlerin hepsine bakılır: %s", async (_ad, n, toplam, neden) => {
      const yazilan = gunlukTut();
      const stub = await bekciAl("bedesten", manifestDegistir((m) => Object.assign(m.kaynaklar.bedesten.kanarya, { beklenen_toplam: 1700, ...(neden === "aralik_disi" ? { govde: { ...m.kaynaklar.bedesten.kanarya.govde, tarih_bas: "2026-01-01", tarih_bit: "2026-12-31" } } : {}) })));
      yanitlayici = () => basari(ornekArama("bedesten", n, toplam));
      await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
      expect((await stub.durum()).son_kanarya.bedesten!.durum).toBe(neden === null ? "saglikli" : "bozuk");
      expect(yazilan.map((s) => (JSON.parse(s) as { neden?: string }).neden).filter((x) => x !== undefined)).toEqual(neden === null ? [] : [neden]);
    });

    test("test_gunluk_kanarya_saglikli_ve_erisilemedi_ek_satir_yazmaz", async () => {
      const yazilan = gunlukTut();
      const stub = await bekciAl("bedesten");
      yanitlayici = () => ARAMA(3);
      await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
      yanitlayici = () => hata("zaman_asimi");
      await tamamlat(saatim, stub.cagir(kanarya("bedesten")));
      expect(yazilan.map((s) => (JSON.parse(s) as { olay: string }).olay)).toEqual(["gonderildi", "gonderildi"]);
    });
  });

  test("test_gunluk_satiri_yalniz_izinli_alanlari_icerir_ve_govde_sizmaz", async () => {
    const yazilan: string[] = [];
    for (const yontem of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
    }
    yanitlayici = (i) => ARAMA(1, i.kaynak);
    const stub = await bekciAl("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara", { govde: { phrase: "gizli-sorgu-metni" } })));

    expect(yazilan).toHaveLength(1);
    const satir = JSON.parse(yazilan[0]!);
    expect(Object.keys(satir).sort()).toEqual(["islem", "kaynak", "kova", "olay", "zaman"]);
    expect(satir).toMatchObject({ kova: "bedesten", kaynak: "bedesten", islem: "ara", olay: "gonderildi" });
    expect(satir.zaman).toMatch(ZAMAN_KALIBI);
    expect(satir.zaman).toBe(istanbulZamani(saatim.now));
    const hepsi = yazilan.join("\n");
    // Sorgu metni ve kapının sırları (geliştirme anahtarı, sahip e-postası) günlüğe girmez.
    expect(env.GELISTIRME_API_ANAHTARI).toBeTruthy();
    expect(env.SAHIP_EPOSTA).toBeTruthy();
    for (const sir of ["gizli-sorgu-metni", env.GELISTIRME_API_ANAHTARI, env.SAHIP_EPOSTA]) {
      expect(hepsi).not.toContain(String(sir));
    }
  });

  test("test_durum_baslangicta_kapali_ve_bos_kanarya", async () => {
    const stub = await bekciAl("aym");
    expect(await stub.durum()).toEqual({ devre: "kapali", son_kanarya: {} });
  });
});

// ========================================================================================
// Kalıcı gönderim zamanı (write-ahead): hız aralığı bekçi yeniden başlasa da korunur
// ========================================================================================

/** Bekçinin deposuna test için doğrudan yazar/okur (bekçinin bağlamında). */
const depoyaYaz = (stub: Stub, anahtar: string, deger: unknown) =>
  runInDurableObject(stub, (_bekci: KovaBekcisi, durum) => durum.storage.put(anahtar, deger));
const depodanOku = (stub: Stub, anahtar: string) =>
  runInDurableObject(stub, (_bekci: KovaBekcisi, durum) => durum.storage.get<unknown>(anahtar));

/** Gönderimden önceki yazma mı (write-ahead: `son_gonderim`, jeton isteyen işte `jeton` ile birlikte)? Sonuç yazmaları (devre, kanarya) bu değildir; kanaryanınki ikinci damgayı da taşır. */
const yazmaOnceMi = (girdi: unknown): boolean => girdi === "son_gonderim" || (typeof girdi === "object" && girdi !== null && "son_gonderim" in girdi && !("son_kanarya" in girdi));

/** `put`'u bozar: yazma-önce kaydı `yazmaOnceGecer` ise gerçekten yapılır; öbür yazmalar (devre, kanarya) hata verir. */
async function depoBozKoy(stub: Stub, yazmaOnceGecer: boolean): Promise<{ mockRestore(): void }> {
  let casus: { mockRestore(): void } | undefined;
  await runInDurableObject(stub, (_bekci: KovaBekcisi, durum) => {
    const depo = durum.storage as any;
    const orijinal = depo.put.bind(depo);
    casus = vi.spyOn(depo, "put").mockImplementation((...a: any[]) =>
      yazmaOnceGecer && yazmaOnceMi(a[0]) ? orijinal(...a) : Promise.reject(new Error("kasıtlı-depo-hata-iletisi")),
    );
  });
  return casus!;
}

/**
 * Yazma gecikmesi δ'yı taklit eder: `yer` "put" ise `son_gonderim` yazısı sırasında, "sync" ise `storage.sync()` sırasında
 * sahte saat ilerler (işlem yine yapılır). Üretimde `put` neredeyse hemen döner ve gecikme `sync()`'te görünür; ikisi de
 * sınanır. n. çağrı `gecikmeler[n]` kadar sürer (liste biterse sonuncusu tekrarlanır).
 */
async function yavasDepoKoy(stub: Stub, yer: "put" | "sync", ...gecikmeler: number[]): Promise<void> {
  await runInDurableObject(stub, (_bekci: KovaBekcisi, durum) => {
    const depo = durum.storage as any;
    const orijinal = depo[yer].bind(depo);
    let sira = 0;
    vi.spyOn(depo, yer).mockImplementation(async (...a: any[]) => {
      const sonuc = await orijinal(...a);
      if (yer === "sync" || yazmaOnceMi(a[0])) saatim.now += gecikmeler[Math.min(sira++, gecikmeler.length - 1)]!;
      return sonuc;
    });
  });
}

const YERLER = ["put", "sync"] as const;

/** `console.error` satırlarını toplar (testin sonunda `vi.restoreAllMocks` geri alır). */
function hataGunlugunuTopla(): string[] {
  const satirlar: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
  return satirlar;
}

describe("kalıcı gönderim zamanı", () => {
  test("test_bekci_yeniden_olusunca_hiz_araligi_tam_korunur", async () => {
    let stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(istekler[0]!.zaman).toBe(t0);

    stub = await bekciYenidenOlustur("bedesten"); // sahte saat ilerlemedi
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    // Gerçek önceki gönderimden bu yana en az bir aralık geçti, hemen gönderilmedi. (Depodaki damga ileri tarihli olduğundan
    // bekçi şimdiden itibaren bir aralık bekler: tam 3500.)
    expect(istekler[1]!.zaman - istekler[0]!.zaman).toBeGreaterThanOrEqual(3500);
    expect(istekler[1]!.zaman - istekler[0]!.zaman).toBe(3500);
  });

  test("test_gonderim_zamani_gonderimden_once_depoya_yazilir", async () => {
    const bekleyen = askiya();
    yanitlayici = () => bekleyen.bekle();
    const stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    const cagri = stub.cagir(istek("bedesten", "ara"));
    await kosulBekle(() => istekler.length === 1, "ilk istek");
    // İstek hâlâ uçuşta; damga çoktan kalıcı ve `YENIDEN_BASLAMA_PAYI_MS` ileri tarihli.
    expect(YENIDEN_BASLAMA_PAYI_MS).toBe(1000);
    expect(await depodanOku(stub, "son_gonderim")).toBe(t0 + YENIDEN_BASLAMA_PAYI_MS);
    bekleyen.birak(() => ARAMA());
    await tamamlat(saatim, cagri);
  });

  test.each(YERLER)("test_degisken_yazma_gecikmesinde_%s_ayni_bekcide_gercek_gonderimler_arasi_aralik_korunur", async (yer) => {
    // Birinci yazma 400 ms, ikincisi 0 ms sürer: aralık yazma anlarından değil GERÇEK gönderimlerden ölçülür.
    const stub = await bekciAl("bedesten");
    await yavasDepoKoy(stub, yer, 400, 0);
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")), stub.cagir(istek("bedesten", "ara")));
    expect(istekler).toHaveLength(2);
    expect(istekler[1]!.zaman - istekler[0]!.zaman).toBeGreaterThanOrEqual(3500);
  });

  // Yazma gecikmesi δ (damga yazılırken ya da sync sırasında saat ilerler) ve yeniden başlama gecikmesi (gerçek gönderimden sonra)
  // için tablo: her birleşimde, yeniden başlayan bekçinin ikinci gönderimi GERÇEK ilk gönderimden en az bir aralık sonradır.
  test.each(
    YERLER.flatMap((yer) =>
      [
        [0, 0],
        [400, 0], // δ=400 ms, hemen yeniden başlama: damga şimdiden ileride → şimdiden bir aralık
        [400, 300],
        [400, 599], // damga (t0+1000) hâlâ ileride
        [400, 600], // şimdi == damga
        [400, 601], // damga geçmişte → aralık damgadan sayılır
        [400, 5000],
        [999, 0], // pay'a çok yakın δ
        [999, 1], // şimdi == damga (t0+1000)
        [999, 2],
      ].map(([delta, yenidenBaslama]) => [yer, delta!, yenidenBaslama!] as const),
    ),
  )("test_yazma_gecikmesi_%s_%ims_yeniden_baslama_gecikmesi_%ims_gercek_gonderimden_aralik_korunur", async (yer, delta, yenidenBaslama) => {
    let stub = await bekciAl("bedesten");
    await yavasDepoKoy(stub, yer, delta);
    const t0 = saatim.now;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(istekler[0]!.zaman).toBe(t0 + delta); // gerçek gönderim, yazma (ve sync) bittikten sonra

    stub = await bekciYenidenOlustur("bedesten");
    saatim.now += yenidenBaslama;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(istekler[1]!.zaman - istekler[0]!.zaman).toBeGreaterThanOrEqual(3500);
  });

  test.each(YERLER)("test_yazma_%s_pay_kadar_ya_da_daha_uzun_surerse_istek_gonderilmez_ve_yavas_depo_satiri_yazilir", async (yer) => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    await yavasDepoKoy(stub, yer, YENIDEN_BASLAMA_PAYI_MS); // damga gerçek gönderimi örtmez
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    expect(istekler).toHaveLength(0);
    // Yavaş depo gerçek bir hatadan ayrı sabit satırla ayrılır (ve `bekci_ic_hata` satırı yazılmaz).
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_depo_yavas", kova: "bedesten" })]);
  });

  test.each(YERLER)("test_yazma_%s_pay_altinda_sureyse_istek_gider", async (yer) => {
    const stub = await bekciAl("bedesten");
    await yavasDepoKoy(stub, yer, YENIDEN_BASLAMA_PAYI_MS - 1);
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonuc.tamam).toBe(true);
    expect(istekler).toHaveLength(1);
  });

  test("test_sync_basarisiz_olursa_istek_gonderilmez_ic_hata_doner_ve_pompa_sonraki_cagriya_hizmet_eder", async () => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    let casus: { mockRestore(): void } | undefined;
    await runInDurableObject(stub, (_bekci: KovaBekcisi, durum) => {
      casus = vi.spyOn(durum.storage as any, "sync").mockRejectedValue(new Error("kasıtlı-sync-hata-iletisi"));
    });
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    expect(istekler).toHaveLength(0);
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_ic_hata", kova: "bedesten" })]);
    expect(hatalar.join("")).not.toContain("kasıtlı");

    casus!.mockRestore();
    const [sonraki] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonraki.tamam).toBe(true);
    expect(istekler).toHaveLength(1);
  });

  // Aralık damgası, jeton istemeyen işle sınanır: jeton kaydı olmayan depoda jetonlu iş ayrıca dolumu bekler («jeton kovası» bölümü).
  test.each([
    ["metin", "bozuk"],
    ["sonsuz", Infinity],
    ["eksi_sonsuz", -Infinity],
    ["nan", NaN],
    ["null", null],
    ["nesne", {}],
  ])("test_depodaki_gecersiz_damga_%s_yok_sayilir_ilk_istek_hemen_gider", async (_ad, damga) => {
    let stub = await bekciAl("bedesten");
    await depoyaYaz(stub, "son_gonderim", damga);
    stub = await bekciYenidenOlustur("bedesten");
    const t0 = saatim.now;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")));
    expect(istekler[0]!.zaman).toBe(t0);
    expect(saatim.bekleyenSayisi).toBe(0);
  });

  test("test_depodaki_gecerli_damga_yuklenir_ve_aralik_ondan_sayilir", async () => {
    let stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    await depoyaYaz(stub, "son_gonderim", t0 - 1000); // 1 sn önce gönderilmiş
    stub = await bekciYenidenOlustur("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")));
    expect(istekler[0]!.zaman - t0).toBe(2500); // 3500 - 1000
  });

  test("test_ileri_tarihli_depo_damgasi_en_cok_bir_aralik_bekletir", async () => {
    let stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    await depoyaYaz(stub, "son_gonderim", t0 + 10 * 60_000); // saat geri alınmış ya da bozuk kayıt: 10 dk ileride
    stub = await bekciYenidenOlustur("bedesten");
    await tamamlat(saatim, stub.cagir(istek("bedesten", "mevzuat_ara")));
    expect(istekler[0]!.zaman - t0).toBe(3500);
  });

  test("test_saat_geriye_giderse_en_cok_bir_aralik_beklenir", async () => {
    const stub = await bekciAl("bedesten");
    const t0 = saatim.now;
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    saatim.now = t0 - 600_000; // saat 10 dk geri alındı
    await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(istekler[1]!.zaman).toBe(t0 - 600_000 + 3500);
  });

  test("test_damga_yazilamazsa_istek_gonderilmez_ic_hata_doner_ve_pompa_sonraki_cagriya_hizmet_eder", async () => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    const casus = await depoBozKoy(stub, false); // `son_gonderim` yazısı da hata verir
    const sonuc = await stub.cagir(istek("bedesten", "ara"));
    expect(sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    expect(istekler).toHaveLength(0); // yazılamayan damgayla istek gitmez
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_ic_hata", kova: "bedesten" })]); // iletisiz, yığınsız sabit satır
    expect(hatalar.join("")).not.toContain("kasıtlı");

    casus.mockRestore();
    const [sonraki] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonraki.tamam).toBe(true);
    expect(istekler).toHaveLength(1);
  });
});

// ========================================================================================
// Depo hataları gerçek sonucu ve devreyi etkilemez; iç hatalar sabit satırla günlüğe girer
// ========================================================================================

describe("depo ve iç hatalar", () => {
  test("test_devre_yazilamasa_bile_gercek_sonuc_doner_ve_devre_bellekte_acilir", async () => {
    const hatalar = hataGunlugunuTopla();
    yanitlayici = () => hata("hiz_siniri", "http_429");
    let stub = await bekciAl("bedesten");
    await depoBozKoy(stub, true); // yalnız devre/kanarya yazıları hata verir
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonuc).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "http_429" }); // iç hata ile değiştirilmedi
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_depo_hatasi", kova: "bedesten" })]);
    expect(hatalar.join("")).not.toContain("kasıtlı");

    // Devre bellekte açıldı: sonraki çağrı kaynağa gitmez.
    expect((await stub.durum()).devre).toBe("acik");
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "hiz_siniri" });
    expect(istekler).toHaveLength(1);

    // Yalnız kalıcılık kaybolur: yeniden oluşan bekçi devreyi bilmez.
    stub = await bekciYenidenOlustur("bedesten");
    expect((await stub.durum()).devre).toBe("kapali");
  });

  test("test_kanarya_yazilamasa_bile_gercek_sonuc_doner_ve_kayit_bellekte_kalir", async () => {
    const hatalar = hataGunlugunuTopla();
    yanitlayici = (i) => ARAMA(3, i.kaynak);
    const stub = await bekciAl("bedesten");
    await depoBozKoy(stub, true);
    const [sonuc] = await tamamlat(saatim, stub.cagir(istek("bedesten", "kanarya", { govde: {} })));
    expect(sonuc).toEqual(ARAMA(3).sonuc);
    expect((await stub.durum()).son_kanarya.bedesten).toMatchObject({ durum: "saglikli", toplam: 3 });
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_depo_hatasi", kova: "bedesten" })]);
  });

  test("test_catch_all_cagirani_cozer_pompa_ayakta_kalir_ve_yalniz_sabit_satir_yazilir", async () => {
    const hatalar = hataGunlugunuTopla();
    const stub = await bekciAl("bedesten");
    // Günlük satırı (gönderimden hemen önce) bir kez patlar: `isle` içinde beklenmeyen istisna.
    let patladi = false;
    vi.spyOn(console, "log").mockImplementation((satir: unknown) => {
      if (!patladi && String(satir).includes('"gonderildi"')) {
        patladi = true;
        throw new Error("kasıtlı-log-hatası-gizli-sorgu-metni");
      }
    });

    const ilk = await stub.cagir(istek("bedesten", "ara", { govde: { phrase: "gizli-sorgu-metni" } }));
    expect(ilk).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    expect(istekler).toHaveLength(0);
    expect(hatalar).toEqual([JSON.stringify({ olay: "bekci_ic_hata", kova: "bedesten" })]);
    for (const sizinti of ["kasıtlı", "gizli-sorgu-metni", "Error", " at "]) expect(hatalar.join("")).not.toContain(sizinti);

    // Pompa düşmedi: sonraki çağrı normal işlenir.
    const [ikinci] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(ikinci.tamam).toBe(true);
    expect(istekler).toHaveLength(1);
  });

  test("test_catch_all_hata_gunlugu_de_patlarsa_cagiran_yine_cozulur", async () => {
    const stub = await bekciAl("bedesten");
    vi.spyOn(console, "error").mockImplementation(() => {
      throw new Error("günlük yazılamıyor");
    });
    let patladi = false;
    vi.spyOn(console, "log").mockImplementation((satir: unknown) => {
      if (!patladi && String(satir).includes('"gonderildi"')) {
        patladi = true;
        throw new Error("kasıtlı");
      }
    });
    expect(await stub.cagir(istek("bedesten", "ara"))).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "bekci_ic_hata" });
    const [sonraki] = await tamamlat(saatim, stub.cagir(istek("bedesten", "ara")));
    expect(sonraki.tamam).toBe(true);
  });

  test("test_ic_yardimcilar_ve_bellek_durumu_rpc_yuzeyinde_degildir", async () => {
    // RPC yüzeyi YALNIZ sınıf prototipindeki yöntemlerdir (örneğin kendi özellikleri RPC ile erişilemez). İç yardımcılar `#` özeldir; hiçbiri listelenmez.
    // Aşağıdaki ikinci denetim yüzey değil, savunma derinliğidir: bellek durumu (kuyruk, tek uçuş, devre, damga) örnek özelliği olarak sızmamalı; çerçevenin
    // alanları (`ctx`, `env`) ve testlerin enjeksiyon alanları (`saat`, `manifestler`, `kaynakKatmaniYukle`, `kaynakCagir`) dışında örnek özelliği yoktur.
    // (RPC ile çağırmayı denemek yerine yüzeyin kendisi sınanır: reddedilen RPC, test havuzunda işlenmeyen bir ret olarak raporlanır.)
    expect(Object.getOwnPropertyNames(KovaBekcisi.prototype).sort()).toEqual(["cagir", "constructor", "durum", "gunlukPay"]);
    const stub = await bekciAl("bedesten");
    const kendiOzellikleri = await runInDurableObject(stub, (bekci: KovaBekcisi) =>
      Object.getOwnPropertyNames(bekci).filter((ad) => !["ctx", "env", "saat", "manifestler", "kaynakKatmaniYukle", "kaynakCagir"].includes(ad)),
    );
    expect(kendiOzellikleri).toEqual([]); // kuyruk, tek uçuş tablosu, devre, damga: hiçbiri örnek özelliği değil
  });
});

// ========================================================================================
// Süreç içi çağırıcı bekçi içinde (Task 4 inceleme M5)
// ========================================================================================

describe("süreç içi çağırıcı", () => {
  const UA_ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
  const ARAMA_SONUCU = { ogeler: [], toplam: 0, uyarilar: [] };
  const geriAl: Array<() => void> = [];

  afterEach(() => {
    while (geriAl.length > 0) geriAl.pop()!();
  });

  /** Gerçek kayıt defterine sahte `aym` adaptörü koyar; eski kayıt (varsa) test sonunda geri gelir. */
  function adaptorKur(ara: (govde: Record<string, unknown>) => Promise<unknown>): void {
    const onceki = adaptorBul("aym");
    adaptorSil("aym");
    kaydet({ kimlik: "aym", islemler: { ara: async (_istemci, govde) => ara(govde) } });
    geriAl.push(() => {
      adaptorSil("aym");
      if (onceki !== undefined) kaydet(onceki);
    });
  }

  /** Bekçiye GERÇEK çağırıcı verilir (HTTP sahtesi değil); yalnız manifestler (aktif), 50 ms'lik işlem sınırı ve UA ortamı test içindir. */
  async function gercekCagiriciliBekci(): Promise<Stub> {
    const stub = await bekciAl("aym");
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      bekci.kaynakCagir = (_env, kaynak, islem, govde) =>
        kaynakCagirAyrintili(UA_ENV, kaynak, islem, govde, { manifestler: testManifestleri, zamanAsimiMs: 50, gunluk: () => undefined });
    });
    return stub;
  }

  const sorgulu = (sorgu: string) => istek("aym", "ara", { govde: { tip: "BireyselBasvuru", sorgu } });

  test("test_zaman_asimi_ve_istisna_yuvayi_birakir_sonraki_kuyruk_ogesi_calisir", async () => {
    const gorulen: string[] = [];
    adaptorKur(async (govde) => {
      gorulen.push(String(govde.sorgu));
      if (govde.sorgu === "yavas") return new Promise(() => undefined); // hiç dönmez: 50 ms'lik sınırı aşar
      if (govde.sorgu === "patla") throw new TypeError("gizli-iletisi");
      return ARAMA_SONUCU;
    });
    const hatalar: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void hatalar.push(a.map(String).join(" ")));
    const stub = await gercekCagiriciliBekci();

    // Üç çağrı aynı kovada kuyruğa girer: zaman aşımı, beklenmeyen istisna, normal çağrı (kuyruk sırası belirsiz olduğundan sonuçlar çağrı başına eşlenir).
    const [yavas, patlayan, tamam] = await tamamlat(saatim, stub.cagir(sorgulu("yavas")), stub.cagir(sorgulu("patla")), stub.cagir(sorgulu("tamam")));
    expect(yavas).toEqual({ tamam: false, sebep: "zaman_asimi", ayrinti: "islem_suresi" });
    expect(patlayan).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "ic_hata" });
    expect(tamam).toEqual({ tamam: true, veri: ARAMA_SONUCU });
    expect(JSON.stringify([yavas, patlayan, tamam])).not.toContain("gizli");
    expect([...gorulen].sort()).toEqual(["patla", "tamam", "yavas"]); // üçü de adaptöre ulaştı

    // Yuva bırakıldı: bekçi pompası takılmadı, sonraki çağrı da çalışır; ne zaman aşımı ne istisna devreyi açtı.
    const [sonraki] = await tamamlat(saatim, stub.cagir(sorgulu("sonraki")));
    expect(sonraki).toEqual({ tamam: true, veri: ARAMA_SONUCU });
    expect((await stub.durum()).devre).toBe("kapali");
    expect(hatalar.filter((h) => h.includes("bekci_"))).toEqual([]); // bekçi `IC_HATA` yoluna düşmedi
    expect(istekler).toHaveLength(0); // sahte çağırıcıya düşülmedi: gerçek çağırıcı kullanıldı
  });

  test("test_isci_semasina_uymayan_sonuc_ayristirma_isci_semasi_devreyi_acmaz", async () => {
    // Adaptör `IsciCevabi`'na uymayan bir sonuç (nesne olmayan değer) döndürür: gerçek çağırıcı onu `ayristirma/isci_semasi` yapar; bekçi aynen iletir ve devreyi açmaz.
    adaptorKur(async () => "bicim");
    const stub = await gercekCagiriciliBekci();
    const [sonuc] = await tamamlat(saatim, stub.cagir(sorgulu("a")));
    expect(sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "isci_semasi" });
    expect((await stub.durum()).devre).toBe("kapali"); // ayristirma devreyi açmaz
  });

  test("test_adaptor_hatasi_retry_after_bekcide_devreyi_acar_gercek_cagirici", async () => {
    // Çağırıcının `retryAfterSn`'i ve sebebi bekçinin devre kararına ulaşır: `hiz_siniri` + 300 sn → devre 300 sn.
    adaptorKur(async () => {
      throw new AdaptorHatasi("hiz_siniri", "HTTP 429", 300);
    });
    const stub = await gercekCagiriciliBekci();
    const [ilk] = await tamamlat(saatim, stub.cagir(sorgulu("a")));
    expect(ilk).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    const durum = await stub.durum();
    expect(durum.devre).toBe("acik");
    expect(durum.acik_kadar).toBe(istanbulZamani(saatim.now + 300_000));
  });

  test.each<[string, Record<string, string>, number, number | null]>([
    ["30 sn (tabandan kısa)", { "retry-after": "30" }, 120, 30],
    ["başlık yok", {}, 120, null],
    ["7 gün (tavandan uzun)", { "retry-after": "604800" }, 86_400, 604_800],
  ])("gercek_zincir_429_ham_retry_after_gunluge_ulasir: %s", async (_ad, basliklar, sure, ham) => {
    // Kaynak yanıtından günlük satırına bütün zincir gerçektir (istemci → AdaptorHatasi → çağırıcı → bekçi); yalnız `fetch` sahtedir.
    const adaptor = adaptorBul("aym")!;
    adaptorSil("aym");
    kaydet({ kimlik: "aym", islemler: { ara: (istemci) => istemci.istek("GET", `https://${testManifestleri.kaynaklar.aym.izinli_hostlar[0]}/`) } });
    geriAl.push(() => {
      adaptorSil("aym");
      kaydet(adaptor);
    });
    const satirlar: string[] = [];
    vi.spyOn(console, "log").mockImplementation((satir: unknown) => void satirlar.push(String(satir)));
    const stub = await bekciAl("aym");
    await runInDurableObject(stub, (bekci: KovaBekcisi) => {
      const fetchFn = (async () => new Response("Too Many Requests", { status: 429, headers: basliklar })) as unknown as typeof fetch;
      bekci.kaynakCagir = (_env, kaynak, islem, govde) => kaynakCagirAyrintili(UA_ENV, kaynak, islem, govde, { manifestler: testManifestleri, gunluk: () => undefined, fetchFn });
    });
    const [sonuc] = await tamamlat(saatim, stub.cagir(sorgulu("gizli-sorgu-metni")));
    expect(sonuc).toStrictEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    const acilis = satirlar.map((s) => JSON.parse(s) as Record<string, unknown>).filter((s) => s.olay === "devre_acildi");
    expect(acilis).toEqual([expect.objectContaining({ kaynak: "aym", islem: "ara", sebep: "hiz_siniri", sure_sn: sure, kaynak_retry_after_sn: ham })]);
    expect(satirlar.join("\n")).not.toMatch(/gizli|https?:|Too Many/); // sorgu, adres ve gövde yok
  });
});
