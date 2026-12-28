# Uyum kataloğunun kapsamı ve bilinen boşlukları

Bu belge `uyum_kontrol` ve `sema_tara` yanıtlarında **neyin olmadığını** söyler. Yanıt yalnız katalogdaki kuralları listeler: listede olmayan bir konu için «yükümlülük yok» sonucu çıkarılamaz.

Aşağıdaki satırlar yükümlülük bildirimi değildir. Kuralları inceleyen ajanların fark ettiği eksiklerdir (son güncelleme: 2026-12-24). Liste tam değildir ve hiçbir satırını bir hukukçu incelememiştir.

## 1. Katalog hangi kanunlara dayanır

Katalogda 65 kural vardır: 57'si yanıtta dönebilir, 8'i taslaktır ve dönmez (kaynağını bekler). Dönebilen kuralların hepsi on kanunun şu maddelerine dayanır:

| Kanun | Dayanılan maddeler | Kural |
|---|---|---|
| 193 Gelir Vergisi Kanunu | 9, 46 | 1 |
| 213 Vergi Usul Kanunu | 173, 253, 254, 256 | 1 |
| 5411 Bankacılık Kanunu | 3, 35, 36, 73, 95, 96, 159 | 3 |
| 5651 İnternet yayınları kanunu | 2, 3, 5, 6, 8, 8/A, 9 | 5 |
| 6102 Türk Ticaret Kanunu | 64, 65, 82, 86 | 2 |
| 6493 Ödeme hizmetleri ve elektronik para kanunu | 3, 12, 13, 14, 15, 18, 19, 21, 23, 28, 31 | 4 |
| 6502 Tüketicinin korunması kanunu | 3, 48, 52 | 5 |
| 6563 Elektronik ticaret kanunu | 1, 2, 3, 4, 6, 7, 8, 9, 11 | 8 |
| 6698 Kişisel verilerin korunması kanunu (KVKK) | 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 28 | 27 |
| 7545 Siber güvenlik kanunu | 2, 5, 6, 7, 16, 17 | 2 |

**Bu on kanun dışında hiçbir düzenleme değerlendirilmez.** Yazılım projelerinde sık gereken ama katalogda hiç bulunmayan kanunlara örnekler:

- 5549: suç gelirlerinin aklanmasının önlenmesi (MASAK; §3, B43)
- 6362: sermaye piyasası; 5684: sigortacılık; 5464: banka kartları ve kredi kartları
- 4857: iş
- 5846: fikir ve sanat eserleri; 5070: elektronik imza; 5809: elektronik haberleşme
- sağlık mevzuatı (`sektor: saglik` için hiçbir özel kural yoktur)

Bu konularda hükmü `mevzuat_ara` ve `mevzuat_getir` ile kaynağından okuyun. Yönetmelik, tebliğ, genelge ve Kurul kararları da kural olarak **yoktur** (§3). Bazı kural metinleri cezayı ya da sınırı göstermek için başka kanunları (ör. 5237, 5326, 5464) anar; onlara dayanan kural yoktur.

Hükmü bir yönetmelikten ya da tebliğden gelen kural cümlesi, düzenlemenin adresini taşır (ör. `tr://yonetmelik/40863/m4`). Bu düzenlemeler yine dayanak değildir: alıntıları ve parmak izleri tutulmaz, değişiklikleri kendiliğinden yakalanmaz ([`docs/uyum-bakim.md`](uyum-bakim.md) §3). **Adresteki metin güncel olmayabilir:** kaynak bazı yönetmelik ve tebliğleri geç güncelliyor. Hangi düzenlemenin neyinin kurallarda yazılı olduğu, hangisinin metninin geride kaldığı §3'tedir.

Yanıt da neye bakıldığını söyler: `uyum_kontrol` ve `sema_tara` yanıtındaki `katalog kapsamı` notu, değerlendirilen kuralların dayandığı kanunları sayar. `uyum_kontrol`e `alanlar` süzgeci verilirse liste yalnız süzgeçten geçen kuralların kanunlarıdır.

## 2. Kapsanan kanunlarda kuralı olmayan hükümler

Bu hükümlerin kanun metni eldeki mevzuat görüntüsünde vardır; ek maddeler ve para cezaları dışında kuralları canlı kaynak beklemeden yazılabilir (nedenleri satırlarında yazılıdır). Sıralama, bir yazılım projesinin mimarisine etkisine göredir.

§2 ve §3'teki `No`, konunun iş kartı için hazırlanan listedeki karşılığını gösterir: `kurallar/kart/bosluklar.yaml`da aynı numaralı en az bir satır vardır. **İş kartı bu sürümde yayımlanmaz;** yanıtlarda görünmez.

| No | Hüküm | Konusu | Kimi ilgilendirir |
|---|---|---|---|
| B1 | 6493 m.31/2–3 | Ödeme aracının kişisel güvenlik bilgilerine yetkisiz erişimin engellenmesi ve bilgilerin güvenli ulaştırılması; ihlali suçtur, taksirle işlenmesi de cezalandırılır | Ödeme aracı (kart, cüzdan) ihraç eden ödeme hizmeti sağlayıcısı, bankalar dâhil |
| B2 | 6493 m.21/6 | Bağımsız denetim ve bilgi sistemleri denetimi | Ödeme kuruluşu, elektronik para kuruluşu |
| B3 | 6493 m.18/4 | Faaliyetlerin bankalar aracılığıyla yürütülmesi; aykırılık suçtur (m.34) | Elektronik para kuruluşu |
| B4 | 6493 m.14/3–4, 20, 22 | Müşteri fonlarının korunması; alınan fon kadar ve gecikmeden elektronik para ihraç etme; elektronik para karşılığı toplanan fonların bankada ayrı hesapta tutulması; ödeme hesabının yalnız ödeme işlemi için kullanılması; kredi verme yasağı; elektronik parayı elde tutma süresine bağlı faiz ve menfaat yasağı. Elektronik para kuruluşunda m.20'ye aykırılık suçtur (m.34) | Ödeme kuruluşu, elektronik para kuruluşu; elektronik para ihraç eden banka (yalnız ihraç ile faiz ve menfaat: m.20/1, 2, 5) |
| B5 | 6493 m.32 | Kuruluşun ve müşterilerinin sırlarını yetkisiz açıklamak suçtur; dış hizmet sağlayıcının çalışanları da kapsamdadır (m.32/2) | Ödeme ya da elektronik para kuruluşu; onlara yazılım ya da hizmet veren ekip |
| B6 | 6493 m.21/1, 21/3 | TCMB denetiminde bilgi ve belge verme. Hüküm bankaları da kapsar; katalogdaki ödeme kuralı bankalara dönmez | Ödeme hizmeti sunan banka |
| B7 | 6493 ek m.1/1 | Faaliyet izninden itibaren bir ay içinde Türkiye Ödeme ve Elektronik Para Kuruluşları Birliğine üyelik başvurusu. Ek maddeler henüz `tr://` ile adreslenemediği için ayrı kuralı yazılamaz; ödeme bildirimi kuralı yükümlülüğü bir cümleyle anar | Ödeme kuruluşu, elektronik para kuruluşu |
| B8 | 5411 m.42 | Belgelerin banka nezdinde on yıl saklanması | Banka |
| B9 | 7545 m.8/4, 16/11 | Sistemleri denetime açık tutma ve denetim altyapısını sağlama; idari para cezası (tutarı için aşağıdaki «İdari para cezaları» satırına bakın) | Kanunun kapsamındaki her kuruluş |
| B10 | 7545 m.7/1-ç | Sertifikasyon, yetkilendirme ve belgelendirmeye tabi siber güvenlik şirketinin faaliyetten önce onay alması. Kural vardır ama yalnız kamu müşterisi, kamu sektörü ya da kritik altyapı bildiren projeye döner; her projeye dönen bildirim kuralı onayı ve onaysız faaliyetin suç olduğunu (m.16/2) bir cümleyle anar. Onaya hangi şirketin tabi olduğu ve başvurunun süreci yazılı değildir | Siber güvenlik ürünü ya da hizmeti sunan şirket |
| B11 | 7545 m.18, 16/10 | Siber güvenlik ürün ve hizmetinin yurt dışına Başkanlığın usullerine uygun satılması, Başkanlığın izne tabi saydığı üründe onay alınması (m.18/1); üretici şirketin birleşme, bölünme, pay devri ve satışının Başkanlığa bildirilmesi, kontrol hakkı ya da karar alma yetkisi sağlayan işlemde onay alınması (m.18/2). Onaysız işlem geçersizdir (m.18/3); idari para cezası (tutarı için aşağıdaki «İdari para cezaları» satırına bakın) | Siber güvenlik ürünü ya da hizmeti üreten veya yurt dışına satan şirket |
| B12 | 6698 m.9/4-a | Kamu kurumları arasındaki anlaşmaya dayanan yurt dışı aktarım (Kurul izniyle) | Kamu kurumu, uluslararası kuruluş |
| B13 | 6698 m.15/6 | Kurulun yaygın ihlalde aldığı ve yayımladığı ilke kararı. Durdurma kararını (m.15/7) Kurul kararının yerine getirilmesi ve yurt dışı aktarım kuralları anar | Her veri sorumlusu |
| B14 | 6698 m.17 | Kişisel verilere ilişkin suçlar (5237 m.135–140). Kaydetme, verme ya da ele geçirme ve silmeme suçlarını ilgili kurallar anar; artırım nedenleri (ör. 5237 m.135/2, 137) ve tüzel kişiye uygulanan güvenlik tedbirleri (5237 m.140) yazılı değildir | Kişisel veri işleyen herkes |
| B15 | 5651 m.7 | İnternet toplu kullanım sağlayıcının engelleme tedbirleri ve erişim kayıtları (m.7/2); ayrıntısı yönetmeliktedir (`tr://yonetmelik/23501/m4`: filtre, iki yıllık kayıt, kamuya açık alanda SMS gibi yollarla kullanıcı tanımlama). Ücretli internet salonunda ayrıca izin belgesi (m.7/1); yaptırımı m.7/4'tedir | İnternet erişimi sunan yerler (ör. kafe, otel); izin belgesi ve m.7/4 yalnız ücretli internet salonu |
| B16 | 5651 m.4 | İçerik sağlayıcının içerikten sorumluluğu | İçerik yayımlayan her proje |
| B17 | 5651 m.6/A | Erişim Sağlayıcıları Birliğine ödenen ücret (m.6/A-9) ve Birliğin karara itirazı (m.6/A-8). Üyelik zorunluluğunu, altyapı yükümlülüğünü ve özel hayatın gizliliği tedbirindeki dört saatlik süreyi (m.9/A-3) internet kuralları söyler | Erişim sağlayıcı |
| B18 | 5651 ek m.4 | Sosyal ağ sağlayıcının yükümlülükleri; ör. on beş yaşını doldurmamış çocuklara hizmet yasağı ve yaş doğrulama (ek m.4/7), günlük erişimi bir milyonu aşanda başvuruya kırk sekiz saatte yanıt, rapor, Türkiye'deki kullanıcı verilerinin Türkiye'de barındırılması ve yurt dışı kaynaklıysa temsilci (ek m.4/1, 3, 4, 6). Yaş doğrulamanın yönetmeliği 1/11/2026'da yürürlüğe girdi (RG 10/10/2026-33396, ikincil kaynak; metni okunmadı). Ek maddeler henüz `tr://` ile adreslenemediği için kuralı yazılamaz; içerik kararı kuralı yalnız karar uygulama sürelerini ve artırılmış cezayı anar | Sosyal ağ |
| B19 | 5651 ek m.5 | Oyun platformunun yükümlülükleri; ör. derecelendirilmemiş oyunun sunulmaması, ebeveyn kontrol araçları, günlük erişimi yüz bini aşan yurt dışı kaynaklı platformda Türkiye temsilcisi. Ek maddeler henüz `tr://` ile adreslenemediği için kuralı yazılamaz | Oyun platformu; oyun satan ya da dağıtan mağaza dâhil (m.2/1-ü) |
| B53 | 5651 m.2/1-g, ğ, m | Yalnız müşterinin gördüğü ya da bağlantıyla paylaştığı veriyi (ör. fatura, gider kaydı, not, teklif) tutan hizmetin yer sağlayıcı sayılıp sayılmayacağı. Kanunun yer sağlayıcı tanımı (m.2/1-m) internet ortamını anmaz; iki yönetmeliğin tanımı anar (`tr://yonetmelik/11746/m3`, `tr://yonetmelik/11679/m3`). Bu ortam «kamuya açık olan internet üzerinde oluşturulan» ortamdır (m.2/1-g); yayın da «içeriğine belirsiz sayıda kişilerin ulaşabileceği» veridir (m.2/1-ğ). `internet_hizmet_rolleri` sorusu ve örnek profiller bu yüzden kapalı veriyi tutanı yer sağlayıcı saymaz. Bu bir yorumdur; bağlantıyı bilen herkesin açabildiği veride daha zayıftır. Sayılırsa yer sağlayıcının yükümlülükleri ona da düşer: m.5 (hukuka aykırı içeriği çıkarma, trafik kaydı, bildirim), m.3 (tanıtıcı bilgi), m.8 (kararı uygulama) | Müşterisinin verisini kapalı tutan ya da bağlantıyla paylaştıran hizmet (ör. fatura, gider, not ya da teklif uygulaması) |
| B20 | 6563 ek maddeleri | Elektronik ticaret aracı hizmet sağlayıcının ek yükümlülükleri; ör. satıcıya beş iş günü içinde ödeme ve aracılık sözleşmesi (ek m.1/2-a, c), satıcı bilgisinin doğrulanması (ek m.2/1-ç), eşiği aşanda veri, reklam ve lisans hükümleri (ek m.2/2–4, 4). Ek maddeler henüz `tr://` ile adreslenemediği için kuralları yazılamaz | Her pazaryeri (ek m.1, 2/1); eşiği aşan pazaryeri (ek m.2/2–4, 4); satıcı (ek m.3) |
| B21 | 6563 m.11/4 | Elektronik Ticaret Bilgi Sistemi (ETBİS, `tr://teblig/23842`): faaliyetten önce kayıt (Tebliğ m.5); kayıttan itibaren otuz gün içinde bildirim, müşteri verisinin tutulduğu ülke ve adres dâhil (Tebliğ m.6–7); altyapı sağlayıcıdan, pazaryerinden, ödeme kuruluşundan, bankadan ve kargodan aylık istatistik (Tebliğ m.6/3). Cezası 6563 m.12/1-f'dedir. Tebliğin güncelliği kuşkuludur: dayandığı 2015 yönetmeliği yürürlükten kalktı (`tr://yonetmelik/39927/m34`); Kanundaki yükümlülük duruyor | Kendi sitesinden ya da uygulamasından satış yapan; yalnız yurt dışındaki pazaryerinden satan; pazaryeri; e-ticaret altyapısı satan yazılım şirketi; yalnız aylık istatistik için ödeme ve elektronik para kuruluşu, banka, kargo ve lojistik işletmecisi |
| B22 | 6563 m.5 | Ticari iletişimde kimlik bilgisi; indirim, hediye ve yarışma koşullarının açıklığı | Elektronik ticaret yapan her proje |
| B23 | 6502 m.4, 5 | Sözleşme ve bilgilendirmenin biçimi; haksız şartlar | Tüketiciyle sözleşme kuran her proje |
| B24 | 6502 m.8–16 | Ayıplı mal ve ayıplı hizmet | Tüketiciye satış yapan her proje |
| B25 | 6502 m.49 | Finansal hizmetlerin mesafeli sözleşmesi: ön bilgilendirme ve on dört günlük cayma hakkı. Dört mesafeli sözleşme kuralı finansal hizmetin kapsam dışı olduğunu söyler; ön bilgilendirme ve cayma kuralları m.49'un ilgili fıkralarını ve ayrı yönetmeliğin adresini de verir | Tüketiciye uzaktan finansal hizmet sunan proje |
| B26 | 6502 m.48, telefonla satış | Mesafeli sözleşme bütün uzaktan iletişim araçlarını kapsar (m.48/1). Mesafeli sözleşme kuralları yalnız `elektronik_ticaret` ya da `aracilik_hizmeti` doğruysa döner; telefonla satışı soran profil alanı yoktur | Tüketiciye yalnız telefonla ya da internet dışındaki başka bir uzaktan iletişim aracıyla satış yapan proje |
| B27 | 6502 m.47, 61 | İş yeri dışında kurulan sözleşme; ticari reklam | Saha satışı yapan proje; reklam veren, reklam ajansı ve mecra (m.61/7) |
| B28 | 6502 m.77, 6563 m.12, 6698 m.18, 6493 m.27, 7545 m.16 | İdari para cezaları. Cezaya bağlanan yükümlülüklerin çoğunda ceza kuralın metnindedir; şunlarınki yazılı değildir: abonelik ve aracılık sistemi (6502 m.77/1-a, 77/14); sözleşme öncesi bilgi, sipariş ve aracının hukuka aykırı içerikteki görevi (6563 m.12/1-a, b, ç); Bakanlığın yönetmeliklerine aykırılık (6563 m.12/1-d: ticari ileti kurallarındaki ceza yalnız Kanuna aykırılık içindir); 6563'te tekrar ve yanıltma artırımı (m.12/4–5); TCMB'nin yönetmelik ve tebliğine aykırılık (6493 m.27/1; yalnız ödeme bildirimi kuralında yazılı) ve yinelenen aykırılığın artırımı (aynı fıkra, üçüncü ve dördüncü cümle); veri ihlali bildirimi ve sicile kayıt (6698 m.18/1-b, ç); siber güvenlik denetimine açık tutmama (B9; 7545 m.16/11: 100.000–1.000.000 TL, ticari şirkette 100.000 TL'den az olmamak üzere yıllık brüt satış hasılatının yüzde beşine kadar) ile yurt dışına satış ve şirket devri hükümlerine aykırılık (B11; 7545 m.16/10: 10–100 milyon TL). Kurallar Kanunda yazan tutarı verir; uygulanan tutar her takvim yılı başında yeniden değerleme oranında artar (5326 m.17/7; oranla belirlenen nispi cezalar hariç). 2026 tutarları görüntüde yalnız 6502 m.77 ve 6563 m.12 için vardır (bu iki kanunun sonundaki tablolar) | Her proje |

## 3. Kapsanan on kanunun dışındaki yükümlülükler

Satırların çoğu ikincil düzenlemedir; aralarında kapsanmayan bir kanun (5549) da vardır. 5549 dışındakilerin metni eldeki görüntüde yoktur; onlara dayanan kural için metnin canlı kaynaktan okunup doğrulanması gerekir. Metin adresinden okunur: `mevzuat_getir({tr_uri: "tr://yonetmelik/40863/m4"})`.

Adları ve numaraları 2026-12-22'de Bedesten'den alındı; son değişiklikleri ikincil kaynaklardan araştırıldı, resmî metne bakılmadı (`docs/olcum/2026-12-22-ikincil-duzenleme-kunyeleri.md`). Metni geride kalan ya da Kanunun gerisinde olan düzenlemenin satırında bu yazılıdır. Yazılı olmaması metnin güncel olduğunu kanıtlamaz.

| No | Alan | Düzenleme | Katalogdaki durumu |
|---|---|---|---|
| B29 | KVKK | Kurulun 2019/10 sayılı kararı: ihlal bildiriminde 72 saat, işleyenin veri sorumlusuna bildirimi | 72 saat kuralı taslak; işleyenin görevi için kural yok |
| B30 | KVKK | Veri Sorumluları Sicili Hakkında Yönetmelik (`tr://yonetmelik/24276`); kayıt istisnalarına ilişkin Kurul kararları | İki taslak kural (VERBİS). Kaydın ve değişiklik bildiriminin süresi onlarda yazılı; istisna eşikleri, kişisel veri işleme envanteri (m.5/1-ç) ve irtibat kişisi (m.11/4) yazılı değil |
| B31 | KVKK | Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik (`tr://yonetmelik/24038`) | İki taslak kural. İmha kuralı silmenin tanımını, resen imhanın süresini ve kaydını; ilgili kişinin hakları kuralı silmenin aktarılan üçüncü kişiye bildirilmesini söyler. Politikanın içeriği (m.6), yöntemin seçimi ve açıklanması (m.7/4–5) ile yok etme (m.9) dönen kurallarda yazılı değil |
| B32 | KVKK | Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`) | Dayanan kural yok. Genel, arızi ve standart sözleşmeli aktarım kuralları aktarımın tanımını, arızi aktarımın ölçütünü, standart sözleşmenin değiştirilemeyeceğini ve kimin bildireceğini söyler; bağlayıcı şirket kuralları ve taahhütname başvurusunun ayrıntıları (m.12, 13, 15) yazılı değil |
| B33 | KVKK | Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ (`tr://teblig/24454`) | Dayanan kural yok. Aydınlatma kuralı zamanı ve hukuki sebebi, açık rıza kuralı aydınlatma ile rızanın ayrı yapılacağını söyler; metnin açıklığı ve dili (m.5/1-g, ğ) ile ispatı (m.5/1-e) yazılı değil |
| B34 | KVKK | Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ (`tr://teblig/24455`) | Dayanan kural yok. Başvuru kuralı başvuru yollarını, başvuru tarihini ve cevabın içeriğini söyler; başvuruda bulunacak bilgiler (m.5/2) ve ücret (m.7) yazılı değil |
| B35 | KVKK | Kurulun 2018/10 sayılı kararı: özel nitelikli veride yeterli önlemler | Dayanan kural yok; yalnız `kvkk.ozel_nitelikli.yeterli_onlemler` anar, önlemleri ikincil özetten aktarır. Kararın tam metni okunmadı |
| B36 | Tüketici | Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`). mevzuat.gov.tr'nin birleştirilmiş metni 28/12/2026'da okundu: 1/1/2026'da yürürlüğe giren değişiklik (RG 24/5/2025-32909: m.5/1-g, k, m.12/4–5, m.13/3, m.15/1-i) ve Danıştay'ın iptali (6/5/2026: m.15/1-ı, j, k) işlenmiştir | Dayanan kural yok. Dört mesafeli sözleşme kuralı kapsam dışının yerini söyler. Ön bilgilendirme kuralı bilgi listesinin yerini ve değişen iki bendin içeriğini; cayma kuralı cayma istisnalarını, kalkan istisnaları, iade masrafını ve geri ödemenin biçimini; aracılık kuralı iade masrafını aracının ne zaman karşılayacağını söyler. Öbür süre ve biçim ayrıntıları yazılı değil |
| B37 | Tüketici | Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20495`) | Dayanan kural yok (§2, B25). Ön bilgilendirme ve cayma kuralları yerini, cayma kuralı ayrıca cayılamayan sözleşmelere örnekleri verir |
| B38 | Tüketici | Abonelik Sözleşmeleri Yönetmeliği (`tr://yonetmelik/20480`) | Dayanan kural yok. Abonelik kuralı tam bir yıllık sözleşmenin feshini, isteğin yedi günde yerine getirilmesini ve feshin tüketiciye bildirilmesini söyler; sözleşmenin zorunlu içeriği (m.6) yazılı değil |
| B39 | E-ticaret | Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; İleti Yönetim Sistemi, İYS) | Dayanan kural yok. Ticari ileti kuralları İYS'ye kaydı ve bildirim sürelerini, geçerli onayın biçimini, onay gerektirmeyen iletileri, ret yolunu ve gönderenin kimliğini; bilgi saklama kuralı onay kaydının süresini söyler. Aracının başkası adına onay alamayacağı (m.11/4) yazılı değil |
| B40 | E-ticaret | Elektronik Ticaret Aracı Hizmet Sağlayıcı ve Elektronik Ticaret Hizmet Sağlayıcılar Hakkında Yönetmelik (`tr://yonetmelik/39927`) | Dayanan kural yok. Sözleşme öncesi bilgi, sipariş ve aracının hukuka aykırı içerik kuralları bilginin yerini, teyidin yolunu, 48 ve 24 saatlik süreleri ve satıcıya bildirimi söyler; satıcının doğrulanması (m.6/3), haksız ticari uygulamalar (m.11), aracılık sözleşmesi (m.15–17) ve dâhili iletişim sistemi (m.18) yazılı değil |
| B41 | Ödeme | Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`; kapıdaki metin geride: 4/9/2026 değişikliği ve ondan önceki iki değişiklik yok, m.34, 35, 36/A, 41/4, 83) | Dayanan kural yok. İzin kuralları ödeme aracının kabulünü, dijital cüzdanı, sınırlı ağ ve ön ödemeli araç ölçütlerini, temsilciliği ve m.12/2'nin (b) ve (h) istisnalarında Bankaya yıllık raporu (m.82; istisnaya güvenip `odeme_hizmeti_sunma: false` yazan projeye bu kurallar dönmez); kayıt kuralı temsilci belgelerinin süresini söyler. Müşteri fonlarının korunması (m.34–36; §2, B4), hesap bilgisi ve ödeme emri verisinin paylaşımı (m.62/4) ve kart verisini kendisi saklayan iş yerinin bu veriyi yurt içinde tutması (m.62/3) yazılı değil |
| B42 | Ödeme | Ödeme ve Elektronik Para Kuruluşlarının Bilgi Sistemleri ile Ödeme Hizmeti Sağlayıcılarının Ödeme Hizmetleri Alanındaki Veri Paylaşım Servislerine İlişkin Tebliğ (`tr://teblig/39081`; kapıdaki metin geride: 4/9/2026 değişikliği yok, m.3, 10, 22) | Bir taslak kural. Kayıt kuralı sistemlerin, yedeklerin ve bulutun yurt içinde tutulmasını söyler; bilgi güvenliği, kimlik doğrulama ve bankaları da bağlayan veri paylaşım servisleri (m.23–27, 31/2) yazılı değil |
| B43 | Suç gelirleri | 5549 sayılı Suç Gelirlerinin Aklanmasının Önlenmesi Hakkında Kanun (`tr://kanun/5549`; metni eldeki görüntüde vardır) ve Suç Gelirlerinin Aklanmasının ve Terörün Finansmanının Önlenmesine Dair Tedbirler Hakkında Yönetmelik (`tr://yonetmelik/200713012`; kapıdaki metinde 7/10/2026 değişikliği yok; kimlik tespiti tutarları iki katına çıktı, m.5, 16, 24, 24/A, 38) | Dayanan kural yok. Ödemenin kayıt kuralı yalnız kimlik tespiti belgelerinin saklama süresini (Yönetmelik m.46) söyler; kimlik tespiti (5549 m.3), şüpheli işlem bildirimi (m.4), bilgi verme (m.7) ve muhafaza (m.8) yazılı değil. Yükümlüler finans kuruluşlarıyla sınırlı değildir: ör. taşınmaz, nakil vasıtası ve mücevher ticareti yapanlar, bu ticarete aracılık edenler (m.2/1-d); kripto varlık hizmet sağlayıcısı (Yönetmelik m.4/1-ü); yalnız satıcılarıyla yaptığı işlemler için, yıllık net işlem hacmi on milyar lirayı aşan pazaryeri (m.4/1-y; 39927 m.4/1-f) |
| B44 | Bankacılık | Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (`tr://yonetmelik/34360`) | Bir taslak kural. Kurul yetkisi kuralı sistemlerin, yedeklerin ve bulutun yerini (m.25, 29/11) söyler; dış hizmet sözleşmesinin içeriği (m.29/2), bilgi güvenliği, siber olayın Sektörel SOME'ye ve müşteriye bildirilmesi (m.18/5) ve elektronik bankacılık yazılı değil |
| B45 | Bankacılık | Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (`tr://yonetmelik/39171`) | Dayanan kural yok. Müşteri sırrı kuralı neyin sır sayıldığını, talep ve talimatın biçimini ve paylaşımın koşullarını söyler; bankanın bilgi paylaşım komitesi (m.7) yazılı değil |
| B46 | Bankacılık | Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (`tr://yonetmelik/15481`) | Dayanan kural yok. Destek hizmeti kuralı hizmet verenin niteliğini, alt yükleniciyi ve alınamayacak hizmetleri söyler; sözleşmenin unsurları (m.7) yazılı değil |
| B47 | Kamu ve siber güvenlik | 2019/12 sayılı Cumhurbaşkanlığı Genelgesi; Siber Güvenlik Başkanlığının düzenlemeleri | Genelge kuralı taslak; öbürleri için kural yok |
| B48 | İnternet | İnternet Ortamında Yapılan Yayınların Düzenlenmesine Dair Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/11746`). Yer sağlayıcının kaydı için altı ay yazar (m.7/1-c); Kanundaki en az bir yıl geçerlidir (5651 m.5/3) | Dayanan kural yok. Yer sağlayıcı kuralı kaydın bütünlüğünün nasıl sağlanacağını söyler; saklama süresinin Kanundaki sınırları ve bildirimde bulunmamanın cezası (5651 m.5/3, 5/6) da orada yazılı. Sitedeki tanıtıcı bilgilerin yeri ve listesi (m.5) yazılı değil |
| B49 | İnternet | Telekomünikasyon Kurumu Tarafından Erişim Sağlayıcılara ve Yer Sağlayıcılara Faaliyet Belgesi Verilmesine İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/11679`). Yer sağlayıcının kaydı için altı ay yazar (m.16/1-c); Kanundaki en az bir yıl geçerlidir (5651 m.5/3) | Dayanan kural yok. Erişim sağlayıcı kuralı bir yıllık saklama süresini ve kaydın bütünlüğünü (m.15) söyler; yer sağlayıcılık bildiriminin usulü ve zamanı (m.9), faaliyet belgesi, yenilenmesi ve değişiklik bildirimi (m.4, 12, 17) yazılı değil |
| B50 | İnternet | İnternet Toplu Kullanım Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/23501`) | Kural yok (§2, B15) |
| B51 | KVKK | Çerezler ve benzeri izleme araçları; 6698'de ayrı hüküm yoktur | Kural yok. Çerezle toplanan bilgi kişisel veriyse KVKK kuralları ona da uygulanır; çereze özgü ölçütler (hangi çerez rıza ister, rıza nasıl alınır) değerlendirilmedi |
| B52 | KVKK | Çocuk kullanıcının rızası; 6698'de ayrı hüküm yoktur, küçüğün kişiye sıkı sıkıya bağlı haklarını kullanması 4721 m.16'dadır | Kural yok: rızanın kimden alınacağı ve yaşın nasıl doğrulanacağı değerlendirilmedi. Sosyal ağın yaş sınırı B18'dedir |
| B54 | Vergi ve ticaret | e-Fatura, e-defter ve taranmış belgeye ilişkin Bakanlık düzenlemeleri (213 mükerrer m.242 ve 257; `tr://kanun/213/mukerrer-m242`) | Okunmadı. Vergi ve ticari saklama kuralları süreyi ve genel koşulu söyler; elektronik fatura ve defterin biçimi ile saklanma usulü, taranmış belgenin aslın yerine geçip geçmediği değerlendirilmedi |

## 4. Profilde yeri olup hiçbir kuralın kullanmadığı alanlar

Bu alanlar doldurulduğunda yanıt onları `kapsam_disi` listesinde adıyla söyler. İkisini (`cocuk_kullanici`, `siber_guvenlik_urun_hizmeti_sunma`) yalnız iş kartının boşluk satırları sorar. Alanın profilde bulunması, konunun değerlendirildiği anlamına gelmez:

- `cocuk_kullanici`: hizmet 18 yaşından küçüklere yönelikse, onların kullandığı biliniyorsa ya da kullanması bekleniyorsa `true` yazılır; yaş sorulmuyor diye `false` yazılmaz. Çocuğun rızası (B52) ve çocuklara yönelik hizmet için kural yoktur.
- `kullanici_ulkeleri`: başka ülkelerin hukuku (ör. GDPR) değerlendirilmez.
- `sunucu_ulkeleri`: aktarım kuralları `yurt_disi_aktarim` alanına bakar. Yurt dışı sunucu varken `yurt_disi_aktarim: false` yazılırsa yanıt çelişkiyi bildirir.
- `odeme_alma`: ödeme almak, ödeme hizmeti sunmak değildir; ödeme kuralları `odeme_hizmeti_sunma` ve `elektronik_para_ihraci` alanlarına bakar.
- `calisan_sayisi`: VERBİS kayıt istisnasının ölçütüdür; istisna Kurul kararlarındadır (B30) ve kayıt kuralı taslaktır.
- `yillik_bilanco_tl`: VERBİS kayıt istisnasının öbür ölçütüdür; durumu `calisan_sayisi` ile aynıdır.
- `log_tutma`: trafik bilgisi kuralları `internet_hizmet_rolleri` alanına bakar.
- `dijital_icerik`: cayma hakkının dijital içerik ve hizmetteki istisnasını cayma kuralının metni söyler (Mesafeli Sözleşmeler Yönetmeliği m.15/1-ğ, h); ayrı kuralı yoktur.
- `aktarim_kurul_izni`: m.9/9 izni genel aktarım kuralının metninde anlatılır, ayrı kuralı yoktur.
- `siber_guvenlik_urun_hizmeti_sunma`: B10 ve B11'e bakın.

## 5. Bir boşluk kapatılırken

- Yeni kuralın yolu [`kurallar/README.md`](../kurallar/README.md) içindedir: dosya yazılır, `kural-dogrula` alıntıyı sınar, kuralı yazmayan bir ajan inceler, katalog derlenir.
- İkincil düzenleme bekleyen taslaklar için adımlar [`docs/uyum-bakim.md`](uyum-bakim.md) §3'tedir.
- Bu belge ve `kurallar/kart/bosluklar.yaml` **aynı değişiklikte** güncellenir. Numara ikisini bağlar: yeni satır sıradaki boş numarayı alır, kapanan satır ikisinden de silinir ve numarası yeniden kullanılmaz.
- `gateway/test/uyum/kapsam-belgesi.test.ts` §1'deki tabloyu ve §4'teki listeyi derlenmiş katalogla, §2 ve §3'teki numaraları `bosluklar.yaml` ile karşılaştırır. Satırların metnini sınamaz: konu daralınca iki yerde de elle değiştirilir.
- Boşluk satırı `adres` taşıyorsa o maddeye dayanan ilk kural satırı kapatır: derleyici, satır silinene ya da kalan konuya daraltılana kadar durur.

## 6. `isletme_turu` alanının değerleri

Alan projenin sahibini sorar: yazılımı geliştireni ya da müşterileri değil. Fatura, defter ve ticari belge saklama kuralları ona bakar.

| Değer | Kim yazar |
|---|---|
| `sirket` | Şirket ve kooperatif (6102 m.124/1). Ticari işletme işleten dernek ve vakıf ile ticari şekilde işletilmek üzere kurulmuş kamu kuruluşu (ör. kamu iktisadi teşebbüsü) da bunu yazar (m.16/1) |
| `tacir_sahis` | Ticari işletmesi olan, yani esnaf sınırını aşan gelir hedefleyen gerçek kişi (6102 m.11/1, 12). Ör. internet mağazası işleten, yazılım ya da abonelik satan kişi; hastane işleten hekim |
| `esnaf_serbest_meslek` | Esnaf (6102 m.15; vergiden muaf olan ve evinde ürettiğini internetten satan da), emeğini satan serbest meslek sahibi (ör. hekim, avukat, sipariş üzerine çalışan yazılımcı) ve çiftçi. Bunlardan ticari işletme işleten `tacir_sahis` yazar |
| `yok` | İşletmesi olmayan, geçmişte de olmamış ve kurmayacak olan kişi ya da proje (ör. gelir getirmeyen kişisel site, iktisadi işletmesi olmayan dernek) |
| `bilinmiyor` | Kamu kurumu, Türkiye'de şubesi ve iş yeri olmayan yabancı şirket ve emin olunmayan her durum. Alan hiç yazılmamış gibi işler: ona bakan kurallar koşullu döner |

- Kamu yararına çalışan dernek ile gelirinin yarısından fazlasını kamu görevi niteliğindeki işlere harcayan vakıf, ticari işletme işletse de tacir sayılmaz (6102 m.16/2): `bilinmiyor` yazar.
- Esnaf ile tacirin sınırını Cumhurbaşkanı kararı belirler (6102 m.11/2, 15). Hangi tarafta olduğunu bilmeyen `bilinmiyor` yazar; `yok` yazmaz.
- `yok` yazılırsa üç saklama kuralı da dönmez. İşletmesi olan proje bunu yazarsa yükümlülük yanıtta görünmez.
- İşletme kapandıysa kapanmadan önceki, kurulacaksa kurulacak türü yazın; `yok` yazmayın. Ticareti bırakan kişi ve ölen tacirin mirasçıları saklamaya devam eder (6102 m.82/8).
- Dernek ya da vakfın sürekli satış ya da hizmet işi, kâr amacı olmasa da iktisadi işletmedir (5520 m.2/5–6) ve kurumlar vergisinden muaf değilse defter tutar (213 m.172/4, 173/3-b). Bu iş ticari işletme sayılmıyorsa ya da sayılıp sayılmadığı bilinmiyorsa `bilinmiyor` yazar. Vergiden muaf olan da `yok` yazmaz: başka bir vergi için defter tutması gerekebilir (213 m.173 son fıkra).
- İktisadi işletmesi olmayan derneğin alındı ve harcama belgelerinin süresi 5253 m.11'dedir (beş yıl); katalogda kuralı yoktur.
- Kazancı vergiden istisna olan içerik üreticisi ve mobil uygulama geliştiren (193 mükerrer m.20/B) `bilinmiyor` yazar: o madde defter tutmaktan söz etmez.
- Adi ortaklık kendisi tacir değildir, ortakları tacirdir (6102 m.12/1, 124/1): ticari işletme işletiyorsa `tacir_sahis`, esnaf, çiftçi ya da serbest meslek ortaklığıysa `esnaf_serbest_meslek`, ortaklarından biri şirketse `sirket` yazar; `yok` yazmaz.
