// `ustaz-hukuk-bildirim`in tek Durable Object'i: gazete okuması (`okuma.ts`), proje kaydı ve haberler (`projeler.ts`), teslimat (`teslimat.ts`) aynı SQLite deposunu paylaşır. Burada yalnız bağlama ve alarm vardır.
//
// Alarm her zaman kuruludur: cron durursa da yarım kalan olaylar işlenir, susan kanal bildirilir, bekleyen mesaj gider.

import { DurableObject } from "cloudflare:workers";

import { GERCEK_SAAT } from "../../../src/saat";
import { Okuma } from "./okuma";
import { type BildirimOrtami, yapilandirma } from "./ortam";
import { ALARM_AZAMI_MS, ProjeKaldirildi, Projeler, YARIM_IS_MS } from "./projeler";
import { type AcikAnahtar, Teslimat } from "./teslimat";
import type { DefterYuzu, EsitlemeSonucu, HaberSayfasi, Yanit } from "./yuz";

/** `Yanit.neden`: beklenmeyen hata. İletisi dışarı çıkmaz, `RED`de yoktur. */
export const IC_HATA = "ic_hata";
const gunluk = (olay: string) => console.error(JSON.stringify({ olay }));

export class Defter extends DurableObject<BildirimOrtami> implements DefterYuzu {
  readonly #teslimat: Teslimat;
  readonly #projeler: Projeler;

  constructor(ctx: DurableObjectState, env: BildirimOrtami) {
    super(ctx, env);
    const { kendiKokeni, yasakHostlar } = yapilandirma(env);
    const { sql } = ctx.storage;
    this.#teslimat = new Teslimat({ sql, yasakHostlar });
    this.#projeler = new Projeler({
      sql,
      tekParca: (is) => ctx.storage.transactionSync(is),
      okuma: new Okuma({ sql, kapi: env.KAPI }),
      kapi: env.KAPI,
      teslimat: this.#teslimat,
      saat: GERCEK_SAAT,
      kendiKokeni,
    });
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + ALARM_AZAMI_MS);
    });
  }

  /** Zamanlanmış okuma. Okuma yarıda kesilirse alarm kalanı kısa sürede işlesin diye önce erkene kurulur. */
  async kos(an: Date): Promise<void> {
    await this.#alarmKur(Date.now() + YARIM_IS_MS);
    await this.#sar(() => this.#projeler.kos(an));
  }

  /** Fırlatmaz. Sıradaki alarm işten önce kurulur: iş yarıda kesilse de zincir kopmaz. */
  override async alarm(): Promise<void> {
    try {
      await this.ctx.storage.setAlarm(Date.now() + YARIM_IS_MS);
      await this.#projeler.alarm(new Date());
      await this.ctx.storage.setAlarm(this.#projeler.sonraki());
    } catch {
      gunluk("alarm_dustu");
    }
  }

  /** Kurulu alarm daha erkense dokunmaz: sık çağrı onu ertelemez, depoya da yazmaz. */
  async #alarmKur(enGec = Infinity): Promise<void> {
    const an = Math.min(this.#projeler.sonraki(), enGec);
    const kurulu = await this.ctx.storage.getAlarm();
    if (kurulu === null || an < kurulu) await this.ctx.storage.setAlarm(an);
  }

  /** İşten sonra alarmı yeniden kurar. Beklenmeyen hatanın iletisi (veri taşıyabilir) çağırana gitmez. */
  async #sar<T>(is: () => T | Promise<T>): Promise<T> {
    try {
      const sonuc = await is();
      await this.#alarmKur();
      return sonuc;
    } catch {
      gunluk("defter_ic_hata");
      throw new Error("defter_ic_hata");
    }
  }

  depoProjesi(depoNo: string): Promise<{ projeNo: string; dal: string } | null> {
    return this.#sar(() => this.#projeler.depoProjesi(depoNo));
  }
  haberler(projeNo: string, sonra: number): Promise<HaberSayfasi | null> {
    return this.#sar(() => {
      try {
        return this.#projeler.haberler(projeNo, sonra);
      } catch (hata) {
        if (hata instanceof ProjeKaldirildi) return null;
        throw hata;
      }
    });
  }
  abonelikYaz(projeNo: string, abonelik: unknown): Promise<Yanit<EsitlemeSonucu>> {
    return this.#sar(() => this.#projeler.abonelikYaz(projeNo, abonelik));
  }
  anahtarlar(): Promise<AcikAnahtar[]> {
    return this.#sar(() => this.#teslimat.anahtarlar());
  }
  async cagir(islem: string, girdi: unknown): Promise<Yanit<unknown>> {
    try {
      return await this.#sar(() => this.#projeler.cagir(islem, girdi));
    } catch {
      return { tamam: false, neden: IC_HATA };
    }
  }
}
