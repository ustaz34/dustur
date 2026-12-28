// Uyuşmazlık Mahkemesi'nin form araması (POST) öbür kaynak isteklerinden uzun bekler; işlem sınırı (45 sn) aşılmaz. Saat sahtedir (`AbortSignal.timeout` da sahte zamanlayıcıya bağlanır), ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Env } from "../../src/env";
import { istemcileriKapat, kaynakCagirAyrintili, type TrIsciYaniti } from "../../src/kaynak/cagir";
import { html, sahteAg, type SahteIstek } from "./yardimci";

const ENV = { UA_ILETISIM: "https://ornek.test" } as unknown as Env;
const GIZLI = ["__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"].map((ad) => `<input type="hidden" name="${ad}" value="x" />`).join("");
const SAYFA = `<html><body><form method="post" action="./">${GIZLI}<table><tr><td>2026/1</td><td>2026/2</td><td>03/02/2026</td><td><a href='Uploads/2026-1.pdf'>G</a></td></tr></table></form></body></html>`;

/** `sn` saniye sonra yanıt; `null`: hiç yanıt yok. */
const gecikmeli = (sn: number | null): Promise<Response> => new Promise((coz) => void (sn !== null && setTimeout(() => coz(html(SAYFA)), sn * 1000)));

let sinirlar: number[];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 15, 0, 0) });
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
});

/** Çağrıyı koşturur; yanıtı ve kaçıncı saniyede geldiğini döner. */
async function cagir(kaynak: string, islem: string, govde: unknown, gecikme: (istek: SahteIstek) => number | null, ek: { kisaSure?: boolean } = {}): Promise<{ yanit: TrIsciYaniti; sn: number }> {
  const ag = sahteAg((istek) => gecikmeli(gecikme(istek)));
  const bas = Date.now();
  let sn = Number.NaN;
  const bekleyen = kaynakCagirAyrintili(ENV, kaynak, islem, govde, { fetchFn: ag.fetchFn, gunluk: () => undefined, ...ek }).then((y) => {
    sn = (Date.now() - bas) / 1000;
    return y;
  });
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(60_000);
  return { yanit: await bekleyen, sn };
}

const hata = (ayrinti: string) => ({ tamam: false, sebep: "zaman_asimi", ayrinti });
const formda = (get: number, post: number | null) => (i: SahteIstek) => (i.yontem === "GET" ? get : post);

describe("uyusmazlik form araması", () => {
  test.each([{ metin: "görev" }, { esas_no: "2026/1" }, { karar_no: "2026/2" }])("%j: 30 sn süren arama sonucu getirir", async (govde) => {
    const { yanit, sn } = await cagir("uyusmazlik", "ara", govde, formda(1, 30));
    expect(yanit.sonuc.tamam, JSON.stringify(yanit.sonuc)).toBe(true);
    expect(sn).toBe(35); // kova aralığı isteklerin başlangıçları arasındadır: POST 5. sn'de çıkar, 30 sn sürer
  });

  test("yanıtsız POST 35 sn'de bırakılır; yalnız POST'un sınırı uzundur", async () => {
    const { yanit, sn } = await cagir("uyusmazlik", "ara", { metin: "görev" }, formda(1, null));
    expect(yanit.sonuc).toEqual(hata("TimeoutError"));
    expect(sn).toBe(40);
    expect(sinirlar).toEqual([20_000, 35_000]);
  });

  test("form sayfası geç geldiyse işlem sınırı (45 sn) yine geçerlidir", async () => {
    const { yanit, sn } = await cagir("uyusmazlik", "ara", { metin: "görev" }, formda(19, null));
    expect(yanit.sonuc).toEqual(hata("islem_suresi"));
    expect(sn).toBe(45);
  });
});

// Bekçi yuvayı işlem dönünce bırakır: uçuşta kalan arama, sıradaki istekle aynı anda siteye gitmiş olur (`eszamanli: 1`).
test("işlem sınırı dolunca uçuştaki arama da kesilir", async () => {
  const sinyaller: AbortSignal[] = [];
  const ag = sahteAg((istek, _sira, init) => {
    sinyaller.push(init.signal!);
    return gecikmeli(istek.yontem === "GET" ? 19 : null);
  });
  let kesik: boolean[] = [];
  const bekleyen = kaynakCagirAyrintili(ENV, "uyusmazlik", "ara", { metin: "görev" }, { fetchFn: ag.fetchFn, gunluk: () => undefined }).then((y) => {
    kesik = sinyaller.map((s) => s.aborted);
    return y;
  });
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(45_000);
  expect((await bekleyen).sonuc).toEqual(hata("islem_suresi"));
  expect(kesik[1]).toBe(true); // ikinci sinyal uçuştaki aramanındır
});

test("kisaSure: arama da 20 sn'de bırakılır (toplu çağrı)", async () => {
  const { yanit, sn } = await cagir("uyusmazlik", "ara", { metin: "görev" }, formda(1, null), { kisaSure: true });
  expect(yanit.sonuc).toEqual(hata("TimeoutError"));
  expect(sn).toBe(25);
  expect(sinirlar).toEqual([20_000, 20_000]);
});

describe("öbür isteklerin sınırı 20 sn kalır", () => {
  test.each([
    ["uyusmazlik form sayfası", "uyusmazlik", "ara", { metin: "görev" }],
    ["uyusmazlik listesi", "uyusmazlik", "ara", {}],
    ["uyusmazlik belgesi", "uyusmazlik", "getir", { esas_no: "2026/1" }],
    ["aym araması", "aym", "ara", { tip: "BireyselBasvuru", sorgu: "kira" }],
    ["bedesten araması (POST)", "bedesten", "ara", { turler: ["YARGITAYKARARI"] }],
  ])("%s: 25 sn'lik yanıt beklenmez", async (_ad, kaynak, islem, govde) => {
    const { yanit, sn } = await cagir(kaynak, islem, govde, () => 25);
    expect(yanit.sonuc).toEqual(hata("TimeoutError"));
    expect(sn).toBe(20);
    expect(sinirlar).toEqual([20_000]);
  });
});
