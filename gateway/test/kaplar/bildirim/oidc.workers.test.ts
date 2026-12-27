// GitHub Actions kimlik belgesinin denetimi (tasarım 2026-12-27 proje aboneliği §8.1, §9). Anahtar çifti burada üretilir; ağa çıkılmaz.

import { createLocalJWKSet, createRemoteJWKSet, customFetch, exportJWK, generateKeyPair, SignJWT, type JWK, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { GITHUB_KOKENI, githubAnahtarlari, kimligiDogrula, KimlikDenetlenemedi } from "../../../kaplar/bildirim/src/oidc";

const HEDEF = "https://bildirim.example.com";
/** 14 Ocak 2027 07.43 İstanbul: gerçek saatten uzak, denetimin verilen ana baktığı böyle görülür. */
const AN = new Date(Date.UTC(2027, 0, 14, 4, 43));
const SN = Math.floor(AN.getTime() / 1_000);
const KID = "anahtar-1";
const JWKS_ADRESI = `${GITHUB_KOKENI}/.well-known/jwks`;

let cift: CryptoKeyPair;
let yabanci: CryptoKeyPair;
let jwks: { keys: JWK[] };
let anahtarlar: JWTVerifyGetKey;

beforeAll(async () => {
  cift = await generateKeyPair("RS256", { extractable: true });
  yabanci = await generateKeyPair("RS256", { extractable: true });
  jwks = { keys: [{ ...(await exportJWK(cift.publicKey)), kid: KID, alg: "RS256", use: "sig" }] };
  anahtarlar = createLocalJWKSet(jwks);
});

let yazilan: string[];
beforeEach(() => {
  yazilan = [];
  for (const y of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void yazilan.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(yazilan).toEqual([]);
});

/** GitHub belgesindeki talepler (değerler uydurma). `undefined` verilen talep belgeye hiç yazılmaz. */
const talepler = (ek: Record<string, unknown> = {}): Record<string, unknown> => ({
  iss: GITHUB_KOKENI,
  aud: HEDEF,
  sub: "repo:ornek/magaza:ref:refs/heads/main",
  repository: "ornek/magaza",
  repository_id: "123456789",
  event_name: "schedule",
  ref: "refs/heads/main",
  iat: SN - 5,
  nbf: SN - 605,
  exp: SN + 295,
  ...ek,
});
const belge = (ek: Record<string, unknown> = {}, o: { anahtar?: CryptoKey; kid?: string } = {}): Promise<string> =>
  new SignJWT(JSON.parse(JSON.stringify(talepler(ek)))).setProtectedHeader({ alg: "RS256", typ: "JWT", kid: o.kid ?? KID }).sign(o.anahtar ?? cift.privateKey);
const istek = (yetki: string | null): Request => new Request(`${HEDEF}/v1/haberler`, { headers: yetki === null ? {} : { authorization: yetki } });
const dogrula = (yetki: string | null, a: JWTVerifyGetKey = anahtarlar) => kimligiDogrula(istek(yetki), { hedefKitle: HEDEF, anahtarlar: a, an: AN });
const belgeyle = async (ek: Record<string, unknown> = {}) => dogrula(`Bearer ${await belge(ek)}`);

const b64 = (x: unknown): string => btoa(typeof x === "string" ? x : JSON.stringify(x)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

describe("geçerli belge", () => {
  test("depo numarasını ve dalı verir", async () => {
    expect(await belgeyle()).toEqual({ depoNo: "123456789", ref: "refs/heads/main" });
  });

  test("deponun adı ve sahibi karara girmez: taşınan depo aynı numarayla geçer", async () => {
    expect(await belgeyle({ repository: "baska-hesap/yeni-ad", sub: "repo:baska-hesap/yeni-ad:ref:refs/heads/main" })).toEqual({ depoNo: "123456789", ref: "refs/heads/main" });
    expect(await belgeyle({ repository: undefined })).toEqual({ depoNo: "123456789", ref: "refs/heads/main" });
  });

  test.each(["schedule", "workflow_dispatch", "push"])("«%s» olayı kabul edilir", async (event_name) => {
    expect(await belgeyle({ event_name })).not.toBeNull();
  });

  test("dal burada denetlenmez, olduğu gibi verilir", async () => {
    expect(await belgeyle({ ref: "refs/tags/v1" })).toEqual({ depoNo: "123456789", ref: "refs/tags/v1" });
  });

  test("şema adı büyük küçük harf ayırmaz", async () => {
    expect(await dogrula(`bearer ${await belge()}`)).not.toBeNull();
  });
});

describe("başlık", () => {
  test("başlık yoksa ya da biçimi bozuksa kimlik yoktur", async () => {
    const b = await belge();
    for (const yetki of [null, "", "Bearer", "Bearer ", b, `Basic ${b}`, `Bearer ${b} ${b}`, `Bearer ${b}, Bearer ${b}`, `Bearer "${b}"`, "Bearer a.b.c", "Bearer a.b", `Bearer ${b}.x`]) {
      expect(await dogrula(yetki), String(yetki).slice(0, 20)).toBeNull();
    }
  });

  test("100.000 karakterlik başlık hızla reddedilir", async () => {
    const bas = performance.now();
    expect(await dogrula(`Bearer ${"a".repeat(50_000)} ${"=".repeat(50_000)}`)).toBeNull();
    expect(await dogrula(`Bearer ${" ".repeat(50_000)}${"=".repeat(50_000)}`)).toBeNull();
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

describe("imza", () => {
  test("başka anahtarla imzalı, sonradan değiştirilmiş ve imzasız belge reddedilir", async () => {
    expect(await dogrula(`Bearer ${await belge({}, { anahtar: yabanci.privateKey })}`)).toBeNull();
    const [bas, , imza] = (await belge()).split(".");
    expect(await dogrula(`Bearer ${bas}.${b64(talepler({ repository_id: "1" }))}.${imza}`)).toBeNull();
    expect(await dogrula(`Bearer ${bas}.${b64(talepler())}.`)).toBeNull();
  });

  test("RS256 dışındaki algoritma anahtar aranmadan reddedilir", async () => {
    const sorulan = vi.fn(anahtarlar);
    expect(await dogrula(`Bearer ${b64({ alg: "none", kid: KID })}.${b64(talepler())}.`, sorulan)).toBeNull();
    // Açık anahtarı HMAC sırrı sayan bilinen saldırı.
    const sir = new TextEncoder().encode(JSON.stringify(jwks.keys[0]));
    expect(await dogrula(`Bearer ${await new SignJWT(talepler()).setProtectedHeader({ alg: "HS256", kid: KID }).sign(sir)}`, sorulan)).toBeNull();
    const ps = await generateKeyPair("PS256");
    expect(await dogrula(`Bearer ${await new SignJWT(talepler()).setProtectedHeader({ alg: "PS256", kid: KID }).sign(ps.privateKey)}`, sorulan)).toBeNull();
    expect(sorulan).not.toHaveBeenCalled();
  });

  test("bilinmeyen anahtar numarası kimliksizliktir, sunucu arızası değil", async () => {
    expect(await dogrula(`Bearer ${await belge({}, { kid: "yok" })}`)).toBeNull();
  });
});

describe("talepler", () => {
  test.each([
    ["düzenleyen başka", { iss: "https://token.actions.example.com" }],
    ["düzenleyenin sonunda eğik çizgi", { iss: `${GITHUB_KOKENI}/` }],
    ["düzenleyen yok", { iss: undefined }],
    ["hedef kitle başka", { aud: "https://github.com/ornek" }],
    ["hedef kitlenin sonunda eğik çizgi", { aud: `${HEDEF}/` }],
    ["hedef kitle bizimle birlikte başkası", { aud: [HEDEF, "https://baska.example.com"] }],
    ["hedef kitle yok", { aud: undefined }],
    ["süresi geçmiş", { exp: SN - 61 }],
    ["süresi yazılmamış", { exp: undefined }],
    ["süre sayı değil", { exp: String(SN + 300) }],
    ["henüz başlamamış", { nbf: SN + 61 }],
    ["gelecekte düzenlenmiş", { iat: SN + 61 }],
    ["düzenlenme anı yok", { iat: undefined }],
    ["bir günden eski", { iat: SN - 86_400 - 61 }],
    ["depo numarası yok", { repository_id: undefined }],
    ["depo numarası sayı türünde", { repository_id: 123456789 }],
    ["depo numarası boş", { repository_id: "" }],
    ["depo numarasında harf", { repository_id: "12a" }],
    ["depo numarasında satır sonu", { repository_id: "123456789\n" }],
    ["depo numarası 21 hane", { repository_id: "1".repeat(21) }],
    ["dal yok", { ref: undefined }],
    ["dal metin değil", { ref: ["refs/heads/main"] }],
    ["olay yok", { event_name: undefined }],
    ["olay liste", { event_name: ["push"] }],
    ["olay büyük harfli", { event_name: "PUSH" }],
  ])("%s: reddedilir", async (_ad, ek) => {
    expect(await belgeyle(ek)).toBeNull();
  });

  test.each(["pull_request", "pull_request_target", "issue_comment", "issues", "workflow_run", "repository_dispatch", "constructor", ""])("«%s» olayı ana daldan da gelse reddedilir", async (event_name) => {
    expect(await belgeyle({ event_name })).toBeNull();
  });

  test("saat sapması 60 saniyeye kadar hoş görülür", async () => {
    for (const ek of [{ exp: SN - 59 }, { nbf: SN + 60 }, { iat: SN + 60 }]) expect(await belgeyle(ek), JSON.stringify(ek)).not.toBeNull();
  });

  test("20 haneli depo numarası geçer", async () => {
    expect((await belgeyle({ repository_id: "9".repeat(20) }))?.depoNo).toBe("9".repeat(20));
  });
});

describe("anahtarlar alınamazsa", () => {
  const zamanAsimi = Object.assign(new Error("süre"), { name: "TimeoutError" });
  test.each<[string, () => Promise<Response>]>([
    ["ağ hatası", () => Promise.reject(new TypeError("ağ yok"))],
    ["süre aşımı", () => Promise.reject(zamanAsimi)],
    ["500", async () => new Response("", { status: 500 })],
    ["yönlendirme", async () => new Response(null, { status: 302, headers: { location: "https://baska.example.com/" } })],
    ["JSON değil", async () => new Response("<html>")],
    ["anahtar kümesi değil", async () => Response.json({ hata: "yok" })],
  ])("%s: null değil KimlikDenetlenemedi", async (_ad, getir) => {
    const b = await belge();
    const hata = await dogrula(`Bearer ${b}`, createRemoteJWKSet(new URL(JWKS_ADRESI), { [customFetch]: getir })).then(
      () => null,
      (h: unknown) => h,
    );
    expect(hata).toBeInstanceOf(KimlikDenetlenemedi);
    expect(String((hata as Error).message)).not.toContain(b.slice(0, 20));
  });

  test("biçimi bozuk başlıkta anahtar aranmaz: arıza sırasında da kimliksizdir", async () => {
    const bozuk = createRemoteJWKSet(new URL(JWKS_ADRESI), { [customFetch]: () => Promise.reject(new TypeError("ağ yok")) });
    expect(await dogrula(null, bozuk)).toBeNull();
    expect(await dogrula("Bearer a.b.c", bozuk)).toBeNull();
  });
});

describe("githubAnahtarlari", () => {
  test("GitHub'ın adresinden alır, saklar, bilinmeyen anahtarda en çok 30 saniyede bir yeniler", async () => {
    const getir = vi.mocked(globalThis.fetch);
    const t0 = Date.now();
    const saat = vi.spyOn(Date, "now").mockReturnValue(t0);
    const sor = async (kid = KID) => dogrula(`Bearer ${await belge({}, { kid })}`, githubAnahtarlari());

    getir.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(sor()).rejects.toBeInstanceOf(KimlikDenetlenemedi);

    getir.mockImplementation(async () => Response.json(jwks));
    expect(await sor()).not.toBeNull();
    expect(getir).toHaveBeenCalledTimes(2);
    const [adres, secenek] = getir.mock.calls[1]!;
    expect(String(adres)).toBe(JWKS_ADRESI);
    expect((secenek as RequestInit).signal).toBeInstanceOf(AbortSignal);

    // İkinci istek ve bilinmeyen anahtar numarası: yeni ağ çağrısı yok.
    expect(await sor()).not.toBeNull();
    expect(await sor("yok")).toBeNull();
    expect(getir).toHaveBeenCalledTimes(2);

    // Anahtar değişti: 30 saniye sonra bilinmeyen numara listeyi yeniletir.
    saat.mockReturnValue(t0 + 31_000);
    getir.mockImplementation(async () => Response.json({ keys: [{ ...jwks.keys[0], kid: "anahtar-2" }] }));
    expect(await sor("anahtar-2")).not.toBeNull();
    expect(getir).toHaveBeenCalledTimes(3);

    // Liste 10 dakikadan eskiyse bilinen anahtar için de yeniden alınır.
    saat.mockReturnValue(t0 + 31_000 + 600_001);
    expect(await sor("anahtar-2")).not.toBeNull();
    expect(getir).toHaveBeenCalledTimes(4);
  });
});
