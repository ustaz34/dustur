// `kurum_karari_ara` / `kurum_karari_getir`de `kurum` alanının öbür yazımları (Tur 31): kısa ad, tam ad, harf büyüklüğü ve Türkçe harf farkı. Tablo KAPALIDIR, tahmin yoktur: tanınmayan ad olduğu gibi
// kalır ve araç bağlı kurumların listesini gösterir. Katlama `slug` iledir. Saf modül.
//
// `BDDK` ile `bedk` (Bilgi Edinme Değerlendirme Kurulu) başka kurumlardır.

import { LISTE_KURUMLARI, type ListeKurumu } from "./kurumlar";
import type { Manifestler } from "./manifestler";
import { slug } from "./tr-uri";

const belediye = (il: string): string[] => [`${il} Büyükşehir Belediyesi`, `${il} Belediyesi`];

const ADLAR: Readonly<Record<ListeKurumu | "kvkk" | "kik" | "seddk" | "gib", readonly string[]>> = {
  kvkk: ["Kişisel Verileri Koruma Kurulu", "Kişisel Verileri Koruma Kurumu", "Kişisel Verilerin Korunması Kurulu", "Kişisel Verilerin Korunması Kurumu", "KVK Kurulu", "KVK Kurumu", "KVKK Kurulu"],
  reklam: ["Reklam Kurulu"],
  rekabet: ["Rekabet Kurulu", "Rekabet Kurumu"],
  spk: ["Sermaye Piyasası Kurulu"],
  rtuk: ["Radyo ve Televizyon Üst Kurulu"],
  tbb: ["Türkiye Barolar Birliği", "Türkiye Barolar Birliği Disiplin Kurulu"],
  hsk: ["Hâkimler ve Savcılar Kurulu"],
  csgb: ["Çalışma ve Sosyal Güvenlik Bakanlığı"],
  cigm: ["Ceza İşleri Genel Müdürlüğü"],
  higm: ["Hukuk İşleri Genel Müdürlüğü"],
  arabuluculuk: ["Arabuluculuk Daire Başkanlığı"],
  bilirkisilik: ["Bilirkişilik Daire Başkanlığı"],
  yuksekogretim: ["YÖK", "Yükseköğretim Kurulu", "Yüksek Öğretim Kurulu"],
  tihek: ["Türkiye İnsan Hakları ve Eşitlik Kurumu", "Türkiye İnsan Hakları ve Eşitlik Kurulu"],
  kgk: ["Kamu Gözetimi Kurumu", "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumu", "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurulu"],
  bedk: ["Bilgi Edinme Değerlendirme Kurulu"],
  bursabelediye: belediye("Bursa"),
  kayseribelediye: belediye("Kayseri"),
  tcmb: ["Türkiye Cumhuriyet Merkez Bankası", "Merkez Bankası"],
  gaziantepbelediye: belediye("Gaziantep"),
  denizlibelediye: belediye("Denizli"),
  sanliurfavalilik: ["Şanlıurfa Valiliği"],
  mersinvalilik: ["Mersin Valiliği"],
  giresunvalilik: ["Giresun Valiliği"],
  btk: ["Bilgi Teknolojileri ve İletişim Kurumu", "Bilgi Teknolojileri ve İletişim Kurulu"],
  sayistay: ["Sayıştay Başkanlığı"],
  bddk: ["Bankacılık Düzenleme ve Denetleme Kurumu", "Bankacılık Düzenleme ve Denetleme Kurulu"],
  // Kapalı kaynaklar: tam adla sorulunca da kapalılığın gerekçesi görünsün.
  kik: ["Kamu İhale Kurumu", "Kamu İhale Kurulu"],
  seddk: ["Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurumu", "Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurulu"],
  gib: ["Gelir İdaresi Başkanlığı"],
};

const YAZIMDAN: ReadonlyMap<string, string> = new Map(Object.entries(ADLAR).flatMap(([kimlik, adlar]) => [kimlik, ...adlar].map((ad): [string, string] => [slug(ad), kimlik])));

/** Kimlikler arasında harf ve Türkçe harf farkıyla eşleşen; yoksa `undefined`. */
export const kimlikBul = (ad: string, kimlikler: readonly string[]): string | undefined => kimlikler.find((k) => k === ad) ?? kimlikler.find((k) => slug(k) === slug(ad));

/** Kapalı tablodaki kurum kimliği mi? */
export const tabloKurumuMu = (kimlik: string): boolean => Object.hasOwn(ADLAR, kimlik);

/** Yazılan adın kaynak kimliği; tanınmıyorsa girdinin kendisi. Kapalı kaynak kimliği de harf farkıyla bulunur. */
export function kurumAdiniCoz(ad: string, { kapali, kaynaklar }: Pick<Manifestler, "kapali"> & Partial<Pick<Manifestler, "kaynaklar">>): string {
  return YAZIMDAN.get(slug(ad)) ?? kimlikBul(ad, [...kapali.map((k) => k.kimlik), ...Object.keys(kaynaklar ?? {})]) ?? ad;
}
