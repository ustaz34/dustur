// TLS köprüsü Worker'ı: kapı Worker'ından (`ustaz-hukuk`) YALNIZ servis bağlamasıyla (`env.TLS_KOPRUSU`) çağrılır; genel rotası ve workers.dev adresi yoktur.
//
// Neden var: bazı kurum siteleri (KVKK, BDDK) ara sertifikayı göndermez ve Workers `fetch` bu sitelerde 526 alır. Sayfa, sabitlenmiş ara sertifikalı bir
// Cloudflare Container'dan (bkz. ../Dockerfile, ../sunucu/) TLS doğrulaması AÇIK olarak alınır. Ayrıntı: ../README.md, docs/izinler/kvkk-2026-12-20.md.
//
//   POST /getir   {"url", "ua", "basliklar"?}  → {"durum", "basliklar", "govde" (base64), "govde_bayt", "kesildi"?}   (tel biçimi: ../ortak/dogrulama.mjs)
//   GET  /saglik  → Worker ayakta (Container'ı BAŞLATMAZ)
//
// İstek önce burada doğrulanır (ana makine izin listesi, UA, başlıklar): geçersiz istek Container'ı uyandırıp faturalandırmaz. Asıl doğrulama Container içinde yinelenir.
// Tek Durable Object örneği ("tekil") tek Container örneğini yönetir (Worker yalnız bu adlı örneğe gider; wrangler DO-yönetimli Container'da `max_instances` kabul etmez); boşta 2 dakika sonra durur (soğuk başlatma ~9 sn: kapının köprülü kaynağa tanıdığı 30 sn içinde kalır).
// Soğuk başlangıç penceresindeki (30 sn) `baglanti` hatası `isinma` (503) olur: kapıda kaynak devresi açmaz (ortak/dogrulama.mjs `isinmaHatasiMi`).

import { DurableObject } from "cloudflare:workers";

import { HATA_DURUMLARI, ISTEK_GOVDE_AZAMI_BAYT, hataGovdesi, isinmaHatasiMi, istekDogrula } from "../ortak/dogrulama.mjs";

const PORT = 8080;
const BOSTA_MS = 2 * 60 * 1000;
/** Container'ın `/health` yanıtını verene kadar en çok bekleme (kapı 30 sn'de vazgeçer, `toplu_sorgu` içinde 20 sn'de; bu süre ikisinden de kısa tutulur). */
const HAZIR_BEKLEME_MS = 14_000;
const DENEME_ARASI_MS = 250;
const TEK_ORNEK = "tekil";

interface Env {
  KOPRU: DurableObjectNamespace<TlsKoprusu>;
}

function jsonYanit(durum: number, govde: unknown): Response {
  return new Response(JSON.stringify(govde), { status: durum, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

function koprUHatasi(kod: string, ayrinti: string | null = null): Response {
  const h = hataGovdesi(kod, ayrinti);
  return jsonYanit(h.durum, h.govde);
}

export class TlsKoprusu extends DurableObject<Env> {
  private baslatma: Promise<void> | undefined;
  /** Bu Durable Object'in Container'ı BAŞLATTIĞI an (epoch ms). Yeniden başlayan nesne için bilinmez; o durumda ısınma sayılmaz (kapalı başarısız). */
  private baslatildiMs: number | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container;
    // Deploy ya da yeniden başlatma sonrası Container çalışıyorsa boşta kalma süresi yeniden kurulur (DO yeniden başlayınca kaybolur).
    if (container?.running) void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(BOSTA_MS));
  }

  /** Container'ı (gerekirse) başlatır ve `/health` yanıtını bekler. Eşzamanlı çağrılar aynı başlatmayı paylaşır; başarısız deneme sonrakini engellemez. */
  private hazirla(): Promise<void> {
    this.baslatma ??= this.baslatVeBekle().finally(() => {
      this.baslatma = undefined;
    });
    return this.baslatma;
  }

  private async baslatVeBekle(): Promise<void> {
    const container = this.ctx.container;
    if (!container) throw new Error("container_yok");
    if (!container.running) {
      // `enableInternet` kaynak sitelere çıkış içindir; kapsamı Container içindeki ana makine izin listesiyle sınırlanır (../ortak/dogrulama.mjs).
      // Görüntü adı wrangler.jsonc `containers[].images.base` ile eşleşir (2026-12 ölçümünde bu biçim kanıtlandı).
      container.start({ image: container.images.base, instance: "lite", enableInternet: true });
      this.baslatildiMs = Date.now();
    }
    await container.setInactivityTimeout(BOSTA_MS);
    const port = container.getTcpPort(PORT);
    const bitis = Date.now() + HAZIR_BEKLEME_MS;
    for (;;) {
      try {
        const yanit = await port.fetch("http://container/health", { signal: AbortSignal.timeout(1000) });
        await yanit.body?.cancel();
        if (yanit.ok) return;
      } catch {
        // henüz dinlemiyor
      }
      if (Date.now() >= bitis) throw new Error("container_hazir_degil");
      await scheduler.wait(DENEME_ARASI_MS);
    }
  }

  async fetch(istek: Request): Promise<Response> {
    try {
      await this.hazirla();
    } catch {
      this.hataGunlugu("hazir_degil", "container_hazir_degil", null);
      return koprUHatasi("hazir_degil", "container_hazir_degil");
    }
    const url = new URL(istek.url);
    url.protocol = "http:";
    url.host = "container";
    const iletilen = new Request(url, istek);
    iletilen.headers.delete("host");
    const yanit = await this.isinmaYaniti(await this.ctx.container!.getTcpPort(PORT).fetch(iletilen));
    if (yanit.status !== 200) {
      const govde = (await yanit.clone().json().catch(() => null)) as { hata?: unknown; ayrinti?: unknown } | null;
      // Isınma kendi satırını yazdı (`kopru_isinma`).
      if (govde?.hata !== "isinma") this.hataGunlugu(govde?.hata, govde?.ayrinti, yanit.headers.get("x-kopru-konum"));
    }
    return yanit;
  }

  /** Başarısız istek başına tek satır (`wrangler tail`). Yalnız kısa kodlar yazılır: adres, IP, sorgu giremez. */
  private hataGunlugu(kod: unknown, ayrinti: unknown, konum: string | null): void {
    const kisa = (d: unknown): string | null => (typeof d === "string" && /^[A-Za-z0-9_/-]{1,64}$/.test(d) ? d : null);
    const ayaktaMs = this.baslatildiMs === undefined ? null : Date.now() - this.baslatildiMs;
    console.log(JSON.stringify({ olay: "kopru_hata", kod: kisa(kod), ayrinti: kisa(ayrinti), ayakta_ms: ayaktaMs, konum: kisa(konum) }));
  }

  /**
   * Container'ın `baglanti` (502) hatası, Container başlatıldıktan sonraki `ISINMA_PENCERESI_MS` içindeyse `isinma` (503) olarak yeniden yazılır: kapı bunu kaynak
   * devresi AÇMAYAN `tr_isci_cevrimdisi/kopru_isinma`'ya eşler (aksi halde ilk çağrının soğuk başlangıç hatası kvkk'yı ≥ 30 dk kapatırdı; R3 I-5). Başka her yanıt
   * (kaynağın 200 zarfı dahil) dokunulmadan geçer; pencere dışındaki gerçek bağlantı kopması `baglanti` kalır ve devre açar.
   */
  private async isinmaYaniti(yanit: Response): Promise<Response> {
    const simdi = Date.now();
    // Hızlı yol: yalnız köprünün KENDİ `baglanti` durumu ve pencere içi; gövde (küçük `{hata, ayrinti}`) ancak o zaman okunur.
    if (yanit.status !== HATA_DURUMLARI.baglanti || this.baslatildiMs === undefined || !isinmaHatasiMi("baglanti", this.baslatildiMs, simdi)) return yanit;
    const metin = await yanit.text();
    let hata: unknown;
    try {
      hata = (JSON.parse(metin) as { hata?: unknown } | null)?.hata;
    } catch {
      hata = undefined;
    }
    if (!isinmaHatasiMi(hata, this.baslatildiMs, simdi)) return new Response(metin, { status: yanit.status, headers: yanit.headers });
    console.log(JSON.stringify({ olay: "kopru_isinma", baslatmadan_beri_ms: simdi - this.baslatildiMs }));
    return koprUHatasi("isinma", "ilk_cagri");
  }
}

export default {
  async fetch(istek: Request, env: Env): Promise<Response> {
    const yol = new URL(istek.url).pathname;
    if (yol === "/saglik") return istek.method === "GET" ? jsonYanit(200, { tamam: true }) : koprUHatasi("yontem_yok");
    if (yol !== "/getir") return koprUHatasi("yok");
    if (istek.method !== "POST") return koprUHatasi("yontem_yok");

    // Bildirilen boyut tavanı aşıyorsa gövde HİÇ okunmaz (gövdesi büyük istek Worker belleğine alınmaz). Bildirim yoksa (parçalı gövde) ya da yalansa aşağıdaki gerçek ölçü bekler.
    const bildirilen = Number(istek.headers.get("content-length"));
    if (Number.isFinite(bildirilen) && bildirilen > ISTEK_GOVDE_AZAMI_BAYT) return koprUHatasi("istek_cok_buyuk");
    const metin = await istek.text();
    if (new TextEncoder().encode(metin).length > ISTEK_GOVDE_AZAMI_BAYT) return koprUHatasi("istek_cok_buyuk");
    let ham: unknown;
    try {
      ham = JSON.parse(metin);
    } catch {
      return koprUHatasi("gecersiz_istek", "json");
    }
    const d = istekDogrula(ham);
    if (!d.tamam) return koprUHatasi(d.hata, d.ayrinti);

    return env.KOPRU.getByName(TEK_ORNEK).fetch(new Request("https://kopru/getir", { method: "POST", headers: { "content-type": "application/json" }, body: metin }));
  },
} satisfies ExportedHandler<Env>;
