# Arşiv değerlendirme seti: kaynak ve yöntem

Dosya: `contract/fixtures/arsiv-degerlendirme.json` (50 madde). Test: `gateway/test/arsiv/degerlendirme-seti.test.ts`.
Bağlam: arşiv temeli tasarımı §5.6 (Görev 0), plan Task 3 Adım 1. Set, ölçüm dizini kurulmadan ve hiçbir arama sonucuna bakılmadan yazıldı.

## Veri seti

| Alan | Değer |
|---|---|
| Veri seti | `Deniz1923/turk-hukuku-endeksi` (Hugging Face) |
| Sabitlenen commit | `2dc6169aeac1fa82ed39763c928c92f166ce2233` (veri setinin `lastModified`: 2026-12-15) |
| Lisans | CC0-1.0 |
| Alınma tarihi | 2026-12-20 |
| Adres kalıbı | `https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi/resolve/2dc6169aeac1fa82ed39763c928c92f166ce2233/<dosya>` |

Veri seti kartı şunu ister: "Bu veri seti değerlendirme amaçlıdır, eğitim verisine katılmamalıdır." Bu set yalnız ölçümde kullanılır, eğitimde kullanılmaz.
Kartın canary işareti, kopyalarda da korunsun diye burada tekrarlanır: `canary GUID turk-hukuku-endeksi ae6a8f4a-857b-4d47-a699-c1fa3c5008f7`.

Alınan dosyalar (hepsi 50 MB altı; indirilenler repoya girmedi, yalnız yerel geçici dizinde kaldı):

| Dosya | Bayt | sha256 | Kullanım |
|---|---:|---|---|
| `endeks_sure.jsonl` | 236497 | `076baa670fbacfabbc3cb628167c9ad597d22089b59a3940bda0b1a52fc2929b` | mevzuat hedefleri |
| `endeks_guncel.jsonl` | 672233 | `fad30701a261c53efbeb492931bfa5c88759df0c8ff8b0854e7e24db96c1a218` | mevzuat hedefleri |
| `endeks_konu.jsonl` | 129873 | `a01dbea85e1b219c6042c99210ab5c72862cdca9b2866abcd57037a2da28128e` | mevzuat hedefleri (madde başlıkları) |
| `endeks_uzun.jsonl` | 6308033 | `dcdf701ca7ce285c6c3ef265a4394f862f3617eec59a4fd5651a9f1a09df5068` | karar künyeleri ve atıf yapılan AYM kararları |
| `endeks_arastirma.jsonl` | 2734806 | `12e50e221eecd64bf2ef4751ad57a7bb83e444bae4aa59dbdfa8a0d0429955cb` | atıf yapılan AYM kararları |
| `madde_listesi.json` | 717262 | `4c53ccca71a4cb6f4af902460b6f39ec8da0f63240cefe63c4cedd317b7d6764` | yalnız doğrulama: hedef maddenin var olduğunu denetler |
| `endeks_kimlik.jsonl` | 222211 | `5639cbdeb54d2b11536c737b40954affe34b7581499b60575d10bfe42e1147c9` | indirildi, taranıp bırakıldı; sete madde girmedi |
| `endeks_gerekce.jsonl` | 3214763 | `5b6cae11818417b8b08b9e9006b715b4b0a6b8748ad96ebc329d1a4033227c31` | indirildi, taranıp bırakıldı; sete madde girmedi |
| `README.md` | 3732 | `11d79ae7f54755c10d2337f76f935e1a0ad6f25df5a0432e70978ac3c4d12262` | veri seti kartı |

Atlanan: `mevzuat/maddeler.parquet`, `mevzuat/mevzuat.parquet` (Parquet; hedef maddelerin varlığı `madde_listesi.json` ile denetlendiği için gerekmedi).
`morfagen/*` ve CC BY-NC lisanslı hiçbir veri kullanılmadı.

## Yöntem

- **Satır numarası** (`deniz1923:<dosya>#<satır>`): ilgili `.jsonl` dosyasındaki kaydın **1 tabanlı** sırasıdır (dosya adı `endeks_` önekiyle yazılır, `.jsonl` uzantısı yazılmaz). Örnek: `deniz1923:endeks_sure#2` = `endeks_sure.jsonl` 2. satır.
- **Sorular bu depoda yazıldı; veri setindeki istemler (çoktan seçmeli model sınavı) kopyalanmadı.** Veri setinden alınan şey hedeftir: hangi kanunun hangi maddesi, hangi karar ve o satırdaki metinden anlaşılan konu. Soru, o konuyu bir avukatın ya da ajanın doğal Türkçe'siyle sorar. Bazıları madde numarası ve kanun adı verir, bazıları vermez (bir kavramın doğru maddeyi bulması gerekir).
- **Her `kaynak` satırı otomatik denetlendi** (üretim betiği, bu repoda tutulmaz): mevzuat için satırdaki `kanun_no` ve `madde` hedefle aynı; karar ve AYM için esas/karar numaraları o satırın metninde geçiyor; her hedef madde `madde_listesi.json`'da var.
- **`beklenen` adresleri elle yazılmadı.** `gateway/src/tr-uri.ts` içindeki `kanunUri`, `aymUri`, `kararUri` ile üretildi, `ayristir` ile geri okundu. Madde: `tr://kanun/<no>/m<madde>` (`305/A` → `m305-a`). AYM: norm kararı esas numarasından, bireysel başvuru başvuru numarasından (`tr://aym/<norm|bireysel>/<yıl>-<no>`). Yargıtay: `tr://yargitay/<daire-slug>/<esasYıl>-<esasNo>/<kararYıl>-<kararNo>`.
- **`beklenen` her maddede tek belgedir** (her soru için tek altın belge). Birden çok belge kabul eden bir ölçüt gerekirse ölçümü yazan kişi bunu ayrıca tanımlamalıdır.
- Dağılım: 26 mevzuat (q01–q26), 14 AYM (q27–q40: 7 bireysel başvuru, 7 norm denetimi), 10 karar künyesi (q41–q50: 5 Ceza Genel Kurulu, 5 Hukuk Genel Kurulu).
- Canlı kaynağa (mahkeme ve mevzuat siteleri dahil) hiçbir istek yapılmadı. Hugging Face'e tek tek ve aralıklı istek yapıldı: iki API sorgusu (veri seti bilgisi, dosya ağacı) ve yukarıdaki dosyalar.

## Madde madde kaynak

### Mevzuat (q01–q26)

| Kimlik | Hedef | Kaynak |
|---|---|---|
| q01 | 6100 m.305/A (HMK, ek karar) | `deniz1923:endeks_sure#2` |
| q02 | 6098 m.445 (TBK, rekabet yasağı sınırları) | `deniz1923:endeks_sure#31` |
| q03 | 4857 m.34 (İş K., ücret ödenmezse çalışmaktan kaçınma) | `deniz1923:endeks_sure#82` |
| q04 | 6502 m.18 (taksitle satış, cayma) | `deniz1923:endeks_sure#30` |
| q05 | 6325 m.13 (arabuluculuk teklifi) | `deniz1923:endeks_sure#93` |
| q06 | 634 m.26 (kat irtifakı borçları) | `deniz1923:endeks_sure#162` |
| q07 | 7036 m.4 (SGK'ya başvuru) | `deniz1923:endeks_sure#196` |
| q08 | 4721 m.698 (paylı mülkiyet) | `deniz1923:endeks_sure#1` |
| q09 | 6100 m.125 (dava konusunun devri) | `deniz1923:endeks_guncel#69` |
| q10 | 6100 m.20 (görevsizlik sonrası dosya gönderme) | `deniz1923:endeks_guncel#90` |
| q11 | 5271 m.253 (uzlaştırma) | `deniz1923:endeks_guncel#66` |
| q12 | 5271 m.268 (itiraz) | `deniz1923:endeks_guncel#101` |
| q13 | 6100 m.36 (hukuk davasında hâkimin reddi sebepleri) | `deniz1923:endeks_guncel#157` |
| q14 | 6102 m.11 (ticari işletme, esnaf sınırı) | `deniz1923:endeks_guncel#2` |
| q15 | 6098 m.350 (konut ihtiyacı nedeniyle fesih) | `deniz1923:endeks_sure#69` |
| q16 | 5237 m.7 (zaman bakımından uygulama) | `deniz1923:endeks_konu#198` |
| q17 | 4721 m.2 (dürüst davranma) | `deniz1923:endeks_konu#206` |
| q18 | 6769 m.5 (marka mutlak ret nedenleri) | `deniz1923:endeks_konu#279` |
| q19 | 6502 m.11 (tüketicinin seçimlik hakları) | `deniz1923:endeks_konu#138` |
| q20 | 2709 m.13 (Anayasa, hak ve hürriyetlerin sınırlanması) | `deniz1923:endeks_konu#191` |
| q21 | 2577 m.7 (İYUK, dava açma süresi) | `deniz1923:endeks_konu#174` |
| q22 | 2004 m.16 (İİK, şikâyet) | `deniz1923:endeks_sure#127` |
| q23 | 6098 m.49 (TBK, kusur sorumluluğu) | elle |
| q24 | 4857 m.17 (İş K., süreli fesih bildirim süreleri) | elle |
| q25 | 5271 m.100 (CMK, tutuklama nedenleri) | elle |
| q26 | 6284 m.17 (geçici maddi yardım) | `deniz1923:endeks_sure#164` |

q23–q25 genel bilinen hükümlerdir. Varlıkları `madde_listesi.json` ile denetlendi; metinleri veri setinden okunmadı.

### Anayasa Mahkemesi (q27–q40)

Mahkeme sitelerine gidilmedi. Esas ve başvuru numaraları ya hazır veri setindeki Yargıtay kararlarının atıflarından (kaynak sütunu) ya da yazarın belleğinden (elle) alındı.
**Elle olanlar doğrulanmamıştır**; bu yüzden ölçüm Worker'ı, ölçümden önce her `beklenen` belgenin AYM korpusunda bulunup bulunmadığını **yalnız var/yok olarak** denetlemelidir (aşağıdaki "Sınırlar" bölümüne bakın).

| Kimlik | Hedef | Kaynak | Not |
|---|---|---|---|
| q27 | bireysel 2014/3986 (Twitter) | elle | 2/4/2014 |
| q28 | bireysel 2014/4705 (YouTube) | elle | 29/5/2014 |
| q29 | bireysel 2012/1272 | elle | 4/12/2013 |
| q30 | bireysel 2016/16092 | elle | 11/1/2018 |
| q31 | bireysel 2016/23672 | elle | 11/1/2018 |
| q32 | bireysel 2015/18567 | elle | 25/2/2016 |
| q33 | bireysel 2012/849 | elle | 4/12/2013 |
| q34 | norm 2008/16 | elle | K.2008/116, 5/6/2008 |
| q35 | norm 2010/49 | elle | K.2010/87, 7/7/2010 |
| q36 | norm 2014/140 | `deniz1923:endeks_uzun#66` | K.2015/85, 8/10/2015; TCK 53 |
| q37 | norm 2020/57 | `deniz1923:endeks_uzun#68` | K.2020/83, 30/12/2020; 6356 sayılı Kanun, dayanışma aidatı |
| q38 | norm 2020/87 | `deniz1923:endeks_arastirma#106` | K.2022/44, 21/4/2022; CMK geçici m.5 (d) |
| q39 | norm 2009/58 | `deniz1923:endeks_arastirma#26` | K.2011/52, 17/3/2011; TMK 713/2 "ölmüş ya da" |
| q40 | norm 1989/1 | elle | K.1989/12, 7/3/1989 |

Yazarın belleğine dayanan numaralarda güven düzeyi: q27, q28, q30, q31, q32 çok yüksek; q29, q33, q34, q35 yüksek; q40 yüksek ama bir kademe aşağıda (karar numarası ve tam konu ifadesi belirsizlik taşır, soru bu yüzden ayrıntı vermez).

### Karar künyeleri (q41–q50)

Hedefler `endeks_uzun.jsonl`'deki Yargıtay Genel Kurul kararlarının metin başlığındaki künyeden alındı (kararın kendisi; atıf yapılan karar değil). Korpus kimliği (`karar_id`) veri setinde verilmiştir.

| Kimlik | Hedef | Kaynak | Veri setindeki karar kimliği |
|---|---|---|---|
| q41 | Ceza Genel Kurulu 2019/661 E., 2024/101 K. | `deniz1923:endeks_uzun#1` | `yargitay:1038874300` |
| q42 | Ceza Genel Kurulu 2022/349 E., 2025/19 K. | `deniz1923:endeks_uzun#29` | `yargitay:1136358000` |
| q43 | Ceza Genel Kurulu 2021/58 E., 2025/57 K. | `deniz1923:endeks_uzun#54` | `yargitay:1162986000` |
| q44 | Ceza Genel Kurulu 2023/586 E., 2024/93 K. | `deniz1923:endeks_uzun#100` | `yargitay:1038868900` |
| q45 | Hukuk Genel Kurulu 2023/672 E., 2025/130 K. | `deniz1923:endeks_uzun#16` | `yargitay:1140759200` |
| q46 | Hukuk Genel Kurulu 2023/1089 E., 2024/81 K. | `deniz1923:endeks_uzun#72` | `yargitay:1012669700` |
| q47 | Hukuk Genel Kurulu 2025/121 E., 2025/364 K. | `deniz1923:endeks_uzun#32` | `yargitay:1157380600` |
| q48 | Hukuk Genel Kurulu 2023/567 E., 2024/42 K. | `deniz1923:endeks_uzun#68` | `yargitay:1007539600` |
| q49 | Ceza Genel Kurulu 2023/276 E., 2024/54 K. | `deniz1923:endeks_uzun#6` | `yargitay:1038855400` |
| q50 | Hukuk Genel Kurulu 2023/1039 E., 2025/60 K. | `deniz1923:endeks_uzun#24` | `yargitay:1131608500` |

## Yalnız kavram alt kümesi

Bu sorularda numara ya da künye yoktur ve soru madde cümlesini yansıtmaz: ajan doğru belgeyi kavramdan bulmak zorundadır. Numaralı ve künyeli sorularda adres anahtarı sorunun içinde geçer; bunlar sözcük kolunu kolaylaştırır. Vektör ve hibrit yöntemin gerçek katkısı bu alt kümede görünür.

- Mevzuat (15): q05, q06, q08, q11, q13, q14, q15, q16, q17, q19, q21, q22, q23, q24, q25
- AYM (9): q27, q28, q34, q35, q36, q37, q38, q39, q40

Mevzuat sorularında hiç rakam yoktur (madde numarası da kanun numarası da). AYM sorularında karar ya da başvuru numarası ve kişi adı yoktur; iptal edilen kuralı ya da konuyu anlatırlar (q35, q38, q39 iptal edilen kuralın kanun ya da madde numarasını anar, kararın numarasını anmaz). Karar künyesi soruları (q41–q50) bu alt kümede yoktur, çünkü künye sorunun kendisidir.

## Ölçüm raporlama kuralı

Adım 3'ün raporu yalnız toplu sayı vermez. Şunlar zorunludur:

- recall@10 ve MRR, **kategori başına** (mevzuat, AYM, karar künyesi) ve **yalnız kavram alt kümesi** için ayrı ayrı yazılır, toplu sayıya ek olarak.
- Karşılaştırılan her çift yöntem (kökleyici seçenekleri, embedding modelleri, hibrit ve kelime kolu, reranker açık ve kapalı, AI Search) için **soru bazında eşli kazanç ve kayıp** tablosu verilir: hangi soruyu hangisi buldu, diğeri bulamadı.
- 50 soruluk sette tek bir sorunun puana etkisi 2 puandır. "Hibrit kelime kolundan en az 5 puan iyi" karar kuralı bu döküm ve kavram alt kümesi sonucu birlikte okunarak yorumlanır; toplu fark tek başına gerekçe olmaz.

## Sürüm notları

- Düzeltme turu 1 (ölçüm öncesi, hiçbir arama sonucu yokken): q13'e "hukuk davasında" bağlamı eklendi (CMK m.24 rakip altın belge olmasın); q14 ve q23 madde cümlesini yansıtmayan sade dile çevrildi; q49 ve q50, atıftan türeyen Özel Daire künyeleri yerine `endeks_uzun` satırları #6 ve #24'teki Genel Kurul künyeleriyle değiştirildi (q41–q48 ile aynı tür). JSON'un SHA-256 özeti testte sabitlendi; sonradan değişiklik bilinçli bir sürüm artışıdır ve buraya gerekçesiyle yazılır.
- Sürüm 2 (26 Aralık 2026, depo açılmadan önce): q29–q33 sorularındaki başvurucu adları çıkarıldı, yerine başvuru numarası yazıldı. Hedefler (`beklenen`) değişmedi ve hiçbir arama sonucuna bakılmadı. `docs/olcum/arsiv-gorev0-2026-12.md`deki ölçüm ilk metinle yapıldı: beş soru artık künye sorusudur, yeni bir ölçüm o sayılarla doğrudan karşılaştırılamaz.

## Sınırlar ve ölçüm sırasında dikkat

- **Kapsam denetimi, sonuçlara bakmadan.** Ölçüm dizini kurulurken her `beklenen` belgenin kaynakta/korpusta bulunup bulunmadığı yalnız var/yok olarak denetlenir. Eksik çıkan bir hedef (özellikle elle yazılmış AYM numaraları) için soru **arama sonucuna bakılarak** değiştirilmez; değişirse hangi maddenin neden değiştiği bu dosyaya yazılır.
- **Hedef belgeler ölçüm dizinine her hâlde alınmalıdır.** Plan, dizine yalnız "20.000 rastgele korpus kararı" alıyor. q41–q50'nin hedefleri bu rastgele örneklemde olmayabilir; yoksa künye sorusu cevaplanamaz ve recall yapay biçimde düşer. Bu 10 karar (ve q27–q40) dizine ayrıca eklenmelidir.
- **Daire adlarının yazımı.** Yargıtay adresleri `kararUri` ile ve daire adının slug'ından (`ceza-genel-kurulu`, `hukuk-genel-kurulu`) üretildi. Korpustaki `daire` alanı farklı yazılıyorsa (örneğin başka bir ad ya da ek) adres de farklı çıkar; ölçüm, `beklenen` adresini korpus künyesinden aynı üreticiyle yeniden üreterek karşılaştırmalıdır.
- **Genel Kurul esas numaraları.** Veri setindeki Genel Kurul kararlarının başlığı `2023/672 E.` gibi sade yazılmıştır, bu yüzden adres üretilebildi. Korpus künyesinde `2023/9-672` gibi ara numaralı bir biçim varsa `kararUri` o künyeden adres üretemez (`null`); bu durumda q41–q50 künye adresiyle eşleşmez.
- **Hukukçu doğrulaması yok.** Veri seti kartı da sorularının hukukçu doğrulaması olmadığını söyler. Buradaki sorular bir hukukçu tarafından gözden geçirilmedi. Kullanıcı isterse gözden geçirir.
- Her soru tek altın belgeye bakar. Bazı konularda başka maddeler de ilgili olabilir (örneğin q19 ve 6502 m.15); bu ölçüt bunları ayrı saymaz.
