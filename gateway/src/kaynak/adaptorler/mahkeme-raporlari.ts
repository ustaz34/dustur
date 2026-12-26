// Bölge mahkemelerinin yıllık faaliyet raporları (`sources/{ankara_bam,erzurum_bam,ankara_bim,adana_bam}.yaml`), `resmi_veri` aracının kaynakları: ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir.

import { manifestler } from "../../manifestler";
import { veriListesiAdaptoru } from "./liste-belge";

export const ankaraBamAdaptoru = veriListesiAdaptoru("ankara_bam", manifestler);
export const erzurumBamAdaptoru = veriListesiAdaptoru("erzurum_bam", manifestler);
export const ankaraBimAdaptoru = veriListesiAdaptoru("ankara_bim", manifestler);
export const adanaBamAdaptoru = veriListesiAdaptoru("adana_bam", manifestler);
