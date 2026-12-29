// `karar_ara` metninde konunun yanına yazılan sonuç isteği ve daire adı (saf). Ajan ne aradığını da yazar: `kira tespit davası emsal karar`, `Yargıtay 3. Hukuk Dairesi kira tespit davası`. Kapı her sözcüğü zorunlu
// tuttuğundan bu sözler de kararın metninde aranır, konunun tam ifadesini de bozar (canlı, 23 Aralık 2026: iki sorguda da ilk iki kararda konu hiç geçmiyordu). Bu yüzden metnin BAŞINDAKİ ve SONUNDAKİ sonuç isteği
// aranmaz; daire ve mahkeme adı süzgeç olur. Not her birini söyler.
//
// KUŞKUDA METNE DOKUNULMAZ: dokunulmayan metin yazıldığı gibi aranır, yanlış süzgeç ise aranan kararı gizler. Girdi aynı nesne kalır:
// - çağıranın süzgeci (`uygun`) adı geçen mahkemeden başkasını da arıyorsa ya da onu aramıyorsa: çağıranın süzgeci her zaman üstündür;
// - ad başka bir mahkemenin ya da kurulun olabiliyorsa (`BASKA_MAHKEME`, istinaf anılan metin), var olmayan bir daireyse (`SON_DAIRE`), birden çok daire ya da iki mahkeme anılıyorsa;
// - söz ek almışsa (`Yargıtay kararının bağlayıcılığı`), yanındaki söze bağlıysa (`Yargıtay kararları ile çelişen hüküm`, `emsal karar araştırması`) ya da ortadaysa;
// - metin tırnak ya da esas/karar numarası taşıyorsa; sonuç isteği çıkınca geriye tek sözcük, daire adı çıkınca hiç sözcük kalmıyorsa.
//
// `karsi_tez_tara`nın konusu aynı sözlerle ve aynı kuşku kurallarıyla ayıklanır (`konuyuSadelestir`). Orada konunun sözcükleri kararda bir arada da aranır: kalan söz sonucu daha çok daraltır (30 ilgili karardan yalın
// konuyla 28'i, mahkeme adı eklenince 10'u, sonuna `emsal` eklenince 1'i kalıyordu; ölçüm 2026-12-25). Bu yüzden yalnız o alanda:
// - kenardaki yalın mahkeme adı süzgeç olur (`Danıştay imar para cezası`), sondaki yalın `emsal` ve `örnek` düşer;
// - sondaki `mahkeme kararları`, `yargı kararları`, `güncel kararlar` ve `AYM kararları` da düşer; yalın `kararları` kalır: `genel kurul kararları` konunun kendisidir;
// - konudaki ad `daire` alanıyla uyuşmuyorsa not bunu söyler;
// - geriye tek sözcük kalabilir (`ecrimisil Yargıtay kararları`); hiç konu kalmıyorsa girdi hatası verilir;
// - tırnaklı söz olduğu gibi kalır, dışındakiler ayıklanır.

import { aramaIfadesi, islecleri, TIRNAK } from "./arama-ifadesi";
import { daireCoz, daireNormal, type CozulenDaire, type DaireAlani } from "./daire-normal";
import type { KararAraGirdisi } from "./federasyon";
import { GirdiHatasi } from "./girdi-hatasi";
import { ALANLAR } from "./karar-sabitleri";
import { katla } from "./tr-uri";
import { aihmAdsiz } from "./aihm";
import { trKucuk } from "./turkce";

const ISTEK = new Set(["emsal", "ornek"]);
/** Yalnız düşen sözün hemen önündeyse onunla düşer: `güncel Yargıtay kararları`, `yerleşik içtihat`. */
const SIFAT = new Set(["guncel", "son", "yerlesik"]);
type Mahkeme = { ad: string; alanlar: readonly DaireAlani[]; /** Bedesten türleri (manifest testi korur). */ turler: readonly string[] };
const MAHKEMELER: ReadonlyMap<string, Mahkeme> = new Map<string, Mahkeme>([
  ["yargitay", { ad: "Yargıtay", alanlar: ["hukuk", "ceza"], turler: ["YARGITAYKARARI", "KYB"] }],
  ["danistay", { ad: "Danıştay", alanlar: ["idare"], turler: ["DANISTAYKARAR"] }],
]);
const benzersiz = (l: readonly string[]): string[] => [...new Set(l)];
const mahkemesi = (d: CozulenDaire): string => (d.alan === "idare" ? "danistay" : "yargitay");
/** Yalnız yalın ve iyelik biçimi: `kararının`, `kararlarla` konunun parçasıdır. */
const KARARI = new Set(["karari", "kararlari"]);
const KARAR = new Set(["karar", "kararlar", ...KARARI]);
const ICTIHAT = new Set(["ictihat", "ictihadi", "ictihatlar", "ictihatlari"]);
/** `mahkeme kararları`, `yargı kararları` önünde bunlar varsa kararın türü ya da niteliğidir, konunun kendisidir. */
const KARAR_TURU = new Set(
  ["yabanci", "uluslararasi", "yerel", "derece", "istinaf", "idari", "adli", "askeri", "anayasa", "idare", "vergi", "ceza", "kesin", "kesinlesmis", "celiskili", "celisen", "celisik", "aykiri", "baglayici", "ulke"],
);
/** `imar emsal` kat alanı oranı, `kira emsal` emsal kiradır: sondaki yalın `emsal` bunların ardında düşmez. */
const EMSALI_KONU = new Set(["imar", "kira", "yapi", "insaat", "kaks", "taks"]);
const AYM_SOZU =
  'bu araç canlı kaynakta yalnız Yargıtay ve Danıştay kararlarını arar, AYM kararı yalnız sıcak arşivden ve mahkeme ya da daire süzgeci yokken gelir; AYM kararı için karar_ara kullanın (mahkeme_duzeyi: ["anayasa"])';
/** Sonuç isteğini konuya bağlayan sözler: yalnız istek düştükten sonra kenarda kalmışlarsa düşer (kalan «ve» konunun tam ifadesini bozardı). */
const SONDA_BAGLAC = new Set(["hakkinda", "konusunda", "konulu", "iliskin", "dair", "ilgili", "ile", "ve", "veya"]);
const BASTA_BAGLAC = new Set(["ve", "veya"]);
/** Baştaki sözü ardındakine bağlayanlar: `Yargıtay kararları ile çelişen hüküm`, `Yargıtay kararı üzerine yeniden yargılama`. */
const BAGLI = new Set(
  ["ile", "gibi", "arasinda", "arasindaki", "uyarinca", "geregi", "geregince", "dogrultusunda", "isiginda", "karsisinda", "sonrasi", "olmadan", "uzerine", "aleyhine", "hakkinda", "gorusu"],
);
/** Yalnız tekil «kararı»nın hemen ardında bağlıdır (`Yargıtay kararı kesin mi`, `… kararı karşı oy gerekçesi`); başka yerde konunun ilk sözcüğüdür (`HGK kesin hüküm`, `emsal karar karşı dava`). */
const KARARINA_BAGLI = new Set(["kesin", "karsi"]);
/**
 * Yalın mahkeme adının ardında (iki sözcük) onu bir tamlamanın ya da daire adının parçası yapan sözler: `Yargıtay üyesi`, `Danıştay kararının …`, `Yargıtay 3. Hukuk Dairesinin …`. Konu olan benzerleri dışarıda kalır:
 * `ilamsız icra`, `genel kredi sözleşmesi`, `10 yıllık uzama süresi`.
 */
const MAHKEMENIN =
  /^(?:karar|ictiha|ilam(?:i|lari)|uye(?:si|leri)|baskan(?:i|lig|lar)|(?:c[. ]*|cumhuriyet )?(?:bas)?savci(?:si|lig|lari)|memur(?:u|unun|lari|larinin)(?: |$)|tetkik hakim|kanunu|denetimi|buyuk genel|genel kurul|\d{1,2}[ .]*(?:hukuk|ceza|daire|hd|cd))/u;
/** `emsal karar niteliği`, `emsal karar araştırması`: ardındaki söz iyelikliyse baştaki söz onun tamlayanı olabilir. */
const TAMLANAN = /(?:[iu]g[iu]|m[ae]si)$/u;
/**
 * Kurumu yazılmamış daire adının önündeki bu sözler onu başka mahkemenin ya da kurulun yapar (`İstanbul BAM 9. Hukuk Dairesi`, `İçtihadı Birleştirme Hukuk Genel Kurulu`) ya da kurumuyla çeliştirir (`Danıştay 9. Hukuk Dairesi`).
 * İller istinaf mahkemesi olanlardır (yerel arşiv örneğindekiler, Trabzon ve Van): `İzmir 14. HD` istinaf dairesi de olabilir.
 */
const BASKA_MAHKEME = new Set([
  ...["mahkemesi", "mahkemeleri", "birlestirme", ...MAHKEMELER.keys()],
  ...["adana", "ankara", "antalya", "bursa", "denizli", "diyarbakir", "erzurum", "gaziantep", "istanbul", "izmir", "kayseri", "konya", "sakarya", "samsun", "tekirdag", "trabzon", "van"],
]);
/** Metnin herhangi bir yerinde geçerse numaralı daire istinafın da olabilir (`Yargıtay` diye yazılmadıysa). */
const ISTINAF = new Set(["istinaf", "bam", "bim", "bolge"]);
/**
 * En büyük daire numarası, kapatılanlar dahil. Yerel arşiv örneğinde (18.523 yüksek yargı kararı) Yargıtay'ın 1–23. hukuk ve ceza dairelerinin hepsi görülüyor, daha büyüğü yok; Danıştay'da en büyüğü 15,
 * sınır kapatılmış 16. ve 17. daireler için 17.
 */
const SON_DAIRE: Readonly<Record<DaireAlani, number>> = { hukuk: 23, ceza: 23, idare: 17 };
/** `Yargıtay (Kapatılan) 15. Ceza Dairesi`, `Yargıtay Hukuk Daireleri Başkanlar Kurulu`. */
const DAIRE_AZAMI_SOZCUK = 6;
/** `9. ve 22. Hukuk Dairesi`, `9. Hukuk ve 12. Ceza Dairesi`. */
const DAIRE_BAGLACI = new Set(["ve", "veya", "yahut", "ile"]);
const DAIRE_SOZU = new Set(["hukuk", "ceza", "dairesi", "daire", "hd", "cd", "d"]);
const NUMARA = /\d{4}\s*\/\s*\d/u;
const SONDAKI_NOKTALAMA = /[,;:.?!…]+$/u;

/** `bas`–`son`: metindeki sözcük aralığı. */
type Soz = { bas: number; son: number; tur: "istek" | "baglac" | "daire"; mahkemeler: string[]; daire?: CozulenDaire; aym?: boolean };
type Ad = { bas: number; son: number; daire: CozulenDaire };

/** Konunun baş ve son sözlerini ayıklar. `notlar`: neyin aranmadığı, neyin süzgeç olduğu. `suzgec`: çağıranın yazmadığı, metinden kurulan süzgeç (`daire: 3. Hukuk Dairesi`); 0 sonuç onunla kesin «yok» değildir. */
export function metniSadelestir(g: KararAraGirdisi): { girdi: KararAraGirdisi; notlar: string[]; suzgec: string | null } {
  // Yalnız AİHM aramasında mahkemenin kendi adı da istek sözüdür; Türk mahkeme adları süzgece dönmez (düzey uymaz), konu olarak kalır.
  // Karışık düzeyde dokunulmaz: öbür kaynaklarda AİHM konunun kendisidir; HUDOC sözünü `federasyon.ts` ayıklar.
  const aihm = g.bedesten_turler === undefined && g.mahkeme_duzeyi?.every((d) => d === "aihm") === true && g.metin !== undefined;
  const adsiz = aihm ? aihmAdsiz(g.metin!) : g.metin;
  const { girdi, notlar, suzgec } = ayikla(adsiz === g.metin ? g : { ...g, metin: adsiz }, "metin");
  return { girdi, notlar: adsiz === g.metin ? notlar : ["metin: AİHM'in adı metinde aranmadı", ...notlar], suzgec };
}

/** `daire`: aramanın daire alanı, konudan kurulan süzgeç dahil. `suzgec`: yalnız konudan kurulduysa adı (`Danıştay`, `9. Hukuk Dairesi`). `notlar`: neyin aranmadığı, neyin süzgeç olduğu. */
export type KonuAyiklamasi = { konu: string; daire: string | undefined; suzgec: string | null; notlar: string[] };

/**
 * `karsi_tez_tara`nın konusu. `daire`: aracın daire alanı; mahkeme adı da olabilir (`Danıştay`).
 * @throws GirdiHatasi konuda aranacak sözcük yoksa, dışlaması okunamıyorsa ya da ayıklanınca geriye konu kalmıyorsa.
 */
export function konuyuSadelestir(konu: string, daire?: string): KonuAyiklamasi {
  aramaIfadesi(konu, { kip: "zorunlu", alan: "konu" }); // yalnız denetim
  const mahkeme = daire === undefined ? undefined : MAHKEMELER.get(daireNormal(daire));
  const { girdi, notlar, kurulan, bos, uyusmayan } = ayikla({ metin: konu, ...(mahkeme !== undefined ? { alan: [...mahkeme.alanlar] } : daire !== undefined ? { daire } : {}) }, "konu");
  if (bos)
    throw new GirdiHatasi([
      `konu: «${konu}» içinde aranacak konu yok: mahkeme ve daire adı, «emsal karar», «içtihat» gibi sözler metinde aranmaz. Konuyu 2–4 sözcükle yazın (örn. tahliye taahhüdü); mahkemeyi ya da daireyi daire alanına yazın, yalnız madde soruyorsanız konu alanını boş bırakın`,
    ]);
  const uyusmazlik = uyusmayan === null ? [] : [`konu: «${uyusmayan}» daire alanıyla uyuşmuyor: süzgeç yapılmadı, metinde arandı; adı konudan çıkarın ya da daire alanını değiştirin`];
  return { konu: girdi.metin!, daire: kurulan ?? daire, suzgec: kurulan, notlar: [...notlar, ...uyusmazlik] };
}

/** `kurulan`: metinden kurulan süzgecin yalın adı. `bos`: metin yalnız ayıklanan sözlerden oluşuyor. `uyusmayan`: çağıranın süzgeciyle uyuşmadığı için dokunulmayan mahkeme ya da daire adı. */
type Ayiklama = { girdi: KararAraGirdisi; notlar: string[]; suzgec: string | null; kurulan: string | null; bos: boolean; uyusmayan: string | null };

/** `alan`: sözün yazıldığı alan; `konu`nun ayrıldığı yerler dosya başında. */
function ayikla(g: KararAraGirdisi, alan: "metin" | "konu"): Ayiklama {
  const ayni: Ayiklama = { girdi: g, notlar: [], suzgec: null, kurulan: null, bos: false, uyusmayan: null };
  const konuda = alan === "konu";
  const sifatlar = konuda ? new Set([...SIFAT, "yeni"]) : SIFAT;
  const metin = g.metin;
  if (metin === undefined || NUMARA.test(metin) || (!konuda && islecleri(metin).tirnaktan !== null)) return ayni;

  const parcalar = [...metin.matchAll(/\S+/gu)];
  /** Tırnak çiftleri (yalnız konuda; tırnaklı `metin` buraya gelmez). Kapanmamış tırnak `aramaIfadesi`nde olduğu gibi tırnak sayılmaz. */
  const tirnaklar = konuda ? [...metin.matchAll(TIRNAK)].map((m) => m.index) : [];
  const tirnakli = parcalar.map(({ 0: p, index }) => tirnaklar.some((ac, i) => i % 2 === 0 && tirnaklar[i + 1] !== undefined && ac < index + p.length && tirnaklar[i + 1]! >= index));
  /** Karşılaştırma biçimi: ASCII küçük harf, kenar noktalaması atılmış. İşaretli (`-HGK`) ve tırnaklı sözcük boş kalır, hiçbir sözle eşleşmez. */
  const sozcukler = parcalar.map(([p], i) => (tirnakli[i] || /^[+\-‐‑−–—!]/u.test(p) ? "" : katla(trKucuk(p)).replace(/^[^a-z0-9]+|[^a-z0-9]+$/gu, "")));
  const yaz = (bas: number, son: number): string => metin.slice(parcalar[bas]!.index, parcalar[son - 1]!.index + parcalar[son - 1]![0].length);
  const sozcukMu = (i: number): boolean => /[\p{L}\p{N}]/u.test(parcalar[i]![0]);
  /** Sözcük kendinden öncekine bağlı mı? */
  const bagliMi = (i: number): boolean => i < sozcukler.length && (BAGLI.has(sozcukler[i]!) || TAMLANAN.test(sozcukler[i]!) || (KARARINA_BAGLI.has(sozcukler[i]!) && sozcukler[i - 1] === "karari"));

  let bas = 0;
  let son = parcalar.length;
  const cikan: Soz[] = [];
  let bos = false;
  let daire = g.daire === undefined ? undefined : (daireCoz(g.daire) ?? null);

  /** Çağıranın süzgeçleri bu mahkemelerin her birini arıyor, başka bir şey aramıyor mu? */
  const uygun = (adlar: readonly string[]): boolean => {
    const liste = adlar.map((m) => MAHKEMELER.get(m)!);
    const tutar = (secilen: readonly string[] | undefined, al: (m: Mahkeme) => readonly string[]): boolean =>
      secilen === undefined || (secilen.every((x) => liste.some((m) => al(m).includes(x))) && liste.every((m) => al(m).some((x) => secilen.includes(x))));
    return (
      g.mahkeme_turu === undefined &&
      (g.mahkeme_duzeyi ?? []).every((d) => d === "yuksek_yargi") &&
      tutar(g.alan, (m) => m.alanlar) &&
      tutar(g.bedesten_turler, (m) => m.turler) &&
      (daire === undefined || (daire !== null && liste.every((m) => m.alanlar.includes(daire!.alan))))
    );
  };

  let uyusmayan: string | null = null;
  /** Aralıktaki ad süzgeç olabilir mi? Olamıyorsa adı tutar. */
  const uyusur = (olur: boolean, a: number, b: number): boolean => {
    if (!olur) uyusmayan ??= yaz(a, b).replace(SONDAKI_NOKTALAMA, "");
    return olur;
  };

  /** Aralık bir daire ya da kurul adı mı? Kesin olmayan adı da okur (var olmayan numara, `20 CD`); «3 daire» üç konuttur, yalnız Danıştay'ınki daire sayılır. */
  const oku = (a: number, b: number): CozulenDaire | null => {
    if (sozcukler.slice(a, b).includes("")) return null;
    const d = daireCoz(yaz(a, b).replace(/[,;:]+$/u, ""));
    return d !== null && /^\d+\. Daire$/u.test(d.ad) && sozcukler[a] !== "danistay" ? null : d;
  };
  const adlariBul = (a: number, b: number): Ad[] => {
    const adlar: Ad[] = [];
    for (let i = a; i < b; i++) {
      for (let n = Math.min(DAIRE_AZAMI_SOZCUK, b - i); n > 0; n--) {
        const d = oku(i, i + n);
        if (d === null) continue;
        adlar.push({ bas: i, son: i + n, daire: d });
        i += n - 1;
        break;
      }
    }
    return adlar;
  };
  /** Birden çok daire anılıyorsa hepsini kapsayan aralık: iki ayrı ad, ya da adın yanında bağlaçla, virgülle duran ikinci numara. */
  const cokluBul = (adlar: readonly Ad[]): { bas: number; son: number } | null => {
    if (benzersiz(adlar.map((x) => x.daire.ad)).length > 1) return { bas: adlar[0]!.bas, son: adlar.at(-1)!.son };
    const ayirici = (i: number): boolean => DAIRE_BAGLACI.has(sozcukler[i]!) || !sozcukMu(i);
    const ayrili = (i: number): boolean => /[,;/&]$/u.test(parcalar[i]![0]);
    const numara = (i: number): boolean => /^\d{1,2}$/u.test(sozcukler[i] ?? "") && +sozcukler[i]! <= SON_DAIRE.hukuk; // `TBK 49, 4. HD` tek dairedir
    for (const ad of adlar) {
      let a = ad.bas - 1;
      while (a >= 0 && ayirici(a)) a--;
      const solda = a >= 0 && (a < ad.bas - 1 || ayrili(a));
      if (solda && DAIRE_SOZU.has(sozcukler[a]!)) a--;
      if (solda && numara(a)) return { bas: a, son: ad.son };
      let b = ad.son;
      while (b < sozcukler.length && ayirici(b)) b++;
      if ((b > ad.son || ayrili(ad.son - 1)) && numara(b) && (b === sozcukler.length - 1 || DAIRE_SOZU.has(sozcukler[b + 1]!))) {
        do b++;
        while (DAIRE_SOZU.has(sozcukler[b] ?? ""));
        return { bas: ad.bas, son: b };
      }
    }
    return null;
  };

  /** Sözü, kenarda bıraktığı bağlaç ve noktalamayla birlikte çıkarır; geriye sözcük kalmıyorsa çıkarmaz. */
  const cikar = (s: Soz): boolean => {
    const atilir = (i: number, baglaclar: ReadonlySet<string>): boolean => !tirnakli[i] && (baglaclar.has(sozcukler[i]!) || !sozcukMu(i));
    const bastan = s.bas === bas;
    let b = bastan ? s.son : bas;
    const eskiSon = bastan ? son : s.bas;
    let e = eskiSon;
    while (b < e && atilir(b, BASTA_BAGLAC)) b++;
    while (e > b && atilir(e - 1, SONDA_BAGLAC)) e--;
    if (e === b) {
      bos = konuda;
      return false;
    }
    if (bastan) {
      s.son = b;
      if (e < eskiSon) cikan.push({ bas: e, son: eskiSon, tur: "baglac", mahkemeler: [] });
    } else s.bas = e;
    [bas, son] = [b, e];
    cikan.push(s);
    return true;
  };
  /** Sondaki sözün hemen önündeki sıfatla birlikte başlangıcı: `en güncel Yargıtay kararları`. */
  const sifatli = (a: number): number => {
    let i = a;
    while (i > bas && sifatlar.has(sozcukler[i - 1]!)) i--;
    return i < a && i > bas && sozcukler[i - 1] === "en" ? i - 1 : i;
  };

  /** Baştaki ya da sondaki sonuç isteği: `emsal karar`, `Yargıtay kararları`, `emsal Yargıtay içtihatları` … */
  const istekBul = (bastan: boolean): Soz | null => {
    const nitelik = (i: number): boolean => i >= bas && i < son && (ISTEK.has(sozcukler[i]!) || MAHKEMELER.has(sozcukler[i]!));
    const iki = (i: number): boolean => MAHKEMELER.has(sozcukler[i - 1] ?? "") && sozcukler[i] === "ve" && MAHKEMELER.has(sozcukler[i + 1] ?? ""); // `Yargıtay ve Danıştay`
    let a = bas;
    let b = son;
    if (bastan) {
      if (sozcukler[a] === "en" && sifatlar.has(sozcukler[a + 1] ?? "")) a++;
      while (sifatlar.has(sozcukler[a] ?? "")) a++;
      b = a;
      while (nitelik(b) || iki(b)) b++;
      b++;
    } else {
      a = son - 1;
      while (nitelik(a - 1) || iki(a - 1)) a--;
    }
    const ad = sozcukler[b - 1];
    if (ad === undefined || a < bas || b > son || (bastan ? bagliMi(b) : sozcukler[a - 1] === "askeri")) return null;
    const nitelikler = sozcukler.slice(a, b - 1);
    const mahkemeler = nitelikler.filter((x) => MAHKEMELER.has(x));
    const yalin = konuda && ISTEK.has(ad) && !(ad === "emsal" && EMSALI_KONU.has(sozcukler[b - 2] ?? "")); // yalnız sonda: baştaki `emsal kira bedeli` konunun kendisidir
    const istek = yalin || (nitelikler.some((x) => ISTEK.has(x)) ? KARAR.has(ad) : mahkemeler.length > 0 && KARARI.has(ad));
    if ((!istek && (bastan || !ICTIHAT.has(ad))) || (mahkemeler.length > 0 && !uyusur(uygun(mahkemeler), a, b))) return null;
    return { bas: bastan ? bas : sifatli(a), son: b, tur: "istek", mahkemeler };
  };

  /** Baştaki ya da sondaki daire adı; en uzun okunuş geçerlidir (`Yargıtay 3. Hukuk Dairesi`, `3. Hukuk Dairesi` değil). */
  const daireBul = (bastan: boolean): Soz | null => {
    const ekli = !bastan && KARARI.has(sozcukler[son - 1]!) ? 1 : 0; // `… 3. Hukuk Dairesi kararları`
    for (let n = Math.min(DAIRE_AZAMI_SOZCUK, son - bas - ekli); n > 0; n--) {
      const a = bastan ? bas : son - ekli - n;
      const b = a + n;
      const d = oku(a, b);
      if (d === null) continue;
      const sonu = bastan && KARARI.has(sozcukler[b] ?? "") ? b + 1 : b + ekli; // `HGK kararı …`
      const kurumlu = MAHKEMELER.has(sozcukler[a]!); // `İstanbul Yargıtay 14. HD`: önündeki il konunun parçasıdır
      if (bastan ? bagliMi(sonu) || sozcukler[sonu]?.startsWith("karar") === true : a > bas && (sozcukler[a - 1] === "askeri" || (!kurumlu && BASKA_MAHKEME.has(sozcukler[a - 1]!)))) return null; // `HGK kararının …`
      const no = Number.parseInt(d.ad, 10); // kurulda NaN
      if (no > SON_DAIRE[d.alan]) return null;
      if (no > 0 && !kurumlu && (sozcukler.some((x) => ISTINAF.has(x)) || (sozcukler[b - 1]!.endsWith("cd") && !/^\d+\./u.test(parcalar[a]![0])))) return null; // `20 CD` yirmi disk de olabilir
      return uyusur(uygun([mahkemesi(d)]) && (g.alan === undefined || g.alan.includes(d.alan)) && (daire === undefined || daire!.ad === d.ad), a, b) ? { bas: ekli === 1 ? sifatli(a) : a, son: sonu, tur: "daire", mahkemeler: [], daire: d } : null;
    }
    return null;
  };

  const daireAdlari = adlariBul(0, sozcukler.length);
  /** Konunun başındaki ya da sonundaki yalın mahkeme adı: `Danıştay imar para cezası`. Okunan ama süzgeç olamayan daire ya da kurul adının (`Yargıtay HGK kararının …`) parçasına dokunulmaz. */
  const mahkemeBul = (bastan: boolean): Soz | null => {
    const i = bastan ? bas : son - 1;
    const ad = sozcukler[i]!;
    if (!MAHKEMELER.has(ad) || daireAdlari.some((x) => x.bas <= i && i < x.son)) return null;
    if (bastan ? bagliMi(i + 1) || MAHKEMENIN.test(sozcukler.slice(i + 1, i + 3).join(" ")) : sozcukler[i - 1] === "askeri") return null;
    return uyusur(uygun([ad]), i, i + 1) ? { bas: bastan ? i : sifatli(i), son: i + 1, tur: "istek", mahkemeler: [ad] } : null;
  };
  /** Konunun sonundaki, `istekBul`un tanımadığı karar isteği: `AYM kararları`, `AYM ve Yargıtay kararları`, `mahkeme kararları`, `yüksek yargı kararları`, `güncel kararlar`. */
  const kararlarBul = (bastan: boolean): Soz | null => {
    const ad = sozcukler[son - 1]!;
    const kararlar = ad.startsWith("kararlar") && KARAR.has(ad);
    if (bastan || !(kararlar || ICTIHAT.has(ad))) return null;
    const onceki = (i: number): string => (i > bas ? sozcukler[i - 1]! : "");
    /** `i`den önce biten mahkeme adının sözcük sayısı. */
    const mahkemeAdi = (i: number): number => (MAHKEMELER.has(onceki(i)) || onceki(i) === "aym" ? 1 : onceki(i) === "mahkemesi" && onceki(i - 1) === "anayasa" ? 2 : 0);
    let a = son - 1;
    const mahkemeler: string[] = [];
    let aym = false;
    for (;;) {
      const n = mahkemeAdi(a);
      if (n > 0) {
        if (MAHKEMELER.has(onceki(a))) mahkemeler.push(onceki(a));
        else aym = true;
        a -= n;
      } else if (a < son - 1 && onceki(a) === "ve" && mahkemeAdi(a - 1) > 0) a--;
      else break;
    }
    if (aym) return mahkemeler.length > 0 && !uyusur(uygun(mahkemeler), a, son) ? null : { bas: sifatli(a), son, tur: "istek", mahkemeler, aym };
    if (!kararlar || mahkemeler.length > 0) return null;
    const mahkemeli = ad === "kararlari" && (onceki(a) === "mahkeme" || onceki(a) === "yargi");
    if (mahkemeli) a -= onceki(a - 1) === "yuksek" ? 2 : 1;
    a = sifatli(a);
    return a < son - 1 && !(mahkemeli && KARAR_TURU.has(onceki(a))) ? { bas: a, son, tur: "istek", mahkemeler: [] } : null;
  };
  const coklu = cokluBul(daireAdlari);
  if (coklu !== null) {
    if (g.daire !== undefined || !uygun(benzersiz(daireAdlari.map((x) => mahkemesi(x.daire)))) || bagliMi(coklu.son)) return ayni;
    const soz = yaz(coklu.bas, coklu.son).replace(SONDAKI_NOKTALAMA, "");
    return { ...ayni, notlar: [`${alan}: «${soz}» birden çok daire adı olarak okundu: süzgeç kurulmadı, ${alan} yazıldığı gibi arandı; her daire için daire alanıyla ayrı arayın`] };
  }

  for (let surer = true; surer; ) {
    surer = false;
    uyusmayan = null; // son turda hiçbir söz düşmez: not yalnız konuda kalan adı anlatır
    for (const bastan of [false, true]) {
      for (const bul of konuda ? [daireBul, kararlarBul, istekBul, mahkemeBul] : [daireBul, istekBul]) {
        const s = bul(bastan);
        if (s === null || !cikar(s)) continue;
        if (s.daire !== undefined) daire = s.daire;
        surer = true;
      }
    }
  }
  if (bos || cikan.length === 0) return { ...ayni, bos, uyusmayan };
  const kalan = yaz(bas, son).replace(/[,;:]+$/u, "");
  const aranan = parcalar.slice(bas, son).filter(([p]) => /[\p{L}\p{N}]/u.test(p) && !/^[\-‐‑−–—!]/u.test(p));
  if (!konuda && aranan.length < 2 && cikan.some((s) => s.tur === "istek")) return ayni; // `emsal karar niteliği`, `çelişkili Yargıtay kararları`
  try {
    aramaIfadesi(kalan, { kip: "zorunlu" });
  } catch {
    return { ...ayni, bos: konuda }; // geriye yalnız dışlanan sözcük kaldı
  }

  const girdi: KararAraGirdisi = { ...g, metin: kalan };
  let suzgec: string | null = null;
  let kurulan: string | null = null;
  let mahkeme: string | undefined;
  const anilan = cikan.flatMap((s) => s.mahkemeler);
  if (g.daire === undefined && daire) {
    girdi.daire = daire.ad;
    mahkeme = mahkemesi(daire);
    kurulan = daire.ad;
    suzgec = `daire: ${daire.ad}`;
  } else if (g.daire === undefined && g.alan === undefined && g.bedesten_turler === undefined && benzersiz(anilan).length === 1) {
    mahkeme = anilan[0]!;
    girdi.alan = ALANLAR.filter((x) => MAHKEMELER.get(mahkeme!)!.alanlar.includes(x));
    kurulan = MAHKEMELER.get(mahkeme)!.ad;
    suzgec = konuda ? `daire: ${kurulan}` : `alan: ${JSON.stringify(girdi.alan)}`; // `karsi_tez_tara`da mahkeme adı daire alanına yazılır
  }
  // Metin öbür mahkemeyi de anıyorsa süzgeç onun kararlarını gizlerdi.
  if (suzgec !== null && [...anilan, ...sozcukler.slice(bas, son), ...adlariBul(bas, son).map((x) => mahkemesi(x.daire))].some((x) => MAHKEMELER.has(x) && x !== mahkeme)) return ayni;

  const notlar = cikan
    .sort((x, y) => (x.daire === undefined ? 0 : 1) - (y.daire === undefined ? 0 : 1) || x.bas - y.bas)
    .map((s) => {
      const soz = `${alan}: «${yaz(s.bas, s.son).replace(SONDAKI_NOKTALAMA, "")}» aranmadı`;
      if (s.daire === undefined && s.mahkemeler.length === 0) return s.aym === true ? `${soz}: ${AYM_SOZU}` : `${soz}; aramak için tırnak içinde yazın`;
      const kuran = suzgec !== null && (s.daire !== undefined || girdi.daire === undefined);
      return kuran ? `${soz}, süzgeç ${alan}${konuda ? "dan" : "den"} kuruldu: ${suzgec}; süzgeci kaldırmak için adı ${alan}${konuda ? "dan" : "den"} çıkarın` : `${soz}: arama zaten onunla sınırlı`;
    });
  if (cikan.some((s) => s.aym === true && s.mahkemeler.length > 0)) notlar.push(`${alan}: ${AYM_SOZU}`);
  return { girdi, notlar, suzgec, kurulan, bos: false, uyusmayan };
}
