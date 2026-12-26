---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: mevzuat_gov
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-21"
robots: izinli
kosullar: bilinmiyor
---
# Mevzuat Bilgi Sistemi (mevzuat.gov.tr): erişim ve kullanım izni (2026-12-21)

Plan: Cloudflare çıkışı planı Task 12 (kaynak politikası). Hazırlık: `docs/olcum/2026-12-21-politika-runbook.md`. Ham ölçüm: `docs/olcum/2026-12-21-politika.json` (yalnız özet; yanıt gövdesi commit edilmedi).
**Durum: `aktif` (manifest, 2026-12-23). Karar: kullanıcı `aktif` onayladı (§7); kanarya kaydedilmiş gerçek yanıtla doğrulandı (§7 "Uygulama (2026-12-23)").**

## 1. Kaynak

- Kurum: T.C. Cumhurbaşkanlığı (site gizlilik sayfasında veri sorumlusu olarak Cumhurbaşkanlığı anılıyor; arama özetinden, **sayfa okunmadı**). Resmî Gazete ile aynı altyapı ailesi: ortak hız kovası `cumhurbaskanligi`.
- Hostlar: `www.mevzuat.gov.tr`, `mevzuat.gov.tr`; manifest `izinli_hostlar` bu ikisidir.
- Hız kovası: `cumhurbaskanligi`; manifest hızı 1 istek / 3 sn (kova Resmî Gazete ile ortak), eşzamanlı 1.
- İlgili sayfalar:
  - Arama: `POST https://www.mevzuat.gov.tr/Anasayfa/MevzuatDatatable` (`AranacakIfade` Base64 olmalı); metin: `GET https://www.mevzuat.gov.tr/anasayfa/MevzuatFihristDetayIframe?MevzuatTur=…&MevzuatNo=…&MevzuatTertip=5` (ayrıntı: ölçüm raporu).
  - Site gizlilik sayfası: `https://mevzuat.gov.tr/privacy` (arama sonucunda www'suz göründü).

## 2. Ölçüm (2026-12-21 10:31 UTC, Cloudflare çıkışı)

Yöntem: `wrangler dev --remote -c wrangler.olcum.jsonc --var OLCUM_CUMHURBASKANLIGI:1` (geçici Worker, deploy edilmedi; yalnız bu faz için `cumhurbaskanligi` bayrağı açık; son kova ölçümünden (2026-12-20 ~10:2x UTC) ≥ 24 saat sonra), dürüst `User-Agent` (proje adı + iletişim adresi; adres bu belgeye YAZILMAZ), yönlendirme izlenmeden, her URL için tek GET (yerel Worker'a `curl`). İstekler arası süre ham yanıt zamanlarından 7–8 sn (≥ 5 sn kuralı sağlandı). Ölçümü yapan denetleyicinin beyanına göre bu makineden (ev IP'si) kaynak sitelere istek atılmadı; bu belgenin hazırlandığı görevde de hiçbir siteye istek atılmadı.

| İstek | Hedef kimliği | Sonuç (HTTP, içerik türü, süre, CAPTCHA işareti) |
|---|---|---|
| `www.mevzuat.gov.tr/robots.txt` | `politika_mevzuat_gov_robots` | **200**, `text/plain`, 764 ms, CAPTCHA işareti yok (10:31:10Z) |
| `mevzuat.gov.tr/privacy` (gizlilik sayfası) | `politika_mevzuat_gov_gizlilik` | **200**, `text/html`, 665 ms, CAPTCHA işareti yok (10:31:25Z) |
| `www.mevzuat.gov.tr/privacy` (yedek: yalnız birincil 3xx/404 verirse) | `politika_mevzuat_gov_gizlilik_www` | **atlandı** (birincil 200 verdi) |

Sonuçta WAF/CAPTCHA/hız sınırı/`Retry-After`/bağlantı sıfırlanması görüldü mü: **hayır**; hiçbiri görülmedi. `cumhurbaskanligi` kovasına bu oturumda toplam 4 kaynak isteği gitti (mevzuat.gov.tr 2, resmigazete.gov.tr 2); ayrıca ilk yerel deneme (10:27:59Z) wrangler'den 403 `Disallowed remote preview request` aldı: PowerShell istemcisi kaynaklıydı, kaynağa istek gitmedi, curl ile yeniden yapıldı. Kovanın bu oturumdaki son teması 10:31:25Z: sonraki temas ≥ 24 saat sonra. TLS doğrulaması hiçbir yerde kapatılmadı ve atlatma denenmedi (runbook §1).

## 3. robots.txt özeti

Önceki ölçüm (Cloudflare çıkışı değil, bilgi amaçlı): 2026-12-19 akşamı (TR makinesi, ev IP'si) IP engeli nedeniyle okunamadı: el sıkışmada bağlantı sıfırlandı. Manifest: `robots: bilinmiyor`. Cloudflare çıkışından robots HİÇ okunmadı.

Cloudflare çıkışından okunan (2026-12-21): `www.mevzuat.gov.tr/robots.txt` **200** `text/plain`: tek grup `User-agent: Googlebot` ve 64 `Noindex:` satırı (53 `/MevzuatMetin/…` PDF, 4 `/Metin.Aspx?…`, 4 `/mevzuat?…`, 3 `/anasayfa/MevzuatFihristDetayIframe?…`). `User-agent: *` grubu yok, hiçbir `Disallow` yok, `Crawl-delay` yok: bizi kapsayan bir kural ve erişim kısıtı yok. `Noindex:` standart robots.txt yönergesi değildir ve arama motoru dizinlemesine ilişkindir; yine de listelenen yol aileleri adaptörün kullandıklarıyla (`/MevzuatMetin/`, `/anasayfa/MevzuatFihristDetayIframe`) örtüşüyor, bu yüzden bu satırlar için kullanıcı kararı alındı (§7).

Manifest `robots` değeri için öneri: **`izinli`** (`bilinmiyor` idi: 2026-12-19'da ev IP'si engeli yüzünden okunamamıştı).

## 4. Kullanım koşulları özeti

Arama motoru taramasında (2026-12-21) `https://mevzuat.gov.tr/privacy` gizlilik sayfası bulundu (arama özetine göre: Cumhurbaşkanlığı veri sorumlusu, IP/tarayıcı verisi iç araştırma için, KVKK hakları). AYRI bir "kullanım koşulları / yasal uyarı" sayfası **bulunamadı**. Gizlilik sayfası içerik kullanım koşulu değildir; sayfanın içeriği okunmadı.

Cloudflare çıkışından okunan (2026-12-21): `https://mevzuat.gov.tr/privacy` **200** `text/html`: T.C. Cumhurbaşkanlığı (TCCB) "Gizlilik Politikası ve Veri Kullanım Bildirisi" (gövde sha256 öneki `ddb14e962971`; `resmigazete.gov.tr/privacy` ile birebir aynı sayfa). Metin bir **mobil uygulama** ziyaretçi bildirimidir: toplanan veriler, KVKK hakları, saklama süresi. Otomatik erişim, yeniden kullanım, telif/lisans ya da yazılı izinle ilgili hiçbir hüküm yok. "Kayıt ve Şartlar" bölümü yalnız mobil uygulamanın kullanımına ilişkin genel kabul ve Ankara Mahkemeleri ve İcra Daireleri'nin yetkisini söyler. Ayrı bir kullanım koşulları sayfası yok. Gövde UTF-8 olarak bozulmadan okundu (kodlama sorunu görülmedi; bkz. §7 Ölçülmeyenler).

Manifest `kosullar` değeri için öneri: **`bilinmiyor`** (değişmedi; sayfa bulundu ve okundu ama içerik kullanım koşulu taşımıyor).

## 5. Telif / FSEK m.31 değerlendirmesi (kullanıcıya soru)

1. Kanun, KHK, yönetmelik gibi mevzuat metinleri FSEK m.31 (resmî nitelikteki metinler) kapsamında eser korumasının dışında mı? (Metni bu görevde doğrulanmadı.)
2. Sitedeki **konsolide** (güncel hâli) metinler ve fihrist/derleme düzeni ayrıca korunan bir derleme sayılır mı? (Manifest notu: çelişkide Resmî Gazete esas alınır.)
3. mevzuat.gov.tr'nin otomatik okunması (ör. `MevzuatDatatable` ucuna Base64'li sorgu) için açık bir izin ya da yasak var mı? (Ayrı bir koşullar sayfası bulunamadığı için kuruma yazılı sormak gerekebilir.)

## 6. Öneri

- **A (önerilen yol, kullanıcı kararına bağlı):** robots ve koşullar yukarıdaki gibi kaydedilir; yasaklayıcı bir kural/koşul yoksa kaynak, kullanıcının bilinçli tercihiyle `aktif` olabilir. Bu bir izin değildir; §5 soruları açık kalır, ürünleşmede ve arşive almadan önce yeniden bakılır. Ölçüm sonucuna göre A geçerli: yasaklayıcı bir robots kuralı ya da koşul bulunmadı.
- **B:** Kuruma yazılı sorulur: (1) otomatik okumaya izin var mı, (2) ayrı kullanım koşulları var mı, (3) FSEK m.31 görüşü. Cevap gelene kadar `izin_bekliyor`.
- **C:** Kaynak ertelenir (manifest `olculecek` kalır).
- Verilen karar: **A** (kullanıcı, 2026-12-21; §7).

Not: Sitede reCAPTCHA/Turnstile izi görüldü (2026-12-19, ana sayfa). CAPTCHA aşılmaz; yalnız çerezsiz, tarayıcısız statik/JSON uçları kullanılır.

## 7. Karar (2026-12-21)

**Karar: onaylandı (kullanıcı, 2026-12-21).** Kullanıcı mevzuat.gov.tr'yi `aktif` olarak onayladı: koşullar `bilinmiyor` iken (ayrı kullanım koşulları sayfası yok; `/privacy` mobil uygulama gizlilik bildirisi, otomatik erişim/yeniden kullanım hükmü taşımıyor); robots: `izinli` (yalnız Googlebot grubu, `Noindex:` satırları; `Disallow` yok). Onaylanan erişim kuralları: kaynak başına hız sınırı (manifest: 1 istek / 3 sn, eşzamanlı 1; `cumhurbaskanligi` kovası Resmî Gazete ile ortak; kapının hız beklemesi ve devre kesicisi), dürüst `User-Agent` (proje adı + iletişim adresi), yalnız Cloudflare çıkışı (ev IP'sinden istek yok). FSEK m.31 soruları (§5) açık: ticarileşmede yeniden değerlendirilecek.

**Noindex kararı (kullanıcı):** `robots.txt` içindeki `Noindex:` satırları yalnız arama motorlarının dizinlemesine ilişkindir; bu yollardaki belgeler arşivde ve aramada normal işlenir (dışlanmaz, ayrı bir kısıt uygulanmaz). Gerekçe: `Noindex:` standart robots.txt yönergesi değildir ve bir erişim kısıtı (`Disallow`) değildir; `User-agent: *` grubu ve `Disallow` yoktur; listelenen yollar için ayrı bir okuma yasağı bildirilmemiştir. Ölçümde bu yollardan hiçbirine istek atılmadı (yalnız robots.txt okundu). Kurum ilerde bu yollar için `Disallow` ya da koşul yayımlarsa yeniden bakılır.

**Saklama kararı (kullanıcı, 2026-12-21):** ham kopya ve arşiv **açık**. Aktif olduğu sürece bu kaynaktan okunan belgelerin ham kopyası R2 ham depoda tutulur ve arşive (maskeleme sonrası, aranabilir) alınır (`ham_saklama: true`). Saklama süresi ve silme talebi yolu henüz belirlenmedi: `docs/kurulum.md` §D.7. Bu karar FSEK m.31 sorularının (§5) ticarileşmede yeniden değerlendirilmesini kaldırmaz.

Uygulama (2026-12-23, etkinleştirme):

- Deneme: `docs/olcum/2026-12-23-kaynak-acma.md`. Cloudflare çıkışından dört istek (bu kaynağa iki), hepsi 200; CAPTCHA, WAF ya da hız sınırı işareti yok.
- Kanarya kaydı: `ara`, «Türk Borçlar Kanunu», `tur: 1`. 2 kayıt döndü (6098, 6101); `mevzuat_no, ad, tur, tertip, rg_tarihi, rg_sayisi, tr_uri` ikisinde de dolu, uyarı yok. Alan kümesi değişmedi. Kaynak kanun adını `mevAdi` alanında veriyor, adaptör `mevzuatAdi` bekliyordu; düzeltildi.
- `sources/mevzuat_gov.yaml`: `durum: aktif`, `kanarya.elle_dogrulandi: "2026-12-23"`, kanarya `boyut: 3`. `devre_kesici_sn` 120 → 1800 (engelden sonra yarım saat istek yok). Hız sınırı, `ham_saklama` ve onaylanan erişim kuralları değişmedi.
- `mevzuat_ara` bu kaynağa yalnız yedek olarak sorar: Bedesten de arşiv de sonuç vermediyse, bir istek. Yönlendirme izlenmez.
- Kapatma: `durum: olculecek`, `gateway/` içinde `npm run manifest`, yeniden yayın.

Uygulama (2026-12-21; tarihsel kayıt, yukarıdaki bölüm geçerlidir):

- `sources/mevzuat_gov.yaml`: `robots: izinli` (`bilinmiyor` idi), `kosullar: bilinmiyor` (değişmedi), `olcum.tarih: "2026-12-21"`, `olcum.rapor: docs/olcum/2026-12-21-politika.json`. `durum`: **`olculecek` kaldı, `aktif`'e çevrilmedi**; `kanarya.elle_dogrulandi` boş. Onay bu belgede kayıtlıdır; kayıtlı gerçek kanarya yanıtı alınıp adaptör üzerinde doğrulanınca `durum: aktif` ve `kanarya.elle_dogrulandi` yapılır. `ham_saklama: true` korunur.
- **Kanarya (elle doğrulama) yöntemi:** ev IP'si kaynak sitelerden yasaklı olduğu için elle kanarya canlıda yapılamaz; KAYDEDİLMİŞ GERÇEK kaynak yanıtı üzerinde, adaptör çevrimdışı çalıştırılarak yapılır (KVKK emsali: `sources/kvkk.yaml`). Canlı uçtan uca ilk kanarya, deploy sonrası Cloudflare çıkışından (Task 13/14) yapılır. Sentetik fixture (`adapters-tr/tests/fixtures/**/sentetik_*`) doğrulama sayılmaz.
- **Kanarya kaydı (mevzuat_gov): YOK.** Manifest kanaryasının (`ara`, "Türk Borçlar Kanunu", `tur: 1`) karşılığı kaydedilmiş gerçek bir yanıt bulunamadı: `adapters-tr/tests/fixtures/mevzuat_gov/` içindekiler sentetiktir; `docs/olcum/2026-12-20-worker.json` (Cloudflare çıkışı, `mevzuat_gov_ara` 200) yalnız durum, süre ve içerik türünü tutar, gövde tutmaz. Elle doğrulama yapılamadı.
- **Etkinleştirme adımı (kanarya alan kümesi ve örneklem boyutu): `durum: aktif`'e çevirmeden ve `kanarya.elle_dogrulandi` yazmadan ÖNCE zorunludur.** Adaptörün bildirdiği beklenen künye alanları kümesi (`gateway/src/kaynak/adaptorler/mevzuat-gov.ts` `kanaryaAlanlari`: `mevzuat_no, ad, tur, tertip, rg_tarihi, rg_sayisi, tr_uri`) SENTETİK fixture'dan türetildi; kaydedilmiş GERÇEK bir `ara` yanıtıyla yeniden doğrulanır: kanarya sorgusu (`Türk Borçlar Kanunu`, `tur: 1`) bir Kanun döndürür; her alanın gerçek kayıtta dolu olduğu, özellikle `tr_uri`'nin üretildiği (yalnız Düstur tertibi 4/5 iken: 80c8ad5) ve `tertip_bilinmiyor` / `ayristirma_kaymasi_olasi` uyarısının çıkmadığı (ikisi de kanaryayı bozar: `kanarya-sonucu.ts` `KAYMA_UYARILARI`) görülür. Gerçek kayıt bir alanı boş ya da başka adla taşıyorsa küme düzeltilir (yanlış küme kanaryayı kalıcı `bozuk` ya da denetimsiz bırakır). Aynı kayıtla `kanarya.govde.boyut` (şimdi 1) seçilir: alan kaybı kuralı boş > n/2 olduğundan tek kayıtlık örnekte meşru boş tek alan kaynağı bozuk gösterir; aktif kaynakta sayısal `boyut` ≥ 3 olmalıdır (`gateway/test/kanarya-alanlari.test.ts` bunu denetler; aym/bedesten emsali: R-M1) ve `beklenen_en_az` ≤ `boyut` kalmalıdır.
- Sınırlar: toplu tarama yok; kapının hız beklemesi ve devre kesicisi geçerli. Kurum yasaklayıcı bir kural ya da koşul yayımlarsa kaynak hemen `izin_bekliyor`/`kapali` yapılır.
- Ölçülmeyenler: ayrı bir kullanım koşulları/yasal uyarı sayfası (bulunamadı); `_www` yedek hedef (gerekmedi); Noindex yollarının kendisi (okunmadı); kaynak API işlevleri (arama, metin) ve kanarya (kayıtlı gerçek yanıt yok; Task 13/14). **Ölçüm aracı notu:** denetleyici, windows-1254 bir sayfanın gövdesinin UTF-8 sanılıp bozuk karakterle döndüğünü bildirdi. Bu görevde yeniden üretilemedi: kayıtlı yanıt dosyalarında (iki gizlilik sayfası dahil) U+FFFD ve mojibake sayısı 0'dır, Türkçe karakterler doğrudur; bozuk görünüm okuyan tarafın çıktı kodlamasından (ör. konsol) kaynaklanıyor olabilir. Başka bir gözlem: UYAP sayfasında 30 çözülmemiş HTML sayısal varlığı (`&#x15F;` vb.) kaldı (araç varlıkları çözmüyor; Bedesten taslağına bakınız).
