// KGK duyuruları (`sources/kgk.yaml`): ortak uyarlayıcı `liste-belge.ts`.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { duzMetin, listeBelgeAdaptoru } from "./liste-belge";

export const kgkAdaptoru = listeBelgeAdaptoru("kgk", listeAyari("kgk", manifestler)!, {
  isle: duzMetin,
  satirTarihli: { bas: '<div class="v2-announcement-item', son: '<div data-role="footer"', yilSecimi: 'id="ContentPlaceHolder1_cmbYear"' },
});
