// ÜRETİLDİ — elle düzenlemeyin. Üretici: gateway/scripts/isci-sema.mjs (`npm run isci-sema`); kaynak: contract/schemas/*.schema.json.
// İşçi istek gövdesi doğrulayıcıları (Ajv standalone: Workers dinamik kod üretimine izin vermez). Her dışa aktarım `islemler.<kaynak>.<islem>` içindir:
// `<kaynak>__<islem>(govde): boolean`. Şema değişirse yeniden üretilip commit edilmelidir (test: sema.test.ts `uretilen_dogrulayici_guncel`).
/** Üretilmiş doğrulayıcı: `true` ise gövde şemaya uyar (hata ayrıntısı alınmaz). */
export type Dogrulayici = (govde: unknown) => boolean;
export const aym__ara: Dogrulayici;
export const aym__getir: Dogrulayici;
export const bedesten__ara: Dogrulayici;
export const bedesten__gerekce_getir: Dogrulayici;
export const bedesten__getir: Dogrulayici;
export const bedesten__madde_agaci: Dogrulayici;
export const bedesten__madde_getir: Dogrulayici;
export const bedesten__mevzuat_ara: Dogrulayici;
export const bedesten__mevzuat_metni: Dogrulayici;
export const bedesten__mevzuat_turleri: Dogrulayici;
export const hudoc__ara: Dogrulayici;
export const hudoc__getir: Dogrulayici;
export const kvkk__ara: Dogrulayici;
export const kvkk__getir: Dogrulayici;
export const liste_belge__ara: Dogrulayici;
export const liste_belge__getir: Dogrulayici;
export const mevzuat_gov__ara: Dogrulayici;
export const mevzuat_gov__metin: Dogrulayici;
export const rekabet__ara: Dogrulayici;
export const rekabet__getir: Dogrulayici;
export const reklam__ara: Dogrulayici;
export const reklam__getir: Dogrulayici;
export const resmi_gazete__fihrist: Dogrulayici;
export const resmi_gazete__kalem_getir: Dogrulayici;
export const resmi_veri__ara: Dogrulayici;
export const resmi_veri__getir: Dogrulayici;
export const spk__ara: Dogrulayici;
export const spk__getir: Dogrulayici;
export const untc__ara: Dogrulayici;
export const untc__getir: Dogrulayici;
export const uyusmazlik__ara: Dogrulayici;
export const uyusmazlik__getir: Dogrulayici;
export const yargitay__ara: Dogrulayici;
export const yargitay__getir: Dogrulayici;
export const yargitay__sozluk: Dogrulayici;
