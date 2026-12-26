// Kamu toplu sözleşmeleri (`sources/csgb.yaml`): ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir (`metin: yok`): `getir` istek atmadan `metin_verilmiyor` döner.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { listeBelgeAdaptoru } from "./liste-belge";

export const csgbAdaptoru = listeBelgeAdaptoru("csgb", listeAyari("csgb", manifestler)!);
