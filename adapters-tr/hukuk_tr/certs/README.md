# Gömülü ara sertifikalar

Bu dizin paket verisidir (`importlib.resources` ile okunur, `hukuk_tr.http.gomulu_sertifikalar`).
Her `<host>.pem` dosyası, o host sunucusunun zincirinde EKSİK olan ara sertifikayı taşır; hepsi TLS bağlamına
ek güven kökü olarak eklenir. Sertifika doğrulaması hiçbir koşulda kapatılmaz.

Ekleme usulü (kurulum sahibi yapar):

1. `openssl s_client -showcerts -connect <host>:443` ile zinciri incele; eksik ara sertifikayı belirle.
2. Ara sertifikayı CA'nın RESMÎ deposundan indir ve parmak izini (SHA-256) CA'nın yayımladığıyla doğrula.
3. PEM olarak `<host>.pem` adıyla bu dizine koy ve nedenini (hangi host, hangi tarih, hangi CA) commit iletisine yaz.

Yalnız sertifika konur (özel anahtar asla). Dizin boşsa yalnız `certifi` kökleri kullanılır.
