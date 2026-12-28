# İnceleme: odeme.masak.muhafaza_ve_bilgi

- İnceleyen: claude-opus-5-6 (2026-12-28); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 7d8f01b902d9a890ae454245fd7b076768fb4f8725db849e7180fd88219690e8

## Tetik ve istisnalar

Tetik `herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci, sektor: bankacilik]`. Bankalar (200713012 m.4/1-a) ile ödeme ve elektronik para kuruluşları (m.4/1-e) kesin yükümlüdür. Yazılım aboneliği satan firma, ilan sitesi, mağaza, sınırlı ağ kartı ve bankaya hizmet veren yazılımcı → dönmez; satıcı adına kendisi tahsilat yapan pazaryeri, cüzdan, ödeme kuruluşu, banka → döner. PTT de yükümlüdür (m.4/1-i); ödeme hizmeti sunan PTT projesine dönmesi doğrudur.

Bilgi verme görevi (m.7) yükümlü olmayanı da bağlar. Kural bunu söylüyor, ama yalnız yükümlüye dönüyor; istek üzerine doğan bir görev olduğu için kabul edilebilir.

## Özet ve parametreler

- Sekiz yıl ve üç ayrı başlangıç (Kanun m.8/1), hesapta başlangıcın kapanış olması (Yönetmelik m.46/1), bildirim ve gerekçe kayıtları (m.46/2): tutuyor. `muhafaza_suresi: 8 yıl` alıntıda geçiyor; `olcum_baslangici: null` doğru, çünkü tek başlangıç yok.
- Bilgi verme (Kanun m.7/1–2), yazılı istek ve en az yedi gün (Yönetmelik m.31/4): tutuyor.
- Ceza (Kanun m.14/1): 7 ve 8. madde ihlali için doğru; m.13'teki idari para cezası bu iki maddeyi saymaz, kural da saymıyor.
- «Bu süre dolmadan imha edilemez» sözü metinde yazılı değildir; saklama yükümlülüğünün zorunlu sonucudur ve `odeme.kayit.yurt_ici_saklama` ile aynı dildedir.

**Important 1. Bankaya dönen kural, bankanın daha uzun süresini söylemiyor.** Kural «Başka bir kanun daha uzun süre istiyorsa o süre de işler» deyip yalnız ödeme ve elektronik para kuruluşunun on yılını anıyor. 5411 m.42'ye göre banka, alınan yazıları ve faaliyetleriyle ilgili belgeleri on yıl saklar. Katalogda bu süreyi söyleyen kural yok (`kurallar/saklama/kayitlar.yaml`, «Bankanın kendi belge ve yazışması» satırı): bankanın yazılımcısı bu yanıtta sekiz yıldan başka süre görmez ve silmeyi ona göre kurar.

## Normlar hiyerarşisi

Kanun m.8 ile Yönetmelik m.46 aynı süreyi verir; Yönetmelik hesap belgelerinin başlangıcını ekler. `odeme.kayit.yurt_ici_saklama` (6493 m.23/1, on yıl, yurt içi) ile çelişki yok, iki süre birlikte işler ve iki kural da bunu söylüyor.

## İçtihat ve Kurul kararları

Bakılmadı (canlı kaynağa gidilmedi). Onayda değer `kismi` olmalıdır.

## Doktrin

Bakılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (görüntü 2026-12-15): 5549 m.2, 4, 7, 8, 13, 14, 27; 6493 m.23; 5411 m.42. Beş alıntı `kural-dogrula` ile DEĞİŞMEDİ (2026-12-28).
- `tr://yonetmelik/200713012` m.4, 31, 46 ve yürürlük çizelgesi: resmî sitenin birleştirilmiş metni, 28/12/2026'da kapıdan alınmış kopya. 7/10/2026 değişikliği (m.5, 16, 24, 24/A, 38) bu maddelere dokunmuyor.

## Önceki karar (surum 1): duzelt

1. (Important 1) «Başka bir kanun daha uzun süre istiyorsa o süre de işler: ödeme ve elektronik para kuruluşu, …» yerine: «Başka bir kanun daha uzun süre istiyorsa o süre de işler: banka, aldığı yazıları ve faaliyetleriyle ilgili belgeleri on yıl saklar (5411 sayılı Kanun m.42); ödeme ve elektronik para kuruluşu, …».
2. (Minor 1) Yükümlü, yerinde denetimde bilgi işlem sistemini denetimin amacına uygun olarak denetim elemanlarına açar ve verilerin güvenliğini sağlar (Yönetmelik m.31/3); bilgi istenen usul, şekil ve sürede gecikmeksizin verilir (m.31/1). Yazılımı doğrudan ilgilendirir, bir cümle yeter.

Kuralın dışında kalan ilgili bulgu: saklama sözlüğü bu kurala bağlanmadı. Banka ve ödeme kuruluşu profilinde kural döndüğü hâlde `ne_kadar_saklanir` yanıtı «Suç gelirleri mevzuatındaki işlem kaydı» için «süre kuralı yok» diyor.

## İkinci inceleme (surum 2, `1e4e9d51`)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); kuralı yazandan ve ilk inceleyenden ayrı ajandır; yazarın raporu okunmadı. Gerçek hukukçu onayı değildir.

Önceki bulgular:

- Important 1 (bankanın on yılı): KAPANDI. 5411 m.42 cümlesi eklendi.
- Minor 1 (Yönetmelik m.31/1 ve 31/3): KAPANDI.
- Genel bulgu (saklama sözlüğü): KAPANDI. `kurallar/saklama/kayitlar.yaml` kimlik tespiti satırı bu kurala bağlı, `kuralsiz` satırı öbür yükümlülere daraldı.

Değişen cümleler 5411 m.42, 5549 m.7 ve Yönetmelik m.31 ile; öbürleri 5549 m.8, 14 ve Yönetmelik m.46 ile karşılaştırıldı. Tetik değişmedi: yazılım aboneliği, ilan sitesi, lisanslı sağlayıcıyla tahsilat yapan mağaza dışarıda; kendisi tahsilat yapan pazaryeri, cüzdan, ödeme ve elektronik para kuruluşu, banka içeride. Katalogdaki on yıllık 6493 süresiyle çelişki yok.

Onayı engellemeyen not:

1. (Minor) 5411 m.42 alınan yazılar ve faaliyet belgeleri yanında yazılan yazıların suretlerini de sayar; kural bunları anmıyor.

Çelişki taraması yalnız eldeki metinlerle yapıldı (`kismi`); içtihat ve MASAK duyurusu taranmadı.

- Karar (bu bölüm): onay. Durum en çok `ajan_incelemeli` kalır.

## Karar: onay
