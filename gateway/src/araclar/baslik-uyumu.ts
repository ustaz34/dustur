// Başlık listesinde konu araması. Sözün ağırlığı okunan başlıklardaki seyrekliğindendir (sözlük değil): yalnız bir-iki başlıkta geçen ad, «banka» gibi her yerde geçen sözden ağır basar. Hiçbir başlıkta geçmeyen söz
// sayılmaz (`yok`). Bütün sözleri taşıyanlar öndedir; bunlar azsa (`AZ_TAM`) ya da yoksa en ayırt edici sözü taşıyanlar ve bir sözü eksik tutanlar ağırlık sırasıyla eklenir; en çok `GEVSEK_AZAMI`. Sitenin
// araması olmayan listeler içindir. `tcmb` aynı ağırlığı kendi sıralamasında kullanır (`tcmb.ts`).
//
// Anlam puanı verilirse (`baslik-anlami.ts`) ve tam eşleşen azsa: tam eşleşenler öndedir, kalanı söz sırasıyla anlam sırasının birleşimidir (RRF).

import { basligaUyanlar } from "./kurum-liste";

const GEVSEK_AZAMI = 20;
export const AZ_TAM = 5;
/** RRF sabiti: 29 Aralık 2026'da bilinen beş kümede 20 ve 60 kıyaslandı. */
const RRF_K = 20;
/** Hiçbir söz başlıkta geçmiyorsa sıra yalnız anlamdandır: benzerlik eşiği olmadığı için az belge verilir. */
const YALNIZ_ANLAM_AZAMI = 5;
/** Günü yazmayan belge yürürlükteki düzenlemedir: eşit puanda eski kararların ardında kalmaz. */
const GUNSUZ = "9999";
/** `gecen` başlıkta geçen sözün ağırlığı. */
export const sozAgirligi = (gecen: number, toplam: number): number => Math.log(1 + toplam / gecen);
/**
 * `ek`: tam eşleşenlerin arkasına eklenen yakın belge sayısı. `yalnizMulga`: sözlerin hepsi yalnız mülga belgede geçti; değer, notun devamıdır (yakın belge yoksa boş). `yok`: hiçbir başlıkta geçmeyen sözler.
 * `belirsiz`: ilk sıraya konan belge en ayırt edici sözü ya da sözlerin yarısını taşımıyor. `dar`: tam eşleşen az, anlam puanı sırayı değiştirebilir. `sozIlk`: anlam katıldıysa yalnız söze göre ilk belge
 * (uyarı ona göredir; hiçbir söz geçmiyorsa `null`).
 */
type Uyum<T> = { uyan: T[]; tam: boolean; yok: string[]; belirsiz: (ilk: T) => boolean; dar?: boolean; sozIlk?: T | null; ek?: { tam: number; yakin: number }; yalnizMulga?: string };

/** `gun`: belgenin günü (`YYYY-AA-GG`, yoksa boş). `mulga` verilirse ve tam eşleşenlerin hepsi mülgaysa, yürürlükteki yakın belgeler öne alınır: güncel metnin başlığı değişmiş olabilir. Sorgu mülga metni arıyorsa verilmez. */
export function enYakinlar<T>(satirlar: readonly T[], sozler: readonly string[], oku: (s: T) => string, gun: (s: T) => string, mulga?: (s: T) => boolean, anlam?: (s: T) => number): Uyum<T> {
  if (sozler.length === 0) return { uyan: [...satirlar], tam: true, yok: [], belirsiz: () => false };
  const bulunan = sozler.map((soz) => ({ soz, satirlar: new Set(basligaUyanlar(satirlar, soz, oku)) }));
  const gecen = bulunan.filter((b) => b.satirlar.size > 0);
  const yok = bulunan.filter((b) => b.satirlar.size === 0).map((b) => b.soz);
  const sayi = (s: T): number => gecen.filter((b) => b.satirlar.has(s)).length;
  const puan = (s: T): number => gecen.reduce((t, b) => t + (b.satirlar.has(s) ? sozAgirligi(b.satirlar.size, satirlar.length) : 0), 0);
  const enAz = Math.min(...gecen.map((b) => b.satirlar.size));
  const nadir = (s: T): boolean => gecen.some((b) => b.satirlar.size === enAz && b.satirlar.has(s));
  const belirsiz = (ilk: T): boolean => !nadir(ilk) || sayi(ilk) * 2 < sozler.length;
  const sonuc = (uyan: T[], tam: boolean, ek: Partial<Uyum<T>> = {}): Uyum<T> => ({ uyan, tam, yok, belirsiz, ...ek });

  const hepsi = gecen.length === 0 ? [] : satirlar.filter((s) => sayi(s) === gecen.length);
  if (mulga !== undefined && hepsi.length > 0 && hepsi.every(mulga)) {
    const yururlukte = satirlar.filter((s) => !mulga(s));
    const yakin = enYakinlar(yururlukte, sozler, oku, gun, undefined, anlam).uyan.slice(0, GEVSEK_AZAMI - Math.min(hepsi.length, GEVSEK_AZAMI / 2));
    return sonuc([...yakin, ...hepsi].slice(0, GEVSEK_AZAMI), false, { dar: true, yalnizMulga: yakin.length > 0 ? "; yürürlükteki yakın belgeler de verildi" : "" });
  }
  // Sözlerden biri hiçbir başlıkta yoksa kalanların hepsini taşıyan belge de tam eşleşme değildir.
  const tam = yok.length > 0 ? [] : hepsi;
  const sirala = (x: readonly T[], p: (s: T) => number): T[] => [...x].sort((u, v) => p(v) - p(u) || (gun(v) || GUNSUZ).localeCompare(gun(u) || GUNSUZ));
  const dar = tam.length <= AZ_TAM;
  if (anlam !== undefined && dar) {
    const tamlar = new Set(tam);
    const sozSira = [...tam, ...sirala(satirlar.filter((s) => !tamlar.has(s) && sayi(s) > 0), puan)];
    const rr = new Map<T, number>();
    for (const liste of [sozSira, sirala(satirlar, anlam)]) liste.forEach((s, i) => rr.set(s, (rr.get(s) ?? 0) + 1 / (RRF_K + i)));
    const uyan = [...tam, ...sirala(satirlar.filter((s) => !tamlar.has(s)), (s) => rr.get(s) ?? 0)].slice(0, sozSira.length === 0 ? YALNIZ_ANLAM_AZAMI : GEVSEK_AZAMI);
    return sonuc(uyan, tam.length > 0, { dar, sozIlk: sozSira[0] ?? null, ...(tam.length === 0 ? {} : { ek: { tam: tam.length, yakin: uyan.length - tam.length } }) });
  }
  if (!dar || (tam.length > 0 && sozler.length < 2)) return sonuc(tam, true, { dar });

  const enCok = tam.length > 0 ? gecen.length : Math.max(0, ...satirlar.map(sayi));
  const tamlar = new Set(tam);
  const yakin = satirlar
    .filter((s) => !tamlar.has(s) && sayi(s) > 0 && (nadir(s) || sayi(s) >= enCok - 1))
    .sort((x, y) => puan(y) - puan(x) || (gun(y) || GUNSUZ).localeCompare(gun(x) || GUNSUZ))
    .slice(0, GEVSEK_AZAMI - tam.length);
  if (tam.length === 0) return sonuc(yakin, false, { dar });
  return yakin.length === 0 ? sonuc(tam, true, { dar }) : sonuc([...tam, ...yakin], false, { dar, ek: { tam: tam.length, yakin: yakin.length } });
}
