// Tam sayımın sürüm biçimi: R2'deki nesnelerin adları, kovalar, bölüm satırları ve kayıt tipleri (tasarım 2026-12-23 §6.2). Saf: ağ, depo ve saat yok. Sayan iş yazar, kapı okur.
//
// Düzen (`sayim/tam/<surum>/`):
//   plan.json                    SurumPlani
//   parca/<ilk satır>.bin        64 gzip üyesi, kova sırasıyla: `kovalaraBol`un metinleri. `.json`u (ParcaKaydi) ondan sonra yazılır; `.json`u olmayan parça yarımdır.
//   kova/<00–63>.bin, .json.gz   birleşmiş kovanın üyeleri; KovaDizini
//   ozet.json                    SurumOzeti
// `sayim/guncel.json` (GuncelSurum) yayımlanan sürümü gösterir.
//
// Bölüm satırları (her satır bir JSON dizisi, satır sonuyla biter):
//   `toplama.ts`in `dagilim` satırı          ["madde","6098/352","yargitay","3-hukuk-dairesi",2021,"bozma",4]
//   liste, yıla ayrılmış; tarihsizde null    ["liste","6098/352",2021,2,[[tarih,tür,daire,karşı oy,kimlik],…]]
// Maddenin iki tür satırı da aynı kovadadır. Metin yalnız sayılan kararlara bağlıdır, eklenme sırasına değil: yeniden koşan adım aynı baytı yazar.
//
// Birleşmiş kova: `.bin`de art arda gzip üyeleri; yerleri KovaDizini'nde. `.json.gz` tek gzip üyesidir, KovaDizini'nin JSON'u. Her üye satırı, sonuncusu da, satır sonuyla biter.
//   dağılım üyesi (`d`)  maddenin yukarıdaki `dagilim` satırları olduğu gibi, kod birimi sırasında; bütün kümeler tek üyede.
//   liste üyesi (`l`)    satır başına bir karar, `toplama.ts`in yazdığı kayıt   ["2021-05-04","onama","3-hukuk-dairesi",false,"yargitay:1"]
//                        Yeni tarih önde, tarihsizler sonda, aynı günde kod birimi sırası. `yeni`/`eski` tarihli kayıtlardandır; hepsi tarihsizse ikisi de null.
//                        Bölünmüş maddede üye tek yıldır; bölünmemiş maddenin tek üyesinde tarihsiz kayıt da olabilir. `madde` kümesinde geçmeyen maddenin `l`si boştur.
//
// `bicim` ve `sayim_surumu` alanlarını denetlemek nesneyi okuyanın işidir.

import type { SonucTuru } from "../../tipler";
import type { Sayim, SayimSayaclari } from "./toplama";

/**
 * Bir kararın kaydını belirleyen kodun sürümü: `karar-kaydi.ts` ya da dayandığı okuyuculardan biri (`hukum-ozeti`, `sonuc-turu`, `atif-ayikla`, `daire-normal`, kabul yılı ve yürürlük tabloları) kaydı değiştirecek
 * biçimde değişince artırılır; `sayim-surumu.test.ts` haber verir. Sürümü farklı sayımlar toplanmaz. 1 = 24 Aralık 2026 denemesinin kuralları.
 */
export const SAYIM_SURUMU = 2;
/** Bu dosyadaki biçimlerin sürümü. */
export const BICIM_SURUMU = 1;
export const KOVA_SAYISI = 64;
export const SURUM_KALIBI = /^[0-9]{4}-[0-9]{2}(?:-[a-z0-9]{1,20}){0,3}$/;
export const GUNCEL_ANAHTARI = "sayim/guncel.json";

/** Sürümün nesnesi; `ad` verilmezse öneki. Önek `/` ile biter: `2027-01`i listeleyen, `2027-01-kanarya-1`i görmez. */
export const surumYolu = (surum: string, ad = ""): string => `sayim/tam/${surum}/${ad}`;
export const parcaAdi = (bas: number, uzanti: "bin" | "json"): string => `parca/${String(bas).padStart(9, "0")}.${uzanti}`;
export const kovaAdi = (kova: number, uzanti: "bin" | "json.gz"): string => `kova/${String(kova).padStart(2, "0")}.${uzanti}`;

/** Maddenin kovası: FNV-1a (32 bit, UTF-16 kod birimleri üzerinden), mod 64. Değişirse yazılmış sürümler okunamaz. */
export function kovaNo(madde: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < madde.length; i++) h = Math.imul(h ^ madde.charCodeAt(i), 0x01000193);
  return (h >>> 0) % KOVA_SAYISI;
}

/** Sayımın 64 bölümü, kova sırasıyla; satırlar kod birimi sırasında. `genel` ve sayaçlar bölümlerde yoktur. */
export function kovalaraBol(s: Sayim): string[] {
  const kovalar: string[][] = Array.from({ length: KOVA_SAYISI }, () => []);
  for (const [anahtar, sayi] of s.dagilim) {
    const [, madde] = JSON.parse(anahtar) as [kume: string, madde: string];
    kovalar[kovaNo(madde)]!.push(`${anahtar.slice(0, -1)},${sayi}]`);
  }
  for (const [madde, kayitlar] of s.liste) {
    const yillar = new Map<string, string[]>();
    for (const kayit of kayitlar) {
      const yil = kayit.startsWith("[null,") ? "null" : kayit.slice(2, 6); // ["2021-05-04",…
      const l = yillar.get(yil);
      if (l === undefined) yillar.set(yil, [kayit]);
      else l.push(kayit);
    }
    const kova = kovalar[kovaNo(madde)]!;
    for (const [yil, l] of yillar) kova.push(`["liste",${JSON.stringify(madde)},${yil},${l.length},[${l.sort().join(",")}]]`);
  }
  return kovalar.map((l) => l.sort().map((x) => `${x}\n`).join(""));
}

export type KovaSatiri =
  /** `kayitlar`: açılmamış JSON dizisi. */
  | { tur: "liste"; madde: string; yil: number | null; adet: number; kayitlar: string }
  /** `anahtar`: `Sayim.dagilim`ın anahtarı. */
  | { tur: "dagilim"; kume: string; madde: string; anahtar: string; sayi: number };

const METIN = String.raw`"[^"\\]*(?:\\.[^"\\]*)*"`;
const YIL = String.raw`null|[1-9]\d{3}`;
const SAYI = String.raw`[1-9]\d*`;
const LISTE_BASI = new RegExp(String.raw`^\["liste",(${METIN}),(${YIL}),(${SAYI}),(?=\[\[)`);
/** Son kaydın son alanı kimliktir. Satırda bir kez geçer: ortada da varsa iki satır birleşmiştir. */
const LISTE_SONU = '"]]]';
const DAGILIM = new RegExp(String.raw`^\["([a-z_]+)",(${METIN}),${METIN},${METIN},(?:${YIL}),${METIN},(${SAYI})\]$`);

/**
 * Bölümün bir satırı, satır sonu olmadan. Listenin kayıtlarını açmaz (en ağır kovada bir milyondan çoktur): yalnız başı ve sonu denetlenir, `adet`in kayıtlarla tuttuğuna onları açan bakar.
 * @throws {Error} `satir_bozuk`: yarım, bozuk ya da başka biçimde satır. İleti satırın içeriğini taşımaz.
 */
export function satirCoz(satir: string): KovaSatiri {
  if (satir.startsWith('["liste",')) {
    const m = LISTE_BASI.exec(satir);
    if (m === null || satir.indexOf(LISTE_SONU) !== satir.length - LISTE_SONU.length) throw new Error("satir_bozuk");
    return { tur: "liste", madde: JSON.parse(m[1]!) as string, yil: m[2] === "null" ? null : Number(m[2]), adet: Number(m[3]), kayitlar: satir.slice(m[0].length, -1) };
  }
  const m = DAGILIM.exec(satir);
  if (m === null) throw new Error("satir_bozuk");
  return { tur: "dagilim", kume: m[1]!, madde: JSON.parse(m[2]!) as string, anahtar: `${satir.slice(0, satir.lastIndexOf(","))}]`, sayi: Number(m[3]) };
}

/** Anahtar: `kunye.source`. */
export type Kaynaklar = Record<string, { adet: number; en_eski: string | null; en_yeni: string | null }>;
/** Kararın sayılamama nedeni. `kayit_cikarilamadi`: metin sağlam, `kararKaydi` hata verdi. */
export type AcilmamaNedeni = "paket_yok" | "uye_bozuk" | "ozet_uyusmuyor" | "kayit_cikarilamadi";

/** `bas`–`son`: sayılan künye satırları (`rowid`), iki uç dahil; `son_kimlik` son satırın `corpus_id`sidir. `taban`: kararları yeniden okunmadan katılan sürüm. */
export type SurumPlani = { surum: string; bicim: number; sayim_surumu: number; taban: string | null; bas: number; son: number; son_kimlik: string; kismi: boolean; baslangic: string };

/** `sira`: `<surum>:<corpus_id>` özeti; en küçükler seçilir. `ek`: tabanlı sürümün kendi saydığı karar; tabandan gelende yoktur. */
export type DenetimOrnegi = { sira: string; corpus_id: string; ek?: boolean };

/** `aranan`: bakılan kararların listelerde bulunması gereken satırları. 0 ise hiçbir liste sınanmamıştır: maddesiz, yalnız usul maddesi anan ya da ilk derece kararı listede aranacak satır vermez. */
export type DenetimSayisi = { bakilan: number; ayni: number; aranan: number };

export type ParcaKaydi = {
  bas: number;
  son: number;
  paket: number;
  /** `islenen` + `nedenler`in toplamı. */
  kunye_satiri: number;
  islenen: number;
  nedenler: Record<AcilmamaNedeni, number>;
  /** Sayılamayan kararların kimlikleri. */
  acilamayan: string[];
  /** Pakette duran, hiçbir künyenin göstermediği karar. */
  kunyesiz_uye: number;
  /** Künyelerin örtmediği baytlardan karar olarak açılamayanlar. */
  acilmayan_bosluk_bayt: number;
  okunan_bayt: number;
  kaynaklar: Kaynaklar;
  sayaclar: SayimSayaclari;
  /** `Sayim.genel`in girdileri. */
  genel: [string, number][];
  liste_cifti: number;
  /** 64 gzip üyesinin bayt uzunluğu, kova sırasıyla. */
  bolum: number[];
  ornekler: DenetimOrnegi[];
};

/** `yeni` ve `eski`: üyedeki en yeni ve en eski karar tarihi. */
export type ListeUyesi = [yeni: string | null, eski: string | null, satir: number, ofset: number, uzunluk: number];
/**
 * Madde → dağılım satırlarının üyesi (`d`) ve liste üyeleri (`l`), `kova/<kk>.bin` içindeki yerleriyle.
 * `kova_surumu`: kovayı birleştiren kodun sürümü (`KOVA_SURUMU`, `ice-aktarma/sayim-kova.ts`). Duran iş sürdürülürken ve sürüm taban alınırken bakılır; kapı aramaz, olmayan dizini de okur.
 */
export type KovaDizini = { bicim: number; kova_surumu?: number; surum: string; kova: number; maddeler: Record<string, { d: [ofset: number, uzunluk: number]; l: ListeUyesi[] }> };

export type SurumOzeti = Omit<SurumPlani, "baslangic"> & {
  /** 64 kovanın hepsini birleştiren kodun sürümü; bugünkü olmayan sürüm taban olamaz. */
  kova_surumu?: number;
  durum: "tamam" | "denetim_farkli";
  sayim_tarihi: string;
  kunye_satiri: number;
  islenen: number;
  acilamayan: number;
  nedenler: Record<AcilmamaNedeni, number>;
  kunyesiz_uye: number;
  paket: number;
  kaynaklar: Kaynaklar;
  sayaclar: SayimSayaclari;
  tur_toplamlari: Record<SonucTuru, number>;
  ilk_derece_tur_toplamlari: Record<SonucTuru, number>;
  madde: number;
  liste_cifti: number;
  bayt: { okunan: number; parca: number; kova: number; dizin: number };
  /** `farkli`: yeniden okununca listedeki satırları tutmayan kararların kimlikleri. `taban` ve `ek` yalnız tabanlı sürümdedir, toplamları ilk üç sayıdır. */
  denetim: DenetimSayisi & { farkli: string[]; taban?: DenetimSayisi; ek?: DenetimSayisi };
};

/** `surum: null`: yayımlanmış sayım yok. */
export type GuncelSurum = { surum: string | null; onceki: string | null; yayin: string };
