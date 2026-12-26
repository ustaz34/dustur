// Saklama yanıtı (uyum katmanı ikinci tur, tasarım 2026-12-23 §4): `uyum_kontrol`ün `ne_kadar_saklanir` sorusu.
//
// Saf modül: ağ, D1, saat ve günlük yok. Süre ve başlangıç yalnız kuralın parametresinden gelir; sözlük (`kurallar/saklama/kayitlar.yaml`) süre taşımaz, yalnız kaydı kurala bağlar.
// Araç saklamanın gerekmediğini hiçbir yerde söylemez: kuralı dönmeyen ve kuralı olmayan kayıt da adıyla yazılır. Tek sayı, yalnız süreler karşılaştırılabiliyorsa verilir.

import { z } from "zod";

import { SAKLAMA_ROLLERI, SaklamaSuresi, type SaklamaKaydi, type UyumSaklama } from "../tipler";
import { tetikDegerlendir } from "./tetik";
import { DONEN_DURUMLAR, KIMLIK_DESENI, TrUri, type Katalog, type Kural, type ProfilAlani, type ProjeProfili } from "./tipler";

// --- sözlük ------------------------------------------------------------------------------------------------------------

const Ad = z.string().max(80).regex(/[^\s\u200B\u2060\u180E\uFEFF]/u);

const KuralBagi = z.strictObject({
  kimlik: z.string().regex(KIMLIK_DESENI),
  /** `dayanaklar`: süreyi ve başlangıcını söyleyen hükümler; kuralın öbür dayanakları (tanım, ceza) sürenin kaynağı diye yazılmaz. */
  parametreler: z.array(z.strictObject({ ad: z.string().regex(/^[a-z0-9_]+$/u), rol: z.enum(SAKLAMA_ROLLERI), dayanaklar: z.array(TrUri).min(1) })),
  adresler: z.array(TrUri),
  /** Kuralın süresi satırdaki her kayda işlemiyorsa neye işlediği; kural dönünce açıklamaya yazılır. */
  kapsam: Ad.optional(),
});

const SozlukKaydi = z
  .strictObject({
    kayit: z.string().regex(/^[a-z_]+$/u),
    ad: Ad,
    kurallar: z.array(KuralBagi).min(1),
    suresiz: z.enum(["metinde", "yok"]).optional(),
    kanun_suresi_de_isler: z.boolean().optional(),
  })
  .refine((k) => (k.suresiz === undefined) === k.kurallar.some((b) => b.parametreler.length > 0), {
    message: "suresiz, kaydın hiçbir kuralında parametre yoksa zorunlu, birinde bile varsa yasaktır",
    path: ["suresiz"],
  })
  .refine((k) => (k.kanun_suresi_de_isler !== undefined) === (k.suresiz === "metinde"), {
    message: "kanun_suresi_de_isler yalnız suresiz: metinde iken yazılır ve o zaman zorunludur",
    path: ["kanun_suresi_de_isler"],
  });
type SozlukKaydi = z.infer<typeof SozlukKaydi>;
type ParametreBagi = z.infer<typeof KuralBagi>["parametreler"][number];

/** Kayıt türünü kurala bağlayan sözlük (`kurallar.json` `saklama_sozlugu`); `contract/schemas/saklama.schema.json` ile aynı belgeleri kabul eder. İçeriğini derleyici denetler (`saklamaHatalari`). */
export const SaklamaSozlugu = z.strictObject({
  kayitlar: z.array(SozlukKaydi).min(1),
  kuralsiz: z.array(z.strictObject({ ad: Ad, adres: TrUri.nullable() })),
});
export type SaklamaSozlugu = z.infer<typeof SaklamaSozlugu>;

/** Gömülü sözlük, okunduğu gibi; katalogda anahtar yoksa `null`. Biçimine burada bakılmaz: soru sorulunca `saklamaYaniti` bakar, sormayan çağrı bozuk sözlük yüzünden düşmez. */
export const katalogSaklamaSozlugu = (katalog: { saklama_sozlugu?: unknown }): unknown => katalog.saklama_sozlugu ?? null;

// --- süre karşılaştırması ----------------------------------------------------------------------------------------------

const AY_SAYISI = { yil: 12, ay: 1 } as const;

/** `a` ne kadar uzun: işareti `a - b`nindir. Gün yalnız günle karşılaştırılır (ay ve yılın gün sayısı değişir); öbür birimle `null`. */
function fark(a: SaklamaSuresi, b: SaklamaSuresi): number | null {
  if (a.birim === "gun" || b.birim === "gun") return a.birim === b.birim ? a.deger - b.deger : null;
  return a.deger * AY_SAYISI[a.birim] - b.deger * AY_SAYISI[b.birim];
}

/** Bilinmeyen başlangıç hiçbir şeye eşit değildir. Tek istisna: aynı kuralın «en az»ı ile «en çok»u, tek bir sürenin iki sınırıdır (5651 m.5/3). */
const ayniBaslangic = (a: SaklamaSuresi, b: SaklamaSuresi): boolean =>
  a.baslangic === b.baslangic && (a.baslangic !== null || (a.kimlik === b.kimlik && a.rol !== b.rol));

const karsilastirilir = (sureler: readonly SaklamaSuresi[]): boolean => sureler.every((a, i) => sureler.slice(i + 1).every((b) => ayniBaslangic(a, b) && fark(a, b) !== null));

const rolde = (sureler: readonly SaklamaSuresi[], rol: SaklamaSuresi["rol"]): SaklamaSuresi[] => sureler.filter((s) => s.rol === rol);

/** Bir «en az», bir «en çok»tan uzun. Karşılaştırılamayan birim çelişki sayılmaz: onu `birden_cok_baslangic` söyler. */
const celisir = (enAzlar: readonly SaklamaSuresi[], enCoklar: readonly SaklamaSuresi[]): boolean => rolde(enAzlar, "en_az").some((a) => rolde(enCoklar, "en_cok").some((c) => (fark(a, c) ?? 0) > 0));

/** Uzun olan (`yon` 1) ya da kısa olan (`yon` -1) süre; eşitlikte önce gelen. */
function uc(sureler: readonly SaklamaSuresi[], yon: 1 | -1): SaklamaKaydi["en_az"] {
  if (sureler.length === 0) return null;
  const { deger, birim } = sureler.reduce((secilen, s) => ((fark(s, secilen) ?? 0) * yon > 0 ? s : secilen));
  return { deger, birim };
}

// --- metinler ----------------------------------------------------------------------------------------------------------

const UYARI =
  "Süre yalnız bu kayıt türü ve onun gerektirdiği alanlar içindir; bütün kullanıcı verisini saklama izni değildir. " +
  "donmeyen (bu profilde dönmedi) ve kuralsiz (süre kuralı yok) listesi, saklama gerekmediği anlamına gelmez. " +
  "Metni yanıtta olmayan kuralı `sorular` vermeden, `kimlikler` ile isteyin.";
const BELLI_OLMADAN = "Belli olmadan silmeyin.";
/** Kesin bir üst sınır varken yalnız «silmeyin» demek, alan hiç netleşmezse o sınırı aşmayı söylemek olurdu. */
const BELLI_OLMADAN_UST_SINIRLI = "Belli olmadan silmeyin; belli olmasa da kesin olan en çok süreyi aşmayın.";
const KESIN_UST_SINIR = "Kesin olan en çok süreyi aşmayın.";
const BASLANGIC_YAZMIYOR = "Sürenin hangi andan başladığı kuralda yazmıyor.";
/** Süresi metinde olan kayıt. İkisi ayrıdır: birincisinde Kanundaki süre de işler; ikincisinde metin tek bir süre söyler (erişim sağlayıcının metnindeki iki yıl, aşılmayacak üst sınırdır). */
const METINDE_IKI_SURE = "Kanundaki ve yönetmelikteki süre ayrıdır (yukumluluk, adresler); ikisi de dolmadan silmeyin.";
const METINDE = "Süre kuralın metninde ve adresteki maddede yazar (yukumluluk, adresler); o süre dolmadan silmeyin.";
const SURE_YOK = "Katalogda süresi yok; ne zaman silineceğini kural ve istisnası söyler. Silme istenirse öbür kayıtların süresine de bakın; kararı araç vermez.";

const liste = (xs: readonly string[]): string => xs.join(", ");

/** Kuralın kısa adı (kimliğinin son parçası); tam kimlik aynı satırın `kurallar` listesindedir. Madde numarası yazılmaz: `aciklama` rakam taşımaz. */
const kisaAd = (kimlik: string): string => kimlik.slice(kimlik.lastIndexOf(".") + 1);

type Baglam = {
  durum: SaklamaKaydi["durum"];
  sureler: readonly SaklamaSuresi[];
  satir: Pick<SozlukKaydi, "suresiz" | "kanun_suresi_de_isler">;
  alanlar: readonly ProfilAlani[];
  /** Süreli bir satırda (`suresiz` yazılmamış) dönen ama sayı vermeyen kurallar. */
  sayisiz: readonly string[];
  /** Süresi satırdaki her kayda işlemeyen dönen kurallar. */
  kapsamli: readonly { kimlik: string; kapsam: string }[];
  donmeyen: readonly string[];
  /** Satırın yanıta giremeyen kuralı var. Kimliği yazılmaz: katalogda olup olmadığı (taslak dâhil) yanıttan öğrenilemez. */
  kuralEksik: boolean;
  /** Parametresi bulunamayan ya da süre olmayan kurallar. */
  okunamayan: readonly string[];
};

const kesinler = (sureler: readonly SaklamaSuresi[]): SaklamaSuresi[] => sureler.filter((s) => !s.bekliyor);

/** Bekleyen «en az» kesinleşirse kesin «en çok»la çelişir (`durumBul` o zaman `sure_celiskisi` der). */
const celisebilir = (sureler: readonly SaklamaSuresi[]): boolean => celisir(sureler.filter((s) => s.bekliyor), kesinler(sureler));

function aciklamaKur({ durum, sureler, satir, alanlar, sayisiz, kapsamli, donmeyen, kuralEksik, okunamayan }: Baglam): string {
  const enAzVar = rolde(sureler, "en_az").length > 0;
  const enCokVar = rolde(sureler, "en_cok").length > 0;
  const eksik = kuralEksik || okunamayan.length > 0;
  const cumleler: string[] = [];

  if (durum === "sure_celiskisi") cumleler.push("En az süre en çok süreden uzun: sayı verilmez, kararı araç vermez. Bir hukukçuya sorun.");
  if (alanlar.length > 0) cumleler.push(`Koşullu: ${liste(alanlar)} belli değil.`);
  if (durum === "kosullu") {
    const kesin = kesinler(sureler);
    const kesinUstSinir = rolde(kesin, "en_cok").length > 0;
    if (kesin.length > 0) cumleler.push(`Kesin olan süre: ${liste([...new Set(kesin.map((s) => s.kimlik))])}.`);
    if (celisebilir(sureler)) cumleler.push(`Önce şu alanı netleştirin: ${liste(alanlar)}; iki süre çelişebilir.`);
    else if (enAzVar) cumleler.push(kesinUstSinir ? BELLI_OLMADAN_UST_SINIRLI : BELLI_OLMADAN);
    else if (kesinUstSinir) cumleler.push(KESIN_UST_SINIR);
  }
  if (durum === "birden_cok_baslangic") {
    cumleler.push("Tek süre verilmez: başlangıçları ya da birimleri karşılaştırılamıyor.");
    if (enAzVar) cumleler.push("En az sürelerin hepsi dolmadan silmeyin.");
    if (enCokVar) cumleler.push("En çok süreyi ayrıca hesaplayın.");
  }
  if (durum === "tek_sure" || durum === "aralik") {
    if (enAzVar) cumleler.push("En az süre dolmadan silmeyin.");
    if (enCokVar) cumleler.push("En çok süreyi aşmayın.");
    if (durum === "aralik") cumleler.push("Aradaki kesin süre için kuralın metnine bakın.");
    if (sureler.some((s) => s.baslangic === null)) cumleler.push(BASLANGIC_YAZMIYOR);
  }
  if (kuralEksik) cumleler.push("Bu kaydın bir kuralı yanıta giremedi.");
  if (okunamayan.length > 0) cumleler.push(`Süresi okunamayan kural: ${liste(okunamayan)}.`);
  if (eksik) cumleler.push("Süre verilmez; bu, saklama gerekmediği anlamına gelmez.");
  if (eksik && satir.suresiz !== "yok") cumleler.push(BELLI_OLMADAN); // imha satırında silmeyi ertelemek önerilmez
  if (!eksik && satir.suresiz === "metinde") cumleler.push(satir.kanun_suresi_de_isler === true ? METINDE_IKI_SURE : METINDE);
  if (!eksik && satir.suresiz === "yok") cumleler.push(SURE_YOK);
  if (sayisiz.length > 0) cumleler.push(`Sayı vermeyen kural: ${liste(sayisiz)}; metnini de okuyun.`);
  for (const { kimlik, kapsam } of kapsamli) cumleler.push(`${kisaAd(kimlik)} yalnız ${kapsam} içindir.`);
  if (donmeyen.length > 0) cumleler.push(`Bu profilde dönmeyen kural: ${liste(donmeyen)}; bu, saklama gerekmediği anlamına gelmez.`);
  return cumleler.join(" ");
}

// --- yanıt -------------------------------------------------------------------------------------------------------------

const DONEN_DURUM_KUMESI: ReadonlySet<string> = new Set<string>(DONEN_DURUMLAR);

/** Kuralın parametresini süreye çevirir. Parametre yoksa ya da süre değilse `null`: eksiği uydurulmaz, satır sayı vermez (derleyici ikisini de reddeder). */
const sureKur = (kural: Kural, { ad, rol, dayanaklar }: ParametreBagi, bekliyor: boolean): SaklamaSuresi | null => {
  const prm = kural.parametreler.find((p) => p.ad === ad);
  const sure = SaklamaSuresi.safeParse({
    kimlik: kural.kimlik,
    parametre: ad,
    rol,
    deger: prm?.deger,
    birim: prm?.birim,
    baslangic: prm?.olcum_baslangici,
    dayanak_tr_uri: dayanaklar,
    bekliyor,
  });
  return sure.success ? sure.data : null;
};

/** Durum önceliği (tasarım §4, ek kararlar): sure_celiskisi > kosullu > birden_cok_baslangic > aralik > tek_sure. Çelişki yalnız kesin süreler arasında aranır. */
function durumBul(sureler: readonly SaklamaSuresi[], kosullu: boolean, suresiz: SozlukKaydi["suresiz"]): SaklamaKaydi["durum"] {
  const kesin = kesinler(sureler);
  if (celisir(kesin, kesin)) return "sure_celiskisi";
  if (kosullu) return "kosullu";
  if (sureler.length === 0) return suresiz === "metinde" ? "metinde" : "sure_yok";
  if (!karsilastirilir(sureler)) return "birden_cok_baslangic";
  return rolde(sureler, "en_az").length > 0 && rolde(sureler, "en_cok").length > 0 ? "aralik" : "tek_sure";
}

/**
 * Bütün kuralları kendisi değerlendirir: motorun çıktısı `alanlar` süzgecinden geçtiği için kullanılmaz. `insanIncelemesi` doğruysa yanıtın ipucu `require_human_review` olur.
 * `saklama: null`: süre bilgisi verilemedi (sözlük yok ya da biçimi bozuk); çağıran bunu notla söyler, yanıtın öbür bölümleri düşmez.
 */
export function saklamaYaniti(g: { katalog: Katalog; sozluk: unknown; profil: ProjeProfili }): { saklama: UyumSaklama | null; insanIncelemesi: boolean } {
  const cozulen = SaklamaSozlugu.safeParse(g.sozluk);
  if (!cozulen.success) return { saklama: null, insanIncelemesi: false };
  // taslak kuralın kimliği de yanıta giremez
  const katalog = new Map(g.katalog.kurallar.filter((k) => DONEN_DURUM_KUMESI.has(k.durum)).map((k) => [k.kimlik, k]));

  const kayitlar: SaklamaKaydi[] = [];
  const donmeyenKayitlar: UyumSaklama["donmeyen"] = [];
  let insanIncelemesi = false;
  for (const satir of cozulen.data.kayitlar) {
    const { kayit, ad, kurallar, suresiz } = satir;
    const bakilan = kurallar.flatMap((bag) => {
      const kural = katalog.get(bag.kimlik);
      return kural === undefined ? [] : [{ bag, kural, ...tetikDegerlendir(kural.tetik, g.profil) }];
    });
    const donmeyen = bakilan.filter((b) => b.sonuc === "yanlis").map((b) => b.kural.kimlik);
    const donen = bakilan.filter((b) => b.sonuc !== "yanlis");
    const bulunamayan = kurallar.filter((bag) => !katalog.has(bag.kimlik));
    if (donen.length === 0 && bulunamayan.length === 0) {
      donmeyenKayitlar.push({ kayit, ad, kurallar: donmeyen });
      continue;
    }

    // Satırın bir kuralı bulunamaz ya da süresi okunamazsa kalan süreler tek süre gibi görünür: hiçbiri yazılmaz, eksik söylenir.
    const okunan = donen.map(({ bag, kural, sonuc }) => ({ bag, sureler: bag.parametreler.map((p) => sureKur(kural, p, sonuc === "bilinmiyor")) }));
    const okunamayan = okunan.filter((o) => o.sureler.includes(null)).map((o) => o.bag);
    const eksik = [...bulunamayan, ...okunamayan];
    const sureler = eksik.length > 0 ? [] : okunan.flatMap((o) => o.sureler.filter((s) => s !== null));
    const alanlar = [...new Set(donen.flatMap((b) => b.bilinmeyenAlanlar))].sort();
    const durum = durumBul(sureler, donen.some((b) => b.sonuc === "bilinmiyor"), eksik.length > 0 ? "yok" : suresiz);
    insanIncelemesi ||= durum === "sure_celiskisi" || celisebilir(sureler);
    const sayili = durum === "tek_sure" || durum === "aralik";
    kayitlar.push({
      kayit,
      ad,
      durum,
      en_az: sayili ? uc(rolde(sureler, "en_az"), 1) : null,
      en_cok: sayili ? uc(rolde(sureler, "en_cok"), -1) : null,
      sureler,
      kurallar: donen.map((b) => b.kural.kimlik),
      // yazılamayan sürenin hükmü adreslerde kalır
      adresler: [
        ...new Set([
          ...donen.flatMap(({ bag, kural }) => [...bag.adresler, ...(kural.istisnalar ?? []).map((i) => i.dayanak.tr_uri)]),
          ...eksik.flatMap((bag) => [...bag.adresler, ...bag.parametreler.flatMap((p) => p.dayanaklar)]),
        ]),
      ],
      netlestiren_alanlar: alanlar,
      aciklama: aciklamaKur({
        durum,
        sureler,
        satir,
        alanlar,
        sayisiz: suresiz !== undefined ? [] : donen.filter((b) => b.bag.parametreler.length === 0).map((b) => b.kural.kimlik),
        kapsamli: donen.flatMap(({ bag, kural }) => (bag.kapsam === undefined ? [] : [{ kimlik: kural.kimlik, kapsam: bag.kapsam }])),
        donmeyen,
        kuralEksik: bulunamayan.length > 0,
        okunamayan: okunamayan.map((b) => b.kimlik),
      }),
    });
  }
  return {
    saklama: { kayitlar, donmeyen: donmeyenKayitlar, kuralsiz: cozulen.data.kuralsiz, uyari: UYARI },
    insanIncelemesi,
  };
}
