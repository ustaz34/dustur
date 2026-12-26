// Kanunların kabul yılı: kanundan eski bir karar, o numarayla başka (çoğu kez mülga) kanunu anıyordur; güncel kanunun değişikliği ona bağlanmaz (tasarım 2026-12-23 §6.2, §6.3).
//
// Satırlar yerel kararlarda en çok anılan 60 kanundur (9.831 kararlık örnek, 23 Aralık 2026). Arşivde kabul tarihi alanı yoktur; yıl, mevzuat tohumunun (Deniz1923, `maddeler-2dc6169aeac1`; 42.458 madde)
// metinlerinden okundu: `11/1/2011 tarihli ve 6098 sayılı Türk Borçlar Kanunu` atıfları ve `(Değişik: 1/7/2016-6723/9 md.)` notları (nottaki gün kanunun kabul günüdür). Satır yorumunda gün, kanıtın yeri
// ve aynı günü söyleyen yer sayısı durur. Kanıtsız yıl yazılmaz: 6212 ve 4421 çok anılıyor, tohumda tarihleri yok.
//
// Numara iki ayrı kanununsa yıl, atıfların en az onda dokuzunun gösterdiği kanunundur; 7201'de eskisidir. Atıfların bölündüğü 6763 (1956, 2016) ve 3201 (1937, 1985) yazılmadı.

export const KANUN_KABUL_YILI: ReadonlyMap<string, number> = new Map([
  ["5271", 2004], // 4/12/2004: Ceza Muhakemesi Kanunu (2918 m.48, toplam 73 yer)
  ["6100", 2011], // 12/1/2011: Hukuk Muhakemeleri Kanunu (tüzük 20135150 m.24, toplam 24 yer)
  ["5237", 2004], // 26/9/2004: Türk Ceza Kanunu (2918 m.41, toplam 118 yer); aynı numaralı öbür kanun 1948
  ["1412", 1929], // 4/4/1929: Ceza Muhakemeleri Usulü Kanunu (5320 m.2, toplam 10 yer)
  ["5320", 2005], // 23/3/2005: Ceza Muhakemesi Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun (5275 m.59, toplam 8 yer)
  ["2577", 1982], // 6/1/1982: İdari Yargılama Usulü Kanunu (7075 m.7, toplam 24 yer)
  ["1086", 1927], // 18/6/1927: Hukuk Usulü Muhakemeleri Kanunu (3289 m.ek 9/A, toplam 21 yer)
  ["6723", 2016], // 1/7/2016: değişiklik kanunu (24 değişiklik notu, ilki 2802 m.28)
  ["2004", 1932], // 9/6/1932: İcra ve İflas Kanunu (2918 m.ek 14, toplam 52 yer)
  ["6102", 2011], // 13/1/2011: Türk Ticaret Kanunu (6585 m.7, toplam 53 yer)
  ["2709", 1982], // 18/10/1982: Türkiye Cumhuriyeti Anayasası (7142 m.1)
  ["6098", 2011], // 11/1/2011: Türk Borçlar Kanunu (2918 m.90, toplam 22 yer)
  ["4721", 2001], // 22/11/2001: Türk Medeni Kanunu (2547 m.ek 11, toplam 63 yer)
  ["2797", 1983], // 4/2/1983: Yargıtay Kanunu (6087 m.38, toplam 5 yer)
  ["3713", 1991], // 12/4/1991: Terörle Mücadele Kanunu (2918 m.92, toplam 62 yer)
  ["2942", 1983], // 4/11/1983: Kamulaştırma Kanunu (7432 m.3, toplam 35 yer)
  ["5607", 2007], // 21/3/2007: Kaçakçılıkla Mücadele Kanunu (2918 m.41, toplam 21 yer)
  ["2918", 1983], // 13/10/1983: Karayolları Trafik Kanunu (5393 m.84, toplam 48 yer)
  ["3402", 1987], // 21/6/1987: Kadastro Kanunu (tüzük 200814001 m.5, toplam 23 yer); aynı numaralı öbür kanun 1938
  ["5510", 2006], // 31/5/2006: Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu (2918 m.92, toplam 455 yer)
  ["7079", 2018], // 1/2/2018: değişiklik kanunu (143 değişiklik notu, ilki 2918 m.5/A)
  ["4857", 2003], // 22/5/2003: İş Kanunu (2547 m.53, toplam 61 yer)
  ["6545", 2014], // 18/6/2014: değişiklik kanunu (5275 m.geçici 9, toplam 106 yer)
  ["213", 1961], // 4/1/1961: Vergi Usul Kanunu (2918 m.33, toplam 144 yer)
  ["7201", 1959], // 11/2/1959: Tebligat Kanunu (2547 m.54, toplam 58 yer); aynı numaralı öbür kanun 2019
  ["5235", 2004], // 26/9/2004: Adlî Yargı İlk Derece Mahkemeleri ile Bölge Adliye Mahkemelerinin Kuruluş, Görev ve Yetkileri Hakkında Kanun (2004 m.geçici 7, toplam 11 yer)
  ["5684", 2007], // 3/6/2007: Sigortacılık Kanunu (2918 m.98, toplam 34 yer)
  ["7242", 2020], // 14/4/2020: değişiklik kanunu (71 değişiklik notu, ilki 2802 m.114); aynı numaralı öbür kanun 1959
  ["7188", 2019], // 17/10/2019: değişiklik kanunu (50 değişiklik notu, ilki 2547 m.ek 41)
  ["6831", 1956], // 31/8/1956: Orman Kanunu (7432 m.3, toplam 44 yer)
  ["492", 1964], // 2/7/1964: Harçlar Kanunu (7034 m.4, toplam 93 yer)
  ["5275", 2004], // 13/12/2004: Ceza ve Güvenlik Tedbirlerinin İnfazı Hakkında Kanun (5271 m.109, toplam 19 yer)
  ["506", 1964], // 17/7/1964: Sosyal Sigortalar Kanunu (5510 m.38, toplam 52 yer)
  ["6769", 2016], // 22/12/2016: Sınai Mülkiyet Kanunu (2547 m.ek 32, toplam 14 yer)
  ["6325", 2012], // 7/6/2012: Hukuk Uyuşmazlıklarında Arabuluculuk Kanunu (926 m.46, toplam 8 yer)
  ["6217", 2011], // 31/3/2011: Yargı Hizmetlerinin Hızlandırılması Amacıyla Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun (6353 m.53, toplam 24 yer); aynı numaralı öbür kanun 1954
  ["7423", 2022], // 30/11/2022: değişiklik kanunu (9 değişiklik notu, ilki 213 m.359)
  ["4734", 2002], // 4/1/2002: Kamu İhale Kanunu (7034 m.6, toplam 99 yer)
  ["818", 1926], // 22/4/1926: Borçlar Kanunu (5510 m.3, toplam 8 yer)
  ["1136", 1969], // 19/3/1969: Avukatlık Kanunu (5510 m.60, toplam 29 yer)
  ["7165", 2019], // 20/2/2019: değişiklik kanunu (12 değişiklik notu, ilki 2802 m.9/A)
  ["657", 1965], // 14/7/1965: Devlet Memurları Kanunu (2809 m.ek 158, toplam 220 yer); aynı numaralı öbür kanun 1925
  ["3194", 1985], // 3/5/1985: İmar Kanunu (7432 m.3, toplam 50 yer)
  ["6356", 2012], // 18/10/2012: Sendikalar ve Toplu İş Sözleşmesi Kanunu (5510 m.geçici 71, toplam 17 yer)
  ["5326", 2005], // 30/3/2005: Kabahatler Kanunu (6585 m.geçici 2, toplam 39 yer)
  ["6183", 1953], // 21/7/1953: Amme Alacaklarının Tahsil Usulü Hakkında Kanun (4749 m.8/A, toplam 146 yer)
  ["765", 1926], // 1/3/1926: Türk Ceza Kanunu (2942 m.33, toplam 10 yer)
  ["4458", 1999], // 27/10/1999: Gümrük Kanunu (3218 m.ek 5, toplam 36 yer)
  ["5252", 2004], // 4/11/2004: Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun (5607 m.geçici 8, toplam 4 yer)
  ["3095", 1984], // 4/12/1984: Kanuni Faiz ve Temerrüt Faizine İlişkin Kanun (5510 m.geçici 64, toplam 10 yer)
  ["6136", 1953], // 10/7/1953: Ateşli Silahlar ve Bıçaklar ile Diğer Aletler Hakkında Kanun (2918 m.41, toplam 22 yer)
  ["6762", 1956], // 29/6/1956: Türk Ticaret Kanunu (6107 m.6, toplam 23 yer)
  ["2576", 1982], // 6/1/1982: Bölge İdare Mahkemeleri, İdare Mahkemeleri ve Vergi Mahkemelerinin Kuruluşu ve Görevleri Hakkında Kanun (2709 m.geçici 12, toplam 5 yer)
  ["2802", 1983], // 24/2/1983: Hakimler ve Savcılar Kanunu (926 m.geçici 45, toplam 34 yer)
  ["6749", 2016], // 18/10/2016: Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun (7075 m.11, toplam 10 yer)
  ["6087", 2010], // 11/12/2010: Hakimler ve Savcılar Kurulu Kanunu (KHK 703 m.208, toplam 4 yer)
  ["2886", 1983], // 8/9/1983: Devlet İhale Kanunu (2547 m.ek 32, toplam 68 yer)
  ["4733", 2002], // 3/1/2002: Tütün, Tütün Mamulleri ve Alkol Piyasasının Düzenlenmesine Dair Kanun (213 m.359, toplam 15 yer)
  ["6459", 2013], // 11/4/2013: değişiklik kanunu (23 değişiklik notu, ilki 5275 m.geçici 5)
  ["4650", 2001], // 24/4/2001: değişiklik kanunu (21 değişiklik notu, ilki 2942 m.3)
]);

const TARIH = /^(\d{4})-\d{2}-\d{2}/;

/** Karar yılı kanunun kabul yılından eski mi? `null`: kanun tabloda yok ya da tarih `YYYY-AA-GG` değil, denetim yapılmadı. Aynı yıl eski sayılmaz. */
export function kararKanundanEskiMi(kanunNo: string, kararTarihi: string): boolean | null {
  const kabul = KANUN_KABUL_YILI.get(kanunNo);
  const yil = TARIH.exec(kararTarihi)?.[1];
  return kabul === undefined || yil === undefined ? null : Number(yil) < kabul;
}
