// Reklam Kurulu basın bültenleri (`sources/reklam.yaml`): ortak uyarlayıcı `liste-belge.ts`, bölme ve gerekçe süzgeci `../reklam-bulteni.ts`: karardan yalnız gerekçe, onun da yalnız
// sözlükteki sözcükleri verilir. Etiketleri okunamayan kararın metni verilmez; bunu kararın kendi bölümü söyler, ayrıca uyarı düşmez. Bir sayfasında büyük resim olan bültende hiçbir kararın metni verilmez (`govde_resim_olabilir`); sayfanın yazısı bol da olsa
// bir kararın etiketi resimde kalmış, ardındaki metin yanlış bölüme sayılmış olabilir (`resimHerSayfada`).

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { reklamBulteni } from "../reklam-bulteni";
import { listeBelgeAdaptoru } from "./liste-belge";

export const reklamAdaptoru = listeBelgeAdaptoru("reklam", listeAyari("reklam", manifestler)!, { isle: reklamBulteni, resimHerSayfada: true });
