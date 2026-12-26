// Wrangler yapılandırması (JSONC) için küçük okuyucu: testler ve vitest.config.ts kullanır.
//
// Yorumları (`// …`, `/* … */`) ve sondaki virgülleri (JSONC'de serbesttir) ayıklar; ikisi de tırnak İÇİ metne dokunmaz: `"https://…"`, `",}"`
// gibi dizgiler ve kaçışlı tırnaklar (`\"`) olduğu gibi korunur. Bağımlılık eklememek için elle yazıldı; yalnız bu depodaki wrangler dosyalarının
// biçimini (satır ve satır sonu yorumları, sondaki virgül) karşılamak üzeredir. Geçersiz JSON'u kendisi düzeltmeye çalışmaz: `jsoncOku` sonunda JSON.parse düşer.

/** `bas` konumundaki `"` ile başlayan dizginin (kapanış tırnağı dahil) bittiği konumdan SONRAKİ indeksi verir. */
function dizgiSonu(metin: string, bas: number): number {
  let j = bas + 1;
  while (j < metin.length && metin[j] !== '"') j += metin[j] === "\\" ? 2 : 1;
  return Math.min(j + 1, metin.length);
}

/** Dizgi-bilinçli ilk geçiş: yorumları atar. */
function yorumlariAt(metin: string): string {
  let cikti = "";
  let i = 0;
  while (i < metin.length) {
    const c = metin[i]!;
    const sonraki = metin[i + 1];
    if (c === '"') {
      const son = dizgiSonu(metin, i);
      cikti += metin.slice(i, son);
      i = son;
    } else if (c === "/" && sonraki === "/") {
      while (i < metin.length && metin[i] !== "\n") i += 1;
    } else if (c === "/" && sonraki === "*") {
      const son = metin.indexOf("*/", i + 2);
      i = son === -1 ? metin.length : son + 2;
    } else {
      cikti += c;
      i += 1;
    }
  }
  return cikti;
}

/** Dizgi-bilinçli ikinci geçiş (yorumlar atılmış metinde): kapanıştan (`}`/`]`) hemen önceki virgülü atar. */
function sondakiVirgulleriAt(metin: string): string {
  let cikti = "";
  let i = 0;
  while (i < metin.length) {
    const c = metin[i]!;
    if (c === '"') {
      const son = dizgiSonu(metin, i);
      cikti += metin.slice(i, son);
      i = son;
    } else if (c === ",") {
      let j = i + 1;
      while (j < metin.length && /\s/.test(metin[j]!)) j += 1;
      if (metin[j] !== "}" && metin[j] !== "]") cikti += c; // sondaki virgül değilse korunur
      i += 1;
    } else {
      cikti += c;
      i += 1;
    }
  }
  return cikti;
}

export function jsoncAyikla(metin: string): string {
  return sondakiVirgulleriAt(yorumlariAt(metin));
}

export function jsoncOku(metin: string): Record<string, unknown> {
  return JSON.parse(jsoncAyikla(metin)) as Record<string, unknown>;
}
