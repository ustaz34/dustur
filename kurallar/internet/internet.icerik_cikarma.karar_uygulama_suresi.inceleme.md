# İnceleme: internet.icerik_cikarma.karar_uygulama_suresi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 5a2f44d237bdbbe5c0f5632a9ca85b8fdf73398e1fe6dd121a5c9646d67c7667

## Kapsam ve tetik

Tetik `internet_hizmet_rolleri` ∩ {icerik_saglayici, yer_saglayici, erisim_saglayici}. m.8/4–5 ve 8/A/1 bildirimi "ilgili içerik ve yer sağlayıcılar ile erişim sağlayıcısına" yöneltir; tetik üç rolü de kapsıyor: doğru. Toplu kullanım ve sosyal ağ sağlayıcı bu tetikte yok; sosyal ağ sağlayıcı pratikte içerik/yer sağlayıcıdır (iki rol birlikte beyan edilir), toplu kullanım sağlayıcı erişim kayıtları ve engelleme için m.7'ye tabidir (kuralsız; kapsam boşluğu). Kural "Kanun metni bildirimi içerik ve yer sağlayıcılara ve erişim sağlayıcılara yöneltir" ve "kararı veren makam, itiraz ve onay süreçleri ayrıca düzenlenmiştir" diyerek kapsamı dürüstçe sınırlıyor.

**Kapsam notu (eksik, yanlış değil):** dört saat kuralı yalnız m.8 ve 8/A için değildir; 5651 m.9/A/3 (özel hayatın gizliliği; Başkan talebi Birliğe bildirir, "erişim sağlayıcılar bu tedbir talebini derhâl, en geç dört saat içinde yerine getirir") erişim sağlayıcıya aynı süreyi koyar ve **iptal edilmemiştir** (AYM 2023/172 yalnız m.9'u iptal etti; m.9/A tohumda yürürlüktedir). Önerilen ek dayanak (scratch kopyada `kural-dogrula` ile birebir doğrulandı): `tr://kanun/5651/m9-a/f3`, alıntı "Başkan, kendisine gelen bu talebi uygulanmak üzere derhâl Birliğe bildirir, erişim sağlayıcılar bu tedbir talebini derhâl, en geç dört saat içinde yerine getirir."

## Özet ve parametreler

`yukumluluk` m.8/4, m.8/5 ve m.8/A/1'in doğru özeti: karar içerik ve yer sağlayıcılara ile erişim sağlayıcılarına bildirilir; gereği derhâl ve **en geç bildirim anından itibaren dört saat içinde**. Parametre `karar_uygulama_suresi: 4 saat`, `olcum_baslangici: kararin_bildirilmesi_ani` metinle aynı; `kural-dogrula` DEĞİŞMEDİ. m.8/5'teki "dört saat" ibaresine yönelik iptal istemi, ikincil özete göre AYM E.2014/149, K.2014/151'de reddedilmiştir (aynı kararla m.8/16 ve m.3/4 iptal edilmiştir — tohum şerhi); tohum metninde ibare yürürlüktedir. Bildirimin hukuki biçimi: erişim sağlayıcılara Birlik üzerinden (m.6/A/7: Birliğe yapılan tebligat erişim sağlayıcılara yapılmış sayılır; erişim sağlayıcılar bildirim altyapısını kurmakla yükümlü); içerik/yer sağlayıcıların e-posta adreslerine Birlik bildirebilir (m.6/A/11, 7418/2022). Bu, "bildirim anı"nın pratikte ne zaman başladığı tartışmasında önemlidir.

## Normlar hiyerarşisi

Kanun üst norm; sürenin Kanunda olması nedeniyle Yönetmelik farkı yok (ikincil 2007 Yönetmelik metni m.16/3'te erişim engelleme için 24 saat yazar; bu eski süre Kanunun dört saatiyle bağdaşmaz ve Kanun üstündür). Yaptırımlar (m.8/11, 8/A/5 idari para cezası; m.8/10 koruma tedbirlerinde adli para cezası) yükümlülük değil sonuçtur ve kuralda yok. Kararın hukuka uygunluğu ayrıca denetlenebilir (AYM bireysel başvuru içtihadı: YouTube ve Twitter kararları gibi; bu kuralın konusu değil).

## İçtihat ve Kurul kararları

- `tr://aym/norm/2014-149` — AYM, E.2014/149, K.2014/151, 2/10/2014: m.8/16 ve m.3/4 iptal (tohum şerhleri); m.8/5 "dört saat" ibaresine yönelik iptal istemi ikincil özete göre reddedildi (arama sonucu; AYM sitesine gidilmedi).
- Bedesten/kapı taraması **bakılmadı**. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5651 m.6/A, m.8, m.8/A, m.9/A; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/2007/11/30/internet-ortaminda-yapilan-yayinlarin-duzenlenmesine-dair-usul-ve-esaslar-hakkinda-yonetmelik/ (2007 Yönetmelik m.16; ikincil, eski)
- Arama özeti (açılmadı): https://anayasa.gov.tr/media/4886/kararlar_dergisi_48_1.pdf ve benzeri AYM dergisi sonuç özetleri (E.2014/149, K.2014/151)

## Karar: onay

Gerekçe: Kanun alıntıları, dört saat ve başlangıç anı birebir; tetik üç rolü doğru kapsıyor; kapsam sınırları dürüstçe yazılı. Öneri (zorunlu değil; uygulanırsa Kural-ozeti değişir): m.9/A/3'ü ek dayanak olarak ekle ve "8 inci, 8/A ve 9/A" olarak yeniden adlandır; "Başkan" için tohum şerhi (7590/2026: Siber Güvenlik Başkanlığı) notu.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 2'den sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): bir saatlik süre, dört saatin geçerli olduğu öbür kararlar ve cezalar eklendi; 8/A sebeplerine can ve mal güvenliği girdi; rol cümlesi kısaldı, kararı veren makama ve itiraza gönderen cümle çıktı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `37e423ab119630f28c5e2b9db3fe0ebebda026da2965f4ac961ee56b451731cd` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Süreler doğru.** Dört saat 5651 m.8/5 ve 8/A-1'dedir. Erişim sağlayıcı için aynı süreyi m.9/A-3, ek m.4/2, 4/5, 4/10, 4/24 ve ek m.5/7 de koyar. Bir saat yalnız Türkiye'den günlük erişimi on milyonu aşan sosyal ağ sağlayıcı ve gecikmesinde sakınca bulunan hâlde verilen 8/A kararı içindir (ek m.4/22); metin iki koşulu da yazar.
2. **Bir saatlik süre bugün yürürlükte.** Ek m.4/22'yi ve ek m.5'i 22/4/2026 tarihli 7578 sayılı Kanunun 22 ve 23 üncü maddeleri getirdi; ikisi de yayımdan altı ay sonra yürürlüğe girer (m.27/1-a). Kanunlar on beş gün içinde yayımlandığına göre (Anayasa m.89) bu süre yaklaşık Kasım 2026 başında dolmuştur. Resmî Gazete tarihi yerelde yoktur; kesin gün doğrulanamadı.
3. **Her ceza kendi hükmünde.** m.8/10 (koruma tedbiri; sorumlulara 500–3.000 gün), m.8/11 (idari tedbir; 10.000–100.000 TL, erişim sağlayıcıda yetkilendirmenin iptali), m.8/A-5 (8/A kararı; 50.000–500.000 TL), ek m.4/9 (günlük erişimi bir milyonu aşan yurt dışı kaynaklı sosyal ağ; 1.000.000 TL ve elli bin gün) ve m.8/A-4 (bilgi vermeyenin sorumlularına 3.000–10.000 gün) Kanundaki muhatap ve tutarla yazılmıştır. Yıllık artış yalnız idari para cezasına bağlanır; 5326 m.17/7 de yalnız onu düzenler.
4. **Silinen ve yazılmayan.** Çıkan cümle sağlayıcıya ödev yüklemiyordu. Yurt dışı kaynaklı sosyal ağa reklam yasağı ile bant daraltma (ek m.4/10) metinde yoktur; `docs/uyum-kapsam.md` ek m.4'ü kuralı yazılamayan konu olarak gösterir.

Küçük bulgu (onayı engellemez; uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "koruma tedbirinde (hâkim, mahkeme ya da savcı kararı)" sözü, hâkimin verdiği 8/A kararını da içine alır gibi okunabilir. m.8/10 yalnız 8 inci maddedeki koruma tedbirini cezalandırır; 8/A kararına uymamanın karşılığı, kararı hâkim de verse, idari para cezasıdır (m.8/A-5). "m.8 koruma tedbirinde" yazılması yeter (+4 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 5651 m.2, 9/A, ek m.4, ek m.5; 5326 m.17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.2, 6/A, 8, 8/A, 9/A, 10, ek m.4, ek m.5; 7578 m.22, 23, 27; 5326 m.17; Anayasa m.89. Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve bu nottaki önceki bölüm okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 3'ten sonra değişen tek söz: "koruma tedbirinde" yerine "m.8 koruma tedbirinde". Başka alanın değişmediği `010afd2` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü anılan maddelerle bir kez daha karşılaştırıldı.
- İncelenen özet: `5a2f44d237bdbbe5c0f5632a9ca85b8fdf73398e1fe6dd121a5c9646d67c7667` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Adli ceza doğru tedbire bağlı.** 5651 m.8/10 yalnız "koruma tedbiri olarak verilen" kararı cezalandırır; bu söz Kanunda yalnız 8 inci maddede geçer. Kararı veren makamlar (hâkim, mahkeme, gecikmesinde sakınca bulunan hâlde savcı) m.8/2'dedir. 8/A kararını hâkim de verebilir (m.8/A-1), ama ona uymamanın karşılığı m.8/A-5'teki idari para cezasıdır. Yeni söz ikisini ayırır.
2. **Kalan metinle uyumlu.** Süreler (m.8/5, 8/A-1, 9/A-3, ek m.4, 5) ile öbür cezalar (m.8/11, 8/A-4, 8/A-5, ek m.4/9) yeniden karşılaştırıldı; fark yok. Ek m.4/9 parantezi zaten "m.8/10'daki adli ceza" diyordu; iki söz artık aynı hükmü gösterir.
3. **Bir saatlik süre yürürlükte.** Ek m.4/22'yi getiren 7578 m.22 yayımdan altı ay sonra yürürlüğe girer (7578 m.27/1-a); Kanun 22/4/2026 tarihlidir ve kanunlar on beş gün içinde yayımlanır (Anayasa m.89), bu hesaba göre hüküm yaklaşık Kasım 2026 başında yürürlüğe girmiştir. Resmî Gazete günü yerelde yoktur; kesin gün doğrulanamadı.

Metinde anılan ama dayanaklarda olmayan maddeler: 5651 m.2, 9/A, ek m.4, ek m.5; 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.2, 8, 8/A, 9, 9/A, 10, 13, ek m.4, ek m.5; 7578 m.22, 23, 27; 5326 m.17; Anayasa m.89; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
