# İnceleme: odeme.guvenlik.kimlik_dogrulama

- İnceleyen: claude-opus-5-6 (2026-12-28); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 2147702c818f9a060a66333c77247e53ff718a82bf04f8f4431e7442a342e00e

## Tetik ve istisnalar

Tetik `herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci]` ve `degil{sektor: bankacilik}`. Yürütülen proje türleri: yazılım aboneliği satan firma, ilan sitesi, ödemesini lisanslı sağlayıcıyla alan mağaza, sınırlı ağ kartı (6493 m.12/2-h, 18/5) ve bankaya hizmet veren yazılımcı → dönmez; satıcı adına kendisi tahsilat yapan pazaryeri, dijital cüzdan, ödeme ve elektronik para kuruluşu → döner; ödeme alanları bilinmeyen proje → koşullu. Hepsi doğru.

- **Banka:** Tebliğ m.31/2, bankaları yalnız üçüncü bölüme ve m.28/7–8'e bağlar; m.10 ve 22 ikinci bölümdedir. Dışlama metinle tutuyor. Kural, bankanın yükümsüz olduğu sonucunun çıkmayacağını da söylüyor.
- **PTT:** Tebliğ m.31/1'e göre m.16 dışında bu Tebliğe tabidir; kural PTT projesine döner, bu doğrudur. Metin PTT'yi anmıyor (Minor 1).
- **Lisans almamış proje:** «Kural izinli kuruluşun görevini anlatır» cümlesi ve izin kuralına gönderme yeterli.

## Özet ve parametreler

Cümle cümle karşılaştırma (39081, RG 4/9/2026-33360 işlenmiş hâl):

- Kişisel güvenlik bilgisi tanımı (m.3/1-ğ), ceza ve taksirli hâl (m.31/2–3): tutuyor; fail «görevliler ve işlemi yapan kişiler» doğru.
- Genel kural (Tebliğ m.10/8), bileşen tanımı (m.3/1-v), cihaz üreticisinin denetimindeki PIN ve biyometri (m.10/8), uygulama PIN'i ve şifreleme anahtarı (m.10/25), işlem doğrulama kodu (m.10/13, 3/1-hh), SMS (m.10/20), SIM değişikliği ve 90 gün (m.10/21), kimlik belgesi yerine geçen belge ve anne kızlık soyadı (m.10/16; «hiçbir aşamada» sözü metinde var), oturum ve bloke (m.10/7), anonim ön ödemeli araç (m.10/15), ispat yükü (m.10/14, 10/26): tutuyor.
- Uzaktan kimlik tespiti (m.22/1, 22/3, 22/10, 22/14): liste «başlıca» diye verildiği için eksik bentler yanıltmıyor; «bu yolla sözleşme kurulamaz» sözü m.22/10'da aynen var.
- İdari para cezası (6493 m.27/1; 5326 m.17/7), kart ayrığı (m.24/1; Tebliğ m.31/3): tutuyor.

**Critical 1. Tek bileşen ayrığı, metnin vermediği bir serbestlik veriyor.** Kural, m.10/26'daki beş işlemde «tek bileşen yeter» diyor ve sınır koymuyor. Fıkra ise yalnız «sekizinci fıkraya aykırılık teşkil etmez» der; güçlü kimlik doğrulamayı ayrıca zorunlu kılan 9, 10 ve 11. fıkraya dokunmaz:

- m.10/9: m.22'ye göre (uzaktan) sözleşme kurulduktan sonra, 5549 kapsamında kimlik tespiti gerektiren müteakip ödeme elektronik kanaldan başlatılırsa güçlü kimlik doğrulama kullanılır. Göndereni ile alıcısı aynı olan ya da düzenli ödeme de tutarı aşınca buraya girer.
- m.10/12: 9. fıkranın tek ayrığı budur; hem müşterinin sözleşmeyle ya da güvenli yöntemle verilmiş onayını hem de alıcının güvenli alıcılar listesinde olmasını arar ve 5549 yükümlülüklerini saklı tutar.
- m.10/10: güvenli alıcılar listesi, tek bileşenle yapılabilecek işlem listesi ve ödeme ya da doğrulama aracının ulaştırıldığı telefon ve adres değiştirilirken güçlü kimlik doğrulama kullanılır.
- m.10/11: hassas müşteri verisine erişilirken ve düzenli ödeme talimatı verilirken güçlü kimlik doğrulama kullanılır.

Kuralı okuyan yazılımcı, uzaktan müşteri edinmiş bir cüzdanda eşik üstü «kendi hesabıma aktar» işlemini ve talimatın verilmesini tek bileşenle açabilir. `kurallar/README.md`: «Koşulu eksik ayrık, düzenlemenin vermediği bir serbestliktir».

**Important 1. «Kimlik belgesi» Tebliğde yalnız T.C. kimlik kartıdır.** m.3/1-bbbb (Ek: RG 4/9/2026-33360) kimlik belgesini Türkiye Cumhuriyeti Kimlik Kartı Yönetmeliğindeki kimlik kartı diye tanımlar; yabancı uyrukluda NFC özellikli pasaport kullanılır (m.22/16). Kural «kimlik belgesi» deyip geçiyor; bağlı olduğu `odeme.masak.kimlik_tespiti` ise teyit belgesi için Yönetmelik m.6'ya gönderiyor, orada sürücü belgesi ve pasaport da var. İki kuralı birlikte okuyan yazılımcı uzaktan tespitte sürücü belgesi kabul eder.

## Normlar hiyerarşisi

Kanun m.23/1 son cümle bilgi sistemlerinin esaslarını TCMB'ye bırakır; Tebliğ m.2 dayanak olarak Kanunun 12, 14, 14/A, 18 ve 21. maddelerini sayar, m.23'ü saymaz. Kural Tebliğin m.23'e dayandığını söylemiyor, yalnız iki hükmü yan yana veriyor; yanlış değil. Uzaktan tespitte MASAK Genel Tebliği (Sıra No: 19) önce uygulanır (m.22/14); o Tebliğin metni elde olmadığı için bakılmadı.

## İçtihat ve Kurul kararları

Bakılmadı (canlı kaynağa gidilmedi). Onayda değer `kismi` olmalıdır.

## Doktrin

Bakılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (görüntü 2026-12-15): 6493 m.3, 12, 13, 22–24, 27, 31, 37; 5326 m.17. Dört alıntı `kural-dogrula` ile DEĞİŞMEDİ (2026-12-28).
- `tr://teblig/39081` m.2, 3, 10, 22, 31, geçici m.1 ve değişiklik tablosu; `tr://yonetmelik/200713012` m.5, 6: resmî sitenin birleştirilmiş metni, 28/12/2026'da kapıdan alınmış kopya.

## Önceki karar (surum 1): duzelt

1. (Critical 1) «Mobil uygulama müşterinin sahip olduğu bileşen olarak etkinse şu işlemlerde tek bileşen yeter (Tebliğ m.10/26): …» cümlesinin sonuna, «Uygulamadaki ilk oturumda…» cümlesinden önce ekleyin: «Bu ayrık yalnız genel kuralı (Tebliğ m.10/8) gevşetir. Uzaktan sözleşme kurulduktan sonra 5549 sayılı Kanuna göre kimlik tespiti gerektiren ödeme (sınırlar odeme.masak.kimlik_tespiti kuralındadır) elektronik kanaldan başlatılırsa, gönderen ile alıcı aynı olsa da güçlü kimlik doğrulama kullanılır; bunun zorunlu olmaması için müşterinin sözleşmeyle ya da güvenli yöntemle önceden onay vermiş olması ve alıcının güvenli alıcılar listesinde bulunması birlikte aranır, 5549'dan doğan yükümlülükler saklıdır (Tebliğ m.10/9, 10/12). Düzenli ödeme talimatı verilirken, hassas müşteri verisine erişilirken; güvenli alıcılar listesi, tek bileşenle yapılabilecek işlemler listesi ya da ödeme ve doğrulama aracının ulaştırıldığı telefon ve adres değiştirilirken de güçlü kimlik doğrulama kullanılır (Tebliğ m.10/10–11).» `kural-gecisleri.test.ts`teki «tek bileşenli doğrulama» satırı yalnız «uygulama etkin» koşulunu arıyor: m.10/9–12 koşulu da eklensin.
2. (Important 1) «kimlik belgesi esas olarak yakın alan iletişimiyle (NFC) doğrulanır» yerine: «kimlik belgesi (bu Tebliğde yalnız T.C. kimlik kartı, m.3/1-bbbb; Türk uyruklu olmayan kişide NFC özellikli pasaport, m.22/16) esas olarak yakın alan iletişimiyle (NFC) doğrulanır».
3. (Minor 1) PTT cümlesi: «Posta ve Telgraf Teşkilatı Anonim Şirketi de m.16 dışında bu Tebliğe tabidir (Tebliğ m.31/1)».
4. (Minor 2) «Uygulamadaki ilk oturumda ve … 90 günden fazla geçmişse»: metin «veya» der. «Uygulamadaki ilk oturumda ya da güçlü kimlik doğrulamayla açılan son oturumun üzerinden 90 günden fazla geçmişse» yazılsın; bugünkü cümle iki koşul birlikte aranıyormuş gibi okunabiliyor.
5. (Minor 3) Müşterinin bildiği bileşeni (ör. PIN, parola) uygulama ya da tarayıcı hatırlayıp kendiliğinden gönderemez, müşteri girer (Tebliğ m.10/22): yazılımcıyı doğrudan ilgilendirir, bir cümle yeter.

## İkinci inceleme (surum 2, `1e4e9d51`)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ve ilk inceleyenden ayrı ajandır; yazarın raporu okunmadı. Gerçek hukukçu onayı değildir.

Önceki bulgular:

- Critical 1 (tek bileşen ayrığı): KAPANDI. Tebliğ m.10/9, 10/10, 10/11 ve 10/12 koşulları m.10/26 cümlesinin ardında eksiksiz.
- Important 1 (kimlik belgesi): KAPANDI (m.3/1-bbbb ve m.22/16 yazıldı); aynı cümlede aşağıdaki yeni bulgu var.
- Minor 1 (PTT, m.31/1), Minor 2 («ya da», m.10/26), Minor 3 (m.10/22): KAPANDI.

Tek bileşen ayrığında uygulama etkinliği (m.10/26), işlem listesi, risk değerlendirmesi, ilk oturum, 90 gün, ispat yükü ve m.10/9–12 sınırları yerindedir. Tetik değişmedi.

**Important 1. NFC yapılamazsa uygulanacak yedek yöntem yabancının pasaportuna da açılmış okunuyor.** Cümle «kimlik belgesi» içine yabancının NFC özellikli pasaportunu koyuyor ve «NFC kullanılamazsa Tebliğ m.22/1-c'deki yöntemler uygulanır» diye sürüyor. m.22/1-c yalnız «kimlik belgesi» içindir; o da m.3/1-bbbb'ye göre yalnız T.C. kimlik kartıdır. m.22/16 yabancı için yalnız NFC özellikli pasaportla ve MASAK Genel Tebliği (Sıra No: 19) m.4/C esasları dâhilinde uzaktan tespit yapılabileceğini söyler. Bu cümleyle bir yazılımcı yabancı pasaportunda optik karakter tanımaya düşen bir akış kurabilir. Genel Tebliğin metni elde yok; m.4/C'de yedek yöntem olup olmadığını bulamadım.

Onayı engellemeyen notlar:

1. (Minor) m.10/22 «güçlü kimlik doğrulamada kullanılacak» bileşen içindir; kuraldaki cümle bu koşulu taşımıyor.
2. (Minor) Telefonla yapılan işlemde, finansal olmayanlar dâhil, güçlü kimlik doğrulama esastır (m.10/27). Kural telefonu elektronik kanallar arasında sayıyor ama tek bileşen listesinin ardından telefonu ayrıca söylemiyor.

- Karar (bu bölüm): duzelt. Durum değiştirilmedi.

## Önceki karar (surum 2): duzelt

1. (Important 1) «kimlik belgesi (bu Tebliğde yalnız T.C. kimlik kartı, Tebliğ m.3/1-bbbb; Türk uyruklu olmayan kişide NFC özellikli pasaport, Tebliğ m.22/16) esas olarak» yerine «kimlik belgesi (bu Tebliğde yalnız T.C. kimlik kartı, Tebliğ m.3/1-bbbb) esas olarak». «NFC kullanılamazsa Tebliğ m.22/1-c'deki yöntemler uygulanır (Tebliğ m.22/1).» yerine «NFC ile doğrulama yapılamazsa kimlik kartında Tebliğ m.22/1-c'deki yöntemler uygulanır (Tebliğ m.22/1). Türk uyruklu olmayan gerçek kişinin uzaktan kimlik tespiti, MASAK Genel Tebliği (Sıra No: 19) m.4/C'deki esaslar dâhilinde, ICAO 9303 standardına uygun, NFC özellikli pasaportla yapılabilir (Tebliğ m.22/16).»
2. (Minor 1) «Müşterinin bildiği bileşeni (ör. parola)» yerine «Güçlü kimlik doğrulamada müşterinin bildiği bileşeni (ör. parola)».
3. (Minor 2) «Telefonla yapılan işlemlerde, finansal olmayanlar dâhil, güçlü kimlik doğrulama esastır (Tebliğ m.10/27).»

## Üçüncü inceleme (surum 3, `c269a0aa`)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ve önceki inceleyenlerden ayrı bir oturumdur; yazarın raporu okunmadı. Gerçek hukukçu onayı değildir.
- Bakılan kaynaklar: `tr://teblig/39081` m.3, 10, 22, 31 ve değişiklik tablosu; `tr://teblig/38566` (MASAK Genel Tebliği Sıra No: 19) tamamı; 6493 m.24 (tohum, 15/12/2026). Metinler 28/12/2026 kopyasıdır.

Önceki bulgular:

- Important 1 (yedek yöntemin yabancı pasaportuna açılması): KAPANDI. Yabancı cümlesi ayrı; pasaport yongasının NFC doğrulaması yapılamazsa iş ilişkisi kurulamayacağı yazılı (38566 m.4/C (1)-b).
- Minor 1 (m.10/22 koşulu), Minor 2 (telefon, m.10/27): KAPANDI.

Yabancıya ilişkin cümleler (m.22/16; 38566 m.4/C (1)-a, (1)-b, (1)-d, (3), (5)) metinle tutuyor. Tetik değişmedi: yazılım aboneliği satan firma, ilan sitesi ve ödemesini lisanslı sağlayıcıyla alan mağazaya dönmez; satıcı adına tahsilat yapan pazaryeri, dijital cüzdan ve elektronik para kuruluşuna döner; bankaya dönmez.

**Important 1. Kimlik kartında NFC yapılamayınca uygulanan yedek yolun zorunlu koşulu yazılmamış.** Kural «NFC ile doğrulama yapılamazsa kimlik kartında Tebliğ m.22/1-c'deki yöntemler uygulanır» diyor ve burada bitiyor. MASAK Genel Tebliği (Sıra No: 19) m.6/4 ise: «Uzaktan kimlik tespiti sürecinde, kimlik belgesinin yakın alan iletişimi kullanılarak doğrulanamaması halinde kullanılacak yöntemlere ilave olarak, sürekli iş ilişkisi tesisi öncesinde ilk finansal hareketin, kişinin müşterinin tanınmasına ilişkin esasların uygulandığı bir başka finansal kuruluştaki hesabından yapılması zorunludur.» Bu Tebliğ öncelikle uygulanır (39081 m.22/14). Kuralı okuyan cüzdan geliştiricisi NFC'si olmayan telefon için «optik okuma + güvenlik ögesi denetimi → hesap açık» akışı kurar; hükmün aradığı başka kuruluştan ilk hareket adımı akışta olmaz. Kuralın kendi «öncelikle uygulanır» cümlesi bu koşulu haber vermez. `kurallar/README.md`: koşulu eksik yol, düzenlemenin vermediği bir serbestliktir. Önceki incelemelerde bu Tebliğin metni elde değildi.

Onayı tek başına engellemeyen notlar:

1. (Minor) 38566 m.4/A (1): uzaktan tespitte alınan adres ve kimlik bilgileri ayrıca Nüfus ve Vatandaşlık İşleri Genel Müdürlüğünün kimlik paylaşım sisteminden teyit edilir (yabancıda bu zorunluluk yoktur, m.4/C (1)-c). Liste «başlıca» diye verildi; yine de entegrasyon gerektirdiği için bir cümleye değer.
2. (Minor) «hesaba para girişi ve çıkışı sınırlıdır» sınırın ne olduğunu söylemiyor. 38566 m.4/C (5)-c: para yalnız kişinin yurt dışında kendi adına açılmış hesaplarından gelir ve yurt dışına yalnız kendi adına açılmış hesaplara çıkar; m.6/2 uyarınca kimlik tespiti yapılırsa bu sınır kalkar. Cüzdanda kullanıcıdan kullanıcıya aktarımı etkiler.

- Karar (bu bölüm): duzelt. Durum değiştirilmedi.

## Önceki karar (surum 3): duzelt

1. (Important 1) «NFC ile doğrulama yapılamazsa kimlik kartında Tebliğ m.22/1-c'deki yöntemler uygulanır (Tebliğ m.22/1).» cümlesinden sonra ekleyin: «NFC ile doğrulanamayan bu durumda, o yöntemlere ek olarak, sürekli iş ilişkisi kurulmadan önce ilk finansal hareket kişinin, müşterinin tanınmasına ilişkin esasların uygulandığı başka bir finansal kuruluştaki hesabından yapılır (38566 m.6/4).» Cümle bu adresi ilk kez anıyorsa yazım kuralı gereği `tr://teblig/38566/…` adresi düzenleme başına bir kez yazılır; bugünkü `tr://teblig/38566/m4-c` anması korunup burada «38566 m.6/4» biçimi kullanılabilir (yeni anma ondan önce geliyorsa adresin yeri buna göre taşınır).
2. (Minor 1, isteğe bağlı) «Uzaktan tespitte alınan adres ve kimlik bilgileri, Türk vatandaşında ayrıca kimlik paylaşım sistemi üzerinden teyit edilir (38566 m.4/A).»
3. (Minor 2, isteğe bağlı) «hesaba para girişi ve çıkışı sınırlıdır» yerine: «hesaba para yalnız kişinin yurt dışında kendi adına açılmış banka hesaplarından gelir ve yurt dışına yalnız kendi adına açılmış hesaplara gider (yüz yüze usulle kimlik tespiti yapılırsa bu sınır kalkar)».

## Dördüncü inceleme (surum 4, `cedf416d`): yalnız değişen cümleler

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ayrıdır, üçüncü incelemeyi yapan oturumdur. Gerçek hukukçu onayı değildir.
- Bakılan kaynaklar: `tr://teblig/38566` m.3, 4, 4/A, 4/B, 4/C, 5/C, 6; `tr://teblig/39081` m.22 (28/12/2026 kopyası).

Önceki bulgular: Important 1 (NFC yedek yolunun ek koşulu) KAPANDI. Minor 1 ve 2 KAPANDI.

1. NFC yedek yolu: m.6/4 ile tutuyor (ek yöntem, iş ilişkisinden önce, ilk finansal hareket, kişinin başka finansal kuruluştaki hesabı, o kuruluşta müşterinin tanınması esaslarının uygulanması).
2. Kimlik paylaşım sistemi: m.4/A-1 ile tutuyor. «Kimlik kartıyla yapılan tespitte» sınırı doğru: m.4/C (1)-c pasaportta bu zorunluluğu ayırıyor.
3. Para giriş ve çıkışı: m.4/C (5)-c ile tutuyor; ayrık m.6/2'deki yüz yüze kimlik tespitidir. Cümle yalnız yurt dışına çıkışı sınırlıyor, yurt içi çıkış için bir yasak okunmuyor.

Değişmeyen cümlelerle sonucu değiştiren bir çelişki doğmadı. Tetik değişmedi.

Onayı engellemeyen notlar:

1. (Minor) Doğrulama transferi m.4/C (5)-b'ye göre yurt içinde mukim bir hesaptan ya da karttan da yapılabilir; kural «yurt içinde veya yurt dışında» sözünü taşımıyor, hemen ardından gelen «para yalnız yurt dışındaki hesaplardan gelir» cümlesiyle birlikte dar okunabilir. Yanlış serbestlik vermez; gerilim kaynağın kendisindedir.
2. (Minor) Araya giren iki Genel Tebliğ cümlesinden sonra «Bu maddenin şartlarına uyulmadan» sözünün hangi madde olduğu ancak sondaki (Tebliğ m.22/10) adresinden anlaşılıyor.

- Karar (bu bölüm): onay.

## Karar: onay

Değişen cümlelerde muhatap, koşul ve ayrık kaynakla tutuyor. Değişmeyen cümleler üçüncü incelemede karşılaştırılmıştı. Çelişki taraması kısmidir (canlı içtihat ve Kurul kararı taranmadı).
