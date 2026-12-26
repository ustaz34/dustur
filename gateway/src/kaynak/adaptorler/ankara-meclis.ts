// Ankara Büyükşehir Belediyesi meclis kararları (`sources/ankara_meclis.yaml`), `resmi_veri` aracının kaynağı: ortak uyarlayıcı `liste-belge.ts`. Liste yeniden eskiye sayfa sayfadır; yalnız künye verilir.
//
// KİŞİ ADI. HİÇBİR KARARIN ÖZETİ VERİLMEZ, yerine günü ve numarası yazar. Aşağıdaki konu kuralı görülmemiş on sayfada sınandı ve KALDI (25 Aralık 2026): göstereceği 187 özetin birinde bir kişinin açık adı ve sağlık bilgisi vardı.
// Özetler ancak yeni bir kural hiç bakılmamış sayfalarda ayrı okuyucuyla sınanıp geçerse açılır; o gün `kaynak-onbellek.ts` `YANIT_SURUMU` de artar.

import { manifestler } from "../../manifestler";
import { OZET_GIZLI, OZET_KAPALI } from "../../resmi-veri/kaynaklar";
import { trKucuk } from "../../turkce";
import { veriListesiAdaptoru, type ListeSatiri, type VeriFarki } from "./liste-belge";

/** Bu gün ve öncesinin özeti verilmez (`YYYY-AA-GG`); `9999-12-31`: hiçbirininki. `null` özetleri yalnız sınavda kalan kuralla süzer. */
const OZETSIZ_SON_GUN: string | null = "9999-12-31";

/** Sözler küçük harfli ve `ı` yerine `i` ile aranır; başka yazılmadıkça sözcüğün başıdır. `ad` ile `ada`, `adet`, `adres` karışmaz. */
const KISI_ADI_IZI = new RegExp(
  [
    `["“”„«»‘]|(?<![\\p{L}\\p{N}])['’]`, // tırnak içinde yazılan özel ad
    `(?<!\\p{L})(?:isim|ismi|ad(?!\\p{L})|ad[il]|[uü]nvan)`,
    `olarak\\s+(?:de[gğ]iş|düzelt|anil)`,
    `yaşat|(?<!\\p{L})(?:anisi|hatira|merhum|rahmetli|vefat|şehi[td]|gaziler)`,
    `(?<!\\p{L})(?:sayin(?!\\p{L})|bay(?:an)?(?!\\p{L})|(?:sn|av|dr|prof|doç)\\.)`,
    `(?<!\\p{L})(?:üye(?:si|leri|li[gğk])|seçi[lm]|görevlendir|ata(?:ma|n)|istifa|fahri|hemşe|ödül|plaket)`,
    `(?<!\\p{L})(?:mirasç|varis|veraset|hissedar|malik(?!\\p{L})|malik(?:in|ler)|vatandaş|şahis|şahs|kişi|ailesi)|o[gğ]lu(?!\\p{L})`,
  ].join("|"),
  "u",
);
/** Özet bir yere ad veriyor ya da bir kişiyi anıyor olabilir mi? Satır sonunda bölünmüş söz (`is- minin`) birleştirilir. */
export const kisiAdiGecebilirMi = (ozet: string): boolean => KISI_ADI_IZI.test(trKucuk(ozet).replace(/(\p{L})-\s+(?=\p{L})/gu, "$1").replaceAll("ı", "i"));

/** Kararın numarası sitedeki gibidir (kimliktekinde yıl da vardır). Özeti verilmeyen ya da yazmayan kararın adı günü ve numarasıdır; günü okunamayan karar eski sayılır. */
export function kararFarki({ sayi, tarih, konu }: ListeSatiri, ozetsizSonGun: string | null): VeriFarki {
  const no = sayi!.slice(sayi!.indexOf("-") + 1);
  const ozet = ozetsizSonGun !== null && (tarih ?? "") <= ozetsizSonGun ? OZET_KAPALI : konu === null ? "yazmıyor" : kisiAdiGecebilirMi(konu) ? OZET_GIZLI : null;
  if (ozet === null) return { bilgi: { sayi: no } };
  const gun = tarih === null ? "" : `${tarih.split("-").reverse().join(".")} günlü `;
  return { baslik: `${gun}${no} sayılı karar`, bilgi: { sayi: no, ozet } };
}

export const ankaraMeclisUyarlayicisi = (ozetsizSonGun: string | null) => veriListesiAdaptoru("ankara_meclis", manifestler, { veriFarki: (s) => kararFarki(s, ozetsizSonGun) });
export const ankaraMeclisAdaptoru = ankaraMeclisUyarlayicisi(OZETSIZ_SON_GUN);
