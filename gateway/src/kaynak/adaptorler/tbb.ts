// Türkiye Barolar Birliği disiplin kararları (`sources/tbb.yaml`): ortak uyarlayıcı `liste-belge.ts`; açılan sayfanın istenen karar olduğu burada denetlenir.

import { listeAyari, sayiAnahtari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { AdaptorHatasi } from "../hata";
import { duzMetin, kararKunyesi, listeBelgeAdaptoru } from "./liste-belge";

/** Belge künyesini başında yazar; ilerideki `Karar No` anılan başka bir kararındır. */
const BAS_KARAKTER = 1000;
/**
 * Sayfa künyeyi iki kez yazar: önce ekranda görünmeyen bir özette (`Karar numarası: 2026/907. Konu: …`), sonra `Karar No` satırında. Özet konunun tamamını taşır: uzun konu `Karar No` satırını ilk
 * `BAS_KARAKTER`in dışına iter, o yüzden iki yazım da okunur. İkisinde de numara konudan öncedir: yalnız ilk sözün hemen ardındaki numara belgenin kendisinindir. Orada okunabilir bir
 * numara yoksa grup boştur; ileride, konuda anılan numaraya bakılmaz.
 */
const KARAR_NO = /Karar\s{1,4}(?:No|numaras[ıi])(?!\p{L})\s{0,4}:?\s{0,4}([0-9]{4}\/[0-9]+)?/iu;

/**
 * Kararın verilecek metni. `b.sayi` `null` ise yalnız sayfanın bir karar olduğuna bakılır.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: sayfa başka bir karar. `ayristirma_kaymasi`/`kimlik_dogrulanamadi`: sayfanın başında karar numarası yok ya da okunamıyor.
 */
export function tbbMetni(metin: string, b: { sayi: string | null }): string {
  const e = KARAR_NO.exec(metin);
  const belgenin = e === null || e.index >= BAS_KARAKTER ? undefined : e[1];
  if (belgenin === undefined) throw new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");
  if (b.sayi !== null && sayiAnahtari(belgenin) !== sayiAnahtari(b.sayi)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  return duzMetin(metin);
}

export const tbbAdaptoru = listeBelgeAdaptoru("tbb", listeAyari("tbb", manifestler)!, { kunye: kararKunyesi, isle: tbbMetni });
