// `toplu_sorgu` yürütücüsü (tasarım §4–§7): atıflar → tutmayanların adayları → aramalar → belgeler. Aşama bitmeden sonraki başlamaz; pay azsa önceki aşama yararlanır.
//
// Bir işin hatası yalnız o işi düşürür. Yapılamayan iş hiçbir yerde boş sonuç gibi görünmez: satırı yoktur, dökümde nedeni yazar, `kalanlar`dadır.
// Girdinin sözü günlüğe yazılmaz; çağrının tek günlük satırı sayılardır.

import { ABONELIK_NOTU, abonelikNotu } from "../abonelik-notu";
import type { AracBaglami } from "../araclar/baglam";
import type { TopluSorguGirdisi } from "../araclar/toplu-sorgu";
import { ARSIV_KAYNAGI, type BelgeGorunumu, type Zarf } from "../zarf";
import type { ArsivEngeli } from "../arsiv/kunye-kolu";
import { arsivAl, GirdiHatasi, saatAl } from "../federasyon";
import { arsivinSonGunu } from "../karsi-tez/aday";
import { tarihYaz } from "../karsi-tez/metinler";
import { ayristir } from "../tr-uri";
import { kunyeDogrulaDetay, type AcikAtifBilgisi, type KunyeDogrulaDetayi } from "../kunye-dogrula";
import { adaylariAra, type AdayIstegi } from "./aday";
import { aramaCoz, atifCoz, belgeCoz, type AramaAraci, type CozulmusIs } from "./coz";
import { atifHukmu, type Kosu, type Neden } from "./is";
import { GOSTERILEN_AZAMI } from "./kisalt";
import { aramaKos, bagliDegilMi, belgeBellegi, engelNedeni, enUzunBekleten, isiKos, kayitMi, metinKos, sinirla, sureBittiMi, type AramaKosusu, type MetinKosusu } from "./kosu";
import { aylikEsikAsildi, payKur, type CagriPayi } from "./pay";
import { ayniIs, belgeYeri, bosSatir, kosmadiZarfi, kosmayan, yanitiKur, type BitenIs, type Kosulanlar } from "./yanit";

const ARSIV_ESZAMANLI = 3;
/** Belgenin künyesi ve metni dışındaki yeri (iş satırı, notları, uyarıları). */
const BELGE_ZARFI = 2_000;
/** Künyesi ve metni için ayrılacak en az yer (künye ve bir kısa madde): az yerde çok sayıda kırıntı değil, okunur birkaç metin gelir; sığmayan belge `kalanlar`a gider. */
const BELGE_ASGARI = 1_500;
/** Kesilen metinler artan yere göre en çok bu kadar kez uzar: ilk uzatmada tamamlanan orta boy metinlerin bıraktığı yer ikincisinde kalanlara gider. */
const UZATMA_TURU = 2;
/** Bundan az yer için metin yeniden okunmaz. */
const UZATMA_ASGARI = 500;

type Cagri = { ctx: AracBaglami; pay: CagriPayi; k: Kosulanlar };
type Oge<K extends "atiflar" | "aramalar" | "belgeler"> = NonNullable<TopluSorguGirdisi[K]>[number];

/** Alan sırası farklı yazılmış aynı girdi de aynıdır. */
const anahtar = (arac: string, girdi: Record<string, unknown>): string => JSON.stringify([arac, Object.entries(girdi).sort(([a], [b]) => (a < b ? -1 : 1))]);

// --- atıflar -----------------------------------------------------------------------------------------------------------------

type CozulenAtif = { oge: Oge<"atiflar">; coz: Extract<ReturnType<typeof atifCoz>, { tamam: true }> };

const YARIM_NEDENI: Readonly<Record<ArsivEngeli, Neden>> = { cagri_payi: "okuma_payi", kota: "okuma_payi", sure: "sure", hata: "kaynak_engeli" };

type AtifKosusu = { kosu: Kosu; neden: Neden | null };

/**
 * Atıf doğrulandı mı? Neden atfın kendi istekleridir, yanındakinin engeli ona yazılmaz. Kaynak yanıt verdiği hâlde hükmü `bilinmiyor` kalan atıf koşmuştur: hükmü belirsizdir, yeniden sormak aynı yanıtı verir.
 * Hükmü verilmiş ama arşive bakılamamış atıf yarımdır: adayı aranamaz, «tutmadı» denmez. Çağrının payı bittiği için canlıya sorulamayan atıf da yarımdır (hükmü arşivdendir): sonraki çağrının payı yenidir.
 */
function atifKosusu({ zarf, yarimKalan, engeller }: KunyeDogrulaDetayi, i: number, sureBitti: boolean): AtifKosusu {
  const s = zarf.sonuclar[i]!;
  if (s.tip !== "dogrulama") return { kosu: "yapilamadi", neden: "ic_hata" };
  if (s.hata_kodu === "butce_asildi") return { kosu: "yapilamadi", neden: "sure" };
  const alinamadi = s.var === "bilinmiyor" && s.hata_kodu === "kaynak_erisilemedi";
  const alinamayan = [...(engeller.get(i) ?? [])].map((e) => engelNedeni(e, sureBitti)).filter((n) => (alinamadi ? n !== "kayit_gelmedi" : n === "istek_payi"));
  const yarim = yarimKalan.get(i);
  const neden = enUzunBekleten(...alinamayan) ?? (yarim === undefined ? null : YARIM_NEDENI[yarim]);
  return { kosu: neden === null ? "tam" : s.var === "bilinmiyor" ? "yapilamadi" : "yarim", neden };
}

/** Doğrulamanın ortak notu: yanıt alınamayan atıfların listesi ve ne zaman yeniden sorulacağı. */
const YANITSIZLAR = /^yanıt alınamayan atıflar: (atif_\d+(?:, atif_\d+)*)/u;
const YENIDEN_SORUN = /; ([^;]*)yalnız bunları (?:hemen )?yeniden sorun$/u;

/**
 * Doğrulamanın notları: atfa ait olan o atfın satırına, öbürleri çağrıya. Hükmü açıklayan not başa gelir (yer yetmeyince yalnız o kalır). `atif_3` sözleri işlerin adına tek geçişte çevrilir: iş adı da
 * `atif_5` olabilir. Bakılan kanunların ortak listesi yazılmaz, her atfın satırında kendi kanunu vardır. Bitmeyen atıf, yanıt alınamayanların ortak listesinden düşer: nedenini ve ne zaman yeniden
 * gönderileceğini döküm söyler, listenin tek süresi ise bütün atıflarındır. Listede kalan atıf bitmiştir, `kalanlar`da yoktur: not yeniden sormayı istemez.
 */
function notlariDagit({ zarf, hukumNotu, bakilanKanunlar }: KunyeDogrulaDetayi, adlar: readonly string[], kosular: readonly AtifKosusu[]): { satir: string[][]; genel: string[] } {
  const cevir = (s: string): string => s.replace(/\batif_(\d+)\b/gu, (soz, no) => adlar[Number(no) - 1] ?? soz);
  const satir = adlar.map((_, i) => {
    const [hukum, kanun] = [hukumNotu[i], bakilanKanunlar.get(i)];
    return [...(hukum == null ? [] : [cevir(hukum.soz)]), ...(kanun === undefined ? [] : [`bakılan kanun: ${kanun.no} ${kanun.ad}`])];
  });
  const genel: string[] = [];
  for (const [yer, not] of zarf.sorgu_yorumu.notlar.entries()) {
    const [, nolar, soz] = /^(atif_\d+(?:, atif_\d+)*): ([\s\S]+)$/u.exec(not) ?? [];
    if (nolar === undefined) {
      const yanitsizlar = YANITSIZLAR.exec(not)?.[1];
      if (yanitsizlar === undefined) {
        if (!not.startsWith("Bakılan kanunlar: ")) genel.push(cevir(not));
        continue;
      }
      const bitenler = yanitsizlar.split(", ").filter((ad) => kosular[Number(ad.slice(5)) - 1]?.kosu === "tam");
      if (bitenler.length > 0) genel.push(cevir(not.replace(yanitsizlar, bitenler.join(", ")).replace(YENIDEN_SORUN, "; hükümleri satırlarında, isterseniz $1yeniden sorabilirsiniz")));
      continue;
    }
    for (const [no] of nolar.matchAll(/\d+/gu)) if (hukumNotu[Number(no) - 1]?.yer !== yer) satir[Number(no) - 1]?.push(cevir(soz!));
  }
  return { satir, genel };
}

async function atiflariKos({ ctx, pay, k }: Cagri, ogeler: readonly Oge<"atiflar">[]): Promise<void> {
  const gonderilen: CozulenAtif[] = [];
  const asillar = new Map<string, string>();
  const bitenler = new Map<string, BitenIs | { ayni: string }>();
  for (const oge of ogeler) {
    const coz = atifCoz(oge.atif);
    if (!coz.tamam) {
      bitenler.set(oge.ad, kosmayan(oge.ad, "kunye_dogrula", "girdi_hatasi", coz.aciklama));
      continue;
    }
    const kimligi = JSON.stringify([coz.atif, coz.soz, oge.konu?.trim() ?? ""]);
    const asil = asillar.get(kimligi);
    if (asil !== undefined) bitenler.set(oge.ad, { ayni: asil });
    else {
      asillar.set(kimligi, oge.ad);
      gonderilen.push({ oge, coz });
    }
  }
  if (gonderilen.length > 0) for (const is of await dogrula({ ctx, pay, k }, gonderilen)) bitenler.set(is.ad, is);
  for (const { ad } of ogeler) {
    const biten = bitenler.get(ad)!;
    k.isler.push("kosu" in biten ? biten : ayniIs(ad, bitenler.get(biten.ayni) as BitenIs));
  }
}

/** Atıfları tek çağrıda doğrular (aynı kanunun metni ve aynı esasın araması paylaşılır), tutmayanlara aday arar. */
async function dogrula({ ctx, pay, k }: Cagri, gonderilen: readonly CozulenAtif[]): Promise<BitenIs[]> {
  const ic: AcikAtifBilgisi = {
    gecersizFikra: new Set(gonderilen.flatMap(({ coz }, i) => (coz.bilgi.gecersizFikra ? [i] : []))),
    tanimdanGelen: new Map(gonderilen.flatMap(({ coz }, i) => (coz.bilgi.tanimdanGelen === null ? [] : [[i, coz.bilgi.tanimdanGelen] as const]))),
    zincirdenGelen: new Set(gonderilen.flatMap(({ coz }, i) => (coz.bilgi.zincirdenGelen ? [i] : []))),
    sozler: new Map(gonderilen.map(({ coz }, i) => [i, coz.soz])),
    hukumsuz: true, // hükmün metni toplu yanıta girmez: yeri sınırlıdır, tekli araçta döner
  };
  // Aşama tek başına koşar: bir istek ayrılır, gerisi boştaki paydan gelir.
  const biten = await isiKos(pay, "kunye_dogrula", { toplam: 1, karar: 0, okuma: 0 }, [], (c) => kunyeDogrulaDetay(c, { atiflar: gonderilen.map(({ coz }) => coz.atif) }, ic));
  if (!biten.tamam) return gonderilen.map(({ oge }) => kosmayan(oge.ad, "kunye_dogrula", biten.gecersiz ? "ic_hata" : biten.neden)); // çözülmüş atfın girdi hatası bizimdir
  const detay = biten.deger;
  const sureBitti = sureBittiMi(biten.is);
  const kosular = gonderilen.map((_, i) => atifKosusu(detay, i, sureBitti));
  const notlar = notlariDagit(detay, gonderilen.map(({ oge }) => oge.ad), kosular);
  k.zarflar.push(detay.zarf);
  k.notlar.push(...notlar.genel);

  const istekler: AdayIstegi[] = [];
  const isler = gonderilen.map(({ oge, coz }, i): BitenIs => {
    const { kosu, neden } = kosular[i]!;
    const sonuc = detay.zarf.sonuclar[i]!;
    if ((kosu !== "tam" && kosu !== "yarim") || sonuc.tip !== "dogrulama") return kosmayan(oge.ad, "kunye_dogrula", neden ?? "ic_hata");
    const { alinti: _alinti, ...dogrulama } = sonuc; // maddenin sözü satıra girmez: yanıtın yeri sınırlıdır, söz tekli araçta döner
    const hukum = atifHukmu(dogrulama, { kapsamEksik: detay.kapsamEksik.has(i), ihtiyat: detay.ihtiyat.has(i) });
    const satirNotlari = notlar.satir[i]!;
    if (kosu === "tam" && hukum === "tutmadi") {
      const konu = oge.konu?.trim() ?? "";
      if (!detay.adayAranir.has(i)) satirNotlari.push("aday aranmadı: atıf yanlış yazılmış ya da kaynak eksik olabilir, öbür notları okuyun");
      else if (konu === "") satirNotlari.push("aday aranmadı: konu yazılmamış");
      else istekler.push({ ad: oge.ad, atif: coz.atif, konu });
    }
    return {
      ...kosmayan(oge.ad, "kunye_dogrula", "ic_hata"),
      kosu,
      neden,
      hukum,
      esasDenetlenemedi: detay.esasDenetlenemedi.has(i),
      satir: { ...bosSatir(oge.ad, "kunye_dogrula", kosu, neden), durum: detay.zarf.durum, uyari: [...(detay.atifUyarilari.get(i) ?? [])], notlar: satirNotlari, dogrulama },
    };
  });

  const adaylar = new Map((await adaylariAra(pay, ctx, istekler)).map((a, i) => [istekler[i]!.ad, a]));
  return isler.map((is) => {
    const aday = adaylar.get(is.ad);
    if (aday === undefined || is.satir === null) return is;
    k.zarflar.push(...aday.zarflar);
    if (aday.liste === null) return { ...is, satir: { ...is.satir, notlar: [...is.satir.notlar, "aday aranmadı: konu aranabilir bir söz değil"] } };
    return { ...is, adayNeden: aday.neden, adayBelge: aday.belge, kalanAday: aday.kalan, satir: { ...is.satir, notlar: [...is.satir.notlar, ...aday.notlar], adaylar: { ...aday.liste, belge_sirasi: null } } };
  });
}

// --- aramalar ----------------------------------------------------------------------------------------------------------------

function aramaSonu(ad: string, arac: AramaAraci, { kosu, neden, zarf, yalnizArsiv, kapsam }: AramaKosusu): BitenIs {
  if (kosu === "gecersiz") return kosmayan(ad, arac, "girdi_hatasi", "girdi kabul edilmedi; tekli araçta deneyin");
  if (kosu === "yapilamadi" || zarf === null) return kosmayan(ad, arac, neden ?? "ic_hata");
  const kayitlar = zarf.sonuclar.filter(kayitMi).slice(0, GOSTERILEN_AZAMI);
  const canlilar = zarf.kaynaklar_durumu.filter((d) => d.kaynak !== ARSIV_KAYNAGI);
  const kismen = canlilar.some((d) => d.durum === "erisilemedi") && kayitlar.some((s) => s.tip === "kurum_belgesi" || (s.kaynak_kolu ?? "canli") === "canli");
  const canliDustu = canlilar.length > 0 && canlilar.every((d) => d.durum === "erisilemedi");
  const arsivden = arac === "karar_ara" && canliDustu && (neden !== "kayit_gelmedi" || kayitlar.length > 0); // canlıya sorulmuş ve hiçbir yerden kayıt gelmemişse arşivin son günü söylenmez
  const arsivYok = yalnizArsiv && bagliDegilMi(zarf);
  // Neye bakıldığı başa gelir: yer yetmeyince en son o düşer.
  const notlar = kapsam === undefined ? zarf.sorgu_yorumu.notlar : [kapsam.not, ...zarf.sorgu_yorumu.notlar.filter((n) => n !== kapsam.not)];
  return {
    ...kosmayan(ad, arac, "ic_hata"),
    kosu,
    neden,
    kapsam: kapsam ?? null,
    yalnizArsiv: arsivYok ? null : yalnizArsiv ? "mevzuat" : arsivden ? "karar" : null,
    nedenHali: arsivYok ? "arsiv_yok" : bagliDegilMi(zarf) ? (arac === "kurum_karari_ara" ? "kurum_bagli_degil" : "kaynak_bagli_degil") : kismen ? "kismen" : yalnizArsiv && neden === "kayit_gelmedi" ? "yalniz_arsiv" : null,
    toplamAltSinir: zarf.uyari.includes("sonuc_tavani_kesildi") || canlilar.some((d) => d.durum === "erisilemedi"),
    satir: { ...bosSatir(ad, arac, kosu, neden), durum: zarf.durum, uyari: zarf.uyari, notlar, kayitlar, gosterilen: kayitlar.length, toplam: zarf.toplam },
  };
}

/** Farklı kovaların aramaları birlikte, aynı kovanınkiler girdi sırasıyla koşar. */
async function aramalariKos({ ctx, pay, k }: Cagri, ogeler: readonly Oge<"aramalar">[]): Promise<void> {
  const arsivde = sinirla(ARSIV_ESZAMANLI);
  const kovaSirasi = new Map<string, Promise<unknown>>();
  const asillar = new Map<string, string>();
  const kosular = ogeler.map(({ ad, arac, girdi }): { ayni: string } | { is: BitenIs } | { kosu: Promise<AramaKosusu> } => {
    const is = aramaCoz(arac, girdi, ctx.manifestler);
    if (!is.tamam) return { is: kosmayan(ad, arac, "girdi_hatasi", is.aciklama) };
    const kimligi = anahtar(arac, girdi);
    const asil = asillar.get(kimligi);
    if (asil !== undefined) return { ayni: asil };
    asillar.set(kimligi, ad);
    const canliSirasi = Promise.all(is.kovalar.map((kova) => kovaSirasi.get(kova)));
    const kosu = aramaKos(pay, ctx, is, { arsivde, canliSirasi });
    for (const kova of is.kovalar) kovaSirasi.set(kova, Promise.all([canliSirasi, kosu])); // arşivde biten iş, süren canlı işin önüne geçirmez
    return { kosu };
  });
  const bitenler = new Map<string, BitenIs>();
  for (const [i, { ad, arac }] of ogeler.entries()) {
    const kosu = kosular[i]!;
    if ("kosu" in kosu) {
      const biten = await kosu.kosu;
      if (biten.zarf !== null) k.zarflar.push(biten.zarf);
      bitenler.set(ad, aramaSonu(ad, arac, biten));
    } else bitenler.set(ad, "is" in kosu ? kosu.is : ayniIs(ad, bitenler.get(kosu.ayni)!));
    k.isler.push(bitenler.get(ad)!);
  }
}

// --- belgeler ----------------------------------------------------------------------------------------------------------------

/**
 * Belgeler sırayla, yanıtta kalan yeri paylaşarak gelir. Metnin boyu okunmadan bilinmez: her belge önce aynı payla okunur, artan yer sonra kesilen metinlere eşit bölünür; onlar bellekten yeniden okunur, istek gitmez.
 * Yer kalmadıysa sıradaki belge istenmez: istek boşa gitmesin. Mevzuat kararlardan önce koşar: karar jeton da bekleyebilir, onun bekleyişi arşivde duran kanunların süresini bitirmesin. Yanıttaki sıra girdinindir.
 */
async function belgeleriKos({ ctx, pay, k }: Cagri, g: TopluSorguGirdisi): Promise<void> {
  const [oncekiIsler, oncekiZarflar] = [k.isler, k.zarflar];
  const adlar = (g.belgeler ?? []).map((oge) => oge.ad);
  const bitenler = new Map<string, BelgeSonu>();
  const asillar = new Map<string, string>();
  const aynilar = new Map<string, string>();
  const kosacak: { ad: string; is: BelgeIsi }[] = [];
  for (const oge of g.belgeler ?? []) {
    const is = belgeCoz(oge, ctx.manifestler);
    if (!is.tamam) {
      bitenler.set(oge.ad, { is: kosmayan(oge.ad, "karar_getir", "girdi_hatasi", is.aciklama), zarf: null });
      continue;
    }
    const kimligi = anahtar(is.arac, is.girdi);
    const asil = asillar.get(kimligi);
    if (asil !== undefined) aynilar.set(oge.ad, asil);
    else {
      asillar.set(kimligi, oge.ad);
      kosacak.push({ ad: oge.ad, is });
    }
  }
  /** Biten belgeleri girdi sırasıyla yerine koyar; bekleyenlerle birlikte kalan yer. */
  const yerlestir = (): number => {
    k.isler = [...oncekiIsler, ...adlar.flatMap((ad) => {
      const asil = aynilar.get(ad);
      const biten = bitenler.get(asil ?? ad)?.is;
      return biten === undefined ? [] : [asil === undefined ? biten : ayniIs(ad, biten)];
    })];
    k.zarflar = [...oncekiZarflar, ...adlar.flatMap((ad) => bitenler.get(ad)?.zarf ?? [])];
    return belgeYeri(g, k, adlar.filter((ad) => !bitenler.has(aynilar.get(ad) ?? ad)), saatAl(ctx).simdi());
  };

  const bellek = belgeBellegi();
  const ilkPay = Math.max(BELGE_ASGARI, Math.floor(yerlestir() / kosacak.length) - BELGE_ZARFI);
  for (const { ad, is } of kosacak.toSorted((a, b) => Number(a.is.arac === "karar_getir") - Number(b.is.arac === "karar_getir"))) {
    const yer = yerlestir() - BELGE_ZARFI;
    bitenler.set(ad, yer < BELGE_ASGARI ? { is: kosmayan(ad, is.arac, "yer_yok"), zarf: null } : belgeSonu(ad, is.arac, await metinKos(pay, is, Math.min(ilkPay, yer), bellek)));
  }
  for (let tur = 0; tur < UZATMA_TURU; tur++) {
    const kesik = kosacak.filter(({ ad }) => (bitenler.get(ad)!.is.belge?.devam_imleci ?? null) !== null);
    for (const [i, { ad, is }] of kesik.entries()) {
      const ek = Math.floor(yerlestir() / (kesik.length - i));
      if (ek < UZATMA_ASGARI) continue;
      const biten = bitenler.get(ad)!;
      const eski = biten.is.belge!;
      const { zarf } = await metinKos(pay, is, JSON.stringify(eski).length + ek, bellek, true);
      const yeni = zarf?.belgeler[0];
      // Yalnız metin değişir; satır, uyarıları ve nedeni ilk okumanındır. İkinci okuma başka kaynaktan geldiyse (önbellek yanıt vermeyince arşivin eski kopyası), kararın dayanağını alamadıysa ya da ilkinde olmayan
      // bir uyarı taşıyorsa (tam metnin saklı kaydı düşünce madde listesinin eski olabilen metni; künyesi aynıdır) ilk okunan durur.
      const yeniUyari = zarf?.uyari.some((u) => !biten.zarf?.uyari.includes(u));
      if (yeni !== undefined && yeniUyari === false && esit(metinsiz(yeni), metinsiz(eski))) bitenler.set(ad, { ...biten, is: { ...biten.is, belge: yeni } });
    }
  }
  yerlestir();
}

/** Belgenin metni dışındaki her şeyi: künyesi (kaynağın kolu ve alınma zamanı onda), rolü, dayanağı. */
const metinsiz = ({ metin: _m, token_tahmini: _t, devam_imleci: _d, ...gerisi }: BelgeGorunumu): Record<string, unknown> => gerisi;

/** Alan sırasına bakmaz; yazılmamış alan ile `null` aynıdır. */
function esit(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return (a ?? null) === (b ?? null);
  const [x, y] = [a, b] as Record<string, unknown>[];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => esit(x![k], y![k]));
}

type BelgeIsi = CozulmusIs<"karar_getir" | "mevzuat_getir">;
type BelgeSonu = { is: BitenIs; zarf: Zarf | null };

function belgeSonu(ad: string, arac: BelgeIsi["arac"], { kosu, neden, nedenHali, zarf, metinsiz }: MetinKosusu): BelgeSonu {
  if (kosu === "gecersiz") return { is: kosmayan(ad, arac, "girdi_hatasi", "adres ya da kimlik açılamadı; tekli araçta deneyin"), zarf };
  if (kosu === "yapilamadi" || zarf === null) return { is: { ...kosmayan(ad, arac, neden ?? "ic_hata"), nedenHali }, zarf };
  const kayitlar = metinsiz === undefined ? [] : zarf.sonuclar.filter(kayitMi);
  const satir = { ...bosSatir(ad, arac, kosu, neden), durum: zarf.durum, uyari: zarf.uyari, notlar: zarf.sorgu_yorumu.notlar, kayitlar, gosterilen: kayitlar.length, toplam: metinsiz === undefined ? null : zarf.toplam };
  return { is: { ...kosmayan(ad, arac, "ic_hata"), kosu, neden, nedenHali, metinsiz, belge: zarf.belgeler[0] ?? null, satir }, zarf };
}

// --- çağrı -------------------------------------------------------------------------------------------------------------------

/** İşleri koşturur. İşlerin hepsi geçersizse `GirdiHatasi` fırlatır (araç hatası); kaynak sorunları ve tek işin hatası yanıtın içindedir. */
export async function topluYurut(ham: AracBaglami, g: TopluSorguGirdisi): Promise<Zarf> {
  // Arka plan işlevi yoksa önbellek ve arşiv yazımları işin içinde beklenir, asılı kalan yazım işi kilitlerdi.
  const ctx: AracBaglami = ham.arkaPlan === undefined ? { ...ham, arkaPlan: (soz) => void soz.catch(() => undefined) } : ham;
  const saat = saatAl(ctx);
  const bas = saat.simdi();
  const pay = payKur(ctx); // eşik sorgusundan önce: sayaç geç yanıtlarsa beklediği süre 45 saniyenin içinde kalır
  const bitir = (z: Zarf): Zarf => {
    const { istenen, tam, yarim, yapilamayan, gecersiz } = z.dokum!;
    console.log(JSON.stringify({ olay: "toplu", is: istenen, tam, yarim, yapilamayan, gecersiz, ...pay.sayim(), sure_ms: saat.simdi() - bas }));
    return z;
  };
  if (await aylikEsikAsildi(ctx)) return bitir(kosmadiZarfi(g, "aylik_esik", saat.simdi()));

  const cagri: Cagri = { ctx, pay, k: { isler: [], zarflar: [], notlar: abonelikNotu(ctx.env) } }; // baştan: metinlere ve satırlara kalan yer hesabına girer
  await atiflariKos(cagri, g.atiflar ?? []);
  await aramalariKos(cagri, g.aramalar ?? []);
  await belgeleriKos(cagri, g);
  const { isler } = cagri.k;
  // Resmî Gazete adresi doğru adrestir, yalnız burada açılmaz: hepsi öyle olsa da satırında söylenir, çağrı düşmez.
  const rgBelgesi = (g.belgeler ?? []).some((o) => o.tr_uri !== undefined && ayristir(o.tr_uri.trim())?.tur === "rg");
  if (!rgBelgesi && isler.every((i) => i.kosu === "gecersiz")) throw new GirdiHatasi(isler.map((i) => `${i.ad}: ${i.aciklama}`));
  const ab = isler.some((i) => i.yalnizArsiv === "karar") ? arsivAl(ctx) : null;
  const son = ab && (await arsivinSonGunu(ab, "yargitay"));
  const z = yanitiKur(g, { ...cagri.k, sonGun: son && tarihYaz(son) }, saat.simdi());
  if (z.durum === "kaynak_erisilemedi") z.sorgu_yorumu.notlar = z.sorgu_yorumu.notlar.filter((n) => n !== ABONELIK_NOTU); // hiçbiri sonuç vermediyse iş bitmemiştir
  if (rgBelgesi && isler.every((i) => i.kosu === "gecersiz")) {
    // Hiçbir kaynağa gidilmedi: «ayrıştırılamadı» demek kaynağı bozuk gösterirdi.
    z.sebep = "kaynak_aktif_degil";
    z.sorgu_yorumu.notlar.unshift("Resmî Gazete belgeleri toplu_sorgu'da açılmaz, hiçbir kaynağa bakılmadı: her birini mevzuat_getir(tr_uri) ile tek tek okuyun");
  }
  return bitir(z);
}
