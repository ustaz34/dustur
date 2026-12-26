# Kurulum rehberi

Bu rehber **kurulumu yapan kişinin** kapı Worker'ını (`gateway/`) kendi Cloudflare hesabında `workers.dev` adresinde yayımlamasını, `/authorize` için Access'i kurmasını ve
kaynaklara giden isteklerin iletişim adresini (`UA_ILETISIM`) vermesini anlatır. Her kurulum tek sahiplidir: anahtarlar, Access ayarları ve iletişim adresi sizindir.

**Denemek istiyorsanız «En kısa yol» bölümüyle başlayın** (beş adım). Aşağıdaki notlar ve «Kurulum sırası» tam kurulum içindir.

> **TR işçisi, Cloudflare Tunnel, Workers VPC ve `cloudflared`: emekli (2026-12-20).** Tasarım kararıyla bütün kaynak çekimi ve ayrıştırma kapı Worker'ının
> içinde TypeScript ile yapılır (`gateway/src/kaynak/`) ve her kaynağın manifestinde `egress: worker` yazar; bu yüzden Türkiye'deki Python işçisi (`hukuk-tr`, `HUKUK_TR_*` değişkenleri), `cloudflared`/Tunnel, VPC servisi
> (`wrangler vpc service …`), herkese açık Tunnel adresi, Access servis token'ı ve işçi kabul ortamı (`HUKUK_TR_ORTAM=kabul`, `BOZMA` kancası) artık **kurulmaz**; kapıda bunlara ait kod, bağlama ve
> `TR_ISCI_*` secret'ı yoktur. `adapters-tr/` depoda davranış örneği ve test kaynağı olarak kalır, çalıştırılmaz. Eski bir kurulumdan geçiyorsanız **sırayı koruyun:** önce git dışı
> `wrangler.yerel.jsonc` kopyanızı yeniden oluşturup (§A.4) yeni yapılandırmayı «Kurulum sırası»ndaki adımlarla (kaynaklar ve TLS köprüsü dâhil) deploy edin (§A.6); yayındaki eski sürüm VPC bağlamasını hâlâ kullanıyor olabilir, o sürüm yayındayken VPC servisini ve Tunnel'ı silmeyin.
> Yeni sürüm yayına çıktıktan **sonra** `npx wrangler secret delete TR_ISCI_ANAHTARI` komutunu `TR_ISCI_URL`, `TR_ISCI_ACCESS_ID` ve `TR_ISCI_ACCESS_SECRET` için de çalıştırın; VPC servisini
> (`npx wrangler vpc service delete <service_id>`) ve Tunnel'ı (`npx wrangler tunnel delete <tunnel>`) silin, makinenizdeki `cloudflared` hizmetini ve işçinin otomatik başlatmasını (systemd / Görev Zamanlayıcı)
> kaldırın, varsa Access'teki işçi uygulamasını ve servis token'ını silin. `tr_isci_cevrimdisi` sebebi sözleşmede geriye uyum için kalır; yeni çağrılarda yalnız bekçiye ulaşılamadığında (`bekci_rpc`) görünür.

```
Ajan / MCP istemcisi
        │  OAuth (/mcp, /oauth/*)        /authorize: yol bazlı Access (yalnız sahip, §A.7)
        ▼
Kapı Worker'ı  https://ustaz-hukuk.<alt-alan>.workers.dev
        │  kova bekçisi (Durable Object): sıra · hız · devre kesici
        │  arşiv: D1 ×2 · Vectorize · Kuyruk ×2 · R2 ×2 · Workers AI (AI Gateway)        (§D)
        ▼
Kaynak adaptörleri (TypeScript, kapının İÇİNDE: gateway/src/kaynak/)
        │  fetch (Cloudflare çıkışı · TLS doğrulaması her zaman açık · dürüst User-Agent: UA_ILETISIM)
        │  kvkk: servis bağlaması ──► TLS köprüsü Worker'ı + Container (§A.12)
        ▼
Bedesten · AYM · Resmî Gazete · mevzuat.gov.tr · KVKK · Reklam Kurulu · Rekabet Kurulu · SPK
Uyuşmazlık Mahkemesi · RTÜK · Barolar Birliği · HSK · YÖK · Adalet ve Çalışma bakanlıkları
```

Alan adı (domain) gerekmez: kapı `workers.dev` alt alanından yayımlanır. Kullanılan Cloudflare bileşenlerinin (Workers, Durable Objects, KV, R2, D1, Vectorize, Queues, Workers AI / AI Gateway, TLS köprüsü için Container) kota ve ücretleri hesabınızın planına bağlıdır (§A.1, §D.1). Alan adlı kurulum **isteğe bağlıdır** (§A.11).

> **Sıra önemlidir.** Kapının izlenen `gateway/wrangler.jsonc` dosyası hesapta önceden var olması gereken kaynaklara (D1, Vectorize, kuyruklar, R2 kovaları) ve TLS köprüsü Worker'ına bağlanır; hiçbiri yokken canlı `wrangler deploy` hata verir. **Önce «Kurulum sırası» bölümünü okuyun ve adımları o sırayla yürütün.**

> **Kaynaklar `aktif` olmadıkça veri gelmez.** Bir kaynağın manifestinde (`sources/<kimlik>.yaml`) `durum: aktif` olmadıkça kapı o kaynağa hiç istek atmaz; araçlar `kaynak_aktif_degil` (izin bekleyen kaynakta
> `izin_bekliyor`) döner. Kaynakları `aktif` yapmak ayrı bir politika incelemesidir (robots, koşullar, elle doğrulanmış kanarya, ölçüm tarihi); bu rehberin kapsamı dışındadır. Bir kaynağı kapatmak kolaydır: §B, «Kaynak kapatma».

> **Doğrulama notu.** Kapı, TLS köprüsü, arşiv kaynakları ve içe aktarma Worker'ı **22 Aralık 2026'da** `wrangler` 4.176.0 ile canlıya alındı (§A.10'daki geçici yolla). İlk canlı denemenin sonuçları §A.9'dadır.
> Canlıda denenmeyen adımlar yerinde **«canlıda denenmedi»** diye işaretlidir; komutları ve bayrakları `wrangler` 4.176'nın `--help` çıktısına ve Cloudflare belgelerine (2026-12-21'de okundu) karşı denetlendi.
> **«Doğrulanmadı»** hiçbir yoldan denetlenemeyen demektir. Panel menü adları ve çıktı biçimleri sürümden sürüme değişebilir.

## En kısa yol

Tek kişilik, arşivsiz kurulum. Docker, veritabanı, alan adı ve Zero Trust gerekmez; hesapta yalnız iki KV alanı, iki Durable Object ve bir hız sınırı açılır. Tam kurulum için bu bölümü atlayıp aşağıdaki «Kurulum sırası»na geçin.

> 26 Aralık 2026'da bu yapılandırmanın kuru koşusu yapıldı ve paket yerelde, sahte kaynak yanıtlarıyla çalıştırıldı: araçların hepsi listelendi, çağrılanlar yanıt verdi. **Canlı bir hesapta denenmedi**, ücretsiz planda da denenmedi (o planda istek başına işlemci süresi 10 ms'dir; uzun metinlerde aşılması beklenir).

Önce [`kaynak-kosullari.md`](kaynak-kosullari.md) belgesini okuyun. Kapı yayındayken etkin kaynaklara günde bir kez, sizin iletişim adresinizle deneme isteği de gider.

**1. Kurun ve girin** (Node.js 24.15.0):

```sh
cd gateway
npm ci
npx wrangler login
npm run kisa-yapilandirma
```

Son komut git dışı `wrangler.yerel-kisa.jsonc` dosyasını `wrangler.jsonc`'den üretir; dosya varsa üstüne yazmaz.

**2. İlk yayın.** Hesabınızda `workers.dev` alt alanı yoksa wrangler açmanızı ister. KV kimliklerini dosyaya yazmayı önerirse kabul edin.

```sh
npx wrangler deploy -c wrangler.yerel-kisa.jsonc
```

Çıktıdaki adresi not edin: `https://ustaz-hukuk.<alt-alan>.workers.dev`. Kapı bu aşamada kapalıdır: `/mcp` her isteği reddeder.

**3. Anahtar.** Değer ekrana yazılmaz. Üretir üretmez parola yöneticinize kaydedin; Cloudflare onu size bir daha göstermez (§A.10, «Saklama»).

```sh
# Linux / macOS / Git Bash
export HUKUK_MCP_ANAHTARI="$(node -p "require('crypto').randomBytes(48).toString('base64url')")"
printf '%s' "$HUKUK_MCP_ANAHTARI" | npx wrangler secret put GELISTIRME_API_ANAHTARI -c wrangler.yerel-kisa.jsonc
```

```powershell
# Windows PowerShell
$env:HUKUK_MCP_ANAHTARI = node -p "require('crypto').randomBytes(48).toString('base64url')"
$env:HUKUK_MCP_ANAHTARI | npx wrangler secret put GELISTIRME_API_ANAHTARI -c wrangler.yerel-kisa.jsonc
```

**4. İkinci yayın.** `UA_ILETISIM`, kaynak sitelere giden isteklerde görünen iletişim adresinizdir (bir site adresi; §A.3). Boşsa hiçbir kaynağa istek çıkmaz.

```sh
npx wrangler deploy -c wrangler.yerel-kisa.jsonc --var MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp --var ORTAM:gelistirme --var UA_ILETISIM:<adres>
```

PowerShell'de `--var` değerlerini çift tırnak içine alın. Üç değeri her yeniden yayında verin: verilmezse kapı kapanır.

**5. Bağlayın.** Aynı terminalden (anahtar ortam değişkenindedir) projenizde `.mcp.json` dosyasını README'deki «Claude Code'a bağla» örneğiyle yazın ve `claude` komutunu açın; `/mcp` bağlantıyı gösterir. İlk soru: «kaynak_saglik aracını çağır».

`401` alıyorsanız §A.8'deki tabloya bakın. En sık nedenler: `MCP_RESOURCE` bağlandığınız adresle aynı değil, `ORTAM:gelistirme` verilmemiş ya da terminal yeni açıldığı için anahtar boş.

**Bu kurulumda olmayanlar:**

| Ne | Araç ne der |
|---|---|
| Kanun maddelerinde konu araması | `mevzuat_ara` kanunu adıyla bulur; notunda arşivin kapalı olduğunu yazar |
| KVKK kurul kararları (TLS köprüsü yok) | `ayristirma` / `kopru_yok` |
| Arşivdeki kararlar | `karar_ara` ve `karsi_tez_tara` yalnız canlı kaynağa bakar |
| Sürelerin dayanağını güncel metinle karşılaştırma | `hesapla` tarihi verir, `metin_karsilastirilamadi` uyarısı ekler |

Anahtar tek ve ortaktır, süresi dolmaz: kimseyle paylaşmayın, ayda bir yenileyin (§A.10, 5. adım). Tam kurulum aynı Worker adını kullanır; ona geçince bu kapının üstüne yayımlanır.

## Kurulum sırası (bu sırayla)

Bu bölüm tam kurulumun **tek doğru sırasıdır**; ayrıntılı komutlar ilgili bölümdedir. Bir adım hata verirse sonrakine geçmeyin (§A.8 sorun giderme tablosu).
Kuru koşu (`--dry-run`) hesabı denetlemez: sıra yanlışsa hata ancak canlı deploy'da çıkar (§A.6). Bu yüzden önce kaynaklar, sonra TLS köprüsü, **en son kapı**.

| # | Ne yapılır | Komut / yer | Bitti sayılır |
|---|---|---|---|
| 1 | Önkoşullar: Node.js **24.15.0** (`.nvmrc`), **Docker çalışıyor**, hesap **Workers Paid** planında, (isteğe bağlı) Zero Trust | §A.1 | `node --version` `v24.15.0` yazar; `docker info` hatasız |
| 2 | Bağımlılıklar ve Cloudflare girişi | `cd gateway && npm ci`, `npx wrangler login`, `npx wrangler whoami` (§A.2) | `whoami` doğru hesabı yazar |
| 3 | `UA_ILETISIM` değerine karar verin (kaynaklara giden isteklerin iletişim adresi) | §A.3 | adres hazır (henüz yazılmaz) |
| 4 | **Kaynakları açın:** D1 ×2 · Vectorize `arsiv-vektor` (256 boyut, kosinüs) **ve** metadata dizinleri `tur`, `mahkeme_duzeyi`, `yil` (**ilk vektör yazılmadan önce**) · kuyruk `ustaz-arsiv-ici` + ölü mektup kuyruğu `ustaz-arsiv-ici-olu` · R2 `loop-hukuk-arsiv` **ve** `loop-hukuk-ham` | §D.2 (1–4. adım) | §D.2 sonundaki `list` komutları her kaynağı gösterir |
| 5 | **Yerel yapılandırmayı türetin:** `cp wrangler.jsonc wrangler.yerel.jsonc`; iki `database_id` ve `UA_ILETISIM` yalnız bu git dışı dosyaya yazılır | §A.4, §D.3 | `git check-ignore -v wrangler.yerel.jsonc` kural satırını yazar |
| 6 | **D1 göçlerini uygulayın** (iki veritabanı) | §D.3 («Göçler») | göç komutları hatasız biter |
| 7 | **AI Gateway** (panel): `hukuk-arsiv`, *Logging* kapalı, *Cache* kapalı, aylık 1 $ sınır | §D.2 («AI Gateway») | §D.2 onay listesi işaretli |
| 8 | **TLS köprüsünü deploy edin** (Docker açık, Workers Paid): `cd gateway/kaplar/tls-koprusu && npx wrangler deploy`. Köprü istemiyorsanız **köprüsüz yol** | §A.12 | `npx wrangler containers list` köprü uygulamasını gösterir |
| 9 | **Kuru koşu** ve bağlama karşılaştırması: yerel kopyanın bağlama listesi izlenen dosyanınkiyle aynı olmalı | §A.4, §A.6 | `Compare-Object` / `diff` boş |
| 10 | **Kapıyı deploy edin** | `npx wrangler deploy -c wrangler.yerel.jsonc --var MCP_RESOURCE:…` (§A.6) | deploy çıktısı `workers.dev` adresini yazar |
| 11 | **`SAHIP_EPOSTA`** secret'ı (geçici yolda gerekmez, §A.10) | `npx wrangler secret put SAHIP_EPOSTA` (§A.6) | istemde girildi |
| 12 | **Access** (`/authorize` yol bazlı), `ACCESS_TAKIM_ALANI`, `ACCESS_AUD`, yeniden deploy. Zero Trust'sız geçici yol: §A.10 | §A.7 | §A.8 doğrulama komutları |
| 13 | **Doğrulama** ve ilk canlı deneme (KVKK köprüsünün ilk çağrısı dâhil) | §A.8, §A.9 | `kaynak_saglik` (`kaynak="hepsi"`) ilk kanaryadan sonra `saglikli` |
| 14 | *(Yalnız eski kurulumdan geçiyorsanız)* eski TR işçisi secret'larını silin — **yeni sürüm yayında ve 13. adım geçtikten sonra** | §A.13 | `secret list` çıktısında `TR_ISCI_*` yok |
| 15 | *(İsteğe bağlı)* arşiv içe aktarma Worker'ı — kapı çalıştıktan **sonra** | §D.4 | `workflows instances list` |

Maliyet: Workers Paid taban ücreti sabittir; arşiv kalemleri ve köprü Container süresi kullanıma göre faturalanır. Dahil kotanın üstündeki kalemler ve kod tavanının **dışında** kalanlar §D.1'de, ham depo saklama politikası §D.7'dedir.

## A. Kurulum (workers.dev)

### A.1 Gereksinimler

- Bir Cloudflare hesabı, **Workers Paid** planında (5 $/ay taban). Hesapta Workers, Durable Objects, KV, R2, D1, Vectorize, Queues, Workers AI / AI Gateway ve (TLS köprüsü için) Containers kullanılır. Plan gerekçesi: Containers ücretli plan ister (Cloudflare Containers belgesi ve fiyat sayfası, 2026-12-21'de okundu); arşivin boyutları (D1 tavanı 7,5 GiB, ≈ 290 bin vektör) ücretsiz planın D1 (5 GB) ve Vectorize (5 milyon boyut) sınırlarına sığmaz. Planı ve kotaları panelden denetleyin; kalemlerin dahil kotası ve aşım fiyatları §D.1'dedir.
  Hesabın `workers.dev` alt alanı kayıtlı olmalıdır: panelde *Workers & Pages* sayfasında görünür.
- **Docker** (yalnız TLS köprüsünü deploy eden makinede; §A.12): `wrangler deploy` köprünün Container görüntüsünü yerelde derler, bu yüzden Docker Desktop (ya da uyumlu bir motor) **çalışır** olmalıdır. Denetim: `docker info` hata vermemeli (Docker çalışmıyorsa komut takılır ya da «Cannot connect to the Docker daemon» der). Taban görüntü (`node:22.x.y-bookworm-slim`; tam etiket ve özet `Dockerfile`'dadır) Docker Hub'dan çekilir. Köprü istemiyorsanız Docker gerekmez (**köprüsüz yol**, §A.12).
- `/authorize` için Cloudflare **Zero Trust** (Free planı: ≤ 50 kullanıcı; açılış ekranı ödeme yöntemi ister ama Free planda ücret alınmaz). Ürün dışarıya açılana kadar Zero Trust kurmak istemiyorsanız §A.10'daki geçici yolu izleyin.
- **Node.js 24.15.0** ve `gateway/` bağımlılıkları: `cd gateway && npm ci`. Sürüm tek değerdir: `.nvmrc`, `gateway/package.json` `engines` ve CI aynı sürümü söyler (bir test denetler), testler bu sürümle koşulur. Başka bir sürümde `npm ci` `EBADENGINE` uyarısı verir ama durmaz; `wrangler` 4.176 en az 22.19 ister. TLS köprüsünün Container görüntüsü bundan ayrıdır (Node 22; §A.12).
- **Python 3.10+** (yalnız §A.10: geliştirme anahtarını üretmek ve kabul betiğini koşturmak için; ek paket gerekmez). Python yoksa anahtar üreten komut boş değer verir ve kapı her isteği 401 ile reddeder.
- Kaynaklara giden isteklerin `User-Agent`'ında yazacak bir **iletişim adresi** (e-posta ya da site adresi): §A.3.

Kendi makinenizde çalışan bir süreç, Tunnel ya da açık bir port **gerekmez**.

### A.2 Cloudflare'e giriş

```sh
cd gateway
npm ci
npx wrangler login          # tarayıcı açar; hesabınızı siz onaylarsınız
npx wrangler whoami         # doğru hesaba girdiğinizi doğrulayın
```

Aynı komutlar PowerShell'de de aynıdır.

### A.3 Kaynaklar için iletişim adresi (`UA_ILETISIM`)

Kapı, kaynak sitelere dürüst bir kimlikle gider: `User-Agent: loop-hukuk-altyapi/<sürüm> (+<UA_ILETISIM>)`. Başka bir ürünün ya da tarayıcının kimliği taklit edilmez; site işletmecisi sizi bu adresten bulabilir.
`UA_ILETISIM` bir site adresi ya da e-posta olmalıdır; **parantez ve satır sonu içeremez**. Site adresi yazın: değer e-posta taşıyorsa öbür kaynaklar çalışır, ama makale künyeleri toplanmaz (§D.10).

- **Boşsa, hiç verilmemişse ya da parantez/satır sonu içeriyorsa kaynağa HİÇ istek çıkmaz** (kapalı başarısız): araçlar `ayristirma` / `yapilandirma` döner. İzlenen `gateway/wrangler.jsonc`'deki `vars.UA_ILETISIM` bilerek boş bir yer tutucudur.
- **ASCII.** TLS köprüsünden giden kaynaklar (bugün kvkk, §A.12) `User-Agent`'ı köprüye iletir ve köprü yalnız **yazdırılabilir ASCII** (0x20–0x7e) kabul eder: adreste ğ, ç, ş gibi karakterler varsa kapı çağrıyı köprüye göndermeden `ayristirma/kopru_ua_ascii_degil` ile durdurur (IDN alan adı için punycode yazın). Adresi baştan ASCII yazmak her kaynak için en güvenli yoldur.
- Değer sır değildir ama **kişisel olabilir** (e-posta): depoya, izlenen `wrangler.jsonc`'ye, sohbete ya da ekran görüntüsüne yazmayın. İki yoldan biriyle verin:
  1. **Git dışı yerel kopyada** (önerilen; §A.4): `wrangler.yerel.jsonc` içindeki `vars` bölümüne `"UA_ILETISIM": "<adres>"` yazın.
  2. **Her deploy'da `--var` ile** (`--var` verilmeyen deploy boş yer tutucuya döner): `npx wrangler deploy ... --var UA_ILETISIM:<adres>` (§A.5 tablosu).
- Aynı adı `wrangler secret put` ile de vermeyin: `vars` içinde aynı adlı bir tanım varken secret deploy'u çakıştırır.
- Yerel geliştirmede (`wrangler dev`) `gateway/.dev.vars` içine `UA_ILETISIM=<adres>` yazın (§A.4).

### A.4 Git dışı yerel yapılandırma kopyası

Hesabınıza ya da kişiye özel değerler (`UA_ILETISIM`, D1 `database_id`'leri, hesabınızda açılan KV kaynaklarının kimlikleri) izlenen `gateway/wrangler.jsonc`'ye **YAZMAYIN**: o dosya depoda yer tutucularla kalır
(`dagitim-yapilandirma.test.ts` yer tutucuları ve kimlik yokluğunu denetler; gerçek bir kimlik `npm test`'i kırar ve yanlışlıkla commit'lenir). Bunun yerine **git dışı bir yerel kopya** kullanın. Kopya **her zaman izlenen dosyadan türetilir** (bağlama adları, kaynak adları, Cron'lar, kuyruk tüketicisi ve servis bağlaması aynen gelir; eski bir kopyayı elle güncellemeyin):

```sh
cd gateway
cp wrangler.jsonc wrangler.yerel.jsonc
```

```powershell
# Windows PowerShell
cd gateway
Copy-Item wrangler.jsonc wrangler.yerel.jsonc
```

**Kopyada yalnız şunları yazın** (başka hiçbir şeye dokunmayın):

1. `vars.UA_ILETISIM` (§A.3);
2. `d1_databases` içindeki iki girdiye `database_id` (§D.2'de `d1 create` açınca; §D.3);
3. isterseniz `vars.MCP_RESOURCE` ve Access değerleri (yoksa deploy'da `--var`, §A.5);
4. **KV için `id` yazmayın:** `wrangler deploy` KV kaynaklarını kendisi açar (otomatik sağlama). Wrangler kimlikleri bir yapılandırma dosyasına yazmayı önerirse **yalnız yerel kopyaya** yazılmasını kabul edin (`-c wrangler.yerel.jsonc` verdiğiniz için hedef budur); izlenen `wrangler.jsonc`'yi değiştirmeyin.

- `gateway/wrangler.yerel*.jsonc` `.gitignore`'dadır: `git status` bu dosyayı **göstermez**. Doğrulamak için `gateway/` dizininde `git check-ignore -v wrangler.yerel.jsonc` (kural satırını yazar). Dosya hesap kimlikleri taşır ve `UA_ILETISIM` kişisel olabilir: yedeğe, paylaşıma ve ekran görüntüsüne girmesin.
- Bu kopyayı `-c` (`--config`) bayrağıyla verin (`wrangler deploy --help`: `-c, --config  Path to Wrangler configuration file`; her `wrangler` komutunda geçerlidir): `npx wrangler deploy -c wrangler.yerel.jsonc ...` (§A.6–§A.7). `wrangler secret put` Worker adını (`ustaz-hukuk`) yalnız bulmak için yapılandırma okur; izlenen dosyayla da çalışır, `-c` vermeniz gerekmez.
- İzlenen `wrangler.jsonc` depodan güncellenince (`git pull`) önce yerel kopyanın eskisini saklayın (eski sürüme dönüş ona dayanır: §D.8), sonra kopyayı **yeniden oluşturup** (yukarıdaki türetme + 1–3. maddeler) kendi değerlerinizi tekrar yazın; kopya kendiliğinden güncellenmez. Bayat kopya tehlikelidir: eski bir kopyayla deploy, hata vermeden **arşivsiz, köprüsüz ya da OAuth hız sınırsız** bir kapı yayına alır (sonradan eklenen Cron'lar, kuyruk tüketicisi, servis bağlaması ya da `ratelimits` bağlaması sessizce düşer; kvkk `ayristirma/kopru_yok` verir). `OAUTH_HIZ_SINIRI` bağlaması kodda isteğe bağlıdır (`env.ts`): kopyada yoksa kapı hata vermez, `/oauth/register` ve `/oauth/token` hız sınırını **sessizce kaybeder** (bir güvenlik denetimi kalkar). Eski bir kurulumdan geliyorsanız kopyada `vpc_services` bölümü varsa silin (kapıda artık VPC bağlaması yoktur).
- İzlenen dosyada bir Workers `ratelimits` (hız sınırı) bağlaması varsa (`/oauth/*` yolları için; §A.7), `namespace_id` değeri **hesabınızdaki** başka bir Worker'ın hız sınırıyla aynı olmamalıdır: aynı `namespace_id`'yi kullanan bağlamalar sayaçları paylaşır (Cloudflare Rate Limiting belgesi). Çakışma varsa yalnız yerel kopyada değiştirin.

**Bağlama denetimi (her yeniden oluşturmadan sonra, deploy'dan ÖNCE).** İki adımdır; ikisi de hesaba dokunmaz ve ağa çıkmaz.

**1. Ad karşılaştırması: `npm run yapilandirma-esitligi`.** Git dışı yerel kopyaları (`wrangler.yerel.jsonc` ve içe aktarma Worker'ı kullanıyorsanız `wrangler.yerel-ice-aktarma.jsonc`) izlenen dosyalarıyla karşılaştırır; olmayan kopyayı atlar. Bağlama ve değişken **adlarını** (KV, R2, D1, Vectorize, `AI`, kuyruk üreticileri ve tüketicisi, Durable Object'ler, servis, `ratelimits`, Workflow, Container, `vars` adları), paketleme ayarlarını (`rules`, `alias`, `minify`) ve Cron **sayısını** karşılaştırır; **hiçbir değer yazmaz** (`UA_ILETISIM`, `database_id` gibi değerler çıktıya girmez). Kopyada eksik olan (izlenen dosyada var, kopyada yok: deploy bunları **sessizce düşürür**) her ad listelenir ve çıkış kodu 1 olur; eşitse «eşit» yazar ve çıkış kodu 0'dır. Köprüsüz kurulumda tek beklenen eksik `TLS_KOPRUSU`'dur (§A.12).

```sh
cd gateway
npm run yapilandirma-esitligi
```

Aynı komut PowerShell'de de aynıdır. Örnek çıktı (sayılar örnektir; kopyada `OAUTH_HIZ_SINIRI` eksik kalmış):

```text
wrangler.yerel.jsonc ↔ wrangler.jsonc: ana 23 ad, yerel 22 ad
  EKSİK (ana yapılandırmada var, yerelde yok; deploy bunları DÜŞÜRÜR): ratelimit:OAUTH_HIZ_SINIRI
```

Eksik çıkarsa kopyayı yukarıdaki türetmeyle yeniden oluşturun; deploy etmeyin.

**2. Kuru koşu bağlama listesi.** Aynı eşitliği wrangler'ın kendi çıktısından da doğrulayın (kuru koşu ayrıca yapılandırma şemasını ve paketlemeyi sınar; bağlama **türleri** çıktıda görünür). İki listenin farkı **boş** olmalıdır (köprüsüz kurulumda tek beklenen fark `TLS_KOPRUSU`'dur, §A.12):

```sh
cd gateway
npx wrangler deploy --dry-run -c wrangler.jsonc 2>/dev/null | grep -o '^env\.[A-Za-z_0-9]*' | sort > /tmp/izlenen.txt
npx wrangler deploy --dry-run -c wrangler.yerel.jsonc 2>/dev/null | grep -o '^env\.[A-Za-z_0-9]*' | sort > /tmp/yerel.txt
diff /tmp/izlenen.txt /tmp/yerel.txt && echo ESIT
grep -n '"triggers"' wrangler.yerel.jsonc     # tek satır, dört Cron ifadesi: "17 6 * * *", "30 0 * * *", "3,13,23,33,43,53 * * * *", "50 2 * * *"
```

```powershell
# Windows PowerShell
cd gateway
$izlenen = (npx wrangler deploy --dry-run -c wrangler.jsonc 2>$null) | ForEach-Object { if ($_ -match '^(env\.\w+)') { $Matches[1] } } | Sort-Object
$yerel   = (npx wrangler deploy --dry-run -c wrangler.yerel.jsonc 2>$null) | ForEach-Object { if ($_ -match '^(env\.\w+)') { $Matches[1] } } | Sort-Object
"izlenen=$($izlenen.Count) yerel=$($yerel.Count)"
Compare-Object $izlenen $yerel          # çıktı BOŞ olmalı
Select-String -Path wrangler.yerel.jsonc -Pattern '"triggers"'   # tek satır, dört Cron ifadesi
```

İzlenen yapılandırmanın listesi bugün **20 `env.` satırıdır**; `wrangler` 4.176.0'ın kuru koşusu da canlı deploy (2026-12-22) da bunları yazdı (14 bağlama: `MCP_OBJECT`, `BEKCI`, `OAUTH_KV`, `KUNYE_KV`, `ARSIV_KUYRUK`, `ARSIV_KUYRUK_OLU`, `ARSIV_SICAK`, `ARSIV_SOGUK`, `ARSIV_VEKTOR`, `HAM`, `ARSIV_PAKET`, `TLS_KOPRUSU`, `AI`, `OAUTH_HIZ_SINIRI` (türü «Rate Limit»); 6 değişken: `ORTAM`, `MCP_RESOURCE`, `ACCESS_TAKIM_ALANI`, `ACCESS_AUD`, `UA_ILETISIM`, `AI_GATEWAY_KIMLIGI`). Yeni bağlama eklendikçe sayı artar: **ölçüt sayı değil, iki listenin eşitliğidir.** Arşiv öncesi bir kopyada D1, Vectorize, `AI`, kuyruk, `ARSIV_PAKET`, `TLS_KOPRUSU`, `OAUTH_HIZ_SINIRI` ve `AI_GATEWAY_KIMLIGI` satırları tipik olarak eksiktir.

- **Yerelde `wrangler dev`:** `gateway/.dev.vars` (`.gitignore`'dadır) içine `ORTAM=gelistirme`, `GELISTIRME_API_ANAHTARI=<uzun rastgele, en az 32 karakter>`, `MCP_RESOURCE=http://localhost:8787/mcp` ve `UA_ILETISIM=<adres>` yazın.
  Her belirteç `MCP_RESOURCE` adresine bağlıdır; değer istemcinin bağlandığı adresle uyuşmazsa (`wrangler.jsonc`'taki yer tutucu dahil) istekler 401 alır.

### A.5 `workers.dev` adresi ve kapı değişkenleri

Kapının adresi `https://ustaz-hukuk.<alt-alan>.workers.dev` olur (`<alt-alan>` Cloudflare hesabınızın `workers.dev` alt alanıdır; panelde *Workers & Pages* sayfasında ve ilk `wrangler deploy` çıktısında görünür). `wrangler.jsonc` `workers_dev: true`, `preview_urls: false` taşır: önizleme adresleri kapalıdır.

Sır olmayan değerler `deploy` komutuna `--var` ile verilir (**depoya yazılmaz**; `wrangler.jsonc`'deki yer tutucuları ezer). Her `deploy`'da tümü yeniden verilmelidir (`--var` verilmeyen değer yer tutucuya döner; git dışı yerel kopyada yazılı olanlar `--var` gerektirmez):

| Değişken | Değer |
|---|---|
| `MCP_RESOURCE` | `https://ustaz-hukuk.<alt-alan>.workers.dev/mcp` (MCP istemcilerinin bağlandığı adres; her belirteç buna bağlıdır, uyuşmazsa istekler 401 alır) |
| `UA_ILETISIM` | Kaynaklara giden isteklerin `User-Agent` iletişim adresi (§A.3). Boşsa kaynaklara hiç istek çıkmaz. |
| `ACCESS_TAKIM_ALANI` | Zero Trust takım alan adınız: `<takım>.cloudflareaccess.com` (şemasız; §A.7) |
| `ACCESS_AUD` | `/authorize` Access uygulamasının AUD etiketi (§A.7) |
| `AI_GATEWAY_KIMLIGI` | Arşivin Workers AI çağrılarının geçtiği AI Gateway'in kimliği; izlenen dosyada `hukuk-arsiv` (sır değil), §D.2'de panelde **aynı adla** gateway açılır. Boşsa ya da gateway yoksa gömme çağrısı hiç yapılmaz. |

### A.6 İlk deploy ve sırlar

> **Ön koşul (atlamayın): «Kurulum sırası» 1–8. adımları bitmiş olmalı:** kaynaklar açık (§D.2), yerel kopyada iki `database_id` ve `UA_ILETISIM` yazılı (§A.4, §D.3), D1 göçleri uygulanmış (§D.3), AI Gateway kurulmuş (§D.2), **TLS köprüsü deploy edilmiş** (§A.12) ya da köprüsüz kopya hazır.
> Biri eksikse canlı deploy hata verir (kuru koşu hesabı denetlemez) ya da kapı eksik bağlamayla yayına çıkar. Deploy hata iletisi eksik kaynağı adıyla söyler (D1 veritabanı, kuyruk, R2 kovası ya da servis bağlamasının hedef Worker'ı): ilgili adımı tamamlayıp yeniden deploy edin.

**Önce kuru koşu.** Bu bölümün komutları `gateway/` içinden koşulur; depo kökünden (`-c gateway/…`) koşulursa wrangler'ın paketlemeden önceki adımı (`node scripts/pdfjs-ayir.mjs`) dosyayı bulamaz ve komut açık hatayla durur, yayın olmaz. Gerçek deploy'dan önce yapılandırmayı ve paketi yüklemeden denetleyin:

```sh
npx wrangler deploy -c wrangler.yerel.jsonc --dry-run
```

Çıktıda «Your Worker has access to the following bindings» listesi gelir; son satır `--dry-run: exiting now.` olmalıdır. Liste, izlenen `wrangler.jsonc`'nin listesiyle **aynı satırları** göstermelidir (Durable Object'ler `env.MCP_OBJECT`/`env.BEKCI`, KV'ler, kuyruklar, D1'ler, Vectorize, R2 kovaları `HAM` ve `ARSIV_PAKET`, `TLS_KOPRUSU` servisi, `AI`, `env.OAUTH_HIZ_SINIRI` (Rate Limit), değişkenler): karşılaştırma komutları §A.4'tedir (`npm run yapilandirma-esitligi` ve liste farkı); fark varsa deploy etmeyin.
Kuru koşu `wrangler.jsonc` anahtarlarını ve paketlemeyi doğrular; hesabınızdaki kaynakların varlığını ya da rol/izin sorunlarını **doğrulamaz** (onlar canlı deploy'da anlaşılır: bu yüzden kaynaklar ve köprü önce açılır).

Sırlar (`wrangler secret put`) Worker oluştuktan sonra verilir, bu yüzden önce deploy edin. Access henüz yoktur: `/authorize` ve istemci kaydı (`POST /oauth/register`) herkese kapalı kalır (kapalı başarısız).

```sh
npx wrangler deploy -c wrangler.yerel.jsonc --var MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

```powershell
# Windows PowerShell
npx wrangler deploy -c wrangler.yerel.jsonc --var "MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp"
```

(`UA_ILETISIM` yerel kopyada yazılı değilse `--var UA_ILETISIM:<adres>` de ekleyin; §A.3.)

Çıktının sonunda `workers.dev` adresi, dört Cron (`17 6 * * *`, `30 0 * * *`, `3,13,23,33,43,53 * * * *`, `50 2 * * *`), iki kuyruk üreticisi ve bir kuyruk tüketicisi yazmalıdır. `Worker Startup Time` 1 sn'nin altında olmalıdır.
Canlıda: ilk yayında (2026-12-22) paket gzip ile 1.574 KiB, başlangıç süresi 515 ms. 2026-12-23'te paket 8.160 KiB, gzip ile 1.793 KiB (`a885e676`); o günkü yayınlarda başlangıç süresi 335–607 ms (`a885e676`da 527 ms). `hesapla` aracının süre kataloğu pakete gömülüdür; onu taşıyan ilk yayında (2026-12-24, `3fc31957`) paket 8.527 KiB, gzip ile 1.876 KiB, başlangıç süresi 414 ms.

**Açılış süresi.** Deploy «Script startup exceeded CPU time limit» (kod 10021) ile reddedilirse canlıdaki sürüm değişmemiştir; süre Cloudflare'in makinesine göre oynar, komutu bir kez yeniden verin. İkincisi de reddedilirse önce `npm run yapilandirma-esitligi` koşun (yerel kopyada `rules`, `alias` ya da `minify` eksikse kapı çalışır ama yavaş açılır), sonra `npm run paket-denetimi`: paketin boyunu, sınırları ve en büyük parçaları yazar. Sürenin nereye gittiğini `npx wrangler check startup` gösterir; yazdığı `.cpuprofile` dosyası Chrome DevTools'ta (Performance) ya da VS Code'da açılır: `startup`ın kendi süresi betiğin derlenmesidir ve boyla büyür, altındakiler açılışta çalışan koddur, `(idle)` sayılmaz. Açılışta gerekmeyen kod `await import` ile (`src/index.ts`), büyük JSON `?raw` ile (`src/gomulu-json.ts`) ertelenir.

Sonra sırları verin. **Değerleri komut satırına yazmayın**: `wrangler secret put` değeri standart girdiden alır (ya da istemde gizli girilir); böylece süreç listesine ve kabuk geçmişine girmez.

```sh
npx wrangler secret put SAHIP_EPOSTA          # istemde girin: kurulum sahibinin e-postası (kişisel veri)
```

```powershell
# Windows PowerShell
npx wrangler secret put SAHIP_EPOSTA          # istemde girin
```

| Secret | Gerekli mi? | Not |
|---|---|---|
| `SAHIP_EPOSTA` | **evet** (geçici yayında hayır, §A.10) | Boşsa `/authorize` ve istemci kaydı (`POST /oauth/register`) herkese 403 verir. Depoya yazılmaz. |
| `GELISTIRME_API_ANAHTARI` | hayır | Yalnız Zero Trust'sız geçici yayında (§A.10). |

Kaynaklara erişim için **başka hiçbir secret gerekmez**: işçi anahtarı, Access servis token'ı ya da kaynak API anahtarı yoktur.

### A.7 `/authorize` için Access (yol bazlı)

> Ürün dışarıya açılana kadar Zero Trust kurmak istemiyorsanız bu bölümü atlayın ve geçici yolu (**§A.10**) izleyin: `/authorize` kapalı kalır, erişim gizli bir geliştirme anahtarıyla olur.
>
> Bu bölüm **canlıda denenmedi**: ana kurulum geçici yoldadır.

Sahip onayı `/authorize` yolundadır; yalnız bu yol Cloudflare Access ile korunur. MCP istemcileri `/mcp` ve `/oauth/*` yollarına OAuth ile gelir: onlar Access'ten geçemez, bu yüzden korunmamalıdır.
**Worker düzeyinde Access (Workers & Pages → Worker → Access → «Protect this Worker») kullanılmaz:** bütün yolları (`/mcp`, `/oauth/*`) kapatır ve ayrıca WebSocket yükseltmelerini 403 ile reddeder.

1. Zero Trust → **Access controls → Applications → Add an application → Self-hosted**.
2. Uygulama alanı (destination): host `ustaz-hukuk.<alt-alan>.workers.dev`, yol `authorize` (yani `ustaz-hukuk.<alt-alan>.workers.dev/authorize`). Yalnız bu yolu ekleyin.
3. Politika: **Allow** → Include → **Emails** → yalnız sahibin e-postası (`SAHIP_EPOSTA` ile aynı). Başka kimseye izin vermeyin.
4. Kaydedin. **Takım alan adı:** Zero Trust → Settings → *Team name and domain* (`<takım>.cloudflareaccess.com`) → `ACCESS_TAKIM_ALANI`. **AUD etiketi:** uygulamayı *Edit* → *Additional settings* → *Application Audience (AUD) Tag* → `ACCESS_AUD`.
5. İki değeri `--var` ile vererek yeniden deploy edin (§A.5'teki tablo):

   ```sh
   npx wrangler deploy -c wrangler.yerel.jsonc \
     --var MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp \
     --var ACCESS_TAKIM_ALANI:<takım>.cloudflareaccess.com \
     --var ACCESS_AUD:<AUD-etiketi>
   ```

   ```powershell
   # Windows PowerShell
   npx wrangler deploy -c wrangler.yerel.jsonc `
     --var "MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp" `
     --var "ACCESS_TAKIM_ALANI:<takım>.cloudflareaccess.com" `
     --var "ACCESS_AUD:<AUD-etiketi>"
   ```

   (`UA_ILETISIM` git dışı yerel kopyada yazılı değilse `--var UA_ILETISIM:<adres>` de ekleyin; `--var` verilmeyen değerler her deploy'da boş yer tutucuya döner ve kaynaklara istek çıkmaz, §A.3.)

Kapı Access JWT'sini (`Cf-Access-Jwt-Assertion`) kendisi doğrular (imza, `aud`, `iss`, `email`); Access yapılandırması eksik ya da yanlışsa `/authorize` herkese 403 verir.

**İstemci kaydı da bu ayarlara bağlıdır.** `ACCESS_TAKIM_ALANI`, `ACCESS_AUD` ve `SAHIP_EPOSTA` değerlerinden biri boşsa ya da takım alanı biçimce geçersizse (ör. `https://` ile yazılmışsa) `POST /oauth/register`, KV'ye yazmadan `403 access_denied` döner. Dolu ama yanlış bir AUD'yi bu denetim yakalamaz; onu `/authorize` reddeder.

*(**Doğrulanmadı:** `authorize` yol kalıbının `/authorize?...` sorgulu isteklerle eşleştiği ve `/authorized` gibi yolları kapsamadığı bu rehber yazılırken denenmedi; deploy sonrası §A.8'deki denemeyle doğrulayın.)*

**Hız sınırı.** `/oauth/register` (dinamik istemci kaydı) ve `/oauth/token` kimlik doğrulamasızdır. `workers.dev` adresinde Cloudflare WAF hız sınırı kuralı **tanımlanamaz**; bu yüzden kapı bu iki yolu kodda, Workers `ratelimits` bağlamasıyla IP başına küçük bir sınırla korur (aşımda `429`). IPv6 istemcileri tek adresle değil `/64` önekiyle sayılır: aynı `/64` içinde adres değiştirmek sayacı sıfırlamaz. Bağlama eksikse sınır uygulanmaz ve kapı bunu günlüğe bir kez `hiz_siniri_baglamasi_yok` olayıyla yazar (`npx wrangler tail`). Bağlama panelde görünmez, ek ücreti yoktur. Sınır istemci kaydı denetiminden önce gelir: reddedilen kayıtlar da sayılır. Kayıtlar 90 günde silinir.

Sınır **yaklaşıktır** (Cloudflare Rate Limiting belgesi): sayaç konum başınadır ve ayrı bağlantılardan gelen istekler aynı sayaca düşmeyebilir. Canlıda (2026-12-22) `/oauth/register` tek bağlantıdan gelen 9 istekten sonra 429 verdi; ayrı bağlantılarla atılan 15 istekte hiç 429 gelmedi.

`/mcp` için ayrı bir kod sınırı yoktur (bkz. §A.10 tablosu). Alan adı/bölge eklerseniz (§A.11) WAF'ta `/mcp` için de bir hız sınırı kuralı tanımlayabilirsiniz.

### A.8 Doğrulama ve sorun giderme

```sh
curl -s https://ustaz-hukuk.<alt-alan>.workers.dev/.well-known/oauth-protected-resource/mcp   # JSON: "resource" = MCP_RESOURCE
curl -s -o /dev/null -w '%{http_code}\n' https://ustaz-hukuk.<alt-alan>.workers.dev/authorize  # Access'e yönlenir (302) ya da giriş sayfası; geçici yayında (§A.10) 403
npx @modelcontextprotocol/inspector        # MCP Inspector: Streamable HTTP, adres .../mcp; tarayıcıda sahip onayı
```

```powershell
# Windows PowerShell
(Invoke-WebRequest -UseBasicParsing https://ustaz-hukuk.<alt-alan>.workers.dev/.well-known/oauth-protected-resource/mcp).Content
```

Keşif adresi `/mcp` ile biter; sonunda `/mcp` olmayan adres 404 döner. Kapı doğru adresi, anahtarsız `/mcp` isteğine verdiği 401 yanıtının `WWW-Authenticate` başlığında da söyler (`resource_metadata`).

| Belirti | Olası neden |
|---|---|
| Araçlar `ayristirma` / `yapilandirma` döner | `UA_ILETISIM` boş, verilmemiş ya da parantez/satır sonu içeriyor (§A.3). Deploy'da `--var` unutulmuş olabilir: verilmeyen değer boş yer tutucuya döner. |
| Araçlar `kaynak_aktif_degil` / `izin_bekliyor` döner | İlgili manifestin `durum`'u `aktif` değil (yukarıdaki not): kapı o kaynağa hiç istek atmaz. |
| `hiz_siniri`, `insan_dogrulamasi`, `http_403`/`http_418`/`http_428` | Kaynak sizi yavaşlatıyor ya da durduruyor: kova devresi en az 120 sn açılır (`baglanti_kesildi`: en az 30 dk). Beklemeyi atlatmaya çalışmayın (§B). `kaynak_saglik` aracı hangi kovanın açık olduğunu ve nedenini gösterir. **İstisna:** `sorgu_yorumu.notlar` içinde `ayrinti.<kaynak>: jeton_yok` ya da `ayrinti.<kaynak>: kuyruk_dolu` varsa isteği kaynak değil kapının kendi sırası geri çevirmiştir: istek gitmedi, devre açılmadı. Ardındaki not ne zaman yeniden deneneceğini söyler. |
| `tls` | Kaynağın sunucu sertifikası doğrulanamıyor. Kapıda TLS doğrulaması kapatılamaz; kaynak düzelene kadar bekleyin (§C.1). |
| `ayristirma` / `govde_cok_buyuk` | Kaynak yanıtı 20 MiB tavanını aştı (örn. çok büyük bir PDF); devre açılmaz. |
| `zaman_asimi` / `islem_suresi` | Adaptör çağrısı 45 sn'lik toplam sınırı aştı; devre açılmaz. |
| MCP istemcisi 401 `invalid_token` | `MCP_RESOURCE`, istemcinin bağlandığı adresle uyuşmuyor (§A.5). |
| Geliştirme anahtarıyla 401 (anahtar doğru görünüyor) | `GELISTIRME_API_ANAHTARI` 32 karakterden kısa (sessizce reddedilir, §A.10 adım 1), `ORTAM` tam olarak `gelistirme` değil, ya da secret hiç verilmemiş. Anahtarı `token_urlsafe(48)` ile yeniden üretip `wrangler secret put` ile verin. |
| `/authorize` 403 | `ACCESS_TAKIM_ALANI`, `ACCESS_AUD` ya da `SAHIP_EPOSTA` boş/yanlış, ya da `/authorize` Access uygulaması yok (§A.7). |
| `POST /oauth/register` 403 `access_denied` | Access yapılandırılmamış (§A.7). Geçici yayında (§A.10) beklenen davranıştır: istemci kayıt yerine geliştirme anahtarıyla bağlanır. |
| `wrangler deploy` «kaynak yok» türünde hata verir (D1, kuyruk, R2 kovası ya da servis bağlamasının hedef Worker'ı) | Kurulum sırası bozulmuş: eksik kaynağı §D.2'de (kaynaklar) ya da §A.12'de (köprü) açıp yeniden deploy edin. |
| Deploy hatasız bitti ama arşiv ya da kvkk yok (`kopru_yok`, dörtten az Cron, kuyruk tüketicisi yok) ya da OAuth uçlarında hız sınırı çalışmıyor (tek bağlantıyla yinelenen `/oauth/token` hiç 429 vermiyor: §A.9, 7. madde; kuru koşu listesinde `env.OAUTH_HIZ_SINIRI` yok; günlükte `hiz_siniri_baglamasi_yok`) | Bayat yerel kopya: §A.4'teki bağlama denetimini (`npm run yapilandirma-esitligi` ve liste farkı) çalıştırın, kopyayı izlenen dosyadan yeniden türetin. |
| kvkk `ayristirma` / `kopru_yok` | Kapıda `TLS_KOPRUSU` bağlaması yok: köprü deploy edilmemiş ya da kopya köprüsüz (§A.12). Düz `fetch`'e düşülmez (o sitede 526 alırdı). |
| kvkk `tr_isci_cevrimdisi` (köprü ayrıntı kodu `kopru_isinma`, `kopru_hazir_degil`, `kopru_mesgul`) | Köprü katmanı geçici olarak yanıt vermiyor: Container soğuk başlıyor (ilk ≈ 30 sn içindeki bağlantı hataları `kopru_isinma` olarak bildirilir), hazır değil ya da meşgul. **Normaldir ve kaynak devresini AÇMAZ** (kaynak suçlanmaz): birkaç saniye sonra **bir** kez yeniden deneyin; hızlı arka arkaya çağrı yapmayın (kvkk hız sınırı geçerlidir). Süren `kopru_hatasi`/`kopru_erisilemedi` köprünün deploy durumunu denetletir (§A.12). |
| kvkk ilk çağrı ya da ilk kanarya zaman aşımına düşer / `baglanti_kesildi` | Container soğuk başlangıcı (~9 sn; ayrıca hazır bekleme ve getirme süreleri) kapının 20 sn sınırını aşabilir. Köprüyü deploy ettikten sonra bir kez ısıtın ve sonraki çağrıyı deneyin (§A.12); `baglanti_kesildi` (kaynağın bağlantıyı gerçekten kesmesi) devreyi ≥ 30 dk açar, hemen yeniden denemeyin (§B). |
| kvkk `ayristirma` / `kopru_ua_ascii_degil` | `UA_ILETISIM` yazdırılabilir ASCII dışı karakter (ğ, ç, ş …) taşıyor; köprü bunu `gecersiz_ua` ile reddederdi, kapı çağrıyı köprüye göndermeden bildirir. İletişim adresini ASCII yazın (IDN için punycode); §A.3. |

### A.9 İlk canlı denemede doğrulanacaklar

Testler hiçbir canlı siteye çıkmaz: kaynaklar **sahte `fetch`/adaptörlerle**, Cloudflare servisleri yerel Miniflare ile sınanır. Bu yüzden her yeni kurulumda, §A.8'in ardından, aşağıdakileri bir kez canlıda deneyin.
«Canlıda» satırları ana kurulumda **22 Aralık 2026**'da görüleni yazar; sonradan görülenin tarihi yanındadır. «Canlıda denenmedi» diyen yer orada da açıktır.

1. **`UA_ILETISIM` deploy'a ulaştı mı?** Küçük bir `karar_ara` sorgusu çağırın. Beklenen: `ayristirma` / `yapilandirma` **değil**. Görürseniz §A.3'e dönün.

   *Canlıda:* ilk sorgu `sonuc_var` döndü.
2. **Kaynaklara Cloudflare çıkışından erişiliyor mu?** Etkin her kaynağa tek çağrı yapın: Bedesten için 1. maddedeki sorgu, AYM için `karar_ara` (`mahkeme_duzeyi: ["anayasa"]`), KVKK için 5. madde, Resmî Gazete için `resmi_gazete_ara` (`tarih: "2026-12-18"`), Reklam Kurulu, Rekabet Kurulu ve SPK için `sorgu` yazmadan birer `kurum_karari_ara` (`kurum: "reklam"`, `"rekabet"`, `"spk"`); `cigm`, `higm`, `bilirkisilik`, `arabuluculuk`, `hsk`, `yuksekogretim`, `csgb`, `rtuk`, `tbb`, `tihek`, `kgk`, `bedk`, `giresunvalilik`, `mersinvalilik`, `sanliurfavalilik`, `bursabelediye`, `kayseribelediye`, `gaziantepbelediye` ve `denizlibelediye` için de öyle; `ab_baskanligi`, `disisleri_arsiv`, `cte_istatistik`, `izmir_acik_veri`, `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam`, `ankara_meclis` ve `clout` için `sorgu`suz birer `resmi_veri` (`kaynak: "ab_baskanligi"` …), `hcch`, `untc` ve `cellar` için kimlikle birer `resmi_veri` (`kimlik: "hcch:24"`, `kimlik: "untc:IV-4"`, `kimlik: "cellar:32016R0679"`), `tbmm` için sorguyla (`sorgu: "anayasa"`); Uyuşmazlık Mahkemesi için `karar_ara` (`mahkeme_duzeyi: ["uyusmazlik"]`; yalnız künye gelir). mevzuat.gov.tr yalnız yedektir, olağan bir çağrıda sorulmaz. Beklenen: sonuç. `baglanti_kesildi` görürseniz kova devresi ≥ 30 dk açılır; **hemen yeniden denemeyin** (§B).
   Kalıcı gözlem `kaynak_saglik`'tir. Bu araç kaynaklara istek atmaz; yalnız son kanaryayı (4. madde) ve devre durumunu okur. Alan yazılmazsa yalnız sorunlu ya da kanıtsız kaynakları ve arşivi verir, sağlıklıların sayısını notta söyler; tam liste `kaynak="hepsi"` ile, tek kaynak adıyla (`kaynak="aym"`) istenir. İlk kanaryadan önce `kanarya_yok` uyarısı verir: o zamanki `saglikli` kanıtsızdır.

   *Canlıda:* Bedesten, AYM ve KVKK yanıt verdi. Resmî Gazete ve mevzuat.gov.tr 23 Aralık 2026'da açıldı ve aynı akşam kapıdan denendi: 18 Aralık 2026 fihristi 13 kalem ve günün PDF'iyle geldi, ilk kalemin metni okundu; mevzuat.gov.tr var olmayan bir kanun adına hatasız «sonuç yok» dedi (sonuç getirdiği bir arama canlıda henüz görülmedi). Ölçüm Worker'ının aynı Cloudflare çıkışından aldığı yanıtlar: `docs/olcum/2026-12-23-kaynak-acma.md`. Reklam Kurulu, Rekabet Kurulu ve SPK 25 Aralık 2026'da kapıdan denendi, üçü de yanıt verdi; sonuçlar: `docs/yayin-notlari.md` §2.1. SPK'da yalnız künye ve resmî bağlantı gelir; Reklam Kurulu'nun metni 26 Aralık 2026'dan beri kişi adları gizlenerek verilir. Ondan sonra eklenen dokuz kurum ve Uyuşmazlık Mahkemesi 25 Aralık 2026, 22:22'de yayımlandı; tek tek sonuçları buraya yazılmadı (ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`). Uyuşmazlık Mahkemesi'nin on eski kararı kapıdan okundu, birinde açık kişi adı görülünce metni kapatıldı; 26 Aralık 2026'da yeni süzgeçle açıldı. Üçüncü grubun yirmi dört kaynağı 26 Aralık 2026'da kapıdan denendi, hepsi listesini ve bir belgesini ya da künyesini verdi: `docs/yayin-notlari.md` §2.3 (yayından önceki ağsız ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`).
3. **Büyük belgeler sınırlara sığıyor mu?** Ayrıştırma (HTML → metin, PDF → metin) kova bekçisi Durable Object'inin içinde çalışır; Workers'ın bellek ve CPU sınırlarına tabidir. Uzun bir kanunu bütünüyle okutun: `mevzuat_getir`, `mevzuat_no: "6102"`, `depth: "skeleton"` (`madde` verilmeyince kapı kanunun tam metnini işler). Beklenen: sonuç ya da sabit bir hata kodu (`govde_cok_buyuk`, `zaman_asimi`). Worker'ın bellek aşımıyla düşmesi bir kapı hatasıdır, bunu bildirin.

   *Canlıda:* tam metin (≈ 4 MB) işlendi. Çağrı 7–9 sn sürdü, bekçinin CPU süresi en çok 281 ms oldu. Resmî Gazete fihristi 23 Aralık 2026'da okundu (2. madde); PDF kaleminin metni canlıda denenmedi.
4. **Günlük kanarya cron'u çalışıyor mu?** Deploy'dan sonraki ilk 06:17 UTC'de (İstanbul 09:17) `kaynak_saglik` (`kaynak="hepsi"`) çıktısında `son_kanarya.zaman` güncellenmelidir. Beklenen: etkin kaynaklar `saglikli`, uyarı yok. Bir kaynak `bozuk` çıkarsa nedeni yalnız günlüktedir (§B, «Kanarya nedeni»).
   Geçici bir hatada (zaman aşımı, köprü ısınması, `http_5xx`, kapının kendi sırasının reddi) kanarya 60 sn sonra **bir kez** yeniden dener. Kaynak `Retry-After` ile 60 sn'den uzun süre istediyse denemez; sonuç ertesi güne kadar `erisilemedi` kalır.

   *Canlıda:* ilk koşu üç etkin kaynağı da `saglikli` buldu (AYM 0,7 sn, Bedesten 1,0 sn, KVKK 4,6 sn). Yeniden deneme canlıda görülmedi.
5. **TLS köprüsü uçtan uca çalışıyor mu (kvkk)?** `kurum_karari_ara` ile (`kurum: "kvkk"`) tek bir arama çağırın. Beklenen: künyeli sonuç; `kopru_yok` (bağlama yok, §A.8) ya da zaman aşımı **değil**. İlk çağrı soğuk Container yüzünden zaman aşımına düşerse birkaç dakika sonra **bir** kez daha deneyin; hızlı arka arkaya çağrı yapmayın (kvkk hız sınırı geçerlidir). Köprüsüz kurulumda bu madde atlanır ve kvkk `bozuk` görünür (§A.12).

   *Canlıda:* ilk çağrı 6,5 sn'de, ikincisi 1,7 sn'de yanıt verdi; kaynak 351 karar bildirdi.
6. **Arşiv canlıda çalışıyor mu?** Gerçek D1, Vectorize ve Queues'ta şunlara bakın:
   - (a) FTS5 göçü ve tetikleyiciler hatasız uygulandı (§D.3).
   - (b) Canlıdan okunan bir karar ya da kanun maddesi arşive giriyor: `kaynak_saglik`'in `arsiv` bölümünde `sicak_parca` artar, `vektor_bekleyen` sonunda düşer; aynı kararın sonraki okuması arşivden gelir.
   - (c) `arsiv.dlq` sayısı okunuyor. `null` ve `dlq_sayisi_okunamadi` notu görürseniz `metrics()` çalışmıyor demektir (§D.2 notu).
   - (d) Kuyruk işleyicisi gün içinde `arsiv_kuyruk_olu_mektup` günlüğü üretmiyor.
   - (e) Kapının başlangıç süresi 1 sn sınırının altında (§A.6).
   - (f) Aynı kanun maddesini iki kez okumak aynı `ham_sha256` değerini veriyor: `wrangler tail`'de ikinci `arsiv_kuyruk_isledi` satırı `durum: "atlandi"` yazar. Aksi hâlde her okuma tam yazım ve yeniden gömme yakar.
   - (g) Korpus içe aktarıldıktan sonra (§D.4) AYM kararları korpus kopyasından okunuyor. `karar_ara` ile (`mahkeme_duzeyi: ["anayasa"]`) 2026'dan önce verilmiş, kapıdan daha önce okunmamış bir bireysel başvuru ve bir norm denetimi kararı bulun; birkaç dakika sonra ikisini de sonuçtaki `aym:` kimliğiyle `karar_getir`'den okuyun. Beklenen: `kaynak: arsiv` ve künyede `kaynak_kolu: arsiv_soguk`.
     `kaynak: aym` ile birlikte «başka bir AYM kararı» ya da «aynı karar olduğu doğrulanamadı» diyen not gelirse canlı künyenin tarihi ya da karar numarası korpustakinden farklı ya da eksiktir. Metin doğrudur (canlıdan gelir) ama arşiv o kararda atlanıyordur; bunu bildirin. `kaynak: aym` notsuz gelirse künye önbelleği henüz görünmüyordur ya da karar korpusta yoktur: başka bir kararla yineleyin.

   *Canlıda:* (a) hatasız. (b) Canlıdan okunan bir Yargıtay kararı 13 sn sonra arşive girdi, vektörü de üretildi; sonraki okuma arşivden 0,4 sn'de geldi. (c) `dlq: 0` okundu. (d) Okunan belgelerin iletileri ilk denemede işlendi. (e) 515 ms; 23 Aralık 2026 yayınında 607 ms. (f) `atlandi` görüldü. (g) Üç norm denetimi kararı arşivden 0,6–0,7 sn'de geldi. 23 Aralık 2026'da iki bireysel başvuru kararı (2021/58970, 2020/24097) aramadan ≈ 100 sn sonra arşivden (`kaynak_kolu: arsiv_soguk`) 0,9 ve 0,5 sn'de, bir norm denetimi kararı (E. 2019/85) 0,7 sn'de okundu. Yüklemeden sonra 1998 tarihli bir Danıştay kararı ile 2004 ve 2021 tarihli iki Yargıtay kararı arşivden 0,9–1,6 sn'de geldi.
7. **OAuth hız sınırı canlıda çalışıyor mu?** Sınır IP başına 60 sn'de 10 istektir ve yaklaşıktır (§A.7). Kendi kapınıza **tek bağlantıdan** arka arkaya 13 istek atın. İstek bilerek eksiktir: belirteç üretmez ama sayaca girer.

   ```sh
   curl -s -o /dev/null -w '%{http_code} %{num_connects}\n' -d 'grant_type=authorization_code' 'https://ustaz-hukuk.<alt-alan>.workers.dev/oauth/token?n=[1-13]'
   ```

   ```powershell
   # Windows PowerShell
   curl.exe -s -o NUL -w "%{http_code} %{num_connects}`n" -d "grant_type=authorization_code" "https://ustaz-hukuk.<alt-alan>.workers.dev/oauth/token?n=[1-13]"
   ```

   Beklenen: ilk istekler **401** (`invalid_client`), yaklaşık 10. istekten sonra **429** (`retry-after: 60`, gövde `rate_limited`).
   İkinci sütun açılan yeni bağlantı sayısıdır: ilk satırda 1, sonrakilerde 0 olmalıdır. Değilse istekler ayrı bağlantılara dağılmıştır ve 429 görülmemesi kanıt değildir.
   Tek bağlantıda hiç 429 görmezseniz bağlamanın sayaç tutmadığından şüphelenin: kuru koşu listesinde `env.OAUTH_HIZ_SINIRI` var mı (§A.4), kapı güncel (bayat olmayan) kopyayla mı deploy edildi? `/mcp` bu sınırın **dışındadır** (§A.7). Denemeyi bir kez yapın; sınırı sürekli zorlamayın.

   *Canlıda* (2026-12-23): ilk 11 istek 401, son 2 istek 429 aldı; bağlantı sayısı ilk satırda 1, sonrakilerde 0'dı.
8. **Bedesten'in metin servisi gerçekten metin veriyor mu?** Günlük kanarya ve kabul betiği Bedesten'de yalnız **aramayı** sınar; metin servisi düşse de `kaynak_saglik` «sağlıklı» der (servis 19 Aralık 2026'da bütün belgelerde 404 dönüyordu). İki deneme yapın:
   - **Karar:** `karar_ara` ile bulduğunuz, arşivde olmayan bir Bedesten kararını `karar_getir` ile okuyun. Beklenen: `durum: sonuc_var` ve dolu metin. `kaynak_erisilemedi` gelirse zarfın `kaynaklar_durumu` alanındaki `bedesten` satırına bakın: `http_404`, metin servisinin yine kapalı olduğunu söyler. O durumda yalnız arşivdeki kararlar okunabilir.
   - **Kanun maddesi:** tek bir kuralı canlı metne karşı sınayın. `--yenile` verilmediği için hiçbir dosya değişmez, kapıya tek çağrı yapılır:

   ```sh
   cd gateway
   # HUKUK_MCP_TOKEN ortam değişkeni gerekir (§A.10; PowerShell: $env:HUKUK_MCP_TOKEN = "…")
   node scripts/kural-dogrula.mjs ../kurallar/kvkk/kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi.yaml --kapi https://<kapı>/mcp --taze
   ```

   Beklenen: `PARMAK İZİ KARŞILAŞTIRILMADI`, çıkış kodu 0 (metin geldi, alıntı içinde bulundu). `kapi_kaynak_erisilemedi` ve çıkış kodu 1, madde metninin ne Bedesten'den ne de mevzuat.gov.tr yedeğinden geldiğini söyler (arşiv kuruluysa ve kanun oradaysa aynı durum `kapi_arsiv_kopyasi` diye görünür: canlı kaynak düşüktür, kapı arşiv kopyasını sunmuştur). O zaman tazelik turu ve AYM hazırlığı (`docs/uyum-bakim.md` §1–§2) yapılamaz: kaynaklardan birinin dönmesini bekleyin. `alinti_bulunamadi` gelirse metin gelmiştir ama biçimi beklenenden farklıdır: maddeyi `mevzuat_getir` ile okuyup alıntıyla karşılaştırın.

   *Canlıda:* karar metni ve 6698 sayılı Kanun'un 9. maddesi kapıdan okundu. Komut 23 Aralık 2026'da yazıldığı gibi çalıştı: `PARMAK İZİ KARŞILAŞTIRILMADI`, kapıya tek çağrı, çıkış kodu 0.
9. **Ham kopya silme adımları gerçek kovada çalışıyor mu (§D.7)?** Panel yolu Cloudflare belgesine, komut yolu (`%` → `%25`) yerel denemeye dayanır. İlk canlı okumalardan sonra, arşive alınmış ve silinmesinde sakınca olmayan **bir** belgeyle §D.7'yi baştan sona uygulayın. Beklenen: silmeden önce `VAR`, sonra `YOK`. Bu deneme geçmeden gerçek bir silme talebini «silindi» diye kapatmayın.

   *Canlıda denenmedi.*

### A.10 Zero Trust'sız geçici yayın (geliştirme anahtarıyla)

Ürün dışarıya açılana kadar Zero Trust (§A.7) kurulmaz. Kapı bu sürede `ORTAM=gelistirme` ile yayımlanır; MCP istemcileri OAuth yerine, `wrangler secret put` ile verilen **gizli bir anahtarı** `Authorization: Bearer <anahtar>` olarak sunar. `ACCESS_TAKIM_ALANI`, `ACCESS_AUD` ve `SAHIP_EPOSTA` yer tutucu/boş kalır, yani **`/authorize` kapalı kalır**, istemci kaydı (`POST /oauth/register`) da kapalıdır (ikisi de herkese 403, kapalı başarısız): OAuth ile oturum açılamaz, yalnız anahtar geçerlidir. Ana kurulum 22 Aralık 2026'da bu yolla yayımlandı.
**Bu yöntem yalnız kurulum sahibi ve kabul testleri (K1–K7) içindir.** Anahtarı kimseyle paylaşmayın.

> **Kabul betiği (`tools/kabul/kabul.py`) kanıtı olmayan maddeyi sessizce geçirmez:** **`DOGRULANMADI`** sonuç verir ve çıkış kodu 2 olur; bu sonuç kapı için **kanıt sayılmaz**. Hangi madde neyi sınar, hangisi `DOGRULANMADI` kalır ve K5/K7 için günlük nasıl verilir: aşağıda adım 4.

**1. Anahtarı üretin** (uzun ve rastgele). Değer ekrana yazılmaz, yalnız ortam değişkenine girer:

```sh
# Linux / macOS
export GELISTIRME_API_ANAHTARI="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
```

```powershell
# Windows PowerShell
$env:GELISTIRME_API_ANAHTARI = python -c "import secrets; print(secrets.token_urlsafe(48))"
```

(Kod, **32 karakterden kısa** anahtarı SESSİZCE reddeder: `GELISTIRME_API_ANAHTARI` kısaysa doğru anahtarı sunsanız da istek 401 alır ve kapı kapalı kalır; sabit `GELISTIRME_ANAHTARI_ASGARI_UZUNLUK`, `src/erisim.ts`. 48 baytlık `token_urlsafe` çıktısı 64 karakterdir, sınırı rahatça geçer. Kısa/tahmin edilebilir bir anahtar kullanmayın.)

**Saklama.** Anahtarı üretir üretmez **parola yöneticisine kaydedin** (ayrı bir kayıt, örn. «ustaz-hukuk geliştirme anahtarı»). Cloudflare secret'ı sonradan okunamaz: yöneticide kopyanız yoksa anahtarı yeniden üretip verirsiniz (adım 5). Değeri panoya alıp yöneticiye yapıştırın, sonra panoyu temizleyin:

```sh
# macOS (Linux: xclip -selection clipboard)
printf '%s' "$GELISTIRME_API_ANAHTARI" | pbcopy
```

```powershell
# Windows PowerShell (Win+V pano geçmişi açıksa oradaki kaydı da silin)
Set-Clipboard -Value $env:GELISTIRME_API_ANAHTARI
# yapıştırdıktan sonra:
Set-Clipboard -Value " "
```

Anahtarı depoya, `wrangler.jsonc`'ye, sohbete, e-postaya ya da düz metin bir dosyaya yazmayın.

**2. Secret olarak verin** (Worker §A.6'daki ilk deploy ile oluşmuş olmalı). Değer standart girdiden gider; komut satırına ve kabuk geçmişine yazılmaz. `wrangler.jsonc`'nin `vars`'ına YAZMAYIN (aynı adlı secret ile `vars` deploy'u çakıştırır):

```sh
printf '%s' "$GELISTIRME_API_ANAHTARI" | npx wrangler secret put GELISTIRME_API_ANAHTARI
```

```powershell
# Windows PowerShell
$env:GELISTIRME_API_ANAHTARI | npx wrangler secret put GELISTIRME_API_ANAHTARI
```

**3. `ORTAM=gelistirme` ile deploy edin.** Yalnız `MCP_RESOURCE` ve `ORTAM` verilir (`UA_ILETISIM` yerel kopyada yazılı değilse onu da ekleyin); `ACCESS_*` verilmez (yer tutucu boş → `/authorize` kapalı). `--var` her deploy'da yeniden verilmelidir: `ORTAM` verilmezse `wrangler.jsonc`'nin güvenli varsayılanı `uretim`'e döner ve anahtar **anında geçersiz** olur.

```sh
npx wrangler deploy -c wrangler.yerel.jsonc \
  --var MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp \
  --var ORTAM:gelistirme
```

```powershell
# Windows PowerShell
npx wrangler deploy -c wrangler.yerel.jsonc `
  --var "MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp" `
  --var "ORTAM:gelistirme"
```

**4. Bağlanın.** MCP istemcisinde adres `https://ustaz-hukuk.<alt-alan>.workers.dev/mcp`, başlık `Authorization: Bearer <anahtar>` (MCP Inspector'da *Authentication → Bearer token*). Kabul betiği anahtarı **yalnız ortam değişkeninden** okur (`--token` bayrağı yoktur: verilirse değeri yazdırılmadan reddedilir; komut satırına yazmayın):

```sh
export HUKUK_MCP_TOKEN="$GELISTIRME_API_ANAHTARI"
python tools/kabul/kabul.py --mcp-url https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

```powershell
# Windows PowerShell
$env:HUKUK_MCP_TOKEN = $env:GELISTIRME_API_ANAHTARI
python tools/kabul/kabul.py --mcp-url https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

**Kabul betiği ne yapar** (`python tools/kabul/kabul.py --help` bayrakların tam listesini verir). Betik kapıya bir MCP istemcisi olarak bağlanır; kaynak sitelere **doğrudan istek atmaz** (K2'nin gerçek sorgularını kapı atar, kendi hız sınırı ve devre kesicisiyle). TLS doğrulaması her zaman açıktır; düz `http` yalnız loopback adreslerinde kabul edilir. Her madde `GECTI`, `KALDI`, `ELLE` ya da `DOGRULANMADI` sonucu verir:

| Madde | Ne sınanır | Bugünkü beklenen sonuç |
|---|---|---|
| K1 | `tools/list` ≡ `contract/araclar.json` (ad + `inputSchema`) | `GECTI` |
| K2 | **Aktif** kırk iki kaynakta (`bedesten`, `aym`, `kvkk`, `resmi_gazete`, `mevzuat_gov`, `reklam`, `rekabet`, `spk`, `uyusmazlik`, `cigm`, `higm`, `bilirkisilik`, `arabuluculuk`, `hsk`, `yuksekogretim`, `csgb`, `rtuk`, `tbb`, `tihek`, `kgk`, `bedk`, `giresunvalilik`, `mersinvalilik`, `sanliurfavalilik`, `bursabelediye`, `kayseribelediye`, `gaziantepbelediye`, `denizlibelediye`; `resmi_veri` ile `ab_baskanligi`, `disisleri_arsiv`, `cte_istatistik`, `hcch`, `untc`, `cellar`, `clout`, `tbmm`, `izmir_acik_veri`, `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam`, `ankara_meclis`) gerçek sorgu **canlıdan** künye + resmî bağlantı döndürür (arşivden gelen künye sayılmaz) | `kvkk` için köprü deploy edilmiş olmalıdır (yoksa `KALDI`, §A.12). `mevzuat_gov` yalnız yedektir: Bedesten sonuç verdiyse sorulmaz ve vaka **`DOGRULANMADI`** olur; sorulup yanıt vermezse `KALDI`. `yargitay` (`kapali`) sorgulanmaz. `kvkk` ve sonraki kurumlar için `sorgu`suz birer `kurum_karari_ara`, resmî veri kaynakları için birer `resmi_veri` (`hcch`, `untc` ve `cellar`da `kimlik`, `tbmm`de `sorgu` ile), etkinse `uyusmazlik` için bir `karar_ara` çağrılır (§A.9 madde 2). Ardından `rtuk`, `tbb` ve etkinse `uyusmazlik` hiçbir kararda geçmeyen bir sözle birer kez daha aranır (kaynaklara en çok 5 istek): 0 sonuç ya da `filtre_yok_sayildi` uyarısı `GECTI`, uyarısız sonuç `KALDI`'dır (site aramayı uygulamıyordur). `rtuk` ve `tbb`'ye birer çok sözcüklü konu da sorulur (en çok 3 istek daha): ilk kararın künyesi konuyu yan yana taşımıyorsa **`ELLE`**'dir, raporda kimliği yazan kararın metnine bakın. Asıl sorgu bu uyarıyı taşırsa vaka **`DOGRULANMADI`** olur. `reklam` ve sonrakilerden biri ya da `uyusmazlik` depodaki manifestte `aktif` değilse o satır atlanır: kapıya sorulmaz, atlandığı yazılır ve vaka **`DOGRULANMADI`** olur |
| K3 | Kapalı kaynakların (`gib`, `kik`, `seddk`) hata yolu **canlıda**: `kaynak_erisilemedi` + doğru sebep + `kaynak_kapali`, asla `sonuc_yok`; kaynağa istek gitmez | üç kapalı kaynak vakası `GECTI`. Kaynak **arızası** vakaları (`tls_ariza`, `429`, `captcha`, `dns`, `tr_isci_cevrimdisi`) canlıda üretilemez (gerçek kaynak bozulmaz ya da engellenmek istenmez): **`DOGRULANMADI`**; kapıdaki vitest testleriyle sınanır, canlı kanıt değildir |
| K4 | CI'daki TLS-kapatma deseni taraması (`.github/k4-desenler.txt`) 0 eşleşme verir; kapıya bağlanmaz, depo kökünü tarar (`--depo-koku`) | `GECTI` |
| K5 | 20 eşzamanlı Bedesten sorgusu; kapı günlüğünde bekçinin gönderimleri arası ≥ 3,5 sn ve jeton sınırı (§B) aşılmamış | En çok 7 sorgu kaynağa gider, gerisi hemen `hiz_siniri` / `jeton_yok` alır. Pencerede devre açıldıysa ya da sorgular hemen geri çevrilmeyip sırada tutulduysa **`DOGRULANMADI`**. `--tail-dosyasi` verilmezse **`DOGRULANMADI`** (20 sorgu atılmaz) |
| K6 | Bağlanan ajan uçtan uca | `ELLE` (betik yalnız talimat yazdırır) |
| K7 | Sonuç beklenmeyen bir sorgunun metni (nonce) kapı günlüğüne sızmaz | K5'ten önce koşar. Sorgu Bedesten'e, AYM'ye ve etkinse Uyuşmazlık Mahkemesi'ne gider; biri bile kapıda kaldıysa (devre açık ya da jeton yok) **`DOGRULANMADI`** ve nedeni yazılır; sonra `--sadece K7` ile yineleyin. `--tail-dosyasi` verilmezse **`DOGRULANMADI`** |

Hız sınırına takılan K2 ve K7 sorgusu bir kez 60 sn beklenip yinelenir; koşu birkaç dakika uzayabilir. K5'i tek başına ya da yeniden koşmadan önce son Bedesten isteğinin üstünden 2 dakika geçsin: boşalan jeton kovası ≈ 110 sn'de dolar (§B). Son koşunun sonuçları: `docs/yayin-notlari.md` §5.

**K5 ve K7 için kapı günlüğü.** Bu iki madde `wrangler tail` çıktısını okur ve onu **`--tail-dosyasi`** ile alır. Ayrı bir terminalde, **kabul betiğinden önce** başlatın ve betik bitene kadar açık tutun:

```sh
cd gateway
npx wrangler tail --format json > tail.txt
```

```sh
python tools/kabul/kabul.py --mcp-url https://ustaz-hukuk.<alt-alan>.workers.dev/mcp --tail-dosyasi gateway/tail.txt --cikti kabul-raporu.md
```

Betik günlüğü okumadan önce 10 sn bekler (`--gunluk-bekleme`). Tail boş, gecikmiş ya da örneklenmişse K5/K7 yine `DOGRULANMADI` olur, `GECTI` olmaz: K5, beklediği bekçi satırlarının en az %80'ini ve en az 5'ini tail'de arar. Windows PowerShell 5.1'de `>` yönlendirmesi dosyayı UTF-16 yazabilir ve uzun satırları bölebilir (**doğrulanmadı**); sorun olursa `cmd /c "npx wrangler tail --format json > tail.txt"` ya da Git Bash kullanın. `wrangler tail` kalıcı günlük açmaz (§B: observability kapalı kalır). Yukarıdaki adlar `.gitignore`'dadır (`gateway/tail*.txt`, `kabul-raporu*.md`); dosyaları başka bir adla ya da yerde yazarsanız commit etmeyin.

**Çıkış kodu:** 0 = hepsi `GECTI`; 1 = en az bir `KALDI`; 2 = `KALDI` yok ama `ELLE` ya da `DOGRULANMADI` var; 64 = kullanım/yapılandırma hatası (token yok, geçersiz adres ya da bayrak). K6 her zaman `ELLE` olduğundan bugün en iyi sonuç çıkış kodu 2'dir: `ELLE` ve `DOGRULANMADI` maddeleri tamamlanmadan Aşama 1 kapanmaz ve bu sonuçlar kapı için kanıt sayılmaz. Rapor kapının ana makine adını **yazmaz** (`<kapı>`; `workers.dev` alt alanı hesap adınızı ele verir): gerçek adı yalnız `--host-yaz` ile yazdırın ve öyle bir raporu paylaşmayın. `--sadece K1,K4` yalnız seçilen maddeleri koşturur. Eski `--k3` ve `--isci-gunlugu` bayrakları kullanımdan kalktı (TR işçisi emekli): kabul edilir, yok sayılır.

Hızlı sağlama: anahtarsız `/mcp` isteği `401` almalıdır; `/authorize` ve `POST /oauth/register` `403` almalıdır (Access yapılandırılmadı). Anahtarla `/mcp` isteği `401 invalid_token` **almamalıdır**.
Canlıda (2026-12-23): anahtarsız `/mcp` `401`, `/authorize` `403`, boş gövdeyle `POST /oauth/register` `403` döndü.

**Kabul testi bitince oturumdan temizleyin.** Anahtar ve kabul betiğinin belirteci ortam değişkeninde kalmasın (açık kalan oturumda ve onun alt süreçlerinde okunabilir). Anahtar kabuk geçmişine girmez (değer komut satırında yazılmaz), yalnız bu oturumun belleğindedir; bir sonraki kullanımda parola yöneticisinden alın:

```sh
unset GELISTIRME_API_ANAHTARI HUKUK_MCP_TOKEN
```

```powershell
# Windows PowerShell
Remove-Item Env:GELISTIRME_API_ANAHTARI, Env:HUKUK_MCP_TOKEN -ErrorAction SilentlyContinue
```

**5. Anahtarı düzenli döndürün** (en az ayda bir; sızıntıdan şüphelenince ve kabul testleri biter bitmez hemen). Yeni anahtar üretip aynı adla yeniden `wrangler secret put` yapın (§A.10 adım 1–2); eski anahtar hemen geçersiz olur. Anahtarın **süre sonu yoktur**, tek bir ortak değerdir (istemci başına ayrı anahtar/iptal yoktur) ve kullanımı kayda geçmez: bu yüzden döndürmek tek korumadır.

**6. Ürünleştirirken** (ürün dışarıya açılmadan **önce**):

1. Zero Trust'ı kurun (§A.7): `/authorize` Access uygulaması, `ACCESS_TAKIM_ALANI`, `ACCESS_AUD`, `SAHIP_EPOSTA`. İstemci kaydı bu üç ayar dolunca kendiliğinden açılır.
2. `ORTAM=uretim` ile deploy edin (`--var ORTAM:gelistirme` vermeyin; `wrangler.jsonc` varsayılanı `uretim`'dir).
3. Geliştirme anahtarını silin: `npx wrangler secret delete GELISTIRME_API_ANAHTARI`. (`ORTAM=uretim` iken anahtar zaten reddedilir, ama silmek yedek güvencedir.)
4. İstemcilerin OAuth ile bağlandığını doğrulayın; projelerinizin MCP ayarına (`.mcp.json`) ekleme en son yapılır.

**`ORTAM=gelistirme` kodda neyi açar?** (`grep -rn "ORTAM" gateway/src` ile doğrulanır; `dagitim-yapilandirma.test.ts` bu yerlerin sayısını sabitler; `env.ORTAM`, `ortam.ORTAM`, `env["ORTAM"]` ve `const { ORTAM } = env` biçimlerini de sayar: yeni bir yer eklenirse test düşer ve bu tablo güncellenmelidir.) Hata ayrıntısı ya da günlük düzeyini `ORTAM`'a bağlayan **hiçbir** kod yoktur.

| # | Yer | Ne açar | Canlıda (workers.dev) etkisi |
|---|---|---|---|
| 1 | `src/erisim.ts` `gelistirmeAnahtariGecerliMi` (`src/index.ts` `resolveExternalToken`'dan çağrılır) | `GELISTIRME_API_ANAHTARI`'nı geçerli MCP Bearer'ı yapar (`props.rol = "gelistirme"`). | **Asıl açılan kapı.** Anahtar en az 32 karakter olmalıdır (kısası sessizce reddedilir). Karşılaştırma sabit zamanlıdır, ama anahtarın süre sonu/iptali/istemci ayrımı/kaydı yoktur; kod `rol`'e göre yetki ayırmaz, yani anahtar **sahiple aynı yetkidedir** (tüm araçlar). `/mcp` herkese açık bir adrestir ve **şimdilik** ne kodda ne Cloudflare tarafında hız sınırı vardır; korunma yalnız uzun rastgele anahtar ve düzenli döndürmedir. WAF hız sınırı kuralı alan adı/bölge olmadan uygulanamaz (`workers.dev` adresinde tanımlanmaz); **alan adı/bölge eklenirse** anahtarı deneme-yanılmaya karşı `/mcp` için de bir WAF hız sınırı kuralı tanımlayın (koddaki IP başına hız sınırı yalnız `/oauth/register` ve `/oauth/token` içindir, §A.7). |

Sonuç: geliştirme modu canlıda **güvenliği yalnız bu tek yerle gevşetir** (kalıcı, tek ortak anahtarla erişim). (Eskiden `ORTAM`, TR işçisi istemcisinde `http://` adreslere ve loopback istisnasına da izin verirdi; o istemci emekli edildiğinden bu iki yer kalktı.)

### A.11 Alan adlı kapı (isteğe bağlı)

Kendi alan adınız varsa kapıyı `workers.dev` yerine onda yayımlayabilirsiniz (canlıda denenmedi). İzlenen `gateway/wrangler.jsonc`'yi değil, git dışı yerel kopyanızı (§A.4) düzenleyin: `"workers_dev": false` yapın ve özel alan ekleyin:

```jsonc
"workers_dev": false,
"routes": [{ "pattern": "hukuk.ornek.com", "custom_domain": true }],
```

`MCP_RESOURCE` `https://hukuk.ornek.com/mcp` olur; `/authorize` Access uygulaması aynı alan adında (`hukuk.ornek.com/authorize`) yol bazlı kurulur (§A.7). Alan adı eklemek, `/mcp` ve `/oauth/*` için Cloudflare WAF hız sınırı kuralı tanımlamayı da mümkün kılar (kodun `ratelimits` sınırına ek olarak).

### A.12 TLS köprüsü (kvkk.gov.tr) ve köprüsüz kurulum

**Neden var.** `kvkk.gov.tr` TLS el sıkışmasında ara sertifikayı göndermez; tarayıcılar onu AIA adresinden indirip zinciri tamamlar, Workers `fetch` indirmez ve **526** alır. Çözüm ayrı bir Worker + Cloudflare Container'dır (`gateway/kaplar/tls-koprusu/`, Worker adı `ustaz-hukuk-tls-koprusu`): Container, **TLS doğrulaması açıkken** yalnız eksik halkayı sabitlenmiş bir ara sertifikayla (kayıt: `gateway/kaplar/tls-koprusu/ca/KAYNAK.md`, `THIRD-PARTY.md`) ekleyerek sayfayı getirir. Kapı köprüyü `TLS_KOPRUSU` **servis bağlamasıyla** çağırır; köprünün genel adresi yoktur (`workers_dev: false`, rota yok). Ayrıntı: `gateway/kaplar/tls-koprusu/README.md`.

**Önkoşullar (§A.1):** hesap Workers Paid planında, Docker **çalışıyor** (`docker info`). Köprü yapılandırması gerçek değer taşımaz: yerel kopya gerekmez, izlenen dosyayla deploy edilir.

**Sıra: köprü KAPIDAN ÖNCE.** Kapının `services` bağlaması hedef Worker hesapta yokken `wrangler deploy` hata verir (kuru koşu etkilenmez).

```sh
cd gateway/kaplar/tls-koprusu
npx wrangler deploy
```

```powershell
# Windows PowerShell
Set-Location gateway\kaplar\tls-koprusu
npx wrangler deploy
```

- `wrangler deploy` Container görüntüsünü Docker ile yerelde derler ve Cloudflare'in kaydına iter; ilk derleme ve itme en uzun sürendir, sonrakiler katman önbelleğini kullanır. Taban görüntü `node:22.x.y-bookworm-slim` tam sürüm etiketi ve **özetle** (digest) sabittir: Docker indirdiğini bu özete karşı doğrular (yaklaşık 80 MB, Docker Hub). Sürüm ve özet kendiliğinden güncellenmez; güvenlik yamaları için `gateway/kaplar/tls-koprusu/README.md` «Taban görüntüyü güncelleme». Yapı sırasında ara sertifikanın parmak izi denetlenir: uymazsa görüntü oluşmaz.
- İlk deploy'dan sonra **birkaç dakika bekleyin**: Cloudflare, Worker adresi yanıt verirken bile Container'ların hazırlanmakta olabileceğini ve bu sürede çağrıların hata verebileceğini belirtir (Containers «Get started»). Denetim: `npx wrangler containers list` köprü uygulamasını göstermelidir (canlıda, 2026-12-22: durumu `ready`).
- Köprü kendi başına sınanamaz (genel adresi yok); uçtan uca sınama kapıdan yapılır (§A.9 madde 5). Köprü yalnız `loop-hukuk-altyapi/` ile başlayan `User-Agent`'ı kabul eder; UA ve iletişim adresi kapıdan (`UA_ILETISIM`) gelir, köprüde ayrıca ayarlanacak değer yoktur.
- Köprü çağrı yoksa uyur (boşta 2 dk sonra) ve yalnız çalıştığı sürede faturalanır; tek örnek **tekil Durable Object adıyla** sağlanır: kod her çağrıda aynı `tekil` adlı Durable Object'e gider ve o tek Container'ı yönetir (Durable Object-yönetimli Container yapılandırması `max_instances` alanını desteklemez; `wrangler` 4.176 doğrulaması reddeder, yapılandırmada bu alan yoktur; §D.1 «Tavan dışı kalemler»). Platform günlüğü (`observability`) köprüde kapalıdır; köprünün kendi günlüğü yalnız `host`, `durum`, `bayt`, `sure_ms` yazar.

**Köprüsüz kurulum** (Docker ya da Workers Paid yok, ya da kvkk kaynağı istenmiyor; canlıda denenmedi). Yalnız **yerel kopyada** (§A.4) `services` girdisini silin:

```jsonc
"services": [{ "binding": "TLS_KOPRUSU", "service": "ustaz-hukuk-tls-koprusu" }],
```

- Kapı bu durumda deploy edilir (hedef Worker aranmaz). `egress: kap` olan kaynaklar (kvkk) **açık hata** `ayristirma/kopru_yok` verir; sessizce düz `fetch`'e düşülmez (o sitede 526 alırdı ve doğrulamasız bir yol açılmazdı). Diğer kaynaklar etkilenmez.
- §A.4'teki bağlama karşılaştırmasında **tek beklenen fark** `TLS_KOPRUSU` satırıdır.
- Günlük kanarya kvkk için `bozuk`/`erisilemedi` gösterir; bu beklenen durumdur. Bunu istemiyorsanız kvkk manifestinin `durum`'unu değiştirmek bir **politika kararıdır** (`docs/izinler/kvkk-2026-12-20.md`), bu rehberin kapsamı dışındadır.
- Sonradan köprü eklemek: köprüyü deploy edin, yerel kopyaya `services` girdisini geri yazın (izlenen dosyadan yeniden türetmek en güvenlisidir, §A.4), kapıyı yeniden deploy edin.

**Köprüyü kaldırma** (canlıda denenmedi). Worker silinince Container uygulaması **kalır**; ayrıca silinir. Önce kapıdan bağlamayı kaldırın (yerel kopyada `services` girdisini silip kapıyı yeniden deploy edin); bağımlı Worker varken `wrangler delete` reddeder.

```sh
cd gateway/kaplar/tls-koprusu
npx wrangler delete                       # köprü Worker'ı
npx wrangler containers list              # Container uygulamasının kimliğini bulun
npx wrangler containers delete <ID>       # Container ayrı silinir
```

### A.13 Eski kurulumdan geçiş: eski TR işçisi secret'larını silme

Yalnız eski (TR işçili) bir kurulumdan geliyorsanız. **Sıra:** önce yeni kapı yayında ve §A.8 doğrulaması geçmiş olmalı (yayındaki eski sürüm işçi secret'larını hâlâ okuyor olabilir); silme **en son** yapılır. Giriş notundaki VPC/Tunnel/`cloudflared`/Access temizliği de bu adıma aittir. Silme canlıda denenmedi.

```sh
cd gateway
npx wrangler secret list                  # TR_ISCI_* adlarını görürseniz silin
npx wrangler secret delete TR_ISCI_ANAHTARI
npx wrangler secret delete TR_ISCI_URL
npx wrangler secret delete TR_ISCI_ACCESS_ID
npx wrangler secret delete TR_ISCI_ACCESS_SECRET
```

PowerShell'de komutlar aynıdır. Her komut onay ister; var olmayan bir secret için hata vermesi zararsızdır. Sonunda `npx wrangler secret list` yalnız bugün gerekenleri göstermelidir (`SAHIP_EPOSTA`; geçici yayında ayrıca `GELISTIRME_API_ANAHTARI`, §A.10).

---

## B. İşletme ilkeleri

- **Hız sınırları kaynak (kova) başınadır ve bekçi Durable Object'i tarafından uygulanır.** Değerler manifestlerdedir (`sources/*.yaml`, `hiz`): Bedesten 1 istek / 3,5 sn, AYM 1 istek / sn, KVKK 1 istek / 5 sn, Reklam Kurulu (`ticaret` kovası), Rekabet Kurulu, SPK, RTÜK, Barolar Birliği, HSK, YÖK, Çalışma Bakanlığı, Uyuşmazlık Mahkemesi, AB Başkanlığı, Dışişleri arşivi, Ankara Büyükşehir, TİHEK, KGK, üç valilik, dört belediye, TBMM Kütüphanesi, AB Yayın Ofisi ve UNCITRAL (CLOUT) ayrı ayrı 1 istek / 5 sn; Adalet Bakanlığı'nın dört dairesi, BEDK, cezaevi istatistikleri ve dört mahkemenin raporları birlikte (`adalet_gm` kovası, on kaynak) 1 istek / 5 sn; İzmir açık veri ve HCCH ayrı ayrı 1 istek / 10 sn (`robots.txt` öyle istiyor), UNTC de öyle (`robots.txt` 2 sn istiyor, sayfası 3,4 MB); Resmî Gazete + mevzuat.gov.tr (`cumhurbaskanligi` kovası) 1 istek / 3 sn; eşzamanlılık 1.
  Tek çıkış kanalı Cloudflare'dir; **hızı birden çok kurulum, Worker kopyası ya da çıkış yoluyla katlamayın:** kaynaklar sınırı IP başına değil kaynak başına uygular ve bu davranış sizi (ve sonraki kurulumları) engellettirir.
- **Kaynak kapatma.** Kaynağın `sources/<kimlik>.yaml` dosyasında `durum: aktif` satırını `durum: olculecek` yapın, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` koşturun, kapıyı yeniden yayımlayın. Araç açıklamaları ve sözleşme etkin kaynakları manifestlerden okur, elle değiştirilmez. Testlerin beklediği etkin kaynak listesi tek yerdedir: `gateway/test/etkin-kaynaklar.json`, kaynağın satırını silin.
  Kapalı kaynağa istek gitmez; önbellekteki yanıtları en çok 12 saat içinde silinir. Etkin veri kaynağı hiç kalmazsa `resmi_veri` araç listesinden düşer (19 → 18). Açmak da aynı üç adımdır, ama politika kapısı onaylı izin belgesi, ölçüm raporu ve `kanarya.elle_dogrulandi` ister.
- **`resmi_veri` hukuki dayanak vermez.** Kanun ve karar olmayan resmî verileri okur (uluslararası belge, istatistik, meclis kararı, faaliyet raporu, yayın, veri kümesi); her yanıt bunu yazar. Kaynakları `veri` bölümü olan manifestlerdir. Metni kapalı kaynakta (`genel_adaptor.metin: "yok"`) belge hiç istenmez, künye ve resmî bağlantı verilir.
- **Bedesten'de içtihat araması ile karar metni ortak bir jeton kovasından da harcar** (`hiz.jeton`). Kovada en çok 5 jeton birikir, 22 sn'de bir jeton dolar: sürekli kullanımda **bütün kullanıcılar için toplam dakikada ≈ 3 istek**. Mevzuat istekleri bu kovaya girmez.
  45 sn içinde başlayamayacak istek sıraya alınmaz, hemen `hiz_siniri` döner; sırada 45 sn'yi dolduran istek de geri çevrilir. Notunda `jeton_yok` yazar ve yaklaşık 45 sn sonra yeniden denenmesini söyler (§A.8). Kaynağın sınırı ölçümle bulundu: `docs/olcum/2026-12-22-bedesten-hiz-ve-kapsam.md`.
- **TLS doğrulaması hiçbir yerde kapatılmaz.** Workers `fetch`'inde doğrulama kapatılamaz ve hiçbir kod yoluna doğrulama kapatan ayar eklenmez.
- **CAPTCHA ve WAF aşılmaz.** İşaret görülürse istek durur, sonuç `insan_dogrulamasi` olur ve kovanın devresi açılır (≥ 120 sn; `baglanti_kesildi`'de ≥ 30 dk). Devre kesiciyi atlatmaya, bekleme sürelerini kısaltmaya ya da farklı UA/IP ile yeniden denemeye çalışmayın.
- **`cumhurbaskanligi` kovası bağlantıyı sıfırlıyorsa** (Resmî Gazete ve mevzuat.gov.tr aynı çıkışı birlikte kesebilir) **en az 24 saat bekleyin**, sonra tek bir istekle yeniden deneyin. Bu sürede o kaynaklar devre açık kalır.
- **Süre ve gövde sınırları.** Bir adaptör çağrısı (kova beklemesi, kaynak istekleri ve yerel işleme dahil) en çok 45 sn sürer; tek kaynak isteği 20 sn ile sınırlıdır. Aşılırsa çağrı `zaman_asimi` / `islem_suresi` olur.
  Kaynak yanıtlarından en çok 20 MiB okunur (`ayristirma` / `govde_cok_buyuk`; devre açılmaz).
- **Günlüklere sorgu metni, istek gövdesi, URL sorgu dizgisi, başlıklar ve kişi adı girmez.** Kapı çağrı başına yalnız `{zaman, kova, kaynak, islem, olay, durum, sebep?, sure_ms}` gibi sabit alanlar yazar.
- **Workers günlükleri (observability) kapalıdır: bilinçli karar.** `gateway/wrangler.jsonc` bir `observability` bloğu taşımaz (kapı Workers Logs'u açmaz); TLS köprüsünde `observability.enabled: false` yazılıdır. Gerekçe: kalıcı günlük platformu, kapının kendi sabit alanlı satırlarının yanında kütüphane/SDK günlüklerini ve istek adreslerini de saklayabilir; bunlar denetlenemez ve sorgu terimleri taşıyabilir (kapının kendi satırları ise yukarıdaki gibi yalnız sabit alanlardır).
  Canlı izleme için kalıcı olmayan `npx wrangler tail` kullanılır. Panelden de Workers Logs/Traces'i **açmayın**; açıksa kapatın (*Workers & Pages → ustaz-hukuk → Observability*: menü adı sürümden sürüme değişebilir, **doğrulanmadı**; bu depo paneli göremez). Kanarya nedenleri için kalıcı günlük gerekirse bu bir **kullanıcı kararıdır** (sorgu terimi sızıntısı değerlendirilmeden açılmaz).
- **Kanarya nedeni günlüktedir (`neden`).** `kaynak_saglik` çıktısı `bozuk` kanaryanın nedenini taşımaz (sözleşme alanı değil). Neden Worker günlüğünde sabit bir kodla yazılır: kanarya cron satırı `{zaman, kova, kaynak, islem: "kanarya", olay: "kanarya_bozuk", sure_ms, neden}` ve bekçi satırı `{zaman, kova, kaynak, islem: "kanarya", olay: "kanarya_bozuk", neden}`.
  `neden` değerleri: `yanit_bicimi` (yanıt arama sonucu biçiminde değil), `esik_toplam` (kaynağın bildirdiği toplam `beklenen_en_az`'ın altında), `kayma_uyarisi` (adaptör ayrıştırma kayması uyarısı verdi), `esik_oge` (ayrıştırılıp dönen öğe sayısı `beklenen_en_az`'ın altında), `alan_kaybi` (adaptörün bildirdiği künye alanı, örneklenen kayıtların yarısından fazlasında boş; n=3'te 2, KVKK n=10'da 6: kaynak bir alanı yeniden adlandırmış olabilir).
  Bir kaynak `bozuk` görününce ilk bakılacak yer budur: `wrangler tail` / günlük araması `olay: "kanarya_bozuk"`.
  `olay: "kanarya_erisilemedi"`, `sebep: "hiz_siniri"` satırında `neden: "jeton_yok"` ya da `"kuyruk_dolu"` varsa kaynak bozuk değildir: kanarya 60 sn arayla iki kez kapının kendi sırasına takılmış, kaynağa hiç gitmemiştir. `kaynak_saglik` (`kaynak="hepsi"`) önceki ölçümü göstermeyi sürdürür; ölçüm 36 saati aşınca `kanarya_eski` uyarısı gelir.
- **Devre açılınca günlüğe tek satır düşer:** `olay: "devre_acildi"`, `sebep`, `sure_sn` (uygulanan süre) ve `kaynak_retry_after_sn` (kaynağın istediği ham süre; `null` = kaynak süre vermedi).

## C. Ölçüm aracı ve fixture kuralları

### C.1 Eksik ara sertifika (ölçüm aracı)

Bazı kaynakların sunucuları zincirde ara sertifikayı göndermez (ör. mevzuat.gov.tr için «GeoTrust TLS RSA CA G1»). **TLS doğrulaması asla kapatılmaz.** Kapı Worker'ında (`fetch`) doğrulama kapatılamaz ve bu yüzden böyle bir kaynak `tls` sebebiyle
`kaynak_erisilemedi` döner. **Kapı için çözüm TLS köprüsüdür** (§A.12; bugün yalnız kvkk, sabitlenmiş ara sertifika `gateway/kaplar/tls-koprusu/ca/` altındadır). Aşağıdaki adımlar yalnız **ölçüm aracı** içindir (`tools/olcum/probe.py`, Python): o, eksik ara sertifikayı paketlenmiş bir PEM olarak ekleyebilir (paket verisi: `adapters-tr/hukuk_tr/certs/<host>.pem`).

> **Ölçüm aracı kaynak sitelere istek atar: ev/konut IP'sinden çalıştırmayın.** Cumhurbaşkanlığı siteleri (Resmî Gazete, mevzuat.gov.tr) ev IP'sini kesti; canlı ölçümler Cloudflare çıkışından (ölçüm Worker'ı, `gateway/wrangler.olcum.jsonc`) yapılır ve `docs/olcum/2026-12-21-politika-runbook.md` bu kuralı değişmez sayar. `probe.py`'yi yalnız istek atmayan planı görmek için `--kuru` ile çalıştırın. Ölçüm Worker'ı (`hukuk-olcum`, `wrangler.olcum.jsonc`) yalnız `wrangler dev --remote` oturumunda çalışır ve **deploy edilmez**. `tools/arsiv-olcum` (bir kez çalıştırılmış; kendi geçici Worker'ını ve `arsiv-olcum*` kaynaklarını kurup silen araç) ile `tools/olcum` kurulum için **gerekli değildir**; bunları kurulumun parçası olarak çalıştırmayın ya da deploy etmeyin.

Ölçüm aracı için adımlar:

1. Zinciri inceleyin ve eksik ara sertifikayı belirleyin:

   ```sh
   openssl s_client -showcerts -connect <host>:443 -servername <host> </dev/null
   ```

2. Ara sertifikayı **CA'nın resmî deposundan** indirin ve parmak izini (SHA-256) CA'nın yayımladığıyla karşılaştırın:

   ```sh
   openssl x509 -in ara.pem -noout -fingerprint -sha256
   ```

3. PEM'i `adapters-tr/hukuk_tr/certs/<host>.pem` olarak kaydedin (**yalnız sertifika**; özel anahtar asla). Nedenini (hangi host, hangi tarih, hangi CA, parmak izi) commit iletisine yazın.
4. Ölçüm aracı `tools/olcum/probe.py` zincir sorununu `tls_dogrulama: "eksik_ara"` olarak raporlar.

Ayrıntı: `adapters-tr/hukuk_tr/certs/README.md`.

### C.2 Fixture'larda kişisel veri (PII) kuralı

Kaynaklardan alınan gerçek yanıtlar test fixture'ına dönüştürülürken:

- Fixture'lar **kırpılır**: testin ihtiyacı olan en küçük parça kalır, gövde ve listeler kısaltılır.
- Gerçek **kişi adı** görülürse `[AD SOYAD]` yazılır. TCKN, IBAN, telefon, e-posta ve açık adres de aynı biçimde yer tutucuyla değiştirilir (spec §5.7.6 madde 10).
- Ham örnekler (ölçüm çıktısı, `.ornekler/`) **asla commit edilmez**; `.ornekler/` git'te yok sayılır (örnek dizini bayrağı `probe.py` içindedir; yukarıdaki ev IP'si uyarısı geçerlidir). Önce temizlenip kırpılır, sonra ilgili testin fixture'ı olarak (`gateway/test/kaynak/` altında) konur.
- Günlüklere, hata iletilerine ve test çıktılarına sorgu metni ya da kişi adı sızmamalıdır.
- Testler hiçbir canlı siteye çıkmaz: kaynak yanıtları fixture'lardan ve sahte `fetch`'ten gelir.

---

## D. Arşiv kaynakları (Aşama 2 / Alt proje 1)

Arşiv temeli (`gateway/src/arsiv/`) kapıya ikinci bir arama kolu ekler. İzlenen `gateway/wrangler.jsonc` bu kaynaklara **bağlıdır**; kaynaklar hesabınıza bu depodan kendiliğinden gelmez ve **kapıyı deploy etmeden ÖNCE açılmış olmalıdır** («Kurulum sırası» 4–7. adımlar): hesapta olmayan bir D1, kuyruk ya da R2 kovası canlı deploy'u düşürür (§A.6).
İçe aktarma ve sayım Workflow'ları (`KorpusIceAktarma`, `MevzuatTohum`, `KararSayimi`) kapıda değil, **ayrı ve dışa kapalı bir içe aktarma Worker'ında** çalışır (`gateway/wrangler.ice-aktarma.jsonc`; §D.4); kapının `wrangler deploy` kuru koşusu (§A.6) bu yüzden bu sınıflara bağlı değildir. Aşağıdaki komutlar `wrangler` 4.176'nın `--help` çıktısına karşı denetlendi. §D.2 ve §D.3'ün kurulum komutları ile §D.4'ün deploy'u ve kanaryası 2026-12-22'de canlıda da çalıştırıldı.

| Bağlama (`Env`) | Kaynak | Ad |
|---|---|---|
| `ARSIV_SICAK` | D1 | `arsiv-sicak` (göçler: `gateway/migrations/arsiv_sicak/`) |
| `ARSIV_SOGUK` | D1 | `arsiv-soguk` (göçler: `gateway/migrations/arsiv_soguk/`) |
| `ARSIV_VEKTOR` | Vectorize | `arsiv-vektor` (256 boyut, kosinüs; metadata dizinleri `tur`, `mahkeme_duzeyi`, `yil`) |
| `AI` | Workers AI | AI Gateway `hukuk-arsiv` üzerinden (`AI_GATEWAY_KIMLIGI`) |
| `ARSIV_KUYRUK` | Queue | `ustaz-arsiv-ici` (ölü mektup kuyruğu `ustaz-arsiv-ici-olu`, `max_retries: 3`, `max_batch_size: 5`, `max_concurrency: 5`: 30 sn CPU sınırı ve D1/Workers AI yükü için açıkça sabit, gerekçe `wrangler.jsonc`ta). Tüketici kapı Worker'ının `queue` işleyicisidir (`src/arsiv/kuyruk.ts`); gece 03:30 İstanbul Cron'u (`30 0 * * *`) vektörü yarım kalan belgeleri (rowid imleciyle, gece en çok 1000; yalnız kuyruk boşken) bu kuyruğa yeniden atar; on dakikada bir çalışan üçüncü Cron bekleyen belge varken kuyruğu doldurur (§D.8) |
| `ARSIV_KUYRUK_OLU` | Queue (üretici) | `ustaz-arsiv-ici-olu` (`ARSIV_KUYRUK`'un ölü mektup kuyruğu). Bu bağlama YALNIZ `metrics()` ile bekleyen ileti sayısını okur (`kaynak_saglik` arşiv ögesinin `dlq` alanı, `src/arsiv/saglik.ts`); hiçbir kod buraya ileti göndermez (tip `send`i açmaz, testle korunur) ve DLQ'nun tüketicisi yoktur. Yeni kuyruk ya da ek maliyet doğurmaz: kuyruk aşağıda (adım 3) zaten oluşturulur. |
| `ARSIV_PAKET` | R2 | `loop-hukuk-arsiv` (soğuk katman: gzip metin paketleri; aylık makale künyesi deposu, §D.10; karar sayımının ürünleri, §D.4) |
| `HAM` | R2 | `loop-hukuk-ham` (**ayrı kova**: canlıdan okunan belgelerin özgün baytları; arşiv kuyruğu metni buradan okur; saklama politikası §D.7). `loop-hukuk-arsiv` ile **karıştırmayın**, ikisi de açılmalıdır |
| `TLS_KOPRUSU` | Servis bağlaması | `ustaz-hukuk-tls-koprusu` (köprü Worker'ı; §A.12) |
| `KORPUS_AKTAR`, `MEVZUAT_TOHUM`, `KARAR_SAYIMI` | Workflows | `korpus-aktar`, `mevzuat-tohum`, `karar-sayimi`: yalnız **içe aktarma Worker'ında** (`ustaz-hukuk-ice-aktarma`, `wrangler.ice-aktarma.jsonc`; deploy ile oluşur, kapıda bağlama yoktur; §D.4) |

### D.1 Harcama sınırı

Arşiv, dahil kotanın üstünde ayda **≤ 10 $** (Vectorize + D1 + R2 için **≤ 5 $**) ile sınırlıdır; beklenen tutar ≈ 0,7–1,4 $/ay (ölçüm raporu `docs/olcum/arsiv-gorev0-2026-12.md` §10). Cloudflare D1, Vectorize, R2 ve Queues için kullanımı durduran
bir sınır sunmadığından durdurma işini kod yapar: `gateway/src/arsiv/kota.ts` sayaçları (`vektor_saklanan` 290 bin, `d1_yazilan_satir` ayda 47M, `d1_okunan_satir` ayda 20 milyar, `gomme_parca_aylik` ayda 1 milyon parça, `vektor_sorgu_gunluk` günde 9.600 (31 gün × 9.600 ≤ 300 bin/ay), `r2_bayt` 12 GiB: paket + ham yazımı). Tavanlar D1'de değil kodda durur (`src/arsiv/tipler.ts`): bir sabit değişince hiçbir D1 satırını güncellemek gerekmez.
Sabitler kapıya ve içe aktarma Worker'ına (§D.4) ayrı ayrı derlenir: **biri değişince iki Worker birlikte yeniden deploy edilir.** Yalnız kapı deploy edilirse `mevzuat-tohum` eski tavanda uyur; `kaynak_saglik` yeni tavanı gösterdiğinden nedeni oradan anlaşılmaz.
`vektor_saklanan` ve `r2_bayt` saklanan miktardır ve hiç sıfırlanmaz; `d1_yazilan_satir`, `d1_okunan_satir` ve `gomme_parca_aylik` fatura günü (18, UTC), `vektor_sorgu_gunluk` UTC gece yarısı sıfırlanır. Kotanın üstünde yeni bir maliyet doğuran
değişiklik (daha büyük vektör boyutu, yeniden sıralayıcı, tavan artışı) **önce kullanıcıya sorulur**.

- **`d1_yazilan_satir`** (arşivin D1 yazımları): sayacı kapı ile toplu içe aktarma paylaşır. `korpus-aktar` 45 milyonda durur ve yeni dönemi bekler; kalan 2 milyon satır, kapının okuduğu belgeleri arşive yazmasına ve `mevzuat-tohum`a ayrılmıştır. 47 milyonda onlar da durur: dönem sonuna dek arşive yeni belge girmez, canlı yanıtlar etkilenmez. D1'in dahil kotası ayda 50 milyon satırdır; aradaki 3 milyon sayılmayan yazımlara (aşağıdaki tablo) ve ileride hesaba eklenecek projelere kalır. Bu yüzden 47 milyon daha yukarı çıkarılmaz.
- **`d1_okunan_satir`** (arşiv kolunun D1 okumaları): FTS araması gibi büyük okuma sorgularından önce tahminle ayrılır, sorgudan sonra D1'in bildirdiği gerçek `rows_read` ile düzeltilir. Dolunca arşiv kolu atlanır (`arsiv_kolu_atlandi`, alt neden `okuma_kotasi`); canlı kaynaklar etkilenmez. Tavan (20 milyar satır) D1'in dahil okuma kotasının (ayda 25 milyar satır) altındadır; kalem `kaynak_saglik` arşiv bölümünün kota listesinde görünür. Sayaç yalnız arşiv kolunun kendi sorgularını kapsar (aşağıdaki tabloya bakın).
- **`gomme_parca_aylik`** (Workers AI gömme maliyeti): vektörleme (`vektorle`) Workers AI'a göndereceği parça sayısını (ilk gömme ve içeriği değişen belgenin yeniden gömülmesi) çağrıdan önce ayırır. Dolunca gömme yapılmaz, belge `vektor_bekliyor` kalır (kelime aramasında bulunur) ve yeni dönemde gömülür; gece taraması sayaç doluyken, gün içi doldurma (§D.8) tavana 15.000 parça kala belgeleri kuyruğa atmayı bırakır. Tavan 1 milyon parçadır (tüm arşivin ≈ 3,4 katı; en kötü durumda ≈ 3,4 $, ölçüm raporu §10 fiyatıyla). **Gömme harcamasının asıl sınırı budur:** AI Gateway'in 1 $ sınırı (§D.2) ikinci kattır.
- **Dönem günü.** `KOTA_DONEM_GUNU` (18) ana depo sahibinin abonelik fatura gününe göre sabitlenmiştir; Cloudflare aylık dahil kullanımı abonelik yenileme gününe göre sıfırladığını belirtir. **Kendi hesabınızın yenileme günü 18 değilse** `src/arsiv/tipler.ts` içindeki sabiti (ve onu sabitleyen testi) kendi gününüze göre güncelleyin; hizalanmazsa bir fatura döneminde iki sayaç dönemi görülebilir ve D1'in dahil kotası aşılabilir.

#### Tavan dışı kalemler (kodla sınırlanmayanlar)

«≤ 10 $» ve «≤ 5 $» ifadeleri **yalnız kod tavanlı kalemleri** kapsar (D1 depolama/yazma ve arşiv okuması, Vectorize, R2 bayt). Aşağıdakiler kod tavanının **dışındadır**; dahil kota aşılırsa **fatura edilir** ve yalnız izlenerek (panel, uyarılar) denetlenir. Fiyatlar Cloudflare fiyat sayfalarından 2026-12-21'de okundu; değişebilir, güncel değeri panelden doğrulayın.

| Kalem | Neden kodla sınırlı değil | Dahil kota → aşım (Workers Paid) | Nereden izlenir |
|---|---|---|---|
| **D1 okunan satır** (arşiv sayacının kapsamadığı okumalar) | `d1_okunan_satir` yalnız arşiv kolunun büyük okuma sorgularını sayar; yönetici sorguları (`wrangler d1 execute`, göçler, panel sorguları) sayılmaz ve **faturalanır** | ayda 25 milyar satır → 0,001 $/milyon satır | D1 paneli *Metrics → Row Metrics*; `meta.rows_read` |
| **D1 yazılan satır** (arşiv sayacının kapsamadığı yazımlar) | `d1_yazilan_satir` belge ve künye yazımlarını (ve gece takibinin durum satırlarını) sayar. Kota sayaçlarının kendi güncellemeleri (metinli arama başına 3 satır, künye süzgeci de varsa 5; `kunye_dogrula`da karar atfı başına 2) ile kuyruk, içe aktarma ve vektör durumu satırları sayılmaz; trafikle büyür, kodda üst sınırı yoktur. Günde 9.600 metinli aramayla en kötü ay ≈ 2,98 milyon satır: aramalar 0,89 + dönem sınırını aşan satır grubu 0,56 + kapının 2 milyonluk payı yalnız tek parçalı belgelere giderse 1,43 + toplu yükleme ve vektörleme 0,10 | ayda 50 milyon satır (sayılanlarla birlikte) → 1 $/milyon satır | D1 paneli *Metrics → Row Metrics* ile `kaynak_saglik`taki `d1_yazilan_satir` arasındaki fark |
| **R2 işlemleri** (Class A/B) | `r2_bayt` yalnız bayt sayar, işlem sayısını değil (ham yazma: `head` + `put`; paket okuma; içe aktarma) | ayda 1 milyon Class A + 10 milyon Class B → 4,50 $/milyon ve 0,36 $/milyon | R2 paneli |
| **Queues işlemleri** | ileti sayısı sınırlanmaz (yalnız yeniden deneme ≤ 3, parti 5, eşzamanlılık 3) | ayda 1 milyon işlem → 0,40 $/milyon; ileti başına ≈ 3 işlem (yazma, okuma, silme) | Queues paneli; `kaynak_saglik` `dlq` |
| **Workers AI (gömme)** | kod dolar tutarını değil gömülen **parça sayısını** sınırlar (`gomme_parca_aylik`, ayda 1 milyon; ayrıca vektör stok tavanı). Panelde AI Gateway'in 1 $ / 30 gün sınırı da vardır, ama standart faturalanan Workers AI çağrılarını saydığı **doğrulanmadı** (§D.2): tutar panelden izlenir | günde 10 000 nöron → 0,011 $/1000 nöron | Workers AI paneli |
| **TLS köprüsü Container süresi** | süre çağrı kadardır; tek örnek tekil Durable Object adıyla sağlanır (`tekil`; yapılandırmada örnek sayısı alanı yoktur) ve yalnız örnek sayısını sınırlar, süreyi değil (boşta 2 dk sonra uyur) | ayda 25 GiB-saat bellek, 375 vCPU-dk, 200 GB-saat disk → 0,0000025 $/GiB-sn, 0,000020 $/vCPU-sn, 0,00000007 $/GB-sn | Containers/Workers paneli |
| **Workers / Durable Objects / KV / Workflows kullanımı** | kod sınırı yok (içe aktarma Workflow'ları tek seferlik) | Workers: ayda 10 milyon istek; KV: 10 milyon okuma, 1 milyon yazma; Workflows: 500 bin adım (adım faturası en erken 2026-08-10'dan itibaren) | Workers paneli |
| **Workers Paid taban ücreti** | sabit abonelik | 5 $/ay | Faturalama |

R2 Standard depolama fiyatı 2027-01-01'den itibaren 0,0185 $/GB-ay'dır (mevcut aboneliklerde 2027-03-15'ten; Cloudflare R2 fiyat sayfası); 12 GiB tavanda aylık etki kuruş düzeyindedir.
**Panel koruması (kod değil; spec §8.1).** Ana depo sahibinin hesabında Workers ve Durable Objects için `usage_block` 5 $ ile e-posta uyarıları (3 $ ve 2 $), hesap bütçe uyarıları 3 $ ve 10 $ kuruludur; bu rehber paneli göremez ve **doğrulayamaz**. Kendi hesabınızda aynı uyarıları siz kurun (*Billing → Budget alerts*; menü adı sürümden sürüme değişebilir, doğrulanmadı) ve ilk haftalarda D1 okuma, R2 işlem ve Container kullanımını panelden izleyin.

### D.2 Kaynakları açma (yer tutuculu komutlar)

**Sıra:** 1–4. adımlar «Kurulum sırası»nın 4. adımıdır; ardından §D.3 (yerel kopya + göçler), sonra AI Gateway (aşağıda), sonra §A.12 (köprü). **Hiçbir `create` komutuna `--update-config` ya da `--binding` eklemeyin** (izlenen `wrangler.jsonc`'ye kimlik yazar); wrangler «yapılandırmaya ekleyeyim mi?» diye sorarsa **hayır** deyin.

```sh
cd gateway

# 1) D1: iki veritabanı. Çıktıdaki database_id'yi git dışı wrangler.yerel.jsonc'ye yazın (D.3). `--update-config` KULLANMAYIN: izlenen wrangler.jsonc'ye kimlik yazar.
npx wrangler d1 create arsiv-sicak
npx wrangler d1 create arsiv-soguk

# 2) Vectorize: boyut src/arsiv/tipler.ts VEKTOR_BOYUTU ile aynı olmalıdır. Metadata dizinleri vektör yazılmadan ÖNCE açılır
#    (Cloudflare belgesi: dizin açılmadan önce yazılan vektörler dizine girmez, yeniden yazılmaları gerekir). Tür bildirimleri vektörü yazan kodla (Görev 5) aynı olmalıdır.
npx wrangler vectorize create arsiv-vektor --dimensions=256 --metric=cosine
npx wrangler vectorize create-metadata-index arsiv-vektor --propertyName=tur --type=string
npx wrangler vectorize create-metadata-index arsiv-vektor --propertyName=mahkeme_duzeyi --type=string
npx wrangler vectorize create-metadata-index arsiv-vektor --propertyName=yil --type=number

# 3) Kuyruk ve ölü mektup kuyruğu (DLQ bağı wrangler.jsonc'deki `consumers` girdisindedir)
npx wrangler queues create ustaz-arsiv-ici
npx wrangler queues create ustaz-arsiv-ici-olu

# 4) İki R2 kovası: soğuk metin paketleri VE ham belge arşivi (ikisi de gerekli; farklı bağlamalar)
npx wrangler r2 bucket create loop-hukuk-arsiv
npx wrangler r2 bucket create loop-hukuk-ham
```

Aynı komutlar PowerShell'de de aynıdır (`# …` açıklamalarını atlayın).

**Vectorize metadata dizinleri vektörden ÖNCE.** Dizin ilk vektör yazılmadan açılmazsa o vektörler dizine girmez ve süzgeçli (`tur`, `mahkeme_duzeyi`, `yil`) aramalar onları bulmaz; sonradan açmak vektörlerin yeniden yazılmasını gerektirir. Kapı deploy edilip belge okunmaya başlayana (ya da içe aktarma çalışana) kadar hiçbir vektör yazılmaz: dizinleri **kapıdan önce** açın ve denetleyin. `create-metadata-index` işi yalnız **sıraya alır**: hemen ardından koşan `list-metadata-index` boş dönebilir (2026-12-22'de öyle oldu, birkaç dakika sonra üçü de listedeydi). Üçünü de listede görmeden kapıyı yayımlamayın.

**Kaynakları denetleyin** (her komut hesabınızdaki kaynakları listeler; hepsi görünmeden §D.3'e geçmeyin):

```sh
npx wrangler d1 list                                        # arsiv-sicak, arsiv-soguk (database_id'leri buradan da okunur)
npx wrangler vectorize list                                 # arsiv-vektor (256, cosine)
npx wrangler vectorize list-metadata-index arsiv-vektor     # tur (string), mahkeme_duzeyi (string), yil (number)
npx wrangler queues list                                    # ustaz-arsiv-ici, ustaz-arsiv-ici-olu
npx wrangler r2 bucket list                                 # loop-hukuk-arsiv VE loop-hukuk-ham
```

**Ölü mektup kuyruğu (DLQ) kurulum notu.** `ustaz-arsiv-ici-olu` (adım 3) iki ayrı yerden bağlanır; ikisi de `wrangler.jsonc`'dedir ve ek komut gerektirmez: tüketicinin `dead_letter_queue` girdisi (ileti 3 yeniden denemeden sonra buraya düşer) ve yukarıdaki tabloda `ARSIV_KUYRUK_OLU` üretici bağlaması (yalnız sayım). İki şeye dikkat edin:
(1) DLQ'ya düşen iletiler kuyruğun saklama süresi dolunca silinir (Workers Paid'de varsayılan 4 gündür, 14 güne kadar ayarlanabilir: Cloudflare Queues fiyat sayfası, 2026-12-21'de okundu; yine de panelden kontrol edin). `kaynak_saglik` `arsiv.dlq: 0` bu yüzden "geçmişte hiç hata olmadı" demek değildir; kalıcı iz, kapının her son başarısız teslimatta yazdığı `arsiv_kuyruk_olu_mektup` günlük olayıdır (kimlik ve deneme sayısı; metin yok).
(2) `metrics()` çağrısı canlıda çalışıyor (2026-12-22: `dlq: 0` okundu). Çağrı düşerse ya da bağlama yoksa araç `dlq: null` ve `dlq_sayisi_okunamadi: <sebep>` notu verir; uydurma 0 yazmaz.

**AI Gateway (panel).** Cloudflare panelinde *AI → AI Gateway → Create gateway* ile `hukuk-arsiv` adlı bir gateway oluşturun ve **1 $ harcama sınırı** koyun (kullanıcı kararı, spec §8.1). Gateway kimliği `wrangler.jsonc` `vars.AI_GATEWAY_KIMLIGI`'dir (sır değildir). Kimlik boşsa ya da gateway yoksa gömme çağrısı hiç yapılmaz (kapalı başarısız).
Gateway'i **kapıyı deploy etmeden önce** kurun: gömme, ilk belge arşive alındığında başlar. `wrangler` 4.176'da bunun için komut yoktur. Ayarlar, panelde 2026-12-22'de görüldüğü adlarıyla (sonradan değişebilir):

| Ayar | Değer | Not |
|---|---|---|
| *Log requests and responses* | kapalı | varsayılanı **açıktır** |
| *Cache responses*, *Rate limit requests*, *Retry requests* | kapalı | varsayılan |
| *Spend limits* | açık; tek kural: 1 $, 30 gün, *Sliding* | varsayılanı kapalıdır |
| *Workers AI Billing* | *Standard billing* | varsayılan |
| *Settings → Multi-provider routing* | kapalı | varsayılanı **açıktır**. Panelin açıklamasına göre açıkken istek, modeli sunan **herhangi bir sağlayıcıya** gidebilir; gömme isteği belge parçası ve sorgu metni taşır, bu metin Cloudflare dışına çıkmamalıdır |
| *Settings → Unified Billing for third-party providers* | kapalı | varsayılanı **açıktır**. Kapalıyken Cloudflare hesabına üçüncü taraf sağlayıcı harcaması yazılmaz |

Son iki ayar oluşturma formunda yoktur: gateway açıldıktan sonra *Settings* sayfasında değiştirilir ve *Save* ile kaydedilir. Sayfayı yeniden yükleyip denetleyin. *Authenticated gateway* satırında açma-kapama anahtarı görünmez: panelin açıklamasına göre HTTP istekleri jeton ister, Worker bağlamasından gelen istek kendiliğinden doğrulanır.

**Panel sınırı ikinci kattır.** Cloudflare *Spend limits*'i kullanımdan kaldırıyor (panelde «Deprecated in favor of Policies» yazar) ve belgesi sınırın kapsamını Unified Billing ile BYOK istekleri olarak veriyor. Standart faturalanan Workers AI çağrılarını saydığı **doğrulanmadı**: asıl sınır koddaki `gomme_parca_aylik` tavanıdır (§D.1).

**AI Gateway istek günlüğü.** Gömme çağrısının gövdesi arşive alınan belge parçalarını ve (kullanıcının) sorgu metnini taşır; maskeleme çağrıdan ÖNCE yapılır ama günlükleme yine de metni Cloudflare tarafında saklar. Bu yüzden kod her gömme isteğinde
`{ gateway: { id, collectLog: false } }` gönderir (isteğe özel günlük kapatma; `Env['AI']` `GatewayOptions.collectLog`). Panelde gateway'in *Logging* ayarını da kapalı tutmanızı öneririz; **kapalı olduğunu panelden doğrulamak sizin işinizdir** (bu depo paneli göremez).
Kod ayrıca her istekte `skipCache: true` gönderir (aynı metnin yanıtı gateway önbelleğinde saklanmasın).

**Kurulum onay listesi (panel; kodla doğrulanamaz, sizin işiniz):**

- [ ] AI Gateway `hukuk-arsiv`: *Logging* kapalı.
- [ ] AI Gateway `hukuk-arsiv`: *Cache* kapalı.
- [ ] AI Gateway `hukuk-arsiv`: harcama sınırı kuralı açık (1 $ / 30 gün).
- [ ] AI Gateway `hukuk-arsiv`: *Multi-provider routing* ve *Unified Billing for third-party providers* kapalı.

### D.3 Gerçek kimlikler yalnız git dışı yerel kopyada; D1 göçleri

`d1 create`'in yazdığı `database_id` değerlerini (ve başka hesaba özel kimlikleri) izlenen `gateway/wrangler.jsonc`'ye YAZMAYIN (`dagitim-yapilandirma.test.ts` gerçek kimlik görürse düşer). §A.4'teki `wrangler.yerel.jsonc` kopyasında ilgili girdilere ekleyin (kimlikler `npx wrangler d1 list` çıktısında da görünür):

```jsonc
"d1_databases": [
  { "binding": "ARSIV_SICAK", "database_name": "arsiv-sicak", "database_id": "<arsiv-sicak-kimligi>", "migrations_dir": "migrations/arsiv_sicak" },
  { "binding": "ARSIV_SOGUK", "database_name": "arsiv-soguk", "database_id": "<arsiv-soguk-kimligi>", "migrations_dir": "migrations/arsiv_soguk" }
]
```

Yerel kopya, izlenen dosya değiştikçe yeniden oluşturulur (§A.4): arşiv bağlamaları da bu yüzden kopyada yeniden yazılmalıdır.

**Göçler.** Kimlikler kopyaya yazıldıktan sonra (göç komutu `migrations_dir`'i ve `database_id`'yi kopyadan okur) iki veritabanına göçleri uygulayın. Bu, «Kurulum sırası»nın 6. adımıdır ve kapı deploy'undan önce yapılır:

```sh
cd gateway
npx wrangler d1 migrations apply arsiv-sicak --remote -c wrangler.yerel.jsonc
npx wrangler d1 migrations apply arsiv-soguk --remote -c wrangler.yerel.jsonc
```

Komut bekleyen göçleri listeler ve onay ister (etkileşimsiz ortamda onay atlanır, yedek yine alınır); göç hata verirse o göç geri alınır, öncekiler uygulanmış kalır. `--remote` **zorunludur** (yoksa yerel bir kopyaya uygulanır).

### D.4 İçe aktarma Worker'ı ve Workflow'ları

`KorpusIceAktarma` (Hugging Face korpusu → soğuk katman, AYM sıcak kopyası), `MevzuatTohum` (açık lisanslı mevzuat → sıcak katman) ve `KararSayimi` (soğuk arşivin karar sayımı; aşağıda) ayrı bir Worker'dadır: `gateway/wrangler.ice-aktarma.jsonc` (ad `ustaz-hukuk-ice-aktarma`, giriş `src/ice-aktarma-giris.ts`).
Sebep: Workflow adımları 5 dk CPU ve çok sayıda alt istek ister; `limits` Worker'ın **tüm** çağrılarına uygulandığından kapıya konsaydı kimlik doğrulamalı MCP yüzeyi de açılırdı. Kapıda `limits` ve Workflow bağlaması yoktur (`dagitim-yapilandirma.test.ts` denetler);
kapı paketi hyparquet/fzstd ve içe aktarma modüllerini taşımaz. İçe aktarma Worker'ının genel yüzeyi sıfırdır: `workers_dev: false`, rota/tetikleyici/Durable Object yok, `fetch` yalnız 404 döner. İş bitince silinebilir.

**İsteğe bağlıdır ve sırada sonuncudur** («Kurulum sırası» 15. adım): kapı çalışıp §A.8 doğrulaması geçtikten, kaynaklar (§D.2) ve göçler (§D.3) hazır olduktan **sonra** kurulur. İçe aktarma olmadan arşiv boş başlar ve yalnızca canlıdan okunan belgelerle (read-through) dolar; Hugging Face'ten veri çekmek (`UA_ILETISIM` verilmişse) yalnız bu Worker'dandır. **Veri dağıtılmaz:** her kurulum kendi arşivini kendisi çeker.

- **Bağlamalar:** yalnız `ARSIV_SICAK`, `ARSIV_SOGUK` (D1), `ARSIV_PAKET` (R2) ve `UA_ILETISIM` (Hugging Face isteklerinin User-Agent iletişim adresi; boşken HF'ye hiç istek çıkmaz). Gömme/vektör bağlaması yoktur: içe aktarma vektör yazmaz.
  D1 ve R2 adları kapıdakilerle aynıdır (aynı veritabanları ve kova).
- **Sınırlar:** `limits: { cpu_ms: 300000, subrequests: 1000000 }` bilerek geniştir. `cpu_ms`'i düşürmeyin: canlı yüklemede bazı adımlar bu sınıra da ulaştı (aşağıda «Yükleme sırası»).
- **Yerel kopya:** gerçek `database_id`'ler izlenen dosyaya yazılmaz (§D.3). `cd gateway; cp wrangler.ice-aktarma.jsonc wrangler.yerel-ice-aktarma.jsonc` (PowerShell: `Copy-Item`); kopyada iki D1 girdisine `database_id` ve `vars.UA_ILETISIM` değerini (§A.3) yazın.
  `gateway/wrangler.yerel*.jsonc` `.gitignore`'dadır.

```sh
cd gateway

# Kuru koşu (hesaba dokunmaz; izlenen dosyayla da çalışır; "Your Worker has access to the following bindings" altında üç Workflow, iki D1, bir R2 görünür):
npx wrangler deploy --dry-run -c wrangler.ice-aktarma.jsonc

# Deploy (kaynaklar §D.2 ile açılmış, göçler §D.3 ile uygulanmış olmalıdır):
npx wrangler deploy -c wrangler.yerel-ice-aktarma.jsonc
```

Canlıda (2026-12-23, `9b1a1b6a`): paket 1.150 KiB, gzip ile 218 KiB, başlangıç süresi 66 ms (ilk yayında, 2026-12-22, gzip ile 202 KiB ve 105 ms); o gün iki Workflow vardı. Bugünkü deploy çıktısında üç Workflow görünmelidir: `korpus-aktar`, `mevzuat-tohum`, `karar-sayimi`.

**Workflow'ları başlatma.** Bir kota sabiti değiştiyse önce bu Worker'ı da yeniden deploy edin (§D.1). Kapıdan tetiklenmezler; `wrangler workflows trigger` kullanılır (CLI `wrangler workflows trigger --help`: `<name> [params]` ve `--id`; `--local` yerel oturum içindir, canlıda vermeyin). **Örneği her zaman SABİT kimlikle başlatın**:
`--id korpus-<commit ilk 8>-<n>` (örn. `korpus-e9062174-1`; `mevzuat-<commit ilk 8>-<n>` benzeri). Kod karşılığı `env.KORPUS_AKTAR.create({ id: "korpus-<commit ilk 8>-<n>", params })`dır; sabit kimlik, aynı anda ikinci örneğin başlamasını reddeder
(sonuç iki örnekte de doğru kalır ama iş ve kota iki kez harcanır). Kimlikler Workflow başına tekildir (aynı kimlik ikinci kez kullanılamaz): yeniden başlatırken `<n>`'i artırın.

```sh
# Korpus: tek dosya (kanarya); dosya yolları data/<kaynak>/… (src/arsiv/ice-aktarma/korpus.ts)
npx wrangler workflows trigger korpus-aktar '{"dosyalar":["data/aym_norm/train-00000-of-00001.parquet"]}' --id korpus-e9062174-1 -c wrangler.yerel-ice-aktarma.jsonc

# Mevzuat tohumu: yük verilmezse yalnız Deniz1923 (CC0). mvdelibas ancak commit ve dosya listesi sabitlenip lisansı doğrulandıktan sonra açılır (src/arsiv/ice-aktarma/mevzuat-tohum.ts).
npx wrangler workflows trigger mevzuat-tohum '{}' --id mevzuat-2dc6169a-1 -c wrangler.yerel-ice-aktarma.jsonc

# Karar sayımı: başlatma, izleme ve durdurma komutları aşağıda («Karar sayımı»).

# İzleme ve denetim (öbür Workflow'larda yalnız ad değişir):
npx wrangler workflows instances list korpus-aktar -c wrangler.yerel-ice-aktarma.jsonc
npx wrangler workflows instances describe korpus-aktar <kimlik> -c wrangler.yerel-ice-aktarma.jsonc
```

PowerShell 5.1'de yerel bir komuta verilen JSON'un çift tırnakları yutulabilir: içteki çift tırnakları `\"` ile kaçırın (örn. `'{\"dosyalar\":[\"data/aym_norm/train-00000-of-00001.parquet\"]}'`). Canlıda üç Workflow da çalıştırıldı; `korpus-aktar` Git Bash'ten, `mevzuat-tohum` yük verilmeden başlatıldı. PowerShell kaçışı canlıda denenmedi.

**Yükleme sırası.** Canlıda 22 Aralık 2026'da 1. ve 2. adım bitti; 3. adım kota dönemini bekliyor. Bugün yüklü olanlar: `docs/yayin-notlari.md` §3.

1. **Kanarya:** yukarıdaki tek dosya (26,7 MB, 5.563 AYM norm denetimi kararı). Canlıda (2026-12-22) 20 dakika sürdü; hata ve atlanan karar olmadı. R2'ye 20 paket (≈ 41 MB) yazıldı, D1 yazma sayacı ≈ 171 bin satıra çıktı.
2. **Ölçüm dosyası:** `data/yargitay/train-00001-of-00017.parquet` (111.016 satırlık grup ve 113 MB açılmış grup içerir). Canlıda 11 dakikada bitti: 959.811 karar.
3. **Kalan dosyalar:** boş yükle (`'{}'`) başlatın: 30 dosyanın tamamı işlenir, biten satır grupları atlanır.
   - **Sıra kodda sabittir:** AYM, Danıştay, emsal (istinaf ve ilk derece), Yargıtay. `dosyalar` yalnız hangi dosyaların işleneceğini seçer, sırayı değiştirmez. Yargıtay'ı emsalden önce yüklemek için emsal dosyalarını yüke koymayın; Yargıtay bitince onları ayrı bir iş akışıyla başlatın. Canlıda emsal böyle ayrıldı ve henüz başlatılmadı.
   - **Kota:** tam yükleme ≈ 55 milyon D1 satırı yazar, toplu yükleme ise bir dönemde 45 milyonda durur (§D.1). İş akışı `beklemede:kota` durumunda bekler ve ayın 18'inde (UTC) kendiliğinden sürer. Canlıda bu sınıra ≈ 3,5 saatte gelindi; iş akışı 18 Ocak 2027'yi bekliyor.
   - **Maliyet:** `docs/olcum/arsiv-gorev0-2026-12.md` §10.
4. **Olağan hata:** iş akışında «Worker exceeded CPU time limit» görülebilir. Adım kendiliğinden yeniden denenir ve biten satır grupları atlanır; canlı yüklemede görüldü, elle işlem gerekmedi.

**Mevzuat tohumu** korpusu beklemez: D1 yazma kotasının kapıya ayrılan payını kullanır (§D.1), korpus yeni dönemi beklerken de çalışır. Canlıda (2026-12-23) `mevzuat-2dc6169a-1` kimliğiyle, yük verilmeden başlatıldı ve 6 dakikada bitti; D1 yazma sayacı 94.498 satır arttı. Ne yazdığı: `docs/yayin-notlari.md` §3.

mvdelibas'ın tam içe aktarması D1 depolama tavanını aşabilir (≈1,3–2,2 GB ek tahmini): açmadan önce maliyet kullanıcıya sorulur (§D.1).

**Karar sayımı (`karar-sayimi`).** Soğuk arşivin bütün kararlarını bir kez okur, hangi maddenin hangi sonuçla geçtiğini sayar. Arşive dokunmaz: D1'e yalnız kota sayaçlarını, R2'ye (`loop-hukuk-arsiv`) `sayim/tam/<sürüm>/` altını ve `sayim/guncel.json` işaretini yazar. Üç işi vardır:

| Yük | Ne yapar |
|---|---|
| `{"is":"say","surum":"2027-01"}` | Sayar, birleştirir, denetler, `ozet.json`u yazar. Hiçbir yanıtı değiştirmez. `taban`: bitmiş sürümün üstüne yalnız yeni kararları ekler. `bas` ve `son` (künye satırı) yalnız kanaryada verilir |
| `{"is":"yayimla","surum":"2027-01"}` | Kapının okuyacağı sürümü seçer; `null` yayından kaldırır. Kapıda en geç 10 dakikada görünür |
| `{"is":"temizle","surum":"2027-01","kapsam":"ara"}` | `ara`: birleşmiş sürümün ara parçalarını siler. `surum`: bütün sürümü siler; sürüm yayındaysa ya da yayın işareti son bir saatte değiştiyse reddeder |

**Bugün (26 Aralık 2026):** tam sayım koşmadı. Kapının sayımı okuyan kodu canlıdadır (`edbe3a71`); içe aktarma Worker'ı ise hâlâ küçük denemenin sürümündedir (`667a6a24`), sayımdan önce yeni kodla yayımlanır. Deneme yapıldı (97.291 karar, 10 dakika; `docs/olcum/2026-12-24-karar-sayimi-denemesi.md`). Hesap: 10–13 saat, ≈ 1.090 sayım adımı (emsal de yüklüyse ≈ 1.370), 1 $'ın altında.

Üç sıra kuralı:

- **Yükleme bitmeden bu Worker'a yeni kod dağıtılmaz.** Bekleyen `korpus-e9062174-4` eski sürümle uyanmalıdır.
- **Sayım sürerken de dağıtılmaz:** kalan adımlar yeni kodla koşar. İş yalnız `SAYIM_SURUMU` ya da `BICIM_SURUMU` değiştiyse kendiliğinden durur.
- **`SAYIM_SURUMU` artarsa kapı en son dağıtılır:** önce bu Worker, sonra yeni sayım ve `yayimla`, ancak ondan sonra kapı. Yeni sürüm sayısını bekleyen kapı eski sayımı okumaz, `dagilim` yayına kadar hata verirdi. Eski kapı da yeni sayımı okumaz: `yayimla` ile kapının dağıtımı art arda yapılır.

**A. Yüklemenin bittiğini doğrulayın**

1. `npx wrangler workflows instances describe korpus-aktar korpus-e9062174-4 -c wrangler.yerel-ice-aktarma.jsonc` → tamamlandı.
2. **R2 tavanı kararı çıkmadan emsal başlatılmaz.** Sayaç 9,08 GB'dır; kalan Yargıtay ≈ 2,40 GB, sayım 0,83 GB ister (toplam ≈ 12,31), emsal ≈ 2,95 GB daha ister. Tavan 12,88 GB'dır: emsal sığmaz. Tavanda yarıda kalan yükleme `durdu:r2_bayt` olarak kalır ve ondan sonraki **her** sayımı durdurur. Yargıtay ve emsal sayıları tahmindir; sayacı okuyun:

   ```sh
   npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'"
   ```

3. Kaynak başına künye sayısını okuyup yazın; S1'in ölçüsüdür. Her kaynak ayrı sorgudur (`yargitay`, `danistay`, `emsal`, `aym_norm`, `aym_bb`):

   ```sh
   npx wrangler d1 execute arsiv-soguk --remote -c wrangler.yerel.jsonc --command "SELECT COUNT(*) FROM kunye INDEXED BY kunye_tarih WHERE source = 'yargitay'"
   ```

4. **Arşivin sınır günü kayıtlarını silin.** `karsi_tez_tara`, her mahkemenin arşivinin hangi güne kadar dolu olduğunu `KUNYE_KV`de tutar; yükleme bu günü değiştirir. Silinmezse kayıt ilk soruda ya da o gece yenilenir, ama o ilk soru eski güne göre aranır:

   ```sh
   npx wrangler kv key delete "s1:yargitay" --binding KUNYE_KV --remote -c wrangler.yerel.jsonc
   npx wrangler kv key delete "s1:danistay" --binding KUNYE_KV --remote -c wrangler.yerel.jsonc
   ```

   `--remote` yazılmazsa komut yalnız yereldeki kopyayı siler. Silme hemen görünmez: KV eski kaydı 60 saniye kadar, çalışan kapı belleğindeki günü en çok bir saat daha kullanabilir.

**B. Dağıtın ve kanarya koşun**

1. `npx wrangler workflows instances list korpus-aktar -c wrangler.yerel-ice-aktarma.jsonc` ve aynısı `mevzuat-tohum` için: süren örnek olmamalıdır. Sonra dağıtın.
2. **K-1, eski kodla karşılaştırma.** Karşılaştırılan deneme `kanarya-1`dir (R2 `sayim/deneme-kanarya-1/`, 5.084 karar); öbür deneme (`deneme-100bin-1`) burada kullanılmaz. Deneme üç ayrı aralık saymıştı, `say` ise kesintisiz tek aralık sayar. Bu yüzden her aralık **ayrı kısmi sürümle** sayılır, dağılımları betik toplar. Planın ilk ve son satırını tek yüke yazmayın: aradaki milyonlarca kararı da sayardı.

   Denemenin ürünlerini indirin ve yükleri yazdırın (komutlar `gateway/` içinde, Git Bash'te; `<dizin>` depo dışında boş bir klasördür):

   ```sh
   mkdir -p <dizin>/deneme
   for ad in plan.json dagilim.json.gz genel.json.gz liste.json.gz; do
     npx wrangler r2 object get loop-hukuk-arsiv/sayim/deneme-kanarya-1/$ad --remote --file <dizin>/deneme/$ad
   done
   node ../tools/sayim-kanarya/karsilastir.mjs yuk <dizin>/deneme
   ```

   Beklenen üç yük aşağıdadır. Sınırlar, `plan.json`daki dilimlerin ilk ve son satırıdır; buradaki sayılar denemenin özetinden hesaplandı. Betiğin yazdığı farklıysa **betiğinki geçerlidir**.

   | Yük | Örnek kimliği (`--id`) | Künye satırı |
   |---|---|---:|
   | `{"is":"say","surum":"2027-01-kanarya-1a","bas":1,"son":2107}` | `2027-01-kanarya-1a` | 2.107 |
   | `{"is":"say","surum":"2027-01-kanarya-1b","bas":1100291,"son":1101022}` | `2027-01-kanarya-1b` | 732 |
   | `{"is":"say","surum":"2027-01-kanarya-1c","bas":3001777,"son":3004021}` | `2027-01-kanarya-1c` | 2.245 |

   Üçü de bitince sürümleri indirin (≈ 390 küçük dosya) ve karşılaştırın:

   ```sh
   for s in 1a 1b 1c; do
     d=<dizin>/2027-01-kanarya-$s; mkdir -p $d/kova
     for ad in ozet.json genel.json.gz $(for k in $(seq -w 0 63); do echo kova/$k.bin kova/$k.json.gz; done); do
       npx wrangler r2 object get loop-hukuk-arsiv/sayim/tam/2027-01-kanarya-$s/$ad --remote --file $d/$ad
     done
   done
   node ../tools/sayim-kanarya/karsilastir.mjs karsilastir <dizin>
   ```

   Son satır `TUTUYOR` olmalıdır (çıkış kodu 0; 1: fark var, 2: dosya eksik). **Satır satır aynılık beklenmez:** denemeden sonra atıf kuralları değişti, on üç kanunun atfı artık okunuyor. Bunlar 5510 ve 5253 (kanun adları tablosuna girdi), 2004 ve tablodaki eski kanun numaralarıdır: 1475, 1630, 2634, 2675, 2908, 3713, 4077, 4925, 5607, 6762 («sayılı» yazmadan da okunur: «1475 m. 14»). Betiğin ölçütü:

   - Karar sayısı ile mahkeme, daire, yıl ve hüküm türü sayıları (`genel`) aynıdır: hüküm türünde fark 0.
   - Dağılımda ve listede fark yalnız bu on üç kanunun maddelerindedir ve yalnız ekleme yönündedir. Tek ayrık: karşı oyda (ya da değiştiren kanun olarak) bilinen madde artık gövdede de okunuyorsa oradan sayıma geçer; maddenin toplamı yine azalmaz.

   Betik artışı kanun başına yazar; artış 0 da olabilir. On üçün dışındaki bir kanunda tek tük azalma çıkarsa kararda 5510'un ya da 5253'ün adı başka bir kanunun adıyla yan yana geçiyor olabilir («Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ile İş Kanunu'nun 8 ve 41. maddeleri»): eski kod maddeyi öbür kanuna yazıyordu, yeni kod belirsiz bulup saymaz. Bu kusur değildir, ama karar okunup öyle olduğu görülmeden geçilmez (20.009 gerçek kararda hiç çıkmadı). Tam sayımdan önce üç kısmi sürümün `ozet.json`unda `sayim_surumu` 2, `bicim` 1 ve `kunyesiz_uye` 0 olduğuna da bakılır: betik bunları denetlemez, başka sürümle sayılan sonucu kapı okumaz. `TUTMUYOR` çıkarsa tam sayıma geçilmez, çıktı ana oturuma yazılır (karar kimliği taşımaz). K-1'den önce atıf ya da hüküm kuralı yine değişirse (`SAYIM_SURUMU` artarsa) bu liste ve betikteki `OKUNAN_KANUNLAR` yeniden çıkarılır.

   `bas` ve `son` verilen her sürüm kısmidir: `yayimla` onu `surum_kismi` ile reddeder, kapı hiç görmez. `taban` ile birlikte `bas` verilmez, `son` verilebilir (K-2'nin ekleme kanaryası).
3. **K-2, ekleme.** Danıştay'dan 40.000 satır (`…-kanarya-2`); tabanı o olan ve 20.000 satır ilerleyen `…-kanarya-3`; 60.000 satırı tek seferde sayan `…-kanarya-4`. 3 ile 4'ün 64 `.bin` kovası aynı olmalıdır (`npx wrangler r2 object get loop-hukuk-arsiv/sayim/tam/<sürüm>/kova/<00–63>.bin --remote --file <dosya>`, baytların SHA-256'sı). Tutmazsa önce açılmış içeriği karşılaştırın: gzip çıktısı makineler arasında değişebilir. `.json.gz` dizinleri sürüm adını taşır, baytları aynı olmaz.
4. **K-3, durdurup sürdürme.** Kanarya-4'ü bir kez `say:`, bir kez `kova:` adımlarındayken durdurun; her seferinde aynı yükle, yeni kimlikle başlatın (`--id 2027-01-kanarya-4-b`, sonra `-c`). Biten parçalar yeniden sayılmaz, biten kovalar yeniden birleşmez.
5. **Süreler.** Kanarya-4 ≈ 8 dakika işlemci ister; 300 saniye sınırındaki düşme ve kendiliğinden düzelme burada görülmelidir. En uzun `kova:` adımının süresini kanarya-4'ün bütün örneklerinde okuyun (sürdürülen örnekte hazır kovanın adımı kısadır): **200 saniyeyi aşarsa sayıma geçilmez**, sayı ana oturuma yazılır. Kanaryanın en ağır kovası tam sayımınkinin (`kova:57`, TCK 53) küçük bir parçasıdır; o kova canlıda ilk kez tam sayımda koşar.
6. Altı kanaryayı (`1a`, `1b`, `1c`, `2`, `3`, `4`) `temizle` (`surum`) ile silin; sayaç kanaryadan önceki değere dönmelidir. Her sürüm için **bir kez ve sabit kimlikle** (`--id temizle-<sürüm>`): aynı anda koşan iki silme aynı yeri iki kez geri verir, sayaç gerçeğin altına iner. Yeniden tetiklemeden önce önceki örneğin bittiğine `instances describe` ile bakın.

**C. Tam sayım**

```sh
# Tetikleme (bir kez):
npx wrangler workflows trigger karar-sayimi '{"is":"say","surum":"2027-01"}' --id 2027-01-a -c wrangler.yerel-ice-aktarma.jsonc

# İzleme (adımlar, yeniden denemeler, adım sonuçları):
npx wrangler workflows instances describe karar-sayimi 2027-01-a -c wrangler.yerel-ice-aktarma.jsonc

# Durdurma:
npx wrangler workflows instances terminate karar-sayimi 2027-01-a -c wrangler.yerel-ice-aktarma.jsonc
```

- **İlk bakılacak yer `basla`nın sonucudur:** `biten_dosya` emsal yüklenmediyse **21** (17 Yargıtay, 2 Danıştay, 2 AYM), yüklendiyse **30** olmalıdır. Azsa bir dosya hiç açılmamıştır; bunu hiçbir denetim yakalamaz. İşi durdurun, sürümü temizleyin, yüklemeyi tamamlayın.
- **Maliyet sınırı:** ilk 100 adımdan sonra süre ve işlemci oranlanır (günlükte `karar_sayimi_adim`). Tam sayım 50 milyon ms işlemcinin (≈ 1 $, hepsi aşımda sayılsa) üstünde görünürse iş durdurulur ve kullanıcıya sorulur. R2 tavanı ve 3.000 adım sınırı kodda durur.
- **Durdurmak her an güvenlidir:** ayrılmış yer yoktur, yazılan her nesne sayaçtadır.
- **Yeniden başlatma:** aynı yük, yeni örnek kimliği (`2027-01-b`). Biten parçalar yeniden sayılmaz, biten kovalar yeniden birleşmez; `dizin`, denetim ve özet baştan koşar. Arada kod değiştiyse:
  - Yalnız `GECIS_SATIRI`, `KOVA_BELLEK_BAYT` ya da `sayim-bitis.ts` değiştiyse: iş olduğu gibi sürer.
  - `sayim-kova.ts`teki değişiklik kovaların içeriğini değiştiriyorsa `KOVA_SURUMU` artar (test bunu ister). Sürümün `kova/` klasörü panelden silinir, `parca/` geçerli kalır; silinmezse iş ilk eski kovada `kova_eski` ile durur. Tabanlı sürüm sürdürülemez (tabanı da eskidir, `taban_tutmuyor`): temizlenir, tabansız sayılır.
  - `SAYIM_SURUMU` ya da `BICIM_SURUMU` arttıysa: sürüm temizlenir, baştan sayılır.

Hataların adı `karar_sayimi_` ile başlar:

| Hata | Ne yapılır |
|---|---|
| Worker exceeded CPU time limit | Beklenir (≈ 5 dakikada bir), kendiliğinden yeniden denenir. Aynı adım beş kez düşerse durulur |
| exceeded memory limit, `kova:` adımında | `GECIS_SATIRI` 25.000'e iner, dağıtılır, yeniden başlatılır; sayım tekrarlanmaz. Yine düşerse `KOVA_BELLEK_BAYT` da 0'a iner; **o dağıtımda `limits.subrequests` 3.000.000 yapılır**, çünkü iş ≈ 0,7–1 milyon alt istek ister ve sınır 1 milyondur. Yine düşerse durulur: en büyük yılın aya ya da ilk geçişin (tekil dağılım hücreleri; `sayim-kova.ts` «SINIR») bölünmesi gerekir |
| Too many subrequests | Yeniden başlatılır: sınır örnek başınadır, yeni örnek biten parçaları ve kovaları yinelemez, kaldığı kovadan sürer. Yeni örnek de hiç kova bitiremeden düşerse `limits.subrequests` yükseltilir (Cloudflare üst sınırı 10 milyon) |
| `yukleme_suruyor: <neden>` | Yükleme bitmeden başlamaz. `durdu`: yükleme yarıda kalmış; `dosya_yarim`: bitmemiş dosya var; `kayit_yok`, `kayit_bozuk`, `taninmayan`: yüklemenin durum kaydına bakılır |
| `yer_yok`, `r2_kotasi_dolu` | Yer açılır (eski sürüm, kanaryalar) ve sürdürülür; tavan kullanıcıya sorulmadan yükselmez |
| `okuma_kotasi_dolu` | Dönem başını (ayın 18'i) bekler |
| `surum_var` | Bu adla bitmiş sayım vardır, üstüne yazılmaz: yeni sürüm adı. Sayım `denetim_farkli` ise önce incelenir, sonra sürüm temizlenir |
| `surum_kullanilmis` | Ad başka yükle ya da başka kod sürümüyle kullanılmış: yeni sürüm adı |
| `yuk_gecersiz: <alan>`, `satir_yok` | Yük yanlıştır ya da eklenecek yeni karar yoktur. Hiçbir şey yazılmamıştır |
| `taban_tutmuyor` | Taban bitmemiş, silinmiş, başka kod sürümüyle (`SAYIM_SURUMU`, `BICIM_SURUMU`, `KOVA_SURUMU`) yazılmış ya da arşiv altından değişmiş: tabansız sayılır. `basla`da çıktıysa hiçbir parça sayılmamıştır; yeni sürümün `plan.json`u yoksa aynı ad kullanılabilir, varsa sürüm önce temizlenir |
| `nesne_farkli`, `say:` ya da `kova:` adımında | `.bin` yazılıp eşi (parçada `.json`, kovada `.json.gz`) yazılmadan iş kesilmiş, yinelenen adım başka boyda çıktı üretmiştir (gzip çıktısı makineler arasında değişebilir). Aşağıdaki komutla **yalnız eşi olmayan `.bin`** silinir, iş aynı yükle ve yeni kimlikle sürdürülür. Öbür parçalar ve kovalar geçerlidir. Sayaç silinen nesnenin boyu kadar yüksek kalır |
| `nesne_farkli`, `dizin` adımında | Duran `genel.json.gz`, `ornekler.json` ya da `parcalar.json` parçaların toplamıyla tutmuyor. Gzip farkı buna yol açmaz, içerik karşılaştırılır. Arada kod değiştiyse bu üç nesne ve `kova/` klasörü panelden silinir (boylarını not edin), iş sürdürülür; **`parca/` geçerlidir, silinmez**. Kod değişmediyse durulur, incelenir |
| `kova_eski` | Kova, içeriği başka yazan eski kodla birleşmiştir (`ozet` adımında çıkarsa sayım sürerken kod dağıtılmıştır); alınsaydı sürüm iki kodun karışımı olurdu ve bunu denetim görmezdi. Sürümün **`kova/` klasörünün tamamı** panelden silinir (boylarını not edin), iş aynı yükle ve yeni kimlikle sürdürülür. `plan.json`, `parca/`, `genel.json.gz`, `ornekler.json` ve `parcalar.json` silinmez: kararlar yeniden sayılmaz, yalnız kovalar yeniden birleşir |
| `kova_tutmuyor`, `kova:` adımında, kovanın `.json.gz`si durup `.bin`i yoksa | `.bin` elle silinmiştir. Eşi de silinir, iş sürdürülür |
| `nesne_bozuk: guncel.json` (yayımlarken, silerken) | Yayın işareti bozulmuştur. `{"is":"yayimla","surum":null}` yine işler ve işareti yeniler; önceki sürümün adı kaybolur. Sonra istenen sürüm yayımlanır |
| `nesne_farkli` başka adımda; başka nesnede `nesne_bozuk`; `parca_eksik`, `parca_bozuk`, başka durumda `kova_tutmuyor`; `toplam_tutmuyor`, `kunye_degisti`, `cok_adim` | Kod hatasıdır ya da sürümün nesnesi elle değişmiştir: durulur, incelenir; yayımlanmaz |
| `ozet_yok`, `denetim_farkli`, `surum_kismi` (yayımlarken) | Sayım bitmemiş, denetimde fark çıkmış (kimlikler `ozet.json` → `denetim.farkli`) ya da sürüm kanaryadır: yayımlanmaz. `ozet_yok` `temizle ara`da da gelir |
| `ozet_taninmiyor` (yayımlarken) | Özet başka `SAYIM_SURUMU` ya da `BICIM_SURUMU` ile yazılmıştır, kapı onu okuyamaz: yeniden sayılır. O zamana kadar yalnız `null` yayımlanabilir |
| `surum_yayinda`, `erken` (silerken) | Önce başka sürüm yayımlanır, sonra bir saat beklenir |

```sh
# Yalnız say: ya da kova: adımındaki nesne_farkli için. Önce panelde aynı adın .json'u (kovada .json.gz'si) OLMADIĞINA bakın ve .bin'in boyunu not edin:
npx wrangler r2 object delete loop-hukuk-arsiv/sayim/tam/<sürüm>/parca/<ilk satır, 9 hane>.bin --remote
npx wrangler r2 object delete loop-hukuk-arsiv/sayim/tam/<sürüm>/kova/<00–63>.bin --remote
```

**D. Kabul** (hepsi tutmadan yayımlanmaz). Sayılar `ozet.json`dadır: `npx wrangler r2 object get loop-hukuk-arsiv/sayim/tam/<sürüm>/ozet.json --remote --pipe`.

| No | Ölçüt | Sayı |
|---|---|---|
| S1 | Eksiksizlik: her kaynağın sayısı A'da okunan künye sayısına eşit; `islenen` + `acilamayan` = `kunye_satiri` | emsalsiz 4/4, emsalle 5/5 kaynak; `acilamayan` ≤ 1.100 (on binde bir) |
| S2 | Kova bütünlüğü: `madde` kümesinin toplamı = liste satırı; `genel` toplamı = `islenen` (iş kendisi denetler, tutmazsa `ozet.json` yazılmaz) | 64/64 kova |
| S3 | İş içi denetim: her kaynaktan 200 karar ayrı yoldan yeniden okunur. Tabanlı sürümde tabandan ve ekten **ayrı** 200'er; `denetim.taban` ve `denetim.ek` ayrı okunur. `aranan`, bu kararların listelerde aranan satırlarıdır: 0 ise «hepsi aynı» hiçbir listeyi sınamamıştır | hepsi aynı (emsalsiz 800/800, emsalle 1.000/1.000; tabanlıda iki katı, ek küçükse hepsi); **`aranan` > 0**, `ozet.json`da ve her `denetim:<kaynak>` adımının sonucunda (sonuçlar kalıcı değildir, iş bitince okuyun) |
| S4 | Eski kodla karşılaştırma (K-1) ve ekleme = tek sefer (K-2) | K-1: betik `TUTUYOR` der: hüküm türünde fark 0; madde farkı yalnız B.2'deki on üç kanunda ve yalnız ekleme. K-2: 64/64 kova |
| S5 | Bağımsız denetim: başka bir ajan listeden rastgele 100 (madde, karar) çiftini alır, kararın metnini bizim kaydı görmeden okur. 40 ceza, 30 hukuk, 15 Danıştay, 10 istinaf, 5 AYM | madde gerçekten anılıyor ≥ 97; tür doğru ≥ 90, yanlış ≤ 5, kalanı okunamadı |
| S6 | Ters yön: aynı ajan 50 rastgele kararın andığı maddeleri kendisi çıkarır | listede bulunan ≥ %90; eksikler `KAPSAM_SINIRLARI`ndan biriyle açıklanır |
| S7 | Bedel: işlemci, R2, D1 | ≤ 50 milyon ms; kalıcı ≤ 0,35 GB; ≤ 10.000 yazılan satır |

Emsal yüklenmeden sayılırsa S5'in 10 istinaf çifti yoktur: onların yerine 10 Yargıtay/Danıştay çifti alınır, toplam 100 kalır; rapor istinafın denetlenmediğini yazar. S5 ve S6'nın raporu «hukukçu onayı yok» der, karar metni ve kişi adı taşımaz.

**E. Yayımlayın ve bakın**

```sh
npx wrangler workflows trigger karar-sayimi '{"is":"yayimla","surum":"2027-01"}' --id yayimla-2027-01 -c wrangler.yerel-ice-aktarma.jsonc
```

- 20 maddede (5 hukuk, 5 ceza, 4 idare, 2 usul, 2 mülga kanun, 2 az anılan) yanıtın `payda`sı, indirilen kovadan ayrı bir betikle toplanan sayıya eşit olmalıdır. `dagilim` tek başına istenince 20 çağrının 19'u ≤ 2 saniye, bütün bölümlerle hepsi ≤ 45 saniye (`KARSI_TEZ_SURE_MS`).
- **Kapı sayımı okuyamazsa** yanıt yalnız sayının okunamadığını söyler; nedeni kapının günlüğündedir, `neden` alanında: `karar_dagilimi_hata` (`mevzuat_getir`), `karsi_tez_adim_hatasi` ve `karsi_tez_liste_okunamadi` (`karsi_tez_tara`). Başka hatanın iletisi günlüğe yazılmaz: `mevzuat_getir` onu `hata`, süre bitince `zaman_asimi` diye yazar.

  | `neden` | Anlamı ve yapılacak |
  |---|---|
  | `sayim_yayinda_degil` | Okunan sürüm silinmiş, yayında başka sürüm de yok: sürüm yayımlanır. (Yayın işareti baştan yoksa ya da `null` ise hata yazılmaz; yanıt sayımın henüz yapılmadığını söyler) |
  | `sayim_bicimi_taninmiyor` | Yayındaki sürüm başka `SAYIM_SURUMU` ya da `BICIM_SURUMU` ile yazılmış: kapı ile sayım aynı koddan değil (yukarıdaki üçüncü sıra kuralı) |
  | `sayim_nesnesi_yok` | Yayındaki sürümün nesnesi silinmiş: başka sürüm ya da `null` yayımlanır |
  | `sayim_bozuk` | İşaret, özet ya da kova okunuyor ama içeriği beklenen gibi değil: `null` yayımlanır, incelenir |

- 10 bağımsız ajan denemesi (yalnız konu ya da madde yazılır): sayıyı paydasıyla söyler, gruplardaki sayıyı oran gibi aktarmaz, yön uydurmaz.
- **Geri dönüş:** tutmazsa `{"is":"yayimla","surum":null}` (ilk sayımda) ya da önceki sürüm; adı `sayim/guncel.json`daki `onceki`dir. Dağıtım gerekmez, en geç 10 dakikada etkilidir. **`SAYIM_SURUMU` arttıktan sonra önceki sürüme dönülemez** (`BICIM_SURUMU` da öyle): `yayimla` onu `ozet_taninmiyor` ile reddeder, yalnız `null` işler.
- Bir gün sonra `{"is":"temizle","surum":"2027-01","kapsam":"ara"}`, `--id temizle-2027-01-ara`. **Silme işini bir kez ve sabit kimlikle tetikleyin:** aynı anda koşan iki silme aynı yeri iki kez geri verir, sayaç gerçeğin altına iner. Yeniden tetiklemeden önce önceki örneğin bittiğine bakın. **Silme sürerken yayımlanmaz:** işaret silinen sürümü gösterirse kapı sayı bölümünü düşürür (günlükte `neden: "sayim_nesnesi_yok"`). `docs/yayin-notlari.md` §3 güncellenir: sayım günü, sayılan karar, son karar tarihleri.

**F. Sonradan yüklenen kararlar.** Yeni paket yüklenince `{"is":"say","surum":"<yıl-ay>","taban":"<yayındaki>"}` → D'nin S1–S3'ü → `yayimla` → en az bir gün sonra eski sürüm `temizle` (`surum`). **`KOVA_SURUMU` (ya da `SAYIM_SURUMU`, `BICIM_SURUMU`) arttıysa ekleme yapılmaz, bütün arşiv baştan, `taban`sız sayılır:** eski kovadaki yanlış dağılım yeni sürüme taşınırdı. Unutulursa iş `basla` adımında, parça saymadan `taban_tutmuyor` ile durur; aynı ad `taban`sız yeniden başlatılabilir. Silme burada da bir kez ve sabit kimlikle (`--id temizle-<sürüm>`) tetiklenir, önceki silme bitmeden yinelenmez; aynı anda koşan ikisi sayacı gerçeğin altına indirir. Canlıdan okunup sıcak arşive giren kararlar soğuk arşivde olmadığından sayıma girmez.

**Sayaç yüksek kaldıysa.** Silme ile iade arasında kesilen iş ya da elle silinen nesne sayacı yüksek bırakır; günlükte `karar_sayimi_iade_hatasi` varsa `bayt` alanı iade edilemeyen yerdir. Yüksek sayaç yalnız yer kaybettirir, düşük sayaç tavanı deldirir: baytı bilmiyorsanız düşürmeyin (sayaca kapının ham yazımları da girer, §D.7).

```sh
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "UPDATE kota SET kullanilan = MAX(0, kullanilan - <bayt>) WHERE kalem = 'r2_bayt'"
```

**Denemenin klasörlerini silme** (`sayim/deneme-kanarya-1`, `sayim/deneme-deneme-100bin-1`; K-1'den sonra). `temizle` işi bunları silmez. Önce `iade.json`daki `saklanan` değerini not edin (`npx wrangler r2 object get loop-hukuk-arsiv/sayim/deneme-<kimlik>/iade.json --remote --pipe`). Panelde *R2 object storage* → `loop-hukuk-arsiv` → **View prefixes as directories** → `sayim` → `deneme-<kimlik>` → *Delete*. **Aynı kovadaki `korpus` klasörü arşivin kendisidir, ona dokunmayın.** Klasörün listeden kalktığını gördükten **sonra** sayacı yukarıdaki komutla bir kez `saklanan` + 64 düşürün (64: `iade.json`un kendi boyu).

**`kunyesiz_uye` 0'dan büyükse** kararın künyesiz olduğu sonucuna hemen varmayın: künyeleri iki adıma düşen pakette öbür adımın kararları da böyle görünür. `parca/<ilk satır>.json`dan adımın `bas` ve `son` satırlarını alıp paketin künyelerine bakın. `paket` sütununun dizini yoktur; sorguyu dar bir `rowid` penceresinde tutun, yoksa bütün tabloyu okur.

```sh
npx wrangler d1 execute arsiv-soguk --remote -c wrangler.yerel.jsonc --command "SELECT rowid, ofset, uzunluk FROM kunye WHERE rowid BETWEEN <bas - 20000> AND <son + 20000> AND paket = '<paket>' ORDER BY rowid"
```

### D.5 Testler

Arşiv testleri hiçbir Cloudflare kaynağına gitmez: D1 ve R2 Miniflare'in yerel sürümleriyle çalışır (`vitest.config.ts` göçleri uygular), Workers AI ve Vectorize testte yoktur (uzak bağlama kapalı) ve `ArsivBaglami`
dikişlerinden sahteleri verilir.

### D.6 Gece yeniden kuyruk: atlanan belgeler

Gece Cron'u (§D.2 tablosundaki `ARSIV_KUYRUK` satırı) vektörü yarım kalan belgeleri, kuyruk boşsa yeniden kuyruğa atar (gün içi doldurma, §D.8, bir belgeyi yalnız bir kez atar); bir belge **3 gece** atılıp hâlâ `vektor_bekliyor` ise artık atılmaz (gömme maliyeti her tur tekrarlanmasın) ve `is_durumu.gece_vektor_hatalari` kaydındaki `atlanan` listesine girer.
**Atlananlar kalıcıdır:** liste zamanla boşalmaz; belge ancak kendiliğinden `vektor_bekliyor` olmaktan çıkarsa (vektörlendi, `yalniz_fts`, silindi) listeden düşer. Atlanan sayısını her gecenin günlük satırında (`gece_yeniden_kuyruk`, `atlanan_toplam`) görürsünüz.
Sebep giderildiyse (vektör kotası yenilendi, bozuk künye düzeltildi) listeyi elle sıfırlayın; belgeler sonraki gecelerde yeniden (en çok 3 kez) denenir:

```bash
cd gateway
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "DELETE FROM is_durumu WHERE ad = 'gece_vektor_hatalari'"
```

Kod içinden aynı iş `geceHatalariniSifirla(ab)`dır (`src/arsiv/kuyruk.ts`). Gece imleci (`gece_vektor_imleci`) ayrıdır ve sıfırlanması gerekmez.

### D.7 Ham depo (`loop-hukuk-ham`): saklama ve silme politikası

> **Karar (kullanıcı, 2026-12-21): ham kopya ve arşiv açık.** `aym`, `bedesten`, `resmi_gazete` ve `mevzuat_gov` için `ham_saklama: true` kalır (aktif oldukları sürece okunan belgeler ham depoya ve arşive alınır); `kvkk` `false` kalır. Ham kopyanın **saklama süresi** ve **ilgili kişi/silme talebi** yolu henüz belirlenmedi: bugün süre sınırı yoktur, silme aşağıdaki adımlarla elle yapılır. Aşağıdaki yaşam döngüsü (lifecycle) komutları **şu an uygulanmış değildir**.

**Bugünkü durum.**

- **Ne yazılır:** canlıdan okunan belgenin özgün baytları, R2 `HAM` kovasına, içerik adresli anahtarla `ham/<kaynak>/<kimlik>/<ham_sha256>` (`kaynak` ve `kimlik` parçaları `encodeURIComponent` ile kodlanır: `/` → `%2F`, `:` → `%3A`; aynı içerik bir kez yazılır; `src/ham-depo.ts`). Yalnız manifestinde `ham_saklama: true` olan kaynaklar: `aym`, `bedesten`, `resmi_gazete` ve `mevzuat_gov` (dördü de bugün **aktif**). `kvkk`, `reklam`, `rekabet` ve `spk` `ham_saklama: false` (FSEK m.31 soruları açık: ham kopya tutulmaz, arşive de kuyrukla alınmaz). `yargitay` da `true` tanımlıdır ama kapalı olduğu için bir şey yazmaz.
- **Maskeleme yok:** ham depo kaynağın baytlarını **maskesiz** tutar; kişisel veri maskeleme arşiv katmanında (D1/Vectorize'a girmeden önce, `src/arsiv/normal.ts`) yapılır. Yani `loop-hukuk-ham` kaynağın yayımladığı metindeki kişisel verileri (karar metinlerindeki adlar vb.) içerebilir (AYM bireysel başvuru kararlarında başvuran adı kaynakta gizlenmiş olabilir). Kovaya **genel erişim açmayın** (`r2.dev` adresi, özel alan adı): yalnız `HAM` bağlaması okur ve yazar.
- **Neden tutulur:** (1) arşiv kuyruğu metni iletiden değil `HAM`'dan okur (ileti yalnız anahtarı taşır); yeniden deneme ve ölü mektup yeniden oynatması için ham nesne gerekir; ham nesnesi silinmiş bir ileti `ham_yok` hatasıyla yeniden denenir ve ölü mektup kuyruğuna düşer. (2) Eski sürüm metni (spec §5.5c: sürüm geçmişi alt proje 2'nin konusudur).
- **Saklama süresi: tanımsız.** Yaşam döngüsü kuralı yoktur; nesneler silinene kadar kalır. Kova boyutunu `npx wrangler r2 bucket info loop-hukuk-ham` ya da panelden izleyin.
- **Silme talebi:** spec §5.7.6 madde 10 bir silme talebi süreci öngörür (KVKK 2026/1301 ilke kararı: asgari veri, süresiz yayın yok); kodda **belge silen hazır bir yol yoktur**. Aşağıdaki adımlar yalnız ham katmanı kapsar; arşiv katmanları (D1 `belge`/`parca`/FTS ve Vectorize vektörleri) için silme yolu da karar bekliyor.

**Karara bağlanan (kullanıcı, 2026-12-21):** kaynak başına `ham_saklama`: `aym`, `bedesten`, `resmi_gazete`, `mevzuat_gov` **açık** (`true`), `kvkk` **kapalı** (`false`). Karar beş izin belgesinin «Saklama kararı» satırında (`docs/izinler/`) ve `sources/*.yaml` manifestlerinde kayıtlıdır; bayrağı değiştirmek yeni bir kullanıcı kararıdır. FSEK m.31 soruları (listenin kapalılığı, «Tüm Hakları Saklıdır» bildirimleri) bu kararla kapanmaz: ticarileşmede yeniden değerlendirilir (`THIRD-PARTY.md`, §2).

**Karar verilecekler (kullanıcı; hâlâ açık):** (a) saklama süresi (N gün ya da süresiz); (b) silme talebinin üç katmanı (ham, D1, Vectorize) birlikte kapsayan yolu. Karar verilene kadar süre sınırı yoktur ve silme aşağıdaki adımlarla elle yapılır.

**Bir belgenin ham kopyasını silme (silme talebi; canlıda denenmedi, §A.9 madde 9).** Bir belgenin kovada **birden çok nesnesi** olabilir: anahtarın son parçası içeriğin sha256'sıdır, bu yüzden içerik değişince eski sürüm kovada kalır; mevzuatta tek madde, metnin tamamı ve gerekçe ayrı nesnelerdir. D1 ise yalnız **son** yazılan sürümün `ham_sha256` değerini tutar. Silme bu yüzden tek nesne üzerinden değil, **belgenin klasörleri** (`ham/<kaynak>/<kimlik>/`; her kimliğin klasörü ayrıdır) üzerinden yapılır.

**1. Klasörleri bulun.** Anahtardaki `<kimlik>`, D1'in `kimlik` sütunu **değildir** (o çoğu belgede `tr://…` adresidir); künyenin kendi kimliğidir (ör. `bedesten:123`). Aşağıdaki sorgu belgeyi üç kimliğinden herhangi biriyle bulur: `tr://…` adresi, künyedeki kimlik, eş kimlik. Elinizdeki kimliği sorguda `<kimlik>` yazan **iki yere de** koyun:

```sh
cd gateway
npx wrangler d1 execute arsiv-sicak --remote -c wrangler.yerel.jsonc --command "SELECT kimlik, kaynak, kaynak_kolu, json_extract(kunye_json, '$.kimlik') AS kunye_kimlik, es_kimlikler_json, ham_sha256 FROM belge WHERE '<kimlik>' IN (kimlik, json_extract(kunye_json, '$.kimlik')) OR EXISTS (SELECT 1 FROM json_each(es_kimlikler_json) WHERE value = '<kimlik>')"
```

- **Satırda görünen bütün kimliklerin klasörlerini silin**, yalnız aradığınızınkini değil: `kunye_kimlik` ve `es_kimlikler_json`'daki her kimlik. `es_kimlikler_json`, aynı kararın aynı ya da öbür kaynaklardaki kimliklerini listeler; her birinin ayrı klasörü olabilir. Birini atlarsanız **maskesiz ikinci kopya kovada kalır**.
- Klasör adında kimlik kodlanmış durur: `bedesten` + `bedesten:123` → `ham/bedesten/bedesten%3A123/`. Kaynak, kimliğin önekidir; iki istisna vardır: `bedesten_mevzuat:` → `bedesten`, `rg:` → `resmi_gazete`. `korpus:` önekli kimlik içe aktarmadan gelir, klasörü yoktur.
- `kaynak_kolu` `canli` değilse (`arsiv_soguk`: korpus kararı, `arsiv_tohum`: mevzuat tohumu) satırdaki `ham_sha256` içe aktarmadan gelir. Kovada o özetle nesne yoktur; 3. adım `YOK` yazar. Ham kopya varsa canlı kimliğin klasöründedir: korpus kararında `es_kimlikler_json`'daki kimlik, mevzuat tohumunda künyedeki `bedesten_mevzuat:…`. Oraya panelden bakın.
- **Mevzuatta `ham/mevzuat_gov/` altına da bakın** (yedek metin yolu; mevzuat.gov.tr 23 Aralık 2026'da yedek kaynak olarak açıldı, bu klasör artık dolabilir). Satırın `kaynak` değeri `mevzuat_gov` ise ham kopya künyedeki kimliğin değil, `mevzuat_gov:<tür>.<tertip>.<no>` kimliğinin klasöründedir; ör. 6698 için `ham/mevzuat_gov/mevzuat_gov%3A1.5.6698/`. Değer sonradan `bedesten` olsa da eski kopya orada kalır. Klasörü panelde adının sonundaki numaradan bulun; ilk sayı türdür (1: Kanun; tablo: `gateway/src/mevzuat-turleri.ts`), ortadaki sayı tertiptir: `tr://kanun/…` satırının klasöründe 4 ya da 5'tir; 1–3 ise aynı numaralı, 1960 öncesi başka bir kanundur. `mevzuat_gov:…` kimliğiyle sorgu 0 satır döner: kanunu `tr://kanun/6698` gibi adresiyle, öbür türleri künyedeki `bedesten_mevzuat:…` kimliğiyle arayın.
- **0 satır**, arşivin bu kimliği tanımadığını gösterir; ham kopya olmadığını göstermez. Belge arşive girmemiş olabilir (ör. künyesi bilinmiyordu, iletisi kuyrukta bekliyor ya da düştü). Klasörünü kaynağından ve kimliğinden kendiniz kurup kovada arayın. Satır döndü ama bildiğiniz bir kimlik satırda yoksa onun klasörüne de böyle bakın.

**2. Panelden silin (önerilen yol; bütün sürümleri kapsar).** Cloudflare paneli → *R2 object storage* → `loop-hukuk-ham` → **View prefixes as directories** kutusunu işaretleyin → `ham` → `<kaynak>` → belgenin klasörünü seçin → *Delete* ([Cloudflare: Delete objects](https://developers.cloudflare.com/r2/objects/delete-objects/)). Klasörü silmek o önekteki bütün nesneleri siler ([Cloudflare değişiklik günlüğü, 2026-04-30](https://developers.cloudflare.com/changelog/post/2026-04-30-r2-empty-bucket-folder-delete/)). Bitince klasörün listeden kalktığını görün. Bunu 1. adımda bulduğunuz **her** klasör için yapın.

**3. Ya da komut satırından, tek tek.** wrangler'ın nesne **listeleme** komutu yoktur: yalnız tam anahtarını bildiğiniz nesneyi siler, eski sürümleri göstermez. Satırdaki `ham_sha256` en çok bir nesneyi gösterir: `kunye_kimlik` klasöründeki (`kaynak` `mevzuat_gov` ise `mevzuat_gov:…` klasöründeki) son sürümü. Eş kimliklerin nesne özetleri D1'de yoktur; onların klasörlerini panelden silin.

> **Dikkat: wrangler silmediği nesne için de «Delete complete.» yazar.** wrangler 4.176.0 anahtarı API adresine kodlamadan koyar ve 404 yanıtını hata saymaz. Anahtarı kovadaki hâliyle (`%3A`) yazarsanız API `bedesten:123` adlı nesneyi arar, bulamaz ve **maskesiz belge kovada kalır**. Komutta her `%` işareti `%25` yazılmalı, sonuç da silmeden önce ve sonra okunarak denetlenmelidir. Bütün belge kimlikleri `:` taşıdığı için bu her ham nesne için geçerlidir.

```sh
ANAHTAR='ham/bedesten/bedesten%3A123/<ham_sha256>'       # kovadaki gerçek anahtar
YOL="loop-hukuk-ham/$(printf '%s' "$ANAHTAR" | sed 's/%/%25/g')"
var_mi() { npx wrangler r2 object get "$YOL" --remote --pipe > /dev/null && echo VAR || echo YOK; }
var_mi                                                    # VAR olmalı; YOK ise anahtar yanlıştır: silmeyin, 1. adıma dönün
npx wrangler r2 object delete "$YOL" --remote
var_mi                                                    # YOK olmalı
```

```powershell
# Windows PowerShell
$ANAHTAR = 'ham/bedesten/bedesten%3A123/<ham_sha256>'
$YOL = "loop-hukuk-ham/" + $ANAHTAR.Replace('%', '%25')
function Test-HamNesnesi { npx wrangler r2 object get $YOL --remote --pipe | Out-Null; if ($LASTEXITCODE -eq 0) { "VAR" } else { "YOK" } }
Test-HamNesnesi
npx wrangler r2 object delete $YOL --remote
Test-HamNesnesi
```

`YOK` yazarken wrangler'ın hata satırı `The specified key does not exist.` olmalıdır; oturum ya da ağ hatası da `YOK` yazdırır ve silindiğini göstermez.

**4. Silinen belge geri gelebilir.** Bugün bir engelleme listesi yoktur: aynı belge canlıdan yeniden okunursa ham kopyası ve arşiv kaydı yeniden yazılır. Kuyrukta işlenmemiş iletisi olan belgenin ham kopyasını silerseniz ileti `ham_yok` ile ölü mektuba düşer (yukarıda «Neden tutulur»).

Süre sınırı (yaşam döngüsü kuralı) karar verilirse:

```sh
npx wrangler r2 bucket lifecycle add loop-hukuk-ham ham-saklama --expire-days <N>
npx wrangler r2 bucket lifecycle list loop-hukuk-ham
```

`<N>` kuyruk saklama süresinden (varsayılan 4 gün, §D.2) ve gece yeniden kuyruklama gecikmesinden (§D.8) **kısa olmamalıdır**: süresi dolmuş ham nesnesi, henüz işlenmemiş iletiyi `ham_yok` ile ölü mektuba düşürür. Tüm kovayı boşaltmak ya da `ham_saklama`'yı bir kaynak için kapatmak (manifest değişikliği, `sources/<kimlik>.yaml`) ayrı bir karardır.

**Kota sayacıyla ilişkisi (§D.1).** Ham yazımlar da `r2_bayt` sayacına girer ve korpus paketleriyle **aynı 12 GiB'ı paylaşır**: planlanan paketler tavanın büyük bölümünü aldığından ham kopyaya kalan pay küçüktür (yaklaşık 1–2 GB mertebesi; tahmindir, canlıda ölçülmedi). Dolunca ham kopya yazılmaz (`ham_r2_kotasi_dolu` günlük olayı) ve canlıdan okunan belge arşive **hiç girmez**: kuyruk metni ham kopyadan okuduğu için ileti de gönderilmez. Gece takibi ayrıdır: değişen mevzuatı ham kopyasız da olsa arşivde günceller ve günlüğe `takip_ham_yazilmadi` uyarısını yazar (Resmî Gazete kalemi ise başlık düzeyinde kalır). Aynı gece `ham_r2_kotasi_dolu` satırı yoksa neden kota değildir: belge 2 MiB'tan büyüktür ya da özeti içeriğiyle uyuşmuyordur. Canlı yanıtlar etkilenmez. Bu durum «saklama süresi» kararını da etkiler. Sayaç yalnız **yazımda artar**: yaşam döngüsü kuralı ya da elle silme onu **düşürmez** (sayaç gerçeğin altına inmesin diye güvenli yön budur), yani silme sonrası kota boşalmış görünmez. Sayaç ayrıca yalnız bu sürümden sonraki yazımları sayar: kovada önceden içerik varsa eksik başlar. Çözüm olarak R2 `list` toplam baytı ile `r2_bayt` değerini karşılaştıran bir **mutabakat** gerekir; bu bir işletme adımı olarak henüz yazılmamıştır (canlıya alma doğrulama listesinde açık kalemdir) ve sayacı düzelten hazır bir komut yoktur.

### D.8 Anlam dizininin dolması (kendiliğinden)

Toplu yükleme belgeleri `vektor_bekliyor` durumunda yazar: belge kelime aramasında hemen bulunur, anlam aramasında vektörü üretilince. On dakikada bir çalışan Cron (`3,13,23,33,43,53 * * * *`; `vektorKuyrugunuDoldur`, `gateway/src/arsiv/kuyruk.ts`) bekleyen belge varken gömme kuyruğunu 1000 iletiye tamamlar, önce mevzuatı atar ve bekleyen kalmayınca durur. Büyük yüklemede de elle bir şey değiştirmek gerekmez.

- **Süre.** 23 Aralık 2026 canlı günlüğüne göre 22.700 belge, 5 tüketiciyle ≈ 5–7 saat (hesap; toplu dolum henüz ölçülmedi). Gömme maliyeti hızdan bağımsızdır: ≈ 0,3 $.
- **Yazma sınırı.** Vectorize dakikada ≈ 60 yazma çağrısından sonra hata verir (23 Aralık 2026'da canlıda ölçüldü, Cloudflare belgesinde yazmıyor); dolum bu yüzden saatte en çok ≈ 3.600 belgedir. Sınıra takılan yazma yerinde yeniden denenir; yine de düşen belge günlükte `vektorle_hata` satırıdır (`asama: yazma`; `neden` hata iletisi tanınırsa `hiz_siniri`, tanınmazsa `diger`).
- **Neye bakılır.** `kaynak_saglik` arşiv bölümünde `vektor_bekleyen` düşer, `dlq` artmaz. Günlükte on dakikada bir `vektor_doldurma` (`adet`, `mevzuat`, `kuyrukta`, `basarisiz`) görünür.
- **Atmadığı durumlar** (`vektor_doldurma_atlandi`, `neden`): `kuyruk_olculemedi`; `gomme_kotasi` / `vektor_kotasi` (tavana 15.000 parçadan az kaldı); `basarisiz_birikti` (vektörü üretilemeyen 500 belge birikti, örneğin Workers AI kesintisi).
- **Başarısız belge** gün içinde yeniden atılmaz; onu gece işi (03:30) dener, yalnız kuyruk boşken ve en çok 3 kez (§D.6). `basarisiz_birikti` durumunda sebep geçtiyse ve kuyruk boşsa §D.6'daki silme komutu doldurmayı hemen yeniden başlatır.
- **Durdurmak:** `npx wrangler queues pause-delivery ustaz-arsiv-ici`. Kuyruk dolu kaldığından yenisi de atılmaz; canlı okumaların arşive yazılması da bekler. Sürdürmek: `npx wrangler queues resume-delivery ustaz-arsiv-ici` (iletiler varsayılan 4 gün saklanır).
- **Eski sürüme dönmek:** kapıda `wrangler rollback` kullanmayın. O yalnız kodu geri alır; cron yerinde kalırsa eski kod tanımadığı ifadede kanaryayı çalıştırır: `50 2 * * *`de kaynak sitelere her gece bir kez, on dakikalık Cron'da on dakikada bir fazladan istek gider. Doğrusu: kodu ve yerel kopyayı birlikte geri alıp yeniden deploy edin. Yerel kopyada `triggers` ve `consumers`ın yanında `build`, `alias`, `rules`, `find_additional_modules`, `minify` ve `keep_names` de eski hâline döner: `build` eski kodda olmayan bir betiği gösterirse (`scripts/pdfjs-ayir.mjs`) deploy hatayla durur, canlıdaki sürüm yerinde kalır. Satırları tek tek ayıklamamak için **yerel kopyayı değiştirmeden önce eskisini saklayın:** `cp wrangler.yerel.jsonc wrangler.yerel-onceki.jsonc` (PowerShell: `Copy-Item`). Dönerken o sürümün koduyla bu dosyayı kullanın (§A.6'daki komutta `-c wrangler.yerel-onceki.jsonc`). Dosya `.gitignore`'dadır ve gerçek kimlikler taşır: yalnız kendi makinenizde durur, paylaşılmaz.
- Dolum sürerken canlıdan okunan bir belgenin arşive girmesi, önündeki iletiler yüzünden 15–20 dakikayı, Vectorize'ın uzun kesintisinde saatleri bulabilir (düşen her yazma yerinde yeniden denenir); araç yanıtı bundan etkilenmez.

### D.9 İşleme sürümü değişince

Arşiv, her belgenin hangi işleme sürümüyle yazıldığını saklar (`ISLEME_SURUMU`, `gateway/src/arsiv/sicak-depo.ts`). Sürüm türe göre ayrıdır (bugün mevzuat 4, karar 3, Resmî Gazete 3): kanun parçalarını değiştiren bir sürüm kararları yeniden yazdırmaz. Yeni sürüm yayımlanınca elle işlem gerekmez: eski sürümle arşivlenmiş belge, canlıdan yeniden okunduğunda bir kez yeniden işlenir. O zamana kadar arşivdeki eski hâli kullanılır.

Tohumla yüklenen kanunları beklemeden, topluca yenilemek için kapıyı ve içe aktarma Worker'ını birlikte yeniden deploy edin (sürüm sabiti ikisine ayrı ayrı derlenir), sonra `mevzuat-tohum`u yeni bir kimlikle yeniden başlatın (§D.4). Tohum, canlıdan okunmuş tam kopyayı ezmez; o belgeler canlıdan yeniden okununca işlenir. Yanıt önbelleğinden (12 saat) gelen okuma sayılmaz. Beklememek için `mevzuat_getir` ile kanunun olmayan bir maddesini isteyin (`madde: "99999"`): metin canlıdan yeniden alınır.

Kapıya derlenen iki dosya da tohumun metninden üretilir: `src/uretilen/kenar-basliklari.json` (madde başlıkları) ve `src/uretilen/konu-sozlugu.json` (konu sözlüğü). Sabitlenen tohum değişince sıra şudur: `npm run kenar-basliklari`, sonra `npm run konu-sozlugu`; ikincisi her adresi ve kanıtı yeni metne karşı sınar, tutmayan varsa dosyayı yazmaz. Tutmayan girişi `sozluk/konu-sozlugu.yaml`de düzeltin; maddesi değişen girişi, yazandan başka biri metinden yeniden okur (`npm run konu-sozlugu -- --oku <kanun no>`) ve `sozluk/konu-sozlugu.inceleme.md`ye yazar.

Canlıda (2026-12-23, mevzuat 3'ten 4'e geçerken) yeniden yükleme 918 belge için 6 dakika sürdü; canlıdan okunmuş 64 belge bu yolla tek tek yeniden okundu.

### D.10 Makale künyelerinin toplanması (kendiliğinden)

Makale listesini `karsi_tez_tara` kullanır (`docs/yayin-notlari.md`, §2). Liste ayda bir yenilenen bir künye deposundan gelir. Kapı her gece 02:50 UTC'de (İstanbul 05:50; `50 2 * * *`; `doktrinDeposunuTazele`, `gateway/src/doktrin/topla.ts`) bu ayın deposuna bakar; yoksa 56 hukuk dergisinin künyelerini Crossref'ten (ana kaynak) ve DOAJ'dan (ek kaynak) toplar.
Yeni kurulumda makale listesi ilk toplamaya kadar yoktur. Elle başlatılmaz; dördüncü Cron'un yerel kopyada yazılı olması yeter (§A.4). Canlıdaki ilk koşu (25 Aralık 2026, 05.50) 10 dakikaya sığmadı ve depo yazmadı; düzeltilmiş hâli 26 Aralık 05.50'de 66 dergiden 11.068 künyeyi 126 saniyede yazdı.

- **Ön koşul:** `UA_ILETISIM` bir site adresi olmalıdır (§A.3). Boşsa, geçersizse ya da e-posta taşıyorsa istek çıkmaz ve depo oluşmaz (günlükte `doktrin_ua_iletisim_gecersiz`).
- **Ne saklanır:** başlık, yazar, dergi, yıl, cilt ve sayı, DOI, link. Makalenin özeti ve metni saklanmaz. Depo `loop-hukuk-arsiv` kovasında tek dosyadır (`doktrin/v1/kunye-<yıl>-<ay>.json.gz`); yenisi yazılınca eskisi silinir. Boyu `r2_bayt` sayacına girer (§D.1). Sayaçta 2 MiB yer yoksa toplama başlamaz (`doktrin_kota_dolu`).
- **Hız:** istekler tek tek, en az 1 saniye arayla gider; toplama en çok 10 dakika sürer. Crossref'in bütün dergileri tek sorguda, 1.000 kayıtlık sayfalarla okunur; DOAJ dergi dergi sorulur. Yerelde Crossref 11 sayfada 132 saniye, bütün toplama 155 saniye sürdü (25 Aralık 2026, iki ayrı koşu; `docs/olcum/2026-12-23-doktrin-sayimi.md`). Geçici hatada Crossref sayfası en çok iki kez, DOAJ isteği bir kez yinelenir.
- **Yazılmadığı durumlar** (`doktrin_yetersiz`, `neden`); eski depo geçerli kalır, ertesi gece baştan denenir:
  - Crossref sorgusunun bir sayfası alınamadı ya da okunamadı: `http_<durum kodu>`, `ag_hatasi`, `zaman_asimi`, `bozuk_yanit`, `govde_cok_buyuk`.
  - Crossref listesi, bildirilen en büyük toplamın binde birinden çok eksikle bitti: sayfalar tükendi (`eksik_sayfa`) ya da hep aynı kayıtlar geldi (`yinelenen_kayit`). 30 sayfada bitmeyen liste de yazılmaz (`cok_sayfa`).
  - Crossref 10 dakikada bitmedi (`sure`); süre dolduğu için kesilen istek de bu adla yazılır. `zaman_asimi` ise bir sayfanın son denemesinin 45 saniyeyi aştığını söyler.
  - Crossref dergilerinin onda birinden çoğunun hiç kaydı gelmedi (`cok_dergi_dustu`).
  - Önceki depoda kaydı olmayan bir dergi ayın ilk yedi gününde alınamadı (`ilk_hafta`).
- **Alınamayan derginin** önceki depodaki kayıtları korunur, adı deponun `eksik_dergiler` alanına yazılır. DOAJ'ın tümüyle kapalı olması depoyu engellemez.
- **Neye bakılır:** günlükte başarılı toplama `doktrin_yazildi` (`kayit`, `dusen`), beklenmeyen hata `doktrin_toplama_hatasi` satırıdır. `doktrin_yazildi` ve `doktrin_yetersiz` şunları da yazar: okunan Crossref sayfası (`crossref_sayfa`), istek sayısı (`istek`), süre (`sure_ms`), Crossref'ten gelip atılan satırlardan dergisi listede bulunamayanlar (`sahipsiz`) ve DOI'si olmayanlar (`doisiz`). Son ikisi olağan koşuda 0 olmalıdır. Crossref listesi en çok binde bir eksikle bittiyse depo yazılır, eksik kayıt sayısı `doktrin_crossref_fark` satırındadır (`adet`). Araç yanıtındaki `depo_tarihi` toplamanın gününü gösterir.
