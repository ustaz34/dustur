# Süre dosyaları

Bu dizin, `hesapla` aracının saydığı on dokuz yasal sürenin kaynağıdır. Dosyaları ajanlar yazar, başka ajanlar inceler; hukukçu onayı yoktur. Derleyici dosyaları `gateway/src/uretilen/sureler.json` dosyasına gömer; Worker çalışırken bu dizini okumaz.

Uyum kuralları (`kurallar/`) ayrı bir katalogdur. İlk yedi sürenin sayısı oradan okunur, buraya yazılmaz.

## Yerleşim

```
sureler/<sure>.yaml                 bir süre (19 dosya); dosya adı `sure` alanıyla aynıdır
sureler/<sure>.inceleme.md          o sürenin bağımsız inceleme notu
sureler/ortak/sayim.yaml            dört sayım rejimi ve elektronik tebliğ
sureler/ortak/tatil-gunleri.yaml    sabit tatiller; dini bayramlar (yıl yıl)
sureler/ortak/ceza-yollari.yaml     idari para cezası yazan kanunlar: başvuru yolu ve ödeme süresi
sureler/ortak/<ad>.inceleme.md      ortak dosyaların inceleme notu
```

## Süre dosyasının alanları

| Alan | Zorunlu | Anlam |
|---|---|---|
| `sure` | evet | Kapalı listedeki ad; dosya adıyla aynı |
| `surum` | evet | İçerik değiştikçe 1 artar |
| `durum` | evet | `taslak`, `kaynak_dogrulandi`, `ajan_incelemeli`. Yalnız sonuncusu hesaplanır |
| `ad` | evet | Kısa ad |
| `baslangic_olayi` | evet | `baslangic` alanına hangi günün yazılacağı |
| `sayi_kaynagi` | 1–7 | `{kural, parametre, tr_uri}`: sayının okunduğu uyum kuralı. `uzunluk` ile birlikte bulunamaz |
| `ikinci_sinir` | yalnız `kvkk_kurula_sikayet` | `sayi_kaynagi` biçiminde; başvuru gününden sayılan üst sınır |
| `uzunluk` | 8–19 | `{deger, birim, tr_uri}`; birim: `gun`, `is_gunu`, `hafta`, `ay`. `tr_uri`, sayının alıntıda geçtiği dayanaktır |
| `uzunluk_vergi` | yalnız `idari_dava` | Vergi mahkemesindeki süre, aynı biçimde |
| `rejim` | evet | `hmk`, `iyuk`, `iik`, `kanun_susuyor`; tanımları `ortak/sayim.yaml` dosyasındadır |
| `ara_verme` | `iyuk`ta; `hmk`de yalnız ayrık olan sürede | Adli tatil ya da ara verme uzaması. `uygulanir`; `tartismali` (süreyi, uzamayı yazan kanun değil başka bir kanun yazıyorsa); `uygulanmaz` (iş adli tatilde de görülüyorsa). `hmk`de yazılmazsa uzama uygulanır |
| `kosullar` | evet | Sürenin kullandığı girdiler: `teblig`, `tatilde_gorulur`, `mahkeme`, `kanun_no`, `yanit_tarihi`; boş olabilir |
| `gecerli_baslangic` | evet | Bu günden önceki başlangıç hesaplanmaz; en erken 2017-01-01 |
| `gecerli_baslangic_notu` | evet | Günün nedeni ve kaynağı. Yürürlük günü belgelenemediyse not «İhtiyatlı gündür» der |
| `nitelik` | evet | `{soz, tr_uri}` ya da `null`. Kanun sürenin niteliğini yazmıyorsa `null` |
| `kullanim` | evet | Sürenin kimin olduğu; o tarafın ve karşı tarafın hangi güne göre davranacağı |
| `varsayimlar` | evet | Aracın doğru kabul ettiği, denetlemediği şeyler; tam cümle |
| `kapsamaz` | evet | Hesabın dışında kalanlar; tam cümle, boş olamaz |
| `dayanaklar` | evet | Uyum kurallarındaki biçim. 1–7'de uyum kuralının dayanaklarına ek olanlar; boş olabilir |

**Dayanak:** `tr_uri`, `alinti` (birebir, en çok 300 karakter), `metin_sha256`, `dogrulama_tarihi`, `dogrulama_kaynagi`, `tertip`, isteğe bağlı `resmi_link`. Üç doğrulama alanını yazan ajan boş (`null`) bırakır; doğrulayıcı doldurur. Kanun dayanağında `tertip` zorunludur. Kanun numarasından çıkarılmaz; derleyici onu `sureler.mjs` içindeki eşlemeyle karşılaştırır. Eşlemede olmayan kanunun tertibi resmî siteden doğrulanıp oraya eklenir; doğrulanmadan o kanun dayanak yazılamaz.

## Yazma kuralları

- Her madde kanun metninden okunur; bellekten madde, gün ya da tutar yazılmaz.
- 1–7'nin hiçbir alanında süre yazılmaz, ne rakamla ne yazıyla. Sayı değişince cümle yanlış kalmasın diye böyledir.
- Sürenin sahibi adıyla yazılır: «veri sorumlusu», «ceza verilen kişi», «borçlu».
- Süreyi kullanacak taraf **en erken**, karşı tarafı bekleyen **en geç** tarihe göre davranır. Caymada satıcı, en geç tarihe kadar **gönderilen** bildirimi geri çevirmez.
- Metin kesin söz vermez: sonucu bugünle karşılaştırmaz, sürenin dolduğunu ya da yetiştiğini söylemez.
- Kanunun açık olmadığı yer açıkça yazılır; araç bir okumayı seçmez.
- Kuşkulu bir ayrık `kapsamaz` alanına, okunacak maddesiyle girer.
- Şu beş ayrık her sürede bulunur: tebliğin geçerliliği, eski hâle getirme, idari izin, süreleri durduran kanunlar, aracın saat vermediği.
- `teblig` kullanan her süre, hangi günün tebliğ günü sayıldığını hem `baslangic_olayi`nda hem `varsayimlar`da yazar (kapıya yapıştırma: 7201 m.21; geçici ayrılma: m.20; vekile tebliğ: m.11; ilan: m.31).
- Kullanıcıyı geç güne götürebilecek ayrık `kapsamaz` listesinin başına yazılır.
- `ortak/sayim.yaml` açıklamaları yanıta girmez. Kullanıcının bilmesi gereken uyarı süre dosyasına da yazılır.

## Tatil günleri

`sabit` listesi her yıl aynı güne gelen tatillerdir; `yarim`, öğleden sonrası tatil olan gündür. Cumartesi ve pazar listeye yazılmaz.

### Dini bayram günleri

- **Kaynak:** Diyanet İşleri Başkanlığı'nın dini günler takvimi (kullanıcı kararı, Aralık 2026).
- **Bugünkü durum:** 2022–2028 girildi (24 Aralık 2026'da okundu). Her yılın sayfa adresi, bayramın bütün günleri ve arefeler dosyada yorum olarak durur.
- **İkinci bağımsız okuma yapıldı (24 Aralık 2026):** ana oturum, ham sayfaları kendi betiğiyle okudu. On dört bayramın bütün günleri ve arefeleri ilk okumayla aynı.
- **2017–2021 yok:** kaynakta bu yılların kendi sayfası bulunamadı. Bu yıllara düşen hesapta araç tarih vermez. 2029 ve sonrası girilene kadar o yıllarda da vermez.
- **Biçim:** yıl başına yalnız iki bayramın ilk günü: `"<yıl>": { ramazan: <YYYY-AA-GG>, kurban: <YYYY-AA-GG> }`. Yıl tırnak içinde yazılır. Arefeyi ve sonraki günleri araç 2429 m.2'ye göre hesaplar. Bir yılda ikisi birden bulunur.
- **Yazma düzeni:** günler yılda bir kez elle girilir; araç takvimi kendisi indirmez. Bir ajan yazar, ikinci bir ajan aynı kaynaktan bağımsız okur. En az içinde bulunulan ve izleyen yıl girilir. `kaynak` ve `alinma_tarihi` aynı değişiklikte dolar.
- Tahminî ya da hesapla bulunmuş gün yazılmaz. Testlerdeki deneme takvimi resmî değildir ve buraya girmez.

## Durumlar ve inceleme

1. Her dosya `taslak` doğar.
2. Dosyayı yazmamış bir ajan inceler: her alıntıyı metinde birebir arar, sayıyı ve başlangıcı maddeden kendisi çıkarır, her `kapsamaz` cümlesinin maddesini okur. Yazanın notlarını görmez.
3. Karar `<ad>.inceleme.md` dosyasına yazılır. Onay üç satırdır: `Bakılan sürüm: <N>` (dosyanın bugünkü `surum`u), `## Karar: onay` ve `Kural-ozeti: <sha256>`. Notta karar, sonuç, hüküm ya da kalite diye başlayan başka satır olamaz; geçmişteki karar «Önceki karar: …» diye yazılır. Dosya sonradan değişirse özet tutmaz ve onay düşer.
4. `durum` ancak inceleme bitince ve kullanıcı metinleri onaylayınca `ajan_incelemeli` olur. Bundan üst durum yoktur.

`ortak/sayim.yaml` ya da `ortak/tatil-gunleri.yaml` taslaksa hiçbir süre hesaplanmaz. `ortak/ceza-yollari.yaml` taslaksa `kabahat_cezasina_basvuru` ve `ceza_indirimli_odeme` hesaplanmaz.

## Derleme ve doğrulama

```
cd gateway
node scripts/sureler-dogrula.mjs                # alıntı, sayı ve parmak izi denetimi; dosyaya dokunmaz
node scripts/sureler-dogrula.mjs --yaz          # sorunsuz dosyada üç doğrulama alanını doldurur ya da yeniler
node scripts/sureler.mjs --ozet <dosya.yaml>    # inceleme notuna yazılacak Kural-ozeti
node scripts/sureler.mjs                        # sureler/ → src/uretilen/sureler.json
node scripts/sureler.mjs --kontrol              # üretilen dosya güncel mi
node scripts/sureler.mjs --hepsi                # yayından önce: güncel mi ve sürelerin birinde eksik var mı
```

Doğrulayıcı kanun metnini `gateway/.tohum-onbellek/` altındaki sabit dosyadan okur, ağa çıkmaz; bu yüzden CI'da koşmaz ve terfiden önce elle koşulur. `--hepsi` şu eksikleri adıyla yazar ve 1 ile çıkar: gömülmeyen süre, yayında olmayan uyum kuralı, boş ya da 180 günden eski doğrulama, bu yılın ya da gelecek yılın bayram günleri.

Hesaptan sonra araç, dayanak maddelerin arşivdeki metnini dosyadaki parmak iziyle karşılaştırır. Madde değiştiyse tarih vermez.

### Madde metni değiştiyse

Onaylı (`ajan_incelemeli`) dosyada `--yaz`, yalnız metni aynı kalan maddenin doğrulama gününü ilerletir. Dayanak maddelerden birinin metni değiştiyse «metin_sha256 maddenin izini tutmuyor» der ve o dosyaya hiçbir şey yazmaz: metin farkına önce biri bakmalıdır. Sıra şudur:

1. Maddenin yeni metnini okuyun; dosyadaki sayıyı, alıntıyı ve cümleleri onunla karşılaştırın.
2. Dosyayı `durum: taslak` yapın. Gerekiyorsa içeriğini düzeltin ve `surum`u artırın.
3. `node scripts/sureler-dogrula.mjs <dosya.yaml> --yaz` ile yeni parmak izini ve doğrulama gününü yazdırın.
4. İçerik değiştiyse dosya yeniden incelenir ve kullanıcı metinleri yeniden onaylar. Yalnız doğrulama alanları değiştiyse `Kural-ozeti` aynı kalır, eski inceleme geçerlidir. `durum` ancak bundan sonra yeniden `ajan_incelemeli` olur.
5. `node scripts/sureler.mjs` ile derleyin, `--hepsi` ile denetleyin.

Dosya `taslak`ken derlenen katalogda o süre yoktur ve araç o süre için tarih vermez.

Yeni parmak izi ve gün, sabit kanun metninden gelir. Doğrulama günü o metnin gününü geçemez; metin değişikliği taşımıyorsa önce metin yenilenir (`docs/uyum-bakim.md`, «Takvim»). İlk yedi sürenin sayısını taşıyan maddenin parmak izi uyum kuralındadır; o, `kurallar/README.md`'deki yolla yenilenir.
