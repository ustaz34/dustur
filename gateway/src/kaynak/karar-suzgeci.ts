// Kararların kapalı sözlükleri (Tur 21, 22): süzgecin kuralları `kapali-sozluk.ts`te, bölmeyi kurumun kendi modülü yapar. Saf modül: ağ, saat, günlük yok.
//
// Sözlükler birbirine ektir (üreten `scripts/karar-sozluk.mjs`): Reklam'ınkine `karar-sozluk.json` (Uyuşmazlık Mahkemesi ve TBB Disiplin Kurulu), ikisine `tihek-sozluk.json`. Belirsiz üstündür: bir metinde ad olmayan
// sözcük öbüründe bir soyadı olabilir. Tırnak içi gizlenmez, sözcük sözcük süzülür: kararda tırnak kanun maddesini taşır, reklam sözünü değil.

import { gomuluJson } from "../gomulu-json";
import { trKucuk } from "../turkce";
import { AYLAR, GIZLI, suzgecKur, type HamSozluk } from "./kapali-sozluk";
import { sayilariSuz } from "./karar-sayilari";
import kararSozlugu from "./karar-sozluk.json?raw";
import reklamSozlugu from "./reklam-sozluk.json?raw";
import tihekSozlugu from "./tihek-sozluk.json?raw";

/** Türkçe harfli uzun dizgeler ham şablondur: paketleyici düz dizgede `ı`yı altı bayta, burada iki bayta yazar. */
const R = String.raw;

/** Yanındaki belirsiz sözcüğü ad yapan sözler. */
const KISI_SOZLERI = R`davacı davalı davacılar davalılar sanık müşteki mağdur katılan başvuran vekil hakim üye başkan raportör savcı katip muris müteveffa maktul mirasçı sürücü işçi memur polis astsubay subay komiser muhtar şikayetli şikayetçi tanık bilirkişi müvekkil ailesi`.split(" ");
/** TİHEK kararlarında bunlara eklenenler. */
const TIHEK_KISI_SOZLERI = R`başvurucu muhatap mahpus hükümlü tutuklu hükümözlü sığınmacı mülteci yabancı arkadaşı komşusu yakını velisi çocuğu torunu işvereni sorumlusu amiri şefi bakıcısı vasisi`.split(" ");

/** Cümle başında tek başına duran «Hakkı» bir addır, «Görevli» de olabilir. */
const HAKKI = /(^|[.!?:;”")]\s+|["“(])(?:H(?:akkı|AKKI)|G(?:örevli|ÖREVLİ))(?!\p{L})/gu;

// Aşağıdaki her `(?!…)` bir AÇMA kuralıdır: istisna bütün sözdür (`SON`) ve en dar biçimiyle yazılır. Kök tek başına yazılırsa uzantısı da açar: `ay` → `ayrıca`, `hak` → `hakan`.
const SON = R`(?!\p{L})`;
const KESME = "[’'‘´]";
const TAM_GUN = R`[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{4}(?![0-9])`;
/** Numaranın bütünü: `57`, `C-57`, `C57`, `57/C`, `A/4-12`, `12.345.678`, `12 345 678`. Harfin ardındaki boşluk tek yoldan okunur: iki yoldan okununca (` ?[-/]? ?`) süre listenin her ögesinde (`b 5, b 5, …`) ikiye katlanır. */
const NUMARA = R`(?<![\p{L}0-9]|[0-9][./-])(?:\p{L}(?: ?[-/] ?| {1,2})?)?[0-9]+(?:[./-][0-9]+| [0-9]{3}(?![0-9]))*(?:[-/]?\p{L}${SON})?(?![\p{L}0-9]|[./-][0-9])`;
const NOLU = "(?:numaralı|nolu|no.?lu)";
const YER = R`(?:koğuş|oda|hücre|blok)`;
const GUN = R`(?<![0-9])(?:[0-9]{1,2} ?[./-] ?[0-9]{1,2} ?[./-] ?(?:[0-9]{4}|[0-9]{2})|(?:[0-9]{1,2} )?(?:(?:${AYLAR}) )?[0-9]{4}|[0-9]{1,2} (?:${AYLAR})${SON})(?![0-9])`;
const RAPOR = R`(?:rapor|protokol|infaz dosya|ilamat|reçete|müddetname)`;
const SURE = R`(?:gün(?:lük|dür)?|ay(?:lık|dır)?|yıl(?:lık|dır|ı|ında|ının)?|saat(?:lik|tir)?|hafta(?:lık|dır)?|kişi(?:lik|nin|yle|ye)?|mahpus(?:un|la|a)?)${SON}`;
/** Süre ve madde sözünün çekimi: `günlük`, `yılında`, `bendinin`; `ayrıca`, `aynı`, `günay` değil. */
const CEKIM = R`(?:l[ıiuü][kğ]|d[ıiuü]r|l[ae]r)?(?:[sy]?[ıiuü]n?|n[ıiuü]n|s?[ıiuü]n(?:d[ae]n?|[ıiuü]n?|[ae])|y?[ae]|[dt][ae]n?)?`;
const MEVZUAT = R`(?<!\p{L})(?:kanun(?:un?|unun|una|undan?|da|la|lar|ların)?|khk|yasa(?:sı|nın|sının)?|kararname(?:si|nin|sinin)?|yönetmeli[kğ](?:in?|inin|inde|ine)?|tüzü[kğ](?:ün?|ünün)?|genelge(?:si|nin|sinin)?|sözleşme(?:si|nin|sinin)?|tebliğ(?:in?|inin)?|resm[iî] gazete(?:de|nin)?|karar(?:ın?|ının|ında|ına|ıyla|lar|ları)?)${SON}`;
const SOYUT = R`(?:zarar(?:ın?|lar|ların)?|mağduriyet(?:in?|ler|lerin)?|sorumlulu(?:k|ğun?)|yükümlülü(?:k|ğün?)|sonuç(?:lar|ların)?|hak(?:lar|ların)?|alaca(?:k|ğın?)|borç(?:lar|ların)?|uyuşmazlı(?:k|ğın?))`;
const liste = (x: string): string => `${x}(?:(?:, ?| ve | veya | ile )${x}){0,12}`;
/** `hasta no: 57`, `rapor kayıt numarası 57 ve 58`. */
const numarasi = (neyin: string): string => R`(?<=${neyin}\p{L}{0,12} (?:\p{L}{1,12} )?(?:no|numara|sayı)\p{L}{0,12} ?[:.(“"-]{0,2} ?(?:(?:ise|olarak) )?)${liste(NUMARA)}`;
/** TİHEK kararında kişiyi gösteren, `karar-sayilari.ts`in tanıdığı türden yazılmış sayılar; küçük harfli metinde. Süzgeçten önce sözlükte olmayan bir söze çevrilirler ki yerlerine `[…]` yazılsın. */
const KISISEL = new RegExp([
  // `C-57` nerede yazarsa yazsın koğuş kodu sayılır; bent (`a-1 bendi`, `5/1-a-1`) ve Avrupa Birliği davası (`C-131/12 sayılı karar`) değildir
  R`(?<![\p{L}0-9]|[0-9][/)-])(?![ctf]-[0-9]{1,3}/[0-9]{2} (?:sayılı|${NOLU}) karar(?:ın?|ında|ına)?${SON})\p{L} ?[-/] ?[0-9]+(?:[/-](?:[0-9]+|\p{L}${SON}))*(?![0-9]| (?:alt )?ben[dt](?:in?|inin|inde|ine)?${SON})`,
  R`(?!${TAM_GUN})${liste(NUMARA)}(?=\.? ?(?:(?:${NOLU}|sayılı) (?:[\p{L}’'(),]{1,20} ){0,3})?${YER})`,
  R`(?<=(?<!\p{L})${YER}\p{L}{0,12}[ :./(“"-]{1,3})(?!${TAM_GUN})${liste(NUMARA)}(?! ${SURE})`,
  numarasi(`(?:sicil|hasta|infaz|${YER}|${RAPOR})`),
  R`(?<=(?<!\p{L})(?:no|numara\p{L}{0,8}) ?[:.(]{0,2} ?)[0-9]{1,3}(?:[. ][0-9]{3})+(?![0-9])`,
  R`(?![0-9]{1,2} ?${NOLU} (?:ek )?protokol)${NUMARA}(?= ?(?:karar |ilam )?(?:sayılı|${NOLU}) (?:(?!${MEVZUAT})[\p{L}’'(),]{1,30} ){0,6}${RAPOR})`,
  // `57578 sayılı evrakın yasal …`: ardında mevzuat ya da karar sözü yoksa belge numarasıdır
  R`(?<![0-9./])(?:[0-9]{3,}|[0-9]{1,3}(?:\.[0-9]{3})+)(?= ?(?:sayılı|${NOLU})(?!(?:(?!evrak|belge|dilekçe|temsilci)[^.;]){0,140}?${MEVZUAT}))`,
  R`(?<![0-9./])[0-9]{3,}(?= ?(?:gün|ay|yıl|hafta|saat|dakika|ben[dt]|fıkra|madde)(?!${CEKIM}${SON})\p{L})`,
  R`(?<=(?<!\p{L})(?:yasa[klm]|kanun[ie])\p{L}{0,8} )[0-9]{3,4}(?![0-9./]| ${SURE})`,
  R`(?<![0-9])[0-9]+(?=\.? ?(?:sokak|sokağ|cadde))`,
  // `1984 ve 1990 doğumlu`, `12.05.1984’te doğmuştur`, `12.05.1984 (Hayalkent) doğumlu`
  R`${liste(GUN)}(?=(?:${KESME}\p{L}{1,8})?[ ,/(–-]{1,3}(?:(?:[\p{L}’'()]{1,30}|\p{L}{1,4}\.|[0-9]{1,2}\.?)[ ,/–-]{1,3}){0,9}?(?:doğumlu|doğan(?! ${SOYUT}${SON})|doğmuş|doğdu|doğum belge|dünyaya gel|d\. ?[’']?lu))`,
  R`(?<=(?<!\p{L})(?:doğum\p{L}{0,6} (?:(?:tarih|yıl|gün|yer)[^0-9.;]{0,40}|t\. ?:? ?)?|d\. ?t(?:arih\p{L}{0,8}|\.) ?:? ?))${GUN}`,
  R`(?<=(?<!\p{L})d\. ?)[0-9]{4}(?! ${SURE})`,
].join("|"), "gu");

const SAGLIK = R`(?:epikriz|tetkik|tahlil|muayene|sevk|ameliyat|(?:sağlık|hasta|tedavi) (?:kurulu )?(?:rapor|kay[ıi]?[td]|dosya|kart))`;
/** Baştaki koşul `NUMARA`nınkinin içindedir; önce sorulur ki uzun sayının her rakamından ileri bakılmasın. */
const DOSYA_NO = `(?<![0-9])(?!${TAM_GUN})(?=[0-9]+/|[0-9]{3})${NUMARA}`;
/** Bunların sayısı sözcükler ve sayılar süzüldükten SONRA kapatılır (`ekSayilariGizle`): yeni maske komşu sözün ve sayının görünürlüğünü değiştirmez. */
const KISISEL_EK = new RegExp([
  // `2024/57 sayılı epikriz`, `2025/57 tarih ve sayılı rapor`, `2024/57 hasta dosyası`, `epikriz (2024/57)`, `mahpus numarası 57`, `C 57’de`
  R`(?!${TAM_GUN})${NUMARA}(?=(?: tarih ve)? ?(?:sayılı|${NOLU}) (?:(?!${MEVZUAT})[\p{L}’'(),]{1,30} ){0,6}(?:${SAGLIK}|rapor))`,
  `${DOSYA_NO}(?= ?${SAGLIK})`,
  R`(?<=(?<!\p{L})${SAGLIK}\p{L}{0,12}[ :(]{1,3})${liste(DOSYA_NO)}(?! ${SURE})`,
  numarasi(R`(?<!\p{L})(?:${SAGLIK}|(?:mahpus|hükümlü|tutuklu)(?! sayı))`),
  R`(?<=(?<![\p{L}0-9.’'])\p{L} ?)[0-9]{1,3}(?=${KESME}\p{L})`,
  // `Doğum: 12.05.1984`, `84 doğumlu`, `84’te doğan`
  R`(?<=(?<!\p{L})doğum\p{L}{0,6} ?[:(,–-][^0-9.;]{0,20})${GUN}`,
  R`${liste("(?<![0-9]|[0-9][.,/-])[0-9]{2}")}(?= ?doğumlu|${KESME}[dt][ae] doğ)`,
].join("|"), "gu");
/** Art arda bu kadar sayı grubu taşıyan paragraf (çizelge) verilmez: `NUMARA` her gruptan yeniden başlar, süre kareyle büyürdü. */
const SAYI_DIZISI = /(?<![0-9])[0-9]+(?:[./-][0-9]+| [0-9]{3}(?![0-9])){20}/;
const SAYI_PARCASI = new RegExp(`[0-9]+(?:(?:[./ -]| (?:${AYLAR}) )[0-9]+)*`, "gu");
/** `ham`ın satırlarında `KISISEL_EK`in bulduğu sayılar, `suzulen`de geçtikleri her yerde gizlenir. Üç ve daha çok haneli bileşen tek başına da aranır: numaranın bir parçasını önceki süzgeçler gizlemiş olabilir. */
export function ekSayilariGizle(suzulen: string, ham: string): string {
  const bulunan = trKucuk(ham).split("\n").flatMap((x) => (SAYI_DIZISI.test(x) ? [] : (x.match(KISISEL_EK) ?? [])));
  const sayilar = new Set(bulunan.flatMap((x) => x.match(SAYI_PARCASI) ?? []).flatMap((x) => [x, ...(x.match(/[0-9]{3,}/g) ?? [])]));
  return sayilar.size === 0 ? suzulen : kucukteDegis(suzulen, new RegExp(`(?<![0-9]|[0-9][./-])(?:${[...sayilar].sort((a, b) => b.length - a.length).join("|").replaceAll(".", "\\.")})(?![0-9]|[./-][0-9])`, "gu"), GIZLI);
}

/** `kalip` küçük harfli metinde aranır, bulunan yer `yerine` ile değişir. */
function kucukteDegis(metin: string, kalip: RegExp, yerine: string): string {
  const k = trKucuk(metin);
  if (k.length !== metin.length) return metin.replace(kalip, yerine);
  let [cikti, son] = ["", 0];
  for (const e of k.matchAll(kalip)) [cikti, son] = [cikti + metin.slice(son, e.index) + yerine, e.index + e[0].length];
  return cikti + metin.slice(son);
}

// --- hükmün yönü (yalnız TİHEK) ----------------------------------------------------------------------------------------------

/**
 * Olumsuz eylemler: kapalı kök × kapalı ek. Olumlusu görünüp olumsuzu gizlenen eylem hükmü ters gösterir (`ihlal etmemiştir` → `ihlal […]`). Geniş zamanın olumsuzu (`-maz`) yalnız edilgen yeterlik kipinde (`edilemez`) görünür: yalını soyadlarının sık kalıbıdır.
 */
const OLUMSUZ = new RegExp(
  R`^(?:değil(?:dir|di|se|ken)?|yok(?:tur|tu)|(?:(?:et|ed(?=e)|edil|getir|getiril|ver|veril|göster|gösteril|gerçekleş|gerektir|görül|belirtil|değerlendiril|düzenlen|incelen|öngörül|gideril|iletil|bildiril|hükmedil|söylen|geç|geçiril|belirle|belirlen|gözetil|incele|benimsen)(?:y?e)?me|` +
    R`(?:bulun|ol|oluş|oluştur|varıl|ulaşıl|sağlan|karşılan|uygulan|yapıl|alın|aç|açıl|kanıtlan|ispatlan|saptan|rastlan|tanın|taşı|kullanıl|uy|uyul|dayan|yarat|doğur|katıl|kal|çıkarıl|sunul|sun|konul|duyul|olun|anlaşıl|bulunul|sağla|karşıla|ulaş|uygula|yap|al|kullan|kanıtla|ispatla|sapta|başvur|dayandırıl)(?:y?a)?ma)` +
    R`(?:d[ıi](?:l[ae]r)?|m[ıi]ş(?:t[ıi]r|s[ae]|ken|l[ae]r(?:d[ıi]r)?)?|m[ae]k(?:l[ae]|t[ae](?:d[ıi]r|n|yken)?)?|m[ae]l[ıi](?:d[ıi]r)?|d[ae]n|s[ae]|ks[ıi]z[ıi]n|y[ıi]p|y[ae]r[ae]k|y[ae]c[ae]kt[ıi]r|(?<=[ıiuü][ln][ae]m[ae])z(?:l[ae]r|d[ıi])?|(?:d[ıi][kğ]|y[ae]n|y[ae]c[ae][kğ]|m[ae]s?)(?:l[ae]r)?[ıi]?(?:n?[ae]|n?[ıi]n|n[ıi]|n?d[ae]n?|yl[ae])?))$`,
  "u",
);

const YON = R`(?<!\p{L})(?:ihlal\p{L}{0,8}|yerine|kabul(?:ü\p{L}{0,4})?|ret|reddi\p{L}{0,4}|uygun(?:lu[kğ]\p{L}{0,4})?|olumlu|olumsuz|haklı|yeterli|aykırı\p{L}{0,8}|geçerli|gerekli|mümkün|makul|orantılı|maruz|muamelede|ayrımcı muamele(?= olarak))`;
/** `yapıldığı`, `olduğundan`: ancak cümle gizli eylemle bitiyorsa. */
const ORTAC = R`(?<!\p{L})\p{L}+[dt][ıiuü](?:ğ[ıiuü]|kl[ae]r[ıi])\p{L}{0,4}`;
/** Yön sözünden sonra, gizli eylemden önce durabilenler. `… edildiği iddiası […]` yön göstermez. */
const ARADAKILER = R`(?:(?: (?:\p{L}+|\[…\])){1,5}(?<! iddia(?:s[ıi]|lar[ıi])(?:n[ıiae]|n[ıi]n|yla)?))?`;
/** Cümleciğin gizli eylemle bittiği yer; `yargi`: cümle `[…] anlaşılmıştır` gibi sürebilir. */
const bitiste = (yargi: string): string => R` \[…\](?= ?[^\p{L}0-9 ]| (?:(?:ve|veya|ya|ancak|ama|fakat|ise)(?!\p{L})|${yargi})|$|\n)`;
const YARGI = "kanaat|sonu[cç]|anlaşıl|değerlendiril|görül|tespit|saptan";
/** Ardındaki söz ya da cümlenin sonundaki eylem gizliyse yön sözü de gizlenir: gizli eylem olumsuz olabilir. */
const YONU_BELIRSIZ = new RegExp(R`(?:${YON}|${ORTAC})${ARADAKILER}${bitiste(YARGI)}|${YON} \[…\]`, "gu");

/** `edebileceği`, `yapılacağını`, `kullanmaya`: olumsuzu gizli eylemde kalır (`… hareket edebileceği anlamına […]`). `yapılabileceği bir […]`de gizli söz eylem değil addır. */
const GELECEK = R`(?<!\p{L})(?!sözleşme|düzenleme)\p{L}+(?:[ae]c[ae](?:ğ[ıi]|kl[ae]r[ıi])\p{L}{0,4}|m[ae]y[ae])(?! (?:bir|diğer) \[)`;
/** Yönünü tek başına ardındaki eylemden alan sözler: `ortadan […]`, `şartı […]`, `belgeye […]`, `ayrımcılık olarak […]`. */
const YONSUZ = R`(?<!\p{L})(?:anlamına|orta(?:dan|ya)|sebebiyet|sahip|ihtiyaç|tabi|engel|neden(?:in)?(?: de)?|ihtimali|şartı|koşulu|hakkı|yetkisi|zorunluluğu|yükümlülüğü|belgeye|bilgiye|delile|bulguya|ayrımcılık(?! \[…\]:)(?:tan| olarak)?)`;
/** Koşulu gizli tanım cümlesinin yargısı: `… ilişkisi […] ayrımcılık teşkil eder`. */
const TANIM = R`\[…\],?(?: \p{L}+){0,3} (?:teşkil ed(?:er|en)|oluşturur|sayılır|doğurur|yol açar|ihlal eder|aykırıdır)(?!\p{L})`;
/** `YONU_BELIRSIZ` durulduktan sonra aranır: verilen metin onun bıraktığından yalnız daha dar olur. */
const YONU_BELIRSIZ_EK = new RegExp(R`(?:(?:${YON}|(?<!\p{L})(?:meşru|ölçülü)|${ORTAC}|${GELECEK})${ARADAKILER}|${YONSUZ})${bitiste(`${YARGI}|(?:belirtil|vurgulan|ifade edil|kabul edil)m|gerek(?:tiğ|mekted)`)}|(?<!\p{L})\p{L}+[ae]c[ae]k${ARADAKILER} \[…\](?= (?:${YARGI}))|${TANIM}`, "gu");

const YON_SOZU = new RegExp(`${YON}(?!\\p{L})`, "gu");
const EN_COK_GECIS = 20;

/** Süzülmüş TİHEK metninde yönü ters okunabilecek söz de gizlenir. Yeni maske öncekini de etkileyebilir: değişmeyene dek yinelenir; bitmezse bütün yön sözleri gizlenir. */
export function yonuGizle(metin: string, gecis = 0): string {
  const gizle = (kalip: RegExp): string => kucukteDegis(metin, kalip, GIZLI).replace(/\[…\](?: \[…\])+/g, GIZLI);
  let yeni = gizle(gecis < EN_COK_GECIS ? YONU_BELIRSIZ : YON_SOZU);
  if (yeni === metin && gecis < EN_COK_GECIS) yeni = gizle(YONU_BELIRSIZ_EK);
  return yeni === metin || gecis === EN_COK_GECIS ? yeni : yonuGizle(yeni, gecis + 1);
}

/** Bu boya kadar olan olağan sözcük, `muaf` dışında belirsizdir: kısa yalın sözcüklerin hangisinin soyadı olduğu saymakla bitmez (`gün`, `kart`). Ölçülen bedeli görünen sözcüklerin yüzde üçüdür. */
const KISA = 5;

/** Soyadı da olan eylem biçimleri (`ödemiş`, `kalmaz`, `kazanır`): TİHEK yolunda belirsizdir. */
export const SOYADI_BICIMI = /(?:m[ıiuü]ş|m[ae]z|(?<![dt])[ıiuü]r)$/;

/** Reklam'ın bu iki öbeği alınmaz: kararda «üye A Tabip tarafından» da yazılır, öbek soyadını açar. */
const REKLAM_OBEGI_DEGIL = /^(?:tabip|şahıs) tarafından$/u;

/** `tihek-sozluk.json` öbeklerini tek dizgede, `|` ile yazar: paketin yeri dardır. */
type KararSozlugu = Omit<HamSozluk, "obekler"> & { obekler: readonly string[] | string; tekler: string; muaf: string };

const reklam = gomuluJson<HamSozluk>(reklamSozlugu);
const karar = gomuluJson<KararSozlugu>(kararSozlugu);

/** Reklam ve karar sözlükleri, varsa `ek`le birlikte. Çekimler yalnız eki olan süzgeçte tanınır: öbür iki kurumun sınanmış çıktısı değişmez. */
function kur(kisiSozleri: readonly string[], ek?: KararSozlugu): (metin: string) => string {
  const [r, k] = [reklam(), karar()];
  const ekler = ek === undefined ? [k] : [k, ek];
  const muaf = new Set(ekler.flatMap((s) => s.muaf.split(" ")));
  const olagan = [r, ...ekler].flatMap((s) => s.olagan.split(" "));
  const belirsiz = new Set([...[r, ...ekler].flatMap((s) => s.belirsiz.split(" ")), ...olagan.filter((w) => w.length <= KISA || (ek !== undefined && SOYADI_BICIMI.test(w)))].filter((w) => !muaf.has(w)));
  // `Kuruluş+`: temelde büyük harfle de görünen tek söz, ekin belirsiz listesindeyse yalnız belirsizdir.
  const adda = new Set(ek?.belirsiz.split(" "));
  const tekAdMi = (w: string): boolean => adda.has(w) || (ek !== undefined && !w.includes(" ") && !muaf.has(w) && SOYADI_BICIMI.test(w));
  return suzgecKur(
    { olagan: olagan.filter((w) => !belirsiz.has(w)).join(" "), belirsiz: [...belirsiz].join(" "), obekler: [...r.obekler.filter((o) => !REKLAM_OBEGI_DEGIL.test(o)), ...ekler.flatMap((s) => [...(typeof s.obekler === "string" ? s.obekler.split("|") : s.obekler), ...s.tekler.split(" ")])].filter((o) => !tekAdMi(o.replace("+", ""))) },
    { alintiyiGizle: false, kisiSozleri, cekimler: ek !== undefined, gorunur: ek === undefined ? undefined : OLUMSUZ },
  );
}

let kararSuzgeci: ((metin: string) => string) | undefined;
const tihekSuzgeci = gomuluJson(tihekSozlugu, (ek: KararSozlugu) => kur([...KISI_SOZLERI, ...TIHEK_KISI_SOZLERI], ek));

/** Karar metni → yalnız kapalı sözlükteki sözcükler ve tanınan türden sayılar (`karar-sayilari.ts`). */
export const karariSuz = (metin: string): string => sayilariSuz((kararSuzgeci ??= kur(KISI_SOZLERI))(metin));

/** TİHEK kararının bir paragrafı → yalnız kapalı sözlükteki sözcükler. Sayılar süzülmez: onlara bölümün bütününde bakılır (`tihek-karari.ts`). */
export const tihekSozcukleri = (metin: string): string =>
  SAYI_DIZISI.test(metin) ? GIZLI : tihekSuzgeci()(kucukteDegis(metin, KISISEL, "Qx")).replace(HAKKI, "$1[…]");

/** Bölümler → verilecek metin: başlıklar kapınındır, gövdeler süzülür. Harf kalmayan bölüm yazılmaz. */
export const bolumleriYaz = (bolumler: readonly (readonly [baslik: string, govde: string])[]): string =>
  bolumler.flatMap(([baslik, govde]) => {
    const suzulen = karariSuz(govde).trim();
    return /\p{L}/u.test(suzulen) ? [`## ${baslik}\n${suzulen}`] : [];
  }).join("\n\n");
