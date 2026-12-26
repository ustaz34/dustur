# İnceleme: kvkk.riza.acik_riza_nitelikleri

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 221ef731f97ad14a6b62feb7ac6237716041a228efa2339d92866d3d88373750

## Kapsam ve tetik

Tetik `kisisel_veri: true`: açık rıza ancak işlemenin dayanağı rıza ise anlam taşır; kuralın "işlemenin dayanağı açık rıza ise" koşulu metinde. Tetik güvenli yönde geniştir (profilde dayanak alanı yok). Rol: açık rızayı veri sorumlusu alır; işleyen için fazladan döner (tasarım notu). m.28 istisnaları giriş kurallarında.

**Hata (kapsam):** son cümle "yalnız 5 inci maddenin ikinci fıkrasındaki şartlardan birinin varlığı hâlinde açık rıza aranmaz" özel nitelikli veri için yanlıştır: orada açık rıza dışındaki hâller m.6/3 (b–g) bentleridir, m.5/2 değil (bkz. isleme_sartlari notu). Kural özel nitelikli veri tetiğini taşımayan, herkese dönen bir kural olduğundan yanlış genelleme riski gerçektir.

## Özet ve parametreler

`m.3/1-a` ("Belirli bir konuya ilişkin, bilgilendirilmeye dayanan ve özgür iradeyle açıklanan rıza") üç unsurla birebir. m.5/1 doğru. Parametre yok. Eksik bir bağlam (hata değil): yurt dışı aktarımda açık rıza, ayrıca "muhtemel riskler hakkında bilgilendirilme" kaydı taşır ve yalnız arızi hâllerde dayanak olabilir (m.9/6-a); bu `kvkk.yurt_disi_aktarim.arizi_aktarim` kuralındadır, `ilgili`'ye eklenmesi önerilir.

## Normlar hiyerarşisi

Kanun m.3/1-a tanım, m.5/1 genel kural. Aydınlatma Tebliği m.5: açık rızaya dayalı işlemede aydınlatma ile açık rızanın alınması "ayrı ayrı" yerine getirilir (Lexpera metninden; Tebliğ henüz katalogda dayanak değil). Bu, açık rızanın "bilgilendirilmeye dayanan" unsurunu uygulamada netleştirir; kuralla çelişmez, tamamlar. Yönetmelik/Kurul: iş ilişkisinde ve güç dengesizliğinde "özgür irade" sorunu (aşağıda).

## İçtihat ve Kurul kararları

- Kurul 2026/2035 ilke kararı (16/9/2026; RG 8/10/2026-33394; kurumsal e-posta denetimi): ikincil özetlere göre iş ilişkisindeki güç dengesizliği nedeniyle açık rıza kural olarak öncelikli dayanak alınmaz. "Özgür iradeyle" unsurunun uygulamasıdır; kuralı daraltmaz. Doğrulanamadı (yalnız blog/hukuk bürosu özetleri); tr://kurul/kvkk/2026-2035 adresi künyeye göre yazıldı.
- KVKK ve Kurum görüşü (arama özeti; kvkk.gov.tr açılmadı): başka bir işleme şartı varken ayrıca açık rıza istenmesi ilgili kişiyi yanıltabilir. Kuralın mantığıyla uyumlu.
- Bedesten/kapı: bakılmadı.

## Doktrin

- Çelikel, S., "Kişisel Verilerin İşlenmesinde, Açık Rıza Hukuka Uygunluk Nedeninin, 95/46 Sayılı Direktif ve GDPR'la Karşılaştırmalı Olarak İncelenmesi", Uyuşmazlık Mahkemesi Dergisi, 2021, 9(17), 161–190 (künye arama sonucundan; sayfa doğrulanmadı): https://dergipark.org.tr/tr/download/article-file/1844531
- Uçak, M., "Kişisel Verilerin Hukuka Uygun İşlenmesinde Çocuğun Rızası", Kişisel Verileri Koruma Dergisi, 2021, 3(1), 41–60. https://dergipark.org.tr/tr/pub/kvkd/article/826099 — çocuk kullanıcıda rıza (profilde `cocuk_kullanici` var, kural yok; kapsam boşluğu).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.3, m.5, m.6; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.lexpera.com.tr/resmi-gazete/metin/aydinlatma-yukumlulugunun-yerine-getirilmesinde-uyulacak-usul-ve-esaslar-hakkinda-teblig-30356
- https://dergipark.org.tr/tr/pub/kvkd/article/826099
- Arama sonucu özeti (açılmadı): https://kvkkrehberi.com/blog/kurumsal-e-posta-denetimi-ilke-karari/ , https://dergipark.org.tr/tr/download/article-file/1844531

## Önceki karar (eski tetik, surum 3): onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklik (`surum: 2`): `yukumluluk` son cümlesi şöyle değiştirilir: "Kişisel veriler açık rıza olmaksızın işlenemez; açık rıza aranmaksızın işleme, özel nitelikli olmayan veriler için 5 inci maddenin ikinci fıkrasındaki, özel nitelikli veriler için 6 ncı maddenin üçüncü fıkrasındaki şartlardan birinin varlığı hâlinde mümkündür." `dayanaklar`a m6/f3 alıntısı eklenir (`kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar`'daki aynı alıntı: "Özel nitelikli kişisel verilerin işlenmesi yasaktır. Ancak bu verilerin işlenmesi; a) İlgili kişinin açık rızasının olması, b) Kanunlarda açıkça öngörülmesi,"). `ilgili`'ye `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` ve `kvkk.yurt_disi_aktarim.arizi_aktarim` eklenir. Başka değişiklik gerekmez; tanım alıntısı ve üç unsur doğrudur.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Son cümle: "açık rıza aranmaksızın işleme, özel nitelikli olmayan veriler için 5 inci maddenin ikinci fıkrasındaki, özel nitelikli veriler için 6 ncı maddenin üçüncü fıkrasındaki şartlardan birinin varlığı hâlinde mümkündür" → UYGULANDI; ayrım doğru.
2. `tr://kanun/6698/m6/f3` dayanağı → UYGULANDI (alıntı tohumla doğrulandı).
3. `ilgili`'ye `ozel_nitelikli.isleme_yasagi_ve_sartlar` ve `yurt_disi_aktarim.arizi_aktarim` → UYGULANDI.
- Rol tetiği: bu kuralın tetiği benim rol tablomla (ilk tur, koordinatör sorusu 1) uyumlu: `tum: [kisisel_veri: true, degil: {veri_isleme_rolu: isleyen}]` (açık rıza alma yükümlülüğü veri sorumlusuna özgüdür).
- Yeni bir hata: yok. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `9ad6b7b201ac226aee92560a75321657e491e5c4b4db40012f90f8a09e53abbc`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 3 → 4; task-9-kararlar.md (seçmeli işleme şartı), Ş13): `tum[kisisel_veri, degil{veri_isleme_rolu: isleyen}]` → aynı kapı + `{alan: isleme_sartlari, icinde: [acik_riza]}`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` "seçmeli işleme şartı" ve `sema-istekleri.md` Ş13).
- Kapsam: yalnız `surum: 3 → 4` tetik geçişi (rol kapısı korunarak `+ {alan: isleme_sartlari, icinde: [acik_riza]}`); `yukumluluk` ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** Açık rızanın niteliği (m.3/1-a: belirli bir konuya ilişkin, bilgilendirmeye dayanan, özgür iradeyle) yalnız işlemenin dayanağı açık rıza ise anlam taşır (m.5/1; özel nitelikli veride m.6/3-a); eski tetik kuralı her sorumluya döndürüyordu. Yeni tetik beyana bağlı: doğru. **Komşu kapsamlar boşluk bırakıyor mu?** (a) Yurt dışı aktarımda açık rıza (`aktarim_dayanagi: acik_riza`) `kvkk.yurt_disi_aktarim.arizi_aktarim` kuralındadır ve o kural bu kurala `ilgili` ile bağlıdır; motor deneyi (`isleme_sartlari: [sozlesme]`, `yurt_disi_aktarim: true`, `aktarim_dayanagi: acik_riza`): bu kural dönmüyor ama `arizi_aktarim` ve `kvkk.isleme.isleme_sartlari` yükümlülük olarak dönüyor: açık rıza kalite ölçütü m.9/6-a metniyle (riskler hakkında bilgilendirme dâhil) orada yazılı. (b) Özel nitelikli veride açık rıza (m.6/3-a): `isleme_sartlari ∋ acik_riza` ile döner; `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` ayrıca döner. (c) Çocuk kullanıcıda rıza için kural yok (önceki not; bu geçişle ilgisiz). Bu nedenle ek tetik ayağı (`aktarim_dayanagi: acik_riza` vb.) gerekmiyor.

2. **Bilinmiyor → koşullu doğru; netleştiren alanlar doğru.** `isleme_sartlari` yok/`bilinmiyor` → koşullu, netleştiren `isleme_sartlari` (rol ya da `kisisel_veri` de bilinmiyorsa onlar da). Motor deneyi: `{kisisel_veri: true, veri_isleme_rolu: sorumlu, isleme_sartlari: bilinmiyor}` → üç şart kuralı da koşullu [isleme_sartlari]; boş profilde [isleme_sartlari | kisisel_veri | veri_isleme_rolu]. `isleme_sartlari: []` (hiçbir şarta dayanılmıyor) → üçü de dönmez; bu sessiz düşme değildir: `kvkk.isleme.isleme_sartlari` (şartların tümünü ve özel nitelikli sınırını sayan üst kural; aynı rol kapısı) sorumlu rolündeki her projede yükümlülük olarak dönmeye devam eder (deney: dönüyor). Rol kapısı `degil{veri_isleme_rolu: isleyen}` değişmedi ve doğru (şartlara veri sorumlusu dayanır; `her_ikisi` döner).

3. **Metin yeni tetikle uyumlu**: ilk cümle zaten "işlemenin dayanağı … açık rıza ise" koşulunu taşıyor; yeni tetik onu profile taşımış oluyor. **Bloklamayan söz düzeltmesi:** son cümle ("açık rıza aranmaksızın işleme, … özel nitelikli veriler için 6 ncı maddenin üçüncü fıkrasındaki şartlardan birinin varlığı hâlinde mümkündür") 7499 sonrası m.6/3 listesinin (a) bendi açık rızanın kendisi olduğu için dairesel okunabilir; "6 ncı maddenin üçüncü fıkrasındaki, açık rıza dışındaki şartlar (b–g)" demek daha doğrudur (aynı sorun `kvkk.isleme.yurt_ici_aktarim` m.8/2-b atfında kanunun kendi lafzından gelir, orada düzeltilemez). Eklenirse özet değişir.
4. Çelişki taraması `kismi` (Kurul 2026/2035 ilke kararı önceki notta ikincil); bu turda yeni içtihat aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: Tetik açık rızanın seçmeli niteliğine uygun; komşu kurallar (arizi_aktarim, ozel_nitelikli, üst kural) boşluk bırakmıyor; bilinmiyor/`[]`/`isleyen` davranışları doğru; alıntılar DEĞİŞMEDİ. Bloklamayan öneri: son cümlede m.6/3 için "açık rıza dışındaki (b–g)" ifadesi.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Tebliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 4'ten sonra değişen tek yer: araya giren cümle (aydınlatma ile açık rızanın ayrı ayrı yapılması). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `221ef731f97ad14a6b62feb7ac6237716041a228efa2339d92866d3d88373750` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez. Dosyanın tek karar satırı yukarıdadır.

Gerekçe:

1. **Hüküm Tebliğ m.5/1-f'dir:** işleme açık rızaya dayanıyorsa "aydınlatma yükümlülüğü ve açık rızanın alınması işlemlerinin ayrı ayrı yerine getirilmesi gerekmektedir". Cümle Tebliğin adresini taşıyor, Kanun hükmü gibi okunmuyor.
2. **"Tek onayda birleştirilmez" yeni bir koşul değil.** Ayrı yapılması gereken iki işlem tek kutucukla tamamlanamaz; söz, hükmün ekrandaki sonucudur.
3. **Koşulu doğru yerde.** Bent yalnız açık rızaya dayanan işlemeyi anlatır; kural da `isleme_sartlari` içinde `acik_riza` varken döner.
4. **Ceza yazılmaması doğru.** m.18/1'de açık rızanın alınma biçimi için ayrı bent yoktur; aydınlatmanın cezası kendi kuralındadır.

Önceki bölümün bloklamayan önerisi hâlâ açık: son cümlede m.6/3 için "açık rıza dışındaki (b–g)" ifadesi. Bu turda yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan madde: Tebliğ m.5. Değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 5, 6, 10, 18; Aydınlatma Yükümlülüğünün Yerine Getirilmesinde Uyulacak Usul ve Esaslar Hakkında Tebliğ (`tr://teblig/24454`, 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/4/2019-30758; tamamı okundu). Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
