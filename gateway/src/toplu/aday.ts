// Tutmayan atıfın yerine konusundan aday (tasarım §7). Hangi atıfa aday aranacağını doğrulama söyler (`KunyeDogrulaDetayi.adayAranir`); burada yalnız nasıl arandığı vardır.
//
// Aday öneridir: sözü desteklediği hiçbir adımda doğrulanmaz, atıfın hükmünü de değiştirmez. `ADAY_SOZU` bu yüzden sabittir ve adayın yanından ayrılmaz.

import type { AracBaglami } from "../araclar/baglam";
import type { Atif } from "../atif-ayikla";
import { yargitayAlani } from "../daire-normal";
import type { Manifestler } from "../manifestler";
import { YALNIZ_ARSIV_NOTU } from "../nereden";
import type { BelgeGorunumu, Zarf } from "../zarf";
import { aramaCoz, belgeCoz, type AdayAramasi } from "./coz";
import type { AdayListesi, Neden } from "./is";
import { aramaKos, kunyeMi, metinKos, sinirla, type AramaKosusu } from "./kosu";
import type { CagriPayi } from "./pay";

export const ADAY_SOZU = "aday; sözünüzü desteklediği doğrulanmadı, metnini okuyun";
/** Bir çağrıda aday aranan atıfın ve bir atıfa yazılan adayın en çoğu. */
export const ADAY_ATIF_AZAMI = 5;
export const ADAY_AZAMI = 3;
const ARSIV_ESZAMANLI = 3;

/** `ad`: işin adı. */
export type AdayIstegi = { ad: string; atif: Atif; konu: string };
/**
 * `liste`: `null` ise konu aranabilir bir söz değildi, arama hiç yapılmadı. `belge`: ilk adayın metninden konuyu anan bölüm. `kalan`: yeniden göndermek işe yarayacaksa aramanın `kalanlar`a yazılacak hâli.
 * `zarflar`: çağrının ortak alanlarına (uyarı, kaynak durumu, ipucu) katılacak yanıtlar.
 */
export type AdaySonucu = { liste: Omit<AdayListesi, "belge_sirasi"> | null; neden: Neden | null; belge: BelgeGorunumu | null; notlar: string[]; kalan: AdayAramasi | null; zarflar: Zarf[] };

/** Atıfın dairesinden alan: öbür alanların kararları tarih sırasında araya girer. Bilinmiyorsa süzülmez. */
function alani(atif: Extract<Atif, { tur: "karar" }>): "hukuk" | "ceza" | "idare" | null {
  return atif.mahkeme === "Danıştay" ? "idare" : yargitayAlani(atif.daire);
}

/** Kanun atıfına mevzuatta, karar atıfına kararlarda aranır. Karar araması tam ifadedir: tek istek harcar ve konuyu anmayan kararı getirmez. */
export function adayAramasi(atif: Atif, konu: string): Pick<AdayAramasi, "arac" | "girdi"> {
  const soz = konu.replace(/["“”„«»]/gu, "").trim();
  if (atif.tur === "kanun") return { arac: "mevzuat_ara", girdi: { ifade: soz } };
  const alan = alani(atif);
  return { arac: "karar_ara", girdi: { metin: `"${soz}"`, ...(alan === null ? {} : { alan: [alan] }) } };
}

const ILK_ADAY = "ilk adayın metni";
const BOS: AdaySonucu = { liste: null, neden: null, belge: null, notlar: [], kalan: null, zarflar: [] };

/** İlk adayın konuyu anan bölümü. Payı yetmezse ya da metin alınamazsa sessizce düşer: aday künyesiyle durur, ajan metnini kendisi ister. */
async function bolumEkle(pay: CagriPayi, m: Manifestler, s: AdaySonucu, konu: string): Promise<AdaySonucu> {
  const [ilk] = s.liste?.kayitlar ?? [];
  if (ilk?.tip !== "karar") return s;
  const is = belgeCoz({ ad: "aday", kimlik: ilk.kimlik }, m);
  if (!is.tamam) return s;
  const { zarf } = await metinKos(pay, { ...is, girdi: { ...is.girdi, ...(ilk.tr_uri === null ? {} : { tr_uri: ilk.tr_uri }), sorgu: konu } });
  const belge = zarf?.belgeler[0];
  if (zarf === null || belge === undefined) return s;
  const gecmiyor = zarf.uyari.includes("extract_eslesme_yok") ? [`${ILK_ADAY}: konu olduğu gibi geçmiyor, yalnız özeti geldi`] : [];
  return { ...s, belge, notlar: [...s.notlar, ...gecmiyor, ...zarf.sorgu_yorumu.notlar.map((n) => `${ILK_ADAY}: ${n}`)], zarflar: [...s.zarflar, zarf] };
}

/**
 * Atıfların adayları, istek sırasıyla. İlk `ADAY_ATIF_AZAMI` atıf aranır, artanı aranmadan kalır. Metin bölümleri bütün aramalardan sonra istenir: pay azsa önce her atıf adayını bulur.
 * Aynı konu aynı araçta bir kez aranır.
 */
export async function adaylariAra(pay: CagriPayi, arac: AracBaglami, istekler: readonly AdayIstegi[]): Promise<AdaySonucu[]> {
  const arsivde = sinirla(ARSIV_ESZAMANLI);
  const arananlar = new Map<string, Promise<AramaKosusu>>();
  let canliSirasi: Promise<unknown> = Promise.resolve();
  let sayi = 0;
  const aramalar = istekler.map(async ({ ad, atif, konu }): Promise<AdaySonucu> => {
    const arama = adayAramasi(atif, konu);
    const is = aramaCoz(arama.arac, arama.girdi, arac.manifestler);
    if (!is.tamam) return BOS;
    const kalan: AdayAramasi = { atif: ad, ...arama };
    if (sayi++ >= ADAY_ATIF_AZAMI) return { ...BOS, liste: { arama: "yapilamadi", soz: ADAY_SOZU, kayitlar: [] }, neden: "istek_payi", kalan };
    const anahtar = JSON.stringify(arama);
    let kosu = arananlar.get(anahtar);
    if (kosu === undefined) {
      kosu = aramaKos(pay, arac, is, { arsivde, canliSirasi });
      arananlar.set(anahtar, kosu);
      canliSirasi = Promise.all([canliSirasi, kosu]); // arşivde biten iş, süren canlı işin önüne geçirmez
    }
    const { kosu: nasil, neden, zarf, yalnizArsiv } = await kosu;
    if (nasil === "gecersiz") return BOS;
    return {
      ...BOS,
      liste: { arama: nasil, soz: ADAY_SOZU, kayitlar: (zarf?.sonuclar ?? []).filter(kunyeMi).slice(0, ADAY_AZAMI) },
      neden,
      notlar: yalnizArsiv ? [`adaylar ${YALNIZ_ARSIV_NOTU}`] : [],
      kalan: nasil === "tam" || neden === "kayit_gelmedi" ? null : kalan,
      zarflar: zarf === null ? [] : [zarf],
    };
  });
  const sonuclar = await Promise.all(aramalar);

  const bolumler = new Map<string, AdaySonucu>();
  const bitenler: AdaySonucu[] = [];
  for (const [i, s] of sonuclar.entries()) {
    if (s.liste === null || s.liste.kayitlar.length === 0) {
      bitenler.push(s);
      continue;
    }
    const { atif, konu } = istekler[i]!;
    const anahtar = JSON.stringify(adayAramasi(atif, konu));
    const biten = bolumler.get(anahtar) ?? (await bolumEkle(pay, arac.manifestler, s, konu));
    bolumler.set(anahtar, biten);
    bitenler.push({ ...biten, kalan: s.kalan });
  }
  return bitenler;
}
