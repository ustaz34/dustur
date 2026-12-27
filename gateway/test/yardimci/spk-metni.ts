// SPK bülteninin metninin iki hâli (`reklam-metni.ts`in eşi). Bu dosyayı içe aktaran test metni KAPALI bulur; açık hâli isteyen `spkMetni("tam")` der. Hiçbiri yayımlanan değere bakmaz:
// metni kapatmak ya da açmak yaml'da tek satırdır, testler değişmez.

import { listeAyari, type ListeBelgeAyari } from "../../src/kurumlar";
import { manifestler } from "../../src/manifestler";

export function spkMetni(metin: ListeBelgeAyari["metin"]): void {
  listeAyari("spk", manifestler)!.metin = metin;
}

spkMetni("yok");
