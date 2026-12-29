// `toplu_sorgu` dökümü: yanıtın ilk alanı. Hangi iş yapıldı, hangisi yapılamadı ve neden; hepsini sunucu yazar, ajan sayıdan çıkarmaz.
//
// Yapılamayan işin satırında «bulunamadı», «sonucu boş» ya da sayı geçmez, «yok» denemeyeceği yazar: sıfır kayıt okuyan ajan «karşı karar yok» der. Bir satır tek başına okunabilir; bölünen grupta durum ve neden her satırda yinelenir.
// «Sorunsuz» yalnız tam koşan, uyarısız ve hükmü tutmuş işe denir; bilinmeyen kuşku sayılır.
// Döküm kesilmez. Boy `DOKUM_AZAMI`yi aşarsa önce uyarı adları azalır (tam liste işin kendi satırındadır), sonra dar biçime geçilir: nedenler kısalır, durum dışı bilgiler harfle yazılır. Ad, durum ve neden
// her biçimde durur.

import { BOYUT_KESILDI_UYARISI } from "../arsiv/karar-kolu";
import { kirp, tekSatir } from "../metin-kesimi";
import { ARSIVDEN_GELMEDI } from "../nereden";
import { isTuru, type Hukum, type IsOzeti, type IsTuru, type Kosu, type Metinsizlik, type Neden, type NedenHali } from "./is";

export const DOKUM_AZAMI = 4_000;
export const SATIR_AZAMI = 110;

export type Dokum = { istenen: number; tam: number; yarim: number; yapilamayan: number; gecersiz: number; satirlar: string[] };

type OzelDurum = "mesgul" | "aylik_esik";

/** Aynı sözü alan işler. `soz` her satırda yinelenir, `ek` grubun sonunda bir kez yazılır. */
type Grup = { adlar: string[]; soz: string; ek: string };

/** `dar`: nedenler ve açıklamalar kısalır, durum dışı bilgiler satır satır değil adın yanında harfle yazılır (`a3[su]`). Her iş en çok bir satır tutar: boyun üst sınırı buna dayanır. */
type Bicim = { uyariAdi: number; dar: boolean };

const BICIMLER: readonly Bicim[] = [
  { uyariAdi: 2, dar: false },
  { uyariAdi: 1, dar: false },
  { uyariAdi: 0, dar: false },
  { uyariAdi: 0, dar: true },
];

const AD_AZAMI = 16;
/** En uzun söz, en uzun adla aynı satıra sığar (`ad: söz.`). */
const SOZ_AZAMI = SATIR_AZAMI - AD_AZAMI - ": .".length;
const ACIKLAMA_AZAMI = 60;
const DAR_ACIKLAMA = 40;

/**
 * `dar`: dar biçimdeki hâli; ne yapılacağını yine söyler. Dar aday satırı yalnız noktalı virgülden önceki bölümü yazar: bekleme süresi o bölümdedir. Canlı sayaç (`tools/toplu-olcum/say.py`) beklemesi
 * gerektiğini «hız sınırı», «yanıt vermiyor» ve «kapının hatası» sözlerinden anlar: üçü de iki hâlde bu bölümde durur.
 */
const NEDEN_SOZU: Readonly<Record<Neden, { soz: string; dar?: string }>> = {
  istek_payi: { soz: "istek payı bitti; hemen yeniden gönderilebilir", dar: "istek payı bitti; hemen gönderin" },
  sure: { soz: "süre bitti" },
  hiz_siniri: { soz: "hız sınırı; yaklaşık 45 sn sonra", dar: "hız sınırı, 45 sn sonra" },
  kaynak_hizi: { soz: "kaynak hız sınırı koydu; en az iki dakika sonra", dar: "kaynak hız sınırı, en az 2 dk sonra" },
  kaynak_engeli: { soz: "kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz", dar: "kaynak yanıt vermiyor; hemen göndermeyin" },
  kapi_hatasi: { soz: "kapının hatası; birkaç dakika sonra yeniden gönderin", dar: "kapının hatası, birkaç dk sonra" },
  okuma_payi: { soz: "arşiv okuma payı bitti" },
  yer_yok: { soz: "yanıtta yer kalmadı" },
  girdi_hatasi: { soz: "girdi geçersiz" },
  ic_hata: { soz: "iç hata; tekli aracı deneyin" },
  // Ne beklemek ne yeniden göndermek işe yarar: bekleten iki söz burada geçmez.
  kayit_gelmedi: { soz: "canlı kaynaktan kayıt gelmedi; yokluk kanıtı değil", dar: "canlı kaynaktan kayıt gelmedi" },
};

/** Nedenin genel sözü yanıltacaksa onun yerine yazılan; yalnız kendi nedeninde geçerlidir. Sorulmamış kaynak için «kayıt gelmedi», yanıt vermiş kaynak için «yanıt vermiyor» denmez. */
const HAL_SOZU: Readonly<Record<NedenHali, { neden: Neden; soz: string; dar: string }>> = {
  kismen: { neden: "kayit_gelmedi", soz: "bazı canlı kaynaklardan kayıt gelmedi; yokluk kanıtı değil", dar: "bazı canlı kaynaklardan kayıt gelmedi" },
  kurum_bagli_degil: { neden: "kayit_gelmedi", soz: "bu kurum bağlı değil, aranmadı; yokluk kanıtı değil", dar: "bu kurum bağlı değil, aranmadı" },
  kaynak_bagli_degil: { neden: "kayit_gelmedi", soz: "bu kaynak bağlı değil, sorulmadı; yokluk kanıtı değil", dar: "bu kaynak bağlı değil, sorulmadı" },
  yalniz_arsiv: { neden: "kayit_gelmedi", soz: ARSIVDEN_GELMEDI, dar: ARSIVDEN_GELMEDI },
  arsiv_yok: { neden: "kayit_gelmedi", soz: "bu kurulumda arşiv yok, canlı kaynağa da sorulmadı", dar: "bu kurulumda arşiv yok" },
  arsiv: { neden: "kaynak_engeli", soz: "arşiv yanıt vermiyor; hemen yeniden göndermek işe yaramaz", dar: "arşiv yanıt vermiyor; hemen göndermeyin" },
};

/** `tuttu` satır istemez, `tutmadi`nın sözü adaya bağlıdır. Sıra dökümdeki sıradır. */
const HUKUM_SOZLERI: readonly { hukum: Hukum; soz: string; ek?: string }[] = [
  { hukum: "kapsam_eksik", soz: "künyesi uyuşmuyor ama kaynak eksik; atıftaki karar gerçek olabilir", ek: "Bu atıflarda «yok» denemez." },
  { hukum: "belirsiz", soz: "doğrulanamadı; var da yok da denemez, notunu okuyun" },
  { hukum: "notlu", soz: "bulundu ama notu okunmadan kullanılmaz" },
  { hukum: "mulga", soz: "hüküm yürürlükten kaldırılmış; notunu okuyun" },
];

/** Hiçbir işin koşmadığı iki durum: neden işlerin kendisinde değil, çağrıdadır. */
const OZEL_SOZ: Readonly<Record<OzelDurum, { cumle: string; neden: string }>> = {
  mesgul: { cumle: "Toplu iş koşmadı: bu oturumda başka bir toplu iş sürüyor; bitince aynen gönderin.", neden: "başka toplu iş sürüyor" },
  aylik_esik: { cumle: "Toplu iş koşmadı: aylık arşiv okuma payı doldu; araçları tek tek kullanın.", neden: "aylık okuma payı doldu" },
};

/** Metin yanıtta yok; künye ve resmî bağlantı işin satırındadır. */
const METINSIZ_SOZU: Readonly<Record<Metinsizlik, string>> = { verilmiyor: "metni verilmiyor", okunamadi: "metni okunamadı" };

const YOK_DENEMEZ: Readonly<Record<IsTuru, string>> = {
  atif: "Bu atıflarda «yok» denemez.",
  arama: "Bu konularda «yok» denemez.",
  belge: "Bu belgelerde «yok» denemez.",
};
const ESAS_EKI = "Esas numaranızı da denetleyin.";
/** Dar biçimde satırların ek sözü yoktur: «yok» denemeyeceğini ve adayın doğrulanmadığını yalnız bu iki cümle söyler. */
const DAR_EKLER = ["Yapılamayan, yarım, geçersiz, yalnız arşivde aranan ya da arşive tam bakılamayan işte «yok» denemez.", "Adayların sözünüzü desteklediği doğrulanmadı."];
const KAPANIS = "Bu yanıttan «yok» ya da «toplam şu kadar» sonucu çıkmaz.";

// --- satır dizme ------------------------------------------------------------------------------------

/** Parçaları, her satırı `on` ile başlayıp `son` ile biten en az satıra dizer; parça bölünmez. */
function diz(parcalar: readonly string[], on: string, son: string, ayirac = ", "): string[] {
  const satirlar: string[] = [];
  let govde = "";
  for (const p of parcalar) {
    const uzayan = govde === "" ? p : `${govde}${ayirac}${p}`;
    if (govde !== "" && on.length + uzayan.length + son.length > SATIR_AZAMI) {
      satirlar.push(`${on}${govde}${son}`);
      govde = p;
    } else govde = uzayan;
  }
  return govde === "" ? satirlar : [...satirlar, `${on}${govde}${son}`];
}

/** `a3` → `a4`; sonunda sayı yoksa `null`. Baştaki sıfırlar korunur (`a09` → `a10`). */
function sonrakiAd(ad: string): string | null {
  const m = /^(.*?)([0-9]+)$/.exec(ad);
  return m === null ? null : `${m[1]}${String(BigInt(m[2]!) + 1n).padStart(m[2]!.length, "0")}`;
}

/** Art arda gelen en az üç ad `a3–a6` olur; `azami`den uzun aralık yazılmaz, adlar tek tek durur. */
function adParcalari(adlar: readonly string[], azami: number): string[] {
  const parcalar: string[] = [];
  for (let i = 0; i < adlar.length; ) {
    let son = i;
    while (son + 1 < adlar.length && adlar[son + 1] === sonrakiAd(adlar[son]!)) son++;
    const aralik = `${adlar[i]}–${adlar[son]}`;
    if (son - i >= 2 && aralik.length <= azami) parcalar.push(aralik);
    else parcalar.push(...adlar.slice(i, son + 1));
    i = son + 1;
  }
  return parcalar;
}

/** Grubun satırları. `ek` son satıra sığarsa oraya, sığmazsa altına yazılır. Esas sözü belirli atıflar için yapılacak iş söyler: grubun tek satırına sığmazsa adlarıyla yinelenir. */
function grupSatirlari({ adlar, soz, ek }: Grup): string[] {
  const adli = (sonek: string): string[] => diz(adParcalari(adlar, SATIR_AZAMI - sonek.length), "", sonek);
  const satirlar = adli(`: ${soz}.`);
  if (ek === "") return satirlar;
  const son = satirlar.length - 1;
  const adIster = ek.endsWith(ESAS_EKI);
  if (satirlar[son]!.length + 1 + ek.length <= SATIR_AZAMI && (son === 0 || !adIster)) satirlar[son] += ` ${ek}`;
  else satirlar.push(...(adIster ? adli(`: ${ek}`) : [ek]));
  return satirlar;
}

/** İşleri `anahtar`a göre toplar (yoksa sözün ve ekin kendisine); grup, ilk işinin yerinde durur. */
function grupla(ogeler: Iterable<{ ad: string; soz: string; ek?: string; anahtar?: string }>): Grup[] {
  const gruplar = new Map<string, Grup>();
  for (const { ad, soz, ek = "", anahtar = `${soz}|${ek}` } of ogeler) {
    const g = gruplar.get(anahtar);
    if (g === undefined) gruplar.set(anahtar, { adlar: [ad], soz, ek });
    else g.adlar.push(ad);
  }
  return [...gruplar.values()];
}

// --- durum: yapılamadı, yarım, geçersiz, atfın hükmü ---------------------------------------------------

/** Girdiden ya da kaynaktan gelen sözü tek satıra indirir. `atilan` karakterler boşluk olur; denetim, yön ve yalnız vekil karakterleri (`\p{C}`) her zaman atılır: JSON'da uzar ya da satırı bozarlar. */
const temizle = (s: string, atilan: RegExp): string => tekSatir(s.replace(/[\p{C}"\\]/gu, " ").replace(atilan, " "));

/** Koşmayan iş yokluk bildiremez; yalnız «yok sayıldı» geçer. */
const YOKLUK_RE = /bulun(?:ama|m)|yok(?! say)|(?<![0-9])0 kay[ıi]t/iu;

/** Geçersiz işin nedeni. Dökümün kendi sözünü taklit etmesin diye ayraç, tırnak ve biçim işaretleri atılır; asıl güvence açıklamanın kapalı listeden gelmesidir. */
function aciklamaSozu(aciklama: string | null, azami: number): string {
  // Alt çizgi yalnız sözcük içinde kalır: alan adı (`tarih_bas`) okunsun, biçim işareti atılsın.
  const s = temizle(aciklama ?? "", /[()[\]«»*<>`]|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu);
  if (s === "" || YOKLUK_RE.test(s)) return NEDEN_SOZU.girdi_hatasi.soz;
  return s.length <= azami ? s : kirp(s, azami - 1);
}

function nedenSozu(neden: Neden | null | undefined, dar: boolean): string {
  if (neden === null || neden === undefined) return "nedeni belirsiz";
  const { soz, dar: kisa = soz } = NEDEN_SOZU[neden];
  return dar ? kisa : soz;
}

function isinNedeni({ neden, nedenHali }: IsOzeti, dar: boolean): string {
  const hal = nedenHali == null ? null : HAL_SOZU[nedenHali];
  return hal?.neden === neden ? hal![dar ? "dar" : "soz"] : nedenSozu(neden, dar);
}

function durumGruplari(isler: readonly IsOzeti[], ozel: OzelDurum | undefined, dar: boolean): Grup[] {
  // Aynı araç, koşu ve nedendeki işler tek gruptadır; koşu ve neden sözün içindedir.
  const topla = (kosu: Kosu, soz: (i: IsOzeti) => string, ek: (i: IsOzeti) => string) =>
    grupla(isler.filter((i) => i.kosu === kosu).map((i) => ({ ad: i.ad, soz: soz(i), ek: ek(i), anahtar: `${i.arac}|${soz(i)}` })));
  return [
    ...topla("yapilamadi", (i) => `YAPILAMADI (${ozel === undefined ? isinNedeni(i, dar) : OZEL_SOZ[ozel].neden})`, (i) => YOK_DENEMEZ[isTuru(i.arac)]),
    ...topla("yarim", (i) => `YARIM (${isinNedeni(i, dar)})`, (i) => (i.neden === "kayit_gelmedi" ? "" : "Bakılamayan bölüm için «yok» denemez.")),
    ...topla("gecersiz", (i) => `GEÇERSİZ (${aciklamaSozu(i.aciklama, dar ? DAR_ACIKLAMA : ACIKLAMA_AZAMI)})`, () => "Koşmadı."),
    ...grupla(isler.filter((i) => hukmu(i) === "tutmadi").map((i) => ({ ad: i.ad, ...tutmadiSozu(i, dar) }))),
    ...HUKUM_SOZLERI.flatMap(({ hukum, ...soz }) => grupla(isler.filter((i) => hukmu(i) === hukum).map((i) => ({ ad: i.ad, ...soz })))),
  ];
}

/** Atfın hükmü yalnız tam koşan işte konuşur: metni yarım okunan kanunun maddesi var olabilir. Hükmü yazılmamış atıf belirsizdir; aslına gönderilen (`ayni`) atfın hükmü aslındadır. */
const hukmu = (i: IsOzeti): Hukum | null => (i.kosu !== "tam" ? null : (i.hukum ?? (isTuru(i.arac) === "atif" && i.ayni === null ? "belirsiz" : null)));

/** Tutmayan atfın aday araması bitmedi: aranamayan aday «aday yok» okunmasın. */
const adayEksikMi = (i: IsOzeti): boolean => hukmu(i) === "tutmadi" && (i.adayArama === "yapilamadi" || i.adayArama === "yarim");

/** Karar numarası yakın bir esasın olabilir, buna bakılamadı: aday yazım yanlışını gizlemesin. */
const esasEksikMi = (i: IsOzeti): boolean => hukmu(i) === "tutmadi" && i.esasDenetlenemedi;

function tutmadiSozu(i: IsOzeti, dar: boolean): { soz: string; ek: string } {
  const { soz, ek } = adaySozu(i, dar);
  // Dar biçimde bu söz harfledir: yazılmayan ek grubu bölmesin.
  return { soz, ek: [ek, esasEksikMi(i) && !dar ? ESAS_EKI : ""].filter((s) => s !== "").join(" ") };
}

function adaySozu(i: IsOzeti, dar: boolean): { soz: string; ek: string } {
  if (!adayEksikMi(i)) return { soz: !i.adayVar ? "tutmadı; aday eklenmedi" : dar ? "tutmadı; aday var" : "tutmadı; aday var, sözünüzü desteklediği doğrulanmadı", ek: "" };
  const neden = dar ? nedenSozu(i.adayNeden, dar).split(";")[0]! : nedenSozu(i.adayNeden, dar);
  if (i.adayVar) return { soz: `tutmadı; aday var, arama yarım (${neden})`, ek: "Adayın sözünüzü desteklediği doğrulanmadı." };
  return { soz: `tutmadı; ${i.adayArama === "yarim" ? "aday araması yarım" : "aday aranamadı"} (${neden})`, ek: "Aday için «yok» denemez." };
}

// --- durum dışı bilgiler: sayı, uyarı, arşiv, ortak kayıt, kısalma ---------------------------------------

/**
 * Kurum belgelerinde aranan konunun nereye bakıldığı; öbür işlerde `null`. Bu işlerde «sonucu boş» ve «kaynakta N» yazılmaz: bakılan üç bülten kurumun bütün bültenleri değildir, konu aranmadıysa listenin sayısı da konunun
 * değildir.
 */
function kapsamSozu({ kapsam, bos }: IsOzeti): string | null {
  if (kapsam == null) return null;
  if (kapsam.tur === "aranmadi") return bos ? "konu aranmadı" : "konu aranmadı, yalnız bülten listesi verildi";
  if (kapsam.tur === "kisa_liste") return "konu hiçbir başlıkta bulunmadı, listenin tamamı verildi";
  if (kapsam.tur === "bulten_gelmedi") return "tarih süzgecine uyan bülten gelmedi, konu aranmadı";
  const { okunan } = kapsam;
  if (okunan.length === 0) return "hiçbir bültenin metni okunamadı, konu aranmadı";
  return `yalnız ${okunan.join(", ")} sayılı ${okunan.length === 1 ? "bültende" : "bültenlerde"} arandı${bos ? ", eşleşme çıkmadı" : ""}`;
}

/** Gösterilen sayı, paydasıyla. Sayı kaynaktakiyle aynıysa ya da iş kayıt vermeyen türdense `null`. */
function sayiSozu({ ayni, gosterilen, toplam, toplamAltSinir, kapsam }: IsOzeti): string | null {
  if (ayni !== null) return null; // sonuç aslının satırındadır
  if (kapsam != null) return kapsam.tur === "bultenler" && toplam !== null && gosterilen < toplam ? `eşleşen ${toplam} bültenden ${gosterilen} tanesi gösterildi` : null;
  const payda = `kaynakta ${toplamAltSinir ? "en az " : ""}${toplam}`;
  if (gosterilen === 0) return toplam === null || toplam === 0 ? null : `kayıt gösterilmedi, ${payda}`;
  if (toplam === null) return `${gosterilen} kayıt gösterildi, kaynaktaki sayı bilinmiyor`;
  return toplam === gosterilen && !toplamAltSinir ? null : `${gosterilen} kayıt gösterildi, ${payda}`;
}

/** İş tam koştu ve kayıt vermedi. Nereye bakıldığını ayrıca söylemek gerekir. */
const kayitGelmedi = (i: IsOzeti): boolean => i.bos && i.kosu === "tam" && i.ayni === null && sayiSozu(i) === null;

/** Arşiv kolunun atlandığını, düştüğünü ya da kesildiğini söyleyen uyarıların ortak başı (`arsiv/ara.ts` `ARSIV_KOLU_UYARI_ONEKLERI`). */
const ARSIV_KOLU = "arsiv_kolu_";
/** Bulduğunun bir bölümünü gösteren arşive tam bakılmıştır: onu uyarının adı söyler. */
const arsivEksikMi = (i: IsOzeti): boolean => i.arsivAtlandi || i.uyari.some((u) => u.startsWith(ARSIV_KOLU) && u !== BOYUT_KESILDI_UYARISI);

/** Canlıya da soruldu, kayıt vermedi; gösterilen kararlar arşivdendir. */
const arsivdenGeldi = (i: IsOzeti): boolean => i.yalnizArsiv === "karar" && i.neden === "kayit_gelmedi";
const yalnizArsivde = (i: IsOzeti): boolean => i.yalnizArsiv === "karar" && !arsivdenGeldi(i);
/** `gun`: Yargıtay arşivinin son günü (`2 Kasım 2021`); okunamadıysa `null` ve gün yazılmaz. */
const gunSozu = (ayirac: string, gun: string | null): string => (gun === null ? "" : `${ayirac}Yargıtay ${gun} gününe kadar`);

/** «Sonucu boş» yalnız eksiksiz bakılan işte denir: yarım kalan, arşive tam bakılamayan, yalnız arşive ya da birkaç bültene bakılan işte ajan bunu «yok» okurdu. */
const bosMu = (i: IsOzeti): boolean => kayitGelmedi(i) && i.yalnizArsiv === null && i.kapsam == null && !arsivEksikMi(i);

/** En çok `azami` uyarı adı; artanı `+2` diye. Adlar satıra sığmazsa daha azı yazılır. */
function uyariSozu(ham: readonly string[], azami: number): string {
  // Arşive bakılamadığını söyleyen ad öne geçer: `+2`nin içinde kalmasın.
  const uyari = ham.map((u) => temizle(u, /[()[\]«»*<>`]/g)).sort((a, b) => Number(b.startsWith(ARSIV_KOLU)) - Number(a.startsWith(ARSIV_KOLU)));
  const yaz = (n: number): string => `uyarı: ${[...uyari.slice(0, n), ...(n < uyari.length ? [`+${uyari.length - n}`] : [])].join(", ")}`;
  let n = Math.min(azami, uyari.length);
  while (n > 0 && yaz(n).length + ": .".length > SOZ_AZAMI) n--;
  return yaz(n);
}

/** Uyarısı dökümde yazılır mı? Tutmayan, kararsız ya da yarım atıfta yazılmaz: durum satırı onu zaten söyler ve nota gönderir, adlar işin kendi satırındadır. */
const uyarisiYazilir = (i: IsOzeti): boolean => i.uyari.length > 0 && (isTuru(i.arac) !== "atif" || hukmu(i) === "tuttu");

function sayiVeUyariGruplari(isler: readonly IsOzeti[], uyariAdi: number): Grup[] {
  return grupla(
    isler.flatMap((i) => {
      const { ad } = i;
      const sayi = sayiSozu(i);
      const uyari = uyarisiYazilir(i) ? uyariSozu(i.uyari, uyariAdi) : null;
      // Sayı taşıyan satır başka işle birleşmez: «k1, k3: 5 kayıt» ikisinin toplamı gibi okunurdu.
      const ilk = sayi !== null ? { ad, soz: sayi, anahtar: `sayi|${ad}` } : bosMu(i) ? { ad, soz: "koştu, sonucu boş", ek: YOK_DENEMEZ[isTuru(i.arac)] } : null;
      if (ilk === null) return uyari === null ? [] : [{ ad, soz: uyari }];
      if (uyari === null) return [ilk];
      const birlikte = `${ilk.soz}. ${uyari.replace(/^u/, "U")}`;
      return `${ad}: ${birlikte}.`.length <= SATIR_AZAMI ? [{ ...ilk, soz: birlikte, anahtar: `sayi|${ad}` }] : [ilk, { ad, soz: uyari }];
    }),
  );
}

/** Ortak kaydı olan işlerin kümeleri. Zincirle bağlananlar aynı kümededir; aslını söyleyen (`ayni`) iş katılmaz. */
function ortakKayitlar(isler: readonly IsOzeti[]): string[][] {
  const kume = new Map<string, Set<string>>();
  const ilkSahip = new Map<string, string>();
  for (const { ad, kayitKimlikleri } of isler.filter((i) => i.ayni === null)) {
    kume.set(ad, new Set([ad]));
    for (const kimlik of kayitKimlikleri) {
      const sahip = ilkSahip.get(kimlik);
      if (sahip === undefined) {
        ilkSahip.set(kimlik, ad);
        continue;
      }
      const birlesik = new Set([...kume.get(sahip)!, ...kume.get(ad)!]);
      for (const uye of birlesik) kume.set(uye, birlesik);
    }
  }
  const sira = isler.map((i) => i.ad);
  return [...new Set(kume.values())].filter((k) => k.size > 1).map((k) => sira.filter((ad) => k.has(ad)));
}

/** Durum dışı bilgilerin harfli biçimi. Bir işte hiçbiri yoksa, iş tam koşmuş ve (atıfsa) hükmü tutmuşsa iş sorunsuzdur. */
const HARFLER: readonly { harf: string; anlam: string; gunlu?: true; var: (i: IsOzeti, ortak: ReadonlySet<string>) => boolean }[] = [
  { harf: "d", anlam: "esas numaranızı da denetleyin", var: esasEksikMi },
  { harf: "s", anlam: "sayı toplam değil", var: (i) => sayiSozu(i) !== null },
  { harf: "u", anlam: "uyarısı satırında", var: uyarisiYazilir },
  { harf: "b", anlam: "kayıt gelmedi", var: kayitGelmedi },
  { harf: "n", anlam: "konu bütün bültenlerde aranmadı, «yok» denemez", var: (i) => i.kapsam != null && i.kapsam.tur !== "kisa_liste" },
  { harf: "l", anlam: "konu başlıklarda yok, liste verildi, «yok» denemez", var: (i) => i.kapsam?.tur === "kisa_liste" },
  { harf: "v", anlam: `${METINSIZ_SOZU.verilmiyor}, adresi satırında`, var: (i) => i.metinsiz === "verilmiyor" },
  { harf: "t", anlam: `${METINSIZ_SOZU.okunamadi}, adresi satırında`, var: (i) => i.metinsiz === "okunamadi" },
  { harf: "m", anlam: "yalnız arşivde arandı", var: (i) => i.yalnizArsiv === "mevzuat" },
  { harf: "y", anlam: "yalnız arşivde arandı", gunlu: true, var: yalnizArsivde },
  { harf: "r", anlam: "arşivden", gunlu: true, var: arsivdenGeldi },
  { harf: "a", anlam: "arşive tam bakılamadı", var: arsivEksikMi },
  { harf: "e", anlam: "başka işin aynısı, toplamayın", var: (i) => i.ayni !== null },
  { harf: "o", anlam: "kaydı başka işte de var, toplamayın", var: (i, ortak) => ortak.has(i.ad) },
  { harf: "k", anlam: "kısaltıldı", var: (i) => i.kirpildi },
];

function bilgiSatirlari(isler: readonly IsOzeti[], ortak: readonly string[][], uyariAdi: number, sonGun: string | null): string[] {
  const secilen = (kosul: (i: IsOzeti) => boolean, soz: (i: IsOzeti) => string, ek: (i: IsOzeti) => string = () => "") => grupla(isler.filter(kosul).map((i) => ({ ad: i.ad, soz: soz(i), ek: ek(i) })));
  // Arşivde bulunmamak, son tarihten öncesi için de yokluk kanıtı değildir.
  const yokDenemez = (i: IsOzeti): string => YOK_DENEMEZ[isTuru(i.arac)];
  const arsivde = (i: IsOzeti): string => `yalnız arşivde arandı${kayitGelmedi(i) ? ", kayıt gelmedi" : ""}`;
  return [
    ...sayiVeUyariGruplari(isler, uyariAdi),
    ...secilen((i) => i.metinsiz != null, (i) => `${METINSIZ_SOZU[i.metinsiz!]}, resmî bağlantısı satırında`),
    ...secilen((i) => kapsamSozu(i) !== null, (i) => kapsamSozu(i)!, yokDenemez),
    ...secilen((i) => i.yalnizArsiv === "mevzuat", (i) => `${arsivde(i)}${kayitGelmedi(i) ? ";" : ","} canlı kaynağa sorulmadı`, yokDenemez),
    ...secilen(arsivdenGeldi, () => `kayıtlar arşivden${gunSozu("; arşivde ", sonGun)}`, yokDenemez),
    ...secilen(yalnizArsivde, (i) => `${arsivde(i)}${gunSozu("; arşivde ", sonGun)}`, yokDenemez),
    ...secilen(arsivEksikMi, (i) => `${kayitGelmedi(i) ? "kayıt gelmedi; " : ""}${i.arsivAtlandi ? "arşive bakılamadı (okuma payı bitti)" : "arşive tam bakılamadı"}`, yokDenemez),
    ...secilen((i) => i.ayni !== null, (i) => `${i.ayni} ile aynı iş; sayıları toplamayın`),
    ...ortak.map((adlar) => ({ adlar, soz: "aynı kayıt birden çok işte; sayıları toplamayın", ek: "" })),
    ...secilen((i) => i.kirpildi, () => "yanıtta kısaltıldı"),
  ].flatMap(grupSatirlari);
}

// --- döküm ---------------------------------------------------------------------------------------------

function satirlariYaz(isler: readonly IsOzeti[], ozel: OzelDurum | undefined, sonGun: string | null, { uyariAdi, dar }: Bicim): string[] {
  const satirli = isler.filter((i) => i.kosu === "tam" || i.kosu === "yarim");
  const ortak = ortakKayitlar(satirli);
  const ortakAdlar = new Set(ortak.flat());
  const harfleri = new Map(satirli.map((i) => [i.ad, HARFLER.filter((h) => h.var(i, ortakAdlar))]));
  const harfliAd = (ad: string): string => {
    const harfler = harfleri.get(ad) ?? [];
    return harfler.length === 0 ? ad : `${ad}[${harfler.map((h) => h.harf).join("")}]`;
  };
  const sorunsuz = satirli.filter((i) => i.kosu === "tam" && (hukmu(i) ?? "tuttu") === "tuttu" && harfleri.get(i.ad)!.length === 0);
  const eksik = isler.some((i) => i.kosu !== "tam" || adayEksikMi(i) || hukmu(i) === "belirsiz" || hukmu(i) === "kapsam_eksik");
  const durum = durumGruplari(isler, ozel, dar);
  // Dar biçimde harfler durum satırındaki ada eklenir; durum satırı olmayan işaretli işler ayrı satırdadır.
  const durumlu = new Set(durum.flatMap((g) => g.adlar));
  return [
    ...(ozel === undefined ? [] : [OZEL_SOZ[ozel].cumle]),
    ...(dar
      ? [
          ...durum.flatMap((g) => grupSatirlari({ ...g, adlar: g.adlar.map(harfliAd), ek: "" })),
          ...diz(satirli.filter((i) => harfleri.get(i.ad)!.length > 0 && !durumlu.has(i.ad)).map((i) => harfliAd(i.ad)), "İşler: ", "."),
          ...DAR_EKLER,
          ...diz(HARFLER.filter((h) => satirli.some((i) => harfleri.get(i.ad)!.includes(h))).map((h) => `[${h.harf}] ${h.anlam}${h.gunlu ? gunSozu(", ", sonGun) : ""}`), "Ad ekleri: ", ".", "; "),
        ]
      : [...durum.flatMap(grupSatirlari), ...bilgiSatirlari(satirli, ortak, uyariAdi, sonGun)]),
    ...diz(adParcalari(sorunsuz.map((i) => i.ad), SATIR_AZAMI - "Sorunsuz: .".length), "Sorunsuz: ", "."),
    ...(eksik || isler.some((i) => i.kirpildi) ? [KAPANIS] : []),
  ];
}

/**
 * İşlerin dökümü. `ozel`: çağrı hiç koşmadıysa nedeni (oturumda başka toplu iş var ya da aylık arşiv okuma payı doldu); işlerin kendi neden sözünün yerine geçer. `sonGun`: `gunSozu`.
 * Boy ölçüsü `JSON.stringify` uzunluğudur. Girdi şemasının verdiği en çok 35 iş ve 16 karakterlik ad `DOKUM_AZAMI`ye her zaman sığar; sığmayan çağrı yanlıştır ve hata fırlatır.
 */
export function dokumYaz(isler: readonly IsOzeti[], ozel?: OzelDurum, sonGun: string | null = null): Dokum {
  const say = (kosu: Kosu): number => isler.filter((i) => i.kosu === kosu).length;
  const sayilar = { istenen: isler.length, tam: say("tam"), yarim: say("yarim"), yapilamayan: say("yapilamadi"), gecersiz: say("gecersiz") };
  for (const bicim of BICIMLER) {
    const dokum = { ...sayilar, satirlar: satirlariYaz(isler, ozel, sonGun, bicim) };
    if (JSON.stringify(dokum).length <= DOKUM_AZAMI) return dokum;
  }
  throw new Error(`döküm ${DOKUM_AZAMI} karaktere sığmadı (${isler.length} iş)`);
}
