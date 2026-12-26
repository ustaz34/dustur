// Karşılaştırma betiğinin kapı yolu (`tools/uyum-proje/kapi.mjs`, `--kapi`). Ağ yok: `getir` ve saat sahtedir. Son bölümde sahte kapı, yanıtı aracın gerçek işleviyle üretir.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { KAPI_ARALIK_MS, kapiKur } from "../../../tools/uyum-proje/kapi.mjs";
import { calistir } from "../../../tools/uyum-proje/karsilastir.mjs";
import { gomuluUyumKaynagi, uyumKontrolZarfi } from "../../src/araclar/uyum";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import aktifJson from "../manifestler/aktif.json";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

type Json = any;
const ADRES = "https://hukuk.ornek.invalid/mcp";
const ANAHTAR = "test-anahtari-gizli-deger";
const ISTEK = { profil: { kisisel_veri: true }, kimlikler: ["kvkk.test.bir"] };

function sahteSaat(simdi = Date.UTC(2026, 11, 24, 9)) {
  let t = simdi;
  return { simdi: () => t, bekle: async (ms: number) => void (t += ms), ilerlet: (ms: number) => void (t += ms) };
}
type Cagri = { url: string; secenek: Json; govde: Json; zaman: number };
/** Akışlı HTTP konuşan sahte kapı. `arac`: `tools/call` sonucunu verir; `ara`: el sıkışmadan önce bütün isteği karşılayabilir. */
function sahteKapi(saat: ReturnType<typeof sahteSaat>, arac: (girdi: Json) => Json | Promise<Json>, ara: (c: Cagri) => Response | null = () => null) {
  const cagrilar: Cagri[] = [];
  const sse = (ileti: Json, basliklar: Record<string, string> = {}) =>
    new Response(`: canlı\n\nevent: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/message" })}\n\nevent: message\ndata: ${JSON.stringify(ileti)}\n\n`, { headers: { "content-type": "text/event-stream", ...basliklar } });
  const getir = async (url: string, secenek: Json): Promise<Response> => {
    const c: Cagri = { url, secenek, govde: JSON.parse(secenek.body), zaman: saat.simdi() };
    cagrilar.push(c);
    const erken = ara(c);
    if (erken !== null) return erken;
    const { id, method, params } = c.govde;
    if (method === "initialize") return sse({ jsonrpc: "2.0", id, result: { protocolVersion: "2025-06-18", capabilities: {} } }, { "mcp-session-id": "oturum-1" });
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    saat.ilerlet(200);
    return sse({ jsonrpc: "2.0", id, result: await arac(params.arguments) });
  };
  return { getir, cagrilar, araclar: () => cagrilar.filter((c) => c.govde.method === "tools/call") };
}
const sonuc = (zarf: Json) => ({ content: [{ type: "text", text: JSON.stringify(zarf) }], structuredContent: zarf });
const kodu = async (is: () => unknown): Promise<string> => {
  try {
    await is();
  } catch (hata) {
    return (hata as { kod: string }).kod;
  }
  throw new Error("hata beklenirdi");
};

describe("kapiKur", () => {
  test("http_adresi_reddedilir: yalnız https; kullanıcı bilgisi, sorgu ve parça taşımaz", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => sonuc({}));
    for (const adres of ["http://hukuk.ornek.invalid/mcp", "http://localhost:8787/mcp", "ftp://ornek.invalid/", "hukuk.ornek.invalid", "", "https://a:b@ornek.invalid/mcp", "https://anahtar@ornek.invalid/mcp", `${ADRES}?anahtar=gizli`, `${ADRES}#gizli`]) {
      expect(await kodu(() => kapiKur({ adres, anahtar: ANAHTAR, getir: k.getir, saat })), adres).toBe("kapi_adresi_gecersiz");
    }
    expect(k.cagrilar).toEqual([]);
  });

  test("anahtar_yoksa_istek_cikmaz", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => sonuc({}));
    for (const anahtar of [undefined, "", "  \n", "iki parça", "satır\nsonu"]) expect(await kodu(() => kapiKur({ adres: ADRES, anahtar, getir: k.getir, saat }))).toBe("kapi_anahtari_yok");
    expect(k.cagrilar).toEqual([]);
  });

  test("el_sikisma_bir_kez_anahtar_yalniz_baslikta", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, (girdi) => sonuc({ girdi }));
    const kapi = kapiKur({ adres: ADRES, anahtar: `${ANAHTAR}\n`, getir: k.getir, saat }); // sırdaki sondaki satır sonu kırpılır
    expect(await kapi.sor(ISTEK)).toEqual({ girdi: ISTEK });
    await kapi.sor(ISTEK);
    expect(k.cagrilar.map((c) => c.govde.method)).toEqual(["initialize", "notifications/initialized", "tools/call", "tools/call"]);
    for (const c of k.cagrilar) {
      expect(c.url).toBe(ADRES);
      expect(c.secenek.headers.authorization).toBe(`Bearer ${ANAHTAR}`);
      expect(c.secenek.redirect).toBe("manual");
      expect(c.secenek.signal).toBeInstanceOf(AbortSignal);
      expect(JSON.stringify(c.govde)).not.toContain(ANAHTAR);
    }
    expect(k.cagrilar.map((c) => c.secenek.headers["mcp-session-id"])).toEqual([undefined, "oturum-1", "oturum-1", "oturum-1"]);
    expect(k.cagrilar.map((c) => c.secenek.headers["mcp-protocol-version"])).toEqual([undefined, "2025-06-18", "2025-06-18", "2025-06-18"]);
    expect(k.araclar()[0]!.govde.params).toEqual({ name: "uyum_kontrol", arguments: ISTEK });
  });

  test("iki_istek_arasi_uc_bucuk_saniye: bitişten sayılır, ilk istekten önce beklenmez", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => sonuc({}));
    const kapi = kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat });
    const basla = saat.simdi();
    for (let i = 0; i < 3; i++) await kapi.sor(ISTEK);
    expect(KAPI_ARALIK_MS).toBe(3500);
    expect(k.araclar().map((c) => c.zaman - basla)).toEqual([0, 3700, 7400]);
    saat.ilerlet(1000);
    await kapi.sor(ISTEK);
    expect(k.araclar()[3]!.zaman - basla).toBe(11_100);
  });

  test("adres_yonlendirmesi_izlenmez", async () => {
    const saat = sahteSaat();
    for (const durum of [301, 302, 307, 308]) {
      const k = sahteKapi(saat, () => sonuc({}), () => new Response(null, { status: durum, headers: { location: "https://baska.invalid/mcp" } }));
      expect(await kodu(() => kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat }).sor(ISTEK)), String(durum)).toBe("kapi_yonlendirme");
      expect(k.cagrilar.map((c) => c.url)).toEqual([ADRES]);
    }
  });

  test("hatalar_sabit_kodla_doner_govde_ve_anahtar_iletide_yok", async () => {
    const govde = `iç hata: ${ANAHTAR} profil çalışan 987654`;
    const http = (status: number) => () => new Response(govde, { status });
    const cagrida = (r: () => Response) => (c: Cagri) => (c.govde.method === "tools/call" ? r() : null);
    const ornekler: [string, Json, (c: Cagri) => Response | null][] = [
      ["kapi_yetkisiz", null, http(401)],
      ["kapi_yetkisiz", null, http(403)],
      ["kapi_http_hatasi", null, http(500)],
      ["kapi_http_hatasi", null, cagrida(http(429))],
      ["kapi_yanit_bicimi", null, cagrida(() => new Response(govde, { headers: { "content-type": "application/json" } }))],
      ["kapi_yanit_bicimi", null, cagrida(() => new Response(`data: ${govde}\n\n`, { headers: { "content-type": "text/event-stream" } }))],
      ["kapi_yanit_bicimi", null, cagrida(() => new Response("", { headers: { "content-type": "text/event-stream" } }))],
      ["kapi_yanit_bicimi", { content: [{ type: "text", text: govde }] }, () => null],
      ["kapi_arac_hatasi", { isError: true, content: [{ type: "text", text: govde }] }, () => null],
      ["kapi_arac_hatasi", null, cagrida(() => Response.json({ jsonrpc: "2.0", id: 2, error: { code: -32602, message: govde } }))],
      ["kapi_baglanti_hatasi", null, () => { throw new TypeError(govde); }],
    ];
    for (const [kod, aracSonucu, ara] of ornekler) {
      const saat = sahteSaat();
      const k = sahteKapi(saat, () => aracSonucu, ara);
      const hata = await kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat }).sor(ISTEK).then(() => null, (h: Json) => h);
      expect(hata?.kod, kod).toBe(kod);
      expect(hata.message).not.toMatch(/987654|gizli/);
      expect(hata.cause).toBeUndefined();
      expect(uyumYasakSozBul(hata.message)).toEqual([]);
    }
  });

  test("http_hatasinin_numarasi_yazilir: gövdesi okunmadan bırakılır", async () => {
    const SONRA = "; bir süre sonra yeniden deneyin";
    for (const [durum, oneri] of [[400, ""], [404, "; adresi denetleyin"], [429, SONRA], [500, SONRA], [503, SONRA]] as const) {
      const saat = sahteSaat();
      let birakildi = false;
      const govde = new ReadableStream({ cancel: () => void (birakildi = true) });
      const k = sahteKapi(saat, () => null, () => new Response(govde, { status: durum }));
      const hata = await kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat }).sor(ISTEK).then(() => null, (h: Json) => h);
      expect(hata.kod).toBe("kapi_http_hatasi");
      expect(hata.message).toBe(`kapı isteği geri çevirdi: HTTP ${durum}${oneri}`);
      expect(birakildi).toBe(true);
    }
  });

  test.each(["application/json", "text/event-stream"])("bir_mib_ustu_yanit_okunmaz: %s", async (tur) => {
    const saat = sahteSaat();
    let uretilen = 0;
    let birakildi = false;
    const k = sahteKapi(saat, () => null, (c) => {
      if (c.govde.method !== "tools/call") return null;
      const bitmeyen = new ReadableStream({
        pull(d) {
          if (uretilen > 8 * 1024 * 1024) return d.close(); // sınır yoksa test yine biter
          uretilen += 65_536;
          d.enqueue(new Uint8Array(65_536).fill(0x20));
        },
        cancel: () => void (birakildi = true),
      });
      return new Response(bitmeyen, { headers: { "content-type": tur } });
    });
    expect(await kodu(() => kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat }).sor(ISTEK))).toBe("kapi_yanit_buyuk");
    expect(uretilen).toBeLessThanOrEqual(1024 * 1024 + 3 * 65_536);
    expect(birakildi).toBe(true);
  });

  test("istek_suresi_60_saniye: toplam süreden az kaldıysa kalan kadar; süre dolunca istek çıkmaz", async () => {
    const sure = vi.spyOn(AbortSignal, "timeout");
    try {
      const saat = sahteSaat();
      const k = sahteKapi(saat, () => sonuc({}));
      const kapi = kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat, bitis: saat.simdi() + 70_000 });
      await kapi.sor(ISTEK); // 0,2 sn sürer, sonraki 3,5 sn bekler
      expect(sure.mock.calls.map(([ms]) => ms)).toEqual([60_000, 60_000, 60_000]);
      saat.ilerlet(40_000);
      await kapi.sor(ISTEK);
      expect(sure.mock.lastCall![0]).toBe(29_800);
      saat.ilerlet(40_000);
      expect(await kodu(() => kapi.sor(ISTEK))).toBe("kapi_suresi_doldu");
      expect(k.araclar()).toHaveLength(2);
    } finally {
      sure.mockRestore();
    }
  });

  test("bildirimin_govdesi_de_birakilir", async () => {
    const saat = sahteSaat();
    let birakildi = false;
    const k = sahteKapi(saat, () => sonuc({}), (c) => (c.govde.method === "notifications/initialized" ? new Response(new ReadableStream({ cancel: () => void (birakildi = true) }), { status: 202 }) : null));
    await kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat }).sor(ISTEK);
    expect(birakildi).toBe(true);
  });

  test("sinirda_istek_cikmaz_ve_bosuna_beklenmez", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => sonuc({}));
    const kur = (kalan: number) => kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat, bitis: saat.simdi() + kalan });
    expect(await kodu(() => kur(0).sor(ISTEK))).toBe("kapi_suresi_doldu"); // tam sınır
    expect(k.cagrilar).toEqual([]);
    const kapi = kur(200 + KAPI_ARALIK_MS); // ilk çağrı 0,2 sn sürer; aralık tam sınırda biter
    await kapi.sor(ISTEK);
    const once = saat.simdi();
    expect(await kodu(() => kapi.sor(ISTEK))).toBe("kapi_suresi_doldu");
    expect(saat.simdi()).toBe(once);
    expect(k.araclar()).toHaveLength(1);
  });

  test("son_saniyedeki_kopma_sureye_sayilir: zamanlayıcı saatten az önce dolabilir", async () => {
    for (const [gecen, kod] of [[9_000, "kapi_suresi_doldu"], [9_999, "kapi_suresi_doldu"], [8_999, "kapi_baglanti_hatasi"]] as const) {
      const saat = sahteSaat();
      const k = sahteKapi(saat, () => null, (c) => {
        if (c.govde.method !== "tools/call") return null;
        saat.ilerlet(gecen);
        throw new DOMException("süre", "TimeoutError");
      });
      expect(await kodu(() => kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat, bitis: saat.simdi() + 10_000 }).sor(ISTEK)), String(gecen)).toBe(kod);
    }
  });

  test("toplam_sure_istek_surerken_dolarsa_baglanti_hatasi_sayilmaz", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => null, (c) => {
      if (c.govde.method !== "tools/call") return null;
      saat.ilerlet(10_000);
      throw new DOMException("süre", "TimeoutError");
    });
    const kur = (bitis: number) => kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: k.getir, saat, bitis });
    expect(await kodu(() => kur(saat.simdi() + 10_000).sor(ISTEK))).toBe("kapi_suresi_doldu");
    expect(await kodu(() => kur(saat.simdi() + 60_000).sor(ISTEK))).toBe("kapi_baglanti_hatasi");
  });

  test("duz_json_yanit_ve_bolunmus_akis_okunur: akış kapanmasa da yanıt gelince durur", async () => {
    const saat = sahteSaat();
    const duz = sahteKapi(saat, () => null, (c) => (c.govde.method === "tools/call" ? Response.json({ jsonrpc: "2.0", id: c.govde.id, result: sonuc({ ad: "düz" }) }) : null));
    expect(await kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: duz.getir, saat }).sor(ISTEK)).toEqual({ ad: "düz" });

    const acik = sahteKapi(saat, () => null, (c) => {
      if (c.govde.method !== "tools/call") return null;
      const ham = new TextEncoder().encode(`event: message\r\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: c.govde.id, result: sonuc({ ad: "şğı" }) })}\r\n\r\n`);
      const akis = new ReadableStream({
        start(d) {
          for (let i = 0; i < ham.length; i++) d.enqueue(ham.slice(i, i + 1)); // çok baytlı harf iki parçaya düşer; akış kapatılmaz
        },
      });
      return new Response(akis, { headers: { "content-type": "text/event-stream; charset=utf-8" } });
    });
    expect(await kapiKur({ adres: ADRES, anahtar: ANAHTAR, getir: acik.getir, saat }).sor(ISTEK)).toEqual({ ad: "şğı" });
  });
});

describe("--kapi", () => {
  const dizinler: string[] = [];
  afterEach(() => {
    for (const yol of dizinler.splice(0)) rmSync(yol, { recursive: true, force: true });
  });
  type Kural = { kimlik: string; surum: number };
  function proje(profil: Json, kurallar: Kural[][]): string {
    const yol = mkdtempSync(join(tmpdir(), "uyum-kapi-"));
    dizinler.push(yol);
    mkdirSync(yol, { recursive: true });
    writeFileSync(join(yol, "profil.json"), JSON.stringify(profil));
    kurallar.forEach((k, i) => {
      const no = String(i + 1).padStart(4, "0");
      writeFileSync(join(yol, `${no}-ornek.md`), `---\nno: "${no}"\ntarih: "2026-12-20"\nvarsayim: {"calisan_sayisi": 987654}\nkurallar: ${JSON.stringify(k)}\nkatalog: "f299c404bf2e"\n---\nSeçilen yol: Örnek.\n`);
    });
    return yol;
  }
  async function kos(dizin: string, getir: Json, saat: ReturnType<typeof sahteSaat>, ek: string[] = [], ortam: Record<string, string> = { HUKUK_MCP_TOKEN: ANAHTAR }) {
    const satirlar: string[] = [];
    const yaz = (s: string) => void satirlar.push(s);
    const kod = await calistir(["--dizin", dizin, "--kapi", ADRES, ...ek], { ortam, getir, saat, yaz, hataYaz: yaz });
    const cikti = satirlar.join("\n");
    expect(cikti).not.toMatch(/gizli-deger|987654/);
    expect(uyumYasakSozBul(cikti), cikti).toEqual([]);
    return { kod, cikti };
  }

  // Aracın gerçek yanıtı: `kimlikler` verilince yanıt hemen hep kırpılmıştır ve istenen kuralların bir kısmı yalnız grubun sayısında durur.
  const PROFIL = { sektor: "e_ticaret", kisisel_veri: true, elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true, odeme_alma: true, calisan_sayisi: 987654, banka_hizmet_saglayicisi: false, abonelik_modeli: false, yurt_disi_aktarim: false };
  const KURALLAR = gomuluUyumKaynagi().katalog.kurallar;
  const DONEBILIR = KURALLAR.filter((k) => k.durum !== "taslak").map(({ kimlik, surum }) => ({ kimlik, surum }));
  const gercekArac = (saat: ReturnType<typeof sahteSaat>) => async (girdi: Json) => {
    const ctx = { env: {}, manifestler: aktifJson as unknown as FederasyonManifestleri, bekci: () => { throw new Error("test ağa çıkamaz"); }, saat: { simdi: saat.simdi, bekle: async () => undefined } } as unknown as FederasyonBaglami;
    return sonuc(JSON.parse(JSON.stringify(await uyumKontrolZarfi(ctx, girdi))));
  };

  test("gercek_yanitta_her_kural_cozulur: sürümü artan, dönmeyen ve aynı kalan ayrılır; görülemeyen kalmaz", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, gercekArac(saat));
    const eskiler = DONEBILIR.filter((r) => r.surum > 1).slice(0, 10).map((r) => r.kimlik);
    const s = await kos(proje(PROFIL, [DONEBILIR.map((r) => (eskiler.includes(r.kimlik) ? { ...r, surum: r.surum - 1 } : r))]), k.getir, saat);
    expect(s.kod).toBe(0);
    expect(s.cikti).not.toContain("sürümü görünmüyor");

    // beklenen, aracın süzgeçsiz ve kimliksiz bütün yanıtından değil motorun kendisinden çıkar
    const { uyumDegerlendir } = await import("../../src/uyum/motor");
    const d = uyumDegerlendir(gomuluUyumKaynagi().katalog, PROFIL as Json, { simdi: new Date(saat.simdi()) });
    const donen = new Set([...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik));
    const satirda = (kalip: RegExp): string[] => s.cikti.split("\n").flatMap((x) => (kalip.test(x) ? [/Kayıt 0001: (\S+):/.exec(x)![1]!] : [])).sort();
    expect(satirda(/kayıtta sürüm/)).toEqual(eskiler.filter((x) => donen.has(x)).sort());
    expect(satirda(/bugünkü profille dönmüyor/)).toEqual(DONEBILIR.map((r) => r.kimlik).filter((x) => !donen.has(x)).sort());
    expect(satirda(/kayıtta sürüm/).length).toBeGreaterThan(0);
    expect(donen.size).toBeLessThan(DONEBILIR.length);
    for (const c of k.araclar()) expect(c.govde.params.arguments.kimlikler.length).toBeLessThanOrEqual(12);
    expect(k.araclar().length).toBeLessThanOrEqual(40);
  }, 60_000);

  test("yanit_istenenle_uyusmazsa_karsilastirma_yapilmaz: sonsuz sorgu olmaz", async () => {
    const saat = sahteSaat();
    const arac = gercekArac(saat);
    const k = sahteKapi(saat, async (girdi) => {
      const s = await arac(girdi);
      delete s.structuredContent.sorgu.kimlikler;
      return s;
    });
    const s = await kos(proje(PROFIL, [DONEBILIR.slice(0, 3)]), k.getir, saat);
    expect(s.kod).toBe(2);
    expect(k.araclar()).toHaveLength(1);
    expect(s.cikti).toContain("karşılaştırma yapılmadı");
  });

  test("kapinin_yaniti_da_denetlenir: başka profil, eski tarih, süzgeç ve arada değişen katalog", async () => {
    const boz: [string, (z: Json, n: number) => void, RegExp][] = [
      ["profil", (z) => (z.sonuclar[0].profil = { ...z.sonuclar[0].profil, calisan_sayisi: 1 }), /bugünkü içeriğiyle alınmamış/],
      ["tarih", (z) => (z.olcum_zamani = "2026-12-01T12:00:00+03:00"), /7 günden eski/],
      ["süzgeç", (z) => (z.sorgu.alanlar = ["kvkk"]), /alanlar süzgeciyle/],
      ["katalog", (z, n) => (z.sonuclar[0].katalog_surumu = `0123456789a${n}`), /farklı katalog sürümlerinden/],
    ];
    for (const [ad, uygula, neden] of boz) {
      const saat = sahteSaat();
      const arac = gercekArac(saat);
      let n = 0;
      const k = sahteKapi(saat, async (girdi) => {
        const s = await arac(girdi);
        uygula(s.structuredContent, n++);
        return s;
      });
      const s = await kos(proje(PROFIL, [DONEBILIR.slice(0, 20)]), k.getir, saat);
      expect(s.kod, ad).toBe(2);
      expect(s.cikti, ad).toMatch(neden);
      expect(s.cikti, ad).not.toContain("Bulgu:");
    }
  });

  test("on_dakika_dolunca_kalan_kurallar_adiyla_gorulemedi: bakılanın sonucu yazılır", async () => {
    for (const [ek, kod] of [[[], 0], [["--bulguda-dur"], 3]] as const) {
      const saat = sahteSaat();
      const arac = gercekArac(saat);
      const basla = saat.simdi();
      const k = sahteKapi(saat, async (girdi) => {
        saat.ilerlet(290_000);
        return arac(girdi);
      });
      const s = await kos(proje(PROFIL, [DONEBILIR.map((r) => ({ ...r, surum: Math.max(1, r.surum - 1) }))]), k.getir, saat, [...ek]);
      expect(s.kod).toBe(kod);
      expect(k.araclar()).toHaveLength(3); // 0, 293,7 ve 587,4. saniyeler; dördüncüsü on dakikayı aşar
      expect(k.araclar().at(-1)!.zaman - basla).toBeLessThan(600_000);
      const sorulmayan = DONEBILIR.map((r) => r.kimlik).sort().slice(36);
      expect(sorulmayan.length).toBeGreaterThan(10);
      for (const kimlik of sorulmayan) expect(s.cikti, kimlik).toContain(`${kimlik}: 10 dakikalık süre dolduğu için sorulamadı`);
      expect(s.cikti).toMatch(/kayıtta sürüm \d+, bugün \d+/); // ilk üç yanıtın bulguları durur
      expect(s.cikti).not.toContain("bugünkü sürümü görünmüyor");
      expect(s.cikti).toContain("betiği yeniden çalıştırın");
      expect(s.cikti).not.toContain("öncekilerle birlikte");
      expect(s.cikti).not.toContain("fark görülmedi");
    }
  });

  test("sure_hic_yanit_gelmeden_dolarsa_kaynak_denetimi_bilinmiyor", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => null, (c) => {
      if (c.govde.method !== "initialize") return null;
      saat.ilerlet(600_000);
      throw new DOMException("süre", "TimeoutError");
    });
    const s = await kos(proje(PROFIL, [DONEBILIR.slice(0, 2)]), k.getir, saat, ["--bulguda-dur"]);
    expect(s.kod).toBe(3);
    expect(s.cikti).toContain("Bulgu: 2");
    expect(s.cikti).toContain("Son kaynak denetimi: bilinmiyor.");
  });

  test("sure_dolunca_buyuk_surumun_ogudu_kaybolmaz", async () => {
    const saat = sahteSaat();
    const arac = gercekArac(saat);
    const k = sahteKapi(saat, async (girdi) => {
      saat.ilerlet(599_000);
      return arac(girdi);
    });
    const s = await kos(proje(PROFIL, [DONEBILIR.map((r) => ({ ...r, surum: r.surum + 1 }))]), k.getir, saat);
    const ogutler = /Ne yapılır:\n((?:- .*\n?)+)/.exec(s.cikti)![1]!;
    expect(k.araclar()).toHaveLength(1);
    expect(ogutler).toMatch(/^- Kayıttaki sürümü büyük kural: kapı eski olabilir/m);
    expect(ogutler).toMatch(/^- Süre yetmeyen kural: /m);
    expect(ogutler).not.toMatch(/^- Görülemeyen kural: /m);
  });

  test("kapi_dusunce_2_doner_yarim_sonuc_yazmaz", async () => {
    const saat = sahteSaat();
    const arac = gercekArac(saat);
    let sayac = 0;
    const k = sahteKapi(saat, async (girdi) => (++sayac > 1 ? { isError: true, content: [] } : arac(girdi)));
    const s = await kos(proje(PROFIL, [DONEBILIR.slice(0, 20)]), k.getir, saat, ["--bulguda-dur"]);
    expect(s.kod).toBe(2);
    expect(s.cikti).not.toContain("Bulgu:");
    expect(s.cikti).toContain("karşılaştırma yapılmadı");
  });

  test("anahtar_ve_govde_ciktiya_yazilmaz: anahtarsız istek çıkmaz, adres yansıtılmaz", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => null, () => new Response(`${ANAHTAR} 987654`, { status: 401 }));
    const dizin = proje(PROFIL, [DONEBILIR.slice(0, 1)]);
    expect((await kos(dizin, k.getir, saat)).kod).toBe(2);
    expect(k.cagrilar).toHaveLength(1);
    const s = await kos(dizin, k.getir, saat, [], {});
    expect(s.kod).toBe(2);
    expect(s.cikti).toContain("HUKUK_MCP_TOKEN");
    expect(k.cagrilar).toHaveLength(1);
  });

  test("kural_tasimayan_kayitta_kapiya_gidilmez: yalnız varsayım karşılaştırılır", async () => {
    const saat = sahteSaat();
    const k = sahteKapi(saat, () => null);
    const s = await kos(proje({ ...PROFIL, calisan_sayisi: 5 }, [[]]), k.getir, saat, ["--bulguda-dur"]);
    expect(s.kod).toBe(3);
    expect(k.cagrilar).toEqual([]);
    expect(s.cikti).toContain("«calisan_sayisi» varsayımı profil.json ile aynı değil");
    expect(s.cikti).toContain("Son kaynak denetimi: sorulmadı");
  });
});
