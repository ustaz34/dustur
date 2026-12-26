# İnceleme: ticari_ileti.sistem.onay_ve_ret_sistemi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 0311da9e5c3b7d4372487bf5f0b1f786e957b2d1c85bc77ce2bb428ed55f6f39

## Kapsam ve tetik

Tetik `ticari_ileti` ∩ {sms, eposta, arama, push, mesajlasma_uygulamasi}. m.11/5 karma bir hükümdür: (i) Bakanlığın sistem kurma **yetkisi** (yükümlülük değil), (ii) onayların Bakanlıkça belirlenen sürede sisteme aktarılması, aktarılmayan onayın **geçersizliği** (hizmet sağlayıcıyı bağlayan asıl sonuç), (iii) alıcının kontrol süresi ve sürenin bitiminden sonra gönderilenlerin onaylı sayılması, (iv) retin sistem üzerinden kullanılması. Kural bunları doğru sıralıyor; tetik makul (onay alıp gönderen herkes). Esnaf/tacir alıcıları için onay yoktur, ama Yönetmelik (2020) bu adreslerin de gönderimden önce İYS'ye kaydını ister (ikincil) — kuralda yok.

## Özet ve parametreler

`yukumluluk`un Kanun kısmı m.11/5'in birebir özeti; "Kanun metninde sayısal süre yoktur" tespiti doğru. Parametre yok; doğru. Tohumda dört dayanak aynı fıkradan; `kural-dogrula` DEĞİŞMEDİ.

**Yazarın bayrağı: "İYS" adı — karar.** Ad Kanunda geçmez, ama **Yönetmelikte resmî addır**: Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (RG 15/7/2015-29417) sistemi "Ticari Elektronik İleti Yönetim Sistemi (İYS)" diye tanımlar (m.4/ö; ikincil konsolide metin), işletmeyi Bakanlıkça yetkilendirilen kuruluşa bırakır (m.4/l, m.10/A) ve geçici m.2 mevcut onayların 1/12/2020'ye kadar aktarılmasını ister; sistem fiilen Bakanlığın yetkilendirmesiyle TOBB'un kurduğu İleti Yönetim Sistemi A.Ş. tarafından işletilir (ikincil: hukukihaber) — Kanun m.11/5'in "kurmaya **veya kurdurmaya**" ifadesinin karşılığı. Başlıktaki "(uygulamada İYS)" bu nedenle doğrudur; ancak `yukumluluk` içindeki "incelemede resmî kaynaktan doğrulanmalıdır" cümlesi **çözülmemiş inceleme notudur** ve ajana dönen metinde kalamaz. Ayrıca asıl pratik kural — aktarım süresi — Kanun metninde olmayıp Yönetmelikte: ikincil kaynaklara göre İYS dışında alınan onaylar hizmet sağlayıcı tarafından **üç iş günü** içinde İYS'ye kaydedilir ve onayın alındığını ispat yükü hizmet sağlayıcıdadır (2020 değişikliği). Bu değer kaynaktan doğrulanmadan parametre yapılamaz.

## Normlar hiyerarşisi

Kanun m.11/5 çerçeve; "usul ve esaslar yönetmelikle" (m.11/5 son cümle) diyerek ayrıntıyı Yönetmeliğe bırakır. **Yalnız Yönetmelikte olan ve kuralda bulunmayan yükümlülükler:** İYS kaydı ve onayların aktarımı (süre), tacir/esnaf adreslerinin İYS'ye kaydı ve ret kontrolü, onayın alındığına ilişkin ispat, İYS entegratörleri için Tebliğ (Ticari Elektronik İleti Yönetim Sistemi Entegratörleri Hakkında Tebliğ, RG 18/9/2024-32666; ikincil, açılmadı). Hepsi Kanunla çelişmez; Kanun m.11/5 "aktarılmayan onay geçersiz" sonucunu zaten bağlar.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; açık aramada İYS aktarımına ilişkin doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Durgut, R., "Ticari Elektronik İletiler", Regesta 10(1), 2025, 37–74. https://avesis.istanbul.edu.tr/yayin/55108286-0f46-421f-b9a0-66d2a38b5f36/ticari-elektronik-iletiler
- Eleştirel not (ikincil, gazete/hukuk sitesi düzeyi): İYS'nin özel hukuk şirketince işletilmesi eleştirisi: https://www.hukukihaber.net/ticari-elektronik-ileti-ve-ileti-yonetim-sistemi/amp

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.11; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2015/07/15/ticari-iletisim-ve-ticari-elektronik-iletiler-hakkinda-yonetmelik/ (Yönetmelik m.4, m.10/A, Geçici m.2; ikincil)
- https://www.hukukihaber.net/ticari-elektronik-ileti-ve-ileti-yonetim-sistemi/amp (İYS A.Ş./TOBB; ikincil)
- Arama özeti (açılmadı): https://alomaliye.com/2020/01/04/ticari-iletisim-ve-ticari-elektronik-iletiler/ (2020 değişikliği: İYS kaydı, 3 iş günü); https://www.alomaliye.com/2024/09/18/ticari-elektronik-ileti-yonetim-sistemi-entegratorleri-hakkinda-teblig/

## Karar: onay

(İlk inceleme kararı `duzelt` idi (08c1d28); istenen değişiklikler b3adb81'de uygulandı ve 2026-12-21 tarihli yeniden incelemede doğrulandı — bkz. `## Yeniden inceleme`. Aşağıdaki gerekçe ve liste ilk incelemenin tarihsel kaydıdır.)

Gerekçe: Kanun aktarımı doğru, fakat metinde çözülmemiş bir inceleme notu kalmış ve pratik açıdan asıl kural (aktarım süresi ve İYS kaydı) kuralda hiç yok. Somut değişiklik (`surum: 3`):

1. `yukumluluk`taki "İNCELEME NOTU (İYS) …" cümlelerini şu çözülmüş notla değiştir: "Not (İYS): 'İleti Yönetim Sistemi (İYS)' adı Kanunda geçmez; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelikte (RG 15/7/2015-29417; 2020 değişiklikleriyle) 'Ticari Elektronik İleti Yönetim Sistemi' olarak tanımlanır ve Bakanlıkça yetkilendirilen kuruluş (İleti Yönetim Sistemi A.Ş.) tarafından işletilir. Kanunun 'Bakanlıkça belirlenen süre'sinin karşılığı olan aktarım süresi, tacir/esnaf adreslerinin sisteme kaydı ve ispat Kanunda değil Yönetmelikte düzenlenir; ikincil kaynaklara göre İYS dışında alınan onaylar hizmet sağlayıcı tarafından üç iş günü içinde İYS'ye kaydedilir (Yönetmelik dayanağı kapıdan doğrulanmadığından bu bilgi Kanun dışıdır ve parametre yapılmamıştır)."
2. "İNCELEME NOTU (kanallar)" etiketini "Kanal notu" yap (ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler notundaki karara uygun).
3. Yönetmelik `tr://yonetmelik/…` çözücüsüyle kapıdan alıntılanabildiğinde: dayanak (İYS tanımı/aktarım süresi) ve `parametreler`e `onay_aktarim_suresi: 3 is_gunu` eklenir; o zaman bu not kaldırılır.

Değişiklik sonrası yeni inceleme notu yazılır (özet yenilenir).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Yeniden inceleme (2026-12-21)

Sonuç: **onay** (b3adb81'deki düzeltme ilk incelemenin istediğini doğru uyguluyor; yeni hata bulunmadı). Önceki karar: duzelt (08c1d28). Kural-ozeti satırı b3adb81 sürümüne göre yenilendi.

- Uygulanan: `surum: 3`. "İNCELEME NOTU (İYS)" çözülmüş "Not (İYS)" ile değiştirildi; "İNCELEME NOTU (kanallar)" → "Kanal notu" (istenen 1. ve 2. değişiklik). 3. değişiklik (Yönetmelik dayanağı ve `onay_aktarim_suresi` parametresi) kapı gelene kadar ertelenmişti; doğru: `parametreler: []` kaldı.
- Kontrol: İYS adı: "Ticari Elektronik İleti Yönetim Sistemi" yalnız "ikincil kaynaklara göre" ve "Yönetmelikte" diye anılıyor; **RG numarası, madde numarası, işletici şirket adı verilmemiş** (benim önerimdeki "RG 15/7/2015-29417" ve "İleti Yönetim Sistemi A.Ş." yazarca bilerek çıkarılmış; daha ihtiyatlı) → uydurma/doğrulanamayan atıf yok.
- Kontrol: "Kanunun 'Bakanlıkça belirlenen süre'si" tohum metni m.11/5'te birebir var ("onaylar Bakanlıkça belirlenen süre içinde sisteme aktarılır"); "Bakanlıkça yetkilendirilen kuruluş tarafından işletilir" m.11/5'in "kurmaya veya kurdurmaya" ifadesiyle uyumlu.
- Kontrol: "üç iş günü" açıkça "ikincil kaynaklara göre", "Kanun dışı, kaynaklı değil, parametre yapılmamıştır" etiketli; tohumda olmayan Yönetmelik için `tr_uri`/dayanak eklenmemiş (doğru).
- Açık/küçük not: Yok.
- `celiski_taramasi`/`celiski_notu` bilerek boş (`yapilmadi`/`null`; HEAD şemasında `kismi` yok). `kismi` şemaya girip alanlar doldurulduğunda **Kural-ozeti yeniden değişir** (celiski alanları özete girer): terfide `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile satır yeniden yenilenmelidir.
- Yöntem: `git archive HEAD` (b3adb81) scratch kopyasında `node scripts/kural-dogrula.mjs ../kurallar/ticari_ileti ../kurallar/e_ticaret ../kurallar/internet` (`--kapi` yok, `--siki` da denendi): 18 kural, 18 DEĞİŞMEDİ, 0 başarısız (alıntılar tohumda birebir; denetimin gerçekten alıntı sınadığı olumsuz kontrolle gösterildi: bir sözcüğü bozulmuş alıntı `alinti_bulunamadi` verdi). Scratch'te `node scripts/kurallar.mjs` derlemesi hatasız. Düzeltmeler `git show b3adb81` farkından okundu; yazarın raporunun yalnız `celiski_taramasi`/`celiski_notu` bölümü (koordinatör yönlendirmesiyle) okundu.

Bakılan ek kaynaklar (yeniden inceleme):
- Tohum 6563 m.11/5 (kural-dogrula scratch).

İnceleyen: claude-sonnet-5-5 · Yeniden inceleme tarihi: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra değişen iki yer: Yönetmelik cümlesi ve kanal çekincesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `98deb220e59389372d72fe245b17e7e9f55fbae673ab1bc5b25a35950f35185b` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **"Bu süre ikincil kaynaktandır, Kanunda yazmaz" doğru.** "Bu süre" bir önceki cümledeki üç iş günüdür. 6563 m.11/5 yalnız "Bakanlıkça belirlenen süre" der, sayı vermez. Katalogda bu Yönetmeliğe dayanan doğrulanmış alıntı yoktur.
2. **Kanal çekincesi doğru.** m.2/1-c'ye uygundur ve öbür üç ticari ileti kuralıyla aynı şeyi söyler; push bildirimi ve mesajlaşma uygulaması için sonuç bildirmez.
3. **Düşen sözler.** "Parametre yapılmamıştır" ve "ajan kendi olgularına göre değerlendirir" hukuki bilgi değildi. "Bu bilgi Kanun dışıdır" sözünün İYS notunun tamamı için gördüğü işi "Yönetmelik metni bu katalogda doğrulanmamıştır" görür.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 11 (kanal adları için Kanunun tamamı); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 4'ten sonra değişen yerler: Bakanlığın adı, geçersiz onayın sonucu ve ikincil kaynak uyarısının yazımı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `df50ec22a244b928da901813c19967c4a8e37cc599a9e74b44d2832329a1f576` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Geçersizliğin sonucu doğru.** m.11/5'e göre sisteme aktarılmayan onay geçersiz kabul edilir; m.6/1 iletiyi önceden alınmış onaya bağlar. Metindeki sonuç bu ikisinden çıkar.
2. **Sonuç fazla genişlemiyor.** Söz yalnız "bu Kanun çerçevesinde alınan onaylar"a ve "bunlara dayanan ileti"ye bağlıdır. Onay aranmayan iletiler (m.6/1'in son cümlesi, m.6/2) ve geçici m.1/1'deki eski veri tabanları için bir şey söylemez.
3. **Ceza yazılmaması doğru.** m.12/1, 11 inci maddenin birinci, üçüncü ve dördüncü fıkralarını sayar, beşinci fıkrasını saymaz. Onaysız iletinin cezası m.12/1-a'dadır ve `ticari_ileti.onay.onceden_onay` kuralının konusudur.
4. **Silinen söz eksiklik doğurmuyor.** "Kanun metninde sayısal süre yoktur" çıktı; "süre Kanunda yazmaz" aynı şeyi söyler. İkincil kaynak uyarısı artık yalnız üç iş gününü değil, İYS notundaki bütün bilgileri kapsar.

Metinde anılan ama dayanaklarda olmayan maddeler: m.2, 6. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 6, 11, 12, geçici m.1; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 5) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 5'ten sonra değişen yerler: İYS notu Yönetmeliğin hükümleriyle yeniden yazıldı (kayıt, gönderim yasağı, iki süre, gönderim öncesi denetim, aracının görevi); ileti tanımına ilişkin cümle kısaldı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `b31914f4d8c9001c14f7c7792aff0b25e87365b6ef6b20878232b9fa99a535e4` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kayıt ve gönderim yasağı.** Yönetmelik m.5/2 ticari elektronik ileti göndermek isteyen gerçek ve tüzel kişileri İYS'ye kaydolmakla yükümlü tutar, m.5/3 İYS'de onayı bulunmayan alıcıya gönderimi yasaklar. Metin ikisini de yazar; adres doğru maddeye gider.
2. **İki süre de üç iş günüdür ve hizmet sağlayıcıyı bağlar.** İYS dışında alınan onayın kaydı m.7/11'de, hizmet sağlayıcıya iletilen reddin bildirimi m.9/6'dadır.
3. **Denetimin kalktığı iletiler doğru ayrılmış.** m.6/5 İYS denetimini yalnız m.6/1, 6/2 ve 6/4'teki onaysız iletilerde kaldırır. Tacir ve esnafa gönderimde m.6/6 önce adresin kaydını, sonra ret denetimini ister; metin bunu ayrıca söyler.
4. **Aracının görevi.** m.11/6 gönderenin kaydını, m.11/7 alıcının onayını aracıya denetletir; m.17/A e-postada bu fıkraları uygulamaz. "Aracının bu görevi" sözü ayrığı aracıyla sınırlar: hizmet sağlayıcının kayıt ve onay ödevi e-postada da sürer.
5. **Ceza yazılmaması doğru.** 6563 m.12/1, 11 inci maddenin beşinci fıkrasını saymaz. Yönetmeliğe aykırılığın cezası (m.12/1-d) kapsam belgesinin cezalar satırındadır.
6. **Silinen sözler eksik bırakmadı.** Sistemi kimin işlettiği ve ispat yükünün nerede düzenlendiği çıktı; ajanın yapacağı işi değiştirmezler. "Doğrulanmamıştır" uyarısı, metin okunduğu için kalktı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): Yönetmelik m.2/2 bazı iletileri kapsam dışında tutar (ör. özel öğretim kurumunun öğrencilerine ve velilerine, telekom işletmecisinin kendi hizmeti için abonelerine gönderdikleri); kural bunu söylemiyor. Kanunda böyle bir ayrık yoktur ve onayın sisteme aktarılması Kanunun kendi hükmüdür (m.11/5), bu yüzden metin yanlış değildir. İstenirse "ileti göndermez (tr://yonetmelik/20914/m5)" sözünün ardına: "; özel okulun öğrenci ve velisine iletisi gibi m.2/2'de sayılanlara Yönetmelik değil, Kanun uygulanır" (+108 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.2, 6; Yönetmelik m.5, 6, 7, 9, 11, 17/A. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 6, 8, 11, 12, geçici m.1; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, eklemeyi surum 6 notunda öneren ajandan da, cümleye son biçimini veren koordinatörden de ayrıdır. Kuralın İYS cümlelerini denetim turunda bu inceleyen önermişti; onları surum 6 bölümünde başka bir denetçi onayladı. Yönetmelik m.2/2'yi ve Kanunda böyle bir ayrığın olmadığını da denetim raporunda bu inceleyen anmıştı, ama kuralda değişiklik gerekmediğini yazarak; şimdi eklemeyi yerinde buluyor. Bu bölüm yalnız surum 7'nin farkını onaylar. Önce değişiklik ile dayandığı madde okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi.
- Kapsam: surum 6'dan sonra tek yer değişti: "ileti göndermez (tr://yonetmelik/20914/m5)" sözünün ardına "özel okulun öğrenci ve velisine iletisi gibi Yönetmelik m.2/2'de sayılanlara Yönetmelik uygulanmaz, Kanunda ise böyle bir ayrık yoktur" eklendi. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü.
- İncelenen özet: `0311da9e5c3b7d4372487bf5f0b1f786e957b2d1c85bc77ce2bb428ed55f6f39` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayrık düzenlemedekinden geniş değil.** "m.2/2'de sayılanlara" sözü listeyi kapatıyor. Örnek (b) bendindendir: vakıf üniversitelerinin ve diğer özel eğitim ve öğretim kurumlarının öğrencilerine ve velilerine gönderdiği iletiler. Madde kuruluşu değil iletiyi dışarıda bırakır; cümle de "iletisi" diyerek öyle yapıyor.
2. **"Kanunda ise böyle bir ayrık yoktur" doğru.** 6563'ün tohumdaki 22 maddesinin hepsi, ek ve geçici maddeler dâhil, bu gözle tarandı. m.1/3 yalnız elektronik ticaret hizmet sağlayıcı ve elektronik ticaret aracı hizmet sağlayıcı sıfatlarını kaldırır; içerik ve ret hükümleri (m.7–8) geniş "hizmet sağlayıcı" sıfatını kullanır, onay hükmü (m.6/1) gönderenler arasında ayrım yapmaz. m.6'daki iki istisna başka konudadır ve `ticari_ileti.onay.onceden_onay` kuralında yazılıdır.
3. **"Uygulanmaz" ile yetinilmesi yerinde.** m.2/2'nin (ç) ve (d) bentleri kamuoyunu bilgilendiren iletilerdir; bunlar 6563 m.2/1-c anlamında ticari ileti olmayabilir. Cümle, Kanunun bunlara her durumda uygulandığını söylemiyor.
4. **Kanundaki ödev kaybolmuyor.** Onayın sisteme aktarılması 6563 m.11/5'in kendi hükmüdür ve kuralın ilk cümlelerindedir; ayrık onu kaldırıyor gibi okunmaz.
5. **Yazılmayan ayrıntı.** m.2/2'nin (a) bendindeki elektronik haberleşme işletmecisinin kendi abonesine gönderdiği iletileri 5809 m.50/5–7 ayrıca düzenler. Metin bunu söylemiyor; önceden onay alan işletmeci oradaki izin koşulunu da karşıladığı için cümle onu aykırılığa götürmez.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.2, 6; Yönetmelik m.2, 5, 6, 7, 9, 11, 17/A. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1–9, 11–14 okundu, ek m.1–4 ve geçici m.1–2 kapsam sözleri için tarandı; 5809 m.50; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; m.1–11, 17/A, geçici m.1–2 okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
