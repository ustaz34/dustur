// Kaynak başına kanarya künye alanları: kanaryanın alan kaybı denetimi (`kanarya-sonucu.ts` şart 4) hangi alanların dolu olması gerektiğini ADAPTÖRDEN alır.
//
// Her adaptör, manifestin `kanarya.govde`'sinden o kanaryanın kaydında doldurduğu künye alanlarını bildirir (`Adaptor.kanaryaAlanlari`, `kaynak/kayit.ts`). Bu modül kaynak
// kimliğinden o adaptörü bulur; bekçi (`bekci.ts`) ve kanarya çalıştırıcısı (`kanarya.ts`) aynı kümeyi aynı yerden alır ki değerlendirmeleri ayrışmasın.
//
// Adaptörler burada DOĞRUDAN içe aktarılır (kayıt defteri `kaynak/kayit.ts` değil): kayıt defteri testlerde silinip yeniden kurulabilir ve `adaptorler/index.ts` yan etkisine bağlıdır;
// alan denetimi sessizce kapanmamalıdır. Bir kaynağın adaptörü ya da bildirimi yoksa küme boştur (denetim yok); aktif her kaynağın kümesinin dolu olduğunu
// `test/kanarya-alanlari.test.ts` denetler.

import { abBaskanligiAdaptoru } from "./kaynak/adaptorler/ab-baskanligi";
import { izmirAcikVeriAdaptoru } from "./kaynak/adaptorler/acik-veri";
import { ankaraMeclisAdaptoru } from "./kaynak/adaptorler/ankara-meclis";
import { arabuluculukAdaptoru } from "./kaynak/adaptorler/arabuluculuk";
import { aymAdaptoru } from "./kaynak/adaptorler/aym";
import { bedestenAdaptoru } from "./kaynak/adaptorler/bedesten";
import { bedkAdaptoru } from "./kaynak/adaptorler/bedk";
import { btkAdaptoru } from "./kaynak/adaptorler/btk";
import { sayistayAdaptoru } from "./kaynak/adaptorler/sayistay";
import { bursaBelediyeAdaptoru, denizliBelediyeAdaptoru, gaziantepBelediyeAdaptoru, kayseriBelediyeAdaptoru } from "./kaynak/adaptorler/belediyeler";
import { bilirkisilikAdaptoru } from "./kaynak/adaptorler/bilirkisilik";
import { cellarAdaptoru } from "./kaynak/adaptorler/cellar";
import { cloutAdaptoru } from "./kaynak/adaptorler/clout";
import { hcchAdaptoru } from "./kaynak/adaptorler/hcch";
import { untcAdaptoru } from "./kaynak/adaptorler/untc";
import { cigmAdaptoru } from "./kaynak/adaptorler/cigm";
import { csgbAdaptoru } from "./kaynak/adaptorler/csgb";
import { cteIstatistikAdaptoru } from "./kaynak/adaptorler/cte-istatistik";
import { disisleriArsivAdaptoru } from "./kaynak/adaptorler/disisleri-arsiv";
import { higmAdaptoru } from "./kaynak/adaptorler/higm";
import { hskAdaptoru } from "./kaynak/adaptorler/hsk";
import { kgkAdaptoru } from "./kaynak/adaptorler/kgk";
import { kvkkAdaptoru } from "./kaynak/adaptorler/kvkk";
import { adanaBamAdaptoru, ankaraBamAdaptoru, ankaraBimAdaptoru, erzurumBamAdaptoru } from "./kaynak/adaptorler/mahkeme-raporlari";
import { mevzuatGovAdaptoru } from "./kaynak/adaptorler/mevzuat-gov";
import { rekabetAdaptoru } from "./kaynak/adaptorler/rekabet";
import { reklamAdaptoru } from "./kaynak/adaptorler/reklam";
import { resmiGazeteAdaptoru } from "./kaynak/adaptorler/resmi-gazete";
import { rtukAdaptoru } from "./kaynak/adaptorler/rtuk";
import { bddkAdaptoru } from "./kaynak/adaptorler/bddk";
import { spkAdaptoru } from "./kaynak/adaptorler/spk";
import { tbbAdaptoru } from "./kaynak/adaptorler/tbb";
import { tbmmAdaptoru } from "./kaynak/adaptorler/tbmm";
import { tcmbAdaptoru } from "./kaynak/adaptorler/tcmb";
import { tihekAdaptoru } from "./kaynak/adaptorler/tihek";
import { tufeAdaptoru } from "./kaynak/adaptorler/tufe";
import { hudocAdaptoru } from "./kaynak/adaptorler/hudoc";
import { uyusmazlikAdaptoru } from "./kaynak/adaptorler/uyusmazlik";
import { giresunValilikAdaptoru, mersinValilikAdaptoru, sanliurfaValilikAdaptoru } from "./kaynak/adaptorler/valilikler";
import { yuksekogretimAdaptoru } from "./kaynak/adaptorler/yuksekogretim";
import type { Adaptor } from "./kaynak/kayit";

const ADAPTORLER: Readonly<Record<string, Adaptor>> = {
  ab_baskanligi: abBaskanligiAdaptoru,
  adana_bam: adanaBamAdaptoru,
  ankara_bam: ankaraBamAdaptoru,
  ankara_bim: ankaraBimAdaptoru,
  ankara_meclis: ankaraMeclisAdaptoru,
  arabuluculuk: arabuluculukAdaptoru,
  aym: aymAdaptoru,
  bedesten: bedestenAdaptoru,
  bedk: bedkAdaptoru,
  bilirkisilik: bilirkisilikAdaptoru,
  btk: btkAdaptoru,
  sayistay: sayistayAdaptoru,
  bursabelediye: bursaBelediyeAdaptoru,
  cellar: cellarAdaptoru,
  clout: cloutAdaptoru,
  hcch: hcchAdaptoru,
  untc: untcAdaptoru,
  cigm: cigmAdaptoru,
  csgb: csgbAdaptoru,
  tcmb: tcmbAdaptoru,
  bddk: bddkAdaptoru,
  cte_istatistik: cteIstatistikAdaptoru,
  denizlibelediye: denizliBelediyeAdaptoru,
  disisleri_arsiv: disisleriArsivAdaptoru,
  erzurum_bam: erzurumBamAdaptoru,
  gaziantepbelediye: gaziantepBelediyeAdaptoru,
  higm: higmAdaptoru,
  hsk: hskAdaptoru,
  izmir_acik_veri: izmirAcikVeriAdaptoru,
  kayseribelediye: kayseriBelediyeAdaptoru,
  kgk: kgkAdaptoru,
  kvkk: kvkkAdaptoru,
  mersinvalilik: mersinValilikAdaptoru,
  giresunvalilik: giresunValilikAdaptoru,
  mevzuat_gov: mevzuatGovAdaptoru,
  rekabet: rekabetAdaptoru,
  reklam: reklamAdaptoru,
  resmi_gazete: resmiGazeteAdaptoru,
  rtuk: rtukAdaptoru,
  sanliurfavalilik: sanliurfaValilikAdaptoru,
  spk: spkAdaptoru,
  tbb: tbbAdaptoru,
  tbmm: tbmmAdaptoru,
  tihek: tihekAdaptoru,
  tufe: tufeAdaptoru,
  uyusmazlik: uyusmazlikAdaptoru,
  hudoc: hudocAdaptoru,
  yuksekogretim: yuksekogretimAdaptoru,
};

/** `kaynak`ın kanarya kaydında dolu olması beklenen künye alanları; adaptör/bildirim yoksa boş (alan denetimi yok). `govde` manifestin `kanarya.govde`'sidir (nesne değilse `{}` sayılır). */
export function kanaryaBeklenenAlanlar(kaynak: string, govde: unknown): readonly string[] {
  if (!Object.hasOwn(ADAPTORLER, kaynak)) return [];
  const nesne = typeof govde === "object" && govde !== null && !Array.isArray(govde) ? (govde as Readonly<Record<string, unknown>>) : {};
  return ADAPTORLER[kaynak]!.kanaryaAlanlari?.(nesne) ?? [];
}
