# İnceleme: kvkk.veri_ihlali.bildirim_en_kisa_surede

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 09ccac4027069e911d56ddd8ddd7feb617d951e83d489e08d6c88be5d2dade54

## Kapsam ve tetik

Tetik `kisisel_veri: true` VE rol≠isleyen. m.12/5'in öznesi "veri sorumlusu"dur ve m.18/2'ye göre m.12 ihlalinin idari para cezası veri sorumlusuna uygulanır (tohum); tetik doğru. İki not:

1. **Saf işleyen için hiçbir ihlal kuralı dönmüyor.** Kurul'un 2019/10 sayılı kararı işleyene "ihlali gecikmeksizin veri sorumlusuna bildirme" yükümlülüğü yüklüyor (ikincil: alomaliye özeti) ve m.12/2–4 işleyeni de bağlar; katalogda işleyen için ihlal bildirimi kuralı yok. Bu bir kapsam boşluğudur (Kurul kararına dayandığı için `taslak` bir kural olarak açılabilir), bu kuralın hatası değildir.
2. **"Kanuni olmayan yollarla başkaları tarafından elde edilmesi"** tetiğin gerçek eşiğidir. Yalnız erişilebilirlik kaybı ya da kazara silme gibi, üçüncü kişinin elde etmediği olayların Kurul uygulamasında bildirim konusu sayılıp sayılmadığı bu oturumda doğrulanamadı; kural lafza sadık.

m.28: m.28/2 yalnız 10, 11 ve 16'ya uygulanır (tohum); `istisnalar` boş olması doğru. m.28/1 giriş kurallarında.

## Özet ve parametreler

Yükümlülük metninin ilk iki cümlesi m.12/5'e (tohum) birebir; ikinci dayanak ("Kurul, gerekmesi hâlinde bu durumu, kendi internet sitesinde ya da uygun göreceği başka bir yöntemle ilan edebilir") Kurulun yetkisidir, veri sorumlusunun yükümlülüğü değil; metinde de öyle yazıyor. Parametre yok: Kanunda sayı olmadığından doğru. `kural-dogrula`: DEĞİŞMEDİ.

**Sorun: son cümle ve görünmez 72 saat.** Yükümlülük "Süre, Kanun metninde sayıyla değil 'en kısa sürede' ibaresiyle belirlenmiştir" diye bitiyor. Cümle doğru, ama yanıtın tek zaman bilgisi olarak okunursa yanlış güven verir: Kurul 24/1/2019 tarihli ve 2019/10 sayılı kararıyla ibareyi Kurula bildirim için "ihlalin öğrenilmesinden itibaren gecikmeksizin ve en geç 72 saat" olarak somutlaştırdı ve uygulamada 72 saati aşan bildirimleri m.12/5'e aykırı sayıyor (ikincil: 2020/744 banka, 2024/728; künyeler arama özetinden). Somutlaştırmayı taşıyan `kvkk.veri_ihlali.kurul_72_saat` kuralı `taslak`tır ve `taslak` hiçbir zaman yanıtta dönmez (`gateway/src/araclar/uyum.ts`: "taslak hiçbir zaman dönmez"). Yani bugünkü yanıt, "sayı yok" izlenimini verir; `ilgili` işaret ettiği kural yanıtta görünmez. "Sistem uygundur demez, kaynaklı yükümlülük listesi verir" ilkesine göre kuralın metni, kaynağı doğrulanmadan sayı vermemeli ama sayının var olduğunu da gizlememeli.

## Normlar hiyerarşisi

1. Kanun m.12/5: bağlayıcı üst norm; "en kısa sürede" der, gün/saat vermez.
2. Kurul kararı 2019/10: düzenleyici nitelikte idari işlem; dayanağı olarak m.22/1-(f) ("Veri güvenliğine ilişkin yükümlülükleri belirlemek amacıyla düzenleyici işlem yapmak"; tohumda doğrulandı) makul görünür, ama kararın hangi bende dayandığını kararın kendi metninden doğrulayamadım. Kurul kararı Kanundaki bir belirsiz kavramı (en kısa süre) somutlaştırır; Kanunun yerine geçmez. Sayı Kanundan değil karardan gelir; aksi (72 saat Kanunda yazılıymış gibi) yazılamaz. Hukuki niteliği (düzenleyici işlem mi, ilke kararı mı) ve yargı denetimi hakkında bulabildiğim bir karar ya da makale yok. Uygulamada 72 saat fiilen bağlayıcı ölçüdür.
3. Kurul'un 25/12/2025 tarihli ve 2025/2451 sayılı kararı (ikincil: erdem-erdem 2026 duyurusu; metin açılmadı): ihlal bildirimlerinin ilanı en çok 60 gün; ilgili kişilere bildirimin ispatı hâlinde daha kısa sürede kaldırılabilir. Bu, m.12/5'in ikinci cümlesindeki Kurul yetkisinin kullanımıdır; yükümlülük metnini değiştirmez.

Çelişki yok; kural Kanuna sadık.

## İçtihat ve Kurul kararları

Kapı/Bedesten bakılmadı; künyeler ikincil kaynaklardan, kvkk.gov.tr açılmadı:

- `tr://kurul/kvkk/2019-10` — 24/1/2019, Kişisel Veri İhlali Bildirim Usul ve Esasları (ikincil: alomaliye 2019/01/24; erdem-erdem).
- `tr://kurul/kvkk/2025-2451` — 25/12/2025, ihlal bildirimlerinin ilan süresi (ikincil).
- 2020/744 (29/9/2020, banka; geç bildirim m.12/5 ihlali), 2021/407 (20/4/2021, hastane), 2024/728 — arama sonucu özetinden; doğrulanmadı; `tr_uri`ye alınmadı.

## Doktrin

Künyesi doğrulanan makale bulunamadı (DergiPark araması 72 saat/2019/10 için makale vermedi). Uygulayıcı notları (erdem-erdem, bilalalyar) doktrin sayılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.12 (m.12/5 alıntıları), m.18 (m.18/2), m.22 (m.22/1-(f)), m.28. `kural-dogrula` (HEAD kopyası, kapısız): DEĞİŞMEDİ.
- https://www.alomaliye.com/2019/01/24/kvkk-karari-2019-10-kisisel-veri-ihlali-bildirim-usul-ve-esaslari/ (2019/10 özeti: 72 saat, gecikme gerekçesi, ilgili kişilere bildirim, işleyen, kayıt tutma; ikincil, karar metni değil; sayfada yanıt biçimini değiştirmeye çalışan bir talimat bloğu vardı, uygulanmadı)
- https://www.erdem-erdem.av.tr/bilgi-bankasi/kisisel-veri-ihlali-bildirimlerinin-ilan-suresine-iliskin-kamuoyu-duyurusu-yayimlandi (2025/2451; 2019/10'dan alıntılar; ikincil)
- https://bilalalyar.av.tr/veri-ihlali-bildirim/ (açıldı; 72 saat içermiyor, kullanılmadı)
- Arama sonucu özeti (açılmadı): https://www.kvkk.gov.tr/Icerik/5362/Veri-Ihlali-Bildirimi (devlet sitesi), https://cms.law/en/tur/legal-updates/kvkk-limits-publication-period-for-data-breach-notices-to-60-days , https://hukukcularevi.com/kvkk-veri-ihlali-bildirim-72-saat-6698-12-madde/ , https://www.alomaliye.com/2021/07/06/bir-bankanin-veri-ihlal-bildirimi-calisanin-musterilere-ait-bilgileri-word-dokumanina-islemesi/amp/
- Doğrulanamadı: 72 saatin takvim saati mi olduğu (hafta sonu/tatil dâhil mi), "öğrenme" anının işleyenin bildirimiyle başlayıp başlamadığı, 2019/10'un güncel hâli.

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik o turun kaydıdır ve `cf435f8` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (cf435f8)`).

Kanun metni birebir ve parametresiz hâli doğru; düzeltme yalnız son cümle ve çelişki/uyarı alanıdır (`surum: 2`). Sayı yazılmıyor; sayının varlığı ve kaynağı belirtiliyor:

```yaml
yukumluluk: >
  İşlenen kişisel verilerin kanuni olmayan yollarla başkaları tarafından elde edilmesi hâlinde veri sorumlusu bu
  durumu en kısa sürede ilgilisine ve Kurula bildirir. Kurul, gerekmesi hâlinde bu durumu kendi internet
  sitesinde ya da uygun göreceği başka bir yöntemle ilan edebilir. Kanun metni süreyi sayıyla değil 'en kısa
  sürede' ibaresiyle belirler; Kurul bu ibareyi sayısal bir süreyle somutlaştırmıştır (Kurul kararı; bu katalogda
  kaynak doğrulaması bekliyor), bu nedenle bildirim süresi için yalnız Kanun lafzına bakmak yeterli değildir.
celiski_taramasi: kismi
celiski_notu:
  not: "Kanun 'en kısa sürede' der, sayı vermez. Kurul, 24/1/2019 tarihli ve 2019/10 sayılı kararıyla bu ibareyi somutlaştırmıştır: Kurula bildirim, ihlalin veri sorumlusu tarafından öğrenilmesinden itibaren gecikmeksizin ve en geç 72 saat içinde (bu sürede yapılamıyorsa gecikme gerekçeleriyle birlikte); ilgili kişilere bildirim, etkilenenlerin belirlenmesinden sonra makul olan en kısa sürede. Bu sayı Kanunda değil Kurul kararındadır; ikincil kaynaklara dayanır, kararın metni kapıdan doğrulanmamıştır; ayrıntılı kural (kvkk.veri_ihlali.kurul_72_saat) kaynak beklediği için yanıtta dönmez."
  tr_uri: ["tr://kurul/kvkk/2019-10"]
```

`celiski_notu` bir çelişki değil, bir somutlaştırma uyarısıdır; 8b'de ikincil kaynaklı AYM notu için kullanılan "ikincil kaynak, doğrulanmadı" yoluyla aynıdır. Sayı yazmaksızın yalnız yükümlülük cümlesiyle yetinmek isteniyorsa `celiski_notu` `null` kalabilir (`celiski_taramasi: kismi` yine yazılabilir). Terfi sonrası `ajan_incelemeli`: `kismi` (ikincil tarama; Kurul kararı canlı doğrulaması bekliyor). Değişiklik uygulanırsa Kural-ozeti yenilenir.

## Yeniden inceleme (cf435f8)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `cf435f8`'in bu kurala getirdiği değişiklik).

Yöntem: `git show cf435f8` okundu; HEAD'den (`cf435f8`) `git archive` ile yeni scratch kopya çıkarıldı. `kurallar.mjs --ozet` ile özet yenilendi. `kural-dogrula` kapısız: DEĞİŞMEDİ (kaynak_dogrulandi; parmak izi güncel; `yukumluluk` metni parmak izine girmediği için beklenen). Devlet sitelerine gidilmedi; yaml ve `kurallar.json` değiştirilmedi; ek dış kaynak kullanılmadı.

Karşılaştırma (istenen değişiklik → uygulanış):

1. "Süre, Kanun metninde sayıyla değil…" cümlesi sayıyı gizlemeden Kurul somutlaştırmasına atıf yapsın → UYGULANDI, önerdiğim metinle aynı: "Kanun metni süreyi sayıyla değil 'en kısa sürede' ibaresiyle belirler; Kurul bu ibareyi sayısal bir süreyle somutlaştırmıştır (Kurul kararı; bu katalogda kaynak doğrulaması bekliyor), bu nedenle bildirim süresi için yalnız Kanun lafzına bakmak yeterli değildir." İlk iki cümle (m.12/5) ve iki dayanak değişmedi; sayı yazılmadı (doğru: kararın metni kapıdan doğrulanmadı). Görünmez `taslak` 72 saat sorunu bu cümleyle giderildi: yanıt artık "sayı yok" izlenimi vermiyor, sayının bir Kurul kararında olduğunu ve katalogda doğrulanmadığını söylüyor.
2. `celiski_taramasi: kismi` + `celiski_notu` → yazar bilinçli uygulamadı. Değerlendirme: HEAD şemasında `celiski_taramasi` enum'u hâlâ yalnız `yapilmadi | yapildi` (`contract/schemas/kural.schema.json`, scratch'te doğrulandı) ve `yapilmadi` iken `celiski_notu` `null` olmak zorunda; bugün HEAD'e yazılamaz, ertelemek doğru ve kusur değil. Gereklilik: `kismi` yalnız terfide (`ajan_incelemeli` için) gerekli ve zaten denetleyici işi; `celiski_notu` bu kural için **isteğe bağlı ama önerilir**, çünkü 72 sayısını (ikincil kaynak etiketiyle) yanıta taşıyabilecek tek kanal odur (ayrıntılı kural `taslak`, yanıtta dönmez); eklenmezse yükümlülük cümlesi yine yanlış güveni önler, yani `onay`ı etkilemez. İlk incelemedeki hazır `celiski_notu` nesnesi (`tr_uri: ["tr://kurul/kvkk/2019-10"]`) geçerli kalır. Terfi sırası uyarısı: `celiski_taramasi` ve `celiski_notu` `Kural-ozeti`ne dâhildir; terfide önce `celiski_*`, sonra özet (nottaki satır yeniden yazılır), sonra `durum`.

Yeni bir hata: yok. Not: `ilgili` listesindeki `kvkk.veri_ihlali.kurul_72_saat` hâlâ `taslak` bir kurala işaret ediyor; yalnız kimlik varlığı denetlendiği için sorun değil, yanıtta görünmez. Doğrulanamayan öğe: 72 saatin ve Kurul kararının kendi metni (kapı).

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `cc723067e4d888b8eec6288c1cda64f0fa168f669b4e8220272556b184c41239` (nottaki `Kural-ozeti` satırı güncellendi).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Düzeltme (son inceleme, R2 M-1; surum 3)

`celiski_notu` metninden taslak kuralın kimliği ve "yanıtta dönmez" cümlesi çıkarıldı (taslak kuralın varlığı yanıttan anlaşılmamalı). "72 saat" sayısı DEĞİŞMEDİ ve ikincil-kaynak etiketiyle kalıyor ("ikincil kaynaklara dayanır, kararın metni kapıdan doğrulanmamıştır (ikincil kaynak, doğrulanmadı)"); kullanıcı kararı: şeffaf. İçerik/hukuki iddia değişmedi, durum düşürülmedi, `ilgili` listesi ve parametreler aynı. Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi (`node gateway/scripts/kurallar.mjs --ozet`). Bu bölüm bir karar değildir; yukarıdaki onay kararı geçerliliğini korur.

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 3 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 3 metninin tamamı (`yukumluluk`, dayanaklar, `celiski_notu`, tetik); özellikle surum 3'te değişen `celiski_notu`.
- İncelenen özet: `bf555108ab63796c14ecad0d2ca194f94385f744d48b5a520a5d5a5298dbb8a4` (`kurallar.mjs --ozet` çıktısı ve bu notun başındaki satırla eşit).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** `yukumluluk`un ilk iki cümlesi 6698 m.12/5'in tohumdaki metniyle örtüşür: yükümlü veri sorumlusudur, muhatap ilgili kişi ve Kuruldur, süre "en kısa sürede"dir; ilan Kurulun yetkisi olarak yazılmıştır, veri sorumlusunun yükümlülüğü olarak değil. İki alıntı da m.12/5'te birebir vardır.
2. **"72 saat"in derecesi dürüst.** Sayı yalnız `celiski_notu`ndadır; `yukumluluk` ve `parametreler` sayı taşımaz. Not, sayının Kanunda değil Kurulun 24/1/2019 tarihli ve 2019/10 sayılı kararında olduğunu, ikincil kaynağa dayandığını ve karar metninin kapıdan doğrulanmadığını açıkça söyler. Kanundan geliyormuş gibi okunamaz.
3. **Mimari karar riski.** Notu okuyan ajan Kurul bildirimi için öğrenme anından başlayan 72 saatlik üst sınırı, gecikme gerekçesini ve ilgili kişilere ayrı bildirimi tasarıma katar; yalnız `yukumluluk`u okuyan ajan da "yalnız Kanun lafzına bakmak yeterli değildir" uyarısını görür. Güvensiz yönde bir okuma bulunmadı.
4. **Sınır.** Kural yalnız veri sorumlusu (ya da her iki rol) için döner. Saf veri işleyen profilinde ihlale ilişkin hiçbir kural dönmez; bu, işleyenin yükümlülüğü olmadığı anlamına gelmez (bilinen kapsam boşluğu).

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- `yukumluluk`taki "(Kurul kararı; bu katalogda kaynak doğrulaması bekliyor)" ibaresi "(Kurul kararı; karar metni bu katalogda kaynaktan doğrulanmamıştır)" olsun: "bekliyor" sözü katalogda bekleyen bir kayıt olduğunu ima eder. `kvkk.ozel_nitelikli.yeterli_onlemler` kuralı da aynı durumda bu ibareyi kullanır.
- Karar metni `kurum_karari_getir` ile okunabildiğinde 72 saatin başlangıç anı, takvim/iş saati niteliği ve işleyenin veri sorumlusuna bildirimi metinden sınansın.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, m.12, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Kaynak sitelere, kapıya ve ikincil sitelere gidilmedi: 2019/10'un metni ve güncel hâli bu incelemede doğrulanamadı; içeriği, önceki notta kayıtlı ikincil kaynak özetleriyle karşılaştırıldı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 4 metninin tamamı, iki dayanağı, `celiski_notu`, tetiği ve `ilgili` alanı; özellikle değişen "karar metni bu katalogda kaynaktan doğrulanmamıştır" ibaresi.
- İncelenen özet: `2281ea9587a69631f92162727458c1c8eb280bb5e9d7d4787a2fa0d3165864dd` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** `yukumluluk`un ilk iki cümlesi 6698 m.12/5'in iki cümlesiyle örtüşür: yükümlü veri sorumlusudur, bildirim ilgili kişiye ve Kurula yapılır, süre "en kısa sürede"dir. İlan, Kurulun yetkisi olarak yazılmıştır. İki alıntı da tohumdaki madde metninde birebir vardır.
2. **Değişen ibare.** Yeni ibare neyin doğrulanmadığını açıkça söyler: karar metni. Eski "kaynak doğrulaması bekliyor" sözünün verdiği, katalogda bekleyen bir kayıt olduğu izlenimi kalkmıştır. Yanıtta görünen alanlarda (`baslik`, `yukumluluk`, `celiski_notu`) taslak bir kurala gönderme yoktur; `ilgili` listesi yanıta girmez.
3. **Doğrulanmamış bilgi doğrulanmış gibi görünmüyor.** `yukumluluk` sayısal bir süre bulunduğunu söyler ama sayıyı vermez. 72 saat yalnız `celiski_notu`ndadır; orada Kurul kararına ve ikincil kaynağa bağlanır, doğrulanmadığı yazılıdır.
4. **Mimari karar riski.** Yalnız `yukumluluk`u okuyan ajan "kanunda sayı yok, süre serbest" sonucuna varamaz; tam kayıt `celiski_notu`nu da taşıdığı için sayıyı aynı kayıtta görür. Güvensiz yönde bir okuma bulunmadı.
5. **Sınır.** Kural yalnız veri işleyen olan projeye dönmez; bu, işleyenin ihlalde yükümlülüğü olmadığı anlamına gelmez.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- "Kurul bu ibareyi sayısal bir süreyle somutlaştırmıştır" yerine "Kurul bu ibareyi Kurula bildirim için sayısal bir süreyle somutlaştırmıştır" yazılsın: `celiski_notu`na göre ilgili kişiye bildirim için sayı yoktur.
- Karar metni `kurum_karari_getir` ile okunabildiğinde 72 saatin içeriği ve başlangıç anı metinden sınansın.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.12, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi: Kurulun 2019/10 sayılı kararının metni ve güncel hâli doğrulanamadı; `celiski_notu` yalnız önceki notta kayıtlı ikincil kaynak özetleriyle karşılaştırıldı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 5 metninin tamamı, iki dayanağı, `celiski_notu` ve tetiği; özellikle eklenen "Kurula bildirim için" ibaresi.
- İncelenen özet: `d8a60e4342ab6c670ac8b802939bc7f1141c071178980091d92818cb3d3bec82` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk iki cümle 6698 m.12/5 ile örtüşür: yükümlü veri sorumlusudur, bildirim ilgilisine ve Kurula yapılır, süre "en kısa sürede"dir, ilan Kurulun yetkisidir. İki alıntı da tohumda birebir vardır.
2. **Değişen ibare.** "Kurula bildirim için" sınırı `celiski_notu` ile uyumludur: 72 saat yalnız Kurula bildirim içindir, ilgili kişilere bildirim "makul olan en kısa sürede"dir. Eski cümle, sayıyı iki bildirime de yayıyormuş gibi okunabiliyordu.
3. **Doğrulanmamış bilgi.** Kurul kararının metninin doğrulanmadığı hem yükümlülükte hem `celiski_notu`nda yazılıdır; sayı yalnız notta geçer. Taslak bir kurala gönderme yoktur.
4. **Mimari karar riski.** Son cümle "Kanunda sayı yok, süre serbest" sonucunu kapatır. Çelişki notu taşıyan kural, kırpılan yanıtta tam kayda öncelikle alınır. Güvensiz yönde bir okuma bulunmadı.
5. **Sınır.** Kural yalnız veri işleyen olan projeye dönmez; bu, işleyenin ihlalde yükümlülüğü olmadığı anlamına gelmez.

Açık kalan: Kurul kararının metni kapıdan okunabildiğinde 72 saatin içeriği ve başlangıç anı metinden sınanmalıdır.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 12, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Kurulun 2019/10 sayılı kararının metni okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 6 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 5'ten sonra değişen tek yer: `celiski_notu.not` alanının sonu. "Kararın metni resmî kaynaktan okunmamıştır" yazıldı, "ikincil kaynaklara dayanır" sözü çıktı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `09ccac4027069e911d56ddd8ddd7feb617d951e83d489e08d6c88be5d2dade54` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Bilgi kaybı yok.** Çıkan sözün söylediğini cümlenin sonundaki "(ikincil kaynak, doğrulanmadı)" söyler. 72 saatin Kanunda değil Kurul kararında olduğu bilgisi durur.
2. **Kural m.12/5'e uyuyor.** Yükümlü veri sorumlusudur; bildirim "en kısa sürede" ilgilisine ve Kurula yapılır, Kurul ilan edebilir. Kanun sayı vermez; metin bunu söyler.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.12; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Kurul kararı okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
