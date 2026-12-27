---
name: hukukcu-gibi-dusun
description: Her hukuk işinin başlangıcı. Olayı ayırma, niteleme, kural ve istisna, şart şart eşleme, ispat, karşı sav ve risk sırasıyla düşünme yöntemi ve hangi yeteneğe geçileceğini seçen yönlendirici. Türk hukukuyla ilgili bir soru ya da görev geldiğinde önce bunu kullanın.
---

# Hukukçu gibi düşünmek

## Ne zaman

Türk hukukuna değen her işte, araç çağırmadan önce. Düşünme sırası burada, işin ayrıntısı özel yetenektedir:

- Neler yapılabildiği soruluyor, uygun araç belli değil: `dustur-kullanimi`.
- Belirli bir işe uymayan hukuki soru: `hukuk-arastirma`.
- Benzer mahkeme kararı isteniyor: `emsal-karar`.
- Hazır metindeki atıflar denetlenecek: `atif-denetimi`.
- Tezin zayıf yanı, karşı tarafın savı soruluyor: `karsi-gorus`.
- Son gün, kalan gün soruluyor: `sure-hesabi`.
- Uygulama, site, veritabanı, yeni özellik: `yazilim-uyumu`.
- Kişisel veri, aydınlatma metni, rıza, ihlal: `kvkk-incelemesi`.
- Sözleşme ya da kullanım koşulu: `sozlesme-inceleme`.
- Hükmün bugünkü ya da eski hâli, değişiklik takibi: `mevzuat-degisikligi`.
- Program hukuka değiyor, değişince haber gelsin: `proje-aboneligi`.
- İdari para cezası: `idari-ceza-itiraz`.
- Teslimden hemen önce, her işte: `son-kontrol`.

Bir iş birden çoğuna giriyorsa önce süreyi, sonra asıl işi, en son `son-kontrol` yeteneğini kullanın. Yalnız kodla ilgili, hukuki sonucu olmayan işte kullanmayın.

## Önce sorun

- Kimin tarafındasınız, ne isteniyor: bilgi mi, karar mı, belge mi?
- İş hangi aşamada: henüz uyuşmazlık yok, ihtar geldi, dava açıldı, karar çıktı?
- Hangi olay hangi gün oldu, tebliğ var mı?
- Elinizde hangi belge var? Belgeyi görmeden içeriğini varsaymayın.

Yanıtı sonucu değiştirecek soruyu sorun, ötekini sormayın. Yanıt alınamıyorsa varsayımı yazın ve sonucu ona bağlayın.

## Düşünme sırası

1. **Olayı ayırın.** Bilinen olgu, iddia ve yorum üç ayrı listedir. Tarihleri sıraya dizin.
2. **Niteleyin.** Taraflar arasındaki ilişki hukukta ne ad alır? Kullanıcının koyduğu ad bağlayıcı değildir. İki niteleme de olasıysa ikisini de yürütün.
3. **Kuralı ve istisnasını bulun.** Özel hüküm genel hükümden önce aranır. Kuralı okuduktan sonra «hangi hâlde uygulanmaz» diye sorun.
4. **Şartlara bölün.** Maddeyi koşullarına ayırın, her koşulun karşısına onu karşılayan olguyu ve belgeyi yazın. Karşısı boş kalan koşul sonucun zayıf noktasıdır.
5. **İspatı düşünün.** Her olguyu kim, neyle kanıtlayacak? Yükün kimde olduğunu varsaymayın, maddeden ve karardan okuyun.
6. **Karşı tarafın yerine geçin.** En güçlü savını onun ağzından, inandırıcı biçimde yazın. Zayıf hâlini çürütmek işe yaramaz.
7. **Belirsizliği tartın.** Belirsizlik olguda mı, kuralda mı, uygulamada mı? Yanlış çıkarsa kullanıcı ne kaybeder?
8. **Sonucu bağlayın.** Sonuç önceki adımlardan çıkmalı. Adımların birinde boşluk varsa sonuç koşulludur.

## Araç sırası

- Adım 2 ve 3: `mevzuat_ara(ifade:"haksız fiil zamanaşımı")`, sonra `eslesen_maddeler` alanındaki adresi açın: `mevzuat_getir(tr_uri:"tr://kanun/6098/m72")`.
- Adım 3, birden çok hüküm: `toplu_sorgu(belgeler:[{ad:"a",tr_uri:"tr://kanun/6098/m49"},{ad:"b",tr_uri:"tr://kanun/6098/m72"}])`.
- Adım 4 ve 5: `karar_ara(metin:"\"haksız fiil\" ispat",alan:["hukuk"])`, sonra `karar_getir(kimlik:"bedesten:123456789",depth:"full")`.
- Adım 6: `karsi_tez_tara(konu:"haksız fiil zamanaşımı")`.
- Adım 7: tarihli iş varsa `hesapla(sure:"hukuk_cevap_dilekcesi",baslangic:"2026-12-01")`.
- Adım 8: `kunye_dogrula(metin:"taslağın tamamı")`.

## Son denetim

- Dayandığınız her maddenin ve kararın metnini bu oturumda açtınız mı? Bellekten yazılan hüküm dayanak değildir.
- Her atıf `kunye_dogrula` aracından geçti mi?
- Karşı sav gerçekten arandı mı, yoksa siz mi uydurdunuz?
- Tarihli iş varsa son gün hesaplatıldı mı?
- `uyari` ve `agent_action_hint` alanlarının söyledikleri yanıta yazıldı mı?

## Çıktı

1. Kısa sonuç, koşuluyla birlikte.
2. Dayanaklar: madde ve karar künyesi, `resmi_link` bağlantısı.
3. Şart çizelgesi: koşul, olgu, belge, durum.
4. Karşı görüş ve yanıtınız.
5. Emin olunmayanlar: neyin bilinmediği ve nasıl öğrenileceği. Boş arama ve erişilemeyen kaynak «yok» diye yazılmaz.
6. Kapanış: «Bu çalışma bir hukukçu incelemesinden geçmedi.»
