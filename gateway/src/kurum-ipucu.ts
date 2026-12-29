// `karar_ara`nın konusu kurul kararı da aranacak bir alansa hangi kurumun hangi çağrıyla aranacağını söyleyen tek not (29 Aralık 2026): ajan avukat disiplinini yalnız mahkeme kararlarında arıyor, TBB'ye hiç bakmıyordu.
// Kapalı, küçük tablodur; saf modül (ağ yok). Yanlış tetiklemektense susmak yeğdir: olağan yargı konusunda not yazılmaz.

import { dislananlarsiz } from "./arama-ifadesi";
import { normalMetin } from "./arsiv/normal";

/** Sözcük başından eşleşir (`normalMetin` biçiminde: küçük harf, `â` → `a`); ek serbesttir. */
const soz = (kalip: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${kalip})`, "u");

/** Ceza davası konusu: kurul kararı aranmaz. */
const CEZA_YARGISI = "san[ıi]k|beraat|mahkumiyet|ceza yarg[ıi]la|hts(?![\\p{L}])";
const CEZA_DAVASI = `su[cç](?:u(?:n(?:un|daki|da|dan|a)?)?|ta|tan|a|lar\\p{L}*)?(?![\\p{L}])|${CEZA_YARGISI}|tck(?![\\p{L}])|kanun_5237|g[öo]revi k[öo]t[üu]ye|zimmet|irtikap`;
const AVUKAT = "avukat(?!l[ıi]k [üu]cret)|baro(?:su|ya|nun|lar\\p{L}*)?(?![\\p{L}])";
/** Sözün metinde hiç geçmemesi koşulu. */
const gecmesin = (kalip: string): RegExp => new RegExp(`^(?!.*(?<![\\p{L}])(?:${kalip}))`, "u");

type Konu = readonly [kalip: RegExp, sorgu: string];
type Kural = {
  kurum: string;
  /** Notta kararların adı. */
  ad: string;
  /** Kurumun açık adı ya da kısaltması: geçiyorsa `kosullar` ve `haric` aranmaz (ceza yargılaması anılmıyorsa). */
  adi: RegExp;
  /** Hepsi geçmelidir (bir dizinin içindekiler), dizilerden biri yeter. */
  kosullar: readonly (readonly RegExp[])[];
  haric?: RegExp;
  /** Çağrıya yazılacak söz metinde eşleşen konudur; hiçbiri geçmiyorsa yazılmaz. `null`: kurumda konu aranmaz, liste döner. */
  konular: readonly Konu[] | null;
};

const KURALLAR: readonly Kural[] = [
  {
    kurum: "tbb",
    ad: "avukat disiplin kararları",
    adi: soz("tbb(?![\\p{L}])|barolar birli[ğg]i"),
    kosullar: [[soz(AVUKAT), soz("disiplin|k[ıi]nama|meslek (?:kural|ilke|onur)|meslekten [cç][ıi]kar|[öo]zen(?:siz| (?:y[üu]k[üu]m|bor[cç]|g[öo]rev|g[öo]ster))|ihmal|takip etm(?:e[dmy]|iyor)|takipsiz(?!lik)|reklam yasa[ğg]|duru[şs]maya (?:girme|kat[ıi]lma)")]],
    konular: [
      [soz("reklam yasa[ğg]"), "reklam yasağı"],
      [soz("[öo]zen y[üu]k[üu]ml"), "özen yükümlülüğü"],
      [soz("[öo]zen"), "özen"],
      [soz("meslek kural"), "meslek kuralları"],
      [soz("takipsiz(?!lik)"), "takipsiz bırakma"],
      [soz("takip etm"), "takip etmeme"],
      [soz("duru[şs]ma"), "duruşma"],
    ],
  },
  {
    kurum: "reklam",
    ad: "Reklam Kurulu kararları",
    adi: soz("reklam kurul"),
    kosullar: [[soz("(?:aldat[ıi]?c[ıi]|yan[ıi]lt(?:[ıi]c[ıi]|an)) (?:\\p{L}+ )?(?:reklam|tan[ıi]t[ıi]m|indirim|ticari uygulama)|reklam\\p{L}* (?:\\p{L}+ )?(?:aldat[ıi]?c[ıi]|yan[ıi]lt[ıi]c[ıi])|reklam (?:ceza|yasa[ğg])|reklam\\p{L}* (?:\\p{L}+ )?idari para ceza|(?:haks[ıi]z|[öo]rt[üu]l[üu]|gizli|kar[şs][ıi]la[şs]t[ıi]rmal[ıi]) reklam|haks[ıi]z ticari uygulama")]],
    haric: soz(AVUKAT),
    konular: [
      [soz("[öo]rt[üu]l[üu] reklam"), "örtülü reklam"],
      [soz("gizli reklam"), "gizli reklam"],
      [soz("kar[şs][ıi]la[şs]t[ıi]rmal[ıi] reklam"), "karşılaştırmalı reklam"],
      [soz("aldat[ıi]?c[ıi] reklam"), "aldatıcı reklam"],
      [soz("yan[ıi]lt[ıi]c[ıi] reklam"), "yanıltıcı reklam"],
      [soz("haks[ıi]z ticari uygulama"), "haksız ticari uygulama"],
      [soz("indirim"), "indirim"],
    ],
  },
  {
    kurum: "rekabet",
    ad: "Rekabet Kurulu kararları",
    adi: soz("rekabet (?:kurumu|kurulu)"),
    kosullar: [
      [soz("kartel|(?<!haks[ıi]z )rekabet (?:ihlal|soru[şs]turma|kanunu)|rekabeti (?:k[ıi]s[ıi]tla|s[ıi]n[ıi]rla|engelle|ihlal)|rekabetin (?:korunmas|k[ıi]s[ıi]tlan|engellen)|izinsiz (?:birle[şs]me|devralma)|birle[şs]me (?:ve |veya )?devralma|yeniden sat[ıi][şs] fiyat")],
      // «hâkim durum» şirketler hukukunda da geçer: rekabet sözüyle birlikte aranır.
      [soz("hakim durum"), soz("k[öo]t[üu]ye|te[şs]ebb[üu]s|pazar|rekabet")],
    ],
    konular: [
      [soz("kartel"), "kartel"],
      [soz("hakim durum"), "hâkim durum"],
      [soz("yeniden sat[ıi][şs] fiyat"), "yeniden satış fiyatı"],
      [soz("devralma"), "devralma"],
      [soz("birle[şs]me"), "birleşme"],
    ],
  },
  {
    kurum: "rtuk",
    ad: "RTÜK yayın kararları",
    adi: soz("rt[üu]k(?![\\p{L}])"),
    kosullar: [
      [soz("program durdurma")],
      [soz("televizyon|tv(?![\\p{L}])|radyo(?!lo|akt|ter|graf)|medya hizmet sa[ğg]lay|dizi(?:de|deki|lerde|lerdeki|sinde|sindeki| sahne\\p{L}*| film\\p{L}*)(?![\\p{L}])"), soz("yay[ıi]n|kanal"), soz("ceza|mozaik|buzla|durdur|uyar[ıi](?!nca)|m[üu]stehcen|yay[ıi]n (?:ihlal|ilke)|lisans iptal")],
    ],
    haric: soz(`${CEZA_DAVASI}|k[ıi]dem|tazminat|s[öo]zle[şs]me|telif|i[şs][çc]i|hakaret|tesisat`),
    konular: [
      [soz("[cç]ocu[kğg]"), "çocuk"],
      [soz("mozaik"), "mozaik"],
      [soz("m[üu]stehcen"), "müstehcen"],
    ],
  },
  {
    kurum: "tihek",
    ad: "TİHEK ayrımcılık kararları",
    adi: soz("tihek|insan haklar[ıi] ve e[şs]itlik kurum"),
    kosullar: [
      [soz("ayr[ıi]mc[ıi](?!\\p{L}* tazminat)|insan haklar[ıi] ve e[şs]itlik|engelli[\\p{L} ]{0,30}?(?:i[şs]e al[ıi]n?m|personel al[ıi]m)|(?:hamile|gebe(?!t|ş))[\\p{L} ]{0,40}?i[şs]e al[ıi]n(?:mad|mam|may)")],
      [soz("insan onur"), gecmesin("bo[şs]an|aym(?![\\p{L}])|anayasa|i[şs]kence|nafaka")],
    ],
    konular: [
      [soz("engelli"), "engelli"],
      [soz("insan onur"), "insan onuru"],
      [soz("cinsiyet ayr[ıi]mc[ıi]"), "cinsiyet ayrımcılığı"],
      [soz("ayr[ıi]mc[ıi]"), "ayrımcılık"],
    ],
  },
  {
    kurum: "kvkk",
    ad: "Kişisel Verileri Koruma Kurulu kararları",
    adi: soz("kvkk|kvk kur|ki[şs]isel verileri(?:n)? koruma kur"),
    kosullar: [
      [soz("ki[şs]isel veri|veri sorumlu|veri ihlal|biyometri(?!k (?:imza|foto[ğg]raf))")],
      // «açık rıza» tıpta ve aramada da geçer: veri bağlamı ya da sözün tek başına yazılması aranır.
      [soz("a[cç][ıi]k r[ıi]za"), soz("kamera|veri|kayd|kay[ıi]t|i[şs]len|payla[şs]|foto[ğg]raf|mesaj|pazarlama|ayd[ıi]nlatma metni|[çc]al[ıi][şs]an")],
      [/^a[cç][ıi]k r[ıi]za\p{L}*$/u],
    ],
    haric: soz(CEZA_DAVASI),
    konular: [
      [soz("ayd[ıi]nlatma y[üu]k[üu]ml"), "aydınlatma yükümlülüğü"],
      [soz("a[cç][ıi]k r[ıi]za"), "açık rıza"],
      [soz("biyometri"), "biyometrik"],
      [soz("kamera kayd"), "kamera kaydı"],
      [soz("parmak izi"), "parmak izi"],
      [soz("veri ihlal"), "veri ihlali"],
      [soz("veri g[üu]venli[ğg]"), "veri güvenliği"],
    ],
  },
  {
    kurum: "hsk",
    ad: "HSK hâkim ve savcı ilke kararları",
    adi: soz("hsk(?![\\p{L}])|hakimler ve sav[cç][ıi]lar"),
    kosullar: [[soz("(?:hakim|sav[cç][ıi])\\p{L}* (?:\\p{L}+ )?(?:disiplin(?! haps)|meslekten (?:ihra[cç]|[cç][ıi]kar)|ilke karar)")]],
    konular: [],
  },
  {
    kurum: "spk",
    ad: "SPK bültenleri",
    adi: soz("spk(?![\\p{L}])|sermaye piyasas[ıi] kurul"),
    kosullar: [
      [soz("sermaye piyasas|halka arz|piyasa doland[ıi]r|bilgi suistimal")],
      // «içeriden öğrenen» boşanmada, işte ve rekabette de geçer: piyasa sözüyle aranır.
      [soz("i[çc]eriden [öo][ğg]renen"), soz("ticareti(?![\\p{L}])|ticaretin|hisse|borsa|pay(?![\\p{L}])|pay sened|paylar[ıi]")],
      [soz("manip[üu]lasyon"), soz("piyasa|borsa|hisse|pay senedi|fiyat")],
    ],
    konular: null,
  },
  {
    kurum: "bedk",
    ad: "Bilgi Edinme Kurulu karar kitabı",
    adi: soz("bilgi edinme de[ğg]erlendirme|bedk(?![\\p{L}])"),
    kosullar: [[soz("bilgi edinme (?:hakk|ba[şs]vuru|kurul|talebi)")]],
    haric: soz("ortak|pay sahib|[şs]irket|limited|anonim"),
    konular: null,
  },
  {
    kurum: "btk",
    ad: "BTK Kurul kararları",
    adi: soz("btk(?![\\p{L}])|bilgi teknolojileri ve ileti[şs]im kurum"),
    kosullar: [
      [soz("elektronik haberle[şs]me|telsiz|numara ta[şs][ıi]")],
      [soz("operat[öo]r|gsm(?![\\p{L}])|telekom|internet servis|abonelik"), soz("ceza(?!i)|ihlal|[şs]ikayet")],
      [soz("[ıi]me[ıi](?![\\p{L}])"), soz("kapat|kapan|klon|engel(?!li)"), gecmesin("ay[ıi]pl|h[ıi]rs[ıi]z")],
    ],
    haric: soz(`${CEZA_DAVASI}|elektrik|su abone|do[ğg]al ?gaz|vin[cç]|i[şs] kazas|spor|trafik kaza|hakaret`),
    konular: [
      [soz("numara ta[şs][ıi]"), "numara taşıma"],
      [soz("telsiz"), "telsiz"],
      [soz("[ıi]me[ıi](?![\\p{L}])"), "IMEI"],
    ],
  },
  {
    kurum: "sayistay",
    ad: "Sayıştay daire kararları",
    adi: soz("say[ıi][şs]tay"),
    kosullar: [[soz("kamu zarar")]],
    haric: soz(CEZA_DAVASI),
    konular: [
      [soz("harc[ıi]rah"), "harcırah"],
      [soz("ihale"), "ihale"],
      [soz("kamu zarar"), "kamu zararı"],
    ],
  },
  {
    kurum: "tcmb",
    ad: "TCMB mevzuatı",
    // «Merkez Bankası avans faizi», «TCMB döviz kuru» olağan alacak konusudur: ad orada tetiklemez.
    adi: soz("(?:tcmb|merkez bankas[ıi])(?![\\p{L}'’]*(?: \\p{L}+){0,2} (?:avans|reeskont|faiz|d[öo]viz|efektif|kur(?![\\p{L}])|kurun|kuru(?![\\p{L}])|kurlar))"),
    kosullar: [[soz("[öo]deme (?:hizmet|kurulu[şs])|(?:elektronik |e[- ]?)para (?:kurulu|ihra[cç])|tr kare ?kod|kare ?kod(?:la|lu)? (?:ile )?[öo]deme|a[cç][ıi]k bankac[ıi]l[ıi][kğ]|(?<!/)6493(?: say[ıi]l[ıi]| s k| kanun)|^6493$|kambiyo (?:mevzuat[ıi](?!na uygun)|rejim|genelge|taahh[üu]t)|ihracat bedel|zorunlu kar[şs][ıi]l[ıi]k")]],
    haric: soz(`${CEZA_DAVASI}|doland[ıi]r`),
    konular: [
      [soz("kare ?kod"), "karekod"],
      [soz("(?:elektronik |e[- ]?)para"), "elektronik para"],
      [soz("a[cç][ıi]k bankac"), "açık bankacılık"],
      [soz("6493"), "6493"],
      [soz("[öo]deme (?:hizmet|kurulu[şs])"), "ödeme hizmetleri"],
      [soz("zorunlu kar[şs][ıi]l[ıi]k"), "zorunlu karşılık"],
      [soz("ihracat bedel"), "ihracat bedeli"],
      [soz("kambiyo"), "kambiyo"],
    ],
  },
  {
    kurum: "bddk",
    ad: "BDDK düzenleme ve Kurul kararları",
    adi: soz("bddk(?![\\p{L}])|bankac[ıi]l[ıi]k d[üu]zenleme ve denetleme"),
    // Kredi ve kart alacağı, tüketici kredisi, icra olağan yargı konusudur: düzenleme ya da izin sözü aranır.
    kosullar: [
      [soz("banka(?!c[ıi]l[ıi]k)\\p{L}*"), soz("faaliyet iz(?:in|n)|kurulu[şs] iz(?:in|n)|bilgi sistem")],
      [soz("faktoring|finansal kiralama [şs]irket|finansman [şs]irket|tasarruf finansman"), soz("faaliyet iz(?:in|n)|kurulu[şs] iz(?:in|n)|y[öo]netmelik|d[üu]zenleme(?:si|ler)|kurul karar|tasfiye")],
      [soz("kredi kart"), soz("y[öo]netmelik|d[üu]zenleme(?:si|ler)|taksit (?:say[ıi]s|s[ıi]n[ıi]r)|limit (?:art[ıi]r|s[ıi]n[ıi]r)|asgari [öo]deme (?:tutar|oran)")],
    ],
    haric: soz(`${CEZA_DAVASI}|doland[ıi]r|itiraz[ıi]n iptali|icra|menfi tespit|t[üu]ketici kredi|temerr[üu]t|ay[ıi]pl[ıi]|kefil|zaman ?a[şs][ıi]m`),
    konular: [
      [soz("faktoring"), "faktoring"],
      [soz("tasarruf finansman"), "tasarruf finansman"],
      [soz("kredi kart"), "kredi kartı"],
      [soz("bilgi sistem"), "bilgi sistemleri"],
      [soz("faaliyet iz(?:in|n)"), "faaliyet izni"],
    ],
  },
];

const EN_COK_KURUM = 2;
const CEZA_YARGISI_RE = soz(CEZA_YARGISI);

type Manifest = { kaynaklar: Record<string, unknown> };

const etkinMi = (kurum: string, m: Manifest): boolean => (m.kaynaklar[kurum] as { durum?: string } | undefined)?.durum === "aktif";

function cagri(k: Kural, metin: string): string {
  const bas = `${k.ad} için kurum_karari_ara(kurum:"${k.kurum}"`;
  if (k.konular === null) return `${bas})`;
  const sorgu = k.konular.find(([kalip]) => kalip.test(metin))?.[1];
  return sorgu === undefined ? `${bas}), sorgu'ya konuyu 1–3 sözcükle yazın` : `${bas}, sorgu:"${sorgu}")`;
}

/** Konu kurul kararı aranacak bir alansa tek satırlık not, değilse `null`. Yalnız etkin kurumlar, en çok ikisi; adı yazılan kurum öndedir. */
export function kurumIpucu(metin: string, m: Manifest): string | null {
  // `2026/6493` bir karar ya da esas numarasıdır, kanun numarası değil; `normalMetin` bölüyü sildiğinden önce atılır.
  const aranan = normalMetin(dislananlarsiz(metin).replace(/[0-9]+\s*\/\s*6493(?![0-9])|(?<![0-9])6493\s*\/\s*[0-9]+/g, " "));
  const etkin = KURALLAR.filter((k) => etkinMi(k.kurum, m));
  const adiGecen = CEZA_YARGISI_RE.test(aranan) ? [] : etkin.filter((k) => k.adi.test(aranan));
  const konusuUyan = etkin.filter((k) => !adiGecen.includes(k) && k.haric?.test(aranan) !== true && k.kosullar.some((hepsi) => hepsi.every((r) => r.test(aranan))));
  const cagrilar = [...adiGecen, ...konusuUyan].slice(0, EN_COK_KURUM).map((k) => cagri(k, aranan));
  return cagrilar.length === 0 ? null : `kurul kararları bu aramada yoktur, ayrıca bakın: ${cagrilar.join("; ")}`;
}
