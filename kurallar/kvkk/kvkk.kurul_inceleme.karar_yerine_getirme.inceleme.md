# İnceleme: kvkk.kurul_inceleme.karar_yerine_getirme

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: c5a17f859d343f4e6c2eab46975019917bbe62f8d5e4e07c022b1967295a909b

## Kapsam ve tetik

Tetik `kisisel_veri: true` VE rol≠isleyen. m.15/5 "tespit ettiği hukuka aykırılıkların *veri sorumlusu* tarafından giderilmesine karar vererek ilgililere tebliğ eder" der; m.18/2'ye göre m.15 kararlarına uymamanın idari para cezası da veri sorumlusuna uygulanır (tohum). Tetik doğru; saf işleyen dışarıda. Kamu kurumları için aynı yükümlülük geçerli, yaptırım yolu m.18/4 (disiplin) üzerinden (tohum).

Yükümlülük, bir *Kurul kararı verilmesine bağlı* tepki yükümlülüğüdür (karar yoksa yapılacak iş yok). Kural bunu "Şikâyet üzerine veya resen yapılan inceleme sonucunda … Kurul … karar vererek … tebliğ eder. Bu karar … yerine getirilir" diye zincir olarak yazıyor; doğru ve yanlış beklenti yaratmıyor.

m.28/1 giriş kurallarında; m.28/2 uygulanmaz; `istisnalar` boş: doğru (m.15/5'te kanuni istisna yok).

## Özet ve parametreler

İki dayanak alıntısı tohumla (m.15/5; metin_sha256 kayıtlı) birebir: Kurul'un karar vermesi ve ilgililere tebliği; "tebliğden itibaren gecikmeksizin ve en geç otuz gün içinde yerine getirilir." Yükümlülük metni her iki cümleyi doğru özetliyor; "en geç" ve "gecikmeksizin" ikisi de yazılı (30 gün serbest bir pencere değil, üst sınır; kural bunu koruyor). Parametre `karar_uygulama_suresi: 30 gun`, `olcum_baslangici: kurul_kararinin_teblig_tarihi`: lafza (tebliğden itibaren) uyuyor; doğru. `kural-dogrula`: DEĞİŞMEDİ (30 sayısı "otuz" yazısıyla normalleştirilerek eşleşiyor).

Muhatap: veri sorumlusu (karar adresi). Süre hesabı ("gün" takvim günü okunur; genel ilke, kaynaktan açılmadı) ve tebliğ usulü (7201) Kanunda yok; kural bunları iddia etmiyor (doğru).

Terfi/uyarı notları (yükümlülük metni değişmeden bilinmesi gerekenler):

1. İdari para cezası kararlarına karşı idare mahkemelerinde dava açılabileceği Kanunda açıkça yazılıdır (m.18/3, 7499 ile eklendi; tohum). m.15/5 uyarınca verilen hukuka aykırılığın giderilmesi kararlarına karşı yargı yolu ise genel idare hukuku kuralıdır ve dava açılması kendiliğinden yürütmeyi durdurmaz (2577 sayılı İYUK m.27/1 genel hükmü; bu oturumda kaynaktan açılmadı). Yani otuz günlük süre dava açılmasıyla kendiliğinden durmaz; kural bunu yazmıyor, yazması da gerekmez, ama "yerine getirme"nin önünde dava engeli olmadığı bilinmeli. Bu satır ikincil bir genel bilgidir; kuralın metnine girmesi önerilmiyor.
2. m.15/7 (telafisi güç zararlarda veri işlenmesinin ya da aktarımın durdurulması) ayrı bir karar türüdür; bu kural ve katalog m.15/7'yi kapsamıyor (kapsam boşluğu).
3. m.15/6 (ihlalin yaygın olması hâlinde ilke kararı) veri sorumlusuna ayrı bir süre yüklemez; kuralın onu kapsam dışı bırakması doğru.

## Normlar hiyerarşisi

Kanun m.15/5 (süre Kanunda; Yönetmelik/Kurul kararı değil) > yaptırım m.18/1-(c) (15 inci madde uyarınca verilen kararlara uymama; tutarlar yıllık yeniden değerlenir, kural yazmıyor: doğru). Kurul'un Çalışma Usul ve Esasları Yönetmeliği ikincil usul getirir (açılmadı). Kanun süreyi doğrudan koyduğundan kural, bu incelemedeki en sağlam hiyerarşi örneğidir: sayı Kanundan, doğrulama tohumdan.

## İçtihat ve Kurul kararları

Kapı/Bedesten bakılmadı. İkincil künye (arama özeti; kvkk.gov.tr açılmadı): 2018/118 — arama özeti bu kararı hem asgari saklama süresi dolan verilerin silinmemesi hem de Kurul kararının otuz gün içinde uygulanması bağlamında anıyor; içeriği doğrulanmadı. `tr_uri` listesi boş. Kuralla çelişen karar görülmedi.

## Doktrin

Künyesi doğrulanan makale bulunamadı. (Arama sonucunda 18/1-(c) ve kamu kurumlarına para cezası yerine disiplin yaptırımı tartışması anan bir DergiPark makalesi göründü, https://dergipark.org.tr/tr/download/article-file/3465763 , açılmadı, künye doğrulanamadı.)

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.15 (m.15/5), m.18 (18/1-(c), 18/2, 18/3, 18/4), m.28. `kural-dogrula` (HEAD kopyası, kapısız): DEĞİŞMEDİ.
- Arama sonucu (açılmadı): https://kvkk.gov.tr/Icerik/5422/2018-118 (devlet sitesi), https://dergipark.org.tr/tr/download/article-file/3465763 , https://www.alomaliye.com/2026/01/07/6698-sayili-kisisel-verilerin-korunmasi-kanunu-kapsaminda-ipc-tutarlari/ (idari para cezası tutarları; kullanılmadı).
- Doğrulanamadı: 7201 ve 2577 hükümleri (genel bilgi), Kurul kararlarının dispozitifinde "yerine getirildiğine dair bildirim" istenip istenmediği.

## Karar: onay

Kanun metni ve sayı (otuz gün) birebir; muhatap ve başlangıç anı (tebliğ) doğru; yaptırım ve dava hakkına dair iddia taşımaması doğru. `ajan_incelemeli` + `celiski_taramasi: kismi` (ikincil tarama; canlı Kurul/içtihat taraması bekliyor) öneririm. Düzeltme gerekmez.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 2)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 2 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 1'den sonra değişen yerler: eklenen iki cümle (durdurma kararı ile otuz günlük sürenin sınırı; idari para cezası ile disiplin işlemi). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `c5a17f859d343f4e6c2eab46975019917bbe62f8d5e4e07c022b1967295a909b` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Durdurma kararı doğru.** m.15/7 iki koşulu birlikte arar: telafisi güç veya imkânsız zararların doğması ve açıkça hukuka aykırılık. Metin ikisini de yazar.
2. **Otuz gün doğru karara bağlı.** m.15/5'in ikinci cümlesindeki "Bu karar", giderme kararıdır. m.15'in bütünü ve m.22 okundu; durdurma kararı için bir süre yoktur. Metin bunu söyleyerek durdurmaya da otuz gün tanındığı sanısını önler. m.15 kuralın dayanağıdır; parmak izi maddenin tamamından alındığı için 15/7 de izlenir.
3. **Ceza iki kararı da kapsar.** m.18/1-c, "15 inci maddesi uyarınca Kurul tarafından verilen kararları" sayar. Tutar 25.000–1.000.000 TL'dir; muhatap m.18/2'ye göre veri sorumlusudur; yıllık artış 5326 m.17/7'dedir; kamu kurumunda ve kamu kurumu niteliğindeki meslek kuruluşunda m.18/4 disiplin hükümlerini işletir.
4. **Önceki bölümle fark.** Bu notun önceki bölümü m.15/7'yi kapsam boşluğu diye yazmış, metnin yaptırım taşımamasını doğru bulmuştu. surum 2 ikisini de Kanuna uygun olarak ekler.

Metinde anılan ama dayanaklarda olmayan maddeler: m.18 ve 5326 m.17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.15, 18, 22; 5326 m.17. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
