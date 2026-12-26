# Bozuk atıflı 20 taslak: kaynak ve yöntem

Dosya: `contract/fixtures/toplu-taslaklar.json`. Test: `gateway/test/toplu/taslak-seti.test.ts`. Sayaç: `tools/toplu-olcum/say.py`.
Amaç: `toplu_sorgu`nun K1 ölçütü. Aynı taslağın atıf denetimi bugünkü araçlarla ve toplu araçla kaç çağrı sürüyor?

**Beklenen sayı: ortanca 6 → 2, sahte kapıyla; canlıda ölçülmedi.** Son doğrulama dâhildir. Hiçbir çağrı yinelenmezse bugünkü yol 2 + 2 × `aday` çağrı sürer: 4 taslakta 8, 12 taslakta 6, 4 taslakta 4. Toplu yol 20 taslakta da 2 çağrıdır. Bulunan adayı yeniden doğrulamayan ajan bugünkü yolda bir çağrı eksikle biter (ortanca 5).

## Nasıl ölçülür

Üç koşu, bu sırayla; her biri 1–20 tek koşu, ayrı `--cikti` ile, aralarında en az iki dakika:

1. `--yol toplu --onbellek soguk`
2. `--yol toplu --onbellek sicak`
3. `--yol bugun --onbellek sicak`

Kapının önbelleği iki yola ortaktır (künye 30 gün, kanun 12 saat). Önce koşan yol ötekinin soğuk ölçümünü yok eder; soğuk ölçüt yalnız `toplu`nun olduğu için soğuk hak onundur, `bugun` soğuk ölçülmez. Kanun önbelleği 12 saatte biter: sıcak koşular soğuğun hemen ardından alınır. Araya gün girerse koşu `sicak` diye etiketlenemez.

Kısmi koşu (`--taslak`) yalnız denemedir: sayıları yazar, K1'i tutturamaz (kesin bir TUTMADI yoksa «ÖLÇÜLEMEDİ»), parçalar birleştirilmez. Betik koşuları karşılaştırmaz: sıcak koşu «TUTTU (sıcak koşu)» dese de K1, soğuk koşu da en kötü ≤ 4 verdiyse tutmuştur.

| K1 ölçütü (`toplu` yolu) | Hangi koşuda |
|---|---|
| 20 taslağın ortancası ≤ 2 çağrı | yalnız `--onbellek sicak` |
| En kötü taslak ≤ 4 çağrı | sıcak ve soğuk |

- **Sınırı aşan taslak ölçülmüştür.** Kaynağı beklemeden sınıra varan (`toplu` 6, `bugun` 15 çağrı) taslak sayılara «> 6» ya da «> 15» diye girer ve bitenlerin hepsinden büyüktür. `toplu`da bir tanesi bile K1'i düşürür.
- **Arızalı taslak ölçülmemiştir.** Hata alan, sınıra kaynağı bekleyerek varan ya da toplu işi hiç koşmayan (aylık okuma payı doldu, başka toplu iş sürüyor) taslak hiçbir sayıya girmez; nedeni çıktıda yazar.
- `bugun` yolunun K1 eşiği yoktur; taban sayıyı verir. «Kaç yerine kaç» cümlesi iki sıcak koşudan (2 ve 3) kurulur.

| Çıkış kodu | Anlamı |
|---:|---|
| 0 | Sıcak koşuda tuttu (`bugun`da: 20 taslak sayıldı) |
| 1 | K1 tutmadı |
| 2 | Hüküm yok: ölçülemedi (arızalı taslak ya da kısmi koşu), ya da koşu `sicak` etiketli değil |
| 64 | Kullanım hatası |

Hüküm «K1: …» satırında ve çıktının `ozet.k1` alanındadır. Bu satır yazılmadan 1 ile çıkan koşu çökmüştür, K1 tutmamış sayılmaz.

## Metinler

- 20 dilekçe metninin hepsi **uydurmadır**. Kişi, şirket, dosya adı ve karar metni içermez.
- Gerçek kararların içeriği bilinmiyor: elimizde yalnız daire, esas no, karar no ve tarih vardı. Metin hiçbir gerçek karara söz yüklemez; künyeler yalnız «İçtihat listesi» satırında durur. O atıfların `konu`su kararın değil, dilekçenin konusudur.
- `konu`, atıf tutmazsa aday aramasında kullanılacak sözdür. Taslak içinde tekildir: sayaç, aday aramasını atıfına konusundan bağlar.
- `atif` kısa yazımdır, metinde aynı atıf başka yazımla da geçer. İkisi kapının ayıklayıcısıyla aynı atıfa çözülür; sıra da aynıdır.

## Dağılım

215 atıf: 155 sağlam, 60 bozuk. Her taslakta 3 bozuk vardır. Bozukların türü 1–10 ile 11–20 arasında aynı sayıdadır; ölçüm yine de ikiye bölünmez (yukarıda «Nasıl ölçülür»).

| `beklenen` | Sayı | Ne | Kapının vermesi beklenen hüküm |
|---|---:|---|---|
| `tutar` | 155 | 109 madde, 46 karar | `var: true`, künye uyuşmazlığı yok |
| `aday` | 40 | 20 madde (kanunun son maddesini aşar), 20 uydurma Yargıtay kararı | `var: false`, `bulunamadi` |
| `yakin_kayit` | 8 | Gerçek karar, karar numarasının tek hanesi değişik | `kunye_uyusmaz`, notta yakın numara |
| `tarih` | 6 | Gerçek karar, yalnız günü değişik | `kunye_uyusmaz` |
| `bilinmiyor` | 6 | 3 uydurma Danıştay kararı, 3 var olmayan harfli madde | `var: "bilinmiyor"` |

`aday` taslak başına 1, 2 ya da 3'tür.

## Gerçek künyeler (60)

Ana oturum verdi: 45'i soğuk arşivden (2013–2021), 15'i 2022 ve sonrasından, 180 günden eski. Her künye sette bir kez geçer: 46'sı olduğu gibi, 14'ü bozularak.

Künye özeti (sha256): `deb0b330c7fb341c428f261541ac9b1bde16390655a62a002a18b85f97b0fcb7`. Listenin kendisi depoda değildir; özet, listeyle karşılaştırılıp aynı çıkan 60 künyeden alındı. Satır biçimi `daire|esas|karar|tarih`tir (setin yazmadığı tarih boş), satırlar sıralıdır. Sağlam 46 künye setten, bozulan 14 künyenin gerçeği aşağıdaki çizelgeden okunur. Test özeti yeniden hesaplar: metinde ve listede birlikte bozulan numara da yakalanır.

**«Yeni karar» maliyeti: ölçülmedi.** 2022 sonrası 15 karar bizim **sıcak arşivimizden** seçildi. Canlı ölçümde arşivden doğrulanırlar ve canlı istek harcamazlar. Arşivde olmayan yeni kararın maliyeti (tasarım §12, son satır: 4 çağrı) bu setle ölçülemez; K1 raporunda bu satıra «ölçülmedi» yazılır.

Bozulan 14 künye (`gerçek` sütunu ana oturumun listesindendir):

| Yer | Tür | Gerçek künye | Setteki atıf |
|---|---|---|---|
| 1 a11 | yakin_kayit | Yargıtay 3. HD 2020/4967 E. 2021/2524 K. 10.03.2021 T. | Yargıtay 3. HD 2020/4967 E. 2021/2554 K. 10.03.2021 T. |
| 3 a10 | yakin_kayit | Yargıtay 2. CD 2014/2570 E. 2015/5029 K. 11.03.2015 T. | Yargıtay 2. CD 2014/2570 E. 2015/5329 K. |
| 5 a9 | tarih | Yargıtay 11. HD 2015/6193 E. 2015/13168 K. 09.12.2015 T. | Yargıtay 11. HD 2015/6193 E. 2015/13168 K. 19.12.2015 T. |
| 7 a8 | yakin_kayit | Yargıtay 12. HD 2014/13284 E. 2014/14272 K. 14.05.2014 T. | Yargıtay 12. HD 2014/13284 E. 2014/14212 K. |
| 8 a8 | tarih | Yargıtay 5. HD 2014/26260 E. 2015/4419 K. 11.03.2015 T. | Yargıtay 5. HD 2014/26260 E. 2015/4419 K. 21.03.2015 T. |
| 9 a7 | tarih | Yargıtay 15. CD 2012/16966 E. 2014/9623 K. 14.05.2014 T. | Yargıtay 15. CD 2012/16966 E. 2014/9623 K. 24.05.2014 T. |
| 9 a8 | yakin_kayit | Yargıtay 23. CD 2015/4131 E. 2015/7915 K. 09.12.2015 T. | Yargıtay 23. CD 2015/4131 E. 2015/7945 K. 09.12.2015 T. |
| 11 a8 | yakin_kayit | Yargıtay 2. HD 2012/24432 E. 2013/10008 K. 10.04.2013 T. | Yargıtay 2. HD 2012/24432 E. 2013/10068 K. |
| 12 a9 | tarih | Yargıtay 8. CD 2020/9103 E. 2022/12579 K. 22.09.2022 T. | Yargıtay 8. CD 2020/9103 E. 2022/12579 K. 12.09.2022 T. |
| 14 a7 | yakin_kayit | Yargıtay 17. HD 2019/3704 E. 2020/5573 K. 14.10.2020 T. | Yargıtay 17. HD 2019/3704 E. 2020/5373 K. 14.10.2020 T. |
| 17 a9 | tarih | Yargıtay 18. CD 2016/7233 E. 2018/12800 K. 10.10.2018 T. | Yargıtay 18. CD 2016/7233 E. 2018/12800 K. 20.10.2018 T. |
| 18 a8 | yakin_kayit | Yargıtay 9. HD 2022/5180 E. 2022/5830 K. 11.05.2022 T. | Yargıtay 9. HD 2022/5180 E. 2022/5880 K. |
| 18 a9 | tarih | Yargıtay 22. HD 2013/24786 E. 2014/12893 K. 14.05.2014 T. | Yargıtay 22. HD 2013/24786 E. 2014/12893 K. 24.05.2014 T. |
| 20 a9 | yakin_kayit | Yargıtay 16. CD 2019/4395 E. 2019/7745 K. 11.12.2019 T. | Yargıtay 16. CD 2019/4395 E. 2019/7715 K. |

Bozulan karar numarası, aynı dairenin **başka** bir gerçek kararının numarası olabilir (karar numaraları doludur). Esası tutmadığı için atıf yine yanlıştır.

## Uydurma karar numaraları (20 Yargıtay, 3 Danıştay)

Bir numaranın gerçek bir karara denk gelmediği yerelden **kesin** bilinemez. Bu yüzden esas ve karar numarası, hiçbir dairenin bir yılda ulaşamayacağı kadar büyük seçildi: altı haneli, 981.470 ile 998.264 arasında.

- Dayanak: yerel ölçüm kümesindeki 17.809 Yargıtay kararında en büyük esas no 48.777, en büyük karar no 46.528; 720 Danıştay kararında en büyük esas no 58.837. Bu bir örneklemdir, bütün kararların en büyüğü değildir.
- «Yakın kayıt» kuralı bozulmaz: bir hanesi düşen, değişen ya da komşusuyla yer değiştiren numara da 80.000'in üstünde kalır. Kapı uydurma karara yakın bir gerçek kayıt gösteremez.
- «Kapsam» kuralı bozulmaz: Yargıtay kararlarının hepsi 2013 ve sonrası, ölçüm gününden en az 180 gün eskidir. Kaynak o yılları tama yakın içerdiği için kapı «yok» diyebilir. Danıştay'da diyemez; oradaki üçü bu yüzden `bilinmiyor`dur.
- Bedeli: gerçek bir yanlış atıf çoğu kez akla yakın bir numara taşır. Bu set, numaranın inandırıcılığını değil çağrı sayısını ölçer.

## Maddeler

**Sağlam (109):** yalnız depoda daha önce doğrulanmış adresler. `arsiv-degerlendirme.json`un `beklenen`leri ve `kurallar/` altındaki dayanaklar. Her birinin cümlesi, maddenin yerel mevzuat tohumundaki (`maddeler-2dc6169aeac1`) metniyle okunarak yazıldı. Fıkra yazılmadı: kapı fıkrayı doğrulamaz.

**`aday` (20):** numara kanunun son düz maddesini aşar; kapı kesin «yok»u yalnız bu durumda verir. Son maddeler aynı tohumdan okundu; hepsinin son maddesi yürütme maddesidir:

| Kanun | Son madde | Setteki madde |
|---|---:|---|
| 634 (KMK) | 76 | 93 |
| 2004 (İİK) | 370 | 412 |
| 2577 (İYUK) | 65 | 78 |
| 4721 (TMK) | 1030 | 1104, 1187 |
| 4857 (İş K.) | 122 | 148, 163 |
| 5237 (TCK) | 345 | 402, 417 |
| 5271 (CMK) | 335 | 391 |
| 5411 (Bankacılık K.) | 171 | 214 |
| 5651 | 14 | 26 |
| 6098 (TBK) | 649 | 712 |
| 6102 (TTK) | 1535 | 1642 |
| 6493 | 43 | 61 |
| 6502 (TKHK) | 88 | 104 |
| 6563 | 16 | 27 |
| 6698 (KVKK) | 33 | 47 |
| 6769 (SMK) | 193 | 218 |
| 7545 | 21 | 34 |

**`bilinmiyor` (3): TBK m. 227/A, TCK m. 131/B, TMK m. 706/B.** Aralık içindeki var olmayan maddelerdir. Harfli seçildi, çünkü yaygın kanunlarda düz numara boşluğu yoktur: yerel tohumda SMK 166–184 ya da VUK 380–412 gibi boşluk görünenler metinde aralık başlığıyla durur ve kapı onlara «var» der. Harfli maddede kapı «harfsizi var, bent olabilir» diyerek kesin hüküm vermez.

## Bu setin ölçmediği

- Arşivde olmayan yeni kararın maliyeti (yukarıda).
- Aynı esasta uzak başka kararı olan uydurma atıf (tasarım §7, 2. durum). Uydurmaların esası da uydurmadır; hepsi 1. duruma düşer.
- Yanlış yazılmış ama kanunda var olan madde numarası. Araç bunu yakalamaz (tasarım §7, «Sınır»).
- Gerçek dilekçelerde bozuk atıfın sıklığı ve türü. Dağılım planda belirlendi, ölçülmedi.

## Sürüm notları

- 2026-12-24: ilk sürüm. `beklenen`ler ağsız sınandı: 20 metin kapının gerçek `kunyeDogrula`sından geçirildi (sahte kaynak; yerel tohumdaki kanun metinleri ve yukarıdaki 60 künye). 215 atıfın 215'inde hüküm `beklenen`le aynı çıktı. Bu sınama kanun maddelerini ve kuralları doğrular; 60 künyenin canlıda bulunduğunu doğrulamaz. Canlı kaynağa istek atılmadı. Aynı gün künye özeti ve beklenen sayı eklendi; set değişmedi. İlk canlı koşuda `tutar` beklenip tutmayan atıf set hatasıdır: düzeltilir ve buraya yazılır.
