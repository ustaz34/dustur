---
name: karsi-gorus
description: Bir hukuki tezin zayıf yanını, farklı sonuçlu kararları, maddenin istisnasını ve makaleleri bulma planı. Kullanıcı karşı tarafın ne diyeceğini, tezinin riskini ya da kararların bölünüp bölünmediğini sorduğunda kullanın.
---

# Karşı görüş taraması

## Ne zaman

Ortada savunulacak bir tez varken: dilekçe öncesi, müzakere öncesi, görüş yazarken. Henüz tez yoksa önce `hukuk-arastirma` ile kurun. Tarama kimin haklı olduğunu söylemez.

## Önce sorun

- Tez bir cümleyle ne, kim savunuyor?
- Karşı taraf bugüne kadar ne dedi, elinde hangi belge var?
- Karar verecek makam hangisi?
- Kullanıcı riski görmek mi istiyor, yanıt hazırlamak mı?

## Düşünme sırası

1. Tezi halkalarına ayırın: olgu, niteleme, kural, sonuç. Karşı görüş en zayıf halkaya gelir.
2. Kuralın istisnasını okuyun: olay istisnaya itilebilir mi?
3. Üst kurul kararı var mı? Tezin aleyhineyse öbür bulgular ikinci plandadır.
4. Farklı sonuçlu kararları karşılaştırın: hukuki soru mu ayrı, olgu mu, yoksa gerçekten görüş ayrılığı mı var?
5. İspat yönünden bakın: karşı taraf kuralı tartışmadan yalnız olguyu inkâr ederse ne kalır?
6. Karşı tarafın en güçlü savını onun ağzından yazın, sonra yanıtlayın. Yanıtlayamadığınızı gizlemeyin.
7. Riski sözle derecelendirin ve nedenini yazın; yüzde vermeyin.

## Araç sırası

- Adım 1: araca iddia değil konu verilir: «taahhüt geçersizdir» değil «tahliye taahhüdü».
- Adım 2, 3 ve 4: `karsi_tez_tara(konu:"tahliye taahhüdü",maddeler:[{kanun_no:"6098",madde:"352"}])`. Maddeyi bilmiyorsanız önce `mevzuat_ara(ifade:"tahliye taahhüdü")`. Tek bölüm yeterse `bolumler` alanı: `kararlar`, `dagilim`, `istisna`, `doktrin`.
- Yanıtı okuma sırası: `ust_kararlar`, `istisnalar`, `sonuc_gruplari` (`konu_alintisi` konunun mahkeme gerekçesindeki cümlesidir; `karsi_oy` değeri `true` ise karşı oyu da okuyun), `olculmeyen_kararlar` (konuyla ilgisi ölçülmedi, ana listenin yerini tutmaz), `doktrin` (yalnız künye ve bağlantı), `kapsam`, `soylenemeyen`. `durum` değeri `yapilamadi` ya da `kismi` olan bölüm boş sonuç değildir.
- Liste boşsa ya da karar gösterilmediyse `kapsam` nedenini yazar: karşı karar yok demek değildir, konuyu daha kısa ya da başka terimle yeniden sorun.
- Adım 4: gösterilen karar yine de başka bir soruyu çözüyor olabilir. Kullanacağınızı açın: `karar_getir(kimlik:"bedesten:123456789",depth:"full")`.
- Adım 5 ve 6: karşı tarafın terimiyle arayın: `karar_ara(metin:"\"irade fesadı\" taahhüt",alan:["hukuk"])`. Temel hak yönü varsa `karar_ara(metin:"\"mülkiyet hakkı\" tahliye",mahkeme_duzeyi:["anayasa"])`.

## Son denetim

- Karşı görüş diye yazdığınız her kararın metnini okudunuz mu, aynı hukuki soruyu mu yanıtlıyor?
- Künyeler `kunye_dogrula` aracından geçti mi?
- Dayanılan maddenin güncel metni açıldı mı; `dayanak_durumu` alanına bakıldı mı?
- Sayılar paydasıyla mı yazıldı («metni okunan 14 karardan 3'ü bozma»)?
- `kapsam` ve `soylenemeyen` içeriği aktarıldı mı?

## Çıktı

1. Kısa sonuç: tezin en zayıf halkası ve riskin derecesi, nedeniyle.
2. Karşı savlar, güçlüden zayıfa: sav, dayanağı (`resmi_link` ile), yanıtınız, yanıtın dayanağı ya da «yanıt bulunamadı».
3. Tezi destekleyen dayanaklar.
4. Kararların ayrıldığı nokta.
5. Emin olunmayanlar: «karşı görüş yok» yazılmaz, «şu kapsamda bulunamadı» yazılır. Tarama eğilim ölçmez, davanın sonucunu göstermez. Okunmayan makalenin görüşü aktarılmaz.
6. «Bu tarama hukukçu incelemesinden geçmedi.»
