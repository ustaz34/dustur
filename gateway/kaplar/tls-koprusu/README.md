# TLS köprüsü (`ustaz-hukuk-tls-koprusu`)

Bazı kurum siteleri TLS el sıkışmasında **ara sertifikayı göndermez** (KVKK ve BDDK; ikisinin de sertifikası aynı ara sertifikadan verilmiştir). Tarayıcılar ara sertifikayı AIA adresinden indirip zinciri tamamlar; Cloudflare Workers `fetch` indirmez ve **526** verir. Bu klasör, o sitelere Workers içinden gidilemeyen durumda kullanılan **ayrı Worker + Cloudflare Container**'dır. Teşhis ve ölçüm: `docs/izinler/kvkk-2026-12-20.md` §2, `docs/olcum/2026-12-kvkk.json`.

> **Durum:** 22 Aralık 2026'dan beri ana kurulumda canlıdadır. Kendi hesabınızda kurmak için: `docs/kurulum.md` §A.12.

## İlke: TLS doğrulaması her zaman açık

Köprü doğrulamayı **kapatmaz, gevşetmez**. Yaptığı tek şey eksik halkayı eklemektir: güven listesi = Debian sistem kökleri + `ca/` altındaki **sabitlenmiş** ara sertifika.

- `ca/globalsign-gcc-r46-ov-tls-ca-2025.pem`: kaynak kaydı `ca/KAYNAK.md` (AIA adresi, SPKI/sertifika parmak izi, geçerlilik).
- `sunucu/ca.mjs` yalnız parmak izi `SABIT_SERTIFIKALAR` listesinde olan **ve CA olan** sertifikayı kabul eder; başka bir PEM `ca/` dizinine konsa bile güven deposuna giremez, sunucu **başlamaz** (kapalı başarısız). Aynı denetim Docker yapısında da koşar (`Dockerfile`).
- Ara sertifika **2029-06-23**'te biter: AIA'dan yeniden alınır, `KAYNAK.md` ve `SABIT_SERTIFIKALAR` güncellenir.
- Node `https` varsayılanları açık bırakılır; asgari TLS sürümü 1.3'tür; 1.3 konuştuğu ölçülmemiş BDDK'da 1.2'dir (`ortak/dogrulama.mjs` `TLS_1_2_HOSTLARI`).

## Mimari

```
kapı Worker (ustaz-hukuk)                    köprü Worker                    köprü Container (node:22-slim)
  env.TLS_KOPRUSU.fetch(POST /getir) ──────► ön doğrulama (host izin listesi,   POST /getir ──► node:https ──► www.kvkk.gov.tr
  (servis bağlaması; src/kaynak/kopru.ts)     UA, başlık, boyut) ──► Durable        (sunucu/)       sabit ara sertifikayla
                                              Object "tekil" ── getTcpPort(8080)    yönlendirme İZLENMEZ, boyut/zaman tavanı
```

- **Genel adres yok:** `workers_dev: false`, `preview_urls: false`, rota yok. Tek giriş kapı Worker'ının servis bağlamasıdır.
- **Tel biçimi** (`ortak/dogrulama.mjs`): istek `POST /getir {"url","ua","basliklar"?}`; yanıt 200 `{"durum","basliklar","govde"(base64),"govde_bayt","kesildi"?}`. Köprü hatası `{"hata","ayrinti"}` (4xx/5xx; kodlar `HATA_DURUMLARI`). Kaynağın kendi 4xx/5xx yanıtı hata değil, normal 200 zarfıdır (`durum` alanı kaynağın durumudur).
- **Yarıda kalan hata yanıtı:** kaynak 4xx/5xx başlıklarını gönderip gövdeyi yarıda bırakırsa durum kodu ve `retry-after` atılmaz (kaynağın "bekle" isteği yok sayılmaz). Gövde takıldıysa başlıklardan sonra en çok **2 sn** beklenir (`HATA_GOVDE_BEKLEME_MS`) ve okunan kısım normal zarfla döner; kaynak bağlantıyı kestiyse zarf `"kesildi": true` taşır ve kapı bunu `baglanti_kesildi` (≥ 30 dk devre) sayar. **Sınırı:** yanıt kapıya ancak başlıklar, soğuk açılış dâhil, kapının 30 sn'si (`src/kaynak/kopru.ts` `KOPRU_ISTEK_SINIRI_MS`) içinde gelirse ulaşır: hazır bekleme (14 sn), taşıma (12 sn) ve yarım hata gövdesi (2 sn) buna sığar. `toplu_sorgu` içinde kapı 20 sn bekler; o zaman geç kalan yanıtta kapı `zaman_asimi` görür. 2xx ve 3xx yanıtlarında 2 sn sınırı yoktur ve yarım gövde verilmez (`zaman_asimi` / `baglanti`).
- **Doğrulama iki yerde** (aynı modül): Worker'da (geçersiz istek Container'ı uyandırmaz) ve Container'da (savunma derinliği).
  - yalnız `https`, port yok, kullanıcı bilgisi yok, IP adresi yok, ana makine **tam eşleşme** ile izin listesinde (`www.kvkk.gov.tr`, `kvkk.gov.tr`, `www.bddk.org.tr`, `www.bddk.gov.tr`);
  - `User-Agent` zorunlu, `loop-hukuk-altyapi/` ile başlar (dürüst UA; çağıran verir) ve **yalnız yazdırılabilir ASCII** (0x20-0x7e) olabilir. `UA_ILETISIM` ASCII dışı karakter (ğ, ç, ş …) taşırsa köprü her çağrıyı `gecersiz_ua` ile reddederdi; kapı bunu köprüye gitmeden `ayristirma/kopru_ua_ascii_degil` olarak bildirir (iletişim adresini ASCII yazın; IDN için punycode);
  - yalnız `accept` / `accept-language` istek başlıkları iletilir; yanıtta `set-cookie`, `content-encoding`, `content-length` iletilmez (`cf-mitigated` ve `x-captcha-*` iletilir: kapı insan doğrulamasını bunlardan tanır).
- **Yönlendirme izlenmez:** 3xx olduğu gibi (`location` ile) döner; izlemek istersek kapı yeni adresi yine izin listesinden geçirerek yeni istek atar.
- **Tavanlar:** yanıt gövdesi 8 MiB (hata gövdesi 1 MiB), istek gövdesi 8 KiB, URL 2048, taşıma zaman aşımı toplam 12 sn (bunun içinde, hata yanıtının gövdesi başlıklardan sonra en çok 2 sn), Container'da aynı anda tek istek (sıra 4).
- **Günlük:** yalnız `host`, `durum`, `bayt`, `sure_ms`. Adres yolu/sorgusu (kullanıcının aradığı sözcükler), başlık ve gövde asla yazılmaz. Platform günlüğü (`observability`) kapalı.
- **Soğuk başlatma** ~9 sn (ölçüldü: 2026-12-20 ikinci ölçüm); Container boşta 2 dk sonra durur. Kapının köprülü kaynağa tanıdığı 30 sn içinde kalır. **Çıkış, `/health`ten geç açılır** (ölçüldü: 2026-12-28): ilk istek `ag_yok` alabilir ya da askıda kalabilir; kapı bunu kendisi yeniden dener (`src/kaynak/kopru.ts` `SITEYE_ULASMADI`). Bu sayılar büyürse kapının sınırı da büyümelidir (`test/kaynak/kopru-suresi.test.ts` düşer).
- **Isınma hatası (`isinma`, 503):** Container başlatıldıktan sonraki ilk 30 sn içinde Container'dan dönen `baglanti` (tanınmayan taşıma hatası) köprü Worker'ında `isinma` olarak yeniden yazılır (`ortak/dogrulama.mjs` `isinmaHatasiMi`). Kapı bunu `tr_isci_cevrimdisi/kopru_isinma` yapar ve kaynak devresini AÇMAZ; `baglanti` olarak kalsaydı kvkk ≥ 30 dk kapanırdı. Pencere dışındaki ya da başlatma anı bilinmeyen (nesne yeniden başladı) `baglanti` olduğu gibi kalır (kapalı başarısız).
- **Tek örnek:** tek Container örneği **tekil Durable Object adıyla** sağlanır: Worker her çağrıyı aynı adlı Durable Object'e (`getByName("tekil")`) yollar ve o tek Container'ı yönetir. `wrangler.jsonc`'te `containers[].max_instances` **yoktur**: Durable Object-yönetimli Container yapılandırması bu alanı desteklemez (`wrangler` 4.176 doğrulaması «Unsupported fields for Durable Object-managed Containers» ile reddeder). Container süresi ücretlidir; boşta 2 dk sonra durur.

## Dosyalar

| Yol | Ne |
|---|---|
| `ortak/dogrulama.mjs` | Worker + Container ortak saf modül: izin listesi, istek/başlık doğrulama, hata kodları |
| `sunucu/ca.mjs` | güven deposu + sabitleme (kapalı başarısız) |
| `sunucu/tasima.mjs` | `node:https` taşıması: yönlendirme yok, boyut/zaman tavanı, hata sınıflama |
| `sunucu/sunucu.mjs` | Container giriş noktası (`/health`, `/getir`); `istekIsle` saf ve test edilebilir |
| `src/index.ts` | köprü Worker'ı + `TlsKoprusu` Durable Object'i (Container yaşam döngüsü) |
| `wrangler.jsonc`, `Dockerfile`, `.dockerignore` | yapılandırma ve görüntü |

Testler (`gateway/test/kaplar/tls-koprusu/`) ağa çıkmaz ve Container/Docker çalıştırmaz: saf modüller sahte taşımayla, güven deposu yapay bir kök/ara/yaprak zinciriyle (yerel TLS sunucusu) denenir.

## Deploy öncesi

1. Taban görüntünün sürümü ve özeti güncel mi bakın (aşağıda «Taban görüntüyü güncelleme»). İlk deploy için özet 2026-12-22'de sabitlendi.
2. `cd gateway/kaplar/tls-koprusu && npx wrangler deploy` (Docker çalışır olmalı; Containers kullanımı hesap planına dahil, kota aşımı kullanıcıya sorulur).
3. Kapı Worker'ındaki servis bağlaması (`gateway/wrangler.jsonc` `services`, `Env.TLS_KOPRUSU?: Fetcher`) yazılıdır; köprü deploy edildikten SONRA kapıyı (yeniden) deploy edin (hedef Worker hesapta yokken kapı deploy'u servis bağlamasını çözemez ve hata verir).
4. İlk canlı doğrulama: kapıdan bir `kvkk` `ara` çağrısı (kanarya). Bu, köprü zincirinin canlıda ilk uçtan uca denemesidir.

## Taban görüntüyü güncelleme

`Dockerfile`daki `FROM` satırı **tam sürüm etiketi ve** özet taşır (`node:22.x.y-bookworm-slim@sha256:…`): görüntü kendiliğinden değişmez, ama güvenlik yaması da kendiliğinden gelmez. Elle güncellemek için iki değeri okuyun (görüntü indirilmez), ikisini de `FROM` satırına yazın ve köprüyü yeniden deploy edin:

```sh
# 1) Node 22'nin en yeni sürümü: çıktıdaki NODE_VERSION
docker buildx imagetools inspect node:22-bookworm-slim --format '{{(index .Image `linux/amd64`).Config.Env}}'
# 2) o sürümün özeti (22.24.0 yerine 1. adımdaki sürümü yazın)
docker buildx imagetools inspect node:22.24.0-bookworm-slim --format '{{(.Manifest).Digest}}'
```

- **Dependabot tek başına güvence değildir.** Depo GitHub'dayken bu satırı haftalık denetler (`.github/dependabot.yml`) ve iki tür öneri açabilir. İkisi de bu depoda henüz **canlı görülmedi**; aynı ayarı kullanan başka açık depolarda görüldü (Aralık 2026).
  - **Yeni sürüm:** Node 22'nin yeni yama ve ara sürümleri, etiket değişikliği olarak.
  - **Yeni özet:** sürüm aynı kalıp görüntü yeniden derlenince (ör. Debian yamaları). Dependabot'ta yalnız bu türü kapatabilen, dışarıdan görülemeyen bir bayrak vardır ([dependabot-core #15103](https://github.com/dependabot/dependabot-core/pull/15103)).
- **İlk hafta öneri gelmezse elle güncelleyin.** Yukarıdaki komutlar `Dockerfile`dakinden farklı bir sürüm ya da özet veriyor ve öneri yoksa Dependabot bu satırı yenilemiyor demektir: ikisini de düzenli olarak elle denetleyin.
- **Öneriyi birleştirmek yetmez:** yeni görüntü ancak köprü yeniden deploy edilince çalışır.
- **Ana sürüm geçişi ayrı bir karardır.** Ana sürüm önerileri yok sayılır (yoksa Dependabot en yüksek etiketi, bugün Node 26'yı önerir), bu yüzden geçişi hatırlatan da olmaz: Node 22'nin desteği **2027-04-30**'da biter ([Node.js sürüm takvimi](https://github.com/nodejs/Release)), sonrasında güvenlik yaması beklenmez.

## Neden `kap` egress

`sources/*.yaml` içinde `egress: kap`, "bu kaynağa köprü üzerinden gidilir" demektir (`gateway/src/kaynak/kopru.ts`). Köprü bağlaması yoksa çağrı **açık hata** verir; sessizce düz `fetch`'e düşmez (düz fetch bu kaynakta 526 verirdi ve doğrulamasız bir yol açmazdı).
