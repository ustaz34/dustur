// Boş dönen `karar_ara`nın notları: 0 sonuç «böyle bir karar yok» diye okunmasın. Ayrı dosyadadır: `aday.ts` `federasyon.ts`i içe aktarır, o da bunu ancak arama boş dönünce yükler.

import type { ArsivBaglami } from "../arsiv/baglam";
import { arsivArandiMi, METIN_SICAKTA_NOTU, SOGUK_SUZGEC_UYARISI } from "../arsiv/karar-kolu";
import { OKUMA_KOTASI_UYARISI } from "../arsiv/okuma-kotasi";
import { numaraAyir } from "../atif-ayikla";
import { daireCoz } from "../daire-normal";
import { YARGITAY_SITESI_NOTU, type KararAraGirdisi } from "../federasyon";
import { VARSAYILAN_ALANLAR, VARSAYILAN_DUZEYLER } from "../karar-sabitleri";
import { YAYIM_GECIKMESI_GUN } from "../kunye-dogrula";
import { SUZGECLE_ARANAMADI } from "../nereden";
import { istanbulZamani } from "../tipler";
import { KAYNAKLAR_ARASI_TEKRAR_NOTU, type ArsivKolu } from "../zarf";
import { arsivinSonGunu, MAHKEMELER } from "./aday";

const gun = (an: number): string => istanbulZamani(an).slice(0, 10);

/** Sorunun baktığı yüksek yargı. `bedesten_turler` verildiyse düzey ve alan yok sayılmıştır, türler söyler. */
function sorulanlar({ bedesten_turler, daire, alan, mahkeme_duzeyi }: KararAraGirdisi): { yargitay: boolean; danistay: boolean } {
  if (bedesten_turler !== undefined) return { yargitay: bedesten_turler.some((t) => t === "YARGITAYKARARI" || t === "KYB"), danistay: bedesten_turler.includes("DANISTAYKARAR") };
  const daireAlani = daireCoz(daire ?? "")?.alan;
  const alanlar: readonly string[] = daireAlani === undefined ? (alan ?? VARSAYILAN_ALANLAR) : [daireAlani];
  const yuksek = (mahkeme_duzeyi ?? VARSAYILAN_DUZEYLER).includes("yuksek_yargi");
  return { yargitay: yuksek && alanlar.some((a) => a !== "idare"), danistay: yuksek && alanlar.includes("idare") };
}

/** Yokluğun kanıtı olmadığını söyleyen sözler: `bos_arama` başta bir kez söyler, öbür notlarda yinelenmez. */
const YOKLUK_SOZU = /(?:[,;] )?(?:bu «karar yok» demek değildir|0 sonuç (?:böyle bir )?karar olmadığını göstermez(?:: )?)/;

/**
 * Boş aramanın bütün notları, asıl söz başta. `ab` ve `kol`: arşiv sorulduysa. `oncekiler`: zarftaki notlar; `bos_arama`nın söylediğini yineleyenler atılır. Arşivin nereye kadar ve nerede arandığı tek nottur.
 * Son günü ancak arşiv gerçekten arandıysa ve soru o günden sonrasını da kapsıyorsa yazılır (`tarih_bit` yoksa bugün; karar numarası verildiyse onun yılının sonu). `nereden: "arsiv"`da son günü ve sorulmayan
 * kaynağı sarmalayıcı yazar (`nereden-zarfi.ts`).
 */
export async function bosAramaNotlari(ab: ArsivBaglami | null, kol: ArsivKolu | null, g: KararAraGirdisi, an: number, oncekiler: readonly string[]): Promise<string[]> {
  const yalnizArsiv = g.nereden === "arsiv";
  const okunamadi = kol !== null && kol.basarisiz !== null;
  // Toplu yüklemede yalnız Yargıtay ve Danıştay var; istinaf ve ilk derece kararı arşive ancak tek tek okununca girer. O yükleme yapılırsa cümle kalkar. Arşive bakılamadıysa «orada olabilir» denmiştir, bu yazılmaz.
  const altDerece = kol !== null && !okunamadi && !kol.uyarilar.includes(OKUMA_KOTASI_UYARISI) && g.mahkeme_duzeyi?.some((d) => d === "istinaf" || d === "ilk_derece") === true;
  const yukluDegil = altDerece ? [`arşivde istinaf ve ilk derece kararları yüklü değil${yalnizArsiv ? "" : ", yalnız canlı kaynağa soruldu"}`] : [];
  if (yalnizArsiv) return [...oncekiler, ...yukluDegil];

  const { yargitay, danistay } = sorulanlar(g);
  const kararYili = numaraAyir(g.karar_no)?.yil;
  const bitis = g.tarih_bit ?? (kararYili === undefined ? gun(an) : `${kararYili}-12-31`);
  const cumleler = [
    "0 sonuç böyle bir karar olmadığını göstermez",
    ...(okunamadi ? ["arşive tam bakılamadı, karar orada olabilir"] : []),
    ...(yargitay && bitis > gun(an - YAYIM_GECIKMESI_GUN * 86_400_000) ? [`kaynak Yargıtay'ın son ${YAYIM_GECIKMESI_GUN / 30} aydaki kararlarını eksik taşır`] : []),
    ...(oncekiler.some((n) => n.includes(YARGITAY_SITESI_NOTU)) ? [YARGITAY_SITESI_NOTU] : []),
    ...((yargitay || danistay) && (g.esas_no !== undefined || g.karar_no !== undefined) ? ["numarası bilinen kararı kunye_dogrula'ya daire, esas ve karar numarasıyla sorun"] : []),
  ];

  const arsivinki: string[] = [];
  if (ab !== null && kol !== null && (yargitay || danistay)) {
    if (kol.uyarilar.includes(SOGUK_SUZGEC_UYARISI)) arsivinki.push(SUZGECLE_ARANAMADI);
    if (!okunamadi && arsivArandiMi(kol.uyarilar, kol.notlar)) {
      const okunan = await Promise.all((["yargitay", "danistay"] as const).map(async (m) => ({ m, son: (m === "yargitay" ? yargitay : danistay) ? await arsivinSonGunu(ab, m) : null })));
      const gunler = okunan.flatMap(({ m, son }) => (son !== null && son < bitis ? [`${MAHKEMELER[m]} kararları ${son}`] : []));
      if (gunler.length > 0) arsivinki.push(`arsiv_sonu: arşivde ${gunler.join(", ")} gününe kadar; sonrası arşivde eksiktir`);
    }
  }
  arsivinki.push(...oncekiler.filter((n) => n === METIN_SICAKTA_NOTU), ...yukluDegil);
  return [
    `bos_arama: ${cumleler.join("; ")}`,
    ...oncekiler.filter((n) => n !== KAYNAKLAR_ARASI_TEKRAR_NOTU && n !== METIN_SICAKTA_NOTU && !n.includes(YARGITAY_SITESI_NOTU)).map((n) => n.replace(YOKLUK_SOZU, "")),
    ...(arsivinki.length === 0 ? [] : [arsivinki.join("; ")]),
  ];
}
