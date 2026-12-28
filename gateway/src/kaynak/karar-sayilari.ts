// Kararlarda görünebilen sayılar (Tur 21): kapalı liste. Süzülmüş metinde çalışır, sayıyı `[…]` yapmaktan başka bir şey yapmaz. Saf modül.
//
// GÖRÜNEN: tarih ve yıl, kanun/KHK/yönetmelik numarası, madde/fıkra/bent, esas–karar numarası, tutar, oran, süre, paragraf numarası, mahkeme ve daire sırası. Tanınmayan sayı en çok iki hanelidir.
// GİZLENEN: üç ve daha çok haneli öbür her sayı; belgenin ya da kişinin numarası olduğu yazılı sayı (sicil, plaka, seri, tutanak …) kaç haneli olursa ve neye benzerse benzesin. Bu denetim hepsinden öncedir.

import { trKucuk } from "../turkce";
import { GIZLI } from "./kapali-sozluk";

const TARIH = String.raw`(?:0?[1-9]|[12][0-9]|3[01])([./-])(?:0?[1-9]|1[0-2])\1(?:19|20)[0-9]{2}(?![0-9])`;
const SAYI = new RegExp(String.raw`(?<![0-9])(?:(?<![0-9][./-])${TARIH}|[0-9]+(?:[.,/:][0-9]+)*)`, "gu");
const TARIHTIR = new RegExp(`^${TARIH}$`, "u");
const TARIH_BASI = new RegExp(`^${TARIH}`, "u");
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
/** Seçenekler ayrıktır: `[ ]?[-/.:]?[ ]?` yazılsa boşluk iki yere birden uyar ve maske dizisinde süre her tekrarda katlanır. `BIRLESIK` dizinin bütününü tek seferde alır, içinde gizlenecek sayı (`ISARET`) olup olmadığına sonra bakılır: kalıpta aransa sayısız uzun dizi her maskeden yeniden taranırdı. */
const BIRLESIK_ARA = "(?:[ ]{0,2}|[ ]?[-/.:][ ]?)";
const BIRLESIK = new RegExp(String.raw`(?:\[…\]|${ISARET})(?:${BIRLESIK_ARA}(?:\[…\]|${ISARET}))*`, "gu");
const MASKEYLE_BITER = new RegExp(String.raw`\[…\]${BIRLESIK_ARA}$`, "u");
const MASKEYLE_BASLAR = new RegExp(String.raw`^${BIRLESIK_ARA}\[…\]`, "u");
/** `MASKEYLE_…` kalıplarının alabileceği en uzun parça: ` - […]`. */
const MASKE_BOYU = 6;

/** `taninir`ın baktığı yer: sayının solunda ve sağında bu kadar karakter. */
const [SOL_BOY, SAG_BOY] = [60, 220];
const solu = (m: string, i: number): string => m.slice(Math.max(0, i - SOL_BOY), i);
const sagi = (m: string, i: number): string => m.slice(i, i + SAG_BOY);
/** Harf ya da kalıpların baktığı bir im (`%`, `$`, `/`, `₺`, `€`) var mı? Yoksa sözcük arayan kalıplar denenmez. Rakam, boşluk, ASCII noktalama ve maske dışındaki her karakter var sayılır. Düzenli ifadeyle aranınca bu bakış öbür bütün kalıplardan uzun sürüyordu. */
function sozlu(s: string): boolean {
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    if (c > 64 ? c !== 0x5b && c !== 0x5d && c !== 0x2026 : c === 0x24 || c === 0x25 || c === 0x2f) return true;
  }
  return false;
}

function taninir(solMetni: string, sayi: string, sagMetni: string, kanunlar: ReadonlySet<string>): boolean {
  const [solSozlu, sagSozlu] = [sozlu(solMetni), sozlu(sagMetni)];
  const once = solSozlu ? trKucuk(solMetni) : solMetni;
  const ard = sagSozlu ? trKucuk(sagMetni) : sagMetni;
  if ((solSozlu && KIMLIK_ONU.test(once)) || (sagSozlu && KIMLIK_ARDI.test(ard))) return false;
  if (((solSozlu && BELGE_ONU.test(once)) || (sagSozlu && BELGE_ARDI.test(ard))) && !(YIL_SIRA.test(sayi) && (DAVA_DOSYASI.test(ard) || DAVA_DOSYASI.test(once)))) return false;
  if (TARIHTIR.test(sayi) || YIL_SIRA.test(sayi) || TUTAR_YA_DA_SAAT.test(sayi)) return true;
  if ((sagSozlu && ARD.some(([bicim, r]) => bicim.test(sayi) && r.test(ard))) || (solSozlu && ON.some(([bicim, r]) => bicim.test(sayi) && r.test(once)))) return true;
  if (kanunlar.has(sayi) && KANUN_ARDI.test(ard)) return true;
  if (SIRA.test(sayi) && /(?:^|\n)(?:- )?$/.test(once) && /^\s?[.)-]/.test(ard)) return true;
  if (BITISIK_ONU.test(once) || BITISIK_ARDI.test(ard)) return false;
  return YIL.test(sayi) ? !/^\s*(?:no|numara)/.test(ard) && !/(?:no|numara\p{L}*)\s*[:.]?\s*$/u.test(once) : sayi.replace(/[^0-9]/g, "").length < 3;
}

function kanunNumaralari(metin: string): ReadonlySet<string> {
  const kanunlar = new Set(KANUNLAR);
  for (const x of metin.matchAll(/(?<![0-9./,:])[0-9]{3,4}(?= sayılı)/gu)) {
    const ard = trKucuk(metin.slice(x.index + x[0].length, x.index + 220));
    if (!BELGE_ARDI.test(ard) && ARD[1]![1].test(ard)) kanunlar.add(x[0]);
  }
  return kanunlar;
}

const plakaSuz = (metin: string, kanunlar: ReadonlySet<string>): string =>
  metin.replace(PLAKA, (x: string, _ayrac: string, i: number) => {
    const son = /[0-9]+$/.exec(x)![0];
    const sag = i + x.length;
    return taninir(solu(metin, sag - son.length), son, sagi(metin, sag), kanunlar) && !/plaka/.test(trKucuk(metin.slice(Math.max(0, i - 40), sag + 40))) ? x : ISARET;
  });
const birlestir = (m: string): string => m.replace(BIRLESIK, (dizi) => (dizi.includes(ISARET) ? GIZLI : dizi));

function birGecis(metin: string): string {
  const kanunlar = kanunNumaralari(metin);
  const m = plakaSuz(metin, kanunlar);
  return birlestir(m.replace(SAYI, (...a: unknown[]) => {
    const [sayi, i] = [a[0] as string, a[2] as number];
    return taninir(solu(m, i), sayi, sagi(m, i + sayi.length), kanunlar) ? sayi : ISARET;
  }));
}

/** Süpürüşün geçtiği yer. Parçalar geçiş sırasıyla durur; `uc` sıradaki sayıya bakan yanın karakterlerini verir, `at` onları siler. */
function gecilenYer(ileri: boolean) {
  const p: string[] = [];
  return {
    ekle: (x: string): void => void p.push(x),
    uc(n: number): string {
      let s = "";
      for (let k = p.length; k > 0 && s.length < n; ) s = ileri ? p[--k]!.slice(-n) + s : s + p[--k]!.slice(0, n);
      return ileri ? s.slice(-n) : s.slice(0, n);
    },
    at(n: number): void {
      while (n > 0) {
        const x = p.pop()!;
        if (x.length > n) p.push(ileri ? x.slice(0, -n) : x.slice(n));
        n -= Math.min(n, x.length);
      }
    },
    metin: (): string => (ileri ? p : p.reverse()).join(""),
  };
}

/** `birGecis`in süpüren biçimi: gizlenen sayının maskesi hemen birleşir ve sıradaki sayı onu görür. Zincir kaç sayılık olursa olsun tek süpürüşte biter. Geçiş yan yana iki sayıyı aynı anda gizleyebilir; süpürüş ikincisini açık bırakmasın diye sayı, geçilen yerin üç hâliyle de tanınmalıdır: süpürülmeden önceki, son gizlenen sayının henüz durduğu ve süpürülmüş hâli. */
function supur(metin: string, ileri: boolean): string {
  const kanunlar = kanunNumaralari(metin);
  const m = birlestir(plakaSuz(metin, kanunlar));
  const sayilar = [...m.matchAll(SAYI)];
  if (!ileri) sayilar.reverse();
  const gecilen = gecilenYer(ileri);
  let sinir = ileri ? 0 : m.length; // geçilen yerin `m`deki sınırı
  let bekleyen: { sinir: number; yer: string } | null = null; // son gizlenen sayının, gizlenmeden önceki hâliyle geçilen yer
  const ondeki = (n: number): string => (ileri ? m.slice(sinir, sinir + n) : m.slice(Math.max(0, sinir - n), sinir));
  for (const x of sayilar) {
    let sayi = x[0];
    if (ileri && x.index < sinir) continue; // önceki tarihin gününden sonrası
    gecilen.ekle(ileri ? m.slice(sinir, x.index) : m.slice(x.index + sayi.length, sinir));
    if (ileri && !/[0-9][./-]$/.test(gecilen.uc(2))) sayi = TARIH_BASI.exec(m.slice(x.index, x.index + 11))?.[0] ?? sayi; // solundaki sayı gizlenince tarih olarak okunur
    sinir = ileri ? x.index + sayi.length : x.index;
    const [sol, sag] = [solu(m, x.index), sagi(m, x.index + sayi.length)];
    const yerler = [ileri ? sol : sag, gecilen.uc(ileri ? SOL_BOY : SAG_BOY)];
    if (bekleyen !== null) yerler.push(ileri ? (bekleyen.yer + m.slice(bekleyen.sinir, x.index)).slice(-SOL_BOY) : (m.slice(x.index + sayi.length, bekleyen.sinir) + bekleyen.yer).slice(0, SAG_BOY));
    if (yerler.every((yer) => (ileri ? taninir(yer, sayi, sag, kanunlar) : taninir(sol, sayi, yer, kanunlar)))) {
      gecilen.ekle(sayi);
      bekleyen = null;
      continue;
    }
    bekleyen = { sinir, yer: ileri ? gecilen.uc(SOL_BOY) + sayi : sayi + gecilen.uc(SAG_BOY) };
    const [arkada, onde] = ileri ? [MASKEYLE_BITER, MASKEYLE_BASLAR] : [MASKEYLE_BASLAR, MASKEYLE_BITER];
    for (let y; (y = arkada.exec(gecilen.uc(MASKE_BOYU))) !== null; ) gecilen.at(y[0].length);
    for (let y; (y = onde.exec(ondeki(MASKE_BOYU))) !== null; ) sinir += ileri ? y[0].length : -y[0].length;
    gecilen.ekle(GIZLI);
  }
  gecilen.ekle(ileri ? m.slice(sinir) : m.slice(0, sinir));
  return gecilen.metin();
}

/** Geçişlerin toplam işi (karakter) ve uzun metinde en az geçiş sayısı: 10 bin karakterlik metin 20 geçiş alır. Ölçülen 3.484 karar en çok 4 geçişte durulur; 20.896 kararda sınırsız yinelemeyle fark yoktur (28 Aralık 2026). */
const GECIS_ISI = 200_000;
const EN_AZ_GECIS = 5;
const EN_COK_SUPURUS = 5;

/**
 * Süzülmüş metin → yalnız tanınan türden ya da en çok iki haneli sayılar. Birleşen maske komşu sayıyı da artık bırakabilir: değişmeyene kadar yinelenir, her geçişte sayı azalır.
 *
 * Geçiş zincirde bir sayı ilerler (`[…]-2024-2024-…`); N sayılık zincir N geçiş isterdi, süre boyun karesiyle büyürdü. İşi sınırlıdır: durulmayan metin iki yönde süpürülür ve yeniden geçişle denetlenir; açık kalan her sayı
 * geçişin kuralıyla tanınmıştır. İki uçtan gelen zincirlerin ortada buluştuğu yerde süpürüş geçişten az ya da çok gizleyebilir. Beş süpürüşte de durulmazsa kalan bütün sayılar gizlenir.
 */
export function sayilariSuz(metin: string): string {
  let m = metin;
  const gecisSayisi = Math.max(EN_AZ_GECIS, Math.floor(GECIS_ISI / Math.max(1, metin.length)));
  for (let k = 0; k < gecisSayisi + EN_COK_SUPURUS; k++) {
    if (k >= gecisSayisi) m = supur(supur(m, true), false);
    const yeni = birGecis(m);
    if (yeni === m) return m;
    m = yeni;
  }
  return birlestir(m.replace(SAYI, ISARET));
}
