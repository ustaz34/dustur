# adapters-tr — Python ikizi ve üretici araçlar

**Durum: TR işçisi (`hukuk-tr` HTTP servisi) EMEKLİ.** Mimari yalnız Cloudflare'dir: kapı (`gateway/`) kaynaklara Cloudflare çıkışından gider ve bu servise
bağlanmaz. `hukuk-tr` komutu bu yüzden `--emekli-isciyi-baslat` bayrağı olmadan açılmaz.

**Bu ağaç yine de silinemez.** Aşağıdaki işler hâlâ buraya bağlıdır (son inceleme 4/5 M-4):

| Ne | Nerede | Kim kullanır |
|---|---|---|
| Python ikizi (sözleşme): `zarf.py`, `truri.py` | `hukuk_tr/` | `contract/schemas/zarf.schema.json` ve TS `gateway/src/tipler.ts` ile eşdeğerlik testleri (`tests/test_zarf_sozlesme.py`, `tests/test_truri*.py`) |
| Manifest şeması ve politikası: `manifest.py` | `hukuk_tr/` | `sources/validate.py` (CI): `gateway/scripts/manifest.mjs` yalnız dönüştürür, şema/politika/izin belgesi doğrulaması Python tarafındadır |
| Altın dosya üreticileri: `altin_*.py` | `tools/` | TS'in karşılaştırdığı `gateway/test/kaynak/altin/**` ve `gateway/src/uretilen/html-varliklari.json` (aşağıya bakın) |
| HTML/PDF fixture'ları ve test manifest kopyaları | `tests/fixtures/**`, `tests/manifestler/*.yaml` | TS testleri bunları OKUR (`gateway/test/kaynak/yardimci.ts`, `html.test.ts`, `adaptorler/bedesten.test.ts`) |
| Python kaynak metinleri | `hukuk_tr/zarf.py`, `hukuk_tr/http.py` | TS testleri (`adaptorler/resmi-gazete.test.ts`) sabitleri bu dosyalardan okuyup TS'tekiyle karşılaştırır |
| Ölçüm aracı | `../tools/olcum/probe.py` | `hukuk_tr` (http, manifest) paketini kullanır; varsayılan KURU koşu, canlı koşu ev IP'sinden ve açık onayla |

Bu yüzden `adapters-tr/` taşınırken ya da silinirken önce yukarıdaki tüm okuyucular (özellikle `gateway/test/**`) güncellenmelidir.

## Altın dosyalar nasıl güncel tutulur

TS tarafı (`gateway/src/kaynak/html.ts`, `pdf.ts`, `adaptorler/resmi-gazete.ts`) Python davranışıyla BİREBİR aynı çıktıyı vermek zorundadır; bunun kanıtı Python'dan
üretilen altın dosyalardır. Python tarafı ya da test girdileri değişince üreticiyi çalıştırıp çıktıyı commit edin:

```
adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_html.py
adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_html_varliklari.py
adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_pdf.py
adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_rg_pdf.py
adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_rg_url.py
```

Güncellik denetimi (`--kontrol` karşılığı; depoya yazmaz): `adapters-tr/tools/altin_kontrol.py`. Her üreticiyi geçici dizinde çalıştırıp depodakiyle karşılaştırır.
CI bunu `tests/test_altin_guncel.py` ile her çalıştırmada koşar (`uv run --locked pytest`): altın eskiyse test kırılır ve hangi dosyanın eski olduğunu yazar.
Yeni bir `tools/altin_*.py` eklerseniz `altin_kontrol.URETICILER`'e de ekleyin (aksi halde `test_uretici_listesi_tools_dizinindeki_altin_betikleriyle_ayni` kırılır).

## Testler

```
cd adapters-tr
uv run --locked pytest              # tam paket (≈ 5 dk)
uv run --locked pytest ../tools/kabul   # kabul betiğinin testleri (yerel sahte MCP sunucusu; ağa çıkmaz)
```
