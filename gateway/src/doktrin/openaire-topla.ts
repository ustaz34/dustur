// OpenAIRE künyelerinin toplanması: her gece bir yıl dilimi, kendi R2 nesnesine. `zamanlanmis.ts` aylık toplama (`topla.ts`) `guncel` dönünce, yani Crossref ve DOAJ'ın çalışmadığı gecelerde çağırır.
//
// NEDEN AYRI. Bütün sorgu 19.665 kayıttır (25 Aralık 2026), sayfası en çok 100: tek gecede aylık toplamanın 10 dakikasına sığmaz, orada düşse bütün ayı düşürürdü.
//
// AKIŞ (`openaireDiliminiTazele`)
//   1) Bu ay tazelenmemiş ilk dilim seçilir. Aramaya ayın gününe göre dönen yerden başlanır: hep düşen bir dilim öbürlerinin sırasını tutmaz. Açılamayan nesne tazelenmemiş sayılır.
//   2) Dilim imleçle sayfalanır: aynı anda tek istek, aralarında en az 1 sn; yönlendirme izlenmez. Geçici hata (429, 5xx, ağ, süre) sayfa başına iki kez yinelenir, `Retry-After` beklenir.
//   3) Hukuk dışı dergilerin kayıtları (`openaireAyristir`), ana depoda bulunan ve yinelenen künyeler (`ekSuzgeci`) atılır; kalanı dilimin nesnesinin üstüne yazılır, eskisinin yeri `r2_bayt`
//      kotasına iade edilir. Atılanların sayısı nedenine göre günlüktedir.
//   4) Yarım kalan, sınırı aşan, hiç künye vermeyen ya da eskisinin yarısından aza düşen dilim YAZILMAZ (`yetersiz`): eski nesnesi durur, sırası gelince yeniden denenir. Ara durum tutulmaz.
//
// Günlük satırları yalnız sabit ad, dilim adı ve sayı taşır.

import { kotaDurumu, kotaIade } from "../arsiv/kota";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../arsiv/normal";
import { PaketYazici } from "../arsiv/paket";
import { r2KotasiylaYaz } from "../arsiv/r2-kotasi";
import { GOVDE_AZAMI_BAYT, hamRetryAfterSnOku, uaOlustur } from "../kaynak/istemci";
import { istanbulZamani, type DoktrinKunyesi } from "../tipler";
import { DEPO_ONEKI, type DepoKaydi, type DoktrinDeposu, type EkDepo } from "./depo-tipi";
import { atilanSifir, ekDepoAnahtari, ekDepoOku, ekSuzgeci, OPENAIRE_DILIMLERI, openaireAyristir, type Atilan, type EkSuzgeci, type OpenaireDilimi, type OpenaireSayfasi } from "./openaire";
import type { DoktrinOrtami } from "./topla";

const SAYFA_BOYU = 100;
/** Bir dilimin en çok isteği, yinelemeler dâhil. */
export const ISTEK_AZAMI = 40;
export const DILIM_SURESI_MS = 240_000;
const ISTEK_SURESI_MS = 45_000;
const ARALIK_MS = 1_000;
const YINELEME_MS = [5_000, 15_000] as const;
/** Bildirilen toplamın en çok yüzde biri eksik kalabilir: toplama sürerken bir iki kaydın yeri değişince dilim düşmesin. */
const EKSIK_PAYI = 100;
/** Toplamadan önce kotada aranan boş yer; beklenen dilimden (≈ 0,1 MB) büyük tutulur. Kesin ayırma yazarken yapılır. */
const DILIM_YERI_BAYT = 1024 * 1024;

const dilimAdresi = (d: OpenaireDilimi, imlec: string): string =>
  `https://api.openaire.eu/graph/v2/researchProducts?search=hukuk&type=publication&countryCode=TR&fromPublicationDate=${d.bas}-01-01&toPublicationDate=${d.bit}-12-31` +
  `&pageSize=${SAYFA_BOYU}&cursor=${imlec === "*" ? "*" : encodeURIComponent(imlec)}`;

/** Dilimin toplanması düştü; `neden` sabit bir koddur (günlüğe yazılır). */
class DilimDustu extends Error {
  constructor(readonly neden: string) {
    super(neden);
  }
}

/** Sabit günlük satırı; günlük yazılamasa bile istisna fırlatmaz. */
function gunluk(olay: string, ek: Record<string, string | number> = {}): void {
  try {
    console.log(JSON.stringify({ olay, ...ek }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

// --- istek -----------------------------------------------------------------------------------------------------

/** Gövdeyi sınırla okur; süre dolunca okuma da kesilir. */
async function govdeOku(govde: ReadableStream<Uint8Array>, sinyal: AbortSignal): Promise<string> {
  let bayt = 0;
  const sinirli = new TransformStream<Uint8Array, Uint8Array>({
    transform(parca, d) {
      bayt += parca.byteLength;
      if (bayt > GOVDE_AZAMI_BAYT) d.error(new DilimDustu("govde_cok_buyuk"));
      else d.enqueue(parca);
    },
  });
  return new Response(govde.pipeThrough(sinirli, { signal: sinyal })).text();
}

/** Sıralı istek atan işlev: aralığı, süre ve istek sınırını, yinelemeleri uygular. Yalnız `DilimDustu` fırlatır. */
function istekciKur(o: DoktrinOrtami, ua: string, baslangic: number): { sayfaAl: (adres: string) => Promise<OpenaireSayfasi>; sayi: () => number } {
  const { getir, saat } = o; // `getir` nesnesiz çağrılmalıdır: workerd `fetch`i başka bir `this` ile kabul etmez
  const kalanMs = (): number => DILIM_SURESI_MS - (saat.simdi() - baslangic);
  let sayi = 0;

  /** Gövde metni ya da geçici hata; kalıcı hata fırlatır. */
  const tekIstek = async (adres: string): Promise<{ metin: string } | { neden: string; bildirilenMs: number }> => {
    if (sayi >= ISTEK_AZAMI) throw new DilimDustu("buyuk_dilim");
    sayi++;
    const sinyal = AbortSignal.timeout(Math.max(1, Math.min(ISTEK_SURESI_MS, kalanMs())));
    try {
      const yanit = await getir(adres, { headers: { "user-agent": ua, accept: "application/json" }, redirect: "manual", signal: sinyal });
      if (yanit.status === 200 && yanit.body !== null) return { metin: await govdeOku(yanit.body, sinyal) };
      await yanit.body?.cancel();
      const neden = `http_${yanit.status}`;
      if (yanit.status !== 429 && yanit.status < 500) throw new DilimDustu(neden);
      return { neden, bildirilenMs: (hamRetryAfterSnOku(yanit.headers, saat.simdi()) ?? 0) * 1000 };
    } catch (hata) {
      if (hata instanceof DilimDustu) throw hata;
      return { neden: sinyal.aborted ? "zaman_asimi" : "ag_hatasi", bildirilenMs: 0 }; // istisnanın iletisi adres taşıyabilir: yazılmaz
    }
  };

  const sayfaAl = async (adres: string): Promise<OpenaireSayfasi> => {
    let dusen = { neden: "sure", bildirilenMs: 0 };
    for (const sure of [sayi === 0 ? 0 : ARALIK_MS, ...YINELEME_MS]) {
      const bekleme = Math.max(sure, dusen.bildirilenMs);
      if (bekleme >= kalanMs()) break;
      if (bekleme > 0) await o.bekle(bekleme);
      const yanit = await tekIstek(adres);
      if ("metin" in yanit) {
        try {
          return openaireAyristir(JSON.parse(yanit.metin));
        } catch {
          throw new DilimDustu("bozuk_yanit");
        }
      }
      dusen = yanit;
    }
    throw new DilimDustu(dusen.neden);
  };
  return { sayfaAl, sayi: () => sayi };
}

// --- dilim -----------------------------------------------------------------------------------------------------

type Toplam = { kayitlar: DoktrinKunyesi[]; gelen: number; toplam: number; atilan: Atilan };

/** Dilimin bütün sayfaları `cikti`ya eklenir. İlerleme yalnız YENİ kayıtla ölçülür: yinelenen sayfa, okunmamış kaydı okunmuş göstermez. */
async function dilimiTopla(d: OpenaireDilimi, sayfaAl: (adres: string) => Promise<OpenaireSayfasi>, cikti: Toplam): Promise<void> {
  const gorulen = new Set<string>();
  let imlec = "*";
  for (;;) {
    const s = await sayfaAl(dilimAdresi(d, imlec));
    const onceki = gorulen.size;
    for (const k of s.kimlikler) gorulen.add(k);
    cikti.kayitlar.push(...s.kayitlar);
    cikti.gelen = gorulen.size;
    cikti.toplam = Math.max(cikti.toplam, s.toplam);
    for (const neden of Object.keys(s.atilan) as (keyof Atilan)[]) cikti.atilan[neden] += s.atilan[neden];
    if (cikti.toplam > ISTEK_AZAMI * SAYFA_BOYU) throw new DilimDustu("buyuk_dilim"); // sınıra sığmayacağı ilk sayfada bellidir
    const eksik = cikti.toplam - gorulen.size;
    if (eksik <= 0) return;
    const yerinde = s.gelen > 0 && (gorulen.size === onceki || s.sonraki === imlec);
    if (yerinde || s.gelen === 0 || s.sonraki === null) {
      if (eksik * EKSIK_PAYI <= cikti.toplam) return;
      throw new DilimDustu(yerinde ? "imlec_ilerlemiyor" : "eksik_sayfa");
    }
    imlec = s.sonraki;
  }
}

type Sira = { dilim: OpenaireDilimi; eski: R2ObjectBody | null; eskiKayitlar: DepoKaydi[] };

/** Bu ay tazelenmemiş ilk dilim ve eski nesnesi (açılamıyorsa kayıtsız); hepsi tazeyse `null`. */
async function siradakiDilim(kova: R2Bucket, dilimler: readonly OpenaireDilimi[], ay: string, gun: number): Promise<Sira | null> {
  for (let i = 0; i < dilimler.length; i++) {
    const dilim = dilimler[(gun - 1 + i) % dilimler.length]!;
    const eski = await kova.get(ekDepoAnahtari(dilim));
    if (eski === null) return { dilim, eski, eskiKayitlar: [] };
    const depo = await ekDepoOku(eski).catch(() => null);
    if (depo?.ay !== ay) return { dilim, eski, eskiKayitlar: depo?.kayitlar ?? [] };
  }
  return null;
}

/** Süzgeç gördüğünü hatırlar: her sayım yenisiyle başlar. */
async function anaDepoSuzgeci(kova: R2Bucket, ay: string): Promise<() => EkSuzgeci> {
  const nesne = await kova.get(`${DEPO_ONEKI}${ay}.json.gz`);
  if (nesne === null) throw new Error("doktrin_deposu_yok");
  const depo: DoktrinDeposu | EkDepo = await ekDepoOku(nesne);
  const kokler = depo.kayitlar.map((k) => (depo.kokleyici_surumu === KOKLEYICI_SURUMU ? k.kok : kokMetin(normalMetin(k.baslik))));
  return () => ekSuzgeci(depo.kayitlar, kokler);
}

/**
 * Bu ay tazelenmemiş bir OpenAIRE dilimini toplar ve yazar (bkz. dosya başı). Bu ayın ana deposu yazılmış olmalıdır.
 * - `guncel`: dilim yok (kapalı), hepsi bu ay tazelendi ya da aynı anda başka bir koşu yazdı. `yazildi`: bir dilim yazıldı.
 * - `ayar:UA_ILETISIM`: iletişim adresi yok, geçersiz ya da e-posta taşıyor. `atlandi`: R2 kotasında yer yok. `yetersiz`: dilim eksik geldi ya da eskisinin yarısından aza düştü. Üçünde de hiçbir şey yazılmadı.
 * `dilimler` yalnız testler içindir.
 * @throws R2 ve D1 hataları, ana deponun okunamaması (çağıran yakalar; ertesi gece yeniden denenir).
 */
export async function openaireDiliminiTazele(o: DoktrinOrtami, dilimler: readonly OpenaireDilimi[] = OPENAIRE_DILIMLERI): Promise<"yazildi" | "guncel" | "atlandi" | "yetersiz" | "ayar:UA_ILETISIM"> {
  if (dilimler.length === 0) return "guncel";
  const kova = o.env.ARSIV_PAKET;
  const baslangic = o.saat.simdi();
  const bugun = istanbulZamani(baslangic).slice(0, 10);
  const ay = bugun.slice(0, 7);
  // Başlamamış yılın dilimi boş gelir, geceyi boşa harcardı.
  const sira = await siradakiDilim(kova, dilimler.filter((d) => d.bas <= Number(ay.slice(0, 4))), ay, Number(bugun.slice(8)));
  if (sira === null) return "guncel";
  const { dilim, eski, eskiKayitlar } = sira;

  // Kişisel e-posta kaynağa gönderilmez: iletişim adresi e-posta taşıyorsa istek çıkmaz (`topla.ts` ile aynı kural).
  let ua: string | null = null;
  try {
    if (!/@|%40|mailto:/i.test(o.env.UA_ILETISIM ?? "")) ua = uaOlustur(o.env.UA_ILETISIM);
  } catch {
    // iletişim adresi yok ya da geçersiz
  }
  if (ua === null) {
    gunluk("openaire_ua_iletisim_gecersiz");
    return "ayar:UA_ILETISIM";
  }
  const { r2_bayt: yer } = await kotaDurumu(o.env.ARSIV_SICAK, new Date(baslangic));
  if (yer.kullanilan + DILIM_YERI_BAYT > yer.tavan) {
    gunluk("openaire_kota_dolu");
    return "atlandi";
  }

  const suzgecKur = await anaDepoSuzgeci(kova, ay);
  const { sayfaAl, sayi } = istekciKur(o, ua, baslangic);
  const toplanan: Toplam = { kayitlar: [], gelen: 0, toplam: 0, atilan: atilanSifir() };
  const olculer = () => ({ toplam: toplanan.toplam, gelen: toplanan.gelen, ...toplanan.atilan, istek: sayi(), sure_ms: o.saat.simdi() - baslangic });
  try {
    await dilimiTopla(dilim, sayfaAl, toplanan);
    if (toplanan.kayitlar.length === 0) throw new DilimDustu("kayit_yok"); // boş ya da alanları değişmiş yanıt eski künyeleri silmesin
  } catch (hata) {
    if (!(hata instanceof DilimDustu)) throw hata;
    gunluk("openaire_yetersiz", { dilim: dilim.ad, neden: hata.neden, ...olculer() });
    return "yetersiz";
  }

  const suz = suzgecKur();
  const sayilar = { yeni: 0, yinelenen: 0, yili_depoda: 0 };
  const kayitlar = toplanan.kayitlar
    .map((k) => ({ ...k, kok: kokMetin(normalMetin(k.baslik)) }))
    .filter((k) => {
      const karar = suz(k, k.kok);
      sayilar[karar]++;
      return karar === "yeni";
    })
    .sort((a, b) => (b.yil ?? 0) - (a.yil ?? 0));
  // Kaynağın eksik yanıtı eski künyeleri silmesin. Ana depoya sonradan girenler sayılmaz: onların düşmesi kayıp değildir.
  const eskiSuz = suzgecKur();
  const eskiSayi = eskiKayitlar.filter((k) => eskiSuz(k, k.kok) === "yeni").length;
  if (kayitlar.length * 2 < eskiSayi) {
    gunluk("openaire_yetersiz", { dilim: dilim.ad, neden: "kuculdu", eski: eskiSayi, kayit: kayitlar.length, ...olculer() });
    return "yetersiz";
  }
  const depo: EkDepo = { surum: 1, ay, toplanma_tarihi: bugun, kokleyici_surumu: KOKLEYICI_SURUMU, kayitlar };
  const yazici = new PaketYazici();
  await yazici.ekle(JSON.stringify(depo));
  const bayt = yazici.bitir();
  const anahtar = ekDepoAnahtari(dilim);
  const sonuc = await r2KotasiylaYaz({
    db: o.env.ARSIV_SICAK,
    simdi: new Date(o.saat.simdi()),
    bayt: bayt.byteLength,
    yaz: async () => (await kova.put(anahtar, bayt, { httpMetadata: { contentType: "application/gzip" }, onlyIf: eski === null ? { etagDoesNotMatch: "*" } : { etagMatches: eski.etag } })) !== null,
    nesneVar: async () => ((await kova.head(anahtar))?.etag ?? eski?.etag) !== eski?.etag, // yazım oldu mu: nesne eskisinden başka
    iadeHatasi: () => gunluk("openaire_r2_iade_hatasi", { bayt: bayt.byteLength }),
  });
  if (sonuc === "kota_dolu") {
    gunluk("openaire_kota_dolu", { bayt: bayt.byteLength });
    return "atlandi";
  }
  if (sonuc === "var") return "guncel"; // eşzamanlı başka bir koşu yazdı
  if (eski !== null) {
    try {
      await kotaIade(o.env.ARSIV_SICAK, "r2_bayt", eski.size);
    } catch {
      gunluk("openaire_r2_iade_hatasi", { bayt: eski.size }); // sayaç gerçeğin altına inmez
    }
  }
  gunluk("openaire_yazildi", { dilim: dilim.ad, kayit: sayilar.yeni, yinelenen: sayilar.yinelenen, yili_depoda: sayilar.yili_depoda, bayt: bayt.byteLength, ...olculer() });
  return "yazildi";
}
