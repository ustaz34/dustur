---
name: yazilim-uyumu
description: Bir yazılımın, uygulamanın, sitenin ya da veritabanının Türk hukukundaki yükümlülüklerini profil ve şema üzerinden çıkarma planı. Kod yazan ajan yeni bir özellik tasarlarken, tablo eklerken, üçüncü taraf hizmet bağlarken ya da yayına çıkmadan önce kullanır.
---

# Yazılım uyumu

## Ne zaman

Üyelik, ödeme, satış, ileti gönderimi, dosya yükleme, günlük tutma, yapay zekâ hizmeti ya da yurt dışı sunucu içeren işlerde, tercihen kod yazılmadan önce. Salt görsel ya da iç yapı değişikliğinde kullanmayın. Yalnız kişisel veri tartışılıyorsa `kvkk-incelemesi` yeteneğine geçin. Programı bu maddelere abone etmek için `proje-aboneligi`.

## Önce sorun

Önce depoya bakın (şema, göç dosyaları, bağımlılık listesi, ortam ayarları), kalanını kullanıcıya sorun:

- Kim işletiyor, kime satıyor, ödemeyi kim tahsil ediyor, abonelik var mı?
- Hangi ülkelerde kullanıcı ve sunucu var?
- Çocuk kullanıcı, sağlık ya da biyometrik gibi özel nitelikli veri var mı?
- Ürün yayında mı, yayındaysa hangi metinler ve kayıtlar hazır?

Bilinmeyene `bilinmiyor` yazın. Tahminle `false` yazmak kuralı sessizce düşürür.

## Düşünme sırası

1. Özelliği veri akışı olarak çizin: hangi veri nereden giriyor, nerede duruyor, kime gidiyor, ne zaman siliniyor.
2. İşletmecinin rolünü niteleyin: satıcı mı, aracı mı, veri sorumlusu mu, başkası adına mı işliyor?
3. Doğan yükümlülükleri ve istisnalarını çıkarın.
4. Her yükümlülüğü koda bağlayın: karşılayan dosya ve satır var mı? Yoksa eksiktir.
5. Nasıl gösterilecek: denetimde bu yükümlülüğün yerine getirildiğini hangi kayıt kanıtlar?
6. Denetleyen kurumun ya da şikâyetçi kullanıcının gözüyle bakın: ilk hangi eksiği görür?
7. Teknik işi hukuki karardan ayırın: ajan alanı, kaydı ve akışı yazar; metnin içeriğini ve dayanak seçimini hukukçu belirler.

## Araç sırası

- Adım 1: `sema_tara(sema:"CREATE TABLE uye (tckn text, eposta text)",paketler:["openai"])`. Yalnız tablo ve sütun adı verin, gerçek kullanıcı verisi göndermeyin. `sema_isaretleri` hüküm değil işarettir; `guven` değeri `orta` olanı koddan doğrulayın. İşaret çıkmaması kişisel veri olmadığını göstermez.
- Adım 2 ve 3: `uyum_kontrol(profil:{sektor:"e_ticaret",kisisel_veri:true,b2c_satis:true,odeme_alma:true,sunucu_ulkeleri:["TR","DE"]},sorular:["veri_nerede_durabilir","ne_kadar_saklanir"])`. `profil_katkisi` alanındakileri profile ekleyin.
- Adım 3, koşullu kurallar: `kosullu` içindeki `netlestiren_alanlar` hangi soruyu soracağınızı söyler. Yanıtı alıp yeniden çağırın.
- Adım 3, tam kayıt: `uyum_kontrol(profil:{kisisel_veri:true},kimlikler:["kvkk.aydinlatma.zorunlu_unsurlar"])`. Kimliği önceki yanıttan alın, profili aynı yazın.
- Adım 3, dayanak: `mevzuat_getir(tr_uri:"tr://kanun/6698/m10")`; `istisnalar` ve `celiski_notu` doluysa onları da okuyun.
- Adım 6: `kurum_karari_ara(kurum:"kvkk",sorgu:"mobil uygulama")`.
- `kapsam_disi` alanındaki konular değerlendirilmemiştir: `mevzuat_ara(ifade:"mesafeli sözleşme ön bilgilendirme")` ile ayrıca arayın.

## Son denetim

- Dizi alanlarına geçerli bütün değerler yazıldı mı, `bilinmiyor` kalanlar soruldu mu?
- Uygulanacak her kuralın dayandığı madde açılıp okundu mu?
- VERBİS kaydına ayrıca bakıldı mı? `uyum_kontrol` onu değerlendirmez: `mevzuat_getir(tr_uri:"tr://kanun/6698/m16")`; istisnaları için `kurum_karari_ara(kurum:"kvkk",sorgu:"siciline kayıt")`.
- Yazdığınız madde atıfları `kunye_dogrula` aracından geçti mi?
- «Yapıldı» dediğiniz her yükümlülüğün kodda gösterilebilen bir karşılığı var mı?
- Tarihli bir yükümlülük (yanıt, bildirim) varsa `hesapla` ile sınandı mı?
- `uyari` alanındakiler ve `ajan_incelemeli` durumu yazıldı mı?

## Çıktı

1. Kısa sonuç: yayından önce yapılması gereken en önemli işler.
2. Çizelge: yükümlülük, dayanak ve bağlantısı, koddaki yeri, eksik, yapılacak iş, kararı kim verecek.
3. Kullanılan profil ve yanıt bekleyen sorular.
4. Karşı okuma: bir denetimde en çok sorulacak nokta.
5. Emin olunmayanlar: `kapsam_disi` konular, `veri_yeri` değeri `belirlenemedi` ise verinin yeri, `yurt_disi_dogrulanmadi` alan paketler. «Uyumludur» ya da «yükümlülük yok» yazılmaz; boş liste bulgu değildir.
6. «Bu liste hukukçu incelemesinden geçmedi.» `lisans_gerektirir` işaretli kural varsa yayından önce hukukçuya danışılmasını isteyin.
