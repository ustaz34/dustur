// Hukuk İşleri Genel Müdürlüğü genelgeleri (`sources/higm.yaml`): ortak uyarlayıcı `liste-belge.ts`, belgenin kimlik denetimi `../genelge.ts`tedir.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { genelgeMetni } from "../genelge";
import { listeBelgeAdaptoru } from "./liste-belge";

export const higmAdaptoru = listeBelgeAdaptoru("higm", listeAyari("higm", manifestler)!, { isle: genelgeMetni, suzulenSayilmaz: true });
