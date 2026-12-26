// HSK ilke kararları (`sources/hsk.yaml`): ortak uyarlayıcı `liste-belge.ts`.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { duzMetin, listeBelgeAdaptoru } from "./liste-belge";

export const hskAdaptoru = listeBelgeAdaptoru("hsk", listeAyari("hsk", manifestler)!, { isle: duzMetin });
