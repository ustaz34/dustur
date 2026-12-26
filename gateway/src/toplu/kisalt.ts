// `toplu_sorgu` yanıtını sığdırma: iş satırları verilen boyu aşarsa en az değerli bilgiden başlayarak kısalır. Hangi işin kısaldığı ve hangisinin düştüğü döner; döküm ikisini de yazar.
//
// Uyarı adları, atıf hükümleri, kalan künyelerin resmî bağlantıları ve bültenlerde aranan konunun nereye bakıldığını söyleyen notu hiçbir adımda kısalmaz. Belge metinleri burada değildir: metin sonradan kesilseydi `devam_imleci` yanlış yeri gösterirdi.

import { kirp } from "../metin-kesimi";
import { isTuru, type IsSatiri, type IsTuru } from "./is";

/** Bir aramada gösterilen künyenin en çoğu. */
export const GOSTERILEN_AZAMI = 5;

const ALINTI_KISA = 150;
/** Kısalan yanıtta bir bültenin eşleşen karar başlıklarından yazılanların en çoğu. */
const BASLIK_KISA = 3;
export const NOT_KISA = 120;

/** `baslik`: bültenin eşleşen karar başlığı. `not`: bir notun en uzun hâli; `0` notları düşürür (kapsam notu kalır). `tekAtifNotu`: atıfın ilk notu kalır, öbürlerinin sayısı yazılır. */
type Duzey = { yinelenenAlinti: boolean; alinti: number; baslik: number; kunye: number; not: Readonly<Record<IsTuru, number>>; tekAtifNotu: boolean };

const TAM: Duzey = { yinelenenAlinti: true, alinti: Infinity, baslik: Infinity, kunye: Infinity, not: { atif: Infinity, arama: Infinity, belge: Infinity }, tekAtifNotu: false };

const YINELENENSIZ: Duzey = { ...TAM, yinelenenAlinti: false };
const KISA_ALINTI: Duzey = { ...YINELENENSIZ, alinti: ALINTI_KISA };
const AZ_BASLIK: Duzey = { ...KISA_ALINTI, baslik: BASLIK_KISA };
const ARAMA_NOTSUZ: Duzey = { ...AZ_BASLIK, not: { ...TAM.not, arama: 0 } };
const UC_KUNYE: Duzey = { ...ARAMA_NOTSUZ, kunye: 3 };
const TEK_KUNYE: Duzey = { ...UC_KUNYE, kunye: 1 };
const KISA_ATIF_NOTU: Duzey = { ...TEK_KUNYE, not: { ...ARAMA_NOTSUZ.not, atif: NOT_KISA } };
const KISA_BELGE_NOTU: Duzey = { ...KISA_ATIF_NOTU, not: { ...KISA_ATIF_NOTU.not, belge: NOT_KISA } };
const TEK_ATIF_NOTU: Duzey = { ...KISA_BELGE_NOTU, tekAtifNotu: true };

/** En çok `azami` karakter ("…" dâhil). */
export const kes = (s: string, azami: number): string => (s.length <= azami ? s : kirp(s, azami - 1));

/** Atıfın ilk notu ve öbürlerinin sayısı. Söz, yerine geçtiği notlardan uzunsa notlar durur. */
function tekNot(notlar: readonly string[]): readonly string[] {
  const [ilk, ...kalan] = notlar;
  const soz = `${kalan.length} not daha; bu atfı tek başına sorun`;
  return ilk === undefined || kalan.join("").length <= soz.length ? notlar : [ilk, soz];
}

type KapsamNotlari = ReadonlyMap<string, string>;

const baslikSayisi = (kayitlar: IsSatiri["kayitlar"]): number => kayitlar.reduce((t, k) => t + (k.tip === "kurum_belgesi" ? (k.eslesen_bolumler ?? []).length : 0), 0);

/** Bir düzeyi bütün satırlara uygular. Künye sayısı alıntılardan önce iner: yinelenen alıntı, yanıtta kalan ilk yerinde durur. */
function uygula(isler: readonly IsSatiri[], d: Duzey, kapsamNotlari: KapsamNotlari): IsSatiri[] {
  const gorulen = new Set<string>();
  const kunyeler = <K extends IsSatiri["kayitlar"][number]>(liste: readonly K[]): K[] =>
    liste.slice(0, d.kunye).map((k) => {
      if (k.tip === "kurum_belgesi" && k.eslesen_bolumler != null) return { ...k, eslesen_bolumler: k.eslesen_bolumler.slice(0, d.baslik) };
      if (k.tip !== "mevzuat" || k.eslesen_maddeler === null || k.eslesen_maddeler === undefined) return k;
      return {
        ...k,
        eslesen_maddeler: k.eslesen_maddeler.map((m) => {
          const anahtar = JSON.stringify([k.kimlik, m.madde_no]);
          const yinelenen = gorulen.has(anahtar);
          gorulen.add(anahtar);
          return { ...m, alinti: yinelenen && !d.yinelenenAlinti ? "" : kes(m.alinti, d.alinti) };
        }),
      };
    });
  return isler.map((i) => {
    const tur = isTuru(i.arac);
    const notlar = d.not[tur] === 0 ? i.notlar.filter((n) => n === kapsamNotlari.get(i.ad)) : i.notlar.map((n) => kes(n, d.not[tur]));
    const kayitlar = kunyeler(i.kayitlar);
    const adaylar = i.adaylar === null ? null : { ...i.adaylar, kayitlar: kunyeler(i.adaylar.kayitlar) };
    // Düşen künyenin sayısı satırda yazar: `toplam` bilinmiyorsa kaç kaydın gösterilmediği başka yerden çıkmaz.
    const dusenKunye = i.kayitlar.length - kayitlar.length;
    const dusenAday = (i.adaylar?.kayitlar.length ?? 0) - (adaylar?.kayitlar.length ?? 0);
    const dusenBaslik = baslikSayisi(i.kayitlar.slice(0, kayitlar.length)) - baslikSayisi(kayitlar);
    return {
      ...i,
      notlar: [
        ...(d.tekAtifNotu && tur === "atif" ? tekNot(notlar) : notlar),
        ...(dusenKunye > 0 ? [`yer yetmedi: ${dusenKunye} künye düştü; bu aramayı tek başına sorun`] : []),
        ...(dusenBaslik > 0 ? [`yer yetmedi: ${dusenBaslik} karar başlığı düştü; bu aramayı tek başına sorun`] : []),
        ...(dusenAday > 0 ? [`yer yetmedi: ${dusenAday} aday düştü`] : []),
      ],
      kayitlar,
      gosterilen: dusenKunye > 0 ? kayitlar.length : i.gosterilen,
      adaylar,
    };
  });
}

/** Kısaltmanın adımları, en az kayıptan en çoğa. Her adım öncekilerin hepsini içerir; sonuncusunda satır kalmaz. */
function* adimlar(isler: readonly IsSatiri[], kapsamNotlari: KapsamNotlari): Generator<IsSatiri[]> {
  for (const d of [TAM, YINELENENSIZ, KISA_ALINTI, AZ_BASLIK, ARAMA_NOTSUZ, UC_KUNYE, TEK_KUNYE, KISA_ATIF_NOTU]) yield uygula(isler, d, kapsamNotlari);
  let kalan = isler;
  // Atıfın hükmü aracın asıl sözüdür: aramalar bitip notlar azalmadan düşmez. Atıftan da sonra, en son belge satırı düşer: metni yanıtın `belgeler` dizisindedir, satırı düşerse metin sahipsiz kalır.
  for (const tur of ["arama", "atif", "belge"] as const) {
    const d = tur === "arama" ? KISA_ATIF_NOTU : TEK_ATIF_NOTU;
    if (tur === "atif") for (const n of [KISA_BELGE_NOTU, TEK_ATIF_NOTU]) yield uygula(kalan, n, kapsamNotlari);
    for (let son = sondaki(kalan, tur); son !== undefined; son = sondaki(kalan, tur)) {
      const { ad } = son;
      // Aslı düşen `ayni` satırı da düşer: kalsaydı kayıtsız, tam koşmuş bir iş gibi okunurdu.
      kalan = kalan.filter((i) => i.ad !== ad && i.ayni !== ad);
      yield uygula(kalan, d, kapsamNotlari);
    }
  }
}

const sondaki = (isler: readonly IsSatiri[], tur: IsTuru): IsSatiri | undefined => isler.findLast((i) => isTuru(i.arac) === tur);

/**
 * İş satırlarını `JSON.stringify` boyu `azami`yi (en az 2) aşmayacak hâle getirir. Adımlar sırayla, yalnız öncekiler yetmeyince: yinelenen kaydın alıntısı düşer; alıntılar 150 karaktere iner; bültenin
 * eşleşen karar başlıkları 3'e iner ve kaçının düştüğü yazılır; arama notları düşer; künye (aday listesinde de) 3'e, 1'e iner ve kaçının düştüğü satıra not yazılır; atıf notları 120 karaktere iner; sondakinden başlayarak aramalar düşer. Bütün aramalar düştüğü hâlde yer
 * yoksa belge notları 120 karaktere iner, atıfın yalnız ilk notu kalır, sondaki atıflar düşer, en son belge satırları.
 *
 * `kapsamNotlari`: işin adı → bültenlerde aranan konunun nereye bakıldığını söyleyen notu (`KonuKapsami.not`). Öbür notlar düşerken kalır, ancak satırıyla birlikte düşer: notsuz kayıt «kurumun bütün sonucu» okunurdu.
 *
 * `isler` her çağrıda ÖZGÜN satırlardır: kısalmış satır yeniden verilirse düşen künye sayısı eksik yazar (5 künye önce 3'e, sonra 1'e inerse «2 düştü» derdi).
 *
 * `dusen`: satırı kalmayan işlerin adları, girdi sırasıyla. Çağıran onları `yer_yok` nedeniyle yapılamamış sayar ve girdideki ögeyi bu adla bulup `kalanlar`a aynen yazar (atıfın yazıldığı hâl ve
 * `konu` satırda yoktur). `kirpilan`: satırı kalıp kısalan işler. Girdi değişmez.
 */
export function kisalt(isler: readonly IsSatiri[], azami: number, kapsamNotlari: KapsamNotlari = new Map()): { isler: IsSatiri[]; kirpilan: string[]; dusen: string[] } {
  let sonuc: IsSatiri[] = [];
  for (sonuc of adimlar(isler, kapsamNotlari)) if (JSON.stringify(sonuc).length <= azami) break;
  const once = new Map(isler.map((i) => [i.ad, JSON.stringify(i)]));
  const kalanAdlar = new Set(sonuc.map((i) => i.ad));
  return {
    isler: sonuc,
    kirpilan: sonuc.filter((i) => JSON.stringify(i) !== once.get(i.ad)).map((i) => i.ad),
    dusen: isler.filter((i) => !kalanAdlar.has(i.ad)).map((i) => i.ad),
  };
}
