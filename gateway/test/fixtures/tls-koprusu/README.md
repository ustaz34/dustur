# TLS köprüsü test zinciri (YALNIZ TEST)

`gateway/test/kaplar/tls-koprusu/ca.test.ts` eksik ara sertifika durumunu (kvkk.gov.tr'nin sorunu) gerçek bir TLS el sıkışmasıyla yeniden üretir; ağa çıkmaz: yerel `127.0.0.1` sunucusu yalnız yaprak sertifikayı sunar.

| Dosya | Ne |
|---|---|
| `kok.pem` | yapay kök CA (kendinden imzalı) |
| `ara.pem` | yapay ara CA (`CA:TRUE, pathlen:0`; kök tarafından imzalı) |
| `yaprak.pem` | yapay sunucu sertifikası (SAN: `www.kvkk.gov.tr`, `kvkk.gov.tr`; ara CA tarafından imzalı) |
| `yaprak.key.pem` | yaprağın özel anahtarı. **Gerçek bir anahtar değildir**: bu yapay zincirden başka hiçbir şeyi imzalamaz, hiçbir güven deposunda yoktur |

Hiçbiri gerçek kurumun sertifikası ya da anahtarı değildir. Gerçek sabitlenmiş ara sertifika `gateway/kaplar/tls-koprusu/ca/` altındadır.

Üretim (openssl 3, EC P-256, 36500 gün; kök ve ara özel anahtarları üretimden sonra atıldı):

```
openssl req -x509 -new -key kok.key.pem -sha256 -days 36500 -config kok.cnf -out kok.pem            # CA:TRUE
openssl x509 -req -in ara.csr -CA kok.pem -CAkey kok.key.pem -sha256 -days 36500 -extfile ara.cnf -extensions v3 -out ara.pem   # CA:TRUE,pathlen:0
openssl x509 -req -in yaprak.csr -CA ara.pem -CAkey ara.key.pem -sha256 -days 36500 -extfile yaprak.cnf -extensions v3 -out yaprak.pem  # CA:FALSE, serverAuth, SAN
```

Doğrulama: `openssl verify -CAfile kok.pem -untrusted ara.pem yaprak.pem` → OK; `openssl verify -CAfile kok.pem yaprak.pem` → `unable to get local issuer certificate` (köprünün çözdüğü hata).
