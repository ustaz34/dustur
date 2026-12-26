---
name: son-kontrol
description: Hukuki yanıtı, dilekçeyi, raporu ya da uyum listesini teslim etmeden önceki zorunlu denetim. Atıfları, güncel metni, karşı görüşü, süreyi, uyarıları ve dilin ölçüsünü sınar. Türk hukukuna dayanan her çıktının son adımında kullanın.
---

# Teslim öncesi son kontrol

## Ne zaman

Kendi yazdığınız hukuki çıktı kullanıcıya gitmeden hemen önce, her seferinde. Başkasının hazır metni denetleniyorsa `atif-denetimi` kullanın. Yazmaya yeni başlıyorsanız erken: önce `hukukcu-gibi-dusun`.

## Önce sorun

Bu adımda soru kullanıcıya değil kendinizedir:

- Kullanıcı tam olarak ne istemişti, çıktı onu mu yanıtlıyor?
- Hangi varsayımla yazdınız, kullanıcı bu varsayımı biliyor mu?
- Çıktı yanlışsa ne kaybedilir? Kayıp büyükse aşağıdaki hiçbir adım atlanmaz.

Yanıtı sonucu değiştirecek bir soru açık kaldıysa teslim etmeyin, sorun.

## Düşünme sırası

1. Metni ilk kez gören karşı tarafın avukatı gibi okuyun: ilk nereden saldırırdı?
2. Her hukuki cümlenin yanına kaynağını koyun. Kaynağı olmayan cümle ya kaynak bulur ya çıkar.
3. Her kaynağın cümleyi taşıyıp taşımadığına bakın: «olabilir» diyen karardan «olur» çıkarılmaz.
4. Şart çizelgesini yeniden yürütün: karşısı boş şart var mı, sonuç buna göre koşullu mu?
5. İspatı yoklayın: dayandığınız olguların hangisi belgesiz?
6. Belirsizlikleri toplayın: hepsi görünür yerde mi, dipte mi saklı?
7. Sonucu bir cümleyle söyleyin. Söyleyemiyorsanız metin hazır değildir.

## Araç sırası

- Adım 2: `kunye_dogrula(metin:"çıktının tamamı")`. `var` ve `kunye_eslesir` ikisi de `true` olmayan atıf çıkarılır ya da «doğrulanamadı» diye işaretlenir. `butce_asildi` ve `ayiklanamayan_atif_olasi` varsa kalanı yeniden sorun.
- Adım 3: bu oturumda açılmamış kaynakları açın: `toplu_sorgu(belgeler:[{ad:"m72",tr_uri:"tr://kanun/6098/m72"},{ad:"k1",kimlik:"bedesten:123456789",sorgu:"zamanaşımı"}])`. `yururlukte` değeri `mulga` olan hükmü güncel kural gibi yazmayın.
- Adım 3, alıntı: `kunye_dogrula(atiflar:[{tur:"karar",mahkeme:"Yargıtay",daire:"3. Hukuk Dairesi",esas_no:"2024/1234",karar_no:"2024/5678",alinti:"alıntının kendisi"}])`.
- Adım 1: karşı görüş hiç aranmadıysa `karsi_tez_tara(konu:"haksız fiil zamanaşımı")`.
- Adım 5 ve 6, tarih geçiyorsa: `hesapla(sure:"hukuk_cevap_dilekcesi",baslangic:"2026-12-01")`.
- Boş ya da eksik dönen aramalar için kaynağın durumuna bir kez bakın: `kaynak_saglik(kaynak:"bedesten")`.

## Son denetim

Düzeltilebilen «hayır» teslimden önce düzeltilir, düzeltilemeyen çıktıda açıkça yazılır.

- Her atıf `kunye_dogrula` aracından geçti mi?
- Dayanılan her maddenin güncel metni ve her kararın kendisi okundu mu?
- Karşı görüş arandı mı ve yazıldı mı?
- Süre varsa araçla hesaplandı mı, hangi güne dayandığı yazıldı mı?
- `uyari`, `agent_action_hint` ve notların söylediği çekinceler aktarıldı mı?
- «Kesin», «mutlaka», «her zaman», «hiçbir zaman» sözlerinin her biri kaynağın kendisinde var mı?
- Kişisel veri, uydurma ad, numara ya da tarih kaldı mı?
- `tr_uri` yerine `resmi_link` mi verildi?

## Çıktı

Denetlenen metin şu sırayla teslim edilir:

1. Kısa sonuç.
2. Dayanaklar, bağlantılarıyla.
3. Karşı görüş.
4. Emin olunmayanlar: doğrulanamayan atıf, okunamayan kaynak, varsayım, «hayır» kalan denetim maddesi.
5. Yapılacak iş ve varsa son gün.
6. «Bu çalışma hukukçu incelemesinden geçmedi.»

Denetimin dökümünü ayrıca yazmayın; bulduğunuz eksiği düzeltin, düzeltemediğinizi dördüncü başlığa koyun.
