# İnceleme: ortak/ceza-yollari

- İnceleyen: claude-opus-5-6 (2026-12-24); dosyaya üç ayrı bakış oldu, kimin neye baktığı aşağıdadır
- Bakılan sürüm: 5 (commit 372613e3)

Kural-ozeti: d0eeeff2d61f3cb25e86378da1ab7468b91704f4dd68c1f9243e8dcd189c6b4d

## Kim neye baktı

1. **Tarama (sürüm 1, commit 11455ccb).** Sürüm 1'i yazmamış bir ajan yaptı. Önce yalnız kanun numaraları ile `yol` ve `odeme` değerlerini okudu; yazanın raporunu, `madde` ve `not` alanlarını tarama bittikten sonra açtı. Sürüm 2'de 13 satırı kendisi yazdı.
2. **Kapanış denetimi (sürüm 4, commit 586c968c).** Taramayı yapan ajan yaptı: sürüm 2'den beri değişen 52 satırın `not` ve `madde` alanları, uyarılı 22 `genel` satırın maddeleri, uyarısız 93 `genel` satır (desenle), 222 kanunda gömülü madde başlıkları. On düzeltme önerdi; hepsi sürüm 5'te.
3. **Ana oturum.** On düzeltmenin içeriğe ilişkin beşini (1705, 3308, 4458, 4925, 5686) kanun metniyle ayrıca doğruladığını bildirdi.
4. **Son bakış ve onay (sürüm 5).** Dosyanın hiçbir satırını yazmamış bir ajan yaptı. Şunlara baktı:
   - Sürüm 4 ile 5'in farkı, betikle: dokuz satır ve dosya başındaki dört ölçüt satırı önerilen metinle birebir; başka değişiklik yok, `yol` ve `odeme` hiçbir satırda değişmedi.
   - Taramayı yapanın yazdığı 13 satırın bugünkü metni, maddeleriyle: hepsi tutuyor.
   - Beş içerik düzeltmesinin maddeleri ile 1567 m.3, 2219 m.40 ve 2828 m.35/A: tutuyor.
   - 222 kanunun taranmasını yinelemedi; öbür satırlarda birinci ve ikinci bakışa dayanıldı.

## Tarama

- Sayım: metninde «idari para cezası» geçen 222 kanun. Dosyadaki 222 numarayla birebir aynı; eksik ya da fazla yok.
- Dağılım, sürüm 1 → sürüm 2: `genel` 124 → 115, `baska` 47 → 43, `belirsiz` 51 → 64. Ödeme değişmedi: `genel` 129, `kendi` 53, `belirsiz` 40. Sürüm 5'te sayılar sürüm 2'dekiyle aynı.
- Liste yalnız kanunları kapsar; kanun hükmünde kararname ve Cumhurbaşkanlığı kararnamesi bu taramada yok.

## Başvuru yolu

`belirsiz` nedenleri ve 5326 m.27/8 ölçütü dosyanın başındaki dört satırda yazar. Sürüm 2'de değişen 13 satır:

`genel` → `belirsiz` (9):

- 167 m.18, 992 m.10, 3670 m.13, 5403 m.20 ve m.21: ceza kapatma, durdurma ya da belge geri almayla birlikte veriliyor. 167 ve 5403 ölçüte göre `genel` olurdu; kuşku kuralıyla `belirsiz` bırakıldı.
- 3621 m.15: engelin kaldırılmasına da karar veriliyor; ayrıca İmar Kanununun cezasını bir kat artırıyor.
- 2873 m.20: 1380'in cezasını bir misli artırıyor (1380 ek m.3: idare mahkemesi).
- 4207 m.5/4 ve m.5/14: cezayı Radyo ve Televizyon Üst Kurulu veriyor (6112 m.47/3).
- 4250 m.7: 4733 m.8 «bu Kanun ile 4250 sayılı Kanuna» aykırılıkların bir bölümünü de cezalandırıyor ve idare mahkemesini gösteriyor.
- 4737 m.4/A: Bakanlık İmar Kanununun 32 ve 42. maddelerine göre ceza veriyor.

`baska` → `belirsiz` (4), yolun cezaların yalnız bir bölümünü kapsaması ya da hiç yazılmamış olması:

- 5651: m.8/12 yalnız Başkanlığın verdiği cezalar için; m.7/4'te mülki amirin verdiği ceza dışarıda.
- 5977: m.15/9 yalnız cezayı kimin verdiğini söylüyor, başvuru yolu yazmıyor.
- 6331: 5510 m.102 yolu yalnız Sosyal Güvenlik Kurumunun verdiği ceza için (m.26/2).
- 6493: m.27/5 «bu madde uyarınca» diyor; ek m.1/5'teki ceza dışarıda.

Kalan 43 `baska` satırının 41'inde yol cümlesi maddede bulundu ve cezaya ilişkin. 634 m.33 ve 3402 m.42 yol yazmıyor; cezayı mahkeme verdiği için 5326 m.27/5'teki itiraz işler, `baska` doğru. 5809'da m.60'ın savcı cezaları da var; m.62 bütün idari yaptırım kararlarını kapsadığı için `baska` kaldı. Öbür 51 `belirsiz` satırın yolu değişmedi.

## Ödeme süresi

- `kendi` yazılan 53 satırda süre cümlesi maddede bulundu. 6331'de Sosyal Güvenlik Kurumunun verdiği cezada 5510 m.102'nin süresi, öbürlerinde otuz gün geçerlidir.
- 4458: gümrük vergileriyle birlikte alınan ceza vergiyle aynı zamanda ödenir (m.232); denetimde eksik bulunan vergide on beş gün (m.198/1), uzlaşmada bir ay (m.244/5).
- `genel` yazılanlarda ayrı ödeme süresi bulunmadı. Tek ayrık 1593 ek m.2: yalnız çevre sağlığı cezalarında üç gün; satır `genel` kaldı.

## «Genel» yazılanların yeniden taranması

- 124 kanunun bütün metni dört ayrı desenle tarandı, eşleşen cümleler okundu. Hiçbirinde kanunun kendi cezası için yazılmış ayrı bir başvuru yolu çıkmadı.
- Göndermeler açıldı. 6001 m.30/2 ve 4915 m.21'de Çevre Kanununa göre verilen ceza o kanunundur; kararda 2872 yazar.
- Kalan 115 `genel` satırın 23'ünde 5326 m.27/8 uyarısı satırın `not` alanındadır: 984, 1705, 1774, 2634, 2918, 3308, 3468, 4915, 4922, 5188, 5224, 5253, 5262, 5302, 5564, 5580, 5624, 5661, 5686, 5957, 5996, 6326, 6831. Bu kanunlarda ceza, belge geri alma, durdurma ya da kapatma gibi bir kararla birlikte verilebilir. Uyarı `kabahat_cezasina_basvuru` dosyasının `kapsamaz` alanında da yazar.
- 1567, 2219 ve 2828'de bu uyarı gerekmez; sürüm 1 notu bunları yanlış saymıştı. 1567 m.3'te cezayı Cumhuriyet savcısı verir, faaliyeti durdurma ayrı makamındır. 2219 m.40'ta ruhsat cezadan önce geri alınır. 2828 m.35/A'da cezayı il müdürü, kapatmayı Bakanlık verir.
- Sınır: 2918, 5996 ve 6831'in ceza maddelerinin tamamı okunmadı, desene takılan cümleler okundu (kapanış denetiminde 2918'in m.23, m.48, m.112, m.114–116'sı ile 5996'nın m.36, m.42 ve m.41'inin bir bölümü ayrıca okundu). 6102'de eşleşmeler konu sözleriyle süzüldü; 5271 ve 5326'nın ceza sözü geçmeyen eşleşmeleri tek tek okunmadı.

## Bakılan kaynaklar

Yerel madde metinleri (20 Aralık 2026 kopyası): 222 kanunun ceza maddeleri; 5326 m.3, m.17, m.19, m.27; gönderilen maddeler (1380 ek m.3, 2872 m.25, 3194 m.32 ve m.42, 4733 m.8, 5510 m.102, 6112 m.32 ve m.47). Ağa çıkılmadı.

## Karar: onay

Önceki notun şartı karşılandı: incelemeyi yapanın yazdığı 13 satırı, onları yazmamış bir ajan maddeleriyle okudu. Açık bulgu yok. Bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

## İnceleyen

Model: claude-opus-5-6 · Tarih: 2026-12-24
