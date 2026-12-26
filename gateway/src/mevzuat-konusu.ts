// `mevzuat_ara` ifadesi bir mevzuatı mı anıyor (`İş Kanunu`, `6098`, `TBK 344`), yoksa bir konuyu mu (`kıdem tazminatı`)? Konuysa arşivin madde araması varsayılan olarak çalışır (`araclar/mevzuat.ts`).
//
// Ayrı sözlük yoktur: karar `mevzuat-adi.ts`in okuyuşundan çıkar. Mevzuatı anan ifadenin yanında konu da yazılmışsa (`KVKK açık rıza`, `4857 kıdem tazminatı`) ifade yine mevzuatı anıyordur;
// kanunla konuyu `adli-konu.ts` ayırır, o ifadelerde arama buraya bakmaz.
// Harf duyarsız (`i` bayraklı) kural yoktur: JS'te `İ` ile `i`, `I` ile `ı` eş sayılmaz (`/ile/i` «İLE»yi tutmaz). Sözcük önce `trKucuk`tan geçer.
// Bilinen sınır: ardında ya da ortada sıradan anlamıyla geçen tür sözcüğü ad sayılır (`usulsüz tebliğ`, `dernek tüzüğü`, `lehe kanun uygulaması`); o ifadelerin madde araması `icerik: true` ister.

import { adYazimi, arananSozcukler, aramaIfadesi } from "./arama-ifadesi";
import { kokMetin, normalMetin } from "./arsiv/normal";
import { adOku, aranmayanNumaralar, ayriKanunlar, kanunNosuOlabilir, ortakKisaltmalar } from "./mevzuat-adi";
import { trKucuk } from "./turkce";

/** `karar`: ifadede numarasız «karar» sözcüğü var. Tür adı da (`İthalat Rejimi Kararı`) sıradan sözcük de (`uzaklaştırma kararı`) olabilir; adında geçen mevzuat bulunursa addır, bulunmazsa konudur. */
export type IfadeTuru = "ad" | "konu" | "karar";

/**
 * Sözcüklerden biri tablodaki bir kanunun kısaltması mı (`KVKK açık rıza`, `iik itirazın iptali`)? `ay` ve `anayasa` sıradan sözcük de olur (`iki ay içinde`, `Anayasa Mahkemesine başvuru`): ancak küçük harf de
 * bulunan ifadede tümü büyük yazılınca kanunu anar (`AY temel haklar`).
 */
function kisaltmaAniyor(ifade: string): boolean {
  const kucukVar = /\p{Ll}/u.test(ifade);
  return adYazimi(ifade)
    .split(" ")
    .some((s) => adOku(s).tablo !== undefined && (!/^(?:ay|anayasa)/u.test(trKucuk(s)) || (kucukVar && /^\p{Lu}{2,}$/u.test(s))));
}

/** Tek tür sözcüğü en başta, ardında konu var: ad tür sözcüğüyle başlamaz (`kanun yolu`, `karar düzeltme`, `tebliğ tarihi`). `Tebliğ No: 2008-32/34` numaradır. */
function turleBasliyor(ifade: string, turSayisi: number): boolean {
  const [ilk = "", ...kalan] = adYazimi(ifade).split(" ");
  return turSayisi === 1 && kalan.length > 0 && !/^(?:no|numara|sayı)/u.test(trKucuk(kalan[0]!)) && adOku(ilk).turSayisi === 1 && ifadeTuru(kalan.join(" ")) === "konu";
}

/** `ifade`: ajanın yazdığı, dışlanan (`-`) terimleri çıkarılmış. */
export function ifadeTuru(ifade: string): IfadeTuru {
  const o = adOku(ifade);
  if (o.numaralar.length > 0 || (o.oburTur === "karar" && /\p{Nd}/u.test(ifade))) return "ad"; // `6098`, `CBK No: 4`; `32 Sayılı Karar 18`
  if (turleBasliyor(ifade, o.turSayisi)) return "konu";
  const aniyor =
    o.tablo !== undefined ||
    o.tur !== null ||
    (o.oburTur !== null && o.oburTur !== "karar") ||
    o.aranan.length === 0 || // yalnız tür, sayı ya da tanınmayan kısaltma
    ortakKisaltmalar(ifade).length > 0 ||
    ayriKanunlar(ifade).length > 0 ||
    aranmayanNumaralar(ifade, o, undefined).some(kanunNosuOlabilir) ||
    kisaltmaAniyor(ifade);
  if (aniyor) return "ad";
  return o.oburTur === "karar" ? "karar" : "konu";
}

/** Metnin sözcükleri dizinin kökleriyle (`KİŞİSEL VERİLERİN` ~ `kişisel veri`). Sayı (madde ya da mevzuat numarası) ve yazılmayabilen bağlaç (`icra iflas`) girmez. */
function kokleri(metin: string): string {
  if (!/\p{L}/u.test(metin)) return "";
  const sozcukler = arananSozcukler(aramaIfadesi(metin, { kip: "temizle", islecsiz: true }).ifade).filter((s) => !/^(?:\p{Nd}.*|ve|ile|veya)$/u.test(trKucuk(s)));
  return kokMetin(normalMetin(sozcukler.join(" ")));
}

/** İfadenin sözcükleri belgenin adında aynı sırayla ve yan yana mı? */
export function adindaGecer(belgeAdi: string, ifade: string): boolean {
  const aranan = kokleri(ifade);
  return aranan !== "" && ` ${kokleri(belgeAdi)} `.includes(` ${aranan} `);
}
