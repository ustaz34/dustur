# İnceleme: kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 3dbb243ffb62cd78b6df8567c0c153ad149ca21428e792fca27e0cdfd308d544

## Kapsam ve tetik

Tetik: `kisisel_veri`, `yurt_disi_aktarim`, `aktarim_dayanagi: standart_sozlesme`: doğru (m.9/5 yalnız standart sözleşme için bildirim ister). Rol: "veri sorumlusu veya veri işleyen" (kanun metni); Yönetmelik m.14/5'e göre taraflar bildirimin kime ait olacağını belirleyebilir, belirlenmemişse veri aktaran bildirir. Evrensel tetik doğru. İstisna yok.

## Özet ve parametreler

Seed m.9/5: "Standart sözleşme, imzalanmasından itibaren beş iş günü içinde veri sorumlusu veya veri işleyen tarafından Kuruma bildirilir." Özet birebir. Parametre `bildirim_suresi: 5 is_gunu`, `olcum_baslangici: sozlesme_imza_tarihi` doğru (beş = "beş iş günü"; `birim: is_gunu` doğru). İnce ayrım: Yönetmelik m.14/5 süreyi "imzaların tamamlanmasından itibaren" sayar (arama kaynaklarında aynı); birden çok imza tarihi varsa sayım son imza ile başlar. `sozlesme_imza_tarihi` bunu yeterince karşılar; ilk imzadan saymak güvenli yöndedir (daha erken). Kanun metnindeki "imzalanmasından itibaren" ifadesiyle uyumlu. Eksik ayrıntılar (hata değil): bildirim yöntemi (fiziken, KEP veya Kurulun belirlediği Standart Sözleşme Bildirim Modülü; Yönetmelik m.14/5), bildirim sorumlusunun belirlenmemesi hâlinde veri aktaran, bilgilerde değişiklik veya sözleşmenin sona ermesinde yeniden bildirim (m.14/8). Yaptırım: m.18/1-d (50.000–1.000.000 TL; yeniden değerleme ile güncellenir), veri sorumlusu veya işleyen için (m.18/2); bildirim yapılmaması standart sözleşmeyi geçersiz kılmaz ama yaptırım doğurur.

## Normlar hiyerarşisi

Kanun m.9/5 ve m.18/1-d üst norm; Yönetmelik m.14/5 ve /8 uygulama; Kurul 2024/959 metin ve form. Çelişki yok; Yönetmelik yalnız başlangıcı ("imzaların tamamlanması"), yöntemi ve sorumluyu açıklıyor.

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2024-959 (4/6/2024): standart sözleşme ve bildirim çerçevesi; kuralı destekler. (İkincil özet; metin açılmadı.)
- Bedesten/kapı: bakılmadı.

## Doktrin

- Ulu (2026), İstanbul Hukuk Mecmuası 84(1): https://dergipark.org.tr/en/pub/ihm/article/1972237 (genel çerçeve). Bildirim süresi ihtilafsızdır; ayrıca künye çıkarılmadı.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.9/5 ve m.18/1-d, m.18/2 (Ek/Değişik: 7499/35); `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2024/07/10/kisisel-verilerin-yurt-disina-aktarilmasi/ (Yönetmelik m.14/5, /8)
- https://www.hukukihaber.net/kisisel-verilerin-yurt-disina-aktarilmasina-iliskin-usul-ve-esaslar-hakkinda-yonetmelik
- https://ozalp.av.tr/en/news/kvkk-cross-border-data-transfer-law-7499
- https://aydinaydin.net/7499-sayili-kanun-ile-6698-sayili-kisisel-verilerin-korunmasi-kanununda-yapilan-degisiklikler-hakkinda/
- Arama sonucu özeti (açılmadı): https://www.alomaliye.com/2024/10/30/kvkk-standart-sozlesme-bildirim-modulu/

## Karar: onay

Gerekçe: Alıntı birebir; beş iş günü parametresi, birim ve ölçüm başlangıcı kanun ve Yönetmelik ile uyumlu; çelişki yok. Öneri (şart değil): yukumluluğa "değişiklik veya sona erme hâlinde de bildirilir" (Yönetmelik m.14/8) ve `olcum_baslangici`na "imzaların tamamlandığı tarih" açıklaması; Yönetmelik kaynağı katalogda doğrulanınca eklenmeli.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 2'den sonra değişen yerler: eklenen yaptırım cümlesi (idari para cezası ile disiplin işlemi). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `978378f1791555a5a9846655882a14a988b56682a905d4bb12bf2b0104ef5c1c` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Bent, tutar ve muhatap doğru.** m.18/1-d, 9 uncu maddenin beşinci fıkrasındaki bildirimi kapsar: 50.000–1.000.000 TL. m.18/2 yalnız bu bendin cezasını veri işleyene de uygular ve gerçek kişiler ile özel hukuk tüzel kişilerine bağlar; metin ikisini de yazar.
2. **Kamu ayrığı yazılı.** m.18/4 kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşlarında disiplin hükümlerini işletir.
3. **Artış.** 5326 m.17/7 nispi olmayan para cezalarını her takvim yılı başında yeniden değerleme oranında artırır. "Kanunda yazan tutar" sözü, rakamların bu yılın tutarı sanılmasını önler.
4. **Süre.** Beş iş günü ve başlangıç anı (imza) m.9/5 ile aynıdır; cümle ve parametre değişmedi.

Metinde anılan ama dayanaklarda olmayan maddeler: m.18 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.9, 18; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Yönetmeliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: bildirecek taraf ile yeniden bildirimi anlatan cümle eklendi; ceza cümlesinin başı "Bildirmeyen" yerine "İlk bildirimi (m.9/5) yapmayan" oldu. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `578c73725a433f630229f4166fb46fa84cd4e3d5ea622dac0590fcd67d6559bf` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Bildirecek taraf m.14/5'tir:** taraflar bunu sözleşmede belirleyebilir; belirlememişlerse veri aktaran bildirir. Veri aktaran, m.4/1-ğ'ye göre veri sorumlusu da veri işleyen de olabilir; bu, Kanun m.9/5'in "veri sorumlusu veya veri işleyen" sözüyle uyumludur.
2. **Yeniden bildirim m.14/8'dir:** tarafların ya da sözleşmede verdikleri bilgi ve açıklamaların değişmesi, sözleşmenin sona ermesi. "Aynı usulle" sözü maddenin "beşinci fıkrada belirtilen usule uygun olarak" sözünü karşılıyor.
3. **Ceza yalnız Kanundaki bildirime bağlı.** m.18/1-d, "9 uncu maddenin beşinci fıkrasında öngörülen" bildirimi sayar; yeniden bildirimi Yönetmelik koyar. Kural bu yüzden cezayı "İlk bildirimi (m.9/5)" sözüyle sınırlıyor. m.18/2 bu bendin cezasını veri işleyene de uygular; metinde var.
4. **Süre değişmedi.** Kanun beş iş gününü "imzalanmasından", Yönetmelik "imzaların tamamlanmasından" başlatır: imzalar ayrı günlerde atılıyorsa son imza. Kural Kanunun sözünü koruyor; parametre (5 iş günü, `sozlesme_imza_tarihi`) aynı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): `kvkk.yurt_disi_aktarim.genel_sistem` artık veri işleyenin talimata uymak zorunda olduğunu söylüyor. Yönetmelik m.7/3 ise bildirimle yükümlü veri işleyenin bunu "veri sorumlusunun talimatına gerek duymaksızın" yapacağını söyler. İki kuralı birlikte okuyan, talimat bekleyip beş iş gününü kaçırabilir; ceza veri işleyene de uygulanır. Öneri, "…yeniden bildirilir (tr://yonetmelik/40863/m14)." cümlesinin ardına: "Veri işleyen bildirim için talimat beklemez (Yönetmelik m.7/3)." (+67 B). Onayı engellemez: bu kural bildirimi zaten talimat koşulu olmadan yüklüyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.18; 5326 m.17; Yönetmelik m.14. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.9, 18; Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`, 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; tamamı okundu). Kuralın tek alıntısı m.9'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, bu değişikliği surum 4 notunda öneren ajandan da ayrıdır. Kuralın surum 3 onayını bu inceleyen vermişti; surum 4 onayını başka bir ajan verdi. surum 4 ile gelen Yönetmelik cümlesini denetim turunda bu inceleyen önermişti; bu bölüm onu değil, yalnız sonradan değişen sözleri onaylar. Önce değişiklik ile dayandığı madde okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi. surum 4 notundaki öneri baştan biliniyordu.
- Kapsam: surum 4'ten sonra değişen yerler: "Bildirimle yükümlü veri işleyen, talimat beklemeden bildirir (Yönetmelik m.7/3)." cümlesi eklendi. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü. Kuralın kalanı surum 4 ile onaylanmıştı; bu turda yalnız yeni sözlerle çelişip çelişmediğine bakıldı, çelişki yok.
- İncelenen özet: `3dbb243ffb62cd78b6df8567c0c153ad149ca21428e792fca27e0cdfd308d544` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Hüküm Yönetmelik m.7/3'tür.** Madde, m.14/5 uyarınca bildirimle yükümlü olan veri işleyenin bunu "veri sorumlusunun talimatına gerek duymaksızın" yapacağını söyler. Muhatap ve sınır aynı: cümle yalnız bildirimle yükümlü veri işleyeni anlatır, her veri işleyene ödev yüklemez.
2. **Kardeş kuralla birlikte okununca çıkan yanlış kapandı.** `kvkk.yurt_disi_aktarim.genel_sistem` aktarımı yapan veri işleyeni talimatla bağlar (Yönetmelik m.5); m.7/3 bildirimi bunun dışında tutar. Beş iş günü artık talimat beklerken geçmez. surum 4 notundaki öneri böylece kapandı.
3. **Yeri doğru.** Cümle, bildirecek tarafı ve yeniden bildirimi anlatan cümlenin ardında. m.7/3 yalnız m.14/5'i anar; m.14/8 yeniden bildirimi de "beşinci fıkrada belirtilen usule uygun olarak" istediğinden cümlenin ikisini birden kapsaması Yönetmelikle uyumludur (yorum).
4. **Ceza cümlesi değişmedi.** "İlk bildirimi (m.9/5) yapmayan" sözü cezayı Kanundaki bildirime bağlamayı sürdürüyor (m.18/1-d); yeni cümle ona karışmıyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.18; 5326 m.17; Yönetmelik m.7, 14. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.9, 18; Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/40863`; 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; m.4–8 ve 14–16 okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
