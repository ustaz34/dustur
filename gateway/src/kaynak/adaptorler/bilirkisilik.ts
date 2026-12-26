// Bilirkişilik Daire Başkanlığı genelgeleri (`sources/bilirkisilik.yaml`): ortak uyarlayıcı `liste-belge.ts`, belgenin kimlik denetimi `../genelge.ts`tedir.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { genelgeMetni } from "../genelge";
import { listeBelgeAdaptoru } from "./liste-belge";

export const bilirkisilikAdaptoru = listeBelgeAdaptoru("bilirkisilik", listeAyari("bilirkisilik", manifestler)!, { isle: genelgeMetni });
