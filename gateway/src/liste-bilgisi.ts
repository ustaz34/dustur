// Liste uyarlayıcısından araca giden iki bilgi: siteye giden süzgece uymayan karar sayısı (TİHEK) ve listenin dökümü (KGK). Yanıtın `uyarilar`ında durur: önbellekten gelen liste de bilgisini taşısın.
// Zarfa ham hâlleri çıkmaz: `araclar/kurum-liste.ts: listeOku` nota çevirir, `federasyon.ts: kurumMetniGetir` atar.

/** Gelen kararlardan (`gelen`) süzgece uymayanların (`uymayan`) sayısı. */
export type SuzgecFarki = { alan: "yil" | "soz"; uymayan: number; gelen: number };
const FARK = /^suzgec_uymuyor\/(yil|soz)\/([0-9]+)\/([0-9]+)$/;
export const farkUyarisi = ({ alan, uymayan, gelen }: SuzgecFarki): string => `suzgec_uymuyor/${alan}/${uymayan}/${gelen}`;

/** `satir`: sayfadaki bütün satırlar. `suzulen`: listeye alınmayan türden. `baglantisiz`: bağlantısı belge olmadığından yalnız başlığı verilen. Günler bütün satırlarındır, okunamadıysa `null`. */
export type ListeDokumu = { satir: number; suzulen: number; baglantisiz: number; enEski: string | null; enYeni: string | null };
const DOKUM = /^liste_dokumu\/([0-9]+)\/([0-9]+)\/([0-9]+)\/([0-9-]+)\/([0-9-]+)$/;
export const dokumUyarisi = (d: ListeDokumu): string => `liste_dokumu/${d.satir}/${d.suzulen}/${d.baglantisiz}/${d.enEski ?? "-"}/${d.enYeni ?? "-"}`;

export const listeBilgisiMi = (uyari: string): boolean => FARK.test(uyari) || DOKUM.test(uyari);

/** Uyarılardan ayrılan bilgi. */
export function listeBilgisi(uyarilar: readonly string[]): { farklar: SuzgecFarki[]; dokum: ListeDokumu | null; kalan: string[] } {
  const farklar = uyarilar.flatMap((u): SuzgecFarki[] => {
    const e = FARK.exec(u);
    return e === null ? [] : [{ alan: e[1] as SuzgecFarki["alan"], uymayan: Number(e[2]), gelen: Number(e[3]) }];
  });
  const d = uyarilar.map((u) => DOKUM.exec(u)).find((e) => e !== null);
  const gun = (deger: string): string | null => (deger === "-" ? null : deger);
  return {
    farklar,
    dokum: d == null ? null : { satir: Number(d[1]), suzulen: Number(d[2]), baglantisiz: Number(d[3]), enEski: gun(d[4]!), enYeni: gun(d[5]!) },
    kalan: uyarilar.filter((u) => !listeBilgisiMi(u)),
  };
}
