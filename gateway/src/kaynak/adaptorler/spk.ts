// SPK bültenleri (`sources/spk.yaml`): ortak uyarlayıcı `liste-belge.ts`. Manifestte `metin: yok` iken yalnız künye verilir, `getir` istek atmadan `metin_verilmiyor` döner; açıkken metin kararlara bölünür ve kapalı sözlükten geçer.
// Bir tablonun başlığı resimde kalmış olabilir: yazısı bol sayfanın büyük resmi de sayılır (`resimHerSayfada`).

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { spkBulteni } from "../spk-bulteni";
import { listeBelgeAdaptoru } from "./liste-belge";

/**
 * Yılı dört haneli yazılmamış bülten numarası (`206/93`, 1 Ocak 2027'de sitede görüldü): dosyanın adı (`2026-93.pdf`) aynı sırayı taşıyorsa yıl ondan okunur. Yoksa satır düşer, bülten aramada eksik kalırdı.
 * Sıra tutmuyorsa satır olduğu gibi kalır ve okunamadığı söylenir.
 */
const YANLIS_YIL = /(\/([0-9]{4})-0*([0-9]{1,3})\.pdf"(?:(?!<\/?a[\s>])[^]){0,600}?No\s*:\s*)(?![0-9]{4}\s*\/)[0-9]{1,6}\s*\/\s*0*\3(?![0-9])/giu;
export const spkSayfasiDuzelt = (html: string): string => html.replace(YANLIS_YIL, "$1$2/$3");

export const spkAdaptoru = listeBelgeAdaptoru("spk", listeAyari("spk", manifestler)!, { isle: spkBulteni, resimHerSayfada: true, sayfaDuzelt: spkSayfasiDuzelt });
