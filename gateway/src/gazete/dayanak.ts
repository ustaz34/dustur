// Yönetmelik ve tebliğin dayandığı kanunlar (tasarım 2026-12-27 proje aboneliği §6.3) ve onun kullandığı ortak okuyucu: metinde numarasıyla anılan düzenlemeler (`aym.ts` de kullanır).
//
// Saf ve eşzamanlıdır. Metin dış kaynaktan gelir: her nicelik sınırlıdır, süre uzunlukla doğrusaldır (testi var).
//
// Düzenlemenin adı nerede biter? `7079 sayılı … Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun’un` bir kanundur, `703 sayılı … Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik
// Yapılması Hakkında Kanun Hükmünde Kararname’nin` bir KHK'dir. Ayıran iki işaret var: özel adın eki kesmeyle yazılır (AYM hep, yönetmelikler bazen); adın içindeki «Kanun» sözünün ardından ad büyük harfle sürer.

export type Duzenleme = { tur: "kanun" | "khk" | "cbk"; no: string; /** Yazıldığı gibi; yalnız numarasıyla anıldıysa null. */ ad: string | null };
/** Sözün hâli: `Kanun`, `Kanun’un`, `Kanun’a`, `Kanun’da`, `Kanun’dan`, `Kanun’la`. */
export type Hal = "yalin" | "in" | "e" | "de" | "den" | "le";
/** `bas`: numaranın yeri; `son`: ekiyle birlikte sözün bittiği yer. */
export type Anma = { duzenleme: Duzenleme; hal: Hal; bas: number; son: number };

/** Küçük harf (Türkçe), AYNI uzunlukta; bütün kesme işaretleri `’` olur. */
export const kucult = (s: string): string => s.replace(/İ/g, "i").replace(/I/g, "ı").replace(/['‘ʼ´`]/g, "’").toLowerCase();

/** Metni tek biçime indirir: NFC, görünmez karakter yok, satır sonunda bölünen sözcük birleşik, yatay boşluk ve satır sonu tek. */
export function duzle(metin: string): string {
  return metin
    .replace(/(\p{M}{8})\p{M}+/gu, "$1") // uzun birleşik işaret dizisi NFC'yi kareselleştirir
    .normalize("NFC")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .replace(/(?<=\p{L}\p{L})-\n(?=\p{L})/gu, "")
    .trim();
}

/** Küçük harfli Türkçe harf sınıfı ve özel ada gelen hâl ekleri (düzenli ifade gövdesi). */
export const HARF = "a-zçğıöşüâîû";
export const EK = "n?[ıiuü]n|y?l[ea]|n?[dt][ea]n?(?:ki)?|[yn]?[ea]|[yn][ıiuü]";
/** Düzenlemenin adını bitiren söz (küçük harfli metinde). 1: söz, 2: kesmeyle yazılmış ek, 3: bitişik ek. */
const SON_SOZ = new RegExp(`(?<![${HARF}])(kanun\\shükmünde\\skararname(?:si)?|kararname(?:si)?|kanunu?|yasa(?:sı)?)(?:\\s?’\\s?(${EK})|(${EK}))?(?![${HARF}])`, "gu");
const KISA_KANUN = new RegExp(`(kanun|yasa)(?:\\s?’\\s?(${EK})|(${EK}))?(?![${HARF}])(?!\\shükmünde)`, "yu");
/** `5271 sayılı CMK’nın`, `375 sayılı KHK`. */
const KISALTMA = new RegExp(`([A-ZÇĞİÖŞÜ]{2,8})(?:\\s?[’'‘]\\s?(${EK}))?(?![${HARF}A-ZÇĞİÖŞÜ])`, "yu");
const NUMARA = /(?<![\d/.,:-])\(?(\d{1,5})\)?\s(sayılı|numaralı)\s/gu;
/** Numaranın taşıdığı belge kanun değil: `33100 sayılı Resmî Gazete`, `5 sayılı Cetvel`, `(2) numaralı fıkra`. */
const BASKA_BELGE = /[“"(]?(?:mükerrer|resm|cetvel|liste|tarife|karar(?!name)|tebliğ|yönetmelik|genelge|sıra|fıkra|ben[dt]|cümle|alt|madde|dosya|paragraf)/yu;
/** Ad burayı aşamaz: başka bir numaralı düzenleme, madde, gazete. Adın içindeki numara büyük harflidir (`657 Sayılı`). */
const ENGEL = /madde|\d\)?\s(?:sayılı|numaralı)|\starihli|;|gazete/u;
const ENGEL_NUMARALI_AD = /madde|\starihli\sve|;|gazete/u;
/** En uzun ad: 375 sayılı KHK'ninki ≈ 560 karakter. */
const AD_AZAMI = 700;
const MADDE_ONEKI = /^(?:geçici|ek|mükerrer|muvakkat|madde)(?![a-zçğıöşü])/u;

export function ekHali(ek: string): Hal {
  if (/^n?[ıiuü]n$/u.test(ek)) return "in";
  if (/^y?l[ea]$/u.test(ek)) return "le";
  if (/^n?[dt][ea]n$/u.test(ek)) return "den";
  if (/^n?[dt][ea]/u.test(ek)) return "de";
  return /[ea]$/u.test(ek) ? "e" : "yalin";
}

const sozTuru = (soz: string, ad: string): Duzenleme["tur"] | null =>
  soz.startsWith("kanun hük") || soz.startsWith("kanun\nhük") || soz === "khk" ? "khk" : soz.startsWith("kararname") ? (ad.includes("cumhurbaşkanlığı") ? "cbk" : null) : soz === "cbk" ? "cbk" : "kanun";

/** `bas`: numaranın, `adBasi`: adın yeri. */
function adiOku(metin: string, k: string, no: string, bas: number, adBasi: number): Anma | null {
  const kur = (tur: Duzenleme["tur"] | null, ad: string | null, ek: string, son: number): Anma | null => (tur === null ? null : { duzenleme: { tur, no, ad }, hal: ekHali(ek), bas, son });
  BASKA_BELGE.lastIndex = adBasi;
  if (BASKA_BELGE.test(k)) return null;
  KISA_KANUN.lastIndex = adBasi;
  const kisa = KISA_KANUN.exec(k);
  if (kisa !== null) return kur("kanun", null, kisa[2] ?? kisa[3] ?? "", KISA_KANUN.lastIndex);
  KISALTMA.lastIndex = adBasi;
  const kisaltma = KISALTMA.exec(metin);
  if (kisaltma !== null && (kisaltma[2] !== undefined || /^(?:KHK|CBK)$/.test(kisaltma[1]!))) {
    const ad = kisaltma[1]!;
    return kur(sozTuru(kucult(ad), ""), /^(?:KHK|CBK)$/.test(ad) ? null : ad, kisaltma[2] ?? "", KISALTMA.lastIndex);
  }

  const ozgun = metin.slice(adBasi, adBasi + AD_AZAMI);
  const kucuk = k.slice(adBasi, adBasi + AD_AZAMI);
  const engel = (/^\d/.test(ozgun) ? ENGEL_NUMARALI_AD : ENGEL).exec(ozgun)?.index ?? ozgun.length;
  let yedek: RegExpExecArray | null = null;
  let secilen: RegExpExecArray | null = null;
  SON_SOZ.lastIndex = 0;
  for (let m = SON_SOZ.exec(kucuk); m !== null && m.index < engel; m = SON_SOZ.exec(kucuk)) {
    const son = m.index + m[0].length;
    const ardi = ozgun.slice(son, son + 24);
    const surer = /^\s(?:(?:ve|ile)\s)?\p{Lu}|^,\s?[\p{Lu}\d]|^\s(?:ve|ile)\s\d/u.test(ardi) && !MADDE_ONEKI.test(kucult(ardi).trimStart()) && !/^\s\p{Lu}{2}/u.test(ardi);
    if (m[2] !== undefined || !surer) {
      secilen = m;
      break;
    }
    yedek ??= m;
  }
  secilen ??= yedek;
  if (secilen === null) return null;
  const adSonu = secilen.index + secilen[1]!.length;
  const ad = ozgun.slice(0, adSonu).replace(/\s+/g, " ");
  const yalinAd = /^(?:kanun hükmünde kararname|cumhurbaşkanlığı kararnamesi)$/u.test(kucult(ad));
  return kur(sozTuru(secilen[1]!, kucuk.slice(0, adSonu)), yalinAd ? null : ad, secilen[2] ?? secilen[3] ?? "", adBasi + secilen.index + secilen[0].length);
}

/** Metinde numarasıyla anılan kanun, KHK ve Cumhurbaşkanlığı kararnameleri, sırayla ve ayrık. `metin` `duzle`den geçmiş olmalıdır. */
export function anmalariBul(metin: string, k: string = kucult(metin)): Anma[] {
  const sonuc: Anma[] = [];
  NUMARA.lastIndex = 0;
  for (let m = NUMARA.exec(k); m !== null; m = NUMARA.exec(k)) {
    const adBasi = m.index + m[0].length;
    const oncesi = k.slice(Math.max(0, m.index - 12), m.index);
    // `657 Sayılı` büyük harfle adın parçasıdır; tarihli yazılmışsa ya da metin büyük harfliyse anmadır.
    if (metin.slice(m.index, adBasi).includes("Sa") && !/tarihli\sve\s$/u.test(oncesi)) continue;
    const anma = adiOku(metin, k, String(Number(m[1])), m.index, adBasi);
    if (anma === null || (m[2] === "numaralı" && anma.duzenleme.tur !== "cbk")) continue;
    sonuc.push(anma);
    NUMARA.lastIndex = Math.max(anma.son, adBasi);
  }
  return sonuc;
}

// --- dayanak ----------------------------------------------------------------------------------------------------------------

/** `Dayanak`, `Hukuki dayanak`, `Amaç, kapsam ve dayanak`, `Dayanak ve tanımlar` başlığı ve ardından gelen madde başlığı. */
const DAYANAK_MADDESI = /(?<![a-zçğıöşü])dayana[kğ][^\n.;()\d]{0,60}\s?madde\s\d{1,3}(?:\/[a-zçğıöşü]{1,2})?\s?[-–—‒−.:(]/gu;
const MADDE_BASLIGI = /(?:^|\s)MADDE\s\d|\nMadde\s\d{1,3}\s?[-–—‒−]/gu;
const DAYANAK_AZAMI = 8_000;
/** `… dayanılarak hazırlanmıştır`. Dayanağı bildiren çekimli fiildir: `dayanılarak çıkarılan yönetmelik` başka düzenlemeyi anlatır. */
const DAYANMA =
  /(?<![a-zçğıöşü])(?:dayanılarak|dayanarak|istinaden|uyarınca|gereğince)\s(?:[^\s.;]{1,30}\s){0,5}?(?:hazırlan|çıkarıl|düzenlen|yayımlan|konul|yapıl)m[ıiuü]ş|yetkiye\s(?:dayanılarak|dayanarak|istinaden)(?![a-zçğıöşü])/gu;
/**
 * Dayanak maddesinde dayanağı bildiren öbür sözler. Fiil uzaktaysa (`dayanılarak ve … Direktifine paralel olarak hazırlanmıştır`) «dayanılarak» yeter; `dayanılarak çıkarılan` burada da sayılmaz. Sonraki fıkralarda:
 * `… 77 nci maddesi de bu Yönetmeliğin dayanağıdır`, `… esas alınmıştır`, `… çerçevesinde hazırlanmıştır`.
 */
const DAYANMA_SOZU =
  /(?<![a-zçğıöşü])(?:(?:dayanılarak|dayanarak|istinaden)(?![a-zçğıöşü]|\s(?:çıkarılan|hazırlanan|düzenlenen|yayımlanan))|dayanağı(?:dır|nı\soluştur)|esas\salınmış|(?:çerçevesinde|kapsamında|esas\salınarak)\s(?:hazırlan|çıkarıl|düzenlen)m[ıiuü]ş)/gu;
const BU_DUZENLEME = /(?<![a-zçğıöşü])bu\s(?:yönetmelik|tebliğ|yönerge|genelge|karar|usul|esas|ilke)/u;
/**
 * Fıkra, cümle ya da `1.2. ` başı. `(1) numaralı Cumhurbaşkanlığı Kararnamesi`, `(3) bentleri`, `(1) ve (2) numaralı` cümlenin içidir: fıkranın metni küçük harfle başlamaz. Virgülden sonra gelen numara da listenin
 * sıradaki kalemidir (`(1) 6331 sayılı Kanunun 30 uncu maddesine, (2) 4857 sayılı …`).
 */
const FIKRA_BASI = /(?:^|(?<![,;])\s)\(\d{1,2}\)\s(?![a-zçğıöşü]|(?:Numaralı|Sayılı|Fıkra|Bend|Bent)(?![A-ZÇĞİÖŞÜ]))|(?<=[a-zçğıöşü]{3}|\))\.\s(?=[\p{Lu}\d])|\n(?=(?:\d{1,2}\.){1,4}\s?\p{Lu})/gu;
const FIKRA_AZAMI = 3_000;
/** Anmanın ardı onu «değiştiren» yapar (`30 uncu maddesi ile düzenlenen yetkiye` yapmaz): `7392 sayılı Kanunun 14 üncü maddesiyle değişik`, `7392 sayılı Kanunla değişik`, `7392 sayılı Kanunun 3 üncü maddesiyle 6563 sayılı Kanuna eklenen`. */
const DEGISTIREN_ARDI =
  /^(?:,?\s(?:(?:geçici|ek|mükerrer)\s)?\d{1,4}(?!\d|\ssayılı)[^,;]{0,60}?madde(?:siyle|si\sile|leriyle|leri\sile)|\sile)\s(?:[^\s\d]{1,20}\s){0,2}?(?:değiş|eklen|yeniden\sdüzenlen)|^,?\s(?:(?:geçici|ek|mükerrer)\s)?\d{1,4}(?!\d|\ssayılı)[^,;]{0,60}?madde(?:siyle|leriyle)\s[^,;]{0,40}?\d\ssayılı\s[^,;]{0,160}?(?:değiştiril|değişik|eklen)/u;
const DEGISTIRDI = /^\s(?:[^\s\d]{1,20}\s){0,2}?(?:değiş|eklen|yeniden\sdüzenlen)/u;
/** Büyük harfle yazılmış «Kanun»: numarası yoksa adıyla ya da tanım maddesindeki kısa adıyla anılmış bir kanundur. */
const KANUN_SOZU = new RegExp(`(?<!\\p{L})Kanun(?:u)?(?:\\s?[’'‘]\\s?)?(?:${EK})?(?![\\p{L}])(?!\\sHükmünde)`, "gu");
const ONCEKI_KANUN = /(?<![a-zçğıöşü])(?:aynı|anılan|söz\skonusu|mezk[uû]r|adı\sgeçen|bu)\s$/u;
const KANUN_TANIMI = /(?<!\p{L})Kanun\s?:\s?(?=[^\n;]{0,40}sayılı)/gu;
const AD_AZAMI_SAYI = 200;
/** `5237 sayılı Türk Ceza Kanunu hükümleri saklıdır`: o cümlenin kanunu dayanak değildir. */
const SAKLI = /(?<![a-zçğıöşü])saklı(?:dır|\s(?:kalır|tutul))/gu;
const ATIF = /(?<![\d/.,:-])\(?\d{1,5}\)?\ssayılı\s/gu;

type Aralik = [bas: number, son: number];

/** `son`dan önceki fıkranın ya da cümlenin başı. */
function fikraBasi(metin: string, enAz: number, son: number): number {
  const bas = Math.max(enAz, son - FIKRA_AZAMI);
  let yer = bas;
  for (const m of metin.slice(bas, son).matchAll(FIKRA_BASI)) yer = bas + m.index + m[0].length;
  return yer;
}
/** `bas`tan sonraki fıkra, cümle ya da madde sonu. */
function fikraSonu(metin: string, bas: number, enCok: number): number {
  const parca = metin.slice(bas, Math.min(enCok, bas + FIKRA_AZAMI));
  // `exec` değil: `lastIndex` dolu kalırsa `fikraBasi`ndeki `matchAll` sonraki metni oradan okumaya başlar.
  const yer = parca.search(FIKRA_BASI);
  return bas + (yer <= 0 ? parca.length : yer);
}

/** `Amaç, kapsam ve dayanak`, `Dayanak ve tanımlar`: maddenin öbür fıkraları başka konudadır. */
const BIRLESIK_BASLIK = /(?:,|\sve)\s?$/u;

/**
 * `araliklar`: dayanağı bildiren sözler. `artiklar`: orada anılan kanun listede yoksa nedeni bilinmiyor demektir: aynı cümlede dayanağı bildiren sözden sonrası (`… dayanılarak ve 5018 sayılı Kanuna uygun olarak
 * hazırlanmıştır`); başlığı yalnız «Dayanak» olan maddenin bütünü, sonraki fıkralarıyla.
 */
function dayanakAraliklari(metin: string, k: string): { araliklar: Aralik[]; artiklar: Aralik[]; /** Maddenin sonu sınırı aştı ve içinde fiil yok. */ kesik: boolean } {
  const oku = (kalip: RegExp): { bas: number; son: number }[] => Array.from(k.matchAll(kalip), (m) => ({ bas: m.index, son: m.index + m[0].length }));
  const fiiller = oku(DAYANMA);
  const sozler = oku(DAYANMA_SOZU);
  const maddeler: { bas: number; son: number; birlesik: boolean; kesik: boolean }[] = [];
  const basliklar = Array.from(metin.matchAll(MADDE_BASLIGI), (m) => m.index);
  let b = 0;
  for (const m of k.matchAll(DAYANAK_MADDESI)) {
    const bas = m.index + m[0].length;
    while (b < basliklar.length && basliklar[b]! < bas) b++;
    const birlesik = BIRLESIK_BASLIK.test(k.slice(Math.max(0, m.index - 5), m.index)) || /^\S+\s?(?:,|ve\s)/u.test(m[0]);
    const son = basliklar[b] ?? metin.length;
    maddeler.push({ bas, son: Math.min(son, bas + DAYANAK_AZAMI), birlesik, kesik: son > bas + DAYANAK_AZAMI });
  }
  const araliklar: Aralik[] = [];
  const artiklar: Aralik[] = [];
  let f = 0;
  let z = 0;
  let kesik = false;
  for (const { bas, son, birlesik, kesik: maddeKesik } of maddeler) {
    while (f < fiiller.length && fiiller[f]!.bas < bas) f++;
    while (z < sozler.length && sozler[z]!.bas < bas) z++;
    const buradakiler: { bas: number; son: number }[] = [];
    for (; f < fiiller.length && fiiller[f]!.bas < son; f++) buradakiler.push(fiiller[f]!);
    for (; z < sozler.length && sozler[z]!.bas < son; z++) if (buradakiler.length === 0 || !buradakiler.some((x) => x.bas <= sozler[z]!.bas && sozler[z]!.bas < x.son)) buradakiler.push(sozler[z]!);
    buradakiler.sort((x, y) => x.bas - y.bas);
    let onceki = bas;
    for (const fiil of buradakiler) {
      // `… aşağıdaki kanunlara dayanılarak hazırlanmıştır: a) …`: liste fiilden sonradır.
      const listeArdinda = /^[a-zçğıöşü]{0,8}\s?:/u.test(k.slice(fiil.son, fiil.son + 12));
      araliklar.push([fikraBasi(metin, onceki, fiil.bas), listeArdinda ? son : fiil.bas]);
      if (birlesik && !listeArdinda) artiklar.push([fiil.bas, fikraSonu(metin, fiil.bas, son)]);
      onceki = fiil.son;
    }
    if (buradakiler.length === 0) {
      araliklar.push([bas, son]);
      kesik ||= maddeKesik;
    }
    if (!birlesik) artiklar.push([bas, son]);
  }
  if (maddeler.length > 0) return { araliklar, artiklar, kesik };
  let onceki = 0;
  for (const { bas, son } of fiiller) {
    const fikra = fikraBasi(metin, onceki, bas);
    if (k.startsWith("yetkiye", bas) || BU_DUZENLEME.test(k.slice(fikra, bas))) {
      araliklar.push([fikra, bas]);
      artiklar.push([bas, Math.max(son, fikraSonu(metin, bas, metin.length))]);
    }
    onceki = son;
  }
  return { araliklar, artiklar, kesik };
}

/** «Saklıdır» diyen cümleler (`… uyulmuş olup … hükümleri saklıdır`: yalnız son parçası). Sıralı ve ayrık. */
function sakliAraliklari(metin: string, k: string): Aralik[] {
  const sonuc: Aralik[] = [];
  for (const m of k.matchAll(SAKLI)) {
    const once = sonuc.at(-1)?.[1] ?? 0;
    const bas = fikraBasi(metin, once, m.index);
    const parca = k.slice(bas, m.index);
    sonuc.push([bas + Math.max(0, parca.lastIndexOf(";") + 1, parca.lastIndexOf(" olup ") + 1), m.index + m[0].length]);
  }
  return sonuc;
}
/** `yer`, sıralı ve ayrık aralıklardan birinin içinde mi? */
function icindeMi(araliklar: readonly Aralik[], yer: number): boolean {
  let a = 0;
  let b = araliklar.length;
  while (a < b) {
    const o = (a + b) >> 1;
    if (araliklar[o]![1] <= yer) a = o + 1;
    else b = o;
  }
  return a < araliklar.length && araliklar[a]![0] <= yer;
}

export type DayanakSonucu = {
  /** Dayanak kanunların numaraları, metindeki sırayla (`["6502"]`). */
  kanunlar: string[];
  /**
   * false: liste eksik olabilir. Dayanak hiç bulunamadı; bulundu ama kanunun numarası okunamadı; ya da dayanak cümlesinde numarasıyla anılan bir kanun listeye girmedi ve nedeni bilinmiyor. Değiştiren kanunun
   * (`7392 sayılı Kanunla değişik`) girmemesinin nedeni bellidir. Dayanağı yalnız KHK ya da Cumhurbaşkanlığı kararnamesi olan düzenlemede liste boş, `anlasildi` true'dur.
   */
  anlasildi: boolean;
};

/** Düzenlemenin dayandığı kanunlar. Önce «Dayanak» maddesi, yoksa «Bu Tebliğ … dayanılarak hazırlanmıştır» sözü okunur; başka maddelerde anılan kanun dayanak değildir. */
export function dayanakOku(metin: string): DayanakSonucu {
  const t = duzle(metin);
  const k = kucult(t);
  const { araliklar, artiklar, kesik } = dayanakAraliklari(t, k);
  if (araliklar.length === 0) return { kanunlar: [], anlasildi: false };
  const sakli = sakliAraliklari(t, k);
  const anmalar = anmalariBul(t, k);
  /** Numarasıyla yazılmış ama okunamamış kanun: `6331 ve 4857 sayılı Kanunlara`, `4857 sayılı Kanundur`. */
  const okunamayan = (): boolean => {
    const okunan = anmalar.map((x): Aralik => [x.bas, x.son]);
    const alan = [...araliklar, ...artiklar].sort((x, y) => x[0] - y[0]);
    let n = 0;
    let uc = 0;
    for (const m of k.matchAll(ATIF)) {
      for (; n < alan.length && alan[n]![0] <= m.index; n++) uc = Math.max(uc, alan[n]![1]);
      if (m.index >= uc || icindeMi(okunan, m.index) || icindeMi(sakli, m.index)) continue;
      const son = m.index + m[0].length;
      BASKA_BELGE.lastIndex = son;
      if (!BASKA_BELGE.test(k) && /^[^.;\d]{0,200}?(?<![a-zçğıöşü])(?:kanun|yasa)(?!\shükmünde)/u.test(k.slice(son, son + 220))) return true;
    }
    return false;
  };
  /** Aralıklar sıralıdır ama kesişebilir (`artiklar` öncekinin ardını okur): her biri kendi yerinden başlar. */
  const icindekiler = function* ([bas, son]: Aralik): Generator<Anma> {
    let a = 0;
    let b = anmalar.length;
    while (a < b) {
      const o = (a + b) >> 1;
      if (anmalar[o]!.bas < bas) a = o + 1;
      else b = o;
    }
    for (; a < anmalar.length && anmalar[a]!.bas < son; a++) yield anmalar[a]!;
  };
  const degistiren = ({ hal, son }: Anma): boolean => {
    const ardi = k.slice(son, son + 320);
    return DEGISTIREN_ARDI.test(ardi) || (hal === "le" && DEGISTIRDI.test(ardi));
  };

  const kanunlar = new Set<string>();
  let baskaDuzenleme = false;
  let numarasiz = false;
  for (const aralik of araliklar) {
    let yer = aralik[0];
    /** Numarasıyla anılmamış «Kanun» sözü: `Elektronik Haberleşme Kanununun`, `Kanunun 48 inci maddesine`. */
    const numarasizAra = (son: number): void => {
      for (const m of t.slice(yer, son).matchAll(KANUN_SOZU)) {
        if (icindeMi(sakli, yer + m.index)) continue;
        // `6102 sayılı … Kanununun 5 inci maddesi ile aynı Kanunun 7 nci maddesine`.
        if (kanunlar.size > 0 && ONCEKI_KANUN.test(k.slice(Math.max(0, yer + m.index - 14), yer + m.index))) continue;
        const cozulen = numarasizCoz(t, k, anmalar, yer + m.index, yer);
        if (cozulen === null) numarasiz = true;
        else kanunlar.add(cozulen);
      }
    };
    for (const anma of icindekiler(aralik)) {
      numarasizAra(anma.bas);
      yer = Math.max(yer, anma.son);
      if (icindeMi(sakli, anma.bas)) continue;
      if (anma.duzenleme.tur !== "kanun") baskaDuzenleme = true;
      else if (!degistiren(anma)) kanunlar.add(anma.duzenleme.no);
    }
    numarasizAra(aralik[1]);
  }
  const artikKanun = artiklar.some((x) => [...icindekiler(x)].some((a) => a.duzenleme.tur === "kanun" && !kanunlar.has(a.duzenleme.no) && !degistiren(a) && !icindeMi(sakli, a.bas)));
  return { kanunlar: [...kanunlar], anlasildi: !kesik && !numarasiz && !artikKanun && (kanunlar.size > 0 || baskaDuzenleme) && !okunamayan() };
}

/** Numarası yazılmamış kanunun (`yer`: «Kanun» sözünün yeri) metnin başka yerindeki numarası: tanım maddesinden ya da aynı adla anıldığı yerden. Bulunamazsa null. */
function numarasizCoz(t: string, k: string, anmalar: readonly Anma[], yer: number, enAz: number): string | null {
  const oncesi = t.slice(Math.max(enAz, yer - 200), yer);
  if (!/\p{Lu}\p{L}*\s(?:(?:ve|ile|Hakkında)\s)?$/u.test(oncesi)) {
    const tanim = KANUN_TANIMI[Symbol.matchAll](t).next().value;
    const tanimli = tanim === undefined ? undefined : anmalar.find((x) => x.bas >= tanim.index && x.bas <= tanim.index + 60);
    return tanimli?.duzenleme.tur === "kanun" ? tanimli.duzenleme.no : null;
  }
  for (const { duzenleme } of anmalar.slice(0, AD_AZAMI_SAYI)) {
    if (duzenleme.tur !== "kanun" || duzenleme.ad === null) continue;
    const ad = kucult(duzenleme.ad);
    const bas = yer + "kanun".length - ad.replace(/u$/u, "").length;
    if (bas >= 0 && k.startsWith(ad, bas)) return duzenleme.no;
  }
  return null;
}

/** `dayanakOku`nun yalnız numaraları. Boş liste «dayanağı yok» demek değildir. */
export const dayanakKanunlari = (metin: string): string[] => dayanakOku(metin).kanunlar;
