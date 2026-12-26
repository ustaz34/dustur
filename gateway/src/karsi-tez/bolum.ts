// Kararın bölgeleri ve konunun hangisinde geçtiği (`konu_yeri`). Saf: ağ, depo ve saat yok; metin günlüğe yazılmaz.
//
// Neden: konu süzgecinden geçen karar «konuyla ilgili» demek değildir (`suzgec.ts`) ve denenen hiçbir işaret ilgisizi güvenle elemedi (docs/olcum/2026-12-25-karsi-gorus-ilgi-isaretleri.md). Karar elenmez;
// yanına metinden doğrulanabilen bir bilgi yazılır: konunun sözleri mahkemenin kendi gerekçesinde ya da hükmünde bir arada geçiyor mu? Bu, kararın konuyu çözdüğünü göstermez.
//
// Yanlışların ağırlığı eşit değildir: tarafın iddiasını ya da alt mahkemenin gerekçesini mahkemenin görüşü diye göstermek, etiket yazmamaktan kötüdür. `degerlendirme` bu yüzden yalnız olumlu kanıtla verilir;
// kimin sözü olduğu okunamayan yer ne değerlendirmedir ne onun dışı (`belirsiz`).
//
// Yol: (1) bölümler başlıklardan okunur, (2) uzun alıntılar ayrılır, (3) kalan metin cümlelere ve yan cümlelere bölünür. Türkçede yüklem sondadır: yan cümlenin kimin sözü olduğunu sonundaki yüklem söyler
// («… ileri sürmüştür», «… karar verilmiş ise de», «… doğru görülmemiştir»).

export { ele } from "./ele"; // aynı ayrı modülde yüklenir (`konu-yeri.ts`)
import type { KonuYeri } from "../tipler";
import { trKucuk } from "../turkce";

/** `bilinmiyor`: kimin sözü olduğu okunamayan yer. */
export type Bolge = "kunye" | "ozet" | "taraf" | "aktarim" | "mevzuat" | "karsi_oy" | "degerlendirme" | "hukum" | "bilinmiyor";
/** `cumle`: aynı cümlenin parçaları aynı sayıyı taşır. */
export type Parca = { bolge: Bolge; metin: string; cumle: number };

// --- başlıklar (küçük harfli yazımda) ------------------------------------------------------------------------------------

/** Okunan bölüm. `once`: mahkemenin sözünün başladığı yerden önceki başlıksız metin; `govde`: ondan sonraki başlıksız metin; `gerekce`: gerekçe başlığının altı; `sonrasi`: hükümden sonraki metin. */
type Bolum = "once" | "govde" | "gerekce" | "hukum" | "ozet" | "taraf" | "aktarim" | "mevzuat" | "karsi_oy" | "sonrasi";

const BASLIK_AZAMI = 80;
/** Bundan kısa değer («DAVA TÜRÜ : Alacak») künye satırıdır: başlık yalnız kendi satırını etiketler. */
const KISA_DEGER = 160;
const NUMARA = /^(?:\(?(?:([ivxı]{1,5})|\d{1,2}|[a-hç])\s?[.)-]+\s*)+/u;
const KARSI_OY = /^(?:\(?(?:x{1,3}|m|muhalif)\)?\s*-?\s*)?(?:karşı ?oy|karşı (?:düşünce|görüş)|muhalefet(?: şerhi| gerekçesi| düşüncesi| nedeni)?$|muhalefet şerhi|ayrışık (?:oy|görüş)|azlık (?:oyu|görüşü)|azınlık (?:oyu|görüşü)|(?:ek|farklı|değişik|ayrık) gerekçe)/u;
/** Alt mahkemenin bölümü: içindeki «Gerekçe ve Sonuç» da onundur. */
const ALT_BASLIK = /^(?:ilk derece|istinaf(?! (?:sebep|neden))|bölge (?:idare|adliye)|yerel mahkeme|mahkeme kararı|mahkemece|özel daire|direnme kararı(?! ?nın temyizi)|bozma|uyuşmazlık hakem|itiraz(?:$| hakem| yoluna)|yargılama süreci|hukuk[iî] süreç|daire kararının özeti)/u;
/** İlk tutan geçerlidir. */
const BASLIKLAR: readonly (readonly [Bolum, RegExp])[] = [
  ["ozet", /^(?:dava türü|davanın konusu|dava[ _]konusu|istemin[ _]konusu|suç(?:lar)?(?:\s|$)|dava$|dava ve hukuk[iî] nitelendirme|uyuşmazlığın konusu|uyuşmazlık konusu)/u],
  [
    "taraf",
    /^(?:cevap|başvuru(?:cu|cunun|cuların|ranın)(?: \p{L}+)* (?:iddia|görüş|beyan)\p{L}*|bakanlık görüşü|itirazın gerekçesi|iptal (?:isteminin|talebinin) gerekçesi|davacı(?:nın|ların|lar)?(?: (?:iddia|istem|cevab|talebi)\p{L}*| vekilinin temyiz\p{L}*)?(?: özeti)?$|davacı isteminin|davalı(?:nın|ların|lar)?(?: (?:savunma|cevab)\p{L}*)?(?: özeti)?$|davalı cevabının|iddia|savunma|şüpheli savunması|istemin özeti|temyiz (?:sebep|neden|istem)|istinaf (?:sebep|neden)|temyiz edenin iddia|temyiz edenlerin iddia|temyiz_edenin|karşı[ _]tarafın[ _]savunma|temyiz yoluna başvuran|düşüncesi|tebliğname|istem$|direnme kararının temyizi)/u,
  ],
  ["aktarim", /^(?:olay ve olgular|maddi olay|dava süreci|deliller$|temyiz$)/u],
  ["mevzuat", /^(?:ilgili|uygulanacak) (?:mevzuat|hukuk)/u],
  ["hukum", /^(?:sonuç|hüküm(?: fıkrası)?$|karar sonucu$)/u],
  ["gerekce", /^(?:gerekçe|değerlendirme|inceleme(?! konusu)|hukuk[iî] (?:nitelendirme|değerlendirme)|esas(?:ın)? (?:yönünden|incelen)|uyuşmazlık|ön sorun|temyizin kapsamına göre)/u],
  ["govde", /^(?:karar$|yargıtay ?(?:kararı|ilamı)$|danıştay ?kararı$|(?:hukuk|ceza) genel kurulu kararı)/u],
];
const KUNYE = /^(?:t\.c\.|esas no|karar no|karar tarihi|temyiz eden|karşı taraf|vekil|mahkemesi|incelenen kararın|inceleme konusu|tarihi?|sayısı|kararı veren|yargıtay dairesi|dava tarihi|hüküm\/karar)/u;
/** Mahkemenin kendi sözü buradan sonra başlar. */
const GOVDE_BASI = /gereği(?:nin)? (?:görüşülüp,? ?|konuşulup,? ?|görüşülerek,? ?)?(?:düşünüldü|görüşüldü)|işin gereği (?:görüş|düşün)\p{L}*|dosya görüşüldü|dosya incelen(?:di|erek|ip)(?:[^.:;\n]{0,60}gereği(?:nin)? (?:görüşülüp,? ?|konuşulup,? ?)?(?:düşünüldü|görüşüldü))?/gu;
/** Kararın son sözü: ardından gelen metin mahkemenin değildir (karşı oy, imzalar). */
const SON_SOZ = /oy ?(?:birliği|çokluğu)[^.]{0,80}karar veril(?:di|miştir)/u;
const KARSI_OY_SOZU = /karşı ?oy|k a r ş ı\s+o y|muhalefet|katılmıyor|karşı düşünce|(?:farklı|değişik|ek) gerekçe|azınlık/u;

type Baslik = { bolum: Bolum; ust: boolean; alt: boolean; numarali: boolean; kunyeHukmu: boolean };
/** «K A R Ş I  O Y» gibi aralıklı yazım birleşir; tırnak, tire ve sondaki noktalama atılır. */
function baslikOku(yazim: string): Baslik | null {
  const yalin = yazim.replace(/^"içtihat metni"/u, "").replace(/^[\s"“”'_*–-]+|[\s"“”'_*:;.,–-]+$/gu, "");
  const numara = NUMARA.exec(yalin);
  const adi = yalin.slice(numara?.[0].length ?? 0).replace(/^[\s"“”'_*–-]+/u, "");
  const ad = /^(?:\p{L} ){3,}\p{L}$/u.test(adi) ? adi.replaceAll(" ", "") : adi;
  const ek = { ust: numara?.[1] !== undefined, numarali: numara !== null, kunyeHukmu: numara === null && ad.startsWith("hüküm") };
  if (KARSI_OY.test(ad) || KARSI_OY.test(yalin)) return { bolum: "karsi_oy", alt: false, ...ek };
  if (ALT_BASLIK.test(ad)) return { bolum: "aktarim", alt: true, ...ek };
  const bolum = BASLIKLAR.find(([, kalip]) => kalip.test(ad))?.[0];
  if (bolum === undefined) return null;
  // Yeni biçimde «VI. KARAR» hükümdür; numarasız «KARAR» başlıksız gövdenin başıdır.
  return { bolum: bolum === "govde" && ek.ust ? "hukum" : bolum, alt: false, ...ek };
}

/** Küçük harfli yazım; boşlukların hepsi " ". Karakterlerin yeri değişmez: kalıbın bulduğu yer metinde de aynı yerdir. */
function kucult(metin: string): string {
  const kucuk = trKucuk(metin);
  return (kucuk.length === metin.length ? kucuk : [...metin].map((c) => (trKucuk(c).length === c.length ? trKucuk(c) : c)).join("")).replace(/\s/gu, " ");
}

// --- cümle sonu ------------------------------------------------------------------------------------------------------------

/** Noktası cümle bitirmeyen kısaltmalar (küçük harfle). Tek harf, sayı ve büyük harfle başlayan en çok beş harfli söz («Şti.», «San.») burada aranmaz, `cumleSonuMu` onları kendi tanır. */
const KISALTMALAR = new Set("md mad fık vb vs vd bkz sh sy yy krş çev sk nolu tel fax blv cad sok mah apt inş yön yrd doç prof av dr müh sok no nr hd cd hgk cgk ybgk".split(" "));

/** Harf ya da rakam mı? (Her nokta için birkaç kez sorulur; düzenli ifadeden ucuzdur.) */
const harfMi = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c.toLowerCase() !== c.toUpperCase();

/**
 * `metin[i]` noktası cümleyi bitiriyor mu? Türk kararında noktanın çoğu cümle sonu değildir: adsızlaştırma («...»), tarih, binlik ayırıcı, sıra sayısı, kısaltma, baş harf. Bitirmesi için önünde olağan bir söz,
 * ardında yeni cümle başı olmalıdır.
 */
function cumleSonuMu(metin: string, i: number): boolean {
  let a = i;
  while (a > 0 && i - a < 24 && harfMi(metin[a - 1]!)) a--;
  const soz = metin.slice(a, i);
  // Önünde söz yoksa («...», «… .») nokta ancak kapanan ayraç ya da tırnaktan sonra cümle bitirir.
  if (soz === "") return /[)"”»'’]/u.test(metin[i - 1] ?? "") && /^\s+[\p{Lu}\d"“(]/u.test(metin.slice(i + 1, i + 8));
  if (soz.length === 1 || /\d/u.test(soz) || (soz.length <= 5 && /^\p{Lu}\p{Ll}*$/u.test(soz)) || KISALTMALAR.has(trKucuk(soz))) return false;
  // Boşluksuz bitişik cümle («verilmiştir.Mahkemece») de ayrılır.
  return /^[)"”»'’]*(?:\s*(?:[\p{Lu}"“«(]|[-–]\s*\p{Lu}|\d{1,2}\s?[-.)])|\s*$|\s+\d)/u.test(metin.slice(i + 1, i + 12));
}

/** Satır sonu cümle ya da başlık satırı sonu taşıyor mu? Taşımayan satır sonrakiyle birleşir. */
function satirBitti(satir: string): boolean {
  const son = satir.trimEnd().replace(/[)"”»'’]+$/u, "");
  if (/[:;!?]$/u.test(son)) return true;
  return son.endsWith(".") && !son.endsWith("..") && cumleSonuMu(son, son.length - 1);
}

// --- alıntılar -------------------------------------------------------------------------------------------------------------

/** Bundan kısa tırnaklı söz bir terimdir («ihbar tazminatı»), alıntı değil. */
const ALINTI_ASGARI = 60;
/** Kapanışı bu kadar uzakta bulunmayan açılış alıntı sayılmaz: kapanmamış tırnak kararın kalanını yutmasın. */
const ALINTI_AZAMI = 12_000;
const TIRNAK = /(?<ac>(?:''|["“«„])(?=[\p{L}\d(.…])|\((?=\.{2,}|…))|(?<kapa>''|["”»]|(?<=\.{2}|…)\))/gu;

/** Uzun alıntıların yerleri `[baş, son)`, sırayla. Alıntının içindeki nokta cümleyi, satır başı bölümü değiştirmez. */
function alintilar(metin: string): [number, number][] {
  const cikti: [number, number][] = [];
  let acik: { yer: number; ayrac: boolean } | null = null;
  for (const m of metin.matchAll(TIRNAK)) {
    const isaret = m[0];
    const onceki = metin[m.index - 1] ?? " ";
    // Düz tırnak iki işe de yarar: önünde boşluk ya da ayraç varsa açılıştır.
    const acar = m.groups!.ac !== undefined && ((isaret !== '"' && isaret !== "''") || /[\s([:;,]/u.test(onceki));
    if (acik === null || m.index - acik.yer > ALINTI_AZAMI) acik = acar ? { yer: m.index, ayrac: isaret === "(" } : null;
    else if (!acar && acik.ayrac === (isaret === ")")) {
      const son = m.index + isaret.length;
      if (son - acik.yer >= ALINTI_ASGARI) cikti.push([acik.yer, son]);
      acik = null;
    } else if (acar && !acik.ayrac) acik = { yer: m.index, ayrac: isaret === "(" }; // öncekinin kapanışı yazılmamış
  }
  return cikti;
}
/** Kanun metninin ardından gelen sunuş sözü («hükmünü içermektedir») en çok bu uzunluktadır; daha uzunu mahkemenin sözüdür. */
const SUNUS_AZAMI = 80;
const KANUN_SOZU = /madde|kanun|yönetmeli|tüzü|fıkra|bend|tebliğ|anayasa|sözleşmesi|hükmü/u;

// --- yan cümlenin sahibi -----------------------------------------------------------------------------------------------------

/** Anlatı kipi: olmuş ya da süren olay («-mıştır», «-makta»). Geniş zaman, gereklilik ve ad yüklemi («-ır», «-malıdır», «-dır») mahkemenin kendi yargısıdır. */
const ANLATI = String.raw`(?:m[ıiuü]ş(?:t[ıiuü]r)?(?:l[ae]r(?:d[ıi]r)?)?|m[ıiuü]şl[ae]rd[ıi]r|m[ae]kt[ae](?:d[ıi]r)?(?:l[ae]r)?|[dt][ıiuü](?:l[ae]r)?)`;
const ANLATI_SONU = new RegExp(`${ANLATI}$`, "u");
const sonda = (fiiller: string): RegExp => new RegExp(String.raw`(?:^|[^\p{L}])(?:${fiiller})(?:m[ae])?${ANLATI}$`, "u");
/** Tarafın sözünü ya da işlemini anlatan yüklem. */
const TARAF_YUKLEMI = sonda(
  String.raw`(?:ileri|öne) sür(?:ül)?|iddia(?:sında| et| ed| olun)\p{L}{0,8}?|talep(?:te| et| ed| olun)\p{L}{0,8}?|iste(?:n|nil)?|(?:iste[mk]|istemin|isteğin|talebin|iddiasın|beyanın|itirazın|savunmasın)\p{L}{0,3} bulun(?:ul)?|savun(?:ul)?|dile|beyan (?:et|edil)|dava (?:et|aç|açıl)|davas\p{L}{1,3} (?:aç|açıl)|temyiz (?:et|edil|olun)|istinaf (?:et|edil)|(?:yoluna |yasa yoluna |kanun yoluna )?başvur(?:ul)?|itiraz (?:et|edil)|ıslah et|şik[aâ]yet(?:çi ol| et)|dile getir(?:il)?|yükselt|artır|cevap ver|savunma yap`,
);
/** Tarafın da mahkemenin de yüklemi olabilen anlatım: ancak öznesi okunuyorsa kime ait olduğu bellidir. */
const ANLATIM_YUKLEMI = sonda(String.raw`belirt(?:il)?|bildir(?:il)?|açıkla(?:n)?|ifade (?:et|edil)|değinil|denil|den|işaret (?:et|edil)|tespit (?:et|edil)|kabul (?:et|edil|olun)|vurgula(?:n)?`);
/** Verilmiş kararı ve dosyanın geçmişini anlatan yüklem. */
const ALT_YUKLEMI = sonda(
  String.raw`karar(?:ı)? ver(?:il)?|hüküm (?:kur(?:ul)?|ver(?:il)?|altına al(?:ın)?|tesis edil)|hükmet|hükmed(?:il)?|hükmolun|red(?:det|ded|dedil|dolun)|boz(?:ul)?|ona(?:n)?|kaldır(?:ıl)?|cezalandır(?:ıl)?|diren(?:il)?|uyul|iade (?:et|edil)|gönder(?:il)?|geri çevir(?:il)?|sonuçlandır(?:ıl)?|kesinleş|tebliğ (?:et|edil)|mahk[uû]m (?:et|edil)|beraat et(?:tiril)?|düzelt(?:il)?|yargılama yap(?:ıl)?|(?:gerekçesiyle|nedeniyle|sebebiyle) \p{L}{1,14}`,
);
const TARAF_OZNESI = /(?<!\p{L})(?:davacı|davalı|sanık|sanığ|katılan|müdafi|vekil|başvurucu|müşteki|mağdur|karşı taraf|savcı|tebliğname|itiraz eden|temyiz eden|borçlu|alacaklı|müdahil|şikayetçi|şikâyetçi)/u;
const ALT_OZNESI =
  /mahkemece|mahkemesince|mahkemesinin|mahkemenin|ilk derece|yerel mahkeme|bölge (?:adliye|idare)|(?:idare|vergi) mahkemesi|dairesince|dairesinin|dairemizin|dairemizce|kurulunca|heyetince|hakem heyeti|hakimliğin|hâkimliğin|bozma (?:ilam|karar)|bozmaya|direnme karar|ilamında|hükümde/u;
/** Mahkemenin alt kararı ya da itirazı tartan sözü: yan cümlede varsa anlatı kipi onu alt mahkemeye bağlamaz. */
const TARTMA =
  /gerekirken|gözetilme|gözetilerek|düşünülme|dikkate alınma|nazara alınma|göz ?ardı|göz önünde bulundurulma|değerlendirilmeden|tartışılmadan|araştırılmadan|eksik (?:inceleme|araştırma|soruşturma|kovuşturma)|yanılgılı|hatalı|isabet|yazılı şekilde|yerinde görül|yerinde (?:değil|olma|bulunma)|(?:kanuna|yasaya|hukuka|usule) (?:aykırı|uygun)|usul ve (?:yasaya|kanuna)|bozmayı gerektir|bozma(?:yı)? neden|doğru (?:görül|bulun|değil|ol)|anlaşıl(?:mış|ma|dığ|mak)|kanaat|sonucuna varıl|varılmıştır|ispatlan|kanıtlan|kuşku|duraksama|mümkün (?:değil|ol|bulun|görül)/u;
/** Alt mahkemenin aktarılan gerekçesi: içindeki tartma sözü («isabetsizlik olmadığı gerekçesiyle») onundur; bu mahkemenin kusur bildiren sözü (`KUSUR`) değilse. */
const AKTARILAN_GEREKCE = /^.*(?:gerekçe(?:siyle|si ile|lerle|leriyle)|belirtilerek|denilerek|belirtilmek suretiyle|kabul edilerek)/u;
const KUSUR = /gerekirken|gözetilme|düşünülmeden|dikkate alınma|nazara alınma|değerlendirilmeden|tartışılmadan|araştırılmadan|yanılgılı|hatalı|yazılı şekilde/u;
const tartar = (yan: string): boolean => KUSUR.test(yan) || TARTMA.test(yan.replace(AKTARILAN_GEREKCE, ""));
/** «… karar verildiği anlaşılmaktadır»: asıl yüklem öncekidir. */
const ANLASILDI = /(?<=[dt][ıiuü])ğ[ıiuü](?:n[ıi]n?)? (?:anlaşıl|görül|tespit edil)\p{L}+$/u;
/** Tartma sözüyle biten yüklem: anlatı kipinde de mahkemenindir. */
const TARTMA_YUKLEMI =
  /(?:görülm[eü]\p{L}*|(?<!(?:istem|isteğ|taleb|talep|iddia|itiraz|beyan|başvuru)\p{L}{0,6} )bulunmamış\p{L}*|gerekmiş\p{L}*|gerektirmiş\p{L}*|gerektiği|olmamıştır|değildir|anlaşıl\p{L}+|varıl\p{L}+|ispatlan\p{L}+|kanıtlan\p{L}+|aykırıdır|uygundur|yerindedir|isabetsiz\p{L}*|hatalıdır|rastlanmamış\p{L}*|saptanmamış\p{L}*|kanaatine \p{L}+|iştirak ed\p{L}+)$/u;
/** Varılan sonucu bildiren yüklem; sonuca alt mahkeme de varmış olabilir («Mahkemece, … sonucuna varılmıştır»). */
const VARGI_YUKLEMI = /(?:anlaşıl|varıl|ispatlan|kanıtlan|saptan|kanaatine )\p{L}+$/u;
const ALT_BASI = /^.{0,60}?(?:mahkemece|mahkemesince|dairesince|heyetince|h[aâ]kimliğince)(?! (?:verilen|yapılan|kurulan|hükmedilen|belirlenen))/u;
/** Kuralı anlatan yüklem («… 352. maddesinde düzenlenmiştir»). */
const KURAL_YUKLEMI = /(?:düzenlen|öngörül|tanımlan|hükme bağlan|belirlen|belirtil|sayıl|amaçlan|benimsen|açıklan|vurgulan|hüküm altına alın|kabul edil|yer veril|getiril)(?:me)?m[ıiuü]şt[ıiuü]r$/u;
const KURAL_OZNESI = /madde(?:si|sinde|sinin|ler)|fıkra|kanun(?:un|da|unda|la|u)|yönetmeli|tüzü|anayasa|içtihat|uygulama(?:sında|da)|öğreti|doktrin|genel kurul/u;
/** Mahkemenin yargı kipi: geniş zaman, gereklilik, yeterlik, gelecek; «-mıştır» olmayan ad yüklemi. */
const YARGI_YUKLEMI =
  /(?:m[ae]z(?:l[ae]r)?|[ae]bilir(?:l[ae]r)?|m[ae]l[ıi](?:d[ıi]r)?(?:l[ae]r)?|[ae]ca[kğ]t[ıi]r|[ae]ce[kğ]t[ıi]r|m[ae]kt[ae]d[ıi]r|gerekir|gerekli|(?:[ıiuü]l|[ıiuü]n|l[ae]n)[ıiuü]r|eder|olur|bulunur|doğar|kapsar|oluşturur|taşır|verir|sağlar|gerektirir|(?<!m[ıiuü]ş)[dt][ıiuü]r(?:l[ae]r)?|yok|var|zorunda|zorunlu)$/u;
/** Kararın kendi hüküm cümlesi: «… ONANMASINA, … oybirliğiyle karar verildi», «yerinde görülmeyen itirazların reddiyle hükmün onanmasına karar verilmiştir». Dosya geçmişi başka mahkemeyi özne alır. */
const KARAR_VERILDI = /karar veril\p{L}*$/u;
const HUKUM_CUMLESI = /(?:onanmasına|bozulmasına|reddine|düzeltilmesine|gönderilmesine|çevrilmesine)[^.]{0,60} karar veril\p{L}*$/u;
const HUKUM_GEREKCESI = /açıklanan|yukarıda|bu nedenle|bu itibarla|yazılara|itirazların\p{L}* reddi|yerinde görülmeyen|sebeplerle/u;
const BASKA_KARAR = /mahkemece|mahkemesince|dairemizce|dairesince|kurulunca|(?:ilam|karar)\p{L}{0,4} (?:ile|ıyla|iyle)/u;
/** Dosyanın gelişini anlatan usul cümlesi. */
const DOSYA_GELISI = /(?:verilmekle|okunarak|edilmekle)[\s,]+(?:dosya )?(?:incelendi|okundu)$|çağrı k[aâ]ğıdı gönderil\p{L}+$|duruşma\p{L}* (?:günü )?(?:için )?tebligat\p{L}* (?:çıkarıl|yapıl)\p{L}+$/u;
/** Hüküm fıkrası («… BOZULMASINA») ve numaralı bozma nedeni («… gözetilmemesi»). */
const HUKUM_YUKLEMI = /(?:m[ae]s[ıi]n[ae]|redd?ine|iadesine|kabulüne|tevdiine|kaydına|olmadığına|bulunmadığına|geçildi)$/u;
const NEDEN_YUKLEMI = /(?:m[ae]s[ıi]|zorunluluğu|tayini|kabulü|suretiyle|gerektiği)$/u;
/** Mahkemenin sözünü başlatan çerçeve («Kıdem tazminatına ilişkin temyiz itirazlarına gelince»). */
const CERCEVE = /(?:gelince|yönünden|bakımından|incelenmesinde|incelemede|incelemesinde|karşısında|göre|değerlendirildiğinde|alındığında|gözetildiğinde|ancak|somut olayda)$/u;
/** Davanın türünü bildiren cümlenin başı («1- Dava, …», «Asıl dava; …»). */
const DAVA_BASI = /^(?:\(?\d{1,3}\s?[-.)]+\s*)*(?:asıl |birleş\p{L}* |karşı |eldeki )?dava(?:lar)?\s?[,;:]/u;
const TARAFLAR_BASI = /^(?:\(?\d{1,3}\s?[-.)]+\s*)*taraflar arasında(?:ki|n)/u;
const DAVA_ADI = /(?<!\p{L})dava(?!l[ıi]|c[ıi])/u;
const DAVA_YUKLEMI = /(?:ilişkin(?:dir)?|istem(?:idir|inden ibarettir)|niteliğindedir|açılmıştır)$/u;
/** Öznesi yazılmasa da davanın türünü bildiren yüklem. */
const DAVA_TURU = /(?:(?:istem|isteğ|isteklerin|taleb|taleplerin|davas)\p{L}{0,6} ilişkin(?:dir)?|istemi(?:yle| ile) açılmıştır|davasıdır)$/u;
/** Tarafın başvurusunun neye karşı olduğunu bildiren cümle («Davalının temyizi … yöneliktir»). */
const TEMYIZIN_KONUSU = /(?:ilişkin|yönelik)(?:t[iı]r|d[iı]r)?$/u;
const BASVURU = /temyiz|istinaf|itiraz|başvuru/u;
const UYUSMAZLIK = /(?<!\p{L})uyuşmazlı[kğ]/u;
const SORU = /noktasında|hususunda|konusunda|toplanmaktadır|olup olmadığı|m[ae]yec[ae]ği|gerekip gerekmediği|p \p{L}+m[ae]dığı/u;
/** Yan cümlenin bağlacı ve sondaki noktalama; yüklem onlardan öncedir. */
const SON_NOKTALAMA = /[\s,;:.]+$/u;
const BAGLAC = / (?:olup|ise de|isede|olsa da|olmakla(?: birlikte| beraber)?|olması(?:na (?:rağmen|karşın))?|olmasıyla|bulunmakla)$/u;
const DIPNOT = /\s*\([^()]{0,200}\)\s*[.,;]?\s*$/u;
/** Yüklem yan cümlenin sonundaki bu kadar karakterde aranır; öncesindeki dipnot ayrıca atılır. */
const KUYRUK = 110;
const DIPNOT_AZAMI = 220;

/**
 * Yan cümlenin sahibi. `basli`: gerekçe başlığının altındadır; orada aktarım sözü taşımayan yan cümle mahkemenindir. Başlıksız gövdede mahkemenin olduğunu yüklem söylemelidir. İkisinin de işareti varsa ve yüklem
 * birini seçmiyorsa `bilinmiyor`.
 */
function sahibi(yan: string, basli: boolean): Bolge {
  let son = yan.slice(-KUYRUK - DIPNOT_AZAMI);
  if (son.includes(")")) son = son.replace(DIPNOT, "");
  son = son.slice(-KUYRUK).replace(SON_NOKTALAMA, "").replace(BAGLAC, "").replace(SON_NOKTALAMA, "").replace(/["”»'’)]+$/u, "");
  const anlati = ANLATI_SONU.test(son);
  const taraf = (): boolean => TARAF_OZNESI.test(yan);
  const alt = (): boolean => ALT_OZNESI.test(yan);

  if (UYUSMAZLIK.test(yan) && SORU.test(yan)) return "degerlendirme"; // çözülecek soruyu mahkeme kurar
  if (DOSYA_GELISI.test(son)) return "ozet";
  if (KARAR_VERILDI.test(son) && (son.endsWith("karar verildi") || (HUKUM_CUMLESI.test(son) && HUKUM_GEREKCESI.test(yan))) && !BASKA_KARAR.test(yan)) return "hukum";
  const anlasilan = son.replace(ANLASILDI, "");
  if (anlasilan !== son && !KUSUR.test(yan)) {
    if (TARAF_YUKLEMI.test(anlasilan)) return "taraf";
    if (ALT_YUKLEMI.test(anlasilan)) return "aktarim";
  }
  if (TARTMA_YUKLEMI.test(son)) return VARGI_YUKLEMI.test(son) && ALT_BASI.test(yan) && !KUSUR.test(yan) ? "bilinmiyor" : "degerlendirme";
  if (DAVA_BASI.test(yan) && (DAVA_YUKLEMI.test(son) || !YARGI_YUKLEMI.test(son))) return "ozet";
  if (DAVA_BASI.test(yan) && /ait(?:tir| bulunmaktadır)$/u.test(son)) return "bilinmiyor"; // iş bölümü: «Dava, … ilişkin olup … Dairesine ait bulunmaktadır»
  if (TARAFLAR_BASI.test(yan) && DAVA_ADI.test(yan)) return "ozet";
  if (DAVA_TURU.test(son) || (UYUSMAZLIK.test(yan) && /ilişkin(?:dir)?$/u.test(son))) return UYUSMAZLIK.test(yan) ? "bilinmiyor" : "ozet"; // «Uyuşmazlık, … istemine ilişkindir» ikisi de olabilir
  if (TEMYIZIN_KONUSU.test(son) && BASVURU.test(yan) && taraf()) return "taraf";
  if (/suçundan (?:sanık|şüpheli)/u.test(yan) && CERCEVE.test(son)) return "ozet";

  if (anlati && TARAF_YUKLEMI.test(son)) return TARTMA.test(yan) && alt() ? "bilinmiyor" : "taraf";
  if (anlati && ALT_YUKLEMI.test(son)) return tartar(yan) ? "bilinmiyor" : "aktarim";
  if (anlati && ANLATIM_YUKLEMI.test(son)) {
    if (alt() === taraf()) return !alt() && KURAL_OZNESI.test(yan) ? "degerlendirme" : "bilinmiyor";
    return alt() ? "aktarim" : TARTMA.test(yan) ? "bilinmiyor" : "taraf";
  }
  if (anlati && KURAL_YUKLEMI.test(son)) return KURAL_OZNESI.test(yan) || (basli && !alt() && !taraf()) ? "degerlendirme" : "bilinmiyor";
  if (HUKUM_YUKLEMI.test(son)) return alt() && !TARTMA.test(yan) ? "bilinmiyor" : "hukum";
  if (YARGI_YUKLEMI.test(son) || NEDEN_YUKLEMI.test(son) || CERCEVE.test(son)) return "degerlendirme";
  if (!basli) return TARTMA.test(yan) && !taraf() && !alt() ? "degerlendirme" : "bilinmiyor";
  // Başlık altında: anlatı kipindeki yabancı özneli cümle dosya geçmişi de olabilir.
  return anlati && (taraf() || alt()) && !TARTMA.test(yan) ? "bilinmiyor" : "degerlendirme";
}

/** Bitmiş yan cümlenin sonu: anlatı kipinde yüklem ve ardından virgül ya da bağlaç («… talep etmiş,», «… reddedilmiş ise de»); noktalı virgül, bitmiş yüklemden sonra. */
const YAN_SONU = new RegExp(
  String.raw`(?:m[ıiuü]ş(?:l[ae]r)?|m[ae]kt[ae])(?:\s*[,;]| (?:olup|ise de|isede|olsa da|olmakla(?: birlikte| beraber)?)(?![\p{L}])[,;]?|(?=se de(?!\p{L})))|m[ıiuü]şs[ae] d[ae](?!\p{L})[,;]?|(?:t[ıiuü]r|d[ıiuü]r)\s*;|(?<!\p{L})ise de(?!\p{L})[,;]?|(?<!\p{L})ilişkin olup(?!\p{L})[,;]?`,
  "gu",
);

const teklestir = (s: string): string => (s.includes("  ") ? s.replace(/ {2,}/gu, " ") : s).trim();

/** Küçük yazımlı cümlenin yan cümleleri `[bas, son)`, sahipleriyle; art arda aynı olanlar birleşir. */
type Yan = { bolge: Bolge; bas: number; son: number };
function yanCumleler(cumle: string, basli: boolean): Yan[] {
  const boy = cumle.trimEnd().length;
  const sinirlar = [...cumle.matchAll(YAN_SONU)].map((m) => m.index + m[0].length).filter((y) => y < boy);
  const cikti: Yan[] = [];
  let bas = 0;
  for (const son of [...sinirlar, cumle.length]) {
    if (son <= bas) continue;
    const bolge = sahibi(teklestir(cumle.slice(bas, son)), basli);
    const onceki = cikti.at(-1);
    if (onceki?.bolge === bolge) onceki.son = son;
    else cikti.push({ bolge, bas, son });
    bas = son;
  }
  return cikti;
}

// --- bölümleme --------------------------------------------------------------------------------------------------------------

/** Metnin parçaları, bölgeleriyle. `isaretli`: mahkemenin değerlendirmesinin ya da hükmünün başladığı yer okundu. */
export function bolumle(metin: string): { parcalar: Parca[]; isaretli: boolean } {
  const parcalar: Parca[] = [];
  const kucuk = kucult(metin);
  const alinti = alintilar(metin);
  let bolum: Bolum = "once";
  let altBolum = false; // «IV. İSTİNAF» gibi bir üst başlığın altında: gerekçe de hüküm de alt mahkemenindir
  let isaretli = false;
  let bitti = false;
  let siradaki = 0; // `alinti`da bakılacak ilk yer
  let cumle = 0;
  const ekle = (bolge: Bolge, parca: string): void => {
    if (parca.trim() === "") return;
    // Mahkemenin sözü başlamadan yargı bildiren cümle dosya geçmişinin ya da onun olabilir.
    parcalar.push({ bolge: bolum === "once" && (bolge === "degerlendirme" || bolge === "hukum") ? "bilinmiyor" : bolge, metin: parca, cumle });
  };

  /** `[a, b)` cümlesi: yan cümlelere bölünür, alıntılar ayrılır. Alıntının yeri boş bırakılır: yüklem kalan cümleden okunur, yerler değişmez. */
  const cumleIsle = (a: number, b: number): void => {
    const ic: [number, number][] = [];
    for (let i = siradaki; i < alinti.length && alinti[i]![0] < b; i++) if (alinti[i]![1] > a) ic.push([Math.max(a, alinti[i]![0]), Math.min(b, alinti[i]![1])]);
    let kalan = "";
    let yer = a;
    for (const [x, y] of ic) {
      kalan += kucuk.slice(yer, x) + " ".repeat(y - x);
      yer = y;
    }
    let sira = 0;
    for (const yan of yanCumleler(kalan + kucuk.slice(yer, b), bolum === "gerekce")) {
      yer = a + yan.bas;
      const son = a + yan.son;
      let kanunSozu = false;
      for (; sira < ic.length && ic[sira]![1] <= son; sira++) {
        const [x, y] = ic[sira]!;
        const cevre = `${kucuk.slice(Math.max(0, x - 200), x)} ${kucuk.slice(y, y + 80)}`;
        const kendi = yan.bolge === "degerlendirme" || yan.bolge === "hukum" || yan.bolge === "bilinmiyor";
        kanunSozu = kendi && KANUN_SOZU.test(cevre) && !ALT_OZNESI.test(cevre);
        // Kanun metnini sunan söz de mevzuattır («… "Kiracının temerrüdü" başlıklı 315. maddesi “…” hükmünü içermektedir»).
        ekle(kanunSozu ? "mevzuat" : yan.bolge, metin.slice(yer, x));
        ekle(!kendi ? yan.bolge : kanunSozu ? "mevzuat" : "aktarim", metin.slice(x, y));
        yer = y;
      }
      ekle(kanunSozu && son - yer < SUNUS_AZAMI ? "mevzuat" : yan.bolge, metin.slice(yer, son));
    }
  };

  /** `[a, b)` paragrafı, yürürlükteki bölüme göre. */
  const paragrafIsle = (a: number, b: number): void => {
    while (siradaki < alinti.length && alinti[siradaki]![1] <= a) siradaki++;
    if (bitti) return ekle(bolum === "karsi_oy" ? "karsi_oy" : "bilinmiyor", metin.slice(a, b));
    if (bolum === "karsi_oy") return ekle("karsi_oy", metin.slice(a, b));
    let bas = a;
    if (bolum !== "gerekce" && bolum !== "hukum") {
      // «… verilen hüküm temyiz edilmekle gereği düşünüldü:» davayı ve dosyanın gelişini anlatır; mahkemenin sözü ondan sonradır.
      for (const m of kucuk.slice(a, b).matchAll(GOVDE_BASI)) {
        const son = a + m.index + m[0].length;
        if (altBolum || alintida(son)) continue;
        if (bolum === "once" || bolum === "govde") cumleler(bas, son, (x, y, sonuncu) => (sonuncu ? ekle("ozet", metin.slice(x, y)) : cumleIsle(x, y)));
        else ekle(bolum === "sonrasi" ? "bilinmiyor" : bolum, metin.slice(bas, son));
        bas = son;
        bolum = "govde";
        isaretli = true;
      }
    }
    if (/^[\s:;.,)]*$/u.test(metin.slice(bas, b))) return;
    if (bolum === "ozet" || bolum === "taraf" || bolum === "aktarim" || bolum === "mevzuat") return ekle(bolum, metin.slice(bas, b));
    let karsida = false;
    cumleler(bas, b, (x, y) => {
      const c = kucuk.slice(x, y);
      if (bitti) return ekle(bolum === "karsi_oy" ? "karsi_oy" : "bilinmiyor", metin.slice(x, y));
      // Ceza Genel Kurulu karşı oyu başlıksız yazar: «Çoğunluk görüşüne katılmayan … karşı oy kullanmıştır».
      if (/çoğunlu(?:k|ğun)[^.]{0,80}katılma(?:yan|mış|dığ)|görüşüne katılmıyor/u.test(c)) karsida = true;
      if (karsida || /karşı oy (?:kullan|ver)/u.test(c)) {
        ekle("karsi_oy", metin.slice(x, y));
        if (/karşı oy/u.test(c)) karsida = false;
        return;
      }
      if (bolum === "hukum") ekle("hukum", metin.slice(x, y));
      else cumleIsle(x, y);
      if (isaretli && SON_SOZ.test(c)) {
        bitti = true;
        bolum = KARSI_OY_SOZU.test(kucuk.slice(y)) ? "karsi_oy" : "sonrasi";
      }
    });
  };
  const alintida = (yer: number): boolean => {
    for (let i = siradaki; i < alinti.length && alinti[i]![0] < yer; i++) if (yer < alinti[i]![1]) return true;
    return false;
  };
  /** `[a, b)`nin cümleleri; alıntının içindeki nokta sayılmaz. */
  function cumleler(a: number, b: number, is: (a: number, b: number, sonuncu: boolean) => void): void {
    let bas = a;
    let i = siradaki;
    const parca = metin.slice(a, b - 1); // noktasız metinde arama metnin sonuna dek sürmesin
    for (let n = a + parca.indexOf("."); n >= a; n = a + parca.indexOf(".", n + 1 - a)) {
      while (i < alinti.length && alinti[i]![1] <= n) i++;
      if (i < alinti.length && alinti[i]![0] <= n) {
        n = alinti[i]![1] - 1;
        continue;
      }
      if (!cumleSonuMu(metin, n)) continue;
      let son = n + 1;
      while (son < b && /[)"”»'’]/u.test(metin[son]!)) son++;
      is(bas, son, false);
      cumle++;
      bas = son;
    }
    if (bas < b) is(bas, b, true);
    cumle++;
  }

  let bas = -1; // biriken paragraf
  let son = 0;
  const bosalt = (): void => {
    if (bas >= 0) paragrafIsle(bas, son);
    bas = -1;
  };
  let alintiSirasi = 0;
  for (let a = 0; a <= metin.length; ) {
    const n = metin.indexOf("\n", a);
    const b = n < 0 ? metin.length : n;
    const satir = metin.slice(a, b);
    const satirBasi = a;
    a = b + 1;
    if (satir.trim() === "") continue;
    while (alintiSirasi < alinti.length && alinti[alintiSirasi]![1] <= satirBasi) alintiSirasi++;
    const icinde = alintiSirasi < alinti.length && alinti[alintiSirasi]![0] < satirBasi;
    const okunan = icinde || bitti ? null : satirBasligi(satir, isaretli);
    if (okunan === null) {
      if (bas < 0) bas = satirBasi;
      son = b;
      const ucta = alinti.slice(alintiSirasi, alintiSirasi + 8).some(([x, y]) => x < b && b < y);
      if (!ucta && satirBitti(satir)) bosalt();
      continue;
    }
    bosalt();
    if (okunan === "kunye") {
      ekle("kunye", satir);
      continue;
    }
    const { baslik, deger } = okunan;
    if (bolum === "karsi_oy") {
      // Karşı oyun kendi başlıkları («GEREKÇE») onu mahkemenin sözü yapmaz.
      ekle("karsi_oy", satir);
      continue;
    }
    if (baslik.ust || !baslik.numarali) altBolum = baslik.alt && baslik.ust;
    const yeni: Bolum = altBolum && (baslik.bolum === "gerekce" || baslik.bolum === "hukum" || baslik.bolum === "govde") ? "aktarim" : baslik.bolum;
    const kisa = deger !== null && deger.trim().length < KISA_DEGER;
    // Ceza kararının künyesindeki «HÜKÜM : Mahkûmiyet» incelenen hükümdür.
    if (deger !== null && baslik.kunyeHukmu && !isaretli) {
      ekle("aktarim", deger);
      continue;
    }
    if (kisa && !baslik.numarali && yeni !== "gerekce" && yeni !== "karsi_oy" && yeni !== "hukum") {
      ekle(yeni === "govde" ? "kunye" : (yeni as Bolge), deger);
      continue;
    }
    bolum = yeni;
    if (yeni === "gerekce" || yeni === "hukum" || yeni === "govde") isaretli = true;
    if (deger !== null) {
      bas = satirBasi + satir.length - deger.length;
      son = b;
      if (satirBitti(satir)) bosalt();
    }
  }
  bosalt();
  return { parcalar, isaretli };
}

/** Satır başlık mı? `kunye`: mahkemenin sözü başlamadan önceki künye satırı. */
function satirBasligi(satir: string, isaretli: boolean): { baslik: Baslik; deger: string | null } | "kunye" | null {
  const ikiNokta = satir.slice(0, BASLIK_AZAMI + 20).indexOf(":");
  if (ikiNokta < 0 && satir.length > BASLIK_AZAMI + 40) return null;
  const yazim = trKucuk(ikiNokta >= 0 ? satir.slice(0, ikiNokta) : satir).replace(/\s+/gu, " ").trim();
  if (yazim === "" || yazim.length >= BASLIK_AZAMI || yazim.search(GOVDE_BASI) >= 0) return null; // «Suç tarihine göre dosya görüşüldü:» başlık değildir
  const baslik = baslikOku(yazim);
  if (baslik !== null) {
    // «… sayılı Kanuna / Muhalefet» gibi kırık künye satırı karşı oy değildir.
    if (baslik.bolum === "karsi_oy" && !isaretli) return null;
    const deger = ikiNokta >= 0 ? satir.slice(ikiNokta + 1) : null;
    // Cümle de başlık sözüyle başlayabilir («Uyuşmazlık bu konudadır.»): başlıkta küçük harfle başlayan söz en çok bir tanedir.
    if (deger === null && !baslik.numarali && !yazim.startsWith("temyizin kapsamına") && (satir.match(/(?<=\s)(?!ve\s|ile\s)\p{Ll}\p{L}*/gu) ?? []).length > 1) return null;
    return { baslik, deger: deger === null || deger.trim() === "" ? null : deger };
  }
  return !isaretli && KUNYE.test(yazim) ? "kunye" : null;
}

// --- kurum ve kanun adları ---------------------------------------------------------------------------------------------------

const AD = String.raw`(?:\p{Lu}[\p{L}'’]*|ve|ile|veya|[Dd]air|[Hh]akkında)`;
/** Ad sözcük başında başlar: başlamasaydı uzun büyük harfli sözcük her harfinden yeniden denenirdi. */
const SOZCUK_BASI = String.raw`(?<![\p{L}'’])`;
/** Konunun sözleri bir mahkemenin ya da kanunun adında geçiyorsa konu orada geçmiş sayılmaz («genel kurul» ile Hukuk Genel Kurulu). */
const ADLAR = [
  /(?:Yargıtay\s+|YARGITAY\s+)?(?:Hukuk|Ceza|HUKUK|CEZA)\s+(?:Genel\s+Kurul|GENEL\s+KURUL)[\p{L}'’]*/gu,
  /(?:İçtihadı|İÇTİHADI|İçtihatları|İçtihat|İÇTİHAT)\s+(?:Birleştirme|BİRLEŞTİRME)(?:\s+(?:Büyük|BÜYÜK))?(?:\s+(?:Hukuk|Ceza|HUKUK|CEZA))?\s+(?:Genel\s+)?(?:Kurul|GENEL KURUL|KURUL)[\p{L}'’]*/gu,
  /(?:İdari|İdare|Vergi|İDARİ|İDARE|VERGİ)\s+(?:Dava|DAVA)\s+(?:Daireleri|DAİRELERİ)\s+(?:Genel\s+)?(?:Kurul|KURUL)[\p{L}'’]*/gu,
  new RegExp(String.raw`${SOZCUK_BASI}(?:${AD}[\s,]+){0,10}(?:Kanun|KANUN|Yönetmeli|YÖNETMELİ|Tüzü|TÜZÜ|Kararname|KARARNAME|Tebliğ|TEBLİĞ)[\p{L}'’]*`, "gu"),
  new RegExp(String.raw`${SOZCUK_BASI}(?:\p{Lu}[\p{L}'’]*\s+){0,4}(?:Mahkemesi|MAHKEMESİ|Mahkemeleri|Dairesi|DAİRESİ)[\p{L}'’]*`, "gu"),
];
/** Kurul kararında yalın büyük harfli «Genel Kurul» kararı veren kuruldur; önünde şirket, kooperatif gibi bir söz varsa değildir. */
const YALIN_KURUL = /(?<!(?:olağan|olağanüstü|şirket|şirketin|kooperatif|kooperatifin|ortaklar|dernek|derneğin|site|tarihli|yılı)\s)(?:Genel\s+Kurul|GENEL\s+KURUL)[\p{L}'’]*/gu;

/** Konuda bu sözler varsa kanun (`ADLAR[3]`) ve mahkeme (`ADLAR[4]`) adları silinmez: aranan onlardır. */
const KONUDAKI_AD: readonly (readonly [number, RegExp])[] = [[3, /kanun|yönetmeli|tüzü|kararname|tebliğ/u], [4, /mahkeme|daire/u]];
const silinecekAdlar = (konu: string): RegExp[] => ADLAR.filter((_, i) => !KONUDAKI_AD.some(([n, soz]) => n === i && soz.test(trKucuk(konu))));

function adlariSil(metin: string, daire: string | null, adlar: readonly RegExp[]): string {
  const silinmis = adlar.reduce((m, ad) => m.replace(ad, " § "), metin);
  return trKucuk(daire ?? "").includes("genel kurul") ? silinmis.replace(YALIN_KURUL, " § ") : silinmis;
}

// --- konunun yeri ----------------------------------------------------------------------------------------------------------------

/** Bu kadar karaktere sığan cümle bütün yazılır; daha uzunu kısaltılır, cümlenin sonu kesilmediği için `UZUN_ALINTI_AZAMI`ye dek çıkabilir. */
const KONU_ALINTISI_AZAMI = 240;
const UZUN_ALINTI_AZAMI = 900;

/**
 * Cümlenin konuyu taşıyan yeri (`tutar`), hep cümlenin sonuyla: yüklem kesilseydi mahkemenin reddettiği görüş onun sözü gibi dururdu. `[bas, son)`: cümlenin mahkemenin sözü olan parçaları. Uzun cümle yalnız
 * baştan kısalır ve kesilen yer «…» ile görünür; ortası da atlanmaz, atlanan söz anlamı çevirebilir. Sığmıyorsa `null`. `tutar` söz uzadıkça bozulmaz: iki uç ikiye bölerek aranır.
 */
function alintiKur(parcalar: readonly Parca[], [bas, son]: readonly [number, number], tutar: (soz: string) => boolean): string | null {
  /** `i`. parça bir öncekinin cümlesini sürdürür mü? Virgülle biten satırın cümlesi sonraki satırda sürer, ama karşı oyun başlığından öteye geçmez. */
  const surer = (i: number): boolean => i > 0 && i < parcalar.length && (parcalar[i]!.cumle === parcalar[i - 1]!.cumle || (parcalar[i]!.bolge !== "karsi_oy" && /[,;]\s*$/u.test(parcalar[i - 1]!.metin)));
  let bitis = son;
  while (surer(bitis)) bitis++;
  const bol = (a: number, b: number): string[] =>
    parcalar.slice(a, b).map((p, i) => (i > 0 && p.cumle !== parcalar[a + i - 1]!.cumle ? "\n" : "") + p.metin).join("").trim().split(/\s+/u);
  const sozcukler = bol(bas, bitis);
  const soz = (a: number, b = sozcukler.length): string => sozcukler.slice(a, b).join(" ");
  const kesik = (a: number): string => (a > 0 || surer(bas) ? "… " : "");
  if (soz(0).length <= KONU_ALINTISI_AZAMI) return kesik(0) + soz(0);
  let [ilk, uc] = [0, bol(bas, son).length];
  for (let az = 1; az < uc; ) {
    const orta = (az + uc) >> 1;
    if (tutar(soz(0, orta))) uc = orta;
    else az = orta + 1;
  }
  for (let cok = uc - 1; ilk < cok; ) {
    const orta = (ilk + cok + 1) >> 1;
    if (tutar(soz(orta, uc))) ilk = orta;
    else cok = orta - 1;
  }
  if (soz(ilk).length > UZUN_ALINTI_AZAMI) return null;
  while (ilk > 0 && soz(ilk - 1).length <= KONU_ALINTISI_AZAMI) ilk--;
  return kesik(ilk) + soz(ilk);
}

/** `alinti`: konunun bütün sözlerinin geçtiği, mahkemenin kendi cümlesi (gerekçe ya da hüküm), metinden birebir ve cümlenin sonuyla (boşluklar tekleşir). Sözler tek cümlede değilse, kimin sözü olduğu okunamadıysa ya da cümle kısaltılamayacak kadar uzunsa `null`. */
export type KonuGecisi = { yer: KonuYeri; alinti: string | null };

/**
 * Konunun sözleri mahkemenin gerekçesinin ya da hükmünün BİR CÜMLESİNDE yan yana (`yanYana`: `konuYanYana`) geçiyorsa `degerlendirme`. Mahkemenin sözünde bir arada (`konuUyar`: `konuSuzgeci`) geçip bunu tutmuyorsa,
 * metnin bölümleri okunamadıysa ya da geçiş kimin sözü olduğu okunamayan bir yere dayanıyorsa `belirsiz`. Art arda gelen parçalara birlikte bakılır: aradan çıkarılan sözün iki yanı bitişik sayılmaz. Adlar
 * bölümlemeden sonra silinir: önce silinseydi alt mahkemenin kararını anlatan cümle tanınmazdı. Kısmi metin buraya gelmez (`aday.ts`, `canli.ts`).
 */
export function konuYeri(metin: string, daire: string | null, konuUyar: (metin: string) => boolean, yanYana: (cumle: string) => boolean, konu: string): KonuGecisi {
  const adlar = silinecekAdlar(konu);
  const { parcalar, isaretli } = bolumle(metin);
  /** Mahkemenin sözü ya da kimin olduğu okunamayan söz, adlardan arınmış; öbür parçalar boştur ve diziyi keser. */
  const sozler = parcalar.map(({ bolge, metin: m, cumle }) => {
    const okunamayan = bolge === "bilinmiyor";
    return okunamayan || bolge === "degerlendirme" || bolge === "hukum" ? { okunamayan, cumle, metin: adlariSil(m, daire, adlar) } : null;
  });
  const birlestir = (l: typeof sozler): string => l.map((x) => x?.metin ?? "").join("\n");
  /** Art arda gelen sözlerden konunun geçtiği ilk dizinin yeri (`[bas, son)`); yoksa `null`. `okunamayanla`: okunamayanlar da diziye girer; onlardan taşımayan diziye zaten bakılmıştır. `tekCumle`: dizi cümleyle biter. */
  const gecer = (uyar: (soz: string) => boolean, { okunamayanla = false, tekCumle = false }): readonly [number, number] | null => {
    let bas = 0;
    for (let i = 0; i <= sozler.length; i++) {
      const x = sozler[i] ?? null;
      const girer = x !== null && (okunamayanla || !x.okunamayan);
      if (girer && !(tekCumle && i > bas && x.cumle !== sozler[bas]!.cumle)) continue;
      const dizi = sozler.slice(bas, i);
      if (dizi.some((y) => y!.okunamayan === okunamayanla) && uyar(birlestir(dizi))) return [bas, i];
      bas = girer ? i : i + 1;
    }
    return null;
  };
  // Önce hepsine birlikte bir kez bakılır: birleşikte bulunmayan söz dizilerin hiçbirinde yoktur. (Dışlanan terim taşıyan karar süzgeçten geçmediği için buraya gelmez.)
  const olabilir = konuUyar(birlestir(sozler));
  // Silinen adın iki yanı da yan yana sayılmaz.
  const cumlede = (s: string): boolean => yanYana(s.replaceAll("§", " adsilindi "));
  const cumle = olabilir ? gecer(cumlede, { tekCumle: true }) : null;
  if (cumle !== null) return { yer: "degerlendirme", alinti: alintiKur(parcalar, cumle, (s) => cumlede(adlariSil(s, daire, adlar))) };
  if (olabilir && gecer(konuUyar, {}) !== null) {
    const tek = gecer(konuUyar, { tekCumle: true });
    return { yer: "belirsiz", alinti: tek === null ? null : alintiKur(parcalar, tek, (s) => konuUyar(adlariSil(s, daire, adlar))) };
  }
  return { yer: !isaretli || (olabilir && gecer(konuUyar, { okunamayanla: true }) !== null) ? "belirsiz" : "degerlendirme_disinda", alinti: null };
}
