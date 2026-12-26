# Aşama 1 kabul ölçümü (K1–K7)

Tarih: 23 Aralık 2026, 06:56. Kapı sürümü: `f005754a`. Betik: `tools/kabul/kabul.py` 0.4.1. Soru: Canlı kapı Aşama 1'in kabul ölçütlerini karşılıyor mu?

## Sonuç

Dört ölçüt geçti, kalan yok. İki ölçüt «doğrulanmadı», biri elle yapılır. Bu üçü tamamlanmadan Aşama 1 kapanmaz; betiğin çıkış kodu bu yüzden 2'dir.

| Ölçüt | Ne sınandı | Sonuç | Görülen |
|---|---|---|---|
| K1 | Araç listesi sözleşmeyle aynı mı | `GECTI` | 15 araç, ad ve girdi şeması birebir aynı |
| K2 | Beş kaynakta gerçek sorgu künye ve resmî bağlantı veriyor mu | `DOGRULANMADI` | `bedesten`, `aym` ve `kvkk` geçti; `resmi_gazete` ve `mevzuat_gov` kapalı |
| K3 | Kapalı ya da arızalı kaynak doğru hatayı veriyor mu | `DOGRULANMADI` | 3 kapalı kaynağın 3'ü geçti; 5 arıza vakası üretilemedi |
| K4 | TLS doğrulamasını kapatan satır var mı | `GECTI` | 713 dosyada 0 eşleşme |
| K5 | 20 eşzamanlı Bedesten sorgusunda hız sınırı tutuyor mu | `GECTI` | 6 sorgu kaynağa gitti, 14'ü en geç 0,9 sn'de `jeton_yok` ile geri çevrildi; en küçük aralık 3,51 sn |
| K6 | Bağlanan ajan uçtan uca çalışıyor mu | `ELLE` | yapılmadı |
| K7 | Sorgu metni kapı günlüğüne sızıyor mu | `GECTI` | 0 eşleşme |

## Neden «doğrulanmadı»

- **K2:** Resmî Gazete ve mevzuat.gov.tr henüz etkin değil (`olculecek`). Kapı bunu söyledi ve iki kaynağa istek göndermedi; künye bu yüzden beklenmiyordu. Kaynaklar etkinleşince betik künye ve resmî bağlantıyı kendiliğinden arar.
- **K3:** Kapalı kaynakların (`gib`, `kik`, `seddk`) hatası canlıda doğru geldi. TLS arızası, 429, CAPTCHA, DNS ve çevrimdışı işçi vakaları ise canlıda üretilemez: gerçek kaynak bozulmaz, engellenmesi de istenmez. Bunlar kapının ağsız testlerinde sınanır; o testler canlı kanıt sayılmaz.

## Bu ölçümün göstermediği

- K1–K7 `f005754a` sürümünde ölçüldü, sonraki sürümlerde yinelenmedi. Aynı gün `23ba7851` (10:55), `12682505` (11:54), `9b1a1b6a` (15:59), `a885e676` (17:58) ve `8e867517` (19:21) yayımlandı; son üçünün arama ölçümü aşağıdadır.
- K7 yalnız `karar_ara`nın Bedesten ve AYM yolunu sınadı; KVKK sorgusunun günlüğü sınanmadı.

## Aynı gün: arama ölçümü (`9b1a1b6a`, `a885e676` ve `8e867517`)

Tarih: 23 Aralık 2026, 16:02–19:54. Önceki değerler aynı gün `12682505`te alındı. Soru: Yalnız konusunu yazan ajan doğru kanun maddesini ve konuyla ilgili kararı buluyor mu?

### Konuyla kanun maddesi

| Doğru sonuç nerede | `12682505` (55 konu) | `9b1a1b6a` (164 konu) | `a885e676` (164 konu) | `8e867517` (164 konu) |
|---|---|---|---|---|
| doğru madde 1. kayıtta | ölçülmedi | 64 | 81 | 90 |
| doğru madde ilk 5 kayıtta | 1 | 106 | 125 | 135 |
| doğru kanun ilk 5 kayıtta | 4 | 120 | 137 | 149 |

Dört sürümde de ölçülen 55 konuda doğru madde ilk 5 kayda sırayla 1, 36, 45 ve 48 kez girdi. `9b1a1b6a`dan `a885e676`ya geçerken ilk 5'e 19 konu eklendi, çıkan olmadı. `8e867517`de 11 konu eklendi: 10'u arşive yeni giren 1960 öncesi kanunlarındır. Bir konu çıktı: `kira tespit davası` (önce 2. kayıttaydı).

**Yöntem.** Her konu tek çağrıdır: `mevzuat_ara {"ifade": konu}`, başka alan verilmedi. Çağrılar 5 saniye arayla, üç dilimde (55, 55 ve 54 konu) gitti; `12682505`te yalnız ilk dilim ölçüldü. Doğru maddeler arama çıktısına bakılmadan seçildi ve kanunun metninden doğrulandı; bir konunun birden çok doğru maddesi varsa biri yeter. «Kayıt», yanıttaki bir mevzuattır: madde o kaydın `eslesen_maddeler` listesindeyse sayıldı. `8e867517`de `tr://` adresi olmayan 1960 öncesi kanun numarası, tertibi ve maddesiyle tanındı.

**Neden iki sürüm.** Anlam dizininde 982 mevzuatın yalnız 64'ü vardı. İki listeden (kelime ve anlam) birden puan alan bu kanunlar, dizine girmemiş doğru kanunun önüne geçiyordu. Yerel ölçümde anlam kolu olmadığı için bu görünmedi. `a885e676` dizine girmemiş kanunun eksik puanını kelime sırasından doldurur ve konuyu madde başlığında taşıyan kanunu öne alır.

**Kaçan konular.** `a885e676`da 39 konu kaçtı; 13'ü, metni o sırada arşivde olmayan 1960 öncesi kanunlarındı (2004, 5846, 6183). `8e867517`de 29 konu kaçıyor: 14'ünde doğru kanun ilk 5 kayıttadır, gelen madde başkadır. Aralarında `işe iade davası`, `ihbar süreleri`, `kira depozitosu` ve `mobbing` var. Üçü 2004 sayılı Kanunundur: `itirazın iptali davası`, `ödeme emrine itiraz süresi`, `haczedilemeyen mallar`.

### Kanunun adıyla birlikte yazılan konu

55 ifade (kısaltma, tam ad, numara ve sonda ad), `12682505` → `9b1a1b6a`: doğru madde ilk 5 **maddede** 1 → 46, anılan kanun ilk sırada 6 → 49. `a885e676`da yinelenmedi.

### Karar

Varsayılan `karar_ara` çağrısı, ilk 4 kararın tam metninde konunun sözü geçiyor mu, `12682505` → `9b1a1b6a`: aynı üç konuda 10 kararın 2'si → 12 kararın 12'si. Sonra iki konu daha eklendi: beş konuda 20 kararın 20'si. Sözün geçmesi, kararın o konuda emsal olduğunu göstermez.

### Hedefli satırlar

Düzeltilen hatalardan seçilmiş çağrılardır: **genel başarı oranı değildir.** Sonraki koşuda satır eklendiği için paydalar değişir.

| Alan | `12682505` | `9b1a1b6a` |
|---|---|---|
| `mevzuat_getir` | 0/16 | 16/16 |
| metinden atıf ayıklama | 2/11 | 11/11 |
| `karar_ara` ve `karar_getir` | 4/10 | 16/16 |
| `kunye_dogrula` | 5/6 | 10/10 |
| `kurum_karari_ara` | 2/6 | 10/11 |
| kanun adıyla arama | 0/10 | 11/12 |
| kanun adı ve konu | 1/10 | 10/10 |
| konuyla arama | 2/8 | 8/12 |
| başlık sırası | ölçülmedi | 4/6 |

- `kurum_karari_ara`da kalan satırda ölçüt yanlıştı: tam ifade iki isabetli karar buldu, beklenen kısa söz notuna gerek kalmadı.
- Kanun adıyla aramada kalan satırda yanıt beklenmeyen bir uyarı da taşıyordu.
- Son iki alandaki eksikler `a885e676`dan önceki sıradandır; o sürümde bu satırlar yinelenmedi.

### Bu aramanın göstermediği

- Konu kümesi geliştirme sırasında yerel ölçümde de kullanıldı: bağımsız bir sınav değildir.
- Bir konunun iki doğru maddesinden biri (6100 m.107) 16 Temmuz 2026'da yürürlükten kalktı; öbürü 6100 m.109'dur.
- `boyut` verilmeyince arşivden en çok 5 mevzuat gelir. Doğru maddenin yanıtın herhangi bir yerinde olduğu konu sayısı bu yüzden ilk 5'inkiyle hemen hemen aynıdır (sırayla 107, 125 ve 135); daha gerideki sıralar ölçülmedi.
- Dört ölçümde de anlam dizini dolmamıştı. Dizin doldukça sıra değişebilir: tamamlanınca yeniden ölçülmelidir.
