# İnceleme: ticari_ileti.ret.ret_hakki_ve_durdurma

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 52ae3b62eb15f819ae8a44adff2c24f75ba5fa8b077597afe08c22e2528b41d9

## Kapsam ve tetik

Tetik `ticari_ileti` ∩ {sms, eposta, arama, push, mesajlasma_uygulamasi}. m.8 hizmet sağlayıcıya yüklenir ve hakkı "alıcılar"a tanır: tüketici, esnaf ve tacir ayrımı yoktur (esnaf/tacire onaysız ileti gönderebilen kişi de ret sonrası durdurmak zorundadır). Kanuni istisna yok; tetik doğru. Kanal kararı için ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler notuna bakınız. Ret hakkı onaya bağlı değildir: onay istisnasına (m.6/1 son cümle) dayanılarak gönderilen bakım/kullanım iletileri için de ret kullanılabilir.

## Özet ve parametreler

`yukumluluk` m.8/1–3'ün doğru özeti: dilediği zaman gerekçesiz ret; ret bildiriminin elektronik iletişim araçlarıyla kolay ve ücretsiz iletilebilmesi ve iletide gerekli bilgilerin sunulması; talebin ulaşmasını müteakip **üç iş günü** içinde gönderimin durdurulması. Parametre `gonderimi_durdurma_suresi: 3 is_gunu`, `olcum_baslangici: talebin_hizmet_saglayiciya_ulasmasi` metinle aynı (Kanun "talebin ulaşmasını müteakip" der; "iş günü" Yönetmelik m.4'te hafta sonu ve resmî tatili dışarıda bırakır, ikincil). `kural-dogrula` parametreyi alıntıda doğruladı. Bir ayrıntı: "durdurur" yükümlülüğü ret edilen **alıcıya** gönderimi kapsar; alıcı başka kanal için onay vermişse o kanal Yönetmelikteki kanal bazlı ret/onay mantığıyla ayrıca değerlendirilir (ikincil, kural bunu yazmıyor; kural için yanlışlık değil).

## Normlar hiyerarşisi

Kanun m.8 üst norm. Yönetmelik m.9 (ret hakkı: aynı kanaldan, ücretsiz, her iletide; ikincil konsolide metin) ve m.10/1 ("üç iş günü") Kanunla birebir uyumlu; İYS üzerinden ret ayrıca Kanun m.11/5 (ticari_ileti.sistem.onay_ve_ret_sistemi). Çelişki yok.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; m.8'e özgü doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Durgut, R., "Ticari Elektronik İletiler", Regesta 10(1), 2025, 37–74. https://avesis.istanbul.edu.tr/yayin/55108286-0f46-421f-b9a0-66d2a38b5f36/ticari-elektronik-iletiler — onay, ret ve şikâyet hakkı çerçevesi.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.8; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2015/07/15/ticari-iletisim-ve-ticari-elektronik-iletiler-hakkinda-yonetmelik/ (Yönetmelik m.9–10, ikincil)

## Karar: onay

Gerekçe: Kanun metni birebir; 3 iş günü parametresi doğru; tetik ve kapsam (alıcılar: tüketici ve esnaf/tacir) doğru. Öneri (zorunlu değil): `yukumluluk`a "Esnaf/tacir istisnası bu yükümlülüğü etkilemez" cümlesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notunu ve surum 3 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: surum 2'den sonra değişen kanal çekincesi ("Kanundaki ticari elektronik ileti tanımı …" diye başlayan iki cümle) ve kuralın bütünüyle tutarlılığı.
- İncelenen özet: `046fe9d839402ca1c2d38dc2a2a5a4fa80da2bbcce4c6a9d1ee82d70c243d282` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6563 m.2/1-c vasıtaları "kısa mesaj hizmeti gibi vasıtalar" diye sayar; liste açık uçludur. "push" ve "mesajlaşma" sözcükleri Kanunun tohumdaki 16 maddesinde geçmez. İlk üç cümle m.8/1–3'ü aktarır, üç iş günlük parametre m.8/3 ile aynıdır; üç alıntı da tohumda birebir vardır.
2. **Kesin sonuç iması yok.** Metin iki kanal için ne "kapsamdadır" ne "kapsam dışıdır" der; kuralın bu kanallarda neden döndüğünü söyler ve tetikteki beş kanalla uyumludur.
3. **Düşen söz.** "ajan kendi olgularına göre değerlendirir" hukuki bilgi değil, süreç yönergesiydi; çıkması kapsam kararını ajana bırakmaz.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "gibi vasıtalar" sözü bu kuralın dayanaklarında değil, m.2/1-c'dedir. "ileti tanımı (m.2/1-c) açık uçludur" yazılırsa kaynağı kayıttan bulunur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 8 (kanal adları için m.1–16); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kanunun ek ve geçici maddeleri, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra eklenen tek söz: tanımın maddesi (m.2/1-c). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `2a8f8b51cdae48c570d7842996b9ea5ab0f69f43662cafdf6618613513960b0c` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Madde doğru.** 6563 m.2/1-c "Ticari elektronik ileti" tanımıdır ve vasıtaları "kısa mesaj hizmeti gibi vasıtalar" diye sayar. "push" ve "mesajlaşma" sözcükleri Kanunun tohumdaki 22 satırında (ek ve geçici maddeler dâhil) geçmez.
2. **Etki.** Surum 3 incelemesinin önerisi uygulandı: tanımın yeri kayıttan bulunur. Cümlenin kalanı ve m.8/3'ün üç iş günü değişmedi.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 8 (kanal adları için Kanunun tamamı); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 4'ten sonra değişen yerler: eklenen ceza cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `270fa95dfa68493663741cadaf61e6f3b9a2c85d33333544aa55cec4bc278d41` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Bent ve tutar doğru.** m.12/1-c, 8 inci maddenin ikinci ve üçüncü fıkralarını sayar: 2.000–15.000 TL. Birinci fıkra alıcının hakkıdır; hizmet sağlayıcının iki yükümlülüğü (ret yolunu sağlamak ve bildirmek; üç iş günü içinde durdurmak) bu bendin içindedir.
2. **Muhatap doğru.** Bent "hizmet sağlayıcılara ve aracı hizmet sağlayıcılara" der; parantezdeki tanım m.2/1-ç ile uyumludur.
3. **Artış.** 5326 m.17/7; "Kanunda yazan tutar" sözü rakamların bu yılın tutarı sanılmasını önler.
4. **Kalan metin değişmedi.** İlk üç cümle ve üç iş günlük parametre m.8/1–3 ile yeniden karşılaştırıldı; fark yok.

Metinde anılan ama dayanaklarda olmayan maddeler: m.2, 12 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 8, 12; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 5) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 5'ten sonra değişen yerler: durdurmanın ticari iletiyle sınırı, reddin İYS'ye bildirilmesi, zorunlu bildirimler, ret yolunun yeri ve kanalı, ceza cümlesinin başı; ileti tanımına ilişkin cümle kısaldı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `8958ef496012f142dd229462d8a6237c5b4eff3ea9a1a33c615ce7e0f61059d6` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Durdurma ticari iletiyle sınırlı.** Kanun m.8/3 "elektronik ileti" der, ama maddenin konusu ticari elektronik iletidir (m.8/1); Yönetmelik m.10/1 bunu açıkça yazar. Mevzuatın zorunlu kıldığı bildirimlerin sürmesi m.9/5'tedir.
2. **İYS'ye bildirim.** m.9/6, hizmet sağlayıcıya iletilen reddi üç iş günü içinde İYS'ye bildirtir. Metin tek süreyi durdurma ile bildirimin ikisine bağlar; iki hükümde de süre budur.
3. **Ret yolu.** Her iletide bulunması m.9/4'te, iletinin gönderildiği kanaldan sağlanması m.9/3'tedir. SMS örneği bu hükmün uygulamasıdır.
4. **Ceza.** m.12/1-c, 8 inci maddenin yalnız ikinci ve üçüncü fıkralarını sayar. Yeni söz cezayı bu fıkralara bağlar, Yönetmeliğin ek ödevlerine yaymaz; tutar aynıdır.
5. **Yazılmayan ayrıntı.** m.9/1'e göre ret, yapıldığı kanalın onayını geçersiz kılar; metin kanalı söylemez. Bütün kanalları durduran ajan hükmün istediğinden fazlasını yapar, aykırılık doğmaz.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "mevzuatın zorunlu kıldığı bildirimler sürer. Ret yolu" yerinde adres yalnız ikinci cümlededir; oysa İYS'ye bildirim ve zorunlu bildirimler de Yönetmelik m.9'dandır. Nokta yerine noktalı virgül ikisini de adrese bağlar (0 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.2, 12; 5326 m.17; Yönetmelik m.9, 10. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 8, 11, 12; 5326 m.17; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, bu değişikliği surum 6 notunda öneren ajandan da ayrıdır. Birleşen iki cümleyi denetim turunda bu inceleyen önermişti; onları surum 6 bölümünde başka bir denetçi onayladı. Bu bölüm yalnız noktalama değişikliğini onaylar. Önce değişiklik ile dayandığı maddeler okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi. surum 6 notundaki öneri baştan biliniyordu.
- Kapsam: surum 6'dan sonra tek yer değişti: "mevzuatın zorunlu kıldığı bildirimler sürer" ile "ret yolu her iletide" sözlerinin arasındaki nokta noktalı virgül oldu. Söz değişmedi. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü.
- İncelenen özet: `52ae3b62eb15f819ae8a44adff2c24f75ba5fa8b077597afe08c22e2528b41d9` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Adres artık bütün Yönetmelik sözlerini kapsıyor.** Cümledeki hükümlerin hepsi m.9 ve m.10'dadır: ticari iletiyi üç iş günü içinde durdurma (m.10/1), reddi İYS'ye bildirme (m.9/6), zorunlu bildirimlerin sürmesi (m.9/5), her iletide ret yolu (m.9/4), aynı kanal (m.9/3).
2. **Kanunun payı kaybolmadı.** Üç iş günü 6563 m.8/3'te de vardır ve kuralın dayanağıdır; Yönetmelik m.10/1 aynı süreyi ticari ileti için yineler.
3. **Ceza ayrı cümlede kaldı.** "Kanuna aykırılıkta (m.8/2–3)" sözü cezayı Kanundaki yükümlülüğe bağlamayı sürdürüyor. surum 6 notundaki öneri böylece kapandı.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.2, 12; 5326 m.17; Yönetmelik m.9, 10. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.8, 12; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; m.1–11, 17/A, geçici m.1–2 okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
