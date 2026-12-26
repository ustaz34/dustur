# İnceleme: kvkk_kurul_karari_uygulama

- İnceleyen: claude-opus-5-6 (2026-12-24); dosyayı yazandan bağımsızdır, yazanın notları okunmadı
- Bakılan sürüm: 5 (commit cdf32fc6); önceki notlar git geçmişindedir (son: 43786097)

Kural-ozeti: 7e85ab09ee5d4c9c0c2d0b34a4c089f0de5ea016540b92f2ad1f1591b14826ac

## Alıntılar

Dosyada ek dayanak yok. Bağlı uyum kuralının (`kvkk.kurul_inceleme.karar_yerine_getirme`, `ajan_incelemeli`) `tr://kanun/6698/m15/f5` dayanakları metinle birebir.

## Sayı, birim ve başlangıç

- Maddeden çıkardığım: «tebliğden itibaren gecikmeksizin ve en geç otuz gün içinde» (6698 m.15/5) → tebliğden 30 gün. Kuraldan okunan: 30 `gun`. Aynı.

## Sayım rejimi ve koşullar

`kanun_susuyor` ve `teblig` doğru.

## Yürürlük

6698 m.15'te değişiklik kaydı yok. 2017-01-01 desteklenir.

## Kullanım, varsayımlar ve kapsam dışı cümleler

- `kullanim` yönleri doğru. «Gecikmeksizin» uyarısı (m.15/5) ve durdurma kararı ayrığı (m.15/7, süre yazmıyor) doğru. Dava süresi yönlendirmesi doğru.

## Sürüm 2 ile değişenler

- Tebliğ günü cümleleri `baslangic_olayi`nda ve `varsayimlar`da var; zarfın alındığı günü yazmayı önlüyor (I1 kapandı). İlan ayrığı da eklenmiş (M5).
- 7201 m.7/a «Değişik: 28/2/2018-7101/48 md.»: eski metnin okunmadığını söyleyen cümle doğru (M3 kapandı).
- «Onu esas alın» ve «dava kendiliğinden durdurmaz» cümleleri doğru (6698 m.15/5; 2577 m.27/1; M10 kapandı).
- «Araç saat vermez» cümlesi doğru: süreyi yazan kanunda saat aradım, yok (M1 kapandı).

## Sürüm 3 ile değişenler

- Tebliğ günü cümlesi 7201 m.20, m.21 ve m.31 ile aynı ve rakamsız: yapıştırma günü yazılıyor, daha geç sayılan tebliğe veri sorumlusunun güvenmemesi, bekleyenin bunu hesaba katması söyleniyor (Y1 kapandı). İlan cümlesi de doğru.

## Sürüm 4 ile değişenler

- Elektronik tebligat cümlesi doğru ve anlamlı: iletinin ulaştığı gün veriliyor, kanunun eklediği günleri araç ekliyor.

## Sürüm 5 ile değişenler

- İlk varsayım cümlesi artık `baslangic_olayi` ile aynı yolu gösteriyor: elektronik tebligatta iletinin ulaştığı gün ve `elektronik`, tebliğ edilmiş sayıldığı gün verilecekse `fiziki` (T1 kapandı).
- `teblig` boş kalırsa araç iki okumayı da hesaplar. `oku.ts` (0bc568c9) ile denendi: doğru gün her zaman en erken ile en geç arasında. Kapıya yapıştırma ve ilan cümlelerine `fiziki` eklenmesi gerekmiyor (koordinatör kararı; katılıyorum).

## Bakılan kaynaklar

Yerel metin: 6698 m.15, m.18; 7201 m.7/a, m.20, m.21; 2577 m.7, m.27. Gömülü uyum kataloğu f299c404bf2e. Sürüm 2 için ayrıca 7201 m.7/a, m.11, m.20, m.21, m.31. Ağa çıkılmadı.

## Karar: onay

Sayı, ayrıklar ve yeni cümleler maddeleriyle aynı; açık bulgu yok.

## İnceleyen

Model: claude-opus-5-6 · Tarih: 2026-12-24
