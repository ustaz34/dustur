// Doktrin deposunun dergi izin listesi (tasarım 2026-12-23 §6.6). Elle ayıklandı: `docs/olcum/2026-12-23-doktrin-sayimi.md` (Crossref) ve ana oturumun DOAJ listesi.
//
// - Yalnız buradaki ISSN'ler sorulur. İlahiyat dergileri, hukuk dışı dergiler ve ISSN'siz ya da DOI'siz kayıtlar listede yoktur.
// - `ad` künyede görünen addır ve iki kaynakta da aynı yazılır: DOI'siz makalenin tekilleştirilmesi ve düşen derginin önceki depodan taşınması bu ada bakar. Ad değişirse taşınacak eski kayıt bulunamaz.
// - Kaynakta makalesi bulunmayan dergi yazılmaz: hiç kayıt gelmemesi düşme sayılır (`topla.ts`). Selçuk 2548-1177 bu yüzden yalnız Crossref'tedir (DOAJ'da dergi var, makale 0; 23 Aralık 2026).
// - Bir derginin basılı ve elektronik ISSN'i aynı satırdadır. Crossref'te hepsi tek sorguda sorulur, ikisinden birini taşıyan kayıt derginindir; DOAJ'da her biri ayrı sorulur.
// - Liste `dergiler.json`dadır; sırası sorulma sırasıdır.

import { gomuluJson } from "../gomulu-json";
import json from "./dergiler.json?raw";

export type Dergi = { ad: string; issn: readonly string[]; kaynak: "crossref" | "doaj" };

export const dergiler = gomuluJson<readonly Dergi[]>(json);
