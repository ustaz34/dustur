// Sahte Workflow `step` (testler için): Workflow anlamını taklit eder. `do` sonucu ada göre önbelleğe alır (yeniden oynatma), sonucu JSON'a gidip getirir (Workflow adım sonuçları saklanır:
// serileştirilebilir olmalıdır); yeniden deneme YAPMAZ (hata doğrudan yayılır). `sleepUntil` saati hedefe taşır. Korpus ve mevzuat tohumu testleri ortak kullanır.

import type { WorkflowStep } from "cloudflare:workers";

export class SahteAdim {
  readonly adimlar: string[] = [];
  readonly uykular: Array<{ ad: string; tarih: Date }> = [];
  /** Uykuya girilirken çağrılır (testler o andaki durumu okur). */
  uykuda: ((tarih: Date) => Promise<void>) | undefined;
  /** Her `do` adımı bittikten sonra (adın kendisiyle) çağrılır. */
  sonra: ((ad: string) => Promise<void>) | undefined;
  readonly #onbellek = new Map<string, string>();
  constructor(private readonly saat: { simdi: Date }) {}

  readonly step = {
    do: async (ad: string, ...argumanlar: unknown[]): Promise<unknown> => {
      const geriCagri = argumanlar[argumanlar.length - 1] as (ctx: unknown) => Promise<unknown>;
      this.adimlar.push(ad);
      const var_ = this.#onbellek.get(ad);
      if (var_ !== undefined) return JSON.parse(var_) as unknown; // yeniden oynatma: adım çalışmaz
      const sonuc = await geriCagri({ attempt: 1 });
      this.#onbellek.set(ad, JSON.stringify(sonuc ?? null));
      await this.sonra?.(ad);
      return JSON.parse(JSON.stringify(sonuc ?? null)) as unknown;
    },
    sleep: async (): Promise<void> => {
      throw new Error("test: `sleep` beklenmiyordu (`sleepUntil` kullanılır)");
    },
    sleepUntil: async (ad: string, tarih: Date | number): Promise<void> => {
      const t = new Date(tarih);
      if (t.getTime() < this.saat.simdi.getTime()) throw new Error("You can't sleep until a time in the past"); // yerel motor gibi (uyanıp yeniden oynatılan uykuda da)
      this.uykular.push({ ad, tarih: t });
      await this.uykuda?.(t);
      this.saat.simdi = t; // uyanınca saat hedefe gelir
    },
  } as unknown as WorkflowStep;
}
