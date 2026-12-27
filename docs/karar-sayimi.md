# Karar sayımı: işletme adımları

Bu belge kurulumun parçası değildir: arşivi bütünüyle yüklü olan ana kurulumun işletme günlüğüdür. Örneklerdeki iş kimlikleri ve klasör adları o kuruluma aittir. Kaynak açma, yerel yapılandırma ve kota adımları [`kurulum.md`](kurulum.md) §D'dedir; aşağıdaki `§` göndermeleri de o belgeyedir.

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

   Betik artışı kanun başına yazar; artış 0 da olabilir. On üçün dışındaki bir kanunda tek tük azalma çıkarsa kararda 5510'un ya da 5253'ün adı başka bir kanunun adıyla yan yana geçiyor olabilir («Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ile İş Kanunu'nun 8 ve 41. maddeleri»): eski kod maddeyi öbür kanuna yazıyordu, yeni kod belirsiz bulup saymaz. Bu kusur değildir, ama karar okunup öyle olduğu görülmeden geçilmez (20.009 gerçek kararda hiç çıkmadı). Tam sayımdan önce üç kısmi sürümün `ozet.json`unda `sayim_surumu` 2, `bicim` 1 ve `kunyesiz_uye` 0 olduğuna da bakılır: betik bunları denetlemez, başka sürümle sayılan sonucu kapı okumaz. `TUTMUYOR` çıkarsa tam sayıma geçilmez, fark açıklanana kadar durulur (çıktı karar kimliği taşımaz). K-1'den önce atıf ya da hüküm kuralı yine değişirse (`SAYIM_SURUMU` artarsa) bu liste ve betikteki `OKUNAN_KANUNLAR` yeniden çıkarılır.

   `bas` ve `son` verilen her sürüm kısmidir: `yayimla` onu `surum_kismi` ile reddeder, kapı hiç görmez. `taban` ile birlikte `bas` verilmez, `son` verilebilir (K-2'nin ekleme kanaryası).
3. **K-2, ekleme.** Danıştay'dan 40.000 satır (`…-kanarya-2`); tabanı o olan ve 20.000 satır ilerleyen `…-kanarya-3`; 60.000 satırı tek seferde sayan `…-kanarya-4`. 3 ile 4'ün 64 `.bin` kovası aynı olmalıdır (`npx wrangler r2 object get loop-hukuk-arsiv/sayim/tam/<sürüm>/kova/<00–63>.bin --remote --file <dosya>`, baytların SHA-256'sı). Tutmazsa önce açılmış içeriği karşılaştırın: gzip çıktısı makineler arasında değişebilir. `.json.gz` dizinleri sürüm adını taşır, baytları aynı olmaz.
4. **K-3, durdurup sürdürme.** Kanarya-4'ü bir kez `say:`, bir kez `kova:` adımlarındayken durdurun; her seferinde aynı yükle, yeni kimlikle başlatın (`--id 2027-01-kanarya-4-b`, sonra `-c`). Biten parçalar yeniden sayılmaz, biten kovalar yeniden birleşmez.
5. **Süreler.** Kanarya-4 ≈ 8 dakika işlemci ister; 300 saniye sınırındaki düşme ve kendiliğinden düzelme burada görülmelidir. En uzun `kova:` adımının süresini kanarya-4'ün bütün örneklerinde okuyun (sürdürülen örnekte hazır kovanın adımı kısadır): **200 saniyeyi aşarsa sayıma geçilmez**, süre not edilir, adımın neden uzadığı bulunmadan sürdürülmez. Kanaryanın en ağır kovası tam sayımınkinin (`kova:57`, TCK 53) küçük bir parçasıdır; o kova canlıda ilk kez tam sayımda koşar.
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
