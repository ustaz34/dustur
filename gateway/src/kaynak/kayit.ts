// Adaptör kayıt defteri (Python `adapters-tr/hukuk_tr/kayit.py` karşılığı; `kaydet` ve `Adaptor` yapısı).
//
// Python'da adaptörler `hukuk_tr.adaptorler` entry-point grubundan yüklenirdi; burada bir adaptör dosyası `Adaptor` dışa aktarır ve kaydı
// `adaptorler/index.ts` yapar (`kaydet(...)` satırı). `kaynakCagirAyrintili` (cagir.ts) adaptörü buradan bulur.
//
// Python'dan farklar (tip düzeyinde):
// - `kanarya(istemci, govde)` yoktur: kanarya, manifestin `kanarya.islem` işlemini `kanarya.govde` ile çağırır (cagir.ts). Python adaptörlerinin
//   `kanarya`'sı zaten yalnız bunu yapıyordu (tarih alanlarını çevirip `ara`/`fihrist`'i çağırmak).
// - `tarihAlanlari`: Python `_islem_bilgisi` tarih parametrelerini işlevin ek açıklamalarından (`date`) çıkarırdı; TypeScript'te ek açıklama
//   çalışma zamanında yoktur, adaptör bunu açıkça bildirir (işlem adı → tarih alanı adları).

import type { KaynakIstemcisi } from "./istemci";

/** Bir adaptör işlemi: doğrulanmış gövde nesnesi (JSON; şemaya uyar) → sonuç (`IsciCevabi.sonuc` biçimi). `AdaptorHatasi` fırlatabilir. */
export type AdaptorIslemi = (istemci: KaynakIstemcisi, govde: Record<string, unknown>) => Promise<unknown>;

export type Adaptor = {
  /** Manifest kimliği (`[a-z][a-z0-9_]*`). */
  kimlik: string;
  /** İşlem adı → işlev. Manifestteki her işlemin karşılığı olmalıdır. */
  islemler: Record<string, AdaptorIslemi>;
  /** İşlem adı → `YYYY-AA-GG` metni kabul eden gövde alanları (çağırıcı gerçek takvim tarihi olduklarını denetler: `ayristirma`/`gecersiz_tarih`). */
  tarihAlanlari?: Record<string, readonly string[]>;
  /**
   * Kanarya kaydında DOLU olması beklenen künye alanları (`kanarya-sonucu.ts` alan kaybı denetimi): manifestin `kanarya.govde`'sinden türetilen saf işlev. Adaptörün bilinen iyi
   * bir kayıtta DOLDURDUĞU künye alanlarını bildirir (`daire`, `tr_uri` ...); kaynak bir alanı yeniden adlandırınca bu alanlar uyarısız boşalır ve kanarya `bozuk` olur.
   * `kanarya-alanlari.ts` bunu kaynak kimliğinden bulur. Her adaptörün kümesi kendi kayıtlı çıktısından türetilenle eşit olmalıdır (adaptör testleri `turetilenAlanlar` ile denetler).
   */
  kanaryaAlanlari?: (govde: Readonly<Record<string, unknown>>) => readonly string[];
};

const KIMLIK_KALIBI = /^[a-z][a-z0-9_]*$/;

const adaptorler = new Map<string, Adaptor>();

/**
 * Adaptörü kimliğiyle kaydeder. Aynı nesneyi yeniden kaydetmek zararsızdır; aynı kimlikle başka nesne `Error` fırlatır.
 *
 * @throws Error `Adaptor` yapısına uymuyorsa ya da kimlik başka bir adaptörde kullanılıyorsa.
 */
export function kaydet(a: Adaptor): void {
  if (a === null || typeof a !== "object") throw new Error("adaptör kimlik ve islemler tanımlamalı");
  const { kimlik, islemler, tarihAlanlari } = a;
  if (typeof kimlik !== "string" || !KIMLIK_KALIBI.test(kimlik)) {
    throw new Error(`adaptör kimliği [a-z][a-z0-9_]* olmalı: ${JSON.stringify(kimlik)}`);
  }
  if (
    islemler === null ||
    typeof islemler !== "object" ||
    Array.isArray(islemler) ||
    !Object.values(islemler).every((islev) => typeof islev === "function")
  ) {
    throw new Error(`${kimlik}: islemler ad → işlev nesnesi olmalı`);
  }
  if (tarihAlanlari !== undefined) {
    const gecerli =
      tarihAlanlari !== null &&
      typeof tarihAlanlari === "object" &&
      Object.entries(tarihAlanlari).every(
        ([ad, alanlar]) => Object.hasOwn(islemler, ad) && Array.isArray(alanlar) && alanlar.every((alan) => typeof alan === "string"),
      );
    if (!gecerli) throw new Error(`${kimlik}: tarihAlanlari işlem adı → alan adları listesi olmalı (işlem adları islemler'de olmalı)`);
  }
  if (a.kanaryaAlanlari !== undefined && typeof a.kanaryaAlanlari !== "function") throw new Error(`${kimlik}: kanaryaAlanlari bir işlev olmalı`);
  const mevcut = adaptorler.get(kimlik);
  if (mevcut !== undefined && mevcut !== a) throw new Error(`adaptör kimliği zaten kayıtlı: ${kimlik}`);
  adaptorler.set(kimlik, a);
}

/** Kayıtlı adaptör; yoksa `undefined`. */
export function adaptorBul(kimlik: string): Adaptor | undefined {
  return adaptorler.get(kimlik);
}

/** @internal Yalnız testler: kaydı siler (Python testlerinin `monkeypatch.setattr(kayit, "ADAPTORLER", {})` karşılığı). Silindiyse `true`. */
export function adaptorSil(kimlik: string): boolean {
  return adaptorler.delete(kimlik);
}
