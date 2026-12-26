// Tetik dili değerlendiricisi (spec §5.2): üç değerli (Kleene) mantık. Saf modül: ağ yok, ortam yok, günlük yok, saat yok.
//
// Değerler: "dogru" | "yanlis" | "bilinmiyor". Profilde alan eksik ya da `"bilinmiyor"` ise o alana bakan yaprak "bilinmiyor" olur; sessizce
// "yanlış"a düşmez (kural `kosullu[]` listesine gider, bkz. motor.ts).
//
//   tum      : bir çocuk yanlış → yanlış; yanlış yok, bilinmiyor var → bilinmiyor; hepsi doğru → doğru
//   herhangi : bir çocuk doğru → doğru; doğru yok, bilinmiyor var → bilinmiyor; hepsi yanlış → yanlış
//   degil    : doğru ↔ yanlış; bilinmiyor kendini korur
//   her_zaman: `{ her_zaman: true }` hiçbir profil alanına bakmaz: HER profilde doğru (profil boş ya da bütün alanlar "bilinmiyor" olsa da); "bilinmiyor" davranışı yoktur,
//              netleştiren alan üretmez ve kapsam hesabına (`tetikAlanlari`, `tetikDegerleri`) alan ya da değer katmaz. Yalnız sabit `true`; başka değer yapı hatasıdır.
//
// `bilinmeyenAlanlar`: sonuç "bilinmiyor" iken, bilinmesi sonucu değiştirebilecek profil alanları (UTF-16 kod birimi sırasıyla sıralı, tekrarsız; alan adları ASCII olduğundan kod noktası sırasıyla aynı).
// Sonuç belirliyse (doğru/yanlış) boştur: başka bir çocuk sonucu zaten belirlemiştir, o alanı sormanın anlamı kalmaz.
//
// Güvenli başarısızlık: tetik yapısı bozuksa (derleyici bunu zaten reddeder; bu savunma katmanıdır) değerlendirme `TypeError` fırlatır; bozuk tetik hiçbir
// zaman sessizce "yanlış" ya da "doğru" sayılmaz. Yapı denetimi profil değerinden bağımsız ve bütün ağaç üzerindedir (kısa devre yok), yani bozuk bir
// tetik hangi profille çağrılırsa çağrılsın aynı şekilde patlar. Hata iletisi yalnız tetiğin kendi anahtarlarını söyler, profil değerini içermez.
//
// Profil tarafı: çağıran profili `ProjeProfili` ile doğrulamıştır. Yine de bir alanın çalışma zamanı türü beklenenle uyuşmuyorsa (ör. sayı alanında dize)
// değer "bilinmiyor" sayılır: ne doğru ne yanlış uydurulur.

import { PROFIL_ALANLARI, SAYISAL_ALANLAR, type ProfilAlani, type ProjeProfili, type Tetik } from "./tipler";

export type TetikSonucu = "dogru" | "yanlis" | "bilinmiyor";
export type TetikDegerlendirmesi = { sonuc: TetikSonucu; bilinmeyenAlanlar: ProfilAlani[] };

const BILINMIYOR = "bilinmiyor";

const PROFIL_ALANI_KUMESI: ReadonlySet<string> = new Set(PROFIL_ALANLARI);
/** Dizi değerli profil alanları (`tipler.ts` `ProjeProfili`); bunlarda eşitlik tanımsızdır, `icinde` kesişim demektir. `test/uyum/tetik-ortak.ts` zod ile tutarlılığı sınar. */
const DIZI_ALANLARI: ReadonlySet<string> = new Set(["kullanici_ulkeleri", "sunucu_ulkeleri", "ticari_ileti", "internet_hizmet_rolleri", "isleme_sartlari"]);
/** `icinde` yazılabilen alanlar (`tipler.ts` `IcindeTetigi`). */
const ICINDE_ALANLARI: ReadonlySet<string> = new Set(["sektor", "aktarim_dayanagi", "isletme_turu", ...DIZI_ALANLARI]);
const SAYISAL_ALAN_KUMESI: ReadonlySet<string> = new Set(SAYISAL_ALANLAR);

// --- profil erişimi ----------------------------------------------------------------------------------------------------

/**
 * Profilin bir alanındaki BİLİNEN değer; alan yoksa, `undefined`/`null` ya da `"bilinmiyor"` ise `undefined`.
 * Yalnız profilin kendi alanları okunur (prototip zinciri değil).
 */
export const bilinenDeger = (p: ProjeProfili, alan: ProfilAlani): unknown => {
  if (!Object.hasOwn(p, alan)) return undefined;
  const deger: unknown = (p as Record<string, unknown>)[alan];
  return deger === undefined || deger === null || deger === BILINMIYOR ? undefined : deger;
};

// --- tetik ağacının çözümü ve yapı denetimi -----------------------------------------------------------------------------

type Dugum =
  | { tur: "tum" | "herhangi"; cocuklar: Dugum[] }
  | { tur: "degil"; cocuk: Dugum }
  | { tur: "her_zaman" }
  | { tur: "esitlik"; alan: ProfilAlani; beklenen: boolean | number | string }
  | { tur: "icinde"; alan: ProfilAlani; liste: readonly unknown[] }
  | { tur: "sayisal"; alan: ProfilAlani; islem: ">=" | "<"; esik: number };

const bozuk = (neden: string): never => {
  throw new TypeError(`Geçersiz tetik düğümü: ${neden}`);
};

const profilAlaniMi = (a: unknown): a is ProfilAlani => typeof a === "string" && PROFIL_ALANI_KUMESI.has(a);

const coz = (t: unknown): Dugum => {
  if (typeof t !== "object" || t === null || Array.isArray(t)) return bozuk("düğüm bir nesne olmalı");
  const dugum = t as Record<string, unknown>;
  const anahtarlar = Object.keys(dugum);

  if (anahtarlar.includes("alan")) {
    if (anahtarlar.length !== 2) return bozuk(`'alan' düğümü tam iki anahtar taşır, bulunan: ${anahtarlar.join(", ")}`);
    const alan = dugum.alan;
    const islem = anahtarlar.find((a) => a !== "alan");
    if (!profilAlaniMi(alan)) return bozuk("'alan' bir profil alanı olmalı");
    if (islem === "icinde") {
      if (!ICINDE_ALANLARI.has(alan)) return bozuk(`'${alan}' alanında 'icinde' yazılamaz`);
      const liste = dugum.icinde;
      if (!Array.isArray(liste) || liste.length === 0) return bozuk("'icinde' boş olmayan bir liste olmalı");
      return { tur: "icinde", alan, liste };
    }
    if (islem === ">=" || islem === "<") {
      if (!SAYISAL_ALAN_KUMESI.has(alan)) return bozuk(`'${alan}' alanında '${islem}' yazılamaz`);
      const esik = dugum[islem];
      if (typeof esik !== "number" || !Number.isFinite(esik)) return bozuk(`'${islem}' sonlu bir sayı olmalı`);
      return { tur: "sayisal", alan, islem, esik };
    }
    return bozuk(`'alan' düğümünde bilinmeyen işlem: ${String(islem)}`);
  }

  if (anahtarlar.length !== 1) return bozuk(`tek anahtar bekleniyordu, bulunan: ${anahtarlar.join(", ") || "(yok)"}`);
  const anahtar = anahtarlar[0]!;
  const deger = dugum[anahtar];

  switch (anahtar) {
    case "tum":
    case "herhangi": {
      if (!Array.isArray(deger) || deger.length === 0) return bozuk(`'${anahtar}' boş olmayan bir liste olmalı`);
      return { tur: anahtar, cocuklar: deger.map(coz) };
    }
    case "degil":
      return { tur: "degil", cocuk: coz(deger) };
    case "her_zaman":
      if (deger !== true) return bozuk("'her_zaman' yalnız sabit true olabilir");
      return { tur: "her_zaman" };
    default: {
      if (!profilAlaniMi(anahtar)) return bozuk(`bilinmeyen anahtar: ${anahtar}`);
      if (DIZI_ALANLARI.has(anahtar)) return bozuk(`'${anahtar}' dizi alanıdır; eşitlik yerine 'icinde' kullanılır`);
      if (typeof deger === "number" ? !Number.isFinite(deger) : typeof deger !== "boolean" && typeof deger !== "string") {
        return bozuk(`'${anahtar}' için eşitlik değeri bir doğruluk değeri, sonlu sayı ya da dize olmalı`);
      }
      return { tur: "esitlik", alan: anahtar, beklenen: deger as boolean | number | string };
    }
  }
};

// --- değerlendirme -----------------------------------------------------------------------------------------------------

type Ic = { sonuc: TetikSonucu; alanlar: readonly ProfilAlani[] };

const DOGRU: Ic = { sonuc: "dogru", alanlar: [] };
const YANLIS: Ic = { sonuc: "yanlis", alanlar: [] };
const bilinmiyor = (alan: ProfilAlani): Ic => ({ sonuc: "bilinmiyor", alanlar: [alan] });
const mantiksal = (b: boolean): Ic => (b ? DOGRU : YANLIS);

/** `baskin`: sonucu tek başına belirleyen çocuk değeri (tum için yanlış, herhangi için doğru); `bos`: hiçbir çocuk baskın ya da belirsiz değilse sonuç. */
const birlestir = (cocuklar: readonly Ic[], baskin: "dogru" | "yanlis", bos: Ic): Ic => {
  if (cocuklar.some((c) => c.sonuc === baskin)) return baskin === "dogru" ? DOGRU : YANLIS;
  const belirsizler = cocuklar.filter((c) => c.sonuc === "bilinmiyor");
  if (belirsizler.length > 0) return { sonuc: "bilinmiyor", alanlar: belirsizler.flatMap((c) => c.alanlar) };
  return bos;
};

const hesapla = (d: Dugum, p: ProjeProfili): Ic => {
  switch (d.tur) {
    case "tum":
      return birlestir(d.cocuklar.map((c) => hesapla(c, p)), "yanlis", DOGRU);
    case "herhangi":
      return birlestir(d.cocuklar.map((c) => hesapla(c, p)), "dogru", YANLIS);
    case "degil": {
      const c = hesapla(d.cocuk, p);
      return c.sonuc === "bilinmiyor" ? c : mantiksal(c.sonuc === "yanlis");
    }
    case "her_zaman":
      return DOGRU;
    case "esitlik": {
      const v = bilinenDeger(p, d.alan);
      if (typeof v !== typeof d.beklenen || (typeof v === "number" && !Number.isFinite(v))) return bilinmiyor(d.alan);
      return mantiksal(v === d.beklenen);
    }
    case "icinde": {
      const v = bilinenDeger(p, d.alan);
      if (DIZI_ALANLARI.has(d.alan)) {
        if (!Array.isArray(v)) return bilinmiyor(d.alan);
        return mantiksal(v.some((x: unknown) => d.liste.includes(x)));
      }
      if (typeof v !== "string") return bilinmiyor(d.alan);
      return mantiksal(d.liste.includes(v));
    }
    case "sayisal": {
      const v = bilinenDeger(p, d.alan);
      if (typeof v !== "number" || !Number.isFinite(v)) return bilinmiyor(d.alan);
      return mantiksal(d.islem === ">=" ? v >= d.esik : v < d.esik);
    }
  }
};

const sirali = (alanlar: Iterable<ProfilAlani>): ProfilAlani[] => [...new Set(alanlar)].sort();

export function tetikDegerlendir(t: Tetik, p: ProjeProfili): TetikDegerlendirmesi {
  const sonuc = hesapla(coz(t), p);
  return { sonuc: sonuc.sonuc, bilinmeyenAlanlar: sonuc.sonuc === "bilinmiyor" ? sirali(sonuc.alanlar) : [] };
}

// --- tetikte geçen alanlar -----------------------------------------------------------------------------------------------

const topla = (d: Dugum, hedef: Set<ProfilAlani>): void => {
  switch (d.tur) {
    case "tum":
    case "herhangi":
      for (const c of d.cocuklar) topla(c, hedef);
      return;
    case "degil":
      topla(d.cocuk, hedef);
      return;
    case "her_zaman":
      return; // hiçbir profil alanına bakmaz
    default:
      hedef.add(d.alan);
  }
};

/** `olumlu`: düğüm çift sayıda `degil` altında (değer kuralı TETİKLEYEN koşulun parçası). Tek sayıda `degil` altındaki değer toplanmaz. */
const toplaDegerler = (d: Dugum, hedef: Set<string>, olumlu: boolean): void => {
  switch (d.tur) {
    case "tum":
    case "herhangi":
      for (const c of d.cocuklar) toplaDegerler(c, hedef, olumlu);
      return;
    case "degil":
      toplaDegerler(d.cocuk, hedef, !olumlu);
      return;
    case "esitlik":
      if (olumlu) hedef.add(`${d.alan}=${String(d.beklenen)}`);
      return;
    case "icinde":
      if (olumlu) for (const x of d.liste) hedef.add(`${d.alan}=${String(x)}`);
      return;
    default:
      return; // sayısal eşik ve her_zaman bir "değer" değildir
  }
};

/**
 * Tetiği SAĞLAYAN koşulların (alan, değer) çiftleri, `alan=değer` dizgeleri olarak (eşitlik ve `icinde` değerleri). Tek sayıda `degil` altında geçen değer SAYILMAZ:
 * `degil{aktarim_dayanagi: taahhutname}` taahhütname DIŞINDAKİ her yolda tetiklenir ve taahhütnameyi KAPSAMAZ (kuralın metni o yol için yazılmamıştır).
 * "Bu profil değeri için katalogda kural var mı" sorusunun cevabıdır (kapsamda kural yok notu). Yapı bozuksa `tetikDegerlendir` gibi `TypeError` fırlatır.
 */
export function tetikDegerleri(t: Tetik): Set<string> {
  const degerler = new Set<string>();
  toplaDegerler(coz(t), degerler, true);
  return degerler;
}

/** Tetikte adı geçen profil alanları (sıralı, tekrarsız). Kapsam dışı alan hesabında kullanılır. Yapı bozuksa `tetikDegerlendir` gibi `TypeError` fırlatır. */
export function tetikAlanlari(t: Tetik): ProfilAlani[] {
  const alanlar = new Set<ProfilAlani>();
  topla(coz(t), alanlar);
  return sirali(alanlar);
}
