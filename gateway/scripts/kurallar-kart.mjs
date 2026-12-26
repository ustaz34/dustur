// Kuralın `kart` alanının ve kart sözlüğünün (`kurallar/kart/`) şemanın ifade edemediği içerik denetimleri (kit spec §6.2, §6.3, §6.5; kural derleyicisi `kurallar.mjs`). Ayrı modüldür ki testler kart metinlerini derleme
// çalıştırmadan sınayabilsin. Uzunlukları, iş listesini ve kanıtsız yanılgıyı şema, kart onayını (`Kart-ozeti`) `kurallar.mjs` denetler.

import { sayiYazisi } from "./kural-dogrula/dogrulama.mjs";
import { semaOku } from "./kurallar-ajv.mjs";

/**
 * Ajana giden metinde kalmış çalışma notunun izleri. Okura yazılmış «Not (İYS):», «Kanal notu:», «(uygulama notu: …)» olağan metindir; bu yüzden cümle düzeninde yalnız sayılan etiketler aranır.
 * Türkçe harfler: `\b` ASCII'dir (İ'den önce sınır görmez) ve `i` bayrağı İ ile i'yi eşlemez; sınır `\p{L}` ile aranır, I/İ ve C/Ç karışan yazımlar açıkça sayılır.
 */
const CALISMA_NOTU = [
  /(?<!\p{L})(?:(?:\p{Lu}+\s+)*NOT(?:U|LARI)|[Iİ][CÇ]\s+NOT(?:LAR)?|TODO|F[Iİ]XME)(?!\p{L})/gu, // büyük harfli etiket: «… NOTU» önündeki sözcük ne olursa olsun
  /(?<!\p{L})(?:(?:[Iİi]nceleme|[Yy]azar|[Çç]alışma|[Tt]etik)\s+[Nn]ot(?:u|ları)|[İi]ç\s+[Nn]ot(?:lar)?)(?!\p{L})/gu, // cümle düzeninde etiket: «İnceleme notu (…)»
  /(?<!\S)#(?!\d)/gu, // metin bloğunun (`>`, `|`) içinde kalmış `#` satırı; `C#` ve `#1` not işareti değildir
];

/** Sayı sözcüğü (`dörd`: «dördüncü», «dörder»). «onay», «binaya», «biraya» sayıyla başlamaz. */
const SAYI_SOZCUGU = "(?:(?:bir|on|bin)(?!ay)|iki|üç|dör[td]|beş|altı|yedi|sekiz|dokuz|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|buçuk|yarım)";
/** Sayının bütünü, rakamla ya da yazıyla: «1.500», «5 bin», «binbeşyüz», «iki buçuk». Sıra eki («30. gün», «otuzuncu») yakalanan gruba girmez. */
const SAYI = new RegExp(String.raw`(?<![\p{L}\d])((?:\d+(?:[.,]\d+)*|${SAYI_SOZCUGU})(?: ?${SAYI_SOZCUGU})*)(?:\.(?= \p{L})|['’ ]?[ıiuü]?nc[ıiuü])?`, "gu");
/**
 * Birimin çekim ekleri. Çekim kapalı bir kümedir, bu yüzden hepsi sayılır: çoğul, «-lik», iyelik («45 gününüz var»), hal, «-ki», ek-fiil («süre 45 günse», «45 gündü»).
 * Seçenekler aynı yazıyı iki türlü bölemez; bölseydi eşleşme üstel sürerdi. `(?<![ae])`: «haftaydı» `y` alır, «senedi» ise borç senedidir.
 */
const CEKIM = "l[ae]r|l[ıiuü][kğ]|[mn][ıiuü]z|s[ıiuü]n?|[ıiuü]n?|[ae]|y[ıiuüae]|[dt][ae]n?|y?l[ae]|k[iü]|[dt][ıiuü]r|y?(?:s[ae]|ken|m[ıiuü]ş)|yd[ıiuü]|(?<![ae])[dt][ıiuü]";
/** Zaman birimi: kök ve çekim ekleri. Kökle başlayan başka sözcük birim değildir: «ayrı», «aykırı», «aydınlatma», «güncelleme», «yıldız». */
const BIRIM = String.raw`(saniye|dakika|saat|iş ?gün|takvim (?:gün|ay|yıl)|gün|hafta|ay|yıl|sene)(?:(?<=[ae])n(?=[ıiuü]n))?(?:${CEKIM})*(?!\p{L})`;
/** Adı kökünden farklı birimler. */
const BIRIM_ADI = { "iş gün": "iş günü", işgün: "iş günü", "takvim gün": "takvim günü", "takvim ay": "takvim ayı", "takvim yıl": "takvim yılı", sene: "yıl" };
/** Sayının hemen ardındaki birim. */
const ARDINDAKI_BIRIM = new RegExp(String.raw`^\)? ${BIRIM}`, "u");
/** Birimi bitişik yazılmış sayı: «30gün», «45.günden», «otuzgün» (resmî metinde de geçer). */
const BITISIK = new RegExp(String.raw`\d\.?(?=\p{L})|(?<!\p{L})${SAYI_SOZCUGU}+(?=${BIRIM})`, "gu");
/** Sayıdan sonra araya en çok dört sözcük girerek gelen birim; sayı ek almış olabilir («beşten iki yıla», «beşle on gün arası», «üçer ay»). */
const ILERIDEKI_BIRIM = new RegExp(String.raw`^(?:['’]?(?:[dt][ae]n|y?l[ae]|ş?[ae]r))?(?:[^\p{L}\d]+[\p{L}\d]+){0,4}?[^\p{L}\d]+${BIRIM}`, "u");
/**
 * İki sayının arasında yalnız bu varsa birimleri ortaktır: «3–5 gün», «üç ila beş gün», «beş (5) gün», «en az iki, en çok beş yıl».
 * `/` ve yalın virgül bağ değildir: resmî metinde «13/12/1960 gün» tarihtir, «%25, 2022 yılı» iki ayrı şeydir; bağ sayılsalar alıntı, söylemediği süreyi kanıtlardı.
 */
const BAG = /^(?: ?\p{Pd} ?| \(| (?:il[aâ]|ile|ve|veya|ya da) |,? en (?:çok|fazla) )$/u;

/** Sonuç cümlesi (Avukatlık Kanunu m.35) ve adres. */
const YASAK = /uygundur|uyumludur|yeterlidir|sorun olmaz|ceza (?:almaz|gelmez|çıkmaz)|https?:|www\.|tr:\/\//gu;

/** Parametre birimi → `sureOku`nun birim adı. */
const BIRIMLER = { saat: "saat", is_gunu: "iş günü", gun: "gün", ay: "ay", yil: "yıl" };

const listele = (bulunan) => bulunan.map((b) => JSON.stringify(b)).join(", ");

/** Birleşik harfli (NFC), tek boşluklu, Markdown vurgusuz metin: satır sonu, bölünmez boşluk ya da `**` sözü gizlemesin. */
const duzle = (metin) => metin.normalize("NFC").replace(/[*_`]/gu, "").replace(/\s+/gu, " ").trim();
const sade = (metin) => duzle(metin).toLocaleLowerCase("tr");
/** Cümleler, yazıldıkları gibi. Cümleyi yalnız harften ya da kapanan ayraçtan sonraki nokta bitirir: «30. gün» ve «3 ... 5 gün» bölünmez. */
const cumleler = (metin) => duzle(metin).split(/(?<=[\p{L}"'”’»)][.!?]["'”’»)]*) (?=\P{Ll})/u);

/**
 * Metindeki sayılı süreler ve süresi okunamayan sayılar, sırayla. Cümle önce sayılarına bölünür, birim sayının ardında aranır; aralıkta birim her sayınındır: «3–5 gün» → «3 gün», «5 gün».
 *
 * - `sureler[].yazilis` iletide görünen hâlidir («beş yüz gün», «otuzuncu gün»); `sure` karşılaştırma anahtarı («beşyüz gün», «otuz gün»); `sira` sıra sayısı olduğunu söyler.
 * - `okunamayanlar`: birimi okunamayan, ama ardından aynı cümlede en çok dört sözcük arayla zaman birimi gelen sayı («iki tam yıl»). Okunamayan süre temiz sayılmaz; ağ bilerek
 *   geniştir, süre olmayan sayıyı da yakalar («6 ncı maddeye göre 30 gün»): yanlış ret görünür, yanlış geçiş görünmez.
 * @param {string} metin
 * @returns {{ sureler: { yazilis: string, sure: string, sira: boolean }[], okunamayanlar: { sayi: string, cumle: string }[] }}
 */
function sureOku(metin) {
  const sonuc = { sureler: [], okunamayanlar: [] };
  for (const cumle of cumleler(metin)) {
    const duz = cumle.toLocaleLowerCase("tr").replace(BITISIK, "$& ");
    const sayilar = Array.from(duz.matchAll(SAYI), ({ 0: tam, 1: sayi, index }) => ({ tam, yazi: sayi.replace("dörd", "dört"), sira: tam !== sayi, bas: index, son: index + tam.length }));
    const birimler = [];
    for (let i = sayilar.length - 1; i >= 0; i--) {
      const ara = duz.slice(sayilar[i].son, sayilar[i + 1]?.bas);
      birimler[i] = BAG.test(ara) ? birimler[i + 1] : ARDINDAKI_BIRIM.exec(ara)?.[1];
    }
    for (const [i, { tam, yazi, sira, son }] of sayilar.entries()) {
      const takvimYili = /^(?:19|20)\d\d$/.test(yazi); // «2026 yılı», «2026'da»
      if (birimler[i] !== undefined) {
        const birim = BIRIM_ADI[birimler[i]] ?? birimler[i];
        if (!(takvimYili && birim.includes("yıl"))) sonuc.sureler.push({ yazilis: `${tam} ${birim}`, sure: `${yazi.replaceAll(" ", "")} ${birim}`, sira });
      } else if (!takvimYili && ILERIDEKI_BIRIM.test(duz.slice(son))) sonuc.okunamayanlar.push({ sayi: sira ? tam : yazi, cumle });
    }
  }
  return sonuc;
}

/** Metindeki sayılı süreler (bkz. `sureOku`). */
export const sureler = (metin) => sureOku(metin).sureler;

/** `parca`, alıntıda en az bir yerde, iki ucu da sözcük sınırında ve sayı bölmeden geçiyor mu? */
function butunGeciyor(alinti, parca) {
  const [metin, aranan] = [duzle(alinti), duzle(parca)];
  const sayilar = Array.from(metin.toLocaleLowerCase("tr").matchAll(SAYI), ({ 0: tam, index }) => [index, index + tam.length]);
  const icinde = (uc) => /^[\p{L}\p{N}]{2}$/u.test(metin.slice(Math.max(uc - 1, 0), uc + 1)) || sayilar.some(([bas, son]) => bas < uc && uc < son);
  for (let i = metin.indexOf(aranan); i !== -1; i = metin.indexOf(aranan, i + 1)) {
    if (!icinde(i) && !icinde(i + aranan.length)) return true;
  }
  return false;
}

/**
 * Kartın `dayanak`ı ajana kanunun sözü diye gider ve madde numarasını, içinde geçtiği alıntının adresinden alır. Bu yüzden sözcük ortasından (Türkçede olumsuzluk ektedir:
 * «işlenemez» → «işlene») ve sayı ortasından («on beş gün» → «beş gün») kesilemez, yalnız bir alıntıda geçer.
 * @returns {string | null} hata iletisi
 */
function dayanakHatasi(parca, dayanaklar) {
  const gecenler = dayanaklar.filter((d) => d.alinti.includes(parca));
  if (gecenler.length === 0) return "kuralın alıntılarından (dayanaklar[].alinti) hiçbirinde birebir geçmiyor";
  if (gecenler.length > 1) return `birden çok alıntıda geçiyor (${gecenler.map((d) => d.tr_uri).join(", ")}): hangi maddeye ait olduğu belirsiz, yalnız birinde geçen bir parça yazın`;
  const [{ alinti }] = gecenler;
  if (parca === alinti) return null;
  if (parca.split(/\s+/u).filter((s) => /[\p{L}\p{N}]/u.test(s)).length < 3) return "en az üç sözcük olmalı (alıntının tamamı daha kısaysa tamamı)";
  return butunGeciyor(alinti, parca) ? null : "sözcük ya da sayı ortasından kesilmiş («işlenemez» → «işlene», «on beş gün» → «beş gün» gibi): parçayı bütün sözcükle ve bütün sayıyla başlatıp bitirin";
}

/**
 * Ajana giden metinlerde kalmış çalışma notları.
 * @param {[yer: string, metin: string][]} metinler
 * @returns {string[]} hata iletileri
 */
export function calismaNotuHatalari(metinler) {
  const hatalar = [];
  for (const [yer, metin] of metinler) {
    const duz = metin.normalize("NFC"); // ayrık yazılmış İ/Ç de tek harf sayılır
    const bulunan = CALISMA_NOTU.flatMap((desen) => duz.match(desen) ?? []);
    if (bulunan.length > 0) {
      hatalar.push(
        `${yer}: ajana giden metinde çalışma notu var (bulunan: ${listele(bulunan)}); notu düz bir çekince olarak yazın ya da metin bloğunun DIŞINDAKİ bir YAML yorum satırına (#) taşıyın ` +
          "(blok içindeki # satırı yorum değil metindir, ajana gider)",
      );
    }
  }
  return hatalar;
}

/**
 * Kuralın `kart` alanının içerik hataları (kartı olmayan kuralda boş). Kural şemaya uygun olmalıdır.
 *
 * `dayanak` ve süreler yalnız kuralın kendi `dayanaklar[]` alıntılarında aranır: istisnanın sözü yükümlülüğü kanıtlamaz.
 * Süre bütün olarak eşleşir: alıntı da `sureOku` ile okunur, böylece «beş gün» ne «on beş gün»le ne «beş iş günü»yle kanıtlanır.
 * @param {object} kural
 * @returns {string[]} hata iletileri
 */
export function kartHatalari(kural) {
  const { kart } = kural;
  if (kart === undefined) return [];
  const hatalar = [];

  const dayanak = dayanakHatasi(kart.dayanak, kural.dayanaklar);
  if (dayanak !== null) hatalar.push(`kart.dayanak: ${dayanak}`);

  // Sıra sayısı tek yönlüdür: karttaki «otuzuncu gün»ü «otuz gün» kanıtlar; alıntıdaki «ayın yirminci günü» tarihtir, «yirmi gün»ü kanıtlamaz.
  const alintidaki = kural.dayanaklar.flatMap((d) => sureler(d.alinti));
  const siraSureleri = new Set(alintidaki.filter((s) => s.sira).map((s) => s.sure));
  const kaynakliSureler = new Set([
    ...alintidaki.filter((s) => !s.sira).map((s) => s.sure),
    ...kural.parametreler.filter((p) => Object.hasOwn(BIRIMLER, p.birim)).flatMap((p) => [p.deger, sayiYazisi(p.deger) ?? p.deger].map((sayi) => `${String(sayi).replaceAll(" ", "")} ${BIRIMLER[p.birim]}`)),
  ]);
  // Yanılgının metinlerinde aranmaz: yanlış inanış, yanlış süreyi ya da sonuç cümlesini zaten söyler.
  for (const alan of ["adim", "sinama", "acik"]) {
    if (kart[alan] === undefined) continue;
    const okunan = sureOku(kart[alan]);
    const kaynaksiz = okunan.sureler.filter((s) => !kaynakliSureler.has(s.sure) && !(s.sira && siraSureleri.has(s.sure))).map((s) => s.yazilis);
    if (kaynaksiz.length > 0) hatalar.push(`kart.${alan}: süre kuralın alıntılarında ya da parametrelerinde yok (bulunan: ${listele(kaynaksiz)}); rakam yalnız rakamla, yazı yalnız yazıyla eşleşir`);
    if (okunan.okunamayanlar.length > 0) {
      hatalar.push(
        `kart.${alan}: okunamayan süre: ${okunan.okunamayanlar.map((o) => `${JSON.stringify(o.sayi)} («${o.cumle}»)`).join(", ")}; ` +
          'sayının birimini hemen ardına yazın («iki yıl», «3–5 gün») ya da süre olmayan sayıyı ayrı cümleye alın; "bir" tanımlıksa çıkarın',
      );
    }
    const yasak = sade(kart[alan]).match(YASAK) ?? [];
    if (yasak.length > 0) hatalar.push(`kart.${alan}: sonuç cümlesi ya da adres kart metnine yazılamaz (bulunan: ${listele(yasak)})`);
  }

  const metinler = [
    ...["adim", "dayanak", "sinama", "acik"].map((alan) => [`kart.${alan}`, kart[alan]]),
    ...["yanlis", "kanit"].map((alan) => [`kart.yanilgi.${alan}`, kart.yanilgi?.[alan]]),
  ];
  hatalar.push(...calismaNotuHatalari(metinler.filter(([, metin]) => metin !== undefined)));
  return hatalar;
}

/** Tetikte geçen profil alanları (yinelenebilir); `src/uyum/tetik.ts` `tetikAlanlari` ile aynı küme. `her_zaman` hiçbir alana bakmaz. */
function tetikAlanlari(tetik) {
  if ("her_zaman" in tetik) return [];
  if ("degil" in tetik) return tetikAlanlari(tetik.degil);
  const dallar = tetik.tum ?? tetik.herhangi;
  return dallar === undefined ? [tetik.alan ?? Object.keys(tetik)[0]] : dallar.flatMap(tetikAlanlari);
}

/**
 * Kart sözlüğünün (`kurallar/kart/{sorular,bosluklar}.yaml`) içerik hataları. Sözlük ve kurallar şemaya uygun olmalıdır.
 *
 * - Dönebilir (taslak olmayan) kuralın ya da boşluk satırının tetiğinde geçen her alanın sorusu vardır: kart, bilinmeyen alanı ancak böyle sorabilir.
 * - `adres`ine ya da altındaki bir hükme dönebilir kural dayanan boşluk kapanmıştır; satır kalırsa kart, kuralı olan konuya «kuralı yok» der. Taslak kural ve istisnanın dayanağı kapatmaz.
 * - Soru ve konu metni yükümlülüğü anlatmaz, taslağı ele vermez: taslak kuralın adı, süre, sonuç cümlesi, adres ve çalışma notu yoktur.
 * - `zorunlu` (`--kart-zorunlu`): her işin en az bir dönebilir kuralı vardır.
 * @param {{ sorular: Record<string, string>, bosluklar: object[] }} sozluk
 * @param {object[]} kurallar  taslaklar dâhil
 * @param {{ zorunlu: boolean }} secenek
 * @returns {string[]} hata iletileri
 */
export function sozlukHatalari({ sorular, bosluklar }, kurallar, { zorunlu }) {
  const hatalar = [];
  const donebilir = kurallar.filter((k) => k.durum !== "taslak");
  const taslaklar = kurallar.filter((k) => k.durum === "taslak").map((k) => k.kimlik);

  const sorusuz = new Map(); // alan → tetiğinde geçtiği ilk yer
  for (const [yer, tetik] of [...donebilir.map((k) => [k.kimlik, k.tetik]), ...bosluklar.map((b) => [b.no, b.tetik])]) {
    if (tetik === undefined) continue;
    for (const alan of tetikAlanlari(tetik)) if (!Object.hasOwn(sorular, alan) && !sorusuz.has(alan)) sorusuz.set(alan, yer);
  }
  for (const [alan, yer] of sorusuz) hatalar.push(`sorular.${alan}: soru yok; alan ${yer} tetiğinde geçiyor, bilinmiyorsa kart onu sorar`);

  const dayanaklar = donebilir.flatMap((k) => k.dayanaklar.map((d) => ({ uri: d.tr_uri, kimlik: k.kimlik })));
  for (const [i, { no, adres }] of bosluklar.entries()) {
    if (adres === undefined) continue;
    const kapatan = dayanaklar.find(({ uri }) => uri === adres || uri.startsWith(`${adres}/`)); // «/»: m9, m90'ı ve m9-a'yı kapsamaz
    if (kapatan === undefined) continue;
    hatalar.push(`bosluklar[${i}] (${no}): boşluk kapandı, ${kapatan.kimlik} bu hükme dayanıyor (${kapatan.uri}); satırı ve docs/uyum-kapsam.md'deki karşılığını silin ya da kalan konuya daraltın`);
  }

  const metinler = [...Object.entries(sorular).map(([alan, soru]) => [`sorular.${alan}`, soru]), ...bosluklar.map((b, i) => [`bosluklar[${i}] (${b.no})`, b.konu])];
  for (const [yer, metin] of metinler) {
    const duz = sade(metin);
    const bulunan = [...(duz.match(/tasla[kğ]/gu) ?? []), ...taslaklar.filter((kimlik) => duz.includes(sade(kimlik))), ...(duz.match(YASAK) ?? []), ...sureler(metin).map((s) => s.yazilis)];
    if (bulunan.length > 0) hatalar.push(`${yer}: metin yalnız soruyu ya da konunun adını söyler; taslak kural, süre, sonuç cümlesi ve adres yazılamaz (bulunan: ${listele(bulunan)})`);
  }
  hatalar.push(...calismaNotuHatalari(metinler));

  if (zorunlu) {
    const kartli = new Set(donebilir.flatMap((k) => k.kart?.isler ?? []));
    for (const is of semaOku("kural.schema.json").$defs.Is.enum) if (!kartli.has(is)) hatalar.push(`'${is}' işinin hiç kuralı yok (--kart-zorunlu): bu işi seçen ajana adımsız kart gider`);
  }
  return hatalar;
}
