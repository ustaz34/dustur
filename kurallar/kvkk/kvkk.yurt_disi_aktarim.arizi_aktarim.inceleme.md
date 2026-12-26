# İnceleme: kvkk.yurt_disi_aktarim.arizi_aktarim

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 725bb1ddfd11aad71f488b6b5c2ec1e7db633a87b0b2b8880b9b19a4a0e106a2

## Kapsam ve tetik

Tetik: `kisisel_veri`, `yurt_disi_aktarim` ve `aktarim_dayanagi` ∈ {`arizi`, `acik_riza`}. Eşleme doğru: `acik_riza` = m.9/6-a, `arizi` = m.9/6 öbür bentleri (b–f); ikisi aynı kuralda ele alınıyor (m.9/6'da hepsi "arızi olmak kaydıyla" sayılan hâllerdir; açık rıza ayrı bir "yol" değildir). Rol: "veri sorumluları ve veri işleyenler"; evrensel tetik doğru.

**Eksik (esas sorun): "arızi" tanımsız.** Kural ve kanun "arızi olmak kaydıyla" diyor, ama kuralı okuyan ajan bunun ne demek olduğunu öğrenemiyor; özellikle `aktarim_dayanagi: acik_riza` beyan eden ve kullanıcı verisini yurt dışı sunucuya sürekli gönderen bir proje, açık rızanın hâlâ "ana yol" olduğunu varsayabilir (eski m.9/1 mantığı, 1/9/2024'e kadar Geçici m.3(1) ile sürdü). Yönetmelik m.16/1 (RG 10/7/2024-32598; iki bağımsız üçüncü taraf kaynakta aynı): "Düzenli olmayan, tek veya birkaç sefer gerçekleşen, süreklilik arz etmeyen ve olağan faaliyet akışı içinde bulunmayan aktarımlar arızi niteliktedir." Bu, kuralın en kritik uygulama bilgisidir: olağan faaliyet akışındaki, sürekli aktarım (ör. SaaS/bulut hizmetinde kullanıcı verisinin yurt dışında işlenmesi) bu bentlere dayandırılamaz; yeterlilik kararı yoksa uygun güvence (çoğu zaman standart sözleşme) gerekir (Işıkoğlu özeti; Özalp özeti).

Kamu hukuku istisnası m.9/7 ("Altıncı fıkranın (a), (b) ve (c) bentleri, kamu kurum ve kuruluşlarının kamu hukukuna tâbi faaliyetlerine uygulanmaz") kuralda var; doğru.

## Özet ve parametreler

Seed m.9/6 ve /7 ile bent bent karşılaştırıldı. (a) riskler hakkında bilgilendirme kaydıyla açık rıza ✓; (b) ilgili kişi ile veri sorumlusu arasındaki sözleşmenin ifası veya talep üzerine alınan sözleşme öncesi tedbirler ✓; (c) ilgili kişi yararına veri sorumlusu ile diğer bir kişi arasındaki sözleşme ✓; (ç) üstün kamu yararı ✓; (d) hakkın tesisi/kullanılması/korunması ✓; (f) açık sicil: "ilgili mevzuatta sicile erişmek için gereken şartların sağlanması ve meşru menfaati olan kişinin talep etmesi" ✓. **Hata (küçük):** (e) bendinde "Fiili imkânsızlık nedeniyle" ibaresi özetten düşmüş (kanun: "Fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumda bulunan veya rızasına hukuki geçerlilik tanınmayan kişinin kendisinin ya da bir başkasının hayatı veya beden bütünlüğünün korunması için kişisel verilerin aktarılmasının zorunlu olması"). Parametre yok; doğru. `veri_yeri_etkisi: kosullu` makul.

## Normlar hiyerarşisi

Kanun m.9/6–7 üst norm; Yönetmelik m.16/1 (arızi tanımı), m.16/2 (bentlerin sayımı; kanunla aynı), m.16/4 (kamu kurumu istisnası) kanunu tamamlar, çelişmez. Kurul/Kurum yaklaşımı (Rehber 2/1/2025; ikincil): arızi bentleri dar yorumlanır, olağan faaliyet arızi sayılmaz.

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2024-959 (standart sözleşme metinleri; arızi istisnanın dar yorumunu destekleyen ikincil özetler): kuralı tamamlar. Doğrudan "arızi" tanımı Yönetmelik düzeyindedir.
- Bedesten/kapı: bakılmadı.

## Doktrin

- Ulu, A. B. (2026), "Kişisel Verilerin Yurt Dışına Aktarımı", İstanbul Hukuk Mecmuası 84(1), 1–25. https://dergipark.org.tr/en/pub/ihm/article/1972237 — arızi istisnanın üçüncü kademe, sınırlı karakteri.
- Arifoğlu & Aydın bülteni ("KVKK'da Açık Rıza ile Yurt Dışına Veri Aktarımı Mümkün mü?"), ikincil: https://arifogluaydin.com/bulten/kvkk-acik-riza-ile-yurt-disi-aktarimi (açılmadı).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.9/6–7; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2024/07/10/kisisel-verilerin-yurt-disina-aktarilmasi/ (Yönetmelik m.16/1)
- https://www.hukukihaber.net/kisisel-verilerin-yurt-disina-aktarilmasina-iliskin-usul-ve-esaslar-hakkinda-yonetmelik (Yönetmelik m.16)
- https://www.isikoglupartners.com/emsal-kararlar/kvkk-yurt-disi-bulut-sunucu-aktarimi-ve-standart-sozlesme-rejimi/
- https://ozalp.av.tr/en/news/kvkk-cross-border-data-transfer-law-7499
- https://aydinaydin.net/7499-sayili-kanun-ile-6698-sayili-kisisel-verilerin-korunmasi-kanununda-yapilan-degisiklikler-hakkinda/ (Geçici m.3)
- https://dergipark.org.tr/en/pub/ihm/article/1972237

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 2`):

1. `yukumluluk`'a ekle: "Arızi aktarım; düzenli olmayan, tek veya birkaç sefer gerçekleşen, süreklilik arz etmeyen ve olağan faaliyet akışı içinde bulunmayan aktarımlardır; olağan faaliyet akışındaki sürekli aktarımlar bu hâllere (açık rıza dâhil) dayandırılamaz." İlk cümle Yönetmelik m.16/1'in lafzıdır: dayanak olarak Yönetmelik m.16/1 eklenmeli (alıntı `mevzuat_getir` ile kapıdan birebir alınmalı; `dogrulama_kaynagi: mevzuat_gov`; `tr_uri` biçimi için `tr://yonetmelik/<mevzuat_no>/m16`). İkinci cümle bu tanımın sonucudur (yorum). Yönetmelik dayanağı kapıdan doğrulanamazsa her iki cümle de kataloğa alınmamalı (kaynaksız yükümlülük olmasın); bu durumda `yukumluluk` değişmeden kalır ve arızi tanımı yalnız `celiski_notu` içinde işaretçi olarak (Yönetmelik m.16/1) belirtilir.
2. `yukumluluk` (e) bendi: "(e) fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumda bulunan veya rızasına hukuki geçerlilik tanınmayan kişinin kendisinin veya bir başkasının hayatı ya da beden bütünlüğünün korunması için aktarımın zorunlu olması;"
3. Önerilen `celiski_notu`: `{ not: "Yönetmelik m.16/1 arızi aktarımı sınırlayıcı biçimde tanımlar (düzenli olmayan, süreklilik arz etmeyen, olağan faaliyet akışı dışı); kanun m.9/6 ile çelişmez, tamamlar. Kurul 2024/959 standart sözleşmeyi sürekli aktarımın ana yolu yapar. İkincil kaynak; kapı taraması yapılmadı.", tr_uri: [tr://kurul/kvkk/2024-959] }`.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. "Arızi" tanımı (Yönetmelik m.16/1) ve sonucu (olağan faaliyet akışındaki sürekli aktarımlar bu hâllere, açık rıza dâhil, dayandırılamaz) → YAPILMADI (kapı yok). İlk notumdaki yedek yol (yukumluluk değişmeden kalır, tanım `celiski_notu` işaretçisi olarak yazılır) da tam uygulanmadı: `yukumluluk` değişmedi ama `celiski_notu` null.
2. (e) bendine "fiili imkânsızlık nedeniyle" → UYGULANDI: `yukumluluk` (e) bendi ve dayanak (e) alıntısı kanun metniyle aynı.
3. Kanun hükmü m.9/6 (a–f) ve m.9/7 (kamu hukuku faaliyetlerinde a, b, c uygulanmaz) bent bent tohumla yeniden karşılaştırıldı: yanlış yok; tetik `aktarim_dayanagi ∈ {arizi, acik_riza}` doğru.
- Tanımın doğruluğu bu turda yeniden sınandı: lafız ("düzenli olmayan, tek veya birkaç sefer gerçekleşen, süreklilik arz etmeyen ve olağan faaliyet akışı içinde bulunmayan aktarımlar") ek bağımsız üçüncü taraf özetlerinde de aynı çıktı (arama özeti; açılmadı); aynı kaynaklar sürekli kullanılan bir bulut hizmetinin arızi aktarıma dayandırılamayacağını söylüyor.
- HÜKÜM (sorulan: tanım olmadan kabul edilebilir mi?): EVET, olduğu gibi kabul edilebilir; terfiyi engellemez. Gerekçe: kural yanlış bir şey söylemiyor; "arızi olmak kaydıyla yalnız" kanun lafzı, başlık ("yalnız sayılı hâllerde") ve `genel_sistem` kuralındaki "açık rıza … yalnız altıncı fıkradaki arızi hâller arasında sayılmıştır" cümlesi açık rızanın ana yol olmadığını zaten söylüyor; eksik olan tanım bir yorum/uygulama katmanıdır, kanun metninin düzeltilmesi değil. Ancak bu, 11 kural içinde en değerli sonraki adımdır: tanım ve sonucu kapıdan doğrulanmış dayanakla (`tr://yonetmelik/<mevzuat_no>/m16`, `dogrulama_kaynagi: mevzuat_gov`) eklenmeli; kapı yoksa 2018/10 kuralındaki gibi kuralın içine "kaynaktan doğrulanmamıştır" işaretiyle eklenmesini de onaylarım (metin ilk turdaki notta). Tanım eklenmeden kural `hukukcu_onayli`ya çıkmamalı.
- Rol tetiği: rolden bağımsız (m.9 "veri sorumluları ve veri işleyenler"); doğru.
- Yeni bir hata: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `f62f210461b657a5c61ea2afaee1d067e959527dc8d8b2780aff5941e26f849c`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda bakılan ek kaynaklar (erişim 2026-12-21):
- https://imer.av.tr/kvkk-araclari/yurt-disina-veri-aktarimi-standart-sozlesme-rehberi (arama özeti)
- https://www.erdem-erdem.av.tr/bilgi-bankasi/kisisel-verilerin-yurt-disina-aktarilmasinda-yasanan-son-gelismeler (arama özeti)
- https://www.lexology.com/library/detail.aspx?g=7f0056a0-565e-4c0f-801c-d1ee5e60f9db (arama özeti)

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: giriş cümlesi, "arızi" sözüne ilişkin iki cümle ve yönetmelik cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `afeff51e02b403695366700356eaf3fbd0a243893784503f26c1bddb76e0d438` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Giriş doğru yönde.** m.9/6 "uygun güvencelerden herhangi birinin sağlanamaması" der. m.9/4 tek güvenceyi yeterli saydığına göre, biri sağlanabiliyorsa arızi yola geçilmez. "Hiçbiri sağlanamıyorsa" bu anlamı açık söyler; surum 3'ün sözü, bir güvencenin eksikliği yetermiş gibi okunabiliyordu.
2. **"Arızi" açıklaması Kanun hükmü gibi yazılmamış.** Sözcük Kanunun tohumdaki 36 satırında yalnız m.9/6'da geçer, tanımı yoktur; metin bunu söyler ve sonucu "sözcük anlamıyla" diye bağlar. Kullanıcı verisini yurt dışındaki sunucuda tutmak süreklidir, örnek bu anlama uyar.
3. **"Açık rıza bunu değiştirmez" doğru.** Açık rıza m.9/6-a'dadır; fıkranın girişindeki "arızi olmak kaydıyla" koşulu ona da uygulanır.
4. **Bentler.** (a)–(f) ile m.9/7'deki kamu hukuku ayrığı yeniden karşılaştırıldı; fark yok.

Bu notun ilk bölümü Yönetmelik'in arızi aktarım tanımını ikincil kaynaktan aktarır; tanım metindeki sözcük anlamıyla aynı yöndedir. Yönetmelik burada okunmadı.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 5, 6, 9 ("arızi" sözü için Kanunun tamamı); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Yönetmeliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 4'ten sonra değişen yerler: (f) bendine eklenen sicil sınırı; "'Arızi' Kanunda tanımlı değildir." cümlesinin yerine gelen tanım ve ona uydurulan örnek cümlesi; "Aktarımın usul ve esasları yönetmelikle düzenlenir (m.9/11; metni bu katalogda doğrulanmadı)." cümlesinin çıkması. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `1f08d6558a5070ff1cf2f8dff4f8def93761a03ea507d4fde12d28b18bf7f654` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Tanım m.16/1'in dört ölçütüyle aynı:** düzenli olmayan, tek veya birkaç sefer gerçekleşen, süreklilik arz etmeyen ve olağan faaliyet akışı içinde bulunmayan. Surum 4'ün sözcük anlamına dayanan sonucu değişmedi; artık düzenlemenin kendi sözüne dayanıyor.
2. **Örnek ölçütlere uyuyor.** Kullanıcı verisini yurt dışındaki sunucuda tutmak süreklidir ve ürünün olağan işleyişidir. Açık rıza m.9/6'nın (a) bendidir; fıkranın girişindeki "arızi olmak kaydıyla" ona da uygulanır.
3. **Sicil sınırı doğru bende bağlı.** m.16/3-a yalnız (f) bendindeki aktarımlar içindir. Ayraçtaki söz hükmün bir yarısını taşıyor (aşağıdaki öneri); yazdığı yarı doğru.
4. **Kamu ayrığı** m.9/7 ve Yönetmelik m.16/4 ile aynı: (a), (b) ve (c) bentleri. (a)–(f) bentlerinin sözü değişmedi.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): m.16/3-a aktarımın "kişisel verilerin veya kişisel veri kategorilerinin tamamını" içermesini yasaklar. "(sicilin tamamı aktarılamaz: …)" sözüne göre, kayıtların bir bölümünü bütün kategorileriyle aktarmak serbest sanılabilir. Öneri: "(verilerin ya da veri kategorilerinin tamamı aktarılamaz: tr://yonetmelik/40863/m16)" (+29 B). Yer için (e) bendinde "korunması için aktarımın zorunlu olması" yerine "korunması için zorunlu olması" yazılabilir (−12 B; (c)–(d) bentleri de böyle). Onayı engellemez: kullanım alanı dar, yazılan söz yanlış değil, adres maddeye götürüyor.

Metinde anılan ama dayanaklarda olmayan madde: Yönetmelik m.16. Değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 9; Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`, 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; tamamı okundu). Kuralın 8 alıntısının hepsi m.9'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, iki değişikliği öneren denetçilerden de ayrıdır. "Arızi" açıklamasındaki örneği (kullanıcı verisini yurt dışındaki sunucuda tutmak) denetim turunda bu inceleyen önermişti; onu surum 4 ve surum 5 bölümlerinde başka denetçiler onayladı. Bu bölüm yalnız surum 6'nın farkını onaylar. surum 5 notundaki öneri ile, kendi önerisi olduğu için onaydan çekilen denetçinin "yanlış bulmadım" sözü baştan biliniyordu. Yazarın raporu karardan sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra iki söz değişti. (f) bendindeki ayraç "sicilin tamamı aktarılamaz" yerine "verilerin ya da veri kategorilerinin tamamı aktarılamaz" oldu; (e) bendindeki "korunması için aktarımın zorunlu olması" sözünden "aktarımın" çıktı. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü.
- İncelenen özet: `725bb1ddfd11aad71f488b6b5c2ec1e7db633a87b0b2b8880b9b19a4a0e106a2` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **(f) bendi hükmün iki yarısını da taşıyor.** Yönetmelik m.16/3-a, aktarımın sicildeki "kişisel verilerin veya kişisel veri kategorilerinin tamamını" içermesini yasaklar. Önceki söz, kayıtların bir bölümünü bütün kategorileriyle aktarmayı serbest gösterebiliyordu. Yasak yalnız (f) bendindeki aktarım içindir; ayraç da o bendin içinde duruyor.
2. **(e) bendinde anlam değişmedi.** Zorunlu olması aranan şey, cümlenin başındaki "yurt dışına kişisel veri aktarılabilir" sözünün anlattığı aktarımdır; (c), (ç) ve (d) bentleri de aynı kalıpla yazılı. Kanunun tam sözü ("kişisel verilerin aktarılmasının zorunlu olması", m.9/6-e) dayanak alıntısında duruyor.
3. **m.16/3-b ile çelişki yok.** Yalnız meşru menfaati bulunanlara açık sicilden aktarım, bu kişilere ya da onların talebi üzerine yapılabilir; metin meşru menfaati olan kişinin talebini zaten arıyor.

Metinde anılan ama dayanaklarda olmayan madde: Yönetmelik m.16. Değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.9; Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`; 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; m.16 okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
