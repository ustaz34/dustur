# İnceleme: odeme.bilgi_sistemleri.banka_usul_esaslari (TASLAK; yalnız tasarım incelemesi, terfi yok)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazar raporları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Kapsam: kural `durum: taslak` (kaynak bekleniyor); bu not terfi değerlendirmesi değil, tasarım incelemesidir. Terfi, kaynak metin kapıdan alınıp bu not yenilenmeden yapılmamalıdır. Taslak hiçbir yanıtta yükümlülük olarak dönmez (derleyici/motor: taslak = kapalı); bu inceleme o korumayı sorgulamıyor.

Kural-ozeti: 1b31dae6cc7648b7504a8b4cc3cb5d228fad4ed6a3339ed196ad275c09dc939a

## Kapsam ve tetik

Tetik: `herhangi[odeme_hizmeti_sunma: true, elektronik_para_ihraci: true]`. Yükümlülük (taslak): ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca (TCMB) belirlenir (6493 m.23/1 üçüncü cümle); yurt içi barındırma ve istisna/izin koşulları bu kuralda yazılı değildir.

**Tasarım bulgusu 1: banka dışlaması eksik.** Aynı alandaki dört kardeş kuralın tetiği `degil{sektor: bankacilik}` içeriyor (commit 6a9c908, banka dışlaması); bu taslakta yok. m.23/1'in üçüncü cümlesi yalnız "ödeme kuruluşu ve elektronik para kuruluşu"nun bilgi sistemlerini Bankaca belirlenecek usul ve esaslara bağlar; bankalar bu cümlenin muhatabı değildir (bankaların bilgi sistemleri BDDK düzenlemesinde: bankacılık alanındaki kurallar, ayrı not). Bu hâliyle terfi edilirse `sektor: bankacilik` + `odeme_hizmeti_sunma: true` olan bir bankaya (fikstür p16) "TCMB usul ve esasları" gösterilir: yanlış kitleye hukuki iddia. Terfiden önce `tum[herhangi[...], degil{sektor: bankacilik}]` biçimine getirilmeli.

**Tasarım bulgusu 2: kaynak enstrümanı yönetmelik değil, Tebliğ (ikincil; doğrulanmadı).** Taslağın başlık, parametre ve dosya yorumları "Bankanın ... usul ve esasları"ndan söz ediyor; enstrümanı adlandırmıyor ("adı ve maddesi doğrulanmadı"). İkincil kaynaklara göre (alomaliye mevzuat indeksi, turmob; hiçbiri birincil değil, açılan yok) m.23/1 üçüncü cümlesinin (ve m.12, m.14, m.14/A, m.18, m.21) uygulaması TCMB'nin "Ödeme ve Elektronik Para Kuruluşlarının Bilgi Sistemleri ile Ödeme Hizmeti Sağlayıcılarının Ödeme Hizmetleri Alanındaki Veri Paylaşım Servislerine İlişkin Tebliğ"inde bulunuyor: RG 1/12/2021-31676; 7/10/2023-32332 ile değişik, değişiklik m.21/4'ü ekliyor ("yurt dışı paylaşımda verinin yurt içinde saklanmasına devam" şartı; özetin kaynağı bir üçüncü taraf sitesi). Madde başlıkları (m.9 veri güvenliği, m.14 süreklilik, m.15 ikincil merkez, m.16 dış hizmet) yalnız indeks düzeyindedir; metin hiç okunmadı. Dolayısıyla yazarın "kalıcı bağımlılık: Bankanın çıkardığı usul ve esaslar (adı ve maddesi doğrulanmadı)" tespiti isabetli; **adlandırma** düzeltilebilir: "Bankanın (TCMB) Tebliği" (enstrüman türü Tebliğ).

**Tasarım bulgusu 3: kimlik/başlıktaki "banka" belirsizliği.** `banka_usul_esaslari` bir okuyucuya 5411 bankaları için BDDK usul/esasları gibi gelir; alan `odeme`, ama katalogda `bankacilik` alanı da var ve `bankacilik.bilgi_sistemleri.*` kuralları gerçekten bankaların sistemlerini düzenliyor. Terfiden önce kimlik `odeme.bilgi_sistemleri.tcmb_usul_esaslari` (ya da `.tcmb_tebligi`) olarak yeniden adlandırılmalı; taslakta ucuzdur (tek `ilgili` bağı: `odeme.kayit.yurt_ici_saklama`; başka kural bu kimliğe bağlı değil). Başlıkta "Bankanın belirleyeceği" → "Bankanın (TCMB)".

**Tasarım bulgusu 4: `veri_yeri_etkisi: yurt_ici_zorunlu` metinle çelişiyor.** Yükümlülük metni açıkça "sistemlerin ve yedeklerin yurt içinde bulundurulup bulundurulmayacağı, istisna ve izin koşulları bu kuralda belirtilmemiştir" diyor; kanun düzeyinde yurt içi emri yalnız sistem işleticisi içindir (m.23/1 ikinci cümle). Alanın değeri ise `yurt_ici_zorunlu`. Taslak oldukça sorun yok (motor taslağın `veri_yeri_etkisi`ni okumuyor), ama yazarın planı "kaynak gelince parametreyi sil, surum artır" olduğundan, terfide alan **eski değeriyle** kalabilir ve metinde olmayan bir "yurt içi zorunlu" iddiası çıktıya taşınır (`require_human_review` ve `veri_nerede_durabilir`). Çözüm: şimdiden `veri_yeri_etkisi: kosullu` (ya da `null`) yap; terfide yalnız doğrulanmış Tebliğ hükmüne göre `yurt_ici_zorunlu`a yükselt. İkincil özet (m.21/4) yurt dışı paylaşımda "yurt içinde saklamaya devam" şartından söz ediyor: bu, kanun düzeyinde olmayan bir yurt içi saklama emrinin Tebliğde var olabileceğine işaret eder ama kapsamı (hangi veri, hangi sistem) bilinmiyor: `kosullu` doğru kategori.

**Tasarım bulgusu 5: alıntı gereğinden uzun.** Dayanak alıntısı m.23/1'in ikinci **ve** üçüncü cümlelerini birleştiriyor; ikinci cümle (sistem işleticisi) bu kuralın konusu değil (tetikte sistem işleticisi yok). Yalnız üçüncü cümle kullanılmalı: `Ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca belirlenir.` (tohum metninde birebir alt dize; doğrudan metin eşleştirmesiyle sınandı, `kural-dogrula` ile ayrıca çalıştırılmadı). Daha kısa ve doğru alıntı, "yedekler yurt içinde" iddiasının dayanak olarak ödeme kuruluşuna yanlış yansımasını da önler.

**Tasarım bulgusu 6: kural-dogrula bu dosyayı doğru sınıflandırıyor.** `dayanak_kaynagi_bekleniyor` parametresi bilerek doğrulanamaz bırakıldığı için betik `parametre_alintida_yok` ile reddeder ve durumu `taslak` bırakır (scratch'te sınandı, 2026-12-21); parametre silinince dayanak alıntısı tohuma karşı DOĞRULANDI. Koruma tasarlandığı gibi çalışıyor; dokunulmamalı.

## Özet ve parametreler

`parametreler`: tek kayıt `dayanak_kaynagi_bekleniyor` (bekleyen dayanak işaretçisi). Terfide silinecek ve yerine gerçek parametreler gelecek (Tebliğ metni okunduktan sonra: süreklilik/felaket kurtarma süreleri, vb.; hiçbiri şimdi bilinmiyor; uydurulmamalı).

## Normlar hiyerarşisi

Kanun m.23/1 (üçüncü cümle) → TCMB Tebliği (ikincil künye, yukarıda) → (varsa) TCMB kararları. Kanun düzeyinde yalnız yetki ve işaretçi vardır; içerik Tebliğdedir; Tebliğ, kanun yetkisi (m.23/1, m.21/6 son cümle: "bilgi sistemleri denetimi ise Bankaca belirlenen usul ve esaslar çerçevesinde") dayanağıyla çıkarıldığı için kanunun alıntısıyla "kanuna dayanır" iddiası doğrudur; içerik iddiası ise doğrulanmadan yazılmamalıdır.

## İçtihat ve Kurul kararları

Yok / aranmadı. Çelişki taraması yapılmadı (`yapilmadi`).

## Doktrin

Okunmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6493 m.21, m.23; `kural-dogrula` kapısız scratch: taslak durumunda REDDEDİLDİ (yalnız bilerek bırakılan parametre), parametre silinmiş scratch kopyada alıntı DOĞRULANDI (2026-12-21).
- Motor deneyi: taslak kuralın hiçbir profilde dönmediği doğrulandı (worktree `kurallar.json` + scratch esbuild paketi).
- İkincil, etiketli, açılmayan kaynak künyeleri: alomaliye (Tebliğ künyesi ve dayanak maddeleri), turmob (Tebliğ PDF indeksi; sıkıştırılmış PDF okunamadı). Tebliğ tam metni hiçbir yerden okunamadı; madde numaraları indeks düzeyinde ve doğrulanmamıştır.

## Önceki karar (surum 1, fc1a841): duzelt

Taslak kalmalı (terfi yok). Terfi öncesi tasarım düzeltmeleri (yazara; `surum` terfide artırılır):

1. Tetiğe `degil{sektor: bankacilik}` ekle (kardeş kurallarla aynı; fikstür p16).
2. `veri_yeri_etkisi`ni şimdiden `kosullu` (ya da `null`) yap; `yurt_ici_zorunlu` yalnız doğrulanmış Tebliğ hükmü kaynaklanarak yazılsın.
3. Dayanak alıntısını yalnız üçüncü cümleye indir (`Ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca belirlenir.`).
4. Kaynağı "Bankanın usul ve esasları" yerine "TCMB Tebliği (RG 1/12/2021-31676 ve değişiklikleri; ikincil künye, kapıdan doğrulanacak)" diye adlandır; metni kapıdan al, birebir alıntıyı dayanağa ekle, `dayanak_kaynagi_bekleniyor` parametresini sil, `--kapi` ve bağımsız inceleme.
5. Kimliği `odeme.bilgi_sistemleri.tcmb_usul_esaslari`'na (ya da `.tcmb_tebligi`) yeniden adlandır ("banka" 5411 bankası sanılmasın); `odeme.kayit.yurt_ici_saklama` `ilgili`si güncellenir.
6. Katalog boşluğu (yeni kural adayları; kanun düzeyinde ve bu notun kapsamı dışında, koordinatöre): m.21/6 ilk cümle "Ödeme ve elektronik para kuruluşları, bağımsız denetime tabidirler" (kanunun doğrudan koyduğu yükümlülük, bilgi sistemleri bağımsız denetimi Bankaca belirlenen usul ve esaslara bağlı; modellenmemiş); m.31/2 (ödeme aracı güvenlik bilgilerine üçüncü kişi erişiminin engellenmesi; ihlal 1–3 yıl hapis; modellenmemiş); m.18/4 (e-para kuruluşunun faaliyetlerini bankalar aracılığıyla yürütmesi); m.12/5 kapsamındaki (b)/(h) istisna işletmelerinin TCMB'ye yıllık raporlaması (ikincil, 50 milyon TL).

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı düzelten: ayrı ajan (`e9fb6e9`; inceleyen bağımsızdır, yazar raporu okunmadı). Kapsam: `git show e9fb6e9` ile yalnız bu kuralı ve ilgili şema açıklamalarını değiştiren hunk'lar.
- Yöntem: kuralın `e9fb6e9` sürümü okundu; `kural-dogrula --siki` (kapısız; scratch kopyası) kaynak_dogrulandi kuralda DEĞİŞMEDİ, taslağa döndürülmüş scratch kopyada DOĞRULANDI (tüm alıntılar, istisna dahil); `e9fb6e9` kuralları scratch'te `kurallar.mjs` ile derlendi (hata yok) ve motor deneyleri bu çıktıyla çalıştırıldı (profiller: PSP kullanan mağaza, yalnız `odeme_alma`, fintech, banka, yalnız e-para, aracılık × B2C); worktree'ye, YAML'lara ve `kurallar.json`'a yazılmadı; devlet sitesi açılmadı.

Kapsam: taslak (`surum: 2`, `durum: taslak`); bu karar **tasarım** kararıdır, terfi değildir.

Önceki turdaki (`fc1a841`) tasarım düzeltmelerinin durumu:

1. **Banka dışlaması:** tetik `tum[herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci], degil{sektor: bankacilik}]`, `odeme.kayit.yurt_ici_saklama` ile aynı (test de aynılığı sınıyor). Uygulandı.
2. **`veri_yeri_etkisi`:** `yurt_ici_zorunlu` → `kosullu`; yükümlülük metniyle tutarlı ve YAML yorumu "Banka düzenlemesinin (TCMB) metni doğrulanmadan yurt içi zorunluluğu YAZILMAZ" diyor. Uygulandı.
3. **Alıntı:** yalnız m.23/1 üçüncü cümle ("Ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca belirlenir."); bilerek bırakılan `dayanak_kaynagi_bekleniyor` parametresi taslağı BAŞARISIZ tutuyor (beklenen), parametre silinmiş scratch kopyada alıntı DOĞRULANDI. Uygulandı.
4. **Enstrüman adı (Tebliğ) ve kimlik adı (`banka_usul_esaslari` → `tcmb_...`):** uygulanmadı. Taslak hiçbir yanıtta görünmez (motor deneyi: fintech, banka, yalnız e-para profillerinde taslak kimliği yok), bu yüzden şimdi **gerekli değil**; ama **terfi öncesi gerekli**: kaynak metin kapıdan alınıp enstrüman adı yazılırken kimlik de yeniden adlandırılmalı (5411 bankası sanılmasın).
5. **Katalog boşlukları (m.21/6 bağımsız denetim, m.31/2, m.18/4, 50 milyon TL raporlama):** bu kuralın konusu değil; koordinatörde ayrı iş (özet dosyasında).

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok. *Terfi öncesi gerekli:* madde 4 (enstrüman adı + kimlik) ve kaynak metnin doğrulanması. *İsteğe bağlı:* yok.

## Karar: onay

Gerekçe: taslak tasarımının bloklayıcı üç düzeltmesi (banka dışlaması, `veri_yeri_etkisi: kosullu`, dar alıntı) uygulanmış; taslak olarak kalıyor ve korumalar çalışıyor. Bu `onay` yalnız taslak tasarım onayıdır: terfi yok; terfi için kaynak metin, Tebliğ adı ve kimlik adı ve yeni inceleme gerekir.
