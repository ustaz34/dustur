// Gömülü süre kataloğundan sayılacak süreyi ve ceza yolunu bulur (tasarım §4.2, Karar 2 ve 9). Saftır: ağ, D1 ve saat yok.

import type { Dayanak, Katalog } from "../uyum/tipler";
import type { CezaYolu, Gun, HesapSuresi, KaynakliUzunluk, SayiKaynagi, SureKatalogu, SureKaydi, SureSecenegi } from "./tipler";

const BIRIMLER: readonly string[] = ["gun", "is_gunu", "hafta", "ay"] satisfies KaynakliUzunluk["birim"][];

export type CozulmusSure = SureKaydi & {
  /** 1–7'de sayı uyum kuralından. */
  uzunluk: KaynakliUzunluk;
  /** Yalnız `kvkk_kurula_sikayet`: başvuru gününden sayılan üst sınır. */
  ikinci_uzunluk: KaynakliUzunluk | null;
  /** Sürenin dayanaklarının en eski doğrulama günü (1–7'de uyum kuralınınkiler dâhil; sayım ve tatil maddeleri hariç). Biri doğrulanmamışsa `null`. */
  dogrulama_tarihi: Gun | null;
};

/** En eski doğrulama günü; doğrulanmamış (günü ya da izi boş) dayanak varsa `null`. */
export function enEskiDogrulama(dayanaklar: readonly Dayanak[]): Gun | null {
  const gunler = dayanaklar.map((d) => (d.metin_sha256 === null ? null : d.dogrulama_tarihi));
  return gunler.includes(null) ? null : (gunler.toSorted()[0] ?? null);
}

/** Sayının uyum kuralındaki değeri. Kural yayında değilse ya da sayı okunamıyorsa `null`: tahmin edilmez. */
function kuraldanOku(kurallar: Katalog, { kural, parametre, tr_uri }: SayiKaynagi): { uzunluk: KaynakliUzunluk; dayanaklar: Dayanak[] } | null {
  const kayit = kurallar.kurallar.find((k) => k.kimlik === kural);
  const sayi = kayit?.parametreler.find((p) => p.ad === parametre);
  if (kayit?.durum !== "ajan_incelemeli" || sayi === undefined) return null;
  const { deger, birim } = sayi;
  if (typeof deger !== "number" || !Number.isInteger(deger) || deger < 1 || birim === null || !BIRIMLER.includes(birim)) return null;
  return { uzunluk: { deger, birim: birim as KaynakliUzunluk["birim"], tr_uri }, dayanaklar: kayit.dayanaklar };
}

/**
 * Sürenin sayılacak hâli; yayında değilse `null` (`kural_yayinda_degil`). Yayında olmak katalogda bulunmaktır: dosyanın `durum`una bakılmaz, onu derleyici denetler (`scripts/sureler.mjs`).
 * Bağlı uyum kuralının `durum`una ise burada bakılır: kural sonradan taslağa inerse süre kendiliğinden susar.
 */
export function sureCoz(k: SureKatalogu, kurallar: Katalog, sure: HesapSuresi): CozulmusSure | null {
  const kayit = k.sureler.find((s) => s.sure === sure);
  if (kayit === undefined) return null;
  const birinci = kayit.sayi_kaynagi && kuraldanOku(kurallar, kayit.sayi_kaynagi);
  const ikinci = kayit.ikinci_sinir && kuraldanOku(kurallar, kayit.ikinci_sinir);
  if (birinci === null || ikinci === null) return null;
  const uzunluk = birinci?.uzunluk ?? kayit.uzunluk;
  if (uzunluk === undefined) return null;
  const dayanaklar = [...new Set([...(birinci?.dayanaklar ?? []), ...(ikinci?.dayanaklar ?? []), ...kayit.dayanaklar])];
  return { ...kayit, uzunluk, ikinci_uzunluk: ikinci?.uzunluk ?? null, dayanaklar, dogrulama_tarihi: enEskiDogrulama(dayanaklar) };
}

/** Başvuru süresi ayrı dosyada yazan iki kanun; ceza yolları listesine bakılmadan bilinir. */
const KENDI_DAVA_SURESI: Readonly<Record<string, HesapSuresi>> = { "6698": "kvkk_cezasina_dava", "6502": "tuketici_cezasina_dava" };

/** Yalnız tek kanunun cezası için olan sürede (8 ve 9) o kanunun numarası; öbürlerinde `undefined`. */
export const kendiKanunu = (sure: SureSecenegi): string | undefined => Object.keys(KENDI_DAVA_SURESI).find((no) => KENDI_DAVA_SURESI[no] === sure);

/** `satir`: kanunun listedeki satırı; `madde` ve `not` yanıtta gösterilir. Listede değilse `null`. */
export type CezaYoluSonucu = { sure: HesapSuresi; satir: CezaYolu | null } | { neden: "kanun_bilinmiyor" | "baska_yol_var" | "kural_yayinda_degil"; satir: CezaYolu | null };

/**
 * İdari para cezasının sayılacak süresi. `yol`: başvuru ya da dava süresi; `odeme`: indirimli ödeme süresi. İzin listesidir (Karar 9): listede olmayan kanunda hesap yoktur, genel süre varsayılmaz.
 * Liste hiç yoksa (`ceza-yollari` yayında değil) kanunun taranmadığı söylenemez: `kural_yayinda_degil`.
 */
export function cezaYolu(k: SureKatalogu, kanun_no: string, soru: "yol" | "odeme"): CezaYoluSonucu {
  const satir = k.ceza_yollari.find((c) => c.kanun_no === kanun_no) ?? null;
  const kendiSuresi = soru === "yol" && Object.hasOwn(KENDI_DAVA_SURESI, kanun_no) ? KENDI_DAVA_SURESI[kanun_no] : undefined;
  if (kendiSuresi !== undefined) return { sure: kendiSuresi, satir };
  if (satir === null) return { neden: k.ceza_yollari.length === 0 ? "kural_yayinda_degil" : "kanun_bilinmiyor", satir };
  switch (satir[soru]) {
    case "genel":
      return { sure: soru === "yol" ? "kabahat_cezasina_basvuru" : "ceza_indirimli_odeme", satir };
    case "baska":
    case "kendi":
      return { neden: "baska_yol_var", satir };
    default:
      return { neden: "kanun_bilinmiyor", satir };
  }
}
