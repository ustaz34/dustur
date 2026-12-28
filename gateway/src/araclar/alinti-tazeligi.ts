// `mevzuat_ara`da arşivden okunan mevzuat metni (canlı künyeye eklenen alıntı ya da yalnız arşivden gelen kayıt) bugün de geçerli mi? Ölçüt metnin yaşı değildir: gece takibi Resmî Gazete'de değiştiği görülen
// mevzuatın metnini yeniler, öbürlerinin aylar önce okunmuş metni durur. Bakılan, metnin gününden bugüne kadar o mevzuata bakılıp bakılmadığıdır. Takip Anayasa Mahkemesi iptallerini izlemez: not bunu söyler.
//
// Metin şüphelidir (`eski`): takip `GERIDE_AZAMI` günden çok geride; mevzuat takibin kuyruğunda, işleyemediklerinin ya da işlenip işlenmediğini anlayamadıklarının arasında; kuyrukta metni daha okunmamış yeni bir kanun var (hangi kanunları değiştirdiği
// bilinmiyor); metnin günü bilinmiyor ya da takibin başlangıcından önce; mevzuat izlenen türlerden (kanun, KHK, Cumhurbaşkanlığı kararnamesi) değil.
// Takibin okuyamadığı ya da kısmen okuduğu gün ile işlenemeden bırakılmış kanun uyarı düşürmez: aylarca kayıtta kalırlar, her aramada uyarı olurdu. Notun istisnası olarak yazılırlar. Metni okunamayan yeni kanun da,
// okunamadığı ilk geceden bir süre sonra (`OKUNAMAZ_GUNU`, kaynak yanıt vermiyorsa `YANITSIZ_GUNU`), numarası ve adresiyle oraya iner. Hiç istenmemiş metin inmez; başlığında adı geçen kanunda uyarı sürer.
// İşlenip işlenmediği anlaşılamayan değişiklik de kaydı açıldıktan `ANLASILAMAZ_GUNU` gün sonra nota iner: not hiç yazılmazsa kaydı kalkmaz. O belge için «görmedi» yine denmez.
//
// Geçmiş ve takip gövdeleriyle aynı ayrı modüldedir (`tarihce-modulu.ts`); durumu `mevzuat_takip`in işlevleriyle okur.

import type { ArsivBaglami } from "../arsiv/baglam";
import { damgalar } from "../dayanak/tarihce-oku";
import { kapi } from "../dayanak/tarihce-kopru";
import { BOSLUK_GUNU, GERIDE_AZAMI, geceTakibi, GUN_MS, gunFarki, ISLENME_GUNU, kalemYaz, ozetGunleri, rgAdresi, type Bekleyen, type Kalem, type TakipDurumu } from "./mevzuat-takip-govde";
import { arsivdenOku } from "./tarihce-govde";

/** Arşivden okunan mevzuat. `g`: numara KHK ya da CBK'nındır (takip kaydındaki yazımıyla); `gun`: metninin günü. */
export type Alinti = { no: string; g?: "khk" | "cbk"; ad: string; kimlik: string; izlenir: boolean; gun: string | null };

/** Bekleyen değişikliği notta anlatılan en çok mevzuat; kalanının yalnız numarası yazılır. */
const ANLATILAN_AZAMI = 3;
const SURUM_BUTCESI_MS = 1_000;
/** Kaynağın geç işlediği değişikliğin kaydı yayımdan `BOSLUK_GUNU` gün sonra açılır; metin o günden beri yenilendiyse 60 gün daha notta kalır. */
const GEC_ISLENEN_GUNU = BOSLUK_GUNU + 60;

/** Metninin içeriği okunamayan, kaynağın metnini vermediği yeni kanun ilk geceden bu kadar gün sonra uyarı değil nottur. */
const OKUNAMAZ_GUNU = ISLENME_GUNU;
const YANITSIZ_GUNU = 60;
/** İşlenip işlenmediği anlaşılamayan değişiklik, kaydının açıldığı geceden bu kadar gün sonra uyarı değil nottur. */
const ANLASILAMAZ_GUNU = ISLENME_GUNU;

const nolari = (alintilar: readonly Alinti[]): string => [...new Set(alintilar.map((a) => a.no))].join(", ");
const buMu = (b: Bekleyen) => (a: Alinti): boolean => a.no === b.mevzuat_no && a.g === b.g;
const turuyle = (b: Bekleyen, kanun: string, ek: string): string => `${b.mevzuat_no} sayılı ${b.g === undefined ? kanun : `${b.g.toUpperCase()}${ek}`}`;

/** Kaydı açıldığından beri metni aynı kalan mevzuat hâlâ bekler (`bekleyen`); metni yenilenende değişikliğin gelip gelmediğine bakılmamıştır (`yenilenen`). Sürüm damgası yalnız böyle bir kayıt varsa okunur; okunamazsa bekliyor sayılır. */
async function islenmeyenler(ab: ArsivBaglami, kayitlar: readonly (Bekleyen & { sha: string })[], alintilar: readonly Alinti[]): Promise<{ bekleyen: Bekleyen[]; yenilenen: Bekleyen[] }> {
  if (kayitlar.length === 0) return { bekleyen: [], yenilenen: [] };
  const kimlikleri = (b: Bekleyen): string[] => [...(b.g === undefined ? [kapi.kanunUri(b.mevzuat_no) ?? ""] : []), ...alintilar.filter(buMu(b)).map((a) => a.kimlik)];
  const o = await arsivdenOku(ab, () => damgalar(ab, kayitlar.flatMap(kimlikleri)), SURUM_BUTCESI_MS);
  const ayniMi = (b: Bekleyen & { sha: string }): boolean => {
    const surumler = "deger" in o ? kimlikleri(b).flatMap((k) => o.deger.get(k)?.sha ?? []) : [];
    return surumler.length === 0 || surumler.includes(b.sha);
  };
  return { bekleyen: kayitlar.filter(ayniMi), yenilenen: kayitlar.filter((b) => !ayniMi(b)) };
}

/** `sozler` tek notta birleşir. `oburleri`: çağıran, yanıttaki başka metinler için söz söylemiştir. Takibin kaydı bozuksa fırlatır. */
export async function alintiTazeligi(ab: ArsivBaglami, durum: TakipDurumu, alintilar: readonly Alinti[], bugun: string, oburleri: boolean): Promise<{ eski: boolean; sozler: string[] }> {
  const izlenenler = alintilar.filter((a) => a.izlenir);
  const enEski = alintilar.reduce((g, a) => (a.gun !== null && a.gun < g ? a.gun : g), bugun);
  const esik = new Date(Date.parse(enEski) - BOSLUK_GUNU * GUN_MS).toISOString().slice(0, 10); // metinler bundan önceki değişiklikleri taşır
  const gece = geceTakibi(durum, izlenenler, esik);
  const { sonGun } = gece;
  if (sonGun === null) return { eski: true, sozler: ["Resmî Gazete takibi bu arşivde daha hiçbir günü tamamlamadı, metinler sonradan değişmiş olabilir"] };

  /** Metin kalemden yeterince sonra yeniden okunduysa değişikliği taşır (`mevzuat_takip` gibi). */
  const sonraOkundu = (a: Alinti, k: Kalem): boolean => a.gun !== null && gunFarki(k.rg_gunu, a.gun) > ISLENME_GUNU;
  const bekleyenler = new Map<string, { b: Bekleyen; soz: string }>(); // mevzuat → neden; ilk bulunan yeter
  const anahtar = (x: { g?: string }, no: string): string => `${x.g ?? ""}:${no}`;
  const ekle = (liste: readonly Bekleyen[], ne: string): void => {
    for (const b of liste) if (!bekleyenler.has(anahtar(b, b.mevzuat_no))) bekleyenler.set(anahtar(b, b.mevzuat_no), { b, soz: `${turuyle(b, "Kanunu", "'yı")} ${kalemYaz(b, gece.kanunNolari)} ${ne}` });
  };
  const islenmeyen = await islenmeyenler(ab, gece.islenmeyen, izlenenler);
  ekle(gece.bekleyenler, "değiştiriyor görünüyor, arşivdeki metin değişikliği daha taşımayabilir");
  ekle(islenmeyen.bekleyen, "değiştiriyor görünüyor, kaynak değişikliği metne işlemedi");
  // Metin sonradan yenilense de sürer: kaydı, notu gören takip düşürür. Açılış günü yazılmamış kayıt en erken yayımdan `BOSLUK_GUNU` gün sonra açılmıştır, ne kadar geç açıldığı bilinmez: `GEC_ISLENEN_GUNU` dolana dek uyarır.
  const uyarir = ({ acilis, rg_gunu }: (typeof gece.anlasilamayan)[number]): boolean => (acilis === undefined ? gunFarki(rg_gunu, bugun) <= GEC_ISLENEN_GUNU : gunFarki(acilis, bugun) < ANLASILAMAZ_GUNU);
  ekle(gece.anlasilamayan.filter(uyarir), "değiştiriyor görünüyor, değişikliğin metne işlenip işlenmediği anlaşılamadı");
  const anlasilamaz = gece.anlasilamayan.filter((b) => !uyarir(b));
  ekle(gece.disarida.filter((b) => izlenenler.some((a) => buMu(b)(a) && !sonraOkundu(a, b))), "anıyor, değiştirip değiştirmediğine bakılamadı");

  const geride = gunFarki(sonGun, bugun);
  const gunsuz = alintilar.filter((a) => a.gun === null);
  const onceki = alintilar.filter((a) => a.gun !== null && a.gun < kapi.TAKIP_BASLANGIC_GUNU);
  const disi = alintilar.filter((a) => !a.izlenir);
  const bekleyen = [...bekleyenler.values()];
  const nedenler = [
    ...(geride > GERIDE_AZAMI ? [`Resmî Gazete takibi ${geride} gün geride (son bakılan gün ${sonGun}), metinler o günden sonra değişmiş olabilir`] : []),
    ...bekleyen.slice(0, ANLATILAN_AZAMI).map((x) => x.soz),
    ...(bekleyen.length > ANLATILAN_AZAMI ? [`bekleyen değişikliği olan öbürleri: ${bekleyen.slice(ANLATILAN_AZAMI).map((x) => x.b.mevzuat_no).join(", ")}`] : []),
    ...(gunsuz.length > 0 ? [`metninin günü bilinmiyor, sonradan değişmiş olabilir: ${nolari(gunsuz)}`] : []),
    ...(onceki.length > 0 ? [`metni takibin başladığı ${kapi.TAKIP_BASLANGIC_GUNU} gününden eski, aradaki değişikliğe bakılmadı: ${nolari(onceki)}`] : []),
    ...(disi.length > 0 ? [`yalnız kanun, KHK ve Cumhurbaşkanlığı kararnamesi izlenir, sonradan değişmiş olabilir: ${nolari(disi)}`] : []),
  ];
  const adresleri = (liste: readonly Bekleyen[]): string => liste.map((b) => `${turuyle(b, "Kanun", "")} (${rgAdresi(b)})`).join(", ");
  // Adres en çok `ANLATILAN_AZAMI` kayda yazılır; kalan kayıtların belgeleri yine anılır, yoksa okuyan onları «öbürlerinde … görmedi»nin içinde sayar.
  const belgesi = (b: Bekleyen): string => turuyle(b, "Kanun", "");
  const adresli = anlasilamaz.slice(-ANLATILAN_AZAMI);
  const adsizlar = [...new Set(anlasilamaz.slice(0, -ANLATILAN_AZAMI).map(belgesi))].filter((ad) => !adresli.some((b) => belgesi(b) === ad));
  const kalanKayitlar = anlasilamaz.length > ANLATILAN_AZAMI ? ` ve ${anlasilamaz.length - ANLATILAN_AZAMI} değişiklik daha${adsizlar.length > 0 ? ` (bunlarda adı geçmeyen: ${adsizlar.join(", ")})` : ""}` : "";
  const sozler = [
    ...nedenler,
    ...(anlasilamaz.length > 0 ? [`değişikliğin metne işlenip işlenmediği anlaşılamadı: ${adresleri(adresli)}${kalanKayitlar}`] : []),
  ];
  const bakilan = izlenenler.filter((a) => !bekleyenler.has(anahtar(a, a.no)) && !gunsuz.includes(a) && !onceki.includes(a));
  if (geride > GERIDE_AZAMI || bakilan.length === 0) return { eski: true, sozler };

  const okunmamis = gece.okunmamis.filter((k) => !bakilan.every((a) => sonraOkundu(a, k)));
  const kanunlar = `${okunmamis.slice(-ANLATILAN_AZAMI).map((k) => kalemYaz(k, gece.kanunNolari)).join(", ")}${okunmamis.length > ANLATILAN_AZAMI ? ` ve ${okunmamis.length - ANLATILAN_AZAMI} kanun daha` : ""}`;
  const okunamaz = ({ okunamadi: o }: (typeof okunmamis)[number]): boolean => o !== undefined && gunFarki(o.ilk, bugun) >= (o.kaynak ? YANITSIZ_GUNU : OKUNAMAZ_GUNU);
  if (!okunmamis.every(okunamaz)) return { eski: true, sozler: [...sozler, `hangi kanunları değiştirdiği daha okunmamış yeni kanun: ${kanunlar}`] };

  const gunleri = (ne: string, hepsi: readonly string[]): string[] => {
    const gunler = hepsi.filter((g) => g >= esik);
    return gunler.length === 0 ? [] : [`${ne} gün: ${gunler.slice(-3).join(", ")}${gunler.length > 3 ? ` ve ${gunler.length - 3} gün daha` : ""}`];
  };
  const bilinmeyen = gece.taninmayan + gece.birakilan;
  const gecIslenen = islenmeyen.yenilenen.filter((b) => gunFarki(b.rg_gunu, bugun) <= GEC_ISLENEN_GUNU);
  const istisnalar = [
    ...(geride > 1 ? [`${geride} gün geride`] : []),
    ...gunleri("bakılamayan", [...gece.atlananGunler, ...gece.bekleyenGunler].sort()),
    ...gunleri("eski kurallarla okunmuş, yeniden okunacak", gece.eskiKurallar),
    ...gunleri("kısmen okunan", gece.kismen),
    ...(gece.eksikOzet === null || gece.eksikOzet.son < esik ? [] : [`${ozetGunleri(gece.eksikOzet)} kısmen okunan sayfa: ${gece.eksikOzet.sayfa}`]),
    ...(okunmamis.length > 0 ? [`metni okunamayan, hangi kanunları değiştirdiği bilinmeyen kanun: ${kanunlar}`] : []),
    ...(bilinmeyen > 0 ? [`neyi değiştirdiği bilinmeyen kanun${izlenenler.some((a) => a.g !== undefined) ? " ya da kararname" : ""}: ${bilinmeyen}`] : []),
    ...(gecIslenen.length > 0 ? [`kaynağın geç işlediği, metinde olup olmadığına bakılmayan değişiklik: ${adresleri(gecIslenen)}`] : []),
  ];
  const temiz = bakilan.some((a) => !anlasilamaz.some((b) => buMu(b)(a))); // yoksa «görmedi» denecek belge kalmamıştır, yalnız nereye bakıldığı yazılır
  const takip = `Resmî Gazete takibi ${sonGun} gününe kadar ${temiz ? "bekleyen değişiklik görmedi" : "baktı"}${istisnalar.length === 0 ? "" : ` (${istisnalar.join("; ")})`}; yalnız kanunla yapılan değişiklik izlenir, Anayasa Mahkemesi iptalleri izlenmez`;
  return { eski: nedenler.length > 0, sozler: [...sozler, `${temiz && (sozler.length > 0 || oburleri) ? "öbürlerinde " : ""}${takip}`] };
}
