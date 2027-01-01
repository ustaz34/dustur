<h1>
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/gorsel/dustur-koyu-durgun.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/gorsel/dustur-acik-durgun.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/gorsel/dustur-koyu.svg">
    <img src="docs/gorsel/dustur-acik.svg" alt="Düstur" width="560">
  </picture>
</h1>

**Düstur**, yapay zekâ ajanınıza Türk hukukunun resmî kaynaklarını açan, kendi Cloudflare hesabınızda çalışan bir MCP sunucusudur. Ajan mevzuatı, mahkeme ve kurul kararlarını, Resmî Gazete'yi kaynağından okur; her yanıt künyeyi, resmî bağlantıyı ve kaynağa ulaşılıp ulaşılamadığını taşır.

**Kimin için:** ürününü Türkiye'ye uyumlu yapmak isteyen geliştiriciler ve hukuk araştırması yapan ajanlar.

**Hukuki görüş değildir:** avukatın yerini tutmaz, içeriğini bir hukukçu onaylamamıştır.

Buradan başlayın: [kurulum](#kendi-cloudflare-hesabında-kur), [Claude Code'a bağlama](#claude-codea-bağla), [araçlar](#araçlar), [kaynakların kullanım koşulları](docs/kaynak-kosullari.md), [yayın notları](docs/yayin-notlari.md), [bozulunca ne yapılır](docs/ariza.md).

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

81 saniyede ne olduğu ve ne yaptığı (konuşma yok, sözler ekranda yazıyor):

https://github.com/user-attachments/assets/ae28381c-ff3b-448e-93d3-7ba537671f49

## Üç soru, üç yanıt

Bağladıktan sonra ajanınıza sıradan cümlelerle sorarsınız. Aşağıdaki yanıtlar 27 Aralık 2026'da yayındaki sürümden alındı, burada kısaltıldı.

### «İnternetten satış yaptım, müşteri 1 Aralık'ta teslim aldı. Cayma süresi ne zaman bitiyor?»

<img align="left" src="docs/gorsel/cilt-tuketici.svg" alt="Raftan çekilen cilt: 6502 sayılı Kanun, madde 48" width="80">

**En erken 14 Aralık 2026 Pazartesi, en geç 15 Aralık 2026 Salı.**

6502 sayılı Kanunda gün sayma kuralı yok, bu yüzden iki okuma var: ilk gün sayılırsa süre 14 Aralık'ta, sayılmazsa 15 Aralık'ta biter. Satıcıysanız müşterinin en geç tarihe kadar gönderdiği bildirimi, size sonra ulaşsa bile, geri çevirmeyin.

Dayanak, [6502 m. 48/4](https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6502&MevzuatTur=1&MevzuatTertip=5): «Tüketici, on dört gün içinde herhangi bir gerekçe göstermeksizin ve cezai şart ödemeksizin sözleşmeden cayma hakkına sahiptir.» Hesap, tüketicinin cayma hakkı konusunda gerektiği gibi bilgilendirildiğini kabul eder.<br clear="left">

### «Kira tespit davasında Yargıtay'ın son kararlarını bul, künyelerini ve bağlantılarını ver.»

<img align="left" src="docs/gorsel/cilt-borclar.svg" alt="Raftan çekilen cilt: 6098 sayılı Kanun, madde 344" width="80">

**5. Hukuk Dairesi**, 5 Ekim 2026: E. 2026/19903, K. 2026/14509 ([resmî metin](https://mevzuat.adalet.gov.tr/ictihat/1243416300))

**12. Hukuk Dairesi**, 24 Eylül 2026: E. 2026/2003, K. 2026/5643 ([resmî metin](https://mevzuat.adalet.gov.tr/ictihat/1241212100))

**5. Hukuk Dairesi**, 21 Eylül 2026: E. 2026/3972, K. 2026/13508 ([resmî metin](https://mevzuat.adalet.gov.tr/ictihat/1239926600))

Burada yalnız künye var; kararın ne dediği metnindedir. Karara dayanmadan metnini okuyun.<br clear="left">

### «Kayıt formunda telefon ve doğum tarihi topluyoruz. KVKK açısından nelere dikkat etmeliyim?»

<img align="left" src="docs/gorsel/cilt-kisisel-veri.svg" alt="Raftan çekilen cilt: 6698 sayılı Kanun, madde 10" width="80">

**m. 10:** aydınlatma yükümlülüğü doğar; kişiye verilecek zorunlu bilgiler bu maddededir.

**m. 7:** işlemeyi gerektiren sebep kalkınca veri silinir, yok edilir ya da anonim hâle getirilir.

**m. 12/5:** veri kanuni olmayan yollarla başkalarının eline geçerse bu, en kısa sürede ilgilisine ve Kurula bildirilir.

Yanıttaki yükümlülüklerin üçü bunlar (dayanak: [6698 sayılı Kanun](https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5)). Listede olmayan yükümlülük yok demek değildir. Şemanızı da gösterebilirsiniz: «Bu veritabanı şemasında KVKK açısından nelere dikkat etmeliyim?»<br clear="left">

### Ajan ne görür

Bütün araçlar aynı zarfı kullanır. Kaynağa ulaşılamazsa `durum: "kaynak_erisilemedi"` ve nedeni döner; bu, «sonuç yok» demek değildir.

<details>
<summary>İlk sorunun ham yanıtı (JSON)</summary>

İlk soruda ajan `hesapla` aracını çağırır. Yanıtın kısaltılmış hâli; `metin_karsilastirilamadi` uyarısı arşivsiz kurulumda görünür:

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

</details>

## Kendi Cloudflare hesabında kur

En kısa yol; Docker, alan adı ve veritabanı istemez. Bloklar bash içindir; PowerShell karşılıkları ve ayrıntılar: [`docs/kurulum.md`, «En kısa yol»](docs/kurulum.md#en-kısa-yol).

1. Ücretsiz bir [Cloudflare hesabı](https://dash.cloudflare.com/sign-up) açın, Node.js 24.15.0 kurun. [`docs/kaynak-kosullari.md`](docs/kaynak-kosullari.md) belgesini okuyun: bazı kaynaklar yalnız kişisel kullanıma açıktır.

2. Depoyu alın, hesabınıza girin, yapılandırmanızı üretin. ZIP indirmeyin: bazı denetimler onda çalışmaz.

   ```sh
   git clone https://github.com/ustaz34/dustur.git
   cd dustur/gateway
   npm ci
   npx wrangler login
   npm run kisa-yapilandirma
   ```

3. Yayımlayın; çıktıdaki `workers.dev` adresinizi not edin.

   ```sh
   npx wrangler deploy -c wrangler.yerel-kisa.jsonc
   ```

4. Bir anahtar üretip `GELISTIRME_API_ANAHTARI` adıyla secret olarak verin. Anahtarı hemen parola yöneticinize kaydedin: Cloudflare onu bir daha göstermez.

   ```sh
   export HUKUK_MCP_ANAHTARI="$(node -p "require('crypto').randomBytes(48).toString('base64url')")"
   printf '%s' "$HUKUK_MCP_ANAHTARI" | npx wrangler secret put GELISTIRME_API_ANAHTARI -c wrangler.yerel-kisa.jsonc
   ```

5. Kendi adresinizi ve iletişim adresinizi yazıp yeniden yayımlayın. İletişim adresi (bir site adresi) kaynaklara giden isteklerde görünür; boşsa hiç istek çıkmaz. Üç değeri her yeniden yayında verin: verilmezse kapı kapanır.

   ```sh
   npx wrangler deploy -c wrangler.yerel-kisa.jsonc \
     --var "MCP_RESOURCE:https://ustaz-hukuk.<alt-alan>.workers.dev/mcp" \
     --var "ORTAM:gelistirme" \
     --var "UA_ILETISIM:<iletişim adresiniz>"
   ```

6. [Claude Code'a bağlayın](#claude-codea-bağla).

Bu kurulumda canlı kaynaklar, süre hesabı ve uyum denetimi çalışır. Arşiv, kanun geçmişi ve takibi, madde metninde konu araması, makale künyeleri ve KVKK kurul kararları yoktur; onlar için tam kuruluma geçin.

**Kapıyı 13 Haziran 2027'ye kadar güncelleyin:** sürelerin doğrulaması o gün dolar, sonrasında `hesapla` tarih vermez.

### Tam kurulum

**Adım adım rehber: [`docs/kurulum.md`](docs/kurulum.md)** (önkoşullar, Cloudflare kaynakları, TLS köprüsü, deploy sırası, Access, maliyet ve tavan dışı kalemler). Sıra önemlidir: kaynaklar ve köprü kapıdan **önce** açılır. Arşiv boş başlar: madde metninde konu araması için `mevzuat-tohum` adımını da koşturun (15. adım).

Her kurulum **tek sahiplidir**: kendi Cloudflare hesabınızda, kendi anahtarlarınız, Access ayarlarınız ve kaynaklara giden isteklerin iletişim adresiyle çalışır. Alan adı gerekmez (`workers.dev`).

## Claude Code'a bağla

Üç yol var. İlk ikisi `ORTAM=gelistirme`, sonuncusu `ORTAM=uretim` ister.

### Anahtarla

`ORTAM=gelistirme`; en kısa yol bunu kurar. Yalnız sizin kullanacağınız kurulum içindir. Anahtarı `HUKUK_MCP_ANAHTARI` ortam değişkenine koyun, projenizin `.mcp.json` dosyasına yazın:

```json
{
  "mcpServers": {
    "dustur": {
      "type": "http",
      "url": "https://ustaz-hukuk.<alt-alan>.workers.dev/mcp",
      "headers": { "Authorization": "Bearer ${HUKUK_MCP_ANAHTARI}" }
    }
  }
}
```

Bütün projelerinizde kullanmak için aynı ayarı komutla ekleyin; tek tırnak önemlidir, anahtar dosyaya değil değişkenin adı yazılır:

```sh
claude mcp add --transport http --scope user dustur 'https://ustaz-hukuk.<alt-alan>.workers.dev/mcp' --header 'Authorization: Bearer ${HUKUK_MCP_ANAHTARI}'
```

Ajanınız kapıya bağlıyken bile resmî sitelere kendi ağınızdan gidebilir (WebFetch, `curl`). İstemiyorsanız projenizin `CLAUDE.md` dosyasına şunu yazın:

```text
Türk hukuku için yalnız Düstur MCP'sini (bağlantı adı: dustur) kullan, alt ajanlara da bunu yaz; .gov.tr adreslerine doğrudan gitme
```

### Bulut oturumunda, masaüstünde ve telefonda

Bilgisayarınızdaki kayıt bulut oturumuna geçmez. Bunun yerine Düstur'u claude.ai hesabınıza [özel bağlayıcı](https://claude.com/docs/connectors/custom/add-unlisted) olarak ekleyin; aynı hesapla açtığınız bütün oturumlarda görünür.

1. [Bağlayıcılar](https://claude.ai/customize/connectors) sayfasında özel bağlayıcı ekleyin; adını `Dustur`, adresini şöyle yazın: `https://ustaz-hukuk.<alt-alan>.workers.dev/mcp`
2. Kimlik doğrulamada API anahtarını seçin; başlık `Authorization`, biçim `Bearer`, değer anahtarınızdır. Anahtarı sohbete ya da depoya yazmayın.
3. Yeni bir oturumda «Düstur nasıl kullanılır?» diye sorun.

Anahtarı değiştirirseniz bağlayıcıyı kaldırıp yeniden eklemeniz gerekir. Bulut makinesi geçicidir: ajanın projeye yazdığı `docs/hukuk/` dosyalarını commit edip gönderin. `.gitignore`daki `docs/hukuk/abonelik.yerel.json` gönderilmez, oturumla birlikte kaybolur; özel depoda bu ayrıntılar `abonelik.json`da durabilir. Kaybolursa abonelik sürer; satırların nasıl yeniden kurulacağı [`docs/kurulum.md`](docs/kurulum.md) §A.14'tedir.

### OAuth ile

`ORTAM=uretim`; varsayılan. Cloudflare Access ister ([`docs/kurulum.md`](docs/kurulum.md) §A.7). Anahtar tutmazsınız; Claude Code'da `/mcp` yazıp tarayıcıda onay verirsiniz. Bu yol testlerle sınandı, canlı bir kurulumda henüz denenmedi.

```sh
claude mcp add --transport http dustur 'https://ustaz-hukuk.<alt-alan>.workers.dev/mcp'
```

## Araçlar

Aracı siz seçmezsiniz; ajan soruya göre çağırır. Girdi sözleşmesi: [`contract/araclar.json`](contract/araclar.json).

### Bul

- `mevzuat_ara`: kanun, yönetmelik, tebliğ ya da tek madde
- `karar_ara`: Yargıtay, Danıştay, istinaf, ilk derece ve Anayasa Mahkemesi kararları
- `kurum_karari_ara`: KVKK, Rekabet, SPK, Reklam Kurulu ve öbür kurumların karar, bülten ve genelgeleri
- `resmi_gazete_ara`: Resmî Gazete'nin bir günde ya da en çok 14 günde yayımladıkları
- `resmi_veri`: hukuki dayanak sayılmayan resmî belgeler (TÜFE ve kira artış oranı, AB mevzuatı, sözleşmelerin tarafları, istatistikler)

### Oku

- `mevzuat_getir`: kanunun, yönetmeliğin, tebliğin ya da tek maddenin metni
- `karar_getir`: mahkeme kararının metni
- `kurum_karari_getir`: kurum kararının, bültenin ya da genelgenin metni

### Doğrula

- `kunye_dogrula`: bir karar ya da kanun maddesi atfı gerçekten var mı, alıntı tutuyor mu
- `karsi_tez_tara`: aynı konuda farklı sonuca varan kararlar, sonucuna göre gruplu. Ana listeye yalnız konusu mahkemenin kendi gerekçesinde geçen Yargıtay dairesi kararlarını alır ve o cümleyi gösterir; konuların bir bölümünde liste bu yüzden boş kalır ve yanıt bunu söyler. Karara dayanmadan metnini okuyun.

### Hesapla ve denetle

- `hesapla`: yasal sürenin son günü
- `ceza_tutari`: idari para cezasının istenen yıldaki tutarı, yeniden değerleme adımlarıyla
- `uyum_kontrol`: yazdığınız özelliğin tetiklediği yükümlülükler, dayanak maddesiyle
- `sema_tara`: veritabanı şemasındaki kişisel veri sütunları

### İzle

- `mevzuat_tarihce`: kanunun ya da maddenin ne zaman, hangi düzenlemeyle değiştiği
- `mevzuat_takip`: izlemeye aldığınız kanunda son bakıştan beri değişen var mı (sorunca söyler, bildirim göndermez)
- `proje_takip`: programınızı ilgilendiren mevzuata abonelik; değişiklik çıkınca haber kendiliğinden gelir ([aşağıda](#proje-aboneliği))
- `kaynak_saglik`: kaynakların o anki durumu

### Planla ve birleştir

- `yetenek_getir`: hukuki bir işin adım adım planı. On dört plan vardır; nereden başlayacağınızı bilmiyorsanız «Düstur'la neler yapabilirim?» diye sorun. Planlar (`gateway/yetenekler/`) MCP Skills uzantısıyla, bu uzantıyı bilmeyen istemciye bu araçla verilir; hukukçu incelemesinden geçmediler.
- `toplu_sorgu`: birden çok arama, atıf ve belge tek istekte

### Eski adlar

- `ictihat_ara`, `ictihat_getir`, `aym_ara`, `aym_getir`: karar araçlarının eski adları. Yeni işte `karar_ara` ve `karar_getir` kullanın.

## Proje aboneliği

Programınızın dayandığı hukuk değişince haber size gelsin istiyorsanız Claude Code'a «bu projeyi mevzuata bağla» yazın. Kod yazılmamış olabilir: ajan programı ya da fikri inceler, izlenecek düzenlemeleri kendisi bulup abone olur, her satırın nedenini gösterir ve çıkarılacak ya da eklenecek olanı sorar.

- **Evetiniz olmadan yapılmayanlar:** deponuza iş dosyası konması, programınızın adresinin eklenmesi, commit ve push, projenin silinmesi. Vazgeçerseniz «bu projenin aboneliğini kaldır» deyin; silme geri alınamaz.
- **Kanallar:** projenin GitHub'ında açılan kayıt, programınızın adresine giden imzalı mesaj, Claude Code'da `proje_takip`. İlk ikisinden biri yeter; ikisi birlikteyken biri susarsa öbürü bunu söyler.
- **Ne zaman:** Resmî Gazete günde dört kez okunur. Haber aynı gün hedeflidir, dakikasında değildir.
- **Sunucuya ne gider:** yalnız düzenlemenin adresi ve adı, konu ve kurul. Dosya yolu, gerekçe ve kod projede kalır.
- **Sınırı:** uyum kuralları bütün hukuku kapsamaz, ajanın bulamadığı düzenleme izlenmez; listeyi gözden geçirin. Haber neyin değiştiğini gösterir, ne yapılacağını söylemez.
- **Durumu:** 27 Aralık 2026'da yayımlandı. Kanun değişikliği ve Anayasa Mahkemesi iptali okuması kapalı sınavdan geçti; yönetmelik ve tebliğ haberlerinin ölçümü sürüyor, bitene kadar onları deneme sayın ([sonuçlar](docs/olcum/2026-12-27-proje-aboneligi.md)).

Bunun için ayrı bir bildirim Worker'ı kurulur (`docs/kurulum.md` A.14); kurulu değilse `proje_takip` bunu söyler, öbür araçlar etkilenmez.

**Arıza haberi:** bozulan kaynak, düşen gece işi, dolan kota ya da yaklaşan bakım günü, sormanız beklenmeden oturum başında ajanınıza söylenir; GitHub işi bağlı projede ayrıca «Düstur sunucusunda arıza» kaydı açılır ve düzelince kapanır.

## Ücret

- **Ücretsiz plan:** en kısa yol ücretli bir bileşen istemez, ama ücretsiz planda canlı denenmedi. O planda istek başına işlemci süresi 10 ms'dir; uzun karar ve kanun metinlerinde, bir de günlük kaynak denemesinde aşılması beklenir (deneme yarıda kalırsa bazı kaynakların durumu `kaynak_saglik`ta kanıtsız kalır). KV'ye günde 1.000 yazma hakkı vardır; dolunca yanıtlar sürer, önbellek o gün yeni kayıt almaz.
- **Workers Paid (ayda 5 $):** arşivle birlikte tam kurulum bu plana göre yazıldı.
- **Üstüne ne gelir:** arşivin veritabanı, anlam dizini ve depolaması için ayda yaklaşık 1 $ beklenir. Bu kalemlerin tavanı koddadır; tavanın dışında kalanlar [`docs/kurulum.md`](docs/kurulum.md) §D.1'dedir. Kendi hesabınızda bütçe uyarısı kurun.

## Kapsam

<!-- sayilar: araç, kaynak, kural, süre ve iş planı sayıları yalnız bu bölümde geçer; araç listesi «Araçlar» bölümündedir -->

29 Aralık 2026: 24 araç, 48 etkin kaynak, 73 uyum kuralı (65'i ajan incelemeli, 8'i taslak), 19 yasal süre, 14 iş planı.

Mevzuat, Resmî Gazete, mahkeme kararları, kurul ve kurum kararları, üç ilin genel emirleri, dört büyükşehir belediyesinin yönetmelikleri; ayrıca hukuki dayanak sayılmayan resmî veriler. Tam liste aşağıda.

Düstur, Türk hukukunun resmî kaynaklarına **ajanların ve geliştiricilerin bağlandığı uzak bir MCP kapısıdır** (Model Context Protocol, Streamable HTTP). Kapı gereken sayfaları açar, okur, yapılandırır ve cevaba **künye, resmî bağlantı ve kaynağın gerçek durumunu** ekler; kaynağa ulaşılamıyorsa bunu «sonuç yok» diye göstermez.

Mahkeme düzeyi verilmeyen karar araması yalnız Yargıtay ve Danıştay'ı tarar. Doğrudan Yargıtay API'si kapalıdır; Yargıtay kararları Bedesten üzerinden gelir.

<details>
<summary>Kaynakların tam listesi</summary>

**Mevzuat, mahkemeler ve kurumlar.** «Yalnız künye ve bağlantı» yazmayanların metni de okunur.

| Kaynak | Ne verir |
|---|---|
| `bedesten` | Yargı kararları ve mevzuat |
| `aym` | Anayasa Mahkemesi kararları |
| `resmi_gazete` | Resmî Gazete |
| `mevzuat_gov` | mevzuat.gov.tr; yönetmelik ve tebliğin güncel metni, öbürlerinde yedek |
| `uyusmazlik` | Uyuşmazlık Mahkemesi kararları; kişi adları gizlenir |
| `hudoc` | Avrupa İnsan Hakları Mahkemesi kararları (`karar_ara`, `mahkeme_duzeyi: ["aihm"]`) |
| `kvkk` | KVKK Kurul kararları; TLS köprüsü deploy edilince |
| `rekabet` | Rekabet Kurulu kararları |
| `reklam` | Reklam Kurulu bültenleri; kişi adları gizlenir |
| `spk` | SPK bültenleri; kişi ve şirket adları gizlenir |
| `tbb` | Barolar Birliği kararları; kişi adları gizlenir |
| `tihek` | TİHEK kararları; kişi adları gizlenir |
| `kgk` | KGK duyuruları |
| `btk` | BTK Kurul kararları |
| `tcmb` | Merkez Bankası mevzuatı; Word, Excel ve zip dosyalarının yalnız künyesi ve bağlantısı |
| `bddk` | BDDK düzenlemeleri ve Kurul kararları; BDDK sitesinin dışına bağlanan satırın yalnız künyesi ve bağlantısı |
| `sayistay` | Sayıştay daire kararları; yalnız künye ve bağlantı |
| `hsk` | HSK ilke kararları |
| `yuksekogretim` | YÖK usul ve esasları |
| `cigm`, `higm`, `bilirkisilik` | Adalet Bakanlığı genelgeleri |
| `arabuluculuk` | Arabuluculuk Asgari Ücret Tarifesi |
| `csgb` | Çalışma Bakanlığı, kamu toplu sözleşmeleri; yalnız künye ve bağlantı |
| `rtuk` | RTÜK kararları; yalnız künye ve bağlantı |
| `bedk` | BEDK karar kitabı; yalnız künye ve bağlantı |
| `sanliurfavalilik` | Şanlıurfa'nın genel emirleri |
| `giresunvalilik`, `mersinvalilik` | Giresun'un ve Mersin'in genel emirleri; yalnız künye ve bağlantı |
| `kayseribelediye`, `gaziantepbelediye`, `bursabelediye`, `denizlibelediye` | Dört büyükşehir belediyesinin yönetmelikleri |

**`resmi_veri` aracıyla gelenler.** Bu aracın verdiği hiçbir belge tek başına hukuki dayanak değildir.

| Kaynak | Ne verir |
|---|---|
| `tufe` | TÜFE'nin yıllık ve aylık değişimi (2005'ten bugüne); kira artışında kullanılan on iki aylık ortalama, tablodan hesaplanarak |
| `ab_baskanligi` | AB ortaklık belgeleri, metniyle |
| `cellar` | AB mevzuatının künyesi ve İngilizce metni; ABAD kararlarının yalnız künyesi ve bağlantısı |
| `hcch` | Lahey sözleşmelerinin tarafları |
| `untc` | BM insan hakları sözleşmelerinin tarafları |
| `clout` | Viyana Satım Sözleşmesi hakkında yabancı mahkeme ve hakem kararları; yalnız künye ve bağlantı, dava adı verilmez, özet BM sitesinde okunur |
| `tbmm` | TBMM Kütüphanesi'nin yayınları; yalnız künye ve bağlantı |
| `disisleri_arsiv` | Kurucu antlaşmalar; yalnız künye ve bağlantı |
| `cte_istatistik` | Cezaevi istatistikleri; yalnız künye ve bağlantı |
| `adana_bam`, `ankara_bam`, `ankara_bim`, `erzurum_bam` | Mahkeme faaliyet raporları; yalnız künye ve bağlantı |
| `ankara_meclis` | Ankara meclis kararları; yalnız künye ve bağlantı |
| `izmir_acik_veri` | İzmir'in veri kümelerinin sayfası |

Birleşmiş Milletler'in iki kaynağı (`untc`, `clout`) yalnız kişisel ve ticari olmayan kullanım içindir; satış, yeniden dağıtım ve derleme yasaktır.

`arabuluculuk`, `bilirkisilik`, `cigm`, `csgb`, `higm`, `hsk`, `rtuk`, `tbb`, `uyusmazlik` ve `yuksekogretim` 25 Aralık 2026'da eklendi. `kgk`, `tihek`, `bedk`, valilikler, belediyeler ve `resmi_veri` kaynakları 26 Aralık 2026'da canlıya alındı. `hudoc`, `btk`, `tcmb`, `sayistay`, `bddk` ve `tufe` 29 Aralık 2026'da eklendi; altısı da yalnız kendi kullanımınız içindir.

</details>

Ayrıntı ve öteki bilinen sınırlamalar: [`docs/yayin-notlari.md`](docs/yayin-notlari.md). Uyum kataloğunun kapsamı ve bilinen boşlukları: [`docs/uyum-kapsam.md`](docs/uyum-kapsam.md); bakım takvimi: [`docs/uyum-bakim.md`](docs/uyum-bakim.md). Bir şey bozulunca: [`docs/ariza.md`](docs/ariza.md).

## Ne değildir

- Avukat ya da hukuk bürosu arayüzü, dilekçe üretimi, müvekkil yönetimi **değildir**; kullanıcıları geliştiriciler ve ajanlardır.
- **Satılan bir ürün değildir, satılamaz da.** Kodu herkese açıktır; satmak ve bir ürüne gömmek yasaktır ([Lisans](#lisans)); herkes kendi hesabına, kendi kullanımı için kurar. Bazı kaynakların koşulları da yalnız kişisel kullanıma izin verir ([`docs/kaynak-kosullari.md`](docs/kaynak-kosullari.md)).
- **Hukuki görüş değildir.** Uyum katmanı «uygundur» ya da «yükümlülük yok» demez; yalnız kaynaklı kuralları ve kalan belirsizlikleri listeler.
- **Hukukçu onaylı değildir.** Kural kataloğundaki kuralların hiçbirini bir hukukçu onaylamamıştır ve ileride onaylanması öngörülmüyor; en üst düzey «ajan incelemeli»dir (kaynak doğrulanmış, bağımsız bir inceleme ajanı sınamış) ve yanıtlar bunu açıkça söyler. İçtihat eğilimi gibi içerik yalnız kararlardan sayılı ve kaynaklı iddialarla sınırlıdır.

## Kaynak etiği ilkeleri

Kaynaklar kamu kurumlarının siteleridir; yorulmamaları ve paylaşılan çıkış IP'sinin engellenmemesi tasarımın parçasıdır.

- **Dürüst kimlik:** her istek `User-Agent: loop-hukuk-altyapi/<sürüm> (+<iletişim adresi>)` taşır. İletişim adresi kurulumu yapan kişiden gelir; boşsa **hiç istek çıkmaz**. Tarayıcı ya da başka bir ürünün kimliği taklit edilmez.
- **Hız sınırı kaynak başınadır** ve kova bekçisi tarafından uygulanır (eşzamanlılık 1). Hızı birden çok IP, proxy ya da Worker kopyasıyla katlamak yasaktır.
- **CAPTCHA ve WAF aşılmaz.** İşaret görülürse istek durur, sonuç `insan_dogrulamasi` olur ve kovanın devresi açılır; devre kesici atlatılmaz.
- **TLS doğrulaması hiçbir yerde kapatılmaz.** Zinciri eksik bir kaynak için doğrulama gevşetilmez; eksik halka sabitlenmiş ara sertifikayla tamamlanır (TLS köprüsü).
- **Önce izin:** bir kaynağa yalnız manifestinde `durum: aktif` ise gidilir. Aktifleştirme, robots/koşullar incelemesine ve (gerektiğinde) kullanıcı onayına bağlıdır; kayıtlar [`docs/izinler/`](docs/izinler/) altındadır. Giriş, e-imza ya da CAPTCHA isteyen sistemler kapsam dışıdır (`sources/kapali.yaml`).
- **Kişisel veri:** arşive giren metin ve sorgular maskelenir (TCKN, IBAN, telefon, e-posta, adres); günlüklere sorgu metni, kişi adı ve belirteç yazılmaz.
- **Testler hiçbir canlı siteye çıkmaz.**

### Veri dağıtılmaz

Bu depo **hazır indeks, korpus ya da kaynak verisi yayımlamaz**. Kod, şemalar, kaynak manifestleri ve test fixture'ları açıktır; her kurulum kendi arşivini kendisi çeker: canlıdan okunan belgelerden ve (isteğe bağlı) açık lisanslı (CC0) hazır veri setlerinden. Ticari kullanımı yasaklayan lisanslı (ör. CC BY-NC) veri **alınmaz**. Kullanılan veri setleri ve sürümleri: [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Depo yapısı

Kapı, Cloudflare Workers üzerinde çalışan bir TypeScript uygulamasıdır: kaynak adaptörleri, hız sınırı ve devre kesici uygulayan kova bekçisi (Durable Object), katmanlı bir arşiv (D1 FTS + Vectorize + R2) ve bir uyum katmanı (`uyum_kontrol`, `sema_tara`).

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

<details>
<summary>Üretilen dosyaların denetimi</summary>

Üretilen dosyalar (`gateway/src/uretilen/`, `contract/araclar.json`) kaynaklarından üretilir; CI «güncel mi» denetimi yapar. `gateway/` içinde:

```sh
npm run manifest -- --kontrol
npm run kurallar -- --kontrol
npm run sureler -- --kontrol
npm run uyum-proje -- --kontrol
npm run olcum-hedefleri -- --kontrol
node scripts/araclar-sozlesme.mjs --kontrol
node scripts/isci-sema.mjs --kontrol
```

İş akışı: `.github/workflows/ci.yml`.

</details>

Katkı: [`CONTRIBUTING.md`](CONTRIBUTING.md). Güvenlik açığı bildirimi: [`SECURITY.md`](SECURITY.md).

## Adı

Düstur, Türkiye'de kanunların resmî olarak toplandığı külliyatın adıdır; günlük dilde «ilke, kural» demektir. Bu proje o yayınla ya da herhangi bir kamu kurumuyla bağlantılı değildir. Kodda ve kaynaklara giden `User-Agent` kimliğinde projenin ilk adı olan `loop-hukuk-altyapi` durur.

## Lisans

**Ücretsizdir; kendi işinizde kullanabilirsiniz, satamazsınız ve ürününüze gömemezsiniz.** Kod ve belgeler iki lisansla sunulur, size uyanı seçersiniz: PolyForm Noncommercial 1.0.0 ya da PolyForm Internal Use 1.0.0. Kısaca (bağlayıcı olan [`LICENSE`](LICENSE) metnidir):

- **Ticari olmayan her kullanım serbest:** kişisel kullanım, öğrenme, araştırma, hobi projesi; hayır, eğitim ve kamu kurumları. Kodu değiştirebilir ve paylaşabilirsiniz; lisans metni ile `Required Notice` satırı kopyada kalır.
- **Kendi işinizde araç olarak kullanmak serbest:** avukat kendi bürosunda, geliştirici ticari de olsa kendi projesini geliştirirken kullanabilir. Bu durumda Düstur'un kopyasını başkasına dağıtamazsınız.
- **Projenizde kalabilenler:** Düstur'un verdiği yanıtlar ve takip için projenize koyduğu dosyalar.
- **Yasak:** satmak, ticari bir ürüne ya da hizmete gömmek, ticari bir ürün ya da hizmet olarak sunmak. Bunun için depo sahibinden ayrıca yazılı izin gerekir.
- **Kaynakların kendi koşulları ayrıdır:** bazıları yalnız kişisel kullanıma izin verir. İşinizde kullanacaksanız önce [`docs/kaynak-kosullari.md`](docs/kaynak-kosullari.md) dosyasını okuyun.

Bu lisans yalnız bu deponun içeriğini kapsar; kaynak sitelerden okunan belgeler ve veri setleri kendi koşullarına tabidir. Üçüncü taraf bileşenlerin ve verilerin lisansları ve köken kayıtları [`THIRD-PARTY.md`](THIRD-PARTY.md) içindedir.
