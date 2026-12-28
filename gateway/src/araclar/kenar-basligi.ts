// Maddenin kenar başlığı, mevzuatın tam metninden. Kaynak onu `MADDE N` satırının ÜSTÜNE yazar; ayıklayıcı maddeyi bir sonraki `MADDE` satırına dek sürdürdüğü için maddenin kendi başlığı önceki maddenin
// sonunda kalır, kendi sonunda da sonraki maddeninki durur. Başlığın kendine özgü bir biçimi yoktur; madde ağacındaki başlıklar ise tam metin yolunda elde değildir. Kural ölçümden çıktı.
//
// ÖLÇÜLDÜ (22 Aralık 2026; 41 canlı tam metin ve 1.140 tohum metni, 38.072 madde):
//   - 2.340 maddenin sonundan sonraki maddenin başlığı kesilir; kesilen satırların hepsi başlıktır.
//   - Canlı metinlerde kural 1.150 maddede ağacın yazdığı başlığı bulur, ağacın boş bıraktığı 103 maddede de metindekini. Ayrıldığı yerlerde ağacınki bozuktur (213 m.53'te «55»), biri dışında: 213 m.354'ün noktalı
//     virgülle biten başlığı tanınmaz. Kaldırılmış başlık da (Anayasa m.98 ve m.119: «(…)[46]») önceki maddenin sonunda kalır.
//   - İlk maddede de doğrudur: üstteki satır 26 canlı metinde gerçek başlık, kanunun adı hiçbirinde başlık sayılmıyor. Tohum metinlerinin çoğunda kenar başlıkları hiç yoktur.
//   - Dipnot numarası başlığa ayraçsız da yazılmış olabilir: TBK'nın sekiz başlığı (m.325, 331, 340, 342, 343, 344, 346, 354; `II. Belirlenmesi2[3][4]`) ve FSEK m.47 (`8. Kamuya maletme:25[27]`). 1.182 metnin 46.313 madde
//     sınırında üstteki satırı harf ve rakamla biten bir yer daha var, o cetvel satırıdır (657, 211 karakter).
//   - Üst düzey başlık altındaki ilk başlıkla birlikte alınır (TTK m.12: `B) Tacir`, `I - Gerçek kişiler`, `1. Genel olarak`). Başlıkları yerine konmuş 1.140 tohum metninde (38.480 madde) sonunda başka maddenin başlığı kalan
//     madde 1.776'dan 867'ye indi; maddenin kendi satırı hiç alınmadı. Altındaki numarasızsa önceki maddede kalır (1136 m.79'un sonundaki «I – Baro genel kurulu:»; 42 canlı metnin 2.937 maddesinden 24'ünde): çağıran bunu
//     notta söyler (`baslikOlabilir`).

import { pyKirp, type MaddeBasligi } from "./madde-ayikla";

/** Dipnot imiyle biten, imden önce noktalanmamış satır. İmden önceki düz rakam harfe ya da iki noktaya bitişik olmalıdır; noktadan sonraki, maddenin son cümlesinin dipnotudur (213 m.74: `… .17[18]`). */
const IMLI_BASLIK = /(?:[^\s.;,”")\]\d]|[\p{L}:]\d{1,3})\s*(?:\[\d{1,3}\]\s*)+$/u;
/**
 * Satırın sonunda ayraçsız yazılmış dipnot numarası olabilecek sayı; ardında ayraçlı imler olabilir. Neye bitişik olduğu yerine göre ayırt eder (1.140 tohum metni): başlıkta harf, iki nokta ya da nokta
 * (`I. Genel olarak2`, `8. Kamuya maletme:25[27]`), gövdede yalnız kapanış işareti ya da nokta (`… md.)13`, `… belirlenir.81`). Gövdede harf ile iki noktadan sonrası metindir (`Geçici Madde2`, `Seri No:18`).
 */
const duzIm = (oncesi: string): RegExp => new RegExp(`(?<=${oncesi}|(?<![0-9])\\.)[1-9][0-9]{0,2}(?=(?: *\\[[0-9]{1,3}\\])*(?:\\n|$))`, "gu");
const BASLIKTA_DUZ_IM = duzIm("[\\p{L}:]");
const GOVDEDE_DUZ_IM = duzIm("[)”\"’'»]");
const BOLUM_NO = "(?:[0-9]{1,3}|[IVXLC]{1,7})";
/** Tek başına duran bölüm satırı: `İKİNCİ BÖLÜM[13]`, `BÖLÜM: 6[176]`, `VII. BÖLÜM`, `KISIM - II`; eski kanunlarda `İKİNCİ FASIL`, `BİRİNCİ BAP` da. */
const [BOLUM_SATIRI, FASIL_SATIRI] = ["", "|FASIL|BAP"].map((ek) => new RegExp(`^(?:[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ ]{1,40} |${BOLUM_NO} ?[.–-]? ?)?(?:KİTAP|KISIM|BÖLÜM|AYIRIM${ek})(?: ?[:–-]? ?${BOLUM_NO})?(?: ?\\[[0-9]{1,3}\\])*$`)) as [RegExp, RegExp];
/** Bölüm satırı sondan en çok bu kadar satır yukarıda aranır: dört bölüm başlığı ve adları (kitap, kısım, bölüm, ayırım). Ağaçlarda art arda en çoğu budur (TMK m.117'nin altı); canlı metinlerde ölçülen en uzağı 7. */
const BOLUM_BAKIS = 8;

/** Satırın sonundaki dipnot imleri: `[44]`; Cumhurbaşkanı yönetmeliklerinde `(1)(2)`. */
const SONDAKI_IMLER = /(?: *(?:\([0-9]{1,2}\)|\[[0-9]{1,3}\]))+$/;
/** İki noktayla biten satır; ardında düz dipnot numarası olabilir. */
const IKI_NOKTALI = /:$|\p{L}:[0-9]{1,3}$/u;
/** İki noktayla biten cümle: «… rütbe yaş hadleri aşağıda belirtilmiştir:» (926), «… aşağıdaki formüle göre hesaplanır:». Ölçülen başlıkların hiçbirinde bu sözler yok. */
const YUKLEMLI = /[dt][ıiuü]r ?:[0-9]{0,3}$|[aA]şağıda|[şŞ]öyle/;
const FIKRA = /^\([0-9]{1,2}\)/;
const BASLIK_AZAMI = 120;

/** Noktası unutulmuş yüklem (`… tarafından verilir`, `… sorumludurlar`); `-ebilir` değildir (`Yenilenebilir`). */
export const NOKTASIZ_YUKLEM = "(?:durlar|(?<![ae]b)[ıiuü]l[ıiuü]r)";
/** Biçimi başlığa benzese de önceki maddenin olan satır: noktası unutulmuş cümle (6197 m.45) ya da cetvelinin adı (CBK 4 m.731: `(III) SAYILI CETVEL`). */
const ONCEKININ_SATIRI = new RegExp(`(?:${NOKTASIZ_YUKLEM}|SAYILI (?:CETVEL|LİSTE))$`, "u");

/** Biçimi tek başına yeten başlık: dipnot imiyle ya da iki noktayla biter. */
const kesinBaslik = (satir: string): boolean => IMLI_BASLIK.test(satir) || (IKI_NOKTALI.test(satir) && !YUKLEMLI.test(satir) && !FIKRA.test(satir));

/** Bundan uzun satıra bakılmaz: ifadelerin süresi karesel artar (100 bin karakterde 5–10 sn). ÖLÇÜLDÜ (28 Aralık 2026, 384.861 satır): biçimi uyan en uzun satır 538 karakter, o da başlık değil. */
const BAKILAN_AZAMI = 1_000;

/** Satır kenar başlığı olabilir mi: `ONCEKININ_SATIRI` değildir ve ya biçimi yeter ya da harfle (ardında ayraçsız dipnot numarası olabilir) biten kısa bir satırdır. */
export const baslikOlabilir = (satir: string): boolean => {
  if (satir.length > BAKILAN_AZAMI) return false;
  const imsiz = satir.replace(SONDAKI_IMLER, "");
  return !ONCEKININ_SATIRI.test(imsiz) && (kesinBaslik(satir) || (satir.length <= BASLIK_AZAMI && /\p{L}[0-9]{0,3}$/u.test(imsiz) && !FIKRA.test(satir)));
};

/** `metin` (varsa `kenar` başlığıyla başlayan madde), satır sonlarına ayraçsız yazılmış dipnot numaraları ayraçlanmış olarak. Biçim tek başına yetmez: sayının dipnot numarası olduğunu `im` söyler. */
export function duzImleriAyracla(metin: string, kenar: string | null, im: (no: string) => boolean): string {
  const ayracla = (parca: string, kalip: RegExp): string => parca.replace(kalip, (no) => (im(no) ? `[${no}]` : no));
  const n = kenar?.length ?? 0;
  return ayracla(metin.slice(0, n), BASLIKTA_DUZ_IM) + ayracla(metin.slice(n), GOVDEDE_DUZ_IM);
}

/** Başlık numarasının düzeyleri; `ilk`: düzeyin ilk numarası. `IV.` ile `A.`dan hangisinin üstte olduğu kanuna göre değişir (Anayasa m.20'de `IV.`, TTK m.12'de `B)` üstte): basamakları aynıdır. */
const DUZEYLER: readonly { basamak: number; numara: RegExp; ilk: RegExp }[] = [
  { basamak: 1, numara: /^[IVX]{1,5} ?[.)–-]/, ilk: /^I ?[.)–-]/ },
  { basamak: 1, numara: /^[A-ZÇĞİÖŞÜ] ?[.)–-]/, ilk: /^A ?[.)–-]/ },
  { basamak: 2, numara: /^[0-9]{1,2} ?[.)–-]/, ilk: /^1 ?[.)–-]/ },
  { basamak: 3, numara: /^[a-zçğıöşü] ?[.)–-]/, ilk: /^a ?[.)–-]/ },
  { basamak: 4, numara: /^([a-zçğıöşü])\1 ?[.)–-]/, ilk: /^aa ?[.)–-]/ },
];
const duzeyi = (satir: string) => DUZEYLER.find((d) => d.numara.test(satir));

/** `ust`, hemen altındaki `alt` başlığının bağlı olduğu üst düzey başlık mı (`B) Tacir` / `I - Gerçek kişiler` / `1. Genel olarak`)? Altındaki, düzeyinin ilkidir; değilse `ust` önceki maddenindir. */
function ustBaslikMi(ust: string, alt: string): boolean {
  const [u, a] = [duzeyi(ust), duzeyi(alt)];
  return u !== undefined && a !== undefined && u !== a && u.basamak <= a.basamak && a.ilk.test(alt) && baslikOlabilir(ust) && !BOLUM_SATIRI.test(ust);
}

/** `basliklar[i]` maddesi ile önceki maddenin `MADDE N` satırı arasındaki satırlar. */
const ustSatirlar = (metin: string, basliklar: readonly MaddeBasligi[], i: number): string[] =>
  metin.slice(basliklar[i - 1]?.ofset ?? 0, basliklar[i]!.ofset).split("\n").map(pyKirp).filter((s) => s !== "").slice(i === 0 ? 0 : 1);

/** Hemen üstteki satır, başlık olabiliyorsa. Bölüm satırı ve onun hemen altındaki bölüm adı değildir. */
function ustSatir(metin: string, basliklar: readonly MaddeBasligi[], i: number): string | null {
  if (basliklar[i] === undefined) return null;
  const satirlar = ustSatirlar(metin, basliklar, i);
  const satir = satirlar.at(-1);
  return satir === undefined || !baslikOlabilir(satir) || satirlar.slice(-2).some((s) => BOLUM_SATIRI.test(s)) ? null : satir;
}

/**
 * `basliklar[i]` maddesinin kenar başlığı (`basliklar`: `maddeDizini(metin)`), üst düzey başlıklarıyla satır satır; yoksa `null`. Noktası unutulmuş bent de harfle biter: biçimi tek başına yetmeyen satır ancak iki maddelik komşuluğunda başka maddenin de üstünde
 * başlık varsa başlıktır (başlık yazan kanun yakınındaki maddelere de yazar).
 */
export function kenarBasligi(metin: string, basliklar: readonly MaddeBasligi[], i: number): string | null {
  const satir = ustSatir(metin, basliklar, i);
  if (satir === null || (!kesinBaslik(satir) && ![i - 2, i - 1, i + 1, i + 2].some((j) => ustSatir(metin, basliklar, j) !== null))) return null;
  const alinan = [satir];
  const kalan = ustSatirlar(metin, basliklar, i).slice(0, -1);
  while (kalan.length > 0 && ustBaslikMi(kalan.at(-1)!, alinan[0]!)) alinan.unshift(kalan.pop()!);
  return alinan.join("\n");
}

/** Maddenin başlığıyla birlikte başladığı yer: `kenarBasligi`nin ilk satırının başı, başlık yoksa `MADDE N` satırınınki (`basliklar[i].ofset`). */
export function baslikliOfset(metin: string, basliklar: readonly MaddeBasligi[], i: number): number {
  let yer = basliklar[i]!.ofset;
  for (let kalan = kenarBasligi(metin, basliklar, i)?.split("\n").length ?? 0; kalan > 0; ) {
    const bas = metin.lastIndexOf("\n", yer - 2) + 1;
    if (pyKirp(metin.slice(bas, yer)) !== "") kalan--;
    yer = bas;
  }
  return yer;
}

/** Satır içinde, ardında metin olan başlık numarası. */
const IC_NUMARA = / (?=(?:[IVX]{1,5}|[A-ZÇĞİÖŞÜ]|[0-9]{1,2}|([a-zçğıöşü])\1?) ?[.)–-] )/g;
/**
 * Boşlukla tek satırda birleştirilmiş üst üste başlıklar, kaynaktaki gibi satır satır (`E. Kira bedeli I. Genel olarak2` iki satırdır). İçinde düzeyinin ilki olmayan bir numara varsa `null`: öylesi başlık değil,
 * art arda bentlerdir (`a) … b) …`).
 */
export function birlesikBasligiAyir(satir: string): string[] | null {
  const satirlar: string[] = [];
  let bas = 0;
  for (const { index } of satir.matchAll(IC_NUMARA)) {
    const alt = satir.slice(index + 1);
    if (duzeyi(alt)?.ilk.test(alt) !== true) return null;
    if (!ustBaslikMi(satir.slice(bas, index), alt)) continue;
    satirlar.push(satir.slice(bas, index));
    bas = index + 1;
  }
  return [...satirlar, satir.slice(bas)];
}

/**
 * Ardından madde gelen `madde`nin (`MADDE N` satırıyla başlar) sonunda kalan, biçimi kesin başlıklar atılır; kalsalardı onların dipnotu bu maddeninmiş gibi eklenirdi (HMK m.340'ın metni m.341'in
 * `… kararlar[44]` başlığıyla biter). Maddenin ilk satırı hiçbir koşulda atılmaz; `ONCEKININ_SATIRI` da atılmaz
 * (`… verilir[9]`): `kenarBasligi` onu sonraki maddeye vermez, atılsa iki maddeden de düşerdi. ÖLÇÜLDÜ:
 *   - Dipnot imiyle biten, imden önce noktalanmamış son satır: tam metinlerde böyle biten 135 maddenin 135'inde de sonraki maddenin başlığı (1136 m.162'de iki tane art arda).
 *   - Tek başına bölüm satırı ve altı: 15 yürürlükteki kanunda 255, 1.140 tohum metninde 48 madde; atılan parçaların hiçbirinde cümle yok.
 * `fasil: false`: `FASIL` ve `BAP` satırı metinde kalır. Arşivin parçaları (`kenarBasligi`) ve nöbetin saklı izleri bu satırlarla yazıldı.
 */
export function sonrakiBasliklariAt(madde: string, fasil = true): string {
  let kalan = madde;
  for (let n = kalan.lastIndexOf("\n"); n >= 0 && baslikOlabilir(kalan.slice(n + 1)) && IMLI_BASLIK.test(kalan.slice(n + 1)); n = kalan.lastIndexOf("\n")) kalan = pyKirp(kalan.slice(0, n));
  let son = kalan.length;
  for (let i = 0, uc = kalan.length; i < BOLUM_BAKIS; i++) {
    const n = kalan.lastIndexOf("\n", uc - 1);
    if (n < 0) break;
    if ((fasil ? FASIL_SATIRI : BOLUM_SATIRI).test(pyKirp(kalan.slice(n + 1, uc)))) son = n;
    uc = n;
  }
  return pyKirp(kalan.slice(0, son));
}
