# İnceleme: tuketici_cezasina_dava

- İnceleyen: claude-opus-5-6 (2026-12-24); dosyayı yazandan bağımsızdır, yazanın notları okunmadı
- Bakılan sürüm: 5 (commit cdf32fc6); önceki notlar git geçmişindedir (son: 43786097)

Kural-ozeti: f47a800bbb0669213783eee0ff5a6c2a1bbb0cd245434a553b98d1827a902eac

## Alıntılar

6502 m.78/2 alıntısı metinde birebir ve bir kez. Fıkra numarası doğru.

## Sayı, birim ve başlangıç

- Maddeden çıkardığım: «işlemin tebliğini izleyen günden itibaren otuz gün içinde» (6502 m.78/2) → 30 gün, tebliği izleyen günden. Dosya: 30 `gun`. Aynı.

## Sayım rejimi ve koşullar

`iyuk` doğru: m.78/2 2577 hükümlerine gönderir. `ara_verme: tartismali` doğru ve açıkça yazılmış: 2577 m.8/3 «Bu Kanunda yazılı süreler» der, bu süre 6502'dedir.

## Yürürlük

Not metinle destekleniyor: yalnız m.78/1 «Değişik: 24/3/2022-7392/16 md.»; ikinci fıkrada değişiklik kaydı yok. 2024-01-01 güvenli yönde dar. Minor: süre fıkrası değişmediği için gün geriye çekilebilir; zorunlu değil.

## Kullanım, varsayımlar ve kapsam dışı cümleler

- `kullanim` yönleri doğru.
- Uzlaşma cümlesi doğru: süre durur, kaldığı yerden işler, uzlaşma isteme süresi (15 gün) dava süresinden kısadır (6502 m.77/A/3). Ödeme ve yürütmenin durmaması doğru (m.78/2, m.78/3).

## Sürüm 2 ile değişenler

- Tebliğ günü cümleleri `baslangic_olayi`nda ve `varsayimlar`da var; zarfın alındığı günü yazmayı önlüyor (I1 kapandı). İlan ayrığı da eklenmiş (M5).
- `ad`, `baslangic_olayi`, `kullanim` ve `varsayimlar` bütün idari yaptırımları kapsıyor; m.77 ve m.78/2 ile aynı (I4 kapandı).
- İdareye başvuru cümlesi yön veriyor ve başta (I2 kapandı). Uzlaşma cümlesi m.77/A/1 ve m.77/A/3 ile aynı; yalnız para cezası için olduğu da yazılmış.
- Tek mahkemeli yer cümlesi artık yorum olduğunu söylüyor; m.61/1 ile uyumlu (M6 kapandı).
- 7 ve 8 Eylül cümlesi m.8/3'e uygun; süresi olana erken, bekleyene geç günü gösteriyor (M2 kapandı).
- Saat cümlesi m.8/2 ile uyumlu (M1 kapandı).

## Sürüm 3 ile değişenler

- Tebliğ günü cümlesi 7201 m.20, m.21 ve m.31 ile aynı: yapıştırma günü yazılıyor; geçici ayrılmada on beş gün süresi olana güvence sayılmıyor, bekleyene hesaba katması söyleniyor (Y1 kapandı).
- İlan cümlesi 7201 m.31 ile aynı: son ilandan yedi gün sonrası; merci daha uzun süre belirlediyse o, en çok on beş gün (Y7 kapandı).
- Uzlaşma cümlesi ikinci sıraya alındı (Y6 kapandı).

## Sürüm 4 ile değişenler

- Elektronik tebligat cümlesi doğru ve anlamlı: iletinin ulaştığı gün veriliyor, kanunun eklediği günleri araç ekliyor.
- İlan cümlesinin sonuna eklenen bekleyen uyarısı 2577 m.7/3 ile uyumlu (Z2 kapandı).

## Sürüm 5 ile değişenler

- İlk varsayım cümlesi artık `baslangic_olayi` ile aynı yolu gösteriyor: elektronik tebligatta iletinin ulaştığı gün ve `elektronik`, tebliğ edilmiş sayıldığı gün verilecekse `fiziki` (T1 kapandı).
- `teblig` boş kalırsa araç iki okumayı da hesaplar. `oku.ts` (0bc568c9) ile denendi: doğru gün her zaman en erken ile en geç arasında. Kapıya yapıştırma ve ilan cümlelerine `fiziki` eklenmesi gerekmiyor (koordinatör kararı; katılıyorum).

## Bakılan kaynaklar

Yerel metin: 6502 m.77, m.77/A, m.78, geçici m.3; 2577 m.7, m.8, m.11, m.61; 7201 m.21. Sürüm 2 için ayrıca 7201 m.7/a, m.11, m.20, m.21, m.31. Ağa çıkılmadı.

## Karar: onay

Sayı, ayrıklar ve yeni cümleler maddeleriyle aynı; açık bulgu yok.

## İnceleyen

Model: claude-opus-5-6 · Tarih: 2026-12-24
