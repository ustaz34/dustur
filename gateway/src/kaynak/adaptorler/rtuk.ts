// RTÜK Üst Kurul kararları (`sources/rtuk.yaml`): ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir (`metin: yok`): `getir` istek atmadan `metin_verilmiyor` döner.

import { kurumKimligiCoz, listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { AdaptorHatasi } from "../hata";
import { kararKunyesi, listeBelgeAdaptoru } from "./liste-belge";

/** Yalnız toplantı numarası: `2026/45`, `2026-45`, `2026/045`. */
const TOPLANTI = /^\s*((?:19|20)[0-9]{2})\s*[/-]\s*0*([1-9][0-9]{0,2})\s*$/;

/**
 * Arama gövdesi → sitenin formunda manifestin eşlemesine sığmayan alanlar: iki alana bölünen numara (`2026/45-5`: toplantı ve karar), sitenin yazdığı biçimiyle toplantı numarası (`2026/45`) ve tarih aralığı
 * (`YYYY-AA-GG`). Tanınmayan numarayı manifestin eşlemesi olduğu gibi yazar.
 *
 * @throws {AdaptorHatasi} `ayristirma`/`arama_tek_sayfa_sorguyu_daraltin`: sonraki sayfa istendi. Aramadan yalnız ilk 30 sonuç alınır: sitenin formla birlikte sayfa numarasına uyduğu ölçülmedi, uymuyorsa aynı 30 karar
 *   ikinci sayfa diye dönerdi. `sayfa_toplamin_otesinde` denmez: o, kalan sonuç yok demektir.
 */
export function rtukAramaAlanlari(govde: Record<string, unknown>): Record<string, string> {
  if (typeof govde["sayfa"] === "number" && govde["sayfa"] > 1) throw new AdaptorHatasi("ayristirma", "arama_tek_sayfa_sorguyu_daraltin");
  const alanlar: Record<string, string> = {};
  const sayi = kurumKimligiCoz("rtuk", govde["sayi"])?.sayi ?? null;
  const toplanti = typeof govde["sayi"] === "string" ? TOPLANTI.exec(govde["sayi"]) : null;
  if (sayi !== null) [alanlar["ToplantiNo"], alanlar["KararNo"]] = sayi.split("-") as [string, string];
  else if (toplanti !== null) alanlar["ToplantiNo"] = `${toplanti[1]}/${toplanti[2]}`;
  if (typeof govde["tarih_bas"] === "string") alanlar["ToplantiBaslangic"] = govde["tarih_bas"];
  if (typeof govde["tarih_bit"] === "string") alanlar["ToplantiBitis"] = govde["tarih_bit"];
  return alanlar;
}

export const rtukAdaptoru = listeBelgeAdaptoru("rtuk", listeAyari("rtuk", manifestler)!, { kunye: kararKunyesi, aramaAlanlari: rtukAramaAlanlari });
