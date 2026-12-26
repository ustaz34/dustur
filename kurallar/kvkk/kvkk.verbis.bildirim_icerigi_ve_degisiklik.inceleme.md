# İnceleme: kvkk.verbis.bildirim_icerigi_ve_degisiklik

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Durum: kural `taslak` (bilerek; `dayanak_kaynagi_bekleniyor` koruma parametresi). Bu not `taslak`ın metin ve çerçevesini inceler; terfi için gerekenler en altta.
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 957897b4c1fbfbfce4f5aca7b541d669bd44fa235d875e7dec5b536bf398a139

## Kapsam ve tetik

Tetik `kisisel_veri: true` VE rol≠isleyen; gerekçe `kvkk.verbis.sicile_kayit` notundaki gibi: Sicil veri sorumlularına ait (m.16/1, m.16/3-a), m.18/2 muhatabı veri sorumlusu, Sicil Yönetmeliği "veri sorumluları" der. Saf işleyen dışarıda; doğru.

Yükümlülük yalnız Sicile kayıt zorunlu olan (ya da istisna kapsamında olup kaydı sürdüren) veri sorumlusu için doğar; kuralın dosya yorumu ve başlığı bunu bağımlılık olarak anıyor, yükümlülük metninde ayrıca yazmıyor. Kuralın tek başına döndüğü bir durumda "kayıt başvurusu şu hususları içeren bir bildirimle yapılır" cümlesi, kayıt yükümlüsü olmayan bir proje için yanıltıcı olabilir; bu yüzden terfi, `kvkk.verbis.sicile_kayit` ile birlikte ve onun düzeltilmiş metniyle (istisna kriterleri Kurul kararlarına göre değerlendirilir) yapılmalı. Sicil Yönetmeliği m.13'ün sicilde kalmayı seçen istisna kapsamındaki veri sorumlularına da değişiklik bildirimi yükümlülüğü yüklediği ikincil bir Kurum duyurusu özetinde anılıyor; metin doğrulanmadı.

m.28/2 istisnaları: dört kayıt bentlerle birebir, `ozet` ön koşulu ("amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla") ve m.16'nın tamamının uygulanmadığını doğru yazıyor; kanun metninde m.28/2 m.16'yı fıkra ayrımı yapmadan kapsar (kayıt ve bildirim). m.28/1 giriş kurallarında.

## Özet ve parametreler

m.16/3 (tohum): "(a) veri sorumlusu ve varsa temsilcisinin kimlik ve adres bilgileri; (b) amaç; (c) veri konusu kişi grupları ve veri kategorileri; (ç) alıcı/alıcı grupları; (d) yabancı ülkelere aktarımı öngörülen kişisel veriler; (e) güvenlik tedbirleri; (f) amaç için gerekli azami süre" — kuralın yedi unsuru bunlarla birebir. m.16/4 (değişiklikler "derhâl Başkanlığa") ve m.16/5 (diğer usul ve esaslar yönetmelikle) yükümlülük metninde doğru yazılmış. Üç dayanak alıntısı (parametre kilidi çıkarılmış scratch kopyada) tohumla birebir eşleşti; kuralın tek kilidi `dayanak_kaynagi_bekleniyor`.

**"Derhâl" ve yedi gün.** Kanun "derhâl" der; Sicil Yönetmeliği m.13/1 (lexpera konsolide metin; ikincil): kayıtlı bilgilerdeki değişiklikler "değişikliğin meydana geldiği tarihten itibaren yedi gün içerisinde VERBİS üzerinden Kuruma" bildirilir. Hiyerarşi: Kanunun "derhâl"ı daha sıkı bir ölçüdür; Yönetmeliğin yedi günü Kanunun yerine geçen bir ölçü değil, uygulama penceresidir. Kural sayı yazmıyor (parametre yok); doğru. Kaynak gelince `degisiklik_bildirim_suresi: 7 gun` parametresi ve "Kanun: derhâl; Yönetmelik: yedi gün" cümlesi birlikte yazılmalı; yedi gün tek başına Kanunun yerine konmamalı. Bu tek başına ikincil kaynakla yazılamaz (m.13 numarası bile ikincil).

Yönetmelik ayrıca bildirimin ayrıntılı içeriğini (iletişim kişisi, envanter vb.) düzenliyor olabilir; bu incelemede doğrulanmadı ve kural bunu iddia etmiyor (m.16/5 cümlesi yeterli işaret).

## Normlar hiyerarşisi

Kanun m.16/3–5 esastır; m.18/1-(ç) "kayıt *ve bildirim* yükümlülüğüne aykırı hareket" yaptırımı hem ilk bildirimi hem değişiklik bildirimini kapsar (tohum). Sicil Yönetmeliği (RG 30/12/2017-30286) ayrıntıyı belirler (m.13 değişiklik; yedi gün). Kurul kararları kapsamı belirler (bkz. `kvkk.verbis.sicile_kayit`). Çelişki görmedim.

## İçtihat ve Kurul kararları

tr_uri listesi boş: bu kuralın içeriğine (bildirim unsurları, değişiklik) özgü Kurul kararı bu oturumda bulunamadı; kapı/Bedesten bakılmadı. Kayıt kapsamına ilişkin kararlar için bkz. `kvkk.verbis.sicile_kayit.inceleme.md`.

## Doktrin

Künyesi doğrulanan makale bulunamadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.16, m.18, m.28. HEAD kopyasında `kural-dogrula` (kapısız): BAŞARISIZ — `parametreler[0]: parametre_alintida_yok` (beklenen koruma); koruma parametresi çıkarılmış scratch kopyasında DOĞRULANDI.
- https://www.lexpera.com.tr/mevzuat/yonetmelikler/veri-sorumlulari-sicili-hakkinda-yonetmelik (m.13/1 yedi gün; erişim 2026-12-21; ikincil)
- Arama sonucu özeti (açılmadı): https://www.muhasebenews.com/?p=80132 , https://www.antalyaeo.org.tr/Resim/Upload/verbis-yukumlulugu-kapsamindaki-degisikliklere-iliskin-gorus-talebimize-cevap-hakkinda-bilgilendirme.pdf (değişiklik bildirimi süresi)
- Doğrulanamadı: Sicil Yönetmeliğinin güncel konsolide hâli ve m.13 numarası (başka bir ikincil arama "m.11/m.13" konusunda net sonuç vermedi).

## Karar: onay

Yedi unsur ve m.16/4–5 Kanuna birebir sadık; tetik rolü doğru; istisnalar doğru; sayı yazmama tercihi doğru. `taslak` kalır. İsteğe bağlı iyileştirme (terfide): başlıkta "derhâl" Kanun ifadesi kalsın, yükümlülük sonuna "Kayıt yükümlülüğü kapsamı için bkz. kvkk.verbis.sicile_kayit" gibi bir yönlendirme eklensin. Terfi koşulları: (1) `kvkk.verbis.sicile_kayit` ile aynı anda ve ondan sonra; (2) Sicil Yönetmeliği m.13 (ve bildirim içeriği maddeleri) `tr://yonetmelik/…` dayanağıyla kapıdan birebir alıntıyla bağlanır; (3) `dayanak_kaynagi_bekleniyor` ancak o zaman silinir; (4) `celiski_taramasi` kapı taramasından sonra.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21
