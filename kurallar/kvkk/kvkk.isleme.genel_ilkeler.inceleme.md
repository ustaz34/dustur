# İnceleme: kvkk.isleme.genel_ilkeler

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar` (yerel tohum + üçüncü taraf sayfalar; devlet kaynak sitelerine gidilmedi)

Kural-ozeti: fb1b293ab9247e625fc4b37c48099ff86b612849242a34932cb2808c71c43edb

## Kapsam ve tetik

Tetik `kisisel_veri: true` doğrudur ve rolden bağımsız olmalıdır: m.4 "kişisel verilerin işlenmesinde" her aktörü (veri sorumlusu da, veri işleyen de) bağlar. Rol alanıyla daraltma gerekmez.

Eksik olan tek şey m.28/1 kapsam dışı hâlleridir ("Bu Kanun hükümleri aşağıdaki hâllerde uygulanmaz": a) tamamen kişisel/ailevi faaliyetler, b) resmî istatistik ve anonim hâle getirilmiş araştırma/planlama, c) sanat-tarih-edebiyat-bilim-ifade özgürlüğü, ç) önleyici/istihbari kamu faaliyetleri, d) yargı makamlarınca işleme). Profil bu hâlleri ifade edemediği için tetik, m.28/1 kapsamındaki bir projeye de yükümlülük yükler. m.28/2 bu kuralı etkilemez (yalnız m.10, m.11 ve m.16'yı kaldırır). README gereği istisna yükümlülüğü kaldırmaz; ajan olgularına göre değerlendirir. Giriş kuralı olduğundan m.28/1 istisnaları burada (ve `kvkk.isleme.isleme_sartlari`nda) taşınmalıdır; öteki kurallara tekrar yazmak gerekmez.

## Özet ve parametreler

`yukumluluk`, seed m.4/1 ve m.4/2 (a, b, c, ç, d) ile karşılaştırıldı: beş ilke ve "ancak bu Kanunda ve diğer kanunlarda öngörülen usul ve esaslara uygun" ifadesi birebir karşılanıyor; ekleme/çıkarma yok. Parametre yok; doğru (m.4'te sayısal eşik yoktur, "gerekli süre" amaca ve mevzuata bağlıdır). İki dayanağın aynı fıkrada (f2) farklı alıntılar taşıması sorun değil. `kural-dogrula` yeniden çalıştırıldı: DEĞİŞMEDİ.

Not: m.4/2-d (muhafaza süresi) silme/yok etme/anonimleştirme düzenlemesine (m.7 ve ilgili yönetmelik) bağlanır; ayrı kural 8c kapsamındadır, bu kuralın hatası değildir.

## Normlar hiyerarşisi

Kanun m.4 esastır; "ve diğer kanunlarda" ibaresi nedeniyle sektör kanunları özel hüküm olarak önceliklidir (kural bunu zaten söylüyor). Yönetmelik/tebliğ bu ilkeleri değiştirmez, yalnız uygulama ayrıntısı koyar (silme yönetmeliği: m.4/2-d'nin uygulaması). Kurul kararları ilkeleri somutlaştırır, kanun metnini aşmaz.

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2019-78 (karar tarihi 25/3/2019; karar özeti 16/4/2019 tarihinde yayımlandı; araç tanıma projesi/meşru menfaat). İkincil özetlere göre Kurul, mevcut verinin yeni bir amaçla kullanılmasını yeni işleme faaliyeti sayıyor ve bunun için m.5 şartını ve m.4 ilkelerini ayrıca arıyor. Kuralı destekler; çelişki yok. (Kararın kendisi bu oturumda açılamadı; yalnız Legal500 ve Hukuki Haber özeti görüldü.)
- tr://aym/norm/2016-125 (E.2016/125, K.2017/143, 28/9/2017): m.28/1-(a) ve (ç) ile m.6 hükümlerine yönelik iptal talebi reddedildi. m.28/1 istisnalarının anayasaya uygun bulunduğunu gösterir, yani istisnaların kuralda yer alması hukuken sağlamdır (Hukuki Haber değerlendirmesinden; AYM sitesine gidilmedi).
- Bedesten (Yargıtay/Danıştay) ve KVKK kurum kararı kapısı bu oturumda kullanılamadı; "bakılmadı". Önerilen `celiski_taramasi: yapildi` ancak bu kısmi tarama (ikincil kaynaklar) kabul edilirse verilebilir.

## Doktrin

- Evren, A. G., "Comparative Analysis of the European Union and Turkish Personal Data Protection Laws: Basic Principles, Legal Grounds, and Rights of Data Subjects", Kişisel Verileri Koruma Dergisi, 2023, 5(2), 39–64. https://dergipark.org.tr/tr/pub/kvkd/article/1406457 — temel ilkelerin GDPR ile karşılaştırması; kuralın içeriğiyle uyumlu.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (Deniz1923/turk-hukuku-endeksi, commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.4 ve m.28 madde metinleri; `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` → 23/23 DEĞİŞMEDİ (2026-12-21).
- https://www.legal500.com/intelligence/turkey/privacy/ki%C5%9Fisel-verileri-koruma-kurulu'nun-me%C5%9Fru-menfaat-karar%C4%B1 (erişim 2026-12-21)
- https://www.hukukihaber.net/kisisel-verileri-koruma-kurulunun-16-nisan-2019-tarihinde-yayinlamis-oldugu-karari-baglaminda-veri-sorumlusunun-mesru-menfaati-kavrami-makale,6765.html (erişim 2026-12-21)
- https://www.hukukihaber.net/anayasa-mahkemesinin-kisisel-verilerin-korunmasi-kanununun-konu-edildigi-iptal-davasi-kararina-iliskin-bir-degerlendirme (erişim 2026-12-21)
- https://dergipark.org.tr/tr/pub/kvkd/article/1406457 (erişim 2026-12-21)

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Gerekçe: Kural metni doğru ve tam; tek eksik, m.28/1 kapsam dışı hâllerinin hiçbir yerde görünmemesidir (README: istisna mekanizması tam bunun içindir). Değişiklik yalnız `istisnalar` eklemektir (`yukumluluk`, tetik, dayanak değişmez; `surum: 2`). Aşağıdaki beş giriş seed'e karşı sınanmıştır (alıntılar `kural-dogrula` ile geçici dosyada doğrulandı; not: betik `istisnalar[].dayanak`'ı henüz okumuyor, bkz. özet dosyası):

```yaml
istisnalar:
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f1
      tertip: "5"
      alinti: "a) Kişisel verilerin, üçüncü kişilere verilmemek ve veri güvenliğine ilişkin yükümlülüklere uyulmak kaydıyla gerçek kişiler tarafından tamamen kendisiyle veya aynı konutta yaşayan aile fertleriyle ilgili faaliyetler kapsamında işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Kişisel veriler üçüncü kişilere verilmemek ve veri güvenliği yükümlülüklerine uyulmak kaydıyla, gerçek kişilerce tamamen kendileriyle veya aynı konutta yaşayan aile fertleriyle ilgili faaliyetler kapsamında işleniyorsa Kanun hükümleri uygulanmaz (m.28/1-a)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f1
      tertip: "5"
      alinti: "b) Kişisel verilerin resmi istatistik ile anonim hâle getirilmek suretiyle araştırma, planlama ve istatistik gibi amaçlarla işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Resmî istatistik ile anonim hâle getirilmek suretiyle araştırma, planlama ve istatistik gibi amaçlarla işleme Kanun kapsamı dışındadır (m.28/1-b)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f1
      tertip: "5"
      alinti: "c) Kişisel verilerin millî savunmayı, millî güvenliği, kamu güvenliğini, kamu düzenini, ekonomik güvenliği, özel hayatın gizliliğini veya kişilik haklarını ihlal etmemek ya da suç teşkil etmemek kaydıyla, sanat, tarih, edebiyat veya bilimsel amaçlarla ya da ifade özgürlüğü kapsamında işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Millî savunma, millî güvenlik, kamu güvenliği, kamu düzeni, ekonomik güvenlik, özel hayatın gizliliği ve kişilik haklarını ihlal etmemek ve suç teşkil etmemek kaydıyla sanat, tarih, edebiyat, bilimsel amaç veya ifade özgürlüğü kapsamındaki işleme Kanun kapsamı dışındadır (m.28/1-c)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f1
      tertip: "5"
      alinti: "ç) Kişisel verilerin millî savunmayı, millî güvenliği, kamu güvenliğini, kamu düzenini veya ekonomik güvenliği sağlamaya yönelik olarak kanunla görev ve yetki verilmiş kamu kurum ve kuruluşları tarafından yürütülen önleyici, koruyucu ve istihbari faaliyetler kapsamında işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Kanunla görev ve yetki verilmiş kamu kurum ve kuruluşlarının millî savunma, millî güvenlik, kamu güvenliği, kamu düzeni veya ekonomik güvenliği sağlamaya yönelik önleyici, koruyucu ve istihbari faaliyetleri kapsamındaki işleme Kanun kapsamı dışındadır (m.28/1-ç)."
  - dayanak:
      tr_uri: tr://kanun/6698/m28/f1
      tertip: "5"
      alinti: "d) Kişisel verilerin soruşturma, kovuşturma, yargılama veya infaz işlemlerine ilişkin olarak yargı makamları veya infaz mercileri tarafından işlenmesi."
      metin_sha256: "f5a31be666edb0cd323f15469661ad27470e189ba237f906c332c22a04ec13ea"
      dogrulama_tarihi: 2026-12-21
      dogrulama_kaynagi: arsiv_tohum
    ozet: "Soruşturma, kovuşturma, yargılama veya infaz işlemlerine ilişkin olarak yargı makamları veya infaz mercilerince yapılan işleme Kanun kapsamı dışındadır (m.28/1-d)."
```

Önerilen `celiski_notu` (tarama kısmi kabul edilirse): `{ not: "Kurul 2019/78 (meşru menfaat kararı) yeni amaçla işlemede m.5 şartı ve m.4 ilkelerinin ayrıca arandığını ortaya koyar; kuralla çelişmez. AYM E.2016/125 K.2017/143 m.28/1-(a),(ç) ve m.6 iptal talebini reddetmiştir. Kaynaklar ikincildir; kapı/Bedesten taraması yapılmadı.", tr_uri: [tr://kurul/kvkk/2019-78, tr://aym/norm/2016-125] }`.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. m.28/1 istisnaları (Paket-A) eklensin → UYGULANDI: m.28/1-a, b, c, ç, d için beş `istisnalar` kaydı (Paket-A): her birinde `tr_uri: tr://kanun/6698/m28/f1`, `tertip: "5"`, `alinti` bent metninin kendisi (tohumla birebir), madde düzeyi `metin_sha256` (`f5a31be6…`, ilk turda verdiğim değerle aynı), `dogrulama_kaynagi: arsiv_tohum`; `ozet` alanları bent kayıtlarını eksiksiz taşıyor ((a) üçüncü kişilere verilmeme ve veri güvenliği kaydı; (c) ihlal etmeme/suç teşkil etmeme kaydı; (ç) kanunla görev ve yetki verilmiş kamu kurumları) ve sonucu doğru veriyor ("Kanun hükümleri uygulanmaz").
2. Dayanaklar, `yukumluluk`, `ilgili` → değişmedi; m.4/1 ve m.4/2 dayanakları ve özet doğru (surum 3).
- Rol tetiği: bu kuralın tetiği benim rol tablomla (ilk tur, koordinatör sorusu 1) uyumlu: `kisisel_veri: true`, rolden bağımsız (m.4 ilkeleri veri sorumlusu ve veri işleyen için geçerli).
- Yeni bir hata: yok. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `1127c3511f8891a19ad1020d4a2741b42d30d5d1b2a03a02370bef078e53cae8`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21
