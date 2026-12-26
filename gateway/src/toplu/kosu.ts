// Toplu çağrının tek işi: payını alır, çağrının bitişiyle yarışır, payını geri verir. İşin tam mı yarım mı koştuğuna ve nedenine burada karar verilir; aday araması, aramalar ve belgeler aynı yoldan geçer.

import type { AracBaglami } from "../araclar/baglam";
import { kararAraZarfi, kararGetirZarfi } from "../araclar/karar";
import type { KonuKapsami } from "../araclar/kurum-belge";
import { kurumKarariAraDetay } from "../araclar/kurum-karari";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../araclar/mevzuat";
import { MAX_TOKEN_AZAMI } from "../araclar/ortak";
import { OKUMA_KOTASI_UYARISI } from "../arsiv/okuma-kotasi";
import { BULTEN_400, IKI_KEZ_400 } from "../bekci-reddi";
import { DerinlikHatasi, tokenTahmini } from "../derinlik";
import { bekciUcu, GirdiHatasi, saatAl, UYUSMAZLIK_METIN_NOTU, type FederasyonBaglami } from "../federasyon";
import type { IstekEngeli } from "../kunye-dogrula";
import { VERILMIYOR_NOTU } from "../kurum-getir";
import { istanbulZamani, type CagriSonucu, type Kunye, type KurumBelgesi, type MevzuatKunye, type Sebep, type Sonuc } from "../tipler";
import { ayristir } from "../tr-uri";
import { ajanIpucu, ARSIV_KAYNAGI, Zarf } from "../zarf";
import type { AramaAraci, BelgeAraci, CozulmusIs } from "./coz";
import type { Kosu, Metinsizlik, Neden, NedenHali, TopluArac } from "./is";
import { hamsiz, type CagriPayi, type Ihtiyac, type IsPayi } from "./pay";

/**
 * İşler çağrının bitişinden bu kadar sonra bırakılır. Bitişte her iş kendi bütçesiyle zaten durur ve eldekini verir; `kunyeDogrula` bundan sonra yanıtsız kovanın devresini de okur (en çok 1 sn). Yarış tam
 * bitişte koşulsaydı o eldeki de atılır, harcanmış istekler boşa giderdi.
 */
export const YARIS_PAYI_MS = 2_000;

export const YALNIZ_ARSIV_NOTU = "yalnız arşivde arandı, canlı kaynağa sorulmadı";

/** Aynı anda en çok `n` iş koşturur; bekleyenler geliş sırasıyla başlar. */
export type Sinir = <T>(is: () => Promise<T>) => Promise<T>;
export function sinirla(n: number): Sinir {
  let acik = 0;
  const bekleyenler: (() => void)[] = [];
  return async (is) => {
    if (acik < n) acik++;
    else await new Promise<void>((basla) => void bekleyenler.push(basla)); // biten iş yerini doğrudan sıradakine bırakır
    try {
      return await is();
    } finally {
      const siradaki = bekleyenler.shift();
      if (siradaki === undefined) acik--;
      else siradaki();
    }
  };
}

type Bitmeyen = { tamam: false; neden: Neden; gecersiz: boolean };
/** Bitince verilen `is`, işin izini (`iz()`) ve bağlamını taşır; payı geri verilmiştir. */
type Biten<T> = { tamam: true; deger: T; is: IsPayi };

/** İşi payıyla koşturur. Beklenmeyen hata yalnız bu işi düşürür; günlüğe girdisi yazılmaz. */
export async function isiKos<T>(pay: CagriPayi, arac: TopluArac, ihtiyac: Ihtiyac, kovalar: readonly string[], islev: (ctx: FederasyonBaglami) => Promise<T>): Promise<Biten<T> | Bitmeyen> {
  const alinan = pay.ayir(ihtiyac, kovalar);
  if (!alinan.tamam) return { tamam: false, neden: alinan.neden, gecersiz: false };
  const is = alinan.pay;
  const saat = saatAl(is.ctx);
  const iptal = new AbortController();
  const soz = (async () => islev(is.ctx))();
  soz.catch(() => undefined); // yarışı kaybedenin geç gelen hatası sahipsiz kalmasın
  try {
    const sure = saat.bekle(is.ctx.sonAn! - saat.simdi() + YARIS_PAYI_MS, iptal.signal).then(() => null);
    const biten = await Promise.race([soz.then((deger) => ({ deger })), sure]);
    return biten === null ? { tamam: false, neden: "sure", gecersiz: false } : { tamam: true, deger: biten.deger, is };
  } catch (hata) {
    if (hata instanceof GirdiHatasi || hata instanceof DerinlikHatasi) return { tamam: false, neden: "girdi_hatasi", gecersiz: true };
    console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "arac_hatasi", islem: arac }));
    return { tamam: false, neden: "ic_hata", gecersiz: false };
  } finally {
    iptal.abort(); // zamanlayıcı askıda kalmasın
    is.birak();
  }
}

/**
 * Kaynağın yanıt verdiği ama kaydın gelmediği sebepler: bu adres, numara ya da süzgeçle kayıt yok, istenen sayfa toplamın ya da kaynağın tavanının ötesinde (`http_400`), yanıt okunamadı ya da kaynak bağlı değil. Aynı girdi aynı yanıtı alacağı için ajana «yeniden gönder» denmez
 * (tasarım §9); listede olmayan sebep `kaynak_engeli`dir. Kaynağın kendi 400'ü de zarfta `http_400` yazar: iki kez aldıysa (bültende bir kez) buradadır, bir kez aldıysa izde `gecici_400`dür ve listede değildir. Bekçinin kendi hatası da zarfta `ayristirma` yazar, izde `kapi_hatasi`dır.
 */
const KAYIT_GELMEYEN: ReadonlySet<IstekEngeli> = new Set<Sebep>(["indeks_yok", "http_404", "kaynak_aktif_degil", "izin_bekliyor", "ayristirma", "ayristirma_kaymasi", "pdf_donusturulemedi", "http_400"]);

/** Alınamayan yanıtın nedeni. Zaman aşımı süre bittiyse çağrının kendi bitişidir, bitmediyse kaynağındır. `null`: sebebi bilinmiyor. */
export function engelNedeni(engel: IstekEngeli | null, sureBitti: boolean): Neden {
  if (engel === "istek_payi") return "istek_payi";
  if (engel === "jeton_yok" || engel === "kuyruk_dolu") return "hiz_siniri";
  if (engel === "hiz_siniri") return "kaynak_hizi";
  if (engel === "kapi_hatasi") return "kapi_hatasi";
  if (engel === "zaman_asimi" && sureBitti) return "sure";
  return engel !== null && KAYIT_GELMEYEN.has(engel) ? "kayit_gelmedi" : "kaynak_engeli";
}

export const sureBittiMi = (is: IsPayi): boolean => saatAl(is.ctx).simdi() >= is.ctx.sonAn!;

/**
 * Nedenler, en uzun bekletenden en kısasına (g3 incelemesi, beşinci koşul). Birden çok neden varsa ilki yazılır: ajan erken gönderirse iş yine düşer. `kayit_gelmedi` sondadır: öbürlerinden biri varken yeniden
 * göndermek işe yarar.
 */
const BEKLETME_SIRASI: readonly Neden[] = ["kaynak_engeli", "kaynak_hizi", "kapi_hatasi", "hiz_siniri", "sure", "istek_payi", "okuma_payi", "kayit_gelmedi"];
export const enUzunBekleten = (...nedenler: (Neden | null)[]): Neden | null => BEKLETME_SIRASI.find((n) => nedenler.includes(n)) ?? null;

const canlilar = (z: Zarf) => z.kaynaklar_durumu.filter((k) => k.kaynak !== ARSIV_KAYNAGI);
const canliDusenler = (z: Zarf) => canlilar(z).filter((k) => k.durum === "erisilemedi");

const BAGLI_OLMAYAN: ReadonlySet<Sebep> = new Set<Sebep>(["kaynak_aktif_degil", "izin_bekliyor"]);
/** İşin sorulabilecek canlı kaynağı yok mu? İstek hiç gitmedi: «kayıt gelmedi» denseydi sorulmuş sanılırdı. Kapalı kaynağın süzgeci yazıldıysa zarfta kaynak satırı da yoktur, sebep zarfındır. */
export function bagliDegilMi(z: Zarf): boolean {
  const sebepler = canlilar(z).length === 0 ? [z.sebep] : canlilar(z).map((k) => k.sebep);
  return sebepler.every((s) => s !== null && BAGLI_OLMAYAN.has(s));
}

/**
 * İşin eksik kalma nedeni; eksiksizse `null`. Zarftaki iki sebep kaynağın değil çağrının olabilir, izde ya da saatte karşılığı varsa sayılmaz: gönderilmeyen istek `hiz_siniri`, süre bitince yarım kalan istek
 * `zaman_asimi` görünür (`sureYetmedi`: çağrının bitişine varmadan aracın kendisi durdu). `yalnizArsiv` işinde canlı kolun her isteği reddedilir, bu eksiklik değildir.
 */
export function eksikNedeni(is: IsPayi, z: Zarf, yalnizArsiv = false, sureYetmedi = false): Neden | null {
  const { engelli, reddedilen, bekciReddi, dusen } = is.iz();
  const bitti = sureBittiMi(is);
  const sure = bitti ? "sure" : null;
  if (yalnizArsiv) return sure;
  const dusenler = canliDusenler(z).map((k) => k.sebep ?? z.sebep);
  if (dusenler.length === 0 && z.durum === "kaynak_erisilemedi") dusenler.push(z.sebep);
  const kaynak = dusenler.map((sebep) => (sebep === "hiz_siniri" && (reddedilen > 0 || bekciReddi) ? null : engelNedeni(sebep, bitti || sureYetmedi)));
  return enUzunBekleten(engelli === false ? null : engelli, bekciReddi ? "hiz_siniri" : null, sure, reddedilen > 0 ? "istek_payi" : null, dusen.includes("gecici_400") ? "kaynak_engeli" : null, dusen.includes("kapi_hatasi") ? "kapi_hatasi" : null, ...kaynak);
}

// --- arama -------------------------------------------------------------------------------------------------------------------

export const kunyeMi = (s: Sonuc): s is Kunye | MevzuatKunye => s.tip === "karar" || s.tip === "mevzuat";
/** İş satırının kaydı: künye ya da kurum belgesi (bülten). Aday listesine yalnız künye girer. */
export const kayitMi = (s: Sonuc): s is Kunye | MevzuatKunye | KurumBelgesi => kunyeMi(s) || s.tip === "kurum_belgesi";

/** `zarf`: kaynağın yanıtı; iş hiç koşmadıysa ya da yanıtı gelmediyse `null`. `yalnizArsiv`: konu arşivde bulundu, canlı kaynağa sorulmadı. `kapsam`: konu kurum bültenlerinde arandıysa nereye bakıldığı. */
export type AramaKosusu = { kosu: Kosu; neden: Neden | null; zarf: Zarf | null; yalnizArsiv: boolean; kapsam?: KonuKapsami };

const bitmedi = (b: Bitmeyen): AramaKosusu => ({ kosu: b.gecersiz ? "gecersiz" : "yapilamadi", neden: b.neden, zarf: null, yalnizArsiv: false });

/** Arşive bakılamadıysa nedeni. Kayıt gelen işte yalnız uyarıdır (döküm «arşive tam bakılamadı» der); kayıt gelmeyen işte boşluğu açıklayabilecek tek yer odur. */
function arsivEksigi(z: Zarf): Neden | null {
  if (z.uyari.includes(OKUMA_KOTASI_UYARISI)) return "okuma_payi";
  return z.kaynaklar_durumu.some((k) => k.kaynak === ARSIV_KAYNAGI && k.durum === "erisilemedi") ? "kaynak_engeli" : null;
}

/** Eksik kalan iş içerik verdiyse yarımdır, vermediyse yapılamamıştır (boş sayfa «yok» okunmasın). Kaynağın yanıt verip kayıt vermediği iş koşmuştur: içeriksiz de yarımdır, satırı aracın notlarını taşır. */
const eksikKosu = (bos: boolean, neden: Neden): Kosu => (bos && neden !== "kayit_gelmedi" ? "yapilamadi" : "yarim");

/**
 * Araç bir ek aramasını yapamayınca zarf «sonuç yok» diyebilir: süresi yetmeyeni araç `sureYetmedi` ile, yanıtsız kalan isteği payın izi (`dusen`) söyler. Kaynağın yanıt verip kayıt vermediği ek arama, öbür
 * aramalar kayıt getirdiyse eksiklik sayılmaz: yeniden göndermek aynı sonucu verir.
 */
function degerlendir({ deger: { zarf, sureYetmedi, kapsam }, is }: Biten<{ zarf: Zarf; sureYetmedi: boolean; kapsam?: KonuKapsami }>): AramaKosusu {
  const bos = !zarf.sonuclar.some(kayitMi);
  const dusen = is.iz().dusen.map((sebep) => engelNedeni(sebep, sureBittiMi(is)));
  const neden = enUzunBekleten(eksikNedeni(is, zarf, false, sureYetmedi), sureYetmedi ? "sure" : null, ...dusen.filter((n) => bos || n !== "kayit_gelmedi"), bos ? arsivEksigi(zarf) : null);
  return { kosu: neden === null ? "tam" : eksikKosu(bos, neden), neden, zarf, yalnizArsiv: false, ...(kapsam === undefined ? {} : { kapsam }) };
}

/** Toplu işin her mevzuat araması buradan geçer: yakın madde üretilmez, ne notu ne ikinci arşiv araması olur (iş satırında yeri yoktur). Girdideki `kanun_dili`nin kullanılmadığını aracın notu söyler. */
const mevzuattaAra = (ctx: FederasyonBaglami, girdi: Record<string, unknown>): Promise<Zarf> => mevzuatAraZarfi(ctx, girdi, { yakinMaddeler: false });

const maddeliMi = (s: Sonuc): boolean => s.tip === "mevzuat" && (s.eslesen_maddeler ?? []).length > 0;

/**
 * Konuyu yalnız arşivde arar; eşleşen madde yoksa `null`. Zarftan canlı kolun izi silinir: kaynağa hiç sorulmadı, «yanıt vermedi» denmez. Canlı kolun notları, aynı aramanın arşivsiz koşusundan bilinir; istekleri
 * bekçiye gitmeden reddedildiği için bu koşu bedavadır.
 */
async function yalnizArsivdeAra(ctx: FederasyonBaglami, girdi: Record<string, unknown>): Promise<Zarf | null> {
  const zarf = await mevzuattaAra(ctx, girdi);
  if (!zarf.sonuclar.some(maddeliMi)) return null;
  const canli = new Set((await mevzuattaAra({ ...ctx, arsiv: null }, girdi)).sorgu_yorumu.notlar);
  const kaynaklarDurumu = zarf.kaynaklar_durumu.filter((k) => k.kaynak === ARSIV_KAYNAGI);
  return Zarf.parse({
    ...zarf,
    kaynak: ARSIV_KAYNAGI,
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: [YALNIZ_ARSIV_NOTU, ...zarf.sorgu_yorumu.notlar.filter((n) => !canli.has(n))] },
    toplam: null, // sayı yalnız arşivin verdiğidir, kaynağın toplamı bilinmiyor
    agent_action_hint: ajanIpucu({ durum: zarf.durum, uyari: zarf.uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: zarf.kapsam_notu }),
  });
}

/** Aynı aşamadaki aramaların sırası. `arsivde`: yalnız arşive bakan işlerin ortak sınırı. `canliSirasi`: işin kovasını kullanan önceki işler bitince çözülür. */
export type AramaSirasi = { arsivde: Sinir; canliSirasi: Promise<unknown> };

/** Mevzuat konusu önce yalnız arşivde aranır (canlı istek harcamaz). Eşleşen madde gelmediyse iş bir kez olağan yoldan koşar; arşiv orada yeniden okunur, payı ayrıca ayrılır. */
export async function mevzuatKonusuAra(pay: CagriPayi, is: CozulmusIs<AramaAraci>, sira: AramaSirasi): Promise<AramaKosusu> {
  const arsivden = await sira.arsivde(() => isiKos(pay, is.arac, { toplam: 0, karar: 0, okuma: is.ihtiyac.okuma }, [], (ctx) => yalnizArsivdeAra(ctx, is.girdi)));
  if (!arsivden.tamam) return bitmedi(arsivden);
  if (arsivden.deger !== null) {
    const neden = eksikNedeni(arsivden.is, arsivden.deger, true);
    return { kosu: neden === null ? "tam" : "yarim", neden, zarf: arsivden.deger, yalnizArsiv: true };
  }
  await sira.canliSirasi;
  const canli = await isiKos(pay, is.arac, is.ihtiyac, is.kovalar, async (ctx) => ({ zarf: await mevzuattaAra(ctx, is.girdi), sureYetmedi: false }));
  return canli.tamam ? degerlendir(canli) : bitmedi(canli);
}

/** `arac`: aracın bağlamı; kurul araması payın bağlamında olmayan alanları ondan alır. */
export async function aramaKos(pay: CagriPayi, arac: AracBaglami, is: CozulmusIs<AramaAraci>, sira: AramaSirasi): Promise<AramaKosusu> {
  if (is.arsivOnce) return mevzuatKonusuAra(pay, is, sira);
  await sira.canliSirasi;
  const biten = await isiKos(pay, is.arac, is.ihtiyac, is.kovalar, async (ctx) => {
    if (is.arac === "kurum_karari_ara") return kurumKarariAraDetay({ ...ctx, env: arac.env, manifestler: arac.manifestler }, is.girdi);
    return { zarf: await (is.arac === "karar_ara" ? kararAraZarfi(ctx, is.girdi) : mevzuattaAra(ctx, is.girdi)), sureYetmedi: false };
  });
  return biten.tamam ? degerlendir(biten) : bitmedi(biten);
}

// --- metin -------------------------------------------------------------------------------------------------------------------

/**
 * Belgelerin ortak belleği, bir çağrılık. `yanitlar`: kaynağın verdiği yanıtlar (isteğin `anahtar`ı ile): aynı kanunun künyesi ve metni bir kez istenir, metni uzatmak için ikinci kez okunan belge istek harcamaz.
 * 12 saatlik önbellek bunun yerini tutmaz: yazımı arka plandadır, sıradaki belge onu göremeyebilir. Hata tutulmaz. `okunan`: metni alınmış mevzuat; maddesi pay bitince de gelir.
 */
export type BelgeBellegi = { yanitlar: Map<string, CagriSonucu>; okunan: Set<string> };
export const belgeBellegi = (): BelgeBellegi => ({ yanitlar: new Map(), okunan: new Set() });

function bellekli(ctx: FederasyonBaglami, { yanitlar }: BelgeBellegi): FederasyonBaglami {
  return {
    ...ctx,
    bekci: (kova) => {
      const ucu = bekciUcu(ctx, kova);
      return {
        durum: () => ucu.durum(),
        cagir: async (istek) => {
          const eski = yanitlar.get(istek.anahtar);
          if (eski !== undefined) return eski;
          const yanit = await ucu.cagir(istek);
          if (yanit?.tamam === true) yanitlar.set(istek.anahtar, { ...yanit, veri: hamsiz(yanit.veri) });
          return yanit;
        },
      };
    },
  };
}

/** Mevzuatın maddesiz adresi; karar ve kimlikli belge için `null`. */
function mevzuatAdresi({ arac, girdi }: CozulmusIs<BelgeAraci>): string | null {
  const adres = arac === "mevzuat_getir" && typeof girdi["tr_uri"] === "string" ? ayristir(girdi["tr_uri"].trim()) : null;
  return adres?.parcalar["no"] === undefined ? null : `${adres.tur}/${adres.parcalar["no"]}`;
}

/** `metinsiz`: belge bulundu, metni yanıtta yok (`kurum-getir.ts`); künyesi zarfın `sonuclar`ındadır. */
export type MetinKosusu = { kosu: Kosu; neden: Neden | null; nedenHali: NedenHali | null; zarf: Zarf | null; metinsiz?: Metinsizlik };

const metinsizligi = (z: Zarf): Metinsizlik | null =>
  z.durum !== "sonuc_var" || z.belgeler.length > 0 || !z.sonuclar.some(kayitMi) ? null : z.sorgu_yorumu.notlar.some((n) => n === VERILMIYOR_NOTU || n === UYUSMAZLIK_METIN_NOTU) ? "verilmiyor" : "okunamadi";

/** Kaynağın iki kez geri çevirdiği belgenin nedeni notlarında yoksa eklenir: karar metninin tekli aracı 400'ün ayrıntısını yazmaz. */
function retNotuyla(zarf: Zarf, is: IsPayi): Zarf {
  const { sorgu_yorumu: yorum } = zarf;
  if (!is.iz().dusen.includes("http_400") || yorum.notlar.some((n) => n.includes(IKI_KEZ_400) || n.includes(BULTEN_400))) return zarf;
  return { ...zarf, sorgu_yorumu: { ...yorum, notlar: [...yorum.notlar, IKI_KEZ_400] } };
}

/**
 * Belgenin metni; `azami`: künyesiyle birlikte yanıttaki JSON'unun en çok boyu. Metin geldiyse iş tamdır; canlısı alınamayıp arşivdeki eski kopyası gelen mevzuat metni yarımdır (karar metni değişmez, arşivdeki de tamdır).
 * İstek payı bittiyse ya da kova kapandıysa karar bir de yalnız arşivde denenir: orada bulunan karar istek harcamaz.
 * Canlı kaynağın vermediği belgeyi arşiv verebilirdi: arşive bakılamadıysa iş kapanmaz, nedeni arşivin eksiğidir. Arşivin kendisi de «yok» dediyse, kapalıysa ya da kaydı okunamıyorsa kapanır.
 * Metni verilmeyen ya da okunamayan belgenin künyesi geldiyse iş yine tamdır: yeniden göndermek aynı künyeyi getirir.
 * `yeniden`: belge az önce okundu, yalnız daha uzun hâli isteniyor; pay ayrılmaz, bellekte olmayan istek gitmez.
 */
export async function metinKos(pay: CagriPayi, is: CozulmusIs<BelgeAraci>, azami?: number, bellek: BelgeBellegi = belgeBellegi(), yeniden = false): Promise<MetinKosusu> {
  const [girdi, sinir] = azami === undefined ? [is.girdi, {}] : [{ ...is.girdi, max_tokens: Math.min(MAX_TOKEN_AZAMI, tokenTahmini(azami)) }, { gorunumAzami: azami }];
  const getir = (ihtiyac: Ihtiyac, kovalar: readonly string[]) => isiKos(pay, is.arac, ihtiyac, kovalar, (ctx) => (is.arac === "karar_getir" ? kararGetirZarfi : mevzuatGetirZarfi)({ ...bellekli(ctx, bellek), ...sinir }, girdi));
  const isteksiz = () => getir({ toplam: 0, karar: 0, okuma: 0 }, []);
  const mevzuat = mevzuatAdresi(is);
  let biten = yeniden ? await isteksiz() : await getir(is.ihtiyac, is.kovalar);
  let payYok: Neden | null = null;
  if (!biten.tamam && (is.arac === "karar_getir" || (mevzuat !== null && bellek.okunan.has(mevzuat))) && ["istek_payi", "kaynak_hizi", "kaynak_engeli"].includes(biten.neden)) {
    payYok = biten.neden;
    biten = await isteksiz();
  }
  if (!biten.tamam) return { ...bitmedi({ ...biten, neden: enUzunBekleten(payYok, biten.neden) ?? biten.neden }), nedenHali: null };
  const { deger: zarf, is: kosan } = biten;
  const metinsiz = metinsizligi(zarf);
  if (metinsiz !== null) return { kosu: "tam", neden: null, nedenHali: null, zarf, metinsiz };
  const bos = zarf.belgeler.length === 0;
  const eskiKopya = is.arac === "mevzuat_getir" && zarf.uyari.includes("bayat_veri") && canliDusenler(zarf).length > 0;
  const eksik = bos || eskiKopya ? eksikNedeni(kosan, zarf) : null;
  const canli = bos && zarf.durum !== "sonuc_yok" ? (enUzunBekleten(payYok, eksik) ?? "kaynak_engeli") : eksik;
  const arsivSebebi = zarf.kaynaklar_durumu.find((k) => k.kaynak === ARSIV_KAYNAGI)?.sebep ?? null;
  const arsivin = canli === "kayit_gelmedi" && !(arsivSebebi !== null && KAYIT_GELMEYEN.has(arsivSebebi)) ? arsivEksigi(zarf) : null;
  const neden = arsivin ?? canli;
  const nedenHali = arsivin !== null ? "arsiv" : bagliDegilMi(zarf) ? "kaynak_bagli_degil" : null;
  if (neden === null && !bos && mevzuat !== null) bellek.okunan.add(mevzuat);
  return { kosu: neden === null ? "tam" : eksikKosu(bos, neden), neden, nedenHali, zarf: retNotuyla(zarf, kosan) };
}
