---
name: kvkk-incelemesi
description: Kişisel veri işleyen bir sürecin, metnin, tablonun ya da olayın KVKK yönünden incelenme planı. Aydınlatma metni, açık rıza, yurt dışına aktarım, saklama, kamera, çalışan verisi, ilgili kişi başvurusu ya da veri ihlali söz konusuysa kullanın.
---

# KVKK incelemesi

## Ne zaman

Gerçek kişiye ilişkin veri toplanıyor, saklanıyor, aktarılıyor ya da siliniyorsa. Yazılımın bütün yükümlülükleri soruluyorsa önce `yazilim-uyumu`, bir ceza kararı geldiyse `idari-ceza-itiraz` kullanın.

## Önce sorun

- Veriyi kim, kimin adına işliyor? İnceleme hangi taraf için?
- Kimin verisi: müşteri, çalışan, ziyaretçi, çocuk, hasta? Avrupa Birliği'nde kullanıcı var mı?
- Hangi amaçla toplanıyor, kime veriliyor, hangi ülkede duruyor, ne zaman siliniyor?
- Elde hangi belge var: aydınlatma metni, rıza kaydı, sözleşme, saklama politikası?
- Olay varsa ne zaman öğrenildi, kaç kişi etkilendi?

Araca gerçek kişi verisi göndermeyin; veri türünün adı yeter.

## Düşünme sırası

1. İşlemeyi amaçlara bölün. Her amaç ayrı incelenir, «hizmet sunmak» gibi torba amaç bölünür.
2. Rolleri niteleyin: veri sorumlusu kim, veri işleyen kim? Sözleşmedeki ad değil, kararı kimin verdiği belirler.
3. Her amaç için işleme şartını ve özel nitelikli veride ayrı şartı bulun. Rızadan önce öbür şartlara bakın.
4. Şartın unsurlarını tek tek olguyla eşleyin: veri bu amaç için gerekli mi, daha azı yeter mi?
5. Kanıtı sorun: aydınlatmanın yapıldığını ve rızanın alındığını hangi kayıt gösterir?
6. İlgili kişinin ve Kurulun gözüyle bakın: şikâyet dilekçesinde ne yazardı?
7. Takdire kalan yeri ayırın: meşru menfaat dengesi, rızanın özgürlüğü, verinin gerçekten anonim olması.

## Araç sırası

- Adım 1, yazılımda: `sema_tara(sema:"CREATE TABLE hasta (ad text, tani text)")`.
- Adım 2 ve 3: `uyum_kontrol(profil:{kisisel_veri:true,veri_isleme_rolu:"sorumlu",ozel_nitelikli_veri:"bilinmiyor",yurt_disi_aktarim:true},alanlar:["kvkk"],sorular:["ne_kadar_saklanir"])`. `kosullu` kuralların `netlestiren_alanlar` sorularını sorup yeniden çağırın.
- Adım 3: `mevzuat_getir(mevzuat_no:"6698",sorgu:"yurt dışına aktarım")`. İkincil düzenleme: `mevzuat_ara(ifade:"aydınlatma yükümlülüğü tebliğ")`; `metin_eski_olabilir` uyarısı varsa `mevzuat-degisikligi` planına geçin.
- AB'de kullanıcı varsa GDPR'ı ezberden yazmayın, maddesini okuyun: `resmi_veri(kaynak:"cellar",kimlik:"cellar:32016R0679",sorgu:"Article 17")`. Ürün AB'deki kişilere mal ya da hizmet sunuyorsa uygulanıp uygulanmadığını Article 3'ten okuyun. Türkiye'de kendiliğinden bağlayıcı değildir: bulguyu KVKK maddesiyle kurun, GDPR'ı ayrı yazın.
- Adım 4: `kurum_karari_ara(kurum:"kvkk",sorgu:"açık rıza")`. Kararda bitişik geçen 1–3 sözcük yazın, her konuyu ayrı arayın. Kararı açın: `kurum_karari_getir(kurum:"kvkk",karar_id:"kvkk:2024-2196",sorgu:"açık rıza")`; olguları sizinkiyle karşılaştırın.
- Adım 6: `karar_ara(metin:"\"kişisel verilerin korunması\" \"açık rıza\"",alan:["idare"])` ve `karsi_tez_tara(konu:"açık rıza",maddeler:[{kanun_no:"6698",madde:"5"}])`.
- Başvuru ya da şikâyet varsa: `hesapla(sure:"kvkk_basvuru_yaniti",baslangic:"2026-12-01")`; Kurula şikâyette (`kvkk_kurula_sikayet`) `yanit_tarihi` de yazılır, yanıt gelmediyse `yok`. Kurulun istediği belgenin süresi de `sure` alanındadır.
- Veri ihlalinde ilk iş bildirim süresidir ve bu süre `hesapla` listesinde yoktur; yakın görünen başka bir süreyi seçmeyin. Süreyi kaynaktan okuyup aynen aktarın: `mevzuat_getir(tr_uri:"tr://kanun/6698/m12")` ve `kurum_karari_getir(kurum:"kvkk",karar_id:"kvkk:2019-10")`. Karar açılmazsa `kurum_karari_ara(kurum:"kvkk",sorgu:"veri ihlali bildirimi")` ile arayın; yine okunamazsa sayı yazmayın, sürenin kaynaktan okunamadığını ve beklenmemesi gerektiğini yazın. İnceleme bitmeden hukukçuya haber verilmesini isteyin.

## Son denetim

- Her amaç için bir işleme şartı ve onu karşılayan olgu yazıldı mı?
- Maddeler ve Kurul kararları açılıp okundu mu, `kunye_dogrula` kanun atıflarını doğruladı mı?
- VERBİS kaydına ayrıca bakıldı mı? `uyum_kontrol` onu değerlendirmez: `mevzuat_getir(tr_uri:"tr://kanun/6698/m16")`; istisnaları için `kurum_karari_ara(kurum:"kvkk",sorgu:"siciline kayıt")`.
- Aydınlatma metninde maddenin saydığı her öğe arandı mı, bulunduğu cümle gösterildi mi?
- Rızanın yerine uyan başka bir şart var mı diye bakıldı mı?
- Süre doğuran başvuru ya da şikâyet varsa hesaplatıldı mı?
- İhlal varsa bildirim süresi kaynaktan okunup ilk satıra yazıldı mı?

## Çıktı

1. Kısa sonuç: en ağır eksik ve ilk yapılacak iş.
2. İşleme haritası: amaç, veri, kişi grubu, şart, alıcı, ülke, saklama.
3. Bulgular: bulgu, dayandığı madde ya da karar (`resmi_link` ile), önem, öneri.
4. Karşı okuma: ilgili kişinin ya da Kurulun ileri sürebileceği.
5. Emin olunmayanlar: takdire kalan noktalar iki yönlü gerekçeyle; «Kurulun bu konuda kararı yok» yazılmaz; ceza tutarı ezberden yazılmaz; ülkenin aktarım bakımından bugünkü durumu görülmediyse belirtilir.
6. «Bu inceleme hukukçu incelemesinden geçmedi.»
