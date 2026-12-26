// Captcha DÜZ işaret listesi: ana kapıdaki canlı yanıt algılayıcısı (`algila.ts`) ile ölçüm Worker'ının (`olcum.ts`) ORTAK sabiti (yeniden inceleme 1, N-4).
//
// Neden ayrı modül: `algila.ts` listeyi eskiden `../olcum`'dan alıyordu; `olcum.ts` ölçüm Worker'ının modülüdür (hedef listesi JSON'u `uretilen/olcum-hedefleri.json` dahil) ve ana kapı
// paketine sızıyordu. Bu dosya BAĞIMSIZDIR (içe aktarma yok): ana kapı yalnız bunu bağlar. İki liste ayrışamaz (R3 I-2):
//   - `olcum.ts` aynı diziyi kendi dosyasında LITERAL taşır, çünkü Python testi (`adapters-tr/tests/test_probe.py`, `tools/olcum/probe.py` eşitliği) o dosyanın kaynağında
//     `CAPTCHA_ISARETLERI = [...]` dizisini arar; `test/kaynak/captcha-isaretleri.test.ts` iki literalin AYNI olduğunu doğrular.
//   - Python tarafı tek kaynağa indirilmek istenirse: `test_probe.py` regex'i bu dosyaya çevrilir, sonra `olcum.ts` literali bu modülden yeniden dışa aktarıma dönüştürülür.
// Küçük harfli arama dizgileridir (yanıt metni küçük harfe çevrilerek aranır).

/**
 * 200 koduyla dönebilen WAF engel sayfasının bilinen cümleleri (F5 BIG-IP ASM). Tek liste budur; Python eşi `algila.py` `ENGEL_CUMLELERI`, eşitliği `tests/test_algila.py` denetler.
 * Nerede arandığı `algila.ts` `engelCumleleri`ndedir: yalnız `<title>` başında ve kısa gövdede (kanun ya da karar metninde geçen cümle devre açmasın).
 */
export const ENGEL_CUMLELERI = ["request rejected", "the requested url was rejected"] as const;

export const CAPTCHA_ISARETLERI = [
  "displaycaptcha",
  "recaptchatimeout",
  "data-sitekey",
  "cf-turnstile",
  "g-recaptcha",
  "recaptcha/api",
  "grecaptcha",
] as const;
