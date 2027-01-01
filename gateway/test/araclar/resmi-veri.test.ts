// `resmi_veri` aracı (`src/araclar/resmi-veri.ts`, Tur 18). Düz Node; bekçi, saat ve KV sahtedir, ögeler ve metinler uydurmadır. Kayıtlı üç kaynağın manifesti gerçektir (yalnız `durum` burada yazılır); öbür türler için
// sentetik kayıtlar eklenir. Son bölüm gerçek uyarlayıcıyla uçtan ucadır.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { araclariKaydet } from "../../src/araclar";
import type { AracBaglami } from "../../src/araclar/baglam";
import { kurumKarariAra, kurumKarariGetir } from "../../src/araclar/kurum-karari";
import { resmiVeri } from "../../src/araclar/resmi-veri";
import { topluSorguZarfi } from "../../src/araclar/toplu-sorgu";
import type { BekciDurumu, CagriIstegi, Saat } from "../../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../src/kaynak/cagir";
import { listeAyari } from "../../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../../src/manifestler";
import { sha256Hex } from "../../src/ozet";
import { GENEL_VERI_NOTU, sabitNotlar, veriAyari, veriKaynaklari } from "../../src/resmi-veri/kaynaklar";
import { ResmiVeri, VERI_TURLERI, type CagriSonucu, type Sebep, type VeriTuru } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { bayt, html, sahteAg } from "../kaynak/yardimci";
import { docxYap } from "../yardimci/docx-yap";

const VERI = ["ab_baskanligi", "disisleri_arsiv", "cte_istatistik"] as const;
/** Listesi olmayan, sorgu isteyen sentetik kaynak. */
const SICIL = "ornek_sicil";
type Kayit = { durum: string; veri: { tur: VeriTuru; atif: string | null }; genel_adaptor: Record<string, unknown> | null };
const kayitlari = (m: Manifestler) => m.kaynaklar as unknown as Record<string, Kayit>;

/** Verilen kaynaklar etkin, öbür bütün veri kaynakları `olculecek`; `ornek_vakif` kapalı kaynaktır. */
function etkin(kaynaklar: readonly string[] = [...VERI, SICIL]): Manifestler {
  const m = structuredClone(gercekManifestler) as Manifestler;
  const k = kayitlari(m);
  k[SICIL] = {
    ...structuredClone(k["cte_istatistik"]!),
    veri: { tur: "sicil_kaydi", tanim: "örnek sicil", kimlik: "^ornek_sicil:[0-9]{1,4}$", ornek: "ornek_sicil:24", sorgu: "zorunlu", atif: "Örnek Sicil, CC BY 4.0" },
    genel_adaptor: null,
  } as unknown as Kayit;
  for (const ad of Object.keys(k).filter((ad) => k[ad]!.veri != null)) k[ad]!.durum = kaynaklar.includes(ad) ? "aktif" : "olculecek";
  (m.kapali as unknown[]).push({ kimlik: "ornek_vakif", ad: "Örnek Vakıf Kaydı", sebep: "kaynak_aktif_degil", gerekce: "satırları okunamadı", resmi_sayfa: "https://vakif.example.com/sorgu" });
  return m;
}
const turuyle = (tur: VeriTuru, kaynak: string = "disisleri_arsiv"): Manifestler => {
  const m = etkin();
  kayitlari(m)[kaynak]!.veri.tur = tur;
  return m;
};

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 25, 6, 5, 9); // 25.12.2026 09:05 İstanbul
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

type Govde = Record<string, unknown>;
type Yanit = CagriSonucu | ((govde: Govde) => CagriSonucu | Promise<CagriSonucu>);

function duzen(manifestler: Manifestler = etkin(), cagir?: (i: CagriIstegi) => Promise<CagriSonucu>) {
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const yanitlar = new Map<string, Yanit>();
  const istekler: [string, Govde][] = [];
  const durum: { deger: BekciDurumu } = { deger: { devre: "kapali", son_kanarya: {} } };
  let arkaPlan: Promise<unknown>[] = [];
  const baglam = {
    env: { KUNYE_KV: kv, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> => {
        istekler.push([`${i.kaynak}.${i.islem}`, i.govde as Govde]);
        if (cagir !== undefined) return cagir(i);
        const y = yanitlar.get(`${i.kaynak}.${i.islem}`);
        if (y === undefined) throw new Error("beklenmeyen istek");
        return typeof y === "function" ? y(i.govde as Govde) : y;
      },
      durum: async (): Promise<BekciDurumu> => durum.deger,
    }),
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  return {
    baglam,
    saat,
    kv,
    durum,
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

const NO = (i: number): string => String(1771000000 + i);
/** Dışişleri listesinin satırı; `ek` alanları değiştirir. */
const oge = (i: number, baslik: string, ek: Partial<ResmiVeri> = {}): ResmiVeri =>
  ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: "disisleri_arsiv",
    kimlik: `disisleri_arsiv:${NO(i)}`,
    kurum: "Örnek Arşiv",
    veri_turu: "uluslararasi_belge",
    tarih: "1925-03-05",
    baslik,
    metin_durumu: "acilabilir",
    resmi_link: `https://dagm.mfa.gov.tr/storage/content/file-groups/kurucu-antlasmalar-${NO(i)}.pdf`,
    bilgi: {},
    ...ek,
  });
const DOSTLUK = oge(1, "Örnekistan ile Dostluk Antlaşması");
const SINIR = oge(2, "Denemeland Sınır Protokolü", { tarih: null });
const UZUN_LISTE = [DOSTLUK, SINIR, ...Array.from({ length: 43 }, (_, i) => oge(i + 3, `Örnek Antlaşma ${i + 3}`))];
const KAYMA = "ayristirma_kaymasi_olasi";

const liste = (ogeler: ResmiVeri[], ek: { uyarilar?: string[]; okunamayan_satir?: number } = {}): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [], ...ek } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const belge = async (metin: string, uyarilar: string[] = []): Promise<CagriSonucu> => ({ tamam: true, veri: { kunye: null, mime: "application/pdf", metin, ham_sha256: await sha256Hex(`ham ${metin}`), ham_b64: null, uyarilar } });

const zarfOku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const sor = async (d: Duzen, girdi: Govde): Promise<Zarf> => zarfOku(await resmiVeri({ kaynak: "disisleri_arsiv", ...girdi }, d.baglam));
const girdiHatasi = async (d: Duzen, girdi: Govde): Promise<string> => {
  const r = await resmiVeri({ kaynak: "disisleri_arsiv", ...girdi }, d.baglam);
  expect(r.isError, JSON.stringify(r)).toBe(true);
  expect(await d.bitir(), "istek atılmamalı").toEqual([]);
  return (r.content[0] as { text: string }).text;
};
const kimlikler = (z: Zarf): string[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : "?"));
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const TUR_NOTLARI: Record<VeriTuru, string> = {
  istatistik: "Hukuki dayanak değildir; istatistik verisidir.",
  acik_veri: "Hukuki dayanak değildir; açık veri kümesidir.",
  meclis_karari: "Hukuki dayanak değildir; meclis kararı verisidir. Yürürlükteki hâlini belediyeden doğrulayın.",
  uluslararasi_belge: "Hukuki dayanak değildir, bilgi için kopyadır; usulünce yürürlüğe konmuş antlaşmanın kendisi bağlayıcıdır (Anayasa m. 90). Onayını Resmî Gazete'den doğrulayın.",
  sicil_kaydi: "Hukuki dayanak değildir; sicil kaydı verisidir. Güncel kaydı kurumdan doğrulayın.",
  yayin: "Hukuki dayanak değildir; kütüphane yayınıdır.",
};

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => {
  expect(console.error).not.toHaveBeenCalled(); // beklenmeyen istisna `arac_hatasi` yazar
  vi.restoreAllMocks();
});

// --- notlar ------------------------------------------------------------------------------------------------------------------

describe("sabit_not_her_yanitta", () => {
  test.each(VERI_TURLERI)("%s: liste, boş sonuç, belge, bulunamayan kimlik, erişilemeyen kaynak", async (tur) => {
    const d = duzen(turuyle(tur));
    const varan = { kimlik: DOSTLUK.kimlik };
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    d.yanit("disisleri_arsiv.getir", await belge("Madde 1 Örnek hüküm."));
    const yanitlar: [string, Zarf][] = [
      ["sonuc_var", await sor(d, {})],
      ["sonuc_yok", await sor(d, { sorgu: "bulunmayan söz" })],
      ["sonuc_var", await sor(d, varan)],
      ["sonuc_var", await sor(d, { ...varan, sorgu: "hüküm" })],
      ["kaynak_erisilemedi", await sor(d, { kimlik: `disisleri_arsiv:${NO(999)}` })],
    ];
    d.kv.depo.clear();
    d.yanit("disisleri_arsiv.ara", hata("http_500"));
    yanitlar.push(["kaynak_erisilemedi", await sor(d, {})], ["kaynak_erisilemedi", await sor(d, varan)]);
    for (const [durum, z] of yanitlar) {
      expect(z.durum).toBe(durum);
      expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("Hukuki dayanak değildir"))).toEqual([TUR_NOTLARI[tur]]);
    }
  });

  test("etkin olmayan, tanınmayan ve kapalı kaynakta da yazar", async () => {
    const d = duzen(etkin(["cte_istatistik"]));
    expect(notlar(await sor(d, {}))).toContain(TUR_NOTLARI.uluslararasi_belge);
    for (const kaynak of ["ornek_vakif", "kvkk"]) expect(notlar(await sor(d, { kaynak })), kaynak).toContain(GENEL_VERI_NOTU);
    expect(GENEL_VERI_NOTU).toMatch(/^Hukuki dayanak değildir;/);
    expect(await d.bitir()).toEqual([]);
  });

  test("kaynagin_kendi_notu: antlaşma notu yalnız antlaşma ya da taraf tablosu veren kaynaktadır", async () => {
    const notu = (kaynak: string): string => sabitNotlar(kaynak, veriAyari(kaynak, gercekManifestler)!, [])[0]!;
    const uluslararasi = Object.keys(kayitlari(gercekManifestler)).filter((ad) => kayitlari(gercekManifestler)[ad]!.veri?.tur === "uluslararasi_belge");
    // Yeni kaynak buraya bilerek yazılır: taşıdığı antlaşma değilse kendi notu gerekir.
    expect(uluslararasi.filter((ad) => notu(ad) === TUR_NOTLARI.uluslararasi_belge).sort()).toEqual(["disisleri_arsiv", "hcch", "untc"]);
    const KENDI: Record<string, RegExp[]> = {
      cellar: [/Türkiye AB üyesi değildir/, /AB mevzuatı ve ABAD kararı Türkiye'de kendiliğinden bağlayıcı değildir/, /taraf olduğu antlaşmayı Resmî Gazete'den doğrulayın/, /ortaklık kararının yürürlüğünü ayrıca araştırın/, /EUR-Lex/],
      clout: [/yabancı mahkeme ve hakem kararlarının listesidir/, /Türkiye'de bağlayıcı değildir/, /Viyana Satım Sözleşmesi'nin \(CISG\) metni ayrıdır/, /Resmî Gazete'den doğrulayın/],
      ab_baskanligi: [/antlaşmanın kendisi bağlayıcıdır \(Anayasa m\. 90\)/, /Ortaklık Konseyi kararının yürürlüğünü ayrıca araştırın/, /ilerleme raporu bağlayıcı değildir/, /Resmî Gazete'den doğrulayın/],
    };
    expect(uluslararasi.filter((ad) => notu(ad) !== TUR_NOTLARI.uluslararasi_belge).sort()).toEqual(Object.keys(KENDI).sort());
    for (const [kaynak, sozler] of Object.entries(KENDI)) {
      for (const soz of sozler) expect(notu(kaynak), kaynak).toMatch(soz);
      expect(notu(kaynak), kaynak).toMatch(/^Hukuki dayanak değildir/);
      expect([...notu(kaynak)].length, kaynak).toBeLessThanOrEqual(260);
    }
    for (const kaynak of ["cellar", "clout"]) expect(notu(kaynak), kaynak).not.toMatch(/Anayasa m\. 90|bağlayıcıdır|[Oo]nayını/);
    // Aracın yanıtında da tek not odur (istek atılmayan yanıtla).
    const d = duzen(etkin([]));
    for (const kaynak of Object.keys(KENDI)) expect((await sor(d, { kaynak })).sorgu_yorumu.notlar.filter((n) => n.startsWith("Hukuki dayanak değildir")), kaynak).toEqual([notu(kaynak)]);
    expect(await d.bitir()).toEqual([]);
  });

  test("manifestin sabit notu listede ve metinde yazar; yoksa hiçbir şey yazmaz", async () => {
    const not = "Örnek listenin notu.";
    for (const [sabit, kez] of [[not, 1], [null, 0]] as const) {
      const m = etkin();
      kayitlari(m)["disisleri_arsiv"]!.genel_adaptor!["sabit_not"] = sabit;
      const d = duzen(m);
      d.yanit("disisleri_arsiv.ara", liste([DOSTLUK]));
      d.yanit("disisleri_arsiv.getir", await belge("Örnek metin."));
      for (const g of [{}, { kimlik: DOSTLUK.kimlik }]) {
        const z = await sor(d, g);
        expect(z.sorgu_yorumu.notlar.filter((n) => n === not), JSON.stringify(g)).toHaveLength(kez);
        expect(z.belgeler).toHaveLength("kimlik" in g ? 1 : 0);
      }
    }
  });

  test("kaynağın istediği atıf her yanıtta yazar", async () => {
    const d = duzen();
    d.yanit(`${SICIL}.ara`, liste([]));
    expect(notlar(await sor(d, { kaynak: SICIL, sorgu: "örnek" }))).toContain("Atıf: Örnek Sicil, CC BY 4.0");
    d.yanit(`${SICIL}.ara`, hata("http_500"));
    expect(notlar(await sor(d, { kaynak: SICIL, sorgu: "örnek" }))).toContain("Atıf: Örnek Sicil, CC BY 4.0");
  });
});

test("manifestin sabit notu listede, belgede, bulunamayan kimlikte ve hatada yazar", async () => {
  const m = etkin();
  kayitlari(m)["disisleri_arsiv"]!.genel_adaptor!["sabit_not"] = "disisleri_arsiv: örnek sabit not";
  const d = duzen(m);
  d.yanit("disisleri_arsiv.ara", liste([DOSTLUK]));
  d.yanit("disisleri_arsiv.getir", await belge("Metin."));
  const yanitlar = [await sor(d, {}), await sor(d, { kimlik: DOSTLUK.kimlik }), await sor(d, { kimlik: SINIR.kimlik })];
  d.kv.depo.clear();
  d.yanit("disisleri_arsiv.ara", hata("http_500"));
  yanitlar.push(await sor(d, {}));
  for (const z of yanitlar) expect(z.sorgu_yorumu.notlar.filter((n) => n === "disisleri_arsiv: örnek sabit not")).toHaveLength(1);
});

test("tarihsiz_oge_soylenir: yalnız gösterilen ögeler sayılır", async () => {
  const d = duzen();
  d.yanit("disisleri_arsiv.ara", liste([DOSTLUK, SINIR, oge(3, "Örnek Sınır Tutanağı", { tarih: null })]));
  d.yanit("disisleri_arsiv.getir", await belge("Metin."));
  expect(notlar(await sor(d, {}))).toContain("2 ögenin tarihi kaynağın listesinde yazmıyor; belgeye bakın");
  expect(notlar(await sor(d, { kimlik: SINIR.kimlik }))).toContain("1 ögenin tarihi kaynağın listesinde yazmıyor; belgeye bakın");
  expect(notlar(await sor(d, { sorgu: "dostluk" }))).not.toContain("ögenin tarihi");
  expect((await sor(d, {})).sonuclar[1]).toMatchObject({ tarih: null });
});

// --- hangi kaynak ------------------------------------------------------------------------------------------------------------

describe("okunamayan kaynak", () => {
  test("olculecek_kaynak_istek_atmaz: etkin kaynaklar sayılır", async () => {
    const d = duzen(etkin(["cte_istatistik", "ab_baskanligi"]));
    for (const girdi of [{}, { sorgu: "dostluk" }, { kimlik: DOSTLUK.kimlik }]) {
      const z = await sor(d, girdi);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", sonuclar: [], belgeler: [], kapsam_notu: null, agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain("etkin kaynaklar: ab_baskanligi, cte_istatistik");
    }
    expect(await d.bitir()).toEqual([]);
  });

  test("açılmamış kaynağın resmî sayfası yazar; listesi olmayanda yazmaz", async () => {
    const d = duzen(etkin(["cte_istatistik"]));
    expect(notlar(await sor(d, {}))).toContain("resmî sayfa: https://dagm.mfa.gov.tr/kurucu-antlasmalar");
    expect(notlar(await sor(d, { kaynak: SICIL, sorgu: "örnek" }))).not.toContain("resmî sayfa");
    expect(await d.bitir()).toEqual([]);
  });

  test("kapali_kaynak_resmi_sayfayi_verir", async () => {
    const d = duzen();
    const z = await sor(d, { kaynak: "ornek_vakif", sorgu: "örnek vakfı" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: "kaynak_kapali", kaynak: "ornek_vakif" });
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["kaynak_adi: Örnek Vakıf Kaydı", "gerekce: satırları okunamadı", "resmi_sayfa: https://vakif.example.com/sorgu"]));
    expect(await d.bitir()).toEqual([]);
  });

  test("taninmayan_kaynak_girdi_hatasidir: etkin kaynaklar sayılır; bağlı kurum ve öbür kaynaklar zarfla yanıtlanır", async () => {
    const d = duzen(etkin(["disisleri_arsiv"]));
    for (const kaynak of ["lozan", "toString", "__proto__"]) {
      const r = await resmiVeri({ kaynak }, d.baglam);
      expect([r.isError, (r.content[0] as { text: string }).text], kaynak).toEqual([true, expect.stringContaining("kaynak: tanınmayan ad; yazılabilecekler: disisleri_arsiv; ")]);
    }
    for (const kaynak of ["kvkk", "bedesten", "reklam"]) {
      const z = await sor(d, { kaynak });
      expect(z, kaynak).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kapsam_notu: null });
      expect(notlar(z), kaynak).toContain("etkin kaynaklar: disisleri_arsiv; kaynak alanına birini aynen yazın");
      expect(notlar(z), kaynak).toContain("kurum_karari_ara");
    }
    expect(await d.bitir()).toEqual([]);
  });

  test("kurum_diye_sorulan_veri_kaynagi: iki kurum aracı da resmi_veri'ye gönderir; etkin olmayanda bağlı kurumlar sayılır", async () => {
    const d = duzen(etkin(["hcch", "tbmm", "ankara_meclis"]));
    const yanitlari = async (kurum: string): Promise<Zarf[]> => [zarfOku(await kurumKarariAra({ kurum, sorgu: "çocuk" }, d.baglam)), zarfOku(await kurumKarariGetir({ kurum, karar_id: "24" }, d.baglam))];
    for (const kurum of ["hcch", "tbmm", "ankara_meclis"]) {
      for (const z of await yanitlari(kurum)) {
        expect(z, kurum).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", sonuclar: [], belgeler: [] });
        expect(z.sorgu_yorumu.notlar, kurum).toEqual([`${kurum}: kurum değil, resmî veri kaynağıdır; resmi_veri aracıyla isteyin, kaynak: "${kurum}"`]);
      }
    }
    for (const kurum of ["cellar"]) for (const z of await yanitlari(kurum)) expect(notlar(z), kurum).toMatch(/^bağlı kurumlar: (?!.*resmi_veri)/);
    expect(await d.bitir()).toEqual([]);
  });

  test("kurum_karari_bu_kaynaklari_tanimaz; toplu_sorgu resmi_veri taşımaz", async () => {
    const d = duzen();
    for (const kurum of VERI) expect(zarfOku(await kurumKarariAra({ kurum }, d.baglam)), kurum).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
    await expect(topluSorguZarfi(d.baglam, { sorgular: [{ ad: "a", arac: "resmi_veri", girdi: { kaynak: "disisleri_arsiv" } }] })).rejects.toThrow();
    expect(await d.bitir()).toEqual([]);
  });
});

describe("girdi hatasında istek atılmaz", () => {
  test("kimlik_baska_kaynagin: ileti örnek kimliği yazar", async () => {
    for (const kimlik of ["ab_baskanligi:1980-1-80-okk-tr", "disisleri_arsiv:abc", "disisleri_arsiv:17710000011", `disisleri_arsiv:${NO(1)}\n`.repeat(2), "24"]) expect(await girdiHatasi(duzen(), { kimlik }), kimlik).toContain("örn. disisleri_arsiv:1771972403");
  });

  test("öneksiz kimlik de olur", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste([DOSTLUK]));
    d.yanit("disisleri_arsiv.getir", await belge("Metin."));
    expect((await sor(d, { kimlik: ` ${NO(1)} ` })).belgeler).toHaveLength(1);
    expect((await d.bitir())[1]).toEqual(["disisleri_arsiv.getir", { kimlik: DOSTLUK.kimlik, adres: DOSTLUK.resmi_link }]);
  });

  test("sorgu_zorunlu_kaynakta_bos_sorgu", async () => {
    for (const girdi of [{}, { sorgu: "  " }, { sayfa: 2 }]) expect(await girdiHatasi(duzen(), { kaynak: SICIL, ...girdi })).toContain("sorgu: ornek_sicil için zorunlu");
  });

  test("sayfa_ve_kimlik_birlikte_verilmez", async () => {
    expect(await girdiHatasi(duzen(), { kimlik: DOSTLUK.kimlik, sayfa: 2 })).toContain("sayfa: kimlik ile birlikte verilmez");
  });

  test.each<[string, Govde, string]>([
    ["kimliksiz imleç", { devam_imleci: "abc" }, "devam_imleci"],
    ["yalnız noktalama", { sorgu: "?!" }, "sorgu: aranacak söz yok"],
    ["boş sorgu", { sorgu: "" }, "sorgu"],
    ["uzun sorgu", { sorgu: "a".repeat(251) }, "sorgu"],
    ["sayfa 0", { sayfa: 0 }, "sayfa"],
    ["sayfa 2.001", { sayfa: 2001 }, "sayfa"],
    ["az token", { kimlik: DOSTLUK.kimlik, max_tokens: 199 }, "max_tokens"],
    ["çok token", { kimlik: DOSTLUK.kimlik, max_tokens: 20_001 }, "max_tokens"],
    ["bilinmeyen alan", { tarih_baslangic: "2026-01-01" }, "bilinmeyen alan: tarih_baslangic"],
    ["kaynak yok", { kaynak: " " }, "kaynak"],
  ])("%s", async (_ad, girdi, ileti) => expect(await girdiHatasi(duzen(), girdi)).toContain(ileti));
});

// --- liste -------------------------------------------------------------------------------------------------------------------

describe("liste", () => {
  test("20'şer verilir, sayfa kaynağa gitmez; sonrası söylenir, son sayfanın ötesi yokluk değildir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    const sayfalar = [await sor(d, {}), await sor(d, { sayfa: 2 }), await sor(d, { sayfa: 3 })];
    expect(sayfalar.map((z) => [z.sonuclar.length, z.toplam])).toEqual([[20, 45], [20, 45], [5, 45]]);
    expect(sayfalar.flatMap(kimlikler)).toEqual(UZUN_LISTE.map((o) => o.kimlik));
    expect(notlar(sayfalar[0]!)).toContain("disisleri_arsiv: 45 ögeden 1–20 arası verildi; sonrası için sayfa: 2");
    expect(notlar(sayfalar[1]!)).toContain("21–40 arası verildi; sonrası için sayfa: 3");
    expect(notlar(sayfalar[2]!)).not.toContain("sonrası için");
    const oteki = await sor(d, { sayfa: 4 });
    expect(oteki).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
    expect(notlar(oteki)).toContain("sayfa_toplamin_otesinde");
    for (const [istek, govde] of await d.bitir()) expect([istek, govde]).toEqual(["disisleri_arsiv.ara", {}]);
  });

  test("numara kimlikte de aranır: site başlığa başka numara yazmış olabilir", async () => {
    const d = duzen();
    const ab = (kimlik: string, baslik: string): ResmiVeri => oge(7, baslik, { kaynak: "ab_baskanligi", kimlik: `ab_baskanligi:${kimlik}`, tarih: null });
    const [karar, oburu] = [ab("8-76-okk-tr", "9/76 Sayılı Ortaklık Örnek Kararı"), ab("1980-9-80-okk-tr", "9/80 Sayılı Ortaklık Örnek Kararı")];
    d.yanit("ab_baskanligi.ara", liste([oburu, karar, ...UZUN_LISTE.map((o) => ({ ...o, kaynak: "ab_baskanligi" }))]));
    for (const sorgu of ["8/76", "8/76 sayılı karar", "8/76 sayılı Ortaklık Örnek Kararı", "9/76", "9/76 sayılı"]) expect((await sor(d, { kaynak: "ab_baskanligi", sorgu })).sonuclar, sorgu).toEqual([karar]);
    expect((await sor(d, { kaynak: "ab_baskanligi", sorgu: "9/80" })).sonuclar).toEqual([oburu]);
    const yok = await sor(d, { kaynak: "ab_baskanligi", sorgu: "gümrük birliği" });
    expect(yok).toMatchObject({ durum: "sonuc_yok", toplam: 0 });
    expect(notlar(yok)).toContain("konuyla değil numarayla arayın (örn. 1/95)");
  });

  test("kaynağın adı kimlikte sayılmaz: her ögede geçer", async () => {
    const d = duzen();
    d.yanit("cte_istatistik.ara", liste(UZUN_LISTE.map((o, i) => ({ ...o, kaynak: "cte_istatistik", kimlik: `cte_istatistik:${NO(i)}` }))));
    for (const sorgu of ["cte", "istatistik", "cte_istatistik"]) expect(await sor(d, { kaynak: "cte_istatistik", sorgu }), sorgu).toMatchObject({ durum: "sonuc_yok", toplam: 0 });
  });

  test("sorgu yalnız başlıklarda, bütün sözcükleriyle aranır ve bu söylenir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    const z = await sor(d, { sorgu: "dostluk antlaşmasının örnekistan" });
    expect(kimlikler(z)).toEqual([DOSTLUK.kimlik]);
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [], agent_action_hint: "auto_proceed" });
    expect(notlar(z)).toContain("disisleri_arsiv: yalnız başlık ve kimliklerde arandı; belgelerin metnine bakılmadı");
    expect((await d.bitir()).map(([, govde]) => govde)).toEqual([{}]);
  });

  test("eşleşme yoksa «böyle bir belge yok» denmez; listenin neyi taşıdığı yazar", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    const z = await sor(d, { sorgu: "dostluk vergi" });
    expect(z).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("hiçbir başlık ya da kimlikte bulunmadı; listede 45 öge var, sorgusuz çağrı sayfa sayfa verir (sayfada 20)");
    expect(notlar(z)).toContain("kapsam: Sayfadaki 17 kurucu antlaşma (25 Aralık 2026).");
  });

  test("tek sayfaya sığan listede eşleşme yoksa liste verilir, eşleşme sayılmaz", async () => {
    const d = duzen();
    for (const [boy, verilir] of [[2, true], [20, true], [21, false]] as const) {
      d.kv.depo.clear();
      d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE.slice(0, boy)));
      const z = await sor(d, { sorgu: "vergi" });
      expect(z).toMatchObject({ durum: verilir ? "sonuc_var" : "sonuc_yok", toplam: verilir ? boy : 0, uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z).includes(`liste kısa olduğundan tamamı (${boy} öge) verildi, eşleşme sayılmaz`)).toBe(verilir);
    }
  });

  test("kısa listenin ikinci sayfası istenirse «tamamı verildi» denmez", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE.slice(0, 17)));
    const z = await sor(d, { sorgu: "vergi", sayfa: 2 });
    expect(kimlikler(z)).toEqual([]);
    expect(notlar(z)).not.toContain("verildi");
    expect(notlar(z)).toContain("liste kısa (17 öge), hepsi ilk sayfadadır");
  });

  test("antlasma_yazimlari: «antlaşma», «andlaşma» ve «anlaşma» aynı sözdür, öge sitenin yazımıyla döner", async () => {
    const yazimlar = ["Antlaşması", "ANDLAŞMASI", "Anlaşması"];
    for (const sitede of yazimlar) {
      const d = duzen();
      const aranan = oge(50, `Örnekova Barış ${sitede}`);
      d.yanit("disisleri_arsiv.ara", liste([...UZUN_LISTE, aranan]));
      for (const yazilan of [...yazimlar, "antlaşma"]) {
        const z = await sor(d, { sorgu: `Örnekova ${yazilan}` });
        expect(z.sonuclar, `${sitede} / ${yazilan}`).toEqual([aranan]);
      }
    }
  });

  test("okunamayan_satir: sonuç doluyken de sayısı uyarıda ve nottadır; boşsa yokluk söylenmez", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE, { uyarilar: [KAYMA], okunamayan_satir: 2 }));
    const adres = listeAyari("disisleri_arsiv", gercekManifestler)!.adres;
    const [dolu, bos, kimlikli] = [await sor(d, {}), await sor(d, { sorgu: "vergi" }), await sor(d, { kimlik: `disisleri_arsiv:${NO(999)}` })];
    for (const z of [dolu, bos, kimlikli]) {
      expect(z.uyari).toEqual(expect.arrayContaining([KAYMA, "okunamayan_satir/2"]));
      expect(notlar(z)).toContain(`disisleri_arsiv: listede 47 satır var, 2'si okunamadı; resmî sayfaya bakın: ${adres}`);
    }
    expect(dolu).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat" });
    for (const z of [bos, kimlikli]) expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });

  test("okunamayan satır sayılamadıysa da boş sonuç yokluk değildir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE, { uyarilar: [KAYMA] }));
    for (const girdi of [{ sorgu: "vergi" }, { kimlik: `disisleri_arsiv:${NO(999)}` }]) {
      const z = await sor(d, girdi);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
      expect(z.uyari).toContain(KAYMA);
      expect(notlar(z)).toContain("listede okunamayan satır olabilir");
    }
  });

  test("max_tokens listede işlemez ve söylenir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste([DOSTLUK]));
    const z = await sor(d, { max_tokens: 500 });
    expect(z.uyari).toEqual(["filtre_yok_sayildi"]);
    expect(notlar(z)).toContain("max_tokens yok sayıldı");
  });

  test("tek harf aranmaz, söylenir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    expect(notlar(await sor(d, { sorgu: "dostluk B" }))).toContain("tek harf aranmaz");
  });

  test("kaynağa erişilemedi: sebep ve ayrıntı kaynaktandır", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", hata("ayristirma_kaymasi", "liste_bos"));
    const z = await sor(d, { sorgu: "dostluk" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi", kaynak: "disisleri_arsiv" });
    expect(notlar(z)).toContain("ayrinti.disisleri_arsiv: liste_bos");
    expect(notlar(z)).toContain("resmî sayfa: https://dagm.mfa.gov.tr/kurucu-antlasmalar");
  });

  test("bozuk kanaryada dolu liste uyarıyla verilir, boş sonuç yokluk değildir", async () => {
    const d = duzen();
    d.durum.deger = { devre: "kapali", son_kanarya: { disisleri_arsiv: { kaynak: "disisleri_arsiv", zaman: "2026-12-25T03:00:00+03:00", durum: "bozuk", toplam: null } } };
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    d.yanit("disisleri_arsiv.getir", await belge("Metin."));
    expect((await sor(d, {})).uyari).toContain(KAYMA);
    expect((await sor(d, { kimlik: DOSTLUK.kimlik })).uyari).toContain(KAYMA);
    expect(await sor(d, { sorgu: "vergi" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
  });
});

describe("listesi olmayan kaynak", () => {
  const SATIR = oge(1, "Örnek Kayıt", { kaynak: SICIL, kimlik: `${SICIL}:24`, veri_turu: "sicil_kaydi" });

  test("sorgu ve sayfa kaynağa gider; sonuç yoksa resmî arama daraltılmış olabilir", async () => {
    const d = duzen();
    d.yanit(`${SICIL}.ara`, { tamam: true, veri: { ogeler: [SATIR], toplam: 61, uyarilar: [] } });
    expect(await sor(d, { kaynak: SICIL, sorgu: " örnek ", sayfa: 3 })).toMatchObject({ durum: "sonuc_var", toplam: 61, sonuclar: [{ kimlik: "ornek_sicil:24" }] });
    d.yanit(`${SICIL}.ara`, liste([]));
    const bos = await sor(d, { kaynak: SICIL, sorgu: "yok" });
    expect(bos).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat", uyari: ["sorgu_dar_olabilir"] });
    expect(await d.bitir()).toEqual([[`${SICIL}.ara`, { metin: "örnek", sayfa: 3 }], [`${SICIL}.ara`, { metin: "yok" }]]);
  });

  test("liste, arama, boş arama ve hata kaynağın neyi kapsadığını ve nerede arandığını yazar", async () => {
    const m = etkin();
    Object.assign(kayitlari(m)[SICIL]!, { payda_notu: "Örnek kapsam." });
    kayitlari(m)[SICIL]!.veri = { ...kayitlari(m)[SICIL]!.veri, sorgu: "istege_bagli" } as Kayit["veri"];
    const d = duzen(m);
    for (const y of [liste([SATIR]), liste([]), hata("indeks_yok")]) {
      d.yanit(`${SICIL}.ara`, y);
      for (const girdi of [{}, { sorgu: "örnek" }]) {
        d.kv.depo.clear();
        expect(notlar(await sor(d, { kaynak: SICIL, ...girdi }))).toContain("kapsam: Örnek kapsam.");
        await d.bitir();
      }
    }
  });

  test("kimlik listeye bakılmadan istenir; kaynak yalnız künye verebilir", async () => {
    const d = duzen();
    d.yanit(`${SICIL}.getir`, liste([SATIR]));
    const z = await sor(d, { kaynak: SICIL, kimlik: "24" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, belgeler: [], sonuclar: [{ kimlik: "ornek_sicil:24" }] });
    expect(await d.bitir()).toEqual([[`${SICIL}.getir`, { kimlik: "ornek_sicil:24" }]]);
    d.kv.depo.clear();
    d.yanit(`${SICIL}.getir`, hata("http_404"));
    expect(await sor(d, { kaynak: SICIL, kimlik: "24" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
  });
});

// --- belge -------------------------------------------------------------------------------------------------------------------

describe("belge", () => {
  const METIN = ["Birinci Madde", "Taraflar arasında dostluk esastır.", "İkinci Madde", "Gümrük vergileri karşılıklı kaldırılır."].join("\n\n");
  const acik = async (o: { ogeler?: ResmiVeri[]; getir?: CagriSonucu; metin?: string } = {}): Promise<Duzen> => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(o.ogeler ?? UZUN_LISTE));
    d.yanit("disisleri_arsiv.getir", o.getir ?? (await belge(o.metin ?? METIN)));
    return d;
  };

  test("satır listeden bulunur, belge o satırın adresinden açılır; künye ve metin döner", async () => {
    const d = await acik();
    const z = await sor(d, { kimlik: SINIR.kimlik });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, sonuclar: [], uyari: [], agent_action_hint: "auto_proceed", belgeler: [{ kunye: SINIR, metin: METIN, rol: "ana", devam_imleci: null }] });
    expect(await d.bitir()).toEqual([["disisleri_arsiv.ara", {}], ["disisleri_arsiv.getir", { kimlik: SINIR.kimlik, adres: SINIR.resmi_link }]]);
  });

  test("sorguyla yalnız ilgili bölümler döner; söz metinde yoksa bu söylenir", async () => {
    const d = await acik();
    const z = await sor(d, { kimlik: DOSTLUK.kimlik, sorgu: "gümrük" });
    expect(z.belgeler[0]!.metin).toBe("Gümrük vergileri karşılıklı kaldırılır.");
    const yok = await sor(d, { kimlik: DOSTLUK.kimlik, sorgu: "balıkçılık" });
    expect(yok.uyari).toContain("extract_eslesme_yok");
    expect(yok.belgeler[0]!.metin).toContain(`[${DOSTLUK.kimlik}]`);
    expect(notlar(yok)).toContain("metin için sorgusuz isteyin");
  });

  describe("PDF metninde bölüm", () => {
    const BESINCI = "Madde 5\nÖrnek Kurul yılda bir kez\ntoplanır.";
    const ALTINCI = "Madde 6\n1. Aile bireylerine ilişkin 7'nci madde hükümleri saklı kalmak\nkaydıyla örnek işçi:\n- bir yıl çalıştıktan sonra aynı işverende,\n- dört yıl sonra dilediği işte\nserbestçe çalışır.\n2. Yıllık izin süreden sayılır.";
    const YEDINCI = "Madde 7\nAile bireyleri üç yıl ikametten sonra\nher teklife başvurur.";
    /** Başlık satırında yalnız numara yazar; ayıklayıcı onu 1'den başlayan sırasıyla tanır. */
    const ILKLER = [1, 2, 3, 4].map((n) => `Madde ${n}\nÖrnek hüküm ${n}.`).join("\n");
    const PDF = ["ÖRNEK ORTAKLIK KARARI", "Taraflar aşağıdaki hususlarda anlaşmıştır.", ILKLER, BESINCI, ALTINCI, YEDINCI].join("\n");
    const sorgula = async (metin: string, sorgu: string, ek: Govde = {}): Promise<Zarf> => sor(await acik({ metin }), { kimlik: DOSTLUK.kimlik, sorgu, ...ek });

    test.each(["madde 6", "Madde 6 işçi", "m. 6", "6. madde", "6'ncı madde", "6 ncı maddesi", "MADDE 6"])("madde_numarasiyla: «%s» maddeyi bütün verir", async (sorgu) => {
      const z = await sorgula(PDF, sorgu);
      expect(z).toMatchObject({ durum: "sonuc_var", uyari: [], agent_action_hint: "auto_proceed", belgeler: [{ metin: ALTINCI, devam_imleci: null }] });
      expect(notlar(z)).toContain("Madde 6 bütün olarak verildi, sorgunun öbür sözleri aranmadı; bütün metin için sorgusuz isteyin");
    });

    test("birden çok madde istenebilir; bulunamayan söylenir", async () => {
      expect((await sorgula(PDF, "madde 5 ve 7")).belgeler[0]!.metin).toBe(`${BESINCI}\n\n${YEDINCI}`);
      const z = await sorgula(PDF, "madde 7, 42");
      expect(z.belgeler[0]!.metin).toBe(YEDINCI);
      expect(z).toMatchObject({ uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain("belgede «Madde 42» başlığı bulunamadı");
    });

    test("istenen madde yoksa başka madde onun yerine geçmez", async () => {
      const z = await sorgula(PDF, "madde 42");
      expect(z).toMatchObject({ uyari: ["sorgu_dar_olabilir", "extract_eslesme_yok"], agent_action_hint: "proceed_with_caveat" });
      expect(z.belgeler[0]!.metin).toContain(`[${DOSTLUK.kimlik}]`);
      expect(z.belgeler[0]!.metin).not.toContain("bir yıl çalıştıktan");
      expect(notlar(z)).toContain("belgede «Madde 42» başlığı bulunamadı");
      const konulu = await sorgula(PDF, "madde 42 ikametten"); // numara yok, söz aranır
      expect(konulu.belgeler[0]!.metin).toBe(YEDINCI);
      expect(konulu).toMatchObject({ uyari: ["sorgu_dar_olabilir"] });
    });

    test("aynı numara ekte de varsa ilki verilir, belirsizlik söylenir", async () => {
      const z = await sorgula(`${PDF}\nEK PROTOKOL\n${ILKLER}\nMadde 5\nEk hüküm.\nMadde 6\nEkin altıncı maddesi.`, "madde 6");
      expect(z.belgeler[0]!.metin).toBe(ALTINCI);
      expect(z).toMatchObject({ uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain("«Madde 6» başlığı belgede 2 kez geçiyor (ek ya da protokol olabilir), ilki verildi");
      expect((await sorgula(`${PDF}\n${ILKLER}`, "madde 7")).belgeler[0]!.metin).toBe(YEDINCI); // son madde ardından gelen eki yutmaz
    });

    test("konuyla: en ilgili madde bütün verilir, kopuk satır değil", async () => {
      const z = await sorgula(PDF, "işçi");
      expect(z.belgeler[0]!.metin).toBe(ALTINCI);
      expect(z.uyari).toEqual([]);
      expect(notlar(z)).toContain("en ilgili madde 6 verildi; bütün metin için sorgusuz isteyin");
    });

    test("maddesi olmayan PDF'te yalnız satır verildiği söylenir; paragraflı metinde söylenmez", async () => {
      const RAPOR = "Örnek ilerleme raporu\nBalıkçılık alanında bir önceki\nyıla göre sınırlı ilerleme vardır.";
      const z = await sorgula(RAPOR, "balıkçılık");
      expect(z.belgeler[0]!.metin).toBe("Balıkçılık alanında bir önceki");
      expect(z).toMatchObject({ uyari: ["sorgu_dar_olabilir"], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain("yalnız sorgunun geçtiği satırlar verildi, cümle yarım kalabilir; bütün metin için sorgusuz isteyin");
      const paragrafli = await sorgula(RAPOR.replaceAll("\n", "\n\n"), "balıkçılık");
      expect([paragrafli.uyari, notlar(paragrafli).includes("yarım kalabilir")]).toEqual([[], false]);
    });

    test("satırı kayıt olan metinde (HTML tablo, veri dosyası) satır bölümün kendisidir", async () => {
      const y = (await belge("Devlet; tarih\nÖrnekistan; 2001\nDenemeland; 2004")) as { tamam: true; veri: Record<string, unknown> };
      const d = await acik({ getir: { tamam: true, veri: { ...y.veri, mime: "text/html" } } as CagriSonucu });
      const z = await sor(d, { kimlik: DOSTLUK.kimlik, sorgu: "Denemeland" });
      expect([z.belgeler[0]!.metin, z.uyari]).toEqual(["Denemeland; 2004", []]);
    });

    test("maddenin imleci yalnız o maddeyi sürdürür", async () => {
      const uzun = `Madde 6\n${Array.from({ length: 200 }, (_, i) => `${i + 1}. örnek fıkra cümlesi.`).join("\n")}`;
      const d = await acik({ metin: [ILKLER, BESINCI, uzun, YEDINCI].join("\n") });
      const istek = { kimlik: DOSTLUK.kimlik, sorgu: "madde 6", max_tokens: 700 };
      let z = await sor(d, istek);
      let metin = z.belgeler[0]!.metin!;
      const ilk = z.belgeler[0]!.devam_imleci!;
      for (let i = 0; i < 20 && z.belgeler[0]!.devam_imleci != null; i++) {
        z = await sor(d, { ...istek, devam_imleci: z.belgeler[0]!.devam_imleci });
        metin += z.belgeler[0]!.metin;
      }
      expect(metin).toBe(uzun);
      for (const baska of [{ sorgu: undefined }, { sorgu: "madde 5" }]) {
        const r = await resmiVeri({ kaynak: "disisleri_arsiv", ...istek, ...baska, devam_imleci: ilk }, d.baglam);
        expect(r.isError, JSON.stringify(baska)).toBe(true);
      }
    });
  });

  test("uzun metin imleçle sürer; sınır yazılmadıysa da metin bütün gelmez", async () => {
    const uzun = Array.from({ length: 900 }, (_, i) => `${i + 1}. paragraf: örnek cümle, örnek cümle, örnek cümle.`).join("\n\n");
    const d = await acik({ metin: uzun });
    const ilk = await sor(d, { kimlik: DOSTLUK.kimlik });
    expect(ilk.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(5_000);
    expect(notlar(ilk)).toContain("devam_imleci");
    let metin = ilk.belgeler[0]!.metin!;
    let imlec = ilk.belgeler[0]!.devam_imleci;
    for (let i = 0; i < 20 && imlec != null; i++) {
      const z = await sor(d, { kimlik: DOSTLUK.kimlik, devam_imleci: imlec, max_tokens: 4_000 });
      metin += z.belgeler[0]!.metin;
      imlec = z.belgeler[0]!.devam_imleci;
    }
    expect(metin).toBe(uzun);
  });

  test("listede_kalmayan_kimlik_baska_belge_acmaz: listeyi yeniden istemesi söylenir", async () => {
    const d = await acik();
    const z = await sor(d, { kimlik: `disisleri_arsiv:${NO(999)}` });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
    expect(notlar(z)).toContain(`disisleri_arsiv:${NO(999)} listede yok`);
    expect(notlar(z)).toContain("listeyi yeniden isteyin");
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["disisleri_arsiv.ara"]);
  });

  test.each<[string, CagriSonucu, string[], string]>([
    ["pdf_donusturulemedi", hata("pdf_donusturulemedi"), [], "metni okunamadı"],
    ["taranmış belge", hata("pdf_donusturulemedi", "metin_resimde_olabilir"), ["govde_resim_olabilir"], "yazısı resimde kalmış olabilir"],
    ["govde_cok_buyuk", hata("ayristirma", "govde_cok_buyuk"), [], "belge çok büyük"],
    ["boş metin", { tamam: true, veri: { kunye: null, mime: "application/pdf", metin: " ", ham_sha256: "0".repeat(64), ham_b64: null, uyarilar: [] } }, [], "metni okunamadı"],
  ])("okunamayan_belge_kunyeyle_doner: %s", async (_ad, getir, uyari, not) => {
    const z = await sor(await acik({ getir }), { kimlik: DOSTLUK.kimlik });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, belgeler: [], sonuclar: [{ kimlik: DOSTLUK.kimlik, metin_durumu: "okunamadi", resmi_link: DOSTLUK.resmi_link }], uyari });
    expect(notlar(z)).toContain(not);
    expect(notlar(z)).toContain("resmî bağlantıdan açın");
  });

  test("metni verilmeyen belge istenmez, künyesi döner", async () => {
    const [verilmeyen, okunmayan] = [oge(1, "Birinci", { metin_durumu: "verilmiyor" }), oge(2, "İkinci", { metin_durumu: "okunamadi" })];
    const d = await acik({ ogeler: [verilmeyen, okunmayan] });
    expect(await sor(d, { kimlik: verilmeyen.kimlik })).toMatchObject({ durum: "sonuc_var", sonuclar: [verilmeyen], belgeler: [] });
    expect(await sor(d, { kimlik: okunmayan.kimlik })).toMatchObject({ durum: "sonuc_var", sonuclar: [okunmayan], belgeler: [] });
    expect((await d.bitir()).every(([istek]) => istek === "disisleri_arsiv.ara")).toBe(true);
  });

  test("bir sayfası resim olan belge uyarısı ve notuyla verilir", async () => {
    const z = await sor(await acik({ getir: await belge("Kısa üst yazı.", ["govde_resim_olabilir"]) }), { kimlik: DOSTLUK.kimlik });
    expect(z).toMatchObject({ uyari: ["govde_resim_olabilir"], agent_action_hint: "proceed_with_caveat", belgeler: [{ metin: "Kısa üst yazı." }] });
    expect(notlar(z)).toContain("Belgenin en az bir sayfasında");
  });

  test("öbür hatada künye bilinse de belge verilmiş sayılmaz; bağlantısı yazar", async () => {
    for (const [sebep, ayrinti] of [["zaman_asimi", undefined], ["hiz_siniri", "jeton_yok"], ["ayristirma", "belge_html"]] as const) {
      const z = await sor(await acik({ getir: hata(sebep, ayrinti) }), { kimlik: DOSTLUK.kimlik });
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep, sonuclar: [], belgeler: [] });
      expect(notlar(z)).toContain(`resmî bağlantı: ${DOSTLUK.resmi_link}`);
    }
  });

  test("aynı kimlikle iki belge varsa ilki verilir, belirsizlik söylenir", async () => {
    const ikinci = { ...DOSTLUK, resmi_link: `${DOSTLUK.resmi_link}?2` };
    const z = await sor(await acik({ ogeler: [DOSTLUK, ikinci, SINIR] }), { kimlik: DOSTLUK.kimlik });
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain(ikinci.resmi_link);
    expect((await sor(await acik({ ogeler: [DOSTLUK, ikinci, SINIR] }), { kimlik: SINIR.kimlik })).uyari).toEqual([]);
  });
});

// --- önbellek ----------------------------------------------------------------------------------------------------------------

describe("önbellek", () => {
  const ILK_AN = "25.12.2026 09:05 tarihinde alındı";

  test("liste ve belge 12 saat durur; alınma anı söylenir", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    d.yanit("disisleri_arsiv.getir", await belge("Metin."));
    expect(notlar(await sor(d, { kimlik: DOSTLUK.kimlik }))).not.toContain("önbellekten");
    expect(await d.bitir()).toHaveLength(2);
    d.saat.now += 3_600_000;
    expect(notlar(await sor(d, { sorgu: "dostluk" }))).toContain(`disisleri_arsiv: liste önbellekten, ${ILK_AN}`);
    expect(notlar(await sor(d, { kimlik: DOSTLUK.kimlik }))).toContain(`disisleri_arsiv: belge önbellekten, ${ILK_AN}`);
    expect(await d.bitir()).toEqual([]);
  });

  test("künyesi önbellekteki listeden gelen, metni verilmeyen belge de alınma anını yazar", async () => {
    const d = duzen();
    const oge1 = oge(1, "Birinci", { metin_durumu: "verilmiyor" });
    d.yanit("disisleri_arsiv.ara", liste([oge1]));
    await sor(d, {});
    await d.bitir();
    expect(notlar(await sor(d, { kimlik: oge1.kimlik }))).toContain(`disisleri_arsiv: liste önbellekten, ${ILK_AN}`);
  });

  test("KURAL: önbellekteki listede çıkmayan söz ve kimlik bir kez canlı listede aranır", async () => {
    const YENI = oge(77, "Yeni Vergi Antlaşması");
    const d = duzen();
    d.yanit("disisleri_arsiv.getir", await belge("Metin."));
    for (const girdi of [{ sorgu: "vergi" }, { kimlik: YENI.kimlik }]) {
      d.kv.depo.clear();
      d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
      await sor(d, {});
      await d.bitir();
      d.yanit("disisleri_arsiv.ara", liste([YENI, ...UZUN_LISTE]));
      expect((await sor(d, girdi)).durum, JSON.stringify(girdi)).toBe("sonuc_var");
      expect((await d.bitir()).filter(([istek]) => istek === "disisleri_arsiv.ara")).toHaveLength(1);
    }
  });

  test("canlı listede de yoksa ikinci kez sorulmaz", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    expect((await sor(d, { sorgu: "vergi" })).durum).toBe("sonuc_yok");
    expect(await d.bitir()).toHaveLength(1);
  });

  test("önbellekteki listenin adresi ölmüşse canlı listeye bakılır: kaldırılan belge «listede yok» olur", async () => {
    const d = duzen();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE));
    await sor(d, {});
    await d.bitir();
    d.yanit("disisleri_arsiv.ara", liste(UZUN_LISTE.slice(1)));
    d.yanit("disisleri_arsiv.getir", hata("http_404"));
    const z = await sor(d, { kimlik: DOSTLUK.kimlik });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    expect(notlar(z)).toContain("listeyi yeniden isteyin");
    expect(notlar(z)).not.toContain("önbellekten"); // yanıt canlı listeye dayanır, ilk geçişin notu kalmaz
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["disisleri_arsiv.getir", "disisleri_arsiv.ara"]);
  });
});

// --- kayıt -------------------------------------------------------------------------------------------------------------------

describe("araç kaydı ve açıklaması", () => {
  async function araclar(m: Manifestler): Promise<{ name: string; description?: string | undefined; inputSchema: unknown }[]> {
    const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
    araclariKaydet(server, { env: {} as never, manifestler: m });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const istemci = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(a), istemci.connect(b)]);
    const { tools } = await istemci.listTools();
    await istemci.close();
    return tools;
  }

  test("etkin veri kaynağı yoksa araç kaydedilmez: 23 araç kalır", async () => {
    const kapali = etkin([]);
    expect(veriKaynaklari(kapali)).toEqual([]);
    const adlar = (await araclar(kapali)).map((t) => t.name);
    expect(adlar).toHaveLength(23);
    expect(adlar).not.toContain("resmi_veri");
  });

  test("yayımlanan manifestle 24 araç: açıklama etkin veri kaynaklarının hepsini sayar, kapalıları saymaz ve sınıra sığar", async () => {
    const liste = await araclar(gercekManifestler);
    expect(liste).toHaveLength(24);
    const { description, inputSchema } = liste.find((t) => t.name === "resmi_veri")!;
    const alan = (inputSchema as { properties: Record<string, { description: string }> }).properties["kaynak"]!.description;
    const k = kayitlari(gercekManifestler);
    const acik = veriKaynaklari(gercekManifestler);
    expect(acik.length).toBeGreaterThan(0);
    for (const metin of [description!, alan]) {
      expect([...metin].length).toBeLessThanOrEqual(2_048);
      for (const ad of Object.keys(k).filter((ad) => k[ad]!.veri != null)) expect(new RegExp(`\\b${ad}\\b`).test(metin), ad).toBe(acik.includes(ad));
    }
  });

  test("aciklama: AB mevzuatı ve ABAD kararının burada olduğu yalnız kaynağı etkinken yazar; öbür araçlara Türk hukuku için gönderir", async () => {
    const oku = async (m: Manifestler): Promise<string> => (await araclar(m)).find((t) => t.name === "resmi_veri")!.description!;
    const BASI = "Düstur (Türk hukuku): Türk kanunu, Türk mahkemesi ve kurul kararı için kullanmayın (kanun için mevzuat_ara, yargı kararı için karar_ara, kurul kararı ve genelge için kurum_karari_ara)";
    for (const m of [etkin(["cellar", "cte_istatistik"]), gercekManifestler]) {
      const metin = await oku(m);
      expect(metin.startsWith(`${BASI}. Bunların dışındaki resmî veriyi okur: `)).toBe(true);
      expect(metin.slice(0, 500)).toMatch(/okur: [^.]*istatistik[^.]*; AB mevzuatı ve ABAD kararı da buradadır \(cellar\)\. /);
    }
    const absiz = await oku(etkin(["cte_istatistik", "disisleri_arsiv"]));
    expect(absiz.startsWith(`${BASI}. Bunların dışındaki resmî veriyi okur: `)).toBe(true);
    expect(absiz).not.toMatch(/ABAD|cellar/);
  });

  test("aciklama: kanun ve karar için kullanılmayacağıyla başlar, yalnız etkin kaynağı sayar", async () => {
    const liste = await araclar(etkin(["cte_istatistik", "disisleri_arsiv"]));
    expect(liste).toHaveLength(24);
    const { description, inputSchema } = liste.find((t) => t.name === "resmi_veri")!;
    expect(description).toMatch(/^Düstur \(Türk hukuku\): Türk kanunu, Türk mahkemesi ve kurul kararı için kullanmayın/);
    expect([...description!].length).toBeLessThanOrEqual(2_048);
    expect(description!.slice(0, 500)).toContain("yanıttaki notu aktarın");
    expect(description).not.toContain("dayanak değildir"); // antlaşma için yanlış olurdu: söz, kaynağın türüne göre yazılan nottadır
    const sema = inputSchema as { properties: Record<string, { description?: string }>; required?: string[]; additionalProperties: unknown };
    for (const metin of [description!, sema.properties["kaynak"]!.description!]) {
      for (const ad of ["cte_istatistik", "disisleri_arsiv"]) expect(metin).toContain(ad);
      for (const ad of ["ab_baskanligi", "ankara_meclis", SICIL, "ornek_vakif"]) expect(metin).not.toContain(ad);
    }
    expect(sema.properties["kaynak"]!.description).toContain("Ceza infaz kurumu ve denetimli serbestlik istatistikleri");
    expect([Object.keys(sema.properties), sema.required, sema.additionalProperties]).toEqual([["kaynak", "sorgu", "kimlik", "sayfa", "max_tokens", "devam_imleci"], ["kaynak"], false]);
    for (const ad of Object.keys(sema.properties)) expect(sema.properties[ad]!.description, ad).toBeTruthy();
  });

  test("aciklama: metni verilmeyen kaynakta yalnız künye ve bağlantı döneceği yazar", async () => {
    const m = etkin(["cte_istatistik", "disisleri_arsiv"]);
    kayitlari(m)["cte_istatistik"]!.genel_adaptor!["metin"] = "yok";
    kayitlari(m)["disisleri_arsiv"]!.genel_adaptor!["metin"] = "tam";
    const { inputSchema } = (await araclar(m)).find((t) => t.name === "resmi_veri")!;
    const kaynak = (inputSchema as { properties: Record<string, { description: string }> }).properties["kaynak"]!.description;
    expect(kaynak.split("disisleri_arsiv (").map((parca) => parca.includes("; yalnız künye ve bağlantı)"))).toEqual([true, false]);
  });

  test("aciklama: aramayı sitenin yaptığı kaynakta sözün adda geçmeyebileceği yazar", async () => {
    const oku = async (...adlar: string[]) => {
      const m = etkin([]);
      for (const ad of adlar) kayitlari(m)[ad]!.durum = "aktif";
      const { description, inputSchema } = (await araclar(m)).find((t) => t.name === "resmi_veri")!;
      return [description!, (inputSchema as { properties: Record<string, { description: string }> }).properties["sorgu"]!.description] as const;
    };
    const ISTISNA = "tbmm aramasını sitenin kendisi yapar: söz ögenin adında geçmeyebilir";
    for (const metin of await oku("cte_istatistik", "tbmm")) expect(metin).toContain(ISTISNA);
    for (const metin of await oku("cte_istatistik", "izmir_acik_veri", "cellar")) expect(metin).not.toMatch(/tbmm|sitenin kendisi/);
    const hepsi = Object.keys(kayitlari(gercekManifestler)).filter((ad) => (kayitlari(gercekManifestler)[ad] as { veri?: unknown }).veri != null);
    expect(hepsi.length).toBeGreaterThan(10);
    expect([...(await oku(...hepsi))[0]].length).toBeLessThanOrEqual(2_048);
  });

  test("öbür araçların şeması ve açıklaması aynı kalır", async () => {
    const once = await araclar(etkin([])); // resmi_veri'siz 21 araç
    for (const sonra of [await araclar(etkin()), await araclar(gercekManifestler)]) {
      expect(sonra).toHaveLength(once.length + 1);
      expect(sonra.filter((t) => t.name !== "resmi_veri")).toEqual(once);
    }
  });
});

// --- uçtan uca ---------------------------------------------------------------------------------------------------------------

test("uçtan uca, gerçek uyarlayıcıyla: liste → kimlik → metin", async () => {
  const KLASOR = "files/ardb/evt/2_turkiye_ab_iliskileri/2_1_ortaklik_iliskileri/ornek";
  const m = etkin();
  for (const ad of VERI) Object.assign(kayitlari(m)[ad]!, { hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
  const ag = sahteAg((istek) => (istek.url.endsWith(".html") ? html(["1975_9_75_okk_tr.pdf|9/75 Sayılı Örnek Karar", "ornek_protokol.pdf|Örnek Protokol"].map((x) => x.split("|")).map(([dosya, ad]) => `<li><a href="${KLASOR}/${dosya}">${ad}</a></li>`).join("")) : bayt(docxYap(["9/75 sayılı Karar", "Madde 1 Örnek hüküm."]))));
  const d = duzen(m, async (i) => (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc);
  const bulunan = await sor(d, { kaynak: "ab_baskanligi", sorgu: "9/75" });
  expect(bulunan).toMatchObject({ toplam: 1, sonuclar: [{ kimlik: "ab_baskanligi:1975-9-75-okk-tr", tarih: null, veri_turu: "uluslararasi_belge" }] });
  await d.bitir();
  const z = await sor(d, { kaynak: "ab_baskanligi", kimlik: kimlikler(bulunan)[0]! });
  expect(z.belgeler[0]).toMatchObject({ kunye: bulunan.sonuclar[0], metin: expect.stringContaining("Madde 1 Örnek hüküm.") });
  expect(notlar(z)).toContain(TUR_NOTLARI.uluslararasi_belge);
  expect(ag.istekler.map((i) => new URL(i.url).pathname)).toEqual(["/files/ardb/elektronik_veri_arsivi.html", `/${KLASOR}/1975_9_75_okk_tr.pdf`]); // liste ikinci çağrıda önbellektendir
});
