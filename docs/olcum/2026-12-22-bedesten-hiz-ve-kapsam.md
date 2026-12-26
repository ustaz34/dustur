# Bedesten hız sınırı ve karar kapsamı ölçümü (22 Aralık 2026)

- **Yöntem:** İstekler canlı kapının araçlarıyla atıldı, yani hepsi Cloudflare çıkışından ve kapının kendi hız aralığıyla (3,5 sn) gitti. Gönderim anları bekçinin `gonderildi` satırlarından, sonuçlar araç yanıtlarından okundu.
- **Kurallar:** 429 alınınca yeni istek atılmadı, devrenin kapanması beklendi. Hız sınırı bir çıkışa özgü sayılmadı ve aşılmaya çalışılmadı.
- **Kullanıldığı yerler:** `sources/bedesten.yaml` (`hiz.jeton`), `kunye_dogrula`nın «bulunamadı» kuralı.

## Özet

| # | Bulgu | Sonucu |
|---|---|---|
| 1 | Karar araması (`ara`) ve karar metni (`getir`) **ortak bir jeton kovasıyla** sınırlı: en çok ≈ 6 istek birikiyor, sonra ≈ 18 sn'de bir istek doluyor. | Canlı arama ve okuma, **bütün kullanıcılar için toplam** dakikada ≈ 3 istek. Yükü arşiv taşımalı. |
| 2 | Mevzuat uçları bu kovada değil: 60 sn'de 13 istek sorunsuz geçti. | Mevzuat işleri arama kuyruğunu beklemez. |
| 3 | Yargıtay kapsamı 2013 ve sonrası karar yıllarında tam. 2010 ve 2011'in yedide biri, 2012'nin %3'ü eksik; daha eski yılların çoğu yok (§2). | 2013 öncesi bir kararın bulunmaması, kararın olmadığını göstermez. |
| 4 | Danıştay kapsamı hiçbir yılda tama yakın değil: gerçek 14 atıftan 2'si bulundu. | Danıştay'da «bulunamadı» hiçbir yılda «yok» diye okunmaz. |
| 5 | Yargıtay kararları aylar içinde yayımlanıyor: 22 Aralık'ta Kasım kararlarının ≈ %8'i, Ekim'in ≈ %40'ı kaynakta (§5). | Karar 180 günden yeniyse (yalnız yılı biliniyorsa o yılın sonuna göre) «bulunamadı», «yok» diye okunmaz. |

## 1. Hız sınırı

64 kayıtlı gönderim, bunların 4'ü 429. Bütün kayıtlara uyan model:

| Model | Uyum |
|---|---|
| **Jeton kovası:** kapasite ≈ 5,9 (olası 5,4–7,1); dolum ≈ 3,3 jeton/dk (olası 2,6–3,6) | Bütün başarılar ve bütün 429'lar açıklanıyor |
| Kayan pencere (4–19 istek, 20–600 sn; hepsi denendi) | Hiçbiri uymuyor (en iyisi 2 gönderimi açıklayamıyor) |

İki örnek, kayan pencereyi eliyor: 3,5 sn aralıkla 7. istekte 429 geldi; 10,5 sn aralıkla ancak 13. istekte geldi. 22 sn aralıkla 60'tan çok istekte hiç 429 gelmedi.

**Kova ortak mı?** `getir` tek başına 7 kez geçti, 8.'si 429 aldı. Beş `ara` ve iki `getir` art arda geçti, 8. istek 429 aldı. İki işlem aynı kovayı harcıyor.

**Kapının ayarı:** `kapasite: 5, dolum_sn: 22`. Bağımsız incelemede 153 jetonlu gönderimin (6'sı 429) hepsiyle bağdaşan aralık kapasite 5,8–6,5 ve 17,4–21,1 sn'de bir dolum çıktı; ayar bu aralığın yavaş ucunun da altındadır. Kaynağın sayacı yine de bizimkinden ileride çıkarsa (429) kapı kendi kovasını boşaltır.

**Ölçülmeyenler:** sınırın çıkış adresine mi yoksa bütün istemcilere mi uygulandığı, gün içinde değişip değişmediği.

## 2. Kapsam: karar yılına göre sayılar

`metin: "karar"`, yalnız o yılın karar tarihleri. Sayı, kaynağın bildirdiği toplamdır.

| Karar yılı | Yargıtay | | Karar yılı | Danıştay |
|---|---:|---|---|---:|
| 1995 | 0 | | 2005 | 557 |
| 2000 | 103 | | 2010 | 469 |
| 2004 | 655 | | 2014 | 291 |
| 2006 | 123.830 | | 2018 | 2.619 |
| 2008 | 167.390 | | 2020 | 25.301 |
| 2009 | 174.007 | | 2021 | 67.887 |
| 2010 | 486.185 | | 2022 | 73.166 |
| 2011 | 665.042 | | 2024 | 90.820 |
| 2012 | 902.476 | | | |
| 2013 | 881.587 | | | |
| 2014 | 885.124 | | | |
| 2015 | 905.368 | | | |
| 2017 | 630.057 | | | |
| 2021 | 490.722 | | | |
| 2025 | 319.511 | | | |

**Yargıtay'da hangi yıldan sonrası tam?** Kaynaktaki sayı, Yargıtay'ın o yıl karara bağladığı dosya sayısıyla karşılaştırıldı:

| Karar yılı | Yargıtay'ın karara bağladığı dosya | Kaynaktaki karar | Oran |
|---|---:|---:|---:|
| 2009 | 553.168 | 174.007 | %31,5 |
| **2010** | 562.171 | 486.185 | **%86,5** |
| **2011** | 786.468 | 665.042 | **%84,6** |
| 2012 | 929.082 | 902.476 | %97,1 |
| 2013 | 882.775 | 881.587 | %99,9 |
| 2017 | 628.652 | 630.057 | %100,2 |
| 2021 | 481.606 | 490.722 | %101,9 |

- 2013, 2017 ve 2021'de iki sayı neredeyse aynı: ikisi aynı şeyi sayıyor. 2010–2011'de 197.412, 2012'de 26.606 karar eksik. Kaynakta iki kez kayıtlı karar da bulunduğundan gerçek eksik daha çok olabilir.
- `kunye_dogrula` bu yüzden yalnız 2013 ve sonrasının kararına «yok» der (`KAPSAM_YILI`). 2012'deki %3 eksik de yanlış «yok» üretirdi.
- Resmî sayılar basın ve dergi üzerinden alındı, gov.tr'den okunmadı: 2009–2011 [Son Dakika/İHA](https://www.sondakika.com/guncel/haber-yargitay-hiz-kazandi-3371624/) · 2010–2012 [Adalet Bakanı'nın TBMM Plan ve Bütçe Komisyonu kitapçığı](https://www.haberler.com/politika/tbmm-plan-ve-butce-komisyonu-gorusmeleri-5327702-haberi/) · 2013 [CHKD 3(2), 2015, s. 166 tablosu](https://dergipark.org.tr/tr/download/article-file/331447) · 2017 ve 2021 [Karar, U. Saran, «Yargıtay'ın verilerinden»](https://www.karar.com/yazarlar/ulvi-saran/azalan-is-yukune-ragmen-devasa-buyuyen-yargitay-binasi-1606512).
- Basında 2014 (724.222) ve 2021 (362.432) için daha küçük sayılar da var; onlarla da kaynak bu iki yılda eksik görünmüyor.

**Eşik Genel Kurullarda da tutuyor mu?** Canlı kapıda ayrıca soruldu (23 Aralık 2026, 00:50–00:53): `karar` sözcüğü + kurul + karar yılı. Hücrede toplam ve ilk sayfadaki en büyük karar numarası var (sonuçlar yeniden eskiye sıralı, ilk sayfa yılın son kararlarıdır); boş hücre ölçülmedi.

| Karar yılı | Hukuk Genel Kurulu | Ceza Genel Kurulu |
|---|---:|---:|
| 2012 | 1.384 · 1429 | |
| 2013 | 1.952 · 1756 | 725 · 631 |
| 2015 | 2.937 · 2927 | 524 · 523 |
| 2018 | 2.051 · 2048 | |

2013 ve sonrasında ölçülen her yılda toplam, en büyük karar numarasından az değil: 2013 eşiği iki kurul için de tutuyor. 2013'te toplamın numarayı belirgin aşmasının nedeni ölçülmedi; arşivden eklenen ve yılı farklı esaslı kayıtlar olabilir.

## 3. Kapsam: gerçek atıflar kaynakta var mı

Yayımlanmış karar metinlerinin andığı başka kararlar esas numarasıyla arandı; daire ve karar numarası da tutuyorsa «bulundu» sayıldı.

| Mahkeme, karar yılı | Aranan | Bulunan |
|---|---:|---:|
| Yargıtay, 2010 ve sonrası | 40 | 39 |
| Yargıtay, 2005–2009 | 1 | 1 |
| Yargıtay, 1983 | 1 | 0 |
| Danıştay, 2006–2019 | 14 | 2 |

- Bu örnek yılları ayırmıyor: 2010'dan bir, 2011'den hiç karar yok. O yılların eksiğini göstermez, §2'deki karşılaştırma gösterir.
- Aynı esas numarası her dairede yeniden kullanılır: tek numara 48 karara kadar sonuç verdi. İki atıf ilk aramada 10 sonuçluk sayfanın dışında kaldı, daire süzgeciyle bulundu. Arama en az 100 sonuçluk sayfayla yapılmalı.
- Bulunmayan tek yeni Yargıtay atfı `2008/796 E., 2019/105 K.`: on bir yıl arayla verilmiş görünüyor, büyük olasılıkla andığı metindeki yazım hatası.
- Danıştay'da bulunan ikisi 13. Daire `2005/75 E., 2006/474 K.` ve 15. Daire `2013/5440 E., 2018/7936 K.`.

## 4. Yazım farkları

- **Kapatılan Yargıtay daireleri** kaynakta öneksizdir: `15. Ceza Dairesi` süzgeci 98.999 karar döndürüyor. «(Kapatılan)» yazılırsa 0 döner.
- **Danıştay kararlarının bir kısmı** `Danıştay 15. Daire Başkanlığı` biçiminde bir adla, bazıları karar numarasız geliyor. `15. Daire` süzgeci onları getirmez.
- **Genel Kurul numaraları:** karar metinleri `2017/11-10` yazar (ortadaki sayı daire numarasıdır), künyede yalnız `2017/10` durur.

## 5. Yayım gecikmesi (Yargıtay)

22 Aralık 2026, 16:33–16:42. `metin: "karar"`, yalnız `YARGITAYKARARI`, karar tarihi o ay içinde. Sayı, kaynağın bildirdiği toplamdır.

| Karar ayı | Sayı | | Karar ayı | Sayı | Geçen yılın aynı ayına oranı |
|---|---:|---|---|---:|---:|
| 2025 Mayıs | 31.441 | | 2026 Şubat | 33.236 | |
| 2025 Haziran | 26.434 | | 2026 Mayıs | 23.314 | %74 |
| 2025 Eylül | 28.250 | | 2026 Haziran | 31.778 | %120 |
| 2025 Ekim | 31.029 | | 2026 Temmuz | 4.247 | (adli tatil) |
| 2025 Kasım | 28.255 | | 2026 Eylül | 21.036 | %74 |
| | | | 2026 Ekim | 12.485 | %40 |
| | | | 2026 Kasım | 2.291 | %8 |
| | | | 2026 Aralık (22 gün) | 1 | |

- Mayıs ile Haziran birlikte alınınca iki yıl aynı düzeyde (57.875 ve 55.092); Kurban Bayramı 2025'te Haziran'da, 2026'da Mayıs'taydı. Altı ay önceki kararlar tamamlanmış görünüyor, üç ay öncekiler eksik.
- `kunye_dogrula` bu yüzden 180 günlük bir pay bırakır: atıfın karar tarihi, tarih verilmemişse karar yılının son günü, bugünden en az 180 gün eskiyse «bulunamadı» «yok» sayılabilir.
- Ölçülmeyen: kararların türüne ve dairesine göre gecikme; geçen yılın sayılarının sonradan artıp artmadığı.
