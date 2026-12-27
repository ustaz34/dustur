<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/gorsel/dustur-koyu.svg">
    <img src="docs/gorsel/dustur-acik.svg" alt="Düstur" width="399">
  </picture>
</h1>

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

**Düstur**, yapay zekâ ajanınıza Türk hukukunun resmî kaynaklarını açan, kendi Cloudflare hesabınızda çalışan bir MCP sunucusudur. Ajan mevzuatı, mahkeme ve kurul kararlarını, Resmî Gazete'yi kaynağından okur; her yanıt künyeyi, resmî bağlantıyı ve kaynağa ulaşılıp ulaşılamadığını taşır.

**Kimin için:** ürününü Türkiye'ye uyumlu yapmak isteyen geliştiriciler ve hukuk araştırması yapan ajanlar. Avukatın yerini tutmaz, hukuki görüş vermez; içeriğini bir hukukçu onaylamamıştır.

Buradan başlayın: [kurulum](#kendi-cloudflare-hesabında-kur), [Claude Code'a bağlama](#claude-codea-bağla), [kaynakların kullanım koşulları](docs/kaynak-kosullari.md), [yayın notları](docs/yayin-notlari.md).

## Neler sorulabilir

Bağladıktan sonra ajanınıza sıradan cümlelerle sorarsınız:

- «İnternetten satış yaptım, müşteri 1 Aralık'ta teslim aldı. Cayma süresi ne zaman bitiyor?»
- «Kira tespit davasında Yargıtay'ın son kararlarını bul, künyelerini ve bağlantılarını ver.»
- «Bu veritabanı şemasında KVKK açısından nelere dikkat etmeliyim?»

İlk soruda ajan `hesapla` aracını çağırır. Yanıtın kısaltılmış hâli:

```json
{
  "durum": "sonuc_var",
  "uyari": ["hukuki_gorus_degildir", "iki_tarih", "metin_karsilastirilamadi"],
  "sonuclar": [{
    "ad": "İnternetten satışta cayma",
    "en_erken": { "tarih": "2026-12-14", "gun_adi": "Pazartesi" },
    "en_gec": { "tarih": "2026-12-15", "gun_adi": "Salı" },
    "dayanaklar": [{
      "tr_uri": "tr://kanun/6502/m48/f4",
      "alinti": "Tüketici, on dört gün içinde herhangi bir gerekçe göstermeksizin …",
      "resmi_link": "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6502&MevzuatTur=1&MevzuatTertip=5"
    }]
  }]
}
```

Bütün araçlar aynı zarfı kullanır. Kaynağa ulaşılamazsa `durum: "kaynak_erisilemedi"` ve nedeni döner; bu, «sonuç yok» demek değildir.

## Kendi Cloudflare hesabında kur

En kısa yol; Docker, alan adı ve veritabanı istemez. Komutların tamamı ve PowerShell karşılıkları: [`docs/kurulum.md`, «En kısa yol»](docs/kurulum.md#en-kısa-yol).

1. Ücretsiz bir [Cloudflare hesabı](https://dash.cloudflare.com/sign-up) açın; Node.js 24.15.0 kurun.
2. [`docs/kaynak-kosullari.md`](docs/kaynak-kosullari.md) belgesini okuyun: bazı kaynaklar yalnız kişisel kullanıma açıktır.
3. Depoyu `git clone` ile alın (ZIP'te bazı denetimler çalışmaz), `gateway/` dizininde `npm ci` koşturun.
4. `npx wrangler login` ile hesabınıza girin.
5. `npm run kisa-yapilandirma` ile yapılandırmanızı üretin.
6. `npx wrangler deploy -c wrangler.yerel-kisa.jsonc` ile yayımlayın; çıktıdaki `workers.dev` adresinizi not edin.
7. Bir anahtar üretip `GELISTIRME_API_ANAHTARI` adıyla secret olarak verin.
8. Adresinizi, iletişim adresinizi ve `ORTAM:gelistirme` değerini vererek yeniden yayımlayın.
9. Claude Code'a bağlayın (aşağıda).

Bu kurulumda canlı kaynaklar, süre hesabı ve uyum denetimi çalışır. Arşiv, kanun geçmişi ve takibi, madde metninde konu araması, makale künyeleri ve KVKK kurul kararları yoktur; onlar için aynı belgedeki tam kuruluma geçin.

## Claude Code'a bağla

İki yol var; kapının `ORTAM` değeri hangisinin açık olduğunu belirler.

**Anahtarla** (`ORTAM=gelistirme`; en kısa yol bunu kurar). Yalnız sizin kullanacağınız kurulum içindir. Anahtarı `HUKUK_MCP_ANAHTARI` ortam değişkenine koyun, projenizin `.mcp.json` dosyasına yazın:

```json
{
  "mcpServers": {
    "turk-hukuku": {
      "type": "http",
      "url": "https://ustaz-hukuk.<alt-alan>.workers.dev/mcp",
      "headers": { "Authorization": "Bearer ${HUKUK_MCP_ANAHTARI}" }
    }
  }
}
```

Bütün projelerinizde kullanmak için aynı ayarı komutla ekleyin; tek tırnak önemlidir, anahtar dosyaya değil değişkenin adı yazılır:

```sh
claude mcp add --transport http --scope user turk-hukuku 'https://ustaz-hukuk.<alt-alan>.workers.dev/mcp' --header 'Authorization: Bearer ${HUKUK_MCP_ANAHTARI}'
```

Ajanınız kapıya bağlıyken bile resmî sitelere kendi ağınızdan gidebilir (WebFetch, `curl`). İstemiyorsanız projenizin `CLAUDE.md` dosyasına «Türk hukuku için yalnız turk-hukuku MCP'sini kullan, .gov.tr adreslerine doğrudan gitme» yazın.

**OAuth ile** (`ORTAM=uretim`; varsayılan). Cloudflare Access ister ([`docs/kurulum.md`](docs/kurulum.md) §A.7). Anahtar tutmazsınız; Claude Code'da `/mcp` yazıp tarayıcıda onay verirsiniz. Bu yol testlerle sınandı, canlı bir kurulumda henüz denenmedi.

```sh
claude mcp add --transport http turk-hukuku https://ustaz-hukuk.<alt-alan>.workers.dev/mcp
```

## Ücret

- **Ücretsiz plan:** en kısa yol ücretli bir bileşen istemez, ama ücretsiz planda canlı denenmedi. O planda istek başına işlemci süresi 10 ms'dir; uzun karar ve kanun metinlerinde, bir de günlük kaynak denemesinde aşılması beklenir (deneme yarıda kalırsa bazı kaynakların durumu `kaynak_saglik`ta kanıtsız kalır). KV'ye günde 1.000 yazma hakkı vardır; dolunca yanıtlar sürer, önbellek o gün yeni kayıt almaz.
- **Workers Paid (ayda 5 $):** arşivle birlikte tam kurulum bu plana göre yazıldı.
- **Üstüne ne gelir:** arşivin veritabanı, anlam dizini ve depolaması için ayda yaklaşık 1 $ beklenir. Bu kalemlerin tavanı koddadır; tavanın dışında kalanlar [`docs/kurulum.md`](docs/kurulum.md) §D.1'dedir. Kendi hesabınızda bütçe uyarısı kurun.

## Kapsam

<!-- sayilar: araç, kaynak ve kural sayıları yalnız bu bölümde geçer; araç listesi de buradadır -->

27 Aralık 2026: 42 etkin kaynak, 65 uyum kuralı (57'si ajan incelemeli, 8'i taslak), 16 yasal süre.

Türk hukukunun resmî kaynaklarına (mevzuat, Resmî Gazete, Anayasa Mahkemesi, Bedesten üzerinden yargı kararları, KVKK ve Rekabet Kurulu kararları, Reklam Kurulu bültenleri, Uyuşmazlık Mahkemesi kararları, SPK bültenleri, RTÜK, Barolar Birliği, HSK, YÖK ve iki bakanlığın karar, genelge ve tarifeleri, TİHEK kararları, KGK duyuruları, üç ilin genel emirleri, dört büyükşehir belediyesinin yönetmelikleri; ayrıca hukuki dayanak sayılmayan resmî veriler: AB ortaklık belgeleri, AB mevzuatının künyesi ve İngilizce metni, ABAD kararlarının künyesi, kurucu antlaşmalar, Lahey sözleşmelerinin ve BM insan hakları sözleşmelerinin tarafları, Ankara meclis kararları, TBMM Kütüphanesi'nin yayın künyeleri, istatistikler) **ajanların ve geliştiricilerin bağlandığı uzak bir MCP kapısı** (Model Context Protocol, Streamable HTTP). Kapı gereken sayfaları açar, okur, yapılandırır ve cevaba **künye, resmî bağlantı ve kaynağın gerçek durumunu** ekler; kaynağa ulaşılamıyorsa bunu «sonuç yok» diye göstermez.

Cloudflare Workers üzerinde çalışan TypeScript bir kapıdır (`gateway/`): kaynak adaptörleri, hız sınırı ve devre kesici uygulayan kova bekçisi (Durable Object), katmanlı bir arşiv (D1 FTS + Vectorize + R2) ve bir uyum katmanı (`uyum_kontrol`, `sema_tara`). 22 araç sunar (girdi sözleşmesi: `contract/araclar.json`):

| Araç | Ne sorulur |
|---|---|
| `mevzuat_ara`, `mevzuat_getir` | Kanun, yönetmelik, tebliğ ya da tek madde: bulma ve metin |
| `mevzuat_tarihce` | Kanunun ya da maddenin ne zaman, hangi düzenlemeyle değiştiği |
| `mevzuat_takip` | İzlemeye aldığınız kanunda son bakıştan beri değişen var mı (sorunca söyler, bildirim göndermez) |
| `karar_ara`, `karar_getir` | Yargıtay, Danıştay, istinaf, ilk derece ve Anayasa Mahkemesi kararları: arama ve metin |
| `karsi_tez_tara` | Aynı konuda farklı sonuca varan kararlar, sonucuna göre gruplu |
| `kunye_dogrula` | Bir karar ya da kanun maddesi atfı gerçekten var mı, alıntı tutuyor mu |
| `kurum_karari_ara`, `kurum_karari_getir` | KVKK, Rekabet, SPK, Reklam Kurulu ve öbür kurumların karar, bülten ve genelgeleri |
| `resmi_gazete_ara` | Resmî Gazete'nin bir günde ya da en çok 14 günde yayımladıkları |
| `resmi_veri` | Hukuki dayanak sayılmayan resmî belgeler: AB mevzuatı, sözleşmelerin tarafları, istatistikler |
| `hesapla` | Yasal sürenin son günü |
| `uyum_kontrol` | Yazdığınız özelliğin tetiklediği yükümlülükler, dayanak maddesiyle |
| `sema_tara` | Veritabanı şemasındaki kişisel veri sütunları |
| `toplu_sorgu` | Birden çok arama, atıf ve belge tek istekte |
| `yetenek_getir` | Hukuki bir işin adım adım planı |
| `kaynak_saglik` | Kaynakların o anki durumu |
| `ictihat_ara`, `ictihat_getir`, `aym_ara`, `aym_getir` | Karar araçlarının eski adları; yeni işte `karar_ara` ve `karar_getir` kullanın |

On iki iş planını (`gateway/yetenekler/`) MCP Skills uzantısıyla, bu uzantıyı bilmeyen istemciye `yetenek_getir` ile verir; planlar hukukçu incelemesinden geçmedi. Karşı görüş taraması (`karsi_tez_tara`) ana listeye yalnız konusu mahkemenin kendi gerekçesinde geçen Yargıtay dairesi kararlarını alır ve o cümleyi gösterir; konuların bir bölümünde liste bu yüzden boş kalır ve yanıt bunu söyler. Karara dayanmadan metnini okuyun.

Canlı kaynaklar `aym`, `bedesten`, `kvkk` (TLS köprüsü deploy edilince), `reklam` (kişi adları gizlenir), `rekabet`, `spk` (kişi ve şirket adları gizlenir), `resmi_gazete`, yalnız yedek olarak `mevzuat_gov` ve 25 Aralık 2026'da eklenen on kurumdur: `arabuluculuk`, `bilirkisilik`, `cigm`, `hsk`, `higm`, `yuksekogretim`; yalnız künye ve bağlantıyla `csgb`, `rtuk`; kişi adları gizlenen metinle `tbb`, `uyusmazlik`. Üçüncü grup yirmi dört kaynaktır, 26 Aralık 2026'da canlıya alındı. Metni verilenler: `kgk` (duyurular), `sanliurfavalilik` (genel emirler), `kayseribelediye`, `gaziantepbelediye`, `bursabelediye` ve `denizlibelediye` (yönetmelikler), `tihek` (kişi adları gizlenir), `resmi_veri` aracıyla `ab_baskanligi`. Aynı araçla `hcch` ve `untc` sözleşmelerin taraf durumunu, `izmir_acik_veri` veri kümesinin sayfasını verir. Yalnız künye ve bağlantı verilenler: `bedk`, `giresunvalilik`, `mersinvalilik`; `resmi_veri` ile `cellar`ın ABAD kararları (AB mevzuatının İngilizce metni verilir), `clout` (Viyana Satım Sözleşmesi hakkında yabancı mahkeme ve hakem kararları; dava adı verilmez, özet BM sitesinde okunur), `tbmm`, `disisleri_arsiv`, `cte_istatistik`, `ankara_meclis`, `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam`. Birleşmiş Milletler'in iki kaynağı (`untc`, `clout`) yalnız kişisel ve ticari olmayan kullanım içindir; satış, yeniden dağıtım ve derleme yasaktır. `resmi_veri`nin verdiği hiçbir belge tek başına hukuki dayanak değildir. Doğrudan Yargıtay API'si kapalıdır. Mahkeme düzeyi verilmeyen karar araması yalnız Yargıtay ve Danıştay'ı tarar. Ayrıntı ve öteki bilinen sınırlamalar: [`docs/yayin-notlari.md`](docs/yayin-notlari.md).

## Ne değildir

- Avukat ya da hukuk bürosu arayüzü, dilekçe üretimi, müvekkil yönetimi **değildir**; kullanıcıları geliştiriciler ve ajanlardır.
- **Hukuki görüş değildir.** Uyum katmanı «uygundur» ya da «yükümlülük yok» demez; yalnız kaynaklı kuralları ve kalan belirsizlikleri listeler.
- **Hukukçu onaylı değildir.** Kural kataloğundaki kuralların hiçbirini bir hukukçu onaylamamıştır ve ileride onaylanması öngörülmüyor; en üst düzey «ajan incelemeli»dir (kaynak doğrulanmış, bağımsız bir inceleme ajanı sınamış) ve yanıtlar bunu açıkça söyler. İçtihat eğilimi gibi içerik yalnız kararlardan sayılı ve kaynaklı iddialarla sınırlıdır.

## Kurulum

Her kurulum **tek sahiplidir**: kendi Cloudflare hesabınızda, kendi anahtarlarınız, Access ayarlarınız ve kaynaklara giden isteklerin iletişim adresiyle çalışır. Alan adı gerekmez (`workers.dev`).

**Adım adım rehber: [`docs/kurulum.md`](docs/kurulum.md)** (önkoşullar, Cloudflare kaynakları, TLS köprüsü, deploy sırası, Access, maliyet ve tavan dışı kalemler). Sıra önemlidir: kaynaklar ve köprü kapıdan **önce** açılır.

Bilinen sınırlamalar ve yayın notları: [`docs/yayin-notlari.md`](docs/yayin-notlari.md). Uyum kataloğunun kapsamı ve bilinen boşlukları: [`docs/uyum-kapsam.md`](docs/uyum-kapsam.md); bakım takvimi: [`docs/uyum-bakim.md`](docs/uyum-bakim.md).

## Veri dağıtılmaz

Bu depo **hazır indeks, korpus ya da kaynak verisi yayımlamaz**. Kod, şemalar, kaynak manifestleri ve test fixture'ları açıktır; her kurulum kendi arşivini kendisi çeker: canlıdan okunan belgelerden ve (isteğe bağlı) açık lisanslı (CC0) hazır veri setlerinden. Ticari kullanımı yasaklayan lisanslı (ör. CC BY-NC) veri **alınmaz**. Kullanılan veri setleri ve sürümleri: [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Kaynak etiği ilkeleri

Kaynaklar kamu kurumlarının siteleridir; yorulmamaları ve paylaşılan çıkış IP'sinin engellenmemesi tasarımın parçasıdır.

- **Dürüst kimlik:** her istek `User-Agent: loop-hukuk-altyapi/<sürüm> (+<iletişim adresi>)` taşır. İletişim adresi kurulumu yapan kişiden gelir; boşsa **hiç istek çıkmaz**. Tarayıcı ya da başka bir ürünün kimliği taklit edilmez.
- **Hız sınırı kaynak başınadır** ve kova bekçisi tarafından uygulanır (eşzamanlılık 1). Hızı birden çok IP, proxy ya da Worker kopyasıyla katlamak yasaktır.
- **CAPTCHA ve WAF aşılmaz.** İşaret görülürse istek durur, sonuç `insan_dogrulamasi` olur ve kovanın devresi açılır; devre kesici atlatılmaz.
- **TLS doğrulaması hiçbir yerde kapatılmaz.** Zinciri eksik bir kaynak için doğrulama gevşetilmez; eksik halka sabitlenmiş ara sertifikayla tamamlanır (TLS köprüsü).
- **Önce izin:** bir kaynağa yalnız manifestinde `durum: aktif` ise gidilir. Aktifleştirme, robots/koşullar incelemesine ve (gerektiğinde) kullanıcı onayına bağlıdır; kayıtlar [`docs/izinler/`](docs/izinler/) altındadır. Giriş, e-imza ya da CAPTCHA isteyen sistemler kapsam dışıdır (`sources/kapali.yaml`).
- **Kişisel veri:** arşive giren metin ve sorgular maskelenir (TCKN, IBAN, telefon, e-posta, adres); günlüklere sorgu metni, kişi adı ve belirteç yazılmaz.
- **Testler hiçbir canlı siteye çıkmaz.**

## Adı

Düstur, Türkiye'de kanunların resmî olarak toplandığı külliyatın adıdır; günlük dilde «ilke, kural» demektir. Bu proje o yayınla ya da herhangi bir kamu kurumuyla bağlantılı değildir. Kodda ve kaynaklara giden `User-Agent` kimliğinde projenin ilk adı olan `loop-hukuk-altyapi` durur.

## Depo yapısı

| Yol | İçerik |
|---|---|
| `gateway/` | Cloudflare Worker (TypeScript): kapı, kaynak adaptörleri, arşiv (`src/arsiv/`), uyum motoru (`src/uyum/`), TLS köprüsü (`kaplar/tls-koprusu/`), vitest testleri |
| `contract/` | Sözleşmeler: JSON Şemalar, araç sözleşmesi (`araclar.json`), `tr://` adres biçimi (`tr-uri.md`), fixture'lar |
| `sources/` | Kaynak manifestleri (`aktif`, `olculecek`, `izin_bekliyor`, `kapali`) ve doğrulayıcı |
| `kurallar/` | Uyum kural kataloğu (YAML kuralları ve bağımsız inceleme notları) |
| `adapters-tr/` | Emekli Python sözleşme ikizi: davranış örneği ve test kaynağı (çalıştırılmaz); manifest politikası testleri |
| `tools/` | Ölçüm, kabul ve yayın araçları (kurulum için gerekmez) |
| `docs/` | Kurulum rehberi, yayın notları, bakım runbook'ları, ölçüm raporları, izin kayıtları, kaynak koşulları, depo görselleri |

## Geliştirme ve test

```sh
cd gateway
npm ci
npm test                  # tsc --noEmit + vitest (ağsız; Miniflare)
```

Python tarafı (manifest politikası ve kabul betiği testleri):

```sh
cd adapters-tr
uv sync --locked
uv run --locked pytest
uv run --locked pytest ../tools/kabul
uv run --locked python ../sources/validate.py
```

Üretilen dosyalar (`gateway/src/uretilen/`, `contract/araclar.json`) kaynaklarından üretilir; CI «güncel mi» denetimi yapar (`gateway/` içinde: `npm run manifest -- --kontrol`, `npm run kurallar -- --kontrol`, `npm run sureler -- --kontrol`, `npm run uyum-proje -- --kontrol`, `npm run olcum-hedefleri -- --kontrol`, `node scripts/araclar-sozlesme.mjs --kontrol`, `node scripts/isci-sema.mjs --kontrol`). İş akışı: `.github/workflows/ci.yml`.

Katkı: [`CONTRIBUTING.md`](CONTRIBUTING.md). Güvenlik açığı bildirimi: [`SECURITY.md`](SECURITY.md).

## Lisans

Kod ve belgeler [MIT Lisansı](LICENSE) ile sunulur. Bu lisans yalnız bu deponun içeriğini kapsar; kaynak sitelerden okunan belgeler ve veri setleri kendi koşullarına tabidir ([`docs/kaynak-kosullari.md`](docs/kaynak-kosullari.md)). Üçüncü taraf bileşenlerin ve verilerin lisansları ve köken kayıtları [`THIRD-PARTY.md`](THIRD-PARTY.md) içindedir.
