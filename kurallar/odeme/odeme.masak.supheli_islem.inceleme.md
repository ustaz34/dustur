# İnceleme: odeme.masak.supheli_islem

- İnceleyen: claude-opus-5-6 (2026-12-28); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 403f40abe46f791a1301eea830d2e2fe1a2412e542f005ac4a86c00e8ba32d41

## Tetik ve istisnalar

Tetik `herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci, sektor: bankacilik]`: 200713012 m.4/1-a ve e'deki kesin yükümlüler. Yazılım aboneliği satan firma, ilan sitesi, ödemesini lisanslı sağlayıcıyla alan mağaza, sınırlı ağ kartı ve bankaya hizmet veren yazılımcı → dönmez; ödeme ve elektronik para kuruluşu, cüzdan, satıcı adına kendisi tahsilat yapan pazaryeri, banka ve ödeme hizmeti sunan PTT (m.4/1-i) → döner; ödeme alanları bilinmeyen proje → koşullu. Doğru. Öbür yükümlülere dönmediğini metin söylüyor.

## Özet ve parametreler

- Bildirim yükümlülüğü ve «yapılmaya teşebbüs edilen» işlem (Kanun m.4/1), tutar gözetilmemesi ve terörün finansmanı (Yönetmelik m.27/1–2), araştırma ve form (m.28/1), ek bildirim (m.28/3), bildirimi yapacak kişi (m.27/2), devamlı bilgi vermeyle ilişkisi (m.27/4): tutuyor.
- **Süre:** m.28/2 «işleme ilişkin şüphenin oluştuğu tarihten itibaren en geç on iş günü»; kural sayıyı, birimi ve başlangıcı doğru yazıyor. Kanun alıntısında geçmediği için parametre değildir.
- **Gizlilik:** Kanun m.4/2'deki «hiç kimseye» sözü ve iki ayrığı (yükümlülük denetimi elemanları, yargılama sırasında mahkemeler) metindeki gibi. «Bildirimin yapılacağı da söylenemez» ve personeli bağlaması m.29/1–2'de var. Müşteriye giden mesaj ve ekran örneği hükmün doğrudan sonucudur ve yazılımcıya ne yapmayacağını anlatır.
- **Yaptırım:** m.4/1 ihlali için idari para cezası (m.13/1, 50.000 TL; finansal kuruluşta iki kat ve yüzde beş alt sınırı; m.13/5; m.28), m.4/2 ihlali için hapis ve adli para cezası (m.14/1). İki fıkranın yaptırımı karıştırılmamış.

Onayı engellemeyen notlar:

1. (Minor) Bildirim yapıldığı bilgisi yurt dışındaki merkeze, şubeye ve bağlı birimlere de verilemez (m.29/3). «Hiç kimseye» bunu kapsar; grup içi raporlama yazılımı için ayrıca anılabilir.
2. (Minor) Kimlik tespiti yapılamadığı için reddedilen işlemin şüpheli olup olmadığı ayrıca değerlendirilir (m.22/3).

## Normlar hiyerarşisi

Kanun m.4/3 usulü yönetmeliğe bırakır; Yönetmelik m.27–29 Kanunla uyumlu ve gizliliği bildirim öncesine genişletir. Kural iki kaynağı ayırarak yazıyor.

## İçtihat ve Kurul kararları

Canlı içtihat ve MASAK duyurusu taraması yapılmadı; yalnız eldeki kanun ve yönetmelik metinleri karşılaştırıldı. `celiski_taramasi: kismi`.

## Doktrin

Bakılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (görüntü 2026-12-15): 5549 m.2, 4, 6, 13, 14, 27, 28. Beş alıntı `kural-dogrula` ile DEĞİŞMEDİ (2026-12-28).
- `tr://yonetmelik/200713012` m.4, 22, 27–30, 32 ve yürürlük çizelgesi: resmî sitenin birleştirilmiş metni, 28/12/2026'da kapıdan alınmış kopya. 7/10/2026 değişikliği (m.5, 16, 24, 24/A, 38) bu maddelerden hiçbirine dokunmuyor.

## Önceki karar (surum 1): onay

Muhatap, koşul, süre, süre başlangıcı, gizlilik ayrıkları ve iki ayrı yaptırım metinle tutuyor; sonucu değiştiren atlanmış bir ayrık bulunmadı.

## İkinci inceleme (surum 2, `1e4e9d51`)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ve ilk inceleyenden ayrı ajandır; yazarın raporu okunmadı. Gerçek hukukçu onayı değildir.

Önceki bulgular: Minor 1 (yurt dışı birimlere bilgi verilememesi, m.29/3) KAPANDI. Minor 2 (reddedilen işlemin değerlendirilmesi, m.22/3) KAPANDI; ancak yazılan cümle fıkranın tamamını taşımıyor (aşağıda).

Öbür cümleler 5549 m.4, 13, 14 ve Yönetmelik m.27–29 ile tutuyor. Tetik değişmedi.

**Important 1. Kurulmayan iş ilişkisi değerlendirme dışında kalmış okunuyor.** Yönetmelik m.22/3 «bu maddenin birinci ve ikinci fıkralarında belirtilen hallerin» şüpheli işlem olup olmadığının değerlendirilmesini ister. m.22/1 yalnız işlemin yapılmamasını değil, iş ilişkisinin kurulmamasını da kapsar. Kural yalnız «reddedilen işlemi» ve «sona erdirilen iş ilişkisini» sayıyor; kimlik doğrulaması başarısız olan hesap açma başvurusunu (yazılımda en sık hâl) şüpheli işlem değerlendirmesine sokmayan bir akış bu cümleye uyar.

Onayı engellemeyen not:

1. (Minor) Uyum görevlisine yapılan dâhili bildirimler de gizlilik kapsamındadır (m.29/2); iç bildirim kuyruğunun erişimini etkiler, kuralda yok.

- Karar (bu bölüm): duzelt. Durum değiştirilmedi.

## Önceki karar (surum 2): duzelt

1. (Important 1) «Kimlik tespit edilemediği … ayrıca değerlendirilir (Yönetmelik m.22/3).» yerine «Kimlik tespit edilemediği ya da iş ilişkisinin amacı yeterince öğrenilemediği için kurulmayan iş ilişkisinin ve yapılmayan işlemin, kimlik yeniden tespit ve teyit edilemediği için sona erdirilen iş ilişkisinin şüpheli işlem olup olmadığı ayrıca değerlendirilir (Yönetmelik m.22/3).»
2. (Minor 1) «Uyum görevlisi atanan yükümlüde uyum görevlisine yapılan dâhili bildirimler de gizlilik kapsamındadır (Yönetmelik m.29/2).»

## Üçüncü inceleme (surum 3, `c269a0aa`)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ve önceki inceleyenlerden ayrı bir oturumdur; yazarın raporu okunmadı. Gerçek hukukçu onayı değildir.
- Bakılan kaynaklar: `tr://yonetmelik/200713012` m.4, 22, 27–33, 46 ve dipnotları (28/12/2026 kopyası); 5549 m.4, 13, 14, 28 tam madde (tohum, 15/12/2026).

Önceki bulgular: Important 1 (kurulmayan iş ilişkisi, m.22/3) KAPANDI: kurulmayan ilişki, yapılmayan işlem ve sona erdirilen ilişki birlikte yazılı. Minor 1 (dâhili bildirimlerin gizliliği, m.29/2) KAPANDI.

Cümle cümle: bildirim ödevi (5549 m.4/1), tutar gözetilmemesi ve terörün finansmanı (m.27/1–2), araştırma, form, on iş günü ve ek bildirim (m.28/1–3), bildirimi yapan (m.27/2), devamlı bilgi vermeyle ilişki (m.27/4), gizlilik ve ayrıkları (5549 m.4/2; m.29/1–3), yaptırımlar (5549 m.13/1, 13/5, 14/1, 28) metinle tutuyor. Tetik değişmedi.

Onayı engellemeyen notlar:

1. (Minor) 5549 m.14/2: gizlilik suçunda tüzel kişiler hakkında güvenlik tedbirine de hükmolunur.
2. (Minor) Bildirimi elektronik ortamda yapan uyum görevlisi, sisteme erişim sağlayan kart, şifre ve araçları kimseye veremez (m.29/2 son cümle).

- Karar (bu bölüm): onay.

## Karar: onay

Muhatap, koşul, süre ve başlangıcı, gizlilik ayrıkları ve iki ayrı yaptırım güncel metinle tutuyor; sonucu değiştiren atlanmış bir ayrık bulunmadı. Çelişki taraması kısmidir (canlı içtihat ve MASAK duyurusu taranmadı).
