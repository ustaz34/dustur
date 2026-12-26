# İnceleme: ceza_indirimli_odeme

- İnceleyen: claude-opus-5-6 (2026-12-24); dosyayı yazandan bağımsızdır, yazanın notları okunmadı
- Bakılan sürüm: 5 (commit cdf32fc6); önceki notlar git geçmişindedir (son: 43786097)

Kural-ozeti: 4e923c3993f1a57463eece689a3c076ca6bbd89919914c653ef39ecb992a9b56

## Alıntılar

5326 m.17/6 alıntısı metinde birebir ve bir kez. Fıkra numarası doğru.

## Sayı, birim ve başlangıç

- Maddeden çıkardığım: «tebliğinden itibaren bir ay içinde ödenir … ödeme süresi içinde ödenmesi halinde … %25 oranında indirim» (5326 m.17/6) → tebliğden 1 ay. Dosya: 1 `ay`. Aynı.

## Sayım rejimi ve koşullar

`kanun_susuyor` doğru: ay hesabı 5326'da yazmıyor. `kanun_no` gerekli: hüküm yalnız kendi kanununda ödeme süresi olmayan cezalar içindir.

## Yürürlük

Not metinle destekleniyor: cümleler «Değişik/Ek: 1/7/2022-7417/46 md.»; 7417 m.65/1-f diğer maddeleri yayım tarihinde yürürlüğe koyuyor; 5/7/2022 günü 6643'ün sonundaki listede 7417 karşısında yazıyor. 2022-08-01 güvenli.

## Kullanım, varsayımlar ve kapsam dışı cümleler

- `kullanim`: ödeyecek olan erken, tahsil eden idare geç güne bakıyor. Doğru.
- 6502 m.78/3 örneği, taksit (m.17/3) ve «ödeme kanun yolunu etkilemez» (m.17/6 son cümle) doğru.

## Sürüm 2 ile değişenler

- Tebliğ günü cümleleri `baslangic_olayi`nda ve `varsayimlar`da var; zarfın alındığı günü yazmayı önlüyor (I1 kapandı). İlan ayrığı da eklenmiş (M5).
- İki eksik madde tam cümle oldu (M16 kapandı).
- «Araç saat vermez» cümlesi doğru: süreyi yazan kanunda saat aradım, yok (M1 kapandı).

## Sürüm 3 ile değişenler

- Tebliğ günü cümlesi 7201 m.20, m.21 ve m.31 ile aynı: yapıştırma günü yazılıyor; geçici ayrılmada on beş gün süresi olana güvence sayılmıyor, bekleyene hesaba katması söyleniyor (Y1 kapandı).
- İlan cümlesi 7201 m.31 ile aynı: son ilandan yedi gün sonrası; merci daha uzun süre belirlediyse o, en çok on beş gün (Y7 kapandı).

## Sürüm 4 ile değişenler

- Elektronik tebligat cümlesi doğru ve anlamlı: iletinin ulaştığı gün veriliyor, kanunun eklediği günleri araç ekliyor. Dayanağı 7201 m.7/a ve 5326 m.26/4'tür.

## Sürüm 5 ile değişenler

- İlk varsayım cümlesi artık `baslangic_olayi` ile aynı yolu gösteriyor: elektronik tebligatta iletinin ulaştığı gün ve `elektronik`, tebliğ edilmiş sayıldığı gün verilecekse `fiziki` (T1 kapandı).
- `teblig` boş kalırsa araç iki okumayı da hesaplar. `oku.ts` (0bc568c9) ile denendi: doğru gün her zaman en erken ile en geç arasında. Kapıya yapıştırma ve ilan cümlelerine `fiziki` eklenmesi gerekmiyor (koordinatör kararı; katılıyorum).

## Bakılan kaynaklar

Yerel metin: 5326 m.17, m.26; 7417 m.65; 6643 sonundaki yürürlük listesi; 6502 m.77/A, m.78; 7201 m.21. Sürüm 2 için ayrıca 7201 m.7/a, m.11, m.20, m.21, m.31. Ağa çıkılmadı.

## Karar: onay

Sayı, ayrıklar ve yeni cümleler maddeleriyle aynı; açık bulgu yok.

## İnceleyen

Model: claude-opus-5-6 · Tarih: 2026-12-24
