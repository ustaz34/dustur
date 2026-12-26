# İnceleme: ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 24d82fd8eb3623bf42f3ee69442f46e3624fa7fe5114a0d3131eebec470140b9

## Kapsam ve tetik

Tetik `ticari_ileti` ∩ {sms, eposta, arama, push, mesajlasma_uygulamasi}. m.7, "ticari elektronik ileti"yi (m.2/1-c) gönderen **hizmet sağlayıcıya** (m.2/ç: elektronik ticaret faaliyetinde bulunan herkes) yüklenir; alıcının tüketici ya da esnaf/tacir olması fark etmez (m.6/2 yalnız **onayı** kaldırır, içerik ve kimlik bilgisi yükümlülüğünü kaldırmaz). Tetik bu nedenle doğru: B2B ve B2C birlikte kapsanır, kanuni istisna yoktur.

**Kanallar (yazarın bayrağı) — karar.** m.2/1-c kapalı liste değildir ("… gibi vasıtalar"); ölçüt vasıtanın adı değil, iletinin (i) elektronik ortamda, (ii) belirli bir alıcıya yöneltilerek, (iii) ticari amaçla gönderilen veri/ses/görüntü içerikli ileti olmasıdır. Mesajlaşma uygulaması iletisi (WhatsApp/Telegram: alıcının numarasına/hesabına yöneltilmiş, kısa mesajın işlevsel eşdeğeri) ve hedef kullanıcıya gönderilen push bildirimi bu ölçütü karşılar. Yorum "gibi" ibaresinin lafzındadır, kıyas değildir; fazla kapsama yönü güvenlidir. Ancak: (a) Kanunda ve Yönetmelikte bu kanallar adıyla geçmez; push için yalnız ikincil kaynak (hukuk bürosu notu) vardır, mesajlaşma uygulamaları için Bakanlık/İYS görüşü **bulunamadı**; (b) kullanıcı uygulamayı kullanırken herkese gösterilen genel afiş/banner "gönderilen ileti" değildir; (c) KVKK Kurumunun 14/1/2026 tarihli anlık bildirim duyurusu (ikincil özet) ayrıca amaç bazlı açık rıza arar: 6563 onayı KVKK rızasının yerine geçmez (`ilgili`ye kvkk.riza.acik_riza_nitelikleri eklenmesi önerilir). Sonuç: tetik beş kanalı da kapsar; metindeki "İNCELEME NOTU (kanallar)" içerik olarak doğrudur, yalnız etiketi çözülmüş karara göre "Kanal notu" yapılmalıdır (kozmetik).

Sınır: yalnız "ticari amaçlarla gönderilen" iletiler kapsamdadır; tanıtım içermeyen işlem/teslimat/abonelik bildirimleri ve OTP tanım dışıdır (ikincil kaynak: Yönetmelik m.6/2 bunları onaydan muaf tutar). Ajan iletinin ticari amaç taşıyıp taşımadığını kendi olgularına göre değerlendirir.

## Özet ve parametreler

`yukumluluk` m.7/1–3'ü bire bir yansıtıyor: içerik onaya uygun; tanınma bilgisi ve "haberleşmenin türüne bağlı" erişilebilir iletişim bilgisi (telefon, faks, kısa mesaj numarası, e-posta); konu, amaç ve başkası adına yapılıyorsa kim adına. Üç dayanak aynı madde metnindendir (aynı `metin_sha256`), fıkra adresleri (f1/f2/f3) doğru; `kural-dogrula` DEĞİŞMEDİ. Parametre yok; doğru (süre/eşik içermiyor).

## Normlar hiyerarşisi

Kanun m.7 üst norm. Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (RG 15/7/2015-29417; 4/1/2020 ve 28/8/2020 değişiklikleriyle; ikincil konsolide metin) iletide zorunlu bilgileri somutlaştırır: tacir için MERSİS no ve ticaret unvanı, esnaf için ad-soyad ve T.C./vergi kimlik no; sesli aramada iletişimin ticari amacı ve kimlik beyanı; SMS/e-postada amaç ibaresi (konsolide metinde m.8; bir hukuk sitesi "m.14" diyor — madde numarası kapıdan doğrulanmalı). Bunlar Kanunla çelişmez, onu tamamlar; ama yalnız Yönetmelikte olduğu için kuralda **yoktur** (kapsam boşluğu; `tr://yonetmelik/…` çözücüsüyle kapıdan alıntılanmadan kurala girmemeli). m.11/6: Bakanlık, m.3–8 yükümlülüklerinin aracı hizmet sağlayıcılara uygulanmasını düzenleyebilir.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı** (kapı yok). Açık kaynak aramasında m.7'ye özgü doğrulanabilir Danıştay/Yargıtay kararı bulunamadı (arama sonucu çıkan Danıştay İDDK E.2018/3555 K.2019/6100 kararı açıldı: elektronik haberleşme lisansıyla ilgili, 6563'le ilgisiz).
- Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Durgut, R., "Ticari Elektronik İletiler", Regesta 10(1), 2025, 37–74 (TRDizin). https://avesis.istanbul.edu.tr/yayin/55108286-0f46-421f-b9a0-66d2a38b5f36/ticari-elektronik-iletiler — Kanun ve Yönetmelik çerçevesinde onay, istisnalar, ret, şikâyet ve yaptırımlar (özet yalnız künye sayfasından).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.2, m.6, m.7, m.11, m.12; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; `git archive HEAD` kopyasında, paylaşılan ağaca dokunulmadı).
- `tertip: "5"`: 6563 de 6698 gibi 1960 sonrası kanun dizisindedir (5. tertip); mevzuat.gov.tr'ye gidilmedi, canlı sayfada ayrıca elle doğrulanabilir.
- https://alomaliye.com/2015/07/15/ticari-iletisim-ve-ticari-elektronik-iletiler-hakkinda-yonetmelik/ (Yönetmelik konsolide metni; 2020 değişiklikleriyle; ikincil; erişim 2026-12-21)
- https://www.hukukihaber.net/ticari-elektronik-ileti-ve-ileti-yonetim-sistemi/amp (ikincil)
- https://www.alomaliye.com/2026/01/14/mobil-uygulamalarda-tek-tik-riza-donemi-bitiyor-bildirim-amaclari-ayrilacak/ (KVKK anlık bildirim duyurusunun ikincil özeti)
- https://www.lexpera.com.tr/ictihat/danistay/iddk-e-2018-3555-k-2019-6100-t-28-11-2019 (ilgisiz çıktı)
- Arama sonucu, açılmadı: https://www.parasut.com/blog/ileti-yonetim-sistemi-hakkinda-bilmeniz-gerekenler ; https://ismmmo.org.tr/dosya/2192/Mevzuat-Dosya/ILETIREHBERI.pdf (PDF metne çevrilemedi)

## Karar: onay

Gerekçe: Alıntı ve özet m.7/1–3 ile uyumlu; tetik doğru (B2B/B2C ayrımı m.7'de yok; esnaf/tacir istisnası yalnız onayı etkiler); push/mesajlaşma kapsamı lafzî yorumla savunulabilir ve kural bunu "hukuki değerlendirme" diye işaretliyor. Öneriler (zorunlu değil; uygulanırsa Kural-ozeti değişir ve inceleme tazelenir): (1) "İNCELEME NOTU (kanallar)" etiketini "Kanal notu" yap ve "uygulama içi genel afişler gönderilen ileti sayılmaz" cümlesini ekle; (2) `ilgili`ye `kvkk.riza.acik_riza_nitelikleri` ekle (push için ayrı KVKK rızası); (3) Yönetmeliğin zorunlu kimlik bilgisi hükmü kapıdan alıntılanabildiğinde ayrı dayanak/istisna olarak ekle.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notunu ve surum 3 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: surum 2'den sonra değişen kanal çekincesi ("Kanundaki ticari elektronik ileti tanımı …" diye başlayan iki cümle) ve kuralın bütünüyle tutarlılığı.
- İncelenen özet: `d0b64e8a3d79b871a09ca23946c1a5f8e9282342eb89f66579f4750a339d057a` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6563 m.2/1-c vasıtaları "kısa mesaj hizmeti gibi vasıtalar" diye sayar; liste açık uçludur. "push" ve "mesajlaşma" sözcükleri Kanunun tohumdaki 16 maddesinde geçmez. İlk üç cümle m.7/1–3'ü aktarır; üç alıntı da tohumda birebir vardır.
2. **Kesin sonuç iması yok.** Metin iki kanal için ne "kapsamdadır" ne "kapsam dışıdır" der; kuralın bu kanallarda neden döndüğünü söyler ve tetikteki beş kanalla uyumludur. Önceki not iki kanalın tanıma girdiği görüşündedir; metin bunu sonuç diye sunmaz.
3. **Düşen söz.** "ajan kendi olgularına göre değerlendirir" hukuki bilgi değil, süreç yönergesiydi; çıkması kapsam kararını ajana bırakmaz.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "gibi vasıtalar" sözü bu kuralın dayanaklarında değil, m.2/1-c'dedir. "ileti tanımı (m.2/1-c) açık uçludur" yazılırsa kaynağı kayıttan bulunur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 7 (kanal adları için m.1–16); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kanunun ek ve geçici maddeleri, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra eklenen tek söz: tanımın maddesi (m.2/1-c). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `b938fde555a53b3ccfd8f59cb02b87f718571a2474035d448caf347ab0d68106` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Madde doğru.** 6563 m.2/1-c "Ticari elektronik ileti" tanımıdır ve vasıtaları "kısa mesaj hizmeti gibi vasıtalar" diye sayar. "push" ve "mesajlaşma" sözcükleri Kanunun tohumdaki 22 satırında (ek ve geçici maddeler dâhil) geçmez.
2. **Etki.** Surum 3 incelemesinin önerisi uygulandı: tanımın yeri kayıttan bulunur. Cümlenin kalanı değişmedi; iki kanal için sonuç bildirmez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 7 (kanal adları için Kanunun tamamı); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 4'ten sonra değişen yerler: eklenen ceza cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `4c1cceacdc10de4d52f14d9d291419ed8cbc97ff8dc118a0208be982f9d6296b` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İki bent doğru ayrılmış.** m.12/1-a, 7 nci maddenin birinci fıkrasını (onaya uygunluk) sayar: 1.000–5.000 TL. m.12/1-b, ikinci ve üçüncü fıkrayı (tanıtıcı ve iletişim bilgileri; konu, amaç, kimin adına yapıldığı) sayar: 1.000–10.000 TL. Tutarlar yer değiştirmemiştir.
2. **Muhatap doğru.** İki bent de "hizmet sağlayıcılara ve aracı hizmet sağlayıcılara" der. Parantezdeki tanım m.2/1-ç ile uyumludur; ceza bu iki sıfattan birini taşıyana kesilir.
3. **Artış.** 5326 m.17/7; "Kanunda yazan tutar" sözü rakamların bu yılın tutarı sanılmasını önler.
4. **Kalan metin değişmedi.** İlk üç cümle m.7/1–3 ile yeniden karşılaştırıldı; fark yok. Kanal çekincesi iki kanal için sonuç bildirmez.

Metinde anılan ama dayanaklarda olmayan maddeler: m.2, 12 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 6, 7, 12; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 5) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 5'ten sonra değişen yerler: gönderenin kimlik bilgileri, niteliği anlaşılmayan iletinin ibaresi, ceza cümlesinin başı; ileti tanımına ilişkin cümle kısaldı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `24d82fd8eb3623bf42f3ee69442f46e3624fa7fe5114a0d3131eebec470140b9` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kimlik bilgileri.** Yönetmelik m.8/2 tacirden MERSİS numarası ile ticaret unvanını, esnaftan ad, soyad ve T.C. ya da vergi kimlik numarasını ister; metin aynıdır.
2. **Kanal farkları doğru tarafta.** SMS'te kısalma yalnız tacir içindir: MERSİS numarası yeter, esnafın bilgileri değişmez (m.8/3). Sesli aramada tacirin unvanı, esnafın adı ve soyadı yeter (m.8/4). Ayraçtaki söz bunu söyler.
3. **İbare.** m.8/6 ibareyi yalnız niteliği içeriğinden anlaşılmayan iletide ister; yeri SMS'te ve aramada başlangıç, e-postada konu bölümüdür. Metin koşulu da yerleri de yazar.
4. **Ceza iki bende ayrılıyor.** 6563 m.7/1'e aykırılık m.12/1-a'da, m.7/2–3'e aykırılık m.12/1-b'dedir; tutarlar doğru. "Kanuna aykırılıkta (m.7)" sözü cezayı Yönetmeliğin ek bilgilerine yaymaz.
5. **Yazılmayan ayrıntı.** m.8/5 iletişim bilgilerinden en az birini yeterli sayar. Kuralın sözü Kanunundur (m.7/2); hepsini yazan ajan aykırılığa düşmez.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.2, 12; 5326 m.17; Yönetmelik m.8. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 7, 12; 5326 m.17; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22
