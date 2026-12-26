// Adaptör kaydı: `kaynakCagirAyrintili` (../cagir.ts) bu dosyayı yan etki için içe aktarır; burada kaydedilen adaptörler çağrılabilir olur.
//
// Her adaptör dosyası (`bedesten.ts`, `aym.ts`, …) `export const <ad>Adaptoru: Adaptor` dışa aktarır ve KENDİSİ `kaydet` ÇAĞIRMAZ;
// kayıt yalnız burada yapılır. Bedesten mevzuat işlemleri (`bedesten-mevzuat.ts`) `bedestenAdaptoru.islemler` içindedir, ayrı kaydı yoktur.
//
// Kayıtlı olmak çağrılabilir olmak demek değildir: manifestte `durum !== "aktif"` olan kaynak ağa çıkmadan `kaynak_aktif_degil` döner.

import { kaydet } from "../kayit";
import { abBaskanligiAdaptoru } from "./ab-baskanligi";
import { izmirAcikVeriAdaptoru } from "./acik-veri";
import { ankaraMeclisAdaptoru } from "./ankara-meclis";
import { arabuluculukAdaptoru } from "./arabuluculuk";
import { aymAdaptoru } from "./aym";
import { bedestenAdaptoru } from "./bedesten";
import { bedkAdaptoru } from "./bedk";
import { bursaBelediyeAdaptoru, denizliBelediyeAdaptoru, gaziantepBelediyeAdaptoru, kayseriBelediyeAdaptoru } from "./belediyeler";
import { bilirkisilikAdaptoru } from "./bilirkisilik";
import { cellarAdaptoru } from "./cellar";
import { cloutAdaptoru } from "./clout";
import { hcchAdaptoru } from "./hcch";
import { untcAdaptoru } from "./untc";
import { cigmAdaptoru } from "./cigm";
import { csgbAdaptoru } from "./csgb";
import { cteIstatistikAdaptoru } from "./cte-istatistik";
import { disisleriArsivAdaptoru } from "./disisleri-arsiv";
import { higmAdaptoru } from "./higm";
import { hskAdaptoru } from "./hsk";
import { kgkAdaptoru } from "./kgk";
import { kvkkAdaptoru } from "./kvkk";
import { adanaBamAdaptoru, ankaraBamAdaptoru, ankaraBimAdaptoru, erzurumBamAdaptoru } from "./mahkeme-raporlari";
import { mevzuatGovAdaptoru } from "./mevzuat-gov";
import { rekabetAdaptoru } from "./rekabet";
import { reklamAdaptoru } from "./reklam";
import { resmiGazeteAdaptoru } from "./resmi-gazete";
import { rtukAdaptoru } from "./rtuk";
import { spkAdaptoru } from "./spk";
import { tbbAdaptoru } from "./tbb";
import { tbmmAdaptoru } from "./tbmm";
import { tihekAdaptoru } from "./tihek";
import { uyusmazlikAdaptoru } from "./uyusmazlik";
import { giresunValilikAdaptoru, mersinValilikAdaptoru, sanliurfaValilikAdaptoru } from "./valilikler";
import { yuksekogretimAdaptoru } from "./yuksekogretim";

kaydet(bedestenAdaptoru);
kaydet(aymAdaptoru);
kaydet(mevzuatGovAdaptoru);
kaydet(resmiGazeteAdaptoru);
kaydet(kvkkAdaptoru);
kaydet(reklamAdaptoru);
kaydet(rekabetAdaptoru);
kaydet(spkAdaptoru);
kaydet(rtukAdaptoru);
kaydet(tbbAdaptoru);
kaydet(hskAdaptoru);
kaydet(csgbAdaptoru);
kaydet(cigmAdaptoru);
kaydet(higmAdaptoru);
kaydet(arabuluculukAdaptoru);
kaydet(bilirkisilikAdaptoru);
kaydet(yuksekogretimAdaptoru);
kaydet(tihekAdaptoru);
kaydet(kgkAdaptoru);
kaydet(bedkAdaptoru);
kaydet(uyusmazlikAdaptoru);
kaydet(bursaBelediyeAdaptoru);
kaydet(kayseriBelediyeAdaptoru);
kaydet(gaziantepBelediyeAdaptoru);
kaydet(denizliBelediyeAdaptoru);
kaydet(sanliurfaValilikAdaptoru);
kaydet(mersinValilikAdaptoru);
kaydet(giresunValilikAdaptoru);
// Resmî veri kaynakları (`resmi_veri` aracı).
kaydet(abBaskanligiAdaptoru);
kaydet(disisleriArsivAdaptoru);
kaydet(cteIstatistikAdaptoru);
kaydet(cellarAdaptoru);
kaydet(hcchAdaptoru);
kaydet(cloutAdaptoru);
kaydet(tbmmAdaptoru);
kaydet(untcAdaptoru);
kaydet(izmirAcikVeriAdaptoru);
kaydet(ankaraBamAdaptoru);
kaydet(erzurumBamAdaptoru);
kaydet(ankaraBimAdaptoru);
kaydet(adanaBamAdaptoru);
kaydet(ankaraMeclisAdaptoru);
