// Reklam Kurulu bülteni → kararlara bölünmüş gerekçe metni (Tur 13; kapalı sözlük: Tur 20). Saf modül: ağ, saat, günlük yok.
//
// VERİLEN. Karar başına dosya numarası, varsa yayın tarihi ve `Değerlendirme/Karar` bölümü. Taraf, şikâyet edilen reklam, tespitler, mecra ve öbür etiketli satırlar hiçbir biçimde verilmez.
//
// BÖLME. Karar `Dosya No: 2026/1001` satırıyla başlar; PDF'te bir üst satırda sırası (`12)`) durur, DOCX'te sıra belge metninde yoktur. Büyük harfli sektör başlığı (`SAĞLIK`)
// kararların arasındadır, önceki kararın gerekçesine girmez. Etiketleri beklenen düzende olmayan kararın metni verilmez: içinde sınırı tanınmamış ikinci bir karar kalmış olabilir.
//
// SÜZGEÇ. Gerekçede ad aranmaz; yalnız kapalı sözlükteki (`reklam-sozluk.json`, üreten `scripts/reklam-sozluk.mjs`) sözcükler gösterilir. Kuralları `kapali-sozluk.ts`tedir.
//
// RESİM SAYFA. Bir sayfası ya da sayfasının bir bölümü okunmayan bültende (`eksik`) kararın sınırı belirsizdir. Orada hiçbir kararın metni ve tarihi verilmez, yalnız dosya numarası yazar.

import { maskele } from "../arsiv/normal";
import { gomuluJson } from "../gomulu-json";
import { tekSatir } from "../metin-kesimi";
import { bultenMetni, type BultenBolumu } from "./bulten";
import { AdaptorHatasi } from "./hata";
import { ALINTI, AYLAR, metniDuzenle, suzgecKur, type HamSozluk } from "./kapali-sozluk";
import sozlukJson from "./reklam-sozluk.json?raw";

/** Toplantı numarası metinden doğrulanamayan bültenin ilk bölümünün başlığı. */
export const NUMARA_DOGRULANMADI = "Bülten numarası doğrulanmadı";

const VERILMEDI = "metni verilmedi, bültene bakın";

/** Kurulun kendi sözüyle başlayan satır: kapanmamış tırnak burada bitmiş sayılır, yoksa kararın sonucu da gizlenirdi. */
const KURUL_SOZU = /\n(?:Buna göre,|Dolayısıyla,? (?:inceleme|söz) konusu|- ?[0-9]{4} ?sayılı )/g;
const suzgec = gomuluJson(sozlukJson, (ham: HamSozluk) => suzgecKur(ham, { kendiSozu: KURUL_SOZU, kisiSozleri: ["veren"] }));

/** Gerekçe metni → yalnız kapalı sözlükteki sözcükler. */
export const gerekceyiSuz = (metin: string): string => suzgec()(metin);

// --- bölme ------------------------------------------------------------------------------------------------------------

const KARAR_BASI = /^(?:[0-9]{1,4} ?[).]\n{1,2})?(?:[0-9]{1,4} ?[).] ?)?Dosya No ?:/gm;
const DOSYA_NO = /Dosya No ?: ?([0-9]{4}) ?\/ ?([0-9]{1,6})(?![0-9])/;
const TARAF_ETIKETI = /^Ş[iİ]k[aâAÂ]yet (?:Ed[iİ]len|Olunan)(?:ler)? ?:/iu;
const GEREKCE_ETIKETI = /^Değerlend[iİ]rme(?: ?(?:\/|-|ve) ?(?:Karar|Sonuç))? ?: ?/iu;
const TARIH_ETIKETI = /^(?:Reklam|T[iİ]car[iİ] Uygulama|Yay[ıI]n)[^:]{0,40}Tar[iİ]h[^:]{0,12}: ?/iu;
/** Kararın gerekçeden önceki etiketleri. Gerekçenin içinde görülürse orada ikinci bir karar vardır. */
const ETIKET = /^(?:Ş[iİ]k[aâAÂ]yet (?:Ed[iİ]len|Olunan)|Tesp[iİ]tler|(?:Reklam(?:[ıI]n)?|T[iİ]car[iİ] Uygulama(?:n[ıI]n)?)?[^: ]{0,8} ?(?:Yay[ıI]n|Yay[ıI]m|Er[iİ]ş[iİ]m)[^:]{0,30}(?:Tar[iİ]h|Mecra))[^:]{0,40}:/iu;
const TARIH = new RegExp(`(?<![0-9./])(?:[0-9]{1,2}[./][0-9]{1,2}[./]|(?:[0-9]{1,2} )?(?:${AYLAR}) )(?:19|20)[0-9]{2}(?![0-9])`, "giu");
/** Başlığa yazılan tarih sayısının sınırı. */
const TARIH_AZAMI = 5;

/** `gerekce` `null`: etiketler beklenen düzende değil. */
type Karar = { no: string; tarihler: string[]; gerekce: string | null };

/** Bir sonraki kararın sektör başlığı bu kararın sonuna düşer: cümle bitmişken gelen, noktasız, büyük harfli satır. */
function sektorsuz(satirlar: readonly string[]): readonly string[] {
  const son = satirlar.length - 1;
  const satir = satirlar[son]!;
  const onceki = satirlar.slice(0, son).findLast((s) => s !== "") ?? "";
  const baslik = satir.length <= 80 && /\p{Lu}{2}/u.test(satir) && !/\p{Ll}/u.test(satir) && !/[.!?:;,]$/.test(satir) && /[.!?…"”)]$/.test(onceki);
  return baslik ? satirlar.slice(0, son) : satirlar;
}

/** Yazımı tanınmayan karar başı: `DOSYA NO: …`, `2- Dosya No …`, ikiye bölünmüş `Dosya⏎No` ya da yalnız sıra (`2)`). */
const SINIR_IZI = /^(?:(?:[0-9]{1,4} ?[).-] ?)?dosya ?(?:n|$)|[0-9]{1,4} ?\)$)/i;

function kararOku(parca: string): Karar {
  const no = DOSYA_NO.exec(parca.slice(0, 80));
  const satirlar = sektorsuz(parca.trim().split("\n"));
  const basi = satirlar.findIndex((s) => s.includes("Dosya No"));
  const yerler = satirlar.flatMap((s, i) => (GEREKCE_ETIKETI.test(s) ? [i] : []));
  const bas = yerler[0] ?? 0;
  const tarih = satirlar.findIndex((s, i) => i < bas && TARIH_ETIKETI.test(s));
  const tarihSonu = satirlar.findIndex((s, i) => i > tarih && (i === bas || ETIKET.test(s)));
  // İki gerekçe, iki taraf, gerekçenin içinde başka etiket ya da ikinci bir karar başı: sınırı tanınmamış bir karar bunun içinde kalmıştır.
  const duzenli =
    yerler.length === 1 && satirlar.filter((s) => TARAF_ETIKETI.test(s)).length === 1 && !satirlar.slice(bas + 1).some((s) => ETIKET.test(s)) && !satirlar.slice(basi + 1).some((s) => SINIR_IZI.test(s.slice(0, 40)));
  return {
    no: no === null ? "dosya numarası okunamadı" : `${no[1]}/${no[2]}`,
    tarihler: duzenli && tarih !== -1 ? [...new Set(satirlar.slice(tarih, tarihSonu).join(" ").match(TARIH))] : [],
    gerekce: duzenli ? [satirlar[bas]!.replace(GEREKCE_ETIKETI, ""), ...satirlar.slice(bas + 1)].join("\n") : null,
  };
}

function bolum({ no, tarihler, gerekce }: Karar): BultenBolumu {
  const govde = gerekce === null ? "" : gerekceyiSuz(gerekce).trim();
  const tarih = tarihler.length > TARIH_AZAMI ? `${tarihler.slice(0, TARIH_AZAMI).join(", ")} …` : tarihler.join(", ");
  return { baslik: tarih === "" ? no : `${no} · yayın tarihi ${tekSatir(tarih)}`, govde: /\p{L}/u.test(govde.replaceAll(ALINTI, "")) ? govde : VERILMEDI };
}

// --- toplantı numarası -----------------------------------------------------------------------------------------------------

/** Küçük harf, imsiz (`İ I ı i` → `i`, `ş` → `s`). */
const sade = (s: string): string => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ı/g, "i");

/**
 * Toplantı numarası (`sade`): `Toplantı Sayısı : 373`, `Toplantı No - 373`; değer alt satırdaysa o satırda tek başınadır. `373 sayılı Reklam Kurulu`, `373. Toplantı`. Ya da satırda tek başına `Sayı : 373`
 * (`evrakSayisiMi`). En çok üç hanelidir: yıl ve `6502` değildir; tarihin günü, `2024/12` gibi numaranın parçası, karar adedi (`14 karar`) ve `24. Toplantı Yılı` da değildir.
 */
const BULTEN_NO = new RegExp(
  `toplanti(?:\\s(?:sayisi|nosu|numarasi)| sayi| no)(?:\\s{0,2}[.:–—-]){0,2}(?: ?|\\n{1,2}(?=[0-9]+$))([0-9]{3}|[0-9]{1,2}(?! ?[./-] ?[0-9]| (?:${sade(AYLAR)})))(?![0-9)]| karar(?! ?(?:sayi|no|numara)))` +
    `|(?<![0-9.,/-]|[0-9] ?/ )([0-9]{1,3})(?: ?sayili (?:reklam kurulu|toplanti)|\\. ?(?:reklam kurulu )?toplanti(?! (?:tarih|sayi|no|numara|yer|gundem|yil|donem)))` +
    "|^sayi(?:\\s{0,2}[.:–—-]){0,2}(?: ?|\\n{1,2})([0-9]{1,3})$",
  "gm",
);

/** Yalın `Sayı : 123` yazının evrak sayısı da olabilir: önündeki ya da ardındaki dolu satır toplantıdan ya da bültenden söz etmiyorsa bültenin numarası sayılmaz. Evrakın `Konu` ve `İlgi` satırı söz etse de sayılmaz. */
function evrakSayisiMi(m: string, bas: number, son: number): boolean {
  const komsular = [m.slice(0, bas).trimEnd().split("\n").at(-1)!, m.slice(son).trimStart().split("\n", 1)[0]!];
  return !komsular.some((s) => /toplanti|bulten/.test(s) && !/^(?:konu|ilgi)(?![a-z])/.test(s));
}

/**
 * Bülten metni → `bulten.ts` biçiminde kararlar; `KurumEki.isle` olarak bağlanır. Başlık `<dosya no> · yayın tarihi <tarih>`. Belgenin toplantı numarası okunamadıysa ya da istenene uyduğu kesin değilse ilk bölüm bunu söyleyen uyarıdır.
 * `b.eksik`: bir sayfası resim olabilir (yukarıda RESİM SAYFA). Zorunludur: söylemeyi unutan çağıran, sınırı belirsiz kararın metnini verirdi.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`karar_siniri_yok`: hiçbir karar başlangıcı bulunamadı; `ayristirma`/`kimlik_uyusmazligi`: belge başka bir toplantının bülteni.
 */
export function reklamBulteni(metin: string, b: { sayi: string | null; eksik: boolean }): string {
  const t = metniDuzenle(metin);
  const baslar = [...t.matchAll(KARAR_BASI)].map((m) => m.index);
  const ust = sade(t.slice(0, Math.min(baslar[0] ?? Infinity, 3_000)));
  const adaylar = [...ust.matchAll(BULTEN_NO)].filter((e) => e[3] === undefined || !evrakSayisiMi(ust, e.index, e.index + e[0].length));
  const etiketli = adaylar.filter((e) => e[0].startsWith("toplanti")); // `Toplantı Sayısı : 373` varsa anılan başka toplantı (`336 sayılı …`) aday değildir
  const okunan = (etiketli.length > 0 ? etiketli : adaylar).map((e) => ({ no: Number(e[1] ?? e[2] ?? e[3]), yalin: e[3] !== undefined }));
  const uyan = okunan.filter((o) => o.no === Number(b.sayi));
  // Yalın `Sayı : 123` zayıf işarettir, bülten başlığının yanında da evrak sayısı olabilir: tek başına reddettirmez; belgede başka bir toplantı numarası varsa bülteni doğrulamaz da.
  const yalniz = okunan.every((o) => o.yalin);
  const dogrulandi = b.sayi === null || uyan.some((o) => !o.yalin || yalniz);
  if (!dogrulandi && uyan.length === 0 && !yalniz) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  if (baslar.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "karar_siniri_yok");
  const kararlar = baslar.map((bas, i) => kararOku(t.slice(bas, baslar[i + 1])));
  const bolumler = kararlar.map((k) => (b.eksik ? { baslik: k.no, govde: VERILMEDI } : bolum(k)));
  if (!dogrulandi) {
    const baska = [...new Set(okunan.filter((o) => !uyan.includes(o)).map((o) => o.no))].join(", "); // yalnız rakam: metinden söz alınmaz
    const govde =
      baska === ""
        ? `Bu bültenin toplantı numarası metinde okunamadı; istenen numarayla (${b.sayi}) eşleştiği doğrulanmadı, resmî belgeden denetleyin.`
        : `Belgede okunan numara: ${baska}, istenen: ${b.sayi}. Belge başka bir bülten olabilir (okunan, evrak sayısı ya da anılan başka bir toplantı da olabilir); resmî belgeden denetleyin.`;
    bolumler.unshift({ baslik: NUMARA_DOGRULANMADI, govde });
  }
  return maskele(bultenMetni(bolumler)).metin;
}
