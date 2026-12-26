// Büyükşehir belediyelerinin yönetmelikleri (`sources/bursabelediye.yaml` …): ortak uyarlayıcı `liste-belge.ts`.

import { KLASORDEN_TUR, listeAyari, type ListeKurumu } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { trBuyuk, trKucuk } from "../../turkce";
import { damgasizMetin } from "../gizlilik";
import { belgeKunyesi, dosyaAdi, listeBelgeAdaptoru, type KurumEki, type ListeSatiri } from "./liste-belge";

/**
 * Dördünün de metni aynı denetimden geçer: gizlilik damgalı ya da damgası görülemeyen belgenin metni verilmez. `resimHerSayfada`: damga yazısı bol sayfanın resminde de kalabilir; kayıtlı yirmi okunur belgenin hiçbirini
 * ayrıca kapatmadı (26 Aralık 2026).
 */
const belediye = (kurum: ListeKurumu, kunye?: KurumEki["kunye"]) => listeBelgeAdaptoru(kurum, listeAyari(kurum, manifestler)!, { isle: damgasizMetin, resimHerSayfada: true, ...(kunye === undefined ? {} : { kunye }) });

/** Bağlantının metni ad, belge kodu ve tarihtir; başlık yalnız addır. Kod adresin sonunda da yazar: ikisi başkaysa satıra başka belgenin bağlantısı yapıştırılmıştır, satır okunamamış sayılır. */
export const bursaBelediyeAdaptoru = belediye("bursabelediye", (s, ayar, kurum) =>
  trBuyuk(dosyaAdi(s.adres)) !== s.sayi ? null : belgeKunyesi(kurum, ayar, { ...s, metin: s.metin.replace(new RegExp(`${ayar.alanlar.sayi}$`, "iu"), "") }),
);
/** Belgenin metni verilir; PDF özellikleri (yazar, başlık) okunmaz: bazı dosyalarda yazar alanı bir kişinin adıdır. */
export const kayseriBelediyeAdaptoru = belediye("kayseribelediye");
export const gaziantepBelediyeAdaptoru = belediye("gaziantepbelediye");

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
export const denizliBelediyeAdaptoru = belediye("denizlibelediye", (s, ayar, kurum) => belgeKunyesi(kurum, ayar, { ...s, metin: denizliBasligi(s) }));
