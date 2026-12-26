---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: denizlibelediye
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: yok_404
kosullar: bilinmiyor
ham_saklama: false
---
# Denizli Büyükşehir Belediyesi yönetmelikleri ve yönergeleri: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5'teki soru açıktır.

## 1. Kaynak

- Kurum: Denizli Büyükşehir Belediyesi; kurumsal mevzuat (yönetmelikler ve yönergeler).
- Host: `www.denizli.bel.tr` (liste ve 52 belge) ve `www2.denizli.bel.tr` (110 belge); manifestin `izinli_hostlar` listesinde yalnız ikisi vardır. `.bel.tr` soneki açılmadı, adlar tek tek yazıldı (`EK_IZINLI_HOSTLAR`).
- Liste: `https://www.denizli.bel.tr/kurumsal/belgeler/kurumsal-mevzuat` (tek sayfa, 162 belge; klasör adına göre 109'u yönerge, 53'ü yönetmelik).
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`denizlibelediye` kovası).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından iki `robots.txt` ve liste sayfası istendi. Liste 200 döndü. Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Hiçbir belge istenmedi. 26 Aralık 2026'da bir yönerge istendi (`www2.denizli.bel.tr`): 200 döndü, 6 sayfa, metin katmanı var.

## 3. robots.txt

`https://www.denizli.bel.tr/robots.txt` ve `https://www2.denizli.bel.tr/robots.txt` 404 döndü: iki ana makinede de dosya yok, yasak ve istek aralığı bildirilmemiş. Manifestte `robots: yok_404` yazar.

## 4. Kullanım koşulları

Sayfanın altında şu satır var:

> © 2026 T.C. Denizli Büyükşehir Belediyesi Bilgi İşlem Dairesi Başkanlığı — Tüm hakları saklıdır.

Sayfada bir kullanım koşulları sayfasına bağlantı görülmedi; aydınlatma metni, gizlilik, çerez ve bilgi güvenliği politikası bağlantıları açılmadı, sitenin öbür sayfalarında koşul aranmadı. Sözün görülmemesi izin değildir. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde yönetmeliği adıyla sayıyor, **yönergeyi saymıyor**; listenin üçte ikisi yönergedir. Metin 26 Aralık 2026'dan beri verildiği için soru yönergeler bakımından önemlidir; hukukçuya sorulmadı.

## 6. Kişi adları ve metin

- **Metin 26 Aralık 2026'da açıldı (`metin: tam`).** 25 Aralık'ta «açılmayacak» yazıyordu, çünkü hiçbir belge okunmamıştı. Kullanıcı 26 Aralık'ta kapalı metinlerin açılmasını istedi: «bazı kaynaklarda metin niye kapalı? Onu da açalım».
- **Örnek çok küçüktür:** 162 belgenin biri okundu (bir birim yönergesi, 6 sayfa). Kişi adı, kişisel iletişim bilgisi ve gizlilik damgası bulunmadı. T.C. kimlik no, telefon ve e-posta maskelenir; başında sıfır olmayan bitişik cep numarası yalnız telefon sözünün ardındaki 3.000 karakterde tanınır. Kişi adı maskelenmez.
- **Damga denetimi:** «Hizmete Özel» ya da benzeri bir gizlilik sözü yazan belgenin metni verilmez. Damganın görülemeyeceği belgeninki de verilmez: bir sayfası resim olan PDF, üst bilgisi okunamayan Word. Künye, resmî bağlantı ve neden verilir (`gateway/src/kaynak/gizlilik.ts`).

## 7. Karar (kullanıcı, 25 Aralık 2026)

**Soru ve yanıt:** beş belediyenin sekiz adresinin (`www.bursa.bel.tr`, `kayseri.bel.tr`, `www.ankara.bel.tr`, `s.ankara.bel.tr`, `www.gaziantep.bel.tr`, `dosya.gaziantep.bel.tr`, `www.denizli.bel.tr`, `www2.denizli.bel.tr`) tam adlarıyla açılması soruldu. Kullanıcının kararı (25 Aralık 2026): açılsın.

**Koşul:** yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir. Başka bir `.bel.tr` adresini açmaz.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, toplu yükleme, ham kopya saklama, izin ya da lisans isteyen kaynaklar.

**Saklama:**

- Listeden okunan künyeler ve belgenin metni önbellekte en çok **12 saat** durur.
- Tek tek künye kaydı (numara, başlık, adres) yazıldığı günden **30 gün** durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar.
- Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/denizlibelediye.yaml`: `durum: aktif`, `robots: yok_404`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: tam` (26 Aralık 2026), `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün liste sayfasına bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 145 belge beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 162 belge, uyarı yok.
- **Kimlik:** listede numara yazmaz; kimlik dosya adından üretilir, satırın yeri değişince değişmez. Adresin sonundaki sürüm eki (`?v11`) bağlantıda durur, kimliğe girmez. Belediye dosyayı yeni adla yüklerse kimlik de değişir.
- **Bağlantı:** 52 bağlantı `http://` yazılmış; `https://` verilir. `https` hâlinin açıldığı denenmedi, kabulde iki bağlantıyla bakılır. Her yanıt çevrildiğini yazar ve açılmazsa resmî listeyi gösterir.
- **Başlık:** 162 adın 136'sı yalnız birim adıdır. Türü dosyanın klasöründen yazılır: «(birim adı; klasörüne göre yönerge)» 107, «(birim adı; klasörüne göre teşkilat yönetmeliği)» 29 belge. Beş birim adı 28 belgede yineleniyor; bağlı oldukları daire dosya adından eklenir, 25 Aralık'taki listede özdeş başlık kalmaz.
- **Birim adına uyan sorgu:** «imar yönetmeliği» İmar Dairesi'nin görev düzenlemesini de getirir. Yanıt bunun konunun kuralı sayılmayacağını yazar, ihtiyat ister.
- **Tür süzgeci:** listede tür ayrı yazmaz; `tur: yonetmelik` yönergeleri de getirir ve kaç yönerge geldiğini söyler. Her yanıt yönergenin iç düzenleme olduğunu yazar
- **Tarih ve yürürlük:** listede tarih yazmaz, alan boş kalır. Her yanıt değişikliğin ve yürürlüğün belediyeden doğrulanacağını yazar.

**Ölçülmeyenler.** Yüz altmış bir belge okunmadı; kaçının taranmış olduğu bilinmiyor. Listede olmayan ya da yürürlükten kalkmış yönetmelik sayfadan anlaşılmaz.

**Kapatma.** Okunmayan bir belgede açık kişi adı görülürse metin kapatılır: `metin: "yok"`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme`, yeniden yayın. Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/denizlibelediye.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
