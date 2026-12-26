# İnceleme: kvkk.aydinlatma.zorunlu_unsurlar

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 430f63b4ff2034cb289844b0e0eb0c5be23f7526eb6e705fc77239ae784f541a

## Kapsam ve tetik

Tetik `kisisel_veri: true`. Aydınlatma, açık rızaya ya da Kanundaki diğer işleme şartlarına dayanılsın dayanılmasın her işlemede yapılır (Aydınlatma Tebliği m.5); tetik bu yüzden doğru ve geniştir.

Rol: yükümlü "veri sorumlusu veya yetkilendirdiği kişi"dir. Veri işleyen, sorumlunun yetkilendirdiği kişi olarak aydınlatmayı fiilen ekranlarda/akışlarda yapabilir; yani saf işleyen rolündeki bir yazılım projesi bu kuraldan tamamen düşmez. Bu nedenle `veri_isleme_rolu` ile daraltma önermiyorum (kural olduğu gibi evrensel kalmalı).

**Eksik: m.28 kapsam dışı ve istisna hâlleri.** m.28/2: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla" aydınlatma yükümlülüğünü düzenleyen 10 uncu madde, dört hâlde uygulanmaz: (a) suç işlenmesinin önlenmesi/suç soruşturması, (b) ilgili kişi tarafından alenileştirilmiş verilerin işlenmesi, (c) denetleme/düzenleme/disiplin görevleri, (ç) bütçe-vergi-mali konular. Bu istisnalar doğrudan m.10'un tetiğini değiştirir (özellikle (b): alenileştirilmiş veriyi toplayan bir proje). Ayrıca m.28/1 genel dışlama (giriş kurallarındaki paket) burada da geçerlidir. `istisnalar` boş: eksik.

## Özet ve parametreler

Seed m.10/1 ile karşılaştırıldı: a) veri sorumlusunun ve varsa temsilcisinin kimliği, b) işleme amacı, c) kimlere ve hangi amaçla aktarılabileceği, ç) toplamanın yöntemi ve hukuki sebebi, d) 11 inci maddedeki diğer haklar — beş unsur birebir; "elde edilmesi sırasında" ve "veri sorumlusu veya yetkilendirdiği kişi" korunmuş. Parametre yok; doğru. 7499 m.10'a dokunmadı.

Eksik bağlam (kanun düzeyinde hata değil; tebliğ düzeyi): (i) veri ilgili kişiden elde edilmiyorsa aydınlatma, elde edilmesinden itibaren makul sürede, ilgili kişiyle iletişim kurulacaksa ilk iletişimde, aktarılacaksa en geç ilk aktarımda yapılır (Tebliğ m.6); (ii) aydınlatma ile açık rıza ayrı ayrı yapılır, ispat yükü veri sorumlusundadır, aydınlatma ilgili kişinin talebine bağlı değildir ve anlaşılır, açık, sade bir dille yapılır (Tebliğ m.5). Kural "elde edilmesi sırasında" derken dolaylı elde etmeyi (scraping, üçüncü taraf veri tabanı, entegrasyon) kapsamıyor; bu bir kapsam boşluğudur (aşağıda).

## Normlar hiyerarşisi

Kanun m.10 esastır. Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ (RG 10/3/2018-30356) m.4–6 ayrıntıyı belirler; kanunun unsurlarını artırmaz ama zamanlama ve biçim bakımından bağlayıcı uygulama kuralları koyar (dolaylı elde etme zamanı, ayrı aydınlatma, ispat). Tebliğ ile kanun arasında çelişki yoktur. Yaptırım: m.18/1-a idari para cezası (rakamlar yıllık yeniden değerleme ile güncellenir; kuralda yer almaması doğru).

## İçtihat ve Kurul kararları

Aydınlatmaya ilişkin tek tek Kurul kararı bu oturumda doğrulanamadı; tr_uri listesi boş. (Aydınlatma yükümlülüğünün yerine getirilmemesi Kurul'un en sık yaptırım verdiği başlıklardandır; kapı ile `kurum_karari_ara("aydınlatma yükümlülüğü")` taraması ayrıca önerilir.) Bedesten/kapı: bakılmadı. m.28/1-a ve -ç iptal talebinin reddi için bkz. tr://aym/norm/2016-125 (genel_ilkeler notu).

## Doktrin

- Aşıkoğlu (Kişisel Verileri Koruma Dergisi, 1(2), 41–65; AB hukuku ile karşılaştırma, aydınlatmanın şekli unsurları ve istisnaları) ve Özer Deniz (Erciyes Akademi, 2022; sağlık verileri, aydınlatma–açık rıza ilişkisi): DergiPark dosyaları https://dergipark.org.tr/en/download/article-file/2562403 ve https://dergipark.org.tr/en/download/article-file/904836 (künye bilgileri arama sonucu özetinden; hangi dosyanın hangi yazara ait olduğu doğrulanmadı, açılmadı).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.10 ve m.28; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.lexpera.com.tr/resmi-gazete/metin/aydinlatma-yukumlulugunun-yerine-getirilmesinde-uyulacak-usul-ve-esaslar-hakkinda-teblig-30356 (Tebliğ m.4–6; erişim 2026-12-21)
- Arama sonucu özeti (açılmadı): https://dergipark.org.tr/en/download/article-file/2562403 , https://dergipark.org.tr/en/download/article-file/904836

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 2`): `istisnalar` eklenir (m.28/2 dört hâl). Yükümlülük metni ve dayanaklar değişmez. Aşağıdaki alıntılar seed'e karşı sınanmıştır (`kural-dogrula` ile geçici dosyada; betik `istisnalar`'ı henüz okumuyor):

```yaml
istisnalar:
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f2
      tertip: "5"
      alinti: "a) Kişisel veri işlemenin suç işlenmesinin önlenmesi veya suç soruşturması için gerekli olması."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, kişisel veri işlemenin suç işlenmesinin önlenmesi veya suç soruşturması için gerekli olması hâlinde aydınlatma yükümlülüğünü düzenleyen 10 uncu madde uygulanmaz (m.28/2-a)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f2
      tertip: "5"
      alinti: "b) İlgili kişinin kendisi tarafından alenileştirilmiş kişisel verilerin işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, ilgili kişinin kendisi tarafından alenileştirilmiş kişisel verilerin işlenmesi hâlinde 10 uncu madde (aydınlatma) uygulanmaz (m.28/2-b)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f2
      tertip: "5"
      alinti: "c) Kişisel veri işlemenin kanunun verdiği yetkiye dayanılarak görevli ve yetkili kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşlarınca, denetleme veya düzenleme görevlerinin yürütülmesi ile disiplin soruşturma veya kovuşturması için gerekli olması."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, kanunun verdiği yetkiye dayanılarak görevli ve yetkili kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşlarınca denetleme veya düzenleme görevlerinin yürütülmesi ile disiplin soruşturma veya kovuşturması için gerekli işleme hâlinde 10 uncu madde uygulanmaz (m.28/2-c)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f2
      tertip: "5"
      alinti: "ç) Kişisel veri işlemenin bütçe, vergi ve mali konulara ilişkin olarak Devletin ekonomik ve mali çıkarlarının korunması için gerekli olması."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, bütçe, vergi ve mali konulara ilişkin olarak Devletin ekonomik ve mali çıkarlarının korunması için gerekli işleme hâlinde 10 uncu madde uygulanmaz (m.28/2-ç)."
```

Ek olarak m.28/1 paketi (genel_ilkeler notundaki beş giriş) bu kurala da eklenebilir; zorunlu değil (giriş kurallarında taşınıyor). İsteğe bağlı yazım iyileştirmesi (Tebliğ kaynağı kataloğa girince): yukumluluğa Tebliğ m.5–6 cümleleri (ayrı aydınlatma; dolaylı elde etmede zamanlama). Önerilen `celiski_notu` yok (tarama sonuçsuz: "bakılmadı/bulunamadı"); `celiski_taramasi` kapı taraması yapılmadıkça `yapilmadi` kalmalıdır.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. m.28/2 istisnaları (Paket-B) eklensin → UYGULANDI: m.28/2-a, b, c, ç için dört `istisnalar` kaydı (Paket-B): `tr_uri: tr://kanun/6698/m28/f2`, `tertip: "5"`, `alinti` bent metninin kendisi (tohumla birebir); `ozet` alanları "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla" ön koşulunu özetlere taşıyor ("… 10 uncu madde uygulanmaz") ve her bentte hâlin içeriğini doğru yazıyor.
2. Rol kapısı konmasın (m.10: "veri sorumlusu veya yetkilendirdiği kişi") → UYGULANDI: tetik `kisisel_veri: true`, rolden bağımsız (işleyen "yetkilendirilen kişi" olarak uygular).
- Yeni bir hata: yok; `yukumluluk` ve m.10/1 dayanakları değişmedi, doğru. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `8947d790668deecee2161ffb2dfeceb30533604b8ee6492fb29763ef4c87b0e1`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 3'ten sonra değişen yerler: eklenen yaptırım cümlesi ve dört istisna özetinin kısaltılması. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `69d95c50f292df8a68e493578bca31dd2c6b4477a9ce1ca741a2c969ecbc1771` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yaptırım doğru bende ve doğru muhataba bağlı.** m.18/1-a, m.10'daki aydınlatma yükümlülüğünü sayar; m.18/2 bu cezayı veri sorumlusuna uygular. m.10 "yetkilendirdiği kişi"yi de yükümlü tutar ama Kanun cezayı ona yazmaz; metin de yazmıyor. Kamu kurumunda ve kamu kurumu niteliğindeki meslek kuruluşunda m.18/4 disiplin hükümlerini işletir.
2. **Kısaltma anlamı değiştirmedi.** Dört özet de m.28/2'nin ön koşulunu ("amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla") ve (a)–(ç) hâllerini koruyor; "10 uncu madde" yerine "m.10" yazıldı.
3. **Tutar yazılmaması eksik sayılmadı.** Metin bendin numarasını verir ve güncel tutar iddiası taşımaz.
4. **Kuralın kalanı** m.10/1'in beş unsuruyla uyuşur.

Metinde anılan ama dayanaklarda olmayan maddeler: m.11 ve m.18. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.10, 11, 18, 28. Kuralın 6 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Aydınlatma Tebliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Tebliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 4'ten sonra değişen yerler: (ç) bendindeki iki ayraç; amaç değişikliği cümlesi; verinin ilgili kişiden alınmadığı hâller cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `430f63b4ff2034cb289844b0e0eb0c5be23f7526eb6e705fc77239ae784f541a` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayraçlar Tebliğin açıklamalarıdır.** Yöntem m.5/1-i: verinin otomatik yollarla mı, otomatik olmayan yöntemle mi elde edildiği. Hukuki sebep m.5/1-h: Kanunun 5 ve 6 ncı maddelerindeki şartlardan hangisine dayanıldığı, "açıkça" belirtilerek.
2. **Amaç değişikliği m.5/1-b'dir:** "veri işleme faaliyetinden önce bu amaç için aydınlatma yükümlülüğü ayrıca yerine getirilmelidir".
3. **Üç an m.6/1'in üç bendidir:** elde edilmeden itibaren makul süre (a); iletişimde kullanılacaksa ilk iletişim (b); aktarılacaksa en geç ilk aktarım (c). "En geç" sözü doğru bentte duruyor.
4. **Ceza yanlış yere bağlanmamış.** m.18/1-a, m.10'daki aydınlatma yükümlülüğünü yerine getirmeyenleri sayar. Tebliğin iki maddesi yeni bir yükümlülük koymaz, bu yükümlülüğün ne zaman ve nasıl yerine getirileceğini söyler; "uymayan" sözünün onları da kapsaması Kanunu genişletmez. Muhatap (veri sorumlusu) ve kamu ayrığı (m.18/4) değişmedi.

Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.5, 6, 11, 18; Tebliğ m.5, 6. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.5, 6, 10, 11, 18, 28; Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ (`tr://teblig/24454`, 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/4/2019-30758; tamamı okundu). Kuralın 6 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
