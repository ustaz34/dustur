// `mimetext` yerine geçer (wrangler.jsonc `alias`).
//
// `agents` paketi onu yalnız e-posta yanıtlarken (`replyToEmail`) yükler. Kapının `email` işleyicisi yoktur, e-posta almaz ve yanıtlamaz; asıl modül ise `mime-db` ve `core-js-pure` ile birlikte betiğe girer.
// Kapı bir gün e-posta işlerse `alias` satırı ve bu dosya silinir.

export function createMimeMessage(): never {
  throw new Error("Kapı e-posta yanıtlamaz: mimetext pakete girmez (src/bos-moduller)");
}
