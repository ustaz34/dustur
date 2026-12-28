// İdari para cezası tutarlarının verisi (`ceza_tutari`). Yıllık bakım: `docs/uyum-bakim.md` «İdari para cezası tutarları».
//
// Sayılar ve adresler metinlerden okundu (28–29 Aralık 2026). Buraya ezberden sayı yazılmaz; oranı eksik yıl için tahmin yapılmaz.

/** `baz`: yeniden değerleme oranı, yüzdenin yüz katı (12293 = %122,93). `dayanak`: oranı ilan eden metin. */
export type Oran = { baz: number; dayanak: string };

const oran = (baz: number, dayanak: string): Oran => ({ baz, dayanak });
const teblig = (kimlik: number): string => `tr://teblig/${kimlik}`;

/** Yıl → o yılın yeniden değerleme oranı (Vergi Usul Kanunu Genel Tebliğleri). Y yılının oranı tutarı Y+1 yılının başında artırır. */
export const ORANLAR: Readonly<Record<number, Oran>> = {
  2005: oran(980, teblig(9616)),
  2006: oran(780, teblig(10805)),
  2007: oran(720, teblig(11720)),
  2008: oran(1_200, teblig(12609)),
  2009: oran(220, teblig(13553)),
  2010: oran(770, teblig(14434)),
  2011: oran(1_026, teblig(15540)),
  2012: oran(780, teblig(16757)),
  2013: oran(393, teblig(19032)),
  2014: oran(1_011, teblig(20215)),
  2015: oran(558, teblig(21231)),
  2016: oran(383, teblig(23038)),
  2017: oran(1_447, teblig(24085)),
  2018: oran(2_373, teblig(29019)),
  2019: oran(2_258, teblig(34054)),
  2020: oran(911, teblig(36019)),
  2021: oran(3_620, teblig(39068)),
  2022: oran(12_293, teblig(39846)),
  2023: oran(5_846, teblig(40441)),
  2024: oran(4_393, teblig(41075)),
  2025: oran(2_549, teblig(42717)),
  2026: oran(2_783, "tr://rg/2026-11-24/3"),
};

/**
 * `ad`: gazetedeki resmî ad; yoksa yanıtta betimleme yazılır.
 * `kapsam`: tebliğ kanunun yalnız bir bölümünü ilan ediyorsa.
 */
export type Teblig = { tr_uri: string; ad?: string; kapsam?: string };

/** Yıl → kanun numarası → o yılın tutarlarını ilan eden Resmî Gazete tebliği. */
export const TEBLIGLER: Readonly<Record<number, Readonly<Record<string, Teblig>>>> = {
  2026: {
    "6502": { tr_uri: "tr://rg/2025-12-23/6" },
    "6585": { tr_uri: "tr://rg/2025-12-20/8" },
    "6102": { tr_uri: "tr://rg/2025-12-17/6" },
    "6563": { tr_uri: "tr://rg/2025-12-25/2" },
  },
  2027: {
    "6102": { tr_uri: "tr://rg/2026-12-10/11", ad: "6102 Sayılı Türk Ticaret Kanununa Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ" },
    "5300": { tr_uri: "tr://rg/2026-12-11/13", ad: "5300 Sayılı Tarım Ürünleri Lisanslı Depoculuk Kanununun 34 üncü Maddesine Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ" },
    "4054": { tr_uri: "tr://rg/2026-12-11/15", kapsam: "yalnız m.16/1 alt sınırı", ad: "4054 Sayılı Rekabetin Korunması Hakkında Kanunun 16 ncı Maddesinin Birinci Fıkrasında Öngörülen İdari Para Cezası Alt Sınırının 31/12/2027 Tarihine Kadar Geçerli Olmak Üzere Artırılmasına İlişkin Tebliğ (No: 2027/1)" },
    "6563": { tr_uri: "tr://rg/2026-12-16/7", ad: "6563 Sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanunun 12 nci Maddesine Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ" },
    "6585": { tr_uri: "tr://rg/2026-12-16/8", ad: "6585 Sayılı Perakende Ticaretin Düzenlenmesi Hakkında Kanunun 18 inci Maddesine Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ" },
    "7381": { tr_uri: "tr://rg/2026-12-18/11", ad: "7381 Sayılı Nükleer Düzenleme Kanununun 25 inci Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezalarına İlişkin Tebliğ" },
    "2872": { tr_uri: "tr://rg/2026-12-23/5", ad: "2872 Sayılı Çevre Kanunu Uyarınca Verilecek İdari Para Cezalarına İlişkin Tebliğ (2027/1)" },
    "6502": { tr_uri: "tr://rg/2026-12-25/9", ad: "6502 Sayılı Tüketicinin Korunması Hakkında Kanunun 77 nci Maddesine Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ" },
    "4646": { tr_uri: "tr://rg/2026-12-25/11", ad: "4646 Sayılı Doğal Gaz Piyasası Kanununun (Elektrik Piyasası Kanununda Değişiklik Yapılması ve Doğal Gaz Piyasası Hakkında Kanun) 9 uncu Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezaları Hakkında Tebliğ" },
    "5015": { tr_uri: "tr://rg/2026-12-25/12", ad: "5015 Sayılı Petrol Piyasası Kanununun 19 uncu Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezaları Hakkında Tebliğ" },
    "5307": { tr_uri: "tr://rg/2026-12-25/13", ad: "5307 Sayılı Sıvılaştırılmış Petrol Gazları (LPG) Piyasası Kanunu ve Elektrik Piyasası Kanununda Değişiklik Yapılmasına Dair Kanunun 16 ncı Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezaları Hakkında Tebliğ" },
    "6446": { tr_uri: "tr://rg/2026-12-25/14", ad: "6446 Sayılı Elektrik Piyasası Kanununun 16 ncı Maddesi Uyarınca 2027 Yılında Uygulanacak İdari Para Cezaları Hakkında Tebliğ" },
  },
};

/** Kanunun metnindeki maktu tutarlar: `yil` tutarın geçerli olduğu ilk takvim yılıdır. */
export type GomuluTutar = { ad: string; alt: number; ust: number; yil: number };

export const GOMULU_TUTARLAR: Readonly<Record<string, readonly GomuluTutar[]>> = {
  "6698": [
    { ad: "6698 m.18/1 (a)", alt: 5_000, ust: 100_000, yil: 2016 },
    { ad: "6698 m.18/1 (b)", alt: 15_000, ust: 1_000_000, yil: 2016 },
    { ad: "6698 m.18/1 (c)", alt: 25_000, ust: 1_000_000, yil: 2016 },
    { ad: "6698 m.18/1 (ç)", alt: 20_000, ust: 1_000_000, yil: 2016 },
    // Ek: 2/3/2024-7499/35
    { ad: "6698 m.18/1 (d)", alt: 50_000, ust: 1_000_000, yil: 2024 },
  ],
};

/** Genel kuralın uymadığı kanunlar: hesap yapılmaz, sebebi ve yapılacak olan yazılır. */
export const KURAL_DISI: Readonly<Record<string, string>> = {
  "213":
    "Vergi Usul Kanunu (213) tutarları için hesap yapılmadı: tutarları yılı için ayrı Vergi Usul Kanunu Genel Tebliğiyle ilan edilir ve kendi kesir kuralı vardır. O yılın tebliğini önceki yılın Aralık ayındaki Resmî Gazete'de arayın (resmi_gazete_ara).",
};

/** Genel kural (5326 m.17/7) kendisine uygulanan kanun: «kendi artırma kuralı» uyarısı yazılmaz. */
export const GENEL_KURAL_KANUNU = "5326";

export const KURAL = {
  metin:
    "İdarî para cezaları her takvim yılı başından geçerli olmak üzere o yıl için … yeniden değerleme oranında artırılarak uygulanır. Bu suretle idarî para cezasının hesabında bir Türk Lirasının küsuru dikkate alınmaz. Bu fıkra hükmü, nispi nitelikteki idarî para cezaları açısından uygulanmaz.",
  tr_uri: "tr://kanun/5326/m17",
} as const;
