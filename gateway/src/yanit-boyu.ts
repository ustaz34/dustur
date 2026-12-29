// Araç yanıtının boy sınırı (Tur 33): kesilen metin bunu sözle söyler, sığmayan liste ögesi sayılır. Saftır.
// Metin kesimi aracın kendi sayfalamasıdır (`derinlik.ts`): sayfaların toplamı tam metindir. Burada yalnız yanıtın tamamı sığana dek metnin payı küçültülür.

import type { BelgeCiktisi } from "./araclar/ortak";
import type { Zarf } from "./zarf";

/** Araç yanıtının metin içeriği (`content[0].text`) en çok bu kadar karakterdir: Claude Code 50.000'i aşan sonucu dosyaya yazar, ajan yalnız dosya adını görür. */
export const ARAC_YANITI_AZAMI = 48_000;
/** Sığdırmanın hedefi; aradaki pay sığdırmadan sonra eklenen notlarındır (boy notu, kurum adı, abonelik, numara kuşkusu). */
export const ARAC_YANITI_HEDEFI = 45_000;

const boy = (z: Zarf): number => JSON.stringify(z).length;
const ekle = (z: Zarf, notlar: readonly string[]): Zarf => (notlar.length === 0 ? z : { ...z, sorgu_yorumu: { ...z.sorgu_yorumu, notlar: [...z.sorgu_yorumu.notlar, ...notlar] } });

/** `sorgu`: araçta konu araması alanı var ve istek kullanmadı; `madde`: araçta madde alanı var ve istek kullanmadı. */
export type DarIstek = { sorgu?: boolean; madde?: boolean };

function boyNotu(c: BelgeCiktisi, sira: number, gerekceli: boolean, dar: DarIstek): string | null {
  const a = c.aralik;
  if (a === undefined) return null;
  const gerekce = c.gorunum.rol === "gerekce";
  const aralik = `${a.toplam} karakterlik ${gerekce ? "gerekçe metninin" : "metnin"} ${a.bas}–${a.son}. karakterleri verildi`;
  if (a.son === a.toplam) return `metnin sonu: ${aralik} (son sayfa)`;
  if (c.gorunum.devam_imleci === null) return `metin bitmedi: ${aralik}; devam imleci verilemedi`;
  const ek = gerekce ? "gerekce=true ile " : gerekceli ? "gerekce yazmadan " : "";
  const alanlar = [...(dar.madde === true ? ["madde"] : []), ...(dar.sorgu === true ? ["sorgu (depth yazmadan)"] : [])];
  return `metin bitmedi: ${aralik}; devamı için aynı çağrıya ${ek}devam_imleci alanında belgeler[${sira}].devam_imleci değerini ekleyin${alanlar.length === 0 ? "" : `; yalnız bir konu gerekiyorsa ${alanlar.join(" ya da ")} ile isteyin`}`;
}

/**
 * Yanıtı sınıra sığdırır ve kesilen her metnin notunu yazar. `ciktilar`, `zarf.belgeler` ile aynı sıradadır. `gorunumAzami` verilmişse (birden çok işi tek yanıta sığdıran çağrı) yanıta dokunulmaz: payı çağıran ayırır.
 */
export function metniSigdir(zarf: Zarf, ciktilar: readonly BelgeCiktisi[], gorunumAzami: number | undefined, dar: DarIstek): Zarf {
  if (gorunumAzami !== undefined || zarf.belgeler.length !== ciktilar.length) return zarf;
  let [z, c, pay] = [zarf, ciktilar, Number.POSITIVE_INFINITY];
  for (let tur = 0; tur < 8 && boy(z) > ARAC_YANITI_HEDEFI; tur++) {
    const boylar = z.belgeler.map((b) => JSON.stringify(b).length);
    const enBuyuk = Math.max(...boylar);
    pay = Math.max(1, Math.min(pay, enBuyuk + 300) - Math.ceil((boy(z) - ARAC_YANITI_HEDEFI) / boylar.filter((b) => b > enBuyuk / 2).length) - 100);
    c = c.map((x) => x.yeniden(pay));
    z = {
      ...z,
      uyari: [...new Set([...z.uyari, ...c.flatMap((x) => x.uyarilar)])],
      belgeler: z.belgeler.map((b, i) => {
        const { metin, token_tahmini, devam_imleci } = c[i]!.gorunum;
        return { ...b, metin, token_tahmini, devam_imleci };
      }),
    };
  }
  const gerekceli = c.some((x) => x.gorunum.rol === "gerekce");
  const notlar = c.flatMap((x, i) => boyNotu(x, i, gerekceli, dar) ?? []);
  // Metnin bitmediği en başta söylenir: uzun not listesinin altında kalmasın.
  const bitmedi = notlar.filter((n) => n.startsWith("metin bitmedi"));
  const sonda = ekle(z, notlar.filter((n) => !bitmedi.includes(n)));
  return bitmedi.length === 0 ? sonda : { ...sonda, sorgu_yorumu: { ...sonda.sorgu_yorumu, notlar: [...bitmedi, ...sonda.sorgu_yorumu.notlar] } };
}

/**
 * Sığmayan liste ögeleri sondan düşer, en az biri kalır. Kaç ögenin verilmediği ve `nasil` isteneceği yazılır; ipucu boy yüzünden değişmez.
 * `dusenNotu`: düşen ögelere ait notları ayıklar (`kalan` ilk ögeler verildi). `sinir`: bunu aşan yanıt kırpılır (sonradan not ekleyen çağıran daraltır).
 */
export function listeyiSigdir(zarf: Zarf, nasil: (verilen: number) => string, dusenNotu?: (not: string, verilen: number) => boolean, sinir = ARAC_YANITI_AZAMI): Zarf {
  if (boy(zarf) <= sinir) return zarf;
  const kur = (n: number): Zarf =>
    ekle(
      {
        ...zarf,
        uyari: [...new Set([...zarf.uyari, "yanit_kirpildi"])],
        sonuclar: zarf.sonuclar.slice(0, n),
        sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: dusenNotu === undefined ? zarf.sorgu_yorumu.notlar : zarf.sorgu_yorumu.notlar.filter((not) => !dusenNotu(not, n)) },
      },
      [`yanit_kirpildi: yanıt boyu sınırı yüzünden ${zarf.sonuclar.length} ögenin ilk ${n} tanesi verildi, ${zarf.sonuclar.length - n} öge verilmedi; ${nasil(n)}`],
    );
  let [alt, ust] = [1, zarf.sonuclar.length];
  while (alt < ust) {
    const orta = Math.ceil((alt + ust) / 2);
    if (boy(kur(orta)) <= ARAC_YANITI_HEDEFI) alt = orta;
    else ust = orta - 1;
  }
  return alt < zarf.sonuclar.length ? kur(alt) : zarf;
}

/** Tırnaksız çok sözcüklü konu önce tam ifadeyle aranır; toplamı `boyut`u dolduruyorsa sözcükler hiç aranmaz (`federasyon.ts` `konuAra`): `boyut` küçülünce aramanın yolu değişebilir. */
const tirnaksizKonu = (metin: unknown): boolean => typeof metin === "string" && !metin.includes('"') && /\S\s+\S/u.test(metin);
const KUCUK_BOYUT_NOTU = ". Küçük boyutta yalnız tam ifadeyi taşıyan kararlar gelebilir: o yanıtın arama_yolu notu, sözcükleri ayrı aramak için yazılacak metni verir";

/**
 * Arama aracının kırpma önerisi. `boyut` kaynak başınadır ve yanıtta birden çok kaynağın (ve arşivin) ögesi vardır: sığan öge sayısı `boyut` diye önerilemez. Öneri `boyut`u sığan oranda küçültür (her zaman
 * kullanılandan küçük) ve aynı dilimi kapsayan sayfadan sürdürür; küçültülemiyorsa aramayı daraltmayı söyler. `dar`: aracın daraltma alanları.
 */
function boyutOnerisi(zarf: Zarf, dar: string): (verilen: number) => string {
  return (verilen) => {
    const [boyut, sayfa] = [Number(zarf.sorgu["boyut"] ?? VARSAYILAN_BOYUT), Number(zarf.sorgu["sayfa"] ?? 1)];
    const yeni = Math.min(boyut - 1, Math.max(1, Math.floor((boyut * verilen) / zarf.sonuclar.length)));
    const bas = yeni < 1 ? 0 : Math.floor(((sayfa - 1) * boyut) / yeni) + 1;
    const daralt = `aramayı daraltın (${dar})`;
    return yeni < 1 || bas > SAYFA_AZAMI ? daralt : `verilmeyenler için aynı aramayı boyut=${yeni}, sayfa=${bas} ile yineleyin, sonra sayfayı artırın; ya da ${daralt}${tirnaksizKonu(zarf.sorgu["metin"]) ? KUCUK_BOYUT_NOTU : ""}`;
  };
}

export const aramayiSigdir = (zarf: Zarf, dar: string): Zarf => listeyiSigdir(zarf, boyutOnerisi(zarf, dar));

/** `karar_ara` ve `mevzuat_ara`nın varsayılan sayfa boyutu ve en büyük sayfa numarası (girdi şemaları). */
const VARSAYILAN_BOYUT = 10;
const SAYFA_AZAMI = 100;

/** Son güvence: sığdırılamayan yanıt sessiz geçmez, içerik de atılmaz; uyarı zarfın başındaki alanlardadır. */
export function siniriDenetle(zarf: Zarf): Zarf {
  const n = boy(zarf);
  if (n <= ARAC_YANITI_AZAMI) return zarf;
  const not = `yanit_hedefi_asildi: bu yanıt ${n} karakter; istemciniz bir bölümünü göstermiyor olabilir (dosyaya yazılmış olabilir), daha dar isteyin`;
  return { ...zarf, uyari: [...new Set([...zarf.uyari, "yanit_hedefi_asildi"])], sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: [not, ...zarf.sorgu_yorumu.notlar] } };
}

/**
 * Sayfa alanı olmayan liste aracının yanıtı `sayfa`lara bölünür: her sayfa sığdığı kadar ögedir, bölünme yalnız listeye bağlıdır. İstenen sayfa yoksa `null` (çağıran girdi hatası yazar).
 */
export function listeSayfasi(zarf: Zarf, sayfa: number): Zarf | null {
  if (zarf.durum !== "sonuc_var") return zarf;
  if (boy(zarf) <= ARAC_YANITI_AZAMI) return sayfa === 1 ? zarf : null;
  const hepsi = zarf.sonuclar.length;
  let bas = 0;
  for (let k = 1; ; k++) {
    const kalan: Zarf = { ...zarf, sonuclar: zarf.sonuclar.slice(bas) };
    const son = bas + listeyiSigdir(kalan, () => "", undefined, ARAC_YANITI_HEDEFI).sonuclar.length;
    if (k === sayfa) {
      if (bas === 0 && son === hepsi) return zarf;
      const devam = son < hepsi ? `; kalan ${hepsi - son} öge için aynı çağrıyı sayfa=${k + 1} ile yineleyin` : " (son sayfa)";
      return ekle(
        { ...zarf, sonuclar: zarf.sonuclar.slice(bas, son), uyari: son < hepsi ? [...new Set([...zarf.uyari, "yanit_kirpildi"])] : zarf.uyari },
        [`yanıt boyu sınırı: ${hepsi} ögenin ${bas + 1}–${son}. ögeleri verildi${devam}`],
      );
    }
    if (son >= hepsi) return null;
    bas = son;
  }
}
