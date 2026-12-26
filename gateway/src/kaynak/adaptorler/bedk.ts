// BEDK karar kitabı (`sources/bedk.yaml`): ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir (`metin: yok`): `getir` istek atmadan `metin_verilmiyor` döner.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { listeBelgeAdaptoru } from "./liste-belge";

export const bedkAdaptoru = listeBelgeAdaptoru("bedk", listeAyari("bedk", manifestler)!);
