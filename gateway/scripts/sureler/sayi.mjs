// Süre dosyasındaki sayının, birimin ve cümlelerde anılan sürelerin alıntıyla karşılaştırılması. Derleyici (`sureler.mjs`) ve doğrulayıcı (`sureler-dogrula.mjs`) aynı denetimi kullanır; tohum istemez.
//
// Alıntıdaki süreler, geçtikleri sırayla (sayı, birim) çiftleri olarak okunur. `uzunluk` ve `sayi_kaynagi` alıntının birinci, `uzunluk_vergi` ve `ikinci_sinir` ikinci süresidir: 2577 m.7/1 «altmış ve …
// otuz gündür» der ve iki sayının yeri değişirse ikisi de alıntıda geçmeyi sürdürür. Tanınmayan yazım süre sayılmaz; sayı o zaman alıntıda bulunamaz ve dosya reddedilir.
//
// Cümleler: 1–7'nin cümlelerinde hiçbir süre yazılmaz. Öbürlerinin cümlesindeki süre dosyanın bir alıntısında geçer ya da cümle, sürenin alındığı maddeyi adıyla yazar («15 gündür (6183 m.58)»). O maddenin
// gerçekten öyle dediğini ve dosyanın kendi iki süresinin cümlede yer değiştirmediğini betik sınamaz; inceleyen okur.

import { sayiYazisi } from "../kural-dogrula/dogrulama.mjs";

/** 1–999 arasının yazılışı → değeri («yüz yirmi» → 120). */
const YAZIYLA = new Map(
  Array.from({ length: 999 }, (_, i) => {
    const n = i + 1;
    const yuzler = Math.floor(n / 100);
    return [[yuzler > 1 ? sayiYazisi(yuzler) : "", yuzler > 0 ? "yüz" : "", n % 100 > 0 ? sayiYazisi(n % 100) : ""].filter((s) => s !== "").join(" "), n];
  }),
);
const HECE = "altmış|yetmiş|seksen|doksan|yirmi|sekiz|dokuz|otuz|kırk|elli|dört|altı|yedi|yüz|bir|iki|beş|bin|üç|on";
/** Yalnız sayı hecelerinden oluşan sözcük: «on», «onbeş» (5326 m.27/1). Ek almış olan («onbeşinci», «onbeş'inci», «onbeşer») sayı değildir. */
const SAYI_SOZCUGU = new RegExp(`^(?:${HECE})+$`, "u");
const HECELER = new RegExp(HECE, "gu");
/** `%25`, `3,5`, `13.00`, `6/1/1982`, `15.` (sıra) tek parçadır; yalnız düz tam sayı süre olabilir. */
const PARCA = /%?\d+(?:[.,/:]\d+)*\.?|\p{L}+(?:['’]\p{L}+)*/gu;

const EK = "(?:(?:lük|lık|lik)(?:tür|tır|tir)|ü|ı|i|sı|yı|ün|ın|in|nın|ünü|ını|dür|dır|tir|lük|lık|lik|de|da|te|den|dan|ten|e|a|ya|ünde|ünden|üne|ünün|üdür)?";
const BIRIMLER = [
  ["gun", new RegExp(`^gün${EK}$`, "u")],
  ["is_gunu", new RegExp(`^işgün${EK}$`, "u")],
  ["hafta", new RegExp(`^hafta${EK}$`, "u")],
  ["ay", new RegExp(`^ay${EK}$`, "u")],
  ["yil", new RegExp(`^yıl${EK}$`, "u")],
  ["saat", new RegExp(`^saat${EK}$`, "u")],
];
const birimAdi = (parca) => BIRIMLER.find(([, desen]) => desen.test(parca ?? ""))?.[0] ?? null;
/** Sayıdan sonra gelirse sayının birimi, bağlandığı sayınınkidir: «altmış ve vergi mahkemelerinde otuz gün». */
const BAGLAC = new Set(["ve", "veya", "ya", "ila", "ilâ"]);
/** Bağlaçtan sonra gelirse sayı miktardır, birim ödünç almaz: «bir veya birden fazla kişi hakkında otuz gün». */
const MIKTAR = /^(?:birden|birkaç\p{L}*|birçok|çok|daha|üzeri\p{L}*|yukarı)$/u;
/** «başka bir günde», «herhangi bir gün»: süre değil, belirsiz gün. */
const BELIRSIZ = new Set(["başka", "herhangi"]);

/** Alıntıdaki süreler, geçtikleri sırayla. @returns {{ deger: number, birim: string }[]} */
export function sureleriOku(alinti) {
  const parcalar = alinti.normalize("NFC").toLocaleLowerCase("tr").match(PARCA) ?? [];
  /** Her sayı benzeri parça, süre olsun olmasın; `deger: null` olan, önündeki sayının birim almasını keser. */
  const sayilar = [];
  for (let i = 0; i < parcalar.length; i++) {
    const bas = i;
    let deger = null;
    if (/\d/.test(parcalar[i])) deger = /^\d+$/.test(parcalar[i]) ? Number(parcalar[i]) : null;
    else if (SAYI_SOZCUGU.test(parcalar[i])) {
      while (SAYI_SOZCUGU.test(parcalar[i + 1] ?? "")) i++;
      const heceler = parcalar.slice(bas, i + 1).flatMap((p) => p.match(HECELER));
      deger = YAZIYLA.get(heceler.join(" ")) ?? null;
      if (deger !== null && parcalar[i + 1] === String(deger)) i++; // «beş (5) iş günü»
    } else if (!/(?:inci|ıncı|uncu|üncü|nci|ncı)$/u.test(parcalar[i])) continue;
    // yazıyla da 999'a kadar okunur; «2026 yılı» takvim yılıdır
    if (deger > 999 || parcalar[bas - 1] === "yüzde" || (parcalar[bas] === "bir" && BELIRSIZ.has(parcalar[bas - 1]))) deger = null;
    if (/^(?:takvim|tam)$/u.test(parcalar[i + 1] ?? "") && birimAdi(parcalar[i + 2]) !== null) i++; // «90 takvim günü»
    const sonraki = parcalar[i + 1];
    const bagliSoz = parcalar[i + (sonraki === "ya" && parcalar[i + 2] === "da" ? 3 : 2)] ?? "";
    const birim = sonraki === "iş" && birimAdi(parcalar[i + 2]) === "gun" ? "is_gunu" : birimAdi(sonraki);
    sayilar.push({ deger, birim, bagli: BAGLAC.has(sonraki) && !MIKTAR.test(bagliSoz) });
  }
  for (let i = sayilar.length - 2; i >= 0; i--) if (sayilar[i].bagli && sayilar[i + 1].deger !== null) sayilar[i].birim = sayilar[i + 1].birim;
  return sayilar.filter((s) => s.deger !== null && s.birim !== null).map(({ deger, birim }) => ({ deger, birim }));
}

const SURE_BIRIMLERI = ["gun", "is_gunu", "hafta", "ay"];

function siraHatasi(alan, sira, { deger, birim }, tr_uri, alintilar) {
  const sureler = alintilar.flatMap(sureleriOku);
  if (sureler[sira]?.deger === deger && sureler[sira].birim === birim) return [];
  return [`${alan}: ${deger} ${birim}, ${tr_uri} alıntısındaki ${sira + 1}. süre değil (alıntıda: ${sureler.map(yaz).join(", ") || "süre yok"})`];
}

/** 1–7'nin sayısının uyum kuralındaki yeri. Yayında olmayan kural hata değildir: süre çalışırken kendiliğinden susar. */
function kuralBagi(kaynak, alan, sira, kurallar) {
  const kural = kurallar.find((k) => k.kimlik === kaynak.kural);
  if (kural === undefined) return { hatalar: [`${alan}: uyum kuralı yok: ${kaynak.kural}`], uyarilar: [] };
  const uyarilar = kural.durum === "ajan_incelemeli" ? [] : [`${alan}: ${kaynak.kural} kuralının durumu '${kural.durum}'; araç bu süreyi hesaplamaz`];
  const parametre = kural.parametreler.find((p) => p.ad === kaynak.parametre);
  if (parametre === undefined) return { hatalar: [`${alan}: ${kaynak.kural} kuralında parametre yok: ${kaynak.parametre}`], uyarilar };
  const { deger, birim } = parametre;
  if (!SURE_BIRIMLERI.includes(birim)) return { hatalar: [`${alan}: ${kaynak.parametre} parametresinin birimi tanınmıyor: ${birim}`], uyarilar };
  if (!Number.isInteger(deger) || deger < 1) return { hatalar: [`${alan}: ${kaynak.parametre} pozitif bir tam sayı olmalı: ${deger}`], uyarilar };
  const alintilar = kural.dayanaklar.filter((d) => d.tr_uri === kaynak.tr_uri).map((d) => d.alinti);
  return { hatalar: siraHatasi(`${alan}: ${kaynak.kural}`, sira, parametre, kaynak.tr_uri, alintilar), uyarilar };
}

const METIN_ALANLARI = ["ad", "baslangic_olayi", "gecerli_baslangic_notu", "kullanim", "varsayimlar", "kapsamaz"];
/** Tırnak ve ayraçtan sonra da böler; kısaltmanın noktası («6183 m. 58», «bkz. 2942 m.14») cümle sonu değildir. */
const CUMLE_SONU = /(?<=[.!?][)»"”]*)(?<!(?<!\p{L})(?:m|md|ör|bkz)\.)\s+(?=[\p{Lu}\d«“"(])/u;
const ATIF = /(?:(?<!\d)(\d{3,4})\s+)?((?:ek|geçici|mükerrer)\s+)?(?<!\p{L})m\.\s?(\d+)(?:\/(\p{L})(?!\p{L}))?(?:\/(\d+))?/giu;

/** Cümlede anılan maddeler. Kanun numarası yazılmayan atıf önceki atfın kanununundur («2577 m.20/A, m.20/B»); öncesi yoksa hangi kanun olduğu belli değildir, atıf sayılmaz. */
function atiflar(cumle) {
  let kanun;
  return [...cumle.matchAll(ATIF)].flatMap(([, no, onek, madde, harf, fikra]) => {
    kanun = no ?? kanun;
    return kanun === undefined ? [] : [{ kanun, madde: `${onek ?? ""}${madde}${harf === undefined ? "" : `-${harf.toLowerCase()}`}`, fikra }];
  });
}

/** Dosya bu maddeyi (atıf fıkra gösteriyorsa o fıkrayı) alıntılıyor mu? Alıntılıyorsa süre o alıntıda aranır, atıf tek başına yetmez. */
const alintilaniyor = ({ kanun, madde, fikra }, dayanaklar) =>
  dayanaklar.some((d) => {
    const [, no, m, f] = /^tr:\/\/kanun\/(\d+)\/m([^/]+)(?:\/f(\d+))?/.exec(d.tr_uri) ?? [];
    return no === kanun && m === madde && (f === undefined || fikra === undefined || f === fikra);
  });

const yaz = ({ deger, birim }) => `${deger} ${birim}`;

/** Kullanıcının okuyacağı cümlelerdeki süreler (kural dosya başında). */
function cumleHatalari(sure) {
  const kuralaBagli = sure.sayi_kaynagi !== undefined;
  const cumleler = METIN_ALANLARI.flatMap((alan) => (Array.isArray(sure[alan]) ? sure[alan].map((metin, i) => [`${alan}[${i}]`, metin]) : sure[alan] === undefined ? [] : [[alan, sure[alan]]]));
  const alintidakiler = new Set(kuralaBagli ? [] : (sure.dayanaklar ?? []).flatMap((d) => sureleriOku(d.alinti)).map(yaz));
  return cumleler.flatMap(([yer, metin]) =>
    metin.split(CUMLE_SONU).flatMap((cumle) => {
      const yabanci = [...new Set(sureleriOku(cumle).map(yaz))].filter((s) => !alintidakiler.has(s));
      if (yabanci.length === 0) return [];
      if (kuralaBagli) return [`${yer}: cümlede süre yazılamaz (${yabanci.join(", ")}): bu sürenin sayısı uyum kuralındadır, orada değişince cümle yanlış kalır`];
      if (atiflar(cumle).some((a) => !alintilaniyor(a, sure.dayanaklar))) return [];
      return [`${yer}: ${yabanci.join(", ")} dosyanın alıntılarında geçmiyor; başka bir maddenin süresiyse aynı cümlede maddesi yazılır («6183 m.58»)`];
    }),
  );
}

/** Süre dosyasının bütün sayıları: dosyada yazanlar, uyum kuralından okunanlar ve cümlelerde geçenler. @returns {{ hatalar: string[], uyarilar: string[] }} */
export function sayiDenetimi(sure, kurallar) {
  const hatalar = cumleHatalari(sure);
  const uyarilar = [];
  for (const [sira, alan] of ["uzunluk", "uzunluk_vergi"].entries()) {
    const uzunluk = sure[alan];
    if (uzunluk === undefined) continue;
    const alintilar = sure.dayanaklar.filter((d) => d.tr_uri === uzunluk.tr_uri).map((d) => d.alinti);
    hatalar.push(...(alintilar.length === 0 ? [`${alan}.tr_uri dayanaklarda yok: ${uzunluk.tr_uri}`] : siraHatasi(alan, sira, uzunluk, uzunluk.tr_uri, alintilar)));
  }
  const { sayi_kaynagi: ilk, ikinci_sinir: ikinci } = sure;
  if (ilk !== undefined && ikinci !== undefined && ilk.kural === ikinci.kural && ilk.parametre === ikinci.parametre) {
    return { hatalar: [...hatalar, `ikinci_sinir: sayi_kaynagi ile aynı parametreye bağlanamaz: ${ikinci.parametre}`], uyarilar };
  }
  for (const [sira, alan] of ["sayi_kaynagi", "ikinci_sinir"].entries()) {
    if (sure[alan] === undefined) continue;
    const bag = kuralBagi(sure[alan], alan, sira, kurallar);
    hatalar.push(...bag.hatalar);
    uyarilar.push(...bag.uyarilar);
  }
  return { hatalar, uyarilar };
}
