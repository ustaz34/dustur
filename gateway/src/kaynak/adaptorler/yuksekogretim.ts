// YÖK usul ve esasları (`sources/yuksekogretim.yaml`): ortak uyarlayıcı `liste-belge.ts`.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { duzMetin, listeBelgeAdaptoru } from "./liste-belge";

export const yuksekogretimAdaptoru = listeBelgeAdaptoru("yuksekogretim", listeAyari("yuksekogretim", manifestler)!, { isle: duzMetin });
