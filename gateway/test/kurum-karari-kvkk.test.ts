// `kurum_karari_ara` / `kurum_karari_getir` KVKK bağlaması testleri (Görev 7) — düz Node, sahte bekçi (`federasyon.test.ts` ile aynı dikişler).
//
// Kapsam: girdi eşlemesi (`tarih_baslangic`→`tarih_bas`, `sayfa_boyutu` yok sayılır), sabit notlar, kaynak hataları, girdi sınırları (kaynağa gitmeden),
// `karar_id` biçimleri, aktif olmayan KVKK manifesti (eski davranış) ve başka kurumların etkilenmemesi. Gerçek bekçi + köprü bağlaması yolu `iskelet.workers.test.ts`'tedir.
// Kısa sözle yeniden arama ve ilgi sırası, sözcükleri canlı site gibi yalnız bitişik arayan sahte bir siteyle sınanır (`SahteSite`): sayfaları gerçek adaptör okur, ağa çıkılmaz.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { ABONELIK_NOTU } from "../src/abonelik-notu";
import type { AracBaglami } from "../src/araclar/baglam";
import {
  KVKK_ARAMA_NOTU,
  KVKK_ILGI_SIRASI_NOTU,
  KVKK_SAYFA_BOYUTU_NOTU,
  KVKK_SIRA_NOTU,
  KVKK_TARIH_NOTU,
  KVKK_TOPLAM_NOTU,
  KVKK_YANITSIZ_NOTU,
  kisaSozler,
  kurumKarariAra,
  kurumKarariAraDetay,
  kurumKarariAraclariniKaydet,
  kurumKarariAraZarfi,
  kurumKarariGetir,
} from "../src/araclar/kurum-karari";
import { SAYFA_ISTEGI_PAYI_MS } from "../src/araclar/kurum-liste";
import { TAM_METIN_IPUCU } from "../src/araclar/ortak";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import type { Env } from "../src/env";
import { GirdiHatasi, kararGetir } from "../src/federasyon";
import { GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI } from "../src/govde-resim";
import { ara, getir } from "../src/kaynak/adaptorler/kvkk";
import { AdaptorHatasi } from "../src/kaynak/hata";
import { kunyeBul, kunyeKaydet } from "../src/kunye-onbellek";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import { sha256Hex } from "../src/ozet";
import { trKucuk } from "../src/turkce";
import { Zarf } from "../src/zarf";
import type { Belge, CagriSonucu, Kunye, Sebep, Sonuc } from "../src/tipler";
import { pdfKur } from "./kaynak/pdf-kur";
import { bayt, html, istemciYap } from "./kaynak/yardimci";

// --- sahte bağımlılıklar ------------------------------------------------------------------------------------------------

type Yanitlayici = (istek: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>;

class SahteBekci {
  cagrilar: CagriIstegi[] = [];
  yanitlar = new Map<string, Yanitlayici>();
  yanit(kaynak: string, islem: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (_kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push(istek);
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } } : y(istek);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });
  govdeler(kaynak: string, islem: string): Record<string, unknown>[] {
    return this.cagrilar.filter((c) => c.kaynak === kaynak && c.islem === islem).map((c) => c.govde as Record<string, unknown>);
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

class SahteR2 {
  yazilanlar = new Map<string, Uint8Array>();
  async head(anahtar: string): Promise<object | null> {
    return this.yazilanlar.has(anahtar) ? {} : null;
  }
  async put(anahtar: string, bayt: Uint8Array): Promise<object> {
    this.yazilanlar.set(anahtar, bayt);
    return {};
  }
}

type Duzen = { baglam: AracBaglami; bekci: SahteBekci; kv: SahteKV; r2: SahteR2; arkaPlan: Promise<unknown>[] };

/** Gerçek (üretilmiş) manifestler; `kvkkDurum` verilirse KVKK'nın durumu değiştirilir (gerçek paket DEĞİŞMEZ: derin kopya). */
function duzen(kvkkDurum?: string): Duzen {
  const bekci = new SahteBekci();
  const kv = new SahteKV();
  const r2 = new SahteR2();
  const arkaPlan: Promise<unknown>[] = [];
  const manifestler = structuredClone(gercekManifestler) as unknown as Manifestler;
  if (kvkkDurum !== undefined) (manifestler.kaynaklar as unknown as Record<string, { durum: string }>)["kvkk"]!.durum = kvkkDurum;
  const baglam: AracBaglami = {
    env: { KUNYE_KV: kv, HAM: r2 } as unknown as Env,
    manifestler,
    bekci: bekci.ucu,
    arkaPlan: (soz) => void arkaPlan.push(soz),
  };
  return { baglam, bekci, kv, r2, arkaPlan };
}

// --- veri üreticileri ----------------------------------------------------------------------------------------------------

const kunyeOgesi = (yil: number, sira: number, tarih: string, sayfaNo = 8870): Kunye => ({
  tip: "karar",
  kaynak: "kvkk",
  kimlik: `kvkk:${yil}-${sira}`,
  tur: "KVKK_KURUL_KARARI",
  mahkeme: "Kişisel Verileri Koruma Kurulu",
  daire: "Bir veri ihlal bildirimine istinaden yürütülen inceleme",
  esas_no: "",
  karar_no: `${yil}/${sira}`,
  karar_tarihi: tarih,
  resmi_link: `https://www.kvkk.gov.tr/Icerik/${sayfaNo}/${yil}-${sira}`,
  tr_uri: `tr://kurul/kvkk/${yil}-${sira}`,
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
});

const arama = (ogeler: Sonuc[], toplam: number = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });

async function belge(metin: string, yil = 2024, sira = 2196): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { kunye: kunyeOgesi(yil, sira, "2024-12-26"), mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
}

const zarfOku = (sonuc: { structuredContent?: unknown; isError?: boolean }): Zarf => {
  expect(sonuc.isError, JSON.stringify(sonuc)).toBeFalsy();
  return Zarf.parse(sonuc.structuredContent);
};
const hataMetni = (sonuc: { isError?: boolean; content?: unknown }): string => {
  expect(sonuc.isError).toBe(true);
  return (sonuc.content as { text: string }[])[0]!.text;
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ========================================================================================================================

describe("kurum_karari_ara (kvkk)", () => {
  test("kurum_karari_kvkk_baglandi_girdiler_adaptore_eslenir", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([kunyeOgesi(2024, 2196, "2024-12-26"), kunyeOgesi(2024, 1899, "2024-11-07", 8869)], 351, ["sonuc_tavani_kesildi"]));
    const z = zarfOku(
      await kurumKarariAra({ kurum: "kvkk", sorgu: "  açık rıza ", tarih_baslangic: "2024-01-01", tarih_bitis: "2024-12-31", sayfa: 2, sayfa_boyutu: 20 }, d.baglam),
    );
    expect(d.bekci.govdeler("kvkk", "ara")).toEqual([{ sorgu: "açık rıza", tarih_bas: "2024-01-01", tarih_bit: "2024-12-31", sayfa: 2 }]);
    expect(d.bekci.cagrilar).toHaveLength(1);
    expect(z.durum).toBe("sonuc_var");
    expect(z.kaynak).toBe("kvkk");
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "tamam", sebep: null, toplam: 351 }]);
    expect(z.toplam).toBe(351);
    expect(z.sonuclar.map((s) => (s.tip === "karar" ? s.kimlik : ""))).toEqual(["kvkk:2024-2196", "kvkk:2024-1899"]);
    // Sayfa boyutu sabittir: yok sayıldı ve söylendi (sessiz yok sayma yok).
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([KVKK_ILGI_SIRASI_NOTU, KVKK_SAYFA_BOYUTU_NOTU, KVKK_TARIH_NOTU, KVKK_ARAMA_NOTU]));
    expect(z.sorgu_yorumu.notlar).not.toContain(KVKK_SIRA_NOTU); // sorgu varken sıra yalnız tarih değildir
    // `sonuc_tavani_kesildi` varken toplam alt sınırdır ve bu söylenir (M-1).
    expect(z.sorgu_yorumu.notlar).toContain(KVKK_TOPLAM_NOTU);
    expect(z.sorgu).toEqual({ kurum: "kvkk", sorgu: "  açık rıza ", tarih_baslangic: "2024-01-01", tarih_bitis: "2024-12-31", sayfa: 2, sayfa_boyutu: 20 });
    expect(z.kapsam_notu).toBeNull();
    // Künyeler önbelleğe yazılır (`kurum_karari_getir` `kvkk:s…` ve sayfa yolu çözümü için).
    await Promise.all(d.arkaPlan);
    expect((await kunyeBul(d.baglam.env, "kvkk:2024-1899"))?.kimlik).toBe("kvkk:2024-1899");
  });

  // 27 Aralık 2026 canlı denemesi: «2019/10» sekiz başka karar getirdi, ajan aranan kararın numarayla açıldığını öğrenemedi.
  test.each([
    ["2019/10", "2019/10"],
    ["Kurulun 24.01.2019 tarihli ve 2019/10 sayılı kararı", "2019/10"],
    ["2019-271", "2019/271"],
    ["KVKK-2019/10", "2019/10"],
    ["Karar No.2019/10", "2019/10"],
  ])("numarayla_arayana_karar_id_yolu_ilk_notta_soylenir: %s", async (sorgu, no) => {
    for (const ogeler of [[kunyeOgesi(2025, 833, "2025-05-02")], []]) {
      const d = duzen();
      d.bekci.yanit("kvkk", "ara", arama(ogeler));
      const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu }, d.baglam));
      expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("kvkk:"))).toBe(`kvkk: ${no} karar numarasıysa arama değil kurum_karari_getir kullanın (karar_id: ${no}); gelen listede bu numara görünmüyor`);
    }
    // Liste gelmediyse listeden söz edilmez: kaynak bilinmiyorsa «yok» denmez.
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", hata("zaman_asimi"));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu }, d.baglam));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sorgu_yorumu.notlar).toContain(`kvkk: ${no} karar numarasıysa arama değil kurum_karari_getir kullanın (karar_id: ${no})`);
  });

  test.each(["2024-2196", "2019/10/24", "01.2019/10", "açık rıza 2019", "2016/679 sayılı Tüzük", "2019-2020 yılları", "1 Ocak 2019 - 31 Aralık 2020"])("karar listedeyse ya da numara yoksa not yazilmaz: %s", async (sorgu) => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([kunyeOgesi(2024, 2196, "2024-12-26")]));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu }, d.baglam));
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("karar_id"))).toEqual([]);
  });

  test("yalniz_kurum_verilirse_gövde_bos_ve_yalniz_sira_notu", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([kunyeOgesi(2024, 2196, "2024-12-26")]));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk" }, d.baglam));
    expect(d.bekci.govdeler("kvkk", "ara")).toEqual([{}]);
    expect(z.uyari).not.toContain("filtre_yok_sayildi");
    expect(z.sorgu_yorumu.notlar).toContain(KVKK_SIRA_NOTU);
    expect(z.sorgu_yorumu.notlar).not.toContain(KVKK_ILGI_SIRASI_NOTU);
    expect(z.sorgu_yorumu.notlar).not.toContain(KVKK_ARAMA_NOTU);
    expect(z.sorgu_yorumu.notlar).not.toContain(KVKK_TARIH_NOTU);
    expect(z.sorgu_yorumu.notlar).not.toContain(KVKK_TOPLAM_NOTU); // tavan uyarısı yok: toplam kesin
  });

  test("kayma_uyarili_bos_sonuc_uyariyi_zarfa_tasir_sessiz_yokluk_degil", async () => {
    // Adaptör sorgulu aramada kanıtsız boş bölümü `ayristirma_kaymasi_olasi` ile döner (docs/izinler/kvkk §7): zarf bu uyarıyı gizlemez.
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([], 0, ["ayristirma_kaymasi_olasi"]));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu: "olmayan" }, d.baglam));
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(z.sorgu_yorumu.notlar).toContain(KVKK_ARAMA_NOTU);
  });

  test("bosluk_sorgu_verilmemis_sayilir", async () => {
    const d = duzen();
    await kurumKarariAra({ kurum: "kvkk", sorgu: "   " }, d.baglam);
    expect(d.bekci.govdeler("kvkk", "ara")).toEqual([{}]);
  });

  test("bos_sonuc_sonuc_yok_ve_yokluk_kaniti_degil_notu_sorguda", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([], 0));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu: "olmayan" }, d.baglam));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar).toContain(KVKK_ARAMA_NOTU);
  });

  test("istemci_tarafi_suzme_bos_sayfa_yokluk_kaniti_sayilmaz", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([], 351, ["istemci_tarafi_suzme", "sonuc_tavani_kesildi"]));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", tarih_baslangic: "2010-01-01", tarih_bitis: "2010-12-31" }, d.baglam));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
  });

  test("kaynak_hatasi_zarfa_yansir_kopru_yok_dahil", async () => {
    for (const [sebep, ayrinti] of [
      ["ayristirma", "kopru_yok"],
      ["tls", "kopru_tls"],
      ["zaman_asimi", "kopru_zaman_asimi"],
      ["ayristirma_kaymasi", "liste_bolumu_yok"],
    ] as const) {
      const d = duzen();
      d.bekci.yanit("kvkk", "ara", hata(sebep, ayrinti));
      const z = zarfOku(await kurumKarariAra({ kurum: "kvkk" }, d.baglam));
      expect([z.durum, z.sebep], sebep).toEqual(["kaynak_erisilemedi", sebep]);
      expect(z.sorgu_yorumu.notlar).toContain(`ayrinti.kvkk: ${ayrinti}`);
      expect(z.sorgu_yorumu.notlar).toContain(KVKK_SIRA_NOTU);
    }
  });

  test.each([
    [{ kurum: "kvkk", sayfa: 201 }, /sayfa: kvkk için en çok 200/],
    [{ kurum: "kvkk", sorgu: "a".repeat(201) }, /sorgu: kvkk için en çok 200/],
    [{ kurum: "kvkk", tarih_baslangic: "2024-12-31", tarih_bitis: "2024-01-01" }, /tarih_baslangic: tarih_bitis'ten sonra olamaz/],
    [{ kurum: "kvkk", sayfa: 201, sorgu: "a".repeat(201) }, /sayfa:.*sorgu:/],
  ])("gecersiz_girdi_arac_hatasi_kaynaga_gidilmez %j", async (girdi, beklenen) => {
    const d = duzen();
    expect(hataMetni(await kurumKarariAra(girdi, d.baglam))).toMatch(beklenen);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("sayfa_siniri_kabul_edilir", async () => {
    const d = duzen();
    await kurumKarariAra({ kurum: "kvkk", sayfa: 200, sorgu: "a".repeat(200) }, d.baglam);
    expect(d.bekci.govdeler("kvkk", "ara")).toHaveLength(1);
  });

  test("kvkk_manifesti_aktif_degilse_eski_davranis_kaynak_aktif_degil_bekciye_gidilmez", async () => {
    for (const durum of ["olculecek", "izin_bekliyor", "kapali"]) {
      const d = duzen(durum);
      const z = zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu: "açık rıza" }, d.baglam));
      expect([z.durum, z.sebep, z.kapsam_notu], durum).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil", null]);
      expect(z.sorgu_yorumu.notlar).toEqual([expect.stringMatching(/^bağlı kurumlar: (?!.*kvkk)/)]);
      expect(d.bekci.cagrilar).toEqual([]);
    }
  });

  // Tur 31: tam ad, harf büyüklüğü ve Türkçe harf farkı kabul edilir; eşleme kapalı tablodur.
  test("kurum_adinin_tam_ve_buyuk_harfli_yazimi_kvkk_ye_baglanir_ve_notta_soylenir", async () => {
    for (const kurum of ["KVKK", "Kvkk", " kvkk", "Kişisel Verileri Koruma Kurulu"]) {
      const d = duzen();
      d.bekci.yanit("kvkk", "ara", arama([kunyeOgesi(2024, 2196, "2024-12-26")]));
      const z = zarfOku(await kurumKarariAra({ kurum }, d.baglam));
      expect([z.durum, z.kaynak, z.sorgu], kurum).toEqual(["sonuc_var", "kvkk", { kurum }]);
      expect(z.sorgu_yorumu.notlar, kurum).toContain(`kurum: «${kurum.trim()}» → kvkk`);
    }
  });

  test("kvkk_kisa_adiyla_yazilinca_esleme_notu_yoktur", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", arama([kunyeOgesi(2024, 2196, "2024-12-26")]));
    const z = zarfOku(await kurumKarariAra({ kurum: "kvkk" }, d.baglam));
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("→");
  });

  test("kvkk_getir_tam_adla_da_acar", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", { tamam: true, veri: await belge("Örnek karar metni.") });
    const z = zarfOku(await kurumKarariGetir({ kurum: "KVKK", karar_id: "2024/2196" }, d.baglam));
    expect([z.durum, z.sorgu["kurum"]]).toEqual(["sonuc_var", "KVKK"]);
    expect(z.sorgu_yorumu.notlar).toContain("kurum: «KVKK» → kvkk");
  });

  test("taninmayan_ad_bagli_kurumlari_gorur_kapali_kaynak_tam_adla_da_bulunur", async () => {
    const d = duzen();
    for (const kurum of ["kvk", "BDDK"]) {
      const z = zarfOku(await kurumKarariAra({ kurum }, d.baglam));
      expect([z.durum, z.sebep, z.kapsam_notu], kurum).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil", null]);
      expect(z.sorgu_yorumu.notlar).toEqual([expect.stringMatching(/^bağlı kurumlar: /)]);
    }
    for (const kurum of ["gib", "GİB"]) {
      const gib = zarfOku(await kurumKarariAra({ kurum }, d.baglam));
      expect([gib.sebep, gib.kapsam_notu, gib.kaynak], kurum).toEqual(["izin_bekliyor", "kaynak_kapali", "gib"]);
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

// ========================================================================================================================
// Kısa sözle yeniden arama ve ilgi sırası (Tur 6 V)
// ========================================================================================================================

type SahteKarar = { no: string; tarih: string; konu: string; metin: string };

/** Canlı sitenin araması (ölçüm: 23 Aralık 2026): yazılanı bitişik ve yazıldığı sırayla, sözcük başından arar; büyük/küçük harf fark etmez. Sayfada 10 karar. Yanıtı GERÇEK adaptör okur. */
class SahteSite {
  constructor(readonly kararlar: SahteKarar[]) {}
  bul(soz: string): SahteKarar[] {
    return this.kararlar.filter((k) => ` ${trKucuk(`${k.konu} ${k.metin}`)}`.includes(` ${trKucuk(soz)}`));
  }
  sayfa(adres: URL): string {
    const q = adres.searchParams.get("q");
    const bulunan = q === null ? this.kararlar : this.bul(q);
    const no = Number(adres.searchParams.get("page") ?? "1");
    const son = Math.ceil(bulunan.length / 10);
    const ogeler = bulunan.slice((no - 1) * 10, no * 10).map((k) => {
      const baslik = `&quot;${k.konu}” hakkında Kişisel Verileri Koruma Kurulunun ${k.tarih.split("-").reverse().join("/")} tarihli ve ${k.no} sayılı Karar Özeti`;
      return `<div class="members__item"><h2>${baslik}</h2><a href="https://www.kvkk.gov.tr/Icerik/${k.no.slice(5)}/${k.no.replace("/", "-")}" class="read-more">Devamını Gör</a></div>`;
    });
    const sonSayfa = new URL(adres);
    sonSayfa.searchParams.set("page", String(son));
    const sayfalama = son > 1 ? `<ul class="pagination"><li class="page-item"><a title="Son Sayfa" href="${sonSayfa.href.replaceAll("&", "&amp;")}">»</a></li></ul>` : "";
    return `<html><body><section class="members">${ogeler.join("")}</section>${sayfalama}</body></html>`;
  }
  yanit: Yanitlayici = async (istek) => {
    const { istemci } = istemciYap("kvkk", (i) => html(this.sayfa(new URL(i.url))));
    try {
      return { tamam: true, veri: await ara(istemci, istek.govde as Record<string, unknown>) };
    } catch (e) {
      if (e instanceof AdaptorHatasi) return hata(e.sebep, e.ayrinti ?? undefined);
      throw e;
    }
  };
}

/** İki konuyu da taşıyan iki doğru karar; ikisi de eskidir, tarih sırasında sona düşerler. */
const IKI_KONULU = ["Kameraların işyeri soyunma odasına yerleştirilmesi", "İşyerinde kamera ile çalışanların izlenmesi"] as const;

/** Ölçüm tablosundaki sayıları veren uydurma kararlar; her karar öncekinden bir gün yenidir. */
function tabloKararlari(): SahteKarar[] {
  const kararlar: SahteKarar[] = [];
  const koy = (adet: number, konu: string, metin = ""): void => {
    for (let i = 0; i < adet; i += 1) {
      const n = kararlar.length + 1;
      kararlar.push({ no: `2024/${n}`, tarih: new Date(Date.UTC(2024, 0, n)).toISOString().slice(0, 10), konu: adet === 1 ? konu : `${konu} (${i + 1})`, metin });
    }
  };
  koy(1, IKI_KONULU[0]);
  koy(12, "Personelin özlük dosyasının paylaşılması", "işyeri dosyası");
  koy(1, IKI_KONULU[1]);
  koy(6, "Site yönetiminin görüntüleri yayması", "kamera kaydı izletildi");
  koy(15, "Güvenlik amacıyla izleme", "kamera sayısı");
  koy(19, "Personel devam çizelgesi", "işyeri girişi");
  koy(55, "Bir veri ihlali bildirimine istinaden yürütülen inceleme");
  koy(60, "Sistemlere yetkisiz erişim", "veri ihlali yaşandı");
  koy(33, "Bildirimin gecikmesi", "72 saat aşıldı");
  koy(3, "İnternet sitesindeki çerezler");
  koy(55, "Hizmetin açık rıza şartına bağlanması");
  koy(14, "Aydınlatma yükümlülüğünün yerine getirilmemesi");
  koy(4, "Yurt dışına veri aktarımı");
  koy(12, "Bankanın hesap özetini başkasına göndermesi");
  koy(2, "Eski müşteri verisinin saklanması");
  koy(25, "Veri güvenliğinin sağlanamaması");
  koy(11, "Üyelik bilgilerinin kullanılması", "meşru menfaat dengesi");
  return kararlar;
}

const siteli = (kararlar: SahteKarar[] = tabloKararlari()): Duzen & { site: SahteSite } => {
  const d = duzen();
  const site = new SahteSite(kararlar);
  d.bekci.yanit("kvkk", "ara", site.yanit);
  return { ...d, site };
};
const aranan = (d: Duzen): unknown[] => d.bekci.govdeler("kvkk", "ara").map((g) => g["sorgu"]);
const konular = (z: Zarf): (string | null)[] => z.sonuclar.map((s) => (s.tip === "karar" ? s.daire : null));
const kimlikler = (z: Zarf): string[] => z.sonuclar.map((s) => (s.tip === "karar" ? s.kimlik : ""));
const notMetni = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const kvkkAra = async (d: Duzen, girdi: Record<string, unknown>): Promise<Zarf> => zarfOku(await kurumKarariAra({ kurum: "kvkk", ...girdi }, d.baglam));

/** Elle ilerletilen saat; bütçe zamanlayıcısı hiç çalmaz (süre yalnız `simdi` ile ölçülür). */
const elSaati = () => {
  const s = { t: Date.UTC(2026, 11, 23, 9), simdi: () => s.t, bekle: () => new Promise<void>(() => undefined) };
  return s;
};

describe("kurum_karari_ara (kvkk): kısa sözle yeniden arama", () => {
  test("sahte_site_canli_olcum_tablosunu_verir", async () => {
    const d = siteli();
    for (const [sorgu, toplam, altSinir] of [
      ["kamera kaydı", 6, false],
      ["KAMERA KAYDI", 6, false],
      ["kamera kayd", 6, false],
      ["kaydı kamera", 0, false],
      ["kamera", 21, true],
      ["işyeri", 31, true],
      ["kamera işyeri", 0, false],
      ["kamera kaydı işyeri", 0, false],
      ["veri ihlali", 111, true],
      ["72 saat", 31, true],
      ["veri ihlali bildirimi", 51, true],
      ["veri ihlali bildirimi 72 saat", 0, false],
      ["aydınlatma yükümlülüğü açık rıza", 0, false],
      ["banka müşteri verisi", 0, false],
      ["çerez", 3, false],
      ["açık rıza", 51, true],
      ["yurt dışına veri aktarımı", 4, false],
    ] as const) {
      const y = await d.site.yanit({ kaynak: "kvkk", islem: "ara", govde: { sorgu }, anahtar: "" });
      expect(y, sorgu).toMatchObject({ tamam: true, veri: { toplam, uyarilar: altSinir ? ["sonuc_tavani_kesildi"] : toplam === 0 ? ["ayristirma_kaymasi_olasi"] : [] } });
    }
  });

  test("kamera_isyeri_bos_donunce_iki_sozcuk_ayri_ayri_aranir_iki_konulu_kararlar_basta", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera", "işyeri"]);
    expect(z.durum).toBe("sonuc_var");
    expect(konular(z).slice(0, 2)).toEqual([IKI_KONULU[1], IKI_KONULU[0]]); // ikisi de iki konuyu taşır: yeni olan önce
    // İki sayfanın bütün kararları bir kez gelir: hiçbiri düşmez, ikisinde de çıkan yinelenmez.
    const beklenen = new Set(["kamera", "işyeri"].flatMap((s) => d.site.bul(s).slice(0, 10)).map((k) => `kvkk:${k.no.replace("/", "-")}`));
    expect(kimlikler(z).toSorted()).toEqual([...beklenen].toSorted());
    expect(z.sorgu).toEqual({ kurum: "kvkk", sorgu: "kamera işyeri" });
  });

  test("kisa_soz_sonuc_verince_uyari_ve_not_dogruyu_soyler", async () => {
    const z = await kvkkAra(siteli(), { sorgu: "kamera işyeri" });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(z.uyari).not.toContain("ayristirma_kaymasi_olasi"); // site sonuç verdi, sayfa okundu: ayrıştırma sağlam
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(notMetni(z)).toContain("bitişik ve yazıldığı sırayla arar");
    expect(notMetni(z)).toContain("«kamera işyeri» sonuç vermedi");
    expect(notMetni(z)).toContain("«kamera» (en az 21 karar), «işyeri» (en az 31 karar)");
    expect(notMetni(z)).not.toContain("ölçülmedi");
  });

  test("toplamin_hangi_sozun_oldugu_notta_yazar", async () => {
    const iki = await kvkkAra(siteli(), { sorgu: "kamera işyeri" });
    expect(iki.toplam).toBe(21 + 31);
    expect(iki.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "tamam", sebep: null, toplam: 52 }]);
    expect(notMetni(iki)).toContain("toplam bu sözlerin toplamıdır");
    expect(notMetni(iki)).toContain("Sonraki sayfa için sorguya yalnız «kamera» ya da «işyeri» yazın");
    expect(iki.sorgu_yorumu.notlar).not.toContain(KVKK_TOPLAM_NOTU); // «gerçek sayı daha fazladır» iki aramanın toplamı için doğru olmayabilir

    const tek = await kvkkAra(siteli(), { sorgu: "çerez kararı" });
    expect(tek.toplam).toBe(3);
    expect(notMetni(tek)).toContain("«çerez» (3 karar)");
    expect(notMetni(tek)).toContain("toplam «çerez» sözünündür");
  });

  test.each([
    ["kamera kaydı işyeri", ["kamera kaydı", "işyeri"]],
    ["aydınlatma yükümlülüğü açık rıza", ["aydınlatma yükümlülüğü", "açık rıza"]],
    ["veri ihlali bildirimi 72 saat", ["veri ihlali bildirimi", "72 saat"]],
    ["banka müşteri verisi", ["banka", "müşteri verisi"]],
  ])("canlida_bos_donen_sorgu_bitisik_parcalarla_sonuc_verir %s", async (sorgu, parcalar) => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu });
    expect(aranan(d)).toEqual([sorgu, ...parcalar]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(z.uyari).not.toContain("ayristirma_kaymasi_olasi");
  });

  test.each<[string, string[]]>([
    // İki sözcük: ikisi ayrı ayrı.
    ["kamera işyeri", ["kamera", "işyeri"]],
    ["kaydı kamera", ["kaydı", "kamera"]],
    ["KAMERA İŞYERİ", ["KAMERA", "İŞYERİ"]],
    // Üç ve daha çok sözcük: iki parça; iyelik ekiyle biten tamlama ortasından bölünmez.
    ["işyeri kamera kaydı", ["işyeri", "kamera kaydı"]],
    ["okul öğrenci fotoğrafı", ["okul", "öğrenci fotoğrafı"]],
    ["banka veri ihlali bildirimi", ["banka", "veri ihlali bildirimi"]],
    ["apartman yönetimi borç listesi ilan", ["apartman yönetimi", "borç listesi ilan"]],
    ["biyometrik veri işyeri giriş", ["biyometrik veri", "işyeri giriş"]],
    ["kredi notu sorgulama banka", ["kredi notu", "sorgulama banka"]],
    ["icra takibi avukat telefon numarası", ["icra takibi", "avukat telefon numarası"]],
        ["yüz tanıma sistemi mesai", ["yüz tanıma sistemi", "mesai"]],
    ["eski çalışan e-posta hesabı", ["eski çalışan", "e-posta hesabı"]],
    ["veri silme talebi reddedilmesi", ["silme talebi reddedilmesi", "silme talebi", "reddedilmesi"]],
    ["KVKK veri ihlali bildirimi süresi", ["veri ihlali", "bildirimi süresi"]], // en çok üç sözcük
    // İki istek sorgunun iki yarısına gider; yan yana yazılmış ayrı konular bir yarıda birleşebilir (`apartman kamera`).
    ["apartman kamera komşu", ["apartman kamera", "komşu"]],
    ["kargo teslimat kimlik fotokopisi", ["kargo teslimat", "kimlik fotokopisi"]],
    ["işe alım özgeçmiş saklama süresi", ["işe alım özgeçmiş", "saklama süresi"]],
    ["hastane hasta bilgisi sızıntı", ["hastane hasta bilgisi", "sızıntı"]],
    // Sıfat ve ardındakine bağlı sözcük adından ayrılmaz: «açık | rıza», «kamera idari | para cezası», «kredi | kartı» diye bölünmez.
    ["çerez açık rıza", ["çerez", "açık rıza"]],
    ["açık rıza çerez", ["açık rıza", "çerez"]],
    ["yurt dışına aktarım", ["yurt dışına", "aktarım"]],
    ["aydınlatma metni açık rıza ayrı ayrı", ["aydınlatma metni", "açık rıza"]],
    ["kamera idari para cezası", ["kamera", "idari para cezası"]],
    ["idari para cezası kamera", ["idari para cezası", "kamera"]],
    ["açık rıza idari para cezası", ["açık rıza", "idari para cezası"]],
    ["banka kredi kartı ekstresi", ["banka", "kredi kartı ekstresi"]],
    ["ticari elektronik ileti onayı", ["ticari elektronik ileti", "onayı"]],
    ["adli sicil kaydı işveren", ["adli sicil kaydı", "işveren"]],
    ["banka hukuki yükümlülük", ["banka", "hukuki yükümlülük"]],
    ["hastane tıbbi kayıt", ["hastane", "tıbbi kayıt"]],
    ["banka resmi yazışma", ["banka", "resmi yazışma"]],
    ["veri ihlali yetkisiz erişim", ["veri ihlali", "yetkisiz erişim"]],
    ["siyasi parti SMS", ["siyasi parti", "SMS"]],
    ["kanuni temsilci rızası", ["kanuni temsilci", "rızası"]],
    ["öğrenci not bilgisi", ["öğrenci", "not bilgisi"]],
    ["kamera NOT işyeri", ["kamera", "işyeri"]], // arama işleci
    // Düzeltme turu 2, I-3: tamlama sözcük biçiminden çözülmez; konunun genel sözcüğü (`sonucu`, `borcu`, `numarasının`) tek başına kalmaz, sıfatlar kapalı listedir (`taksi`, `nakli` sıfat değildir).
    ["test sonucu avukat", ["test sonucu", "avukat"]],
    ["aidat borcu whatsapp grubu", ["aidat borcu", "whatsapp grubu"]],
    ["kira borcu ihtar SMS", ["kira borcu", "ihtar SMS"]],
    ["sınav sonucu ilan", ["sınav sonucu", "ilan"]],
    ["işveren aidat borcu", ["işveren", "aidat borcu"]],
    ["hastane tahlil sonucu", ["hastane", "tahlil sonucu"]],
    ["aidat borcu işveren", ["aidat borcu", "işveren"]],
    ["öğrenci devamsızlık kaydı", ["öğrenci", "devamsızlık kaydı"]],
    ["test sonucu", ["test"]],
    ["taksi kamera kaydı", ["taksi", "kamera kaydı"]],
    ["organ nakli hasta bilgisi", ["organ nakli", "hasta bilgisi"]],
    ["iş yerinde kamera", ["iş yerinde", "kamera"]],
    ["iş akdi WhatsApp yazışması", ["iş akdi", "WhatsApp yazışması"]],
    ["icra dosyası borçlu akrabası arama", ["icra dosyası", "borçlu akrabası arama"]],
    ["eski eş tapu kaydı sorgulama", ["tapu kaydı", "sorgulama"]],
    ["inceleme raporu işveren", ["inceleme raporu", "işveren"]],
    ["müşteri şikayeti forum sitesi", ["müşteri şikayeti", "forum sitesi"]],
    // Düzeltme turu 3, I-4: sık `-lı` sıfatları (`gizli`) ardındaki addan ayrılmaz ve tek başına aranmaz; öbür `-lı` sözcükler yansızdır, `nakli` ve `aslı` iyelikli addır.
    ["gizli kamera otel", ["gizli kamera", "otel"]],
    ["toplu SMS dernek", ["toplu SMS", "dernek"]],
    ["yazılı sınav okul", ["yazılı sınav", "okul"]],
    ["kabin gizli kamera", ["kabin", "gizli kamera"]],
    ["böbrek nakli hasta", ["böbrek nakli", "hasta"]],
    ["açık rıza metni", ["açık rıza", "metni"]],
    ["KVKK gizli kamera", ["gizli kamera", "kamera"]],
    ["kamera gizli", ["kamera"]],
    ["reklam içerikli mesaj", ["reklam içerikli", "mesaj"]],
    ["yabancı uyruklu hasta pasaport", ["yabancı uyruklu", "hasta pasaport"]],
    ["kayıtlı elektronik posta tebligat", ["kayıtlı elektronik posta", "tebligat"]],
    ["hükümlü telefon kaydı", ["hükümlü", "telefon kaydı"]],
    ["kimlik aslı noter", ["kimlik aslı", "noter"]],
    ["uzaktan eğitim kamera", ["uzaktan eğitim", "kamera"]],
    // `biyometrik` gibi tek başına da konu söyleyen sıfatlar bağlıdır ama aranır.
    ["KVKK otomatik karar", ["otomatik"]],
    ["otomatik karar verme itiraz", ["otomatik", "verme itiraz"]],
    ["çevrimiçi, finansal, psikolojik, uzaktan", ["çevrimiçi", "finansal", "psikolojik", "uzaktan"]],
    ["emekli maaş bilgisi", ["emekli", "maaş bilgisi"]],
    // Kurul başlığı gibi, çekimli tamlama.
    ["aydınlatma yükümlülüğünün yerine getirilmemesi", ["aydınlatma yükümlülüğünün", "yerine getirilmemesi"]],
    ["telefon numarasının izinsiz paylaşılması", ["telefon numarasının", "izinsiz paylaşılması"]],
    ["kimlik bilgilerinin ele geçirilmesi", ["kimlik bilgilerinin", "ele geçirilmesi"]],
    ["aidat borçlarının ilan edilmesi", ["aidat borçlarının", "ilan edilmesi"]],
    ["silme talebinin yerine getirilmemesi", ["silme talebinin", "yerine getirilmemesi"]],
    ["reklam amaçlı SMS gönderilmesi", ["reklam amaçlı", "SMS gönderilmesi"]],
    ["borç bilgisinin üçüncü kişiye açıklanması", ["borç bilgisinin", "üçüncü kişiye açıklanması"]],
    ["ses kaydının paylaşılması", ["ses kaydının", "paylaşılması"]],
    ["iş akdinin feshinde kamera kaydı", ["iş akdinin feshinde", "kamera kaydı"]],
    ["başvurunun süresinde cevaplanmaması", ["başvurunun", "süresinde cevaplanmaması"]],
    ["işten çıkarılan çalışan e-posta yönlendirme", ["işten çıkarılan çalışan", "e-posta yönlendirme"]],
    // Bağlaç ve noktalama böler.
    ["işyerinde kamera ile izleme", ["işyerinde kamera", "izleme"]],
    ["açık rıza ve işyerinde çalışanların kamera kaydı", ["açık rıza", "kamera kaydı"]],
    ['"kamera kaydı" işyeri', ["kamera kaydı", "işyeri"]],
    ["+kamera +işyeri", ["kamera", "işyeri"]],
    ["kamera, işyeri, çalışan", ["kamera", "işyeri", "çalışan"]],
    ["özel nitelikli kişisel verilerin açık rıza olmadan işlenmesi", ["özel nitelikli", "açık rıza"]],
    // Bir şey ayırt etmeyen sözcük aranmaz; ondan kalan kısa söz önce bütün olarak, sonuç vermezse sözcükleriyle aranır.
    ["kvkk kamera", ["kamera"]],
    ["kamera kaydı kararı", ["kamera kaydı", "kamera", "kaydı"]],
    ["Kişisel Verileri Koruma Kurulu kararları kamera", ["kamera"]],
    ["kişisel verilerin yurt dışına aktarılması", ["yurt dışına", "aktarılması"]],
    ["özel nitelikli kişisel veri", ["özel nitelikli", "nitelikli"]],
    ["sağlık verisi", ["sağlık"]],
    ["kamera 2024", ["kamera"]],
    ["b kamera", ["kamera"]],
    ["kan grubu", ["grubu"]], // site sözcük başından arar: «kan» her karardaki «kanun»u bulur
    ["kamera kurulumu", ["kamera", "kurulumu"]], // «kurul» değildir
    ["veri ve kamera kaydı işyeri", ["kamera kaydı", "işyeri"]],
    ["veri ve okul kamera kaydı ses kaydı", ["okul kamera kaydı", "ses kaydı"]],
    ["kamera işyeri kararı", ["kamera işyeri", "kamera", "işyeri"]],
    ["KVKK'nın kamera kararı", ["kamera"]],
    ["kanun kamera", ["kamera"]],
    ["kanuna aykırı kamera", ["kamera"]],
    ["KVKK kapsamında kamera", ["kamera"]],
    ["WhatsApp üzerinden sağlık verisi paylaşımı", ["WhatsApp", "sağlık verisi paylaşımı"]],
    ["KVKK idari para cezası", ["idari para cezası"]],
    ["idari para cezası 2023 kamera", ["idari para cezası", "kamera"]],
    ["reklam amacıyla SMS", ["reklam", "SMS"]],
    ["banka hukuka aykırı erişim", ["banka", "erişim"]],
    ["kamera karar özeti", ["kamera"]],
    ["banka kamera özeti", ["banka kamera", "banka", "kamera"]],
    ["Kurum kararları kamu kurumu çerez", ["kamu kurumu", "çerez"]],
    ["mahkeme inceleme kamera", ["mahkeme inceleme", "kamera"]],
    // Kanunun ve kurumun adı yalnız ad olarak geçerken atılır.
    ["Kişisel Verileri Koruma Kurumu bildirimi", ["bildirimi"]],
    ["KVK Kurumu bildirimi", ["bildirimi"]],
    ["Veri Koruma Kurulu kamera", ["kamera"]],
    ["veri koruma görevlisi banka", ["veri koruma görevlisi", "banka"]],
    ["kişisel verilerin işlenmesi ilkeleri", ["ilkeleri"]],
    ["kişisel veri işleme şartları avukat", ["avukat"]],
    ["ilgili kişisel verilerin korunması kamera", ["kamera"]],
    // Madde göndermesi ve yıl aranmaz; süre ve karar numarası aranır.
    ["meşru menfaat 5/2-f", ["meşru menfaat", "menfaat"]],
    ["KVKK 12 veri güvenliği", ["veri güvenliği", "güvenliği"]],
    ["kvkk m12 kamera", ["kamera"]],
    ["m. 5/2-(c) ve (f) meşru menfaat", ["meşru menfaat", "menfaat"]],
    ["5 inci maddesinin ikinci fıkrası açık rıza", ["açık rıza", "rıza"]],
    ["uyuşturucu madde testi", ["uyuşturucu", "testi"]],
    ["2023 yılı veri ihlali", ["veri ihlali", "ihlali"]],
    ["KVKK 72 saat bildirim", ["72 saat", "bildirim"]],
    ["madde 12 72 saat bildirim", ["72 saat", "bildirim"]],
    ["KVKK 10 aydınlatma metni", ["aydınlatma metni", "aydınlatma", "metni"]], // «ay» süre değildir
    ["2024/1899 kamera", ["2024/1899", "kamera"]],
    // Kanun'un terimi bölünmez; her kararda geçtiğinden yalnız başka konu yoksa aranır.
    ["KVKK ilgili  kişi", ["ilgili kişi"]],
    ["KVKK ilgili kişi başvurusu", ["başvurusu"]],
    ["ilgili kişi kamera", ["kamera"]],
    ["İlgili Kişinin silme talebi sosyal medya", ["silme talebi", "sosyal medya"]],
    ["ilgili kişi başvurusu", ["başvurusu"]],
    ["ilgili kişisel veri kamera", ["kamera"]],
    ["kamera ile ilgili kararlar", ["kamera"]],
    ["emsal kararlar kamera", ["kamera"]],
    ["örnek karar çerez", ["çerez"]],
    ["veri sorumlusu kamera", ["kamera"]],
    ["veri sorumlusu veri işleyen ayrımı", ["veri işleyen ayrımı", "veri işleyen", "ayrımı"]],
    ["banka müşteri bilgileri üçüncü kişi", ["banka müşteri bilgileri", "üçüncü kişi"]],
    ["üçüncü taraf çerez banka", ["üçüncü taraf çerez", "banka"]],
    // Aranacak söz kalmaz.
    ["kişisel veri", []],
    ["kvkk kurul kararı", []],
    ["ve ile", []],
    ["veri 72", []],
    // Tek sözcük bölünmez; tırnağı ve noktalaması da ek istek doğurmaz.
    ["kamera", []],
    ['"kamera"', []],
    ["2024/1899", []],
    ["", []],
    ["ilgili kişi", []],
    ["kamera kamera", ["kamera"]],
  ])("kisa_sozler %s", (sorgu, beklenen) => {
    expect(kisaSozler(sorgu)).toEqual(beklenen);
  });

  // Listeler kapalıdır: her sözcüğü burada tutulur, çıkarılırsa düşer.
  const ARDINA_BAGLI = "açık özel yurt meşru eski yeni ayrı aynı sosyal yüz idari hukuki adli askeri cezai dini fiili kanuni maddi mali manevi medeni milli resmi siyasi tıbbi ticari kredi biyometrik genetik elektronik dijital mobil 72 akıllı canlı gizli kapalı kayıtlı sesli toplu yazılı gerekçeli görüntülü hatalı imzalı kameralı reçeteli rızalı sözleşmeli süreli şifreli çevrimiçi finansal geçici otomatik psikolojik uzaktan";
  const DAR_UNLUYLE_BITEN_AD = "veri işyeri müşteri bilgi mesai başvuru kamu kapı komşu konu sayı sızıntı soru tapu tedavi toplantı vergi yazı üçüncü_kişi öğrenci davalı sigortalı şüpheli yetkili alacaklı borçlu emekli engelli hükümlü yaşlı uyruklu amaçlı ücretli";
  /** `-lı` ve `-cı` kalıplarına benzeyen iyelikli adlar. */
  const IYELIKLI_AD = "nakli şekli aklı aslı nesli katli oğlu ihlali okulu profili borcu sonucu süreci amacı ihtiyacı inancı ilacı suçu gücü";
  const YALNIZ_ARANMAZ = "veri verisi kurumu işleme işlenme sonucu sonuçları amacı amaçları bilgi bilgisi bilgilerinin inceleme incelemesi şikayeti emsal örnek amaçlı hukuka teknik açık özel yurt meşru eski yeni ayrı aynı sosyal yüz idari hukuki 72 akıllı canlı gizli kapalı kayıtlı sesli toplu yazılı gerekçeli görüntülü hatalı imzalı kameralı reçeteli rızalı sözleşmeli süreli şifreli geçici";
  test("kapali_listeler", () => {
    for (const s of ARDINA_BAGLI.split(" ")) expect(kisaSozler(`banka ${s} yazışma`), s).toEqual(["banka", `${s} yazışma`]);
    for (const s of DAR_UNLUYLE_BITEN_AD.split(" ").map((x) => x.replace("_", " "))) expect(kisaSozler(`banka okul ${s} avukat`), s).toEqual(["banka okul", `${s} avukat`]);
    for (const s of IYELIKLI_AD.split(" ")) expect(kisaSozler(`banka okul ${s} avukat`), s).toEqual([`banka okul ${s}`, "avukat"]);
    for (const s of YALNIZ_ARANMAZ.split(" ")) expect(kisaSozler(`kamera, ${s}`), s).toEqual(["kamera"]);
  });

  // Düzeltme turu 1, I-1: kanunun ve kurumun adı ile madde göndermesi ek istekleri tüketmez.
  test.each<[string, string, number]>([
    ["KVKK madde 12 veri güvenliği", "veri güvenliği", 21], // sitede 25 karar, 3 sayfa: alt sınır 21
    ["KVKK md. 12 veri güvenliği", "veri güvenliği", 21],
    ["KVKK 5/2-f meşru menfaat", "meşru menfaat", 11],
    ["kişisel verilerin korunması kamera", "kamera", 21],
    ["kişisel verilerin işlenmesi kamera", "kamera", 21],
    ["Kişisel Verileri Koruma Kurumu kamera", "kamera", 21],
  ])("kanun_kurum_adi_ve_madde_gondermesi_aranmaz_asil_kavram_aranir %s", async (sorgu, kavram, toplam) => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu });
    expect(aranan(d)).toEqual([sorgu, kavram]); // ilk istek yazıldığı gibi gider
    expect([z.durum, z.toplam]).toEqual(["sonuc_var", toplam]);
  });

  test.each([
    "KVKK madde 12",
    "KVKK 12/5",
    "6698 sayılı Kanun'un 5. maddesinin 2. fıkrasının (f) bendi",
    "Kişisel Verilerin Korunması Kanunu m. 5/2-f",
    "Kişisel Verileri Koruma Kurumu",
    "kişisel verilerin işlenmesi",
  ])("ayirt_eden_soz_kalmazsa_ek_istek_yok_bugunku_yanit %s", async (sorgu) => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu });
    expect(aranan(d)).toEqual([sorgu]);
    expect([z.durum, z.toplam, z.uyari]).toEqual(["sonuc_yok", 0, ["ayristirma_kaymasi_olasi"]]);
    expect(notMetni(z)).toContain("Daha kısa sözle yeniden arayın");
  });

  /** Her karar özetinde geçen sözcükler (sayı ve tek harf dışında): yalnız bunlardan oluşan söz bir şey ayırt etmez. */
  const HER_KARARDA = /^(?:kvkk?|6698|sayılı|kişisel|veri|verilerin|verileri|koruma|korunması|kurumu?|kurulu?|kurumun|kanunu?|karar|kararı|kararları|madde|maddesi|maddesinin|md|m|fıkra|fıkrasının|bendi|nci|işleme|işlenmesi|hukuka|aykırı|ilgili|kişi|kişinin|sorumlusu|teknik|idari|inceleme|\p{N}+(?:\/\p{N}+)*|\p{L})$/u;
  test.each<[string, string]>([
    ["KVKK madde 12 veri güvenliği", "veri güvenliği"],
    ["KVKK md. 12 veri güvenliği", "veri güvenliği"],
    ["KVKK 5/2-f meşru menfaat", "meşru menfaat"],
    ["kişisel verilerin korunması kamera", "kamera"],
    ["kişisel verilerin işlenmesi kamera", "kamera"],
    ["Kişisel Verileri Koruma Kurumu kamera", "kamera"],
    ["KVKK m.12 teknik ve idari tedbirler", "idari tedbirler"],
    ["KVKK m. 5/2-f meşru menfaat işveren", "meşru menfaat"],
    ["KVKK 12/5 veri ihlali bildirimi", "veri ihlali"],
    ["KVKK'nın 12. maddesi veri ihlali", "veri ihlali"],
    ["KVKK 6. madde sağlık verisi hastane", "sağlık verisi"],
    ["6698 sayılı Kanun madde 10 aydınlatma yükümlülüğü", "aydınlatma yükümlülüğü"],
    ["6698 sayılı Kanun'un 5. maddesinin 2. fıkrasının (f) bendi meşru menfaat", "meşru menfaat"],
    ["KVKK 11. madde silme talebi arama motoru", "silme talebi"],
    ["KVKK 18 idari para cezası banka", "idari para cezası"],
    ["KVKK madde 9 yurt dışına aktarım", "yurt dışına"],
    ["madde 6 biyometrik veri spor salonu", "biyometrik veri"],
    ["KVKK 12 nci madde yetkisiz erişim", "yetkisiz erişim"],
    ["Kişisel Verileri Koruma Kurulu kararı apartman yönetimi kamera", "apartman yönetimi"],
    ["Kişisel Verilerin Korunması Kanunu işyeri kamera kaydı", "kamera kaydı"],
    ["KVK Kurulu hastane sağlık verisi", "sağlık verisi"],
    ["KVKK kurul kararı çalışan e-posta denetimi", "e-posta denetimi"],
    ["kişisel veri işleme şartları avukat", "avukat"],
    ["kişisel verilerin hukuka aykırı işlenmesi okul", "okul"],
    ["kişisel verilerin üçüncü kişilerle paylaşılması banka", "banka"],
    ["Kurum kararları çerez politikası", "çerez politikası"],
    ["veri sorumlusu banka ilgili kişi başvurusu", "banka"],
    ["ilgili kişinin silme talebi sosyal medya", "silme talebi"],
    ["veri sorumluları sicili kayıt yükümlülüğü", "veri sorumluları sicili"],
    ["hastane hasta kayıtları yetkisiz erişim", "yetkisiz erişim"],
    ["e-ticaret sitesi çerez açık rıza", "e-ticaret sitesi"],
    ["işyeri yüz tanıma mesai takibi", "mesai takibi"],
    ["okul öğrenci fotoğrafı sosyal medya paylaşımı", "sosyal medya paylaşımı"],
    ["kargo şirketi telefon numarası paylaşımı", "telefon numarası paylaşımı"],
    ["sigorta şirketi sağlık raporu açık rıza", "açık rıza"],
    ["otel kimlik fotokopisi", "kimlik fotokopisi"],
    ["site yönetimi güvenlik kamerası görüntüleri", "güvenlik kamerası görüntüleri"],
    ["açık rıza olmadan reklam SMS", "açık rıza"],
    ["iş başvurusu özgeçmiş saklama süresi", "iş başvurusu"],
    ["2023 yılı veri ihlali kararları e-ticaret", "veri ihlali"],
    // İncelemede asıl konusu aranmayanlar (V-inceleme.md, I-1 ve I-2)
    ["kamera idari para cezası", "kamera"],
    ["açık rıza idari para cezası", "açık rıza"],
    ["idari para cezası kamera", "kamera"],
    ["çerez idari para cezası", "çerez"],
    ["aydınlatma yükümlülüğü idari para cezası", "aydınlatma yükümlülüğü"],
    ["ilgili kişi kamera", "kamera"],
    ["ilgili kişi açık rıza", "açık rıza"],
    ["banka kredi kartı ekstresi", "kredi kartı ekstresi"],
    ["kişisel verilerin hukuka aykırı işlenmesi kamera", "kamera"],
  ])("gercekci_sorguda_asil_kavram_aranir_ayirt_etmeyen_soz_aranmaz %s", async (sorgu, kavram) => {
    const d = siteli([]); // hiçbir söz sonuç vermez: en çok istek bu hâlde gider
    await kvkkAra(d, { sorgu });
    const ek = aranan(d).slice(1) as string[];
    expect(ek).toContain(kavram);
    expect(ek.length).toBeLessThanOrEqual(2);
    for (const soz of ek) expect(soz.split(/\s+/).every((s) => HER_KARARDA.test(trKucuk(s))), soz).toBe(false);
  });

  test("ayrisik_harfli_sorgu_sozcuk_ortasindan_bolunmez", () => {
    expect(kisaSozler("kamera işyeri".normalize("NFD"))).toEqual(["kamera işyeri", "kamera", "işyeri"]);
  });

  test("parca_en_cok_uc_sozcuktur", () => {
    for (const s of kisaSozler("okul öğrenci fotoğrafı paylaşımı sosyal medya hesabı izin yönetmelik ihtar")) expect(s.split(" ").length).toBeLessThanOrEqual(3);
  });

  test("daha_uzun_soz_sonuc_verince_sozcukleri_ayrica_aranmaz", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera kaydı kararı" });
    expect(aranan(d)).toEqual(["kamera kaydı kararı", "kamera kaydı"]);
    expect([z.toplam, z.sonuclar.length]).toEqual([6, 6]);
    expect(notMetni(z)).not.toContain("aranmadı");

    const bos = siteli();
    const y = await kvkkAra(bos, { sorgu: "kamera işyeri kararı" });
    expect(aranan(bos)).toEqual(["kamera işyeri kararı", "kamera işyeri", "kamera"]);
    expect(notMetni(y)).toContain("«kamera işyeri» (sonuç yok), «kamera» (en az 21 karar), «işyeri» (aranmadı)");
  });

  test.each(["kamera", "kamera kaydı", "veri ihlali bildirimi", "açık rıza", "yurt dışına veri aktarımı"])("sonuc_veren_sorguda_tek_istek %s", async (sorgu) => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu });
    expect(aranan(d)).toEqual([sorgu]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).not.toContain("sorgu_dar_olabilir");
  });

  test("tek_sozcuklu_bos_sonucta_tek_istek_ve_bugunku_uyari_kalir", async () => {
    for (const sorgu of ["olmayan", "  olmayan ", '"olmayan"']) {
      const d = siteli();
      const z = await kvkkAra(d, { sorgu });
      expect(d.bekci.cagrilar, sorgu).toHaveLength(1);
      expect([z.durum, z.toplam], sorgu).toEqual(["sonuc_yok", 0]);
      expect(z.uyari, sorgu).toEqual(["ayristirma_kaymasi_olasi"]);
      expect(notMetni(z), sorgu).not.toContain("kısa söz");
    }
  });

  test("hicbir_girdide_iki_ek_istekten_fazlasi_atilmaz", async () => {
    for (const sorgu of [
      "bir iki üç dört beş altı yedi sekiz dokuz on",
      "elma, armut, kiraz, erik, ayva, incir",
      "elma ve armut ile kiraz ya da erik",
      "elma armut kararı",
      "elma\narmut\tkiraz",
      Array.from({ length: 40 }, (_, i) => `a${i}b`).join(" "),
    ]) {
      const d = siteli([]);
      const z = await kvkkAra(d, { sorgu });
      expect(d.bekci.cagrilar.length, sorgu).toBeGreaterThan(1);
      expect(d.bekci.cagrilar.length, sorgu).toBeLessThanOrEqual(3);
      expect(z.durum, sorgu).toBe("sonuc_yok");
    }
  });

  test("hicbiri_sonuc_vermezse_bugunku_temkin_kalir_not_daha_kisa_sozu_onerir", async () => {
    const d = siteli([]);
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera", "işyeri"]);
    expect([z.durum, z.toplam]).toEqual(["sonuc_yok", 0]);
    expect(z.uyari).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(notMetni(z)).toContain("«kamera» (sonuç yok), «işyeri» (sonuç yok)");
    expect(notMetni(z)).toContain("Daha kısa sözle yeniden arayın: kararda bitişik geçen 1–3 sözcük");
    // Aranacak kısa söz yoksa da öneri yazılır, ek istek atılmaz.
    const zayif = siteli([]);
    const y = await kvkkAra(zayif, { sorgu: "kvkk kurul kararı" });
    expect(zayif.bekci.cagrilar).toHaveLength(1);
    expect(notMetni(y)).toContain("Daha kısa sözle yeniden arayın");
  });

  test("kisa_sozun_kendi_sayfasi_kismen_okunduysa_kayma_uyarisi_kalir", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", ({ govde }) =>
      (govde as { sorgu: string }).sorgu === "kamera" ? arama([kunyeOgesi(2024, 7, "2024-03-01")], 1, ["ayristirma_kaymasi_olasi"]) : arama([], 0, ["ayristirma_kaymasi_olasi"]),
    );
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toEqual(expect.arrayContaining(["ayristirma_kaymasi_olasi", "sorgu_dar_olabilir"]));
  });
});

describe("kurum_karari_ara (kvkk): ek istek hatası ve süre", () => {
  test("ek_istek_hata_verirse_ilk_istegin_yaniti_temkinli_haliyle_doner", async () => {
    for (const [sebep, ayrinti] of [
      ["http_503", undefined],
      ["zaman_asimi", "kopru_zaman_asimi"],
      ["hiz_siniri", "kuyruk_dolu"],
    ] as const) {
      const d = siteli();
      const { yanit } = d.site;
      d.bekci.yanit("kvkk", "ara", (i) => ((i.govde as { sorgu: string }).sorgu === "kamera işyeri" ? yanit(i) : hata(sebep, ayrinti)));
      const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
      expect(aranan(d), sebep).toEqual(["kamera işyeri", "kamera"]); // hata veren kaynağa ikinci ek istek gitmez
      expect([z.durum, z.sebep, z.toplam], sebep).toEqual(["sonuc_yok", null, 0]);
      expect(z.uyari, sebep).toEqual(["ayristirma_kaymasi_olasi"]);
      expect(z.kaynaklar_durumu, sebep).toEqual([{ kaynak: "kvkk", durum: "tamam", sebep: null, toplam: 0 }]);
      expect(z.agent_action_hint, sebep).toBe("proceed_with_caveat");
      expect(notMetni(z), sebep).toContain(`«kamera» (aranamadı: ${sebep}), «işyeri» (aranmadı)`);
      expect(notMetni(z).includes("yeniden deneyin"), sebep).toBe(sebep === "hiz_siniri"); // bekçinin reddi: ne zaman yeniden deneneceği
    }
  });

  test("ikinci_ek_istek_hata_verirse_birincinin_kararlari_doner_ve_hata_soylenir", async () => {
    const d = siteli();
    const { yanit } = d.site;
    d.bekci.yanit("kvkk", "ara", (i) => ((i.govde as { sorgu: string }).sorgu === "işyeri" ? hata("http_503") : yanit(i)));
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect([z.durum, z.toplam, z.sonuclar.length]).toEqual(["sonuc_var", 21, 10]);
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(z.uyari).not.toContain("ayristirma_kaymasi_olasi");
    expect(notMetni(z)).toContain("«kamera» (en az 21 karar), «işyeri» (aranamadı: http_503)");
  });

  test("ilk_istek_hata_verirse_ek_istek_atilmaz", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", hata("http_503"));
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(d.bekci.cagrilar).toHaveLength(1);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_503"]);
    expect(notMetni(z)).not.toContain("kısa söz");
  });

  /** Her kaynak çağrısı sırayla `surelerSn` kadar sürer. */
  const sureli = (...surelerSn: number[]) => {
    const d = siteli();
    const { yanit } = d.site;
    const saat = elSaati();
    d.bekci.yanit("kvkk", "ara", (i) => {
      saat.t += (surelerSn[d.bekci.cagrilar.length - 1] ?? 0) * 1000;
      return yanit(i);
    });
    return { ...d, baglam: { ...d.baglam, saat } };
  };
  const BUTCE_SN = 50;
  const PAY_SN = SAYFA_ISTEGI_PAYI_MS / 1000;

  // Aramanın yanıtı saklanmaz: süre yüzünden durulan iş yinelenince baştan başlar.
  test("yavas_sitede_de_iki_kisa_soz_aranir", async () => {
    const d = sureli(15, 15, 15);
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera", "işyeri"]);
    expect(notMetni(z)).not.toContain("aranmadı");
  });

  test("ek_istek_sure_yuzunden_yanitsiz_kaldiysa_is_eksik_sayilir", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", (i) => (d.bekci.cagrilar.length === 1 ? arama([]) : hata("zaman_asimi")));
    const { zarf, sureYetmedi } = await kurumKarariAraDetay(d.baglam, { kurum: "kvkk", sorgu: "kamera işyeri" });
    expect(notMetni(zarf)).toContain("«kamera» (aranamadı: zaman_asimi)");
    expect(sureYetmedi).toBe(true);
  });

  test("sure_bitiyorsa_ek_istek_atilmaz", async () => {
    const d = sureli(BUTCE_SN - PAY_SN + 1);
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri"]);
    expect([z.durum, z.toplam]).toEqual(["sonuc_yok", 0]);
    expect(z.uyari).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(notMetni(z)).toContain("«kamera» (aranmadı), «işyeri» (aranmadı)");
    expect(notMetni(z)).toContain("Daha kısa sözle yeniden arayın");
  });

  test("ilk_ek_istekten_sonra_sure_bitiyorsa_ikincisi_atilmaz", async () => {
    const d = sureli(2, BUTCE_SN - PAY_SN);
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera"]);
    expect([z.durum, z.toplam]).toEqual(["sonuc_var", 21]);
    expect(notMetni(z)).toContain("«kamera» (en az 21 karar), «işyeri» (aranmadı)");
  });

  test("sure_yetiyorsa_iki_ek_istek_de_atilir", async () => {
    const d = sureli(BUTCE_SN - PAY_SN);
    await kvkkAra(d, { sorgu: "kamera işyeri" });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera", "işyeri"]);
  });
});

describe("kurum_karari_ara (kvkk): ilgi sırası", () => {
  const karar = (n: number, tarih: string | null, konu: string | null): Kunye => ({ ...kunyeOgesi(2024, n, "2024-01-01"), karar_tarihi: tarih, daire: konu });

  test("ilk_istek_sonuc_verdiginde_de_konusu_en_cok_uyan_once_esitlikte_yeni_tarihli_hicbiri_dusmez", async () => {
    const d = duzen();
    d.bekci.yanit(
      "kvkk",
      "ara",
      arama([
        karar(1, "2024-12-01", "Reklam amaçlı ileti gönderilmesi"),
        karar(2, "2024-11-01", null),
        karar(3, "2024-10-01", "Apartmanın kameralarının komşuyu görmesi"),
        karar(4, "2024-09-01", "Kayıtların saklanması"),
        karar(5, "2024-08-01", "Güvenlik kamerasıyla ses kaydının alınması"),
        karar(6, "2024-07-01", "Kamera kayıtlarının paylaşılması"),
        karar(7, null, "Kamera kaydı"),
      ]),
    );
    const z = await kvkkAra(d, { sorgu: "kamera kaydı" });
    // İki sözcük (5, 6, tarihsiz 7), bir sözcük (3, 4), hiçbiri (1, 2): her öbekte yeni olan önce, tarihsiz sonda.
    expect(kimlikler(z)).toEqual([5, 6, 7, 3, 4, 1, 2].map((n) => `kvkk:2024-${n}`));
    expect(z.toplam).toBe(7);
    expect(z.sorgu_yorumu.notlar).toContain(KVKK_ILGI_SIRASI_NOTU);
  });

  test("ayirt_etmeyen_sozcuk_sirayi_yalniz_esitlikte_belirler_baglac_hic_sayilmaz", async () => {
    const d = duzen();
    d.bekci.yanit(
      "kvkk",
      "ara",
      arama([
        karar(1, "2024-12-01", "Kişisel verilerin üçüncü kişilerle ve kurumlarla paylaşılması"),
        karar(2, "2024-11-01", "Kamera ve ses"),
        karar(3, "2024-10-01", "Kameranın kişisel veri işlemesi"),
        karar(4, "2024-12-15", "Kamera"),
      ]),
    );
    const z = await kvkkAra(d, { sorgu: "kamera ve kişisel veri" });
    expect(kimlikler(z)).toEqual([3, 4, 2, 1].map((n) => `kvkk:2024-${n}`));
  });

  test("tireli_sozcugun_butun_parcalari_konuda_aranir", async () => {
    const d = siteli([
      { no: "2020/1", tarih: "2020-01-01", konu: "Çalışanın e-posta hesabı", metin: "e-posta" },
      { no: "2023/2", tarih: "2023-01-01", konu: "e-Devlet üzerinden sorgulama", metin: "e-posta" },
      { no: "2024/3", tarih: "2024-01-01", konu: "Bir e-ticaret sitesinin üyelik şartı", metin: "e-posta" },
    ]);
    expect(kimlikler(await kvkkAra(d, { sorgu: "e-posta" }))).toEqual(["kvkk:2020-1", "kvkk:2024-3", "kvkk:2023-2"]);
  });

  test("sorgu_yoksa_adaptorun_tarih_sirasi_degismez", async () => {
    const d = siteli();
    const z = await kvkkAra(d, {});
    const tarihler = z.sonuclar.map((s) => (s.tip === "karar" ? s.karar_tarihi! : ""));
    expect(tarihler).toHaveLength(10);
    expect(tarihler).toEqual([...tarihler].sort().reverse());
  });
});

describe("kurum_karari_ara (kvkk): sayfa, tarih ve önbellek", () => {
  test("ikinci_sayfada_ek_istek_yapilmaz_not_kisa_sozu_yazmayi_soyler", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera işyeri", sayfa: 2 });
    expect(d.bekci.govdeler("kvkk", "ara")).toEqual([{ sorgu: "kamera işyeri", sayfa: 2 }]);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_400"]);
    expect(notMetni(z)).toContain("sonraki sayfa için sorguya o sözü yazın: «kamera» ya da «işyeri»");
    // Söylenen söz 2. sayfada sürer.
    const s = await kvkkAra(siteli(), { sorgu: "kamera", sayfa: 2 });
    expect([s.durum, s.toplam, s.sonuclar.length]).toEqual(["sonuc_var", 21, 10]);
    expect(notMetni(s)).not.toContain("kısa sözle arama");
  });

  test("acikca_yazilan_birinci_sayfada_da_kisa_soz_aranir", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera işyeri", sayfa: 1 });
    expect(aranan(d)).toEqual(["kamera işyeri", "kamera", "işyeri"]);
    expect(z.durum).toBe("sonuc_var");
  });

  test("sonraki_sayfa_onerisi_yalniz_sayfasi_suren_sozu_yazar", async () => {
    const z = await kvkkAra(siteli(), { sorgu: "çerez kamera" });
    expect(notMetni(z)).toContain("«çerez» (3 karar), «kamera» (en az 21 karar)");
    expect(notMetni(z)).toContain("Sonraki sayfa için sorguya yalnız «kamera» yazın");
    expect(notMetni(await kvkkAra(siteli(), { sorgu: "çerez kararı" }))).not.toContain("Sonraki sayfa");
  });

  test("ikinci_sayfada_baska_hata_ve_tek_sozcuk_bu_notu_almaz", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", hata("http_503"));
    expect(notMetni(await kvkkAra(d, { sorgu: "kamera işyeri", sayfa: 2 }))).not.toContain("kısa sözle arama");
    expect(notMetni(await kvkkAra(siteli(), { sorgu: "olmayan", sayfa: 2 }))).not.toContain("kısa sözle arama");
  });

  test("tarih_suzgeci_ek_isteklere_de_gider_suzulmus_bos_sayfa_yeniden_aranmaz", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera işyeri", tarih_baslangic: "2024-01-01", tarih_bitis: "2024-01-14" });
    expect(d.bekci.govdeler("kvkk", "ara")).toEqual(["kamera işyeri", "kamera", "işyeri"].map((sorgu) => ({ sorgu, tarih_bas: "2024-01-01", tarih_bit: "2024-01-14" })));
    expect(konular(z).slice(0, 2)).toEqual([IKI_KONULU[1], IKI_KONULU[0]]);
    expect(z.uyari).toEqual(expect.arrayContaining(["istemci_tarafi_suzme", "sorgu_dar_olabilir"]));

    // Söz sitede var, sayfasındaki kararlar aralık dışında: site sonuç vermiştir, kısa söze gerek yoktur.
    const dolu = siteli();
    const y = await kvkkAra(dolu, { sorgu: "kamera kaydı", tarih_baslangic: "2010-01-01", tarih_bitis: "2010-12-31" });
    expect(dolu.bekci.cagrilar).toHaveLength(1);
    expect([y.durum, y.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
  });

  test("kisa_sozun_sayfasi_tarihle_bosalirsa_yok_denmez_ve_kayma_uyarisi_yazilmaz", async () => {
    const z = await kvkkAra(siteli(), { sorgu: "kamera işyeri", tarih_baslangic: "2010-01-01", tarih_bitis: "2010-12-31" });
    expect([z.durum, z.sebep, z.toplam]).toEqual(["kaynak_erisilemedi", "indeks_yok", null]);
    expect(z.uyari).toEqual(expect.arrayContaining(["istemci_tarafi_suzme", "sorgu_dar_olabilir"]));
    expect(z.uyari).not.toContain("ayristirma_kaymasi_olasi");
    expect(notMetni(z)).toContain("«kamera» (en az 21 karar), «işyeri» (en az 31 karar)");
    expect(notMetni(z)).not.toContain("toplam bu sözlerin"); // toplam null
  });

  test("ayni_karar_numarasini_tasiyan_iki_sayfa_da_doner", async () => {
    const d = duzen();
    const iki = [kunyeOgesi(2020, 173, "2020-02-27"), { ...kunyeOgesi(2020, 173, "2020-02-27"), resmi_link: "https://www.kvkk.gov.tr/Icerik/9999/2020-173" }];
    d.bekci.yanit("kvkk", "ara", ({ govde }) => ((govde as { sorgu: string }).sorgu === "kamera" ? arama(iki, 2) : arama([], 0, ["ayristirma_kaymasi_olasi"])));
    const z = await kvkkAra(d, { sorgu: "kamera zürafa" });
    expect([z.toplam, z.sonuclar.length]).toEqual([2, 2]);
  });

  test("ek_isteklerin_kunyeleri_de_onbellege_yazilir", async () => {
    const d = siteli();
    const z = await kvkkAra(d, { sorgu: "kamera işyeri" });
    await Promise.all(d.arkaPlan);
    for (const kimlik of kimlikler(z)) expect((await kunyeBul(d.baglam.env, kimlik))?.kimlik).toBe(kimlik);
    expect(d.r2.yazilanlar.size).toBe(0);
  });
});

describe("kurum_karari_ara açıklamaları", () => {
  type Kayit = { description: string; inputSchema: z.ZodType };
  const kayit = (): Kayit => {
    const araclar = new Map<string, Kayit>();
    kurumKarariAraclariniKaydet({ registerTool: (ad: string, tanim: Kayit) => void araclar.set(ad, tanim) } as never, duzen().baglam);
    return araclar.get("kurum_karari_ara")!;
  };

  test("konunun_yeri_ve_bitisik_arama_ilk_500_karakterde", () => {
    const { description } = kayit();
    const bas = [...description].slice(0, 500).join("");
    for (const parca of ["kurumlar kurum alanında yazar", "bitişik ve yazıldığı sırayla arar", "konusu daire alanındadır", "sorgu_dar_olabilir", "karar olmadığını kanıtlamaz"]) expect(bas).toContain(parca);
    expect([...description].length).toBeLessThanOrEqual(2_048);
  });

  test("sorgu_alani_bitisik_gecen_1_3_sozcuk_onerir", () => {
    const { properties } = z.toJSONSchema(kayit().inputSchema) as { properties: Record<string, { description: string }> };
    expect(properties["sorgu"]!.description).toContain("bitişik geçen 1–3 sözcük");
  });
});

// ========================================================================================================================

describe("kurum_karari_getir (kvkk)", () => {
  test.each([
    ["tr://kurul/kvkk/2024-2196", { karar_no: "2024/2196" }],
    ["kvkk:2024-2196", { karar_no: "2024/2196" }],
    ["2024/2196", { karar_no: "2024/2196" }],
    ["2024-2196", { karar_no: "2024/2196" }],
    [" 2024 / 2196 ", { karar_no: "2024/2196" }],
    // Aynı kararın öbür yazımları: kimlikte eğik çizgi, baştaki sıfır, boşluk.
    ["kvkk:2024/2196", { karar_no: "2024/2196" }],
    ["kvkk:2024-02196", { karar_no: "2024/2196" }],
    ["kvkk:2024/02196", { karar_no: "2024/2196" }],
    ["kvkk: 2024/2196", { karar_no: "2024/2196" }],
    [" kvkk : 2024 - 2196 ", { karar_no: "2024/2196" }],
    ["2024/02196", { karar_no: "2024/2196" }],
    ["tr://kurul/kvkk/2024-02196", { karar_no: "2024/2196" }],
    ["https://www.kvkk.gov.tr/Icerik/8870/2024-2196", { yol: "/Icerik/8870/2024-2196" }],
    ["/Icerik/8870/2024-2196", { yol: "/Icerik/8870/2024-2196" }],
  ])("karar_id_biçimleri %s", async (kararId, beklenenGovde) => {
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Kurul karar özeti metni.") }));
    const z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: kararId }, d.baglam));
    expect(d.bekci.govdeler("kvkk", "getir")).toEqual([beklenenGovde]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.kaynak).toBe("kvkk");
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]).toMatchObject({ mime: "text/html", metin: "Kurul karar özeti metni.", devam_imleci: null, rol: "ana" });
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(z.sorgu).toEqual({ kurum: "kvkk", karar_id: kararId });
  });

  test("karar_getir_de_kvkk_kimliginin_oteki_yazimini_ayni_karara_cozer", async () => {
    for (const kimlik of ["kvkk:2024/2196", "kvkk:2024-02196", "kvkk:2024/02196", "kvkk: 2024 / 2196"]) {
      const d = duzen();
      d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Kurul karar özeti metni.") }));
      expect((await kararGetir(d.baglam, { kimlik })).zarf.durum, kimlik).toBe("sonuc_var");
      expect(d.bekci.govdeler("kvkk", "getir"), kimlik).toEqual([{ karar_no: "2024/2196" }]);
    }
    for (const kimlik of ["kvkk:2024/2196/3", "kvkk:2024 2196", "kvkk:s 777", "kvkk:24/2196"]) {
      const d = duzen();
      await expect(kararGetir(d.baglam, { kimlik }), kimlik).rejects.toBeInstanceOf(GirdiHatasi);
      expect(d.bekci.govdeler("kvkk", "getir"), kimlik).toEqual([]);
    }
  });

  test("derinlik_yazilmadiysa_metin_tam_doner_sigmayani_sayfalanir", async () => {
    const uzun = Array.from({ length: 900 }, (_, i) => `${i + 1}. paragraf ${"Kurul karar özeti ".repeat(12)}`).join("\n\n");
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge(uzun) }));
    let z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam));
    expect(z.sorgu_yorumu.notlar.join()).toContain(`${uzun.length} karakterlik metnin 1–`);
    let metin = z.belgeler[0]!.metin;
    while (z.belgeler[0]!.devam_imleci !== null) {
      z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196", devam_imleci: z.belgeler[0]!.devam_imleci }, d.baglam));
      expect(JSON.stringify(z).length).toBeLessThanOrEqual(48_000);
      metin += z.belgeler[0]!.metin;
    }
    expect(metin).toBe(uzun);
  });

  // Alan verilmeyen çağrının yanıtı `kvkk_yanitlari_bayt_bayt_ayni`dedir.
  test("kvkk_derinlik", async () => {
    const paragraflar = Array.from({ length: 40 }, (_, i) => `${i + 1}. paragraf: ${i === 30 ? "işyerinde kamera kaydı alınması" : "örnek açıklama"} ${"Kurul karar özeti ".repeat(12)}`);
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge(`${paragraflar.join("\n\n")}\n\nKARAR\n\nBaşvurunun reddine karar verilmiştir.`) }));
    const getir = async (ek: Record<string, unknown>) => zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196", ...ek }, d.baglam));

    const ozut = await getir({ sorgu: "kamera kaydı" });
    expect(ozut.sorgu).toEqual({ kurum: "kvkk", karar_id: "2024/2196", sorgu: "kamera kaydı", depth: "extract" });
    expect(ozut.belgeler[0]!.metin).toContain("31. paragraf: işyerinde kamera kaydı alınması");
    expect(ozut.belgeler[0]!.metin.length).toBeLessThanOrEqual(2_100);

    expect((await getir({ sorgu: " " })).belgeler[0]!.metin).toContain(paragraflar.join("\n\n"));
    const iskelet = await getir({ depth: "skeleton" });
    expect(iskelet.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(200);
    expect(iskelet.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
    const eslesmeyen = await getir({ sorgu: "sigorta poliçesi" });
    expect(eslesmeyen.uyari).toContain("extract_eslesme_yok");

    const ilk = await getir({ max_tokens: 300 });
    expect(ilk.sorgu).toMatchObject({ depth: "full" });
    const [a, b] = [ilk.belgeler[0]!, (await getir({ max_tokens: 300, devam_imleci: ilk.belgeler[0]!.devam_imleci })).belgeler[0]!];
    expect((a.metin + b.metin).startsWith(paragraflar[0]!)).toBe(true);
    expect(b.metin).not.toBe(a.metin);
  });

  test("govdesi_resim_olan_pdf_karar_kismi_ve_uyarili_doner", async () => {
    // Uçtan uca: PDF'i gerçek adaptör okur. Karşı sınama: aynı satırlar, gövde resmi yok.
    const metin = ["26/12/2024 tarihli ve 2024/2196 sayili Karar Ozeti", "Karar Tarihi : 26/12/2024", "Karar No : 2024/2196"].map((t, i) => [50, 780 - 20 * i, t] as const);
    const oku = async (resimler: [string, number, number, number, number][]): Promise<Zarf> => {
      const pdf = pdfKur([{ metin, resimler }], { Govde: { en: 2000, boy: 1900 } });
      const d = duzen();
      const { istemci } = istemciYap("kvkk", () => bayt(pdf, 200, { "content-type": "application/pdf" }));
      d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await getir(istemci, { yol: "/Icerik/8870/2024-2196" }) }));
      return zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam));
    };
    const z = await oku([["Govde", 50, 200, 495, 480]]);
    expect([z.durum, z.agent_action_hint]).toEqual(["sonuc_var", "proceed_with_caveat"]);
    expect(z.uyari).toContain(GOVDE_RESIM_UYARISI);
    expect(z.belgeler[0]!.metin).toContain("Karar No : 2024/2196");
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", tamlik: "kismi", resmi_link: "https://www.kvkk.gov.tr/Icerik/8870/2024-2196" });
    expect(z.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);

    const metinli = await oku([]);
    expect(metinli.uyari).not.toContain(GOVDE_RESIM_UYARISI);
    expect(metinli.belgeler[0]!.kunye).not.toHaveProperty("tamlik");
    expect(metinli.sorgu_yorumu.notlar).not.toContain(GOVDE_RESIM_NOTU);
  });

  test("kunye_onbellekteyse_sayfa_yoluyla_getirilir", async () => {
    const d = duzen();
    await kunyeKaydet(d.baglam.env, [kunyeOgesi(2024, 2196, "2024-12-26", 8870)]);
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Metin.") }));
    zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "kvkk:2024-2196" }, d.baglam));
    expect(d.bekci.govdeler("kvkk", "getir")).toEqual([{ yol: "/Icerik/8870/2024-2196" }]);
  });

  test("numarasi_okunamayan_sayfa_kimligi_onbellekte_yoksa_http_404_ve_kaynaga_gidilmez", async () => {
    const d = duzen();
    const z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "kvkk:s777" }, d.baglam));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("ham_belge_arsive_yazilmaz_ham_saklama_kapali", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Metin.") }));
    await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam);
    await Promise.all(d.arkaPlan);
    expect(d.r2.yazilanlar.size).toBe(0);
  });

  test("kaynak_hatasi_zarfa_yansir", async () => {
    const d = duzen();
    d.bekci.yanit("kvkk", "getir", hata("ayristirma", "kimlik_uyusmazligi"));
    const z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(z.belgeler).toEqual([]);
    expect(z.sorgu).toEqual({ kurum: "kvkk", karar_id: "2024/2196" });
  });

  test.each([
    [{ kurum: "kvkk" }, /karar_id: kvkk için zorunlu/],
    [{ kurum: "kvkk", karar_id: "abc" }, /karar_id: biçim tanınmadı/],
    [{ kurum: "kvkk", karar_id: "tr://kurul/rekabet-kurulu/24-12-10" }, /karar_id: biçim tanınmadı/],
    [{ kurum: "kvkk", karar_id: "https://evil.example.com/Icerik/1/2024-5" }, /karar_id: biçim tanınmadı/],
    [{ kurum: "kvkk", karar_id: "1850/12" }, /karar_id: biçim tanınmadı/],
  ])("gecersiz_girdi_arac_hatasi_kaynaga_gidilmez %j", async (girdi, beklenen) => {
    const d = duzen();
    expect(hataMetni(await kurumKarariGetir(girdi, d.baglam))).toMatch(beklenen);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("kvkk_manifesti_aktif_degilse_eski_davranis_bekciye_gidilmez", async () => {
    const d = duzen("olculecek");
    const z = zarfOku(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam));
    expect([z.durum, z.sebep, z.kapsam_notu]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil", null]);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("kurul_uri_cozulur_kurum_karari_getir_ile_karar_getir_ayni_kaynak_cagrisini_yapar", async () => {
    const { kararGetir } = await import("../src/federasyon");
    const a = duzen();
    a.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Metin.") }));
    await kurumKarariGetir({ kurum: "kvkk", karar_id: "tr://kurul/kvkk/2024-2196" }, a.baglam);
    const b = duzen();
    b.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Metin.") }));
    await kararGetir(b.baglam, { tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(a.bekci.cagrilar).toEqual(b.bekci.cagrilar);
  });
});

// ========================================================================================================================
// Zarf işlevi (`toplu_sorgu` bununla çağırır)
// ========================================================================================================================

describe("kurumKarariAraZarfi", () => {
  test("kurum_karari_zarfi_tekliyle_ayni", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 24, 9, 0, 0) }); // `olcum_zamani` iki yüzde de aynı an
    try {
      for (const [ad, girdi, durum] of [
        ["kvkk", { kurum: "kvkk", sorgu: "açık rıza", sayfa_boyutu: 20 }, "sonuc_var"],
        ["kvkk, kaynak hatası", { kurum: "kvkk", sorgu: "hata" }, "kaynak_erisilemedi"],
        ["kvkk, boş", { kurum: "kvkk", sorgu: "bos" }, "sonuc_yok"],
        ["kapalı kurum", { kurum: "gib", sorgu: "özelge" }, "kaynak_erisilemedi"],
        ["bilinmeyen kurum", { kurum: "olmayan" }, "kaynak_erisilemedi"],
      ] as const) {
        const kur = () => {
          const d = duzen();
          d.bekci.yanit("kvkk", "ara", ({ govde }) => {
            const { sorgu } = govde as { sorgu?: string };
            return sorgu === "hata" ? hata("http_503") : sorgu === "bos" ? arama([]) : arama([kunyeOgesi(2024, 2196, "2024-12-26")]);
          });
          return d;
        };
        const [tekli, zarfli] = [kur(), kur()];
        const zarf = await kurumKarariAraZarfi(zarfli.baglam, girdi);
        expect(zarf.durum, ad).toBe(durum);
        expect(JSON.stringify(zarf), ad).toBe(JSON.stringify(zarfOku(await kurumKarariAra(girdi, tekli.baglam))));
        expect(zarfli.bekci.cagrilar, ad).toEqual(tekli.bekci.cagrilar);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  test("bildirim Worker'ı bağlıysa abonelik notu ilk sayfada bir kez yazılır; toplu işin zarfında, sonraki sayfada ve yanıtsız kaynakta yazılmaz", async () => {
    const kur = (bagli: boolean) => {
      const d = duzen();
      if (bagli) (d.baglam.env as { BILDIRIM?: unknown }).BILDIRIM = { cagir: () => Promise.reject(new Error("çağrılmamalı")) };
      d.bekci.yanit("kvkk", "ara", ({ govde }) => ((govde as { sorgu?: string }).sorgu === "hata" ? hata("http_503") : arama([kunyeOgesi(2024, 2196, "2024-12-26")])));
      return d;
    };
    const sor = async (bagli: boolean, girdi: Record<string, unknown>) => zarfOku(await kurumKarariAra({ kurum: "kvkk", sorgu: "kamera", ...girdi }, kur(bagli).baglam));
    const [bagsiz, bagliZarf] = [await sor(false, {}), await sor(true, {})];
    const notlar = bagliZarf.sorgu_yorumu.notlar;
    expect(notlar.indexOf(ABONELIK_NOTU)).toBe(1); // uzun yanıtın sonunda kaybolmasın
    expect(notlar.filter((n) => n !== ABONELIK_NOTU)).toEqual(bagsiz.sorgu_yorumu.notlar);
    expect(notlar).toHaveLength(bagsiz.sorgu_yorumu.notlar.length + 1);
    expect([bagliZarf.agent_action_hint, bagliZarf.uyari, bagliZarf.durum]).toEqual([bagsiz.agent_action_hint, bagsiz.uyari, bagsiz.durum]);
    for (const girdi of [{ sayfa: 2 }, { sorgu: "hata" }, { kurum: "gib" }]) expect((await sor(true, girdi)).sorgu_yorumu.notlar, JSON.stringify(girdi)).not.toContain(ABONELIK_NOTU);
    expect((await kurumKarariAraZarfi(kur(true).baglam, { kurum: "kvkk", sorgu: "kamera" })).sorgu_yorumu.notlar).not.toContain(ABONELIK_NOTU); // `toplu_sorgu` kendi notunu yazar
  });

  test("kurum_karari_zarfi_tekliyle_ayni: girdi hatası fırlar, bozuk manifest kaydında teklinin iletisi değişmez", async () => {
    for (const girdi of [{}, { kurum: "kvkk", tarih_baslangic: "2024-12-31", tarih_bitis: "2024-01-01" }, { kurum: "gib", bilinmeyen: 1 }]) {
      const d = duzen();
      await expect(kurumKarariAraZarfi(d.baglam, girdi), JSON.stringify(girdi)).rejects.toBeInstanceOf(GirdiHatasi);
      expect(hataMetni(await kurumKarariAra(girdi, d.baglam))).toMatch(/^Geçersiz girdi: /);
      expect(d.bekci.cagrilar).toEqual([]);
    }
    const bozuk = duzen();
    (bozuk.baglam.manifestler.kapali as unknown as { kimlik: string; sebep: string }[]).find((k) => k.kimlik === "gib")!.sebep = "uydurma_sebep";
    const ILETI = "Manifest kaydı geçersiz: gib için bilinmeyen sebep.";
    expect(hataMetni(await kurumKarariAra({ kurum: "gib" }, bozuk.baglam))).toBe(ILETI);
    expect(hataMetni(await kurumKarariGetir({ kurum: "gib" }, bozuk.baglam))).toBe(ILETI);
    await expect(kurumKarariAraZarfi(bozuk.baglam, { kurum: "gib" })).rejects.toThrow(ILETI);
  });
});

// ========================================================================================================================
// Üç kurum aynı araçlara bağlanmadan önceki koddan (`9e9964a8`) alınan yanıtlar
// ========================================================================================================================

/** Yeni alan verilmeyen `kurum: "kvkk"` çağrısının yanıtı değişmez. Fixture bilerek değişen bir yanıt için yeniden yazılır; başka işin yan etkisiyle değiştiyse kod düzeltilir. */
test("kvkk_yanitlari_bayt_bayt_ayni", async () => {
  const sabitler = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "kvkk", "arac-yanitlari.json"), "utf-8")) as { ad: string; arac: string; girdi: Record<string, unknown>; zarf: string }[];
  expect(sabitler).toHaveLength(8);
  for (const { ad, arac, girdi, zarf } of sabitler) {
    const d = siteli();
    d.baglam.saat = elSaati();
    if (ad === "kaynak hatası") d.bekci.yanit("kvkk", "ara", hata("tls", "kopru_tls"));
    d.bekci.yanit("kvkk", "getir", async () => ({ tamam: true, veri: await belge("Kurul karar özeti.\n\nKARAR\n\nBaşvurunun reddine karar verilmiştir.") }));
    const sonuc = await (arac === "kurum_karari_ara" ? kurumKarariAra : kurumKarariGetir)(girdi, d.baglam);
    expect(JSON.stringify(zarfOku(sonuc)), ad).toBe(zarf);
  }
});

// Köprü uyurken ilk çağrı düşebilir: ajan bunu «karar yok» ya da kendi sorgusunun hatası sanmasın.
describe("kvkk yanit vermeyince ne yapilacagi", () => {
  const notlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n === KVKK_YANITSIZ_NOTU);
  const zarfi = (s: Awaited<ReturnType<typeof kurumKarariGetir>>): Zarf => Zarf.parse(s.structuredContent);

  test("not_ne_yapilacagini_soyler", () => {
    for (const soz of ["«karar yok» demek değildir", "bir dakika içinde", "bir kez daha", "mevzuat_getir(mevzuat_no: 6698)"]) expect(KVKK_YANITSIZ_NOTU).toContain(soz);
  });

  test.each([
    ["zaman_asimi", "TimeoutError"],
    ["zaman_asimi", "kopru_zaman_asimi"],
    ["tr_isci_cevrimdisi", "kopru_hazir_degil"],
  ] as const)("%s (%s): arama_ve_getirme_notu_bir_kez_tasir", async (sebep, ayrinti) => {
    const d = duzen();
    d.bekci.yanit("kvkk", "ara", hata(sebep, ayrinti)).yanit("kvkk", "getir", hata(sebep, ayrinti));
    const ara = await kurumKarariAraZarfi(d.baglam, { kurum: "kvkk", sorgu: "açık rıza" });
    expect(ara.durum).toBe("kaynak_erisilemedi");
    expect(notlari(ara)).toHaveLength(1);
    const getir = zarfi(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam));
    expect(getir.durum).toBe("kaynak_erisilemedi");
    expect(notlari(getir)).toHaveLength(1);
  });

  test("baska_hatada_ve_bos_sonucta_not_yok", async () => {
    for (const yanit of [hata("http_500"), hata("ayristirma", "kopru_yok"), hata("hiz_siniri", "kuyruk_dolu"), arama([])]) {
      const d = duzen();
      d.bekci.yanit("kvkk", "ara", yanit).yanit("kvkk", "getir", yanit.tamam ? hata("http_404") : yanit);
      expect(notlari(await kurumKarariAraZarfi(d.baglam, { kurum: "kvkk", sorgu: "kamera" }))).toEqual([]);
      expect(notlari(zarfi(await kurumKarariGetir({ kurum: "kvkk", karar_id: "2024/2196" }, d.baglam)))).toEqual([]);
    }
  });
});
