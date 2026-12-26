// Kanarya künye alanı denetiminin test yardımcısı: bir adaptörün KAYITLI/gerçek yapıdaki fixture çıktısından beklenen alan kümesini TÜRETİR.
//
// `kanaryaBeklenenAlanlar` (src/kanarya-alanlari.ts) elle yazılmış bir küme sunar; bu yardımcı o kümeyi bağımsız hesaplar ve testler ikisinin eşit olmasını ister:
// beklenen küme = künye türünün ADAY alanlarından, adaptörün kayıtlı yanıtta öğelerin yarısından fazlasında BOŞ BIRAKMADIKLARI (kayıp kuralı: boş > n/2). Böylece küme adaptörün gerçek çıktısından sapamaz
// (adaptör bir alanı doldurmayı bıraktığında ya da yeni alan doldurduğunda test kırılır); kanaryanın alan kaybı denetimi de kendi ölçütüyle (`kayipAlanlar`) aynı karardır.
//
// ADAY alanlar künye şemalarının (`tipler.ts`) kimlik taşıyan alanlarıdır; `tip`, `kaynak`, `kimlik`, `resmi_link` gibi adaptörün HER ZAMAN kurduğu teknik alanlar ve
// koşullu alanlar (`ilk_derece_kaynagi`, `alt_mahkeme`, `es_kimlikler`, arşiv/ayrılmış blokları) aday değildir. Adayların şemada var olduğunu `kanarya-alanlari.test.ts` denetler.

import { kayipAlanlar } from "../../src/kanarya-sonucu";
import { Kunye, KurumBelgesi, MevzuatKunye, ResmiVeri, RGKalemi } from "../../src/tipler";

export const KUNYE_ADAYLARI = {
  karar: ["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"],
  mevzuat: ["mevzuat_no", "ad", "tur", "tertip", "rg_tarihi", "rg_sayisi", "tr_uri"],
  rg: ["tarih", "baslik", "url", "tr_uri"],
  kurum_belgesi: ["sayi", "tarih", "baslik", "tr_uri"],
  resmi_veri: ["tarih", "baslik"],
} as const;

export const KUNYE_SEMALARI = { karar: Kunye, mevzuat: MevzuatKunye, rg: RGKalemi, kurum_belgesi: KurumBelgesi, resmi_veri: ResmiVeri } as const;

export type KunyeTipi = keyof typeof KUNYE_ADAYLARI;

/** Fixture çıktısındaki öğelerin künye türü (ilk öğenin `tip`'i); öğe yoksa ya da tür adaylarda yoksa test açıkça düşer. */
export function kunyeTipi(veri: { ogeler: readonly unknown[] }): KunyeTipi {
  const ilk = veri.ogeler[0] as { tip?: unknown } | undefined;
  if (ilk === undefined || typeof ilk.tip !== "string" || !Object.hasOwn(KUNYE_ADAYLARI, ilk.tip)) throw new Error(`fixture çıktısında künye türü okunamadı: ${JSON.stringify(ilk?.tip)}`);
  return ilk.tip as KunyeTipi;
}

/** Adaptörün fixture çıktısından TÜRETİLEN beklenen alanlar (aday sırasıyla): öğelerin yarısından fazlasında boş olmayan adaylar (`kayipAlanlar` kuralının tümleyeni). */
export function turetilenAlanlar(veri: { ogeler: readonly unknown[] }): string[] {
  const adaylar = KUNYE_ADAYLARI[kunyeTipi(veri)];
  const kayip = new Set(kayipAlanlar(veri.ogeler, adaylar));
  return adaylar.filter((a) => !kayip.has(a));
}
