// `mevzuat_takip`in gövdesi (girdi ve tanım: `mevzuat-takip.ts`). `tarihce-govde.ts` gibi ayrı modülde derlenir; kapının işlevleri `kapi`dan gelir.

import type { z } from "zod";

import type { ArsivBaglami } from "../arsiv/baglam";
import { maddeyeDokunur, yeniOnce, type TarihceDegisikligi, type TarihceKaydi as Kayit } from "../dayanak/tarihce";
import { kapi } from "../dayanak/tarihce-kopru";
import { damgalar, kanunuOku, kayitGunu, kayitlariYaz, sadeMetin, type OkunanKanun } from "../dayanak/tarihce-oku";
import type { FederasyonBaglami } from "../federasyon";
import { gunMu, istanbulZamani } from "../gun";
import { sha256Hex } from "../ozet";
import type { TakipSonucu } from "../tipler";
import type { Zarf } from "../zarf";
import { maddeNoCoz, maddeNoYaz, type MaddeNo } from "./madde-ayikla";
import type { MevzuatTakipGirdisi } from "./mevzuat-takip";
import type { KanunHedefi } from "./tarihce";
import { ARSIV_KAPALI, ARSIVDE_YOK, arsivdenOku, arsivsizZarf, kaydiKisalt, maddeninKayitlari } from "./tarihce-govde";

export const TAKIP_AZAMI = 100;
/** Bir çağrıda metni okunan en çok kanun ve okumaların toplam süresi. */
export const TAKIP_OKUMA_AZAMI = 10;
const TAKIP_BUTCESI_MS = 15_000;
const ZARF_PAYI = 4_200;
/** Yanıtta sayılan en çok bekleyen Resmî Gazete kalemi (gece takibinin listesi 300'e çıkabilir). */
const BEKLEYEN_AZAMI = 40;
const GUN_MS = 86_400_000;
/** Günü son bakıştan bu kadar eskiyse değişiklik yeni olmayabilir: metin başka kaynaktan okununca eski notlar da yeni görünür. */
const ESKI_GUN = 90;
/** Gece takibinin atladığı gün ve kalem, en eski son bakıştan bu kadar gün öncesine dek söylenir: gazete ile arşivdeki metnin yenilenmesi arasında haftalar geçebilir. */
const BOSLUK_GUNU = 30;
/** Kaynak, kanun metnini Resmî Gazete'den günler, kimi zaman bir haftadan uzun süre sonra günceller: bu süre içinde okunan metin değişikliği taşımayabilir. */
const ISLENME_GUNU = 14;

// --- kayıt ---------------------------------------------------------------------------------------------------------------

/** Görülmüş değişikliklerin anahtarları (`degisiklikAnahtari`) ve metnin özeti. */
type Gorulen = { gorulen: string[]; ozet: string };
/** `sha`: arşivdeki metnin sürüm damgası. */
type TakipKaydi = Gorulen & { kimlik: string; ad: string; guncelSeri: boolean; eklenme: string; bakis: string; sha: string };
const metinMi = (x: unknown): x is string => typeof x === "string";
function kaydiCoz(x: unknown): TakipKaydi | null {
  const { kimlik, ad, guncelSeri, eklenme, bakis, sha, gorulen, ozet } = Object(x) as Record<string, unknown>;
  const gecerli = metinMi(kimlik) && metinMi(ad) && typeof guncelSeri === "boolean" && gunMu(eklenme) && gunMu(bakis) && metinMi(sha) && Array.isArray(gorulen) && gorulen.every(metinMi) && metinMi(ozet);
  return gecerli ? { kimlik, ad, guncelSeri, eklenme, bakis, sha, gorulen, ozet } : null;
}
type Takip = TakipKaydi & { no: string; madde: string | null };

const anahtarKur = (t: { no: string; madde: string | null }): string => `${kapi.TAKIP_KAYDI_ONEKI}${t.no}/${t.madde ?? ""}`;
const etiket = (t: { no: string; madde: string | null }): string => (t.madde === null ? t.no : `${t.no} m. ${t.madde}`);

/** Kayıt gövdededir, üstveride değil: üstveri HTTP başlığıyla gider, Türkçe harf taşıyamaz. Toplu okuma bir çağrıda en çok 100 anahtar alır. */
async function takipleriOku(kv: KVNamespace): Promise<{ takipler: Takip[]; bozuk: string[] }> {
  const { TAKIP_KAYDI_ONEKI: onek } = kapi;
  const adlar = (await kv.list({ prefix: onek })).keys.map((k) => k.name);
  const takipler: Takip[] = [];
  const bozuk: string[] = [];
  for (let i = 0; i < adlar.length; i += 100) {
    for (const [anahtar, deger] of await kv.get<unknown>(adlar.slice(i, i + 100), "json")) {
      const [no, madde] = anahtar.slice(onek.length).split("/", 2) as [string, string];
      const yer = { no, madde: madde === "" ? null : madde };
      const t = kaydiCoz(deger); // boş okunan da: az önce silinmiş olabilir, ama KV yeni kaydı da bir süre boş okuyabilir
      if (t === null) bozuk.push(etiket(yer));
      else takipler.push({ ...t, ...yer });
    }
  }
  takipler.sort((a, b) => Number(a.no) - Number(b.no) || (a.madde ?? "").localeCompare(b.madde ?? "", "tr", { numeric: true }));
  return { takipler, bozuk };
}

async function duranlar(kv: KVNamespace, anahtarlar: readonly string[]): Promise<Set<string>> {
  const sonuc = new Set<string>();
  for (let i = 0; i < anahtarlar.length; i += 100) for (const [anahtar, deger] of await kv.get(anahtarlar.slice(i, i + 100), "text")) if (deger !== null) sonuc.add(anahtar);
  return sonuc;
}

const takipYaz = (kv: KVNamespace, { no, madde, ...kayit }: Takip): Promise<void> => kv.put(anahtarKur({ no, madde }), JSON.stringify(kayit));

// --- değişikliğin kimliği ----------------------------------------------------------------------------------------------------

/** Günü değil kanunu taşır: kaynak bir kanunu iki ayrı günle yazabiliyor. Maddeyi de taşır: aynı kanunun sonradan işlenen maddesi yeni değişikliktir. */
type AnahtarliKayit = Pick<Kayit, "tarih" | "yururluk" | "degistiren">;
const kayitAdi = (k: AnahtarliKayit): string => `${k.degistiren.tur}|${k.degistiren.no ?? kayitGunu(k) ?? ""}`;
const degisiklikAnahtari = (k: AnahtarliKayit, d: Pick<TarihceDegisikligi, "madde" | "yer" | "tur">): string => `${kayitAdi(k)}|${d.madde ?? d.yer ?? ""}|${d.tur}`;
/** Yalnız çizelgede duran kaydın değişikliği yoktur; o da bir kez görülür. */
const kayitAnahtarlari = (k: AnahtarliKayit & { degisiklikler: readonly Pick<TarihceDegisikligi, "madde" | "yer" | "tur">[] }): string[] => (k.degisiklikler.length === 0 ? [`${kayitAdi(k)}|çizelge`] : k.degisiklikler.map((d) => degisiklikAnahtari(k, d)));

async function gorulenKur(k: OkunanKanun, hedef: MaddeNo | null): Promise<Gorulen> {
  const metin = hedef === null ? k.parcalar.map((p) => p.ham) : k.tarihce.maddeler.filter((m) => maddeyeDokunur(m, hedef)).map((m) => m.metin);
  return {
    gorulen: [...new Set(maddeninKayitlari(k.tarihce.kayitlar, hedef).flatMap(kayitAnahtarlari))],
    ozet: (await sha256Hex(sadeMetin(metin.join("\n")))).slice(0, 16),
  };
}

const maddeCoz = (madde: string | null): MaddeNo | null => (madde === null ? null : maddeNoCoz(madde));

// --- gece takibinin durumu ---------------------------------------------------------------------------------------------------

type GeceTakibi = { sonGun: string | null; bekleyenler: TakipSonucu["bekleyenler"]; /** Torba kanunun andığı ama metni o gece yenilenmeyen kanunlar. */ disarida: TakipSonucu["bekleyenler"]; /** Hangi kanunu değiştirdiği daha okunmamış Resmî Gazete kalemleri. */ belirsiz: number; /** Fihristi okunamadan geçilen günler. */ atlananGunler: string[]; /** İşlenemeden bırakılan kalemler. */ birakilan: number };

/** Bekleyen kalemin hedefi numarasıyla (`t:"no"`, `g`siz) ya da değiştirilen kanunun adı ve numarasıyla (`r:"temel"`) yazılıdır. */
async function geceTakibi(ab: ArsivBaglami, nolar: ReadonlySet<string>, esik = "9999"): Promise<GeceTakibi> {
  const { TAKIP_SON_GUN_ADI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI } = kapi;
  const { results } = await ab.env.ARSIV_SICAK.prepare("SELECT ad, deger_json FROM is_durumu WHERE ad IN (?1, ?2, ?3)").bind(TAKIP_SON_GUN_ADI, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI).all<{ ad: string; deger_json: string }>();
  const deger = (ad: string): Record<string, unknown> => JSON.parse(results.find((r) => r.ad === ad)?.deger_json ?? "{}") as Record<string, unknown>;
  const { gun: sonGun } = deger(TAKIP_SON_GUN_ADI);
  const sonuc: GeceTakibi = { sonGun: gunMu(sonGun) ? sonGun : null, bekleyenler: [], disarida: [], belirsiz: 0, atlananGunler: [], birakilan: 0 };
  const hatalar = deger(TAKIP_HATALAR_ADI);
  const dizi = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.map((y) => Object(y) as Record<string, unknown>) : []);
  const metinler = (x: unknown): string[] => (Array.isArray(x) ? x.filter(metinMi) : []);
  sonuc.atlananGunler = [...metinler(hatalar.gunler_yok), ...dizi(hatalar.mukerrer_yok).flatMap((m) => (gunMu(m.gun) ? [`${m.gun} (mükerrer)`] : []))].filter((g) => g >= esik).sort();
  const kalemler = new Set([...metinler(hatalar.atlanan), ...metinler(hatalar.kesilen), ...dizi(hatalar.bulunamayan).flatMap((b) => (metinMi(b.id) ? [b.id] : []))]);
  // Kimlik `rg:20261218-4`: günü okunamayan kalem de sayılır.
  sonuc.birakilan = [...kalemler].filter((id) => !((/^rg:(\d{8})/.exec(id)?.[1] ?? "99999999") < esik.replace(/-/g, ""))).length;
  sonuc.disarida = dizi(hatalar.disarida).flatMap(({ id, gun, nolar: anilan }) => (metinMi(id) && gunMu(gun) ? metinler(anilan).flatMap((no) => (nolar.has(no) ? [{ mevzuat_no: no, rg_gunu: gun, rg_kimlik: id }] : [])) : []));
  const liste = deger(TAKIP_BEKLEYEN_ADI).liste;
  for (const oge of Array.isArray(liste) ? liste : []) {
    const { id, gun, hedefler: ilk, tekrar } = Object(oge) as Record<string, unknown>;
    if (!metinMi(id) || !gunMu(gun)) continue;
    const hedefler = [ilk, tekrar].flatMap((l) => (Array.isArray(l) ? l.map((x) => Object(x) as Record<string, unknown>) : []));
    if (hedefler.some((h) => h.t === "metin")) sonuc.belirsiz++;
    const anilan = new Set(hedefler.flatMap((h) => (typeof h.no === "string" && ((h.t === "no" && h.g === undefined) || (h.t === "ad" && h.r === "temel")) ? [h.no] : [])));
    for (const no of anilan) if (nolar.has(no)) sonuc.bekleyenler.push({ mevzuat_no: no, rg_gunu: gun, rg_kimlik: id });
  }
  return sonuc;
}

// --- işlemler ------------------------------------------------------------------------------------------------------------

const gunFarki = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / GUN_MS;

/** `sonraki`: okundu sayılırsa yazılacak kayıt. */
type Degisen = { t: Takip; k: OkunanKanun; yeni: Kayit[]; notsuz: boolean; sonraki: Takip };

/** Yalnız sürüm damgası değişen takipler için kanunu okur. */
async function bak(ab: ArsivBaglami, takipler: readonly Takip[], damga: Awaited<ReturnType<typeof damgalar>>, bakis: string, kalanMs: () => number) {
  const okunan = new Map<string, OkunanKanun | null>();
  const sonuc = { degisen: [] as Degisen[], ayni: [] as { t: Takip; sonraki: Takip }[], bakilamayan: [] as Takip[] };
  for (const t of takipler) {
    if (damga.get(t.kimlik)?.sha === t.sha) {
      sonuc.ayni.push({ t, sonraki: { ...t, bakis } });
      continue;
    }
    if (!okunan.has(t.no)) {
      const kalan = kalanMs();
      const o = okunan.size >= TAKIP_OKUMA_AZAMI || kalan <= 0 ? null : await arsivdenOku(ab, () => kanunuOku(ab, t.no), kalan);
      if (o !== null) okunan.set(t.no, "deger" in o ? o.deger : null);
    }
    const k = okunan.get(t.no) ?? null;
    if (k === null) {
      sonuc.bakilamayan.push(t);
      continue;
    }
    const hedef = maddeCoz(t.madde);
    const simdiki = await gorulenKur(k, hedef);
    const gorulen = new Set(t.gorulen);
    const yeni = maddeninKayitlari(k.tarihce.kayitlar, hedef).flatMap((x) => {
      // Madde yeniden yazılınca eski not silinir, çizelgedeki satırı kalır: düzenleme notuyla görüldüyse yeni değildir.
      if (x.degisiklikler.length === 0) return t.gorulen.some((a) => a.startsWith(`${kayitAdi(x)}|`)) ? [] : [x];
      const degisiklikler = x.degisiklikler.filter((d) => !gorulen.has(degisiklikAnahtari(x, d)));
      return degisiklikler.length === 0 ? [] : [{ ...x, degisiklikler }];
    });
    // Görülmüş notlar silinmez: metin bir sürümde eksik okunursa aynı notlar sonra yeniden «yeni» sayılırdı.
    const sonraki: Takip = { ...t, kimlik: k.kimlik, bakis, sha: k.sha, ozet: simdiki.ozet, gorulen: [...new Set([...t.gorulen, ...simdiki.gorulen])] };
    if (yeni.length === 0 && simdiki.ozet === t.ozet) sonuc.ayni.push({ t, sonraki });
    else sonuc.degisen.push({ t, k, yeni: yeniOnce(yeni), notsuz: yeni.length === 0, sonraki });
  }
  return sonuc;
}

async function degisenleriVer(ab: ArsivBaglami, kv: KVNamespace, takipler: readonly Takip[], bozuk: readonly string[], okundu: boolean, sorgu: Record<string, unknown>, simdi: number): Promise<Zarf> {
  const bugun = istanbulZamani(new Date(simdi)).slice(0, 10);
  const basla = Date.now();
  const kalanMs = (): number => TAKIP_BUTCESI_MS - (Date.now() - basla);
  const esik = new Date(Math.min(...takipler.map((t) => Date.parse(t.bakis))) - BOSLUK_GUNU * GUN_MS).toISOString().slice(0, 10);
  const durum = await arsivdenOku(ab, () => Promise.all([geceTakibi(ab, new Set(takipler.map((t) => t.no)), esik), damgalar(ab, takipler.map((t) => t.kimlik))]), TAKIP_BUTCESI_MS);
  if ("sebep" in durum) return arsivsizZarf(sorgu, durum, simdi);
  const [gece, damga] = durum.deger;
  const { degisen, ayni, bakilamayan } = await bak(ab, takipler, damga, bugun, kalanMs);

  const sonuc = bosSonuc("degisenler", takipler.length, gece.sonGun);
  const takibi = new Map(takipler.map((t) => [t.no, t]));
  // Metin torbadan yeterince sonra yeniden okunduysa kanun artık beklemiyor.
  const disarida = gece.disarida.filter((d) => !(gunFarki(d.rg_gunu, damga.get(takibi.get(d.mevzuat_no)!.kimlik)?.gun ?? d.rg_gunu) > ISLENME_GUNU));
  const bekleyenler = [...gece.bekleyenler, ...disarida];
  sonuc.bekleyenler = bekleyenler.slice(-BEKLEYEN_AZAMI);
  // Bütün takipler `bakilamayan`a düşse de sığsın.
  const { jsonBayt } = kapi;
  let kalan = kapi.YANIT_BAYT_HEDEFI - ZARF_PAYI - jsonBayt(sonuc) - jsonBayt([...takipler.map(etiket), ...bozuk]);
  const verilen: Degisen[] = [];
  const notlar: string[] = [];
  let eskiGunlu = false;
  for (const d of degisen) {
    const yazilan = await arsivdenOku(ab, () => kayitlariYaz(ab, d.yeni, d.t.madde !== null), Math.max(1, kalanMs()));
    const kayitlar = "deger" in yazilan ? yazilan.deger : null;
    const oge = { mevzuat_no: d.t.no, madde: d.t.madde, ad: d.k.ad, tr_uri: d.k.guncelSeri ? kapi.kanunUri(d.t.no, d.t.madde) : null, toplam: d.yeni.length, kayitlar: kayitlar ?? [], notsuz_degisim: d.notsuz };
    if (kayitlar === null || (jsonBayt(oge) + 1 > kalan && verilen.length > 0)) {
      bakilamayan.push(d.t);
      continue;
    }
    // Tek başına sığmayan takip en yeni kayıtlarıyla verilir; yoksa hiçbir çağrıda ilerlemezdi. Okundu sayılınca da yalnız gösterilenler görülmüş olur: sürüm damgası eski kaldığından kalanı sonraki çağrıda gelir.
    while (oge.kayitlar.length > 1 && jsonBayt(oge) + 1 > kalan) oge.kayitlar.pop();
    if (oge.kayitlar.length < oge.toplam) {
      notlar.push(`${etiket(d.t)}: ${oge.toplam} yeni kaydın ilk ${oge.kayitlar.length} tanesi verildi; kalanı okundu: true verildikten sonraki çağrıda gelir`);
      d.sonraki = { ...d.t, gorulen: [...new Set([...d.t.gorulen, ...oge.kayitlar.flatMap(kayitAnahtarlari)])] };
    }
    const [tek] = oge.kayitlar;
    if (tek !== undefined && jsonBayt(oge) + 1 > kalan) {
      const kalani = kaydiKisalt(tek, () => jsonBayt(oge) + 1 <= kalan);
      notlar.push(`${etiket(d.t)}: ${tek.tarih ?? "günsüz"} kaydının ${kalani} tanesi verildi; hepsi mevzuat_tarihce'de`);
    }
    kalan -= jsonBayt(oge) + 1;
    eskiGunlu ||= d.yeni.some((x) => gunFarki(kayitGunu(x) ?? d.t.bakis, d.t.bakis) > ESKI_GUN);
    verilen.push(d);
    sonuc.degisenler.push(oge);
  }
  sonuc.bakilamayan = [...bakilamayan.map(etiket), ...bozuk];

  const geride = gece.sonGun === null ? null : gunFarki(gece.sonGun, bugun);
  notlar.unshift(
    gece.sonGun === null
      ? "gece takibi bu arşivde daha hiçbir günü tamamlamadı: değişiklik görünmemesi bir şey göstermez"
      : `Resmî Gazete'ye ${gece.sonGun} gününe kadar bakıldı (bu gün dâhil); sonrasındaki değişiklik burada görünmez`,
    ...(verilen.length === 0 && sonuc.bakilamayan.length === 0 ? ["takiptekilerin arşivdeki metninde yeni değişiklik görülmedi; bu, değişiklik olmadığını göstermez"] : []),
    `bir torba kanun için en çok ${kapi.ATIF_AZAMI} kanunun metni yenilenir, takiptekiler öne alınır: öbürlerindeki değişiklik burada geç görünebilir ya da hiç görünmeyebilir`,
  );
  if (geride !== null && geride > 3) notlar.push(`gece takibi ${geride} gün geride`);
  if (gece.atlananGunler.length > 0) notlar.push(`şu günlerin Resmî Gazetesi okunamadı: ${gece.atlananGunler.slice(-10).join(", ")}; o günlerin değişiklikleri burada görünmez`);
  if (gece.birakilan > 0) notlar.push(`${gece.birakilan} Resmî Gazete kalemi işlenemeden bırakıldı: takiptekilerden birini değiştirmiş olabilirler (türleri burada bilinmiyor: kanun değiştirmeyen yönetmelik ve tebliğler de sayılır)`);
  if (gece.belirsiz > 0) notlar.push(`${gece.belirsiz} Resmî Gazete kaleminin hangi kanunları değiştirdiği daha okunmadı`);
  if (disarida.length > 0) {
    const adlar = [...new Set(disarida.map((d) => `${d.mevzuat_no} ${kisalt(takibi.get(d.mevzuat_no)!.ad, 60)}`))];
    notlar.push(`takipteki şu kanunlar bir torba kanunda anılıyor ama metinleri gece takibinde yenilenmedi, bekleyenler'de yazılı: ${adlar.slice(0, 10).join("; ")}${adlar.length > 10 ? ` ve ${adlar.length - 10} kanun daha` : ""}`);
  }
  if (bekleyenler.length > 0) notlar.push("bekleyenler: kanunu anan düzenleme Resmî Gazete'de yayımlandı ama arşivdeki metin o günden beri yenilenmedi ya da değişikliği daha taşımıyor olabilir; kalemi resmi_gazete aracıyla okuyun");
  if (bekleyenler.length > BEKLEYEN_AZAMI) notlar.push(`${bekleyenler.length} bekleyenin son ${BEKLEYEN_AZAMI} tanesi yazıldı`);
  const cizelgeden = verilen.some((d) => d.yeni.some((x) => x.degisiklikler.length === 0));
  if (cizelgeden) notlar.push("degisiklikler alanı boş olan kayıt yalnız kanunun sonundaki yürürlük çizelgesinde yazıyor: neyi değiştirdiğini degistiren alanındaki düzenlemeden okuyun");
  if (verilen.some((d) => d.notsuz)) notlar.push("notsuz_degisim true: metin son bakıştan beri değişti ama yeni değişiklik notu yok; yalnız kaynağın yazımı da değişmiş olabilir, metni mevzuat_getir ile okuyun");
  if (eskiGunlu) notlar.push(`günü son bakıştan ${ESKI_GUN} günden eski değişiklikler de var: metin yeniden okununca ilk kez görülmüş olabilirler, yeni yapıldıklarını göstermez`);
  if (sonuc.bakilamayan.length > 0) notlar.push("bakilamayan: bu yanıta sığmadı, sırası gelmedi ya da okunamadı; değişiklik olmadığını göstermez, mevzuat_no ile tek tek sorun");
  if (bozuk.length > 0) notlar.push(BOZUK_NOTU(bozuk));

  if (okundu) {
    const ilerleyen = [...verilen, ...ayni.filter(({ t, sonraki }) => t.bakis !== bugun || t.sha !== sonraki.sha)];
    // Bu arada `cikar` ile silinen takip geri yazılmaz. KV geç yayıldığı için yarış daralır, bütünüyle kapanmaz.
    const duran = await duranlar(kv, ilerleyen.map(({ t }) => anahtarKur(t))).catch(() => new Set<string>());
    const yazimlar = await Promise.allSettled(ilerleyen.filter(({ t }) => duran.has(anahtarKur(t))).map(({ sonraki }) => takipYaz(kv, sonraki)));
    const dusen = ilerleyen.length - yazimlar.filter((y) => y.status === "fulfilled").length;
    notlar.push(dusen === 0 ? "bakılanlar okundu sayıldı" : `${dusen} takip okundu sayılamadı (kaydı okunamadı, yazılamadı ya da bu arada çıkarıldı): takipte duruyorsa değişiklikleri yeniden gelir`);
  } else if (verilen.length > 0) notlar.push("okundu: true verilene kadar aynı değişiklikler yeniden gelir");

  const ihtiyat = geride === null || geride > 3 || gece.belirsiz > 0 || gece.atlananGunler.length > 0 || gece.birakilan > 0 || bekleyenler.length > 0 || sonuc.bakilamayan.length > 0 || eskiGunlu || cizelgeden || verilen.some((d) => d.notsuz);
  return kapi.zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: verilen.length }], sorgu, notlar, toplam: verilen.length, sonuclar: [sonuc], ihtiyat, simdi });
}

const kisalt = (ad: string, azami: number): string => (ad.length > azami ? `${ad.slice(0, azami)}…` : ad);
const BOZUK_NOTU = (bozuk: readonly string[]): string => `takip kaydı okunamadı: ${bozuk.join(", ")}; az önce ekleyip çıkardıysanız bir dakika sonra yeniden sorun, sürerse islem:"cikar" ile silip yeniden ekleyin`;

const bosSonuc = (islem: TakipSonucu["islem"], toplam: number, sonGun: string | null): TakipSonucu => ({
  tip: "takip",
  islem,
  toplam,
  takipler: [],
  degisenler: [],
  bekleyenler: [],
  bakilamayan: [],
  bakilan_son_gun: sonGun,
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
});

/** `h`: girdideki kanun; `listele` ve `degisenler`de verilmemişse null. */
export async function mevzuatTakipZarfi(ctx: FederasyonBaglami, g: z.infer<typeof MevzuatTakipGirdisi>, h: KanunHedefi | null): Promise<Zarf> {
  const { zarfKur } = kapi;
  const madde = h === null || h.madde === null ? null : maddeNoYaz(h.madde);
  const simdi = kapi.saatAl(ctx).simdi();
  const bugun = istanbulZamani(new Date(simdi)).slice(0, 10);
  const { islem } = g;
  const sorgu = { ...g };
  const kv = ctx.env.KUNYE_KV;
  const ab = kapi.arsivAl(ctx);
  if (ab === null && islem !== "listele" && islem !== "cikar") return arsivsizZarf(sorgu, ARSIV_KAPALI, simdi);
  const okunanlar = await takipleriOku(kv).catch(() => null);
  if (okunanlar === null) return arsivsizZarf(sorgu, { sebep: "baglanti_kesildi", not: "takip listesi okunamadı, boş demek değildir; biraz sonra yeniden deneyin" }, simdi);
  const { takipler: hepsi, bozuk } = okunanlar;
  const secilen = h === null ? hepsi : hepsi.filter((t) => t.no === h.no && (madde === null || t.madde === madde));
  const GEC = "az önce eklediyseniz bir dakika sonra yeniden sorun"; // KV listesi yeni kaydı geç gösterebilir
  const yok = (not: string): Zarf => zarfKur({ durum: "sonuc_yok", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: 0 }], sorgu, notlar: [not], toplam: 0, simdi });

  // Kaydı okunamayan takip «takipte yok» diye anlatılmaz.
  const okunamayan = h === null ? bozuk : bozuk.filter((e) => e === etiket({ no: h.no, madde }) || (madde === null && e.startsWith(`${h.no} m. `)));
  if (secilen.length === 0 && okunamayan.length > 0 && (islem === "degisenler" || islem === "listele")) return arsivsizZarf(sorgu, { sebep: "baglanti_kesildi", not: BOZUK_NOTU(okunamayan) }, simdi);

  if (islem === "degisenler") {
    return secilen.length > 0 ? degisenleriVer(ab!, kv, secilen, okunamayan, g.okundu, sorgu, simdi) : yok(h === null ? `takipte kanun yok; mevzuat_takip(islem:"ekle", mevzuat_no:"4857") ile ekleyin (${GEC})` : `${etiket({ no: h.no, madde })} takipte değil; islem:"ekle" ile ekleyin (${GEC})`);
  }

  if (islem === "cikar") {
    const t = { no: h!.no, madde };
    // Liste geç yayılır: anahtarın kendisine de bakılır, görünmese de silinir.
    const vardi = hepsi.some((x) => x.no === t.no && x.madde === madde);
    const duruyor = vardi || bozuk.includes(etiket(t)) || (await kv.get(anahtarKur(t))) !== null;
    await kv.delete(anahtarKur(t));
    if (!duruyor) return yok(`${etiket({ no: h!.no, madde })} takipte değil${madde === null && secilen.length > 0 ? `; takipteki maddeleri: ${secilen.map((x) => x.madde).join(", ")}` : ""}`);
    return zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: 1 }], sorgu, notlar: [`${etiket(t)} takipten çıkarıldı`], toplam: 1, sonuclar: [bosSonuc(islem, hepsi.length - (vardi ? 1 : 0), null)], simdi });
  }

  const digerleri = islem === "ekle" ? bozuk.filter((e) => e !== etiket({ no: h!.no, madde })) : bozuk;
  const notlar: string[] = digerleri.length > 0 ? [BOZUK_NOTU(digerleri)] : [];
  let gosterilen = secilen;
  let toplam = hepsi.length;
  let metinGunu: string | null = null;
  if (islem === "ekle") {
    const yer = { no: h!.no, madde };
    const listedeki = hepsi.find((x) => x.no === yer.no && x.madde === madde);
    // Liste geç yayılır: duran kayıt bugünkü metinle ezilirse görülmemiş değişiklik bir daha gelmez.
    const duranKayit = listedeki ?? kaydiCoz(await kv.get(anahtarKur(yer), "json"));
    if (duranKayit !== null) {
      const var_olan: Takip = { ...duranKayit, ...yer };
      if (listedeki === undefined) toplam++;
      gosterilen = [var_olan];
      notlar.push(`${etiket(var_olan)} zaten takipte; son bakış günü ${var_olan.bakis} olarak kaldı`);
    } else {
      if (hepsi.length >= TAKIP_AZAMI) throw new kapi.GirdiHatasi([`mevzuat_no: en çok ${TAKIP_AZAMI} takip tutulur; önce islem:"cikar" ile yer açın`]);
      const okunan = await arsivdenOku(ab!, () => kanunuOku(ab!, h!.no), TAKIP_BUTCESI_MS);
      if ("sebep" in okunan) return arsivsizZarf(sorgu, okunan, simdi);
      const k = okunan.deger;
      if (k === null) return arsivsizZarf(sorgu, ARSIVDE_YOK(h!.no), simdi);
      if (h!.madde !== null && !k.tarihce.maddeler.some((m) => maddeyeDokunur(m, h!.madde!))) return yok(`madde ${madde}, ${h!.no} sayılı kanunun arşivdeki metninde bulunamadı; takibe alınmadı`);
      const t: Takip = { no: h!.no, madde, kimlik: k.kimlik, ad: k.ad, guncelSeri: k.guncelSeri, eklenme: bugun, bakis: bugun, sha: k.sha, ...(await gorulenKur(k, h!.madde)) };
      await takipYaz(kv, t);
      gosterilen = [t];
      toplam++;
      metinGunu = k.metinGunu;
      notlar.push(`${etiket(t)} takibe alındı; arşivdeki ${metinGunu === null ? "metinden" : `${metinGunu} günlü metinden`} sonraki değişiklikler bildirilir`, "kayıt listede bir dakika kadar geç görünebilir");
    }
  } else if (gosterilen.length === 0) return yok(`${h === null ? "takipte kanun yok" : `${etiket({ no: h.no, madde })} takipte değil`} (${GEC})`);

  const durum = ab === null ? ARSIV_KAPALI : await arsivdenOku(ab, () => Promise.all([geceTakibi(ab, new Set()), damgalar(ab, gosterilen.map((t) => t.kimlik))]), TAKIP_BUTCESI_MS);
  const [gece, damga] = "deger" in durum ? durum.deger : [null, null];
  if (gece === null) notlar.push(`metin_gunu ve bakilan_son_gun okunamadı: ${(durum as { not: string }).not}`);
  const sonuc = bosSonuc(islem, toplam, gece?.sonGun ?? null);
  // 100 takip de 24 KB'a sığsın: kalabalık listede adlar kısalır.
  const adAzami = gosterilen.length > 40 ? 24 : 200;
  sonuc.takipler = gosterilen.map((t) => ({
    mevzuat_no: t.no,
    madde: t.madde,
    ad: kisalt(t.ad, adAzami),
    tr_uri: t.guncelSeri ? kapi.kanunUri(t.no, t.madde) : null,
    eklenme: t.eklenme,
    son_bakis: t.bakis,
    metin_gunu: damga?.get(t.kimlik)?.gun ?? metinGunu,
  }));
  return zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "arsiv", durum: "tamam", toplam: gosterilen.length }], sorgu, notlar, toplam: gosterilen.length, sonuclar: [sonuc], ihtiyat: digerleri.length > 0, simdi });
}
