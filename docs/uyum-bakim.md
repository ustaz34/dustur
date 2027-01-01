# Uyum kataloğu bakım takvimi ve runbook

Durum tarihi: 2026-12-28. Bu belge, `kurallar/` kataloğunun **zamana bağlı bakım işlerini** toplar: tarihleri belli olanlar (Anayasa Mahkemesi iptal kararının yürürlüğe girmesi, 180 günlük tazelik süresi) ve açık duran kalemler. Kural biçimi, durumlar ve doğrulama hattı `kurallar/README.md`'dedir; burada tekrarlanmaz. `hesapla` aracının süre dosyalarına (`sureler/`) ait üç bakım işi de takvimdedir; o dosyaların biçimi ve incelemesi `sureler/README.md`'dedir.

Kurallar **hukukçu onaylı değildir ve hukukçu onayı öngörülmemektedir**; en üst durum `ajan_incelemeli`'dir. Bu belgedeki hiçbir adım `hukukcu_onayli` üretmez. Bir kuralın metnini değiştirirken resmî metne (Resmî Gazete, mevzuat.gov.tr, Anayasa Mahkemesi karar metni) bakılır; bu belge hukuki sonuç söylemez, yalnız süreci anlatır.

## Takvim

| Tarih | Olay | Ne yapılır |
|---|---|---|
| **2027-03-02** | AYM E.2024/187, K.2026/42 iptal kararı yürürlüğe girer (gün, iki kanunun resmî birleştirilmiş metninde yazılıdır: 6502 dipnot 14, 6563 dipnot 2). İki e-ticaret kuralını etkiler. | [§1](#1-aym-e2024187-k202642-iptal-kararı-yürürlüğe-giriyor). Hazırlık **şubat 2027'de**, yayın yürürlük gününde. |
| **2027-06-13** | Mevcut doğrulamaların **son bayat olmayan günü** (hepsinin `dogrulama_tarihi` 2026-12-15, yani tohum görüntüsünün günü; kural `+180` gün bayat değil, `+181` bayat). | Yenileme turunu bu tarihten önce bitirin; tur canlı kapı ve kapının verebildiği **madde metni** ister (§2). |
| **2027-06-14** | Yenilenmemiş her kural `bayat` sayılır ve yanıtta bayat uyarısıyla gelir. Bugünkü 65 taslak olmayan kuralın hepsi aynı gün bayatlar. | §2. |
| **2027-06-13** | Süre dosyalarının 180 günlük doğrulama süresi de bu gün dolar. Uyum kuralı uyarıyla dönmeyi sürdürür, `hesapla` ise ertesi gün hiçbir süre için tarih vermez (`kural_bayat`). `npm run sureler -- --hepsi` son 45 günde kalan günü yazar. CI yalnız push ve pull request'te koşar: o gün kendiliğinden kırmızıya dönmez, bu adım o günden sonraki ilk push'ta düşer. | Bu günden önce, şu sırayla: (1) sabit kanun metnini (tohum) yenileyin: `gateway/scripts/kural-dogrula/tohum.mjs` içindeki `TOHUM` ile `gateway/src/arsiv/ice-aktarma/mevzuat-tohum.ts` içindeki `TOHUMLAR.deniz1923` aynı değişiklikte güncellenir, yeni dosyayı `kural-dogrula`nın ilk koşusu indirir; (2) `node scripts/sureler-dogrula.mjs --yaz` ile süre dosyalarını doğrulayın; (3) ilk yedi sürenin bağlı olduğu uyum kurallarını yenileyin (§2); (4) `npm run sureler` ve `npm run sureler -- --hepsi`, sonra yayın. Doğrulama öne alınamaz: derleyici, sabit metnin gününden yeni bir doğrulama gününü ve kapıdan yapılmış doğrulamayı bu dosyalarda reddeder. |
| Yılda bir, en geç yıl sonunda | Dini bayram listesi (`sureler/ortak/tatil-gunleri.yaml`). Bugün 2022–2028 girilidir; hesap listede olmayan bir yılın gününe bakmak zorundaysa `hesapla` tarih vermez. | İçinde bulunulan ve izleyen yıl her zaman girili olmalıdır: sıradaki yıl 2029'dur ve en geç 2027'nin sonunda girilir; girilmezse `npm run sureler -- --hepsi` adımı 1 Ocak 2028'den sonraki ilk push'ta CI'da düşer (CI kendiliğinden koşmaz). Bir ajan Diyanet takviminden yazar, ikincisi aynı kaynaktan bağımsız okur (`sureler/README.md`, «Dini bayram günleri»). İçerik değiştiği için dosyanın incelemesi ve kullanıcı onayı yenilenir. |
| Sürekli | `hesapla` yanıtında `metin_eski_olabilir`: dayanak maddelerden birine 14 gündür bakılmamıştır (ne arşivdeki metni ne nöbetin son okuması (§4) daha yenidir) ya da nöbetin satırı o an okunamamıştır; hangisi olduğunu yanıtın notu söyler. Tarih verilir. | Nöbet maddeyi okuyunca ya da kanun arşivde yenilenince kalkar. Haftalık okuma sürerken çıkıyorsa nöbet o kanunu okuyamıyordur: §4. Not «bakılamadı» diyorsa ve sürüyorsa D1 satırı bozuktur; ilk gece okumasında yeniden yazılır. |
| Sürekli | `hesapla` yanıtında `madde_degismis`: maddenin arşivdeki metni ya da haftalık okumada kaynaktaki metni (§4), sürenin yazıldığı metinden farklıdır. O maddeye dayanan sürelerde tarih verilmez. | Yanıtın `ne_yapmali` alanı maddeyi adıyla yazar; fark kaynaktaysa farklı okunduğu günü ve kuralın metniyle en son görüldüğü günü de yazar. Kaynak metni bozuk vermiş de olabilir: araç gerçek değişiklikle bozuk metni ayırmaya çalışmaz. `mevzuat_getir` ile okuyup süre dosyasıyla karşılaştırın. Fark yalnız biçimde de olabilir; araç, parmak izi yenilenene kadar yine tarih vermez. Sonraki adımlar: `sureler/README.md`, «Madde metni değiştiyse». Madde bir uyum kuralının da dayanağıysa kural §1'deki gibi güncellenir. |
| **Ayda bir** | Kaynak nöbetinin satırı: işaretli kural var mı, biçim değişikliği sayılan okuma olmuş mu? | [§4](#4-kaynak-nöbeti). |
| Sürekli | 5651 m.9 iptali (≈ 2024-10-10'da yürürlükte): iptal sonrası içtihat ve yeni düzenleme izleme. | §3. |
| Sürekli | 8 `taslak` kural kaynak bekliyor. | §3. |

## 1. AYM E.2024/187, K.2026/42: iptal kararı yürürlüğe giriyor

**Etkilenen kurallar** (ikisinin de metni 28/12/2026'da kesin günle yenilendi ve yeniden incelendi; `celiski_taramasi: kismi`, `celiski_notu` dolu):

| Kural | Dayanak | Karar |
|---|---|---|
| `e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet` (`kurallar/e_ticaret/`) | 6563 sayılı Kanun m.9/1 (kuralın öbür dayanakları m.9/2–3'te iptal dipnotu yoktur) | m.9/1'in «tüketici sözleşmeleri» yönünden iptali (Kanunun resmî metni, dipnot 2); yürürlük 2027-03-02. |
| `e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk` (`kurallar/e_ticaret/`) | 6502 sayılı Kanun m.48/6-(d) | «…ile 11 inci…» ibaresinin iptali (Kanunun resmî metni, dipnot 14; dipnot «…ve 15 inci…» kısmını anmaz); yürürlük 2027-03-02. |

Kuralların `celiski_notu` alanı bu iptali bugün zaten bildirir. Kararın numarası, iptal ettiği ibare ve fıkra ile yürürlük günü, iki kanunun 28/12/2026'da okunan **resmî birleştirilmiş metinlerinden** (6502 dipnot 14, 6563 dipnot 2) gelir. Karar metni resmî kaynaktan okunmadı; m.48/6-(d)'nin iptalden sonra nasıl okunacağını dipnot yazmaz. Bedesten'de içtihat taraması yapılmadı.

**Önkoşul: kapı madde metnini verebilmeli.** Aşağıdaki 2. ve 4. adım kanun maddesinin güncel metnini kapıdan okur. Bu metin Bedesten'in metin servisinden gelir (yedeği `mevzuat_gov` 23 Aralık 2026'da açıldı); 6698 m.9 canlıda okundu (2026-12-22). Hazırlığa başlamadan önce `docs/kurulum.md` §A.9'un 8. maddesindeki tek kural denemesini yapın; `kapi_kaynak_erisilemedi` alıyorsanız (arşiv kuruluysa ve kanun oradaysa aynı durum `kapi_arsiv_kopyasi` diye görünür) önce o sorunu çözün.

**Adımlar** (hazırlığı şubat 2027'de başlatın; değişiklik hazır olsun, **yürürlük gününde** yayınlansın):

1. **Resmî metni okuyun.** AYM karar metnini (`aym_getir`, adres `tr://aym/norm/2024-187`) ve Resmî Gazete'de yayımlanan hâlini okuyun; iptal edilen hükmün **tam kapsamını** ve yürürlük tarihini not edin. Kaynak sitelere bu makineden gidilmez: metin kapıdan (`aym_getir`, `mevzuat_getir`) okunur.
2. **Yeni düzenleme var mı bakın.** İptal yürürlüğe girmeden yasama yeni bir düzenleme yapmış olabilir (6563 m.9, 6502 m.48). `mevzuat_getir` ile iki kanunun güncel metnine bakın; değişiklik varsa ilgili kuralın dayanak alıntıları ve parametreleri buna göre belirlenir.
3. **Kural dosyalarını güncelleyin** (`kurallar/e_ticaret/<kimlik>.yaml`):
   - `yukumluluk`, `tetik`, `parametreler` ve `dayanaklar[].alinti` yürürlükteki metne göre yeniden yazılır; alıntılar resmî metinden **birebir** ve ≤ 300 karakterdir. İptal edilen hüküm ya da ibare artık yükümlülük olarak gösterilmez; bir hüküm kısmen ayakta kalıyorsa yalnız ayakta kalan kısım yazılır.
   - `celiski_notu`: iptalin yürürlüğe girdiği yazılır, gün ise «yürürlük 2/3/2027» biçiminde kalır (`uyum_kontrol` özet satırdaki günü bu sözden okur); `tr_uri` listesi korunur; yeni bir düzenleme varsa eklenir. Güncel bir çelişki kalmadıysa `celiski_notu: null` olabilir (`celiski_taramasi` `yapilmadi` değilse; alan kuralları `kurallar/README.md`'dedir).
   - `surum` bir artırılır.
   - Bir kuralın bütün dayanağı ortadan kalkıyorsa kural katalogdan çıkarılır; başka kuralların `ilgili` listesinde adı geçiyorsa oradan da kaldırılır (derleyici var olmayan kimliği reddeder).
4. **Doğrulama hattını yeniden işletin.** Kuralın içeriği (alıntı, yükümlülük, tetik) değiştiği için eski `.inceleme.md` onayı artık geçerli değildir: `Kural-ozeti` kuralın bugünkü özetiyle eşleşmezse derleyici `ajan_incelemeli`'yi reddeder. Önce kuralı elle `durum: taslak` yapın (`kural-dogrula` taslak olmayan kuralı terfi ettirmez, yalnız salt okunur sınar). Sıra, `kurallar/README.md`'deki «Doğrulama hattı» ile aynıdır:
   ```sh
   cd gateway
   node scripts/kural-dogrula.mjs ../kurallar/e_ticaret/<kimlik>.yaml --kapi https://<kapı>/mcp --taze   # HUKUK_MCP_TOKEN ortam değişkeniyle; taslak → kaynak_dogrulandi
   ```
   **`--taze` şarttır.** Tohum (2026-12-15 tarihli sabit commit) iptal **öncesi** metindir ve `--kapi` tek başına yalnız yedektir: madde tohumda bulunduğu için eski metin doğrulanır. `--taze` metni yalnız kapıdan alır; kapı yanıt vermezse ya da arşiv kopyası sunarsa (`kapi_arsiv_kopyasi`) kural başarısız olur ve taslak kalır. Başarı yalnız «alıntı ve parametreler kapının bugün döndürdüğü metinde var» demektir; o metne iptalin **işlenip işlenmediğini** söylemez, bunu 1. ve 2. adımda okuyarak siz denetlersiniz. Ardından kuralı yazmayan bağımsız bir inceleme ajanı `.inceleme.md` notunu yeniler; `Kural-ozeti` satırı şu komutla hesaplanır:
   ```sh
   node scripts/kurallar.mjs --ozet ../kurallar/e_ticaret/<kimlik>.yaml
   ```
   Durum `ajan_incelemeli`'ye ancak bundan sonra çıkarılır. Geçiş sürecinde `taslak` olan kural **yükümlülük olarak dönmez**; bu yüzden bütün hattı yayın gününden önce, ayrı bir dalda tamamlayın.
5. **Katalogu derleyin ve sınayın:**
   ```sh
   cd gateway
   npm run kurallar              # kurallar/**/*.yaml → src/uretilen/kurallar.json
   npm run kurallar -- --kontrol # üretilen dosya güncel mi (CI)
   npm test
   ```
   Gerçek katalogdaki kurallara bağlı testler (`gateway/test/uyum/kabul.test.ts` gibi) kural içeriği değişince güncellenmelidir.
6. **Yayınlayın** (`docs/kurulum.md`, §A.6'daki deploy) ve `uyum_kontrol` ile bir pazaryeri profilinde iki kuralın yeni halini kontrol edin.

## 2. 180 günlük tazelik (2027-06-14) ve yenileme

Bir kuralın **herhangi bir dayanağı** (istisna dayanakları dâhil) 180 günden eski bir `dogrulama_tarihi` taşıyorsa kural `bayat` sayılır; yanıtta bayat uyarısıyla gelir ve veri yeri kurallarında ayrıca bildirilir (`gateway/src/uyum/motor.ts`, `DOGRULAMA_TAZELIK_GUN`). Bugün tüm doğrulamalar 2026-12-15 tarihlidir:

| Gün | Durum |
|---|---|
| 2027-06-13 (`+180`) | bayat değil |
| **2027-06-14 (`+181`)** | **bayat** |

**Tohum bu tarihi uzatamaz.** Mevcut kayıtların hepsi tohumdan (`arsiv_tohum`, görüntü tarihi 2026-12-15) doğrulanmıştır. Tohum donuk olduğundan parmak izi onunla her zaman aynı çıkar; bu, mevzuatın değişmediğini **göstermez**. `kural-dogrula` bu yüzden tohumla `dogrulama_tarihi`'ni en çok 2026-12-15'e çeker, bugüne çekmez (`bilgi tohum_sinirli`); derleyici de tohum kaydında daha yeni bir tarihi reddeder. 2026-12-15'ten sonra çıkan değişiklikler ilk yenileme turuna kadar denetlenmemiş sayılır.

**Yenileme (tazelik turu) canlı kapı ve madde metni ister.** 65 kuralın bütün dayanakları kanun maddesidir: kapı canlı olsa da madde metnini veremiyorsa (§1'deki önkoşul) her kural `kapi_kaynak_erisilemedi` ile (arşiv kuruluysa ve kanun oradaysa `kapi_arsiv_kopyasi` ile) başarısız olur, dosyalar ve tarihler değişmez. Tura başlamadan önce aynı tek kural denemesini yapın. Turun amacı, alıntıların **güncel** metinde hâlâ geçerli olduğunu doğrulayıp tarihi bugüne çekmektir; yeni bir hukuki inceleme değildir. Parmak izi (`metin_sha256`), tarih ve doğrulama kaynağı `Kural-ozeti`'ne **dâhil değildir**; bu yüzden yenileme mevcut `.inceleme.md` onaylarını bozmaz.

```sh
cd gateway
# HUKUK_MCP_TOKEN ortam değişkeni gerekir (PowerShell: $env:HUKUK_MCP_TOKEN = "…"). Çalışma başına en çok 50 kapı çağrısı: alan alan koşun.
for alan in bankacilik e_ticaret internet kamu kvkk odeme ticari_ileti; do
  node scripts/kural-dogrula.mjs ../kurallar/$alan --yenile --kapi https://<kapı>/mcp --taze --siki
done
npm run kurallar              # üretilen paketi yenile
npm run kurallar -- --kontrol
npm test
```

Kurallar:

- **İlk tur (tohum → kapı).** Parmak izleri farklı kaynaklardan olduğu için karşılaştırılamaz. Alıntı ve parametreler güncel metinde bulunursa kayıt kapıya taşınır (`bilgi kaynak_tasindi`) ve tarih bugün olur. **Maddenin alıntı dışındaki değişiklikleri (yeni fıkra, istisna, iptal şerhi) bu turda yakalanmaz:** taşınan her dayanağın madde metnini `mevzuat_getir` ile okuyup kuralla karşılaştırın; fark varsa kuralı §1'deki gibi güncelleyin.
- **Sonraki turlar (kapı ↔ kapı).** Parmak izi aynıysa yalnız `dogrulama_tarihi` bugüne çekilir. **Farklıysa** (`metin_parmak_izi_farkli`) dosyaya dokunulmaz: kaynak metin değişmiştir, kural elle gözden geçirilir (§1'deki gibi güncellenir, yeniden doğrulanır ve yeniden incelenir).
- **Metin bu kez başka bir canlı kaynaktan gelirse** (`mevzuat_gov` ↔ `bedesten`; ör. Bedesten düşükken yedek devreye girdi) kayıt kendiliğinden taşınmaz: `bilgi yenileme_atlandi: canlı kaynak değişti (…)` yazılır, tarih ilerlemez, `--siki` çıkış kodunu `2` yapar. İki sitenin metni biçimce farklı olduğundan parmak izleri karşılaştırılamaz ve arada yapılmış bir değişiklik gözden kaçabilir. Kayıt `bedesten`, metin `mevzuat_gov` ise Bedesten dönene kadar bekleyebilirsiniz; ters yönde beklemek işe yaramaz, çünkü kapı her zaman önce Bedesten'i dener. Beklemiyorsanız kuralın dayandığı maddelerin güncel metnini `mevzuat_getir` ile okuyup kuralla elle karşılaştırın:
  - Fark varsa §1'deki adımları uygulayın.
  - Fark yoksa kuralı elle `durum: taslak` yapın, `kural-dogrula <dosya> --kapi https://<kapı>/mcp --taze` ile yeniden doğrulayın, sonra durumu eski hâline getirin. Elle değişen yalnız durumdur; yeni kaynağı, parmak izini ve bugünün tarihini komut yazar. `Kural-ozeti` bunların hiçbirini içermez, bu yüzden inceleme notu geçerli kalır.
- Alıntı güncel metinde yoksa (`alinti_bulunamadi`) ya da kapı canlı metin veremiyorsa (`kapi_*`) kural başarısızdır, dosya ve eski tarih aynen kalır. Kapı canlıda değilse tur yapılamaz; tarihleri elle ilerletmeyin, kurallar `bayat` uyarısıyla dönsün.
- `--siki`, tarihi bugüne çekilemeyen kural kaldıysa çıkış kodunu `2` yapar. Seçeneklerin tam davranışı `kurallar/README.md`'deki «Doğrulama hattı» bölümündedir.
- Kapıdan okuma ≥ 3,5 sn aralıkla ve çağrı başına sınırla yapılır; ev IP'sinden kaynak sitelere gidilmez.
- Turu **2027-06-13'ten önce** tamamlayın. Bayat kural katalogdan kaybolmaz, ama yanıtta güncel olduğu iddia edilmez; ajan bunu uyarıdan görür.
- Yenileme tarihi, `docs/yayin-notlari.md` §4'teki «tazelik» maddesindeki tarihi de değiştirir; belgeyi güncelleyin.

## 3. Açık bakım kalemleri

Katalogda hiç kuralı olmayan hükümler burada değil, [`docs/uyum-kapsam.md`](uyum-kapsam.md) içinde listelenir.

| Kalem | Durum | Yapılacak |
|---|---|---|
| 5651 m.9 iptali (`internet.yer_saglayici.hukuka_aykiri_icerik`, AYM E.2020/76, K.2023/172; RG 10/1/2024, yürürlük ≈ 2024-10-10) | `celiski_notu` dolu; «iptal sonrası içtihat bulunamadı» | Bedesten üzerinden iptal sonrası içtihat ve yeni düzenleme için periyodik bakın; bulunursa not ve (gerekirse) kural güncellenir (§1 adımları). |
| KVKK ihlal bildirimi «72 saat» (`kvkk.veri_ihlali.bildirim_en_kisa_surede`) | 72 saat sayısı Kurul kararında (2019/10), ikincil kaynaktan; ayrıntılı kural `kvkk.veri_ihlali.kurul_72_saat` taslak, yanıtta dönmez | KVKK köprüsü 22 Aralık 2026'dan beri canlıdadır (`docs/kurulum.md`, §A.12), ama kararın metni henüz okunmadı: `kurum_karari_getir` ile okunur ve taslak kural ilerletilir. Aynı metinden **işleyenin** ihlali veri sorumlusuna bildirme görevi de okunur ve ayrı bir kural olarak yazılır: bugün `veri_isleme_rolu: isleyen` profilinde ihlale ilişkin hiçbir kural dönmez. |
| 8 `taslak` kural (VERBİS ×2, 72 saat, imha ×2, kamu genelgesi, banka usul ve esasları, yönetmelik yurt içi saklama) | Kaynak bekliyor; yükümlülük olarak dönmez | Bu kurallar `terfi_kilidi: true` taşır: `kural-dogrula` onları **sınamadan** geçer (`KİLİTLİ (terfi_kilidi: true; taslak kalır, sınanmadı)`, çıkış kodu 0) ve derleyici kilitli kuralın taslaktan çıkmasını reddeder. Kaynak metin kapıdan okunabilir olduğunda sıra şudur: (1) **bir insan** kuralın her cümlesini kaynak metinle karşılaştırır ve kararını verir; (2) YAML'dan `terfi_kilidi` satırını siler; (3) aynı değişiklikte `gateway/test/uyum/kural-gecisleri.test.ts` içindeki taslak listesini günceller (test bu listeyi sabitler); (4) kural `kural-dogrula` hattına girer ve bağımsız incelemeden geçer. |
| Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`): dört mesafeli sözleşme kuralının metni m.2, 5–9, 11–13, 15 ve 16'nın yerini söyler; ön bilgilendirmenin iki bendini, iade masrafını ve geri ödemenin biçimini de yazar (m.5/1-g, k, m.12/4–5). `e_ticaret.abonelik.sozlesme_icerigi` de m.5/1-ı ve k'deki iki bilgiyi anar | Dayanak değildir: parmak izi (`metin_sha256`) onu izlemez, §2'deki tur değişikliğini yakalamaz. Kurallar 28/12/2026'da mevzuat.gov.tr'nin birleştirilmiş metniyle karşılaştırıldı: işlenmiş son değişiklik RG 24/5/2025-32909 (yürürlük 1/1/2026); Danıştay 10. Dairesinin m.15/1-ı, j, k iptali de (6/5/2026) metindedir | Her tazelik turunda `mevzuat_getir` metninin sonundaki değişiklik tablosuna bakın; iptal kararı tabloya girmez, maddelerin içindeki notları da okuyun. Yeni bir değişiklik ya da iptal varsa anılan maddeleri okuyup bu beş kuralı §1'deki adımlarla güncelleyin. Yanıt metnin geride kaldığını söylüyorsa karşılaştırmayı o metinle yapmayın. |
| Kurallarda adresiyle anılan öbür yönetmelik ve tebliğler (liste: [`docs/uyum-kapsam.md`](uyum-kapsam.md) §3) | Onlar da dayanak değildir ve parmak iziyle izlenmez. 20480, 39927, 39080, 39081 ve 200713012'nin metni 28/12/2026'da kapıdan, resmî sitenin birleştirilmiş hâliyle okundu ve onları anan kuralların her cümlesi bu metinle karşılaştırıldı; 39080, 39081 ve 200713012'nin 2026'daki değişiklikleri (RG 19/3/2026-33201, 4/9/2026-33360, 7/10/2026-33393) metindedir | Kapı metni mevzuat.gov.tr'den okur; o site yanıt vermezse Bedesten'deki eski kopya gelebilir, önce yanıtın kaynağına bakın. Her tazelik turunda metnin sonundaki değişiklik tablosunu ve maddelerin içindeki notları okuyun, bir ikincil derlemeyle karşılaştırın. Değişen maddeyi anan kuralı (`grep -rn "tr://yonetmelik/<no>" kurallar/`) §1'deki adımlarla güncelleyin; `uyum-kapsam.md` §3'teki satırı da düzeltin. |
| Metni onaydan sonra değişen kural (`grep -rln "^durum: kaynak_dogrulandi" kurallar/`) | Bugün yoktur: 28 Aralık 2026'da eklenen ya da değişen on bir kuralın son metni, `kurallar/saklama/kayitlar.yaml`daki kimlik tespiti ve MASAK satırıyla birlikte, aynı gün kuralı yazmayan ajanlarca yeniden incelendi | Bir kuralın metni değişirse onayı düşer: `durum: kaynak_dogrulandi` yazılır, yanıtta öyle döner ve `gateway/test/uyum/kural-gecisleri.test.ts`teki `ONAYLANAN` sınaması kırmızıya döner. Kuralı yazmayan bir ajan değişen cümleleri kaynak metinle karşılaştırıp nota yeni bölüm yazınca terfi eder. İkiden çok kural `celiski_taramasi: yapilmadi` iken yanıttaki «çelişki taraması kısmi» notu yaklaşık 800 bayt uzar (`incelemeNotuUzun`, `gateway/test/uyum/yardimci.ts`). |
| `celiski_taramasi: kismi` kuralları | Yalnız ikincil kaynaklarla yapıldı | Canlı Bedesten/Kurul taraması yapılabildiğinde `yapildi`'ye çıkarın; yanıt notu `kismi` için yaptığı uyarıyı yapmayı bırakır. |

## 4. Kaynak nöbeti

Kuralların ve süre dosyalarının dayandığı 20 kanun haftada bir, gece işinde resmî kaynaktan okunur (`gateway/src/uyum/nobet.ts`). Her okumada madde, kuralın yazıldığı metinle (dayanağın `metin_sha256`sı) karşılaştırılır; farklıysa kural işaretlenir ve `uyum_kontrol` ile `sema_tara` yanıtında `kaynagi_degisti:<kimlik>` uyarısı çıkar; o maddeye dayanan süre için `hesapla` tarih vermez (`madde_degismis`). İşaret «kural yanlış» demek değildir: metin, kuralın yazıldığı metinden farklıdır ve buna henüz kimse bakmamıştır. Kuralın kendisi yanıtta kalır.

| Neden | Anlamı |
|---|---|
| `alinti_yok` | Kuralın alıntısı maddede artık yok. Kural büyük olasılıkla düzeltilecek. |
| `madde_yok` | Madde kanunda bulunamadı: kaldırılmış ya da numarası değişmiş olabilir. |
| `metin_degisti` | Alıntı duruyor, maddenin başka bir yeri kuralın yazıldığı metinden farklı: yeni fıkra, istisna, süre, iptal dipnotu; bazen yalnız yazım. |

**İşaret çıkınca:**

1. Maddeyi `mevzuat_getir` ile okuyup kuralın her cümlesiyle karşılaştırın.
2. Kural etkileniyorsa §1'deki adımlarla düzeltin ve yeniden doğrulayın.
3. Kural etkilenmiyorsa da yeniden doğrulayın (uyum kuralında `--yenile --taze`: `kurallar/README.md`): `metin_sha256` kaynağın bugünkü metninin izi olur. Doğrulama hemen yapılamıyorsa (süre dosyası yalnız sabit metinden doğrulanır, sabit metin geride olabilir) işarete «bakıldı» yazın (aşağıda).

**İşaret iki yolla kalkar:** kural, kaynakta okunan metne göre yeniden doğrulanır ve yeni katalog yayımlanır; ya da madde kuralın yazıldığı metne döner (kaynak bozuk metin verdiyse böyle olur; işareti yeni konan kanun, işaret kalkana kadar sonraki gecelerde de okunur, en çok beş gece; bir şey yapmanız gerekmez). Sürümün ya da doğrulama gününün ilerlemesi işareti kaldırmaz: `metin_sha256` aynı kaldıysa doğrulama, kaynaktan geride kalmış aynı eski metinle yapılmıştır. Elle silinen işaret ertesi gece geri gelir.

**Süre dosyasının işareti** `sure:<dosya adı>` kimliğiyle durur (`sure:cayma` gibi; ortak dosyalar `sure:sayim` ve `sure:tatil-gunleri`) ve aynı yolla kalkar (`sureler/README.md`, «Madde metni değiştiyse»). Aynı maddeye dayanan uyum kurallarının işareti de `hesapla`yı durdurur: tarih, maddenin son işareti kalkınca döner.

Gecede en çok 20 istek gider. 20 kanunun ilk turu 40 istektir, iki gecede biter; sonra her kanun 7–8 günde bir okunur (altmış gecelik benzetim: `gateway/test/uyum/nobet.workers.test.ts`). Listeye yeni giren ya da yeniden doğrulanan maddenin kanunu haftayı beklemez, ertesi gece okunur. Sıra: hiç okunmamış kanun, işareti yeni konan kanun, haftası dolan kanun; beş gece daha okunduğu hâlde farkı süren kanun haftalık sırasına döner. Kaynağın engellediği kanun (403, doğrulama sayfası) okunana kadar sıranın sonunda kalır.

**Ayda bir satıra bakın.** Kapının günlüğü saklanmaz, kalıcı kayıt D1'deki tek satırdır. Komutlar `gateway` dizininde koşar:

```sh
# kanun başına son okuma ve son biçim kararı
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "SELECT k.key AS kanun, json_extract(k.value, '$.son_okuma') AS son_okuma, json_extract(k.value, '$.bicim.gun') AS bicim_gunu, json_extract(k.value, '$.bicim.madde') AS bicim_madde, json_extract(k.value, '$.engel') AS engel, json_extract(k.value, '$.dusme.neden') AS dusme, json_extract(k.value, '$.dusme.ilk') AS dusme_gecesi FROM is_durumu, json_each(deger_json, '$.kanunlar') AS k WHERE ad = 'nobet:uyum'"
# işaretli kurallar
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "SELECT i.key AS kural, json_extract(i.value, '$.ilk_gorulme') AS ilk_gorulme, m.key AS madde, json_extract(m.value, '$.neden') AS neden, json_extract(m.value, '$.bakildi') AS bakildi FROM is_durumu, json_each(deger_json, '$.degisenler') AS i, json_each(i.value, '$.maddeler') AS m WHERE ad = 'nobet:uyum'"
```

- **`bicim_gunu` son bakışınızdan yeniyse** o gece kanunun dayanılan maddelerinin yarısından çoğu birden değişmiş, alıntılar yerinde kalmış ve maddelere yeni değişiklik notu ya da dipnot gelmemiştir. Nöbet bunu kaynağın yazım değişikliği sayar, uyarı vermez. O kanunun dayanılan maddelerinden birkaçını okuyup gerçek bir değişiklik olmadığını görün.
- **`son_okuma` iki haftadan eskiyse** o kanun okunamıyordur ve, bir uyum kuralı ona dayanıyorsa, yanıtlar `nobet_guncel_degil` der. Önce kanunun kaldırılıp kaldırılmadığına bakın: künyesi «mülga» olan ya da bulunamayan kanun bilerek okunmaz.

- **`dusme` doluysa** kanun son denemede okunamamıştır; `dusme_gecesi` bu nedenle ilk düştüğü gecedir, okununca ikisi de silinir. `kunye_yok`, `kunye_belirsiz`: numarayla tek yürürlükteki künye bulunamadı. `metin_yarim`: kanunun yürütme maddesi görülmedi; üç gece sürerse metin, dayanılan maddelerin hepsi içindeyse okunmuş sayılır (`sonsuz: true`). `madde_yok`: dayanılan maddelerin hiçbiri metinde yok; kural işaretlenmez ama madde kalkmış olabileceği için `hesapla`, kanun yeniden okunana kadar bu kanuna dayanan sürede tarih vermez (`maddesiz`: bunun ilk gecesi). `bicimsiz`: yanıt çözülemedi. Öbürleri kaynağın hata adıdır. `kaynak_saglik` notu kanunu numarasıyla ve nedeniyle yazar.
- **`engel` doluysa** kaynak o gece bizi o kanunda durdurmuştur; aynı kanunda haftalarca sürüyorsa engel kaynağın geneline değil o belgeye özgüdür.

Kuralı etkilemediği görülen değişikliğin işaretine «bakıldı» yazmak (`<kimlik>` yerine kuralın kimliği ya da `sure:<dosya adı>`, `<madde>` yerine üstteki sorgunun yazdığı ad, ör. `2429 m.2`). İşaret, madde yeniden değişene ya da alıntı kaybolana kadar yanıtlarda görünmez. `hesapla` yalnız arşivdeki metin eski kaldıkça tarih verir: arşiv de yeni metni alınca yine `madde_degismis` der, kalıcı yol yeniden doğrulamadır. Komuttan sonra işaret sorgusunu yeniden koşun; yanlış yazılan madde adı o kuralın işaretini ertesi geceye kadar düşürür:

```sh
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "UPDATE is_durumu SET deger_json = json_set(deger_json, '$.degisenler.' || json_quote('<kimlik>') || '.maddeler.' || json_quote('<madde>') || '.bakildi', json('true')) WHERE ad = 'nobet:uyum'"
```

**İdari para cezası tutarları (`ceza_tutari`, `gateway/src/ceza/veri.ts`).** Kasım'da ilan edilen yeniden değerleme oranını `ORANLAR`a tebliğin adresiyle ekleyin; Aralık'ta çıkan ceza tutarı tebliğlerini `TEBLIGLER`e ertesi yılın altına yazın. Sayı ve adres metinden okunur; oranı eklenmemiş yıl için araç hesap yapmaz ve bunu söyler.

**Nöbetin görmedikleri:** yönetmelik, tebliğ, Kurul kararı, içtihat, ileri tarihli değişiklik; yeri aynı kalan bir dipnotun değişen açıklaması; yazım değişikliği sayılan geceye denk gelen, not bırakmamış değişiklik. Bunlar için §3'teki elle bakış sürer.
