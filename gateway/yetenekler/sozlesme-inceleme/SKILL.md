---
name: sozlesme-inceleme
description: Bir sözleşmeyi, kullanım koşulunu ya da hizmet şartını bir tarafın gözünden madde madde inceleme, riskli hükmü kanun ve kararla karşılaştırma planı. Kullanıcı sözleşme kontrolü, imzadan önce görüş ya da hüküm önerisi istediğinde kullanın.
---

# Sözleşme incelemesi

## Ne zaman

Metin elde varken: imza öncesi, yenileme, fesih ya da ihtilaf aşamasında; uygulamaya konacak kullanım koşulu yazılırken. Metin yoksa önce isteyin. Sözleşmeden doğmuş bir uyuşmazlığın hukuku soruluyorsa `hukuk-arastirma` kullanın.

## Önce sorun

- Kimin için inceleniyor, karşı taraf kim?
- İmzalandı mı, hangi hükümler pazarlığa açık?
- Tarafların sıfatı ne: tüketici, tacir, işçi, kiracı, kamu kurumu?
- Ekler, atıf yapılan belgeler ve boş bırakılan alanlar nerede?
- Kullanıcının en çok korktuğu sonuç ne?

## Düşünme sırası

1. Metni bir kez baştan sona okuyun; edimleri, tarihleri ve parayı çıkarın.
2. Sözleşmeyi niteleyin. Türünü başlık değil edimler belirler; karma sözleşmede her edime ayrı bakın.
3. Uygulanacak emredici kuralları ve istisnalarını bulun. Tarafın sıfatı değişirse kural da değişebilir.
4. Hükümleri tek tek sınayın: bu hüküm kuralın hangi şartına takılıyor? Hukuka aykırı mı, yalnız pahalı mı?
5. Olmayanı arayın: teslim, kabul, fesih, sorumluluk, gizlilik, uyuşmazlık çözümü, tebligat için hüküm var mı?
6. Uyuşmazlık çıktığını varsayın: hangi olguyu kim, hangi belgeyle kanıtlayacak? Sözleşme bu kaydı tutturuyor mu?
7. Karşı tarafın avukatı olun: bu metni müvekkilinize karşı nasıl kullanırdı?
8. Her bulguyu önem ve düzeltilebilirlik yönünden tartın.

## Araç sırası

- Adım 2 ve 3: `mevzuat_ara(ifade:"hizmet sözleşmesi fesih")`; her riskli hüküm için kendi konusuyla yeniden: `mevzuat_ara(ifade:"genel işlem koşulları")`.
- Adım 3: bulduğunuz maddeleri birlikte açın: `toplu_sorgu(belgeler:[{ad:"gik",tr_uri:"tr://kanun/6098/m20"},{ad:"ceza",tr_uri:"tr://kanun/6098/m182"}])`. Hükmün emredici olup olmadığını maddenin sözünden okuyun.
- Adım 4, yalnız gerçekten tartışmalı hükümlerde: `karar_ara(metin:"\"ceza koşulu\" indirim",alan:["hukuk"])`, sonra `karar_getir(kimlik:"bedesten:123456789",sorgu:"ceza koşulu")`.
- Adım 5, kişisel veri aktarılıyorsa `kvkk-incelemesi`, yazılım hizmetiyse `yazilim-uyumu` planından yararlanın.
- Adım 7: `karsi_tez_tara(konu:"genel işlem koşulu")`.
- Sözleşmedeki bildirim ve fesih günleri sözleşmenin kendi hükmünden hesaplanır; yasal bir süre söz konusuysa `hesapla` aracının `sure` listesine bakın.

## Son denetim

- Her bulgu metindeki bir hükme ya da eksik hükme bağlandı mı, alıntı aynen mi?
- Hukuki iddiaların dayandığı maddeler bu oturumda açıldı mı ve `kunye_dogrula(metin:"TBK m. 20 … TBK m. 182 …")` çağrısından geçti mi?
- Önerdiğiniz cümle sözleşmenin öbür hükümleriyle çelişiyor mu?
- Karşı tarafın itirazı düşünüldü mü?
- Hukuki sorun ile ticari tercih ayrı ayrı mı yazıldı?

## Çıktı

1. Kısa sonuç: bu hâliyle imzalanabilir mi, hangi hükümler düzelirse?
2. Bulgular, önem sırasıyla: hükmün yeri ve kısa alıntısı, sorun, dayanak (`resmi_link` ile), önerilen cümle.
3. Eksik hükümler, eksik ekler, karşı tarafa sorulacaklar.
4. Karşı görüş: karşı tarafın önerinize vereceği yanıt ve geri çekilebileceğiniz nokta.
5. Emin olunmayanlar: maddeyi okuduysanız bile «geçersiz sayılabilir» deyin, kesinleştirmeyin. Yabancı hukuk seçildiyse bu sunucunun Türk hukukunu taradığını yazın. Vergi ve harç tutarı yazmayın. Şekil koşulunu maddeden okumadan «adi yazılı yeter» demeyin.
6. «Bu inceleme verilen metinle sınırlıdır ve hukukçu incelemesinden geçmedi.»
