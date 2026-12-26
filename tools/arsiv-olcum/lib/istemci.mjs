// Ölçüm Worker'ına Bearer anahtarlı JSON istemcisi. Adres ve anahtar .durum/yerel.json içindedir (git dışı).
import { yerelOku } from "./wrangler.mjs";
import { uyku } from "./dosyalar.mjs";

export async function cagir(yol, govde = {}, { deneme = 4, zamanAsimi = 280_000 } = {}) {
  const y = yerelOku();
  if (!y.adres || !y.anahtar) throw new Error("Worker adresi/anahtarı yok: önce `node kosu.mjs dagit`");
  let son;
  for (let i = 0; i < deneme; i++) {
    try {
      const yanit = await fetch(y.adres + yol, {
        method: "POST",
        headers: { authorization: `Bearer ${y.anahtar}`, "content-type": "application/json" },
        body: JSON.stringify(govde),
        signal: AbortSignal.timeout(zamanAsimi),
      });
      const metin = await yanit.text();
      let j;
      try {
        j = JSON.parse(metin);
      } catch {
        j = { ham: metin.slice(0, 300) };
      }
      if (yanit.status === 500 && j.hata && /D1_|temporarily|overloaded|Network connection lost|internal error/i.test(j.hata) && i < deneme - 1) {
        await uyku(2000 * (i + 1));
        continue;
      }
      if (!yanit.ok) throw Object.assign(new Error(`${yol} → ${yanit.status} ${JSON.stringify(j).slice(0, 300)}`), { durum: yanit.status, govde: j });
      return j;
    } catch (e) {
      son = e;
      if (e.durum && e.durum < 500) throw e;
      await uyku(2000 * (i + 1));
    }
  }
  throw son;
}
