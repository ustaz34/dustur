# Arşivde söz araması denemesi (28 Aralık 2026)

**Hüküm: iki turda da tutmadı.** Bütün arşiv bu yöntemle kurulmaz. Sınırlar ölçümden önce yazıldı. İkinci tur aşağıda ayrı bölümdedir.

Soğuk arşivdeki 8.869.002 kararın metninde bugün sözle arama yapılamıyor. Deneme, R2'de duran bir söz dizininin (sözcük → karar listesi) bunu sağlayıp sağlamayacağını ölçtü. Kod kapıya bağlı değildir ve ana dalda yoktur; ayrı, dış adresi olmayan geçici bir Worker'da koştu.

## Küme

100.594 karar: Yargıtay 67.461 (2008–2021), Danıştay 22.560, Anayasa Mahkemesi 10.573. Aralıklar tabakalı rastgele seçildi. 10 bin ve 30 bin, aynı dizinin süzgeçle daraltılmış hâlidir; ayrı dizin değildir.

## Sonuç

| Ölçü | Sınır | 10 bin | 30 bin | 100 bin | |
|---|---|---|---|---|---|
| Bilinen karar ilk 50'de | en az %60 | 51/80 (%63,8) | 40/80 (%50,0) | **28/80 (%35,0)** | tutmadı |
| Konu aramasında ilk 10'un ilgilisi | en az %60 | 67/250 (%26,8) | 95/250 (%38,0) | **115/250 (%46,0)** | tutmadı |
| Soğuk arama süresi | 2 saniyenin altında | – | – | ortanca 1,6 sn, %95'i 2,9 sn, en uzun 3,0 sn | bütünüyle tutmadı |
| Bütün arşive uzatılan boy | en çok 6 GB | – | – | 1,8 GB; kaba tavanı 2,4 GB | tuttu |

Anlamca yeniden sıralama (100 bin, ayrı satır): bilinen karar ilk 10'da 16'dan 21'e, konu ilgilisi 115'ten 128'e (%51,2) çıktı. İkisi de sınırın altındadır. Soru başına ortanca 3,7 sn ekler.

Dizini kurmak 2 dakika 42 saniye sürdü; açılamayan karar 0.

## Nasıl ölçüldü

- **Bilinen karar:** rastgele çekilen kararı okuyan, dizini ve sonuçları görmeyen iki okuyucu birer doğal sorgu yazdı. 120 kararın 13'ünde konuyu söyleyen söz yoktu; ilk 80 konulu karar alındı (o 80'e kadar 10 konusuz). Konusuz karar sözle bulunamaz.
- **Konu:** 25 konu dizin kurulmadan önce donduruldu. 707 (konu, karar) çiftini, sırayı ve puanı görmeyen dört okuyucu işaretledi; her çifti bir okuyucu okudu. Uzun kararların orta kısmı çıkarılmıştı.
- Okuyucular yapay zekâ ajanıdır, hukukçu değildir. Sorular bir kez soruldu; ayar değişirse yeni küme gerekir.
- Süre, üç koşu aynı anda sürerken alındı.

## Neden tutmadı

- **Farklı söz:** 80 kararın 35'inde sorgunun en az bir sözü kararda hiç geçmiyor; bunların 5'i bulundu.
- **Kalabalık:** 45 kararda bütün sözler var; 23'ü bulundu, kalanı benzer kararların arkasında kaldı.
- **Uzun karar öne geçiyor (sonuca bakılarak görüldü, sınanmadı):** Anayasa Mahkemesi kararları kümenin %10,5'i iken konu sonuçlarının yarısını (127/250) aldı ve yalnız 27'si ilgiliydi. Aynı listelerde Yargıtay 69/93, Danıştay 19/30. Bu ayrım ölçümden sonra yapıldığı için başarı sayılmaz; yeni bir denemenin varsayımıdır.

# İkinci tur (28 Aralık 2026, aynı gün)

**Hüküm: yine tutmadı.** Kurallar ve durma kuralı ölçümden önce yazıldı: tutmazsa bu yöntemle üçüncü tur yapılmaz.

## Ne değişti

- Anayasa Mahkemesi kararları süzüldü (onlar zaten sözle aranabiliyor); 90.021 Yargıtay ve Danıştay kararı kaldı.
- Uzun karar artık yalnız uzun olduğu için öne geçmiyor: geçiş sayısı kararın uzunluğuna göre sayılıyor. Kararın başında geçen söz ek puan alıyor.
- Yedi ayar birinci turun 25 konusunda denendi, önceden yazılan kuralla biri seçildi (`b` = 0,5 ve baş eki; o konularda %53,2). O sayı ayar seçmek içindir, sonuç değildir.
- Sonra dizini görmeyen bağımsız bir yazarın 40 yeni konusu bir kez soruldu. 599 (konu, karar) çiftini, sırayı ve puanı görmeyen dört yeni okuyucu işaretledi.

## Sonuç

| Ölçü | Sınır | Sonuç | |
|---|---|---|---|
| İlk 10'un ilgilisi (asıl ölçü) | en az %60 | **177/400 (%44,3)**, %95 aralığı %33–55 | tutmadı |
| Aynısı, anlamca yeniden sıralanınca | en az %60 | 178/400 (%44,5) | tutmadı |
| Soğuk arama süresi | 2 saniyenin altında | ortanca 2,5 sn, %95'i 5,8 sn, en uzun 6,0 sn | tutmadı |

«Kısmen ilgili» sayılan 57 karar da eklense oran %58,5 olur. İki okuyucunun ayrı ayrı okuduğu 60 çiftin 58'inde «ilgili mi» sorusunun yanıtı aynı çıktı.

40 konunun 34'ünde ilk 10'da en az bir, 24'ünde en az üç ilgili karar vardı; 6 konuda hiç yoktu. Yargıtay 141/290, Danıştay 36/110.

## Okurken

- Birinci turun %46'sı ile bu turun %44,3'ü karşılaştırılamaz: konular başkadır.
- Sonuca bakılarak görülen, sınanmayan bir ayrım: internet satışı, ödeme ve tüketici konularında (ilk on konu) 21/100, öbür otuz konuda 156/300. Küme arşivin yaklaşık yüzde biridir; seyrek konunun kararı kümede hiç olmayabilir. Bütün arşivde ne olacağını bu deneme söylemez.
- Süre, başka koşu yokken ve ilk kez sorulan sorularda alındı. Aynı sorular hemen ardından yinelenince ortanca 0,6 saniyeye indi.
- Aynı anda yedi iş başlatılınca dördü Worker'ın 128 MB bellek sınırını aştı; ölçümler tek tek koşuldu.
