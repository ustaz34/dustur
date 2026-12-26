export type FarkSatiri = { tur: " " | "+" | "-"; eski: number; yeni: number; metin: string };
export type FarkParcasi = { baslik: string; satirlar: FarkSatiri[] };
export type FarkDosyasi = {
  yol: string;
  /** İçeriği farkta görünmeyen dosyanın nedeni (`ikili`, `birleştirme farkı`, `birleştirmesi bitmemiş`, `alt modül`, `LFS işaretçisi`, `silinmiş, içeriği farkta yok`); içerik okunduysa null. */
  icerikYok: string | null;
  /** Yeniden adlandırılan ya da kopyalanan dosyada kaynağın yolu; öbürlerinde `yol`un aynısı. */
  eskiYol: string;
  kopya: boolean;
  yeniDosya: boolean;
  /** Parçanın satırları `@@` başlığındaki sayıları tutmuyor: fark elle düzenlenmiş ya da yarıda kesilmiş. */
  bozuk: boolean;
  eklenen: { satir: number; metin: string }[];
  silinen: { satir: number; metin: string }[];
  parcalar: FarkParcasi[];
};
export type Fark = { dosyalar: FarkDosyasi[]; kesildi: boolean; okunmayan: string[] };
export const AZAMI_BAYT: number;
export function diffOku(metin: string): Fark;
