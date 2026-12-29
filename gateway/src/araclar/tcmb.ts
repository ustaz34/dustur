// `kurum_karari_ara, kurum: tcmb`. Sitenin araması yasak olduğundan sorgudan en çok üç bölüm seçilir (`../tcmb.ts`), sayfaları sırayla okunur (liste 12 saat önbellekten gelebilir) ve söz başlıklarda aranır; sonuç zayıfsa kalan bölümler de okunur (toplam en çok sekiz istek).
// Okunmayan bölüm ve belge metni vardır: boş sonuç hiçbir zaman «yok» değildir (`indeks_yok`), hangi bölümlere bakılıp bakılmadığı her yanıtta yazar.

import { normalMetin } from "../arsiv/normal";
import { onbellektekiYanit } from "../federasyon";
import { bolumAdresi } from "../kaynak/adaptorler/tcmb";
import { sinifAdi, type BelgeSinifi } from "../kurumlar";
import { trKucuk } from "../turkce";
import { BOLUM_KODLARI, bolumSec, mulgaMi, SONRAKI, type Bolum } from "../tcmb";
import { enYakinlar } from "./baslik-uyumu";
import { durakMi } from "./konu-terimleri";
import { anlamKat, anlamNotu, sayfaOkuyucu, type AnlamDurumu } from "./baslik-listesi";
import { basligaUyanlar, dusen, hatali, yokSayildi, type Arama, type Satir, type Sonuclanan } from "./kurum-liste";

/** `tur` süzgecinin bu kaynakta karşılığı olan sınıfları: belgenin türü `TCMB_<SINIF>`dır. */
const SINIFLAR: ReadonlySet<BelgeSinifi> = new Set<BelgeSinifi>(["yonetmelik", "teblig", "genelge", "rehber", "karar"]);
const SAYFA_BOYU = 20;
/** Bir arama en çok bu kadar bölüm sayfası ister: seçilenler (en çok üç) ve sonuç zayıfsa kalanlar. */
const OKUMA_AZAMI = 8;
const bolumGovdesi = (bolum: Bolum): Record<string, unknown> => (bolum === "odeme" ? {} : { bolum });
/** Tam eşleşme yokken verilen en çok belge; ayırt edici hiçbir söz geçmiyorsa en çok iki. */
const GEVSEK_AZAMI = 20;
const ZAYIF_AZAMI = 2;
/** Gevşek listeye sözü ayırt etmese de giren yürürlükteki ana düzenlemeler, en çok. */
const ANA_AZAMI = 4;
/** Başlıkların dörtte birinden fazlasında geçen söz ayırt etmez (küçük listede üç başlığa dek eder). */
const ayirtEder = (gecen: number, toplam: number): boolean => gecen <= Math.max(3, toplam / 4);
/** Sorgudaki yazım → başlıklardaki yazım. */
const ESLERI: readonly (readonly [RegExp, string])[] = [
  [/(?<!\p{L})e[- ]?para/giu, "elektronik para"],
  [/(?<!\p{L})kare[- ]kod/giu, "karekod"],
  [/açık bankacılı[kğ]\p{L}*/giu, "veri paylaşım"],
  [/(?<!\p{L})iban(?!\p{L})/giu, "uluslararası banka hesap numarası"],
  [/(?<!\p{L})zk(?!\p{L})/giu, "zorunlu karşılık"],
  [/(?<!\p{L})yırtık(?!\p{L})/giu, "yıpranmış"],
];

/** Eşleştirmede sistemin sürüm numarası sayılmaz: «EFT3» de «EFT»dir. */
const baslik = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.baslik.replace(/(?<!\p{L})(EFT|EMKT)[0-9](?![\p{L}\p{N}])/gu, "$1") : "");
const turu = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.tur : "");
export { mulgaMi };
/** Bölümü seçtiren genel sözler: başlıkta geçmiyorsa aramayı boşa düşürmez. */
const GENEL = /^(?:kambiyo|ödeme|bankacılık|emisyon|piyasa|istatistik|operasyon)/u;

/** Ana düzenleme: yürürlükteki kanun ya da yönetmeliğin kendisi (eki değil). */
const anaMi = (s: Satir): boolean => /^TCMB_(?:KANUN|YONETMELIK)$/u.test(turu(s)) && !mulgaMi(baslik(s)) && !/ Ekleri/iu.test(baslik(s));

/** Mülga düzenlemenin yerini alan: aynı türden, başlık sözlerinin en az yarısı ortak olan yürürlükteki düzenleme. */
function halefi(satirlar: readonly Satir[], eski: Satir): Satir | undefined {
  const sozleri = (s: Satir): Set<string> => new Set(normalMetin(baslik(s).replace(/\(\s*mülga\s*\)/iu, "")).split(" "));
  const a = sozleri(eski);
  let en: { s: Satir; oran: number } | undefined;
  for (const s of satirlar) {
    if (turu(s) !== turu(eski) || mulgaMi(baslik(s)) || / Ekleri/iu.test(baslik(s))) continue;
    const b = sozleri(s);
    const ortak = [...b].filter((x) => a.has(x)).length;
    const oran = ortak / (a.size + b.size - ortak);
    if (oran >= 0.5 && oran > (en?.oran ?? 0)) en = { s, oran };
  }
  return en?.s;
}
/** Listedeki mülga kanun, yönetmelik ve tebliğlerin yürürlükteki karşılıkları. */
const halefler = (satirlar: readonly Satir[], liste: readonly Satir[]): Satir[] =>
  liste.filter((s) => mulgaMi(baslik(s)) && /^TCMB_(?:KANUN|YONETMELIK|TEBLIG)$/u.test(turu(s)) && !/ Ekleri/iu.test(baslik(s))).flatMap((s) => halefi(satirlar, s) ?? []);

/** Gömülen metin başlığın kendisidir (`EFT3` sadeleştirilmeden). */
const gomulenBaslik = (s: Satir): string => (s.tip === "kurum_belgesi" ? s.baslik : "");
/** Sorgu açıkça yürürlükten kalkmış metni istiyor: «mülga», «yürürlükten kalkan», «eski yönetmelik», «eski tebliğ». */
const MULGA_ARAYAN = /mülga|yürürlükten\s+(?:kalk|kaldır)|(?<!\p{L})eski\s+(?:yönetmeli|tebliğ)/iu;
const ESKI = /(?<!\p{L})eski(?!\p{L})/iu;
/** Tek bir şirketin adında geçse de ad sayılmayan genel söz. */
const AD_DEGIL = /^(?:türk|türkiye)(?:['’]\p{L}+)?$/iu;
/** Şirket eki (`A.Ş.`, `AŞ'nin`) konu değildir. */
const SIRKET_EKI = /^a\.?ş\.?(?:['’]\p{L}+)?[,;:?!]*$/iu;
/** Mülga arayan sorguda bunlar konu değildir: başlıkta geçmez. */
const MULGA_SOZU = /^(?:eski|yürürlükten|kalk\p{L}*|kaldır\p{L}*)$/u;
/** Tek bir şirket hakkında karar: genel düzenlemenin arkasındadır. */
const sirketKarari = (s: Satir): boolean => turu(s) === "TCMB_KARAR" && /A\.\s?Ş(?!\p{L})|Anonim Şirketi|Ltd\./u.test(baslik(s));
const mulga = (s: Satir): boolean => mulgaMi(baslik(s));

/** İki harfli kısaltma (`TL`, `TR`) konudur: küçük harf de taşıyan sorguda büyük yazılmışsa ya da bir başlıkta ayrı sözcük olarak büyük harfle geçiyorsa. */
function kisaltmaMi(satirlar: readonly Satir[], soz: string, konu: string): boolean {
  const harfler = soz.replace(/[^\p{L}\p{N}]/gu, "");
  if (!/^\p{L}{2}$/u.test(harfler)) return false;
  const buyuk = harfler.toLocaleUpperCase("tr");
  const ayri = new RegExp(`(?<![\\p{L}\\p{N}])${buyuk}(?![\\p{L}\\p{N}])`, "u");
  // Bütünü büyük harfle yazılmış sorguda büyük yazım bir şey söylemez («NE»).
  return (harfler === buyuk && /\p{Ll}/u.test(konu)) || satirlar.some((s) => ayri.test(baslik(s)));
}

function sozleri(satirlar: readonly Satir[], konu: string, mulgaAranan: boolean): string[] {
  return ESLERI.reduce((m, [kalip, es]) => m.replace(kalip, es), konu)
    .split(/\s+/)
    .filter((s) => {
      const n = normalMetin(s);
      if (SIRKET_EKI.test(s) || (n.length <= 2 && !kisaltmaMi(satirlar, s, konu)) || /^(?:tcmb|merkez|bankası)$/u.test(n) || /^(?:mevzuat|düzenleme)/u.test(trKucuk(s)) || durakMi({ yazim: s, normal: n })) return false;
      if (mulgaAranan && MULGA_SOZU.test(trKucuk(s))) return false;
      return !GENEL.test(trKucuk(s)) || basligaUyanlar(satirlar, s, baslik).length > 0;
    });
}

/** Belgeyi değil isteği anlatan sözler: mülga başlıkta geçmemeleri niyeti değiştirmez. */
const ISTEK_SOZU = /^(?:met(?:in|n)\p{L}*|hangi\p{L}*|tarihli|h[aâ]li\p{L}*)$/u;
/** Yalnız «eski» yazan sorgu, kalan sözlerinin hepsini taşıyan mülga bir başlık varsa mülgayı arar: «eski paraların değiştirilmesi»nde eski olan paradır. Tür sözü dışında tek söz kaldıysa bu anlaşılmaz («eski paralar hakkında tebliğ»): yürürlükteki önde kalır. */
function mulgaArandiMi(satirlar: readonly Satir[], konu: string): boolean {
  if (MULGA_ARAYAN.test(konu)) return true;
  if (!ESKI.test(konu)) return false;
  const kalan = sozleri(satirlar, konu, true).filter((s) => !ISTEK_SOZU.test(trKucuk(s)));
  return kalan.filter((s) => !/^(?:yönetmeli|tebliğ)/u.test(trKucuk(s))).length >= 2 && basligaUyanlar(satirlar.filter(mulga), kalan.join(" "), baslik).length > 0;
}

/**
 * Başlık sıralaması `enYakinlar`dadır. TCMB'ye özgü üç kural: listedeki mülga metnin yürürlükteki karşılığı eksik kalmaz ve önündedir; iki sözü tutan yürürlükteki ana düzenleme gömülmez; tek tek
 * şirket kararları genel düzenlemenin arkasındadır, sorgunun en ayırt edici sözü (şirket adı) kararın başlığındaysa arkaya atılmaz. Mülga metni arayan sorguda mülga öndedir.
 * `zayif`: ayırt edici hiçbir söz başlıkta geçmedi.
 */
function uyanlar(satirlar: readonly Satir[], konu: string, kararIstendi: boolean, anlam?: (s: Satir) => number) {
  const mulgaAranan = mulgaArandiMi(satirlar, konu);
  const sozler = sozleri(satirlar, konu, mulgaAranan);
  const uyum = enYakinlar(satirlar, sozler, baslik, () => "", mulgaAranan ? undefined : mulga, anlam);
  let uyan = [...uyum.uyan];
  const sozunUyanlari = sozler.map((s) => [s, new Set(basligaUyanlar(satirlar, s, baslik))] as const).filter(([, b]) => b.size > 0);
  const bulunan = sozunUyanlari.map(([, b]) => b);
  const genel = new Set(sozunUyanlari.filter(([s]) => AD_DEGIL.test(s)).map(([, b]) => b));
  const sayi = (s: Satir): number => bulunan.filter((b) => b.has(s)).length;
  const ayirt = bulunan.filter((b) => ayirtEder(b.size, satirlar.length));
  // Sözlerin hepsini taşıyan bir başlık (mülga sayılmaz) varsa eşleşme tamdır: yakınlar eklense de.
  const tamVar = sozler.length === 0 || (uyum.yalnizMulga === undefined && bulunan.length === sozler.length && satirlar.some((s) => sayi(s) === sozler.length));
  const zayif = !tamVar && ayirt.length === 0;

  // Tam eşleşme yoksa iki sözü tutan ana düzenleme öndedir; ayırt edici söz de yoksa liste kısadır.
  let ana: Satir[] = [];
  if (!tamVar) {
    ana = satirlar.filter((s) => anaMi(s) && sayi(s) >= 2).sort((x, y) => sayi(y) - sayi(x)).slice(0, ZAYIF_AZAMI);
    uyan = [...new Set([...ana, ...uyan])].slice(0, zayif && bulunan.length > 0 ? ZAYIF_AZAMI : GEVSEK_AZAMI);
  }
  // Karşılıklar, tam eşleşme yoksa tek sözü tutan ana düzenlemeler de.
  const tutan = satirlar.filter((s) => sayi(s) > 0);
  const eklenecek = sozler.length === 0 ? [] : [...new Set([...halefler(satirlar, tamVar ? uyan : tutan), ...(tamVar ? [] : tutan.filter(anaMi))])];
  const ek = eklenecek.filter((s) => !uyan.includes(s)).slice(0, ANA_AZAMI);
  if (!tamVar && ek.length > 0) uyan = uyan.slice(0, GEVSEK_AZAMI - ek.length);
  uyan.push(...ek);

  // Şirket adı: en seyrek sözü taşıyan karar, o söz seyrekse ve başlıkların çoğu şirket kararıysa (genel söz ad değildir).
  const enAz = Math.min(...bulunan.map((b) => b.size));
  const adlar = enAz <= Math.max(3, satirlar.length / 20) ? bulunan.filter((b) => b.size === enAz && !genel.has(b) && [...b].filter(sirketKarari).length * 2 > b.size) : [];
  const adli = (s: Satir): boolean => sirketKarari(s) && adlar.some((b) => b.has(s));
  const arkada = (s: Satir): boolean => !kararIstendi && sirketKarari(s) && !adli(s);
  const tamlar = new Set(uyan.filter((s) => sayi(s) === sozler.length));
  const sira = (s: Satir): number => (mulgaAranan ? (tamlar.has(s) ? 0 : 2) + (mulga(s) ? 0 : 1) : mulga(s) ? 2 : arkada(s) ? 1 : adli(s) && (!tamVar || tamlar.has(s)) ? -1 : 0);
  uyan.sort((x, y) => sira(x) - sira(y)); // kararlı sıralama: eşitlerde eşleşme sırası korunur
  const tasiyan = zayif ? bulunan : ayirt;
  const gecen = sozler.filter((s) => basligaUyanlar(satirlar, s, baslik).length > 0 && (zayif || ayirtEder(basligaUyanlar(satirlar, s, baslik).length, satirlar.length)));
  const tasir = (s: Satir): boolean => tasiyan.some((b) => b.has(s));
  // «Eklendi» yalnız bu kuralların öne aldığı ya da garanti ettiği (iki sözü ya da tek sözü tutan, karşılık) yürürlükteki ana düzenlemedir; ayırt edici sözü taşıyanlar «geçen» sayısındadır.
  const eklenen = tamVar ? ek.filter(anaMi).length : uyan.filter((s) => anaMi(s) && !tasir(s) && (ana.includes(s) || eklenecek.includes(s))).length;
  return { ...uyum, tam: tamVar, uyan, zayif, sozler, gecen, eklenen, gecenBelge: uyan.filter(tasir).length };
}

export async function tcmbAra(a: Arama): Promise<Sonuclanan> {
  const { g } = a;
  // Sorgunun tamamı bir bölümün adıysa (`Türkiye Cumhuriyet Merkez Bankası Kanunu`) kurum adı çıkarılmadan okunur.
  const ham = (g.sorgu ?? "").trim();
  const adi = bolumSec(ham);
  const { bolumler, konu } = ham !== "" && adi.konu === "" ? adi : bolumSec(a.sorgu);
  if (g.tarih_baslangic !== undefined || g.tarih_bitis !== undefined) yokSayildi(a, "tarih süzgeci uygulanmadı: tcmb listesinde tarih yazmaz");

  const okuyucu = sayfaOkuyucu<Bolum>(a, {
    adi: { yalin: "bölümü", yonelme: "bölümüne" },
    govde: bolumGovdesi,
    adres: bolumAdresi,
    yazim: (bolum, belge) => `${bolum} (${belge} belge)`,
  });
  const { satirlar, okunan, bakilan } = okuyucu;
  for (const bolum of bolumler) await okuyucu.ekle(bolum);
  if (bakilan.size === 0) return dusen(okuyucu.dusen!);
  const turde = (x: Satir[]): Satir[] => (g.tur !== undefined && SINIFLAR.has(g.tur) ? x.filter((s) => turu(s) === `TCMB_${g.tur!.toUpperCase()}`) : x);
  // Sonuç zayıfsa (bulunan yok, yalnız mülga ya da ilk belge ayırt edici sözü ya da sözlerin yarısını taşımıyor) kalan bölümlere de bakılır. Bölümü kullanıcı yazdıysa (`konu` sorgunun kendisi değildir) genişlemez. Toplu işte pay ilk tura ayrılmıştır: yalnız önbellekteki liste okunur.
  const genisler = konu !== "" && (konu === a.sorgu.trim() || konu === ham);
  const zayifMi = (): boolean => {
    const u = uyanlar(turde([...satirlar.values()]), konu, g.tur === "karar");
    return u.sozler.length > 0 && (u.uyan.length === 0 || u.yalnizMulga !== undefined || u.belirsiz(u.uyan[0]!));
  };
  let topluKaldi = false;
  let istek = bolumler.length;
  for (const bolum of genisler ? SONRAKI.filter((k) => !bolumler.includes(k)) : []) {
    if (istek >= OKUMA_AZAMI || okuyucu.sureBitti || !zayifMi()) break;
    if (a.ctx.eldeki !== undefined && (await onbellektekiYanit(a.ctx, a.butce, a.onbellek, { kaynak: a.kurum, islem: "ara", parametreler: bolumGovdesi(bolum) })) === null) {
      topluKaldi = true;
      continue;
    }
    istek++;
    await okuyucu.ekle(bolum);
  }
  a.eksik = okuyucu.eksikler[0] ?? null;
  a.ihtiyat = true;
  // Seçilen bölümlerden biri okunmadıysa verilen, sonucun alt sınırıdır; `toplu_sorgu` da işi eksik sayar.
  const sureYetmedi = okuyucu.dusen !== null || okuyucu.sureBitti || bolumler.some((b) => !bakilan.has(b));
  if (sureYetmedi) a.uyarilar.push("sonuc_tavani_kesildi");
  if (topluKaldi) a.notlar.push('tcmb: tam eşleşme yok; toplu sorguda kalan bölümlere gidilmez, kurum_karari_ara(kurum: "tcmb") ile tek başına sorun');

  a.notlar.unshift(
    `tcmb: bakılan bölümler: ${okunan.join(", ")}; bakılmayan: ${BOLUM_KODLARI.filter((k) => !bakilan.has(k)).join(", ")}. Yalnız başlıklarda arandı; bu, yokluk kanıtı değildir. Bölüm seçimi: "<bölüm>: konu"`,
  );
  const hepsi = [...satirlar.values()];
  let aday = hepsi;
  if (g.tur !== undefined) {
    if (SINIFLAR.has(g.tur)) aday = hepsi.filter((s) => turu(s) === `TCMB_${g.tur!.toUpperCase()}`);
    else yokSayildi(a, `tur süzgeci uygulanmadı: tcmb ${sinifAdi(g.tur)} türünü ayırmaz`);
  }
  const esle = (anlam?: (s: Satir) => number) => uyanlar(aday, konu, g.tur === "karar", anlam);
  const sozKolu = esle();
  let eslesen = sozKolu;
  // Anlam kolu yalnız konu aranırken ve tam eşleşen azken çalışır.
  let anlamDurumu: AnlamDurumu = null;
  if (eslesen.sozler.length > 0 && eslesen.dar === true && aday.length > 0) {
    const k = await anlamKat(a, aday, gomulenBaslik, ham, esle);
    anlamDurumu = k.durum;
    eslesen = k.sonuc ?? eslesen;
  }
  const { uyan, tam, zayif, ek, yalnizMulga, gecen, eklenen, gecenBelge, sozler, yok } = eslesen;
  const eklendi = eklenen > 0 ? `bölümün yürürlükteki ana düzenlemeleri de eklendi: ${eklenen}` : "";
  // Uyarı söz koluna göredir: anlamca yakın başlık sözü taşımayabilir.
  const supheli = yalnizMulga !== undefined || (uyan.length > 0 && sozler.length > 0 && (sozKolu.uyan[0] === undefined || sozKolu.belirsiz(sozKolu.uyan[0])));
  if (supheli) a.uyarilar.push("eslesme_belirsiz");
  if (yok.length > 0) a.notlar.push(`tcmb: hiçbir başlıkta geçmeyen: ${yok.map((s) => `«${s}»`).join(", ")}; başka sözle de sorabilirsiniz`);
  if (yalnizMulga !== undefined) {
    a.notlar.push(`tcmb: sözlerin hepsi yalnız mülga belgede geçiyor${yalnizMulga}`);
  } else if (!tam && uyan.length > 0 && sozler.length > 0 && eslesen.sozIlk !== null) {
    const verilen = zayif
      ? `tcmb: tam eşleşme yok, ayırt edici söz başlıklarda geçmedi; yalnız en yakın ${uyan.length - eklenen} belge verildi. "<bölüm>: konu" ile arayın`
      : `tcmb: tam eşleşme yok; başlığında ${gecen.map((s) => `«${s}»`).join(", ")} geçen ${gecenBelge} belge verildi`;
    const kalan = zayif ? 0 : uyan.length - gecenBelge - eklenen;
    const daha = kalan > 0 ? `sık geçen sözlerle eşleşen${anlamDurumu === "katildi" ? " ya da anlamca yakın" : ""} ${kalan} belge daha verildi` : "";
    a.notlar.push([verilen, eklendi, daha].filter((x) => x !== "").join("; "));
  } else {
    if (ek !== undefined) a.notlar.push(`tcmb: ${ek.tam} belge sözlerin hepsini taşıyor; en yakın ${ek.yakin} belge de verildi`);
    if (eklendi !== "") a.notlar.push(`tcmb: ${eklendi}`);
  }

  anlamNotu(a, anlamDurumu, supheli || uyan.length === 0, eslesen.sozIlk === null ? uyan.length : undefined);

  if (uyan.length === 0) {
    const turDisi = aday === hepsi ? 0 : uyanlar(hepsi, konu, false).uyan.length;
    if (turDisi > 0) a.notlar.push(`tcmb: ${turDisi} belge var ama ${sinifAdi(g.tur!)} türünde değil; tur süzgecini kaldırın`);
    else {
      a.uyarilar.push("sorgu_dar_olabilir");
      a.notlar.push("tcmb: okunan başlıklarda bulunmadı; başka sözle ya da bölüm adıyla sorun");
    }
    return { parca: hatali(a, "indeks_yok"), sureYetmedi };
  }
  const { sayfa = 1, sayfa_boyutu = SAYFA_BOYU } = g;
  const ogeler = uyan.slice((sayfa - 1) * sayfa_boyutu, sayfa * sayfa_boyutu);
  if (uyan.length > sayfa * sayfa_boyutu) a.notlar.push(`tcmb: toplam ${uyan.length} belge; sonrası için sayfa: ${sayfa + 1}`);
  const mulgalar = ogeler.flatMap((s) => (mulgaMi(baslik(s)) ? [s.kimlik] : []));
  if (mulgalar.length > 0) a.notlar.push(`tcmb: «(Mülga)» yazan belge yürürlükten kalkmıştır: ${mulgalar.join(", ")}`);
  return { parca: { kaynak: a.kurum, tamam: true, ogeler, toplam: uyan.length, uyarilar: [] }, sayfalama: { sayfa, boyut: sayfa_boyutu }, sureYetmedi };
}
