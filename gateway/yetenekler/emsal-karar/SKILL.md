---
name: emsal-karar
description: Bir olaya benzeyen mahkeme kararlarını bulma, okuyup eleme ve künyesiyle sunma planı. Kullanıcı emsal, içtihat, Yargıtay, Danıştay, istinaf ya da Anayasa Mahkemesi kararı istediğinde kullanın.
---

# Emsal karar bulma

## Ne zaman

Bir hukuki sorunun mahkemelerce nasıl çözüldüğü sorulduğunda. Kullanıcı yalnız elindeki kararın doğruluğunu soruyorsa `atif-denetimi`, tersine kararları istiyorsa `karsi-gorus` yeteneğini kullanın.

## Önce sorun

- Hangi sonucu destekleyecek karar aranıyor, kimin için?
- Olayda belirleyici olan olgu ne? Kullanıcı bilmiyorsa olayı anlattırıp siz çıkarın.
- Dosya hangi yargı kolunda, hangi aşamada?
- Karar nerede kullanılacak: dilekçe mi, bilgi notu mu?

## Düşünme sırası

1. Hukuki sorunu bir cümleyle yazın.
2. Belirleyici olguyu ayırın: değişirse sonucun da değişeceği olgu hangisi?
3. Mahkemenin kullanacağı terimi bulun: kararlar kanunun diliyle yazılır.
4. Adayları eleyin. Konu kararda tartışılmış mı, yalnız bir tarafın iddiası olarak mı geçiyor? Belirleyici olgu aynı mı? Hüküm bu sorundan mı, usulden mi verilmiş?
5. Kararın dayandığı madde sonradan değişmiş mi?
6. Aynı konuda tersine karar var mı, ayrılık hangi olgudan doğuyor?
7. Kalan kararların bu olay için ne kadar güçlü olduğunu tartın: üst kurul mu, tek daire mi, tek karar mı?

## Araç sırası

- Adım 3: `mevzuat_ara(ifade:"tahliye taahhüdü")`; terimi maddenin metninden alın.
- Adım 1: `karar_ara(metin:"\"tahliye taahhüdü\"",alan:["hukuk"])`. Önce tek söz öbeğiyle arayın, çok karar gelirse sözcük ekleyip daraltın. Tırnak içinde 2–4 sözcük yazın, ek sözcüğün başına + koyun: işaretsiz konu iki istek harcayabilir. Olayı cümle olarak yazmayın, bütün sözcükler zorunlu aranır. Sonuçlar tarihe göre sıralıdır, ilgiye göre değil.
- Adım 2, daraltma: `karar_ara(metin:"\"tahliye taahhüdü\" +boş",daire:"3. Hukuk Dairesi")`. Daire adı metne değil `daire` alanına yazılır.
- Az karar çıkarsa sözcük azaltın, sonra istinaf ve ilk dereceye bakın: `karar_ara(metin:"\"tahliye taahhüdü\"",mahkeme_duzeyi:["istinaf","ilk_derece"])`. İkisi de yapılmadan «karar yok» demeyin.
- Boş gelirse tırnağı kaldırın: `karar_ara(metin:"+tahliye +taahhüdü")`; sonra eş anlamlı terimi deneyin. Anayasa Mahkemesi de `mahkeme_duzeyi` ile ayrıca istenir.
- Numarası biliniyorsa konuyla aramayın, önce arşivden isteyin: `karar_ara(esas_no:"2020/1234",nereden:"arsiv")`. Arşiv, ortak karar sınırından harcamaz. Daire bilinmese de olur, biliniyorsa `daire` alanına yazın. Aynı numara birçok dairede bulunabilir: karar numarasını ya da tarihini künyeden eşleştirin. Orada yoksa nereden yazmadan yineleyin: arşivde bulunmamak kararın olmadığını göstermez.
- Karar işini aynı anda birden çok alt ajana dağıtmayın: sınır bütün oturumlarda ortaktır, çoğu yarım döner. Tek ajan sırayla yapsın.
- Adım 4, ön okuma: `toplu_sorgu(belgeler:[{ad:"a",kimlik:"bedesten:123456789",sorgu:"tahliye taahhüdü"}])`. Sunacağınız kararı tam okuyun: `karar_getir(kimlik:"bedesten:123456789",depth:"full")`; kesilirse `devam_imleci` ile sürdürün.
- Adım 5: kararın `dayanak_durumu` alanı ve `underlying_norm_amended` uyarısı. Alan boşsa bakılamamıştır.
- Adım 6: `karsi_tez_tara(konu:"tahliye taahhüdü",maddeler:[{kanun_no:"6098",madde:"352"}])`; önce `ust_kararlar` alanı.

## Son denetim

- Sunulan her kararın tam metnini okudunuz mu? Okumadığınızı emsal diye sunmayın.
- Künyeler `kunye_dogrula(metin:"Yargıtay 3. HD 2024/1234 E., 2024/5678 K.")` çağrısından geçti mi?
- Tırnak içindeki söz mahkemenin kendi sözü mü, bir tarafın iddiası mı?
- Karşı yönde karar arandı mı ve bulunduysa yazıldı mı?
- Kararın dayandığı maddenin bugünkü metnine bakıldı mı?

## Çıktı

1. Kısa sonuç: okunan kararlar soruyu nasıl yanıtlıyor?
2. Karar başına: daire, esas ve karar numarası, tarih; bir cümle olay, bir cümle hüküm; bu olaya benzeyen ve ayrılan yönü; `resmi_link`.
3. Karşı yöndeki kararlar.
4. Aramanın sınırı: hangi mahkemeler, hangi sözcükler, metni okunan karar sayısı.
5. Emin olunmayanlar: «yerleşik görüş» demeyin, «okuduğum şu kararlarda» deyin. Benzer karar çıkmaması emsal olmadığını göstermez; kararın sonradan bozulup bozulmadığı görünmüyorsa bunu yazın.
6. «Bu derleme hukukçu incelemesinden geçmedi.»
