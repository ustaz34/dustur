# İnceleme: kvkk.isleme.yurt_ici_aktarim

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: e5576f68a8fcb73f640303efadc8cca395c6ced52b9d6c1fa1a9743f6d038119

## Kapsam ve tetik

Tetik `kisisel_veri: true`. Profilde "yurt içinde üçüncü kişiye aktarım" alanı yok; bu yüzden kural, aktarım yapmayan projeye de döner. Yükümlülük metni "aktarılamaz / aktarılabilir" biçiminde koşullu yazıldığı için bu kabul edilebilir fazla kapsamadır. m.28 istisnaları giriş kurallarında taşınır.

Önemli sınır: veri işleyene (ör. bulut/SaaS sağlayıcıya) verilmesi m.8 anlamında "aktarım" mı? Arama sonuçlarında Kurul'un tek ve genel bir yanıtı bulunmadı; doktrinde görüş ayrılığı var ve talimat ilişkisi, alıcının kendi amacıyla kullanıp kullanmaması ve bağımsız karar yetkisi birlikte tartılıyor (dijitalserh m.8 şerhi, ikincil). Kural bu ayrımı yapmıyor ve yapması da gerekmiyor (kanun metni yapmıyor); ancak ajan veri işleyen ilişkisini `kvkk.veri_sorumlusu.rol_ayrimi` ve m.12/2 kuralıyla birlikte düşünmeli. Yurt dışı bulut kullanımı ise Yönetmelik m.4/1-e uyarınca "aktarım"dır (başka suretle erişilebilir hâle getirme) ve m.9 rejimine girer.

## Özet ve parametreler

Seed m.8/1-3 ile karşılaştırıldı: (1) açık rıza olmaksızın aktarılamaz; (2) 5/2 şartları veya "yeterli önlemler alınmak kaydıyla" 6/3 şartları varsa açık rıza aranmaz; (3) diğer kanunlardaki hükümler saklı. Özet üçünü de doğru veriyor. Dikkat: 7499 m.8'e dokunmadı, ancak m.6/3 yeniden yazıldı (açık rıza dahil kapalı liste); m.8/2-b'nin atıf yaptığı "6 ncı maddenin üçüncü fıkrası" artık açık rızayı da içerir, yani atıf bugün kısmen dairesel kalıyor; kural bunu yansıtmadan metne sadık kalıyor, hata değil. "Yeterli önlemler": özel nitelikli veride Kurul kararı 2018/10 (bkz. yeterli_onlemler notu). Parametre yok; doğru.

## Normlar hiyerarşisi

Kanun m.8 (yurt içi) ve m.9 (yurt dışı) ayrı rejimlerdir; kural doğru ayırıyor ve m.9'a bağlantı veriyor. Özel kanunlarda aktarıma ilişkin hükümler saklıdır (m.8/3; ör. bankacılık sırrı, sağlık mevzuatı).

## İçtihat ve Kurul kararları

tr_uri: tr://kurul/kvkk/2018-10 (özel nitelikli verinin aktarımında e-posta/taşınabilir ortam/sunucu aktarım önlemleri; m.8/2-b'deki "yeterli önlemler"). Kuralı tamamlar; çelişmez. Başka karar bu oturumda doğrulanamadı; Bedesten/kapı: bakılmadı.

## Doktrin

- dijitalserh "KVKK Madde 8 Şerhi" (derleme; kişisel yayın, künye sınırlı): https://dijitalserh.com/kvkk/8/ — veri işleyene aktarımın "aktarım" sayılıp sayılmayacağı tartışması (ikincil).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.5, m.6, m.8 (m.8'de "Değişik" kaydı yok); `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2018/03/07/ozel-nitelikli-kisisel-verilerin-islenmesinde-veri-sorumlularinca-alinmasi-gereken-yeterli-onlemler/
- https://www.hukukihaber.net/kisisel-verilerin-yurt-disina-aktarilmasina-iliskin-usul-ve-esaslar-hakkinda-yonetmelik (Yönetmelik m.4/1-e)
- Arama sonucu özeti (açılmadı): https://dijitalserh.com/kvkk/8/ , https://kanberlaw.com/yayinlar/yurt-disina-kisisel-veri-aktarimi-kvkk-standart-sozlesme/

## Önceki karar (eski tetik, surum 2): onay

Gerekçe: Üç fıkra doğru özetlenmiş; 5/2 ve "yeterli önlemler alınmak kaydıyla 6/3" ayrımı korunmuş; parametre yok; tetik güvenli yönde geniş; çelişki yok. İsteğe bağlı: `ilgili`'ye `kvkk.ozel_nitelikli.yeterli_onlemler` eklenmesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 2 → 3; task-9-kararlar.md (m.8 yalnız aktarım varsa), Ş14): `kisisel_veri: true` → `tum[kisisel_veri, yurt_ici_aktarim]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` "m.8 yalnız yurt içi üçüncü kişiye aktarım varsa" ve `sema-istekleri.md` Ş14).
- Kapsam: yalnız `surum: 2 → 3` tetik geçişi (`kisisel_veri: true` → `tum[kisisel_veri, yurt_ici_aktarim]`); `yukumluluk` ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 6698 m.8 yalnız "aktarım" varsa doğar ("Kişisel veriler, ilgili kişinin açık rızası olmaksızın aktarılamaz"). İlk incelemede bu yüzden "aktarım yapmayan projeye de dönüyor, güvenli yönde geniş" demiştim; profilde karşılık gelen alan (`yurt_ici_aktarim`, yurt dışı için `yurt_disi_aktarim`ın eşi) gelince tetiğin daraltılması hukuken doğrudur: m.8 aktarımsız projeye yükümlülük doğurmaz. Yurt dışı aktarım ayrı rejimdedir (m.9, 7499 sonrası metin; m.5/m.6 şartları + yeterlilik/uygun güvence), `kvkk.yurt_disi_aktarim.*` kurallarında; m.8 kuralı onu kapsamaz ve kapsamamalıdır.
2. **Fazla dar mı?** Alan açıklaması "Bir paylaşımın m.8 anlamında aktarım sayılıp sayılmadığı hukuki değerlendirmedir; emin değilseniz bilinmiyor yazın" diyor: veri işleyene (bulut/SaaS) verme tartışması (önceki not: Kurul'un tek ve genel yanıtı yok) beyan sorumluluğuna bırakılıyor ve emin olmayan kuralı koşullu görüyor; bu doğru ve yeterli. `false` yazan proje m.8 yükümlülüğünü kaybeder: PSP'ye, kargo firmasına, SMS sağlayıcısına veri geçen projenin `true` yazması beklenir (fikstür p01–p03 böyle). Rol kapısı yok (işleyen de kendi alt aktarımlarında sorumluluk taşıyabilir): güvenli yönde, kabul.
3. **Bilinmiyor → koşullu doğru.** `yurt_ici_aktarim` yok/bilinmiyor → koşullu, netleştiren `yurt_ici_aktarim` (+ `kisisel_veri` bilinmiyorsa o); `kisisel_veri: false` ya da `yurt_ici_aktarim: false` → dönmez. Deney: `{kisisel_veri: true, yurt_ici_aktarim: bilinmiyor}` → koşullu [yurt_ici_aktarim]; boş profil → [kisisel_veri | yurt_ici_aktarim].
4. **Metin yeni tetikle uyumlu.** Üç fıkra özeti (m.8/1 açık rıza; m.8/2 5/2 şartları ya da yeterli önlemlerle 6/3; m.8/3 diğer kanunlar saklı) tetikten bağımsız ve doğru. Not (kanunun kendi lafzı, kuralı bozmaz): m.8/2-b'nin atıf yaptığı m.6/3, 7499 ile yeniden yazıldığı için açık rızayı da içerir; atıf kısmen dairesel kalır. `ilgili`'ye `kvkk.ozel_nitelikli.yeterli_onlemler` eklenmesi isteğe bağlı öneri olarak kalır.
5. Çelişki taraması `kismi`; Kurul 2018/10 notu (önceki inceleme) geçerli.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: m.8 yalnız aktarım varsa doğar; yeni tetik bunu `yurt_ici_aktarim` alanına bağlıyor; bilinmiyor → koşullu doğru; metin uyumlu; alıntılar DEĞİŞMEDİ. Yurt dışı aktarım m.9 kurallarında kalıyor.

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 3'ten sonra değişen yerler: ikinci cümle (özel nitelikli olan ve olmayan veride aranan şartlar) ve eklenen suç cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `e5576f68a8fcb73f640303efadc8cca395c6ced52b9d6c1fa1a9743f6d038119` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İki şart listesi doğru veriye bağlandı.** m.8/2 iki listeyi (a) ve (b) diye sayar. m.6/3, özel nitelikli verinin işlenmesini kendi listesi dışında yasaklar; m.3/1-e aktarmayı da işleme sayar. Özel nitelikli veride m.5/2'ye bu yüzden dayanılamaz. "Yalnız" sözü buradan çıkar ve metin gerekçesini gösterir.
2. **Suç doğru.** 5237 m.136/1 kişisel verileri "hukuka aykırı olarak bir başkasına veren" kişiye iki yıldan dört yıla kadar hapis öngörür; 6698 m.17/1 bu maddeye gönderir.
3. **Para cezası yazılmaması doğru.** m.18/1'in bentleri m.8'i saymaz. Kurulun aynı eylemi m.12 üzerinden cezalandırıp cezalandırmadığı bu incelemede araştırılmadı; metin de bu konuda bir şey söylemez.
4. **Kuralın kalanı** m.8/1 ve 8/3 ile uyuşur.

Metinde anılan ama dayanaklarda olmayan maddeler: m.3/1-e, 5/2, 6/3, 17/1 ve 5237 m.136. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, 5, 6, 8, 17, 18; 5237 m.136. Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
