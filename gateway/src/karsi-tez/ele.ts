// Konulu aramada hangi kararın gösterileceği: konunun geçtiği yere göre eleme (docs/olcum/2026-12-26-karsi-gorus-eleme.md). Saf. Etiketleyiciyle aynı ayrı modüldedir (`konu-yeri.ts`), betiği büyütmez: burada
// yalnız tip içe aktarılır.
//
// - Gruplara yalnız konusu mahkemenin kendi sözünde geçen (`konu_alintisi`) Yargıtay dairesi kararı girer. Etiketi hata yüzünden okunamayan karar düşmez.
// - Öbür mahkemelerde etiketin ilgiyi gösterdiği ölçülmedi: onlardan toplam en çok üç karar ayrı bölümlerdedir (genel kurullar `ust_kararlar`da), konusu gerekçenin bir cümlesinde görünenler. Gruplar boş
//   kalsa da başkası eklenmez: ölçülmeyen karar grupların yerini tutmaz.
// - Yazılmayan sayılır, ilgisiz sayılmaz.

import type { Bolum, KarsiTezKarari } from "../tipler";
import type { OkunanKarar } from "./tipler";

/** İlgisi ölçülmeyen kararlardan yazılan, iki bölümün toplamı. */
const OLCULMEYEN_AZAMI = 3;

/** `soz`: yazılmayanlar sayılarıyla, küçük harfle başlar; yoksa `null`. `disinda`: konusu Yargıtay dairesinin kendi sözünün dışında geçenler. `sonuclar`: okunan sonuçları, tür tür. `kimlikler`: kopyalarının kimlikleriyle birlikte. */
export type Gosterilmeyen = { toplam: number; disinda: number; soz: string | null; sonuclar: string; kimlikler: ReadonlySet<string> };
type KararBolumu = Bolum<{ kararlar: KarsiTezKarari[] }>;
/** `ana`: gruplara girecekler; `ust`: `ust_kararlar`a yazılanlar; `neden`: hiçbiri gruplara giremediyse nedeni. */
export type Eleme = { ana: OkunanKarar[]; ust: OkunanKarar[]; neden: string | null; ust_kararlar: KararBolumu; olculmeyen_kararlar: KararBolumu; gosterilmeyen: Gosterilmeyen };

const alintili = (k: OkunanKarar): boolean => k.konu_alintisi != null;
const okundu = (k: OkunanKarar): boolean => k.tur !== "okunamadi";

/** Her sonuç türünden birer karar sırayla öne gelir: az sayıda kararda da farklı sonuçlar görünsün. */
function turleriKaristir(l: readonly OkunanKarar[]): OkunanKarar[] {
  const sayilan = new Map<string, number>();
  const sirali = l.map((k) => {
    const sira = sayilan.get(k.tur) ?? 0;
    sayilan.set(k.tur, sira + 1);
    return { k, sira };
  });
  return sirali.sort((a, b) => a.sira - b.sira).map(({ k }) => k);
}

/** «3 bozma, 1 onama, 2 kararın sonucu okunamadı»: çoktan aza. */
function sonucSayilari(l: readonly OkunanKarar[]): string {
  const sayi = new Map<string, number>();
  for (const k of l) if (okundu(k)) sayi.set(k.tur, (sayi.get(k.tur) ?? 0) + 1);
  const okunamayan = l.filter((k) => !okundu(k)).length;
  return [...[...sayi].sort((a, b) => b[1] - a[1]).map(([tur, n]) => `${n} ${tur}`), ...(okunamayan === 0 ? [] : [`${okunamayan} kararın sonucu okunamadı`])].join(", ");
}

function bolumu(ad: string, secilen: readonly OkunanKarar[], toplam: number): KararBolumu {
  const NEDEN = "ilgisi ölçülmedi: bu mahkemelerin kararlarında konunun gerekçede geçip geçmediği güvenle okunamıyor; yalnız konusu gerekçenin bir cümlesinde görünenler yazılır";
  if (secilen.length === 0) return { durum: "bos", neden: toplam === 0 ? `bu kapsamda metni okunan ${ad} yok` : `metni okunan ${toplam} ${ad} yazılmadı; ${NEDEN}`, veri: null };
  const okunamayan = secilen.filter((k) => !okundu(k)).length;
  return {
    durum: okunamayan > 0 || toplam > secilen.length ? "kismi" : "tamam",
    neden: [NEDEN, ...(toplam > secilen.length ? [`metni okunan ${toplam} ${ad} içinden ${secilen.length} tanesi yazıldı`] : []), ...(okunamayan > 0 ? [`${okunamayan} tanesinin sonucu okunamadı`] : [])].join("; "),
    veri: { kararlar: secilen.map(({ ust: _, ...k }) => k) },
  };
}

/** `okunanlar`: kopyaları birleşmiş, ilk derece dışındaki kararlar. `ibkMi`: içtihadı birleştirme kararı bağlayıcıdır, önce o yazılır; ardından öbür kurullar. */
export function ele(okunanlar: readonly OkunanKarar[], ibkMi: (k: OkunanKarar) => boolean): Eleme {
  const olculen = okunanlar.filter((k) => k.konu_yeri_nedeni == null);
  const ana = olculen.filter((k) => k.konu_yeri === undefined || alintili(k));
  const havuz = okunanlar
    .filter((k) => k.konu_yeri_nedeni != null)
    .sort((a, b) => Number(ibkMi(b)) - Number(ibkMi(a)) || Number(b.ust) - Number(a.ust) || (b.kunye.karar_tarihi ?? "").localeCompare(a.kunye.karar_tarihi ?? ""));
  const secilen = turleriKaristir(havuz.filter((k) => alintili(k) && (k.ust || okundu(k)))).slice(0, OLCULMEYEN_AZAMI);
  const ust = secilen.filter((k) => k.ust);
  const ustSayisi = havuz.filter((k) => k.ust).length;

  const disarida = okunanlar.filter((k) => !ana.includes(k) && !secilen.includes(k));
  const disinda = disarida.filter((k) => k.konu_yeri === "degerlendirme_disinda").length;
  const belirsiz = olculen.length - ana.length - disinda;
  const olculmeyen = havuz.length - secilen.length;
  const nedenler = [
    ...(disinda === 0 ? [] : [`${disinda} Yargıtay dairesi kararında konu yalnız iddiada, dosya geçmişinde ya da aktarılan sözde geçiyor`]),
    ...(belirsiz === 0 ? [] : [`${belirsiz} Yargıtay dairesi kararında konu mahkemenin aktarılabilecek tek bir cümlesinde görülmedi`]),
    ...(olculmeyen === 0 ? [] : [`${olculmeyen} karar ilgisi ölçülmeyen mahkemelerden`]),
  ];
  return {
    ana,
    ust,
    neden: ana.length > 0 || okunanlar.length === 0 ? null : "konusu mahkemenin kendi gerekçesinde geçen Yargıtay dairesi kararı bulunamadı, sonuçlar gruplanamadı",
    ust_kararlar: bolumu("genel kurul ya da içtihadı birleştirme kararı", ust, ustSayisi),
    olculmeyen_kararlar: bolumu("Danıştay, istinaf, Anayasa Mahkemesi ya da dairesi bilinmeyen Yargıtay kararı", secilen.filter((k) => !k.ust), havuz.length - ustSayisi),
    gosterilmeyen: {
      toplam: disarida.length,
      disinda,
      soz: nedenler.length === 0 ? null : `metni okunan ${disarida.length} karar gösterilmedi (${nedenler.join("; ")})`,
      sonuclar: sonucSayilari(disarida),
      kimlikler: new Set(disarida.flatMap((k) => [k.kunye.kimlik, ...k.kunye.es_kimlikler])),
    },
  };
}
