// `mevzuat_ara` konu aramasının `yakin_maddeler` listesi (docs/superpowers/specs/2026-12-24-konu-aramasi-design.md §3–6): konuya yakın OLABİLECEK kanun maddeleri. Eşleşmiş madde değildir, `sonuclar`a dokunmaz.
// Üç yerden dolar: konu sözlüğü, ajanın yazdığı `kanun_dili` ile yapılan ikinci arama, bulunan kanunların konuyla eşleşen öbür maddeleri. Saf: D1 okumaz; ne zaman yazılacağına `mevzuat.ts` `araZarfi` karar verir.

import { GECICI_RE } from "../arsiv/baslik-sirasi";
import { cagrisiYaniltir, kanunNoNormal, maddeAlani } from "../arsiv/madde-yazimi";
import { kanunKunyesiMi, type MevzuatKolu } from "../arsiv/mevzuat-kolu";
import { belgeKimligi } from "../arsiv/sicak-depo";
import { hukmuKalmamis, kenarBasligi } from "../kenar-basliklari";
import { sozlukEslestir } from "../konu-sozlugu";
import type { MevzuatKunye, Sonuc, YakinMadde } from "../tipler";
import { kanunUri } from "../tr-uri";

export const YAKIN_NOTU = "Konuya yakın olabilecek maddeler; mevzuat_getir ile açmadan dayanak göstermeyin.";
export const YENIDEN_ARAMA_NOTU = "Doğru madde yoksa konunun kanundaki adıyla yeniden arayın.";

/** Bir koldan bakılan kanun sayısı. */
const KANUN_AZAMI = 3;
/** `kanun_dili`: kanun başına en çok madde, kanunun koldaki sırasıyla. */
const DIL_MADDE_AZAMI: readonly number[] = [3, 1, 1];
/** Kanunun konuyla en iyi eşleşen bu kadar maddesinden yanıtta olmayanlar yazılır. */
const KANUN_ICI_MADDE_AZAMI = 10;

const kanunlari = (kol: MevzuatKolu | null): MevzuatKunye[] =>
  (kol?.ogeler ?? []).filter((o): o is MevzuatKunye => o.tip === "mevzuat" && kanunKunyesiMi(o)).slice(0, KANUN_AZAMI);

/** Geçici, numarasız (`mevzuat_getir` açamaz) ya da hükmü kalmamış madde ve numarasıyla çağrısı başka bir kanunu açan kanun önerilmez. */
const onerilir = (k: MevzuatKunye, maddeNo: string): boolean => !cagrisiYaniltir(k) && !GECICI_RE.test(maddeNo) && /[0-9]/.test(maddeNo) && !hukmuKalmamis(k.kimlik, maddeNo);

/** Maddenin yeri ve kenar başlığı; adresi yoksa `mevzuat_getir`in `mevzuat_no` ve `madde` alanlarıyla açılır. */
function yer(kimlik: string, kanun: string, maddeNo: string, trUri: string | null): { tr_uri: string; baslik?: string } | { kanun: string; madde: string; baslik?: string } {
  const baslik = kenarBasligi(kimlik, maddeNo);
  return { ...(trUri === null ? { kanun: kanunNoNormal(kanun), madde: maddeAlani(maddeNo) } : { tr_uri: trUri }), ...(baslik === null ? {} : { baslik }) };
}

/**
 * `kol`: konunun kendi araması; `dilKolu`: `kanun_dili` araması. Sıra `sozluk`, `kanun_dili`, `kanun_ici`; `sonuclar`da eşleşen ya da listenin üstünde duran madde yeniden yazılmaz, yerine sıradaki alınmaz. Kanunu haritada
 * (`MevzuatKolu.kanunIci`) olmayan kayıt (kenar başlığıyla ya da anlam aramasıyla öne çıkmıştır) atlanır.
 */
export function yakinMaddeler(g: { ifade: string; sonuclar: readonly Sonuc[]; kol: MevzuatKolu | null; dilKolu: MevzuatKolu | null }): YakinMadde[] {
  const gorulen = new Set<string>();
  /** Kanun hem adresiyle hem künye kimliğiyle tanınır: canlı künyenin adresi, arşivinkinin aynı kimliği olmayabilir. */
  const ilkKez = (kanun: readonly (string | null)[], maddeNo: string): boolean => {
    const anahtarlar = kanun.filter((k) => k !== null).map((k) => `${k} ${maddeNo}`);
    const yeni = !anahtarlar.some((a) => gorulen.has(a));
    for (const a of anahtarlar) gorulen.add(a);
    return yeni;
  };
  for (const s of g.sonuclar) if (s.tip === "mevzuat") for (const m of s.eslesen_maddeler ?? []) ilkKez([s.tr_uri, s.kimlik], m.madde_no);

  const sozluk = sozlukEslestir(g.ifade)
    .filter((m) => ilkKez([m.tr_uri === null ? null : kanunUri(m.kanun), m.kimlik], m.madde_no))
    .map((m): YakinMadde => ({ neden: "sozluk", soz: m.soz, ...yer(m.kimlik, m.kanun, m.madde_no, m.tr_uri) }));

  const dil = kanunlari(g.dilKolu).flatMap((k, i) =>
    (k.eslesen_maddeler ?? [])
      .filter((m) => onerilir(k, m.madde_no))
      .slice(0, DIL_MADDE_AZAMI[i])
      .filter((m) => ilkKez([belgeKimligi(k), k.kimlik], m.madde_no))
      .map((m): YakinMadde => ({ neden: "kanun_dili", ...yer(k.kimlik, k.mevzuat_no, m.madde_no, m.tr_uri) })),
  );

  const ici = kanunlari(g.kol).flatMap((k): YakinMadde[] => {
    const maddeler = (g.kol?.kanunIci?.get(belgeKimligi(k)) ?? [])
      .filter((no) => onerilir(k, no))
      .slice(0, KANUN_ICI_MADDE_AZAMI)
      .filter((no) => ilkKez([belgeKimligi(k), k.kimlik], no))
      .map((no) => [maddeAlani(no), kenarBasligi(k.kimlik, no)].filter((s) => s !== null).join(" "));
    return maddeler.length === 0 ? [] : [{ neden: "kanun_ici", kanun: kanunNoNormal(k.mevzuat_no), maddeler: maddeler.join("; ") }];
  });
  return [...sozluk, ...dil, ...ici];
}
