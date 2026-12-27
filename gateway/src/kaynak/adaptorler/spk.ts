// SPK bültenleri (`sources/spk.yaml`): ortak uyarlayıcı `liste-belge.ts`. Manifestte `metin: yok` iken yalnız künye verilir, `getir` istek atmadan `metin_verilmiyor` döner; açıkken metin kararlara bölünür ve kapalı sözlükten geçer.
// Bir tablonun başlığı resimde kalmış olabilir: yazısı bol sayfanın büyük resmi de sayılır (`resimHerSayfada`).

import { listeAyari } from "../../kurumlar";
import { manifestler } from "../../manifestler";
import { spkBulteni } from "../spk-bulteni";
import { listeBelgeAdaptoru } from "./liste-belge";

export const spkAdaptoru = listeBelgeAdaptoru("spk", listeAyari("spk", manifestler)!, { isle: spkBulteni, resimHerSayfada: true });
