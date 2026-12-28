// Köprüden geçen (`egress: kap`) kaynağın isteği, köprünün kendi en uzun süresini bekler; öbür kaynaklar 20 sn'de kalır (Uyuşmazlık araması 35: `uyusmazlik-suresi.test.ts`). İşlem sınırı (45 sn) aşılmaz.
// Saat sahtedir (`AbortSignal.timeout` da sahte zamanlayıcıya bağlanır), ağ yok: köprü bağlaması sahtedir, adaptör ve köprü istemcisi gerçektir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ARAC_BUTCESI_MS } from "../../src/federasyon";
import type { Env } from "../../src/env";
import { ISLEM_ZAMAN_ASIMI_MS, istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri, type CagirSecenekleri, type TrIsciYaniti } from "../../src/kaynak/cagir";
import { ZAMAN_ASIMI_MS } from "../../src/kaynak/istemci";
import { KOPRU_ISTEK_SINIRI_MS } from "../../src/kaynak/kopru";
import { manifestler } from "../../src/manifestler";

const BURASI = dirname(fileURLToPath(import.meta.url));
const oku = (yol: string): string => readFileSync(join(BURASI, yol), "utf8");
const LISTE = oku("../fixtures/kvkk/kurul-karar-ozetleri.liste.html");

/** Köprü kaynağının `dosya`sındaki sabit (ms). Köprü ayrı yayımlanır ve sabitlerini dışa açmaz. */
function kopruSabiti(dosya: string, ad: string): number {
  const e = new RegExp(`const ${ad} = ([0-9_]+);`).exec(oku(`../../kaplar/tls-koprusu/${dosya}`));
  expect(e, `${dosya}: ${ad}`).not.toBeNull();
  return Number(e![1]!.replaceAll("_", ""));
}

test("kapinin_siniri_koprunun_en_uzun_suresini_karsilar", () => {
  const enUzun = kopruSabiti("src/index.ts", "HAZIR_BEKLEME_MS") + kopruSabiti("sunucu/tasima.mjs", "ZAMAN_ASIMI_MS") + kopruSabiti("sunucu/tasima.mjs", "HATA_GOVDE_BEKLEME_MS");
  expect(KOPRU_ISTEK_SINIRI_MS - enUzun).toBeGreaterThanOrEqual(1_000);
  expect(KOPRU_ISTEK_SINIRI_MS - enUzun).toBeLessThanOrEqual(5_000);
  expect(KOPRU_ISTEK_SINIRI_MS).toBeLessThan(ISLEM_ZAMAN_ASIMI_MS);
  expect(ISLEM_ZAMAN_ASIMI_MS).toBeLessThan(ARAC_BUTCESI_MS);
});

let sinirlar: number[];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 18, 0, 0) });
  sinirlar = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    sinirlar.push(ms);
    const k = new AbortController();
    setTimeout(() => k.abort(new DOMException("süre", "TimeoutError")), ms);
    return k.signal;
  });
});

afterEach(async () => {
  await istemcileriKapat();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Köprünün bir isteğe yanıtı: `sn` saniye sonra sayfa (`govde`) ya da köprü hatası (`hata`); `null`: hiç yanıt yok. */
type Adim = { sn: number; govde?: string; hata?: string } | null;

const zarf = (govde: string): Response => {
  const bayt = new TextEncoder().encode(govde);
  return Response.json({ durum: 200, basliklar: { "content-type": "text/html; charset=utf-8" }, govde: Buffer.from(bayt).toString("base64"), govde_bayt: bayt.byteLength });
};

/** Sahte köprü bağlaması: sırayla `adimlar`; her isteğin sinyali saklanır. */
function kopru(adimlar: Adim[]) {
  const sinyaller: AbortSignal[] = [];
  const baglama = {
    fetch: (_adres: string, init: RequestInit): Promise<Response> => {
      const adim = adimlar[Math.min(sinyaller.length, adimlar.length - 1)]!;
      sinyaller.push(init.signal!);
      return new Promise((coz) => {
        if (adim !== null) setTimeout(() => coz(adim.hata === undefined ? zarf(adim.govde ?? LISTE) : Response.json({ hata: adim.hata, ayrinti: null }, { status: 503 })), adim.sn * 1000);
      });
    },
  };
  return { sinyaller, env: { UA_ILETISIM: "https://ornek.test", TLS_KOPRUSU: baglama } as unknown as Env };
}

/** Çağrıyı koşturur; yanıtı, kaçıncı saniyede geldiğini ve o anda kesilmiş istekleri döner. */
async function cagir(adimlar: Adim[], govde: unknown, islem = "ara", ek: CagirSecenekleri = {}) {
  const k = kopru(adimlar);
  const bas = Date.now();
  let sn = Number.NaN;
  let kesik: boolean[] = [];
  const bekleyen = kaynakCagirAyrintili(k.env, "kvkk", islem, govde, { gunluk: () => undefined, ...ek }).then((y: TrIsciYaniti) => {
    sn = (Date.now() - bas) / 1000;
    kesik = k.sinyaller.map((s) => s.aborted);
    return y;
  });
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(60_000);
  return { sonuc: (await bekleyen).sonuc, sn, kesik, istek: k.sinyaller.length };
}

const hata = (sebep: string, ayrinti: string) => ({ tamam: false, sebep, ayrinti });

describe("koprulu kaynak", () => {
  test("soguk_koprude_27_saniyelik_yanit_beklenir", async () => {
    const { sonuc, sn } = await cagir([{ sn: 27 }], {});
    expect(sonuc.tamam, JSON.stringify(sonuc)).toBe(true);
    expect(sn).toBe(27);
    expect(sinirlar).toEqual([KOPRU_ISTEK_SINIRI_MS]);
  });

  test("yanitsiz_istek_kopru_sinirinda_birakilir", async () => {
    const { sonuc, sn, kesik } = await cagir([null], {});
    expect(sonuc).toEqual(hata("zaman_asimi", "TimeoutError"));
    expect(sn).toBe(KOPRU_ISTEK_SINIRI_MS / 1000);
    expect(kesik).toEqual([true]);
  });

  // Kapı köprüden önce vazgeçerse ajan köprünün neden yanıt veremediğini hiç görmez.
  test.each([
    [12, "zaman_asimi", "zaman_asimi", "kopru_zaman_asimi"], // yinelemesiyle 24. sn
    [23, "isinma", "tr_isci_cevrimdisi", "kopru_isinma"],
  ])("koprunun_%d_saniyede_gelen_hata_kodu_kapiya_ulasir: %s", async (sn, kod, sebep, ayrinti) => {
    expect((await cagir([{ sn, hata: kod }], {})).sonuc).toEqual(hata(sebep, ayrinti));
  });

  // Canlıda ölçüldü (28 Aralık 2026): uyanan Container `/health`e yanıt verdi ama çıkışı hazır değildi, ilk istek 2,8 sn'de `ag_yok` aldı; iki dakika sonra aynı istek 1,5 sn'de geldi.
  describe("uyanan koprunun agi gec gelir", () => {
    test("siteye_ulasamayan_istek_beklenip_yeniden_denenir", async () => {
      const { sonuc, sn, istek } = await cagir([{ sn: 3, hata: "ag_yok" }, { sn: 1 }], {});
      expect(sonuc.tamam, JSON.stringify(sonuc)).toBe(true);
      expect([istek, sn]).toEqual([2, 6]); // 3 + 2 bekleme + 1
    });

    test("ag_gelmezse_en_cok_uc_kez_yeniden_denenir_ve_koprunun_hatasi_doner", async () => {
      const { sonuc, sn, istek } = await cagir([{ sn: 1, hata: "ag_yok" }], {});
      expect(sonuc).toEqual(hata("tr_isci_cevrimdisi", "kopru_ag_yok"));
      expect([istek, sn]).toEqual([4, 16]); // 4 × 1 + 2 + 4 + 6
    });

    test("askida_kalan_ilk_istek_bir_kez_yinelenir", async () => {
      const { sonuc, sn, istek } = await cagir([{ sn: 15, hata: "zaman_asimi" }, { sn: 2 }], {});
      expect(sonuc.tamam, JSON.stringify(sonuc)).toBe(true);
      expect([istek, sn]).toEqual([2, 17]);
      expect((await cagir([{ sn: 13, hata: "zaman_asimi" }], {})).istek).toBe(2);
    });

    test("yinelemeler_istegin_sure_sinirini_asmaz", async () => {
      for (const adimlar of [[{ sn: 14, hata: "zaman_asimi" }, null], [{ sn: 14, hata: "hazir_degil" }]] as Adim[][]) {
        const { sonuc, sn, istek, kesik } = await cagir(adimlar, {});
        expect(sonuc).toEqual(hata("zaman_asimi", "TimeoutError"));
        expect([istek, sn]).toEqual([2, KOPRU_ISTEK_SINIRI_MS / 1000]);
        expect(kesik[1]).toBe(true); // uçuştaki yineleme kesildi
      }
      // Beklemedeyken süre dolarsa yeni istek çıkmaz.
      const { istek } = await cagir([{ sn: 13, hata: "ag_yok" }, { sn: 12, hata: "ag_yok" }], {});
      expect(istek).toBe(2);
    });

    // Köprü az önce yanıt verdiyse ağı vardır: yavaş olan sitedir, ikinci istek ona yük olur.
    describe("kopru_uyanikken_yinelenmez", () => {
      /** Aynı köprüye art arda çağrılar; her çağrıdan sonra o ana dek giden istek sayısı. */
      async function artArda(adimlar: Adim[], araliklarSn: number[], ek: CagirSecenekleri = {}): Promise<{ istekler: number[]; sonuclar: TrIsciYaniti["sonuc"][] }> {
        const k = kopru(adimlar);
        const [istekler, sonuclar]: [number[], TrIsciYaniti["sonuc"][]] = [[], []];
        for (const sn of araliklarSn) {
          const y = kaynakCagirAyrintili(k.env, "kvkk", "ara", {}, { gunluk: () => undefined, ...ek });
          await vi.dynamicImportSettled();
          await vi.advanceTimersByTimeAsync(sn * 1000);
          sonuclar.push((await y).sonuc);
          istekler.push(k.sinyaller.length);
        }
        return { istekler, sonuclar };
      }

      test("yanit veren köprüden sonra yavaş site: tek istek; köprü uyuyacak kadar beklenince yeniden iki", async () => {
        const { istekler, sonuclar } = await artArda([{ sn: 1 }, { sn: 12, hata: "zaman_asimi" }], [40, 220, 40]);
        expect(sonuclar[1]).toEqual(hata("zaman_asimi", "kopru_zaman_asimi"));
        expect(istekler).toEqual([1, 2, 4]);
      });

      test("hiç yanıt vermeyen yavaş sitede yalnız ilk çağrı yinelenir", async () => {
        expect((await artArda([{ sn: 12, hata: "zaman_asimi" }], [40, 40, 40])).istekler).toEqual([2, 3, 4]);
        // Toplu çağrının 20 sn'sinde yineleme yarıda kesilir: uyanıklık yine de yazılmış olmalıdır.
        const yavas: Adim = { sn: 12, hata: "zaman_asimi" };
        expect((await artArda([yavas, null, yavas, null, yavas, null], [40, 40, 40], { kisaSure: true })).istekler).toEqual([2, 3, 4]);
      });

      test.each(["tls", "baglanti"])("siteye ulaşan köprü uyanıktır: %s", async (kod) => {
        const { istekler } = await artArda([{ sn: 1, hata: kod }, { sn: 12, hata: "zaman_asimi" }], [40, 40]);
        expect(istekler).toEqual([1, 2]);
      });

      // Bağlantıyı reddeden site de `ag_yok` görünür (ECONNREFUSED): ona ısrar edilmez.
      test("ağ hatası sürerse sonraki çağrılar tek istektir", async () => {
        expect((await artArda([{ sn: 1, hata: "ag_yok" }], [40, 40, 40])).istekler).toEqual([4, 5, 6]);
        expect((await artArda([{ sn: 1 }, { sn: 1, hata: "ag_yok" }], [40, 40])).istekler).toEqual([1, 2]);
      });
    });

    // Bağlantıyı siteden biri kesmiş olabilir (`isinma` dâhil): kendiliğinden yinelenmez.
    test.each(["isinma", "mesgul", "tls", "baglanti", "ic_hata"])("yinelenmez: %s", async (kod) => {
      expect((await cagir([{ sn: 1, hata: kod }], {})).istek).toBe(1);
    });

    test("toplu_cagrinin_20_saniyesine_sigar", async () => {
      const { sonuc, sn } = await cagir([{ sn: 3, hata: "ag_yok" }, { sn: 2, hata: "ag_yok" }, { sn: 2 }], {}, "ara", { kisaSure: true });
      expect(sonuc.tamam, JSON.stringify(sonuc)).toBe(true);
      expect(sn).toBe(13);
    });
  });

  // `getir({karar_no})` iki istektir: arama uzarsa sayfa isteği işlem sınırına çarpar ve uçuşta kalmaz (bekçi yuvayı bırakınca siteye ikinci istek sürmesin).
  test("iki_istekli_getir_islem_sinirinda_kesilir", async () => {
    const { sonuc, sn, kesik } = await cagir([{ sn: 28 }, null], { karar_no: "2024/2196" }, "getir");
    expect(sonuc).toEqual(hata("zaman_asimi", "islem_suresi"));
    expect(sn).toBe(ISLEM_ZAMAN_ASIMI_MS / 1000);
    expect(kesik).toHaveLength(2);
    expect(kesik[1]).toBe(true); // uçuştaki sayfa isteği (ilk istek yanıtlanmıştı)
  });

  // Toplu çağrının işleri 45 sn'de kesilir (`toplu/pay.ts`).
  test("kisa_sure_koprulu_kaynakta_da_20_saniyedir", async () => {
    const { sonuc, sn } = await cagir([null], {}, "ara", { kisaSure: true });
    expect(sonuc).toEqual(hata("zaman_asimi", "TimeoutError"));
    expect(sn).toBe(ZAMAN_ASIMI_MS / 1000);
  });

  // Süre kaynağın adına değil çıkış yoluna bağlıdır: aynı kaynak köprüsüz olsaydı 20 sn beklenirdi.
  test("sure_egress_alanina_baglidir", async () => {
    const m = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { egress?: string }> };
    m.kaynaklar["kvkk"]!.egress = "worker";
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    const { sonuc, sn } = await cagir([null], {}, "ara", { manifestler: m as unknown as CagirManifestleri });
    expect(sonuc).toEqual(hata("zaman_asimi", "TimeoutError"));
    expect(sn).toBe(ZAMAN_ASIMI_MS / 1000);
  });
});
