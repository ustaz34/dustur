// Kısaltmasıyla anılan kurumların resmî adları. Tek sözlük budur: bildirim kabı kurulu buradan tanır (`kaplar/bildirim/src/kurullar.ts`), mevzuat araması kısaltmayı buradan açar (`mevzuat-adi.ts` `kurumAcilimi`).
// Kanun kısaltmaları burada değil `kanun-adlari.ts`tedir; ikisinde de olan (`KVKK`, `SPK`, `KİK`) aramada ancak ardında kurum sözü varsa kurumdur.

/** `kurum`: kurulun bağlı olduğu kurumun adı; başlık ve ajan ikisini de yazabilir. `yanlis`: yaygın ama resmî olmayan ad. */
export type KurumAdi = { ad: string; kurum?: string; kisaltma: string; yanlis?: string };

/** Kararı abonelikle izlenebilen kurullar. */
export const KURULLAR: readonly KurumAdi[] = [
  { ad: "Kişisel Verileri Koruma Kurulu", kurum: "Kişisel Verileri Koruma Kurumu", kisaltma: "KVKK", yanlis: "Kişisel Verilerin Korunması" },
  { ad: "Rekabet Kurulu", kurum: "Rekabet Kurumu", kisaltma: "RK" },
  { ad: "Bilgi Teknolojileri ve İletişim Kurulu", kurum: "Bilgi Teknolojileri ve İletişim Kurumu", kisaltma: "BTK" },
  { ad: "Bankacılık Düzenleme ve Denetleme Kurulu", kurum: "Bankacılık Düzenleme ve Denetleme Kurumu", kisaltma: "BDDK" },
  { ad: "Sermaye Piyasası Kurulu", kisaltma: "SPK" },
  { ad: "Enerji Piyasası Düzenleme Kurulu", kurum: "Enerji Piyasası Düzenleme Kurumu", kisaltma: "EPDK" },
  { ad: "Kamu İhale Kurulu", kurum: "Kamu İhale Kurumu", kisaltma: "KİK" },
  { ad: "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurulu", kurum: "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumu", kisaltma: "KGK" },
  { ad: "Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurulu", kurum: "Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurumu", kisaltma: "SEDDK" },
  { ad: "Nükleer Düzenleme Kurulu", kurum: "Nükleer Düzenleme Kurumu", kisaltma: "NDK" },
  { ad: "Radyo ve Televizyon Üst Kurulu", kisaltma: "RTÜK" },
  { ad: "Yükseköğretim Kurulu", kisaltma: "YÖK" },
  { ad: "Hâkimler ve Savcılar Kurulu", kisaltma: "HSK" },
  { ad: "Yüksek Seçim Kurulu", kisaltma: "YSK" },
];

/** Mevzuatı kısaltmasıyla aranan öbür kurumlar: kararı izlenen kurul değildirler, bildirim kabı bunları kurul saymaz. */
export const OBUR_KURUMLAR: readonly KurumAdi[] = [
  { ad: "Mali Suçları Araştırma Kurulu", kisaltma: "MASAK" },
  { ad: "Türkiye Cumhuriyet Merkez Bankası", kisaltma: "TCMB" },
  { ad: "Sosyal Güvenlik Kurumu", kisaltma: "SGK" },
  { ad: "Gelir İdaresi Başkanlığı", kisaltma: "GİB" },
  { ad: "Tasarruf Mevduatı Sigorta Fonu", kisaltma: "TMSF" },
];
