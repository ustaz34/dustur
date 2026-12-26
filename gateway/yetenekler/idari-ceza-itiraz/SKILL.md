---
name: idari-ceza-itiraz
description: İdari para cezasına karşı başvuru yolunu ve son günü bulma, itiraz gerekçelerini çıkarma ve dilekçe taslağı hazırlama planı. Trafik, belediye, SGK, vergi, KVKK, tüketici, rekabet gibi her kurumun verdiği ceza için kullanın.
---

# İdari para cezasına itiraz

## Ne zaman

Bir idareden para cezası ya da ona bağlı yaptırım geldiğinde. Mahkemenin verdiği ceza, icra takibi ve vergi aslı için kullanmayın; bunlarda `hukuk-arastirma` ile yolu ayrıca bulun.

## Önce sorun

- Ceza kararının metnini isteyin. Cezayı veren makam, dayandığı kanun ve madde orada yazar; bunlar olmadan süre de yol da söylenmez.
- Ne zaman ve nasıl tebliğ edildi (elektronik, elden, posta, kapıya yapıştırma)?
- Fiil, yeri ve günü ne; tutanağı kim düzenledi, fotoğraf ya da ölçüm var mı?
- Ödendi mi, daha önce başvuru yapıldı mı?
- Kullanıcı cezanın kaldırılmasını mı, indirilmesini mi istiyor?

## Düşünme sırası

1. Önce süre. Son gün yakınsa gerekçe çalışması sonraya kalır.
2. Kararı niteleyin: hangi kanuna göre verilmiş, hangi başvuru yoluna bağlı? Kararda yazan yol ile kanunu karşılaştırın.
3. Kabahatin şartlarını maddeden çıkarın ve her birini tutanaktaki olguyla eşleyin.
4. Usulü denetleyin: yetki, tebligat, savunma, gerekçe, zamanaşımı, tutarın hesabı. Hangilerinin arandığını maddeden okuyun.
5. İspata bakın: idarenin elinde ne var, siz neyi hangi belgeyle çürütebilirsiniz?
6. İdarenin savunmasını yazın: tutanağın gücüne ve maddeye nasıl dayanır?
7. Gerekçeleri güçlüden zayıfa dizin; olgusu olmayan gerekçeyi atın.

## Araç sırası

- Adım 1 ve 2: `hesapla(sure:"idari_para_cezasi",kanun_no:"5326",baslangic:"2026-12-01",teblig:"fiziki")`. `kanun_no` alanına cezanın dayandığı kanunu yazın, örnekteki sayıyı değil. Araç başka bir süre adı isterse `ne_yapmali` alanını izleyin. Vergi Usul Kanunundaki vergi cezası ayrıdır, `kanun_no` yazılmaz: `hesapla(sure:"idari_dava",baslangic:"2026-12-01",mahkeme:"vergi")`. Gümrük cezası bu yola girmez.
- Adım 1, indirimli ödeme: `hesapla(sure:"ceza_indirimli_odeme",kanun_no:"5326",baslangic:"2026-12-01")`. Ödemenin başvuruya etkisini maddeden okuyun.
- Adım 3: `mevzuat_getir(mevzuat_no:"2872",madde:"20")` gibi, cezanın kendi maddesi.
- Adım 2 ve 4: genel kurallar `mevzuat_getir(mevzuat_no:"5326",sorgu:"idari para cezası başvuru")`; kanunun kendi başvuru hükmü `mevzuat_ara(ifade:"çevre idari para cezası itiraz")`.
- Adım 4 ve 5: `karar_ara(metin:"\"idari para cezası\" tebligat",alan:["ceza","idare"])`. Görevli yargı yeri tartışmalıysa `karar_ara(metin:"\"idari para cezası\" görev",mahkeme_duzeyi:["uyusmazlik"])`; bu kararların metni kişi adları gizlenerek gelir, `[…]` gizlenen sözdür. Kurul cezasında `kurum_karari_ara(kurum:"kvkk",sorgu:"idari para cezası")`.
- Kullanacağınız karar: `karar_getir(kimlik:"bedesten:123456789",depth:"full")`.
- Adım 6: `karsi_tez_tara(konu:"idari para cezası tutanak")`.

## Son denetim

- Son gün araçla hesaplandı mı, başlangıç günü tebliğ belgesine dayanıyor mu?
- Başvuru yeri maddeden okundu mu, yoksa yalnız ceza kararında yazdığı için mi yazıldı?
- Taslak `kunye_dogrula(metin:"taslağın tamamı")` çağrısından geçti mi, maddelerin güncel metni açıldı mı?
- Her gerekçenin karşısında bir olgu ve bir kanıt var mı?
- İdarenin en güçlü savunmasına yanıt verildi mi?
- Taslakta uydurulmuş ad, numara ya da tarih kaldı mı? Bilinmeyen yer `[…]` ile boş bırakılır.

## Çıktı

1. İlk satır: son gün ve başvuru yeri, dayanağıyla ve bağlantısıyla.
2. En güçlü gerekçeler: olgu, madde ya da karar, kanıt.
3. Karşı görüş: idarenin savunması ve yanıtınız.
4. Taslak dilekçe: makam, taraflar, karar künyesi, tebliğ günü, olay, gerekçeler, kanıtlar, istem.
5. Emin olunmayanlar: kanunu belirsiz cezada süre ve yol yazılmaz; `hesapla` tarih vermediyse nedeni aktarılır; başvurunun ödemeyi durdurup durdurmadığı ve cezanın artıp artmayacağı maddeden okunamadıysa söylenir. Kazanma olasılığı yazılmaz.
6. Eksik belge listesi ve «Bu taslak hukukçu incelemesinden geçmedi.»
