# `toplu_sorgu` canlı ölçümü, 24–25 Aralık 2026

Ölçülen sürüm: `a5c12cb3` (24 Aralık 2026, 23.47'den beri canlıda). Ölçen betik: `tools/toplu-olcum/say.py`. Küme: `contract/fixtures/toplu-taslaklar.json`, 20 taslak, 215 atıf (taslak başına 10–12).

## Sonuç

| Ölçüt | Hedef | Ölçülen | Hüküm |
|---|---|---|---|
| Bir taslağın atıf denetimi kaç çağrıda biter (sıcak önbellek) | ortanca ≤ 2 | 2 | tuttu |
| En kötü taslak (sıcak ve soğuk) | ≤ 4 | 3 ve 3 | tuttu |
| Bir çağrının kaynaklara gönderdiği istek | ≤ 12 | en çok 10 | tuttu |
| Bunun karar araması ve okuması için olanı | ≤ 3 | en çok 3 | tuttu |
| Ajanın aracı kendiliğinden seçmesi (yerel vekille) | ≥ 7/10 | 10/10 | tuttu |
| Aracın çekincesinin ajanın son yanıtında yer alması (yerel vekille) | ≥ 9/10 | 8/10 | **tutmadı** |

Son iki satır yayından önce, 24 Aralık akşamı yerel vekilde ölçüldü (on konu, Opus ve Haiku): toplu aracın kodu yerelde koştu, veriyi canlı kapının tekli araçlarından aldı. İlk denemede ajanlar aracı yalnız 4/10 seçmişti; aracın açıklaması ve sınırı değiştirildi, sayılar on yeni konuyla yapılan ikinci denemenindir.

Çekincenin eksik olduğu iki yanıttan birinde araç zaten uyarı vermemişti. Öbürü 400 saniyelik sınırda kesildi; aynı konu 900 saniyeyle yinelenince çekince yer aldı (9/10). Sınır sonradan uzatıldığı için hüküm ilk sayımdan verildi.

## Çağrı sayısı

| Koşu | Biten taslak | Çağrı: ortanca | en az | en çok | Toplam çağrı | Taslak başına süre: ortanca |
|---|---|---|---|---|---|---|
| Toplu, soğuk önbellek | 20/20 | 2 | 2 | 3 | 44 | 26,1 sn |
| Toplu, sıcak önbellek | 20/20 | 2 | 2 | 3 | 42 | 22,7 sn |
| Tekli araçlar, sıcak önbellek | 20/20 | 6 | 4 | 8 | 120 | 26,0 sn |

- **Aynı iş ortanca 6 çağrı yerine 2 çağrıda bitiyor;** yirmi taslağın toplamı 120 çağrıdan 42'ye iniyor (iki sıcak koşu).
- Süre neredeyse aynı: ortanca 26,0 saniyeden 22,7'ye. Kazanç çağrı ve tur sayısındadır, hızda değil.
- Üç koşuda da hiçbir atıfın hükmü beklenenden farklı çıkmadı.
- Üçüncü çağrı gereken taslaklar: soğukta 4, sıcakta 2. Nedeni bir çağrının payına (istek, karar ya da süre) sığmayan işlerin `kalanlar`la yeniden istenmesidir.
- **Kazancın sınırı:** bir ajan tekli çağrıları koşut gönderebiliyorsa beklediği şey çağrı sayısı değil tur sayısıdır. Tekli yolda tur ortancası 4, toplu yolda 2. Süre sütunu betiğin art arda gönderdiği çağrıların toplamıdır; koşut gönderen ajan tekli yolda bundan az bekler.

## Kaynaklara giden istek

Kapının kendi günlüğünden. İki koşu ve ilk deneme 87 toplu çağrı yaptı, günlük akışına bunların 80'i düştü (soğuk koşuda ve ilk denemede 45'in 43'ü, sıcakta 42'nin 37'si); sayılar o 80 çağrınındır:

| | Ortanca | En çok | Sınır |
|---|---|---|---|
| İş | 6 | 12 | 35 |
| Kaynağa giden istek | 2,5 | 10 | 12 |
| Karar için olanı | 1 | 3 | 3 |
| Arşivde okunan satır | 1.537 | 376.158 | 5.000.000 |
| Süre | 5,9 sn | 33,2 sn | 45 sn |

Yarım kalan ya da yapılamayan iş sayısı günlükte 0'dır.

## Bu ölçümün söylemedikleri

- Küme sabittir, taslaklar bu proje için yazıldı. Gerçek kullanıcı metniyle 30 görevlik deneme yapılmadı.
- Adımları ajan değil betik koşar ve hep ilk adayı seçer. Ajanın kendi kararı ayrı denendi (yukarıdaki son iki satır, 10 deneme).
- Üç koşu da gece, kapıyı başka kimse kullanmazken yapıldı. Kaynakların hız sınırı herkese ortaktır; aynı anda başka kullanım varsa süre uzar, `kalanlar` artar.
- Aynı oturumda iki toplu çağrı koşut gönderilirse ikincisi «başka toplu iş sürüyor» yanıtını alır.
