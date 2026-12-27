// Pakete gömülen süre kataloğu (`uretilen/sureler.json`): `hesapla` ve kaynak nöbeti aynı nesneyi buradan alır. İlk kullanımda bir kez ayrıştırılır (`gomulu-json.ts`), Worker açılırken değil.

import { gomuluJson } from "../gomulu-json";
import surelerJson from "../uretilen/sureler.json?raw";
import type { SureKatalogu } from "./tipler";

/** Derlenmiş katalog; biçimini derleyici denetler. Nesne ortaktır, değiştirilmez. */
export const gomuluSureler = gomuluJson<SureKatalogu>(surelerJson);
