// Reklam Kurulu metninin iki hâli. `sources/reklam.yaml`de `metin: yok` iken metni okuyan yolun sınamaları koşmayı sürdürsün diye bu dosyayı içe aktaran test, metni AÇIK bulur
// (`import "./yardimci/reklam-metni";`). Kapalı hâli isteyen `reklamMetni("yok")` der. Hiçbiri yayımlanan değere bakmaz: metni yeniden açmak yaml'da tek satırdır, testler değişmez.
//
// Paketteki manifest yerinde değişir: uyarlayıcı (`kaynak/adaptorler/reklam.ts`) aynı nesneyi okur, `structuredClone` ile alınan kopya da onu taşır. Vitest her test dosyasını kendi modülleriyle koşar, değişiklik
// başka dosyaya geçmez.

import { listeAyari, type ListeBelgeAyari } from "../../src/kurumlar";
import { manifestler } from "../../src/manifestler";

export function reklamMetni(metin: ListeBelgeAyari["metin"]): void {
  listeAyari("reklam", manifestler)!.metin = metin;
}

reklamMetni("tam");
