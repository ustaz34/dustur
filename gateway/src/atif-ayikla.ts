// Atıf tipi ve atıf ayıklayıcı (Task 16).
//
// `atiflariAyikla(metin)` serbest metindeki karar ve kanun atıflarını ayıklar. Çıktı `kunye_dogrula`nın girdisidir (`Atif`); `karar_getir`'in iskelet
// (`skeleton`) özetindeki "Atıflar" satırı da `atifMetni` ile bundan üretilir.
//
// --- Kalıplar (brief) ----------------------------------------------------------------------------------------------------
// Bütün eşleşmeler büyük-küçük harf duyarsızdır ve Türkçe harfler önce `katla` ile katlanır (`İ`, `I`, `ı`, `i` → `i`; `ş`→`s` …): "DAİRESİ",
// "Dairesi" ve "Yargitay" yazımı aynı kalıba düşer. Ayıklama katlanmış kopya üzerinde yapılır; çıktı değerleri kalıplardan değil tablolardan gelir.
//   Karar    = daire + esas + karar (üçü de zorunlu; adrese çevrilemeyen yarım atıf ayıklanmaz):
//     kurum  : "Yargıtay|Yarg.|Y. N. Hukuk|Ceza Dairesi|HD|CD", "HGK"/"YHGK", "CGK"/"YCGK", "Danıştay N. Daire(si)|D.", "İDDK"/"VDDK" ("İDDGK") ve kurulların açık adları. Sıra rakamla
//              ya da sözcükle ("On İkinci", "Onikinci") yazılır; "(Kapatılan)" gibi nitelemeler atlanır. Kısaltma ("9. HD") kurum adı olmadan da okunur, açık ad okunmaz ("9. Hukuk
//              Dairesi" BAM'da da vardır: gerçek kararlarda kurum adı yazmadan anılan 1.463 açık adın 1.370'i BAM dairesiydi). Kısaltma da istinafı anlatabilir: önünde BAM kenti,
//              aynı cümlede "BAM" ya da "istinaf" varsa veya sırası Yargıtay'ın 23, Danıştay'ın 17 dairesini aşıyorsa atıf üretmez. "AYİM 1. D.", "Sayıştay 5. D." de üretmez.
//              Numara kendinden önceki EN YAKIN kurumundur; hemen ardında "sayılı <kurum>" yazıyorsa o kurumun, sahipsizse ardından ayraçla kapanan dairenindir ("2019/1 E., 2020/2 K.
//              (Yargıtay 9. HD)"). Alt mahkeme, BAM/BİM, "Dairemizin", başka kurul, içtihadı birleştirme ve hukuk/ceza yazmayan Yargıtay dairesi atıf üretmeyen kurumdur (`ENGEL`):
//              ardındaki numara daha öndeki daireye yazılmaz. Daireyle numara arasında yalnız izinli söz durabilir (`DAIRE_ARASI`): "9. HD'nin bozması üzerine … 2019/1 E."deki numara
//              dairenin değildir, sayılır.
//     numara : işaret iki numarada da önde ("E. 2021/1, K. 2022/2", "Esas No: … Karar No: …") ya da ikisinde de arkadadır ("2021/1 E., 2022/2 K.", "2021/1 Esas, 2022/2 sayılı kararı");
//              karışmaz. İşaretsiz çift ("2025/1-2026/2") yalnız daire adının ve tarihin hemen ardında okunur. Esas daireyi ≤ 80, karar esası ≤ 40 karakter içinde ve aynı cümlede izler
//              (kısaltma noktası cümleyi bitirmez). Aynı dairenin art arda numaraları ("… K., 2021/3 E., 2022/4 K.") ayrı atıflardır. Genel Kurul yazımı "2017/11-10" → "2017/10" (bkz.
//              `No`). Yılı yazılmamış karar numarası ("2010/8-231 E. 255 K.", "12.3.1996, 22567/5678"), tireli numara ("2025-6564 E.") ve iki haneli yıl ("E. 25/6564") tamamlanmaz: atıf
//              üretmez, sayılır. "9. HD ve 22. HD kararları: …"ndaki numara iki daireye de yazılmaz, sayılır.
//     tarih  : isteğe bağlı ("12.03.2025", "12/3/2025", "12-3-2025", "12 Mart 2025", "T. …", "K.T. …", "… T."). Esas numarasından ya da daire adından HEMEN önce yazılmışsa atfın kendi
//              iddiasıdır, olduğu gibi alınır (yanlışsa doğrulama gösterir). Karar numarasından HEMEN sonra yazılmışsa ancak yılı karar yılını tutuyorsa alınır: orada başka bir belgenin
//              tarihi de yazabilir. "… tarihinde kesinleşti" gibi olay tarihi ve geçersiz takvim günü alınmaz.
//   Kanun    = kanun + madde (ikisi de zorunlu). Üç adım: kanunu anan yerler (çapa), madde ifadeleri, maddeyi kanuna bağlama.
//     kanun  : "6098 sayılı … Kanunu|Yasası|TBK", "6098 S.K.", "6098 sayılı K.nun", tablodaki ad ya da kısaltma (`kanun-adlari.ts`) ve ekli yazımları ("TBK'nın", "HUMK nun", "T.C.K."); numara ayraçta
//              ("KVKK (6698)") ve sonra da ("Kanun No: 6098") olur. "Sayılı"sız numara iki yerde kanundur: hemen ardında madde işareti varsa ("6563 m.9/1"; dört haneli ve biliniyorsa: tabloda ya da metinde "sayılı" ile
//              anılmış; yıla benzeyen 2004 ancak atıf sözü orada bitiyorsa ve önünde tarih sözü yoksa) ve o adı taşıyan bir kanunun numarası ada bitişikse ("5237 TCK'nın 312", "765 TCK 102/4"). "Irak İş Kanunu", "Deniz İş Kanunu" tablodaki kanun değildir.
//              Metindeki tanım tablodan önce gelir: "6762 sayılı TTK" geçen metinde TTK 6762'dir (birden çok tanımda en yakın önceki). İstisnalar: "765 sayılı TCK" yalnız kendi
//              cümlesinde tanımlar (`CUMLESIYLE_SINIRLI`); "6762 sayılı eTTK" yalın "TTK"yi hiç, "6762 sayılı mülga TTK" kendi cümlesinde tanımlamaz (`tanimla`); tablonun o ad için
//              bilmediği numara ("5275 sayılı CMK") yazım hatasıdır, hiç tanımlamaz. Kısaltmayı başka bir kanunla paylaşan ad (TMK: 3713, KMK: 5607) ancak metin öbürünü ne numarasıyla ne adıyla anıyorsa tablodakidir (`oburuAnilanlar`).
//              Numarası başka bir cümledeki tanımdan gelen ve tablonun başka numara verdiği atıf ayrıca işaretlenir (`tanimdanGelen`): çağıran ona "yok" demez. Tabloda olmayan ya da çok
//              anlamlı kısaltma ("BK") yalnız metinde tanımlıysa çözülür. "Aynı Kanun'un", "mülga TTK" gibi numarası bilinmeyen kanun da çapadır: atıf üretmez, ama
//              ardındaki maddenin daha öndeki kanuna yazılmasını engeller.
//     madde  : "347. madde(si)", "347 nci/'inci maddesi", "m. 347", "md. 347", "madde 347"; liste ("17, 18 ve 21. maddeleri") ayrı atıflar, aralık ("18-21") iki uç olur.
//              "§ 5" ve "art. 5" de madde işaretidir; "05/12/2013, § 43" ise kararın paragrafıdır. "Madde 53 Yıllık ücretli izin"deki söz başlıktır, "madde 5 yıl"daki birim olabilir: sayılır.
//              Kısaltmadan sonra çıplak sayı da maddedir ("CMK 231", "(HMK/222)", "TBK: 49", "TBK, 475/1"); yıl, tarih, miktar, telefon, sıra numarası, "sayılı" ve "/YYYY" değilse.
//              "Madde" sütunu olan tablonun sayısı ("| TBK | 49 |") da maddedir. Açık adın ardındaki sayı ancak "hükm…" izliyorsa maddedir ("Anayasa'nın 90/5 hükmü"); öbürleri
//              ("Anayasa 36/1", "TMK (2)") sayılır.
//              "N/M" madde N, fıkra M demektir: M asla madde numarası olmaz. Harf özgün metinde BÜYÜKSE maddeye aittir ("8/A", "53/Ç", fıkrasıyla "8/A-2", "18/A(2)", "18/A.2"); küçükse
//              ya da ardından yine harf geliyorsa benttir ve atılır ("5/a" → 5, "125/D-l" → 125).
//              Ek, geçici, muvakkat ve mükerrer madde kendi adıyla ayıklanır ("geçici 3", "mükerrer 20/B"; `onekVer`), düz sayıya çevrilmez. Listede önek ancak nereye kadar sürdüğü belliyse
//              yayılır ("geçici 3 ve 4. maddeleri"; `onekleriYay`); değilse o sayı bağlanmaz, sayılır. "Madde" sözü yoksa "Ek 1" bir belgenin ekidir; "ek 3 madde" üç madde olabilir.
//     bağlama: madde kanunun hemen ardındadır ya da tamlayanlı ad + aynı cümlede ≤ 80 karakterlik nitelemeyle gelir ("TBK'nın haksız fiile ilişkin 49. maddesi"). Sonraki maddeler
//              zincirle bağlanır ("m. 5/2; m. 6/3", "5. maddesinin 2. fıkrası ile 6. maddesi", kanun adı başlıkta olan listenin satırları); listenin ve zincirin devamı ayrıca işaretlenir
//              (`zincirdenGelen`). Listenin madde gibi durmayan son sayısı ("m. 18 ve 30 işçi", "m. 5, 6 ve 20 Kurul kararı") bağlanmaz, sayılır. "Maddesi" sözü
//              paylaşılabilir ("İİK'nın 366. ve HUMK'nun 438. maddeleri"). Madde değiştiren kanunun değil, değiştirilenindir ("KVKK'nın 7499 sayılı Kanun ile değişik
//              6. maddesi"); "7251 sayılı Kanun'un 47. maddesi ile 3. maddenin … değiştirilmiştir"de 3 sayılır. Kanun maddeden sonra da yazılabilir ("madde 5, 6698 sayılı Kanun", "m. 49 TBK", "| m. 49 | TBK |"): iki yanında da kanun olan madde, ayracı zayıf olanınındır
//              ("m. 5 KVKK, m. 49 TBK"). Ardındaki öndekinden uzak değilse ("KVKK m. 5 ve m. 49 – TBK", "m. 5: KVKK, m. 49: TBK") hangisinin olduğu bilinmez: bağlanmaz, sayılır (`esitYakin`).
//     Kanun Hükmünde Kararname, Cumhurbaşkanlığı Kararnamesi, yönetmelik, tüzük, tebliğ, genelge ve sözleşme maddesi ayıklanmaz. "2024/512 sayılı"daki 512 kanun numarası değildir; boşluklu `-` dışlanmaz ("12.12.2012 - 6098 sayılı" gerçek atıftır).
//     Fıkra  : yalnız 1–99 sayısı `fikra` olur. Madde atfının ardında fıkra anılıyor ama bu sayıya çözülemiyorsa (0, > 99, "ikinci fıkrası", "2 nci fıkrası",
//              "son fıkrası", "43/1-2", çoklu "1. ve 2. fıkraları") atıf FIKRASIZ (şema-geçerli) döner ve `gecersizFikra` kümesinde işaretlenir; çağıran fıkrayı
//              doğrulanamaz sayar (`kunye_eslesir:"bilinmiyor"`). Aracın aldığı metinde (`surenCumle`) yazıyla ya da ekli yazılan TEK fıkra ayrıca okunur ("ikinci", "2 nci", "(2) numaralı", "II." fıkrası; `sozluFikra`).
//              Yönetmelik ve tebliğ maddesi kanun atfı değildir: `duzenlemeAtiflari` ayrı okur. Yedek kural (`FIKRA_ANISI`) sezgiseldir: aynı cümlede (rakamdan sonraki nokta sıra noktasıdır,
//              cümleyi bitirmez), ≤ 25 karakter içinde ve araya başka "madde" girmeden "fıkra" sözcüğü aranır; daha uzak yazımlar yakalanmaz.
// Metin önce biçiminden arındırılır (`metniHazirla`): Markdown vurgusu, köprü, dipnot imi ve basit HTML atılır, tireyle bölünmüş sözcük birleşir, satır başındaki liste
// numarası ("1. Madde 5", "2. TBK") liste imi olur. Cümle içindeki tek satır sonu (e-posta, PDF kopyası) boşluk sayılır; boş satır, liste imi ve cümle sonundan sonraki satır sonu sınırdır.
// Ayıklanmayanlar sonuçta yer almaz: ayıklayıcı yalnız tanıdığı atfı verir (eksik tanıma yanlış "bulundu" üretmez; tanınmayan atıf doğrulanmaz).
// Ancak atlananlar GÖRÜNÜR kalır; çağıran iki sayacı da uyarıya çevirir: hiçbir atfın parçası olmayan karar numaraları (`ayiklanamayanNumara`) ve kanunu tanınmayan ya da
// kanununa bağlanamayan madde anışları (`cozulemeyenKanunMaddesi`: aynı cümlede, bölümün ya da tablonun başlığında veya önceki cümlede bir kanun anılıyor; araya yönetmelik ya da sözleşme gibi başka bir
// metin girmiyor).
//
// --- Daire adı normalleştirme (`daireyiNormallestir`) ----------------------------------------------------------------------------
// Açık `atiflar[].daire` serbest metindir: "Danıştay 6. Daire", "6. Dairesi", "Altıncı Daire", "9. HD" aynı daireyi anlatır. Metindekiyle aynı kalıp parçalarıyla
// kaynağın künyesindeki ada çevrilir ("6. Daire", "9. Hukuk Dairesi", "Hukuk Genel Kurulu", "İdare Dava Daireleri Kurulu"); tanınmayan ya da mahkemeyle çelişen ad OLDUĞU GİBİ
// bırakılır (çağıran bu durumda "yok" demez, bkz. `kunye-dogrula.ts`). Açık atıftaki Genel Kurul numarası da `genelKurulNumarasi` ile aynı kurala uyar.
//
// --- Doğrusal zaman ------------------------------------------------------------------------------------------------------
// Bütün kalıplar sınırlı niceleyicilidir (`{0,N}`) ve her başlangıç noktasında sabit işle biter; "yakınlık" kararları sıralı dizilerde ikili aramayla
// verilir. Girdi en çok `ATIF_METIN_AZAMI` (200.000) karakter okunur; en çok `AYIKLANAN_ATIF_AZAMI` (100) tekil atıf döner (aşılırsa `atifTavaniAsildi`).

import { z } from "zod";

import { MADDE_GIRDI_HATASI, MADDE_GIRDI_KALIBI, maddeGirdiHatasi, MADDE_NO_AZAMI_KARAKTER, maddeNoCoz, maddeNoYaz } from "./araclar/madde-ayikla";
import { daireCoz, genelKurulEsasi } from "./daire-normal";
import { kanunNosuHatasi } from "./mevzuat-adi";
import { KANUN_ADLARI, type KanunAdi } from "./kanun-adlari";
import { Tarih } from "./tipler";
import { katla, slug } from "./tr-uri";
import { trKucuk } from "./turkce";

export const ATIF_METIN_AZAMI = 200_000;
export const AYIKLANAN_ATIF_AZAMI = 100;
export const ALINTI_AZAMI = 2_000;

// --- tip ve şemalar ------------------------------------------------------------------------------------------------------

/** Ortadaki daire ("2017/11-10", "2017/(11)11-10", "2017/16.MD-956") yalnız Genel Kurul atfında geçerlidir (`KararAtfi` denetler, `genelKurulNumarasi` atar). */
const NUMARA_KALIBI = /^[0-9]{4}\/(?:(?:\([0-9]{1,2}\) ?[0-9]{0,2}|[0-9]{1,2})(?:\.?(?:MD|HD|CD|H\.D|C\.D)\.?)?-)?[0-9]{1,9}$/;
const ORTADA_DAIRE = /^[0-9]{4}\/.*-/;
const bosDegil = (s: string): boolean => s.trim() !== "";

function numara(ad: string) {
  return z
    .string()
    .regex(NUMARA_KALIBI, `${ad} "YYYY/N" biçiminde olmalı (örn. 2026/6327)`)
    .refine((s) => Number(/[0-9]+$/.exec(s)?.[0]) >= 1, `${ad}: sıra numarası 1 ya da daha büyük olmalı`);
}

export const KararAtfi = z
  .strictObject({
    tur: z.literal("karar"),
    mahkeme: z.enum(["Yargıtay", "Danıştay"]).describe("Karar veren yüksek mahkeme."),
    daire: z
      .string()
      .max(100)
      .refine(bosDegil, "daire boş olamaz")
      .describe('Daire ya da kurul adı: Yargıtay için "9. Hukuk Dairesi", "12. Ceza Dairesi", "Hukuk Genel Kurulu"; Danıştay için "6. Daire", "İDDK".'),
    esas_no: numara("esas_no").describe('Esas numarası, "YYYY/N" biçiminde (örn. 2026/6327). Genel Kurul yazımı "2017/11-10" da olur.'),
    karar_no: numara("karar_no").describe('Karar numarası, "YYYY/N" biçiminde (örn. 2026/10989).'),
    tarih: Tarih.optional().describe("Karar tarihi (YYYY-AA-GG); verilirse künyenin karar tarihiyle de eşleşmelidir."),
    alinti: z
      .string()
      .min(1)
      .max(ALINTI_AZAMI)
      .optional()
      .describe(`Karar metninden yapıldığı iddia edilen alıntı (en çok ${ALINTI_AZAMI} karakter). "..." / "[...]" ile bölünmüş parçalar sırayla aranır; büyük-küçük harf, Türkçe harf (İ/ı, ş/s, ğ/g …) yazımı, noktalama, boşluk ve tırnak biçimi yok sayılır. En az bir parçasında art arda üç sözcük olmalı; yoksa denetlenmez. Tamamı aranır; yanıtta en çok 120 karakteri yazılır. Sonuç alıntının metinde geçtiğini gösterir, bağlamını göstermez. Alıntı verilmezse karar metni okunmaz.`),
  })
  .superRefine((a, ctx) => {
    if (genelKurulMu(daireyiNormallestir(a.mahkeme, a.daire))) return;
    for (const alan of ["esas_no", "karar_no"] as const) {
      if (ORTADA_DAIRE.test(a[alan])) ctx.addIssue({ code: "custom", path: [alan], message: `${alan}: "YYYY/daire-N" yazımı yalnız Genel Kurul (HGK, CGK) atfında geçerlidir` });
    }
  });
export type KararAtfi = z.infer<typeof KararAtfi>;

export const KanunAtfi = z.strictObject({
  tur: z.literal("kanun"),
  no: z
    .string()
    .regex(/^[0-9]{1,12}$/, { error: (s) => kanunNosuHatasi("no", s.input) })
    .describe("Kanun numarası, örn. 6698."),
  madde: z
    .string()
    .normalize("NFC") // ayrık yazılmış "53/Ç" (C + U+0327) da kabul edilir
    .max(MADDE_NO_AZAMI_KARAKTER)
    .regex(MADDE_GIRDI_KALIBI, { error: (s) => maddeGirdiHatasi(s.input), abort: true }) // `abort`: ileti iki kez yazılmasın
    .refine((s) => maddeNoCoz(s) !== null, MADDE_GIRDI_HATASI)
    .describe('Madde numarası: "5", "5/A", "53/Ç"; ek, geçici, muvakkat ve mükerrer madde önekiyle: "ek 4", "geçici 3", "mükerrer 257". Önekli maddeyi düz numarayla sormayın, o başka bir maddedir.'),
  fikra: z.number().int().min(1).max(99).optional().describe("Fıkra numarası. Fıkraları numaralı maddede varlığı denetlenir (yoksa kunye_uyusmaz); numarasız maddede (ör. 6098) kunye_eslesir \"bilinmiyor\" olur. Fıkranın ne dediği denetlenmez."),
});
export type KanunAtfi = z.infer<typeof KanunAtfi>;

/** `tur` alanına göre ayrılır. Hata iletisi Türkçedir (`girdiDogrula` iletiyi olduğu gibi taşır). */
export const Atif = z.discriminatedUnion("tur", [KararAtfi, KanunAtfi], { error: 'atıf: tur "karar" ya da "kanun" olmalı ve alanları şemaya uymalı' });
export type Atif = z.infer<typeof Atif>;

// --- kimlik ve gösterim ----------------------------------------------------------------------------------------------------

/** `"2026/06327"` → `{yil: 2026, sira: 6327}`; biçim tutmazsa `null`. */
export function numaraAyir(no: string | null | undefined): { yil: number; sira: number } | null {
  if (typeof no !== "string") return null;
  const m = /^\s*([0-9]{1,9})\s*[/-]\s*([0-9]{1,9})\s*$/.exec(no);
  return m === null ? null : { yil: Number(m[1]), sira: Number(m[2]) };
}

/** Aynı maddenin yazımları tek anahtardır: "053 - ç" = "53/Ç", 150/ı = 150/I. */
function maddeAnahtari(madde: string): string {
  const no = maddeNoCoz(madde);
  return no === null ? madde.trim().toLowerCase() : maddeNoYaz(no);
}

/** Atfın kimliği (alıntı ve tarih kimliğe GİRMEZ): aynı karar/madde aynı anahtarı taşır. */
export function atifAnahtari(a: Atif): string {
  if (a.tur === "kanun") return `kanun|${a.no.replace(/^0+(?=[0-9])/, "")}|${maddeAnahtari(a.madde)}|${a.fikra ?? ""}`;
  const e = numaraAyir(a.esas_no);
  const k = numaraAyir(a.karar_no);
  return `karar|${a.mahkeme}|${slug(a.daire)}|${e === null ? a.esas_no : `${e.yil}/${e.sira}`}|${k === null ? a.karar_no : `${k.yil}/${k.sira}`}`;
}

/** Kısa insan okunur gösterim (`karar_getir` iskeletindeki "Atıflar" satırı için). */
export function atifMetni(a: Atif): string {
  if (a.tur === "kanun") {
    const no = maddeNoCoz(a.madde);
    const madde = no === null || no.onek === "" ? `m. ${a.madde}` : `${no.onek} m. ${maddeNoYaz({ ...no, onek: "" })}`;
    return `${a.no} sayılı Kanun ${madde}${a.fikra === undefined ? "" : `/f. ${a.fikra}`}`;
  }
  const tarih = a.tarih === undefined ? "" : `, ${a.tarih.slice(8, 10)}.${a.tarih.slice(5, 7)}.${a.tarih.slice(0, 4)}`;
  return `${a.mahkeme} ${a.daire}, ${a.esas_no} E., ${a.karar_no} K.${tarih}`;
}

// --- hizalı metin ------------------------------------------------------------------------------------------------------------

/**
 * Metnin aynı uzunlukta iki kopyası: `t` katlanmıştır (kalıplar bunun üzerinde çalışır), `oz` özgün harfleri taşır (büyük/küçük ayrımı: "8/A" harfli madde, "5/a" bent;
 * "AY" Anayasa, "ay" süre). Aynı indeks iki kopyada aynı karakteri gösterir. `essiz`: aynı paragrafta açılmış bir ayracı kapatmayan ")"ler ("2) TBK"), sıralı. `tireliler`: `tireliNumaralar`.
 * `numaralar`: `satirNumaralari`.
 */
/** `satirlar`: özgün metnin satır başları; cümle içinde bölünen satırın sonu boşluğa çevrilse de. */
type Metin = { t: string; oz: string; satirlar: readonly { bas: number }[]; sirasiz: number; essiz: readonly { bas: number }[]; tireliler: readonly TireliNumara[]; numaralar: readonly SatirNumarasi[]; surenCumle?: boolean; ayniKanun?: boolean };

// Aracı en çok yapay zekâ ajanları çağırır; taslakları Markdown'dır ya da bir sayfadan kopyalanmış basit HTML taşır. İşaret atfın iki parçasını ayırmasın diye katlamadan ÖNCE atılır:
// iki kopya da aynı temiz metinden üretildiği için hizalama bozulmaz (konumlar ham metne çevrilmez, yalnız sıralamada kullanılır).

/** "[KVKK](https://…)": adı kalır. Ayraçtaki söz adrese benzemiyorsa ("[TCK](142/1)") köprü değildir. */
const KOPRU = /\[([^[\]\n]{1,200})\]\((?=[a-z][a-z\d+.-]{0,20}:|[/#]|\.{1,2}\/|[^()\s]{0,500}\.\p{L})(?:[^()\s]|\([^()\s]{0,99}\)){1,500}(?:[^\S\n]"[^"\n]{0,200}")?\)/giu;
/** "[^1]", "[12]", "<sup>1</sup>": rakamı madde numarasına karışmamalı. */
const DIPNOT = /\[\^[^\]\s]{1,20}\]|\[\d{1,3}\]|<sup(?:\s[^<>]{0,200})?>[^\S\n]{0,3}\[?\d{1,3}\]?[^\S\n]{0,3}<\/sup>/giu;
/** Gruplar: 1 satır içi, 2 satır sonu, 3 liste maddesi; kalanlar blok etiketidir (paragraf sınırı). */
const HTML_ETIKETI =
  /<\/?(?:(a|abbr|b|cite|code|del|em|font|i|ins|mark|s|small|span|strong|sub|sup|u)|(br)|(li)|p|div|ul|ol|t[drh]|table|thead|tbody|h[1-6]|blockquote|pre|hr)(?:\s[^<>]{0,500})?\/?>/giu;
/** Komşu tablo hücreleri tek çizgiyle ayrılır: "<td>TBK</td>⏎<td>49</td>". */
const HUCRE_ARASI = /<\/t[dh]>\s{0,40}<t[dh](?:\s[^<>]{0,500})?>/giu;
const HTML_VARLIGI = /&(?:#(\d{2,5})|([a-z]{2,6}));/giu;
const VARLIKLAR: Readonly<Record<string, string>> = { nbsp: " ", amp: "&", quot: '"', ldquo: '"', rdquo: '"', apos: "'", lsquo: "'", rsquo: "'", ndash: "–", mdash: "—", ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü" };
/** Markdown vurgusu; gruplar: satır başındaki yıldızlı liste imi (sınırdır, tireye çevrilir). Sözcük içindeki alt çizgi (dosya_adı) vurgu değildir. */
const VURGU = /(^|\n)([^\S\n]{0,12})\*(?=[^\S\n])|[*`]+|(?<![\p{L}\d])_+|_+(?![\p{L}\d])/gu;

function bicimiAt(s: string): string {
  let t = s;
  if (t.includes("<")) t = t.replace(DIPNOT, "").replace(HUCRE_ARASI, "|").replace(HTML_ETIKETI, (x, satirIci?: string, br?: string, li?: string) => (satirIci !== undefined ? "" : br !== undefined ? "\n" : li === undefined ? "\n\n" : x[1] === "/" ? "\n" : "\n- "));
  if (t.includes("&")) t = t.replace(HTML_VARLIGI, (x, no: string | undefined, ad: string | undefined) => (ad !== undefined ? (VARLIKLAR[ad] ?? x) : String.fromCharCode(Number(no))));
  if (t.includes("[")) t = t.replace(KOPRU, "$1").replace(DIPNOT, "");
  return t.replace(VURGU, (_, bas: string | undefined, bosluk: string | undefined) => (bas === undefined ? "" : `${bas}${bosluk}-`));
}

/** Satır sonunda tireyle ya da sözcük içinde görünmez tireyle (U+00AD; kaynakta "¬") bölünmüş sözcük: "mad-⏎desi", "Yasa¬nın". */
const BOLUNMUS_SOZCUK = /(?<=\p{L})(?:[¬\u00AD]\s{0,4}|[-‐][^\S\n]{0,2}\n[^\S\n]{0,3})(?=\p{Ll})/gu;
/** "§ 49", "§§ 49, 50", "art. 49": madde işaretidir. Sayıdan ya da tarihten sonraki "§" ise bir AİHM/AYM kararının paragraf numarasıdır ("05/12/2013, § 43"; gerçek kararlardaki 451 "§"ün hepsi böyle), dokunulmaz. */
const MADDE_YERINE = /(?<!\d[^\S\n]?[,;]?[^\S\n]{0,3})§{1,2}[^\S\n]{0,2}\n?[^\S\n]{0,2}\d(?:[\d/]{0,8}(?:[^\S\n]?[,;]|[^\S\n](?:ve|ile|veya))[^\S\n]§{1,2}[^\S\n]{0,2}\d){0,20}|(?<!\p{L})art(?:\.|(?=\s))[^\S\n]{0,2}(?=\n?[^\S\n]{0,2}\d)/giu;
const ISARETI_YAZ = /§{1,2}[^\S\n]{0,2}|^art\.?[^\S\n]{0,2}/giu;
/** İki atfın arası: "m. 49 / 4721 sayılı Kanun m. 23". "2019 / 4721 sayılı karar"da ise tek numaradır. */
const ATIF_ARASI = /(?<!(?<!\p{N})(?:19|20)\d{2})([^\S\n]{1,3})\/(?=[^\S\n]{1,3}\d{3,4}[^\S\n]{0,3}(?:sayılı|s\.|sy\.))/giu;
/** Çizgi ve ok yazımları tek biçime iner ("TBK — m. 49", "m. 49‑51", "TBK → m. 49"); görünmez karakterler atılır. */
const cizgileriSadelestir = (s: string): string => s.replace(/[\u200B-\u200D\u2060]/g, "").replace(/[\u2010\u2011]/g, "-").replace(/[—―−‒→]/g, "–").replace(ATIF_ARASI, "$1;");
/** Kaynak, kararları anonimleştirirken "inci" ekini kişi adı (İnci) sanıp siler: "298 ... maddesi". Eki "inci" olan sayının ardına geri konur (yerel kararlarda böyle 363 yerin 361'inde sayı böyledir). */
const SILINEN_INCI = /(?<=(?<!\p{N})\d{0,3}(?:[158]|[78]0))[^\S\n]{1,3}\.\.\.(?=[^\S\n]{1,3}(?:madde|fıkra|bend|bent|(?:ve|ile|ila|ilâ)[^\S\n]\d)|,)/giu;

/** Satır başındaki sayı ve işareti: "2. TBK", "2) TBK", "(2) 6098 sayılı …", "1- KVKK", "1.Madde 5". Gruplar: 1 girinti, 2 sayı, 3 işaret ve ardındaki boşluk. */
const NUMARALI_SATIR = /^([^\S\n]{0,12})\(?(\d{1,2})[^\S\n]?((?:[.)]|-(?=[^\S\n]{0,3}(?:\p{L}{2}|m\.)))[^\S\n]{0,4})/u;
/**
 * Numaradan sonra gelen madde (katlanmış): "1. Madde 5". Grup 1: sayı maddenin değil, fıkranın, bendin ya da sürenin de olabilir; öyleyse satır başındaki sayı maddedir ("5. madde 2. fıkra",
 * "53. madde 1, 2 ve 3. fıkraları", "53. madde 2/a", "72. madde 2 yıllık").
 */
const NUMARALI_MADDE =
  /^(?:madde(?:ler)?|mad|md|m)(?!\p{L})[^\S\n]{0,2}[.:]?[^\S\n]{0,3}\d{1,4}(?!\p{N})((?:[^\S\n]{0,2}(?:[,–-]|ve|veya|ile)[^\S\n]{0,2}\d{1,2}(?!\p{N})){0,6}[.,-]?[^\S\n]{0,3}'?(?:(?:i?nci|u?ncu)[^\S\n]{0,3})?(?:fikra|bent|bend|cumle|sayili|yil|gun|hafta|ay(?:lik)?(?!\p{L}))|[^\S\n]?\/)?/u;
/** Satır başındaki sayının ardında bunlar varsa satır bölünmüş cümlenin devamıdır (katlanmış): "… Kanunun⏎5. maddesi", "4. ve⏎5. maddeleri", "Yargıtay⏎9. Hukuk Dairesi", "…'nin⏎12. 03. 2020 tarihli". */
const BOLUNMUS_CUMLE =
  /^(?:madde|(?:mad|md|m|fk|f|son|ve|veya|ya da|ile|ila|vd|vb)(?!\p{L})|fikra|bent|bend|cumle|paragraf|numarali|no(?:lu|['.])|sayili|(?:hukuk|ceza) (?:d|genel|mah)|(?:idar[ei]|vergi) (?:d|mah)|asliye|sulh|agir ceza|(?:is|aile|icra|ticaret|tuketici|kadastro|cocuk) (?:mah|huk|ceza|dai|mud)|fikri ve|bolge (?:adl|ida|mah)|daire|[hc]\.? ?d(?!\p{L})|d\.|\d{1,2}[./] ?\d{4})/u;
/** Satır sonunda yarım kalan madde anışı; numarası sonraki satırdadır: "(TBK m.⏎49)", "KVKK §⏎5". Grup 1: "madde" sözcüğü liste satırını da bitirebilir. */
const YARIM_MADDE = /(?:(?<!\p{L})(?:(madde)|(?:mad|md|m|art)\.?)|§)[^\S\n]*$/iu;
/** Cümle sonraki satırda sürüyor: "m. 49 ve", "m. 49 ila", "m. 49,", "m. 49 –". Grup 1: bağlaçtan önceki madde; yoksa "1" yeni bir listenin başıdır ("… gereğince,⏎1. Hükmün …"). */
const SUREN_SATIR = /((?:\d[^\s,]{0,8}|madde\p{L}{0,8})[^\S\n]{0,2})?(?:[,–-]|(?<!\p{L})(?:ve|veya|ya da|ile|ila|ilâ))[^\S\n]*$/iu;
/** Satır başındaki sayıdan sonra (katlanmış): "18. 19. ve 20. maddeleri". İki sayının arasında hep ayraç vardır; yoksa uzun bir rakam dizisi her yerinden bölünür, süre katlanır. */
const SUREN_MADDELER = /^\d{1,3}(?!\d)\.?(?:(?:[^\S\n]?[,–-][^\S\n]?|(?:[^\S\n]|(?<=\.))(?:(?:ve|veya|ile|ila)[^\S\n]?)?)\d{1,3}(?!\d)\.?){0,12}[^\S\n]?(?:'?(?:i?nci|u?ncu)[^\S\n])?maddeler/u;
/** Numaradan sonra bunlar geliyorsa sayı önceki satırın atfınındır: "TBK⏎49. uyarınca". */
const SUREN_SOZ = /^(?:uyarınca|gereğince|gereği(?!\p{L})|hükm|mucibince|(?:kapsamı|anlamı|çerçevesi|bağlamı)nda|(?:yönü|açısı|bakımı)ndan)/u;
/** Tamlamayla biten satır (katlanmış); tamlanan sonraki satırdadır: "KVKK'nın⏎5. hükmü", "6098 sayılı Kanunun⏎49. hükmü". */
const TAMLAMA_SONU = /(?:['’]n?[iu]n|(?:kanun|yasa)(?:unun|un|nin|sinin))[^\S\n]*$/u;
/** Satırın içinde yazılmış liste numarası ve işareti: "Dayanak: 1. KVKK m. 5,". İki haneli sayı daha çok maddedir ("TBK 49. Olayda"). */
const SATIRDAKI_NUMARA = /(?<![\p{L}\d.,/-]|(?<!\p{L})(?:madde|mad|md|m)\.?[^\S\n]{0,2})(\d)([.)])[^\S\n]{0,3}(?=[*_"“]{0,3}(?:\p{Lu}|\d{4}[^\S\n]|m\.[^\S\n]?\d))/gu;
/** Alt başlıkla başlayan satır: "9.2. Uygulanacak hukuk", "a) …", "IX. …". Altındaki numara üst düzeyden sürebilir. */
const ALT_BASLIK = /^[^\S\n]{0,12}\(?(?:\d{1,2}(?:\.\d{1,2}){1,3}[.)]?|\p{L}[.)]|[IVXL]{1,6}[.)-])[^\S\n]/u;
/**
 * Satır başındaki liste numarası madde numarası değildir ("1. Madde 5", "1. KVKK⏎2. TBK"): "·" imine çevrilir, böylece satır sınırı da olur. Maddeden önceki sayı ancak sırası tutuyorsa (liste 1'den başlar,
 * öncekinin bir fazlasıyla sürer) ya da ardındaki sayının maddenin olduğu kesinse liste numarasıdır. Önceki satırın cümlesini sürdüren sayı ("(TBK m.⏎49)", "m. 49 ve⏎50. …") maddenindir; liste numarası
 * sanılırsa ne atıf ne sayaç kalır. `sirasiz`: yalnız kanun adı olan satırın altında sırası tutmayan ("## KVKK⏎5. İşleme şartları") ve numaralı listede kanunla biten satırın altında sıra atlayan
 * ("9. Uygulanacak hukuk: TBK⏎11. Görevli mahkeme") numaralar; madde de olabilir, liste numarası da: bağlanmaz, sayılır.
 */
function listeNumaralariniAt(s: string): { metin: string; sirasiz: number } {
  /** Önceki dolu satırın liste numarası (yoksa 0). `sinir`: o satır noktalamayla bitti, ardından boş satır geldi ya da metnin başındayız. */
  let onceki = 0;
  let sinir = true;
  /** Önceki dolu satır (boş satırdan sonra "") ve orada kapanmamış ayraç sayısı. */
  let ust = "";
  let acik = 0;
  /** Metindeki son liste numarası ve işareti: "5." diye yazılan listeyi "6)" sürdürmez. */
  let sonNo = 0;
  let sonIsaret = "";
  let sirasiz = 0;
  const sirasiTutuyor = (no: number, isaret: string): boolean =>
    (sonNo > 0 && no === sonNo + 1 && isaret === sonIsaret) || [...ust.matchAll(SATIRDAKI_NUMARA)].some((y) => Number(y[1]) === no - 1 && y[2] === isaret);
  /** Numaralı listede kanunla biten satırın altındaki daha büyük sayı: sıra atlayan ya da alt başlıktan sonra gelen liste numarası da olabilir. */
  const atliyor = (no: number, kalan: string): boolean => ((sonNo > 0 && no > sonNo) || ALT_BASLIK.test(ust)) && no > 9 && kanunlaBiter(ust) && !yalnizKanun(ust) && !SUREN_SOZ.test(kalan);
  /** Sayı önceki satırın cümlesini mi sürdürüyor? `maddeli`: ardında "madde 5" yazıyor, yani sayı o maddenin değil; koşulları aşağıda. */
  const suruyor = (x: RegExpExecArray, no: number, kalan: string, maddeli: boolean): boolean => {
    const yarim = YARIM_MADDE.exec(ust);
    if (yarim !== null && yarim[1] === undefined) return true;
    if (maddeli) return false;
    if (TAMLAMA_SONU.test(katla(ust.slice(-40)))) return true;
    if ((no === 1 && sinir) || sirasiTutuyor(no, x[3]![0]!)) return false; // "1. KVKK m. 5,⏎2. TBK m. 49"
    // "(TBK⏎49)" ayracı kapatır; "Uygulanacak hüküm TBK⏎49. Davanın kabulü"nde sayı liste numarası olamayacak kadar büyüktür
    const suren = SUREN_SATIR.exec(ust);
    return yarim !== null || (suren !== null && (no > 1 || suren[1] !== undefined)) || (acik > 0 && x[3]!.startsWith(")") && !x[0].includes("(")) || (no > 9 && kanunlaBiter(ust) && !yalnizKanun(ust) && !atliyor(no, kalan)) || SUREN_MADDELER.test(katla(kalan));
  };
  const metin = s
    .split("\n")
    .map((satir) => {
      if (satir.trim() === "") {
        sinir = true;
        ust = "";
        acik = 0;
        return satir;
      }
      const x = NUMARALI_SATIR.exec(satir);
      const no = Number(x?.[2] ?? 0);
      let listede = false;
      if (x !== null) {
        const kalan = satir.slice(x[0].length, x[0].length + 80);
        const madde = NUMARALI_MADDE.exec(katla(kalan));
        if (!suruyor(x, no, kalan, madde !== null)) {
          const sirada = no === onceki + 1 && (onceki > 0 || sinir);
          listede = madde !== null ? sirada || (madde[1] === undefined && (no === 1 || sinir || /^\p{Lu}/u.test(kalan))) : /^-|\s$/.test(x[3]!) && !BOLUNMUS_CUMLE.test(katla(kalan));
        }
        if (listede) {
          const isaret = x[3]![0]!;
          const belirsiz = madde === null && no > 1 && !sirasiTutuyor(no, isaret) && !kanunlaBaslar(kalan);
          const kanunAltinda = belirsiz && yalnizKanun(ust);
          if (kanunAltinda || (belirsiz && atliyor(no, kalan))) sirasiz++;
          if (!kanunAltinda) [sonNo, sonIsaret] = [no, isaret];
        }
      }
      onceki = listede ? no : 0;
      sinir = /[:;.!?]$/.test(satir.trimEnd());
      ust = satir;
      acik = Math.max(0, acik + satir.split("(").length - satir.split(")").length);
      return listede ? `${x![1]}· ${satir.slice(x![0].length)}` : satir;
    })
    .join("\n");
  return { metin, sirasiz };
}

/** Boş satır (ya da girintili satır başı): ayraç ve satır içi liste buradan öteye uzanmaz. */
const PARAGRAF_SONU = /\n\s/;
/** Aynı paragrafta açılmış bir ayracı kapatmayan ")"ler: "2) TBK". */
function essizAyraclar(t: string): { bas: number }[] {
  const essiz: { bas: number }[] = [];
  let acik = 0;
  for (const x of t.matchAll(/[()]|\n(?=\s)/g)) {
    if (x[0] === "(") acik++;
    else if (x[0] !== ")") acik = 0;
    else if (acik > 0) acik--;
    else essiz.push({ bas: x.index });
  }
  return essiz;
}

/** Satırın içinde tireyle yazılmış liste numarası adayı: "1- TMK", "2 - Zamanaşımı", "3- 6098 sayılı …". `kanunlu`: ardından kanun geliyor. */
type TireliNumara = { bas: number; no: number; kanunlu: boolean };
const TIRELI_NUMARA = /(?<![\p{L}\p{N}.,/-])(\d{1,2})[^\S\n]?-[^\S\n]{0,3}(?=["“«*_(]{0,3}(?:\p{L}{2}|\d{1,4}[^\S\n]\p{L}|m\.))/gu;
const tireliNumaralar = (oz: string): TireliNumara[] => Array.from(oz.matchAll(TIRELI_NUMARA), (x) => ({ bas: x.index, no: Number(x[1]), kanunlu: kanunlaBaslar(oz.slice(x.index + x[0].length, x.index + x[0].length + 80)) }));

/** Boşluğa çevrilen satır sonunun izi (U+2028, bir boşluk karakteri): konumu alınınca boşluk olur. */
const SATIR_IZI = "\u2028";

/**
 * `katla` ham metinde uzunluğu her zaman korumaz (ayrışık harfler; "İ"nin küçüğü iki karakterdir). NFC + birleşik nokta (U+0307) atımından sonra korur (bütün kod noktalarında ve
 * 20.009 gerçek kararda sınandı). Uzunluk yine de tutmazsa özgün kopya yerine katlanmış metin kullanılır: büyük harf görülmez, harfli madde bent sayılır.
 */
function metniHazirla(ham: string): Metin {
  const { metin, sirasiz } = listeNumaralariniAt(bicimiAt(ham));
  const duz = cizgileriSadelestir(metin.replace(BOLUNMUS_SOZCUK, "")).replace(MADDE_YERINE, (x) => x.replace(ISARETI_YAZ, "m. ")).replace(SILINEN_INCI, " inci").normalize("NFC").replace(/\u0307/g, "").normalize("NFC");
  const kisalar = kisaMaddeSatirlari(duz);
  const izli = siralariRakamla(duz.replace(/\n/g, (_, i: number) => satirSonu(duz, i, kisalar).replace(/ $/, SATIR_IZI)).replace(/[^\S\n]{2,}/g, (x) => (x.includes(SATIR_IZI) ? SATIR_IZI : " ")));
  const oz = izli.replace(/\u2028/g, " ");
  const t = katla(oz);
  return { t, oz: t.length === oz.length ? oz : t, satirlar: Array.from(izli.matchAll(/[\n\u2028]/g), (x) => ({ bas: x.index + 1 })), sirasiz, essiz: essizAyraclar(t), tireliler: tireliNumaralar(t.length === oz.length ? oz : t), numaralar: [] };
}

/** Madde numarasının önündeki önek, ardındaki boşlukla (katlanmış): "geçici ", "geç. ", "muvakkat ", "mükerrer ", "mük. ", "ek ", "ek geçici ". Kanonik adını `onekAdi` verir. */
const ONEK = "(?:(?:gecici|muvakkat|mukerrer|muk|ek)[^\\S\\n]{1,3}|(?:gec|muk)\\.[^\\S\\n]{0,3}){1,2}";
/** Tek başına "ek" madde öneki değildir ("KVKK Ek 1"): yalnız "madde" sözünün yanında okunur. */
const EKSIZ_ONEK = `(?!ek[^\\S\\n]{1,3}\\d)${ONEK}`;
const ONEK_BASI = new RegExp(`^${ONEK}`, "u");
/** Maddenin hemen önünde yazan önek: "[geçici] 3. maddesi", "[ek-]4. maddesi". */
const ONEK_ONCESI = new RegExp(`(?<!\\p{L})(?:${ONEK}|ek-)$`, "u");
/** Maddeyle başlayıp ayraçla süren satır: "Madde 5, 6698 sayılı Kanun", "5. madde (KVKK)", "Geçici Madde 3, 6100 sayılı Kanun". */
const MADDE_SATIRI = /^[ \t]*(?:[-•·–][ \t]*)?(?:(?:ge[cç][iİıI]c[iİıI]|muvakkat|m[uü]kerrer|m[uü]k|ek)[ \t]{1,3}|(?:ge[cç]|m[uü]k)\.[ \t]{0,3}){0,2}(?:(?:madde|mad|md|m)(?!\p{L})[ \t]{0,2}[.:]?[ \t]{0,3}\d{1,4}[^\s,(:–]{0,8}|\d{1,4}[ \t]?\.?[ \t]{0,3}madde(?:s[ıiİ])?)[ \t]{0,2}(?:[,(:–]|-(?=[ \t])|\d{3,4}[ \t]say)/iu;
/**
 * Başlık gibi başlayan madde satırı (özgün yazımda): "Madde 10. Yetki", "MADDE 5 – (1) …", "Madde 7 Gizlilik", "Madde 3⏎Konu". Sözleşmenin ya da kanun metninin kendi maddesidir; önceki satırın cümlesini
 * sürdürmez ("Uygulanacak hukuk: TBK⏎Madde 10. Yetki"). "TBK⏎Madde 49 uyarınca", "TBK⏎m. 49, HMK" ve "KVKK⏎Madde 5 Madde 6" (numaranın hemen ardındaki madde başlık değildir; "Madde 10 – Madde 9'daki bedel …"de başlıktır) sürdürür.
 * Grup 1: numarayı başlıktan ayıran im; yoksa kanun adı başlık değildir ("m. 49 TBK").
 */
const BASLIK_SATIRI_GIBI =
  /^[ \t]*(?:(?:(?:Geçici|GEÇİCİ|Ek|EK)[ \t]{1,3})?(?:[Mm]adde|MADDE|[Mm]ad|[Mm]d|[Mm])(?!\p{L})\.?[ \t]{0,3}\d{1,3}(?!\d)|(?:\d{1,3}\.?[ \t]{0,2}|\p{Lu}[\p{L} ]{2,24}(?:nc[ıiuü]|NC[Iİ]|NC[UÜ])[ \t]{1,2})(?:Madde|MADDE)(?!\p{L}))([ \t]{0,2}[.:)–-]){0,2}[ \t]{0,3}(?:\(\d{1,2}\)|(?:\n[ \t]{0,3}["“«(]?|[ \t]{0,3}["“«(]?(?!(?<=\d[ \t]{0,3}["“«(]?)(?:Madde|MADDE)[ \t]{0,3}\d))\p{Lu}\p{L})/u;
/** Küçük harfli başlığın ilk sözü (katlanmış); cümleyi sürdüren söz başlık değildir ("Madde 49. uyarınca"). */
const BASLIK_SOZU = "(?!(?:uyarinca|geregi|huku?m|mucib|kapsam|anlam|cercev|bagla|yonu|acisi|bakim|madde|fikra|ben[dt]|cumle|gore|sayili)|(?:ve|veya|ya|ile|ila|de|da|den|dan)(?!\\p{L}))\\p{L}{3}";
/** Madde numarası, ayıran im ve başlıkla başlayan satır (katlanmış): "Madde 9. uygulanacak …", "- Madde 9 – …". Grup 1: numara. */
const NUMARALI_MADDE_SATIRI = new RegExp(`^[ \\t]*(?:[-•·–][ \\t]*)?(?:madde|mad|md|m)\\.?[ \\t]{0,3}(\\d{1,3})(?!\\d)[ \\t]{0,2}[.:)–-][ \\t]{0,3}${BASLIK_SOZU}`, "u");
/** Art arda iki madde satırı: "Madde 9. uygulanacak hukuk: TBK⏎Madde 10. yetki". */
const ardisikSatirMi = (satir: string, sonraki: string): boolean => {
  const no = Number(NUMARALI_MADDE_SATIRI.exec(katla(sonraki))?.[1] ?? 0);
  return no > 1 && Number(NUMARALI_MADDE_SATIRI.exec(katla(satir))?.[1] ?? 0) === no - 1;
};
const baslikSatiriMi = (satirlar: string): boolean => {
  const x = BASLIK_SATIRI_GIBI.exec(satirlar);
  return x !== null && (x[1] !== undefined || !kanunlaBaslar(satirlar.slice(x[0].length - 2)));
};
/** Satır başında kısaltılmış işaretle yazılmış madde: "m. 10 Yetki", "md. 5 – Süre". Gruplar: işaret, numara. */
const KISA_MADDE_SATIRI = /(?:^|\n)[ \t]{0,12}(m|md|mad)(?!\p{L})\.?[ \t]{0,3}(\d{1,3})(?!\d)/iu;
const kisaMaddeSatirlari = (s: string): ReadonlySet<string> => new Set(Array.from(s.matchAll(new RegExp(KISA_MADDE_SATIRI, "giu")), (x) => `${x[1]!.toLowerCase()}|${Number(x[2])}`));
/** Kısaltılmış işaret, komşu numarası da satır başındaysa başlıktır ("m. 9 Uygulanacak hukuk: TBK⏎m. 10 Yetki"); değilse satır bölünmüştür ("KVKK m. 5, TBK⏎m. 49. Davanın reddine"). */
const tekKisaMadde = (satir: string, kisalar: ReadonlySet<string>): boolean => {
  const x = KISA_MADDE_SATIRI.exec(satir);
  return x !== null && x.index === 0 && ![-1, 1].some((d) => kisalar.has(`${x[1]!.toLowerCase()}|${Number(x[2]) + d}`));
};
/** Yalnız maddeden oluşan satır: "Madde 49", "Geçici Madde 3". Art arda ikisi listedir ("TBK⏎Madde 49⏎Madde 50"); birleşselerdi "49 madde" diye tersten okunurlardı. */
const YALIN_MADDE_SATIRI = /^[ \t]{0,12}(?:(?:Geçici|GEÇİCİ|Ek|EK)[ \t]{1,3})?(?:Madde|MADDE)[ \t]{0,3}\d{1,3}\.?[ \t\r]{0,12}$/u;
/** Kısa işaretli başlık: "m. 5. Veri işleme (KVKK)". Altındaki "m. 49. Tazminat (TBK)" de listenin yeni maddesidir. */
const kisaBaslikMi = (satir: string): boolean => KISA_MADDE_SATIRI.exec(satir)?.index === 0 && baslikSatiriMi(satir);
/** Maddeyle biten satır: "KVKK m. 5 ve m. 6", "- m. 49/1", "… 5. maddesi". */
const MADDEYLE_BITEN = /(?<![\p{L}\p{N}])(?:(?:madde|mad|md|m)[ \t]{0,2}[.:]?[ \t]{0,3}\d{1,4}[^\s,;]{0,8}|\d{1,4}[ \t]?\.?[ \t]{0,3}madde(?:s[ıiİ]|ler[ıiİ])?)[ \t\r]*$/iu;
/** Kanunla başlayan satır: "TBK hükümleri", "6098 sayılı …", "Türk Borçlar Kanunu". */
const kanunlaBaslar = (satir: string): boolean =>
  KISALTMALAR.has(katliHarfler(/^[ \t]*(\p{L}{2,8})(?!\p{L})/u.exec(satir)?.[1] ?? "")) || /^[ \t]*(?:\d{3,4}[ \t]{0,3}(?:sayılı|s\.)|\p{Lu}\p{L}*[ \t]{1,2}(?:(?:\p{Lu}\p{L}*|ve|ile)[ \t]{1,2}){0,7}(?:Kanunu?|Yasası|KANUNU?|YASASI)(?!\p{L}))/u.test(satir);
/** Yalnız kanun adından oluşan satır: "## KVKK", "- 6698 sayılı KVKK", "KVKK (6698):", "Türk Borçlar Kanunu". */
const yalnizKanun = (satir: string): boolean => {
  const ad = /^[^\p{L}\d]{0,12}(?:\d{1,3}[.)][^\S\n]{0,3})?(?:\d{3,4}[^\S\n]{0,3}(?:sayılı|s\.)[^\S\n]{0,3})?(\p{L}[\p{L} ]{1,80}?)[^\S\n]{0,3}(?:\(\d{3,4}\))?[^\S\n]{0,3}:?$/u.exec(satir.trimEnd())?.[1] ?? "";
  return KISALTMALAR.has(katliHarfler(ad)) || /^(?:\p{Lu}\p{L}* {1,2}(?:ve {1,2})?){0,7}(?:Kanunu?|Yasası|KANUNU?|YASASI)$/u.test(ad);
};
/** Satırın sonunda ayraçta yazan kanun: "Madde 49. Haksız fiil [(TBK)]". */
const sondakiKanun = (satir: string): string | null => {
  const ad = /[([]([^()[\]\n]{2,60})[)\]][ \t.;,]{0,3}$/.exec(satir)?.[1];
  return ad !== undefined && kanunlaBaslar(ad) ? ad : null;
};
/** Kanunla biten satır: "Uygulanacak hüküm TBK", "… Türk Borçlar Kanunu". */
const kanunlaBiter = (satir: string): boolean => KISALTMALAR.has(katliHarfler(/(?<!\p{L})(\p{L}{2,8})[^\S\n]*$/u.exec(satir)?.[1] ?? "")) || /(?:Kanunu?|Yasası|KANUNU?|YASASI)[^\S\n]*$/u.test(satir);

/**
 * Satır sonunun yerine ne yazılacağı. Cümle içinde bölünmüş satırda (e-posta, PDF kopyası: "Borçlar⏎Kanunu'nun 347.⏎maddesi", "2024/512 E.⏎2025/880 K.") boşluk; boş satırda, liste/başlık imiyle başlayan satırda
 * ve cümle bitince satır sonu kalır. Sıra noktası ("9.") ve kısaltma noktası ("E.", "m.", "md.", "HD.") cümle sonu değildir. Art arda iki madde satırı ("m. 5, KVKK⏎m. 49, TBK") da ayrıdır.
 * Maddeyle biten satırın ardından kanun geliyorsa maddelerin yönüne bakılır: "KVKK m. 5 ve m. 6⏎TBK hükümleri"nde sınır, "m. 5 KVKK, m. 6⏎TBK"de boşluk. Yönü belli değilse ("Madde 5 – KVKK, madde 6⏎TBK") çizgi
 * yazılır: madde iki kanuna da eşit uzaklıkta kalır, hiçbirine bağlanmaz, sayılır.
 */
function satirSonu(s: string, i: number, kisalar: ReadonlySet<string>): " " | "\n" | " – " {
  const alttaki = (): string | null => sondakiKanun(/^[^\n]*/.exec(s.slice(i + 1, i + 201))![0]);
  /** "Madde 49. Haksız fiil (TBK)⏎Madde 50. Zararın ispatı (TBK)": iki satır da aynı kanunu yazıyor; madde belgenin değil, onundur. */
  const ayniKanunlu = (): boolean => {
    const kanun = alttaki();
    return kanun !== null && s.slice(Math.max(0, i - 70), i).replace(/[)\] \t.:;,]{1,6}$/, "").endsWith(kanun);
  };
  /** "m. 5. Veri işleme (KVKK)⏎m. 49. Tazminat (TBK)": her madde kendi satırının; "KVKK m. 5, TBK⏎m. 49. Davanın reddine"de satır bölünmüştür. */
  const kisaListe = (): boolean => kisaBaslikMi(satir()) || (sondakiKanun(s.slice(Math.max(0, i - 70), i)) !== null && alttaki() !== null);
  const once = s.slice(Math.max(0, i - 12), i).trimEnd();
  if (once === "" || /[;!?]$/.test(once)) return "\n";
  if (/\p{L}\p{Ll}["”'’)]?\.$/u.test(once) && !/(?<!\p{L})(?:md|mad|vd|no|sy)\.$/iu.test(once)) return "\n";
  const sonra = s.slice(i + 1, i + 41);
  if (/^[ \t\r]*(?:\n|$)/.test(sonra) || /^[ \t]*[-*•·#>|–]/.test(sonra)) return "\n";
  const satir = (): string => s.slice(s.lastIndexOf("\n", i - 1) + 1, i);
  if (YALIN_MADDE_SATIRI.test(sonra.split("\n", 1)[0]!) && YALIN_MADDE_SATIRI.test(satir())) return "\n";
  if ((MADDE_SATIRI.test(sonra) && MADDE_SATIRI.test(satir().slice(0, 40))) || (SUREN_SATIR.exec(once)?.[1] === undefined && baslikSatiriMi(s.slice(i + 1, i + 121)) && (!tekKisaMadde(sonra, kisalar) || kisaListe()) && satir().trim() !== "" && !ayniKanunlu()) || (ardisikSatirMi(satir().slice(0, 40), sonra) && !ayniKanunlu())) return "\n";
  // "Yapılacaklar⏎KVKK⏎Madde 5 – İşleme şartları": altında madde olan yalın kanun adı da başlıktır
  const [ad, alti] = [/^[^\n]{2,120}\n/.exec(s.slice(i + 1, i + 122))?.[0], (n: number): string => s.slice(i + 1 + n, i + 121 + n)];
  if (ad !== undefined && baslikSatiriMi(alti(ad.length)) && yalnizKanun(ad)) return "\n";
  if (!kanunlaBaslar(sonra) || !MADDEYLE_BITEN.test(s.slice(Math.max(0, i - 40), i))) return " ";
  const imli = /^[ \t]*[-•·–]/.test(satir());
  const oncesi = katla(imli ? satir().slice(-BAGSIZ_UZAKLIGI) : s.slice(Math.max(0, i - BAGSIZ_UZAKLIGI), i));
  if (!KANUN_ANISI.test(oncesi)) return imli ? "\n" : " ";
  const yon = maddelerinYonu(oncesi);
  return yon === "ters" ? " " : yon === "duz" ? "\n" : " – ";
}

/**
 * Kanunun önünde yazan maddenin numarası ve eki (katlanmış): "5", "8/A", "5/2-f", "5-a", "5'inci". Ekte boşluk, virgül ve çizgi yoktur (tek bent harfinin çizgisi dışında), numaraların arasında ise hep bunlardan
 * biri vardır: her dizi tek biçimde bölünür. Aynı karakteri ek de ayraç da alabilseydi ("1-1-1-…", "1ve1ve…") süre her numarada katlanırdı.
 */
const EKLI_NUMARA = "\\d{1,4}(?:[^\\s\\d,;()–-][^\\s,;()–-]{0,7})?(?:-(?!m)\\p{L}(?![\\p{L}\\d.]))?";
const NUMARA_ARASI = "(?:[ \\t]{0,2}[,–-][ \\t]{0,2}|[ \\t]{1,2}(?:ve|veya|ile|ila)[ \\t]{1,2})";
const MADDE_BASI = "(?<!\\p{L})(?:madde|mad|md|m)[ \\t]{0,2}[.:]?[ \\t]{0,3}\\d|(?<!\\d)\\d{1,4}[ \\t]?\\.?[ \\t]{0,3}madde";
/**
 * Kanunun önünde yazan madde ya da madde dizisi (katlanmış): "m. 5 [KVKK]", "m. 5, 6 ([KVKK])", "5. madde Türk Borçlar [Kanunu]". Grup 1: maddeyle kanun arasındaki söz; kanunun adı, fıkra, ayraç ya da tırnak
 * olabilir ("m. 5 f. 2 [KVKK]", "m. 5 vd. [KVKK]"), yeni bir madde ya da ";" olamaz. Noktayla biten madde önceki cümlenindir.
 */
const KANUNDAN_ONCEKI_MADDE = new RegExp(
  `(?:(?<!\\p{L})(?:madde(?:ler)?|mad|md|m)(?:[ \\t]{0,2}[.:])?[ \\t]{0,3}${EKLI_NUMARA}(?:${NUMARA_ARASI}(?:(?:madde|mad|md|m)(?:[ \\t]{0,2}\\.)?[ \\t]{0,2})?${EKLI_NUMARA}){0,10}(?<![.:])|` +
    `(?<![\\p{L}\\d])(?:${EKLI_NUMARA}${NUMARA_ARASI}){0,10}\\d{1,4}[ \\t]?\\.?[ \\t]{0,3}madde\\p{L}{0,8})(?![\\p{L}\\d.])((?:(?!${MADDE_BASI})[^;!?\\n]){0,60})$`,
  "u",
);
/** Maddeyle kanun arasında cümle bitti mi (katlanmış): "m. 5 uyarınca. KVKK", "m. 5 f. 2. KVKK"; "m. 5 vd. KVKK"de bitmez. */
const CUMLE_BITTI = /\p{L}{4,}\.|(?<!(?<!\p{L})(?:vd|vb|bkz))\.[ \t]*$/u;
/** Hâl eki almış madde (katlanmış) ardındaki kanunun değildir: "7. maddesinde [KVKK]", "m. 9'daki [KVKK]". Tamlayan eki ("5. maddesinin 2. fıkrası") ve sıra eki ("5'inci") hâl eki sayılmaz. */
const HAL_EKI = /(?:madde(?!(?:si|ler|leri)?(?:n?in)?$)\p{L}+|['’](?!(?:[iu]?nc[iu]|n?[iu]n)$)\p{L}+)$/u;
/** Maddeyle kanun arasında maddenin kendi parçaları (katlanmış): "f. 2", ", 2. fıkrası", "(2)", "b. a", "vd.", "ve devamı", tırnak ve yazı imi. */
const MADDENIN_PARCASI =
  /,?[ \t]{0,3}(?<!\p{L})(?:(?:fk|f|b|c)\.?[ \t]{0,2}(?:\d{1,2}|\p{L})(?![\p{L}\d])|(?:\d{1,2}\.?[ \t]{0,2}|(?:son|ilk|\p{L}{2,8}[iu]nci)[ \t]{1,2})?(?:fikra(?:si|lar|lari)?|ben[td](?:i|ler|leri)?|cumle(?:si|ler|leri)?)(?:n?[iu]n)?(?!\p{L})(?:[ \t]{0,2}\d{1,2}(?!\d)|[ \t]{1,2}\(?\p{L}(?!\p{L})\)?)?|(?:ve[ \t]{1,2})?devami?(?!\p{L})|v[db](?!\p{L}))\.?|\([^\s()]{1,4}\)|(?<!\p{L})['’]?(?:n?[iu]n|s?[iu])(?!\p{L})|["'“”„‘’«»*_()[\]]/gu;
/** Maddeyi ardındaki kanundan ayıran söz (katlanmış): "m. 8 ve [KVKK]", "7. maddesi gereği [KVKK]", "m. 9 uyarınca [KVKK]", "2. fıkrasındaki [KVKK]". */
const AYIRAN_SOZ = /(?<!\p{L})(?:ve|veya|ya|ile|ila|de|da|ise|hem|yine|yerine|geregi|gore|icin|kadar|uzere|dair|iliskin|\p{L}+(?:[iu]nca|[iu]nce|nd[ae](?:ki)?|nd[ae]n|[iu]yl[ae]|r[ae]k))(?!\p{L})/u;
/**
 * Maddeyle ardındaki kanunun arası: `bitisik` "m. 5 f. 2 [KVKK]", "m. 5 Türk Borçlar [Kanunu]", "5. madde ([KVKK])"; `virgullu` "m. 5, [KVKK]"; `ayri` "AİHS m. 8 [KVKK]", "m. 8 ve [KVKK]", "9. maddesindeki [KVKK]";
 * `belirsiz` "Madde 5 – [KVKK]", "m. 5 hükmü ([KVKK])", "m. 5⏎[KVKK]" ve sözleşme başlığı da olabilen "Madde 5 [KVKK]". Tabloda olmayan uzun ad araya giren sözden ayırt edilemez: `belirsiz`dir.
 */
type Yakinlik = "bitisik" | "virgullu" | "ayri" | "belirsiz";
function yakinligi(onu: string, madde: string, ara: string, kanun: string, bolunmus: boolean): Yakinlik {
  const kalan = (/^(?:ana)?(?:kanun|yasa)/.test(kanun) ? ara.replace(ADIN_BASI, "") : ara).replace(MADDENIN_PARCASI, " ").trim();
  if (BASKA_METIN_ONCESI.test(onu) || HAL_EKI.test(madde) || AYIRAN_SOZ.test(kalan)) return "ayri";
  if (bolunmus || !/^,?$/.test(kalan) || (kalan === "" && /madde/.test(madde) && !/[("'“”„‘’«[]/.test(ara))) return "belirsiz";
  return kalan === "" ? "bitisik" : "virgullu";
}

/** Kanun ile onun maddesi arasında yazan (katlanmış): "[KVKK] m. 5", "[KVKK]'nın 5. maddesi", "[KVKK] uyarınca m. 5". */
const KANUNDAN_MADDEYE = /^[\p{L}'’)]{0,12}(?:[ \t]{1,3}\p{L}{1,12})?[ \t]{0,3}$/u;
const VIRGULLU_MADDEYE = /^[\p{L}'’)]{0,12}[ \t]{0,2},[ \t]{0,3}$/u;
/** Kanunun ardında ayraçsız yazılmış kendi maddesi (katlanmış): "[KVKK] m. 5", "[Kanunu] (KVKK) m. 5", "[KVKK]'nın 5. maddesi", "[KVKK] (m. 5)", "[KVKK]/5", "[KVKK] uyarınca m. 5". Grup 1: metin o maddeyle bitiyor. */
const KANUNUN_MADDESI =
  /^[\p{L}'’]{0,12}(?:[ \t]{0,2}\([^()\n]{1,24}\)['’]?\p{L}{0,8})?\)?(?:[ \t]{1,3}(?!(?:ve|veya|ya|ile|ila|ise|hem|ayrica)(?!\p{L}))\p{L}{2,12}(?=[ \t]{1,3}(?:madde|mad|md|m)(?!\p{L})))?[ \t]{0,3}(?:\(?(?:(?:gecici|muvakkat|mukerrer|muk|ek)[ \t]{1,3}|(?:gec|muk)\.[ \t]{0,3}){0,2}(?:madde|mad|md|m)(?!\p{L})[ \t]{0,2}[.:]?[ \t]{0,3}|(?!ek[ \t]{1,3}\d)(?:(?:gecici|muvakkat|mukerrer|muk|ek)[ \t]{1,3}|(?:gec|muk)\.[ \t]{0,3}){1,2}|\/[ \t]?)?\d{1,4}(?:[^\s,;]{0,8}(?:[ \t]{0,3}madde\p{L}{0,8})?[ \t]*($)|)/u;

/** "m. 5 / [6698 sayılı]", "m. 5 / 6698 s. [Kanun]"daki çizgi (katlanmış; `ATIF_ARASI` onu " ;" yapar). */
const CIZGIDEN_KANUNA = /(?<=[ \t]);[ \t]{0,3}(?:\d{3,4}[ \t]{0,3}sy?\.[ \t]{0,3})?$/u;

/**
 * Maddeyle biten metinde (katlanmış) maddeler kanunun ardında mı yazıyor ("duz": "KVKK m. 5, m. 6"), önünde mi ("ters": "m. 5 KVKK, m. 49")? Satır sonundaki maddenin kanunu buna göre öndeki ya da ardındakidir.
 * Kanıt kesin değilse "belirsiz". Yönü zincirin ilk halkası belirler: maddenin önünde düz yazılmış bir kanun varsa madde onundur ("TBK m. 49, KVKK, m. 5⏎TCK"). Ardında kendi maddesi yazan kanun ters yazımın
 * kanıtı olmaz: "AİHS m. 8 KVKK m. 5, m. 6⏎TBK".
 */
function maddelerinYonu(oncesi: string): "duz" | "ters" | "belirsiz" {
  const metin = oncesi.replace(/(?<!\n)\n(?!\n)/g, " ");
  let yon: "duz" | "ters" | "belirsiz" = "duz";
  let yakinlik: Yakinlik | null = null;
  let son = -1;
  for (const k of metin.matchAll(KANUN_ANILARI)) {
    const bas = Math.max(0, son);
    const arada = metin.slice(bas, k.index);
    son = k.index + k[0].length;
    // "m. 5 / 6698 sayılı Kanun, m. 49": m. 5'in önünde kanun yoksa çizgi iki atfı ayırıyor da, maddeyi ardındaki kanuna bağlıyor da olabilir
    const ara = yon === "duz" && bas > 0 ? arada : arada.replace(CIZGIDEN_KANUNA, (c) => " ".repeat(c.length));
    const x = KANUNDAN_ONCEKI_MADDE.exec(ara);
    if (x !== null && !CUMLE_BITTI.test(x[1]!)) {
      const onu = ara.slice(0, x.index).replace(ONEK_ONCESI, "");
      const maddeSonu = ara.length - x[1]!.length;
      yakinlik = yakinligi(onu, ara.slice(x.index, maddeSonu), x[1]!, k[0], oncesi.slice(bas + maddeSonu, k.index).includes("\n"));
      if (ara !== arada && yakinlik !== "ayri") yakinlik = "belirsiz";
      if (bas > 0 && yon === "duz" && (KANUNDAN_MADDEYE.test(onu) || (yakinlik !== "bitisik" && VIRGULLU_MADDEYE.test(onu)))) yakinlik = null; // madde önündeki kanunun
    } else if (bas === 0 || /[\d,;:\n]|\.(?![ \t]*\()/.test(arada.replace(ADIN_BASI, ""))) [yon, yakinlik] = ["duz", null];
    if (yakinlik === null) continue;
    // "6698 sayılı … Kanunu (KVKK)" tek kanundur: arada madde ya da ayraç yoksa kanıt aynı kalır, ardındaki söz yeniden okunur
    const sonrasi = metin.slice(son);
    const kendi = KANUNUN_MADDESI.exec(sonrasi);
    if (yakinlik === "bitisik") yon = kendi === null || kendi[1] !== undefined ? "ters" : "belirsiz";
    else if (yakinlik === "virgullu" && /^[\p{L}'’)]{0,12}[ \t]{0,2};/u.test(sonrasi)) yon = "ters"; // "m. 5, KVKK; m. 49⏎TBK"
    else yon = yakinlik === "ayri" || kendi !== null ? "duz" : "belirsiz";
  }
  return yon;
}

// --- ayıklama: ortak tipler ----------------------------------------------------------------------------------------------------------

/** `gecersizFikra`: metinde bir fıkra anılıyordu ama 1–99 sayısına çözülemedi (0, > 99, sözcük, "son"…): atıf şemaya uysun diye fıkrasız verilir, ancak işaretlenir. */
type Aday = { bas: number; atif: Atif; yer: Yer; gecersizFikra?: true; tablodaki?: TablodakiKanun; zincir?: true };
type Aralik = { bas: number; son: number };
/** Atfın metinde yazıldığı yer. `sahip`: kanunun ya da mahkemenin anıldığı söz; `numara`: madde ya da esas ve karar numarası; `bas`: atfı baştan anlatan sözün başı ("m. 49, 50 TBK"da 50 için "m."). */
type Yer = { bas: number; sahip: Aralik; numara: Aralik };
/** Atıftaki adın tabloda karşılık geldiği kanun. */
export type TablodakiKanun = { no: string; ad: string };

/** `dizi[i].bas >= konum` olan ilk indeks (dizi `bas`a göre sıralı). */
function ilkIndeks(dizi: readonly { bas: number }[], konum: number): number {
  let alt = 0;
  let ust = dizi.length;
  while (alt < ust) {
    const orta = (alt + ust) >>> 1;
    if (dizi[orta]!.bas < konum) alt = orta + 1;
    else ust = orta;
  }
  return alt;
}

// --- ortak kalıp parçaları ---------------------------------------------------------------------------------------------------------

/** Satır sonu dışındaki boşluk: hazırlanmış metinde kalan satır sonu her zaman bir sınırdır (`metniHazirla`). */
const B = "[^\\S\\n]";
const KESME = "['’‘`´]";
const SINIR_ONCE = "(?<![\\p{L}\\p{N}])";
const SINIR_SONRA = "(?![\\p{L}\\p{N}])";

// --- karar atfı: daire ve kurul adları (katlanmış metin üzerinde) --------------------------------------------------------------------

type Mahkeme = "Yargıtay" | "Danıştay";

/** Kurum adının sonundaki iyelik eki ("Yargıtay'ın", "Danıştay'ın"). */
const KURUM_EKI = `(?:${KESME}?(?:in|un|nin|nun))?`;
const YARGITAY = `(?:yargitay${KURUM_EKI}|yarg\\.?|y(?:\\.|(?=\\d)))`;
const DANISTAY = `danistay${KURUM_EKI}`;
/** "Yargıtay (Kapatılan) 17. Hukuk Dairesi", "17. (Kapatılan) Hukuk Dairesi", "Yargıtay Yüksek 18. Ceza Dairesi": kaynak o kararları dairenin kendi adıyla taşır. */
const DAIRE_SIFATI = `(?:\\(?${B}?(?:kapatilan|birlesen|mulga|yuksek)${B}?\\)?${B}{0,3}){0,2}`;

/** Katlanmış (ASCII) ve bitişik sıra sözcükleri: "birinci" … "yirmidokuzuncu". */
const SIRALAR: ReadonlyMap<string, number> = (() => {
  const birler = ["", "birinci", "ikinci", "ucuncu", "dorduncu", "besinci", "altinci", "yedinci", "sekizinci", "dokuzuncu"];
  const harita = new Map<string, number>([["onuncu", 10], ["yirminci", 20]]);
  for (let n = 1; n <= 9; n++) for (const [on, taban] of [["", 0], ["on", 10], ["yirmi", 20]] as const) harita.set(`${on}${birler[n]!}`, taban + n);
  return harita;
})();
/** "On İkinci" ve "Onikinci" aynı sıradır. */
const SIRA_ALTERNATIFLERI = [...SIRALAR.keys()]
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/^(on|yirmi)(?=bir|iki|ucu|dor|bes|alt|yed|sek|dok)/, `$1${B}{0,3}`))
  .join("|");
/** Gruplar: rakamla sıra ("9.", "9", "9'uncu"), sözcükle sıra. */
const SIRA = `(?:(\\d{1,2})(?:${B}?${KESME}?${B}?(?:i?nci|u?ncu))?${B}?\\.?|(${SIRA_ALTERNATIFLERI}))`;
/** Gruplar: tür (hukuk/ceza/…), "HD"/"CD" kısaltmasının ilk harfi. Çoğul ("Dairelerinden oluşan Müşterek Heyet") tek daire değildir. */
const DAIRE_TURU = `(?:(?:(hukuk|ceza|idari${B}{1,3}dava|vergi${B}{1,3}dava)${B}{1,3})?(?:daire(?!ler)\\p{L}{0,10}|d(?=\\.)\\.?)|([hc])${B}?\\.?${B}?d\\.?)`;
/**
 * Gruplar: Yargıtay kurulunun türü (açık ad), Danıştay kurulunun türü (açık ad), Yargıtay kısaltmasının ilk harfi, Danıştay kısaltmasının ilk harfi.
 * "Y.H.G.K.", "YHGK", "HGKnun"; "İDDK", "D.İ.D.D.K.", "İDDGK"; "İdari Dava Daireleri (Genel) Kurulu".
 */
const KURUL_ADI =
  `(?:(hukuk|ceza)${B}{1,3}genel${B}{1,3}kurul(?!lar)\\p{L}{0,8}|(idar[ei]|vergi)${B}{1,3}dava${B}{1,3}daireleri(?:${B}{1,3}genel)?${B}{1,3}kurul(?!lar)\\p{L}{0,8}` +
  `|(?:y${B}?\\.?${B}?)?([hc])${B}?\\.?${B}?g${B}?\\.?${B}?k(?:n[iu]n|nca)?\\.?|(?:d${B}?\\.?${B}?)?([iv])${B}?\\.?${B}?d${B}?\\.?${B}?d${B}?\\.?${B}?(?:g${B}?\\.?${B}?)?k(?:n[iu]n|nca)?\\.?)`;

/** Kanonik adlar kaynağın künyesindeki yazımdır (adres `slug`ı canlı ve arşiv künyesiyle eşleşmelidir): Bedesten "İdare Dava Daireleri Kurulu" yazar. */
const kurulAdi = (yargitay: string | undefined, danistay: string | undefined): { mahkeme: Mahkeme; ad: string } =>
  yargitay !== undefined
    ? { mahkeme: "Yargıtay", ad: yargitay.startsWith("h") ? "Hukuk Genel Kurulu" : "Ceza Genel Kurulu" }
    : { mahkeme: "Danıştay", ad: danistay!.startsWith("i") ? "İdare Dava Daireleri Kurulu" : "Vergi Dava Daireleri Kurulu" };

/** Daire adı: Yargıtay'da hukuk/ceza belirtilmemişse `null` (adrese çevrilemez), Danıştay'da "N. Daire". */
function daireAdi(mahkeme: Mahkeme, rakam: string | undefined, sozcuk: string | undefined, tur: string | undefined, kisaltma: string | undefined): string | null {
  const n = rakam !== undefined ? Number(rakam) : SIRALAR.get((sozcuk ?? "").replace(/\s+/g, ""));
  if (n === undefined || n < 1) return null;
  const tip = kisaltma === "h" || tur === "hukuk" ? "Hukuk" : kisaltma === "c" || tur === "ceza" ? "Ceza" : null;
  if (mahkeme === "Yargıtay") return tip === null ? null : `${n}. ${tip} Dairesi`;
  return tip === null ? `${n}. Daire` : null;
}

export const genelKurulMu = (daire: string): boolean => daire === "Hukuk Genel Kurulu" || daire === "Ceza Genel Kurulu";

/** Dairenin kimliğini değiştirmeyen sözler atılır: baştaki "T.C.", sondaki "Başkanlığı" ve "(Kapatılan)". */
const daireTemizle = (daire: string): string => daire.replace(/^\s*T\.?\s?C\.?\s+/u, "").replace(/(?:\s+ba[şs]kanl[ıi][ğg][ıi](?:['’]?n[ıi]n)?|\s*\(\s*kapat[ıi]lan\s*\))+\s*$/iu, "");
/** Bütün dizgiyi tanır (kısmi eşleşme yok). Gruplar: 1 Yargıtay, 2 Danıştay, 3–4 `SIRA`, 5–6 `DAIRE_TURU`, 7–10 `KURUL_ADI`. */
const DAIRE_YAZIMI = new RegExp(`^(?:(${YARGITAY})|(${DANISTAY}))?${B}{0,3}(?:${DAIRE_SIFATI}${SIRA}${B}{0,3}${DAIRE_SIFATI}${DAIRE_TURU}|${KURUL_ADI})(?:${B}?${KESME}?${B}?(?:nin|nun))?$`, "u");
/** Danıştay kısaltması noktasız da yazılır ("6. D"); serbest metinde nokta aranır. */
const NOKTASIZ_D = /(?<=\d\.?\s?)d$/;

/**
 * Açık atıftaki daire adını kanonik ada çevirir (yukarıdaki "Daire adı normalleştirme"): Yargıtay için "N. Hukuk Dairesi" / "N. Ceza Dairesi" /
 * "Hukuk Genel Kurulu" / "Ceza Genel Kurulu"; Danıştay için "N. Daire" / "İdare Dava Daireleri Kurulu" / "Vergi Dava Daireleri Kurulu". Tanınmayan, mahkemeyle çelişen
 * ("Yargıtay" + "Danıştay 6. Daire", Danıştay + hukuk dairesi) ya da hukuk/ceza türü belirtilmemiş Yargıtay dairesi olduğu gibi döner.
 */
export function daireyiNormallestir(mahkeme: Mahkeme, daire: string): string {
  const m = DAIRE_YAZIMI.exec(katla(daireTemizle(daire)).replace(/\s+/g, " ").replace(/[\s,;:]+$/, "").trim().replace(NOKTASIZ_D, "d."));
  if (m === null) return daire;
  if ((m[1] !== undefined && mahkeme !== "Yargıtay") || (m[2] !== undefined && mahkeme !== "Danıştay")) return daire;
  const yargitayKurulu = m[7] ?? m[9];
  const danistayKurulu = m[8] ?? m[10];
  if (yargitayKurulu !== undefined || danistayKurulu !== undefined) {
    const k = kurulAdi(yargitayKurulu, danistayKurulu);
    return k.mahkeme === mahkeme ? k.ad : daire;
  }
  return daireAdi(mahkeme, m[3], m[4], m[5], m[6]) ?? daire;
}

/**
 * Daire adının karşılaştırma anahtarı. Kaynağın etiketi, atıftaki ad ve `tr://` adresindeki birim (tireleri boşluk yapılarak) aynı işlevden geçer: "Danıştay 15. Daire Başkanlığı" = "15. Daire",
 * "İdari …" = "İdare Dava Daireleri Kurulu". Tanınmayan ad yalnız slug'a çevrilir.
 */
export const daireAnahtari = (mahkeme: Mahkeme, daire: string): string => slug(daireyiNormallestir(mahkeme, daireTemizle(daire)));

// --- karar atfı: metindeki kurumlar ----------------------------------------------------------------------------------------------------

/**
 * Metinde karar numarasının sahibi olabilecek kurum. `daire: null`: numarası Yargıtay/Danıştay'a yazılmaması gereken kurum (alt mahkeme, BAM, "Dairemiz", başka kurul, türü
 * yazılmamış daire): atıf üretmez, ardındaki numaranın daha öndeki daireye bağlanmasını engeller.
 */
type Kurum = { bas: number; son: number; daire: { mahkeme: Mahkeme; ad: string } | null };

const TAM_DAIRE = new RegExp(`${SINIR_ONCE}(askeri${B}{1,3})?(?:(${YARGITAY})|${DANISTAY})${B}{0,3}${DAIRE_SIFATI}${SIRA}${B}{0,3}${DAIRE_SIFATI}${DAIRE_TURU}${SINIR_SONRA}`, "gu");
/** Kurum adı olmadan: "9. HD", "9 HD", "6. D". Genel Kurul numarasının içindeki daire değildir ("2017/11.HD-10"). */
const KISA_DAIRE = new RegExp(`(?<![\\p{L}\\p{N}/)]|/${B})(\\d{1,2})(?:${B}?\\.${B}{0,3}(?:([hc])\\.?${B}?d|d)|${B}{0,3}([hc])\\.?d)\\.?${SINIR_SONRA}`, "gu");
const KURUL = new RegExp(`${SINIR_ONCE}(?:(?:${YARGITAY}|${DANISTAY})${B}{0,3})?${KURUL_ADI}${SINIR_SONRA}`, "gu");
/** Numaranın başka bir sahibi: alt mahkeme, BAM/BİM, "Dairemizin", öbür daire ve kurullar, içtihadı birleştirme, savcılık, icra müdürlüğü, hakem. */
const ENGEL = new RegExp(
  `(?<!\\p{L})(?:mahkeme\\p{L}{0,14}|mah(?=\\.)|(?:asliye|sulh)${B}{1,3}(?:hukuk|ceza|ticaret)|agir${B}{1,3}ceza|ilk${B}{1,3}derece(?!${B}{1,3}mahkeme)|bolge${B}{1,3}(?:adliye|idare)|i?bam|i?\\.?b\\.a\\.m|bim|(?:dairemiz|kurulumuz)\\p{L}{0,6}|(?:(?:hukuk|ceza|vergi|icra|ayni|dava)${B}{1,3})?daire(?:si|nin|ler)\\p{L}{0,10}` +
    `|kurul(?:u${KESME}?(?:nun|nca)|${KESME}?(?:un|ca))|heyet(?:in|ince)|ictiha(?:di|tlari)${B}{1,3}birlestirme|y?\\.?i\\.?b\\.?(?:[hcb]\\.?){0,2}(?:g\\.?)?k|mudurlu[gk]\\p{L}{0,10}|savcili[gk]\\p{L}{0,10}|hakem\\p{L}{0,10})(?!\\p{L})`,
  "gu",
);
/** Mahkeme kısaltmaları; özgün metinde BÜYÜK harfle yazılır ("ATM'nin", "5. ACM", "AYM"). */
const MAHKEME_KISALTMASI = /(?<![\p{L}\p{N}])(?:A[TSH]M|A[ĞG]?CM|AS[CHT]M|SU?[CH]M|[İI][DHCŞ]M|T[ÜU]?KM|VM|FSH[HC]?M|UYM|AYM|A[İI]HM)(?![\p{L}\p{N}])/gu;
/** Engel gibi görünen ama numaranın sahibi olmayan sözler: "İlk Derece Mahkemesi sıfatıyla verdiği", "Dairemizce de benimsenen". */
const ENGEL_DEGIL = new RegExp(`^${B}{1,3}(?:sifat|(?:d[ae]${B}{1,3})?(?:benims|kabul|katil|paylas))`);
/** Yönelme hâli numaranın sahibi değildir: "9. Hukuk Dairesine gönderilen …", "HGK'ya giden …". */
const YONELME = new RegExp(`(?:daire(?:si)?(?:ne|ye)|kuruluna)$|^${B}?${KESME}${B}?(?:[ny][ae])(?!\\p{L})`, "u");
/** Aynı cümlede, mahkemesi yazılmamış daireden önce: "İstanbul BAM'ın uygulaması da bu yöndedir (13. HD …)". Daireye en yakını belirler: "İstanbul BAM 13. HD …; İzmir BAM 11. HD …". */
const ISTINAF_ISARETI = /(?<!\p{L})(?:i?bam|b\.a\.m|bolge adliye|istinaf)(?!\p{L})/gu;
const ISTINAF_PENCERESI = 120;
/** "Ankara 23. HD": başında kurum adı değil BAM kenti olan daire istinaf dairesidir. */
const BAM_KENTI = /(?<!\p{L})(?:adana|ank(?:ara|\.)|antalya|bursa|denizli|diyarbakir|erzurum|gaziantep|ist(?:anbul(?:[^\S\n]anadolu)?|\.)|izm(?:ir|\.)|kayseri|konya|malatya|sakarya|samsun|tekirdag|trabzon|van)[^\S\n]{0,3}\(?[^\S\n]{0,2}$/u;
/** "AYİM 1. D.", "Ankara Bölge İdare Mahkemesi 5. D.", "Sayıştay'ın 5. D.": kısaltılmış dairenin hemen önünde başka bir mahkeme yazıyor. */
const BASKA_MAHKEMENIN = new RegExp(`(?<!\\p{L})(?:ayim|bim|sayistay|mahkemesi|as\\.${B}?yrg\\.)(?:${KESME}?n?[iu]n)?${B}{0,3}(?:\\(${B}?)?$`, "u");
/** Yargıtay'da ve Danıştay'da bugüne kadarki en büyük daire sırası; mahkemesi yazılmamış daha büyük sıra istinaf dairesidir. */
const EN_BUYUK_DAIRE = { Yargıtay: 23, Danıştay: 17 } as const;
const BIRLESTIRME_ONCESI = /birlestirme[^\S\n]{1,3}$/;

/** Metindeki kurumlar, konuma göre sıralı ve çakışmasız. */
function kurumlariBul({ t, oz }: Metin): Kurum[] {
  const hepsi: Kurum[] = [];
  const ekle = (x: RegExpExecArray, daire: Kurum["daire"]): void => {
    const son = x.index + x[0].length;
    hepsi.push({ bas: x.index, son, daire: daire === null || YONELME.test(x[0]) || YONELME.test(t.slice(son, son + 6)) ? null : daire });
  };
  for (const x of t.matchAll(TAM_DAIRE)) {
    const mahkeme: Mahkeme = x[2] !== undefined ? "Yargıtay" : "Danıştay";
    const ad = x[1] !== undefined ? null : daireAdi(mahkeme, x[3], x[4], x[5], x[6]);
    ekle(x, ad === null ? null : { mahkeme, ad });
  }
  for (const x of t.matchAll(KISA_DAIRE)) {
    const once = t.slice(Math.max(0, x.index - ISTINAF_PENCERESI), x.index);
    const tur = x[2] ?? x[3];
    const mahkeme: Mahkeme = tur === undefined ? "Danıştay" : "Yargıtay";
    const isaret = [...once.matchAll(ISTINAF_ISARETI)].pop();
    const istinaf = BAM_KENTI.test(once) || (isaret !== undefined && !CUMLE_SONU.test(once.slice(isaret.index) + x[0]));
    const ad = istinaf || BASKA_MAHKEMENIN.test(once) || Number(x[1]) > EN_BUYUK_DAIRE[mahkeme] ? null : daireAdi(mahkeme, x[1], undefined, undefined, tur);
    ekle(x, ad === null ? null : { mahkeme, ad });
  }
  for (const x of t.matchAll(KURUL)) ekle(x, BIRLESTIRME_ONCESI.test(t.slice(Math.max(0, x.index - 16), x.index)) ? null : kurulAdi(x[1] ?? x[3], x[2] ?? x[4]));
  for (const x of t.matchAll(ENGEL)) if (!ENGEL_DEGIL.test(t.slice(x.index + x[0].length, x.index + x[0].length + 16))) ekle(x, null);
  for (const x of oz.matchAll(MAHKEME_KISALTMASI)) ekle(x, null);
  hepsi.sort((a, b) => a.bas - b.bas || b.son - a.son);
  const cikti: Kurum[] = [];
  for (const k of hepsi) if (cikti.length === 0 || k.bas >= cikti[cikti.length - 1]!.son) cikti.push(k);
  return cikti;
}

// --- karar atfı: numaralar -------------------------------------------------------------------------------------------------------------

/**
 * `YYYY/N`. `orta`: Genel Kurul esas numarasının ortasında daire yazıyor ("2017/11-10", "2017/(11)11-10", "2017/16.MD-956"). Kaynağın künyesi bu daireyi atar ("2017/10"; yerel
 * veride 12/12 HGK ve 4/4 CGK kararının künyesiyle, başka kararlardan yapılan 28/28 atıfla sınandı). `sira` her zaman son sayıdır.
 */
type No = { bas: number; son: number; yil: number; sira: number; orta: boolean; yazim: string };

const GK_ORTA = `(?:\\(${B}?\\d{1,2}${B}?\\)${B}?(?:\\d{1,2})?|\\d{1,2})${B}?(?:\\.?${B}?(?:md|[hc]\\.?${B}?d)\\.?${B}?)?[-–]${B}?`;
/** "2007/83-2008/149" iki ayrı numaradır: tireden sonraki sayının ardında `/` varsa Genel Kurul yazımı değildir. */
const NUMARA = new RegExp(`(?<!\\p{N})(\\d{4})${B}{0,3}\\/${B}{0,3}(?:(${GK_ORTA})(\\d{1,6})(?!\\p{N}|${B}{0,3}\\/)|(\\d{1,9})(?!\\p{N}))`, "gu");

function numaralariBul(t: string): No[] {
  const cikti: No[] = [];
  for (const x of t.matchAll(NUMARA)) {
    const yil = Number(x[1]);
    const sira = Number(x[3] ?? x[4]);
    if (yil < 1900 || yil > 2100 || sira < 1) continue;
    cikti.push({ bas: x.index, son: x.index + x[0].length, yil, sira, orta: x[2] !== undefined, yazim: `${yil}/${(x[2] ?? "").replace(/\s+/g, "")}${sira}` });
  }
  return cikti;
}

/**
 * Okunmayan ama esas ve karar numarası olduğu belli yazımlar: tireli ("2025-6564 E., 2026-4478 K.") ve iki haneli yıl ("E. 25/6564, K. 26/4478"). Yalnız ikisi birlikte işaretliyse numaradır:
 * "TCK 53/1 e bendi" değildir. Atıf üretmez, sayılır.
 */
const OKUNMAYAN_CIFT = (() => {
  const no = `(\\d{2}(?:\\d{2})?${B}?[-–/]${B}?\\d{1,6})(?!\\p{N})`;
  const isaret = `(?:${B}{0,2}no)?${B}{0,2}[.:]{0,2}${B}{0,3}`;
  return new RegExp(
    `(?<![\\p{N}/.)-]|/${B})${no}${B}{0,3}(?:esas|e)(?!\\p{L})[.,;]{0,3}${B}{0,3}(?:ve${B})?${no}${B}{0,3}(?:karar|k)(?!\\p{L})` + `|(?<!\\p{L})(?:esas|e)${isaret}${no}(?:${B}|[,;–-]){0,4}(?:karar|k)${isaret}${no}`,
    "gu",
  );
})();
function okunmayanNumaralar(t: string, kurumlar: readonly Kurum[]): string[] {
  const ciftler = [...t.matchAll(OKUNMAYAN_CIFT)].flatMap((x) => [x[1], x[2], x[3], x[4]].flatMap((n) => (n === undefined || /^\d{4}[^\S\n]?\//.test(n) ? [] : [n.replace(/\s/g, "")])));
  const yilsizlar = kurumlar.flatMap(({ son, daire }) => (daire === null ? [] : (YILSIZ_NUMARA.exec(t.slice(son, son + 90))?.groups?.no ?? [])));
  return [...ciftler, ...yilsizlar];
}

/** Genel Kurul yazımını kaynağın künyesindeki yazıma çevirir: "2017/11-10" → "2017/10". Başka biçimler olduğu gibi döner. */
export function genelKurulNumarasi(no: string): string {
  const [n] = numaralariBul(katla(no));
  return n !== undefined && n.orta && n.bas === 0 && n.son === no.length ? `${n.yil}/${n.sira}` : no;
}

const NO_SOZU = `(?:\\.?${B}{0,2}(?:no|numarasi|sayisi|sayili|nolu)(?!\\p{L}))?`;
const SAYILI = "(?:sayili|numarali|nolu)";
const ESAS_ONCE = new RegExp(`(?<![\\p{L}\\p{N}])(?:esas|e)${NO_SOZU}${B}{0,2}[.:]{0,2}${B}{0,3}$`, "u");
const KARAR_ONCE = new RegExp(`(?<![\\p{L}\\p{N}])(?:karar|k)${NO_SOZU}${B}{0,2}[.:]{0,2}${B}{0,3}$`, "u");
const ESAS_SONRA = new RegExp(`^${B}{0,3}-?${B}{0,2}(?:esas|e|es(?=\\.))(?!\\p{L})`, "u");
const KARAR_SONRA = new RegExp(`^${B}{0,3}-?${B}{0,2}(?:karar\\p{L}{0,8}|kar(?=\\.)|k(?!\\p{L}))\\.?`, "u");
/** "2017/16-956 Esas, 2017/370 sayılı kararı": karar numarası yalnız bu sözle işaretli. */
const SAYILI_KARAR = new RegExp(`^${B}{0,3}${SAYILI}${B}{1,3}(?:\\p{L}{2,12}${B}{1,3}){0,2}(?:karar|ilam|hukum)`, "u");
/** "2016/3882-2017/6192 E.K." */
const ORTAK_ISARET = new RegExp(`^${B}{0,3}e${B}?[.,/-]{0,2}${B}?k(?!\\p{L})\\.?`, "u");
const YALNIZ_AYIRAC = new RegExp(`^${B}{0,3}[-–,|]${B}{0,3}$`);
/** İşaretsiz çiftin ardında bunlar varsa ikinci sayı karar numarası değildir: "… sayılı içtihatları", "… vb." (iki ayrı karar), "… E.", "-1234"; virgüllü listenin üçüncü numarası. */
const CIFT_DEGIL = new RegExp(
  `^(?:${B}|\\)){0,4}(?:(?:(?:${SAYILI}|no${KESME}lu)${B}{1,3}(?:\\p{L}{2,12}${B}{1,3}){0,2})?(?:karar|ilam|ictihat|dosya)lar|(?:vb|vs|gibi|benzeri)(?!\\p{L})|(?:esas|e)(?!\\p{L})|[-/]${B}?\\p{N})`,
  "u",
);
const LISTE_DEVAMI = new RegExp(`^${B}{0,3}(?:[,|]|ve${B})${B}{0,3}\\d{4}${B}?/`);

const AYLAR = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];
/** "05.02.2020", "5/2/2020", "05-02-2020", "5 Şubat 2020". Gruplar: gün, ay (rakam), ay (ad), yıl. */
const TARIH = `(\\d{1,2})(?:${B}?[./-]${B}?(\\d{1,2})${B}?[./-]${B}?|${B}{1,3}(${AYLAR.join("|")})${B}{1,3})(\\d{4})(?!\\p{N})`;
/** "T.", "Tarih:", "Karar tarihi:", "K.T.". */
const TARIH_ISARETI = `(?:(?:karar${B}{1,3}|k${B}?\\.?${B}?)?(?:t(?:arih\\p{L}{0,2})?${B}?[.:]{1,2}|tarihi?${B})${B}{0,3})?`;
const TARIH_SOZU = `${TARIH_ISARETI}${TARIH}${B}{0,3}(?:tari?h\\p{L}{0,4}|gun(?:lu)?|t)?(?!\\p{L})\\.?${B}{0,3}[,;:|)–-]?${B}{0,3}(?:(?:ve|ile)${B}{1,3})?(?:sayili${B}{1,3})?`;
const TARIH_BASI = "(?<!\\p{N}|\\p{N}[./-])";
const TARIH_ONCE = new RegExp(`${TARIH_BASI}${TARIH_SOZU}[,(:]?${B}{0,3}$`, "u");
/** "05.02.2020 tarihli Yargıtay 9. HD kararı (…)": dairenin hemen önündeki tarih. "Tarihli" yazmıyorsa ya da araya virgül giriyorsa önceki atfın olabilir. */
const TARIH_DAIREDEN_ONCE = new RegExp(`${TARIH_BASI}${TARIH}${B}{0,3}(?:tari?h\\p{L}{0,4}|gun(?:lu)?)${B}{1,3}$`, "u");
/** Karar numarasının ardındaki tarih; "… tarihinde kesinleşti" olay tarihidir, alınmaz. Grup 5: tarihten sonraki söz. */
const TARIH_SONRA = new RegExp(`^${B}{0,3}(?:${SAYILI}(?!\\p{L})${B}{0,3})?[,;([|–-]{0,2}${B}{0,3}(?:ve${B}{1,3})?${TARIH_ISARETI}${TARIH}(?!${B}{0,3}(?:tarihinde|gunu))(${B}{0,3}(?:tarih(?:li)?|gun(?:lu)?)(?!\\p{L}))?`, "u");
/** Tarihin önündeki işaret ("T. 04.12.2025", "Karar tarihi: …") onu kararın tarihi yapar. */
const ISARETLI_TARIH = /(?<!\p{L})t(?:arih\p{L}{0,2})?[^\S\n]?(?:[.:]|(?<=tarihi?)[^\S\n])[^\S\n]{0,3}\d/u;
/**
 * Karar numarasının ardındaki işaretsiz tarihten sonra gelenler: cümle biter ya da kararın kendisi anılır ("tarihli kararı", "tarihli bozma ilamı", "tarihli ve 5 sayılı kararı"). Başka bir ad gelirse tarih o belgenindir
 * ("… K. ve 12.03.2025 tarihli bilirkişi raporu"): yazılmaz. Tarihsiz doğrulama eksik bilgidir, yanlış tarih yanlış hüküm.
 */
const KARARIN_TARIHI = new RegExp(
  `^(?:${B}{0,3}(?:$|\\n|[^\\p{L}\\p{N}\\s"“”'’«»/]|/(?!${B}{0,2}\\d)|["”'’»](?!\\p{L}))|${B}{1,3}(?:uyarinca|gere(?:gi|gince)|gore|dogrultusunda|(?:ve${B}{1,3})?(?:\\d{1,9}(?:/\\d{1,9})?${B}{1,3})?(?:(?:${SAYILI}|emsal|ilke|benzer|yerlesik|guncel|yeni|son|kesin|bu|ayni|anilan|bozma|onama|direnme|re[dt]|kabul|yonundeki)${B}{1,3}){0,3}(?:karar(?!name|${B}{1,3}(?:duzelt|tutana|defter|tasla))|ilam(?!siz|li)|ictiha[dt](?!\\p{L}{0,3}${B}{1,3}bulten))))`,
  "u",
);
/** "… K. ve 12.03.2025 ve 15.04.2025 tarihli bilirkişi raporları": iki tarih de sonraki adındır. */
const IKINCI_TARIH = new RegExp(`^${B}{0,3}(?:,|(?:ve|veya|ile)(?!\\p{L}))${B}{0,3}${TARIH}${B}{0,3}(?:tarih(?:li)?|gun(?:lu)?)(?!\\p{L})`, "u");
/** "… 2025/8666 K. ve 12.03.2025 tarihli ve 2025/14 sayılı kararı": tarihle "kararı" arasındaki numara. Kararın kendi numarası değilse tarih başka bir kararındır. */
const TARIHTEN_SONRAKI_NO = new RegExp(`^${B}{1,3}(?:ve${B}{1,3})?(?:(\\d{4})/)?(\\d{1,9})(?![\\p{N}/])`, "u");
/** Aynı dairenin iki kararı arasında, ardındaki numarayı niteleyen tarih: "… 2025/8666 K. ve 12.03.2025 tarihli 2023/4 E., 2025/9 K.". "… K., 12.03.2025 T., 2023/4 E." ve "… K. sayılı ve 12.03.2025 tarihli, 2023/4 E."de tarih önceki kararındır. */
const SONRAKININ_TARIHI = new RegExp(`(?<!\\p{L}|${SAYILI}${B}{1,3})(?:ve|ile|veya|ayrica)${B}{1,3}${TARIH_ISARETI}${TARIH}|${TARIH}${B}{0,3}(?:tari?h\\p{L}{0,4}|gun(?:lu)?)(?:${B}{1,3}(?:ve|ile))?(?:${B}{1,3}sayili)?${B}{1,3}$`, "u");
/** Daire adından sonraki ek ve noktalama. */
const DAIRE_EKI = `\\.?(?:${B}?${KESME}?${B}?(?:(?:si)?n[iu]n|[iu]n|(?:si)?nce|nca|ce|ca)(?!\\p{L}))?(?:${B}|[,.:(|]){0,5}`;
/** Daire adı ile işaretsiz çift arasında yalnız ek, noktalama ve tarih olabilir. */
const HEMEN_ARDI = new RegExp(`^${DAIRE_EKI}(?:${TARIH_SOZU})?(?:${B}|[,(:]){0,4}$`, "u");
/**
 * Eski yazım: yıl numarada değil tarihtedir ("9. HD. 12.3.1996, 22567/5678", "CGK'nın 06.03.2007 gün ve 31/56 sayılı kararı", "HGK'nın 23.6.2004 tarih ve 13/291-370 sayılı"). Esasın yılı
 * bilinmez: atıf üretmez, sayılır.
 */
const YILSIZ_NUMARA = new RegExp(`^${DAIRE_EKI}(?!${TARIH_ISARETI}${TARIH}${B}{0,3}(?:tarihinde|gunu))${TARIH_SOZU}(?:${B}|[,(:]){0,4}(?<no>(?!(?:19|20)\\d{2}/)\\d{1,6}/\\d{1,6})(?!\\p{N}|/)`, "u");
/** "9. HD ve 22. HD kararları: …": ardındaki numaranın hangisine ait olduğu belli değildir. */
const IKI_DAIRE = /^\.?(?:['’]?n[iu]n)?[^\S\n]{1,3}(?:ve|veya|ile)[^\S\n]{1,3}$/;
/**
 * Daireyle ilk numara arasında durabilen sözler (I-4). Üç biçim vardır: (1) yalnız künye, tarih ve nitelik sözleri ("'nin yerleşik içtihadı uyarınca", "tarafından verilen", "ilk derece mahkemesi
 * sıfatıyla verdiği"); (2) "… ilişkin", "… dair" ile kapanan niteleme ("kıdem tazminatının hesabına ilişkin"); (3) çekimli fiilden sonra açılan ayraç ("… kabul etmektedir (2019/12 E. …)").
 * Başka söz ("bozması üzerine", "onadığı", "uyularak verilen") numaranın başka bir mahkemenin olabileceğini gösterir: numara daireye yazılmaz, sayaca girer.
 */
const IZINLI_SOZ = `(?:${[
  "(?:si)?n[iu]n|[iu]n|(?:si)?nc[ae]|c[ae]|nd[ae]|t|g|c|e|k|no|nolu|esas|karar|sayili|numarali|tar(?:i?h\\p{L}{0,4})?|gun\\p{L}{0,2}",
  ...AYLAR,
  "ile|d[ae]|ise|bu|bir|ayni|nitekim|orn|ornegin|bkz|bk|gibi|baskanlig\\p{L}{0,6}|kapatilan|tarafindan",
  "(?:(?:bozma|onama|direnme)[^\\S\\n])?(?:karar|ilam|ictiha[td])\\p{L}{1,10}|bozmaya|onamaya|uygulama\\p{L}{0,8}|gorus\\p{L}{0,8}",
  "emsal|ilke|benzer|yerlesik|yerlesmis|istikrar|istikrarli|kazanmis|guncel|yeni|eski|son|en|ilgili|anilan|soz|konusu|sozu|edilen|nitelik\\p{L}{0,8}|mahiyet\\p{L}{0,8}",
  "verilen|verdigi|vermis|oldugu|olan|aldigi|cikan|yapilan|yapilarak|oy[^\\S\\n]?(?:birligi|coklugu)(?:yl[ae]|[^\\S\\n]ile)",
  "konu(?:ya|da|daki|yla|larda)|hususta\\p{L}{0,2}|hususunda\\p{L}{0,2}|yond[ae]\\p{L}{0,4}|dogrultuda\\p{L}{0,2}|yonunde\\p{L}{0,2}|gore|uyarinca|iliskin|dair|ait|uyusmazli[kg]\\p{L}{0,4}|olay\\p{L}{0,4}",
  "(?:dairemiz(?:ce|in)|kurulumuz(?:ca|un))|benimse\\p{L}{1,6}|kabul|paylas\\p{L}{1,6}|ilk[^\\S\\n]derece[^\\S\\n]mahkemesi[^\\S\\n]sifatiyla|(?:temyize|istemine)[^\\S\\n]konu|temyiz|incelemesi(?:nde)?|sonucu(?:nda)?",
].join("|")})(?!\\p{L})`;
/** "ve" bir kararı sonraki numaraya bağlamaz: "… bozma ilamı ve 2019/1 E." yeni bir dosyadır. */
const IZINLI_PARCA = `(?:${B}|[.,:()[\\]|'’‘\`´"“”/–-]|\\d{1,9}(?!\\d)|(?<!(?:karar|ilam|ictiha[td])\\p{L}{0,10}${B}{1,3})ve(?!\\p{L})|(?<!\\p{L})${IZINLI_SOZ})`;
/** Niteleme ve cümle içindeki serbest söz; kararın üst mahkemeden geçtiğini anlatan kökler dışında. */
const SERBEST_SOZ = `(?!onan|onad|onay|bozul|bozdu|bozma|bozan|kaldir|uyul|uyan|uyar|diren|itiraz|gonder|uzerine|sonra|yerel|basvur|incele|gecen|gecer|gecmis)(?:\\p{L}{1,24}(?:${KESME}\\p{L}{1,5})?|\\p{L}{1,3}\\.|\\d{1,4}(?:[/-][\\p{L}\\d]{1,3}){0,2}(?:\\.|${KESME}\\p{L}{1,4})?)["“”)]?,?${B}{1,3}["“(]?`;
const DAIRE_ARASI = new RegExp(
  `^${IZINLI_PARCA}{0,40}(?:(?:${SERBEST_SOZ}){1,10}(?:iliskin|dair|ait|hakkinda(?:ki)?|yonunde(?:ki)?|konulu|icerikli|konu(?:su)?${B}{1,3}edilen)(?!\\p{L})${IZINLI_PARCA}{0,30}|(?:${SERBEST_SOZ}){0,12}\\p{L}{1,20}(?:m[iu]st[iu]r|m[ae]kta(?:dir)?|m[ae]kte(?:dir)?|[td]edir|[td]adir|[dt][iu]r?|[iu]r|[ae]r)${B}{0,2}[(:]${IZINLI_PARCA}{0,30})?$`,
  "u",
);
/** Aynı dairenin art arda numaraları: "… 2022/10604 K., 2021/16078 E. …", "… K. sayılı kararı ile 12.03.2024 tarihli ve …". */
const ZINCIR = new RegExp(`^(?:${B}{0,3}${SAYILI}(?!\\p{L}))?(?:${B}{1,3}(?:karar|ilam)\\p{L}{0,8})?(?:${B}|[),;/–-]){0,6}(?:(?:ve|ile|veya|ayrica)${B}{1,3})?(?:${TARIH_SOZU})?(?:${B}|\\(){0,3}$`, "u");

/** Numaranın hemen ardındaki kurum numaranın sahibidir: "2019/1 E., 2020/2 K. sayılı Yargıtay 9. HD kararı", "… sayılı ve 12.03.2020 tarihli …", "… sayılı yerel mahkeme kararı". */
const GERI_SAYILI = new RegExp(`^\\)?${B}{0,3}${SAYILI}(?:,?${B}{1,3}(?:ve${B}{1,3})?${TARIH_SOZU})?${B}{0,3}(?:(?!ve(?!\\p{L})|ile(?!\\p{L})|karar|ilam|ictiha|huk[mu]|dosya|dava)\\p{L}{2,14}${B}{1,3}){0,2}(?:t\\.?${B}?c\\.?${B}{0,3})?$`, "u");
/** "2019/1 E., 2020/2 K. (Yargıtay 9. HD)", "… — Yargıtay 9. HD", "…, Yargıtay 9. HD;": daire anışı orada bitiyorsa ("DAIRE_KAPANIR", isteğe bağlı tarihiyle) numara onundur. */
const GERI_AYRAC = new RegExp(`^(?:${B}{0,3}${SAYILI})?${B}{0,3}([,:–-]|\\()${B}{0,3}(?:t\\.?${B}?c\\.?${B}{0,3})?$`, "u");
const DAIRE_KAPANIR = new RegExp(`^\\.?(?:${KESME}?n[iu]n(?!\\p{L}))?(?:${B}{1,3}(?:karar|ilam|ictihad)i)?(?:[,;]?${B}{0,3}${TARIH}(?:${B}{0,3}(?:t|tarih(?:li)?|gun(?:lu)?)(?!\\p{L}))?(?:${B}{1,3}(?:karar|ilam)i?)?)?\\.?${B}{0,3}(?:[)\\];\\n]|$)`, "u");
/** Aynı dairenin numaraları daireden önce sıralanmış: "2019/1 E., 2020/2 K. ve 2018/3 E., 2019/4 K. sayılı Yargıtay 9. HD kararları". */
const GERI_ZINCIR = new RegExp(`^(?:${B}|[,;]){0,3}(?:(?:ve|ile|veya)${B}{1,3})?(?:${TARIH_SOZU})?$`, "u");

/** Noktası cümleyi bitirmeyen kısaltmalar (tek harfliler — E., K., T., S. — ayrıca sayılır). */
const NOKTALI = "bam|bim|hd|cd|hgk|cgk|yhgk|ycgk|iddk|vddk|yarg|orn|ornegin|bkz|vd|vb|vs|tar|say|sy|no|nolu|md|mad|es|esas|kar|karar|dr|av";
/** Aynı cümle: noktalı virgül, ünlem, soru, satır sonu ya da harften sonraki (kısaltma olmayan) nokta+boşluk içermez. */
const CUMLE_SONU = new RegExp(`[;!?\\n]|(?<=[\\p{L})"”'’\\]])(?<!(?<!\\p{L})(?:\\p{L}|${NOKTALI}))\\.(?=\\s|$)`, "u");
const CUMLE_SONLARI = new RegExp(CUMLE_SONU.source, "gu");

/** Daire ile esas (en çok), esas ile karar (en çok) ve zincirde önceki kararla sonraki esas arasındaki karakter sayısı. */
const DAIRE_ESAS_ARALIGI = 80;
const ESAS_KARAR_ARALIGI = 40;
const TARIH_PENCERESI = 48;
/** Tarihin ardındaki "T." ve bağlaç. */
const T_ISARETI = /^[^\S\n]{0,3}t(?:\.|(?!\p{L}))/u;
const VE_ILE = /^(?:[^\S\n]{0,3}t(?:\.|(?!\p{L})))?[^\S\n]{1,3}(?:ve|veya|ile)(?!\p{L})/u;

function tarihCevir(x: RegExpExecArray | null): string | null {
  if (x === null) return null;
  const [g, a, y] = [Number(x[1]), x[3] === undefined ? Number(x[2]) : AYLAR.indexOf(x[3]) + 1, Number(x[4])];
  if (y < 1900) return null;
  const t = new Date(Date.UTC(y, a - 1, g));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== a - 1 || t.getUTCDate() !== g) return null;
  return `${String(y).padStart(4, "0")}-${String(a).padStart(2, "0")}-${String(g).padStart(2, "0")}`;
}

/** `bas`: esas işaretinin ("E.") ya da numarasının başı; `son`: karar işaretinin sonu. */
type NumaraCifti = { bas: number; son: number };

/**
 * `e` ve `k` bir kararın esas ve karar numarası mı? İşaretler ya ikisinde de önde ("E. 2021/1, K. 2022/2") ya da ikisinde de arkadadır ("2021/1 E., 2022/2 K."); karışmaz. İşaretsiz
 * ya da yarım işaretli çift ("2025/1-2026/2 sayılı", "2019/545, K:2019/423") yalnız daire adının (ve tarihin) hemen ardında kabul edilir.
 */
function ciftOku(t: string, once: string, e: No, k: No, zincir: boolean): NumaraCifti | null {
  const ara = t.slice(e.son, k.bas);
  if (CUMLE_SONU.test(ara.replace(";", ","))) return null; // "E:2009/3059; K:2012/6952"
  const sonra = t.slice(k.son, k.son + 40);
  const isaret = ESAS_ONCE.exec(once);
  const bas = e.bas - (isaret?.[0].length ?? 0);
  if (isaret !== null && KARAR_ONCE.test(ara)) return { bas, son: k.son };
  const kararIsareti = KARAR_SONRA.exec(sonra);
  if (ESAS_SONRA.test(ara)) {
    if (kararIsareti !== null) return { bas, son: k.son + kararIsareti[0].length };
    return SAYILI_KARAR.test(sonra) ? { bas, son: k.son } : null;
  }
  if (isaret !== null) return null;
  const ortak = YALNIZ_AYIRAC.test(ara) ? ORTAK_ISARET.exec(sonra) : null;
  if (ortak !== null) return { bas: e.bas, son: k.son + ortak[0].length };
  if (zincir || k.yil < e.yil || !HEMEN_ARDI.test(once)) return null;
  const onIsaret = KARAR_ONCE.exec(ara);
  if (onIsaret !== null) return YALNIZ_AYIRAC.test(ara.slice(0, onIsaret.index)) ? { bas: e.bas, son: k.son } : null;
  if (!YALNIZ_AYIRAC.test(ara) || CIFT_DEGIL.test(sonra) || (/[,|]/.test(ara) && LISTE_DEVAMI.test(sonra))) return null;
  return { bas: e.bas, son: k.son + (kararIsareti?.[0].length ?? 0) };
}

type KararAdayi = Aday & { atif: KararAtfi };

/** Numaradan SONRA yazılan tarih ancak yılı karar yılını tutuyorsa atfındır; tutmuyorsa başka bir belgenindir ("… 2020/567 K. ve 12.03.2021 tarihli bilirkişi raporu"). */
const yiliTutan = (tarih: string | null, karar: No): string | null => (tarih !== null && tarih.startsWith(`${karar.yil}-`) ? tarih : null);

/**
 * Karar atıfları. Atfa dönüşen (tüketilen) numaraların yazımları `kullanilan`a eklenir. Numara kural olarak kendinden önceki dairenindir; hemen ardında "sayılı <kurum>" yazıyorsa o kurumun,
 * sahibi yokken ardında ayraçla ya da çizgiyle kapanan bir daire yazıyorsa o dairenindir (I-5).
 */
function kararAdaylari({ t }: Metin, kurumlar: readonly Kurum[], nolar: readonly No[], kullanilan: Set<string>): Aday[] {
  const adaylar: KararAdayi[] = [];
  if (nolar.length < 2) return adaylar;
  /** Bundan önceki numaralar tüketildi. */
  let bosta = 0;
  const ekle = (daire: NonNullable<Kurum["daire"]>, yer: Yer, bas: number, j: number, tarih: string | null): KararAdayi => {
    const [e, k] = [nolar[j]!, nolar[j + 1]!];
    const aday: KararAdayi = { bas, yer, atif: { tur: "karar", mahkeme: daire.mahkeme, daire: daire.ad, esas_no: `${e.yil}/${e.sira}`, karar_no: `${k.yil}/${k.sira}`, ...(tarih === null ? {} : { tarih }) } };
    adaylar.push(aday);
    for (const n of [e, k]) kullanilan.add(n.yazim).add(`${n.yil}/${n.sira}`);
    bosta = Math.max(bosta, j + 2);
    return aday;
  };
  /** İşaretli ("E.", "K.") çift; dairenin önünde yazılan numara işaretsiz olamaz. */
  const isaretliCift = (j: number): NumaraCifti | null =>
    j < 0 || nolar[j + 1]!.bas - nolar[j]!.son > ESAS_KARAR_ARALIGI ? null : ciftOku(t, t.slice(Math.max(0, nolar[j]!.bas - 24), nolar[j]!.bas), nolar[j]!, nolar[j + 1]!, true);
  /** `kurumlar[i]`nin hemen önündeki çift. `tur`: "sayili" kesin; "ayrac" yalnız sahipsiz numarada; "belirsiz": çiftin mi, sonraki numaranın mı dairesi olduğu anlaşılmıyor. */
  const oncekiCift = (i: number): { j: number; cift: NumaraCifti; tur: "sayili" | "ayrac" | "belirsiz"; tarih: string | null } | null => {
    const kurum = kurumlar[i];
    const j = kurum === undefined ? -1 : ilkIndeks(nolar, kurum.bas) - 2;
    const cift = isaretliCift(j);
    if (cift === null) return null;
    const ara = t.slice(cift.son, kurum!.bas);
    const sayili = GERI_SAYILI.exec(ara);
    if (sayili !== null) return { j, cift, tur: "sayili", tarih: yiliTutan(tarihCevir(sayili), nolar[j + 1]!) };
    const ayrac = GERI_AYRAC.exec(ara);
    const kapanis = ayrac === null ? null : DAIRE_KAPANIR.exec(t.slice(kurum!.son, kurum!.son + 48));
    if (kapanis !== null) return { j, cift, tur: "ayrac", tarih: yiliTutan(tarihCevir(kapanis), nolar[j + 1]!) };
    return ayrac === null || ayrac[1] === "(" || !/^\.?[^\S\n]{0,2},/.test(t.slice(kurum!.son, kurum!.son + 5)) ? null : { j, cift, tur: "belirsiz", tarih: null };
  };
  for (let i = 0; i < kurumlar.length; i++) {
    const { bas, son, daire } = kurumlar[i]!;
    if (daire === null) continue;
    const geri = oncekiCift(i);
    if (geri !== null && geri.j >= bosta) {
      // Önünde başka mahkeme yazan numara onundur: "Ankara 5. ATM 2019/1 E., 2020/2 K. (Yargıtay 11. HD)"
      const engel = kurumlar[i - 1];
      const sahipli = (cift: NumaraCifti): boolean => engel !== undefined && engel.daire === null && cift.bas - engel.son <= DAIRE_ESAS_ARALIGI && !CUMLE_SONU.test(t.slice(engel.son, cift.bas));
      if (geri.tur === "sayili" || !sahipli(geri.cift)) {
        if (geri.tur === "belirsiz") continue;
        const uygun = (j: number): boolean => genelKurulMu(daire.ad) || !(nolar[j]!.orta || nolar[j + 1]!.orta);
        if (uygun(geri.j)) {
          const alt = bosta;
          const onceTarih = (cift: NumaraCifti): string | null => tarihCevir(TARIH_ONCE.exec(t.slice(Math.max(0, cift.bas - TARIH_PENCERESI), cift.bas)));
          ekle(daire, { bas: geri.cift.bas, sahip: { bas, son }, numara: geri.cift }, geri.cift.bas, geri.j, geri.tarih ?? onceTarih(geri.cift));
          let ilk = geri.cift;
          for (let j = geri.j - 2; j >= alt && uygun(j); j -= 2) {
            const cift = isaretliCift(j);
            if (cift === null || !GERI_ZINCIR.test(t.slice(cift.son, ilk.bas)) || sahipli(cift)) break;
            ekle(daire, { bas: cift.bas, sahip: { bas, son }, numara: cift }, cift.bas, j, onceTarih(cift));
            ilk = cift;
          }
        }
        continue;
      }
    }
    const yandaki = kurumlar[i - 1];
    if (yandaki !== undefined && yandaki.daire !== null && IKI_DAIRE.test(t.slice(yandaki.son, bas))) continue;
    const sonraki = oncekiCift(i + 1);
    const sinir = kurumlar[i + 1]?.bas ?? Number.POSITIVE_INFINITY;
    let konum = son;
    let onceki: KararAdayi | null = null;
    /** `onceki`nin karar numarası. */
    let sonNo = -1;
    /** Hangi kararın olduğu kendi sözünden anlaşılmayan aradaki tarihler: "… 2025/8666 K., 12.03.2025 tarihli ve 2023/4 E., 2025/9 K.". Sonrakine yazılır; onun kendi tarihi ardında çıkarsa hepsi öncekinindir. */
    let aradakiler: { once: KararAdayi; sonra: KararAdayi; tarih: string }[] = [];
    const geciciTarihli = (k: KararAdayi): boolean => aradakiler[aradakiler.length - 1]?.sonra === k;
    const oncekilereYaz = (): void => {
      for (const { sonra } of aradakiler) delete sonra.atif.tarih;
      for (const { once, tarih } of aradakiler) once.atif.tarih = tarih;
      aradakiler = [];
    };
    for (let j = ilkIndeks(nolar, son); j + 1 < nolar.length; j += 2) {
      const e = nolar[j]!;
      const k = nolar[j + 1]!;
      if (k.bas >= sinir || e.bas - konum > DAIRE_ESAS_ARALIGI || k.bas - e.son > ESAS_KARAR_ARALIGI || ((e.orta || k.orta) && !genelKurulMu(daire.ad))) break;
      const once = t.slice(konum, e.bas);
      const cift = ciftOku(t, once, e, k, onceki !== null);
      if (cift === null) break;
      const bosluk = t.slice(konum, cift.bas);
      // Kararın başlığı: "9. HUKUK DAİRESİ⏎⏎ESAS NO: …"
      const baslik = onceki === null && cift.bas < e.bas && bosluk.trim() === "";
      if (!baslik && (onceki === null ? CUMLE_SONU.test(bosluk) || !DAIRE_ARASI.test(bosluk) : !ZINCIR.test(bosluk))) break;
      // Sonraki dairenin: "… kararı ile 2018/1 E., 2019/2 K. sayılı Yargıtay 22. HD kararı", "…; 2018/1 E., 2019/2 K. (Yargıtay 22. HD)"
      if (sonraki !== null && sonraki.tur !== "belirsiz" && sonraki.j === j && (onceki !== null || !HEMEN_ARDI.test(bosluk))) break;

      let tarih = tarihCevir(TARIH_ONCE.exec(bosluk));
      if (onceki === null) tarih ??= tarihCevir(TARIH_DAIREDEN_ONCE.exec(t.slice(Math.max(0, bas - TARIH_PENCERESI), bas)));
      let aradaki: { once: KararAdayi; tarih: string } | null = null;
      if (onceki !== null && tarih !== null && (onceki.atif.tarih === undefined || geciciTarihli(onceki)) && yiliTutan(tarih, nolar[j - 1]!) !== null) {
        if (SONRAKININ_TARIHI.test(bosluk) && yiliTutan(tarih, k) !== null) aradaki = { once: onceki, tarih };
        else {
          oncekilereYaz();
          onceki.atif.tarih = tarih; // "… 2010/2 K., 12.03.2010 T., 2011/3 E. …": aradaki tarih önceki kararındır
          tarih = null;
        }
      }
      if (aradaki === null) aradakiler = [];
      const simdiki: KararAdayi = ekle(daire, { bas, sahip: { bas, son }, numara: cift }, onceki === null ? bas : cift.bas, j, tarih);
      if (aradaki !== null) aradakiler.push({ ...aradaki, sonra: simdiki });
      onceki = simdiki;
      sonNo = j + 1;
      konum = cift.son;
    }
    if (onceki !== null && (onceki.atif.tarih === undefined || geciciTarihli(onceki))) {
      const x = TARIH_SONRA.exec(t.slice(konum, konum + TARIH_PENCERESI));
      // "…; 14.05.2012 tarihli Yargıtay 22. HD …": tarih sonraki atfındır
      const sonrakinin = x !== null && x[5] !== undefined && sinir - (konum + x[0].length) <= 3 && t[konum + x[0].length] !== ",";
      const ardi = x === null ? "" : t.slice(konum + x[0].length, konum + x[0].length + 80);
      // "12.03.2025 T. ve Yargıtay 9. HD …": işaret tarihi kapatır; "12.03.2025 tarihli ve …"da ad henüz gelmemiştir
      const isaretsiz = ardi.replace(T_ISARETI, "");
      const no = TARIHTEN_SONRAKI_NO.exec(isaretsiz);
      const baskaKarar = no !== null && ![nolar[sonNo - 1]!, nolar[sonNo]!].some((n) => n.sira === Number(no[2]) && (no[1] === undefined || n.yil === Number(no[1])));
      const kararin = x !== null && (ISARETLI_TARIH.test(x[0]) || (!IKINCI_TARIH.test(ardi) && !baskaKarar && (KARARIN_TARIHI.test(isaretsiz) || (x[5] === undefined && VE_ILE.test(ardi)))));
      const tarih = sonrakinin || !kararin ? null : yiliTutan(tarihCevir(x), nolar[sonNo]!);
      if (tarih !== null) {
        oncekilereYaz();
        onceki.atif.tarih = tarih;
      }
    }
  }
  return adaylar;
}

// --- kanun atfı: kanun çapaları --------------------------------------------------------------------------------------------------

const COK_HARFLI_EK = "nun|nin|un|in|ndaki|ndeki|ndan|nden|nda|nde|nca|nce|daki|deki|dan|den|yla|yle|da|de|la|le|ya|ye|na|ne|yi|yu|ni|nu|ca|ce";
/** "Kanun", "Kanunu", "Kanununun", "Yasası", "Yasanın" … Ardından harf gelemez: "kanuni", "Kanunlarda", "yasal" değildir. */
const KANUN_SOZCUGU =
  "(?:kanun(?:u(?:n(?:un?|a|da(?:ki)?|dan|ca)?|yla|muz(?:un|a|da|dan)?)?|nun|a|da(?:ki)?|dan|la|ca)?|yasa(?:si(?:n(?:in|i|a|da(?:ki)?|dan|ca)|yla)?|miz(?:in|a|da|dan)?|nin|y[ai]|yla|da(?:ki)?|dan|ca)?)";
const ANAYASA = `(?:turkiye${B}{1,3}cumhuriyeti${B}{1,3}|t\\.?${B}?c\\.?${B}{1,3})?ana(?:yasa(?:si(?:n(?:in|i|a|da(?:ki)?|dan))?|miz(?:in|a|da|dan)?|nin|y[ai]|da(?:ki)?|dan)?)`;
const TAMLAYAN_EKI = /^(?:nun|nin|un|in)$/;
const TAMLAYAN_SOZCUK = /^(?:kanun(?:un|nun|unun|umuzun)|(?:ana)?yasa(?:nin|sinin|mizin))$/;
/** Açık adın eki: "Kanunu'nun"; bütünüyle büyük harfli metinde ayrı yazılmış "KANUNU NUN". */
const AD_EKI = new RegExp(`(?:${B}?${KESME}${B}?(${COK_HARFLI_EK}|[aeiu])|${B}(nun|nin))?(?![\\p{L}\\p{N}])`, "uy");
/** Kısaltmanın eki: "TBK'nın", "TBK.nun", "HUMK nun", "HMK'da", "T.C.K." */
const KISALTMA_EKI = new RegExp(`(?:\\.?${B}?${KESME}${B}?(${COK_HARFLI_EK}|[aeiu])|\\.?${B}?(${COK_HARFLI_EK})|\\.)?(?![\\p{L}\\p{N}])`, "uy");

/**
 * Metinde bir kanunu anan yer. `no: null`: kanun olduğu belli ama numarası bilinmiyor ("aynı Kanun'un", tanımsız "BK"): atıf üretmez, ardından gelen maddenin daha öndeki
 * bir kanuna bağlanmasını engeller; maddesi `cozulemeyenKanunMaddesi`ne sayılır.
 */
type KanunCapasi = {
  bas: number;
  son: number;
  no: string | null;
  /** Çözülemeyen anışları ayırt eden ad ("bk", "ayni kanun"). */
  anahtar: string;
  /** Ad tamlayan ekiyle bitiyor ("Kanun'un", "TBK'nın"): ardından gelen ad öbeği bu kanunundur. */
  tamlayan: boolean;
  /** Tablodaki kısaltma, eksiz ("CMK"): ardından çıplak madde numarası gelebilir ("CMK 231"). Tamlayan ekliyse yalnız madde gibi duran sayı kabul edilir. */
  ciplak: boolean;
  /** Numara adın yanında yazmıyor, başka bir cümledeki ya da sonradan yapılan tanımdan geldi ve tablo bu ada başka bir kanun veriyor: o kanun. */
  tablodaki?: TablodakiKanun;
  /** «aynı Kanun»un numarasını aldığı çapa (`ayniKanunuBagla`). */
  ayni?: KanunCapasi;
};

const katliHarfler = (s: string): string => katla(s).replace(/[^a-z]/g, "");
/** Katlanmış ad kökü ("turk borclar") ve kısaltma ("tbk") → tablo satırı. Anayasa ve "AY" kendi kalıplarıyla, "İş K." ("Tebligat K.", …) ad köküyle aranır. */
const AD_KOKLERI = new Map<string, KanunAdi>();
const KISALTMALAR = new Map<string, KanunAdi>();
const ANAYASA_SATIRI = KANUN_ADLARI.find((k) => k.kisaltmalar.includes("AY"))!;
for (const satir of KANUN_ADLARI) {
  if (satir === ANAYASA_SATIRI) continue;
  for (const ad of [satir.ad, ...(satir.digerAdlar ?? [])]) AD_KOKLERI.set(katla(ad).replace(/ kanunu?$/, ""), satir);
  for (const k of satir.kisaltmalar) if (!k.endsWith("K.")) KISALTMALAR.set(katliHarfler(k), satir);
}
const secenekler = (liste: Iterable<string>): string => [...liste].sort((a, b) => b.length - a.length).join("|");
const AD_KOKU = secenekler([...AD_KOKLERI.keys()].map((k) => k.replace(/ /g, `${B}{1,3}`)));
const DUZ_KISALTMA = secenekler(KISALTMALAR.keys());
const NOKTALI_KISALTMA = secenekler([...KISALTMALAR.keys()].map((k) => [...k].join(`\\.${B}?`)));

/** Katlanmış metinde bir kanun anılıyor mu: "kvkk", "6098 sayili", "kanun". */
const KANUN_ANISI = new RegExp(`(?<!\\p{L})(?:(?:${DUZ_KISALTMA})(?!\\p{L})|(?:ana)?(?:kanun|yasa(?![gkl])))|\\d{3,4}${B}{0,3}sayili`, "u");
const KANUN_ANILARI = new RegExp(KANUN_ANISI.source, "gu");
/** "kanun" sözcüğünden önce, tablodaki adın kökü: "m. 5 [turk borclar ]kanunu". */
const ADIN_BASI = new RegExp(`(?<!\\p{L})(?:${AD_KOKU}|turkiye${B}{1,3}cumhuriyeti|t\\.?${B}?c\\.?)${B}{1,3}$`, "u");
/** Gruplar: 1 ad kökü, 2 kanun sözcüğü, 3 "K" ("İş K.", "Tebligat K."), 4 bitişik ön ek ("eTTK"), 5 kısaltma, 6 noktalı kısaltma, 7 Anayasa, 8 "AY". */
const TABLO_CAPASI = new RegExp(
  `${SINIR_ONCE}(?:(${AD_KOKU})(?:${B}{1,3}(${KANUN_SOZCUGU})(?!\\p{L})|(?:${B}{1,3}|\\.${B}?)(k)(?![\\p{L}\\p{N}]))|([emy])?(${DUZ_KISALTMA})|(?<!(?<!\\p{L})\\p{L}\\.${B}?)(${NOKTALI_KISALTMA})|(${ANAYASA})(?!\\p{L})|(ay)(?!\\p{L}))`,
  "gu",
);
/** Anayasa: "AY"; "Ay" ancak madde işareti izliyorsa ("(Ay. m.141)"). */
const AY_KISALTMASI = /^(?:AY|Ay(?=\.?[^\S\n]{0,2}(?:m|md|madde)(?:\.|[^\S\n])[^\S\n]{0,2}\d))/;
const KISALTMA_BURADA = new RegExp(`(?:${DUZ_KISALTMA}|${NOKTALI_KISALTMA})`, "uy");
/**
 * "NNNN sayılı|s.|no'lu" ve "NNNN S.K.", "NNNN sayılı K.nun" (grup 2: kanun sözcüğü kısaltmanın içindedir). Numara `/` ya da `-`den sonra başlamaz ("2024/512 sayılı" karardır); boşluklu `/` de
 * dışlanır, boşluklu `-` dışlanmaz ("12.12.2012 - 6098 sayılı" gerçek atıftır). Tarihin yılı kanun numarası değildir ("28.2.2009 sayılı"); sıra numarasına bitişik yazılmış
 * numara kanundur ("1.2577 sayılı Kanun'un"). Grup 3: numara tablodaki ada "sayılı"sız bitişiktir ("5237 TCK'nın"); madde ya da sayfa işaretinden sonraki sayı aday değildir.
 */
const NUMARALI_CAPA = new RegExp(
  `(?<![\\p{N}/\\-]|\\p{N}[./]\\p{N}{1,2}\\.)(?<!\\p{N}\\s{0,3}/\\s{0,3})(\\d{3,4})(?:${B}{0,3}(s\\.?${B}?k|s\\.${B}?y|sy(?=${B}?${KESME}?n[iu]n(?!\\p{L}))|(?:sayili|sy\\.)${B}{1,3}k(?=\\.(?!(?!md?\\.${B}?\\d)\\p{L}\\.)|${KESME}))(?![\\p{L}\\p{N}])|${B}{0,5}(?:sayili|numarali|no${KESME}?\\.?${B}?lu)${B}{1,5}|${B}{0,3}sy?\\.${B}{0,3}` +
    `|(?<!(?<!\\p{L})(?:madde|md|m|no|sh?)\\.?${B}?\\d{3,4})(${B}{1,3})(?=(?:${AD_KOKU}|${DUZ_KISALTMA}|${NOKTALI_KISALTMA})(?!\\p{L})))`,
  "gu",
);
/** Sayının ardında: sayı fıkranındır ("2. fıkra", "2 nci fıkra"). "9 fıkra 1"deki 9 ise maddedir. */
const FIKRA_SIRASI = `\\.?${B}{0,3}(?:(?:i?nci|u?ncu)${B}{1,3})?fikra(?!${B}{0,3}\\d)`;
/**
 * "sayılı"sız kanun numarası ve hemen ardında madde işareti: "6563 m.9/1", "5651 md. 2" (uyum kataloğunun yazımı). Yalnız dört haneli numara: üç hanelisi çoğu kez maddenin
 * kendisidir ("İİK 307 md."). İşaretten sonraki sayının ardından ölçü birimi geliyorsa uzunluk ya da alandır ("2400 m. 16 dm2"); "fıkra" geliyorsa dört haneli sayı maddedir
 * ("TTK 1530 madde 2. fıkra"; "m. 9 fıkra 1" ise maddedir).
 */
const SAYILISIZ_NUMARA =
  `(?<![\\p{N}/.,\\-]|\\p{N}${B})(\\d{4})(?:${KESME}\\p{L}{1,4})?${B}{1,3}(?=(?:${ONEK})?(?:madde|md|m)(?:\\.${B}?|${B}{1,3})\\d{1,4}` +
  `(?!\\p{N}|${B}?(?:cm|dm|mm|m2|metre)|${FIKRA_SIRASI})|${ONEK}\\d{1,4}(?:\\.|${KESME}?${B}?(?:i?nci|u?ncu))?${B}{0,3}madde)`;
const SAYILISIZ_CAPA = new RegExp(SAYILISIZ_NUMARA, "gu");
const SAYILISIZ_BURADA = new RegExp(SAYILISIZ_NUMARA, "uy");
/** Tablodaki bütün numaralar, eski kanunlarla birlikte. */
const TABLO_NUMARALARI: ReadonlySet<string> = new Set(KANUN_ADLARI.flatMap((k) => [...(k.no === null ? [] : [k.no]), ...(k.digerNolar ?? [])]));
/** "5.237 sayılı", "6 102 sayılı": üç haneli numaranın önündeki rakam ve binlik ayracı. */
const BINLIK_ONCESI = /(?<![\p{N}.,/-])(\d)([., ])$/u;
/** Yıl da olabilen kanun numarası; tabloda yalnız 2004 (İcra ve İflas Kanunu). */
const yilaBenzer = (no: string): boolean => Number(no) >= 1900 && Number(no) <= 2100;
/** Yıla benzeyen numaradan önceki tarih ya da yayın sözü: "Mart 2004 m. 5", "yılı 2004", "Tarih: 2004", "2003 ve 2004", "İstanbul 2004", "3. Baskı, 2004". */
const YIL_ONCESI = new RegExp(
  `(?:(?<!\\p{L})(?:${AYLAR.join("|")}|tarih\\p{L}{0,6}|yil\\p{L}{0,6}|sene\\p{L}{0,4}|ankara|istanbul|izmir|bask?i|basim|degisikli\\p{L}{0,6})|(?<!\\p{N})(?:19|20)\\d{2}(?:${B}{0,2}[,–-]|${B}{1,3}(?:ve|veya|ile|ila)))[\\s.,:(]{0,4}$`,
  "u",
);
/** Yıla benzeyen numaranın hemen önündeki kanunun kendi adı ("İİK 2004 m. 68") ya da yalın "Kanun (No)": sayı yine numaradır. */
const KENDI_ADI_ONCESI = new RegExp(
  `(?:(?<!\\p{L})(?:${secenekler(
    KANUN_ADLARI.filter((k) => k.no !== null && yilaBenzer(k.no)).flatMap((k) => [
      ...[k.ad, ...(k.digerAdlar ?? [])].map((ad) => katla(ad).replace(/ /g, `${B}{1,3}`)),
      ...k.kisaltmalar.map((ad) => [...katla(ad)].join(`\\.?${B}?`)),
    ]),
  )})\\.?(?:${KESME}\\p{L}{1,4})?|(?:^|[^\\p{L}\\p{N}\\s]|\\n)${B}{0,3}(?:kanun|yasa)(?:${B}{1,3}(?:no|numarasi))?)${B}{1,3}$`,
  "u",
);
/** Büyük harfli söz ya da noktalı kısaltma, özgün yazımda: "Adana 2004", "Seçkin 2004", "T.B.K. 2004", "K.T. 2004". "Bkz. 2004" ve işaretten sonra gelen sayı değildir. */
const OZEL_AD_ONCESI = /(?<![\p{L}\p{N}])(?:\p{Lu}[\p{L}'’‘`´]*|(?:\p{Lu}\.?[^\S\n]?){2,})[^\S\n]{1,3}$/u;
const KISALTMA_ONCESI = new RegExp(`(?<!\\p{L})(?:${DUZ_KISALTMA}|${NOKTALI_KISALTMA})\\.?(?:${KESME}\\p{L}{1,4})?${B}{1,3}$`, "u");
/** `konum`daki yıla benzeyen sayı başka bir adın yılı mı: "TBK 2004 m. 5", "Yönetmelik 2004 m. 5", "Adana 2004 m. 5"? Kendi satırının başındaki sayı üstteki satırın adına bağlanmaz. */
function adinYili(m: Metin, konum: number): boolean {
  if (m.satirlar[ilkIndeks(m.satirlar, konum)]?.bas === konum) return false;
  const bas = Math.max(0, konum - 40);
  const once = m.t.slice(bas, konum);
  return !KENDI_ADI_ONCESI.test(once) && (OZEL_AD_ONCESI.test(m.oz.slice(bas, konum)) || BASKA_METIN_ONCESI.test(once) || KISALTMA_ONCESI.test(once));
}
/**
 * "Sayılı"sız numaranın madde sözü burada bitiyor: metnin ya da cümle parçasının sonu, bir işaret ya da başka bir kanunun atfı geliyor ("2004 m. 68", "(2004 m. 68/1-a)", "2004 m. 68 ve 69;", "2004 m. 68 ve 6100 m. 317").
 * Cümle sürüyorsa ("2004 m. 62 uyarınca") yıla benzeyen numara atıf sayılmaz, okunamayan madde diye sayılır. Ayrığı `surenCumle`dir: atfı kanuna bağlayan söz de bitişten sayılır.
 */
const MADDE_KALEMI = `\\d{1,4}(?!\\p{N})(?:${B}?[/.–-]${B}?(?:\\d{1,2}|\\p{L}{1,2})(?![\\p{L}\\p{N}])|\\((?:\\d{1,2}|\\p{L})\\)){0,5}`;
const [TEK_BASINA_MADDE, SUREN_MADDE] = ["", `|${B}{1,3}(?:uyarinca|geregi|huku?m|mucib|kapsam|cercev|gore)`].map((ardi) => new RegExp(
  `(?:madde|md|m)(?:\\.${B}?|${B}{1,3})${MADDE_KALEMI}(?:(?:${B}{0,2}[,–-]${B}{0,2}|${B}{1,3}(?:ve|veya|ile|ila)${B}{1,3})${MADDE_KALEMI}){0,10}(?:${B}{1,3}(?:f|fikra|bent|c|cumle)\\.?${B}{0,2}(?:\\d{1,2}|\\p{L})(?![\\p{L}\\p{N}])){0,2}` +
    `(?=${B}{0,3}(?:$|[^\\p{L}\\p{N}\\s]|\\n)|${B}{1,3}(?:ve|veya|ile)${B}{1,3}(?:\\d{3,4}${B}{1,3}(?:sayili|madde|md?(?![\\p{L}\\p{N}]))|(?:${DUZ_KISALTMA}|${AD_KOKU})(?!\\p{L}))${ardi})`,
  "uy",
)) as [RegExp, RegExp];
/** "NNNN sayılı"dan sonra kanun sözcüğüne kadarki ad: rakamsız, aynı cümlede. Gruplar: 1 ad, 2 kanun sözcüğü. */
const KANUN_ADI = new RegExp(`(?:t\\.?${B}?c\\.?${B}{1,3})?([^.;:!?\\n\\d()]{0,170}?)(?<!\\p{L})((?:ana)?${KANUN_SOZCUGU})(?!\\p{L}|${B}{1,3}mahkeme)`, "uy");
/** "743 sayılı Türk Kanunu Medenisi": eski yazımda "Medeni" sözü kanundan sonra gelir. */
const KANUNU_MEDENI = new RegExp(`(?:turk${B}{1,3})?kanun[ui]${B}{1,3}medeni(?:si)?(nin|n?[ae]|n?d[ae](?:n|ki)?)?(?!\\p{L})`, "uy");
/** "KVK Kanunu'nun", "HMK Kanunu": kısaltmadan sonra yinelenen kanun sözü. */
const YINELENEN_SOZ = new RegExp(`${B}{1,3}(kanunu(?:n(?:un?|a|da(?:ki)?|dan|ca)?)?|yasasi(?:n(?:in|a|da(?:ki)?|dan))?)(?!\\p{L})`, "uy");
/**
 * "6749 sayılı … Kanun Hükmünde Kararnamenin (Değiştirilerek) Kabul Edilmesine Dair Kanun", "6428 sayılı … ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılması Hakkında Kanun": numara
 * kararnamenin değil, bütün addaki kanunundur. "375 sayılı Kanun Hükmünde Kararnamede Değişiklik …"te ise kararnamenindir.
 */
const KHK_KABULU = new RegExp(`(?:${B}{1,3}ve${B}{1,3}kanun)?${B}{1,3}hukmunde${B}{1,3}kararname(?:nin(?=[^.;:!?\\n\\d()]{0,40}(?<!\\p{L})kabul)|lerde)[^.;:!?\\n\\d()]{0,90}?(?:dair|hakkinda|iliskin)${B}{1,3}(${KANUN_SOZCUGU})(?!\\p{L})`, "uy");
/** "6100 sayılı 114/1-i": "Kanun" sözü düşmüş, numaradan hemen sonra madde geliyor. */
const ADSIZ_MADDE = new RegExp(`(?:${ONEK})?(?:(?:madde|md|m)(?:\\.|${B})${B}{0,2})?\\d{1,4}(?!\\p{N}|\\.\\p{N})`, "uy");
/** "6762 sayılı eski TTK", "818 sayılı (mülga) BK": numarayla ad arasındaki niteleme. */
const AD_NITELEMESI = new RegExp(`\\(?(?:mulga|eski|onceki|yeni|degisik)\\)?${B}{1,3}`, "uy");
/** Adın ardından bunlar geliyorsa numara kanunun değil, o metnindir: "375 sayılı Kanun Hükmünde Kararname", "385 sayılı Vergi Usul Kanunu Genel Tebliği". */
const KANUN_DEGIL_SONRASI = new RegExp(`^${B}{1,3}(?:hukmunde|(?:(?:genel|uygulama)${B}{1,3})?(?:teblig|yonetmeli|tuzu[kg]|sirkuler|genelge))`);
/** "2797 sayılı Yargıtay K.nun 14. maddesi": ad + büyük "K". */
const KANUN_ADI_K = new RegExp(`([^.;:!?\\n\\d()]{2,60}?)(?:${B}{1,3}|\\.${B}?)k(?=\\.|${KESME})`, "uy");
/** "… Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanun", "… Kanununda Değişiklik Yapılmasına Dair Kanun": numara bütünündür, içteki kanunun değil. */
const AD_UZANTISI = new RegExp(
  `${B}{1,3}(?:(?:ve|ile)${B}{1,3})?(?:yururlu|uygulama|uygulan|degisiklik|degistiril|bazi)[^.;:!?\\n\\d()]{0,170}?(?:hakkinda(?:ki)?|dair|iliskin)${B}{1,3}(${KANUN_SOZCUGU})(?!\\p{L})`,
  "uy",
);
/** Adın hemen ardındaki rakamsız ayraç: "(TBK)", "(“KTK”)", "(mülga)". Rakamlıysa ("(m. 49)") içi maddedir, atlanmaz. */
const AD_AYRACI = new RegExp(`${B}{0,2}\\(([^()\\n\\d]{1,60})\\)`, "uy");
/** Kanun adından hemen sonra ayraç içinde numarası: "TÜRK MEDENİ KANUNU (4721) Madde 124", "KVKK (6698 sayılı)". */
const AYRACTAKI_NUMARA = new RegExp(`${B}{0,2}\\(${B}?(\\d{3,4})(?:${B}{1,3}sayili)?${B}?\\)`, "uy");
/** "Kanun No: 6098", "Kanun Numarası 6098". */
const KANUN_NOSU = new RegExp(`${B}{0,2}(?:no|numarasi|sayisi)(?!\\p{L})${B}{0,2}[.:]{0,2}${B}{0,3}(\\d{3,4})(?!\\p{N}|[./-]\\p{N})`, "uy");
const BUYUK_HARFLI = "[A-ZÇĞİÖŞÜ]{2,8}|(?:[A-ZÇĞİÖŞÜ]\\.[^\\S\\n]?){1,6}[A-ZÇĞİÖŞÜ]";
const BUYUK_HARFLI_BURADA = new RegExp(`(?:${BUYUK_HARFLI})(?!\\p{L})`, "uy");
const BUYUK_HARFLI_HER_YERDE = new RegExp(`${SINIR_ONCE}(?:${BUYUK_HARFLI})(?![\\p{L}\\p{N}])`, "gu");
const AYRACTAKI_KISALTMA = new RegExp(`^[\\s"“”'’«]*(?:kısaca[\\s"“”'’«]{1,4})?(${BUYUK_HARFLI})(?!\\p{L})`, "u");
/** Ayraçtaki "eTTK", "e-TTK", "mBK": önündeki numara eski kanunundur. */
const AYRACTAKI_ON_EK = /^[\s"“”'’«]*(?:kısaca[\s"“”'’«]{1,4})?(?:[em]|[eE][.\-–])(?=[A-ZÇĞİÖŞÜ]{2})/u;
const KANUN_HER_YERDE = new RegExp(`(?<!\\p{L})(${KANUN_SOZCUGU})(?!\\p{L})`, "gu");
/** K ya da Y ile biten ama kanun olmayan büyük harfli sözler: kararname, Genel Kurul ve içtihadı birleştirme kısaltmaları, "EK-3/C", "YARGITAY". */
const KANUN_OLMAYAN = new Set(["ek", "yargitay", "danistay", "khk", "cbk", "bkk", "hgk", "cgk", "yhgk", "ycgk", "ibk", "yibk", "ibbgk", "iddk", "vddk", "diddk", "dvddk", "iddgk", "vddgk", "diddgk", "dvddgk"]);
/** Kanun adında küçük harfle geçebilen bağlaç ve nitelemeler. */
const AD_BAGLACI = /^(?:ve|ile|veya|dair|hakkinda|hakkindaki|iliskin|icin|uzere|karsi|bu|de|da|mulga|yeni|eski|onceki|torba|degisik)$/;
/** Bu sözcükler numaranın kanun numarası olmadığını gösterir: "125 sayılı kararında Türk Borçlar Kanunu'nun …". */
const AD_DISI = /^(?:karar|khk|ilam|dosya|gazete|parsel|genelge|yonetmeli|teblig(?!at)|tuzu[kg]|yayimlanan|yayinlanan|ihtarname|yazi)/;
/** Bunlar ancak küçük harfle yazılmışsa öyledir: "Ticari İşlemlerde Taşınır Rehni Kanunu", "Olağanüstü Hal Kapsamında …", "… ile İlgili Bazı Düzenlemeler Hakkında Kanun". */
const KUCUKSE_AD_DISI = /^(?:esas$|kapsam|islem|tarih|takip|uyarinca|geregince|gore$|nedeniyle|anilan|ayni$|ilgili$)/;
/** Kanunları işçilik, aile ve ticaret davalarında anılan ülkeler (katlanmış). */
const ULKE =
  "alman(?:ya)?|isvicre|fran(?:sa|siz)|italyan?|avusturya|ingil(?:tere|iz)|hollanda|belcika|ispanya|yunan(?:istan)?|bulgaristan|romanya|polonya|ukrayna|rus(?:ya)?|belarus|moldova|gurcistan|ermenistan|azerbaycan|kazakistan|" +
  "turkmenistan|ozbekistan|kirgizistan|tacikistan|mogolistan|afganistan|pakistan|iran|irak|suriye|urdun|lubnan|israil|misir|libya|cezayir|tunus|fas|sudan|arabistan|katar|kuveyt|umman|bahreyn|yemen|bae|emirlikleri|abd|" +
  "amerikan?|birlesik[^\\S\\n]devletleri|kktc|kibris(?:[^\\S\\n]turk)?|federal";
/** "Irak", "Rusya Federasyonu'nun", "Kazakistan Cumhuriyeti Devletinin". */
const YABANCI = `(?:(?:${ULKE})(?:${B}{1,3}(?:federasyonu|cumhuriyeti|kralligi|devleti)){0,2}|federasyonu|kralligi)(?:${KESME}?n?[iu]n)?`;
/** Tablodaki adın hemen önünde bunlar varsa söz konusu kanun tablodaki değildir: "Deniz İş Kanunu", "Rusya Federasyonu'nun İş Kanunu", "Irak'ın 37 sayılı İş Kanunu". */
const BASKA_KANUN_ONCESI = new RegExp(`(?<!\\p{L})(?:deniz|basin|${YABANCI}(?:${B}{1,3}\\d{1,4}${B}{0,3}(?:sayili|nolu))?)${B}{1,3}$`, "u");
/** "Rusya Federasyonu'nun 197 sayılı …" ve "197 sayılı Rusya Federasyonu İş Kanunu": numara Türk kanununun değildir. */
const YABANCI_ONCESI = new RegExp(`(?<!\\p{L})${YABANCI}${B}{1,3}$`, "u");
const YABANCI_AD = new RegExp(`^${YABANCI}(?!\\p{L})`, "u");
/**
 * Kısaltmanın "eski"/"yeni" ön eki (özgün metinde): "eTTK", "mBK", "ETTK", "e-TTK", "e.TCK", "E.BK" eski; "yTBK", "YTTK", "y-TTK" yeni. Bitişik büyük harf ancak en az üç harfli kısaltmada ön ektir.
 * "2019/1 E.TCK"deki esas işareti, "m.İİK"deki madde işareti ve "e- TCK" liste imi ön ek değildir.
 */
const BITISIK_ON_EK = /(?:[emy](?=[A-ZÇĞİÖŞÜ]{2})|[EY](?=[A-ZÇĞİÖŞÜ]{3}))/uy;
const AYRIK_ON_EK = /(?<![\p{L}\p{N}]|\p{N}[^\S\n]{0,3})([eEyY])[.\-–]$/u;
const AYRIK_ON_EK_BURADA = /[eEyY][.\-–](?=[A-ZÇĞİÖŞÜ]{2})/uy;
const ESKI_NITELEMESI = /(?<!\p{L})(?:mulga|eski|onceki|yururlukten[^\S\n]{1,3}kaldirilan)[^\S\n]{1,3}$/u;
const YENI_NITELEMESI = /(?<!\p{L})yeni[^\S\n]{1,3}$/u;

/** Yapışkan kalıbı `i`de dener. */
function burada(kalip: RegExp, s: string, i: number): RegExpExecArray | null {
  kalip.lastIndex = i;
  return kalip.exec(s);
}

type Ek = { son: number; tamlayan: boolean; ekli: boolean };
/** Kısaltmadan sonraki ek; ardından harf ya da rakam geliyorsa (kısaltma başka bir sözcüğün başıdır) `null`. */
function kisaltmaEki(m: Metin, i: number): Ek | null {
  const e = burada(KISALTMA_EKI, m.t, i);
  if (e === null) return null;
  const ek = e[1] ?? e[2];
  return { son: i + e[0].length, tamlayan: ek !== undefined && TAMLAYAN_EKI.test(ek), ekli: ek !== undefined };
}
function adEki(m: Metin, i: number, sozcuk: string): Ek {
  const e = burada(AD_EKI, m.t, i);
  const ek = e?.[1] ?? e?.[2];
  return { son: i + (e?.[0].length ?? 0), tamlayan: TAMLAYAN_SOZCUK.test(sozcuk) || (ek !== undefined && TAMLAYAN_EKI.test(ek)), ekli: true };
}

function kanunuMedeni(m: Metin, i: number): Ek | null {
  const x = burada(KANUNU_MEDENI, m.t, i);
  if (x === null) return null;
  const ek = adEki(m, i + x[0].length, "");
  return { ...ek, tamlayan: ek.tamlayan || x[1] === "nin" };
}

/** Eksiz kısaltmanın ardında yinelenen "Kanunu(nun)" varsa çapa onunla biter. */
function yinelenenSoz(m: Metin, ek: Ek): Ek {
  const x = ek.ekli ? null : burada(YINELENEN_SOZ, m.t, ek.son);
  return x === null ? ek : adEki(m, ek.son + x[0].length, x[1]!);
}

/** "NNNN sayılı <ad> Kanunu"ndaki ad gerçekten bir ad mı: büyük harfle başlayan sözcükler ve bağlaçlar; en çok üç küçük harfli sözcük ("harçlar kanunu"). */
function kanunAdiMi(ad: string): boolean {
  let kucuk = 0;
  for (const s of ad.split(/[^\p{L}]+/u)) {
    const k = katla(s);
    const buyuk = /^\p{Lu}/u.test(s);
    if (AD_DISI.test(k) || (!buyuk && KUCUKSE_AD_DISI.test(k))) return false;
    if (s.length > 3 && !buyuk && !AD_BAGLACI.test(k) && ++kucuk > 3) return false;
  }
  return true;
}

/**
 * Büyük harfli kısaltma bir kanununki olabilir mi ("BK", "KTK", "TCY")? Kanun kısaltmaları K (Kanun) ya da Y (Yasa) ile biter. Ardından büyük harfli bir sözcük geliyorsa metin
 * bütünüyle büyük harflidir ve bu bir ad parçasıdır ("5237 SAYILI TÜRK CEZA KANUNU"). "GİZLİLİK", "ORTAKLIK" gibi -lik ekli sözcük kısaltma değildir ("MADDE 8 - GİZLİLİK"). Olabilirse katlanmış harfleri döner.
 */
function kanunKisaltmasi(m: Metin, bas: number, son: number): string | null {
  const harfler = katliHarfler(m.oz.slice(bas, son));
  if (!/[ky]$/.test(harfler) || /..l[iu]k$/.test(harfler) || KANUN_OLMAYAN.has(harfler)) return null;
  return /^[^\S\n]{1,3}(?!MADDE|NUN|NİN|NIN)[A-ZÇĞİÖŞÜ]{3}/.test(m.oz.slice(son, son + 12)) ? null : harfler;
}

/** Tanımın eski kanunu ayırt etme biçimi: "ad" kendine özgü kısaltmayla ("eTTK", "… Kanunu (eTTK)"), "niteleme" yalnız sözle ("6762 sayılı mülga TTK"). */
type Eskilik = "ad" | "niteleme" | null;
/** `degistirdigi`: ad bir değişiklik kanununun; içinde adı geçen kanunun tablo satırı ("Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun"). */
type NumaraliAd = Ek & { satir: KanunAdi | null; kisaltma: string | null; eski: Eskilik; degistirdigi?: KanunAdi | null };
/** Değişiklik kanununun adında sıralanan kanunların arası: "213 sayılı Vergi Usul Kanunu [ve] 3182 sayılı Bankalar Kanununda Değişiklik Yapılması Hakkında Kanun". */
const SIRALI_KANUN = /^[^\S\n]{0,3}(?:,|(?:,[^\S\n]{0,2})?(?:ve|ile))[^\S\n]{1,3}$/;

/** "NNNN sayılı"dan sonra `bas`ta bir kanun adı ya da kısaltması var mı? Kararname, tebliğ ya da kanun olmayan numara için `null`. */
function numaraliAdOku(m: Metin, bas: number): NumaraliAd | null {
  const niteleme = burada(AD_NITELEMESI, m.t, bas)?.[0] ?? "";
  const onEk = (burada(BITISIK_ON_EK, m.oz, bas + niteleme.length) ?? burada(AYRIK_ON_EK_BURADA, m.oz, bas + niteleme.length))?.[0] ?? "";
  let i = bas + niteleme.length;
  let eski: Eskilik = /mulga|eski|onceki/.test(niteleme) ? "niteleme" : null;
  if (onEk !== "" && burada(KISALTMA_BURADA, m.t, i + onEk.length) !== null) {
    i += onEk.length;
    if (/^[em]/i.test(onEk)) eski = "ad";
  }
  let sonuc: NumaraliAd | null = null;
  const medeni = kanunuMedeni(m, i);
  if (medeni !== null) return { ...medeni, satir: null, kisaltma: null, eski };
  const tablodan = burada(KISALTMA_BURADA, m.t, i);
  // "BKKKK"nin başındaki "BK" tablodaki kısaltma değildir
  const k = tablodan !== null && kisaltmaEki(m, i + tablodan[0].length) !== null ? tablodan : burada(BUYUK_HARFLI_BURADA, m.oz, i);
  if (k !== null) {
    const son = i + k[0].length;
    const ek = kisaltmaEki(m, son);
    const harfler = k === tablodan ? katliHarfler(k[0]) : kanunKisaltmasi(m, i, son);
    if (ek !== null && harfler !== null) sonuc = { ...yinelenenSoz(m, ek), satir: KISALTMALAR.get(harfler) ?? null, kisaltma: harfler, eski };
    else if (KANUN_OLMAYAN.has(katliHarfler(k[0]))) return null;
  }
  if (sonuc === null) {
    const a = burada(KANUN_ADI, m.t, i) ?? burada(KANUN_ADI_K, m.t, i);
    if (a === null) return null;
    const son = i + a[0].length;
    const ad = a[1]!;
    const sozcuk = a[2] ?? "k";
    const adBasi = i + a[0].indexOf(ad);
    if (!kanunAdiMi(m.oz.slice(adBasi, adBasi + ad.length)) || (a[2] === undefined && m.oz[son - 1] !== "K")) return null;
    const kabul = ad.trim() === "" ? null : burada(KHK_KABULU, m.t, son);
    if (kabul !== null) return { ...adEki(m, son + kabul[0].length, kabul[1]!), satir: null, kisaltma: null, eski };
    if (KANUN_DEGIL_SONRASI.test(m.t.slice(son, son + 26))) return null;
    const ek = a[2] === undefined ? kisaltmaEki(m, son) : adEki(m, son, sozcuk);
    if (ek === null) return null;
    const kok = ad.replace(/\s+/g, " ").trim();
    sonuc = { ...ek, satir: sozcuk.startsWith("ana") ? ANAYASA_SATIRI : (AD_KOKLERI.get(kok) ?? null), kisaltma: null, eski };
  }
  const uzanti = burada(AD_UZANTISI, m.t, sonuc.son);
  // Yürürlük ya da değişiklik kanunu içteki kanunun numarasını TANIMLAMAZ ("6103 sayılı TTK'nın Yürürlüğü … Hakkında Kanun").
  if (uzanti !== null) return { ...adEki(m, sonuc.son + uzanti[0].length, uzanti[1]!), satir: null, kisaltma: null, eski, ...(/degisi|degistiril/.test(uzanti[0]) ? { degistirdigi: sonuc.satir } : {}) };
  const ayrac = burada(AD_AYRACI, m.oz, sonuc.son);
  if (ayrac === null) return sonuc;
  const ek = adEki(m, sonuc.son + ayrac[0].length, "");
  const harfler = katliHarfler(AYRACTAKI_KISALTMA.exec(ayrac[1]!)?.[1] ?? "") || null;
  if (AYRACTAKI_ON_EK.test(ayrac[1]!) || (harfler?.startsWith("e") === true && KISALTMALAR.has(harfler.slice(1)))) sonuc.eski = "ad";
  return { ...sonuc, son: ek.son, tamlayan: sonuc.tamlayan || ek.tamlayan, kisaltma: sonuc.kisaltma ?? harfler };
}

/**
 * "TÜRK MEDENİ KANUNU (4721)": addan sonra ayraçta kanun numarası. Yıl gibi duran sayı (2004 yalnız İcra ve İflas Kanunu'nun numarasıdır, TCK ile CMK'nın yılıdır) ve tablodaki kanunun
 * (`satir`) ardındaki üç haneli sayı ("HMK (353)": maddedir) ancak o kanunun kendi numarasıysa numaradır.
 */
function ayractakiNumara(m: Metin, i: number, satir: KanunAdi | null): { no: string; son: number } | null {
  const x = burada(AYRACTAKI_NUMARA, m.t, i);
  if (x === null) return null;
  const n = Number(x[1]);
  const kendi = satir !== null && (satir.no === String(n) || satir.digerNolar?.includes(String(n)) === true);
  return !kendi && ((n >= 1900 && n <= 2100) || (n < 1000 && satir !== null)) ? null : { no: String(n), son: i + x[0].length };
}

/** Metindeki tanım ("6762 sayılı TTK"): numara ve yeri. `no: null`: kısaltma numarası yazılmamış başka bir kanunundur ("Turizmi Teşvik Kanunu (TTK)"). `mulga`: "6762 sayılı mülga TTK". */
type KanunTanimi = { bas: number; no: string | null; mulga?: true };
/** Bir ad/kısaltmanın metindeki tanımları, konuma göre sıralı. `tek`: hepsi aynı numara. */
class KanunTanimlari {
  private readonly harita = new Map<string, { liste: KanunTanimi[]; tek: boolean; sirali: boolean }>();
  ekle(anahtar: string, bas: number, no: string | null, mulga = false): void {
    const tanim: KanunTanimi = { bas, no, ...(mulga ? { mulga: true as const } : {}) };
    const t = this.harita.get(anahtar);
    if (t === undefined) this.harita.set(anahtar, { liste: [tanim], tek: true, sirali: true });
    else {
      if (t.liste[0]!.no !== no) t.tek = false;
      if (t.liste[t.liste.length - 1]!.bas > bas) t.sirali = false;
      t.liste.push(tanim);
    }
  }
  var(anahtar: string): boolean {
    return this.harita.has(anahtar);
  }
  /** En yakın ÖNCEKİ tanım; öncesinde yoksa ve metindeki bütün tanımlar aynı numaraysa ilki; aksi hâlde `null`. */
  bul(anahtar: string, konum: number): KanunTanimi | null {
    const t = this.harita.get(anahtar);
    if (t === undefined) return null;
    if (!t.sirali) {
      t.liste.sort((a, b) => a.bas - b.bas);
      t.sirali = true;
    }
    const oncekiler = ilkIndeks(t.liste, konum);
    return oncekiler > 0 ? t.liste[oncekiler - 1]! : t.tek ? t.liste[0]! : null;
  }
}
/**
 * Bu eski kanunun tanımı yalnız kendi cümlesinde geçerlidir: 5237 dönemi kararları 765'i numarasıyla bir kez anar, sonra "TCK" derken 5237'yi kasteder (gerçek kararlarda metnin kalanına yayılan 99
 * atfın 92'si yanlıştı). Öbürleri yayılır: 818 ve 743'ün yayılan bütün atıfları, 6762'nin 28'inin 21'i doğruydu.
 */
const CUMLESIYLE_SINIRLI = "765";
/**
 * Tablodaki kanunla adı değil yalnız kısaltması ortak olanlar ve adları: Terörle Mücadele Kanunu (TMK), Kaçakçılıkla Mücadele Kanunu (KMK), Karayolu Taşıma Kanunu (KTK). Tanımları "Türk Medeni Kanunu"na, "Kat Mülkiyeti Kanunu"na
 * geçmez. "Terörle Mücadele Şube Müdürlüğü" kanunu anmaz.
 */
const KISALTMASI_ORTAK: ReadonlyMap<string, RegExp> = new Map([
  ["3713", new RegExp(`teror(?:le|${B}ile)${B}mucadele${B}(?:kanun|yasa|k\\.)`, "u")],
  ["5607", new RegExp(`kacakcilik(?:la|${B}ile)${B}mucadele${B}(?:kanun|yasa|k\\.)`, "u")],
  ["2634", new RegExp(`turizmi?${B}tesvik${B}(?:kanun|yasa|k\\.)`, "u")],
  ["4925", new RegExp(`karayolu${B}tasima${B}(?:kanun|yasa|k\\.)`, "u")],
]);
/** Tablodaki kanunların en büyük madde numarası (TTK m. 1535): kısaltmaya bitişik, bundan büyük ve yıl olmayan sayı ancak kanun numarasıdır ("2634 TTK"); "24/5/2013 - 6487/19 md." notundaki 6487 de öyle. */
const EN_BUYUK_MADDE = 1535;
/**
 * "Terörle Mücadele" + "Kanunu" ↔ "tmk": `once`nin son sözcüklerinin baş harfleri (bağlaçlar atlanabilir) kısaltmanınkiyle aynı mı? Tablodaki adla ortak sözcük taşıyan ad başka bir kanun değil,
 * o adın yanlış ya da kısa yazımıdır ("Hukuk Mahkemeleri Kanunu (HMK)", "Kişisel Veri Koruma Kanunu (KVKK)").
 */
function baskaKanununKisaltmasi(once: string, kisaltma: string, satir: KanunAdi): boolean {
  const tablodaki = new Set([satir.ad, ...(satir.digerAdlar ?? [])].flatMap((ad) => katla(ad).split(" ")));
  let kalan = kisaltma.slice(0, -1);
  for (const sozcuk of (once.match(/\p{L}+/gu) ?? []).reverse()) {
    if (kalan === "") break;
    if (sozcuk.startsWith(kalan.slice(-1)) && !tablodaki.has(sozcuk)) kalan = kalan.slice(0, -1);
    else if (!AD_BAGLACI.test(sozcuk)) return false;
  }
  return kalan === "";
}
/**
 * Tablo satırının tanım anahtarı: adı ve kısaltması aynı tanımı paylaşır; kısaltmanın bütün tanımları (yalnız kısaltması ortak olanlarla birlikte) ayrıca `~` ile tutulur. "Eski" nitelemesi için
 * tablodakinden farklı tanımlar `!` ile, cümlesiyle sınırlı tanım `.` ile yazılır.
 */
const satirAnahtari = (k: KanunAdi): string => k.no ?? katliHarfler(k.kisaltmalar[0]!);
/** Yürürlükteki kanun: çok anlamlı adda ("BK": 818/6098) tablonun kendi satırı olan numara. */
const guncelNo = (k: KanunAdi): string | null => k.no ?? k.digerNolar?.find((n) => KANUN_ADLARI.some((s) => s.no === n)) ?? null;

/** `konum`, sıralı ve çakışmayan `capalar`dan birinin içinde mi? */
function icinde(capalar: readonly KanunCapasi[], konum: number): boolean {
  const i = ilkIndeks(capalar, konum + 1) - 1;
  return i >= 0 && capalar[i]!.son > konum;
}
const sirala = (capalar: KanunCapasi[]): KanunCapasi[] => capalar.sort((a, b) => a.bas - b.bas);

/**
 * Metindeki bütün kanun çapaları (konuma göre sıralı, çakışmasız): numaralı ad → "sayılı"sız bilinen numara → tablodaki ad/kısaltma → metinde tanımlı kısaltma → numarası
 * bilinmeyen kanun.
 */
function kanunCapalariniBul(m: Metin): KanunCapasi[] {
  let capalar: KanunCapasi[] = [];
  const tanimlar = new KanunTanimlari();
  /**
   * Tablodaki adın tanımı. Tablonun o ad için bilmediği numara yazım hatasıdır ("5275 sayılı CMK"): atfın kendisinde kalır, metnin kalanına yayılmaz. Eskisinin kendi kısaltması varsa
   * ("6762 sayılı … Kanunu (eTTK)") yalın "TTK" yürürlüktekidir. Yalnız "mülga" diye nitelenmişse kendi cümlesinde yayılmaz ("6762 sayılı mülga TTK m. 20 ile TTK m. 18"), başka cümlede yayılır ve
   * işaretlenir (`tablodaki`): kararlar davayı anlatırken yalın "TTK" ile de eskisini anar (11. HD 2018/2502). Çok anlamlı adın (BK, MK) tek ipucu tanımdır, orada hep yayılır.
   */
  const tanimla = (satir: KanunAdi, bas: number, no: string, eski: Eskilik): void => {
    if (no !== satir.no && satir.digerNolar?.includes(no) !== true) return;
    const anahtar = satirAnahtari(satir);
    if (no !== guncelNo(satir) && !KISALTMASI_ORTAK.has(no)) tanimlar.ekle(`!${anahtar}`, bas, no);
    const mulga = eski !== null && satir.no !== null;
    if (mulga && (eski === "ad" || no === CUMLESIYLE_SINIRLI)) return;
    if (no === CUMLESIYLE_SINIRLI) return tanimlar.ekle(`.${anahtar}`, bas, no);
    tanimlar.ekle(`~${anahtar}`, bas, no, mulga);
    if (!KISALTMASI_ORTAK.has(no)) tanimlar.ekle(anahtar, bas, no, mulga);
  };
  let cumleSonlari: { bas: number }[] | undefined;
  const cumleNo = (konum: number): number => ilkIndeks((cumleSonlari ??= [...m.t.matchAll(CUMLE_SONLARI)].map((x) => ({ bas: x.index }))), konum);
  /** `bas`ta yazan tablo adının (`kisa`: kısaltmasının) metindeki tanımı. */
  const tanimBul = (satir: KanunAdi, bas: number, kisa: boolean): KanunTanimi | null => {
    let genel = tanimlar.bul(`${kisa ? "~" : ""}${satirAnahtari(satir)}`, bas);
    if (genel?.mulga === true && cumleNo(genel.bas) === cumleNo(bas)) genel = null;
    const cumlelik = tanimlar.bul(`.${satirAnahtari(satir)}`, bas);
    if (cumlelik === null || cumlelik.bas > bas || (genel !== null && genel.bas < bas && genel.bas > cumlelik.bas)) return genel;
    return cumleNo(cumlelik.bas) === cumleNo(bas) ? cumlelik : genel;
  };
  /** "5.237 sayılı Türk Ceza Kanunu": birleşik sayı tablodaki kanunun numarasıysa o. Değilse ayraç bir liste numarasınındır ("3.492 sayılı Harçlar Kanunu"; gerçek kararlarda 7/7). */
  const binlikli = (x: RegExpMatchArray, satir: KanunAdi | null): string | null => {
    const b = x[1]!.length === 3 ? BINLIK_ONCESI.exec(m.t.slice(Math.max(0, x.index! - 3), x.index)) : null;
    if (b === null) return null;
    const no = `${b[1]!}${x[1]!}`;
    const adsiz = b[2] !== " " && (x[2] !== undefined || /^(?:kanun|yasa)/.test(m.t.slice(x.index! + x[0].length, x.index! + x[0].length + 5)));
    return (satir === null ? adsiz && TABLO_NUMARALARI.has(no) : satir.no === no || satir.digerNolar?.includes(no) === true) ? no : null;
  };
  const adsiz: KanunCapasi[] = [];
  for (const x of m.t.matchAll(NUMARALI_CAPA)) {
    let no = String(Number(x[1]));
    const i = x.index + x[0].length;
    if (no === "0") continue;
    if (x[2] !== undefined) {
      // "125 sayılı K." karardır: yalnız büyük K ve dört haneli ya da tablodaki numara
      if (/^(?:sayili|sy\.)/.test(x[2]) && (m.oz[i - 1] !== "K" || (x[1]!.length < 4 && !TABLO_NUMARALARI.has(no)))) continue;
      const ek = kisaltmaEki(m, i);
      no = binlikli(x, null) ?? no;
      if (ek !== null) capalar.push({ bas: x.index, son: ek.son, no, anahtar: no, tamlayan: ek.tamlayan, ciplak: false });
      continue;
    }
    const ad = numaraliAdOku(m, i);
    if (ad === null) {
      if (x[3] === undefined && x[1]!.length === 4 && burada(ADSIZ_MADDE, m.t, i) !== null) adsiz.push({ bas: x.index, son: i, no, anahtar: no, tamlayan: false, ciplak: false });
      continue;
    }
    no = binlikli(x, ad.satir) ?? no;
    // "Sayılı" yazılmamışsa sayı ancak bu adı taşıyan kanunlardan birinin numarasıysa kanundur: "CMK 231 TCK 53"teki 231 maddedir.
    if (x[3] !== undefined && no !== ad.satir?.no && ad.satir?.digerNolar?.includes(no) !== true) {
      // Maddesi de yılı da olamayacak kadar büyük sayı ise tablonun bilmediği bir kanundur: "2634 TTK m. 8" Türk Ticaret Kanunu değildir.
      const n = Number(no);
      if (n > EN_BUYUK_MADDE && (n < 1900 || n > 2100)) capalar.push({ bas: x.index, son: ad.son, no: null, anahtar: no, tamlayan: ad.tamlayan, ciplak: ad.kisaltma !== null && (!ad.ekli || ad.tamlayan) });
      continue;
    }
    // "2004 sayılı İcra ve İflas Kanununda Değişiklik … Kanun", "213 sayılı … Kanunu ve 3182 sayılı Bankalar Kanununda Değişiklik … Kanun": numara değiştirilen kanunundur, bütünün numarası burada yazmıyor
    const oncekiKanun = capalar[capalar.length - 1];
    const sirali = oncekiKanun !== undefined && !oncekiKanun.tamlayan && SIRALI_KANUN.test(m.t.slice(oncekiKanun.son, x.index)) && !(Number(no) > Number(ad.degistirdigi?.no)); // "6545 sayılı Türk Ceza Kanunu ile …": 5237'den sonra çıkan kanun değiştirendir
    if (ad.degistirdigi !== undefined && (ad.degistirdigi?.no === no || ad.degistirdigi?.digerNolar?.includes(no) === true || sirali)) {
      capalar.push({ bas: x.index, son: ad.son, no: null, anahtar: `${no} degisiklik`, tamlayan: ad.tamlayan, ciplak: false });
      continue;
    }
    if (YABANCI_AD.test(m.t.slice(i, i + 60)) || YABANCI_ONCESI.test(m.t.slice(Math.max(0, x.index - 60), x.index))) continue; // aşağıda numarası bilinmeyen kanun olur
    capalar.push({ bas: x.index, son: ad.son, no, anahtar: no, tamlayan: ad.tamlayan, ciplak: ad.kisaltma !== null && (!ad.ekli || ad.tamlayan) });
    const eski = ad.eski ?? (ESKI_NITELEMESI.test(m.t.slice(Math.max(0, x.index - 30), x.index)) ? "niteleme" : null);
    if (ad.satir !== null) tanimla(ad.satir, x.index, no, eski);
    if (ad.kisaltma !== null) {
      const satir = KISALTMALAR.get(ad.kisaltma);
      if (satir === undefined) tanimlar.ekle(ad.kisaltma, x.index, no);
      else if (satir !== ad.satir) tanimla(satir, x.index, no, eski);
    }
  }
  const sayiliAnilan = new Set(capalar.map((c) => c.no));
  capalar.push(...adsiz.filter(({ no }) => TABLO_NUMARALARI.has(no!) || sayiliAnilan.has(no)));
  for (const x of m.t.matchAll(SAYILISIZ_CAPA)) {
    const no = x[1]!;
    // "6831 muvakkat 2. madde": önekten önceki sayı, yıl değilse, tabloda olmasa da kanunundur; "Sicil No 3045 ek 2. madde"de değildir
    const onekli = ONEK_BASI.test(m.t.slice(x.index + x[0].length, x.index + x[0].length + 30));
    const once = m.t.slice(Math.max(0, x.index - 40), x.index);
    const tabloda = TABLO_NUMARALARI.has(no) && (!yilaBenzer(no) || (!YIL_ONCESI.test(once) && !adinYili(m, x.index) && burada(m.surenCumle ? SUREN_MADDE : TEK_BASINA_MADDE, m.t, x.index + x[0].length) !== null));
    const bilinen = !(onekli ? BASKA_NUMARA.test(once) : baskaSeyinNumarasi(once)) && (tabloda || sayiliAnilan.has(no) || (onekli && !yilaBenzer(no) && KANUN_YERI.test(once)));
    capalar.push({ bas: x.index, son: x.index + x[0].length, no: bilinen ? no : null, anahtar: no, tamlayan: false, ciplak: false });
  }
  capalar = sirala(capalar);

  // "Turizmi Teşvik Kanunu (TTK)": tablodaki kısaltma, tabloda olmayan bir adın ayracında tanımlanmış.
  for (const x of m.t.matchAll(KANUN_HER_YERDE)) {
    const ayrac = burada(AD_AYRACI, m.oz, adEki(m, x.index + x[0].length, x[1]!).son);
    const harfler = ayrac === null ? "" : katliHarfler(AYRACTAKI_KISALTMA.exec(ayrac[1]!)?.[1] ?? "");
    const satir = KISALTMALAR.get(harfler);
    if (satir === undefined || !baskaKanununKisaltmasi(m.t.slice(Math.max(0, x.index - 90), x.index), harfler, satir)) continue;
    const numarali = capalar[ilkIndeks(capalar, x.index + 1) - 1];
    tanimlar.ekle(`~${satirAnahtari(satir)}`, x.index, numarali !== undefined && numarali.son > x.index ? numarali.no : null);
  }
  /**
   * Metin kısaltmanın yalnız öbür kanununu anıyor ("3713 sayılı Kanun … TMK m. 7", "Terörle Mücadele Kanunu … TMK m. 7"), tablodakini ne numarasıyla ne adıyla anıyor: hangisinin kastedildiği bilinemez. Adı da ortak olan eski
   * kanunlarda bu kural işlemez: 743'ü, 765'i ya da 1475'i numarasıyla anan metin "TMK", "TCK", "İş Kanunu" derken yürürlüktekini kasteder.
   */
  const ortakAnilan = new Set([...KISALTMASI_ORTAK].flatMap(([no, ad]) => (sayiliAnilan.has(no) || ad.test(m.t) ? [no] : [])));
  const oburuAnilanlar = new Set(KANUN_ADLARI.filter((s) => s.digerNolar?.some((n) => ortakAnilan.has(n)) === true && !sayiliAnilan.has(s.no) && !m.t.includes(katla(s.ad))));

  const tablodan: KanunCapasi[] = [];
  for (const x of m.t.matchAll(TABLO_CAPASI)) {
    const bas = x.index;
    const son = bas + x[0].length;
    if (icinde(capalar, bas) || bas < (tablodan[tablodan.length - 1]?.son ?? 0)) continue; // "… Kanunu (İİK) (2004)": ayraçtaki kısaltma önceki çapanındır
    const once = m.t.slice(Math.max(0, bas - 60), bas);
    if (x[7] !== undefined || x[8] !== undefined) {
      if (x[8] !== undefined && (/\p{N}\s{0,3}$/u.test(once) || !AY_KISALTMASI.test(m.oz.slice(bas, son + 12)))) continue; // "3 AY 18 GÜN" süredir
      if (/^[^\S\n]{1,3}mahkeme/.test(m.t.slice(son, son + 12))) continue;
      const yil = /(\d{4})[^\S\n]{1,3}$/.exec(once)?.[1];
      const ek = x[8] !== undefined ? kisaltmaEki(m, son) : adEki(m, son, x[7]!);
      if (ek === null) continue;
      const baska = (yil !== undefined && yil !== "1982" && yil !== ANAYASA_SATIRI.no) || BASKA_KANUN_ONCESI.test(once) || ESKI_NITELEMESI.test(once);
      tablodan.push({ bas, son: ek.son, no: baska ? null : ANAYASA_SATIRI.no, anahtar: "anayasa", tamlayan: ek.tamlayan, ciplak: false });
      continue;
    }
    const kisa = x[5] ?? x[6];
    if (x[3] !== undefined && m.oz[son - 1] !== "K") continue;
    if (x[4] !== undefined && burada(BITISIK_ON_EK, m.oz, bas) === null) continue; // "MTCK", "emk": ön ek değil, başka bir sözcük
    const onEk = x[4] ?? (kisa === undefined ? undefined : katla(AYRIK_ON_EK.exec(m.oz.slice(Math.max(0, bas - 8), bas))?.[1] ?? ""));
    let ek = x[2] !== undefined ? adEki(m, son, x[2]) : kisaltmaEki(m, son);
    if (ek === null) continue;
    if (kisa !== undefined) ek = yinelenenSoz(m, ek);
    let satir = kisa !== undefined ? KISALTMALAR.get(katliHarfler(kisa))! : AD_KOKLERI.get(x[1]!.replace(/\s+/g, " "))!;
    if (kisa === undefined && BASKA_KANUN_ONCESI.test(once)) continue; // "Deniz İş Kanunu": aşağıda numarası bilinmeyen kanun olur
    if (burada(AD_UZANTISI, m.t, ek.son) !== null) continue; // "Türk Medeni Kanununun Yürürlüğü … Hakkında Kanun" başka bir kanundur
    const ayrac = burada(AD_AYRACI, m.oz, ek.son);
    if (ayrac !== null) {
      const sonra = adEki(m, ek.son + ayrac[0].length, "");
      ek = { son: sonra.son, tamlayan: ek.tamlayan || sonra.tamlayan, ekli: true };
      // "Borçlar Kanunu (TBK)": çok anlamlı adı ayraçtaki kısaltma belirler
      if (satir.no === null) satir = KISALTMALAR.get(katliHarfler(AYRACTAKI_KISALTMA.exec(ayrac[1]!)?.[1] ?? "")) ?? satir;
    }
    const anahtar = satirAnahtari(satir);
    const numara = ayractakiNumara(m, ek.son, satir);
    const eski = ESKI_NITELEMESI.test(once) || onEk === "e" || onEk === "m";
    const yeni = YENI_NITELEMESI.test(once) || onEk === "y";
    const tanim = numara !== null || yeni ? null : eski ? tanimlar.bul(`!${anahtar}`, bas) : tanimBul(satir, bas, kisa !== undefined);
    const no = numara !== null ? numara.no : tanim !== null ? tanim.no : eski || (!yeni && kisa !== undefined && oburuAnilanlar.has(satir)) ? null : yeni ? guncelNo(satir) : satir.no;
    const baskaCumleden = tanim !== null && tanim.no !== null && satir.no !== null && tanim.no !== satir.no && (tanim.bas > bas || cumleNo(tanim.bas) !== cumleNo(bas));
    tablodan.push({
      bas,
      son: numara?.son ?? ek.son,
      no,
      anahtar,
      tamlayan: ek.tamlayan,
      ciplak: x[2] === undefined && (!ek.ekli || ek.tamlayan),
      ...(baskaCumleden ? { tablodaki: { no: satir.no!, ad: satir.ad } } : {}),
    });
  }
  capalar = sirala([...capalar, ...tablodan]);

  const kisaltmalar: KanunCapasi[] = [];
  for (const x of m.oz.matchAll(BUYUK_HARFLI_HER_YERDE)) {
    const bas = x.index;
    const son = bas + x[0].length;
    const harfler = katliHarfler(x[0]);
    if (KISALTMALAR.has(harfler) || icinde(capalar, bas)) continue;
    const tanimli = tanimlar.var(harfler);
    if (!tanimli && (kanunKisaltmasi(m, bas, son) === null || (harfler.length > 3 && /[A-ZÇĞİÖŞÜ]{3}[^\S\n]{1,3}$/.test(m.oz.slice(Math.max(0, bas - 6), bas))))) continue;
    const eksiz = kisaltmaEki(m, son);
    if (eksiz === null) continue;
    const ek = yinelenenSoz(m, eksiz);
    kisaltmalar.push({ bas, son: ek.son, no: tanimlar.bul(harfler, bas)?.no ?? null, anahtar: harfler, tamlayan: ek.tamlayan, ciplak: !ek.ekli || ek.tamlayan });
  }
  capalar = sirala([...capalar, ...kisaltmalar]);

  const numarasiz: KanunCapasi[] = [];
  for (const x of m.t.matchAll(KANUN_HER_YERDE)) {
    const bas = x.index;
    const son = bas + x[0].length;
    if (icinde(capalar, bas) || /^[^\S\n]{1,3}hukmunde/.test(m.t.slice(son, son + 14))) continue; // Kanun Hükmünde Kararname kanun değildir
    const ek = kanunuMedeni(m, bas) ?? adEki(m, son, x[1]!);
    const onceki = /(\p{L}{1,30})[^\S\n]{1,3}$/u.exec(m.t.slice(Math.max(0, bas - 34), bas))?.[1] ?? "";
    const nosu = burada(KANUN_NOSU, m.t, ek.son);
    const numara = nosu === null ? ayractakiNumara(m, ek.son, null) : { no: String(Number(nosu[1])), son: ek.son + nosu[0].length };
    numarasiz.push({ bas, son: numara?.son ?? ek.son, no: numara?.no ?? null, anahtar: `${onceki} kanun`, tamlayan: ek.tamlayan, ciplak: false });
  }
  const hepsi = sirala([...capalar, ...numarasiz]);
  if (m.ayniKanun) ayniKanunuBagla(m, hepsi);
  return hepsi;
}

/**
 * «aynı Kanun» son anılan kanundur. Kuşkuda çözülmez: son anılan Anayasa'ysa (kanun diye anılmaz), kapanmış bir ayracın içindeyse («TBK m. 49 (818 sayılı Kanun m. 41); aynı Kanun …») ya da aynı cümlede ondan
 * önce başka bir kanun da varsa. Son anılanın maddesi yazılmamışsa atfı `kanunAdaylari` düşürür.
 */
function ayniKanunuBagla(m: Metin, capalar: readonly KanunCapasi[]): void {
  for (const [i, c] of capalar.entries()) {
    const son = capalar[i - 1];
    if (c.anahtar !== "ayni kanun" || c.no !== null || son === undefined || son.no === null || son.no === ANAYASA_SATIRI.no) continue;
    if (m.t.slice(son.son, c.bas).includes(")") && /\([^()]*$/.test(m.t.slice(Math.max(0, son.bas - BAGSIZ_UZAKLIGI), son.bas))) continue;
    const cumleBasi = c.bas - m.t.slice(Math.max(0, c.bas - BAGSIZ_UZAKLIGI), c.bas).split(CUMLE_SONU).at(-1)!.length;
    let j = i - 2;
    while (j >= 0 && capalar[j]!.bas >= cumleBasi && (capalar[j]!.no === son.no || capalar[j]!.no === ANAYASA_SATIRI.no)) j--;
    if (j < 0 || capalar[j]!.bas < cumleBasi) [c.no, c.ayni] = [son.no, son];
  }
}

// --- kanun atfı: madde ifadeleri ---------------------------------------------------------------------------------------------------

/**
 * Metindeki tek madde. `madde`: kanonik yazımı ("5/A", "geçici 3"). `onek`: "geçici", "ek" … (düz maddede ""). `ozel`: atıf üretmeyen, yalnız sayılan yazım: şemaya sığmayan harfli madde ("8/Â"), okunamayan dizi
 * ("266/278/281"), öneki belli olmayan madde ("geçici 3. ve [4.] maddeleri", "ek 3 madde"); düz sayılı maddeye ÇEVRİLMEZ.
 * `gecersizFikra`: fıkra anılıyor ama 1–99 arası tek sayıya çözülemiyor.
 */
type MaddeOgesi = {
  bas: number;
  son: number;
  sayi: number;
  madde: string;
  onek: string;
  ozel: string | null;
  fikra: number | null;
  gecersizFikra: boolean;
  /** Numaranın kuyruğu: "/2", "/A" (`bolu`), "-d", "-son" (`tireli`), "/1-b" (`bentli`). */
  bolu: boolean;
  tireli: boolean;
  bentli: boolean;
  /** Bu maddeden "-" ya da "ila" ile başlayan aralığın sonu; ikinci uç madde olarak okunamadıysa ("344 ila m. 347") yalnız sayısı. */
  aralikSonu?: MaddeOgesi | number;
};

/** İkinci ucun ardında kişi ya da ölçü sözü: «10-15 işçi», «10 ila 50 bin lira» madde aralığı diye bildirilmez. */
const ARALIK_OLCUSU = /^[^\S\n]{0,2}(?:(?:isci|kisi|calisan|personel)\p{L}{0,8}|(?:bin|milyon|milyar|tl|lira|gun|gunluk|ay|aylik|yil|yillik|hafta|saat|adet|nusha|metre|m2|puan|taksit|yas)(?!\p{L}))/u;

/** «344 ila m. 347»: ikinci uç kendi madde işaretiyle. Katlanmış metinde. */
const ISARETLI_UC = /^(?:m\.|md\.|madde)[^\S\n]{0,3}(\d{1,4})(?![\p{L}\p{N}./])/u;
/**
 * Bir madde anışı: "17, 18 ve 21. maddeleri" (`isaretli: false`) ya da "m. 347 ve 350", "madde 5" (`isaretli: true`). `son` fıkra ve bent kuyruğunu da içerir. `dusen`: listenin sonunda, madde
 * olduğu kesin olmayan sayı ("m. 18 ve 30 işçi"). `supheli`: sayı bir birimin de olabilir ("madde 5 yıl"). İkisi de atıf üretmez, sayılır. `numarali`: önünde satır içi listenin numarası var ("10- 13. maddesi").
 */
type MaddeIfadesi = { bas: number; son: number; ogeler: MaddeOgesi[]; isaretli: boolean; cogul: boolean; dusen?: MaddeOgesi; supheli?: true; numarali?: true };

/**
 * Bir listeden en çok bu kadar madde alınır: fazlası çıkan atfın tavanını zaten aşar (`atifTavaniAsildi`). Liste yine sonuna kadar okunur; yoksa kapanış sözcüğü ("… maddeleri") ve ardındaki kanun
 * ("m. 1, 2, … TBK") görülmez, kalan maddeler sessizce düşer.
 */
const LISTE_AZAMI = AYIKLANAN_ATIF_AZAMI + 1;
/** Fıkradan sonraki bent/alt bent zinciri: "-b-1", "-f-son", "-(b).1", "-a, b, c". */
const BENT = `(?:${B}?[-/]${B}?(?!md?(?:\\.|${B})${B}{0,3}\\d)\\(?(?:[a-z]{1,2}|\\d{1,2}|son|ilk)\\)?(?![\\p{L}\\p{N}])|\\.(?!md?[.\\d])(?:[a-z]|\\d{1,2})(?![\\p{L}\\p{N}])|\\(${B}?(?:[a-z]|\\d{1,2})${B}?\\)|(?<=\\))[a-z](?![\\p{L}\\p{N}]))`;
/** Harften sonra yine harf: "125/D-l", "125/D-(l)", "47/b-d". Boşluklu tire cümlenindir ("123/A - E bendi"). */
const HARF_ZINCIRI = "(?:[-/]\\(?[a-z]\\)?(?![\\p{L}\\p{N}])){1,8}";
/** "cümle 2": sözden sonraki tek haneli sayı cümlenindir. "2. cümle 62, 53" ve "cümle 5. maddesi"nde ise maddedir. */
const CUMLE_NO = `(?<!(?:\\.|nc[iu])${B}{0,2}cumle(?:si)?)${B}{1,2}\\d(?!\\p{N}|\\.\\p{N}|${B}?/|\\.?${B}{0,3}(?:madde|md|m\\.|i?nci|u?ncu))`;
/** Sıra: on (geçici/ek), madde numarası; sonra tek bir kuyruk: açık fıkra | son/Roma | harf | ayraçlı bent | fıkra+bent | tireli "son"; sonra sıra eki, sıra noktası ve "cümle". */
const MADDE_OGESI = new RegExp(
  `(?<on>${ONEK}(?:madde${B}{1,3})?)?(?<sayi>\\d{1,4})(?!\\p{N}|\\.\\p{N})` +
    `(?:${B}{0,2}[/,]?${B}{0,2}(?:fikra|fik|fk|f)(?:[.:]|${B}|(?=\\d))${B}{0,2}(?<acikFikra>\\d{1,9})(?!\\p{N})` +
    `|${B}{0,2}/${B}{0,2}(?<sonRoma>son|ilk|[ivx]{2,4})(?![\\p{L}\\p{N}])(?:${BENT}){0,3}` +
    `|(?<harfOnu>${B}{0,2}/${B}{0,2}|-)(?!m(?:\\.|${B})${B}{0,3}\\d)(?<harf>[a-z])(?![\\p{L}\\p{N}])(?:(?:${B}?[-/]${B}?\\(?|${B}?\\(|\\.(?=\\d{1,2}(?!\\p{N}|[./]\\p{N})))(?<harfSonrasi>\\d{1,2})(?!\\p{N})\\)?(?<harfBendi>(?:${BENT}){0,4})|(?<harfZinciri>${HARF_ZINCIRI}))?` +
    `|(?<ayracliBent>${B}{0,2}/${B}{0,2}\\([a-z]\\)(?:${BENT}){0,4})` +
    `|(?:${B}{0,2}/${B}{0,2}(?<fikra>\\d{1,9})(?!\\p{N})|(?:${B}{0,2}/)?${B}?\\((?<ayracliFikra>\\d{1,2})\\))(?<bent>(?:${BENT}){0,6}(?:(?<=[a-z]\\)?),${B}?(?!md?[.\\d]|m${B})[a-z](?![\\p{L}\\p{N}])){0,10})` +
    `|-(?<tireliSon>son)(?!\\p{L}))?` +
    `(?:\\.?${B}{0,2}${KESME}?${B}{0,2}(?:i?nci|u?ncu)(?!\\p{L}))?\\.?(?<cumle>${B}{0,2}(?:cumle(?:si)?|cum\\.?)(?!\\p{L})(?<cumleNo>${CUMLE_NO})?)?`,
  "uy",
);
const AYRAC = new RegExp(`${B}{0,3}(?:[,;]${B}{0,3}(?:(?:ve|veya|ile)${B}{1,3})?|(?:ve|veya|ya${B}{1,3}da|ile)${B}{1,3}|(ila${B}{1,3}|[-–]${B}{0,3}))`, "uy");
/** Rakamla başlayan liste: `/`, `-` ya da "rakam+nokta/virgül"den sonra başlamaz ("53/1", "12.03", "1,5"); kanunun adına bitişik çizgiden sonra başlar ("HMK-74. maddesi", "Kanunu (TBK)/49. md."). */
const LISTE_BASI = /(?<!\p{N}|(?<!\p{L}{2}|\p{L}\.|[)”"])[/-]|\p{N}[.,])\d{1,4}(?!\p{N})/gu;
const ISARET_ONCESI = new RegExp(`(?<![\\p{L}\\p{N}])(?:maddeler|madde|mad|md|m)(?:\\.|:)?${B}{0,3}$`, "u");
/** Önekli işaretle sayı arasında çizgi: "Ek Madde-[1 inci maddesi]", "geçici madde - [3. maddesi]". Grup 1: önek. */
const CIZGILI_ISARET = new RegExp(`(?<!\\p{L})(${ONEK}|ek-)(?:madde|mad|md|m)(?:\\.|:)?${B}{0,3}[-–]${B}{0,3}$`, "u");
/**
 * Listeyi kapatan sözcük: "maddesi(nin)", "maddeleri", "md.", "m."; araya "ve devamı", "vd." girebilir. `N/F fıkrası|bendi` de madde anışıdır (grup 3). Kısaltmanın ardında sayı
 * varsa o sayı yeni bir maddedir ("49 m. 50"), "fıkra" gelmiyorsa ("49 md. 2. fıkrası"). "10 maddelik" miktar, "5.md dosyası" dosya adıdır.
 */
const KAPANIS = new RegExp(
  `${B}{0,3}(?:(?:ve${B}{1,3})?(?:devami|devamindaki|muteakip|izleyen|takip${B}{1,3}eden|vd\\.?)${B}{1,3})?(?:madde(?!li)(ler)?\\p{L}{0,14}|(?!md${B}(?:dosya|belge))(md|m)(?:\\.(?!${B}?\\p{N})|\\.(?=${B}?\\p{N}{1,2}${FIKRA_SIRASI})|(?=${B}|${KESME}))(?:${KESME}?(?:s[iu]|d[ae]|y[ae]|n[iu]n)\\p{L}{0,6})?(?!\\p{L})|((?:fikra|bend|bent)\\p{L}{0,12}))`,
  "uy",
);
/** Maddenin ardında atıf sürüyor: "49 m [gereği]", "m. 3 (geçici) [uyarınca]", "107 m [belirtilen]". */
const ATIF_SOZU = `(?:uyarin|gereg|gore|huku?m|kapsam|anlam|cercev|baglam|mucib|delalet|yollama|dayan|dogrultu|acisin|bakimin|yonun|isig|fikra|ben[dt]|belirt|duzenle|yer${B}{1,3}al|sayil|ongor|yazil|gecen|tanimla|aranan|aykiri|ihlal|nedeniy|sebebiy)`;
const M_ATIF_SOZU = new RegExp(`^${B}{1,3}${ATIF_SOZU}`, "u");
/** Ölçü sözü bütün sözcüktür: "12 m [genişliğinde]", "12 m[']lik"; "2 m geniş yorumlanamaz", "201 m çapraz sorgu", "48 m mesafeli sözleşme"de değil. */
const OLCU_SOZU = new RegExp(`^(?:${KESME}l[iu]k|${B}{1,3}(?:(?:uzunlu|genisli|yuksekli|derinli|kalinli)[kg]\\p{L}{0,8}|mesafe(?:de|deki|den|ye|yi|si|sini|sinde|sindeki|sinden|sine)?|cap(?:i|li|inda|indaki)?|kare(?:lik|dir)?|kup(?:luk|tur)?|boy(?:u|lu|unda|undaki|unca)?|en(?:i|li|inde|indeki)))(?!\\p{L})`, "u");
/** Sayının hemen önünde kanun var: "TBK'nın [49 m]", "6100 sayılı Kanun'un [107 m]", "İİK.nun [89 m]". */
const HEMEN_ONCEKI_KANUN = new RegExp(`(?:(?<!\\p{L})(?:ana)?(?:kanun|yasa)\\p{L}{0,8}(?:${KESME}\\p{L}{1,6})?|\\p{L}(?:(?:${KESME}|\\.)${B}?n?|${B}n)[iu]n)\\)?${B}{1,3}$`, "u");
/**
 * Noktasız "m" metre de olabilir ("32. maddesi uyarınca 12 m yüksekliğinde", "TBK'nın 5 ve 12 m uzunluğunda"). Madde olduğunu sıra noktası ("107.m"), ardındaki atıf sözü ("49 m gereği") ya da tek sayının
 * kanunun hemen ardında yazması ("TBK'nın 49 m") gösterir; ötekiler belirsizdir, sayılır.
 */
function mOkumasi(m: Metin, listeBasi: number, listeSonu: number, tek: boolean, k: RegExpExecArray): "madde" | "metre" | "belirsiz" {
  if (k[2] !== "m" || k[0].includes("m.") || /\.[^\S\n]?$/.test(m.t.slice(Math.max(0, listeSonu - 2), listeSonu + k[0].indexOf("m")))) return "madde";
  const ardi = m.t.slice(listeSonu + k[0].length, listeSonu + k[0].length + 20);
  if (M_ATIF_SOZU.test(ardi)) return "madde";
  if (OLCU_SOZU.test(ardi)) return "metre";
  return tek && HEMEN_ONCEKI_KANUN.test(m.t.slice(Math.max(0, listeBasi - 24), listeBasi)) ? "madde" : "belirsiz";
}
/** "500 m2" ölçüdür. */
const MADDE_ISARETI = new RegExp(`(?<![\\p{L}\\p{N}]|\\d${B}{0,2}(?=m[23](?!\\p{N})))(?:(${ONEK}|ek-)(?:maddeler|madde|mad|md|mm|m)(?:\\.|:)?${B}{0,3}(?:[-–]${B}{0,3})?|(?:maddeler|madde|mad|md|mm|m)(?:\\.|:)?${B}{0,3})(?=(?:${ONEK})?\\d)`, "gu");
/** Sayı fıkranındır: "2. fıkra", "3. bendi". */
const FIKRANIN_SAYISI = /^[^\S\n]{0,3}(?:fikra|fik\.|bent|bend|cumle|paragraf)/;
/** Sayı dairenin, başka bir numaranın ya da tarihindir: "3. HD", "6100 sayılı", "417 nolu", "5 Mayıs". */
const ADIN_SAYISI = /^[^\S\n]{0,3}(?:hd(?!\p{L})|cd(?!\p{L})|d\.|daire|(?:hukuk|ceza) d(?:ai|\.)|sayili|numarali|nolu|no'?lu|,\d{3}[^\S\n]{0,3}sayili|(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)(?!\p{L}))/u;
/** Sıra noktasından sonra mahkeme ya da kitap bölümü: "2. Asliye Hukuk", "3. kısmı". Noktasızsa maddenin konusudur: "HMK 313 sulh", "HMK 109 kısmi dava". */
const SIRALI_AD = /^[^\S\n]{0,3}(?:asliye|sulh|agir|is mah|idare mah|vergi mah|aile mah|icra (?:mah|huk|ceza|dai|mud)|kitap|kitab|bolum|kisim|kism|cilt|baski|sayfa)/;
/** Miktar: "10 yıllık", "5 kişi", "8 sayfa". Aynı kökten gelen konu değil: "KVKK 5 kişisel verilerin …", "TTK 413 gündem", "İş Kanunu 53 yıllık ücretli izin", "KMK 18 kat malikleri". */
const BIRIM =
  /^[^\S\n]{0,3}(?:s\.|yil(?!lik[^\S\n](?:ucretli|izin))|ay(?!\p{L})|ayl|(?:is[^\S\n]?)?gun(?!dem|cel)|hafta(?![^\S\n]tatil)|saat|dakika|tl(?!\p{L})|lira|euro|kez|defa|kisi(?!sel|lig|ler|lik[^\S\n]hak|yi[^\S\n]hurriyet)|adet|sayfa|surum|asama|maddeli|kat(?!\p{L}|[^\S\n](?:malik|mulk|irtifak|karsilig))|tarafli|esas(?!lar|tan|[^\S\n]s(?:oz|er))|karar(?!lar|in(?!\p{L}))|e\.|k\.|tarih|%(?!\d))/u;
/** `son`da biten sayı madde değilse ardındaki sözün türü. */
function sayininSozu(m: Metin, son: number): "fikra" | "ad" | "birim" | null {
  const ardi = m.t.slice(son, son + 24);
  if (FIKRANIN_SAYISI.test(ardi)) return "fikra";
  if (ADIN_SAYISI.test(ardi) || (m.t[son - 1] === "." && SIRALI_AD.test(ardi))) return "ad";
  return BIRIM.test(ardi) ? "birim" : null;
}
/**
 * Yalnız kısaltmanın hemen ardındaki "madde"siz sayıda bakılır ("VUK 509 Sıra No.lu Tebliğ", "KVKK 2,5 milyon TL", "SMK 35. sınıf", "KVKK 50'den az çalışan"): sayı bir sıra, miktar ya da tutardır.
 * Aynı söz maddenin konusu da olabilir; o yazımlar dışarıda bırakılır ("CMK 250 seri muhakeme", "İİK 206 sıra cetveli", "VUK 93 tebliğ esasları", "TCK 30 hata", "DMK 36 sınıflar", "TCK 31 yaş küçüklüğü").
 */
const CIPLAK_DEGIL =
  /^(?:\.?(?:(?:pdf|docx?|xlsx?|csv|json|zip|udf|txt|html?|png|jpe?g)(?!\p{L})|md[^\S\n](?:dosya|belge))|:\d{2}(?!\d)|(?:,\d{1,3}|[^\S\n]?[-–][^\S\n]?\d{1,4})?(?:[^\S\n]{0,2}(?:₺|€|\$|£)|[^\S\n]{1,3}(?:(?:sira|seri)[^\S\n]{0,2}(?:no|numara|sayi)|no\.lu|genel[^\S\n]teblig|tebligi(?!\p{L})|(?:bin|milyon|milyar|usd|eur|dolar|kurus|puan|bolge(?![^\S\n](?:adli|idar))|basi|hat)(?!\p{L})|hatt[iu]|sinif(?!lar)|calisan(?!lar)|isci(?!ler|nin)|yas(?!a|li|[^\S\n]kucuk)|adim|soru(?:da|luk|su)?(?!\p{L})|temel|ilke(?!ler))|['’‘`´][dt][ae]n[^\S\n](?:az|cok|fazla)(?!\p{L})))/u;
/** "KVKK 5.md": tek başına yazılmışsa dosya adı da olabilir, maddenin kısaltması da ("İİK 257.md uyarınca"). */
const MD_UZANTISI = /^\.?md(?=["”»]|\n|$)/;
/** Büyük harfle yazılmış söz maddenin başlığı olabilir: "HMK m. 2 Asliye hukuk mahkemelerinin görevi"; "12 Mart", "2 HD" değil. */
const MADDE_BASLIGI = /^[^\S\n]{1,3}(?!TL|HD|CD|Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)\p{Lu}/u;
const baslikIzliyor = (m: Metin, o: MaddeOgesi): boolean => m.t[o.son - 1] !== "." && MADDE_BASLIGI.test(m.oz.slice(o.son, o.son + 12));
/** "KVKK 312 216 50 00", "444 0 123": sayıdan sonra ayraçsız yeni rakam öbekleri. */
const TELEFON = /^[^\S\n]{1,2}(?:\d{3}[^\S\n-]{1,2}\d{2}[^\S\n-]{1,2}\d{2}|\d{3}[^\S\n-]{1,2}\d{4}|\d{2}[^\S\n]\d{2}|\d[^\S\n]\d{3})(?!\d)/;
/** "12-03-2024", "12/03/2024" madde değildir ("12.03.2024"ü `MADDE_OGESI` zaten almaz). */
const TARIH_YAZIMI = new RegExp(`\\d{1,2}${B}?[-/]${B}?\\d{1,2}${B}?[-/]${B}?(?:19|20)\\d{2}(?!\\p{N})`, "uy");
/** "CMK 231/2010": eğik çizgiden sonra yıl. "7/24 destek" de madde değildir. */
const YILLI = /\/[^\S\n]{0,2}(?:19|20)\d{2}(?!\d)|^7\/24$/;
/** Listenin sonraki sayısı ardından bunlar geliyorsa kesin maddedir ("m. 347 ve 350 uyarınca"); düz söz geliyorsa `duzSozdenOnceMadde`ye bakılır. */
const MADDE_GIBI_BITIS =
  /^(?:$|\n|[^\S\n]{0,3}(?:[,;:.!?…)\]|"”'’–-]|$|\n|(?:ve|veya|ile|ila)(?!\p{L})|aras|hukm|hukum|uyarin|gereg|kapsam|anlam|cerceve|baglam|yonun|acisin|bakim|dogrultu|isigin|dair|iliskin|madde|vd|mucib|delalet|yollama|fikra|bend|bent))/u;
/** Sayılan kişi ve şey: iyelikli biçimi de miktar olabilir ("3 hissesinin"). 20.009 kararda ve depodaki ajan yazısında çıplak sayıdan sonra gelen sözlerden derlendi. */
const SAYILAN =
  "(?:parsel|ada|pafta|blok|konut|bina|ev|dukkan|isyeri|tasinmaz|oda|villa|agac|arac|ucak|gemi|plaka|cihaz|makine|telefon|isci|calisan|personel|memur|sanik|supheli|magdur|musteki|tanik|bilirkisi|davaci|davali|taraf|" +
  "uye|orta[kg]|hissedar|paydas|mirasci|borclu|alacakli|kiraci|kefil|hakim|savci|avukat|vekil|polis|cocu[kg]|kadin|erkek|sahis|firma|sirket|musteri|abone|kullanici|ogrenci|hasta|ulke|ilce|il(?!e)|sube|mahkeme|taksit|" +
  "fatura|cek|sene[td]|bono|police|dosya|klasor|belge|evrak|dilekce|mektup|tutanak|makbuz|fis|fotograf|kitap|makale|cilt|satir|sutun|karakter|harf|kelime|sozcuk|hane|parca|paket|kalem|tane|cift|takim|kutu|sise|" +
  "karton|koli|pay|hisse|oy|puan|imza|nusha|suret|rapor|durusma|celse|oturum|yevmiye|gece|olay|kaza|test|istek|bayt|token|kayi?[td]|kart|soru|sorgu|cagri|karar|taslak|senaryo|vaka|oge|kosu|eslesme|hata|bulgu|yanit|" +
  "arama|deneme|mutasyon|cuval|sigara|mermi|bica[kg]|bilgisayar|kamera|yata[kg]|koltu[kg]|masa|ogretmen|doktor|hemsire|delege|koyun|ine[kg]|keci|tavu[kg]|kovan|kope[kg]|kedi|traktor|kamyon|otobus|minibus|taksi|" +
  "motosiklet|bisiklet|tir|romork|treyler|tekne|vagon|tren|yolcu|bilet|duzine|deste|rulo|levha|boru|dire[kg]|kazi[kg]|kolon|kiris|apartman|arsa|tarla|mesaj|ileti|video|kaset|disk|bilezi[kg]|yuzu[kg]|kupe|ceyre[kg])";
/** Sayılabilen kavram: iyeliklisi maddenindir ("m. 5 ve 8 istisnası"), yalın ve hâl ekli biçimi miktar da olabilir ("8 istisna"). */
const KAVRAM =
  "(?:ilke|sart|kosul|unsur|hak|yukumlulu[kg]|istisna|hal|durum|neden|sebe[pb]|gerekce|olcut|kriter|adim|secenek|tedbir|yontem|kategori|grup|tur|cesit|orne[kg]|nokta|konu|basli[kg]|alan|kural|dava|suc|ceza|sonuc|" +
  "kayna[kg]|dayana[kg]|kusur|islem(?!e(?!\\p{L}|[^\\S\\n]karsi))|faaliyet|hizmet|urun|sozlesme|ihtar|bildirim|basvuru|itiraz|talep|odeme|bolge|sinif|profil|metin)";
const SAYILAN_AD = `${SAYILAN}(?:l[iu]k?)?(?:s?[iu])?(?:n?[iu]n|n?[dt][ae]n?(?:ki)?|[yn]?[ae]|[yn][iu])?`;
const KAVRAM_ADI = `${KAVRAM}(?:l[iu]k?)?(?:[iuae]|y[iuae]|n?[iu]n|n?[dt][ae]n?(?:ki)?)?`;
const FAZLASI = `[dt][ae]n${B}{1,3}(?:fazla|eksik|buyuk|kucuk|yuksek|dusuk|(?:az|cok)(?!${B}{1,3}(?:farkli|daha|sonra|once)))`;
const ESIK_SOZU = `(?:${B}?${KESME}?${B}?(?:${FAZLASI}|y?[ae]${B}{1,3}yakin|y?[iu]${B}{1,3}ask[iu]n)|${B}{1,3}(?:ve|veya|ya${B}da)${B}{1,3}(?:daha${B}{1,3}(?:fazla|az|cok)|uzeri|ustu))`;
/** Eşik sözü. Karşılaştırma da olabilir: "m. 42'den büyük ölçüde farklıdır", "m. 6'dan yüksek koruma", "m. 5, 6 ve daha fazla madde". Bağlanmaz, sayılır. */
const ESIK = new RegExp(`^${ESIK_SOZU}(?!\\p{L})`, "u");
/** Sayı kesin miktardır, sayaca da girmez: eşiğin yanında sayılan ad var ("30'dan fazla işçi", "30 işçiden az", "60'a yakın dosya", "30 veya daha fazla işçi") ya da "5'li". */
const MIKTAR = new RegExp(`^(?:${ESIK_SOZU}${B}{1,3}${SAYILAN_AD}|${B}{1,3}${SAYILAN}${FAZLASI}|${KESME}l[iu]k?)(?!\\p{L})`, "u");
/** Sayı bir sınır da olabilir, madde de: "30'a kadar", "5'ten itibaren", "30'un altında". Bağlanmaz, sayılır. */
const SINIR = new RegExp(
  `^${B}?${KESME}?${B}?(?:y?[ae]${B}{1,3}(?:kadar|dek)|[dt][ae]n${B}{1,3}(?:itibaren|baslayarak|asagi|yukari)|n?[iu]n${B}{1,3}(?:altinda|ustunde|uzerinde))(?!\\p{L})`,
  "u",
);
/** Ölçü, para, süre, oran ve sıra sözü (`BIRIM`de olmayanlar), mahkeme adı ve kanun numarası ("551 Kanun", "657 S.K."): önündeki sayı hiçbir zaman madde değildir. */
const OLCU = new RegExp(
  `^${B}{1,3}(?:(?:ay|sene|sn|saniye|s|ms|dk|metre|metrekare|santim|[ckdm]?m|m[23]|x|donum|hektar|kg|kilo|kilogram|gram|gr|mg|ton|litre|lt|kwh?|kv|kd|ayar|derece|promil|bin|milyon|milyar|yuz|kurus|dolar|usd|eur|avro|` +
    `kere|sefer|kat|misli|no|sira|kanun|khk)(?:l[iu]k?(?!\\p{L})|(?:[iuae]|n?[iu]n|n?[dt][ae]n?(?:ki)?)?(?!\\p{L}))|ay(?:dir|in)|numara|oran|nispet|aded|fazla|yas(?!a|lil)|s\\.?[ky](?!\\p{L})|` +
    `(?:asliye|sulh|agir|icra|idare|vergi|aile|is|tuketici|cocuk)${B}(?:(?:hukuk|ceza|ticaret)${B})?(?:mah\\.|mahkeme(?!ler)|hakimlig|mudurlug|daire(?!ler)))`,
  "u",
);
/**
 * Sayılabilir ad ve onu niteleyen söz: sayı miktar olabilir ("30 işçi", "5 temel ilke"), ad maddenin konusu da ("m. 24 ve 25 işçinin feshi"). Çoğul ad miktar olamaz ("6 şartları"). Listelerde fazladan söz
 * bulunması yalnız sayacı artırır, eksik söz yanlış bağ üretebilir.
 */
const SAYILABILIR = new RegExp(
  `^${B}{1,3}(?:(?:ayri|farkli|temel|ana|onemli|benzer|emsal|yeni|ek|alt|tam|bucuk|adli|aday)|${SAYILAN_AD}|${KAVRAM_ADI})(?!\\p{L})`,
  "u",
);
/** Sayılan addan önce bir iki sıfat: "5 genel ilke", "3 idari dava türü". Ad maddenin konusu da olabilir; yalnız miktar olması beklenen sayıda bakılır. */
const SIFATLI_AD = new RegExp(`^(?:${B}{1,3}\\p{L}+){1,2}${B}{1,3}(?:${SAYILAN_AD}|${KAVRAM_ADI})(?!\\p{L})`, "u");
/** Sayının ardındaki ayraçlı açıklama: "m. 18 ve 30 (şube dâhil) işçi". */
const ACIKLAMA = /^[^\S\n]{1,3}\([^()\n]{0,120}\)/;
/** "10 (on) gün", "6 (altı) ay", "3. (üçüncü) fıkra": sayının yazıyla yinelenmesi. */
const SAYI_YAZIYLA = new RegExp(`^${B}{0,3}\\(${B}?(?:(?:bir|iki|uc|dor[td]|bes|alti|yedi|sekiz|dokuz|on|yirmi|otuz|kirk|elli|altmis|yetmis|seksen|doksan|yuz|bin)${B}?){1,6}(?:i?nci|u?ncu)?(?!\\p{L})`, "u");
/** Sayılabilir addan önce bu kadar küçük ardışık sayı rastlantı olabilir: "m. 4, 5 temel ilke". */
const RASTLANTI_SINIRI = 12;
/** Yüklem, belirteç ve ilgeç (katlanmış) sayılmaz, önündeki sayı miktar olamaz: "m. 27 ve 49 uygulanır", "m. 10, 12 ve 15 için". */
const SAYILMAYAN = /^[^\S\n]{1,3}(?:uygulan|duzenle(?:r|n|yen|di|mis|mekte)|ongor|gerektir|gecerlidir|birlikte|icin(?!\p{L}))/u;
/** Sıra noktasından sonra büyük harfli söz: cümle başı da olabilir ("6. Bunlar …"), sıra sayılı ad da ("6. Hukuk Dairesi"). */
const BUYUK_SOZ = /^[^\S\n]{1,3}(?=\p{Lu}\p{L})/u;
/** Sıra sayısıyla anılan ad (katlanmış); cümle de bu sözle başlıyor olabilir. 20.009 kararda "N." ile büyük harfli sözün yan yana geldiği 25.517 yerden derlendi. */
const SIRA_ISTEYEN =
  /^(?:noter|(?:huk|cez)\.|(?:hukuk|ceza|asliye|sulh|agir|icra|infaz|is|aile|fikri|cocuk|ihtisas|tuketici|ticaret|idare|idari dava|vergi|kadastro|bolge|genel|olagan|yargi|sinif|derece|donem|grup|etap|ordu|kolordu|tugay|mekanize|zirhli|ust|alt|ek|ana|adli|atm|el|kita[pb]|bolum|kis[iu]?m|satir|baski|cilt|celse|oturum|durusma|taksit|tur|sira|yuzyil|[ivx]+)(?:s?[iu])?(?!\p{L}))/u;
/** Tam yazılmış tarih: "159. 2026-12-22'de", "50. 22.12.2026 tarihinde". */
const TARIHLE_BASLAR = /^[^\S\n]{1,3}(?:(?:19|20)\d{2}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.(?:19|20)\d{2})(?!\d)/;
/** Noktadan sonraki söz kendi maddesini yazıyorsa numaralı liste maddesi olabilir: "2. Zamanaşımı: TBK m. 72". Grup 1: maddeden öncesi. */
const KENDI_MADDESI = /^([^.;\n]{0,60}?)(?<!\p{L})(?:md?|mad|madde)\.?[^\S\n]{0,2}\d/iu;

/** `i`nin satırında `i`den önce yazan (en çok 200 karakter). */
const satirBasi = (m: Metin, i: number): string => m.oz.slice(Math.max(0, i - 200), i).split("\n").pop()!;
/** Numaranın hemen önünde başka bir sayı ve ayraç var (katlanmış): "m. 4, [5.]", "m. 4 ve [5.]". */
const SAYIDAN_SONRA = /\d[^\S\n]?(?:,|(?<=[^\S\n])(?:ve|veya|ile))[^\S\n]{0,3}$/;
/** Satır numarayla başlıyor ("·": `listeNumaralariniAt`). */
const NUMARALI_BASI = /^[^\S\n]*·/;
/** Satır içinde yazılmış liste numarası adayı: "1. TMK", "2) Görev"; "3. Hukuk Dairesi" değil. `geri`, `ileri`: o yönde liste numarası olduğu belli (`satirNumaralari`). `ad`: sıra sayısı da olabilir ("1. Hukuk"). */
type SatirNumarasi = { bas: number; no: number; geri: boolean; ileri: boolean; ad: boolean };
/**
 * Satır içindeki numaralar, sıralı. Kısaltmanın ("KVKK 5. İşleme şartları; KVKK 6. …") ya da başka bir maddenin ("m. 4, 5. …") hemen ardındaki numara madde de olabilir: ancak zinciri, satırında o yönde birer birer
 * gidip böyle olmayan bir numaraya uzanıyorsa liste numarasıdır ("1. Konu: TBK 2. Usul: HMK 3. Süre"de 2 ve 3).
 */
function satirNumaralari(m: Metin, capalar: readonly KanunCapasi[]): SatirNumarasi[] {
  const nolar: SatirNumarasi[] = [];
  for (const y of m.oz.matchAll(SATIRDAKI_NUMARA)) {
    const ardi = m.t.slice(y.index + y[0].length, y.index + y[0].length + 24);
    if (ADIN_SAYISI.test(ardi) || SIRALI_AD.test(ardi)) continue;
    const k = capalar[ilkIndeks(capalar, y.index) - 1];
    const yalin = !(k?.ciplak === true && /^\.?[^\S\n]{0,3}$/.test(m.t.slice(k.son, y.index))) && !SAYIDAN_SONRA.test(m.t.slice(Math.max(0, y.index - 12), y.index));
    nolar.push({ bas: y.index, no: Number(y[1]), geri: yalin, ileri: yalin, ad: yalin && SIRA_ISTEYEN.test(ardi) });
  }
  for (const [yon, adim, dizi] of [["geri", -1, nolar], ["ileri", 1, [...nolar].reverse()]] as const) {
    let listede = new Set<number>();
    for (const [i, y] of dizi.entries()) {
      const x = dizi[i - 1] ?? y;
      if (m.oz.slice(Math.min(x.bas, y.bas), Math.max(x.bas, y.bas)).includes("\n")) listede = new Set();
      y[yon] ||= listede.has(y.no + adim);
      if (y[yon]) listede.add(y.no);
    }
  }
  return nolar;
}
/** `bas`–`son` arasında `no` yazılı mı: "liste" liste numarası olarak, "belirsiz" madde de olabilecek, "ad" sıra sayısı da olabilecek biçimde. */
type Komsu = "liste" | "belirsiz" | "ad" | null;
function komsuNumara(m: Metin, bas: number, son: number, no: number, yon: "geri" | "ileri"): Komsu {
  let sonuc: Komsu = null;
  for (let i = ilkIndeks(m.numaralar, bas); i < m.numaralar.length && m.numaralar[i]!.bas < son; i++) {
    const y = m.numaralar[i]!;
    if (y.no !== no) continue;
    if (y.ad) sonuc ??= "ad";
    else if (y[yon]) return "liste";
    else sonuc = "belirsiz";
  }
  return sonuc;
}
/** Aynı satırda `s`den önceki ("Dayanak: 1. TMK m. 1, 2. Zamanaşımı") ve sonraki ("TMK m. 1, 2. Zamanaşımı, 3. Görev") numara yazılı mı? `bas`: `s`nin ait göründüğü atfın başı. */
const oncekiNumara = (m: Metin, bas: number, s: MaddeOgesi): Komsu => komsuNumara(m, bas - satirBasi(m, bas).length, bas, s.sayi - 1, "geri");
const sonrakiNumara = (m: Metin, s: MaddeOgesi): Komsu => komsuNumara(m, s.son, s.son + m.oz.slice(s.son, s.son + 200).split("\n", 1)[0]!.length, s.sayi + 1, "ileri");
/** `bas`ta başlayan atfa ait görünen `s` liste numarası da olabilir: komşu numara yazılı ya da satır numarayla başlıyor. */
const numaraOlabilir = (m: Metin, bas: number, s: MaddeOgesi): boolean => oncekiNumara(m, bas, s) !== null || sonrakiNumara(m, s) === "liste" || (s.sayi <= 9 && NUMARALI_BASI.test(satirBasi(m, bas)));
/** Açılan tırnak yeni kalemin başı olabilir ("TBK m. 49, [2.] "Zarar""); artan listede numara yoksa cümlenin başıdır ("m. 49, [50.] "Zarar" kavramı"). */
const tirnakliKalem = (m: Metin, onceki: MaddeOgesi, s: MaddeOgesi): boolean =>
  m.t[s.son - 1] === "." && /^[^\S\n]{1,3}["“«]\p{L}/u.test(m.oz.slice(s.son, s.son + 6)) && (s.sayi <= onceki.sayi || numaraOlabilir(m, onceki.bas, s));
/** Noktayla biten `s` cümlenin sonundaki madde mi ("m. 4, 5, 6. Bunlar …"), sıra sayısı mı ("m. 2, 4. H.D.", "TMK m. 1, 2. Zamanaşımı, 3. Görev")? Kuşkuda madde sayılmaz. */
function cumleSonunda(m: Metin, onceki: MaddeOgesi, s: MaddeOgesi, ardi: string): boolean {
  const sonra = m.oz.slice(s.son, s.son + 200).split("\n", 1)[0]!;
  if (TARIHLE_BASLAR.test(sonra)) return true;
  const x = BUYUK_SOZ.exec(sonra);
  if (x === null || kanunlaBaslar(sonra) || SIRA_ISTEYEN.test(ardi.slice(x[0].length)) || /^[^\S\n]{1,3}(?:anayasa|t\.?c)(?!\p{L})/u.test(ardi) || BIRIM.test(ardi)) return false;
  if (s.sayi <= RASTLANTI_SINIRI && SAYILABILIR.test(ardi)) return false; // "1, 2. Sanık": ikinci sanık
  const kendi = KENDI_MADDESI.exec(sonra);
  if (kendi !== null && kanunlaBiter(kendi[1]!)) return false;
  // Önceki numara yazılıysa liste numarası olduğu kesin olmasa da ("1. Görev, 2. esas TBK 49, 3. TMK m. 2, [4.] Zamanaşımı") sayı bağlanmaz
  return !numaraOlabilir(m, onceki.bas, s);
}

/**
 * Açık listenin son sayısı `s`, ardından (`ardi`) düz söz ya da açılan ayraç gelirken madde midir ("m. 5 ve 6 işleme şartlarını düzenler", "m. 2, 7 (kanal adları)")? Miktar da olabilir ("m. 18 ve 30 işçi").
 * Noktayla bitiyorsa `cumleSonunda`ya bakılır. Sayı öncekini izlemiyorsa ancak ardındaki söz sayılmayan bir sözse maddedir: sayılabilir adların hepsi yazılamaz ("m. 18 ve 30 traktör"), listeyi "ve" ile kapatması
 * da kanıt değildir ("m. 5, 6 ve 20 Kurul kararı"). Bu, gerçek metinde (20.009 karar, depodaki ajan yazısı) birkaç doğru atfı sayaca bırakır.
 */
function duzSozdenOnceMadde(m: Metin, onceki: MaddeOgesi, s: MaddeOgesi, ardi: string, ayrac: string): boolean {
  const izliyor = s.sayi === onceki.sayi + 1;
  if (s.sayi <= onceki.sayi || /[;–-]/.test(ayrac) || (!izliyor && TABLO_NUMARALARI.has(String(s.sayi)))) return false;
  const sayilanda = izliyor && s.sayi > RASTLANTI_SINIRI;
  if (/^[^\S\n]{1,3}\(/.test(ardi)) {
    const aciklama = ACIKLAMA.exec(m.t.slice(s.son, s.son + 130))?.[0].length ?? ardi.length;
    const sonra = m.t.slice(s.son + aciklama, s.son + aciklama + 80);
    if (SAYI_YAZIYLA.test(ardi)) return false;
    return MADDE_GIBI_BITIS.test(sonra) || (!BIRIM.test(sonra) && !OLCU.test(sonra) && (sayilanda || !(SAYILABILIR.test(sonra) || SIFATLI_AD.test(sonra))));
  }
  if (m.t[s.son - 1] === ".") return cumleSonunda(m, onceki, s, ardi);
  if (!/^[^\S\n]{1,3}\p{L}/u.test(ardi) || OLCU.test(ardi) || /nc[iu]$/.test(m.t.slice(s.bas, s.son))) return false; // "4 üncü Hukuk Dairesi"
  if (SAYILABILIR.test(ardi)) return sayilanda;
  return SAYILMAYAN.test(ardi) || (izliyor && (sayilanda || !SIFATLI_AD.test(ardi)));
}
/** "İİK mükerrer 89/1. madde haciz ihbarnamesi": mükerrer olan madde değil, ihbarnamedir. */
const IHBARNAME = new RegExp(`^\\.?${B}{0,3}(?:madde\\p{L}{0,4}${B}{1,3})?(?:(?:${SIRA_ALTERNATIFLERI})${B}{1,3})?(?:haciz${B}{1,3})?ihbarname`, "u");
/**
 * Kısaltmadan sonra "madde" yazmadan gelen önekli sayı miktar da olabilir, önek sıfattır: "TBK mükerrer 1. satış", "VUK geçici 6 ve 7 işçi", "İİK mükerrer 89/1 haciz ihbarnamesi". `dusen`: listenin dışında kalan
 * sonraki sayı.
 */
function onekSifatOlabilir(m: Metin, ilk: MaddeOgesi, dusen: MaddeOgesi | undefined): boolean {
  if (IHBARNAME.test(m.t.slice(ilk.son, ilk.son + 60))) return ilk.onek !== "";
  if (ilk.onek === "" || (ilk.bolu && !ilk.onek.startsWith("mükerrer"))) return false;
  const ardi = m.t.slice(ilk.son, ilk.son + 24);
  if (!MADDE_GIBI_BITIS.test(ardi) && !SAYILMAYAN.test(ardi) && !/^[»›]/.test(ardi)) return true;
  return !ilk.bolu && dusen !== undefined && ilk.sayi <= RASTLANTI_SINIRI && (dusen.sayi === ilk.sayi + 1 || SAYILABILIR.test(m.t.slice(dusen.son, dusen.son + 24)));
}
/** Madde ifadesinin hemen ardındaki "2. fıkrası" ve "f. 2" (aynı cümlede). */
const SONRAKI_FIKRA = new RegExp(`^(?:${B}|[,()]){0,5}(\\d{1,9})\\.?${B}{0,3}fikra`);
const SONRAKI_F = new RegExp(`^(?:${B}|[,/(]){0,4}(?:fikra|fik|fk|f)(?:\\.|${B})${B}{0,2}(\\d{1,9})(?!\\p{N}|\\.?${B}{0,2}[/.]?\\p{N})`, "u");
const ROMA_SIRALARI: ReadonlyMap<string, number> = new Map(
  Array.from({ length: 99 }, (_, i) => {
    const n = i + 1;
    const onlar = ["", "x", "xx", "xxx", "xl", "l", "lx", "lxx", "lxxx", "xc"][Math.floor(n / 10)]!;
    const birler = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"][n % 10]!;
    return [`${onlar}${birler}`, n] as const;
  }),
);
/** «N nci», «(2) numaralı», «ikinci», «II.»: sıra sayısının `SONRAKI_FIKRA`nın okumadığı yazımları. */
const SIRA_YAZIMI = `(?:(?<ekli>\\d{1,2})${B}?${KESME}?${B}?(?:i?nci|u?ncu)|\\(?(?<numarali>\\d{1,2})\\)?${B}{1,3}(?:numarali|nolu|no${KESME}?lu)|(?<sozcuk>${SIRA_ALTERNATIFLERI})|(?<roma>[ivx]{1,7})${B}?\\.)`;
const SOZLU_FIKRA = new RegExp(`^(?:${B}|[,()]){0,5}?${SIRA_YAZIMI}${B}{1,3}fikra(?!l)`, "u");
/**
 * Aynı maddeye ait sözün bittiği yer: başka bir madde, kanun ya da düzenleme anılır ya da cümle biter (rakamdan ve Roma rakamından sonraki nokta sıra noktasıdır). «Aynı maddenin» sınır değildir.
 */
const SOZUN_SINIRI = new RegExp(
  `\\d{1,4}(?:/[a-z\\d]{1,3})?(?:${B}?${KESME}?${B}?(?:i?nci|u?ncu))?\\.?${B}{0,3}madde|(?<!\\p{L})(?:madde|mad|md|m)\\.?${B}{0,3}\\d|(?:${SIRA_ALTERNATIFLERI})${B}{1,3}madde` +
    `|sayili|(?<!\\p{L})(?:kanun|yasa)(?:u|un|unun|una|unda|undan)?(?!\\p{L})|yonetmeli|teblig(?!at)|(?<!\\d)(?<!(?<!\\p{L})[ivx]{1,4})[.!?]|\\n`,
  "u",
);
/** Numaralı bir fıkra anışının sırası: «3.», «3 üncü», «(3) numaralı», «üçüncü», «III.», «son», «ek». Sayısız «fıkra» («bu fıkra», «anılan fıkrada») anış değildir. */
const ANILAN_SIRA = `(?<![\\p{L}\\d])(?:\\d{1,2}\\)?(?:${B}?${KESME}?${B}?(?:i?nci|u?ncu)(?!\\p{L})|${B}{1,3}(?:numarali|nolu|no${KESME}?lu))?\\.?|(?:${SIRA_ALTERNATIFLERI}|son|ek)(?!\\p{L})|[ivx]{1,7}\\.)`;
/** Fıkradan önceki sıralar listesi («dördüncü ve beşinci fıkraları»); 1. grup listedir. */
const FIKRA_LISTESI = `((?:${ANILAN_SIRA}${B}{0,3}(?:(?:,|-|ve(?!\\p{L})|veya|ile)${B}{0,3}\\(?){0,1}){1,6})${B}{0,3}fikra`;
const NUMARALI_FIKRA = new RegExp(FIKRA_LISTESI, "gu");
/** Kısa «N/M» yazımıyla yalnız BİTİŞİK fıkra anışı çelişir: arada ancak ek, noktalama, «maddesi», bent sözü ya da bağlaç bulunabilir. Her sözün sınırı vardır ve yineleme sınırlıdır: geri izleme katlanmaz. */
const BITISIK_FIKRA = new RegExp(
  `^(?:${B}|[,;.()&]|${KESME}\\p{L}{1,6}(?!\\p{L})|(?<!\\p{L})(?:ve|veya|ile|ayni|madde\\p{L}{0,8})(?!\\p{L})|(?<!\\p{L})[a-z]\\)|(?<!\\p{L})(?:alt${B}{1,3})?ben[dt]\\p{L}{0,8}(?!\\p{L})){0,24}?${FIKRA_LISTESI}`,
  "u",
);
const SIRA_OGESI = new RegExp(ANILAN_SIRA, "gu");

/** Listedeki sıralardan biri `n`den farklı mı («son» ve «ek» her zaman farklıdır). */
function farkliSira(liste: string, n: number): boolean {
  return [...liste.matchAll(SIRA_OGESI)].some(([x]) => {
    const rakam = /^\d{1,2}/.exec(x)?.[0];
    const no = rakam !== undefined ? Number(rakam) : (SIRALAR.get(x.replace(/\s+/g, "")) ?? ROMA_SIRALARI.get(x.replace(/\.$/, "")));
    return no !== n;
  });
}

/** Madde sözünün kalanı (`son`dan sınıra kadar). */
function sozunKalani(t: string, son: number): string {
  const kalan = t.slice(son, son + 160);
  const sinir = SOZUN_SINIRI.exec(kalan);
  return sinir === null ? kalan : kalan.slice(0, sinir.index);
}

/** Yazıyla ya da ekli yazılmış TEK fıkra: sayısı ve metindeki uzunluğu; çoklu, aralık ya da 1–99 dışı ise `null`. */
function sozluFikra(pencere: string): { no: number; uzunluk: number } | null {
  const x = SOZLU_FIKRA.exec(pencere);
  if (x === null) return null;
  const g = x.groups as Record<string, string | undefined>;
  const no = g.roma !== undefined ? ROMA_SIRALARI.get(g.roma) : g.sozcuk !== undefined ? SIRALAR.get(g.sozcuk.replace(/\s+/g, "")) : Number(g.ekli ?? g.numarali);
  return no !== undefined && fikraGecerli(no) ? { no, uzunluk: x[0].length } : null;
}

/**
 * Madde atfının hemen ardında (aynı cümlede, ≤ 25 karakter, başka bir "madde" araya girmeden) "fıkra" sözcüğü geçiyor ama geçerli bir fıkra sayısı yakalanamadıysa
 * ("ikinci fıkrası", "2 nci fıkrası", "son fıkrası", "(2) numaralı fıkrası", "1. ve 2. fıkraları", "(1) ve (2). fıkraları", "II. fıkrası", "9999999999. fıkrası"): fıkra anılıyor ama 1–99 sayısına ÇÖZÜLEMİYOR
 * demektir. Sözcükle yazılmış sıra sayıları çözülmeye çalışılmaz; yalnız işaretlenir.
 *
 * Cümle sonu: `.;!?` ve satır sonu, AMA rakamdan (Roma rakamından, ayraçlı rakamdan) hemen sonraki nokta (en çok 3 boşlukla: "1000 . fıkrası") sıra noktasıdır ("1. ve 2. fıkraları", "2.-3. fıkraları")
 * ve cümleyi bitirmez (`CUMLE_SONU` ile aynı kural). Harften sonraki nokta ("uyarınca. Bu fıkra …") cümleyi bitirir. İki dal ayrıktır (`.` yalnız ikinci dalda ve yalnız
 * rakamdan sonra), bu yüzden geri izleme doğrusaldır; pencere zaten ≤ 25 karakterdir.
 */
const FIKRA_ANISI = /^[\s,()]{0,5}(?:(?!madde)(?:[^.;!?\n]|(?<=(?:\d\)?|(?<!\p{L})[ivx]{1,4})\s{0,3})\.)){0,25}?fikra/u;
/** "f.II", "fk. II": Roma rakamıyla fıkra; çözülmez, işaretlenir ("49/II" gibi). */
const ROMA_FIKRA = new RegExp(`^(?:${B}|[,/(]){0,4}(?:fikra|fik|fk|f)(?:\\.|${B})${B}{0,2}[ivx]{1,4}(?![\\p{L}\\p{N}])`, "u");
/**
 * Maddenin fıkra, bent ve cümle kuyruğundan bir parça: birim (grup 1: "fıkrasının", "alt bendi", "f. 2", "bent f"), sıra ("2.", "(a)", "1/b", "üçüncü", "son") ya da bağlaç. Eğik çizgiden
 * sonra rakam gelen sayı sıra değildir: "62. maddesi, 53/1 fıkrası" yeni bir maddedir.
 */
const KUYRUK_PARCASI = new RegExp(
  `${B}{0,3}(?:((?:alt${B}{0,3})?(?:cumle${CUMLE_NO}|bent${B}{1,2}\\(?[a-z]\\)?(?![\\p{L}\\p{N}])|(?:fikra|bend|bent|cumle|paragraf)\\p{L}{0,12})|(?:f|fk|fik|b|bd|c|cum)(?:\\.${B}{0,2}|${B}{1,2})\\(?(?:\\d{1,2}|[a-z])\\)?(?![\\p{L}\\p{N}]))` +
    `|\\(?(?:\\d{1,2}(?!\\p{N}|\\.\\p{N}|${B}?/${B}?\\p{N})(?:${B}?[-/.]?${B}?\\(?[a-z](?!\\p{L}))?|(?!m(?:\\.|${B})${B}{0,3}\\d)[a-z](?!\\p{L})(?:[-/.]?\\(?(?:\\d{1,2}|[a-z])(?![\\p{L}\\p{N}]))?|(?:${SIRA_ALTERNATIFLERI}|son|ilk|iki|uc|dort|bes|alti|yedi|sekiz|dokuz)(?!\\p{L}))\\)?(?:\\.|${B}?${KESME}?${B}?(?:i?nci|u?ncu)(?!\\p{L}))?` +
    `|[,–-]|(?:ve|veya|ya|da|ile|ila|numarali|nolu|no${KESME}lu|sayili)(?!\\p{L}))`,
  "uy",
);
/** Bir birime varmadan en çok bu kadar kuyruk parçası okunur ("(a), (b), (c) … bentleri"). */
const KUYRUK_AZAMI = 24;
const MUKERRER_SONRASI = /^\s{0,3}mukerrer/;
/** Sayıdan sonra yazılmış önek: "257 nci [mükerrer] maddesi", "m. 257 [mükerrer]". */
const SONDAKI_MUKERRER = new RegExp(`^${B}{1,3}(?:mukerrer(?!\\p{L})|muk(?:\\.|(?=${B})))`, "u");
/** "3. [geçici] maddesi", "4 üncü [ek] maddesi". Sıra eki olmayan sayı maddelerin adedidir ("2 geçici madde eklendi"); "m. 5. Geçici Madde 6"da önek yeni maddenindir. */
const SONDAKI_GECICI = new RegExp(`^${B}{1,3}(?:gecici|muvakkat|ek)(?=${B}{1,3}madde(?!${B}{0,3}[.:]?${B}{0,3}\\d))`, "u");
/** Sayıdan sonra ayraçta yazılmış önek: "m. 3 (geçici)", "298 (mük.)". Grup 1: önek. */
const AYRACLI_ONEK = new RegExp(`^${B}{0,3}\\(${B}?(gecici|muvakkat|mukerrer|muk|ek)\\.?(?:${B}{1,3}madde(?:si)?)?${B}?\\)`, "u");
/** Maddenin önekinden sonra cümle ya da atıf sürer: "m. 3 (geçici)[.]", "m. 3 (geçici) [uyarınca]". */
const AYRACLI_ONEK_ARDI = new RegExp(`^(?:${B}{0,3}(?:$|\\n|[^\\p{L}\\p{N}\\s])|${B}{1,3}(?:madde|${ATIF_SOZU}|uygulan|(?:ve|veya|ya da|ile|ila)(?!\\p{L})))`, "u");
/** Ayraçtaki söz ardındaki adı niteliyor, madde düzdür: "HMK m. 389 [(geçici) hukuki koruma]", "4857 sayılı Kanun m. 7 [(geçici) iş ilişkisi]", "m. 53 [(ek) cümle]". */
const NITELENEN_AD = new RegExp(
  `^(?:(?:gecici|muvakkat)${B}{1,3}(?:hukuki${B}{1,3}(?:koruma|himaye)|ihtiyati|koruma|tedbir|muhlet|is${B}{1,3}(?:goremez|iliski)|isci|vergi|teminat|kabul|odeme|rehin|aciz|gorev|barinma)|` +
    `(?:mukerrer|muk)${B}{1,3}(?:sigorta|haciz|odeme|tahsil|vergi|ceza|dava|takip|kayit|tescil|satis)|ek${B}{1,3}(?:cumle|fikra|ben[dt]|paragraf|sure|odeme|tazminat))`,
  "u",
);
/**
 * Ayraçtaki öneki maddeye verir, ayracın uzunluğunu döner. Birden çok maddede önekin hangilerinin olduğu, "(ek)"in önek mi "eklenmiş" mi olduğu ve ardında tanınmayan bir söz varken önekin maddenin mi sözün mü olduğu
 * ("VUK m. 298 (mükerrer) enflasyon düzeltmesi") belli değildir: bağlanmaz, sayılır.
 */
function ayractakiOnek(m: Metin, ogeler: readonly MaddeOgesi[], son: number): number {
  const x = AYRACLI_ONEK.exec(m.t.slice(son, son + 30));
  if (x === null || (!x[1]!.startsWith("muk") && ogeler.some((o) => o.sayi > EN_BUYUK_ONEKLI))) return 0;
  const ardi = m.t.slice(son + x[0].length, son + x[0].length + 24);
  if (NITELENEN_AD.test(x[1]! + ardi)) return 0;
  if (ogeler.length === 1 && x[1] !== "ek" && AYRACLI_ONEK_ARDI.test(ardi)) onekVer(ogeler[0]!, x[1]!);
  else for (const o of ogeler) if (o.onek === "") o.ozel ??= x[1]!;
  return x[0].length;
}
/** Hiçbir kanunun bu kadar ek ya da geçici maddesi yok: "geçici 7. ve 547. maddeleri"nde 547 düz maddedir. */
const EN_BUYUK_ONEKLI = 300;
/** Kendi sıra eki olan sayı: "3.", "3 üncü". */
const siraEkli = (m: Metin, o: MaddeOgesi): boolean => /(?:\.|nc[iu])$/.test(m.t.slice(o.bas, o.son));

/** Öneğin kanonik adı ("gecici ", "gec. ", "ek-" → "geçici", "ek"); bilinmeyen ikilide ("mükerrer ek") `null`. */
const onekAdi = (yazim: string): string | null => maddeNoCoz(`${yazim.replace("-", " ").trim()} 1`)?.onek ?? null;
/** Maddeye yanında yazan öneki verir. Önek bilinmiyorsa ya da maddenin zaten bir öneki varsa madde bağlanmaz, sayılır. */
function onekVer(o: MaddeOgesi, yazim: string): void {
  const onek = o.onek === "" ? onekAdi(yazim) : null;
  const no = maddeNoCoz(o.madde);
  if (onek === null || no === null) o.ozel ??= yazim.trim();
  else [o.onek, o.madde] = [onek, maddeNoYaz({ ...no, onek })];
}
/**
 * Listede önekli maddeden sonra gelen öneksiz sayılar. Önek onların da olabilir ("geçici 3 ve 4. maddeleri"), olmayabilir de ("geçici 3. ve 4. maddeleri", "mükerrer 257 ve 353. maddeleri"). Yalnız belliyse yayılır: aralıkta;
 * önekle başlayıp "maddeleri" ile kapanan (`cogul`) listede, sıra eki olmayan sayının ardışığında; aynı numaranın harflerinde ("mükerrer 20/A ve 20/B"). Öbürleri ne önekli ne düz madde sayılır: bağlanmaz, sayılır.
 */
function onekleriYay(m: Metin, ogeler: readonly MaddeOgesi[], cogul: boolean): void {
  let suren = ogeler[0]!.onek;
  let belli = cogul && suren !== "";
  for (let i = 1; i < ogeler.length; i++) {
    const [a, o] = [ogeler[i - 1]!, ogeler[i]!];
    if (o.onek !== "") {
      belli &&= suren !== "";
      suren = o.onek;
      continue;
    }
    if (suren === "" || o.ozel !== null) continue;
    if (o.sayi > EN_BUYUK_ONEKLI && suren !== "mükerrer") {
      suren = "";
      continue;
    }
    const aralik = suren !== "mükerrer" && /^[^\d,;]{0,4}[-–]|ila/.test(m.t.slice(a.son, o.bas));
    const ardisik = suren !== "mükerrer" && o.sayi === a.sayi + 1 && !siraEkli(m, a);
    const harfi = o.sayi === a.sayi && a.madde.includes("/") && o.madde.includes("/");
    if (a.ozel === null && (aralik || (belli && (ardisik || harfi)))) onekVer(o, `${suren} `);
    else o.ozel = `${suren}?`;
  }
}

const fikraGecerli = (n: number): boolean => n >= 1 && n <= 99;
/** "266/278/281": `MADDE_OGESI`nin okuduğu "266/278"den sonra yine sayı. Maddelerin eğik çizgiyle ayrılmış dizisi olabilir; hangisinin fıkra olduğu yazımdan anlaşılmaz. */
const BOLU_DIZISI = /^(?:[^\S\n]{0,2}\/[^\S\n]{0,2}\d{1,9}(?!\p{N})){1,9}\.?/u;
/** Fıkranın kuyruğu rakamla başlıyor: "43/1-2", "18/A-11-13" (iki fıkra; alt bent değil). */
const COKLU_FIKRA = /^[^\S\n]?[-/.][^\S\n]?\(?\d/;

/** Avrupa Birliği direktifi ve tüzüğü: "95/46/EC", "95/46/AT", "2016/679/AB". */
const DIREKTIF_NUMARASI = /^\d{1,4}\/\d{1,4}\/(?:ec|eec|at|aet|ab|eu)(?!\p{L})/u;

function maddeOgesiOku(m: Metin, i: number): MaddeOgesi | null {
  const x = burada(MADDE_OGESI, m.t, i);
  if (x === null || burada(TARIH_YAZIMI, m.t, i) !== null || DIREKTIF_NUMARASI.test(m.t.slice(i, i + 16)) || burada(SAYILISIZ_BURADA, m.t, i) !== null) return null;
  const g = x.groups as Record<string, string | undefined>;
  const dizi = BOLU_DIZISI.exec(m.t.slice(i + x[0].length, i + x[0].length + 120))?.[0] ?? "";
  const son = i + x[0].length + dizi.length;
  const sayi = Number(g.sayi);
  const tireli = g.harfOnu === "-";
  const fikraNo = g.fikra ?? g.ayracliFikra;
  const onek = g.on === undefined ? "" : onekAdi(g.on);
  if (sayi < 1 || (g.cumle !== undefined && g.cumleNo === undefined && [fikraNo, g.acikFikra, g.sonRoma, g.tireliSon, g.harf].every((x) => x === undefined))) return null; // "2. cümle" madde değildir; "49 cümle 2" ve "49-son cümle" maddedir
  const oge: MaddeOgesi = {
    bas: i,
    son,
    sayi,
    madde: maddeNoYaz({ onek: onek ?? "", sayi: String(sayi), harf: "" }),
    onek: onek ?? "",
    ozel: onek === null ? g.on!.trim() : dizi !== "" ? m.t.slice(i, son) : null,
    fikra: null,
    gecersizFikra: false,
    bolu: fikraNo !== undefined || g.sonRoma !== undefined || g.ayracliBent !== undefined || (g.harf !== undefined && !tireli),
    tireli: tireli || g.tireliSon !== undefined,
    bentli: (g.bent ?? "") !== "",
  };
  let fikraYazisi = g.acikFikra ?? fikraNo;
  if (g.sonRoma !== undefined || g.tireliSon !== undefined) oge.gecersizFikra = true;
  if (g.harf !== undefined) {
    const harf = m.oz[i + (g.on?.length ?? 0) + g.sayi!.length + g.harfOnu!.length]!;
    if (/[IVX]/.test(harf)) oge.gecersizFikra = true; // Roma rakamıyla fıkra: "89/I"
    else if (g.harfZinciri !== undefined) {
      // "125/D-l": harfli maddenin ardından fıkra (rakam) gelir; harf geliyorsa ilki de benttir, madde 125'tir
    } else if (/\p{Lu}/u.test(harf)) {
      const no = maddeNoCoz(`${sayi}/${harf}`);
      if (no === null) oge.ozel = `${sayi}/${harf}`; // "8/Â": madde harfi değildir; madde 8 sanılmamalı
      else {
        oge.madde = maddeNoYaz({ ...no, onek: oge.onek });
        fikraYazisi = COKLU_FIKRA.test(g.harfBendi ?? "") ? "0" : g.harfSonrasi; // "18/A-11-13" iki fıkradır
      }
    }
  }
  if (fikraYazisi !== undefined) {
    const n = Number(fikraYazisi);
    // "5/100" fıkra olamaz; "43/1-2" iki fıkradır ("43/1-2. cümle" değil: orada 2 cümle numarasıdır)
    if (!fikraGecerli(n) || (g.cumle === undefined && COKLU_FIKRA.test(g.bent ?? ""))) oge.gecersizFikra = true;
    else oge.fikra = n;
  }
  return oge;
}

/** Komşu liste numarası en çok bu kadar uzakta aranır. */
const NUMARA_UZAKLIGI = 1000;
/** ")"den sonra metin, paragraf ya da cümle bitiyor: numaranın adlandırdığı bir şey yok. */
const AYRACTAN_SONRA_BITTI = /^[^\S\n]{0,3}(?:$|[.,;:!?…)]|\n(?:\s|$))/;
/**
 * Sayının (`s`) ardındaki ")": "(TBK m. 49, 50)"de atfın ayracını kapatır (null), "1) TMK m. 1, 2) TBK m. 49"da liste numarasının işaretidir ("liste"). İki ölçüte bakılır: ayraç aynı paragrafta açılmış mı,
 * önceki ya da sonraki numara yazılı mı? Ayrışıyorlarsa ya da ayraçtan sonra cümle bitiyorsa ("(bkz. 1) TMK m. 1, 2) HMK m. 2, 3).") hangisi olduğu belli değildir ("belirsiz").
 */
function ayracliNumara(m: Metin, s: MaddeOgesi): "liste" | "belirsiz" | null {
  const x = s.bolu ? null : /^[^\S\n]?\)/.exec(m.t.slice(s.son, s.son + 2));
  if (x === null) return null;
  const ayrac = s.son + x[0].length - 1;
  const sira = ilkIndeks(m.essiz, ayrac);
  const essiz = m.essiz[sira]?.bas === ayrac;
  /** `j`deki ")" aynı paragrafta `no`nun işareti mi: "2)", "2.)"? */
  const numara = (j: number, no: string): boolean => {
    const bas = (m.t[j - 1] === "." ? j - 1 : j) - no.length;
    return Math.abs(j - ayrac) <= NUMARA_UZAKLIGI && m.t.startsWith(no, bas) && !/[\p{L}\p{N}.,/-]/u.test(m.t[bas - 1] ?? "") && !PARAGRAF_SONU.test(m.t.slice(Math.min(j, ayrac), Math.max(j, ayrac)));
  };
  if (m.essiz.slice(Math.max(0, sira - 3), sira).some(({ bas }) => numara(bas, String(s.sayi - 1))) || m.essiz.slice(essiz ? sira + 1 : sira, sira + 4).some(({ bas }) => numara(bas, String(s.sayi + 1)))) return essiz && !AYRACTAN_SONRA_BITTI.test(m.t.slice(ayrac + 1, ayrac + 12)) ? "liste" : "belirsiz";
  if (!essiz || (MADDE_GIBI_BITIS.test(m.t.slice(ayrac + 1, ayrac + 25)) && !/^[^\S\n]{0,3}(?:\p{Lu}|["“«]|madde[^\S\n]{0,2}\d)/u.test(m.oz.slice(ayrac + 1, ayrac + 15)))) return null; // "49 ve 50) uyarınca": açılan ayraç kesilmiş
  return s.sayi <= 9 && NUMARALI_BASI.test(satirBasi(m, s.bas)) ? "liste" : "belirsiz";
}

/**
 * Sayının (`s`) ardındaki tire "1- TMK m. 1, 2- TBK m. 49"da liste numarasının işaretidir ("liste"); "TMK m. 1, 2 - TBK m. 49"da iki atfın arasıdır, "m. 5, 6 - işleme şartları"nda açıklama (null). Liste
 * 1'den başlar: önceki numara da böyle yazılmışsa sayı liste numarasıdır. Yalnız sonraki numara yazılıysa, satır numarayla başlıyorsa ya da arada ayraç açılmışsa hangisi olduğu belli değildir ("belirsiz").
 */
function tireliNumara(m: Metin, s: MaddeOgesi): "liste" | "belirsiz" | null {
  const sira = ilkIndeks(m.tireliler, s.bas);
  const x = m.tireliler[sira];
  if (s.bolu || x?.bas !== s.bas) return null;
  /** `a` ile `b` aynı paragrafta ve yakın mı; öyleyse aralarındaki metin. */
  const arasi = (a: number, b: number): string | null => {
    const ara = b - a <= NUMARA_UZAKLIGI ? m.t.slice(a, b) : "\n\n";
    return PARAGRAF_SONU.test(ara) ? null : ara;
  };
  const oncekiler = m.tireliler.slice(Math.max(0, sira - 4), sira).filter(({ no }) => no === s.sayi - 1);
  const ara = oncekiler.length === 0 ? null : arasi(oncekiler[oncekiler.length - 1]!.bas, s.bas);
  if (ara !== null) return s.sayi <= 9 && ara.split("(").length <= ara.split(")").length ? "liste" : "belirsiz";
  if (s.sayi > 9) return null; // "TBK m. 49, 50- Zarar, 51- Tazminat"
  // Satır başındaki "1-" "·" olmuştur, kaç olduğu bilinmez
  if (NUMARALI_BASI.test(satirBasi(m, s.bas))) return x.kanunlu && s.sayi === 2 ? "liste" : x.kanunlu || s.sayi === 2 ? "belirsiz" : null;
  return m.tireliler.slice(sira + 1, sira + 5).some(({ bas, no }) => no === s.sayi + 1 && arasi(s.bas, bas) !== null) ? "belirsiz" : null;
}

/**
 * `i`de başlayan madde listesi. `kapali`: ardından "madde(leri)" gelecek (her sayı maddedir). Açık listede ("m. 347 ve 350", "CMK 231, 232") ikinci ve sonraki sayılar ancak madde gibi
 * duruyorsa alınır. "53-1" aralık değildir: tireden sonraki sayı küçükse fıkra yazımıdır (madde kalır, fıkra işaretlenir). "N/F"den sonraki tek haneli sayı bitişikse, ardışıksa ya da
 * harf taşıyorsa ("53/1,3", "713/4 ve 5", "86/2, 3-d") aynı maddenin fıkrasıdır; ayrı madde sayılmaz (gerçek kararlarda böyle kullanılır; ayrı maddeler boşlukla yazılır: "157/1, 62").
 * Liste fıkra saymaya başladıysa artan tek haneli sayı da fıkradır ("109/2, 3-b, 5"). Bitişik tire ve "ila" aralıktır: ikinci uç ardındaki söze bakılmadan alınır ("m. 49-51 haksız fiil").
 * `dusen`: açık listede madde gibi durmadığı için alınmayan son sayı. `sinir`: liste bu konuma varmadan biter ("6. ve 6100 sayılı Kanun'un 190. maddeleri"nde 6100).
 */
function maddeListesiOku(m: Metin, i: number, kapali: boolean, sinir = Number.POSITIVE_INFINITY): { ogeler: MaddeOgesi[]; son: number; dusen?: MaddeOgesi } | null {
  const ilk = maddeOgesiOku(m, i);
  if (ilk === null) return null;
  const ogeler = [ilk];
  let son = ilk.son;
  let sonFikra = ilk.fikra;
  let fikraSayiyor = false;
  for (;;) {
    const a = burada(AYRAC, m.t, son);
    if (a === null || son + a[0].length >= sinir) break;
    const s = maddeOgesiOku(m, son + a[0].length);
    const onceki = ogeler[ogeler.length - 1]!;
    if (s === null) {
      const uc = a[1] === undefined || onceki.bolu ? null : ISARETLI_UC.exec(m.t.slice(son + a[0].length, son + a[0].length + 16));
      if (uc !== null && !ARALIK_OLCUSU.test(m.t.slice(son + a[0].length + uc[0].length, son + a[0].length + uc[0].length + 20))) onceki.aralikSonu = Number(uc[1]);
      break;
    }
    const numara = kapali ? null : (ayracliNumara(m, s) ?? tireliNumara(m, s));
    if (numara === "liste") break;
    if (numara === "belirsiz") return { ogeler, son, dusen: s };
    if (a[1] !== undefined && s.sayi <= onceki.sayi) {
      if (onceki.fikra !== null || onceki.ozel !== null) break;
      onceki.gecersizFikra = true;
      son = s.son;
      continue;
    }
    if (onceki.bolu && a[1] === undefined && s.onek === "" && s.ozel === null && !s.bolu && s.sayi <= 9 && (a[0] === "," || s.tireli || (sonFikra !== null && (fikraSayiyor ? s.sayi > sonFikra : s.sayi === sonFikra + 1)))) {
      if (!onceki.bentli) {
        onceki.fikra = null;
        onceki.gecersizFikra = true;
      }
      sonFikra = s.sayi;
      fikraSayiyor = true;
      son = s.son;
      continue;
    }
    if (!kapali) {
      if (/^ek[^\S\n]{1,3}\d/.test(m.t.slice(s.bas, s.bas + 6))) s.ozel = "ek"; // "TBK m. 49, Ek 1": dilekçenin eki de olabilir
      const ardi = m.t.slice(s.son, s.son + 80);
      const soz = sayininSozu(m, s.son);
      const kuskulu = soz === "birim" && m.t[s.son - 1] === "." && BUYUK_SOZ.test(m.oz.slice(s.son, s.son + 5)); // "50. Karar bozulmalıdır": sessiz düşmez, sayılır
      if (s.sayi >= 1900 || (soz !== null && !kuskulu) || (!s.bolu && MIKTAR.test(ardi))) break;
      if (!s.bolu && !/^[-–]$|ila/.test(a[0]) && (ESIK.test(ardi) || SINIR.test(ardi) || tirnakliKalem(m, onceki, s) || (!MADDE_GIBI_BITIS.test(ardi) && !(s.onek === "" ? duzSozdenOnceMadde(m, onceki, s, ardi, a[0]) : SAYILMAYAN.test(ardi))))) return { ogeler, son, dusen: s };
    }
    if (a[1] !== undefined && !onceki.bolu && !ARALIK_OLCUSU.test(m.t.slice(s.son, s.son + 20))) onceki.aralikSonu = s;
    if (ogeler.length === LISTE_AZAMI) ogeler.pop();
    ogeler.push(s);
    son = s.son;
    sonFikra = s.fikra;
    fikraSayiyor = false;
  }
  return { ogeler, son: son + ayractakiOnek(m, ogeler, son) };
}

/** İfadenin ardındaki fıkrayı son maddeye yazar; çoğul listede fıkranın hangi maddeye ait olduğu belirsizdir (fıkrasız maddeler işaretlenir). Yeni sonu döner. */
function fikrayiOku(m: Metin, ogeler: MaddeOgesi[], son: number, cogul: boolean): number {
  const pencere = m.t.slice(son, son + 40);
  const x = SONRAKI_FIKRA.exec(pencere) ?? SONRAKI_F.exec(pencere);
  const sonOge = ogeler[ogeler.length - 1]!;
  if (cogul && ogeler.length > 1) {
    if (x !== null || FIKRA_ANISI.test(pencere)) for (const o of ogeler) if (o.fikra === null) o.gecersizFikra = true;
    return son;
  }
  // Sözle yazılan fıkra ve aşağıdaki çelişki kuralları yalnız aracın aldığı metinde: tam sayımın kaydı değişmesin (`surenCumle`).
  const sozlu = x === null && m.surenCumle ? sozluFikra(m.t.slice(son, son + 90)) : null;
  if (x !== null || sozlu !== null) {
    const n = x !== null ? Number(x[1]) : sozlu!.no;
    const yeniSon = son + (x !== null ? x[0].length : sozlu!.uzunluk);
    // Aynı maddeye ikinci bir fıkra da anılıyorsa («N/M» ile çelişen ya da ardından gelen) tek fıkra seçilmez.
    const coklu = m.surenCumle === true && ((sonOge.fikra !== null && sonOge.fikra !== n) || sonOge.gecersizFikra || [...sozunKalani(m.t, yeniSon).matchAll(NUMARALI_FIKRA)].some((y) => farkliSira(y[1]!, n)));
    sonOge.gecersizFikra = coklu || !fikraGecerli(n); // açık "M. fıkra" yazımı "N/M" kısaltmasından önceliklidir
    sonOge.fikra = sonOge.gecersizFikra ? null : n;
    return yeniSon;
  }
  if (m.surenCumle && sonOge.fikra !== null) {
    const y = BITISIK_FIKRA.exec(sozunKalani(m.t, son));
    if (y !== null && farkliSira(y[1]!, sonOge.fikra)) {
      sonOge.fikra = null;
      sonOge.gecersizFikra = true;
    }
  }
  if (sonOge.fikra === null && (FIKRA_ANISI.test(pencere) || ROMA_FIKRA.test(pencere))) sonOge.gecersizFikra = true;
  return son;
}

/** Maddenin "2. fıkrasının (h) bendi", "birinci, ikinci fıkraları ile üçüncü fıkrasının ilk cümlesi" gibi kuyruğunun sonu; birimle bitmeyen parça ("… ve 6.") kuyruktan değildir. */
function kuyrukSonu(m: Metin, son: number): number {
  let i = son;
  for (let kalan = KUYRUK_AZAMI; kalan > 0; kalan--) {
    const x = burada(KUYRUK_PARCASI, m.t, i);
    if (x === null) break;
    i += x[0].length;
    if (x[1] === undefined) continue;
    son = i;
    kalan = KUYRUK_AZAMI;
  }
  return son;
}

/** Satır içi listenin, ardından doğrudan madde gelen numarası: "[9-] 9. maddesiyle …, [10-] 13. maddesiyle …". "10-13" ve "10 - 13" aralıktır. Grup 1: numara. */
const MADDELI_NUMARA = new RegExp(`(?<![\\p{L}\\p{N}.,/-])(\\d{1,2})-${B}{1,3}(?=(?:${ONEK})?\\d{1,4}(?!\\p{N}|[./]\\d))`, "gu");

/** Metindeki bütün madde ifadeleri, konuma göre sıralı ve çakışmasız. Hangi kanuna ait oldukları burada bilinmez. */
function maddeIfadeleriniBul(m: Metin): MaddeIfadesi[] {
  const sayili: MaddeIfadesi[] = [];
  const numaralar = new Map(Array.from(m.t.matchAll(MADDELI_NUMARA), (x) => [x.index, { no: Number(x[1]), son: x.index + x[0].length }]));
  const numaraVar = new Set([...[...numaralar.values()].map(({ no }) => no), ...(numaralar.size > 0 ? m.tireliler.map(({ no }) => no) : [])]);
  let atla = 0;
  for (const x of m.t.matchAll(LISTE_BASI)) {
    if (x.index < atla) continue;
    let liste = maddeListesiOku(m, x.index, true);
    if (liste === null) continue;
    let dusen: MaddeOgesi | undefined;
    let numarali = false;
    const numara = numaralar.get(x.index);
    if (numara !== undefined) {
      // Komşu numara varsa ("9- …, 10- …") sayı listenindir. Yoksa çoğul yazım aralıktır ("10- 13. maddeleri"), tekilde ilk sayı liste numarası da olabilir: sayılır
      const kalan = maddeListesiOku(m, numara.son, true);
      const kapanis = kalan === null ? null : burada(KAPANIS, m.t, kalan.son);
      const komsu = numaraVar.has(numara.no - 1) || numaraVar.has(numara.no + 1);
      const cogul = kapanis?.[1] !== undefined;
      if (kalan !== null && kapanis !== null && (komsu || !cogul)) {
        numarali = komsu;
        if (!komsu || (cogul && kalan.ogeler.length === 1)) dusen = liste.ogeler[0]!;
        liste = kalan;
      }
    }
    atla = liste.son;
    const sondaki = (siraEkli(m, liste.ogeler[liste.ogeler.length - 1]!) ? SONDAKI_GECICI.exec(m.t.slice(liste.son, liste.son + 24)) : null)?.[0] ?? SONDAKI_MUKERRER.exec(m.t.slice(liste.son, liste.son + 16))?.[0] ?? ""; // "257 nci mükerrer maddesi"
    const k = burada(KAPANIS, m.t, liste.son + sondaki.length);
    if (k === null || (k[3] !== undefined && !liste.ogeler[liste.ogeler.length - 1]!.bolu)) continue;
    // "m. 5 ve 12 m uzunluk"ta liste önündeki işaretle okunur
    const okunan = mOkumasi(m, x.index, liste.son + sondaki.length, liste.ogeler.length === 1, k);
    if (okunan !== "madde" && ((okunan === "metre" && liste.ogeler.length === 1) || ISARET_ONCESI.test(m.t.slice(Math.max(0, x.index - 14), x.index)))) continue;
    let bas = x.index;
    const cizgili = CIZGILI_ISARET.exec(m.t.slice(Math.max(0, bas - 40), bas));
    bas -= (cizgili ?? ISARET_ONCESI.exec(m.t.slice(Math.max(0, bas - 14), bas)))?.[0].length ?? 0; // "m. 347 ve 350. maddeleri"
    const onek = cizgili?.[1] ?? ONEK_ONCESI.exec(m.t.slice(Math.max(0, bas - 30), bas))?.[0] ?? "";
    if (cizgili === null) bas -= onek.length;
    let son = liste.son + sondaki.length + k[0].length;
    const cogul = k[1] !== undefined;
    const [ilk, sonuncu] = [liste.ogeler[0]!, liste.ogeler[liste.ogeler.length - 1]!];
    if (onek !== "") onekVer(ilk, onek);
    if (sondaki !== "" && ilk === sonuncu) onekVer(ilk, sondaki);
    // "Kanuna geçici 2 madde eklendi": sıra eki ve iyelik eki yoksa sayı maddelerin adedi de olabilir. "SUT Ek-3/C-5 maddesi" ekin satırıdır
    if ((ilk.onek !== "" && ilk.onek !== "mükerrer" && !sonuncu.bolu && !siraEkli(m, sonuncu) && /madde(?!s[iu]|ler)/.test(k[0])) || (onek === "ek-" && ilk.bolu)) ilk.ozel ??= onek.trim();
    onekleriYay(m, liste.ogeler, cogul);
    if ((sondaki !== "" && ilk !== sonuncu) || MUKERRER_SONRASI.test(m.t.slice(son, son + 16))) for (const o of liste.ogeler) if (o.onek === "") o.ozel ??= sondaki.trim() || "mukerrer";
    son += ayractakiOnek(m, liste.ogeler, son); // "3. maddesi (geçici)"
    son = Math.max(kuyrukSonu(m, son), k[3] === undefined ? fikrayiOku(m, liste.ogeler, son, cogul) : son);
    atla = son;
    sayili.push({ bas, son, ogeler: liste.ogeler, isaretli: false, cogul, ...(dusen === undefined ? {} : { dusen }), ...(numarali ? { numarali } : {}), ...(okunan === "madde" ? {} : { supheli: true as const }) });
  }
  const isaretli: MaddeIfadesi[] = [];
  let s = 0;
  let sonrasi = 0;
  for (const x of m.t.matchAll(MADDE_ISARETI)) {
    const bas = x.index;
    while (s < sayili.length && sayili[s]!.son <= bas) s++;
    if (bas < sonrasi || (s < sayili.length && sayili[s]!.bas <= bas)) continue; // "5. madde 2. fıkra": sözcük zaten önceki ifadenin
    const liste = maddeListesiOku(m, bas + x[0].length, false);
    if (liste === null) continue;
    const ilk = liste.ogeler[0]!;
    // Kendi fıkrası olan ("madde 49 fıkra 1 bent a") ya da fıkra olamayacak kadar büyük sayı ("m. 308. fıkra 1") maddedir; işaretli sayı miktar değildir ("m. 53 yıllık izin")
    const soz = ilk.bolu || ilk.fikra !== null || ilk.gecersizFikra ? null : sayininSozu(m, ilk.son);
    const satirda = /\n[^\S\n]{0,8}[-•·–][^\S\n]{0,3}$/.test(m.t.slice(Math.max(0, bas - 14), bas));
    if (soz === "fikra" && ilk.sayi <= 99 && !satirda) continue;
    const supheli = soz === "fikra" ? ilk.sayi <= 99 : soz === "ad" && !baslikIzliyor(m, ilk); // "- Madde 5. fıkra": 5 maddenin de fıkranın da sayısı olabilir
    if (x[1] !== undefined) onekVer(ilk, x[1]);
    onekleriYay(m, liste.ogeler, x[0].includes("maddeler"));
    const sondaki = SONDAKI_MUKERRER.exec(m.t.slice(liste.son, liste.son + 16))?.[0];
    if (sondaki !== undefined && ilk.onek === "" && liste.ogeler.length === 1 && MADDE_GIBI_BITIS.test(m.t.slice(liste.son + sondaki.length, liste.son + sondaki.length + 20))) {
      onekVer(ilk, sondaki); // "m. 257 mükerrer"
      liste.son += sondaki.length;
    } else if (MUKERRER_SONRASI.test(m.t.slice(liste.son, liste.son + 16))) for (const o of liste.ogeler) if (o.onek === "") o.ozel ??= "mukerrer";
    sonrasi = Math.max(kuyrukSonu(m, liste.son), fikrayiOku(m, liste.ogeler, liste.son, false));
    isaretli.push({ bas, son: sonrasi, ogeler: liste.ogeler, isaretli: true, cogul: liste.ogeler.length > 1, ...(liste.dusen === undefined ? {} : { dusen: liste.dusen }), ...(supheli ? { supheli } : {}) });
  }
  return [...sayili, ...isaretli].sort((a, b) => a.bas - b.bas);
}

/** Rakamdan sonra geldiği için `MADDE_YERINE`nin karar paragrafı saydığı im: "05/12/2013, § 43". */
const OKUNMAYAN_IM = /§{1,2}[^\S\n]{0,2}(?=\d)/g;
/**
 * Hemen ardında kanun yazan okunmamış "§": "HMK m. 190, § 5 KVKK", "KVKK m. 5; § 49 (TBK)". Karar paragrafı da olabileceğinden hiçbir kanuna bağlanmaz, sayılır (`supheli`). Görülmezse ardındaki
 * kanun, sonraki maddenin önündeki kanun sanılır: "§ 5 KVKK⏎§ 49 (TBK)" → KVKK m. 49.
 */
function imliIfadeleriBul(m: Metin, capalar: readonly KanunCapasi[]): MaddeIfadesi[] {
  const sonuc: MaddeIfadesi[] = [];
  for (const x of m.t.matchAll(OKUNMAYAN_IM)) {
    const liste = maddeListesiOku(m, x.index + x[0].length, false);
    if (liste === null) continue;
    const kanun = capalar[ilkIndeks(capalar, liste.son)];
    if (kanun === undefined || kanun.no === null || kanun.tamlayan || !/^[^\S\n]{0,3}(?:\([^\S\n]{0,2})?$/.test(m.t.slice(liste.son, kanun.bas))) continue;
    sonuc.push({ bas: x.index, son: liste.son, ogeler: liste.ogeler, isaretli: true, cogul: false, supheli: true });
  }
  return sonuc;
}

// --- kanun atfı: maddeyi kanuna bağlama ------------------------------------------------------------------------------------------------

/** Kanun ile madde arasında yalnız boşluk ve noktalama var ("TBK (m. 49)", "Kanunu, madde 5", "Kanununun; 288 inci maddesinde", "TMK.m.4", "KANUNU [ Madde 231 ]", "| KVKK | m. 5 |"). */
const BITISIK_ARA = /^\.?(?:[^\S\n]|[,;:(["“”'‘’«»)\]|/–-]){0,8}$/;
/** Kısaltmasız yazılmış kanun adından sonraki nokta cümleyi bitirir ("madde 5, 6698 sayılı Kanun. Madde 49, …"), kısaltmadan sonraki bitirmez ("TBK. m. 49"). */
const cumleBiter = (m: Metin, k: KanunCapasi, ara: string): boolean => /^\.[^\S\n]/.test(ara) && /(?:kanunu?|yasa(?:si)?)$/.test(m.t.slice(Math.max(k.bas, k.son - 8), k.son));
/** Kanun adıyla biten satırdan sonra maddeyle başlayan satır: "**6098 sayılı Türk Borçlar Kanunu**:⏎- m. 49 …", "TÜRK BORÇLAR KANUNU⏎⏎Madde 49 …". */
const BASLIK_ARASI = /^[^\S\n]{0,2}[)\]"”'’]{0,2}[^\S\n]{0,2}[:;,–-]?[^\S\n]{0,2}\n\s{0,8}(?:[-•·|–]|\p{L}\))?[^\S\n]{0,3}$/u;
/** Satır ya da liste maddesi başı: "- m. 56 …", "a) Madde 56 …", "| m. 56 |". İkisi de satır başında olan maddelerin kanunu aynıdır (\`LISTE_SATIRI_AZAMI\` karaktere kadar). */
const SATIR_BASI = /(?:^|\n)[^\S\n]{0,8}(?:[-•·|–]|\p{L}\))?[^\S\n]{0,3}$/u;
const LISTE_SATIRI_AZAMI = 400;
/** Kısaltılmış madde işareti: "m. 5", "md. 5", "mad. 5", "geçici m. 3". */
const KISA_ISARET = new RegExp(`^(?:${ONEK}|ek-)?m(?:ad|[dm])?(?!\\p{L})`, "u");
/** Aynı kanunun sonraki maddesi: "53. maddesi ve 58. maddesi", "116. maddesi delaletiyle 119. maddesi", "m. 5/2; m. 6/3", "m. 49 / m. 50". */
const ZINCIR_ARASI = /^(?:[^\S\n]{1,3}(?:hukmu|hukumleri)\p{L}{0,6})?(?:[^\S\n]{0,3}[,;][^\S\n]{0,3}(?:(?:ve|veya|ile)[^\S\n]{1,3})?|[^\S\n]{0,3}[/–-][^\S\n]{0,3}|[^\S\n]{1,3}(?:ve|veya|ya[^\S\n]da|ile|(?:delalet|yollamas|atf)i(?:yl[ae]|[^\S\n]{1,3}ile))[^\S\n]{1,3})$/u;
/** "… ile değişik", "… sayılı Kanunla eklenen", "değiştirilmeden önceki": madde değiştiren kanunun değil, değiştirilenindir. */
const DEGISTIREN_ARA = /^[^.;!?\n]{0,90}?(?<!\p{L})(?:degisik|degisen|degistirilen|eklenen|(?:yeniden )?duzenlenen|(?<!yerine )getirilen|kaldirilan|iptal edilen|mulga|once(?:ki|si)?|sonra(?:ki|si))[^\S\n]{1,3}$/u;
/**
 * "7251 sayılı Kanun'un 47. maddesi ile [geçici 3. maddenin] … ibaresi değiştirilmiştir": "ile"den sonraki maddenin ardında değişiklik sözü varsa önceki madde araçtır, sonraki başka bir
 * kanunun olabilir. Bağlanmaz, sayılır.
 */
const ILE_DEGISTIRILEN = new RegExp(`^[^.;:!?\\n]{0,60}?(?<!\\p{L})(?:degistiril|eklen|ilave|ihdas|yeniden${B}duzenlen)`, "u");
/**
 * Bu sözler iki türlü de yazılır: "4634 sayılı Kanunun 10 uncu maddesi ile 11 inci maddesi yürürlükten kaldırılmıştır"da ve "231. maddesi ile 223. maddesinde yer alan ibareler"de madde aynı kanunundur. Yalnız önekli
 * maddede ve iyelik eki yoksa değişiklik sayılır: "7251 sayılı Kanun'un 47. maddesi ile geçici 3. madde yürürlükten kaldırılmıştır".
 */
const ILE_KALDIRILAN = /^[^.;:!?\n]{0,60}?(?<!\p{L})(?:yururlukten|ibare|degisik)/u;
/** Araya giren madde araçtır, öndeki kanun değiştirendir: "3418 sayılı Kanunun 32ncimaddesi ile eklenen", "7445 sayılı Kanun'un birinci maddesiyle değişik". */
const ARAC_MADDE = /madde(?:si|leri)?(?:yle|[^\S\n]{1,3}ile)(?!\p{L})/u;
/**
 * Değişiklik dili: tarih, sayı, yayım, yürürlük ve değiştiren metin. Önekli maddeyle kanunun arasında yalnız bunlar varsa madde değiştirilen kanunundur. Başka söz girince olmayabilir: "Anayasa'ya aykırı olduğu
 * gerekçesiyle iptal edilen geçici 5. madde", "CMK'ya göre, 7188 sayılı Kanun'la eklenen geçici 5. madde". Ölçülen 20.896 kararda önekli bağların hepsi bitişik, bu dille ya da iyelik ekiyle yazılmıştır.
 */
const DEGISIKLIK_DILI =
  "d[ea]|ve|ile|bu|anilan|adi|gecen|konuyla|ilgili|sayili|numarali|tarih\\p{L}{0,4}|gun(?:lu)?|kabul|yil(?:i|inda)?|resmi|gazete\\p{L}{0,4}|yayimlan\\p{L}{0,5}|yururluge|giren|sonradan|" +
  "ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik";
/** Değiştirilen kanunla değiştiren kanunun arası; bağlaçla başlarsa iki kanun sıralanmıştır ("TCK'nın ve 7188 sayılı Kanun'la eklenen"). "105/a, 7242 sayılı Kanun'la": kanunun kendi maddesi. */
const DEGISIKLIK_ARASI = new RegExp(`^(?!${B}{1,3}(?:ve|ile)(?!\\p{L}))(?:[^\\p{L}\\n]|(?<!\\p{L})(?:(?<=/)\\p{L}|${DEGISIKLIK_DILI})(?!\\p{L})){0,100}$`, "u");
/** `DEGISTIREN_ARA`ya uyan sözün bütünü değişiklik dilinde: "[ 4369 ve 5035 sayılı Kanunlarla eklenen ]", "[ başlığı ile birlikte değiştirilen ]", "[ yürürlükten kaldırılmadan önceki ]". */
const YALNIZ_DEGISIKLIK = new RegExp(
  `^(?!${B}{1,3}ve(?!\\p{L}))(?:[^\\p{L}\\n]|(?<!\\p{L})(?:${DEGISIKLIK_DILI}|khk|kararname\\p{L}{0,5}|hukmunde|kanun\\p{L}{0,7}|yasa\\p{L}{0,6}|${SIRA_ALTERNATIFLERI}|(?:i?nci|u?ncu)?madde\\p{L}{0,6}|birlikte|basligi\\p{L}{0,4}|yapilan|daha|yeni|yeniden|` +
    `degis(?:ik|en|iklik\\p{L}{0,5}|tiril(?:en|meden))|eklenen|duzenlenen|getirilen|yururlukten|kaldiril(?:an|madan)|iptal|edil(?:en|meden)|mulga|once(?:ki|si|den)?|sonra(?:ki|si)?)(?!\\p{L})){0,100}$`,
  "u",
);
/** Maddede iyelik eki: "geçici 15. maddesi", "ek 1 ve 2. maddeleri". */
const IYELIKLI_MADDE = /madde(?:si|leri)/;
/** Yönelme ya da bulunma ekli kanun değiştirilen kanundur: "7155 sayılı Kanun ile 6325 sayılı Kanun'a eklenen", "HUMK'da yapılan değişiklikten önceki". */
const DEGISEN_EKI = new RegExp(`(?:kanun(?:un)?(?:a|da)|yasa(?:si)?(?:ya|na|n?da)|${KESME}${B}?(?:[yn]?[ae]|n?[dt][ae]))$`, "u");
/** Değiştirilen kanunla değiştiren kanun arasındaki sözün en büyük uzunluğu ("KVKK'nın 01.06.2024 tarihinde yürürlüğe giren 7499 sayılı Kanun ile değişik"). */
const DEGISIKLIK_ARALIGI = 100;
const DEGISTIREN_ONCESI = /^(?:[^\S\n]|[(),]){0,4}(?:\d{1,2}[./]\d{1,2}[./]\d{4}[^\S\n]{0,3}(?:(?:tarih|gun)\p{L}{0,4}[^\S\n]{0,3})?(?:ve|,)?[^\S\n]{0,3})?$/u;
/** "“Dürüst davranma” (kenar) başlıklı 2. maddesi". Gruplar: 1 başlıktan önceki söz, 2 tırnaksız başlık. */
const BASLIKLI_ARA = /^(?:([^"“”«»;!?\n]{0,80})(?:["“”«]|'')[^;!?\n]{1,200}|([^"“”«»;!?\n]{1,120}))(?:baslikli|basligini[^\S\n]tasiyan)[^\S\n]{1,3}$/;
/** Tamlayanlı kanun adından sonra araya giren niteleme ("TBK'nın haksız fiile ilişkin 49. maddesi"). */
const NITELEME = new RegExp(`^${B}(?!.*(?:kanun(?!i(?!\\p{L}))|yasa(?![gkl])|sayili|gecici|muvakkat|mukerrer|madde|fikra|bent|bend|(?<!\\p{L})ek(?!\\p{L})))[^.;:!?\\n\\d()]{0,80}$`, "u");
/** Aykırı ya da uygun bulunan önekli madde o kanunun değildir: "7188 sayılı Kanun'un Anayasa'nın eşitlik ilkesine aykırı olan geçici 5. maddesi". */
const AYKIRI = /(?<!\p{L})(?:aykiri|uygun)/u;
/** Düz maddede söz maddenin konusu da olabilir ("TBK'nın dürüstlük kuralına aykırı davranışı yasaklayan 2. maddesi"): niteleme aykırılıkla bitmelidir ("… ilkesine aykırı olan 4. madde"). */
const AYKIRI_OLAN = /(?<!\p{L})(?:aykiri|uygun)\p{L}{0,8}(?:[^\S\n]{1,3}(?:ol(?:an|up|dugu|duklari)|bulunan|gorulen|dusunulen|savunulan|ileri|one|surulen|iddia|edilen)){0,5}[^\S\n]{1,3}$/u;
/** İki tamlayan ekli kanun arka arkaya, öndekinin maddesi yazılmamış: "7188 sayılı Kanun'un, Anayasa'nın eşitlik ilkesini ihlal eden geçici 5. maddesi". */
const TAMLAYAN_ARASI = /^(?!.*madde)[^.;:!?\n\d]{0,60}$/;
/** Maddenin sahibi olabilecek, kanun olmayan metinler. */
const BASKA_METIN_ADI = `khk|kararname|yonetmeli|tuzu[kg]|teblig(?!at)|genelge|sozlesme|protokol|sartname|statu|tarife|aihs|yonerge|talimat|police|mukavele|vekaletname|genel${B}{1,3}sart|sirkuler|direktif|(?<!\\p{L})(?:tis|gdpr)(?!\\p{L})`;
/** Önekli maddeden önceki "sayılı"sız sayı başka bir şeyin numarası: "Sicil No 3045 ek 2. madde", "Tebliğ No 5411 geçici 3. madde", "Yönetmelik 6235". "Kanun No: 6111"de kanunundur. */
const BASKA_NUMARA = new RegExp(
  `(?<!(?<!\\p{L})(?:kanun|yasa)\\p{L}{0,4}${B}{1,3})(?<!\\p{L})(?:no|nolu|numara(?:si|li)?|sayi(?:si|li)?)(?!\\p{L})${B}?[.:]{0,2}${B}{0,3}$|(?:(?:${BASKA_METIN_ADI})(?:k|g?[iu]|s[iu]|l[ae]r[iu]?)?|(?<!\\p{L})(?:karar|sicil|dosya|esas|ruhsat|parsel|evrak))(?!\\p{L})${B}?:?${B}{0,3}$`,
  "u",
);
/** Düz maddeden önceki sayının önünde "No", "Sayı": "Tebliğ No 5411 m. 3", "Karar No: 6098 m. 2". Grup 1: neyin numarası olduğu; kanunun ("Kanun No", "Mevzuat No", "TBK No") değilse madde bağlanmaz, sayılır. */
const NUMARA_ADI = new RegExp(`(\\p{L}{2,30})\\)?${B}{1,3}(?:no|nolu|numara(?:si|li)?|sayi(?:si)?)(?!\\p{L})${B}?[.:]{0,2}${B}{0,3}$`, "u");
const baskaSeyinNumarasi = (once: string): boolean => {
  const ad = NUMARA_ADI.exec(once)?.[1];
  return ad !== undefined && !/^(?:kanun|yasa|mevzuat|dayanak)/.test(ad) && !KISALTMALAR.has(ad);
};
/** Tabloda olmayan sayı ancak metin, satır ya da cümle parçası başında, bağlaçtan, "mülga"dan ya da kanun sözünden sonra kanundur: "6831 muvakkat 2. madde", "(6111 geçici 2. madde)", "Kanun No: 6111". */
const KANUN_YERI = new RegExp(`(?:^|[^\\p{L}\\p{N}\\s]|\\n|(?<!\\p{L})(?:ve|veya|ile|ila|mulga|eski|(?:kanun|yasa)\\p{L}{0,4}(?:${B}{1,3}(?:no|numara\\p{L}{0,4}|sayi\\p{L}{0,3}))?))[^\\S\\n]{0,3}$`, "u");
/** Ardından "ilişkin", "düzenleyen" gibi bir söz gelen metin adı maddenin sahibi değil, konusudur ("HMK'nın yetki sözleşmesini düzenleyen 17. maddesi"). */
const BASKA_METNIN = new RegExp(`(?:${BASKA_METIN_ADI})(?!.*(?:iliskin|dair|hakkinda|duzenle|ongor|konu))`, "u");
/**
 * Sayıdan önceki son söz tamlayan ekli bir ad: madde onundur ("KVKK'nın karşılığı olan GDPR'ın 6. maddesi", "… Genel Şartlarının 3. maddesi"). Kanunun kendi bölümü değildir ("Anayasa'nın üçüncü
 * bölümünün 41. maddesi").
 */
const BASKA_TAMLAYAN = new RegExp(
  `(?<!\\p{L})(?!(?:iliskin|icin|butun|uygun|yakin|etkin|(?:bolum|kism|kitab|ayrim|fasl|bab)\\p{L}{1,6})(?!\\p{L}))\\p{L}{1,30}(?:${KESME}\\p{L}{1,3})?(?<=[iu]n)${B}{1,3}$`,
  "u",
);
/** Tırnak içindeki madde başlığı ("“Sözleşmenin feshi” başlıklı 5. maddesi") metin adı sayılmaz. */
const TIRNAKLI = /["“”«][^"“”«»\n]{0,200}["”»]/g;
/** Kanunla çıplak sayı arası; sayının öneki olabilir ("VUK [mükerrer 257]"). Grup 1: ayraç ("(HMK-140/3)", "HMK/222", "İİK'nun (305/1-e)", "TBK: 49", "TBK, 475/1", tablo hücresi "| TBK | 49 |"). */
const SAYI_ARASI = new RegExp(`^\\.?${B}{0,3}(?:([,;:/([|–-])${B}{0,3})?(?=(?:${EKSIZ_ONEK})?\\d)`, "u");
/** "3) TBK, 4) TMK", "KVKK: 1) açık rıza": sayı listenin sıra numarasıdır; "(TBK, 49)"daki ayraç ise kanundan önce açılmıştır. */
const siraNumarasi = (m: Metin, k: KanunCapasi, ayrac: string | undefined, ardi: string): boolean =>
  ayrac !== undefined && ",;:".includes(ayrac) && ardi.startsWith(")") && !/\([^()\n]*$/.test(m.t.slice(Math.max(0, k.bas - 120), k.bas));
/** Kanunun hemen önündeki liste numarası. Grup 1: satırın içindeyse sayısı. */
const LISTE_NUMARASI = /(?:(?<!\p{N})(\d{1,2})[^\S\n]?[.)-]|(?:^|\n)[^\S\n]{0,12}·)[^\S\n]{0,3}$/u;
/** Her çapa için: önündeki numara, numarayla başlayan bir dizinin mi? "[1. KVKK] [2. TBK] [3. TCK]"de evet; "KVKK 5. [KVKK] 6."da dizi kanunla başlar. */
function numaraylaBaslayan(m: Metin, capalar: readonly KanunCapasi[]): boolean[] {
  const sonuc: boolean[] = [];
  for (const [i, k] of capalar.entries()) {
    const sira = LISTE_NUMARASI.exec(m.t.slice(Math.max(0, k.bas - 18), k.bas));
    sonuc.push(sira !== null && (i === 0 || m.t.slice(capalar[i - 1]!.son, k.bas - sira[0].length).trim() !== "" || sonuc[i - 1]!));
  }
  return sonuc;
}
/** Tabloda "Madde" başlıklı bir sütun var. */
const MADDE_SUTUNU = /\|[^|\n]{0,30}madde/;
/** Bağlanamayan maddeyle ondan önceki kanun arasında en çok bu kadar karakter olabilir. */
const BAGSIZ_UZAKLIGI = 260;
/** "… Kanunu'nun 40. ve Yargıtay İç Yönetmeliği'nin 18. maddeleri": kanunun sayısından sonra gelen, maddesi yazılı başka metin. */
const PAYLASAN_METIN = new RegExp(`^${B}{0,3}(?:,${B}{0,3}|(?:ve|ile)${B}{1,3})[^.;:!?\\n()\\d]{0,120}?(?:${BASKA_METIN_ADI})\\p{L}{0,8}(?:${KESME}\\p{L}{1,4})?${B}{1,3}(?=\\d)`, "u");
/** İşaretli maddenin hemen önünde yazan metin: "Yönetmelik madde 5, 6698 sayılı Kanun". */
const BASKA_METIN_ONCESI = new RegExp(`(?:kanun|yasa|${BASKA_METIN_ADI})\\p{L}{0,8}(?:${KESME}\\p{L}{1,4})?${B}{0,3}$`, "u");

/** Kanunu ardındaki maddeye bağlayan söz: "KVKK yönünden m. 5", "HMK'ya göre m. 119", "TBK hükümleri uyarınca: m. 49". */
const BAGLAYAN_SOZ = new RegExp(
  `^(?:${B}{1,3}(?:hukmu|hukumleri|duzenlemesi|duzenlemeleri)(?:ne)?)?${B}{1,3}(?:yonunden|bakimindan|acisindan|kapsaminda|cercevesinde|uyarinca|geregince|geregi|icin|gore|hukmunce|mucibince|anlaminda|baglaminda|dogrultusunda|isiginda)` +
    `(?:${B}{1,3}(?:ise|de|da|ozellikle))?${B}{0,3}(?:[:(]${B}{0,3})?$`,
  "u",
);
/** Bağlayan söz açılan ayraçtan zayıf ("KVKK yönünden m. 49 (TBK)"), virgülden güçlüdür ("KVKK yönünden m. 5, TBK hükümleri"). */
const BAGLAYAN_GUCU = 1.5;
/** Aynı söze bağlı iki kanunun arası: "KVKK ve TBK yönünden m. 5 ve m. 49"da maddenin hangisinin olduğu belli değildir. */
const ORTAK_SOZLU = /^[^\S\n]{0,3}(?:[,/&–-]|(?:ve|veya|ile|ya da)(?!\p{L}))[^\S\n]{0,3}(?:(?:ve|veya|ile)[^\S\n]{1,3})?$/u;
/** Kanunun hemen önündeki düzenleme: "Yönetmeliğin KVKK uyarınca m. 7 hükmü"nde madde yönetmeliğin de olabilir. */
const DUZENLEMENIN = /(?<!\p{L})(?:yonetmeli|teblig(?!at)|tuzu[kg]|yonerge|genelge|kararname|khk)\p{L}{0,8}(?:['’]\p{L}{1,4})?[^\S\n]{0,3},?[^\S\n]{0,3}$/u;

/** Maddenin önünde kapanan ayraç. Gruplar: 1 ayraçtan sonra maddeye kadarki söz. */
const KAPANAN_AYRAC = /\([^()\n]{0,160}\)([^()\n]{0,24})$/u;

/** `f`, `c` indeksli kanuna bağlayan sözle bağlı ve başka bir kanunun ya da düzenlemenin de olamaz. */
const sozleBagli = (m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi): boolean =>
  BAGLAYAN_SOZ.test(m.t.slice(capalar[c]!.son, f.bas)) && !(c > 0 && ORTAK_SOZLU.test(m.t.slice(capalar[c - 1]!.son, capalar[c]!.bas))) && !DUZENLEMENIN.test(m.t.slice(Math.max(0, capalar[c]!.bas - 40), capalar[c]!.bas));

/** Okunmuş bir madde ifadesi ve bağlandığı kanun. */
type BagliIfade = { f: MaddeIfadesi; kanun: KanunCapasi | null };

/** Kanunla madde arasındaki sözün gücü: boşluk 0, açılan ayraç 1, virgül, eğik çizgi, bağlaç 2, noktalı virgül ve satır sonu 3. */
function ayracGucu(ara: string): number {
  const soz = ara.replace(/^\./, "");
  return /[;\n]/.test(soz) ? 3 : /[^\s(]/.test(soz) ? 2 : soz.includes("(") ? 1 : 0;
}
/** Ters yazımda maddeyle kanunun arası: "m. 49 TBK", "m. 49 (TBK)", "madde 49, 6098 sayılı Kanun", "| m. 49 | TBK |". Grup 1: açıklama da başlatabilen ayraç ("md. 49 – TBK", "m. 49: TBK", "m. 49/TBK"). */
const TERS_ARA = /^[^\S\n]{0,3}(?:(?:[,(|]|([/:–-]))[^\S\n]{0,3})?$/;
/** Maddenin ardında, kanun tablosunda yeri olmayan ve kendi maddesi yazılmamış bir metin: "Art. 6 GDPR", "§ 823 BGB". Grup 1: arası. */
const YABANCI_METIN = new RegExp(`^(${B}{0,3}(?:\\(${B}{0,3})?)(?:aihs|gdpr|dsgvo|bgb|zgb|hgb|stgb|stpo|zpo|cisg|or)(?!\\p{L}|${KESME}?\\p{L}{0,4}${B}{0,3}[,:]?${B}{0,3}(?:m\\.|md|madde|\\d))`, "u");

/**
 * Maddeden sonra yazılmış kanun (`null`: kanun tablosunda yeri olmayan metin). `ogeler`: onun olabilecek maddeler. `guc`: aradaki ayracın gücü. `bos`: kanunun, araya daha güçlü bir ayraç girmeden yazılmış
 * kendi maddesi yok ("m. 23, KVKK m. 5" ve "m. 24 (TBK 49)"da var), maddeyle arasında cümle bitmiyor ("m. 24. TBK …") ve ayraç içinde kanundan sonra söz gelmiyor ("m. 12 (TCK ile ilişkisi)").
 * `ayrac`: açıklama da başlatabilen ayraç. `kesin`: öyle bir ayraç yok ve kanunun ardındaki madde de onun olabilecek gibi durmuyor; değilse kanun maddeye bağlanmaz. `ardindan`: kanundan sonra gelen, kendi
 * maddesi ("KVKK, m. 5") ya da söz ("TBK uyarınca"). `sozlu`: kendi maddesi ardında, bağlayan sözle yazılmış
 * ("m. 6, TBK yönünden m. 49"); o madde ardındaki kanununsa ("m. 5 KVKK uyarınca m. 49 TBK uyarınca") değil.
 */
type SonrakiKanun = { kanun: KanunCapasi | null; ogeler: readonly MaddeOgesi[]; guc: number; ayrac?: string; bos: boolean; kesin: boolean; ardindan: "madde" | "soz" | null; sozlu: boolean };

/** Maddenin ardındaki kanun (`ters`), önündekinden (`onceki`; `guc`: aradaki ayracın gücü) başka ve ondan uzak değil. İki noktadan ya da tireden sonra tek başına duran kanun uzak sayılmaz: "KVKK⏎m. 49: TBK". */
function esitYakin(onceki: KanunCapasi, guc: number, ters: SonrakiKanun): boolean {
  return ters.bos && ters.kanun?.no !== onceki.no && (ters.guc <= guc || (ters.ardindan === null && ters.ayrac !== undefined && ters.ayrac !== "/"));
}

/** Kanunun ardında "madde" sözü olmadan yazılmış kendi maddesi: "HMK 2", "HMK, geçici 3". Grup 1: arası. */
const KENDI_SAYISI = new RegExp(`^([^\\p{L}\\d]{0,8})(?:${EKSIZ_ONEK})?\\d{1,4}(?!\\d)\\.?`, "u");
/** "m. 9 KVKK'ya aykırı": yönelme eki alan kanun ölçüdür; madde başka bir metnin de olabilir. */
const KANUNA_AYKIRI = new RegExp(`${KESME}y?[ae]${B}{1,3}(?:aykiri|uygun|tabi(?!\\p{L}))`, "u");

/** `f`nin hemen ardındaki kanun. Kapanış sözcüklü maddede yalnız ayraç içindekine bakılır: "49. maddesi (TBK)". `sonraki`: `f`den sonraki madde ifadesi; `sonrakininki`: onun ardındaki kanun. */
function sonrakiKanunuBul(m: Metin, capalar: readonly KanunCapasi[], f: MaddeIfadesi, sonraki: MaddeIfadesi | undefined, sonrakininki: SonrakiKanun | null): SonrakiKanun | null {
  const dusen = f.dusen === undefined || capalar[ilkIndeks(capalar, f.dusen.bas)]?.bas === f.dusen.bas ? undefined : f.dusen; // "m. 49, 765 TCK": 765 kanunun numarasıdır
  const son = dusen?.son ?? f.son;
  const ogeler = dusen === undefined ? f.ogeler : [...f.ogeler, dusen];
  const yabanci = YABANCI_METIN.exec(m.t.slice(son, son + 40));
  if (yabanci !== null) return f.isaretli || yabanci[1]!.includes("(") ? { kanun: null, ogeler, guc: ayracGucu(yabanci[1]!), bos: true, kesin: true, ardindan: null, sozlu: false } : null;
  const kanun = capalar[ilkIndeks(capalar, son)];
  if (kanun === undefined || kanun.no === null) return null;
  const ara = m.t.slice(son, kanun.bas);
  const ardi = m.t.slice(kanun.son, kanun.son + 40);
  const x = TERS_ARA.exec(ara);
  if (x === null || (ara.includes("|") && !/^[^\S\n]{0,3}(?:\||\n|$)/.test(ardi))) return null;
  const acik = ara.includes("(") && !ardi.startsWith(")");
  if (!f.isaretli && (acik || !ara.includes("("))) return null;
  const guc = ayracGucu(ara);
  const kendiArasi = sonraki === undefined || sonraki.bas < kanun.son ? null : m.t.slice(kanun.son, sonraki.bas);
  const kendiSayisi = KENDI_SAYISI.exec(ardi);
  const bitisik = kendiArasi !== null && BITISIK_ARA.test(kendiArasi) && !cumleBiter(m, kanun, kendiArasi);
  const yakin = bitisik && ayracGucu(kendiArasi) <= guc;
  const cekismeli = bitisik && sonrakininki !== null && esitYakin(kanun, Math.max(ayracGucu(kendiArasi), 1), sonrakininki); // "m. 5 KVKK m. 49 TBK": KVKK'nın maddesi 5 de 49 da olabilir
  const kendi = (yakin && !cekismeli) || (kendiSayisi !== null && ayracGucu(kendiSayisi[1]!) <= guc && sayininSozu(m, kanun.son + kendiSayisi[0].length) === null);
  return {
    kanun,
    ogeler,
    guc,
    ayrac: x[1],
    bos: !kendi && !acik && m.t[son - 1] !== ".",
    kesin: x[1] === undefined && !(yakin && cekismeli),
    ardindan: bitisik && !cekismeli ? "madde" : bitisik || /^[^\S\n]{0,3}(?:[,;.)|\n]|$)/.test(ardi) ? null : "soz",
    sozlu: kendiArasi !== null && BAGLAYAN_SOZ.test(kendiArasi) && (guc >= 2 || sonrakininki?.bos !== true),
  };
}

/**
 * `f` ifadesinin kanunu ve bağ biçimi (`zincir`: bir önceki maddenin devamı). `c`: `f`den önce biten son çapanın indeksi; `oncekiler`: daha önceki ifadeler. Maddeyle öncesi arasına ayraçlı söz girmişse
 * ayraç yokmuş gibi yeniden bakılır: "KVKK'nın (7499 sayılı Kanun ile değişik) 6. maddesi", "m. 5 (işleme şartları), m. 6".
 */
function kanununuBul(m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi, oncekiler: readonly BagliIfade[]): { kanun: KanunCapasi; zincir: boolean } | null {
  const onceki = oncekiler[oncekiler.length - 1] ?? null;
  const kanun = bitisikKanun(m, capalar, c, f, onceki);
  if (kanun !== null) return { kanun, zincir: kanun === onceki?.kanun };
  const x = KAPANAN_AYRAC.exec(m.t.slice(Math.max(0, f.bas - 190), f.bas));
  if (x === null) return null;
  const ayrac = f.bas - x[0].length;
  const bosluk = (son: number): boolean => ayrac - son <= 3 && m.t.slice(son, ayrac).trim() === "";
  if (x[1]!.trim() === "") {
    let i = c;
    while (i >= 0 && capalar[i]!.bas > ayrac) i--;
    if (i >= 0 && bosluk(capalar[i]!.son)) return { kanun: capalar[i]!, zincir: false };
  }
  let i = oncekiler.length - 1;
  while (i >= 0 && oncekiler[i]!.f.bas > ayrac) i--;
  const once = oncekiler[i];
  return once !== undefined && once.kanun !== null && bosluk(once.f.son) && ZINCIR_ARASI.test(x[1]!) ? { kanun: once.kanun, zincir: true } : null;
}

/**
 * Kanun adıyla biten satır, sonraki satırdaki maddenin başlığı mı? "… Kanunu'nun;⏎91. maddesinde", bütünüyle addan oluşan satır ("### TBK⏎Madde 49"), iki nokta ile biten satır ("Olaya uygulanacak TBK:⏎Madde 49") ve altında liste olan satır ("Dayanak: TBK⏎- m. 49",
 * "- TBK:⏎  - m. 49", "1. TBK⏎- m. 49"). Aynı düzeydeki liste maddesi (aynı im, girintisiz) ve sözleşmenin kendi maddesi ("Dayanak: TBK⏎⏎Madde 5 – Ücret") değil.
 */
function basliktaki(m: Metin, a: KanunCapasi, f: MaddeIfadesi): boolean {
  if (a.tamlayan) return true;
  const satir = /(?:^|\n)([^\n]*)$/.exec(m.t.slice(Math.max(0, a.bas - 160), a.bas))?.[1] ?? "";
  const ara = m.t.slice(a.son, f.bas);
  const im = /\n([^\S\n]*)([-•·–])[^\S\n]*$/.exec(ara);
  const tanitan = ara.trimStart().startsWith(":");
  if (im === null) return f.isaretli && (tanitan || /^[^\S\n]*(?:#{1,6}[^\S\n]*|[-•·–][^\S\n]*)?$/.test(satir));
  return tanitan || satir[0] !== im[2] || im[1] !== "";
}

/** `kanununuBul`un ayraca bakmayan yarısı. `onceki`: bir önceki ifade ve ona bağlanan kanun. */
function bitisikKanun(m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi, onceki: BagliIfade | null): KanunCapasi | null {
  const a = c < 0 ? null : capalar[c]!;
  const onekli = f.ogeler.some((o) => o.onek !== "");
  if (onekli && IHBARNAME.test(m.t.slice(f.son, f.son + 60))) return null;
  const degisen = (k: KanunCapasi): boolean => DEGISEN_EKI.test(m.t.slice(Math.max(k.bas, k.son - 12), k.son));
  /** Önekli maddeyle kanunun arasına değişiklik dışında söz girmiş: madde ancak iyelik ekiyle o kanunundur ("Kanun'un itiraz konusu geçici 15. maddesi"), ek öndeki kanunun da olabilirse değildir. */
  const iyelikle = (i: number, soz: string): boolean => {
    const [dis, k] = [capalar[i - 1], capalar[i]!];
    const disinda = dis !== undefined && dis.tamlayan && dis.no !== k.no && TAMLAYAN_ARASI.test(m.t.slice(dis.son, k.bas));
    return k.tamlayan && IYELIKLI_MADDE.test(m.t.slice(f.bas, f.son + 14)) && !AYKIRI.test(soz) && !disinda;
  };
  /** Değiştirilen kanun: `a` yönelme ya da bulunma ekliyse ve araya maddesi girmediyse (`dogrudan`) kendisi; `a` değiştiren kanunsa hemen önündeki çapa ya da kendi maddesi yazılmamış tamlayan ekli önceki kanun. */
  const degistirilen = (dogrudan: boolean): KanunCapasi | null => {
    if (dogrudan && degisen(a!)) return a;
    let [i, bas] = [c - 1, a!.bas];
    const asil = capalar[i];
    if (asil !== undefined && asil.no !== null && asil.no === a!.no && /^[^\S\n]{0,3}\($/.test(m.t.slice(asil.son, bas))) {
      // Ayraçtaki kısa ad: "3402 sayılı … Kanunu'na (3402 sayılı Kanun) eklenen" değiştirilenin, "5831 sayılı … Kanun'la (5831 sayılı Kanun) değişik" değiştirenin kendisidir
      if (asil.tamlayan || degisen(asil)) return asil;
      [i, bas] = [i - 1, asil.bas];
    }
    const b = i < 0 ? null : capalar[i]!;
    if (b === null || bas - b.son > DEGISIKLIK_ARALIGI) return null;
    const soz = m.t.slice(b.son, bas);
    if (DEGISTIREN_ONCESI.test(soz)) return b;
    // "2942 sayılı Ana Kanun'a işlenemeyen, 4650 sayılı Kanun ile eklenen": hüküm değiştiren kanunda kalmıştır
    return (b.tamlayan || degisen(b)) && !CUMLE_SONU.test(soz) && !BASKA_METNIN.test(soz) && (onekli ? DEGISIKLIK_ARASI.test(soz) : !AYKIRI.test(soz)) && !/madde|(?<!\p{L})md?\.?[^\S\n]?\d|islenemeyen/u.test(soz) ? b : null;
  };
  if (onceki !== null && (a === null || onceki.f.bas >= a.son)) {
    const ara = m.t.slice(onceki.f.son, f.bas);
    if (ZINCIR_ARASI.test(ara)) {
      const ardi = m.t.slice(f.son, f.son + 80);
      // "Anayasa'nın 10. maddesi ile geçici 5. madde birlikte değerlendirildiğinde": Anayasa ölçüdür, iyelik eki olmayan önekli madde incelenen kanunundur
      if (onekli && onceki.kanun?.no === ANAYASA_SATIRI.no && /madde(?!si|leri)/.test(m.t.slice(f.bas, f.son + 14))) return null;
      return /(?<!\p{L})ile[^\S\n]{1,3}$/u.test(ara) && (ILE_DEGISTIRILEN.test(ardi) || (onekli && !IYELIKLI_MADDE.test(m.t.slice(f.bas, f.son + 14)) && ILE_KALDIRILAN.test(ardi))) ? null : onceki.kanun;
    }
    const satirBasi = (i: number): boolean => SATIR_BASI.test(m.t.slice(Math.max(0, i - 16), i));
    if (ara.length <= LISTE_SATIRI_AZAMI && ara.includes("\n") && satirBasi(f.bas) && satirBasi(onceki.f.bas)) return onceki.kanun;
    return a !== null && onceki.kanun === a && DEGISTIREN_ARA.test(ara) && (!onekli || YALNIZ_DEGISIKLIK.test(ara)) ? degistirilen(false) : null;
  }
  if (a === null || f.bas - a.son > 220) return null;
  const ara = m.t.slice(a.son, f.bas);
  if (cumleBiter(m, a, ara)) return null;
  if (BITISIK_ARA.test(ara) || (BASLIK_ARASI.test(ara) && basliktaki(m, a, f))) return a;
  if (DEGISTIREN_ARA.test(ara)) {
    if (!onekli) return ARAC_MADDE.test(ara) ? degistirilen(false) : a.tamlayan || /sayili/.test(ara) ? a : degistirilen(true);
    if (!YALNIZ_DEGISIKLIK.test(ara)) return iyelikle(c, ara) ? a : null;
    return !ARAC_MADDE.test(ara) && (a.tamlayan || degisen(a)) ? a : degistirilen(false);
  }
  const nitelemeMi = (i: number, soz: string): boolean => BITISIK_ARA.test(soz) || (capalar[i]!.tamlayan && NITELEME.test(soz) && !BASKA_METNIN.test(soz) && (onekli ? iyelikle(i, soz) : !AYKIRI_OLAN.test(soz)));
  if (/(?:baslikli|tasiyan)[^\S\n]{1,3}$/.test(ara)) {
    // Başlığın içinde geçen "Kanun" sözcüğü ("“Kanunun uygulanması” başlıklı") asıl kanun değildir: numarası bilinen en yakın çapaya bakılır.
    for (let i = c; i >= 0 && i > c - 3; i--) {
      const k = capalar[i]!;
      if (k.no === null) continue;
      const x = BASLIKLI_ARA.exec(m.t.slice(k.son, f.bas));
      return x !== null && nitelemeMi(i, x[1] ?? x[2]!) ? k : null;
    }
    return null;
  }
  return a.no !== null && nitelemeMi(c, ara) && !BASKA_TAMLAYAN.test(ara) ? a : null;
}

/**
 * Hiçbir kanuna bağlanamayan ifadenin aynı cümlede anılan kanunu: ondan önceki en yakın kanun (araya başka bir metin girmemişse). Noktalı virgül
 * cümleyi bitirmez ("307. maddesinde …; 309. maddesinde …"); kısaltılmış işaretin ("(m. 206/2-a)") ve liste maddesinin ("⏎- Madde 56") kanunu önceki cümlede de olabilir. Önceki "kanun" sözcüğü ancak tamlayansa ("Kanun'un …") sayılır: "kanun koyucu
 * 5. maddede" bir kanunu göstermez. `c`: ifadeden önce biten son çapanın indeksi.
 */
function cumledekiKanun(m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi): KanunCapasi | null {
  const cumleOtesi = KISA_ISARET.test(m.t.slice(f.bas, f.bas + 30)) || /\n[^\S\n]*[-•·–][^\S\n]*$/.test(m.t.slice(Math.max(0, f.bas - 16), f.bas));
  for (let i = c; i >= 0 && i > c - 4; i--) {
    const k = capalar[i]!;
    if (k.no === null && !k.tamlayan) continue;
    if (f.bas - k.son > BAGSIZ_UZAKLIGI) break;
    const ara = m.t.slice(k.son, f.bas);
    if ((!cumleOtesi && CUMLE_SONU.test(ara.replace(/;/g, ","))) || BASKA_METNIN.test(ara.replace(TIRNAKLI, " "))) break;
    return k;
  }
  return null;
}

/** İki kanunu tek madde listesine bağlayan söz: "GVK [ve] KDVK", "GVK [ya da] KDVK", "GVK[/]KDVK", "hem GVK [hem de] KDVK"; "GVK ya"da "ya" adın eki sanılır, geriye "da" kalır. " ;": iki atfın arasındaki çizgi (`ATIF_ARASI`). Grup 1: söz. */
const KANUN_BAGI = /^\)?(?:[^\S\n]{1,3}(ve|veya|ve\/veya|(?:ya )?da|yahut|ile|hem|hem de)[^\S\n]{1,3}|[^\S\n]{0,3}\/[^\S\n]{0,3}|[^\S\n]{1,3};[^\S\n]{1,3})$/u;
/** Tamlayandan başka bir hal eki almış kanun (katlanmış): "[Kanunda] ve İİK'nın 82 ve 83. maddeleri", "[GVK'da] hem KDVK'nın …". Sözü bitmiştir, ardındaki listeye ortak olmaz. */
const HALLI_KANUN = new RegExp(`(?:(?:kanun(?:un)?|yasa(?:sin)?)(?:a|c[ae]|y?l[ae]|y[aeiu]|d[ae](?:ki|n)?)|${KESME}${B}?(?!n?[iu]n$)\\p{L}+)$`, "u");
/** "GVK ve KDVK'nın [sırasıyla] 94 ve 29. maddeleri": ilk madde ilk kanunundur. */
const SIRASIYLA = /^(?:sirasiyla|sirayla|sirasi[^\S\n]ile)$/;
/**
 * "GVK ve KDVK'nın 94 ve 29. maddeleri": kendi maddesi yazılmamış kanunların hemen ardından gelen kanunun madde listesi. Liste hepsinin ortaktır ya da maddeler sırasıyla bölüşülmüştür; "sırasıyla" yazmıyorsa
 * hangisi olduğu bilinmez. Kanunları yazılış sırasıyla döner; liste tek kanununsa `null`. `bosta`: kanuna başka bir madde bağlanmadı.
 * "1424 sayılı Kanun ile 926 sayılı Kanun'un 5 ve 6. maddeleri"nde ilk kanun araçtır; "6830 sayılı Kanun ve 2942 sayılı Kanun'un mülga 16 ve 17. maddeleri"nde niteleme listeyi ikincisine bağlar.
 */
function ortakKanunlar(m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi, bosta: (k: KanunCapasi) => boolean): KanunCapasi[] | null {
  const kanunlar = [capalar[c]!];
  const ara = m.t.slice(kanunlar[0]!.son, f.bas).trim();
  if (f.isaretli || f.ogeler.length < 2 || (ara !== "" && !SIRASIYLA.test(ara))) return null;
  for (let i = c - 1; i >= 0; i--) {
    const [k, sonraki] = [capalar[i]!, kanunlar[0]!];
    if (k.no === null || k.no === sonraki.no || sonraki.bas - k.son > 16 || !bosta(k) || HALLI_KANUN.test(m.t.slice(k.bas, k.son))) break;
    const arasi = m.t.slice(k.son, sonraki.bas);
    const bag = KANUN_BAGI.exec(arasi);
    if (bag === null ? kanunlar.length === 1 || !/^\)?,[^\S\n]{1,3}$/.test(arasi) : bag[1] === "ile" && /(?:kanun|yasa)$/.test(m.t.slice(k.bas, k.son))) break;
    kanunlar.unshift(k);
  }
  return kanunlar.length > 1 ? kanunlar : null;
}

// --- yalnız sayaç: kanunu yanında yazmayan madde -------------------------------------------------------------------------------------
// Buradaki kurallar atıf üretmez: hangi kanunun kastedildiği yazımdan kesin değildir, ama çağıran "hepsi denetlendi" sanmamalıdır.

const BASKA_METIN = new RegExp(BASKA_METIN_ADI, "u");
/** Madde kanunun değil: aynı cümlede önünde başka bir metin adı ("Sözleşmenin feshe ilişkin 5. maddesi") ya da hemen önünde tamlayan ekli bir ad ("Derneğin 5. maddesi") var. */
function baskaMetninMaddesi(m: Metin, bas: number): boolean {
  const once = m.t.slice(Math.max(0, bas - BAGSIZ_UZAKLIGI), bas);
  let cumle = 0;
  for (const x of once.matchAll(CUMLE_SONLARI)) if (x[0] !== ";") cumle = x.index + 1;
  const soz = once.slice(cumle).replace(TIRNAKLI, " ");
  return BASKA_METIN.test(soz) || BASKA_TAMLAYAN.test(soz);
}
const satirBasinda = (m: Metin, bas: number): boolean => /(?:^|\n)[^\S\n]{0,8}(?:#{1,6}[^\S\n]{0,3})?(?:[-•·–]|\d{1,2}[.)])?[^\S\n]{0,3}$/.test(m.t.slice(Math.max(0, bas - 24), bas));
/** Satır başındaki maddenin ardı: "Madde 5 – Ücret" ya da yalnız "Madde 5". Sözleşmenin kendi başlığı da olabilir. */
const KENDI_BASLIGI = /^[^\S\n]{0,2}[–:.-][^\S\n]{0,3}\p{L}|^[^\S\n]{0,2}\n/u;

/** Maddenin ardında başlık başlıyor (özgün yazımda): "Madde 10. Yetki", "MADDE 5 – (1)", "Madde 7 Gizlilik". "Madde 27 uyarınca"da başlamaz. Grup 1: başlığı ayıran im. */
const BASLIK_ARDI = /^[^\S\n]{0,2}([.:)–-][^\S\n]{0,3})?(?:\(\d{1,2}\)|\n?["“«(]?\p{Lu}\p{L})/u;
/** Küçük harfli başlık ancak imden sonra ("Madde 10. yetki", "Madde 10 - yetki"). Katlanmış metinde, maddenin son karakterinden başlayarak. */
const KUCUK_BASLIK = new RegExp(`^(?:\\.|[^.]${B}{0,2}[:)–-])${B}{1,3}${BASLIK_SOZU}`, "u");
/** Maddenin ardında başlık değil, yeni bir madde var: "KVKK m. 5⏎Madde 5 – Gizlilik", "(HMK m. 17)⏎MADDE 17 – …". */
const YENI_MADDE_ARDI = /^[^\p{L}\d]{0,8}(?:(?:gecici|mukerrer|ek)[^\S\n]{1,3})?(?:madde|mad|md|m)(?!\p{L})[^\S\n]?[.:]?[^\S\n]{0,3}\d/u;
/** Ardında başlık gelen tek maddenin öneki ve numarası ("Madde 10. Yetki" → " 10", "10. Madde Yetki" → " 10", "Geçici Madde 2 – Süre" → "geçici 2"), değilse `null`. Başlık kanun adıyla başlıyorsa ("m. 27 TBK") ters yazılmış atıf olabilir: ancak im varsa ve ad sürüyorsa başlıktır ("Madde 27 – KVKK Kapsamında Yükümlülükler"; "Madde 5 – KVKK" değil). */
function baslikOku(m: Metin, capalar: readonly KanunCapasi[], f: MaddeIfadesi): { onek: string; sayi: number } | null {
  const o = f.ogeler[0]!;
  if (f.supheli === true || f.ogeler.length !== 1 || f.dusen !== undefined || o.ozel !== null || o.bolu || !(f.isaretli || /^\d{1,3}\.?[^\S\n]{0,2}madde$/.test(m.t.slice(f.bas, f.son)))) return null;
  const ardi = BASLIK_ARDI.exec(m.oz.slice(f.son, f.son + 12));
  if (YENI_MADDE_ARDI.test(m.t.slice(f.son, f.son + 24)) && !(ozgunSatirBasinda(m, f.bas) && m.t[f.son] === "\n")) return null; // "Madde 1. Amaç⏎TBK⏎Madde 2⏎Madde 3": satırı yalnız maddeden oluşan 2 de sıradadır
  if (ardi === null && !KUCUK_BASLIK.test(m.t.slice(f.son - 1, f.son + 16))) return null;
  const k = capalar[ilkIndeks(capalar, f.son)];
  const kanunla = k !== undefined && YANYANA.test(m.t.slice(f.son, k.bas));
  return kanunla && ((ardi !== null && ardi[1] === undefined && m.t[f.son - 1] !== ".") || /^[^\S\n]{0,3}(?:\n|$)/.test(m.t.slice(k.son, k.son + 4))) ? null : { onek: o.onek, sayi: o.sayi };
}

/** Madde özgün metinde satır başında: "Uyuşmazlıkta TTK,⏎[Madde 3]. Konu"da satır cümle içinde bölünmüş sayılıp birleştirilmiştir. */
function ozgunSatirBasinda(m: Metin, bas: number): boolean {
  const satir = m.satirlar[ilkIndeks(m.satirlar, bas + 1) - 1]?.bas ?? 0;
  return satirBasinda(m, bas) || (bas - satir <= 12 && /^[^\p{L}\d]*$/u.test(m.t.slice(satir, bas)));
}
/** Maddenin işaret sözü, yazıldığı gibi: "Madde", "MADDE", "m". */
function isaretSozu(m: Metin, f: MaddeIfadesi): string {
  const x = /(?<!\p{L})(?:madde|mad|md|m)(?!\p{L})/u.exec(m.t.slice(f.bas, f.son));
  return x === null ? "" : m.oz.slice(f.bas + x.index, f.bas + x.index + x[0].length);
}
/**
 * Numarası belgenin önceki maddesininkinden bir fazla olan başlık onun devamı mı? Satırları duran metinde belgenin maddesi satır başındadır: "Madde 4 – Kişisel Veriler⏎Dayanak: KVKK m. 5⏎Madde 5 – Gizlilik"te
 * "m. 5" KVKK'nındır. Satır sonu kalmamış metinde işaret sözü harfi harfine aynıdır: "Madde 9. Uygulanacak hukuk: TBK Madde 10. Yetki".
 */
function diziSurer(m: Metin, onceki: MaddeIfadesi, f: MaddeIfadesi): boolean {
  const [a, b] = [isaretSozu(m, onceki), isaretSozu(m, f)];
  let i = ilkIndeks(m.satirlar, onceki.son);
  if (i < m.satirlar.length && m.satirlar[i]!.bas - onceki.son <= 3) i++; // "Madde 9⏎Uygulanacak hukuk: …": başlığın kendi satır sonu
  const altta = i < m.satirlar.length && m.satirlar[i]!.bas <= f.bas;
  return altta ? katla(a) === katla(b) && ozgunSatirBasinda(m, f.bas) : a === b;
}
/** Başlık satırı kanun adıyla bitiyor: "m. 49 – Haksız fiil (TBK)", "Madde 5: İşleme şartları – KVKK". Alıntılanmış kanun maddesi de olabilir. "Madde 9. Uygulanacak hukuk: TBK" ve "MADDE 2 – (1) Bu Yönetmelik, 6698 sayılı Kanun"da kanun maddenin sözüdür. */
function sonundakiKanun(m: Metin, capalar: readonly KanunCapasi[], f: MaddeIfadesi): KanunCapasi | null {
  const satir = /^[^\n]*/.exec(m.t.slice(f.son, f.son + 200))![0];
  const k = capalar[ilkIndeks(capalar, f.son + satir.length) - 1];
  if (k === undefined || k.bas <= f.son || !/^[^\S\n]?[)\]]?[^\S\n.;,]{0,3}$/.test(m.t.slice(k.son, f.son + satir.length))) return null;
  const once = m.t.slice(f.son, k.bas);
  return /[([][^\S\n]?$/.test(once) || (/\p{L}(?:[^\S\n]?,|[^\S\n][–-])[^\S\n]{1,3}$/u.test(once) && !BASKA_METIN.test(once)) ? k : null;
}
/** Belgenin adıyla biten başlık (katlanmış): "KİRA [SÖZLEŞMESİ]", "KVKK Aydınlatma [Metni]", "KVKK [Politikası]". */
const BELGE_ADIYLA_BITEN = new RegExp(
  `(?:(?:${BASKA_METIN_ADI})\\p{L}{0,8}|(?<!\\p{L})(?:metin|metni|metinleri|politikasi?|taahhutname(?:si)?|form(?:u|lari)?|beyan(?:i|lari|namesi)?|muvafakatname(?:si)?|proseduru?|rehberi?|tutanagi?))[^\\p{L}\\n]{0,12}$`,
  "u",
);
const DAYANAK_KOKU = "(?:kapsam|uyarin|gereg|cercev|tabi(?!\\p{L})|uygun|dayan)";
/** Başlıkta kanunun ardında, onu belgenin dayanağı yapan söz: "KVKK [kapsamında] …", "4857 sayılı İş Kanunu['na tabi] …". */
const DAYANAK_SOZU = new RegExp(`^(?:${KESME}?\\p{L}{1,4})?${B}{1,3}${DAYANAK_KOKU}`, "u");
/** Satır dayanak sözüyle bitiyor (katlanmış): "TMK [uyarınca]", "KVKK'ya [uygun olarak]". */
const DAYANAKLA_BITEN = new RegExp(`(?<!\\p{L})${DAYANAK_KOKU}\\p{L}*(?:${B}{1,3}olarak)?$`, "u");
/**
 * Kanunun geçtiği satır belgenin başlığı ("KVKK Kapsamında Veri İşleme Sözleşmesi⏎Madde 1 – Taraflar") ya da başlığın altında ("KİRA SÖZLEŞMESİ⏎Dayanak: TBK⏎Madde 1 – Taraflar"). Altındaki maddeler belgenindir.
 * Belge 1'den başlar: `ilk` başka bir maddeyse satır kanundan alıntıyı tanıtıyordur ("TBK uyarınca⏎Madde 49 – Haksız fiil", "TBK'nın kira sözleşmesine ilişkin hükümleri:⏎Madde 299. Tanımı",
 * "7036 sayılı Kanun uyarınca⏎Geçici Madde 1 – …"). Dayanak sözüyle biten satırın hemen altında madde varsa 1 de alıntıdır ("TMK uyarınca⏎Madde 1 – …"); arada belgenin adı varsa değildir
 * ("KVKK Uyarınca⏎AYDINLATMA METNİ⏎Madde 1 – …").
 */
function belgeBasligiMi(m: Metin, k: KanunCapasi, ilk: MaddeIfadesi): boolean {
  if (ilk.ogeler[0]!.sayi !== 1 || ilk.ogeler[0]!.onek !== "") return false;
  const i = ilkIndeks(m.satirlar, k.bas + 1);
  const [ust, bas, alt] = [m.satirlar[i - 2]?.bas ?? 0, m.satirlar[i - 1]?.bas ?? 0, m.satirlar[i]?.bas ?? m.t.length];
  const sonra = m.t.slice(k.son, Math.min(alt, k.son + 160)).trimEnd();
  const soz = `${m.t.slice(Math.max(bas, k.bas - 160), k.bas).replace(/^.*[.!?;][^\S\n]/su, "")} ${sonra}`;
  const tanitim = /[.:!?]$/.test(sonra) || (DAYANAKLA_BITEN.test(sonra) && /^[^\p{L}\d]*$/u.test(m.t.slice(alt, ilk.bas)));
  return BASKA_METIN.test(soz) || BELGE_ADIYLA_BITEN.test(soz) || (DAYANAK_SOZU.test(sonra) && !tanitim) || BELGE_ADIYLA_BITEN.test(m.t.slice(Math.max(ust, bas - 160), bas).trimEnd());
}
/** Maddenin üstündeki satır kanunla başlayan bir başlık ("TBK hükümleri⏎Madde 49. Haksız fiil"), onu tanıtan söz ("Dayanak, TBK'nın ilgili hükümleri:") ya da hemen üstünde kanunla biten satır ("İlgili mevzuat: TBK"). Cümleyse ("TBK hükümleri uygulanır.") ya da arada boş satır varsa ("Dayanak: TBK⏎⏎Madde 5 – Ücret") değil. */
const ustundekiKanun = (m: Metin, k: KanunCapasi | undefined, f: MaddeIfadesi): KanunCapasi | null =>
  k !== undefined && f.bas - k.son <= 100 && /^[^\n.!?]{0,60}\n[^\p{L}\d]{0,12}$/u.test(m.t.slice(k.son, f.bas)) && (ozgunSatirBasinda(m, k.bas) || /[.!?;][^\S\n]{1,2}$/.test(m.t.slice(Math.max(0, k.bas - 4), k.bas)) || /:[^\S\n]{0,3}\n|^[^\S\n]?[,–-]?\n(?![^\S\n])/.test(m.t.slice(k.son, f.bas))) && !belgeBasligiMi(m, k, f) ? k : null;

/** Maddeyle, ardında yazan kanunun arasında en çok bu kadar karakter olabilir: "5. maddeye göre KVKK …". */
const ARDINDAKI_UZAKLIGI = 60;
/** Maddeyle ardındaki kanun arasında söz yok: "Madde 5 – KVKK", "5. madde, 6698 sayılı KVKK", "m. 49⏎TBK uyarınca". */
const YANYANA = /^(?:[^\S\n]|[,;(:|/–-]){0,5}\n?[^\S\n]{0,3}$/;
/** Maddeden sonra, aynı cümlede yazılmış kanun: araya başka madde girmemiş, kendi maddesi (`dolu`) yok. "Madde 5 – KVKK Kapsamında Yükümlülükler" sözleşme başlığıdır. */
function ardindakiKanun(m: Metin, capalar: readonly KanunCapasi[], dolu: ReadonlyMap<KanunCapasi, boolean>, f: MaddeIfadesi, sonrakiMadde: number): { kanun: KanunCapasi; yanyana: boolean } | null {
  const k = capalar[ilkIndeks(capalar, f.son)];
  if (k === undefined || k.no === null || dolu.has(k) || sonrakiMadde < k.bas || k.bas - f.son > ARDINDAKI_UZAKLIGI || (f.isaretli && m.t[f.son - 1] === ".")) return null;
  const ara = m.t.slice(f.son, k.bas);
  const yanyana = YANYANA.test(ara);
  if (!yanyana && (CUMLE_SONU.test(ara) || BASKA_METIN.test(ara))) return null;
  const baslik = f.isaretli && TERS_ARA.exec(ara)?.[1] !== undefined && /^[^\S\n]{0,3}[^\s;,.)|]/.test(m.t.slice(k.son, k.son + 8)) && satirBasinda(m, f.bas);
  return baslik ? null : { kanun: k, yanyana };
}

/** Kanunu başlığında yazan bölüm. Alt başlık üsttekinin kanununu sürdürür ("## KVKK⏎⏎### Madde 5"), başka bir metnin başlığı ("### Sözleşme") keser. Yalnız kanun adından oluşan satır da başlıktır; etkisi `son`da biter. */
type Bolum = { bas: number; son: number; kanun: KanunCapasi | null };
const BASLIK_SATIRI = /(?<=^|\n)[^\S\n]{0,3}(#{1,6})[^\S\n]{1,3}(?=\S)/g;
function bolumleriBul(m: Metin, capalar: readonly KanunCapasi[]): Bolum[] {
  const bolumler: Bolum[] = [];
  const ustler: { duzey: number; kanun: KanunCapasi | null }[] = [];
  for (const x of m.t.matchAll(BASLIK_SATIRI)) {
    const duzey = x[1]!.length;
    while (ustler.length > 0 && ustler[ustler.length - 1]!.duzey >= duzey) ustler.pop();
    const bas = x.index + x[0].length;
    const satir = /^[^\n]*/.exec(m.t.slice(bas, bas + 100))![0];
    const k = capalar[ilkIndeks(capalar, bas)];
    const kendi = k !== undefined && k.no !== null && k.bas < bas + satir.length ? k : null;
    const kanun = kendi ?? (BASKA_METIN.test(satir) ? null : (ustler[ustler.length - 1]?.kanun ?? null));
    ustler.push({ duzey, kanun });
    bolumler.push({ bas, son: Number.POSITIVE_INFINITY, kanun });
  }
  for (const k of capalar) {
    if (k.no !== null && satirBasinda(m, k.bas) && /^[)\]"”'’]{0,2}[^\S\n]{0,2}[:;,–-]?[^\S\n]{0,2}\n/.test(m.t.slice(k.son, k.son + 10))) bolumler.push({ bas: k.bas, son: k.son + LISTE_SATIRI_AZAMI, kanun: k });
  }
  return bolumler.sort((a, b) => a.bas - b.bas);
}

/**
 * Önceki cümledeki ya da paragraftaki kanun: "KVKK açık rızayı arar. Madde 5 bunu düzenler." Yeni paragrafta başlık gibi duran madde ("Dayanak: TBK⏎⏎Madde 5 – Ücret") ancak tanıtan satırdan ("KVKK'nın
 * ilgili hükümleri:") ya da kanunla biten satırın hemen altında ("Uygulanacak hukuk: TBK⏎Madde 10. Yetki") onun olabilir. `c`: `f`den önce biten son çapanın indeksi. `belgenin`: maddenin belgenin
 * kendi maddesi olup olmadığı soruluyor; "Madde 10. Yetki" de başlıktır.
 */
function oncekiCumleninKanunu(m: Metin, capalar: readonly KanunCapasi[], c: number, f: MaddeIfadesi, belgenin = false): KanunCapasi | null {
  for (let i = c; i >= 0 && i > c - 4; i--) {
    const k = capalar[i]!;
    if (k.no === null && !k.tamlayan) continue;
    if (f.bas - k.son > BAGSIZ_UZAKLIGI) return null;
    const ara = m.t.slice(k.son, f.bas);
    if (BASKA_METIN.test(ara.replace(TIRNAKLI, " "))) return null;
    const baslik = satirBasinda(m, f.bas) && (KENDI_BASLIGI.test(m.t.slice(f.son, f.son + 8)) || (belgenin && BASLIK_ARDI.test(m.oz.slice(f.son, f.son + 12))));
    return baslik && !/:[^\S\n]{0,3}\n[^\n]{0,24}$|^[^\S\n]?[,–-]?\n(?![^\S\n])[^\n]{0,24}$/.test(ara) ? null : k;
  }
  return null;
}

/** "KVKK m. 5.2", "md. 5.2.f", "KVKK'nın 5.2. maddesi", "m. 5¹": noktadan sonrası fıkra, üst simge dipnot olabilir; bağlanmaz. Gruplar: madde numarası. */
const NOKTALI_MADDE = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:madde|mad|md|m)(?:\\.|:)?${B}{0,3}(\\d{1,4})(?:(?:\\.\\d{1,2}){1,3}(?!\\p{N}|\\.\\p{N})|[\u00B9\u00B2\u00B3\u2070\u2074-\u2079]{1,3}(?!\\p{N}))|(\\d{1,4})(?:\\.\\d{1,2}){1,3}\\.?${B}{0,2}${KESME}?(?:i?nci|u?ncu)?${B}{0,3}madde)`, "gu");
const BIRLER = ["bir", "iki", "uc", "dor", "bes", "alti", "yedi", "sekiz", "dokuz"] as const;
const ONLAR = ["on", "yirmi", "otuz", "kirk", "elli", "altmis", "yetmis", "seksen", "doksan"] as const;
/**
 * Maddenin yazıyla sırası (katlanmış): "[beşinci] maddesi", "[yüz kırk dördüncü] maddesi", "geçici [birinci] madde", "[üçüncü] ve geçici 3. maddeleri". Maddeden sonra gelen sıra fıkranındır
 * ("5. maddesinin birinci ve 6. maddesinin …"). Gruplar: yüzlerin çarpanı, yüz, onlar, birler.
 */
const SOZLE_MADDE = new RegExp(
  `(?<!\\p{L}|madde\\p{L}{0,8}${B}{1,3})(?:((?:iki|uc|dort|bes|alti|yedi|sekiz|dokuz)${B}{0,3})?(yuz)${B}{0,3})?(?:(${ONLAR.join("|")})${B}{0,3})?(?:(${BIRLER.join("|")})(?:inci|nci|uncu|duncu)|(?<=(?:on|otuz|yuz)${B}{0,3})uncu|(?<=(?:kirk|elli|yirmi|altmis|yetmis|seksen|doksan)${B}{0,3})(?:inci|nci))` +
    `(?=${B}{1,3}madde(?!ler)|(?:(?:${B}{0,2},${B}{0,2}|${B}{1,3}(?:ve|veya|ile|ila)${B}{1,3})(?:(?:gecici|ek|mukerrer)${B}{1,3})?(?:\\d{1,4}(?!\\p{N})\\.?|(?:(?:${ONLAR.join("|")})${B}{1,3})?\\p{L}{2,12}nc[iu])){0,8}${B}{1,3}maddeler)`,
  "gu",
);
function sozdenSayi([, carpan, yuz, on, bir]: RegExpMatchArray): number {
  const birlik = (soz: string | undefined): number => (soz === undefined ? 0 : BIRLER.findIndex((b) => soz.startsWith(b)) + 1);
  return (yuz === undefined ? 0 : 100 * Math.max(1, birlik(carpan))) + 10 * (ONLAR.findIndex((o) => o === on) + 1) + birlik(bir);
}
/** Maddenin yazıyla sırasını rakama çevirir: "HMK'nın beşinci maddesi" → "HMK'nın 5. maddesi". Bütün kurallar rakamla yazılmış gibi işler; atfın gösterilen sözünde de rakam görünür. */
function siralariRakamla(s: string): string {
  const t = katla(s);
  if (t.length !== s.length) return s;
  let [cikti, son] = ["", 0];
  for (const x of t.matchAll(SOZLE_MADDE)) {
    cikti += `${s.slice(son, x.index)}${sozdenSayi(x)}.`;
    son = x.index + x[0].length;
  }
  return son === 0 ? s : cikti + s.slice(son);
}

/** Tablo hücresindeki madde: "5", "5/1", "geçici 3". */
const TABLO_MADDESI = new RegExp(`^((?:${ONEK})?\\d{1,4})(?:[/.,;–'’-]|${B}|$)`, "u");
/** "Madde" sütunu olan tablonun satırları: "| 5 | İşleme şartları |". Kanun satırın kendisinde, bölümün başlığında (`bolumKanunu`) ya da tablonun hemen üstündeki satırda yazar. */
function tabloMaddeleri(m: Metin, capalar: readonly KanunCapasi[], bolumKanunu: (konum: number) => KanunCapasi | null): { kanun: KanunCapasi; madde: string }[] {
  const maddeler: { kanun: KanunCapasi; madde: string }[] = [];
  if (!m.t.includes("|")) return maddeler;
  /** Madde sütununun sırası (yoksa -1); `null`: tablonun dışındayız. */
  let sutun: number | null = null;
  let ust: KanunCapasi | null = null;
  let onceki = { bas: 0, son: 0 };
  let bas = 0;
  for (const satir of m.t.split("\n")) {
    const son = bas + satir.length;
    if (satir.includes("|")) {
      const hucreler = satir.split("|").map((h) => h.trim());
      if (sutun === null) {
        sutun = hucreler.findIndex((h) => /^(?:ilgili )?madde(?:si|ler|leri)?(?: ?(?:no|numarasi|nosu))?\.?$/.test(h));
        const k = capalar[ilkIndeks(capalar, onceki.son) - 1];
        ust = bolumKanunu(bas) ?? (k !== undefined && k.no !== null && k.bas >= onceki.bas && !BASKA_METIN.test(m.t.slice(k.son, onceki.son)) ? k : null);
      } else {
        const no = TABLO_MADDESI.exec(hucreler[sutun] ?? "")?.[1];
        if (no !== undefined && !BASKA_METIN.test(satir)) {
          let i = ilkIndeks(capalar, bas);
          while (i < capalar.length && capalar[i]!.bas < son && capalar[i]!.no === null) i++;
          const kanun = i < capalar.length && capalar[i]!.bas < son ? capalar[i]! : ust;
          if (kanun !== null) maddeler.push({ kanun, madde: no });
        }
      }
    } else if (satir.trim() !== "") {
      sutun = null;
      onceki = { bas, son };
    }
    bas = son + 1;
  }
  return maddeler;
}

/** Belgenin kendi maddelerinin sırası süren dizisi. `kanun`: maddeler bu kanundan alıntılanmış da olabilir ("TBK hükümleri⏎Madde 49. …", "m. 49 – Haksız fiil (TBK)"): bağlanmaz, sayılır. */
type KendiDizi = { uyeler: MaddeIfadesi[]; kanun: KanunCapasi | null };

/** Metinde "-" ya da "ila" ile yazılan madde aralığı: yalnız uçları atıftır. */
export type MaddeAraligi = { no: string; bas: string; son: string };
const ARALIK_AZAMI = 10;

/** Kanun atıfları ve atfa çevrilemeyen madde anışlarının (kanun adı + madde) sayısı: kanununun numarası çözülemeyen, ayıklanmayan türden ya da kanununa bağlanamayan madde. */
function kanunAdaylari(metin: Metin): { adaylar: Aday[]; cozulemeyen: number; araliklar: MaddeAraligi[]; kesilenAralik: number } {
  const capalar = kanunCapalariniBul(metin);
  const m: Metin = { ...metin, numaralar: satirNumaralari(metin, capalar) };
  const adaylar: Aday[] = [];
  const cozulemeyen = new Set<string>();
  const araliklar = new Map<string, MaddeAraligi>();
  if (capalar.length === 0) return { adaylar, cozulemeyen: 0, araliklar: [], kesilenAralik: 0 };
  /** `zincir`: ifade kanuna bir önceki maddenin devamı olarak bağlandı. İfadenin ilk maddesinden sonrakiler her zaman devamdır. */
  const yaz = (kanun: KanunCapasi, { bas, son, ogeler }: Aralik & { ogeler: readonly MaddeOgesi[] }, zincir = false): void => {
    for (const [i, o] of ogeler.entries()) {
      if (kanun.no === null || o.ozel !== null) cozulemeyen.add(`${kanun.anahtar}|${o.ozel ?? ""}|${o.madde}`);
      else {
        const uc = o.aralikSonu;
        const bitis = typeof uc === "number" ? (o.onek === "" ? String(uc) : `${o.onek} ${uc}`) : uc?.ozel === null ? uc.madde : null;
        // Ardışık iki maddede ("344-345") arada denetlenmeyen yoktur; ikinci uç okunamadıysa kendisi de denetlenmemiştir.
        if (bitis !== null && (typeof uc === "number" ? uc > o.sayi : uc!.sayi > o.sayi + 1)) araliklar.set(`${kanun.no}|${o.madde}|${bitis}`, { no: kanun.no, bas: o.madde, son: bitis });
        adaylar.push({
          bas: o.bas,
          atif: { tur: "kanun", no: kanun.no, madde: o.madde, ...(o.fikra === null ? {} : { fikra: o.fikra }) },
          yer: { bas: Math.min(kanun.bas, bas), sahip: kanun, numara: { bas: i === 0 ? bas : o.bas, son: i === ogeler.length - 1 ? Math.max(son, o.son) : o.son } },
          ...(o.gecersizFikra ? { gecersizFikra: true as const } : {}),
          ...(kanun.tablodaki === undefined ? {} : { tablodaki: kanun.tablodaki }),
          ...(zincir || i > 0 ? { zincir: true as const } : {}),
        });
      }
    }
  };

  const ifadeler = [...maddeIfadeleriniBul(m), ...imliIfadeleriBul(m, capalar)].sort((a, b) => a.bas - b.bas);
  /** Hemen ardında madde ifadesi olan çapalar ve o ifadenin çoğul olup olmadığı. */
  const bitisik = new Map<KanunCapasi, boolean>();
  /** `bagla`: madde, ardındaki kanuna bağlanabilir. */
  const bagsiz: { f: MaddeIfadesi; c: number; ters: SonrakiKanun | null; bagla: boolean }[] = [];
  /** Kanunu belli ama madde olduğu kesin olmayan sayılar. */
  const supheliSayilar: { kanun: KanunCapasi; ogeler: readonly MaddeOgesi[] }[] = [];
  const dusenAl = (kanun: KanunCapasi, dusen: MaddeOgesi | undefined): void => {
    if (dusen !== undefined && capalar[ilkIndeks(capalar, dusen.bas)]?.bas !== dusen.bas) supheliSayilar.push({ kanun, ogeler: [dusen] }); // "m. 49, 765 TCK": sayı sonraki kanunun numarasıdır
  };
  /** Her ifadenin ardındaki kanun. Sondan başa: kanunun dolu olup olmadığı, ardındaki maddenin çekişmeli olup olmadığına bağlıdır. */
  const tersler = new Array<SonrakiKanun | null>(ifadeler.length).fill(null);
  for (let i = ifadeler.length - 1; i >= 0; i--) tersler[i] = sonrakiKanunuBul(m, capalar, ifadeler[i]!, ifadeler[i + 1], tersler[i + 1] ?? null);
  const uzunIsaretli = (f: MaddeIfadesi): boolean => f.isaretli && !KISA_ISARET.test(m.t.slice(f.bas, f.bas + 30));
  let bolumler: Bolum[] | undefined;
  const bolumKanunu = (konum: number): KanunCapasi | null => {
    const b = (bolumler ??= bolumleriBul(m, capalar))[ilkIndeks(bolumler, konum + 1) - 1];
    return b !== undefined && konum < b.son ? b.kanun : null;
  };
  /** Ardındaki kanuna bağlanabilecek yazım: ayraçsız yazımda yalnız kısaltılmış işaret. */
  const tersBaglanir = (f: MaddeIfadesi, ters: SonrakiKanun | null): ters is SonrakiKanun & { kanun: KanunCapasi } =>
    ters !== null && ters.kanun !== null && f.isaretli && f.supheli !== true && !(ters.guc === 0 && uzunIsaretli(f));
  let c = -1;
  /** Satır içi numaralı listenin kanunu: "[6638 sayılı Kanun]'un; 1- 1. maddesi, 2- …". */
  let listeKanunu: KanunCapasi | null = null;
  /** Belgenin (sözleşmenin) kendi maddelerinin sonuncusu: satır başında başlık gibi duran, hiçbir kanunun olmayan "Madde 9. …". Sıradaki "Madde 10. …" da belgenindir, arada hangi kanun anılırsa anılsın. */
  let kendiMaddesi: { f: MaddeIfadesi; onek: string; sayi: number; dizi: KendiDizi } | null = null;
  const basliklar = ifadeler.map((f) => baslikOku(m, capalar, f));
  /** Hemen önünde kanun yazmayan son başlığın sırası: "Madde 15. …: TBK Madde 16. Kanuna aykırı …⏎[Madde 16. Uygulanacak Hukuk]". Aynı numaralı önceki söz belgenin maddesi değildir. */
  const sonBaslik = new Map<string, number>();
  for (const [i, f] of ifadeler.entries()) {
    const [b, k] = [basliklar[i]!, capalar[ilkIndeks(capalar, f.bas) - 1]];
    if (b !== null && (k === undefined || k.son > f.bas || !/^[^\S\n]{0,3}$/.test(m.t.slice(k.son, Math.min(f.bas, k.son + 5))) || f.bas - k.son > 3)) sonBaslik.set(`${b.onek}|${b.sayi}`, i);
  }
  for (const [i, f] of ifadeler.entries()) {
    const b = basliklar[i]!;
    if (b !== null && (sonBaslik.get(`${b.onek}|${b.sayi}`) ?? i) > i && YENI_MADDE_ARDI.test(m.t.slice(f.son, f.son + 24))) basliklar[i] = null; // "Dayanak: KVKK,⏎[Madde 5]⏎Madde 5 – Gizlilik"
  }
  const diziler: KendiDizi[] = [];
  const oncekiler: BagliIfade[] = [];
  /** Bir önceki ifade önündeki kanuna bağlanmadıysa onun ardındaki kanun. */
  let oncekininSonraki: SonrakiKanun | null = null;
  /** Bir önceki ifadenin, ardında yazdığı için bağlandığı kanun ("m. 5 KVKK, m. 49 TBK"de KVKK). */
  let oncekiTers: KanunCapasi | null = null;
  for (const [i, f] of ifadeler.entries()) {
    while (c + 1 < capalar.length && capalar[c + 1]!.son <= f.bas) c++;
    let bag = f.supheli === true ? null : kanununuBul(m, capalar, c, f, oncekiler);
    const baslik = basliklar[i]!;
    if (baslik !== null && kendiMaddesi !== null && baslik.onek === kendiMaddesi.onek && baslik.sayi === kendiMaddesi.sayi + 1 && diziSurer(m, kendiMaddesi.f, f) && (bag === null || sonundakiKanun(m, capalar, f)?.no !== bag.kanun.no) && (ozgunSatirBasinda(m, f.bas) || (sonBaslik.get(`${baslik.onek}|${baslik.sayi}`) ?? i) <= i)) {
      const onceki = bagsiz[bagsiz.length - 1];
      if (bag !== null && onceki !== undefined && onceki.f === ifadeler[i - 1] && onceki.ters?.kanun === bag.kanun) {
        onceki.bagla = true; // "Dayanak: m. 6 TBK. Madde 6. Teslim": kanun önündeki maddenindir
        bitisik.set(bag.kanun, false);
        bagsiz.push({ f, c, ters: null, bagla: false });
      } else if (bag !== null) {
        supheliSayilar.push({ kanun: bag.kanun, ogeler: f.ogeler }); // "Madde 2. Taraflar⏎TBK⏎Madde 3. Konu": kanunun hemen ardında; sessiz de kalmaz
        bitisik.set(bag.kanun, false); // "TBK 17. Madde Süre": aşağıda çıplak sayı olarak da okunmasın
      } else bagsiz.push({ f, c, ters: null, bagla: false });
      const { dizi }: { dizi: KendiDizi } = kendiMaddesi;
      dizi.uyeler.push(f);
      dizi.kanun ??= sonundakiKanun(m, capalar, f);
      kendiMaddesi = { f, ...baslik, dizi };
      [oncekiTers, oncekininSonraki] = [null, null];
      oncekiler.push({ f, kanun: null });
      continue;
    }
    let ters = tersler[i] ?? null;
    // Önünde kanun yokken: "Madde 5 – KVKK Kapsamında Yükümlülükler" sözleşme başlığıdır, "Yönetmelik madde 5, 6698 sayılı Kanun"da madde yönetmeliğindir
    if (bag === null && ((ters?.ayrac !== undefined && uzunIsaretli(f)) || BASKA_METIN_ONCESI.test(m.t.slice(Math.max(0, f.bas - 40), f.bas)))) ters = null;
    /** Aynı cümlede maddeden önce yazılmış, bir önceki maddenin olmayan kanun. */
    const yarisan: KanunCapasi | null = c < 0 || capalar[c] === oncekiTers || f.bas - capalar[c]!.son > BAGSIZ_UZAKLIGI || CUMLE_SONU.test(m.t.slice(capalar[c]!.son, f.bas)) ? null : capalar[c]!;
    const sozle: boolean = bag === null && f.isaretli && f.supheli !== true && yarisan !== null && sozleBagli(m, capalar, c, f);
    if (sozle) bag = { kanun: yarisan!, zincir: false };
    if (bag !== null && ters?.sozlu === true) ters = null;
    // Virgülden sonraki kanun, aynı cümlede daha önce başka bir kanun yazılmışken maddeyi almaz: "KVKK sisteminde m. 5, TBK sisteminde m. 49"
    let bagla: boolean = ters !== null && ters.bos && ters.kesin && !ters.sozlu && (ters.guc < 2 || yarisan === null) && !(ters.kanun !== null && KANUNA_AYKIRI.test(m.t.slice(ters.kanun.son - 4, ters.kanun.son + 20)));
    if (bag !== null && ters !== null && ters.bos) {
      // İki yanında da kanun var: madde, ayracı zayıf olanınındır ("m. 5 KVKK, m. 49 TBK"). Ardındaki öndekinden uzak değilse ("KVKK m. 5 ve m. 49 – TBK", "madde 5, 6698 sayılı Kanun, madde 49, 6098 sayılı Kanun")
      // ya da yeni bir söze başlıyorsa ("KVKK m. 5, m. 6 TBK'nın genel hükümleri") bağlanmaz. Başlık altındaki satırın açıklaması ("TCK⏎- m. 136 – KVKK'ya aykırı paylaşım") ve eğik çizgiden sonraki
      // söz ("TBK m. 49, m. 50 / TTK hükümleri") maddeyi önündeki kanundan ayırmaz.
      const oncekiSon = oncekiler[i - 1]?.f.son ?? 0;
      const dogrudan = c >= 0 && capalar[c]!.son >= oncekiSon;
      const oncesi = m.t.slice(dogrudan ? capalar[c]!.son : oncekiSon - (m.t[oncekiSon - 1] === ")" ? 1 : 0), f.bas); // "(m. 49/1-a) m. 5 KVKK": ayraç bentle birlikte okunmuştur
      const guc: number = sozle ? BAGLAYAN_GUCU : ayracGucu(oncesi);
      const zayif: boolean = ters.kesin && ters.guc < guc;
      const aciklama = ters.ardindan === "soz" && (ters.ayrac === "/" || oncesi.includes("\n"));
      const esit =
        oncekininSonraki?.kanun === bag.kanun
          ? esitYakin(bag.kanun, Math.max(guc, 1), ters) // boşlukla ayraç burada denktir: "m. 5 KVKK. m. 49 (TBK)"
          : ters.kanun !== null && ters.ardindan !== "madde" && !aciklama && (esitYakin(bag.kanun, guc, ters) || (sozle && ters.guc === 2 && /^\d/.test(m.t.slice(ters.kanun.bas, ters.kanun.bas + 1)))); // "KVKK kapsamında madde 49, 6098 sayılı Kanun"
      if ((zayif || esit) && !(dogrudan && bag.kanun.tamlayan)) {
        bag = null;
        bagla = zayif && ters.kanun?.tamlayan !== true && (ters.guc < 2 || (oncekiTers !== null && capalar[c] === oncekiTers));
      }
    }
    // "1- 1. maddesiyle değiştirilen 2559 sayılı Kanun'un 4/A maddesi, [2- 2. maddesiyle] …": yeni kalemin maddesi önceki kalemde anılan kanunun değildir
    // "Dayanak⏎TBK⏎Madde 49⏎[Madde 1 – Taraflar]": belge 1'den başlar, kanunun listesini sürdürmez. Yalın "Madde 1" listenin maddesidir ("TMK⏎Madde 2⏎Madde 1⏎Madde 3")
    const belgeBasi = baslik !== null && baslik.onek === "" && baslik.sayi === 1 && bag !== null && bag.zincir && ozgunSatirBasinda(m, f.bas) && !YENI_MADDE_ARDI.test(m.t.slice(f.son, f.son + 24));
    const kalemDisi: KanunCapasi | null = bag !== null && (belgeBasi || (f.numarali === true && bag.zincir && listeKanunu !== null && bag.kanun !== listeKanunu)) ? bag.kanun : null;
    if (kalemDisi !== null) {
      supheliSayilar.push({ kanun: kalemDisi, ogeler: f.ogeler });
      bag = null;
    } else if (f.numarali === true && bag !== null) listeKanunu = bag.kanun;
    const ortak = bag === null || bag.kanun !== capalar[c] ? null : ortakKanunlar(m, capalar, c, f, (k) => k !== oncekiTers && !bitisik.has(k));
    if (kalemDisi !== null) bagla = false;
    else if (bag === null) bagsiz.push({ f, c, ters, bagla });
    else if (ortak !== null) {
      const sirali = m.t.slice(bag.kanun.son, f.bas).trim() !== "" && ortak.length === f.ogeler.length;
      if (!sirali) supheliSayilar.push({ kanun: bag.kanun, ogeler: f.ogeler });
      for (const [j, k] of ortak.entries()) {
        const o = f.ogeler[j]!;
        if (sirali) yaz(k, { bas: j === 0 ? f.bas : o.bas, son: j === ortak.length - 1 ? f.son : o.son, ogeler: [o] });
        bitisik.set(k, f.cogul); // aşağıda çıplak sayı olarak da okunmasın
      }
      bag = null;
    } else {
      // "Anayasa m. 10 ile [geçici 5. madde] birlikte değerlendirildiğinde": Anayasa ölçüdür, iyelik eki olmayan sondaki önekli maddeler incelenen kanunun olabilir
      const [ilk, sonuncu] = [f.ogeler[0]!, f.ogeler[f.ogeler.length - 1]!];
      if (bag.kanun.no === ANAYASA_SATIRI.no && ilk.onek === "" && sonuncu.onek !== "" && /^[^\S\n]{0,3}madde(?!si|leri)/.test(m.t.slice(sonuncu.son, sonuncu.son + 12))) {
        const onekliler = f.ogeler.length - 1 - f.ogeler.findLastIndex((o) => o.onek === "");
        supheliSayilar.push({ kanun: bag.kanun, ogeler: f.ogeler.splice(-onekliler) });
      }
      yaz(bag.kanun, f, bag.zincir || (oncekininSonraki?.bos === true && oncekininSonraki.kanun === bag.kanun));
      dusenAl(bag.kanun, f.dusen);
      if (!bitisik.has(bag.kanun) && f.bas - bag.kanun.son <= 8) bitisik.set(bag.kanun, f.cogul);
    }
    // "Madde 4 – Dayanak⏎TBK⏎[Madde 49 – Haksız fiil]⏎Madde 5 – Gizlilik": kanuna bağlanan satır, başlığı olsa da belgenin sırasını (4 → 5) kesmez
    if (baslik !== null && satirBasinda(m, f.bas) && bag === null) {
      const bolum = bolumKanunu(f.bas); // "### Madde 9. Uygulanacak hukuk: TBK": bölümün kanunu maddeden sonra yazılmış, madde onun değil
      const alinti: KanunCapasi | null = sonundakiKanun(m, capalar, f) ?? ustundekiKanun(m, capalar[c], f);
      const kanunun = (bagla && tersBaglanir(f, ters)) || (bolum !== null && bolum.bas < f.bas) || (alinti === null && (cumledekiKanun(m, capalar, c, f) ?? oncekiCumleninKanunu(m, capalar, c, f, true)) !== null);
      kendiMaddesi = kanunun ? null : { f, ...baslik, dizi: { uyeler: [f], kanun: alinti } };
      if (kendiMaddesi !== null) diziler.push(kendiMaddesi.dizi);
    }
    oncekiTers = bag === null && bagla ? ters!.kanun : null;
    oncekininSonraki = bag === null && ters?.sozlu !== true ? ters : null;
    oncekiler.push({ f, kanun: bag?.kanun ?? null });
  }

  /** Sırası süren kendi maddeler. */
  const dizisi = new Map(diziler.filter((d) => d.uyeler.length > 1 || d.kanun !== null).flatMap((d) => d.uyeler.map((f) => [f, d] as const)));

  // Kanun maddeden sonra yazılmış. Ayraçsız yazım yalnız kısaltılmış işaretle okunur: "Madde 5 KVKK kapsamında …" sözleşme başlığı olabilir.
  const kalan = bagsiz.filter(({ f, ters, bagla }) => {
    if (!bagla || !tersBaglanir(f, ters)) return true;
    yaz(ters.kanun, { ...f, ogeler: ters.ogeler });
    return false;
  });

  // Kapanış sözcüğü olmayan sayılar, sondan başa: "İİK'nın 366. ve HUMK'nun 438. maddeleri" (sonraki kanunun "maddesi" sözü ikisine de aittir), çıplak "CMK 231", "(HMK/222)" ve
  // "Anayasa'nın 90/5 hükmü". Açık adın ardındaki öbür sayılar ("Anayasa 36/1"), ayraçtan sonraki tek haneli sayı ("TMK (2)": sıra numarası da olabilir) ve "Madde" sütunu olmayan tablonun
  // sayısı bağlanmaz, sayılır.
  let numarayla: readonly boolean[] | undefined;
  let ifadeBasi: Map<number, MaddeIfadesi> | undefined;
  let maddeSutunu: boolean | undefined;
  for (let i = capalar.length - 1; i >= 0; i--) {
    const k = capalar[i]!;
    if ((k.no === null && !k.ciplak) || bitisik.has(k)) continue; // numarası bilinmeyen kısaltmanın çıplak maddesi de sayılır ("5275 CMK 231", "BK 41")
    const ara = SAYI_ARASI.exec(m.t.slice(k.son, k.son + 36));
    if (ara === null) continue;
    const [bas, ayrac, hucre] = [k.son + ara[0].length, ara[1] !== undefined, ara[1] === "|"];
    const sonraki = capalar[i + 1];
    const ortak = sonraki === undefined ? undefined : bitisik.get(sonraki);
    if (ortak !== undefined) {
      const liste = maddeListesiOku(m, bas, true, sonraki!.bas);
      if (liste !== null && liste.ogeler.every((o) => o.sayi < 1900 && tireliNumara(m, o) === null) && ZINCIR_ARASI.test(m.t.slice(liste.son, sonraki!.bas))) {
        onekleriYay(m, liste.ogeler, false);
        yaz(k, { bas, ...liste });
        bitisik.set(k, ortak);
        continue;
      }
    }
    const liste = maddeListesiOku(m, bas, false);
    if (liste === null) continue;
    onekleriYay(m, liste.ogeler, false);
    const ilk = liste.ogeler[0]!;
    const ardi = m.t.slice(ilk.son, ilk.son + 24);
    if (ilk.sayi >= 1900 || String(ilk.sayi) === k.no || m.t[bas] === "0" || YILLI.test(m.t.slice(bas, ilk.son)) || CIPLAK_DEGIL.test(ardi) || TELEFON.test(ardi)) continue;
    // "1. KVKK 2. TBK 3. TCK": sayı bir sonraki kanunun liste numarasıdır (satır başındaki "1." "·" olmuştur)
    const sira = LISTE_NUMARASI.exec(m.t.slice(Math.max(0, k.bas - 18), k.bas));
    if (sira !== null && Number(sira[1] ?? 1) + 1 === ilk.sayi && (m.t[ilk.son - 1] === "." || /^[)-]/.test(ardi))) {
      // "KVKK 5. KVKK 6."da dizi numarayla değil kanunla başlıyor: sayı madde de olabilir, sessiz düşmez
      if (k.no !== null && !(numarayla ??= numaraylaBaslayan(m, capalar))[i]) supheliSayilar.push({ kanun: k, ogeler: [ilk] });
      continue;
    }
    // "1) Uygulanacak hukuk: TBK 2) Görevli mahkeme", "Özet: 1. … TBK 2. Görevli mahkeme". Satır başındaki numaranın kaç olduğu bilinmez: "1. Uygulanacak hüküm TMK 2. Davanın kabulü"nde 2,
    // "1. KVKK 5. İşleme şartları; KVKK 6. …"da 5 ve 6 madde de olabilir
    const numara = ayracliNumara(m, ilk) ?? tireliNumara(m, ilk);
    const noktali = m.t[ilk.son - 1] === "." && /^[^\S\n]{1,3}(?:["“«]?\p{Lu}\p{L}|\d{4}[^\S\n])/u.test(m.oz.slice(ilk.son, ilk.son + 8));
    const numarali = noktali && NUMARALI_BASI.test(satirBasi(m, k.bas));
    const [geri, ileri] = noktali ? [oncekiNumara(m, k.bas, ilk), sonrakiNumara(m, ilk)] : [null, null];
    if (numara === "liste") continue;
    // Komşu numara başka bir sözün de olabilir ("Tablo 4. Dayanaklar: KVKK 5. …; KVKK 6. …"): sayı bağlanmaz, sessiz de düşmez
    if (numara === "belirsiz" || geri === "liste" || ileri === "liste" || (geri === "ad" && ileri !== null) || (numarali && (ilk.sayi === 2 || geri !== null || ileri !== null))) {
      supheliSayilar.push({ kanun: k, ogeler: [ilk] });
      continue;
    }
    const soz = sayininSozu(m, ilk.son);
    const dosya = MD_UZANTISI.test(ardi);
    if (soz !== null || dosya) {
      // Çıplak sayıda büyük harfli söz başlık da olabilir, birim de ("İYUK 30 Gün"): ayırt edilmez, sayılır
      if (k.no !== null && (dosya || (soz !== "fikra" && baslikIzliyor(m, ilk)))) supheliSayilar.push({ kanun: k, ogeler: [ilk] });
      continue;
    }
    if (onekSifatOlabilir(m, ilk, liste.dusen)) {
      supheliSayilar.push({ kanun: k, ogeler: liste.ogeler });
      dusenAl(k, liste.dusen);
      continue;
    }
    // Kanun olduğu yalnız son harfinden sanılan kısaltmada "N/M" aranır: "KTK 85/1"; "ATK 2. İhtisas Kurulu" değil
    if (!ilk.bolu && k.no === null && !KISALTMALAR.has(k.anahtar) && /^\p{L}/u.test(k.anahtar)) continue;
    if ((k.tamlayan || !k.ciplak || ayrac) && !hucre && !ilk.bolu && (!MADDE_GIBI_BITIS.test(ardi) || ((ara[1] === "," || ara[1] === ";") && !k.ciplak) || siraNumarasi(m, k, ara[1], ardi))) continue;
    const hukmu = k.tamlayan && liste.ogeler.every((o) => o.bolu) && /^[^\S\n]{1,3}huk[mu]/.test(m.t.slice(liste.son, liste.son + 8));
    if (!(hucre ? (maddeSutunu ??= MADDE_SUTUNU.test(m.t)) : (k.ciplak && (!ayrac || ilk.bolu || ilk.onek !== "" || ilk.sayi > 9)) || hukmu)) {
      const metin = k.tamlayan ? PAYLASAN_METIN.exec(m.t.slice(liste.son, liste.son + 180)) : null;
      const paylasan = metin === null ? undefined : (ifadeBasi ??= new Map(ifadeler.map((f) => [f.bas, f]))).get(liste.son + metin[0].length);
      if (paylasan === undefined || paylasan.isaretli) {
        supheliSayilar.push({ kanun: k, ogeler: liste.ogeler });
        dusenAl(k, liste.dusen);
      } else {
        yaz(k, { bas, ...liste });
        bitisik.set(k, paylasan.cogul);
      }
      continue;
    }
    const son = fikrayiOku(m, liste.ogeler, liste.son, false);
    yaz(k, { bas, son, ogeler: liste.ogeler });
    dusenAl(k, liste.dusen);
  }

  // «HMK uyarınca …; aynı Kanun'un 53. maddesi»: HMK'nın maddesi yazılmamış, son madde atfı başka bir kanunundur. Çapalar sıralıdır: düşene dayanan da düşer.
  const maddeli = new Set(adaylar.map((a) => a.yer.sahip));
  for (const k of capalar) if (k.ayni !== undefined && !maddeli.has(k.ayni)) maddeli.delete(k);
  const kesinler = m.ayniKanun ? adaylar.filter((a) => maddeli.has(a.yer.sahip)) : adaylar;

  // Bağlanamayan madde sessiz kalmaz: kanunu aynı cümlede, bölümün başlığında ya da önceki cümlede anılıyorsa sayılır. Aynı maddesi başka bir yerde zaten çıkmışsa yeni bir anış değildir.
  const cikan = new Set(adaylar.map(({ atif }) => (atif.tur === "kanun" ? `${atif.no}|${atif.madde}` : "")));
  const say = (kanun: KanunCapasi | null, ogeler: readonly Pick<MaddeOgesi, "sayi" | "madde" | "ozel">[]): void => {
    if (kanun !== null) for (const o of ogeler) if (o.sayi <= EN_BUYUK_MADDE && (o.ozel !== null || !cikan.has(`${kanun.no}|${o.madde}`))) cozulemeyen.add(`${kanun.anahtar}|${o.ozel ?? ""}|${o.madde}`);
  };
  const sayMadde = (kanun: KanunCapasi | null, madde: string): void => {
    const no = maddeNoCoz(madde);
    if (no !== null) say(kanun, [{ sayi: Number(no.sayi), madde: maddeNoYaz(no), ozel: null }]);
  };
  /** Kanunu yalnız tahmin edilen madde, aynı numara başka bir kanunla da çıkmışsa sayılmaz: "TBK m. 49 … HMK … 49. madde". */
  const cikanNo = new Set(adaylar.map(({ atif }) => (atif.tur === "kanun" ? atif.madde : "")));
  const yalin = (o: MaddeOgesi): boolean => o.ozel !== null || !cikanNo.has(o.madde);
  const baskasinin = new Set(kalan.filter(({ f }) => baskaMetninMaddesi(m, f.bas)).map(({ f }) => f));
  /** Metinde başka bir metnin maddesi olarak anılan numaralar: "Sözleşmenin 5. maddesi … 5. madde". */
  const baskaNo = new Set([...baskasinin].flatMap((f) => f.ogeler.map((o) => o.madde)));
  for (const { f, c: onceki, ters } of kalan) {
    const dizi = dizisi.get(f);
    if (dizi !== undefined) {
      // Belgenin maddesi sayılmaz. Alıntı da olabilen dizi sayılır: kanunu belli ya da diziden önce anılmış ("Olayda TBK uygulanır.⏎Madde 49. …⏎Madde 50. …"); dizinin içinde anılan kanun belgenin sözüdür
      const kanun = dizi.kanun ?? oncekiCumleninKanunu(m, capalar, onceki, f);
      if (kanun !== null && (dizi.kanun !== null || (kanun.son <= dizi.uyeler[0]!.bas && !belgeBasligiMi(m, kanun, dizi.uyeler[0]!)))) say(kanun, f.ogeler);
      continue;
    }
    const yakin = cumledekiKanun(m, capalar, onceki, f) ?? ters?.kanun ?? null;
    if (yakin !== null || baskasinin.has(f) || !/madde|(?<!\p{L})m(?:ad|[dm])?(?!\p{L})/u.test(m.t.slice(f.bas, f.son))) {
      say(yakin, ters?.ogeler ?? f.ogeler); // "2/b bendi": madde sözcüğü olmayan anışın kanunu tahmin edilmez
      continue;
    }
    const sonraki = ardindakiKanun(m, capalar, bitisik, f, ifadeler[ilkIndeks(ifadeler, f.son)]?.bas ?? Number.POSITIVE_INFINITY);
    const bolum = bolumKanunu(f.bas);
    if (sonraki !== null) say(sonraki.kanun, sonraki.yanyana ? f.ogeler : f.ogeler.filter(yalin));
    else if (bolum !== null) say(bolum, f.ogeler);
    else say(oncekiCumleninKanunu(m, capalar, onceki, f), f.ogeler.filter((o) => yalin(o) && !baskaNo.has(o.madde)));
  }
  for (const { kanun, ogeler } of supheliSayilar) say(kanun, ogeler);
  for (const { kanun, madde } of tabloMaddeleri(m, capalar, bolumKanunu)) sayMadde(kanun, madde);
  /** Hemen önünde, araya söz girmeden yazılmış kanun. */
  const onundeki = (konum: number): KanunCapasi | null => {
    let i = ilkIndeks(capalar, konum) - 1;
    while (i >= 0 && capalar[i]!.son > konum) i--;
    const k = capalar[i];
    return k !== undefined && k.no !== null && BITISIK_ARA.test(m.t.slice(k.son, konum).replace(ONEK_ONCESI, "")) ? k : null;
  };
  for (const x of m.t.matchAll(NOKTALI_MADDE)) sayMadde(onundeki(x.index), String(Number(x[1] ?? x[2])));
  return { adaylar: kesinler, cozulemeyen: cozulemeyen.size, araliklar: [...araliklar.values()].slice(0, ARALIK_AZAMI), kesilenAralik: Math.max(0, araliklar.size - ARALIK_AZAMI) };
}

/** Atfın metindeki sözünün en büyük uzunluğu. */
const SOZ_AZAMI = 120;
/** Kanunla ya da mahkemeyle numara arasındaki karakter sayısı. */
const uzaklik = ({ sahip, numara }: Yer): number => Math.max(numara.bas - sahip.son, sahip.bas - numara.son, 0);

/** Okunan sözün yarıda kalan sözcüğü: "100. fıkra|sı". */
const SOZCUGUN_KALANI = /(?<=\p{L})\p{L}{1,20}/uy;
/** Atfın metindeki sözü (`AtifAyiklamaSonucu.yerler`). `SOZ_AZAMI`ye sığmazsa kanunla maddenin arası atılır ("TBK … m. 56"); kanunun adı tek başına uzunsa ortası. */
function yerSozu(oz: string, { bas, sahip, numara }: Yer): string {
  const [ilk, ikinci] = sahip.bas < numara.bas ? [sahip, numara] : [numara, sahip];
  const sozcukSonu = (i: number): number => i + (burada(SOZCUGUN_KALANI, oz, i)?.[0].length ?? 0);
  const son = sozcukSonu(Math.max(ilk.son, ikinci.son));
  /** Satır sonu boşluk, liste imi "…" olur ("KVKK … Madde 5"). Söz açılmış bir ayracın içinde bitiyorsa kapanışı da alınır: "m. 49 (TBK)". */
  const duzelt = (soz: string): string => {
    const acik = soz.split("(").length - soz.split(")").length;
    const kapanis = acik > 0 ? /^\)*/.exec(oz.slice(son, son + Math.min(acik, 4)))![0] : "";
    return `${soz}${kapanis}`.replace(/\n\s*[-•·–]\s/g, " … ").replace(/\s+/g, " ").trim();
  };
  const butun = son - bas > 2 * SOZ_AZAMI ? null : duzelt(oz.slice(bas, son));
  if (butun !== null && butun.length <= SOZ_AZAMI) return butun;
  const ara = ikinci.bas - ilk.son > 3 ? " … " : oz.slice(ilk.son, ikinci.bas);
  const uclar = duzelt(`${oz.slice(ilk.bas, ilk.son)}${ara}${oz.slice(ikinci.bas, sozcukSonu(ikinci.son))}`);
  if (uclar.length <= SOZ_AZAMI) return uclar;
  const yari = (SOZ_AZAMI - 3) >> 1;
  return `${uclar.slice(0, yari).replace(/\s\S*$/, "")} … ${uclar.slice(-yari).replace(/^\S*\s/, "")}`;
}

export type AtifAyiklamaSonucu = {
  atiflar: Atif[];
  /**
   * Her atfın metindeki sözü: `atifAnahtari` → "KVKK m. 5", "3713 sayılı Kanunun 3, 5/1, 53 maddeleri", "TBK … m. 56". Kanunun ya da mahkemenin anıldığı yerden numaranın sonuna kadardır, en çok
   * `SOZ_AZAMI` karakterdir. Çağıran bunu atfın yanında gösterir: madde yanlış kanuna bağlandıysa metni yazan bunu sözden görür. Aynı atıf birkaç kez yazılmışsa kanununa en yakın olanın sözüdür.
   * Biçim işaretleri atılmıştır; "§ 5" ve "art. 5", "m. 5" görünür.
   */
  yerler: ReadonlyMap<string, string>;
  /**
   * Metindeki, hiçbir atfın esas/karar numarası olarak tüketilmeyen farklı `YYYY/N` numarası sayısı (0 = ayıklanamayan olası atıf izi yok). Esas ve karar numarası olduğu işaretinden belli
   * olan ama okunmayan yazımlar da sayılır: "2025-6564 E., 2026-4478 K.", "E. 25/6564, K. 26/4478", "9. HD. 12.3.1996, 22567/5678".
   */
  ayiklanamayanNumara: number;
  /**
   * Kanunu tanınmayan ya da kanununa bağlanamayan farklı madde anışı (kanun adı + madde) sayısı:
   * - kanunun numarası çözülemiyor: "aynı Kanun'un 350. maddesi", tanımsız "BK m. 41", "… Hakkında Kanun'un 7. maddesi";
   * - öneki belli olmayan madde ("geçici 3. ve 4. maddeleri"nde 4, "ek 3 madde"); okunamayan yazım ("KVKK m. 5.2"); madde olduğu kesin olmayan sayı ("Anayasa 36/1", "TMK (2)", "m. 18 ve 30 işçi"deki 30);
   * - hangi kanunun olduğu kesin değil: kanun aynı cümlede ("KVKK'nın 5. maddesindeki şartlar yoksa 6. maddesi", "5. maddeye göre KVKK …"), bölümün ya da tablonun başlığında ("## KVKK⏎### Madde 5") veya
   *   önceki cümlede ("KVKK açık rızayı arar. Madde 5 …") yazıyor.
   *
   * Sözleşme ve yönetmelik maddesi, yakınında kanun anılmayan "5. madde" ve başka yerde zaten çıkmış madde sayılmaz.
   */
  cozulemeyenKanunMaddesi: number;
  /** Aralık yazılmış maddeler (en çok 10): aradakiler atıf DEĞİLDİR, çağıran denetlenmediğini söyler. */
  araliklar: readonly MaddeAraligi[];
  /** `araliklar`a sığmayan aralık sayısı. */
  kesilenAralik: number;
  /** Ortasındaki daire atılan ilk Genel Kurul numarası ("2017/11-10 → 2017/10"); yoksa `null`. Sonuçtaki numara metindekinden farklı görünür: çağıran söyler. */
  genelKurulYazimi: string | null;
  /** Metinde geçersiz (1–99 dışı) ya da tanınamayan ("ikinci", "son") fıkra ifadesiyle anılan kanun atıflarının `atifAnahtari`ları: atıf fıkrasız döner, fıkra "doğrulanamayan fıkra" sayılmalıdır. */
  gecersizFikra: ReadonlySet<string>;
  /**
   * Numarası atıfta yazmayan, başka bir cümledeki ("4077 sayılı … Kanun") ya da sonradan yapılan tanımdan ("TMK m. 5 ve 3713 sayılı TMK m. 7") gelen ve tablonun aynı ada başka bir
   * kanun verdiği atıflar: `atifAnahtari` → tablodaki kanun (6502).
   * Hangisinin kastedildiği kesin değildir: çağıran böyle bir atfa "yok" demez. Aynı madde bir kez bile kendi numarasıyla anıldıysa burada yoktur.
   */
  tanimdanGelen: ReadonlyMap<string, TablodakiKanun>;
  /**
   * Maddesi kanunun yanında değil, bir listenin ya da zincirin devamında yazılmış atıfların `atifAnahtari`ları: "3713 sayılı Kanunun 3, 5/1, 53 maddeleri"nde 5/1 ve 53. Ceza kararları böyle
   * bir listeyi adını yazmadan başka bir kanunun (TCK) maddeleriyle sürdürebilir: çağıran, kanunun son maddesini aşan böyle bir atfa "yok" demez. Aynı madde bir kez bile doğrudan
   * kanunuyla anıldıysa burada yoktur.
   */
  zincirdenGelen: ReadonlySet<string>;
  /** Tekil atıf sayısı `AYIKLANAN_ATIF_AZAMI`'nı aştı: fazlası atıldı. */
  atifTavaniAsildi: boolean;
  /** Metin `ATIF_METIN_AZAMI` karakterden uzundu: yalnız ilk kısmı okundu. */
  metinKesildi: boolean;
};

/**
 * `atiflariAyikla`nın ayrıntılı hali: kesilme durumlarını da bildirir. `surenCumle`: metni aracı çağıran yazdı, "2004 m. 62 uyarınca" İcra ve İflas Kanunu'dur. Karar metinlerinde verilmez: tam sayımın kaydını
 * değiştirirdi (`SAYIM_SURUMU`). `ayniKanun`: «aynı Kanun'un 53. maddesi» son anılan kanuna bağlanır (`ayniKanunuBagla`). O da aynı nedenle yalnız istenince.
 */
export function atiflariAyiklaDetay(metin: string, surenCumle = false, ayniKanun = false): AtifAyiklamaSonucu {
  if (typeof metin !== "string" || metin === "") return { atiflar: [], yerler: new Map(), ayiklanamayanNumara: 0, cozulemeyenKanunMaddesi: 0, araliklar: [], kesilenAralik: 0, genelKurulYazimi: null, gecersizFikra: new Set(), tanimdanGelen: new Map(), zincirdenGelen: new Set(), atifTavaniAsildi: false, metinKesildi: false };
  const metinKesildi = metin.length > ATIF_METIN_AZAMI;
  const m = { ...metniHazirla(metinKesildi ? metin.slice(0, ATIF_METIN_AZAMI) : metin), surenCumle, ayniKanun };
  const kullanilan = new Set<string>();
  const kanunlar = kanunAdaylari(m);
  const kurumlar = kurumlariBul(m);
  const nolar = numaralariBul(m.t);
  const adaylar = [...kararAdaylari(m, kurumlar, nolar, kullanilan), ...kanunlar.adaylar].sort((a, b) => a.bas - b.bas);
  // Atfın parçası olarak tüketilmeyen `YYYY/N`: tanınmayan bir atıf biçiminin (örn. AYM başvuru numarası) izi olabilir.
  const ayiklanamayanNumara = [...new Set(nolar.map((n) => n.yazim))].filter((n) => !kullanilan.has(n)).length + new Set(okunmayanNumaralar(m.t, kurumlar)).size;
  const gk = nolar.find((n) => n.orta && kullanilan.has(n.yazim));

  /** Düşmanca girdide aynı atıf binlerce kez geçer: anahtarı bir kez hesaplanır. */
  const anahtarlar = new Map<string, string>();
  const anahtarOku = (a: Atif): string => {
    const ham = a.tur === "kanun" ? `${a.no}|${a.madde}|${a.fikra ?? ""}` : `${a.daire}|${a.mahkeme}|${a.esas_no}|${a.karar_no}`;
    const bilinen = anahtarlar.get(ham);
    if (bilinen !== undefined) return bilinen;
    const anahtar = atifAnahtari(a);
    anahtarlar.set(ham, anahtar);
    return anahtar;
  };

  const tanimdanGelen = new Map<string, TablodakiKanun>();
  for (const { atif, tablodaki } of adaylar) if (tablodaki !== undefined) tanimdanGelen.set(anahtarOku(atif), tablodaki);
  if (tanimdanGelen.size > 0) for (const { atif, tablodaki } of adaylar) if (tablodaki === undefined) tanimdanGelen.delete(anahtarOku(atif));

  const dogrudan = new Set<string>();
  for (const { atif, zincir } of kanunlar.adaylar) if (atif.tur === "kanun" && zincir === undefined) dogrudan.add(`${atif.no}|${atif.madde}`);

  const tekil = new Map<string, Atif>();
  const gecersizAnahtarlar = new Set<string>();
  let atifTavaniAsildi = false;
  for (const { atif, gecersizFikra } of adaylar) {
    const anahtar = anahtarOku(atif);
    if (gecersizFikra === true) gecersizAnahtarlar.add(anahtar); // aynı madde fıkrasız da anılsa işaret korunur (temkinli)
    const mevcut = tekil.get(anahtar);
    if (mevcut !== undefined) {
      // Aynı karar ilk anışta tarihsiz, sonra tarihli geçtiyse tarih tamamlanır.
      if (mevcut.tur === "karar" && atif.tur === "karar" && mevcut.tarih === undefined && atif.tarih !== undefined) tekil.set(anahtar, { ...mevcut, tarih: atif.tarih });
      continue;
    }
    if (tekil.size >= AYIKLANAN_ATIF_AZAMI) {
      atifTavaniAsildi = true;
      break;
    }
    tekil.set(anahtar, atif);
  }
  const enYakin = new Map<string, Yer>();
  for (const { atif, yer } of adaylar) {
    const anahtar = anahtarOku(atif);
    const onceki = enYakin.get(anahtar);
    if (tekil.has(anahtar) && (onceki === undefined || uzaklik(yer) < uzaklik(onceki))) enYakin.set(anahtar, yer);
  }
  const yerler = new Map([...tekil.keys()].map((anahtar) => [anahtar, yerSozu(m.oz, enYakin.get(anahtar)!)]));
  const zincirdenGelen = new Set([...tekil].flatMap(([anahtar, a]) => (a.tur === "kanun" && !dogrudan.has(`${a.no}|${a.madde}`) ? [anahtar] : [])));
  return { atiflar: [...tekil.values()], yerler, ayiklanamayanNumara, cozulemeyenKanunMaddesi: kanunlar.cozulemeyen + m.sirasiz, araliklar: kanunlar.araliklar, kesilenAralik: kanunlar.kesilenAralik, genelKurulYazimi: gk === undefined ? null : `${gk.yazim} → ${gk.yil}/${gk.sira}`, gecersizFikra: new Set([...gecersizAnahtarlar].filter((k) => tekil.has(k))), tanimdanGelen, zincirdenGelen, atifTavaniAsildi, metinKesildi };
}

/** Serbest metindeki karar ve kanun atıflarını metin sırasıyla, tekrarsız ve en çok 100 olarak ayıklar. */
export function atiflariAyikla(metin: string): Atif[] {
  return atiflariAyiklaDetay(metin).atiflar;
}

// --- yönetmelik ve tebliğ atfı (Tur 31) ---------------------------------------------------------------------------------

/** «<Ad> Yönetmeliği m. 14/2»: metinde anılan yönetmelik/tebliğ maddesi. `ad` `null`: ad okunamadı («aynı Yönetmeliğin 5. maddesi»). `madde` `""`: madde işareti var ama numarası okunamadı. */
export type DuzenlemeAtfi = { tur: "yonetmelik" | "teblig"; ad: string | null; adBelirsiz: boolean; adGenel: boolean; kisa?: { ad: string; soz: string }; madde: string; fikra?: number; gecersizFikra: boolean; soz: string };

/** Katlanmış metinde anahtar söz; `Tebligat` değil. */
const DUZENLEME_SOZU = /(?<!\p{L})(yonetmeli(?:k|g\p{L}{1,6})|teblig(?!at)\p{L}{0,6})(?!\p{L})/gu;
const DUZENLEME_BAGLACI = /^(?:ve|veya|ile|ya|da|de|dair|hakkında|ilişkin)$/u;
/** Cümle başındaki söz adın parçası değildir. «Eski», «mülga» atılmaz: güncel metinle doğrulanmasın. */
const AD_ONU_SOZU = /^(?:ayrica|ancak|bu|nitekim|zira|yine|ote|yandan|ilgili|anilan|ayni|mezkur|soz|konusu|buna|gore|dolayisiyla|bununla|birlikte|yururlukteki|ve|veya|ile|ya|da|de)$/u;
const AD_GERI_UZAKLIGI = 300;
/** Adın başında ya da hemen önünde duran nitelik: yürürlükteki metin kastedilmiyor olabilir. Katlanmış sözde sınanır («yürürlükten kaldırılan» iki sözdür). */
const NITELIK = /^(?:eski|mulga|onceki|yeni|degisik|kaldirilan|kaldirilmis)$/u;
/** Aynı sözde, adın uzağında duran nitelik: «mülga 27.11.2014 tarihli …», «iptal edilen …». Arada virgül, başka bir düzenleme ya da bağlaç varsa niteleme onundur («ve 29188 sayılı» değil). */
const UZAK_NITELIK = /(?<!\p{L})(?:mulga|eski|onceki|iptal edil(?:en|mis)|kaldiril(?:an|mis))(?!\p{L})(?:(?!,|(?<!\p{L})(?:kanun|yasa|yonetmeli|teblig|(?:ve|ile|veya) (?!\d)))[^])*$/u;
const NITELIK_UZAKLIGI = 90;
/** Küçük harfli tamlayan («bankanın», «üniversitenin»): ardından gelen ad onun olabilir. Katlanmış sözde sınanır. */
const TAMLAYAN = /(?:in|un)$/u;
/** Tamlayan eki taşımadığı halde öyle biten sözler. */
const EKSIZ = /^(?:icin|butun|uygun|yakin|bugun|gun|dun|kesin|tum|on|uzun|yogun|olsun)$/u;
/** Adda içerik sözü sayılmayanlar. */
const ICERIK_OLMAYAN = /^(?:ve|veya|ile|ya|da|de|dair|hakkinda|iliskin)$/u;
/** Noktası cümle bitirmeyen kısaltma: tek büyük harf («T.C.», «A.Ş.»). */
const KISALTMA_SONU = /(?<!\p{L})\p{Lu}\.$/u;
const DUZENLEME_AZAMI = 100;
type AdSozcugu = { s: string; bas: number };
/** Adın başındaki cümle sözlerini ve bağlaçları atar; atılanlardan biri «dair/hakkında/ilişkin» ise `true` (ad başka bir düzenlemenin adı olabilir: «… hizmetlere ilişkin Mesafeli …»). */
function bastanAyikla(ad: AdSozcugu[]): boolean {
  let iliskin = false;
  while (ad.length > 0) {
    const ham = ad[0]!.s.replace(/,$/u, "");
    const ilk = katla(ad[0]!.s).replace(/,$/u, "");
    if (AD_ONU_SOZU.test(ilk) || DUZENLEME_BAGLACI.test(ham)) {
      iliskin ||= /^(?:dair|hakkında|ilişkin)$/u.test(ham);
      ad.shift();
    } else if (/^(?:kanun|kanunu)$/u.test(ilk) && /^(?:ve|ile)$/u.test(ad[1]?.s ?? "")) ad.splice(0, 2);
    else break;
  }
  return iliskin;
}
const tekIcerik = (ad: readonly AdSozcugu[]): boolean => ad.filter((a) => !ICERIK_OLMAYAN.test(katla(a.s).replace(/,$/u, ""))).length < 2;

/**
 * Geri yürüyerek adın sözcüklerini toplar (`once`: anahtar sözden önceki özgün metin; `kesik`: `once`nin başı metnin başı değil). `bas`: ilk sözcüğün `once`deki yeri. Düz yazı sözünde durmak doğal
 * sınırdır. `belirsiz`: ad daha uzun olabilir (önünde tamlayan ya da kesme imli ad, kısaltma, «… ilişkin», pencere başı). `ikinci`: ad cümle başından başlıyorsa, ilk sözü atılmış hali
 * (cümle başı sözü ada yapışmış olabilir).
 */
function duzenlemeAdSozcukleri(once: string, kesik: boolean): { sozcukler: string[]; bas: number; belirsiz: boolean; genel: boolean; ikinci?: { sozcukler: string[]; bas: number } } {
  const kesim = Math.max(0, ...["\n", ".", ";", ":", "!", "?", "|"].map((k) => once.lastIndexOf(k) + 1));
  const parcalar = [...once.slice(kesim).matchAll(/\S+/gu)];
  const ad: AdSozcugu[] = [];
  let belirsiz: boolean | null = null;
  for (let i = parcalar.length - 1; i >= 0 && belirsiz === null; i--) {
    const ham = parcalar[i]![0];
    const acikTirnak = /^["“'‘«]/u.test(ham);
    const s = ham.replace(/^["“”'‘«(]+|["“”'’»)]+(?=,?$)/gu, "");
    const yalin = s.replace(/,$/u, "");
    const kat = katla(yalin);
    const bagli = ad.length > 0 && /^(?:ve|veya|ile|ya)$/u.test(ad[0]!.s.replace(/,$/u, ""));
    const buyuk = /^\p{Lu}/u.test(s);
    if (kat === "sayili") belirsiz = false;
    else if (buyuk && /['’]\p{L}/u.test(s)) belirsiz = !bagli;
    else if (!(buyuk || DUZENLEME_BAGLACI.test(yalin))) belirsiz = NITELIK.test(kat) || (!(bagli || s.endsWith(",")) && TAMLAYAN.test(kat) && !EKSIZ.test(kat));
    else if (ad.length >= 30) belirsiz = true;
    else {
      ad.unshift({ s, bas: kesim + parcalar[i]!.index });
      if (acikTirnak) belirsiz = false;
    }
  }
  // Sözcükler bitti: kesim cümle sınırıdır; kısaltmanın noktası ve pencerenin başı değildir.
  const cumleBasi = belirsiz === null;
  belirsiz ??= kesim > 0 ? KISALTMA_SONU.test(once.slice(0, kesim)) : kesik;
  const iliskin = bastanAyikla(ad);
  // Tarihin noktası cümle bitirmez: ardında boşluk olan nokta bitirir.
  const onu = once.slice(Math.max(0, (ad[0]?.bas ?? once.length) - NITELIK_UZAKLIGI), ad[0]?.bas ?? once.length).split(/[.!?;:|]\s|\n/u).at(-1)!;
  belirsiz ||= iliskin || UZAK_NITELIK.test(katla(onu));
  const kalan = ad.slice(1);
  // Baştaki tamlayan («Üniversitenin …») cümle sözü değil adın sahibidir: atılırsa başka kurumun düzenlemesi doğrulanabilir.
  const ilkKat = katla(ad[0]?.s ?? "").replace(/,$/u, "");
  const sahipli = TAMLAYAN.test(ilkKat) && !EKSIZ.test(ilkKat);
  // «Yürürlükten Kaldırılan …» cümle başında: ilk söz niteliğin yarısıdır.
  const nitelikli = NITELIK.test(ilkKat) || (ilkKat === "yururlukten" && NITELIK.test(katla(ad[1]?.s ?? "")));
  const ikinci = cumleBasi && !belirsiz && !sahipli && !nitelikli && !bastanAyikla(kalan) && !tekIcerik(kalan) ? { sozcukler: kalan.map((a) => a.s), bas: kalan[0]!.bas } : undefined;
  return { sozcukler: ad.map((a) => a.s), bas: ad[0]?.bas ?? once.length, belirsiz: ad.length > 0 && belirsiz, genel: ad.length > 0 && tekIcerik(ad), ...(ikinci === undefined ? {} : { ikinci }) };
}

/**
 * Metindeki yönetmelik ve tebliğ maddeleri. Madde ve fıkra kanun atfının kurallarıyla okunur: anahtar sözün yerine uydurma bir kanun konup `atiflariAyiklaDetay` çağrılır.
 * Aynı ad, madde ve fıkra bir kez döner (ilk sözüyle; bir anışın fıkrası geçersizse atıf geçersiz kalır). `tavanAsildi`: `DUZENLEME_AZAMI`dan fazla tekil atıf vardı, fazlası atıldı.
 */
export function duzenlemeAtiflari(metin: string): { atiflar: DuzenlemeAtfi[]; tavanAsildi: boolean } {
  if (typeof metin !== "string" || metin === "") return { atiflar: [], tavanAsildi: false };
  let tavanAsildi = false;
  const { t, oz } = metniHazirla(metin.slice(0, ATIF_METIN_AZAMI));
  const sozler = [...t.matchAll(DUZENLEME_SOZU)];
  const tekil = new Map<string, DuzenlemeAtfi>();
  for (const [i, x] of sozler.entries()) {
    if (tavanAsildi) break;
    const bas = x.index;
    const teblig = x[1]!.startsWith("teblig");
    const buyuk = oz[bas] !== oz[bas]!.toLocaleLowerCase("tr");
    const kesme = /^['’]\p{L}{1,6}/u.exec(oz.slice(bas + x[0].length, bas + x[0].length + 8))?.[0] ?? "";
    const sozSonu = bas + x[0].length + kesme.length;
    const pencereBasi = Math.max(0, bas - AD_GERI_UZAKLIGI);
    const { sozcukler, bas: adYeri, belirsiz, genel, ikinci } = duzenlemeAdSozcukleri(oz.slice(pencereBasi, bas), pencereBasi > 0);
    // «tebliğ» çoğu kez tebligattır: yalnız adıyla ya da büyük harfle «Tebliğin» anılan tebliğ atıf sayılır.
    if (teblig && (!buyuk || (sozcukler.length === 0 && !/^tebligin/u.test(x[1]!)))) continue;
    const onceki = katla(sozcukler.at(-1) ?? "");
    const hakkinda = /^(?:hakkinda|dair|iliskin)$/u.test(onceki);
    const taban = teblig ? (/^teblig$/u.test(x[1]!) || hakkinda ? "Tebliğ" : "Tebliği") : /^yonetmelik$/u.test(x[1]!) || hakkinda ? "Yönetmelik" : "Yönetmeliği";
    const tamAd = (w: readonly string[]): string => `${w.join(" ")} ${taban}`.slice(0, 250);
    const ad = sozcukler.length === 0 ? null : tamAd(sozcukler);
    const tamlayan = /(?:in|nin)$/u.test(x[1]!) || /^['’](?:in|nin)/iu.test(kesme);
    const sonrakiSoz = sozler[i + 1]?.index ?? oz.length;
    const ardi = oz
      .slice(sozSonu, Math.min(sozSonu + 160, Math.max(sozSonu, sonrakiSoz)))
      .replace(/^["”'’»]+/u, "")
      .replace(/^\s{0,3}\([^()]{0,120}\)/u, "");
    const r = atiflariAyiklaDetay(`9999 sayılı Kanun${tamlayan ? "'un" : ""}${ardi}`, true);
    const bulunan = r.atiflar.filter((a): a is KanunAtfi => a.tur === "kanun" && a.no === "9999");
    const etiket = ad ?? (teblig ? "Tebliğ" : "Yönetmelik");
    // Atfın sözü metinden: adın başından maddenin sonuna (`yerler`deki uydurma kanun adı atılır).
    const adBasi = sozcukler.length === 0 ? bas : pencereBasi + adYeri;
    const ekle = (madde: string, fikra: number | undefined, gecersizFikra: boolean, yer = ""): void => {
      const sozu = (basi: number): string => `${oz.slice(basi, sozSonu)}${yer.replace(/^9999 sayılı Kanun(?:'un)?/u, "")}`.replace(/\s+/gu, " ").trim().slice(0, 200);
      const soz = sozu(adBasi);
      const kisa = ikinci === undefined ? undefined : { ad: tamAd(ikinci.sozcukler), soz: sozu(pencereBasi + ikinci.bas) };
      const anahtar = `${teblig}|${katla(etiket)}|${belirsiz}|${madde}|${fikra ?? ""}`;
      const onceki = tekil.get(anahtar);
      if (onceki !== undefined) onceki.gecersizFikra ||= gecersizFikra;
      else if (tekil.size >= DUZENLEME_AZAMI) tavanAsildi = true;
      else tekil.set(anahtar, { tur: teblig ? "teblig" : "yonetmelik", ad, adBelirsiz: belirsiz, adGenel: genel, ...(kisa === undefined ? {} : { kisa }), madde, ...(fikra === undefined ? {} : { fikra }), gecersizFikra, soz });
    };
    for (const a of bulunan) ekle(a.madde, a.fikra, r.gecersizFikra.has(atifAnahtari(a)), r.yerler.get(atifAnahtari(a)));
    if (bulunan.length === 0 && r.cozulemeyenKanunMaddesi > 0) ekle("", undefined, false);
  }
  return { atiflar: [...tekil.values()], tavanAsildi };
}

// --- arama sözüne yazılan karar atfı (tur 44) --------------------------------------------------------------------------------
// İlke: yanlış hazır çağrı, hiç not vermemekten kötüdür. Numaralı çağrı yalnız BÜTÜN söz dar dilbilgisine (`NOT_DILBILGISI`) uyarsa yazılır; tek bir fazladan söz notu numarasız yapar. İçinde yabancı söz aranmaz.
// Aşağıdaki öbür kalıplar yalnız numarasız notun ne zaman çıkacağını belirler. Kalıplar küçük harfli kopyada (`trKucuk`) çalışır.

const D_NUMARA = String.raw`(?:19|20)\d{2}\/(?:(?:\(\d{1,2}\) ?\d{0,2}|\d{1,2})-\d{1,7}|[1-9]\d{0,6})(?![\d/])`;
/** «E. N», «E:N», «E.No: N», «Esas (No) N»; `K` karşılığı aynı biçimdedir. */
const onIsaretli = (harf: string, soz: string): string => String.raw`(?:${harf}(?:\.(?: ?no ?[.:]?)?|:| no ?[.:])|${soz}(?: (?:no|numarası|sayısı))? ?[.:]?) ?(${D_NUMARA})`;
/** «N E.», «N Esas», «N sayılı esas». */
const artIsaretli = (harf: string, soz: string): string => String.raw`(${D_NUMARA}) ?(?:sayılı )?(?:${harf}\.|${soz}(?!\p{L}))`;
const D_TARIH = String.raw`(?:t\. ?)?\d{1,2}[./]\d{1,2}[./](?:19|20)\d{2}(?: tarihli| tarih)?`;
/**
 * Sözün TAMAMI: [T.C.] [kurum] daire ya da kurul [, tarih] ESAS [, KARAR] | KARAR, ESAS [, tarih] [sayılı] [karar/ilamı] [noktalama]. Gruplar: 1 kurum, 2 sıra, 3 «hd/cd», 4 «hukuk/ceza», 5 yalın daire,
 * 6 kurul, 7–12 numara. İç içe yineleme yoktur ve söz uzunluğu `DILBILGISI_AZAMI` ile sınırlıdır.
 */
const NOT_DILBILGISI = new RegExp(
  String.raw`^(?:t\. ?c\. ?)?(?:(yargıtay|y\.|danıştay|d\.)(?:['’]\p{L}{1,4})? ?)?` +
    String.raw`(?:(\d{1,2}) ?\.? ?(?:(hd|cd|h\.d\.|c\.d\.)|(hukuk|ceza) daire(?:si(?:nin)?)?|(daire(?:si(?:nin)?)?(?: başkanlığı(?:nın)?)?|d\.))|(y?hgk|y?cgk|(?:hukuk|ceza) genel kurulu(?:nun)?|iddk|vddk))` +
    String.raw`\.?(?:['’]\p{L}{1,5})?,? ?(?:${D_TARIH},? ?)?` +
    `(?:(?:${onIsaretli("e", "esas")}|${artIsaretli("e", "esas")})(?:(?: ?[,;–-])? ?(?:${onIsaretli("k", "karar")}|${artIsaretli("k", "karar")}))?` +
    `|(?:${onIsaretli("k", "karar")}|${artIsaretli("k", "karar")})(?: ?[,;–-])? ?(?:${onIsaretli("e", "esas")}|${artIsaretli("e", "esas")}))` +
    String.raw`(?:,? ?${D_TARIH})?(?: sayılı)?(?: (?:kararı?|ilamı?))?[ .,;:!?]{0,3}$`,
  "u",
);
const DILBILGISI_AZAMI = 200;

type DarAtif = { mahkeme: Mahkeme; daire: string; esas_no: string; karar_no?: string };

/** Sözün tamamı dilbilgisine uyuyor, kurum daireyle çelişmiyor ve daire tanınıyorsa atıf. */
function darAtif(metin: string): DarAtif | null {
  if (metin.length > 2 * DILBILGISI_AZAMI) return null;
  const k = trKucuk(metin.replace(/\s+/gu, " ").trim());
  const x = k.length > DILBILGISI_AZAMI ? null : NOT_DILBILGISI.exec(k);
  if (x === null) return null;
  const [, kurum, sira, kisa, acik, yalin, kurul] = x;
  const ceza = kisa?.startsWith("c") === true || acik === "ceza";
  const ad =
    kurul !== undefined
      ? /^y?hgk|^hukuk/u.test(kurul) ? "hgk" : /^y?cgk|^ceza/u.test(kurul) ? "cgk" : kurul
      : yalin !== undefined ? `${Number(sira)}. daire` : `${Number(sira)}. ${ceza ? "ceza" : "hukuk"} dairesi`;
  const daire = daireCoz(ad);
  if (daire === null) return null;
  const mahkeme: Mahkeme = daire.alan === "idare" ? "Danıştay" : "Yargıtay";
  const yazilan = kurum === undefined ? null : kurum.startsWith("d") ? "Danıştay" : "Yargıtay";
  // Açık «Hukuk/Ceza Dairesi» istinafta, yalın «Daire» başka mercilerde de vardır: kurum adı ister.
  if (yazilan === null ? acik !== undefined || yalin !== undefined : yazilan !== mahkeme) return null;
  if (sira !== undefined && Number(sira) > EN_BUYUK_DAIRE[mahkeme]) return null;
  const numara = (y: number): string | undefined => {
    const n = y === 0 ? (x[7] ?? x[8] ?? x[13] ?? x[14]) : (x[9] ?? x[10] ?? x[11] ?? x[12]);
    return n === undefined ? undefined : genelKurulEsasi(n, daire.ad);
  };
  const [esas, karar] = [numara(0), numara(1)];
  const duz = /^\d{4}\/[1-9]\d*$/u;
  if (esas === undefined || !duz.test(esas)) return null;
  return { mahkeme, daire: daire.ad, esas_no: esas, ...(karar !== undefined && duz.test(karar) ? { karar_no: karar } : {}) };
}

/** Daire ve kurul yazımları. */
const NOT_DAIRESI = /(?<![\p{L}\p{N}])(?:\d{1,2} ?\.? ?(?:hd|cd|(?:hukuk|ceza) daire(?:si)?\p{L}{0,6}|daire(?:si)?\p{L}{0,6}|d\.)|y?hgk|y?cgk|(?:hukuk|ceza) genel kurul\p{L}{0,6}|iddk|vddk)(?!\p{L})/gu;
/** Düz numara ya da ortasında daire yazan Genel Kurul esası. */
const NOT_NUMARASI = /(?<![\p{N}/])(?<!\p{N}\.)(?:19|20)\d{2}\/(?:(?:\(\d{1,2}\) ?\d{0,2}|\d{1,2})(?:\.?(?:md|hd|cd|h\.d|c\.d)\.?)? ?- ?\d{1,9}(?![\p{N}/])|[1-9]\d{0,6}(?![\p{N}/]))/gu;
/** Numaranın önündeki açık işaret: "E.", "E:", "K.No:", "Esas No", "Karar Sayısı:". */
const ONCEKI_ISARET = /(?<![\p{L}\p{N}-])(?:(e|k)(?: ?[.:](?: ?no ?[.:]?)?| ?no ?[.:])|(esas|karar)(?: (?:no|numarası|sayısı) ?[.:]?| ?:)) ?$/u;
/** Yalın "Esas 2024/512": yalnız sözün başında, noktalamadan ya da daire adından sonra ("karara esas 2023/1" değil). */
const YALIN_ESAS = /(?:^|[,;(]|\p{N} ?k\.?|(?<!\p{L})(?:hd|cd|hgk|cgk|iddk|vddk|dairesi|kurulu|yargıtay|danıştay)\.?) ?esas $/u;
/** Ardındaki açık işaret. "E" ve "K" noktasız yalnız ikili yazımda sayılır (`ciftMi`); "Esas" ardından başka söz geliyorsa işaret değildir. */
const SONRAKI_ISARET = /^ ?(?:sayılı )?(e\.(?! ?k(?!\p{L}))(?!\p{L})|k\.(?!\p{L})|es\.|esas(?=$| ?[,;.)(]| (?:sayılı|numaralı|no|dosya|karar|\d{4}\/))|karar(?!\p{L}))/u;
const NOKTASIZ_ISARET = /^ ?([ek])(?![\p{L}\p{N}.-])/u;
/** İşaretsiz numaranın ardında karar sözü: numara esas diye verilmez, ama atıf olduğu bellidir. */
const KARAR_SOZU_ARDI = /^ ?(?:(?:sayılı|numaralı|nolu|no\.lu) )?(?:kararı?n?[ıi]?(?!\p{L})|ilam|kr\.|\(k\))/u;
/** Daire ile numara arasında yalnız bunlar varken numaradan sonra söz bitiyorsa ya da ikinci numara geliyorsa atıftır. */
const DAIRE_NUMARA_ARASI = /^\.?(?:['’]\p{L}{1,5})?[ ,]{0,2}(?:\d{1,2}\.\d{1,2}\.\d{4}(?: tarihli)?,? ?)?$/u;
const ATIF_SONU = /^ ?(?:$|[,;)]|-? ?\d{4}\/)/u;
/** Anılan mercinin `mahkeme_duzeyi` değeri; nottaki öneri içindir. */
const OBUR_DUZEYLER: readonly { kalip: RegExp; duzey: string }[] = [
  { kalip: /(?<!\p{L})(?:(?:bam|bim)(?!\p{L})|bölge adliye|bölge idare|istinaf)/u, duzey: "istinaf" },
  { kalip: /(?<!\p{L})(?:(?:iş|hukuk|ceza|ticaret|vergi|idare|aile|tüketici|icra|kadastro|çocuk|hakları) mahkemesi|ilk derece)(?<!bölge idare mahkemesi)/u, duzey: "ilk_derece" },
  { kalip: /(?<!\p{L})(?:aym(?!\p{L})|anayasa mahkemesi)/u, duzey: "anayasa" },
  { kalip: /uyuşmazlık mahkemesi/u, duzey: "uyusmazlik" },
];
const SAYISTAY_ANISI = /(?<!\p{L})sayıştay/u;

/** Numarasız not: tam atıf okunamayan sözde atıf olduğu belliyse yazılır. */
function yarimAtifNotu(metin: string): string | null {
  const k = trKucuk(metin.slice(0, 2_000).replace(/\s+/gu, " "));
  const numaralar = [...k.matchAll(NOT_NUMARASI)].slice(0, 8).map((x) => ({ bas: x.index, son: x.index + x[0].length }));
  if (numaralar.length === 0) return null;
  const daireSonlari = [...k.matchAll(NOT_DAIRESI)].map((x) => x.index + x[0].length);
  const duzeyler = OBUR_DUZEYLER.filter((m) => m.kalip.test(k)).map((m) => m.duzey);
  const sayistay = SAYISTAY_ANISI.test(k);

  const once = (n: { bas: number }): string | undefined => {
    const onu = k.slice(Math.max(0, n.bas - 24), n.bas);
    const x = ONCEKI_ISARET.exec(onu);
    return x !== null ? (x[1] ?? x[2]) : YALIN_ESAS.test(onu) ? "esas" : undefined;
  };
  const ardi = (n: { son: number }): string => k.slice(n.son, n.son + 24);
  // "2024/512 E, 2025/880 K": noktasız harf yalnız ikisi birden yazılmışsa işarettir.
  const ciftMi = numaralar.length > 1 && NOKTASIZ_ISARET.exec(ardi(numaralar[0]!)) !== null && NOKTASIZ_ISARET.exec(ardi(numaralar[1]!)) !== null;
  const sonra = (n: { son: number }): string | undefined => (SONRAKI_ISARET.exec(ardi(n)) ?? (ciftMi ? NOKTASIZ_ISARET.exec(ardi(n)) : null))?.[1];
  // İşaret ya hep önde ya hep arkadadır; «2024/512 K. 2025/880»de «K.» ikincinindir.
  const onde = once(numaralar[0]!) !== undefined || (numaralar.length > 1 && sonra(numaralar[1]!) === undefined && once(numaralar[1]!) !== undefined);
  const isaretli = numaralar.flatMap((n) => (onde ? once(n) : sonra(n)) ?? []);

  const merciVar = daireSonlari.length > 0 || /(?<!\p{L})(?:yargıtay|y\.|danıştay|d\.(?= ?\d))/u.test(k) || sayistay || duzeyler.length > 0 || metin.slice(0, 2_000).search(MAHKEME_KISALTMASI) >= 0;
  const ikili = isaretli.some((i) => i.startsWith("e")) && isaretli.some((i) => i.startsWith("k"));
  const isaretsizAtif = numaralar.some((n) => KARAR_SOZU_ARDI.test(ardi(n)) || daireSonlari.some((son) => son <= n.bas && DAIRE_NUMARA_ARASI.test(k.slice(son, n.bas)) && ATIF_SONU.test(ardi(n))));
  if (!(merciVar && (isaretli.length > 0 || isaretsizAtif)) && !ikili) return null;

  const yalnizKarar = isaretli.length > 0 && isaretli.every((i) => i.startsWith("k"));
  const duzeySozu = duzeyler.length === 0 ? "" : ` Anılan mahkeme için mahkeme_duzeyi: ${JSON.stringify(duzeyler)} ekleyin.`;
  const sayistaySozu = sayistay ? ' Sayıştay kararları burada değil: kurum_karari_ara(kurum:"sayistay").' : "";
  const kararSozu = yalnizKarar ? " Karar numarası tek başına aranamaz." : "";
  return numarasizNot(`${kararSozu} Mahkemeyi ya da daireyi daire alanına, esas numarasını esas_no alanına ayrı yazın.${duzeySozu}${sayistaySozu}`);
}

const numarasizNot = (ek: string): string => `karar_atfi: metin bir karar numarası taşıyor; ${NUMARA_SOZLE_BULUNMAZ}${ek}`;

const NUMARA_SOZLE_BULUNMAZ = "söz araması numarayı güvenilir bulmaz (boş ya da ilgisiz sonuç karar olmadığını göstermez).";

/**
 * `karar_ara.metin`e karar atfı yazılmışsa not; yoksa `null`. Numaralı hazır çağrı yalnız sözün tamamı dilbilgisine uyarsa (`darAtif`); ayıklayıcının tam atıf okuduğu başka sözde ve `yarimAtifNotu`nda not numarasızdır.
 */
export function kararAtfiNotu(metin: string): string | null {
  const a = darAtif(metin);
  if (a !== null) {
    const dogrulama = a.karar_no === undefined ? "doğrulamak için kunye_dogrula daire, esas ve karar numarasını birlikte ister" : `atfı doğrulamak için kunye_dogrula(metin:${JSON.stringify(atifMetni({ tur: "karar", ...a, karar_no: a.karar_no }))})`;
    return `karar_atfi: metin bir karar atfı taşıyor; ${NUMARA_SOZLE_BULUNMAZ} Hazır çağrı: karar_ara(daire:${JSON.stringify(a.daire)},esas_no:"${a.esas_no}"); ${dogrulama}`;
  }
  if (atiflariAyiklaDetay(metin).atiflar.some((x) => x.tur === "karar")) return numarasizNot(" Mahkemeyi ya da daireyi daire alanına, esas numarasını esas_no alanına ayrı yazın.");
  return yarimAtifNotu(metin);
}
