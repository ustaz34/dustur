// Türkiye Barolar Birliği disiplin kararları (`sources/tbb.yaml`): ortak uyarlayıcı `liste-belge.ts`; açılan sayfanın istenen karar olduğu burada denetlenir.
//
// VERİLEN: konu, baro kararından «Gereği düşünüldü»ye kadar gerekçe ve sonuç; hepsi kapalı sözlükten geçer (`../karar-suzgeci.ts`): kurum adları noktayla kapatır, ama açık kalan görüldü (bir tanığın adı).
// VERİLMEYEN: baro kararından önceki anlatım (şikâyet, savunma, itiraz); baro kararını anan satır yoksa gerekçe konudan sonra başlar. «Gereği düşünüldü» yazmayan eski kararda (2008) gerekçe kurulun
// kendi incelemesinden («Dosyanın incelenmesinden») başlar, sonuç sondaki «Sonuç olarak» satırıdır. Bu yerler bulunamazsa kararın metni verilmez.
// Künyedeki konu (`daire`) da süzülür: metinde gizlenen ad orada açık kalmasın.

import { listeAyari, sayiAnahtari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { trKucuk } from "../../turkce";
import { AdaptorHatasi } from "../hata";
import { metniDuzenle } from "../kapali-sozluk";
import { bolumleriYaz, karariSuz } from "../karar-suzgeci";
import { kopyaUyarisiniDenetle } from "../kopya-uyarisi";
import { duzMetin, kararKunyesi, listeBelgeAdaptoru } from "./liste-belge";

/** Belge künyesini başında yazar; ilerideki `Karar No` anılan başka bir kararındır. */
const BAS_KARAKTER = 1000;
/**
 * Sayfa künyeyi iki kez yazar: önce ekranda görünmeyen bir özette (`Karar numarası: 2026/907. Konu: …`), sonra `Karar No` satırında. Özet konunun tamamını taşır: uzun konu `Karar No` satırını ilk
 * `BAS_KARAKTER`in dışına iter, o yüzden iki yazım da okunur. İkisinde de numara konudan öncedir: yalnız ilk sözün hemen ardındaki numara belgenin kendisinindir. Orada okunabilir bir
 * numara yoksa grup boştur; ileride, konuda anılan numaraya bakılmaz.
 */
const KARAR_NO = /Karar\s{1,4}(?:No|numaras[ıi])(?!\p{L})\s{0,4}:?\s{0,4}([0-9]{4}\/[0-9]+)?/iu;

const GEREGI = /^gereği (?:düşünüldü|görüşül)/;
/** Aynı sözün silinen hâli: sonuç aynı satırda da başlayabilir. */
const GEREGI_SOZU = /^gereğ[iİ]\s+(?:görüşül\p{L}*(?:\s+ve)?\s*)?(?:düşünül\p{L}*)?\s*[:;.,–-]*\s*/iu;
/** Süzülmüş sonuçta bunlardan biri yoksa sonuç okunamamıştır (yalnız imza kalmıştır). */
const SONUC_SOZU = /karar|redd|kabul|onan|kaldır|bozul|düzelt/;
/** «Gereği düşünüldü» yazmayan eski kararın son satırı; ardında en çok imza satırları durur. Oylamayı yazmayan satır tarafın istemi, «katılmıyorum» diyen karşı oydur. */
const ESKI_SONUC = /^sonuç(?: olarak|\s*:)(?!.*(?:katılm|karşıy|muhalif|talep et)).*oy ?(?:birli|çoklu)/;
/** Eski kararda itiraz baro kararından sonra anlatılır: gerekçe ondan sonra, kurulun incelemesinden başlar. */
const ESKI_INCELEME = /^(?:dosya\p{L}* |yapılan )?(?:kapsam\p{L}* )?incelen(?:mesi|di)/u;
const IMZA_SATIRI_AZAMI = 2;
/** Tarafların anlatımı: içindeki «Disiplin Kurulu» baronun kararı değildir. */
const ANLATIM = /^(?:itiraz|şikayet|savunma)/;

/** Süzülmemiş bölümler. @throws {AdaptorHatasi} `ayristirma_kaymasi`/`bolumler_okunamadi`: konu satırı, «Gereği düşünüldü» ya da sonuç yok. */
export function tbbBolumleri(metin: string): (readonly [baslik: string, govde: string])[] {
  const s = metniDuzenle(metin).split("\n").filter((x) => x !== "");
  const kucuk = s.map((x) => trKucuk(x).replace(/â/g, "a"));
  const yeni = kucuk.findIndex((x) => GEREGI.test(x));
  const geregi = yeni !== -1 ? yeni : kucuk.findLastIndex((x, i) => i >= s.length - 1 - IMZA_SATIRI_AZAMI && ESKI_SONUC.test(x) && SONUC_SOZU.test(x));
  const konu = kucuk.findIndex((x, i) => i < geregi && x.startsWith("konu"));
  const sonuc = geregi === -1 ? "" : [s[geregi]!.replace(GEREGI_SOZU, ""), ...s.slice(geregi + 1)].filter((x) => x !== "").join("\n");
  if (konu === -1 || !SONUC_SOZU.test(trKucuk(karariSuz(sonuc)))) throw new AdaptorHatasi("ayristirma_kaymasi", "bolumler_okunamadi");
  const baro = kucuk.findIndex((x, i) => i > konu && i < geregi && (yeni === -1 ? ESKI_INCELEME.test(x) : !ANLATIM.test(x) && x.includes("disiplin kurul")));
  if (yeni === -1 && baro === -1) throw new AdaptorHatasi("ayristirma_kaymasi", "bolumler_okunamadi");
  return [
    ["Konu", s[konu]!.replace(/^konu ?:? ?/iu, "")],
    ["Gerekçe", s.slice(baro === -1 ? konu + 1 : baro, geregi).join("\n")],
    ["Sonuç", sonuc],
  ];
}

/**
 * Kararın verilecek metni. `b.sayi` `null` ise yalnız sayfanın bir karar olduğuna bakılır.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`kimlik_uyusmazligi`: sayfa başka bir karar. `ayristirma_kaymasi`/`kimlik_dogrulanamadi`: sayfanın başında karar numarası yok ya da okunamıyor. `bolumler_okunamadi`: `tbbBolumleri`. `pdf_donusturulemedi`/`kopya_yasagi`: `kopyaUyarisiniDenetle`.
 */
export function tbbMetni(metin: string, b: { sayi: string | null }): string {
  const e = KARAR_NO.exec(metin);
  const belgenin = e === null || e.index >= BAS_KARAKTER ? undefined : e[1];
  if (belgenin === undefined) throw new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");
  if (b.sayi !== null && sayiAnahtari(belgenin) !== sayiAnahtari(b.sayi)) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
  kopyaUyarisiniDenetle(metin);
  return duzMetin(bolumleriYaz(tbbBolumleri(metin)));
}

/** Kararın künyesi: konusu kapalı sözlükten geçer. */
export const tbbKunyesi: typeof kararKunyesi = (s, ayar, kurum) => kararKunyesi({ ...s, konu: s.konu === null ? null : karariSuz(s.konu), metin: karariSuz(s.metin) }, ayar, kurum);

export const tbbAdaptoru = listeBelgeAdaptoru("tbb", listeAyari("tbb", manifestler)!, { kunye: tbbKunyesi, isle: tbbMetni });
