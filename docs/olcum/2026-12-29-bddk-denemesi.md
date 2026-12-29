# BDDK denemesi (2026-12-29)

Çıkış: Cloudflare ölçüm Worker'ı, TLS köprüsünden; ana makine `www.bddk.org.tr`. Ham yanıtlar git dışındadır. Küme: `yeni-kaynaklar-9` (05.44); hepsi 200.

| Adres | Bayt | Ne görüldü |
|---|---|---|
| `/robots.txt` | — | 404 (yazılım hata sayfası): kural yok |
| `/Mevzuat/Liste/55` | 645 KB | Resmî Gazete'de yayımlanan Kurul kararları: 508 satır (507 `DokumanGetir`, 1 `Detay`), tek sayfa |
| `/Mevzuat/Liste/58` | 82 KB | Düzenleme taslakları: 19 satır |
| `/Mevzuat/Liste/49` | 65 KB | Kanunlar: 3 satır, bağlantıları mevzuat.gov.tr'ye |

- Satır: `<a class="mevzuatBaslik baslikContainer" href="/Mevzuat/DokumanGetir/<no>" data-detayTuru="dokuman">(GG.AA.YYYY - numara) başlık</a>`; aynı belgeye ikinci (simge) bağlantı vardır. Tire türü, boşluk ve gün ayracı değişir. Karar numarası 59–11601; iki numara iki satırda yineleniyor.
- Sayfada bir arama formu vardır (`GET /Home/Ara?metin=`): döndürdüğü aşağıda (06.46).

## İkinci ölçüm (06.45–06.46, küme `yeni-kaynaklar-11`; hepsi 200)

Satır sayıları, yayımlanan okuyucuyla ağsız; okunamayan satır yok.

| Liste | Belge | Metni açılabilen | BDDK sitesinin dışına bağlanan |
|---|---|---|---|
| 55 | 508 | 507 | — (1 `Detay` sayfası) |
| 56 | 468 | 468 | — |
| 50 | 101 | 40 | 61 (mevzuat.gov.tr) |
| 51 | 3 | 1 | 2 (mevzuat.gov.tr) |
| 52 | 9 | 1 | 8 (mevzuat.gov.tr) |
| 54 | 7 | 0 | 7 (mevzuat.gov.tr) |
| 58 | 19 | 19 | — |
| 63 | 11 | 8 | 3 (Resmî Gazete) |

- Üç belge (`DokumanGetir`; liste 55'ten iki, 58'den bir) `application/pdf`; üçünden de bizim okuyucuyla metin çıktı (taranmış değil). Damga kapısı engellemedi; taslak uyarısı yazıldı; taslaktaki e-posta maskelendi. 2000 tarihli PDF'te `İ` harfi `Đ` olarak çıkıyor (dosyanın yazı tipi); düzeltilmiyor.
- **Kredi kartı ve bireysel kredi sınırı kararları 56 numaralı listededir** (başlığında «kredi kart» geçen: 56'da 25, 55'te 1, 51'de 3).
- Arama formu (`/Home/Ara?metin=kredi kartı`): duyuru, mevzuat ve sık sorulan sorular bölümleri; mevzuattan yalnız en yeni **5** belge (hepsi 56'dan, hepsinin başlığında söz geçiyor), kalanı `/Home/ShowAll_Mevzuat` bağlantısında. Metinde aradığı görülmedi; listeleri okuyan arama aynı belgeleri bulduğundan kullanılmıyor.
- Başlıklarda gerçek kişi adı aramasında (55, 56, 63; kalıpla, elle okuma değil) aday çıkmadı; kurum unvanı boldur.
- Liste seçimi 30 günlük dille sorguyla denendi: beklenen belge ilk 5'te, düzeltmeden önce 21/30, sonra 30/30. Sözlük bu sorgulara bakılarak ayarlandı; bağımsız bir küme değildir.
- Bağımsız taze sorgu (incelemenin yazdığı, araç yolundan, ağsız): **38/42**; düzeltmeden sonra **42/42**, yukarıdaki 30 sorgu 30/30. Bu sorgular artık biliniyor: ikisi de sıradaki değişiklik için bağımsız ölçüm sayılmaz.
- İkinci taze küme (yeniden incelemenin yazdığı): **23/31**. Kaçanların çoğunda «banka» ya da «kredi» geçen konu karar listelerine hiç bakmıyordu. **Kural değişti:** konu sorgusunda 50, 55 ve 56 her zaman okunur; sözlük yalnız ek listeyi (51, 52, 54, 58, 63; en çok biri) ve okuma sırasını seçer. Yalnız taslak ya da mülga listesini isteyen sorgu yalnız onu okur. Sonra: 28/31; 42'lik küme 42/42; 30'luk küme 29/30 (bir sorguda karar satırları aranan yönetmeliği 8. sıraya itti: başlık «Sır … Paylaşılması», sorgu «sırrı paylaşımı»). Kalan üç taze kaçış: söz farkı (bir) ve gün yazmayan taslakların sırası (iki).
- Üçüncü taze küme (ikinci yeniden incelemenin yazdığı): **30/37** (ölçüt %85 geçilmedi: beşi küçük listelere hiç bakılmamasından, ikisi söz farkından). Uyarlanır okumadan sonra: **35/37**. Yıl yoklaması (14 sorgu) 9/14 → 13/14; ikinci küme 28/31; birinci 42/42; kendi 30'luk küme 29/30. Kümelerin hepsi artık biliniyor.
- Dördüncü taze küme (bağımsız, 40 sorgu): **32/40** (%80; ölçüt %85 geçilmedi, kaynak 2.12'ye girmedi). Ardından sözün ağırlığı başlıklardaki seyrekliğinden alındı, «2007 yılı 2 numaralı genelge» `2007/2` diye aranır oldu, `eslesme_belirsiz` yalnız ilk belge en ayırt edici sözü ya da sözlerin yarısını taşımıyorsa düşer. Önce → sonra (ilk 5'te): kendi 29/30 → 29/30; taze-1 42/42 → 42/42; taze-2 28/31 → 28/31; taze-3 35/37 → 36/37; taze-4 32/40 → **32/40** (iki sorgu kazanıldı, iki sorgu geriledi). İlk sırada: 27, 34, 27, 29, 25 → 28, 35, 27, 29, 28.
- Uyarının ayırt ediciliği (beş küme, 180 sorgu): önce 148 yanıtta uyarı (12'sinde beklenen ilk 5'te değil, %8), 32 uyarısız (2, %6); sonra 37 uyarılı (10, %27), 143 uyarısız (3, %2).
- Denenip ALINMAYANLAR: en nadir sözü taşıyanı ağırlık toplamının da önüne koymak (27/30, 31/40); ortak ilk 6 harfle akrabalık (30/30 ama taze-1 41/42; 486 çiftin en az 15'i yanlış: «finansal»/«finansman», «kuruluş»/«kurulu»); eylem adı ekiyle akrabalık (aynı sayılar; 164 çiftin en az 17'si yanlış: «yönetim»/«yönetmelik»).
- **Uyarlanır okuma:** yürürlükteki hiçbir başlık sözlerin hepsini taşımıyorsa 63, 52, 51, 54 ve 58 (ilk turda okunmayanlar) süre yettikçe okunur. `toplu_sorgu`da bu listeler yalnız önbellekten okunur.
- **Sınır (söz farkı):** başlıklar ek toleransıyla karşılaştırılır, yapım eki ayrı köktür: «kuruluş izni» / «kurulmasına izin», «sırrı paylaşımı» / «Sır … Paylaşılması», «görüntülü görüşme» / «uzaktan kimlik tespiti» eşleşmez. Gün yazmayan taslaklar sitenin sırasıyla gelir.
- Süre (hesap; canlıda ölçülmedi): kovada 5 saniyede bir istek, araç bütçesi 50 sn, yanıt 29 Aralık'ta 0,4–1,1 sn. **Soğuk önbellek:** ilk tur 3–4 liste (0, 5, 10, 15. sn); tam eşleşme yoksa kalan 4–5 liste 20–40. saniyelerde; köprünün soğuk başlangıcı (30 sn'ye dek) eklenirse kalanlar süreye sığmaz, «bakılmadı» yazılır ve ikinci sorgu tamamlar. Bir listeye başlamak için 10 sn kalmış olmalıdır. **Sıcak önbellek** (12 saat): siteye istek yok. Belge açarken 58 ve 63 belgeden sonra, ancak 10 sn kaldıysa okunur.
- **Anlam kolu** (başlık vektörü, embeddinggemma 256 boyut; hazır vektörlerle, gerçek sıralama koduyla, ağsız). Bilinen beş küme, ilk 5'te (ilk sırada):

  | Kol | kendi 30 | taze-1 | taze-2 | taze-3 | taze-4 | toplam (180) |
  |---|---|---|---|---|---|---|
  | yalnız söz | 29 (28) | 42 (35) | 28 (27) | 36 (29) | 32 (28) | 167 (147) |
  | **tam eşleşen önde + kalanda RRF, k=20** | 30 (29) | 41 (36) | 28 (25) | 36 (32) | 35 (32) | **170 (154)** |
  | her şeyde RRF, k=20 | 30 (28) | 41 (37) | 28 (25) | 36 (32) | 35 (32) | 170 |
  | iki kol, k=60 | 30 | 41 | 27 | 36 | 35 | 169 |

  Kazanç 3 sorgu (kod için eşik 3 idi): dört kazanç, bir gerileme (taze-1: «ödeme kuruluşu faaliyet izni» 8. sıraya düştü). Uygulandıktan sonra int8'e indirilmiş vektörlerle yeniden: aynı sayılar ve aynı değişen sorgular. KV kaydı 1.076 başlıkta 394 KB.
- Anlam kolu yalnız konu aranırken ve tam eşleşen en çok 5 iken çalışır. Vektörler yokken yanıt söz koluyladır, gömme arkada sürer. Bu kıyas bilinen kümelerledir. Canlı süre ve maliyet ölçülmedi.
- **Beşinci taze küme** (kodu görmemiş bir ajanın yazdığı 40 sorgu; ölçüt koşudan önce yazıldı: ilk 5'te ≥ 34): vektörler hazırken **37/40** (ilk sırada 29; 40'ında da ilk 20'de), vektörsüz 31/40 (ilk sırada 20). Kaçanlar: başlıkta hiç geçmeyen kısaltma («CVA»), «hangi daire ne iş yapar» (Teşkilat Yönetmeliği) ve anlam kolunun benzer konulu kararları öne aldığı bir sorgu (2 → 6). İnceleme düzeltmesinden sonra aynı küme yeniden: aynı sayılar.
