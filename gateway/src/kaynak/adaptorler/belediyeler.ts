// Büyükşehir belediyelerinin yönetmelikleri (`sources/bursabelediye.yaml` …): ortak uyarlayıcı `liste-belge.ts`.

import { HIZMETE_OZEL, KLASORDEN_TUR, listeAyari, type ListeKurumu } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { trBuyuk, trKucuk } from "../../turkce";
import { AdaptorHatasi } from "../hata";
import { belgeKunyesi, dosyaAdi, duzMetin, listeBelgeAdaptoru, type KurumEki, type ListeSatiri } from "./liste-belge";

/** «Hizmete Özel», tireyle, noktasız ya da harfleri aralıklı da yazılsa (`trKucuk` biçiminde). */
const HIZMETE = /(?<!\p{L})h\s*[iı]\s*z\s*m\s*e\s*t\s*e[\s\p{Pd}_]*[öo]\s*z\s*e\s*l(?:d[iı]r)?(?!\p{L})/u;
/** Yalnız tek başına satırsa damgadır: «gizli evrak», «kişiye özel araç» hükümde de geçer. */
const SATIR_DAMGASI = /^[^\p{L}\n]*(?:(?:çok )?g ?[iı] ?z ?l ?[iı]|k[iı]ş[iı]ye[ \p{Pd}]+özel)[^\p{L}\n]*$/mu;
export function gizlilikDamgali(metin: string): boolean {
  const duz = trKucuk(metin); // ayrık yazılmış harfi de birleştirir
  return HIZMETE.test(duz) || SATIR_DAMGASI.test(duz);
}
/** Metin açılınca da yalnız denetlenen belgeler görülmüştür: gizlilik damgalı belgenin metni verilmez. «Hizmete özel» bir hükümde de geçebilir; o belge yalnız bağlantısıyla verilir. */
function yonetmelikMetni(metin: string): string {
  if (gizlilikDamgali(metin)) throw new AdaptorHatasi("pdf_donusturulemedi", HIZMETE_OZEL);
  return duzMetin(metin);
}
const belediye = (kurum: ListeKurumu, ek: KurumEki = {}) => listeBelgeAdaptoru(kurum, listeAyari(kurum, manifestler)!, ek);

/** Bağlantının metni ad, belge kodu ve tarihtir; başlık yalnız addır. Kod adresin sonunda da yazar: ikisi başkaysa satıra başka belgenin bağlantısı yapıştırılmıştır, satır okunamamış sayılır. */
export const bursaBelediyeAdaptoru = belediye("bursabelediye", {
  kunye: (s, ayar, kurum) => (trBuyuk(dosyaAdi(s.adres)) !== s.sayi ? null : belgeKunyesi(kurum, ayar, { ...s, metin: s.metin.replace(new RegExp(`${ayar.alanlar.sayi}$`, "iu"), "") })),
  isle: yonetmelikMetni,
});
/** Belgenin metni verilir; PDF özellikleri (yazar, başlık) okunmaz: bazı dosyalarda yazar alanı bir kişinin adıdır. */
export const kayseriBelediyeAdaptoru = belediye("kayseribelediye", { isle: yonetmelikMetni });
export const gaziantepBelediyeAdaptoru = belediye("gaziantepbelediye", { isle: yonetmelikMetni });

/** Türünü kendi yazan ad; `Yönetmenlik` listedeki yazımdır. */
const TURU_YAZAN = /y[öÖ]netme(?:l|nl)[iİ]|y[öÖ]nerge/iu;
/** Adresteki klasör → belgenin türü. `Yonetmelik` klasöründe yönerge ve plan da durur: tür oradan okunmaz. */
const KLASOR_TURU = [[/\/[^/]*yonerge[^/]*\//i, "yönerge"], [/\/TeskilatYonetmeligi\//i, "teşkilat yönetmeliği"]] as const;
const DAIRE = /^(\S.{0,100}? Daire(?:si)? Ba[şŞ]kanl[ıiIİ][ğĞ][ıiIİ]) \S/iu;
/** 162 adın 136'sı yalnız birim adıdır: türü klasörden, aynı adlı birimlerin (`İdari İşler Şefliği`) dairesi dosya adından yazılır. */
function denizliBasligi({ metin, adres }: ListeSatiri): string {
  if (metin === "" || TURU_YAZAN.test(metin)) return metin;
  const tur = KLASOR_TURU.find(([klasor]) => klasor.test(new URL(adres).pathname))?.[1];
  if (tur === undefined) return `${metin} (kurumsal mevzuat belgesi)`;
  const daire = DAIRE.exec(dosyaAdi(adres).normalize("NFC"))?.[1];
  return `${metin}${daire === undefined || trKucuk(metin).includes(trKucuk(daire)) ? "" : `, ${daire}`} ${KLASORDEN_TUR}${tur})`;
}
/** Yalnız künye: metin işleyicisi yoktur, manifestte `metin` açılsa da belge istenmez. */
export const denizliBelediyeAdaptoru = belediye("denizlibelediye", { kunye: (s, ayar, kurum) => belgeKunyesi(kurum, ayar, { ...s, metin: denizliBasligi(s) }) });
