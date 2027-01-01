// Kapının bildirim Worker'ına açtığı dar giriş (tasarım 2026-12-27 proje aboneliği §5). Biçimi `gazete/kapi-yuzu.ts`tedir; bildirim Worker'ı servis bağıyla çağırır, HTTP yüzü yoktur. İşi `gazete-kapisi-govde.ts` yapar.
//
// AÇILIŞ: bu dosya kapının girişinden durağan içe aktarılır (`index.ts`); federasyon, arşiv ve kaynak modülleri bu yüzden gövdeyle birlikte ilk çağrıda yüklenir. Gövdenin tek modül olması ayrıca paketi küçük tutar:
// `import()` ile istenen her modülün bütün dışa aktarımlarının listesi betiğe yazılır (modüller ayrı ayrı istenince betik 7 KiB daha büyüktü, 27 Aralık 2026).

import { WorkerEntrypoint } from "cloudflare:workers";

import { arizalariOku, type Ariza } from "./ariza";
import type { Env } from "./env";
import type { ArsivMaddesi, Fihrist, KalemMetni, KapiYaniti, KapiYuzu } from "./gazete/kapi-yuzu";
import type { GazeteKalemi } from "./gazete/tipler";

type Govde = typeof import("./gazete-kapisi-govde");

/** RPC yüzeyi yalnız aşağıdaki altı yöntemdir: başka kaynak ya da işlem çağrılamaz. İç yardımcılar `#` özeldir. */
export class GazeteKapisi extends WorkerEntrypoint<Env> implements KapiYuzu {
  fihrist(g: { gun: string; mukerrer?: number }): Promise<KapiYaniti<Fihrist>> {
    return this.#sor((govde, b) => govde.fihrist(b, g));
  }

  kalem(k: GazeteKalemi): Promise<KapiYaniti<KalemMetni>> {
    return this.#sor((govde, b) => govde.kalem(b, k));
  }

  madde(g: { adres?: string; ad?: string; madde: string }): Promise<KapiYaniti<ArsivMaddesi>> {
    return this.#sor((govde, b) => govde.madde(b, g));
  }

  ad(adres: string): Promise<KapiYaniti<{ ad: string | null }>> {
    return this.#sor((govde, b) => govde.ad(b, adres));
  }

  islendiMi(g: { kanun: string; degistiren: string }): Promise<KapiYaniti<{ islendi: boolean; metin_gunu: string | null }>> {
    return this.#sor((govde, b) => govde.islendiMi(b, g));
  }

  /** Arıza kaydı; okunamadıysa `tamam: false` (boş liste «arıza yok» demektir). Susan GitHub işi proje satırından çıkar: başka projenin deposuna düşmesin diye verilmez. */
  async arizalar(): Promise<KapiYaniti<Ariza[]>> {
    const okuma = await arizalariOku(this.env.KUNYE_KV, Date.now());
    return okuma === null ? { tamam: false, sebep: "okunamadi" } : { tamam: true, veri: okuma.arizalar.filter((a) => a.kod !== "github_susan") };
  }

  /** Beklenmeyen hata dışarı sızmaz: yanıt da günlük de sabittir. */
  async #sor<T>(is: (govde: Govde, b: Parameters<Govde["ad"]>[0]) => Promise<KapiYaniti<T>>): Promise<KapiYaniti<T>> {
    try {
      return await is(await import("./gazete-kapisi-govde"), { env: this.env, arkaPlan: (i) => this.ctx.waitUntil(i) });
    } catch {
      console.error(JSON.stringify({ olay: "gazete_kapisi_ic_hata" }));
      return { tamam: false, sebep: "ic_hata" };
    }
  }
}
