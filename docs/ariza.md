# Bozulunca ne yapılır

Komutlar, aksi yazmıyorsa `gateway/` dizininden koşulur. `wrangler.yerel.jsonc` sizin git dışı yerel kopyanızdır.

**Önce bakın** (hiçbiri bir şeyi değiştirmez):

1. Ajanınıza «`kaynak_saglik` çağır» deyin: hangi kaynak, hangi iş, hangi kota.
2. Depo kökünden duman sınaması: kapıya sekiz çağrı yapar, düşeni adıyla yazar. Adres ve anahtar ortam değişkeninden okunur, yazdırılmaz.
   ```sh
   KAPI_URL=<kapının /mcp adresi> HUKUK_MCP_TOKEN=<anahtar> node tools/yayin/duman.mjs
   ```
   PowerShell'de: `$env:KAPI_URL` ve `$env:HUKUK_MCP_TOKEN` atayıp `node tools/yayin/duman.mjs`.
3. Canlı günlük (yalnız o an gelen istekler görünür; geriye dönük günlük tutulmaz): `npx wrangler tail -c wrangler.yerel.jsonc`.

Belirtiye göre neden tablosu: [kurulum §A.8](kurulum.md#a8-doğrulama-ve-sorun-giderme). Arşiv uyarıları: [kurulum §D.11](kurulum.md#d11-arşiv-uyarıları-ne-yapılır).

## Yayın bozuk çıktı

**`wrangler rollback` kullanmayın, Cloudflare panosundaki geri alma düğmesine de basmayın.** Yalnız kod geri gider, Cron satırları yerinde kalır; eski kod tanımadığı Cron'da kanaryayı çalıştırır ve kaynak sitelere fazladan istek gider (on dakikalık Cron'da on dakikada bir). Ayrıntı: [kurulum §D.8](kurulum.md#d8-anlam-dizininin-dolması-kendiliğinden). Doğrusu eski kodu yeniden yayınlamaktır.

**Yedek, her yayın için:** yerel kopyayı **değiştirmeden önce** (yeni sürümün istediği satırları eklemeden ya da kopyayı yeniden türetmeden önce) eskisini saklayın: `cp wrangler.yerel.jsonc wrangler.yerel-onceki.jsonc` (PowerShell: `Copy-Item`). Değiştirdikten sonra alınan yedek yeni yapılandırmadır, geri dönüşte işe yaramaz. Dosya gerçek kimlik taşır, paylaşılmaz.

Geri dönüş (komutlar güncel deponun `gateway/` dizininden başlar):

1. Son sağlam sürümü bulun: [yayın notlarının](yayin-notlari.md) başında canlı sürümler ve saatleri yazar; `git log` ile o saatten önceki commit'i bulun. Aynı belgede «Geri dönüş» notu varsa önce onu uygulayın.
2. O commit'i deponun **dışına**, yanına açın: `git worktree add ../../dustur-onceki <commit>`.
3. Yedeğin durduğunu ve o sürüme uyduğunu denetleyin. Yedek yoksa ya da «EKSİK» / «farklı» yazarsa yayınlamayın (köprüsüz kurulumda yalnız `servis:TLS_KOPRUSU` eksiği beklenir); yerel kopyayı eski `wrangler.jsonc`den yeniden türetin ([kurulum §A.4](kurulum.md#a4-git-dışı-yerel-yapılandırma-kopyası)). Sonra yedeği kopyalayıp eski dizine geçin:
   ```sh
   node scripts/yapilandirma-esitligi.mjs --ana ../../dustur-onceki/gateway/wrangler.jsonc --yerel wrangler.yerel-onceki.jsonc
   cp wrangler.yerel-onceki.jsonc ../../dustur-onceki/gateway/
   cd ../../dustur-onceki/gateway
   npm ci
   ```
4. Eski dizinden yayınlayın. Kendi yolunuzun komutunu kullanın; `--var` değerleri **her yayında yeniden verilir** ([kurulum §A.6](kurulum.md#a6-ilk-deploy-ve-sırlar)). Satırlar bash ve PowerShell'de aynıdır.

   **Geçici yayın** (anahtarla bağlanıyorsunuz, [§A.10](kurulum.md#a10-zero-trustsız-geçici-yayın-geliştirme-anahtarıyla)). `ORTAM:gelistirme` verilmezse anahtarınız **anında geçersiz** olur:
   ```sh
   npx wrangler deploy -c wrangler.yerel-onceki.jsonc --var "MCP_RESOURCE:<kapının /mcp adresi>" --var "ORTAM:gelistirme"
   ```
   **OAuth** (`ORTAM=uretim`):
   ```sh
   npx wrangler deploy -c wrangler.yerel-onceki.jsonc --var "MCP_RESOURCE:<kapının /mcp adresi>"
   ```
   `UA_ILETISIM` yerel kopyada yazılı değilse komuta `--var "UA_ILETISIM:<site adresi>"` ekleyin; yoksa kaynaklara istek çıkmaz. OAuth yolunda `ACCESS_TAKIM_ALANI` ve `ACCESS_AUD` da kopyada yazılı değilse aynı biçimde verilir; yoksa `/authorize` herkese 403 döner ([kurulum §A.7](kurulum.md#a7-authorize-için-access-yol-bazlı)).
5. Güncel deponun köküne dönüp duman sınamasını koşun (yukarıda). Eski sürümde olmayan bir araç düşebilir.
6. Bildirim Worker'ı da bozulduysa ayrıca, iki `--var` ile yayınlanır ([kurulum §A.14](kurulum.md#a14-proje-aboneliği-bildirim-workerı-isteğe-bağlı)).

## Veri kaybı

| Kayıp | Yeniden üretilir | Geri gelmez ya da pahalı |
|---|---|---|
| D1 sıcak (`arsiv-sicak`) | Kendiliğinden dolmaz: önce göçler ([§D.3](kurulum.md#d3-gerçek-kimlikler-yalnız-git-dışı-yerel-kopyada-d1-göçleri)), sonra içe aktarma Worker'ında `mevzuat-tohum` elle başlatılır ([§D.4](kurulum.md#d4-i̇çe-aktarma-workerı-ve-workflowları)); canlıdan okunanlar okundukça yazılır | Takip imleci, nöbet işaretleri ve «bakıldı» notları, ölü ileti kaydı, **kota sayaçları** (sıfırlanınca harcama tavanı yeniden açılır) |
| D1 soğuk (`arsiv-soguk`) | Korpus yeniden yüklenir | Yaklaşık 55 milyon satır yazımı; bir fatura dönemini aşar |
| `KUNYE_KV` | Künye önbelleği | **`mevzuat_takip` listesi ve son bakış yeri. `KUNYE_KV`'yi silmeyin ve toptan temizlemeyin.** |
| `OAUTH_KV` | İstemciler yeniden kayıt olur, onay yeniden istenir | Yok |
| R2 `HAM` | Güncel metin canlıdan | Kaynakta artık olmayan eski sürümler |
| R2 `ARSIV_PAKET` (`loop-hukuk-arsiv`): soğuk katmanın metin paketleri, makale künyesi deposu, karar sayımı ürünleri. **Silmeyin.** | Makale deposu sonraki gece toplamasında ([§D.10](kurulum.md#d10-makale-künyelerinin-toplanması-kendiliğinden)); metin paketleri duruyorsa sayım yeniden koşulur ([karar-sayimi.md](karar-sayimi.md)) | Metin paketleri: korpus içe aktarması ilerlemeyi D1 soğukta tutar ve biten grupları atlar, yani yeniden başlatmak boş kovayı doldurmaz. Denenmiş bir kurtarma yolu yoktur |
| Bildirim `Defter` (Durable Object) | Takip satırları projedeki `abonelik.json`'dan ([kurulum §A.14](kurulum.md#a14-proje-aboneliği-bildirim-workerı-isteğe-bağlı)) | **Haber geçmişi, programın uç kimlikleri, imza anahtarı** (program yenisini tanımlayana dek imzayı reddeder), bekleyen teslimatlar. Dışa aktarma yolu yok |
| Bekçi (Durable Object) | Ertesi kanarya | Yok |

**D1'i geçmiş bir ana döndürme (zaman yolculuğu).** Geri dönüş veritabanının **üzerine yazar**: o andan sonraki yazımlar gider. Ne kadar geriye gidilebildiğini (saklama süresi) Cloudflare belgesinden doğrulayın.

```sh
npx wrangler d1 time-travel info arsiv-sicak --timestamp=<2027-01-05T09:00:00Z> -c wrangler.yerel.jsonc     # yalnız okur
npx wrangler d1 time-travel restore arsiv-sicak --timestamp=<2027-01-05T09:00:00Z> -c wrangler.yerel.jsonc  # üzerine yazar, onay ister
```

`restore` çıktısındaki geri alma komutunu (`--bookmark=…`) saklayın.

**`mevzuat_takip` listesinin yedeği** (ara sıra alın; dosyayı depoya koymayın):

```sh
npx wrangler kv key list --binding KUNYE_KV --prefix takip: --remote -c wrangler.yerel.jsonc
npx wrangler kv key get "<anahtar>" --binding KUNYE_KV --remote -c wrangler.yerel.jsonc > takip-1.json
```

Geri yazma (her anahtar için):

```sh
npx wrangler kv key put "<anahtar>" --path takip-1.json --binding KUNYE_KV --remote -c wrangler.yerel.jsonc
```

Yedeği Git Bash'te alın: Windows PowerShell 5.1'de `>` dosyayı UTF-16 yazar.

## Anahtar sızdı

1. Hemen yeni anahtar verin; eskisi anında geçersiz olur: [kurulum §A.10, 5. adım](kurulum.md#a10-zero-trustsız-geçici-yayın-geliştirme-anahtarıyla).
2. OAuth kullanıyorsanız verilmiş belirteçleri de silin: aynı adımdaki «belirteçler ayrıca iptal edilir» komutları.
3. İstemcileri yeni anahtarla yeniden bağlayın (claude.ai özel bağlayıcısı kaldırılıp yeniden eklenir).

## Kaynak kapandı

1. `kaynak_saglik` (`kaynak="<ad>"`): sebep ve devrenin ne zaman kapanacağı.
2. `hiz_siniri`, `insan_dogrulamasi`, `http_403`, `baglanti_kesildi`: bekleyin. Atlatmaya çalışmayın, arka arkaya denemeyin ([kurulum §B](kurulum.md#b-i̇şletme-ilkeleri)). Siteyi bu bilgisayardan elle yoklamayın.
3. Sayfa yapısı değiştiyse (`ayristirma`) ya da kaynak kalıcı olarak kapandıysa, ya da koşulları yasakladıysa ([kurulum §B](kurulum.md#b-i̇şletme-ilkeleri), «Kaynak kapatma»): `sources/<kaynak>.yaml` içinde `durum: olculecek`; `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme`; `gateway/test/etkin-kaynaklar.json`dan kaynağın satırını silin; yeniden yayınlayın: güncel koddan, `-c wrangler.yerel.jsonc` ve «Yayın bozuk çıktı» 4. adımdaki `--var` değerleriyle. Kapatma notu: [`docs/izinler/`](izinler/).
4. Bu sırada o kaynaktan boş sonuç «yok» demek değildir.

## Bakım takvimi

CI yalnız push ve pull request'te koşar: aşağıdaki günler geldiğinde kendiliğinden kırmızıya dönmez.

| Tarih | Ne olur | Ne yapılır |
|---|---|---|
| Her ayın 18'i | Aylık kota sayaçları sıfırlanır | Fatura günü değiştiyse koddaki `KOTA_DONEM_GUNU` güncellenir |
| 2.3.2027 | AYM iptali yürürlüğe girer; iki e-ticaret kuralı etkilenir | [uyum-bakim §1](uyum-bakim.md) (hazırlık şubatta) |
| 30.4.2027 | TLS köprüsünün Node 22 desteği biter | Köprü imajı yeni Node ana sürümüne alınır ([köprü README](../gateway/kaplar/tls-koprusu/README.md)) |
| 13.6.2027 | Süre ve uyum doğrulamalarının son günü; ertesi gün `hesapla` tarih vermez | [uyum-bakim §2](uyum-bakim.md) |
| Kasım–Aralık 2027 | 2028 yeniden değerleme oranı ve ceza tebliğleri yayımlanır | `gateway/src/ceza/veri.ts` güncellenir |
| 2027 sonu | 2029 dini bayram günleri girilmeli | `sureler/README.md`, «Dini bayram günleri» |
| 23.6.2029 | Köprünün ara sertifikası biter (kurum sertifika otoritesini değiştirirse köprü daha erken kırılır) | [ca/KAYNAK.md](../gateway/kaplar/tls-koprusu/ca/KAYNAK.md) |
