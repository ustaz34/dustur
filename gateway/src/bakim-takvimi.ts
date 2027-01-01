// Bakım takvimi (tasarım 2026-12-29 arıza haberi §1): günü belli işler ve kaç gün önce hatırlatılacakları. Günü geçen iş, yapılana dek «günü geçti» diye kalır:
// yapılan işin satırı buradan silinir. Doğrulamanın son günü elle yazılmaz, gömülü süre ve uyum verisinden türetilir.

import type { Ariza } from "./ariza";
import { gunFarki } from "./gun";
import { gomuluSureler } from "./hesap/gomulu-sureler";
import { gunEkle } from "./hesap/gun";
import { gomuluKurallar } from "./uyum/gomulu-kurallar";
import { DOGRULAMA_TAZELIK_GUN } from "./uyum/motor";

export type BakimIsi = { kod: string; gun: string; once_gun: number; ne: string; ne_yapmali: string };

const ELLE: readonly BakimIsi[] = [
  { kod: "aym_iptali", gun: "2027-03-02", once_gun: 45, ne: "AYM iptali yürürlüğe giriyor (iki e-ticaret kuralı)", ne_yapmali: "docs/uyum-bakim.md §1 adımlarını uygulayın." },
  { kod: "node22", gun: "2027-04-30", once_gun: 45, ne: "Köprünün Node 22 desteği bitiyor", ne_yapmali: "Köprü kabının Node sürümünü yükseltip yayımlayın." },
  { kod: "ceza_tebligleri", gun: "2027-11-01", once_gun: 0, ne: "Yeniden değerleme oranı ve ceza tebliğleri zamanı", ne_yapmali: "Yeni yılın oranını ve tebliğlerini ceza verisine girin (docs/uyum-bakim.md §4)." },
  { kod: "bayram_gunleri", gun: "2027-12-31", once_gun: 45, ne: "Gelecek yılların dini bayram günleri girilmeli", ne_yapmali: "sureler/ortak/tatil-gunleri.yaml dosyasını güncelleyin (sureler/README.md)." },
  { kod: "ara_sertifika", gun: "2029-06-23", once_gun: 90, ne: "Köprünün sabit ara sertifikası bitiyor", ne_yapmali: "Kurumun yeni ara sertifikasını doğrulayıp köprüye koyun." },
];

/** Ağaçtaki bütün `dogrulama_tarihi` değerleri. */
function gunleriTopla(x: unknown, gunler: string[]): void {
  if (Object(x) !== x) return;
  for (const [ad, deger] of Object.entries(x as object)) {
    if (ad === "dogrulama_tarihi" && typeof deger === "string") gunler.push(deger);
    else gunleriTopla(deger, gunler);
  }
}

/** Süre dosyalarının ve taslak olmayan uyum kurallarının en eski doğrulamasının bayat olmayan son günü. */
function dogrulamaIsi(): BakimIsi[] {
  const gunler: string[] = [];
  gunleriTopla(gomuluSureler(), gunler);
  gunleriTopla(gomuluKurallar().kurallar.filter((k) => k.durum !== "taslak"), gunler);
  const enEski = gunler.sort()[0];
  return enEski === undefined
    ? []
    : [{ kod: "dogrulama", gun: gunEkle(enEski, DOGRULAMA_TAZELIK_GUN), once_gun: 45, ne: "Süre ve uyum doğrulamalarının son günü (sonrasında hesapla tarih vermez)", ne_yapmali: "Yenileme turunu koşun: docs/uyum-bakim.md §2." }];
}

export const bakimTakvimi = (): BakimIsi[] => [...ELLE, ...dogrulamaIsi()];

/** Günü yaklaşan ve geçen işler, gün sırasıyla. */
export function hatirlatmalar(bugun: string, isler: readonly BakimIsi[] = bakimTakvimi()): Ariza[] {
  return [...isler]
    .sort((a, b) => a.gun.localeCompare(b.gun))
    .flatMap(({ kod, gun, once_gun, ne, ne_yapmali }) => {
      const kalan = gunFarki(bugun, gun);
      if (kalan > once_gun) return [];
      const durum = kalan < 0 ? "günü geçti" : kalan === 0 ? "bugün" : `${kalan} gün kaldı`;
      return [{ kod, ne: `${ne}: ${gun} (${durum})`, ne_yapmali, ilk_gun: gunEkle(gun, -once_gun), tur: "hatirlatma" as const }];
    });
}
