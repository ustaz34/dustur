// Kanunun maddelerinden sonraki eklerin başlıkları (`mevzuat-derinlik.ts` ile `dayanak/tarihce.ts` ortak kullanır). Ayrı dosyadadır: ayrı derlenen geçmiş modülüne kökleyici girmesin.

export const CETVEL = "(?:TABLO|TARİFE|CETVEL|LİSTE)(?:S?[İU])?";
/** Büyük harfe çevrilmiş satırda: `(2) SAYILI TABLO`, `EK – VIII/A SAYILI CETVEL`. */
export const NUMARALI_CETVEL = new RegExp(`^(?:EK ?[–-]? ?)?\\(?(?:[0-9]{1,2}|[IVX]{1,5})(?:/[A-Z])?\\)? ?SAYILI (?:[^,.;]{1,80} )?${CETVEL}$`, "u");
/** `… SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜMLER`; metin çoğu kez aynı satırda sürer. Değişiklik listesinin `İşlenemeyen Hüküm` hücresi başlık değildir. */
export const ISLENEMEYEN = /^(?:[^\p{Ll}]{0,150}İŞLENEM[Eİ]YEN|.{1,150}(?:Kanuna|Kanununa|Kararnameye|Tüzüğe) İşlenem[ei]yen)(?: (?:GEÇİCİ |Geçici )?(?:HÜKÜM|MADDE|Hüküm|Madde)(?:LER|ler)?(?!\p{L})(?: ?:)?)?/u;
