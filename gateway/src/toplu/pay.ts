// Toplu çağrının payları: canlı istek, süre ve D1 okuması (tasarım §5, §6).
//
// SAYIM ÇAĞRININ BAĞLAMINDADIR, bekçide değil: bekçi kova başınadır ve isteğin hangi çağrıdan geldiğini bilmez. `payKur` bir kez çağrılır; her iş `ayir` ile kendi bağlamını (`IsPayi.ctx`) alır ve araç işlevleri o
// bağlamla olduğu gibi çalışır. Bağlamın üç alanı değişir:
//   bekci        Kaynağa giden her çağrı `bekciUcu`dan geçer; yedek arama, konunun ikinci isteği, madde ağacı ve `kunye_dogrula`nın gözcüsü de. Sayaç bu yüzden tek yerdedir ve hiçbir yan yoldan atlanmaz.
//   sonAn        `yeniButce` işin süresini çağrının 45. saniyesinde keser; o andan sonra bekçiye yeni istek gitmez.
//   arsiv        `okumaKotasiyla` ortak aylık sayaçtan önce çağrının payına sorar (`okumaPayi`); arşiv kolları da çağrının bitişinde durur (`kalanMs`).
// Bekçinin `durum()` okuması olduğu gibi geçer: kaynağa istek değildir, sayılmaz.
//
// PAY. İş başlarken en az gereksinimi ayrılır (`ayir`); yetmiyorsa iş hiç başlamaz. Süren iş ayrılandan çoğunu isterse boştakini kullanır, başka işe ayrılana dokunamaz. `birak` harcanmayanı geri verir; bırakılan
// işin sıradaki istekleri gitmez. Bekçiye giden istek, sonucu ne olursa olsun harcanmıştır: iade edilseydi tavan delinebilirdi.
//
// ÇİFT İSTEK. Pay bekçiye giden çağrıyı değil siteye giden isteği sayar. Uyuşmazlık Mahkemesi'nin araması iki istektir: form durumunu taşıyan sayfa, sonra arama (`siteIstegi`).
//
// İKİNCİ METİN. Yönetmelik ve tebliğde mevzuat.gov.tr'nin metni Bedesten'inkiyle birlikte istenir (`araclar/mevzuat.ts` `govMetniIste`). İşin en az gereksinimine yazılmaz: yalnız boştaki payı harcar, işin Bedesten'e
// ayrılan yerine dokunmaz (hangisinin önce ulaştığı fark etmez). Boşta pay yoksa gitmez, eldeki metin uyarısıyla döner ve iş tamdır. Kanun, KHK ve CBK'de mevzuat.gov.tr yalnız Bedesten düşünce sorulan yedektir: işin
// kendi payından gider.
//
// RET. Payı yetmeyen istek bekçiye gitmeden `hiz_siniri/istek_payi` alır (`bekci-reddi.ts`: kaynağın engeli değildir). Bekçinin devresini açan bir yanıttan sonra kova bu çağrıda kapanır: sonraki istekler bekçinin açık
// devrede vereceği yanıtı alır ve paydan düşmez.
//
// YANIT VERMEYEN KAYNAK. Zaman aşımı ve kaynağın kendi arızası bekçinin devresini açmaz; ama aynı çağrıda o kaynağı yeniden beklemek kalan işlerin süresini bitirir (27 Aralık 2026: Bedesten düşünce arşivde duran üç
// madde «süre bitti» aldı). Bir istek böyle düşünce ya da iş yanıtını beklemeden bırakınca (`birak`) o servis bu çağrıda yanıtsız sayılır: Bedesten'e giden her iş (ve mevzuat.gov.tr yedeğine giden belge işi) aynı
// sonucu istek göndermeden alır, arşiv yedeğine geçer. Servisin sonraki bir yanıtı işareti kaldırır. Bedesten'in karar ve mevzuat servisleri ayrı tutulur (`servis`): biri düşünce öbürüne yine sorulur, ama kısa
// beklenir (`kisa_bekle`): ikisi de düştüyse iki tam bekleyiş çağrının süresini bitirirdi. Arşivi olmayan kaynak yanıtsız sayılmaz: belgesinin yedeği yoktur, her belge denenir.
//
// BÜLTEN. Reklam Kurulu ya da SPK bülteninin çevrilmesi 2–3 sn işlemci süresi alır: bir çağrıda en çok `BULTEN_PAYI` bülten istenir, konu taraması ile `belgeler` bu payı paylaşır. Payı kalmayan istek öbür payların reddini
// alır, işi `kalanlar`a gider. Alınan yanıt çağrı boyunca tutulur: aynı bülteni isteyen sonraki iş onu paydan düşmeden alır (12 saatlik önbelleğin yazımı arka plandadır, sıradaki iş göremeyebilir). Araç, süresi
// azaldıysa da oraya bakar (`IsPayi.ctx.eldeki`). Belgenin kendi sorunu da tutulur: okunamayan bülten ikinci kez çevrilmez.
//
// 400. Kaynağın 400'ü geçici bir bozukluk da olabilir, hep geri çevireceği bir istek de; tek yanıttan bilinmez. Aynı istek hemen bir kez daha sorulur: ikincisi de 400 ise kesindir, iş onun için bekletilmez. Sayım
// çağrınındır, işin değil: iki kez 400 alan istek bu çağrıda bir daha gitmez, onu isteyen sonraki iş aynı yanıtı paydan düşmeden alır. İşaret çağrılar arasında taşınmaz: `kalanlar` yalnız girdidir, oturumun belleği de
// nesne uyuyunca silinir. Bültenin 400'ü bunun dışındadır: ikinci soru üç bültenlik payın ikisini bir belgeye harcardı ve iki bülteni 400 veren iş hiçbir çağrıda bitmezdi. Bir kez sorulur, belgenin kendi sorunu
// sayılır; öbür bültenler okunur.

import { kotaDurumu } from "../arsiv/kota";
import type { CagriIstegi } from "../bekci";
import { bekciReddi, BULTEN_400, gecici400, IKI_KEZ_400, kapiHatasiMi, yanitsizMi, type CagriDurumu } from "../bekci-reddi";
import { arsivAl, bekciUcu, saatAl, type BekciUcu, type FederasyonBaglami } from "../federasyon";
import { guncelTutulmuyorMu } from "../guncel-metin";
import { bultenKurumuMu } from "../kurumlar";
import type { CagriSonucu, Sebep } from "../tipler";

/** Bir çağrıda bekçiye gidebilecek istek. */
export const ISTEK_PAYI = 12;
/** Bunun Bedesten'de karar araması ya da okuması olabilecek bölümü: 22 saniyede bir dolan jetonu bunlar harcar. */
export const KARAR_PAYI = 3;
/** Bir çağrıda istenebilecek bülten: bir konu taramasının okuduğu kadar (`kurum-belge.ts` `BULTEN_TARAMA`; eşitliği test denetler). */
export const BULTEN_PAYI = 3;
/** İşler çağrının bu anında durur: kaynağa istek gitmez, arşiv kolu başlamaz, ikisinin de süren yanıtı beklenmez. Kalanı döküm ve yanıt içindir. */
export const ISLER_BITIS_MS = 45_000;
/** Bitişe bundan az kaldıysa yeni iş başlatılmaz. */
export const YENI_IS_ESIGI_MS = 4_000;
/** Servisi yanıtsız olduğu için yalnız arşive bakan belgeye bu kadarı yeter: istek göndermez. */
const ARSIV_ESIGI_MS = 1_000;
/** Kararların ve kanunların arşivi bu kovanın yedeğidir: aramalar ve atıflar da yanıt vermediğinde onu yeniden beklemez. */
const ARSIVLI_KOVA = "bedesten";
/** Kanun metninin canlı yedeği (mevzuat.gov.tr). */
const YEDEK_KOVA = "cumhurbaskanligi";
/** İşin yanıtını beklemeden bıraktığı istek en az bu kadar sürdüyse kaynak yanıt vermiyor sayılır (sağlam kaynağın yanıtı birkaç saniyedir). */
const YANITSIZ_ESIGI_MS = 8_000;
/** Bir çağrının okuyabileceği D1 satırı. */
export const OKUMA_PAYI = 5_000_000;
/** Metin araması başına ayrılacak satır (ölçülen en çok 455 bin). */
export const ARAMA_OKUMA_AYIRMA = 500_000;
/** Ortak aylık sayaç (`d1_okunan_satir`) bunu geçtiyse toplu iş koşmaz; tekli araçlar kendi tavanlarına (20 milyar) kadar sürer. */
export const AYLIK_OKUMA_ESIGI = 15_000_000_000;

/** Aylık sayacın yanıtı en çok bu kadar beklenir: okunamayan sayaç çağrının süresini bitirmesin. */
const ESIK_OKUMA_MS = 3_000;

/** İşin başlamak için istediği. `karar`, `toplam`ın içindedir. İkisi de 0 ise iş yalnız arşivdedir: canlı istekleri boştaki paydan da karşılanmaz. */
export type Ihtiyac = { toplam: number; karar: number; okuma: number };

/**
 * Kovanın bu çağrıda neden kapandığı. `kaynak_hizi`: kaynak 429 verdi ya da devre bu yüzden açık; en az iki dakika beklenir. `kaynak_engeli`: kaynak yanıt vermiyor (engel, insan doğrulaması, kesilen bağlantı).
 * İkisi birlikteyse `kaynak_engeli`.
 */
export type KovaEngeli = "kaynak_hizi" | "kaynak_engeli";

export type DusenIstek = Sebep | "gecici_400" | "kapi_hatasi";

export type IsPayi = {
  /** Araç işlevlerine verilecek bağlam. */
  ctx: FederasyonBaglami;
  /**
   * `gonderilen`: bekçiye giden istek.
   * `reddedilen`: istek payı yetmediği için gitmeyen. Yalnız arşiv işinde canlı kolun her isteği buraya düşer: işin yarım kaldığını göstermez.
   * `engelli`: iş, kapanan bir kovaya çarptı ve nedeni.
   * `bekciReddi`: bekçi, kaynağa gitmeden geri çevirdi (`jeton_yok`, `kuyruk_dolu`); yaklaşık 45 sn sonra yer açılır.
   * `dusen`: bunların dışında yanıtsız kalan isteklerin sebepleri; işin beklemeden bıraktığı istek `zaman_asimi`dır. Araç, düşen ek aramasını zarfa yalnız not olarak yazabilir (yedek kaynak, KVKK'nın kısa sözü).
   * `gecici_400`: kaynak 400 verdi, ikinci soruya yer kalmadı. Bu çağrıda iki kez 400 alan istek `http_400`dür; ikisini de başka iş almış olabilir, o zaman `gonderilen` artmaz.
   * `kapi_hatasi`: bekçinin kendi hatası ya da biçimsiz yanıtı; kaynağın okunamayan yanıtıyla aynı sebebi (`ayristirma`) taşır, zarf ikisini ayırmaz.
   * Süre bitince gitmeyen istek burada görünmez: `ctx.sonAn`a bakın.
   */
  iz(): { gonderilen: number; reddedilen: number; engelli: false | KovaEngeli; bekciReddi: boolean; dusen: readonly DusenIstek[] };
  /** Harcanmayan payı geri verir; işin sırada bekleyen ve sonraki istekleri bekçiye gitmez. İdempotenttir. */
  birak(): void;
};

export type CagriPayi = {
  /**
   * `kovalar`: biri bu çağrıda kapandıysa iş başlamaz. Yalnız işin asıl kovası verilir; yedek kova verilirse onun engeli işi hiç başlatmaz.
   * `belge`: iş tek belgenin metnidir; arşivi olan ve yanıt vermez olan serviste de başlamaz, onun yanıtsızlığını ikinci kez beklemez.
   */
  ayir(i: Ihtiyac, kovalar: readonly string[], belge?: boolean): { tamam: true; pay: IsPayi } | { tamam: false; neden: "istek_payi" | "sure" | "okuma_payi" | KovaEngeli };
  /** Çağrının şimdiye dek harcadığı. `satir`: süren sorgularda tahmin, bitenlerde gerçek. */
  sayim(): { istek: number; karar: number; satir: number };
};

/** Bir işin bir kalemdeki hesabı. `ayrilan`, iş bırakılınca 0 olur. */
type Hesap = { ayrilan: number; harcanan: number };
type Is = { istek: Hesap; karar: Hesap; okuma: Hesap };
const AZAMI: Readonly<Record<keyof Is, number>> = { istek: ISTEK_PAYI, karar: KARAR_PAYI, okuma: OKUMA_PAYI };

const ISTEK_REDDI: CagriSonucu = { tamam: false, sebep: "hiz_siniri", ayrinti: "istek_payi" };
const SURE_BITTI: CagriSonucu = { tamam: false, sebep: "zaman_asimi", ayrinti: "arac_butcesi" };
const BIRAKILDI: CagriSonucu = { tamam: false, sebep: "zaman_asimi" };
const KESIN_400: CagriSonucu = { tamam: false, sebep: "http_400", ayrinti: IKI_KEZ_400 };
const BULTEN_REDDI: CagriSonucu = { tamam: false, sebep: "http_400", ayrinti: BULTEN_400 };
/** Bekçinin devresini açan sebepler (`bekci.ts` `DEVRE_ACAN_SEBEPLER` ve `baglanti_kesildi`; eşitliği test denetler). */
const DEVRE_ACAN: ReadonlySet<Sebep> = new Set<Sebep>(["hiz_siniri", "insan_dogrulamasi", "http_403", "http_418", "http_428", "baglanti_kesildi"]);

/** Bekçiye giden çağrının siteye kaç istek olduğu. Uyuşmazlık aramasının boş gövdesi yalnız form sayfasıdır. AİHM metni künyesiyle ikidir; başvuru numarasız araması Türkçede boşsa bir kez daha yapılır. */
export const siteIstegi = ({ kaynak, islem, govde }: { kaynak: string; islem: string; govde: unknown }): number =>
  (kaynak === "uyusmazlik" && islem === "ara" && Object.keys(govde ?? {}).length > 0) || (kaynak === "hudoc" && (islem === "getir" || (islem === "ara" && !("basvuru" in (govde as object)) && !("davali" in (govde as object))))) ? 2 : 1;

/** Bedesten'in jeton harcayan işlemleri (`sources/bedesten.yaml` `hiz.jeton.islemler`). */
const kararIstegiMi = ({ kaynak, islem }: CagriIstegi): boolean => kaynak === "bedesten" && (islem === "ara" || islem === "getir");

/** Yönetmelik ve tebliğin mevzuat.gov.tr'den birlikte istenen ikinci metni mi? */
const ikinciMetinMi = ({ kaynak, islem, govde }: CagriIstegi): boolean =>
  kaynak === "mevzuat_gov" && islem === "metin" && guncelTutulmuyorMu({ tur: String((govde as { tur?: unknown } | null)?.tur) });

const servis = (kova: string, karar: boolean): string => `${kova}/${karar}`;

const bultenIstegiMi = ({ kaynak, islem }: CagriIstegi): boolean => islem === "getir" && bultenKurumuMu(kaynak);
/** Bültenin kendi sorunu: yeniden istenirse aynı yanıtı verir, yine işlemci süresi harcar. */
const BULTEN_SORUNU: ReadonlySet<Sebep> = new Set<Sebep>(["pdf_donusturulemedi", "ayristirma", "ayristirma_kaymasi", "http_400", "http_404"]);

/** Ham bayt tutulmaz: ilk okuyan onu ham arşive vermiştir (önbellekteki yanıt gibi, `kaynak-onbellek.ts` `yanitYaz`). */
export const hamsiz = (veri: unknown): unknown => (typeof veri === "object" && veri !== null && "ham_b64" in veri ? { ...veri, ham_b64: null } : veri);

/** Yanıt biçimsiz de gelebilir (`bekciCagir` onu ayrıca denetler). */
const durumOku = (sonuc: unknown): CagriDurumu => (typeof sonuc === "object" && sonuc !== null ? sonuc : { tamam: false }) as CagriDurumu;

/** Yanıt bekçinin devresini açtıysa ya da açık devreden geldiyse sebebi, yoksa `null`. Bekçinin kendi reddi devre değildir. */
const devreSebebi = (s: CagriDurumu): Sebep | null => (!s.tamam && s.sebep !== undefined && DEVRE_ACAN.has(s.sebep) && bekciReddi(s) === null ? s.sebep : null);

/** Devre sebeplerinin ajana anlatılan nedeni; sebep yoksa `false`. */
const engelNedeni = (sebepler: readonly Sebep[]): false | KovaEngeli => (sebepler.length === 0 ? false : sebepler.every((s) => s === "hiz_siniri") ? "kaynak_hizi" : "kaynak_engeli");

/** Çağrının paylarını kurar; 45 saniye bu anda başlar. Arşiv bağlamı bir kez kurulur, bütün işler onu kullanır (`okumaPayi` işin kendi hesabına yazar). */
export function payKur(ctx: FederasyonBaglami): CagriPayi {
  const saat = saatAl(ctx);
  const kopruluMu = (kaynak: string): boolean => (ctx.manifestler.kaynaklar as Readonly<Record<string, { egress?: string } | undefined>>)[kaynak]?.egress === "kap";
  const sonAn = Math.min(saat.simdi() + ISLER_BITIS_MS, ctx.sonAn ?? Infinity);
  const kalanMs = (): number => sonAn - saat.simdi();
  const arsiv = arsivAl(ctx);
  const isler: Is[] = [];
  /** Bu çağrıda kapanan kova → kapatan sebep. */
  const kapaliKovalar = new Map<string, Sebep>();
  /** Bu çağrıda yanıt vermez olan `servis` → o yanıt. */
  const yanitsizlar = new Map<string, CagriSonucu>();
  /** Kovaya (Bedesten'de `karar` ya da mevzuat servisine) istek gönderilmeyecekse yerine verilecek sonuç. */
  const durduran = (kova: string, karar: boolean, belge: boolean): Extract<CagriSonucu, { tamam: false }> | undefined => {
    const kapatan = kapaliKovalar.get(kova);
    const sonuc = kapatan !== undefined ? ({ tamam: false, sebep: kapatan } as const) : kova === ARSIVLI_KOVA || (belge && kova === YEDEK_KOVA) ? yanitsizlar.get(servis(kova, karar)) : undefined;
    return sonuc?.tamam === false ? sonuc : undefined;
  };
  /** Kaynağın 400 verdiği istek (`anahtar`) → bu çağrıda kaç kez verdiği. Yanıtı gelen istek silinir: bozukluk geçiciydi. */
  const dortyuzler = new Map<string, number>();
  const siralar = new Map<string, Promise<unknown>>();
  let istenenBulten = 0;
  /** Bu çağrıda okunan ya da okunamadığı anlaşılan bültenler (`anahtar` → yanıt). */
  const bultenler = new Map<string, CagriSonucu>();

  /** `is` bu kalemde `miktar` daha harcarsa çağrının payı aşılmaz mı? Süren iş, ayrılanla harcadığının büyüğünü tutar: ayrılanın içindeki harcama iki kez sayılmaz. */
  const sigar = (is: Is, kalem: keyof Is, miktar: number): boolean => {
    const oburleri = isler.reduce((t, o) => (o === is ? t : t + Math.max(o[kalem].ayrilan, o[kalem].harcanan)), 0);
    const { ayrilan, harcanan } = is[kalem];
    return oburleri + Math.max(ayrilan, harcanan + miktar) <= AZAMI[kalem];
  };
  const toplam = (kalem: keyof Is): number => isler.reduce((t, o) => t + o[kalem].harcanan, 0);

  /** Aynı kovadaki istekler art arda gider: bekçinin ortak kuyruğunda en çok bir yerimiz olur. */
  const siraya = (kova: string, gonder: () => Promise<CagriSonucu>): Promise<CagriSonucu> => {
    const soz = (siralar.get(kova) ?? Promise.resolve()).then(gonder);
    siralar.set(
      kova,
      soz.catch(() => undefined), // hata çağırana `soz` ile gider, sırayı kilitlemez
    );
    return soz;
  };

  const isKur = (is: Is, yalnizArsiv: boolean, belge: boolean): IsPayi => {
    let reddedilen = 0;
    let bekciReddetti = false;
    let birakildi = false;
    /** Yanıtı beklenen istekler. `gidis`: bekçiye gönderildiği an; sırada bekleyende yoktur. */
    const bekleyen = new Set<{ servisi: string; gidis?: number }>();
    const engeller: Sebep[] = [];
    const dusen: DusenIstek[] = [];
    const reddet = (): CagriSonucu => {
      reddedilen++;
      return ISTEK_REDDI;
    };
    /** Aynı isteğin bu çağrıda alınmış ve yeniden sorulmayacak yanıtı: iki kez 400 ya da okunmuş (okunamamış) bülten. İşin izine yine yazılır. */
    const eldeki = (anahtar: string): CagriSonucu | undefined => {
      const yanit = (dortyuzler.get(anahtar) ?? 0) >= 2 ? KESIN_400 : bultenler.get(anahtar);
      if (yanit?.tamam === false) dusen.push(yanit.sebep);
      return yanit;
    };
    const bekci = (kova: string): BekciUcu => {
      const ucu = bekciUcu(ctx, kova);
      return {
        durum: () => ucu.durum(),
        cagir: async (istek) => {
          const karar = kararIstegiMi(istek);
          /** Kova durduysa iş nedenini izine yazar. */
          const durdu = (): CagriSonucu | undefined => {
            const sonuc = durduran(kova, karar, belge);
            if (sonuc !== undefined) engeller.push(sonuc.sebep);
            return sonuc;
          };
          if (yalnizArsiv) return (belge ? durdu() : undefined) ?? reddet(); // sırayı beklemeden
          /** İsteği göndermeye gerek ya da yer yoksa sonucu. */
          const gitmeden = (): CagriSonucu | undefined => {
            if (birakildi) return ISTEK_REDDI; // iş bitti: izi değişmez
            if (kalanMs() <= 0) return SURE_BITTI;
            return eldeki(istek.anahtar) ?? durdu();
          };
          const hemen = gitmeden(); // yanıtsız kovanın sırasında bırakılmış istek durabilir: onun arkasında beklenmez
          if (hemen !== undefined) return hemen;
          const kayit: { servisi: string; gidis?: number } = { servisi: servis(kova, karar) };
          bekleyen.add(kayit);
          const soz = siraya(kova, async () => {
            // Sıra beklerken iş bırakılmış, süre dolmuş, kova kapanmış ya da pay bitmiş olabilir: hepsine gönderimden hemen önce yeniden bakılır.
            const simdi = gitmeden();
            if (simdi !== undefined) return simdi;
            const kesin400 = (): boolean => (dortyuzler.get(istek.anahtar) ?? 0) >= 2;
            const bulten = bultenIstegiMi(istek);
            const adet = siteIstegi(istek);
            /** Belge işinin ikinci metni ayrılanın üstünedir: ayrılan, asıl kaynağa kalır. */
            const ustune = belge && ikinciMetinMi(istek) ? Math.max(0, is.istek.ayrilan - is.istek.harcanan) : 0;
            const yerVar = (): boolean => sigar(is, "istek", ustune + adet) && (!karar || sigar(is, "karar", 1)) && (!bulten || istenenBulten < BULTEN_PAYI);
            const sor = async (): Promise<CagriSonucu> => {
              if (ustune > 0) is.istek.ayrilan += adet;
              is.istek.harcanan += adet;
              if (karar) is.karar.harcanan++;
              if (bulten) istenenBulten++;
              kayit.gidis = saat.simdi();
              const giden = istek.arsiv_yedekli === true && yanitsizlar.has(servis(kova, !karar)) ? { ...istek, kisa_bekle: true } : istek;
              // Uyuşmazlık araması ve köprülü kaynak (`egress: kap`: KVKK) uzun süre almaz: belgeler aramalar bitince başlar ve işler 45 sn'de kesilir.
              const yanit = await ucu.cagir(istek.kaynak === "uyusmazlik" || kopruluMu(istek.kaynak) ? { ...giden, kisa_sure: true } : giden).catch((hata: unknown) => {
                dusen.push("baglanti_kesildi");
                throw hata;
              });
              const durum = durumOku(yanit);
              if (gecici400(durum)) dortyuzler.set(istek.anahtar, (dortyuzler.get(istek.anahtar) ?? 0) + 1);
              else if (durum.tamam) dortyuzler.delete(istek.anahtar);
              if (durum.tamam) yanitsizlar.delete(kayit.servisi);
              else if (yanitsizMi(durum)) yanitsizlar.set(kayit.servisi, yanit);
              return yanit;
            };
            if (!yerVar()) return reddet();
            let sonuc = await sor();
            if (bulten && gecici400(durumOku(sonuc))) sonuc = BULTEN_REDDI;
            if (gecici400(durumOku(sonuc)) && !kesin400() && !birakildi && kalanMs() > 0 && yerVar()) sonuc = await sor();
            if (kesin400()) sonuc = KESIN_400;
            const durum = durumOku(sonuc);
            if (bulten && (durum.tamam || (durum.sebep !== undefined && BULTEN_SORUNU.has(durum.sebep) && !kapiHatasiMi(durum)))) bultenler.set(istek.anahtar, sonuc.tamam ? ({ ...sonuc, veri: hamsiz(sonuc.veri) } as CagriSonucu) : sonuc);
            const ret = bekciReddi(durum);
            bekciReddetti ||= ret !== null && ret !== "istek_payi";
            const sebep = devreSebebi(durum);
            if (sebep !== null) {
              kapaliKovalar.set(kova, sebep);
              engeller.push(sebep);
            } else if (!durum.tamam && ret === null) dusen.push(gecici400(durum) ? "gecici_400" : durum.sebep === undefined || kapiHatasiMi(durum) ? "kapi_hatasi" : durum.sebep);
            return sonuc;
          });
          return soz.finally(() => void bekleyen.delete(kayit));
        },
      };
    };
    const okumaPayi = {
      ayir(satir: number): boolean {
        if (!sigar(is, "okuma", satir)) return false;
        is.okuma.harcanan += satir;
        return true;
      },
      uzlastir(tahmin: number, gercek: number): void {
        is.okuma.harcanan += gercek - tahmin;
      },
    };
    return {
      ctx: { ...ctx, sonAn, bekci, eldeki, arsiv: arsiv === null ? null : { ...arsiv, okumaPayi, kalanMs } },
      iz: () => ({ gonderilen: is.istek.harcanan, reddedilen, engelli: engelNedeni(engeller), bekciReddi: bekciReddetti, dusen: [...dusen, ...(bekleyen.size > 0 ? (["zaman_asimi"] as const) : [])] }),
      birak() {
        // Çağrının süresi bittiği için ya da işin kendi hatasıyla bırakılan istek kaynağın yanıtsızlığını göstermez.
        if (!birakildi && kalanMs() > 0) for (const { servisi, gidis } of bekleyen) if (gidis !== undefined && saat.simdi() - gidis >= YANITSIZ_ESIGI_MS) yanitsizlar.set(servisi, BIRAKILDI);
        birakildi = true;
        for (const hesap of [is.istek, is.karar, is.okuma]) hesap.ayrilan = 0;
      },
    };
  };

  return {
    ayir(i, kovalar, belge = false) {
      const yalnizArsiv = i.toplam === 0 && i.karar === 0;
      // Engel önce söylenir: öbür nedenlerde ajan hemen yeniden gönderir, kapalı kovada bu işe yaramaz.
      const engel = engelNedeni(yalnizArsiv ? [] : kovalar.flatMap((k) => (belge ? durduran(k, i.karar > 0, true)?.sebep : kapaliKovalar.get(k)) ?? []));
      if (engel !== false) return { tamam: false, neden: engel };
      if (kalanMs() < (yalnizArsiv && belge && yanitsizlar.size > 0 ? ARSIV_ESIGI_MS : YENI_IS_ESIGI_MS)) return { tamam: false, neden: "sure" };
      const is: Is = { istek: { ayrilan: i.toplam, harcanan: 0 }, karar: { ayrilan: i.karar, harcanan: 0 }, okuma: { ayrilan: i.okuma, harcanan: 0 } };
      if (!sigar(is, "istek", 0) || !sigar(is, "karar", 0)) return { tamam: false, neden: "istek_payi" };
      if (!sigar(is, "okuma", 0)) return { tamam: false, neden: "okuma_payi" };
      isler.push(is);
      return { tamam: true, pay: isKur(is, yalnizArsiv, belge) };
    },
    sayim: () => ({ istek: toplam("istek"), karar: toplam("karar"), satir: toplam("okuma") }),
  };
}

/** Ortak aylık okuma sayacı toplu iş eşiğini geçti mi? Okunamıyorsa `false`: arşiv okumaları zaten aynı sayaca takılır. */
export async function aylikEsikAsildi(ctx: FederasyonBaglami): Promise<boolean> {
  const arsiv = arsivAl(ctx);
  if (arsiv === null) return false;
  const iptal = new AbortController();
  try {
    const durum = await Promise.race([kotaDurumu(arsiv.env.ARSIV_SICAK, arsiv.saat()), saatAl(ctx).bekle(ESIK_OKUMA_MS, iptal.signal).then(() => null)]);
    return durum !== null && durum.d1_okunan_satir.kullanilan > AYLIK_OKUMA_ESIGI;
  } catch {
    return false;
  } finally {
    iptal.abort(); // zamanlayıcı askıda kalmasın
  }
}
