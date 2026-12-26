# İnceleme: kvkk.veri_guvenligi.veri_isleyen_musterek_sorumluluk

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: a7dba7e39cc1b0701066a71b5f2feed3f1ee805fda9a06d0e510dafcbd5039b1

## Kapsam ve tetik

Mevcut tetik (surum 2): `kisisel_veri: true` VE `herhangi: [rol=sorumlu, rol=isleyen, rol=her_ikisi]`. `veri_isleme_rolu` yalnız bu üç değeri alabildiği için `herhangi` her bilinen rolde doğrudur; yani tetik, rol bilindiğinde `kisisel_veri: true` ile aynı sonucu verir. Tek fark rol `bilinmiyor` iken: tetik "bilinmiyor" döner ve kural **koşullu** listesine düşer (netleştiren alan `veri_isleme_rolu`).

Hukuki olarak bu yanlış bir koşulluluktur: m.12/2 (veri sorumlusu, işleyen kullandığında işleyenle birlikte müştereken sorumlu; "bu kişiler" yani işleyen de sorumluluğun öbür tarafıdır) ve m.12/4 (veri sorumlusu ve veri işleyen: gizlilik/amaç dışı kullanmama, görevden ayrılma sonrası da sürer) her üç rolde de uygulanır; hiçbir rol değerinde kural dışarıda kalmıyor. Rol bilinmeyince "kural şu role bağlı" izlenimi vermek, kesin bir yükümlülüğü belirsiz göstermektir (eksik beyan). Kuralın yükümlülük metni zaten "işleyen kullanılması hâlinde" diye koşulu içeriyor; profilde "işleyen kullanılıyor mu" alanı olmadığından bunu tetikle ifade etmek mümkün değil, gerekli de değil.

m.28/1 giriş kurallarında. Başka kanuni istisna yok.

## Özet ve parametreler

Seed m.12/2 ve m.12/4 ile karşılaştırıldı: "Veri sorumlusu, kişisel verilerin kendi adına başka bir gerçek veya tüzel kişi tarafından işlenmesi hâlinde, birinci fıkrada belirtilen tedbirlerin alınması hususunda bu kişilerle birlikte müştereken sorumludur" ve "Veri sorumluları ile veri işleyen kişiler, öğrendikleri kişisel verileri bu Kanun hükümlerine aykırı olarak başkasına açıklayamaz ve işleme amacı dışında kullanamazlar. Bu yükümlülük görevden ayrılmalarından sonra da devam eder." Özet birebir uyumlu. Kanunda veri işleme sözleşmesi zorunluluğu yoktur; kural da böyle bir zorunluluk yazmıyor (doğru). Parametre yok.

## Normlar hiyerarşisi

Kanun m.12/2 ve /4. Yurt dışı aktarım Yönetmeliği (RG 10/7/2024-32598) m.5 ve m.7: yurt dışına aktaran veri işleyenin veri sorumlusunun talimatlarına uyması ve sonraki aktarımların da aynı güvencelere bağlı olması (Hukuki Haber özeti) — kanuna uygun ve tamamlayıcı. Kurum'un "Veri Sorumlusu ve Veri İşleyen Rehberi" (Haziran 2025, KVKK Yayınları No:106; arama özetinden, açılmadı) rolleri ve işleyen kaynaklı ihlallerde sorumluluğu açıklar.

## İçtihat ve Kurul kararları

tr_uri listesi boş. İkincil özetlerde Kurul'un işleyen kaynaklı ihlallerde veri sorumlusunu m.12/2 uyarınca sorumlu tuttuğu bildiriliyor; karar numaraları bu oturumda doğrulanamadığından listeye alınmadı. Kuralla çelişen karar görülmedi. Bedesten/kapı: bakılmadı.

## Doktrin

- Pekmez, C., "Overview of the Definitons of Data Controller and Data Processor within the Scope of The Turkish Code of Personal Data Protection (TCDP)", Annales de la Faculté de Droit d'Istanbul, 2019 (sayfada 2018), 67, 59–71. https://dergipark.org.tr/tr/pub/iuafdi/issue/50315/649085 — işleyenin talimattan ayrılıp kendi amaç ve vasıtasını belirlemesi hâlinde fiilen veri sorumlusu sayılacağı.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.12; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- `gateway/src/uyum/tetik.ts` (üç değerli mantık: `herhangi` içinde bilinmeyen yaprak ⇒ bilinmiyor ⇒ koşullu).
- https://www.hukukihaber.net/kisisel-verilerin-yurt-disina-aktarilmasina-iliskin-usul-ve-esaslar-hakkinda-yonetmelik (Yönetmelik m.5, m.7)
- https://dergipark.org.tr/tr/pub/iuafdi/issue/50315/649085
- Arama sonucu özeti (açılmadı): https://kvkkrehberi.com/blog/hukuk-veri-sorumlusu-veri-isleyen-farki/

## Rol ve "veri işleyen kullanılıyor" olgusu (koordinatör sorusu 1)

**Ayrı bir olgu gerekli mi?** Evet, hukuken ayrı bir olgudur ama bu kural için profil alanı olarak zorunlu değildir. m.12/2 "kişisel verilerin kendi adına başka bir gerçek veya tüzel kişi tarafından işlenmesi" koşuluna bağlıdır; bu, projenin kendi rolü değil, ilişkileriyle ilgili bir olgudur (barındırma/bulut, e-posta/SMS, ödeme, analitik/hata izleme, destek dış kaynağı, alt yüklenici). Rol bunu belirlemez: `sorumlu` işleyen kullanmayabilir (tamamen kendi sunucusunda, dış hizmetsiz); `isleyen` rolündeki proje kendisi m.12/2'deki "bu kişiler"in (işleyenlerin) tarafıdır ve alt yüklenici de kullanabilir; `her_ikisi` ikisini de yapar. m.12/4 ise (gizlilik, amaç dışı kullanmama, görevden ayrılma sonrası süreklilik) her rolde ve işleyen kullanılsın kullanılmasın uygulanır.

| `veri_isleme_rolu` | m.12/4 | m.12/2 |
|---|---|---|
| `sorumlu` | her zaman | yalnız işleyen kullanılıyorsa (profilde alan yok) |
| `isleyen` | her zaman | sorumlu karşısında müşterek sorumluluğun işleyen tarafı: her zaman |
| `her_ikisi` | her zaman | işleyen kullandığı akışlarda sorumlu olarak; işleyen olduğu akışlarda işleyen olarak: fiilen her zaman |
| `bilinmiyor` | her zaman | belirsiz; yine de kural kesin dönmeli (12/4 kesin) |

Sonuç: Tek kuralın tetiği rolden bağımsız (`kisisel_veri: true`) kalır; "işleyen kullanılıyor" koşulu yükümlülük metninde ("hâlinde") yaşar. Pratikte hemen her yazılım projesi en az bir işleyen kullanır (`kurallar/siniflandirma/paketler.yaml` analitik, hata izleme, e-posta servisi gibi sınıfları zaten işaretler), yani ayrı bir boole alan (`veri_isleyen_kullanimi`) eklemenin getirisi çok düşüktür. Yine de hassasiyet istenirse (şema sürüm artışı, denetleyici kararı): kural ikiye bölünür: (i) m.12/4 gizlilik: `kisisel_veri: true`; (ii) m.12/2 müşterek sorumluluk: `tum: [kisisel_veri: true, herhangi: [veri_isleyen_kullanimi: true, veri_isleme_rolu: isleyen]]`. Bu bölme bu turun şartı değildir.

**Rol–tetik eşlemesi (tüm KVKK kuralları için öneri; ayrıntı özet dosyasında):** rolden bağımsız kurallar (m.4 ilkeleri, m.6, m.9 aktarım, m.12/4 ve 12/2, rol tanımı, m.12/1 güvenlik) `kisisel_veri: true` ile kalır; yalnız veri sorumlusuna ait kurallar (m.5 işleme şartları, açık rıza alma, m.11–14) için `degil: { veri_isleme_rolu: isleyen }` kullanılabilir (rol bilinmiyorsa koşullu dönmesi orada doğrudur).

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 3`): tetik şuna indirilir ve yukarıdaki YAML yorumu silinir:

```yaml
tetik:
  kisisel_veri: true
```

Gerekçe: `herhangi` ifadesi hiçbir rolü dışarıda bırakmıyor; tek etkisi rol bilinmediğinde kesin yükümlülüğü "koşullu"ya düşürmek. Yükümlülük metni, dayanaklar ve `ilgili` değişmez (m.12/2 koşulu zaten metinde: "veri işleyen kullanılması hâlinde"). Not: Rol alanı başka kuralları daraltmak için kullanılacaksa (ör. yalnız veri sorumlusuna ait yükümlülükler: m.5/2-f meşru menfaat, m.13 başvuru süresi), `degil: { veri_isleme_rolu: isleyen }` biçimi uygundur ve orada rol bilinmiyorsa koşullu dönmesi doğrudur; bu kural için değil.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Tetik `kisisel_veri: true`; üç rolün `herhangi` koşulu kalksın → UYGULANDI (surum 3). Kural artık rol bilinmese de kesin döner; hiçbir rol dışarıda kalmıyordu (m.12/2 sorumlunun işleyen kullanması; m.12/4 her iki rol), dolayısıyla doğru.
2. Kuralın "hâlinde" koşulu (veri işleyen kullanılması) `yukumluluk` metninde duruyor; ayrı bir profil olgusu gerekmiyor (ilk turdaki görüşüm).
- Rol tetiği: rolden bağımsız, tablomla uyumlu.
- Yeni bir hata: yok; iki dayanak (m.12/2, m.12/4) değişmedi, doğru. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `48f2fa1906f3990a6c3f53ebefe4b933144f8ada2c5055aa2fc9796e07893571`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 3'ten sonra değişen yerler: ilk cümlenin yazımı ve eklenen iki cümle (para cezasının muhatabı; suç). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `1dcab06315e162359ef39befe64849ca5145eba3aab559c0ca4ed9ecb7500936` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Para cezasının muhatabı doğru.** m.18/1-b, m.12'nin yükümlülüklerini kapsar; m.18/2 bu bendin cezasını yalnız veri sorumlusuna uygular. Metin, "müştereken sorumlu" sözünden cezanın veri işleyene de kesileceği sonucunun çıkarılmasını önler. Veri işleyene para cezası yalnız m.18/1-d'dedir (standart sözleşmenin bildirimi); bu kuralın konusu değildir.
2. **Suç rolden bağımsızdır.** 5237 m.136/1 "veren, yayan veya ele geçiren kişi" der, rol ayırmaz; ceza iki yıldan dört yıla kadar hapistir. Metin, işleme amacı dışında kullanmaya suç bağlamaz; m.136 da kullanmayı saymaz.
3. **İlk cümlenin yeni yazımı** m.12/2'nin koşulunu (verinin veri sorumlusu adına başkasınca işlenmesi) ve müşterek sorumluluğu korur. İkinci cümle m.12/4 ile aynıdır.

Bloklamayan öneri: "kamuda disiplin işlemi" yerine "kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi" (+43 B). m.18/4 kamu kurumu niteliğindeki meslek kuruluşlarını da sayar; aynı yaptırımı yazan kardeş kurallar bunu söylüyor. Fıkra numarası verildiği için onayı engellemez.

Metinde anılan ama dayanaklarda olmayan maddeler: m.17/1, m.18 ve 5237 m.136. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.12, 17, 18; 5237 m.136. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları ve rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, öneriyi yazan denetçiden de ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu, karar değişmedi. İnceleyen, öneriyi yazan denetçinin raporundaki küçük bulguları daha önce başka bir iş için görmüştü.
- Kapsam: surum 4'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): kamu ayrığına meslek kuruluşları girdi (öneri); ilk iki cümle dört yerde kısaldı (yazanın tercihi). Değişen sözler yerel Kanun metniyle karşılaştırıldı, sonra kuralın bütünü yeniden okundu.
- İncelenen özet: `a7dba7e39cc1b0701066a71b5f2feed3f1ee805fda9a06d0e510dafcbd5039b1` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kamu ayrığı tamamlandı.** m.18/4 "kamu kurum ve kuruluşları ile kamu kurumu niteliğindeki meslek kuruluşları"nı birlikte sayar; metin ikisini de yazar. Bu yaptırımı anan altı KVKK kuralının altısı da artık aynı sözü kullanır. Surum 4 notundaki öneri karşılandı.
2. **Kısalan ilk cümlede unsur düşmedi.** m.12/2'nin koşulu (verinin veri sorumlusu adına başkasınca işlenmesi) ve sonucu (tedbirlerin alınmasından müşterek sorumluluk) duruyor. Çıkan "birlikte", "müştereken"in yinelemesiydi.
3. **Kısalan ikinci cümle m.12/4 ile aynı anlamdadır.** İki yasak (başkasına açıklama, işleme amacı dışında kullanma) ve görevden ayrıldıktan sonra süren yükümlülük duruyor. "Kanun hükümlerine" yerine "Kanuna" yazılması ölçüyü değiştirmez. Kanunun iki cümlesi dayanak alıntılarında tam olarak görünür.
4. **Kalanı değişmedi, yeni sözle çelişmez.** Para cezası yalnız veri sorumlusuna verilir (m.18/1-b, 18/2); 5237 m.136/1 rol ayırmaz.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.17, 18; 5237 m.136. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.2, 3, 12, 17, 18, 28; 5237 m.136, 137. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları ve rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
