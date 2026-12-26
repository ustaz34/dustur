// `karsi_tez_tara`nın parçaları arasındaki sözleşme (aday toplama → gruplama → yürütücü).

import type { KarsiTezKarari, Kunye } from "../tipler";

/** Aday karar. `metin: null`: künyesi biliniyor, metni okunmadı. `kol`: metnin (yoksa künyenin) geldiği yer. */
export type KararAdayi = { kunye: Kunye; metin: string | null; kol: "sicak" | "soguk" | "canli" };
/** Metni okunmuş karar. `ust`: içtihadı birleştirme ya da genel kurul kararı. */
export type OkunanKarar = KarsiTezKarari & { ust: boolean };
