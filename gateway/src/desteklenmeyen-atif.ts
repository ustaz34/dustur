// `kunye_dogrula`nın DOĞRULAMADIĞI atıflar (Tur 33): kurul kararı, AİHM, AYM, Uyuşmazlık, istinaf, Sayıştay ve genelge. Ayıklayıcı bunları atıf saymaz; karışık metinde hiç söz edilmezse ajan bütün taslağın
// denetlendiğini sanır. Burada yalnız SAYILIR ve hangi araçla bakılacağı söylenir. Saf modül.
//
// Yanlış alarm da kusurdur. Numara bir kuruma YALNIZ aradaki söz tanınan bağ sözlerinden (ek, tarih, «sayılı», «kararı», «E./K.» …) oluşuyorsa bağlanır; araya başka bir söz (mahkeme, dosya, ihtarname …) girerse
// bağlanmaz ve numara «biçim tanınmadı» sayacında kalır. İstisna listesi yoktur.
//
// İki kademe: bağlanan atıf SAYILIR (kesin). Dilbilgisinin tanımadığı yazım sessiz kalmasın diye, kurumun adıyla aynı cümlede «karar»/«içtihat» geçip o tür sayılmamışsa yalnız «anılıyor olabilir» denir (hafif):
// sayı ve uyarı kodu yoktur.

export type DesteklenmeyenTur = "rekabet" | "reklam" | "kvkk" | "spk" | "rtuk" | "tihek" | "tbb" | "hsk" | "bedk" | "kik" | "btk" | "seddk" | "bddk" | "epdk" | "kdk" | "aihm" | "aym" | "uyusmazlik" | "istinaf" | "sayistay" | "sayistay_kurul" | "genelge";

type Imleyen = { tur: DesteklenmeyenTur; bas: number; son: number };

/** «BAM» ve «BİM» yalnız daire ya da mahkeme sözüyle istinaftır («BİM A.Ş.» şirkettir). */
const BAM_BIM = "(?<!\\p{L})(?:bam|bim)(?!\\p{L})(?=[’']?\\p{L}{0,4}[ ,]{0,2}(?:\\d{1,2}\\. ?)?(?:(?:hukuk|ceza|idari|vergi|dava) ){0,3}(?:daire|hd|cd|mahkeme))";
/** «Sayıştay’ın», «Sayıştay Başkanlığı» ve ardındaki kurul adı. */
const SAYISTAY_ARASI = "(?:[’']?[ıi]n)?(?: başkanlığı(?:[’']?n?[ıi]n)?)?";
const SAYISTAY_KURULU = " (?:temyiz|genel|daireler) kurul";
const KURUM_IMLERI: readonly (readonly [DesteklenmeyenTur, RegExp])[] = [
  ["rekabet", /rekabet (?:kurulu|kurumu)/gu],
  ["reklam", /reklam kurulu/gu],
  ["kvkk", /(?<!\p{L})kvkk(?!\p{L})|(?<!\p{L})kvk kurulu|kişisel verileri(?:n)? koru(?:ma|nması) (?:kurulu|kurumu)/gu],
  ["spk", /(?<!\p{L})spk(?!\p{L})|sermaye piyasası kurulu/gu],
  ["rtuk", /(?<!\p{L})rtük(?!\p{L})|radyo ve televizyon üst kurulu/gu],
  ["tihek", /(?<!\p{L})t[iı]hek(?!\p{L})|insan hakları ve eşitlik kur(?:umu|ulu)/gu],
  ["tbb", /barolar birliği/gu],
  ["hsk", /(?<!\p{L})(?:hsk|hsyk)(?!\p{L})|h[aâ]kimler ve savcılar (?:yüksek )?kurulu/gu],
  ["bedk", /(?<!\p{L})bedk(?!\p{L})|bilgi edinme (?:değerlendirme )?kurulu/gu],
  ["kik", /(?<!\p{L})k[iı]k(?!\p{L})|kamu ihale kur(?:ulu|umu)/gu],
  ["btk", /(?<!\p{L})btk(?!\p{L})|bilgi teknolojileri ve iletişim kur(?:umu|ulu)/gu],
  ["seddk", /(?<!\p{L})seddk(?!\p{L})/gu],
  ["bddk", /(?<!\p{L})bddk(?!\p{L})|bankacılık düzenleme ve denetleme kur(?:umu|ulu)/gu],
  ["epdk", /(?<!\p{L})epdk(?!\p{L})|enerji piyasası düzenleme kur(?:umu|ulu)/gu],
  ["kdk", /kamu denetçiliği/gu],
  ["aihm", /(?<!\p{L})(?:a[iı]hm|ecthr)(?!\p{L})|avrupa insan hakları mahkemesi/gu],
  ["aym", /(?<!\p{L})aym(?!\p{L})|anayasa mahkemesi/gu],
  ["uyusmazlik", /uyuşmazlık mahkemesi/gu],
  ["istinaf", new RegExp(`bölge (?:adliye|idare) mahkemesi|${BAM_BIM}`, "gu")],
  // Temyiz, Genel ve Daireler Kurulu kararları daire kararı aramasında yoktur.
  ["sayistay", new RegExp(`sayıştay(?!${SAYISTAY_ARASI}${SAYISTAY_KURULU})`, "gu")],
  // «5. Daire ve Temyiz Kurulu»: daire atfı yukarıdaki kalıpta da sayılır.
  ["sayistay_kurul", new RegExp(`sayıştay${SAYISTAY_ARASI}(?: \\d{1,2}\\. ?daire(?:si)? ve)?${SAYISTAY_KURULU}(?:u(?:nun)?)?`, "gu")],
];
const REKABET_NO = /(?<![\d/-])\d{2}-\d{1,3}\/\d{1,5}-\d{1,5}(?![\d/])/gu;
const BASVURU_NO = /(?<!\p{L})(?:b\. ?no|başvuru (?:no|numarası))[ .:]{0,4}((?:19|20)\d{2}\/\d{1,7})(?![\d/])/gu;
const YILLI_NO = /(?<![\d/-])(?:19|20)\d{2}\/\d{1,7}(?![\d/-])/gu;
const SAYILI_KARAR = /(?<![\d/.-])\d{1,6} (?:sayılı|no['’]?lu|nolu|numaralı) (?:toplantı |ilke |kurul )?karar(?!name)|(?<!\p{L})(?:karar|toplantı) (?:sayısı|no|numarası)[ .:]{0,4}\d{1,6}(?![\d/])/gu;
const TARIHLI_KARAR = /\d{1,2}[./]\d{1,2}[./](?:19|20)\d{2} tarihli (?:ve )?(?:ilke |toplantı )?karar(?!name)/gu;
const AIHM_NO = /(?<![\d/.-])\d{1,6}\/\d{2}(?![\d/])/gu;
/** Avrupa Konseyi üyeleri (ve eski üye Rusya). Liste kapalıdır: «X/Ankara» dava adı değildir. */
const DEVLETLER = (
  "Almanya|Andorra|Arnavutluk|Avusturya|Azerbaycan|Belçika|Bosna-Hersek|Bosna Hersek|Bulgaristan|Çekya|Çek Cumhuriyeti|Danimarka|Ermenistan|Estonya|Finlandiya|Fransa|Gürcistan|Hırvatistan|Hollanda|İngiltere|Birleşik Krallık|İrlanda|" +
  "İspanya|İsveç|İsviçre|İtalya|İzlanda|Karadağ|Kıbrıs|Kuzey Makedonya|Makedonya|Letonya|Liechtenstein|Litvanya|Lüksemburg|Macaristan|Malta|Moldova|Monako|Norveç|Polonya|Portekiz|Romanya|Rusya|San Marino|Sırbistan|Slovakya|Slovenya|" +
  "Ukrayna|Yunanistan|Türkiye|Turkey"
);
const DEVLET_ADI = new RegExp(`^(?:${DEVLETLER})$`, "u");
/** «Ahmet Yıldırım/Türkiye», «Yılmaz ve Kılıç/Türkiye», «Bărbulescu v. Romanya»: büyük harfle başlayan 1–6 sözcük, ayraç, devlet. Özgün yazımda aranır. */
const AD_SOZU = "\\p{Lu}[\\p{L}.'’-]{0,30}";
const AIHM_DAVA = new RegExp(`(?<![\\p{L}'’.-])(${AD_SOZU}(?: (?:(?:ve|and) )?${AD_SOZU}){0,5})( ?/ ?| vs?\\.? | - )(${DEVLETLER})(?!\\p{L})`, "gu");
/** Dava adının hemen ardındaki başvuru numarası: ad ile numara TEK atıftır. */
const DAVA_NOSU = /(?:[’']\p{L}{1,6})?(?: (?:kararı|davası)\p{L}{0,6})?[ ,]{0,3}(?:\([^()\n]{0,40}\)[ ,]{0,3})?\(?(?:başvuru |b\. ?)?(?:(?:no|numarası)[ .:]{0,4})?(\d{1,6}\/\d{2})(?![\d/])/uy;
const AIHM_BASVURU_NO = /(?<!\p{L})(?:b\. ?no|başvuru (?:no|numarası))[ .:]{0,4}(\d{1,6}\/\d{2})(?![\d/])/gu;
/** AİHM adı yazmadan yalnız «…/Devlet» (adres de olabilir) ancak hemen ardından dava ya da karar deniyorsa dava adıdır. */
const DAVA_SOZU = /^(?:[’']\p{L}{1,6})? (?:kararı|davası)/u;
/** Hafif kademenin izi. «Kararname», «kararlı», «kararlaştırılan» karar değildir. */
const KARAR_IZI = /(?<!\p{L})(?:karar(?!name|lı|sız|laş)\p{L}{0,12}|içtiha[dt]\p{L}{0,12}|ilam(?!lı|sız)\p{L}{0,8}|başvuru (?:no|numarası))/gu;
/** «KVKK uyarınca», «SPK m. 107», «6362 sayılı SPK»: kurum değil kanun anılır. */
const KANUN_ARDI = /^(?:[’']\p{L}{1,6})? ?(?:m\.|md\.|madde|uyarınca|gereği|kapsamında|hüküm|\d{1,3}\. ?madde)/u;
const GENELGE_NO =
  /(?<![\d/.-])(?:\d{1,4}\/)?\d{1,4} (?:sayılı|no['’]?lu|numaralı) (?:(?!kanun|yasa|ve |ile )\p{L}{1,25} ){0,5}genelge|genelge(?:si)? (?:no|numarası|sayısı)[ .:]{0,4}(?:(?:19|20)\d{2}\/)?\d{1,4}(?![\d/])/gu;

/** Kurumun kendi numara biçimi: yalnız o kuruma bağlanır. Girdi Türkçe küçük harftir (`II` → `ıı`). */
const KURUM_NOLARI: readonly (readonly [DesteklenmeyenTur, RegExp])[] = [
  ["spk", /(?<![\p{L}\d/.-])\d{1,3}\/(?:\d{2,4}|\d(?= sayılı))(?![\p{L}\d/-])/gu],
  ["kik", /(?<![\d/.-])(?:19|20)\d{2}\/\p{L}{1,4}\.[ıivx]{1,5}-\d{1,5}(?!\d)/gu],
  ["btk", /(?<![\d/.-])(?:19|20)\d{2}\/\p{L}{1,4}-\p{L}{1,5}\/\d{1,5}(?!\d)/gu],
  ["rtuk", /(?<![\d/.-])(?:19|20)\d{2}\/\d{1,3}-\d{1,3}(?![\d/-])/gu],
];

/** Cümle sınırı: tarihin, sıra sayısının ve kısa kısaltmanın noktası cümle bitirmez. Büyük harf aynı dizginin küçültülmemiş hâlinde aranır. */
const SINIR = /\n(?=[ \n]{0,8}\n| {0,8}(?:[-–•*]|\d{1,2}[.)]) )|[!?;]|(?<=\p{L}{3}|\))\.(?=\s+\p{Lu})/gu;
const BAG_UZAKLIGI = 150;

// --- bağ dilbilgisi ---------------------------------------------------------------------------------------------------

/** Aradaki sözde tarih ve öbür numaralar tek imle geçilir: zincir «2024/1, 2024/2 ve 2024/3 sayılı». */
const TARIH = /\d{1,2}[./]\d{1,2}[./](?:19|20)\d{2}|\d{1,2} (?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık) (?:19|20)\d{2}/gu;
const ZINCIR_NO = /\d{1,6}(?:[./-][\p{L}\d]{1,8}){1,4}/gu;
/** Kurum adının bitişik eki («kurulu|nun») ve kesme imli ek («SPK|'nın»). */
const BITISIK_EK = /^\p{L}{1,8}(?!\p{L})/u;
const KESMELI_EK = /[’']\p{L}{1,8}(?!\p{L})/gu;
const SOZ = /§|\p{L}+|\d+|\S/gu;

/** Numaradan önce de sonra da durabilen sözler. */
const ORTAK_SOZ = /^(?:say(?:ı|ılı|ısı)|no|nolu|lu|numara(?:lı|sı)?|tarih(?:i|li)?|gün|günlü|ve|ile|veya|e|k|esas|ilke|toplantı(?:sı)?|§|[().'’"“”«»])$/u;
/** Yalnız kurum adı ile numara ARASINDA: «Kurulunun … kararında, B. No:». Numara önce yazılınca bunlar önceki atfı kapatan sözlerdir. */
const SONRA_SOZ = /^(?:karar(?!name)\p{L}{0,10}|başvuru\p{L}{0,6}|bülten\p{L}{0,4}|tarih\p{L}{0,6}|toplantı\p{L}{0,6}|b|kurul(?:u|unun)?|kurum(?:u|unun)?|üst|büyük|[,:-])$/u;
/** Daire, bölüm ve genel kurul sözleri: yalnız mahkemelerin ve Sayıştayın numarasında. */
const DAIRE_SOZU = /^(?:genel|bölüm(?:ü|ünün)?|birinci|ikinci|daire(?:si|sinin|leri)?|hukuk|ceza|idari|vergi|dava|temyiz|hd|cd|mahkemesi(?:nin)?|bireysel)$/u;
const DAIRELILER: ReadonlySet<DesteklenmeyenTur> = new Set(["istinaf", "sayistay", "sayistay_kurul", "aym", "uyusmazlik", "aihm"]);

const NUMARA_SIFATI = /^(?:sayılı|nolu|lu|numaralı|tarihli|günlü)$/u;

/** `ara`: imleyenle numara arasındaki söz. `once`: numara imleyenden önce yazılı. */
function bagliMi(ara: string, tur: DesteklenmeyenTur, once: boolean): boolean {
  if (ara.length > BAG_UZAKLIGI) return false;
  const govde = (once ? ara : ara.replace(BITISIK_EK, " ")).replace(TARIH, " tarih ").replace(ZINCIR_NO, " § ").replace(KESMELI_EK, " ");
  const sozler: string[] = govde.match(SOZ) ?? [];
  // Önce yazılan numara ancak «sayılı/tarihli … <kurum>» biçiminde bağlanır: «2021/2 K. ve Rekabet Kurulu» önceki atfın numarasıdır.
  if (once) {
    const son = sozler.findLastIndex((x) => NUMARA_SIFATI.test(x));
    if (son < 0 || sozler.indexOf("ve", son) >= 0) return false;
  }
  let zincir = false;
  let kapandi = false;
  for (const [i, x] of sozler.entries()) {
    if (x === "§") {
      if (kapandi) return false; // «… 2024/1 sayılı kararı ve 2022/5»: atıf kapandı, sonraki numara başkasınındır
      zincir = true;
    } else if (x.startsWith("karar") && zincir) kapandi = true;
    if (/^\d+$/u.test(x)) {
      const sonraki = sozler[i + 1];
      if (!(sonraki === "sayılı" || sonraki === "ve" || sonraki === "," || (sonraki === "." && DAIRELILER.has(tur)))) return false;
      continue;
    }
    if (!(ORTAK_SOZ.test(x) || (!once && SONRA_SOZ.test(x)) || (DAIRELILER.has(tur) && DAIRE_SOZU.test(x)))) return false;
  }
  return !kapandi; // «2018/10 sayılı ilke kararı ve 2019/81165 başvuru numaralı AYM kararı»
}

/** Numara karar numarasıdır (`K.`): aynı imleyenin esasıyla birlikte tek atıftır. */
const KARAR_ONCESI = /(?<!\p{L})(?:k\.|karar(?: no| sayısı)?)[ :.]{0,3}$/u;
const KARAR_SONRASI = /^ ?k\./u;

/** İkili arama: `dizi` artandır, `[bas, son)` içinde bir öge var mı? */
function arada(dizi: readonly number[], bas: number, son: number): boolean {
  let [alt, ust] = [0, dizi.length];
  while (alt < ust) {
    const orta = (alt + ust) >> 1;
    if (dizi[orta]! < bas) alt = orta + 1;
    else ust = orta;
  }
  return alt < dizi.length && dizi[alt]! < son;
}

export type Desteklenmeyen = {
  /** Tür → metindeki farklı atıf sayısı; sıra ilk geçişin değil `KURUM_IMLERI`ninkidir. */
  turler: ReadonlyMap<DesteklenmeyenTur, number>;
  /** Bu atıflara ait `YYYY/N` numaraları: «biçim tanınmadı» sayacından düşülür. */
  numaralar: ReadonlySet<string>;
  /** Hafif kademe: `turler`de olmayan, kararı anılıyor olabilecek türler. */
  anilan: readonly DesteklenmeyenTur[];
};

/** `atifNumaralari`: ayıklanan Yargıtay/Danıştay atıflarının esas ve karar numaraları; bunlar sayılmaz. */
export function desteklenmeyenAtiflar(metin: string, atifNumaralari: ReadonlySet<string> = new Set()): Desteklenmeyen {
  // Ayrık «I»+U+0307 küçülünce kısalır: önce birleştirilir (NFC), bütün yerler aynı dizgeden hesaplanır.
  const bosluklu = metin.normalize("NFC").replace(/[^\S\n]/gu, " ");
  // Tek satır sonu cümleyi bölmez (boş satır böler): imler satır sonunu boşluk görür. Küçültme uzunluğu değiştirmez.
  const ozgun = bosluklu.replaceAll("\n", " ");
  const t = ozgun.toLocaleLowerCase("tr");
  const sinirlar = [...bosluklu.matchAll(SINIR)].map((x) => x.index);

  const imleyenler: Imleyen[] = KURUM_IMLERI.flatMap(([tur, kalip]) => [...t.matchAll(kalip)].map((x) => ({ tur, bas: x.index, son: x.index + x[0].length }))).sort((a, b) => a.bas - b.bas);

  const sonaGore = [...imleyenler].sort((a, b) => a.son - b.son);
  /** `[bas, son)` numarasının sahibi: aynı cümlede önündeki ya da ardındaki en yakın imleyen, aradaki söz bağ dilbilgisine uyuyorsa. */
  const sahibi = (bas: number, son: number): Imleyen | null => {
    let [alt, ust] = [0, sonaGore.length];
    while (alt < ust) {
      const orta = (alt + ust) >> 1;
      if (sonaGore[orta]!.son <= bas) alt = orta + 1;
      else ust = orta;
    }
    const once = sonaGore[alt - 1];
    if (once !== undefined && bas - once.son <= BAG_UZAKLIGI && !arada(sinirlar, once.son, bas) && bagliMi(t.slice(once.son, bas), once.tur, false)) return once;
    const sonra = sonaGore.slice(alt, alt + 8).find((i) => i.bas >= son);
    return sonra !== undefined && sonra.bas - son <= BAG_UZAKLIGI && !arada(sinirlar, son, sonra.bas) && bagliMi(t.slice(son, sonra.bas), sonra.tur, true) ? sonra : null;
  };

  /** Numarasından türü belli olanlar: tür → farklı yazımlar. */
  const kendinden = new Map<DesteklenmeyenTur, Set<string>>();
  /** İmleyene bağlananlar: imleyen → esas ve karar yazımları. */
  const bagli = new Map<Imleyen, { esas: Set<string>; karar: Set<string> }>();
  const gorulen = new Set<string>();
  const numaralar = new Set<string>();
  const alinan: (readonly [number, number])[] = [];
  const alinmis = (bas: number, son: number): boolean => alinan.some(([b, s]) => bas < s && son > b);
  const numaraAl = (yazi: string): void => {
    for (const x of yazi.matchAll(YILLI_NO)) numaralar.add(x[0]);
  };
  const kendindenEkle = (tur: DesteklenmeyenTur, x: RegExpExecArray): void => {
    alinan.push([x.index, x.index + x[0].length]);
    numaraAl(x[0]);
    (kendinden.get(tur) ?? kendinden.set(tur, new Set()).get(tur)!).add(x[1] ?? x[0]);
  };
  for (const x of t.matchAll(REKABET_NO)) kendindenEkle("rekabet", x);
  for (const x of t.matchAll(BASVURU_NO)) if (!atifNumaralari.has(x[1]!)) kendindenEkle("aym", x);
  for (const x of t.matchAll(GENELGE_NO)) kendindenEkle("genelge", x);

  const aihmNolari = new Set<string>();
  const izler = [...t.matchAll(KARAR_IZI)].map((x) => x.index);
  /** Aynı cümlede, `[bas, son)`in en çok `BAG_UZAKLIGI` ötesinde bir karar izi var mı? */
  const izVar = (bas: number, son: number): boolean => {
    const ara = (dizi: readonly number[], x: number): number => {
      let [alt, ust] = [0, dizi.length];
      while (alt < ust) {
        const orta = (alt + ust) >> 1;
        if (dizi[orta]! < x) alt = orta + 1;
        else ust = orta;
      }
      return alt;
    };
    const k = ara(sinirlar, bas);
    const [ilk, sonSinir] = [Math.max(bas - BAG_UZAKLIGI, (sinirlar[k - 1] ?? -1) + 1), Math.min(son + BAG_UZAKLIGI, sinirlar[ara(sinirlar, son)] ?? t.length)];
    return arada(izler, ilk, sonSinir);
  };

  /** Dava adı → yanında numarası var mı. */
  const davalar = new Map<string, boolean>();
  const aihmBaslari = imleyenler.flatMap((i) => (i.tur === "aihm" ? [i.bas] : []));
  const aihmAnilir = (bas: number, son: number): boolean => arada(aihmBaslari, bas - BAG_UZAKLIGI, son + BAG_UZAKLIGI);
  for (const x of ozgun.matchAll(AIHM_DAVA)) {
    const [hepsi, ad, ayrac, devlet] = x as unknown as [string, string, string, string];
    const [bas, son] = [x.index, x.index + hepsi.length];
    const sozler = ad.split(" ");
    if (sozler.every((s) => DEVLET_ADI.test(s))) continue; // «Yunanistan/Türkiye ilişkileri»
    DAVA_NOSU.lastIndex = son;
    const no = DAVA_NOSU.exec(t)?.[1];
    const kendiBasina = ayrac.trim().startsWith("v") || (ayrac.includes("/") && (no !== undefined || DAVA_SOZU.test(t.slice(son, son + 16))));
    if (!(kendiBasina || aihmAnilir(bas, son))) continue;
    const anahtar = `${sozler.at(-1)}/${devlet}`.toLocaleLowerCase("tr");
    davalar.set(anahtar, davalar.get(anahtar) === true || no !== undefined);
    if (no !== undefined) aihmNolari.add(no);
  }
  // `345/24` poliçe ya da hakem heyeti başvurusu da olabilir: metin AİHM'i ya da bir AİHM davasını anıyorsa sayılır.
  if (aihmBaslari.length > 0 || davalar.size > 0) for (const x of t.matchAll(AIHM_BASVURU_NO)) aihmNolari.add(x[1]!);

  const bagla = (kalip: RegExp, uyar: (i: Imleyen) => boolean, yalnizBos = false): void => {
    for (const x of t.matchAll(kalip)) {
      const [bas, son] = [x.index, x.index + x[0].length];
      if (atifNumaralari.has(x[0]) || alinmis(bas, son)) continue;
      const i = sahibi(bas, son);
      if (i === null || !uyar(i) || (yalnizBos && bagli.has(i))) continue;
      numaraAl(x[0]);
      if (kalip === AIHM_NO) {
        aihmNolari.add(x[0]);
        continue;
      }
      const anahtar = `${i.tur}|${x[0]}`;
      if (gorulen.has(anahtar)) continue;
      gorulen.add(anahtar);
      const grup = bagli.get(i) ?? bagli.set(i, { esas: new Set(), karar: new Set() }).get(i)!;
      (KARAR_ONCESI.test(t.slice(Math.max(0, bas - 16), bas)) || KARAR_SONRASI.test(t.slice(son, son + 4)) ? grup.karar : grup.esas).add(x[0]);
    }
  };
  for (const [tur, kalip] of KURUM_NOLARI) bagla(kalip, (i) => i.tur === tur);
  bagla(YILLI_NO, () => true);
  bagla(AIHM_NO, (i) => i.tur === "aihm");
  bagla(SAYILI_KARAR, () => true);
  bagla(TARIHLI_KARAR, () => true, true);

  const sayilar = new Map<DesteklenmeyenTur, number>();
  const ekle = (tur: DesteklenmeyenTur, n: number): void => void sayilar.set(tur, (sayilar.get(tur) ?? 0) + n);
  for (const [tur, yazimlar] of kendinden) ekle(tur, yazimlar.size);
  for (const [i, { esas, karar }] of bagli) ekle(i.tur, Math.max(esas.size, karar.size));
  const aihm = aihmNolari.size + [...davalar.values()].filter((numarali) => !numarali).length;
  if (aihm > 0) ekle("aihm", aihm);
  const anilanlar = new Set<DesteklenmeyenTur>();
  for (const { tur, bas, son } of imleyenler) {
    if (sayilar.has(tur) || anilanlar.has(tur)) continue;
    if ((tur === "kvkk" || tur === "spk") && (KANUN_ARDI.test(t.slice(son, son + 24)) || t.slice(Math.max(0, bas - 7), bas) === "sayılı ")) continue;
    if (izVar(bas, son)) anilanlar.add(tur);
  }
  const sira = [...new Set([...KURUM_IMLERI.map(([tur]) => tur), "genelge" as const])];
  return { turler: new Map(sira.flatMap((tur) => (sayilar.has(tur) ? [[tur, sayilar.get(tur)!] as const] : []))), numaralar, anilan: sira.filter((tur) => anilanlar.has(tur)) };
}

const TUR_ADLARI: Readonly<Record<DesteklenmeyenTur, string>> = {
  rekabet: "Rekabet Kurulu kararı", reklam: "Reklam Kurulu kararı", kvkk: "KVKK Kurulu kararı", spk: "SPK kararı", rtuk: "RTÜK kararı", tihek: "TİHEK kararı", tbb: "Barolar Birliği kararı", hsk: "HSK kararı",
  bedk: "Bilgi Edinme Kurulu kararı", kik: "Kamu İhale Kurulu kararı", btk: "BTK kararı", seddk: "SEDDK kararı", bddk: "BDDK kararı", epdk: "EPDK kararı", kdk: "Kamu Denetçiliği kararı", aihm: "AİHM kararı",
  aym: "Anayasa Mahkemesi kararı", uyusmazlik: "Uyuşmazlık Mahkemesi kararı", istinaf: "istinaf kararı", sayistay: "Sayıştay kararı", sayistay_kurul: "Sayıştay kurul kararı", genelge: "genelge",
};

/**
 * Hangi araçla bakılır. `kapali`: manifestin kapalı kaynakları; kurum açılınca listeden çıkar ve araç kendiliğinden önerilir. BDDK, EPDK ve Kamu Denetçiliği için kaynak hiç yoktur; AİHM kaynağı açıksa `karar_ara` önerilir.
 */
function araci(tur: DesteklenmeyenTur, uyusmazlikAcik: boolean, kapali: ReadonlySet<string>, aihmAcik: boolean): string {
  const YOK = "bu araçlarda yok, kurumun kendi sitesinden denetleyin";
  if (kapali.has(tur)) return YOK;
  switch (tur) {
    case "aym":
      return 'karar_ara, mahkeme_duzeyi: ["anayasa"]';
    case "istinaf":
      return 'karar_ara, mahkeme_duzeyi: ["istinaf"]';
    case "uyusmazlik":
      return uyusmazlikAcik ? 'karar_ara, mahkeme_duzeyi: ["uyusmazlik"]' : "bu araçlarda aranmaz";
    case "aihm":
      return aihmAcik ? 'karar_ara, mahkeme_duzeyi: ["aihm"]' : "bu araçlarda yok, HUDOC'tan denetleyin";
    case "bddk":
    case "epdk":
    case "kdk":
    case "sayistay_kurul":
      return YOK;
    case "sayistay":
      return "kurum_karari_ara, kurum: sayistay; karar numarasıyla aranmaz: ilam numarasıyla («İlam No: 409») ya da konu sözüyle arayın";
    case "genelge":
      return 'Adalet Bakanlığı genelgesi kurum_karari_ara (kurum: cigm, higm); Cumhurbaşkanlığı genelgesi mevzuat_ara (tur: "genelge"); öbür kurumların genelgesi kurumun kendi sitesinde';
    default:
      return `kurum_karari_ara, kurum: ${tur}`;
  }
}

/** Yanıtın notu; söylenecek bir şey yoksa `null`. Kesin kademenin sayısı alt sınırdır (tanınmayan yazım sayılmaz); hafif kademede sayı yazılmaz. */
export function desteklenmeyenNotu({ turler, anilan }: Desteklenmeyen, uyusmazlikAcik: boolean, kapali: ReadonlySet<string>, aihmAcik = false): string | null {
  const adlar = anilan.map((tur) => TUR_ADLARI[tur].replace(/ kararı$/u, ""));
  const hafif = anilan.length === 0 ? null : `${adlar.join(", ")} kararı anılıyor olabilir; kunye_dogrula bunları denetlemez: ${anilan.map((tur, i) => `${adlar[i]}: ${araci(tur, uyusmazlikAcik, kapali, aihmAcik)}`).join("; ")}`;
  if (turler.size === 0) return hafif === null ? null : `metinde ${hafif}`;
  const toplam = [...turler.values()].reduce((a, b) => a + b, 0);
  const liste = [...turler].map(([tur, n]) => `${n} ${TUR_ADLARI[tur]} (${araci(tur, uyusmazlikAcik, kapali, aihmAcik)})`).join("; ");
  return `metinde kunye_dogrula'nın doğrulamadığı en az ${toplam} atıf var, sonuçlarda yoklar: ${liste}. Doğrulanmamış sayın; bu, «yok» demek değildir${hafif === null ? "" : `. Ayrıca ${hafif}`}`;
}
