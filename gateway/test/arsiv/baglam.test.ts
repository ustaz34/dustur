// Arşiv bağlamı üretim varsayılanları (Görev 4): src/arsiv/baglam.ts. Hiçbir test gerçek ağa, Workers AI'a ya da Vectorize'a gitmez:
// `env.AI` ve `fetch` sahtedir. Metinler sentetiktir.

import { afterEach, describe, expect, test, vi } from "vitest";

import { arsivBaglami, gemmaBelgeMetni, gemmaSorguMetni, type ArsivBaglami } from "../../src/arsiv/baglam";
import { EMBED_MODELI, VEKTOR_BOYUTU } from "../../src/arsiv/tipler";
import type { Env } from "../../src/env";

type AiCagrisi = { model: string; girdi: { input: string[]; dimensions: number }; secenek: { gateway: { id: string; collectLog?: boolean; skipCache?: boolean } } };

const vektor = (n: number): number[] => Array.from({ length: VEKTOR_BOYUTU }, (_, i) => (n + i) / 1000);

function sahteEnv(ozel: Partial<Env> = {}, cagrilar: AiCagrisi[] = []): Env {
  const ai = {
    run: async (model: string, girdi: { input: string[]; dimensions: number }, secenek: { gateway: { id: string; collectLog?: boolean; skipCache?: boolean } }) => {
      cagrilar.push({ model, girdi, secenek });
      return { data: girdi.input.map((m) => vektor(m.length)), usage: { prompt_tokens: 1 } };
    },
  };
  return { AI: ai, ARSIV_VEKTOR: { upsert: async () => ({ mutationId: "m1" }), query: async () => ({ matches: [], count: 0 }) }, AI_GATEWAY_KIMLIGI: "hukuk-arsiv", UA_ILETISIM: "https://iletisim.ornek.test", ...ozel } as unknown as Env;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("arsivBaglami: bağlam kurulumu", () => {
  test("dikisler_env_baglamalarindan_gelir_ve_saat_gercektir", () => {
    const env = sahteEnv();
    const ab = arsivBaglami(env);
    expect(ab.env).toBe(env);
    expect(ab.vektor).toBe(env.ARSIV_VEKTOR);
    const once = Date.now();
    const t = ab.saat().getTime();
    expect(t).toBeGreaterThanOrEqual(once);
    expect(t).toBeLessThanOrEqual(Date.now());
  });
});

describe("ArsivBaglami.vektor: Vectorize v2 tipi", () => {
  test("upsert_yalniz_mutationId_doner_sahte_bu_tiple_derlenir", async () => {
    // Derleme zamanı denetimi: `vektor` dikişi v2 `Vectorize` tipidir (eski `VectorizeIndex` değil); `upsert` sonucu `{ mutationId }`'dir, `count`/`ids` yoktur.
    const sahte: ArsivBaglami["vektor"] = {
      upsert: async () => ({ mutationId: "m1" }),
      query: async () => ({ matches: [], count: 0 }),
      deleteByIds: async () => ({ mutationId: "m2" }),
    };
    const sonuc = await sahte.upsert([{ id: "1", values: vektor(1) }]);
    expect(sonuc.mutationId).toBe("m1");
    // @ts-expect-error eski beta tipindeki `count` v2'de yoktur
    void sonuc.count;
  });
});

describe("arsivBaglami: embed", () => {
  test("embeddinggemma_256_boyut_AI_Gateway_uzerinden_cagrilir", async () => {
    const cagrilar: AiCagrisi[] = [];
    const ab = arsivBaglami(sahteEnv({}, cagrilar));
    const v = await ab.embed(["ab", "abcd"]);
    expect(v).toEqual([vektor(2), vektor(4)]);
    expect(cagrilar).toEqual([{ model: EMBED_MODELI, girdi: { input: ["ab", "abcd"], dimensions: 256 }, secenek: { gateway: { id: "hukuk-arsiv", collectLog: false, skipCache: true } } }]); // metin AI Gateway istek günlüğüne yazılmaz, yanıt önbelleğe alınmaz (M9, M-R6)
  });

  test("buyuk_liste_16li_partilere_bolunur_sira_korunur", async () => {
    const cagrilar: AiCagrisi[] = [];
    const ab = arsivBaglami(sahteEnv({}, cagrilar));
    const metinler = Array.from({ length: 40 }, (_, i) => "x".repeat(i + 1));
    const v = await ab.embed(metinler);
    expect(cagrilar.map((c) => c.girdi.input.length)).toEqual([16, 16, 8]);
    expect(v).toHaveLength(40);
    expect(v.map((x) => x[0])).toEqual(metinler.map((m) => vektor(m.length)[0]));
  });

  test("bos_girdi_AI_cagirmaz", async () => {
    const cagrilar: AiCagrisi[] = [];
    expect(await arsivBaglami(sahteEnv({}, cagrilar)).embed([])).toEqual([]);
    expect(cagrilar).toHaveLength(0);
  });

  test("AI_Gateway_kimligi_yoksa_kapali_basarisiz_AI_cagrilmaz", async () => {
    for (const bos of ["", "   ", undefined]) {
      const cagrilar: AiCagrisi[] = [];
      const ab = arsivBaglami(sahteEnv({ AI_GATEWAY_KIMLIGI: bos as unknown as string }, cagrilar));
      await expect(ab.embed(["a"])).rejects.toThrow("ai_gateway_yapilandirilmamis");
      expect(cagrilar).toHaveLength(0);
    }
  });

  test("gecersiz_yanit_hata_verir_ve_metni_iletiye_yazmaz", async () => {
    const gizli = "GIZLI-BELGE-METNI";
    const yanitlar: unknown[] = [
      { data: [] }, // eksik vektör
      { data: [vektor(1).slice(0, 255)] }, // yanlış boyut
      { data: [[...vektor(1).slice(0, 255), Number.NaN]] }, // sayı olmayan
      {}, // veri yok
      null,
    ];
    for (const yanit of yanitlar) {
      const env = sahteEnv();
      (env.AI as unknown as { run: () => Promise<unknown> }).run = async () => yanit;
      const hata = await arsivBaglami(env)
        .embed([gizli])
        .then(
          () => null,
          (e: unknown) => e as Error,
        );
      expect(hata?.message).toBe("embed_yaniti_gecersiz");
      expect(hata?.message).not.toContain(gizli);
    }
  });

  test("embed_yaniti_embedding_nesneleri_olarak_da_kabul_edilir", async () => {
    const env = sahteEnv();
    (env.AI as unknown as { run: () => Promise<unknown> }).run = async () => ({ data: [{ embedding: vektor(7) }] });
    expect(await arsivBaglami(env).embed(["a"])).toEqual([vektor(7)]);
  });

  test("belge_ve_sorgu_onekleri_olcumdekiyle_ayni", () => {
    expect(gemmaBelgeMetni("kira bedeli")).toBe("title: none | text: kira bedeli");
    expect(gemmaSorguMetni("kira bedeli")).toBe("task: search result | query: kira bedeli");
  });
});

describe("arsivBaglami: hf", () => {
  const HF = "https://huggingface.co/datasets/ornek/depo/resolve/abc123/veri.parquet";

  function sahteFetch(yanit: () => Response) {
    const f = vi.fn(async (_girdi: unknown, _init?: RequestInit) => yanit());
    vi.stubGlobal("fetch", f);
    return f;
  }

  test("range_basligi_iki_ucu_dahil_durust_user_agent_ve_206_doner", async () => {
    const f = sahteFetch(() => new Response("0123456789", { status: 206 }));
    const y = await arsivBaglami(sahteEnv()).hf(HF, [100, 109]);
    expect(y.status).toBe(206);
    expect(await y.text()).toBe("0123456789");
    expect(f).toHaveBeenCalledTimes(1);
    const [girdi, init] = f.mock.calls[0]!;
    expect(String(girdi)).toBe(HF);
    const basliklar = new Headers(init?.headers);
    expect(basliklar.get("range")).toBe("bytes=100-109");
    expect(basliklar.get("user-agent")).toBe("loop-hukuk-altyapi/0.1.0 (+https://iletisim.ornek.test)");
    expect(init?.redirect).toBe("follow");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("aralik_verilmezse_range_basligi_yok", async () => {
    const f = sahteFetch(() => new Response("{}", { status: 200 }));
    const y = await arsivBaglami(sahteEnv()).hf(HF);
    expect(y.status).toBe(200);
    expect(new Headers(f.mock.calls[0]![1]?.headers).has("range")).toBe(false);
  });

  test("aralik_istegine_200_donerse_govde_okunmaz_ve_hata_verilir", async () => {
    let iptal = false;
    const govde = new ReadableStream({
      pull(c) {
        c.enqueue(new Uint8Array(1024));
      },
      cancel() {
        iptal = true;
      },
    });
    sahteFetch(() => new Response(govde, { status: 200 }));
    await expect(arsivBaglami(sahteEnv()).hf(HF, [0, 99])).rejects.toThrow("hf_aralik_desteklenmedi");
    expect(iptal).toBe(true);
  });

  test("yalniz_https_huggingface_co_baska_adrese_istek_cikmaz", async () => {
    const f = sahteFetch(() => new Response("x"));
    const ab = arsivBaglami(sahteEnv());
    for (const adres of [
      "http://huggingface.co/x",
      "https://huggingface.co.kotu.example/x",
      "https://kotu.example/huggingface.co/x",
      "https://cdn.huggingface.co/x",
      "https://huggingface.co:8443/x",
      "https://kullanici:parola@huggingface.co/x",
      "https://mevzuat.gov.tr/x",
      "gecersiz adres",
      "",
    ]) {
      await expect(ab.hf(adres), adres).rejects.toThrow("hf_adresi_gecersiz");
    }
    expect(f).not.toHaveBeenCalled();
  });

  test("gecersiz_aralik_istek_cikmaz", async () => {
    const f = sahteFetch(() => new Response("x", { status: 206 }));
    const ab = arsivBaglami(sahteEnv());
    for (const aralik of [[-1, 5], [10, 5], [0.5, 4], [0, Number.POSITIVE_INFINITY]] as Array<[number, number]>) {
      await expect(ab.hf(HF, aralik), JSON.stringify(aralik)).rejects.toThrow(RangeError);
    }
    expect(f).not.toHaveBeenCalled();
  });

  test("iletisim_adresi_yoksa_kapali_basarisiz_istek_cikmaz", async () => {
    const f = sahteFetch(() => new Response("x", { status: 206 }));
    for (const ua of [undefined, "", "  ", "ornek (kisi)"]) {
      await expect(arsivBaglami(sahteEnv({ UA_ILETISIM: ua })).hf(HF, [0, 1]), String(ua)).rejects.toThrow();
    }
    expect(f).not.toHaveBeenCalled();
  });
});
