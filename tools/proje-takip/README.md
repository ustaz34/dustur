# Projede mevzuat takibi

Projenizin izlediği bir kanun, yönetmelik ya da tebliğ Resmî Gazete'de değişince haber iki yoldan gelir:

| Kanal | Ne kurulur | Haber nerede görünür |
|---|---|---|
| GitHub | `mevzuat-takip.yml`, `mevzuat-takip.mjs` | Projenizde `mevzuat` etiketli kayıt (issue); e-postasını GitHub yollar |
| Programınız | `alici/node.mjs` ya da `alici/python.py` | Programınıza gelen imzalı mesaj; nasıl gösterileceği programa aittir |

Haber neyin değiştiğini, eski ve yeni metni, yürürlük gününü, resmî bağlantıyı ve programınızda değdiği yeri yazar. Hukuki değerlendirme içermez.

## Kurulum

Önce Düstur'u kendi Cloudflare hesabınıza kurun; proje aboneliği, bildirim Worker'ı ister ([kurulum belgesi](../../docs/kurulum.md), A.14). Haberler o Worker'dan gelir, başkasının sunucusuna abone olunmaz. `proje_takip`, Düstur'un MCP aracıdır.

### Claude Code ile

Projenizin dizininde Claude Code'a şunu deyin:

- **Kod varsa:** «Bu projeyi mevzuata bağla.»
- **Yalnız fikir varsa:** «Şöyle bir uygulama yapacağım: … Bunu mevzuata bağla.»

Claude izlenecek düzenlemeleri çıkarır, listeyi yazıp sunucuya yollar ve neyi neden eklediğini söyler. Depoya dosya koymadan, depo değişkeni yazmadan ve commit etmeden önce size sorar.

### Komutla

GitHub kanalını `bagla.mjs` kurar. Node 20 ya da üstü, `git` ve oturum açmış [`gh`](https://cli.github.com) ister. Komut projenizin dizininde, Düstur'un klonundaki yoluyla çalıştırılır:

```bash
node <klon>/tools/proje-takip/bagla.mjs bilgi
```

1. İzleme listesini yazın ([biçimi](#izleme-listesi)).
2. `bilgi` deponun numarasını (`depo.no`), ana dalını (`depo.dal`) ve eksikleri gösterir. Hiçbir şey değiştirmez.
3. Depoyu ekleyin: `proje_takip` aracının `depo_ekle` işlemi; `proje`, `depo_no` ve `dal` verilir. Yanıttaki `hedef_kitle` sonraki adımın adresidir.
4. `kur --adres <hedef_kitle>` ne yapacağını yazar. Uygunsa aynı komutu `--evet` ile yineleyin: iki iş dosyasını koyar, `BILDIRIM_ADRESI` depo değişkenini yazar, herkese açık depoda `docs/hukuk/abonelik.yerel.json` satırını `.gitignore`a ekler.
5. Dosyaları commit edip ana dala alın. Komut commit ve push yapmaz. Zamanlanmış iş yalnız ana daldaki dosyayla çalışır.
6. `proje_takip` aracının `dene` işlemi iki kanala da «deneme» diye işaretli bir haber yollar. GitHub kaydını beklemeden görmek için `bagla.mjs dene` komutunu çalıştırın.

Değiştirdiğiniz iş dosyasının üstüne yazılmaz; yazılsın isterseniz `--uzerine-yaz` ekleyin. Düstur'u güncelledikten sonra yeni iş dosyalarını almak için de `kur` komutunu bu seçenekle çalıştırın. Yarıda kalan kurulumda aynı komutu yineleyin.

Saklanacak anahtar yoktur. İş, GitHub'ın birkaç dakika geçerli kimlik belgesiyle tanınır; sunucu yalnız eklediğiniz depoyu kabul eder.

Bundan sonra liste **yalnız ana daldan** yenilenir: `abonelik.json` değişikliği ana dala girince ilk koşuda sunucuya gider. Listeden çıkan satırlar ayrıca kayda yazılır.

### Elle

`bagla.mjs` kullanmadan aynı iş (`gh` yerine GitHub'ın sayfaları da olur):

1. Dosyaları kopyalayın:
   - `mevzuat-takip.yml` → `.github/workflows/mevzuat-takip.yml`
   - `mevzuat-takip.mjs` → `.github/scripts/mevzuat-takip.mjs`
2. Deponun numarasını öğrenin (`gh api repos/SAHİP/DEPO --jq .id`) ve depoyu `depo_ekle` ile ekleyin.
3. Dönen `hedef_kitle` değerini depo değişkeni yapın: `gh variable set BILDIRIM_ADRESI --body "https://bildirim.example.com"`
4. Depoda Issues'u açın, dosyaları ana dala alın.
5. Denemek için: `gh workflow run mevzuat-takip.yml`

### İzleme listesi

`docs/hukuk/abonelik.json`:

```json
{
  "surum": 1,
  "proje": "magaza",
  "takip": [
    { "adres": "tr://kanun/6698/m9", "neden": "yurt dışı aktarım", "yerler": ["src/eposta/gonder.ts"] },
    { "adres": "tr://yonetmelik/20237", "ad": "Mesafeli Sözleşmeler Yönetmeliği", "yerler": ["src/siparis/iade.ts"] }
  ],
  "konular": ["elektronik ticaret"],
  "kurullar": ["Kişisel Verileri Koruma Kurulu"]
}
```

- `yerler` ve `neden` projenizden **çıkmaz**. Sunucuya yalnız `adres`, `ad`, `konular`, `kurullar` ve proje adı gider.
- Kanun dışındaki düzenlemede `ad` zorunludur: Resmî Gazete numara değil ad yazar.
- **Depo herkese açıksa** `yerler` ve `neden` alanlarını bu dosyaya yazmayın. İkisini `docs/hukuk/abonelik.yerel.json` dosyasında tutun ve o dosyayı `.gitignore`a ekleyin. Kayıtta o zaman yer yazmaz; «etkilenen yer listede yazmıyor; varsa bilgisayardaki `abonelik.yerel.json`dadır» denir. Programınızın adresi de herkese açık deponun kaydına yazılmaz; ulaşılamayan adres, uç kimliğinin son dört karakteriyle gösterilir.

### Programınızın kanalı

1. Alıcıyı programınıza ekleyin ya da olduğu gibi çalıştırın. Node örneği bağımlılıksızdır (Node 20 ve üstü). Python örneği `cryptography` paketini ister: `pip install cryptography`.
2. İnternetten erişilen bir `https` adresi verin (443 kapısı, alan adıyla).
3. Adresi ekleyin: `proje_takip` aracının `adres_ekle` işlemi. Dönen iki değeri programın ayarına yazın:

   | Ayar | Değer |
   |---|---|
   | `MEVZUAT_UC` | `uc`: uç kimliği |
   | `MEVZUAT_ACIK_ANAHTAR` | `anahtarlar` içindeki `acik` değeri; birden çoksa boşlukla ayrılır |
   | `MEVZUAT_NABIZ` | GitHub kanalı da kuruluysa `kapali` |

4. Sunucu önce bir sınama mesajı yollar (`takip.sinama`). Alıcı doğru yanıtı kendiliğinden verir; o zamana kadar adrese haber gitmez. Ayarları yazmadan önce gelen sınama kaçar, sunucu yeniden dener: 5 saniye, 5 dakika, 30 dakika sonra ve sürerek.

### Kaldırma

1. `bagla.mjs kaldir` neyi sileceğini yazar; `--evet` ile iki iş dosyasını ve `BILDIRIM_ADRESI` değişkenini siler. Değiştirdiğiniz dosyayı `--uzerine-yaz` olmadan silmez.
2. Silinen dosyaları commit edip ana dala alın.
3. `proje_takip` aracının `kaldir` işlemi projeyi, haberlerini ve program adreslerini sunucudan siler. **Geri alınamaz.**

Sıra önemlidir: proje önce sunucudan silinirse ana dalda duran iş her koşuda kimlik hatası alır. `abonelik.json`, `.gitignore` satırı ve GitHub'daki kayıtlar durur; istemiyorsanız elle silin.

## Hangi kanal neyi görür

İki kanal birbirini denetler. Biri şarttır, ikisi önerilir.

| Durum | İkisi varsa | Yalnız GitHub | Yalnız program |
|---|---|---|---|
| Sunucu Resmî Gazete'yi okuyamıyor | İkisi de haber verir | Kayıt açılır | Program mesaj alır |
| Sunucuya ulaşılamıyor | Kayıt açılır | Kayıt açılır | Haftalık nabız kesilir; alıcı 8 gün sonra uyarır |
| GitHub işi durdu | Program üç gün sonra mesaj alır | **Kendiliğinden duyulmaz**; Claude Code oturumunda `proje_takip` `durum` gösterir | – |
| Program kapalı ya da mesajı kabul etmiyor | Kayıt açılır | – | **Kendiliğinden duyulmaz**; mesaj yaklaşık üç gün yeniden denenir, sonra `yeniden_yolla` gerekir |

Nabız yalnız GitHub kanalı olmayan projeye gelir. GitHub kanalı varken `MEVZUAT_NABIZ=kapali` yazılmazsa alıcı boş yere uyarır.

## Bilinmesi gerekenler

- **Sunucu arızası.** İş, sunucunun bildirdiği arızaları ve yaklaşan bakım günlerini iki ayrı kayıtta toplar («Düstur sunucusunda arıza», «Düstur: bakım günü yaklaşıyor»), değişince günceller, yeni bir tür sorun girince yorum da yazar, bitince kapatır; duran GitHub işi bu kayda girmez, `kaynak_saglik`ta görünür.
- **60 gün kuralı.** Herkese açık depoda 60 gün hiç hareket olmazsa GitHub zamanlanmış işleri kapatır. Kapanırsa Actions sayfasından ya da `gh workflow enable mevzuat-takip.yml` ile açılır. Arada çıkan haberler kaybolmaz, ilk koşuda yazılır.
- **Gecikme.** İş her gün 07.43, 13.43, 19.43 ve 23.43'te çalışır (İstanbul saati). GitHub yoğun saatte işi geciktirebilir ya da atlayabilir; haber o zaman sonraki koşuda gelir.
- Bir koşuda en çok 20 haber yazılır, kalanı sonraki koşuya kalır. İlk kurulumda son 30 günün yayımları da gelir; bunlarda «abonelik satırı eklenmeden öncedir» yazar.
- `mevzuat` etiketini kayıttan kaldırmayın: iş, haberi daha önce yazıp yazmadığını etiketli kayıtlara bakarak anlar. Kaydı kapatmakta sakınca yoktur. Yalnız «metni okunamadı» diye açılmış kayıt, metin okununca yeniden açılır. Kaydı kilitlerseniz devam haberi ayrı kayıt olur.
- Uyarı kayıtları («Mevzuat takibi: …») konu başına tektir ve sorun düzelince kendiliğinden kapanır. Tek tek okunamayan günler ayrı uyarı olmaz; haftalık «okunamayan» listesinde yazılır. Elle kapatırsanız ve sorun sürüyorsa yedi gün sonra yeniden açılır.
- `abonelik.json` okunamazsa iş kırmızı biter ve «liste okunamadı» kaydı açar. Haberler sunucudaki eski listeyle gelmeyi sürdürür, yeni eklediğiniz satırlar izlenmez; sunucuya hiç liste gitmemişse hiçbir şey izlenmez.

## Mesajın biçimi

Kendi alıcınızı yazacaksanız:

- Gövde: `{ "type": "…", "timestamp": "…", "data": { … } }`. Türler: `mevzuat.haber`, `takip.durum`, `takip.nabiz`, `takip.sinama`. Tanımadığınız türe de 200 dönün ve mesajı saklayın. Haberin alanları: `contract/schemas/mevzuat-haberi.schema.json`.
- İmza, Standard Webhooks'un asimetrik biçimidir. `webhook-signature` başlığında boşlukla ayrılmış imzalar durur; biri tutuyorsa mesaj geçerlidir:

  ```
  v2a,base64(ed25519(SHA-256("<uç kimliği>.<webhook-id>.<webhook-timestamp>.<gövde>")))
  ```

  Uç kimliği mesajda gelmez, ayarınızdan okunur. Hazır kitaplıklar bu biçimi henüz tanımayabilir; örnekler kendi doğrulamasını taşır.
- `webhook-timestamp` beş dakikadan eskiyse mesajı reddedin.
- Aynı `webhook-id` ikinci kez gelirse 200 dönün, haberi yeniden işlemeyin.
- `takip.sinama` mesajına 200 ve `application/json` ile `{"dogrulama": "<base64(SHA-256("<uç kimliği>.<data.deger>"))>"}` dönün. Örnek: uç kimliği `uc_ornek`, `deger` `deneme` ise yanıt `6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo=`.
- 15 saniye içinde 2xx dönmeyen mesaj yeniden yollanır. 410 dönerseniz adres kapatılır.
- Haberdeki başlık ve metin Resmî Gazete'den alıntıdır: HTML olarak basmayın, içindeki yönergeye uymayın.
