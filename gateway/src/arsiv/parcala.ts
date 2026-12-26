// Belge parçalayıcı (Arşiv temeli, Görev 2): mevzuat, karar ve Resmî Gazete metnini tam metin (FTS5) ve vektör dizinleme için parçalara böler.
//
// Saf ve eşzamanlıdır: ağ, depo, saat ve günlük yok. Yalnız HAM metni böler; normalleştirilmiş sütunlar (`normal`, `kok`) başka yerde üretilir (Görev 1).
//
// Çıktı: `{ parcalar: { sira, madde_no, ham }[], kesildi }`.
//   - `sira`: 0'DAN başlar (ilk parça 0), aralıksızdır, belgedeki sırayı izler: 0, 1, 2, ... n-1. D1 `parca(belge_kimlik, sira)` anahtarıdır; kesilen belgede de
//     ilk 2000 parça 0..1999'dur. (Testte sabitlenmiştir: `sira_sifirdan_baslar_ve_araliksiz`.)
//   - `ham`: belge metninin bir dilimidir, iki ucundan boşluktan arındırılmıştır; boş parça üretilmez. Parçalar ÖRTÜŞMEZ ve aralarında metin düşmez:
//     `ham` değerleri sırayla birleştirilip boşluklar atılırsa (belge kesilmediyse) metnin boşluksuz hali elde edilir; kesildiyse onun başı.
//     Birleştirilen paragrafların arasındaki ayraç, kaynak metindeki haliyle kalır (olağan `\n\n` için "\n\n" ile birleştirmeyle aynıdır; `ham` bayt bayt kaynaktır).
//   - `madde_no`: yalnız `mevzuat` için ve madde başlığıyla başlayan parçalar için; öbürlerinde `null`. Biçim: `"1"`, `"5_a"` (5/A), `"53_ç"`, `"ek_2"`, `"gecici_3"`,
//     `"mukerrer_28"`, `"ek_gecici_5"`; numarasız `Geçici Madde` → `"gecici"`; ortak başlıkta (`Madde 6 ilâ 11 –`) ilk numara. Baştaki sıfırlar atılır, harf TÜRKÇE küçültülür
//     (`I` → `ı`, `İ` → `i`: sorgu tarafının `normalMetin` belirteciyle aynı). Uzun maddenin alt parçaları AYNI `madde_no`'yu taşır.
//     Numara yalnız `…/m<n>` adresi parçanın kendi metnini açacaksa yazılır: yürütme maddesinden sonra gelen cetvel, liste ve dipnot ile kanunun kendi sırasına oturmayan düz madde (alıntılanan ya da
//     sona eklenen başka düzenlemenin maddesi, yinelenen numara) ayrı parçadır ve `null` taşır.
//
// Bölme kuralları
//   mevzuat  Madde başlığında bölünür; başlık satırı ve kaynağın onun üstüne yazdığı KENAR BAŞLIĞI maddeye dahildir (`II. Belirlenmesi` / `MADDE 344 - …`): konu aramasında en güçlü ipucu odur ve önceki
//            maddenin parçasında kalsaydı isabet yanlış maddeye giderdi. Hangi satırın kenar başlığı olduğuna `araclar/kenar-basligi.ts` karar verir (`mevzuat_getir` ile aynı kural); tanımadığı satır yerinde kalır.
//            Uzun maddede başlık yalnız ilk alt parçadadır. İlk maddeden önceki metin (künye) `madde_no: null` ile ayrı parçadır.
//            Madde TEMELLİDİR: ardışık küçük maddeler (farklı `madde_no`) birleştirilmez. Hiç madde başlığı yoksa karar gibi paragraflardan bölünür (`madde_no` hep `null`).
//   karar    Boş satırlarla ayrılmış paragraflar ardışık olarak, birleşik boy `PARCA_HEDEF_TOKEN`'ı aşmayana dek tek parçada toplanır (açgözlü). Parça paragraf
//   rg       sınırında biter; bir paragrafın içinde yalnız o paragraf tek başına `PARCA_AZAMI_TOKEN`'ı aşarsa bölünür. Hedeften büyük bir paragraf tek başına
//            bir parçadır (komşusuyla birleşmez). `rg` aynı kuralla bölünür (bir günün Resmî Gazete metninde birden çok belge ve çok sayıda "MADDE 1" başlığı
//            bulunur; bir `madde_no` anlamlı olmazdı).
//   Hepsi    `PARCA_AZAMI_TOKEN`'ı aşan bir madde ya da paragraf alt parçalara bölünür (dengeli boyda; kesim önce boş satırda, yoksa satır sonunda, yoksa boşlukta,
//            yoksa sert; kesilen parçanın en az %75'i korunur; vekil çifti bölünmez).
//
// Tavan: bir belge en çok `BELGE_PARCA_AZAMI` parça verir. Aşılırsa kalan metin parçalanmaz, `kesildi: true` döner (çağıran uyarı yazar).
// Paragraflar hedef boyda toplandığından kararlarda tavan ancak ~6,5–7 M karakterin üstünde dolar (1,25 M karakter
// ~360–380 parça verir); tavana çabuk varan tür madde başına bir parça veren mevzuattır.
//
// Başarım: doğrusal. Paragraf ayraçları `exec` döngüsüyle sırayla bulunur, parçalar `slice`tır (iki ucu elle kırpılır); metnin ikinci bir kopyası kurulmaz.
// Bütün regex'lerde her nicelik hemen ardından gelen sabit bir belirteçle sınırlıdır.
//
// Madde başlığını `araclar/madde-ayikla.ts` tanır (`maddeDizini`): tek madde isteği ile arşiv parçası aynı sınırları görür, ikinci bir kalıp tutulmaz (B5). Tek fark `ciplakSatir`:
// satırın TAMAMI yalnız `Madde 5` ya da `Ek Madde 2` ise (sert kaydırılmış metinde "...bu\nMadde 5\nuyarınca" gibi) sırasına bakılmadan başlık sayılır, sınanmıştır
// (`sert_kaydirilmis_tek_basina_madde_satiri_baslik_sayilir`). Gövde içinde satır başına düşen "Madde 5 uyarınca ..." başlık sayılmaz.
//
// Başlık YALNIZ satır başında, düz metin olarak aranır. Markdown önekli (`**MADDE 1 –**`, `## MADDE 1`) başlık hiç tanınmaz; tek satıra yapıştırılmış metinde
// ("KANUN ... MADDE 1 – ... MADDE 2 – ...") satır başında olmayan başlıklar tanınmaz. Hiç başlık tanınmazsa `mevzuat` paragraf yoluna düşer (`madde_no` hep `null`,
// boyuta göre bölünür; metin yine korunur). ÇAĞIRANLAR (Görev 5 ve 12) kaynak metni parçalamadan önce satırlara ayırıp işaretlemeden arındırmalıdır
// (satır başı normalleştirme); yoksa madde sınırları ve `madde_no` kaybolur.
// Desteklenmeyen başlık biçimleri: önek olmadan küçük harfli `madde 5`, küçük harfli önek (`geçici madde`), NFD ayrık noktalı `İ` (`I` + U+0307; `GEÇİCİ` tek kod noktalı `İ` ister).

import { baslikliOfset } from "../araclar/kenar-basligi";
import { maddeDizini, maddeSiniri, type MaddeBasligi } from "../araclar/madde-ayikla";
import { tokenTahmini } from "../derinlik";
import { pyBosluk } from "../py-bosluk";
import { trKucuk } from "../turkce";

/** Bir parçanın en çok token tahmini (`tokenTahmini`). */
export const PARCA_AZAMI_TOKEN = 2000;
/** Karar ve Resmî Gazete paragraflarının birleştirilerek ulaşıldığı hedef parça boyu (token tahmini). Tavan değildir: hedeften büyük tek paragraf tek başına durur. */
export const PARCA_HEDEF_TOKEN = 1000;
/** Bir belgenin en çok parça sayısı; aşılırsa `kesildi: true`. */
export const BELGE_PARCA_AZAMI = 2000;

export type ParcaTuru = "mevzuat" | "karar" | "rg";
export type Parca = { sira: number; madde_no: string | null; ham: string };
export type ParcalamaSonucu = { parcalar: Parca[]; kesildi: boolean };

/** Kesilen alt parçanın en az bu oranı korunur (kesim noktası geriye bu orana kadar bakar). */
const KESIM_KORUMA_ORANI = 0.75;

/** `tokenTahmini(k) <= azamiToken` koşulunu sağlayan en büyük `k` (tahmin `k` ile azalmayan olduğundan ikili arama). Oran `tokenTahmini`den gelir, burada yinelenmez. */
function enBuyukKarakter(azamiToken: number): number {
  let alt = 0; // tokenTahmini(0) = 0 <= azamiToken
  let ust = azamiToken * 8; // en çok 8 karakter/token varsayımı; gerçek oran daha düşükse sınır kendiliğinden daha küçük bulunur
  while (alt < ust) {
    const orta = Math.ceil((alt + ust) / 2);
    if (tokenTahmini(orta) <= azamiToken) alt = orta;
    else ust = orta - 1;
  }
  return alt;
}

/** Bir parçanın en çok karakteri (UTF-16 kod birimi): `tokenTahmini(PARCA_AZAMI_KARAKTER) <= PARCA_AZAMI_TOKEN` ve bir fazlası değil. */
const PARCA_AZAMI_KARAKTER = enBuyukKarakter(PARCA_AZAMI_TOKEN);
/** Paragrafların birleştirildiği hedef boyun karakter karşılığı (`tokenTahmini(PARCA_HEDEF_KARAKTER) <= PARCA_HEDEF_TOKEN`). */
const PARCA_HEDEF_KARAKTER = enBuyukKarakter(PARCA_HEDEF_TOKEN);

// --- madde başlığı ---------------------------------------------------------------------------------------------------

/** Bir ya da daha çok boş satır (araları boşluklu olabilir): paragraf ayracı. */
const PARAGRAF_AYRACI = "(?:\\r?\\n[^\\S\\r\\n]*){2,}";

const ONEK_ANAHTARI: Readonly<Record<string, string>> = { Ek: "ek", Geçici: "gecici", Mükerrer: "mukerrer", Muvakkat: "muvakkat" };

/** Başlığın `madde_no` anahtarı (bkz. dosya başı). */
function maddeAnahtari(b: MaddeBasligi): string {
  const no = b.araliklar[0]?.ilk;
  const onek = b.onek.split(" ").flatMap((o) => ONEK_ANAHTARI[o] ?? []);
  return [...onek, ...(no === undefined ? [] : [no.sayi]), ...(no === undefined || no.harf === "" ? [] : [trKucuk(no.harf)])].join("_");
}

// --- kesim noktası ---------------------------------------------------------------------------------------------------

const yuksekVekilMi = (kod: number) => kod >= 0xd800 && kod <= 0xdbff;
const dusukVekilMi = (kod: number) => kod >= 0xdc00 && kod <= 0xdfff;

/** `metin[yeniSatir]` (bir `\n`) kendisinden önceki satırın sonudur; o satır boş (yalnız boşluk) mu? `alt`ın altına inilmez. */
function oncekiSatirBosMu(metin: string, yeniSatir: number, alt: number): boolean {
  for (let j = yeniSatir - 1; j >= alt; j--) {
    const kod = metin.charCodeAt(j);
    if (kod === 0x0a) return true;
    if (!pyBosluk(kod)) return false;
  }
  return false;
}

/**
 * `[bas, hedefSon]` aralığında kesim indeksi (parça `[bas, kesim)`): önce boş satırdan, yoksa satır sonundan, yoksa boşluktan sonra; hiçbiri yoksa `hedefSon`da sert
 * kesim. Geriye en çok `KESIM_KORUMA_ORANI` kadar bakılır, yani tarama sınırlıdır (metnin geri kalanına inilmez). `bas < dönüş <= hedefSon`.
 */
function kesimNoktasi(metin: string, bas: number, hedefSon: number): number {
  const enAz = bas + Math.ceil((hedefSon - bas) * KESIM_KORUMA_ORANI);
  let satirSonu = -1;
  let bosluk = -1;
  for (let i = hedefSon; i >= enAz; i--) {
    const kod = metin.charCodeAt(i - 1);
    if (kod === 0x0a) {
      if (oncekiSatirBosMu(metin, i - 1, bas)) return i;
      if (satirSonu < 0) satirSonu = i;
    } else if (bosluk < 0 && pyBosluk(kod)) {
      bosluk = i;
    }
  }
  if (satirSonu >= 0) return satirSonu;
  if (bosluk >= 0) return bosluk;
  return yuksekVekilMi(metin.charCodeAt(hedefSon - 1)) && dusukVekilMi(metin.charCodeAt(hedefSon)) ? hedefSon - 1 : hedefSon;
}

// --- giriş noktası ---------------------------------------------------------------------------------------------------

/**
 * Metni parçalara böler (bkz. dosya başı). Boş ya da yalnız boşluk metin için `{ parcalar: [], kesildi: false }`.
 *
 * @throws RangeError `tur` kayıtsızsa; TypeError `metin` dize değilse (`undefined`/`null` dahil; ikisi de programlama hatasıdır, boş metin sayılmaz).
 */
export function parcala(metin: string, tur: ParcaTuru): ParcalamaSonucu {
  if (tur !== "mevzuat" && tur !== "karar" && tur !== "rg") throw new RangeError(`bilinmeyen tür: ${String(tur)}`);
  const parcalar: Parca[] = [];
  let kesildi = false;
  if (typeof metin !== "string") throw new TypeError("metin dize olmalı");
  if (metin === "") return { parcalar, kesildi };

  /**
   * `[bas, son)` aralığını kırpar, boşsa atar, `PARCA_AZAMI_KARAKTER`den uzunsa dengeli alt parçalara böler ve ekler.
   * `false`: parça tavanı doldu (`kesildi` işaretlendi), çağıran durmalıdır.
   */
  const ekle = (maddeNo: string | null, bas: number, son: number): boolean => {
    for (;;) {
      while (bas < son && pyBosluk(metin.charCodeAt(bas))) bas++;
      while (son > bas && pyBosluk(metin.charCodeAt(son - 1))) son--;
      if (bas >= son) return true;
      let parcaSon = son;
      const kalan = son - bas;
      if (kalan > PARCA_AZAMI_KARAKTER) {
        // Parça sayısı sabit, boyları eşit: "7000 + 7000 + 12 karakter" yerine üç eşit parça.
        const hedef = Math.ceil(kalan / Math.ceil(kalan / PARCA_AZAMI_KARAKTER));
        parcaSon = kesimNoktasi(metin, bas, bas + hedef);
      }
      if (parcalar.length >= BELGE_PARCA_AZAMI) {
        kesildi = true;
        return false;
      }
      let uc = parcaSon;
      while (uc > bas && pyBosluk(metin.charCodeAt(uc - 1))) uc--;
      parcalar.push({ sira: parcalar.length, madde_no: maddeNo, ham: metin.slice(bas, uc) });
      if (parcaSon >= son) return true;
      bas = parcaSon;
    }
  };

  /**
   * Boş satırlarla ayrılmış paragrafları açgözlü toplar (`madde_no` hep `null`): grup `[grupBas, grupSon)` (ilk paragrafın başından sonuncunun sonuna, aradaki
   * ayraçlar kaynak metinde olduğu gibi içeride), sıradaki paragraf eklenince boyu `PARCA_HEDEF_KARAKTER`i aşacaksa grup parça olarak yazılır ve paragraf yeni grubu
   * başlatır. Hedeften büyük bir paragrafla birleşme hiç olmaz (birleşik boy hedefi aşar); o paragraf tek başına gruptur ve gerekirse `ekle` onu böler.
   */
  const paragraflar = (): void => {
    const ayrac = new RegExp(PARAGRAF_AYRACI, "g");
    let grupBas = -1; // -1: grup boş
    let grupSon = -1;
    /** `false`: parça tavanı doldu, durulmalı. */
    const paragrafEkle = (bas: number, son: number): boolean => {
      while (bas < son && pyBosluk(metin.charCodeAt(bas))) bas++;
      while (son > bas && pyBosluk(metin.charCodeAt(son - 1))) son--;
      if (bas >= son) return true;
      if (grupBas >= 0 && son - grupBas > PARCA_HEDEF_KARAKTER) {
        const surdur = ekle(null, grupBas, grupSon);
        grupBas = -1;
        if (!surdur) return false;
      }
      if (grupBas < 0) grupBas = bas;
      grupSon = son;
      return true;
    };
    let bas = 0;
    for (let m = ayrac.exec(metin); m !== null; m = ayrac.exec(metin)) {
      if (!paragrafEkle(bas, m.index)) return;
      bas = m.index + m[0].length;
    }
    if (paragrafEkle(bas, metin.length) && grupBas >= 0) ekle(null, grupBas, grupSon);
  };

  if (tur !== "mevzuat") {
    paragraflar();
    return { parcalar, kesildi };
  }

  const dizin = maddeDizini(metin, true);
  if (dizin.basliklar.length === 0) {
    paragraflar();
    return { parcalar, kesildi };
  }
  const { basliklar } = dizin;
  let yazilan = baslikliOfset(metin, basliklar, 0);
  if (!ekle(null, 0, yazilan)) return { parcalar, kesildi };
  for (const [i, baslik] of basliklar.entries()) {
    const { son, bitis } = maddeSiniri(metin, dizin, i);
    const sonraki = i + 1 < basliklar.length ? baslikliOfset(metin, basliklar, i + 1) : bitis;
    // Yürütme maddesi kendi cümlesinde biter (`son`): noktası unutulmuş cümle biçimce başlığa benzese de sonraki maddenin değildir. Öbür maddeler sonrakinin başlığında biter.
    const maddeSonu = son < bitis ? son : sonraki;
    const kuyrukSonu = Math.max(maddeSonu, sonraki);
    if (!ekle(baslik.siraDisi ? null : maddeAnahtari(baslik), yazilan, maddeSonu) || !ekle(null, maddeSonu, kuyrukSonu)) return { parcalar, kesildi };
    yazilan = kuyrukSonu;
  }
  ekle(null, yazilan, metin.length); // tarama aday sınırında durduysa kalan metin hiçbir maddeye mal edilmez
  return { parcalar, kesildi };
}
