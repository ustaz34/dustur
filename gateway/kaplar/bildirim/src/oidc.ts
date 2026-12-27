// GitHub Actions'ın kısa ömürlü kimlik belgesi (OIDC) (tasarım 2026-12-27 proje aboneliği §8.1, §9). Projede saklanan bir anahtar yoktur: iş belgeyi GitHub'dan alır, burada imzası ve talepleri denetlenir.
//
// Belgenin geçerli olması yetmez: deponun kayıtlı olduğuna ve yazarken dala `http.ts` bakar. Deponun ADI hiçbir karara girmez; ad değişir, başkası eski adı alabilir, `repository_id` ise değişmez.
// Belge, başlık ve talepler günlüğe yazılmaz, hataya konmaz.

import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";

export const GITHUB_KOKENI = "https://token.actions.githubusercontent.com";

const SAAT_SAPMASI_SN = 60;
/** jose `iat`ı yalnız `maxTokenAge` verilince denetler. Belgenin ömrünü `exp` belirler; bu üst sınır ondan kısa kalmamalıdır. */
const AZAMI_YAS_SN = 86_400;
/**
 * Yalnız deponun kendi dalında koşan işler. `pull_request_target`, `issue_comment` ve `workflow_run` belgesi de ana dalı gösterir, ama bu işleri dışarıdan biri başlatabilir: listede olmayan her olay reddedilir.
 */
const OLAYLAR: ReadonlySet<unknown> = new Set(["schedule", "workflow_dispatch", "push"]);
const DEPO_NO = /^\d{1,20}$/;
const YETKI = /^Bearer +([\w.-]+)$/i;

/** `ref`: işin koştuğu dal ya da etiket, tam adıyla (`refs/heads/main`). */
export type Kimlik = { depoNo: string; ref: string };

/** İmza anahtarlarına ulaşılamadı: belgenin geçerli olup olmadığı BİLİNMİYOR (503, 401 değil). */
export class KimlikDenetlenemedi extends Error {}

/** @returns kimlik geçersizse null; anahtarlar alınamazsa {@link KimlikDenetlenemedi} fırlatır (503, 401 değil). */
export async function kimligiDogrula(istek: Request, o: { hedefKitle: string; anahtarlar: JWTVerifyGetKey; an: Date }): Promise<Kimlik | null> {
  const belge = YETKI.exec(istek.headers.get("authorization") ?? "")?.[1];
  if (belge === undefined) return null;

  // Belgenin gösterdiği anahtarın listede olmaması belgenin kusurudur; bunun dışında anahtar bulurken çıkan her hata (ağ, süre, bozuk liste) bizim bakamadığımızdır.
  const anahtar: JWTVerifyGetKey = async (baslik, imza) => {
    try {
      return await o.anahtarlar(baslik, imza);
    } catch (hata) {
      if (hata instanceof errors.JWKSNoMatchingKey || hata instanceof errors.JWKSMultipleMatchingKeys) throw hata;
      throw new KimlikDenetlenemedi("GitHub'ın imza anahtarları alınamadı");
    }
  };

  let t: Record<string, unknown>;
  try {
    ({ payload: t } = await jwtVerify(belge, anahtar, {
      algorithms: ["RS256"],
      issuer: GITHUB_KOKENI,
      audience: o.hedefKitle,
      requiredClaims: ["exp"], // yoksa jose süreyi denetlemeden geçer
      maxTokenAge: AZAMI_YAS_SN,
      clockTolerance: SAAT_SAPMASI_SN,
      currentDate: o.an,
    }));
  } catch (hata) {
    if (hata instanceof errors.JOSEError) return null;
    throw hata;
  }

  // jose, hedef kitlesi liste olan belgeyi içinde biz varsak kabul eder; GitHub tek değer yazar, tam eşitlik aranır.
  if (t.aud !== o.hedefKitle || !OLAYLAR.has(t.event_name)) return null;
  const { repository_id: depoNo, ref } = t;
  return typeof depoNo === "string" && DEPO_NO.test(depoNo) && typeof ref === "string" ? { depoNo, ref } : null;
}

let cozucu: JWTVerifyGetKey | undefined;

/** GitHub'ın imza anahtarları. Liste izolede 10 dakika saklanır; bilinmeyen anahtar numarası onu en çok 30 saniyede bir yeniletir, yoksa uydurma belge yollayan herkes GitHub'a istek attırırdı. */
export function githubAnahtarlari(): JWTVerifyGetKey {
  return (cozucu ??= createRemoteJWKSet(new URL(`${GITHUB_KOKENI}/.well-known/jwks`), { timeoutDuration: 5_000, cooldownDuration: 30_000, cacheMaxAge: 600_000 }));
}
