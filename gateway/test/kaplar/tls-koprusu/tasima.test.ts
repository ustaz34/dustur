// TLS köprüsü taşıması (`kaplar/tls-koprusu/sunucu/tasima.mjs`): sahte `https.request` ile; ağa ÇIKMAZ.
// Gerçek TLS el sıkışması `ca.test.ts`'tedir (yerel sunucu).

import { EventEmitter } from "node:events";
import type https from "node:https";
import { PassThrough } from "node:stream";
import zlib from "node:zlib";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { HATA_GOVDE_AZAMI_BAYT } from "../../../kaplar/tls-koprusu/ortak/dogrulama.mjs";
import { HATA_GOVDE_BEKLEME_MS, KopruHatasi, govdeyiCoz, hataSinifla, httpsTasima, koprulemeIsle } from "../../../kaplar/tls-koprusu/sunucu/tasima.mjs";
import { ZAMAN_ASIMI_MS as KAPI_ZAMAN_ASIMI_MS } from "../../../src/kaynak/istemci";

const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";
const ADRES = new URL("https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri?page=3");

/** `baslikMs`: başlıkların gelme anı (yoksa hemen). `sonra`: parçalardan sonra gövde biter (varsayılan), takılır ya da `gecMs` sonra tamamlanır (`bitmez`: bir parça daha gelir, gövde açık kalır). */
type SahteYanit =
  | { durum: number; basliklar?: Record<string, string | string[]>; baslikMs?: number; parcalar?: Buffer[]; sonra?: "bitir" | "asili" | { gecMs: number; bitmez?: true }; kopma?: { hata: Error & { code?: string }; nerede: "yanit" | "istek" } }
  | { hata: Error & { code?: string } }
  | { askida: true };

type Kayit = { secenek: Record<string, unknown>; yikilan: boolean };

/** `https.request` yerine geçen sahte işlev: seçenekleri kaydeder, verilen yanıtı üretir. */
function sahteIstekFn(yanit: SahteYanit) {
  const kayitlar: Kayit[] = [];
  const istekFn = ((secenek: Record<string, unknown>, geri: (y: PassThrough) => void) => {
    const kayit: Kayit = { secenek, yikilan: false };
    kayitlar.push(kayit);
    const istek = Object.assign(new EventEmitter(), {
      destroy() {
        kayit.yikilan = true;
      },
      end() {
        if ("askida" in yanit) return;
        const { baslikMs } = "durum" in yanit ? yanit : {};
        const gelince = baslikMs === undefined ? setImmediate : (is: () => void) => setTimeout(is, baslikMs);
        gelince(() => {
          if ("hata" in yanit) {
            istek.emit("error", yanit.hata);
            return;
          }
          const y = Object.assign(new PassThrough(), { statusCode: yanit.durum, headers: yanit.basliklar ?? {} });
          geri(y);
          for (const p of yanit.parcalar ?? []) y.write(p);
          const { kopma } = yanit;
          if (kopma !== undefined) {
            // Parçalar okunduktan sonra bağlantı düşer. Node bunu yanıtta (`aborted` + `error`) ya da, TCP sıfırlamasında, ÖNCE istekte (`error`) bildirir.
            setImmediate(() => {
              if (kopma.nerede === "istek") istek.emit("error", kopma.hata);
              y.emit("aborted");
              y.destroy(kopma.hata);
            });
            return;
          }
          const { sonra } = yanit;
          if (typeof sonra === "object") setTimeout(() => (sonra.bitmez ? y.write("sonu") : y.end("sonu")), sonra.gecMs);
          else if (sonra !== "asili") y.end();
        });
      },
    });
    return istek;
  }) as unknown as typeof https.request;
  return { istekFn, kayitlar };
}

const CA = ["-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----"];
const tasimaYap = (yanit: SahteYanit, secenek: Partial<Parameters<typeof httpsTasima>[0]> = {}) => {
  const { istekFn, kayitlar } = sahteIstekFn(yanit);
  return { tasima: httpsTasima({ ca: CA, istekFn, ...secenek }), kayitlar };
};
const govde = (metin: string) => Buffer.from(metin, "utf8");

describe("httpsTasima: istek biçimi", () => {
  test("istek_secenekleri: GET, TLS ≥ 1.3, ana makine adı doğrulaması için servername, kimlik değiştirilemez başlıklar, çerez yok", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, basliklar: { "content-type": "text/html" }, parcalar: [govde("merhaba")] });
    const y = await tasima(ADRES, { ua: UA, basliklar: { accept: "text/html", "accept-language": "tr" } });
    expect(y.durum).toBe(200);
    expect(y.govde.toString("utf8")).toBe("merhaba");
    expect(kayitlar).toHaveLength(1);
    const s = kayitlar[0]!.secenek;
    // Seçenek anahtarları TAM listedir: TLS doğrulamasını gevşeten hiçbir seçenek (ya da başka bir istek ayarı) sessizce eklenemez.
    expect(Object.keys(s).sort()).toEqual(["agent", "headers", "hostname", "method", "minVersion", "path", "port", "protocol", "servername"]);
    expect(s).toMatchObject({
      protocol: "https:",
      hostname: "www.kvkk.gov.tr",
      servername: "www.kvkk.gov.tr",
      port: 443,
      path: "/Icerik/5406/kurul-karar-ozetleri?page=3",
      method: "GET",
      minVersion: "TLSv1.3",
    });
    expect(s.headers).toEqual({
      accept: "text/html",
      "accept-language": "tr",
      "user-agent": UA,
      "accept-encoding": "identity",
      host: "www.kvkk.gov.tr",
    });
  });

  test("guven_listesi: verilen `ca` listesi agent'a girer", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [] });
    await tasima(ADRES, { ua: UA, basliklar: {} });
    const agent = kayitlar[0]!.secenek.agent as { options: { ca?: string[] } };
    expect(agent.options.ca).toEqual(CA);
  });

  test("çağıranın başlıkları UA'yı ve kodlamayı ezemez", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [] });
    await tasima(ADRES, { ua: UA, basliklar: { "user-agent": "baska", "accept-encoding": "gzip", host: "evil.example" } });
    expect(kayitlar[0]!.secenek.headers).toMatchObject({ "user-agent": UA, "accept-encoding": "identity", host: "www.kvkk.gov.tr" });
  });

  test("tls_tabani_siteye_gore: TLS 1.2 yalnız listedeki sitede; aynı taşıma KVKK'da 1.3 ister", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [] });
    await tasima(new URL("https://www.bddk.org.tr/Mevzuat/Liste/55"), { ua: UA, basliklar: {} });
    await tasima(ADRES, { ua: UA, basliklar: {} });
    expect(kayitlar.map((k) => [k.secenek.hostname, k.secenek.minVersion])).toEqual([["www.bddk.org.tr", "TLSv1.2"], ["www.kvkk.gov.tr", "TLSv1.3"]]);
    // Sürümden başka hiçbir seçenek değişmez: sertifika doğrulaması iki sitede de aynıdır.
    expect(Object.keys(kayitlar[0]!.secenek).sort()).toEqual(Object.keys(kayitlar[1]!.secenek).sort());
  });

  test("TLS 1.2 yalnız AÇIKÇA gevşetilirse kullanılır", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [] }, { enDusukTls: "TLSv1.2" });
    await tasima(ADRES, { ua: UA, basliklar: {} });
    expect(kayitlar[0]!.secenek.minVersion).toBe("TLSv1.2");
  });
});

describe("httpsTasima: yanıt", () => {
  test("yonlendirme_izlenmez: 302 olduğu gibi (location ile) döner, ikinci istek atılmaz", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 302, basliklar: { location: "https://www.kvkk.gov.tr/" }, parcalar: [] });
    const y = await tasima(ADRES, { ua: UA, basliklar: {} });
    expect(y.durum).toBe(302);
    expect(y.basliklar.location).toBe("https://www.kvkk.gov.tr/");
    expect(kayitlar).toHaveLength(1);
  });

  test("gzip_yaniti_cozulur ve cozulmus_boyut_sinirlanir", async () => {
    const sikisik = zlib.gzipSync(govde("<html>çözülür</html>"));
    const { tasima } = tasimaYap({ durum: 200, basliklar: { "content-encoding": "gzip" }, parcalar: [sikisik] });
    expect((await tasima(ADRES, { ua: UA, basliklar: {} })).govde.toString("utf8")).toBe("<html>çözülür</html>");

    // Sıkıştırma bombası: sıkıştırılmış hali küçük, çözülmüşü sınırı aşar.
    const bomba = zlib.gzipSync(Buffer.alloc(2 * 1024 * 1024, 0x61));
    expect(bomba.length).toBeLessThan(10 * 1024);
    const { tasima: sinirli } = tasimaYap({ durum: 200, basliklar: { "content-encoding": "gzip" }, parcalar: [bomba] }, { govdeAzami: 1024 * 1024 });
    await expect(sinirli(ADRES, { ua: UA, basliklar: {} })).rejects.toMatchObject({ kod: "govde_cok_buyuk" });
  });

  test("govdeyiCoz: gzip, deflate, br, kimlik; bilinmeyen kodlama ve bozuk gövde açık hata", () => {
    const m = govde("abc");
    expect(govdeyiCoz(zlib.gzipSync(m), "gzip", 100)).toEqual(m);
    expect(govdeyiCoz(zlib.gzipSync(m), "x-gzip", 100)).toEqual(m);
    expect(govdeyiCoz(zlib.deflateSync(m), "deflate", 100)).toEqual(m);
    expect(govdeyiCoz(zlib.brotliCompressSync(m), "br", 100)).toEqual(m);
    expect(govdeyiCoz(m, undefined, 100)).toBe(m);
    expect(govdeyiCoz(m, "identity", 100)).toBe(m);
    expect(() => govdeyiCoz(m, "compress", 100)).toThrowError(expect.objectContaining({ kod: "desteklenmeyen_kodlama" }));
    expect(() => govdeyiCoz(govde("gzip değil"), "gzip", 100)).toThrowError(expect.objectContaining({ kod: "govde_cozulemedi" }));
    expect(() => govdeyiCoz(zlib.gzipSync(Buffer.alloc(500)), "gzip", 100)).toThrowError(expect.objectContaining({ kod: "govde_cok_buyuk" }));
  });

  test("basarili_yanit_siniri_asarsa_kismi_govde_verilmez: govde_cok_buyuk ve bağlantı yıkılır", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [Buffer.alloc(600), Buffer.alloc(600)] }, { govdeAzami: 1000 });
    await expect(tasima(ADRES, { ua: UA, basliklar: {} })).rejects.toMatchObject({ kod: "govde_cok_buyuk" });
    expect(kayitlar[0]!.yikilan).toBe(true);
  });

  test("hata_sayfasi_icerik_degildir: ≥ 300 yanıtta ilk `hataGovdeAzami` bayt döner, fazlası atılır (hata DEĞİL)", async () => {
    const { tasima } = tasimaYap({ durum: 404, basliklar: { "content-type": "text/html" }, parcalar: [Buffer.alloc(600, 0x61), Buffer.alloc(600, 0x62)] }, { hataGovdeAzami: 1000 });
    const y = await tasima(ADRES, { ua: UA, basliklar: {} });
    expect(y.durum).toBe(404);
    expect(y.govde.length).toBe(1000);
  });

  test("hata yanıtının gövdesi çözülmez (kodlamalı olsa da ham bayt döner)", async () => {
    const { tasima } = tasimaYap({ durum: 500, basliklar: { "content-encoding": "gzip" }, parcalar: [govde("gzip değil")] });
    expect((await tasima(ADRES, { ua: UA, basliklar: {} })).govde.toString("utf8")).toBe("gzip değil");
  });

  test("zaman_asimi: yanıt gelmezse istek yıkılır ve `zaman_asimi` olur", async () => {
    const { tasima, kayitlar } = tasimaYap({ askida: true }, { zamanAsimiMs: 20 });
    await expect(tasima(ADRES, { ua: UA, basliklar: {} })).rejects.toMatchObject({ code: "ZAMAN_ASIMI" });
    expect(kayitlar[0]!.yikilan).toBe(true);
  });

  test("zaman_asimi_evresi tcp: ad çözüldü, bağlantı kurulamadı", async () => {
    const istekFn = (() => {
      const istek = Object.assign(new EventEmitter(), {
        destroy: () => undefined,
        end() {
          const soket = new EventEmitter();
          istek.emit("socket", soket);
          soket.emit("lookup", null);
        },
      });
      return istek;
    }) as unknown as typeof https.request;
    await expect(httpsTasima({ ca: CA, istekFn, zamanAsimiMs: 20 })(ADRES, { ua: UA, basliklar: {} })).rejects.toMatchObject({ code: "ZAMAN_ASIMI", evre: "tcp" });
  });

  test("gövde yarıda asılı kalırsa da zaman aşımı işler", async () => {
    const { tasima } = tasimaYap({ durum: 200, parcalar: [govde("yarım")], sonra: "asili" }, { zamanAsimiMs: 20 });
    await expect(tasima(ADRES, { ua: UA, basliklar: {} })).rejects.toMatchObject({ code: "ZAMAN_ASIMI" });
  });

  // Son inceleme 1 M-1: hata yanıtının durum kodu ve `retry-after`'ı başlıklarla gelir; gövdesi yarıda kalsa da kapıya ulaşmalıdır (aksi hâlde kapı "zaman aşımı" görüp erken yeniden dener).
  const kopukluk = Object.assign(new Error("aborted"), { code: "ECONNRESET" });
  const BEKLE = { "content-type": "text/html", "retry-after": "3600" };

  test.each([{ zamanAsimiMs: 20 }, { hataGovdeBeklemeMs: 20 }])("hata yanıtının gövdesi ASILI kalırsa durum, başlıklar ve okunan kısım döner (kesildi değil); istek yıkılır: %o", async (sure) => {
    const { tasima, kayitlar } = tasimaYap({ durum: 503, basliklar: BEKLE, parcalar: [govde("yarım")], sonra: "asili" }, sure);
    const y = await tasima(ADRES, { ua: UA, basliklar: {} });
    expect([y.durum, y.basliklar["retry-after"], y.govde.toString("utf8"), y.kesildi]).toEqual([503, "3600", "yarım", undefined]);
    expect(kayitlar[0]!.yikilan).toBe(true);
  });

  test.each(["yanit", "istek"] as const)("hata yanıtının gövdesi KESİLİRSE durum ve başlıklar `kesildi` işaretiyle döner (hata %s üzerinde)", async (nerede) => {
    const { tasima } = tasimaYap({ durum: 429, basliklar: BEKLE, parcalar: [govde("yarım")], kopma: { hata: kopukluk, nerede } });
    const y = await tasima(ADRES, { ua: UA, basliklar: {} });
    expect([y.durum, y.basliklar["retry-after"], y.govde.toString("utf8"), y.kesildi]).toEqual([429, "3600", "yarım", true]);
  });

  test("kopma dışı bir hatayla (ör. bozuk TLS kaydı) yarıda kalan hata yanıtı kesilme sayılmaz", async () => {
    const tls = Object.assign(new Error("bad record mac"), { code: "ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC" });
    const { tasima } = tasimaYap({ durum: 503, basliklar: BEKLE, parcalar: [], kopma: { hata: tls, nerede: "istek" } });
    const y = await tasima(ADRES, { ua: UA, basliklar: {} });
    expect([y.durum, y.kesildi]).toEqual([503, undefined]);
  });

  test("başarılı ve yönlendirme yanıtlarında davranış değişmez: yarım gövde verilmez", async () => {
    for (const durum of [200, 302]) {
      const kesik = tasimaYap({ durum, basliklar: BEKLE, parcalar: [govde("yarım")], kopma: { hata: kopukluk, nerede: "yanit" } });
      await expect(kesik.tasima(ADRES, { ua: UA, basliklar: {} }), String(durum)).rejects.toMatchObject({ code: "ECONNRESET" });
      const asili = tasimaYap({ durum, basliklar: BEKLE, parcalar: [govde("yarım")], sonra: "asili" }, { zamanAsimiMs: 20 });
      await expect(asili.tasima(ADRES, { ua: UA, basliklar: {} }), String(durum)).rejects.toMatchObject({ code: "ZAMAN_ASIMI" });
    }
  });
});

// Son inceleme 3 S3-M1: Container soğuksa (ölçülen açılış ≈ 9 sn) takılan hata gövdesini toplam süre (12 sn) dolana dek beklemek, durum kodunu ve `retry-after`'ı kapının 20 sn sınırının dışına iter.
// ÜRETİM varsayılanlarıyla ve sahte saatle: gerçek bekleme yok, makine yükü sonucu değiştirmez.
describe("httpsTasima: süreler (sahte saat)", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
  afterEach(() => void vi.useRealTimers());

  /** Akış olayları işlensin (`setImmediate` gerçektir); sahte saat ilerlemez. */
  const olaylar = async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((coz) => setImmediate(coz));
  };
  const takilan = { parcalar: [govde("baş ")], sonra: "asili" as const };
  const tamamlanan = (gecMs: number) => ({ parcalar: [govde("baş ")], sonra: { gecMs } });
  const kopma = { hata: Object.assign(new Error("aborted"), { code: "ECONNRESET" }), nerede: "yanit" as const };

  test.each<[string, SahteYanit, number, number | string, string?]>([
    ["hata yanıtı, gövde takılır: başlıklardan sonra 2 sn beklenir", { durum: 503, ...takilan }, 2_000, 503, "baş "],
    ["hata yanıtı, bekleme istekten değil BAŞLIKLARDAN başlar", { durum: 503, baslikMs: 5_000, ...takilan }, 7_000, 503, "baş "],
    ["hata yanıtı, toplam süre daha önce dolar: 12 sn aşılmaz", { durum: 429, baslikMs: 11_000, ...takilan }, 12_000, 429, "baş "],
    ["hata yanıtı, gövde 2 sn dolmadan tamamlanır: beklenmez, eksilmez", { durum: 404, ...tamamlanan(1_900) }, 1_900, 404, "baş sonu"],
    ["hata yanıtı, gövde damlar: yeni parça beklemeyi yeniden başlatmaz", { durum: 503, parcalar: [govde("baş ")], sonra: { gecMs: 1_500, bitmez: true } }, 2_000, 503, "baş sonu"],
    ["hata yanıtı, bağlantı kesilir", { durum: 503, parcalar: [govde("baş ")], kopma }, 0, 503, "baş "],
    ["hata yanıtı, gövde tavanı aşar", { durum: 500, parcalar: [Buffer.alloc(HATA_GOVDE_AZAMI_BAYT + 1, 0x61)] }, 0, 500],
    ["başarılı yanıt 2 sn'den geç tamamlanır: KISALTILMAZ", { durum: 200, ...tamamlanan(11_000) }, 11_000, 200, "baş sonu"],
    ["yönlendirme yanıtı 2 sn'den geç tamamlanır: KISALTILMAZ", { durum: 302, ...tamamlanan(11_000) }, 11_000, 302, "baş sonu"],
    ["başarılı yanıt, gövde takılır: toplam süre", { durum: 200, ...takilan }, 12_000, "ZAMAN_ASIMI"],
    ["yönlendirme yanıtı, gövde takılır: toplam süre", { durum: 302, ...takilan }, 12_000, "ZAMAN_ASIMI"],
    ["yanıt hiç gelmez", { askida: true }, 12_000, "ZAMAN_ASIMI"],
    ["başlıklar toplam süre dolduktan SONRA gelir", { durum: 503, baslikMs: 12_001, ...takilan }, 12_000, "ZAMAN_ASIMI"],
  ])("%s", async (_ad, yanit, beklenenMs, beklenen, beklenenGovde) => {
    const { tasima } = tasimaYap(yanit);
    const basladi = Date.now();
    let sonuc: { ms: number; kod: unknown; govde?: string } | undefined;
    void tasima(ADRES, { ua: UA, basliklar: {} }).then(
      (y) => (sonuc = { ms: Date.now() - basladi, kod: y.durum, govde: y.govde.toString("utf8") }),
      (hata: { code?: string }) => (sonuc = { ms: Date.now() - basladi, kod: hata.code }),
    );
    await olaylar();
    for (let adim = 0; sonuc === undefined && adim < 5; adim += 1) {
      vi.advanceTimersToNextTimer();
      await olaylar();
    }
    expect(sonuc).toMatchObject({ ms: beklenenMs, kod: beklenen, ...(beklenenGovde === undefined ? {} : { govde: beklenenGovde }) });
    // Sonuçtan sonra hiçbir zamanlayıcı kalmaz; geç gelen başlıklar da yenisini kurmaz.
    vi.advanceTimersByTime(1);
    await olaylar();
    expect(vi.getTimerCount()).toBe(0);
  });

  test("süre payı: ölçülen soğuk açılış (9 sn) ve gövde beklemesi düşülünce kapının süresinde başlıklara en az 5 sn kalır", () => {
    expect(KAPI_ZAMAN_ASIMI_MS - 9_000 - HATA_GOVDE_BEKLEME_MS).toBeGreaterThanOrEqual(5_000);
  });
});

describe("hataSinifla", () => {
  test.each([
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls"],
    ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "tls"],
    ["SELF_SIGNED_CERT_IN_CHAIN", "tls"],
    ["CERT_HAS_EXPIRED", "tls"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"],
    ["ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION", "tls"],
    ["ERR_OSSL_EVP_UNSUPPORTED", "tls"],
    ["EPROTO", "tls"],
    ["ETIMEDOUT", "zaman_asimi"],
    ["ZAMAN_ASIMI", "zaman_asimi"],
    // Kaynağın bağlantıyı kesmesi (kaynak tarafı): kapıda 30 dk devre açar.
    ["ECONNRESET", "baglanti"],
    ["EPIPE", "baglanti"],
    ["ECONNABORTED", "baglanti"],
    ["ERR_STREAM_PREMATURE_CLOSE", "baglanti"],
    // Container'ın KENDİ ağı (DNS, bağlantı reddi, ulaşılamaz ağ; soğuk başlatma): kaynak suçlanmaz, kapıda devre açmaz.
    ["ENOTFOUND", "ag_yok"],
    ["EAI_AGAIN", "ag_yok"],
    ["EAI_FAIL", "ag_yok"],
    ["EAI_NODATA", "ag_yok"],
    ["EAI_NONAME", "ag_yok"],
    ["ECONNREFUSED", "ag_yok"],
    ["ENETUNREACH", "ag_yok"],
    ["ENETDOWN", "ag_yok"],
    ["EHOSTUNREACH", "ag_yok"],
    ["EADDRNOTAVAIL", "ag_yok"],
  ])("%s → %s", (code, beklenen) => {
    const k = hataSinifla(Object.assign(new Error("ham ileti"), { code }));
    expect(k.kod).toBe(beklenen);
    expect(k.ayrinti).toBe(code);
  });

  test("koda sahip olmayan ve garip değerler `baglanti` olur; ileti ve adres ayrıntıya SIZMAZ", () => {
    const k = hataSinifla(new Error("connect ECONNRESET https://www.kvkk.gov.tr/gizli?q=terim"));
    expect(k.kod).toBe("baglanti");
    expect(k.ayrinti).toBeNull();
    expect(JSON.stringify(k)).not.toContain("kvkk");
    for (const ham of [null, undefined, "metin", 42, {}]) expect(hataSinifla(ham).kod).toBe("baglanti");
    // güvenli olmayan `code` değeri ayrıntı olmaz
    expect(hataSinifla(Object.assign(new Error(), { code: "https://evil.example/?q=1" })).ayrinti).toBeNull();
  });

  test("ag_yok ayrıntısı yalnız hata kodudur: ana makine adı ve IP SIZMAZ", () => {
    const k = hataSinifla(Object.assign(new Error("getaddrinfo ENOTFOUND www.kvkk.gov.tr"), { code: "ENOTFOUND", hostname: "www.kvkk.gov.tr", address: "203.0.113.9" }));
    expect([k.kod, k.ayrinti]).toEqual(["ag_yok", "ENOTFOUND"]);
    expect(JSON.stringify(k)).not.toMatch(/kvkk|203\.0\.113/);
  });

  test("TLS ve zaman aşımı kodları ağ kodlarından ÖNCE sınıflanır (EPROTO ag_yok olmaz)", () => {
    expect(hataSinifla(Object.assign(new Error("x"), { code: "EPROTO" })).kod).toBe("tls");
    expect(hataSinifla(Object.assign(new Error("x"), { code: "ETIMEDOUT" })).kod).toBe("zaman_asimi");
  });

  test("KopruHatasi olduğu gibi geçer", () => {
    const h = new KopruHatasi("govde_cok_buyuk", "tel");
    expect(hataSinifla(h)).toBe(h);
  });
});

describe("koprulemeIsle", () => {
  const istek = { url: ADRES.href, ua: UA, basliklar: { accept: "text/html" } };

  test("basarili_yanit_zarfi: durum, alt küme başlıklar, base64 gövde ve bayt sayısı", async () => {
    const { tasima } = tasimaYap({
      durum: 200,
      basliklar: { "content-type": "text/html; charset=utf-8", "set-cookie": ["oturum=gizli"], server: "nginx", "content-length": "99" },
      parcalar: [govde("<p>Kişisel Veriler</p>")],
    });
    const y = await koprulemeIsle(istek, { tasima });
    expect(y.durum).toBe(200);
    const g = y.govde as { durum: number; basliklar: Record<string, string>; govde: string; govde_bayt: number };
    expect(g.durum).toBe(200);
    expect(g.basliklar).toEqual({ "content-type": "text/html; charset=utf-8" });
    expect(Buffer.from(g.govde, "base64").toString("utf8")).toBe("<p>Kişisel Veriler</p>");
    expect(g.govde_bayt).toBe(Buffer.byteLength("<p>Kişisel Veriler</p>"));
  });

  test("kaynagin_404_ve_526_hata_degil_zarftir: köprü 200 döner, `durum` kaynağın kodudur", async () => {
    for (const kod of [404, 429, 500, 526]) {
      const { tasima } = tasimaYap({ durum: kod, parcalar: [govde("hata")] });
      const y = await koprulemeIsle(istek, { tasima });
      expect(y.durum, String(kod)).toBe(200);
      expect((y.govde as { durum: number }).durum).toBe(kod);
    }
  });

  test("yarida_kalan_hata_yaniti: kesilme zarfta `kesildi: true` ile bildirilir; takılmada ve tam yanıtta alan yoktur", async () => {
    const hata = Object.assign(new Error("aborted"), { code: "ECONNRESET" });
    const basliklar = { "retry-after": "7200", server: "nginx" };
    const tel = (govdeMetni: string, ek: object = {}) => ({ durum: 200, govde: { durum: 429, basliklar: { "retry-after": "7200" }, govde: govde(govdeMetni).toString("base64"), govde_bayt: Buffer.byteLength(govdeMetni), ...ek } });
    const kesik = tasimaYap({ durum: 429, basliklar, parcalar: [govde("yarım")], kopma: { hata, nerede: "yanit" } });
    expect(await koprulemeIsle(istek, { tasima: kesik.tasima })).toEqual(tel("yarım", { kesildi: true }));
    const asili = tasimaYap({ durum: 429, basliklar, parcalar: [govde("yarım")], sonra: "asili" }, { zamanAsimiMs: 20 });
    expect(await koprulemeIsle(istek, { tasima: asili.tasima })).toEqual(tel("yarım"));
    const tam = tasimaYap({ durum: 429, basliklar, parcalar: [govde("tamam")] });
    expect(await koprulemeIsle(istek, { tasima: tam.tasima })).toEqual(tel("tamam"));
  });

  test("izinsiz_adreste_tasima_cagrilmaz", async () => {
    const { tasima, kayitlar } = tasimaYap({ durum: 200, parcalar: [] });
    for (const url of ["https://evil.example/x", "http://www.kvkk.gov.tr/x", "https://127.0.0.1/x", "https://www.kvkk.gov.tr:8443/x"]) {
      const y = await koprulemeIsle({ ...istek, url }, { tasima });
      expect(y.durum, url).toBe(400);
      expect(y.govde).toMatchObject({ hata: "izinsiz_adres" });
    }
    expect(kayitlar).toHaveLength(0);
  });

  test("tasima_hatalari_kodlara_cevrilir_ve_ayrinti_yalniz_koddur", async () => {
    const vakalar: [Error & { code?: string }, string, number][] = [
      [Object.assign(new Error("https://www.kvkk.gov.tr/gizli"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" }), "tls", 502],
      [Object.assign(new Error("x"), { code: "ETIMEDOUT" }), "zaman_asimi", 504],
      [Object.assign(new Error("x"), { code: "ECONNRESET" }), "baglanti", 502],
      [Object.assign(new Error("getaddrinfo ENOTFOUND www.kvkk.gov.tr"), { code: "ENOTFOUND" }), "ag_yok", 503],
      [Object.assign(new Error("getaddrinfo EAI_AGAIN www.kvkk.gov.tr"), { code: "EAI_AGAIN" }), "ag_yok", 503],
      [Object.assign(new Error("connect ECONNREFUSED 203.0.113.9:443"), { code: "ECONNREFUSED" }), "ag_yok", 503],
      [new Error("kodsuz"), "baglanti", 502],
    ];
    for (const [hata, kod, durum] of vakalar) {
      const { tasima } = tasimaYap({ hata });
      const y = await koprulemeIsle(istek, { tasima });
      expect(y.durum).toBe(durum);
      expect(y.govde).toMatchObject({ hata: kod });
      expect(JSON.stringify(y.govde)).not.toMatch(/kvkk|gizli|https?:/);
    }
  });

  test("özel izin listesi taşımaya kadar geçerlidir", async () => {
    const { tasima } = tasimaYap({ durum: 200, parcalar: [govde("x")] });
    const y = await koprulemeIsle({ ...istek, url: "https://baska.example/x" }, { tasima, izinliHostlar: ["baska.example"] });
    expect(y.durum).toBe(200);
  });
});
