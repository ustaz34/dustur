// AİHM (HUDOC) kararlarının kapı tarafı: başvuru numarası, kimlik, bağlantı, arama gövdesi ve her yanıttaki not. Kaynağı okuyan `kaynak/adaptorler/hudoc.ts`dir; bu modül açılışta yüklenir, kaynak katmanını çağırmaz.
// Koşul: `docs/izinler/hudoc-2026-12-29.md` (yalnız kendi kullanımı, atıf zorunlu).

export const AIHM_DUZEYI = "aihm";
const SITE = "https://hudoc.echr.coe.int/";

/** `61496/08` ya da `61496/2008`: sıra / yıl. */
const NUMARA = "[0-9]{1,6}/(?:(?:19|20)[0-9]{2}|[0-9]{2})";
const ONEK = "(?:[Bb]aşvuru (?:(?:[Nn]o|[Nn]umarası)[.:]? ?)?|[Bb]\\.? ?[Nn][Oo][.:]? ?|[Nn][Oo][Ss]?[.:]? ?)?";
/** `esas_no`nun AİHM biçimi: numaralar ayraçsız birleşemez, bu yüzden geri izleme yoktur. */
export const BASVURU_KALIBI = new RegExp(`^${ONEK}${NUMARA}(?:(?: ?[,;] ?| ve | and )${ONEK}${NUMARA}){0,19}$`);
/** `2008/1950` yılı başta yazılmış (Türk mahkemesi biçimi) numaradır: son iki hanesi başvuru yılı sayılmaz. */
const YIL_BASTA = /(?<![0-9])(?:19|20)[0-9]{2}\/(?:19|20)[0-9]{2}/;
/** Yazılan numaralar; AİHM biçimi değilse `null`. */
export const basvuruNumaralari = (yazi: string): string[] | null => (BASVURU_KALIBI.test(yazi.trim()) && !YIL_BASTA.test(yazi) ? [...new Set(yazi.match(new RegExp(NUMARA, "g"))!.map((n) => n.replace(/\/(?:19|20)(?=[0-9]{2}$)/, "/")))] : null);

/** Başvuru numarasının yıl olabilecek parçası: ilk başvurular 1955'tedir. */
const yilMi = (parca: string): boolean => Number(parca) >= 1955 && Number(parca) <= 2099;
/** Başvuru numarası yazımında iki yanı da dört haneli olan numaranın doğru yazımı; yazı başvuru numarası biçiminde değilse ya da öyle numara yoksa `null`. */
export function tersYazimIpucu(yazi: string): string | null {
  if (!BASVURU_KALIBI.test(yazi.trim())) return null;
  const onerilen = (yazi.match(new RegExp(NUMARA, "g")) ?? []).flatMap((n) => {
    if (!YIL_BASTA.test(n)) return [];
    const [a, b] = n.split("/") as [string, string];
    const yazimlar = [...(yilMi(b) ? [`${a}/${b.slice(2)}`] : []), ...(yilMi(a) ? [`${b}/${a.slice(2)}`] : [])];
    return yazimlar.length === 0 ? [] : [`«${n}» yerine ${[...new Set(yazimlar)].join(" ya da ")} yazın`];
  });
  return onerilen.length === 0 ? null : `AİHM başvuru numarası sıra/yıl biçimindedir, yıl iki hanelidir: ${onerilen.join("; ")}`;
}

const ITEMID = "00[0-9]-[0-9]{3,9}";
const KIMLIK = new RegExp(`^(?:hudoc:)?(${ITEMID})$`);
const ADRES = /^https?:\/\/hudoc\.echr\.coe\.int\//i;
const ADRESTEKI = new RegExp(`(?:[?&#]i=|"itemid":\\[?")(${ITEMID})(?![0-9])`);

/** `hudoc:001-254414`, `001-254414` ya da HUDOC adresi → `001-254414`; değilse `null`. */
export function aihmKimligi(yazi: string): string | null {
  const m = KIMLIK.exec(yazi);
  if (m !== null) return m[1]!;
  if (!ADRES.test(yazi)) return null;
  let cozulmus = yazi;
  try {
    cozulmus = decodeURIComponent(yazi);
  } catch {
    // bozuk yüzde kodu: yazıldığı gibi bakılır
  }
  return ADRESTEKI.exec(cozulmus.replace(/\s/g, ""))?.[1] ?? null;
}

export const aihmBaglantisi = (itemid: string, dil: string | null = "TUR"): string => `${SITE}${dil === "TUR" ? "tur" : dil === "FRE" ? "fre" : "eng"}?i=${itemid}`;

const ATIF_NOTU = "© ECHR-CEDH; yalnız kendi kullanımınız için.";

type Belgeli = { readonly aihm?: { dil: string | null; ceviren: string | null } | undefined };
/** Her AİHM yanıtındaki not. Türkçe metin varsa resmî olmadığı ve (biliniyorsa) çevireni de söylenir. */
export function aihmNotu(kunyeler: readonly Belgeli[]): string {
  const turkce = kunyeler.filter((k) => k.aihm?.dil === "TUR");
  if (turkce.length === 0) return ATIF_NOTU;
  const cevirenler = [...new Set(turkce.flatMap((k) => k.aihm!.ceviren ?? []))];
  return `${ATIF_NOTU} Türkçe metin ${cevirenler.length === 0 ? "resmî olmayan bir çeviridir" : `${cevirenler.join("; ")} çevirisidir`}, AİHM'in resmî metni İngilizce ya da Fransızcadır.`;
}
export const AIHM_YEDEK_NOTU = "Türkçe metin bulunamadı; İngilizce/Fransızca metinler";
export const AIHM_DUZEY_NOTU = 'aihm: sorgulanmadı; esas_no başvuru numarasıdır (örn. 61496/08). AİHM için yalnız mahkeme_duzeyi: ["aihm"] ile sorun';
export const AIHM_BOS_NOTU =
  "aihm: Türkçe metinlerde ve aynı sözle İngilizce/Fransızca metinlerde bulunamadı; Türkçe söz öbür dillerde sonuç vermez: İngilizce terimle ya da başvuru numarasıyla yineleyin. Bu, AİHM'de karar yok demek değildir";
export const AIHM_TEKRAR_NOTU = "aihm: aynı kararın çevirileri tek sonuçta (öbür kimlikler es_kimlikler'de); toplam HUDOC kayıt sayısıdır, karar sayısı değil";
export const AIHM_TAVAN_NOTU = "aihm: HUDOC'ta bu numarada daha çok kayıt var, yalnız ilk 50 kayıt okundu; toplam, okunanlardan çıkan sonuç sayısıdır";
export const aihmOzetNotu = (basvuru: string | undefined): string =>
  `aihm: bu bir özettir, kararın kendisi değildir${basvuru === undefined ? "" : `; tam metin: karar_ara, mahkeme_duzeyi: ["aihm"], esas_no: "${basvuru}"`}`;
/** Aramada zorunlu sözcük sayılmaması gereken mahkeme adı (ardındaki «kararı», «içtihadı» ile). */
const AIHM_ADI = /(?<!\p{L})(?:a[iİı]hm|avrupa [iİ]nsan hakları mahkemesi)(?:[’']\p{L}{1,6})?(?: (?:karar|içtiha[dt])\p{L}{0,8})?(?!\p{L})/giu;
/** Mahkeme adı ayıklanmış metin; geriye söz kalmıyorsa ya da tırnaklı öbek varsa yazıldığı gibi. */
export function aihmAdsiz(metin: string): string {
  if (metin.includes('"')) return metin;
  const kalan = metin.replace(AIHM_ADI, " ").replace(/\s+/g, " ").trim();
  return kalan === "" ? metin : kalan;
}

export const aihmAtlananNotu = (n: number, adlar: readonly string[] | undefined): string => `aihm: ${n} kayıt karar biçiminde değil (basın bülteni olabilir), atlandı${adlar === undefined ? "" : ` (${adlar.join(", ")})`}`;
/** Metin alınamadığında: yokluk değildir. */
export const aihmOkunamadiNotu = (itemid: string, yok: boolean): string =>
  `aihm: ${yok ? "bu kimlikle HUDOC'ta belge bulunamadı" : "metin okunamadı"}; bu, karar yok demek değildir. Resmî bağlantı: ${aihmBaglantisi(itemid)}`;
