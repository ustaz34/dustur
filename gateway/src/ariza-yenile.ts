// Arıza kaydını yeniler (tasarım 2026-12-29 arıza haberi §1): kanarya turunun ve gece adımının sonunda (`zamanlanmis.ts`). Sorunlar yeniden hesaplanmaz: `kaynak_saglik` zarfının
// sağlık değerleri ve uyarıları okunur (kanarya sonuçları oraya bekçiden gelir); kaynaklara istek gitmez. Bildirim bağı varsa bildirim defterine de sorulur.
//
// GÜRÜLTÜ KURALI: sorun ilk görüldüğü gün `dusen`e yazılır, `arizalar`a ertesi gün hâlâ duruyorsa girer. Kanaryadan gelen sorunda «ertesi gün» ölçümün günüdür: gece adımı dünkü
// kanaryayı yeni ölçüm saymaz. Beklemeden girenler: `kota_dolu:*`, `arsiv_bos`, `arsiv_is_dustu:*` (uyarının kendisi 36–50 saatlik hoşgörü taşır), aynı turda `COKLU_DUSME` ya da daha çok
// kaynak. Düzelen sorun hemen çıkar. Gidip gelen kaynak: `SIK_PENCERE` günde `SIK_ESIK` ayrı KESİNTİ (arada sağlam ölçüm; art arda günler tek kesinti)
// «sık sık» diye girer, son düşmeden `SIK_PENCERE` gün geçince çıkar.
// «Bakamadım» «düzeldi» değildir: arşiv, bildirim ya da bir kaynağın durumu okunamazsa onların önceki sorunları durur.
// Dünün dolan günlük kotası (sayaç UTC gece yarısı sıfırlanır) satır henüz sıfırlanmadıysa o gün boyunca yazılır.

import { ARIZA_ANAHTARI, arizaBelleginiBosalt, kaydiCoz, sinirli, type Ariza, type ArizaKaydi } from "./ariza";
import type { ArsivBaglami } from "./arsiv/baglam";
import { donemBasi, KOTA_TAVANLARI } from "./arsiv/kota";
import { kotaDoluNotu } from "./arsiv/saglik-uyarilari";
import { KANARYA_ESKI_MS, kaynakSaglikZarfi, type SaglikManifestleri } from "./araclar/kaynak-saglik";
import { hatirlatmalar } from "./bakim-takvimi";
import type { Env } from "./env";
import { gunFarki } from "./gun";
import type { KanaryaDikisi } from "./kanarya";
import { METIN_ANAHTARI, metinKaydiCoz, metinVerilirMi } from "./metin-kaydi";
import { manifestler as paketliManifestler } from "./manifestler";
import { GERCEK_SAAT } from "./saat";
import { istanbulZamani } from "./tipler";
import type { Zarf } from "./zarf";

export const BILDIRIM_SINIRI_MS = 10_000;
const COKLU_DUSME = 10;
const SIK_PENCERE = 7;
const SIK_ESIK = 3;
const AD_AZAMI = 5;
const GUNLUK_KOTA = "vektor_sorgu_gunluk";

/** Tür → [sabit cümle, ne yapılmalı, çok kaynakta cümle]. `{}` yerine adlar, `{n}` yerine sayı gelir; üçüncü öğe yalnız kaynak türlerindedir. Sıra, haberin önem sırasıdır. */
const TURLER: Readonly<Record<string, readonly [string, string, string?]>> = {
  kota_dolu: ["Kota doldu ({})", "Ayrıntı ve yenilenme günü kaynak_saglik(\"arsiv\") notlarındadır."],
  kota_dolu_dun: ["Dün günlük kota doldu ({})", "Sayaç her gece sıfırlanır; yineliyorsa kaynak_saglik(\"arsiv\") ile bakın."],
  arsiv_bos: ["Arşiv boş", "Kanun tohumunu yükleyin (docs/kurulum.md)."],
  kaynak: ["{} kaynağı çalışmıyor", "kaynak_saglik() ile nedenine bakın.", "{n} kaynak çalışmıyor ({})"],
  sik_kaynak: ["{} kaynağı sık sık çalışmıyor", "kaynak_saglik() ile nedenine bakın.", "{n} kaynak sık sık çalışmıyor ({})"],
  metin: ["{} kaynağının belge metni açılmıyor", "kaynak_saglik(kaynak) ile son denemeye bakın; metin ucu ya da PDF okuma bozulmuş olabilir.", "{n} kaynağın belge metni açılmıyor ({})"],
  kanarya_eski: ["Günlük denemesi yapılamayan kaynak var ({})", "Kapının zamanlanmış işlerine (cron) Cloudflare panosundan bakın."],
  sik_kanarya_eski: ["Günlük denemesi sık sık yapılamayan kaynak var ({})", "Kapının zamanlanmış işlerine (cron) Cloudflare panosundan bakın."],
  durum_okunamadi: ["{} kaynağının durumu okunamıyor", "kaynak_saglik() ile yeniden bakın; sürerse Cloudflare panosunda Durable Object hatalarına bakın.", "{n} kaynağın durumu okunamıyor ({})"],
  arsiv_okunamadi: ["Arşivin durumu okunamıyor", "D1 veritabanına Cloudflare panosundan bakın."],
  arsiv_is_dustu: ["Zamanlanmış iş düşüyor ({})", "kaynak_saglik(\"arsiv\") notlarında son hata yazar."],
  takip_geride: ["Resmî Gazete gece takibi geride", "kaynak_saglik(\"arsiv\") notlarına bakın."],
  arsiv_yukleme_durdu: ["Arşiv yüklemesi durdu", "Yüklemeyi yeniden başlatın."],
  arsiv_olu_ileti: ["Bitmeyen arka plan işi var", "kaynak_saglik(\"arsiv\") notlarında nedenleri yazar."],
  nobet_guncel_degil: ["Kuralların dayandığı bir kanun uzun süredir okunamıyor", "kaynak_saglik(\"arsiv\") notlarında kanun yazar."],
  bildirim_okunamadi: ["Mevzuat takip sunucusu yanıt vermiyor", "Bildirim Worker'ına Cloudflare panosundan bakın."],
  gazete_duran: ["Mevzuat takibi Resmî Gazete'yi okuyamıyor", "proje_takip aracının durum işlemine bakın."],
  github_susan: ["Bir projenin GitHub işi 3 günden uzun süredir uğramıyor", "proje_takip aracının durum işlemine bakın; işin açık olduğunu GitHub'da denetleyin."],
};
const BEKLEMEZ: readonly string[] = ["kota_dolu", "kota_dolu_dun", "arsiv_bos", "arsiv_is_dustu"];
const BILDIRIM_TURLERI: readonly string[] = ["gazete_duran", "github_susan"];
const ARSIV_UYARILARI: readonly string[] = ["arsiv_bos", "takip_geride", "arsiv_is_dustu", "arsiv_yukleme_durdu", "arsiv_olu_ileti", "nobet_guncel_degil", "kota_dolu"];

/** `anahtar`: `<tür>` ya da `<tür>:<ad>`. `gozlem`: sorunun ölçüldüğü gün. */
type Bulgu = { anahtar: string; gozlem: string };
const turu = (anahtar: string): string => anahtar.split(":")[0]!;
const gunu = (an: number): string => istanbulZamani(an).slice(0, 10);

function zarfBulgulari(zarf: Zarf, simdi: number): Bulgu[] {
  const bugun = gunu(simdi);
  const bulgular: Bulgu[] = [];
  for (const s of zarf.sonuclar) {
    if (s.tip !== "saglik") continue;
    if (s.kaynak === "arsiv") {
      if (s.saglik === "bozuk") bulgular.push({ anahtar: "arsiv_okunamadi", gozlem: bugun });
      continue;
    }
    const k = s.son_kanarya;
    const olcum = k === null ? NaN : Date.parse(String(k.zaman));
    // Özet görünümde `saglikli` yalnız kanıtsız kaynaktır: kanaryası hiç yok (yeni kaynak, sorun değil) ya da güncel değil.
    if (s.saglik === "saglikli") {
      if (k !== null) bulgular.push({ anahtar: `kanarya_eski:${s.kaynak}`, gozlem: bugun });
    } else if (s.saglik === "tr_isci_cevrimdisi" && k === null) {
      bulgular.push({ anahtar: `durum_okunamadi:${s.kaynak}`, gozlem: bugun });
    } else {
      bulgular.push({ anahtar: `kaynak:${s.kaynak}`, gozlem: k !== null && k.durum !== "saglikli" && simdi - olcum <= KANARYA_ESKI_MS ? gunu(olcum) : bugun });
    }
  }
  for (const uyari of zarf.uyari) {
    const [ad, deger] = uyari.split(":") as [string, string?];
    if (!ARSIV_UYARILARI.includes(ad)) continue;
    // Gün ve sayı taşıyan uyarılar tek sorundur; iş ve kalem adı taşıyanlar adıyla ayrılır.
    bulgular.push({ anahtar: (ad === "arsiv_is_dustu" || ad === "kota_dolu") && deger !== undefined ? `${ad}:${deger}` : ad, gozlem: bugun });
  }
  return bulgular;
}

/** null: defter okunamadı. */
async function bildirimBulgulari(env: Env, bugun: string): Promise<Bulgu[] | null> {
  const bag = env.BILDIRIM;
  if (bag === undefined) return [];
  type Yanit = { tamam?: boolean; veri?: { projeler?: { gazete?: { takip_calismiyor?: boolean }; github?: { sessiz?: boolean } | null }[] } } | null;
  const y = await sinirli<Yanit>(async () => (await bag.cagir("durum", {})) as Yanit, BILDIRIM_SINIRI_MS, null);
  const projeler = y?.tamam === true ? y.veri?.projeler : undefined;
  if (!Array.isArray(projeler)) return null;
  return [
    ...(projeler.some((p) => p.gazete?.takip_calismiyor === true) ? [{ anahtar: "gazete_duran", gozlem: bugun }] : []),
    ...(projeler.some((p) => p.github?.sessiz === true) ? [{ anahtar: "github_susan", gozlem: bugun }] : []),
  ];
}

/** Belge metni kanaryasının düşenleri (ölçüm günüyle). null: kayıt okunamadı. */
async function metinBulgulari(kv: KVNamespace, manifestler: SaglikManifestleri): Promise<Bulgu[] | null> {
  const metin = await sinirli<string | null | undefined>(() => kv.get(METIN_ANAHTARI), BILDIRIM_SINIRI_MS, undefined);
  if (metin === undefined) return null;
  return Object.entries(metinKaydiCoz(metin)).flatMap(([kaynak, k]) => {
    const m = Object.hasOwn(manifestler.kaynaklar, kaynak) ? manifestler.kaynaklar[kaynak] : undefined;
    return k.durum === "dustu" && m?.durum === "aktif" && metinVerilirMi(kaynak, m) ? [{ anahtar: `metin:${kaynak}`, gozlem: k.gun }] : [];
  });
}

/** Dün dolan günlük kota; satır bugün sıfırlandıysa ya da okunamıyorsa bilinmez (boş). Tek satırlık okuma. */
async function dununKotasi(db: D1Database | undefined, simdi: number): Promise<Bulgu[]> {
  if (db === undefined) return [];
  const satir = await sinirli(
    () => db.prepare("SELECT donem_bas, kullanilan FROM kota WHERE kalem = ?1").bind(GUNLUK_KOTA).first<{ donem_bas: string; kullanilan: number }>(),
    BILDIRIM_SINIRI_MS,
    null,
  );
  const dun = donemBasi(GUNLUK_KOTA, new Date(simdi - 86_400_000));
  const doldu = satir !== null && satir.donem_bas === dun && kotaDoluNotu(GUNLUK_KOTA, satir.kullanilan, KOTA_TAVANLARI[GUNLUK_KOTA]) !== null;
  return doldu ? [{ anahtar: `kota_dolu_dun:${GUNLUK_KOTA}`, gozlem: gunu(simdi) }] : [];
}

/** Kaynak sorunlarının düşme günleri, ayrı kesintilerin başladığı günler ve «sık sık» sayılanlar. Önceki yenilemede süren sorun (`eski.dusen`) yeni kesinti değildir. */
function sikHesabi(eski: ArizaKaydi | null, bulgular: readonly Bulgu[], bugun: string): { gunler: Record<string, string[]>; baslar: Record<string, string[]>; sik: string[] } {
  const dusme: Record<string, string[]> = { ...eski?.gunler };
  const kesinti: Record<string, string[]> = { ...eski?.baslar };
  for (const { anahtar, gozlem } of bulgular) {
    if (!["kaynak", "kanarya_eski"].includes(turu(anahtar))) continue;
    dusme[anahtar] = [...(dusme[anahtar] ?? []), gozlem];
    if (eski?.dusen[anahtar] === undefined) kesinti[anahtar] = [...(kesinti[anahtar] ?? []), gozlem];
  }
  const yakin = (l: readonly string[] = []): string[] => [...new Set(l)].filter((g) => gunFarki(g, bugun) < SIK_PENCERE).sort();
  const gunler: Record<string, string[]> = {};
  const baslar: Record<string, string[]> = {};
  const sik: string[] = [];
  for (const [anahtar, liste] of Object.entries(dusme)) {
    const gun = yakin(liste);
    if (gun.length === 0) continue;
    gunler[anahtar] = gun;
    baslar[anahtar] = yakin(kesinti[anahtar]);
    if (baslar[anahtar]!.length >= SIK_ESIK || eski?.sik?.includes(anahtar)) sik.push(anahtar);
  }
  return { gunler, baslar, sik };
}

const adlariYaz = (adlar: readonly string[], sozu: string): string => `${adlar.slice(0, AD_AZAMI).join(", ")}${adlar.length > AD_AZAMI ? ` ve ${adlar.length - AD_AZAMI}${sozu} daha` : ""}`;

/** Aynı türün sorunları tek satır. */
function satirlar(gorunen: readonly { anahtar: string; ilk_gun: string }[]): Ariza[] {
  return Object.entries(TURLER).flatMap(([kod, [soz, ne_yapmali, cok]]) => {
    const bunlar = gorunen.filter((g) => turu(g.anahtar) === kod);
    if (bunlar.length === 0) return [];
    const adlar = bunlar.map((g) => g.anahtar.slice(kod.length + 1)).sort();
    const ne = cok !== undefined && adlar.length > 1 ? cok.replace("{n}", String(adlar.length)).replace("{}", adlariYaz(adlar, " kaynak")) : soz.replace("{}", adlariYaz(adlar, ""));
    const temiz = adlar.filter((a) => /^[a-z0-9_]+$/.test(a));
    return [{ kod, ne, ne_yapmali, ilk_gun: bunlar.map((g) => g.ilk_gun).sort()[0]!, tur: "ariza" as const, ...(temiz.length === 0 ? {} : { adlar: temiz }) }];
  });
}

export type ArizaDikisi = KanaryaDikisi & { arsiv?: ArsivBaglami };

async function yenile(env: Env, dikis: ArizaDikisi): Promise<void> {
  const kv = env.KUNYE_KV;
  if (kv === undefined) return;
  // Eski kayıt okunamazsa fırlatır ve yazılmaz: yoksa ilk görülme günleri sıfırlanırdı. Biçimsiz kayıt yok sayılır.
  const metin = await kv.get(ARIZA_ANAHTARI);
  const eski = metin === null ? null : kaydiCoz(metin);
  const saat = dikis.saat ?? GERCEK_SAAT;
  const ctx = { env, manifestler: (dikis.manifestler ?? paketliManifestler) as SaglikManifestleri, saat, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }), ...(dikis.arsiv === undefined ? {} : { arsiv: dikis.arsiv }) };
  const zarf = await kaynakSaglikZarfi(ctx, {});
  const simdi = saat.simdi();
  const bugun = gunu(simdi);
  const bulgular = zarfBulgulari(zarf, simdi);
  const bildirim = await bildirimBulgulari(env, bugun);
  bulgular.push(...(bildirim ?? [{ anahtar: "bildirim_okunamadi", gozlem: bugun }]));
  bulgular.push(...(await dununKotasi((dikis.arsiv?.env ?? env).ARSIV_SICAK, simdi)));
  // Bugün bir kez yazılan dünkü kota, sayaç bu arada sıfırlansa da gün boyunca durur.
  const dunku = `kota_dolu_dun:${GUNLUK_KOTA}`;
  if (eski?.dusen[dunku] !== undefined && eski.arizalar.some((a) => a.kod === "kota_dolu_dun") && gunu(Date.parse(eski.zaman)) === bugun && !bulgular.some((b) => b.anahtar === dunku)) bulgular.push({ anahtar: dunku, gozlem: bugun });

  const metinler = await metinBulgulari(kv, ctx.manifestler);
  bulgular.push(...(metinler ?? []));

  const { gunler, baslar, sik } = sikHesabi(eski, bulgular, bugun);

  /** Bakılamayan bölümün önceki sorunları. */
  const bakilamayan = [...(bulgular.some((b) => b.anahtar === "arsiv_okunamadi") ? ARSIV_UYARILARI : []), ...(bildirim === null ? BILDIRIM_TURLERI : []), ...(metinler === null ? ["metin"] : [])];
  const durumsuz = new Set(bulgular.filter((b) => turu(b.anahtar) === "durum_okunamadi").map((b) => b.anahtar.split(":")[1]));
  for (const [anahtar, ilk] of Object.entries(eski?.dusen ?? {})) {
    const bakilmadi = bakilamayan.includes(turu(anahtar)) || (["kaynak", "kanarya_eski"].includes(turu(anahtar)) && durumsuz.has(anahtar.split(":")[1]));
    if (!bakilmadi || bulgular.some((b) => b.anahtar === anahtar)) continue;
    // Önceden söylenmişse söylenmeye devam eder, söylenmemişse bakılamayan gün onu doğrulamaz.
    bulgular.push({ anahtar, gozlem: eski!.arizalar.some((a) => a.kod === turu(anahtar)) ? bugun : ilk });
  }

  const cokDusen = bulgular.filter((b) => turu(b.anahtar) === "kaynak").length >= COKLU_DUSME;
  const dusen: Record<string, string> = {};
  const gorunen: { anahtar: string; ilk_gun: string }[] = [];
  for (const { anahtar, gozlem } of bulgular) {
    const ilk_gun = eski?.dusen[anahtar] ?? gozlem;
    dusen[anahtar] = ilk_gun;
    const tur = turu(anahtar);
    if (gozlem > ilk_gun || BEKLEMEZ.includes(tur) || (cokDusen && tur === "kaynak")) gorunen.push({ anahtar, ilk_gun });
  }
  for (const anahtar of sik) if (!gorunen.some((g) => g.anahtar === anahtar)) gorunen.push({ anahtar: `sik_${anahtar}`, ilk_gun: gunler[anahtar]![0]! });
  const kayit: ArizaKaydi = { zaman: new Date(simdi).toISOString(), dusen, arizalar: [...satirlar(gorunen), ...hatirlatmalar(bugun)], gunler, baslar, sik };
  await kv.put(ARIZA_ANAHTARI, JSON.stringify(kayit));
  arizaBelleginiBosalt();
}

/** İstisna fırlatmaz: düşen yenileme eski kaydı bırakır; kayıt 36 saati aşınca okuyan taraf «günlük denetim çalışmıyor» der. */
export async function arizalariYenile(env: Env, dikis: ArizaDikisi = {}): Promise<void> {
  try {
    await yenile(env, dikis);
  } catch {
    console.error(JSON.stringify({ olay: "ariza_kaydi_hatasi" }));
  }
}
