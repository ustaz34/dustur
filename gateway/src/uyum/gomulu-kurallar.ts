// Pakete gömülen kural kataloğu (`uretilen/kurallar.json`): uyum araçları ve kaynak nöbeti aynı nesneyi buradan alır. İlk kullanımda bir kez ayrıştırılır (`gomulu-json.ts`), Worker açılırken değil.

import { gomuluJson } from "../gomulu-json";
import kurallarJson from "../uretilen/kurallar.json?raw";
import type { Katalog } from "./tipler";

/** Derlenmiş katalog; biçimini derleyici denetler. Nesne ortaktır, değiştirilmez. */
export const gomuluKurallar = gomuluJson<Katalog & { saklama_sozlugu?: unknown }>(kurallarJson);
