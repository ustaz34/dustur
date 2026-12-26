# İnceleme: kvkk.ilgili_kisi.haklar

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 97bb60c18f06dc44b6e8ca799c42e69e4c2b9e434e4e2541663604c9a2a5e6f8

## Kapsam ve tetik

Tetik `kisisel_veri: true`; haklar veri sorumlusuna karşı kullanılır (m.11/1 "veri sorumlusuna başvurarak"), ancak talebi fiilen karşılayan sistemleri (silme, düzeltme, dışa aktarma, itiraz) çoğu zaman veri işleyen taraf kurar. Bu yüzden evrensel tetik doğru; rol ile daraltma önermiyorum.

**Eksik: m.28/2.** "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla ... zararın giderilmesini talep etme hakkı hariç, ilgili kişinin haklarını düzenleyen 11 inci ... madde" dört hâlde uygulanmaz: suç önleme/soruşturma, alenileştirilmiş veri, denetleme-düzenleme-disiplin görevi, bütçe-vergi-mali konular. Kural bu istisnaları hiç göstermiyor; ayrıca m.11/1-ğ (zararın giderilmesini talep) istisna kapsamının dışında kalan tek haktır, bu da kuralda görünmeli. m.28/1 genel dışlaması giriş kurallarında.

## Özet ve parametreler

Seed m.11/1 (a–ğ) ile karşılaştırıldı: dokuz hakkın hepsi doğru ve eksiksiz: işlenip işlenmediğini öğrenme; bilgi talep etme; amaç ve amaca uygun kullanım; yurt içi/yurt dışı aktarılan üçüncü kişileri bilme; düzeltme; 7. madde çerçevesinde silme/yok etme; (d)-(e) işlemlerinin üçüncü kişilere bildirilmesi; münhasıran otomatik sistemlerle analize itiraz; zararın giderilmesi. "Bu başvurulara 13 üncü maddedeki usul uygulanır" doğru (m.13/1). 7499 m.11'e dokunmadı. Parametre yok. İlgili kişinin haklarının mutlak olmadığı (silme: m.7 şartları; m.28 istisnaları) kural içinde yalnız "7 nci madde çerçevesinde" ile belirtilmiş; m.28 eksikliği yukarıda.

## Normlar hiyerarşisi

Kanun m.11 ve m.13; Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ (RG 10/3/2018-30356) başvuru yöntemlerini (yazılı, KEP, güvenli/mobil imza, kayıtlı e-posta, başvuru amaçlı yazılım) ve ücreti düzenler; kanunla çelişmez. Silme/yok etme/anonimleştirme yönetmeliği m.11/1-e'nin uygulamasını düzenler (8c). m.11/1-g (otomatik karar) için Kanunda ayrıca bir yükümlülük yok, yalnız itiraz hakkı var; kural tam bunu söylüyor.

## İçtihat ve Kurul kararları

tr_uri listesi boş (haklar kuralına özgü, doğrulanabilir bir Kurul kararı bu oturumda bulunamadı). m.28/1 iptal talebinin reddi: tr://aym/norm/2016-125 (genel_ilkeler notu). Bedesten/kapı: bakılmadı.

## Doktrin

- Evren, A. G. (2023), Kişisel Verileri Koruma Dergisi 5(2), 39–64: https://dergipark.org.tr/tr/pub/kvkd/article/1406457 — ilgili kişi haklarının GDPR ile karşılaştırması (GDPR'daki taşınabilirlik hakkının KVKK'da karşılığı yoktur; kuralın hak listesi kanuna sadıktır).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.7, m.11, m.13, m.28; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- Arama sonucu özeti (Veri Sorumlusuna Başvuru Tebliği m.5–7; sayfalar açılmadı): https://www.hukukihaber.net/veri-sorumlusuna-basvuru-usul-ve-esaslari-hakkinda-teblig , https://www.lexpera.com.tr/resmi-gazete/metin/veri-sorumlusuna-basvuru-usul-ve-esaslari-hakkinda-teblig-30356
- https://dergipark.org.tr/tr/pub/kvkd/article/1406457

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 2`): `istisnalar` eklenir. Aşağıdaki dört giriş m.28/2'dir (alıntılar seed'e karşı sınandı; `metin_sha256` madde düzeyinde `f5a31be6…`); ayrıca `kvkk.aydinlatma.zorunlu_unsurlar.inceleme.md`'deki dayanak ve alıntılarla aynıdır, yalnız `ozet` metinleri m.11'e uyarlanır:

```yaml
istisnalar:
  - dayanak: { tr_uri: tr://kanun/6698/m28/f2, tertip: "5", alinti: "a) Kişisel veri işlemenin suç işlenmesinin önlenmesi veya suç soruşturması için gerekli olması.", metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea", dogrulama_tarihi: 2026-12-21, dogrulama_kaynagi: arsiv_tohum }
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, kişisel veri işlemenin suç işlenmesinin önlenmesi veya suç soruşturması için gerekli olması hâlinde, zararın giderilmesini talep etme hakkı hariç, ilgili kişinin haklarını düzenleyen 11 inci madde uygulanmaz (m.28/2-a)."
  - dayanak: { tr_uri: tr://kanun/6698/m28/f2, tertip: "5", alinti: "b) İlgili kişinin kendisi tarafından alenileştirilmiş kişisel verilerin işlenmesi.", metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea", dogrulama_tarihi: 2026-12-21, dogrulama_kaynagi: arsiv_tohum }
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, ilgili kişinin kendisi tarafından alenileştirilmiş kişisel verilerin işlenmesi hâlinde, zararın giderilmesini talep etme hakkı hariç, 11 inci madde uygulanmaz (m.28/2-b)."
  - dayanak: { tr_uri: tr://kanun/6698/m28/f2, tertip: "5", alinti: "c) Kişisel veri işlemenin kanunun verdiği yetkiye dayanılarak görevli ve yetkili kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşlarınca, denetleme veya düzenleme görevlerinin yürütülmesi ile disiplin soruşturma veya kovuşturması için gerekli olması.", metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea", dogrulama_tarihi: 2026-12-21, dogrulama_kaynagi: arsiv_tohum }
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, kanunun verdiği yetkiye dayanılarak görevli ve yetkili kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşlarınca denetleme veya düzenleme görevlerinin yürütülmesi ile disiplin soruşturma veya kovuşturması için gerekli işleme hâlinde, zararın giderilmesini talep etme hakkı hariç, 11 inci madde uygulanmaz (m.28/2-c)."
  - dayanak: { tr_uri: tr://kanun/6698/m28/f2, tertip: "5", alinti: "ç) Kişisel veri işlemenin bütçe, vergi ve mali konulara ilişkin olarak Devletin ekonomik ve mali çıkarlarının korunması için gerekli olması.", metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea", dogrulama_tarihi: 2026-12-21, dogrulama_kaynagi: arsiv_tohum }
    ozet: "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, bütçe, vergi ve mali konulara ilişkin olarak Devletin ekonomik ve mali çıkarlarının korunması için gerekli işleme hâlinde, zararın giderilmesini talep etme hakkı hariç, 11 inci madde uygulanmaz (m.28/2-ç)."
```

Yükümlülük metni, tetik ve dayanaklar değişmez.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. m.28/2 istisnaları, m.11'e uyarlanmış (zarar hakkı hariç) → UYGULANDI: m.28/2-a, b, c, ç için dört `istisnalar` kaydı (Paket-B): `tr_uri: tr://kanun/6698/m28/f2`, `tertip: "5"`, `alinti` bent metninin kendisi (tohumla birebir); `ozet` alanları "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla" ön koşulunu ve "zararın giderilmesini talep etme hakkı hariç" istisnasını her `ozet`te ("… hariç, 11 inci madde uygulanmaz") ve her bentte hâlin içeriğini doğru yazıyor. m.28/2 lafzı 11. maddeden yalnız zarar hakkını çıkarıyor; kayıtlar bunu doğru yansıtıyor, ğ bendi (zarar) istisna dışında kalıyor.
- Rol tetiği: bu kuralın tetiği benim rol tablomla (ilk tur, koordinatör sorusu 1) uyumlu: `tum: [kisisel_veri: true, degil: {veri_isleme_rolu: isleyen}]` (m.11 hakları veri sorumlusuna karşı kullanılır).
- Yeni bir hata: yok; `yukumluluk` ve dört m.11/1 dayanağı değişmedi, doğru. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `c8de961e2c5e5517a4e4b8ae22ac3265159aee8c4f7296b3b1856e4f5338673a`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Yönetmeliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: silme talebinde üçüncü kişiye bildirim cümlesi eklendi; `istisnalar[0].ozet` içinde "ilgili kişinin haklarını düzenleyen 11 inci madde" yerine "11 inci madde" yazıldı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `4c93fe58bb1b1e3697ec04a763018d287d09f641e752116683f667ad11b833b0` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Hüküm Yönetmelik m.12/1-b'dir.** İşleme şartlarının tamamı kalkmış ve talebe konu veri üçüncü kişiye aktarılmışsa veri sorumlusu durumu üçüncü kişiye bildirir ve orada gerekli işlemlerin yapılmasını "temin eder". Kuraldaki koşul ("işleme şartlarının tamamı kalkmışsa") ve özne aynı.
2. **Görev ayrı bir istem beklemez; kural bunu bozmuyor.** Kanundaki hak (m.11/1-f: yapılan işlemin üçüncü kişilere bildirilmesini isteme) listede duruyor. Yönetmelik bildirimi veri sorumlusuna ayrıca görev olarak yükler; iki söz birbirini tamamlıyor.
3. **İstisna özeti anlamını korudu.** m.28/2'nin ön koşulu ve "zararın giderilmesini talep etme hakkı hariç" sözü duruyor; öbür üç özet de "11 inci madde" diyor.
4. **Kalan metin** m.11/1'in dokuz bendi ile uyuşuyor, bu turda değişmedi.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "veri sorumlusu veriyi aktardığı üçüncü kişiye bildirir" sözü neyin bildirildiğini söylemiyor; Yönetmelik "bu durumu" der. Öneri: "veri sorumlusu durumu veriyi aktardığı üçüncü kişiye bildirir ve gereğini yaptırır" (−2 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.7, 13; Yönetmelik m.12. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.7, 11, 13, 28; Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik (`tr://yonetmelik/24038`, 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/4/2019-30758; tamamı okundu). Kuralın 8 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, bu değişikliği surum 4 notunda öneren ajandan da ayrıdır. Bu inceleyen kuralın önceki onaylarını vermemişti. surum 4 ile gelen Yönetmelik cümlesini denetim turunda bu inceleyen önermişti; bu bölüm onu değil, yalnız sonradan değişen sözleri onaylar. Önce değişiklik ile dayandığı madde okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi. surum 4 notundaki öneri baştan biliniyordu.
- Kapsam: surum 4'ten sonra değişen yerler: üçüncü kişiye bildirim cümlesinde iki söz: bildirilen şey adlandırıldı ("durumu"), "yapmasını sağlar" yerine "yaptırır" yazıldı. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü. Kuralın kalanı surum 4 ile onaylanmıştı; bu turda yalnız yeni sözlerle çelişip çelişmediğine bakıldı, çelişki yok.
- İncelenen özet: `97bb60c18f06dc44b6e8ca799c42e69e4c2b9e434e4e2541663604c9a2a5e6f8` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Hüküm Yönetmelik m.12/1-b'dir.** Madde "bu durumu üçüncü kişiye bildirir" der. Yeni metin neyin bildirildiğini söylüyor; "veriyi … bildirir" diye okunma ihtimali kalmadı. surum 4 notundaki öneri böylece kapandı.
2. **"Yaptırır", maddenin "temin eder" sözünü daraltmıyor.** İkisi de sonucu veri sorumlusuna yükler: haber vermek yetmez, üçüncü kişideki işlemin yapılması da sağlanır.
3. **Koşul ve muhatap değişmedi.** Cümle yalnız silme talebinde ve işleme şartlarının tamamı kalktığında uygulanır; ödev veri sorumlusunundur. Kanundaki istem hakkı (m.11/1-f) listede duruyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.7, 13; Yönetmelik m.12. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.7, 11, 13; Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik (`tr://yonetmelik/24038`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/4/2019-30758; tamamı okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
