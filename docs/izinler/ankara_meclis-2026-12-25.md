---
# Makine okunur başlık (kapı bunu okur: adapters-tr/hukuk_tr/manifest.py IZIN_BASLIK_ZORUNLU). Karar metni aşağıdadır; başlık onu değiştirmez.
kaynak: ankara_meclis
karar: onaylandi
karar_veren: kullanici
karar_tarihi: "2026-12-25"
robots: izinli
kosullar: bilinmiyor
ham_saklama: false
---
# Ankara Büyükşehir Belediyesi meclis kararları: erişim ve kullanım izni (2026-12-25)

Ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`. Adres keşfi: `docs/olcum/2026-12-25-adres-kesfi.md`.
**Durum: `aktif` (kullanıcı kararıyla, §7).** Hukukçu onayı yoktur; §5 ve §6'daki sorular açıktır.

## 1. Kaynak

- Kurum: Ankara Büyükşehir Belediyesi Meclisi; meclis kararlarının günü, numarası ve özeti. `resmi_veri` aracından verilir; her yanıt «hukuki dayanak değildir» der ve yürürlükteki hâlinin belediyeden doğrulanmasını ister.
- Liste: `https://www.ankara.bel.tr/meclis/kararlar` (yeniden eskiye, 1.226 sayfa, sayfada 20 karar).
- Belge: Word dosyası, belediyenin dosya sunucusunda (`s.ankara.bel.tr`). **Belgeye istek gitmez**, yalnız adresi verilir.
- Host: `www.ankara.bel.tr` ve `s.ankara.bel.tr`; manifestin `izinli_hostlar` listesinde yalnız bu ikisi vardır. `.gov.tr` altında olmadıklarından `EK_IZINLI_HOSTLAR`a tam adlarıyla yazıldılar; `.bel.tr` soneki açılmadı.
- Hız: 1 istek / 5 sn, eşzamanlı 1 (`ankara_meclis` kovası). Bir çağrı yalnız istenen sayfayı okur, sonraki sayfayı kendiliğinden istemez. Önbellekteki sayfada söz ya da kimlik çıkmazsa aynı sayfa bir kez canlı okunur.
- Sitenin arama formu kullanılmaz: gönderilmesi için sayfadan alınan bir belirteç gerekir (CSRF).

## 2. Ölçüm (25 Aralık 2026)

Cloudflare çıkışından üç istek gitti: `www.ankara.bel.tr/robots.txt` (200), liste sayfası (200, 111 milisaniye) ve `s.ankara.bel.tr/robots.txt` (404). Engel sayfası, CAPTCHA ya da hız sınırı görülmedi. Akşam 400. sayfa (Eylül 2022) ve 900. sayfa (Eylül 2016) da okundu (200, 213 ve 178 milisaniye); düzen aynı, eski belgeler `/files/` yolunda, 2016'nınkiler `.doc`. Ad denetimi için 10 karar belgesi de ölçüm aracıyla okundu; metin kapalı kaldı, kapı karar belgesi açmaz.

## 3. robots.txt

`https://www.ankara.bel.tr/robots.txt` 200 döndü, bütün içeriği:

```
User-agent: *
```

Yasak yol ve istek aralığı yazmıyor. `https://s.ankara.bel.tr/robots.txt` yok (404, 25 Aralık 2026, 20.53). Manifestte `robots: izinli` yazar.

## 4. Kullanım koşulları

Kayıtlı sayfada hak saklama satırı, telif etiketi ya da koşul bağlantısı **görülmedi**; yalnız kişisel verilerin işlenmesine ilişkin aydınlatma metnine bağlantı var, o metin okunmadı. Sözün görülmemesi izin değildir; sitenin öbür sayfalarında aranmadı. Manifestte `kosullar: bilinmiyor` yazar.

## 5. Telif: FSEK m.31

5846 sayılı Fikir ve Sanat Eserleri Kanunu'nun 31. maddesi (arşivdeki mevzuat tohumundan, 15 Aralık 2026 tarihli görüntü):

> Resmen yayımlanan veya ilan olunan kanun, Cumhurbaşkanlığı kararnamesi, yönetmelik, tebliğ, genelge ve kazai kararların çoğaltılması, yayılması, işlenmesi veya her hangi bir suretle bunlardan faydalanma serbesttir.

Madde **belediye meclisi kararını saymıyor**. Belgenin metni de listedeki özet de verilmediği için soru bugün yalnız kararın günü, numarası ve bağlantısı bakımından önemlidir.

## 6. Kişi adları

- Belgenin metni verilmez (`metin: "yok"`): belgeden ad ya da metin önbelleğe ve günlüğe girmez.
- **Hiçbir kararın özeti verilmez.** Yerine kararın günü ve numarası yazar («GG.AA.YYYY günlü N sayılı karar»). Özet yanıta, nota, uyarıya ve önbelleğe girmez.
- **Sözle arama yok.** Bir ad yazılınca «bu adın geçtiği karar» bulunmaz: yalnız karar numarası ve gün aranır, yanıt konu araması olmadığını söyler ve boş sonucu «yok» diye yazmaz.
- **Neden.** Önce bir konu kuralı denendi: ad verme ve kişi sözü taşıyan özet gizleniyor, öbürleri gösteriliyordu. İlk 60 özette (2016, 2022, 2026) gösterilen 39'unda ad çıkmadı. Kural sonra hiç bakılmamış on sayfada (2013–2026, 200 özet) ayrı okuyucuyla sınandı ve **kaldı**: göstereceği 187 özetin birinde bir kişinin açık adı ve soyadı, sağlık bilgisiyle birlikte yazılıydı (ad verme değil, yardım kararı).
- Ölçü sınavdan önce yazılmıştı: tek ad kaçarsa özetler bütünüyle kapanır. Kural ayarlanıp aynı sayfalarda yeniden sınanmadı.
- **Denetim (ağsız):** kayıtlı 13 sayfanın 260 özeti aracın kendisinden geçirildi; hiçbirinden üç sözlük bir dizi yanıta geçmedi, özetin sözleriyle yapılan hiçbir arama karar bulmadı.
- **Yeniden açılması** yeni bir kural, hiç bakılmamış sayfalar, ayrı okuyucu ve kullanıcının kararını ister (`gateway/src/kaynak/adaptorler/ankara-meclis.ts`, `OZETSIZ_SON_GUN`).
- Resmî belge kişi adı taşıyabilir; kapı onu okumaz, kullanıcı bağlantıdan açar.
- Manifestte `kisisel_veri: yuksek` yazar.

## 7. Karar (kullanıcı, 24 ve 25 Aralık 2026)

**İlk karar:** kullanıcı 24 Aralık 2026'da izin yolunu onayladı: yasağı bulunmayan yeni kaynaklar KVKK gibi, dilim dilim açılır; canlı okunur, okunan metin en çok 12 saat durur, resmî adres verilir.

**Kullanıcının kararı (25 Aralık 2026): onaylandı.** Soru, `www.ankara.bel.tr` ve `s.ankara.bel.tr` adreslerinin de içinde olduğu beş belediyenin sekiz adresinin açılmasıydı. Koşul: yalnız kullanıcının kendi kullanımı, canlı okuma, metin en çok 12 saat, resmî bağlantı; ürün olarak sunulmadan önce kurumdan izin istenir.

**Bu onayın sınırı:** onay kullanıcının kararıdır, kurumun izni ya da hukuki görüş değildir; hukukçu onayı yok.

**Onay şunları kapsamaz;** her biri ayrıca sorulur: ürün olarak başkasına sunmak, listenin bütün sayfalarını toplu okumak, ham kopya saklama, kararların metnini açmak.

**Saklama:** okunan liste sayfasının künyeleri (gün, numara, bağlantı; özet yok) önbellekte en çok **12 saat** durur; belge alınmaz. Kapı ham kopya tutmaz (`ham_saklama: false`), arşive yazmaz.

**Uygulama:**

- `sources/ankara_meclis.yaml`: `durum: aktif`, `robots: izinli`, `kosullar: bilinmiyor`, `ham_saklama: false`, `metin: yok`, `olcum.tarih` ve `kanarya.elle_dogrulandi`: 2026-12-25.
- **Kanarya:** her gün ilk sayfaya bir istek; geçici hatada 60 saniye sonra bir kez daha. En az 18 karar beklenir. 25 Aralık'ta kaydedilen gerçek sayfada, ağsız: 20 karar, 20'sinin de numarası ve tarihi okundu.
- **Ad** kararın günü ve numarasıdır (§6); her yanıt kararın tam metninin resmî belgede olduğunu yazar.
- **Kimlik** yıl ve karar numarasıdır (`ankara_meclis:2026-1724`): iki yılın aynı numarası karışmasın.

**Kapatma.** Kurum yasaklayan bir kural ya da koşul yayımlarsa kaynak hemen kapatılır: `sources/ankara_meclis.yaml` içinde `durum: olculecek`, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` (araç açıklamaları durumu manifestten okur), yeniden yayın. Testlerin beklediği liste de bir satır değişir (`gateway/test/etkin-kaynaklar.json`).
