# İnceleme: kvkk.veri_sorumlusu.rol_ayrimi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: f49ea28caa605a4d6527c75dfa2e60d91ac20b091f169dc89e5e4111b7609e1a

## Kapsam ve tetik

Mevcut tetik (surum 2): `kisisel_veri: true` VE `veri_isleme_rolu: her_ikisi`. Yani tanım kuralı yalnız proje kendini "her iki rolde" beyan ettiğinde döner; `sorumlu` veya `isleyen` beyan edenlerde hiç dönmez, `bilinmiyor` iken koşullu döner. Yazarın yorumu bu noktanın bağımsız incelemede karara bağlanmasını istiyor.

**Kanaatim: daraltma yanlış (duzelt).** Gerekçeler:

1. `veri_isleme_rolu` "ajanın beyanıdır, doğrulanmaz" (profil şeması). Rol, sözleşme etiketine değil fiilî duruma bağlıdır: amaç ve vasıtayı belirleyen veri sorumlusudur; işleyen talimat dışına çıkıp kendi amaç ve vasıtasını belirlerse o işleme bakımından fiilen veri sorumlusu olur (Pekmez 2019; Kurum'un Haziran 2025 rehberi, ikincil aktarım). Ajan `isleyen` ya da `sorumlu` beyan ettiğinde bu beyanı sınayabileceği tek yer bu tanım kuralıdır; ona yalnız `her_ikisi` için göstermek, beyanın yanlış olma riski en yüksek olan durumlarda (ör. "biz yalnız işleyeniz" diyen bir SaaS) kuralı gizler.
2. `sorumlu` beyan eden projelerin neredeyse tamamı bulut/SaaS/alt yüklenici kullanır; bunlar veri işleyendir ve m.12/2 (müşterek sorumluluk) ile m.9 (yurt dışı aktarım: "veri sorumluları ve veri işleyenler") bu ilişkiye bağlıdır. Kuralın kendi metni "bulut/SaaS sağlayıcı, alt yüklenici vb." diyor; tetik bu hedef kitleyi dışarıda bırakıyor.
3. Bütün yükümlülükler "kişinin rolüne göre" yüklenir (kuralın ilk cümlesi); rol belirlenmeden diğer kuralların (aydınlatma, haklar, m.12/1) kime düştüğü bilinemez. Bu bir giriş/tanım kuralıdır; her kisisel_veri projesinde dönmelidir.
4. Tanım kuralı "yükümlülük ağırlığı" taşımıyor; gürültü maliyeti düşüktür.

m.28 istisnaları giriş kurallarında. Başka kanuni istisna yok.

## Özet ve parametreler

Seed m.3/1-ğ ve -ı ile karşılaştırıldı: veri işleyen ("Veri sorumlusunun verdiği yetkiye dayanarak onun adına kişisel verileri işleyen gerçek veya tüzel kişi") ve veri sorumlusu ("Kişisel verilerin işleme amaçlarını ve vasıtalarını belirleyen, veri kayıt sisteminin kurulmasından ve yönetilmesinden sorumlu olan gerçek veya tüzel kişi") birebir. İlk cümle ("Kanundaki yükümlülükler, kişinin rolüne göre veri sorumlusuna ve/veya veri işleyene yüklenir") kanun metninde cümle olarak yoktur; kanunun yapısını doğru özetleyen bir yorum olarak kabul edilebilir (m.10–14 veri sorumlusuna, m.12/4 ve m.9 ikisine yüklenir). Son cümle ("Projedeki her aktör için rol bu tanımlara göre belirlenmelidir") talimattır. Parametre yok. Eksik, kural için önerilen ek (opsiyonel): işleyenin talimat dışına çıkması hâlinde o işleme bakımından veri sorumlusu sayılacağı (Pekmez; Kurum rehberi) — yalnız kaynak katalogda doğrulanabilirse eklenmeli.

## Normlar hiyerarşisi

Kanun m.3 tanımları; Kurum'un Veri Sorumlusu ve Veri İşleyen Rehberi (Haziran 2025, No:106; arama özeti) tanımların uygulamasını açıklar (örn. şirketler topluluğunda her tüzel kişi ayrı veri sorumlusu olabilir; aynı kişi farklı işlemlerde hem sorumlu hem işleyen olabilir), kanunla çelişmez. Yurt dışı aktarım Yönetmeliği m.5/m.7 işleyenin sorumlu talimatıyla bağlılığını yazar.

## İçtihat ve Kurul kararları

tr_uri listesi boş. İkincil özetlerde "kimseden talimat almadan işleme süreçlerinin her aşamasında serbestçe karar verebilen kişi veri sorumlusudur" yönünde Kurul kararı (2020/71) ve kargo şirketinin içeriğe ilişkin sorumlu/işleyen sayılmadığı bir karar (2022/277) anılıyor; numaralar yalnız tek ikincil kaynaktan (kvkkrehberi.com) geldiğinden doğrulanmadı, listeye alınmadı. Bedesten/kapı: bakılmadı.

## Doktrin

- Pekmez, C., "Overview of the Definitons of Data Controller and Data Processor within the Scope of The Turkish Code of Personal Data Protection (TCDP)", Annales de la Faculté de Droit d'Istanbul, 2019 (sayfada 2018), 67, 59–71. https://dergipark.org.tr/tr/pub/iuafdi/issue/50315/649085 — tanımların unsurları; fiilî veri sorumlusu.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.3, m.12; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- `contract/schemas/proje-profili.schema.json` (VeriIslemeRolu açıklaması), `gateway/src/uyum/tetik.ts`.
- https://dergipark.org.tr/tr/pub/iuafdi/issue/50315/649085
- Arama sonucu özeti (açılmadı): https://kvkkrehberi.com/blog/hukuk-veri-sorumlusu-veri-isleyen-farki/ , https://harveyarasan.com/wp-content/uploads/2025/06/KVKK_ElKitabiTR.pdf

## Rol değerlerinin her birinin tetiklemesi gerekenler (koordinatör sorusu 1)

Bu kural için: `sorumlu`, `isleyen`, `her_ikisi` ve `bilinmiyor` değerlerinin dördünde de dönmelidir (yukarıdaki gerekçeler). Diğer kurallarda `veri_isleme_rolu` şöyle işlemelidir (öneri; ayrıntı ve kural kural liste özet dosyasındadır):

| Kural grubu | `sorumlu` | `isleyen` | `her_ikisi` | `bilinmiyor` |
|---|---|---|---|---|
| Rolden bağımsız: m.4 ilkeleri, m.6 özel nitelikli yasağı ve önlemler, m.8–9 aktarım (m.9 "veri sorumluları ve veri işleyenler"), m.12/1 güvenlik, m.12/2 ve /4, bu rol kuralı | geçerli | geçerli | geçerli | geçerli (rol sorulmadan) |
| Yalnız veri sorumlusuna özgü: m.5/2 işleme şartları (genel, sözleşme, meşru menfaat), açık rıza alma, m.11–14 hak/başvuru/şikâyet | geçerli | geçersiz (işleyen sorumlunun adına ve talimatıyla işler; yalnız destek) | geçerli (sorumlu olduğu akışlar için) | koşullu (netleştiren alan `veri_isleme_rolu`) |
| Aydınlatma (m.10): "veri sorumlusu veya yetkilendirdiği kişi" | geçerli | geçerli (yetkilendirilen kişi olarak uygular) | geçerli | geçerli |

Tetik biçimi yalnız veri sorumlusuna özgü kurallar için: `tum: [kisisel_veri: true, degil: { veri_isleme_rolu: isleyen }]`. Bu, mevcut kural düzenini bozan bir zorunluluk değil, tasarım önerisidir; denetleyici kararı gerekir.

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 3`): tetik şuna indirilir ve YAML yorumu ("Bağımsız incelemede ret/kabul edilecek (8a notu)") silinir:

```yaml
tetik:
  kisisel_veri: true
```

`yukumluluk`, dayanaklar ve `ilgili` değişmez. Rol alanının, rol belirsizken koşullu dönmesi gereken kurallarda (yalnız veri sorumlusuna ait yükümlülükler) kullanımı için özet dosyasındaki "rol" notuna bakınız. Kural hukuken `ret` gerektirmez: tanımlar doğru ve kuralın amacı yerinde; yalnız tetik amaçla çelişiyor.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Tetik `kisisel_veri: true`; `her_ikisi` daraltması ve ilgili YAML yorumu kalksın → UYGULANDI (surum 3). Kuralın amacı (her aktör için rolün tanımdan belirlenmesi) rolden bağımsızdır; rol beyan edilir, doğrulanmaz.
- Yeni bir hata: yok; m.3/1-ğ ve m.3/1-ı dayanakları ve özet tanımla uyumlu. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `21e1760b6393cc807c541bf5f627e039316700752f1d75f8c303d5a4ee73d799`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 3'ten sonra değişen yerler: başlık, ilk cümlenin yazımı ve son cümle (rolün her işleme için ayrı belirlenmesi). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `f8a7c95f3680498a88ac868fc9541e6856c3f3805d5458e2774cd0cd1741cdeb` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **"Her işleme için ayrı" sözü tanımdan çıkar.** m.3/1-ı rolü kişinin sıfatına değil, işlemenin amacını ve vasıtasını kimin belirlediğine bağlar. Kanunda bunu ayrıca söyleyen bir cümle yoktur; metin de "bu tanımlara göre" diyerek bunu bir uygulama olarak yazar.
2. **Örnek doğru sonuç verir.** Başkası adına veri işleyen şirket, kendi üye ve çalışan kayıtlarının amacını ve vasıtasını kendisi belirler; o işlemede veri sorumlusudur. Eski metin her aktörün tek rolü varmış gibi okunuyordu.
3. **Tanımlar Kanunun sözüdür:** m.3/1-ğ ve 3/1-ı. İlk cümle yalnız yazım olarak değişti; m.10, m.12 ve m.9 yükümlülükleri gerçekten role göre dağıtır.

Bloklamayan öneri: "kayıt sistemini de yönettiği" yerine "kayıt sisteminden de sorumlu olduğu" (+6 B). m.3/1-ı sistemi yöneteni değil, sistemin kurulmasından ve yönetilmesinden "sorumlu olan"ı sayar; çalışan kayıtlarını başkasının yazılımında tutan şirket de veri sorumlusudur. Tam tanım aynı metinde yazılı olduğu ve örnek doğru sonucu verdiği için onayı engellemez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 9, 10, 12, 18. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurum rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, öneriyi yazan denetçiden de ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu, karar değişmedi. İnceleyen, öneriyi yazan denetçinin raporundaki küçük bulguları daha önce başka bir iş için görmüştü.
- Kapsam: surum 4'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): son cümlede "kayıt sistemini de yönettiği" yerine "kayıt sisteminden de sorumlu olduğu" yazıldı. Değişen sözler yerel Kanun metniyle karşılaştırıldı, sonra kuralın bütünü yeniden okundu.
- İncelenen özet: `f49ea28caa605a4d6527c75dfa2e60d91ac20b091f169dc89e5e4111b7609e1a` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yeni söz tanımla aynı ölçüyü kullanır.** m.3/1-ı, veri kayıt sisteminin "kurulmasından ve yönetilmesinden sorumlu olan"ı sayar, sistemi fiilen yöneteni değil. Çalışan kayıtlarını başkasının yazılımında tutan şirket için de metin artık doğru sonucu verir. Surum 4 notundaki öneri karşılandı.
2. **Kısa söz unsur düşürmez, kuralın kalanıyla çelişmez.** "Kurulmasından ve yönetilmesinden" kaydı aynı metindeki tam tanımda durur; amaç ve vasıta ölçütü ile örnek değişmedi. Cümle "bu tanımlara göre" sözüne bağlıdır, kendini ayrı bir Kanun hükmü gibi sunmaz.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.2, 3, 12, 18. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurum rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
