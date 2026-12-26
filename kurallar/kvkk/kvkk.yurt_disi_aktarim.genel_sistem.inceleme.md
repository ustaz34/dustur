# İnceleme: kvkk.yurt_disi_aktarim.genel_sistem

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 86d07cdfbd159e0018402198ac4885e451f1b70595285866dfb3a54cda491c76

## Kapsam ve tetik

Tetik `kisisel_veri: true` VE `yurt_disi_aktarim: true`: doğru. "Aktarım" kavramı Yönetmelik m.4/1-e'de tanımlıdır: kişisel verinin yurt dışındaki bir veri sorumlusu veya veri işleyene iletilmesi ya da başka bir suretle erişilebilir hâle getirilmesi. Yurt dışındaki bulut/SaaS/e-posta/log hizmetine veri göndermek ve yurt dışından erişime açmak bu tanıma girer (Işıkoğlu özeti, ikincil). Profildeki `yurt_disi_aktarim` alanı bu tanımla doldurulmalıdır (ajan için not).

Roller: m.9 "veri sorumluları ve veri işleyenler"i birlikte bağlar; evrensel tetik doğru.

**Eksik/yanıltıcı yer: "yalnız şu yollarla" cümlesi.** Kural üç yol sayıyor ve "yalnız" diyor. Kanun m.9 yolların yanında iki şey daha içeriyor: (a) m.9/9: "uluslararası sözleşme hükümleri saklı kalmak üzere, Türkiye'nin veya ilgili kişinin menfaatinin ciddi bir şekilde zarar göreceği durumlarda, ancak ilgili kamu kurum veya kuruluşunun görüşü alınarak Kurulun izniyle yurt dışına aktarılabilir" — ikincil şerhler bunu yollara ek bir izin katmanı (ek güvence) olarak okuyor, yeterlilik/güvence olsa bile somut aktarımın ciddi zarar riski varsa Kurul izni arıyor; profildeki `aktarim_dayanagi: kurul_izni_ciddi_zarar` değeri ise bunu "dayanak" gibi adlandırıyor, yani şema ile şerh yorumu arasında nitelendirme farkı var (aşağıda karar bölümünde); (b) m.9/10: yurt dışı aktarıma ilişkin diğer kanunlardaki hükümler saklıdır — sektör mevzuatı (bankacılık, ödeme, sağlık, kamu; 8d alanı) buradan devreye girer ve ürünün `veri_yeri_etkisi` mantığının kanuni dayanağıdır. Ayrıca m.9/4-a (kamu kurumları arası anlaşma + Kurul izni) bent olarak (2)'deki "uygun güvencelerden biri" içinde dolaylı olarak vardır ama ayrı kural yoktur (kapsam boşluğu, özet dosyasında).

**Geçiş.** 7499 Geçici m.3(1): eski m.9/1 (açık rıza dahil genel rejim) yeni m.9 ile birlikte 1/9/2024'e kadar uygulanmaya devam etti. Bugün (2026-12-21) bu süre bitmiştir; kuralın "açık rıza yalnız arızi hâller arasındadır" cümlesi güncel rejimi doğru yansıtır. 1/9/2024 öncesi açık rızaya dayalı sürekli aktarım kuran mevcut projeler artık dayanaksızdır; kuralın değil projenin sorunudur.

## Özet ve parametreler

Seed m.9/1, /4, /6 ile karşılaştırıldı: (1) yeterlilik kararı + 5/6 şartı, (2) yeterlilik yoksa 5/6 şartı + ilgili kişinin haklarını kullanma ve etkili kanun yollarına başvuru imkânı + 4. fıkradaki uygun güvencelerden biri, (3) bunlar da yoksa arızi olmak kaydıyla yalnız 6. fıkradaki hâller: doğru. "Açık rıza yalnız altıncı fıkradaki arızi hâller arasındadır" doğru (m.9/6-a; riskler hakkında bilgilendirme şartıyla). "5 inci ve 6 ncı maddelerdeki şartlar ... birinci ve dördüncü fıkradaki yollarda da ayrıca aranır" doğru. Parametre yok. `kural-dogrula` DEĞİŞMEDİ.

## Normlar hiyerarşisi

Kanun m.9 esas; "usul ve esaslar yönetmelikle düzenlenir" (m.9/11) uyarınca Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (RG 10/7/2024-32598; yayımı tarihinde yürürlükte; geçici madde yok) kanunu uygulama düzeyinde somutlar: m.4/1-e tanım, m.5 (işleyen talimatı, sonraki aktarımlar), m.6 (yeterlilik/uygun güvence için 5–6. madde şartı; m.6/3 ciddi zarar izni), m.8–9 (yeterlilik kararı), m.10–15 (uygun güvenceler), m.16 (arızi aktarım). Kurul'un 4/6/2024 tarihli ve 2024/959 sayılı kararı standart sözleşme metinlerini ve bağlayıcı şirket kuralları başvuru formlarını yayımladı. Kurum'un Kişisel Verilerin Yurt Dışına Aktarılması Rehberi (2/1/2025; arama özeti) açıklayıcıdır. Yönetmelik kanunla çelişmez.

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2024-959 (4/6/2024): standart sözleşme metinleri ve BCR başvuru formları; kural (2)'yi destekler.
- Yeterlilik kararı: ikincil kaynaklara göre 6/12/2026 itibarıyla Kurul hiçbir ülke/sektör/uluslararası kuruluş için yeterlilik kararı yayımlamadı (halilbakirci.av.tr, 2026; Özalp; doğrulanamadı). Bu durumda kuralın (1) yolu fiilen boş; ajan "yeterlilik kararı var" beyanında bulunmadan önce Resmî Gazete/Kurum duyurusuna bakmalı.
- AYM norm denetimi: m.9 eski metnine ilişkin karar bu oturumda bulunamadı (bakılmadı). Bedesten/kapı: bakılmadı.

## Doktrin

- Ulu, A. B., "Kişisel Verilerin Yurt Dışına Aktarımı", İstanbul Hukuk Mecmuası, 2026, 84(1), 1–25. https://doi.org/10.26650/mecmua.2026.84.1.0007 (sayfa: https://dergipark.org.tr/en/pub/ihm/article/1972237) — kademeli sistemin (yeterlilik, uygun güvence, istisna) AB hukuku ve AB Adalet Divanı içtihadıyla karşılaştırması; "esaslı eşdeğerlik" önerisi.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.9 ("Değişik: 2/3/2024-7499/34"); `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2024/07/10/kisisel-verilerin-yurt-disina-aktarilmasi/ (Yönetmelik)
- https://www.hukukihaber.net/kisisel-verilerin-yurt-disina-aktarilmasina-iliskin-usul-ve-esaslar-hakkinda-yonetmelik (Yönetmelik)
- https://aydinaydin.net/7499-sayili-kanun-ile-6698-sayili-kisisel-verilerin-korunmasi-kanununda-yapilan-degisiklikler-hakkinda/ (Geçici m.3)
- https://ozalp.av.tr/en/news/kvkk-cross-border-data-transfer-law-7499
- https://www.isikoglupartners.com/emsal-kararlar/kvkk-yurt-disi-bulut-sunucu-aktarimi-ve-standart-sozlesme-rejimi/
- https://dergipark.org.tr/en/pub/ihm/article/1972237
- Arama sonucu özeti (açılmadı): https://halilbakirci.av.tr/kvkk-yeterlilik-karari-yurt-disina-veri-aktarimi-madde-9-2026/ , https://dijitalserh.com/kvkk/9 , https://arifogluaydin.com/bulten/kvkk-acik-riza-ile-yurt-disi-aktarimi , https://ey.com/content/dam/ey-unified-site/ey-com/tr-tr/services/law/documents/ey-tr-kisisel-verilerin-korunmasi.pdf

## `aktarim_dayanagi` değerlerinin m.9 (7499 sonrası) ile eşlemesi (koordinatör sorusu 2)

Seed metnine (m.9/1–10) karşı kontrol:

| Enum değeri | Şemadaki karşılık | Gerçek madde yeri | Değerlendirme |
|---|---|---|---|
| `yeterlilik_karari` | m.9/1–2 | m.9/1 (yol), m.9/2 (karar usulü ve dört yıl) | doğru; yalnız "yol" m.9/1'dedir, m.9/2 karar usulü |
| `baglayici_sirket_kurallari` | m.9/4-b | m.9/4-b | doğru |
| `standart_sozlesme` | m.9/4-c | m.9/4-c (bildirim m.9/5) | doğru |
| `taahhutname` | m.9/4-ç | m.9/4-ç | doğru |
| `kamu_kurumlari_anlasmasi` | m.9/4-a | m.9/4-a: yurt dışındaki kamu kurum/kuruluşları veya uluslararası kuruluşlar ile Türkiye'deki kamu kurum/kuruluşları veya kamu kurumu niteliğindeki meslek kuruluşları arasında, uluslararası sözleşme niteliğinde olmayan anlaşma + Kurul izni | adlandırma ve yer doğru; adı "herhangi bir kamu anlaşması" izlenimi verebilir, oysa Kurul izni şartlı ve taraflar yalnız kamu/ kamu kurumu niteliğindeki kuruluşlardır. Katalogda kuralı YOK (kapsam boşluğu) |
| `acik_riza` | m.9/6-a | m.9/6-a (arızi + "muhtemel riskler hakkında bilgilendirilme") | yer doğru; ancak yalnız arızi aktarımın bir bendidir, ayrı bir "yol" değildir; kural `arizi_aktarim` ikisini zaten birlikte ele alıyor (doğru) |
| `arizi` | m.9/6 diğer bentler (b–f) | m.9/6-b…f (+ m.9/7 kamu kurumu sınırı) | doğru |
| `kurul_izni_ciddi_zarar` | m.9/9 ("dayanak") | m.9/9: "Türkiye'nin veya ilgili kişinin menfaatinin ciddi bir şekilde zarar göreceği durumlarda, ancak ilgili kamu kurum veya kuruluşunun görüşü alınarak Kurulun izniyle" | **yanlış yerleştirilmiş**: m.9/9 lafzı ve ikincil şerhler (dijitalserh m.9 şerhi; Arifoğlu & Aydın) bunu 1–4. fıkradaki yolların yanında, o yollardan BAĞIMSIZ bir ek izin katmanı olarak okuyor; ciddi zarar riski varsa yeterlilik/güvence olsa da Kurul izni aranır. `aktarim_dayanagi` tek değerlidir: bir proje hem `standart_sozlesme` hem m.9/9 izni beyan edemez; oysa kanun ikisini birlikte arayabilir. Nitelendirme son kararı denetleyiciye aittir (ikincil kaynak, kesin Kurul görüşü bulunamadı); benim kanaatim: m.9/9 enum'dan çıkarılmalı ve `tum[kisisel_veri, yurt_disi_aktarim]` ile her yurt dışı aktarımda koşullu metin olarak gösterilmeli (ya da ayrı bir boole alan: `aktarim_ciddi_zarar_riski`). |

Başka eşleme sorunu yok: `yeterlilik_karari` ile m.9/4-a/-b/-c/-ç kodları 7499 sonrası bent harfleriyle (a, b, c, ç) birebir. m.9/6 bentleri a–f; m.9/7 yalnız (a), (b), (c) için kamu hukuku faaliyeti sınırı. Ek not: m.9/4-a'nın adı yerine "kamu_kurumlari_arasi_anlasma_kurul_izni" gibi izin şartını da taşıyan bir ad daha az yanıltıcı olurdu; şema adı kararı denetleyicinindir.

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 2`):

1. `yukumluluk`'un sonuna ekle (ikinci cümlenin "yalnız" iddiasını tamamlar): "Ayrıca, uluslararası sözleşme hükümleri saklı kalmak üzere, Türkiye'nin veya ilgili kişinin menfaatinin ciddi bir şekilde zarar göreceği durumlarda aktarım ancak ilgili kamu kurum veya kuruluşunun görüşü alınarak Kurulun izniyle yapılabilir. Kişisel verilerin yurt dışına aktarılmasına ilişkin diğer kanunlardaki hükümler saklıdır." (m.9/9 ve m.9/10'un lafzına sadık; m.9/9'un "dayanak" mı "ek şart" mı olduğuna karar vermez.)
2. `dayanaklar`a iki giriş (seed'e karşı sınandı; `metin_sha256` madde düzeyinde mevcut `478de5b01c3ab77beef3d3dac72f4b17733db76b91805b2372d32e532f7e70d2`):
   - `tr_uri: tr://kanun/6698/m9/f9`, `alinti: "Kişisel veriler, uluslararası sözleşme hükümleri saklı kalmak üzere, Türkiye’nin veya ilgili kişinin menfaatinin ciddi bir şekilde zarar göreceği durumlarda, ancak ilgili kamu kurum veya kuruluşunun görüşü alınarak Kurulun izniyle yurt dışına aktarılabilir."`
   - `tr_uri: tr://kanun/6698/m9/f10`, `alinti: "Kişisel verilerin yurt dışına aktarılmasına ilişkin diğer kanunlarda yer alan hükümler saklıdır."`
3. (İsteğe bağlı; Yönetmelik kaynağı katalogda doğrulanınca) "Aktarım, yurt dışındaki bir veri sorumlusu veya veri işleyene iletilme ya da başka bir suretle erişilebilir hâle getirilmedir (Yönetmelik m.4/1-e)" cümlesi ve dayanak.
4. m.9/4-a ve m.9/9 için ayrı kurallar yazılınca `ilgili`'ye eklenir (kimlikler yok iken eklenmez; derleyici hata verir). Taslakları özet dosyasında.
5. m.9/9'un hukuki niteliği kararı: profil şemasındaki `kurul_izni_ciddi_zarar` "dayanak" olarak tanımlı; metin ve şerhler "ek izin" okuması destekliyor. Yazar/denetleyici karar vermeli; bu kural için yukarıdaki nötr cümle her iki okumayı da kapsar.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. m.9/9 (ciddi zarar → kamu kurumu görüşü + Kurul izni) ve m.9/10 (diğer kanunlar saklı) `yukumluluk` sonuna → UYGULANDI: cümle kanun lafzına sadık ("uluslararası sözleşme hükümleri saklı kalmak üzere, Türkiye'nin veya ilgili kişinin menfaatinin ciddi bir şekilde zarar göreceği durumlarda aktarım ancak ilgili kamu kurum veya kuruluşunun görüşü alınarak Kurulun izniyle yapılabilir") ve "Ayrıca" ile 1–4. fıkradaki yollara EK izin katmanı olarak okunuyor (önerdiğim okuma; ikincil şerhlerle uyumlu).
2. İki dayanak (`tr://kanun/6698/m9/f9`, `.../m9/f10`) → UYGULANDI; alıntılar lafzın kendisi, tohumla doğrulandı.
3. İsteğe bağlı aktarım tanımı (Yönetmelik m.4/1-e: "iletilmesi veya erişilebilir hâle getirilmesi") → eklenmedi; istenen bir düzeltme değildi, engelleyici değil (uzaktan erişimin aktarım sayılması kapıdan doğrulanınca eklenebilir).
- Rol tetiği: `tum: [kisisel_veri, yurt_disi_aktarim]`, rolden bağımsız (m.9 "veri sorumluları ve veri işleyenler"); doğru. `veri_yeri_etkisi: kosullu` m.9/10 ile uyumlu.
- Not (kuralın doğruluğunu etkilemez): `aktarim_dayanagi` sıralamasındaki `kurul_izni_ciddi_zarar` ve `kamu_kurumlari_anlasmasi` konusu şema/denetleyici kararıdır (ilk turdaki Koordinatör soruları bölümü, özet dosyası).
- Yeni bir hata: yok. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `dca67c69bbe2c8bba109e4c725181351461f55f24269d24160dbb37024375e8a`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: ilk cümlenin öznesi ve sona eklenen üç cümle (Kurulun durdurma yetkisi ile para cezası; suç; yönetmelik). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `f00ec2e48df0699c22aeeff93965e3d14536c862f78570a02fa16750c43ce5a9` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Özne doğru.** m.9/1, 9/4 ve 9/6 aktarımı "veri sorumluları ve veri işleyenler" için düzenler. surum 3'ün edilgen cümlesi yükümlüyü söylemiyordu.
2. **Yollar.** Değişmeyen cümleler m.9/1, 9/4, 9/6, 9/9 ve 9/10 ile yeniden karşılaştırıldı; fark yok. (3) numaralı yol m.9/6'nın "herhangi birinin sağlanamaması" sözünü doğru yönde okur: güvencelerden biri sağlanabiliyorsa m.9/4 uygulanır, arızi yola geçilmez.
3. **Durdurma kararı.** m.15/7 iki koşulu birlikte arar: telafisi güç veya imkânsız zararların doğması ve açıkça hukuka aykırılık. Metin ikisini de yazar.
4. **Ceza ve suç doğru yere bağlı.** m.18/1-c, m.15 uyarınca verilen kararlara uyulmamasını kapsar; m.18/2 bu bendin muhatabını veri sorumlusu diye belirler. m.9/1, 9/4 ve 9/6'ya aykırılığın m.18/1'de ayrı bendi yoktur; metin varmış gibi yazmaz. 5237 m.136/1 "hukuka aykırı olarak bir başkasına veren" kişiye iki yıldan dört yıla kadar hapis öngörür, m.17/1 bu maddelere yollar.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): ceza parantezine kamu ayrığı eklenebilir: "(m.18/1-c, 18/2; kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi, m.18/4)" (+76 B). m.18/4'e göre bu kuruluşlarda para cezası değil, görevliler hakkında disiplin işlemi uygulanır. Onayı engellemez: m.18/2 metinde anılıyor; aynı kararı, aynı cezayı ve bu ayrığı söyleyen `kvkk.kurul_inceleme.karar_yerine_getirme` kuralı, veri sorumlusu olan her kişisel veri projesinde bu kuralla birlikte tetiklenir.

Metinde anılan ama dayanaklarda olmayan maddeler: m.15, 17, 18 ve 5237 m.136. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 5, 6, 9, 15, 17, 18; 5237 m.136; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, bu öneriyi yazan denetçiden de ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi. "Kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi" kalıbını inceleyen 3d onayında `kvkk.veri_guvenligi.veri_isleyen_musterek_sorumluluk` için önermişti; bu kural için öneren başka denetçidir.
- Kapsam: surum 4'ten sonra değişen tek yer: ceza parantezine eklenen "kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi, m.18/4". Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü de yerel Kanun metniyle yeniden okundu.
- İncelenen özet: `167b0687885cf9739712dd35b9a138ffc0b7c50599b7b0590ca5f9a5efed664c` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayrık Kanuna uyuyor.** m.18/4, "birinci fıkrada sayılan eylemlerin" kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşları bünyesinde işlenmesinde disiplin hükümlerini işletir. Kurulun m.15 uyarınca verdiği karara uymamak bu eylemlerdendir (m.18/1-c). Para cezası m.18/2'ye göre veri sorumlusu olan gerçek kişilere ve özel hukuk tüzel kişilerine uygulanır; iki söz birbirini tamamlar.
2. **Kalan metinle çelişmiyor, düşen söz yok.** Değişiklik yalnız eklemedir. Yollar m.9/1, 9/4 ve 9/6 ile, Kurul izni, saklı hükümler ve yönetmelik m.9/9–11 ile, durdurma kararı m.15/7 ile, suç m.17/1 ve 5237 m.136/1 ile yeniden karşılaştırıldı; fark yok.

Yeni öneri yok; surum 4 bölümündeki bloklamayan öneri bununla kapandı.

Metinde anılan ama dayanaklarda olmayan maddeler: m.5, 6, 15, 17, 18 ve 5237 m.136. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.5, 6, 9, 15, 17, 18; 5237 m.136. Kuralın 6 alıntısının hepsi m.9'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Yönetmeliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra değişen yerler: "Aktarımın usul ve esasları yönetmelikle düzenlenir (m.9/11; metni bu katalogda doğrulanmadı)." cümlesi çıktı; yerine aktarımın tanımı ile örneği ve veri işleyenin talimata uyma yükümlülüğü geldi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `86d07cdfbd159e0018402198ac4885e451f1b70595285866dfb3a54cda491c76` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Tanım Yönetmeliğindir ve öyle yazılmış.** Yönetmelik m.4/1-e aktarımı, verinin "yurt dışındaki bir veri sorumlusu veya veri işleyene iletilmesi ya da başka bir suretle erişilebilir hâle getirilmesi" diye tanımlar. Kanun m.3 bu sözü tanımlamaz; cümle Yönetmeliğin adresini taşıyor, Kanun hükmü gibi okunmuyor.
2. **Örnek tanımın içinde.** Türkiye'deki sunucuda duran veriyi yurt dışındaki hizmet sağlayıcının erişimine açmak, tanımın "erişilebilir hâle getirilme" koludur. Veri yer değiştirmese de m.9'daki yollardan biri gerekir.
3. **Talimat cümlesi m.5/1'in ikinci cümlesidir:** veri işleyen aktarıyorsa "ayrıca veri sorumlusunun talimatlarına da uyulması zorunludur". Kural "da" sözünü koruyor: talimat, Kanundaki koşulların yerine geçmez.
4. **Yeni cümlelere ceza bağlanmamış**; m.18/1'de bunlar için bent yoktur. Kalan metin değişmedi; surum 4 ve 5 bölümlerinde Kanunla karşılaştırılmıştı.

Komşu kuralla ilişki: Yönetmelik m.7/3'e göre veri işleyen, standart sözleşmeyi bildirmekle yükümlüyse bunu veri sorumlusunun talimatına gerek duymadan yapar. Bu ayrık hiçbir kuralda yazmıyor; bloklamayan öneri `kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi` notundadır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.5, 6, 15, 17, 18; 5237 m.136; Yönetmelik m.4, 5. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 5, 6, 9, 17, 18; Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`, 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; tamamı okundu). Kuralın 6 alıntısının hepsi m.9'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
