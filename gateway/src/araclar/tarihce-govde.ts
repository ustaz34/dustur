// `mevzuat_tarihce`nin gövdesi (girdi ve tanım: `tarihce.ts`). Ayrı modülde derlenir: kapının zod'lu ya da ortak işlevleri içe aktarılmaz, `kapi`dan gelir (`dayanak/tarihce-kopru.ts`).

import type { z } from "zod";

import type { ArsivBaglami } from "../arsiv/baglam";
import { cizelgedeAnilir, maddeyeDokunur, yeniOnce, type TarihceKaydi as Kayit } from "../dayanak/tarihce";
import { kapi } from "../dayanak/tarihce-kopru";
import { kanunuOku, kayitGunu, kayitlariYaz, oncekiMaddeMetinleri, oncekiMetinleriEkle, oncekiSurumler, type OkunanKanun } from "../dayanak/tarihce-oku";
import type { FederasyonBaglami } from "../federasyon";
import { istanbulZamani } from "../gun";
import { sha256Hex } from "../ozet";
import type { Sebep, TarihceSonucu } from "../tipler";
import type { Zarf } from "../zarf";
import { maddeNoYaz, type MaddeNo } from "./madde-ayikla";
import type { KanunHedefi, MevzuatTarihceGirdisi } from "./tarihce";

export const TARIHCE_BUTCESI_MS = 12_000;
/** Zarfın sabit alanlarına (notlar, sorgu) ayrılan pay ve bir önceki sürüm metninin en çok karakteri. */
const ZARF_PAYI = 3_500;
const SURUM_METNI_AZAMI = 3_000;
/** Önceki madde metninin notuna ayrılan pay ve tek başına sığmayan kayıtta metnin inebileceği en az karakter. */
const METIN_NOTU_PAYI = 1_200;
/** Metni verilen her kaydın nottaki adı ve derleme günü için ayrılan pay. */
const METIN_KAYNAGI_PAYI = 100;
const ONCEKI_METIN_TABANI = 500;

/** Arşivden okunamamanın zarftaki sebebi. */
export type Okuma<T> = { deger: T } | { sebep: Sebep; not: string };
export async function arsivdenOku<T>(ab: ArsivBaglami, is: () => Promise<T>, ms: number): Promise<Okuma<T>> {
  try {
    return await kapi.butceyle<Okuma<T>>(ab, async () => ({ deger: await is() }), ms, () => ({ sebep: "zaman_asimi", not: "arşiv süresinde yanıt vermedi; biraz sonra yeniden deneyin" }));
  } catch {
    return { sebep: "baglanti_kesildi", not: "arşiv okunamadı; biraz sonra yeniden deneyin" };
  }
}
export const ARSIV_KAPALI: { sebep: Sebep; not: string } = { sebep: "kaynak_aktif_degil", not: "bu kurulumda arşiv yok" };

export const arsivsizZarf = (sorgu: Record<string, unknown>, { sebep, not }: { sebep: Sebep; not: string }, simdi: number): Zarf =>
  kapi.zarfKur({ durum: "kaynak_erisilemedi", sebep, kaynaklarDurumu: [{ kaynak: "arsiv", durum: "erisilemedi", sebep }], sorgu, notlar: [not], toplam: null, simdi });

export const ARSIVDE_YOK = (no: string): { sebep: Sebep; not: string } => ({
  sebep: "indeks_yok",
  not: `${no} sayılı kanunun metni arşivde yok: değişmediğini göstermez. mevzuat_getir(mevzuat_no:"${no}") ile okunan kanun arşive alınır; birkaç dakika sonra yeniden sorun`,
});

/** Tek maddeye dokunan kayıtlar; her kayıtta yalnız o maddenin değişiklikleri. Maddede notu olmayan düzenleme de, çizelgenin madde hücresi maddeyi anıyorsa: değişiklik listesi boş kalır. */
export const maddeninKayitlari = (kayitlar: readonly Kayit[], hedef: MaddeNo | null): Kayit[] =>
  hedef === null
    ? [...kayitlar]
    : kayitlar.flatMap((k) => {
        const degisiklikler = k.degisiklikler.filter((d) => maddeyeDokunur(d, hedef));
        return degisiklikler.length > 0 || k.yururluk.some((y) => y.maddeler !== null && cizelgedeAnilir(y.maddeler, hedef)) ? [{ ...k, degisiklikler }] : [];
      });

/** Tek başına sığmayan kaydın uzun listesini yarılar; ne kadarının kaldığını söyler. */
export function kaydiKisalt({ degisiklikler: d, yururluk: y }: Awaited<ReturnType<typeof kayitlariYaz>>[number], sigar: () => boolean): string {
  const [n, m] = [d.length, y.length];
  while ((d.length > 1 || y.length > 1) && !sigar()) {
    const uzun = y.length < 2 || (d.length > 1 && kapi.jsonBayt(d) >= kapi.jsonBayt(y)) ? d : y;
    (uzun as unknown[]).length = Math.ceil(uzun.length / 2);
  }
  return [[n, d.length, "değişikliğinden"] as const, [m, y.length, "yürürlük satırından"] as const].flatMap(([once, sonra, ad]) => (sonra < once ? [`${once} ${ad} ilk ${sonra}`] : [])).join(", ");
}

const metinVar = (k: { degisiklikler: readonly { onceki_madde_metni?: string | undefined }[] }): boolean => k.degisiklikler.some((d) => d.onceki_madde_metni !== undefined);

/** Tek başına sığmayan kayıtta önce önceki madde metni kısaltılır; kısaltıldıysa `true`. */
function metniKisalt({ degisiklikler }: Awaited<ReturnType<typeof kayitlariYaz>>[number], sigar: () => boolean): boolean {
  const d = degisiklikler.find((x) => x.onceki_madde_metni !== undefined);
  const tam = d?.onceki_madde_metni;
  if (d === undefined || tam === undefined || sigar()) return false;
  for (let n = tam.length; n > ONCEKI_METIN_TABANI && !sigar(); ) {
    n = Math.max(ONCEKI_METIN_TABANI, Math.floor(n * 0.9));
    d.onceki_madde_metni = `${tam.slice(0, n)}…`;
  }
  return d.onceki_madde_metni !== tam;
}

/** Kaynakta iki ayrı günle yazılmış kanunlar: biri yazım hatasıdır, hangisi olduğu bilinmez. */
function ikiGunluler(kayitlar: readonly Kayit[]): string[] {
  const gunler = new Map<string, Set<string>>();
  for (const { tarih, gunTuru, degistiren: d } of kayitlar) if (tarih !== null && d.no !== null && d.tur !== "aym" && gunTuru !== "resmi_gazete") gunler.set(`${d.tur} ${d.no}`, (gunler.get(`${d.tur} ${d.no}`) ?? new Set()).add(tarih));
  return [...gunler].flatMap(([ad, g]) => (g.size > 1 ? [`${ad.replace("kanun ", "").replace("khk ", "KHK/")} (${[...g].join(", ")})`] : []));
}

/** Okunmamış ikinci metni olan maddeler; madde sorulduysa yalnız onu kapsayanlar (`ek 1–5` ek 3'ü de kapsar). */
const ikinciMetinler = (k: OkunanKanun, hedef: MaddeNo | null): string[] => k.tarihce.ikiMetinli.flatMap((m) => (hedef === null || m.madde === maddeNoYaz(hedef) || maddeyeDokunur(m, hedef) ? [m.madde ?? ""] : []));

/** `asiyor`: istenen aralık metnin gününden sonrasını da kapsıyor. `bos`: kayıt var ama hiçbiri aralıkta değil. */
type AralikDurumu = { asiyor: boolean; bos: boolean; gunsuz: number };
function notlariKur(k: OkunanKanun, hedef: MaddeNo | null, kayitlar: readonly Kayit[], eksik: TarihceSonucu["eksikler"], { asiyor, bos, gunsuz }: AralikDurumu): string[] {
  const iki = ikiGunluler(kayitlar);
  const ikinciler = ikinciMetinler(k, hedef);
  return [
    "tarih, değiştiren kanunun kabul günüdür (iptalde kararın günü); yürürlük günü yururluk alanındadır; orada yoksa burada okunamadı, dipnotta yazıyor olabilir: maddeyi mevzuat_getir ile okuyun",
    k.metinGunu === null ? "arşivdeki metnin günü bilinmiyor: son değişiklikler eksik olabilir" : `liste, kanunun ${k.metinGunu} günlü metnindeki notlardan kuruldu; ${asiyor ? `${k.metinGunu} sonrasına bakılamadı` : "sonraki değişiklik görünmez"}`,
    ...(kayitlar.some((x) => x.yururluk.some((y) => y.gun === null && y.metin !== null)) ? ["yururluk.gun null olan satırda gün kesin okunamadı ya da yazılmamış, hesaplanmadı: metin alanındaki söze bakın"] : []),
    ...(kayitlar.some((x) => x.degisiklikler.some((d) => d.tur === "yeniden_duzenleme" && /yeniden y|ihya/iu.test(d.not))) ? ["yeniden_duzenleme: kaynağın «yeniden yürürlük» ya da «ihya» yazdığı değişiklikler de bu türdedir"] : []),
    ...(kayitlar.some((x) => x.tarih !== null && x.gunTuru === null) ? ["tarih_turu null olan kayıtta not yalnız gün yazıyor: kabul günü olduğu söylenemez, değiştiren düzenleme de burada okunamadı"] : []),
    ...(kayitlar.length === 0 ? ["değişiklik notu bulunamadı: bu, hiç değişmediğini göstermez"] : []),
    ...(bos ? ["verilen aralıkta değişiklik notu bulunamadı: bu, değişiklik olmadığını göstermez"] : []),
    ...(k.kismi ? ["arşivdeki kanun metni kısmi: bazı değişiklikler eksik olabilir"] : []),
    ...(eksik.okunamayan_not > 0 ? [`${hedef === null ? "" : "bu maddede "}okunamayan ${eksik.okunamayan_not} değişiklik notu var, listede değiller: ${hedef === null ? "ilgili maddenin resmî metnine" : "resmî metne"} bakın`] : []),
    ...(eksik.tanimsiz_dipnot > 0 ? [`${eksik.tanimsiz_dipnot} dipnotun metni arşivde yok; orada yazan değişiklikler listede değil`] : []),
    ...(eksik.yalniz_cizelgede > 0 ? [`${eksik.yalniz_cizelgede} kayıt ${hedef === null ? "" : "bu madde için "}yalnız kanunun sonundaki yürürlük çizelgesinde var: neyi değiştirdiği yazmıyor, tarih null ise kabul günü de bilinmiyor`] : []),
    ...(eksik.cizelge === "okunamadi" ? ["kanunun sonundaki yürürlük çizelgesi okunamadı"] : []),
    ...(iki.length > 0 ? [`kaynak şu düzenlemeleri iki ayrı günle yazmış, biri yazım hatası olabilir: ${iki.join("; ")}`] : []),
    ...(gunsuz > 0 ? [`${gunsuz} kaydın günü bilinmiyor; bas/bit süzgecine girmediler`] : []),
    ...(hedef !== null && kayitlar.some((x) => x.degisiklikler.some((d) => d.eski === null))
      ? ["eski_metin null ise eski metin bu kaynakta yok: tahmin etmeyin. Değişikliği yapan kanunun kendi metni degistiren.tr_uri ile mevzuat_getir'den okunur"]
      : []),
    ...(ikinciler.length > 0 ? [`aynı numarayla birden çok metni olan maddelerde yalnız ilk metnin notları okundu: ${ikinciler.slice(0, 8).join(", ")}`] : []),
  ];
}

export async function mevzuatTarihceZarfi(ctx: FederasyonBaglami, g: z.infer<typeof MevzuatTarihceGirdisi>, { no, madde: hedef }: KanunHedefi): Promise<Zarf> {
  const simdi = kapi.saatAl(ctx).simdi();
  const sorgu = { ...g };
  const ab = kapi.arsivAl(ctx);
  if (ab === null) return arsivsizZarf(sorgu, ARSIV_KAPALI, simdi);
  const okunan = await arsivdenOku(ab, () => kanunuOku(ab, no), TARIHCE_BUTCESI_MS);
  if ("sebep" in okunan) return arsivsizZarf(sorgu, okunan, simdi);
  const k = okunan.deger;
  if (k === null) return arsivsizZarf(sorgu, ARSIVDE_YOK(no), simdi);

  const { tarihce } = k;
  const maddeAdi = hedef === null ? null : maddeNoYaz(hedef);
  const maddeMetni = hedef === null ? null : tarihce.maddeler.filter((m) => maddeyeDokunur(m, hedef)).map((m) => m.metin).join("\n");
  if (maddeMetni === "") {
    return kapi.zarfKur({ durum: "sonuc_yok", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: 0 }], sorgu, notlar: [`madde ${maddeAdi}, ${no} sayılı kanunun arşivdeki metninde bulunamadı; numarayı mevzuat_getir(mevzuat_no:"${no}") ile denetleyin`], toplam: 0, simdi, ihtiyat: true });
  }

  const hepsi = maddeninKayitlari(tarihce.kayitlar, hedef);
  const suzgecVar = g.bas !== undefined || g.bit !== undefined;
  const suzulen = hepsi.filter((x) => {
    const gun = kayitGunu(x);
    return !suzgecVar || (gun !== null && gun >= (g.bas ?? "") && gun <= (g.bit ?? "9999"));
  });
  const sirali = g.sira === "eski_once" ? suzulen : yeniOnce(suzulen);
  const imza = (await sha256Hex(JSON.stringify([k.kimlik, k.sha, maddeAdi, g.bas, g.bit, g.sira]))).slice(0, 10);
  let ilk = 0;
  if (g.devam_imleci !== undefined) {
    const m = /^t(\d{1,5})-([0-9a-f]{10})$/.exec(g.devam_imleci);
    if (m === null || m[2] !== imza || Number(m[1]) >= sirali.length) throw new kapi.GirdiHatasi(["devam_imleci: bu sorguya ait değil ya da kanunun metni bu arada değişti; imleçsiz yeniden isteyin"]);
    ilk = Number(m[1]);
  }

  const maddeninMi = (x: Parameters<typeof maddeyeDokunur>[0]): boolean => hedef === null || maddeyeDokunur(x, hedef);
  const eksikler: TarihceSonucu["eksikler"] = {
    okunamayan_not: tarihce.okunamayan.filter(maddeninMi).length,
    tanimsiz_dipnot: tarihce.eksikDipnot.filter(maddeninMi).length,
    yalniz_cizelgede: hepsi.filter((x) => x.degisiklikler.length === 0).length,
    cizelge: tarihce.cizelge,
  };
  const aralik: AralikDurumu = {
    asiyor: suzgecVar && (k.metinGunu === null || (g.bit ?? istanbulZamani(new Date(simdi)).slice(0, 10)) > k.metinGunu),
    bos: hepsi.length > 0 && suzulen.length === 0,
    gunsuz: hepsi.filter((x) => suzgecVar && kayitGunu(x) === null).length,
  };
  const notlar = notlariKur(k, hedef, hepsi, eksikler, aralik);

  let onceki_surumler: TarihceSonucu["onceki_surumler"] = [];
  let yeniMetin: string | null = null;
  if (maddeAdi !== null && ilk === 0 && ctx.env.HAM !== undefined) {
    const s = await arsivdenOku(ab, () => oncekiSurumler(ctx.env.HAM, k, maddeAdi, maddeMetni!), TARIHCE_BUTCESI_MS);
    if ("deger" in s) {
      onceki_surumler = s.deger.surumler.map(({ okunma_gunu, metin }) => ({ okunma_gunu, metin: metin.length <= SURUM_METNI_AZAMI ? metin : `${metin.slice(0, SURUM_METNI_AZAMI)}…` }));
      yeniMetin = s.deger.yeni;
      if (yeniMetin !== null) notlar.push(`arşivde ${yeniMetin} günü okunmuş daha yeni bir metin var, bu yanıt ona bakmıyor: maddeyi mevzuat_getir ile okuyun`);
      if (s.deger.surumler.some((x) => x.metin.length > SURUM_METNI_AZAMI)) notlar.push(`onceki_surumler metinleri ${SURUM_METNI_AZAMI} karakterde kesildi`);
      if (s.deger.okunamayan > 0) notlar.push(`arşivdeki ${s.deger.okunamayan} eski sürüme bakılmadı ya da madde orada bulunamadı`);
    } else notlar.push(`önceki sürümlere bakılamadı: ${s.not}`);
  }

  const adlar = await arsivdenOku(ab, () => kayitlariYaz(ab, sirali.slice(ilk), hedef !== null), TARIHCE_BUTCESI_MS);
  if ("sebep" in adlar) return arsivsizZarf(sorgu, adlar, simdi);
  // Her sayfada: maddenin bu sayfaya düşen `degisik` ve `mulga` değişikliklerinin önceki metni.
  let verilenMetinler: ReturnType<typeof oncekiMetinleriEkle> = [];
  if (hedef !== null && k.guncelSeri && ctx.env.HAM !== undefined && adlar.deger.some((x) => (x.degistiren.tur === "kanun" || x.degistiren.tur === "khk") && x.degisiklikler.some((d) => d.tur === "degisik" || d.tur === "mulga"))) {
    const kova = ctx.env.HAM;
    const o = await arsivdenOku(ab, () => oncekiMaddeMetinleri(kova, no), TARIHCE_BUTCESI_MS);
    if ("deger" in o) verilenMetinler = oncekiMetinleriEkle(adlar.deger, o.deger, hedef);
    else notlar.push(`önceki madde metinlerine bakılamadı: ${o.not}`);
  }
  const gunler = hepsi.flatMap((x) => kayitGunu(x) ?? []).sort();
  const sonuc: TarihceSonucu = {
    tip: "tarihce",
    mevzuat_no: no,
    ad: k.ad,
    tr_uri: k.guncelSeri ? kapi.kanunUri(no, maddeAdi) : null,
    madde: maddeAdi,
    metin_gunu: k.metinGunu,
    sayim: { toplam: hepsi.length, ilk: gunler[0] ?? null, son: gunler.at(-1) ?? null, suzulen: suzulen.length },
    kayitlar: [],
    onceki_surumler,
    eksikler,
    devam_imleci: null,
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
  };
  const { jsonBayt } = kapi;
  let kalan = kapi.YANIT_BAYT_HEDEFI - ZARF_PAYI - (verilenMetinler.length > 0 ? METIN_NOTU_PAYI : 0) - jsonBayt(sonuc);
  for (const kayit of adlar.deger) {
    if (metinVar(kayit)) kalan -= METIN_KAYNAGI_PAYI;
    if (jsonBayt(kayit) + 1 > kalan) {
      if (sonuc.kayitlar.length > 0) break;
      // Tek başına sığmayan kayıt kısaltılıp verilir, yoksa imleç yerinde sayardı (tohumda en büyüğü 9 KB'tır).
      const sigar = (): boolean => jsonBayt(kayit) + 1 <= kalan;
      if (metniKisalt(kayit, sigar)) notlar.push("onceki_madde_metni kısaltıldı (sonu «…»): maddenin bütünü bu yanıta sığmadı");
      const verilen = sigar() ? "" : kaydiKisalt(kayit, sigar);
      if (verilen !== "") notlar.push(`${kayit.tarih === null ? "günsüz" : `${kayit.tarih} günlü`} kaydın ${verilen} tanesi verildi; kalanı için maddeyi tek tek sorun`);
    }
    kalan -= jsonBayt(kayit) + 1;
    sonuc.kayitlar.push(kayit);
  }
  const metinliler = sonuc.kayitlar.filter(metinVar).length;
  if (metinliler > 0) {
    // `verilenMetinler` sayfa sırasıyladır: sayfaya giren kayıtlar baştakilerdir.
    const kaynaklar = verilenMetinler.slice(0, metinliler).map((m) => `${m.no} (derleme ${m.derleme}${m.islenmemis ? "; değişiklik bu derlemeye henüz işlenmemişti" : ""})`);
    notlar.push(
      `onceki_madde_metni resmî metin değildir: açık bir derlemeden (lexifina/turkey-law), adı geçen değişiklikten hemen önceki sürümden alındı: ${kaynaklar.join(", ")}. Ara dönemde işlenmemiş değişiklik olabilir; rakamlı dipnot işaretleri ve tablo düzeni bozulmuş olabilir. Dava dosyasında değiştiren kanunun Resmî Gazete metniyle doğrulayın. Metin kayıtta bir kez yazılır, maddenin bütünüdür ve aynı kaydın bütün değişiklikleri için geçerlidir (eski_metin null olsa da). Hiçbir değişikliğinde bu alan olmayan kaydın önceki metni bu kaynakta yok: tahmin etmeyin`,
    );
  }
  const verilen = ilk + sonuc.kayitlar.length;
  if (verilen < sirali.length) {
    sonuc.devam_imleci = `t${verilen}-${imza}`;
    notlar.push(`${sirali.length} kaydın ${ilk + 1}–${verilen} arası verildi; kalanı devam_imleci ile isteyin`);
  }
  return kapi.zarfKur({
    durum: "sonuc_var",
    kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: suzulen.length }],
    sorgu,
    notlar,
    toplam: suzulen.length,
    sonuclar: [sonuc],
    ihtiyat: k.kismi || aralik.asiyor || aralik.bos || yeniMetin !== null || ikinciMetinler(k, hedef).length > 0 || eksikler.okunamayan_not + eksikler.tanimsiz_dipnot + eksikler.yalniz_cizelgede > 0 || eksikler.cizelge === "okunamadi" || hepsi.length === 0,
    simdi,
  });
}
