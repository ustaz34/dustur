# Yayın notları ve bilinen sınırlamalar

Durum tarihi: 2026-12-29. Bu belge, depoyu ilk kez yayımlayan ya da kuran kişinin **bilmesi gerekenleri** toplar: neyin canlıda olduğu, neyin hazır olmadığı, neyin ölçülmediği ve hangi kararların kullanıcıda beklediği. Kurulum adımları `docs/kurulum.md`'dedir; bu belge onu tamamlar, yerine geçmez. Buradaki «canlı» sözü ana kurulumu anlatır: sizin arşiviniz boş başlar.

> Kısa özet: kapı ve içe aktarma Worker'ı **22 Aralık 2026'dan beri canlıdadır**, ama bu **bir ön sürümdür**. Zero Trust'sız geçici yolla yayımlanmıştır (`docs/kurulum.md`, §A.10): yalnız geliştirme anahtarını taşıyan bağlanır.
> Bu sürümde kırk sekiz kaynak etkindir: `aym`, `bedesten`, `kvkk`, `resmi_gazete`, yönetmelik ve tebliğ metni ile yedek için `mevzuat_gov`; yeni olarak `reklam`, `rekabet`, `spk` (§2.1), on kurum (§2.2), üçüncü gruptan yirmi dört kaynak (§2.3), AİHM, BTK, Merkez Bankası, Sayıştay (§2.12), BDDK (§2.14) ve TÜFE (§2.15). `yargitay` kapalıdır. Reklam Kurulu, Uyuşmazlık Mahkemesi ve Barolar Birliği kararlarının metni 25 Aralık 2026'da kapatılmıştı; 26 Aralık'ta kişi verisini gizleyen yeni süzgeç kör sınavları geçince açıldı (§2.4). Canlı içtihat araması ve okuması bütün kullanıcılar için toplam dakikada ≈ 3 istekle sınırlıdır (§2). Arşivde 8,9 milyon karar ve 1.161 mevzuat metni yüklüdür (§3). Uyum kuralları hukukçu onaylı değildir (§4). `workers.dev` üzerinde ağ düzeyinde koruma yoktur (§1). Kullanıcıda bekleyen kararlar §9'dadır.
>
> Bu belge **depodaki sürümü** anlatır. Canlıdaki sürüm: `8afac9de` (1 Ocak 2027, 20:33); öncekinden (`aab77248`, 1 Ocak 2027, 19:19) **farkı:** kanun geçmişinde maddenin değişiklikten önceki metni de gelir (§2.19). 19:19 sürümünün ondan öncekinden (`26cd6b8e`, 1 Ocak 2027, 16:34) **farkı:** süre hesabı, yaz sonunda erken günü yazmanın güvenli olmadığı yeri söyler (§2.18). 16:34 sürümünün ondan öncekinden (`355c6dec`, 1 Ocak 2027, 14:35) **farkı:** arıza sorulmadan söylenir, belge metni her gün denenir, yanlış yazılan girdi yol gösterir (§2.17). 14:35 sürümünün ondan öncekinden (`d913118b`, 29 Aralık 2026, 13:18) **farkı:** TÜFE'de daha açıklanmamış ay sorulunca «sonuç yok» ve açıklanacağı zaman yazılır (§2.16). 13:18 sürümünün ondan öncekinden (`8144455d`, 29 Aralık 2026, 10:11) **farkı:** TÜFE ve kira artış oranı eklendi, Merkez Bankası ve BDDK araması iyileşti, uzun yanıtlar kesilmiyor (§2.15). 10:11 sürümünün ondan öncekinden (`a81ecc53`, 29 Aralık 2026, 09:21) **farkı:** BDDK düzenlemeleri ve Kurul kararları eklendi (§2.14). 09:21 sürümünün ondan öncekinden (`3f372295`, 29 Aralık 2026, 06:31) **farkı:** yalnız başka kanunları değiştiren kanun Resmî Gazete'den açılır ve değişen maddede geçiş hükmünün yeri söylenir; kurul aramaları kısa sözle daha isabetli yeniden dener (§2.13). 06:31 sürümünün ondan öncekinden (`4a2bf548`, 29 Aralık 2026, 03:52) **farkı:** AİHM, BTK, Merkez Bankası ve Sayıştay eklendi; Resmî Gazete'nin taranmış sayfası resim olarak gelir, ekleri açılır; karar araması konuya uyan kurulu söyler (§2.12). 03:52 sürümünün ondan öncekinden (`652909c6`, 29 Aralık 2026, 01:54) **farkı:** uzun metin sessizce kesilmez, sayfa sayfa gelir; ileride yürürlüğe girecek değişiklik söylenir; künye denetimi denetlemediği kurul ve AİHM kararını sayar; kurumlar konusuyla anlatılır (§2.11). 01:54 sürümünün ondan öncekinden (`26d17c22`, 28 Aralık 2026, 22:46) **farkı:** idari para cezasının yıllık tutarı hesaplanır, künye denetimi yazıyla yazılan fıkrayı, yönetmelik ve tebliğ maddesini de denetler ve hükmün metnini verir, yönetmelik ve tebliğde son değişiklikten bu yana Resmî Gazete'ye bakılıp bakılmadığı söylenir (§2.10). 22:46 sürümünün ondan öncekinden (`73d399f4`, 28 Aralık 2026, 19:32) **farkı:** KVKK'nın ilk çağrısı kendiliğinden yinelenir, notlar sıradaki adımı söyler (§2.9). 19:32 sürümünün ondan öncekinden (`1daf3bcc`, 28 Aralık 2026, 18:10) **farkı:** ajan sunucuyu «Düstur» adıyla tanır, Resmî Gazete metnini araçla okur, Uyuşmazlık araması daha uzun bekler, metin içi aramada istenen tebliğ başta durur (§2.8). 18:10 sürümünün ondan öncekinden (`6c467e33`, 28 Aralık 2026, 04:29) **farkı:** bilinen eksikler kapandı, on bir uyum kuralı eklendi ya da yenilendi (§2.8). 04:29 sürümünün ondan öncekinden (`2149af0f`, 28 Aralık 2026, 00:08) **farkı:** yönetmelik ve tebliğ güncel metinden okunur, fıkra ve bent doğrulanır, dört uyum kuralı yenilendi (§2.7). 00:08 sürümünün ondan öncekinden (`9b76ba97`, 27 Aralık 2026, 23:53) **farkı:** hukuka değen kod yazan ajana, programın mevzuat takibine kayıtlı olup olmadığına bakması hatırlatılır (§2.6). 23:53 sürümünün ondan öncekinden (`3fa32819`, 27 Aralık 2026, 22:33) **farkı:** ajan projeyi kendisi inceleyip abone olur, proje kaldırılabilir, kurulum tek komuttur (§2.6, «Etkileşimli bağlama»). 22:33 sürümünün ondan öncekinden (`c58c288c`, 27 Aralık 2026, 20:00) **farkı:** proje aboneliği (`proje_takip`, §2.6). 27 Aralık 20:00 sürümünün ondan öncekinden (`d7cf6bc4`, 27 Aralık 2026, 12:15) farkları aşağıda ayrı bir listededir. 12:15 sürümünün ondan öncekinden (`76e96493`, 27 Aralık 2026, 07:30) **farkı:** `hesapla` üç süre daha sayar: işe iade için arabulucuya başvuru, işe iade davası, tüketici hakem heyeti kararına itiraz (§2). 07:30 sürümünün ondan öncekinden (`9c89572b`, 27 Aralık 2026, 06:16) **farkları:** metni 404 veren kararın sebebi doğru yazılır ve yeniden deneme önerilir, KVKK aramasına karar numarası yazana doğru yol söylenir, takip listesinde okunamayan kayıt ihtiyat işareti taşır (§2.5). 06:16 sürümünün ondan öncekinden (`5af64d35`, 26 Aralık 2026, 22:21) **farkları:** SPK bülteninin metni, kaynak kesintisine dayanıklılık, kanun geçmişinin eksikleri (§2.5). 22:21 sürümünün ondan öncekinden (`76294c32`, 26 Aralık 2026, 19:40) **farkı:** TİHEK kararının metni bölümleriyle okunur (`kurum_karari_getir`, §2.4); kişi verisi ve tanınmayan her söz `[…]` olur, bu yüzden ara gerekçedeki bir cümlenin olumsuz eylemi gizlenmiş olabilir: alıntıdan önce resmî bağlantıdan doğrulayın. 19:40 sürümünün ondan öncekinden (`445c535f`, 26 Aralık 2026, 16:02) **farkı:** AB mevzuatının İngilizce metni bölümüyle okunur (`resmi_veri`, `cellar`, §2.3); yaptırım işleminin kişi listeleri ve ABAD kararları verilmez. 16:02 sürümünün ondan öncekinden (`2abc7130`, 26 Aralık 2026, 15:26) **farkları:** Uyuşmazlık Mahkemesi ve Barolar Birliği kararlarının metni süzülerek açıldı, «izinsiz kopyalanması» uyarısı taşıyan kararın metni verilmez, eski düzen yürürlük çizelgesi `mevzuat_tarihce`de doğru okunur (§2.4). 15:26 sürümünün ondan öncekinden (`edbe3a71`, 26 Aralık 2026, 07:42) **farkları:** kanun geçmişi ve takibi, yetenekler, `nereden` seçimi, karşı görüş taramasının yeni ana listesi, Reklam Kurulu, Bursa ve Denizli metinleri (§2.4). 07:42 sürümünün ondan öncekinden (`1fa74636`, 26 Aralık 2026, 05:54) **farkları:** `karsi_tez_tara`da konunun kararın neresinde geçtiği (`konu_yeri`, §2) ve HCCH'nin üç sözleşmesinin taraf tablosu (§2.3). 05:54 sürümünün ondan öncekinden (`cce25033`, 25 Aralık 2026, 22:31) **farkları:** üçüncü gruptaki yirmi dört kaynak ve `resmi_veri` aracı (§2.3), Uyuşmazlık Mahkemesi'nin künyesi (§2.2), `kaynak_saglik`in kısa görünümü ve §2.3'ün sonundaki küçük düzeltmeler. 22:31 sürümünün ondan öncekinden (`6ad63363`, 25 Aralık 2026, 22:22) **farkı:** Uyuşmazlık Mahkemesi bütünüyle kapatıldı. 22:22 sürümünün ondan öncekinden (`2e0681be`, 25 Aralık 2026, 20:04) **farkları:** on yeni kurum (§2.2); Reklam Kurulu kararlarının metni kapatıldı, künye ve resmî bağlantı kaldı; Rekabet Kurulu'nda çok sözcüklü konu önce tam ifade olarak aranır (§2.1). 20:04 sürümünün ondan öncekinden (`01d56903`, 25 Aralık 2026, 13:38) **farkları:** üç yeni kurum (`reklam`, `rekabet`, `spk`; §2.1); `karsi_tez_tara`da ilk sorunun Danıştay arşivinin sınır gününü hazır kayıttan okuması ve üç küçük ek. 13:38 sürümünün ondan öncekinden (`3882687d`, 25 Aralık 2026, 09:00) **farkı:** `karsi_tez_tara`da konu süzgeci, Danıştay arşivinin sınır günü ve konudaki mahkeme adları (§2).
>
### 2.19 Maddenin değişiklikten önceki metni (1 Ocak 2027)

Sürüm 2.17. `mevzuat_tarihce`de madde sorulunca, elde varsa maddenin o değişiklikten hemen önceki bütün metni de gelir: `degisiklikler[].onceki_madde_metni`. `eski_metin` ayrıdır: o yalnız dipnotun tırnak içinde verdiği sözdür.

**Kapsam.** 165 kanunun maddelerinde 1.298 değişiklik; her kanun ve her değişiklik yoktur. Kaynağın sürümleri Mayıs 2015'te biter. Sonraki bir değişiklik için metin, ancak madde arada başka değişiklik görmemişse verilir. 213, 193, 2004, 5846, 6098, 6183, 6502, 6563, 6698 ve 7201 sayılı kanunlar kapsamda değildir. Metin yoksa alan hiç çıkmaz; bu, maddenin değişmediği anlamına gelmez. Metin kayıtta bir kez yazılır ve o kaydın bütün değişiklikleri için geçerlidir; yanıta sığmayan çok uzun metin kısaltılır ve kısaltıldığı yazılır.

**Resmî metin değildir.** Kaynak açık bir derlemedir (`lexifina/turkey-law`, kanun metinleri); yanıt bunu ve derleme gününü yazar. Yayından önce, denemelerde kullanılmamış kırk örneğin başı ve sonu okundu: yanlış döneme ait metin çıkmadı. Dipnot işaretleri ve tablo düzeni bozulmuş olabilir. Dosyada kullanılacak metin, Resmî Gazete'den doğrulanır.

**Kendi sunucusunu kuran.** Metinler depoda yoktur, sunucunun R2 kovasında durur (`onceki-metin/v1/<kanun no>.json`). Dosya yoksa araç eskisi gibi çalışır, yalnız bu alan gelmez.

### 2.18 Süre hesabı bütün günlerle sınandı (1 Ocak 2027)

Sürüm 2.16. `hesapla`nın on dokuz süresi, bayram listesi olan yılların her günü (kuralın geçerli olduğu ilk günden 30 Eylül 2028'e dek) ve bütün koşullarıyla hesaplatılıp kuralların ayrı yazılmış ikinci hâliyle karşılaştırıldı; fark çıkmadı. Uzunluğu, rejimi ve koşulları başka bir süreninkiyle aynı olan beş süre yalnız 2026 ve 2027'nin günleriyle soruldu. Sınav, bilerek bozulan yedi kuralın ve bilerek yanlış yazılan iddiaların hepsini yakalar (`gateway/test/hesap/butun-gunler.test.ts`). İki yazımı da aynı kişi yaptı: kanunu ikisinde de aynı biçimde yanlış anlamışsak bu sınav görmez.

**Erken günü yazmak her zaman güvenli değildir.** Sınav bir tuzağı gösterdi: mahkemenin çalışmaya ara verdiği bilinirken (`tatilde_gorulur: hayir`) 2 Temmuz 2026'da başlayan altmış günlük dava süresi 31 Ağustos'a rastlar ve 7 Eylül'e uzar, 3 Temmuz'da başlayan ise 1 Eylül'de biter. Tebliğ gününden emin olmayıp erken günü yazan, geç tarih alır. Yakındaki (on beş gün içindeki; kapıya yapıştırılan tebligatta tebliğ o kadar sonra yapılmış sayılabilir, 7201 m.20) bir başlangıç böyle bir gün veriyorsa yanıt artık o günü yazar; karşı tarafı bekleyen için ters yönü de yazılır.

### 2.17 Sağlamlık: bozulan kendini söyler (1 Ocak 2027)

Sürüm 2.15. Sunucuyu altı ayrı gözle (güvenlik, işletme, doğruluk, ajanın gördüğü, protokol, dayanıklılık) yeniden denetledik; kritik kusur çıkmadı, aşağıdakiler düzeltildi.

**Arıza sormadan söylenir.** Kaynak art arda iki gün açılmazsa, bir gece işi düşerse, kota dolarsa ya da bir bakım günü yaklaşırsa bağlanan ajan bunu oturumun başında tek satırda görür; `kaynak_saglik` da aynı satırlarla başlar. GitHub işi bağlı projede ayrıca bir kayıt açılır: yeni arıza yorum olarak düşer, düzelince kayıt kapanır. Tek günlük kesinti yazılmaz; dolan kota, boş arşiv, iki gündür bitmeyen gece işi ve aynı gün on ya da daha çok kaynağın birden düşmesi ise beklemeden yazılır; yedi günde üç ayrı kesinti «sık sık çalışmıyor» diye yazılır. Arıza anında yapılacaklar: [`ariza.md`](ariza.md).

**Belge metni de her gün denenir.** Günlük deneme şimdiye dek yalnız listeye bakıyordu. Artık metin veren kaynaklardan sırayla bir belge açılır ve metnin gerçekten geldiğine bakılır. Açılmayan kaynak arıza sayılır; sekiz günü aşan süredir denenemeyen kaynağın adı `kaynak_saglik`te yazar.

**Yanlış yazılan girdi yol gösterir.** Alan adı, tarih, kanun kısaltması ya da liste yanlış biçimdeyse yanıt doğrusunu yazar. Anlamı tek olan yazım (tek öğeli liste yerine düz metin gibi) kabul edilir; iki anlama gelebilen çevrilmez, sorulur. `kurum_karari_ara`da hiç tanınmayan kurum adı artık «kaynağa erişilemedi» değil, bağlı kurumların adlarını yazan girdi hatasıdır. Sonuç veren hiçbir girdi reddedilmez; tek istisna, aboneliğin `konular` ya da `kurullar` listesinde tek satıra `;` ile yazılmış birkaç söz: çoğu kez hiçbir başlıkla eşleşmiyor, abonelik sessiz kalıyordu; artık ayrı yazılması istenir.

**Yanıtsız kalan istek yoktur.** Bağlantı yarıda koparsa bekleyen isteğe hata döner. `mevzuat_takip` ve değiştiren kanun yolu, depolama yanıt vermezse süresinde «okunamadı» ya da «yazıldı mı bilinmiyor» der. `kunye_dogrula` süresinde yanıt vermeyen kaynağı adıyla yazar, sürenin mi yoksa sayı sınırının mı dolduğunu ayırır. Kapının kendi iç hatası, kaynak bozulmuş gibi okunmaz.

**Eksik bilgi susulmaz.**

- `karar_ara`nın `metin` alanına karar atfı yazılırsa not doğru yolu gösterir. Sözün tamamı düzgün bir atıfsa hazır çağrı da verilir; içinde başka söz varsa yalnız hangi alana ne yazılacağı söylenir, çünkü yanlış numarayla hazır çağrı hiç not vermemekten kötüdür.
- `kunye_dogrula`, aralık yazılan atıfta («m. 18-21») arada kalan maddelerin denetlenmediğini söyler.
- `uyum_kontrol`, tüketiciye satış yapan ama e-ticaret işaretlenmemiş profilde, telefon gibi uzaktan satışta da 6502 m.48'in uygulandığını ve bu kuralların dönmediğini yazar.

**Öbürleri.** SPK'nın listesinde yılı yanlış yazılan bülten (2026/93, sitede «206/93») dosyasının adından tanınır, aramada eksik kalmaz. `kaynak_saglik` metin parçalarını her soruda yeniden saymaz, gece sayımını okur. Ekranda görünmeyen gizli karakterler kaynaktan gelen metinlerden daha geniş bir listeyle atılır. Yayından sonra koşulan kısa deneme (`node tools/yayin/duman.mjs`) ve yerel yapılandırmanın zamanlanmış işleri de karşılaştıran denetimi eklendi.

**Bağlı projeler.** GitHub kaydının açılması için `tools/proje-takip/mevzuat-takip.mjs`in yeni hâli gerekir: `bagla.mjs kur --uzerine-yaz --adres <hedef_kitle> --evet` (`hedef_kitle`yi `proje_takip`in `depo_ekle` işlemi verir), ardından değişen dosyalar ana dala alınır. Koşulmazsa eskisi çalışmayı sürdürür, yalnız arıza kaydı açılmaz. Kendi sunucusunu kuran, bildirim Worker'ını da yeniden yayımlar.

> **27 Aralık 20:00 sürümünün farkları.** Ortak ilke: «baktım, yok» ile «bakamadım» ayrı söylenir.
>
> - `kaynak_saglik`: duran gece işini, geri kalan Resmî Gazete takibini ve bitmeyen arka plan işini de gösterir. Yayından sonraki ilk iki günde `takip_geride` uyarısı ile «koştuğu bilinmeyen iş» notu olağandır.
> - `mevzuat_ara`, `mevzuat_takip`: metni henüz okunamamış yeni kanun kuyruktayken ve takip 3 günden çok gerideyken uyarır; adıyla aranan kanun gelmeyip başka kanun geldiyse bunu söyler.
> - Gece takibi: torba kanunun değiştirdiği bütün kanunları, KHK ve Cumhurbaşkanlığı kararnamelerini izler; okunamayan günü bir sonraki gece yeniden dener.
> - `karar_ara`, `kunye_dogrula`: arşive ya da kaynağa bakılamadıysa kesin olumsuz hüküm verilmez; kaynağın okunamayan satırı «künye uyuşmuyor» sayılmaz.
> - `karar_getir`: `sorgu` ile gelen paragrafın karşı oydan geldiği iki ayrı kanıtla anlaşılıyorsa paragraf `[karşı oy]` diye işaretlenir; tek kanıt varsa yalnız not düşer.
> - `hesapla`: dayandığı madde değişmiş ya da okunamamışsa bunu söyler, gerekiyorsa tarih vermez. Kapıyı 13 Haziran 2027'den önce güncelleyin; sonrasında `hesapla` tarih vermez.
> - Resmî Gazete: uzun kalemin metni `sonraki_bolum` adresleriyle bölüm bölüm okunur; fihristte tanınmayan bağlantı varsa gün eksik okunmuş sayılır.
> - Kurum listeleri: okunamayan satır sessizce atlanmaz; günlük deneme daha çok işlemi sınar.
> - Güvenlik: istemci kaydı ve belirteç ucunun gövdesi 16 KiB ile sınırlıdır, fazlası 413 alır; kaynaktan ve arşivden okunan metinlerden ekranda görünmeyen etiket ve yön karakterleri atılır; yönergenin ilk kuralı kaynaktan gelen metnin alıntı olduğudur.
> - **Geri dönüş:** bu sürümden öncekine dönecekseniz önce `is_durumu` tablosundaki `takip:hatalar` satırını saklayın; eski sürüm yeni alanları atar.
>
> **Depoda olup canlıda henüz olmayanlar:** yok (yalnız belgeler). Kendi `wrangler.yerel.jsonc`nizi önceden kurduysanız ona yeni `rules` desenini ve `alias` satırını ekleyin; `npm run yapilandirma-esitligi` eksiği söyler.
>
> - `mevzuat_tarihce`, `mevzuat_takip` ve yetenekler (§2.4).
> - `karsi_tez_tara` (yeni araç; ana listesi yalnız konusu mahkeme gerekçesinde geçen kararları gösterir, §2.4): sonucu farklı kararları yan yana getirir; maddenin istisnalarını, en yeni canlı kararları ve makale künyelerini ekler.
> - Kaynaklar: Resmî Gazete araması ve mevzuat değişikliklerinin gece takibi; yedek olarak mevzuat.gov.tr (§2).
> - `mevzuat_ara`: konuyla kanun maddesi araması, 1960 öncesi kanunlarda da; konunun kanunun adıyla birlikte yazılabilmesi; konuyu kenar başlığında taşıyan maddenin ve kanunun öne gelmesi; anlam dizinine henüz girmemiş kanunun geriye düşmemesi; kısa ad, numara ve konunun birlikte yazılabilmesi; kanunun eski hâli ile yürürlüktekinin ayrılması; kısaltmayla anılan ikinci kanunun da gelmesi; KTK, PVSK, MÖHUK ve ÖTVK kısaltmaları.
> - `mevzuat_getir`: `depth` yazılmadan istenen metnin ilk çağrıda gelmesi (**davranış değişikliği**, §2); kanunun içinde, cetvel ve tarifesiyle birlikte konu araması; bölümleri madde aralığıyla gösteren içindekiler; cetvel adının ve noktasız cümlenin kenar başlığı sayılmaması.
> - `karar_getir`: `sorgu` yazılınca ilgili paragrafların gelmesi (**davranış değişikliği**, §2); kararın andığı maddelerde sonraki değişiklik notlarının aranması (`dayanak_durumu`, §2).
> - `karar_ara`: konunun önce tam ifade olarak aranması; «emsal karar» gibi sözlerin ve daire adının ayıklanması; `İ`siz büyük harfli sorgunun doğru okunması.
> - `kurum_karari_ara`: sonuç çıkmayınca kısa sözle yeniden arama; sonuçların konuya göre sıralanması.
> - `kunye_dogrula`: sözleşme maddelerinin kanun sanılmaması; yazıyla yazılan madde sırasının okunması; esası yanlış yazılan atıfta olası kararların gösterilmesi.
> - Arşiv: 1960 öncesinin 179 kanunu; anlam dizininin kendiliğinden dolması, yazma sınırına takılan belgenin yeniden gömülmeden yazılması; maddenin kenar başlığıyla aranması; sözcüklerin yan yana geçtiği sonucun öne gelmesi; gece payının önce mevzuata gitmesi; `alinma_zamani`nın metnin gününü göstermesi.
> - Bağlanan ajana verilen yönerge (§1).
>
> 22 Aralık 2026 sabahı yayımlanan sürüm aşağıda «ilk sürüm» diye anılır; ondan sonra değişenler §2'nin sonundadır.

## 1. Barındırma ve erişim

- **`workers.dev` üzerinde WAF ve hız sınırlama kuralı tanımlanamaz.** Bu kurallar bir alan adı (zone) gerektirir (`docs/kurulum.md`, §A.7, §A.10, §A.11). Kodda yalnız `/oauth/register` ve `/oauth/token` için IP başına, **yaklaşık** (konum başına sayaçlı, Cloudflare `ratelimits` bağlamasıyla) bir hız sınırı vardır; aşıldığında 429 döner; canlıdaki ölçüsü `docs/kurulum.md`, §A.7'dedir. IPv6 istemcileri `/64` öneki başına sayılır. `/mcp` uç noktasında kodda hız sınırı **yoktur**: kimlik doğrulamanın arkasındadır. Bu koruma kaba kuvvet ve taşkın saldırılarına karşı sınırlı bir önlemdir; gerçek bir DoS koruması değildir. Ürünleşmede alan adı + WAF hız sınırı gerekir (§A.11).
- **Geliştirme anahtarı modu geçicidir; canlı kapı bugün bu moddadır.** `ORTAM=gelistirme` iken tek, ortak bir anahtar geçer; süre sonu ve iptal yoktur. Yalnız Zero Trust kurulana kadarki kısa bir geçiş için düşünülmüştür (§A.10). Ürün dışarıya açılmadan önce Access ile kuruluma (`docs/kurulum.md`, §A.7) geçilir.
- **OAuth, Access kurulana kadar kapalıdır.** Access ayarları eksikken `/authorize` ve istemci kaydı (`POST /oauth/register`) herkese 403 döner (`docs/kurulum.md`, §A.7).
- **Kapı, bağlanan ajana kısa bir yönerge verir** (MCP `initialize` yanıtındaki `instructions`): hangi iş için hangi aracın nasıl çağrılacağı, örnekleriyle. Claude Code gibi istemciler onu oturumun başında, araç açıklamaları okunmadan gösterir. Metni `gateway/src/yonerge.ts`dedir; kendi kurulumunuzda bir aracı değiştirirseniz oradaki cümlesini de değiştirin.
- **Workers günlükleri (observability) bilinçli olarak kapalıdır.** Kapı, sorgu metni ve kişi verisi içerebilecek bir günlük kalıcılığı kurmaz; köprü yapılandırmasında da açıkça kapalıdır. Canlı hata ayıklama `wrangler tail` ile yapılır. Kalıcı günlük tutmak bir **kullanıcı kararıdır** ve alınırsa sorgu metni, kişi adı ve belirteçlerin günlüğe yazılmadığı yeniden doğrulanmalıdır (`docs/kurulum.md`, §B).
- **Maliyet tavanı sınırlıdır.** Kod tavanları (vektör sayısı, aylık gömülen parça sayısı, D1 yazma, D1 okuma, vektör sorgusu, R2 bayt) yalnız kendi sayaçlarını sınırlar. R2 işlemleri, Queues, Workers AI harcaması (parça **sayısı** sınırlıdır, fiyatı değil), Container süresi ve Workers Paid taban ücreti tavanın **dışındadır** (`docs/kurulum.md`, §D.1, «Tavan dışı kalemler»). Hesap panelinde ayrıca kullanım uyarısı kurulmalıdır.

## 2. Kaynaklar: hangileri etkin

Kaynak durumu `sources/*.yaml` manifestlerindendir; `kaynak_saglik` aracı kısa özet verir, `kaynak="hepsi"` ile her birini `aktif_degil`, `saglikli`, `bozuk` vb. olarak bildirir.

| Kaynak | Durum | Etki |
|---|---|---|
| `aym` (Anayasa Mahkemesi) | **aktif** | Karar arama ve getirme çalışır. |
| `bedesten` (yargı kararları ve mevzuat) | **aktif** | Karar ve mevzuat arama/getirme bu kaynaktan gelir. Arama, karar metni ve kanun maddesi canlıda görüldü (2026-12-22). Metin servisi düşerse arşivdeki belgeler okunur; mevzuat metninde önce mevzuat.gov.tr denenir. Karar metninin yedeği (`yargitay`) kapalıdır. **Günlük kanarya yalnız aramayı sınar**: `kaynak_saglik` metin servisinin düştüğünü göstermez, getirme çağrısı `kaynak_erisilemedi` ile söyler. |
| `kvkk` (KVKK Kurul kararları) | **aktif**, TLS köprüsüyle | Canlıda çalışıyor (2026-12-22: 351 karar). Köprüsüz kurulumda çağrı `ayristirma/kopru_yok` açık hatasını verir (düz `fetch`'e düşülmez, doğrulama gevşetilmez); günlük kanarya `bozuk` görünür. Köprü kurulumu: `docs/kurulum.md`, §A.12. Ham kopya tutulmaz (`ham_saklama: false`). |
| `mevzuat_gov` (mevzuat.gov.tr) | **aktif**: yönetmelik ve tebliğin metni, öbürlerinde yedek | `mevzuat_ara` ona yalnız ne Bedesten ne arşiv sonuç verdiyse, bir kez sorar (`tur` yazılmazsa yalnız kanunlarda). `mevzuat_getir` yönetmelik ve tebliği önce ondan okur (§2.7), öbür türleri yalnız Bedesten metni alınamazsa. Yazdığınız ifadenin bütünü aranır: konu araması burada çoğunlukla boş döner. 23 Aralık 2026'da kaydedilmiş gerçek yanıtla doğrulandı: `docs/olcum/2026-12-23-kaynak-acma.md`. Kanun dışındaki türler ölçülmedi. |
| `reklam` (Reklam Kurulu bültenleri) | **aktif**, yeni | Bültenin metni okunur; kişiye götüren sözler gizlenir (§2.1). 25 Aralık 2026 akşamı kapatılmıştı, 26 Aralık'ta yeni süzgeç kör sınavı geçince açıldı. |
| `rekabet` (Rekabet Kurulu kararları) | **aktif**, yeni | Gerekçeli kararlar aranır ve okunur (§2.1). |
| `spk` (SPK bültenleri) | **aktif**, yeni | Bültenin süzülmüş metni okunur: adlar gizlidir, kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez (§2.1). |
| `cigm`, `higm`, `bilirkisilik` (Adalet Bakanlığı genelgeleri) | **aktif**, yeni | Genelgeler başlıkta aranır; metni olan okunur, taranmış olanın yalnız künyesi ve resmî bağlantısı gelir (§2.2). |
| `arabuluculuk` (Arabuluculuk Asgari Ücret Tarifesi) | **aktif**, yeni | Tarifenin metni okunur; **ücret cetveli resimdir, metinde görünmez** (§2.2). |
| `hsk` (ilke kararları), `yuksekogretim` (YÖK usul ve esasları) | **aktif**, yeni | Başlıkta aranır, metni okunur; belgelerde numara ve tarih yazmaz (§2.2). |
| `csgb` (kamu toplu sözleşmeleri) | **aktif**, yeni | Yalnız künye ve resmî bağlantı (§2.2). |
| `rtuk` (Üst Kurul kararları), `tbb` (Barolar Birliği Disiplin Kurulu kararları) | **aktif**, yeni | Sitenin kendi aramasıyla aranır. `rtuk`ta yalnız künye, konu ve resmî bağlantı; `tbb`nin gerekçesi ve sonucu kişi adları gizlenerek okunur (§2.4). |
| `uyusmazlik` (Uyuşmazlık Mahkemesi kararları) | **aktif**, yeni | Yalnız istenince aranır: `karar_ara`, `mahkeme_duzeyi: ["uyusmazlik"]`. Özeti, olayı, gerekçesi ve sonucu kişi adları gizlenerek okunur (§2.4). |
| `kgk` (KGK duyuruları) | **aktif**, yeni | `kurum_karari_ara` ile. Bu yılın duyuruları başlıkta aranır, metni okunur; kurul kararları yok (§2.3). |
| `tihek` (TİHEK kararları), `bedk` (BEDK karar kitabı) | **aktif**, yeni | `kurum_karari_ara` ile. `tihek` kararının metni kişi adları gizlenerek okunur (§2.4); `bedk`de yalnız künye ve resmî bağlantı (§2.3). |
| `sanliurfavalilik`, `mersinvalilik`, `giresunvalilik` (valilik genel emirleri) | **aktif**, yeni | `kurum_karari_ara` ile. Metin yalnız Şanlıurfa'da; öbür ikisinde belge `robots.txt` ile kapalı (§2.3). |
| `kayseribelediye`, `gaziantepbelediye`, `bursabelediye`, `denizlibelediye` (büyükşehir belediyelerinin yönetmelikleri) | **aktif**, yeni | `kurum_karari_ara` ile, başlıkta. Metin dördünde de verilir; damgalı ya da bir sayfası resim olan belgede yalnız künye (§2.3). |
| `tufe` (TÜFE oranları) | **aktif**, yeni | `resmi_veri` ile. Yıllık ve aylık değişim Merkez Bankası'nın tablosundan; on iki aylık ortalama hesaplanır (§2.15). |
| `ab_baskanligi` (Türkiye–AB ortaklık belgeleri) | **aktif**, yeni | `resmi_veri` ile. Başlıkta ve numarada aranır, metni okunur (§2.3). |
| `hcch` (Lahey sözleşmelerinin tarafları) | **aktif**, yeni | `resmi_veri` ile. Yalnız dokuz sözleşmenin taraf tablosu; ticari amaçla kullanılamaz (§2.3). |
| `untc` (BM insan hakları sözleşmelerinin tarafları) | **aktif**, yeni | `resmi_veri` ile. Yalnız sorulan devletin satırı; ticari amaçla kullanılamaz, yeniden dağıtılamaz (§2.3). |
| `izmir_acik_veri` (İzmir'in veri kümeleri) | **aktif**, yeni | `resmi_veri` ile. Yalnız kümenin kısa adında aranır; dosyaların içeriği okunmaz (§2.3). |
| `ankara_meclis` (Ankara Büyükşehir meclis kararları) | **aktif**, yeni | `resmi_veri` ile, sayfa sayfa. Özet verilmez: gün, karar numarası ve resmî bağlantı; konuya göre arama yok (§2.3). |
| `disisleri_arsiv` (kurucu antlaşmalar), `cte_istatistik` (cezaevi istatistikleri), `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam` (mahkeme faaliyet raporları) | **aktif**, yeni | `resmi_veri` ile. Yalnız künye ve resmî bağlantı (§2.3). |
| `tbmm` (TBMM Kütüphanesi'nin açık arşivi) | **aktif**, yeni | `resmi_veri` ile, sorguyla. Yalnız künye ve resmî bağlantı; kanun teklifi ve gerekçe yok (§2.3). |
| `cellar` (AB mevzuatı ve ABAD kararları) | **aktif**, yeni | `resmi_veri` ile, sorguyla. Mevzuatın künyesi ve İngilizce metni, ABAD kararının yalnız künyesi (§2.3). |
| `clout` (Viyana Satım Sözleşmesi hakkında yabancı kararlar) | **aktif**, yeni | `resmi_veri` ile. Yalnız maddeler, ülke ve özetin BM sitesindeki bağlantısı; dava adı verilmez. Ticari amaçla kullanılamaz, yeniden dağıtılamaz (§2.3). |
| `resmi_gazete` (Resmî Gazete) | **aktif** | `resmi_gazete_ara` günün fihristini canlıdan verir (bir çağrıda en çok 14 gün); yalnız PDF olarak yayımlanan kalemler de listededir. Kaynak art arda iki gün yanıt vermezse kalan günler sorulmaz, `sorulmayan_gunler` notu onları yazar. Kalemin metni sonuçtaki `tr_uri` ile okunur. mevzuat.gov.tr ile aynı hız sınırını paylaşır: 3 saniyede bir istek. **Mevzuat değişikliklerinin gece takibi bu kaynakla çalışır:** 1 Aralık 2026'dan başlayıp günleri sırayla işler. Resmî Gazete'ye gecede en çok 5 istek gider, birikmiş günler bu yüzden birkaç geceye yayılır (hesap: 23 gün ≈ 6 gece). Fihrist okunamazsa o gece yeni istek gitmez; okunamayan mükerrer sayı 3 gece denenir, sonra atlanır. Gelinen günü `kaynak_saglik` gösterir (`takip.son_gun`). 23 Aralık 2026'da kaydedilmiş gerçek yanıtla doğrulandı: `docs/olcum/2026-12-23-kaynak-acma.md`. Mükerrer sayı ve PDF kaleminin metni ölçülmedi. |
| `yargitay` (doğrudan API) | `kapali` | Doğrudan Yargıtay API'si Cloudflare çıkışından açılmadı. Yargıtay kararları Bedesten üzerinden gelir. |
| `sources/kapali.yaml` | kapalı | Giriş, e-imza ya da CAPTCHA isteyen sistemler ile denenip okunamayan siteler (§2.3); hiç çağrılmaz. |

Pasif bir kaynağı etkinleştirmek bir yayın adımı değil, ayrı bir karardır: manifestin `durum` değeri, gerçek kanarya yanıtı kaydedilip doğrulandıktan sonra değiştirilir. Bu adım `docs/kurulum.md`'ye bilinçli olarak alınmamıştır.

**Canlı aramanın sınırları.** Ölçümler: `docs/olcum/2026-12-22-bedesten-hiz-ve-kapsam.md` ve `docs/olcum/2026-12-22-kaynak-sorgu-dili.md`.

- **Bedesten'in kapasitesi ortaktır.** İçtihat araması ve karar metni bütün kullanıcılar için toplam dakikada ≈ 3 istektir. Yer yoksa kapı isteği geri çevirir (`hiz_siniri`) ve ne zaman yeniden deneneceğini yazar (`docs/kurulum.md`, §B). Arşivden okunan kararlar ve mevzuat istekleri bu sınıra girmez.
- **Karar araması yalnız Yargıtay ve Danıştay'ı tarar** (kullanıcı kararı, 22 Aralık 2026). İstinaf, ilk derece, Anayasa Mahkemesi ve Uyuşmazlık Mahkemesi kararlarını `mahkeme_duzeyi` ile isteyin (`istinaf`, `ilk_derece`, `anayasa`, `uyusmazlik`).
- **Bedesten sonuçları karar tarihine göre sıralar, yeni önce; ilgi sırası yoktur.** `alan` verilmezse hukuk, ceza ve idare kararları karışık gelir: konu belliyse `alan` verin.
- **Yargıtay kapsamı** karar yılı 2013 ve sonrasında, son aylar dışında, tamdır. 2010 ve 2011'in yaklaşık yedide biri, 2012'nin %3'ü eksiktir; daha eski yılların çoğu yoktur.
- **Yeni Yargıtay kararları kaynağa aylar sonra girer.** 22 Aralık 2026'da Kasım kararlarının ≈ %8'i, Ekim'in ≈ %40'ı, Eylül'ün ≈ %74'ü kaynaktaydı.
- **Danıştay kapsamı** hiçbir yılda tama yakın değildir: 14 gerçek atıftan 2'si bulundu.
- **Konu sözü önce tam ifade olarak aranır.** Tırnaksız 2–5 sözcük yazarsanız (`kira tespit davası`) kapı önce onları yan yana arar. Sonuç sayfayı doldurmazsa bir istek daha yapar ve bulduklarını sona ekler: ilk sayfa `boyut`tan uzun olabilir, tarih sırası iki bölümün her birinde ayrıdır. `arama_yolu:` notu neyin arandığını ve sözcükleri ayrı ayrı aramanın yolunu söyler. Tırnak içinde yazarsanız (`"kira tespit davası"`) yalnız tam ifade aranır, tek istek gider. İkinci istek Bedesten'in ortak sınırından harcar; 33 konunun canlıdaki toplamlarından hesaplandı: ilk sayfada 2–3 sözcüklülerin hiçbirinde, 4–5 sözcüklü 12 konunun 7'sinde gerekiyor. Canlı ölçümde (23 Aralık 2026, `9b1a1b6a`) beş konunun ilk dörder kararının 20'sinin de metninde konu geçiyordu; önceki sürümde üç konuda bakılan 10 kararın 2'sinde geçiyordu.
- **Öbür sorgularda işaretsiz her sözcük zorunludur.** Kapı, Bedesten içtihat ve AYM aramasına giden ifadede bunu kendisi ekler (`+`). Uzun bir cümle bu yüzden 0 sonuç verebilir ve `sorgu_dar_olabilir` uyarısı gelir: 2–4 ayırt edici sözcük yazın. Aynı uyarı, konu aramasının ikinci isteği yapılamadığında da gelir. İfade değiştiyse kaynağa giden hâli `sorgu_dili:` notundadır.
- **Boş sonuç «karar yok» demek değildir,** uyarı gelmese de: kaynak bütün kararları taşımaz. Numarasını bildiğiniz kararı `kunye_dogrula` ile sorun.
- **«Emsal karar» gibi sözler ve daire adı yazılabilir, metinde aranmaz.** Başta ya da sonda duran `emsal karar` ve `örnek kararlar`, sonda duran `içtihat` düşer; `güncel`, `son` ve `yerleşik` yalnız bu sözlerin önündeyse düşer. `Yargıtay kararları` ve `Danıştay kararları` mahkeme, `Yargıtay 3. Hukuk Dairesi` daire süzgeci olur. Verdiğiniz süzgeç üstündür: başka bir mahkemeyi de arıyorsa ada dokunulmaz, metinde aranır. `metin:` notu neyin aranmadığını ve süzgecin nasıl kaldırılacağını söyler; bu sözleri aramak için tırnak içinde yazın. Metinden kurulan süzgeçle sonuç çıkmazsa `sorgu_dar_olabilir` uyarısı gelir.
  - Metinde birden çok daire anılırsa süzgeç kurulmaz: her daire için `daire` alanıyla ayrı arayın. Dairenin önündeki madde numarası da daire sanılabilir (`muvazaa TBK 19, 1. HD`); not o zaman yanıltır, daireyi `daire` alanına yazın.
- **Tümü büyük harfli ve `İ`siz sorgu doğru okunur:** `ITIRAZIN IPTALI`, `itirazın iptali` diye aranır. İki okunuşu da sözcük olanda (`KISMI`: kısmi, kısmı) hangisinin arandığını `yazim:` notu söyler; öbürünü arıyorsanız küçük harfle yazın.
- **AYM dışlamayı (`-sözcük`) uygulamaz.** Sonuçlarda dışlanan sözcük geçebilir; kapı `filtre_yok_sayildi` uyarısı verir.
- **KVKK Kurulu'nun sitesi sözcükleri yalnız bitişik ve yazıldığı sırayla arar.** `kurum_karari_ara`ya kararda bitişik geçen 1–3 sözcük yazın (`kamera kaydı`). Birkaç konu yan yana yazılıp sonuç çıkmazsa (`kamera işyeri`) kapı 1. sayfada en çok iki kısa sözle yeniden arar (kanunun ve kurumun adı ile madde numarası bu sözlere girmez) ve `sorgu_dar_olabilir` uyarısı verir; not, hangi sözün kaç karar getirdiğini söyler; kaynağa 5 saniyede bir istek gittiğinden bu çağrı 10–15 saniye sürebilir. `toplam` o zaman sonuç veren kısa sözlerin toplamıdır, yazdığınız konunun karar sayısı değildir. Getirilen kararlardan konusu (`daire` alanı) sorguya en çok uyan önce gelir.
- **Karar özetindeki hüküm, kararın kendi sonucudur.** `karar_getir` özetinde (`depth: "skeleton"`) karşı oy ve incelenen karar ayrı satırda gelir; harç ve tebliğ gibi yan kalemler yazılmaz. «İncelenen karar» satırı her kararda yoktur: alt mahkemenin hükmü okunamadıysa satır gelmez; Yargıtay hukuk dairesi yalnız bir ek kararı (temyizi reddeden, tashih ya da tavzih kararı) incelediyse davanın esas hükmü oraya yazılmaz. Sığmayan ya da atlanan bölüm «; …» ile gösterilir; ilk derece ve istinaf kararının gövdesinde verilmiş kısmi hüküm ise aranmaz, eksikliği görünmez. Hüküm güvenle çıkarılamıyorsa özet bunu söyler: metni `depth: "full"` ile okuyun ya da aradığınız konuyu `sorgu`ya yazın, ilgili paragraflar gelir.
- **`karar_getir`, kararın andığı maddelerde sonradan düşülmüş değişiklik notu arar** (`dayanak_durumu`; yalnız ilk sayfada, metinde ilk geçen en çok 20 kanun maddesi). `karsi_tez_tara` da gösterdiği kararlarda aynı alanı verir. Notlar arşivdeki madde metninden ve dipnotlarından okunur. Karardan sonraki tarihi taşıyan not varsa `underlying_norm_amended` uyarısı gelir: maddenin yürürlükteki hâlini `mevzuat_getir` ile okuyun.
  - Nottaki gün kanunun **kabul** günüdür, yürürlük günü değildir. Kararın gününde ya da önceki 12 ayında kabul edilmiş değişiklik `yururluk_belirsiz` olur; yürürlüğü 12 aydan uzun ertelenen değişiklik kaçabilir.
  - Değişiklik maddenin yalnız bir bölümünde olabilir (`parca`). O bölümün kararda uygulanan bölüm olup olmadığına bakılmaz.
  - `not_bulunamadi`, maddenin aynı kaldığını göstermez. `denetlenemedi` olan maddede `neden` yazar: madde arşivde yoktur ya da karar bugünkü kanundan eskidir (eski kararda `TTK`, `TCK` eski kanunu anıyor olabilir).
  - Alan `null` ise hiç bakılamamıştır; not nedenini söyler.

**`kunye_dogrula` ne zaman «yok» der?** «Bulunamadı», «yok» demek değildir: kesin konuşulamayan her yerde sonuç `bilinmiyor` olur.

- **Karar:** yalnız Yargıtay'ın 2013 ve sonrasındaki, en az 180 günlük kararına «yok» (`var: false`) der. Danıştay kararı, daha eski karar ve daha yeni karar `bilinmiyor` alır.
- **Esası yanlış yazılmış olabilecek karar:** atıf hiçbir yerde bulunamadı ama karar numarası arşivde aynı dairenin yakın bir esasıyla kayıtlıysa (bir basamak farklı, eksik ya da fazla; ya da yan yana iki basamak yer değiştirmiş) sonuç `bilinmiyor` ve `kunye_uyusmaz` olur, bağlantı o kaydındır. O kaydın atıftaki karar olduğu kanıtlanmış değildir: numarayı düzeltmeden önce metnini okuyun. Esas uzaksa ya da atfın tarihi kayıttakinden farklıysa sonuç değişmez; not, atfın dairesinin, esasının ya da karar numarasının (esas yakın, yalnız tarih farklıysa tarihinin de) yanlış yazılmış olabileceğini söyler.
- **Canlı kaynak o esasta başka bir karar gösterirse** sonuç ve bağlantı o kararındır: `var: true`, `kunye_eslesir: false`, `kunye_uyusmaz`. Büyük Yargıtay dairelerinde yanlış yazılan esas çoğunlukla böyle başka bir gerçek karara düşer. Kaynaktaki bir kararın numarası atıftakine bir yazım hatası kadar yakınsa not onu söyler. Atıftaki karar numarası arşivde yakın bir esasla kayıtlıysa `eslesme_belirsiz` uyarısı da gelir ve not olası kararları kimliğiyle yazar: arşivdekini ve canlıda karar numarası atıftakine yakın olanı, yoksa bağlantısı verileni. Bağlantının hangi karara ait olduğu da nottadır. Hiçbirinin aranan karar olduğu kanıtlanmış değildir: `karar_getir` ile okuyup karşılaştırın.
- **Kanun maddesi:** yalnız kanunun metnine bakılabildiyse ve madde numarası kanunun son maddesinden büyükse «yok» der. Ek, geçici ve mükerrer madde adıyla doğrulanır (`madde: "geçici 3"`); metinde bulunmayanına «yok» denmez, sonuç `bilinmiyor` olur.
- **Yürürlükten kalkmış kanun ve madde** `var: true` ve `yururlukte: "mulga"` alır (ör. 818, 765). Kaynakta hiç kaydı olmayan kanun `bilinmiyor` alır (ör. 3182, 4389).
- **Anayasa Mahkemesi iptali yalnız notta söylenir:** iptali anan dipnotun numarasını not verir. Kaldıran hükmü iptal edilmiş maddede (1136 m.28–31) kaynağın metni hâlâ «Mülga» der; sonuç `mulga` kalır ve not dipnota yollar. Dipnotu okuyun.
- **Metinden ayıklanan atıf** çıkarıldığı sözü `atif.metindeki` alanında taşır (en çok 120 karakter). Söz başka bir kanunu ya da mahkemeyi anlatıyorsa sonuca güvenmeyin. Yazıyla yazılan sıra sayıları da okunur (`HMK'nın beşinci maddesi`, `geçici birinci maddesi`); `atif.metindeki` onları rakamla gösterir.
- **Yapıştırılan sözleşmenin kendi maddeleri kanun maddesi sayılmaz** (`Madde 10. Yetki`). Fıkralı başlık numarası (`Madde 10/1. Yetki`) hâlâ önündeki satırda anılan kanuna bağlanabilir: `atif.metindeki` ile denetleyin.
- **Bir çağrıda en çok 20 ayrı kanun ya da karar işlenir** (toplam en çok 100 atıf, 50 saniye). Aynı kanunun bütün maddeleri tek kanun sayılır. Kalanı `butce_asildi` alır; not, hangi atıfların ne zaman yeniden sorulacağını yazar.
- **Atıf notu `atif_N: …` diye başlar;** birden çok atıf için aynıysa bir kez yazılır (`atif_3, atif_7: …`).
- **Bağlanamayan atıf doğrulanmış sayılmaz.** Kanununa bağlanamayan madde (ör. `GVK ve KDVK'nın 94 ve 29. maddeleri`: hangisinin hangi kanundan olduğu yazmıyor; `sırasıyla 94 ve 29. maddeleri` yazılırsa ilk madde ilk kanuna bağlanır) ve hiçbir atfa bağlanamayan karar numarası sayılır; sayısı notta yazar ve `ayiklanamayan_atif_olasi` uyarısı gelir.

**Mevzuat araması ve metni.** Ölçümler: `docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md`, `docs/olcum/2026-12-22-bedesten-madde-agaci.md` ve `docs/olcum/2026-12-22-ikincil-duzenleme-kunyeleri.md`.

- **`mevzuat_ara` önce numaraya, sonra ada, en son belge metnine bakar;** nerede arandığını `arama_yolu:` notu söyler. «6098 sayılı Kanun (Türk Borçlar Kanunu) madde 49», «22/5/2003 tarihli ve 4857 sayılı Kanun», «375 KHK 28» ve «avukatlık 1136 vekalet ücreti» numarasıyla bulunur. Kanunun adının ardına yazılan `hükümleri`, `uyarınca`, `kapsamında` gibi sözler ad aramasına girmez: `İcra ve İflas Kanunu hükümleri` kanunun kendisini getirir. Belge metninde aramak için `icerik: true` verin.
- **`mevzuat_ara`ya konu da yazılabilir** (`kıdem tazminatı`): eşleşen kanun maddeleri `eslesen_maddeler`de gelir, en iyisi önce; not, ilk maddenin yürürlükteki metnini getirecek çağrıyı yazar. Adında konu geçen mevzuat (en çok 3) onların önünde, konuyu yalnız metninde anan belgeler arkasındadır.
  - Konuyu kanunun diliyle yazın: bütün sözcükleri kenar başlığında geçen madde öne gelir. `nitelikli dolandırıcılık` ilk sırada 5237 m.158'i verir; `kira bedelinin belirlenmesi` 6098 m.344'ü getirir, `kira artışı` getirmez. Arşivden gelen kanunlar arasında da konuyu madde başlığında taşıyan öndedir; anlam dizinine henüz girmemiş kanun geriye düşmez (§3).
  - Tek sözcüklü geniş konu (`ipotek`) ve sözlükte bulunmayan günlük ad hâlâ zayıftır. Kanunun sözünü yazın: 6098 m.342 depozitoya «güvence» der.
  - **Konuya yakın olabilecek maddeler `yakin_maddeler`de gelir;** eşleşmiş sonuç değildirler, dayanak göstermeden önce `mevzuat_getir` ile açılır. Her öğe nedenini söyler: `sozluk` (günlük ad sözlükte bir maddeye bağlı: `kira tespit davası` → 6098 m.344), `kanun_dili` (sizin yazdığınız adla bulundu), `kanun_ici` (bulunan kanunun öbür yakın maddeleri, başlıklarıyla). Yalnız 1. sayfada ve konu aramasında yazılır; yanıt boyut sınırına sığmazsa liste sondan kısalır, not söyler. Canlı ölçümde (60 konu, sonradan açılan küme) doğru madde yanıtta 33 konudan 57 konuya çıktı; konunun kanundaki adı yazılmazsa 37 (`docs/olcum/2026-12-24-yakin-maddeler-sinavi.md`).
  - Konunun kanundaki adını biliyorsanız `kanun_dili`ne yazın (`ifade`: `boşanmada mal paylaşımı`, `kanun_dili`: `mal rejiminin tasfiyesi`): ikinci bir arşiv araması yapılır. Kullanılamadıysa not nedenini yazar.
  - Konu sözlüğü 224 giriş ve 249 maddedir. Her madde kanun metnine karşı bağımsız bir ajan tarafından okundu (`ajan_incelemeli`); **hukukçu onayı yoktur**. Süre ya da merci gösteren giriş, soruda tanımadığı bir sözcük varsa susar: başka bir rejim soruluyor olabilir. Madde başlıkları 15 Aralık 2026 günlü metinden gelir; sonradan değişen maddenin başlığı eski kalabilir.
  - Maddeler arşivde ve yalnız 1. sayfada aranır. Canlı sonuçların yanına arşivden en çok 5 mevzuat gelir, not gösterilmeyenlerin sayısını yazar; hepsi için `boyut` ya da `icerik: true` verin.
  - Konu kanunun adı, kısaltması ya da numarasıyla birlikte yazılabilir (`İş Kanunu kıdem tazminatı`, `TMK mirasın reddi`): ilk sonuç anılan kanundur, aynı konuyu düzenleyen öbür kanunlar ardından gelir. Kanun dışındaki mevzuatta (KHK, yönetmelik) bu çalışmaz: belgeyi bulup `mevzuat_getir`e `sorgu` verin.
  - Madde numarası da yazılabilir (`TBK 344 kira artışı`): o madde, konuyla eşleşmese de kanunun maddelerinin başında gelir; not, metnini getirecek çağrıyı yazar. Maddenin metni konuyu taşımıyorsa ya da arşivdeki kanunda o numara yoksa `eslesme_belirsiz` uyarısı gelir: numara başka kanunun olabilir (`İş Kanunu m. 14 kıdem tazminatı`nda aranan, 1475 sayılı Kanunun 14. maddesidir).
  - `TMK`, `TTK`, `KMK` ve `KTK` ikişer kanunun kısaltmasıdır: hangisinin arandığını konu belirler. Aranan öbür kanunsa ya da konu kesin söylemiyorsa kaynağa bir istek daha gider ve iki kanun birlikte gelir; kesin değilse `eslesme_belirsiz` uyarısı da vardır.
  - Ortasında ya da sonunda mevzuat türü geçen konu da ad sayılır (`lehe kanun uygulaması`, `dernek tüzüğü`, `usulsüz tebliğ`): maddelerini aramak için `icerik: true` verin. `karar` geçen numarasız ifadede (`uzaklaştırma kararı`) önce ada bakılır; adı tutan mevzuat yoksa ifade konu sayılır.
  - Arşivden gelen metin güncel olmayabiliyorsa `bayat_veri` uyarısı gelir, not nedenini yazar: metni değiştiren bir düzenleme sırada bekliyor, yeni yayımlanan bir kanunun neyi değiştirdiği daha okunmadı, gece Resmî Gazete takibi 3 günden çok geride, arşivdeki kayıt kısmi, tür izlenmiyor (kanun, KHK ve Cumhurbaşkanlığı kararnamesi izlenir) ya da canlı kaynaktan yanıt yok.
  - Takibin okuyamadığı ya da kısmen okuduğu günler ve işlenemeden bırakılan kanunlar uyarı getirmez, yalnız notta yazar. Takip Anayasa Mahkemesi iptallerini izlemez. Takip güncelse yalnız arşivde bulunan kanun da bu uyarıyı taşımaz; canlı aramanın onu getirmediği notta yazar.
  - Konu hiçbir sonucun adında geçmiyor ve eşleşen madde de yoksa ya da adıyla aranan kanun gelmeyip arşivden başka kanunlar geldiyse `eslesme_belirsiz` uyarısı gelir. Bu uyarıda da `bayat_veri`de de ipucu en az `proceed_with_caveat` olur.
  - Canlı ölçüm (23 Aralık 2026, `8e867517`, 164 konu): doğru madde 135 konuda ilk beş kayda, bunların 90'ında ilk kayda girdi; doğru kanun 149 konuda ilk beş kayıttaydı. Anlam dizini henüz dolmamıştı (§3). Aynı 55 konuda ilk beş kayda giren doğru madde `12682505`te 1, `9b1a1b6a`da 36, `a885e676`da 45, `8e867517`de 48'di. Konu kanunun adı, kısaltması ya da numarasıyla yazılınca (55 ifade, `9b1a1b6a`) doğru madde 46'sında ilk beş maddedeydi, `12682505`te 1'inde. Yöntem ve sınırlar: `docs/olcum/2026-12-23-kabul-olcumu.md`.
  - Yerel ölçümler (arşivin kopyası, yalnız kelime araması): konu araması eklenince doğru madde 164 konunun 103'ünde ilk beş kayda girdi (önce 2). Başlık sırası eklenince 241 konunun 105'inde ilk sıraya (önce 87), 170'inde ilk beş maddeye girdi (önce 163).
- **1960 öncesi kanunlar da konu aramasında çıkar** (2004 İcra ve İflas, 5846 Fikir ve Sanat Eserleri, 6183 Amme Alacakları, 7201 Tebligat ve ötekiler): `ihalenin feshi` ilk sırada 2004 m.134'ü verir. Bu kanunların `tr://` adresi yoktur (`tr_uri: null`). Maddeyi numarasıyla isteyin: `mevzuat_getir(mevzuat_no: "2004", madde: "134")`.
  - 14 numarayı güncel bir kanun da taşır (ör. 657, 3201, 4760). Güncel kanun önde gelir ve `eslesme_belirsiz` uyarısı düşer; eskisi ancak adıyla yazılınca (`3201 sayılı Emniyet Teşkilat Kanunu`) öne geçer. Bu numaralarda `mevzuat_no` önce güncel kanunu getirir: eskisi için künyedeki `resmi_link`i açın.
- **Kanunun eski hâli ile yürürlükteki ayrı tutulur.** `mülga 506 sayılı Kanun m. 3` aramasında madde, kanunun kaldırılmış hükümlerinden istenir (`tr://mulga/506/m3`). Aynı kanun hem yürürlükteki hem eski diye anılırsa eski olana yürürlükteki kanunun maddesi önerilmez, `eslesme_belirsiz` uyarısı gelir.
- **Bir ifadede iki kanun anılabilir:** `4857 sayılı İş Kanunu ve TBK hükümleri` ve `eski ve yeni Türk Ceza Kanunu` ikisini de getirir. İfadede konu da varsa (`4857 sayılı İş Kanunu ve TBK ihbar tazminatı`) yalnız ilki gelir, not ikincisini numarasıyla söyler.
- **Kısaltmalar:** KTK, PVSK, MÖHUK ve ÖTVK da tanınır (`kunye_dogrula`da da). KVK, KİK ve SPK birden çok şeyin kısaltmasıdır: hiçbirine bağlanmaz, not ne olabileceklerini söyler; kanunun numarasını yazın.
- **Belirsizlik söylenir, sıra değişmez.** Numara ile ad başka kanunları anlatıyorsa, kısaltma tanınmıyorsa ya da türü yazılmamış bir sayı numarayla aranmadıysa (`kamu 4734 ihale`) uyarı ya da not gelir. Tam adı yazılan kanun, yanındaki başka numaradan önce gelir (`İş Mahkemeleri Kanunu 1475 vergi`: önce 7036). Kanunun numarasını biliyorsanız `mevzuat_no` ile isteyin.
- **`mevzuat_getir` istenen metni ilk çağrıda verir;** `depth` yazmaya genellikle gerek yoktur. `madde` yazarsanız maddenin tamamı (yanındaki `sorgu` kullanılmaz), yalnız `sorgu` yazarsanız o konudaki maddeler, ikisini de yazmazsanız künye ve içindekiler gelir. `depth` yazarsanız aynen uygulanır.
  - Kanunun içinde konu araması (`mevzuat_no: "6098"`, `sorgu: "kira bedelinin tespiti"`) en ilgili maddeyi başa koyar, sığmayanları adıyla sayar; not, sıradaki çağrıyı yazar. Gelen metin en çok 2.100 karakterdir. Kanunun diliyle yazın: eş anlamlı söz (`mobbing`, `maaş haczi`) maddeyi bulmaz. Yerel ölçümde (tohum metni, 164 konu, doğru kanunun içinde) doğru madde konuların %70,7'sinde en baştaydı, önceki sürümde %34,1'inde.
  - Maddelerden sonra gelen cetvel ve tarife (ör. 492 sayılı Harçlar Kanunu) cetvelin adıyla, ayrı bölümde gelir: sorguya maddelerden çok uyuyorsa başta, onlar kadar uyuyorsa sonda. Yer kalmadıysa not bunu söyler; `depth: "full"` ile okuyun.
  - Seçilen maddenin adını mevzuatta başka başlıklar da taşıyorsa (ör. birden çok «geçici madde 1») not sayılarını yazar. Numarayla istenince başkası dönebilecekse `eslesme_belirsiz` uyarısı gelir: tam metni `depth: "full"` ile okuyun.
  - Yürürlükten kalkmış mevzuatta (`tr://mulga/…`) madde seçimi ve bölümlü içindekiler çalışmaz: `sorgu` ilgili paragrafları getirir. Maddeyi numarasıyla isteyin.
  - İçindekiler bölümleri madde aralığıyla gösterir (`İKİNCİ KISIM Özel Borç İlişkileri (m. 207–649)`); bölümü olmayan ya da okunamayan mevzuatta madde başlıklarını yazar.
  - `madde` ile birlikte istenen gerekçe (`gerekce: true`) özet gelir: tamamı için `depth: "full"` yazın.
- **Tek madde, kanunun tam metninden okunur;** kenar başlığı ve dipnotlarıyla gelir. Önceki maddenin cetvel adı (`(III) SAYILI CETVEL`) ve `verilir`, `yapılır` gibi biten noktasız cümlesi başlık sayılmaz; başka yüklemle biten noktasız cümle (`uygulanmaz`) başlık gibi görünebilir. Dipnotu okuyun: bir bölümün iptal edildiğini yalnız dipnot söylüyor olabilir. Açıklaması belirlenemeyen dipnot (ör. aynı numara metinde iki kez geçiyorsa) tahmin edilmez: numarası notta yazar.
- **Aynı gün okunmuş kanun metni 12 saat saklanır** ve kaynaktan yeniden istenmez; yanıt, metnin ne zaman alındığını yazar. Canlıda (23 Aralık 2026) 6098 m.344'ün ilk okunuşu 5,0 sn, ardından m.347 0,4 sn sürdü; dokuz kanunluk `kunye_dogrula` çağrısı ilkinde 50,6 sn, ikincisinde 1,6 sn sürdü. O gün değişen ya da kaldırılan madde bu süre içinde eski hâliyle görünebilir. Bir hükmün bulunmadığı ya da kaldırıldığı saklanan metinden söylenmez, kaynağa yeniden sorulur.
- **Tam metinde bulunamayan madde, kaynağın madde listesinden alınır.** Liste tam metinden eski olabilir: yanıt `metin_eski_olabilir` uyarısı taşır.
- **Ek, geçici, muvakkat ve mükerrer madde adıyla istenir:** `madde: "geçici 3"` ya da `tr://kanun/6100/gecici-m3`. Yalnız `3` yazılırsa Madde 3 gelir. Bulunamayan önekli maddeye «yok» denmez: not, kanunun metnindeki o önekli son maddeyi ve metne işlenen son değişikliğin gününü yazar. Harfli madde de istenebilir (`8/A`, `53/Ç`).
- **Aynı önek ve numara kanunda iki kez geçebilir** (ör. 5510 geçici m.79). Hangisinin kanunun kendi maddesi olduğu yerinden anlaşılmıyorsa ilki gelir, `eslesme_belirsiz` uyarısı ve not öbürünü söyler. Kanunun yürütme maddesinden sonra duran geçici madde başka bir düzenlemenin olabilir; bu da söylenir.
- **Yönetmelik ve tebliğ metni kaynakta geride kalabilir.** Yanıt `metin_eski_olabilir` uyarısı taşır; not, metne işlenen son değişikliğin gününü yazar. O günden sonrası için Resmî Gazete'ye bakın.
- **PDF'te yazının yerinde resim varsa yanıt bunu söyler, resimdeki yazıyı okumaz.** Cumhurbaşkanı kararlarının bir bölümünde yalnız üst bilgi ve imza metindir, kararın kendisi resimdir (24 Aralık 2026 sayısında denenen üç kalemin üçü). Okunan satırlar `govde_resim_olabilir` uyarısı ve künyede `tamlik: "kismi"` ile gelir; not `resmi_link`teki PDF'e yönlendirir. Resmî Gazete, KVKK ve Bedesten PDF'lerinde geçerlidir (Rekabet Kurulu: §2.1). Böyle bir metinde bulunamayan maddeye ya da alıntıya «yok» denmez.
  - **Uyarı metni tam belgede de çıkabilir:** az yazılı sayfada filigran, antetli zemin, büyük kapak logosu ya da geniş imza görseli varsa. Çizimle dolu az yazılı sayfa (harita, plan) sonuna kadar incelenmez, o da uyarı alır.
  - **Uyarı çıkmayabilir:** yazı eğriye çevrilmişse; 1.000 harften çok metin taşıyan bir sayfanın kalanı resimse; resim dar, tek satırlık ya da şeritlere bölünmüşse; sayfa akışına gömülüyse ya da desenle basılmışsa. Birkaç satırlık bir metni uyarı yokken de belgenin tamamı saymayın.
  - `14050609` ve önceki sürümlerde uyarı yoktu. O sürümlerde arşive «tam» yazılmış Resmî Gazete ve mevzuat belgesi, yeniden okununca düzelir. Karar kaydı kendiliğinden düzelmez: `karar_getir` arşive önce bakar, orada duran kararı kaynaktan yeniden okumaz. Canlıdan okunup arşive alınmış karar azdır; 24 Aralık 2026'da bunlarda sorun belirtisi görülmedi.
- **Yürürlükten kalkmış mevzuat** `tr://mulga/<no>[/m<madde>]` adresiyle okunur ve `mulga_mevzuat` uyarısı taşır. Yürürlükte kaydı kalmamış kanun, KHK ve Cumhurbaşkanlığı kararnamesi isteğine de bu metin döner. Maddenin bütün eski metinleri gelir, en yenisi önce. Bu belgeler arşive girmez.
- Kanun dışı türlerde (yönetmelik, tebliğ, CBK, KHK) mevzuat.gov.tr yedek yolu canlıda ölçülmemiştir (`gateway/src/araclar/mevzuat.ts`).

**Karşı görüş taraması (`karsi_tez_tara`).** Bir konuda (`konu: "tahliye taahhüdü"`) ya da kanun maddesinde (`maddeler`, en çok 3) sonucu farklı kararları türüne göre gruplayıp yan yana getirir. Yanlarına genel kurul ve içtihadı birleştirme kararlarını, maddenin kendi metnindeki istisna cümlelerini, en yeni canlı künyeleri ve makale künyelerini koyar. Tek bölüm yeterse `bolumler` ile isteyin.

> **Açık** (25 Aralık 2026, 09:00). 26 Aralık'taki üçüncü canlı sınavda gösterdiği kararların ilgisi ölçütü tuttu, karar gösterebildiği konu sayısı tutmadı (aşağıda). Araç ilk kez 24 Aralık 2026'da 11.30'da açıldı. İlk canlı denemede 20 konunun 17'sinde canlı arama süreden düştü, Yargıtay ve Danıştay kararı gelmedi. Araç aynı gün kapatıldı (12.36) ve bunun üzerine düzeltildi (`7d81df94`): çağrının süresi 12 saniyeden 45 saniyeye çıktı, canlı arama artık sırasını bekliyor. Sabahki sınavda 20 konunun 20'sinde, öğleden sonraki yeni 20 konunun 19'unda Yargıtay ya da Danıştay kararı gösterdi (hedef 15), hiçbir soruda üçten çok istek göndermedi.
>
> **Bugünkü hâl** (`docs/olcum/2026-12-26-karsi-gorus-sinavi-3.md`): ana listeden rastgele okunan 37 kararın 6'sı ilgisizdi (%16, hedef en çok %30). Bedeli: 20 konunun 13'ünde ana liste doldu (hedef en az 15); 7'sinde boş kaldı. Boş liste «karşı karar yok» demek değildir.
>
> **25 Aralık'taki kusurları** (`docs/olcum/2026-12-25-karsi-gorus-sinavi.md`): gösterilen kararların yaklaşık yarısı konuyla ilgisizdir (rastgele okunan 56 kararın 28'i; hedef en çok %30'du), en çok da Danıştay ve genel kurul kararları. 13:38'deki düzeltme bunu değiştirmedi. İlgisiz kararı güvenle eleyen bir ölçü bulunamadı (`docs/olcum/2026-12-25-karsi-gorus-ilgi-isaretleri.md`); yerine konunun kararda nerede geçtiği yazılır (aşağıda). Dayanacağınız kararın metnini `karar_getir` ile okuyun. Kapı uzun süre kullanılmadıysa ilk soruda arşivin son günü okunamayabilir ve dönem araması yapılmaz: yeniden sorun. Bağımsız on ajandan biri yanıta dayanaksız bir yön cümlesi ekledi.
>
> **Kapatmak için** `git revert f8308790` (geliştirme deposundaki kayıt; açık depoda yoktur) ve kapıyı yeniden yayımlamak yeter: araç listeden, yönergeden, sözleşmeden ve README'den birlikte çıkar. Göç ya da yapılandırma değişikliği yoktur, makale toplaması sürer. Bu kutu ayrıca güncellenir.

- **Ne söylemez:** bir iddianın doğru olup olmadığını, içtihadın lehe mi aleyhe mi olduğunu, davanın kazanılma olasılığını. Farklı sonuç, farklı olaydan ya da farklı hukuki sorudan doğmuş olabilir: dayanacağınız kararı `karar_getir` ile okuyun.
- **Konuyu 2–5 sözcükle yazın,** iddia cümlesi yazmayın: bütün sözcükler zorunlu aranır, uzun ifade çoğu kez boş döner. Sözcükler kararda birbirine yakın geçmelidir (yaklaşık bir uzun cümle), yoksa karar sayılmaz ve yanıt kaç kararın sayılmadığını yazar; eş anlamlı aranmaz. Başa ya da sona yazılan «Yargıtay kararları», «emsal karar» gibi sözler, mahkeme ve daire adı metinde aranmaz; ad süzgeç olur (`daire` alanı boşsa) ve `konu:` notu neyin aranmadığını yazar. Sondaki «mahkeme kararları», «yargı kararları», «güncel kararlar» ve «AYM kararları» da aranmaz; AYM kararı için `karar_ara` kullanın. «Genel kurul kararları», «hakem kararları» gibi sözler konunun kendisidir, aranır. Aranmayan bir sözü aratmak için tırnak içinde yazın; konu yalnız böyle sözlerden oluşuyorsa araç hata verip konuyu ister. Kanun ve madde numarasını alıştığınız gibi yazabilirsiniz: `6183 sayılı Kanun`, `"352. madde"`, `HMK m. 353`. Boş sonuç «karşı karar yok» demek değildir. `kapsam` neye bakıldığını, `soylenemeyen` yanıttan neyin çıkarılamayacağını yazar; ikisini de kullanıcıya aktarın.
- **Konunun yeri (`konu_yeri`).** Konu yazıldıysa her kararda konunun sözlerinin nerede geçtiği yazar: mahkemenin kendi gerekçesinde ya da hükmünde (`degerlendirme`), bunun dışında (`degerlendirme_disinda`: davanın konusu, taraf sözü, önceki karar, aktarılan metin, karşı oy) ya da `belirsiz`. Ana listeye yalnız mahkemenin gerekçesinde geçenler girer; öbürleri gösterilmez, sayıları ve okunan sonuçları yazar (§2.4).
  - Yalnız Yargıtay hukuk ve ceza dairelerinde okunur. Danıştay ölçütü tutmadı, genel kurullar ve öbür mahkemeler ölçülmedi: orada `belirsiz` yazar, nedeni `konu_yeri_nedeni` alanındadır.
  - **Yanılabilir.** 26 Aralık 2026 kör okumasında hukuk dairelerinin 60 `degerlendirme` etiketinin 2'si, ceza dairelerinin 20'sinin 2'si, 40 `degerlendirme_disinda` etiketinin 3'ü yanlıştı (`docs/olcum/2026-12-26-konu-yeri-etiketi.md`; yapay zekâ ajanları okudu, hukukçu onayı yoktur).
  - Kararın konuyla ilgili olduğunu, konuyu çözdüğünü ya da hangi tarafı desteklediğini söylemez. Değerlendirme dışında geçmesi de ilgisiz demek değildir: kısa onama, alt mahkemenin gerekçesini yinelemez.
  - Konu ne kadar uzunsa etiket o kadar çok `belirsiz` kalır: sözcükler mahkemenin tek cümlesinde yan yana geçmelidir.
- **Sayılar yalnız metni okunan kararlar içindir** (bir çağrıda en çok 40), bütün kararların oranı değildir. Paydasıyla aktarın: «metni okunan 14 karardan 3'ü bozma». Sonucu okunamayan kararlar (`okunamayan`) ve ilk derece kararları (`ilk_derece`) ayrı sayılır. Danıştay'ın «temyiz isteminin reddi» kararı onamaya katılmaz, ayrı türdür.
- **Nereye bakar:** sıcak arşivin metnine ve canlı kaynağa. Yıl yazılmazsa canlıda önce arşivin kapsadığı dönem, sonra son 6 ay aranır; aradaki dönem aranmaz ve yanıt bunu yazar. Yıl yazılırsa istenen dönem, arşivin sınır gününü aşıyorsa o günde ikiye bölünür. Sınır günü, o gün ve sonrasında arşivde en az 100 karar bulunan en geç gündür: Danıştay'da 16 Aralık 2025; daha yeni yalnız 77 karar yüklüdür (ölçüm: 25 Aralık 2026). Mahkeme yazılmazsa Yargıtay ile Danıştay birlikte aranır; `daire` alanına yalnız `Yargıtay` ya da `Danıştay` da yazılabilir. Anayasa Mahkemesi kararı yalnız sıcak arşivden gelir. Arşivin büyük bölümü olan soğuk katmanın metninde konu aranmaz: oradan yalnız canlı aramada künyesi çıkan kararlar okunur. Kaynak bir aramada en yeni 100 künyeyi verdiği için eski kararlar eksik kalabilir; belirli bir dönem için `yil_bas` ve `yil_bit` yazın.
- **Konu ve madde birlikte verilirse** kararlar yalnız konuyla aranır, maddeyi anıp anmadıklarına bakılmaz. Yalnız madde verilirse kanun ve madde metinde birlikte aranır; o zaman makale gelmez, çünkü makale yalnız konuyla aranır.
- **Ortak istek payından harcar:** bir çağrı Bedesten'e olağan olarak 2, en çok 3 istek gönderir. Pay boşsa arşivin dönemine giden arama (yıl yazıldıysa tek arama da) sırasını bekler: yeni istek hakkı 22 saniyede bir dolar. İkinci arama ve tek kararlık okuma beklemez, hak yoksa yapılmaz. O zaman canlı bölüm eksik kalır, öbür bölümler yine gelir; her bölümün `durum`u ve `neden`i vardır. Çağrı 45 saniyeyle sınırlıdır; canlıda ortanca 5,5, en çok 8,1 saniye sürdü (65 saniye arayla 22 soru, 25 Aralık 2026). Art arda sorulursa son altı ay çoğu kez aranamaz.
- **Toplu işte yoktur:** `toplu_sorgu` karşı görüş taraması koşmaz, her konu ayrı çağrıdır.
- **Yanıt boyu 60 KB ile sınırlıdır.** Aşılırsa sırayla değişiklik notları ve karar başına yazılan maddeler, sonuç türü başına gösterilen kararlar, en son üst kararlar (sondan başlayarak; 30'a kadar birer birer, sonra 25, 20, 10, 5) azalır ve `yanit_kirpildi` uyarısı gelir; sayılar kısalmaz. Yanıt en kısa hâliyle de sığmazsa `yanit_hedefi_asildi` da gelir. Daha kısa yanıt için `boyut` (1–5, varsayılan 3) ya da `bolumler` kullanın.
- **Henüz gelmeyen bölümler:** `dagilim` (maddeyi anan kararların arşivdeki sayıları) `yapilamadi` döner, çünkü bütün arşiv henüz sayılmadı (§3). `doktrin` bölümü 26 Aralık 2026'da doldu: 05:50'deki toplama 66 dergiden 11.068 künyeyi iki dakikada yazdı, düşen dergi yok. Aynı sabah canlıda «tahliye taahhüdü» sorusu konunun makalelerini DOI bağlantılarıyla getirdi. Yeni bir kurulumda ilk başarılı toplamaya kadar `yapilamadi` döner (toplama aracın açık olmasına bağlı değildir; her gece denenir). DergiPark ve YÖK Tez arama sayfalarının linki yine gelir.
- **Makaleler** (en çok 5) yalnız başlıkta aranır. Künyeleri ayda bir Crossref ve DOAJ'dan toplanır (`docs/kurulum.md`, §D.10); `depo_tarihi` toplamanın gününü gösterir. Özet ve görüş verilmez. Dergi listesi (56 hukuk dergisi) elle ayıklanmıştır, bütün hukuk dergilerini kapsamaz.
- **İsabet** (yerel metinlerle ölçüldü; yapay zekâ ajanı okudu, hukukçu onayı yoktur): sonuç türü, kural yazılırken bakılmamış 100 kararın 94'ünde doğru, 1'inde yanlış okundu, 5'inde okunamadı (23 Aralık 2026, `f0beed1e`). İstisna alıntıları 100 maddenin 93'ünde doğru, 1'inde yanlış, 6'sında tartışmalıydı (24 Aralık 2026, `c8efb417`). Kaçan istisnalar ölçülmedi: maddenin tam metnini okuyun.

**Süre hesabı (`hesapla`): 24 Aralık 2026'dan beri canlıdadır.** Bir başlangıç gününden, listedeki 19 yasal süreyi kanundaki kurala göre sayar (`sure: "cayma"`, `baslangic: "2026-12-01"`). Hafta sonunu, resmî tatili, adli tatili ve elektronik tebliği hesaba katar. Süre listeden seçilir; araç gün sayısı kabul etmez.

- **Hesapladığı süreler:**
  - KVKK: başvuruya yanıt, Kurula şikâyet, Kurulun istediği belgeyi gönderme, Kurul kararını yerine getirme, yurt dışı aktarımda standart sözleşme bildirimi.
  - İnternetten satış: cayma, malın teslimi.
  - İdari para cezası: KVKK cezasına dava, 6502 sayılı Kanuna göre verilen cezaya ya da yaptırıma dava, kabahat cezasına başvuru, indirimli ödeme.
  - Dava ve icra: hukuk davasında cevap dilekçesi, hukuk davasında istinaf ve temyiz, idare ya da vergi mahkemesinde dava, idari yargıda istinaf ve temyiz, ödeme emrine itiraz.
- **Yeni üç süre (27 Aralık 2026):** işe iade için arabulucuya başvuru (bir ay), işe iade davası (iki hafta), tüketici hakem heyeti kararına itiraz (iki hafta). Karar hem elektronik hem elden tebliğ edildiyse iki yol ayrı sorulur, erken çıkan gün esas alınır.
- **Para cezasında cezanın kanununu yazın** (`sure: "idari_para_cezasi"`, `kanun_no: "5326"`): süre kanuna göre değişir. Araç başvuru yolunu 222 kanunluk bir listeden bulur ve bunların 117'sinde tarih verir. Ötekilerde okunacak maddeyi adıyla yazar.
- **İki tarih (`iki_tarih`),** kanunun açık olmadığını ya da bir koşulun bilinmediğini gösterir; nedeni `belirsizlikler` yazar. `en_erken` ve `en_gec` tarihlerinin ikisini de aktarın, birini seçmeyin. İşi yapacak olan en erken güne, karşı tarafı bekleyen en geç güne göre davranır. Örnek: 10 Aralık 2026'da başlayan caymada araç 23 ve 24 Aralık'ı verir, çünkü 6502 sayılı Kanun ilk günün sayılıp sayılmadığını yazmaz.
- **Tarih vermediği hâller.** `durum: "hesaplanamadi"` gelir; `neden` ile `ne_yapmali` nedeni ve sıradaki adımı yazar. Tarih gelmemesi, sürenin işlemediği ya da bittiği anlamına gelmez. Günü kendiniz saymayın.
  - Süre listede yoktur (`sure_listede_yok`).
  - Cezanın kanunu yazılmamıştır, listede yoktur ya da başvuru yolu metninden belirlenememiştir (`kanun_bilinmiyor`). Kanun belli ama başvuru yolu ya da ödeme süresi başkaysa neden `baska_yol_var` olur.
  - Süreyi değiştiren bir koşul eksiktir (`kosul_gerekli`): idari davada `mahkeme`, Kurula şikâyette `yanit_tarihi`.
  - Başlangıç, kuralın uygulandığı ilk günden eskidir (`kural_o_tarihte_yoktu`; ör. hukuk davasında istinaf ve temyiz: 1 Haziran 2024).
  - Hesap, bayram günleri girilmemiş bir yılın gününe bakmak zorundadır (`tatil_listesi_yok`).
  - Kural yayında değildir (`kural_yayinda_degil`) ya da doğrulaması 180 günden eskidir (`kural_bayat`). Yenilenmezse 14 Haziran 2027'den başlayarak hiçbir süre hesaplanmaz (`docs/uyum-bakim.md`, «Takvim»).
  - Maddenin arşivdeki metni, kuralın yazıldığı metinden farklıdır (`madde_degismis`). Arşive ulaşılamazsa tarih yine gelir, `metin_karsilastirilamadi` uyarısı bunu söyler.
- **Takvim yılları:** dini bayram günleri yalnız **2022–2028** için girilidir (Diyanet İşleri Başkanlığı'nın dini günler takvimi).
- **Ne söylemez:** sürenin dolup dolmadığını, kaç gün kaldığını, tebliğin geçerli olup olmadığını. Verdiğiniz başlangıç gününün doğru olup olmadığına bakmaz: yanlış gün, yanlış tarih verir. Caymada süreyi hangi olayın başlattığını yönetmelik belirler; kullanıcıya sorun. Eski hâle getirme, idari izin ve süreleri durduran özel kanunlar hesaba katılmaz. Zamanaşımı, faiz, ceza davası süreleri ve KVKK ihlal bildiriminin 72 saati listede yoktur. `varsayimlar`, `belirsizlikler` ve `kapsamaz` alanlarını kullanıcıya aktarın.
- **Hukukçu onayı yoktur.** Süre dosyalarını ajanlar yazdı, başka ajanlar inceledi, metinleri kullanıcı onayladı (24 Aralık 2026). Tarih veren her yanıt bunu `inceleme_notu` alanında söyler: «ajan incelemeli; hukukçu onaylı değil».
- **Sınama** (yerelde):
  - **Elle hesap:** her birini iki ajanın birbirinden habersiz, elle hesapladığı 134 örneğin hepsinde araç beklenen günleri verdi.
  - **Gerçek kararlar:** son günü mahkemenin yazdığı 46 kararda sayım mahkemenin gününü verdi. 28'inde tarihi aracın kendisi verdi; bunların ikisinde iki tarih çıkar, mahkemenin günü onlardan biridir. Kalan 18'inde araç tarih vermez, çünkü süre 2022'den önce bitmiş ya da başlangıç kuralın uygulandığı ilk günden eskidir; orada yalnız sayım kuralı sınandı. Kararlar beş süredendir: idari dava (16), hukuk davasında istinaf ve temyiz (16), idari yargıda istinaf ve temyiz (12), cevap dilekçesi (1), kabahat cezasına başvuru (1). Öbür 11 süre için karar bulunamadı: KVKK'nın altı süresi, cayma, malın teslimi, 6502 sayılı Kanuna göre verilen cezaya dava, indirimli ödeme ve ödeme emrine itiraz.
  - **Tutmayan kararlar:** aynı taramada 12 kararda mahkemenin yazdığı gün sayılan günden farklı çıktı; bunlar 46'nın dışındadır. 11'inde mahkeme daha geç bir gün yazmış. Birinde daha erken: mahkeme 7 Eylül 2024 Cumartesi'yi, araç 9 Eylül Pazartesi'yi verir. Olası nedenler: iki hafta yerine 15 gün sayılması (4), son gün yerine kesinleşme gününün yazılması (2), otuz gün yerine bir ay sayılması, hafta sonunun gözetilmemesi ve tatilden sonra biten süreye tatil uzamasının uygulanması (birer karar). Üçünün nedeni bilinmiyor. Nedenler ajan yorumudur, kararlarda yazmaz. Tarama tam sayım değildir, bu sayılardan oran çıkarılamaz (`gateway/test/hesap/gercek-kararlar-fark.json`).
  - **7 Eylül mü, 8 Eylül mü:** idari yargıda ara verme yüzünden uzayan sürede araç 7 Eylül'ü yazar, maddeden 8 Eylül'ün de okunabildiğini söyler (2577 m.8/3). İki okumanın ayrı gün verdiği beş kararda (2020, 2022 ve 2023) mahkeme 7 Eylül'ü yazmış; 8 Eylül diyen karar bulunmadı.
- **Bilinen boşluklar:**
  - **Vergi cezası numarasıyla sorulunca tarih gelmez.** `kanun_no: "213"` yazılırsa yanıt yolu söyler (vergi mahkemesinde dava, 213 m.377), ama hangi seçenekle yeniden sorulacağını yazmaz. Tarih için `sure: "idari_dava"`, `mahkeme: "vergi"` yazın, `kanun_no` alanını boş bırakın.
  - **Dava yolunu gösterip süresini yazmayan öbür kanunlarda** (ör. 4054, 5411) da tarih gelmez; yanıt okunacak maddeyi yazar.
  - **Kredi kartına taksitli internet alışverişinde cayma tarihsiz kalır.** Aracın açıklaması, taksitle satışta caymayı `listede_yok`a yönlendirir, çünkü oradaki süre daha kısadır (6502 m.17, m.18). Kart taksidinin taksitle satış sayılıp sayılmadığı kanunun metninden anlaşılmıyor; yönetmelik henüz okunmadı.

**Toplu iş (`toplu_sorgu`): 24 Aralık 2026, 23:47'den beri canlıdadır** (`a5c12cb3`). Tek çağrıda en çok 20 atfı doğrular, 10 arama yapar ve 10 madde ya da karar metni okur (toplam en çok 35 iş); her iş öbür araçların kendi işleviyle koşar. Yanıtın ilk alanı `dokum`, hangi işin yapıldığını, hangisinin neden yapılamadığını yazar: önce onu okuyun.

- **Bütün işler her zaman tek çağrıya sığmaz.** Bir çağrı canlı kaynaklara en çok 12 istek gönderir (karar araması ve okuması için en çok 3) ve 45 saniyede biter. Yetişmeyen işler `kalanlar`dadır; onu değiştirmeden yeniden gönderin.
- **`kalanlar`a girmeyen eksik iş:** kaynak yanıt verip kayıt vermediyse ya da bağlı değilse (`kayit_gelmedi`) aynı girdi aynı yanıtı alır, iş yeniden istenmez. Döküm hangisi olduğunu yazar. Hata kapınınsa (`kapi_hatasi`) iş `kalanlar`dadır, birkaç dakika sonra yeniden gönderin. Bu, kaydın olmadığını göstermez.
- **Tutmayan atfa aday:** atfın `konu`su yazılmışsa o konudan en çok 3 kayıt önerilir. Adayın sözünüzü desteklediği doğrulanmamıştır, metnini okuyun.
- **Konuyla mevzuat araması önce yalnız arşivde yapılır** (döküm bunu söyler). Orada eşleşen madde yoksa canlı kaynağa sorulur.
- **Bir oturumda aynı anda tek toplu iş koşar.** Arşivin aylık okuma sayacı 15 milyar satırı geçerse toplu iş hiç koşmaz, öbür araçlar çalışır.
- **Girmeyen araçlar:** `karsi_tez_tara`, `resmi_gazete_ara`, uyum araçları, `hesapla`, `kaynak_saglik`. Alıntı doğrulaması `kunye_dogrula` ile yapılır.
- **Canlıda ölçüldü** (`docs/olcum/2026-12-25-toplu-sorgu.md`): 10–12 atıflı yirmi taslağın denetimi ortanca 6 çağrı yerine 2 çağrıda bitti, en kötüsü 3. Süre neredeyse aynı kaldı (taslak başına ortanca 26 saniyeden 23'e). Aracın çekincesini ajan 10 denemenin 8'inde yanıtına taşıdı; hedef 9'du.

**Davranış değişikliği: `depth` yazılmayan `mevzuat_getir` ve `karar_getir`.** `12682505` ve önceki sürümlerde `depth` yazılmayan her çağrı yalnız künye ve özet döndürüyordu. Şimdi `madde` ile maddenin tam metni, `sorgu` ile ilgili bölümler gelir: **yanıt büyür.** İstemciniz küçük yanıt bekliyorsa `max_tokens` yazın (kesilen metin `devam_imleci` ile sürer) ya da özet için `depth: "skeleton"` verin.

**İlk sürümden sonra değişenler.** İlk sürümden (22 Aralık 2026 sabahı) aldığınız yanıtlar için:

- **Tek madde olarak aldığınız metinleri yeniden isteyin.** İlk sürüm, kaynağın madde listesinde o numarayı taşıyan ilk kaydı alıyordu. Ölçülen 38 kanunun 16'sında liste eski baskılar da taşıyor: 213 m.344 için 2008 metni geldi, oysa madde 2024'te değişti. Altı maddede numarayı iki ayrı kayıt taşıyor, başka bir madde gelmiş olabilir: Anayasa m.16 ve 35, HMK m.183, Gümrük Kanunu m.35 ve 165, Noterlik Kanunu m.71. Harfli maddeler hiç gelmiyordu. Kanunun tamamını isteyen çağrılar etkilenmedi.
- **Numarayla kanun araması kanunu getirmiyordu:** `<numara> sayılı` ile yapılan 12 aramanın 11'inde kanun ilk sayfada yoktu.
- **Düzey verilmeyen karar araması istinaf ve ilk dereceyi de tarıyordu.** Yeni ilk derece kararları yüksek yargı kararlarının önüne geçebiliyordu.
- **Karar özeti, incelenen mahkemenin hükmünü kararın sonucu gibi gösterebiliyordu.** Özetine dayandığınız kararı yeniden isteyin.
- **`kunye_dogrula` uydurma maddeyi çoğu kez yakalamıyordu:** 70 uydurma maddenin 64'ünde «yok» yerine `kaynak_erisilemedi` döndü. Yürürlükten kalkmış kanunu da tanımıyordu.

### 2.1 Reklam Kurulu, Rekabet Kurulu ve SPK (25 Aralık 2026, 20:04)

`kurum_karari_ara` ve `kurum_karari_getir` artık KVKK'nın yanında üç kurumu daha tanır: `reklam`, `rekabet`, `spk`. Etkin kaynak sayısı 5'ten 8'e çıktı. Yayının hemen ardından üçü de kapıdan canlıda ölçüldü (aşağıda). Reklam Kurulu kararlarının metni bu ölçümden sonra kapatıldı, 26 Aralık 2026'da yeni bir süzgeçle yeniden açıldı.

| Kurum | Ne gelir | Ne gelmez |
|---|---|---|
| `reklam` | 150–374 sayılı 225 basın bülteninin numarası, tarihi, resmî bağlantısı ve kararların metni | Kişiye götüren sözler: tanınmayan her sözcük `[…]` olur (aşağıda). Bülten kararların tam metni değil, özetidir |
| `rekabet` | Kurumun yayımladığı gerekçeli kararların metni (10.585 kayıt, 25 Aralık 2026) | Yayımlanmamış karar. Metin katmanı olmayan (taranmış) kararın yalnız künyesi ve bağlantısı gelir: 21 Aralık araştırması böyle 12 PDF yazar |
| `spk` | 2025 ve 2026 bültenlerinin künyesi, resmî bağlantısı ve süzülmüş metni | Kişi ve şirket adları, kişi listeleri, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları (aşağıda). Site 2025 öncesi için yıl sayfasına bağlantı vermiyor: eski bir yıl isterseniz kapı o yılın sayfasını dener. Sayfası olmayan yılda `kaynak_erisilemedi` döner (2031 ile denendi) |

**Reklam Kurulu kararlarının metni nasıl açıldı**

- **İlk ad gizleme canlıda yetmedi** (25 Aralık 2026). 10 bülten baştan sona tarandı. Açık kalan kişi adı hiç olmamalıydı, **52 yerde çıktı**; 3'ü işletme adının içindedir. Öbür 49 yerde 30 ayrı kişi vardır; okuyana göre 12'si kamuya mal olmuş (ünlü, sporcu, sanatçı), 18'i değildir ya da belirsizdir (üçü tanınmış iş insanı görünüyor). Bir kararda bir kişinin telefon numarası da bir yerde açık kaldı. Sayılar alt sınırdır: tarama her yazımı yakalamaz.
- **Yeni süzgeç ad aramaz, tersini yapar:** yalnız kapalı bir sözlükte bulunan hukuk ve ticaret sözcüklerini gösterir; tanımadığı sözcüğü ve maskeden artan sayıyı `[…]` yapar. Bu yüzden bilinmeyen bir ad da görünmez; bedeli, zararsız bazı ürün ve marka adlarının da gizlenmesidir. Tam metin için resmî bağlantıyı açın.
- **Kör sınav** (26 Aralık 2026): geliştirmede hiç okunmamış bültenlerin 1.218 kararında açık kişi verisi çıkmadı; kurayla seçilen 40 kararın 38'inde hüküm ve sonuç okunuyordu; 16 kararın metni hiç verilmedi. Okuyanlar yapay zekâ ajanlarıdır. Sınırlarıyla birlikte: `docs/olcum/2026-12-26-reklam-ad-sinavi.md`.

**SPK bülteninin metni** (27 Aralık 2026)

- **Bülten kararlarına bölünür:** `kurum_karari_getir` `sorgu` yazılmazsa içindekileri, konu yazılırsa o konunun geçtiği kararları, `depth: "full"` ile bütününü verir. Yaptırımın türü, dayanağı, tarihi ve tutarı görünür; tablodaki tutarın kime ait olduğu yazmaz.
- **Reklam'daki gibi yalnız bilinen sözcük gösterilir,** gerisi `[…]` olur. Şirketin adı da gizlidir; unvanından türünü söyleyen sözler kalır (`[…] Yatırım Menkul Değerler AŞ`). Adla ya da şirketle arama boş döner, bu karar olmadığını göstermez.
- **Yaptırım tablosunun satırları verilmez,** kişinin de şirketin de: Yaptırımlar bölümünde hiçbiri, öbür bölümlerde ceza, yetki iptali ya da tedbir gibi bir yaptırım sözü geçen kararınkiler. Yerine tabloda geçen farklı tutarlar ve süreler ile anılan maddeler gelir. Cümle içinde yazan ceza, adı gizlenerek verilir. Kişi listeleri ve ne olduğu anlaşılmayan tablolar da verilmez. Tamamı için resmî bağlantıyı açın.
- **Kör sınav** (27 Aralık 2026): geliştirmede okunmamış 10 bültende açık kişi verisi çıkmadı (`docs/olcum/2026-12-27-spk-ad-sinavi.md`). Okuyanlar yapay zekâ ajanlarıdır.

**Canlı ölçüm** (25 Aralık 2026, 20:07–20:21; `tools/kabul/kurum_kabul.py`, 20:04 sürümü). Genel sonuç **KALDI**: 10 ölçü geçti, 3'ü kaldı, 2'sine elle bakılacak.

| Sonuç | Ne görüldü |
|---|---|
| **Geçti** | **Rekabet:** 10 karar numarasının 10'u bulundu ve açıldı; sonuçsuz sorgu ve son sayfadan sonrası doğru yanıtlandı; sıfırsız yazılan numarada kapı öbür yazımı söyledi. **Reklam:** 225 bültenin hepsi listedeydi; üç bültenlik konu araması 14,8 saniye sürdü; 10 PDF ve 10 DOCX bültenin 19'unun metni okundu (eşik 19), hiçbiri resimli çıkmadı; gizlilik uyarısı 89 yanıtın hepsindeydi; bir bültenin başlığındaki söz o bülteni buldu. **Toplu iş:** metni verilmeyen iki belge künyesi ve bağlantısıyla geldi. **KVKK** yanıt vermeyi sürdürüyor. |
| **Kaldı** | **Rekabet, konu araması:** 5 konunun yalnız 2'sinde ilk karar konuyu taşıdı («Arama»). **SPK, liste:** 30 künyenin hepsi eksiksiz geldi, metin verilmedi; ama 2025 listesinde okunamayan bir satır olabilir (`ayristirma_kaymasi_olasi`; 67 bülten görüldü, 2025/64 yok). **Reklam, kişi adları:** yukarıda. |
| **Elle bakılacak** | **Olmayan belge:** olmayan Reklam ve Rekabet numarasına kapı «listede yok» diyor. SPK'da 2025/64 sorulunca yanıt, listenin eksik okunmuş olabileceğini de söylüyor. Olmayan yıl (2031) sorulunca kaynağın bozuk olduğu sanılabilir. **Henüz yapılmayanlar:** çağrı başına işlemci süresi, araçları ilk kez gören ajanla 10 soru ve yayından sonraki ilk sabahın kanaryası. |

**Arama**

- **Reklam Kurulu'nda konu, en yeni üç bültenin metninde aranır;** sonraki üçü `sayfa` ile istenir, hangi bültenlere bakıldığı yanıtta yazar. **SPK'da konu bültenlerin arasında aranmaz:** bülten listesi gelir, `filtre_yok_sayildi` uyarısı bunu söyler; konu, numarası bilinen bültenin içinde aranır (`kurum_karari_getir` ve `sorgu`). İkisinde de bülten numarası aranır (`374`, `2026/92`); Reklam Kurulu'nda yalnız sayı yazarsanız bülten numarası sayılır.
- **Rekabet Kurulu'nda sözü sitenin kendi araması arar:** önce karar metinlerinde, orada yoksa başlıklarda. Site tırnaksız sorguda sözcüklerin hepsi geçmeyen kararları da getirir; bu yüzden kapı birden çok sözcüklü konuyu önce tırnak içinde, tam ifade olarak sorar: `yeniden satış fiyatı` için 3.379 yerine 161 karar gelir (25 Aralık 2026, tek canlı deneme; kapı tırnağı kendisi koymadan önceki canlı ölçümde 5 konunun 2'sinde ilk karar konuyu taşımıştı). Tam ifade hiçbir metinde yoksa tırnaksız aranır; yanıt `sorgu_genisletildi` uyarısı taşır ve ilk kararlar konuyu taşımayabilir. Bütününü tırnağa aldığınız sorgu da böyle aranır. Tırnak sorgunun yalnız bir bölümündeyse, `+` ya da `-` yazdıysanız ya da tek söz `/` veya `-` ile bölünmüşse (`e-ticaret`) sorgu olduğu gibi gider ve aynı uyarıyı taşır. Baştaki `Rekabet Kurulu`, sondaki `kararları`, `emsal karar`, `hakkında` gibi sözler aranmaz; not atılan sözü yazar, konunun parçasıysa sorguyu tırnağa alın. `teşebbüs birliği kararları` konunun kendisidir, olduğu gibi aranır. Liste karar tarihi sırasında değildir; tarih süzgeci yalnız gelen sayfaya uygulanır.
- **Rekabet kararını numarasıyla ararken** toplantı numarasını sitedeki gibi yazın. `26-4/70-31` ile `26-04/70-31` aynı karardır, ama sitenin araması sıfırsız yazımı bulmadı: böyle olunca «listede yok» notu öbür yazımı söyler, onunla yeniden sorun. Site karar döndürür ama aranan numara aralarında yoksa yanıt «yok» demez: `kaynak_erisilemedi` ve `indeks_yok` döner, not kaç karar geldiğini ve resmî arama adresini yazar.

**Okuma**

- **Reklam bülteni istenirse** kararların süzülmüş metni, numarası, tarihi ve resmî bağlantısı gelir. Karar sınırı bulunamayan bültende (ör. yalnız para cezası tablosu) metin verilmez, nedeni yazar. `kurum_karari_getir`, `karar_getir`, `toplu_sorgu` ve `tr://kurul/reklam/374` adresi aynı yanıtı verir.
- **Bir sayfası resim olan Rekabet kararında yanıt bunu söyler** (`govde_resim_olabilir`; künyede ayrıca `tamlik: "kismi"`). PDF'te ölçüt öbür kaynaklarınkidir (§2). Word belgesinde (DOCX) sayfa sınırı yazmaz: büyük resim, yazının çokluğuna bakılmadan uyarı verir.
- **Metni resim yüzünden hiç verilemeyen kararda da** (taranmış karar) aynı uyarı gelir; yanıtta yalnız künye ve resmî bağlantı vardır. Uyarı yoksa «metni okunamadı» denen belge bozuk, şifreli ya da okunmayan biçimdedir; ölçütün kaçırdığı bir resim de olabilir. Okunan yazıda istenen numara yoksa not iki olasılığı da yazar: numara resimde kalmıştır ya da bağlantı başka bir belgeyi açıyordur.
- **Metni verilmeyen ya da okunamayan belge `toplu_sorgu`da bitmiş iştir:** künyesi ve resmî bağlantısı işin satırında gelir, döküm metnin verilmediğini ya da okunamadığını yazar. Yeniden göndermek gerekmez.
- **Her kuruma 5 saniyede bir istek gider.** Art arda sorulan belgeler sırasını bekler; süre yetmezse çağrıyı yineleyin, okunanlar yeniden indirilmez.

**Kişi adları**

- **Reklam Kurulu bülteninde** kişi ve işletme adları `[…]` olarak gelir. Resmî bağlantı bültenin kendisini açar, orada adlar açıktır.
- **Rekabet Kurulu kararı yayımlandığı gibi gelir:** kurul üyesi, raportör, temsilci ve gerçek kişi olan taraf ya da başvuran adları metindedir. Devralmada hisse alan kişinin adı başlıkta da geçebilir.

**Bilinen sınırlar**

- **Dar resim uyarı vermez** (Rekabet). Eni sayfanın yarısından az olan resimler, toplamı sayfanın dörtte birini bulmadıkça sayılmaz; üst ve alt kenardaki %15'lik şeritte kalan ya da sayfa boyunun %2'sinden ince olan geniş resim de öyledir. Orada kalan yazı uyarısız eksik kalır.
- **DOCX'te ölçü aynıdır, resmin yeri bilinmez.** Eni sayfanın yarısını bulan ya da sayfanın dörtte birini kaplayan resim uyarı verir; sayfanın üstündeki geniş bir görsel de sayılır. Küçük resimler, ilkiyle sonuncusu arasında 1.000 harften az yazı varsa aynı sayfada sayılıp toplanır (parça parça taranmış sayfa, yan yana görseller); arada daha çok yazı varsa toplanmaz. Boyu okunamayan resim büyük sayılır. Belgenin içine gömülmüş başka belge okunmaz; varsa aynı uyarı verilir. **Uyarı vermeden eksik kalan yazı:** resimle doldurulmuş eski (VML) şekil, eski WordArt yazısı, üst ve alt bilgi, dipnotlar. Canlıda okunan 10 DOCX bültenin hiçbirinde resim uyarısı çıkmadı; uyarının gerçek bir resimli DOCX'te doğru çalıştığı henüz görülmedi.
- **Kararın dava sonucu görünmez.** Karar iptal edilmiş ya da değişmiş olabilir; kapı bunu bilmez ve aramaz.
- **`kunye_dogrula` kurul kararını tanımaz.** Numarasını bildiğiniz kararı `kurum_karari_ara` ile arayın.
- **SPK toplamı alt sınırdır.** `kaynak_saglik`teki sayı (30) yalnız ilk sayfayı sayar.
- **Kabul betiğinin K2 maddesi bu üç kurumu da sınar** (§5); son K2 koşusu üç kurumun yayınından öncedir. Ayrıntılı ölçümleri ayrı betiktedir (`tools/kabul/kurum_kabul.py`) ve canlıda koştu (yukarıda). Reklam metni 26 Aralık 2026'da yeniden açıldığı için metne bakan beş ölçü (L2–L6) yeniden koşar.

**Saklama.** Okunan karar metni (Rekabet; Reklam'da süzülmüş metin) en çok 12 saat önbellekte kalır. Künye kaydı 30 gün durur; künye yeniden gösterilince 7 günden eski kaydın süresi baştan başlar. Kapı ham kopya tutmaz, arşive almaz.

**İzin.** Kullanıcı bu üç kaynağın eklenmesini 24 Aralık 2026'da onayladı; **hukukçu onayı yoktur** (`docs/izinler/`). Üç sitede de robots.txt yayımlanmamış, kullanım koşulları tam bilinmiyor. Üç sitenin de altında genel bir hak saklama satırı var («Tüm Hakları Saklıdır» gibi): bu satır ilk soruda yer almıyordu, ayrıca soruldu; kullanıcı 25 Aralık 2026'da üç kaynağın bu satıra rağmen, **yalnız kendi kullanımı için** açılmasını onayladı. Bu bir izin ya da hukuki görüş değildir: satır duruyor. Üç kaynak ürün olarak başkasına sunulmadan önce kurumlardan izin istenir (§9).

**Değişmeyenler.** KVKK yanıtları, `mevzuat_ara` ve öbür araçlar aynıdır. `karar_ara` bu üç kurumda arama yapmaz.

**Günlük kanarya** olağan günde her siteye 1 istek gönderir, geçici hatada 60 saniye sonra bir kez daha: üç siteye toplam 3, en çok 6. Ocakta SPK'nın yeni yıl sayfası yoksa ya da boşsa önceki yılınki de istenir: SPK'ya 2, en çok 4; toplam 4, en çok 8. İlk kanaryaya kadar `kaynak_saglik` üçünde de `kanarya_yok` uyarısı verir.

### 2.2 On kurum daha (25 Aralık 2026, 22:22)

`kurum_karari_ara` ve `kurum_karari_getir` dokuz kurumu daha okur; Uyuşmazlık Mahkemesi `karar_ara` ve `karar_getir`dedir. Etkin kaynak sayısı 8'den 18'e çıktı. İki kaynağın kararları 25 Aralık 2026 akşamı kişi adı için okundu; **ikisinde de birer kararda açık ad çıktı ve ikisinin de metni o akşam kapatıldı** (Barolar Birliği'nde on, Uyuşmazlık Mahkemesi'nde yirmi karardan biri); 26 Aralık'ta yeni süzgeçle açıldılar (§2.4). Kapı bu kurumlarla 25 Aralık 2026, 22:22'de yayımlandı; **canlıdaki sonuçları tek tek buraya yazılmadı** (Uyuşmazlık Mahkemesi'nin on eski kararı kapıdan okundu). Yayından önce her kurumun kaydedilmiş gerçek liste sayfası ve yalnız birer belgesi (Uyuşmazlık Mahkemesi'nin on kararı) ağsız okundu. RTÜK ve Barolar Birliği sitelerinin araması hiç denenmedi: sözleri, numarayı ve tarih aralığını nasıl eşleştirdikleri bilinmiyor (`docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`).

| Kurum | Ne var (24 Aralık 2026) | Metin | Numara ve tarih |
|---|---|---|---|
| `cigm`, Ceza İşleri Genel Müdürlüğü | 31 genelge | Okunur (bakılan tek genelge metindi) | Numara var; listede tarih yazmaz |
| `higm`, Hukuk İşleri Genel Müdürlüğü | 11 genelge | Bakılan tek genelge taramaydı: yalnız künye ve bağlantı | Numara yalnız birinde yazar, tarih hiçbirinde |
| `bilirkisilik`, Bilirkişilik Daire Başkanlığı | 3 genelge | Bakılan tek genelge taramaydı: yalnız künye ve bağlantı | Numara var; listede tarih yazmaz |
| `arabuluculuk`, Arabuluculuk Asgari Ücret Tarifesi | 2020–2026 yıllarının 7 tarifesi | Okunur, **ücret cetveli dışında** (aşağıda) | Yılıyla istenir (`2026`); listede tarih yazmaz |
| `hsk`, Hâkimler ve Savcılar Kurulu | 7 ilke kararı | Okunur (bakılan tek karar metindi) | İkisi de yazmaz |
| `yuksekogretim`, YÖK | 9 usul ve esas, tüzük ve yönetmelik | Okunur (bakılan tek belge metindi) | Numara yazmaz; tarih yalnız metindeki değişiklik notlarında |
| `csgb`, Çalışma Bakanlığı | 7 kamu toplu sözleşmesi; 2020–2021 dönemi kurumun listesinde yok | **Verilmez** | Dönemiyle istenir (`2026-2027`); listede tarih yazmaz |
| `rtuk`, RTÜK | Üst Kurul kararları; liste 510 sayfa, sayfada 30 karar | **Verilmez** | İkisi de var |
| `tbb`, Türkiye Barolar Birliği | Disiplin Kurulu kararları, sayfada 10; toplamı ölçülmedi | **Verilmez** | İkisi de var |

**Arama**

- **Yedi kurumun sitesinde arama yoktur: sözcükler yalnız belge başlıklarında aranır,** belgenin metnine bakılmaz (`cigm`, `higm`, `bilirkisilik`, `arabuluculuk`, `hsk`, `yuksekogretim`, `csgb`). Her yanıt bunu yazar. Hiçbir başlık uymazsa ve liste en çok 10 belgelikse listenin kendisi gelir; not, bunun eşleşme olmadığını söyler.
- **Barolar Birliği'nde sorgu sitenin arama kutusuna gider:** konuya, karar numarasına ve esas numarasına bakar, kararların metnine bakmaz. Bir numara bir kararın karar, başka birinin esas numarası olabilir: karar numarası uyan verilir, öbürünü `eslesme_belirsiz` uyarısı ve not söyler. Esas numarasıyla aramak için `E. 2026/…` yazın. Tam künyede (`E. … K. …`) karar numarası aranır; yazdığınız esas numarası kararınkine uymuyorsa yanıt söyler. **Tarih süzgeci sitenin bütün kararlarına değil, yalnız gelen sayfaya uygulanır** (sayfada en çok 10 karar): boş dönerse «o tarihte karar yok» demek değildir, `sayfa` ile ilerleyin.
- **Genelgenin yalnız ana numarasını yazarsanız** (`5`) ve listede yalnız bölümleri varsa (`5/1`, `5/2`), arama hepsini `eslesme_belirsiz` uyarısıyla verir; `kurum_karari_getir` belge açmaz, adayların kimliğini yazar.
- **RTÜK'te arama kurumun kendi formuna gider:** konu, metinde geçen söz, karar numarası (`2026/45-5`) ve tarih aralığı. **Yalnız ilk 30 sonuç alınır;** gerisi için sözcükleri ya da tarih aralığını daraltın. Üyelerin şerhleri (karşı oy) aranmaz. Site tarih aralığını uygulamazsa aralığın dışındaki kararlar çıkarılır, yanıt bunu söyler. Kararın metni okunmadığından yanıt, sözün kararda geçtiğini doğrulayamaz.
- **Site aramayı uygulamadan kendi listesini vermiş olabilirse** yanıt `filtre_yok_sayildi` uyarısı taşır. Barolar Birliği'nde konuda ve numaralarda aranan sözlerin hiçbiri yazmıyorsa düşer. RTÜK'te ancak aramasız liste son 12 saatte okunduysa anlaşılır: uyarının olmaması aramanın uygulandığını göstermez.
- **Boş dönen arama «karar yok» demek değildir.** Sayfada okunamayan satır olabilirse ya da listede numarası yazmayan belge varsa, bulunamayan numara için yanıt «yok» demez: `kaynak_erisilemedi` ve `indeks_yok` döner.
- **Yeni `tur` süzgeci** belgenin türünü seçer (`karar`, `genelge`, `tarife`, `rehber`, `duyuru`). Her kurum tek tür taşır: başka tür yazarsanız süzgeç uygulanmaz, yanıt bunu söyler ve sonuçları yine verir.

**Okuma**

- **Arabuluculuk tarifesinin saatlik ücretleri ve yüzdeleri resimdir; metinde görünmez.** 2026 tarifesinde böyleydi, öbür yıllar bilinmiyor. Metindeki tutarlar yalnız asgari ücrettir. Kurumun her yanıtı bunu yazar: ücreti `resmi_link`teki cetvelden okuyun.
- **RTÜK kararının metni verilmez,** çünkü kararlarda haberde anılan kişilerin adları işaretsiz geçebiliyor ve kapı onları gizleyemez. Numara, tarih, konu ve resmî bağlantı gelir.
- **Barolar Birliği kararının konusu, gerekçesi ve sonucu verilir;** tanınmayan sözler `[…]` olur, şikâyet ve savunma anlatımı çoğu kez verilmez (§2.4). Numara, tarih ve resmî bağlantı da gelir.
- **Kamu toplu sözleşmesinin metni verilmez:** bakılan dosya 30,8 MB'lık taramaydı; kapı en çok 20 MiB okur, taranmış sayfayı hiç okumaz.
- **Taranmış genelgenin yalnız künyesi ve resmî bağlantısı gelir** (`metin_durumu: "okunamadi"`). Hukuk İşleri'nin ve Bilirkişilik'in bakılan birer genelgesi böyleydi; öbürleri bilinmiyor.
- **Açılan belge istenen belge değilse metni verilmez.** Genelge ya da tarife kendi numarasını (tarife yılını) başka yazıyorsa yanıt hata döner. Genelgenin ya da tarifenin numarası okunamıyorsa metin yeni `kimlik_dogrulanamadi` uyarısıyla gelir: resmî bağlantıdan doğrulayın.
- **Numarası yazmayan belge kimliğiyle açılır** (`hsk:b…`, `higm:b…`, `yuksekogretim:b…`; aramadaki `kimlik`). Kimlik dosyanın adresinden kurulur: kurum belgeyi yeni adla yüklerse değişir, eskisi «listede yok» der.

**Uyuşmazlık Mahkemesi (`uyusmazlik`).** Esas no, karar no, tarih, resmî bağlantı ve kişi adları gizlenmiş metin gelir.

- **Özet, olay, gerekçe ve sonuç verilir;** taraf ve vekil satırları, heyet, imza ve karşı oy verilmez. Mahkeme tarafları baş harfle yazıyor, ama eski yıllarda atladığı görüldü (25 Aralık 2026); bu yüzden tanınmayan her söz `[…]` olur (§2.4). Bölümleri tanınmayan kararın metni verilmez.
- **Okunan metin saklanmaz:** her okuma siteye yeni bir istektir.
- **Arama kararın tam metninde yapılır:** bir kararın neden çıktığını künyeden göremezsiniz; aranan söz gizlenen bölümde de geçiyor olabilir. Karara dayanmadan önce resmî bağlantıdaki metni okuyun.
- **Kimlik esas ve karar numarasını birlikte taşır** (`uyusmazlik:2026-12:2026-34`), çünkü aynı esas numarasını iki karar taşıyabilir. Yalnız esas numarası yazılırsa (`uyusmazlik:2026-12`) kapı siteye sorar ve bulunan kararların hepsini kimlikleriyle sayar. İki numarası da aynı olan iki karar çıkarsa ikisi de gelir; tarihlerinden ve resmî bağlantılarından ayırın.
- **Kimliğiyle istenen kararın künyesi saklı değilse** kapı onu esas numarasıyla arar (iki istek). Aramada çıkmayan numaraya künye verilmez. Karar numarası ya da tarihi boş ya da okunamaz olan künye aramada da kimlikle istendiğinde de uyarıyla gelir.
- **Başında sıfırla yazılmış numara (`2021/077`) bulunamayabilir:** kapı numarayı sıfırsız arar, sitenin bunu eşleştirdiği denenmedi. Boş dönen numara araması bunu yazar.
- Yalnız istenince aranır (`karar_ara`, `mahkeme_duzeyi: ["uyusmazlik"]`).
- **Sitenin ilk 20 sonucu gelir,** sonraki sayfa istenemez. Numara araması da sayfayı doldurursa yanıt ardına bakılmadığını yazar: aynı numarayı taşıyan başka karar olabilir. Tarih ve daire süzgeci yoktur; yazarsanız yanıt uygulanmadığını söyler. Her arama siteye iki istektir, `toplu_sorgu` da ikisini sayar. Sitenin araması hiç denenmedi.
- **Resmî bağlantı mahkemenin kendi PDF'ini açar:** açık kalmış ad ve her sayfada yazan UYAP erişim kodu orada durur.

**Kişi adları.** Kapı Uyuşmazlık Mahkemesi ve Barolar Birliği dışında bu kurumlarda ad gizlemez. RTÜK'ün konu satırı kurumun yazdığı gibi gelir.

**Bilinen sınırlar**

- **Kurumun adını sorguya yazmayın,** `kurum` alanı yeter: ad başlıkta aranır. Genelgede «166 sayılı genelge» bulunur; kurumun tam adıyla yazılan da («Ceza İşleri Genel Müdürlüğünün 166 sayılı genelgesi»). Kısaltmayla yazılan (`CİGM 166`) numara olarak okunmaz.
- **`kunye_dogrula` bu kararları tanımaz.** Numarasını bildiğiniz kararı kurumun kendi aramasıyla arayın.
- **Kararın ya da genelgenin sonradan kaldırıldığı görünmez.** Kapı, kurumun bugünkü listesinde duranı verir.
- **Adalet Bakanlığı'nın dört dairesi** (`cigm`, `higm`, `bilirkisilik`, `arabuluculuk`) **tek sırayı paylaşır;** üçüncü grupta BEDK, cezaevi istatistikleri ve dört mahkemenin raporları da o sıraya girer. Onuna birden 5 saniyede bir istek gider.
- **Kabul betiğinin K2 maddesi bu on kurumu da sınar** (§5): Uyuşmazlık Mahkemesi'nde bir arama, öbürlerinde sorgusuz liste; Uyuşmazlık Mahkemesi, RTÜK ve Barolar Birliği'nde ayrıca hiçbir kararda geçmeyen bir söz. RTÜK ve Barolar Birliği'ne birer çok sözcüklü konu da sorulur: siteleri sözcüklerin hepsini aramıyorsa ilk karar konuyu taşımaz. Metin okumayı ve aramanın doğru kararı bulduğunu sınamaz; canlıda henüz koşulmadı.

**Saklama.** Dokuz kurumun okunan metni ve listesi en çok 12 saat önbellekte kalır. Künye kaydı 30 gün durur (§2.1). Kapı ham kopya tutmaz, arşive almaz.

**İzin.** Kullanıcı bu dokuz kurumun ve Uyuşmazlık Mahkemesi'nin eklenmesini 24 ve 25 Aralık 2026'da, sitelerdeki «Tüm hakları saklıdır» satırına rağmen, **yalnız kendi kullanımı için** onayladı; **hukukçu onayı yoktur** (`docs/izinler/`). Bu bir izin ya da hukuki görüş değildir. robots.txt yalnız YÖK'te yayımlanmış, yasak içermiyor; kullanım koşulları tam bilinmiyor. Ürün olarak başkasına sunulmadan önce kurumlardan izin istenir (§9).

**İlk üç kurulda bir değişiklik (§2.1).** Site aranan sözü, yılı ya da sayfa numarasını düşürüp başka bir listeye yönlendirirse yanıt artık hatadır (`kaynak_erisilemedi`, not `arama_yonlendirildi`): önceden o listenin belgeleri, söz uygulanmamış olsa da sonuç gibi gelebilirdi. Öbür yanıtlar değişmedi.

**Günlük kanarya** her siteye 1 istek gönderir, geçici hatada 60 saniye sonra bir kez daha: on kuruma toplam 10, en çok 20. İlk kanaryaya kadar `kaynak_saglik` onunda da `kanarya_yok` uyarısı verir.

### 2.3 Üçüncü grup: üç kurum, genel emirler, belediye yönetmelikleri ve resmî veriler

Yirmi dört kaynak eklendi: TİHEK, KGK, BEDK, üç valiliğin genel emirleri ve dört büyükşehir belediyesinin yönetmelikleri `kurum_karari_ara` ve `kurum_karari_getir`dedir, on dört resmî veri kaynağı yeni `resmi_veri` aracındadır (araç sayısı 19). **Canlı kabul (26 Aralık 2026, 05:55–06:10):** yirmi dört kaynağın hepsi listesini ve bir belgesini ya da künyesini verdi; metni kapalı olanların hiçbirinden metin gelmedi; UNTC'nin on altı sözleşmesinin hepsi açıldı. **HCCH'nin dokuz sözleşmesinin dokuzu da açılır:** 05:54 sürümünde üçü (yetki anlaşması 98, nafaka 131, yabancı kararların tanınması 137) tablo başlığı başka yazıldığı için açılmıyordu; 07:42 sürümünde düzeldi ve 08:08'de canlıda dokuzu birden denendi. Türkiye nafaka sözleşmesine taraf görünüyor (1 Şubat 2017'den beri yürürlükte), 98 ve 137'nin tablosunda yok. Gaziantep'in dört belgesinden biri taranmıştır, yalnız künyesi gelir. Yayından önce kaydedilmiş gerçek sayfalar ağsız okunmuştu (`docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`; HCCH, UNTC, TBMM ve CELLAR ikinci raporda; CLOUT `docs/olcum/2026-12-25-clout.md`de).

**`resmi_veri` hukuki dayanak vermez.** Kanun ve karar olmayan resmî veriyi okur; her yanıt kaynağına göre bunu yazar. Antlaşmanın bağlayıcılığını Resmî Gazete'deki onaydan doğrulayın. AB mevzuatı, ABAD kararı ve CLOUT'taki yabancı kararlar antlaşma değildir: Türkiye'de kendiliğinden bağlayıcı olmazlar.

| Kaynak | Ne var (24–25 Aralık 2026) | Metin | Tarih |
|---|---|---|---|
| `tihek` | 5.105 Kurul kararı, sayfada 10 | Kişi adları gizlenerek verilir (§2.4) | Listede yalnız yıl; metni okunan kararda gün |
| `kgk` | bu yılın 24 duyurusu | **Verilir**; ikisinin yalnız başlığı var | Var |
| `bedk` | tek künye: kurumun karar kitabı | Verilmez: kitap açılmadı | Yazmaz |
| `sanliurfavalilik` | en yeni 10 genel emir | **Verilir** | Listede yıl yazmaz, boş |
| `mersinvalilik` | 23 genel emir (2015–2026) | Verilemez: belgelerin yolu `robots.txt` ile yasak | 22'sinde var |
| `giresunvalilik` | 11 genel emir, 6'sında numara var | Verilemez: aynı neden | Yazmaz |
| `kayseribelediye` | 85 belge: belediyenin yönetmelikleri ve merkezî yönetmeliklerin kopyaları | **Verilir**; taranmış belgede yalnız künye | Yazmaz |
| `gaziantepbelediye` | 4 yönetmelik | **Verilir**; taranmış belgede yalnız künye | Yazmaz |
| `bursabelediye` | 50 yönetmelik, hepsinde belge kodu var | **Verilir** (26 Aralık 2026'dan beri); «Hizmete Özel» damgalı ya da bir sayfası resim olan belgede yalnız künye | Var; hangi gün olduğu yazmıyor |
| `denizlibelediye` | 162 belge: 109 yönerge, 53 yönetmelik | **Verilir** (26 Aralık 2026'dan beri); 162 belgenin yalnız biri okundu | Yazmaz |
| `ab_baskanligi` | 100 belge: Ankara Anlaşması, Katma Protokol, Ortaklık Konseyi kararları, ilerleme raporları, katılım ortaklığı | **Verilir** | Listede yazmaz |
| `hcch` | dokuz Lahey sözleşmesinin taraf tablosu | Tablo verilir; sözleşmenin ve çekincenin metni yok | İmza, onay ve yürürlük günleri tabloda |
| `untc` | 16 BM insan hakları sözleşmesi ve protokolü | Sorulan devletin satırı verilir; bütün tablo, sözleşmenin ve çekincenin metni yok | İmza ve onay günleri satırda |
| `cellar` | AB antlaşmaları, uluslararası anlaşmalar, AB mevzuatı, ABAD kararları ve hukuk sözcüsü görüşleri | Mevzuat, antlaşma ve anlaşmada **verilir**, İngilizce; yaptırım işleminde yalnız kişi anmayan maddeler, başkasında kişi listeleyen ekler dışındakiler. ABAD belgesinde ve atama kararında verilmez: EUR-Lex bağlantısı gelir | Var; sunucudaki gün yanlış olabilir, belgeden doğrulayın |
| `clout` | Viyana Satım Sözleşmesi'ni (CISG) uygulayan 1.075 yabancı mahkeme ve hakem kararı; Türkiye yazan karar yok | Verilmez: maddeler, ülke ve özetin BM sitesindeki bağlantısı gelir | Yalnız 74 kararda |
| `tbmm` | raporlar, parti programları, kitaplar, basılmış eski tutanaklar; bir sayfada 20 kayıt | Verilmez: dosya, özet ve yazar okunmaz | Çoğunda yalnız yıl |
| `izmir_acik_veri` | 254 veri kümesi | Kümenin sayfası verilir, dosyaların içeriği okunmaz | Kaydın son değiştiği gün, verinin dönemi değil |
| `ankara_meclis` | 1.226 sayfa, sayfada 20 karar | Verilmez | Var |
| `disisleri_arsiv` | 17 kurucu antlaşma, çoğu Fransızca | Verilmez: bakılan iki dosya taramaydı | 16'sında var |
| `cte_istatistik` | 6 istatistik dosyası | Verilmez (aşağıda) | Listede yazmaz |
| `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam` | 7, 10, 7 ve 4 yıllık faaliyet raporu | Verilmez: okunan üç raporda görevli adları geçiyor, Adana'nınki okunmadı; yanıt nedenini yazar | Yalnız raporun yılı, adında |

**Üç kurum**

- **TİHEK'te arama kurumun kendi formuna gider:** söz, karar numarası (`2026/95`) ve yıl aralığı. Künye karar türünü ve kurumun kısa özetini taşır; özetteki «…» kurumun kapattığı addır, «[…]» süzgecimizin gizlediği sözdür. Metinde konu, inceleme süreci, mevzuat, gerekçe, karar ve ayrılabiliyorsa karşı oy verilir; başvuran, muhatap, heyet ve imza verilmez (§2.4). Sitenin sözü kararın metninde arayıp aramadığı bilinmiyor. Boş sonuç «karar yok» demek değildir, yanıt bunu yazar.
- **KGK'de yalnız duyurular vardır, kurul kararı yoktur.** Sayfa içinde bulunulan yılın en yeni 50 duyurusunu gösterir; kapı bunların 24'ünü verir. Sınav, personel ve yaptırım duyuruları kişi listesi taşıyabildiği için, standartların kendisi de duyuru olmadığı için verilmez. Sözcükler yalnız başlıkta aranır. **Ocak ayında liste kısadır:** yılın ilk duyurusu çıkana kadar sonuç boş gelir, yanıt nedenini ve sayfanın adresini yazar.
- **BEDK kararlarını tek tek yayımlamıyor,** yalnız bir kitapta topluyor. Ne sorulursa sorulsun kitabın künyesi ve resmî bağlantısı gelir.

**Genel emirler**

- **Yalnız bu üç il vardır.** Başka ilin emri sorulursa kapı onu bilmez; «emir yok» demez.
- **Listede yazması emrin yürürlükte olduğunu göstermez;** valilikten doğrulayın. Şanlıurfa'da emrin metninde bitişi açıkça yazıyorsa not onu söyler.
- **Şanlıurfa'nın sayfası yalnız en yeni on emri gösterir.** Eskisi resmî sayfadadır.
- **Tarih süzgeci Şanlıurfa ve Giresun'da işe yaramaz:** listeleri tarih yazmaz. Numarayla ya da konuyla arayın.
- **Mersin'in sayısı adres keşfindekinden (26) azdır:** üç satır belge değil, numarasız alt sayfadır, listeye alınmaz. Bir emrin başlığı listede yarım görünür.

**Belediye.** Kayseri, Gaziantep, Bursa ve Denizli'nin yönetmelikleri, Ankara'nın meclis kararları ve İzmir'in veri kümeleri vardır. Öbür belediyelerin kararı ve yönetmeliği kapıdan gelmez.

- **Yönetmelik belediyenin sitesindeki hâliyle gelir:** değişikliğini ve yürürlüğünü belediyeden doğrulayın. Sorgu yalnız başlıkta aranır; bulunmaması «yönetmelik yok» demek değildir.
- **Kayseri'de merkezî yönetmeliklerin kopyaları da durur** ve eski olabilir (okunan on belgenin dördü): güncel metin `mevzuat_ara`dadır.
- **«Hizmete Özel» ya da benzeri bir gizlilik sözü yazan belgenin metni verilmez,** künyesi ve nedeni gelir. Damganın görülemeyeceği belgede de (bir sayfası resim olan PDF, Word dosyası) böyledir. Şeride resim olarak basılmış damga ya da ara sayfanın sıkışık üst bilgisi yine de gözden kaçabilir: metinle gelen not bunu söyler, şüphede resmî belgeyi açın.
- **Denizli'de 162 başlığın 136'sı yalnız birim adıdır.** Konuya uyan birim adı o birimin görev düzenlemesidir, konunun kuralı değildir; yanıt bunu yazar. Sitede `http` yazan 52 bağlantı `https` verilir, açıldıkları henüz denenmedi.
- **Ankara'da kararın özeti verilmez:** gün, karar numarası ve resmî bağlantı gelir. **Konuya göre arama yoktur.** Özetlerde kişi adı geçebiliyor (sokağa, parka verilen adlar); ad geçeni ayıklayan kural görülmemiş sayfalarda sınandı, bir özette açık kişi adı kaldı. Bu yüzden özetler bütünüyle kapalıdır.
- **Ankara sayfa sayfa okunur,** yeniden eskiye. Karar numarası ve gün yalnız istenen sayfada aranır: bulunmaması «karar yok» demek değildir. Kimlikle açarken kararın sayfasını da yazın.
- **İzmir yalnız kümenin kısa adında aranır** (`izban-elektrik-tuketimi` gibi); başlığa ve açıklamaya bakılmaz. Bulamazsanız yakın anlamlı tek sözle ya da sorgusuz deneyin. Meclis üyeleri kümesi kişi listesi olduğu için verilmez. Lisansı CC BY 4.0'dır, «aksi belirtilmedikçe»: kümenin kendi lisansı künyesinde yazar.

**Uluslararası belgeler**

- **AB Ortaklık Konseyi kararlarını numarayla arayın** (`1/95`): başlıklarında konu yazmaz. AB'nin kendi mevzuatı ve ABAD kararları burada değil, `cellar`dadır.
- **1/80 sayılı Karar'ın dosyasında harfler bozuk çıkıyordu** (`ü` yerine `¸`); kapı onları geri çevirir, belgenin sözü değişmez. Okunamayan harf kalırsa yanıt söyler. Öbür 99 belge açılmadı: taranmış olanın yalnız künyesi gelir.
- **AB mevzuatını ve ABAD kararını (`cellar`) numarayla arayın:** CELEX, işlem numarası (`2016/679`) ya da dava numarası (`C-311/18`). Sözle arama yalnız İngilizce başlıkta yapılır. Tasarı ve düzeltme yoktur; resmî Türkçe metin de yoktur. Metni açmak için `kimlik` ile birlikte `sorgu`ya bölümü yazın: `article 17` (`madde 17`), `annex III` (`ek III`), `recital 47` (`gerekçe 47`), birkaç madde (`article 12-14`; en çok beş), bölüm (`chapter III`: madde listesi, kısaysa metni; ekin içindeki bölüm: `annex VIII section C`) ya da İngilizce söz (`right to erasure`); sorgu yazılmazsa içindekiler ile metnin başı gelir. Verilen, tarihi gelmiş ve metni okunabilen en yeni birleştirilmiş sürümdür, yoksa ilk yayımlanan metindir; hangisi olduğu ve atlanan sürüm notta yazar. Çok büyük belgenin ekleri verilmez. Birleştirilmiş sürüm bilgi amaçlıdır, bağlayıcı olan AB Resmî Gazetesi'ndeki metindir. İlk metin ve daha yenisi okunamayan sürüm `metin_eski_olabilir`, künyesi yürürlükten kalktığını yazan işlem `mulga_mevzuat` uyarısı taşır.
- **HCCH dokuz sözleşmeyle sınırlıdır:** apostil, tebligat, delil, çocuk kaçırma, evlat edinme, velayet ve koruma, yetki anlaşması, nafaka, yabancı kararların tanınması. Türkiye başka Lahey sözleşmelerine de taraf olabilir. Çekincenin yalnız varlığı görünür. HCCH bilginin ticari amaçla çoğaltılmasına izin vermiyor; kullanıcı bunu bilerek yalnız kendi kullanımı için onayladı.
- **UNTC on altı BM insan hakları sözleşmesi ve protokolüyle sınırlıdır:** ırk ayrımcılığı, ikiz sözleşmeler, CEDAW, işkence, çocuk ve engelli hakları. Devlet yazılmazsa Türkiye'nin satırı gelir; başka devlet kimliğin sonuna İngilizce adıyla yazılır (`untc:IV-4:Germany`). Çekincenin yalnız varlığı görünür. BM ticari kullanımı, satmayı, yeniden dağıtmayı ve derlemeyi yasaklıyor: bütün tablo verilmez. Kullanıcı kaynağı yalnız kendi kullanımı için onayladı; ona sorulan soruda yalnız ticari yasak yazıyordu.
- **CLOUT'u CISG maddesi (`CISG 35`), ülke, yıl ya da CLOUT numarasıyla arayın;** konu aranmaz. Dava adı kişi adı taşıyabildiği için verilmez. Kararın özeti BM'nin sitesinde (`docs.un.org`) okunur, kapı oraya istek göndermez. BM'nin koşulu UNTC'dekiyle aynıdır: yalnız kişisel ve ticari olmayan kullanım; satış, yeniden dağıtım ve derleme yok. Kullanıcının onayı da aynı soruyadır.

**TBMM Kütüphanesi'nin açık arşivi**

- **Kanun teklifi, kanun gerekçesi ve güncel Genel Kurul tutanağı yoktur;** yanıt mevzuat araçlarına yönlendirir.
- **Sorgu zorunludur.** Aramayı site yapar: söz başlıkta geçmeyebilir, son eklenen yayın öndedir.
- **Başlıktaki kişi adı:** « / » işaretinden sonraki yazar adı verilmez ve bu söylenir; kitabın konusu olan kişinin adı kalır. Ayırt edilemeyen biçimler `docs/izinler/tbmm-2026-12-25.md` §5'tedir.

**Cezaevi istatistikleri yalnız künye ve bağlantıdır:** bakılan dosyada hangi sayının hangi sütuna ait olduğu metinden belli olmuyor ve dosya «hizmete özel» hazırlandığını yazıyor. Kullanıcı içeriği istemedi.

**Yalnız bağlantı verilenler** (`sources/kapali.yaml`; kapı onlara istek göndermez, sorulunca nedeni ve resmî sayfayı yazar):

| Site | Neden |
|---|---|
| Vakıf kayıtları (VGM) | Sorgu formu; kayıt ucu başka sayfaya yönlendiriyor, sütunlarında telefon ve e-posta var |
| Erzurum Büyükşehir | Belgeler `robots.txt` ile kapalı, listede konu yazmıyor |
| İzmir Büyükşehir meclis kararları | Liste tarayıcıda doluyor, kapıya boş geliyor |
| ASKİ, İBB, Eskişehir | Cloudflare çıkışından açılmıyor |
| ILO, TR Dizin, TÜİK | Sırasıyla: her denemede başka adres; giriş istiyor; bülten adresi görünmüyor |

**Makale künyeleri.** `karsi_tez_tara`nın makale künyelerine OpenAIRE Graph da eklendi (CC BY; künye varsa not atfı yazar). Her gece bir yıl dilimi toplanır; ilk dilim gelene kadar yalnız eski künyeler görünür. Künyeler R2'de durur; dayanağı ve kullanıcıya ayrıca sorulmayan yanı: `docs/izinler/manifest-disi/openaire-2026-12-25.md`.

**Bu sürümle değişen küçük şeyler**

- **`kaynak_saglik` alan yazılmazsa yalnız sorunlu ya da kanıtı eksik kaynakları ve arşivi gösterir** (**davranış değişikliği**). Tam liste: `kaynak: "hepsi"`.
- Reklam Kurulu, Rekabet Kurumu ve SPK listesinde okunamayan satır varken çıkmayan numaraya «yok» değil, «listede görülmedi» denir.
- Olmayan yılın SPK bülteninde «o yılın listesi yok» yazar; kaynak bozuk görünmez.
- Genelge aramasında kurumun adıyla yazılan numara okunur (§2.2).
- Kaynaktan yarım gelen liste sayfası, eksik olabileceğini söyler.
- Aramasız kurumlarda (`cigm`, `higm` …) başlığı uyan belge yoksa not, bunun belgenin olmadığını göstermediğini de yazar; sonuç ve uyarı aynıdır.
- Aynı kurumlarda sorgu başlıkta aynen geçmiyorsa sözler ekleri atılarak da karşılaştırılır; böyle bulunan belge `eslesme_belirsiz` uyarısı taşır. Başlığı uyan belgeyi tarih süzgeci elediyse yanıt bunu söyler; listede okunamayan satır da varsa «sonuç yok» yerine `indeks_yok` gelir.
- Resmî veri kaynağının adı `kurum_karari_ara` ya da `kurum_karari_getir`e, kimliği `karar_getir` ya da `toplu_sorgu`ya yazılırsa yanıt `resmi_veri` aracını gösterir.
- `mevzuat_getir`de `mevzuat_no` alanına TBK, HMK, KVKK gibi kısaltmalar yazılabilir.
- Önbelleğin sürümü arttı: yayından sonraki ilk istekler bir kez kaynağa gider.

**Saklama.** Okunan metin ve liste en çok 12 saat önbellekte kalır; valiliklerin, belediyelerin, TİHEK'in, KGK'nin ve BEDK'nin künye kaydı 30 gün durur (§2.1). Kapı ham kopya tutmaz, arşive almaz.

**İzin.** Kullanıcı bu kaynakları 24 ve 25 Aralık 2026'da **yalnız kendi kullanımı için** onayladı; **hukukçu onayı yoktur** (`docs/izinler/`). Ürün olarak başkasına sunulmadan önce kurumlardan izin istenir (§9).

**Günlük kanarya** kaynak başına 1 istek gönderir, geçici hatada 60 saniye sonra bir kez daha. İlk kanaryaya kadar `kaynak_saglik` yirmi dördünde de `kanarya_yok` uyarısı verir.

### 2.4 Kanun geçmişi, takip, yetenekler (26 Aralık 2026)

Araç sayısı 19'dan 22'ye çıktı: `mevzuat_tarihce`, `mevzuat_takip`, `yetenek_getir`. Etkin kaynak sayısı değişmedi (42).

**Kanunun geçmişi (`mevzuat_tarihce`).** Bir kanunun değişikliklerini sürüm geçmişi gibi gün sırasıyla verir: hangi gün, hangi kanun, KHK ya da Anayasa Mahkemesi kararı, hangi madde ve fıkra, ne yaptı (değişik, ek, mülga, iptal, yeniden düzenleme). `madde` yazılırsa o maddenin zinciri gelir.

- **Neyden kurulur:** arşivdeki kanun metninin kendi değişiklik notlarından ve dipnotlarından. Not taşımayan değişiklik görünmez; okunamayan not sayılır ve yanıt sayısını yazar. Eksik sayısı sıfır değilse liste «tam» değildir.
- **`tarih` kabul günüdür,** yayım ya da yürürlük günü değil; yürürlük günü yazıyorsa ayrı alandadır. Bilinmeyen gün `null` gelir, tahmin edilmez.
- **Eski metin** yalnız kaynakta yazıyorsa ya da arşivde önceki sürüm varsa gelir. Bütün eski sürümler yoktur.
- Yalnız kanunlar. Yönetmelik ve tebliğin geçmişi yoktur.

**Kanun takibi (`mevzuat_takip`).** Kanunu ya da maddeyi takibe alırsınız (en çok 100); `islem: "degisenler"` son bakıştan beri değişeni verir.

- **Kendiliğinden bildirim göndermez:** e-posta ya da çağrı yoktur, sorulunca söyler.
- Değişiklikleri gece Resmî Gazete takibi okur. `bakilan_son_gun`den sonrasına bakılmamıştır.
- Takip listesi kapının kendi deposunda durur; kanun numarası ve madde dışında bir şey yazılmaz.

**Yetenekler.** Kapı on dört iş planı da verir (`gateway/yetenekler/`): hukuk araştırması, emsal karar, karşı görüş, atıf denetimi, süre hesabı, sözleşme inceleme, KVKK incelemesi, idari ceza itirazı, mevzuat değişikliği, yazılım uyumu, son kontrol, «hukukçu gibi düşün», proje aboneliği ve Düstur'un kullanımı. Plan nasıl düşünüleceğini ve hangi aracın sırayla çağrılacağını yazar; süre, ceza ve madde içeriği yazmaz, onları araçtan okutur.

- MCP Skills uzantısını bilen istemcide (protokol `2026-07-28`) bağlanınca kendiliğinden görünür; bilmeyen istemci `yetenek_getir` ile aynı metni alır.
- Claude Code'da (2.1.331 ve sonrası) etkileşimli oturumda `/mcp` → sunucu → «View skills» altındadır. `claude -p`, GitHub Actions ve Agent SDK MCP yeteneklerini göstermez: 26 Aralık 2026'da `claude -p` ile denendi, liste boştu, araçlar çalıştı. Etkileşimli görünüm bu depoda denenmedi.
- Planları bir hukukçu incelemedi; ajanın işini iyileştirdikleri ölçülmedi. Genel hukuk yöntemiyle yazıldılar, kaynak göstermezler. İlk üçünü gerçek bozma gerekçelerine ve yöntem kaynaklarına dayandırma ve kör ölçme çalışması 29 Aralık 2026’da başladı.
- Yeni protokol yolu sorun çıkarırsa `--var YENI_PROTOKOL:kapali` ile kapatılır; eski yol ve `yetenek_getir` çalışmayı sürdürür.

**Arşiv mi, canlı mı (`nereden`).** Ajan nereden okunacağını seçebilir (`karar_ara`, `karar_getir`, `mevzuat_ara`, `mevzuat_getir`, `toplu_sorgu` ve üç eski ad). Yazılmazsa aracın kendi sırası sürer; hiçbir yanıt değişmedi.

- `arsiv`: siteye hiç istek gitmez. Hızlıdır, ama arşive girmemiş yeni kayıt görünmez; yanıt «canlıda olabilir» der.
- `canli`: arşive ve saklı künyelere bakılmaz, siteye sorulur. Hız sınırı dardır (içtihatta bütün kullanıcılar için dakikada ≈ 3 istek); mevzuatta konuya göre madde araması yapılamaz.

**Karşı görüş taraması.** Ana listeye yalnız konusu mahkemenin kendi gerekçesinde geçen Yargıtay dairesi kararları girer ve o cümle `konu_alintisi`nda gösterilir. İlgisi ölçülmeyen kararlar (Danıştay, genel kurul, AYM) ayrı bölümdedir, en çok 3 karardır. Gösterilmeyen kararların sayısı, okunan sonuçları ve nedeni yazar. Alıntı cümlenin sonunu kesmez. Bedeli: bazı konularda ana liste boş kalır; bu «karşı karar yok» demek değildir. Kural bir ayar kümesiyle seçildi, o kümede ilgisiz payı %39'dan %4'e indi (24 kararda 1); bağımsız canlı sınavda %16 çıktı (37 kararda 6), ama 20 konunun 7'sinde ana liste boş kaldı (`docs/olcum/2026-12-26-karsi-gorus-sinavi-3.md`).

**Metinler.** Reklam Kurulu (§2.1), Uyuşmazlık Mahkemesi, Barolar Birliği, TİHEK, Bursa ve Denizli belediyeleri (§2.3) artık metin verir. Metni kapalı kalan kaynakların nedeni yanıtta yazar.

- **Uyuşmazlık Mahkemesi ve Barolar Birliği** kararlarında ad aranmaz; yalnız kapalı bir sözlükteki sözcükler ve tanınan türden sayılar (tarih, kanun, madde, esas ve karar numarası, tutar, oran, süre) görünür, geri kalanı `[…]` olur. İlk kör sınav bir sicil numarası yüzünden kaldı; süzgeç düzeltildi, hiç okunmamış yirmi yeni kararla ikinci sınavda açık kişi verisi çıkmadı, yirmisinde de hüküm ve gerekçe okundu. Aşağıdaki kopyalama kuralı sınavdan sonra eklendi: onunla birlikte yirmi kararın 17'si metin verir (`docs/olcum/2026-12-26-karar-ad-sinavi.md`).
- **TİHEK** kararları aynı yöntemle verilir; sözlüğüne ayrımcılık ve ceza infaz mevzuatının sözleri eklendi. Hiç okunmamış on kararla kör sınav: açık kişi verisi çıkmadı, onunda da konu, gerekçe ve sonuç okundu (`docs/olcum/2026-12-26-tihek-ad-sinavi.md`).
- **Belgenin kendisi «izinsiz kopyalanması ve dağıtılması» yasağını yazıyorsa** metni verilmez, yalnız künyesi ve resmî bağlantısı gelir.

**Paket.** Kapının paketi parçalara ayrıldı: az kullanılan parçalar ancak gerekince yüklenir. Kendi yapılandırmanızı önceden kurduysanız `npm run yapilandirma-esitligi` eksik `rules` ve `alias` satırlarını söyler.

### 2.5 Sağlamlık, geçmişin eksikleri, SPK metni (27 Aralık 2026)

Yeni araç ve yeni kaynak yok; araç sayısı 22, etkin kaynak sayısı 42.

**SPK bülteninin metni** süzülerek açıldı (§2.1, `docs/olcum/2026-12-27-spk-ad-sinavi.md`).

**Kaynak yanıt vermediğinde**

- `toplu_sorgu`: Bedesten yanıt vermezse kalan belgeler beklemeden arşivden gelir; her birinin yaşı ve canlı kaynağın yanıt vermediği yazar. Arşivde olmayana «yok» denmez.
- Son bir dakikada yanıt vermeyen kaynağın aynı işlemi, arşiv yedeği varsa 20 değil 8 saniye beklenir (art arda çağrılarda en çok yaklaşık 12). Arkada bekleyip vazgeçilen istek siteye gönderilmez; hız sınırı değişmedi.
- Daha önce okunmuş yönetmelik, tebliğ, KHK ve Cumhurbaşkanlığı kararnamesi numarasından arşivden açılır. Hiç okunmamış olan açılamaz, yanıt bunu söyler.
- Bedesten'in kendi sunucu hatası artık öyle adlandırılır; önce «yanıt okunamadı» görünüyordu. Önbellek ya da arşiv veritabanı okunamadığında «kayıt yok» denmez.
- KVKK Kurulu'nun 2019/10 ve 2019/271 sayılı kararları, «karar özetleri» bölümünde durmadığı için numarayla bulunmuyordu; sayfaları elle eklendi. 2019/10'un sayfası Kurumun duyurusudur, kararın kendisi değildir. Aramaya karar numarası yazılınca, karar gelen listede yoksa yanıt onun numarasıyla nasıl açılacağını söyler.
- Bedesten'in metin servisi ara ara, listesinde duran kararlara da 404 veriyor; 27 Aralık sabahı aynı kararlar yarım saat sonra açıldı. `karar_getir` artık bunu böyle söyler: metin okunamamıştır, karar yok demek değildir, biraz sonra yeniden deneyin. Önce sebep «kaynak aktif değil» görünüyordu; bu, hiç sorulmayan yedek kaynağın hâliydi.

**Kanunun geçmişi ve takibi**

- Daha çok Anayasa Mahkemesi iptali okunur: açılış ayracı eksik notlar, yalnız kanunun sonundaki çizelgede yazan kararlar, iki kanunu birden anan dipnotlar. Reddedilen iptal istemi artık iptal sayılmaz. Arşivdeki 915 kanunda saydığımız 24.116 işlemin 24.103'ü günü, düzenlemesi, türü ve maddesiyle tutuyor; bu sayım metnin içindeki notları kapsar, dipnotların okunması yalnız örnek cümlelerle sınandı.
- İptalin yürürlük günü yalnız cümleden ona ait olduğu anlaşılıyorsa yazılır; yoksa gün boş kalır, söz `metin` alanında durur.
- Takipte yalnız çizelgeye yazılan iptal de görünür. Resmî Gazete'de değişikliği çıkan kanun, metni yenilenene kadar 14 gün `bekleyenler`de durur (önce 3 gündü). Takip listesinde okunamayan kayıt varsa yanıt ihtiyat işareti taşır.
- Bu sürümden önce eklenmiş takiplerde, kanunun metni ilk değiştiğinde çizelgedeki eski kayıtlar bir kez «yeni» görünebilir.

**Uyum, karşı görüş, süre, makale**

- `uyum_kontrol` kuralın yanında madde numarasını, iptal edilen maddede «(iptal)» sözünü yazar; aydınlatma yükümlülüğünü öne alır, veri işleyene bunu yükümlülüğü gibi göstermez.
- `karsi_tez_tara` madde aralığının içini («49-56. maddeler») ve «aynı Kanunun» sözünü tanır. Ana liste boş kalınca hangi araçla, hangi sözle devam edileceğini söyler.
- `hesapla` eksik bilgiyi adıyla ister ve örnek çağrı verir; 213 sayılı Kanun'un cezasında vergi mahkemesindeki dava süresine yönlendirir.
- Makale araması çok seyrek bir sözcükte tek sözcük eşleşmesini de gösterir ve bunu söyler.
- GDPR için: Türkiye'de kendiliğinden bağlayıcı değildir, ama AB'deki kişilere sunulan üründe uygulanabilir; ajan 3. maddeye yönlendirilir.

**Güvenlik ve süre**

- Üç düzenli ifade, özel kurulmuş uzun soruda ya da metinde süreyi katlıyordu; düzeltildi. Uzun boşluk dizisi de aynı sorunu yaratıyordu.
- Makale künyesinin başlığı ve bağlantısı sınırlandı: tanınmayan adrese giden bağlantı verilmez.
- Bağlanan ajana, kaynaktan gelen metnin alıntı olduğu ve içindeki yönergelere uyulmaması gerektiği söylenir.
- Çalınan OAuth belirtecinin nasıl iptal edileceği `docs/kurulum.md` §A.10'da ve `SECURITY.md`dedir.

### 2.6 Proje aboneliği (27 Aralık 2026)

Programınız, dayandığı hukuka abone olur; değişiklik Resmî Gazete'de çıkınca haber projenin GitHub deposuna ve isterseniz programın adresine gelir. Yeni araç: `proje_takip` (araç sayısı 23); yeni plan: `proje-aboneligi` (plan sayısı 13). Etkin kaynak sayısı değişmedi: 42.

- **Ayrı bir Worker ister.** `ustaz-hukuk-bildirim` kurulmadıysa `proje_takip` bunu söyler, öbür araçlar etkilenmez (`docs/kurulum.md` §A.14).
- **Haberde ne var.** Hangi düzenlemenin hangi maddesi, eski metin (arşivde varsa), yeni metin, yürürlük günü, projede etkilenen yer. Okunamayan her şey ayrıca söylenir.
- **Gizlilik.** Sunucuya yalnız düzenlemenin adresi ve adı, konu ve kurul gider. Dosya yolu, gerekçe ve kod projede kalır.
- **Ölçüm:** `docs/olcum/2026-12-27-proje-aboneligi.md`. Anayasa Mahkemesi iptallerinde kapalı sınav tuttu; değiştiren kanunların ikinci sınavı da tuttu (8 kanun, 200/200 madde; 28 Aralık 2026); yönetmelik ve tebliğlerin ölçümü sürüyor. O güne kadar haberleri deneme sayın. Doğru yanıtları çıkaran yapay zekâdır, hukukçu değildir.
- **Sınırları.** Haber aynı gün hedeflidir, dakikasında değildir. Yalnız Resmî Gazete izlenir: KVKK, Reklam Kurulu ve Rekabet Kurulunun yalnız kendi sitelerinde yayımladığı kararlar görülmez. Değişiklik yönetmeliği çoğu kez dayandığı kanunu yazmaz; izlemek istediğiniz yönetmeliği adıyla ayrıca ekleyin.
- **Okunamayan gün.** Üç günden uzun süredir okunamayan ya da eksik okunan gazete günü haftalık «okunamayanlar» haberinde satır olur; okuma 36 saat durursa iki kanal da bunu söyler.

**Etkileşimli bağlama (27 Aralık 2026, 23:53).** «Bu projeyi mevzuata bağla» demek yeter; proje daha yalnız fikir olabilir.

- **Ajan kendisi düşünür.** Kodu, kod yoksa anlatılanı inceler, izlenecek düzenlemeleri bulur ve abone olur. Neyi neden eklediğini ve neyi varsaydığını aynı yanıtta yazar; kod yokken en çok dört soru sorar.
- **Evet isteyen işler:** depoya iş dosyası koymak, depo değişkeni, programın adresini eklemek, commit ve push, talimat dosyasına satır, projeyi silmek.
- **İstenmeden abonelik her seferinde olmaz.** Hukuka değen bir özellik yazarken ajan kimi zaman kendiliğinden abone olur, kimi zaman yalnız önerir ya da hiç anmaz (28 Aralık'taki üç denemede birer kez). Kesin olsun istiyorsanız projede bir kez «bu projeyi mevzuata bağla» deyin.
- **Tek komut:** `tools/proje-takip/bagla.mjs` GitHub kanalının dosyalarını koyar ve ayarını yapar. `--evet` yazılmadıkça yalnız ne yapacağını gösterir; sizin değiştirdiğiniz dosyanın üstüne yazmaz.
- **`proje_takip` `kaldir`:** projeyi, haber geçmişini ve adreslerini siler; geri alınamaz. GitHub bağlıysa önce `bagla.mjs kaldir`.
- **Yeni plan:** `dustur-kullanimi`, hangi iş için ne deneceğini ve yanıtın nasıl okunacağını anlatır (plan sayısı 14).
- **Gazete okuması:** geçmiş günün bekleyen kalemi bayat adresten istenmez, önce o günün fihristi yenilenir.

### 2.7 Güncel yönetmelik metni, fıkra, hız sınırı (28 Aralık 2026)

Bir projede Düstur'u kullanan ajanların bildirdiği altı pürüzün karşılığıdır.

- **Yönetmelik ve tebliğ güncel metinden okunur.** Bedesten bu türleri güncel tutmuyor: Mesafeli Sözleşmeler Yönetmeliği orada Ağustos 2024'te kalmıştı, mevzuat.gov.tr Mayıs 2025 değişikliğini de taşıyor (28 Aralık 2026). `mevzuat_getir` iki metni birlikte ister, sayfanın o mevzuat olduğunu adından denetler ve yenisini verir. Hangi metnin seçildiği ve son değişikliğinin günü nottadır; o günden sonrası Resmî Gazete'de aranmalıdır.
- **Güncel metin alınamazsa** Bedesten'in metni nedeniyle birlikte, `metin_eski_olabilir` uyarısıyla döner. Site 10 saniyede yanıt vermezse aynı çağrıyı biraz sonra yineleyin.
- **Gece takibi** de değişen yönetmelik ve tebliği aynı yerden okur; arşivdeki daha yeni metnin üstüne eskisini yazmaz. Güncel metne bakılamayan değişiklik «işlenmemiş» sayılmaz, `kaynak_saglik`te ayrı yazılır.
- **Dört uyum kuralı yenilendi:** mesafeli satışta ön bilgilendirme, cayma hakkı, ifa süresi ve aracının sorumluluğu 1 Ocak 2026'da yürürlüğe giren hâle göre yazıldı. Eski sonuçları saklıyorsanız `uyum_kontrol`ü yeniden koşun.
- **Fıkra ve bent:** `mevzuat_getir` `fikra` ile istenen fıkranın metnini nota yazar; `kunye_dogrula` olmayan fıkrayı `fikra_yok` ile söyler (yeni uyarı). Fıkraları numarasız kanunlarda (6098, 213) sayım kesin değildir, `fikra_duzeyi_desteklenmiyor` gelir. `kunye_dogrula` fıkranın var olduğunu denetler, ne dediğini değil: onu nottaki metinden okuyun.
- **Hız sınırı:** canlı karar araması bütün oturumların ortak sınırına takılırsa yanıt «karar yok» demez; ne kadar sonra yineleneceğini yazar. Birden çok alt ajanla araştırmanın yolu `dustur-kullanimi` planındadır.
- **Az karar:** aranan sözlerin hepsi zorunlu olduğundan uzun sorgu az karar getirir. 10'dan az karar çıkarsa `az_sonuc` notu daha kısa bir sorgu ve istinaf ile ilk derece kararlarını önerir. Bir kaynak yanıt vermediyse onun yerine `eksik_arama` gelir ve hangi mahkemenin aranamadığını yazar.
- **`kaynak_saglik`:** yazma kotasının toplu yüklemeyi bilerek durduran payı artık uyarı değildir; uyarı gündelik payın %80'inde gelir. Geride olan ama ilerleyen gece takibi «durmadı» diye, son koşusuyla birlikte yazılır.
- **Canlıda ölçülen (28 Aralık 2026):** arşivdeki 30 yönetmelik ve tebliğin 29'unda metin mevzuat.gov.tr'den geldi ve adı doğrulandı; 7'sinde Bedesten'deki kopya geride kalmıştı. Kalan birinde (VUK 509 tebliği, 33905) istenen madde bulunamadığından metin okunamadı. **Ölçülmeyen:** üniversite yönetmelikleri ve eski `YONETMELIK` türü.

### 2.8 Eksiklerin kapatılması (28 Aralık 2026)

Yeni araç yoktur. Önceki sürümlerde bilinip ertelenen ve canlı kullanımda görülen kusurlar kapatıldı.

- **Numarası bilinen karar arşivden gelir.** `karar_ara`da `esas_no` ile `karar_no` birlikte verilir ve arşivde tek karar bulunursa canlı kaynağa sorulmaz, ortak hız sınırından pay gitmez. Daire yazılmasa da numara aranır. `nereden: "canli"` yalnız siteye sorar.
- **Genel kurul kararı kaçmaz.** `2017/(7)22-2122` ile `2017/2122` gibi iki yazım aynı esastır. `karar_getir` Bedesten kimliğini önce arşivde arar; önbellekteki künyeyle çelişen kararı vermez.
- **Yavaş arşiv hazır kararı bekletmez:** eski kararların künyesi bir saniyede gelmezse eldeki kopya ya da canlı kaynak kullanılır, neye bakılamadığı yazılır.
- **Aramanın bulduğu yönetmelik ve tebliğ açılabilir.** `mevzuat_ara` kanun dışındaki sonuçların `tr://` adresini nota yazar. Kurum kısaltması (MASAK, SGK, TCMB gibi) açık adıyla da aranır. Tüzük, Cumhurbaşkanı kararı ve genelge açılamaz, not bunu söyler.
- **«Bulunamadı» ile «aranamadı» ayrıldı.** Kaynak bir istekte yanıt vermezse `mevzuat_ara` artık belge yokmuş gibi yazmaz; aramanın tamamlanamadığını ve yinelenmesini söyler.
- **Süre hesabında kuşku tarih vermez.** Süreyi yazan madde farklı ya da kuşkulu okunduysa `hesapla` tarih yazmaz, nedenini söyler. O kanun gece işinde öncelikle yeniden okunur.
- **Gece takibi** okuyamadığı günü ve kanunu numarası ve nedeniyle yazar, sıradaki işi sessizce düşürmez. Arşiv kuyruğu bir günden uzun ilerlemezse `kaynak_saglik` bunu uyarı olarak verir.
- **Kapatılan kişi adları:** ayraç içindeki ekli soyadı da kapanır; `4/B'li` gibi hukuk terimleri artık yanlışlıkla kapanmaz. Uzun metinlerdeki yavaşlık giderildi.
- **Uyum kataloğuna sekiz kural eklendi:** pazar yerinde satıcı doğrulama ve aracılık sözleşmesi, abonelik sözleşmesinin içeriği, müşteri parasının korunması, ödemede kimlik doğrulama ve üç MASAK kuralı. Mesafeli satışta bilgi ve belgelerin üç yıl saklanması da yazıldı. Katalogda 73 kural vardır.
- **İptal haberinin konusu:** Anayasa Mahkemesi kararında iptalin konusu ile sınırı ayrılır; sınır anlaşılamazsa madde yazılmaz, kanun yazılır.
- **Aynı makale bir kez listelenir.** `karsi_tez_tara`nın doktrin bölümünde bir makalenin iki kaydı birleşir; emin olunamayan çift ayrı kalır.
- **Metin içi aramada istenen tebliğ başta durur.** `icerik: true` ile sorulan tebliğ, sözcüklerini yalnız anan kanunların önünde gelir.
- **Ajan sunucuyu «Düstur» adıyla tanır.** Bağlantı başka bir adla kaydedildiyse (ör. `hukuk`) alt ajanlar araçları görüyor ama «Düstur yok» deyip işi bırakıyordu. Ad artık sunucu başlığında, yönergede ve her aracın açıklamasının başında yazar. Yeni kurulumda bağlantıya `dustur` adını verin.
- **Resmî Gazete metni araçla okunur:** `mevzuat_getir(tr_uri:"tr://rg/2026-11-24/3")`. Önceden yalnız MCP kaynağı olarak açılıyordu. `mevzuat_ara`, aranan numaradan yalnız küçük numaralı tebliğ bulursa yenisinin Resmî Gazete'de olabileceğini söyler.
- **Bağlı projeler:** `tools/proje-takip/mevzuat-takip.mjs` değişti. Yeni hâlini almak için: `bagla.mjs kur --uzerine-yaz --adres <hedef_kitle> --evet` (`hedef_kitle`yi `proje_takip`in `depo_ekle` işlemi verir), ardından değişen dosyalar ana dala alınır; yapılmazsa eskisi çalışmayı sürdürür.

**Uyuşmazlık Mahkemesi'nde kelimeyle arama yavaştır.** Site bu aramaya çoğu zaman 20 saniyeden geç yanıt veriyor; 28 Aralık'ta üç denemenin üçü zaman aşımına düştü. Yalnız bu arama artık 35 saniye bekler. Yanıt yine gelmezse `kaynak_erisilemedi` döner, «karar yok» denmez. Esas numarasıyla karar açmak hızlıdır (2 saniye). Günlük kanarya yalnız listeyi sınar, aramanın yavaşlığını göstermez.

### 2.9 KVKK'nın ilk çağrısı ve yol gösteren notlar (28 Aralık 2026)

Yeni araç yoktur.

- **KVKK Kurul kararlarında ilk çağrı kendiliğinden yinelenir.** Bu siteye giden bağlantı ayrı bir köprüden geçer ve köprü iki dakika kullanılmayınca uyur. Canlıda ölçüldü (28 Aralık 2026): uyanan köprü «hazırım» dediğinde internet çıkışı daha açılmamıştı; ilk istek siteye ulaşamadan hata aldı, köprü uyanıkken aynı istek 1,5 saniyede geldi. Kapı artık bu hatada 2, 4 ve 6 saniye bekleyip kendisi yeniden dener; askıda kalan ilk isteği de bir kez yineler. Köprü son iki dakikada ayaktaysa hata sitedendir, yeniden denenmez. Köprüden geçen istek bunun için 20 yerine 30 saniye bekler; öbür kaynaklar aynıdır, `toplu_sorgu` içinde sınır yine 20 saniyedir. Yayından sonra iki kez sınandı: 28 Aralık 23:36'da art arda iki çağrı süre aşımına uğradı (nedeni kanıtlanmadı), 29 Aralık 01:45'te uykudaki köprüyle ilk çağrı 2,9 saniyede sonuç verdi. Süre aşımı alırsanız birkaç dakika sonra yeniden deneyin.
- **KVKK yine de yanıt vermezse** yanıt bunun «karar yok» demek olmadığını ve bir dakika içinde bir kez daha denenmesini söyler. 6698 sayılı Kanun'un metni bundan etkilenmez.
- **Yeni tebliğin yolu daha çok yazımda gösterilir:** `VUK Genel Tebliği 599`, `VUK 599 No'lu Tebliğ`. «Kaynaktaki en yeni» sözü yalnız aynı dizide (aynı alt konu, aynı sıra ya da seri) söylenir; görülmeyen kayıt varsa söylenmez.
- **Genel kurul esası** `karar_ara`da `2017/(7)22-2122` biçiminde de yazılabilir; o kararlar artık `tr://` adresi taşır.
- **Resmî Gazete adresi** yanlış araca verilirse ileti doğru aracı (`mevzuat_getir`), bozuksa doğru biçimi yazar.
- **Uyuşmazlık araması** süresinde bitmezse öneri duruma göre yazılır: numarayla aramada «daha dar bir söz» önerilmez.
- **Arşiv kaydı okunamayan karar** için ne yapılacağı yazılır: geçici arızada yeniden denenir, bozuk kayıtta yalnız adresle istenir.

### 2.10 Çalışan ajanların geri bildirimi (29 Aralık 2026)

Yeni araç: `ceza_tutari`. Yeni D1 göçü: `0005_rg_dizini.sql`; yayından **önce** uygulanır (`docs/kurulum.md`, §D.3).

- **İdari para cezasının bu yılki tutarı: `ceza_tutari`.** Maktu tutarı Kabahatler Kanunu m.17/7'ye göre her yılın yeniden değerleme oranıyla artırır, kuruşu her yıl atar, adımlarını tebliğ adresiyle yazar. 6698 m.18'in tutarları gömülüdür: Kurumun ilan ettiği on tutarın onu da tuttu. 2026 ve 2027 tutarları resmî tebliğle ilan edilen kanunlarda (ör. 6502, 6102, 2872) önce o tebliği gösterir. Ciro oranlı cezayı hesaplamaz, hangi yılın tutarının uygulanacağını seçmez, 2028 ve sonrasını tahmin etmez.
- **`kunye_dogrula` hükmün metnini de gösterir.** Doğrulanan maddenin ya da fıkranın sözü `hukum` alanında gelir (atıf başına en çok 700 karakter): ajan, atfın var olduğunu değil, iddiasını taşıyıp taşımadığını da görür. Yazıyla yazılan fıkra («ikinci fıkrası») okunur. Yönetmelik ve tebliğ maddeleri de denetlenir (`{tur: "mevzuat", tr_uri}` ya da metindeki adıyla; çağrı başına en çok beş belge). Aynı maddenin farklı numaralı fıkralarını birlikte anan, adının başı belirsiz ya da çok genel olan («Disiplin Yönetmeliği»), «eski» ya da «mülga» diye anılan atıfta hüküm verilmez: nedeni yazılır, ajan `tr_uri` ile yeniden sorabilir.
- **Yönetmelik ve tebliğ metni güncel mi?** Gece takibinin ve aracın okuduğu Resmî Gazete listelerinden yönetmelik ve tebliğ başlıkları saklanır. `mevzuat_getir`, metne işlenmiş son değişiklikten düne kadarki her güne bakılmışsa ve o adı anan kalem yoksa `metin_eski_olabilir` uyarısını kaldırır; anan kalem varsa adresini yazar; bakılmamış gün varsa bunu söyler. **Sınır:** dizin 29 Aralık 2026'da boş başlar. Son değişikliği daha eski olan metinde uyarı, eski günler okununcaya dek kalır. Geriye doldurma kapalı gelir (`RG_GERI_DOLDURMA_GECELIK`, §2.15).
- **Mükerrer gazeteler kendiliğinden okunur.** `resmi_gazete_ara` günün andığı mükerrer sayıları aynı çağrıda getirir (tek günde en çok beş, aralıkta altı); okunamayanı günüyle ve nedeniyle yazar.
- **Kurum tam adıyla ya da büyük harfle yazılabilir:** `KVKK`, `Kişisel Verileri Koruma Kurulu`, `Rekabet Kurumu`. Tanınmayan ad yine hatadır; yanıt hangi kaynağa sorulduğunu yazar.
- **Karar aramasında sınır doluysa** not, koşut çalışan ajanlara konu aramalarını sıraya koymalarını ve numarası bilinen kararı esas ve karar numarasıyla istemelerini söyler. Genel kurul esası daireli yazılınca da yol gösterir.

### 2.11 Kesilen metin, ileri tarihli değişiklik, doğru kurum (29 Aralık 2026)

Sürüm 2.10.1. Yeni araç ve yeni göç yoktur; `resmi_gazete_ara` isteğe bağlı bir alan kazandı (`sayfa`).

- **Uzun metin sessizce kesilmez.** Claude Code 50.000 karakteri aşan araç yanıtını dosyaya yazar; ajan metnin yarısını görüp tamamını okuduğunu sanabiliyordu. Artık her yanıt 48.000 karakterin altında tutulur. Sığmayan metin sayfa sayfa gelir; not kaç karakterin hangi bölümünün verildiğini ve devamının nasıl isteneceğini yazar. Sayfalar birleşince metin birebir aynıdır (yayından sonra canlıda sınandı: 6102 sayılı Kanun 23 sayfa, 1,25 milyon karakterlik bir Anayasa Mahkemesi kararı 30 sayfa). Sığmayan listede de verilmeyen öge sayılır ve nasıl isteneceği söylenir.
- **İleride yürürlüğe girecek değişiklik söylenir.** Kanun metninin dipnotunda «şu tarihte yürürlüğe girmek üzere» işlenmemiş bir değişiklik duruyorsa yanıt `bekleyen_degisiklik` uyarısı taşır: hangi madde, hangi gün, hangi kanun ve Resmî Gazete sayısı. Gün geçmiş ama metin hâlâ eskiyse uyarı `metin_eski_olabilir` olur ve metnin eski olduğu açıkça yazılır. Yalnız kaynağın dipnotta söylediği değişiklik görülür; dipnotta gün yazmıyorsa uyarı da yoktur.
- **`kunye_dogrula` denetlemediği atfı da söyler.** Metinde kurul kararı, AİHM, Anayasa Mahkemesi, Uyuşmazlık, istinaf, Sayıştay kararı ya da genelge varsa türü, sayısı ve bakılacak araç yazılır; önceden sessizce atlanıyordu. Sayım sezgiseldir ve alt sınırdır; numarası okunamayan ama kararı anılan kurum için sayı ve uyarı kodu olmadan hafif bir not düşer.
- **Kurumun adını bilmek gerekmez.** `kurum_karari_ara` her kurumu konusuyla anlatır (ayrımcılık, aldatıcı reklam, birleşme, avukat disiplini, yayın cezası, bağımsız denetim).
- **`mevzuat_ara` tür adlarını açıklar**, «genelge» gibi sık yazılan adları kaynağın adına çevirir; tanımadığı türü ilk notta söyler.
- **Hata iletileri yol gösterir.** Yanlış alan adında doğrusu, geçersiz seçenekte geçerli değerler yazar. Sayı olarak yazılan numara (`"mevzuat_no": 6098`) kabul edilir. `toplu_sorgu` hangi işin hangi alanının neden geçersiz olduğunu söyler.

### 2.12 AİHM, BTK, Merkez Bankası, Sayıştay ve taranmış sayfalar (29 Aralık 2026)

Sürüm 2.11. Dört yeni kaynak (etkin kaynak 46), yeni araç ve yeni göç yok. `mevzuat_getir` isteğe bağlı bir alan (`resim`), `kurum_karari_ara`nın `tur` alanı bir değer (`teblig`) kazandı.

**Yeni kaynaklar.** Dördü de yalnız kendi kullanımınız içindir: sitelerin koşulları başkasına sunmayı ya da ticari kullanımı kısıtlar. Metin en çok 12 saat saklanır, arşive alınmaz, yanıt resmî bağlantıyı taşır.

- **AİHM kararları (HUDOC): `karar_ara`, `mahkeme_duzeyi: ["aihm"]`.** Konuyla ya da başvuru numarasıyla (`esas_no: "61496/08"`) aranır; karar metni `karar_getir` ile açılır. Önce Türkçe çeviri aranır, yoksa İngilizce ve Fransızca metne bakılır ve bu söylenir. Kararın özeti ile kararın kendisi ayrı gösterilir.
- **BTK Kurul kararları: `kurum_karari_ara`, `kurum: "btk"`.** Konuyla ve karar numarasıyla (`2026/DK-YED/289`) aranır, metni açılır.
- **Merkez Bankası mevzuatı: `kurum: "tcmb"`.** Ödeme hizmetleri, e-para, TR karekod, kambiyo, zorunlu karşılık, tarifeler: yönetmelik, tebliğ, talimat, genelge ve rehberler. Sitenin araması robots.txt ile yasak olduğundan arama kapının kendisindedir: sorgudan en çok üç bölüm seçilir, söz **başlıklarda** aranır, hangi bölümlere bakılıp bakılmadığı yazılır. Word, Excel ve zip dosyalarının yalnız künyesi ve bağlantısı verilir; şekilli rehberin metni gelir, resim olan sayfaları olduğu «eksik» uyarısıyla söylenir.
- **Sayıştay daire kararları: `kurum: "sayistay"`.** Konuyla, yılla ve ilam numarasıyla (`ilam no 409`) aranır. **Yalnız künye verilir:** metin sorumluların adını taşıyabilir. Sitede karar numarasıyla aranmaz; Temyiz Kurulu ve Genel Kurul kararları burada yoktur.

**Ajanın gözünden bulunan boşluklar.** Kurum ve araç adı geçmeyen on günlük soru gerçek ajanla denendi (`docs/olcum/2026-12-29-sade-soru-denemesi.md`); görülenler kapatıldı.

- **Resmî Gazete'nin taranmış sayfaları resim olarak gelir.** Gövdesi resim olan kararın sayfaları `mevzuat_getir` yanıtına resim olarak eklenir (çağrı başına en çok üç; kalanı `resim` alanıyla istenir), yazıyı modelin kendisi okur. Metin üretilmez, not «resimden okuduğunuzu söyleyin» der. **Sınır:** 2 MB'tan büyük PDF'in ve sayfa resimleri açılınca 32 MB'ı aşan belgenin resmi eklenmez (yanıt nedenini yazar); yan ya da ters taranmış sayfa olduğu gibi gelir ve bu söylenir; resim göstermeyen istemcide yalnız not ve bağlantı görünür. Kişi adı gizlenen kurumların belgeleri resim olarak **verilmez**.
- **Resmî Gazete ekleri açılır.** Kalemin eki varsa adresi yazılır (`tr://rg/2025-12-26/3/ek1`); tarife cetveli gibi ekler `mevzuat_getir` ile okunur.
- **Karar araması doğru kurumu söyler.** Konu bir kurulun alanındaysa (avukat disiplini, yanıltıcı reklam, birleşme, yayın cezası, ayrımcılık, kişisel veri…) `karar_ara` notlarının başında hangi kurumun hangi çağrıyla aranacağı yazar.
- **TİHEK ve RTÜK'te çok sözcüklü sorgu boş dönmez.** Bu siteler sözcükleri bitişik arar; sonuç çıkmazsa kapı en çok iki kısa sözle yeniden arar ve hangisiyle bulduğunu söyler. (KVKK'da vardı.)
- **`toplu_sorgu`** yalnız Resmî Gazete belgesi yazıldığında çağrıyı düşürmez, her satırda ne yapılacağını söyler.
- **Barolar Birliği aramasında yersiz uyarı kalktı:** konusu gizlenmiş satırda sözün görünmemesi artık «site aramayı uygulamadı» sayılmaz.

**TLS köprüsü** zaman aşımının hangi evrede olduğunu söyler (`kopru_zaman_asimi_dns`, `_tcp`, `_tls`, `_yanit`, `_govde`). KVKK'nın sitesi aralıklı yanıt vermiyor; nedeni bilinmiyor, evre bilgisi bunu bulmak içindir. Köprü ayrı yayımlanır (`docs/kurulum.md`); bu sürümü 29 Aralık 2026'da canlıya alındı.

### 2.13 Değişiklik kanunları, geçiş hükümleri ve daha isabetli kurul araması (29 Aralık 2026)

Sürüm 2.12. Yeni kaynak, yeni araç, yeni alan ve yeni göç yok.

**Yalnız başka kanunları değiştiren kanun açılır.** Böyle kanunlar Bedesten'de çoğu kez yoktur. `mevzuat_getir` ile `tr://kanun/7589` istenince yayım günü arşivdeki yürürlük çizelgelerinden bulunur, metin o günün Resmî Gazete'sinden verilir. Kanunun kendi maddeleri, içinde alıntıladığı maddelerden ayrılır (`tr://kanun/7589/m4`, `sorgu: "geçici madde"`); ayrılamadığında bu söylenir, «yok» denmez.

**Değişen maddede geçiş hükmünün yeri söylenir.** Son üç yılda değişmiş bir kanun maddesi istenince not, geçiş hükmünün hangi değişiklik kanununda ve nasıl aranacağını yazar. Neden: maddenin yeni metni, eski olaylara hangi metnin uygulanacağını söylemez.

**Kurul aramaları.**

- Bitişik arayan sitelerde (TİHEK, RTÜK, Barolar Birliği ve artık Sayıştay) çok sözcüklü sorgu boş dönerse önce en anlamlı iki sözcük, sonra ayırt eden tek sözcük aranır. İki sözcükle bulunan kararlar önde gelir; hangi sözün kaç karar getirdiği yazılır.
- Barolar Birliği'nde sözün özette görünmemesi, ilk sayfa dolmadıysa «site aramayı uygulamadı» sayılmaz.
- Barolar Birliği'nin «Gereği düşünüldü» yazmayan eski kararlarının (2008) metni açılır. Gerekçe kurulun kendi incelemesinden başlar; bu yer ya da oylamayı yazan sonuç bulunamazsa yalnız künye ve bağlantı verilir.

**AİHM.** İngilizce ve Fransızca söz araması artık çalışır: sitenin basın bültenleri kaynakta elenir (örnek aramada 203 kaydın 183'ü bülten ya da eski bildirimdi). Karar biçiminde olmayan başka kayıt da aramayı düşürmez; atlanır ve sayısı yazılır.

**Sınırlar.** Değişiklik kanununda tırnaksız alıntılanan ve sırası tutan bir madde kanunun kendi maddesinden ayırt edilemez. Yayım günü arşivdeki çizelgelerden çıkmayan kanunda not, hangi günlere bakılacağını söyler.

### 2.14 BDDK düzenlemeleri ve Kurul kararları (29 Aralık 2026)

Sürüm 2.13. Bir yeni kaynak (etkin kaynak 47); yeni araç, yeni alan ve yeni göç yok.

**`kurum_karari_ara`, `kurum: "bddk"`.** Banka, kart, faktoring, finansal kiralama ve finansman şirketi düzenlemeleri, genelge ve rehberler, Kurul kararları (Resmî Gazete'de yayımlanan ve yayımlanmayan), taslaklar ve mülga metinler. Konuyla, yılla ya da karar numarasıyla aranır; metin `kurum_karari_getir` ile açılır.

- Arama yalnız **başlıklarda** yapılır. Hangi listelere bakılıp bakılmadığı her yanıtta yazar; boş sonuç «yok» demek değildir.
- Günlük sözle de sorulabilir: başlıkta geçmeyen söz için sıralamaya anlam yakınlığı katılır. Anlam verisi 12 saatte bir yeniden hazırlanır; hazır değilken yalnız başlık sözüyle sıralanır ve sonuç belirsizse bu yazılır. Ölçüm (kodu görmeden yazılmış 40 soru): doğru belge ilk beşte, anlam yakınlığıyla 37, onsuz 31 soruda.
- Taslak ve mülga metin her yolda söylenir: aramada, kimlikle ve resmî adresle açmada.
- Bağlantısı mevzuat.gov.tr'ye ya da Resmî Gazete'ye giden satırın yalnız künyesi ve bağlantısı verilir; kanun ve yönetmelik `mevzuat_getir`dedir.
- Yalnız kendi kullanımınız içindir: site, kaynak gösterilerek kısmen alıntıya izin verir, ticari kullanımı yazılı izne bağlar. Metin ve liste en çok 12 saat saklanır, arşive alınmaz.
- İstekler TLS köprüsünden geçer (site ara sertifikayı göndermiyor); günün ilk araması yavaş olabilir ve bazı listelere süre yetmeyebilir, o zaman yanıt bunu söyler.

**Sınırlar.** Başlıkta karşılığı olmayan kısaltma (örneğin «CVA») ve «hangi daire ne iş yapar» gibi soru aşağıda kalabilir. `toplu_sorgu` içinde küçük listeler yalnız önbellekte varsa okunur.

### 2.15 TÜFE oranı, Merkez Bankası araması ve küçük kusurlar (29 Aralık 2026)

Sürüm 2.14.

**Kira artış oranı artık sorulabilir: `resmi_veri(kaynak: "tufe")`.** Tüketici fiyat endeksinin yıllık ve aylık değişimi Merkez Bankası'nın tablosundan (TÜİK verisi, 2005'ten bugüne) okunur. TBK m.344'ün aradığı on iki aylık ortalama o tabloda yazmaz; tablodan hesaplanır ve yanıtta her zaman «hesaplanan» diye geçer. Hesabı, basında yayımlanmış beş ayla karşılaştırdık: dördünde aynı, birinde (Ekim 2026) 0,01 eksik çıktı. Bağlayıcı oran TÜİK'in bültenindedir.

- **Ay iki anlama gelir.** Tablodaki ay verinin ayıdır ve izleyen ayın başında açıklanır: basında «Ocak 2026 kira artış oranı» Aralık 2025 verisidir. Her satır iki ayı da yazar. Sorguda kira sözü geçiyorsa (`Ocak 2026 kira`) yazılan ay kira ayı sayılır; geçmiyorsa verinin ayıdır.
- **Sorgudan ne anlaşıldığı her zaman yazılır.** Tek ay, yıl ve aralık yazılabilir (`kasım 2026`, `2026`, `Ocak-Mart 2026`, «2024'ten bugüne»); anlaşılamayan sorguda liste süzülmez ve bu söylenir.
- Tablonun biçimi değişirse ya da gereken 24 aydan biri okunamazsa oran hesaplanmaz, nedeni yazar.
- TBK m.344'ün metni açıldığında yanıt bu kaynağı da gösterir. Kaynak yalnız kendi kullanımınız içindir.

**Merkez Bankası araması (`kurum: "tcmb"`) günlük sözle de bulur.** Sıralama BDDK'dakiyle aynı düzene geçti: sözün ayırt ediciliği tartılır, başlıkta geçmeyen söz için anlam yakınlığı katılır. İlk bölümler zayıf sonuç verirse kalanlara da bakılır (toplam en çok 8 sayfa); bakılmayanlar yine yazar. Mülga metin ve tek bir şirket hakkındaki karar, aranan o değilse arkadadır. Ölçüm (kodu görmeden yazılmış 30 yeni soru): doğru belge 28 soruda ilk beşte; önceki sürüm başka bir 30 soruda 23'te kalmıştı. «Eşleşme belirsiz» uyarısı 30 yanıtın 17'sinde çıkıyor: önceden koyduğumuz 15 sınırını aştı, doğru yanıtta da uyarı görebilirsiniz.

**BDDK'da canlı denemede görülen üç boşluk kapandı.** Sözlerin hepsini beşten çok belge taşıyor ve bunların hepsi Kurul kararıysa, konuya en yakın yürürlükteki düzenlemeler de başta verilir («bankanın bilgi sistemleri denetimi» artık yönetmeliği de getirir). Sorgunun anlam vektörü için bekleme süresi uzadı. Kurul kararı, adında «Rehber» geçen şirket yüzünden rehber sayılmaz. Genelge numarası «2007 / 2», «2007 yılı 2 no.lu» ya da «2007-2 sayılı» diye de yazılabilir.

**Uzun yanıtlar kesilmez.** `proje_takip`in çok satırlı projedeki yanıtı istemcinin sınırını aşıyordu; artık sığacak kadarı verilir, kaçının verilmediği ve nasıl isteneceği yazar. `kunye_dogrula` yanıta sığmayan her atfı adıyla ya da kısa künyesiyle sayar.

**Eski Resmî Gazete listeleri okunabilir.** Yönetmelik ya da tebliğin son değişiklikten sonra yeniden değişip değişmediğini söyleyebilmek için aradaki her günün listesine bakılmış olması gerekir. `RG_GERI_DOLDURMA_GECELIK` ortam değişkeni yazılırsa kapı, geceleri 1 Ocak 2019'a doğru eski listeleri okur (gecede en çok 250 sayfa; ilk engelde o gece durur). Yalnız yönetmelik ve tebliğ başlıkları saklanır. Yazılmazsa kapalıdır.

**Küçük kusurlar.**

- BTK kararının ek PDF'i «okunamadı» sayılmaz. BTK, Sayıştay ve AİHM'de seyrek numara yazımları tanınır; ters yazılmış AİHM başvuru numarasında doğru yazım söylenir. Sayıştay'da daireyle yazılan numara karar diye açılmaz, ilam yolu söylenir.
- Karar aramasındaki «ayrıca bakın» notu hamile adayın işe alınmaması, dizideki yayın ihlali, borsada içeriden öğrenenlerin ticareti ve IMEI'si kapatılan telefon gibi konularda da çıkar.
- Yalnız başka kanunları değiştiren kanunda birden çok yürürlük günü varsa Resmî Gazete'de en çok ikisine sırayla bakılır; bulunamadığı altı saat hatırlanır, aynı soru Resmî Gazete'ye yeniden gitmez. «Geçici madde 1-» gibi yazımlar da tanınır.
- Aramada yazılan T.C. kimlik numarası (boşlukla, noktayla ya da tireyle öbeklenmiş) ve başında 0 olmayan cep numarası, sorgu yapay zekâ modeline gitmeden gizlenir.

### 2.16 Daha açıklanmamış ay (29 Aralık 2026)

Sürüm 2.14.1.

- `resmi_veri(kaynak: "tufe")` daha açıklanmamış bir ay sorulunca «kaynağa erişilemedi» yerine «sonuç yok» döner ve verinin ne zaman açıklanacağını yazar («Ocak 2027 kira» → Aralık 2026 verisidir, Ocak 2027 başında açıklanır). Bu yalnız istenen ayların hepsi içinde bulunulan ay ve sonrasıysa böyledir; açıklanmış olup tabloya daha girmemiş olabilecek ayda «yok» denmez.

## 3. Arşiv

- **Arşivde 8.869.002 karar yüklüdür** (22 Aralık 2026, 17:25): Yargıtay 8.459.764 (1997 – 2 Kasım 2021), Danıştay 386.608 ve Anayasa Mahkemesi 22.630. Danıştay ve Anayasa Mahkemesi'nde veri setinin tamamı yüklendi. Aylık D1 yazma payı dolduğu için yükleme durdu:
  - Yargıtay'ın kalanı **18 Ocak 2027 00:00 UTC'de kendiliğinden** sürer.
  - İstinaf ve ilk derece kararları (emsal) bu sırada **yoktur**: Yargıtay bitince ayrı bir iş akışıyla başlatılır (`docs/kurulum.md`, §D.4).
- **Mevzuat tohumu yüklüdür** (23 Aralık 2026). Açık lisanslı veri setindeki 1.140 belgenin 920'si 11:21–11:27'de yazıldı: 852'si tam, 68'i kısmî (veri setinin bir hükmünü işleyemediği belge). 16:01–16:06'da kenar başlıklarıyla yeniden yüklendi (918 belge); canlıdan okunmuş 64 belge de yeniden okundu. 19:21'deki yayından (`8e867517`) sonra 1960 öncesinin 179 kanunu yazıldı. Kalan 41 belgenin canlıdan okunmuş tam kaydı zaten vardı. Arşivde böylece 1.161 mevzuat metni vardır.
- **Bunların dışında** arşive yalnız canlıdan okunan belgeler girer. `mvdelibas` tohumu kapalıdır.
- **Kapladığı yer** (22 Aralık 2026, mevzuat tohumundan önce): D1'de soğuk katman 3,49 GB, sıcak katman 2,04 GB (toplam tavanı 7,5 GiB); R2'de 9,02 GB (tavanı 12 GiB). Kalan dosyalar tavana sığmazsa yükseltmek ayrı bir kullanıcı kararıdır.
- **Soğuk katmanda metin aranmaz.** Arşivin büyük bölümünü oluşturan soğuk katman yalnız künye arar: oradaki karar `esas_no` ya da `karar_no` ile bulunur; daire yazmak zorunlu değildir (§2.8). Yalnız metinle yapılan arama bu kararları getirmez. Metinle birlikte numara verilirse karar gelir ve metninin aranmadığı `filtre_yok_sayildi` uyarısıyla söylenir. AYM kararları sıcak katmana da kopyalanır: onlarda metin aranır.
- **Hibrit (kelime + anlam) aramanın kapsamı yüklemeden sonra kendiliğinden dolar.** Dizine yalnız sıcak katmandaki belgeler girer. Vektörü bekleyen belge varken kuyruk on dakikada bir 1.000 belgeye tamamlanır, önce mevzuat; bekleyen kalmayınca iş durur. İlk dolum 23 Aralık 2026, 20:02'de yayımlanan sürümle (`ff9562e5`) başladı: ≈ 22.740 belge bekliyordu (≈ 1.097'si mevzuat). Dolum 24 Aralık 2026 gecesi bitti. 164 konu canlıda yeniden soruldu: doğru madde ilk sırada 90 konudan 100'e, ilk beşte 135'ten 136'ya, doğru kanun ilk beşte 149'dan 153'e çıktı. Yeni belge eklenince o belge dizine girene kadar yalnız kelime (FTS) koluyla bulunur. Mevzuat aramasında dizine girmemiş kanunun eksik puanı kelime sırasından doldurulur, kanun bu yüzden geriye düşmez; karar aramasında doldurulmaz. İzleme, durdurma ve geri dönüş: `docs/kurulum.md`, §D.8.
- **Bütün arşivin karar sayımı henüz yapılmadı.** Hangi maddenin hangi sonuçla geçtiğini sayan iş 24 Aralık 2026'da 97.291 kararda denendi (`667a6a24`): 10 dakika sürdü, denetimde yeniden okunan 200 kararın hepsi aynı çıktı. Bütün arşiv için hesap 10–13 saat ve 1 $'ın altıdır (`docs/karar-sayimi.md`). Kullanıcı onayladı (24 Aralık 2026): sayım, 18 Ocak 2027'de sürecek yükleme bitince koşar. O zamana kadar `karsi_tez_tara`nın `dagilim` bölümü `yapilamadi` döner; sözleşmede `mevzuat_getir` için tanımlı `karar_dagilimi` alanı da gelmez. Ölçüm: `docs/olcum/2026-12-24-karar-sayimi-denemesi.md`.
- **Uzak anlam eşleşmesi elenir.** Benzerliği 0,75'in altında kalan eşleşme atılır. Yalnız anlamla gelen sonuç en çok 5'tir ve notta kimliğiyle yazılır; başka sonuç yoksa `eslesme_belirsiz` uyarısı gelir. Ölçüm: `docs/olcum/2026-12-22-anlam-esigi.md`.
- **Mevzuat metni önce canlıdan okunur, arşivdeki yedektir.** `mevzuat_getir` önce canlı kaynağa bakar. Kaynağa ulaşılamazsa arşiv kopyası `bayat_veri` uyarısıyla döner; kopya kısmiyse `metin_eski_olabilir` de gelir. Künyesinde `kaynak_kolu: arsiv_tohum` yazan metin 15 Aralık 2026 tarihli görüntüdür (`gateway/src/arsiv/ice-aktarma/mevzuat-tohum.ts`); `alinma_zamani` yüklemenin değil, metnin gününü gösterir, gün bilinmiyorsa `null`dur.
- **Gömme (Workers AI) ve R2 kotaları sayılır.** Arşiv, aylık gömülen parça sayısını (`gomme_parca_aylik`, ayda 1 milyon; içeriği değişen belgenin yeniden gömülmesi dahil) ve ham kopya yazımlarını (`r2_bayt` 12 GiB tavanına, paketlerle birlikte) sayar; durum `kaynak_saglik` içindeki arşiv bölümünde görünür. İki kotanın dolması farklı sonuç verir. **Gömme kotası** dolunca belge arşive girer ama vektörsüz kalır: kelime aramasında bulunur, anlam aramasına yeni kota döneminde girer. **R2 kotası** dolunca ham kopya yazılamaz ve canlıdan okunan belge arşive **hiç girmez** (arşiv, metni ham kopyadan okur); yalnız gece takibi, değişen mevzuatı ham kopyasız da olsa günceller. Canlı yanıtlar iki durumda da etkilenmez.
- **D1 okuma kotası izlenir.** Arşiv, aylık D1 okunan satır sayısını sayar (`d1_okunan_satir`) ve tavan aşılırsa arşiv kolunu atlar; durum `kaynak_saglik` içindeki arşiv bölümünde görünür. Atlama yanıtta da söylenir: `arsiv_kolu_atlandi/okuma_kotasi` uyarısı gelir, karar getirme ve `kunye_dogrula` «arşivde yok» yerine «aranmadı» der. Sayaç kapının kendi okumalarını sayar; hesap düzeyindeki diğer okumaları kapsamaz.
- **D1 yazma kotasında kapıya pay ayrılır.** Arşiv, aylık D1 yazılan satır sayısını sayar (`d1_yazilan_satir`, tavan 47 milyon). Toplu içe aktarma 45 milyonda durur ve her ayın 18'inde (UTC) başlayan yeni dönemde sürer. Kalan 2 milyon satır, canlıdan okunan belgelerin arşive yazılmasına ve mevzuat tohumuna ayrılmıştır. Sayaç 23 Aralık 2026, 19:28'de, 1960 öncesi kanunlar yazıldıktan sonra, 45.311.287 satırdaydı. 47 milyon da dolarsa dönem sonuna dek arşive yeni belge girmez; canlı yanıtlar etkilenmez.
- **Maddenin kenar başlığı kendi maddesiyle birlikte aranır** ve alıntıda görünür. 190 soruluk yerel ölçümde (yalnız kelime araması) bu, doğru maddenin ilk 5'e girme oranını %66,8'den %73,7'ye, ilk 10'a girme oranını %73,2'den %81,1'e çıkardı. Sonraki maddenin başlığı sanılıp yerinden kopan cümleler de (ör. TMK m.717'nin ikinci fıkrası) kendi maddesine döner. Canlı arşivdeki kanunlar 23 Aralık 2026'da bu hâliyle yeniden yüklendi. Kendi kurulumunuzda daha önce yüklediğiniz kanunları yenilemek için: `docs/kurulum.md`, §D.9.
- **Kısa sorguda sözcüklerin yan yana geçtiği karar ve madde öne gelir** (tırnaksız 2–4 sözcük). Bulunan sonuçlar değişmez, yalnız sıraları değişir.
- **Uzun soruların sonu arşivde aranmaz.** Arşivin kelime araması, sorgunun durak sözcükler dışındaki ilk **12 terimini** kullanır. Fazlası aranmaz ve bu `sorgu_yorumu.notlar`'da kaç terimin dışarıda kaldığıyla söylenir. En ayırt edici sözcükleri başa yazmak ya da soruyu bölmek sonucu iyileştirir.
- **Ham kopya saklama: kaynaklar karara bağlandı; süre ve silme yolu açık.** Kullanıcı kararı (2026-12-21): `aym`, `bedesten`, `resmi_gazete` ve `mevzuat_gov` için ham kopya ve arşiv **açık** (`ham_saklama: true`: kaynak aktif olduğu sürece okunan belgenin özgün baytları R2 `loop-hukuk-ham` kovasına yazılır, metin maskelenerek arşive alınır; bugün dördü de aktiftir), `kvkk` için **kapalı** (`false`). Karar beş izin belgesinin «Saklama kararı» satırında ve manifestlerde kayıtlıdır. **Belirlenmemiş olanlar** (kullanıcı kararı): ham kopyanın **saklama süresi** (bugün süre sınırı yoktur) ve ilgili kişi/silme talebi yolu. Kodda tek bir belgeyi bütün katmanlardan (D1 sıcak, Vectorize, R2 ham) silen bir araç yoktur; silme talebi gelirse `docs/kurulum.md` §D.7'deki adımlar elle uygulanır (yalnız ham katmanı kapsarlar, gerçek kovada henüz denenmediler: §A.9, 9. madde). Silinen belge canlıdan yeniden okunursa yeniden yazılır: engelleme listesi yoktur. Ham kopya ile korpus paketleri aynı 12 GiB `r2_bayt` tavanını paylaşır ve silme sayacı düşürmez; ayrıntı ve adımlar: §D.7.
- **FSEK m.31 / Ek m.8 açık noktaları** (listenin kapalılığı, «Tüm Hakları Saklıdır» bildirimleri, veri tabanı yapımcısı hakkı) çözülmemiştir. Bu yüzden `kvkk` için ham kopya ve arşive alma kapalıdır; ürünleşmede yeniden değerlendirilir (`THIRD-PARTY.md`, §2).

## 4. Uyum katmanı

- **Hukuki görüş değildir; hukukçu onaylı değildir.** Katalogdaki kuralların hiçbiri bir hukukçu tarafından onaylanmamıştır ve onaylanması öngörülmemektedir. En üst düzey «ajan incelemeli»dir ve yanıtlar bunu söyler. Katalogda 73 kural vardır: 65'i yanıtlarda döner, 8'i «taslak»tır ve dönmez. Kural metinleri 22 Aralık 2026'da yeniden yazıldı; üç saklama kuralının (§4.1) metnini 24 Aralık 2026'da kullanıcı onayladı, hukukçu onayı yoktur. «Yükümlülük yok» ya da «uygundur» sonucu üretilmez.
- **Tam kayıt sınırı.** `uyum_kontrol` yanıtı bir boyut bütçesine tabidir. 20 örnek profil üzerinde ölçülen tipik çağrıda tetiklenen 1–31 kesin yükümlülükten (20 profilin 14'ünde 17–31) **tam kayıt yalnız 1–3 kuraldır** (koşullu kurallarla birlikte 1–4); kalanlar özet satırı olarak gelir ve özet satırı yükümlülük metnini, parametreleri, istisnaları, çelişki notunu ve alıntıyı taşımaz. Yanıt bunu açıkça bildirir (`yanit_kirpildi` ve sayılar), yani sessiz bir kayıp yoktur; ama ayrıntı çoğu çağrıda tek seferde gelmez. Tam kaydı istenen kurallar `kimlikler` girdisiyle (en çok 12 kural kimliği) ayrıca istenir. Yanıtta dönen her kural, tek başına istenince 20 örnek profilin hepsinde tam gelir. Birden çok kural istenirse hepsi sığmayabilir: not, sığmayanları adıyla yazar (en çok 10 ad, kalanı sayıyla); onları ayrı çağrıyla isteyin. `sema_tara` `kimlikler` almaz; notu, tam kayıt için `uyum_kontrol`ü yanıttaki profille çağırmayı önerir. Özet satırında `celiski_notu_var`, `istisna_sayisi` ve `parametre_sayisi` alanları vardır; bir kuralda çelişki notu ya da istisna işareti görülürse o kuralın tam kaydı `kimlikler` ile alınmalıdır.
- **Çelişki notlu kurallar.** Dört kuralın `celiski_notu` alanı vardır: AYM E.2024/187, K.2026/42 iptal kararı iki e-ticaret kuralını etkiler (iptal 2027-03-02'de yürürlüğe girer; gün, iki kanunun resmî metninin dipnotlarındadır); 5651 m.9 (AYM E.2020/76) yer sağlayıcı kuralı; KVKK ihlal bildirimi «72 saat» kuralı ikincil kaynaktan alınmıştır. Bakım takvimi: `docs/uyum-bakim.md`.
- **Tazelik.** Taslak olmayan 65 kuralın bütün dayanakları 2026-12-15 tarihli donuk bir mevzuat görüntüsünden (tohum) doğrulanmıştır ve `dogrulama_tarihi` değerleri o gündür: **2026-12-15'ten sonraki mevzuat değişiklikleri denetlenmemiştir.** Kaynak nöbeti (§4.1) ilk okumasından sonraki değişiklikleri işaretler; 15 Aralık ile ilk okuma arasında yapılan değişikliği ancak kuralın alıntısı ya da maddenin kendisi artık yoksa görür. `dogrulama_tarihi`ni ilerletmez. 180 günlük süre 2027-06-13'te dolar; **2027-06-14'ten** başlayarak **65 kuralın tamamı birden** «bayat» uyarısı alır. **Yenileme canlı kapı ister** (`kural-dogrula --yenile --kapi <url> --taze`): tohum güncel mevzuatı doğrulayamaz ve tarihi ileri çekemez. Kapı kanun maddesinin **metnini** de verebilmelidir: 6698 m.9 canlıda okundu (2026-12-22), yenileme komutunun kendisi henüz canlıda denenmedi. Bedesten'in metin servisi düşerse metin mevzuat.gov.tr yedeğinden istenir (§2); o da vermezse yenileme yapılamaz ve kurallar bayat uyarısıyla dönmeyi sürdürür; şubat 2027'deki AYM hazırlığı da aynı koşula bağlıdır. Yenileme yolu ve takvim: `docs/uyum-bakim.md` §1–§2.
- **`isaretci` varsayılan olarak kapalıdır.** Katalogda karşılığı olmayan konular için «işaretçi» (doğrulanmamış `mevzuat_ara` ipucu) yalnız `isaretci: true` verilince aranır; hiçbir zaman yükümlülük değildir. Bu arama canlıda ölçülmemiştir ve kaynak kovalarının hız sınırını kullanır.
- **Katalog yalnız on bir kanuna dayanır:** 193, 213, 5411, 5549, 5651, 6102, 6493, 6502, 6563, 6698 ve 7545. Gelir Vergisi Kanunu (193), Vergi Usul Kanunu (213) ve Türk Ticaret Kanunu'nun (6102) yalnız defter ve belge saklamayla ilgili hükümlerine bakılmıştır; vergi ve ticaret hukukunun öbür hükümleri değerlendirilmez. Suç gelirleri kanunundan (5549) yalnız ödeme ve elektronik para kuruluşunun kimlik tespiti, şüpheli işlem bildirimi ve saklama yükümlülükleri alınmıştır. Başka kanunlar, yönetmelikler ve tebliğler **değerlendirilmez**. Bazı kural metinleri bir yönetmelik ya da tebliğ hükmünü adresiyle aktarır; bu, o düzenlemenin bütününün değerlendirildiği anlamına gelmez ve adresteki metin güncel olmayabilir (`docs/uyum-kapsam.md` §3). Kapsanan kanunlarda da kuralı olmayan hükümler vardır (örneğin 6493 m.31/2: ödeme aracının güvenlik bilgileri). Bilinen boşlukların listesi: `docs/uyum-kapsam.md`.
- **Sektöre özgü kural her sektörde yoktur.** Tetiği doğrudan sektöre bağlı kurallar bugün yalnız `bankacilik` ve `kamu` içindir; `saglik` alanında hiç kural yoktur. Diğer sektörlerde yükümlülükler profilin öbür alanlarından (ör. `kisisel_veri`, `elektronik_ticaret`, `odeme_hizmeti_sunma`) seçilir ve yanıt bunu bir notla söyler: eksiklik, yükümlülük bulunmadığı anlamına gelmez.
- **Yalnız veri işleyen projede ihlal bildirimi kuralı dönmez.** Profilde `veri_isleme_rolu: isleyen` ise Kurula ve ilgili kişiye bildirim kuralı (6698 m.12/5) listelenmez: kanun bu yükümlülüğü veri sorumlusuna verir. Bu, işleyenin yükümlülüğü olmadığı anlamına **gelmez**: ikincil kaynaklara göre Kurulun 2019/10 sayılı kararı, işleyenden ihlali gecikmeden veri sorumlusuna bildirmesini ister. Kararın metni kaynaktan doğrulanmadığı için bu görev katalogda henüz kural değildir (bilinen kapsam boşluğu; `docs/uyum-bakim.md` §3).
- **`sema_tara`** yalnız belirli şema işaretlerini okur; bir şemada işaret görünmemesi bir yükümlülüğün olmadığı anlamına gelmez.
- **Davranış değişiklikleri (2026-12-21).** Önceki geliştirme sürümüne göre istemciyi etkileyebilecek üç fark vardır:
  - Profilin dizi alanlarında (`kullanici_ulkeleri`, `sunucu_ulkeleri`, `ticari_ileti`, `isleme_sartlari`, `internet_hizmet_rolleri`) **aynı öğenin tekrarı artık girdi hatasıdır**; eskiden kabul ediliyordu. İstemci listeyi göndermeden önce tekilleştirmelidir.
  - `sema_tara`'da **tek bir satıcının paketleri artık kesin sonuç vermez**: `@sentry/node` ile `@sentry/browser` birlikte verilse de ilgili profil alanına katkıları `true` değil `bilinmiyor`'dur ve ona bağlı yükümlülükler kesin değil koşullu listelenir. İki ayrı satıcının paketi ya da bir sütun işareti kesindir. Aynı şirketin markaları tek satıcıdır (SendGrid ve Segment → Twilio, Braintree → PayPal); `@ai-sdk/react` gibi yardımcı paketler işaret verir ama satıcı sayılmaz.
  - `calisan_sayisi` **tamsayı** olmalıdır (ya da `bilinmiyor`); `12.5` gibi kesirli değer girdi hatasıdır.

### 4.1 Bu sürümle gelenler

**Saklama süresi sorusu.** `uyum_kontrol`e `sorular: ["ne_kadar_saklanir"]` yazılınca yanıta `saklama` bölümü eklenir: hangi kaydın ne kadar ve hangi günden başlayarak saklanacağı, dayanağıyla. `sorular` en çok iki değer alır.

- Bölüm 11 kayıt türünü tanır (sipariş kaydı, fatura, defter gibi). `kayitlar` süresi bulunanları, `donmeyen` kuralı bu profilde dönmeyen türleri, `kuralsiz` katalogda süre kuralı olmayan kayıtları yazar. Son ikisi «saklamak gerekmez» demek değildir.
- **Süre yalnız o kayıt türü içindir,** bütün kullanıcı verisini saklama izni değildir. Bir kayda birden çok kanun süre veriyorsa hepsi ayrı ayrı gelir, tek sayı verilmez: süreler farklı günlerde başlayabilir.
- **Yanıt büyür:** bu soruda boyut hedefi 24 değil 28 KB'dir (20 örnek profilde ölçülen en büyük yanıt 28.639 bayt). Yer daraldığı için 20 profilin 7'sinde (iki soru birlikte sorulunca 8'inde) hiçbir kuralın tam metni gelmez; not, metnin `kimlikler` ile nasıl isteneceğini yazar.

**Üç yeni saklama kuralı:** vergi defteri ve belgesi (213, 193), ticari defter ve belge (6102), ticari belgenin elektronik saklanması (6102).

- Metinlerini bağımsız ajanlar inceledi, kullanıcı 24 Aralık 2026'da onayladı. **Hukukçu onayı yoktur.** Bu kurallar için yazılan iş kartları **yayımlanmadı**, yanıtta yer almaz.
- Hangisinin döneceğini profildeki `isletme_turu` belirler: `sirket` ve `tacir_sahis`ta üçü de, `esnaf_serbest_meslek`te yalnız vergi kuralı kesin döner; `yok`ta hiçbiri dönmez. **Alan yazılmazsa üçü de koşullu döner:** eskiden aldığınız yanıta üç koşullu kural eklenir.
- e-Fatura, e-defter ve taranmış belge düzenlemeleri değerlendirilmedi (`docs/uyum-kapsam.md`, B54).

**Daha çok tam metin.** Yanıta sığmayan uzun bir kural artık arkasındaki kısa kuralları engellemez: atlanır, adı yanıtta kalır, metni kimliğiyle istenir. Yanıtlar bu yüzden büyüyebilir (24 KB hedefinin içinde). Az kurallı projede de `yanit_kirpildi` uyarısı ilk kez görülebilir.

**Kaynak nöbeti.** Kuralların dayandığı on bir kanun haftada bir, gece işinde (03:30) resmî kaynaktan okunur. `uyum_kontrol` ve `sema_tara` yanıtında `kaynak_nobeti` alanı artık dolu gelir, notlara bir nöbet satırı eklenir.

- **`nobet_guncel_degil`:** kanunlardan en az biri henüz okunmadı ya da iki haftayı aşkın süredir okunamıyor. **Yayından sonraki ilk 03:30 işine kadar her yanıtta çıkar;** beklenen durumdur. Kısa kurulumda nöbet çalışmaz, uyarı hep kalır. İlk gece okunamayan kanun ertesi gece yeniden denenir, uyarı o okunana dek sürer.
- **`kaynagi_degisti:<kimlik>`:** kuralın dayandığı maddenin metni değişti ve buna henüz bakılmadı. Kural yanıtta kalır; maddeyi `mevzuat_getir` ile okuyun.
- Nöbet yönetmelikleri, tebliğleri, Kurul kararlarını ve içtihadı okumaz. İşaret çıkınca yapılacaklar ve aylık denetim: `docs/uyum-bakim.md`, §4.
- Bedesten'e ilk gece en çok 20 istek gider; sonra haftada yaklaşık 10, dört haftada bir 20. Sonuç D1'de tek satırda durur. Gerçek kaynakla ilk karşılaşma ilk gece turudur: canlıda henüz sınanmadı.

**`sema_tara` ve `ALTER TABLE`.** `ALTER TABLE … ADD COLUMN` ile eklenen sütunlar da okunur: aynı şemadan daha çok işaret çıkabilir. Sütunun adını ya da türünü değiştiren satırlar (`RENAME`, `MODIFY`) taranmaz.

**`sema_tara` sözlüğü.** Sağlık, kimlik belgesi, ikamet ve maaş beklentisi için 32 yeni ad kalıbı eklendi (`tani`, `tc`, `ikametgah`…): aynı şemadan yeni işaret çıkabilir. Kişisel sözcüğün yalnız nitelediği adlar (`email_subject`, `address_type`, `address_id`) artık işaretlenmez; `email_id` orta güvenle işaretlenir. Çocuğu gösteren anahtarlar (`ogrenci_id`, `veli_id`) işaretlenmeye devam eder.

- **Boş uyarı olabilir:** başka anlamı da olan sağlık sözcükleri (`ariza_tani`, `dozaj`, `soil_fertility`) `guven: orta` ile işaretlenir. İşaret orta güvenle gelse de profile `ozel_nitelikli_veri: true` yazılır ve yanıta özel nitelikli veri kuralları girer; sütunun ne tuttuğuna bakın.

**Açılış (bütün kapı).** Araçların kodu, büyük listeler ve PDF okuyucu artık ilk kullanımda yüklenir. Kapı daha hafif açılır, bir aracın ilk çağrısı biraz uzar. Yerel yapılandırma kopyası yeni satırlar ister (`docs/kurulum.md`, §A.4); eskisini önce saklayın, eski sürüme dönüş ona dayanır (§D.8).

**Kapı dışında:** projede çalışan `tools/uyum-proje/uyum-karsilastir.mjs` (yönergesi: `docs/karar-kaydi.md`). Sonradan eklenen `tools/uyum-proje/uyum-tara.mjs`, `git diff` çıktısında yeni kişisel veri sütununu, yeni paketi ve yeni dış adresi işaretler; ağa çıkmaz. Silinen rıza ve onay kutularını **taramaz**, bunu ekranda her koşuda söyler (`tools/uyum-proje/README.md`). D1 göçü, yeni bağlama, sır ya da Cron yoktur.

## 5. Kabul testleri (K1–K7) durumu

`tools/kabul/kabul.py` Aşama 1 kabul ölçütlerini canlı kapıya karşı koşturur. Kapıya MCP istemcisi olarak bağlanır, kaynak sitelere doğrudan istek atmaz. Maddelerin tam açıklaması, bayraklar ve K5 ile K7'nin istediği günlük: `docs/kurulum.md`, §A.10 adım 4. Sonuç `GECTI`, `KALDI`, `ELLE` ya da **`DOGRULANMADI`** olur: kanıtı olmayan madde sessizce geçmez, çıkış kodu 2 olur ve **kapı için kanıt sayılmaz**.

| Ölçüt | Geçmesi için | Son canlı koşu (23 Aralık 2026, 06:56) |
|---|---|---|
| K1 | `tools/list` ≡ `contract/araclar.json` | `GECTI`: 15 araç (24 Aralık 2026, 23:47'den beri 17, 26 Aralık 2026, 05:54'ten beri 19, 15:26'dan beri 22) |
| K2 | Etkin kırk sekiz kaynakta (§2.1–§2.3, §2.12, §2.14 ve §2.15'tekiler dâhil) gerçek sorgu canlıdan künye + resmî bağlantı döndürür. Sözle arayan ikinci dilim kaynaklarına hiçbir kararda geçmeyen bir söz de sorulur: 0 sonuç ya da `filtre_yok_sayildi` uyarısı gelmelidir. RTÜK ve Barolar Birliği'nde çok sözcüklü bir konunun ilk kararı konuyu künyesinde taşımıyorsa karara **elle** bakılır. `mevzuat_gov` yalnız yedektir: Bedesten sonuç verdiyse sorulmaz, bu yüzden bugün en iyi sonuç **doğrulanmadı**'dır | `DOGRULANMADI`. 26 Aralık 2026, 06:07 koşusu: 42 kaynaktan 40'ı geçti; `mevzuat_gov` yedek olduğundan sorulmadı; `higm` o an `http_522` verdi (sitesi yanıt vermedi), bir dakika sonra 11 belge getirdi. Anlamsız söz: `rtuk` ve `tbb` geçti, `uyusmazlik` 25 saniyede yanıt vermedi (`zaman_asimi`; «sonuç yok» denmedi). İki çok sözcüklü konu elle bakılacak |
| K3 | Kapalı kaynakta `kaynak_erisilemedi` + doğru sebep. Kaynak **arızası** vakaları canlıda üretilemez: bugün en iyi sonuç **doğrulanmadı**'dır | `DOGRULANMADI`: 3 kapalı kaynağın 3'ü geçti, 5 arıza vakası üretilemedi |
| K4 | CI'daki TLS-kapatma deseni taraması 0 eşleşme | `GECTI`: 713 dosyada 0 eşleşme |
| K5 | 20 eşzamanlı Bedesten sorgusunda gönderimler arası ≥ 3,5 sn ve manifestteki jeton sınırı aşılmamış: en çok 7 sorgu kaynağa gider, gerisi hemen `hiz_siniri` / `jeton_yok` alır | `GECTI`: 6 sorgu kaynağa gitti, 14'ü hemen `jeton_yok` aldı; en küçük aralık 3,51 sn |
| K6 | Bağlanan ajan uçtan uca | elle yapılır; yapılmadı |
| K7 | Sorgu metni kapı günlüğüne sızmaz (nonce) | `GECTI`: 0 eşleşme |

Koşu `f005754a` sürümündeydi, bugünkü canlı sürüm ondan yenidir. Ayrıntı ve «doğrulanmadı»nın nedeni: `docs/olcum/2026-12-23-kabul-olcumu.md`.

K2'nin etkin olmayan iki kaynağı, K3'ün arıza vakaları ve K6 kanıtlanmadan Aşama 1 kapanmaz. Arıza vakaları, bekçinin aralığı ve jeton sınırı ayrıca ağsız testlerle sınanır; testler canlı kanıtın yerine geçmez.

## 6. Ölçüm kayıtları hakkında notlar

- **Kullanıcı kimliği (UA) kaydı.** `docs/olcum/2026-12-kvkk.json` ölçümü `ustaz-hukuk-olcum/0.1 (… +<iletişim>)` kimliğiyle yapılmıştır; üretim kimliği `loop-hukuk-altyapi/<sürüm> (+<iletişim>)` biçimindedir ve köprü yalnız bu öneki kabul eder. İkisi de dürüst ve iletişim adresi taşır; fark yalnızca kayıt tutarsızlığıdır. Ölçüm dosyası geçmiş kayıt olarak değiştirilmemiştir.
- **Ölçüm araçları kurulum için gerekmez.** `tools/olcum`, `tools/arsiv-olcum` ve `gateway/wrangler.olcum.jsonc` yalnız bir kerelik ölçüm içindir; ölçüm Worker'ı deploy edilmez. Ev ya da konut IP'sinden kaynaklara istek atılmaz (`docs/kurulum.md`, §C.1).
- **Git dışı yerel dosyalar paylaşılmaz.** `gateway/wrangler.yerel.jsonc` ve benzeri yerel yapılandırmalar gerçek hesap değerlerini taşır; yedeğe, sohbete ya da paylaşıma girmemelidir. Ölçüm araçlarının bıraktığı yerel durum dizinleri (`tools/arsiv-olcum/.durum/`) kullanım sonrası silinmelidir.

## 7. Lisans

Bu deponun kodu ve belgeleri **PolyForm Noncommercial 1.0.0 ya da PolyForm Internal Use 1.0.0** lisansıyla sunulur (`LICENSE`; kullanıcı kararı 29 Aralık 2026): ücretsizdir; ticari olmayan her kullanım ve kendi işinde araç olarak kullanmak serbesttir, satmak ve ticari bir ürüne ya da hizmete gömmek yasaktır. Önceki sürümler MIT Lisansı ile yayımlanmıştı; o kopyalar için verilmiş izin geri alınmaz, yeni lisans bu değişiklikten sonraki sürümler içindir. Lisans kaynak sitelerden okunan belgeleri ve veri setlerini kapsamaz. Üçüncü taraf bileşenler ve veri setleri için `THIRD-PARTY.md`'ye bakın.

## 8. Depo koruması ve ilk CI koşusu

- **Politika kapısı biçim ve tutarlılık denetler, kimlik doğrulamaz.** Bir kaynağın `aktif` olabilmesi için `sources/validate.py` ve CI'daki politika testleri izin belgesinde makine okunur bir başlık (kaynak kimliği, `karar: onaylandi`, `karar_veren: kullanici`, gelecek olmayan tarihler, manifestle uyumlu `robots`/`kosullar`/`ham_saklama`) ve `docs/olcum/` altında, ölçüm gününü ve manifestteki **her** `izinli_hostlar` değerini adıyla anan bir ölçüm raporu arar; izin belgesinde kullanıcının yanıtını bekleyen yer tutucu (`<YANIT-…>`) kalmışsa aktif kaynağı reddeder; izinli hostlar `.gov.tr` altında, aktif kaynakta yazılı kanarya `boyut` değeri en az 3 olmalıdır. Başlığı kimin yazdığını kod ayırt edemez: **gerçek onay, `CODEOWNERS` + dal koruması + kullanıcının incelemesidir**, başlık yalnız bir beyandır. Bu yüzden `.github/CODEOWNERS` izin belgelerini, ölçüm kanıtlarını (`docs/olcum/`), manifestleri, şemaları, ölçüm araçlarını, manifest politikası kodunu, kaynak durum testini (`gateway/test/manifest-uretimi.test.ts`), uyum kurallarını (`kurallar/`) ve taslak terfi kilidini uygulayan betiklerle pin testini kod sahibine bağlar. Kapıdan hâlâ geçebilen bilinen boşluklar, insan incelemesine bırakılmıştır: emekli `egress: tr` değerinin hâlâ kabul edilmesi, ölçüm raporunun içeriğinin doğruluğunun kodla sınanamaması (kapı yalnız kaynağın, günün ve hostların anıldığına bakar) ve `olculecek → aktif` geçişinin kaynak durumu testinin düzenlenmesine bağlı olması.
- **Code Owner zorunluluğu tek sahipli depoda yazarı kilitler.** GitHub'da *Require review from Code Owners* açıkken kod sahibi tek kişiyse ve PR'ı o açıyorsa, yazar kendi PR'ını onaylayamayacağından birleştirme için ikinci bir yetkili hesap ya da yönetici geçişi (*bypass*) gerekir. Bunu bilerek seçin: ayarı açmak koruma getirir ama tek kişilik depoda yönetici geçişini alışkanlık hâline getirirse koruma kâğıt üstünde kalır. Depoyu çatallarsanız (fork) `CODEOWNERS`'taki hesabı kendi hesabınızla değiştirin: depoya yazma yetkisi olmayan ya da var olmayan bir hesap sessizce yok sayılır ve koruma kalkar.
- **İlk CI koşusunda gözlenecekler** (ağsız doğrulanamadı): (1) bütün `uses:` satırları 40 haneli SHA'ya sabittir; yanlış bir SHA işi ilk koşuda «bulunamadı» ile düşürür, `actions/checkout` adımının çözüldüğüne bakın (Dependabot SHA'ları günceller); (2) `gitleaks` işi yeşil mi, sahte pozitif var mı: yapılandırmada yalnız `gateway/test/fixtures/tls-koprusu/yaprak.key.pem` yol istisnasıdır, ikili varsa yerelde `gitleaks detect --config .github/gitleaks.toml` ağsız çalışır; (3) Dependabot ilk hafta köprünün taban görüntüsü için de öneri açıyor mu: `Dockerfile` görüntüyü tam sürüm etiketi ve özetle (digest) sabitler, yani güvenlik yaması kendiliğinden gelmez. Dependabot Node 22'nin yeni yama ve ara sürümlerini etiket değişikliği olarak önerecek biçimde ayarlıdır (ana sürüm önerileri yok sayılır); öneri açtığı bu depoda henüz canlı görülmedi. İlk hafta öneri gelmezse sürümü ve özeti elle güncelleyin (`gateway/kaplar/tls-koprusu/README.md`, «Taban görüntüyü güncelleme»).

## 9. Kullanıcıda bekleyen kararlar

| Karar | Nerede |
|---|---|
| Ham kopya **saklama süresi** ve silme talebi yolu (kaynak başına `ham_saklama` karara bağlandı: §3) | `docs/kurulum.md`, §D.7 |
| Kalıcı Workers günlüğü (observability) tutulup tutulmayacağı | §1 |
| Ürünleşmede FSEK m.31 / Ek m.8 açık noktaları ve `kvkk` ham kopyası | §3 |
| Ürünleşmeden önce Ticaret Bakanlığı'ndan (Reklam Kurulu), Rekabet Kurumu'ndan ve SPK'dan izin istenmesi: üç kaynak bugün yalnız kendi kullanımınız için açık | §2.1 ve `docs/izinler/`, §7 |
| Aynı izin, §2.2'deki on kaynağın kurumlarından: Adalet Bakanlığı, Çalışma Bakanlığı, HSK, RTÜK, Türkiye Barolar Birliği, Uyuşmazlık Mahkemesi, YÖK | §2.2 ve `docs/izinler/`, §7 |
| Aynı izin, §2.3'teki yirmi dört kaynağın kurumlarından; HCCH ve BM ticari kullanımı açıkça yasaklıyor | §2.3 ve `docs/izinler/`, §7 |
| Code Owner zorunluluğunun açılıp açılmayacağı | §8 |
| Köprünün Node ana sürümü: Node 22'nin desteği 2027-04-30'da biter; ana sürüm önerileri yok sayıldığı için Dependabot geçişi hatırlatmaz | `gateway/kaplar/tls-koprusu/README.md`, «Taban görüntüyü güncelleme» |

**22 Aralık 2026'da karara bağlananlar:** arşivin tam yüklenmesi onaylandı (§3); düzey verilmeyen karar araması yalnız Yargıtay ve Danıştay'ı tarar (§2).
