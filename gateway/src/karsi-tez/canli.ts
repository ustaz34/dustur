// `karsi_tez_tara`nın canlı kolu (tasarım 2026-12-23 §6.5; plan Karar 1, 5, 6): Bedesten'de dönem başına bir `ara` (`aramaDonemleri`), gerekirse tek `getir`. İstekler bekçiden geçer (`tekCagri`): kaynağın hız
// kovası herkese ortaktır.
//
// - SAYAÇ: soru başına en çok 3 istek. Yola çıkan istek, sonucu beklenmese de harcanmıştır.
// - SÜRE: bekçi isteği onlarca saniye sırada tutabilir. Süre dolunca `zaman_asimi` DEĞER olarak döner; istek geri alınamaz, bekçide sürer ve jetonunu harcar. Bu yüzden her istek bir başlama sınırı taşır
//   (`baslamaSiniriMs`): yanıtı beklenemeyecek kadar geç başlayacaksa bekçi onu göndermeden `jeton_yok` der.
// - `karar_ara`nın ikinci arama yolu (`PlanOgesi.konu`: önce tam ifade, azsa sözcükler) kullanılmaz: planın bütün sözcükleri zorunlu tutan ifadesi tek kez gider.
// - Okunan metin arşive yazılmaz: araç D1'e belge satırı yazmaz (Global Constraints).
// - Günlük yalnız `tekCagri`nin satırıdır; konu ve metin yazılmaz.

import type { BekciDurumu } from "../bekci";
import { BEKLEME_AZAMI_MS, bekciReddi, bekciReddiNotu, kapiHatasiMi } from "../bekci-reddi";
import { bedestenTurleri, BOYUT_AZAMI, durumAl, saatAl, tekCagri, yeniButce, yonlendirmeDetayi, type Butce, type FederasyonBaglami, type PlanOgesi } from "../federasyon";
import { govdeEksikMi } from "../govde-resim";
import { ALT_SINIR_TARIHI } from "../kaynak/adaptorler/bedesten";
import { istanbulZamani, type Kunye, type Sebep } from "../tipler";
import { engelYakin } from "../zarf";
import { sunulanMetin, type AramaIstegi } from "./aday";
import type { KararAdayi } from "./tipler";

const KAYNAK = "bedesten";
/** Soru başına toplam canlı istek (tasarım §3). */
export const CANLI_ISTEK_AZAMI = 3;
const VARSAYILAN_PENCERE_AY = 6;

/** Sorunun canlı istek payı: kaynağa giden istekler. Bir soru boyunca aynı sayaç kullanılır. */
export class IstekSayaci {
  #harcanan = 0;
  readonly #azami: number;
  constructor(azami: number = CANLI_ISTEK_AZAMI) {
    this.#azami = azami;
  }
  /** Bir istek harcar; pay bittiyse `false`. */
  al(): boolean {
    if (this.#harcanan >= this.#azami) return false;
    this.#harcanan++;
    return true;
  }
  /** Kaynağa hiç gitmemiş isteği geri verir. */
  iade(): void {
    this.#harcanan--;
  }
  get harcanan(): number {
    return this.#harcanan;
  }
}

/**
 * `toplam`: kaynağın bildirdiği sayı. `tarih_bas`, `tarih_bit`: aranan pencere. `basarisiz`: arama yapılamadıysa ya da sıfırına güvenilemiyorsa nedeni (kaynağın sebebi, `zaman_asimi`,
 * `istek_payi_bitti`, `tarih_gelecekte`, `tarih_araligi_bos`, `daire_belirsiz` ya da `bekci_durumu_okunamadi`); o zaman `toplam` `null`, `kunyeler` boştur. `uyarilar`: yanıtın kısmi ya da
 * belirsiz olduğunu bildiren adlar (zarfın `uyari` alanına taşınır); dolu sonuçta da bulunabilir.
 */
export type CanliSonucu = { toplam: number | null; kunyeler: Kunye[]; tarih_bas: string; tarih_bit: string; basarisiz: string | null; uyarilar: string[]; notlar: string[] };

/** `53/Ç`, `4-b`: sayıya bağlı tek harf. Bedesten tek harfi dizinlemez (`docs/olcum/2026-12-22-kaynak-sorgu-dili.md` §1): `4/B` araması `4/C`yi de getirir, tırnak da ayırmaz. */
const MADDE_HARFI = /(?<!\p{Nd})\p{Nd}{1,3}\s*[/-]\s*\p{L}(?![\p{L}\p{Nd}])/u;

/** `gun`den `ay` ay öncesi; ayın o günü yoksa ayın son günü (31 Ağustos → 28 Şubat). */
function ayOncesi(gun: string, ay: number): string {
  const [y, a, g] = gun.split("-").map(Number) as [number, number, number];
  const ayinSonu = new Date(Date.UTC(y, a - ay, 0)).getUTCDate();
  return new Date(Date.UTC(y, a - 1 - ay, Math.min(g, ayinSonu))).toISOString().slice(0, 10);
}

/** `gun`den `fark` gün sonrası (eksi: öncesi). */
export const gunKaydir = (gun: string, fark: number): string => new Date(Date.parse(`${gun}T00:00:00.000Z`) + fark * 86_400_000).toISOString().slice(0, 10);

/** Aranan pencere: tarih verilmediyse son 6 ay; yalnız başlangıç verildiyse bugüne, yalnız bitiş verildiyse kaynağın en eskisine dek. Bitiş bugünü geçmez. */
function pencere(g: AramaIstegi, bugun: string): { tarih_bas: string; tarih_bit: string } {
  if (g.tarih_bas !== undefined && g.tarih_bas > bugun) return { tarih_bas: g.tarih_bas, tarih_bit: g.tarih_bit ?? g.tarih_bas };
  const tarih_bit = g.tarih_bit === undefined || g.tarih_bit > bugun ? bugun : g.tarih_bit;
  return { tarih_bas: g.tarih_bas ?? (g.tarih_bit === undefined ? ayOncesi(bugun, VARSAYILAN_PENCERE_AY) : ALT_SINIR_TARIHI), tarih_bit };
}

const sonucsuz = (aranan: ReturnType<typeof pencere>, basarisiz: string, uyarilar: string[] = []): CanliSonucu => ({ toplam: null, kunyeler: [], ...aranan, basarisiz, uyarilar, notlar: [] });
const bugunu = (ctx: FederasyonBaglami): string => istanbulZamani(saatAl(ctx).simdi()).slice(0, 10);

/** Yıl verilen sorunun iki ucu da belli dönemi: `karar_ara` tek taraflı tarihi almaz. */
export const arananPencere = (ctx: FederasyonBaglami, g: AramaIstegi): ReturnType<typeof pencere> => pencere(g, bugunu(ctx));

/** Yıl verildi mi? Verilmediyse yeni kararların dönemi son 6 aydır. */
export const tarihliMi = (g: AramaIstegi): boolean => g.tarih_bas !== undefined || g.tarih_bit !== undefined;

/**
 * Kaynağa sorulacak dönemler. `arsiv`: metinleri soğuk arşivde olan dönem; `null` ise tek arama yeter. `yeni`: arşivden sonrası, tarih verilmediyse son 6 ay. `yeniBekler`: yıl verilen soruda tek arama
 * jetonunu bekler, başka arama yoktur; ikinci arama ve son 6 ay beklemez. `arsivSonu`: arşivin sınır günü (`aday.ts` `ArsivSonu`); `null`: arşivde aranan mahkemenin kararı yok, `undefined`: bilinmiyor.
 *
 * İki dönemin ortak günü yoktur: aynı karar iki kez istenmez. Tarih verildiyse ikisi birlikte istenen pencerenin bütünüdür. Mahkeme ya da daire sorulmadıysa ikisi de Yargıtay ve Danıştay'ı tek istekte arar
 * (Karar 1).
 */
export function aramaDonemleri(ctx: FederasyonBaglami, g: AramaIstegi, arsivSonu: string | null | undefined): { arsiv: AramaIstegi | null; yeni: AramaIstegi; yeniBekler: boolean } {
  const { tarih_bas, tarih_bit } = pencere(g, bugunu(ctx));
  const tek = { arsiv: null, yeni: g, yeniBekler: tarihliMi(g) };
  if (arsivSonu === null || arsivSonu === undefined) return tek;
  if (!tarihliMi(g)) {
    const once = gunKaydir(tarih_bas, -1);
    return { arsiv: { ...g, tarih_bit: arsivSonu < once ? arsivSonu : once }, yeni: g, yeniBekler: false };
  }
  if (arsivSonu < tarih_bas || arsivSonu >= tarih_bit) return tek;
  return { arsiv: { ...g, tarih_bit: arsivSonu }, yeni: { ...g, tarih_bas: gunKaydir(arsivSonu, 1) }, yeniBekler: false };
}

/** `canliAra` hiç sonuç dönemediyse (beklenmedik hata) yerine geçen düşmüş arama. */
export const dusenArama = (ctx: FederasyonBaglami, g: AramaIstegi, basarisiz: string): CanliSonucu => sonucsuz(pencere(g, bugunu(ctx)), basarisiz);

/** Devreyi açan sebepler (`bekci.ts` `devreSuresiSn`). Açık devre yalnız onu açan sebebi döner; kaynağın kendi yanıtı ayrıntı da taşır. */
const DEVRE_ACAN_SEBEPLER: ReadonlySet<Sebep> = new Set<Sebep>(["hiz_siniri", "insan_dogrulamasi", "baglanti_kesildi", "http_403", "http_418", "http_428"]);
/** İstek bekçiden çıkmadı: bekçi geri çevirdi ya da devresi açık. */
const kaynagaGitmedi = (r: { tamam: false; sebep: Sebep; ayrinti?: string }): boolean => bekciReddi(r) !== null || (r.ayrinti === undefined && DEVRE_ACAN_SEBEPLER.has(r.sebep));

/** Düşen çağrının nedeni ve notu. Bekçinin kendi reddi (`jeton_yok`, `kuyruk_dolu`) kaynağın hız sınırı gibi yazılmaz: istek kaynağa hiç gitmemiştir. Kendi hatası (`kapi_hatasi`) da kaynağın çözülemeyen yanıtı gibi yazılmaz. */
function cagriDususu(r: { tamam: false; sebep: Sebep; ayrinti?: string }): { basarisiz: string; notlar: string[] } {
  const not = bekciReddiNotu(KAYNAK, r);
  return { basarisiz: bekciReddi(r) ?? (kapiHatasiMi(r) ? "kapi_hatasi" : r.sebep), notlar: not === null ? [] : [not] };
}

/** Süreye sığmayan aramanın notu. Ret kodu yoktur; süreyi ortak sınırın mı, sıranın mı, kaynağın mı yediği buradan bilinmez, hiçbiri ileri sürülmez. Üçünde de öğüt aynıdır: bekçinin bekletme sınırı kadar sonra yeniden sormak. */
export const SURE_NOTU = `${KAYNAK}: canlı arama bu sorunun süresine sığmadı (ortak sınırda ya da sırada beklemiş, kaynak geç yanıt vermiş olabilir); yaklaşık ${BEKLEME_AZAMI_MS / 1000} sn sonra yeniden deneyin`;

/** Bedesten'e gidecek tek `ara`; kaynak kapalıysa `null`. `daireBelirsiz`: daire adı tanınmadı ya da kaynaktaki yazımı ölçülmedi, sıfır sonucu yokluk göstermez (`Yonlendirme.daireBelirsizler`). */
function aramaPlani(ctx: FederasyonBaglami, g: AramaIstegi, { tarih_bas, tarih_bit }: { tarih_bas: string; tarih_bit: string }): (PlanOgesi & { daireBelirsiz: boolean }) | null {
  const { plan, daireBelirsizler } = yonlendirmeDetayi(
    {
      metin: g.ifadeler[0],
      mahkeme_duzeyi: ["yuksek_yargi"], // tanınmayan daire adı ilk derece ve istinafı açmasın (Karar 6)
      daire: g.daire,
      tarih_bas: tarih_bas === ALT_SINIR_TARIHI ? undefined : tarih_bas, // alt sınırı adaptör koyar
      tarih_bit,
      boyut: BOYUT_AZAMI,
    },
    ctx.manifestler,
  );
  const sira = plan.findIndex((o) => o.kaynak === KAYNAK);
  if (sira < 0) return null;
  const p = plan[sira]!;
  const turler = g.mahkeme === undefined ? p.parametreler["turler"] : bedestenTurleri(ctx, g.mahkeme);
  return { kaynak: p.kaynak, islem: p.islem, parametreler: { ...p.parametreler, turler }, daireBelirsiz: daireBelirsizler.includes(sira) };
}

/** `is`i `butceMs` ile sınırlar; süre dolarsa `null`. Süre `ctx.saat`e göredir; dolduktan sonra bekçiye yeni çağrı gitmez. */
async function sureyle<T>(ctx: FederasyonBaglami, butceMs: number, is: (butce: Butce) => Promise<T>): Promise<T | null> {
  const saat = saatAl(ctx);
  const butce = yeniButce(ctx);
  butce.bitis = Math.min(butce.bitis, saat.simdi() + butceMs);
  const iptal = new AbortController();
  try {
    return await Promise.race([is(butce), saat.bekle(butceMs, iptal.signal).then(() => null)]);
  } finally {
    iptal.abort();
    butce.birak();
  }
}

const kanaryaBozuk = (durum: BekciDurumu | null): boolean => durum?.son_kanarya?.[KAYNAK]?.durum === "bozuk";

/** Sıfır sonuç yokluk sayılamıyorsa nedeni: öğeler okunamadı, bekçinin durumu bilinmiyor, kaynak az önce engelledi, kanaryası bozuk (son ikisi `zarf.ts` `degerlendir` ile aynı kurallar) ya da daire adı belirsiz. */
function sifirinNedeni(toplam: number, durum: BekciDurumu | null, simdi: number, daireBelirsiz: boolean): string | null {
  if (toplam > 0) return "ayristirma";
  if (durum === null) return "bekci_durumu_okunamadi";
  if (engelYakin(durum.son_engel_zamani, simdi)) return "hiz_siniri";
  if (kanaryaBozuk(durum)) return "ayristirma_kaymasi";
  return daireBelirsiz ? "daire_belirsiz" : null;
}

/**
 * Kaynakta tek arama: ilk ifade, en yeni 100 künye. Kaynak sorunu, dolan süre ve biten istek payı değer olarak döner; `notlar` zarfın `notlar`ına geçer. `butceMs` yanıtın gelmesi için de yetmelidir:
 * `baslamaSiniriMs`ten uzun verilir.
 */
export async function canliAra(ctx: FederasyonBaglami, s: IstekSayaci, g: AramaIstegi, butceMs: number, baslamaSiniriMs: number): Promise<CanliSonucu> {
  const simdi = saatAl(ctx).simdi();
  const bugun = bugunu(ctx);
  const aranan = pencere(g, bugun);
  const dustu = (basarisiz: string, uyarilar?: string[]): CanliSonucu => sonucsuz(aranan, basarisiz, uyarilar);
  if (aranan.tarih_bas > bugun) return dustu("tarih_gelecekte");
  if (aranan.tarih_bas > aranan.tarih_bit) return dustu("tarih_araligi_bos");
  const p = aramaPlani(ctx, g, aranan);
  if (p === null) return dustu("kaynak_aktif_degil");
  if (butceMs <= 0) return dustu("zaman_asimi");
  if (!s.al()) return dustu("istek_payi_bitti");

  const gelen: { sonuc?: CanliSonucu } = {};
  const sonuc = await sureyle(ctx, butceMs, async (butce): Promise<CanliSonucu> => {
    const r = await tekCagri(ctx, butce, p.kaynak, p.islem, p.parametreler, baslamaSiniriMs);
    if (!r.tamam) {
      if (kaynagaGitmedi(r)) s.iade();
      return { ...dustu(r.sebep), ...cagriDususu(r) };
    }
    if (r.islem !== "ara") return dustu("ayristirma");
    const kunyeler = r.veri.ogeler.flatMap((o): Kunye[] => (o.tip === "karar" ? [{ ...o, kaynak_kolu: "canli", resmi_link_turu: "belge" }] : []));
    const uyarilar = [...new Set([...r.veri.uyarilar, ...(MADDE_HARFI.test(g.ifadeler[0] ?? "") ? ["madde_harfi_ayrilamaz"] : [])])];
    const dolu: CanliSonucu = { toplam: r.veri.toplam, kunyeler, ...aranan, basarisiz: null, uyarilar, notlar: [] };
    if (kunyeler.length > 0) gelen.sonuc = dolu; // bekçinin durumu süresinde gelmezse künyeler yine döner
    const durum = await durumAl(ctx, butce, ctx.manifestler.kaynaklar[KAYNAK]!.kova);
    if (kunyeler.length > 0) return kanaryaBozuk(durum) ? { ...dolu, uyarilar: [...new Set([...uyarilar, "ayristirma_kaymasi_olasi"])] } : dolu;
    const neden = sifirinNedeni(r.veri.toplam, durum, simdi, p.daireBelirsiz);
    return neden === null ? dolu : dustu(neden, uyarilar);
  });
  return sonuc ?? gelen.sonuc ?? dustu("zaman_asimi");
}

/** `aday` ile `basarisiz`ten tam biri doludur. */
export type CanliMetin = { aday: KararAdayi | null; basarisiz: string | null; notlar: string[] };

/** Kararın metnini kaynaktan okur (tek `getir`). Kimlik Bedesten'in değilse istek harcanmaz; kaynak vermezse, süre dolarsa ya da istek payı bittiyse nedeni döner. Süreler `canliAra`daki gibidir. */
export async function canliMetin(ctx: FederasyonBaglami, s: IstekSayaci, k: Kunye, butceMs: number, baslamaSiniriMs: number): Promise<CanliMetin> {
  const olmadi = (basarisiz: string): CanliMetin => ({ aday: null, basarisiz, notlar: [] });
  const id = /^bedesten:([A-Za-z0-9_-]{1,64})$/.exec(k.kimlik)?.[1];
  if (id === undefined) return olmadi("belge_kimligi_yok");
  if (ctx.manifestler.kaynaklar[KAYNAK]?.durum !== "aktif") return olmadi("kaynak_aktif_degil");
  if (butceMs <= 0) return olmadi("zaman_asimi");
  if (!s.al()) return olmadi("istek_payi_bitti");
  const r = await sureyle(ctx, butceMs, (butce) => tekCagri(ctx, butce, KAYNAK, "getir", { document_id: id }, baslamaSiniriMs));
  if (r === null) return olmadi("zaman_asimi");
  if (!r.tamam) {
    if (kaynagaGitmedi(r)) s.iade();
    return { aday: null, ...cagriDususu(r) };
  }
  if (r.islem === "getir" && govdeEksikMi(r.veri)) return olmadi("pdf_donusturulemedi"); // hükmü resimde kalmış karar sınıflanmaz (arşivin `kismi` kaydı gibi)
  return r.islem === "getir" ? { aday: { kunye: k, metin: sunulanMetin(r.veri.metin), kol: "canli" }, basarisiz: null, notlar: [] } : olmadi("ayristirma");
}
