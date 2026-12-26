// Zaman kaynağı (Task 12, Task 14'te ortak modüle taşındı).
//
// Bekçi (`bekci.ts`) ve federasyon (`federasyon.ts`) aynı soyutlamayı kullanır; testler sahte saat koyar. Çalışma zamanından bağımsızdır
// (düz Node'da da yüklenir).

export interface Saat {
  /** Epoch milisaniye. */
  simdi(): number;
  /**
   * `ms` sonra çözülür. `iptal` verilirse ve iptal edilirse zamanlayıcı kaldırılır ve söz hemen çözülür (zamanlayıcı sızmaz);
   * çağıran, iptal ettiyse sözün çözülmesini "süre doldu" saymamalıdır.
   */
  bekle(ms: number, iptal?: AbortSignal): Promise<void>;
}

export const GERCEK_SAAT: Saat = {
  simdi: () => Date.now(),
  bekle: (ms, iptal) =>
    new Promise<void>((coz) => {
      if (iptal?.aborted) return coz();
      const zamanlayici = setTimeout(() => {
        iptal?.removeEventListener("abort", durdur);
        coz();
      }, ms);
      const durdur = () => {
        clearTimeout(zamanlayici);
        coz();
      };
      iptal?.addEventListener("abort", durdur, { once: true });
    }),
};
