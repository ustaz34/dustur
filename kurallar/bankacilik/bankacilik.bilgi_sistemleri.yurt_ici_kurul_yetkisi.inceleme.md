# İnceleme: bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi

Kural-ozeti: e4bcd9e273a6d93917c0db553aff17e664591051cc93d239d757caca9e8042dd

## Kapsam ve tetik

Tetik `sektor: bankacilik`. Kural doğrudan bir yükümlülük değil, **Kurulun yetkisini** anlatır; yükümlülük, Kurulun bu yetkiyle çıkardığı düzenlemeden doğar. Bu yapı doğru kurulmuş ve metin bunu açıkça söylüyor ("Kanun bilgi sistemlerinin yurt içinde bulundurulmasını kendisi doğrudan emretmez").

**Sorulan: bankacılıkta yurt içi saklama zorunluluğu kanunda mı, yönetmelikte mi?** Üç katman var:
1. **Kanun (5411 m.73/3 ve /5)**: yetki. Kurul, ekonomik güvenlik değerlendirmesi sonucu müşteri/banka sırrı niteliğindeki verinin yurt dışındaki üçüncü kişilerle paylaşımını/aktarımını yasaklamaya ve bankaların bilgi sistemleri ve yedeklerinin yurt içinde bulundurulması hususunda karar almaya yetkilidir (tohum, birebir). m.73/5 (7222 ile ek fıkra): paylaşım/aktarımın kapsam, şekil, usul ve esaslarını belirleme ve sınırlama yetkisi. Kanun kendisi "yurt içinde bulundur" demez: kuralın bu tespiti doğru.
2. **Yönetmelik (bağlayıcı kural burada)**: Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (Resmî Gazete 15/3/2020, sayı 31069). İkincil kaynaklardan (Kaya derlemesi PDF'i doğrudan okundu; alomaliye yayım metni özeti; ikisi uyumlu) m.25: (1) "Bankaların birincil ve ikincil sistemlerini yurt içinde bulundurmaları zorunludur." (2) birincil sistemlerin her türlü yedeği ikincil sistem sayılır; (3) bankacılık faaliyeti taşımayan banka içi mesajlaşma/piyasa izleme gibi sistemler kapsam dışıdır (sır/hassas veri işlenmemesi koşuluyla); (4) yurt dışı bağlantılar kesilse bile yurt içindeki sistemlerle faaliyet sürdürülebilmelidir; (5) birincil/ikincil sistemler kapsamındaki faaliyet için **dış hizmet ya da bulut hizmeti** alınırsa **hizmet sağlayıcının o hizmet için kullandığı sistemler ve yedekleri de yurt içinde bulundurulur**. m.29/11: bulut hizmeti kullanılabilir; birincil/ikincil sistemler için yalnız tek bankaya tahsisli özel bulut modeli, topluluk bulutu ise Kurul iznine tabi. Aynı "yurt içi" hükmü Bankaların İç Sistemleri ve İçsel Sermaye Yeterliliği Değerlendirme Süreci Hakkında Yönetmelik m.11/4'te de var (Kaya derlemesi). Alomaliye'ye göre Bilgi Sistemleri Yönetmeliği m.2 uyarınca 5411 m.93'e dayanır (m.73'ü anmaz).
3. **Kurul kararları**: bu incelemede bulunamadı, bakılmadı.

Yani bankacılıkta yurt içi saklama zorunluluğu **yönetmelik düzeyindedir**; kanun yalnız yetkiyi verir. Ve bu zorunluluk bir bankaya hizmet veren yazılım/bulut sağlayıcısını **doğrudan** etkiler: m.25/5 uyarınca banka onun sistemlerini yurt içinde tutturmak zorundadır; yurt dışı bir bulutta çalışan birincil sistem bileşeni, sözleşme ne derse desin, bankanın yükümlülüğünü ihlal ettirir (inceleyen yorumu).

**Rol (kısaca):** Yetkinin muhatabı bankalardır; bankaya hizmet veren proje yetki cümlesinin muhatabı değil, ama m.25/5 gereği bankanın yükümlülüğü ona yansır. Rol tartışması için bkz. `bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi` notu.

**Motorun veri yeri hesabı (tasarım bulgusu):** `veri_yeri_etkisi: kosullu` bu kural için doğrudur (kanun yetkisi, emir değil). Ancak motor yalnız taslak olmayan kuralları işler (`DONEN_DURUMLAR`; taslak, `veri_yeri` bekleyenlerine bile alınmıyor). Bu yüzden `sektor: bankacilik` bir projede `veri_nerede_durabilir` yanıtı iki `kosullu` kuraldan `kosullu` çıkar; bağlayıcı yönetmeliği temsil eden `yurt_ici_zorunlu` taslak kural hiç görünmez, `ilgili` alanı da çıktıya yazılmaz (`kayitUret`). Sonuç "serbest" değildir (yanlış güvence yok) ama yurt içi zorunluluğun varlığı sessizce eksik kalır. Çözüm yolları: (i) bu kuralın metni yönetmeliği adıyla anar (aşağıda), (ii) taslak yönetmelik kuralı kaynak gelince hızla doğrulanır, (iii) ürün kararı olarak motor, tetiği doğru çıkan taslak `veri_yeri_etkisi` kurallarını "bekleyen" sayıp daha kısıtlayıcıysa sonucu `belirlenemedi` yapabilir (spec "taslak asla yükümlülük olarak dönmez" ilkesiyle çelişmez; yalnız gerekçe kimliği çıkar). (iii) koordinatörün spec kararıdır, bu notta öneri olarak kalır.

## Özet ve parametreler

`yukumluluk`: m.73/3'ün iki yetki cümlesi ve m.73/5 birebir özetlenmiş ("ekonomik güvenliğe ilişkin yapacağı değerlendirme neticesinde", "yasaklamaya", "yurt içinde bulundurulması hususunda karar almaya yetkilidir", "kapsam, şekil, usul ve esasları belirlemeye veya bunlara ilişkin sınırlamalar getirmeye"). Üç dayanak tohumda birebir; fıkra atıfları (f3, f5) Kanunun kendi şerhleriyle uyumlu ("Değişik üçüncü fıkra", "Değişik dördüncü fıkra", "Ek fıkra"). Parametre yok: doğru.

Düzeltilecek yerler: "(bkz. ilgili taslak kural)" göndermesi kullanıcıya görünmeyen bir kurala işaret ediyor (taslak dönmez; `ilgili` yanıta girmez); göndermenin yerine yönetmeliğin adı yazılmalı. "Kurulun bu yetkiyle çıkardığı düzenleme ve kararlar (kanun tohumunda yoktur) ayrıca doğrulanmalıdır" doğru ama ajanı hangi metne bakacağı konusunda boşta bırakıyor; ad ve madde bellidir (yukarıda).

## Normlar hiyerarşisi

Kanun m.73 → yönetmelikler (Bilgi Sistemleri Yön. m.25, m.29/10–11; İç Sistemler Yön. m.11/4; Sır Paylaşımı Yön. m.6/11 yurt dışı paylaşımda karşılıklılık ve Kurul yasağı) → Kurul kararları. Üst norm Kanun yurt içi emri koymadığı için yönetmelik bağımsız bir emir getiriyor gibi görünebilir; yetki bakımından m.73/3–5 ve m.93 çerçevesinde olduğu düşünülür (m.73/3'ün "karar" ifadesi yönetmelik biçimini dışlamaz; kapıdan metin gelince yeniden tartılmalı). Çelişen üst norm görülmedi. Finansal kiralama/faktoring şirketleri (Tebliğ m.15/2) ve ödeme/elektronik para kuruluşları (TCMB Yönetmeliği) için benzer ayrı yurt içi hükümleri vardır (Kaya derlemesi); bu kural onlara uygulanmaz ve katalogda karşılıkları yok.

Zaman: Bilgi Sistemleri Yönetmeliği 15/3/2020 tarihli; yürürlük maddesinin (m.46) 20/6/2020 tarihli RG 31161 ile değiştirildiği arama sonucunda görüldü (açılmadı); m.25/m.29 için sonraki değişiklik bulunamadı ama tarandı da denemez (bakılmadı).

## İçtihat ve Kurul kararları

Yurt içi saklama/m.73/3–5 yetkisine ilişkin Yargıtay, Danıştay, AYM ya da Kurul kararı bu incelemede bulunamadı; Bedesten/kapı yok, bakılmadı. 5411 değişiklik tablosunda m.73 için AYM iptali yok (tohum `mevzuat.parquet`). KVKK Kurul 2020/559 (AB'deki bulut sunucu; açık rıza ve m.9 üzerinden) arama sonucunda göründü; banka sırrı rejimini değerlendirmediği için bu kural için emsal sayılmaz. `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

- Kaya, Mehmet Bedii, veri lokalizasyonu derlemesi (yukarıda): bankacılık, ödeme kuruluşları, finansman şirketleri, SPK, Genelge 2019/12 hükümlerini tablolaştırır; 6698 m.9'daki 2024 serbestleşmesinin sektörel yerelleştirme hükümlerini değiştirmediğini vurgular. https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf
- Okumuş – Bada (18/9/2020, muhasebenews): 7222 sonrası birincil/ikincil sistemler ve dış hizmet/bulut; Yönetmelik m.25 özeti. https://www.muhasebenews.com/bankacilik-mevzuatinda-veri-aktarimi-ve-saklanmasina-dair-yeni-duzenlemeler/

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5411 m.73; kural-dogrula DEĞİŞMEDİ (2026-12-21). `mevzuat.parquet` `dipnotlar`/`degisiklik_tablosu`/`tertip` (5411: `tertip 5`; 7222 m.73 değişikliği 25/2/2020): https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Kaya derlemesi PDF (doğrudan okundu): Bilgi Sistemleri Yön. m.10, m.25, m.29; İç Sistemler Yön. m.11/4; Genelge 2019/12 m.1, 3, 20: https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf (erişim 2026-12-21)
- alomaliye, Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik, RG 15/3/2020 (WebFetch özeti; m.25 ve m.29 fıkraları, m.46 yürürlük, m.2 dayanak): https://www.alomaliye.com/2020/03/15/bankalarin-bilgi-sistemleri-ve-elektronik-bankacilik (erişim 2026-12-21)
- Arama sonucu özeti (açılmadı): 20/6/2020 tarihli değişiklik (RG 31161) https://www.resmigazete.gov.tr/eskiler/2020/06/20200620-1.htm ; alomaliye 20/6/2020 sayfası.
- mevzuat.gov.tr, resmigazete.gov.tr, bddk.org.tr ve diğer *.gov.tr sitelerine gidilmedi (bir arama sonucundaki .gov.tr adresine yanlışlıkla bir kez erişim denendi: DNS hatası verdi, içerik alınmadı, kaynak olarak kullanılmadı).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Kural hukuken doğru ve hiçbir yerde "serbest" demiyor; ama bankacılık veri yeri sorusunda en kritik norm (Bilgi Sistemleri Yönetmeliği m.25: birincil/ikincil sistemler ve dış hizmet/bulut sağlayıcısının sistemleri yurt içinde) kullanıcıya hiçbir yoldan görünmüyor: taslak kural dönmüyor, `ilgili` çıktıya girmiyor, bu kuralın metni de yalnız "ilgili taslak kural" diyor. Kullanıcıya düşen "koşullu" sonuç gerçeğin altında kalıyor.

Somut değişiklik (`surum: 2`; yalnız `yukumluluk` son iki cümlesi; dayanaklar, `veri_yeri_etkisi: kosullu`, `tetik` değişmez):

"Kanun bilgi sistemlerinin yurt içinde bulundurulmasını kendisi doğrudan emretmez; bunu Kurulun karar ve düzenlemesine bırakır. Bu nedenle bu kural tek başına 'yurt dışında barındırma serbest' sonucuna dayanak olamaz. Kurulun düzenlemesi ayrıca vardır: Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (Resmî Gazete, 15/3/2020, sayı 31069) bankaların birincil ve ikincil sistemlerinin yurt içinde bulundurulmasını (m.25) ve dış hizmet ya da bulut hizmeti alınması hâlinde hizmet sağlayıcının kullandığı sistemler ile yedeklerinin de yurt içinde bulundurulmasını öngörür; sır niteliğindeki bilgilerin paylaşım ve aktarımına ilişkin usul ve esaslar ise 'Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik'tedir. Bu yönetmeliklerin metni bu katalogda doğrulanmamıştır (ikincil kaynaklardan bilinmektedir); kapıdan alınmadan somut bir yurt içi/yurt dışı sonucu çıkarılamaz, ancak bankacılık sektöründe 'serbest' sonucuna da varılamaz."

Ek: `ilgili`ye `bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari` eklenir (dış hizmet kolu). Kalıcı çözüm olarak `taslak` yönetmelik kuralının kaynağı öncelikle kapıdan alınmalı (bkz. o kuralın notu). `celiski_taramasi: yapilmadi` kalır.

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu**

1. Yönetmelik m.25'i adıyla anan metin: UYGULANDI. Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (RG 15/3/2020, sayı 31069) birincil/ikincil sistemleri (m.25) ve dış hizmet/bulut sağlayıcısının sistemlerini anıyor; Sır Paylaşımı Yönetmeliği anılıyor; "metni bu katalogda doğrulanmamıştır … ancak 'serbest' sonucuna da varılamaz" ifadesi doğru yönde. Kanunun yurt içini doğrudan emretmediği (Kurul kararına bıraktığı) vurgusu korunmuş.
2. Muhatap cümlesi: UYGULANDI ("Yetkinin muhatabı bankalardır; bankaya yazılım, bilgi sistemi, barındırma ya da bulut hizmeti veren proje, bankanın dış hizmet/bulut hizmeti alımına ilişkin yükümlülükleri yoluyla etkilenir").
3. `ilgili` + destek_hizmeti: UYGULANDI. `veri_yeri_etkisi: kosullu` korunmuş (doğru: kanun kendisi yasaklamıyor, yetki veriyor).

**Yeni hukuki hata bulunamadı.** Dayanak alıntıları DEĞİŞMEDİ (tohum). Satıcı kitlesi için Ş4 bu kuralda da geçerli (bkz. müşteri sırrı kuralının notu): kuralın asıl okuyucusu, yönetmelik yoluyla etkilenen bulut/barındırma satıcısıdır ve bugün `sektor: bankacilik` tetiği onu görmez.

**Ödeme alanları (Ş1, Ş2, Ş3, Ş11) — 6493 sayılı Kanun (tohum `maddeler.parquet`, birebir okundu); bu turda 6493 kuralı incelemede değil, yalnız alan istekleri değerlendirildi**

Bu kuralın bankacılıktaki karşılığı Kurul yetkisidir (Kanun yurt içini emretmez); 6493'te durum farklıdır: m.23/1 belge/kayıtların on yıl yurt içinde saklanmasını (sistem işleticisi, ödeme kuruluşu, elektronik para kuruluşu için) ve sistem işleticisinin bilgi sistemleri ile yedeklerinin yurt içinde tutulmasını KANUNUN KENDİSİ emreder; ödeme/elektronik para kuruluşunun bilgi sistemleri için "usul ve esaslar Bankaca belirlenir". Ayrım, yazarın `odeme.kayit.yurt_ici_saklama` ve `odeme.bilgi_sistemleri.banka_usul_esaslari` kural ayrımıyla uyumlu.

- **Ş1 `odeme_hizmeti_sunma`: GEREKLİ, tanım şartıyla yeterli.** Mevcut `odeme_alma` ve `sektor: fintech_odeme` lisans tetiği için yetersizdir: ödeme alan ya da lisanslı bir ödeme kuruluşunun API'sini kullanan proje ödeme hizmeti SUNMAZ; fintech sektörü etiketi hem entegratörü (fazla) hem sektörünü başka yazan pazaryerini (eksik) yakalar. Hukuki ölçüt m.12/1 (a–ğ) hizmetleri ve m.12/2 istisnalarıdır (özellikle ğ: fon sahibi olmayan teknik hizmet sağlayıcı; h: sınırlı ağ; b: ticari temsilci). Bu istisnalar alan açıklamasına yazılmalı; `bilinmiyor` varsayılan kalmalı ve `lisans_gerektirir: true` kuralları yalnız açık `true` ile dönmeli. Dayanak notu: m.12/1 yalnız kapsam tanımıdır; yasak/izin m.13/2 ("Banka ve ödeme hizmeti sağlayıcısı dışındaki kişiler ödeme hizmeti sunamazlar") ve m.14/1 (ödeme kuruluşu Bankadan izin almak kaydıyla faaliyette bulunur) ile m.15'tedir; yaptırım m.28/1 (izinsiz faaliyet: 1–3 yıl hapis ve beş bin güne kadar adli para cezası) ve m.27 (idari para cezası). İsimlendirme uyarısı: 6493'te "Banka" TCMB'dir (m.3/1-b), 5411'in bankası değil; `odeme_hizmeti_banka_izni` adı bu yüzden bankacılık kurallarıyla karışır, "tcmb" ile adlandırılmalı.
- **Ş2 `elektronik_para_ihraci`: GEREKLİ** (m.18/1: banka, PTT ve izinli elektronik para kuruluşu dışındakilere yasak; m.18/2 izin; m.18/5: yalnız kendi mağaza/hizmet ağında kullanılan ön ödemeli araçlar kapsam dışı: kapalı devre `false`). Ayrı izin rejimi olduğu için Ş1'den ayrı kavram; ancak Ş1/Ş2/Ş3 üç ayrı boolean yerine tek dizi alanında (`odeme_faaliyetleri`, `icinde` ile; `internet_hizmet_rolleri` emsali) toplanabilir: hukuken fark etmez, profil şişmez.
- **Ş3 `odeme_sistemi_isletme`: hukuken doğru, bu aşamada GEREKLİ DEĞİL.** m.4/1 ve m.5/1: sistem işleticisi yalnız Banka (TCMB) ve izin alanlardır; m.5/6 TCMB'nin işlettiği sistemlere uygulanmaz. Hedef kitle bir avuç kuruluş; kural yazılmadan alan açmak maliyetli. Kural gelince eklenebilir.
- **Ş11 `odeme_faaliyet_izni`: GEREKLİ DEĞİL, yararlı.** İzinli kuruluşa "izin alın" demeyi önler; beyana dayalıdır, doğrulanamaz. Kabul edilirse yalnız yanıtın tonunu değiştirmeli (izin varsa "izninizi ve bildirim yükümlülüklerinizi koruyun"), `lisans_gerektirir` kuralının yokluğunu uygunluk gibi sunmamalı.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Önceki karar (`sektor: bankacilik` tetiği, surum 2): onay

Gerekçe: Önceki turdaki bulgu (yönetmelik m.25'in adıyla anılması, muhatap cümlesi, `ilgili`) uygulandı; metin yönetmeliklerin doğrulanmadığını açıkça söylüyor ve "serbest" sonucunu da engelliyor; `veri_yeri_etkisi: kosullu` doğru. Ödeme alanı (Ş1–Ş3, Ş11) ve Ş4 değerlendirmeleri yukarıdadır. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 2 → 3; sema-istekleri.md Ş4): `sektor: bankacilik` → `herhangi[{sektor: bankacilik}, {banka_hizmet_saglayicisi: true}]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `sema-istekleri.md` Ş4/Ş5 ve `task-9-kararlar.md` "İniş ekleri" #2).
- Kapsam: yalnız `surum: 2 → 3` tetik geçişi (`sektor: bankacilik` → `herhangi[sektor: bankacilik, banka_hizmet_saglayicisi: true]`); `yukumluluk` (yetki + yönetmelik işaretçisi) ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 5411 m.73/3 Kurula (BDDK Kurulu) sır niteliğindeki verinin yurt dışına aktarımını yasaklama ve bankaların bilgi sistemleri ile yedeklerinin yurt içinde bulundurulmasına karar verme **yetkisi** tanır; yetkinin muhatabı bankalardır ama etkisi bankaya sistem/barındırma/bulut sunan kuruluşa dolaylı olarak (bankanın dış hizmet yükümlülükleri yoluyla; Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Yönetmeliği m.25, RG 15/3/2020-31069; ikincil, kapıdan doğrulanmadı) ulaşır. Kuralın metni tam bunu yazıyor ("bankaya yazılım, bilgi sistemi, barındırma ya da bulut hizmeti veren proje … etkilenir"): eski tetikle kaçan kitle tam olarak bu kitleydi; yeni kol uygun.
2. **Fazla geniş mi?** Tetikten çok metin belirleyici: kural satıcıya yükümlülük değil, "karşı taraf" bilgisi veriyor ve "tek başına 'yurt dışında barındırma serbest' sonucuna dayanak olamaz" ihtiyatını taşıyor; sonuç `veri_yeri_etkisi: kosullu` (kanun düzeyinde doğru; bağlayıcı `yurt_ici_zorunlu` yönetmelik düzeyindedir ve taslak kuralda bekliyor). Aşırı kapsama değil.
3. **Bilinmiyor → koşullu doğru.** `musteri_sirri` notundaki davranışın aynısı (deney: saas + `banka_hizmet_saglayicisi` bilinmiyor → koşullu; true → yükümlülük; `sektor: bankacilik` → yükümlülük). Banka tedarikçisi profilinde (`banka_hizmet_saglayicisi: true`) `veri_nerede_durabilir` yanıtı `belirlenemedi` çıkıyor (gerekçe: bu kural, `musteri_sirri`, aktarım kuralları, `odeme.kayit.yurt_ici_saklama` bekleyeni); taslak `bankacilik.bilgi_sistemleri.yonetmelik_yurt_ici_saklama` hiç görünmüyor: bu bilinen tasarım kararıdır (taslak asla yükümlülük olarak dönmez), kuralın "serbest sonucuna varılamaz" cümlesiyle tutarlı.
4. **Metin yeni tetikle uyumlu.** "Yetkinin muhatabı bankalardır; bankaya … hizmet veren proje … etkilenir" cümlesi satıcı kolunu zaten yazıyordu; Kurul yetkisi/yönetmelik ayrımı ve "doğrulanmadı" notları doğru. Alıntılar DEĞİŞMEDİ. Not (bu inceleme dışı): taslak `yonetmelik_yurt_ici_saklama` kuralının tetiği de aynı biçimde değişti (surum 3); taslak kaldığı sürece dönmez; terfi sırasında kapsam cümlesi (m.25/3, ikincil) gerekir (YAML yorumunda yazılı).
5. Çelişki taraması `kismi`; bu turda yeni içtihat aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: Kurul yetkisinin etkisi bankaya sistem/bulut sunan kuruluşa yönetmelik yoluyla ulaşır ve kural metni bunu söylüyor; `banka_hizmet_saglayicisi` kolu eski tetiğin fazla darlığını gideriyor; `kosullu` veri yeri kanun düzeyinde doğru; bilinmiyor → koşullu doğru; alıntılar DEĞİŞMEDİ.

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra değişen tek söz: yönetmelikler için "resmî kaynaktan okunmadan" (eskisi "kapıdan alınmadan"). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `80135d967ce7bfd5c385f069e5f8ae570e843fac778d928772a124d4c11e0491` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kurulun yetkileri Kanuna uyuyor.** 5411 m.73/3 Kurula iki yetki verir: sır niteliğindeki verinin yurt dışındaki üçüncü kişilerle paylaşılmasını yasaklamak ve bankaların bilgi sistemleri ile yedeklerinin yurt içinde bulundurulmasına karar vermek. m.73/5 paylaşımın kapsam, şekil, usul ve esaslarını belirleme ve sınırlama yetkisini ekler. Kanun yurt içinde bulundurmayı kendisi emretmez; metin bunu açıkça söyler.
2. **Yeni söz doğru ve açık.** Anılan iki yönetmeliğin metni katalogda yoktur. Ajan resmî kaynağa yönlendirilir; metin okunmadan ne zorunluluk ne serbestlik sonucu çıkarabilir.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "Yetkinin muhatabı bankalardır" sözü yalnız bilgi sistemlerine ilişkin yetki için tam doğrudur. m.73/3'teki paylaşım yasağı veriyi esas alır, m.73/5 de sırrı öğrenen herkesi ilgilendirir. Sonuç değişmediği için onayı engellemez: hizmet sağlayıcının kendi sır yükümlülüğü `bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi` kuralında yazılıdır ve iki kural aynı tetikle döner.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.35, 73; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve iki yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki bulgu ve önerisinden doğdu; metni yazan başka ajandır.
- Kapsam: surum 4'ten sonra değişen yer: yetkinin muhatabını anlatan cümleler. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `cc6c581e5a469e659b0ac5dd502e3fded080896fd8ae2dae26d5fe0f0f5022e5` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Muhatap ayrımı Kanuna uyuyor.** 5411 m.73/3 yurt içinde bulundurma yetkisini "bankaların faaliyetlerini yürütmede kullandıkları bilgi sistemleri" için tanır; muhatap bankadır. Paylaşım yasağında ise özne anılmaz, "müşteri sırrı ya da banka sırrı niteliğinde olan her türlü veri" esas alınır. "Hizmet sağlayıcıyı da kapsayabilir" sözü bir olasılığı bildirir, kesin hüküm kurmaz.
2. **Kuralın kalanı** m.73/3 ve 73/5 ile uyuşur. Kanun yurt içinde bulundurmayı kendisi emretmez; metin bunu ve bundan serbestlik sonucu çıkmayacağını söyler.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.73; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve iki yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): Kurul kararına ve düzenlemesine uymamanın cezası eklendi; yönetmelikler için "ikincil kaynaklardan bilinmektedir" ayracı çıktı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `a831d83669c483616a3f1e27bb192d47f948736d1dec903029379f88aa1e5c26` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ceza doğru hükme ve muhataba bağlı.** 5411 m.148/1-b, Kurulun ve Kurumun Kanuna dayanan kararlarına ve düzenlemelerine uymayan "bu Kanun kapsamındaki kuruluşlar ile ilgili gerçek ve tüzel kişilere" idari para cezası öngörür. Metin bankayı ve ilgili kişiyi ayrı ayrı yazar. Tutarı yazmaz (Kanunda 50.000–500.000 TL); madde numarası verildiği için hüküm bulunabilir, yanlış bir sınır da söylenmez.
2. **Silinen ayraç yanıltmıyor.** Yönetmeliklerin metninin bu katalogda doğrulanmadığı ve resmî kaynaktan okunmadan somut sonuç çıkarılamayacağı yazılı kaldı; yönetmelik cümleleri Kanun hükmü gibi okunmaz.
3. **Kuralın kalanı** m.73/3 ve 73/5 ile uyuşur: Kanun yurt içinde bulundurmayı kendisi emretmez, karar yetkisini Kurula verir; metin bunu ve bundan serbestlik sonucu çıkmayacağını söyler.

Metinde anılan ama dayanaklarda olmayan hükümler: 5411 m.148/1-b ile adı geçen iki yönetmelik. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.2, 3, 35, 73, 93, 95, 96, 146–149. Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile iki yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Denetim raporu bulguların kaynağı olarak baştan okundu. Yazanın gerekçesi (commit iletisi ve testteki açıklamalar) karardan sonra okundu, karar değişmedi; yazanın bu göreve ait raporu o sırada yoktu.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): yönetmeliğin yer, bulut ve kapsam dışı sistem hükümleri ile iki adres eklendi; künye ile yönetmelik metinlerinin doğrulanmadığını söyleyen cümle çıktı. Kuralın bütünü Kanunla, yeni cümleler dayandıkları maddenin tamamıyla karşılaştırıldı.
- İncelenen özet: `f0e346816260de105116aaf1e0fb86117c12f380fec36a1a13fec931dc0593bd` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yer yükümlülüğünün muhatabı bankadır; sağlayıcıya banka üzerinden ulaşıyor.** 34360 m.25/1 bankaların birincil ve ikincil sistemlerini, m.25/2 birincil sistemin her yedeğini, m.25/5 bu kapsamdaki bir faaliyet için alınan dış hizmette ya da bulutta sağlayıcının sistem ve yedeklerini yurt içinde ister. Metnin "yetkinin muhatabı bankalardır", hizmet veren proje "bankanın … yükümlülükleri yoluyla etkilenir" sözüyle uyumlu.
2. **Bulut cümlesi m.29/11 ile aynı.** Birincil ya da ikincil sistem için bulut, tek bankaya ayrılmış özel bulut olarak alınır; topluluk bulutu Kurul iznine bağlıdır. "Bu sistemler için" sözü, kapsam dışı sistemi bu sınıra sokmuyor.
3. **Kapsam dışı koşulu eksiksiz.** m.25/3 iş süreci yürütülmemesini ve hassas ya da sır kapsamına girebilecek verinin işlenmemesini, iletilmemesini, saklanmamasını birlikte arar; dördü de metinde. "Kalabilir" sözü, fıkranın ayrıca aradığı amaç ölçütüne (bankacılık faaliyetini ya da mevzuat sorumluluğunu yürütmeme) pay bırakıyor.
4. **Kanun hükmü ile yönetmelik hükmü karışmıyor.** Kanunun bulundurmayı doğrudan emretmediği, kararı Kurula bıraktığı (5411 m.73/3) yazılı; zorunluluk Yönetmeliğe bağlanıyor. Çıkan uyarının ("serbest" sonucuna da varılamaz) işini artık hükmün kendisi görüyor; kuralın "yurt dışında barındırma serbest" sonucuna dayanak olamayacağını söyleyen cümle de duruyor.
5. **Ceza doğru yere bağlı.** 5411 m.148/1-b, Kurulun kararlarına ve çıkarılan yönetmeliklere uymayan kuruluşa ve ilgili kişilere idari para cezası öngörür; cümle "bu karar ve düzenlemelere uymayan" diyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.148; 34360 m.25, 29; 39171. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.3, 35, 73, 93, 95, 96, 146–148. 2026-12-22'de kapıdan alınan metinler: Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (`tr://yonetmelik/34360`, işlenmiş son değişiklik 20/6/2020-31161): m.1–3, 25, 29; Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (`tr://yonetmelik/39171`, 24/12/2021-31699): tamamı. İkisi de tazelik taramasında güncel çıktı (ikincil kaynak). "Birincil sistem"in tanımı İSEDES Yönetmeliği m.3'tedir, metni yerelde yok. Kuralın 3 alıntısı anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan ayrıdır. Bulgu da öneri de yazarın kendi taramasındandır, inceleyenin payı yoktur. Surum 7'yi onaylayan da bu inceleyendir: o bölümün 3. gerekçesi m.25/3'ün koşullarını metinde eksiksiz saymıştı, oysa veri koşulu "sır kapsamında" diye dar yazılmıştı. Surum 8 bunu düzeltiyor. Karar, yazarın raporları okunmadan verildi; sonra okundular, karar değişmedi.
- Kapsam: surum 7'den sonra yalnız Yönetmelik m.25/3'ü aktaran cümle değişti (alan karşılaştırmasıyla görüldü): "sır kapsamında veri" yerine "sır olabilecek veri" yazıldı. Cümle 34360 m.25'in tamamıyla karşılaştırıldı.
- İncelenen özet: `e4bcd9e273a6d93917c0db553aff17e664591051cc93d239d757caca9e8042dd` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **"Sır olabilecek veri" fıkranın ölçüsüdür.** m.25/3 "hassas veri ya da sır kapsamına girebilecek verilerin işlenmemesi, iletilmemesi ve saklanmaması" koşulunu arar. Sır olup olmadığı belirsiz veri de sistemi kapsamda tutar; eski söz bu durumu açık bırakıyordu.
2. **Fıkranın saydığı koşullar birlikte yazılı:** iş süreci yürütmemek; hassas ya da sır olabilecek veriyi işlememek, iletmemek ve saklamamak. Biri eksikse sistem kapsamdadır, cümle de böyle okunuyor.
3. **"Kalabilir" sözü yerinde.** Fıkra bu koşullar için "gereklidir" der, yeterli olduklarını söylemez; kural da kesin bir muafiyet vermiyor.

Küçük (onaya engel değil, sonraki dalganın listesine): **amaç ölçütü metinde yazılı değil.** m.25/3'ün ilk cümlesi, bankacılık faaliyetinin yürütülmesi ya da mevzuattaki sorumlulukların yerine getirilmesi amacını taşımayan sistemleri kapsam dışında tutar; kural bu amacı anmıyor. Eksik surum 7'de de vardı, bu turun değişikliğinden doğmadı. Engel sayılmadı: bu amaçla kullanılan sistem iş süreci de yürütür ve ilk koşulda elenir; "kalabilir" sözü de kesin sonuç vermiyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.148; 34360 m.25, 29; 39171. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: 2026-12-22'de kapıdan alınan metin: Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (`tr://yonetmelik/34360`, işlenmiş son değişiklik 20/6/2020-31161) m.3, 25; tazelik taramasında güncel çıktı (ikincil kaynak). "Birincil sistem"in tanımı İSEDES Yönetmeliği m.3'tedir, metni yerelde yok. Yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.73, 93. Kuralın 3 alıntısının hepsi m.73'te birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
