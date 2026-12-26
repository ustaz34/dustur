// Rekabet Kurulu kararları (`sources/rekabet.yaml`): ortak uyarlayıcı `liste-belge.ts`, künye ve metin kuralları `../rekabet-karari.ts`.

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { rekabetKunyesi, rekabetMetni, rekabetToplami } from "../rekabet-karari";
import { listeBelgeAdaptoru } from "./liste-belge";

export const rekabetAdaptoru = listeBelgeAdaptoru("rekabet", listeAyari("rekabet", manifestler)!, {
  kunye: rekabetKunyesi,
  kanaryaAlanlari: ["mahkeme", "daire", "karar_no", "karar_tarihi", "tr_uri"],
  toplam: rekabetToplami,
  isle: rekabetMetni,
});
