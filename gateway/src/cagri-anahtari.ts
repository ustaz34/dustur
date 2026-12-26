// Tek uçuş (çağrı) anahtarı (Task 12, Task 14'te ayrı dosyaya taşındı).
//
// Bekçi (`bekci.ts`) `cloudflare:workers`'ı içe aktarır ve düz Node'da yüklenemez; federasyon katmanı (`federasyon.ts`) anahtarı
// hesaplamak için buna ihtiyaç duyar ve Node'da test edilebilmelidir. Bu yüzden saf (çalışma zamanından bağımsız) hesap burada durur;
// `bekci.ts` aynı adla yeniden dışa açar (var olan içe aktarmalar bozulmaz).

function kanonikJson(deger: unknown): string {
  if (deger === undefined) return "null";
  if (deger === null || typeof deger !== "object") return JSON.stringify(deger) ?? "null";
  const nesne = deger as { toJSON?: () => unknown };
  if (typeof nesne.toJSON === "function") return kanonikJson(nesne.toJSON());
  if (Array.isArray(deger)) return `[${deger.map((e) => kanonikJson(e)).join(",")}]`;
  const kayit = deger as Record<string, unknown>;
  const parcalar = Object.keys(kayit)
    .filter((anahtar) => kayit[anahtar] !== undefined)
    .sort()
    .map((anahtar) => `${JSON.stringify(anahtar)}:${kanonikJson(kayit[anahtar])}`);
  return `{${parcalar.join(",")}}`;
}

/**
 * Tek uçuş anahtarı: `sha256(kaynak "\n" islem "\n" kanonik JSON)` (hex). Kanonik JSON: anahtarlar özyinelemeli sıralı,
 * boşluksuz. Ham gövde anahtarda ya da herhangi bir günlükte yer almaz.
 */
export async function cagriAnahtari(kaynak: string, islem: string, govde: unknown): Promise<string> {
  const girdi = new TextEncoder().encode(`${kaynak}\n${islem}\n${kanonikJson(govde)}`);
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", girdi));
  return Array.from(ozet, (bayt) => bayt.toString(16).padStart(2, "0")).join("");
}
