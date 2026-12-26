// Valiliklerin genel emirleri (`sources/{sanliurfa,mersin,giresun}valilik.yaml`): ortak uyarlayıcı `liste-belge.ts`.
//
// Şanlıurfa'da emir ayrı bir sayfadadır, metni verilir; yazının bütün ve istenen emrin olduğunu `genel-emir.ts` denetler. Mersin'in ve Giresun'un belge yolu `robots.txt` ile yasaktır: metin verilmez, `isle` yazılmaz.
// Üçünde de `/kurumlar` yasaktır: yönlendirme izlenmez, site emir sayfasını oraya taşırsa yanıt hatadır. 25 Aralık 2026'daki on üç kayıtlı yanıtın hepsi 200'dür.

import { listeAyari, type ListeKurumu } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { emirKutusu, emirMetni } from "../genel-emir";
import { listeBelgeAdaptoru, type KurumEki } from "./liste-belge";

const valilik = (kurum: ListeKurumu, ek: KurumEki = {}) => listeBelgeAdaptoru(kurum, listeAyari(kurum, manifestler)!, { yonlendirmesiz: true, ...ek });

export const sanliurfaValilikAdaptoru = valilik("sanliurfavalilik", { isle: emirMetni, govdeDenetimi: emirKutusu });
export const mersinValilikAdaptoru = valilik("mersinvalilik");
export const giresunValilikAdaptoru = valilik("giresunvalilik");
