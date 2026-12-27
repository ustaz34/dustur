// Gazetedeki düzenlemenin yürürlük maddesi (tasarım §6.3): gün yalnız metinden ve yalnız tekse okunur, hesaplanmaz. `üç ay sonra`, `izleyen ay başında`, bölüm bölüm yürürlük: gün null, madde alıntılanır.
// Hepsi yayım günü yürürlüğe girip bir bölümü başka günden geçerliyse (`1/1/2026 tarihinden itibaren geçerli olmak üzere yayımı tarihinde`) gün de madde de yazılır.
// Gün yalnız bütün düzenleme o gün yürürlüğe giriyorsa yazılır: maddede ya da metnin başka maddesinde ayrı bir yürürlük sözü (`Ancak …`, `hariç`, ikinci `yürürlüğe girer`) varsa gün null, madde bütünüyle alıntılanır.

import { gunMu } from "../gun";
import { duzlestir, jetonla, kendiMaddeleri, type Jeton } from "./jeton";
import { ALINTI_AZAMI, type Olay } from "./tipler";

const AYLAR = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
/** Gün, yürürlük sözünden önce tek başına durmalı: `1/1/2027 tarihinde`. */
const GUN_SOZU = /^(?:(yayım(?:ı|landığı)?(?: tarih(?:i|inde|te|inden itibaren))?)|(\d{1,2}) ?[./-] ?(\d{1,2}) ?[./-] ?(\d{4}) tarihinde(?:n itibaren)?|(\d{1,2}) (\p{L}+) (\d{4}) tarihinde(?:n itibaren)?)$/u;
const GAZETE = /^resmi gazete(?:de|nin)? /u;
const OZNE_TAMLAYAN = /^bu (?:kanun hükmünde kararname|cumhurbaşkanlığı kararnamesi|kanun|kararname|yönetmeli[kğ]|tebliğ|karar|genelge|tüzü[kğ])(?:n?[ıiuü]n)?(?: ;| :)? /u;
const OZNE = /^bu (?:kanun hükmünde kararname|cumhurbaşkanlığı kararnamesi|kanun|kararname|yönetmelik|tebliğ|karar|genelge|tüzük|usul ve esaslar|esaslar) /u;

const YAYIM_GUNU = /(?:resmi gazetede )?yayım(?:ı|landığı) tarih(?:inde|te)(?: ,)?(?: |$)/u;
/** `a) 2 nci ve geçici 3 üncü maddeleri 1/1/2026 tarihinden itibaren geçerli olmak üzere`: maddeler ve onlara uygulanacak gün. Başka bir yürürlük günü, süresi, okunamayan söz geçemez. */
const YAYIMDA_GIREN =
  /^(?:\p{Ll} \) )?(?:(?:diğer|geçici|ek|mükerrer|ve|ile|,|\(|\)|\d+|[ıiuü]?nc[ıiuü]|birinci|ikinci|üçüncü|dördüncü|beşinci|(?:madde|fıkra|ben[td]|cümle|hüküm|hükm)\p{L}*) )*(?:(?:(?!tarihinde |tarihte |sonra|önce|baş|gün|yürürlü|madde|diğer |hariç |ancak |, )\S+ ){0,16}(?:geçerli olmak|uygulanmak) üzere )?$/u;

/** Yürürlük cümlesinin dışındaki cümle: ayrı bir yürürlük günü, süresi ya da istisna. */
const AYRI_YURURLUK = /(?:^| )(?:yürürlüğe (?:gire[rcn]|girmiş|kon)|ancak |şu kadar ki |hariç |(?:madde|fıkra|ben[td]|cümle|hüküm|hükm)\p{L}* dışında |saklı|müstesna |tarihin(?:de|den) |tarihte(?:n)? |itibaren |sonra |uygulan)/u;
const IKINCI_YURURLUK = /(?:^| )yürürlüğe (?:gire[rcn]|girmiş|kon)/u;
/** `… Cumhurbaşkanı yürütür`, `… altı ay sonra yürürlükten kalkar`: yürürlüğe giriş günü değildir. */
const YURUTME = /(?:yürütür|yürütülür) $/u;
const KALKMA = /yürürlükten (?:kalk|kaldır)\S* $/u;
/** Yürürlük maddesinin dışında, metnin kendi maddesine ayrı gün veren cümle: `4 üncü maddenin ikinci fıkrası 1/3/2028 tarihinde yürürlüğe girer`. */
const KENDI_MADDESI = /^(?:\( \d+ \) |\p{Ll} \) )?(?:geçici |ek |mükerrer )?\d+ (?:\/ \p{L} )?(?:[ıiuü]?nc[ıiuü] )?madde(?:ler)?(?:s?i)?(?:n?in)? .*yürürlüğe gir(?:er|miştir|ecektir) $/u;

/** Bütün bölümler yayım günü yürürlüğe giriyor; bir bölümü başka günden geçerli ya da uygulanacak olabilir. `soz`: öznesinden sonrası. */
function hepsiYayimdaMi(soz: string): boolean {
  if (soz.length > 3_000) return false;
  const parcalar = `${soz} `.split(YAYIM_GUNU);
  return parcalar.length > 1 && parcalar.pop()!.trim() === "" && parcalar.every((p) => YAYIMDA_GIREN.test(p));
}

function gunOku(soz: string, yayim: string): string | null {
  const m = GUN_SOZU.exec(soz.replace(GAZETE, ""));
  if (m === null) return null;
  if (m[1] !== undefined) return yayim;
  const ay = m[3] ?? String(AYLAR.indexOf(m[6]!) + 1);
  const gun = `${m[4] ?? m[7]}-${ay.padStart(2, "0")}-${(m[2] ?? m[5]!).padStart(2, "0")}`;
  return gunMu(gun) ? gun : null;
}

/** `Bu …` ile başlayıp `yürürlüğe girer` diyen cümlenin [ilk, son) jetonları. `… yürürlüğe girdiği tarihte` böyle bir cümle değildir. */
function yururlukCumlesi(j: readonly Jeton[]): [number, number] | null {
  for (let i = 1; i < j.length; i++) {
    if (j[i - 1]!.s !== "yürürlüğe" || (j[i]!.s !== "girer" && j[i]!.s !== "girmiştir")) continue;
    // bölüm bölüm yürürlükte cümle uzundur; maddenin başından başlar
    let bas = i - 1;
    while (bas > 0 && !(j[bas - 1]!.s === "." && j[bas - 2]?.tur !== "sayi" && j[bas]!.buyuk)) bas--;
    while (bas < i && j[bas]!.s !== "bu") {
      if (j[bas]!.tur === "soz") return null;
      bas++;
    }
    return bas < i ? [bas, i + 1] : null;
  }
  return null;
}

/** [bas, son) jetonlarının cümleleri, sonunda boşlukla. Tarihin ve sıra sayısının noktası cümle bitirmez. */
function cumleler(j: readonly Jeton[], bas: number, son: number): string[] {
  const sonuc: string[] = [];
  let ilk = bas;
  for (let i = bas; i < son; i++) {
    if (i + 1 < son && !(j[i]!.s === "." && j[i - 1]?.tur !== "sayi")) continue;
    const soz = j.slice(ilk, j[i]!.s === "." ? i : i + 1).map((t) => t.s);
    if (soz.length > 0) sonuc.push(`${soz.join(" ")} `);
    ilk = i + 1;
  }
  return sonuc;
}

export function yururluguOku(metin: string, gun: string): Olay["yururluk"] {
  const duz = duzlestir(metin);
  const bulunan: { gun: string | null; alintili: boolean; metin: string }[] = [];
  for (const m of kendiMaddeleri(duz)) {
    if (!duz.slice(m.baslikSonu, m.son).toLowerCase().includes("gir")) continue;
    const j = jetonla(duz, m.baslikSonu, m.son);
    // kenar başlığı bir sonraki maddenindir: alıntı cümlenin bittiği yerde kesilir
    const kes = (son: number): string => duz.slice(m.bas, son).trim();
    const nokta = j.findLast((t) => t.s === ".");
    const c = yururlukCumlesi(j);
    if (c === null) {
      if (cumleler(j, 0, j.length).some((s) => KENDI_MADDESI.test(s))) bulunan.push({ gun: null, alintili: true, metin: kes(nokta?.son ?? m.son) });
      continue;
    }
    const otekiler = [...cumleler(j, 0, c[0]), ...cumleler(j, c[1], j.length)];
    const ayri = otekiler.some((s) => IKINCI_YURURLUK.test(s) || (AYRI_YURURLUK.test(s) && !YURUTME.test(s) && !KALKMA.test(s)));
    const kalkan = otekiler.some((s) => KALKMA.test(s));
    const soz = j
      .slice(c[0], c[1] - 2)
      .map((t) => t.s)
      .join(" ");
    const ozne = OZNE.exec(`${soz} `);
    const cumleSonu = j[c[1]]?.s === "." ? j[c[1]]!.son : j[c[1] - 1]!.son;
    const tek = ozne === null || ayri ? null : gunOku(soz.slice(ozne[0].length), gun);
    const hepsi = !ayri && tek === null && hepsiYayimdaMi(`${soz} `.replace(OZNE_TAMLAYAN, "").trimEnd());
    bulunan.push({ gun: hepsi ? gun : tek, alintili: tek === null || kalkan, metin: kes(ayri || kalkan ? Math.max(cumleSonu, nokta?.son ?? 0) : cumleSonu) });
  }
  if (bulunan.length === 0) return { gun: null, alinti: null };
  if (bulunan.length === 1 && !bulunan[0]!.alintili) return { gun: bulunan[0]!.gun, alinti: null };
  const alinti = bulunan.map((b) => b.metin).join("\n");
  return { gun: bulunan.length === 1 ? bulunan[0]!.gun : null, alinti: alinti.length <= ALINTI_AZAMI ? alinti : `${alinti.slice(0, ALINTI_AZAMI - 1).trimEnd()}…` };
}
