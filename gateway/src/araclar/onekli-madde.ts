// Ek, geçici, muvakkat ve mükerrer madde hakkında `mevzuat_getir` ile `kunye_dogrula`nın ortak söyledikleri (Tur 5 H1). Hangi başlığın kanunun kendi maddesi sayıldığı `madde-ayikla.ts` dosya başındadır.

import { trKucuk } from "../turkce";
import { ayniOnek, maddeDizini, maddeNoAyni, maddeNoSirala, maddeNoTam, maddeNoYaz, type BulunanMadde, type MaddeNo } from "./madde-ayikla";
import { gunYaz, kanunSonDegisikligi } from "./metin-tarihi";

/**
 * Bulunan maddenin yanıttaki adı: kanunda `muvakkat N` ile `geçici N`den yalnız biri varsa `geçici N` (adresi ve arşiv anahtarı da odur), öbür her durumda istenen. `oburYazim`: bkz.
 * `MaddeAyiklamaSonucu`.
 */
export const yanittakiNo = (istenen: MaddeNo, oburYazim: MaddeNo | null): MaddeNo => (istenen.onek === "muvakkat" && oburYazim === null ? { ...istenen, onek: "geçici" } : istenen);

/** Bulunan maddenin kanundaki yazımı. Ortak başlığın içinde kalan numaranın yalnız öneki yazılıdır (`Muvakkat Madde 1 ilâ 3 –`). */
export const kanundakiNo = (istenen: MaddeNo, { birebir, baslik: { araliklar } }: Pick<BulunanMadde, "birebir" | "baslik">): MaddeNo =>
  birebir ? istenen : (araliklar.flatMap((a) => [a.ilk, a.son]).find((n) => maddeNoAyni(n, istenen)) ?? { ...istenen, onek: araliklar[0]!.ilk.onek });

/** Kanundaki yazımı (`kanundaki`) istenenden ya da yanıttaki adından ayrılan madde için `[söylenen, kanundaki]`; ayrılmıyorsa `null`. */
export function yazimFarki(istenen: MaddeNo, kanundaki: MaddeNo, oburYazim: MaddeNo | null): [MaddeNo, MaddeNo] | null {
  if (!maddeNoTam(istenen, kanundaki)) return [istenen, kanundaki];
  const ad = yanittakiNo(istenen, oburYazim);
  return maddeNoTam(ad, kanundaki) ? null : [ad, kanundaki];
}

/** Bulunan önekli madde hakkında söylenecekler; düz maddede boştur. `siraDisi` ve `belirsiz` maddede çağıran ayrıca `eslesme_belirsiz` ekler. */
export function onekliNotlari(istenen: MaddeNo, { siraDisi, oburleri, belirsiz, oburYazim }: Pick<BulunanMadde, "siraDisi" | "oburleri" | "belirsiz" | "oburYazim">): string[] {
  if (istenen.onek === "") return [];
  const ad = maddeNoYaz(yanittakiNo(istenen, oburYazim));
  const daha = `${ad} adını taşıyan ${oburleri} başlık daha var`;
  return [
    ...(siraDisi ? [`madde ${ad} kanunun yürütme maddesinden sonra duruyor: metne eklenmiş başka bir düzenlemeye ait olabilir`] : []),
    ...(oburleri === 0
      ? []
      : [
          belirsiz
            ? `${daha}, hangisinin kanunun kendi maddesi olduğu anlaşılmıyor: ilki alındı; öbürleri için madde vermeden bütün metni isteyin`
            : `${daha}, kanunun yürütme maddesinden sonra (eklenmiş başka düzenlemenin olabilir): kanunun kendi maddesi alındı`,
        ]),
    ...(oburYazim === null ? [] : [`kanunda ${maddeNoYaz(oburYazim)} de var: ayrı maddedir, o adla isteyin`]),
  ];
}

/**
 * Metinde bulunmayan önekli maddenin yokluğu düz maddeninki gibi kanıtlanabilir mi? Yalnız `mükerrer N`de ve N kanunun son maddesinden (`sonMadde`; bilinmiyorsa `null`) büyükse. Öbürleri kanunun sonuna her değişiklikte
 * eklenir.
 */
export const yokluguKanitlanabilir = ({ onek, sayi, harf }: MaddeNo, sonMadde: number | null): boolean => onek === "mükerrer" && harf === "" && sonMadde !== null && Number(sayi) > sonMadde;

/**
 * Tam metinde (`metin`) bulunmayan önekli maddenin notu. «Yok» denmez: ek ve geçici maddeler her değişiklikte eklenir, kaynak günler sonra işler; kaldırılan madde metinden çıkarılmış da olabilir (506'da geçici
 * m. 1 yoktur, son geçici madde 93'tür). Not, kanunun o önekli son maddesini, numarasız başlığını (`Geçici Madde –`: 3621, 4793; numarayla istenemez) ve metne işlenmiş son değişikliğin gününü söyler; okuyan
 * aradığı değişikliğin metne girip girmediğini görür. `kimin`: "kanunun" ya da "mevzuatın".
 */
export function onekliYokNotu(metin: string, istenen: MaddeNo, bugun: string, kimin = "kanunun"): string {
  const { basliklar, kanunSonu } = maddeDizini(metin);
  const kendi = basliklar.filter((b) => kanunSonu === null || b.ofset < kanunSonu);
  const son = kendi
    .flatMap((b) => b.araliklar.map((a) => a.son))
    .filter((no) => ayniOnek(no, istenen))
    .sort(maddeNoSirala)
    .at(-1);
  const numarasiz = kendi.filter((b) => b.araliklar.length === 0).map((b): MaddeNo => ({ ...istenen, onek: trKucuk(b.onek) })).find((no) => ayniOnek(no, istenen));
  const gun = kanunSonDegisikligi(metin, bugun);
  const gorulen = [
    ...(son === undefined ? [] : [`son ${son.onek} madde ${maddeNoYaz({ ...son, onek: "" })}`]),
    ...(numarasiz === undefined ? [] : [`numarası yazılmamış ${numarasiz.onek} madde var, aranan o olabilir`]),
  ];
  const bilinen = [
    `${kimin} metninde ${gorulen.length === 0 ? `kendi ${istenen.onek} maddesi görülmedi` : gorulen.join("; ")}`,
    ...(gun === null ? [] : [`metin ${gunYaz(gun)} değişikliğini içeriyor`]),
    ...(kanunSonu === null ? ["metnin sonu görülmedi (yürütme maddesi tanınmadı), eksik olabilir"] : []),
  ];
  return `${bilinen.join("; ")}: madde ${maddeNoYaz(istenen)} sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez`;
}
