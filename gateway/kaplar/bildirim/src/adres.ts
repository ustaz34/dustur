// Programa mesaj gidecek adresin denetimi (tasarım 2026-12-27 proje aboneliği §8.2, §9). Saf işlev: ağa çıkmaz, ad çözmez.
//
// Bu denetim sözdizimine bakar. Herkese açık görünen bir ad özel bir IP'ye çözülebilir; onu Worker'ın çalıştığı ağ engeller (`global_fetch_strictly_public`), adresin sahipliğini de
// sınama mesajı gösterir (`teslimat.ts`). `URL` IP'nin bütün yazımlarını (`0x7f.1`, `2130706433`, tam genişlikte rakam) düz IPv4'e çevirir; ayrıca aranmaz.

const ADRES_AZAMI = 2_048;

/** İnternette sahibi olmayan ad sonları: yerel ağ, iç ağ ve ayrılmış adlar (RFC 6761, RFC 6762, RFC 7686, RFC 8375, ICANN `internal`). */
const IC_SONLAR: ReadonlySet<string> = new Set(["localhost", "local", "internal", "intranet", "lan", "home", "corp", "private", "arpa", "test", "example", "invalid", "onion"]);

const ret = (neden: string) => ({ tamam: false, neden }) as const;

/** `neden` kullanıcıya gösterilir; adresi ya da bir parçasını yinelemez. `yasakHostlar`: kendi sunucularımızın ana makine adları. */
export function adresiDenetle(url: string, yasakHostlar: readonly string[]): { tamam: true; url: string } | { tamam: false; neden: string } {
  if (url.length > ADRES_AZAMI) return ret(`adres çok uzun (en çok ${ADRES_AZAMI} karakter)`);
  const u = URL.parse(url);
  if (u === null) return ret("adres okunamadı; https:// ile başlayan tam adres gerekir");
  if (u.protocol !== "https:") return ret("yalnız https adresi kabul edilir");
  if (u.username !== "" || u.password !== "") return ret("kullanıcı adı ya da parola taşıyan adres kabul edilmez");
  if (u.port !== "") return ret("yalnız 443 kapısı kabul edilir");

  const ad = u.hostname;
  const son = ad.slice(ad.lastIndexOf(".") + 1);
  if (ad.startsWith("[") || /^\d+$/.test(son)) return ret("IP adresi kabul edilmez; alan adı gerekir");
  if (son === "") return ret("noktayla biten alan adı kabul edilmez");
  if (!ad.includes(".") || IC_SONLAR.has(son)) return ret("internetten erişilen bir alan adı gerekir");

  for (const ham of yasakHostlar) {
    const yasak = ham.trim().toLowerCase();
    // `-` ile biten önek: aynı Worker'ın sürüm önizleme adresi (`<sürüm>-<ad>.<alt alan>.workers.dev`).
    if (yasak !== "" && (ad === yasak || ad.endsWith(`.${yasak}`) || ad.endsWith(`-${yasak}`))) return ret("kendi sunucumuzun adresine mesaj yollanmaz");
  }
  u.hash = "";
  return { tamam: true, url: u.href };
}
