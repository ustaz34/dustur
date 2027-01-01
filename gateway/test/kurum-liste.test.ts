// `kurum_karari_ara` ve `kurum_karari_getir`in ikinci dilim kolu (`src/araclar/kurum-liste.ts`, Tur 17). Düz Node; bekçi, saat ve KV sahtedir, satırlar ve metinler sentetiktir. Gerçek uyarlayıcıyla uçtan uca yollar
// `kurum-uctan-uca.test.ts`tedir. Manifest gerçektir, yalnız `durum` burada yazılır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import type { AracBaglami } from "../src/araclar/baglam";
import { KurumKarariAraGirdisi, kurumAciklamasi, kurumKarariAra, kurumKarariAraclariniKaydet, kurumKarariGetir, tanimlaGrupla } from "../src/araclar/kurum-karari";
import { kararGetirAraci } from "../src/araclar/karar";
import { trKaynaginiOku } from "../src/araclar/kaynak";
import { kurumAraIstegi, kurumBelgeAra } from "../src/araclar/kurum-belge";
import { iyelikEki, listeKurumuAra } from "../src/araclar/kurum-liste";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { kunyeKaydet } from "../src/kunye-onbellek";
import { belgeKunyesi } from "../src/kaynak/adaptorler/liste-belge";
import { belgeKimligi, kurumKimligiCoz, LISTE_KURUMLARI, listeAyari, type ListeBelgeAyari, type ListeKurumu } from "../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import { sha256Hex } from "../src/ozet";
import { Sonuc, type CagriSonucu, type KurumBelgesi, type Kunye, type Sebep } from "../src/tipler";
import { KAYNAKLAR_ARASI_TEKRAR_NOTU, Zarf } from "../src/zarf";
import { aramaCoz } from "../src/toplu/coz";

const SAAT0 = Date.UTC(2026, 11, 24, 6, 5, 9); // 24.12.2026 09:05 İstanbul

/** Süre kendiliğinden dolmaz; saati yanıtlar ilerletir. */
class SahteSaat implements Saat {
  now = SAAT0;
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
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

const ILK_DILIM: readonly ListeKurumu[] = ["reklam", "rekabet", "spk"];
/** Yalnız verilen kurumlar etkin; öbürleri `olculecek`. TBB'nin metni açık sayılır; yayımlanan, kapalı hâli (`metin: "yok"`) `METINSIZ`dedir. Yayımlanan değere bakılmaz: değişirse buradaki testler değişmez. */
const etkin = (kurumlar: readonly ListeKurumu[] = LISTE_KURUMLARI, tbbMetni: "tam" | "yok" = "tam"): Manifestler => {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; genel_adaptor: { metin: string } }> };
  for (const kurum of LISTE_KURUMLARI) m.kaynaklar[kurum]!.durum = kurumlar.includes(kurum) ? "aktif" : "olculecek";
  m.kaynaklar["tbb"]!.genel_adaptor.metin = tbbMetni;
  m.kaynaklar["tihek"]!.genel_adaptor.metin = "yok"; // metni açılınca da buradaki testler değişmez
  return m as unknown as Manifestler;
};
const METINSIZ = etkin(LISTE_KURUMLARI, "yok");
/** Hepsi etkin; verilen kurumun ayarı değiştirilmiş (henüz hiçbir manifestin yazmadığı alanlar için). */
const ayarli = (kurum: ListeKurumu, ek: Partial<ListeBelgeAyari>): Manifestler => {
  const m = etkin();
  Object.assign(listeAyari(kurum, m)!, ek);
  return m;
};
const ayari = (kurum: ListeKurumu) => listeAyari(kurum, gercekManifestler)!;

type Govde = Record<string, unknown>;
type Yanit = CagriSonucu | ((govde: Govde) => CagriSonucu | Promise<CagriSonucu>);

function duzen(manifestler: Manifestler = etkin()) {
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const yanitlar = new Map<string, Yanit>();
  const istekler: [string, Govde][] = [];
  let arkaPlan: Promise<unknown>[] = [];
  const baglam = {
    env: { KUNYE_KV: kv, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async ({ kaynak, islem, govde }: CagriIstegi): Promise<CagriSonucu> => {
        istekler.push([`${kaynak}.${islem}`, govde as Govde]);
        const y = yanitlar.get(`${kaynak}.${islem}`);
        if (y === undefined) throw new Error("beklenmeyen istek");
        return typeof y === "function" ? y(govde as Govde) : y;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  return {
    baglam,
    saat,
    kv,
    yanit: (istek: string, y: Yanit): void => void yanitlar.set(istek, y),
    /** Arka plandaki yazmaları bekler; o ana kadarki istekleri verip sayacı sıfırlar. */
    async bitir(): Promise<[string, Govde][]> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
      return istekler.splice(0);
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

// --- veri üreticileri ------------------------------------------------------------------------------------------------------

/** Numarasız belgede `sayi: null` ve adresi. */
function belgeSatiri(kurum: ListeKurumu, sayi: string | null, baslik: string, adres = `https://${kurum}.invalid/${encodeURIComponent(sayi ?? baslik)}.pdf`): KurumBelgesi {
  const { kurum: ad, belge_turu, metin } = ayari(kurum);
  const kimlik = belgeKimligi(kurum, ayari(kurum), { sayi, adres })!;
  return Sonuc.parse({ tip: "kurum_belgesi", kaynak: kurum, ...kimlik, kurum: ad, tur: belge_turu, sayi, tarih: null, baslik, metin_durumu: metin === "yok" ? "verilmiyor" : "acilabilir", resmi_link: adres }) as KurumBelgesi;
}
function kararSatiri(kurum: "rtuk" | "tbb" | "sayistay", karar_no: string, daire: string, ek: Partial<Kunye> = {}): Kunye {
  const { kurum: mahkeme, belge_turu } = ayari(kurum);
  const adres = `https://${kurum}.invalid/${encodeURIComponent(karar_no)}`;
  const kimlik = belgeKimligi(kurum, ayari(kurum), { sayi: karar_no, adres })!;
  return Sonuc.parse({ tip: "karar", kaynak: kurum, ...kimlik, tur: belge_turu, mahkeme, daire, esas_no: "", karar_no, karar_tarihi: "2026-10-08", resmi_link: adres, ...ek }) as Kunye;
}
const GENELGELER = [
  belgeSatiri("cigm", "169", "169 Nolu Genelge (Uzlaştırma)"),
  belgeSatiri("cigm", "170", "170 Nolu Genelge (Adli Kontrol Kararlarının Takibi)"),
  belgeSatiri("cigm", "5/2", "5/2 Nolu Genelge (Adli Sicil Kontrolleri)"),
];
const TARIFELER = [2026, 2025].map((yil) => belgeSatiri("arabuluculuk", String(yil), `${yil} Yılı Arabuluculuk Asgari Ücret Tarifesi`));
/** Kısa sayılmayan liste: eşleşme yoksa kendisi verilmez. */
const UZUN_LISTE = [...GENELGELER, ...Array.from({ length: 8 }, (_, i) => belgeSatiri("cigm", String(171 + i), `${171 + i} Nolu Genelge (Örnek Konu ${i})`))];
const HSK_ADRESI = "https://www.hsk.gov.tr/Eklentiler/202610081201ornek-ilke-karari.pdf";
const HSK_KIMLIGI = "hsk:b202610081201ornek-ilke-karari";

const TAVAN = "sonuc_tavani_kesildi";
const liste = (ogeler: Sonuc[], { toplam = ogeler.length, uyarilar = [] }: { toplam?: number; uyarilar?: string[] } = {}): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
/** Aramada boş sayfa: uyarlayıcı kaymayla ayırt edemez. */
const BOS = liste([], { uyarilar: ["ayristirma_kaymasi_olasi"] });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const belge = async (metin: string): Promise<CagriSonucu> => ({ tamam: true, veri: { kunye: null, mime: "application/pdf", metin, ham_sha256: await sha256Hex(`ham ${metin}`), ham_b64: null, uyarilar: [] } });

const zarfOku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const ara = async (d: Duzen, girdi: Govde): Promise<Zarf> => zarfOku(await kurumKarariAra(girdi, d.baglam));
const getir = async (d: Duzen, girdi: Govde): Promise<Zarf> => zarfOku(await kurumKarariGetir(girdi, d.baglam));
const hataMetni = (r: { isError?: boolean; content: unknown[] }): string => {
  expect(r.isError).toBe(true);
  return (r.content[0] as { text: string }).text;
};
const kimlikler = (z: Zarf): string[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : "?"));
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

const cozulen = (c: ReturnType<typeof aramaCoz>) => {
  if (!c.tamam) throw new Error("çözülemedi");
  return c;
};

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => {
  expect(console.error).not.toHaveBeenCalled(); // beklenmeyen istisna `arac_hatasi` yazar
  vi.restoreAllMocks();
});

// --- liste -------------------------------------------------------------------------------------------------------------------

describe("ara: sorgu yok", () => {
  test("tek sayfalık liste bütün döner, sıra sitenindir; sonrası sayfa ötesidir, ikinci istek gitmez", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    const z = await ara(d, { kurum: "cigm" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 3, uyari: [], agent_action_hint: "auto_proceed" });
    expect(kimlikler(z)).toEqual(["cigm:169", "cigm:170", "cigm:5-2"]);
    expect(await d.bitir()).toEqual([["cigm.ara", {}]]);
    const ikinci = await ara(d, { kurum: "cigm", sayfa: 2 });
    expect(ikinci).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
    expect(notlar(ikinci)).toContain("ayrinti.cigm: sayfa_toplamin_otesinde");
    expect(await d.bitir()).toEqual([]);
  });

  test("sayfalı listede sayfa siteye gider; dolu sayfada sonraki sayfa söylenir", async () => {
    for (const kurum of ["tbb", "rtuk"] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([kararSatiri(kurum, kurum === "tbb" ? "2026/907" : "2026/45-5", "Örnek konu")], { uyarilar: [TAVAN] }));
      const z = await ara(d, { kurum, sayfa: 2 });
      expect(await d.bitir()).toEqual([[`${kurum}.ara`, { sayfa: 2 }]]);
      expect(notlar(z)).toContain(`${kurum}: toplam alt sınırdır; sonraki kararlar için sayfa: 3`);
      await ara(d, { kurum });
      expect(await d.bitir()).toEqual([[`${kurum}.ara`, {}]]);
    }
  });

  test("sayfa_boyutu uygulanmaz ve söylenir", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/907", "Örnek konu")]));
    const [cigm, tbb] = [await ara(d, { kurum: "cigm", sayfa_boyutu: 1 }), await ara(d, { kurum: "tbb", sayfa_boyutu: 5 })];
    for (const z of [cigm, tbb]) expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(cigm.sonuclar).toHaveLength(3);
    expect(notlar(cigm)).toContain("sayfa_boyutu yok sayıldı: cigm listesi tek sayfadır");
    expect(notlar(tbb)).toContain("sayfa_boyutu yok sayıldı: tbb sayfa başına 10 karar verir");
  });
});

// --- konu --------------------------------------------------------------------------------------------------------------------

describe("ara: sitesi aramasız kurumda konu", () => {
  test("baslikta_arar_ve_soyler", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    const z = await ara(d, { kurum: "cigm", sorgu: "adli kontrol" });
    expect(kimlikler(z)).toEqual(["cigm:170", "cigm:5-2"]);
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 2, uyari: [] });
    expect(notlar(z)).toContain("cigm: site aramasız; yalnız başlıklarda arandı");
    expect(await d.bitir()).toEqual([["cigm.ara", {}]]);
  });

  test("eşleşme yoksa yokluk söylenmez, listede kaç belge olduğu yazar", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(UZUN_LISTE));
    const z = await ara(d, { kurum: "cigm", sorgu: "adli kontrol tazminat" });
    expect(z).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("site aramasız; yalnız başlıklarda arandı");
    expect(notlar(z)).toContain("cigm: hiçbir başlıkta bulunmadı; bu, olmadığını göstermez: başlıkta başka sözle geçebilir. Sorgusuz çağrı listedeki 11 belgenin hepsini verir");
  });

  test("ek farkına yalnız uzun listede, hiçbir başlık uymayınca bakılır; kısa kök eşleşmez", async () => {
    const kart = belgeSatiri("cigm", "190", "190 Nolu Genelge (Seyahat Kartları Yapım İşleri)");
    const sor = async (satirlar: Sonuc[], sorgu: string) => {
      const d = duzen();
      d.yanit("cigm.ara", liste(satirlar));
      return ara(d, { kurum: "cigm", sorgu });
    };
    const uzun = await sor([...UZUN_LISTE, kart], "seyahat kartı");
    expect([kimlikler(uzun), uzun.agent_action_hint]).toEqual([["cigm:190"], "proceed_with_caveat"]);
    expect(uzun.uyari).toContain("eslesme_belirsiz");
    // Kısa liste eskisi gibi bütün verilir.
    const kisa = await sor([...GENELGELER, kart], "seyahat kartı");
    expect(kisa.sonuclar).toHaveLength(4);
    expect(notlar(kisa)).toContain("liste kısa olduğundan tamamı (4 belge) verildi");
    // `yapı` ile `yapım`ın kökü (`yap`) ayırt etmez; bir sözcüğü geçmeyen başlık da uymaz.
    for (const sorgu of ["seyahat yapısı", "seyahat kartı ücreti"]) expect(await sor([...UZUN_LISTE, kart], sorgu), sorgu).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  });

  test("tarih süzgecinin elediği başlık: kısa listede de, okunamayan satır varken de «hiçbir başlıkta bulunmadı» denmez", async () => {
    const tarihliAyar = ayarli("cigm", { alanlar: { ...ayari("cigm").alanlar, tarih: "x" } });
    const satirlar = [...UZUN_LISTE, belgeSatiri("cigm", "190", "190 Nolu Genelge (Örnek Konu)")].map((s, i) => ({ ...s, tarih: i === 0 ? "2020-01-01" : "2026-10-08" }));
    const NOT = "cigm: listede başlığı uyan 1 belge var, tarih süzgecine girmedi; tarih süzgeci olmadan sorun";
    for (const [ogeler, uyarilar, durum, n] of [
      [satirlar, [], "sonuc_yok", 0],
      [satirlar, ["ayristirma_kaymasi_olasi"], "kaynak_erisilemedi", 0],
      [satirlar.slice(0, 4), [], "sonuc_var", 3],
    ] as const) {
      const d = duzen(tarihliAyar);
      d.yanit("cigm.ara", liste([...ogeler], { uyarilar: [...uyarilar] }));
      const z = await ara(d, { kurum: "cigm", sorgu: "uzlaştırma", tarih_baslangic: "2026-01-01" });
      expect([z.durum, z.sonuclar.length, z.agent_action_hint]).toEqual([durum, n, "proceed_with_caveat"]);
      expect(z.sorgu_yorumu.notlar).toContain(NOT);
      expect(notlar(z)).not.toMatch(/(?<!bu tarih aralığındaki )hiçbir başlıkta/);
      expect(z.uyari).not.toContain("sorgu_dar_olabilir");
    }
  });

  test("önbellekteki listede eşleşme varsa siteye gidilmez, yoksa canlıya bir kez sorulur", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    await ara(d, { kurum: "cigm" });
    await d.bitir();
    d.saat.now += 60_000;
    d.yanit("cigm.ara", liste([belgeSatiri("cigm", "171", "171 Nolu Genelge (Tanık Koruma)"), ...GENELGELER]));
    const eski = await ara(d, { kurum: "cigm", sorgu: "uzlaştırma" });
    expect([kimlikler(eski), await d.bitir()]).toEqual([["cigm:169"], []]);
    expect(notlar(eski)).toContain("cigm: liste önbellekten, 24.12.2026 09:05 tarihinde alındı");
    const yeni = await ara(d, { kurum: "cigm", sorgu: "tanık koruma" });
    expect([kimlikler(yeni), await d.bitir()]).toEqual([["cigm:171"], [["cigm.ara", {}]]]);
    expect(notlar(yeni)).not.toContain("önbellekten");
  });

  test("liste alınamadıysa başlıklarda arandı denmez", async () => {
    const d = duzen();
    d.yanit("cigm.ara", hata("http_503"));
    const z = await ara(d, { kurum: "cigm", sorgu: "adli kontrol" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
    expect(notlar(z)).not.toContain("başlıklarda arandı");
  });

  test("aranmayan tek harf notta yazar", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    expect(notlar(await ara(d, { kurum: "cigm", sorgu: "B uzlaştırma" }))).toContain("cigm: tek harf aranmaz: sorgudaki «B» yok sayıldı");
  });
});

describe("ara: sitesi aramalı kurumda konu", () => {
  test("sitede_arar: tbb'nin başlık alanı yoktur, sonuçsuz aramada ikinci istek atılmaz", async () => {
    const d = duzen();
    d.yanit("tbb.ara", BOS);
    const z = await ara(d, { kurum: "tbb", sorgu: "ücretsizlik" });
    expect(await d.bitir()).toEqual([["tbb.ara", { metin: "ücretsizlik" }]]);
    expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("tbb: «ücretsizlik» sitenin aramasında bulunmadı; bu, böyle bir karar olmadığını göstermez; sayfa okunamamış da olabilir. Kararın konusunu bir iki sözcükle yazın");
    expect(notlar(z)).toContain("tbb: sitenin aramasında (konu, karar ve esas numarası) arandı; karar metinlerine bakılmadı");
    expect(notlar(z)).not.toMatch(/metinlerinde|metinde arandı/);
  });

  test("sitede_arar: tbb'nin sonraki sayfası da aramadandır", async () => {
    const d = duzen();
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/907", "Örnek konu")], { toplam: 11, uyarilar: [TAVAN] }));
    const z = await ara(d, { kurum: "tbb", sorgu: "ücret", sayfa: 2 });
    expect(await d.bitir()).toEqual([["tbb.ara", { metin: "ücret", sayfa: 2 }]]);
    expect(kimlikler(z)).toEqual(["tbb:2026-907"]);
    expect(notlar(z)).toContain("tbb: toplam alt sınırdır; sonraki kararlar için sayfa: 3");
    d.yanit("tbb.ara", hata("http_400", "sayfa_toplamin_otesinde"));
    const otesi = await ara(d, { kurum: "tbb", sorgu: "ücret", sayfa: 9 });
    expect(otesi).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
    expect(notlar(otesi)).not.toContain("bulunmadı");
  });

  test("sitede_arar: rtuk önce metinde, sonuç yoksa başlıkta; en çok iki istek, yalnız ilk 30 sonuç", async () => {
    const d = duzen();
    const satirlar = Array.from({ length: 30 }, (_, i) => kararSatiri("rtuk", `2026/45-${i + 1}`, `Örnek Kanal ${i + 1} (Şiddet)`));
    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? liste(satirlar, { uyarilar: [TAVAN] }) : BOS));
    const z = await ara(d, { kurum: "rtuk", sorgu: "şiddet" });
    expect(await d.bitir()).toEqual([["rtuk.ara", { metin: "şiddet" }], ["rtuk.ara", { baslik: "şiddet" }]]);
    expect(z.sonuclar).toHaveLength(30);
    expect(z.uyari).toEqual([TAVAN]); // ilk boş yanıtın kuşkusu düştü
    expect(notlar(z)).toContain("rtuk: yalnız kararlar arandı, şerhler aranmadı");
    expect(notlar(z)).toContain("rtuk: «şiddet» karar metinlerinde bulunmadı, kararlar sitenin başlık aramasından geldi");
    expect(notlar(z)).toContain("rtuk: aramada yalnız ilk 30 sonuç verilir; sorguyu daraltın ya da tarih süzgeci verin");
    expect(notlar(z)).not.toMatch(/sayfa: ?2/); // aramanın ikinci sayfası istenemez

    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? BOS : liste([satirlar[0]!])));
    const metinde = await ara(d, { kurum: "rtuk", sorgu: "şiddet" });
    expect(await d.bitir()).toHaveLength(1);
    expect(notlar(metinde)).toContain("rtuk: «şiddet» için kararlar sitenin metin aramasından geldi; konunun kararda geçtiği doğrulanmadı");
    expect(notlar(metinde)).not.toContain("metinlerinde bulundu");
    expect(metinde.uyari).toEqual([]); // aramasız liste önbellekte yok: karşılaştırılamaz, onun için istek de atılmaz
    expect(notlar(metinde)).not.toContain("ilk 30");

    d.yanit("rtuk.ara", BOS);
    const yok = await ara(d, { kurum: "rtuk", sorgu: "şiddet" });
    expect(await d.bitir()).toHaveLength(2);
    expect(yok).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(yok.uyari).toEqual(expect.arrayContaining(["sorgu_dar_olabilir", "ayristirma_kaymasi_olasi"]));
    expect(notlar(yok)).toContain("başlıklarda da bulunmadı; bu, böyle bir karar olmadığını göstermez");
  });

  test("ikinci arama düşerse ya da süre yetmezse «sonuç yok» denmez", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? hata("http_503") : BOS));
    const dusen = await ara(d, { kurum: "rtuk", sorgu: "şiddet" });
    expect(dusen).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
    expect(notlar(dusen)).toContain("başlıklarda aranamadı");

    d.yanit("rtuk.ara", () => ((d.saat.now += 45_000), BOS));
    const { zarf, sureYetmedi } = await listeKurumuAra(d.baglam, { kurum: "rtuk", sorgu: "şiddet" }, "rtuk", ayari("rtuk"));
    expect([zarf.durum, zarf.sebep, sureYetmedi]).toEqual(["kaynak_erisilemedi", "zaman_asimi", true]);
    expect(notlar(zarf)).toContain("başlıklarda aranmadı (süre yetmedi)");
  });

  test("formla arayan sitede (rtuk) aramanın sonraki sayfası istenemez; sorgusuz listede istenir", async () => {
    const d = duzen();
    for (const g of [{ sorgu: "şiddet" }, { tarih_baslangic: "2026-01-01" }]) expect(hataMetni(await kurumKarariAra({ kurum: "rtuk", sayfa: 2, ...g }, d.baglam))).toContain("sayfa: rtuk aramasında yalnız ilk 30 sonuç verilir;");
    expect(hataMetni(await kurumKarariAra({ kurum: "tbb", sorgu: "a".repeat(201) }, d.baglam))).toMatch(/sorgu: tbb için en çok 200 karakter/);
    expect(hataMetni(await kurumKarariAra({ kurum: "cigm", sorgu: "?!" }, d.baglam))).toMatch(/aranacak söz yok/);
    expect(await d.bitir()).toEqual([]);
  });
});

describe("ara: site aramayı uygulamamış olabilir", () => {
  const KUSKU = ["ayristirma_kaymasi_olasi", "filtre_yok_sayildi"];
  const kuskulu = (z: Zarf): boolean => KUSKU.every((u) => z.uyari.includes(u));
  const rtukSatirlari = (baslik = "Örnek Kanal") => Array.from({ length: 30 }, (_, i) => kararSatiri("rtuk", `2026/45-${i + 1}`, `${baslik} ${i + 1}`));

  /** Sitenin ilk sayfasını dolduracak kadar satır. */
  const dolu = (satirlar: Kunye[]): Kunye[] => [...satirlar, ...Array.from({ length: 10 - satirlar.length }, (_, i) => kararSatiri("tbb", `2025/${i + 1}`, "Başka konu"))];

  test("tbb: ilk sayfayı doldurmayan sonuç kümesi aramanın uygulandığını gösterir: uyarı yerine kısa not", async () => {
    const d = duzen();
    d.yanit("tbb.ara", liste(Array.from({ length: 8 }, (_, i) => kararSatiri("tbb", `2026/${i + 1}`, "Başka konu"))));
    const z = await ara(d, { kurum: "tbb", sorgu: "açılmamış sayılmasına" });
    expect(z.uyari).toEqual([]);
    expect(notlar(z)).toContain("tbb: sözün geçtiği yer bu özette görünmüyor, kararı açıp bakın");
    expect(notlar(z)).not.toContain("uygulamamış");
  });

  test("tbb: hiçbir satır aranan hiçbir sözü taşımıyorsa sonuç uyarısız verilmez", async () => {
    const d = duzen();
    d.yanit("tbb.ara", liste(dolu([kararSatiri("tbb", "2026/907", "Örnek konu"), kararSatiri("tbb", "2026/40", "Başka konu", { esas_no: "2026/115" })]), { uyarilar: [TAVAN] }));
    const z = await ara(d, { kurum: "tbb", sorgu: "zzqx ücreti" });
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(kuskulu(z)).toBe(true);
    expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("yok_sayilan_filtre"))).toBe(
      "yok_sayilan_filtre: tbb: sorgu (site aramayı uygulamamış olabilir; dönen kararların konusunda ve numaralarında sorgunun ayırt edici sözü yazmıyor). Kararın kendisine bakmadan dayanmayın; ayırt edici söz ekleyin ya da karar numarasıyla arayın",
    );
    expect(await d.bitir()).toEqual([["tbb.ara", { metin: "zzqx ücreti" }]]);
    expect(kuskulu(await ara(d, { kurum: "tbb" }))).toBe(false); // aranan söz yok
  });

  test("tbb: söz satırların birinde konuda ya da numarada, ekli, sözcük içinde ya da aksansız yazıyorsa kuşku yok", async () => {
    const satirlar = (konu: string, ek: Partial<Kunye> = {}) => liste([kararSatiri("tbb", "2026/40", "Başka konu"), kararSatiri("tbb", "2026/907", konu, ek)]);
    for (const [sorgu, konu, ek] of [
      ["ücret", "Ücretsiz iş alma", {}],
      ["ucret sozlesmesi", "Yazılı ÜCRET sözleşmesi", {}],
      ["feshi", "Vekaletin fesih bildirimi", {}],
      ["zzqx sözleşmesi", "Sözleşmenin yazılı olmaması", {}],
      ["2026/115 zzqx", "Örnek konu", { esas_no: "2026/115" }],
      ["zzqx ve reklam", "Reklam yasağı", {}],
    ] as const) {
      const d = duzen();
      d.yanit("tbb.ara", satirlar(konu, ek));
      expect((await ara(d, { kurum: "tbb", sorgu })).uyari, sorgu).toEqual([]);
    }
    const d = duzen();
    d.yanit("tbb.ara", liste(dolu([kararSatiri("tbb", "2026/907", "Vekil ve müvekkil ilişkisi, A bendi")])));
    for (const sorgu of ["zzqx ve", "a zzqx"]) expect(kuskulu(await ara(d, { kurum: "tbb", sorgu })), sorgu).toBe(true); // bağlaç ve tek harf kanıt değildir
  });

  test("tbb: konusu künyede kesilen satır tek başına kuşku doğurmaz", async () => {
    const d = duzen();
    const kesik = kararSatiri("tbb", "2026/907", "Uzun bir konunun başı…");
    d.yanit("tbb.ara", liste([kesik]));
    expect((await ara(d, { kurum: "tbb", sorgu: "ücret" })).uyari).toEqual([]);
    d.yanit("tbb.ara", liste(dolu([kesik, kararSatiri("tbb", "2026/40", "Başka konu")])));
    expect(kuskulu(await ara(d, { kurum: "tbb", sorgu: "ücret" }))).toBe(true);
  });

  test("rtuk: dönen kararlar önbellekteki aramasız listeyle aynıysa söylenir; liste için istek atılmaz", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", liste(rtukSatirlari(), { uyarilar: [TAVAN] }));
    await ara(d, { kurum: "rtuk" });
    await d.bitir();
    for (const g of [{}, { tarih_bitis: "2026-12-31" }]) {
      const z = await ara(d, { kurum: "rtuk", sorgu: "zzqx konusu", ...g });
      expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
      expect(kuskulu(z)).toBe(true);
      expect(notlar(z)).toContain("yok_sayilan_filtre: rtuk: sorgu (site aramayı uygulamamış olabilir; bunlar aramasız listenin kararları. Ya da sözünüz hemen her kararda geçiyor). Kararın kendisine bakmadan dayanmayın; ayırt edici söz ekleyin ya da karar numarasıyla arayın");
      expect(notlar(z)).toContain("konunun kararda geçtiği doğrulanmadı");
      expect(notlar(z)).not.toContain("önbellekten");
      expect((await d.bitir()).map(([, govde]) => "metin" in govde)).toEqual([true]); // yalnız aramanın kendisi
    }
    // Başka kararlar dönünce kuşku yok, ama söz yine kesin değil.
    for (const satirlar of [rtukSatirlari().slice(1), [...rtukSatirlari().slice(1), kararSatiri("rtuk", "2026/44-1", "Örnek Kanal")]]) {
      d.yanit("rtuk.ara", liste(satirlar));
      const baska = await ara(d, { kurum: "rtuk", sorgu: "şiddet" });
      expect(baska.uyari).toEqual([]);
      expect(notlar(baska)).toContain("konunun kararda geçtiği doğrulanmadı");
    }
  });

  test("rtuk: her satırın kendisi bütün sözleri taşıyorsa aynı liste doğru sonuçtur", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", liste(rtukSatirlari("Örnek Televizyon"), { uyarilar: [TAVAN] }));
    await ara(d, { kurum: "rtuk" });
    await d.bitir();
    expect(kuskulu(await ara(d, { kurum: "rtuk", sorgu: "örnek televizyon" }))).toBe(false);
    expect(kuskulu(await ara(d, { kurum: "rtuk", sorgu: "örnek şiddet" }))).toBe(true);
  });

  test("rtuk: başlık aramasında söz başlıkta yazar; hiçbirinde yoksa kuşku söylenir", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? liste(rtukSatirlari()) : BOS));
    const z = await ara(d, { kurum: "rtuk", sorgu: "zzqx" });
    expect(kuskulu(z)).toBe(true);
    expect(notlar(z)).toContain("yok_sayilan_filtre: rtuk: sorgu (site aramayı uygulamamış olabilir; dönen kararların konusunda");
    // `normalMetin` «8. maddesinin»i ve «6112 sayılı»yı tek belirtece indirir: söz yine başlıkta yazıyordur.
    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? liste([kararSatiri("rtuk", "2026/45-5", "6112 sayılı Kanun'un 8. maddesinin ihlali")]) : BOS));
    for (const sorgu of ["maddesinin", "sayılı", "8. maddesinin ihlali"]) expect((await ara(d, { kurum: "rtuk", sorgu })).uyari, sorgu).not.toContain("filtre_yok_sayildi");
    // Ama hemen her başlıkta geçen bu söz, sitenin aradığını göstermez.
    for (const sorgu of ["maddesinin zzqx", "8. maddesinin çocuk programı", "sayılı zzqx", "maddesinin incelemesi"]) expect(kuskulu(await ara(d, { kurum: "rtuk", sorgu })), sorgu).toBe(true);
  });

  test("tbb: liste önbellekteyse sayfası sayfasıyla karşılaştırılır; satırlardan birinde söz yazması yetmez", async () => {
    const d = duzen();
    const sayfa = (n: number) => liste([kararSatiri("tbb", `2026/${n}1`, "Ücret konusu"), kararSatiri("tbb", `2026/${n}2`, "Başka konu")], { toplam: 20, uyarilar: [TAVAN] });
    d.yanit("tbb.ara", (g) => sayfa(Number(g["sayfa"] ?? 1)));
    await ara(d, { kurum: "tbb", sayfa: 2 });
    await d.bitir();
    expect(kuskulu(await ara(d, { kurum: "tbb", sorgu: "ücret", sayfa: 2 }))).toBe(true);
    expect(kuskulu(await ara(d, { kurum: "tbb", sorgu: "ücret" }))).toBe(false); // 1. sayfa önbellekte yok
  });
});

// --- tarih -------------------------------------------------------------------------------------------------------------------

describe("ara: tarih süzgeci", () => {
  const ARALIK = { tarih_baslangic: "2026-10-01", tarih_bitis: "2026-10-31" };

  test("rtuk'te siteye gider: sorguyla da sorgusuz da", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal")]));
    for (const [g, govde] of [
      [{ sorgu: "şiddet", ...ARALIK }, { metin: "şiddet", tarih_bas: "2026-10-01", tarih_bit: "2026-10-31" }],
      [ARALIK, { tarih_bas: "2026-10-01", tarih_bit: "2026-10-31" }],
      [{ tarih_bitis: "2026-10-31" }, { tarih_bit: "2026-10-31" }],
    ] as const) {
      const z = await ara(d, { kurum: "rtuk", ...g });
      expect(await d.bitir()).toEqual([["rtuk.ara", govde]]);
      expect(z).toMatchObject({ durum: "sonuc_var", uyari: [], sorgu: { kurum: "rtuk", ...g } });
    }
  });

  test("rtuk'te site aralığı uygulamadıysa dışındaki karar dönmez; ne olduğu ve neye bakıldığı söylenir", async () => {
    const satirlar = Array.from({ length: 30 }, (_, i) => kararSatiri("rtuk", `2026/45-${i + 1}`, `Örnek Şiddet ${i + 1}`, { karar_tarihi: i < 17 ? "2026-10-08" : "2026-11-05" }));
    for (const g of [{}, { sorgu: "şiddet" }]) {
      const d = duzen();
      d.yanit("rtuk.ara", liste(satirlar, { uyarilar: [TAVAN] }));
      const z = await ara(d, { kurum: "rtuk", ...g, ...ARALIK });
      expect(kimlikler(z)).toEqual(satirlar.slice(0, 17).map((s) => s.kimlik));
      expect(z).toMatchObject({ durum: "sonuc_var", toplam: 17, uyari: [TAVAN, "istemci_tarafi_suzme"] });
      expect(notlar(z)).toContain("rtuk: site tarih aralığını uygulamadı: dışındaki 13 karar çıkarıldı. Yalnız sitenin verdiği 30 karara bakıldı, aralıkta başka karar da olabilir. Resmî arama: https://www.rtuk.gov.tr/ust-kurul-kararlari");
      expect(notlar(z)).not.toMatch(/daraltın|tarih süzgeci verin/);

      const eski = await ara(d, { kurum: "rtuk", ...g, tarih_baslangic: "2020-01-01", tarih_bitis: "2020-12-31" });
      expect(eski).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", toplam: null, sonuclar: [] });
      expect(notlar(eski)).toContain("dışındaki 30 karar çıkarıldı");
      expect(notlar(eski)).not.toContain("daraltın");
      expect((await d.bitir()).length).toBe(2);
    }
  });

  test("rtuk'te aralık uygulandıysa «daraltın» önerisi durur", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal")], { toplam: 30, uyarilar: [TAVAN] }));
    const z = await ara(d, { kurum: "rtuk", ...ARALIK });
    expect(z).toMatchObject({ toplam: 30, uyari: [TAVAN] });
    expect(notlar(z)).toContain("tarih aralığını daraltın ya da sorgu ekleyin");
  });

  test("rtuk'te tarihi okunamayan karar verilmez ve sayılır; site aralığı uygulamadı denmez", async () => {
    const d = duzen();
    const tarihsiz = kararSatiri("rtuk", "2026/45-6", "Örnek Kanal", { karar_tarihi: null });
    d.yanit("rtuk.ara", liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal"), tarihsiz]));
    const z = await ara(d, { kurum: "rtuk", ...ARALIK });
    expect(kimlikler(z)).toEqual(["rtuk:2026-45-5"]);
    expect(z).toMatchObject({ toplam: 1, uyari: ["istemci_tarafi_suzme"] });
    expect(notlar(z)).toContain("rtuk: tarihi okunamayan 1 karar tarih süzgecine girmedi");
    expect(notlar(z)).not.toContain("uygulamadı");
    d.yanit("rtuk.ara", liste([tarihsiz]));
    expect(await ara(d, { kurum: "rtuk", ...ARALIK })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });

  test("tbb'de yalnız getirilen sayfada süzülür; boşalan sayfa yokluk değildir", async () => {
    const d = duzen();
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/907", "Örnek konu"), kararSatiri("tbb", "2026/40", "Örnek konu", { karar_tarihi: "2026-03-01" })]));
    for (const g of [{}, { sorgu: "örnek" }]) {
      const z = await ara(d, { kurum: "tbb", ...g, ...ARALIK });
      expect(kimlikler(z)).toEqual(["tbb:2026-907"]);
      expect(z.uyari).toContain("istemci_tarafi_suzme");
      expect(await ara(d, { kurum: "tbb", ...g, tarih_bitis: "2020-01-01" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    }
    expect((await d.bitir()).every(([, govde]) => !("tarih_bas" in govde) && !("tarih_bit" in govde))).toBe(true);
  });

  test("tarih yazmayan listede uygulanmaz ve söylenir; sonuç yine döner", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    for (const g of [{}, { sorgu: "uzlaştırma" }]) {
      const z = await ara(d, { kurum: "cigm", ...g, ...ARALIK });
      expect(z.durum).toBe("sonuc_var");
      expect(z.uyari).toEqual(["filtre_yok_sayildi"]);
      expect(notlar(z)).toContain("tarih süzgeci uygulanmadı: cigm listesinde tarih yazmaz");
      expect(z.sorgu).toMatchObject(ARALIK);
    }
  });
});

// --- numara ------------------------------------------------------------------------------------------------------------------

describe("ara: sorgu bir numara", () => {
  test("site numarayla arıyorsa numara siteye gider, aramıyorsa listeye bakılır", async () => {
    for (const [kurum, sorgu, satir, govde] of [
      ["tbb", "2026/907", kararSatiri("tbb", "2026/907", "Örnek konu"), { sayi: "2026/907" }],
      ["rtuk", "2026-45-5", kararSatiri("rtuk", "2026/45-5", "Örnek Kanal"), { sayi: "2026/45-5" }],
      ["cigm", "5/2", GENELGELER[2]!, {}],
      ["hsk", HSK_KIMLIGI, belgeSatiri("hsk", null, "Örnek İlke Kararı", HSK_ADRESI), {}],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([satir]));
      const z = await ara(d, { kurum, sorgu });
      expect(kimlikler(z), kurum).toEqual([satir.kimlik]);
      expect(await d.bitir(), kurum).toEqual([[`${kurum}.ara`, govde]]);
    }
  });

  test("numaranın yanında kurumun kendi adı yazıyorsa numara yine okunur", async () => {
    for (const [kurum, sorgu, kimlik] of [
      ["cigm", "Ceza İşleri Genel Müdürlüğünün 169 sayılı genelgesi", "cigm:169"],
      ["cigm", "Ceza İşleri Genel Müdürlüğü'nün 169 sayılı genelgesi", "cigm:169"],
      ["cigm", "Ceza İşleri Genel Müdürlüğü’nün 5/2 no’lu genelgesi", "cigm:5-2"],
      ["cigm", "T.C. Adalet Bakanlığı Ceza İşleri Genel Müdürlüğü 170 sayılı genelge", "cigm:170"],
      ["cigm", "Adalet Bakanlığının 170 sayılı genelgesi", "cigm:170"],
      ["cigm", "CEZA İŞLERİ GENEL MÜDÜRLÜĞÜ 169", "cigm:169"],
      ["cigm", "169 sayılı Ceza İşleri Genel Müdürlüğü genelgesi", "cigm:169"],
      ["cigm", "169 sayılı genelge, Ceza İşleri Genel Müdürlüğü", "cigm:169"],
      ["arabuluculuk", "Arabuluculuk Daire Başkanlığının 2026 yılı tarifesi", "arabuluculuk:2026"],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste(kurum === "cigm" ? UZUN_LISTE : TARIFELER));
      const z = await ara(d, { kurum, sorgu });
      expect(kimlikler(z), sorgu).toEqual([kimlik]);
      expect(z.sorgu, sorgu).toMatchObject({ sorgu }); // çağıranın yazdığı değişmez
      expect(notlar(z), sorgu).toMatch(/kurumun adı sorgudan çıkarıldı, «[^»]+» arandı/);
      expect((await d.bitir()).length, sorgu).toBe(1);
    }
  });

  test("toplu işin payı da numarayı kurumun adıyla okur", () => {
    const istek = (sorgu: string): number => kurumAraIstegi("cigm", ayari("cigm"), { kurum: "cigm", sorgu });
    expect(istek("Ceza İşleri Genel Müdürlüğünün 169 sayılı genelgesi")).toBe(istek("169"));
    expect(istek("Ceza İşleri Genel Müdürlüğünün uzlaştırma genelgesi")).toBe(istek("uzlaştırma"));
    expect(istek("169")).not.toBe(istek("uzlaştırma"));
  });

  test("kurumun adından sonra konu yazıyorsa başlıkta yalnız konu aranır; başka söz atılmaz", async () => {
    const sor = async (sorgu: string): Promise<Zarf> => {
      const d = duzen();
      d.yanit("cigm.ara", liste(UZUN_LISTE));
      return ara(d, { kurum: "cigm", sorgu });
    };
    expect(kimlikler(await sor("Ceza İşleri Genel Müdürlüğünün uzlaştırma genelgesi"))).toEqual(["cigm:169"]);
    // Başka kurumun adı, adın yarısı ve konunun önündeki bakanlık sorgunun parçasıdır.
    for (const sorgu of ["Hukuk İşleri Genel Müdürlüğünün 169 sayılı genelgesi", "Ceza İşleri 169 sayılı genelge", "Adalet Bakanlığı uzlaştırma genelgesi", "169  sayılı  yeni genelge"]) {
      const z = await sor(sorgu);
      expect(z.durum, sorgu).toBe("sonuc_yok");
      expect(notlar(z), sorgu).not.toContain("sorgudan çıkarıldı");
    }
    // Tırnak içindeki ad kesin ifadenin parçasıdır: çıkarılsa tırnaklar boşta kalır, istenmeyen belgeler gelirdi. Tırnağın dışındaki ad çıkarılır.
    for (const sorgu of ['"Ceza İşleri Genel Müdürlüğü kararları"', "“Ceza İşleri Genel Müdürlüğü genelgesi”", "«Ceza İşleri Genel Müdürlüğü genelgesi»"]) {
      const z = await sor(sorgu);
      expect(z.durum, sorgu).toBe("sonuc_yok");
      expect(notlar(z), sorgu).not.toContain("sorgudan çıkarıldı");
    }
    expect(notlar(await sor('Ceza İşleri Genel Müdürlüğünün "uzlaştırma" genelgesi'))).toContain("sorgudan çıkarıldı");
    // Yalnız kurumun adı: aranacak başka söz yok, sorgu olduğu gibi aranır.
    expect(notlar(await sor("Ceza İşleri Genel Müdürlüğü"))).not.toContain("sorgudan çıkarıldı");
  });

  test("listede olmayan numara; tek sayı yazana konu araması için ne yazacağı söylenir", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    const z = await ara(d, { kurum: "cigm", sorgu: "5271" });
    expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("cigm:5271: listede yok");
    expect(notlar(z)).toContain("cigm: tek başına yazılan sayı belge numarası sayılır; konu aramak için yanına sözcük yazın");
    expect(notlar(await ara(d, { kurum: "cigm", sorgu: "5/9" }))).not.toContain("tek başına yazılan sayı");
  });

  test("ocakta düşen liste yıl sayfasının açılmamış olmasına yorulmaz", async () => {
    const d = duzen();
    d.saat.now = Date.UTC(2027, 0, 2, 6, 0, 0);
    d.yanit("arabuluculuk.ara", hata("http_404"));
    const z = await ara(d, { kurum: "arabuluculuk", sorgu: "2027" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    expect(notlar(z)).not.toContain("henüz açılmamış");
  });

  test("esas_numarasi_karar_numarasi_sanilmaz", async () => {
    const d = duzen();
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/40", "Örnek konu", { esas_no: "2026/115" }), kararSatiri("tbb", "2026/41", "Örnek konu", { esas_no: "2026/7" })]));
    const [aranan, okunan] = [await ara(d, { kurum: "tbb", sorgu: "2026/115" }), await getir(d, { kurum: "tbb", karar_id: "tbb:2026-115" })];
    for (const z of [aranan, okunan]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain("2026/115 bir kararın esas numarası: tbb:2026-40");
      expect(notlar(z)).not.toContain("tbb:2026-41");
    }
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["tbb.ara", "tbb.ara"]); // karar sayfası istenmedi
    // Aranan karar da geldiyse o verilir.
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/40", "Örnek konu", { esas_no: "2026/115" }), kararSatiri("tbb", "2026/115", "Örnek konu")]));
    expect(kimlikler(await ara(d, { kurum: "tbb", sorgu: "2026/115" }))).toEqual(["tbb:2026-115"]);
  });

  test("numara aramasının sonucu, liste tek sayfa olsa da listenin tamamı değildir", async () => {
    const m = structuredClone(etkin()) as unknown as { kaynaklar: Record<string, { genel_adaptor: { sayfa_satiri: number | null } }> };
    m.kaynaklar["tbb"]!.genel_adaptor.sayfa_satiri = null;
    const d = duzen(m as unknown as Manifestler);
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/40", "Örnek konu")]));
    const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    expect(notlar(z)).toContain("tbb:2026-115: site 1 karar döndürdü, aranan numara okunan satırlarda yok; bu, kararın olmadığını göstermez");
  });

  test("resmî arama adresi: formla arayan sitede numara adrese yazılmaz", async () => {
    for (const [kurum, sorgu, adres] of [
      ["tbb", "2026/115", "https://www.barobirlik.org.tr/disiplin-kararlari?yil=0&arama=2026%2F115"],
      ["rtuk", "2026/45-9", "https://www.rtuk.gov.tr/ust-kurul-kararlari"],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([kararSatiri(kurum, kurum === "tbb" ? "2026/40" : "2026/45-5", "Örnek konu")]));
      expect((await ara(d, { kurum, sorgu })).sorgu_yorumu.notlar.some((n) => n.endsWith(`Resmî arama: ${adres}`)), kurum).toBe(true);
    }
  });
});

// --- yokluk ------------------------------------------------------------------------------------------------------------------

describe("okunamayan satır ve düşen arama yokluk değildir", () => {
  const KAYMA = "ayristirma_kaymasi_olasi";

  test("listede çıkmayan numara, kimlik ve başlık: liste kayma uyarısı taşıyorsa «yok» denmez", async () => {
    for (const [kurum, sorgu, satirlar] of [
      ["cigm", "5/9", GENELGELER],
      ["cigm", "tanık koruma", GENELGELER],
      ["hsk", HSK_KIMLIGI, [belgeSatiri("hsk", null, "Örnek İlke Kararı", HSK_ADRESI.replace("202610081201", "202612010900"))]],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([...satirlar], { uyarilar: [KAYMA] }));
      const yanitlar = [await ara(d, { kurum, sorgu }), ...(sorgu === "tanık koruma" ? [] : [await getir(d, { kurum, karar_id: sorgu })])];
      for (const z of yanitlar) {
        expect(z, sorgu).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", agent_action_hint: "proceed_with_caveat" });
        expect(z.uyari, sorgu).toContain(KAYMA);
        expect(notlar(z), sorgu).toContain("okunamayan satır olabilir");
        expect(notlar(z), sorgu).not.toMatch(/listede yok|[Ss]orgusuz çağrı/);
      }
      // Okunan satırda duran belge yine bulunur.
      expect(kimlikler(await ara(d, { kurum, sorgu: satirlar[0]!.kimlik }))).toEqual([satirlar[0]!.kimlik]);
    }
  });

  test("sitenin numara araması boş dönerse kaymadan ayırt edilemez; site 0 sonuç yazdıysa belge yoktur", async () => {
    const d = duzen();
    d.yanit("tbb.ara", BOS);
    for (const z of [await ara(d, { kurum: "tbb", sorgu: "2026/907" }), await getir(d, { kurum: "tbb", karar_id: "2026/907" })]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
      expect(z.uyari).toContain(KAYMA);
      expect(notlar(z)).toContain("tbb:2026-907: sitenin araması sonuç vermedi, sayfa okunamamış da olabilir");
    }
    d.yanit("tbb.ara", liste([]));
    expect(await ara(d, { kurum: "tbb", sorgu: "2026/907" })).toMatchObject({ durum: "sonuc_yok" });
    expect(await getir(d, { kurum: "tbb", karar_id: "2026/907" })).toMatchObject({ sebep: "http_404" });
  });

  test("yönlendirilen arama kaynağın hatasıdır: numarada, konuda ve tarihte", async () => {
    for (const [kurum, g] of [
      ["tbb", { sorgu: "2026/907" }],
      ["tbb", { sorgu: "ücret" }],
      ["rtuk", { sorgu: "2026/45-5" }],
      ["rtuk", { sorgu: "şiddet" }],
      ["rtuk", { tarih_baslangic: "2026-10-01" }],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, hata("ayristirma", "arama_yonlendirildi"));
      const z = await ara(d, { kurum, ...g });
      expect(z, JSON.stringify(g)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma" });
      expect(notlar(z), JSON.stringify(g)).not.toMatch(/bulunmadı|listede yok|arandı/);
      expect(await d.bitir()).toHaveLength(1);
    }
  });
});

describe("dusen_satir_soylenir", () => {
  const KAYMA = "ayristirma_kaymasi_olasi";
  /** Sayfada `okunan` satırdan `dusen` kadar çok satır var (`satir_sayaci`). */
  const eksik = (dusen: number, okunan: Sonuc[] = GENELGELER): CagriSonucu => ({ tamam: true, veri: { ogeler: okunan, toplam: okunan.length, uyarilar: [KAYMA], okunamayan_satir: dusen } });
  const NOT = `cigm: listede 4 satır var, 1'i okunamadı; resmî sayfaya bakın: ${ayari("cigm").adres}`;

  test("sonuç dolu olsa da söylenir: sorgusuz, konuyla ve numarayla", async () => {
    for (const g of [{}, { sorgu: "uzlaştırma" }, { sorgu: "169" }, { sayfa: 2 }]) {
      const d = duzen();
      d.yanit("cigm.ara", eksik(1));
      const z = await ara(d, { kurum: "cigm", ...g });
      expect(z.sorgu_yorumu.notlar, JSON.stringify(g)).toContain(NOT);
      expect(z.uyari, JSON.stringify(g)).toEqual(expect.arrayContaining([KAYMA, "okunamayan_satir/1"])); // `toplu_sorgu` yer daralınca notu düşürür, uyarıyı düşürmez
      expect(z.agent_action_hint, JSON.stringify(g)).toBe("proceed_with_caveat");
      if (g.sayfa === undefined) expect(z, JSON.stringify(g)).toMatchObject({ durum: "sonuc_var" });
    }
  });

  test("sonuç boşsa «yok» denmez: başlık, numara ve tarih", async () => {
    const tarihli = GENELGELER.map((s) => ({ ...s, tarih: "2026-10-08" }));
    for (const [m, g, satirlar] of [
      [etkin(), { sorgu: "tanık koruma" }, GENELGELER],
      [etkin(), { sorgu: "5/9" }, GENELGELER],
      [ayarli("cigm", { alanlar: { ...ayari("cigm").alanlar, tarih: "x" } }), { tarih_baslangic: "2026-11-01" }, tarihli],
    ] as const) {
      const d = duzen(m);
      d.yanit("cigm.ara", eksik(1, [...satirlar]));
      const z = await ara(d, { kurum: "cigm", ...g });
      expect(z, JSON.stringify(g)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
      expect(z.sorgu_yorumu.notlar, JSON.stringify(g)).toContain(NOT);
      expect(z.uyari, JSON.stringify(g)).toContain(KAYMA);
    }
  });

  test("sayaç sayfayla uyuşmuyorsa sayı yerine bu söylenir; sonuç boşsa «yok» denmez", async () => {
    const SAYAC_NOTU = `cigm: satır sayacı sayfayla uyuşmuyor; eksik satır olabilir. Resmî sayfa: ${ayari("cigm").adres}`;
    const SAYAC = "satir_sayaci_uyusmuyor";
    for (const [g, durum] of [[{}, "sonuc_var"], [{ sorgu: "uzlaştırma" }, "sonuc_var"], [{ sorgu: "169" }, "sonuc_var"], [{ sorgu: "tanık koruma" }, "kaynak_erisilemedi"], [{ sorgu: "5/9" }, "kaynak_erisilemedi"]] as const) {
      const d = duzen();
      d.yanit("cigm.ara", liste(GENELGELER, { uyarilar: [KAYMA, SAYAC] }));
      const z = await ara(d, { kurum: "cigm", ...g });
      expect(z, JSON.stringify(g)).toMatchObject({ durum, agent_action_hint: "proceed_with_caveat" });
      expect(z.sorgu_yorumu.notlar, JSON.stringify(g)).toContain(SAYAC_NOTU);
      expect(notlar(z), JSON.stringify(g)).not.toContain("okunamadı");
      expect(z.uyari, JSON.stringify(g)).toEqual(expect.arrayContaining([KAYMA, SAYAC]));
    }
    const d = duzen(ayarli("cigm", { alanlar: { ...ayari("cigm").alanlar, tarih: "x" } }));
    d.yanit("cigm.ara", liste(GENELGELER.map((s) => ({ ...s, tarih: "2026-10-08" })), { uyarilar: [KAYMA, SAYAC] }));
    expect(await ara(d, { kurum: "cigm", tarih_baslangic: "2026-11-01" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });

  test("sayı yazılmamışsa yanıt bugünküdür: not yok", async () => {
    for (const uyarilar of [[], [KAYMA]]) {
      const d = duzen();
      d.yanit("cigm.ara", liste(GENELGELER, { uyarilar }));
      for (const g of [{}, { sorgu: "uzlaştırma" }, { sorgu: "169" }]) expect(notlar(await ara(d, { kurum: "cigm", ...g }))).not.toContain("okunamadı");
    }
  });

  test("eksik satırlı liste önbelleğe girmez, sonraki çağrıda da söylenir", async () => {
    const d = duzen();
    d.yanit("cigm.ara", eksik(2));
    for (let i = 0; i < 2; i++) {
      expect(notlar(await ara(d, { kurum: "cigm" }))).toContain("cigm: listede 5 satır var, 2'si okunamadı; ");
      expect(await d.bitir()).toHaveLength(1);
    }
  });

  test("sayının eki okunuşuna uyar", () => {
    const beklenen = "1'i 2'si 3'ü 4'ü 5'i 6'sı 7'si 8'i 9'u 10'u 11'i 16'sı 20'si 30'u 40'ı 50'si 60'ı 70'i 80'i 90'ı 100'ü 140'ı 200'ü 1000'i 1203'ü";
    expect(beklenen.split(" ").map((s) => Number(s.split("'")[0])).map((n) => `${n}'${iyelikEki(n)}`).join(" ")).toBe(beklenen);
  });
});

describe("kimlik_dosyayi_geri_bulur", () => {
  const ADRESLER = ["https://www.hsk.gov.tr/a/Zab%C4%B1ta%20Y%C3%B6netmeli%C4%9Fi.pdf", "https://www.hsk.gov.tr/b/Zab%C4%B1ta%20Y%C3%B6netmeli%C4%9Fi.pdf?v=3"];

  test("listedeki kimlikle ve tr:// adresiyle istenen belge aynı satırın belgesidir", async () => {
    const m = ayarli("hsk", { kimlik_kalibi: null, kimlik_dosya_adindan: true });
    const satirlar = ADRESLER.map((adres, i) => ({ ...belgeSatiri("hsk", null, `Örnek Yönetmelik ${i}`, HSK_ADRESI), ...belgeKimligi("hsk", listeAyari("hsk", m)!, { sayi: null, adres })!, resmi_link: adres }));
    expect(new Set(satirlar.map((s) => s.kimlik)).size).toBe(2);
    for (const s of satirlar) {
      expect(s.kimlik).toMatch(/^hsk:bzabita-yonetmeligi-[a-z0-9]{8}$/);
      for (const karar_id of [s.kimlik, s.tr_uri!]) {
        const d = duzen(m);
        d.yanit("hsk.ara", liste(satirlar));
        d.yanit("hsk.getir", await belge("Örnek metin."));
        const z = await getir(d, { kurum: "hsk", karar_id });
        expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: s.kimlik, resmi_link: s.resmi_link } }] });
        expect(kimlikler(await ara(d, { kurum: "hsk", sorgu: s.kimlik }))).toEqual([s.kimlik]);
      }
    }
  });
});

// --- tür ---------------------------------------------------------------------------------------------------------------------

describe("tur_suzgeci", () => {
  const yanitli = (): Duzen => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    d.yanit("csgb.ara", liste([belgeSatiri("csgb", "2026-2027", "2026-2027 Dönemi Örnek Kamu Toplu Sözleşme")]));
    d.yanit("reklam.ara", liste([belgeSatiri("reklam", "374", "374 sayılı bülten")]));
    d.yanit("kvkk.ara", liste([Sonuc.parse({ ...kararSatiri("tbb", "2024/2196", "Örnek konu"), kaynak: "kvkk", kimlik: "kvkk:2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" })]));
    return d;
  };

  test("rehber: yalnız tcmb taşır (belge belge); alan açıklaması ve not bunu söyler", async () => {
    const z = await ara(yanitli(), { kurum: "cigm", tur: "rehber" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("rehber yalnız tcmb ve bddk'de vardır");
    expect(KurumKarariAraGirdisi.shape.tur.description).toContain("teblig ve rehber yalnız tcmb ve bddk'dedir");
    // Söz manifestle birlikte doğru kalmalı: rehber taşıyan kaynak eklenirse açıklama ve not değişir.
    for (const kurum of LISTE_KURUMLARI) expect(listeAyari(kurum, gercekManifestler)?.sinif, kurum).not.toBe("rehber");
  });

  test("kurumun taşıdığı tür: uyarı yok, yanıt süzgeçsizle aynı", async () => {
    for (const [kurum, tur] of [["cigm", "genelge"], ["reklam", "karar"], ["kvkk", "karar"]] as const) {
      const { sorgu: _a, ...suzgecli } = await ara(yanitli(), { kurum, tur });
      const { sorgu: _b, ...suzgecsiz } = await ara(yanitli(), { kurum });
      expect(suzgecli, kurum).toEqual(suzgecsiz);
      expect(suzgecli.uyari).not.toContain("filtre_yok_sayildi");
    }
  });

  test.each([
    ["cigm", "karar", "tur süzgeci uygulanmadı: cigm yalnız genelge taşır (savcılık ve ceza işleri genelgeleri)"],
    ["csgb", "genelge", "tur süzgeci uygulanmadı: csgb bu türlerden hiçbirini taşımaz (kamu toplu sözleşmeleri)"],
    ["reklam", "tarife", "tur süzgeci uygulanmadı: reklam yalnız karar taşır (aldatıcı ve haksız reklam)"],
    ["kvkk", "genelge", "tur süzgeci uygulanmadı: kvkk yalnız karar taşır (Kişisel Verileri Koruma Kurulu)"],
  ] as const)("%s + %s: söylenir, sonuç yine döner", async (kurum, tur, not) => {
    for (const g of [{}, ...(kurum === "cigm" ? [{ sorgu: "uzlaştırma" }, { sorgu: "169" }] : [])]) {
      const z = await ara(yanitli(), { kurum, tur, ...g });
      expect(z).toMatchObject({ durum: "sonuc_var", sorgu: { kurum, tur } });
      expect(z.sonuclar.length).toBeGreaterThan(0);
      expect(z.uyari).toContain("filtre_yok_sayildi");
      expect(z.sorgu_yorumu.notlar).toContain(not);
    }
  });

  test("iki_yeni_belge_turu: süzgeç kabul edilir, not türü okunur adıyla yazar", async () => {
    for (const [sinif, tur, ad] of [["genel_emir", "yonetmelik", "genel emir"], ["yonetmelik", "genel_emir", "yönetmelik"]] as const) {
      for (const [istenen, not] of [[sinif, null], [tur, `tur süzgeci uygulanmadı: cigm yalnız ${ad} taşır (örnek belgeler)`]] as const) {
        const d = duzen(ayarli("cigm", { sinif, tanim: "örnek belgeler" }));
        d.yanit("cigm.ara", liste(GENELGELER));
        const z = await ara(d, { kurum: "cigm", tur: istenen });
        expect(z).toMatchObject({ durum: "sonuc_var", sorgu: { tur: istenen } });
        expect(z.uyari.includes("filtre_yok_sayildi")).toBe(not !== null);
        if (not === null) expect(notlar(z)).not.toContain("tur süzgeci");
        else expect(z.sorgu_yorumu.notlar).toContain(not);
      }
    }
  });

  test("tanınmayan tür girdi hatasıdır", async () => {
    expect(hataMetni(await kurumKarariAra({ kurum: "cigm", tur: "yönetmelik" }, duzen().baglam))).toMatch(/^Geçersiz girdi: tur/);
  });
});

// --- sabit not ---------------------------------------------------------------------------------------------------------------

describe("sabit_not_her_yanitta", () => {
  test("arabuluculuk: liste, sonuçsuz arama, metin ve künye yanıtı; hata yanıtında da", async () => {
    const NOT = ayari("arabuluculuk").sabit_not!;
    expect(NOT).toContain("resim olarak durabilir");
    const d = duzen();
    d.yanit("arabuluculuk.ara", liste(Array.from({ length: 12 }, (_, i) => belgeSatiri("arabuluculuk", String(2026 - i), `${2026 - i} Yılı Arabuluculuk Asgari Ücret Tarifesi`))));
    d.yanit("arabuluculuk.getir", ({ sayi }) => (sayi === "2026" ? belge("Sentetik tarife metni.") : hata("pdf_donusturulemedi")));
    const [listesi, bos, numara, metin, kunye] = [
      await ara(d, { kurum: "arabuluculuk" }),
      await ara(d, { kurum: "arabuluculuk", sorgu: "ücret ne kadar" }),
      await ara(d, { kurum: "arabuluculuk", sorgu: "2010" }),
      await getir(d, { kurum: "arabuluculuk", karar_id: "2026" }),
      await getir(d, { kurum: "arabuluculuk", karar_id: "2025" }),
    ];
    expect([listesi.durum, bos.durum, numara.durum]).toEqual(["sonuc_var", "sonuc_yok", "sonuc_yok"]);
    expect(metin.belgeler[0]!.metin).toBe("Sentetik tarife metni.");
    expect(kunye).toMatchObject({ belgeler: [], sonuclar: [{ kimlik: "arabuluculuk:2025", metin_durumu: "okunamadi" }] });
    d.yanit("arabuluculuk.getir", hata("http_503"));
    d.saat.now += 13 * 3_600_000;
    const dusen = await getir(d, { kurum: "arabuluculuk", karar_id: "2026" });
    expect(dusen.durum).toBe("kaynak_erisilemedi");
    for (const z of [listesi, bos, numara, metin, kunye, dusen]) expect(z.sorgu_yorumu.notlar.filter((n) => n === NOT)).toHaveLength(1);
  });

  test("karar_getir ve kaynak okuması da yazar: metinde, künyede ve hatada bir kez", async () => {
    const NOT = ayari("arabuluculuk").sabit_not!;
    const kac = (z: Zarf): number => z.sorgu_yorumu.notlar.filter((n) => n === NOT).length;
    const d = duzen();
    d.yanit("arabuluculuk.ara", liste(TARIFELER));
    d.yanit("arabuluculuk.getir", ({ sayi }) => (sayi === "2026" ? belge("Sentetik tarife metni.") : hata("pdf_donusturulemedi")));
    const oku = async (yil: string): Promise<Zarf[]> => [zarfOku(await kararGetirAraci({ kimlik: `arabuluculuk:${yil}`, depth: "full" }, d.baglam)), await trKaynaginiOku(`tr://kurul/arabuluculuk/${yil}`, d.baglam)];
    for (const z of await oku("2026")) {
      expect(z.belgeler[0]!.metin).toContain("Sentetik tarife metni.");
      expect(kac(z)).toBe(1);
    }
    for (const z of await oku("2025")) {
      expect(z).toMatchObject({ belgeler: [], sonuclar: [{ kimlik: "arabuluculuk:2025" }] });
      expect(kac(z)).toBe(1);
    }
    d.yanit("arabuluculuk.getir", hata("http_503"));
    d.saat.now += 13 * 3_600_000;
    const dusen = zarfOku(await kararGetirAraci({ kimlik: "arabuluculuk:2026" }, d.baglam));
    expect(dusen.durum).toBe("kaynak_erisilemedi");
    expect(kac(dusen)).toBe(1);
  });

  test("notu olmayan kurumda boş not yazılmaz", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    expect((await ara(d, { kurum: "cigm" })).sorgu_yorumu.notlar).toEqual([KAYNAKLAR_ARASI_TEKRAR_NOTU]);
  });
});

// --- getir -------------------------------------------------------------------------------------------------------------------

describe("getir", () => {
  const METIN = ["MADDE 1 – Örnek amaç hükmü.", "MADDE 2 – Uzlaştırma teklifinin yapılması hakkında sentetik hüküm.", ...Array.from({ length: 40 }, (_, i) => `MADDE ${i + 3} – İlgisiz sentetik hüküm ${i + 3}.`)].join("\n\n");
  const acilan = async (kurum: "cigm" | "tbb"): Promise<Duzen> => {
    const d = duzen();
    d.yanit(`${kurum}.ara`, liste([kurum === "cigm" ? GENELGELER[0]! : kararSatiri("tbb", "2026/907", "Örnek konu")]));
    d.yanit(`${kurum}.getir`, await belge(METIN));
    return d;
  };

  test.each([["cigm", "169"], ["tbb", "2026/907"]] as const)("derinlik: %s alan yazılmadan tam metin, sorguyla yalnız ilgili bölümler", async (kurum, karar_id) => {
    const d = await acilan(kurum);
    const tam = await getir(d, { kurum, karar_id });
    expect(tam).toMatchObject({ durum: "sonuc_var", sorgu: { kurum, karar_id, depth: "full" }, belgeler: [{ metin: METIN, devam_imleci: null }] });
    const ilgili = await getir(d, { kurum, karar_id, sorgu: "uzlaştırma" });
    expect(ilgili.sorgu).toEqual({ kurum, karar_id, sorgu: "uzlaştırma", depth: "extract" });
    expect(ilgili.belgeler[0]!.metin).toContain("Uzlaştırma teklifinin");
    expect(ilgili.belgeler[0]!.metin.length).toBeLessThan(METIN.length);
    const iskelet = await getir(d, { kurum, karar_id, depth: "skeleton" });
    expect(iskelet.sorgu["depth"]).toBe("skeleton");
    expect(iskelet.belgeler[0]!.metin).not.toBe(METIN);
  });

  test("uzun metin tek yanıta dökülmez, imleçle sürer", async () => {
    const d = await acilan("cigm");
    const UZUN = "Örnek cümle. ".repeat(8_000);
    d.yanit("cigm.getir", await belge(UZUN));
    let z = await getir(d, { kurum: "cigm", karar_id: "169" });
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(20_000);
    expect(notlar(z)).toContain("metin bitmedi: ");
    let metin = z.belgeler[0]!.metin;
    while (z.belgeler[0]!.devam_imleci !== null) {
      expect(JSON.stringify(z).length).toBeLessThanOrEqual(48_000);
      z = await getir(d, { kurum: "cigm", karar_id: "169", devam_imleci: z.belgeler[0]!.devam_imleci });
      metin += z.belgeler[0]!.metin;
    }
    expect(metin).toBe(UZUN);
    expect(notlar(z)).toContain("metnin sonu: ");
    expect(notlar(z)).not.toContain("metin bitmedi");
  });

  test("belgenin uyarıları zarfa olduğu gibi geçer", async () => {
    const d = await acilan("tbb");
    const acik = (await belge(METIN)) as Extract<CagriSonucu, { tamam: true }>;
    d.yanit("tbb.getir", { ...acik, veri: { ...(acik.veri as Record<string, unknown>), uyarilar: ["kimlik_dogrulanamadi"] } } as CagriSonucu);
    for (const g of [{}, { sorgu: "uzlaştırma" }, { depth: "skeleton" }]) {
      const z = await getir(d, { kurum: "tbb", karar_id: "2026/907", ...g });
      expect(z.durum).toBe("sonuc_var");
      expect(z.uyari, JSON.stringify(g)).toContain("kimlik_dogrulanamadi");
    }
  });

  test("metni_verilmeyen_kurum: künye, bağlantı ve neden döner, belge istenmez", async () => {
    for (const [kurum, karar_id, satir] of [["rtuk", "2026/45-5", kararSatiri("rtuk", "2026/45-5", "Örnek Kanal")], ["csgb", "2026-2027", belgeSatiri("csgb", "2026-2027", "2026-2027 Dönemi Örnek Sözleşme")]] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([satir]));
      const z = await getir(d, { kurum, karar_id, sorgu: "örnek" });
      expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: satir.kimlik, resmi_link: satir.resmi_link }], agent_action_hint: "proceed_with_caveat" });
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([ayari(kurum).sabit_not, "metni verilmiyor; resmî bağlantıdan açın"]));
      expect((await d.bitir()).map(([istek]) => istek)).toEqual([`${kurum}.ara`]);
    }
  });

  test("tbb metni kapalıyken: kararın sayfası istenmez; numara başka kararın esas numarasıysa künyede de söylenir", async () => {
    const d = duzen(METINSIZ);
    d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/40", "Örnek özen yükümlülüğü", { esas_no: "2026/115" }), kararSatiri("tbb", "2026/115", "Örnek ücret")]));
    const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "tbb:2026-115" }], agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    expect(notlar(z)).toContain("2026/115 aynı zamanda tbb:2026-40 kararının esas numarası");
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["tbb.ara"]);
  });

  test("tbb metni kapalıyken: tam künyedeki esas numarası metin verilmese de karşılaştırılır", async () => {
    for (const [esas, uyari] of [["2026/115", []], ["2025/3", ["eslesme_belirsiz"]]] as const) {
      const d = duzen(METINSIZ);
      d.yanit("tbb.ara", liste([kararSatiri("tbb", "2026/40", "Örnek özen yükümlülüğü", { esas_no: "2026/115" })]));
      const z = await getir(d, { kurum: "tbb", karar_id: `E. ${esas} K. 2026/40` });
      expect(z, esas).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "tbb:2026-40" }], uyari });
      if (uyari.length > 0) expect(notlar(z)).toContain("tbb:2026-40 kararının esas numarası 2026/115; yazılan 2025/3");
    }
  });

  test("listede_kalmayan_numarasiz_kimlik_baska_belge_acmaz", async () => {
    const d = duzen();
    await kunyeKaydet(d.baglam.env, [belgeSatiri("hsk", null, "Örnek İlke Kararı", HSK_ADRESI)]);
    d.yanit("hsk.getir", hata("http_404"));
    d.yanit("hsk.ara", liste([belgeSatiri("hsk", null, "Örnek İlke Kararı", HSK_ADRESI.replace("202610081201", "202612010900"))]));
    const z = await getir(d, { kurum: "hsk", karar_id: HSK_KIMLIGI });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
    expect(notlar(z)).toContain(`${HSK_KIMLIGI}: listede yok; kurum dosyayı yeni adla yüklediyse kimliği değişmiştir, listeyi sorgusuz isteyin`);
    expect(await d.bitir()).toEqual([["hsk.getir", { adres: HSK_ADRESI }], ["hsk.ara", {}]]);
  });

  test("tanınmayan ya da eksik karar_id kurumun biçimini örnekler", async () => {
    const d = duzen();
    for (const kurum of LISTE_KURUMLARI) for (const girdi of [{ kurum }, { kurum, karar_id: "abc" }]) expect(hataMetni(await kurumKarariGetir(girdi, d.baglam)), kurum).toContain(kurum);
    expect(await d.bitir()).toEqual([]);
  });
});

// --- inceleme düzeltmeleri ---------------------------------------------------------------------------------------------------

describe("numara bir kararın karar, başka kararın esas numarasıysa", () => {
  const ARANAN = kararSatiri("tbb", "2026/115", "Örnek konu", { esas_no: "2025/9" });
  const OBURU = kararSatiri("tbb", "2026/40", "Başka konu", { esas_no: "2026/115" });
  const NOT = "2026/115 aynı zamanda tbb:2026-40 kararının esas numarası";
  const site = async (satirlar: Kunye[], ek = {}): Promise<Duzen> => {
    const d = duzen();
    d.yanit("tbb.ara", liste(satirlar, ek));
    d.yanit("tbb.getir", await belge("Sentetik karar metni."));
    return d;
  };

  test("arama: karar numarası uyan verilir, öbürü uyarıyla ve notla söylenir", async () => {
    const d = await site([OBURU, ARANAN]);
    const z = await ara(d, { kurum: "tbb", sorgu: "2026/115" });
    expect(kimlikler(z)).toEqual(["tbb:2026-115"]);
    expect(z).toMatchObject({ durum: "sonuc_var", uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain(NOT);
    expect(await d.bitir()).toHaveLength(1);
  });

  test("getir: numarayla isteneni açar, öbürünü söyler; künye depodayken de", async () => {
    const d = await site([OBURU, ARANAN]);
    for (let i = 0; i < 2; i++) {
      const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
      expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ metin: "Sentetik karar metni.", kunye: { kimlik: "tbb:2026-115" } }], agent_action_hint: "proceed_with_caveat" });
      expect(z.uyari).toContain("eslesme_belirsiz");
      expect(notlar(z)).toContain(NOT);
      // İkincisinde künye depodan, metin önbellekten gelir: siteye yalnız denetim araması gider.
      expect(await d.bitir()).toEqual([["tbb.ara", { sayi: "2026/115" }], ...(i === 0 ? [["tbb.getir", { adres: ARANAN.resmi_link, sayi: "2026/115" }]] : [])]);
      d.saat.now += 60_000;
    }
    // Kimlik ve adres karar numarasıdır: belirsizlik yoktur, künyesi bilinen karar için liste istenmez.
    for (const sorgu of ["tbb:2026-115", "tr://kurul/tbb/2026-115"]) expect(await ara(d, { kurum: "tbb", sorgu }), sorgu).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed" });
    await d.bitir();
    const kimlikle = await getir(d, { kurum: "tbb", karar_id: "tbb:2026-115" });
    expect(kimlikle.uyari).not.toContain("eslesme_belirsiz");
    expect((await d.bitir()).map(([istek]) => istek)).not.toContain("tbb.ara");
  });

  test("başka kararın esas numarası değilse uyarı da not da yoktur; kararın kendi esas numarası sayılmaz", async () => {
    const ayni = kararSatiri("tbb", "2026/115", "Örnek konu", { esas_no: "2026/115" });
    for (const satirlar of [[ARANAN], [ayni]]) {
      const d = await site(satirlar);
      for (const z of [await ara(d, { kurum: "tbb", sorgu: "2026/115" }), await getir(d, { kurum: "tbb", karar_id: "2026/115" })]) {
        expect(z).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed" });
        expect(notlar(z)).not.toContain("esas numarası;");
        expect(notlar(z)).not.toContain("aynı zamanda");
      }
    }
  });

  test("aramanın ilk sayfası doluysa öbür sayfadaki karar söylenemez: ihtiyat ve not", async () => {
    const d = await site([ARANAN], { toplam: 11, uyarilar: [TAVAN] });
    for (const z of [await ara(d, { kurum: "tbb", sorgu: "2026/115" }), await getir(d, { kurum: "tbb", karar_id: "2026/115" })]) {
      expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain("aramanın yalnız ilk sayfasına bakıldı; 2026/115 başka bir kararın esas numarası da olabilir");
    }
  });

  test("denetim araması düşerse künyesi bilinen karar yine açılır, denetlenemediği yazar", async () => {
    const d = await site([OBURU, ARANAN]);
    await kunyeKaydet(d.baglam.env, [ARANAN]);
    d.yanit("tbb.ara", hata("http_503"));
    const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("2026/115 başka bir kararın esas numarası da olabilir, denetlenemedi");
  });

  test("süre azaldıysa denetim için siteye gidilmez, denetlenemediği yazar", async () => {
    const d = await site([OBURU, ARANAN]);
    await kunyeKaydet(d.baglam.env, [ARANAN]);
    const metin = await belge("Sentetik karar metni.");
    d.yanit("tbb.getir", () => {
      d.saat.now += 45_000;
      return metin;
    });
    const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("denetlenemedi");
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["tbb.getir"]);
  });

  test("devam sayfası yeniden denetlenmez", async () => {
    const d = await site([ARANAN]);
    d.yanit("tbb.getir", await belge("Örnek cümle. ".repeat(8_000)));
    const ilk = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    await d.bitir();
    await getir(d, { kurum: "tbb", karar_id: "2026/115", devam_imleci: ilk.belgeler[0]!.devam_imleci });
    expect((await d.bitir()).map(([istek]) => istek)).not.toContain("tbb.ara");
  });

  test("esas numarası olduğu yazıldıysa o karar verilir", async () => {
    for (const sorgu of ["E. 2026/115", "2026/115 E.", "Esas No: 2026/115", "esas 2026-115"]) {
      const d = await site([ARANAN, OBURU]);
      const z = await ara(d, { kurum: "tbb", sorgu });
      expect(kimlikler(z), sorgu).toEqual(["tbb:2026-40"]);
      expect(notlar(z), sorgu).toContain("tbb: 2026/115 esas numarası olarak arandı");
      expect(await d.bitir(), sorgu).toEqual([["tbb.ara", { sayi: "2026/115" }]]);
    }
    const d = await site([ARANAN]);
    expect(await ara(d, { kurum: "tbb", sorgu: "E. 2026/115" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });
});

describe("numaranın olağan yazımları", () => {
  const YAZIMLAR = ["N", "N sayılı", "N sayılı genelge", "N SAYILI GENELGE", "N sayılı genelgesi", "N numaralı genelge", "N no'lu genelge", "N no’lu genelge", "N no.lu genelge", "N nolu genelge", "genelge N", "Genelge No: N", "genelge no N", "N sayılı bakanlık genelgesi"];

  test.each([
    ["cigm", "169", YAZIMLAR],
    ["cigm", "5/2", YAZIMLAR],
    ["higm", "109", YAZIMLAR],
    ["bilirkisilik", "2025/1", YAZIMLAR],
    ["tbb", "2026/907", ["N sayılı karar", "N sayılı kararı", "K. N", "N K.", "Karar No: N", "karar N"]],
    ["rtuk", "2026/45-5", ["N sayılı karar", "N numaralı karar", "karar no N"]],
    ["arabuluculuk", "2026", ["N tarifesi", "N TARİFESİ"]],
  ] as const)("%s %s", async (kurum, no, yazimlar) => {
    const satir = kurum === "tbb" || kurum === "rtuk" ? kararSatiri(kurum, no, "Örnek konu") : belgeSatiri(kurum, no, `${no} Örnek Belge`);
    for (const yazim of yazimlar) {
      const sorgu = yazim.replace(/\bN\b/, no);
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([satir]));
      d.yanit(`${kurum}.getir`, await belge("Sentetik metin."));
      const z = await ara(d, { kurum, sorgu });
      expect(kimlikler(z), sorgu).toEqual([satir.kimlik]);
      expect(notlar(z), sorgu).not.toContain("başlıklarda arandı");
      expect((await getir(d, { kurum, karar_id: sorgu })).durum, sorgu).toBe("sonuc_var");
    }
  });

  // Örneği yazan ajan boş dönmesin. Kurumların 24 Aralık 2026'da kaydedilen listelerindeki numaralar; RTÜK'ün ve TBB'nin yalnız ilk satırları. HSK ve YÖK numara yazmaz.
  test.each([
    ["cigm", "1 5/2 11 13 14 16/1 17/1 18/1 19 20/1 25/1 27 28/1 33 100/1 147 148 153/1 155/1 156 157 158 159 160 161 162 163 164 165 166 2026/2"],
    ["higm", "2025/1"],
    ["bilirkisilik", "169 171 2025/1"],
    ["arabuluculuk", "2026 2025 2024 2023 2022 2021 2020"],
    ["csgb", "2026-2027 2024-2025 2022-2023 2018-2019 2016-2017 2014-2015 2012-2013"],
    ["rtuk", "2026/45-5 2026/45-6 2026/45-7"],
    ["tbb", "2026/907 2026/911 2026/866"],
  ] as const)("iletilerdeki örnek numara kurumun listesinde var: %s", async (kurum, kayitli) => {
    const d = duzen();
    const iletiler = [hataMetni(await kurumKarariGetir({ kurum }, d.baglam)), hataMetni(await kararGetirAraci({ kimlik: `${kurum}:?` }, d.baglam))];
    for (const ileti of iletiler) {
      const ornekler = ileti.split(/[\s,;()]+/).flatMap((s) => kurumKimligiCoz(kurum, s)?.sayi ?? []);
      expect(ornekler.length, ileti).toBeGreaterThan(0);
      for (const o of ornekler) expect(kayitli.split(" "), ileti).toContain(o);
    }
    if (kurum !== "cigm") return;
    const yayinNotu = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../docs/yayin-notlari.md"), "utf-8");
    expect(kayitli.split(" ")).toContain(/«(\S+) sayılı genelge» bulunur/.exec(yayinNotu)?.[1]);
  });

  test("başka belgenin numarası kurumunki sanılmaz; ilk üç kurulun okuması değişmedi", () => {
    for (const [kurum, girdi] of [
      ["higm", "6100 sayılı kanun genelgesi"],
      ["higm", "6100 sayılı kanun"],
      ["cigm", "169 sayılı genelge uzlaştırma"],
      ["cigm", "genelge"],
      ["hsk", "5 sayılı ilke kararı"],
      ["tbb", "2026/907 sayılı genelge"],
      ["reklam", "374 sayılı bülten"],
      ["reklam", "374 nolu"],
      ["spk", "2026/92 sayılı karar"],
      ["rekabet", "26-32/939-397 sayılı karar"],
    ] as const) expect(kurumKimligiCoz(kurum, girdi), `${kurum}: ${girdi}`).toBeNull();
    for (const kurum of ["reklam", "spk", "rekabet"] as const) expect(kurumKimligiCoz(kurum, { reklam: "374", spk: "2026/92", rekabet: "26-32/939-397" }[kurum] + " sayılı")).not.toBeNull();
    const bas = performance.now();
    for (const bosluk of [" ", " -", "1 "]) expect(kurumKimligiCoz("cigm", `169${bosluk.repeat(200_000)}x`)).toBeNull();
    expect(performance.now() - bas).toBeLessThan(1_000);
  });

  test("konuyla birlikte yazılan numara başlıkta aranır", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(UZUN_LISTE));
    for (const sorgu of ["169 sayılı genelge uzlaştırma", "uzlaştırma genelge no 169", "169 no'lu uzlaştırma genelgesi"]) expect(kimlikler(await ara(d, { kurum: "cigm", sorgu })), sorgu).toEqual(["cigm:169"]);
  });
});

describe("belge türünün adı başlıkta aranmaz", () => {
  const numarasiz = { hsk: (i: number) => `https://www.hsk.gov.tr/Eklentiler/20261008120${i}ornek-karar.pdf`, higm: (i: number) => `https://higm.adalet.gov.tr/Resimler/SayfaDokuman/010120261200${10 + i}.pdf`, yuksekogretim: (i: number) => `https://www.yok.gov.tr/documents/0123456789ab${i}.pdf` };

  test.each([
    ["higm", ["Örnek Tebligat İşlemleri", "Başka Konu Hakkında Genelge"], "tebligat işlemleri genelgesi", 0],
    ["hsk", ["Örnek Atama Usulü", "Başka Konu İlke Kararı"], "atama ilke kararları", 0],
    ["yuksekogretim", ["Örnek Yatay Geçiş Yönetmeliği", "Başka Konu Usul ve Esaslar"], "yatay geçiş usul ve esasları", 0],
  ] as const)("%s: «%s»", async (kurum, basliklar, sorgu, sira) => {
    const satirlar = basliklar.map((b, i) => belgeSatiri(kurum, null, b, numarasiz[kurum](i)));
    const d = duzen();
    d.yanit(`${kurum}.ara`, liste(satirlar));
    expect(kimlikler(await ara(d, { kurum, sorgu }))).toEqual([satirlar[sira]!.kimlik]);
  });

  test("arabuluculuk: «tarife» aranmaz, öbür sözcükler aranır", async () => {
    const d = duzen();
    d.yanit("arabuluculuk.ara", liste(TARIFELER.map((t, i) => ({ ...t, baslik: i === 0 ? "2026 Yılı Asgari Ücretler" : t.baslik }))));
    expect(kimlikler(await ara(d, { kurum: "arabuluculuk", sorgu: "2026 asgari ücret tarifesi" }))).toEqual(["arabuluculuk:2026"]);
  });

  test("yalnız tür adı yazıldıysa liste bütün verilir ve söylenir", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(UZUN_LISTE));
    const z = await ara(d, { kurum: "cigm", sorgu: "genelgeler" });
    expect(z.sonuclar).toHaveLength(11);
    expect(notlar(z)).toContain("cigm: sorguda yalnız belge türü yazıyor; listenin tamamı verildi");
    expect(notlar(z)).not.toContain("başlıklarda arandı");
  });
});

describe("listede numarası yazmayan belgeler", () => {
  const NUMARASIZ = Array.from({ length: 10 }, (_, i) => belgeSatiri("higm", null, `Örnek Konu ${i}`, `https://higm.adalet.gov.tr/Resimler/SayfaDokuman/010120261200${10 + i}.pdf`));
  const NOT = "listedeki 10 belgede numara yazmıyor; sorgusuz çağrı hepsini verir";

  test("bulunamayan numara «yok» değil «bakılamadı»dır; numarası yazan belge bulunur", async () => {
    const d = duzen();
    d.yanit("higm.ara", liste([belgeSatiri("higm", "109", "109 Nolu Genelge"), ...NUMARASIZ]));
    for (const z of [await ara(d, { kurum: "higm", sorgu: "105" }), await getir(d, { kurum: "higm", karar_id: "105" }), await ara(d, { kurum: "higm", sorgu: "105 sayılı genelge" })]) {
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain(NOT);
      expect(notlar(z)).not.toContain("listede yok");
    }
    expect(kimlikler(await ara(d, { kurum: "higm", sorgu: "109" }))).toEqual(["higm:109"]);
  });

  test("bütün belgeleri numaralı listede bulunamayan numara yoktur; numarasız kimlik için kural işlemez", async () => {
    const d = duzen();
    d.yanit("cigm.ara", liste(GENELGELER));
    expect(await getir(d, { kurum: "cigm", karar_id: "105" })).toMatchObject({ sebep: "http_404" });
    d.yanit("higm.ara", liste(NUMARASIZ));
    const z = await getir(d, { kurum: "higm", karar_id: "higm:b99999999999999" });
    expect(z.sebep).toBe("http_404");
    expect(notlar(z)).not.toContain(NOT);
  });
});

describe("incelemenin küçük bulguları", () => {
  test("kısa listede eşleşme yoksa listenin kendisi verilir, eşleşme olmadığı yazar", async () => {
    const d = duzen();
    d.yanit("arabuluculuk.ara", liste(TARIFELER));
    for (const sorgu of ["arabuluculuk ücreti ne kadar", "arabulucu ücreti", "arabulucu ücret tarifesi"]) {
      const { zarf: z, kapsam } = await kurumBelgeAra(d.baglam, { kurum: "arabuluculuk", sorgu }, "arabuluculuk");
      expect(z.sonuclar, sorgu).toHaveLength(2);
      expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
      expect(z.uyari).toContain("sorgu_dar_olabilir");
      const not = "arabuluculuk: sorgu hiçbir başlıkta bulunmadı; liste kısa olduğundan tamamı (2 belge) verildi, eşleşme sayılmaz";
      expect(z.sorgu_yorumu.notlar.filter((n) => n !== KAYNAKLAR_ARASI_TEKRAR_NOTU)[0]).toBe(not);
      expect(kapsam).toEqual({ tur: "kisa_liste", not }); // toplu yanıt kısalırken bu not düşmez
    }
  });

  test("rtuk: toplantı numarası sitenin numara alanına gider, karar numarası önerilir", async () => {
    for (const sorgu of ["2026/45", "2026-45 sayılı toplantı", "toplantı no: 2026/045", "2026/45 sayılı karar"]) {
      const d = duzen();
      d.yanit("rtuk.ara", liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal"), kararSatiri("rtuk", "2026/45-6", "Örnek Kanal"), kararSatiri("rtuk", "2026/4-5", "Örnek Kanal")]));
      const z = await ara(d, { kurum: "rtuk", sorgu });
      expect(kimlikler(z), sorgu).toEqual(["rtuk:2026-45-5", "rtuk:2026-45-6"]);
      expect(await d.bitir(), sorgu).toEqual([["rtuk.ara", { sayi: "2026/45" }]]);
      expect(notlar(z), sorgu).toContain("rtuk: 2026/45 toplantı numarası olarak arandı; tek karar için karar numarasını da yazın (örn. 2026/45-5)");
    }
  });

  test("rtuk: öneri eldeki aramaya uyar", async () => {
    const TARIH = { tarih_baslangic: "2026-01-01" };
    for (const [g, oneri] of [
      [{ sorgu: "şiddet" }, "sorguyu daraltın ya da tarih süzgeci verin"],
      [TARIH, "tarih aralığını daraltın ya da sorgu ekleyin"],
      [{ sorgu: "şiddet", ...TARIH }, "sorguyu ya da tarih aralığını daraltın"],
    ] as const) {
      const d = duzen();
      d.yanit("rtuk.ara", liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal")], { uyarilar: [TAVAN] }));
      expect(notlar(await ara(d, { kurum: "rtuk", ...g }))).toContain(`rtuk: aramada yalnız ilk 30 sonuç verilir; ${oneri}`);
      expect(hataMetni(await kurumKarariAra({ kurum: "rtuk", sayfa: 2, ...g }, d.baglam))).toContain(`yalnız ilk 30 sonuç verilir; ${oneri}`);
    }
  });

  test("sitede boş arama: sayfa okunamamış olabilirse not söyler; numara içeren sorguya numarayı yalın yazması önerilir", async () => {
    const SOZ = "sayfa okunamamış da olabilir";
    for (const g of [{ kurum: "tbb", sorgu: "ücret" }, { kurum: "rtuk", sorgu: "şiddet" }, { kurum: "rtuk", tarih_baslangic: "2026-01-01" }]) {
      const d = duzen();
      d.yanit(`${g.kurum}.ara`, BOS);
      expect(notlar(await ara(d, g)), JSON.stringify(g)).toContain(SOZ);
      d.yanit(`${g.kurum}.ara`, liste([]));
      const z = await ara(d, g);
      expect(notlar(z), JSON.stringify(g)).not.toContain(SOZ);
      expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" }); // uyarısız boş yanıtta da
    }
    const d = duzen();
    d.yanit("rekabet.ara", BOS);
    expect(notlar(await ara(d, { kurum: "rekabet", sorgu: "ücret" }))).not.toContain(SOZ); // ilk dilimin yanıtı değişmedi
    d.yanit("tbb.ara", BOS);
    expect(notlar(await ara(d, { kurum: "tbb", sorgu: "2026/40 numaralı disiplin kararı" }))).toContain("Karar numarası arıyorsanız yalnız numarayı yazın (örn. 2026/907)");
  });

  test("tanınmayan kurum adı: bağlı kurumların adları yazar", async () => {
    const d = duzen(etkin(["reklam", "rtuk"]));
    for (const g of [{ sorgu: "örnek" }, { karar_id: "1" }]) {
      const cagri = "sorgu" in g ? kurumKarariAra : kurumKarariGetir;
      expect(hataMetni(await cagri({ kurum: "adalet", ...g }, d.baglam))).toContain("kurum: tanınmayan ad; bağlı kurumlar: kvkk, reklam, rtuk; kurum alanına birini aynen yazın");
    }
    for (const kurum of ["tbb"]) {
      for (const z of [await ara(d, { kurum, sorgu: "örnek" }), await getir(d, { kurum, karar_id: "1" })]) {
        expect(z.sebep, kurum).toBe("kaynak_aktif_degil");
        expect(z.sorgu_yorumu.notlar, kurum).toEqual(["bağlı kurumlar: kvkk, reklam, rtuk; kurum alanına birini aynen yazın"]);
      }
    }
    // Tur 31: harf farkı ve tam ad kurumun kendisini bulur; bağlı değilse liste yine görünür.
    const yok = await ara(d, { kurum: "yök", sorgu: "örnek" });
    expect([yok.sebep, yok.kaynak, yok.sorgu_yorumu.notlar]).toEqual(["kaynak_aktif_degil", "yuksekogretim", ["bağlı kurumlar: kvkk, reklam, rtuk; kurum alanına birini aynen yazın", "kurum: «yök» → yuksekogretim"]]);
  });

  test("sorgu alanının açıklaması numarayı kvkk dışındaki bütün kurumlar için söyler", () => {
    const tanimlar = new Map<string, z.ZodType>();
    kurumKarariAraclariniKaydet({ registerTool: (ad: string, t: { inputSchema: z.ZodType }) => void tanimlar.set(ad, t.inputSchema) } as never, duzen().baglam);
    const { properties } = z.toJSONSchema(tanimlar.get("kurum_karari_ara")!) as { properties: Record<string, { description: string }> };
    expect(properties["sorgu"]!.description).toContain("kvkk dışında belge numarası da olur (örn. 374, 26-32/939-397, 2026/92)");
  });

  test("rtuk: başlık araması da tarih süzgecini taşır", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === undefined ? liste([kararSatiri("rtuk", "2026/45-5", "Örnek Kanal")]) : BOS));
    await ara(d, { kurum: "rtuk", sorgu: "şiddet", tarih_baslangic: "2026-10-01", tarih_bitis: "2026-10-31" });
    const tarih = { tarih_bas: "2026-10-01", tarih_bit: "2026-10-31" };
    expect(await d.bitir()).toEqual([["rtuk.ara", { metin: "şiddet", ...tarih }], ["rtuk.ara", { baslik: "şiddet", ...tarih }]]);
  });

  test("numara aramasında da aramanın sınırı yazar", async () => {
    for (const [kurum, no, soz] of [["tbb", "2026/907", "karar metinlerine bakılmadı"], ["rtuk", "2026/45-5", "şerhler aranmadı"]] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([kararSatiri(kurum, no, "Örnek konu")]));
      expect(notlar(await ara(d, { kurum, sorgu: no })), kurum).toContain(soz);
    }
  });

  test("adresi yıla bölünmemiş listeye yıl gönderilmez", async () => {
    for (const kurum of LISTE_KURUMLARI) {
      if (ayari(kurum).adres.includes("{yil}")) continue;
      if (kurum === "sayistay") continue; // karar numarasıyla siteye istek gitmez (`kaynak/kurumlar/sayistay.test.ts`)
      const hedef = { reklam: "374", rekabet: "26-32/939-397", spk: "2026/92", rtuk: "2026/45-5", tbb: "2026/907", hsk: HSK_KIMLIGI, csgb: "2026-2027", cigm: "169", higm: "2026/2", arabuluculuk: "2026", bilirkisilik: "2025/1", yuksekogretim: "yuksekogretim:b0123456789abc", tihek: "2026/95", kgk: "kgk:b0123456789abc", bedk: "bedk:b0123456789abc",
        bursabelediye: "A002.Y.001",
        kayseribelediye: "kayseribelediye:bzabita-0a1b2c3d",
        gaziantepbelediye: "gaziantepbelediye:bimar-0a1b2c3d",
        denizlibelediye: "denizlibelediye:bzabita-0a1b2c3d",
        sanliurfavalilik: "2026/5",
        mersinvalilik: "2026/2",
        giresunvalilik: "2026/4",
        btk: "2026/DK-YED/289",
        sayistay: "99815",
        tcmb: "tcmb:b0123abcd-1111-4222-8333-444444444444",
        bddk: "11601",
      }[kurum];
      const d = duzen();
      d.yanit(`${kurum}.ara`, hata("http_503"));
      await ara(d, { kurum, sorgu: hedef });
      await getir(d, { kurum, karar_id: hedef });
      const istekler = await d.bitir();
      expect(istekler.length, kurum).toBeGreaterThan(0);
      for (const [, govde] of istekler) expect(govde, kurum).not.toHaveProperty("yil");
    }
  });
});

// --- ikinci inceleme ------------------------------------------------------------------------------------------------------

describe("ana numarası yazılan genelge", () => {
  const genelge = (sayi: string, konu: string, kurum: ListeKurumu = "cigm"): KurumBelgesi => belgeSatiri(kurum, sayi, `${sayi} Nolu Genelge (${konu})`);
  const LISTE = [genelge("169", "Uzlaştırma"), genelge("5/1", "Örnek Konu A"), genelge("51/3", "Örnek Konu B"), genelge("5/2", "Örnek Konu C"), genelge("15/5", "Örnek Konu D"), genelge("2026/2", "6284 Sayılı Kanun Uygulaması")];
  const site = (satirlar: Sonuc[] = LISTE, kurum = "cigm"): Duzen => {
    const d = duzen();
    d.yanit(`${kurum}.ara`, liste(satirlar));
    return d;
  };

  test("listede yoksa bölümleri notla verilir; hangisi istendiği belli değildir", async () => {
    for (const sorgu of ["5", "5 genelgesi", "5 sayılı genelge", "genelge 5", "5 nolu genelge"]) {
      const z = await ara(site(), { kurum: "cigm", sorgu });
      expect(kimlikler(z), sorgu).toEqual(["cigm:5-1", "cigm:5-2"]);
      expect(z, sorgu).toMatchObject({ durum: "sonuc_var", toplam: 2, uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z), sorgu).toContain("5 numaralı genelge listede yok; 5/1, 5/2 var");
      expect(notlar(z), sorgu).not.toContain("tek başına yazılan sayı");
    }
    const yil = await ara(site(), { kurum: "cigm", sorgu: "2026 genelgesi" });
    expect(kimlikler(yil)).toEqual(["cigm:2026-2"]);
    expect(yil.agent_action_hint).toBe("proceed_with_caveat");
    // Numaranın kendisi listedeyse yalnız o verilir.
    const tam = await ara(site([...LISTE, genelge("5", "Örnek Konu E")]), { kurum: "cigm", sorgu: "5 genelgesi" });
    expect(kimlikler(tam)).toEqual(["cigm:5"]);
    expect(tam).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" });
  });

  test("getir belge açmaz, adayları kimlikleriyle sayar", async () => {
    for (const [karar_id, soz] of [["5", "5 numaralı genelge listede yok; 5/1, 5/2 var (cigm:5-1, cigm:5-2)"], ["cigm:5", "5/1, 5/2 var"], ["2026 genelgesi", "2026 numaralı genelge listede yok; 2026/2 var (cigm:2026-2)"]] as const) {
      const d = site();
      const z = await getir(d, { kurum: "cigm", karar_id });
      expect(z, karar_id).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z), karar_id).toContain(soz);
      expect((await d.bitir()).map(([istek]) => istek), karar_id).toEqual(["cigm.ara"]);
    }
    const cok = await getir(site(Array.from({ length: 14 }, (_, i) => genelge(`2026/${i + 1}`, "Örnek"))), { kurum: "cigm", karar_id: "2026" });
    expect(notlar(cok)).toContain("2026/10 ve 4 belge daha var (cigm:2026-1,");
    expect(notlar(cok)).not.toContain("2026/11");
  });

  test("numarası yazmayan belgeler de varsa ikisi birlikte söylenir", async () => {
    const satirlar = [genelge("5/2", "Örnek", "higm"), belgeSatiri("higm", null, "Örnek Konu", "https://higm.adalet.gov.tr/Resimler/SayfaDokuman/01012026120010.pdf")];
    const z = await ara(site(satirlar, "higm"), { kurum: "higm", sorgu: "5 genelgesi" });
    expect(kimlikler(z)).toEqual(["higm:5-2"]);
    expect(notlar(z)).toContain("5 numaralı genelge okunan satırlarda yok; 5/2 var");
    expect(notlar(z)).toContain("listedeki 1 belgede numara yazmıyor");
  });

  test("bölümü de yoksa sayı başlıklarda aranır; belgenin kendi numarası sayılmaz", async () => {
    for (const sorgu of ["6284 genelgesi", "6284", "6284 sayılı genelge"]) {
      const z = await ara(site(), { kurum: "cigm", sorgu });
      expect(kimlikler(z), sorgu).toEqual(["cigm:2026-2"]);
      expect(z, sorgu).toMatchObject({ uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z), sorgu).toContain("cigm: 6284 numaralı genelge bulunmadı; başlığında 6284 geçen 1 belge verildi");
    }
    for (const sorgu of ["2 genelgesi", "3", "cigm:6284"]) expect(await ara(site(), { kurum: "cigm", sorgu }), sorgu).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
  });

  test("ilk dilimde ve tarifede kural işlemez", async () => {
    const spk = duzen();
    spk.yanit("spk.ara", liste([belgeSatiri("spk", "2026/92", "2026/92 sayılı bülten")]));
    expect((await ara(spk, { kurum: "spk", sorgu: "2026/9" })).sonuclar).toEqual([]);
    expect(await ara(site(TARIFELER, "arabuluculuk"), { kurum: "arabuluculuk", sorgu: "2019 tarifesi" })).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  });
});

describe("TBB'nin tam künyesi", () => {
  const KARAR = kararSatiri("tbb", "2026/40", "Örnek konu", { esas_no: "2026/115" });
  const OBURU = kararSatiri("tbb", "2026/907", "Başka konu", { esas_no: "2026/40" });
  const site = async (): Promise<Duzen> => {
    const d = duzen();
    d.yanit("tbb.ara", liste([OBURU, KARAR]));
    d.yanit("tbb.getir", await belge("Sentetik karar metni."));
    return d;
  };

  test("esas ve karar numarası birlikte yazıldıysa karar numarası aranır, belirsizlik yoktur", async () => {
    for (const yazim of ["E. 2026/115 K. 2026/40", "E.2026/115, K.2026/40", "Esas 2026/115 Karar 2026/40", "Esas No: 2026/115 Karar No: 2026/40", "ESAS NO : 2026/115 - KARAR NO : 2026/40", "2026/115 E. 2026/40 K.", "2026/115 E., 2026/40 K. sayılı kararı", "2026/115 Esas ve 2026/40 Karar", "K. 2026/40 E. 2026/115"]) {
      const d = await site();
      const z = await ara(d, { kurum: "tbb", sorgu: yazim });
      expect(kimlikler(z), yazim).toEqual(["tbb:2026-40"]);
      expect(z, yazim).toMatchObject({ uyari: [], agent_action_hint: "auto_proceed" });
      expect(await d.bitir(), yazim).toEqual([["tbb.ara", { sayi: "2026/40" }]]);
      const acilan = await getir(d, { kurum: "tbb", karar_id: yazim });
      expect(acilan, yazim).toMatchObject({ belgeler: [{ kunye: { kimlik: "tbb:2026-40" } }], uyari: [], agent_action_hint: "auto_proceed" });
      expect((await d.bitir()).filter(([istek]) => istek === "tbb.ara").length, yazim).toBeLessThanOrEqual(1);
    }
  });

  test("yazılan esas numarası kararınkine uymuyorsa söylenir", async () => {
    const SOZ = "tbb:2026-40 kararının esas numarası 2026/115; yazılan 2025/3";
    const d = await site();
    for (const z of [await ara(d, { kurum: "tbb", sorgu: "E. 2025/3 K. 2026/40" }), await getir(d, { kurum: "tbb", karar_id: "E. 2025/3 K. 2026/40" })]) {
      expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
      expect(z.uyari).toContain("eslesme_belirsiz");
      expect(notlar(z)).toContain(SOZ);
    }
  });

  test("tek numaranın yazımları; başka kurumda ve eksik künyede tanınmaz", async () => {
    for (const [sorgu, kimlik] of [["Esas 2026/115", "tbb:2026-40"], ["ESAS NO 2026/115", "tbb:2026-40"], ["2026/115 esas sayılı karar", "tbb:2026-40"], ["Karar 2026/40", "tbb:2026-40"], ["KARAR NO: 2026/40", "tbb:2026-40"]] as const) expect(kimlikler(await ara(await site(), { kurum: "tbb", sorgu })), sorgu).toEqual([kimlik]);
    for (const [kurum, girdi] of [["spk", "E. 2026/115 K. 2026/92"], ["rekabet", "E. 2026/1 K. 26-32/939-397"], ["cigm", "E. 2026/1 K. 2026/2"], ["tbb", "E. 2026/115 ücret K. 2026/40"], ["tbb", "2026/115 2026/40"], ["tbb", "E. 2026/115 E. 2026/40"]] as const) expect(kurumKimligiCoz(kurum, girdi), `${kurum}: ${girdi}`).toBeNull();
    const bas = performance.now();
    for (const parca of [" ", " -", "1 ", "E. ", "2026/1 "]) expect(kurumKimligiCoz("tbb", `E. 2026/115${parca.repeat(200_000)}x`)).toBeNull();
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

test("ek aramada açılan karar çıkmadıysa esas denetimi yapılmamış sayılır", async () => {
  const ARANAN = kararSatiri("tbb", "2026/115", "Örnek konu", { esas_no: "2025/9" });
  for (const yanit of [BOS, liste([]), liste([kararSatiri("tbb", "2026/1150", "Başka konu", { esas_no: "2026/3" })])]) {
    const d = duzen();
    await kunyeKaydet(d.baglam.env, [ARANAN]);
    d.yanit("tbb.ara", yanit);
    d.yanit("tbb.getir", await belge("Sentetik karar metni."));
    const z = await getir(d, { kurum: "tbb", karar_id: "2026/115" });
    expect(z).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("2026/115 başka bir kararın esas numarası da olabilir, denetlenemedi");
  }
});

// --- bağlı olmayan -----------------------------------------------------------------------------------------------------------

test.each(["aktif", "olculecek"])("uyusmazlik_kurum_diye_sorulursa: %s ise karar aracına yalnız etkinken gönderir", async (durum) => {
  const m = etkin();
  (m.kaynaklar as Record<string, { durum: string }>)["uyusmazlik"]!.durum = durum;
  const d = duzen(m);
  for (const z of [await ara(d, { kurum: "uyusmazlik", sorgu: "görev" }), await getir(d, { kurum: "uyusmazlik", karar_id: "2026/510" })]) {
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", sonuclar: [] });
    if (durum === "aktif") expect(notlar(z)).toContain('karar_ara, mahkeme_duzeyi: ["uyusmazlik"]');
    else expect(notlar(z)).toMatch(/^bağlı kurumlar: /);
  }
});

test("kapalı kurum: istek gitmez, sebep kaynak_aktif_degil", async () => {
  const d = duzen(etkin(ILK_DILIM));
  for (const kurum of LISTE_KURUMLARI.filter((k) => !ILK_DILIM.includes(k))) {
    expect(await ara(d, { kurum, sorgu: "örnek" }), kurum).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(await getir(d, { kurum, karar_id: "2026/1" }), kurum).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
  }
  expect(await d.bitir()).toEqual([]);
});

// --- açıklamalar ---------------------------------------------------------------------------------------------------------------

describe("açıklamalar", () => {
  type Kayit = { description: string; inputSchema: z.ZodType };
  const araclar = (m: Manifestler): Map<string, Kayit> => {
    const tanimlar = new Map<string, Kayit>();
    kurumKarariAraclariniKaydet({ registerTool: (ad: string, t: never) => void tanimlar.set(ad, t) } as never, duzen(m).baglam);
    return tanimlar;
  };

  test("kurum_aciklamasi", () => {
    expect(kurumAciklamasi(etkin(ILK_DILIM))).toBe("Kurum: kvkk (kişisel veri, veri ihlali), reklam (aldatıcı ve haksız reklam), rekabet (kartel, birleşme ve devralma), spk (borsa, halka arz). Tam ad da olur.");
    // Tur 33: adını bilmeyen ajan kurumu konudan bulur.
    for (const soz of ["ayrımcılık", "aldatıcı", "birleşme", "kartel", "avukat disiplin", "yayın cezası", "borsa", "halka arz", "arabuluculuk ücret", "bilirkişi", "üniversite", "savcılık", "bağımsız denetim", "Bilgi Edinme"]) expect(kurumAciklamasi(etkin()), soz).toContain(soz);
    const hepsi = kurumAciklamasi(etkin());
    expect(hepsi.length).toBeLessThanOrEqual(1_200);
    const iller: ListeKurumu[] = ["bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye", "sanliurfavalilik", "mersinvalilik", "giresunvalilik"];
    for (const kurum of LISTE_KURUMLARI.filter((k) => !iller.includes(k))) expect(hepsi).toContain(`${kurum} (${ayari(kurum).tanim})`);
    expect(hepsi).toContain(`), ${iller.join(", ")}. Tam ad da olur.`); // türleri aracın ilk cümlesindedir
    expect(kurumAciklamasi(etkin(LISTE_KURUMLARI.filter((k) => k !== "tbb")))).not.toContain("tbb");
    for (const { inputSchema } of araclar(etkin()).values()) expect((z.toJSONSchema(inputSchema) as { properties: Record<string, { description: string }> }).properties["kurum"]!.description).toBe(hepsi);
  });

  test("kurum_aciklamasi_gruplanir: tanımı aynı olan kurumlar tek ayraçtadır", () => {
    expect(tanimlaGrupla([])).toEqual([]);
    expect(tanimlaGrupla([{ kurum: "a", tanim: "x" }, { kurum: "b", tanim: "y" }, { kurum: "c", tanim: "x" }])).toEqual(["a, c (x)", "b (y)"]);
    // On iki kurum ve yedi yeni ad (adlar sentetiktir). Liste burada yazılıdır: yeni kurum eklenince ölçü değişmesin.
    const onIki = [...ILK_DILIM, "rtuk", "tbb", "hsk", "csgb", "cigm", "higm", "arabuluculuk", "bilirkisilik", "yuksekogretim"] as const;
    const yeni = [
      ...["birincibelediye", "ikincibelediyesi", "ucuncubelediye", "dorduncubelediye"].map((kurum) => ({ kurum, tanim: "belediye yönetmelikleri" })),
      ...["birincivalilik", "ikincivalilik", "ucuncuvalilik"].map((kurum) => ({ kurum, tanim: "valilik genel emirleri" })),
    ];
    const hepsi = [...onIki.map((kurum) => ({ kurum: kurum as string, tanim: ayari(kurum).tanim })), ...yeni];
    expect(hepsi).toHaveLength(19);
    const metin = `Kurum: ${["kvkk", ...tanimlaGrupla(hepsi)].join(", ")}. Tam ad da olur.`;
    expect(metin.length).toBeLessThanOrEqual(1_200);
    expect(metin).toContain("birincibelediye, ikincibelediyesi, ucuncubelediye, dorduncubelediye (belediye yönetmelikleri), birincivalilik, ");
    const m = etkin();
    for (const kurum of ["cigm", "higm"] as const) listeAyari(kurum, m)!.tanim = "genelgeler";
    expect(kurumAciklamasi(m)).toContain("cigm, higm (genelgeler)");
  });

  test("araç açıklaması yönetmeliği ve genel emri yalnız taşıyan kurum etkinse anar", () => {
    const ilkCumle = (m: Manifestler): string => araclar(m).get("kurum_karari_ara")!.description.split("; ")[0]!;
    const m = etkin(["cigm", "higm"]);
    listeAyari("cigm", m)!.sinif = "yonetmelik";
    expect(ilkCumle(m)).toBe("Düstur (Türk hukuku): Kurul kararlarında, bakanlık genelgelerinde, belediye yönetmeliklerinde ve tarifelerde arar");
    listeAyari("higm", m)!.sinif = "genel_emir";
    expect(ilkCumle(m)).toBe("Düstur (Türk hukuku): Kurul kararlarında, bakanlık genelgelerinde, belediye yönetmeliklerinde, valilik genel emirlerinde ve tarifelerde arar");
    expect(araclar(m).get("kurum_karari_getir")!.description).toMatch(/^Düstur \(Türk hukuku\): Bir kurul kararını, bültenini, genelgesini, belediye yönetmeliğini, valilik genel emrini ya da tarifesini getirir\. /);
    expect(araclar(etkin(ILK_DILIM)).get("kurum_karari_getir")!.description).toMatch(/^Düstur \(Türk hukuku\): Bir kurul kararını, bültenini, genelgesini ya da tarifesini getirir\. /);
    for (const { description } of araclar(m).values()) expect([...description].length).toBeLessThanOrEqual(2_048);
    (m.kaynaklar as unknown as Record<string, { durum: string }>)["cigm"]!.durum = "olculecek";
    expect(ilkCumle(m)).toBe("Düstur (Türk hukuku): Kurul kararlarında, bakanlık genelgelerinde, valilik genel emirlerinde ve tarifelerde arar");
    expect(ilkCumle(etkin(ILK_DILIM))).toBe("Düstur (Türk hukuku): Kurul kararlarında, bakanlık genelgelerinde ve tarifelerde arar");
  });

  test.each<[string, Manifestler]>([
    ["bugünkü manifest", gercekManifestler],
    ["hepsi etkin", etkin()],
    ["yalnız ilk dilim", etkin(ILK_DILIM)],
    ["tbb kapalı", etkin(LISTE_KURUMLARI.filter((k) => k !== "tbb"))],
    ["rtuk ve csgb kapalı", etkin(LISTE_KURUMLARI.filter((k) => k !== "rtuk" && k !== "csgb"))],
  ])("aciklama_yalniz_etkin_kurumu_anar: %s", (_ad, m) => {
    const kapali = LISTE_KURUMLARI.filter((k) => (m.kaynaklar as Record<string, { durum: string }>)[k]!.durum !== "aktif");
    for (const [ad, { description }] of araclar(m)) {
      expect([...description].length, ad).toBeLessThanOrEqual(2_048);
      expect(description).not.toMatch(/ {2}|\(\)|undefined/);
      for (const kurum of kapali) expect(description, `${ad}: ${kurum}`).not.toMatch(new RegExp(`(?<!\\p{L})${kurum}(?!\\p{L})`, "u"));
    }
  });

  test("tbb metni kapalıyken açıklama onu da metni verilmeyenler arasında yazar", () => {
    expect(araclar(METINSIZ).get("kurum_karari_getir")!.description).toContain("Metni verilmeyen (rtuk, tbb, csgb, tihek, bedk, mersinvalilik, giresunvalilik, sayistay) ya da okunamayan belgede yalnız künye ve resmî bağlantı döner. ");
  });

  test("hepsi etkinken arama ve metin kuralları kurum adıyla yazar", () => {
    const tanimlar = araclar(etkin());
    expect(tanimlar.get("kurum_karari_ara")!.description).toMatch(/^Düstur \(Türk hukuku\): Kurul kararlarında, bakanlık genelgelerinde, belediye yönetmeliklerinde, valilik genel emirlerinde ve tarifelerde arar; kurumlar kurum alanında yazar\. /);
    expect(tanimlar.get("kurum_karari_ara")!.description).toContain(
      "kvkk dışında sorgu bir belge numarasıysa o belge aranır. rtuk, tbb, tihek, btk ve sayistay'da sorgu sitenin aramasına gider; öbür kurumların sitesi aramasızdır: sözcükler yalnız belge başlıklarında aranır. ",
    );
    expect(tanimlar.get("kurum_karari_getir")!.description).toMatch(/^Düstur \(Türk hukuku\): Bir kurul kararını, bültenini, genelgesini, belediye yönetmeliğini, valilik genel emrini ya da tarifesini getirir\. /);
    expect(tanimlar.get("kurum_karari_getir")!.description).toContain(
      "Öbür kurumlarda metin tam döner, sorgu yazılırsa yalnız ilgili bölümler. Metni verilmeyen (rtuk, csgb, tihek, bedk, mersinvalilik, giresunvalilik, sayistay) ya da okunamayan belgede yalnız künye ve resmî bağlantı döner. ",
    );
    const arama = (...kurumlar: ListeKurumu[]): string => araclar(etkin([...ILK_DILIM, ...kurumlar])).get("kurum_karari_ara")!.description;
    expect(arama("rtuk", "tbb")).toContain(" rtuk ve tbb'de sorgu sitenin aramasına gider. ");
    expect(arama("tihek")).toContain(" tihek'te sorgu sitenin aramasına gider. ");
  });
});

test("Tur 33: konusu boş satırın başlığı kurum adıdır, kurumun tanımı değil", () => {
  for (const kurum of ["rtuk", "tbb"] as const) {
    const ayar = listeAyari(kurum, gercekManifestler)!;
    const k = belgeKunyesi(kurum, ayar, { sayi: "2026/12-3", esas: null, tarih: null, konu: "", metin: "", adres: "https://ornek.invalid/a.pdf" });
    const k2 = k ?? belgeKunyesi(kurum, ayar, { sayi: "2026/12", esas: null, tarih: null, konu: "", metin: "", adres: "https://ornek.invalid/a.pdf" });
    expect((k2 as { baslik: string }).baslik, kurum).toBe(ayar.kurum);
  }
});

// --- bitişik arayan sitede kısa sözle yeniden arama (tur 36) ---------------------------------------------------------------

describe("ara: bitişik arayan sitede (rtuk, tihek) kısa sözle yeniden arama", () => {
  const tihekSatiri = (karar_no: string, daire: string): Kunye => {
    const { kurum: mahkeme, belge_turu } = ayari("tihek");
    const adres = `https://tihek.invalid/${encodeURIComponent(karar_no)}`;
    const kimlik = belgeKimligi("tihek", ayari("tihek"), { sayi: karar_no, adres })!;
    return Sonuc.parse({ tip: "karar", kaynak: "tihek", ...kimlik, tur: belge_turu, mahkeme, daire, esas_no: "", karar_no, karar_tarihi: null, resmi_link: adres }) as Kunye;
  };
  const sifir = liste([]);

  test("tihek: boş dönen çok sözcüklü sorgu en çok iki kısa sözle aranır ve hangi sözle bulunduğu yazar", async () => {
    const d = duzen();
    d.yanit("tihek.ara", ({ metin }) =>
      metin === "engellilik" ? liste([tihekSatiri("2026/1", "Engellilik temelinde ayrımcılık")], { toplam: 226 })
      : metin === "işe alım" ? liste([tihekSatiri("2026/2", "İşe alım sürecinde engellilik ayrımcılığı")], { toplam: 46 })
      : sifir);
    const z = await ara(d, { kurum: "tihek", sorgu: "engellilik işe alım" });
    expect(await d.bitir()).toEqual([["tihek.ara", { metin: "engellilik işe alım" }], ["tihek.ara", { metin: "işe alım" }], ["tihek.ara", { metin: "engellilik" }]]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    // Özetinde öbür sözler de geçen karar önde.
    expect(kimlikler(z)).toEqual(["tihek:2026-2", "tihek:2026-1"]);
    expect(notlar(z)).toContain("tihek: «engellilik işe alım» sonuç vermedi, yerine kısa söz arandı: «işe alım» (46 karar), «engellilik» (226 karar)");
    expect(notlar(z)).toContain("Sonraki sayfa için sorguya yalnız «işe alım» ya da «engellilik» yazın");
    expect(notlar(z)).not.toContain("sitenin aramasında bulunmadı");
    expect(notlar(z)).not.toMatch(/toplam \d+ karar; sonrası/);
    expect(notlar(z)).toContain("tihek: sitenin aramasında arandı");
  });

  test("rtuk: metin ve başlık boşsa kısa sözler yalnız metinde aranır: toplam en çok dört istek", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === "çocuk" ? liste([kararSatiri("rtuk", "2026/45-1", "Çocuk görüntüsü")]) : BOS));
    const z = await ara(d, { kurum: "rtuk", sorgu: "mozaiklenmeden çocuk" });
    expect(await d.bitir()).toEqual([["rtuk.ara", { metin: "mozaiklenmeden çocuk" }], ["rtuk.ara", { baslik: "mozaiklenmeden çocuk" }], ["rtuk.ara", { metin: "mozaiklenmeden" }], ["rtuk.ara", { metin: "çocuk" }]]);
    expect(kimlikler(z)).toEqual(["rtuk:2026-45-1"]);
    expect(z.uyari).toEqual(["sorgu_dar_olabilir"]);
    expect(notlar(z)).toContain("«mozaiklenmeden» (sonuç yok), «çocuk» (1 karar)");
    expect(notlar(z)).not.toContain("bulunmadı");
  });

  test("kısa sözler de boşsa yanıt ilk aramanınkidir, ne denendiği yazar; tek sözcükte ve 2. sayfada ek istek yoktur", async () => {
    const d = duzen();
    d.yanit("tihek.ara", sifir);
    const z = await ara(d, { kurum: "tihek", sorgu: "engellilik işe alım" });
    expect(await d.bitir()).toHaveLength(3);
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("sitenin aramasında bulunmadı");
    expect(notlar(z)).toContain("kısa sözle de bulunmadı: ");
    await ara(d, { kurum: "tihek", sorgu: "engellilik" });
    expect(await d.bitir()).toHaveLength(1);
    const ikinci = await ara(d, { kurum: "tihek", sorgu: "engellilik işe alım", sayfa: 2 });
    expect(await d.bitir()).toHaveLength(1);
    expect(notlar(ikinci)).toContain("kısa sözle arama yalnız 1. sayfada");
    expect(notlar(ikinci)).toContain("«işe alım» ya da «engellilik»");
  });

  test("kısa sözle arama kaynakta hata alırsa «bulunmadı» yanıtı durur ve söz aranamadı diye yazar", async () => {
    const d = duzen();
    d.yanit("tihek.ara", ({ metin }) => (metin === "engellilik işe alım" ? sifir : hata("http_503")));
    const z = await ara(d, { kurum: "tihek", sorgu: "engellilik işe alım" });
    expect(await d.bitir()).toHaveLength(2);
    expect(z.durum).toBe("sonuc_yok");
    expect(notlar(z)).toContain("«işe alım» (aranamadı: http_503)");
  });
});

describe("ara: rtuk'ün sayfasız aramasında kısa söz", () => {
  test("kesik sonuçta sonraki sayfa önerilmez", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === "çocuk" ? liste([kararSatiri("rtuk", "2026/45-1", "Çocuk görüntüsü")], { uyarilar: [TAVAN] }) : BOS));
    const z = await ara(d, { kurum: "rtuk", sorgu: "mozaiklenmeden çocuk" });
    expect(notlar(z)).toContain("rtuk: her sözün yalnız ilk 30 sonucu verilir");
    expect(notlar(z)).not.toContain("Sonraki sayfa");
  });
});

describe("kısa söz yolunda genel sözcük tek başına aranmaz (tur 36, inceleme I1)", () => {
  test.each([
    ["görme engelli işe", ["görme engelli", "engelli"]],
    ["insan onuru ihlali", ["insan onuru", "onuru"]],
    ["ayrımcılık yasağı", []], // ikisi de kurumun her kararında geçer
    ["çocuk istismarı haberi", ["çocuk istismarı", "istismarı"]],
    ["ayrımcılık nedeniyle başvuru", []],
    ["engelli işe alınmama ayrımcılık", ["işe alınmama", "engelli"]], // canlı: «ayrımcılık» 830 karar getirdi
    ["engelli olduğu için işe alınmama", ["işe alınmama", "engelli"]],
    ["kadın olduğu gerekçesiyle işe alınmama", ["işe alınmama", "kadın"]],
    ["kötü muamele yasağı", ["kötü muamele"]],
    ["cezaevinde kötü muamele", ["kötü muamele", "cezaevinde"]],
    ["eşit muamele ilkesinin ihlali", ["eşit muamele"]],
    ["engelli öğrenciye eğitim vermeme", ["eğitim vermeme", "engelli"]],
    ["hamilelik nedeniyle işten çıkarma", ["işten çıkarma", "hamilelik"]],
    ["1 ay içinde cevap verilmedi", ["cevap verilmedi", "cevap"]],
    ["eşitlik ihlali muamele", []],
    ["başvuru süresi düzeltme", []],
    ["insan hakları ayrımcılık", []],
    ["cezaevi koşulları", ["cezaevi"]],
    ["yayın ihlali", []],
    ["ceza kararı", []],
  ])("%s", async (sorgu, beklenen) => {
    const d = duzen();
    d.yanit("tihek.ara", liste([]));
    const z = await ara(d, { kurum: "tihek", sorgu });
    expect((await d.bitir()).slice(1).map(([, g]) => g["metin"])).toEqual(beklenen);
    expect(notlar(z)).toContain("sitenin aramasında bulunmadı");
  });
});

describe("kısa söz notunda toplam (inceleme M1)", () => {
  test("tarih süzgeci sonuçları eleyince toplamdan söz edilmez", async () => {
    const d = duzen();
    d.yanit("rtuk.ara", ({ metin }) => (metin === "çocuk" ? liste([kararSatiri("rtuk", "2026/45-1", "Çocuk görüntüsü")]) : BOS));
    const z = await ara(d, { kurum: "rtuk", sorgu: "mozaiklenmeden çocuk", tarih_baslangic: "2027-01-01" });
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("yerine kısa söz arandı");
    expect(notlar(z)).not.toContain("toplam ");
  });
});

describe("tbb: gizlenmiş konuda sözün görünmemesi kuşku değildir (canlı, 29 Aralık)", () => {
  const gizli = () => liste([kararSatiri("tbb", "2026/907", "Avukatın […] yükümlülüğü"), kararSatiri("tbb", "2026/40", "Uzun konunun başı…")], { uyarilar: [TAVAN] });

  test("gizlenmiş ya da kesik satırlar kuşku doğurmaz", async () => {
    const d = duzen();
    d.yanit("tbb.ara", gizli());
    const z = await ara(d, { kurum: "tbb", sorgu: "özen" });
    expect(z.uyari).toEqual([TAVAN]);
    expect(notlar(z)).not.toContain("yok_sayilan_filtre");
  });

  test("sorgusuz listenin aynısı dönerse kuşku yine söylenir", async () => {
    const d = duzen();
    d.yanit("tbb.ara", gizli());
    await ara(d, { kurum: "tbb" });
    await d.bitir();
    expect(notlar(await ara(d, { kurum: "tbb", sorgu: "özen" }))).toContain("bunlar aramasız listenin kararları");
  });
});

describe("tbb de bitişik arar (canlı, 29 Aralık): kısa söz yolu", () => {
  const bulunan = liste([kararSatiri("tbb", "2026/907", "Dosyayı takip etmeme")]);

  test.each([
    ["dosyayı takip etmeme", ["takip etmeme", "takip"]],
    ["avukatın dosyayı takip etmemesi", ["takip etmemesi", "takip"]],
    ["davayı süresinde takip etmeme", ["takip etmeme", "takip"]],
    ["icra dosyasını uzun süre takip etmeme", ["takip etmeme", "takip"]],
    ["dava açma süresini kaçırma takip etmeme", ["takip etmeme", "kaçırma"]],
    ["iş sahibine bilgi vermeme", ["bilgi vermeme", "sahibine"]],
    ["avukat ücret almadan dava açmama", ["dava açmama", "ücret"]],
    ["-reklam özen yükümlülüğü", ["özen yükümlülüğü", "özen"]],
    ["reklam hariç özen yükümlülüğü", ["özen yükümlülüğü", "özen"]],
    ["2026/907 karar sayılı kınama", ["kınama"]],
    ["12.03.2025 tarihli disiplin kurulu kararı", []],
    ["avukat reklam yasağı ihlali", ["reklam yasağı", "reklam"]],
    ["hapis hakkı kötüye kullanma", ["hapis hakkı", "hapis"]],
    ["Av. Ahmet Yılmaz kınama", ["kınama"]],
    ["takipsiz bırakma", ["takipsiz"]],
    ["avukat disiplin cezası", []],
    ["müvekkil şikayet dosyası", []],
    ["özen yükümlülüğü ihlali", ["özen yükümlülüğü", "özen"]],
  ])("%s", async (sorgu, beklenen) => {
    const d = duzen();
    d.yanit("tbb.ara", BOS);
    const z = await ara(d, { kurum: "tbb", sorgu });
    expect((await d.bitir()).slice(1).map(([, g]) => g["metin"])).toEqual(beklenen);
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi"); // boş kalan sorgunun bugünkü kuşkusu durur
  });

  test("kısa sözle bulununca boş ilk yanıtın kuşkusu düşer", async () => {
    const d = duzen();
    d.yanit("tbb.ara", ({ metin }) => (metin === "takip etmeme" ? bulunan : BOS));
    const z = await ara(d, { kurum: "tbb", sorgu: "dosyayı takip etmeme" });
    expect((await d.bitir()).map(([, g]) => g["metin"])).toEqual(["dosyayı takip etmeme", "takip etmeme"]); // «takip» onun içindedir
    expect(kimlikler(z)).toEqual(["tbb:2026-907"]);
    expect(z.uyari).toEqual(["sorgu_dar_olabilir"]);
    expect(notlar(z)).toContain("yerine kısa söz arandı: «takip etmeme» (1 karar)");
  });
});

describe("iki yuva: yan yana ikili ve ayırt eden tek söz (rtuk)", () => {
  test.each([
    ["seçim yayın yasağı", ["seçim yayın", "seçim"]],
    ["televizyon kanalı program durdurma", ["program durdurma", "durdurma"]],
    ["3 kez program durdurma", ["program durdurma", "durdurma"]],
  ])("%s", async (sorgu, beklenen) => {
    const d = duzen();
    d.yanit("rtuk.ara", BOS);
    await ara(d, { kurum: "rtuk", sorgu });
    expect((await d.bitir()).flatMap(([, g]) => (g["metin"] === undefined || g["metin"] === sorgu ? [] : [g["metin"]]))).toEqual(beklenen);
  });
});

describe("ara: Sayıştay de bitişik arar", () => {
  const sifir = liste([]);
  const sozler = async (d: Duzen): Promise<unknown[]> => (await d.bitir()).slice(1).map(([, g]) => g["metin"]);

  test("boş dönen çok sözcüklü sorgu iki yuvayla aranır", async () => {
    const d = duzen();
    d.yanit("sayistay.ara", sifir);
    await ara(d, { kurum: "sayistay", sorgu: "belediye harcırah fazla ödeme" });
    expect(await sozler(d)).toEqual(["belediye harcırah", "harcırah"]);
  });

  test("ilam numarası ve yalnız genel sözler yedek aranmaz", async () => {
    for (const sorgu of ["İlam No: 409", "kamu zararı sorumlu memur", "belediye fazla ödeme"]) {
      const d = duzen();
      d.yanit("sayistay.ara", sifir);
      await ara(d, { kurum: "sayistay", sorgu });
      expect(await sozler(d), sorgu).toEqual([]);
    }
  });

  test("ek istek yavaş siteye yetecek süre kaldıysa atılır", async () => {
    for (const [gecen, beklenen] of [[30_000, ["belediye harcırah", "harcırah"]], [40_000, []]] as const) {
      const d = duzen();
      d.yanit("sayistay.ara", ({ metin }) => (metin === "belediye harcırah fazla ödeme" && (d.saat.now += gecen), sifir));
      await ara(d, { kurum: "sayistay", sorgu: "belediye harcırah fazla ödeme" });
      expect(await sozler(d), String(gecen)).toEqual(beklenen);
    }
  });
});

describe("ara: kısa söz birleştirmesinde ikilinin kararları önde", () => {
  const sozler = async (d: Duzen): Promise<unknown[]> => (await d.bitir()).slice(1).map(([, g]) => g["metin"]);
  const kart = (no: string, yil: number) => kararSatiri("sayistay", no, "İlam", { karar_tarihi: `${yil}-03-01` });

  test("işçilere ikramiye ödenmesi: eylem adı aranmaz; ikilinin içinde kalan söz de ayrıca aranmaz", async () => {
    const d = duzen();
    d.yanit("sayistay.ara", ({ metin }) => (metin === "işçilere ikramiye" ? liste([kart("1", 2015)]) : liste([])));
    const z = await ara(d, { kurum: "sayistay", sorgu: "işçilere ikramiye ödenmesi" });
    expect(await sozler(d)).toEqual(["işçilere ikramiye"]);
    expect(kimlikler(z)).toEqual(["sayistay:1"]);
    expect(notlar(z)).not.toContain("geniş söz");
  });

  test("iki söz de sonuç verirse ikilinin eski kararı yeni geniş sonuçlardan önde gelir, iki grup da sitenin sırasında", async () => {
    const d = duzen();
    const satir = (no: string, yil: number) => kararSatiri("tbb", no, "Örnek konu", { karar_tarihi: `${yil}-03-01` });
    const genis = [satir("2015/1", 2015), satir("2024/2", 2024), satir("2026/3", 2026)];
    d.yanit("tbb.ara", ({ metin }) => (metin === "bilgi vermeme" ? liste([satir("2015/1", 2015)]) : metin === "sahibine" ? liste([genis[1]!, genis[2]!, genis[0]!], { toplam: 18_000, uyarilar: [TAVAN] }) : liste([])));
    const z = await ara(d, { kurum: "tbb", sorgu: "iş sahibine bilgi vermeme" });
    expect(await sozler(d)).toEqual(["bilgi vermeme", "sahibine"]);
    expect(kimlikler(z)).toEqual(["tbb:2015-1", "tbb:2024-2", "tbb:2026-3"]);
    expect(notlar(z)).toContain("önce «bilgi vermeme» sözünün kararları, ardından «sahibine» sözününkiler listelenir (geniş söz: konuyla ilgisi daha zayıf olabilir)");
  });

  test.each([
    ["belediye ödemesinin reddedilmesi", ["ödemesinin reddedilmesi"]],
    ["ikramiye ödenmesi", ["ikramiye"]],
    ["gizli kamera yayınlamak", ["gizli kamera", "kamera"]],
    ["ihale süresinin aşılmasına", ["ihale süresinin", "ihale"]],
  ])("edilgen ve mastar eylem adı tek söz olmaz: %s", async (sorgu, beklenen) => {
    const d = duzen();
    d.yanit("sayistay.ara", liste([]));
    await ara(d, { kurum: "sayistay", sorgu });
    expect(await sozler(d)).toEqual(beklenen);
    const pay = cozulen(aramaCoz("kurum_karari_ara", { kurum: "sayistay", sorgu }, etkin())).ihtiyac.toplam;
    expect(pay).toBe(1 + beklenen.length);
  });
});
