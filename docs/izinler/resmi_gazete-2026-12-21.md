---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: resmi_gazete
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-21"
robots: izinli
kosullar: bilinmiyor
---
# Resmî Gazete (resmigazete.gov.tr): erişim ve kullanım izni (2026-12-21)

Plan: Cloudflare çıkışı planı Task 12 (kaynak politikası). Hazırlık: `docs/olcum/2026-12-21-politika-runbook.md`. Ham ölçüm: `docs/olcum/2026-12-21-politika.json` (yalnız özet; yanıt gövdesi commit edilmedi).
**Durum: `aktif` (manifest, 2026-12-23). Karar: kullanıcı `aktif` onayladı (§7); kanarya kaydedilmiş gerçek yanıtla doğrulandı (§7 "Uygulama (2026-12-23)").**

## 1. Kaynak

- Kurum: T.C. Cumhurbaşkanlığı (site gizlilik sayfasında veri sorumlusu olarak Cumhurbaşkanlığı anılıyor; arama özetinden, **sayfa okunmadı**; eski fihrist sayfalarının başlığı "Başbakanlık Mevzuatı Geliştirme ve Yayın Genel Müdürlüğü"; güncel işletici birim doğrulanmadı). mevzuat.gov.tr ile aynı hız kovası `cumhurbaskanligi`.
- Hostlar: `www.resmigazete.gov.tr`, `resmigazete.gov.tr`; manifest `izinli_hostlar` bu ikisidir.
- Hız kovası: `cumhurbaskanligi`; manifest hızı 1 istek / 3 sn (kova mevzuat.gov.tr ile ortak), eşzamanlı 1.
- İlgili sayfalar:
  - Statik fihrist: `GET https://www.resmigazete.gov.tr/eskiler/<yıl>/<ay>/<yyyymmdd>.htm`; kalemler `…-N.htm`; günün PDF'i `<yyyymmdd>.pdf` (windows-1254; ayrıntı: ölçüm raporu).
  - Site gizlilik sayfası: `https://resmigazete.gov.tr/privacy` (arama sonucunda www'suz göründü).

## 2. Ölçüm (2026-12-21 10:31 UTC, Cloudflare çıkışı)

Yöntem: `wrangler dev --remote -c wrangler.olcum.jsonc --var OLCUM_CUMHURBASKANLIGI:1` (geçici Worker, deploy edilmedi; yalnız bu faz için `cumhurbaskanligi` bayrağı açık; son kova ölçümünden (2026-12-20 ~10:2x UTC) ≥ 24 saat sonra), dürüst `User-Agent` (proje adı + iletişim adresi; adres bu belgeye YAZILMAZ), yönlendirme izlenmeden, her URL için tek GET (yerel Worker'a `curl`). İstekler arası süre ham yanıt zamanlarından 7–8 sn (≥ 5 sn kuralı sağlandı). Ölçümü yapan denetleyicinin beyanına göre bu makineden (ev IP'si) kaynak sitelere istek atılmadı; bu belgenin hazırlandığı görevde de hiçbir siteye istek atılmadı.

| İstek | Hedef kimliği | Sonuç (HTTP, içerik türü, süre, CAPTCHA işareti) |
|---|---|---|
| `www.resmigazete.gov.tr/robots.txt` | `politika_resmi_gazete_robots` | **200**, `text/plain`, 621 ms, CAPTCHA işareti yok (10:31:02Z) |
| `resmigazete.gov.tr/privacy` (gizlilik sayfası) | `politika_resmi_gazete_gizlilik` | **200**, `text/html`, 666 ms, CAPTCHA işareti yok (10:31:17Z) |
| `www.resmigazete.gov.tr/privacy` (yedek: yalnız birincil 3xx/404 verirse) | `politika_resmi_gazete_gizlilik_www` | **atlandı** (birincil 200 verdi) |

Sonuçta WAF/CAPTCHA/hız sınırı/`Retry-After`/bağlantı sıfırlanması görüldü mü: **hayır**; hiçbiri görülmedi. `cumhurbaskanligi` kovasına bu oturumda toplam 4 kaynak isteği gitti (resmigazete.gov.tr 2, mevzuat.gov.tr 2); ayrıca ilk yerel deneme (10:27:59Z) wrangler'den 403 `Disallowed remote preview request` aldı: PowerShell istemcisi kaynaklıydı, kaynağa istek gitmedi, curl ile yeniden yapıldı. Kovanın bu oturumdaki son teması 10:31:25Z: sonraki temas ≥ 24 saat sonra. TLS doğrulaması hiçbir yerde kapatılmadı ve atlatma denenmedi (runbook §1).

## 3. robots.txt özeti

Önceki ölçüm (Cloudflare çıkışı değil, bilgi amaçlı): 2026-12-19, TR makinesi (ev IP'si; Cloudflare çıkışı DEĞİL): robots.txt yalnız `User-agent: Googlebot` + `Noindex:` satırları (başka kullanıcı ajanına kural yok). Manifest: `robots: izinli`.

Cloudflare çıkışından okunan (2026-12-21): `www.resmigazete.gov.tr/robots.txt` **200** `text/plain`: dört grup (`Googlebot`, `Bingbot`, `Slurp`, `Yandex`) ve yalnız 32 `Noindex:` satırı (Googlebot'ta 29, diğerlerinde birer; arşiv PDF'leri, `/ilanlar/eskiilanlar/…` ve `/eskiler/…` yolları: `/eskiler/` altında 10 satır, 7 benzersiz yol, örn. `/eskiler/2001/06/20010601.pdf`). `User-agent: *` grubu yok, hiçbir `Disallow` yok, `Crawl-delay` yok: bizi kapsayan bir kural ve erişim kısıtı yok. `Noindex:` standart robots.txt yönergesi değildir ve arama motoru dizinlemesine ilişkindir; yine de `/eskiler/` yolları adaptörün okuduğu yol ailesidir, bu yüzden bu satırlar için kullanıcı kararı alındı (§7).

Manifest `robots` değeri için öneri: **`izinli`** (değişmedi; önceki ölçümde yalnız Googlebot grubu görülmüştü, şimdi dört grup).

## 4. Kullanım koşulları özeti

Arama motoru taramasında (2026-12-21) `https://resmigazete.gov.tr/privacy` gizlilik sayfası bulundu (arama özetine göre: Cumhurbaşkanlığı veri sorumlusu, IP/tarayıcı verisi iç araştırma için, KVKK hakları). AYRI bir "kullanım koşulları / yasal uyarı" sayfası **bulunamadı**. Dolaylı ipucu (arama özetinden): ilan portalı için "Genel Müdürlükçe açıkça izin verilen durumlar dışında ilan portalındaki içerikler üçüncü şahıslarca çoğaltılamaz" notu; yalnız ilan portalı için görünüyor, `eskiler/` fihrist sayfaları için değil (**doğrulanmadı**).

Cloudflare çıkışından okunan (2026-12-21): `https://resmigazete.gov.tr/privacy` **200** `text/html`: T.C. Cumhurbaşkanlığı (TCCB) "Gizlilik Politikası ve Veri Kullanım Bildirisi" (gövde sha256 öneki `ddb14e962971`; `mevzuat.gov.tr/privacy` ile birebir aynı sayfa). Metin bir **mobil uygulama** ziyaretçi bildirimidir: toplanan veriler, KVKK hakları, saklama süresi. Otomatik erişim, yeniden kullanım, telif/lisans ya da yazılı izinle ilgili hiçbir hüküm yok. "Kayıt ve Şartlar" bölümü yalnız mobil uygulamanın kullanımına ilişkin genel kabul ve Ankara Mahkemeleri ve İcra Daireleri'nin yetkisini söyler. Ayrı bir kullanım koşulları sayfası yok. İlan portalına ilişkin çoğaltma notu (arama özetinden) bu sayfada geçmiyor; `eskiler/` fihrist sayfaları için doğrulanmadı. Gövde UTF-8 olarak bozulmadan okundu.

Manifest `kosullar` değeri için öneri: **`bilinmiyor`** (değişmedi; sayfa bulundu ve okundu ama içerik kullanım koşulu taşımıyor).

## 5. Telif / FSEK m.31 değerlendirmesi (kullanıcıya soru)

1. Resmî Gazete'de yayımlanan kanun, yönetmelik, karar vb. metinler FSEK m.31 (resmî nitelikteki metinler) kapsamında eser korumasının dışında mı? (Metni bu görevde doğrulanmadı.)
2. Resmî Gazete **ilan** bölümü (özel kişi/kurum ilanları, ilan portalı) m.31 kapsamında sayılır mı? Adaptör ilanları okumaz mı, yoksa fihristte görünen ilan kalemleri de dahil mi? (Kapsam kararı gerekir.)
3. Günün PDF'i ve fihrist sayfalarının bütünü ayrıca korunan bir derleme/baskı sayılır mı? (Ham kopya: `ham_saklama: true`.)

## 6. Öneri

- **A (önerilen yol, kullanıcı kararına bağlı):** robots ve koşullar yukarıdaki gibi kaydedilir; yasaklayıcı bir kural/koşul yoksa kaynak, kullanıcının bilinçli tercihiyle `aktif` olabilir. Bu bir izin değildir; §5 soruları açık kalır, ürünleşmede ve arşive almadan önce yeniden bakılır. Ölçüm sonucuna göre A geçerli: yasaklayıcı bir robots kuralı ya da koşul bulunmadı.
- **B:** Kuruma yazılı sorulur: (1) otomatik okumaya izin var mı, (2) ayrı kullanım koşulları var mı, (3) FSEK m.31 görüşü. Cevap gelene kadar `izin_bekliyor`.
- **C:** Kaynak ertelenir (manifest `olculecek` kalır).
- Verilen karar: **A** (kullanıcı, 2026-12-21; §7).

Not: Ana sayfada Google reCAPTCHA script'leri yükleniyor (2026-12-19); ön yüz araması kullanılmaz, yalnız statik `eskiler/` yolları okunur.

## 7. Karar (2026-12-21)

**Karar: onaylandı (kullanıcı, 2026-12-21).** Kullanıcı Resmî Gazete'yi `aktif` olarak onayladı: koşullar `bilinmiyor` iken (ayrı kullanım koşulları sayfası yok; `/privacy` mobil uygulama gizlilik bildirisi, otomatik erişim/yeniden kullanım hükmü taşımıyor); robots: `izinli` (dört arama motoru grubu, `Noindex:` satırları; `Disallow` yok). Onaylanan erişim kuralları: kaynak başına hız sınırı (manifest: 1 istek / 3 sn, eşzamanlı 1; `cumhurbaskanligi` kovası mevzuat.gov.tr ile ortak; kapının hız beklemesi ve devre kesicisi), dürüst `User-Agent` (proje adı + iletişim adresi), yalnız Cloudflare çıkışı (ev IP'sinden istek yok). FSEK m.31 soruları (§5) açık: ticarileşmede yeniden değerlendirilecek.

**Noindex kararı (kullanıcı):** `robots.txt` içindeki `Noindex:` satırları yalnız arama motorlarının dizinlemesine ilişkindir; bu yollardaki belgeler arşivde ve aramada normal işlenir (dışlanmaz, ayrı bir kısıt uygulanmaz). Gerekçe: `Noindex:` standart robots.txt yönergesi değildir ve bir erişim kısıtı (`Disallow`) değildir; `User-agent: *` grubu ve `Disallow` yoktur; listelenen yollar için ayrı bir okuma yasağı bildirilmemiştir. Ölçümde bu yollardan hiçbirine istek atılmadı (yalnız robots.txt okundu). Kurum ilerde bu yollar için `Disallow` ya da koşul yayımlarsa yeniden bakılır.

**Saklama kararı (kullanıcı, 2026-12-21):** ham kopya ve arşiv **açık**. Aktif olduğu sürece bu kaynaktan okunan belgelerin ham kopyası R2 ham depoda tutulur ve arşive (maskeleme sonrası, aranabilir) alınır (`ham_saklama: true`). Saklama süresi ve silme talebi yolu henüz belirlenmedi: `docs/kurulum.md` §D.7. Bu karar FSEK m.31 sorularının (§5) ticarileşmede yeniden değerlendirilmesini kaldırmaz.

Uygulama (2026-12-23, etkinleştirme):

- Deneme: `docs/olcum/2026-12-23-kaynak-acma.md`. Cloudflare çıkışından dört istek (bu kaynağa iki), hepsi 200; CAPTCHA, WAF ya da hız sınırı işareti yok.
- Kanarya kaydı: `fihrist`, gün 2026-12-18. 14 öge döndü (`beklenen_en_az` 2); `tarih, baslik, url, tr_uri` hepsinde dolu, kayma uyarısı yok. Alan kümesi değişmedi. Adaptör yalnız PDF olarak yayımlanan kalemleri atlıyordu; düzeltildi.
- `sources/resmi_gazete.yaml`: `durum: aktif`, `kanarya.elle_dogrulandi: "2026-12-23"`. `devre_kesici_sn` 120 → 1800 (engelden sonra yarım saat istek yok). Hız sınırı, `ham_saklama` ve onaylanan erişim kuralları değişmedi.
- Gece takibi bu kaynağa gecede en çok 5 istek atar (`TAKIP_RG_AZAMI`); birikmiş günler toplu çekilmez. Fihrist hatasından sonra o gece yeni istek gitmez. Yönlendirme izlenmez.
- Kapatma: `durum: olculecek`, `gateway/` içinde `npm run manifest`, yeniden yayın.

Uygulama (2026-12-21; tarihsel kayıt, yukarıdaki bölüm geçerlidir):

- `sources/resmi_gazete.yaml`: `robots: izinli` (değişmedi), `kosullar: bilinmiyor` (değişmedi), `olcum.tarih: "2026-12-21"`, `olcum.rapor: docs/olcum/2026-12-21-politika.json`. `durum`: **`olculecek` kaldı, `aktif`'e çevrilmedi**; `kanarya.elle_dogrulandi` boş. Onay bu belgede kayıtlıdır; kayıtlı gerçek kanarya yanıtı alınıp adaptör üzerinde doğrulanınca `durum: aktif` ve `kanarya.elle_dogrulandi` yapılır. `ham_saklama: true` korunur.
- **Kanarya (elle doğrulama) yöntemi:** ev IP'si kaynak sitelerden yasaklı olduğu için elle kanarya canlıda yapılamaz; KAYDEDİLMİŞ GERÇEK kaynak yanıtı üzerinde, adaptör çevrimdışı çalıştırılarak yapılır (KVKK emsali: `sources/kvkk.yaml`). Canlı uçtan uca ilk kanarya, deploy sonrası Cloudflare çıkışından (Task 13/14) yapılır. Sentetik fixture (`adapters-tr/tests/fixtures/**/sentetik_*`) doğrulama sayılmaz.
- **Kanarya kaydı (resmi_gazete): YOK.** Manifest kanaryasının (`fihrist`, gün 2026-12-18, ≥ 2 kalem) karşılığı kaydedilmiş gerçek bir yanıt bulunamadı: `adapters-tr/tests/fixtures/rg/` içindekiler sentetiktir (`sentetik_fihrist_*`); `docs/olcum/2026-12-20-worker.json` (Cloudflare çıkışı, `rg_fihrist` 200) yalnız durum, süre ve içerik türünü tutar, gövde tutmaz. Elle doğrulama yapılamadı.
- **Etkinleştirme adımı (kanarya alan kümesi): `durum: aktif`'e çevirmeden ve `kanarya.elle_dogrulandi` yazmadan ÖNCE zorunludur.** Adaptörün bildirdiği beklenen künye alanları kümesi (`gateway/src/kaynak/adaptorler/resmi-gazete.ts` `kanaryaAlanlari`: `tarih, baslik, url, tr_uri`) SENTETİK fixture'dan türetildi; kaydedilmiş GERÇEK bir `fihrist` yanıtıyla yeniden doğrulanır: her alanın gerçek fihrist kalemlerinde dolu olduğu (`tr_uri` dahil) ve kayma uyarısı çıkmadığı görülür; koşullu alanlar (`mukerrer`, `sira`) kümenin dışında kalmalıdır (mükerrer sayıda / PDF kaleminde boş olabilir). Gerçek kayıt bir alanı boş ya da başka adla taşıyorsa küme düzeltilir (yanlış küme kanaryayı kalıcı `bozuk` ya da denetimsiz bırakır). Aynı kayıtla gün fihristindeki kalem sayısının `beklenen_en_az` (2) ile uyumu da bakılır.
- Sınırlar: toplu tarama yok; kapının hız beklemesi ve devre kesicisi geçerli. Kurum yasaklayıcı bir kural ya da koşul yayımlarsa kaynak hemen `izin_bekliyor`/`kapali` yapılır.
- Ölçülmeyenler: ayrı bir kullanım koşulları/yasal uyarı sayfası (bulunamadı); ilan portalının koşulları ve `eskiler/` için geçerli olup olmadığı; `_www` yedek hedef (gerekmedi); Noindex yollarının kendisi (okunmadı); kaynak API işlevleri (fihrist, kalem) ve kanarya (kayıtlı gerçek yanıt yok; Task 13/14).
