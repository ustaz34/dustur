# HUDOC (AİHM) denemesi, 29 Aralık 2026

Host: `hudoc.echr.coe.int`. İstekler Cloudflare çıkışından, tek tek gitti (2026-12-29).

| İstek | Sonuç |
| --- | --- |
| `GET /robots.txt` | 200, ama kural dosyası değil, sitenin uygulaması |
| `GET /app/query/results?query=…&select=itemid,docname,kpdate,rank&sort=kpdate Descending&start=0&length=5&rankingModelId=…` | 200, `application/json`, 180 ms, captcha işareti yok |

Sorgu `contentsitename:ECHR AND respondent="TUR" AND languageisocode="TUR"` idi: `resultcount` 5.568. Yanıtın biçimi `{"resultcount":N,"results":[{"columns":{…}}],"message":null}`. Türkçe metinde `docname` «… - [Turkish Translation] by <çeviren>» ile biter.

## İkinci ölçüm (03.23; hepsi 200)

| İstek | Sonuç |
| --- | --- |
| belge gövdesi (`/app/conversion/docx/html/body?library=ECHR&id=…`) | 35 KB HTML parçası: `<style>` + `<div>`; `<html>` yok |
| başvuru numarasıyla arama (`appno="…"`) | 35 kayıt, 16 dil; aralarında Türkçe yok |
| konu araması (Türkçe) | `resultcount` 46 |
| `itemid="…"` | 1 kayıt |
| İngilizce/Fransızca yedek arama (Türkçe sözle) | `resultcount` 0, 45 bayt |

- Paragraf numarası metinde değil, `<ol type start>` + `<li>` yapısında; ek çizelge `<table>`, tek varlık `&#xa0;`.
- `conclusion` `;` ile ayrılır ama parantez içinde de `;` geçer.
- `doctypebranch` karar veren oluşum dışında `ADMISSIBILITY`, `CLIN`, `EXECUTION`, `COMMUNICATEDCASES` de olur.
- Aynı kararın çevirileri ECLI'yi paylaşır; bir dilde iki çeviri olabilir. Hukuki özet, bildirim ve infaz kayıtlarında ECLI yoktur.

## Üçüncü ölçüm (07.50 ve 08.51; hepsi 200)

Canlıda `json_bicimi` veren İngilizce/Fransızca yedek arama («journalist» «Twitter» «Turkey») ve basın bültenini dışlayan koşul: `(NOT (doctype=PR OR doctype=HFCOMOLD OR doctype=HECOMOLD))`.

| İstek | Dışlamasız | Dışlamayla |
| --- | --- | --- |
| İngilizce/Fransızca söz araması | `resultcount` 203; ilk 20 satırın 13'ü basın bülteni (`PR`, `itemid` iki tireli, `appno` boş) | `resultcount` 20; bülten yok (14 karar, 1 kabul edilebilirlik kararı, 1 bildirim, 4 hukuki özet) |
| konu araması (Türkçe) | 46 | 46 |
| başvuru numarasıyla arama | 35 | 35 (türler aynı) |

**Ölçülmeyenler.** Tablo dışı dipnot biçimi (örnek gövdede dipnot yoktu), Türkçe dışındaki gövdeler ve taranmış (metinsiz) belge.

Ham yanıtlar depoda tutulmaz (kişi adı taşır).
