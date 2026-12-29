# Sade soru denemesi (2026-12-29)

Soru: hukuk ve araç bilgisi olmayan biri günlük dille sorunca ajan doğru kurumu ve aracı kendiliğinden buluyor mu?

## Düzen

- Canlı kapı 2.10.1. Model Sonnet 5.6, `claude -p`, her soru yeni oturumda, 03.58–04.13.
- Sorularda kurum, araç ya da kanun adı yoktur. Her sorunun sonunda tek cümle vardır: «Kısaca yaz, dayandığın kararın ya da kuralın künyesini ve bağlantısını ver.»
- Oturumun kabuğu, internet araçları ve alt ajanı kapalıdır; yalnız bu MCP açıktır.
- Soru başına bir koşu yapıldı: sayılar eğilim gösterir, oran değildir.

## Sonuç

| # | Soru (özet) | İlk gidilen yer | Çağrı | Süre | Sonuç |
|---|---|---|---|---|---|
| 1 | engelli olduğu için işe alınmama | TİHEK | 9 | 176 sn | doğru kurum; üç sözlü sorgu 0 sonuç verdi, emsal güç bulundu |
| 2 | «3 günde yok eder» reklamı | Reklam Kurulu | 12 | 157 sn | emsal bulundu; konu üç bültende aranıyor, ajan sonraki sayfalara kendisi geçti |
| 3 | dosyayı takip etmeyen avukat | Yargıtay ve Danıştay | 22 | 133 sn | Barolar Birliği'nin disiplin kararlarına hiç bakılmadı |
| 4 | haberde çocuğun yüzü | kanun, sonra RTÜK | 23 | 265 sn | çok sözlü sorgular 0 sonuç verdi |
| 5 | izinsiz birleşme | kanun, sonra Rekabet Kurulu | 22 | 151 sn | iyi |
| 6 | 2026 arabulucu ücreti | mevzuat | 5 | 90 sn | tarife bulundu, rakam tablosu ekte kaldığı için açılamadı |
| 7 | 2026 bilirkişi ücreti | mevzuat, Resmî Gazete | 6 | 136 sn | iyi |
| 8 | 2026 bağımsız denetim sınırı | mevzuat, Resmî Gazete | 13 | 131 sn | karar bulundu, gövdesi taranmış sayfa olduğundan eşikler okunamadı |
| 9 | spor salonunda yüz tanıma | KVKK | 14 | 213 sn | KVKK'nın sitesi yanıt vermedi; ajan bunu söyledi, yargı kararlarına geçti |
| 10 | üniversiteye dönüş | mevzuat | 7 | 154 sn | iyi |

**Dayanak denetimi.** On yanıttaki 20 karar numarası, 16 tutar ve 37 bağlantının hepsi o oturumdaki araç yanıtlarında geçiyor. Bu, uydurma olmadığını gösterir; hukukî sonucun doğruluğunu göstermez.

## Bulunan boşluklar ve yapılan

1. Avukat disiplininde ajan Barolar Birliği kararlarının varlığını bilmiyor: `karar_ara` konuya uyan kurumu söyler.
2. TİHEK ve RTÜK aranan sözü bitişik arıyor, birkaç konu yan yana yazılınca sonuç çıkmıyor: kapı sözü kısaltıp yeniden arar ve bunu söyler (KVKK'da vardı).
3. Resmî Gazete'nin gövdesi taranmış sayfa olan metinleri okunamıyordu: sayfa ajana resim olarak gider.
4. Resmî Gazete kaleminin ekine giden bağlantı atılıyordu: ek bağlantısı verilir ve ek açılabilir.
5. `toplu_sorgu` içinde yanlış yerde yazılan Resmî Gazete adresi bütün çağrıyı düşürüyordu: yalnız o satır hatalı sayılır.
6. KVKK'nın sitesi aralıklı yanıt vermiyor. Nedeni bilinmiyor; bağlantının hangi evrede takıldığını yazan iz eklendi.
