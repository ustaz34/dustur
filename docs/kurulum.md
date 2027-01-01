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
Uyuşmazlık Mahkemesi · AİHM · RTÜK · Barolar Birliği · HSK · YÖK · BTK · Merkez Bankası · BDDK · Sayıştay · Adalet ve Çalışma bakanlıkları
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

> 26 Aralık 2026'da bu yapılandırmanın kuru koşusu yapıldı ve paket yerelde, sahte kaynak yanıtlarıyla çalıştırıldı: araçların hepsi listelendi, çağrılanlar yanıt verdi. **Canlı bir hesapta denenmedi**, ücretsiz planda da denenmedi (o planda istek başına işlemci süresi 10 ms'dir, uzun metinlerde ve günlük kaynak denemesinde aşılması beklenir; KV'ye günde 1.000 yazma hakkı vardır, dolunca önbellek o gün yeni kayıt almaz).

Önce [`kaynak-kosullari.md`](kaynak-kosullari.md) belgesini okuyun. Kapı yayındayken etkin kaynaklara günde bir kez, sizin iletişim adresinizle deneme isteği de gider.

**1. Kurun ve girin** (Node.js 24.15.0):

```sh
cd gateway
npm ci
npx wrangler login
npm run kisa-yapilandirma
```

PowerShell «running scripts is disabled» derse bu rehberdeki komutlarda `npm` yerine `npm.cmd`, `npx` yerine `npx.cmd` yazın. wrangler'ın «use `cf`» önerisini geçin: rehber wrangler 4.176 ile yazıldı.

Son komut git dışı `wrangler.yerel-kisa.jsonc` dosyasını `wrangler.jsonc`'den üretir; dosya varsa üstüne yazmaz. Günlük kaynak denemesinin saatini rastgele seçip ekrana yazar: bütün kurulumlar aynı siteye aynı dakikada gitmesin.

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

**5. Bağlayın.** Aynı terminalden (anahtar ortam değişkenindedir) projenizde `.mcp.json` dosyasını README'deki «Claude Code'a bağla» örneğiyle yazın ve `claude` komutunu açın; `/mcp` bağlantıyı gösterir. İlk soru: «kaynak_saglik aracını çağır». İlk gün `kanarya_yok` uyarısı olağandır: günlük deneme, 1. adımda ekrana yazılan saatte koşar.

`401` alıyorsanız §A.8'deki tabloya bakın. En sık nedenler: `MCP_RESOURCE` bağlandığınız adresle aynı değil, `ORTAM:gelistirme` verilmemiş ya da terminal yeni açıldığı için anahtar boş.

**Bu kurulumda olmayanlar:**

| Ne | Araç ne der |
|---|---|
| Kanun maddelerinde konu araması | `mevzuat_ara` kanunu adıyla bulur; notunda arşivin kapalı olduğunu yazar |
| KVKK kurul kararları (TLS köprüsü yok) | `ayristirma` / `kopru_yok` |
| Arşivdeki kararlar | `karar_ara` ve `karsi_tez_tara` yalnız canlı kaynağa bakar |
| Kanunun geçmişi ve değişiklik takibi | `mevzuat_tarihce` ve `mevzuat_takip`: `kaynak_aktif_degil`, notu «bu kurulumda arşiv yok» |
| Makale künyeleri | `karsi_tez_tara` yanıtında `doktrin` kapalı görünür |
| Sürelerin dayanağını güncel metinle karşılaştırma | `hesapla` tarihi verir, `metin_karsilastirilamadi` uyarısı ekler |
| Kaynak nöbeti (uyum kurallarının dayandığı kanunların haftalık okunması) | `uyum_kontrol` ve `sema_tara` yanıtında `nobet_guncel_degil` hep kalır |

Anahtar tek ve ortaktır, süresi dolmaz: kimseyle paylaşmayın, ayda bir yenileyin (§A.10, 5. adım). Tam kurulum aynı Worker adını kullanır; ona geçince bu kapının üstüne yayımlanır.

**Güncelleme.** Kapıyı 13 Haziran 2027'ye kadar güncelleyin: sürelerin doğrulaması 180 gün geçerlidir, o günden sonra `hesapla` tarih vermez (`kural_bayat`). `git pull` ve `npm ci`den sonra `wrangler.yerel-kisa.jsonc` dosyasının adını değiştirin, `npm run kisa-yapilandirma` ile yenisini üretin. Eski dosyada KV `id`leri varsa yenisine taşıyın, sonra 4. adımı yineleyin.

**Kaldırma.** Kapı durdukça kaynaklara her gün sizin adresinizle deneme isteği gider. `npx wrangler delete -c wrangler.yerel-kisa.jsonc` kapıyı ve günlük denemeyi kaldırır; iki KV alanı kalırsa panelden silin. (Canlıda denenmedi.)

## Kurulum sırası (bu sırayla)

Bu bölüm tam kurulumun **tek doğru sırasıdır**; ayrıntılı komutlar ilgili bölümdedir. Bir adım hata verirse sonrakine geçmeyin (§A.8 sorun giderme tablosu).
Kuru koşu (`--dry-run`) hesabı denetlemez: sıra yanlışsa hata ancak canlı deploy'da çıkar (§A.6). Bu yüzden önce kaynaklar, sonra TLS köprüsü, **en son kapı**.

| # | Ne yapılır | Komut / yer | Bitti sayılır |
|---|---|---|---|
| 1 | Önkoşullar: Node.js **24.15.0** (`.nvmrc`), **Docker çalışıyor**, hesap **Workers Paid** planında, (isteğe bağlı) Zero Trust | §A.1 | `node --version` `v24.15.0` yazar; `docker info` hatasız |
| 2 | Bağımlılıklar ve Cloudflare girişi | `cd gateway && npm ci`, `npx wrangler login`, `npx wrangler whoami` (§A.2) | `whoami` doğru hesabı yazar |
| 3 | `UA_ILETISIM` değerine karar verin (kaynaklara giden isteklerin iletişim adresi) | §A.3 | adres hazır (henüz yazılmaz) |
| 4 | **Kaynakları açın:** D1 ×2 · Vectorize `arsiv-vektor` (256 boyut, kosinüs) **ve** metadata dizinleri `tur`, `mahkeme_duzeyi`, `yil` (**ilk vektör yazılmadan önce**) · kuyruk `ustaz-arsiv-ici` + ölü mektup kuyruğu `ustaz-arsiv-ici-olu` · R2 `loop-hukuk-arsiv` **ve** `loop-hukuk-ham` | §D.2 (1–4. adım) | §D.2 sonundaki `list` komutları her kaynağı gösterir |
| 5 | **Yerel yapılandırmayı türetin:** `cp wrangler.jsonc wrangler.yerel.jsonc`; iki `database_id`, `UA_ILETISIM` ve günlük denemenin dakikası yalnız bu git dışı dosyaya yazılır | §A.4, §D.3 | `git check-ignore -v wrangler.yerel.jsonc` kural satırını yazar |
| 6 | **D1 göçlerini uygulayın** (iki veritabanı) | §D.3 («Göçler») | göç komutları hatasız biter |
| 7 | **AI Gateway** (panel): `hukuk-arsiv`, *Logging* kapalı, *Cache* kapalı, aylık 1 $ sınır | §D.2 («AI Gateway») | §D.2 onay listesi işaretli |
| 8 | **TLS köprüsünü deploy edin** (Docker açık, Workers Paid): `cd gateway/kaplar/tls-koprusu && npx wrangler deploy`. Köprü istemiyorsanız **köprüsüz yol** | §A.12 | `npx wrangler containers list` köprü uygulamasını gösterir |
| 9 | **Kuru koşu** ve bağlama karşılaştırması: yerel kopyanın bağlama listesi izlenen dosyanınkiyle aynı olmalı | §A.4, §A.6 | `Compare-Object` / `diff` boş |
| 10 | **Kapıyı deploy edin** | `npx wrangler deploy -c wrangler.yerel.jsonc --var MCP_RESOURCE:…` (§A.6) | deploy çıktısı `workers.dev` adresini yazar |
| 11 | **`SAHIP_EPOSTA`** secret'ı (geçici yolda gerekmez, §A.10) | `npx wrangler secret put SAHIP_EPOSTA` (§A.6) | istemde girildi |
| 12 | **Access** (`/authorize` yol bazlı), `ACCESS_TAKIM_ALANI`, `ACCESS_AUD`, yeniden deploy. Zero Trust'sız geçici yol: §A.10 | §A.7 | §A.8 doğrulama komutları |
| 13 | **Doğrulama** ve ilk canlı deneme (KVKK köprüsünün ilk çağrısı dâhil) | §A.8, §A.9 | `kaynak_saglik` (`kaynak="hepsi"`) ilk kanaryadan sonra `saglikli` |
| 14 | *(Yalnız eski kurulumdan geçiyorsanız)* eski TR işçisi secret'larını silin — **yeni sürüm yayında ve 13. adım geçtikten sonra** | §A.13 | `secret list` çıktısında `TR_ISCI_*` yok |
| 15 | *(İsteğe bağlı)* arşiv içe aktarma Worker'ı — kapı çalıştıktan **sonra**. Kanun maddelerinde konu araması için en az `mevzuat-tohum` gerekir; yüklenmezse arşiv boştur | §D.4 | `workflows instances list` |
| 16 | *(İsteğe bağlı)* proje aboneliği: bildirim Worker'ı — kapı çalıştıktan **sonra** | §A.14 | `proje_takip` `durum` yanıt verir |

Maliyet: Workers Paid taban ücreti sabittir; arşiv kalemleri ve köprü Container süresi kullanıma göre faturalanır. Dahil kotanın üstündeki kalemler ve kod tavanının **dışında** kalanlar §D.1'de, ham depo saklama politikası §D.7'dedir.

## A. Kurulum (workers.dev)

### A.1 Gereksinimler

- Bir Cloudflare hesabı, **Workers Paid** planında (5 $/ay taban). Hesapta Workers, Durable Objects, KV, R2, D1, Vectorize, Queues, Workers AI / AI Gateway ve (TLS köprüsü için) Containers kullanılır. Plan gerekçesi: Containers ücretli plan ister (Cloudflare Containers belgesi ve fiyat sayfası, 2026-12-21'de okundu); arşivin boyutları (D1 tavanı 7,5 GiB, ≈ 290 bin vektör) ücretsiz planın D1 (5 GB) ve Vectorize (5 milyon boyut) sınırlarına sığmaz. Planı ve kotaları panelden denetleyin; kalemlerin dahil kotası ve aşım fiyatları §D.1'dedir.
  Hesabın `workers.dev` alt alanı kayıtlı olmalıdır: panelde *Workers & Pages* sayfasında görünür.
  R2'yi panelde bir kez etkinleştirin (*Storage & databases → R2 → Overview*; ödeme adımını tamamlatır, dahil kotanın içinde ücret alınmaz). Etkin değilse §D.2'deki `r2 bucket create` hata verir.
- **Docker** (yalnız TLS köprüsünü deploy eden makinede; §A.12): `wrangler deploy` köprünün Container görüntüsünü yerelde derler, bu yüzden Docker Desktop (ya da uyumlu bir motor) **çalışır** olmalıdır. Denetim: `docker info` hata vermemeli (Docker çalışmıyorsa komut takılır ya da «Cannot connect to the Docker daemon» der). Taban görüntü (`node:22.x.y-bookworm-slim`; tam etiket ve özet `Dockerfile`'dadır) Docker Hub'dan çekilir. Köprü istemiyorsanız Docker gerekmez (**köprüsüz yol**, §A.12).
- `/authorize` için Cloudflare **Zero Trust** (Free planı: ≤ 50 kullanıcı; açılış ekranı ödeme yöntemi ister ama Free planda ücret alınmaz). Ürün dışarıya açılana kadar Zero Trust kurmak istemiyorsanız §A.10'daki geçici yolu izleyin.
- **Node.js 24.15.0** ve `gateway/` bağımlılıkları: `cd gateway && npm ci`. Sürüm tek değerdir: `.nvmrc`, `gateway/package.json` `engines` ve CI aynı sürümü söyler (bir test denetler), testler bu sürümle koşulur. Başka bir sürümde `npm ci` `EBADENGINE` uyarısı verir ama durmaz; `wrangler` 4.176 en az 22.19 ister. TLS köprüsünün Container görüntüsü bundan ayrıdır (Node 22; §A.12).
- **Python 3.10+** (yalnız §A.10'daki kabul betiğini koşturmak için; ek paket gerekmez).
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
4. `triggers.crons` içindeki **ilk** ifadeye (`17 6 * * *`) kendi dakikanızı yazın: `<dakika> <saat> * * *`. `<dakika>` 0–59 arası kendi sayınız, öbür üç Cron'un dakikaları dışında; `<saat>` 3–20 arası (UTC). Burada hazır örnek yoktur: herkes onu kopyalardı, bütün kurulumlar aynı dakikada giderse kaynak siteler topluca engelleyebilir. Öbür üç ifadeyi değiştirmeyin: kod onları yazıldığı gibi tanır;
5. **KV için `id` yazmayın:** `wrangler deploy` KV kaynaklarını kendisi açar (otomatik sağlama). Wrangler kimlikleri bir yapılandırma dosyasına yazmayı önerirse **yalnız yerel kopyaya** yazılmasını kabul edin (`-c wrangler.yerel.jsonc` verdiğiniz için hedef budur); izlenen `wrangler.jsonc`'yi değiştirmeyin.

- `gateway/wrangler.yerel*.jsonc` `.gitignore`'dadır: `git status` bu dosyayı **göstermez**. Doğrulamak için `gateway/` dizininde `git check-ignore -v wrangler.yerel.jsonc` (kural satırını yazar). Dosya hesap kimlikleri taşır ve `UA_ILETISIM` kişisel olabilir: yedeğe, paylaşıma ve ekran görüntüsüne girmesin.
- Bu kopyayı `-c` (`--config`) bayrağıyla verin (`wrangler deploy --help`: `-c, --config  Path to Wrangler configuration file`; her `wrangler` komutunda geçerlidir): `npx wrangler deploy -c wrangler.yerel.jsonc ...` (§A.6–§A.7). `wrangler secret put` Worker adını (`ustaz-hukuk`) yalnız bulmak için yapılandırma okur; izlenen dosyayla da çalışır, `-c` vermeniz gerekmez.
- İzlenen `wrangler.jsonc` depodan güncellenince (`git pull`) önce yerel kopyanın eskisini saklayın (eski sürüme dönüş ona dayanır: §D.8), sonra kopyayı **yeniden oluşturup** (yukarıdaki türetme + 1–4. maddeler) kendi değerlerinizi tekrar yazın; kopya kendiliğinden güncellenmez. Bayat kopya tehlikelidir: eski bir kopyayla deploy, hata vermeden **arşivsiz, köprüsüz ya da OAuth hız sınırsız** bir kapı yayına alır (sonradan eklenen Cron'lar, kuyruk tüketicisi, servis bağlaması ya da `ratelimits` bağlaması sessizce düşer; kvkk `ayristirma/kopru_yok` verir). `OAUTH_HIZ_SINIRI` bağlaması kodda isteğe bağlıdır (`env.ts`): kopyada yoksa kapı hata vermez, `/oauth/register` ve `/oauth/token` hız sınırını **sessizce kaybeder** (bir güvenlik denetimi kalkar). Eski bir kurulumdan geliyorsanız kopyada `vpc_services` bölümü varsa silin (kapıda artık VPC bağlaması yoktur).
- İzlenen dosyada bir Workers `ratelimits` (hız sınırı) bağlaması varsa (`/oauth/*` yolları için; §A.7), `namespace_id` değeri **hesabınızdaki** başka bir Worker'ın hız sınırıyla aynı olmamalıdır: aynı `namespace_id`'yi kullanan bağlamalar sayaçları paylaşır (Cloudflare Rate Limiting belgesi). Çakışma varsa yalnız yerel kopyada değiştirin.

**Zamanlanmış işler kime gider.** Hepsi sizin iletişim adresinizle çıkar; saatler UTC'dir (İstanbul: +3).

| Cron | Ne yapar | Dışarı giden istek |
|---|---|---|
| `17 6 * * *` (kendi dakikanız) | Günlük kaynak denemesi | etkin her kaynağa bir deneme sorgusu; geçici hatada bir kez daha |
| `30 0 * * *` | Vektörü yarım kalan belgeler, değişiklik takibi, kaynak nöbeti | takip: gecede en çok 10 istek, en çok 5'i Resmî Gazete'ye, en çok 3'ü mevzuat.gov.tr'ye (yönetmelik ve tebliğ metni), kalanı Bedesten'e; nöbet: Bedesten'e en çok 20 istek |
| `3,13,23,33,43,53 * * * *` | Vektör kuyruğunu doldurur; açıldıysa Resmî Gazete dizinini geriye doldurur | kaynak sitelere istek yok (dizinin geriye doldurması açılırsa: Resmî Gazete'ye geceye yayılmış liste istekleri) |
| `50 2 * * *` | Makale künyeleri (§D.10) | ayda bir gece Crossref ve DOAJ'a, en çok 10 dakika; öbür geceler OpenAIRE'ye en çok 40 istek |

Değişiklik takibi kurduğunuz günden değil, 1 Aralık 2026'dan başlar ve birikmiş günleri gecelere yayar: altı ay sonra kurulan kapı bugüne yaklaşık 50 gecede yetişir (hesap). O zamana kadar `mevzuat_takip` yalnız gelinen güne dek bakmış olur; günü `kaynak_saglik` gösterir (`takip.son_gun`).

**Yönetmelik ve tebliğ dizini.** `mevzuat_getir`, yönetmelik ya da tebliğ metnine işlenmiş son değişiklikten düne kadarki her günün Resmî Gazete listesine bakıldıysa ve adını anan kalem yoksa `metin_eski_olabilir` uyarısını kaldırır. Dizin (`arsiv-sicak`, göç `0005_rg_dizini.sql`: deploy öncesi uygulayın, §D.3) gece takibinin okuduğu listelerle dolar; yalnız yönetmelik ve tebliğ başlıkları saklanır. Geriye doldurma (1 Ocak 2019’a dek) **kapalı** gelir: açmak Resmî Gazete’ye giden istek sayısını artırır. Açmak için yerel kopyanın `vars`’ına `"RG_GERI_DOLDURMA_GECELIK": "250"` yazıp yeniden yayımlayın (gecelik sayfa; en çok 250). 250 ile yaklaşık iki haftada biter. Açılırsa on dakikalık cron, yalnız UTC 19.00–23.59 ve 02.00–04.59 arasında, uyanış başına en çok 10, gecede en çok o kadar ek liste ister (3 saniyede en çok bir); ilk engelde, art arda iki hatada ya da D1 kotasında o gece durur.

**Güncelleme.** Kapıyı 13 Haziran 2027'ye kadar güncelleyin (depoyu çekip yeniden yayımlayarak): sürelerin doğrulaması 180 gün geçerlidir, o günden sonra `hesapla` hiçbir süre için tarih vermez (`kural_bayat`).

**Bağlama denetimi (her yeniden oluşturmadan sonra, deploy'dan ÖNCE).** İki adımdır; ikisi de hesaba dokunmaz ve ağa çıkmaz.

**1. Ad karşılaştırması: `npm run yapilandirma-esitligi`.** Git dışı yerel kopyaları (`wrangler.yerel.jsonc` ve içe aktarma Worker'ı kullanıyorsanız `wrangler.yerel-ice-aktarma.jsonc`) izlenen dosyalarıyla karşılaştırır; olmayan kopyayı atlar. Bağlama ve değişken **adlarını** (KV, R2, D1, Vectorize, `AI`, kuyruk üreticileri ve tüketicisi, Durable Object'ler, servis, `ratelimits`, Workflow, Container, `vars` adları), paketleme ayarlarını (`rules`, `alias`, `minify`), Cron sayısını ve ifadelerini (ilk Cron'un dakikası ve 3–20 arasındaki saati sizin seçiminizdir, fark sayılmaz) ve `vars.ORTAM` değerini karşılaştırır; fark varsa yalnız «farklı: cron» ya da «farklı: ORTAM» yazar ve çıkış kodu 1 olur (`ORTAM`'ı yerel kopyaya yazmayın, yayında `--var` ile verin); **hiçbir değer yazmaz** (`UA_ILETISIM`, `database_id` gibi değerler çıktıya girmez). Kopyada eksik olan (izlenen dosyada var, kopyada yok: deploy bunları **sessizce düşürür**) her ad listelenir ve çıkış kodu 1 olur; eşitse «eşit» yazar ve çıkış kodu 0'dır. Köprüsüz kurulumda tek beklenen eksik `TLS_KOPRUSU`'dur (§A.12).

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
grep -n '"triggers"' wrangler.yerel.jsonc     # tek satır, dört Cron ifadesi: kendi dakikanız, "30 0 * * *", "3,13,23,33,43,53 * * * *", "50 2 * * *"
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
| `RG_GERI_DOLDURMA_GECELIK` | İsteğe bağlı: Resmî Gazete’nin eski günlük listelerinden gecede okunacak sayfa, en çok 250. Yazılmazsa iş kapalıdır (§A.4, yönetmelik ve tebliğ dizini). |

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

Çıktının sonunda `workers.dev` adresi, dört Cron (günlük denemenin sizin yazdığınız dakikası, `30 0 * * *`, `3,13,23,33,43,53 * * * *`, `50 2 * * *`), iki kuyruk üreticisi ve bir kuyruk tüketicisi yazmalıdır. `Worker Startup Time` 1 sn'nin altında olmalıdır.
Ölçümü `npm run paket-denetimi -- --kontrol` verir. 27 Aralık 2026'da toplam yaklaşık 6.050 KiB'dir (sınır 29 Aralık 2026'dan beri 6.800 KiB: gövde resmi modülü ayrı yüklenir; sınırı aşan katkı CI'da düşer). Eski yayınlar: ilk yayında (2026-12-22) paket gzip ile 1.574 KiB, başlangıç süresi 515 ms. 2026-12-23'te paket 8.160 KiB, gzip ile 1.793 KiB (`a885e676`); o günkü yayınlarda başlangıç süresi 335–607 ms (`a885e676`da 527 ms). `hesapla` aracının süre kataloğu pakete gömülüdür; onu taşıyan ilk yayında (2026-12-24, `3fc31957`) paket 8.527 KiB, gzip ile 1.876 KiB, başlangıç süresi 414 ms.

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

**Hız sınırı.** `/oauth/register` (dinamik istemci kaydı) ve `/oauth/token` kimlik doğrulamasızdır. `workers.dev` adresinde Cloudflare WAF hız sınırı kuralı **tanımlanamaz**; bu yüzden kapı bu iki yolu kodda, Workers `ratelimits` bağlamasıyla IP başına küçük bir sınırla korur (aşımda `429`). IPv6 istemcileri tek adresle değil `/64` önekiyle sayılır: aynı `/64` içinde adres değiştirmek sayacı sıfırlamaz. Bağlama eksikse sınır uygulanmaz ve kapı bunu günlüğe bir kez `hiz_siniri_baglamasi_yok` olayıyla yazar (`npx wrangler tail`). Bağlama panelde görünmez, ek ücreti yoktur. Sınır istemci kaydı denetiminden önce gelir: reddedilen kayıtlar da sayılır. Kayıtlar 90 günde silinir. İki uçta da gövdesi 16 KiB'ı aşan istek `413` alır, KV'ye yazılmaz.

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

Arıza anında sırayla ne yapılacağı (bozuk yayın, veri kaybı, sızan anahtar, kapanan kaynak): [`ariza.md`](ariza.md).

| Belirti | Olası neden |
|---|---|
| Araçlar `ayristirma` / `yapilandirma` döner | `UA_ILETISIM` boş, verilmemiş ya da parantez/satır sonu içeriyor (§A.3). Deploy'da `--var` unutulmuş olabilir: verilmeyen değer boş yer tutucuya döner. |
| Araçlar `kaynak_aktif_degil` / `izin_bekliyor` döner | İlgili manifestin `durum`'u `aktif` değil (yukarıdaki not): kapı o kaynağa hiç istek atmaz. |
| `hiz_siniri`, `insan_dogrulamasi`, `http_403`/`http_418`/`http_428` | Kaynak sizi yavaşlatıyor ya da durduruyor: kova devresi en az 120 sn açılır (`baglanti_kesildi`: en az 30 dk). Beklemeyi atlatmaya çalışmayın (§B). `kaynak_saglik` aracı hangi kovanın açık olduğunu ve nedenini gösterir. **İstisna:** `sorgu_yorumu.notlar` içinde `ayrinti.<kaynak>: jeton_yok` ya da `ayrinti.<kaynak>: kuyruk_dolu` varsa isteği kaynak değil kapının kendi sırası geri çevirmiştir: istek gitmedi, devre açılmadı. Ardındaki not ne zaman yeniden deneneceğini söyler. |
| `tls` | Kaynağın sunucu sertifikası doğrulanamıyor. Kapıda TLS doğrulaması kapatılamaz; kaynak düzelene kadar bekleyin (§C.1). |
| `ayristirma` / `govde_cok_buyuk` | Kaynak yanıtı 20 MiB tavanını aştı (örn. çok büyük bir PDF); devre açılmaz. |
| `zaman_asimi` / `islem_suresi` | Adaptör çağrısı 45 sn'lik toplam sınırı aştı; devre açılmaz. |
| MCP istemcisi 401 `invalid_token` | `MCP_RESOURCE`, istemcinin bağlandığı adresle uyuşmuyor (§A.5). |
| Geliştirme anahtarıyla 401 (anahtar doğru görünüyor) | `GELISTIRME_API_ANAHTARI` 32 karakterden kısa (sessizce reddedilir, §A.10 adım 1), `ORTAM` tam olarak `gelistirme` değil, ya da secret hiç verilmemiş. Anahtarı §A.10 adım 1'deki komutla yeniden üretip `wrangler secret put` ile verin. |
| `/authorize` 403 | `ACCESS_TAKIM_ALANI`, `ACCESS_AUD` ya da `SAHIP_EPOSTA` boş/yanlış, ya da `/authorize` Access uygulaması yok (§A.7). |
| `POST /oauth/register` 403 `access_denied` | Access yapılandırılmamış (§A.7). Geçici yayında (§A.10) beklenen davranıştır: istemci kayıt yerine geliştirme anahtarıyla bağlanır. |
| `wrangler deploy` «kaynak yok» türünde hata verir (D1, kuyruk, R2 kovası ya da servis bağlamasının hedef Worker'ı) | Kurulum sırası bozulmuş: eksik kaynağı §D.2'de (kaynaklar) ya da §A.12'de (köprü) açıp yeniden deploy edin. |
| Deploy hatasız bitti ama arşiv ya da kvkk yok (`kopru_yok`, dörtten az Cron, kuyruk tüketicisi yok) ya da OAuth uçlarında hız sınırı çalışmıyor (tek bağlantıyla yinelenen `/oauth/token` hiç 429 vermiyor: §A.9, 7. madde; kuru koşu listesinde `env.OAUTH_HIZ_SINIRI` yok; günlükte `hiz_siniri_baglamasi_yok`) | Bayat yerel kopya: §A.4'teki bağlama denetimini (`npm run yapilandirma-esitligi` ve liste farkı) çalıştırın, kopyayı izlenen dosyadan yeniden türetin. |
| kvkk `ayristirma` / `kopru_yok` | Kapıda `TLS_KOPRUSU` bağlaması yok: köprü deploy edilmemiş ya da kopya köprüsüz (§A.12). Düz `fetch`'e düşülmez (o sitede 526 alırdı). |
| kvkk `tr_isci_cevrimdisi` (köprü ayrıntı kodu `kopru_isinma`, `kopru_hazir_degil`, `kopru_mesgul`) | Köprü katmanı geçici olarak yanıt vermiyor: Container soğuk başlıyor (ilk ≈ 30 sn içindeki bağlantı hataları `kopru_isinma` olarak bildirilir), hazır değil ya da meşgul. **Normaldir ve kaynak devresini AÇMAZ** (kaynak suçlanmaz): birkaç saniye sonra **bir** kez yeniden deneyin; hızlı arka arkaya çağrı yapmayın (kvkk hız sınırı geçerlidir). Süren `kopru_hatasi`/`kopru_erisilemedi` köprünün deploy durumunu denetletir (§A.12). |
| kvkk ilk çağrı ya da ilk kanarya zaman aşımına düşer / `baglanti_kesildi` | Uyanan Container'ın internet çıkışı birkaç saniye geç açılır (2026-12-28 ölçümü: ilk istek 2,8 sn'de `kopru_ag_yok`, uyanıkken 1,5 sn'de yanıt). Kapı bu hatada kendisi en çok üç kez, askıda kalan ilk istekte bir kez yeniden dener; hepsi köprülü kaynağa tanınan 30 sn içindedir (`toplu_sorgu` içinde 20 sn). Yine de düşerse köprü 30 sn'de hazır olamamış ya da site yavaştır. Yanıt, bir dakika içinde bir kez daha denenmesini söyler (Container boşta 2 dakikada durur); köprüyü deploy ettikten sonra bir kez ısıtın ve sonraki çağrıyı deneyin (§A.12); `baglanti_kesildi` (kaynağın bağlantıyı gerçekten kesmesi) devreyi ≥ 30 dk açar, hemen yeniden denemeyin (§B). |
| Köprülü kaynakta `zaman_asimi` / `kopru_zaman_asimi_<evre>` | 12 sn'lik süre hangi evrede doldu: `dns` ad çözülmedi; `tcp` bağlantı kurulamadı; `tls` el sıkışma yanıtsız; `yanit` istek gitti, başlık gelmedi; `govde` başlık geldi, gövde bitmedi. Köprünün `kopru_hata` satırı (`npx wrangler tail`) Container'ın ne kadardır ayakta olduğunu ve konum kodunu da yazar. Evresiz `kopru_zaman_asimi`: köprü eski sürümde ya da yanıt kapıya yetişmedi. |
| kvkk `ayristirma` / `kopru_ua_ascii_degil` | `UA_ILETISIM` yazdırılabilir ASCII dışı karakter (ğ, ç, ş …) taşıyor; köprü bunu `gecersiz_ua` ile reddederdi, kapı çağrıyı köprüye göndermeden bildirir. İletişim adresini ASCII yazın (IDN için punycode); §A.3. |

### A.9 İlk canlı denemede doğrulanacaklar

Testler hiçbir canlı siteye çıkmaz: kaynaklar **sahte `fetch`/adaptörlerle**, Cloudflare servisleri yerel Miniflare ile sınanır. Bu yüzden her yeni kurulumda, §A.8'in ardından, aşağıdakileri bir kez canlıda deneyin.
«Canlıda» satırları ana kurulumda **22 Aralık 2026**'da görüleni yazar; sonradan görülenin tarihi yanındadır. «Canlıda denenmedi» diyen yer orada da açıktır.

1. **`UA_ILETISIM` deploy'a ulaştı mı?** Küçük bir `karar_ara` sorgusu çağırın. Beklenen: `ayristirma` / `yapilandirma` **değil**. Görürseniz §A.3'e dönün.

   *Canlıda:* ilk sorgu `sonuc_var` döndü.
2. **Kaynaklara Cloudflare çıkışından erişiliyor mu?** Etkin her kaynağa tek çağrı yapın: Bedesten için 1. maddedeki sorgu, AYM için `karar_ara` (`mahkeme_duzeyi: ["anayasa"]`), KVKK için 5. madde, Resmî Gazete için `resmi_gazete_ara` (`tarih: "2026-12-18"`), Reklam Kurulu, Rekabet Kurulu ve SPK için `sorgu` yazmadan birer `kurum_karari_ara` (`kurum: "reklam"`, `"rekabet"`, `"spk"`); `cigm`, `higm`, `bilirkisilik`, `arabuluculuk`, `hsk`, `yuksekogretim`, `csgb`, `rtuk`, `tbb`, `tihek`, `kgk`, `bedk`, `giresunvalilik`, `mersinvalilik`, `sanliurfavalilik`, `bursabelediye`, `kayseribelediye`, `gaziantepbelediye`, `denizlibelediye`, `btk`, `tcmb`, `bddk` ve `sayistay` için de öyle; `ab_baskanligi`, `disisleri_arsiv`, `cte_istatistik`, `izmir_acik_veri`, `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam`, `ankara_meclis` ve `clout` için `sorgu`suz birer `resmi_veri` (`kaynak: "ab_baskanligi"` …), `hcch`, `untc` ve `cellar` için kimlikle birer `resmi_veri` (`kimlik: "hcch:24"`, `kimlik: "untc:IV-4"`, `kimlik: "cellar:32016R0679"`), `tbmm` için sorguyla (`sorgu: "anayasa"`); Uyuşmazlık Mahkemesi için `karar_ara` (`mahkeme_duzeyi: ["uyusmazlik"]`; künye gelir, süzülmüş metni `karar_getir` verir); AİHM için `karar_ara` (`mahkeme_duzeyi: ["aihm"]`). mevzuat.gov.tr yalnız yedektir, olağan bir çağrıda sorulmaz. Beklenen: sonuç. `baglanti_kesildi` görürseniz kova devresi ≥ 30 dk açılır; **hemen yeniden denemeyin** (§B).
   Kalıcı gözlem `kaynak_saglik`'tir. Bu araç kaynaklara istek atmaz; yalnız son kanaryayı (4. madde) ve devre durumunu okur. Alan yazılmazsa yalnız sorunlu ya da kanıtsız kaynakları ve arşivi verir, sağlıklıların sayısını notta söyler; tam liste `kaynak="hepsi"` ile, tek kaynak adıyla (`kaynak="aym"`) istenir. İlk kanaryadan önce `kanarya_yok` uyarısı verir: o zamanki `saglikli` kanıtsızdır.

   *Canlıda:* Bedesten, AYM ve KVKK yanıt verdi. Resmî Gazete ve mevzuat.gov.tr 23 Aralık 2026'da açıldı ve aynı akşam kapıdan denendi: 18 Aralık 2026 fihristi 13 kalem ve günün PDF'iyle geldi, ilk kalemin metni okundu; mevzuat.gov.tr var olmayan bir kanun adına hatasız «sonuç yok» dedi (sonuç getirdiği bir arama canlıda henüz görülmedi). Ölçüm Worker'ının aynı Cloudflare çıkışından aldığı yanıtlar: `docs/olcum/2026-12-23-kaynak-acma.md`. Reklam Kurulu, Rekabet Kurulu ve SPK 25 Aralık 2026'da kapıdan denendi, üçü de yanıt verdi; sonuçlar: `docs/yayin-notlari.md` §2.1. SPK bülteninin süzülmüş metni 27 Aralık 2026 tarihinde açıldı, o denemede yalnız künye geliyordu; Reklam Kurulu'nun metni 26 Aralık 2026'dan beri kişi adları gizlenerek verilir. Ondan sonra eklenen dokuz kurum ve Uyuşmazlık Mahkemesi 25 Aralık 2026, 22:22'de yayımlandı; tek tek sonuçları buraya yazılmadı (ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-2-denemesi.md`). Uyuşmazlık Mahkemesi'nin on eski kararı kapıdan okundu, birinde açık kişi adı görülünce metni kapatıldı; 26 Aralık 2026'da yeni süzgeçle açıldı. Üçüncü grubun yirmi dört kaynağı 26 Aralık 2026'da kapıdan denendi, hepsi listesini ve bir belgesini ya da künyesini verdi: `docs/yayin-notlari.md` §2.3 (yayından önceki ağsız ölçüm: `docs/olcum/2026-12-25-yeni-kaynaklar-3-denemesi.md`).
3. **Büyük belgeler sınırlara sığıyor mu?** Ayrıştırma (HTML → metin, PDF → metin) kova bekçisi Durable Object'inin içinde çalışır; Workers'ın bellek ve CPU sınırlarına tabidir. Uzun bir kanunu bütünüyle okutun: `mevzuat_getir`, `mevzuat_no: "6102"`, `depth: "skeleton"` (`madde` verilmeyince kapı kanunun tam metnini işler). Beklenen: sonuç ya da sabit bir hata kodu (`govde_cok_buyuk`, `zaman_asimi`). Worker'ın bellek aşımıyla düşmesi bir kapı hatasıdır, bunu bildirin.

   *Canlıda:* tam metin (≈ 4 MB) işlendi. Çağrı 7–9 sn sürdü, bekçinin CPU süresi en çok 281 ms oldu. Resmî Gazete fihristi 23 Aralık 2026'da okundu (2. madde); PDF kaleminin metni canlıda denenmedi.
4. **Günlük kanarya cron'u çalışıyor mu?** Deploy'dan sonra, §A.4'te yazdığınız dakika ilk geldiğinde (değiştirmediyseniz 06:17 UTC, İstanbul 09:17) `kaynak_saglik` (`kaynak="hepsi"`) çıktısında `son_kanarya.zaman` güncellenmelidir. Beklenen: etkin kaynaklar `saglikli`, kaynaklar için uyarı yok. Arşivin iki uyarısı yeni kurulumda olağandır: `arsiv_bos` (arşiv 15. adımda ya da okunan belgelerle dolar) ve `takip_geride:<gün>` (gece takibi eski günleri birkaç gecede okur); ikisi de geçer (§D.11). Bir kaynak `bozuk` çıkarsa nedeni `son_kanarya.neden`dedir (§B, «Kanarya nedeni»). Kanarya kaynağın yalnız arama ya da liste işlemini sınar: `saglikli`, belge metninin de okunduğunu göstermez.
   Geçici bir hatada (zaman aşımı, köprü ısınması, `http_5xx`, kapının kendi sırasının reddi) kanarya 60 sn sonra **bir kez** yeniden dener. Kaynak `Retry-After` ile 60 sn'den uzun süre istediyse denemez; sonuç ertesi güne kadar `erisilemedi` kalır.

   *Canlıda:* ilk koşu üç etkin kaynağı da `saglikli` buldu (AYM 0,7 sn, Bedesten 1,0 sn, KVKK 4,6 sn). Yeniden deneme canlıda görülmedi.
5. **TLS köprüsü uçtan uca çalışıyor mu (kvkk)?** `kurum_karari_ara` ile (`kurum: "kvkk"`) tek bir arama çağırın. Beklenen: künyeli sonuç; `kopru_yok` (bağlama yok, §A.8) ya da zaman aşımı **değil**. İlk çağrı soğuk Container yüzünden zaman aşımına düşerse birkaç dakika sonra **bir** kez daha deneyin; hızlı arka arkaya çağrı yapmayın (kvkk hız sınırı geçerlidir). Köprüsüz kurulumda bu madde atlanır ve kvkk `bozuk` görünür (§A.12).

   *Canlıda:* ilk çağrı 6,5 sn'de, ikincisi 1,7 sn'de yanıt verdi; kaynak 351 karar bildirdi.
6. **Arşiv canlıda çalışıyor mu?** Gerçek D1, Vectorize ve Queues'ta şunlara bakın:
   - (a) FTS5 göçü ve tetikleyiciler hatasız uygulandı (§D.3).
   - (b) Canlıdan okunan bir karar ya da kanun maddesi arşive giriyor: `kaynak_saglik`'in `arsiv` bölümünde `sicak_parca` artar, `vektor_bekleyen` sonunda düşer; aynı kararın sonraki okuması arşivden gelir.
   - (c) `arsiv.dlq` sayısı okunuyor. `null` ve `dlq_sayisi_okunamadi` notu görürseniz `metrics()` çalışmıyor demektir (§D.2 notu).
   - (d) `kaynak_saglik` (`kaynak="arsiv"`) `arsiv_olu_ileti` uyarısı vermiyor.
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
export GELISTIRME_API_ANAHTARI="$(node -p "require('crypto').randomBytes(48).toString('base64url')")"
```

```powershell
# Windows PowerShell
$env:GELISTIRME_API_ANAHTARI = node -p "require('crypto').randomBytes(48).toString('base64url')"
```

(Kod, **32 karakterden kısa** anahtarı SESSİZCE reddeder: `GELISTIRME_API_ANAHTARI` kısaysa doğru anahtarı sunsanız da istek 401 alır ve kapı kapalı kalır; sabit `GELISTIRME_ANAHTARI_ASGARI_UZUNLUK`, `src/erisim.ts`. 48 baytın `base64url` yazımı 64 karakterdir, sınırı rahatça geçer. Kısa/tahmin edilebilir bir anahtar kullanmayın.)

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
# depo kökünden (gateway/ içindeyseniz önce: cd ..)
export HUKUK_MCP_TOKEN="$GELISTIRME_API_ANAHTARI"
python tools/kabul/kabul.py --mcp-url https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

```powershell
# depo kökünden (gateway/ içindeyseniz önce: cd ..)
# Windows PowerShell
$env:HUKUK_MCP_TOKEN = $env:GELISTIRME_API_ANAHTARI
python tools/kabul/kabul.py --mcp-url https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

**Kabul betiği ne yapar** (`python tools/kabul/kabul.py --help` bayrakların tam listesini verir). Betik kapıya bir MCP istemcisi olarak bağlanır; kaynak sitelere **doğrudan istek atmaz** (K2'nin gerçek sorgularını kapı atar, kendi hız sınırı ve devre kesicisiyle). TLS doğrulaması her zaman açıktır; düz `http` yalnız loopback adreslerinde kabul edilir. Her madde `GECTI`, `KALDI`, `ELLE` ya da `DOGRULANMADI` sonucu verir:

| Madde | Ne sınanır | Bugünkü beklenen sonuç |
|---|---|---|
| K1 | `tools/list` ≡ `contract/araclar.json` (ad + `inputSchema`) | `GECTI` |
| K2 | **Aktif** kırk sekiz kaynakta (`bedesten`, `aym`, `hudoc`, `btk`, `tcmb`, `bddk`, `sayistay`, `kvkk`, `resmi_gazete`, `mevzuat_gov`, `reklam`, `rekabet`, `spk`, `uyusmazlik`, `cigm`, `higm`, `bilirkisilik`, `arabuluculuk`, `hsk`, `yuksekogretim`, `csgb`, `rtuk`, `tbb`, `tihek`, `kgk`, `bedk`, `giresunvalilik`, `mersinvalilik`, `sanliurfavalilik`, `bursabelediye`, `kayseribelediye`, `gaziantepbelediye`, `denizlibelediye`; `resmi_veri` ile `tufe`, `ab_baskanligi`, `disisleri_arsiv`, `cte_istatistik`, `hcch`, `untc`, `cellar`, `clout`, `tbmm`, `izmir_acik_veri`, `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam`, `ankara_meclis`) gerçek sorgu **canlıdan** künye + resmî bağlantı döndürür (arşivden gelen künye sayılmaz) | `kvkk` için köprü deploy edilmiş olmalıdır (yoksa `KALDI`, §A.12). `mevzuat_gov` yalnız yedektir: Bedesten sonuç verdiyse sorulmaz ve vaka **`DOGRULANMADI`** olur; sorulup yanıt vermezse `KALDI`. `yargitay` (`kapali`) sorgulanmaz. `kvkk` ve sonraki kurumlar için `sorgu`suz birer `kurum_karari_ara`, resmî veri kaynakları için birer `resmi_veri` (`hcch`, `untc` ve `cellar`da `kimlik`, `tbmm`de `sorgu` ile), etkinse `uyusmazlik` için bir `karar_ara` çağrılır (§A.9 madde 2). Ardından `rtuk`, `tbb` ve etkinse `uyusmazlik` hiçbir kararda geçmeyen bir sözle birer kez daha aranır (kaynaklara en çok 5 istek): 0 sonuç ya da `filtre_yok_sayildi` uyarısı `GECTI`, uyarısız sonuç `KALDI`'dır (site aramayı uygulamıyordur). `rtuk` ve `tbb`'ye birer çok sözcüklü konu da sorulur (en çok 3 istek daha): ilk kararın künyesi konuyu yan yana taşımıyorsa **`ELLE`**'dir, raporda kimliği yazan kararın metnine bakın. Asıl sorgu bu uyarıyı taşırsa vaka **`DOGRULANMADI`** olur. `reklam` ve sonrakilerden biri ya da `uyusmazlik` depodaki manifestte `aktif` değilse o satır atlanır: kapıya sorulmaz, atlandığı yazılır ve vaka **`DOGRULANMADI`** olur |
| K3 | Kapalı kaynakların (`gib`, `kik`, `seddk`) hata yolu **canlıda**: `kaynak_erisilemedi` + doğru sebep + `kaynak_kapali`, asla `sonuc_yok`; kaynağa istek gitmez | üç kapalı kaynak vakası `GECTI`. Kaynak **arızası** vakaları (`tls_ariza`, `429`, `captcha`, `dns`, `tr_isci_cevrimdisi`) canlıda üretilemez (gerçek kaynak bozulmaz ya da engellenmek istenmez): **`DOGRULANMADI`**; kapıdaki vitest testleriyle sınanır, canlı kanıt değildir |
| K4 | CI'daki TLS-kapatma deseni taraması (`.github/k4-desenler.txt`) 0 eşleşme verir; kapıya bağlanmaz, depo kökünü tarar (`--depo-koku`) | `GECTI` |
| K5 | 20 eşzamanlı Bedesten sorgusu; kapı günlüğünde bekçinin gönderimleri arası ≥ 3,5 sn ve jeton sınırı (§B) aşılmamış | En çok 7 sorgu kaynağa gider, gerisi hemen `hiz_siniri` / `jeton_yok` alır. Pencerede devre açıldıysa ya da sorgular hemen geri çevrilmeyip sırada tutulduysa **`DOGRULANMADI`**. `--tail-dosyasi` verilmezse **`DOGRULANMADI`** (20 sorgu atılmaz) |
| K6 | Bağlanan ajan uçtan uca | `ELLE` (betik yalnız talimat yazdırır) |
| K7 | Sonuç beklenmeyen bir sorgunun metni (nonce) kapı günlüğüne sızmaz | K5'ten önce koşar. Sorgu Bedesten'e, AYM'ye, etkinse Uyuşmazlık Mahkemesi'ne ve AİHM'e gider; biri bile kapıda kaldıysa (devre açık ya da jeton yok) **`DOGRULANMADI`** ve nedeni yazılır; sonra `--sadece K7` ile yineleyin. `--tail-dosyasi` verilmezse **`DOGRULANMADI`** |

Hız sınırına takılan K2 ve K7 sorgusu bir kez 60 sn beklenip yinelenir; koşu birkaç dakika uzayabilir. K5'i tek başına ya da yeniden koşmadan önce son Bedesten isteğinin üstünden 2 dakika geçsin: boşalan jeton kovası ≈ 110 sn'de dolar (§B). Son koşunun sonuçları: `docs/yayin-notlari.md` §5.

**K5 ve K7 için kapı günlüğü.** Bu iki madde `wrangler tail` çıktısını okur ve onu **`--tail-dosyasi`** ile alır. Ayrı bir terminalde, **kabul betiğinden önce** başlatın ve betik bitene kadar açık tutun:

```sh
cd gateway
npx wrangler tail --format json > tail.txt
```

```sh
# depo kökünden (gateway/ içindeyseniz önce: cd ..)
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

**OAuth kullanıyorsanız (`ORTAM=uretim`) verilmiş belirteçler ayrıca iptal edilir.** Bilgisayarınız çalındıysa ya da bir istemciden şüpheleniyorsanız Access oturumunu kapatmak ve geliştirme anahtarını değiştirmek yetmez: kapı belirteci kendi KV'sinden doğrular, yenileme belirteci onaydan sonra 30 gün geçerlidir. Bütün istemcileri düşürmek için `gateway/` dizininde (`wrangler.yerel.jsonc` kendi yapılandırma dosyanızdır):

```sh
npx wrangler kv key list --binding OAUTH_KV --prefix grant: --remote -c wrangler.yerel.jsonc > ../iptal-grant.json
npx wrangler kv key list --binding OAUTH_KV --prefix token: --remote -c wrangler.yerel.jsonc > ../iptal-token.json
npx wrangler kv bulk delete ../iptal-grant.json --binding OAUTH_KV --remote -c wrangler.yerel.jsonc
npx wrangler kv bulk delete ../iptal-token.json --binding OAUTH_KV --remote -c wrangler.yerel.jsonc
```

Liste `[]` ise silinecek belirteç yoktur. İki dosyayı sonra silin. KV yayılması bir dakika sürebilir; ardından her istemci yeniden onay ister. Komutlar yerel KV ile denendi (27 Aralık 2026), canlı bir OAuth kurulumunda denenmedi. Windows PowerShell 5.1'de `>` dosyayı UTF-16 yazar; orada `| Out-File -Encoding ascii <dosya>` kullanın.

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

- Kapı bu durumda deploy edilir (hedef Worker aranmaz). `egress: kap` olan etkin kaynaklar (bugün kvkk ve bddk) **açık hata** `ayristirma/kopru_yok` verir; sessizce düz `fetch`'e düşülmez (o sitede 526 alırdı ve doğrulamasız bir yol açılmazdı). Diğer kaynaklar etkilenmez.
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

### A.14 Proje aboneliği: bildirim Worker'ı (isteğe bağlı)

**Ne yapar.** `ustaz-hukuk-bildirim` (`gateway/kaplar/bildirim/`) Resmî Gazete'yi günde dört kez okur; projenizin abone olduğu düzenleme değişince projenin GitHub deposuna ve isterseniz programınızın adresine haber yollar. Kurulmazsa kapı eskisi gibi çalışır; `proje_takip` aracı «bildirim Worker'ı kurulu değil» der. Yeni sır, D1 yazımı ya da kuyruk gerektirmez.

**Sıra: kapı → bildirim → kapı.** İkisi birbirine bağlanır: bildirim, gazeteyi yalnız kapının `GazeteKapisi` girişinden okur; kapı, `proje_takip` işlerini `BILDIRIM` bağıyla iletir. Var olmayan Worker'a bağ `wrangler deploy`u düşürdüğü için izlenen `gateway/wrangler.jsonc`te `BILDIRIM` yorum satırıdır.

1. Kapı yayında olsun (§A.6); bu sürüm `GazeteKapisi`ni taşımalıdır.
2. İki adresi komutta verin (sonda `/` yok); depodaki dosyada yer tutucu durur, gerçek adres oraya yazılmaz:

   ```sh
   cd gateway/kaplar/bildirim
   npx wrangler deploy --var KENDI_KOKENI:https://ustaz-hukuk-bildirim.<alt-alanınız>.workers.dev --var KAPI_KOKENI:https://ustaz-hukuk.<alt-alanınız>.workers.dev
   ```

   `KENDI_KOKENI` GitHub kimlik belgesinin hedef kitlesidir: yanlışsa bütün GitHub işleri 401 alır. Adres verilmeden yayımlanan Worker her çağrıda `yapilandirma_eksik` döner. Her yeniden yayında iki `--var` yine verilir.
3. `gateway/wrangler.yerel.jsonc`te `services` dizisindeki `BILDIRIM` satırını açın ve kapıyı yeniden yayımlayın (§A.6). `npm run yapilandirma-esitligi` bu satırı «fazla» diye yazar; beklenen farktır.
4. Denetim: MCP'de `proje_takip` `durum`. İlk okumadan önce `son_okuma` boştur; okumalar 07.10, 13.10, 19.10 ve 23.10'dadır (İstanbul).

Projeyi abone etmek için ajanınıza «bu projeyi mevzuata bağla» deyin; projeye giren dosyalar `tools/proje-takip/`dedir. Kaldırmak için «bu projenin aboneliğini kaldır» deyin.

**Bulut oturumunda.** Bilgisayardaki MCP kaydı bulut oturumuna geçmez: kapıyı claude.ai hesabınıza [özel bağlayıcı](https://claude.com/docs/connectors/custom/add-unlisted) olarak ekleyin (adımlar README'de, «Bulut oturumunda, masaüstünde ve telefonda»). Bulut makinesi geçicidir:

- `docs/hukuk/abonelik.json` commit edilip gönderilmelidir. Sunucu listeyi geri vermez.
- `docs/hukuk/abonelik.yerel.json` `.gitignore`da olduğu için oturumla birlikte kaybolur. Kaybolan yalnız `neden` ve `yerler`dir (satırın gerekçesi ve koddaki yeri); abonelik ve haberler sürer.

**Takip satırını yeniden kurma.**

- *Gerekçesi ve yeri kaybolduysa:* ajanınıza «`abonelik.json`daki her satırın nedenini ve koddaki yerlerini yeniden çıkar, `abonelik.yerel.json`a yaz» deyin. Sunucuya bir şey gönderilmez.
- *Satır listeden düştüyse:* `abonelik.json`un `takip` dizisine geri yazın: `{ "adres": "tr://kanun/6698/m9" }`; kanun dışındaki düzenlemede `ad` da zorunludur. GitHub bağlıysa dosyayı ana dala alın, değilse ajan listenin tamamını `proje_takip` `esitle` ile gönderir. Hangi satırın düştüğü o `esitle` yanıtındaki `cikan` alanında ve dosyanın git geçmişinde görünür.

**Sınırları.**

- Haber aynı gün hedeflidir, dakikasında değildir. Yalnız Resmî Gazete'de yayımlanan değişiklik görülür; KVKK, Reklam Kurulu ve Rekabet Kurulunun yalnız kendi sitelerinde yayımladığı kararlar görülmez.
- Bir kanuna abone olmak, o kanuna dayanan yönetmeliğin **değişikliğini** her zaman yakalamaz: değişiklik yönetmelikleri çoğu kez dayandıkları kanunu yazmaz. İzlemek istediğiniz yönetmeliği adıyla ayrıca ekleyin.
- Gazeteye bildirim için günde en çok 40 istek gider; sığmayan sonraki okumaya kalır ve `durum`da görünür.

**Kaldırma** (canlıda denenmedi). Önce kapıdaki `BILDIRIM` satırını kapatıp kapıyı yayımlayın, sonra bildirim dizininde `npx wrangler delete`. Durable Object ile birlikte abonelikler ve haber geçmişi silinir.

---

## B. İşletme ilkeleri

- **Hız sınırları kaynak (kova) başınadır ve bekçi Durable Object'i tarafından uygulanır.** Değerler manifestlerdedir (`sources/*.yaml`, `hiz`): Bedesten 1 istek / 3,5 sn, AYM 1 istek / sn, KVKK 1 istek / 5 sn, Reklam Kurulu (`ticaret` kovası), Rekabet Kurulu, SPK, RTÜK, Barolar Birliği, HSK, YÖK, Çalışma Bakanlığı, Uyuşmazlık Mahkemesi, AB Başkanlığı, Dışişleri arşivi, Ankara Büyükşehir, TİHEK, KGK, üç valilik, dört belediye, TBMM Kütüphanesi, AB Yayın Ofisi, UNCITRAL (CLOUT), AİHM (HUDOC), BTK, Merkez Bankası, BDDK ve Sayıştay ayrı ayrı 1 istek / 5 sn; Adalet Bakanlığı'nın dört dairesi, BEDK, cezaevi istatistikleri ve dört mahkemenin raporları birlikte (`adalet_gm` kovası, on kaynak) 1 istek / 5 sn; İzmir açık veri ve HCCH ayrı ayrı 1 istek / 10 sn (`robots.txt` öyle istiyor), UNTC de öyle (`robots.txt` 2 sn istiyor, sayfası 3,4 MB); Resmî Gazete + mevzuat.gov.tr (`cumhurbaskanligi` kovası) 1 istek / 3 sn; eşzamanlılık 1.
  Tek çıkış kanalı Cloudflare'dir; **hızı birden çok kurulum, Worker kopyası ya da çıkış yoluyla katlamayın:** kaynaklar sınırı IP başına değil kaynak başına uygular ve bu davranış sizi (ve sonraki kurulumları) engellettirir.
- **Kaynak kapatma.** Kaynağın `sources/<kimlik>.yaml` dosyasında `durum: aktif` satırını `durum: olculecek` yapın, `gateway/` içinde `npm run manifest` ve `npm run araclar-sozlesme` koşturun, kapıyı yeniden yayımlayın. Araç açıklamaları ve sözleşme etkin kaynakları manifestlerden okur, elle değiştirilmez. Testlerin beklediği etkin kaynak listesi tek yerdedir: `gateway/test/etkin-kaynaklar.json`, kaynağın satırını silin.
  Kapalı kaynağa istek gitmez; önbellekteki yanıtları en çok 12 saat içinde silinir. Etkin veri kaynağı hiç kalmazsa `resmi_veri` araç listesinden düşer (22 → 21). Açmak da aynı üç adımdır, ama politika kapısı onaylı izin belgesi, ölçüm raporu ve `kanarya.elle_dogrulandi` ister.
- **`resmi_veri` hukuki dayanak vermez.** Kanun ve karar olmayan resmî verileri okur (uluslararası belge, istatistik, meclis kararı, faaliyet raporu, yayın, veri kümesi); her yanıt bunu yazar. Kaynakları `veri` bölümü olan manifestlerdir. Metni kapalı kaynakta (`genel_adaptor.metin: "yok"`) belge hiç istenmez, künye ve resmî bağlantı verilir.
- **Bedesten'de içtihat araması ile karar metni ortak bir jeton kovasından da harcar** (`hiz.jeton`). Kovada en çok 5 jeton birikir, 22 sn'de bir jeton dolar: sürekli kullanımda **bütün kullanıcılar için toplam dakikada ≈ 3 istek**. Mevzuat istekleri bu kovaya girmez.
  45 sn içinde başlayamayacak istek sıraya alınmaz, hemen `hiz_siniri` döner; sırada 45 sn'yi dolduran istek de geri çevrilir. Notunda `jeton_yok` yazar ve yaklaşık 45 sn sonra yeniden denenmesini söyler (§A.8). Kaynağın sınırı ölçümle bulundu: `docs/olcum/2026-12-22-bedesten-hiz-ve-kapsam.md`.
- **TLS doğrulaması hiçbir yerde kapatılmaz.** Workers `fetch`'inde doğrulama kapatılamaz ve hiçbir kod yoluna doğrulama kapatan ayar eklenmez.
- **CAPTCHA ve WAF aşılmaz.** İşaret görülürse istek durur, sonuç `insan_dogrulamasi` olur ve kovanın devresi açılır (≥ 120 sn; `baglanti_kesildi`'de ≥ 30 dk). Devre kesiciyi atlatmaya, bekleme sürelerini kısaltmaya ya da farklı UA/IP ile yeniden denemeye çalışmayın.
- **`cumhurbaskanligi` kovası bağlantıyı sıfırlıyorsa** (Resmî Gazete ve mevzuat.gov.tr aynı çıkışı birlikte kesebilir) **en az 24 saat bekleyin**, sonra tek bir istekle yeniden deneyin. Bu sürede o kaynaklar devre açık kalır.
- **Süre ve gövde sınırları.** Bir adaptör çağrısı (kova beklemesi, kaynak istekleri ve yerel işleme dahil) en çok 45 sn sürer; tek kaynak isteği 20 sn ile sınırlıdır (TLS köprüsünden giden kaynakta, bugün kvkk, 30 sn: Container'ın açılışı da içindedir, `toplu_sorgu` içinde yine 20 sn; Uyuşmazlık aramasında 35 sn). Aşılırsa çağrı `zaman_asimi` / `islem_suresi` olur.
  Kaynak yanıtlarından en çok 20 MiB okunur (`ayristirma` / `govde_cok_buyuk`; devre açılmaz).
- **Günlüklere sorgu metni, istek gövdesi, URL sorgu dizgisi, başlıklar ve kişi adı girmez.** Kapı çağrı başına yalnız `{zaman, kova, kaynak, islem, olay, durum, sebep?, sure_ms}` gibi sabit alanlar yazar.
- **Workers günlükleri (observability) kapalıdır: bilinçli karar.** `gateway/wrangler.jsonc` bir `observability` bloğu taşımaz (kapı Workers Logs'u açmaz); TLS köprüsünde `observability.enabled: false` yazılıdır. Gerekçe: kalıcı günlük platformu, kapının kendi sabit alanlı satırlarının yanında kütüphane/SDK günlüklerini ve istek adreslerini de saklayabilir; bunlar denetlenemez ve sorgu terimleri taşıyabilir (kapının kendi satırları ise yukarıdaki gibi yalnız sabit alanlardır).
  Canlı izleme için kalıcı olmayan `npx wrangler tail` kullanılır. Panelden de Workers Logs/Traces'i **açmayın**; açıksa kapatın (*Workers & Pages → ustaz-hukuk → Observability*: menü adı sürümden sürüme değişebilir, **doğrulanmadı**; bu depo paneli göremez). Kanarya nedenleri için kalıcı günlük gerekirse bu bir **kullanıcı kararıdır** (sorgu terimi sızıntısı değerlendirilmeden açılmaz).
- **Kanarya nedeni (`neden`).** `bozuk` kanaryanın nedeni sabit bir koddur; `kaynak_saglik` onu `son_kanarya.neden`de verir. Aynı kod Worker günlüğündedir: kanarya cron satırı `{zaman, kova, kaynak, islem: "kanarya", olay: "kanarya_bozuk", sure_ms, neden}` ve bekçi satırı `{zaman, kova, kaynak, islem: "kanarya", olay: "kanarya_bozuk", neden}`.
  `neden` değerleri: `yanit_bicimi` (yanıt arama sonucu biçiminde değil), `esik_toplam` (kaynağın bildirdiği toplam `beklenen_en_az`'ın ya da, yazılıysa, `beklenen_toplam`'ın altında), `kayma_uyarisi` (adaptör ayrıştırma kayması uyarısı verdi), `esik_oge` (ayrıştırılıp dönen öğe sayısı `beklenen_en_az`'ın altında), `alan_kaybi` (adaptörün bildirdiği künye alanı, örneklenen kayıtların yarısından fazlasında boş; n=3'te 2, KVKK n=10'da 6: kaynak bir alanı yeniden adlandırmış olabilir), `aralik_disi` (dönen kararlardan birinin tarihi sorulan aralığın dışında: kaynak tarih süzgecini uygulamamış olabilir).
  Günlükte arama: `olay: "kanarya_bozuk"`.
  `olay: "kanarya_erisilemedi"`, `sebep: "hiz_siniri"` satırında `neden: "jeton_yok"` ya da `"kuyruk_dolu"` varsa kaynak bozuk değildir: kanarya 60 sn arayla iki kez kapının kendi sırasına takılmış, kaynağa hiç gitmemiştir. `kaynak_saglik` (`kaynak="hepsi"`) önceki ölçümü göstermeyi sürdürür; ölçüm 36 saati aşınca `kanarya_eski` uyarısı gelir.
- **Devre açılınca günlüğe tek satır düşer:** `olay: "devre_acildi"`, `sebep`, `sure_sn` (uygulanan süre) ve `kaynak_retry_after_sn` (kaynağın istediği ham süre; `null` = kaynak süre vermedi).

## C. Ölçüm aracı ve fixture kuralları

### C.1 Eksik ara sertifika (ölçüm aracı)

Bazı kaynakların sunucuları zincirde ara sertifikayı göndermez (ör. mevzuat.gov.tr için «GeoTrust TLS RSA CA G1»). **TLS doğrulaması asla kapatılmaz.** Kapı Worker'ında (`fetch`) doğrulama kapatılamaz ve bu yüzden böyle bir kaynak `tls` sebebiyle
`kaynak_erisilemedi` döner. **Kapı için çözüm TLS köprüsüdür** (§A.12; etkin kaynaklar bugün kvkk ve bddk; sabitlenmiş ara sertifika `gateway/kaplar/tls-koprusu/ca/` altındadır). Aşağıdaki adımlar yalnız **ölçüm aracı** içindir (`tools/olcum/probe.py`, Python): o, eksik ara sertifikayı paketlenmiş bir PEM olarak ekleyebilir (paket verisi: `adapters-tr/hukuk_tr/certs/<host>.pem`).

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
- Gerçek **kişi adı** görülürse `[AD SOYAD]` yazılır. TCKN, IBAN, telefon, e-posta ve açık adres de aynı biçimde yer tutucuyla değiştirilir.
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
| `ARSIV_KUYRUK` | Queue | `ustaz-arsiv-ici` (ölü mektup kuyruğu `ustaz-arsiv-ici-olu`, `max_retries: 3`, `max_batch_size: 5`, `max_concurrency: 5`: 30 sn CPU sınırı ve D1/Workers AI yükü için açıkça sabit, gerekçe `wrangler.jsonc`ta). Tüketici kapı Worker'ının `queue` işleyicisidir (`src/arsiv/kuyruk.ts`); gece 03:30 İstanbul Cron'u (`30 0 * * *`; öbür işleri §A.4'tedir) vektörü yarım kalan belgeleri (rowid imleciyle, gece en çok 1000; yalnız kuyruk boşken) bu kuyruğa yeniden atar; on dakikada bir çalışan üçüncü Cron bekleyen belge varken kuyruğu doldurur (§D.8) |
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
| **Queues işlemleri** | ileti sayısı sınırlanmaz (yalnız yeniden deneme ≤ 3, parti 5, eşzamanlılık 5) | ayda 1 milyon işlem → 0,40 $/milyon; ileti başına ≈ 3 işlem (yazma, okuma, silme) | Queues paneli; `kaynak_saglik` `dlq` |
| **Workers AI (gömme)** | kod dolar tutarını değil gömülen **parça sayısını** sınırlar (`gomme_parca_aylik`, ayda 1 milyon; ayrıca vektör stok tavanı). Panelde AI Gateway'in 1 $ / 30 gün sınırı da vardır, ama standart faturalanan Workers AI çağrılarını saydığı **doğrulanmadı** (§D.2): tutar panelden izlenir | günde 10 000 nöron → 0,011 $/1000 nöron | Workers AI paneli |
| **TLS köprüsü Container süresi** | süre çağrı kadardır; tek örnek tekil Durable Object adıyla sağlanır (`tekil`; yapılandırmada örnek sayısı alanı yoktur) ve yalnız örnek sayısını sınırlar, süreyi değil (boşta 2 dk sonra uyur) | ayda 25 GiB-saat bellek, 375 vCPU-dk, 200 GB-saat disk → 0,0000025 $/GiB-sn, 0,000020 $/vCPU-sn, 0,00000007 $/GB-sn | Containers/Workers paneli |
| **Workers / Durable Objects / KV / Workflows kullanımı** | kod sınırı yok (içe aktarma Workflow'ları tek seferlik) | Workers: ayda 10 milyon istek; KV: 10 milyon okuma, 1 milyon yazma; Workflows: 500 bin adım (adım faturası en erken 2026-08-10'dan itibaren) | Workers paneli |
| **Workers Paid taban ücreti** | sabit abonelik | 5 $/ay | Faturalama |

R2 Standard depolama fiyatı 2027-01-01'den itibaren 0,0185 $/GB-ay'dır (mevcut aboneliklerde 2027-03-15'ten; Cloudflare R2 fiyat sayfası); 12 GiB tavanda aylık etki kuruş düzeyindedir.
**Panel koruması (kod değil).** Kendi hesabınızda Workers ve Durable Objects için kullanım sınırı, hesap için bütçe uyarısı kurun (*Billing → Budget alerts*; menü adı sürümden sürüme değişebilir, doğrulanmadı) ve ilk haftalarda D1 okuma, R2 işlem ve Container kullanımını panelden izleyin. Bu rehber paneli göremez, kurulduğunu **doğrulayamaz**.

### D.2 Kaynakları açma (yer tutuculu komutlar)

**Sıra:** 1–4. adımlar «Kurulum sırası»nın 4. adımıdır; ardından §D.3 (yerel kopya + göçler), sonra AI Gateway (aşağıda), sonra §A.12 (köprü). **Hiçbir `create` komutuna `--update-config` ya da `--binding` eklemeyin** (izlenen `wrangler.jsonc`'ye kimlik yazar); wrangler «yapılandırmaya ekleyeyim mi?» diye sorarsa **hayır** deyin.

```sh
cd gateway

# 1) D1: iki veritabanı. Çıktıdaki database_id'yi git dışı wrangler.yerel.jsonc'ye yazın (D.3). `--update-config` KULLANMAYIN: izlenen wrangler.jsonc'ye kimlik yazar.
npx wrangler d1 create arsiv-sicak
npx wrangler d1 create arsiv-soguk

# 2) Vectorize: boyut src/arsiv/tipler.ts VEKTOR_BOYUTU ile aynı olmalıdır. Metadata dizinleri vektör yazılmadan ÖNCE açılır
#    (Cloudflare belgesi: dizin açılmadan önce yazılan vektörler dizine girmez, yeniden yazılmaları gerekir). Tür bildirimleri vektörü yazan kodla aynı olmalıdır.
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
(1) DLQ'ya düşen iletiler kuyruğun saklama süresi dolunca silinir (Workers Paid'de varsayılan 4 gündür, 14 güne kadar ayarlanabilir: Cloudflare Queues fiyat sayfası, 2026-12-21'de okundu; yine de panelden kontrol edin). `kaynak_saglik` `arsiv.dlq: 0` bu yüzden "geçmişte hiç hata olmadı" demek değildir; kalıcı iz, kapının her son başarısız teslimatta sıcak D1'e yazdığı `is_durumu` satırıdır (`kuyruk_olu_iletiler`: son 50 iletinin kimliği, türü, nedeni ve zamanı; neden başına toplam; metin yok). `kaynak_saglik` notu son 30 günün nedenlerini bu 50 iletiden sayar (50'si de yeniyse «en az» der) ve baştan beri olan toplamı ayrıca yazar. Satır elle bozulursa bir sonraki ölü iletide sıfırdan başlar: `sifirlandi` alanı günü tutar, not toplamı o günden sayar. D1'e yazılamadığı için düşen iletinin izi yalnız `arsiv_kuyruk_olu_mektup` günlük olayındadır.
(2) `metrics()` çağrısı canlıda çalışıyor (2026-12-22: `dlq: 0` okundu). Çağrı düşerse ya da bağlama yoksa araç `dlq: null` ve `dlq_sayisi_okunamadi: <sebep>` notu verir; uydurma 0 yazmaz.

**AI Gateway (panel).** Cloudflare panelinde *AI → AI Gateway → Create gateway* ile `hukuk-arsiv` adlı bir gateway oluşturun ve **1 $ harcama sınırı** koyun. Gateway kimliği `wrangler.jsonc` `vars.AI_GATEWAY_KIMLIGI`'dir (sır değildir). Kimlik boşsa ya da gateway yoksa gömme çağrısı hiç yapılmaz (kapalı başarısız).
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

**İsteğe bağlıdır ve sırada sonuncudur** («Kurulum sırası» 15. adım): kapı çalışıp §A.8 doğrulaması geçtikten, kaynaklar (§D.2) ve göçler (§D.3) hazır olduktan **sonra** kurulur. İçe aktarma olmadan arşiv boş başlar ve yalnızca canlıdan okunan belgelerle (read-through) dolar: kanun maddelerinde konu araması ancak `mevzuat-tohum` yüklenince çalışır (canlıda 6 dakika sürdü); Hugging Face'ten veri çekmek (`UA_ILETISIM` verilmişse) yalnız bu Worker'dandır. **Veri dağıtılmaz:** her kurulum kendi arşivini kendisi çeker.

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

# Karar sayımı: başlatma, izleme ve durdurma komutları docs/karar-sayimi.md'dedir.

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

**Karar sayımı (`karar-sayimi`)** kurulumun parçası değildir; ne yaptığı, komutları ve kabul ölçüleri [`karar-sayimi.md`](karar-sayimi.md) belgesindedir.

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
- **Neden tutulur:** (1) arşiv kuyruğu metni iletiden değil `HAM`'dan okur (ileti yalnız anahtarı taşır); yeniden deneme ve ölü mektup yeniden oynatması için ham nesne gerekir; ham nesnesi silinmiş bir ileti `ham_yok` hatasıyla yeniden denenir ve ölü mektup kuyruğuna düşer. (2) Eski sürüm metni.
- **Saklama süresi: tanımsız.** Yaşam döngüsü kuralı yoktur; nesneler silinene kadar kalır. Kova boyutunu `npx wrangler r2 bucket info loop-hukuk-ham` ya da panelden izleyin.
- **Silme talebi:** tasarım bir silme talebi süreci öngörür (KVKK 2026/1301 ilke kararı: asgari veri, süresiz yayın yok); kodda **belge silen hazır bir yol yoktur**. Aşağıdaki adımlar yalnız ham katmanı kapsar; arşiv katmanları (D1 `belge`/`parca`/FTS ve Vectorize vektörleri) için silme yolu da karar bekliyor.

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

Kapıya derlenen iki dosya da tohumun metninden üretilir: `src/uretilen/kenar-basliklari.json` (madde başlıkları; kapıya onun sıkıştırılmış kopyası `kenar-basliklari.sikisik.json` girer, aynı komut yazar) ve `src/uretilen/konu-sozlugu.json` (konu sözlüğü). Sabitlenen tohum değişince sıra şudur: `npm run kenar-basliklari`, sonra `npm run konu-sozlugu`; ikincisi her adresi ve kanıtı yeni metne karşı sınar, tutmayan varsa dosyayı yazmaz. Tutmayan girişi `sozluk/konu-sozlugu.yaml`de düzeltin; maddesi değişen girişi, yazandan başka biri metinden yeniden okur (`npm run konu-sozlugu -- --oku <kanun no>`) ve `sozluk/konu-sozlugu.inceleme.md`ye yazar.

Canlıda (2026-12-23, mevzuat 3'ten 4'e geçerken) yeniden yükleme 918 belge için 6 dakika sürdü; canlıdan okunmuş 64 belge bu yolla tek tek yeniden okundu.

### D.10 Makale künyelerinin toplanması (kendiliğinden)

Makale listesini `karsi_tez_tara` kullanır (`docs/yayin-notlari.md`, §2). Liste ayda bir yenilenen bir künye deposundan gelir. Kapı her gece 02:50 UTC'de (İstanbul 05:50; `50 2 * * *`; `doktrinDeposunuTazele`, `gateway/src/doktrin/topla.ts`) bu ayın deposuna bakar; yoksa 66 hukuk dergisinin künyelerini Crossref'ten (ana kaynak) ve DOAJ'dan (ek kaynak) toplar. Deponun hazır olduğu gecelerde OpenAIRE'den (`api.openaire.eu`) bir yıl dilimi alır, gecede en çok 40 istekle; o da aynı kovaya yazılır.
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
- **Neye bakılır:** günlükte başarılı toplama `doktrin_yazildi` (`kayit`, `dusen`), beklenmeyen hata `doktrin_toplama_hatasi` satırıdır. `doktrin_yazildi` ve `doktrin_yetersiz` şunları da yazar: okunan Crossref sayfası (`crossref_sayfa`), istek sayısı (`istek`), süre (`sure_ms`), Crossref'ten gelip atılan satırlardan dergisi listede bulunamayanlar (`sahipsiz`) ve DOI'si olmayanlar (`doisiz`). Son ikisi olağan koşuda 0 olmalıdır. Crossref listesi en çok binde bir eksikle bittiyse depo yazılır, eksik kayıt sayısı `doktrin_crossref_fark` satırındadır (`adet`). Araç yanıtındaki `depo_tarihi` toplamanın gününü gösterir. Günlüğe bakmadan: `kaynak_saglik` notu deponun gününü, alınamayan dergi sayısını ve eksik OpenAIRE yıl dilimini yazar; `karsi_tez_tara` bunları yalnız eksik varken ya da depo 45 günden eskiyken söyler ve doktrin bölümünü «kısmi» sayar.

### D.11 Arşiv uyarıları: ne yapılır

`kaynak_saglik` arşivin düşen işini ve dolan kotasını uyarı olarak verir; ayrıntı aynı yanıtın notundadır. Sağlıklı kurulumda hiçbiri çıkmaz.

| Uyarı | Ne demek | Ne yapılır |
|---|---|---|
| `arsiv_bos` | Arşivde hiç metin yok; konu araması sonuç vermez. Yeni kurulumda olağandır. | `mevzuat-tohum`u yükleyin (§D.4). |
| `takip_geride:<gün>` | Gece takibi o günün Resmî Gazete'sini okumadı ya da üç günden çok geride. Takip 1 Aralık 2026'dan başlar; sonra yapılan kurulum aradaki günleri gecelere yayarak okur (23 gün ≈ 6 gece). Not son koşuyu yazar: «geride ama durmadı» diyorsa takip ilerliyor, «ilerlemiyor» ya da «düştü» diyorsa durmuştur; «açık kapanmıyor» diyorsa her gece yalnız bir gün okuyordur. | Yeni kurulumda ya da «durmadı» diyorsa bekleyin. Gün ilerlemiyorsa Resmî Gazete'nin durumuna bakın (`kaynak_saglik`, `kaynak="resmi_gazete"`; devre açıksa §B). O günden sonrası için `resmi_gazete_ara` kullanın. |
| `arsiv_is_dustu:<iş>` | İş 50 saattir (`vektor_doldurma` 36, `metin_turu` 51 saattir, `doktrin` ve `openaire` 35 gündür) başarıyla bitmedi. Not son başarıyı ve son nedeni yazar. Gecede bir koşan işin tek düşmesi uyarı vermez, yalnız nottur. `kuyruk_ilerlemiyor` ilk ölçümde uyarır: kuyruktaki en eski ileti bir günden uzun süredir bekliyor, yani tüketici durmuş; okunan yeni belgeler arşive girmez. | `kuyruk_ilerlemiyor`da `npx wrangler queues info ustaz-arsiv-ici` ile tüketicinin bağlı olduğuna bakın; değilse Worker'ı yeniden yayınlayın (§D.2). Öbür nedenlerde yerel kopyada dört Cron'un da yazılı olduğuna bakın (§A.4), sonra işin bölümüne: `gece_vektor` §D.6; `vektor_doldurma` §D.8; `doktrin`, `openaire` §D.10; `kanarya` §A.9 4. madde; `takip`, `nobet` için Resmî Gazete ve Bedesten'in durumu; `sinir_gunu` için `npx wrangler tail`de `sinir_gunu_hatasi`. |
| `arsiv_yukleme_durdu` | Karar ya da kanun yüklemesi durdu ya da bir gündür ilerlemiyor. Kotanın yenilenmesini bekleyen yükleme (`beklemede:kota`) bu uyarıyı vermez. | `npx wrangler workflows instances describe` ile nedenine bakın, giderip yeni kimlikle yeniden başlatın (§D.4); biten bölümler atlanır. `durdu:sicak_tavan` depolama tavanıdır, yeniden başlatmak çözmez (§D.1). |
| `arsiv_olu_ileti:<sayı>` | O kadar arka plan işi dört denemede bitmedi ve ölü mektup kuyruğunda duruyor (§D.2). Belge eksik olmayabilir. | Nottaki nedene bakın. Eksik vektörü gece işi yeniden dener (§D.6); arşive giremeyen belge canlıdan yeniden okununca yazılır. Uyarı, iletilerin saklama süresi dolunca ya da `npx wrangler queues purge ustaz-arsiv-ici-olu` ile kalkar. |
| `kota_dolu:<kalem>` | Kalemin tavanı doldu; sonucunu not yazar. Canlı kaynaklar etkilenmez. | Aylık kalemler ayın 18'inde, `vektor_sorgu_gunluk` UTC gece yarısı kendiliğinden açılır. `vektor_saklanan` ve `r2_bayt` sıfırlanmaz: tavanı yükseltmek maliyet kararıdır (§D.1). |
| `kota_yuzde_80:<kalem>` | Kalem tavanının %80'ine ulaştı; sonuçlar doğrudur. `d1_yazilan_satir`da ölçü, toplu yüklemenin bilerek durduğu 45 milyonun üstündeki gündelik paydır: o sınırda duran kota uyarı değil, nottur. | Bir şey yapmayın; not kalan miktarı ve sıfırlanma gününü yazar. Tavanı yükseltmek maliyet kararıdır (§D.1). |
| `nobet_guncel_degil` | `uyum_kontrol` kurallarının ya da `hesapla` sürelerinin dayandığı kanunlardan biri 14 günden uzun süredir okunamadı; yanıtın notu hangisi olduğunu ve nedenini yazar. | `arsiv_is_dustu:nobet` de varsa önce onu giderin; yoksa Bedesten'in durumuna bakın. O zamana kadar kuralın dayandığı maddeyi `mevzuat_getir` ile okuyun. |

İşin notu «`UA_ILETISIM` eksik ya da geçersiz» diyorsa iş düşmemiştir, ayar yazılmamıştır: §A.3. «Koştuğu bilinmeyen iş» notu yayından sonraki ilk geceye kadar olağandır; `openaire` ilk kez makale deposu yazıldıktan sonraki gece koşar.
Parça sayımı beş dakika tutulur: yükleme bittikten hemen sonra eski sayıyı görebilirsiniz. Uyarılar ve işlerin durumu her çağrıda yeniden okunur.
