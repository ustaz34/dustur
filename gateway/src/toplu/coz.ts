// `toplu_sorgu` girdisinin çözülmesi: öge hangi iştir, başlamak için ne kadar pay ister, bitmeyenler nasıl geri verilir. Saftır; ağ, D1 ve saat yoktur.
//
// Çözülemeyen öge çağrıyı düşürmez, yalnız kendisi geçersizdir. Açıklamalarda girdinin değeri (atıf, adres, sorgu) yinelenmez ve yokluk bildirilmez; yalnız yanlış alanın adı yazar (tekli araçtaki gibi).

import type { z } from "zod";

import { kurumAraIstegi, listeKurumuAktifMi } from "../araclar/kurum-belge";
import { EK_ISTEK_AZAMI, kisaSozler, KurumKarariAraGirdisi, kvkkAktifMi, siteKisaSozIstegi } from "../araclar/kurum-karari";
import { MevzuatAraGirdisi } from "../araclar/mevzuat";
import { TopluSorguGirdisi } from "../araclar/toplu-sorgu";
import { dislananlarsiz } from "../arama-ifadesi";
import { atifAnahtari, atiflariAyiklaDetay, type Atif, type TablodakiKanun } from "../atif-ayikla";
import { girdiDogrula, GirdiHatasi, KararAraGirdisi, yonlendirmeDetayi, type PlanOgesi } from "../federasyon";
import { turDonustur } from "../girdi-donustur";
import { metniSadelestir } from "../karar-metni";
import { KVKK_KURUL } from "../kurul-kvkk";
import { aihmKimligi } from "../aihm";
import { uyusmazlikHali } from "../karar-sabitleri";
import { kurumAdiniCoz } from "../kurum-takma-adlari";
import { LISTE_KURUMLARI, listeAyari, listeKurumuMu } from "../kurumlar";
import type { Manifestler } from "../manifestler";
import { ifadeTuru } from "../mevzuat-konusu";
import { kimligininVeriKaynagi } from "../resmi-veri/kaynaklar";
import { ayristir, DIGER_MEVZUAT_TURLERI } from "../tr-uri";
import type { TopluArac } from "./is";
import { ARAMA_OKUMA_AYIRMA, siteIstegi, type Ihtiyac } from "./pay";

type Gecersiz = { tamam: false; aciklama: string };
const gecersiz = (aciklama: string): Gecersiz => ({ tamam: false, aciklama });

// --- atıf --------------------------------------------------------------------------------------------------------------------

/** `kunyeDogrulaDetay`a atıfla birlikte verilecekler (`AcikAtifBilgisi`, tek atıf için): biri eksik kalırsa geçersiz fıkra, metinden türetilen kanun ya da yanlış kanun adı görülmez. */
export type AtifBilgisi = { gecersizFikra: boolean; tanimdanGelen: TablodakiKanun | null; zincirdenGelen: boolean };

/** Ögedeki tek atıf. `soz`: atfın yazıldığı söz; kanunun adı ondan okunur. Okunan atfın yanında okunamayan bir numara ya da madde varsa öge geçersizdir: yalnız okunanı doğrulamak öbürünü sessizce düşürürdü. */
export function atifCoz(metin: string): { tamam: true; atif: Atif; bilgi: AtifBilgisi; soz: string } | Gecersiz {
  const { atiflar, yerler, ayiklanamayanNumara, cozulemeyenKanunMaddesi, gecersizFikra, tanimdanGelen, zincirdenGelen } = atiflariAyiklaDetay(metin, true);
  const [atif, ikinci] = atiflar;
  if (ikinci !== undefined) return gecersiz("birden çok atıf yazılmış; her ögeye tek atıf yazın");
  if (cozulemeyenKanunMaddesi > 0) return gecersiz("maddenin kanunu okunamadı; örnek: 2004 sayılı Kanun m. 68");
  if (ayiklanamayanNumara > 0) return gecersiz("bir numara okunamadı; mahkeme, esas ve karar numarası yazın");
  if (atif === undefined) return gecersiz("atıf okunamadı; kanun ve madde ya da esas ve karar yazın");
  const anahtar = atifAnahtari(atif);
  const bilgi = { gecersizFikra: gecersizFikra.has(anahtar), tanimdanGelen: tanimdanGelen.get(anahtar) ?? null, zincirdenGelen: zincirdenGelen.has(anahtar) };
  return { tamam: true, atif, bilgi, soz: yerler.get(anahtar) ?? metin };
}

// --- arama ve belge ----------------------------------------------------------------------------------------------------------

export type AramaAraci = Extract<TopluArac, "karar_ara" | "mevzuat_ara" | "kurum_karari_ara">;
export type BelgeAraci = Extract<TopluArac, "karar_getir" | "mevzuat_getir">;

/** Çözülmüş iş. `kovalar`: yalnız asıl kaynağın kovası; yedeğinki yazılsaydı onun engeli işi hiç başlatmazdı. `arsivOnce`: önce yalnız arşivde koşar (mevzuat konusu). */
export type CozulmusIs<A extends TopluArac> = { tamam: true; arac: A; girdi: Record<string, unknown>; ihtiyac: Ihtiyac; kovalar: string[]; arsivOnce: boolean };

/** Yalnız arşive bakan iş (`nereden: "arsiv"`) istek ayırmaz, kova beklemez ve tek yoldan koşar. */
const neredenPayi = <A extends TopluArac>(is: CozulmusIs<A>): CozulmusIs<A> =>
  is.girdi["nereden"] === "arsiv" ? { ...is, ihtiyac: { ...is.ihtiyac, toplam: 0, karar: 0 }, kovalar: [], arsivOnce: false } : is;

const kovasi = (kaynak: string, m: Manifestler): string => (m.kaynaklar as Record<string, { kova: string }>)[kaynak]?.kova ?? kaynak;

/** Alan adı olabilecek söz: girdinin anahtarı açıklamaya ancak böyleyse geçer. */
const ACIKLAMA_AZAMI = 60;
const ALAN_ADI = /^[\p{L}\p{N}_]{1,30}$/u;
/** Girdi şemaya uymuyorsa hangi alanın neden uymadığı; uyuyorsa `null`. Döküm satırı kısadır: yalnız ilk sorun, önsözsüz ve dökümün attığı işaretler olmadan. */
function semaSorunu(sema: z.ZodType, ham: unknown): string | null {
  try {
    girdiDogrula(sema, ham);
    return null;
  } catch (hata) {
    if (!(hata instanceof GirdiHatasi)) throw hata;
    const adlar = typeof ham === "object" && ham !== null ? Object.keys(ham) : [];
    if (!adlar.every((a) => ALAN_ADI.test(a))) return "şemaya uymuyor: bilinmeyen alan";
    const ilk = hata.sorunlar[0]!.replace(/^bilinmeyen alan: (\S+) — bunun yerine: \S+ → (\S+)$/u, "bilinmeyen alan $1; $2 yazın").replace(/[()[\]«»*<>`"\\]/gu, " ");
    return ilk.length <= ACIKLAMA_AZAMI ? ilk : `${ilk.slice(0, ACIKLAMA_AZAMI - 1)}…`;
  }
}

const SEMALAR = { karar_ara: KararAraGirdisi, mevzuat_ara: MevzuatAraGirdisi, kurum_karari_ara: KurumKarariAraGirdisi } as const;

/** Planın siteye göndereceği istek; konu aramasında kaynak başına iki arama vardır (tam ifade ve sözcükler). */
export const planIstegi = (plan: readonly PlanOgesi[]): number =>
  plan.reduce((t, { kaynak, islem, parametreler, konu }) => t + siteIstegi({ kaynak, islem, govde: parametreler }) * (konu === undefined ? 1 : 2), 0);

/** Karar aramasının isteği yönlendirme planından çıkar. */
function kararIhtiyaci(ham: KararAraGirdisi, m: Manifestler): { ihtiyac: Ihtiyac; kovalar: string[] } {
  const g = metniSadelestir(ham).girdi;
  const { plan } = yonlendirmeDetayi(g, m);
  const bedesten = plan.filter((o) => o.kaynak === "bedesten");
  const asil = (bedesten[0] ?? plan[0])?.kaynak;
  // Arşive yalnız ilk sayfada ve tür süzgeci yokken bakılır: metin sıcak katmanda, numara soğuk künyede aranır.
  const arsivde = g.nereden !== "canli" && (g.sayfa ?? 1) === 1 && g.bedesten_turler === undefined && g.mahkeme_turu === undefined;
  const numarali = g.esas_no !== undefined || g.karar_no !== undefined;
  const okuma = arsivde ? (g.metin === undefined ? 0 : ARAMA_OKUMA_AYIRMA) + (numarali || g.metin === undefined ? ARAMA_OKUMA_AYIRMA : 0) : 0;
  return { ihtiyac: { toplam: planIstegi(plan), karar: planIstegi(bedesten), okuma }, kovalar: asil === undefined ? [] : [kovasi(asil, m)] };
}

/** Aramanın girdisi ve payı. Aracın şemasına uymayan ya da aranacak söz taşımayan girdi geçersizdir. */
export function aramaCoz(arac: AramaAraci, ham: unknown, m: Manifestler): CozulmusIs<AramaAraci> | Gecersiz {
  const sorun = semaSorunu(SEMALAR[arac], ham);
  if (sorun !== null) return gecersiz(sorun);
  const girdi = turDonustur(SEMALAR[arac], ham) as Record<string, unknown>;
  const is = (ihtiyac: Ihtiyac, kovalar: string[], arsivOnce = false): CozulmusIs<AramaAraci> => neredenPayi({ tamam: true, arac, girdi, ihtiyac, kovalar, arsivOnce });
  if (arac === "karar_ara") {
    try {
      const { ihtiyac, kovalar } = kararIhtiyaci(girdi as KararAraGirdisi, m);
      return is(ihtiyac, kovalar);
    } catch (hata) {
      if (hata instanceof GirdiHatasi) return gecersiz(ARANAMAZ);
      throw hata;
    }
  }
  if (arac === "mevzuat_ara") {
    const { ifade, mevzuat_no, nereden, sayfa = 1 } = girdi as MevzuatAraGirdisi;
    const aranan = ifade === undefined ? "" : dislananlarsiz(ifade).trim();
    if (ifade !== undefined && !/[\p{L}\p{Nd}]/u.test(aranan)) return gecersiz(ARANAMAZ);
    const arsivde = sayfa === 1 && ifade !== undefined && nereden !== "canli";
    return is({ toplam: 3, karar: 0, okuma: arsivde ? ARAMA_OKUMA_AYIRMA : 0 }, [kovasi("bedesten", m)], arsivde && mevzuat_no === undefined && ifadeTuru(aranan) === "konu");
  }
  const { kurum: yazilan, sorgu = "", sayfa = 1 } = girdi as KurumKarariAraGirdisi;
  const kurum = kurumAdiniCoz(yazilan, m); // tam adla yazılan kurumun payı ve kovası da sayılsın
  if (listeKurumuAktifMi(kurum, m)) {
    const ayar = listeAyari(kurum, m)!;
    const ek = siteKisaSozIstegi(kurum, girdi as KurumKarariAraGirdisi);
    // Başlık alanı olmayan sitede (tihek) ikinci başlık araması yoktur: en çok bir istek ve kısa sözler.
    const asil = kurumAraIstegi(kurum, ayar, girdi as KurumKarariAraGirdisi) - (ek > 0 && ayar.arama?.baslik == null ? 1 : 0);
    return is({ toplam: asil + ek, karar: 0, okuma: 0 }, [kovasi(kurum, m)]);
  }
  if (!kvkkAktifMi(kurum, m)) return is({ toplam: 0, karar: 0, okuma: 0 }, []);
  return is({ toplam: 1 + (sayfa === 1 ? Math.min(EK_ISTEK_AZAMI, kisaSozler(sorgu).length) : 0), karar: 0, okuma: 0 }, [kovasi(KVKK_KURUL, m)]);
}
const ARANAMAZ = "girdide aranacak söz okunamadı";

/** Karar kimliğinin öneki → metnin istendiği kaynak; `korpus:` yalnız arşivdedir. */
const KIMLIK_KAYNAGI: Readonly<Record<string, string | null>> = { yargitay: "yargitay", bedesten: "bedesten", danistay: "bedesten", aym: "aym", kvkk: KVKK_KURUL, uyusmazlik: "uyusmazlik", hudoc: "hudoc", korpus: null, ...Object.fromEntries(LISTE_KURUMLARI.map((k) => [k, k])) };

type BelgeOgesi = NonNullable<TopluSorguGirdisi["belgeler"]>[number];
/** Belgenin aracı ve payı: adres mevzuatınsa `mevzuat_getir`, karar ya da Kurul kararınınsa `karar_getir`. */
export function belgeCoz({ ad: _, ...girdi }: BelgeOgesi, m: Manifestler): CozulmusIs<BelgeAraci> | Gecersiz {
  const { tr_uri, kimlik = "" } = girdi;
  const karar = (kaynak: string | null): CozulmusIs<BelgeAraci> => {
    // Liste kurumunun belgesi iki istektir: künyesi saklı değilse adresi önce listeden bulunur. Metni kapalı Uyuşmazlık kararının künyesi de numara aramasından gelir.
    const ikiIstek = kaynak !== null && (listeKurumuMu(kaynak) || kaynak === "hudoc" || (kaynak === "uyusmazlik" && uyusmazlikHali(m) === "yalniz_kunye"));
    const ihtiyac = kaynak === null ? { toplam: 0, karar: 0, okuma: 0 } : { toplam: ikiIstek ? 2 : 1, karar: kaynak === "bedesten" ? 1 : 0, okuma: 0 };
    return neredenPayi({ tamam: true, arac: "karar_getir", girdi, ihtiyac, kovalar: kaynak === null ? [] : [kovasi(kaynak, m)], arsivOnce: false });
  };
  if (tr_uri === undefined) {
    const onek = aihmKimligi(kimlik.trim()) !== null ? "hudoc" : (/^([a-z]+):/.exec(kimlik.trim())?.[1] ?? "");
    if (Object.hasOwn(KIMLIK_KAYNAGI, onek)) return karar(KIMLIK_KAYNAGI[onek]!);
    return gecersiz(kimligininVeriKaynagi(kimlik, m) === null ? "karar kimliği okunamadı; sonuçtaki kimliği aynen yazın" : "bu kimlik resmi veri aracınındır, toplu sorguda açılmaz");
  }
  const adres = ayristir(tr_uri.trim());
  const tur = adres?.tur;
  if (tur === undefined) return gecersiz("adres okunamadı; sonuçtaki tr uri değerini aynen yazın");
  if (tur === "rg") return gecersiz("Resmî Gazete toplu açılmaz; mevzuat_getir ile tek tek okuyun");
  if (tur === "kanun" || (DIGER_MEVZUAT_TURLERI as readonly string[]).includes(tur)) {
    return neredenPayi({ tamam: true, arac: "mevzuat_getir", girdi, ihtiyac: { toplam: 2, karar: 0, okuma: 0 }, kovalar: [kovasi("bedesten", m)], arsivOnce: false });
  }
  if (tur === "kurul") return karar(listeKurumuMu(adres!.parcalar["kurul"] ?? "") ? adres!.parcalar["kurul"]! : KVKK_KURUL);
  return karar(tur === "aym" ? "aym" : "bedesten");
}

// --- kalanlar ----------------------------------------------------------------------------------------------------------------

/** Yapılamayan aday araması. `atif`: adayı aranan atfın adı. */
export type AdayAramasi = { atif: string; arac: Extract<AramaAraci, "karar_ara" | "mevzuat_ara">; girdi: Record<string, unknown> };

/**
 * Bitmeyen işler, girdi biçiminde ve aynen; iş kalmadıysa `null`. `adlar`: yapılamayan ve yarım kalan işler.
 * Aday araması atıf olarak değil ARAMA olarak yazılır: atıf yeniden doğrulansaydı tutmadığı bilinen madde yine istek harcardı. Şemanın sınırlarına (10 arama, 8.000 karakter) sığmayan aday, konulu atıf olarak kalır;
 * o hâl girdinin alt kümesidir ve her zaman sığar.
 */
export function kalanlariKur(g: TopluSorguGirdisi, { adlar, adayAramalari }: { adlar: ReadonlySet<string>; adayAramalari: readonly AdayAramasi[] }): Record<string, unknown> | null {
  const kalan = <T extends { ad: string }>(liste: readonly T[] | undefined, secilen: ReadonlySet<string>): T[] => (liste ?? []).filter((o) => secilen.has(o.ad));
  const kur = (atiflar: ReadonlySet<string>, adaylar: readonly unknown[]): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries({ atiflar: kalan(g.atiflar, atiflar), aramalar: [...kalan(g.aramalar, adlar), ...adaylar], belgeler: kalan(g.belgeler, adlar) }).filter(([, liste]) => liste.length > 0),
    );

  const dolu = new Set([...(g.atiflar ?? []), ...(g.aramalar ?? []), ...(g.belgeler ?? [])].map((o) => o.ad));
  let no = 0;
  const yeniAd = (): string => {
    do no++;
    while (dolu.has(`aday-${no}`));
    return `aday-${no}`;
  };
  let atiflar: ReadonlySet<string> = new Set([...adlar, ...adayAramalari.map((a) => a.atif)]);
  const yazilan = new Map<string, unknown>();
  for (const { atif, arac, girdi } of adayAramalari) {
    const anahtar = JSON.stringify([arac, girdi]);
    const atifsiz = new Set([...atiflar].filter((ad) => ad !== atif));
    const [oncekiNo, arama] = [no, yazilan.get(anahtar) ?? { ad: yeniAd(), arac, girdi }];
    const deneme = new Map(yazilan).set(anahtar, arama);
    if (TopluSorguGirdisi.safeParse(kur(atifsiz, [...deneme.values()])).success) {
      atiflar = atifsiz;
      yazilan.set(anahtar, arama);
    } else no = oncekiNo;
  }
  const sonuc = kur(atiflar, [...yazilan.values()]);
  return Object.keys(sonuc).length === 0 ? null : sonuc;
}
