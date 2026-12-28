# Uyum kural kataloğu

Bu dizin, uyum katmanının (`uyum_kontrol`, `sema_tara`) kullandığı kuralların kaynağıdır. Kurallar elle (ajanlarla) yazılır, derleme anında `gateway/src/uretilen/kurallar.json` paketine gömülür; Worker çalışma zamanında bu dosyaları okumaz.

**Derleyici, aşağıdaki «Yerleşim» bölümünde sayılan sekiz alanı kabul eder; bugün yedisinde kural vardır** (`kvkk`, `e_ticaret`, `ticari_ileti`, `internet`, `odeme`, `bankacilik`, `kamu`). `saglik` alanında henüz kural yoktur: sağlık sektörü profilinde dönen yükümlülükler öbür alanlardandır ve yanıt bunu bir notla söyler. Güncel kural sayısı ve durum dağılımı için `kurallar/<alan>/*.yaml` dosyalarındaki `durum` alanına bakın (hiçbiri `hukukcu_onayli` değildir; en üst durum `ajan_incelemeli`'dir). Test kuralları yalnız `gateway/test/uyum/fixtures/kurallar/` altındadır; buraya girmez.

Kataloğun hangi kanunlara dayandığı ve bilinen boşlukları [`docs/uyum-kapsam.md`](../docs/uyum-kapsam.md) içindedir. Kural eklemek, bir dayanağı değiştirmek ya da yeni bir profil alanını tetiğe sokmak o belgeyi de değiştirir: `gateway/test/uyum/kapsam-belgesi.test.ts` belgeyi derlenmiş katalogla, boşluk numaralarını `kart/bosluklar.yaml` ile karşılaştırır.

## Yerleşim

```
kurallar/<alan>/<kimlik>.yaml             kural
kurallar/<alan>/<kimlik>.inceleme.md      bağımsız hukuki inceleme notu (ajan_incelemeli / hukukcu_onayli için ve kart taşıyan, taslak olmayan kural için zorunlu)
kurallar/siniflandirma/*.yaml             kural DEĞİL: sütun ve paket sınıflandırma tabloları + katalog dışı işaretçilerin arama ipuçları (derleyici bunları kural olarak okumaz)
kurallar/kart/{sorular,bosluklar}.yaml    kural DEĞİL: iş kartının soruları ve kuralı olmadığı bilinen konular (aşağıdaki «Kart sözlüğü»)
kurallar/saklama/kayitlar.yaml            kural DEĞİL: hangi kaydın saklama süresini hangi kuralın söylediği (aşağıdaki «Saklama sözlüğü»)
```

`<alan>`: `kvkk`, `e_ticaret`, `ticari_ileti`, `internet`, `odeme`, `bankacilik`, `saglik`, `kamu`. Dosya adı kimlikle aynıdır; kimlik `kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi` gibi en az iki noktalı parçadan oluşur (`[a-z0-9_]`). **Yerleşim zorunludur** (derleyici denetler): dosya tam olarak `kurallar/<alan>/<kimlik>.yaml` yolunda durur (alt dizin yok), dizin adı kuralın `alan` değerine eşittir ve kimliğin ilk parçası (ilk noktaya kadar) `alan` değerine eşittir: alanı `kvkk` olan kuralın kimliği `kvkk.…` ile başlar ve `kurallar/kvkk/` altındadır. Her `.inceleme.md` notunun yanında aynı adlı `.yaml` kuralı olmalıdır (öksüz not hatadır).

**İzin listesi.** `kurallar/` altında yalnız şunlar kabul edilir: (bağlantı olmayan) dizinler, `kurallar/README.md`, **küçük harfli** `*.yaml` kural dosyaları ve **küçük harfli** `*.inceleme.md` notları. Başka her girdi derlemeyi durdurur (`tanınmayan dosya/bağlantı: <kurallar/'a göre yol>`): `.YAML`/`.Yaml`/`.yml` (ileti: `uzantı '.yaml' (küçük harf) olmalı`), `.yaml.txt`, `.bak`, `~`, `.json`, uzantısız dosyalar, `kurallar/` dışındaki `README.md`, sembolik bağlantılar ve Windows junction'ları (bağlantılar izlenmez, kırık olanlar dâhil). Yani kural dosyasının adı ya da uzantısı yanlış yazılırsa kural sessizce kataloğa girmeden düşmez, hata verir. `siniflandirma/` içinde yalnız `sutunlar.yaml`, `paketler.yaml` (sema_tara sözlükleri) ve `arama-ipuclari.yaml` (`kapsam_disi` konuları için `mevzuat_ara` ipuçları: `konu`, `ifade`, isteğe bağlı `tur`; konu tekildir, ifade kırpıldıktan sonra ≥ 2 karakter) bulunur ve üçü birlikte olmalıdır; başka her girdi (README dâhil) hatadır. `kart/` içinde de yalnız `sorular.yaml` ve `bosluklar.yaml` bulunur ve ikisi birlikte olmalıdır. `saklama/` içinde yalnız `kayitlar.yaml` bulunur.

## Biçim

Biçimin tek kaynağı `contract/schemas/kural.schema.json`'dır (profil değer kümeleri `contract/schemas/proje-profili.schema.json`'dan gelir); TypeScript karşılığı `gateway/src/uyum/tipler.ts`'tir. **Bütün alanlar yazılır**; boş olabilenler `null` yazılır, atlanmaz.

```yaml
kimlik: kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi
surum: 1                          # kuralın içeriği (tetik, yükümlülük, dayanak künyesi…) değiştikçe elle 1 artırılır (yalnız kart değişince artırılmaz); Kural-ozeti'ne girer, katalog_surumu'nu da değiştirir
baslik: Standart sözleşmeyle yurt dışına aktarımda Kuruma bildirim
alan: kvkk
tetik:                            # profil üzerinde mantıksal ifade
  tum:
    - kisisel_veri: true
    - yurt_disi_aktarim: true
    - aktarim_dayanagi: standart_sozlesme
yukumluluk: >
  Yükümlülüğün kısa, resmî metne sadık özeti.
parametreler:                     # makinece kontrol edilebilir değerler
  - { ad: bildirim_suresi, deger: 5, birim: is_gunu, olcum_baslangici: sozlesme_imza_tarihi }
dayanaklar:                       # en az bir
  - tr_uri: tr://kanun/6698/m9/f4
    tertip: "5"                   # isteğe bağlı: mevzuat.gov.tr MevzuatTertip değeri (yalnız tr://kanun/<no> için); yanıttaki resmi_link bundan kurulur
    # resmi_link: "https://www.mevzuat.gov.tr/…"   # isteğe bağlı: açık bağlantı (yalnız https + mevzuat.gov.tr); varsa tertipten önceliklidir; kanun dışı türlerin tek yolu
    alinti: "…"                   # resmî metinden birebir, en fazla 300 karakter
    metin_sha256: null            # taslak olmayan kuralda 64 hane küçük harfli onaltılık
    dogrulama_tarihi: null        # taslak olmayan kuralda YYYY-AA-GG (gerçek takvim günü, gelecek değil)
    dogrulama_kaynagi: null       # arsiv_tohum | mevzuat_gov | bedesten | kvkk; taslak olmayan kuralda dolu
durum: taslak
ilgili: []                        # var olan kural kimlikleri
veri_yeri_etkisi: null            # serbest | kosullu | yurt_ici_zorunlu | null (yalnız veri yeri kuralları)
lisans_gerektirir: false          # true ise ipucu require_human_review
celiski_taramasi: yapilmadi       # yapilmadi | kismi | yapildi (kismi: yalnız ikincil kaynaklardan; canlı Kurul/içtihat taraması bekliyor)
celiski_notu: null                # { not: "…", tr_uri: [tr://…] } | null; celiski_taramasi: kismi ya da yapildi iken dolu olabilir (yapilmadi iken null)
# istisnalar:                     # isteğe bağlı (atlanırsa boş): kanuni istisnalar, her biri kendi dayanağıyla (ör. 6698 m.28 kapsamı dışındaki işlemler)
#   - dayanak: { tr_uri: …, alinti: …, metin_sha256: …, dogrulama_tarihi: …, dogrulama_kaynagi: … }   # dayanaklarla aynı biçim ve aynı doğrulama
#     ozet: "…"                   # istisnanın kısa, resmî metne sadık özeti
# terfi_kilidi: true              # isteğe bağlı; yalnız `true` ve yalnız taslakta: kural bir insan kararı olmadan taslaktan çıkamaz
# kart: { … }                     # isteğe bağlı: kuralın iş kartındaki karşılığı; ayrı onayı vardır (aşağıdaki «Kart alanı»)
```

**Dayanak bağlantısı (`tertip`, `resmi_link`).** Yanıttaki `resmi_link` YALNIZ dayanağın kendi bildirdiğinden kurulur; `tr_uri`deki kanun numarasından tertip ÇIKARILMAZ (kanun numaraları 1960'ta yeniden başladığı için aynı numara farklı tertiplerde farklı kanunlara aittir). Sıra: (1) dayanak `resmi_link` taşıyorsa o bağlantı olduğu gibi (şema yalnız `https://mevzuat.gov.tr/…` ve `https://www.mevzuat.gov.tr/…` kabul eder); (2) yoksa `tertip` ve `tr://kanun/<no>` varsa `MevzuatTur=1` ile `mevzuat.gov.tr` bağlantısı; (3) hiçbiri yoksa `null` ve yanıtta not (ajan `mevzuat_getir(tr_uri)` kullanır). `tertip` yalnız `tr://kanun/<no>` adresinde yazılabilir; `resmi_link` bir mevzuat numarası taşıyorsa (sorgu parametresi büyük/küçük harfe duyarsız: `MevzuatNo`, `mevzuatNo` …; ya da `/MevzuatMetin/<tür>.<tertip>.<no>.pdf` yolu) o numara dayanağın `tr://` adresindeki numarayla aynı olmalıdır; kanun dışı dayanakta (yönetmelik, tebliğ, CBK, KHK) olağan numaralı bağlantı `…/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>` serbesttir ama `MevzuatTur` adresin türüyle (yönetmelik 3/7/8/21, tebliğ 9, CBK 19, KHK 4) uyuşmalı ve `MevzuatTertip` (1–99) bulunmalıdır; kanunda `MevzuatTur` 1 ve `MevzuatTertip` dayanağın `tertip`iyle aynı olmalıdır (derleyici denetler: `gateway/scripts/kurallar-baglanti.mjs`). Yol önce normalleştirilir: yüzde kodlaması çözülür (en çok 3 kez; çözülemeyen ya da hâlâ kodlu kalan bağlantı hatadır), `;` yol parametreleri atılır, `\` ve çoklu `/` sadeleşir, sondaki `/` önemsizdir; bütün yol parçaları (alt klasör, önek, `%4D`/`%2E`/`%2F` yazımları dâhil) `<tür>.<tertip>.<no>` kalıbı için taranır; `/MevzuatMetin/` altında alt klasör ya da bu kalıba uymayan numaralı yazım TANINMAYAN yoldur ve reddedilir (numarasız yollar serbesttir); ASCII olmayan her rakam (tam genişlikli, Arap-Hint, Devanagari …) yolun herhangi bir yerinde reddedilir. **Alt klasörlü yol (`/MevzuatMetin/yonetmelik/7.5.<no>.pdf`) numarası doğru olsa da bilinçli olarak reddedilir:** sitenin kanun dışı PDF yolunun biçimi doğrulanamadı ve doğrulanmamış biçimi kabul etmek denetimi gevşetirdi; kanun dışı bağlantı için sorgu biçimini yazın (`https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=<no>&MevzuatTur=<tür>&MevzuatTertip=<tertip>`; derleyici hata iletisi de bunu söyler). Her ikisi de kural özetine (`Kural-ozeti`) girer; değerlerini kural yazarı canlı siteden doğrular (`kural-dogrula` tertibi okumaz).

**`istisnalar`.** Kuralın yükümlülüğüne getirilen kanuni istisnalar (ör. 6698 m.28); `celiski_notu` bunun için kullanılmaz. Her istisnanın dayanağı kuralın dayanakları gibi doğrulanır (taslak olmayan kuralda `metin_sha256`, `dogrulama_tarihi`, `dogrulama_kaynagi` dolu olmalıdır; bayatlık da bu dayanakları kapsar) ve yanıtta `resmi_link` ile gelir. İstisna kuralı yanıttan ÇIKARMAZ: motor istisnayı uygulamaz, şartlarının bulunup bulunmadığını ajan projenin olgularına göre değerlendirir. Metin, istisnanın sonucunu Kanunun sözüyle yazar («uygulanmaz», «aranmaz», «aksini kararlaştırabilir» birbirinin yerine geçmez) ve istisnanın dokunmadığı hükmü de söyler; «yükümlülüğü kaldırmaz» sözü tek başına yazılmaz (`gateway/test/uyum/kural-gecisleri.test.ts` denetler).

**Yönetmelik ve tebliğ.** Bugün hiçbir kural bir yönetmeliğe ya da tebliğe dayanmaz; hepsinin dayanağı kanun maddesidir. Hükmü yönetmelikten ya da tebliğden gelen cümle düzenlemenin adresini taşır: kural başına düzenleme başına **bir kez** `tr://yonetmelik/<no>/m<madde>` ya da `tr://teblig/<no>/m<madde>`, sonraki anmalar «Yönetmelik m.6» biçimindedir; kural iki yönetmelik anıyorsa ikincisi numarasıyla anılır («39080 m.18»). Önünde düzenleme adı olmayan «m.6» kuralın kendi kanununu gösterir (cümle zaten bir yönetmeliği anlatmıyorsa). Adresten sonra yalnız boşluk ya da `)` gelir (noktalama adresi bozar). Metin adresteki hâli «güncel» diye sunmaz: resmî site yanıt vermezse kapıdan eski kopya gelebilir. Metnin geride kaldığı biliniyorsa ([`docs/uyum-kapsam.md`](../docs/uyum-kapsam.md) §3) ve cümle değişen maddeye dayanıyorsa metnin tarihi yazılır. **Ayrığı eksik hüküm yanlış hükümdür:** cümleyi yazmadan önce düzenlemenin kapsam maddesini (kimi bağlamıyor) ve anılan maddedeki «uygulanmaz», «hariç», «saklıdır» cümlelerini okuyun; cümlenin muhatabını ya da sonucunu değiştiren ayrık kuralda da yazılır. Ör. 39927 m.2/2, yalnız yetkilendirildiği işi yapan bankayı ve ödeme kuruluşunu dışarıda bırakır; Kanundaki ödevleri ise sürer. **Koşulu eksik ayrık, düzenlemenin vermediği bir serbestliktir:** ayrık cümlesi, düzenlemenin aradığı koşulların hepsini taşır; sığmıyorsa ayrık yazılmaz. Kapalı liste «gibi» ya da «vb.» ile yazılmaz: «Yönetmelik m.2/2'de sayılanlara (ör. …)». Adres biçimini ve kuralların andığı hükümleri `gateway/test/uyum/kural-gecisleri.test.ts` sınar.

**`terfi_kilidi`.** Kaynağı henüz okunamamış ya da metni yayından önce kullanıcıya gösterilecek taslaklar içindir; bugün 8 taslağın hepsi taşır. `kural-dogrula` kilitli kuralı sınamadan geçer (`KİLİTLİ`), derleyici de kilitli kuralda `taslak` dışındaki her durumu reddeder. Kilidi hiçbir komut kaldırmaz: bir insan kuralı kaynak metinle karşılaştırıp kararını verdikten sonra alanı siler ve aynı değişiklikte `gateway/test/uyum/kural-gecisleri.test.ts` içindeki taslak listesini günceller. Adımlar: `docs/uyum-bakim.md` §3.

Metin alanları (`baslik`, `yukumluluk`, `alinti`, `celiski_notu.not`) en az bir görünür karakter içerir: yalnız boşluktan ya da yalnız sıfır genişlikli karakterlerden (U+200B, U+2060, U+180E, U+FEFF) oluşan metin hatadır. Parametre adları (`parametreler[].ad`) kural içinde tekildir. Ülke kodları ISO 3166-1 alpha-2 resmî listesindendir (249 kod, büyük harf; `XK` ve `ZZ` gibi kodlar geçersizdir).

### Tetik dili

Küçük ve kapalıdır; yürütülebilir kod yoktur. Alan adları `ProfilAlani` kümesindendir.

| Biçim | Anlamı |
|---|---|
| `tum: [t, …]` · `herhangi: [t, …]` | VE · VEYA (en az bir alt tetik) |
| `degil: t` | DEĞİL |
| `kisisel_veri: true` · `sektor: saglik` · `veri_isleme_rolu: sorumlu` | eşitlik; tek anahtar; yalnız skaler alanlarda (`veri_isleme_rolu`: `sorumlu` \| `isleyen` \| `her_ikisi`; `icinde` yazılamaz, çoklu rol için `herhangi`) |
| `{ alan: sunucu_ulkeleri, icinde: [US, CN] }` | skalerde "listede", dizi alanında "kesişim boş değil"; yalnız `sektor`, `aktarim_dayanagi`, `isletme_turu`, `kullanici_ulkeleri`, `sunucu_ulkeleri`, `ticari_ileti`, `internet_hizmet_rolleri`, `isleme_sartlari` |
| `{ alan: calisan_sayisi, ">=": 50 }` · `{ alan: yillik_bilanco_tl, "<": 1000000 }` | sayısal karşılaştırma; yalnız `calisan_sayisi` ve `yillik_bilanco_tl` |
| `her_zaman: true` | HER profilde doğru (şema turu); hiçbir alana bakmaz, "bilinmiyor" sonucu vermez, netleştiren alan üretmez. Yalnız sabit `true`; `false`, başka değer, ek anahtar ya da `alan` ile karışım derleyicide reddedilir |

Değerler alanın kendi değer kümesinden olmalıdır ve tetikte `bilinmiyor` yazılamaz. `>=` ve `<` YAML'da **tırnaklı** yazılmalıdır (`">="`).

**`her_zaman: true`.** Kapsamı kişi türüne, sektöre ya da veri işlemeye bağlı olmayan kurallar içindir (ör. 7545 m.2/m.7: bilişim sistemi kullanarak hizmet sunan herkes). Bu biçim bir *vekil sektör listesi* yerine kullanılır: sektörü bilinmeyen profilde bile kural yükümlülük olarak döner, `sektor` sorusu doğurmaz. Bu bir **kapsam iddiası**dır, bir uygunluk hükmü değildir; yalnız gerçekten "herkes" için yazılmış kuralda kullanın, "çoğu proje" için değil. `tum`/`herhangi` içinde de yazılabilir (`herhangi` içinde kuralı her profilde doğru yapar, bu yüzden anlamsızdır). `degil: { her_zaman: true }` hiçbir zaman tetiklenmeyen kural olur (geçerli ama kullanışsız). Kapsam hesabı (`kapsam_disi`, `kapsamda_kural_yok`) `her_zaman`dan alan ya da değer çıkarmaz: bu biçim hiçbir profil alanını "kapsamış" saymaz.

### Kart alanı

İsteğe bağlı `kart`, kuralın iş kartındaki karşılığıdır: hangi işlerde, ne yapılacağı. Uzunluklar kod noktası sayar.

```yaml
kart:
  isler: [talep_yanitlama, silme]   # 1–4 değer, tekrarsız; kapalı liste: kural.schema.json `$defs/Is`
  adim: "…"                         # ≤ 220: ne yapılacağı; kuraldan fazlasını söylemez
  dayanak: "…"                      # ≤ 300: kuralın kendi alıntılarından (dayanaklar[].alinti) birinin birebir parçası
  sinama: "…"                       # isteğe bağlı, ≤ 160: mühendislik önerisi; kanun hükmü değildir
  acik: "…"                         # isteğe bağlı, ≤ 160: kuralın çözmediği nokta
  yanilgi:                          # isteğe bağlı: sık düşülen yanlış; kanıtsız derlenmez
    yanlis: "…"                     # ≤ 160
    belirti: { … }                  # yanlışı ele veren profil koşulu (yukarıdaki tetik dili)
    kanit: "…"                      # ≤ 200: yanlışın görüldüğü yer
```

**İçerik denetimi** (`gateway/scripts/kurallar-kart.mjs`; taslakta da çalışır):

- `dayanak`, kuralın kendi alıntılarından **yalnız birinde** birebir geçer: kartın madde numarası o alıntının adresinden gelir, iki alıntıda geçen parçanın maddesi belirsizdir. İstisnanın alıntısı sayılmaz.
- `dayanak` en az üç sözcüktür (alıntı daha kısaysa tamamı); ne sözcük ne sayı ortasından kesilir: kesilen parça alıntının demediğini söyler («işlenemez» → «işlene», «on beş gün» → «beş gün»). Sözcük sınırında kesilen parçanın anlamını («yasak değildir» → «yasak») inceleyen denetler.
- `adim`, `sinama` ve `acik` içindeki süre o alıntılarda ya da bir parametrede (`saat`, `is_gunu`, `gun`, `ay`, `yil`) aynı sayı ve birimle bulunur.
  - Süre bütün olarak karşılaştırılır: «beş gün», ne «on beş gün»le ne «beş iş günü»yle kanıtlanır. Sayı rakamla da yazıyla da okunur («1.500 gün», «yedi yüz gün», «iki buçuk yıl»).
  - Yalnız yazımı farklı olan süre aynıdır: «beş işgünü», «beş iş günlük» ve «beş iş günü»; «sene» ve «yıl»; «beşyüz» ve «beş yüz». Markdown vurgusu (`*`, `_`, `` ` ``) okunmaz.
  - Rakam ile yazı birbirini kanıtlamaz: alıntıdaki «otuz gün», karttaki «30 gün»e yetmez. Parametre ikisini de kanıtlar, ama yazıyla karşılığı yalnız 1–100 arasında bilinir (180 günlük parametre «yüz seksen gün»ü kanıtlamaz).
  - Aralıkta her sayı birimle birlikte aranır: «3–5 gün» ve «üç ila beş gün» iki süredir.
  - Karttaki «otuzuncu gün»ü «otuz gün» de kanıtlar. Tersi geçerli değildir: alıntıdaki «ayın yirminci günü» tarihtir, «yirmi gün»ü kanıtlamaz.
  - **Okunamayan süre hatadır:** birimi hemen ardında olmayan sayıdan sonra, aynı cümlede en çok dört sözcük arayla zaman birimi geliyorsa derleme durur («iki tam yıl», «24/48 saat», «beşten iki yıla»). İleti sayıyı ve cümleyi gösterir. Denetim bilerek geniştir ve süre olmayan sayıya da takılır («bir ihlali 72 saat içinde», «6 ncı maddeye göre 30 gün»): tanımlık «bir»i çıkarın, öteki sayıyı ayrı cümleye alın.
  - Takvim yılı («2026 yılı») süre sayılmaz. «Bir günlük kaydı» ise «bir gün» sayılır: cümleyi değiştirin.
  - Denetim şunları görmez; inceleyen karşılaştırır: birimden önce sayısı olmayan süre («aynı gün», «birkaç ay», «yılda iki kez»); kısaltılmış ya da tanınmayan birim («72 sa.», «iki dönem»); birimi dört sözcükten uzakta olan sayı; «-i», «-e», «-in» eki almış, yazıyla sayı («beşi aşmayan iş günü»).
  - Denetim sürenin **hangi yükümlülüğe ait olduğunu bilmez**, yönünü («en az», «en çok») de okumaz. Örnek: `odeme.kayit.yurt_ici_saklama` kuralında saklama süresi on yıldır, ama ikinci alıntıda «üç yıla kadar hapis» geçer; «kayıtları üç yıl saklayın» diyen kart derlenir. Sürenin doğru yükümlülüğe yazıldığını kartı inceleyen (insan ya da ajan) denetler.
- Aynı üç metinde sonuç cümlesi («uygundur», «yeterlidir», «ceza almaz» …) ve adres (`https:`, `www.`, `tr://`) bulunmaz.
- Kartın hiçbir metninde çalışma notu bulunmaz.

**Kart onayı (`Kart-ozeti`).** Kartın onayı hukuki onaydan ayrıdır. Kart taşıyan, taslak olmayan her kuralın (`kaynak_dogrulandi` dâhil) notunda tam bir `## Kart: onay` ve tam bir `Kart-ozeti: <64 haneli sha256>` satırı bulunur; kart taşımayan kuralın notunda bu satırlar kalamaz.

**Hesaplama (kesin tarif).** Kart-ozeti = sha256(UTF-8(`JSON.stringify(sirala({ kart, kural_ozeti }))`)); `kart` kuralın `kart` alanı, `kural_ozeti` kuralın bugünkü `Kural-ozeti`'si, `sirala` aşağıdaki «Kural-ozeti» tarifindekidir. Hesaplamak için: `cd gateway && node scripts/kurallar.mjs --kart-ozet ../kurallar/<alan>/<kimlik>.yaml`.

Kural değişince iki onay da düşer; yalnız `kart` değişince yalnız kart onayı düşer. **Yalnız `kart` değişince `surum` artırılmaz:** `surum` `Kural-ozeti`'ne girdiği için artış hukuki onayı da düşürürdü.

`npm run kurallar -- --kart-zorunlu`, taslak olmayan her kuralda `kart` ister; kart sözlüğü varsa her işin en az bir dönebilir kuralı da olmalıdır. Seçeneksiz derlemede kart isteğe bağlıdır.

### Kart sözlüğü

`kurallar/kart/` iki dosyadan oluşur; ikisi de kural değildir. Dizin yoksa katalogda `kart_sozlugu` alanı da yoktur. Biçim: `contract/schemas/kart-sozlugu.schema.json`.

- **`sorular.yaml`:** profil alanının gündelik dildeki sorusu (≤ 140 kod noktası). Alan bir tetikte geçiyor ama profilde yoksa ya da `bilinmiyor` ise kart bu soruyu yazar.
- **`bosluklar.yaml`:** katalogda kuralı olmadığı bilinen konular. Kart konuyu yalnız adıyla anar: «değerlendirilmedi».

```yaml
- no: B25                         # docs/uyum-kapsam.md §2–§3'teki satırın numarası; bir numaranın birden çok satırı olabilir
  konu: "…"                       # ≤ 80: yalnız konunun adı
  isler: [satis]                  # 0–14 değer; boşsa hiçbir karta girmez
  tetik: { sektor: bankacilik }   # isteğe bağlı: doğruysa kart durur, bilinmiyorsa alanı sorar, yanlışsa konu görünmez; yoksa konu «söylemediği» listesindedir
  adres: tr://kanun/6502/m49      # isteğe bağlı: bu maddeye ya da altına dayanan ilk kural satırı kapatır
  metin: tohum                    # tohum: kanun metni eldeki görüntüde | canli: canlı kaynaktan okunmalı
```

Derleyici şunlarda durur (`gateway/scripts/kurallar-kart.mjs` `sozlukHatalari`):

- Dönebilir bir kuralın ya da boşluk satırının tetiğinde geçen alanın sorusu yoktur.
- Boşluk kapanmıştır: dönebilir bir kural satırın `adres`ine ya da altındaki bir hükme dayanır. Satır, belgedeki karşılığıyla birlikte silinir ya da kalan konuya daraltılır. Taslak kural ve istisnanın dayanağı boşluğu kapatmaz.
- Soru ya da konu taslak bir kuralın adını, süre, sonuç cümlesi, adres ya da çalışma notu taşır.

Derleyicinin göremediğini inceleyen denetler. Soru, alanın tanımından (`gateway/src/uyum/tipler.ts` `PROFIL_ACIKLAMALARI`) dar olamaz: dar soruya «hayır» diyen kullanıcı kuralı sessizce düşürür. Bunu sözcük arayan test tek başına göremez: tanımın kapsadığı her proje türü için soruyu bir kez yanıtlayın (ör. yalnız barındırma satan firma, forum işleten site; bankaya hizmet veren ama verisine erişmeyen tedarikçi) ve hiçbirinin «hayır»a gitmediğine bakın. Soru tanımdan geniş de olamaz: «internet erişiminiz var mı» sorusuna bağlantısı olan herkes «evet» der ve erişim sağlayıcının kuralları döner. Tetik, düzenlemenin bağladığı projeyi dışarıda bırakamaz: tetiği yanlış olan konu kartta görünmez.

### Saklama sözlüğü

`kurallar/saklama/kayitlar.yaml`, `uyum_kontrol`ün `ne_kadar_saklanir` sorusunda hangi kaydın süresini hangi kuralın hangi parametresinin söylediğini yazar. Süre ve hüküm taşımaz: sayı ve başlangıç yalnız kuraldan gelir. Dizin yoksa katalogda `saklama_sozlugu` alanı da yoktur. Biçim: `contract/schemas/saklama.schema.json`; yanıtı kuran kod: `gateway/src/uyum/saklama.ts`.

```yaml
kayitlar:                         # yanıttaki sıra budur
  - kayit: odeme_kaydi            # tekil, [a-z_]
    ad: "…"                       # ≤ 80, rakamsız; kimin kaydı olduğunu da söyler: kuralı dönmeyen projede de görünür
    # suresiz: metinde            # metinde | yok: kaydın hiçbir kuralında parametre yoksa zorunlu, birinde bile varsa yasak
    # kanun_suresi_de_isler: true # true | false: yalnız ve hep `suresiz: metinde` ile
    kurallar:
      - { kimlik: odeme.kayit.yurt_ici_saklama, parametreler: [{ ad: kayit_saklama_suresi_en_az, rol: en_az, dayanaklar: ["tr://kanun/6493/m23/f1"] }], adresler: [] }   # rol: en_az | en_cok
      # kapsam: "…"               # isteğe bağlı, ≤ 80, rakamsız: süre satırdaki her kayda işlemiyorsa neye işlediği
kuralsiz:                         # katalogda süre kuralı olmayan kayıtlar; her yanıtta adıyla döner
  - { ad: Çalışan kaydı, adres: "tr://kanun/4857/m75" }                                                                          # adres null olabilir
```

Parametrenin `dayanaklar`ı, süreyi ve (yazıyorsa) başlangıcını söyleyen hükümdür; madde okunarak kuralın dayanaklarından seçilir. Yanıt sürenin kaynağı olarak yalnız onu yazar: kuralın tanım ya da ceza maddesi sürenin kaynağı değildir.

`suresiz: metinde`, sürenin kuralın metninde ve `adresler`deki hükümde yazdığını söyler; yönetmelikten gelen süre sayı olarak verilmez, çünkü yönetmelik değişince kural metni eski kalabilir. `suresiz: yok`, katalogda o kaydın süresi olmadığını söyler. `kanun_suresi_de_isler`, `metinde` satırının açıklamasını seçer: `true` ise Kanundaki süre bu kayda ayrıca işler ve iki süre de dolmadan silinmez (ticari ileti onayı); `false` ise metin tek bir süre söyler (imha işleminin kaydı). Kuralın parametresi yönetmeliğin seçebileceği sürenin sınırıysa ve yönetmelik süreyi belirlemişse parametre bağlanmaz, kayıt `metinde` yazılır (erişim sağlayıcı). Kuralın istisna dayanaklarını yanıt kendisi ekler, `adresler`e yazılmaz.

Bağın `kapsam`ı, süresi satırdaki her kayda işlemeyen kural içindir: ticari saklama süresi sipariş satırında yalnız tacirin defter kaydının dayandığı belgeye ve ticari yazışmasına işler. Kural dönünce (koşullu da olsa) açıklamada kuralın kısa adıyla (kimliğinin son parçası) yazar. Kapsam kuralın dayanağından okunur; hüküm eklemez.

Derleyici şunlarda durur (`gateway/scripts/kurallar.mjs` `saklamaHatalari`):

- Kural katalogda yoktur, taslaktır ya da aynı kayıtta iki kez geçer. Taslak kuralın kaydı `kuralsiz` listesinde durur.
- Parametre kuralda yoktur, iki kez geçer, birimi `yil` ya da `ay` değildir ya da değeri sıfırdan büyük bir sayı değildir. `gun` reddedilir: gün ay ve yılla karşılaştırılamaz, çelişki görülmeden kalır.
- Parametrenin dayanağı kuralın dayanakları arasında yoktur.
- `kayitlar` boştur; `suresiz: metinde` satırı hiç adres vermez; `suresiz: yok` satırının kuralında süre parametresi vardır.
- `ad`da ya da `kapsam`da rakam vardır (kanun numarası da adrese yazılır).
- Kanun dışındaki bir düzenlemenin (yönetmelik, tebliğ…) numarası kuralın `yukumluluk` metninde geçmez.
- `kayit` tekrarlıdır.

Derleyicinin göremediğini satırı yazmayan bir ajan inceler: bu kural gerçekten bu kaydın süresini mi söylüyor? Yanıt belirsizse satır `kuralsiz`a iner. `kuralsiz`da olmak saklama gerekmediği anlamına gelmez. Bir kaydın bağı değişince `contract/fixtures/saklama-beklenenleri.json` da değişir; onu sözlüğü yazmayan ajan yazar.

### Profil şeması sürüm notları

Sözleşmede ayrı bir şema sürüm numarası yoktur; sürümleme **içerik özetidir**: `katalog_surumu` (kuralların, sınıflandırmanın ve kart sözlüğünün sha256'sı, `npm run kurallar` ile yenilenir), kural başına `surum` ve şemaların `$id`'si. Profil alanı eklemek kasıtlı bir sözleşme büyütmesidir: `proje-profili`/`kural`/`siniflandirma`/`zarf` şemaları, `tipler.ts` (zod), `zarf.py` (pydantic), `gecerli_uyum.json` ve `araclar.json` BİR ARADA değişir; ardından `npm run kurallar` ve `node scripts/araclar-sozlesme.mjs` çalıştırılır. Yeni alanların anlamı eskilerle aynıdır: tanımsız ya da `bilinmiyor` değer, o alana bağlı kuralı **koşullu** yapar (yükümlülük sayılmaz, hiçbir kural sessizce elenmez).

| Tur | Eklenen / değişen profil değerleri |
|---|---|
| 1B | `veri_isleme_rolu` (`sorumlu` \| `isleyen` \| `her_ikisi`); `aktarim_dayanagi` + `kamu_kurumlari_anlasmasi` (m.9/4-a) ve m.9/9 yolu; dayanaklara `tertip` ve `resmi_link`, kurallara `istisnalar` |
| 2 | `b2c_satis` (bool: tüketiciye satış yapılıyor mu), `aracilik_hizmeti` (bool: başkalarının elektronik ticaretine aracılık/ortam sağlanıyor mu), `internet_hizmet_rolleri` (dizi; 5651 sayılı Kanunun rol tanımları: `icerik_saglayici` \| `yer_saglayici` \| `erisim_saglayici` \| `toplu_kullanim_saglayici` \| `sosyal_ag_saglayici`), `dijital_icerik` (bool: dijital içerik ya da dijital hizmet sunuluyor mu), `aktarim_kurul_izni` (bool: m.9/9 ek Kurul izni), `ticari_ileti` kanallarına `push` ve `mesajlasma_uygulamasi` |
| Şema turu | Beş mantıksal alan (`bilinmiyor` varsayılandır): `odeme_hizmeti_sunma` (6493 m.12/1 ödeme hizmeti sunuluyor ve fon tutuluyor/aktarılıyor mu; ödeme emri başlatma ve hesap bilgisi hizmetinde fon aranmaz; m.12/2 istisnaları ve "Banka" = TCMB alan açıklamasındadır), `elektronik_para_ihraci` (6493 m.3/ç; kapalı devre ön ödemeli araç m.18/5 `false`), `banka_hizmet_saglayicisi` (5411 m.3 destek hizmeti çizgisinde bankaya hizmet; bankanın kendisi `sektor: bankacilik`), `kritik_altyapi` (7545 m.3/d; Başkanlık/Kurul belirlemesi ya da müşteri bildirimi, bilinmiyorsa `bilinmiyor`), `siber_guvenlik_urun_hizmeti_sunma` (7545; müşteri türü koşulu yok). `Sektor` enum'u DEĞİŞMEDİ, `bankacilik` açıklaması yazıldı ("projenin KENDİSİ bir banka"). Yeni tetik biçimi `her_zaman: true`. Yeni alanlar `PROFIL_ALANLARI`nın SONUNA eklendi (sıra `netlestiren_alanlar` ve işaretçi önceliğini etkiler); alan açıklamaları `tipler.ts` `PROFIL_ACIKLAMALARI`ndan hem JSON Şemaya hem araç şemasına (`uyum_kontrol`, `sema_tara`) geçer. Aynı turda üç alan daha (aynı sona ekleme sırasıyla): `abonelik_modeli` (mantıksal; tüketiciyle abonelik sözleşmesi, 6502 m.52), `isleme_sartlari` (DİZİ: `acik_riza`, `sozlesme`, `kanun`, `hukuki_yukumluluk`, `alenilestirme`, `hak_tesisi`, `mesru_menfaat`, `hayati_menfaat`, `fiili_imkansizlik`; 6698 m.5/1–2 ve m.6; `ticari_ileti` gibi `{ alan: isleme_sartlari, icinde: [...] }` ile sınanır, `bilinmiyor` → koşullu + netleştiren alan; eşitlik biçimi yoktur; ajan dayandığı TÜM şartları yazar: listede olmayan şarta bağlı kural dönmez, `[]` "hiçbir şarta dayanılmıyor" demektir, "bilmiyorum" değildir) ve `yurt_ici_aktarim` (mantıksal; kişisel veri yurt içinde üçüncü kişilere aktarılıyor mu, 6698 m.8; `yurt_disi_aktarim`ın eşi) |
| İniş incelemesi | Alan KÜMESİ ve türler DEĞİŞMEDİ; yalnız `description` eklendi (JSON Şema + zod + araç şeması, `PROFIL_ACIKLAMALARI`): `b2c_satis` (pazaryerinde satıcıların tüketicilere satışı da `true`; aracılık sistemi kuralı için gerekli) ve `aracilik_hizmeti` (6563 aracı hizmet sağlayıcı kuralları yalnız bunu, 6502 m.48 aracılık sistemi ve sorumluluk kuralı ayrıca `b2c_satis: true` ister: `{aracilik_hizmeti: true, b2c_satis: false}` profilinde o kural bilerek dönmez). `elektronik_para_ihraci` açıklamasına kapalı devre istisnasının darlığı (m.18/5) eklendi. |
| Bütünlük denetimi | Alan KÜMESİ ve türler DEĞİŞMEDİ. Beş alan ilk kez `description` taşır (Kanundaki tanımın kısası): `kisisel_veri`, `ozel_nitelikli_veri`, `veri_isleme_rolu`, `elektronik_ticaret`, `internet_hizmet_rolleri`. `b2c_satis` düzeldi (tüketici tüzel kişi de olabilir, 6502 m.3/1-k); o ve `aracilik_hizmeti` araç şemasının tavanı için kısaldı. Üç mesafeli sözleşme kuralının tetiği genişledi: `b2c_satis` ile birlikte `elektronik_ticaret` ya da `aracilik_hizmeti` yeter, yani kural kendisi satmayan platforma da döner. `aracilik_hizmeti: true` ile `elektronik_ticaret: false` birlikte yazılırsa `profil_celiskisi` uyarısı gelir: ortam sağlamak da elektronik ticarettir (6563 m.2/1-a, d). |
| Yönetmelik denetimi | Alan KÜMESİ ve türler DEĞİŞMEDİ. `yurt_disi_aktarim` ilk kez `description` taşır: veriyi yurt dışındaki alıcının erişimine açmak da aktarımdır (Kanun aktarımı tanımlamaz; tanım `tr://yonetmelik/40863/m4` içindedir). |
| Kart sözlüğünün okunması | Alan KÜMESİ ve türler DEĞİŞMEDİ. `odeme_hizmeti_sunma` açıklaması dijital cüzdanı da söyler: başka sağlayıcının kartını ya da hesabını tanımlatan cüzdanda fon tutulması aranmaz (`tr://yonetmelik/39080/m4-a`). |
| İkinci uyum turu | `isletme_turu` (tek değer: `sirket` \| `tacir_sahis` \| `esnaf_serbest_meslek` \| `yok`; tanımları [`docs/uyum-kapsam.md`](../docs/uyum-kapsam.md) §6). `{ alan: isletme_turu, icinde: [...] }` ile sınanır; eşitlik de yazılabilir. `yok` bilinen bir değerdir: alana bakan kural dönmez. Üç saklama taslağının tetiği üç e-ticaret alanından bu alana geçti. Araç şemasında `sunucu_ulkeleri` açıklaması artık `kullanici_ulkeleri`ninkine gönderir (şemanın bayt tavanı) |

**Kural alanı `celiski_taramasi` (düzeltme turu 3).** Üçüncü değer `kismi` eklendi (bkz. "İçtihat ve Kurul kararları"); yanıtta her tam kayıt `inceleme_notu` taşır, her özet `celiski_taramasi` taşır, `celiski_taramasi_kismi` uyarısı ve notu kısmi kuralları sayar.

**`aktarim_kurul_izni` ve `aktarim_dayanagi`.** 6698 m.9/9 (menfaatin ciddi zarar görmesi hâlinde ilgili kamu kurumunun görüşüyle Kurul izni) 1–4. fıkradaki yollardan **bağımsız ek bir izin katmanıdır**; tek değerli `aktarim_dayanagi`nın değeri değildir. Eski `kurul_izni_ciddi_zarar` değeri kaldırıldı; m.9/9 için ayrı boolean `aktarim_kurul_izni` vardır (bilinmiyor → koşullu). Yeni `aktarim_dayanagi` değerlerinin (`kamu_kurumlari_anlasmasi` dâhil) kapsayan kuralı yoksa yanıt bunu "kapsamda kural yok" (`kapsamda_kural_yok`) notuyla söyler; kapsama sessizce varsayılmaz. Kapsayan kural = tetiğini SAĞLAYAN koşulda o değeri yazan (eşitlik, `icinde`, çift olumsuzlama) taslak olmayan kuraldır: yalnız `degil` altında geçen değer kapsanmış sayılmaz (`degil{taahhutname}` taahhütname dışındaki her yolda tetiklenir, taahhütname için yazılmamıştır).

**Kural `surum`u.** İçeriği değişen her kuralın `surum` değeri artar (dayanağa `tertip`/`resmi_link` eklemek de içeriktir; yalnız `kart` değişince artmaz, bkz. «Kart alanı»). `surum` Kural-ozeti'ne dâhildir: değiştiğinde `.inceleme.md` notundaki özet de yenilenmelidir (`node scripts/kurallar.mjs --ozet <dosya>`); durum `ajan_incelemeli` ya da üstüyse derleyici eski özeti reddeder.

## Durumlar

| Durum | Anlamı | Derleyici şartı |
|---|---|---|
| `taslak` | Yazıldı, kaynağı doğrulanmadı. **Asla yükümlülük olarak dönmez.** | `metin_sha256`, `dogrulama_tarihi` ve `dogrulama_kaynagi` boş olabilir |
| `kaynak_dogrulandi` | Alıntı resmî metinde birebir bulundu, parmak izi saklandı | her dayanakta `metin_sha256`, `dogrulama_tarihi` ve `dogrulama_kaynagi` dolu |
| `ajan_incelemeli` | Kuralı yazmamış bir inceleme ajanı hukuki olarak sınadı ve onayladı | yukarıdaki + `<kimlik>.inceleme.md` içinde TAM BİR `## Karar: onay` satırı ve TAM BİR `Kural-ozeti: <sha256>` satırı (kuralın bugünkü özetiyle eşit) + `celiski_taramasi: yapildi` ya da `kismi` |
| `hukukcu_onayli` | Bir hukukçu gözden geçirdi | **Bu depoda kabul edilmez:** derleyici bu durumu koşulsuz reddeder (kullanıcı kararı 2026-12-21: gerçek hukukçu incelemesi yok) |

## Derleme ve denetim

```
cd gateway
npm run kurallar               # kurallar/**/*.yaml → src/uretilen/kurallar.json
npm run kurallar -- --kontrol  # üretilen dosya güncel değilse çıkış kodu 1 (CI)
```

Derleyici şema, yerleşim (dizin ve kimlik öneki = alan), dosya adı–kimlik eşleşmesi, kimlik tekilliği, `ilgili` kimliklerinin varlığı, parametre adı tekilliği, ajana giden metinde çalışma notu kalmaması («İnceleme notu» gibi etiketler, büyük harfli her «… NOTU», `TODO`, `FIXME` ve metin bloğu içindeki `#` satırı: YAML onu yorum değil metin sayar), `kart` alanının içeriği ve onayı («Kart alanı»), kart sözlüğünün içeriği («Kart sözlüğü»), saklama sözlüğünün içeriği («Saklama sözlüğü»), tarih (gerçek takvim günü, gelecek değil; `arsiv_tohum` kaydında tohum görüntü gününden yeni de değil) ve doğrulama alanlarının doluluğu ile inceleme şartlarını denetler; tek bir hata bile varsa hiçbir dosya yazılmaz ve bütün hatalar listelenir. YAML uyarıları (`parse` yutardı) hatadır; kendine dönen (döngüsel) YAML takma adı ya da aşırı derin belge de hatadır (ham yığın izi yazılmaz). Her kural dosyası ya kurala dönüşür ya hata verir, sessizce atlanmaz. `katalog_surumu`, kuralların ve gömülü sözlüklerin (`siniflandirma/`, `kart/`, `saklama/`) içeriğinin sha256'sının ilk 12 hanesidir.

### Kural-ozeti (inceleme onayının kurala bağlanması)

`ajan_incelemeli`/`hukukcu_onayli` kuralın `.inceleme.md` notu, **incelenen kuralın parmak izini** taşır; kural onaydan sonra değişirse derleyici hata verir (eski onay yeni metne geçmez). Nota tam bir satır yazılır:

```
Kural-ozeti: <64 haneli küçük harfli onaltılık sha256>
```

**Hesaplama (kesin tarif).** `k` = kural nesnesi, ama (1) üst düzey `durum` ve `kart` alanları ve (2) her dayanaktaki (`istisnalar[].dayanak` dahil) `metin_sha256`, `dogrulama_tarihi`, `dogrulama_kaynagi` alanları çıkarılmış. `sirala(k)` = bütün nesne anahtarlarını özyinelemeli olarak UTF-16 kod birimi sırasına dizer (dizilerin sırası aynen kalır). **Kural-ozeti = sha256(UTF-8(`JSON.stringify(sirala(k))`))**, onaltılık, küçük harf; `JSON.stringify` boşluksuzdur (girinti yok). Durum ve doğrulama alanları özete girmez: `kural-dogrula` parmak izi ve tarihi yenilediğinde ya da durum `ajan_incelemeli` → `hukukcu_onayli` değiştiğinde onay bozulmaz. `kart` da girmez; onun kendi onayı vardır (`Kart-ozeti`, «Kart alanı»). Tetik, yükümlülük, alıntı, `tr_uri`, `tertip`, `resmi_link`, `istisnalar`, parametre, sürüm, başlık, `ilgili`, çelişki notu ve taraması dahil BAŞKA HER değişiklik özeti değiştirir ve incelemenin yenilenmesini gerektirir. YAML'ın yazım biçimi (anahtar sırası, yorum, girinti) özeti etkilemez.

Hesaplamak için: `cd gateway && node scripts/kurallar.mjs --ozet ../kurallar/<alan>/<kimlik>.yaml` (dosya şemaya uymalıdır; yalnız özeti yazdırır). Aynı tarif hata iletisinde de yazılıdır.

Notta ayrıca tam bir `## Karar:` satırı bulunmalıdır (birden çok karar satırı hatadır; eski `duzelt` kararını silin ya da notu baştan yazın) ve değeri `onay` olmalıdır. Yeniden incelemede de karar `## Karar:` satırında değişir: bölüme yazılan «- Karar (bu bölüm): …» maddesi hiçbir şeyi onaylamaz, ama notun son karar maddesi `onay` değilse derleyici notu reddeder.

## Doğrulama hattı (`kural-dogrula`)

Kural yazımından onaya giden hat (spec §5.6). Hepsi **geliştirme anında, elle** çalışır; CI'da çalışmaz. Kaynak sitelere (mevzuat.gov.tr, Resmî Gazete, Bedesten) bu makineden gidilmez.

| Adım | Ne | Çıktı |
|---|---|---|
| 1. Taslak | Kural ajanla yazılır, `durum: taslak`; alıntı resmî metinden **birebir** (≤ 300 karakter); `metin_sha256`, `dogrulama_tarihi`, `dogrulama_kaynagi` `null` | `kurallar/<alan>/<kimlik>.yaml` |
| 2. Kaynak doğrulama | `kural-dogrula` (bu bölüm) alıntıyı ve parametreleri resmî madde metnine karşı sınar | `taslak` → `kaynak_dogrulandi`, parmak izi ve tarih yazılır |
| 3. Bağımsız inceleme | Kuralı yazmamış ayrı bir inceleme ajanı hukukun bütününü tartar (aşağıdaki şablon) | `<kimlik>.inceleme.md` + `ajan_incelemeli` |
| 4. Derleme | `npm run kurallar` (CI: `-- --kontrol`) | `src/uretilen/kurallar.json` |

```
cd gateway
node scripts/kural-dogrula.mjs ../kurallar/kvkk/kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi.yaml     # bir ya da birkaç kural dosyası
node scripts/kural-dogrula.mjs ../kurallar/kvkk                                                              # dizin: altındaki *.yaml (siniflandirma/ ve kart/ hariç)
HUKUK_MCP_TOKEN=… node scripts/kural-dogrula.mjs <yol> --kapi https://<kapı>/mcp                            # yedek kaynak: yayındaki kapı (PowerShell: $env:HUKUK_MCP_TOKEN = "…")
HUKUK_MCP_TOKEN=… node scripts/kural-dogrula.mjs <yol> --kapi https://<kapı>/mcp --taze                     # GÜNCEL kaynak: metin yalnız kapıdan, tohum hiç kullanılmaz (iptal/değişiklik sonrası doğrulama)
node scripts/kural-dogrula.mjs <yol> --yenile [--siki]                                                       # tazelik: parmak izi aynıysa tarihi KANIT tarihine çeker (aşağıya bakın)
```

Çıkış kodu: `0` hepsi tamam · `1` en az bir kural başarısız · `2` kullanım/ortam hatası. `--siki` ile ek olarak: parmak izi **karşılaştırılamayan** kural (aşağıya bakın) ya da `--yenile` ile tarihi bugüne **çekilemeyen** kural da `2` verir; seçeneksiz bu durumlar yalnız bilgi satırıdır (`0`). Bir kapı/CI betiği "hepsi doğrulandı" demeden önce `--siki` kullanmalıdır.

**Kaynaklar (bu sırayla).**
1. **Tohum:** Hugging Face `Deniz1923/turk-hukuku-endeksi` (CC0-1.0), commit `2dc6169aeac1fa82ed39763c928c92f166ce2233`, `mevzuat/maddeler.parquet` (kanun, KHK, CBK maddeleri). Dosya (~9 MB) **ilk çalışmada bir kez** indirilir (tek istek, TLS doğrulamalı), sha256'sı betikteki sabit değerle doğrulanır ve `gateway/.tohum-onbellek/` altına yazılır (git'e girmez). Sonraki çalışmalar ağsızdır. Tohumda yalnız düz sayılı ve harf ekli maddeler (`m5`, `m305-a`) adreslenir; Ek/Geçici madde, yönetmelik, tebliğ ve Kurul kararı yoktur. **Tohum donuk bir görüntüdür** (görüntü tarihi `2026-12-15`, `TOHUM.goruntuTarihi`): o günden sonraki mevzuat değişikliklerini (iptal, yeni düzenleme) içermez, **güncel mevzuatı doğrulamaz**. Bu yüzden tohumdan yapılan doğrulama yalnız "alıntı bu görüntüde birebir var" der (aşağıdaki «Kanıt tarihi»).
2. **Kapı (`--kapi`):** Tohumda olmayan (ya da aynı adrese farklı metinler düştüğü için belirsiz olan) maddeler için yayındaki kapının `mevzuat_getir` / `kurum_karari_getir` aracı. Anahtar **yalnız `HUKUK_MCP_TOKEN` ortam değişkeninden** okunur ve yalnız `Authorization: Bearer` başlığına yazılır; komut satırı seçeneği YOKTUR (yazılırsa betik reddeder). Adres `https:` olmalı ve sorgu/kullanıcı bilgisi taşımamalıdır. Çağrılar arasında en az 3,5 sn beklenir, bir çalışmada en çok 50 çağrı yapılır (kapı sonucu çalışma boyunca madde başına hatırlanır; tüm kataloğu tek seferde değil alan dizinlerine bölerek koşun, ör. `../kurallar/kvkk`). Kapının canlıda olması gerekir. `--kapi` tek başına YEDEKtir (tohumda bulunan madde yine tohumdan okunur); **`--taze` ile kapı tek kaynak olur** (aşağıya bakın).

**Hangi dayanaklar.** Kuralın `dayanaklar[]` kayıtları VE `istisnalar[].dayanak` kayıtları aynı denetimlerden geçer ve aynı biçimde damgalanır (derleyici taslak olmayan kuralda istisna dayanağının da damgalı olmasını şart koşar); hata ve bilgi satırları `dayanaklar[0]` / `istisnalar[0].dayanak` diye etiketlenir. Parametre değerleri yalnız `dayanaklar[]` alıntılarında aranır: istisnanın alıntısındaki sayı yükümlülüğün parametresini doğrulamaz.

**Her dayanak için denetimler.** `tr_uri` ayrıştırılır; madde metni ve alıntı `normalMetin` ile (`src/arsiv/normal.ts`) normalleştirilir; alıntı madde metninde **belirteç dizisi** olarak aranır (kelime ortasından kesik alıntı eşleşmez; en az 4 belirteç). Adres fıkra içeriyorsa (`…/m9/f5`) alıntı **o fıkrada** aranır: yanlış fıkra atfı `alinti_baska_fikrada` olur. Numaralı fıkrası olmayan eski metinlerde fıkra daraltılamaz, madde düzeyinde aranır. Bent düzeyi (`/b-a`) fıkra içinde aranır, ayrıca daraltılmaz.
**Parametreler.** Her `parametreler[].deger` alıntılardan **birinde** (birleştirilmeden) geçmelidir. Sayı rakamla ya da 1–100 arası yazıyla geçebilir (`5` ↔ `beş`, `25` ↔ `yirmi beş`). Başka bir sayının parçası sayılmaz: `yirmi beş` 5'in, `2/3/2024` 2'nin, `1,5` 5'in, `5 inci maddede` 5'in kanıtı değildir; `bir` yalnız ardından ölçü sözcüğü (gün, ay, yıl, iş ...) geliyorsa 1'in kanıtıdır. Süre/eşik olmayan rakamlar sayılmaz: fıkra/bent işaretleri ve **cümle ortasındaki `(N)` göndermeleri** (`aşağıdaki (5) numaralı bentte`, `Ekli (1) sayılı listede`); `(N)` yalnız doğrudan bir Türkçe sayı sözcüğünü izliyorsa niceliktir (`beş (5) iş günü`, `yüz yirmi (120) gün`). Sözcükle yazılmış tarihler (`5 NİSAN 2024`, `5. Nisan`; büyük/küçük harf ve İ/I duyarsız) ve madde göndermeleri (`5 inci maddede`, `5/A`) sayılmaz. Rakamın ardından çarpan sözcük (`5 bin`, `5 milyon`, `5 yüz`) ya da `buçuk` geliyorsa o rakam 5'in kanıtı değildir (`beş buçuk` de 5'in değil); çarpanlı değer için `"5 milyon"` gibi dizge kullanın. Rakam içeren dizge değerler (`"5 iş günü"`) uçlarında sözcük sınırıyla aranır (`5 kat`, `5 katılımcı`da bulunmaz) ve `beş (5) iş günü` alıntısında doğrulanır. Metin değerleri belirteç dizisi olarak aranır. **Mantıksal (`true/false`) değerler metinde aranamaz:** atlanır ve `bilgi` satırı yazılır; bunları 3. adımdaki inceleme ajanı sınar. Süre/eşik için sayısal değer + `birim` kullanın (`deger: 5, birim: is_gunu`).
**Yazma.** Hepsi geçerse her dayanağa `metin_sha256`, `dogrulama_tarihi` (KANIT tarihi, aşağıya bakın), `dogrulama_kaynagi` yazılır ve `durum: taslak` ise `kaynak_dogrulandi` olur. **Hepsi ya da hiçbiri:** bir dayanak ya da parametre bile başarısızsa dosyaya dokunulmaz. Yazım yüzeyseldir (yorumlar, sıra, girinti, CRLF, BOM aynen kalır) ve yalnız argümanda verilen dosya yazılır.
**`metin_sha256` ne demek.** `sha256(UTF-8(normalMetin(madde metninin tamamı)))` (fıkra değil madde; metin `MADDE N` satırından başlar, üstündeki kenar başlığı ve sonunda kalan bölüm başlığı girmez). Kaynak nöbeti (`docs/uyum-bakim.md` §4) canlı metni her hafta bu izle karşılaştırır. Parmak izi **kaynağın metnine** bağlıdır: aynı madde tohumdan ve kapıdan biraz farklı gelebilir (başlık, değişiklik notları); bu yüzden `dogrulama_kaynagi` birlikte saklanır. `normalMetin` kuralı değişirse bütün parmak izleri değişir (yeniden doğrulama gerekir).
**`taslak` olmayan kurallar** (`kaynak_dogrulandi`, `ajan_incelemeli`, `hukukcu_onayli`) **salt okunur** sınanır: parmak izi aynıysa "değişmedi" (tohumla karşılaştırıldıysa satır görüntü tarihini ve güncel mevzuatı doğrulamadığını söyler), değilse `metin_parmak_izi_farkli` hatası. Parmak izi yalnız kayıtlı `dogrulama_kaynagi` ile **şimdi kullanılan kaynak aynıysa** karşılaştırılır (tohum ↔ tohum; `bedesten`/`mevzuat_gov`/`kvkk` kayıtlı kural için `--kapi` verilirse metin önce kapıdan istenir). Kaynak farklıysa sahte "farklı" hatası verilmez: sonuç **"PARMAK İZİ KARŞILAŞTIRILMADI"**, bilgi satırı `kaynak_farkli_parmak_izi_karsilastirilmadi`, çıkış `0` (`--siki` ile `2`). Madde metni tohumda başka bir maddenin başlığıyla birlikte sızmışsa (`MADDE 7[10] –`, `Mükerrer Madde 115 –`, `Ek Madde 1 ‒`, `Madde 5 /A –` ...) metin ikinci başlıkta kesilir; parmak izi kesilmiş metinden hesaplanır. Tiresiz çıplak satırlar (`Geçici Madde 3`) başlık sayılmaz. İncelenmiş bir kuralın izi sessizce yenilenmez; metin gerçekten değiştiyse kuralı elle `taslak`a çekin, `kural-dogrula`yı yeniden çalıştırın ve incelemeyi tazeleyin.

**Kanıt tarihi (`dogrulama_tarihi` neyi söyler).** `dogrulama_tarihi`, doğrulamanın dayandığı **kaynağın tazelik gününü aşamaz**: canlı kaynakta (kapı: `bedesten`, `mevzuat_gov`, `kvkk`) bugündür (İstanbul günü); tohumda (`arsiv_tohum`) tohum görüntü tarihidir (`2026-12-15`), bugün değil. Terfi ve `--yenile` bu kuralı uygular ve çıktıda `bilgi tohum_sinirli` satırıyla söyler. Amaç: 180 günlük bayatlık sinyali (`bayat_kural:<kimlik>` uyarısı) güncel metni hiç görmemiş bir doğrulama tarafından sessizce silinmesin. Derleyici aynı kuralı elle yazılmış tarihler için de uygular: `arsiv_tohum` kaydının tarihi görüntü gününden yeniyse derleme durur. Mevcut kayıtların hepsi `2026-12-15` tarihlidir ve 2027-06-13'e kadar tazedir (bakım takvimi: `docs/uyum-bakim.md`).

**`--taze` (güncel kaynak).** `--kapi` ister (yoksa kullanım hatası). Madde metni **yalnız kapıdan** istenir; tohum ne ilk ne yedek kaynaktır (yüklenmez de), kapı yanıt vermezse dayanak başarısız olur, sessizce tohuma düşülmez. Canlı kaynak düşükken kapının **arşivden** sunduğu kopya da (`bayat_veri`) güncel metin sayılmaz: `kapi_arsiv_kopyasi` ile reddedilir, sonra yeniden deneyin. Taslak terfisinde kaynak kapı (`bedesten` / `mevzuat_gov` / `kvkk`), tarih bugündür. İptal ya da değişiklik sonrası doğrulama (örn. `docs/uyum-bakim.md` §1) ve tohum-kayıtlı kuralları canlı kaynağa taşımak için tek yoldur. Kapıda bir kanun/KHK/CBK maddesi `mevzuat_getir`, bir Kurul kararı `kurum_karari_getir` ile okunur; başka türler (AYM, Resmî Gazete) kapıdan doğrulanamaz (`kapi_tur_desteklenmiyor`).

**`--yenile` (tazelik).** Yalnız `taslak` olmayan kurallar; taslak normal terfi yolundan gider. Her dayanak, kayıtlı kaynakla **aynı** kaynaktan sınanır:
- parmak izi **aynıysa** ve kayıtlı tarih kanıt tarihinden eskiyse yalnız `dogrulama_tarihi` kanıt tarihine çekilir (`YENİLENDİ`); durum, parmak izi, kaynak ve içerik değişmez (tarih `Kural-ozeti`'ne girmez: verilmiş inceleme geçerli kalır). Tohum-kayıtlı kuralda kanıt tarihi tohum görüntü tarihidir: **`--yenile` tohumla tarihi bugüne çekemez**; kayıtlı tarih zaten o günse dokunulmaz ve kural "tazelenemedi" sayılır (özet satırı; `--siki` ile çıkış `2`). Tohumla `--yenile` bu yüzden yalnız "kayıtlı metin, tohum görüntüsüyle hâlâ tutarlı" der, güncel mevzuatı doğrulamaz;
- parmak izi **farklıysa** kural başarısızdır ve dosyaya dokunulmaz (incelenmiş kuralın izi sessizce yenilenmez: önce kaynak farkı bir insanca incelenir);
- bir dayanak kayıtlı kaynaktan **farklı** kaynaktan karşılaştırılıyorsa parmak izleri karşılaştırılamaz: kuralın tamamı atlanır (`bilgi yenileme_atlandi`, kısmi yenileme yok), TEK istisna **`--yenile --taze`**: alıntı ve parametreler güncel kapı metninde doğrulanmışsa o dayanağın kaydı (`metin_sha256` + `dogrulama_kaynagi` + `dogrulama_tarihi`) kapıya **taşınır** (`bilgi kaynak_tasindi: arsiv_tohum → bedesten`). Bu geçişte maddenin alıntı dışı kısmındaki değişiklikler karşılaştırılamaz (parmak izleri farklı kaynaklardandır); taban bu andan sonra canlı kaynaktır ve sonraki `--yenile --taze` turları aynı kaynaktan parmak izini karşılaştırır. Alıntı güncel metinde yoksa (iptal, değişiklik) kural başarısız olur ve dosya değişmez. **Taşıma yalnız tohumdan canlı kaynağadır.** Kayıt bir canlı kaynaktan geldiyse ve metin bu kez başka bir canlı kaynaktan geliyorsa (`mevzuat_gov` ↔ `bedesten`; kapı metni yedekten aldığında olur) kural atlanır, dosya değişmez ve `--siki` çıkışı `2` yapar: karşılaştırmadan taşımak, arada yapılmış bir değişikliği gizlerdi.

**Konsola yalnız kural kimliği ve sebep kodu yazılır** (alıntı metni, `tr_uri`, anahtar ve kaynak iletileri asla):

| Sebep kodu | Anlamı |
|---|---|
| `yaml_gecersiz`, `kural_bicimi_gecersiz` | Dosya okunamadı ya da zorunlu alan yok (`npm run kurallar` şema hatalarını ayrıntılı gösterir) |
| `tr_uri_gecersiz` | `tr_uri` kanonik biçimde değil |
| `onekli_madde_desteklenmiyor` | Adres ek, geçici, muvakkat ya da mükerrer maddenindir (`/ek-m4`); bu araç yalnız düz maddeyi sınar |
| `alinti_bos`, `alinti_300_asiyor`, `alinti_cok_kisa` | Alıntı boş, 300 karakterden uzun ya da 4 belirtecten kısa |
| `tohumda_yok_kapi_yok` | Madde tohumda yok ve `--kapi` verilmedi |
| `tohum_belirsiz_kapi_yok` | Aynı adrese farklı metinli kayıtlar düşüyor (birini seçmek yerine bildirilir) ve `--kapi` verilmedi |
| `fikra_bulunamadi`, `alinti_baska_fikrada` | Maddede numaralı fıkralar var ama istenen yok; alıntı başka fıkrada |
| `alinti_bulunamadi`, `madde_metni_bos` | Alıntı madde metninde birebir yok; madde metni boş |
| `parametreler[i]: parametre_alintida_yok`, `parametre_degeri_gecersiz` | Değer alıntıda geçmiyor; değer sayı/metin değil ya da negatif/boş |
| `dayanaklar[i]: metin_parmak_izi_farkli` | Taslak olmayan kuralda kayıtlı parmak izi güncel metinle uyuşmuyor (`BAŞARISIZ (dosya değişmedi)`; taslak kuralda başarısızlık `(taslak kalır)` der) |
| `madde_eslesmedi` | Kapıdan dönen metnin ilk madde başlığı istenen madde değil (başka maddenin metni; taslak kalır) |
| `dosya_okunamadi`, `dosya_yazilamadi` | Tek bir kural dosyası okunamadı/yazılamadı (yol yazılmaz); öbür kurallar sınanmaya devam eder |
| `kapi_*` | `kapi_yetkisiz`, `kapi_baglanti_hatasi`, `kapi_cagri_siniri` (50 doldu), `kapi_kaynak_erisilemedi`, `kapi_sonuc_yok`, `kapi_eslesme_belirsiz`, `kapi_metin_kesik`, `kapi_belge_yok`, `kapi_kaynak_belirsiz`, `kapi_arsiv_kopyasi` (canlı kaynak düşük, kapı arşiv kopyası sundu), `kapi_mulga_mevzuat` (dayanağın mevzuatı yürürlükten kalkmış: kapı kaldırılmış metni verdi; kural gözden geçirilmeli), `kapi_arac_hatasi`, `kapi_tur_desteklenmiyor`; `madde_yok` (kanunun tamamı değil, madde adreslenmeli) |
| `yama_*` | Dosya güvenle yamalanamadı (yazılmadı) |
| `bilgi dayanaklar[i]: fikra_daraltilamadi` | Bilgi (hata değil): adres `/fN` içeriyor ama madde numaralı fıkra taşımıyor; alıntı madde düzeyinde arandı |
| `bilgi dayanaklar[i]: kaynak_farkli_parmak_izi_karsilastirilmadi` | Bilgi: kayıtlı kaynak ≠ şimdiki kaynak, parmak izi karşılaştırılmadı (`--siki` ile çıkış `2`) |
| `bilgi tohum_sinirli` | Bilgi: kanıt kaynağı tohum (görüntü tarihi `2026-12-15`); güncel mevzuatı doğrulamaz, `dogrulama_tarihi` bugüne çekilemez (güncel kaynak: `--kapi <url> --taze`; `--yenile --siki` ile çıkış `2`) |
| `bilgi yenileme_atlandi` | Bilgi: `--yenile` kuralı atladı, çünkü bir dayanak kayıtlı kaynaktan farklı kaynaktan okundu. Kayıt tohumdansa taşıma yalnız `--taze` ile yapılır. `yenileme_atlandi: canlı kaynak değişti (<eski> → <yeni>); …` satırı, metnin başka bir canlı kaynaktan geldiğini söyler: kayıt kendiliğinden taşınmaz, maddenin metni elle karşılaştırılır (`docs/uyum-bakim.md` §2) |
| `bilgi dayanaklar[i]: kaynak_tasindi` | Bilgi: `--yenile --taze` dayanağın kaydını tohumdan kapıya taşıdı (alıntı güncel metinde doğrulandı; parmak izi karşılaştırılamadı) |

### Bağımsız inceleme notu şablonu (`<kimlik>.inceleme.md`)

`kaynak_dogrulandi` olan her kural, kuralı yazmayan bir inceleme ajanına gider. İnceleme yalnız alıntıyı değil hukukun bütününü tartar (spec §5.6, adım 3). Not kuralın yanında durur; derleyici `ajan_incelemeli`/`hukukcu_onayli` için bu dosyayı, tam bir `## Karar: onay` satırını ve kuralın bugünkü `Kural-ozeti` satırını arar (`onay`ın yanında `duzelt` ve `ret` de geçerli kararlardır; yalnız `onay` kuralı `ajan_incelemeli` yapar). Şablonu kopyalayın, **`Kural-ozeti:` satırına `node scripts/kurallar.mjs --ozet <kural.yaml>` çıktısını yazın ve `## Karar:` satırını doldurun** (şablondaki `<…>` yer tutucusu kalırsa derleyici onay saymaz). **Notta HTML olamaz:** herhangi bir yerde `<!--` ya da satır başında etiket varsa derleyici notu satır numarasıyla reddeder. Onay satırları satır başında ve kod bloğunun dışında durur; liste maddesindeki kod bloğunun bütün satırları çiti kadar girintilenir. İkinci bir karar satırı, üç boşluğa kadar girintili ya da kod bloğunda olsa da, hatadır; eski bir `duzelt` bırakmayın. Kural `kart` taşıyorsa son iki satırı da doldurun (`--kart-ozet` çıktısı); taşımıyorsa silin. `duzelt` sonrası kural değişince yeni inceleme notu yazılır (eski `## Karar:` satırı silinir, özet güncellenir).

```markdown
# İnceleme: <kural kimliği>

- İnceleyen: <model adı ve sürümü> (<YYYY-AA-GG>); kuralı yazan: <ajan/model> (inceleyen, kuralı yazandan bağımsızdır)
- Bakılan kaynaklar: <tr_uri ve künye listesi; her biri için link ve erişim tarihi>

Kural-ozeti: <node scripts/kurallar.mjs --ozet <kural.yaml> çıktısı: 64 haneli sha256>

## Tetik ve istisnalar
Kural hangi durumlarda geçerli, istisnaları var mı (örn. KVKK m.28 istisnaları, açık rıza aranmayan hâller)? Tetik bunları doğru dışarıda bırakıyor mu?

## Özet ve parametreler
`yukumluluk` metni alıntıyı doğru özetliyor mu? Süre/eşik değerleri yürürlükteki metinle aynı mı? (`kural-dogrula` yalnız değerin alıntıda geçtiğini sınar; mantıksal parametreleri ve `birim`i bu bölüm sınar.)

## Normlar hiyerarşisi
Kanunun yanında yönetmelik, tebliğ ve Kurul kararı aynı konuyu farklı düzenliyor mu; hangisi uygulanır?

## İçtihat ve Kurul kararları
Bedesten (Yargıtay, Danıştay), AYM ve KVKK Kurul kararlarından lehe ve aleyhe yorum: künye + `tr_uri`. Bulunanlar kuralın `celiski_notu` alanına yazılır ve `celiski_taramasi: yapildi` olur. **`kismi`:** çelişki taraması yalnız ikincil kaynaklardan (şerhler, makaleler, mevzuat metni) yapıldı; canlı Kurul kararı ve içtihat taraması bekliyor. `ajan_incelemeli`/`hukukcu_onayli` `yapildi` YA DA `kismi` ile geçerlidir; `celiski_notu` ikisiyle de yazılabilir. Yanıt her yükümlülükte durumu düz cümleyle söyler (`inceleme_notu`: "ajan incelemeli; hukukçu onaylı değil; çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı"), `celiski_taramasi_kismi` uyarısı ve notu kısmi kuralları adıyla sayar; kısmi tarama hiçbir yerde tam tarama gibi görünmez. Bakılmadıysa `yapilmadi` kalır ve burada "bakılmadı" yazılır.

## Doktrin
Yerleşik öğreti görüşü ya da tartışma: yalnız künye, kısa özet ve link (telifli metin kopyalanmaz). DergiPark `izin_bekliyor` olduğu sürece yalnız kamuya açık sayfalar tek tek açılır; toplu erişim yok.

## Karar: <onay | duzelt | ret>
<Gerekçe. `duzelt` ise gerekçeli değişiklik önerisi; `ret` ise neden.>

## Kart: <onay | duzelt | ret>
Kart-ozeti: <node scripts/kurallar.mjs --kart-ozet <kural.yaml> çıktısı: 64 haneli sha256>
```
