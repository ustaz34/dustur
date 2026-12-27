// Resmî Gazete kaleminden çıkan olayın biçimi (tasarım 2026-12-27 proje aboneliği §6.3). Saf tip dosyasıdır: hem ölçüm betikleri hem bildirim Worker'ı kullanır.

export const OLAY_TURLERI = ["kanun_degisikligi", "yeni_kanun", "khk", "cbk", "cb_karari", "yonetmelik", "teblig", "kurul_karari", "aym_iptal"] as const;
export type OlayTuru = (typeof OLAY_TURLERI)[number];

export type Islem = "degisti" | "eklendi" | "kaldirildi" | "iptal";

/** Fihristin bir kalemi. `kaynak_kalemi` kapıya geri verilen özgün kayıttır; burada okunmaz. */
export type GazeteKalemi = { gun: string; mukerrer: number | null; sira: number; baslik: string; resmi_link: string; kaynak_kalemi: unknown };

/** «Şimdi» alıntısının en çok karakteri; fazlası için resmî bağlantı verilir. */
export const ALINTI_AZAMI = 1_500;

export const EK_CETVEL = "ek cetvel";

export type Etkilenen = {
  /** `tr://kanun/5346`; adı bilinip adresi bilinmeyende null. */
  adres: string | null;
  ad: string | null;
  /** `maddeNoYaz` biçimi: "6", "geçici 11", "6/A"; ya da `EK_CETVEL`: kanuna ekli cetvel, liste, tarife. null: hangi madde olduğu anlaşılamadı. */
  maddeler: string[] | null;
  islem: Islem;
  /** Düzenlemenin tamamı kaldırıldı ya da iptal edildi. */
  butunuyle: boolean;
  iliski: "degisen" | "dayanak";
  /** Yeni metin, en çok `ALINTI_AZAMI` karakter; metin yoksa null. */
  simdi: string | null;
};

/** Anlaşılamayan her şey burada durur: belirsizlik haberi düşürmez. */
export const BILINMEYENLER = ["madde", "duzenleme", "metin", "yururluk"] as const;

export type Olay = {
  /** `rg:<gün>/<mükerrer, asıl sayıda 0>/<sıra>` */
  id: string;
  tur: OlayTuru;
  rg: { gun: string; mukerrer: number | null; sira: number; baslik: string; resmi_link: string };
  degistiren: { tur: "kanun" | "khk" | "cbk" | "aym"; no: string } | null;
  etkilenenler: Etkilenen[];
  /** `gun` yalnız tek ve kesin bir gün okunduysa; değilse yürürlük maddesi `alinti`dadır. */
  yururluk: { gun: string | null; alinti: string | null };
  bilinmeyenler: (typeof BILINMEYENLER)[number][];
};
