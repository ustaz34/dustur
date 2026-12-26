# İnceleme: kvkk.ozel_nitelikli.yeterli_onlemler

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 8c90a58769859bb31d35e317230cb2982e718404eb60d8781d4414f661fdaced

## Kapsam ve tetik

Tetik `ozel_nitelikli_veri: true`: doğru. m.6/4 işleme şartının yanında kümülatif ek şarttır ("ayrıca ... şarttır"); kural bunu "işleme şartının yanında ayrıca" diye yazıyor. Rol: şartın muhatabı veri sorumlusudur ama uygulamada işleyen de aynı önlemleri uygular (m.12/2, m.12/4); evrensel tetik doğru. m.28/1 giriş kurallarında.

## Özet ve parametreler

`yukumluluk` m.6/4'ün birebir özeti ve doğru. Ancak **kural içeriksiz kalıyor**: "Kurul tarafından belirlenen yeterli önlemler" ibaresi, kuralı okuyan kod ajanına hangi önlemlerin alınacağını söylemiyor. O önlemler, Kişisel Verileri Koruma Kurulunun 31/1/2018 tarihli ve 2018/10 sayılı kararındadır (RG 7/3/2018, S.30353; dayanak m.6/4 ve m.22/1-ç, e). Kararın içeriği (Alomaliye'de yayımlanan metin üzerinden; karar kapıdan doğrulanmalı): özel nitelikli verilerin güvenliği için ayrı, sistematik, yönetilebilir ve sürdürülebilir politika ve prosedür; çalışanlar için düzenli eğitim, gizlilik taahhüdü, yetki kapsamı ve süresinin tanımlanması, periyodik yetki kontrolü, görev değişikliğinde/ayrılışta yetkinin derhal kaldırılması; elektronik ortamda kriptografik muhafaza, anahtarların güvenli ve farklı ortamda tutulması, işlem kayıtlarının güvenli loglanması, güvenlik güncellemelerinin izlenmesi ve düzenli test, uzaktan erişimde en az iki kademeli kimlik doğrulama; fiziksel ortamda yeterli güvenlik; aktarımda şifreli kurumsal e-posta/KEP, taşınabilir ortamda kriptografik şifreleme (anahtar ayrı ortamda), sunucular arası VPN veya sFTP, kâğıtta gizlilik dereceli belge. Bunlar yazılım projesi için doğrudan eyleme dökülebilir gereklilikler; kuralın değeri buradadır.

## Normlar hiyerarşisi

Kanun m.6/4 yetki verir; Kurul kararı 2018/10 bağlayıcı alt düzenlemedir ve kanunu somutlar (kanunla çelişmez). Kurul, Kişisel Veri Güvenliği Rehberi'ne (Teknik ve İdari Tedbirler) ayrıca atıf yapar (karar metni, Alomaliye özeti). 7499 sonrası m.6/4 değişmedi; 2018/10'un geçerli olup olmadığı yönünde kaldırma/değiştirme bulgusu yok (Kurum'un 2025 özel nitelikli veri rehberi hâlâ atıf yapıyor; arama özeti, açılmadı).

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2018-10 (31/1/2018): kuralın asıl içerik kaynağı (yukarıda). Kapı (`kurum_karari_getir`) ile metni doğrulanmalı; bu oturumda kapı yok, içerik üçüncü taraf yayımından (Alomaliye RG özeti) alındı.
- AYM: tr://aym/norm/2016-125 (özel nitelikli verinin sayımının anayasaya uygunluğu; bkz. isleme_yasagi notu).
- Bedesten/kapı: bakılmadı.

## Doktrin

- Turan Başara (2024), AHBVÜ Hukuk Fakültesi Dergisi 28(4), 51–80: https://dergipark.org.tr/en/pub/ahbvuhfd/issue/87908/1497257 — m.6/4 yeterli önlemler sistemi.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.6/4; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2018/03/07/ozel-nitelikli-kisisel-verilerin-islenmesinde-veri-sorumlularinca-alinmasi-gereken-yeterli-onlemler/ (karar metni özeti; erişim 2026-12-21)
- Arama sonucu özeti (açılmadı): https://www.alomaliye.com/2018/01/31/ozel-nitelikli-kisisel-verilerin-islenmesi-2018-10/ , https://www.hukukihaber.net/kisisel-verileri-koruma-kurulunun-201810-sayili-karari-ile-aydinlatma-yukumlulugunun-yerine-getirilmesi-ve-veri-sorumlusuna-basvuru-konulu-tebliglere-iliskin-degerlendirme/amp

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Gerekçe: Kanun alıntısı ve özet doğru, ama kural tek başına uygulanamaz bir boş gönderme: işlenecek önlemler Kurul kararı 2018/10'dadır.

Somut değişiklik (`surum: 2`):
1. `dayanaklar`a ikinci dayanak: `tr_uri: tr://kurul/kvkk/2018-10`, `dogrulama_kaynagi: kvkk`; `alinti` (≤300 karakter) `kurum_karari_getir` ile kararın "Elektronik ortamda ..." bölümünden birebir alınmalı (bu incelemede birebir alıntı verilmiyor; üçüncü taraf metinden alıntı uydurulmaz). Doğrulanamazsa kural bu dayanak olmadan kalır ve ayrıntı yalnız `celiski_notu`/yukumluluk metninde işaretçi olarak yer alır.
2. `yukumluluk`a ekle: "Bu önlemler Kurulun 31/1/2018 tarihli ve 2018/10 sayılı kararıyla belirlenmiştir; başlıca: özel nitelikli veri güvenliği için ayrı politika ve prosedür; çalışanlara düzenli eğitim, gizlilik taahhüdü, kapsam ve süresi tanımlı yetkilendirme ve periyodik yetki kontrolü; elektronik ortamda kriptografik muhafaza, anahtarların ayrı ve güvenli ortamda tutulması, işlem kayıtlarının güvenli loglanması, güvenlik güncellemelerinin izlenmesi ve düzenli test, uzaktan erişimde en az iki kademeli kimlik doğrulama; fiziksel ortamda yeterli güvenlik; aktarımda şifreli kurumsal e-posta/KEP, taşınabilir ortamda şifreleme, sunucular arası VPN veya sFTP." (Kurul metnine göre son kez kontrol edilecek.)
3. `ilgili`'ye `kvkk.veri_guvenligi.teknik_idari_tedbirler` eklenir.
4. Önerilen `celiski_notu`: `{ not: "Önlemlerin içeriği Kurul 2018/10 sayılı kararındadır; kanun m.6/4 ile uyumlu, çelişki yok. İkincil kaynaktan; kapıda doğrulanmadı.", tr_uri: [tr://kurul/kvkk/2018-10] }`.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Kurul 2018/10 önlemleri `yukumluluk`'a → UYGULANDI: metin ilk turda önerdiğimle aynı (ayrı politika/prosedür; eğitim, gizlilik taahhüdü, kapsam ve süresi tanımlı yetkilendirme, periyodik yetki kontrolü; kriptografik muhafaza, anahtarların ayrı ve güvenli ortamda tutulması, güvenli loglama, güvenlik güncellemelerinin izlenmesi ve düzenli test, uzaktan erişimde en az iki kademeli kimlik doğrulama; fiziksel güvenlik; şifreli kurumsal e-posta/KEP, taşınabilir ortamda şifreleme, VPN veya sFTP) ve yazar buna kuralın İÇİNE açık bir işaret koydu: "(Kurul kararının metni bu katalogda kaynaktan doğrulanmamıştır; ikincil özete dayanır.)".
2. `ilgili`'ye `kvkk.veri_guvenligi.teknik_idari_tedbirler` → UYGULANDI.
3. İkinci dayanak `tr://kurul/kvkk/2018-10` (`dogrulama_kaynagi: kvkk`, alıntı kapıdan) → YAPILMADI (kapı yok; yazar bildirdi). `celiski_notu` işaretçisi de yazılmadı (null).
- Bu turda içeriğin doğruluğu üçüncü taraf yayınlara karşı yeniden sınandı (arama özetleri; sayfalar açılmadı): ergur.av.tr, kisiselveri.com, kj.com.tr, kisiselverilerim.com ve Alomaliye aynı önlemleri veriyor; kuraldaki liste kararın yazılım projesine uygulanabilir alt kümesidir ("başlıca"); kâğıt ortamında aktarım ve yazılım kullanıcı yetkilendirmesinin test edilmesi bentleri yazılmamış, bu engelleyici değil. Metinde bir yanlış bulunmadı.
- HÜKÜM (sorulan: işaretli doğrulanmamış not olarak kabul edilebilir mi?): EVET, kabul edilebilir; terfiyi (ajan_incelemeli) engellemez. Gerekçe: (i) belirsizlik kuralın yükümlülük metninde, ajanın okuduğu yerde ve açık yazılı; (ii) içerik doğru ve benim önerdiğim metin; (iii) kuralın hukuki iddiasının asıl dayanağı (m.6/4: Kurulca belirlenen yeterli önlemler şarttır) kaynaktan doğrulanmış dayanakta duruyor, 2018/10 yalnız içeriği dolduruyor. Koşul: kapı kullanılabilir olunca `tr://kurul/kvkk/2018-10` dayanağı (alıntı kapıdan) eklenmeli, nottaki doğrulanmamış işareti kaldırılmalı ve `celiski_notu` işaretçisi yazılmalı; bu üçü yapılmadan kural `hukukcu_onayli`ya çıkmamalı.
- Rol: tetik `ozel_nitelikli_veri: true`, rolden bağımsız (işleyen de m.12/2 ve 12/4 üzerinden uygular); doğru.
- Yeni bir hata: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `aa01c019000882e4fed1f4986f8c8e0fb1595c17183be1e42d8603f8df4e5328`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda bakılan ek kaynaklar (erişim 2026-12-21):
- https://ergur.av.tr/ozel-nitelikli-kisisel-verilerin-islenmesinde-veri-sorumlularinca-alinmasi-gereken-yeterli-onlemler-ile-ilgili-kisisel-verileri-koruma-kurulunun-31012018-tarihli-ve-201810-sayili-karari/ (arama özeti)
- https://kisiselveri.com/ozel-nitelikli-kisisel-verilerin-islenmesinde-veri-sorumlularinca-alinmasi-gereken-yeterli-onlemler (arama özeti)
- https://kj.com.tr/tr/kvk/ozel-nitelikli-kisisel-verilerin-islenmesi-ve-korunmasi-politikasi-1 (arama özeti)
- https://kisiselverilerim.com/makaleler/ozel-nitelikli-kisisel-veriler (arama özeti)
- https://www.alomaliye.com/2018/01/31/ozel-nitelikli-kisisel-verilerin-islenmesi-2018-10/ (arama özeti)

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21
