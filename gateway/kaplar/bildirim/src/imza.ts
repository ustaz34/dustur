// Mesaj imzası: Standard Webhooks, asimetrik biçim (`v2a`; https://github.com/standard-webhooks/standard-webhooks, spec/standard-webhooks.md «Asymmetric signatures»).
//
//   imza = base64(ed25519(özel anahtar, SHA-256("<uç>.<kimlik>.<zaman>.<gövde>")))
//
// Uç kimliği imzanın içindedir ama mesajla YOLLANMAZ: alıcı kurulumda verilen kimliği kullanır; başka uca giden mesaj bu uca yeniden oynatılamaz.

/** Ed25519 özel anahtarının PKCS#8 zarfı (RFC 8410); ardından 32 baytlık tohum gelir. */
const PKCS8_ONEK = Uint8Array.of(0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20);
const OZEL_BICIM = /^whsk_([A-Za-z0-9+/]{43}=)$/;
/** Yazdırılabilir ASCII, nokta ve boşluk dışında: nokta imzalanan metnin ayırıcısıdır, kimlik ayrıca HTTP başlığıdır. */
const KIMLIK = /^[\x21-\x2d\x2f-\x7e]{1,256}$/;

const base64 = (bayt: Uint8Array): string => btoa(String.fromCharCode(...bayt));

/** Uç ya da mesaj kimliği imzalanabilir mi. */
export const kimlikGecerliMi = (kimlik: string): boolean => KIMLIK.test(kimlik);

const ozet = (metin: string): Promise<ArrayBuffer> => crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin));

/**
 * Sahiplik sınamasında programdan beklenen değer: `base64(SHA-256("<uç>.<değer>"))`. Uç kimliği mesajda olmadığı için onu yalnız kurulumu yapılmış program üretebilir; gelen gövdeyi yansıtan adres
 * üretemez.
 */
export async function sinamaYaniti(uc: string, deger: string): Promise<string> {
  return base64(new Uint8Array(await ozet(`${uc}.${deger}`)));
}

/** Yeni anahtar çifti. `ozel` yalnız Durable Object'in deposuna yazılır; dışarı `acik` verilir. */
export async function anahtarUret(): Promise<{ ozel: string; acik: string }> {
  const cift = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const { d, x } = (await crypto.subtle.exportKey("jwk", cift.privateKey)) as JsonWebKey;
  const duz = (b64url: string) => b64url.replaceAll("-", "+").replaceAll("_", "/") + "=";
  return { ozel: `whsk_${duz(d!)}`, acik: `whpk_${duz(x!)}` };
}

/** `whsk_` biçimli anahtarı yalnız imzalayabilen, dışarı verilemeyen anahtara çevirir. */
export async function ozelAnahtar(whsk: string): Promise<CryptoKey> {
  const govde = OZEL_BICIM.exec(whsk)?.[1];
  if (govde === undefined) throw new TypeError("özel anahtar whsk_ biçiminde değil");
  const pkcs8 = new Uint8Array(48);
  pkcs8.set(PKCS8_ONEK);
  pkcs8.set(Uint8Array.from(atob(govde), (c) => c.charCodeAt(0)), PKCS8_ONEK.length);
  return crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
}

/** `zaman`: unix saniyesi. Gövde, yollanan baytların aynısı olmalıdır. Dönen: `v2a,<base64>`. */
export async function imzala(ozel: CryptoKey, g: { uc: string; id: string; zaman: number; govde: string }): Promise<string> {
  if (!kimlikGecerliMi(g.uc) || !kimlikGecerliMi(g.id) || !Number.isSafeInteger(g.zaman)) throw new TypeError("imzalanacak uç, kimlik ya da zaman geçersiz");
  return `v2a,${base64(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, ozel, await ozet(`${g.uc}.${g.id}.${g.zaman}.${g.govde}`))))}`;
}
