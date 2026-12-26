# İnceleme: e_ticaret.abonelik.fesih_ve_iade

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 1ae7e135080a195c29ce1533d18a8cf7c266e33a540ef7d5fd8f045a662323da

## Kapsam ve tetik

Tetik `b2c_satis: true`. m.52 "tüketicinin belirli bir mal veya hizmeti sürekli veya düzenli aralıklarla edinmesini sağlayan sözleşmeler"i (abonelik) kapsar; yazılı/mesafeli/elektronik kurulması fark etmez (yalnız m.52/2 nüsha yükümlülüğü "yazılı veya mesafeli" kurulanlarla sınırlı — kural bunu yazıyor). B2B abonelik kapsam dışıdır: tetik doğru. `elektronik_ticaret` aranmaması isabetli. Elektrik/su/doğalgaz/elektronik haberleşme aboneliklerine ayrı sektör kuralları uygulanır (Yönetmelik m.2/2; ikincil) — dijital abonelik projesi için sorun değil.

## Özet ve parametreler

`yukumluluk` m.52/2, 3, 4, 5 (son cümle) ve 6'nın doğru özeti. Parametreler `ucret_iade_suresi: 15 gun` (başlangıç: fesih bildiriminin hüküm ifade etmesi) ve `fesih_hakki_sure_esigi: 1 yil` metinle aynı; `kural-dogrula` DEĞİŞMEDİ.

**Eksik (esas sorun): m.52/5'in ilk iki cümlesi kuralda yok.** Kanun: "Satıcı veya sağlayıcı, tüketicinin aboneliğe son verme isteğini yönetmelikle belirlenen süreler içinde yerine getirmekle yükümlüdür. Aboneliğin belirlenen süreler içinde sona erdirilmediği durumlarda, bu sürelerin bitiminden itibaren mal veya hizmetten yararlanılmış olsa dahi, tüketiciden herhangi bir bedel talep edilemez." Kural yalnız "süreler yönetmelikle belirlenir" diyor; **fesihten sonra faturalamanın yasak olduğu sonucu** (aboneliğe son verme süresi dolduktan sonra, hizmet kullanılsa bile bedel talep edilemez) hiç yazılı değil — bir abonelik/faturalama kodu yazan ajan için en somut sonuç budur. Ayrıca süre Yönetmelikte: Abonelik Sözleşmeleri Yönetmeliği (RG 24/1/2015-29246) m.24/1 "en geç yedi gün" (takvim günü), m.25/2 bedel talep edilemez (ikincil konsolide metin; kapıdan doğrulanmadı).

Diğer notlar: (1) "belirli süreli + sözleşmenin belirlenen süre kadar uzayacağı" hükmü yasaktır (m.52/3; Yönetmelik m.13/1, 13/2: süre bitiminde talep/onay olmadan sunulan hizmet için bedel istenemez; ikincil). Aylık yenilenen dijital planların "belirsiz süreli" mi "belirli süreli + otomatik uzama" mı sayılacağı **Kanunda ve Yönetmelikte çözülmemiştir**; bir ikincil kaynak, kart bilgisine bağlı otomatik yenilemenin tüketicinin talebi sayıldığını savunur, bu resmî görüş değildir — ajan sözleşme yapısını kendi olgularına göre değerlendirmeli (kural başlığındaki "otomatik uzatma yasağı" ifadesi yalnız **belirli süreli** sözleşmeler için geçerlidir; metin bunu doğru yazıyor). (2) Süresi tam **bir yıl** olan belirli süreli sözleşme m.52/4'te ("bir yıldan daha uzun" / "bir yıldan az") açıkça yazılı değildir; Yönetmelik m.22/1 "bir yıl veya daha uzun" der (ikincil), kural `fesih_hakki_sure_esigi: 1 yil` parametresini sınır olarak veriyor — kullanıcı lehine yorum güvenlidir.

## Normlar hiyerarşisi

Kanun m.52 üst norm; m.52/7 ve m.52/5 yönetmeliğe yetki verir. Abonelik Sözleşmeleri Yönetmeliği (RG 24/1/2015-29246; ikincil konsolide, değişiklik görülmedi): m.5 nüsha ve 12 punto, m.6 zorunlu sözleşme içeriği (vergiler dâhil fiyat, süre, fesih sonuçları), m.13 uzatma, m.22–25 fesih (m.23/3: sözleşmenin tesisinden daha ağır fesih yöntemi yok; m.22/4: kesintisiz sistem), m.24/1 yedi gün, m.25/3 ücret iadesi 15 gün (Kanunla aynı). Çelişki yok; Yönetmelik sayısal sınırı (7 gün) Kanunda olmadığı için kuralda **yok**. 6502 m.48 (14 günlük cayma) mesafeli kurulan aboneliğe ayrıca uygulanır (`ilgili`).

## İçtihat ve Kurul kararları

- Bedesten/kapı ve Tüketici Hakem Heyeti taraması **bakılmadı**; açık aramada doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Öktem Çevik, S., "6502 Sayılı Tüketicinin Korunması Hakkında Kanun Uyarınca Abonelik Sözleşmesi", in: İnceoğlu, M. M. (ed.), Yeni Tüketici Hukuku Konferansı, On İki Levha, İstanbul 2015. https://www.lexpera.com.tr/literatur/kitaplar/6502-sayili-tuketicinin-korunmasi-hakkinda-kanun-uyarinca-abonelik-sozlesmesi-9786051522500 — m.52'nin tanım, şekil, süre, fesih ve sonuçları; belirli süreli sözleşmenin otomatik uzatılması (önizleme kısıtlı; görüşün ayrıntısı okunamadı).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6502 m.52; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası). Önerilen yeni dayanak alıntıları (m.52/5 iki cümle) scratch kopyada `kural-dogrula` ile birebir doğrulandı.
- https://www.alomaliye.com/2015/01/24/abonelik-sozlesmeleri-yonetmeligi/ (Yönetmelik m.2, m.5–6, m.13, m.22–25; ikincil)
- Arama sonuçları (açılmadı/sınırlı): https://hukukcularevi.com/otomatik-yenilenen-abonelik-6502-bilgilendirme-iptal/ ; https://www.erdem-erdem.av.tr/bilgi-bankasi/abonelik-sozlesmelerinin-sona-erdirilmesi ; https://bilalalyar.av.tr/?p=101463 ("tek tıkla fesih": yürürlük bilgisi vermiyor, kullanılmadı)

## Önceki karar (eski tetik `b2c_satis`, surum 3): onay

(İlk inceleme kararı `duzelt` idi (08c1d28); istenen değişiklikler b3adb81'de uygulandı ve 2026-12-21 tarihli yeniden incelemede doğrulandı — bkz. `## Yeniden inceleme`. Aşağıdaki gerekçe ve liste ilk incelemenin tarihsel kaydıdır.)

Gerekçe: Mevcut metin doğru ama eksik: m.52/5'in aboneliğe son verme yükümlülüğü ve "süre sonrası bedel talep edilemez" sonucu (fatura mantığı için en kritik kural) yok. Somut değişiklik (`surum: 3`):

1. `yukumluluk`ta "Aboneliğe son verme süreleri ve diğer ayrıntılar yönetmelikle belirlenir." cümlesini şu metinle değiştir: "Satıcı veya sağlayıcı, tüketicinin aboneliğe son verme isteğini yönetmelikle belirlenen süreler içinde yerine getirmekle yükümlüdür; aboneliğin belirlenen süreler içinde sona erdirilmediği durumlarda, bu sürelerin bitiminden itibaren mal veya hizmetten yararlanılmış olsa dahi tüketiciden herhangi bir bedel talep edilemez. Süreler ve diğer ayrıntılar yönetmelikte belirlenir (ikincil kaynağa göre Abonelik Sözleşmeleri Yönetmeliği m.24/1 en geç yedi gün; kapıdan doğrulanmadı)."
2. `dayanaklar`a ekle (scratch kopyada `kural-dogrula` ile birebir doğrulandı; `tertip: "5"`, damga alanları `kural-dogrula` yazar):
   ```yaml
   - tr_uri: "tr://kanun/6502/m52/f5"
     alinti: "Satıcı veya sağlayıcı, tüketicinin aboneliğe son verme isteğini yönetmelikle belirlenen süreler içinde yerine getirmekle yükümlüdür."
   - tr_uri: "tr://kanun/6502/m52/f5"
     alinti: "Aboneliğin belirlenen süreler içinde sona erdirilmediği durumlarda, bu sürelerin bitiminden itibaren mal veya hizmetten yararlanılmış olsa dahi, tüketiciden herhangi bir bedel talep edilemez."
   ```
3. (Zorunlu değil) "bir yıl" eşiği için: "tam bir yıllık belirli süreli sözleşme Kanunda açık değildir; Yönetmelik m.22/1 (ikincil) bir yıl ve daha uzun sürelileri fesih serbestisi grubuna alır" notu.
4. Yönetmelik `tr://yonetmelik/…` kapıdan alıntılanabildiğinde `parametreler`e `aboneligi_sona_erdirme_suresi: 7 gun` eklenir.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Yeniden inceleme (2026-12-21)

Sonuç: **onay** (b3adb81'deki düzeltme ilk incelemenin istediğini doğru uyguluyor; yeni hata bulunmadı). Önceki karar: duzelt (08c1d28). Kural-ozeti satırı b3adb81 sürümüne göre yenilendi.

- Uygulanan: `surum: 3`. m.52/5'in atlanan iki cümlesi `yukumluluk`a eklendi ve iki ayrı dayanak olarak (`tr://kanun/6502/m52/f5`) yazıldı; Abonelik Sözleşmeleri Yönetmeliği m.24/1 "en geç yedi gün" ikincil/kapıdan doğrulanmadı notu olarak eklendi, parametre yapılmadı.
- Kontrol: İki dayanak alıntısı m.52/5 ilk iki cümlesiyle birebir (kural-dogrula DEĞİŞMEDİ); birleşik alıntı 300 karakteri aşacağından ayrı tutulmaları doğru. Eklenen `yukumluluk` cümleleri Kanun metninin aynısı.
- Kontrol: Yönetmelik m.24/1 yeniden kontrol edildi (ikincil, arama sonuçlarında Lexpera konsolide metin özeti ve hukuk bürosu sayfaları): "…fesih talebini, bildirimin kendisine ulaştığı tarihten itibaren en geç yedi gün içerisinde yerine getirmekle yükümlüdür"; m.24/2 süreli yayınlarda farklı süreler (günlük 15 gün, haftalık bir ay, aylık üç ay) ve tüketici lehine diğer mevzuat süreleri saklı. Kuraldaki "m.24/1 en geç yedi gün" ifadesi fıkra belirttiği ve ikincil etiketli olduğu için doğru.
- Kontrol: `parametreler` (ücret_iade_suresi 15 gün; fesih_hakki_sure_esigi 1 yıl) değişmedi; 7 gün parametre yapılmamış (doğru).
- Açık/küçük not: İsteğe bağlı: Yönetmelik notuna "süreli yayınlarda m.24/2 farklıdır" eklenebilir; zorunlu değil.
- `celiski_taramasi`/`celiski_notu` bilerek boş (`yapilmadi`/`null`; HEAD şemasında `kismi` yok). `kismi` şemaya girip alanlar doldurulduğunda **Kural-ozeti yeniden değişir** (celiski alanları özete girer): terfide `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile satır yeniden yenilenmelidir.
- Yöntem: `git archive HEAD` (b3adb81) scratch kopyasında `node scripts/kural-dogrula.mjs ../kurallar/ticari_ileti ../kurallar/e_ticaret ../kurallar/internet` (`--kapi` yok, `--siki` da denendi): 18 kural, 18 DEĞİŞMEDİ, 0 başarısız (alıntılar tohumda birebir; denetimin gerçekten alıntı sınadığı olumsuz kontrolle gösterildi: bir sözcüğü bozulmuş alıntı `alinti_bulunamadi` verdi). Scratch'te `node scripts/kurallar.mjs` derlemesi hatasız. Düzeltmeler `git show b3adb81` farkından okundu; yazarın raporunun yalnız `celiski_taramasi`/`celiski_notu` bölümü (koordinatör yönlendirmesiyle) okundu.

Bakılan ek kaynaklar (yeniden inceleme):
- https://www.lexpera.com.tr/mevzuat/yonetmelikler/abonelik-sozlesmeleri-yonetmeligi-1 (arama sonucu özeti; açılmadı)
- https://turkyilmazhukuk.av.tr/internet-aboneligimi-iptal-etmiyorlar-iptal-talebi-en-gec-kac-gunde-gerceklesmeli/ (arama sonucu; açılmadı)
- https://halilbakirci.av.tr/abonelik-sozlesmesi-nasil-iptal-edilir-tkhk-52-7-gun-cezasiz-fesih-2026/ (arama sonucu; açılmadı)
- Tohum 6502 m.52.

İnceleyen: claude-sonnet-5-5 · Yeniden inceleme tarihi: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 3 → 4; task-9-kararlar.md #3, Ş12): `b2c_satis: true` → `tum[b2c_satis, abonelik_modeli]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` #3 ve `sema-istekleri.md` Ş12).
- Kapsam: yalnız `surum: 3 → 4` tetik geçişi (`b2c_satis: true` → `tum[b2c_satis, abonelik_modeli]`) ve `yukumluluk`un son cümlesi; dayanaklar ve kuralın geri kalanı önceki incelemelerdeki gibidir.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**. Eski tetik, tüketiciye satış yapan her projeye (tek seferlik satış dâhil) abonelik hükümlerini bindiriyordu; 6502 m.52 yalnız "tüketicinin belirli bir mal veya hizmeti sürekli veya düzenli aralıklarla edinmesini sağlayan sözleşmeler"i (abonelik, m.52/1) düzenler. Yeni tetik bu iki koşulu (tüketici + abonelik) ayrı alanlara böler: hukuken doğru.

1. **Uygulama alanıyla örtüşme.** Fazla genişlik giderildi. Fazla dar mı? (a) `abonelik_modeli` alan açıklaması "tüketicilerle (B2C) abonelik sözleşmesi" diyor, ölçütü m.52'ye bırakıyor ve "aylık/yıllık üyelik ya da otomatik yenilenen plan"ı örnek (sınır değil) veriyor; bu yüzden "düzenli aralıklarla edinme" (periyodik teslimat, üyelik) de kapsanıyor. (b) `b2c_satis` ikinci kapı olarak gereksiz (alan zaten B2C'yi söylüyor) ama zararsız: yalnız çelişkili beyan (abonelik true, `b2c_satis` false; ör. "satış yok, ücretsiz üyelik") kuralı sessizce düşürür; hiç beyan yoksa koşullu döner. Denetleyici kararı gereği değişiklik istenmiyor; sadeleştirme isteyen `b2c_satis` ayağını kaldırabilir (özet değişir).
2. **Bilinmiyor → koşullu doğru.** `abonelik_modeli` yok/bilinmiyor → koşullu, netleştiren `abonelik_modeli` (ve `b2c_satis` de yoksa o); `false` → kural dönmez (tek seferlik satış ya da yalnız işletmelere abonelik; m.52 tüketici hükmüdür). Motor deneyi: `{abonelik_modeli: true}` → koşullu [b2c_satis]; boş profil → koşullu [abonelik_modeli | b2c_satis].
3. **Metin yeni tetikle uyumlu.** Son cümle ("tüketiciye satış yapan (b2c_satis) ve satışını abonelik modeliyle yapan (abonelik_modeli) projeler içindir; abonelik sözleşmesi olmayan tek seferlik satış … kapsamında değildir") m.52 kapsamını doğru anlatıyor; m.52/2 nüsha yükümlülüğünün "yazılı veya mesafeli" sınırı, 15 gün / 1 yıl parametreleri ve Yönetmelik m.24/1 (yedi gün; ikincil) notu önceki incelemeden değişmedi. İsteğe bağlı (bloklamaz): süreli yayınlarda Yönetmelik m.24/2 süreleri farklıdır.
4. Çelişki taraması `kismi` (önceki not geçerli); bu turda yeni içtihat/Kurul görüşü aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; yukarıdaki "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta); eski karar "Önceki karar" başlığına çevrildi.

## Karar: onay

Gerekçe: Tetik geçişi 6502 m.52 kapsamıyla (tüketici + abonelik) örtüşüyor; bilinmiyor/false davranışı doğru; metin yeni tetikle uyumlu; alıntılar tohumla birebir (DEĞİŞMEDİ). Bloklamayan notlar: `b2c_satis` ayağı fazlalıktır; süreli yayınlarda Yönetmelik m.24/2.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 4'ten sonra değişen tek söz: yedi günlük sürenin yanındaki "yönetmelik metni bu katalogda doğrulanmadı" (eskisi "kapıdan doğrulanmadı"). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `9d2d084155afe97a05a8b0ca1d4f8681e13e7038b15626dba34843b36f519ca8` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kural m.52'ye uyuyor.** Nüsha (6502 m.52/2), uzama hükmü yasağı (52/3), belirsiz süreli ya da bir yıldan uzun sözleşmede gerekçesiz fesih ve bir yıldan kısa sözleşmede koşul değişikliği hâlinde fesih (52/4), on beş günde kesintisiz iade ve süresinde sona erdirilmeyen abonelikte bedel istenememesi (52/5), fesih sistemi (52/6) Kanundaki ölçütlerle yazılıdır.
2. **Yeni söz doğru.** Sona erdirme süresini m.52/5 yönetmeliğe bırakır; katalogda bu yönetmeliğe dayanan doğrulanmış alıntı yoktur. Yedi gün, ikincil kaynaklı bilgi olarak işaretlidir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.52; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Bu inceleyen kuralı önceki turlarda incelememişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 5'ten sonra değişen yerler: tam bir yıllık sözleşmenin feshi, bir yıldan kısa sözleşmede ikinci fesih sebebi, yedi günün başlangıcı ile süreli yayın ayrığı, feshin tüketiciye bildirilmesi; "yönetmelik metni bu katalogda doğrulanmadı" sözü kalktı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `1ae7e135080a195c29ce1533d18a8cf7c266e33a540ef7d5fd8f045a662323da` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Anılan maddeler bu aboneliklere uygulanır.** Yönetmelik m.2/2; elektrik, su, doğal gaz ve elektronik haberleşme dışındaki aboneliklere yalnız m.5–8, 13 ve 22–25'i uygular. Metnin andığı m.22, 24 ve 25 bunların içindedir.
2. **Tam bir yıl.** 6502 m.52/4 "bir yıldan daha uzun" der; "bir yıl ve daha uzun" Yönetmeliğin sözüdür (m.22/1). Metin farkı söyler ve dayanağı doğru yere koyar.
3. **İkinci fesih sebebi.** "Hizmetten yararlanmaya engel olabilecek geçerli bir sebep" m.22/2'dedir ve orada da yalnız bir yıldan kısa sözleşme için yazılıdır.
4. **Yedi gün.** m.24/1 süreyi bildirimin ulaştığı tarihten başlatır, "en geç" der ve diğer mevzuattaki tüketici lehine süreleri saklı tutar. m.24/2 günlük yayında on beş gün, haftalıkta bir ay, aylıkta üç ay verir; "süre daha uzundur" sözü doğrudur.
5. **Bildirim ve bedel.** Feshin yazılı olarak ya da kalıcı veri saklayıcısıyla bildirilmesi m.25/1'dedir. Süre geçince bedel istenememesi 6502 m.52/5 ile Yönetmelik m.25/2'de aynıdır.
6. **Yazılmayan ayrıntı.** Taahhütlü aboneliğin süresinden önce feshi m.22/3'te m.16'ya gönderilir, m.2/2 ise m.16'yı bu aboneliklere uygulanacaklar arasında saymaz. Belirsiz bir hükümdür; metnin susması yanlış değildir.

Ceza metinde yazmaz; 6502 m.77/1-a'nın 52 nci maddeyi saydığı kapsam belgesinin cezalar satırındadır.

Metinde anılan ama dayanaklarda olmayan maddeler: Yönetmelik m.22, 24, 25. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 52, 77; Abonelik Sözleşmeleri Yönetmeliği (`tr://yonetmelik/20480`; 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22
