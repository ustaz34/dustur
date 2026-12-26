// `/authorize` ve diğer OAuth-dışı yollar için varsayılan işleyici (Task 11).
//
// `/authorize` Cloudflare Access arkasındadır: Access, sahibi oturum açtırır ve isteğe `Cf-Access-Jwt-Assertion`
// ekler; bu işleyici o belirteci yeniden doğrular (bkz. `sahibiDogrula`). Dinamik istemci kaydı açık olduğundan
// (MCP istemcileri kendini kaydeder), Access'ten geçen sahibe bile her istemci için açık onay ekranı gösterilir:
// onaysız otomatik izin, sahibin tarayıcısına bir bağlantı tıklatarak herhangi bir istemciye belirteç vermeye yarardı
// (karışık vekil). Onay tutamacı tek kullanımlık ve tarayıcıya çerezle bağlıdır (CSRF'e karşı), kütüphane sağlar.

import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";

import type { Env } from "./env";
import { sahibiDogrula } from "./erisim";

// Onay sayfasının CSP'si. `form-action` BİLEREK YOKTUR (R3 M-8): onay formu `/authorize`'a POST eder, yanıt ise istemcinin `redirect_uri`'sine (harici adres) 302 yönlendirir.
// Chromium `form-action` kısıtını form gönderiminin yönlendirmelerine de uygular; `form-action 'self'` bu akışı bozar, adres listesi ise istemciye göre değişir. Form eylemi sabit
// (`/authorize`) ve sayfadaki bütün değerler kaçışlı olduğundan formu başka bir adrese çevirecek bir yol yoktur; çerçeveleme (`frame-ancestors`) ve temel adres (`base-uri`) kapalıdır.
const SAYFA_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'";

function metin(govde: string, durum: number): Response {
  return new Response(govde, {
    status: durum,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Ayrıntı vermez: hangi denetimin başarısız olduğu istemciye söylenmez. */
function yasakli(): Response {
  return metin("Yetkisiz", 403);
}

export function kacir(deger: string): string {
  return deger
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type OnayAciklamasi = {
  clientName: string;
  clientDomain?: string;
  redirectUri: string;
  redirectHost: string;
  redirectIsLoopback: boolean;
};

function onaySayfasi(a: OnayAciklamasi, tutamac: string): string {
  const yerel = a.redirectIsLoopback
    ? `<p class="uyari">Bu uygulama bu bilgisayardaki bir programa dönecek. Adı ne olursa olsun, o adreste dinleyen herhangi bir program belirteci alabilir.</p>`
    : "";
  const alan = a.clientDomain ? `<p>Doğrulanmış alan: <strong>${kacir(a.clientDomain)}</strong></p>` : "";
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Erişim isteği</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem}
.uyari{border:1px solid #b45309;background:#fffbeb;padding:.6rem .8rem}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}dd{margin:0;word-break:break-all}
button{font:inherit;padding:.5rem 1rem;margin-right:.5rem}
</style>
</head>
<body>
<h1>Erişim isteği</h1>
<p><strong>${kacir(a.clientName)}</strong> adlı uygulama hukuk araç sunucunuza bağlanmak istiyor.</p>
${alan}
<dl>
<dt>Dönüş alanı</dt><dd><strong>${kacir(a.redirectHost)}</strong></dd>
<dt>Dönüş adresi</dt><dd>${kacir(a.redirectUri)}</dd>
</dl>
${yerel}
<p>Yalnız tanıdığınız bir uygulamanın isteğini onaylayın.</p>
<form method="post" action="/authorize">
<input type="hidden" name="handle" value="${kacir(tutamac)}">
<button type="submit" name="karar" value="onayla">Onayla</button>
<button type="submit" name="karar" value="reddet">Reddet</button>
</form>
</body>
</html>
`;
}

/** Yetkilendirme isteği hatası: güvenliyse istemciye yönlendirir, değilse yerelde 400 gösterir. */
function yetkiHatasi(hata: unknown): Response {
  if (hata instanceof AuthorizationError) {
    if (hata.redirectTo) return Response.redirect(hata.redirectTo, 302);
    return metin(hata.description || "Geçersiz yetkilendirme isteği", 400);
  }
  throw hata;
}

async function onayEkrani(istek: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  let yetki: AuthRequest;
  try {
    yetki = await oauth.parseAuthRequest(istek);
    const aciklama = await oauth.describeConsent(yetki);
    const { handle, headers } = await oauth.beginConsent(yetki);
    const basliklar = new Headers(headers);
    basliklar.set("content-type", "text/html; charset=utf-8");
    basliklar.set("cache-control", "no-store");
    basliklar.set("content-security-policy", SAYFA_CSP);
    return new Response(onaySayfasi(aciklama, handle), { status: 200, headers: basliklar });
  } catch (hata) {
    return yetkiHatasi(hata);
  }
}

async function onayIsle(istek: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  let form: FormData;
  try {
    form = await istek.formData();
  } catch {
    return metin("Geçersiz istek", 400);
  }
  const tutamac = form.get("handle");
  const karar = form.get("karar");
  if (typeof tutamac !== "string" || tutamac.length === 0) return metin("Geçersiz istek", 400);

  try {
    if (karar === "reddet") {
      const red = await oauth.denyConsent(istek, tutamac);
      const basliklar = new Headers(red.headers);
      basliklar.set("location", red.redirectTo);
      return new Response(null, { status: 302, headers: basliklar });
    }
    if (karar !== "onayla") return metin("Geçersiz istek", 400);

    const onay = await oauth.approveConsent(istek, tutamac);
    // Kapsam tanımlı değil: erişim, sahibin tüm araçlarıdır; istemcinin istediği kapsamlar belirtece yazılmaz.
    const { redirectTo } = await oauth.completeAuthorization({
      request: onay.request,
      userId: "sahip",
      scope: [],
      props: { rol: "sahip" },
      metadata: {},
    });
    const basliklar = new Headers(onay.headers);
    basliklar.set("location", redirectTo);
    basliklar.set("cache-control", "no-store");
    return new Response(null, { status: 302, headers: basliklar });
  } catch (hata) {
    return yetkiHatasi(hata);
  }
}

/** OAuthProvider'ın `defaultHandler`'ı: yalnız `/authorize` vardır. */
export const varsayilanIsleyici = {
  async fetch(istek: Request, env: Env): Promise<Response> {
    const yol = new URL(istek.url).pathname;
    if (yol !== "/authorize") return metin("Bulunamadı", 404);

    // Önce sahip doğrulaması: yöntem ya da gövde ne olursa olsun, Access'ten geçmeyen hiçbir şey görmez.
    const sahip = await sahibiDogrula(istek, env);
    if (!sahip.tamam) {
      console.warn(`/authorize reddedildi: ${sahip.neden}`);
      return yasakli();
    }

    if (istek.method === "GET") return onayEkrani(istek, env);
    if (istek.method === "POST") return onayIsle(istek, env);
    return metin("Yöntem desteklenmiyor", 405);
  },
};
