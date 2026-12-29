// PDF sayfasının gövdesi resim mi? (`pdf.ts` sorar; söylenişi `../govde-resim.ts`te.)
//
// ÖLÇÜT iki koşulludur: sayfada az metin vardır (`AZ_METIN_HARF`) VE yazı taşıyabilecek yerde büyük bir resim durur. Yalnız metnin azlığı yetmez: gerçekten kısa belge işaretlenmez. Yalnız resim de yetmez: şekilli ya da
// metin katmanlı taranmış sayfanın metni zaten okunmuştur. Büyük resim ya sayfanın dörtte birini kaplar (tarama; parçalara bölünmüşse toplamı) ya da sütun enindedir: sayfanın en az yarısı genişliğinde, bir satırdan
// yüksek ve antet/alt bilgi şeridinin dışında. Logo, mühür, imza ve karekod dardır; antet ve alt bilgi görselleri şeridin içindedir.
// `herSayfa` istenirse ilk koşul aranmaz: yazısı bol sayfada resimde kalan bir satır bile önemliyse (Reklam Kurulu bülteni, `reklam-bulteni.ts`).
// Örnek (Resmî Gazete, Karar 12142): 118 harf; gövde resimleri sayfa eninin %91'i, yüksekliğinin %9 ve %17'si, toplam kaplama %25; bayrak eninin %17'si.
//
// RESİM ÇÖZÜLMEZ. PDF.js işlem listesini kurarken resimleri de çözer: 300 dpi'lık bir sayfa onlarca MB bellektir, JBIG2 ve CCITT çözücüleri pakette yoktur, o maskeler listeye hiç girmez (12142'nin iki gövde resmi böyledir;
// listede görünen tek resim bayraktır). Belge bu yüzden `RESIM_ALT_SINIRI_PIKSEL` ile açılır: ondan büyük her resim çözülmeden atlanır. Atlanan resmin yeri `cm`den bellidir: resim birim kareye çizilir, `cm` o kareyi
// sayfadaki yerine taşır; ardından hiçbir şey çizilmemişse orada bir resim atlanmıştır. Kütüphane bu davranışı değiştirirse `test/kaynak/pdf-resim.test.ts` kırılır.
//
// BİLİNEN SINIRLAR (`docs/yayin-notlari.md` §2). Kaçan: harfleri eğriye çevrilmiş gövde; belgenin tek resmi sayfa akışına gömülüyse (`BI … EI`); 1000 harften çok metin taşıyan sayfadaki resim (`herSayfa` değilse); dar,
// ince ya da sayfanın dörtte birini bulmayan parçalar; desenle basılan resim; üstüne aynı `cm` içinde yazı ya da küçük resim çizilen büyük resim. Yanlış uyarı: metni tam ama az olan sayfada filigran, antetli zemin,
// büyük kapak logosu; hiçbir şey çizilmeden bırakılan büyük `cm`. PDF.js atladığı resmin izini bırakmaz: üstüne yazılan resim ölçekli yazıyla, çizimsiz `cm` atlanan resimle aynı listeyi verir.
//
// BEDEL: çizim listesi metinden kat kat pahalıdır, okunan metni riske atmamalıdır. Resim nesnesi olmayan PDF'e hiç bakılmaz (`resimNesnesiVarMi`), yalnız az metinli sayfaya bakılır (`herSayfa` değilse), liste
// biriktirilmez ve `ISLEM_AZAMI`de kesilir (≈ 0,3–1 sn; her sayfaya bakılırken sınır dört katıdır). Sayım PDF.js'in işçi kapısındadır (`parcalariDinle`), sayfa nesnesinde değil: PDF.js yalnız saat ilerleyince ara verir,
// Workers'ta saat CPU işi sürerken durur; sayfa nesnesi parçaları ancak bütün liste kurulunca görürdü. Listeye girmeden büyüyen iş sayılamaz: döşeme desenleri bu yüzden kapatılır (`dosemeleriKapat`); milyonlarca noktalı
// tek yol, Type 3 yazı ve örgü gölgeleme açıkta kalır.

import type { getDocumentProxy } from "unpdf";

type PdfBelgesi = Awaited<ReturnType<typeof getDocumentProxy>>;
/** PDF.js'in işlem kodları (`OPS`). */
export type IslemKodlari = Readonly<Record<string, number>>;

/** Belge açılırken PDF.js'e verilir (`maxImageSize`): bu kadar pikselden küçük resim (zemin boyayan tek piksel, küçük simge) yazı taşıyamaz, sayılmaz. */
export const RESIM_ALT_SINIRI_PIKSEL = 64 * 64;
/** Sayfada boşluk dışında bundan az harf varsa «az metin». Dolu bir Resmî Gazete sayfası ≈ 2.900, A4 ≈ 3.800 harf taşır. */
export const AZ_METIN_HARF = 1_000;
/** Resimlerin sayfada kapladığı pay (tarama). */
const KAPLAMA_PAYI = 0.25;
/** Sütun enindeki resim: sayfa enine oranı, en az yüksekliği (sayfa yüksekliğine oranı) ve sayılmayan üst/alt şerit. */
const SUTUN_PAYI = 0.5;
const SATIR_PAYI = 0.02;
const SERIT_PAYI = 0.15;
/** Belgede bu kadar çizim işlemine bakılır. Aşan belgenin az metinli sayfasına «bakılamadı» denir ve eksik sayılır: içeriği metinde değil, çizimdedir. */
const ISLEM_AZAMI = 100_000;
/**
 * Her sayfaya bakılırken sınır. Ölçülen bülten (Reklam Kurulu 374) 147 sayfa, 180.771 işlemdir: öbür sınırla, küçük bir logosu olan öyle bir bülten boşuna eksik sayılırdı.
 * Ek süre (Node): o bültende ≈ 0,4–0,5 sn; sınıra dayanan yapma belgelerde 0,3–1,7 sn.
 */
const ISLEM_AZAMI_HER_SAYFA = 400_000;

const HARF_YA_DA_RAKAM = (b: number | undefined): boolean => b !== undefined && ((b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a));

/** `/ad` adının dosyadaki yerleri (adın bittiği bayt). Akış nesnesinin sözlüğü hep açık yazılır: sıkıştırılmış nesne akışına giremez, şifreleme adlara dokunmaz. */
function* adYerleri(b: Uint8Array, ad: string): Generator<number> {
  const harfler = new TextEncoder().encode(ad);
  for (let i = b.indexOf(0x2f); i !== -1; i = b.indexOf(0x2f, i + 1)) {
    const son = i + 1 + harfler.length;
    if (harfler.every((harf, k) => b[i + 1 + k] === harf) && !HARF_YA_DA_RAKAM(b[son])) yield son;
  }
}

/** Dosyada resim nesnesi (`/Subtype /Image`) var mı? */
export const resimNesnesiVarMi = (b: Uint8Array): boolean => !adYerleri(b, "Image").next().done;

/** Baytların kopyasız `Buffer`ı: `indexOf` sözcük arar. */
export const tampon = (b: Uint8Array): Buffer => Buffer.from(b.buffer, b.byteOffset, b.byteLength);

/**
 * Döşeme desenini (`/PatternType 1`) gölgeleme deseni (`2`) gösterir: PDF.js gölgelemesini bulamaz, deseni boş geçip sayfanın geri kalanını okur. Metin çıkarımı desenlere bakmaz. `b` yerinde değişir.
 * Ardından `endstream` gelen ad sözlükte değil, sıkıştırılmamış bir akışın içindedir (sayfanın yazısı olabilir): dokunulmaz.
 */
export function dosemeleriKapat(b: Uint8Array): void {
  const t = tampon(b);
  let akis = 0; // sıradaki `stream` ya da `endstream`
  for (let i of adYerleri(b, "PatternType")) {
    if (akis !== -1 && akis < i) akis = t.indexOf("stream", i);
    if (b[akis - 1] === 0x64) continue;
    while (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09) i += 1;
    if (b[i] === 0x31 && !HARF_YA_DA_RAKAM(b[i + 1])) b[i] = 0x32;
  }
}

export type Matris = readonly number[];
/** PDF `cm`: önce `ic`, sonra `dis`. */
export function carp([a, b, c, d, e, f]: Matris, ic: ArrayLike<number>): Matris {
  const [a2, b2, c2, d2, e2, f2] = Array.from(ic) as [number, number, number, number, number, number];
  return [a! * a2 + c! * b2, b! * a2 + d! * b2, a! * c2 + c! * d2, b! * c2 + d! * d2, a! * e2 + c! * f2 + e!, b! * e2 + d! * f2 + f!];
}

type Kutu = { sol: number; ust: number; sag: number; alt: number };
/** Birim karenin (resmin çizildiği yer) sayfadaki kutusu; sayfanın dışına taşan yanı kesilir. */
export function kareninKutusu([a, b, c, d, e, f]: Matris, en: number, boy: number): Kutu {
  const x = [e!, a! + e!, c! + e!, a! + c! + e!];
  const y = [f!, b! + f!, d! + f!, b! + d! + f!];
  return { sol: Math.max(0, Math.min(...x)), ust: Math.max(0, Math.min(...y)), sag: Math.min(en, Math.max(...x)), alt: Math.min(boy, Math.max(...y)) };
}

/** Sayfaya bir şey çizen işlemler. Kırpma yolu (`constructPath` + `endPath`) çizim değildir. */
const CIZEN_ISLEMLER = [
  "showText",
  "constructPath",
  "shadingFill",
  "paintImageXObject",
  "paintImageXObjectRepeat",
  "paintImageMaskXObject",
  "paintImageMaskXObjectGroup",
  "paintImageMaskXObjectRepeat",
  "paintInlineImageXObject",
  "paintInlineImageXObjectGroup",
  "paintSolidColorImageMask",
] as const;

export type IslemParcasi = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> };

/** Atlanan resimlerin yerleri: `cm`den (ya da formun `Matrix`inden) sonra, etkisi bitene kadar hiçbir şey çizilmemiştir. Liste parça parça verilir (`isle`). `ilk`: sayfanın görünen hâline (kırpılmış, döndürülmüş) götüren dönüşüm. */
export function atlananResimler(ops: IslemKodlari, ilk: Matris): { isle: (parca: IslemParcasi) => void; yerler: () => Matris[] } {
  const cizen = new Set(CIZEN_ISLEMLER.map((ad) => ops[ad]));
  const yerler: Matris[] = [];
  const yigin: Matris[] = [];
  let yer = ilk;
  let onceki = ilk;
  let cizilmedi = false;
  const bitir = (): void => {
    if (cizilmedi) yerler.push(yer);
    cizilmedi = false;
  };
  const tasi = (matris: ArrayLike<number>): void => {
    const yeni = carp(yer, matris);
    if (cizilmedi && yeni.every((n, i) => Math.abs(n - onceki[i]!) < 0.5)) bitir(); // ters `cm`: `Q`nun işini görür
    onceki = yer;
    yer = yeni;
    cizilmedi = true;
  };
  const isle = ({ fnArray, argsArray }: IslemParcasi): void => {
    for (let i = 0; i < fnArray.length; i += 1) {
      const islem = fnArray[i]!;
      const girdi = argsArray[i] as readonly unknown[] | null;
      if (islem === ops["save"]) yigin.push(yer);
      else if (islem === ops["restore"] || islem === ops["paintFormXObjectEnd"]) {
        bitir();
        yer = yigin.pop() ?? yer;
      } else if (islem === ops["transform"]) tasi(girdi as readonly number[]);
      else if (islem === ops["paintFormXObjectBegin"]) {
        yigin.push(yer);
        const matris = girdi?.[0] as ArrayLike<number> | null | undefined;
        if (matris) tasi(matris);
      } else if (cizen.has(islem) && !(islem === ops["constructPath"] && girdi?.[0] === ops["endPath"])) cizilmedi = false;
    }
  };
  return { isle, yerler: () => (bitir(), yerler) };
}

// Sayfadaki yeri bilinmeyen resimler (DOCX, `docx.ts`): sayılar aynıdır, yer bilinmediği için şerit sayılmaz.

/**
 * Tek resim: sayfada kapladığı pay ve büyük olup olmadığı (sütun eninde ve bir satırdan yüksek ya da sayfanın dörtte birini kaplıyor). Ölçüler aynı birimdedir; `NaN` okunamamıştır, bütün sayfa sayılır.
 */
export function resimPayi(en: number, boy: number, sayfaEni: number, sayfaBoyu: number): { buyuk: boolean; pay: number } {
  const w = (Number.isNaN(en) ? sayfaEni : en) / sayfaEni;
  const h = (Number.isNaN(boy) ? sayfaBoyu : boy) / sayfaBoyu;
  return { buyuk: (w >= SUTUN_PAYI && h >= SATIR_PAYI) || w * h >= KAPLAMA_PAYI, pay: w * h };
}

/**
 * Küçük resimlerin toplamı. PDF'te bir sayfadaki resimlerin alanı toplanır; burada sayfa bilinmez, ilkiyle sonuncusu arasında `AZ_METIN_HARF`ten az yazı olan resimler aynı sayfada sayılır: gövdesi parça parça
 * taranmış sayfada, yan yana ya da alt yazılı görsellerde, tablo hücrelerine dizilmiş parçalarda böyledir. Birkaç logo ya da amblem sayfanın dörtte birini bulmaz.
 */
export class ResimKumesi {
  /** Pencerenin resimleri. Aynı yerdekiler tek kayıttır: en çok `AZ_METIN_HARF` kayıt birikir. */
  #kayitlar: { harf: number; adet: number; pay: number }[] = [];
  #adet = 0;
  #pay = 0;

  /** `harf`: resmin önündeki yazı, boşluksuz; azalmaz. Toplam sayfanın dörtte birini bulduysa küme döner ve kapanır. */
  ekle(pay: number, harf: number): { adet: number; pay: number } | null {
    while (this.#kayitlar.length > 0 && harf - this.#kayitlar[0]!.harf >= AZ_METIN_HARF) {
      const eski = this.#kayitlar.shift()!;
      this.#adet -= eski.adet;
      this.#pay -= eski.pay;
    }
    const son = this.#kayitlar.at(-1);
    if (son?.harf === harf) {
      son.adet++;
      son.pay += pay;
    } else this.#kayitlar.push({ harf, adet: 1, pay });
    this.#adet++;
    this.#pay += pay;
    if (this.#pay < KAPLAMA_PAYI) return null;
    const kume = { adet: this.#adet, pay: this.#pay };
    this.#kayitlar = [];
    this.#adet = 0;
    this.#pay = 0;
    return kume;
  }
}

function buyukResimVarMi(yerler: readonly Matris[], en: number, boy: number): boolean {
  let alan = 0;
  for (const yer of yerler) {
    const k = kareninKutusu(yer, en, boy);
    const [w, h] = [k.sag - k.sol, k.alt - k.ust];
    if (!(w > 0 && h > 0)) continue; // `NaN` da (taşan `cm`)
    if (w >= en * SUTUN_PAYI && h >= boy * SATIR_PAYI && k.alt > boy * SERIT_PAYI && k.ust < boy * (1 - SERIT_PAYI)) return true;
    alan += w * h;
  }
  return alan >= en * boy * KAPLAMA_PAYI;
}

/** PDF.js'in işçi kapısı (`PDFWorker.port`): işçi aynı isolate'tadır, iletiyi göndermek onun çağrısının içinde olur. */
export type IsciKapisi = { postMessage(ileti: unknown, aktarilan?: unknown): void };

/**
 * İşlem listesinin parçalarını `gor`e verir, PDF.js'e içi boş geçirir: liste birikmez. `gor`ün fırlattığı istisna listeyi kuran döngüyü keser.
 *
 * Alıcının boş yeri (`desiredSize`) sınırsız bildirilir: boş parçalara geri basınç gerekmez. Bildirilmeseydi işçi her parçada «yer açıldı» sözü kurardı; kesilen döngü o sözü beklemez, belge kapanınca söz sahipsiz
 * reddedilirdi (`AbortException`).
 */
export function parcalariDinle(kapi: IsciKapisi, gor: (parca: IslemParcasi) => void): void {
  const gonder = kapi.postMessage;
  kapi.postMessage = (ileti, aktarilan) => {
    const { chunk, desiredSize } = ileti as { chunk?: Partial<IslemParcasi>; desiredSize?: number };
    if (chunk?.fnArray === undefined) return gonder.call(kapi, desiredSize === undefined ? ileti : { ...(ileti as object), desiredSize: Infinity }, aktarilan);
    gor(chunk as IslemParcasi);
    gonder.call(kapi, { ...(ileti as object), chunk: { ...chunk, fnArray: [], argsArray: [], length: 0 } });
  };
}

/** Az metinli (`herSayfa`: herhangi) bir sayfada büyük resim var mı? `sayfalar`: sayfa başına metin. İlk böyle sayfada durur. Çizim listesi okunamayan ya da sınırı aşan sayfa da eksik sayılır: tam olduğu söylenemez. Dönünce belge kapatılmalıdır. */
export async function govdesiResimSayfaVarMi(belge: PdfBelgesi, kapi: IsciKapisi, sayfalar: readonly string[], ops: IslemKodlari, herSayfa: boolean): Promise<boolean> {
  let kalan = herSayfa ? ISLEM_AZAMI_HER_SAYFA : ISLEM_AZAMI;
  let resimler = atlananResimler(ops, []);
  let sinirda!: (bosListe: null) => void;
  const sinir = new Promise<null>((coz) => (sinirda = coz)); // kesilen listenin sözü hiç sonuçlanmayabilir
  parcalariDinle(kapi, (parca) => {
    kalan -= parca.fnArray.length;
    if (kalan < 0) {
      sinirda(null);
      throw new Error("islem_siniri");
    }
    resimler.isle(parca);
  });
  for (const [i, metin] of sayfalar.entries()) {
    if (!herSayfa && metin.replace(/\s+/g, "").length >= AZ_METIN_HARF) continue;
    try {
      const sayfa = await belge.getPage(i + 1);
      const { width, height, transform } = sayfa.getViewport({ scale: 1 });
      resimler = atlananResimler(ops, transform as Matris);
      const liste = await Promise.race([sinir, sayfa.getOperatorList({ annotationMode: 0 })]); // 0: açıklamalar (e-imza damgası, form alanı) çizilmez
      if (liste === null || liste.fnArray.length > 0) return true; // dolu liste: PDF.js parçaları başka yoldan göndermiş, sayılamadı
      if (buyukResimVarMi(resimler.yerler(), width, height)) return true;
      sayfa.cleanup();
    } catch {
      return true;
    }
  }
  return false;
}
