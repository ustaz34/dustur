/**
 * Araç girdisi geçersiz. Zarf DEĞİL: Task 15 bunu MCP araç hatasına (`isError: true`, Türkçe açıklama) çevirir.
 * `sorunlar` insan okunur Türkçe satırlardır (`alan: açıklama`); `message` hepsini birleştirir.
 *
 * Ayrı dosyadadır: `arama-ifadesi.ts` gibi saf modüller `federasyon.ts`e (döngüsel içe aktarma) bağlanmadan fırlatabilsin. `federasyon.ts` yeniden dışa açar.
 */
export class GirdiHatasi extends Error {
  readonly sorunlar: readonly string[];
  constructor(sorunlar: readonly string[]) {
    super(sorunlar.join("; "));
    this.name = "GirdiHatasi";
    this.sorunlar = sorunlar;
  }
}
