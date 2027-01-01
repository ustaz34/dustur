/**
 * Ekranda görünmeyen ama metinde okunan karakterler: etiket harfleri (U+E0000–E007F), değişke seçici ekleri (U+E0100–E01EF; her biri bir bayt gizler), görünmez işleçler (U+2061–2064), satır arası imleri (U+FFF9–FFFB) ve yön imleri. Belgeye gizli yönerge yazmaya yarar, Türkçe metinde işi yoktur.
 * Şapka, birleştirici işaret, yumuşak tire ve sıfır genişlikli karakterler bu kümede değildir. Python ikizi: `kodlama.py` `gorunmezsiz`.
 */
const GORUNMEZ = /[\u061c\u200e\u200f\u202a-\u202e\u2061-\u2064\u2066-\u2069\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]+/gu;

/**
 * Kaynaktan gelen metinden görünmez karakterleri atar. Süzgeç yalnız buradadır, iki yerde çağrılır:
 *   - Canlı okuma: HTML metni, bağlantı ve satır metni (`kaynak/html.ts`), PDF, DOCX, düz alanlar (`kaynak/ortak.ts` `temizMetin` ve `metinYaDaNone`, `metin-kesimi.ts` `tekSatir`). PDF.js tek başına duranı
 *     atar, harfle birlikte eşleneni (`ToUnicode`) atmaz.
 *   - Arşivden okuma: belge metni, alıntı, künye, dipnot ve çizelge. Yazarken süzülmez: eski kayıtlar özgün hâliyle durur, `ISLEME_SURUMU` değişmez (`test/arsiv/gorunmez-okuma.workers.test.ts`).
 */
export const gorunmezsiz = (metin: string): string => metin.replace(GORUNMEZ, "");
