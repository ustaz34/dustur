// SHA-256 özeti (Task 13): künye anahtarı kısaltma ve ham belge doğrulaması için.

/** `veri`nin SHA-256 özeti, küçük harfli onaltılı (64 hane). Dize UTF-8'e çevrilir. */
export async function sha256Hex(veri: string | Uint8Array): Promise<string> {
  const bayt = typeof veri === "string" ? new TextEncoder().encode(veri) : veri;
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", bayt as BufferSource));
  let hex = "";
  for (const b of ozet) hex += b.toString(16).padStart(2, "0");
  return hex;
}
