---
name: sure-hesabi
description: Dava, itiraz, istinaf, temyiz, cevap, cayma, KVKK başvurusu gibi yasal sürelerin son gününü araçla hesaplama planı. Kullanıcı son günü, kaç gün kaldığını ya da sürenin geçip geçmediğini sorduğunda kullanın.
---

# Yasal süre hesabı

## Ne zaman

Bir işin en geç ne zaman yapılacağı sorulduğunda ve başka bir işte tarih göründüğünde. Zamanaşımı, faiz ve para hesabı için kullanmayın: araç onları hesaplamaz. Gün sayısı ezberden yazılmaz, takvimden elle sayılmaz.

## Önce sorun

- Yapılacak iş ne, karar ya da işlem hangi makamdan geldi?
- Süreyi başlatan olay hangi gün oldu: tebliğ, öğrenme, başvuru, sipariş, imza?
- Tebliğ elektronik mi, fiziki mi? Dava vekille izleniyorsa vekile ne zaman tebliğ edildi?
- Para cezasıysa ceza hangi kanundan verilmiş?
- İdari davaysa idare mahkemesinde mi, vergi mahkemesinde mi? KVKK Kuruluna şikâyetse veri sorumlusuna başvuru ve yanıt günü?

«Galiba» denen gün için belgeyi isteyin. Gün kesinleşmiyorsa olası günlerin her birini ayrı hesaplatın.

## Düşünme sırası

1. İşi niteleyin: aynı karar için itiraz, dava ve temyiz ayrı sürelerdir.
2. Özel kanun var mı? Genel süre, özel hüküm varken uygulanmayabilir.
3. Başlatan olayı ve kanıtını ayırın: tebliğ belgesi elde mi?
4. Süreyi uzatan, durduran ya da son günü kaydıran bir durum olabilir mi?
5. Karşı taraf sürenin geçtiğini hangi günden başlatarak ileri sürer? O günle de hesaplatın.
6. İki sonuç çıkıyorsa işi yapacak olan erken güne göre davranır.

## Araç sırası

- Adım 1: `sure` alanındaki listeden seçin; alanın açıklaması her süre için hangi günün `baslangic` olacağını yazar. Listede yoksa en yakınını seçmeyin: `hesapla(sure:"listede_yok",baslangic:"2026-12-01")`.
- Adım 1 ve 3: `hesapla(sure:"hukuk_istinaf_temyiz",baslangic:"2026-12-01",teblig:"fiziki")`. Elektronik tebligatta iletinin adrese ulaştığı gün yazılır, eklenecek günü araç ekler: `hesapla(sure:"hukuk_cevap_dilekcesi",baslangic:"2026-12-01",teblig:"elektronik")`.
- Ek alan isteyenler: `hesapla(sure:"idari_dava",baslangic:"2026-12-01",mahkeme:"vergi")` ve `hesapla(sure:"kvkk_kurula_sikayet",baslangic:"2026-11-02",yanit_tarihi:"2026-11-20")`.
- Adım 2: ceza ise `kanun_no` alanını doldurun. Listede olmayan süreyi maddeden okuyun: `mevzuat_getir(mevzuat_no:"2004",sorgu:"kambiyo senedi itiraz")`; süre cümlesini aynen aktarın, son günü kendiniz saymayın.
- Adım 4: `tatilde_gorulur` alanı; bilmiyorsanız `bilinmiyor` bırakın. Yanıttaki `varsayimlar`, `belirsizlikler` ve `kapsamaz` alanlarını okuyun.
- Adım 6: `durum` değeri `tek_tarih` ise son gün `en_gec` alanındadır. `iki_tarih` ise `en_erken` ve `en_gec` birlikte yazılır. `hesaplanamadi` ise tarih yoktur: `neden` ve `ne_yapmali` alanlarını aktarın.

## Son denetim

- Başlangıç günü bir belgeye mi dayanıyor, kullanıcının sözüne mi? Yazıldı mı?
- Sonuçtaki `dayanaklar` maddesi yapılacak işe uyuyor mu, güncel metni okundu mu?
- Yanıttaki madde atıfları `kunye_dogrula` aracından geçti mi?
- Karşı tarafın ileri sürebileceği başlangıç günü de hesaplandı mı?
- Araç tarih vermediyse yanıtta sizin uydurduğunuz bir tarih kalmadı mı?

## Çıktı

1. İlk satır: son gün, haftanın günüyle (`gun_adi`); iki tarih varsa ikisi.
2. Dayanak madde ve bağlantısı, hangi başlangıç gününden hesaplandığı, `adimlar` özeti.
3. Farklı başlangıç gününde ne olacağı.
4. Yapılacak iş ve nereye yapılacağı; son güne bırakılmaması uyarısı.
5. Emin olunmayanlar: tebliğin geçerliliği, eski hâle getirme, süreyi durduran özel kanunlar. «Süre doldu» ya da «dolmadı» diye kesin söz yazmayın, son günü verin.
6. «Bu hesap hukukçu incelemesinden geçmedi.»
