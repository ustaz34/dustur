// Bildirim Worker'ının HTTP yüzü (tasarım 2026-12-27 proje aboneliği §8.1, §9; biçimler `yuz.ts`te). `Defter` sahtedir, abonelik denetimi gerçektir. Ağa çıkılmaz.

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { aboneligiDenetle } from "../../../kaplar/bildirim/src/esles";
import { anahtarOnbellegi, httpIsle, type AnahtarOnbellegi } from "../../../kaplar/bildirim/src/http";
import { GITHUB_KOKENI } from "../../../kaplar/bildirim/src/oidc";
import { RED, type DefterYuzu, type EsitlemeSonucu, type HaberSayfasi } from "../../../kaplar/bildirim/src/yuz";

const KOK = "https://bildirim.example.com";
const AN = new Date(Date.UTC(2027, 0, 14, 4, 43));
const SN = Math.floor(AN.getTime() / 1_000);
const DEPO = "123456789";
const PROJE = { projeNo: "p0123456789abcdef", dal: "main" };
const GOVDE_AZAMI = 256 * 1_024;

const ABONELIK = { surum: 1, proje: "magaza-uygulamasi", takip: [{ adres: "tr://kanun/6698/m9" }], konular: ["elektronik ticaret"], kurullar: [] };
const SAYFA: HaberSayfasi = {
  haberler: [],
  son: 7,
  dahasi: false,
  durum: {
    proje: "magaza-uygulamasi",
    gazete: { son_okuma: null, son_tam_gun: null, acik_gunler: [], bekleyen_kalem: 0, okunamayan: 0, defter_baslangici: null, takip_calismiyor: false },
    abonelik: { satir: 1, guncelleme: null, kaynak: "github" },
    github: { depo_no: DEPO, dal: "main", son_ugrama: null, sessiz: false },
    teslimat: { bugun_yollanan: 0, gunluk_tavan: 200, tavan_doldu: false, bugun_sinama: 0, sinama_tavani: 50, sinama_tavani_doldu: false, ic_hata: null, uclar: [] },
  },
};
const ESITLENDI: EsitlemeSonucu = { eklenen: ["tr://kanun/6698/m9"], cikan: [], adi_bulunamayan: [], uyarilar: [], tarama_baslangici: "2026-12-28" };

let cift: CryptoKeyPair;
let anahtarlar: JWTVerifyGetKey;
beforeAll(async () => {
  cift = await generateKeyPair("RS256", { extractable: true });
  anahtarlar = createLocalJWKSet({ keys: [{ ...(await exportJWK(cift.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });
});

let cagrilar: [string, ...unknown[]][];
let yazilan: string[];
beforeEach(() => {
  cagrilar = [];
  yazilan = [];
  for (const y of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

const defter = (ek: Partial<DefterYuzu> = {}): DefterYuzu => ({
  depoProjesi: async (no) => (cagrilar.push(["depoProjesi", no]), no === DEPO ? PROJE : null),
  haberler: async (no, sonra) => (cagrilar.push(["haberler", no, sonra]), SAYFA),
  abonelikYaz: async (no, a) => {
    const d = aboneligiDenetle(a);
    if (!d.gecerli) return { tamam: false, neden: RED.abonelik, hatalar: d.hatalar };
    cagrilar.push(["abonelikYaz", no, a]);
    return { tamam: true, veri: ESITLENDI };
  },
  anahtarlar: async () => [{ acik: "whpk_b3JuZWs=", bitis: null }, { acik: "whpk_ZXNraQ==", bitis: "2027-02-01" }],
  cagir: async () => {
    throw new Error("HTTP yüzü RPC'yi çağırmaz");
  },
  ...ek,
});

const belge = (ek: Record<string, unknown> = {}): Promise<string> =>
  new SignJWT({ iss: GITHUB_KOKENI, aud: KOK, repository: "ornek/magaza", repository_id: DEPO, event_name: "schedule", ref: "refs/heads/main", iat: SN, nbf: SN, exp: SN + 300, ...ek })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .sign(cift.privateKey);

type Secenek = { yontem?: string; talepler?: Record<string, unknown> | null; basliklar?: Record<string, string>; govde?: BodyInit; d?: DefterYuzu; a?: JWTVerifyGetKey };
async function sor(yol: string, s: Secenek = {}): Promise<{ durum: number; veri: any; metin: string; basliklar: Headers }> {
  const basliklar = new Headers(s.basliklar);
  if (s.talepler !== null) basliklar.set("authorization", `Bearer ${await belge(s.talepler)}`);
  const y = await httpIsle(new Request(KOK + yol, { method: s.yontem ?? "GET", headers: basliklar, body: s.govde }), { defter: s.d ?? defter(), hedefKitle: KOK, anahtarlar: s.a ?? anahtarlar, an: AN });
  const metin = await y.text();
  // Her yanıtta geçerli olan kurallar.
  expect(y.headers.get("content-type")).toMatch(/^application\/json/);
  // Yalnız başarılı açık anahtar listesi önbelleğe girer.
  expect(y.headers.get("cache-control")).toBe(yol.split("?")[0] === "/v1/anahtar" && y.status === 200 ? "public, max-age=300" : "no-store");
  expect(y.headers.get("x-content-type-options")).toBe("nosniff");
  expect([...y.headers.keys()].filter((b) => b.startsWith("access-control-"))).toEqual([]);
  return { durum: y.status, veri: JSON.parse(metin), metin, basliklar: y.headers };
}
const yaz = (govde: BodyInit = JSON.stringify(ABONELIK), s: Secenek = {}) => sor("/v1/abonelik", { yontem: "PUT", govde, ...s, basliklar: { "content-type": "application/json", ...s.basliklar } });

describe("yol ve yöntem", () => {
  test.each(["/", "/v1", "/v1/", "/v1/haberler/", "/v1/Haberler", "/v2/haberler", "/v1/haberler/1", "//v1/anahtar", "/favicon.ico", "/v1/durum", "/constructor"])("%s: 404, hiçbir şey sızdırmaz", async (yol) => {
    const y = await sor(yol);
    expect([y.durum, y.metin]).toEqual([404, '{"hata":"yol_yok"}']);
    expect(cagrilar).toEqual([]);
  });

  test.each([
    ["POST", "/v1/haberler", "GET"],
    ["OPTIONS", "/v1/haberler", "GET"],
    ["DELETE", "/v1/abonelik", "PUT"],
    ["GET", "/v1/abonelik", "PUT"],
    ["POST", "/v1/anahtar", "GET"],
  ])("%s %s: 405, Allow: %s", async (yontem, yol, izinli) => {
    const y = await sor(yol, { yontem, basliklar: { origin: "https://baska.example.com" } });
    expect([y.durum, y.veri, y.basliklar.get("allow")]).toEqual([405, { hata: "yontem" }, izinli]);
    expect(cagrilar).toEqual([]);
  });
});

describe("kimlik", () => {
  const gecersiz: [string, Record<string, unknown> | null][] = [
    ["belgesiz", null],
    ["süresi geçmiş", { exp: SN - 61 }],
    ["hedef kitlesi başka", { aud: "https://baska.example.com" }],
    ["düzenleyeni başka", { iss: "https://baska.example.com" }],
    ["çekme isteğinden", { event_name: "pull_request" }],
    ["yorumdan", { event_name: "issue_comment" }],
    ["kayıtlı olmayan depo", { repository_id: "987654321" }],
  ];

  test("reddin nedeni anlaşılmaz: her birinde durum, gövde ve başlıklar aynıdır", async () => {
    const yanitlar: string[] = [];
    for (const [, talepler] of gecersiz) {
      for (const y of [await sor("/v1/haberler?sonra=0", { talepler }), await sor("/v1/haberler?sonra=bozuk", { talepler }), await yaz("bozuk", { talepler }), await yaz("x".repeat(GOVDE_AZAMI + 1), { talepler, basliklar: { "content-type": "text/plain" } })]) {
        yanitlar.push(JSON.stringify([y.durum, y.metin, [...y.basliklar]]));
      }
    }
    expect(new Set(yanitlar).size).toBe(1);
    expect(JSON.parse(yanitlar[0]!).slice(0, 2)).toEqual([401, '{"hata":"kimlik"}']);
    expect(cagrilar.every(([ad, no]) => ad === "depoProjesi" && no === "987654321")).toBe(true);
  });

  test("deponun adı değişmiş, numarası aynı: 200", async () => {
    expect((await sor("/v1/haberler?sonra=0", { talepler: { repository: "yeni-hesap/yeni-ad" } })).durum).toBe(200);
  });

  test("anahtarlar alınamazsa 503, defter sorulmaz", async () => {
    const a: JWTVerifyGetKey = async () => {
      throw new TypeError("gizli ağ ayrıntısı");
    };
    for (const y of [await sor("/v1/haberler", { a }), await yaz(undefined, { a })]) expect([y.durum, y.metin]).toEqual([503, '{"hata":"kimlik_denetlenemedi"}']);
    expect(cagrilar).toEqual([]);
    expect(yazilan.join()).not.toContain("gizli");
  });

  test("belge, başlık, depo ve proje adı günlüğe yazılmaz", async () => {
    const b = await belge();
    await sor("/v1/haberler");
    await yaz();
    await sor("/v1/haberler", { talepler: { exp: 1 } });
    await sor("/v1/haberler", { d: defter({ haberler: () => Promise.reject(new Error(`Bearer ${b} ornek/magaza`)) }) });
    const hepsi = yazilan.join("\n");
    for (const s of ["Bearer", b.slice(0, 12), "ornek/magaza", DEPO, "magaza-uygulamasi"]) expect(hepsi).not.toContain(s);
  });
});

describe("GET /v1/haberler: sunucu arızaları", () => {
  const ariza = { kod: "kaynak", ne: "aym kaynağı çalışmıyor", ne_yapmali: "Bakın.", ilk_gun: "2027-01-12", tur: "ariza" as const };
  const al = async (arizalar?: () => Promise<typeof ariza[] | null>) => {
    const basliklar = { authorization: `Bearer ${await belge()}` };
    const y = await httpIsle(new Request(KOK + "/v1/haberler", { headers: basliklar }), { defter: defter(), hedefKitle: KOK, anahtarlar, an: AN, ...(arizalar === undefined ? {} : { arizalar }) });
    expect(y.status).toBe(200);
    return ((await y.json()) as { durum: Record<string, unknown> }).durum;
  };

  test("kapının arızaları duruma eklenir; boş liste de gider", async () => {
    expect((await al(async () => [ariza])).sunucu_arizalari).toEqual([ariza]);
    expect((await al(async () => [])).sunucu_arizalari).toEqual([]);
  });

  test("okunamazsa, fırlatırsa (eski kapı) ya da hiç yoksa alan yoktur", async () => {
    for (const arizalar of [undefined, async () => null, () => Promise.reject(new TypeError("yöntem yok"))]) expect(await al(arizalar)).not.toHaveProperty("sunucu_arizalari");
  });
});

describe("GET /v1/haberler", () => {
  test("proje bu arada silindiyse kayıtlı olmayan depoyla aynı yanıt", async () => {
    const [silinen, yabanci] = [await sor("/v1/haberler", { d: defter({ haberler: async () => null }) }), await sor("/v1/haberler", { d: defter({ depoProjesi: async () => null }) })];
    expect([silinen.durum, silinen.metin]).toEqual([401, yabanci.metin]);
  });
  test("projenin haberlerini istenen sıradan sonra verir", async () => {
    const y = await sor("/v1/haberler?sonra=5");
    expect([y.durum, y.veri]).toEqual([200, SAYFA]);
    expect(cagrilar).toEqual([["depoProjesi", DEPO], ["haberler", PROJE.projeNo, 5]]);
  });

  test("dal aranmaz", async () => {
    expect((await sor("/v1/haberler?sonra=0", { talepler: { ref: "refs/heads/deneme" } })).durum).toBe(200);
  });

  test("`sonra` yazılmamışsa baştan verir", async () => {
    expect((await sor("/v1/haberler")).durum).toBe(200);
    expect(cagrilar.at(-1)).toEqual(["haberler", PROJE.projeNo, 0]);
  });

  test.each(["", "-1", "1.5", "1e3", "%2B1", "01", "00", "%201", "0x10", "abc", "NaN", "null", "%D9%A3", "9007199254740992", "1".repeat(400), "1&sonra=2"])("sonra=%s: 400", async (sonra) => {
    const y = await sor(`/v1/haberler?sonra=${sonra}`);
    expect([y.durum, y.veri]).toEqual([400, { hata: "sonra" }]);
    expect(cagrilar.some(([ad]) => ad === "haberler")).toBe(false);
  });

  test("en büyük güvenli sıra geçer", async () => {
    expect((await sor(`/v1/haberler?sonra=${Number.MAX_SAFE_INTEGER}`)).durum).toBe(200);
  });
});

describe("PUT /v1/abonelik", () => {
  test("listeyi yazar, eklenen ve çıkanı döner", async () => {
    const y = await yaz();
    expect([y.durum, y.veri]).toEqual([200, ESITLENDI]);
    expect(cagrilar).toEqual([["depoProjesi", DEPO], ["abonelikYaz", PROJE.projeNo, ABONELIK]]);
  });

  test.each(["refs/heads/deneme", "refs/heads/main2", "refs/heads/Main", "refs/tags/main", "refs/pull/1/merge", "main", ""])("dal «%s»: 403, liste değişmez", async (ref) => {
    const y = await yaz(undefined, { talepler: { ref } });
    expect([y.durum, y.veri]).toEqual([403, { hata: "dal" }]);
    expect(cagrilar).toEqual([["depoProjesi", DEPO]]);
  });

  test("projenin dalı `main` olmak zorunda değildir", async () => {
    const d = defter({ depoProjesi: async () => ({ projeNo: PROJE.projeNo, dal: "surum/2027" }) });
    expect((await yaz(undefined, { d, talepler: { ref: "refs/heads/surum/2027" } })).durum).toBe(200);
    expect((await yaz(undefined, { d })).durum).toBe(403);
  });

  test("tanınmayan alan (`yerler`): 400, hangi satır olduğu yazılır, saklanmaz", async () => {
    const y = await yaz(JSON.stringify({ ...ABONELIK, takip: [{ adres: "tr://kanun/6698/m9", yerler: ["src/eposta/gonder.ts"] }] }));
    expect(y.durum).toBe(400);
    expect(y.veri.hata).toBe("abonelik_gecersiz");
    expect(y.veri.hatalar.map((h: { satir: string }) => h.satir)).toEqual(["takip[0].yerler"]);
    expect(cagrilar.some(([ad]) => ad === "abonelikYaz")).toBe(false);
  });

  test.each<[string, BodyInit]>([
    ["bozuk JSON", '{"surum":1,'],
    ["boş gövde", ""],
    ["UTF-8 olmayan", new Uint8Array([0x22, 0xff, 0x22])],
    ["JSON'dan sonra yarım kalmış karakter", new Uint8Array([0x7b, 0x7d, 0xc3])],
  ])("%s: 400", async (_ad, govde) => {
    const y = await yaz(govde);
    expect([y.durum, y.veri]).toEqual([400, { hata: "govde" }]);
    expect(cagrilar).toEqual([["depoProjesi", DEPO]]);
  });

  test("parçalara bölünmüş harf bozulmaz", async () => {
    const bayt = new TextEncoder().encode(JSON.stringify({ ...ABONELIK, konular: ["kişisel veri"] }));
    const parcali = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bayt) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    expect((await yaz(parcali)).durum).toBe(200);
    expect(cagrilar.at(-1)).toEqual(["abonelikYaz", PROJE.projeNo, { ...ABONELIK, konular: ["kişisel veri"] }]);
  });

  test("gövdesiz istek: 400", async () => {
    expect((await sor("/v1/abonelik", { yontem: "PUT", basliklar: { "content-type": "application/json" } })).veri).toEqual({ hata: "govde" });
  });

  test("yarıda kopan gövde 400'dür, iç hata değil", async () => {
    const kopan = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode("{"));
        c.error(new Error("bağlantı koptu"));
      },
    });
    const y = await yaz(kopan);
    expect([y.durum, y.veri]).toEqual([400, { hata: "govde" }]);
  });

  test.each(["text/plain", "application/x-www-form-urlencoded", "application/jsonp", "text/json, application/json"])("tür «%s»: 415", async (tur) => {
    const y = await yaz(undefined, { basliklar: { "content-type": tur } });
    expect([y.durum, y.veri]).toEqual([415, { hata: "govde" }]);
  });

  test("tür karakter kümesiyle ve büyük harfle yazılabilir", async () => {
    expect((await yaz(undefined, { basliklar: { "content-type": "Application/JSON; charset=utf-8" } })).durum).toBe(200);
  });

  test("tam 256 KB geçer, bir bayt fazlası 413", async () => {
    const metin = JSON.stringify(ABONELIK);
    expect((await yaz(metin.padEnd(GOVDE_AZAMI, " "))).durum).toBe(200);
    const y = await yaz(metin.padEnd(GOVDE_AZAMI + 1, " "));
    expect([y.durum, y.veri]).toEqual([413, { hata: "govde" }]);
    expect(cagrilar.filter(([ad]) => ad === "abonelikYaz")).toHaveLength(1);
  });

  test("sınır akarken sayılır: `Content-Length`e bakılmaz, fazlası okunmaz", async () => {
    let verilen = 0;
    let birakildi = false;
    const sonsuz = new ReadableStream<Uint8Array>({
      pull(c) {
        verilen += 65_536;
        c.enqueue(new Uint8Array(65_536).fill(0x20));
      },
      cancel() {
        birakildi = true;
      },
    });
    expect((await yaz(sonsuz, { basliklar: { "content-length": "10" } })).durum).toBe(413);
    expect(birakildi).toBe(true);
    expect(verilen).toBeLessThanOrEqual(GOVDE_AZAMI + 4 * 65_536);
  });

  test("proje bu arada silindiyse kayıtlı olmayan depoyla aynı yanıt", async () => {
    const y = await yaz(undefined, { d: defter({ abonelikYaz: async () => ({ tamam: false, neden: RED.proje_yok }) }) });
    expect([y.durum, y.metin]).toEqual([401, '{"hata":"kimlik"}']);
  });

  test("defterin beklenmeyen reddi iç hatadır, nedeni dışarı çıkmaz", async () => {
    const y = await yaz(undefined, { d: defter({ abonelikYaz: async () => ({ tamam: false, neden: RED.depo_var }) }) });
    expect([y.durum, y.metin]).toEqual([500, '{"hata":"ic_hata"}']);
  });
});

describe("GET /v1/anahtar", () => {
  test("kimliksiz verir", async () => {
    const y = await sor("/v1/anahtar", { talepler: null });
    expect([y.durum, y.veri]).toEqual([200, { anahtarlar: [{ acik: "whpk_b3JuZWs=", bitis: null }, { acik: "whpk_ZXNraQ==", bitis: "2027-02-01" }] }]);
  });

  test("defter fazladan alan verse de yalnız açık anahtar ve bitiş günü çıkar", async () => {
    const d = defter({ anahtarlar: async () => [{ acik: "whpk_b3JuZWs=", bitis: null, ozel: "whsk_gizli" } as never] });
    expect((await sor("/v1/anahtar", { talepler: null, d })).metin).toBe('{"anahtarlar":[{"acik":"whpk_b3JuZWs=","bitis":null}]}');
  });
});

test("beklenmeyen hata 500: ileti ve yığın ne yanıtta ne günlükte", async () => {
  const patlar = () => Promise.reject(new Error("SELECT gizli FROM abonelik"));
  const d = defter({ depoProjesi: patlar, anahtarlar: patlar });
  for (const y of [await sor("/v1/haberler", { d }), await yaz(undefined, { d }), await sor("/v1/anahtar", { d }), await sor("/v1/haberler", { d: defter({ haberler: patlar }) })]) {
    expect([y.durum, y.metin]).toEqual([500, '{"hata":"ic_hata"}']);
  }
  expect(yazilan).toHaveLength(4);
  expect(yazilan.join()).not.toMatch(/gizli|SELECT| at /);
});

describe("GET /v1/anahtar önbelleği", () => {
  const sayanDefter = (sayac: { n: number }, oku: () => Promise<{ acik: string; bitis: string | null }[]> = async () => [{ acik: "whpk_b3JuZWs=", bitis: null }]) => defter({ anahtarlar: () => (sayac.n++, oku()) });
  const al = (d: DefterYuzu, onbellek: AnahtarOnbellegi, an = AN) => httpIsle(new Request(KOK + "/v1/anahtar"), { defter: d, hedefKitle: KOK, anahtarlar, an, onbellek });
  const sonra = (sn: number) => new Date(AN.getTime() + sn * 1_000);

  test("5 dakika boyunca defter bir kez okunur, sonra yenilenir", async () => {
    const sayac = { n: 0 };
    const d = sayanDefter(sayac);
    const onbellek = anahtarOnbellegi();
    const metinler: string[] = [];
    for (const sn of [0, 1, 299]) {
      const y = await al(d, onbellek, sonra(sn));
      expect([y.status, y.headers.get("cache-control")]).toEqual([200, "public, max-age=300"]);
      metinler.push(await y.text());
    }
    expect(new Set(metinler).size).toBe(1);
    expect(sayac.n).toBe(1);
    await al(d, onbellek, sonra(300));
    expect(sayac.n).toBe(2);
  });

  test("süren okuma asılıyken ikinci istek kendi okumasıyla yanıt alır", async () => {
    const sayac = { n: 0 };
    const d = sayanDefter(sayac, async () => (sayac.n === 1 ? new Promise<never>(() => {}) : [{ acik: "whpk_b3JuZWs=", bitis: null }]));
    const onbellek = anahtarOnbellegi();
    void al(d, onbellek);
    const ikinci = await Promise.race([al(d, onbellek), new Promise<null>((c) => setTimeout(() => c(null), 2_000))]);
    expect(ikinci?.status).toBe(200);
    expect(sayac.n).toBe(2);
    expect((await al(d, onbellek)).status).toBe(200); // ikinci okumanın kaydı
    expect(sayac.n).toBe(2);
  });

  test("hata önbelleğe girmez", async () => {
    const sayac = { n: 0 };
    let bozuk = true;
    const d = sayanDefter(sayac, async () => {
      if (bozuk) throw new Error("defter yok");
      return [{ acik: "whpk_b3JuZWs=", bitis: null }];
    });
    const onbellek = anahtarOnbellegi();
    const y = await al(d, onbellek);
    expect([y.status, y.headers.get("cache-control")]).toEqual([500, "no-store"]);
    bozuk = false;
    expect((await al(d, onbellek)).status).toBe(200);
    expect(sayac.n).toBe(2);
  });
});
