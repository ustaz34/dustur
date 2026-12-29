# Üçüncü taraf bileşenler, veriler ve köken kayıtları

Bu dosya, depoda bulunan ya da deploy edilen sistemin kullandığı üçüncü taraf kod, veri ve sertifika kayıtlarının **köken ve lisans kaydıdır**. Deponun kendi kodu ve belgeleri **PolyForm Noncommercial 1.0.0 ya da PolyForm Internal Use 1.0.0** lisansıyla sunulur (`LICENSE`; bkz. `README.md`, «Lisans»); bu dosyadaki bileşenler ve veriler kendi lisanslarıyla gelir ve deponun lisansı onları kapsamaz. Bu belgede yazan her lisans, ilgili kaynağın kendi bildiriminden (lisans dosyası, paket meta verisi ya da veri seti kartı) alınmıştır; kayıt tarihi 2026-12-21'dir. Bir sürüm ya da commit değiştirildiğinde ilgili satır yeniden denetlenir.

## 1. Kod (depoya dâhil)

### 1.1 Snowball Türkçe kökleyicisi (BSD 3-Maddeli Lisans)

`gateway/src/arsiv/normal.ts` içindeki `snowball` kökleyicisi, Snowball projesinin Türkçe kökleyicisinin (`algorithms/turkish.sbl`) elle yapılmış saf TypeScript çevirisidir (türetilmiş eser). Snowball çalışma zamanı ya da derleyici çıktısı kopyalanmamıştır; çalışma zamanı bağımlılığı yoktur.

- Özgün kökleyici: Evren (Kapusuz) Çilden; ek zinciri Eryiğit ve Adalı (2004), «An Affix Stripping Morphological Analyzer for Turkish» makalesine dayanır.
- Proje: <https://snowballstem.org/>; depo: <https://github.com/snowballstem/snowball>
- Lisans: BSD 3-Maddeli Lisans. Lisansın gerektirdiği bildirim aynen aşağıdadır (aynı metin `normal.ts` başlığında da korunur).

```text
Copyright (c) 2001, Dr Martin Porter
Copyright (c) 2004,2005, Richard Boulton
Copyright (c) 2013, Yoshiki Shibukawa
Copyright (c) 2006-2025, Olly Betts
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
  1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
  2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation
     and/or other materials provided with the distribution.
  3. Neither the name of the copyright holders nor the names of its contributors may be used to endorse or promote products derived from this software
     without specific prior written permission.
THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH
DAMAGE.
```

**Sınama yardımcısı (depoya girmeyen bağımlılık).** `gateway/test/arsiv/snowball-referans.json` dosyası, bağımsız bir başvuru gerçeklemesiyle (`rust-stemmers`, «turkish», MIT lisanslı) üretilmiş girdi/çıktı çiftlerini içerir. Başvuru gerçeklemesi yalnız yerelde bir sınama aracı olarak koşturulmuştur; depoya girmez, bağımlılık değildir ve deploy edilen pakete girmez.

### 1.2 npm bağımlılıkları (`gateway/`)

Lisanslar yerel `node_modules` paket meta verisinden okunmuştur (2026-12-21).

| Grup | Paketler | Lisans |
|---|---|---|
| Çalışma zamanı (doğrudan) | `@cloudflare/workers-oauth-provider`, `@modelcontextprotocol/sdk`, `agents`, `fzstd`, `hyparquet`, `jose`, `unpdf`, `zod` | MIT |
| Çalışma zamanı (doğrudan, yalnız `package.json`'da yer aldığı sürümlerde) | `@modelcontextprotocol/server` | Apache-2.0 |
| Geliştirme araçlarının geçişli bağımlılıkları (wrangler/miniflare ve test zinciri; deploy edilen Worker paketine girmez) | `@img/sharp-*` | Apache-2.0 ve LGPL-3.0-or-later (ikili lisans) |
| | `lightningcss` | MPL-2.0 |
| | `caniuse-lite` | CC-BY-4.0 |
| | `@speed-highlight/core` | CC0-1.0 |

Geliştirme zincirinin geri kalanı (wrangler, vitest, typescript, esbuild vb.) kendi lisanslarıyla gelir; tam liste `npm ls` ve `gateway/package-lock.json` ile görülür. Kopyaleft ya da zayıf kopyaleft lisanslı (LGPL, MPL) paketler yalnız geliştirme makinesinde çalışır; bu depo onları değiştirmez ve yeniden dağıtmaz.

### 1.3 Python bağımlılıkları (`adapters-tr/`, emekli sözleşme ikizi ve testleri)

Lisanslar yerel sanal ortamın paket meta verisinden okunmuştur (2026-12-21). Bu paketler Cloudflare'e deploy edilmez; yalnız sözleşme ikizi, manifest politikası testleri ve kabul betikleri içindir.

| Lisans | Paketler |
|---|---|
| MIT | `jsonschema`, `pydantic`, `pyyaml`, `selectolax`, `truststore`, `rpds-py` |
| BSD-3-Clause | `httpx`, `idna`, `pypdf`, `starlette`, `uvicorn` |
| Apache-2.0 | `tzdata` |
| MPL-2.0 | `certifi` |

Test ve geçişli bağımlılıkların tam listesi `adapters-tr/uv.lock` dosyasındadır.

### 1.4 Depo görselindeki harfler (`docs/gorsel/`)

Görseldeki harfler ve rakamlar Big Shoulders yazı tipinden çizgiye çevrilmiştir; yazı tipi dosyası depoda yoktur. Copyright 2019 The Big Shoulders Project Authors (<https://github.com/xotypeco/big_shoulders>), SIL Open Font License 1.1 (<https://openfontlicense.org>).

## 2. Veri (depoya dâhil değildir; kurulumu yapan kişi kendi hesabına alır)

Bu depo kaynak veri **dağıtmaz**. Aşağıdaki veri setleri yalnız kod içinde **sabit bir commit** ile adreslenir; veri, kurulumu yapanın kendi Cloudflare hesabındaki arşive içe aktarılır (`docs/kurulum.md`, §D.4). Sabit commit kullanılır, `main` dalı okunmaz. Lisansı belirsiz ya da ticari kullanımı yasaklayan (NC) veri alınmaz (`IZINLI_LISANSLAR`: `CC0-1.0`, `public-domain-fsek-md-31`).

| Veri seti | Sabit commit | Lisans | Kullanım | Köken kaydı |
|---|---|---|---|---|
| `mrfg/turkish-court-decisions` (Hugging Face) | `e9062174adcdee8386b94cebd01df7264268e86b` (kodda `HF_COMMIT`, `gateway/src/arsiv/tipler.ts`) | CC0-1.0 | Soğuk katman: karar künyeleri ve gzip paketleri (içe aktarma Workflow'u, isteğe bağlı) | `docs/olcum/arsiv-gorev0-2026-12.md` |
| `Deniz1923/turk-hukuku-endeksi` (Hugging Face) | `2dc6169aeac1fa82ed39763c928c92f166ce2233` | CC0-1.0 | (a) Mevzuat tohumu: `mevzuat/maddeler.parquet` ve `mevzuat/mevzuat.parquet` sıcak aramaya alınır (isteğe bağlı); (b) 50 maddelik arşiv değerlendirme setinin hedefleri | `contract/fixtures/arsiv-degerlendirme.KAYNAK.md`, `gateway/src/arsiv/ice-aktarma/mevzuat-tohum.ts` |

**`Deniz1923/turk-hukuku-endeksi` kartının isteği.** Veri seti kartı, verinin değerlendirme amaçlı olduğunu ve eğitim verisine katılmaması gerektiğini söyler; kartın canary işareti de bu istek içindir. Bu projede hiçbir model eğitilmez ya da ince ayarlanmaz; veri yalnız arama dizini tohumu ve ölçüm hedefi olarak kullanılır. Canary işareti kopyalarda korunur (`contract/fixtures/arsiv-degerlendirme.KAYNAK.md`). Değerlendirme setindeki sorular bu depoda yazılmıştır; veri setindeki istemler kopyalanmamıştır.

**Depodaki türev: şapkalı sözcük listesi.** `gateway/src/uretilen/sapka-sozlugu.json` (621 sözcük), `Deniz1923/turk-hukuku-endeksi`nin `mevzuat/maddeler.parquet` dosyasından (yukarıdaki sabit commit, CC0-1.0) `gateway/scripts/sapka-sozlugu.mjs` ile üretilir. Madde metni taşımaz; yalnız mevzuatta şapkalı harfle (`â`, `î`, `û`) yazılan sözcükleri sıralar. `mevzuat_ara` ada göre aramada kullanır.

**Depodaki türev: kanun maddelerinin kenar başlıkları.** `gateway/src/uretilen/kenar-basliklari.json` (915 kanun, 19.282 başlık, hükmü kalmamış 5.133 maddenin numarası), aynı dosyadan (aynı sabit commit, CC0-1.0) `gateway/scripts/kenar-basliklari.mjs` ile üretilir; yanındaki `kenar-basliklari.sikisik.json` aynı dosyanın sıkıştırılmış kopyasıdır. Madde metni taşımaz; başlıklar kanunun kendi kenar başlıklarıdır, üst başlık numaralandırmadan türetilir. `mevzuat_ara` konu aramasında önerdiği maddelerin yanına yazar.

**Kullanılmayanlar.** `mvdelibas/tr-mevzuat-kulliyat` kaynağı kodda tanımlıdır ama **kapalıdır**: commit ve dosya listesi sabitlenmemiştir (`commit: null`), kullanıcı kararıyla kanun seri kuralına bağlanmadan açılmaz. `morfagen/*` veri setleri CC BY-NC lisanslıdır (ticari kullanım yasak); hiçbir yerde kullanılmaz ve alınmaz.

**Resmî metinlerin hukuki durumu (açık nokta).** Arşive giren mevzuat ve karar metinlerinin dayanağı 5846 sayılı FSEK m.31'dir (resmen yayımlanan kanun, yönetmelik, tebliğ, genelge ve kazai kararlardan yararlanma serbesttir). Açık kalan noktalar: m.31'in sayım listesi kapalıdır (KHK ve Cumhurbaşkanı kararları açıkça sayılmaz), kaynak sitelerdeki «Tüm Hakları Saklıdır» bildirimlerinin etkisi çözülmemiştir (Reklam Kurulu, Rekabet Kurumu ve SPK sayfalarındaki satırlar okundu: `docs/izinler/`, §4) ve veri tabanı yapımcısının hakkı (FSEK Ek m.8) vardır. Bu yüzden KVKK, Reklam Kurulu, Rekabet Kurulu ve SPK içeriği için ham kopya tutulmaz ve arşive alınmaz (`sources/{kvkk,reklam,rekabet,spk}.yaml`: `ham_saklama: false`); öteki kaynaklarda her kayıt künyesini, Resmî Gazete bilgisini ve resmî bağlantıyı taşır. Ayrıntı: `docs/yayin-notlari.md`.

## 3. Sabitlenmiş ara sertifika (TLS köprüsü)

kvkk.gov.tr sunucusu ara sertifikayı sunmaz; bu yüzden TLS köprüsü (`gateway/kaplar/tls-koprusu/`) yalnız **eksik ara sertifikayı** güven zincirine ekler. Kök sertifika sistem deposundan gelir; TLS doğrulaması hiçbir yerde kapatılmaz.

| Alan | Değer |
|---|---|
| Dosya | `gateway/kaplar/tls-koprusu/ca/globalsign-gcc-r46-ov-tls-ca-2025.pem` (yalnız ara sertifika) |
| Konu | `C=BE, O=GlobalSign nv-sa, CN=GlobalSign GCC R46 OV TLS CA 2025` |
| Veren | `C=BE, O=GlobalSign nv-sa, CN=GlobalSign Root R46` |
| Sertifika sha256 (DER) | `d160e2de4e56cb10b66c1cb0adcb79cf93c78dcd9db30c2018220262c04063f9` |
| SPKI sha256 | `9d9e10b16c62bc172eb85908f1d5e07dad0f6f6a35b2367c84ac7a87eef6f71c` |
| Geçerlilik | 2025-09-17 – 2029-06-23 (süre dolarsa yeniden alınır ve kayıt güncellenir) |
| İndirme | 2026-12-20, GlobalSign'ın kendi AIA adresinden (`http://secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt`); kvkk.gov.tr'ye istek atılmamıştır |
| Ayrıntılı kayıt | `gateway/kaplar/tls-koprusu/ca/KAYNAK.md` |

Köprünün taban imajı ve imaj içine alınan bileşenler için `gateway/kaplar/tls-koprusu/Dockerfile` ve `README.md` bakılır. Taban imaj (`node:22.x.y-bookworm-slim`) özetle (digest) sabittir (`docs/kurulum.md`, §A.12).

## 4. Test verisindeki resmî sayfa kesitleri

Testler canlı siteye çıkmaz; ayrıştırıcının gerçek sayfa biçimini okuduğunu göstermek için birkaç kısa kayıt depodadır. Test verisi veri kaynağı değildir, kapının paketine girmez. Resmî metinler için dayanak §2'deki FSEK m.31 notudur; orada yazan açık noktalar bunlar için de geçerlidir.

| Dosya | Köken | Ne kadarı |
|---|---|---|
| `gateway/test/kaynak/olculen/rg-fihrist-20261218.htm`, `rg-kalem-20261218-1.htm` | resmigazete.gov.tr, 18 Aralık 2026 sayısı | Altı kalem bağlantısı; bir kalemin ilk iki maddesi |
| `gateway/test/kaynak/olculen/mevzuat-gov-metin-6698.htm`, `mevzuat-gov-ara.json` | mevzuat.gov.tr | 6698 sayılı Kanunun ilk iki maddesi; bir arama yanıtı |
| `gateway/test/kaynak/olculen/bedesten-madde-agaci.json`, `bedesten-mevzuat-turleri.json` | Bedesten (Adalet Bakanlığı) | 213 sayılı Kanunun madde ağacından kesit; tür listesi. Değiştirilen alanlar dosyanın `aciklama` alanındadır |
| `gateway/test/fixtures/kvkk/` | kvkk.gov.tr | Bir liste sayfası ve bir kurul karar özeti (2024/2196). Kurumun yayımladığı özet kişi adı taşımaz |
| `gateway/test/hesap/gercek-kararlar*.json` | Yargıtay ve Danıştay kararları | Yalnız künye, gün ve derleyenin kısa notu; karar metni yok |
| `gateway/test/doktrin/ornek/crossref.json`, `doaj.json` | Crossref ve DOAJ künye yanıtları | Birkaç makale künyesi; yazar adları uydurmayla değiştirildi |

`gateway/test/fixtures/kurullar/`, `gateway/test/kaynak/altin/` ve `adapters-tr/tests/fixtures/` altındaki sayfalar yapaydır: yapıları gerçek sayfalardan, içerikleri uydurmadır.
