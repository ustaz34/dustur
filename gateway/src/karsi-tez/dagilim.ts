// `karsi_tez_tara`nın `dagilim` bölümü (tasarım 2026-12-23 §6.2; tam sayım planı, Görev 6): istenen maddeleri anan kararların yayımlanmış sayımdaki sayıları.
//
// 0 YOKLUK DEĞİLDİR: anılmayan madde, süzgece uymayan karar, okunamayan sayım, sayılmamış mahkeme ve tanınmayan daire ayrı sözlerle yazılır. Yalnız sayı, payda ve kapsam vardır; oran ve yorum yoktur.
// `mevzuat_getir` aynı maddeye aynı sayıyı verir (`araclar/mevzuat.ts` `maddeninDagilimi`): madde, kanundaki yazımıyla sayılır.

import { maddeNoCoz, maddeNoTam, maddeNoYaz, maddeSec, oburYazimi, type MaddeNo } from "../araclar/madde-ayikla";
import { yanittakiNo } from "../araclar/onekli-madde";
import type { ArsivBaglami } from "../arsiv/baglam";
import { butceyle } from "../arsiv/karar-kolu";
import { okumaKotasiyla } from "../arsiv/okuma-kotasi";
import { aymBirimi, maddeDagilimi, mahkemesiSayilmadi, sayimBilgisi, sayimHatasi, suzgeciCoz, type SayimBilgisi, type SayimSuzgeci } from "../arsiv/sayim/oku";
import { KAPSAM_SINIRLARI } from "../arsiv/sayim/toplama";
import { KAYNAK_TURU } from "../arsiv/soguk";
import type { SogukKunye } from "../arsiv/tipler";
import { arsivEtiketleri, daireCoz, daireNormal } from "../daire-normal";
import { maddeleriOku, type MaddeKaydi } from "../dayanak/madde-oku";
import { ortakNumaraSozu } from "../ortak-numarali-kanunlar";
import { sonucMahkemesi } from "../sonuc-turu";
import type { KarsiTezSonucu } from "../tipler";
import { maddeYazimi, type Madde } from "./suzgec";

/** `soruldu`: arşivdeki sayıma başvuruldu. `kapsam` ve `soylenemeyen` yanıtın aynı adlı listelerine eklenir; bölümde veri yoksa boştur. */
export type DagilimBolumu = { bolum: KarsiTezSonucu["dagilim"]; soruldu: boolean; kapsam: string[]; soylenemeyen: string[] };

const SAYIM_YOK = "arşivde maddeyi anan kararların sayımı henüz yapılmadı; bu alan, dağılım hakkında bilgi vermez";
const MADDE_VERILMEDI = "madde verilmedi: dağılım yalnız kanun maddesi için sayıldı, maddeler alanına yazın";
const YOKLUK_DEGIL = "bu, karar olmadığını göstermez";
const TAM_AD = "tam adını yazın (örn. 3. Hukuk Dairesi, Danıştay 6. Daire, Anayasa Mahkemesi İkinci Bölüm) ya da daire alanını boş bırakın";
const DAIRE_TANINMADI = `daire adı tanınmadı: sayımda bu adla karar bulunamadı; ${TAM_AD}`;
const DAIREYE_BAKILAMADI = `bu daire adıyla maddeyi anan karar sayılmadı, adın arşivde olup olmadığına bakılamadı; ${YOKLUK_DEGIL}; ${TAM_AD}`;

const mahkemeSayilmadi = ({ arsiv }: SayimBilgisi): string => `o mahkemenin kararları bu sayımda yoktur (sayılan arşiv: ${arsiv}); ${YOKLUK_DEGIL}`;

/** Sayıyı değil yalnız adları denetleyen D1 bakışlarının süresi: yavaş D1 bölümün payını (`yurut.ts` `SURE.dagilim`, 2 sn) yemesin, sayı R2'den yine gelsin. */
const BAKIS_MS = 600;

const verisiz = (neden: string, soruldu: boolean): DagilimBolumu => ({ bolum: { durum: "yapilamadi", neden, veri: null }, soruldu, kapsam: [], soylenemeyen: [] });
/** Madde verilmemiş sorunun bölümü; sayıma bakılamadığında da doğrudur. */
export const maddesizDagilim = (): DagilimBolumu => verisiz(MADDE_VERILMEDI, false);

// --- maddenin kanundaki yazımı ---------------------------------------------------------------------------------------------------

/** Maddenin karıştırılan yazımları, istenen başta: `8/I` ile `8/İ`, `geçici 1` ile `muvakkat 1`. Öbür maddelerde tek yazım. */
function yazimlar(no: MaddeNo): MaddeNo[] {
  const harfEsi = { ...no, harf: no.harf.includes("İ") ? no.harf.replaceAll("İ", "I") : no.harf.replaceAll("I", "İ") };
  return [no, ...(harfEsi.harf === no.harf ? [] : [harfEsi])].flatMap((n) => {
    const obur = oburYazimi(n);
    return obur === null ? [n] : [n, obur];
  });
}

type Sayilacak = { m: Madde; cekinceler: string[] };

const maddeAnahtari = (kanun_no: string, no: MaddeNo): string => `${kanun_no}/${maddeNoYaz(no)}`;

/**
 * İstenen maddenin sayımdaki adı ve sayının çekinceleri. `kayitlar`: karıştırılan yazımların arşivdeki metinleri. Kanundaki yazım bilinmiyorsa madde, `mevzuat_getir`in yanıtta yazacağı adla sayılır
 * (`muvakkat 1` → `geçici 1`) ve bu söylenir; iki yazım birlikte istendiyse (`istenenler`) çevrilmez, ikisi de yanıtta kalır.
 */
function sayilacakMadde({ kanun_no, madde }: Madde, kayitlar: ReadonlyMap<string, MaddeKaydi | null>, istenenler: ReadonlySet<string>): Sayilacak {
  const ortak = ortakNumaraSozu(kanun_no);
  const cekinceler = ortak === null ? [] : [`${ortak}.`];
  const istenen = maddeNoCoz(madde);
  const adaylar = istenen === null ? [] : yazimlar(istenen);
  if (istenen === null || adaylar.length < 2) return { m: { kanun_no, madde }, cekinceler };
  const bulunan = adaylar.filter((n) => (kayitlar.get(maddeAnahtari(kanun_no, n)) ?? null) !== null);
  const kanundaki = maddeSec(bulunan, (n) => n, istenen);
  if (kanundaki === undefined) {
    const oburu = oburYazimi(istenen);
    const ad = maddeNoYaz(yanittakiNo(istenen, oburu !== null && istenenler.has(maddeAnahtari(kanun_no, oburu)) ? oburu : null));
    return { m: { kanun_no, madde: ad }, cekinceler: [`Maddenin kanundaki yazımı arşivden okunamadı; yalnız «${ad}» diye anan kararlar sayıldı.`, ...cekinceler] };
  }
  const obur = oburYazimi(kanundaki);
  const ad = yanittakiNo({ ...istenen, harf: kanundaki.harf }, bulunan.find((n) => obur !== null && maddeNoTam(n, obur)) ?? null);
  return {
    m: { kanun_no, madde: maddeNoYaz(ad) },
    // `mevzuat_getir`in cümlesi: iki yazımın sayısı toplanmaz, aynı karar ikisini de taşıyabilir.
    cekinceler: [...(kanundaki.onek === "muvakkat" && ad.onek !== "muvakkat" ? [`Madde kanunda «${maddeNoYaz(kanundaki)}» diye yazılıdır; onu yalnız bu yazımla anan kararlar sayıya girmez.`] : []), ...cekinceler],
  };
}

/** Kanunun metnine yalnız yazımı karıştırılan madde için, en çok `BAKIS_MS` bakılır. Asla fırlatmaz: metin okunamazsa kanundaki yazım bilinmiyordur. */
async function sayilacaklar(ab: ArsivBaglami, istenenler: readonly Madde[]): Promise<Sayilacak[]> {
  const maddeler = istenenler.map(maddeYazimi);
  const aranan = maddeler.flatMap(({ kanun_no, madde }) => {
    const no = maddeNoCoz(madde);
    const l = no === null ? [] : yazimlar(no);
    return l.length < 2 ? [] : l.map((n) => ({ kanun_no, madde: maddeNoYaz(n) }));
  });
  const bilinmiyor = (): ReadonlyMap<string, MaddeKaydi | null> => new Map();
  const kayitlar = aranan.length === 0 ? bilinmiyor() : await butceyle(ab, () => maddeleriOku(ab, aranan).catch(bilinmiyor), BAKIS_MS, bilinmiyor);
  const istenenAdlar = new Set(maddeler.map((m) => `${m.kanun_no}/${m.madde}`));
  return [...new Map(maddeler.map((m) => sayilacakMadde(m, kayitlar, istenenAdlar)).map((x) => [`${x.m.kanun_no}/${x.m.madde}`, x])).values()];
}

// --- bölüm -----------------------------------------------------------------------------------------------------------------------

type Birim = "sayildi" | "sayilmadi" | "taninmadi" | "bakilamadi";
/**
 * Sayılan kararları olan bir birimin adı mı? Yüksek mahkemelerin kurulları ve Anayasa Mahkemesi'nin birimleri kapalı listedir. Öbür ad sayımın yapıldığı künyelerde aranır (dizinden tek satır): istinaf dairesinin
 * listesi yoktur, `99. HD` ise daire adıdır ama öyle bir daire yoktur. İlk derece mahkemesinin kararları sayılmaz. Arşive bakılamadıysa numaralı daire tanınmış sayılır. `sayilmadi`: arşivde kararı var, kaynağı sayılmamış.
 */
async function birimeBak(ab: ArsivBaglami, { sayilmayan }: SayimBilgisi, daire: string): Promise<Birim> {
  const etiketler = arsivEtiketleri(daireCoz(daire)?.ad ?? daire);
  const cozulen = daireCoz(etiketler[0]!);
  const anahtarlar = etiketler.map(daireNormal);
  if (anahtarlar[0] === "") return "taninmadi"; // harfsiz ad; arşivde bu anahtar birimi boş kararlarındır
  if (aymBirimi(daire) !== null || (cozulen !== null && !/^[0-9]/.test(cozulen.ad))) return "sayildi";
  const bakilamadi = (): Birim => (cozulen === null ? "bakilamadi" : "sayildi");
  const bak = (): Promise<Birim> => okumaKotasiyla(ab, 1, () =>
    ab.env.ARSIV_SOGUK.prepare("SELECT source, daire FROM kunye WHERE daire_normal IN (?1, ?2) LIMIT 1").bind(anahtarlar[0], anahtarlar.at(-1)).all<Pick<SogukKunye, "source" | "daire">>(),
  )
    .then(({ results: [k] }): Birim => {
      if (k === undefined || sonucMahkemesi({ kaynak: "korpus", tur: (KAYNAK_TURU as Readonly<Record<string, string>>)[k.source] ?? "", mahkeme: k.daire }) === "diger") return "taninmadi";
      return sayilmayan.includes(k.source) ? "sayilmadi" : "sayildi";
    })
    .catch(bakilamadi);
  return await butceyle(ab, bak, BAKIS_MS, bakilamadi);
}

const adlariYaz = (l: readonly Madde[]): string => l.map((m) => `${m.kanun_no} m.${m.madde}`).join(", ");
/** Sayısı 0 çıkan maddeler için söylenecek. */
function sifirSozu({ mahkeme, daire, yil_bas, yil_bit }: SayimSuzgeci): string {
  if (mahkeme !== undefined || yil_bas !== undefined || yil_bit !== undefined) return "sayılan kararlar arasında maddeyi anan ve süzgece uyan yok";
  return daire === undefined ? "sayılan kararlarda bu yazımla anılmıyor" : "o dairenin sayılan kararlarında bu madde anılmıyor";
}

/**
 * İstenen maddelerin dağılımı, her biri kendi paydasıyla. Süzgeç bütün maddelere uygulanır. Sayımı okunamayan madde öbürlerini düşürmez: bölüm `kismi` olur, madde `neden`de yazar.
 * @throws Sayım tanınmıyorsa ya da hiçbir madde okunamadıysa: çağıran «okunamadı» yazar, «sayım yok» demez.
 */
export async function dagilimBolumu(ab: ArsivBaglami, maddeler: readonly Madde[], istenen: SayimSuzgeci): Promise<DagilimBolumu> {
  const [bilgi, sayilan] = await Promise.all([sayimBilgisi(ab), sayilacaklar(ab, maddeler)]);
  if (bilgi === null) return verisiz(SAYIM_YOK, maddeler.length > 0);
  if (maddeler.length === 0) return maddesizDagilim();

  const s = suzgeciCoz(istenen);
  if (mahkemesiSayilmadi(bilgi, s)) return verisiz(mahkemeSayilmadi(bilgi), true);
  const okunan = await Promise.allSettled(
    sayilan.map(async ({ m, cekinceler }) => {
      const d = await maddeDagilimi(ab, bilgi, m, s);
      return { ...d, kapsam: [d.kapsam, ...cekinceler].join(" ") };
    }),
  );
  const veri = okunan.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
  const dusen = sayilan.filter((_, i) => okunan[i]!.status === "rejected").map((x) => x.m);
  if (veri.length === 0) throw okunan.find((x) => x.status === "rejected")!.reason;
  if (dusen.length > 0) {
    const neden = okunan.flatMap((x) => (x.status === "rejected" ? [sayimHatasi(x.reason)] : [])).find((ad) => ad !== null);
    console.error(JSON.stringify({ olay: "karsi_tez_adim_hatasi", adim: "dagilim_madde", neden }));
  }

  const sifirlar = veri.filter((d) => d.payda === 0);
  if (sifirlar.length === veri.length && s.daire !== undefined) {
    const birim = await birimeBak(ab, bilgi, s.daire);
    if (birim !== "sayildi") return verisiz(birim === "sayilmadi" ? mahkemeSayilmadi(bilgi) : birim === "bakilamadi" ? DAIREYE_BAKILAMADI : DAIRE_TANINMADI, true);
  }

  const hepsi = sifirlar.length === sayilan.length;
  const nedenler = [
    ...(sifirlar.length === 0 ? [] : [`${sifirSozu(s)}${hepsi ? "" : `: ${adlariYaz(sifirlar)}`}`]),
    ...(dusen.length === 0 ? [] : [`sayımı okunamadı: ${adlariYaz(dusen)}`]),
  ];
  return {
    bolum: { durum: dusen.length > 0 ? "kismi" : hepsi ? "bos" : "tamam", neden: nedenler.length === 0 ? null : [...nedenler, YOKLUK_DEGIL].join("; "), veri },
    soruldu: true,
    kapsam: [`Dağılım sayımının sınırları: ${KAPSAM_SINIRLARI.join(" ")}`],
    soylenemeyen: ["Dağılım, arşivde maddeyi anan kararları sayar; kararın o maddeye göre verildiğini ve bir davanın nasıl sonuçlanacağını göstermez."],
  };
}
