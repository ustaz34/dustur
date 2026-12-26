# İnceleme: kabahat_cezasina_basvuru

- İnceleyen: claude-opus-5-6 (2026-12-24); dosyayı yazandan bağımsızdır, yazanın notları okunmadı
- Bakılan sürüm: 5 (commit cdf32fc6); önceki notlar git geçmişindedir (son: 43786097)

Kural-ozeti: 92be7044732a340680cf98f99cbc6d25ebd2d1f968c698851e9cffb5ed08d6fe

## Alıntılar

İki alıntı da metinde birebir ve birer kez: 5326 m.27/1, m.3/1-a. Fıkra ve bent doğru.

## Sayı, birim ve başlangıç

- Maddeden çıkardığım: «kararın tebliği veya tefhimi tarihinden itibaren en geç onbeş gün içinde» (5326 m.27/1) → 15 gün. Dosya: 15 `gun`; tefhim de anılıyor. Aynı.

## Sayım rejimi ve koşullar

`kanun_susuyor` doğru: 5326'da gün sayma kuralı yok. 5271 m.39 ilk günü saymaz ve tatilde uzatır, ama bu başvuruya uygulanacağı yazmıyor; iki okuma onu da içeriyor. `kanun_no` koşulu m.3/1-a için gerekli.

## Yürürlük

m.27/1'de değişiklik kaydı yok. 2017-01-01 desteklenir. Not: başvuru yolu `ceza-yollari` listesinin bugünkü metnine göre seçilir; yolu 2017'den sonra değişen kanunlarda eski ceza için liste yanıltabilir, o dosyanın incelemesinde bakılmalı.

## Kullanım, varsayımlar ve kapsam dışı cümleler

- `kullanim` yönleri doğru.
- m.27/2 (yedi gün, daha kısa), 5271 m.331/4, m.27/5, m.27/8, m.29/1, m.17/6 cümleleri maddelerle aynı. Adli tatil cümlesi iki tarafı da doğru yönde uyarıyor.

## Sürüm 2 ile değişenler

- Tebliğ günü cümleleri `baslangic_olayi`nda ve `varsayimlar`da var; zarfın alındığı günü yazmayı önlüyor (I1 kapandı). İlan ayrığı da eklenmiş (M5).
- Yüze karşı verilen karar (5326 m.26/2, m.27/1) ve tüzel kişi (m.26/3) cümleleri doğru. Hâkimlik okuması artık 5320 ek m.1/1-a'ya dayanıyor; savcılık cümlesi m.27/6, elektronik tebliğ cümlesi m.26/4 ile aynı (M13 kapandı).
- 7201 m.7/a «Değişik: 28/2/2018-7101/48 md.»: eski metnin okunmadığını söyleyen cümle doğru (M3 kapandı).
- «Araç saat vermez» cümlesi doğru: süreyi yazan kanunda saat aradım, yok (M1 kapandı).

## Sürüm 3 ile değişenler

- Tebliğ günü cümlesi 7201 m.20, m.21 ve m.31 ile aynı: yapıştırma günü yazılıyor; geçici ayrılmada on beş gün süresi olana güvence sayılmıyor, bekleyene hesaba katması söyleniyor (Y1 kapandı).
- İlan cümlesi 7201 m.31 ile aynı: son ilandan yedi gün sonrası; merci daha uzun süre belirlediyse o, en çok on beş gün (Y7 kapandı).

## Sürüm 4 ile değişenler

- Elektronik tebligat cümlesi doğru ve anlamlı: iletinin ulaştığı gün veriliyor, kanunun eklediği günleri araç ekliyor. Kabahat cezasında dayanağı 5326 m.26/4'tür.

## Sürüm 5 ile değişenler

- İlk varsayım cümlesi artık `baslangic_olayi` ile aynı yolu gösteriyor: elektronik tebligatta iletinin ulaştığı gün ve `elektronik`, tebliğ edilmiş sayıldığı gün verilecekse `fiziki` (T1 kapandı).
- `teblig` boş kalırsa araç iki okumayı da hesaplar. `oku.ts` (0bc568c9) ile denendi: doğru gün her zaman en erken ile en geç arasında. Kapıya yapıştırma ve ilan cümlelerine `fiziki` eklenmesi gerekmiyor (koordinatör kararı; katılıyorum).

## Bakılan kaynaklar

Yerel metin: 5326 m.3, m.17, m.26–m.29; 5271 m.39, m.331; 5235 m.10; 5320 ek m.1; 7201 m.21. Sürüm 2 için ayrıca 7201 m.7/a, m.11, m.20, m.21, m.31. Ağa çıkılmadı.

## Karar: onay

Sayı, ayrıklar ve yeni cümleler maddeleriyle aynı; açık bulgu yok.

## İnceleyen

Model: claude-opus-5-6 · Tarih: 2026-12-24
