// TLS köprüsü istemcisi (`src/kaynak/kopru.ts`) ve `egress: kap` bağlaması (`src/kaynak/cagir.ts` `istemciAl`).
//
// Köprünün Container tarafı (`kaplar/tls-koprusu/`) GERÇEK çekirdekle (`istekIsle`) çalışır; yalnız `https` taşıması sahtedir. Böylece kapı istemcisi ile köprü
// arasındaki tel sözleşmesi iki yönde de sınanır. Canlı kaynağa HİÇ istek atılmaz: global `fetch` her testte patlatılır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { istekIsle } from "../../kaplar/tls-koprusu/sunucu/sunucu.mjs";
import type { Tasima, TasimaYaniti } from "../../kaplar/tls-koprusu/sunucu/tasima.mjs";
import type { Env } from "../../src/env";
import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { BAGLANTI_KESILDI_DEVRE_SN, KaynakIstemcisi, type IstemciManifesti } from "../../src/kaynak/istemci";
import { kaydet, adaptorBul, adaptorSil, type Adaptor } from "../../src/kaynak/kayit";
import { kopruBaglamasi, kopruFetch, type KopruBaglamasi } from "../../src/kaynak/kopru";
import testManifestleri from "../manifestler/aktif.json";
import { UA, manifestAl, sahteAg, sahteSaat, html } from "./yardimci";

const KVKK = "https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri?page=2";
const KVKK_MANIFEST: IstemciManifesti = { ...manifestAl("aym"), izinli_hostlar: ["www.kvkk.gov.tr", "kvkk.gov.tr"] };

type Kayit = { adres: string; govde: { url: string; ua: string; basliklar: Record<string, string> } };
type SahteBaglama = KopruBaglamasi & { cagrilar: Kayit[] };

const kaynakYaniti = (durum: number, govde = "", basliklar: Record<string, string | string[]> = {}): TasimaYaniti => ({ durum, basliklar, govde: Buffer.from(govde, "utf8") });

/** Gerçek köprü çekirdeğine (istekIsle) bağlı sahte servis bağlaması; `tasima` kaynağın yanıtını üretir (ağa çıkmaz). */
function koprulu(tasima: Tasima): SahteBaglama {
  const cagrilar: Kayit[] = [];
  return {
    cagrilar,
    async fetch(adres, init) {
      const govde = String(init?.body);
      cagrilar.push({ adres, govde: JSON.parse(govde) });
      const s = await istekIsle({ yontem: init?.method ?? "GET", yol: new URL(adres).pathname, govde }, { tasima, gunluk: () => undefined });
      return new Response(JSON.stringify(s.govde), { status: s.durum, headers: { "content-type": "application/json" } });
    },
  };
}

/** Köprü yanıtını elle kuran sahte bağlama (hata eşleme ve biçimsiz yanıt vakaları için). */
const sabitBaglama = (yanit: () => Response | Promise<Response>): KopruBaglamasi => ({ fetch: async () => yanit() });
const jsonYaniti = (govde: unknown, durum = 200): Response => new Response(JSON.stringify(govde), { status: durum, headers: { "content-type": "application/json" } });
const istekBasliklari = (ek: Record<string, string> = {}): Headers => new Headers({ "user-agent": UA, ...ek });
const getir = (baglama: KopruBaglamasi, adres = KVKK, init: RequestInit = {}) => kopruFetch(baglama)(adres, { method: "GET", headers: istekBasliklari(), redirect: "manual", ...init });

async function hatayiYakala(is: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await is;
  } catch (hata) {
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    return hata as AdaptorHatasi;
  }
  throw new Error("hata bekleniyordu");
}

/** `kopru.ts` `YENIDEN_DENEME_MS`: köprünün ağı gelmediğinde beklenen süreler burada yaşanmaz (süreleri `kopru-suresi.test.ts` sahte saatle sınar). */
const YENIDEN_DENEME_BEKLEMELERI: readonly unknown[] = [2_000, 4_000, 6_000];
const gercekZamanlayici = globalThis.setTimeout;

let globalFetch: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubGlobal("setTimeout", (islev: () => void, ms?: number) => gercekZamanlayici(islev, YENIDEN_DENEME_BEKLEMELERI.includes(ms) ? 0 : ms));
  globalFetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("canlı ağ yasak: global fetch çağrıldı");
  });
});
afterEach(async () => {
  vi.stubGlobal("setTimeout", gercekZamanlayici);
  expect(globalFetch).not.toHaveBeenCalled();
  globalFetch.mockRestore();
  await istemcileriKapat();
});

describe("kopruFetch: istek (kapı → köprü)", () => {
  test("tel_biciminde_yalniz_adres_ua_ve_izinli_basliklar_gider: çerez, yetkilendirme ve diğer başlıklar düşer", async () => {
    const b = koprulu(async () => kaynakYaniti(200, "<p>tamam</p>"));
    const y = await getir(b, KVKK, {
      headers: istekBasliklari({ accept: "text/html", "accept-language": "tr", cookie: "oturum=gizli", authorization: "Bearer x", "x-baska": "1", referer: "https://x.example/" }),
    });
    expect(y.status).toBe(200);
    expect(b.cagrilar).toHaveLength(1);
    expect(b.cagrilar[0]).toEqual({
      adres: "https://tls-koprusu/getir",
      govde: { url: KVKK, ua: UA, basliklar: { accept: "text/html", "accept-language": "tr" } },
    });
  });

  test("yalniz_get: POST ve gövdeli istek ağa çıkmadan reddedilir", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    for (const init of [{ method: "POST" }, { method: "POST", body: "a=1" }, { method: "GET", body: "a=1" }, { method: "put" }] satisfies RequestInit[]) {
      const h = await hatayiYakala(kopruFetch(b)(KVKK, { headers: istekBasliklari(), ...init }));
      expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "kopru_yalniz_get"]);
    }
    expect(b.cagrilar).toHaveLength(0);
  });

  test("UA yoksa yapılandırma hatası (köprü dürüst UA'sız istek kabul etmez)", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    const h = await hatayiYakala(kopruFetch(b)(KVKK, { method: "GET", headers: new Headers() }));
    expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "yapilandirma"]);
    expect(b.cagrilar).toHaveLength(0);
  });

  test("UA ASCII değilse ya da denetim karakteri taşıyorsa köprüye HİÇ gidilmez: ayristirma/kopru_ua_ascii_degil (R3 M-9: kvkk sessizce `kopru_reddetti` ile kapanmasın)", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    // Node'un `Headers`'ı 255'in üstündeki karakteri (ğ, ş, sıfır genişlikli boşluk) bile kuramaz; Latin-1 aralığı (ç, ÿ) ve denetim karakterleri burada sınanır.
    for (const ua of [`${UA}\u00e7`, `${UA}\u00ff`, `${UA}\u0001`, `${UA}\u007f`, `${UA}\u0080`]) {
      const h = await hatayiYakala(kopruFetch(b)(KVKK, { method: "GET", headers: new Headers({ "user-agent": ua }) }));
      expect([h.sebep, h.ayrinti, h.retryAfterSn], JSON.stringify(ua)).toEqual(["ayristirma", "kopru_ua_ascii_degil", null]);
    }
    expect(b.cagrilar).toHaveLength(0);
  });

  test("yazdırılabilir ASCII UA (boşluk, parantez, @, +) köprüye iletilir", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    await getir(b);
    expect(b.cagrilar[0]!.govde.ua).toBe(UA);
  });

  test("URL ve Request girdileri kabul edilir", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    await kopruFetch(b)(new URL(KVKK), { headers: istekBasliklari() });
    await kopruFetch(b)(new Request(KVKK, { headers: istekBasliklari() }) as unknown as RequestInfo, { headers: istekBasliklari() });
    expect(b.cagrilar.map((c) => c.govde.url)).toEqual([KVKK, KVKK]);
  });

  test("iptal sinyali bağlamaya iletilir ve iptal `zaman_asimi` olarak yayılır", async () => {
    let sinyal: AbortSignal | null | undefined;
    const b: KopruBaglamasi = {
      fetch: async (_a, init) => {
        sinyal = init?.signal;
        throw new DOMException("zaman aşımı", "TimeoutError");
      },
    };
    const k = new AbortController();
    await expect(kopruFetch(b)(KVKK, { headers: istekBasliklari(), signal: k.signal })).rejects.toMatchObject({ name: "TimeoutError" });
    expect(sinyal).toBe(k.signal);
  });
});

describe("kopruFetch: yanıt (köprü → kapı)", () => {
  test("gövde bayt bayt aynı gelir (Türkçe karakterler dahil); content-type korunur", async () => {
    const metin = "<h1>Kişisel Verileri Koruma Kurulu: ğüşıöç ĞÜŞİÖÇ</h1>";
    const b = koprulu(async () => kaynakYaniti(200, metin, { "content-type": "text/html; charset=utf-8" }));
    const y = await getir(b);
    expect(y.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await y.text()).toBe(metin);
  });

  test("ikili gövde (PDF baytları) bozulmaz", async () => {
    const ham = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0xfe, 0x80, 0x0a]);
    const b = koprulu(async () => ({ durum: 200, basliklar: { "content-type": "application/pdf" }, govde: ham }));
    const y = await getir(b);
    expect(Buffer.from(await y.arrayBuffer())).toEqual(ham);
  });

  test("kaynagin_durum_kodu_aynen_gecer (404, 429, 500, 526) ve set-cookie/server başlıkları gelmez", async () => {
    for (const kod of [404, 429, 500, 503, 526]) {
      const b = koprulu(async () => kaynakYaniti(kod, "hata", { "set-cookie": "a=1", server: "nginx", "content-type": "text/html" }));
      const y = await getir(b);
      expect(y.status).toBe(kod);
      expect(y.headers.getSetCookie()).toEqual([]);
      expect(y.headers.get("server")).toBeNull();
      expect(y.headers.get("content-type")).toBe("text/html");
    }
  });

  test("yonlendirme_izlenmez: 302 location ile olduğu gibi döner, köprüye tek istek gider", async () => {
    const b = koprulu(async () => kaynakYaniti(302, "", { location: "https://www.kvkk.gov.tr/" }));
    const y = await getir(b);
    expect(y.status).toBe(302);
    expect(y.headers.get("location")).toBe("https://www.kvkk.gov.tr/");
    expect(b.cagrilar).toHaveLength(1);
  });

  test("kesilen yanıt: okunan kısım verilir, sonra akış ağ hatasıyla biter; `kesildi` yalnız mantıksal değer olabilir", async () => {
    const zarf = (kesildi: unknown) => ({ durum: 503, basliklar: { "retry-after": "60" }, govde: Buffer.from("yarım").toString("base64"), govde_bayt: 6, kesildi });
    const y = await getir(sabitBaglama(() => jsonYaniti(zarf(true))));
    expect([y.status, y.headers.get("retry-after")]).toEqual([503, "60"]);
    const okuyucu = y.body!.getReader();
    expect(Buffer.from((await okuyucu.read()).value!).toString("utf8")).toBe("yarım");
    await expect(okuyucu.read()).rejects.toBeInstanceOf(TypeError);
    expect(await (await getir(sabitBaglama(() => jsonYaniti(zarf(false))))).text()).toBe("yarım");
    const h = await hatayiYakala(getir(sabitBaglama(() => jsonYaniti(zarf("evet")))));
    expect([h.sebep, h.ayrinti]).toEqual(["tr_isci_cevrimdisi", "kopru_yaniti_gecersiz"]);
  });

  test("gövdesiz durum kodları (204, 205, 304) gövdesiz Response olur", async () => {
    for (const kod of [204, 205, 304]) {
      const y = await getir(koprulu(async () => kaynakYaniti(kod)));
      expect(y.status).toBe(kod);
      expect(y.body).toBeNull();
    }
  });
});

describe("kopruFetch: köprü hata kodlarının eşlenmesi", () => {
  const hataBaglamasi = (hata: string, durum: number) => sabitBaglama(() => jsonYaniti({ hata, ayrinti: "kod" }, durum));

  test.each([
    ["tls", 502, "tls", "kopru_tls", null],
    ["zaman_asimi", 504, "zaman_asimi", "kopru_zaman_asimi", null],
    ["govde_cok_buyuk", 502, "ayristirma", "govde_cok_buyuk", null],
    ["govde_cozulemedi", 502, "ayristirma", "yanit_cozulemedi", null],
    ["desteklenmeyen_kodlama", 502, "ayristirma", "yanit_cozulemedi", null],
    ["mesgul", 503, "tr_isci_cevrimdisi", "kopru_mesgul", null],
    ["hazir_degil", 503, "tr_isci_cevrimdisi", "kopru_hazir_degil", null],
    ["isinma", 503, "tr_isci_cevrimdisi", "kopru_isinma", null],
    ["ag_yok", 503, "tr_isci_cevrimdisi", "kopru_ag_yok", null],
    ["gecersiz_istek", 400, "ayristirma", "kopru_reddetti", null],
    ["izinsiz_adres", 400, "ayristirma", "kopru_reddetti", null],
    ["gecersiz_ua", 400, "ayristirma", "kopru_reddetti", null],
    ["izinsiz_baslik", 400, "ayristirma", "kopru_reddetti", null],
    ["istek_cok_buyuk", 413, "ayristirma", "kopru_reddetti", null],
    ["ic_hata", 500, "tr_isci_cevrimdisi", "kopru_hatasi", null],
    ["yok", 404, "tr_isci_cevrimdisi", "kopru_hatasi", null],
    ["yontem_yok", 405, "tr_isci_cevrimdisi", "kopru_hatasi", null],
    ["hic_bilinmeyen_kod", 500, "tr_isci_cevrimdisi", "kopru_hatasi", null],
  ])("%s → %s/%s", async (kod, durum, sebep, ayrinti, retry) => {
    const h = await hatayiYakala(getir(hataBaglamasi(kod, durum)));
    expect([h.sebep, h.ayrinti, h.retryAfterSn]).toEqual([sebep, ayrinti, retry]);
  });

  test.each([
    ["dns", "kopru_zaman_asimi_dns"],
    ["tcp", "kopru_zaman_asimi_tcp"],
    ["tls", "kopru_zaman_asimi_tls"],
    ["yanit", "kopru_zaman_asimi_yanit"],
    ["govde", "kopru_zaman_asimi_govde"],
    ["ZAMAN_ASIMI", "kopru_zaman_asimi"],
    ["https://www.kvkk.gov.tr/", "kopru_zaman_asimi"],
  ])("zaman aşımı evresi %s → %s", async (evre, ayrinti) => {
    const h = await hatayiYakala(getir(sabitBaglama(() => jsonYaniti({ hata: "zaman_asimi", ayrinti: evre }, 504))));
    expect([h.sebep, h.ayrinti]).toEqual(["zaman_asimi", ayrinti]);
  });

  test("baglanti → baglanti_kesildi: en az 30 dk devre (manifest süresi daha uzunsa o)", async () => {
    const h = await hatayiYakala(getir(hataBaglamasi("baglanti", 502)));
    expect([h.sebep, h.ayrinti, h.retryAfterSn]).toEqual(["baglanti_kesildi", "kopru_baglanti", BAGLANTI_KESILDI_DEVRE_SN]);
    const uzun = await hatayiYakala(kopruFetch(hataBaglamasi("baglanti", 502), { devreKesiciSn: 7200 })(KVKK, { headers: istekBasliklari() }));
    expect(uzun.retryAfterSn).toBe(7200);
  });

  test("köprünün kendi ayrıntısı ve adres hata iletisine SIZMAZ", async () => {
    const b = sabitBaglama(() => jsonYaniti({ hata: "tls", ayrinti: "https://www.kvkk.gov.tr/gizli?q=terim" }, 502));
    const h = await hatayiYakala(getir(b));
    expect(JSON.stringify([h.message, h.ayrinti])).not.toMatch(/kvkk|gizli|terim|https?:/);
  });

  test("köprüye erişilemezse (bağlama fırlatır) tr_isci_cevrimdisi/kopru_erisilemedi; ileti sızmaz", async () => {
    const b = sabitBaglama(() => {
      throw new Error(`Worker çöktü ${KVKK}`);
    });
    const h = await hatayiYakala(getir(b));
    expect([h.sebep, h.ayrinti]).toEqual(["tr_isci_cevrimdisi", "kopru_erisilemedi"]);
    expect(h.message).not.toContain("kvkk");
  });

  test.each([
    ["JSON olmayan 200 gövdesi", () => new Response("<html>1101</html>", { status: 200 })],
    ["JSON olmayan 502 gövdesi", () => new Response("Bad gateway", { status: 502 })],
    ["JSON dizisi", () => jsonYaniti([1, 2])],
    ["hata kodsuz 500", () => jsonYaniti({ mesaj: "x" }, 500)],
    ["durum eksik", () => jsonYaniti({ basliklar: {}, govde: "", govde_bayt: 0 })],
    ["durum 99", () => jsonYaniti({ durum: 99, basliklar: {}, govde: "", govde_bayt: 0 })],
    ["durum 600", () => jsonYaniti({ durum: 600, basliklar: {}, govde: "", govde_bayt: 0 })],
    ["durum kesirli", () => jsonYaniti({ durum: 200.5, basliklar: {}, govde: "", govde_bayt: 0 })],
    ["başlıklar dizi", () => jsonYaniti({ durum: 200, basliklar: [], govde: "", govde_bayt: 0 })],
    ["başlık değeri sayı", () => jsonYaniti({ durum: 200, basliklar: { etag: 5 }, govde: "", govde_bayt: 0 })],
    ["başlık adı geçersiz", () => jsonYaniti({ durum: 200, basliklar: { "kotu ad": "x" }, govde: "", govde_bayt: 0 })],
    ["gövde base64 değil", () => jsonYaniti({ durum: 200, basliklar: {}, govde: "***", govde_bayt: 3 })],
    ["bayt sayısı uyuşmaz", () => jsonYaniti({ durum: 200, basliklar: {}, govde: Buffer.from("abc").toString("base64"), govde_bayt: 4 })],
    ["gövde sınırın üstünde", () => jsonYaniti({ durum: 200, basliklar: {}, govde: "", govde_bayt: 9 * 1024 * 1024 })],
  ])("biçimsiz köprü yanıtı kabul edilmez: %s", async (_ad, yanit) => {
    const h = await hatayiYakala(getir(sabitBaglama(yanit)));
    expect(h.sebep).toBe("tr_isci_cevrimdisi");
    expect(["kopru_yaniti_gecersiz", "kopru_erisilemedi", "kopru_hatasi"]).toContain(h.ayrinti);
  });
});

describe("kopruBaglamasi (env okuma)", () => {
  test("yalnız `fetch` işlevi taşıyan nesne bağlama sayılır", () => {
    const env = (v: unknown) => ({ TLS_KOPRUSU: v }) as unknown as Env;
    const b = { fetch: async () => new Response("x") };
    expect(kopruBaglamasi(env(b))).toBe(b);
    for (const bos of [undefined, null, "kopru", 5, {}, { fetch: "değil" }]) expect(kopruBaglamasi(env(bos)), JSON.stringify(bos)).toBeUndefined();
    expect(kopruBaglamasi({} as Env)).toBeUndefined();
  });
});

describe("KaynakIstemcisi köprü üzerinden", () => {
  const istemciYap = (b: KopruBaglamasi, saat = sahteSaat()) => ({ saat, istemci: new KaynakIstemcisi(KVKK_MANIFEST, UA, { fetchFn: kopruFetch(b), saat, gunluk: () => undefined }) });

  test("sayfa_alinir: metin çözülür, istek köprüye tek kez gider", async () => {
    const b = koprulu(async () => kaynakYaniti(200, "<p>karar özeti</p>", { "content-type": "text/html; charset=utf-8" }));
    const { istemci } = istemciYap(b);
    const y = await istemci.metinAl("GET", KVKK);
    expect(y.metin).toBe("<p>karar özeti</p>");
    expect(y.durum).toBe(200);
    expect(b.cagrilar).toHaveLength(1);
    expect(b.cagrilar[0]!.govde.url).toBe(KVKK);
    expect(b.cagrilar[0]!.govde.ua).toBe(UA);
  });

  test("izinli_yonlendirme_kapi_tarafinda_izlenir: her sıçrama ayrı köprü isteği", async () => {
    const b = koprulu(async (url) => (url.pathname === "/eski" ? kaynakYaniti(301, "", { location: "https://kvkk.gov.tr/yeni" }) : kaynakYaniti(200, "yeni")));
    const { istemci } = istemciYap(b);
    const y = await istemci.metinAl("GET", "https://www.kvkk.gov.tr/eski");
    expect(y.metin).toBe("yeni");
    expect(b.cagrilar.map((c) => c.govde.url)).toEqual(["https://www.kvkk.gov.tr/eski", "https://kvkk.gov.tr/yeni"]);
  });

  test("izinsiz_yonlendirme_reddedilir: ikinci köprü isteği atılmaz", async () => {
    const b = koprulu(async () => kaynakYaniti(302, "", { location: "https://evil.example/sizdir" }));
    const { istemci } = istemciYap(b);
    const h = await hatayiYakala(istemci.metinAl("GET", KVKK));
    expect([h.sebep, h.ayrinti]).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
    expect(b.cagrilar).toHaveLength(1);
  });

  test("kapi_izin_listesi_koprudan_once_calisir: izinsiz adres köprüye hiç gitmez", async () => {
    const b = koprulu(async () => kaynakYaniti(200));
    const { istemci } = istemciYap(b);
    for (const url of ["https://evil.example/x", "http://www.kvkk.gov.tr/x", "https://127.0.0.1/x"]) {
      const h = await hatayiYakala(istemci.metinAl("GET", url));
      expect(h.sebep, url).toBe("ayristirma");
    }
    expect(b.cagrilar).toHaveLength(0);
  });

  test("kaynak_404_ve_526_kapida_http_hatasi: köprü hatası değil, kaynağın durumu", async () => {
    for (const kod of [404, 526]) {
      const h = await hatayiYakala(istemciYap(koprulu(async () => kaynakYaniti(kod, "yok"))).istemci.metinAl("GET", KVKK));
      expect(h.sebep).toBe(`http_${kod}`);
    }
  });

  test("yarida_kalan_hata_yaniti: kaynak yanıtı kestiyse baglanti_kesildi, ama kaynağın Retry-After'ı kaybolmaz; takıldıysa durum koduyla sınıflanır (son inceleme 1 M-1)", async () => {
    const al = async (durum: number, basliklar: Record<string, string>, kesildi?: true) =>
      hatayiYakala(istemciYap(koprulu(async () => ({ ...kaynakYaniti(durum, "yarım", basliklar), ...(kesildi ? { kesildi } : {}) }))).istemci.metinAl("GET", KVKK));
    for (const [durum, basliklar, sure] of [
      [429, { "retry-after": "7200" }, 7200],
      [503, { "retry-after": "3600" }, 3600],
      [503, { "retry-after": "60" }, BAGLANTI_KESILDI_DEVRE_SN],
      [503, {}, BAGLANTI_KESILDI_DEVRE_SN],
    ] as const) {
      const h = await al(durum, basliklar, true);
      expect([h.sebep, h.retryAfterSn], `${durum} ${JSON.stringify(basliklar)}`).toEqual(["baglanti_kesildi", sure]);
    }
    const takildi = await al(503, { "retry-after": "3600" });
    expect([takildi.sebep, takildi.ayrinti, takildi.retryAfterSn]).toEqual(["http_503", "HTTP 503", 3600]);
  });

  test("tls_ve_baglanti_hatalari_istemci_sebeplerine_donusur", async () => {
    const tls = await hatayiYakala(istemciYap(koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" })))).istemci.metinAl("GET", KVKK));
    expect(tls.sebep).toBe("tls");
    const kopuk = await hatayiYakala(istemciYap(koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "ECONNRESET" })))).istemci.metinAl("GET", KVKK));
    expect([kopuk.sebep, kopuk.retryAfterSn]).toEqual(["baglanti_kesildi", BAGLANTI_KESILDI_DEVRE_SN]);
  });

  test("ag_hatasi_kendiliginden_yinelenir: uyanan köprünün geçici ağ hatası çağırana dönmez", async () => {
    let sira = 0;
    const b = koprulu(async () => {
      sira += 1;
      if (sira === 1) throw Object.assign(new Error("getaddrinfo EAI_AGAIN"), { code: "EAI_AGAIN" });
      return kaynakYaniti(200, "tamam");
    });
    const { istemci } = istemciYap(b);
    expect((await istemci.metinAl("GET", KVKK)).metin).toBe("tamam");
    expect(b.cagrilar).toHaveLength(2);
  });

  test("hiz_beklemesi_kapi_istemcisinde: ardışık iki istek arasında manifest hızı beklenir", async () => {
    const b = koprulu(async () => kaynakYaniti(200, "x"));
    const { istemci, saat } = istemciYap(b);
    await istemci.metinAl("GET", KVKK);
    await istemci.metinAl("GET", KVKK);
    expect(b.cagrilar).toHaveLength(2);
    expect(saat.bekler.length).toBe(1);
    expect(saat.bekler[0]).toBeGreaterThan(0);
  });
});

describe("egress: kap — kaynak çağırıcısı", () => {
  const ENV_BAGLAMASIZ = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
  const envBaglamali = (b: KopruBaglamasi) => ({ UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: b }) as unknown as Env;

  /** `aym` kaynağını `kap` egress'li ve kvkk izin listeli yapan test manifesti. */
  function kapManifesti(egress = "kap"): CagirManifestleri {
    const kopya = structuredClone(testManifestleri) as unknown as { kaynaklar: Record<string, Record<string, unknown>> };
    Object.assign(kopya.kaynaklar.aym!, { egress, izinli_hostlar: ["www.kvkk.gov.tr", "kvkk.gov.tr"] });
    return kopya as unknown as CagirManifestleri;
  }

  const geriAl: Array<() => void> = [];
  let istekler: string[];
  /** Sahte `aym` adaptörü: `ara` işlemi KVKK adresine bir GET atar ve metni döner. */
  function adaptorKur(): void {
    const onceki = adaptorBul("aym");
    adaptorSil("aym");
    const adaptor: Adaptor = {
      kimlik: "aym",
      islemler: {
        ara: async (istemci) => {
          const y = await istemci.metinAl("GET", KVKK);
          return { ogeler: [], toplam: y.metin.length, uyarilar: [] };
        },
      },
    };
    kaydet(adaptor);
    geriAl.push(() => {
      adaptorSil("aym");
      if (onceki !== undefined) kaydet(onceki);
    });
  }
  beforeEach(() => {
    istekler = [];
    adaptorKur();
  });
  afterEach(() => {
    for (const g of geriAl.splice(0).reverse()) g();
  });

  const AYM_GOVDE = { tip: "BireyselBasvuru", sorgu: "kira" };

  test("baglama_yoksa_acik_hata_ve_duz_fetch_YOK: ayristirma/kopru_yok, global fetch çağrılmaz", async () => {
    const y = await kaynakCagirAyrintili(ENV_BAGLAMASIZ, "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect(y.sonuc).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "kopru_yok" });
    expect(globalFetch).not.toHaveBeenCalled();
  });

  test("baglama_varsa_istek_koprudan_gider_global_fetch_degil", async () => {
    const b = koprulu(async (url) => (istekler.push(url.href), kaynakYaniti(200, "karar listesi")));
    const y = await kaynakCagirAyrintili(envBaglamali(b), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect(y.sonuc).toMatchObject({ tamam: true, veri: { toplam: "karar listesi".length } });
    expect(istekler).toEqual([KVKK]);
    expect(b.cagrilar).toHaveLength(1);
    expect(globalFetch).not.toHaveBeenCalled();
  });

  test("worker_egress_koprulenmez: egress worker iken bağlama yok sayılır (kopru_yok üretilmez), enjekte fetch kullanılır", async () => {
    const ag = sahteAg(html("<p>düz</p>"));
    const b = koprulu(async () => kaynakYaniti(200, "köprü"));
    const y = await kaynakCagirAyrintili(envBaglamali(b), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti("worker"), fetchFn: ag.fetchFn });
    expect(y.sonuc).toMatchObject({ tamam: true });
    expect(ag.cagri).toBe(1);
    expect(b.cagrilar).toHaveLength(0);
    // `kap` olmayan kaynak bağlamasız da çalışır (düz fetch yolu değişmedi).
    const y2 = await kaynakCagirAyrintili(ENV_BAGLAMASIZ, "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti("worker"), fetchFn: sahteAg(html("x")).fetchFn });
    expect(y2.sonuc).toMatchObject({ tamam: true });
  });

  test("enjekte_fetchFn_yalniz_test_dikisi: verilirse kap kaynakta da o kullanılır (üretimde verilmez)", async () => {
    const ag = sahteAg(html("<p>sahte site</p>"));
    const y = await kaynakCagirAyrintili(ENV_BAGLAMASIZ, "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti(), fetchFn: ag.fetchFn });
    expect(y.sonuc).toMatchObject({ tamam: true });
    expect(ag.cagri).toBe(1);
  });

  test("istemci_baglama_basina_onbelleklenir: yeni bağlama eski bağlamaya bağlı istemciyi kullanmaz", async () => {
    const b1 = koprulu(async () => kaynakYaniti(200, "bir"));
    const b2 = koprulu(async () => kaynakYaniti(200, "iki"));
    const manifestler = kapManifesti();
    const a = await kaynakCagirAyrintili(envBaglamali(b1), "aym", "ara", AYM_GOVDE, { manifestler });
    const b = await kaynakCagirAyrintili(envBaglamali(b2), "aym", "ara", AYM_GOVDE, { manifestler });
    expect([a.sonuc, b.sonuc]).toMatchObject([{ veri: { toplam: 3 } }, { veri: { toplam: 3 } }]);
    expect([b1.cagrilar.length, b2.cagrilar.length]).toEqual([1, 1]);
  });

  test("koprunun_hatasi_zarf_sebebine_tasinir: tls ve bağlantı kesilmesi", async () => {
    const tls = koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "CERT_HAS_EXPIRED" })));
    const y = await kaynakCagirAyrintili(envBaglamali(tls), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect(y.sonuc).toMatchObject({ tamam: false, sebep: "tls" });
    const kopuk = koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "ECONNRESET" })));
    const k = await kaynakCagirAyrintili(envBaglamali(kopuk), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect(k.sonuc).toMatchObject({ tamam: false, sebep: "baglanti_kesildi" });
    expect(k.retryAfterSn).toBeGreaterThanOrEqual(BAGLANTI_KESILDI_DEVRE_SN);
  });

  test.each(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH"])(
    "container_yerel_ag_hatasi_%s_kaynak_devresini_ACMAZ: tr_isci_cevrimdisi/kopru_ag_yok, retry_after yok",
    async (kod) => {
      const yerel = koprulu(async () => Promise.reject(Object.assign(new Error(`getaddrinfo ${kod} www.kvkk.gov.tr`), { code: kod })));
      const y = await kaynakCagirAyrintili(envBaglamali(yerel), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
      expect(y.sonuc).toEqual({ tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "kopru_ag_yok" });
      expect(y.retryAfterSn).toBeNull(); // devre açan sebeplerde (baglanti_kesildi ≥ 1800 sn) dolu olurdu
      expect(JSON.stringify(y)).not.toMatch(/kvkk\.gov\.tr/);
    },
  );

  test("kopru_isinma_kaynak_devresini_ACMAZ: Container soğuk başlangıç penceresindeki bağlantı hatası tr_isci_cevrimdisi/kopru_isinma, retry_after yok (R3 I-5)", async () => {
    const isinma = sabitBaglama(() => jsonYaniti({ hata: "isinma", ayrinti: "ilk_cagri" }, 503));
    const y = await kaynakCagirAyrintili(envBaglamali(isinma), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect(y.sonuc).toEqual({ tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "kopru_isinma" });
    expect(y.retryAfterSn).toBeNull(); // `baglanti` (≥ 1800 sn devre) olarak kalsaydı dolu olurdu
    expect(JSON.stringify(y)).not.toMatch(/kvkk\.gov\.tr/);
  });

  test("kaynak_tarafi_kopma_ile_yerel_ag_hatasi_ayrimi: ECONNRESET devre sebebi, ENOTFOUND değil", async () => {
    const kopma = await kaynakCagirAyrintili(envBaglamali(koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "ECONNRESET" })))), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    const yerel = await kaynakCagirAyrintili(envBaglamali(koprulu(async () => Promise.reject(Object.assign(new Error("x"), { code: "ENOTFOUND" })))), "aym", "ara", AYM_GOVDE, { manifestler: kapManifesti() });
    expect([kopma.sonuc, yerel.sonuc].map((s) => (s.tamam ? null : s.sebep))).toEqual(["baglanti_kesildi", "tr_isci_cevrimdisi"]);
    expect(kopma.retryAfterSn).not.toBeNull();
    expect(yerel.retryAfterSn).toBeNull();
  });
});
