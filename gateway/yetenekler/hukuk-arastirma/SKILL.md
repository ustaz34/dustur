---
name: hukuk-arastirma
description: Türk hukukunda bir soruyu mevzuattan ve kararlardan kaynaklı yanıtlama planı. Kullanıcı bir hakkını, yükümlülüğünü ya da bir olayın hukuki sonucunu sorduğunda, daha özel bir yetenek uymuyorsa kullanın.
---

# Hukuk araştırması

## Ne zaman

«Hakkım var mı», «ne yapabilirim», «bu yasal mı» gibi açık uçlu sorularda. Şunlarda kullanmayın: yalnız son gün soruluyorsa `sure-hesabi`, para cezasıysa `idari-ceza-itiraz`, bir yazılımsa `yazilim-uyumu`.

## Önce sorun

- Kim, kimden, ne istiyor? Kullanıcı bu ilişkide hangi sıfatla duruyor (işçi, kiracı, tüketici, ortak)?
- Olay ne zaman oldu, yazılı bir belge ya da bildirim var mı?
- Dava, takip ya da başvuru başladı mı?

Yanıt gelmezse varsayımınızı yazıp onunla sürdürün.

## Düşünme sırası

1. Olayı tarih sırasına dizin, iddia ile bilineni ayırın.
2. Soruyu hukukun sorusuna çevirin: «param geri gelir mi» değil, «bu ilişkide hangi hâlde iade istenir».
3. Kuralı, sonra istisnasını bulun. Yanıtı çoğu kez istisna belirler.
4. Kuralı şartlarına bölün; her şartı bir olguya ve belgeye bağlayın.
5. Hangi olguyu kimin kanıtlaması gerektiğini maddeden ve karardan okuyun.
6. Karşı tarafın en güçlü savını yazın.
7. Eksik olguyu ve tartışmalı yorumu ayırın: birini kullanıcıdan öğrenirsiniz, öbürünü risk diye yazarsınız.
8. Sonucu, sağlandığını gördüğünüz şartlarla sınırlı kurun.

## Araç sırası

- Adım 2: `mevzuat_ara(ifade:"boşanmada mal paylaşımı",kanun_dili:"mal rejiminin tasfiyesi")`. Günlük söz kanunun sözünden ayrıysa `kanun_dili` alanı da yazılır.
- Adım 3: adaylar `eslesen_maddeler` alanındadır; `yakin_maddeler` yalnız ipucudur. Metni açın: `mevzuat_getir(tr_uri:"tr://kanun/4721/m218")`. Birden çok madde: `toplu_sorgu(belgeler:[{ad:"a",tr_uri:"tr://kanun/4721/m218"},{ad:"b",tr_uri:"tr://kanun/4721/m231"}])`; önce `dokum` alanını okuyun, `kalanlar` doluysa aynen yeniden gönderin.
- Adım 3, uymayan sonuç: sözcüğü değiştirip yeniden arayın. İlk sonuca razı olmayın.
- Adım 4 ve 5: `karar_ara(metin:"\"katılma alacağı\" +ispat",alan:["hukuk"])`. Yalnız Yargıtay ve Danıştay aranır, öbürleri `mahkeme_duzeyi` ile istenir. Dayanacağınız kararı açın: `karar_getir(kimlik:"bedesten:123456789",depth:"full")`.
- Adım 4, numarası bilinen karar: `karar_ara(esas_no:"2020/1234",nereden:"arsiv")`. Arşiv, ortak karar sınırından harcamaz. Daire bilinmese de olur, biliniyorsa `daire` alanına yazın. Aynı numara birçok dairede bulunabilir: karar numarasını ya da tarihini künyeden eşleştirin. Orada yoksa nereden yazmadan yineleyin: arşivde bulunmamak kararın olmadığını göstermez. Karar işini aynı anda birden çok alt ajana dağıtmayın: sınır bütün oturumlarda ortaktır.
- Adım 4, kurul alanı (kişisel veri, rekabet, reklam, sermaye piyasası): `kurum_karari_ara(kurum:"rekabet",sorgu:"yeniden satış fiyatı")`.
- Adım 6: `karsi_tez_tara(konu:"katılma alacağı")`.
- Adım 7, tarihe bağlı hak: `hesapla(sure:"cayma",baslangic:"2026-12-01")` gibi; uygun ad `sure` alanının listesindedir. Listede yoksa süreyi maddeden okuyun, son günü hesaplanmadı diye yazın.

## Son denetim

- Yazdığınız her maddeyi bu oturumda açtınız mı, metni güncel mi (`metin_eski_olabilir`, `bayat_veri` uyarısı var mı)?
- Taslağın tamamı `kunye_dogrula(metin:"taslağın tamamı")` çağrısından geçti mi? `var` ve `kunye_eslesir` ikisi de `true` olmayan atıf çıkarıldı ya da işaretlendi mi?
- Karşı görüş arandı mı, sonucu yazıldı mı?
- Süreye bağlı bir hak varsa kullanıcı uyarıldı mı?

## Çıktı

1. Kısa sonuç: iki cümle.
2. Dayanaklar: kanun ve madde; kararda daire, esas ve karar numarası, tarih; yanında `resmi_link`. `tr_uri` kullanıcıya verilmez.
3. Olaya uygulama: şart, olgu, belge.
4. Karşı görüş.
5. Emin olunmayanlar: varsayımlar, bakılamayan kaynak, `require_human_review` gelen noktalar. «Bulamadım» ile «yoktur» aynı değildir.
6. «Bu yanıt hukukçu incelemesinden geçmedi; hak kaybı doğurabilecek işte avukata danışın.»
