# Sabitlenen ara sertifika: kaynak kaydı

Dosya: `globalsign-gcc-r46-ov-tls-ca-2025.pem` (tek PEM; yalnız ara sertifika, kök değil).

| Alan | Değer |
|---|---|
| İndirildiği URL | `http://secure.globalsign.com/cacert/gsgccr46ovtlsca2025.crt` (DER, 1408 bayt, `application/x-x509-ca-cert`) |
| URL'nin kaynağı | `*.kvkk.gov.tr` yaprak sertifikasının AIA "CA Issuers" alanı (yaprak, CT servisi api.certspotter.com'dan alındı; siteye istek atılmadı). Alan adı GlobalSign'ın kendisi (`secure.globalsign.com`). |
| İndirme tarihi | 2026-12-20 |
| Konu | `C=BE, O=GlobalSign nv-sa, CN=GlobalSign GCC R46 OV TLS CA 2025` |
| Veren | `C=BE, O=GlobalSign nv-sa, CN=GlobalSign Root R46` |
| SPKI sha256 | `9d9e10b16c62bc172eb85908f1d5e07dad0f6f6a35b2367c84ac7a87eef6f71c` |
| Sertifika sha256 (DER) | `d160e2de4e56cb10b66c1cb0adcb79cf93c78dcd9db30c2018220262c04063f9` |
| Seri no | `84435890836F67394182CB9C9A5DC99F` |
| Geçerlilik | 2025-09-17 02:55:56 UTC – 2029-06-23 00:00:00 UTC |
| Kısıtlar | `CA:TRUE, pathlen:0`; Key Usage: Digital Signature, Certificate Sign, CRL Sign |
| Subject Key Identifier | `69:74:3E:AF:C3:5B:01:95:49:EE:14:41:5A:93:FA:B1:30:98:DA:A2` (yaprağın Authority Key Identifier'ı ile aynı) |

## Doğrulama (2026-12-20)

1. SPKI sha256, CT servisinin kaydettiği verenin `pubkey_sha256` değeriyle birebir aynı (`9d9e10b1…f71c`).
2. Konu `GlobalSign GCC R46 OV TLS CA 2025`, veren `GlobalSign Root R46`.
3. Yaprağın (CT'deki ön-sertifika, sha256 `7f1cb17c…47ea`) imzası bu ara sertifikayla doğrulandı (`cryptography` 44.0.3, `verify_directly_issued_by`). Not: CT'nin döndürdüğü DER ön-sertifikadır (CT Precertificate Poison içerir); sitenin sunduğu son yaprağın sha256'sı bundan farklıdır, ara sertifikanın SPKI'sı aynıdır.

## Kullanım ve sınırlar

- Bu dosya yalnız **eksik ara sertifikayı** güven zincirine eklemek içindir; sistem kök deposu yerine geçmez. Kök (GlobalSign Root R46) sistem deposundan gelir.
- TLS doğrulaması hiçbir yerde kapatılmaz.
- **Sabitlenen şey bütün sertifikanın DER SHA-256 parmak izidir** (`sunucu/ca.mjs` `SABIT_SERTIFIKALAR`; yukarıdaki "Sertifika sha256 (DER)" satırı), SPKI değil. SPKI sha256 yalnız bilgi amaçlıdır: sertifikanın CT kaydıyla eşleştirilmesi için bu dosyada tutulur, kodda karşılaştırılmaz.
  Sonuç: aynı anahtarla yeniden düzenlenen (yeniden imzalanan, süresi uzatılan) bir sertifikanın SPKI'sı aynı kalır ama DER parmak izi değişir; böyle bir dosya başlangıçta `sabitlenmemiş sertifika` hatası verir ve Container hiç açılmaz (kapalı başarısız, güvenli taraf).
  Yenileme (2029-06-23 öncesi) bu yüzden bilinçli bir adımdır: yeni sertifikayı AIA adresinden alın, "Doğrulama" bölümündeki adımları yineleyin, `SABIT_SERTIFIKALAR` ve bu tabloyu birlikte güncelleyin.
- Ara sertifika 2029-06-23'te sona erer; yenilenirse AIA adresinden yeniden alınır ve bu kayıt güncellenir.
