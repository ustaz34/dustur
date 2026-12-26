# TLS köprüsü Container görüntüsü. Yapı bağlamı: bu dizin (gateway/kaplar/tls-koprusu).
#
# Debian sistem kök deposu (ca-certificates) + SABİTLENMİŞ tek ara sertifika (ca/*.pem; kaynak kaydı ca/KAYNAK.md). TLS doğrulaması hiçbir yerde kapatılmaz:
# Node `https` varsayılanları açık bırakılır, güven listesi yalnız `ca` seçeneğine bu iki kaynaktan verilir (sunucu/ca.mjs).
#
# Ana makine izin listesi ve istek doğrulaması ortak/dogrulama.mjs'dedir (Worker da aynı dosyayı kullanır).
# Taban görüntü ÖZETLE (digest) sabittir: etiket zamanla başka bir görüntüyü gösterebilir, özet göstermez; Docker indirdiği içeriği bu özete karşı doğrular.
# Etiket TAM sürümdür (22.x.y): Node 22'nin yeni yama ve ara sürümleri etiketi değiştirir, Dependabot da onları önerebilir (yalnız `22` yazılsaydı etiket hiç değişmezdi).
# Özet çoklu mimari dizinindir (etiketin 2026-12-22'deki değeri; Docker Hub ve kayıt sunucusundan okundu). Güncelleme ve Dependabot'un sınırı: README.md "Taban görüntüyü güncelleme".
FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/kopru
COPY ca/ ./ca/
COPY ortak/ ./ortak/
COPY sunucu/ ./sunucu/

# Yapı sırasında sabitleme denetimi: ara sertifika listedeki parmak izine uymuyorsa ya da CA değilse görüntü OLUŞMAZ (çalışma zamanında da aynı denetim yapılır).
RUN node --input-type=module -e "import { guvenDeposuKur } from '/opt/kopru/sunucu/ca.mjs'; const ca = guvenDeposuKur({ sistemPaketi: '/etc/ssl/certs/ca-certificates.crt', araDizini: '/opt/kopru/ca' }); console.log('guven deposu tamam:', ca.length, 'sertifika');"

ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "/opt/kopru/sunucu/sunucu.mjs"]
