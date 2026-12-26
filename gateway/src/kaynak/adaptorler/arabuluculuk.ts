// Arabuluculuk Asgari Ücret Tarifesi (`sources/arabuluculuk.yaml`): ortak uyarlayıcı `liste-belge.ts`, belgenin yıl denetimi `../genelge.ts`tedir.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { tarifeMetni } from "../genelge";
import { listeBelgeAdaptoru } from "./liste-belge";

export const arabuluculukAdaptoru = listeBelgeAdaptoru("arabuluculuk", listeAyari("arabuluculuk", manifestler)!, { isle: tarifeMetni });
