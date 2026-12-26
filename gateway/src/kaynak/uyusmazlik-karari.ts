// Uyuşmazlık Mahkemesi kararı → verilen bölümler (Tur 21). Saf modül: ağ, saat, günlük yok.
//
// VERİLEN: özet, olay, inceleme ve gerekçe, sonuç; hepsi kapalı sözlükten geçer (`karar-suzgeci.ts`). VERİLMEYEN: taraf ve vekil satırları, heyeti ve raportörü sayan söz, imza bölümü ve ardındaki karşı oy.
// Bölümleri tanınmayan kararın metni hiç verilmez: neyin taraf satırı, neyin gerekçe olduğu bilinmez.

import { trKucuk } from "../turkce";
import { AdaptorHatasi } from "./hata";
import { GIZLI, metniDuzenle } from "./kapali-sozluk";
import { bolumleriYaz } from "./karar-suzgeci";

const NO = String.raw`^(?:(?:[IVX]{1,4}|[A-F]|[0-9]) ?[.)\-–] ?){0,2}`;
/** Her sayfada yinelenen numara satırları ve sayfa numarası. */
const SAYFA_SATIRI = /^(?:[0-9]{1,3}|[-–] ?[0-9]{1,3} ?[-–]|(?:ESAS|KARAR) (?:NO|TR) ?:.*)$/i;
const OZET = /^Ö ?Z ?E ?T(?: ?:|(?!\p{L}))/iu;
const KARAR_BASI = /^K ?A ?R ?A ?R$/;
const TARAF = /^(?:Davac[ıi]|Daval[ıi]|Başvuran|Sanık|Müşteki|Mağdur|Vek[iİ]l)[^:]{0,20}:/iu;
const OLAY = new RegExp(`${NO}(?:(?:DAVA KONUSU )?O ?L ?A ?Y(?: ?L ?A ?R)?(?!\\p{L})|(?:Dava [Kk]onusu )?Olay(?:lar)? ?:)`, "mu");
const GEREKCE = new RegExp(`${NO}(?:[İI]NCELEME(?: VE)? GEREK[ÇC]E(?!\\p{L})|(?:[İI]NCELEME|GEREK[ÇC]E)(?= ?:|$)|İnceleme ve [Gg]erekçe(?= ?:|$))`, "mu");
const SONUC = new RegExp(`${NO}(?:(?:S ?O ?N ?U ?[ÇC]|H ?Ü ?K ?Ü ?M)(?: VE (?:SONUÇ|KARAR|HÜKÜM))?(?: ?[:;.–-]| (?=\\p{Lu})|$)|(?:Sonuç|Hüküm) ?:)`, "mu");
/** İmza bölümü başkanla başlar; satır başındaki «Üye» sonucun parçası da olabilir (`Üye …’in karşı oyu ile`), ancak başkansız imzada sayılır. */
const [BASKAN, UYE] = [/^Ba[şs]kan(?: |$)/iu, /^[ÜU]ye(?: |$)/iu];
/** Karşı oyun başlığı. `KARŞI OYU ile` sonucun parçasıdır, başlık sayılmaz. */
const KARSI_OY = /^(?:K ?A ?R ?[ŞS] ?[Iı] ?O ?Y(?: ?L ?A ?R)?(?!\p{L})|(?:KAR[ŞS][Iı]|AZLIK) OYU(?= ?(?:[:.–-]|YAZISI|GEREKÇES[İi]))|AZLIK OYU$|MUHALEFET(?!\p{L}))/iu;
/** Sonucun kendi sözü: karşı oyun ya da alıntılanan kararın «sonuç» başlığından ayırır. */
const SONUC_SOZU = /oy ?b[iİ]rl[iİ]ğ[iİ]|oy ?çokluğu|kes[iİ]n olarak/iu;
const KARAR_VERILDI = /karar\s+ver[iİ]l(?:d[iİ]|m[iİ]şt[iİ]r)\s*\.?/iu;
/** Heyeti ve raportörü sayan sözler (geliştirme kararlarında en çok 190 ve 574 karakter): yerlerine `[…]` yazılır. Tanınmayan ya da daha uzun yazımda söz kalır, adları sözlük gizler. */
const HEYET = /(?:Başkan(?:\s+Vek[iİ]l[iİ])?\s|(?<=Mahkemesi['’]?(?:nin)?,?\s)[^.;]{3,120}?Başkanl[ıi]ğ[ıi]nda)[^]{3,400}?kat[ıi]l(?:[ıi]m|ma)lar[ıi](?:yla|\s+[iİ]le)/giu;
const RAPORTOR = /Raportör[^]{3,900}?(?:d[iİ]nlend[iİ]kten\s+sonra(?:,?\s+gereğ[iİ][^.:]{0,40}düşünüldü)?|düşünüldü)(?:\s*:)?/giu;
/** Harfli ara başlığın harfi; harf tek başına bir adın baş harfi de olabildiğinden süzgeç onu gizler. */
const HARFLI_BASLIK = /^[A-F] ?[.)-] ?(?=(?:İlk İnceleme|Esasın İncelenmesi|İlgili (?:Hukuk|Mevzuat)|Mevzuat|Yargı Kararları|Uyuşmazlığa İlişkin)(?!\p{L}))/u;
/** Mahkeme ya da daire adı: satır başına düşmüş `3. Asliye …` paragraf numarası değildir. */
const SIRALI_YER = /^(?:asliye|sulh|ağır|idare|vergi|iş|icra|aile|tüketici|çocuk|bölge|hukuk|ceza|daire|noter|kolordu|ordu|maddesi|fıkra)/u;
/** Sonuçtan okunan en çok satır. */
const SONUC_AZAMI = 40;

/** Yeni kararların sıralı paragraf numarası (`5. Dava …`) maddeye çevrilir: süzgeç ancak böyle cümle başı sayar, numaranın ardındaki ilk söz gizlenmez. */
function paragraflar(satirlar: readonly string[]): string[] {
  let sira = 1;
  return satirlar.map((satir) => {
    const x = satir.replace(HARFLI_BASLIK, "");
    const m = /^([0-9]{1,3})\. ?(?=\p{Lu})/u.exec(x);
    if (m === null || Number(m[1]) !== sira || SIRALI_YER.test(trKucuk(x.slice(m[0].length)))) return x;
    sira += 1;
    return `- ${x.slice(m[0].length)}`;
  });
}

/**
 * Süzülmemiş bölümler: başlık ve gövde. Verilecek metin `uyusmazlikMetni`dir.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi`/`bolumler_okunamadi`: gerekçenin ya da sonucun yeri bulunamadı.
 */
export function uyusmazlikBolumleri(metin: string): (readonly [baslik: string, govde: string])[] {
  const s = paragraflar(metniDuzenle(metin).split("\n").filter((x) => !SAYFA_SATIRI.test(x)));
  const bul = (r: RegExp, bas = 0): number => s.findIndex((x, i) => i >= bas && r.test(x));
  const olay = bul(OLAY);
  const gerekce = bul(GEREKCE, Math.max(olay, 0));
  const govde = gerekce === -1 ? olay : gerekce;
  const sonuclar = s.flatMap((x, i) => (govde !== -1 && i > govde && SONUC.test(x) ? [i] : []));
  const sonuc = sonuclar.find((i, n) => SONUC_SOZU.test(s.slice(i, Math.min(sonuclar[n + 1] ?? Infinity, i + SONUC_AZAMI)).join(" "))) ?? sonuclar.at(-1) ?? -1;
  if (sonuc === -1) throw new AdaptorHatasi("ayristirma_kaymasi", "bolumler_okunamadi");
  const kes = (r: RegExp, satirlar: readonly string[]): readonly string[] => {
    const son = satirlar.findIndex((x, i) => i > 0 && r.test(x));
    return son === -1 ? satirlar : satirlar.slice(0, son);
  };
  const imzasiz = kes(KARSI_OY, kes(BASKAN, s.slice(sonuc, sonuc + SONUC_AZAMI)));
  const verildi = KARAR_VERILDI.exec(imzasiz.join("\n"));
  const sonucMetni = verildi === null ? kes(UYE, imzasiz).join("\n") : imzasiz.join("\n").slice(0, verildi.index + verildi[0].length);
  const ozet = bul(OZET);
  const ozetSonu = s.findIndex((x, i) => i > ozet && (KARAR_BASI.test(x) || TARAF.test(x) || OLAY.test(x) || GEREKCE.test(x)));
  const heyetsiz = (bas: number, son: number): string => s.slice(bas, son).join("\n").replace(HEYET, ` ${GIZLI} `).replace(RAPORTOR, ` ${GIZLI} `);
  return [
    ...(ozet !== -1 && ozet < govde ? [["Özet", s.slice(ozet, ozetSonu).join("\n").replace(OZET, "")] as const] : []),
    ...(olay !== -1 && gerekce !== -1 ? [["Olay", heyetsiz(olay, gerekce).replace(OLAY, "")] as const] : []),
    [gerekce === -1 ? "Olay ve gerekçe" : "İnceleme ve gerekçe", heyetsiz(govde, sonuc).replace(gerekce === -1 ? OLAY : GEREKCE, "")],
    ["Sonuç", sonucMetni.replace(SONUC, "")],
  ];
}

/** Kararın verilecek metni: bölümler kapalı sözlükten geçmiş hâliyle. */
export const uyusmazlikMetni = (metin: string): string => bolumleriYaz(uyusmazlikBolumleri(metin));
