// Arşiv kollarının (karar, mevzuat/RG, künye) `arsivAra`dan AYRI üretebileceği uyarılar: tek kapalı küme (son inceleme R1 M-9; eskiden üç dosyada üçlü kopya).
//
// Hepsi `arsiv_kolu_hata/` önekinde ve caveat'tir (`ara.ts` `ARSIV_KOLU_UYARILARI`ndaki adlara EK değil: aynı önek altında ayrı sabitler). Yeni bir kol uyarısı gerekirse BURAYA eklenir; her kol kendi
// adıyla (`KARAR_KOLU_UYARILARI`, `MEVZUAT_KOLU_UYARILARI`, `KUNYE_KOLU_UYARILARI`) aynı diziyi yeniden dışa aktarır.

export const KOL_UYARILARI = ["arsiv_kolu_hata/kunye", "arsiv_kolu_hata/beklenmeyen", "arsiv_kolu_hata/zaman_asimi"] as const;

export type KolUyarisi = (typeof KOL_UYARILARI)[number];
