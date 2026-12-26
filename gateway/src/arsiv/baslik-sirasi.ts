// Arşivin madde aramasında konuyu BAŞLIĞINDA taşıyan maddeyi öne alır (tur 6, şerit H). Saf modüldür: D1 okumaz, parça eklemez ve düşürmez, yalnız sırayı değiştirir.
//
// `bm25` sözcüğün kaç kez geçtiğine bakar: konuyu metninde çok anan madde, konuyu düzenleyenin önüne geçebilir (`nitelikli dolandırıcılık` arayana TCK m.158 12. sırada geliyordu). Kanun koyucu maddenin konusunu kenar
// başlığına yazar; başlık maddenin ilk parçasının başındadır (`parcala`). Sorgunun BÜTÜN sözcüklerini başlığında taşıyan maddeler öne alınır; iki öbeğin içinde de `bm25` sırası korunur. Sözcüğün başlıkta geçip geçmediği
// aramanın kendi kuralıdır (`ftsSorgusu` terimleri): ayrı kökleme ya da sözlük yoktur.
//
// ÖLÇÜLDÜ (yerel tohum, ilk 50 parça; doğru madde 1. / ilk 5'te / ilk 10'da): 190 konuda 81/142/157 → 95/150/160; sonradan yazılan 60 konuda 17/40/42 → 21/41/43. Sözcüklerin üçte ikisini taşıyan başlığı da öne almak ilk
// kümede kazandırıyor (99/152/162) ama ikincisinde ilk 5'i 39'a indiriyordu: alınmadı.
//
// Konunun yanındaki madde numarası sözcük sayılırsa (`madde 101 borçlunun temerrüdü`) kural hiç çalışmaz; geriye en az iki sözcük kalıyorsa sayılmaz. Kanun anılmadan, arşiv kolunda doğru madde 1. / ilk 3'te / ilk 5'te: numara
// doğruyken 313 ifadede 206/259/273 → 218/261/276, yanlışken (3 kaydırılmış) 304 ifadede 89/172/197 → 118/186/206. Tek sözcükte de sayılmasaydı doğru numaralı 68 ifadede 50/60/64 → 35/43/50 olurdu (`madde 881 ipotek`).
//
// Bilinen sınır: kurumun adı yalnız bölüm başlığındaysa (6098 m. 581, `kefalet`: `A. Tanımı`) asıl madde öne alınmaz, adı kendi başlığında taşıyan öbür maddeler onun önüne geçebilir.

import { MADDE_HARFI, MADDE_ONEKI, MADDE_TIRESI } from "../araclar/madde-ayikla";
import { trKucuk } from "../turkce";
import { SORGU_AZAMI_TERIM, SORGU_DURAK_SOZCUKLERI, ftsSorgusu, kokMetin, normalMetin } from "./normal";
import type { ArsivIsabeti } from "./tipler";

const DURAK_KUMESI: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);
/** Sorgunun tırnaklı ifadesi, yanında yazılan madde numarası (1: `madde 344`, `madde 305/A`; kanun da anılmışsa `mevzuat_ara` onu zaten ayırır) ya da sözcüğü (kesme işaretli ek sözcüğe aittir: `TBK'nın`). */
const SOZCUK_RE = /"[^"]*"|(madde [0-9]+(?:\/\p{L})?)|[\p{L}\p{N}'’]+/giu;
/** Alıntıda (satır sonları boşluğa inmiştir) `MADDE N`; 1: numara, 2: harf. */
const MADDE_SATIRI_RE = new RegExp(`(?:^| )(?:(?:${MADDE_ONEKI}) )*(?:MADDE|Madde|madde) ?(?:${MADDE_TIRESI} ?)?([0-9]{1,6})(?: ?/ ?([${MADDE_HARFI}]{1,3}))?(?![0-9\\p{L}])`, "gu");
/** `MADDE N`den sonra yalnız ayraç içinde not: maddenin yerinde hüküm yoktur (`(Mülga: … md.)`, `(… yerine işlenmiştir.)`; kaynakta bir ayraç fazladan açılmış olabilir: `((Mülga: … md.)`, `(Ek: … md.; (Mülga: … md.)`). */
export const YALNIZ_NOT_RE = /^[^\p{L}(]*(?:\((?:[^()]*\()?[^()]*\)[^\p{L}(]*)+$/u;
/** Notun yanında durup hüküm olmayan söz: `Madde 5 ilâ 16 –`; maddenin arkasına yapışmış bölüm adı (2872 m. 16: `(Mülga: … md.) DÖRDÜNCÜ BÖLÜM …`). */
const HUKUM_DISI_RE = / il[aâ](?= [0-9])| (?:\p{Lu}+ (?:BÖLÜM|KISIM)|FASIL) .*$/gu;
/** Başlığın sonundaki sözcüğe yapışmış dipnot rakamı: `sınırlılığı2`, `Belirlenmesi2[3][4]`. Sözcüğün kendi rakamı (`m2`, `CO2`, `COVID-19`) değildir: ondan önce en az üç küçük harf vardır. */
const YAPISIK_DIPNOT_RE = /(?<=\p{Ll}{3})[0-9]{1,3}(?=(?:\[[0-9]+\])*$)/u;
/** Geçici hüküm konuyu düzenleyen madde değildir. */
export const GECICI_RE = /^(?:ek_)?(?:gecici|muvakkat)_/;

/** Köklemeden önceki ucuz eleme: kökleme ve ek sözcüğün başını değiştirmez, ilk iki harfi tutmayan iki sözcük eşleşemez. Kısa sözcükte ikinci harf yumuşar (`uç` → `ucu`), büyük `I` iki türlü okunur: bu harfler bir sayılır. */
const ESIT_HARF: Readonly<Record<string, string>> = { ı: "i", b: "p", c: "ç", d: "t", g: "k", ğ: "k" };
const ilkIkiHarf = (s: string): string => s.slice(0, 2).replace(/[ıbcdgğ]/g, (h) => ESIT_HARF[h]!);

/** `terimler`: aramanın bu sözcük için baktığı bütün terimler (`kok:"kira"`, `normal:"feshe"`); üretmesi pahalıdır, yalnız sözcüğün kendi kökü (`kok`; tırnaklı ifadede yoktur, o köklenmeden aranır) başlıkta yoksa istenir. */
type SorguSozcugu = { ilk: string; kok: string | null; terimler: () => string[] };

/**
 * Aramanın baktığı kadar sözcük; durak sözcükler ve madde numarası (aranan maddeyi söyler, konunun sözü değildir) hariç, yinelenen bir kez. Numaranın yanında tek sözcük kalıyorsa (`madde 881 ipotek`) hiçbiri: `bm25` yazılan
 * maddeyi numarasıyla öne koymuştur, tek sözü başlığında taşıyan maddeler onun önüne geçmesin.
 */
function sorguSozcukleri(metin: string): SorguSozcugu[] {
  const bulunan = [...metin.normalize("NFC").matchAll(SOZCUK_RE)];
  const konunun = bulunan.filter((m) => m[1] === undefined);
  const sozcukler = [...new Map(konunun.map(([s]) => [normalMetin(s), s]))].filter(([normal]) => normal !== "" && !DURAK_KUMESI.has(normal.replace(/ı/g, "i"))); // `KIRA ILE TAZMINAT`: `ILE` `ıle` olur, arama onu da durak sayar
  if (konunun.length < bulunan.length && sozcukler.length < 2) return [];
  return sozcukler.slice(0, SORGU_AZAMI_TERIM).map(([normal, s]) => {
    let terimler: string[] | undefined;
    return { ilk: ilkIkiHarf(normal), kok: s.startsWith('"') ? null : kokMetin(normal), terimler: () => (terimler ??= ftsSorgusu(s).ifade?.split(" OR ") ?? []) };
  });
}

/** Alıntıda maddenin kendi `MADDE N` satırından önceki söz. Satır alıntıda yoksa (başlığın bittiği yer bilinmez) ya da maddede hüküm kalmamışsa `null`. */
function baslik({ madde_no, alinti }: ArsivIsabeti): string | null {
  const no = /[0-9]+(?:_\p{L}+)?$/u.exec(madde_no ?? "")?.[0];
  for (const m of alinti.matchAll(MADDE_SATIRI_RE))
    if (`${Number(m[1])}${m[2] === undefined ? "" : `_${trKucuk(m[2])}`}` === no) return YALNIZ_NOT_RE.test(alinti.slice(m.index + m[0].length).replace(HUKUM_DISI_RE, "")) ? null : alinti.slice(0, m.index);
  return null;
}

function hepsiBaslikta(sozcukler: readonly SorguSozcugu[], baslikMetni: string): boolean {
  const normal = normalMetin(baslikMetni.replace(YAPISIK_DIPNOT_RE, ""));
  const ilkler = new Set(normal.split(" ").map(ilkIkiHarf));
  if (!sozcukler.every((s) => ilkler.has(s.ilk))) return false;
  const sutunlar: Readonly<Record<string, string>> = { normal: ` ${normal} `, kok: ` ${kokMetin(normal)} ` };
  const gecer = (terim: string): boolean => sutunlar[terim.slice(0, terim.indexOf(":"))]!.includes(` ${terim.slice(terim.indexOf('"') + 1, -1)} `);
  return sozcukler.every((s) => (s.kok !== null && sutunlar.kok!.includes(` ${s.kok} `)) || s.terimler().some(gecer));
}

/**
 * Kelime aramasının parçalarından (en iyisi başta) konuyu başlığında taşıyan maddelerinkiler, aynı sırayla. Madde numarası olmayan (künye, cetvel), başlığı alıntıda görünmeyen, geçici ya da hükmü kalmamış maddenin parçası
 * alınmaz. Maddenin sonraki parçaları ilk parçanın başlığını paylaşır (ilk parça listedeyse).
 */
export function basligiTasiyanlar(liste: readonly ArsivIsabeti[], metin: string): ArsivIsabeti[] {
  const sozcukler = sorguSozcukleri(metin);
  if (sozcukler.length === 0) return [];
  const anahtar = (i: ArsivIsabeti): string => `${i.belge_kimlik} ${i.madde_no}`;
  const konunun = new Set<string>();
  for (const i of liste) {
    if (i.madde_no === null || GECICI_RE.test(i.madde_no) || konunun.has(anahtar(i))) continue;
    const b = baslik(i);
    if (b !== null && hepsiBaslikta(sozcukler, b)) konunun.add(anahtar(i));
  }
  return liste.filter((i) => konunun.has(anahtar(i)));
}

/** Aynı parçalar, konuyu başlığında taşıyan maddeler önde. */
export const basligaGore = (liste: readonly ArsivIsabeti[], metin: string): ArsivIsabeti[] => [...new Set([...basligiTasiyanlar(liste, metin), ...liste])];
