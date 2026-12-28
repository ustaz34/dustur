// Kanun geçmişi ve gece takibi gövdelerinin (`tarihce-modulu.ts`) kapıdaki yükleyicisi. `tarihce.ts`ten ayrıdır: `mevzuat.ts` de kullanır (`alinti-tazeligi.ts`), `tarihce.ts` ise `mevzuat.ts`i içe aktarır.

import { hamdanMetin } from "../arsiv/ham-metin";
import { numaraninKanunlari } from "../arsiv/kanun-numarasi";
import { butceyle } from "../arsiv/karar-kolu";
import { baslikAnahtari, degisiklikTemeli, DEGISTIRILEN_AZAMI, mevzuatGrubu, TAKIP_BASLANGIC_GUNU, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_KAYDI_ONEKI, TAKIP_SON_GUN_ADI, TAKIP_SON_OZET_ADI } from "../arsiv/takip";
import { arsivAl, saatAl } from "../federasyon";
import { GirdiHatasi } from "../girdi-hatasi";
import { adiylaKanun } from "../mevzuat-adi";
import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import { aymUri, kanunUri, mevzuatUri } from "../tr-uri";
import { jsonBayt, YANIT_BAYT_HEDEFI, zarfKur } from "./ortak";
import { tarihceModulu } from "./tarihce-yukle";

/** Gövdenin kapıdan aldığı işlevler (`dayanak/tarihce-kopru.ts`). */
const TARIHCE_ORTAK = { aymUri, kanunUri, mevzuatUri, arsivAl, saatAl, butceyle, zarfKur, jsonBayt, YANIT_BAYT_HEDEFI, GirdiHatasi, hamdanMetin, numaraninKanunlari, KAYNAKTA_ORTAK_NOLAR, DEGISTIRILEN_AZAMI, adiylaKanun, baslikAnahtari, degisiklikTemeli, mevzuatGrubu, TAKIP_BASLANGIC_GUNU, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_KAYDI_ONEKI, TAKIP_SON_GUN_ADI, TAKIP_SON_OZET_ADI };
export type TarihceOrtak = typeof TARIHCE_ORTAK;
export type GecmisModulu = Awaited<ReturnType<typeof tarihceModulu>>;

/** Geçmiş ve takip gövdeleri; ilk çağrıda yüklenir. */
export async function gecmisModulu(): Promise<GecmisModulu> {
  const m = await tarihceModulu();
  m.kur(TARIHCE_ORTAK);
  return m;
}
