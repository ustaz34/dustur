# İnceleme: kvkk.verbis.sicile_kayit

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Durum: kural `taslak` (bilerek; `dayanak_kaynagi_bekleniyor` koruma parametresi). Bu not `taslak`ın metin ve çerçevesini inceler; terfi için gerekenler en altta.
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: deed7eb4ae72295026428674293b7572ed1c5e146a5a7650a0e19c289672178e

## Kapsam ve tetik

Tetik: `kisisel_veri: true` VE `degil: {veri_isleme_rolu: isleyen}`.

**Rol (veri sorumlusu / işleyen).** m.16/2'nin lafzı "Kişisel verileri işleyen gerçek ve tüzel kişiler"dir; buradaki "işleyen" sözcüğü m.3/1-(ğ) anlamında "veri işleyen" (veri sorumlusu adına işleyen) değil, "kişisel veri işleyen herkes"tir (veri sorumlusu m.3/1-(ı)). Saf işleyeni (rol=isleyen) dışarıda bırakan tetik yine de doğrudur: Sicil "Veri Sorumluları Sicili"dir (m.16/1); kayıt bildirimi "veri sorumlusu ve varsa temsilcisinin" kimliğini taşır (m.16/3-a); idari para cezasının muhatabı m.18/2'ye göre veri sorumlusudur (HEAD tohumu: "(a), (b), (c) ve (ç) bentlerinde öngörülen idari para cezaları veri sorumlusu … hakkında uygulanır" — m.18/1-(ç) Sicile kayıt ve bildirim yükümlülüğüdür); Veri Sorumluları Sicili Hakkında Yönetmelik m.5/1-(a) ve m.8/1 yükümlüyü "veri sorumluları" diye yazar ve "veri işleyen" tanımı içermez (lexpera konsolide metin; ikincil). `sorumlu`, `her_ikisi` ve `bilinmiyor` rolleri kuralı alır; doğru.

**m.28 istisnaları.** m.28/2 (tohum) "veri sorumlusunun aydınlatma yükümlülüğünü düzenleyen 10 uncu, … ilgili kişinin haklarını düzenleyen 11 inci ve Veri Sorumluları Siciline kayıt yükümlülüğünü düzenleyen 16 ncı maddeleri" dört hâlde (a suç önleme/soruşturma, b alenileştirilmiş veri, c denetleme/düzenleme/disiplin, ç bütçe-vergi-mali) uygulamaz; "Bu Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla". Kuraldaki dört `istisnalar` kaydı bentleri birebir taşıyor ve `ozet` alanları ön koşulu ve hâlin içeriğini doğru yazıyor. m.28/1 (Kanunun tamamının dışında kalan beş hâl) giriş kurallarında taşınıyor; bu kurala ayrıca eklenmesi şart değil.

**İki ayrı istisna katmanı.** m.28/2 *işleme faaliyetine* bağlı kanuni istisnadır; Kurul'un m.16/2 uyarınca koyduğu kriterler *veri sorumlusunun niteliğine* bağlıdır. Sicil Yönetmeliği ikisini ayrı maddelerde tutar (m.15 "istisna uygulanacak haller" = m.28/2'yi yineler; m.16 "istisna kriterleri" = Kurul kriterleri; ikincil). Kural ikincisini yalnız cümleyle anıyor, `istisnalar`da yok (kaynak gelmeden olamaz).

**"Herkes kaydolmalı" izlenimi (koordinatör sorusu).** Yükümlülük metni "herkes kaydolmalı" demiyor: m.16/2'nin ikinci cümlesini ("Ancak … Kurul … istisna getirebilir") ve "hangi veri sorumlularının istisna edildiği Kanunda değil, Kurulun belirlediği kriterlerde yer alır" cümlesini taşıyor; bu dürüst. Ama iki yerde yanlış yönlendirme riski var:

1. **Başlık:** "Kurulun *getirebileceği* istisnalar" istisnaların varsayımsal olduğu izlenimini verir. Oysa Kurul yetkisini kullandı ve bugün küçük işletmelerin büyük bölümü istisna kapsamındadır (aşağıdaki kararlar, ikincil kaynak).
2. **Tetik:** `kisisel_veri: true` her projeye döner; terfi hâlinde (taslak bugün hiç dönmez: `gateway/src/araclar/uyum.ts` "taslak hiçbir zaman dönmez") küçük bir şirkete "kayıt zorunlu" cümlesi, istisnayı değerlendirmesi için yeterli işaret olmadan gider.

**Eşikle daraltma önerisini önermiyorum.** Dosya yorumu "tetiği calisan_sayisi / yillik_bilanco_tl eşikleriyle daralt" diyor. Kriter, bir `calisan_sayisi < N` karşılaştırmasına sığmayacak kadar karmaşık ve kısa sürede üç-dört kez değişti (ikincil kaynaklar): 2018/32 (2/4/2018; yalnız otomatik olmayan yollarla işleyenler, RG 15/5/2018-30422), 2018/87 (19/7/2018; yıllık çalışan sayısı 50'den az ve yıllık mali bilanço toplamı 25 milyon TL'den az olup ana faaliyet konusu özel nitelikli veri işleme olmayanlar), 2023/1154 (6/7/2023; bilanço eşiği 100 milyon TL), 2025/1572 (4/9/2025; ana faaliyet konusu özel nitelikli veri işleme olanlar için çalışan sayısı 10'dan az ve bilanço toplamı 10 milyon TL'den az), 2025/2393 (25/12/2025; bilanço esasına göre defter tutmayanlarda yalnız çalışan sayısı; tek ikincil kaynak). Hesap yöntemi de ayrı bir hüküm (çalışan sayısı için "12 ayın en az 7'sinde", bilanço için aktif/pasif toplamı, ciro değil; ikincil). Yanlış bir "kayıt gerekmez" sonucu, yanlış bir "kayıt gerekebilir"den pahalıdır (m.18/1-(ç) para cezası). Öneri: tetik geniş kalsın; kriterler, kaynak gelince Kurul kararından birebir alıntıyla `istisnalar[]`a eklensin (README: "istisna yükümlülüğü KALDIRMAZ: ajan uygulanıp uygulanmadığını kendi olgularına göre değerlendirir" — bu tam olarak gereken davranış); sayılar yükümlülük metnine ya da parametreye yazılmasın.

## Özet ve parametreler

Yükümlülük iki cümlesiyle m.16/2'ye birebir uyar (tohum, 6698 m.16/2). Scratch'te koruma parametresi kaldırılmış kopyada iki dayanak ve dört istisna alıntısı da tohumla eşleşti: kuralın tek kilidi `dayanak_kaynagi_bekleniyor`. Bu parametre `kvkk.verbis.sicile_kayit`, `kvkk.verbis.bildirim_icerigi_ve_degisiklik` ve `kvkk.imha.saklama_ve_imha_politikasi` için tek kilittir; silinirse `kural-dogrula` bu üç kuralı kaynak olmadan `kaynak_dogrulandi`ye terfi ettirir (scratch'te gösterildi). Parametrenin bilerek korunması doğru; kaynak (Kurul kararları + Sicil Yönetmeliği) bağlanmadan silinmemeli.

Zamanlama (kuralda yok, ikincil; Sicil Yönetmeliği m.8): kayıt "kişisel veri işlemeye başlamadan önce" yapılır (m.8/1; Kanunla aynı); sonradan yükümlü hâle gelenler "yükümlülük altına girmelerini müteakip otuz gün içerisinde" kaydolur (m.8/2); ek süre en çok otuz gün (m.8/3). Kaynak gelince yükümlülük metnine girmeli; küçük işletmenin eşiği aşması hâlinde pratik cümle budur.

## Normlar hiyerarşisi

1. 6698 m.16 (Kanun): yükümlülük, istisna yetkisi (m.16/2), m.28/2 istisnası. Yaptırım m.18/1-(ç) (rakamlar yıllık yeniden değerlenir; kuralda yer almaması doğru).
2. Veri Sorumluları Sicili Hakkında Yönetmelik (RG 30/12/2017-30286, yürürlük 1/1/2018; 2019'da m.16/1'e "ğ" bendi eklendi — ikincil): yetki Kanun m.16/5. Zamanlama (m.8), değişiklik bildirimi (m.13), istisna haller (m.15) ve istisna kriterleri (m.16) burada.
3. Kurul kararları (düzenleyici işlem; m.22/1-(d)/(g) Sicil ve veri sorumlusunun görev/yetkilerine ilişkin düzenleme yetkisi tohumda doğrulandı): kayıt istisnasının asıl içeriği. Kanun "Kurulca belirlenecek objektif kriterler" der; yani istisnanın kaynağı hiyerarşide Kanunun *devrettiği* alandadır ve Kurul kararları değiştikçe kuralın içeriği değişir. Bu nedenle kural kriteri sabit sayıyla yazmamalı.

Kanun–Yönetmelik arasında çelişki görmedim.

## İçtihat ve Kurul kararları

Kapı/Bedesten bakılmadı. Künyeler ikincil kaynaklardan (açılmadı: kvkk.gov.tr sayfaları yalnız arama sonucu özetinde göründü); `tr://kurul/kvkk/<yıl>-<no>` adresleri bu oturumda `kurum_karari_getir` ile doğrulanmadı:

- `tr://kurul/kvkk/2018-32` — 2/4/2018; ilk istisna kararı, RG 15/5/2018-30422 (ikincil: alomaliye/hukukihaber özetleri).
- `tr://kurul/kvkk/2018-87` — 19/7/2018; çalışan/bilanço kriteri (ikincil).
- `tr://kurul/kvkk/2023-1154` — 6/7/2023; bilanço eşiği 100 milyon TL (ikincil: alomaliye 2025/10/01 özeti).
- `tr://kurul/kvkk/2025-1572` — 4/9/2025; özel nitelikli ana faaliyet için ayrı eşik (ikincil: alomaliye 2025/10/01 ve 2026/01/13; kararın tam metni orada yok).
- `tr://kurul/kvkk/2025-2393` — 25/12/2025; defter türüne göre uygulama (tek ikincil kaynak).
- 2018/68 (gümrük müşavirleri) ve 2019/265 (kayıt sürelerinin uzatılması, RG 7/9/2019) anıldı; içerikleri bu kuralın konusu için doğrulanmadı.

Kuralla çelişen karar görülmedi; ama kriterleri bugünkü hâliyle ikincil kaynaklardan aktarmak güvenilir değil: terfiden önce `kurum_karari_getir` ile kararlar ve geçerli konsolide hâl alınmalı.

## Doktrin

Künyesi doğrulanan makale bulunamadı (DergiPark araması VERBİS kayıt istisnası için sonuç vermedi). Uygulayıcı notları ikincil kaynak olarak yukarıdaki Kurul karar özetlerinde kullanıldı; doktrin sayılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.16 ve m.28 (kuralın dayanak ve istisna alıntıları), m.18 ve m.22 (muhatap ve Kurul yetkisi). `git archive HEAD` kopyasında `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` (kapısız): bu kural BAŞARISIZ — `parametreler[0]: parametre_alintida_yok` (beklenen koruma). Koruma parametresi çıkarılmış scratch kopyasında DOĞRULANDI (dayanak ve istisna alıntıları tohumla birebir).
- `tertip: "5"`: bu incelemede yeniden doğrulanmadı (bkz. `kvkk.aydinlatma.zorunlu_unsurlar.inceleme.md`).
- https://www.lexpera.com.tr/mevzuat/yonetmelikler/veri-sorumlulari-sicili-hakkinda-yonetmelik (Sicil Yönetmeliği m.4, 5/1-a, 8, 13/1, 15, 16; erişim 2026-12-21; ikincil, alıntılar özetleyici araçtan geldi)
- https://www.alomaliye.com/2025/10/01/ozel-nitelikli-kisisel-veri-isleme-veri-sorumlularinin-verbise-kayit-yukumlulugune-iliskin-istisna-kriteri/ ve https://www.alomaliye.com/2026/01/13/kisisel-verileri-koruma-kurulunun-2025-1572-sayili-kararinin-uygulama-esaslari/ (2018/87, 2023/1154, 2025/1572, 2025/2393 eşikleri; ikincil, karar metni yok)
- Arama sonucu özeti (açılmadı): https://www.muhasebenews.com/?p=76498 , https://www.hukukihaber.net/verbise-kayit-yukumlulugune-getirilen-istisnalar , https://kpmgvergi.com/yayinlar/mali-bultenler/vergi/verbise-kayitta-istisnalar-belirlendi/200 , kvkk.gov.tr/Icerik/5271 ve /8388 (devlet sitesi; açılmadı).
- Doğrulanamadı: Kurul kayıt istisnası listesinin tamamı (noter, dernek, vakıf, avukat vb. kategoriler), Sicil Yönetmeliğinin güncel konsolide hâli, 2025/2393'ün metni.

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik o turun kaydıdır ve `cf435f8` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (cf435f8)`).

Metin hukuken doğru ve iddiası dürüst; `taslak` kalmalı. Düzeltme, yalnızca terfide yanlış yönlendirmeyi önlemek içindir (`surum: 2`; dayanaklar ve tetik değişmez):

```yaml
baslik: "Veri Sorumluları Siciline (VERBİS) kayıt yükümlülüğü ve Kurulun belirlediği kayıt istisnaları"
yukumluluk: >
  Kişisel verileri işleyen gerçek ve tüzel kişiler, veri işlemeye başlamadan önce Veri Sorumluları Siciline
  kaydolmak zorundadır. Ancak işlenen kişisel verinin niteliği, sayısı, veri işlemenin kanundan kaynaklanması
  veya üçüncü kişilere aktarılma durumu gibi Kurulca belirlenecek objektif kriterler göz önüne alınmak suretiyle
  Kurul tarafından Veri Sorumluları Siciline kayıt zorunluluğuna istisna getirilebilir. Hangi veri
  sorumlularının kayıt zorunluluğundan istisna edildiği Kanunda değil, Kurulun belirlediği kriterlerde yer alır;
  Kurul bu yetkiyi kullanmıştır ve kriterler kararlarla zaman içinde değişmiştir. Kayıt zorunluluğu, Kurul
  kararlarının güncel metnine göre veri sorumlusunun kendi olgularıyla (ör. çalışan sayısı, yıllık mali bilanço
  toplamı, ana faaliyet konusu) değerlendirilir; bu kural sayısal eşik uygulamaz.
```

Terfi koşulları (kapıdan, `kural-dogrula --kapi` ile; bu incelemede kapı kullanılmadı): (1) 2018/32, 2018/87 ve değişikliklerinin (2023/1154, 2025/1572, 2025/2393) güncel konsolide metni `tr://kurul/kvkk/…` dayanağı olarak birebir alıntıyla bağlanır; (2) kriterler sayı değil `istisnalar[]` olarak yazılır (tetik daraltılmaz); (3) Sicil Yönetmeliği m.8 (başlamadan önce; sonradan yükümlü: otuz gün) yükümlülüğe eklenir; (4) `dayanak_kaynagi_bekleniyor` ancak bunlar bağlandıktan sonra silinir; (5) `celiski_taramasi` kapı taramasından sonra `yapildi` (ikincil taramayla yetinilirse `kismi`).

## Yeniden inceleme (cf435f8)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `cf435f8`'in bu kurala getirdiği değişiklik). Kural `taslak` kalır.

Yöntem: `git show cf435f8` okundu; HEAD'den (`cf435f8`) `git archive` ile yeni scratch kopya çıkarıldı. `kurallar.mjs --ozet` çalıştırıldı (özet yenilendi). `kural-dogrula` kapısız: kural BAŞARISIZ (`parametreler[0]: parametre_alintida_yok`, beklenen koruma); koruma parametresi çıkarılmış scratch kopyada iki dayanak ve dört istisna alıntısı tohumla birebir DOĞRULANDI (dayanak ve istisna blokları farkta yok; değişmediler). Devlet sitelerine gidilmedi; yaml ve `kurallar.json` değiştirilmedi; ek dış kaynak kullanılmadı.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Başlık "…Kurulun belirlediği kayıt istisnaları" olsun → UYGULANDI, önerdiğim metinle aynı.
2. Yükümlülük sonuna "Kurul bu yetkiyi kullanmıştır; kriterler değişmiştir; güncel kararlara göre kendi olgularıyla değerlendirilir; kural sayısal eşik uygulamaz" → UYGULANDI, önerdiğim cümlelerle aynı; Kanundan gelen iki cümle ve "Kanunda değil, Kurulun belirlediği kriterlerde yer alır" cümlesi bozulmadan duruyor.
3. Tetik eşikle daraltılmasın → UYGULANDI (tetik değişmedi). Dosya yorumundaki eski terfi talimatı ("tetiği calisan_sayisi / yillik_bilanco_tl eşikleriyle daralt") kaldırılıp yerine "kriterler `istisnalar[]`a Kurul kararından birebir alıntıyla; Sicil Yönetmeliği m.8 yükümlülüğe" yazılmış; bu, ilk incelemedeki terfi koşullarıyla örtüşüyor.
4. `dayanak_kaynagi_bekleniyor` korunsun → UYGULANDI.

Yeni bir hata: yok. İzlenecek nokta: yükümlülükteki "Kurul bu yetkiyi kullanmıştır ve kriterler kararlarla zaman içinde değişmiştir" cümlesi kataloğun kendi kaynağıyla değil ikincil kaynakla desteklidir (ilk incelemedeki karar listesi); kural `taslak` olduğundan yanıtta dönmez, terfide kriter kararlarıyla birlikte kapıdan bağlanmalı (dosya yorumu bunu zaten söylüyor). Doğrulanamayan öğe: kriter metinlerinin kendisi (ilk incelemedeki gibi).

Önerilerden (a) ve (b) bu kuralı ilgilendirmiyor (`kismi`/`celiski_notu` yalnız terfide `ajan_incelemeli` için; m.4/2-d, m.13/2, m.22/1-(f) bu kuralın dayanağı olarak hiç önerilmemişti).

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `deed7eb4ae72295026428674293b7572ed1c5e146a5a7650a0e19c289672178e` (nottaki `Kural-ozeti` satırı güncellendi).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21
