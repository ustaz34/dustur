// Belge metni kanaryasının kaydı ve «metni denenen kaynak» ölçütü (tasarım 2026-12-29 arıza haberi §3). Yazan taraf `metin-kanaryasi.ts`tir; okuyanlar `kaynak_saglik` ve arıza kaydı.
// Saf ve küçüktür: kaynak ve araç modüllerini çağırmaz. Kayıtta yalnız kaynağın bizdeki adı, gün ve durum durur; belge adı, kimlik, metin ve hata gövdesi GİRMEZ.

export const METIN_ANAHTARI = "metin:v1";
/** `olculmedi`: hız sınırı, dolu pay, liste gelmemesi: kaynak hakkında hüküm yok. */
export type MetinDurumu = "iyi" | "dustu" | "olculmedi";
/** `gun`: hükmün günü. `denendi`: son sıra günü (hüküm çıkmasa da); sıradaki kaynaklar buna göre seçilir. */
export type MetinKaydi = Record<string, { gun: string; durum: MetinDurumu; denendi?: string }>;

/** Bundan yeni başarı «okunan» sayılır: herkes en geç yedi günde sıra alır, bir gün pay. */
export const METIN_TAZE_GUN = 8;

/**
 * Manifestinde söylenmeyen «yalnız künye» kaynakları: uyarlayıcıları her ögeye sabit `metin_durumu: "verilmiyor"` yazar (`kaynak/adaptorler/clout.ts`, `tbmm.ts`) ve manifestte bunu söyleyen alan yoktur.
 * Öbür künye kaynakları manifestten okunur (`metin: yok`, `genel_adaptor.metin: yok`, metin işlemi olmaması). Yeni etkin kaynak `test/metin-kanaryasi.test.ts`teki tabloya yazılmadan geçmez.
 */
export const UYARLAYICIDA_KUNYE: ReadonlySet<string> = new Set(["clout", "tbmm"]);

const METIN_ISLEMLERI: readonly string[] = ["getir", "metin", "kalem_getir"];

type MetinManifesti = { metin?: unknown; genel_adaptor?: { metin?: unknown } | null; islemler?: readonly string[] };

/** Kaynağın belge metni verilir mi (kanarya dener mi)? */
export function metinVerilirMi(kaynak: string, manifest: object): boolean {
  const m = manifest as MetinManifesti;
  if (UYARLAYICIDA_KUNYE.has(kaynak) || m.metin === "yok" || m.genel_adaptor?.metin === "yok") return false;
  return (m.islemler ?? []).some((i) => METIN_ISLEMLERI.includes(i));
}

/** `2027-01-09` → gün sırası. */
export const gunSirasi = (gun: string): number => Math.floor(Date.parse(`${gun}T00:00:00Z`) / 86_400_000);

const DURUMLAR: ReadonlySet<unknown> = new Set(["iyi", "dustu", "olculmedi"]);

/** Kayıt metni → kayıt; biçimsiz öge atlanır, biçimsiz metin boş kayıttır. */
export function metinKaydiCoz(metin: string | null): MetinKaydi {
  try {
    const ham = Object(JSON.parse(metin ?? "{}")) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(ham).flatMap(([kaynak, k]) => {
        const { gun, durum, denendi } = Object(k) as { gun?: unknown; durum?: unknown; denendi?: unknown };
        return typeof gun === "string" && DURUMLAR.has(durum) ? [[kaynak, { gun, durum: durum as MetinDurumu, ...(typeof denendi === "string" ? { denendi } : {}) }]] : [];
      }),
    );
  } catch {
    return {};
  }
}
