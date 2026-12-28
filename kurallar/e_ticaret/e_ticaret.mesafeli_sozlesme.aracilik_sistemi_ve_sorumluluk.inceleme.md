# İnceleme: e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 97fd3200dea34ff66e0fd244be348e04d2b17068f5680131458e92b240107d95

## Kapsam ve tetik

Tetik `aracilik_hizmeti: true`. 6502 m.48/5–6 "satıcı veya sağlayıcı adına **mesafeli sözleşme** kurulmasına aracılık eden aracı hizmet sağlayıcılar"a yüneliktir; mesafeli sözleşme tanım gereği tüketici işlemidir (m.48/1; m.3/1-k, l), yani yalnız **B2B** aracılık yapan bir platform kapsam dışıdır. Tetik `b2c_satis`ı aramıyor (pazar yerinin kendisi satıcı olmadığı için bu alanın aracı bakımından anlamı belirsizdir ve bilinmiyor → koşullu mantığı zaten çalışır); kural "tüketici işlemi niteliği metnin kendisindendir" diye açıkça yazıyor — fazla kapsama güvenli yöndedir, kabul edilir. Kanuni kısmî ayrıklar (m.48/6-b "veri girişinin satıcı tarafından yapıldığı durumlar", m.48/6-d "bedelin teslim/ifa sonrası aktarıldığı durumlar ile 11 inci ve 15 inci maddelerdeki hakların kullanımı") `istisnalar` alanında ve alıntıları birebir.

## Özet ve parametreler

`yukumluluk` m.48/5 (kesintisiz talep/bildirim sistemi) ve m.48/6 a–f'nin doğru özeti; her bent tohum metniyle karşılaştırıldı: (a) ön bilgilendirme/teyit/ispat müteselsil, (b) yönetmelikle belirlenen zorunlu ön bilgideki eksiklikler (veri girişi satıcıdaysa hariç), (c) kayıtların tutulması ve istenince verilmesi, (ç) aracılık sözleşmesine aykırı uygulama nedeniyle satıcının m.48 ihlali, (d) bedel tahsilinde teslim/ifa ve cayma yükümlülükleri müteselsil, (e) onaysız kampanya/promosyon, (f) ön bilgi–reklam uyumu. Parametre yok; doğru. `kural-dogrula` DEĞİŞMEDİ.

**Yürürlüğe girecek AYM iptali (kuralda yok):** AYM E.2024/187, K.2026/42 (12/2/2026; RG 2/6/2026-33268), m.48/6-(d)'deki **"…ile 11 inci…" ibaresini iptal etti**; "…ve 15 inci…" kısmı somut davada uygulanamayacağı için incelenmedi/reddedildi; iptal yayımdan dokuz ay sonra (≈2/3/2027) yürürlüğe girer. Gerekçe: bedel tahsil eden platformun ayıplı mal (m.11) hakları bakımından tamamen muaf tutulması tüketiciyi, özellikle satıcıya ulaşamadığı hâllerde, korumasız bırakır (Anayasa m.35, m.172). Etki: ≈2/3/2027'den sonra `istisnalar[1]`deki "11 inci maddelerdeki hakların kullanımı hariç" ayrığı **m.11 yönünden uygulanmaz**, yani bedel tahsil eden aracı hizmet sağlayıcı ayıplı mal hakları bakımından da satıcıyla müteselsil sorumlu olur (iptalin metne tam yansıması, özellikle "bedelin aktarıldığı durumlar" ayrığının akıbeti, karar metninden doğrulanmalı). Bugün metin yürürlükte; ama kural bu tarihte yanlış hâle geleceği için bugünden uyarı taşımalıdır. Ayrıca tohum parmak izi o tarihte değişebilir.

## Normlar hiyerarşisi

Kanun m.48/5–6 üst norm; m.48/7 ayrıntıyı Yönetmeliğe bırakır. Mesafeli Sözleşmeler Yönetmeliği (RG 27/11/2014-29188; 23/8/2022-31932 değişikliğiyle; ikincil konsolide metin) 7392'yi somutlaştırır: m.4 (aracı hizmet sağlayıcı ve platform tanımı), m.5/7 ve m.6/6 (ön bilgilendirme müteselsil sorumluluğu), m.11/5 (aracının cayma formu ve bildirimlerin iletilmesi/teyidi), m.12 (iade; aracı müteselsil), **m.12/A** (dokuz fıkra: kesintisiz talep sistemi, işlem kayıtlarının **üç yıl** tutulması ve verilmesi, kampanya ve reklam uyumu sorumluluğu), m.20/2 (kayıtlar üç yıl). Kanunla uyumlu, kuralda **yok**: özellikle "kayıtları ne kadar tutmalı" sorusunun cevabı (3 yıl; ikincil kaynak, madde numaraları kapıdan doğrulanmalı). 6563 m.9 (aynı platformun içerik sorumluluğu) ayrı kuraldadır (e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet) ve AYM 2026/42 her iki kuralı da etkiliyor.

## İçtihat ve Kurul kararları

- `tr://aym/norm/2024-187` — AYM E.2024/187, K.2026/42: 6502 m.48/6-(d) "…ile 11 inci…" iptal (yürürlük ≈2/3/2027). Üç ikincil kaynakta tutarlı; AYM sitesine gidilmedi.
- AYM E.2024/229, K.2026/35 (12/2/2026; RG 30/4/2026-33239) 6502 m.47/A (doğrudan satış) ve 6563 ek m.4/geçici m.2 hakkındadır; bu kuralın maddelerine dokunmaz.
- Aynı ikincil makalede (aşağıda) yüksek mahkemenin m.48/5'ten hareketle aracının ayıplı malda müteselsil sorumluluğuna hükmettiği ve başka bir kararın 6563 m.9'a dayanarak sorumluluğu reddettiği belirtiliyor (künye doğrulanamadı); AYM 2026/42 bu ikilemi tüketici lehine çözdü.
- Bedesten/kapı taraması **bakılmadı**.

## Doktrin

- İnceoğlu, M. M. / Baş Süzel, E., "Mesafeli Sözleşme Kurulmasına Aracılık Edenlerin Tüketiciye Karşı Sorumluluğu (TKHK m.48/f.5)", Bahçeşehir Üniversitesi Hukuk Fakültesi Dergisi, 2020 (arama özeti; link doğrulanamadı).
- Doğar, M., "7392 Sayılı Kanun'un Ön Ödemeli Konut Satışı ve Mesafeli Sözleşmeler Bakımından Getirdiği Değişiklikler", Necmettin Erbakan Üniversitesi Hukuk Fakültesi Dergisi, 2022 (arama özeti; link doğrulanamadı).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6502 m.3, m.48 (7392 sonrası metin); `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/?p=185716 ; https://www.alomaliye.com/2026/06/02/aymden-e-ticarette-araci-hizmet-saglayicilarin-sorumluluguna-iliskin-iptal-karari/amp/ ; https://hukukihaber.net/aymnin-2024187-e-202642-k-sayili-karari-elektronik-ticaret/amp (AYM 2026/42)
- https://www.alomaliye.com/2026/04/30/anayasa-mahkemesinin-e-2024-229-sayili-karari-6502-6563-ve-3621-sayili-kanunlar-hk/ (AYM 2026/35)
- https://www.alomaliye.com/2022/08/23/mesafeli-sozlesmeler-yonetmeliginde-degisiklik-23-08-2022/ (MSY 2022 değişikliği, m.12/A)
- https://alomaliye.com/2014/11/27/mesafeli-sozlesmeler-yonetmeligi/ (MSY konsolide; Geçici m.1 ile bazı hükümler 1/1/2026'ya ertelenmiş)
- Açılamadı (ikili PDF): https://www.gide.com/sites/default/files/client_alert_distance_contracts_trseptember2022_0.pdf

## Önceki karar (eski tetik `aracilik_hizmeti`, surum 2): onay

(İlk inceleme kararı `duzelt` idi (08c1d28); istenen değişiklikler b3adb81'de uygulandı ve 2026-12-21 tarihli yeniden incelemede doğrulandı — bkz. `## Yeniden inceleme`. Aşağıdaki gerekçe ve liste ilk incelemenin tarihsel kaydıdır.)

Gerekçe: Kanun aktarımı ve istisnaların alıntıları doğru; ancak AYM iptali (≈2/3/2027) kuralın m.48/6-(d) kısmını ve `istisnalar[1]`i yanlış kılacak ve `celiski_taramasi` bunu yakalamak içindir. Somut değişiklik (`surum: 2`):

1. `yukumluluk` (d) bendine ekle: "AYM, 12/2/2026 tarihli ve E.2024/187, K.2026/42 sayılı Kararıyla (RG 2/6/2026-33268) bu bentteki 'ile 11 inci' ibaresini iptal etmiştir; iptal yaklaşık 2/3/2027'de yürürlüğe girer ve bu tarihten sonra 11 inci maddedeki (ayıplı mal) hakların kullanımı ayrığı uygulanmaz (iptalin tam metinsel sonucu karar metninden doğrulanmalıdır)."
2. `istisnalar[1].ozet` sonuna ekle: "(11 inci madde yönünden ayrık, AYM E.2024/187 K.2026/42 iptali yürürlüğe girince ≈2/3/2027'den itibaren uygulanmaz)". Alıntı değişmez (bugünkü Kanun metni).
3. `celiski_taramasi: kismi`; `celiski_notu: { not: "AYM E.2024/187, K.2026/42: 6502 m.48/6-(d) '…ile 11 inci…' ibaresi iptal; yürürlük ≈2/3/2027 (RG 2/6/2026 + 9 ay). '…ve 15 inci…' kısmı karar kapsamı dışında. İkincil kaynak; Bedesten/kapı taraması yapılmadı.", tr_uri: [tr://aym/norm/2024-187, tr://kanun/6502/m48/f6/b-d] }`.
4. (Zorunlu değil) `yukumluluk` (c) bendine: "Mesafeli Sözleşmeler Yönetmeliği (m.12/A, m.20/2; ikincil) kayıtların üç yıl tutulmasını ister (kapıdan doğrulanmadı)".
5. ≈2/3/2027'de `kural-dogrula` yeniden çalıştırılmalı (tohumda m.48 metni değişebilir); inceleme tazelenmeli.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Yeniden inceleme (2026-12-21)

Sonuç: **onay** (b3adb81'deki düzeltme ilk incelemenin istediğini doğru uyguluyor; yeni hata bulunmadı). Önceki karar: duzelt (08c1d28). Kural-ozeti satırı b3adb81 sürümüne göre yenilendi.

- Uygulanan: `surum: 2`. (d) bendine AYM E.2024/187 K.2026/42 notu eklendi ("yalnız ikincil kaynaklarla doğrulandı; karar metni resmî kaynaktan açılmadı"; ≈2/3/2027; "iptalin tam metinsel sonucu karar metninden doğrulanmalıdır"); `istisnalar[1].ozet` aynı kayıtla tamamlandı (istenen 1.–2. değişiklik; `celiski_notu` bilerek ertelendi; MSY m.12/A notu isteğe bağlıydı, eklenmedi).
- Kontrol: Tohum m.48/6-(d): "… bedelin … satıcıya veya sağlayıcıya aktarıldığı durumlar ile 11 inci ve 15 inci maddelerde yer alan hakların kullanımı hariç olmak üzere …" — yazının "11 inci madde (ayıplı mal)" nitelemesi doğru (m.11 = malın ayıplı olması hâlinde seçimlik haklar; m.15 = ayıplı hizmet, iptal kapsamı dışında); `istisnalar[1].dayanak` alıntısı değişmedi ve doğrulandı.
- Kontrol: İptalin metinsel sonucu ("ile 11 inci" ibaresinin çıkması) hedefli biçimde "doğrulanmalıdır" denerek bırakılmış; kesin sonuç iddia edilmiyor → doğru ihtiyat.
- Çelişki alanları: Hazırlanan `celiski_notu` nesnesi (AYM 2026/42; `tr://aym/norm/2024-187`, `tr://kanun/6502/m48/f6/b-d`): içerik doğru ve "ikincil; Bedesten/kapı taraması yapılmadı" ibaresi var; scratch'te `yapildi` yedeğiyle şemaya uyduğu doğrulandı; `kismi` ile olduğu gibi uygulanabilir.
- Açık/küçük not: Yalnız biçim: (d) bendi "hariç)." ile nokta koyup nottan sonra "…doğrulanmalıdır); (e) …" diye (e)–(f)'ye dönüyor; liste akışı biraz kesik. Bloklayıcı değil; kural bir sonraki kez elden geçerken notu (f)'den sonraya taşımak okunurluğu artırır.
- `celiski_taramasi`/`celiski_notu` bilerek boş (`yapilmadi`/`null`; HEAD şemasında `kismi` yok). `kismi` şemaya girip alanlar doldurulduğunda **Kural-ozeti yeniden değişir** (celiski alanları özete girer): terfide `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile satır yeniden yenilenmelidir.
- Yöntem: `git archive HEAD` (b3adb81) scratch kopyasında `node scripts/kural-dogrula.mjs ../kurallar/ticari_ileti ../kurallar/e_ticaret ../kurallar/internet` (`--kapi` yok, `--siki` da denendi): 18 kural, 18 DEĞİŞMEDİ, 0 başarısız (alıntılar tohumda birebir; denetimin gerçekten alıntı sınadığı olumsuz kontrolle gösterildi: bir sözcüğü bozulmuş alıntı `alinti_bulunamadi` verdi). Scratch'te `node scripts/kurallar.mjs` derlemesi hatasız. Düzeltmeler `git show b3adb81` farkından okundu; yazarın raporunun yalnız `celiski_taramasi`/`celiski_notu` bölümü (koordinatör yönlendirmesiyle) okundu.

Bakılan ek kaynaklar (yeniden inceleme):
- Tohum 6502 m.3, m.11, m.15, m.48/6.

İnceleyen: claude-sonnet-5-5 · Yeniden inceleme tarihi: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 2 → 3; task-9-kararlar.md #4): `aracilik_hizmeti: true` → `tum[aracilik_hizmeti, b2c_satis]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` #4).
- Kapsam: yalnız `surum: 2 → 3` tetik geçişi (`aracilik_hizmeti: true` → `tum[aracilik_hizmeti, b2c_satis]`) ve `yukumluluk`un son cümlesi; dayanaklar, istisnalar ve AYM E.2024/187 notu değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay** (tek ön koşul-önerisi aşağıda: `b2c_satis` alan açıklaması; kural dosyası ve özeti etkilenmez).

1. **Uygulama alanıyla örtüşme.** 6502 m.48/5–6 "satıcı veya sağlayıcı adına **mesafeli sözleşme** kurulmasına aracılık eden aracı hizmet sağlayıcı"ya yöneliktir; mesafeli sözleşme tüketici işlemidir (m.48/1; m.3). Yalnız işletmeler arası (B2B) aracılık kapsam dışıdır; ilk incelemede bunu "fazla kapsama güvenli yön" diye kabul etmiştim, denetleyici kararı (#4) fazlalığı kaldırıyor ve kardeş mesafeli sözleşme kurallarıyla tutarlı: hukuken doğru.
2. **Fazla dar riski (asıl bulgu).** `b2c_satis` şemada ve araç şemasında **açıklamasız** (`PROFIL_ACIKLAMALARI`da yok; yalnız bool). Aracı için doğru okuma "aracılık ettiği satışlar tüketicilere yapılıyor"dur; ama "ben satıcı değilim, satıcılar satıyor" diye düşünen bir pazar yeri `b2c_satis: false` yazabilir. Motor deneyi (`{aracilik_hizmeti: true, b2c_satis: false}`): kural **ne yükümlülük ne koşullu** olarak döner: sessiz düşme; yani kuralın en çok hedef aldığı kitle yanlış tek bir beyanla kaybolur. Fikstür p03 (B2C pazar yeri, `b2c_satis: true`) ve p04 (B2B platform, `false`) niyeti gösteriyor ama profili dolduran ajan fikstüre bakmaz. **Öneri (şema işi; kural değişmez):** `PROFIL_ACIKLAMALARI.b2c_satis` eklensin (README "Profil şeması sürüm notları" uyarınca `proje-profili.schema.json`, `tipler.ts`, `zarf.py`, `gecerli_uyum.json`, `araclar.json` birlikte): "Proje kendisi ya da aracılık ettiği satıcılar yoluyla tüketicilere (ticari ya da mesleki olmayan amaçla hareket eden kişilere) mal/hizmet satıyor mu? Pazar yeri/platformda satıcıların tüketicilere satışı da true; yalnız işletmeler arasıysa false; emin değilseniz bilinmiyor." Bu yapılmadan onay "tetik hukuken doğru" demektir, "alan semantiği güvenli" demek değildir. (`aracilik_hizmeti` de açıklamasızdır; ancak adı aracılığı doğrudan söylediği için yanlış okunma olasılığı daha düşüktür.)
3. **Bilinmiyor → koşullu doğru.** `aracilik_hizmeti: true` + `b2c_satis` bilinmiyor → koşullu [b2c_satis] (deney: dönüyor); `aracilik_hizmeti: false` → dönmez (6502 m.48/5–6 aracıya özgüdür; kendi adına satış yapan mağaza aracı değildir).
4. **Metin yeni tetikle uyumlu.** Son cümle ("… tüketiciye yönelik satışa (b2c_satis) aracılık eden projeler içindir; yalnız B2B aracılık … kapsamında değildir") aracı için doğru okumayı yazıyor; yani alan tanımının eksiğini kural metni dolduruyor, ama yalnız kural döndüğünde görünüyor (bkz. 2). AYM E.2024/187 K.2026/42 (≈2/3/2027) notu ve `istisnalar` değişmedi; tarih yaklaştığında yeniden doğrulama (önceki not) geçerli.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; yukarıdaki "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Önceki karar (fc1a841, tetik geçişi incelemesi): onay

Gerekçe: B2B-yalnız aracılığın 6502 m.48/5–6 dışında kalması doğru; tetik, bilinmiyor/false davranışı ve metin uyumlu; alıntılar DEĞİŞMEDİ. Tek öneri (kural dışı): `b2c_satis` için alan açıklaması (aracılık ettiği satıcıların tüketici satışını da kapsasın), aksi hâlde yanlış `false` beyanı kuralı sessizce düşürür.

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); düzelten: ayrı ajan (`e9fb6e9`). Kapsam: bu kuralın YAML'ı değişmedi (`Kural-ozeti` aynı: `2d07610d…`); yalnız profil şeması açıklamaları (`PROFIL_ACIKLAMALARI.b2c_satis`, `PROFIL_ACIKLAMALARI.aracilik_hizmeti`; zod, `proje-profili.schema.json`, `araclar.json`) yeniden incelendi.
- Önceki turda `b2c_satis` ve `aracilik_hizmeti` için şemada hiç açıklama olmadığını, bu yüzden `{aracilik_hizmeti: true, b2c_satis: false}` profilinde kuralın ne yükümlülük ne koşullu ne kapsam dışı döndüğünü (sessiz düşme) bulmuştum. **Uygulandı:** `b2c_satis` "kendisi ya da üzerindeki satıcılar aracılığıyla tüketicilere satış ... pazaryerinde satıcıların tüketicilere satışı da true'dur" diyor ve `aracilik_hizmeti` true + `b2c_satis` false durumunda 6502 m.48 kuralının dönmediğini açıkça yazıyor; `aracilik_hizmeti` açıklaması ayrıca `b2c_satis: true` gerektiğini söylüyor. Üç yerdeki (zod, JSON Şema, `araclar.json`) metin aynı; eşdeğerlik testi bunu sınıyor. Motor deneyi (`e9fb6e9` derlemesi): aracılık + B2C true → kural yükümlülük; aracılık true + B2C bilinmiyor → koşullu [`b2c_satis`]; aracılık true + B2C false → dönmüyor (artık şemada belgeli). Hukuken doğru: 6502 m.48/f5–6 tüketici işlemlerine özgüdür.
- **İsteğe bağlı (bloklamaz):** `aracilik_hizmeti` açıklamasındaki "6563 aracı hizmet sağlayıcı kuralları yalnız bu alana bağlıdır" cümlesi hafif aşırı: `e_ticaret.kayit.bilgi_belge_saklama` (6563 m.11/3) `herhangi[elektronik_ticaret, aracilik_hizmeti]` ile de tetikleniyor; "yalnız" yerine "6563 aracı hizmet sağlayıcıya özgü kurallar bu alanla başlar" daha doğru. Ayrıca iki açıklama toplam yaklaşık 1,3 KiB ekliyor (tel baytı tavanı 12 288 → 13 824); fazla uzun bulunursa kısaltılabilir.

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok.

## Karar: onay

Gerekçe: kural değişmedi (onay yerinde); önerdiğim şema açıklamaları (`b2c_satis`, `aracilik_hizmeti`) uygulanmış ve sessiz düşmeyi belgeliyor; gerekli kalan öneri yok.

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra değişen tek yer: yönetmelik cümlesinin parantezi ("metni bu katalogda doğrulanmadı"). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `8e07f6cb5c594ee4854c5f136301371d878980c4c4167cb5bc95b06172c58050` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Söz doğru.** Ayrıntıyı yönetmeliğe 6502 m.48/5, m.48/6-b ve m.48/7 bırakır; katalogda bu yönetmeliğe dayanan doğrulanmış alıntı yoktur. "Metni" sözü hemen önceki "yönetmelikte"yi karşılar.
2. **Yanlış iş riski yok.** Ajan, sistemin hangi talep ve bildirimleri kapsayacağının bu kuraldan çıkmadığını görür.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): (1) "yükümlülüğü kaldırmaz" yerine "yalnız bu iki bendi daraltır" yazılabilir: istisnaya giren durumda (b) ya da (d) bendindeki sorumluluk doğmaz. "Kısmî ayrık" sözü bunu bugün de sezdirir. (2) `celiski_notu.not` içindeki "kapı" iç sözcüktür.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48/5–7; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Anayasa Mahkemesi kararı okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki önerisinden doğdu; metni yazan başka ajandır.
- Kapsam: surum 4'ten sonra değişen iki söz: istisna cümlesindeki "yalnız bu iki bendi daraltır" ve `celiski_notu.not` alanındaki "Bedesten'de içtihat taraması yapılmadı". Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `bf2a5e755ec8234a8d3c8e4d5ab16f297bae9081ec1d7b88d6c405b74507130e` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **"Yalnız bu iki bendi daraltır" doğru.** 6502 m.48/6'da "hariç olmak üzere" sözü yalnız (b) ve (d) bentlerinde geçer; (a), (c), (ç), (e) ve (f) bentlerinde ayrık yoktur.
2. **Kuralın kalanı Kanuna uyuyor.** Sistem yükümlülüğü m.48/5, sorumluluk bentleri m.48/6 ile örtüşür. Yalnız işletmeler arası aracılığın dışarıda kalması m.48/1'deki tüketici ölçütünden çıkar.
3. **(d) bendindeki iptal bilgisi** ikincil kaynaklıdır ve metinde böyle işaretlidir; karar metni burada da okunmadı.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.11, 15, 48; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Anayasa Mahkemesi kararı okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Bu inceleyen kuralı önceki turlarda incelememişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 5'ten sonra (ara surum 6 onaylanmamıştı) değişen yerler: kapsam dışı sözleşmeler ve adresteki metnin tarihi eklendi, ayrıntıların Yönetmelikteki yeri yazıldı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `5b2adb057b7aa4b6e20513629b84ddd6a867e0ddddc7f3aa8f12a9c91d8543a1` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek de Yönetmelik m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Cümle listenin tamamına gönderir, örnekleri tam liste gibi sunmaz. Adresteki metnin 10/8/2024 tarihli olduğunu ve 1/1/2026'da yürürlüğe giren değişikliğin orada olmadığını söyler; değişikliğin kaynağının ikincil olduğunu da yazar. Cümle dört mesafeli sözleşme kuralında bire bir aynıdır.
2. **Ayrıntıların yeri.** Ön bilgilendirme Yönetmelik m.5–8'de, aracının kuracağı sistem m.12/A'dadır; sistemin karşılayacağı talep ve bildirimler m.12/A-1'de sayılır. Metin m.5/1-g ve k'nin sonradan değiştiğini söyler.
3. **Kuralın kalanı.** Sistem kurma yükümlülüğü 6502 m.48/5'le, sorumluluğun yedi bendi m.48/6'nın (a)–(f) bentleriyle yeniden karşılaştırıldı; fark yok. İki kısmî ayrık ve iptal notu değişmedi.

Ceza metinde yazmaz; sistem için 6502 m.77/14, sorumluluk için m.77/1-a kapsam belgesinin cezalar satırındadır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.11, 15, 49; Yönetmelik m.2, 5–8, 12/A. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.2, 3, 48, 49, 77; Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 10/8/2024-32628; tamamı okundu; 24/5/2025-32909 değişikliği bu metinde yok, ne getirdiği ikincil kaynaktan biliniyor). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 8 metnini yazan ajandan ayrıdır. Bu inceleyen surum 8'e bulgu yazmadı. Yazarın raporu okunmadı; bu nota bıraktığı bekleme bölümü okundu, yerini bu bölüm aldı.
- Kapsam: surum 7'den sonra yalnız `yukumluluk` değişti: kapsam cümlesi, m.5/1-g ve k'nin değişme günü, iade masrafı. Başka alanın değişmediği `e905b8b6` ile alan karşılaştırmasıyla görüldü. Yönetmelik hakkındaki her cümle, anılan madde metinde açılarak denetlendi.
- İncelenen özet: `37d13b5aca6929a8dd567a9276aef5d504811c76a8495880c42bc382d5ab8edf` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Adresteki metnin eski olduğu sözü kalktı: resmî birleştirilmiş metinde 1/1/2026 değişikliği vardır, m.2/2 ise önceki metinle aynıdır.
2. **Ayrıntıların yeri.** Ön bilgilendirme m.5–8'de, aracının sistemi m.12/A'dadır. (g) ve (k) bentleri 24/5/2025-32909 ile değişti, 1/1/2026'da yürürlüğe girdi (dipnot 4).
3. **İade masrafı.** m.12/5'in iki durumu da yazılıdır: belirtilen taşıyıcıyla iade ve taşıyıcının hiç belirtilmemesi.
4. **Aracının payı.** m.12/5'in son cümlesi, taşıyıcı bilgisinin ön bilgilendirmede yer almaması ya da taşıyıcının şubesinin olmaması aracıdan kaynaklanıyorsa «söz konusu masraf ve yükümlülükleri» aracıya yükler. Kural ikisini de (masraf ve malın aldırılması) ve «aracıdan kaynaklanıyorsa» koşulunu yazıyor.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): aracı, işlem kayıtlarını üç yıl tutar (m.12/A-5, m.20/2). Kural kayıt ödevini söylüyor ama süreyi yazmıyor; (c) bendine «üç yıl (Yönetmelik m.12/A-5)» eklenebilir.

(d) bendindeki Anayasa Mahkemesi iptali bu turda incelenmedi; metindeki ikincil kaynak kaydı sürüyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.11, 15, 49; Mesafeli Sözleşmeler Yönetmeliği m.2, 5–8, 12, 12/A. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`), mevzuat.gov.tr'nin birleştirilmiş metni, 2026-12-28'de alındı; işlenmiş son değişiklik 24/5/2025-32909 (dipnot 4: yürürlük 1/1/2026); tamamı okundu. 10/8/2024-32628'e kadar işlenmiş önceki metin (2026-12-22'de kapıdan alındı) ile satır satır karşılaştırıldı: değişen yerler m.5/1-g ve k, m.12/4–5, m.13/3, m.15/1-ı, i, j ve k, dipnot 4 ve değişiklik tablosudur. Kanuna dayanan cümleler ve alıntılar değişmediği için 6502 bu turda yeniden okunmadı; `kural-dogrula` koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28

## Bağımsız yeniden inceleme (surum 9)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 9 metnini yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- Kapsam: surum 8'den sonra yalnız `yukumluluk` değişti: üç yıllık kayıt, kamu platformu ayrığı ve on yıllık süreye gönderme eklendi. Başka alanın değişmediği `5b7c1bd5` ile farkta görüldü. Kuralın bütünü de Kanunun ve Yönetmeliğin metniyle karşılaştırıldı.
- İncelenen özet: `289f9dc92e115aad55f51f4d6218b7cc003c1adfcbebe4bcdd10af6e9d0b72fd` (`kurallar.mjs --ozet` çıktısı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Üç yıl aracıyı bağlar.** Mesafeli Sözleşmeler Yönetmeliği m.12/A-5 ve m.20/2 süreyi aracı hizmet sağlayıcıya, tüketicinin satıcı veya sağlayıcıyla yaptığı işlemlerin kaydı için koyar. Kural süreyi 6502 m.48/6-c'deki kayıt ödevine bağlıyor; ikisi aynı kayıttır.
2. **Ayrık koşullarıyla yazılmış.** m.20/2'nin son cümlesi yalnız abonelik sözleşmesi için ve yalnız ortak kamu elektronik platformunda görevi satıcı veya sağlayıcıya verir. İki koşul da metindedir.
3. **On yıl ayrıca işler.** 6563 m.11/3 aracı hizmet sağlayıcıyı da on yılla bağlar. Anılan kural `aracilik_hizmeti: true` olan her projede bu kuralla birlikte döner; üç yılın sonunda silme sonucu çıkmaz.
4. **Tetik değişmedi.** Pazaryerinde döner; işletmeler arası pazaryerinde, mağazada, yazılım aboneliğinde, cüzdanda ve bankada dönmez. Tüketici satışı `false` yazılan ilan sitesinde de dönmez.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

1. (d) bendindeki iptal notu eskidi. 6502'nin 2026-12-28'de alınan resmî birleştirilmiş metni iptali 14 numaralı dipnotta yazıyor ve yürürlük gününü kesin veriyor: 2/3/2027. «yalnız ikincil kaynaklarla doğrulandı», «karar metni resmî kaynaktan açılmadı» ve «yaklaşık» sözleri buna göre yenilenmeli; aynı söz `celiski_notu`nda ve ikinci istisnanın özetinde de geçiyor. Karar metninin kendisi hâlâ okunmadı.
2. «on yıllık süre ayrıca işler» yerine «iki süre de dolmadan silinmez» daha açıktır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.11, 15, 49; Mesafeli Sözleşmeler Yönetmeliği m.2, 5–8, 12, 12/A, 20. Bunlar değişirse kuralın parmak izi bunu göstermez.

Bakılan kaynaklar: yerel CC0 tohum (commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48, 77; 6563 m.11. 6502'nin 2026-12-28'de alınan güncel metni (m.48 tohumla satır satır aynı). Mesafeli Sözleşmeler Yönetmeliği'nin aynı gün alınan resmî birleştirilmiş metni, son değişiklik 24/5/2025-32909; tamamı okundu. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. İçtihat taranmadı, `kismi` sürüyor. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28

## Bağımsız yeniden inceleme (surum 10, ikinci tur)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); metni yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- İncelenen özet: `97fd3200dea34ff66e0fd244be348e04d2b17068f5680131458e92b240107d95` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Surum 9'dan bu yana değişen: iptal notu, `celiski_notu`, istisna özeti ve «iki süre de dolmadan silinmez». İptal edilen ibare «…ile 11 inci…» ve yürürlük 2/3/2027 dipnot 14 ile aynı; dipnotun söylemediği şey söylenmiyor.

Kuralın bütünü m.48/5–7 ve Mesafeli Sözleşmeler Yönetmeliği m.2, 5, 6, 11, 12, 12/A, 20 ile karşılaştırıldı; (a)–(f) bentleri, iki kısmî ayrık, üç yıllık kayıt ve abonelik ayrığı, iade masrafı doğru.

Tetik (`aracilik_hizmeti` ve `b2c_satis`, ifade elle yürütüldü): tüketiciye satan pazaryeri döner; işletmeler arası pazaryeri dönmez; yalnız ilan sitesi döner, ilk cümle «sözleşme kurulmasına aracılık eden» koşulunu taşır; kendi mağazasında satan firma ve yazılım aboneliği satan firma dönmez; aracılığı olmayan cüzdan ve banka dönmez.

Bloklamayan bulgular (Minor): Yönetmelik m.5/7 veri girişini aracı yaparsa «verilerin doğruluğundan» da sorumlu tutar; m.12/A-2 gelen talebin satıcıya derhâl iletilmesini, m.11/5 cayma beyanının ulaştığı teyidinin derhâl verilmesini ister. Üçü de metinde yok (metin m.12/A'ya gönderiyor).

Bakılan kaynaklar: 6502 sayılı Kanunun 2026-12-28'de alınan resmî metni (m.3, 11, 15, 48, 49, 73/A, 77, geçici maddeler, dipnot 13–14); Mesafeli Sözleşmeler Yönetmeliği'nin resmî birleştirilmiş metni, son değişiklik 24/5/2025-32909 (tamamı). İçtihat ve Kurul kararı taranmadı; `celiski_taramasi: kismi` yalnız eldeki mevzuat metinleriyle yapılan karşılaştırmadır. Hiçbir siteye gidilmedi.
