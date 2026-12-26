# İnceleme: e_ticaret.siparis.siparis_esaslari

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 5d9af6fd50ba7ba7ec15c0006d48c3f06ed7b8e2c85098343b5ca0589a1080c2

## Kapsam ve tetik

Tetik `elektronik_ticaret: true`. m.4 "elektronik iletişim araçlarıyla verilen siparişler"de hizmet sağlayıcıya yüklenir; B2C ve B2B birlikte kapsanır. İstisnalar doğru: m.4/3 (tüketici olmayan taraflar 1. ve 2. fıkranın aksini kararlaştırabilir) ve m.4/4 (1/a, 1/b bentleri ile 2. fıkra, münhasıran e-posta/benzeri bireysel iletişim araçlarıyla yapılan sözleşmelerde uygulanmaz). `yukumluluk`taki numaralandırma [(1)=m.4/1-a, (2)=m.4/1-b, (3)=m.4/2] m.4/4 ile doğru eşleşiyor; 1/c (beyanın "erişim anında gerçekleşmiş sayılması") e-posta istisnasının dışındadır ve kural onu ayrı cümle olarak koruyor — doğru.

Küçük tutarsızlık (zorunlu değil): `yukumluluk` "tüketici olmayan taraflar (1)–(3)'ün aksini kararlaştırabilir" diyor; m.4/3 1. fıkranın **tamamı** (1/c dâhil) ve 2. fıkra için sapmaya izin verir. `istisnalar[0].ozet` doğru ("birinci ve ikinci fıkralar").

## Özet ve parametreler

`yukumluluk` m.4/1-a, 1-b, 1-c ve 4/2'nin doğru özeti; (a)'daki "ödeme bilgilerinin girilmesinden önce ve toplam bedel dâhil" koşulu korunmuş. Parametre yok; doğru. Tohum madde metni üzerinde dört alıntı da birebir; `kural-dogrula` DEĞİŞMEDİ.

## Normlar hiyerarşisi

Kanun m.4 üst norm; 6502 m.48/2 ile Mesafeli Sözleşmeler Yönetmeliği m.8 (siparişin ödeme yükümlülüğü anlamına geldiğinin bildirilmesi; ikincil) tüketiciye ek koruma getirir ve aynı akışta birlikte uygulanır (kural `ilgili`de bunu bağlıyor). Çelişki yok.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.4; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2014/11/27/mesafeli-sozlesmeler-yonetmeligi/ (Yönetmelik m.8; ikincil, 23/8/2022 değişiklikleriyle)

## Karar: onay

Gerekçe: Alıntılar ve özet Kanun metniyle birebir; iki kanuni istisna ve onların bentlere bağlanışı doğru; tetik doğru. Öneri (zorunlu değil): ikinci istisna cümlesinde "(1)–(3)" yerine "birinci fıkra (1/c dâhil) ve ikinci fıkra" yazılması.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 3 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 2'den sonra değişen tek söz: "İstisnalar yükümlülüğü kendiliğinden kaldırmaz". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `9833e2f3aec06576e11cbe1606e0f29559e03a1beb4029af101837d121d27ff6` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Eski söz fazla kesindi, yenisi Kanuna uyuyor.** 6563 m.4/4'e göre birinci fıkranın (a) ve (b) bentleri ile ikinci fıkra, münhasıran elektronik posta ya da benzeri bireysel araçlarla yapılan sözleşmelere "uygulanmaz"; m.4/3'te ise taraflar aksini kararlaştırmadıkça yükümlülük sürer. Yeni söz ikisini de karşılar.
2. **Yanlış iş riski yok.** İstisnanın Kanunda yazması yetmez; ajan kendi olgusunun ona girip girmediğine bakar. m.4/1-c'yi m.4/4 kapsamaz; metin onu istisnanın dışında tutar.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.4; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki önerisinden doğdu; metni yazan başka ajandır.
- Kapsam: surum 3'ten sonra değişen yer: istisnaları anlatan cümleler. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `efe0aec071b5560449a546d9413f7d4680e853711d167d3dc06acfaecb4c8a7e` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İki istisnanın kapsamı Kanundaki gibi ayrıldı.** 6563 m.4/3 birinci ve ikinci fıkranın bütününü anar; "bu esasların hepsinin aksini kararlaştırabilir" bu yüzden doğrudur, m.4/1-c de buna girer. m.4/4 ise yalnız m.4/1-a, m.4/1-b ve m.4/2'yi dışarıda bırakır; beyanların gerçekleşme anı (m.4/1-c) uygulanmaya devam eder ve metin bunu söyler.
2. **Kuralın kalanı** m.4/1 ve 4/2 ile uyuşur: toplam bedel ödeme bilgilerinden önce gösterilir, sipariş gecikmeksizin teyit edilir, hata düzeltme araçları siparişten önce sunulur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.4; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, Yönetmelikten gelen cümleleri ve kapsam ayrığını öneren iki denetçiden de ayrıdır. Bu kurala daha önce bulgu ya da öneri yazmadı. Önce kural, Yönetmelik ve Kanun, sonra surum 5 ile 6'yı reddeden raporlar okundu. Yazarın raporu karardan sonra okundu, karar değişmedi.
- Kapsam: surum 4'ten sonra (surum 5 ve 6 onaylanmamıştı) yalnız `yukumluluk` değişti (`db8422a` ile alan karşılaştırması). Teyidin iki kanalı, pazar yerinin yükümlülüğü ve Yönetmeliğin uygulanmadığı kuruluşlar eklendi; (2)'den "elektronik iletişim araçlarıyla" sözü çıktı.
- İncelenen özet: `5d9af6fd50ba7ba7ec15c0006d48c3f06ed7b8e2c85098343b5ca0589a1080c2` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayrık m.2/2 ile aynı genişlikte.** Yönetmelik m.2/2, sayılan dokuz kanuna göre "yetkilendirilerek münhasıran yetkilendirildikleri konularda faaliyet gösterenler" ile 5602'ye göre şans ve bahis oyunu alanında çalışanları elektronik ticaret aracı hizmet sağlayıcı ya da elektronik ticaret hizmet sağlayıcı saymaz. "m.2/2'de sayılanlara" sözü bu kapalı listeye gönderiyor. İki örnek de listede (5411, 6493); "yalnız yetkilendirildiği işi yapan" sözü hem yetkilendirilme hem münhasırlık koşulunu taşıyor. Yanında başka satış da yapan banka ya da ödeme kuruluşu ayrığa girmez.
2. **"Kanun uygulanır" sözü doğru.** 6563 m.1/3 bu kuruluşlardan yalnız o iki sıfatı kaldırır; m.4 ise geniş "hizmet sağlayıcı"ya seslenir (m.2/1-ç). Eski yönetmelik de yürürlükten kalkmıştır (39927 m.34). Teyidin Kanundaki biçimi kuralın alıntısında duruyor.
3. **Teyit m.9/1 ile aynı:** "işlemin yapıldığı elektronik ticaret ortamı üzerinden ve ayrıca" e-posta, kısa mesaj ya da telefon araması gibi araçlardan en az biriyle.
4. **Pazar yeri de yükümlü.** Toplam bedel (m.8/1-b), hata düzeltme araçları (m.8/1-ç) ve teyit (m.9/1) pazar yerini açıkça anar.
5. **Kalan metinle çelişmiyor.** Tüketici olmayan tarafların aksini kararlaştırma yetkisi Kanundandır (m.4/3). Yönetmelik bu yetkiyi yinelemiyor, ama susması onu kaldırmaz. Kural bu sessizliği söylemiyor; konu sonraki dalgaya bırakıldı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "banka, ödeme kuruluşu" yerine "banka ya da ödeme kuruluşu" yazılırsa koşulun iki örneği de nitelediği kesinleşir (+5 B).

Metinde anılan ama dayanaklarda olmayan maddeler: Yönetmelik (39927) m.2, 8, 9. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1–4, 9, 11, 12. 2026-12-22'de kapıdan alınan metin: Elektronik Ticaret Aracı Hizmet Sağlayıcı ve Elektronik Ticaret Hizmet Sağlayıcılar Hakkında Yönetmelik (`tr://yonetmelik/39927`, işlenmiş son değişiklik 15/3/2025-32842) m.1–10, 32–36; tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 6 alıntısının hepsi 6563 m.4'te birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
