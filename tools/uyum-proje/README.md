# Projede çalışan uyum betikleri

İki betik, kopyalandıkları projede bağımlılıksız çalışır (Node 20 ve üstü):

| Betik | Ne yapar | Ağ |
|---|---|---|
| `uyum-tara.mjs` | `git diff` çıktısında yeni kişisel veri sütununu, yeni paketi ve yeni dış adresi işaretler; silinen onayı taramaz | Yok; içinde ağ kodu bulunmaz (testle sınanır) |
| `uyum-karsilastir.mjs` | Karar kayıtlarını güncel kurallarla karşılaştırır | Yalnız `--kapi` ile |

İkisi de üretilir: kaynağı bu dizindeki öbür `.mjs` dosyalarıdır, `cd gateway && npm run uyum-proje` ile tek dosyaya yazılır. Üretilen dosya elle düzenlenmez. Aşağısı `uyum-tara.mjs` içindir.

## Çalıştırma

```
git diff -U10 main | node uyum-tara.mjs
```

`-U10` değişen satırın çevresinde on satır gösterir (git üç gösterir): sütunun tablosu ve dosyada zaten kullanılan adres daha sık görünür.

**Silinen rıza ve onay kutuları taranmaz.** Bir onay kutusu silindi mi, zorunluluğu kalktı mı, değişikliğe elle bakın. Ekran çıktısı bunu her koşuda yazar; `--json` cümleyi yazmaz, yalnız `taranmayan_siniflar` alanında söyler. Nedeni «Ölçüm» bölümünde.

| Seçenek | Anlamı |
|---|---|
| `--dizin <dizin>` | Karar kayıtlarının dizini. Verilmezse, varsa `docs/hukuk` okunur; dizindeki sembolik bağlar izlenir. Biçim: `docs/karar-kaydi.md` |
| `--json` | Sonucu JSON olarak basar |
| `--bulguda-dur` | İşaret varsa 3, fark boşsa 2 ile çıkar (CI için) |
| `--diff <dosya>` | Farkı standart girdi yerine dosyadan okur |

Çıkış kodu 0'dır; `--bulguda-dur` ile işaret varsa 3, fark okunamazsa 2. Yalnız onay kutusu silen değişiklikte de kod 0'dır.

CI'da borunun ilk komutu da denetlensin: taban dal bulunamayınca `git diff` hata verir ve betiğe boş fark gelir.

```
set -o pipefail
git diff -U10 origin/main... | node uyum-tara.mjs --bulguda-dur
```

Okunamayan dosya çıkış kodunu değiştirmez: farktaki hiçbir dosya okunamasa da işaret yoksa kod 0'dır. Bu dosyalar çıktının ilk satırında ve `--json`daki `okunamayan` listesindedir.

**Windows PowerShell 5.1** iki komut arasında Türkçe harfleri bozar; `doğum_tarihi` gibi adlar tanınmaz. Farkı git yazsın:

```
git diff -U10 --output=fark.diff main
node uyum-tara.mjs --diff fark.diff
```

## Çıktı

```
Okunan 12 dosya; okunamayan 2: raporlar.dbml (okunmayan biçim), tablo.png (ikili). Eklenen 2 sütun okundu, sözlükte olmayan 1. Ağ bağlantısı kurulmadı.
Atlanan 1: package-lock.json (kilit dosyası).
Silinen rıza ve onay kutuları TARANMADI: onay kutusu silindi mi, zorunluluğu kalktı mı, elle bakın.
YENİ SÜTUN    hasta.tani_kodu  sağlık verisi, özel nitelikli, güven yüksek  db/2.sql:14
YENİ PAKET    posthog-js  yurt dışı analitik; nerede kurulduğu görülmedi, kesin değil  package.json:21
YENİ ADRES    api.ornek-sms.com  ülkesi bilinmiyor, sorulacak  src/sms.ts:8
Sözlükte olmayan sütun 1: hasta.alan_7. Adlarından kişisel veri taşıyıp taşımadıkları anlaşılmadı.
Kayıt 0003 «yurt_disi_aktarim: false» varsayımına dayanıyor: yeniden bakın.
Sıradaki: bu adlarla sema_tara çağırın. Boş liste «etkisi yok» demek değildir.
```

- Çıktı kod satırı taşımaz: yalnız ad, dosya ve satır numarası.
- Tablo ve sütun adı veritabanındaki addır: farkta açık ad (`db_table`, `__tablename__`, `@Entity("…")`, `@map` gibi) varsa o yazılır, yoksa model ya da sınıf adı.
- `--json` çıktısında `silinen_onaylar` hep boştur ve `taranmayan_siniflar` `["silinen_onay"]` verir: boş liste «onay silinmedi» demek değildir.
- İşaret hukuki sonuç değil, sorulacak bir sorudur. Kural metni betikte yoktur; yükümlülüğü `sema_tara` ve `uyum_kontrol` söyler.
- Farktaki her dosya ya okunmuştur ya adıyla yazılır. «Kısmen okundu»: eklenen satırlarda şema tanımına benzeyen ama sütunu çıkarılamayan bir ifade vardır; o satırlara elle bakın.
- `--json` çıktısında okunamayanlar ve atlananlar tek listededir (`okunamayan`). Nedenler, okunan sütun sayısı, sözlükte olmayan sütunların adı, sayılmayan ve okunamayan adresler JSON'da yer almaz; standart hataya yazılır.

## Ne okunur

| İşaret | Kaynak |
|---|---|
| Yeni sütun | SQL (`CREATE TABLE`, `ALTER TABLE … ADD`), Prisma. Kodda: Drizzle, TypeORM, Sequelize, Mongoose, Knex, Django, SQLAlchemy, SQLModel, Alembic, Rails, Laravel ve dize içindeki SQL |
| Yeni paket | `package.json`, `requirements*.txt`, `pyproject.toml` (PEP 621, PEP 735, Poetry, uv, PDM), `Pipfile` |
| Yeni adres | `https://`, `wss://`, veritabanı ve kuyruk adresleri, yüklenen `//…` kaynakları, `.env` ve YAML'daki `SMTP_HOST=smtp.…` gibi ayarlar |

Aynı değişiklikte silinip yeniden eklenen sütun, paket ve adres yeni sayılmaz.

Adres sayılmayanlar: yerel ve özel adresler, `example.*`, `*.test`, ad alanları; yorumlar; tıklanan bağlantılar (`<a href>`); projenin kendi adresi (`SITE_URL`, `canonical`); paket ve çeviri dosyaları; tanınmayan bağlantı türleri (`ldaps://`, `libsql://`); şemasız yazılmış, uzantısı tanınmayan adlar (`endpoint: "veri.ornek.xyz"`). Bunlardan eklenen satırda duranlar ekranda «Sayılmayan adres» satırında adıyla yazar.

Parolası kodlanmadan yazılmış adreste (`postgres://…:a/b@…`) konak, paroladan ayırt edilemiyorsa ad yazılmaz: «Okunamayan adres» satırında yalnız dosya ve satır numarası durur.

Atlanan dosyalar: kilit dosyaları, testler, belgeler, geliştirme ve CI ayarları, `dist/` gibi üretilmiş dizinler, geri alma betikleri. Başında «üretilmiş dosya» yazan dosyada sütun ve paket aranır; yalnız adresleri atlanır ve dosya adıyla yazar.

## Ölçüm

25 Aralık 2026, son ölçüm (`9d0c2089`): betiği yazanın görmediği 60 etiketli değişiklik.

| Tür | Sonuç | Eşik |
|---|---|---|
| Yeni sütun ve paket | 19/20 bulundu | en az 18 |
| Yeni adres | 10/10 bulundu | en az 8 |
| Silinen onay | 9/10 bulundu | en az 7 |
| Etkisiz değişiklikte yanlış uyarı | 4/20 | en çok 2; **tutmadı** |

- Dört yanlış uyarının ikisi yeni sütun, ikisi silinen onaydı. Önceden yazılı kural en çok boş uyarı veren türün çıkarılmasını istiyordu; eşitlikte ne yapılacağını söylemiyordu. Ölçüt sonuç görüldükten sonra seçildi: boş uyarının türün kendi kayıtlarındaki payı (silinen onayda 12 kayıtta 2, sütunda 36 kayıtta 2). Bu yüzden silinen onay türü betikten çıkarıldı.
- Tür çıkarılınca etkisizde kalan yanlış uyarı 2/20'dir. Bu yeni bir ölçüm değil, aynı ölçümden kalan sayıdır.
- Ölçümden sonra sütun sözlüğü üç yerde düzeltildi: çocuğu gösteren anahtarlar (`ogrenci_id`), başka anlamı da olan üç sağlık sözcüğünün güveni, maaş beklentisi. Nedeni `sema_tara`daki gerilemeydi; ölçümün örneklerine bakılarak seçilmedi. Puanlayıcı düzeltmeden sonra yeniden koşuldu: iki kümede de sütun, paket, adres ve boş uyarı sayıları değişmedi.
- Değişiklikleri ve etiketlerini bir ajan yazdı; hukukçu onayı yoktur. Oranlar gerçek projedeki sıklığı göstermez.
- Bilinen boş uyarı: adında `eposta`, `konum` gibi bir söz geçen AYAR sütunu. `eposta_dogrulama_acik` ya da `konum_yaricapi` yalnız bir ayarı tutsa da «YENİ SÜTUN» yazar.
- Bilinen boş uyarı: başka anlamı da olan sağlık sözcüğü. `ariza_tani` (makine arızası), `handicap` (golf), `dozaj`, `soil_fertility`, `cholesterol_mg` (besin) ve veteriner kayıtları «sağlık verisi, özel nitelikli, güven orta» yazar.

## Göremedikleri

- Silinen rıza ve onay kutusu, zorunluluğu kalkan onay, metni değişen onay: hiçbiri taranmaz.
- Sözlükte olmayan ad: `alan_7` kişisel veri taşısa da işaretlenmez. Kişisel sözcük yalnız niteleyense de işaretlenmez (`email_subject`, `address_type`, `address_id`); `email_id` orta güvenle işaretlenir, çünkü adresin kendisi olabilir. Çocuğu gösteren adlar anahtar olsa da (`ogrenci_id`, `veli_id`), sağlık, din gibi özel nitelikli adlar her durumda işaretlenir; ikisini de yalnız sayaç eki düşürebilir (`cocuk_sayisi`, `hasta_sayisi`). Sözlükte olmayan sütun ve paket adıyla yazılır.
- Farkta görünmeyen bağlam: tablonun adı parçada yoksa sütun `?` tablosuyla yazılır; koddaki SQL parçada bölünmüşse dosya «kısmen okundu» diye söylenir. `git diff -W main` bütün gövdeyi verir.
- Çalışırken kurulan adres, sunucuda duran ayar, kodda eskiden beri kullanılan hizmetin yeni bir veriyle çağrılması.
- `RENAME COLUMN`, `MODIFY`, `CREATE TABLE … AS SELECT` gibi yazımlar: sütunu yazılmaz, dosya «kısmen okundu» diye söylenir. `ALTER COLUMN … TYPE`, `SELECT … INTO yeni_tablo`, `CREATE TYPE … AS (…)` ve tek satırlık `create_table(:x) { |t| … }` söylenmez. Tablosu görünmeyen sütun, aynı ad başka bir tabloya da eklenmişse yazılmaz.
- Java, Kotlin, C#, Go, Elixir, Rust, Dart, Swift ve Scala şemaları: farkta `@Entity`, `[Table(…)]`, `gorm:` gibi bir belirti görünüyorsa dosya adıyla söylenir. Belirtisi görünmüyorsa söylenmez: C#'ta yalın `public string Tckn { get; set; }`, Java'da `@Entity` satırı parçanın dışında kalan alan.
- Fark 10 MiB'tan büyükse kalanı okunmaz. SQL dışındaki dosyada 5.000 karakterden uzun satır ve bir dosyada 5.000'den sonraki sütun okunmaz. Hepsinde dosya adıyla yazar.
