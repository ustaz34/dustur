// Genel kuralın hesabı (5326 m.17/7): her yılın oranı uygulanır ve kuruş HER YIL atılır (sonda değil). Resmî tutarlarla ölçüldü: her yıl kırpma 10/10, sonda kırpma 2/10. Tam sayı aritmetiği (BigInt).

import type { CezaTutariSonucu } from "../tipler";
import { GENEL_KURAL_KANUNU, GOMULU_TUTARLAR, KURAL, KURAL_DISI, ORANLAR, TEBLIGLER } from "./veri";

export type CezaTutariIstegi = { kanun_no?: string | undefined; yil: number; tutar?: number | undefined; tutar_yili?: number | undefined };

type Tutar = CezaTutariSonucu["tutarlar"][number];
type Miktar = { alt: number | null; ust: number | null; tek: number | null };

const yillar = Object.keys(ORANLAR).map(Number);
const ILK_YIL = Math.min(...yillar);
/** Oranı bilinen son yılın ertesi: daha sonraki yılın tutarı hesaplanamaz. */
const SON_HESAPLANAN_YIL = Math.max(...yillar) + 1;

const artir = (tutar: number, baz: number): number => Number((BigInt(tutar) * BigInt(10_000 + baz)) / 10_000n);

function satir(ad: string, ilk: Miktar, tutar_yili: number, yil: number): Tutar {
  const adimlar: Tutar["adimlar"] = [];
  let m = ilk;
  for (let y = tutar_yili; y < yil; y++) {
    const { baz, dayanak } = ORANLAR[y]!;
    const yeni = (x: number | null): number | null => (x === null ? null : artir(x, baz));
    m = { alt: yeni(m.alt), ust: yeni(m.ust), tek: yeni(m.tek) };
    adimlar.push({ oran_yili: y, oran: baz / 100, dayanak, ...m });
  }
  return { ad, ...m, tutar_yili, adimlar };
}

/** Tutar `tutar_yili`ndan `yil` yılına taşınabilir mi; taşınamıyorsa nedeni. */
function engel(ad: string, tutar_yili: number, yil: number): string | null {
  if (yil > SON_HESAPLANAN_YIL) return `${yil} yılı için hesap yapılmadı: oran daha ilan edilmedi ya da bu sürümde yok. Oran tahmin edilmez.`;
  if (tutar_yili < ILK_YIL) return `${ad}: 2005'ten önceki yılların oranı bu sürümde yok, ${tutar_yili} yılındaki tutardan hesap yapılmadı.`;
  if (yil < tutar_yili) return `${ad}: istenen yıl (${yil}) tutarın yılından (${tutar_yili}) önce; geriye hesap yapılmaz.`;
  return null;
}

export function cezaHesapla(i: CezaTutariIstegi): Omit<CezaTutariSonucu, "tip" | "validity_signal" | "bayatlik" | "consensus_signal"> {
  const { kanun_no = null, yil, tutar, tutar_yili } = i;
  const uyarilar: string[] = [];
  const tutarlar: Tutar[] = [];
  const sonuc = (resmi_teblig: CezaTutariSonucu["resmi_teblig"] = null) => ({ kanun_no, yil, resmi_teblig, tutarlar, kural: { ...KURAL }, uyarilar });

  const disi = kanun_no === null ? undefined : KURAL_DISI[kanun_no];
  if (disi !== undefined) {
    uyarilar.push(disi);
    return sonuc();
  }

  const teblig = kanun_no === null ? undefined : TEBLIGLER[yil]?.[kanun_no];
  const tebligli = kanun_no !== null && Object.values(TEBLIGLER).some((t) => kanun_no in t);
  const gomulu = kanun_no === null ? undefined : GOMULU_TUTARLAR[kanun_no];
  const verildi = tutar !== undefined && tutar_yili !== undefined;

  if (teblig !== undefined) {
    uyarilar.push(`${kanun_no} sayılı Kanunun ${yil} yılı tutarları Resmî Gazete tebliğiyle ilan edildi: tutarı resmi_teblig.tr_uri metninden okuyun (mevzuat_getir).${teblig.kapsam === undefined ? "" : ` Tebliğin kapsamı: ${teblig.kapsam}.`}`);
  } else if (tebligli) {
    // Tutar verilmemişse ve yıl hesaplanabiliyorsa yapılacak iş tek cümlededir: önce tebliğ, bulunamazsa hesap.
    const sonra = !verildi && yil <= SON_HESAPLANAN_YIL ? "; bulunamazsa tutar ve tutar_yili yazarak karşılaştırma hesabı isteyin" : "";
    uyarilar.push(
      `${kanun_no} sayılı Kanunun tutarını her yıl bakanlığın ya da kurumun tebliği ilan eder; o yılın tebliği bu sürümde yok, önceki yılın Aralık ayındaki Resmî Gazete'de arayın${sonra}.`,
    );
  } else if (gomulu === undefined && kanun_no !== GENEL_KURAL_KANUNU) {
    if (verildi) uyarilar.push(`Genel kural (5326 m.17/7) uygulandı; ${kanun_no === null ? "kanun_no yazılmadığı için ilgili kanunun" : "bu kanunun"} kendi artırma kuralı olup olmadığına bakılmadı.`);
  }

  for (const g of gomulu ?? []) {
    if (yil < g.yil) {
      uyarilar.push(`${g.ad} ${yil} yılında yoktu (tutarın ilk yılı ${g.yil}).`);
      continue;
    }
    const neden = engel(g.ad, g.yil, yil);
    if (neden === null) tutarlar.push(satir(g.ad, { alt: g.alt, ust: g.ust, tek: null }, g.yil, yil));
    else if (!uyarilar.includes(neden)) uyarilar.push(neden);
  }

  if (verildi) {
    const neden = engel("verilen tutar", tutar_yili, yil);
    if (neden === null) {
      tutarlar.push(satir("verilen tutar", { alt: null, ust: null, tek: tutar }, tutar_yili, yil));
      // Karşılaştırma sözü yalnız gerçekten hesap satırı varken yazılır.
      if (teblig !== undefined) uyarilar.push("Aşağıdaki hesap yalnız karşılaştırma içindir; resmî tebliğ geçerlidir.");
      else if (tebligli) uyarilar.push("Aşağıdaki hesap yalnız karşılaştırma içindir.");
    } else if (!uyarilar.includes(neden)) uyarilar.push(neden);
  } else if (gomulu === undefined && !tebligli) {
    uyarilar.push("Hesap için tutar (kanunda yazan ya da bilinen TL tutarı) ve tutar_yili (o tutarın geçerli olduğu ilk takvim yılı) yazın.");
  }

  return sonuc(
    teblig === undefined
      ? null
      : { ad: teblig.ad ?? `${kanun_no} sayılı Kanun: ${yil} yılı idari para cezası tutarları tebliği${teblig.kapsam === undefined ? "" : ` (${teblig.kapsam})`}`, tr_uri: teblig.tr_uri },
  );
}
