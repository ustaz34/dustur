# Güvenlik

Güvenlik açığını herkese açık konu (issue) olarak yazmayın. Bu deponun **Security** sekmesindeki **Report a vulnerability** düğmesiyle özel olarak bildirin.

Şunları yazın: etkilenen dosya ya da araç, yeniden üretme adımları, olası etkisi. Anahtarınızı, hesap kimliğinizi ya da başkasının kişisel verisini eklemeyin.

Proje gönüllü yürütülür; yanıt süresi sözü verilmez. Yalnız `main` dalı düzeltilir.

## Kapsam

- Kimlik doğrulamayı atlatma, başkasının kurulumuna erişim
- Günlüğe ya da yanıta sızan anahtar, sorgu metni veya kişisel veri
- Kapıyı izin listesinde olmayan bir adrese istek atmaya zorlama
- TLS doğrulamasını ya da kaynakların hız sınırını aşma

Kaynak sitelerin kendi açıkları kapsam dışıdır; onları siteyi işleten kuruma bildirin.

## Kendi kurulumunuz

Her kurulum sahibinindir; ortak bir sunucu yoktur. Geliştirme anahtarı tek ortak anahtardır, süresi dolmaz: sızdığını düşünürseniz hemen yenileyin (`docs/kurulum.md` §A.10, 5. adım). OAuth ile çalışan kurulumda çalınan belirteç 30 güne kadar geçerli kalabilir; aynı bölüm onu nasıl iptal edeceğinizi yazar.
