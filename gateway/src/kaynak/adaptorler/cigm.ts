// Ceza İşleri Genel Müdürlüğü genelgeleri (`sources/cigm.yaml`): ortak uyarlayıcı `liste-belge.ts`, belgenin kimlik denetimi `../genelge.ts`tedir.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { genelgeMetni } from "../genelge";
import { listeBelgeAdaptoru } from "./liste-belge";

export const cigmAdaptoru = listeBelgeAdaptoru("cigm", listeAyari("cigm", manifestler)!, { isle: genelgeMetni });
