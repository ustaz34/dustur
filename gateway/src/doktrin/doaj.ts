// DOAJ yanıtından makale künyesi (tasarım 2026-12-23 §6.6; künye CC0).
//
// DOAJ özeti (`abstract`) ve anahtar sözcükleri yanıtta HER ZAMAN gönderir. Burada yalnız künye alanları okunur; özet hiçbir değişkene alınmaz.

import { nesneMi, tamSayiMi } from "../kaynak/ortak";
import type { DoktrinKunyesi } from "../tipler";
import { dizi, doiCoz, duzMetin, httpsAdresi, kapakKaydiMi, yilCoz, type Sayfa } from "./crossref";
import type { Dergi } from "./dergiler";

/** DOI varsa kalıcı link odur; yoksa tam metnin `https` adresi, o da yoksa DOAJ'ın makale sayfası. */
function linkCoz(b: Record<string, unknown>, kimlik: unknown): { doi: string | null; link: string } | null {
  for (const k of dizi(b.identifier)) {
    const doi = nesneMi(k) && k.type === "doi" ? doiCoz(k.id) : null;
    if (doi !== null) return doi;
  }
  for (const l of dizi(b.link)) {
    const link = nesneMi(l) && l.type === "fulltext" ? httpsAdresi(l.url) : null;
    if (link !== null) return { doi: null, link };
  }
  return typeof kimlik === "string" && /^[0-9a-f]{32}$/.test(kimlik) ? { doi: null, link: `https://doaj.org/article/${kimlik}` } : null;
}

/**
 * Bir sayfa DOAJ yanıtı. Başlıksız, linksiz ve kapak kayıtları `kayitlar`a alınmaz, `gelen`de sayılır.
 * @throws `Error("doaj_yaniti_bozuk")` yanıt beklenen biçimde değilse (ileti sabittir, içerik taşımaz).
 */
export function doajAyristir(yanit: unknown, dergi: Dergi): Sayfa {
  if (!nesneMi(yanit) || !Array.isArray(yanit.results) || !tamSayiMi(yanit.total)) throw new Error("doaj_yaniti_bozuk");
  const kayitlar: DoktrinKunyesi[] = [];
  for (const m of yanit.results as unknown[]) {
    if (!nesneMi(m) || !nesneMi(m.bibjson)) continue;
    const b = m.bibjson;
    const baslik = duzMetin(b.title);
    const link = linkCoz(b, m.id);
    if (baslik === null || link === null || kapakKaydiMi(baslik, dergi.ad)) continue;
    const d = nesneMi(b.journal) ? b.journal : {};
    const lisans = dizi(d.license)[0];
    kayitlar.push({
      baslik,
      yazarlar: dizi(b.author).flatMap((y) => (nesneMi(y) ? (duzMetin(y.name) ?? []) : [])),
      dergi: dergi.ad,
      yil: yilCoz(b.year),
      cilt: duzMetin(d.volume),
      sayi: duzMetin(d.number),
      doi: link.doi,
      link: link.link,
      lisans: nesneMi(lisans) ? duzMetin(lisans.type) : null,
      kaynak: "doaj",
    });
  }
  return { kayitlar, gelen: yanit.results.length, toplam: yanit.total };
}
