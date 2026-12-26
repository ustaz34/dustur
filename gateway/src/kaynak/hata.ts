// Kaynak hatası (Python `adapters-tr/hukuk_tr/zarf.py` `AdaptorHatasi` ve `sebep_gecerli_mi` karşılığı).
//
// Sebep sabitleri (`SEBEPLER`, `HTTP_SEBEBI_KALIBI`) ve doğrulama işlevi `../tipler`'de zaten vardır; burada yeniden yazılmaz,
// kaynak katmanının (`gateway/src/kaynak/*`) tek giriş noktası olsun diye yeniden dışa aktarılır.

import { sebepGecerliMi, type Sebep } from "../tipler";

export { sebepGecerliMi };

/**
 * Kaynak hatası. `sebep` bilinen bir sebep olmalıdır (`SEBEPLER` ya da `http_<kod>`).
 *
 * Bilinmeyen `sebep` hata fırlatır (Python'da `ValueError`): yazım hatası sınırda değil, adaptörde yakalansın.
 */
export class AdaptorHatasi extends Error {
  readonly sebep: Sebep;
  readonly ayrinti: string | null;
  /** Bekçiye bildirilen bekleme süresi (sn). Devre açan sebeplerde tabana YÜKSELTİLMİŞTİR (`istemci.ts` `#hata`): kaynağın verdiği süre değildir. */
  readonly retryAfterSn: number | null;
  /** Kaynağın `Retry-After` ile verdiği HAM süre (sn); vermediyse `null`. Hiçbir karara girmez: yalnız bekçinin `devre_acildi` günlük satırı içindir. */
  readonly kaynakRetryAfterSn: number | null;

  constructor(sebep: string, ayrinti: string | null = null, retryAfterSn: number | null = null, kaynakRetryAfterSn: number | null = null) {
    if (!sebepGecerliMi(sebep)) throw new Error(`bilinmeyen sebep: ${JSON.stringify(sebep)}`);
    super(ayrinti ? `${sebep}: ${ayrinti}` : sebep); // Python `__str__` ile aynı biçim
    this.name = "AdaptorHatasi";
    this.sebep = sebep;
    this.ayrinti = ayrinti ?? null;
    this.retryAfterSn = retryAfterSn ?? null;
    this.kaynakRetryAfterSn = kaynakRetryAfterSn ?? null;
  }
}
