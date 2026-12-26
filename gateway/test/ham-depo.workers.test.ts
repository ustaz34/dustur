// Ham belge deposu testleri (Task 13) — Workers çalışma zamanında (Miniflare), tamamen yerel: HAM (R2) yerel benzetimdir.
//
// Test yalıtımı: kova her testten önce boşaltılır (`beforeEach`). `put`/`head` çağrılarını saymak için bağlama bir sarmalayıcıyla
// verilir; `hamYaz` `{ HAM }` ister (`ARSIV_SICAK` verilirse yazılan bayt `r2_bayt` sayacına da girer: `ham-depo-kota.workers.test.ts`).

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";

import type { Env } from "../src/env";
import { hamYaz } from "../src/ham-depo";
import { Belge } from "../src/tipler";

// --- yardımcılar ----------------------------------------------------------------------------------

function bytlaBase64(bayt: Uint8Array): string {
  let ikili = "";
  for (const b of bayt) ikili += String.fromCharCode(b);
  return btoa(ikili);
}

async function shaHex(bayt: Uint8Array): Promise<string> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", bayt as BufferSource));
  return [...ozet].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const ICERIK = new TextEncoder().encode("<html><body><p>Sentetik karar metni: çğıöşü</p></body></html>");

async function belgeYap(ek: Record<string, unknown> = {}, bayt: Uint8Array = ICERIK): Promise<Belge> {
  return Belge.parse({
    kunye: null,
    mime: "text/html",
    metin: "Sentetik karar metni.",
    ham_sha256: await shaHex(bayt),
    ham_b64: bytlaBase64(bayt),
    ...ek,
  });
}

async function kovaBosalt(): Promise<void> {
  let imlec: string | undefined;
  do {
    const liste = await env.HAM.list({ cursor: imlec });
    await Promise.all(liste.objects.map((o) => env.HAM.delete(o.key)));
    imlec = liste.truncated ? liste.cursor : undefined;
  } while (imlec !== undefined);
}

async function anahtarlar(): Promise<string[]> {
  return (await env.HAM.list()).objects.map((o) => o.key);
}

/** `put`/`head` çağrılarını sayan sarmalayıcı (gerçek bağlamaya iletir). */
function sayanEnv(): { env: Pick<Env, "HAM">; sayac: { put: number; head: number }; putSecenekleri: R2PutOptions[] } {
  const sayac = { put: 0, head: 0 };
  const putSecenekleri: R2PutOptions[] = [];
  const HAM = new Proxy(env.HAM, {
    get(hedef, ad) {
      if (ad === "put") {
        return (...args: Parameters<R2Bucket["put"]>) => {
          sayac.put++;
          putSecenekleri.push((args[2] ?? {}) as R2PutOptions);
          return hedef.put(...args);
        };
      }
      if (ad === "head") {
        return (...args: Parameters<R2Bucket["head"]>) => {
          sayac.head++;
          return hedef.head(...args);
        };
      }
      const deger = Reflect.get(hedef, ad) as unknown;
      return typeof deger === "function" ? deger.bind(hedef) : deger;
    },
  });
  return { env: { HAM }, sayac, putSecenekleri };
}

beforeEach(kovaBosalt);

// --- testler --------------------------------------------------------------------------------------

describe("hamYaz", () => {
  test("anahtar ham/<kaynak>/<kimlik>/<ham_sha256>; içerik çözülmüş baytlardır; içerik türü ve sha256 sağlaması kaydedilir", async () => {
    const b = await belgeYap();
    const anahtar = (await hamYaz(env, "yargitay", "yargitay:5f0c7a3e", b))?.anahtar;
    expect(anahtar).toBe(`ham/yargitay/yargitay%3A5f0c7a3e/${b.ham_sha256}`);
    const nesne = await env.HAM.get(anahtar!);
    expect(nesne).not.toBeNull();
    expect(new Uint8Array(await nesne!.arrayBuffer())).toEqual(ICERIK);
    expect(nesne!.httpMetadata?.contentType).toBe("text/html");
    const sag = nesne!.checksums.sha256;
    expect(sag).toBeDefined();
    expect([...new Uint8Array(sag!)].map((x) => x.toString(16).padStart(2, "0")).join("")).toBe(b.ham_sha256);
    expect(await anahtarlar()).toEqual([anahtar]);
  });

  test("test_ayni_sha_ikinci_kez_yazilmaz", async () => {
    const { env: sarili, sayac } = sayanEnv();
    const b = await belgeYap();
    const ilk = await hamYaz(sarili, "bedesten", "bedesten:1", b);
    expect(sayac).toEqual({ put: 1, head: 1 });
    expect(ilk).toEqual({ anahtar: `ham/bedesten/bedesten%3A1/${b.ham_sha256}`, yazildi: true, bayt: ICERIK.length });
    const ikinci = await hamYaz(sarili, "bedesten", "bedesten:1", b);
    expect(ikinci).toEqual({ anahtar: ilk!.anahtar, yazildi: false, bayt: ICERIK.length }); // zaten vardı: bu çağrıda yazılmadı
    expect(sayac).toEqual({ put: 1, head: 2 }); // yazılmadı: yalnız head
    // başka kimlik ya da başka içerik yeni anahtardır
    const baska = await hamYaz(sarili, "bedesten", "bedesten:2", b);
    expect(baska?.anahtar).not.toBe(ilk!.anahtar);
    expect(baska?.yazildi).toBe(true);
    expect(sayac.put).toBe(2);
    expect(await anahtarlar()).toHaveLength(2);
  });

  test("test_ham_b64_bossa_yazilmaz", async () => {
    const { env: sarili, sayac } = sayanEnv();
    const b = await belgeYap();
    expect(await hamYaz(sarili, "bedesten", "bedesten:1", { ...b, ham_b64: null })).toBeNull();
    expect(await hamYaz(sarili, "bedesten", "bedesten:1", { ...b, ham_b64: "" })).toBeNull();
    expect(sayac).toEqual({ put: 0, head: 0 });
    expect(await anahtarlar()).toEqual([]);
  });

  test("bozuk base64 ya da sha256 uyuşmazlığı: null, depoya dokunulmaz", async () => {
    const { env: sarili, sayac } = sayanEnv();
    const b = await belgeYap();
    const yanlisSha = "0".repeat(64);
    const kotuler: Partial<Belge>[] = [
      { ham_sha256: yanlisSha }, // içerik başka
      { ham_b64: "!!!notbase64!!!" },
      { ham_b64: b.ham_b64!.slice(0, -1) }, // uzunluk 4'ün katı değil
      { ham_b64: `${b.ham_b64!.slice(0, 8)} ${b.ham_b64!.slice(8)}` }, // boşluk
      { ham_b64: `${b.ham_b64!.slice(0, 8)}\n${b.ham_b64!.slice(8)}` }, // satır sonu
      { ham_b64: b.ham_b64!.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + "-_" }, // base64url ve dolgusuz
      { ham_b64: "====" },
      { ham_b64: "A===" },
      { ham_b64: `${b.ham_b64}=` },
      { ham_b64: `${b.ham_b64}AAAA`.slice(0, -4) + "AAAA" }, // geçerli ama başka içerik: sha uyuşmaz
      { ham_sha256: "xyz" }, // şema dışı sha (zod'u aşan elle yapılmış belge)
      { ham_sha256: b.ham_sha256.toUpperCase() },
    ];
    for (const ek of kotuler) {
      expect(await hamYaz(sarili, "bedesten", "bedesten:1", { ...b, ...ek }), JSON.stringify(ek).slice(0, 80)).toBeNull();
    }
    expect(sayac).toEqual({ put: 0, head: 0 });
    expect(await anahtarlar()).toEqual([]);
  });

  test("şema üst sınırını aşan ham_b64 yazılmaz", async () => {
    const dev = "A".repeat(4 * Math.ceil((2 * 1024 * 1024) / 3) + 4);
    expect(await hamYaz(env, "bedesten", "bedesten:1", { ...(await belgeYap()), ham_b64: dev })).toBeNull();
    expect(await anahtarlar()).toEqual([]);
  });

  test("kaynak ve kimlik yol güvenli yapılır; boş, '.' ve '..' parçaları null döner", async () => {
    const b = await belgeYap();
    const a1 = (await hamYaz(env, "a/b", "../x", b))?.anahtar;
    expect(a1).toBe(`ham/a%2Fb/..%2Fx/${b.ham_sha256}`); // "/" kaçırılır: ek yol parçası olmaz
    const a2 = (await hamYaz(env, "mevzuat gov", "tür:1#2?3", b))?.anahtar;
    expect(a2).toBe(`ham/mevzuat%20gov/t%C3%BCr%3A1%232%3F3/${b.ham_sha256}`);
    const { env: sarili, sayac } = sayanEnv();
    for (const [kaynak, kimlik] of [
      ["", "k"],
      ["k", ""],
      [".", "k"],
      ["..", "k"],
      ["k", "."],
      ["k", ".."],
      ["\ud800", "k"], // yalnız vekil: encodeURIComponent URIError verir → null
      ["k", "\udc00x"],
    ] as const) {
      expect(await hamYaz(sarili, kaynak, kimlik, b), JSON.stringify([kaynak, kimlik])).toBeNull();
    }
    expect(await hamYaz(sarili, 5 as unknown as string, "k", b)).toBeNull();
    expect(await hamYaz(sarili, "k", undefined as unknown as string, b)).toBeNull();
    expect(sayac).toEqual({ put: 0, head: 0 });
    expect((await anahtarlar()).sort()).toEqual([a1, a2].sort());
  });

  test("anahtar 1024 baytı aşarsa null", async () => {
    const { env: sarili, sayac } = sayanEnv();
    expect(await hamYaz(sarili, "bedesten", "k".repeat(1100), await belgeYap())).toBeNull();
    expect(sayac).toEqual({ put: 0, head: 0 });
  });

  test("içerik türü: Belge.mime doluysa kaydedilir, boşsa kaydedilmez", async () => {
    const { env: sarili, putSecenekleri } = sayanEnv();
    await hamYaz(sarili, "k", "kimlik-1", await belgeYap({ mime: "application/pdf" }));
    expect(putSecenekleri[0]?.httpMetadata).toEqual({ contentType: "application/pdf" });
    const bos = await belgeYap({ mime: "" }, new TextEncoder().encode("başka içerik"));
    await hamYaz(sarili, "k", "kimlik-2", bos);
    expect((putSecenekleri[1]?.httpMetadata as R2HTTPMetadata | undefined)?.contentType).toBeUndefined();
    const nesne = await env.HAM.get(`ham/k/kimlik-2/${bos.ham_sha256}`);
    expect(nesne?.httpMetadata?.contentType).toBeUndefined();
    // put her zaman sha256 sağlaması ister
    expect(putSecenekleri.every((s) => typeof s.sha256 === "string" && /^[0-9a-f]{64}$/.test(s.sha256))).toBe(true);
  });

  test("depo hataları yayılır (veri sorunu değil, altyapı sorunudur)", async () => {
    const headHatali = {
      HAM: new Proxy(env.HAM, {
        get(hedef, ad) {
          if (ad === "head") return async () => Promise.reject(new Error("R2 head başarısız"));
          const deger = Reflect.get(hedef, ad) as unknown;
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      }),
    };
    await expect(hamYaz(headHatali, "k", "kimlik", await belgeYap())).rejects.toThrow("R2 head başarısız");
    const putHatali = {
      HAM: new Proxy(env.HAM, {
        get(hedef, ad) {
          if (ad === "put") return async () => Promise.reject(new Error("R2 put başarısız"));
          const deger = Reflect.get(hedef, ad) as unknown;
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      }),
    };
    await expect(hamYaz(putHatali, "k", "kimlik", await belgeYap())).rejects.toThrow("R2 put başarısız");
  });

  test("büyük içerik (2 MiB) yazılır ve doğrulanır", async () => {
    const buyuk = new Uint8Array(2 * 1024 * 1024);
    for (let i = 0; i < buyuk.length; i++) buyuk[i] = (i * 31 + 7) & 0xff;
    const b = await belgeYap({}, buyuk);
    const anahtar = (await hamYaz(env, "k", "kimlik-buyuk", b))?.anahtar;
    expect(anahtar).toBe(`ham/k/kimlik-buyuk/${b.ham_sha256}`);
    expect((await env.HAM.head(anahtar!))?.size).toBe(buyuk.length);
  });
});
