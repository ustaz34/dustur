// Kararlarda görünebilen sayılar (Tur 21): kapalı liste. Süzülmüş metinde çalışır, sayıyı `[…]` yapmaktan başka bir şey yapmaz. Saf modül.
//
// GÖRÜNEN: tarih ve yıl, kanun/KHK/yönetmelik numarası, madde/fıkra/bent, esas–karar numarası, tutar, oran, süre, paragraf numarası, mahkeme ve daire sırası. Tanınmayan sayı en çok iki hanelidir.
// GİZLENEN: üç ve daha çok haneli öbür her sayı; belgenin ya da kişinin numarası olduğu yazılı sayı (sicil, plaka, seri, tutanak …) kaç haneli olursa ve neye benzerse benzesin. Bu denetim hepsinden öncedir.

import { trKucuk } from "../turkce";
import { GIZLI } from "./kapali-sozluk";

const TARIH = String.raw`(?:0?[1-9]|[12][0-9]|3[01])([./-])(?:0?[1-9]|1[0-2])\1(?:19|20)[0-9]{2}(?![0-9])`;
const SAYI = new RegExp(String.raw`(?<![0-9])(?:(?<![0-9][./-])${TARIH}|[0-9]+(?:[.,/:][0-9]+)*)`, "gu");
const TARIHTIR = new RegExp(`^${TARIH}$`, "u");
const YIL = /^(?:19|20)[0-9]{2}$/;
/** `2026/115`, `2026/115,116`. */
const YIL_SIRA = /^(?:19|20)[0-9]{2}\/[0-9]{1,6}(?:,[0-9]{1,6})*$/;
/** Yazımından tutar ya da saat olduğu belli: `15.000`, `1.250,50`, `350,75`, `14:30`. */
const TUTAR_YA_DA_SAAT = /^(?:[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{1,2})?|[0-9]+,[0-9]{2}|[0-2]?[0-9]:[0-5][0-9](?::[0-5][0-9])?)$/;
/** Madde numarası: `136/1`, `34,134`. */
const MADDE = /^[0-9]{1,4}(?:[/.,][0-9]{1,4})*$/;
const KANUN = /^(?:[0-9]{1,2}\.)?[0-9]{1,5}(?:[/,][0-9]{1,4})*$/;
const SIRA = /^[0-9]{1,3}$/;
const HER = /^/;

/** Numarası kişiyi ya da belgeyi gösteren sözler: tek liste. Yalnız iki mevzuat adı muaftır (`Tebligat Kanunu`, `Pasaport Kanunu`); `tebligat Kanunun …` ya da çekimli söz (`işlemin Kanunun …`) değil. */
const BELGE = String.raw`(?<!\p{L})(?!(?:tebligat|pasaport)\s(?:kanunu|yönetmeliği|tüzüğü)(?!n(?!\p{L})))(?:sicil|plaka|seri(?!\p{L})|tutana[kğ]|işlem(?!ler)|büro|üye|tebligat|barkod|ruhsat|makbuz|fatura|poliçe|pasaport|yazı(?!l)|dosya)`;
/** `tebliğ` yalnız mevzuattır: «tebliğ edilen», «tebliğ tarihi» değil. */
const MEVZUAT = String.raw`(?:kanun|khk|kararname|yasa|yönetmeli|tüzü|genelge|resm[iî] gazete|tebliğ(?!\p{L}*\s+(?:edil|et|olun|tarih|üzerin|itibar)))`;
const SAYILI = String.raw`(?:sayılı|numaralı|no['’]?lu|s\.|sy\.)`;

/** Maddenin eki: `’inci`, `-b`, `/a`, `(c)`. */
const EK = String.raw`(?:['’ ]?[ıiuü]?nc[ıiuü](?!\p{L})|[-/]\p{L}(?!\p{L})| ?\([0-9\p{L}]\))*`;
/** Sayının ardından açık ayraçla gelen eşleri: `34, 134 ve 136/1`. Cümle ve satır sonunu geçmez. */
const ZINCIR = String.raw`^${EK}(?:(?:, ?| (?:ve|veya|ila|ile) | ?[-–] ?)[0-9]{1,4}(?:[/.][0-9]{1,4}){0,2}(?![0-9])${EK})*`;
const ARD: readonly (readonly [RegExp, RegExp])[] = (
  [
    [MADDE, String.raw`${ZINCIR}\.?\s?(?:madde|md(?!\p{L})|fıkra|bent|bend)`],
    [KANUN, String.raw`${ZINCIR}\s?${SAYILI}(?:(?!sayılı|${BELGE}|[0-9])[^.;]){0,140}?${MEVZUAT}`],
    [KANUN, String.raw`^\s?${SAYILI}\s(?:\p{L}+\s){0,2}karar`],
    [HER, String.raw`^(?: ?(?:ila|ile|-) ?[0-9.,]+)?[.,]?-?\s?(?:(?:tl|ytl|₺|€|\$|usd|euro|avro|dolar|mark|kuruş|kr|bin|milyon|milyar)(?!\p{L})|türk liras|lira)`],
    [HER, String.raw`^\s?(?:%|promil)`],
    [MADDE, String.raw`^\s?(?:iş )?(?:gün|ay|yıl|hafta|saat|dakika)(?!\p{L}{6})`],
    [KANUN, String.raw`^ ?(?:(?:e|k|esas)(?!\p{L})|karar (?:sayılı|no))`],
    [SIRA, String.raw`^\.\s?(?:\p{L}+\s){0,3}(?:mahkeme|daire)`],
  ] as const
).map(([bicim, r]) => [bicim, new RegExp(r, "u")]);
const ON: readonly (readonly [RegExp, RegExp])[] = [
  [MADDE, /(?<!\p{L})(?:madde(?:ler\p{L}*)?|md|m)[.:]? ?(?:[0-9]{1,4}(?:\/[0-9]{1,3})?(?:, ?| ve ))*$/u],
  [KANUN, /(?<!\p{L})(?:(?:e|k)\s?[.:]|(?:esas|karar)\s?:|(?:e|k|esas|karar)[\s.:]{0,2}(?:no|sayı|numara)\p{L}*\s?[.:]?)\s?$/u],
  [HER, /(?:%|₺|€|\$|(?<!\p{L})(?:yüzde|saat))\s?$/u],
  [KANUN, /resm[iî] gazete[^.;0-9\n]{0,30}$/u],
  [MADDE, /(?<!\p{L})(?:kanun|yasa|anayasa|hmk|humk|cmk|tck|tbk|tmk|ttk|iyuk|[iı]ik)\p{L}*(?:['’]\p{L}+)?\s?$/u],
  [KANUN, /(?:19|20)[0-9]{2}\/[0-9]{1,6}(?:(?:, ?| ve )[0-9]{1,6})*(?:, ?| ve )$/u],
  [/^[0-9]{2,4}\/[0-9]{1,6}$/, /mahkemesi(?:nin)?\s?$/u],
];
/** Sık anılan kanunlar: adı kısaltılmış ya da gizlenmişse de (`2918 sayılı […]`) numarası görünür. Metnin başka yerinde kanun numarası olarak tanınan sayı da böyledir. */
const KANUNLAR = "213 353 375 399 442 506 657 775 818 1086 1136 1412 1479 1602 2004 2247 2547 2575 2576 2577 2709 2886 2918 2942 3194 3402 3533 4077 4721 4734 4735 4857 5216 5235 5237 5271 5326 5393 5434 5510 5521 6098 6100 6102 6183 6216 6502 7036 7201".split(" ");
const KANUN_ARDI = new RegExp(String.raw`${ZINCIR}\s?sayılı(?!\p{L})`, "u");

const ARA = String.raw`(?:[^\p{L}0-9]|(?<!\p{L})(?:no|nolu|lu|numara|numaralı|numarası|sıra|baro|kayıt)(?!\p{L}))`;
/** Yanındaki sayının numara olduğu yazılmasa da numarası sayılan sözler. */
const KIMLIK = String.raw`(?:(?<!\p{L})(?:sicil|plaka|seri(?!\p{L})))`;
const KIMLIK_ONU = new RegExp(String.raw`${KIMLIK}\p{L}*${ARA}{0,12}(?:[0-9]+${ARA}{1,8})?$`, "u");
const KIMLIK_ARDI = new RegExp(String.raw`^${ARA}{0,12}(?:[0-9]+${ARA}{0,8})?${KIMLIK}(?!\p{L}*\s(?:tarih|gün))`, "u");
/** `tutanak no: 15`, `tebligat numarası 9`. */
const BELGE_ONU = new RegExp(String.raw`${BELGE}\p{L}*[^\p{L}0-9]{0,4}(?:(?:sıra|seri|kayıt)[^\p{L}0-9]{1,3})?(?:(?:no|numara)\p{L}*[^\p{L}0-9]{0,4}|:\s?)$`, "u");
/** `54321 sayılı ceza tutanağı`: araya mevzuat ya da karar sözü girmez. */
const BELGE_ARDI = new RegExp(String.raw`^\s?${SAYILI}\s(?:(?:(?!${MEVZUAT}|karar|${BELGE})\p{L}+|\[…\])\s){0,3}${BELGE}`, "u");
/** Dava dosyasının numarası ve `E.`, `K.` ile yazılan yıl/sıra esas–karar numarasıdır. */
const DAVA_DOSYASI = /^\s?(?:sayılı|numaralı|no['’]?lu)\s(?:\p{L}+\s){0,3}dosya|dosya\p{L}*[^\p{L}0-9]{0,4}(?:(?:no|numara)\p{L}*[^\p{L}0-9]{0,4}|:\s?)$|(?<!\p{L})(?:e|k|esas|karar)\s?[.:]?\s?(?:no\s?[.:]?\s?)?$/u;
/** Maskeye bitişik sayı bir numaranın kalanıdır; satır başındaki `2-[…]` sıra numarasıdır. */
const BITISIK_ONU = /…\][-/]?$/u;
const BITISIK_ARDI = /^[-/]?\[…/u;
/** Plakanın il kodu ile son rakamları: `34 […] 123`. */
const PLAKA = /(?<![0-9./])(?:0[1-9]|[1-7][0-9]|8[01])([ -]?)\[…\]\1[0-9]{2,5}(?![0-9]|[./][0-9])/gu;

const ISARET = "\uE010";
/** Seçenekler ayrıktır: `[ ]?[-/.:]?[ ]?` yazılsa boşluk iki yere birden uyar ve maske dizisinde süre her tekrarda katlanır. */
const BIRLESIK_ARA = "(?:[ ]{0,2}|[ ]?[-/.:][ ]?)";
const BIRLESIK = new RegExp(String.raw`(?:\[…\]${BIRLESIK_ARA})*${ISARET}(?:${BIRLESIK_ARA}(?:\[…\]|${ISARET}))*`, "gu");

function taninir(m: string, i: number, sayi: string, kanunlar: ReadonlySet<string>): boolean {
  const once = trKucuk(m.slice(Math.max(0, i - 60), i));
  const ard = trKucuk(m.slice(i + sayi.length, i + sayi.length + 220));
  if (KIMLIK_ONU.test(once) || KIMLIK_ARDI.test(ard)) return false;
  if ((BELGE_ONU.test(once) || BELGE_ARDI.test(ard)) && !(YIL_SIRA.test(sayi) && (DAVA_DOSYASI.test(ard) || DAVA_DOSYASI.test(once)))) return false;
  if (TARIHTIR.test(sayi) || YIL_SIRA.test(sayi) || TUTAR_YA_DA_SAAT.test(sayi)) return true;
  if (ARD.some(([bicim, r]) => bicim.test(sayi) && r.test(ard)) || ON.some(([bicim, r]) => bicim.test(sayi) && r.test(once))) return true;
  if (kanunlar.has(sayi) && KANUN_ARDI.test(ard)) return true;
  if (SIRA.test(sayi) && /(?:^|\n)(?:- )?$/.test(m.slice(Math.max(0, i - 4), i)) && /^\s?[.)-]/.test(ard)) return true;
  if (BITISIK_ONU.test(once) || BITISIK_ARDI.test(ard)) return false;
  return YIL.test(sayi) ? !/^\s*(?:no|numara)/.test(ard) && !/(?:no|numara\p{L}*)\s*[:.]?\s*$/u.test(once) : sayi.replace(/[^0-9]/g, "").length < 3;
}

function birGecis(metin: string): string {
  const kanunlar = new Set(KANUNLAR);
  for (const x of metin.matchAll(/(?<![0-9./,:])[0-9]{3,4}(?= sayılı)/gu)) {
    const ard = trKucuk(metin.slice(x.index + x[0].length, x.index + 220));
    if (!BELGE_ARDI.test(ard) && ARD[1]![1].test(ard)) kanunlar.add(x[0]);
  }
  const m = metin.replace(PLAKA, (x: string, _ayrac: string, i: number) => {
    const son = /[0-9]+$/.exec(x)![0];
    return taninir(metin, i + x.length - son.length, son, kanunlar) && !/plaka/.test(trKucuk(metin.slice(Math.max(0, i - 40), i + x.length + 40))) ? x : ISARET;
  });
  return m.replace(SAYI, (...a: unknown[]) => (taninir(m, a[2] as number, a[0] as string, kanunlar) ? (a[0] as string) : ISARET)).replace(BIRLESIK, GIZLI);
}

/** Süzülmüş metin → yalnız tanınan türden ya da en çok iki haneli sayılar. Birleşen maske komşu sayıyı da artık bırakabilir: değişmeyene kadar yinelenir, her geçişte sayı azalır. */
export function sayilariSuz(metin: string): string {
  const yeni = birGecis(metin);
  return yeni === metin ? metin : sayilariSuz(yeni);
}
