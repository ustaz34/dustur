# Kaynakların arama dili ölçümü (22 Aralık 2026)

- **Yöntem:** Sorgular canlı kapının `karar_ara` ve `mevzuat_ara` araçlarıyla, ifade değiştirilmeden atıldı (o günkü sürüm ifadeyi ham gönderiyordu). Hepsi Cloudflare çıkışından, Bedesten içtihat sorguları 21 sn aralıkla gitti. Hiç 429 gelmedi.
- **Okunan değer:** kaynağın bildirdiği toplam. Yargıtay için `mahkeme_duzeyi: ["yuksek_yargi"]`.
- **Kullanıldığı yer:** `gateway/src/arama-ifadesi.ts` ve araç açıklamaları.

## Özet

| Davranış | Bedesten içtihat | Bedesten mevzuat (ad araması) | AYM |
|---|---|---|---|
| Düz sözcükler | VEYA | VE (`+` ile aynı sonuç); belgenin metnine de bakar | VEYA |
| `+sözcük` (zorunlu) | çalışır | çalışır, fark etmez | çalışır |
| `"tam ifade"` | çalışır | çalışır | çalışır |
| `-sözcük` (dışlama) | çalışır | çalışır | **uygulanmaz, hata da vermez** |
| Noktalama | hata: «Sadece harf ve rakam…» | hata | denenmedi |
| Şapkalı harf (`â î û`) | **hata** | hata vermez, **ayrı harf sayar** (§2a) | şapkasızı daha çok sonuç verir |
| Türkçe dışı harf (`é`) | **hata** | denenmedi | denenmedi |
| Sıralama | karar tarihi, yeni önce | ilgi | tarihe göre değil |

## 1. Bedesten içtihat

| Sorgu | Toplam | Ne gösteriyor |
|---|---:|---|
| `itirazın iptali` | ≈ 4,5 milyon | düz sözcükler VEYA |
| `+itirazın +iptali` | 1.046.781 | `+` ile VE |
| `"itirazın iptali"` | 234.564 | tam ifade |
| `+"Kanun 347 maddesi"` | 17.249 | |
| `+"Kanunun 347 maddesi"` | 17.249 | kaynak Türkçe ekleri kendisi atıyor |
| `+"zamanaşımı def"` | 33.773 | |
| `+"zamanaşımı defi"` | 33.773 | aynı |
| `+"müdahalenin men"` | 6.796 | kesmeli `men'i` yazımı `men` diye dizinlenmiş |
| `+"müdahalenin meni"` | 4.258 | bitişik yazılanlar ayrı |
| `+"re sen"` | 8.098.184 | kullanılamaz |
| `+resen` | 130.607 | `re'sen` bu yazımla aranmalı |
| `+"F tipi"` ve `+F +tipi` | 311.062 | tek harf dizinlenmiyor |
| `+657 +"4 B"` ve `+657 +4 +B` | 6.956 | `4/B` ile `4/C` ayrılamaz |
| `+not +ortalaması` | 15 | `not` aranabilir bir sözcük |
| `+kağıt` | 1.103.243 | |
| `+kâğıt` | hata | şapkalı harf kabul edilmiyor |
| `Nestlé` | hata | Türkçe dışı harf de kabul edilmiyor |
| `Nestle` | 36 | |
| `+davacı +kusuru` | 316.240 | |
| `+davacı +nın +kusuru` | 24.733 | maskelenmiş addan kalan ek (`...'nın`) sonucu 13 kat daraltıyor |

**Kurul adları** (`daire` süzgeci tam ad ister):

| Ad | Toplam (tek sözcükle) |
|---|---:|
| Hukuk Genel Kurulu | 13.569 |
| Ceza Genel Kurulu | 14.177 |
| İdare Dava Daireleri Kurulu | 17.752 |
| İdari Dava Daireleri Kurulu | **0** |
| Vergi Dava Daireleri Kurulu | 2.715 |

## 2. Bedesten mevzuat ad araması

| İfade | Toplam | Aranan kanun geldi mi |
|---|---:|---|
| `Hâkimler ve Savcılar Kanunu` | 237 | ilk dörtte yok |
| `Hakimler ve Savcılar Kanunu` | 120 | 2802, ikinci sırada |
| `Hakimler Hâkimler ve Savcılar Kanunu` | 60 | ilk dörtte yok: iki yazımı birlikte göndermek kötüleştiriyor |
| `İskân Kanunu` | 174 | 5543 yok; adı şapkalı yazılmış yönetmelik var |
| `İskan Kanunu` | 274 | 5543, ikinci sırada |
| `+İskan +Kanunu` | 274 | düz yazımla aynı: her sözcük zaten zorunlu |
| `İskan Kanunu -yönetmelik` | 46 | dışlama çalışıyor |
| `İskan Kanunu yönetmelik` | 228 | |
| `Değerli Kâğıtlar Kanunu` | 67 | ilk dörtte yok |
| `Değerli Kağıtlar Kanunu` | 118 | aynı adlı tebliğler ilk sıralarda |
| `2009 15 sayılı Genelge` | 140 | |
| `"2009 15" sayılı Genelge` | 2 | tırnaklı numara kabul ediliyor |

### 2a. Adı şapkalı kayıtlı mevzuat

Kaynak `â`, `î` ve `û`yu ayrı harf sayar ve adı tutan belgeyi hep ilk sıraya koyar. Yerel listede (1.140 mevzuat) adı şapkalı kayıtlı 17 belgenin hepsi üç yazımla arandı:

| Giden ad | Aranan belge geldi | İlk sırada |
|---|---:|---:|
| Şapkasız (`cezai konularda uluslararası adli iş birliği kanunu`) | 3 / 13 | 1 |
| Şapkalı, kaynaktaki yazımıyla | 13 / 13 | 13 |
| **Şapkalı sözcükler çıkarılmış** (`konularda uluslararası iş birliği kanunu`) | **17 / 17** | **17** |

İlk iki satırda dört Cumhurbaşkanlığı kararnamesi ölçülemedi: addaki parantezi kaynak reddetti. Şapkasız gelmeyenler: 1053, 3225, 4636, 4916, 5544, 6706, 7248, 7450, 7453 sayılı kanunlar ve 3 sayılı kararname.

Ters yön de aynı: adı şapkasız kayıtlı belge şapkalı yazımla gelmiyor (`Adlî Sicil Kanunu`, `Sınaî Mülkiyet Kanunu`, `Hâkimler ve Savcılar Kurulu Kanunu`). Şapka taşıyabilecek sözcük ifadeden çıkarılınca iki yönde de belge geliyor (`Sicil Kanunu` → 5352, `Mülkiyet Kanunu` → 6769, `Eğitim Bakanlığı Özel Öğretim Kurumları Yönetmeliği` → `MİLLÎ EĞİTİM …`).

Kanun adlarının büyük bölümü şapkasız kayıtlı olduğundan ilk istek şapkasız gitmeli; adı tutan belge gelmezse ikinci istek bu sözcükler olmadan gitmeli.

## 3. AYM

İki sayı sırasıyla norm denetimi ve bireysel başvuru toplamıdır.

| Sorgu | Toplam |
|---|---:|
| `ifade özgürlüğü` | 2.746 / 16.191 |
| `+ifade +özgürlüğü` | 1.434 / 9.016 |
| `"ifade özgürlüğü"` | 95 / 1.913 |
| `+tutukluluk` | 89 / 2.143 |
| `+tutukluluk +tazminat` | 23 / 1.567 |
| `+tutukluluk -tazminat` | 89 / 2.143 |
| `+tutukluluk NOT tazminat` | 89 / 2.143 |
| `+hâkim +bağımsızlığı` | 353 / 514 |
| `+hakim +bağımsızlığı` | 552 / 872 |
| `+hâkim +hakim +bağımsızlığı` | 342 / 504 |

- Dışlama hiçbir yazımda sayıyı değiştirmedi. Kapı bunu ajana söylemek zorunda.
- `hakim` aramaları, `hâkim` geçen kararların 353'ünden 342'sini de getiriyor.
- İlk üç norm denetimi kararının tarihleri 2023, 2014 ve 2025: sonuçlar tarih sırasında değil.

## Ölçülmeyenler

- Bedesten'in kabul ettiği en uzun ifade.
- Rakamların tek başına dizinlenip dizinlenmediği (`+4`).
- `kat'i`, `cüz'i`, `nev'i`, `fer'i` yazımlarının nasıl dizinlendiği. Ek atma kuralı bunlara da uygulanıyor; giden ifade yanıtın notunda görünür.
