// Günlük değişiklik takibi (Görev 11; spec §5.5c "Günlük değişiklik takibi"): Resmî Gazete fihristi + Bedesten mevzuat türü değişiklik göstergeleri.
//
// AKIŞ (gece cron'u, `zamanlanmis.ts`; her çalıştırma en çok `TAKIP_ISTEK_AZAMI` = 10 BEKÇİ çağrısı ve 9 dakika (`takip_sure_bitti`); kaynağa yalnız bekçi üzerinden gidilir). Dört aşama, bu SIRAYLA bütçeden pay alır:
//   A. RG FİHRİSTİ (öncelikli). Durum `is_durumu`: `takip:son_gun` (bakılan son RG günü; okunamayanlar `takip:hatalar.gunler_okunamadi`de). Başlangıç `TAKIP_BASLANGIC_GUNU` (2026-12-01). Günler sırayla `dün`e (İstanbul) kadar okunur
//      (günde 1 çağrı, mükerrer sayı varsa en çok `MUKERRER_FIHRIST_AZAMI` ek, sonraki mükerrerler bekleyen listesine); kalemler (günün PDF'i hariç) sıcağa `tur: rg`, `tamlik: kismi` yazılır (metin = başlık). Gün YALNIZ fihristin okunmasına
//      bağlıdır: Bedesten tarafındaki bir sorun günü hiç etkilemez. Resmî Gazete'ye gecede en çok `TAKIP_RG_AZAMI` = 5 istek gider: birikmiş günler gecelere yayılır (23 gün ~6 gecedir), kalan pay Bedesten'indir.
//      Mevzuat başlıklı kalemler (`mevzuatGrubu`) "değişti" ADAYI olarak `takip:bekleyen` listesine yazılır (gün tamamlanmadan önce); aday listesi KALICIDIR.
//   B. BEDESTEN (kalan bütçe). Yetişilmişse (`son_gun = dün`) tür listesi (`bedesten.mevzuat_turleri`, en çok 1 çağrı) alınır: İLK çalıştırmada yalnız gösterge (baz) KAYDEDİLİR, hiçbir tür "değişti"
//      sayılmaz; sonraki gecelerde baza göre değişen türlerin bekleyen adayları "hazır" olur. Geride kalınan günlerin adayları baz bilinemediğinden doğrudan "hazır"dır (sınırlı: bkz. aşağıda).
//      Hazır adaylar bütçe elverdikçe işlenir: kanun, KHK ve CBK, günü ne olursa olsun yönetmelik ve tebliğden önce, ilk bakış yeniden bakıştan önce; kaynak hatası almış aday almamışlardan sonra. Bir günün en çok `GUN_ARAMA_AZAMI` adayı
//      işlenir (sınır yönetmelik ve tebliği durdurur, kanunu durdurmaz). Yetmeyen aday listede kalır ve sonraki gece sürer. Sırada yönetmelik ya da tebliğ varken gecenin son `IKINCIL_PAYI` (2) isteği onlarındır
//      (artanı kanunlara döner): kaynağın haftalarca işlemediği büyük torba onları aç bırakmaz.
//      ARŞİVDE OLMAYAN YÖNETMELİK VE TEBLİĞ yenilenmez, bu yüzden kaynağa da sorulmaz: adayların hedef adları gecede bir kez arşivdeki yönetmelik ve tebliğ adlarıyla (`baslikAnahtari`) karşılaştırılır, hiçbiri
//      tutmayan aday kapanır (`takip_arsiv_disi=<sayı>`; hata listesine yazılmaz). Kanun, KHK ve CBK'ya uygulanmaz: arşivde yoksa eklenirler.
//      YÖNETMELİK VE TEBLİĞİN METNİ MEVZUAT.GOV.TR'DEN (`guncel-metin.ts`; Bedesten bu türleri güncel tutmuyor): künye Bedesten'de bulunur, metin aynı koordinatla mevzuat.gov.tr'den istenir ve arşivdeki metinle
//      karşılaştırılır (`metinSec`). Seçilirse `kaynak: "mevzuat_gov"` ile, arşivdeki kaydın kimliğiyle yazılır. Koordinat yoksa, istek düşerse ya da sayfa doğrulanamazsa (`takip_gov_…` uyarısı) Bedesten'in metni okunur;
//      arşivdekinden eskiyse, ya da arşivdeki mevzuat.gov.tr'den alınmışken ondan yeni değilse yazılmaz (`eski-metin.ts`; arşiv kuyruğu da aynı kurala bakar). Gecede en çok `GOV_METIN_AZAMI` (3) istek: pay bitince kalan aday aranmadan ertesi geceyi bekler. mevzuat.gov.tr'nin
//      hatası ne adayın ne Bedesten'in sorunudur. Engel siteninse (403, hız sınırı, insan doğrulaması, TLS) o gece oraya başka istek gitmez; kova Resmî Gazete ile ortak olduğundan TLS dışındaki engel ikisini birden
//      durdurur. Yedek okumaya o gece pay kalmadıysa ertesi gece doğrudan Bedesten okunur (`bedesten`): büyük torba belgeyi aç bırakmaz.
//      Yönetmelik ve tebliğin DEĞİŞİKLİĞİ tür kapısını beklemez (`degisiklikleriAc`): Bedesten'in göstergesi onu haber vermez. Kapı yalnız yeni yayımlanan yönetmelik ve tebliğ içindir.
//   C. KALEM METNİ (artan bütçe). Son okunan günün kanun/KHK/CBK kalemlerinin metni (`kalem_getir`, en çok 2) `hamYazVeKuyrukla` ile arşiv kuyruğuna verilir (kuyruk tüketicisi kaynağın kendi
//      çıkarıcısıyla `tam` metni yazar). Kuyrukta yönetmelik ya da tebliğ varsa bu adım ONLARDAN ÖNCE, `IKINCIL_PAYI` onlara bırakılarak yapılır: mevzuat.gov.tr'nin engeli Resmî Gazete'yi de durdurur, kanunun metni
//      ondan etkilenmesin. Gün bir daha okunmaz; bu yüzden kalemler gün kapanmadan `takip:hatalar.metin_bekler`e yazılır (kuyrukta zaten `metin` hedefi olarak bekleyen yazılmaz) ve okununca düşer: istek payı bittiği için istenemeyen,
//      günün ikiden sonraki kanunu, engel ya da kaynak hatası yüzünden okunamayan metin sonraki geceler günün kalemlerinden sonra istenir. Gecenin sonunda en çok `METIN_BEKLER_AZAMI` kalem kalır, önce uygun bulma
//      kanunları düşer (`takip_kalem_metni_birakildi`), kimlikleri `metin_birakilan`da durur. İÇERİĞİ OKUNAMAYAN metin (`takip_kalem_metni_yok`: bozuk ya da boş belge), burada da adayın hedefi olarak da, haftada bir (`sayac["metin:<kalem>"]`), son kez
//      yayımından `GECIKEN_GUN_AZAMI` gün sonra istenir. Okunamadığı ilk gece adaya yazılır (`okunamadi`): `mevzuat_ara` uyarısını ona göre nota indirir.
//   D. TAZELEME (artan bütçe, mevzuat.gov.tr payından artanla). Arşivdeki yönetmelik ve tebliğlerden `TAZELEME_GUNU` (7) gündür okunmamış olanlar, en eskisinden başlayarak aynı yolla yeniden okunur: takibin kaçırdığı ya da
//      başlamadan önce yayımlanmış değişiklik böyle görülür. Künye arşivdedir, arama yapılmaz. Metin değişmediyse `guncellenen` artmaz (sayısı `tazelenen`dedir). Okunamayan belge (`sayac["tazele:<kimlik>"]`) yedi gün
//      sıraya girmez, öbürlerini bekletmez. Kuyruk ve hatalar yazıldıktan sonra çalışır: buradaki bir hata gecenin işini geri almaz.
//
// ADAY VE HEDEF. Aday = bir RG kalemi. Hedefler: (1) kalemin kendi adı (yeni belge ise Bedesten'de aynı adla bulunur), (2) kalem bir DEĞİŞİKLİK belgesiyse («… Değişiklik Yapılmasına Dair / İlişkin», «… Değişiklikler Yapılması Hakkında», «… Değişiklik Yapılması ile … Dair») DEĞİŞTİRİLEN
// belge: tek belge adı ("X Yönetmeliğinde …" → "X Yönetmeliği", "… Hakkında Yönetmelikte …" → "… Hakkında Yönetmelik"); kanunda başlık tek bir kanunu adıyla söylemiyorsa kalem metninin değiştirdiği kanunlar (`kalem_getir`) ve yanında başlıktaki
// "N sayılı" atıfları («Bazı Kanunlarda ve 375 Sayılı KHK'de …»; o gece metne pay yoksa atıflar beklemez). Adında «değişiklik» geçen her kanunun metni okunur; başlığı değişiklik belgesi demiyorsa («İklim Değişikliği Kanunu») yalnız kesin
// değiştirdikleri hedeftir. ADINDA HİÇ GEÇMEYEN KANUN da son maddelerinde başka kanunları değiştirebilir: metni bunun için ayrıca istenmez, kesin değiştirdikleri Aşama C'de okunan Resmî Gazete metninden ya da kanunun
// kendisi kaynakta bulununca okunan metinden («N sayılı … Kanunu ile ilgili olup yerine işlenmiştir») çıkarılır (`sonMaddeler`); kalem kuyruğa girememişse numaraları `disarida`ya yazılır. AD BELİRSİZSE (iki kanunu tutuyor, tutan tek kanun arşivde yok, ya da ad `BULUNAMADI_DENEME_AZAMI` gece bulunamadı) değişen kanunun numarası kalem metninden okunur. KANUN KALEMİ KAYITSIZ KAPANMAZ: metin de
// söylemiyorsa, seri okunamıyorsa ya da kanunun kendisi belirsizse kalem `takip:hatalar.bulunamayan`a yazılır.
// TORBA KANUN. Kalem metnindeki her "N sayılı" atfı, ardından gelen söze göre ayrılır (`atiflariAyir`): "… değiştirilmiştir / eklenmiştir / yürürlükten kaldırılmıştır / ibaresi" DEĞİŞEN, "uyarınca / göre / kapsamında …"
// yalnız ANILAN kanundur; tırnak içindeki (kanuna yazılan yeni metindeki; düz tırnakta sayısı çift olan satırda) atıf da öyledir. Atıf sözünden önce kanunun maddesi, sonra aynı tümcede değişiklik fiili varsa kanun yalnız anılmış sayılmaz:
// "5 inci maddesinde belirtilen tutar … değiştirilmiştir" değiştirir, "5 inci maddesi uyarınca … kaldırılmıştır" ayırt edilemez. Değişenlerin hepsi hedef olur (en çok `DEGISTIRILEN_AZAMI`): önce `mevzuat_takip`te takibe alınanlar, sonra uyum kurallarının
// dayandıkları, sonra metindeki sıra; bütçeye sığmayan sonraki gecelere kalır. Anılan kanun hedef olmaz. Ayırt edilemeyen atıf, hedefleri yalnız `ATIF_AZAMI`ye (3) tamamlar. Başlıkta sayılan kanunların hepsi değişendir.
// ATIF TÜRÜ (R-1, S-1): "N sayılı" numarasının türü, O NUMARAYA AİT başlıktan okunur (pencere bir sonraki "N sayılı"da biter). Başlık bir KANUN başlığıysa kanun numarasıdır (`tr://kanun/N`); hemen ardından "Kanun
// Hükmünde(ki) Kararname" ya da "KHK" gelirse KHK, "Cumhurbaşkanlığı Kararnamesi"/"CBK" CBK (kendi tür koduyla aranır, künye kimliğiyle yazılır); yönetmelik/tebliğ/Resmî Gazete sayısı (RG)/karar numaraları hiç
// aranmaz; o sözcükten sonra adda kanun geliyorsa numara kanunundur («Kamu İhale Sözleşmeleri Kanunu»; «sözleşme» dışındaki sözcüklerde belirsiz). Bir ve iki haneli numara yalnız KHK ya da CBK olabilir. KHK/CBK ifadesi başlıkta kanun sözcüğünden SONRA da
// geçiyorsa tür BELİRSİZDİR ve numara aranmaz (ıska kabul, YANLIŞ KANUN kabul edilmez); değiştiriliyorsa SESSİZ KALMAZ, `disarida`ya yazılır. Başlık penceresi `ATIF_PENCERESI` (800) karakterdir, tür sözcüğü ilk `AD_SOZCUK_AZAMI` (25) sözcükte aranır, virgül adı bitirmez; başlıkta kanun sözcüğünden SONRA "Cumhurbaşkanlığı Kararname…" geçiyorsa (CBK başlığı) numara KANUN/KHK sayılmaz (S-2). Numaranın hemen önünde "Resmî Gazete"/"RG" varsa numara RG sayısıdır, atıf değildir. Aranan numaranın künyesi ATIF TÜRÜNDE olmalıdır (Kanun 375 ≠ KHK
// 375). Kalemin KENDİ numarası ("Kanun No: N", "N sayılı Bazı …" başı, «7599 … Dair Kanun» başlığının yalın numarası; 19xx ve 20xx yıl sayılır) atıf sayılmaz, değiştirilen kanunun adına da girmez.
//
// AD DOĞRULAMASI. Adla bulunan künye hedefin KENDİSİ olmalıdır (aynı başlıklı onlarca belge olabilir: her değişiklik kanunu "X Kanununda Değişiklik Yapılmasına Dair Kanun" adını taşır): ad ile yenileme YALNIZ İZİN LİSTESİYLE olur (tur 4: 'üretken liste' yerine):
//  (a) başlığın söylediği numara künyenin `mevzuat_no`suna TAM eşitse ("Kanun No: N"; değiştirilen kanunda "N sayılı X Kanununda …"), ya da
//  (b) künyenin RG tarihi VAR ve kalem gününden en çok 1 gün farklıysa VE başlıkta değişiklik kökleri (değişiklik, ek madde, eklenmesi, kaldırıl, yürürlü, bazı, değiştiril; ASCII katlanmış biçimleriyle) YOKSA ya da başlık uygun bulma kanunununsa.
//  Künyenin RG tarihi yoksa (ölçülen: KHK, CBK, yönetmelik, tebliğ) ve numara eşleşmesi de yoksa ad ile HİÇ yenilenmez (ıska kabul, YANLIŞ YAZIM kabul edilmez: `takip_belge_dogrulanamadi`).
//  Künyenin RG tarihi varsa ve ±1 günün dışındaysa numara eşleşse bile reddedilir.
//  Ad eşitliği, parantez içindeki ayırt edici bölümleri (Sıra No, Kararname Numarası, No:) KORUR ve karşılaştırır (S-3); yalnız "(Kanun No: N)" ek bilgisi anahtardan düşer.
//  Değiştirilen (eski) belge (`r:"temel"`) için yayın günü aranmaz: başlık numara söylüyorsa künye o numarayı taşımalıdır; söylemiyorsa yalnız ZATEN arşivde olan belge yenilenir (yeni belge eklenmez; kanunda numara kalem metninden okunur).
//  Çıkarılamıyorsa `takip_degisen_belge_bulunamadi` KALICI olarak (RG kalem kimliğiyle, `takip:hatalar`) kaydedilir. Belgesi bulunamayan hedef sonraki gecelerde
// (toplam `BULUNAMADI_DENEME_AZAMI`) yeniden denenir (Bedesten RG'den geç güncellenebilir), sonra aynı kayıtla bırakılır (değiştirdiği belgeler işlenmiş değişiklik kaleminin yalnız kendi adı bulunamadıysa o gün kayıt açılmaz; yeni kanunun kendisi için aşağıya bakın). Bulunan her belge baştan okunur: ham `hamYaz` ile R2'ye (eski sürümün hamı içerik
// adresli anahtarda KALIR; R2 kotası doluysa ham yazılmaz, metin yine güncellenir ve `takip_ham_yazilmadi` uyarısı verilir), metin `belgeYaz` ile sıcağa (`guncellendi`; sıcakta yoksa yalnız kanun/KHK/CBK `yeni` eklenir, yönetmelik/tebliğ yalnız zaten arşivdeyse güncellenir).
//
// DEĞİŞTİRİLEN KANUN AÇIK KALIR. Kaynak, kanunun metnine değişikliği Resmî Gazete'den günler, kimi zaman haftalar sonra işler. Kanun adayının değiştirdiği belge (numara hedefi ya da `r:"temel"`), okunan metin
//  değişikliği taşıyana dek kapanmaz: metinde değiştiren kanunun numarası aranır (`islenmisNolar`; numara başlıktan ya da kalem metninden okunur), numara bilinmiyorsa arşivdeki metnin değişmiş olması beklenir.
//  Taşımıyorsa hedefe sonraki bakış günü yazılır (`yeniden`; yayımdan sonraki `BAKIS_GUNLERI`): o güne dek istek harcamaz, sırayı tıkamaz, kuyrukta ve `mevzuat_takip`te görünür. Son bakışta da taşımıyorsa
//  `takip:hatalar.islenmeyen`e yazılır ve `takip_islenmeyen` uyarısı verilir.
//  «İŞLENMEMİŞ» İLE «BAKILAMADI» AYRIDIR: yönetmelik ve tebliğde `islenmeyen` yalnız mevzuat.gov.tr'nin sayfası o gece okunup bu belgenin olduğu görüldüyse yazılır (metni seçildi ya da arşivdekinden eski çıktı). Sayfa
//  belgeyi göstermediyse, eksik göründüyse, okunamadıysa, istek düştüyse ya da hiç sorulamadıysa elde yalnız Bedesten'in ya da arşivin eski metni vardır: değişiklik işlenmiş olabilir. O belge
//  `takip:hatalar.bakilamayan`a yazılır, uyarısı `takip_bakilamayan`dır.
//  YÖNETMELİK VE TEBLİĞ de aynı bakış günleriyle bekler, ölçüsü gündür: değişiklik notu Resmî Gazete gününü yazar (`RG-24/5/2025-32909`), metne işlenmiş son değişiklik (`sonDegisiklik`) kalemin gününden eskiyse değişiklik
//  daha işlenmemiştir. Metin hiç not taşımıyorsa bir şey söylenemez, aday kapanır; yeni yayımlanan (değişiklik olmayan) belgede beklenmez. Numarası hedefe yazılmaz, `islenmeyen` kaydı türünü (`g`) taşır: kurum
//  yönetmeliğinin numarası bir kanununkiyle aynı olabilir.
//  KARARNAME (KHK, CBK) da değiştirdiği belgeyi numarasıyla yeniler; metni, başlığı ne derse desin okunur. Kararnamenin numarası metinde yazmıyorsa sonraki bir bakışta metnin değişmiş olması yeter: 56 CBK'da değiştirilenlerin
//  yarısında, çoğu kadro cetveli değişikliği olmak üzere, not yoktur. Bu yüzden metni ilk bakışta yenilenmiş ama not taşımayan belge son bakışta `islenmeyen`e yazılmaz: değişikliği taşıyor olabilir.
//  Kayıtsız da kapanmaz: `takip:hatalar.anlasilamayan`a yazılır (`takip_kararname_notsuz`), `mevzuat_ara` o belge için «bekleyen değişiklik görmedi» demez. Kayıt, takip belgeyi yeniden okuduğunda metin o kararnamenin
//  notunu taşıyorsa düşer; kararnamenin numarası bilinmiyorsa liste taşana dek durur. `mevzuat_ara` uyarısı, açıldığı geceden (`acilis`) 14 gün sonra nota iner.
//  BİR HEDEFİN BULUNMASI ÖBÜRLERİNİ DÜŞÜRMEZ: bulunamayanlar kendi başına yeniden denenir; `BULUNAMADI_DENEME_AZAMI` gece bulunamayan ya da kaynakta ayırt edilemeyen değiştirilen belgenin numarası `disarida`ya yazılır.
// KAYNAĞA GEÇ GİREN KANUN. Yayımlanan kanunun kendisi üç aramada bulunamadıysa `bulunamayan`a `kendi` işaretiyle yazılır (değiştirdikleri yenilenmiş olsa da) ve haftada bir (`GECIKEN_ARALIGI`) aranır; bulununca arşive
//  alınır, kayıt silinir. Son arama yayımından tam `GECIKEN_GUN_AZAMI` (60) gün sonradır; o da boş dönerse kaydı kalır. ULUSLARARASI ANLAŞMAYI UYGUN BULAN KANUN (`uygunBulmaMi`) aynı
//  takvimle aranır ama bulunamazsa kayda geçmez: başka kanun değiştirmez, eksiği hiçbir kanunu eski bırakmaz. Başlığı değişiklik diyen kanunun değiştirdikleri işlendiyse kaydı ancak arama bitince açılır. Bulunsa da doğrulanamayacak ad
//  (numarasız değişiklik kanunu, KHK, CBK) haftalık aranmaz; uygun bulma kanununun adındaki «değişiklik» anlaşmanındır, o kanun yayım günüyle doğrulanır.
//
// GEÇİŞ (yeni sürüm yayımlanınca elle adım gerekmez). Eski sürümün kurduğu aday yeni kuralların hedeflerini taşımaz, kapattığı kalem ise kuyrukta bile değildir. `takip:son_ozet.kural` bu sürümünkü (`KURAL_SURUMU`) değilse, `son_gun`e dek
//  kanun, KHK ya da CBK taşıyan günler (`eskiGunleriBul`) `takip:son_ozet.eski_gunler`e yazılır ve gecelik Resmî Gazete payının artanıyla BİR KEZ yeniden okunur. Okunan günün kanun, KHK ve CBK adayları ve kayıtları silinip baştan kurulur
//  (`eskileriDusur`), yönetmelik ve tebliğe dokunulmaz (bu yüzden mevzuat.gov.tr'den okuma sürümü artırmadı: kuyruktaki adayı o gece yeni yoldan işlenir, kapanmış olanın belgesini tazeleme okur). Gün okunamazsa eski aday durur ve işlenir, gün sırasını bekler. Metni o arada yeni kurallarla okunan kanun baştan kurulmaz (`bilinen`). Liste özetin içindedir: `gunler_okunamadi`
//  hiç okunmamış günleri söyler, bunlar okunmuştur; özeti her gece baştan yazan eski sürüme dönülürse sürüm de silinir ve sonraki yayında geçiş kendiliğinden yinelenir.
//  Sürüm, birkaç kalemi kurtarmak için artırılmaz: bütün günleri iki haftaya yakın yeniden okutur. Tek gün, listeye elle yazılarak okutulur (`{"gun":"2026-12-20","bilinen":[]}`).
//
// ZEHİRLİ KAYIT (I-1, m-1, m-2). Bir adayın kaynak sorunu (zaman aşımı, 5xx…) o gece Aşama B'yi durdurur ve adayı kuyruğun sonuna atar. AYNI aday `OGE_HATA_ESIGI` (3) ayrı gece üst üste düşerse düşen HEDEFİ ATLANIR (kanunsa numarası `disarida`ya yazılır;
// adayın başka hedefi yoksa aday da kuyruktan çıkar). Düşen hedef sona geçer, sonuçlanan her hedef sayacı sıfırlar: torba kanunun öbür kanunları onu beklemez, haftalarca açık duran kanunu ara sıra gelen zaman aşımı düşürmez. Adayın kimliği
// sınırlı bir listede (`takip:hatalar.atlanan`) saklanır, `takip_ogen_atlandi` uyarısı verilir ve kuyruk ilerler. Sayaç yalnız kaynağın o gece zaten yanıt verdiği (daha önce başarılı/içerik düzeyinde yanıtlı çağrı)
// durumda artar: genel kesintide hiçbir aday atlanmaz. Kaynak henüz yanıt vermemişken düşen aday ŞÜPHELİ sayılır (suçlanmaz, sırada sona atılır) ve aşama sıradaki adayla sürer; kaynak o gece SONRADAN yanıt verirse
// şüpheliler suçlanır, `SUPHELI_AZAMI` aday yanıtsız düşerse aşama durur (genel kesinti). Hata almış aday, almamıştan SONRA denenir. RG günü adayların fihristine değil BEDESTEN'e bağlı olmadığından zehirli bir
// Bedesten kaydı günleri durdurmaz. Resmî Gazete sayfası (torba kanunun metni de) bu sayaca girmez: aşağıya bakın. FİHRİSTİ 404 DÖNEN GÜN (R-3) aynı sayaçla (`gun:<gün>`) `OGE_HATA_ESIGI` gece denenir ve ilerlemez (sonraki günler de bekler); sonra `takip:hatalar.gunler_yok`a kalıcı yazılır,
// `takip_gun_atlandi` uyarısı verilir ve gün atlanır.
// FİHRİSTİ OKUNAMAYAN GÜN (biçim kayması; 404 ya da kaynak sorunu değil) ATLANMAZ, sonraki günleri de bekletmez: `takip:hatalar.gunler_okunamadi`ye yazılır, `son_gun` ilerler. Yani `son_gun`e dek her gün
// okunmuş DEĞİLDİR: bu listedekiler eksiktir. Bekleyen günler yeni günlerden sonra, gecede birer kez, Resmî Gazete payından kalem metnine iki istek ayrılarak yeniden denenir; denenen sona geçer. Kaç gece denendiği
// `sayac["gun:<gün>"]`dedir. 404 VEREN BEKLEYEN GÜN (`sayac["yok:<gün>"]`) `SAYFA_HATA_ESIGI` geceden sonra `SAYFA_HATA_ARALIGI` günde bir istenir ama kapatılmaz: listeye giren gün daha önce görülmüştür, 404 kaynağın aksaklığıdır. Okununca adayları kuyruğa girer, gün listeden düşer. Günün `MUKERRER_FIHRIST_AZAMI`yi aşan mükerrer sayıları da
// aynı listede (`sayi` ile) sırasını bekler; okunamayan mükerrer `OGE_HATA_ESIGI` geceden sonra `mukerrer_yok`a yazılıp atlanır. Okunmamış sayfalar `HATA_LISTESI_AZAMI`ye varmışsa imleç o günde durur (kayıt düşürülmez). Yeni gün okunamadıysa o gece Resmî Gazete'ye başka istek gitmez.
// KAYNAK HATASI VEREN SAYFA (`sayfaDustu`: bekleyen gün, mükerrer sayı, kanunun metni). Site o gece başka bir sayfaya yanıt verdiyse sorun o sayfadadır: sona geçer, `sayac["kaynak:…"]`da AYRI geceler için sayılır, öbür sayfalar istenir.
// `SAYFA_HATA_ESIGI` (5) geceden sonra yalnız `SAYFA_HATA_ARALIGI` (7) günde bir denenir; hiç bırakılmaz, yanıt gelince sayaç silinir. O gece ikinci sayfa da düşerse (`RG_DUSEN_AZAMI`), yanıt siteninse (403, hız sınırı, insan doğrulaması,
// TLS) ya da site hiç yanıt vermediyse Resmî Gazete'ye o gece başka istek gitmez; hiç yanıt vermediyse imlecin günü dışında kimse sayılmaz. Yeni günün mükerreri böyle düşerse gün kapanır, sayı bekleyen listesine geçer.
// İMLECİN GÜNÜ (yeni günün ANA sayfası) düşerse imleç bekler; sayfa `OGE_HATA_ESIGI` (3) ayrı gece 5xx, zaman aşımı ya da kopuk bağlantı verdiyse gün bekleyen listesine geçer ve imleç ilerler. Engel siteninse gün geçilmez, sayılmaz.
// EKSİK OKUNAN SAYFA (`AramaSonucu.okunamayan_satir`: fihristte tanınmayan bağlantı). Tanınan kalemler işlenir, imleç ilerler; sayfa listede `eksik` (bağlantı sayısı), `bilinen` (aday olmuş kalemler, günün mükerrer sayıları) ve `okuma` (kaç ayrı gece okunduğu)
// ile kalır, üç ayrı gece daha, sonra `SAYFA_HATA_ARALIGI` günde bir okunur. Bilinen kalem yeniden aday olmaz; tam okununca kayıt düşer (`takip_fihrist_eksik`). Hiç okunmamış sayfalar eksiklerden önce denenir. İMLECİ YALNIZ HİÇ
// OKUNMAMIŞ SAYFALAR DURDURABİLİR: eksikler tavana sayılmaz, kendi sayıları `HATA_LISTESI_AZAMI`yi aşınca en eskisi listeden çıkar ve `eksik_ozet`te (sayfa sayısı, ilk ve son gün) kalır (`takip_eksik_ozetlendi`).
//
// GÖSTERGE (I-4). `last_operation_date` (ölçülen yanıtta YOK) ve `count`: iki tarafta karşılaştırılabilen her gösterge BAKILIR ve BİRİ bile değişmişse tür değişmiştir. Hiçbiri karşılaştırılamıyorsa tür değişmiş sayılır ve
// `takip_tur_bilinmiyor` uyarısı verilir. Grubun tür kodu listede yoksa `takip_tur_kodu_yok:<KOD>` uyarısı verilir; hiçbir kodu yoksa grup değişmiş sayılır.
//
// DURUM SATIRLARI (`is_durumu`): `takip:son_gun`, `takip:turler` (baz), `takip:bekleyen` (aday listesi; sınırlı), `takip:hatalar` (sayaç + atlanan + bulunamayan + kesilen + gunler_yok + gunler_okunamadi + mukerrer_yok + disarida + islenmeyen + anlasilamayan + bakilamayan + metin_bekler + metin_birakilan; hepsi sınırlı), `takip:son_ozet` (son çalıştırmanın özeti:
// uyarı adları + sayıları, gün aralığı, istek, güncellenen ve tazelenen sayısı; `kaynak_saglik` bunu gösterir. `kural` ve `eski_gunler` geçişindir, geceden geceye taşınır).
//
// KANUN SERİSİ. Kanun numarası 1960'ta yeniden başladı (tertip 1–3: 1960 öncesi; 4 ve 5: sonrası): `tr://kanun/<no>` YALNIZ tertibi `GUNCEL_KANUN_TERTIPLERI` içinde olan kanun için kullanılır, 1960 öncesi kanun
// KAYNAK kimliğiyle (`bedesten_mevzuat:<id>`) yazılır (`kanun-seri.ts`). Numarayla anılan kanunda güncel seri önceliklidir; o numarada yalnız eski seri varsa anılan odur (İİK değişikliği). Tertibi okunamayan kanun sıcağa
// YAZILMAZ: değişiklik kaynak kimliğiyle günlüğe kaydedilir ve `takip_kanun_serisi_belirsiz` uyarısı verilir. Kanun dışı türlerde adres türetilmez (kimlik künyenin kendi kimliğidir).
//
// KOTA. Belge yazımları `belgeYaz`dan geçer (D1 yazma sayacını o ayırır). Durum satırı yazımları (`is_durumu`) çalıştırma sonunda tek `kotaEkle` ile sayaca eklenir (yazım başına en çok 2 satır).
//
// GÜNLÜK. Yalnız kimlik (belge ve kaynak kimlikleri), gün, sayı ve sabit olay/uyarı adları yazılır. Başlık, metin, sorgu ve hata ayrıntısı ASLA yazılmaz. `takip_ozet` uyarıların ADLARINI ve sayılarını taşır.
//
// BİLİNEN SINIRLAR (kabul edilmiş, raporlanmış):
//   - `mevzuat_turleri` yanıtı KISMEN ölçüldü: `count` var, `lastOperationDate` ölçülen yanıtta YOK (docs/olcum/2026-12-mevzuat-turleri.json). Biçim tanınmazsa tür kapısı açılmaz (`takip_turler_sekli_bilinmiyor`);
//     RG fihristi yine işlenir, günler ilerler, geri doldurma adayları (baz gerektirmeyen) yine aranır.
//   - Aday sayısı gecelik bütçenin üstündeyse kuyruk büyür; kuyruk sınırlıdır. Dolunca EN DÜŞÜK öncelikli kayıt (en yüksek `bul`, sonra yönetmelik ve tebliğ, sonra en eski gün, sonra en geri grup) çıkar; çıkan/hiç girmeyen adayların kimliği
//     `takip:hatalar.kesilen`e yazılır ve uyarılar SAYI taşır (`takip_bekleyen_dolu=<adet>`, `takip_aday_kesildi:<gün>=<adet>`). Bekleme süresi dolan kapalı yönetmelik ve tebliğ düşer (`takip_aday_suresi_doldu`); kanun, KHK ve CBK düşmez, işlenmeye başlar.
//   - Kuyruk eleme sırasında işlenebilir ("hazir") aday, kendi sınıfından işlenemeyen ("bekliyor": kapı kapalı) yeni aday için çıkarılmaz; bayat yeniden-denemeler (`bul` > 0) yine önce çıkar.
//   - Fihristi 404 dönen bir gün 3 gece sonraki günleri de bekletir (sonra atlanır). `takip:son_ozet` her gece ÜZERİNE yazılır: kalıcı iz yalnız `takip:hatalar` listeleridir.
//   - Torba kanunun andığı ama yenilenmeyen numaralar (yalnız anılan, ayırt edilemeyen, türü anlaşılamayan, `DEGISTIRILEN_AZAMI`yi aşan) `takip:hatalar.disarida`ya yazılır (kanun yalın numarasıyla, KHK ve CBK `khk:78`, `cbk:1` diye); takipte olanı kullanıcıya `mevzuat_takip` söyler.
//     Ayrım söz dizimine bakar: "Aşağıdaki hükümler yürürlükten kaldırılmıştır: a) N sayılı …" gibi fiili önde yazılan listede kanun ayırt edilemez.
//   - Adında «değişiklik» geçmeyen kanunun değiştirdikleri, iki metninden biri okununca bilinir: o gece Aşama C'ye pay kalmadıysa Resmî Gazete metni sonraki geceler istenir.
//   - Resmî Gazete bizi durdurduğu sürece (403, hız sınırı, insan doğrulaması, TLS) imleç bekler; gerilik `takip:son_gun`de görünür. Site haftalarca 5xx verirse imleç üç gecede bir gün ilerler.

import { aramaIfadesi } from "../arama-ifadesi";
import { sonDegisiklik } from "../araclar/metin-tarihi";
import { cagriAnahtari } from "../cagri-anahtari";
import type { Env } from "../env";
import { bekciCagir, hamYazilabilir, type FederasyonBaglami, type FederasyonManifestleri } from "../federasyon";
import { GirdiHatasi } from "../girdi-hatasi";
import { belgeTamligi } from "../govde-resim";
import { METINSIZ_PDF_METNI } from "../kaynak/adaptorler/resmi-gazete";
import { govMetinGovdesi, guncelTutulmuyorMu, metinSec } from "../guncel-metin";
import { hamYaz } from "../ham-depo";
import { atifYerleri, ATIF_AZAMI, atiflariCikar, baslikAnahtari, degisiklikMi, kendiNumaralari, mevzuatGrubu, parantezsiz, SONRAKI_ATIF, temelCoz, uygunBulmaMi, YALIN_NO, type Atif } from "../gazete/baslik";
import { manifestler as paketliManifestler } from "../manifestler";
import { HEDEF_TUR_KODLARI, hedefTuruMu, type MevzuatHedefTuru } from "../mevzuat-turleri";
import { sha256Hex } from "../ozet";
import { AramaSonucu, Belge, istanbulZamani, MevzuatKunye, RGKalemi, type CagriSonucu, type KaynakSonucu, type Sebep } from "../tipler";
import { trKucuk } from "../turkce";
import { arsivBaglami, type ArsivBaglami } from "./baglam";
import { arsivdekiKalir, arsivKaydi, type ArsivKaydi } from "./eski-metin";
import { butceyle } from "./karar-kolu";
import { rgSayfasiYaz } from "./rg-dizini";
import { eskiSeriKanunuMu, GUNCEL_KANUN_TERTIPLERI, guncelKanunTertibiMi, kanunKimligiYazilabilir } from "./kanun-seri";
import { kotaEkle } from "./kota";
import { hamYazVeKuyrukla } from "./kuyruk";
import { arsivMetni, belgeKimligi, belgeYaz, gunluk, sicakBelgeGetir, type BelgeYazSonucu } from "./sicak-depo";
import { dayanilanNolar } from "../uyum/nobet";

// --- sabitler --------------------------------------------------------------------------------------------------

/** Bir çalıştırmanın en çok bekçi çağrısı (başarılı ya da değil, her çağrı sayılır). */
export const TAKIP_ISTEK_AZAMI = 10;
/**
 * Bunun en çok bu kadarı Resmî Gazete'ye gider: olağan gecenin en yükseği (1 fihrist + 2 mükerrer + 2 kalem metni). Site, geliştirici IP'sini bir kez engellemiş güvenlik duvarının
 * arkasındadır; birikmiş günler (ilk açılışta 1 Aralık'tan bu yana) toplu çekilmez, gecelere yayılır.
 */
export const TAKIP_RG_AZAMI = 5;
/** Yönetmelik ve tebliğ metni için bir gecede mevzuat.gov.tr'ye giden en çok istek (adaylar ve tazeleme birlikte). Kova Resmî Gazete ile ortaktır; onun payından (`TAKIP_RG_AZAMI`) ayrı sayılır. */
export const GOV_METIN_AZAMI = 3;
/** Arşivdeki yönetmelik ya da tebliğ bu kadar gündür okunmadıysa artan payla yeniden okunur. */
const TAZELEME_GUNU = 7;
/** Gecenin süresi: zamanlanmış işin 15 dakikasının 4'ü nöbetindir (`uyum/nobet.ts`). Dolunca yeni istek atılmaz, kaldığı yer yazılır. */
const TAKIP_SURE_AZAMI_MS = 540_000;
/** Bekçi 45 saniyede yanıtlar; ondan uzun süren çağrı askıda kalmıştır. */
const ISTEK_SURE_AZAMI_MS = 50_000;
/** `takip:son_gun` yoksa ilk işlenen gün (tohum alma tarihinden önce: spec §5.5c "Tohum tazeliği"). */
export const TAKIP_BASLANGIC_GUNU = "2026-12-01";
export const TAKIP_SON_GUN_ADI = "takip:son_gun";
export const TAKIP_TURLER_ADI = "takip:turler";
export const TAKIP_BEKLEYEN_ADI = "takip:bekleyen";
export const TAKIP_HATALAR_ADI = "takip:hatalar";
export const TAKIP_SON_OZET_ADI = "takip:son_ozet";
/** Kalemden hedef çıkaran kuralların sürümü (`takip:son_ozet.kural`). Eski gecelerin kaçırdığı kanunları bulacak her kural değişikliğinde artırılır: birikmiş günler bir kez yeniden okunur (dosya başı, GEÇİŞ). */
const KURAL_SURUMU = 2;
/** Günle birlikte en çok kaç mükerrer sayının fihristi okunur (en küçük sayılar). Fazlası `gunler_okunamadi`de sonraki geceleri bekler (`takip_mukerrer_bekliyor`). */
export const MUKERRER_FIHRIST_AZAMI = 2;
/** Günde en çok kaç kalemin (kanun/KHK/CBK) metni `kalem_getir` ile okunur. */
export const KALEM_METNI_GUNLUK_AZAMI = 2;
/** Okunamayıp sonraki geceyi bekleyen en çok kalem metni (`metinListesiniKapat`). */
const METIN_BEKLER_AZAMI = 20;
/** Bir günde sıcağa yazılan en çok fihrist kalemi (fihrist sayfası zaten ≤ 2000 bağlantıdır). Fazlası `takip_kalem_kesildi`. */
export const GUN_KALEM_AZAMI = 500;
/** Bu kadar kalem yazıldıysa çalıştırma YENİ gün başlatmaz (alt istek sınırı: kalem başına ~5 D1 çağrısı). Başlanan gün tamamlanır. */
export const CALISMA_KALEM_YUMUSAK_AZAMI = 600;
/** `mevzuat_ara` sayfa boyutu: başlığı eşit tek künye aranır. */
export const ARAMA_BOYUTU = 5;
/** `mevzuat_ara` `phrase` en çok kod noktası. */
const PHRASE_AZAMI = 250;
/** Kalıcı aday listesinin en çok uzunluğu; dolunca en DÜŞÜK öncelikli kayıt çıkar (`takip_bekleyen_dolu=<adet>`, kimlikler `takip:hatalar.kesilen`). */
export const TAKIP_BEKLEYEN_AZAMI = 300;
/** Bir RG gününden listeye en çok kaç aday alınır (öncelik sırasıyla; fazlası `takip_aday_kesildi:<gün>`). */
export const GUN_ADAY_AZAMI = 25;
/** Bir gecede, aynı RG gününün en çok kaç adayı işleme alınır (günler arasında adil dağılım). Dolunca o günün yalnız yönetmelik ve tebliğleri bekler. */
export const GUN_ARAMA_AZAMI = 4;
/** Kanun, KHK ve CBK işlenirken, sırada arşivdeki bir yönetmelik ya da tebliğ varsa ona ayrılan istek (bir belge: arama + metin). Kaynağın haftalarca işlemediği büyük torba onu aç bırakmaz. */
const IKINCIL_PAYI = 2;
/** Türü değişmediği için "bekliyor" kalan aday, günü bu kadar gün eskiyince düşer (Bedesten RG'den geç güncellenebilir: kısa bir bekleme). */
export const BEKLEME_GUN_AZAMI = 3;
/** Hiçbir hedefte belge bulunamayan adayın toplam deneme gecesi. */
export const BULUNAMADI_DENEME_AZAMI = 3;
/** O kadar geceden sonra yeni kanunun kendisi bu aralıkla (gün), yayımından en çok `GECIKEN_GUN_AZAMI` gün sonrasına dek aranır. */
const GECIKEN_ARALIGI = 7;
const GECIKEN_GUN_AZAMI = 60;
/** Aynı aday bu kadar AYRI gece üst üste kaynak sorunuyla düşerse atlanır; aynı sayaç, fihristi 404 dönen günü de, imlecin kaynak hatası veren gününü de bu kadar gece dener. */
export const OGE_HATA_ESIGI = 3;
/** Resmî Gazete'nin kaynak hatası veren tek sayfası (bekleyen gün, mükerrer ya da kalem metni) bu kadar ayrı geceden sonra yalnız `SAYFA_HATA_ARALIGI` günde bir istenir; bırakılmaz. */
const SAYFA_HATA_ESIGI = 5;
/** Fihristinde tanınmayan bağlantı olan sayfa ilk okumadan sonra en çok üç ayrı gece daha, sonra `SAYFA_HATA_ARALIGI` günde bir okunur. */
const EKSIK_OKUMA_ESIGI = 4;
const SAYFA_HATA_ARALIGI = 7;
/** Bir gecede bu kadar sayfa kaynak hatasıyla düşerse site bizi durdurmuş sayılır: o gece Resmî Gazete'ye başka istek gitmez. */
const RG_DUSEN_AZAMI = 2;
/** Tek sayfanın sorunu olabilecek kaynak hataları; öbürleri (403, hız sınırı, insan doğrulaması, TLS) sitenindir. */
const SAYFA_HATASI = /^(?:http_5\d\d|zaman_asimi|baglanti_kesildi)$/;
/** Resmî Gazete ile mevzuat.gov.tr aynı kovada, aynı güvenlik duvarının arkasındadır: birinin bu engeli öbürünü de durdurur. */
const ORTAK_ENGEL = /^(?:http_4(?:03|18|28|29)|hiz_siniri|insan_dogrulamasi)$/;
/** Kaynağın o gece hiç yanıt vermediği gecede, sorunlu çıkan bu kadar aday "şüpheli" olunca aşama durur (genel kesinti varsayılır). */
export const SUPHELI_AZAMI = 2;
/** `takip:hatalar` listelerinin en çok uzunluğu (en eski düşer). */
export const HATA_LISTESI_AZAMI = 100;
/** Bir torba kanunun değiştirdiği en çok kaç kanun yenilenir; fazlası `takip:hatalar.disarida`. */
export const DEGISTIRILEN_AZAMI = 40;
/** Kalemin kendi numarasının ("Kanun No: N") arandığı en çok kod birimi. */
const METIN_TARAMA_AZAMI = 40_000;
/** Kalem metninin, kanunun kendi numarasının yazdığı başı («Kanun No. 7599 … Kabul Tarihi: …»). */
const KALEM_BASI = 2_000;
/** Dışarıda kalan kanunlar listesinde bir kalemin en çok numarası. */
const DISARIDA_NO_AZAMI = 200;
/** `mevzuat_takip` kaydının `KUNYE_KV` öneki; ardından `<kanun no>/<madde>` gelir. Kapının tek kullanıcısı vardır (`authorize.ts`): çok kullanıcıya geçilirse `sahip` oturumun sahibi olur. */
export const TAKIP_KAYDI_ONEKI = "takip:v1:sahip:";
const BEDESTEN_KIMLIK_ONEKI = "bedesten_mevzuat:";
const GOV = "mevzuat_gov";
// `tr://kanun/<no>` kimliğine yazılabilen Düstur tertipleri (`GUNCEL_KANUN_TERTIPLERI`) ve adres öneki `kanun-seri.ts`tedir (kuyruk tüketicisiyle ORTAK kural, Görev 12b ek 1); eski içe aktarmalar bozulmasın diye buradan da dışa açılır.
export { GUNCEL_KANUN_TERTIPLERI };
// Saf başlık işlevleri `gazete/baslik.ts`tedir (bildirim Worker'ı da kullanır); eski içe aktarmalar bozulmasın diye buradan da dışa açılır.
export { ATIF_AZAMI, atiflariCikar, baslikAnahtari, degisiklikMi, degisiklikTemeli, kendiNumaralari, mevzuatGrubu, sayilariCikar, type Atif } from "../gazete/baslik";

/** Aday önceliği: birinci sıradaki önce işlenir (bütçe yetmezse sondakiler bekler). */
const GRUP_SIRASI: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk", "yonetmelik", "teblig"];
/** Sıcakta yoksa yeni belge olarak eklenebilen gruplar (birincil mevzuat); yönetmelik/tebliğ yalnız zaten arşivdeyse güncellenir. */
const YENI_EKLENEBILIR: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk"];
/** `kalem_getir` ile metni okunan gruplar. */
const KALEM_METNI_GRUPLARI: readonly MevzuatHedefTuru[] = ["kanun", "khk", "cbk"];

/** Bekçi `sebep`lerinden "bu öğenin içeriği/biçimi sorunlu" olanlar; kaynağın erişilemezliği DEĞİL. Başka her sebep (ağ, zaman aşımı, 5xx, 403/429, devre) kaynak sorunudur. */
const ICERIK_SEBEPLERI: ReadonlySet<string> = new Set(["http_404", "ayristirma", "ayristirma_kaymasi", "pdf_donusturulemedi", "indeks_yok"]);

export type TakipSonucu = {
  /** Yapılan bekçi çağrısı sayısı. */
  istek: number;
  /** Bu çalıştırmada yeniden okunup sıcağa yazılan (`yeni` ya da `guncellendi`) mevzuat belgesi sayısı (RG fihrist kalemleri sayılmaz). */
  guncellenen: number;
  /** Tekil, sabit uyarı adları (bazıları `:<gun>`/`:<sebep>` ekler). Belge başlığı ya da hata ayrıntısı içermez. */
  uyarilar: string[];
};

/** `gunlukTakip` test dikişleri; üretimde hiçbiri verilmez. */
export type TakipDikisi = {
  /** Manifestler (varsayılan: üretilen paket). */
  manifestler?: FederasyonManifestleri;
  /** Kova → bekçi ucu (varsayılan: `env.BEKCI`). */
  bekci?: FederasyonBaglami["bekci"];
  /** Yalnız testler: varsayılan sınırlar yerine geçen küçük sınırlar. */
  sinirlar?: { gunKalem?: number; calismaKalem?: number; bekleyen?: number };
};

// --- saf yardımcılar -------------------------------------------------------------------------------------------

const GUN_KALIBI = /^\d{4}-\d{2}-\d{2}$/;

/** `gun` (`YYYY-AA-GG`) + `n` takvim günü. */
export function gunEkle(gun: string, n: number): string {
  return new Date(Date.parse(`${gun}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Takvimde var olan `YYYY-AA-GG` mi (`2026-02-30` değil). */
function gunGecerli(gun: unknown): gun is string {
  return typeof gun === "string" && GUN_KALIBI.test(gun) && Number.isFinite(Date.parse(`${gun}T00:00:00.000Z`)) && gunEkle(gun, 0) === gun;
}

/** İki `YYYY-AA-GG` arasındaki tam gün sayısı (`b` − `a`). */
const gunFarki = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00.000Z`) - Date.parse(`${a}T00:00:00.000Z`)) / 86_400_000);

/** İstanbul takvimi günü (`istanbulZamani` sabit +03:00; Türkiye'de yaz saati yoktur). */
const istanbulGunu = (an: Date): string => istanbulZamani(an).slice(0, 10);

/**
 * Başlıktan ad araması ifadesi (Bedesten noktalamayı reddeder); aranacak harf ya da rakam yoksa `null`. YALNIZ kaynağa gider: bulunan künye özgün başlıkla eşleştirilir (`baslikAnahtari`).
 * `islecsiz`: başlıktaki tire ve artı noktalamadır (`-Seri`, adında «Seri» geçen belgeyi dışlardı); sorgunun dışlama denetimi de çalışmaz, çünkü hatası burada `null` sayılır ve belgeyi üç gece sonra bıraktırırdı.
 * SINIR: ifade şapkasız gider, kaynak şapkalı harfi ayrı sayar: adı şapkalı kayıtlı belge gelmez (`takip_belge_bulunamadi`). `mevzuat_ara`daki ikinci arama (`mevzuat-adi.ts`) burada yoktur.
 */
function phraseOlustur(baslik: string): string | null {
  try {
    return aramaIfadesi(baslik, { kip: "temizle", islecsiz: true, azami: PHRASE_AZAMI }).ifade;
  } catch (e) {
    if (!(e instanceof GirdiHatasi)) throw e;
    return null;
  }
}

/** Kanunun adında «değişiklik» herhangi bir biçimde geçiyor mu. Geçiyorsa metni okunur: yanlış olumlunun bedeli bir istektir («İklim Değişikliği Kanunu»), kaçırılanınki güncellenmeyen kanun. */
const degisiklikAnilir = (baslik: string): boolean => /değişikli[kğ]/u.test(trKucuk(baslik)) && !uygunBulmaMi(baslik);

/** Türkçe harfleri ASCII'ye katlar (ı→i, ğ→g, ü→u, ş→s, ö→o, ç→c); başlık ASCII yazılmış olabilir. */
const asciiKatla = (metin: string): string => metin.replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c");

/** Değişiklik/ekleme/kaldırma sözcük kökleri (ASCII katlanmış): bu kökleri taşıyan bir başlığın adı belgeyi TEK BAŞINA tanımlamaz (aynı kanunu değiştiren her belge aynı başlığı taşır). */
const DEGISIKLIK_KOKLERI: readonly string[] = ["degisiklik", "ek madde", "eklenmesi", "kaldiril", "yururlu", "bazi", "degistiril"];

/** Başlık değişiklik/ekleme/kaldırma/"Bazı …" sözcüklerinden birini taşıyor mu (Türkçe ya da ASCII yazımla). */
export function degisiklikSozcukluMu(baslik: string): boolean {
  const k = asciiKatla(trKucuk(baslik));
  return DEGISIKLIK_KOKLERI.some((kok) => k.includes(kok));
}

/**
 * Kalemin kendi adı ve başlığın söylediği kendi numaraları: «7599 … Kanun» (numara addan atılır: kaynaktaki adda yoktur), «… (Kanun No: N)», «N sayılı Bazı …». Başta yalın numara varsa «N sayılı Bazı …» değiştirilen
 * kanundur.
 */
function kendiAdi(baslik: string, grup: MevzuatHedefTuru): { ad: string; nolar: Set<string> } {
  const nolar = kendiNumaralari(baslik);
  const kucuk = trKucuk(baslik);
  const yalin = grup === "kanun" ? YALIN_NO.exec(kucuk) : null;
  const no = yalin ?? /^\s*(\d{3,5})\s+sayılı\s+bazı(?![\p{L}\p{N}])/u.exec(kucuk); // \b ASCII'dir: "ı" sonrasında sınır görmez
  if (no !== null) nolar.add(no[1]!);
  return { ad: yalin === null ? baslik : baslik.replace(/^\s*\d+\s+/, ""), nolar };
}
const tekNo = (nolar: ReadonlySet<string>): string | undefined => (nolar.size === 1 ? [...nolar][0] : undefined);

/**
 * Değiştirilen kanunun metninde, onu değiştiren kanunların numaraları. Kaynak numarayı üç biçimde yazar: değişiklik notu («(Değişik: 10/12/2026-7599/3 md.)»; yerel 915 kanundaki 3.787 notun 3.772'si), «7599 sayılı …
 * Kanun» ve metnin sonundaki yürürlük çizelgesi (numara, maddeler, gün). Başka bir sayı değişikliği göstermez: ek gösterge cetvelindeki 7600, `2004/7212` sayılı karar, 7599 sayılı Cumhurbaşkanı Kararı.
 */
const ISLENMIS_NO = /[-–—]\s*(\d{3,5})\s*\/|(?<![\p{L}\p{N}./-])(\d{3,5})(?=\s+sayılı\s+(?!cumhurbaşkan|bakanlar|karar|resm)|(?!\s+sayılı)\s[^()]{0,200}?\d{1,2}[./]\d{1,2}[./]\d{4})/gu;
export const islenmisNolar = (metin: string): Set<string> => new Set([...trKucuk(metin).matchAll(ISLENMIS_NO)].map((m) => (m[1] ?? m[2])!));

/** Kanunun adından sonra gelen değişiklik sözü (kaynak, yeni kanunun değiştiren maddesini «N sayılı … Kanunu ile ilgili olup yerine işlenmiştir» diye yazar), yalnız atıf sözü ve tümce sonu. "…den itibaren uygulanmak üzere … değiştirilmiştir" ve "bu Kanuna aykırı hükümleri … kaldırılmıştır" değişikliktir. */
const DEGISIKLIK_SOZU = "(?:değiştiril|eklen|ilave edil|teselsül ettiril|yeniden düzenlen)miş|(?:kaldırıl|çıkarıl)mış|ibare(?:si|ler)|yer(?:ler)?ine işlenmiş";
const YER_SOZU = "belirtilen|tanımlanan|öngörülen|düzenlenen|sayılan";
const ATIF_SOZU = "uyarınca|gereğince|göre(?![\\p{L}])|kapsam[ıi]nda|çerçevesinde|istinaden|dayanılarak|t[aâ]bi(?![\\p{L}])|saklı|uygulan(?!mak üzere)";
const ARAC_SOZU = "kanunla(?![\\p{L}]| ilgili olup)|(?:[ıiuü]yl[ae]| ile) (?:değişik|eklenen|değiştirilen|yapılan|verilen|kurulan|getirilen)";
const TUMCE_SONU = "\\p{L}{3}\\.(?=\\s|$)";
const HUKUM = new RegExp(`(${DEGISIKLIK_SOZU})|(${YER_SOZU})|(${ATIF_SOZU})|${ARAC_SOZU}|(${TUMCE_SONU})`, "u");
const HUKUM_SONU = new RegExp(`(${DEGISIKLIK_SOZU})|${TUMCE_SONU}`, "u");

/**
 * Hükmün kanuna yaptığı: 2 değiştirir, 0 yalnız anar, 1 anlaşılmıyor. Atıf sözü yalnız bir sonraki "N sayılı"ya kadar aranır: ondan sonrası öbür kanunundur, tümcenin fiili ise ortaktır ("A sayılı … ile B sayılı … kaldırılmıştır").
 * Atıf sözünden önce kanunun maddesi, sonra aynı tümcede değişiklik fiili varsa kanun yalnız anılmış sayılmaz: «5 inci maddesinde belirtilen tutar … değiştirilmiştir» değiştirir, «5 inci maddesi uyarınca … kaldırılmıştır»
 * anlaşılmıyor. «6 ncı maddesiyle eklenen …» değişikliği yapanı söyler: yalnız anar.
 */
function hukumTuru(sonrasi: string): 0 | 1 | 2 {
  const govde = sonrasi.slice(Math.max(0, sonrasi.search(/kanun|kararname|khk|cbk/u))); // adın içindeki sözler ("Olağanüstü Hal Kapsamında …") atlanır
  const kes = govde.search(SONRAKI_ATIF);
  const kendi = kes < 0 ? govde : govde.slice(0, kes);
  const m = HUKUM.exec(kendi);
  if (m === null) return kes >= 0 && HUKUM_SONU.exec(govde.slice(kes))?.[1] !== undefined ? 2 : 1;
  if (m[1] !== undefined) return 2;
  if (m[4] !== undefined) return 1;
  if ((m[2] ?? m[3]) === undefined || !/madde|tarife|cetvel|liste/u.test(kendi.slice(0, m.index)) || HUKUM_SONU.exec(kendi.slice(m.index))?.[1] === undefined) return 0;
  return m[2] !== undefined ? 2 : 1;
}

/** `tursuz`: değiştirildiği (ya da değiştirilmiş olabileceği) görülen ama kanun mu, kararname mi olduğu anlaşılamayan numaralar. */
type Ayrilan = { degisen: Atif[]; belirsiz: Atif[]; anilan: Atif[]; tursuz: string[] };
/** Kanun metnindeki atıflar, hükmün onlara yaptığına göre. Tırnak içi, başka bir kanuna yazılan metindir: yalnız orada geçen kanun değişmez. Bir yerde değişen kanun değişendir. */
export function atiflariAyir(metin: string, haric?: ReadonlySet<string>): Ayrilan {
  const turler = new Map<string, { no: string; grup: Atif["grup"] | "?"; tur: number }>();
  const isle = (m: string, turu: (sonrasi: string) => number): void => {
    for (const { no, grup, sonrasi } of atifYerleri(m, haric)) {
      const anahtar = `${grup}:${no}`;
      const onceki = turler.get(anahtar);
      if (onceki === undefined) turler.set(anahtar, { no, grup, tur: turu(sonrasi) });
      else if (onceki.tur < 2) onceki.tur = Math.max(onceki.tur, turu(sonrasi));
    }
  };
  isle(metin, () => 0);
  const tirnaksiz = (m: string): string => m.replace(/“[^“”]*”/gu, " ");
  // Düz tırnağın açanı kapayanından ayrılmaz: yalnız sayısı çift olan satırda atılır. Tırnak içinde yazılan kanun adı kalır (4652 sayılı "… Kanunu"nun).
  const duzTirnaksiz = (m: string): string => m.split("\n").map((s) => (s.split('"').length % 2 === 1 ? s.replace(/(sayılı\s+)?"[^"]*"/gu, (y: string, no?: string) => (no === undefined ? " " : y)) : s)).join("\n");
  isle(duzTirnaksiz(tirnaksiz(tirnaksiz(metin))), hukumTuru); // tırnak içinde tırnak: “… “x” ibaresi …”
  const sec = (tur: number): Atif[] => [...turler.values()].flatMap((t) => (t.tur === tur && t.grup !== "?" ? [{ no: t.no, grup: t.grup }] : []));
  const [degisen, belirsiz, anilan] = [sec(2), sec(1), sec(0)];
  return { degisen, belirsiz, anilan, tursuz: [...turler.values()].filter((t) => t.grup === "?" && t.tur > 0 && ![...degisen, ...belirsiz].some((a) => a.no === t.no)).map((t) => t.no) };
}

// --- tür göstergeleri ------------------------------------------------------------------------------------------

type TurBelirteci = { count: number | null; tarih: string | null };
type TurDurumlari = Record<string, TurBelirteci>;

const TUR_KODU_KALIBI = /^[A-Za-z0-9_]{1,40}$/;

/** Adaptörün normalleştirdiği `mevzuat_turleri` sonucu → göstergeler. Biçim tanınmıyorsa `null`. (Adaptör çıktısı güvenilmezmiş gibi okunur: bekçi `veri`si `unknown`dır.) */
function turleriCoz(veri: unknown): TurDurumlari | null {
  if (veri === null || typeof veri !== "object" || Array.isArray(veri)) return null;
  const liste = (veri as { turler?: unknown }).turler;
  if (!Array.isArray(liste)) return null;
  const sonuc: TurDurumlari = {};
  for (const oge of liste) {
    if (oge === null || typeof oge !== "object") continue;
    const { kod, count, last_operation_date: tarih } = oge as { kod?: unknown; count?: unknown; last_operation_date?: unknown };
    if (typeof kod !== "string" || !TUR_KODU_KALIBI.test(kod) || Object.hasOwn(sonuc, kod)) continue;
    sonuc[kod] = {
      count: typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null,
      tarih: typeof tarih === "string" && tarih !== "" ? tarih : null,
    };
  }
  return Object.keys(sonuc).length > 0 ? sonuc : null;
}

/** Kayıtlı `takip:turler` değeri → göstergeler; bozuksa `null`. */
function turDurumuCoz(deger: unknown): TurDurumlari | null {
  if (deger === null || typeof deger !== "object") return null;
  const t = (deger as { turler?: unknown }).turler;
  if (t === null || typeof t !== "object" || Array.isArray(t)) return null;
  const sonuc: TurDurumlari = {};
  for (const [kod, b] of Object.entries(t)) {
    if (!TUR_KODU_KALIBI.test(kod) || b === null || typeof b !== "object") continue;
    const { count, tarih } = b as { count?: unknown; tarih?: unknown };
    sonuc[kod] = { count: typeof count === "number" ? count : null, tarih: typeof tarih === "string" ? tarih : null };
  }
  return sonuc;
}

// --- aday ve hata durumu ---------------------------------------------------------------------------------------

type Grup = MevzuatHedefTuru;
/**
 * `ad`: adla aranan belge. `r` yoksa kalemin KENDİSİ (o gün yayımlanan belge); `r: "temel"` değiştirilen (eski) belge. `no`: başlığın söylediği numara (kendisi: kalemin kendi numarası; temel: değiştirilen
 * kanunun numarası); adla bulunan künye bu numarayı taşımalıdır. `kalem`: kanun adından anlaşılmazsa numarasının okunacağı kalem. `yeniden`: değiştirilen kanunun okunan metni değişikliği taşımıyordu; bu günden önce yeniden bakılmaz.
 * `bedesten`: mevzuat.gov.tr metni vermedi, Bedesten'e o gece pay kalmadı; sıradaki bakış doğrudan Bedesten'e gider. `yenilendi`: kararnamenin değiştirdiği belgenin metni önceki bir bakışta arşive yazıldı ama
 * değişikliğin notunu taşımıyordu.
 */
type AdHedefi = { t: "ad"; ad: string; r?: "temel"; no?: string; kalem?: RGKalemi; yeniden?: string; yenilendi?: true; bedesten?: true };
type NoHedefi = { t: "no"; no: string; g?: Atif["grup"]; yeniden?: string; yenilendi?: true };
type Hedef = AdHedefi | NoHedefi | { t: "metin"; kalem: RGKalemi };
/** Kalemin DEĞİŞTİRDİĞİ belge mi (kendisi değil)? */
const degistirilenMi = (h: Hedef): h is AdHedefi | NoHedefi => h.t === "no" || (h.t === "ad" && h.r === "temel");
type Aday = {
  /** RG kalem kimliği (örn. `rg:20261220-3`). */
  id: string;
  gun: string;
  grup: Grup;
  /** `bekliyor`: türü henüz değişmedi (kapı kapalı); `hazir`: aranabilir. */
  durum: "bekliyor" | "hazir";
  /** Aranacak Bedesten tür kodları: kapı açılırken DEĞİŞEN kodlar (geri doldurmada grubun hepsi). */
  turler: string[];
  /** Sıradaki hedefler (ilki bir sonraki). */
  hedefler: Hedef[];
  /** Belge bulunamayan (yeniden denenecek) hedefler. */
  tekrar: Hedef[];
  /** Herhangi bir hedefte belge bulundu/çözüldü mü. */
  bulundu: boolean;
  /** Belgesi bulunamayan hedeflerin kaç gece denendiği. */
  bul: number;
  /** Kalemin kendisi kanunsa numarası (başlıktan ya da kalem metninden): değiştirdiği kanunun metninde aranır. */
  kanun_no?: string;
  /** Kalemin kendisi KHK ya da CBK ise numarası; `kanun_no`dan ayrıdır, okuyanlar onu kanun numarası sayar. */
  kararname_no?: string;
  /** Kendi metni (Resmî Gazete'deki ya da kaynaktaki) bütünüyle okundu ve ayrıştırıldı, hedef çıkmasa da; metin istenmediyse, okunamadıysa ya da sayfaları resimse yoktur. `mevzuat_takip` ile `mevzuat_ara` okur. */
  okundu?: true;
  /** Kanunun okunmuş metninden hedef yapılmış atıflar (`<grup>:<no>`, `sonMaddeler`): öbür metin okununca yeniden hedef olmazlar. */
  taranan?: string[];
  /** İşlenip kuyruktan çıkmış değiştirilen belgeler (`taranan` gibi): sonradan okunan metin onları yeniden hedef yapmaz. `taranan` değildir: onu dolu gören kanunun metnini okunmuş sayar. */
  islenen?: string[];
  /** Resmî Gazete metninin bazı sayfaları resimdi: okunabilen sayfaların hedef yaptığı atıflar (`taranan` gibi). Kanunun kendisi kaynakta bütün metniyle bulununca öbürleri ondan çıkarılır (`kismiyiTamamla`) ve silinir. */
  kismi?: string[];
  /** Resmî Gazete metni istendi ama okunamadı: ilk gecesi; `kaynak`: son denemede yanıt gelmedi (yoksa içeriği okunamadı). Metin okununca silinir. `mevzuat_ara` uyarısını bir süre sonra nota indirir. */
  okunamadi?: { ilk: string; kaynak?: true };
};

/**
 * Okunacak gün ya da (`sayi`) mükerrer sayı. `eksik`: sayfa okundu, kalemleri işlendi ama fihristindeki bu kadar bağlantı tanınmadı; `bilinen`: orada aday olmuş kalemler ve günün mükerrer sayıları (`M<n>`),
 * sonraki okumada yeniden işlenmezler; `okuma`: kaç ayrı gece eksik okunduğu.
 */
type BekleyenSayfa = { gun: string; sayi?: number; eksik?: number; bilinen?: string[]; okuma?: GeceSayaci };
type GeceSayaci = { n: number; gece: string };
type Hatalar = {
  /** Aday kimliği (ya da `gun:<gün>`, bekleyen gün 404 veriyorsa `yok:<gün>`, `mukerrer:<gün>/M<n>`; tazelenemeyen belgede `tazele:<belge kimliği>`; kaynak hatası veren sayfada `kaynak:<gün>`, `kaynak:<gün>/M<n>`, `kaynak:<kalem kimliği>`; içeriği okunamayan kalem metninde `metin:<kalem kimliği>`) → hata aldığı AYRI gece sayısı. */
  sayac: Record<string, GeceSayaci>;
  atlanan: string[];
  /** Yenilenemeyen kalemler. `kendi`: yalnız yayımlanan kanunun kendisi bulunamadı; bulununca kayıt silinir. `metin`: Resmî Gazete metninin içeriği okunamadı (haftada bir yeniden isteniyor) ya da bazı sayfaları resimdi (değiştirdiklerinin hepsi görülmedi, kalem kapansa da kayıt kalır); bütünüyle okununca silinir. */
  bulunamayan: { id: string; gun: string; kendi?: true; metin?: true }[];
  /** Kuyruk dolduğu için (en düşük öncelikli olarak) kuyruktan çıkarılan ya da hiç girmeyen adayların RG kalem kimlikleri. */
  kesilen: string[];
  /** Fihristi `OGE_HATA_ESIGI` gece üst üste 404 dönen, bu yüzden atlanan günler. */
  gunler_yok: string[];
  /**
   * Fihristi okunamayan ya da eksik okunan günler ve daha okunmamış mükerrer sayılar; sıradan denenir. Hiç okunmamış sayfa düşürülmez: onlar `HATA_LISTESI_AZAMI`ye varınca imleç ilerlemez. Eksik okunan sayfa o
   * tavana sayılmaz; kendileri o sayıyı aşınca en eskisi `eksik_ozet`e geçer.
   */
  gunler_okunamadi: BekleyenSayfa[];
  /** Listeden çıkıp yalnız sayıyla anılan eksik sayfalar: kaç sayfa, en eski ve en yeni günü. */
  eksik_ozet?: { sayfa: number; ilk: string; son: string };
  /** Fihristi `OGE_HATA_ESIGI` gece okunamayan, bu yüzden atlanan mükerrer sayılar. */
  mukerrer_yok: { gun: string; sayi: number }[];
  /** Kalemin andığı ama değiştirdiği anlaşılmadığından, `DEGISTIRILEN_AZAMI`yi aştığından, kaynakta bulunamadığından ya da kaynak hatasından yenilenmeyen kanunların numaraları. */
  disarida: { id: string; gun: string; nolar: string[] }[];
  /** Son bakışta da değişikliği taşımayan belgeler. `sha`: o gün okunan metnin özeti; arşivdeki metin değişince kayıt eskir. `g`: numara kanunun değil bu türündür (kurum yönetmeliğinin numarası kanununkiyle aynı olabilir). */
  islenmeyen: { id: string; gun: string; no: string; sha: string; g?: Exclude<Grup, "kanun"> }[];
  /**
   * KHK ya da kararnamenin değiştirdiği, metni yayımdan sonra yenilenmiş ama son bakışta da değişikliğin notunu taşımayan belgeler: değişikliğin metne işlenip işlenmediği anlaşılamadı. `degistiren`: o KHK ya da
   * kararnamenin numarası, biliniyorsa; `acilis`: kaydın açıldığı gece (`mevzuat_ara` uyarısını ona göre nota indirir); `sha` ve `g` `islenmeyen`deki gibi.
   */
  anlasilamayan: { id: string; gun: string; acilis?: string; no: string; sha: string; g?: "khk" | "cbk"; degistiren?: string }[];
  /** Son bakışta güncel metni mevzuat.gov.tr'den okunamayan yönetmelik ve tebliğler: değişikliğin işlenip işlenmediği bilinmiyor. */
  bakilamayan: { id: string; gun: string; no: string; g: "yonetmelik" | "teblig" }[];
  /** Metni istek payı yetmediği için istenemeyen, engel ya da kaynak hatası yüzünden ya da içeriği bozuk olduğu için okunamayan kanun, KHK ve CBK kalemleri (Aşama C). */
  metin_bekler: RGKalemi[];
  /** `metin_bekler` taşınca düşen, Resmî Gazete metni arşive girmemiş kalemlerin kimlikleri. Değiştirdikleri buna bağlı değildir: aday kuyruktaysa metni o arar, kuyruktan düşenin kaydı `atlanan` ya da `kesilen`dedir. */
  metin_birakilan: string[];
};

const bosHatalar = (): Hatalar => ({ sayac: {}, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [], gunler_okunamadi: [], mukerrer_yok: [], disarida: [], islenmeyen: [], anlasilamayan: [], bakilamayan: [], metin_bekler: [], metin_birakilan: [] });

function hedefCoz(x: unknown): Hedef | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const yeniden = { ...(gunGecerli(o.yeniden) ? { yeniden: o.yeniden } : {}), ...(o.yenilendi === true ? { yenilendi: true as const } : {}) };
  const kalem = RGKalemi.safeParse(o.kalem).data;
  if (o.t === "ad" && typeof o.ad === "string" && o.ad !== "" && o.ad.length <= 600) {
    return { t: "ad", ad: o.ad, ...(o.r === "temel" ? { r: "temel" as const } : {}), ...(typeof o.no === "string" && /^[0-9]{1,9}$/.test(o.no) ? { no: o.no } : {}), ...(kalem === undefined ? {} : { kalem }), ...yeniden, ...(o.bedesten === true ? { bedesten: true as const } : {}) };
  }
  if (o.t === "no" && typeof o.no === "string" && /^[0-9]{1,9}$/.test(o.no)) return { t: "no", no: o.no, ...(o.g === "khk" || o.g === "cbk" ? { g: o.g } : {}), ...yeniden };
  return o.t === "metin" && kalem !== undefined ? { t: "metin", kalem } : null;
}

function adayCoz(x: unknown): Aday | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || o.id === "" || o.id.length > 100 || !gunGecerli(o.gun)) return null;
  if (typeof o.grup !== "string" || !GRUP_SIRASI.includes(o.grup as Grup)) return null;
  if (o.durum !== "bekliyor" && o.durum !== "hazir") return null;
  const grup = o.grup as Grup;
  const coz = (a: unknown): Hedef[] => (Array.isArray(a) ? a.map(hedefCoz).filter((h): h is Hedef => h !== null) : []);
  const [hedefler, tekrar] = [coz(o.hedefler), coz(o.tekrar)];
  // Eski kuralla kurulmuş kayıt, kalemin başlığından düzeltilir: kanunun numarası addan ayrılır, değiştirilen belgenin adı yeniden kurulur (eskiden «… Hakkında Yönetmelikte» «… Hakkında Yönetmeliği» oluyordu).
  let kanunNo = typeof o.kanun_no === "string" && /^\d{3,5}$/.test(o.kanun_no) ? o.kanun_no : undefined;
  for (const h of [...hedefler, ...tekrar]) {
    if (h.t === "no" || (h.t === "ad" && h.r === "temel")) continue;
    const { ad, nolar } = kendiAdi(h.t === "ad" ? h.ad : h.kalem.baslik, grup);
    const no = (h.t === "ad" ? h.no : undefined) ?? tekNo(nolar);
    if (grup === "kanun") kanunNo ??= no;
    if (h.t !== "ad") continue;
    h.ad = ad;
    if (no !== undefined) h.no = no;
    const temel = temelCoz(ad);
    if (temel !== null) for (const t of [...hedefler, ...tekrar]) if (t.t === "ad" && t.r === "temel") t.ad = temel.ad;
  }
  const bul = typeof o.bul === "number" && Number.isSafeInteger(o.bul) && o.bul >= 0 ? o.bul : 0;
  const okunamadi = Object(o.okunamadi) as Record<string, unknown>;
  const turler = Array.isArray(o.turler) ? o.turler.filter((t): t is string => typeof t === "string" && TUR_KODU_KALIBI.test(t)) : [];
  return { id: o.id, gun: o.gun, grup, durum: o.durum, turler: turler.length > 0 ? turler : [...HEDEF_TUR_KODLARI[grup]], hedefler, tekrar, bulundu: o.bulundu === true, bul, ...(kanunNo === undefined ? {} : { kanun_no: kanunNo }), ...(o.okundu === true ? { okundu: true as const } : {}), ...(typeof o.kararname_no === "string" && /^\d{1,3}$/.test(o.kararname_no) ? { kararname_no: o.kararname_no } : {}), ...(Array.isArray(o.taranan) ? { taranan: o.taranan.filter((a): a is string => typeof a === "string") } : {}), ...(Array.isArray(o.islenen) ? { islenen: o.islenen.filter((a): a is string => typeof a === "string") } : {}), ...(Array.isArray(o.kismi) ? { kismi: o.kismi.filter((a): a is string => typeof a === "string") } : {}), ...(gunGecerli(okunamadi.ilk) ? { okunamadi: { ilk: okunamadi.ilk, ...(okunamadi.kaynak === true ? { kaynak: true as const } : {}) } } : {}) };
}

const sayiMi = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 1;

function hatalarCoz(x: unknown): Hatalar | null {
  if (x === null || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const metinMi = (v: unknown): v is string => typeof v === "string";
  const metinler = (v: unknown): string[] => (Array.isArray(v) ? v.filter(metinMi) : []);
  const son = <T>(liste: T[]): T[] => liste.slice(-HATA_LISTESI_AZAMI);
  /** Tanınmayan kayıt atılır. */
  const kayitlar = <T>(v: unknown, coz: (k: Record<string, unknown>) => T | null): T[] => (Array.isArray(v) ? v.flatMap((k) => coz(Object(k) as Record<string, unknown>) ?? []) : []);
  const sayacCoz = (v: unknown): GeceSayaci | null => {
    const { n, gece } = Object(v) as Record<string, unknown>;
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && gunGecerli(gece) ? { n, gece } : null;
  };
  const sayac: Hatalar["sayac"] = {};
  for (const [id, v] of Object.entries(Object(o.sayac) as Record<string, unknown>)) {
    const s = sayacCoz(v);
    if (s !== null) sayac[id] = s;
  }
  const ozet = Object(o.eksik_ozet) as Record<string, unknown>;
  return {
    sayac,
    atlanan: son(metinler(o.atlanan)),
    bulunamayan: son(kayitlar(o.bulunamayan, ({ id, gun, kendi, metin }) => (metinMi(id) && gunGecerli(gun) ? { id, gun, ...(kendi === true ? { kendi } : {}), ...(metin === true ? { metin } : {}) } : null))),
    kesilen: son(metinler(o.kesilen)),
    gunler_yok: son(metinler(o.gunler_yok).filter(gunGecerli)),
    gunler_okunamadi: kayitlar(o.gunler_okunamadi, ({ gun, sayi, eksik, bilinen, okuma }) => (gunGecerli(gun) ? { gun, ...(sayiMi(sayi) ? { sayi } : {}), ...(sayiMi(eksik) ? { eksik, bilinen: metinler(bilinen), okuma: sayacCoz(okuma) ?? { n: 0, gece: gun } } : {}) } : null)),
    ...(sayiMi(ozet.sayfa) && gunGecerli(ozet.ilk) && gunGecerli(ozet.son) ? { eksik_ozet: { sayfa: ozet.sayfa, ilk: ozet.ilk, son: ozet.son } } : {}),
    mukerrer_yok: son(kayitlar(o.mukerrer_yok, ({ gun, sayi }) => (gunGecerli(gun) && sayiMi(sayi) ? { gun, sayi } : null))),
    disarida: son(kayitlar(o.disarida, ({ id, gun, nolar }) => (metinMi(id) && gunGecerli(gun) && Array.isArray(nolar) ? { id, gun, nolar: metinler(nolar) } : null))),
    islenmeyen: son(kayitlar(o.islenmeyen, ({ id, gun, no, sha, g }) => (metinMi(id) && gunGecerli(gun) && metinMi(no) && metinMi(sha) ? { id, gun, no, sha, ...(g === "khk" || g === "cbk" || g === "yonetmelik" || g === "teblig" ? { g } : {}) } : null))),
    anlasilamayan: son(kayitlar(o.anlasilamayan, ({ id, gun, acilis, no, sha, g, degistiren }) => (metinMi(id) && gunGecerli(gun) && metinMi(no) && metinMi(sha) ? { id, gun, ...(gunGecerli(acilis) ? { acilis } : {}), no, sha, ...(g === "khk" || g === "cbk" ? { g } : {}), ...(metinMi(degistiren) ? { degistiren } : {}) } : null))),
    bakilamayan: son(kayitlar(o.bakilamayan, ({ id, gun, no, g }) => (metinMi(id) && gunGecerli(gun) && metinMi(no) && (g === "yonetmelik" || g === "teblig") ? { id, gun, no, g } : null))),
    metin_bekler: kayitlar(o.metin_bekler, (k) => RGKalemi.safeParse(k).data ?? null),
    metin_birakilan: son(metinler(o.metin_birakilan)),
  };
}

/** `takip:son_ozet.eski_gunler`; tanınmayan kayıt atılır. */
const eskiGunCoz = (v: unknown): BekleyenSayfa[] =>
  (Array.isArray(v) ? v : []).flatMap((k) => {
    const { gun, sayi, bilinen } = Object(k) as Record<string, unknown>;
    return gunGecerli(gun) ? [{ gun, ...(sayiMi(sayi) ? { sayi } : {}), bilinen: (Array.isArray(bilinen) ? bilinen : []).filter((b): b is string => typeof b === "string") }] : [];
  });

// --- çalışma durumu --------------------------------------------------------------------------------------------

/** Bu gece okunmuş belge: numarası, metni, metnin tam olup olmadığı (`belgeTamligi`), özeti, metinde yazan değiştiren kanunlar (`islenmisNolar`), arşivdeki metnin değişip değişmediği (`yazildi`: değişti ya da belge arşive yeni girdi) ve mevzuat.gov.tr'deki metnine bakılıp bakılamadığı. */
type Okuma = { no: string; metin: string; tam: boolean; sha: string; nolar: Set<string>; guncellendi: boolean; yazildi: boolean; govBakildi: boolean };

type TurAsamasi = { durum: "alinmadi" } | { durum: "kapali" } | { durum: "hazir"; simdiki: TurDurumlari; degisen: ReadonlySet<string> };

type Calisma = {
  env: Env;
  ab: ArsivBaglami;
  ctx: FederasyonBaglami;
  simdi: Date;
  /** Bu andan sonra istek atılmaz (ms). */
  bitis: number;
  /** İstanbul takvimi: bugün ve dün (son okunan gün). */
  bugun: string;
  dun: string;
  sinirlar: { gunKalem: number; calismaKalem: number; bekleyen: number };
  istek: number;
  /** `istek`in Resmî Gazete payı (`TAKIP_RG_AZAMI`). */
  rgIstek: number;
  /** Bu gece bir yeni günün fihristi okunamadı (404 dışında) ya da kaynak sorunu çıktı: Resmî Gazete'ye bu gece yeni istek gitmez. */
  rgDurdu: boolean;
  /** Bu gece kaynak hatasıyla düşen Resmî Gazete sayfaları (`sayfaDustu`). */
  rgDusen: number;
  /** `istek`in mevzuat.gov.tr payı (`GOV_METIN_AZAMI`). */
  govIstek: number;
  /** mevzuat.gov.tr'ye bu gece istek gitmez: kaynak aktif değil, site bizi durdurdu ya da ortak kova engellendi. */
  govDurdu: boolean;
  /** İşlenen aday kanunken yönetmelik ve tebliğe ayrılan istek (`IKINCIL_PAYI`), yoksa 0. */
  ayrilan: number;
  guncellenen: number;
  /** Aday olmadan, yalnız uzun süredir okunmadığı için yeniden okunan yönetmelik ve tebliğ sayısı. */
  tazelenen: number;
  /** Uyarı adı → bu çalıştırmadaki sayısı (ekleme sırası korunur). */
  uyarilar: Map<string, number>;
  /** Yazılan `is_durumu` satırı (çalıştırma sonunda `kotaEkle`). */
  durumYazimi: number;
  /** Bu çalıştırmada sıcağa yazılan RG kalemi (yumuşak tavan). */
  rgYazilan: number;
  /** Kayıtlı tür göstergeleri (baz). `null`: yok ya da bozuk. */
  baz: TurDurumlari | null;
  tur: TurAsamasi;
  /** Bu çalıştırmada yanıt veren (başarılı ya da içerik düzeyinde) kaynaklar: kesintiyi öğe hatasından ayırır. */
  yanitli: Set<string>;
  /** Kaynak henüz yanıt vermemişken sorun çıkaran adaylar: kaynak SONRA yanıt verirse suçlanır (sayaç artar), vermezse suçlanmaz. */
  supheliler: { aday: Aday; hedef: Hedef; kaynak: string }[];
  bekleyen: Aday[];
  /** Bu gece sonuçlanıp kuyruktan çıkan adaylar: Aşama C'de okunan metin yeni hedef getirebilir. */
  kapanan: Map<string, Aday>;
  bekleyenDegisti: boolean;
  hatalar: Hatalar;
  hatalarDegisti: boolean;
  /** Eski kurallarla işlenmiş, yeniden okunacak sayfalar (`bilinen`: metni bu arada yeni kurallarla okunan kanunlar). `null`: liste kurulamadı, ertesi gece denenir. */
  eskiGunler: BekleyenSayfa[] | null;
  /** `eskiGunler`in özete yazılacak hâli: kuyruk kalıcı olmadan gün kapanmış sayılmaz. */
  eskiKalici: BekleyenSayfa[] | null;
  /** Arşivdeki yönetmelik ve tebliğlerin adları okunamadı: hangisinin arşivde olduğu bilinmiyor, bu gece hiçbiri ne kapanır ne kaynağa sorulur. */
  ikincilBekler: boolean;
  /** Takibe alınmış kanunların numaraları (`mevzuat_takip`); liste okunamadıysa boş. */
  takipteki: ReadonlySet<string>;
  /** Bu çalıştırmada zaten okunan belgeler, Bedesten künye kimliğiyle (aynı belge iki kez okunmaz). */
  okunan: Map<string, Okuma>;
  /** Bu çalıştırmada çözülen hedef anahtarı → belge bulundu mu; bulunup okunduysa okuması (iki kanun aynı gece aynı kanunu değiştirebilir, her biri metinde kendi numarasını arar). */
  hedefSonucu: Map<string, boolean | Okuma | "belirsiz">;
  /** `kalem_getir` ile okunan RG kalem kimlikleri (Aşama C aynısını yeniden okumaz). */
  kalemOkunan: Set<string>;
  /** Bu gece okunan günlerin kanun, KHK ve CBK kalemleri (Aşama C): önce imlecin günleri, en yenisi başta. */
  geceninKanunlari: RGKalemi[];
  /** Aşama C'nin bu gece daha istemediği kalemler; `null`: sıra kurulmadı. */
  metinSirasi: RGKalemi[] | null;
  gunIlk: string | null;
  gunSon: string | null;
  /** `son_gun` `dün`e ulaştı mı. */
  yetisildi: boolean;
};

const sureBitti = (c: Calisma): boolean => c.ab.saat().getTime() >= c.bitis;
const kalan = (c: Calisma): number => (sureBitti(c) ? 0 : TAKIP_ISTEK_AZAMI - c.ayrilan - c.istek);
/** Resmî Gazete'ye bu gece kaç istek daha gidebilir. Fihrist hatasından sonra 0: site bizi durdurmuş olabilir. */
const rgKalan = (c: Calisma): number => (c.rgDurdu || c.rgDusen >= RG_DUSEN_AZAMI ? 0 : Math.min(kalan(c), TAKIP_RG_AZAMI - c.rgIstek));

/** mevzuat.gov.tr'ye bu gece kaç istek daha gidebilir. */
const govKalan = (c: Calisma): number => (c.govDurdu ? 0 : Math.min(kalan(c), GOV_METIN_AZAMI - c.govIstek));

function uyar(c: Calisma, uyari: string, adet = 1): void {
  c.uyarilar.set(uyari, (c.uyarilar.get(uyari) ?? 0) + adet);
}

/** Günlük hiçbir koşulda çalışmayı bozmaz (saat dikişi bozulsa bile). */
function yaz(c: Calisma, olay: string, alanlar: Record<string, string | number | boolean | null> = {}): void {
  try {
    gunluk(c.ab, olay, alanlar);
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

type Cevap = { tamam: true; veri: unknown } | { tamam: false; sebep: string; ayrinti: string | null };

/** Tek bekçi çağrısı. Çağrı SAYILIR (başarısız olsa da). İstisna fırlatmaz. */
async function cagir(c: Calisma, kaynak: string, islem: string, govde: Record<string, unknown>): Promise<Cevap> {
  c.istek++;
  if (kaynak === "resmi_gazete") c.rgIstek++;
  if (kaynak === GOV) c.govIstek++;
  const kova = c.ctx.manifestler.kaynaklar[kaynak]!.kova;
  let anahtar: string;
  try {
    anahtar = await cagriAnahtari(kaynak, islem, govde);
  } catch {
    return { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: null };
  }
  const sonuc = await butceyle<CagriSonucu>({}, () => bekciCagir(c.ctx, kova, { kaynak, islem, govde, anahtar }), ISTEK_SURE_AZAMI_MS, () => ({ tamam: false, sebep: "zaman_asimi" }));
  if (sonuc.tamam || ICERIK_SEBEPLERI.has(sonuc.sebep)) c.yanitli.add(kaynak);
  else if (ORTAK_ENGEL.test(sonuc.sebep) && (kaynak === GOV || kaynak === "resmi_gazete")) {
    c.govDurdu = true;
    c.rgDurdu ||= kaynak === GOV; // Resmî Gazete'nin kendi engelini `sayfaDustu` ve imleç yönetir
  }
  return sonuc.tamam ? { tamam: true, veri: sonuc.veri } : { tamam: false, sebep: sonuc.sebep, ayrinti: sonuc.ayrinti ?? null };
}

/** Kaynak sorunu uyarısı (yalnız sebep adı; ayrıntı yazılmaz). */
function kaynakSorunu(c: Calisma, sebep: string): void {
  uyar(c, `takip_istek_hatasi:${sebep}`);
}

// --- durum satırları -------------------------------------------------------------------------------------------

async function durumOku(c: Calisma, ad: string): Promise<unknown> {
  const satir = await c.ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ad).first<{ deger_json: string }>();
  if (satir === null) return undefined;
  try {
    return JSON.parse(satir.deger_json) as unknown;
  } catch {
    return null; // bozuk JSON
  }
}

async function durumYaz(c: Calisma, ad: string, deger: unknown): Promise<void> {
  await c.ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(ad, JSON.stringify(deger), istanbulZamani(c.simdi))
    .run();
  c.durumYazimi++;
}

async function bekleyenYaz(c: Calisma): Promise<void> {
  if (!c.bekleyenDegisti) return;
  await durumYaz(c, TAKIP_BEKLEYEN_ADI, { liste: c.bekleyen });
  c.bekleyenDegisti = false;
}

async function hatalarYaz(c: Calisma): Promise<void> {
  if (!c.hatalarDegisti) return;
  await durumYaz(c, TAKIP_HATALAR_ADI, c.hatalar);
  c.hatalarDegisti = false;
}

/** Sınırlı listeye ekler (en eski düşer). */
function sinirliEkle<T>(liste: T[], oge: T): void {
  liste.push(oge);
  if (liste.length > HATA_LISTESI_AZAMI) liste.splice(0, liste.length - HATA_LISTESI_AZAMI);
}

/** Değişen belgenin bulunamadığını KALICI kaydeder (RG kalem kimliğiyle). `neden` (`Hatalar.bulunamayan`) verilmezse kaydı kaldıracak bir olay yoktur. Duran kayıtta ağır basan kalır: nedensiz, metin, kendi. */
function bulunamayanEkle(c: Calisma, id: string, gun: string, neden?: "kendi" | "metin"): void {
  const onceki = c.hatalar.bulunamayan.find((b) => b.id === id);
  if (onceki !== undefined) {
    if (neden === "kendi" || !(onceki.kendi === true || (onceki.metin === true && neden === undefined))) return;
    delete onceki.kendi;
    delete onceki.metin;
    if (neden === "metin") onceki.metin = true;
    c.hatalarDegisti = true;
    return;
  }
  sinirliEkle(c.hatalar.bulunamayan, { id, gun, ...(neden === undefined ? {} : { [neden]: true as const }) });
  c.hatalarDegisti = true;
  uyar(c, "takip_degisen_belge_bulunamadi");
  yaz(c, "takip_degisen_belge_bulunamadi", { kimlik: id, gun });
}

// --- RG fihristi -----------------------------------------------------------------------------------------------

type FihristSonucu = { durum: "tamam"; ogeler: RGKalemi[]; mukerrerler: number[]; eksik: number } | { durum: "yalniz_mukerrer"; mukerrerler: number[] } | { durum: "yok" } | { durum: "okunamadi" } | { durum: "dur"; sebep: string };

const MUKERRER_UYARI_ONEKI = "mukerrer_sayi_var:";
const YALNIZ_MUKERRER_ONEKI = "yalniz_mukerrer_fihristi:";

/** Bekleyen günün üst üste 404 verdiği geceler. */
const yokAnahtari = (gun: string): string => `yok:${gun}`;
const sayfaAnahtari = (gun: string, sayi: number | null = null): string => `kaynak:${gun}${sayi === null ? "" : `/M${sayi}`}`;

/**
 * Resmî Gazete'nin bir sayfası kaynak hatasıyla düştü. Site bu gece başka bir sayfaya yanıt verdiyse (`true`) sorun sayfadadır: `anahtar` bu gece için bir kez sayılır, tek sayfa hatasıysa öbür sayfalar istenmeye
 * devam eder. Yanıt vermediyse genel kesinti olabilir: kimse sayılmaz, o gece başka istek gitmez.
 */
function sayfaDustu(c: Calisma, anahtar: string | null, sebep: string): boolean {
  kaynakSorunu(c, sebep);
  const sayfada = c.yanitli.has("resmi_gazete");
  c.rgDurdu = false;
  c.rgDusen += sayfada && SAYFA_HATASI.test(sebep) ? 1 : RG_DUSEN_AZAMI;
  if (sayfada && anahtar !== null) sayaciArtir(c, anahtar);
  return sayfada;
}

/** Sayfa bu gece istenmez mi: bu gece zaten sayıldı ya da `esik` ayrı gece sayıldığından haftada bir denenir. */
const sayfaBekler = (c: Calisma, s: GeceSayaci | undefined, esik = SAYFA_HATA_ESIGI): boolean => s !== undefined && gunFarki(s.gece, c.bugun) < (s.n < esik ? 1 : SAYFA_HATA_ARALIGI);

/** Sayfa eksik okunduysa bekleyen listesine yazılacak kayıt. `onceki`: aynı sayfanın bekleyen kaydı. */
function eksikKaydi(c: Calisma, sayfa: { gun: string; sayi?: number }, eksik: number, ogeler: readonly RGKalemi[], mukerrerler: readonly number[], onceki?: BekleyenSayfa): BekleyenSayfa[] {
  if (eksik === 0) return [];
  const adaylar = ogeler.filter((k) => kalemMi(k) && mevzuatGrubu(k.baslik) !== null).map((k) => k.kimlik);
  return [{ ...sayfa, eksik, bilinen: [...new Set([...(onceki?.bilinen ?? []), ...adaylar, ...mukerrerler.map((n) => `M${n}`)])], okuma: { n: (onceki?.okuma?.n ?? 0) + 1, gece: c.bugun } }];
}

/** Hiç okunmamış sayfalar listeyi doldurdu mu (`haric`: şimdi okunan sayfa, `eklenen`: yeni gelecekler). Eksik okunan sayfa sayılmaz: tanınmayan bağlantı yanlış alarmsa her gün bir kayıt açılır, takip durmamalıdır. */
const bekleyenDolu = (c: Calisma, eklenen: number, haric?: BekleyenSayfa): boolean =>
  eklenen > 0 && c.hatalar.gunler_okunamadi.filter((x) => x.eksik === undefined && x !== haric).length + eklenen > HATA_LISTESI_AZAMI;

/** Sayfaları bekleyen listesinin sonuna yazar (aynı sayfanın önceki kaydının yerine). */
function bekleyeneYaz(c: Calisma, sayfalar: readonly BekleyenSayfa[]): void {
  for (const s of sayfalar) {
    c.hatalar.gunler_okunamadi = [...c.hatalar.gunler_okunamadi.filter((x) => x.gun !== s.gun || x.sayi !== s.sayi), s];
    c.hatalarDegisti = true;
    uyar(c, s.eksik === undefined ? "takip_mukerrer_bekliyor" : "takip_fihrist_eksik");
  }
  const eksikler = c.hatalar.gunler_okunamadi.filter((x) => x.eksik !== undefined).sort((x, y) => (x.gun < y.gun ? -1 : x.gun > y.gun ? 1 : (x.sayi ?? 0) - (y.sayi ?? 0)));
  for (const cikan of eksikler.slice(0, Math.max(0, eksikler.length - HATA_LISTESI_AZAMI))) {
    c.hatalar.gunler_okunamadi = c.hatalar.gunler_okunamadi.filter((x) => x !== cikan);
    const { sayfa, ilk, son } = c.hatalar.eksik_ozet ?? { sayfa: 0, ilk: cikan.gun, son: cikan.gun };
    c.hatalar.eksik_ozet = { sayfa: sayfa + 1, ilk: cikan.gun < ilk ? cikan.gun : ilk, son: cikan.gun > son ? cikan.gun : son };
    uyar(c, "takip_eksik_ozetlendi");
    yaz(c, "takip_eksik_ozetlendi", { gun: cikan.gun, mukerrer: cikan.sayi ?? null, baglanti: cikan.eksik! });
  }
}

const sayiListesi = (metin: string): number[] => metin.split(",").map(Number).filter(sayiMi);

async function fihristOku(c: Calisma, gun: string, mukerrer: number | null): Promise<FihristSonucu> {
  const r = await cagir(c, "resmi_gazete", "fihrist", mukerrer === null ? { gun } : { gun, mukerrer });
  if (r.tamam || ICERIK_SEBEPLERI.has(r.sebep)) sayaciSil(c, sayfaAnahtari(gun, mukerrer)); // sayfa yanıt veriyor
  if (!r.tamam) {
    await rgDizinine(c, gun, mukerrer, { kaynak: "resmi_gazete", tamam: false, sebep: r.sebep as Sebep, ...(r.ayrinti === null ? {} : { ayrinti: r.ayrinti }) });
    if (mukerrer === null && r.sebep === "ayristirma" && r.ayrinti?.startsWith(YALNIZ_MUKERRER_ONEKI) === true) {
      return { durum: "yalniz_mukerrer", mukerrerler: sayiListesi(r.ayrinti.slice(YALNIZ_MUKERRER_ONEKI.length)) };
    }
    if (r.sebep === "http_404") return { durum: "yok" };
    c.rgDurdu = true;
    if (ICERIK_SEBEPLERI.has(r.sebep)) return { durum: "okunamadi" };
    return { durum: "dur", sebep: r.sebep };
  }
  const arama = AramaSonucu.safeParse(r.veri);
  if (!arama.success) {
    c.rgDurdu = true;
    return { durum: "okunamadi" };
  }
  const { toplam, uyarilar, okunamayan_satir } = arama.data;
  await rgDizinine(c, gun, mukerrer, { kaynak: "resmi_gazete", tamam: true, ogeler: arama.data.ogeler, toplam, uyarilar, ...(okunamayan_satir === undefined ? {} : { okunamayan_satir }) });
  const ogeler = arama.data.ogeler.filter((o): o is RGKalemi => o.tip === "rg");
  if (arama.data.uyarilar.includes("sonuc_tavani_kesildi")) uyar(c, "takip_sonuc_tavani_kesildi");
  const mukerrerler = arama.data.uyarilar.filter((u) => u.startsWith(MUKERRER_UYARI_ONEKI)).flatMap((u) => sayiListesi(u.slice(MUKERRER_UYARI_ONEKI.length)));
  return { durum: "tamam", ogeler, mukerrerler, eksik: arama.data.okunamayan_satir ?? 0 };
}

/** Okunan sayfa yönetmelik ve tebliğ dizinine de yazılır (`rg-dizini.ts`). Dizinin hatası takibi bozmaz: gün orada bakılmamış kalır. */
async function rgDizinine(c: Calisma, gun: string, mukerrer: number | null, parca: KaynakSonucu): Promise<void> {
  try {
    await rgSayfasiYaz(c.ab.env.ARSIV_SICAK, gun, mukerrer, parca, c.simdi);
  } catch {
    uyar(c, "takip_rg_dizini_yazilamadi");
  }
}

/** `sira = 0` günün bütün PDF'idir, kalem değildir. */
const kalemMi = (k: RGKalemi): boolean => k.sira > 0;

/** Fihrist kalemlerini (günün PDF'i hariç; PDF yayımlanan kurul ve yargı kararları dahil) başlık düzeyinde sıcağa yazar. `false`: çalıştırma durmalı (kota). */
async function kalemleriYaz(c: Calisma, gun: string, ogeler: readonly RGKalemi[]): Promise<boolean> {
  const yazilacak = ogeler.filter(kalemMi);
  if (yazilacak.length > c.sinirlar.gunKalem) uyar(c, `takip_kalem_kesildi:${gun}`);
  for (const k of yazilacak.slice(0, c.sinirlar.gunKalem)) {
    const belge: Belge = { kunye: k, mime: "text/plain", metin: k.baslik, ham_sha256: await sha256Hex(k.baslik), ham_b64: null, uyarilar: [] };
    try {
      const s = await belgeYaz(c.ab, { belge, kaynak: "resmi_gazete", kaynak_kolu: "canli", tamlik: "kismi", alinma_zamani: c.simdi.toISOString(), vektorle: false });
      if (s.durum === "kota") {
        uyar(c, `takip_kota:${s.uyari ?? "bilinmiyor"}`);
        return false;
      }
      c.rgYazilan++;
    } catch (e) {
      if (!(e instanceof RangeError)) throw e; // geçersiz künye/kimlik: bu kalem atlanır; D1 hatası çalıştırmayı durdurur
      uyar(c, "takip_kalem_atlandi");
    }
  }
  return true;
}

/** Kalemin yenilenmeyen kanunlarını kaydeder; kalemin önceki kaydı varsa numaralar birleşir. */
function disaridaEkle(c: Calisma, id: string, gun: string, nolar: readonly string[]): void {
  const onceki = c.hatalar.disarida.find((d) => d.id === id)?.nolar ?? [];
  c.hatalar.disarida = c.hatalar.disarida.filter((d) => d.id !== id);
  sinirliEkle(c.hatalar.disarida, { id, gun, nolar: [...new Set([...onceki, ...nolar])] });
  c.hatalarDegisti = true;
}

/** Yenilenmeyen belgenin kayıttaki adı: kanunun yalın numarası, kararnamenin türüyle numarası (`cbk:1`). */
const disaridaAdi = (a: Atif): string => (a.grup === "kanun" ? a.no : `${a.grup}:${a.no}`);

/** Kaynakta bulunamayan ya da okunamayan değiştirilen belgelerin numaralarını kaydeder: hedef kuyruktan çıkınca `mevzuat_takip` onları ancak buradan bilir. Yönetmelik ve tebliğin numarası kanununkiyle karışır, yazılmaz. */
function yenilenemedi(c: Calisma, aday: Aday, hedefler: readonly Hedef[]): void {
  const nolar = hedefler.flatMap((h) => {
    if (!degistirilenMi(h) || h.no === undefined) return [];
    const grup = h.t === "no" ? (h.g ?? "kanun") : (mevzuatGrubu(h.ad) ?? "kanun");
    return grup === "kanun" || grup === "khk" || grup === "cbk" ? [disaridaAdi({ no: h.no, grup })] : [];
  });
  if (nolar.length > 0) disaridaEkle(c, aday.id, aday.gun, nolar);
}

/**
 * Kalemin andığı belgelerden yenilenecekler: değişenler (en çok `DEGISTIRILEN_AZAMI`), `ATIF_AZAMI`ye varmıyorsa ayırt edilemeyenler; ikisinde de önce takipteki kanunlar, sonra uyum kurallarının dayandıkları, sonra
 * anılma sırası. Seçilmeyen kanunlar `disarida`ya yazılır.
 */
function atifSec(c: Calisma, id: string, gun: string, { degisen, belirsiz, anilan, tursuz }: Ayrilan): Atif[] {
  const dayanilan = dayanilanNolar();
  const oncelik = (a: Atif): number => (a.grup !== "kanun" ? 2 : c.takipteki.has(a.no) ? 0 : dayanilan.includes(a.no) ? 1 : 2);
  const sirala = (l: readonly Atif[]): Atif[] => [...l].sort((a, b) => oncelik(a) - oncelik(b));
  const secilen = sirala(degisen).slice(0, DEGISTIRILEN_AZAMI);
  secilen.push(...sirala(belirsiz).slice(0, Math.max(0, ATIF_AZAMI - secilen.length)));
  const kalan = (l: readonly Atif[]): Atif[] => l.filter((a) => !secilen.includes(a));
  const nolar = [...kalan([...degisen, ...belirsiz]).map(disaridaAdi), ...tursuz, ...kalan(anilan).flatMap((a) => (a.grup === "kanun" ? [a.no] : []))].slice(0, DISARIDA_NO_AZAMI);
  if (nolar.length > 0) disaridaEkle(c, id, gun, nolar);
  return secilen;
}

/** Kararnamenin kendi numarası: «(Kararname Numarası: 191)». Küçük harfli metinde aranır. */
const KARARNAME_NO = /kararname\s+(?:no|numarası)\s*[:.]?\s*(\d{1,3})(?!\d)/u;
const atifHedefi = (a: Atif): NoHedefi => (a.grup === "kanun" ? { t: "no", no: a.no } : { t: "no", no: a.no, g: a.grup });
const hedefAnahtari = (h: NoHedefi): string => `${h.g ?? "kanun"}:${h.no}`;
/** İşlenen değiştirilen belgeyi `islenen`e yazar: başlığın söylediği hedef kuyruktan çıkınca kanunun sonradan okunan metni onu yeniden hedef yapmaz. */
function islendiYaz(aday: Aday, hedef: Hedef): void {
  if (!degistirilenMi(hedef) || hedef.no === undefined) return;
  const g = hedef.t === "no" ? hedef.g : (mevzuatGrubu(hedef.ad) ?? undefined);
  const anahtar = `${g ?? "kanun"}:${hedef.no}`;
  if (!aday.islenen?.includes(anahtar)) aday.islenen = [...(aday.islenen ?? []), anahtar];
}

/** Kalemin metni istendi, okunamadı: adayına ilk gecesi yazılır. */
function metniOkunamadi(c: Calisma, id: string, kaynak: boolean): void {
  const aday = c.bekleyen.find((a) => a.id === id);
  if (aday === undefined) return;
  aday.okunamadi = { ilk: aday.okunamadi?.ilk ?? c.bugun, ...(kaynak ? { kaynak } : {}) };
  c.bekleyenDegisti = true;
}

/** Adayın metni okundu: okunamadığı için açılmış kaydı kalkar; kanunun kendisi de aranıyorsa o eksik kalır. */
function metniOkundu(c: Calisma, aday: Aday): void {
  aday.okundu = true;
  delete aday.okunamadi;
  delete aday.kismi;
  const kayit = c.hatalar.bulunamayan.find((b) => b.id === aday.id && b.metin === true);
  if (kayit === undefined) return;
  delete kayit.metin;
  if ([...aday.hedefler, ...aday.tekrar].some((h) => yeniKanunMu(aday, h) && h.yeniden !== undefined)) kayit.kendi = true;
  else c.hatalar.bulunamayan = c.hatalar.bulunamayan.filter((b) => b !== kayit);
  c.hatalarDegisti = true;
}

/**
 * Kanunun kendi metninin söylediği, daha hedef olmamış belgeler; metin hiçbir şey değiştirmiyorsa `null`. Kanunun numarası da bilinmiyorsa metinden alınır. Başlığı değişiklik belgesi demeyen kanunun yalnız gerçekten
 * değiştirdikleri hedeftir; ne yapıldığı anlaşılmayan numara kayda geçer. `tam`: metnin sayfaları resim değil (`belgeTamligi`).
 */
function metinHedefleri(c: Calisma, aday: Aday, baslik: string, { metin, tam }: Pick<Okuma, "metin" | "tam">): NoHedefi[] | null {
  if (tam) metniOkundu(c, aday);
  else {
    metniOkunamadi(c, aday.id, false); // sayfaları resim: değiştirdiklerinin hepsi görülmedi
    if (!uygunBulmaMi(baslik)) bulunamayanEkle(c, aday.id, aday.gun, "metin"); // görülenler işlenince kalem kapanır, eksik olduğu burada kalır
  }
  c.bekleyenDegisti = true;
  c.eskiGunler = c.eskiGunler?.map((g) => (g.gun === aday.gun ? { ...g, bilinen: [...new Set([...(g.bilinen ?? []), aday.id])] } : g)) ?? null; // günü yeniden okununca baştan kurulmaz
  const pencere = metin.slice(0, METIN_TARAMA_AZAMI);
  const kendiNolar = kendiNumaralari(pencere);
  if (aday.grup === "kanun") aday.kanun_no ??= [...kendiNumaralari(pencere.slice(0, KALEM_BASI))][0];
  else aday.kararname_no ??= KARARNAME_NO.exec(trKucuk(`${baslik}\n${pencere.slice(0, KALEM_BASI)}`))?.[1];
  for (const no of [...kendiAdi(baslik, aday.grup).nolar, aday.kanun_no, aday.kararname_no]) if (no !== undefined) kendiNolar.add(no);
  const { degisen, belirsiz, anilan, tursuz } = atiflariAyir(metin, kendiNolar); // kalemin kendi numarası atıf sayılmaz
  const degistirir = degisiklikMi(baslik);
  const hedefte = new Set([...(aday.taranan ?? []), ...(aday.islenen ?? []), ...(aday.kismi ?? []), ...[...aday.hedefler, ...aday.tekrar].flatMap((h) => (h.t === "no" ? [hedefAnahtari(h)] : []))]); // başlığın söyledikleri zaten sırada
  const yeni = (l: readonly Atif[]): Atif[] => l.filter((a) => !hedefte.has(`${a.grup}:${a.no}`));
  const atiflar = atifSec(c, aday.id, aday.gun, degistirir ? { degisen: yeni(degisen), belirsiz: yeni(belirsiz), anilan: yeni(anilan), tursuz } : { degisen: yeni(degisen), belirsiz: [], anilan: [], tursuz: [...yeni(belirsiz).map(disaridaAdi), ...tursuz] });
  return degisen.length === 0 && (!degistirir || belirsiz.length === 0) ? null : atiflar.map(atifHedefi);
}

/** Adında «değişiklik» hiç geçmeyen kanun: metni için ayrıca istek yapılmaz, okunmuşsa değiştirdikleri ondan çıkarılır (`sonMaddeler`). */
const sozsuzKanunMu = (grup: Grup | null, baslik: string): boolean => grup === "kanun" && !degisiklikMi(baslik) && !degisiklikAnilir(baslik);

/** Kanunun okunmuş kendi metninden çıkan belgeleri hedeflerine ekler. */
function taranandanEkle(aday: Aday, yeniler: readonly NoHedefi[]): void {
  if (yeniler.length === 0) return;
  aday.hedefler.push(...yeniler);
  aday.taranan = [...(aday.taranan ?? []), ...yeniler.map(hedefAnahtari)];
}

/** Adında «değişiklik» geçmeyen kanunun, okunmuş metnine göre değiştirdiği kanunları hedeflerine ekler. */
const sonMaddeler = (c: Calisma, aday: Aday, baslik: string, metin: Pick<Okuma, "metin" | "tam">): void => taranandanEkle(aday, metinHedefleri(c, aday, baslik, metin) ?? []);

/** Resmî Gazete metni kısmen okunmuş kanunun görülmeyen değiştirdiklerini, arşive alınmış bütün `metin`inden çıkarır; kaynağa bunun için gidilmez. Metin bir şey değiştirdiğini söylemiyorsa eksik kapanmış sayılmaz, kaydı durur. */
function kismiyiTamamla(c: Calisma, aday: Aday, baslik: string, metin: string): void {
  const yeniler = metinHedefleri(c, aday, baslik, { metin, tam: false });
  if (yeniler === null) return;
  metniOkundu(c, aday);
  taranandanEkle(aday, yeniler);
}

/**
 * Bir kalem için aday hedefleri: kendi adı (kalemin kendi numarası biliniyorsa onunla) + (değişiklik belgesiyse) DEĞİŞTİRİLEN belge: (1) tek belge adı çıkarılabiliyorsa ("X Yönetmeliğinde …" → "X Yönetmeliği";
 * kanunda başlıktaki numarayla), (2) kanunda kalem metni ve yanında başlıktaki türlenmiş "N sayılı" atıfları (kalemin kendi numarası hariç): başlık bir kanunu sayıp öbürlerini «bazı kanunlar» diye geçebilir.
 * `temelYok`: değişiklik belgesi ama değiştirilen belge çıkarılamadı.
 */
function hedefleriKur(c: Calisma, kalem: RGKalemi, gun: string, grup: Grup): { hedefler: Hedef[]; temelYok: boolean; kendiNo: string | undefined } {
  const { ad: baslik, nolar: haric } = kendiAdi(kalem.baslik, grup);
  const kendiNo = tekNo(haric);
  const hedefler: Hedef[] = [{ t: "ad", ad: baslik, ...(kendiNo === undefined ? {} : { no: kendiNo }) }];
  const degistirir = degisiklikMi(baslik);
  const birincil = YENI_EKLENEBILIR.includes(grup);
  // Kararnamenin metni her zaman okunur: kendisi kaynakta adıyla doğrulanamadığından son maddeleri başka yerden öğrenilemez.
  if (!degistirir && !(birincil && (grup !== "kanun" || degisiklikAnilir(baslik)))) return { hedefler, temelYok: false, kendiNo };
  const temel = temelCoz(baslik);
  if (temel !== null) {
    hedefler.push({ t: "ad", ad: temel.ad, r: "temel", ...(temel.no === null ? {} : { no: temel.no }), ...(grup === "kanun" ? { kalem } : {}) });
    return { hedefler, temelYok: false, kendiNo };
  }
  if (birincil) {
    const atiflar = degistirir ? atifSec(c, kalem.kimlik, gun, { degisen: atiflariCikar(baslik, { enCok: Number.MAX_SAFE_INTEGER, haric }), belirsiz: [], anilan: [], tursuz: [] }) : [];
    hedefler.push({ t: "metin", kalem }, ...atiflar.map(atifHedefi));
    return { hedefler, temelYok: false, kendiNo };
  }
  return { hedefler, temelYok: true, kendiNo };
}

const grupSirasi = (g: Grup): number => GRUP_SIRASI.indexOf(g);
/** Yönetmelik ya da tebliğ mi: günü ne olursa olsun kanun, KHK ve CBK'dan sonra gelir. */
const ikincilMi = (a: Aday): boolean => !YENI_EKLENEBILIR.includes(a.grup);
const sinifFarki = (a: Aday, b: Aday): number => Number(ikincilMi(a)) - Number(ikincilMi(b));

/**
 * Kuyruk sırası: pozitif = `a`, `b`den DAHA DÜŞÜK öncelikli. Çıkarma sırası: en yüksek `bul` (bayat yeniden-denemeler), sonra yönetmelik ve tebliğ, sonra bu gece İŞLENEMEYEN ("bekliyor": kapı kapalı) adaylar, sonra
 * en eski gün, sonra en geri grup (m-N2: işlenebilir bir aday, kendi sınıfından henüz işlenemeyen yeni bir aday için çıkarılmaz). Eşitse 0.
 */
const dusukOncelik = (a: Aday, b: Aday): number =>
  a.bul - b.bul || sinifFarki(a, b) || (a.durum === b.durum ? 0 : a.durum === "bekliyor" ? 1 : -1) || (a.gun < b.gun ? 1 : a.gun > b.gun ? -1 : 0) || grupSirasi(a.grup) - grupSirasi(b.grup);

/** Günün mevzuat başlıklı kalemlerini kalıcı aday listesine ekler (gün tamamlanmadan ÖNCE yazılır). Kuyruk doluysa en düşük öncelikli kayıt (yeni ya da eski) çıkar ve kimliği `kesilen` listesine yazılır. */
function adaylariEkle(c: Calisma, gun: string, ogeler: readonly RGKalemi[]): void {
  const mevcutIdler = new Set(c.bekleyen.map((a) => a.id));
  const yeniler: { aday: Aday; temelYok: boolean }[] = [];
  for (const kalem of ogeler) {
    if (!kalemMi(kalem)) continue;
    const grup = mevzuatGrubu(kalem.baslik);
    if (grup === null || mevcutIdler.has(kalem.kimlik)) continue;
    if (c.hatalar.atlanan.includes(kalem.kimlik) || c.hatalar.kesilen.includes(kalem.kimlik) || c.hatalar.bulunamayan.some((b) => b.id === kalem.kimlik)) continue; // daha önce sonuçlanmış ya da kesilmiş
    const { hedefler, temelYok, kendiNo } = hedefleriKur(c, kalem, gun, grup);
    yeniler.push({ aday: { id: kalem.kimlik, gun, grup, durum: gun < c.dun ? "hazir" : "bekliyor", turler: [...HEDEF_TUR_KODLARI[grup]], hedefler, tekrar: [], bulundu: false, bul: 0, ...(grup === "kanun" && kendiNo !== undefined ? { kanun_no: kendiNo } : {}) }, temelYok });
  }
  yeniler.sort((a, b) => grupSirasi(a.aday.grup) - grupSirasi(b.aday.grup));
  const kesilenKimlik = (id: string): void => {
    if (!c.hatalar.kesilen.includes(id)) sinirliEkle(c.hatalar.kesilen, id);
    c.hatalarDegisti = true;
  };
  if (yeniler.length > GUN_ADAY_AZAMI) {
    for (const { aday } of yeniler.slice(GUN_ADAY_AZAMI)) kesilenKimlik(aday.id);
    uyar(c, `takip_aday_kesildi:${gun}`, yeniler.length - GUN_ADAY_AZAMI);
    yeniler.length = GUN_ADAY_AZAMI;
  }
  let dolu = 0;
  for (const { aday, temelYok } of yeniler) {
    if (c.bekleyen.length >= c.sinirlar.bekleyen) {
      let enDusuk = 0;
      for (const [i, a] of c.bekleyen.entries()) if (dusukOncelik(a, c.bekleyen[enDusuk]!) > 0) enDusuk = i;
      dolu++;
      if (c.bekleyen.length === 0 || dusukOncelik(aday, c.bekleyen[enDusuk]!) >= 0) {
        kesilenKimlik(aday.id); // yeni aday en düşük öncelikli: o girmez
        continue;
      }
      kesilenKimlik(c.bekleyen[enDusuk]!.id);
      c.bekleyen.splice(enDusuk, 1);
    }
    c.bekleyen.push(aday);
    mevcutIdler.add(aday.id);
    c.bekleyenDegisti = true;
    if (temelYok) bulunamayanEkle(c, aday.id, gun); // değişiklik belgesi, değiştirilen belge çıkarılamıyor
  }
  if (dolu > 0) {
    uyar(c, "takip_bekleyen_dolu", dolu);
    yaz(c, "takip_bekleyen_dolu", { gun, adet: dolu });
  }
}

/**
 * Gecenin okuduğu gün: `tamam` (adaylar listeye yazıldı ya da gün kalıcı kayıtla atlandı), `okunamadi` (gün bekleyen listesinde kalır), `dustu` (o sayfanın kaynak hatası: bekleyen listesinde kalır, `sayfaDustu`),
 * `dur` (gün tamamlanmadı, ertesi gece baştan).
 */
type GunSonucu = "tamam" | "okunamadi" | "dustu" | "dur";

const eskiMi = (c: Calisma, b: BekleyenSayfa | undefined): boolean => b !== undefined && c.eskiGunler?.includes(b) === true;

/** Eski kurallarla işlenmiş kalem baştan kurulur mu: kanun, KHK ve CBK. Kaynakta bulunmuş uygun bulma kanununda değişen kural yoktur. */
function eskiKalemMi(c: Calisma, id: string, baslik: string): boolean {
  const grup = mevzuatGrubu(baslik);
  return grup !== null && YENI_EKLENEBILIR.includes(grup) && (!uygunBulmaMi(baslik) || c.hatalar.bulunamayan.some((b) => b.id === id));
}

/** Yeniden okunan eski günün baştan kurulacak kalemleri; eski adayları ve kayıtları silinir. Yönetmelik ve tebliğe dokunulmaz. */
function eskileriDusur(c: Calisma, ogeler: readonly RGKalemi[]): RGKalemi[] {
  const kalemler = ogeler.filter((k) => eskiKalemMi(c, k.kimlik, k.baslik));
  const idler = new Set(kalemler.map((k) => k.kimlik));
  const h = c.hatalar;
  const kalir = (x: { id: string }): boolean => !idler.has(x.id);
  c.bekleyen = c.bekleyen.filter(kalir);
  h.atlanan = h.atlanan.filter((id) => !idler.has(id));
  h.kesilen = h.kesilen.filter((id) => !idler.has(id));
  h.metin_birakilan = h.metin_birakilan.filter((id) => !idler.has(id));
  h.bulunamayan = h.bulunamayan.filter(kalir);
  h.disarida = h.disarida.filter(kalir);
  h.islenmeyen = h.islenmeyen.filter(kalir);
  h.anlasilamayan = h.anlasilamayan.filter(kalir);
  for (const id of idler) sayaciSil(c, id);
  for (const id of idler) if (h.sayac[`metin:${id}`]?.gece !== c.bugun) sayaciSil(c, `metin:${id}`); // bu gece istenmediyse yeni kurallarla hemen istenir
  c.bekleyenDegisti = true;
  c.hatalarDegisti = true;
  return kalemler;
}

/**
 * Kural sürümü değişince yeniden okunacak günler: kuyruktaki kanun, KHK ve CBK'nın günleri ile arşivdeki başlıkları öyle olan günler (eski sürüm kalemi kapatmış ya da bırakmış olabilir). İkinci mükerreri olan gün
 * de girer: eski sürüm üçüncüsünü ve sonrasını okumuyordu.
 */
async function eskiGunleriBul(c: Calisma, sonGun: string): Promise<BekleyenSayfa[]> {
  const alan = (ad: string): string => `json_extract(kunye_json, '$.${ad}')`;
  const { results } = await c.ab.env.ARSIV_SICAK.prepare(
    `SELECT ${alan("kimlik")} AS id, ${alan("tarih")} AS gun, ${alan("baslik")} AS baslik, ${alan("mukerrer")} AS sayi FROM belge WHERE kimlik >= ?1 AND kimlik < ?2 AND tur = 'rg' AND (baslik LIKE '%kanun%' OR baslik LIKE '%kararname%' OR sayi >= ?3)`,
  )
    .bind(`tr://rg/${TAKIP_BASLANGIC_GUNU}`, `tr://rg/${gunEkle(sonGun, 1)}`, MUKERRER_FIHRIST_AZAMI)
    .all<{ id: string; gun: string; baslik: string; sayi: number | null }>();
  const gunler = [...c.bekleyen.filter((a) => !ikincilMi(a)).map((a) => a.gun), ...results.filter((r) => (r.sayi ?? 0) >= MUKERRER_FIHRIST_AZAMI || eskiKalemMi(c, r.id, r.baslik)).map((r) => r.gun)];
  return [...new Set(gunler)].sort().map((gun) => ({ gun, bilinen: [] }));
}

/** Okunan kalemleri arşive ve aday listesine yazar. `b`: sayfanın bekleyen kaydı (`gunler_okunamadi` ya da `eskiGunler`). */
async function kalemleriIsle(c: Calisma, gun: string, ogeler: RGKalemi[], mukerrer: number, b?: BekleyenSayfa): Promise<GunSonucu> {
  if (!(await kalemleriYaz(c, gun, ogeler))) return "dur";
  const adaylar = eskiMi(c, b) ? eskileriDusur(c, ogeler) : ogeler;
  adaylariEkle(c, gun, adaylar);
  const kanunlar = adaylar.filter(metinKalemiMi);
  c.geceninKanunlari = b === undefined ? [...kanunlar, ...c.geceninKanunlari] : [...c.geceninKanunlari, ...kanunlar];
  for (const k of kanunlar) metniBeklet(c, k); // gün kapanmadan yazılır: istek payı yetmese de, gece yarıda kalsa da metin kaybolmaz
  yaz(c, "takip_gun", { gun, kalem: ogeler.length, mukerrer });
  return "tamam";
}

/**
 * Bir mükerrer sayının kalemleri. Mükerrer sayı kanun ve karar taşıyabilir: okunamazsa OGE_HATA_ESIGI ayrı gece denenir (`okunamadi`), sonra gün ve sayı kalıcı yazılıp atlanır (kalemsiz döner).
 */
async function mukerrerOku(c: Calisma, gun: string, sayi: number): Promise<{ ogeler: RGKalemi[]; eksik: number } | "okunamadi" | "dustu" | "dur"> {
  const m = await fihristOku(c, gun, sayi);
  if (m.durum === "dur") return sayfaDustu(c, sayfaAnahtari(gun, sayi), m.sebep) ? "dustu" : "dur";
  const ad = `${gun}/M${sayi}`;
  const anahtar = `mukerrer:${ad}`;
  if (m.durum === "tamam") {
    sayaciSil(c, anahtar);
    return m;
  }
  uyar(c, `takip_mukerrer_okunamadi:${ad}`);
  if (sayaciArtir(c, anahtar) < OGE_HATA_ESIGI) return "okunamadi";
  sayaciSil(c, anahtar);
  sinirliEkle(c.hatalar.mukerrer_yok, { gun, sayi });
  uyar(c, `takip_mukerrer_atlandi:${ad}`);
  yaz(c, "takip_mukerrer_atlandi", { gun, mukerrer: sayi });
  return { ogeler: [], eksik: 0 };
}

/** İmlecin okunamayan gününü bekleyen listesine yazar; yer yoksa `false`: gün düşürülmez, imleç bekler. */
function bekleyeneGec(c: Calisma, gun: string): boolean {
  if (bekleyenDolu(c, 1)) return false;
  c.hatalar.gunler_okunamadi.push({ gun });
  c.hatalarDegisti = true;
  return true;
}

/** Bir RG gününü okur. `b`: günün `gunler_okunamadi` ya da `eskiGunler` kaydı; öyle bir gün 404 verse de atlanmaz, eksik okunmuşsa bilinenleri yeniden işlenmez. */
async function gunuOku(c: Calisma, gun: string, b?: BekleyenSayfa): Promise<GunSonucu> {
  if (rgKalan(c) < 1) return "dur";
  const bekleyen = b !== undefined;
  const bilinen = b?.bilinen ?? [];
  const ana = await fihristOku(c, gun, null);
  if (ana.durum === "dur") {
    if (bekleyen) return sayfaDustu(c, sayfaAnahtari(gun), ana.sebep) ? "dustu" : "dur";
    kaynakSorunu(c, ana.sebep);
    // İmlecin günü: hata sayfanınsa üç ayrı gece beklenir, sonra gün bekleyen listesine geçer; engel siteninse gün geçilmez.
    if (!SAYFA_HATASI.test(ana.sebep) || sayaciArtir(c, sayfaAnahtari(gun)) < OGE_HATA_ESIGI || !bekleyeneGec(c, gun)) return "dur";
    uyar(c, "takip_fihrist_okunamadi");
    return "okunamadi";
  }
  if (ana.durum === "okunamadi" || (ana.durum === "yalniz_mukerrer" && ana.mukerrerler.length === 0) || (ana.durum === "yok" && bekleyen)) {
    uyar(c, "takip_fihrist_okunamadi");
    if (!bekleyen && !bekleyeneGec(c, gun)) return "dur";
    if (ana.durum !== "yok") sayaciSil(c, yokAnahtari(gun));
    sayaciArtir(c, ana.durum === "yok" ? yokAnahtari(gun) : `gun:${gun}`);
    return "okunamadi";
  }
  if (ana.durum === "yok") {
    // 404: geçici bir kaynak aksaklığı da olabilir. Aynı aday sayacı: gün OGE_HATA_ESIGI ayrı gece denenir (gün ilerlemez), sonra kalıcı kayıtla (`gunler_yok`) atlanır.
    const anahtar = `gun:${gun}`;
    if (sayaciArtir(c, anahtar) < OGE_HATA_ESIGI) {
      uyar(c, "takip_gun_yok");
      return "dur";
    }
    delete c.hatalar.sayac[anahtar];
    if (!c.hatalar.gunler_yok.includes(gun)) sinirliEkle(c.hatalar.gunler_yok, gun);
    c.hatalarDegisti = true;
    uyar(c, "takip_gun_atlandi");
    yaz(c, "takip_gun_atlandi", { gun });
    return "tamam";
  }
  sayaciSil(c, `gun:${gun}`); // sayfa geri geldi
  sayaciSil(c, yokAnahtari(gun));
  const ogeler = ana.durum === "tamam" ? [...ana.ogeler] : [];
  const mukerrerler = [...new Set(ana.mukerrerler)].sort((x, y) => x - y).filter((n) => !bilinen.includes(`M${n}`) && !c.hatalar.mukerrer_yok.some((m) => m.gun === gun && m.sayi === n)); // kalıcı kayıtla atlanan yeniden sorulmaz
  const sonraki: BekleyenSayfa[] = mukerrerler.splice(MUKERRER_FIHRIST_AZAMI).map((sayi) => ({ gun, sayi }));
  const eksikler = ana.durum === "tamam" ? eksikKaydi(c, { gun }, ana.eksik, ana.ogeler, ana.mukerrerler, b) : [];
  if (bekleyenDolu(c, sonraki.length, b)) return "dur"; // yer yok: mükerrer düşürülmez, gün kapanmaz
  const dusen: BekleyenSayfa[] = [];
  for (const sayi of mukerrerler) {
    if (rgKalan(c) < 1 && dusen.length === 0) return "dur"; // bütçe: gün eksik kalırdı; ertesi gece baştan
    const m = rgKalan(c) < 1 ? "dustu" : await mukerrerOku(c, gun, sayi);
    if (m === "dustu") dusen.push({ gun, sayi });
    else if (typeof m === "string") return "dur"; // gün kapanmaz
    else {
      ogeler.push(...m.ogeler);
      eksikler.push(...eksikKaydi(c, { gun, sayi }, m.eksik, m.ogeler, []));
    }
  }
  // Kaynak hatası veren mükerrer günü bekletmez.
  if (eskiMi(c, b)) c.eskiGunler!.push(...dusen.map((d) => ({ ...d, bilinen })));
  else sonraki.unshift(...dusen);
  if (bekleyenDolu(c, sonraki.length, b)) return "dur";
  const sonuc = await kalemleriIsle(c, gun, ogeler.filter((k) => !bilinen.includes(k.kimlik)), mukerrerler.length - dusen.length, b);
  if (sonuc === "tamam") bekleyeneYaz(c, [...sonraki, ...eksikler]);
  return sonuc;
}

/** Okunamayan günleri ve sırası gelmemiş mükerrer sayıları sırayla, gecede birer kez dener (dosya başına bakın). Kalem metnine pay kalır: kuyruktaki torba kanunun değiştirdiği kanunlar ancak onunla bilinir. */
async function bekleyenGunleriOku(c: Calisma): Promise<void> {
  // Önce hiç okunmamış sayfalar, sonra eski kurallarla işlenmiş günler, sonra eksik okunanlar.
  const eksikMi = (x: BekleyenSayfa): boolean => x.eksik !== undefined;
  for (const b of [...c.hatalar.gunler_okunamadi.filter((x) => !eksikMi(x)), ...(c.eskiGunler ?? []), ...c.hatalar.gunler_okunamadi.filter(eksikMi)]) {
    if (rgKalan(c) <= KALEM_METNI_GUNLUK_AZAMI || c.rgYazilan >= c.sinirlar.calismaKalem) return;
    if (sayfaBekler(c, c.hatalar.sayac[sayfaAnahtari(b.gun, b.sayi)]) || sayfaBekler(c, b.okuma, EKSIK_OKUMA_ESIGI) || (b.sayi === undefined && sayfaBekler(c, c.hatalar.sayac[yokAnahtari(b.gun)]))) continue;
    const m = b.sayi === undefined ? await gunuOku(c, b.gun, b) : await mukerrerOku(c, b.gun, b.sayi);
    const r = typeof m === "string" ? m : await kalemleriIsle(c, b.gun, m.ogeler.filter((k) => b.bilinen?.includes(k.kimlik) !== true), 1, b);
    if (r === "dur") return;
    if (typeof m !== "string") bekleyeneYaz(c, eksikKaydi(c, { gun: b.gun, sayi: b.sayi! }, m.eksik, m.ogeler, [], b));
    const kalanlar = (liste: BekleyenSayfa[]): BekleyenSayfa[] => [...liste.filter((x) => x !== b), ...(r === "tamam" ? [] : [b])];
    if (eskiMi(c, b)) c.eskiGunler = kalanlar(c.eskiGunler!);
    else c.hatalar.gunler_okunamadi = kalanlar(c.hatalar.gunler_okunamadi);
    c.rgDurdu = false; // bekleyen sayfanın okunamaması beklenir: sitenin bizi durdurduğunu göstermez
    c.hatalarDegisti = true;
  }
}

// --- RG kalem metni --------------------------------------------------------------------------------------------

/** `kalem_getir` ile kalemi okur ve (ham saklanabiliyorsa) read-through üreticisine verir. `belge`: okunan metin; `dur`: kaynak sorunu; `yok`: içerik okunamadı. */
async function kalemOku(c: Calisma, k: RGKalemi): Promise<{ durum: "belge"; belge: Belge } | { durum: "dur"; sebep: string } | { durum: "yok" }> {
  const r = await cagir(c, "resmi_gazete", "kalem_getir", { url: k.url });
  if (!r.tamam) {
    if (ICERIK_SEBEPLERI.has(r.sebep)) return { durum: "yok" };
    return { durum: "dur", sebep: r.sebep }; // uyarıyı çağıran verir (aday sayacı ya da aşama durdurma)
  }
  const belge = Belge.safeParse(r.veri);
  // Metin katmanı olmayan PDF'in yer tutucu metni kalemin metni değildir.
  if (!belge.success || belge.data.metin.trim() === "" || belge.data.metin === METINSIZ_PDF_METNI) return { durum: "yok" };
  c.kalemOkunan.add(k.kimlik);
  if (hamYazilabilir(c.ctx, "resmi_gazete")) {
    try {
      const anahtar = await hamYazVeKuyrukla(c.env, "resmi_gazete", k.kimlik, belge.data, { kunye: k, tamlik: belgeTamligi(belge.data) });
      if (anahtar === null) uyar(c, "takip_ham_yazilmadi"); // R2 kotası dolu ya da ham yok/bozuk: ileti gitmez, kalem başlık düzeyinde kalır
    } catch {
      uyar(c, "takip_ham_yazma_hatasi"); // R2 hatası: kalem başlık düzeyinde kalır, çalıştırma sürer
    }
  }
  return { durum: "belge", belge: belge.data };
}

const okunanMetin = (b: Belge): Pick<Okuma, "metin" | "tam"> => ({ metin: b.metin, tam: belgeTamligi(b) === "tam" });

/** Aşama C'de metni okunan, adında «değişiklik» geçmeyen kanunun değiştirdikleri sonraki gecelerin hedefidir. Kuyruğa girememiş kalemin numaraları kayda geçer. */
function okunanKanun(c: Calisma, k: RGKalemi, metin: Pick<Okuma, "metin" | "tam">): void {
  if (!sozsuzKanunMu(mevzuatGrubu(k.baslik), k.baslik)) return;
  const kapanan = c.kapanan.get(k.kimlik);
  const aday = c.bekleyen.find((a) => a.id === k.kimlik) ?? kapanan ?? { id: k.kimlik, gun: k.tarih, grup: "kanun", durum: "hazir", turler: [], hedefler: [], tekrar: [], bulundu: false, bul: 0 };
  sonMaddeler(c, aday, k.baslik, metin);
  if (aday.hedefler.length === 0 || c.bekleyen.includes(aday)) return;
  if (aday === kapanan) c.bekleyen.push(aday); // bu gece çıktığı için yeri var
  else disaridaEkle(c, aday.id, aday.gun, aday.hedefler.flatMap((h) => (h.t === "no" ? [disaridaAdi({ no: h.no, grup: h.g ?? "kanun" })] : [])));
}

/** Metni Aşama C'de okunan kalem mi: kanun, KHK, CBK. */
const metinKalemiMi = (k: RGKalemi): boolean => kalemMi(k) && KALEM_METNI_GRUPLARI.includes(mevzuatGrubu(k.baslik) as MevzuatHedefTuru);
/** Uygun bulma kanunu sona geçer: başka kanunu değiştirmez, bir günde onlarcası yayımlanabilir. */
const uygunBulmaSona = (l: readonly RGKalemi[]): RGKalemi[] => [...l.filter((k) => !uygunBulmaMi(k.baslik)), ...l.filter((k) => uygunBulmaMi(k.baslik))];

/** Aşama C'nin sırası: bu gece okunan günlerin (en yenisi önce) ilk `KALEM_METNI_GUNLUK_AZAMI` kanunu, sonra önceki gecelerden kalanlar. Bu gece düşmüş ya da haftalık denemeye kalmış sayfa istenmez. */
function metinSirasiKur(c: Calisma): RGKalemi[] {
  const istenir = (k: RGKalemi): boolean => !c.kalemOkunan.has(k.kimlik) && !metinBekler(c, k);
  const gunun = uygunBulmaSona(c.geceninKanunlari.filter(istenir)).slice(0, KALEM_METNI_GUNLUK_AZAMI);
  return [...gunun, ...uygunBulmaSona(c.hatalar.metin_bekler.filter((k) => istenir(k) && !bugununMu(c, k.kimlik)))];
}

/** Kalem bu gece okunan bir günden mi: önceki gecelerden kalan değil. */
const bugununMu = (c: Calisma, id: string): boolean => c.geceninKanunlari.some((k) => k.kimlik === id);

/** İçeriği okunamayan metnin son kez istendiği gün. */
const metinSonu = (k: RGKalemi): string => gunEkle(k.tarih, GECIKEN_GUN_AZAMI);
/** Kalemin metni bu gece istenmez mi: sayfası düştü ya da içeriği okunamadı, sırası gelmedi. */
function metinBekler(c: Calisma, k: RGKalemi): boolean {
  const s = c.hatalar.sayac[`metin:${k.kimlik}`];
  return sayfaBekler(c, c.hatalar.sayac[`kaynak:${k.kimlik}`]) || (sayfaBekler(c, s, 1) && !(s!.gece < metinSonu(k) && c.bugun >= metinSonu(k)));
}
/** İçeriği okunamayan metni haftaya bırakır; son denemeyse `false`. */
function metniHaftayaBirak(c: Calisma, k: RGKalemi): boolean {
  uyar(c, "takip_kalem_metni_yok");
  metniOkunamadi(c, k.kimlik, false);
  if (c.bugun >= metinSonu(k)) return false;
  sayaciArtir(c, `metin:${k.kimlik}`);
  return true;
}

/** Kalemin metni kuyruktaki bir adayın hedefi mi: öyleyse onu aday okur. */
const metniKuyrukta = (c: Calisma, id: string): boolean => c.bekleyen.some((a) => [...a.hedefler, ...a.tekrar].some((h) => h.t === "metin" && h.kalem.kimlik === id));

/** Okunan günün kanununu metni okununcaya dek listeye yazar; metnini kuyruktaki adayın okuyacağı kalem yazılmaz. */
function metniBeklet(c: Calisma, k: RGKalemi): void {
  if (!hamYazilabilir(c.ctx, "resmi_gazete") || metniKuyrukta(c, k.kimlik) || c.hatalar.metin_bekler.some((b) => b.kimlik === k.kimlik)) return;
  c.hatalar.metin_bekler.push(k);
  c.hatalarDegisti = true;
}

/** Gecenin sonunda listeyi `METIN_BEKLER_AZAMI`ye indirir: önce uygun bulma kanunları, sonra en eskiler düşer. Bu gece okunamayıp kalanlar uyarıda sayılır. */
function metinListesiniKapat(c: Calisma): void {
  const liste = c.hatalar.metin_bekler;
  const dusen = new Set([...liste.filter((k) => uygunBulmaMi(k.baslik)), ...liste.filter((k) => !uygunBulmaMi(k.baslik))].slice(0, Math.max(0, liste.length - METIN_BEKLER_AZAMI)));
  for (const k of dusen) {
    sayaciSil(c, `kaynak:${k.kimlik}`);
    sinirliEkle(c.hatalar.metin_birakilan, k.kimlik);
  }
  if (dusen.size > 0) {
    c.hatalar.metin_bekler = liste.filter((k) => !dusen.has(k));
    c.hatalarDegisti = true;
    uyar(c, "takip_kalem_metni_birakildi", dusen.size);
  }
  const yeni = c.hatalar.metin_bekler.filter((k) => bugununMu(c, k.kimlik)).length;
  if (yeni > 0) uyar(c, "takip_kalem_metni_bekliyor", yeni);
  // Metni artık ne listede ne kuyrukta olan kalemin sayacı kalmaz.
  for (const anahtar of Object.keys(c.hatalar.sayac)) {
    const id = /^metin:(.+)$/.exec(anahtar)?.[1];
    if (id !== undefined && !metniKuyrukta(c, id) && !c.hatalar.metin_bekler.some((k) => k.kimlik === id)) sayaciSil(c, anahtar);
  }
}

/** Metni okunan ya da artık istenmeyecek kalem beklemez. */
function metniBirak(c: Calisma, id: string): void {
  sayaciSil(c, `kaynak:${id}`);
  sayaciSil(c, `metin:${id}`);
  const kalir = c.hatalar.metin_bekler.filter((b) => b.kimlik !== id);
  if (kalir.length < c.hatalar.metin_bekler.length) c.hatalarDegisti = true;
  c.hatalar.metin_bekler = kalir;
}

/**
 * Aşama C: kanun/KHK/CBK kalemlerinin metni (artan bütçeyle). Gecede iki kez çağrılır, hiçbir kalem iki kez istenmez: yönetmelik ve tebliğden önce (`ayrilan`: onlara bırakılan istek; metni kuyruktaki adayın okuyacağı
 * kalem atlanır) ve Aşama B'den sonra. Okunamayan kalem listede (`metin_bekler`) kalır.
 */
async function kalemMetinleri(c: Calisma, ayrilan = 0): Promise<void> {
  if (!hamYazilabilir(c.ctx, "resmi_gazete")) return;
  c.metinSirasi ??= metinSirasiKur(c);
  c.ayrilan = ayrilan;
  for (const k of [...c.metinSirasi]) {
    if (rgKalan(c) < 1) break;
    if (ayrilan > 0 && metniKuyrukta(c, k.kimlik)) continue;
    c.metinSirasi = c.metinSirasi.filter((x) => x !== k);
    if (metinBekler(c, k)) continue; // aday bu gece istedi, okunamadı
    if (c.kalemOkunan.has(k.kimlik)) {
      metniBirak(c, k.kimlik);
      continue;
    }
    const onceden = !bugununMu(c, k.kimlik);
    const r = await kalemOku(c, k);
    if (r.durum === "dur") {
      if (sayfaDustu(c, `kaynak:${k.kimlik}`, r.sebep)) metniOkunamadi(c, k.kimlik, true);
      continue;
    }
    if (r.durum === "yok") {
      sayaciSil(c, `kaynak:${k.kimlik}`);
      if (!metniHaftayaBirak(c, k)) metniBirak(c, k.kimlik);
      continue;
    }
    metniBirak(c, k.kimlik);
    // Geç okunan metnin kanunu kaynakta bulunup kapanmış olabilir: değiştirdikleri o zaman kendi metninden çıkarıldı, yenilenmemiş sayılmaz.
    if (!onceden || c.bekleyen.some((a) => a.id === k.kimlik) || c.kapanan.has(k.kimlik) || c.hatalar.atlanan.includes(k.kimlik) || c.hatalar.kesilen.includes(k.kimlik)) okunanKanun(c, k, okunanMetin(r.belge));
  }
  c.ayrilan = 0;
}

// --- Bedesten: tür kapısı --------------------------------------------------------------------------------------

/** Tür göstergelerini bir kez alır. `hazir`: kullanılabilir; `kapali`: biçim tanınmadı (uyarı verildi); `dur`: kaynak sorunu; `butce`: istek hakkı yok. */
async function turleriAl(c: Calisma): Promise<"hazir" | "kapali" | "dur" | "butce"> {
  if (c.tur.durum !== "alinmadi") return c.tur.durum === "hazir" ? "hazir" : "kapali";
  if (kalan(c) < 1) return "butce";
  const r = await cagir(c, "bedesten", "mevzuat_turleri", {});
  if (!r.tamam) {
    if (!ICERIK_SEBEPLERI.has(r.sebep)) {
      kaynakSorunu(c, r.sebep);
      return "dur";
    }
    uyar(c, "takip_turler_sekli_bilinmiyor");
    c.tur = { durum: "kapali" };
    return "kapali";
  }
  const simdiki = turleriCoz(r.veri);
  if (simdiki === null) {
    uyar(c, "takip_turler_sekli_bilinmiyor");
    c.tur = { durum: "kapali" };
    return "kapali";
  }
  c.tur = { durum: "hazir", simdiki, degisen: degisenKodlar(c, simdiki) };
  return "hazir";
}

/**
 * Baza göre değişen tür kodları. Baz yoksa (ilk çalıştırma) HİÇBİRİ değişmiş sayılmaz. İki tarafta karşılaştırılabilen her gösterge (`tarih`, `count`) bakılır, BİRİ farklıysa tür değişmiştir;
 * hiçbiri karşılaştırılamıyorsa değişmiş sayılır ve `takip_tur_bilinmiyor` verilir. Baza girmemiş (yeni görülen) kod değişmiş sayılır.
 */
function degisenKodlar(c: Calisma, simdiki: TurDurumlari): Set<string> {
  const degisen = new Set<string>();
  if (c.baz === null) return degisen;
  let bilinmiyor = false;
  for (const [kod, b] of Object.entries(simdiki)) {
    const o = c.baz[kod];
    if (o === undefined) {
      degisen.add(kod);
      continue;
    }
    const tarihKarsilastirilir = o.tarih !== null && b.tarih !== null;
    const sayiKarsilastirilir = o.count !== null && b.count !== null;
    if (!tarihKarsilastirilir && !sayiKarsilastirilir) {
      bilinmiyor = true;
      degisen.add(kod);
    } else if ((tarihKarsilastirilir && o.tarih !== b.tarih) || (sayiKarsilastirilir && o.count !== b.count)) {
      degisen.add(kod);
    }
  }
  if (bilinmiyor) uyar(c, "takip_tur_bilinmiyor"); // gece başına BİR uyarı (tür kodu başına değil)
  return degisen;
}

/** Kapısı kapalı ("bekliyor") adaylardan türü değişenleri "hazir" yapar; bekleme süresi dolanları düşürür. Baz yoksa (ilk çalıştırma) kapı AÇILMAZ. */
function kapiyiAc(c: Calisma, simdiki: TurDurumlari, degisen: ReadonlySet<string>): void {
  const gruplar = new Set(c.bekleyen.filter((a) => a.durum === "bekliyor").map((a) => a.grup));
  for (const g of gruplar) {
    const kodlar = HEDEF_TUR_KODLARI[g];
    const mevcut = kodlar.filter((k) => Object.hasOwn(simdiki, k));
    for (const k of kodlar) if (!mevcut.includes(k)) uyar(c, `takip_tur_kodu_yok:${k}`); // sessiz atlama yok
    if (c.baz === null) continue;
    if (mevcut.length === 0 || mevcut.some((k) => degisen.has(k))) {
      const aranacak = mevcut.length === 0 ? [...kodlar] : mevcut.filter((k) => degisen.has(k)); // yalnız DEĞİŞEN türlerde aranır
      for (const a of c.bekleyen) {
        if (a.grup === g && a.durum === "bekliyor") {
          a.durum = "hazir";
          a.turler = aranacak;
          c.bekleyenDegisti = true;
        }
      }
    }
  }
}

/**
 * Yönetmelik ve tebliğin DEĞİŞİKLİĞİ tür kapısını beklemez, bütün alt türlerde aranır: güncel metni mevzuat.gov.tr verir, Bedesten'in göstergesi onun değiştiğini söylemez (aday bakılmadan düşerdi). Eski sürümün
 * kuyrukta bıraktığı kapalı aday da böyle açılır.
 */
function degisiklikleriAc(c: Calisma): void {
  for (const a of c.bekleyen) {
    const kodlar = HEDEF_TUR_KODLARI[a.grup];
    if (!ikincilMi(a) || ![...a.hedefler, ...a.tekrar].some(degistirilenMi) || (a.durum === "hazir" && kodlar.every((k) => a.turler.includes(k)))) continue;
    a.durum = "hazir";
    a.turler = [...kodlar];
    c.bekleyenDegisti = true;
  }
}

/** Bekleme süresi dolan kapalı yönetmelik ve tebliğleri düşürür. Kanun, KHK ve CBK düşmez, işlenmeye başlar: türün sayısı ne değişen kanunun metnini ne de kaynağın yeni kanunu geç aldığını gösterir. */
function suresiDolanlariAt(c: Calisma): void {
  const kalanlar = c.bekleyen.filter((a) => {
    if (a.durum !== "bekliyor" || gunFarki(a.gun, c.dun) <= BEKLEME_GUN_AZAMI) return true;
    if (!ikincilMi(a)) {
      a.durum = "hazir";
      c.bekleyenDegisti = true;
      return true;
    }
    uyar(c, "takip_aday_suresi_doldu");
    return false;
  });
  if (kalanlar.length !== c.bekleyen.length) {
    c.bekleyen = kalanlar;
    c.bekleyenDegisti = true;
  }
}

// --- arşivde olmayan yönetmelik ve tebliğ ---------------------------------------------------------------------

/** Yönetmelik ve tebliğin durduğu birincil anahtar aralığı (KHK, CBK ve 1960 öncesi kanunla birlikte). */
const IKINCIL_ARALIGI = [BEDESTEN_KIMLIK_ONEKI, `${BEDESTEN_KIMLIK_ONEKI.slice(0, -1)};`] as const; // `;`, `:`den sonraki karakterdir

/**
 * Arşivdeki yönetmelik ve tebliğlerin ad anahtarları. Takip onları yalnız bu önekli kimlikle yazar; dizindeki o aralık okunur, bütün tablo değil. `yalin`: parantezsiz adlar (değişikliğin başlığı belgeyi parantez
 * içindeki numarası olmadan anabilir).
 */
async function ikincilAdlari(c: Calisma): Promise<{ tam: Set<string>; yalin: Set<string> }> {
  const { results } = await c.ab.env.ARSIV_SICAK.prepare("SELECT kunye_json FROM belge WHERE kimlik >= ?1 AND kimlik < ?2 AND tur = 'mevzuat'")
    .bind(...IKINCIL_ARALIGI)
    .all<{ kunye_json: string }>();
  const adlar = results.map((r) => JSON.parse(r.kunye_json) as MevzuatKunye).filter((k) => hedefTuruMu(k.tur, "yonetmelik") || hedefTuruMu(k.tur, "teblig")).map((k) => k.ad);
  return { tam: new Set(adlar.map(baslikAnahtari)), yalin: new Set(adlar.map((ad) => baslikAnahtari(parantezsiz(ad)))) };
}

/**
 * Yönetmelik ve tebliğ yalnız zaten arşivdeyse yenilenir (`YENI_EKLENEBILIR`): arşivde olmayan hedef kaynağa sorulmaz, hedefi kalmayan aday kapanır. Hata değildir, `takip:hatalar`a yazılmaz; sayısı uyarıdadır.
 * Adlar gecede bir kez okunur.
 */
async function arsivDisiniKapat(c: Calisma): Promise<void> {
  if (!c.bekleyen.some(ikincilMi)) return;
  let adlar: Awaited<ReturnType<typeof ikincilAdlari>>;
  try {
    adlar = await ikincilAdlari(c);
  } catch {
    uyar(c, "takip_arsiv_adlari_okunamadi");
    c.ikincilBekler = true;
    return;
  }
  const arsivde = (h: Hedef): boolean => h.t === "ad" && (adlar.tam.has(baslikAnahtari(h.ad)) || (h.r === "temel" && adlar.yalin.has(baslikAnahtari(parantezsiz(h.ad)))));
  const kapanan = new Set<string>();
  for (const a of c.bekleyen.filter(ikincilMi)) {
    const once = a.hedefler.length + a.tekrar.length;
    a.hedefler = a.hedefler.filter(arsivde);
    a.tekrar = a.tekrar.filter(arsivde);
    const kalanHedef = a.hedefler.length + a.tekrar.length;
    if (kalanHedef === 0) kapanan.add(a.id);
    if (kalanHedef < once) c.bekleyenDegisti = true;
  }
  if (kapanan.size === 0) return;
  for (const id of kapanan) sayaciSil(c, id);
  c.bekleyen = c.bekleyen.filter((a) => !kapanan.has(a.id));
  c.bekleyenDegisti = true;
  uyar(c, "takip_arsiv_disi", kapanan.size);
}

// --- Bedesten: aday işleme -------------------------------------------------------------------------------------

/**
 * Belgenin mevzuat.gov.tr'deki metni; koordinatı yoksa, pay kalmadıysa, istek düştüyse ya da sayfa arşivdeki metnin yerini alamıyorsa (`metinSec`) `null`: Bedesten yolu sürer. Hata adayın ya da Bedesten'in sorunu
 * sayılmaz. Tek sayfanın olmayan hata (403, hız sınırı, insan doğrulaması, TLS…) sitenindir: o gece oraya başka istek gitmez. `bakildi`: sayfa okundu ve bu belgenin güncel metni olduğu görüldü (seçildi ya da
 * arşivdekinden eski çıktı); başka her sonuçta güncel metnin ne dediği bilinmez.
 */
async function govMetni(c: Calisma, kunye: MevzuatKunye, arsivdeki: string): Promise<{ belge: Belge | null; bakildi: boolean }> {
  const bakilamadi = { belge: null, bakildi: false };
  const govde = govMetinGovdesi(kunye);
  if (govde === null || govKalan(c) < 1) return bakilamadi;
  const r = await cagir(c, GOV, "metin", govde);
  if (!r.tamam) {
    uyar(c, `takip_gov_istek_hatasi:${r.sebep}`);
    c.govDurdu ||= !ICERIK_SEBEPLERI.has(r.sebep) && !SAYFA_HATASI.test(r.sebep);
    return bakilamadi;
  }
  const okunan = Belge.safeParse(r.veri);
  if (!okunan.success || okunan.data.metin.trim() === "" || belgeTamligi(okunan.data) !== "tam") {
    uyar(c, "takip_gov_metin_okunamadi");
    return bakilamadi;
  }
  const { secilen, neden } = metinSec(kunye.ad, arsivdeki, okunan.data.metin, c.bugun);
  if (secilen === GOV) return { belge: { ...okunan.data, kunye }, bakildi: true };
  uyar(c, `takip_gov_metin_${neden}`);
  return { belge: null, bakildi: neden === "eski" };
}

/** `onceki`: arşivdeki metin (yalnız yönetmelik ve tebliğde okunur). `kalir`: gelen metin arşivdekinin yerini alamaz, arşivdeki durur. `dustu`: Bedesten kaynak sorunu verdi. `govBakildi`: `govMetni`nin `bakildi`sı. */
type Gelen =
  | { tur: "metin"; belge: Belge; kaynak: "bedesten" | typeof GOV; onceki: string | null; govBakildi: boolean }
  | { tur: "kalir"; onceki: string; govBakildi: boolean }
  | { tur: "yok" }
  | { tur: "butce" }
  | { tur: "dustu"; sebep: string };

/** Belgenin metnini kaynaktan okur: arşivdeki yönetmelik ve tebliğde önce mevzuat.gov.tr (`govsuz`: sorulmaz), olmadıysa ve öbür türlerde Bedesten. */
async function metniGetir(c: Calisma, kunye: MevzuatKunye, kayit: ArsivKaydi | null, govsuz = false): Promise<Gelen> {
  const onceki = kayit !== null && guncelTutulmuyorMu(kunye) ? ((await sicakBelgeGetir(c.ab, belgeKimligi(kunye)))?.metin ?? null) : null;
  let govBakildi = false;
  if (onceki !== null && !govsuz) {
    const { belge, bakildi } = await govMetni(c, kunye, onceki);
    if (belge !== null) return { tur: "metin", belge, kaynak: GOV, onceki, govBakildi: bakildi };
    govBakildi = bakildi;
  }
  if (kalan(c) < 1) return { tur: "butce" };
  const r = await cagir(c, "bedesten", "mevzuat_metni", { mevzuat_id: kunye.kimlik.slice(BEDESTEN_KIMLIK_ONEKI.length) });
  if (!r.tamam) {
    if (!ICERIK_SEBEPLERI.has(r.sebep)) return { tur: "dustu", sebep: r.sebep };
    uyar(c, "takip_belge_okunamadi");
    return { tur: "yok" };
  }
  const okunan = Belge.safeParse(r.veri);
  if (!okunan.success || okunan.data.metin.trim() === "") {
    uyar(c, okunan.success ? "takip_bos_metin" : "takip_belge_okunamadi");
    return { tur: "yok" };
  }
  if (kayit !== null && onceki !== null && arsivdekiKalir({ kaynak: "bedesten", metin: okunan.data.metin }, { kaynak: kayit.kaynak, metin: onceki }, c.bugun)) return { tur: "kalir", onceki, govBakildi };
  return { tur: "metin", belge: { ...okunan.data, kunye }, kaynak: "bedesten", onceki, govBakildi };
}

/** Okunan metni ham kopyasıyla arşive yazar; kimlik künyeninkidir, metin hangi kaynaktan gelirse gelsin kayıt aynıdır. Yazılamadıysa `null` (uyarısı verildi). */
async function metniYaz(c: Calisma, belge: Belge & { kunye: MevzuatKunye }, kaynak: "bedesten" | typeof GOV): Promise<BelgeYazSonucu | null> {
  // Ham önce (kuyruk tüketicisiyle aynı sıra): içerik adresli anahtar, eski sürümün hamı yerinde kalır.
  if (hamYazilabilir(c.ctx, kaynak)) {
    const { tur, tertip, no } = (kaynak === GOV ? govMetinGovdesi(belge.kunye) : null) ?? {};
    try {
      const ham = await hamYaz(c.env, kaynak, tur === undefined ? belge.kunye.kimlik : `${GOV}:${tur}.${tertip}.${no}`, belge); // `mevzuat_getir`in ham anahtarıyla aynı
      if (ham === null) uyar(c, "takip_ham_yazilmadi"); // R2 kotası dolu ya da ham yok/bozuk: değişen metin yine yazılır (eski metin arşivde kalmasın), ham kopyası eksik olur
    } catch {
      uyar(c, "takip_ham_yazma_hatasi"); // R2 hatası: sıcak yazım yine de yapılır
    }
  }
  try {
    const s = await belgeYaz(c.ab, { belge, kaynak, kaynak_kolu: "canli", tamlik: belgeTamligi(belge), alinma_zamani: c.simdi.toISOString(), vektorle: true });
    if (s.durum === "kota") uyar(c, `takip_kota:${s.uyari ?? "bilinmiyor"}`);
    return s;
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    uyar(c, "takip_yazma_hatasi");
    return null;
  }
}

/** `belirsiz`: belge var ama hangisi olduğu (ya da hangi seriden olduğu) söylenemiyor, yazılmaz. */
type HedefSonucu = "bulundu" | "belirsiz" | "islenmedi" | "yok" | "butce" | "dur" | "atla" | "supheli" | "genisledi" | "ertele" | "haftaya";

/** `anahtar` için hata sayacını, bu gece henüz sayılmadıysa, bir artırır (aynı gece iki kez sayılmaz); yeni değeri döndürür. Sayaç sınırlıdır (en eski anahtar düşer). */
function sayaciArtir(c: Calisma, anahtar: string): number {
  const girdi = c.hatalar.sayac[anahtar] ?? { n: 0, gece: "" };
  if (girdi.gece !== c.bugun) {
    girdi.n++;
    girdi.gece = c.bugun;
  }
  c.hatalar.sayac[anahtar] = girdi;
  const anahtarlar = Object.keys(c.hatalar.sayac);
  if (anahtarlar.length > HATA_LISTESI_AZAMI) delete c.hatalar.sayac[anahtarlar.find((k) => k !== anahtar)!];
  c.hatalarDegisti = true;
  return girdi.n;
}

function sayaciSil(c: Calisma, anahtar: string): void {
  if (c.hatalar.sayac[anahtar] === undefined) return;
  delete c.hatalar.sayac[anahtar];
  c.hatalarDegisti = true;
}

/** Adayı bu gece kaynak sorunu yüzünden suçlar: sayaç artar, eşik dolunca `hedef` atlanır (`atla`), değilse `dur`. Düşen hedef sona geçer, öbür hedefler onu beklemez; adayın başka hedefi yoksa aday kuyruktan çıkar. */
function adayiSucla(c: Calisma, aday: Aday, hedef: Hedef): "dur" | "atla" {
  const n = sayaciArtir(c, aday.id);
  aday.hedefler = aday.hedefler.filter((h) => h !== hedef);
  c.bekleyenDegisti = true;
  if (n < OGE_HATA_ESIGI) {
    aday.hedefler.push(hedef);
    return "dur";
  }
  delete c.hatalar.sayac[aday.id];
  if (!c.hatalar.atlanan.includes(aday.id)) sinirliEkle(c.hatalar.atlanan, aday.id);
  yenilenemedi(c, aday, [hedef]);
  if (aday.hedefler.length + aday.tekrar.length === 0) c.bekleyen = c.bekleyen.filter((a) => a.id !== aday.id);
  uyar(c, "takip_ogen_atlandi");
  yaz(c, "takip_ogen_atlandi", { kimlik: aday.id, gece_sayisi: n });
  return "atla";
}

/**
 * Adayın bir kaynak sorunuyla düşmesi. Kaynak o gece zaten yanıt verdiyse aday suçlanır (sayaç AYRI geceler için artar; `dur` ya da eşikte `atla`). Yanıt vermediyse genel kesinti olabilir: aday
 * `supheli` olarak not edilir ve suçlama kaynak SONRA yanıt verirse yapılır (`supheleriSucla`).
 */
function adayHatasi(c: Calisma, aday: Aday, hedef: Hedef, kaynak: string, sebep: string): "dur" | "atla" | "supheli" {
  kaynakSorunu(c, sebep);
  if (!c.yanitli.has(kaynak)) {
    if (!c.supheliler.some((x) => x.aday.id === aday.id)) c.supheliler.push({ aday, hedef, kaynak });
    return "supheli";
  }
  return adayiSucla(c, aday, hedef);
}

/** Şüphelilerden, kaynağı o gece SONRADAN yanıt verenleri suçlar (kaynak sağlam, sorun adayda). */
function supheleriSucla(c: Calisma): void {
  const kalanlar: typeof c.supheliler = [];
  for (const s of c.supheliler) {
    if (c.yanitli.has(s.kaynak)) adayiSucla(c, s.aday, s.hedef);
    else kalanlar.push(s);
  }
  c.supheliler = kalanlar;
}

/** Kalemin yayımından kaç gün sonra bakılır: kaynak değişikliği kanunun metnine günler, kimi zaman haftalar sonra işler. */
const BAKIS_GUNLERI: readonly number[] = [1, 2, 4, 7, 10, 14, 21, 30];
const yenidenMi = (h: Hedef): boolean => h.t !== "metin" && h.yeniden !== undefined;
const beklemede = (c: Calisma, h: Hedef): boolean => (h.t === "metin" ? metinBekler(c, h.kalem) : h.yeniden !== undefined && h.yeniden > c.bugun);

/**
 * Belgesi bulunan hedefin sonucu. DEĞİŞTİRİLEN kanun, okunan metin değişikliği taşıyana dek kapanmaz (`islenmedi`: sonraki bakış günü hedefe yazıldı). Metin, değiştiren kanunun numarasını taşımalıdır; o numara
 * bilinmiyorsa arşivdeki metin değişmiş olmalıdır. Yönetmelik ve tebliğde not Resmî Gazete gününü yazar: metne işlenmiş son değişiklik kalemin gününden eski olmamalıdır; not taşımayan metin için bir şey söylenemez. Son bakışta da taşımıyorsa hedef `takip:hatalar.islenmeyen`e, güncel metnine bakılamadıysa `bakilamayan`a, metni yenilenmiş notsuz kararname değişikliğiyse `anlasilamayan`a yazılıp kapanır. `okuma` `null`: belge okunmadı (serisi belirsiz, arşivde yok).
 */
function degisiklikSonucu(c: Calisma, aday: Aday, hedef: Hedef, okuma: Okuma | null): "bulundu" | "islenmedi" {
  if (okuma === null || !degistirilenMi(hedef)) return "bulundu";
  const ikincil = ikincilMi(aday);
  const islenen = ikincil ? sonDegisiklik(okuma.metin, c.bugun)?.tarih : undefined;
  if (ikincil && (islenen === undefined || islenen >= aday.gun)) return "bulundu";
  const no = aday.kanun_no ?? aday.kararname_no;
  // Kararnameyle yapılan değişikliğin notu her zaman yazılmaz (kadro cetvelleri): sonraki bakışta metnin değişmiş olması da yeter. İlk bakışta yetmez, arşivdeki metin başka nedenle de eskidir.
  const degisti = okuma.guncellendi && (aday.grup === "kanun" ? no === undefined : hedef.yeniden !== undefined);
  if (!ikincil && (degisti || (no !== undefined && okuma.nolar.has(no)))) return "bulundu";
  const notsuzOlabilir = aday.grup === "khk" || aday.grup === "cbk";
  const yeniden = BAKIS_GUNLERI.map((n) => gunEkle(aday.gun, n)).find((g) => g > c.bugun);
  if (yeniden !== undefined) {
    hedef.yeniden = yeniden;
    if (notsuzOlabilir && okuma.yazildi) hedef.yenilendi = true;
    if (!ikincil) hedef.no ??= okuma.no; // `mevzuat_takip` bekleyen kanunu numarasıyla gösterir; yönetmeliğin numarasını kanun numarası sanardı
    if (hedef.t === "ad") delete hedef.bedesten; // sonraki bakış yine mevzuat.gov.tr'den başlar
    return "islenmedi";
  }
  if ((aday.grup === "yonetmelik" || aday.grup === "teblig") && !okuma.govBakildi) {
    sinirliEkle(c.hatalar.bakilamayan, { id: aday.id, gun: aday.gun, no: okuma.no, g: aday.grup });
    c.hatalarDegisti = true;
    uyar(c, "takip_bakilamayan");
    yaz(c, "takip_bakilamayan", { kimlik: aday.id, gun: aday.gun, mevzuat_no: okuma.no });
    return "bulundu";
  }
  if (notsuzOlabilir && (hedef.yenilendi === true || okuma.yazildi)) {
    const tur = hedef.t === "no" ? hedef.g : aday.grup;
    sinirliEkle(c.hatalar.anlasilamayan, { id: aday.id, gun: aday.gun, acilis: c.bugun, no: okuma.no, sha: okuma.sha, ...(tur === "khk" || tur === "cbk" ? { g: tur } : {}), ...(no === undefined ? {} : { degistiren: no }) });
    c.hatalarDegisti = true;
    uyar(c, "takip_kararname_notsuz"); // metin yayımdan sonra yenilendi, not taşımıyor: «kaynak işlemedi» denemez
    yaz(c, "takip_kararname_notsuz", { kimlik: aday.id, gun: aday.gun, mevzuat_no: okuma.no });
    return "bulundu";
  }
  const g = hedef.t === "no" ? hedef.g : aday.grup; // adıyla aranan belge kalemin türündedir
  sinirliEkle(c.hatalar.islenmeyen, { id: aday.id, gun: aday.gun, no: okuma.no, sha: okuma.sha, ...(g === undefined || g === "kanun" ? {} : { g }) });
  c.hatalarDegisti = true;
  uyar(c, "takip_islenmeyen");
  yaz(c, "takip_islenmeyen", { kimlik: aday.id, gun: aday.gun, [ikincil ? "mevzuat_no" : "kanun"]: okuma.no });
  return "bulundu";
}

/** Yeniden okunan belgenin metni (`nolar`: yazan değiştirenler) bir kararnamenin notunu artık taşıyorsa «anlaşılamadı» kaydı düşer. */
function anlasilanlariDusur(c: Calisma, no: string, grup: Grup, nolar: ReadonlySet<string>): void {
  const kalan = c.hatalar.anlasilamayan.filter((a) => !(a.no === no && (a.g ?? "kanun") === grup && a.degistiren !== undefined && nolar.has(a.degistiren)));
  if (kalan.length === c.hatalar.anlasilamayan.length) return;
  c.hatalar.anlasilamayan = kalan;
  c.hatalarDegisti = true;
}

/** Eşleşen tek künyeyi baştan okuyup sıcağa yazar (kanun serisi, yeni/mevcut ayrımı, ham önce). Okunan belge `c.okunan`a yazılır. */
async function kunyeIsle(c: Calisma, aday: Aday, hedef: Hedef, grup: Grup, kunye: MevzuatKunye, yalnizMevcut = false): Promise<HedefSonucu> {
  if (c.okunan.has(kunye.kimlik)) return "bulundu"; // bu gece zaten okundu
  const hotKimlik = belgeKimligi(kunye);
  // Kanun serisi: tertibi okunamayan kanun yazılmaz (bkz. dosya başı).
  if (!kanunKimligiYazilabilir(kunye)) {
    yaz(c, "takip_kanun_serisi_belirsiz", { kimlik: kunye.kimlik, tertip: kunye.tertip });
    uyar(c, "takip_kanun_serisi_belirsiz");
    return "belirsiz";
  }
  const kayit = await arsivKaydi(c.ab, hotKimlik);
  if (kayit === null && (yalnizMevcut || !YENI_EKLENEBILIR.includes(grup))) {
    yaz(c, "takip_yeni_belge_atlandi", { kimlik: hotKimlik });
    return ikincilMi(aday) ? "bulundu" : "belirsiz"; // arşivde olmayan kanun yalnız adıyla eklenmez: numarası metinden okunur
  }
  if (!kunye.kimlik.startsWith(BEDESTEN_KIMLIK_ONEKI)) {
    uyar(c, "takip_belge_okunamadi");
    return "yok";
  }
  if (kalan(c) < 1) return "butce";
  const g = await metniGetir(c, kunye, kayit, hedef.t === "ad" && hedef.bedesten === true);
  if (g.tur === "butce") {
    if (hedef.t === "ad") hedef.bedesten = true;
    c.bekleyenDegisti = true;
  }
  if (g.tur === "yok" || g.tur === "butce") return g.tur;
  if (g.tur === "dustu") return adayHatasi(c, aday, hedef, "bedesten", g.sebep);
  if (g.tur === "kalir") {
    c.okunan.set(kunye.kimlik, { no: kunye.mevzuat_no, metin: g.onceki, tam: true, sha: kayit?.ham_sha256 ?? "", nolar: new Set(), guncellendi: false, yazildi: false, govBakildi: g.govBakildi });
    return "bulundu";
  }
  const belge = { ...g.belge, kunye };
  const s = await metniYaz(c, belge, g.kaynak);
  if (s === null) return "yok";
  if (s.durum === "kota") return "dur";
  const nolar = islenmisNolar(belge.metin);
  anlasilanlariDusur(c, kunye.mevzuat_no, grup, nolar);
  c.okunan.set(kunye.kimlik, { no: kunye.mevzuat_no, ...okunanMetin(belge), sha: belge.ham_sha256, nolar, guncellendi: s.durum === "guncellendi", yazildi: s.durum === "yeni" || s.durum === "guncellendi", govBakildi: g.govBakildi });
  if (s.durum === "yeni" || s.durum === "guncellendi") {
    c.guncellenen++;
    yaz(c, "takip_degisen_belge", { kimlik: s.kimlik, durum: s.durum });
  }
  return "bulundu";
}

/** `mevzuat_ara` sonucundan hedefe uyan künyeleri seçer (tür, ad ya da numara). */
function adaylariSec(veri: unknown, uygun: (k: MevzuatKunye) => boolean): MevzuatKunye[] | null {
  const sonuclar = AramaSonucu.safeParse(veri);
  if (!sonuclar.success) return null;
  const secilen = new Map<string, MevzuatKunye>();
  for (const o of sonuclar.data.ogeler) if (o.tip === "mevzuat" && uygun(o)) secilen.set(o.kimlik, o);
  return [...secilen.values()];
}

/**
 * Adla bulunan künyenin hedefe GERÇEKTEN ait olup olmadığı (S-4: ad eşitliği tek başına yetmez; İZİN LİSTESİ). Kalemin KENDİSİ adla yalnız şu koşullardan biriyle yenilenir:
 *  (a) başlığın söylediği numara ("Kanun No: N") künyenin numarasıyla TAM eşit; ya da
 *  (b) künyenin RG tarihi VAR, kalem gününden en çok 1 gün farklı VE başlıkta değişiklik/ekleme/kaldırma/"Bazı" sözcüğü YOK (uygun bulma kanununda o söz anlaşmanındır, ad yine belgeyi tanıtır).
 * Künyenin RG tarihi yoksa (ölçüm: KHK, CBK, yönetmelik, tebliğ) ve numara tutmuyorsa ad ile ASLA yenilenmez. Tarih var ama gün uyuşmuyorsa numara tutsa bile yenilenmez.
 * DEĞİŞTİRİLEN (eski) belge (`r: "temel"`): başlık numara söylüyorsa künye aynı numarayı taşımalı; söylemiyorsa ad eşitliği yeter ama belge yalnız ZATEN arşivdeyse yenilenir (yeni kimlik açılmaz: `kunyeIsle`).
 */
function adKunyesiDogru(hedef: AdHedefi, aday: Aday, k: MevzuatKunye): boolean {
  if (hedef.no !== undefined && k.mevzuat_no !== hedef.no) return false;
  if (hedef.r === "temel") return true; // değiştirilen belge ESKİDİR: yayın günü atıf yapan kalemle eşleşmez
  if (eskiSeriKanunuMu(k)) return false; // bugün yayımlanan kanun 1960 öncesi seriden olamaz: numarası tutan adaşıdır
  let gunUyumu: boolean | null = null; // künyede yayın günü yok/okunamıyor: bilinmiyor
  if (k.rg_tarihi !== null) {
    const fark = gunFarki(k.rg_tarihi, aday.gun);
    if (Number.isFinite(fark)) gunUyumu = Math.abs(fark) <= 1; // ±1 gün: kaynağın saat dilimsiz zamanı Türkiye gününe çevrilirken bir gün kayabilir
  }
  if (gunUyumu === false) return false; // başka günde yayımlanmış, aynı adlı başka belge
  if (hedef.no !== undefined) return true; // (a)
  return gunUyumu === true && adiTanitir(hedef.ad); // (b)
}

/** Ad belgeyi tek başına tanıtıyor mu. */
const adiTanitir = (ad: string): boolean => !degisiklikSozcukluMu(ad) || uygunBulmaMi(ad);

/** Bir hedefi işler. Dönen `bulundu`/`yok` hedefi tüketir; `butce`/`dur`/`haftaya` hedefi bırakır; `atla` adayı kuyruktan çıkarır; `genisledi` hedef listesini değiştirdi. */
async function hedefIsle(c: Calisma, aday: Aday, hedef: Hedef): Promise<HedefSonucu> {
  if (hedef.t === "metin") {
    if (rgKalan(c) < 1) return kalan(c) < 1 ? "butce" : "ertele"; // RG payı bitti: aday ertesi geceye kalır, Bedesten'e bağlı adaylar sürer
    const r = await kalemOku(c, hedef.kalem);
    if (r.durum === "dur") {
      if (sayfaDustu(c, `kaynak:${hedef.kalem.kimlik}`, r.sebep)) metniOkunamadi(c, aday.id, true);
      return "ertele"; // metin bırakılmaz; öbür hedefler ve adaylar onu beklemez
    }
    sayaciSil(c, `kaynak:${hedef.kalem.kimlik}`);
    if (r.durum === "yok") {
      const haftaya = metniHaftayaBirak(c, hedef.kalem);
      bulunamayanEkle(c, aday.id, aday.gun, haftaya ? "metin" : undefined);
      return haftaya ? "haftaya" : "yok";
    }
    const { baslik } = hedef.kalem;
    const okunan = okunanMetin(r.belge);
    const atiflar = metinHedefleri(c, aday, baslik, okunan);
    if (!okunan.tam && aday.grup === "kanun") {
      aday.kismi = (atiflar ?? []).map(hedefAnahtari);
      const kendisi = aday.kanun_no === undefined ? null : await sicakBelgeGetir(c.ab, `tr://kanun/${aday.kanun_no}`); // kaynakta Resmî Gazete metninden önce bulunmuş olabilir
      if (kendisi?.tamlik === "tam" && kendisi.kunye.tip === "mevzuat" && baslikAnahtari(kendisi.kunye.ad) === baslikAnahtari(kendiAdi(baslik, "kanun").ad)) kismiyiTamamla(c, aday, baslik, kendisi.metin);
    }
    if (atiflar === null) {
      if (okunan.tam && degisiklikMi(baslik)) bulunamayanEkle(c, aday.id, aday.gun); // değiştirilen belge çıkarılamadı; başlık değişiklik demiyorsa kayıp, yalnız kanunun kendisi de bulunamazsa vardır (`adayiIsle`)
      return "yok";
    }
    aday.hedefler.splice(aday.hedefler.indexOf(hedef), 1, ...atiflar);
    c.bekleyenDegisti = true;
    return "genisledi";
  }

  const noGrubu: Grup = hedef.t === "no" ? (hedef.g ?? "kanun") : "kanun";
  // Ad hedefinin sonucu rolüne (kendisi/temel), numarasına ve (kendisi için) yayın gününe bağlıdır: aynı başlıklı farklı günlerin kalemleri aynı sonucu paylaşmaz.
  const anahtar = hedef.t === "ad" ? `ad:${hedef.r ?? "kendi"}:${hedef.no ?? ""}:${hedef.r === "temel" ? "" : aday.gun}:${baslikAnahtari(hedef.ad)}` : `no:${noGrubu}:${hedef.no}`;
  const onceki = c.hedefSonucu.get(anahtar);
  if (onceki === "belirsiz") return onceki;
  if (onceki !== undefined) return onceki === false ? "yok" : degisiklikSonucu(c, aday, hedef, onceki === true ? null : onceki); // aynı hedef bu gece zaten çözüldü
  if (kalan(c) < 1) return "butce";
  if (ikincilMi(aday) && !c.govDurdu && c.govIstek >= GOV_METIN_AZAMI && !(hedef.t === "ad" && hedef.bedesten)) return "ertele"; // güncel metni verecek kaynağın payı bitti: aday aranmadan ertesi geceyi bekler

  const phrase = hedef.t === "ad" ? phraseOlustur(hedef.ad.replace(/^\s*\d+\s+sayılı\s+/iu, "")) : undefined;
  if (phrase === null) {
    uyar(c, "takip_belge_bulunamadi"); // aranacak sözcük yok: istek atılmaz
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  const ara = hedef.t === "ad"
    ? await cagir(c, "bedesten", "mevzuat_ara", { phrase, turler: [...aday.turler], boyut: ARAMA_BOYUTU })
    : await cagir(c, "bedesten", "mevzuat_ara", { mevzuat_no: hedef.no, turler: [...HEDEF_TUR_KODLARI[noGrubu]], boyut: ARAMA_BOYUTU });
  if (!ara.tamam) {
    if (ICERIK_SEBEPLERI.has(ara.sebep)) {
      uyar(c, "takip_belge_okunamadi");
      c.hedefSonucu.set(anahtar, false);
      return "yok";
    }
    return adayHatasi(c, aday, hedef, "bedesten", ara.sebep);
  }

  const grup: Grup = hedef.t === "ad" ? aday.grup : noGrubu;
  const eslesenler =
    hedef.t === "ad"
      ? adaylariSec(ara.veri, (k) => aday.turler.includes(k.tur) && baslikAnahtari(k.ad) === baslikAnahtari(hedef.ad))
      : adaylariSec(ara.veri, (k) => HEDEF_TUR_KODLARI[noGrubu].includes(k.tur) && k.mevzuat_no === hedef.no); // numara, ATIF TÜRÜNÜN künyesine aittir (KHK 375 ≠ Kanun 375)
  if (eslesenler === null) {
    uyar(c, "takip_belge_okunamadi");
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  if (eslesenler.length === 0) {
    uyar(c, "takip_belge_bulunamadi");
    c.hedefSonucu.set(anahtar, false);
    return "yok";
  }
  let secim = eslesenler;
  if (hedef.t === "ad") {
    // Adla bulunan künye hedefin KENDİSİ olmalı (aynı başlıklı onlarca belge olabilir): numara/yayın günü doğrulaması.
    secim = eslesenler.filter((k) => adKunyesiDogru(hedef, aday, k));
    if (secim.length === 0) {
      uyar(c, "takip_belge_dogrulanamadi");
      yaz(c, "takip_belge_dogrulanamadi", { kimlik: aday.id });
      c.hedefSonucu.set(anahtar, false);
      return "yok";
    }
  }
  if (hedef.t === "no" && noGrubu === "kanun") {
    secim = eslesenler.filter((k) => guncelKanunTertibiMi(k.tertip));
    if (secim.length === 0) secim = eslesenler.filter(kanunKimligiYazilabilir); // yalnız 1960 öncesi seride
    if (secim.length === 0) {
      // tertip okunamıyor: hangi seriden olduğu söylenemez
      yaz(c, "takip_kanun_serisi_belirsiz", { kimlik: eslesenler[0]!.kimlik, tertip: eslesenler[0]!.tertip });
      uyar(c, "takip_kanun_serisi_belirsiz");
      c.hedefSonucu.set(anahtar, "belirsiz");
      return "belirsiz";
    }
  }
  if (secim.length > 1) {
    uyar(c, "takip_belge_belirsiz"); // hangisinin doğru olduğu bilinemez: yazılmaz
    c.hedefSonucu.set(anahtar, "belirsiz");
    return "belirsiz";
  }
  const kunye = secim[0]!;
  const r = await kunyeIsle(c, aday, hedef, grup, kunye, hedef.t === "ad" && hedef.r === "temel" && hedef.no === undefined); // numarasız ad eşitliğiyle bulunan eski belge: yalnız arşivdeyse yenilenir
  if (r === "yok" || r === "belirsiz") c.hedefSonucu.set(anahtar, r === "yok" ? false : r);
  if (r !== "bulundu") return r;
  const okuma = c.okunan.get(kunye.kimlik) ?? null;
  c.hedefSonucu.set(anahtar, okuma ?? true);
  if (okuma !== null && hedef.t === "ad" && hedef.r !== "temel") {
    if (sozsuzKanunMu(aday.grup, hedef.ad)) {
      aday.kanun_no ??= okuma.no;
      sonMaddeler(c, aday, hedef.ad, okuma);
    } else if (aday.kismi !== undefined && okuma.tam) kismiyiTamamla(c, aday, hedef.ad, okuma.metin);
  }
  return degisiklikSonucu(c, aday, hedef, okuma);
}

/** Adından anlaşılmayan ya da bulunamayan kanunun yerine, numarasını okumak için kalemin metni hedef olur. Kalemi bilinmiyorsa (eski kayıt, kalemin kendisi) boş. */
const metneDon = (h: Hedef): Hedef[] => (h.t === "ad" && h.kalem !== undefined ? [{ t: "metin", kalem: h.kalem }] : []);

/** Kaynağa geç girebilecek yeni kanun: kanunun kendi adı. Bulunsa da doğrulanamayacak ad (numarasız değişiklik kanunu; KHK ve CBK, `adKunyesiDogru`) sayılmaz. */
const yeniKanunMu = (aday: Aday, h: Hedef): h is AdHedefi => aday.grup === "kanun" && h.t === "ad" && h.r !== "temel" && (h.no !== undefined || adiTanitir(h.ad));

/** Bulunamayan yeni kanunu bir sonraki haftalık aramaya bırakır; sonuncusu yayımından `GECIKEN_GUN_AZAMI` gün sonradır. O da boş dönerse bırakmaz, kaydı kalır (uygun bulma kanununda kayıt yoktur). */
function haftayaBirak(c: Calisma, aday: Aday, h: AdHedefi): void {
  const [hafta, son] = [gunEkle(c.bugun, GECIKEN_ARALIGI), gunEkle(aday.gun, GECIKEN_GUN_AZAMI)];
  if (c.bugun < son) {
    h.yeniden = hafta < son ? hafta : son;
    aday.hedefler.push(h);
  } else if (!uygunBulmaMi(h.ad)) bulunamayanEkle(c, aday.id, aday.gun, aday.okundu === true ? "kendi" : undefined); // metni hiç okunmadıysa değiştirdikleri de bilinmiyor
}

/** Bir adayı sürdürür; `ilk`: yalnız hiç bakılmamış hedefleri (günü gelen yeniden bakışlar ayrı turdadır). `bitti`: aday sonuçlandı (listeden çıktı ya da yeniden denemeye ayrıldı); `butce`: bütçe bitti; `dur`: aşama durmalı; `atla`: aday atlandı; `supheli`: kaynak henüz yanıt vermedi, aday not edildi. */
async function adayiIsle(c: Calisma, aday: Aday, ilk: boolean): Promise<"bitti" | "butce" | "dur" | "atla" | "supheli" | "ertele"> {
  const ertelenen = new Set<Hedef>(); // metni bu gece okunamayan: başlığın söylediği hedefler onu beklemez
  for (;;) {
    const hedef = aday.hedefler.find((h) => !ertelenen.has(h) && !beklemede(c, h) && (!ilk || !yenidenMi(h)));
    if (hedef === undefined) break;
    if (kalan(c) < 1) return "butce";
    const r = await hedefIsle(c, aday, hedef);
    if (r === "butce" || r === "dur" || r === "atla" || r === "supheli") return r;
    if (r === "ertele") ertelenen.add(hedef);
    if (r === "haftaya") sayaciSil(c, aday.id); // kaynak yanıt verdi; hedef kuyrukta kalır, sırası haftaya
    if (r === "ertele" || r === "genisledi" || r === "haftaya") continue;
    aday.hedefler = aday.hedefler.filter((h) => h !== hedef);
    if (r === "yok") aday.tekrar.push(hedef);
    else if (r === "belirsiz") {
      const metin = metneDon(hedef);
      aday.hedefler.push(...metin);
      if (metin.length === 0) {
        bulunamayanEkle(c, aday.id, aday.gun); // kayıtsız kapanmaz
        yenilenemedi(c, aday, [hedef]);
      }
    } else aday.bulundu = true;
    if (r === "bulundu") islendiYaz(aday, hedef);
    if (r === "bulundu" && !degistirilenMi(hedef)) {
      const eksik = c.hatalar.bulunamayan.filter((b) => b.id !== aday.id || b.kendi !== true);
      if (eksik.length < c.hatalar.bulunamayan.length) c.hatalarDegisti = true;
      c.hatalar.bulunamayan = eksik;
    }
    if (r === "islenmedi") aday.hedefler.push(hedef);
    sayaciSil(c, aday.id); // kaynak yanıt verdi: hata sayacı üst üste geceleri sayar, haftalarca açık kalan kanunu ara sıra gelen zaman aşımı düşürmez
    c.bekleyenDegisti = true;
  }
  if (ertelenen.size > 0) return "ertele";
  if (ilk && aday.hedefler.some((h) => !beklemede(c, h))) return "bitti"; // yeniden bakışlar sırada
  // Bu gece bakılacak hedef kalmadı. Belgesi bulunamayanlar yeniden denenir; bir hedefin bulunması öbürlerini düşürmez.
  const gecikenMi = (h: Hedef): boolean => yeniKanunMu(aday, h) && h.yeniden !== undefined; // üç kez arandı, artık haftada bir
  const geciken = aday.tekrar.filter(gecikenMi);
  const bulunamayan = aday.tekrar.filter((h) => h.t !== "metin" && !gecikenMi(h));
  aday.tekrar = [];
  if (bulunamayan.length > 0 && ++aday.bul < BULUNAMADI_DENEME_AZAMI) aday.hedefler.push(...bulunamayan);
  else {
    aday.bul = 0;
    aday.hedefler.push(...bulunamayan.flatMap(metneDon));
    const metinBekler = aday.hedefler.some((h) => h.t === "metin");
    const degisenler = bulunamayan.filter((h) => degistirilenMi(h) && metneDon(h).length === 0);
    const degisen = degisenler.length > 0;
    yenilenemedi(c, aday, degisenler);
    // Değişiklik kanununun yalnız kendi adı bulunamadıysa değiştirdiği belgeler işlenmiştir: kayıp yoktur. Öbür kanunun kendisi yeni metindir.
    const kendisi = bulunamayan.some((h) => yeniKanunMu(aday, h) && !degisiklikMi(h.ad));
    const kayipsiz = [...bulunamayan, ...geciken].some((h) => h.t === "ad" && uygunBulmaMi(h.ad)); // değiştirdiği kanun yoktur
    if (degisen || (!kayipsiz && ((!aday.bulundu && !metinBekler) || kendisi))) bulunamayanEkle(c, aday.id, aday.gun, !degisen && [...bulunamayan, ...geciken].some((h) => yeniKanunMu(aday, h)) ? "kendi" : undefined);
    geciken.push(...bulunamayan);
  }
  for (const h of geciken) if (yeniKanunMu(aday, h)) haftayaBirak(c, aday, h);
  if (aday.hedefler.length === 0) {
    c.bekleyen = c.bekleyen.filter((a) => a.id !== aday.id);
    c.kapanan.set(aday.id, aday);
    sayaciSil(c, aday.id);
  }
  c.bekleyenDegisti = true;
  return "bitti";
}

/** Bir adayın bu geceki turu: `ilk` hiç bakılmamış hedefleri, öbürü günü gelen yeniden bakışları. */
type Tur = { aday: Aday; ilk: boolean };

/**
 * Tur önceliği (küçük = önce): hiç hata almamış hata almışından, kanun/KHK/CBK yönetmelik ve tebliğden, ilk bakış yeniden bakıştan (haftalarca açık duran büyük torba yeni kanunu bekletmez), taze (`bul` 0) yeniden
 * denenenden, eski gün yeni günden, öncelikli grup sonrakinden önce.
 */
const oncelikSirasi = (c: Calisma) => ({ aday: a, ilk: ai }: Tur, { aday: b, ilk: bi }: Tur): number =>
  (c.hatalar.sayac[a.id]?.n ?? 0) - (c.hatalar.sayac[b.id]?.n ?? 0) ||
  sinifFarki(a, b) ||
  Number(bi) - Number(ai) ||
  (c.hatalar.sayac[`kaynak:${a.id}`]?.n ?? 0) - (c.hatalar.sayac[`kaynak:${b.id}`]?.n ?? 0) ||
  a.bul - b.bul || (a.gun < b.gun ? -1 : a.gun > b.gun ? 1 : grupSirasi(a.grup) - grupSirasi(b.grup));

/** Adayı kuyruğun sonuna atar: sorunlu aday başkalarını sonsuza dek engellemez. */
function sonaAt(c: Calisma, aday: Aday): void {
  c.bekleyen = [...c.bekleyen.filter((a) => a.id !== aday.id), aday];
  c.bekleyenDegisti = true;
}

async function hazirDongusu(c: Calisma): Promise<void> {
  const sira = c.bekleyen
    .filter((a) => a.durum === "hazir" && !(c.ikincilBekler && ikincilMi(a)))
    .flatMap((aday): Tur[] => [
      ...(aday.hedefler.length === 0 || aday.tekrar.length > 0 || aday.hedefler.some((h) => !yenidenMi(h) && !beklemede(c, h)) ? [{ aday, ilk: true }] : []),
      ...(aday.hedefler.some((h) => yenidenMi(h) && !beklemede(c, h)) ? [{ aday, ilk: false }] : []),
    ])
    .sort(oncelikSirasi(c));
  const gunSayaci = new Map<string, number>();
  for (const [i, tur] of sira.entries()) {
    const { aday, ilk } = tur;
    const n = gunSayaci.get(aday.gun) ?? 0;
    if (n >= GUN_ARAMA_AZAMI && ikincilMi(aday)) continue;
    if (ikincilMi(aday)) await kalemMetinleri(c, IKINCIL_PAYI); // mevzuat.gov.tr'nin engeli Resmî Gazete'yi de durdurur: kanun metni önce okunur
    c.ayrilan = !ikincilMi(aday) && sira.slice(i + 1).some((t) => ikincilMi(t.aday)) ? IKINCIL_PAYI : 0;
    if (ilk) gunSayaci.set(aday.gun, n + 1);
    const r = kalan(c) < 1 ? "butce" : await adayiIsle(c, aday, ilk);
    if (r === "butce") {
      if (c.ayrilan === 0) return;
      sira.push(tur); // pay yönetmelik ve tebliğin: onlardan artarsa sürer
      continue;
    }
    if (r === "dur") {
      sonaAt(c, aday);
      return;
    }
    if (r === "supheli") {
      sonaAt(c, aday);
      if (c.supheliler.length >= SUPHELI_AZAMI) return; // kaynak hiç yanıt vermiyor: genel kesinti varsayılır, kimse suçlanmaz
      continue; // tek şüpheli: sıradaki aday kaynağın sağlam olup olmadığını gösterir
    }
  }
}

/** Hazır adayları (öncelik sırasıyla) bütçe elverdikçe işler. Şüpheliler, aşama biterken kaynak yanıt vermişse suçlanır. */
async function hazirAdaylariIsle(c: Calisma): Promise<void> {
  await hazirDongusu(c);
  c.ayrilan = 0;
  supheleriSucla(c);
}

/** Aşama B: arşivde olmayan yönetmelik ve tebliğler (istek harcamadan) + tür kapısı (yetişilmişse) + hazır adaylar. */
async function bedestenAsamasi(c: Calisma): Promise<void> {
  await arsivDisiniKapat(c);
  degisiklikleriAc(c);
  if (c.yetisildi) {
    const kapaliAday = c.bekleyen.some((a) => a.durum === "bekliyor");
    if (kapaliAday || c.baz === null) {
      const t = await turleriAl(c);
      if (t === "dur") return; // kaynak sorunu: bu gece Bedesten'e dokunulmaz (kapı değerlendirilemedi: kapalı adaylar da yaşlanmaz)
      if (t === "hazir" && c.tur.durum === "hazir") {
        const { simdiki, degisen } = c.tur;
        kapiyiAc(c, simdiki, degisen);
        if (c.baz !== null) suresiDolanlariAt(c); // yalnız kapı GERÇEKTEN değerlendirildiyse (baz var, tür listesi okundu) süresi dolan kapalı aday düşer
        await bekleyenYaz(c); // önce adaylar, sonra baz: arada çökme yalnız fazladan arama getirir
        await durumYaz(c, TAKIP_TURLER_ADI, { turler: simdiki });
        c.baz = simdiki;
      }
    }
  }
  await hazirAdaylariIsle(c);
}

// --- tazeleme --------------------------------------------------------------------------------------------------

/**
 * Arşivdeki yönetmelik ve tebliğlerden `TAZELEME_GUNU` gündür okunmamış olanları, en eskisinden başlayarak yeniden okur (adaylardan ve kalem metninden artan pay ile). Künyeleri arşivdedir, aranmaz. Okunamayan ya da
 * arşivdekinin yerini almayan belge o kadar gün daha sıraya girmez: hep düşen sayfa öbürlerini bekletmez.
 */
async function tazele(c: Calisma): Promise<void> {
  if (govKalan(c) < 1) return;
  let kayitlar: (ArsivKaydi & { kimlik: string; kunye: MevzuatKunye })[];
  try {
    const { results } = await c.ab.env.ARSIV_SICAK.prepare("SELECT kimlik, kaynak, ham_sha256, kunye_json FROM belge WHERE kimlik >= ?1 AND kimlik < ?2 AND tur = 'mevzuat' AND alinma_zamani < ?3 ORDER BY alinma_zamani, kimlik")
      .bind(...IKINCIL_ARALIGI, new Date(c.simdi.getTime() - TAZELEME_GUNU * 86_400_000).toISOString())
      .all<ArsivKaydi & { kimlik: string; kunye_json: string }>();
    kayitlar = results.flatMap(({ kunye_json, ...k }) => {
      const kunye = MevzuatKunye.safeParse(JSON.parse(kunye_json)).data;
      return kunye !== undefined && guncelTutulmuyorMu(kunye) ? [{ ...k, kunye }] : [];
    });
  } catch {
    uyar(c, "takip_tazeleme_okunamadi");
    return;
  }
  for (const { kimlik, kunye, ...kayit } of kayitlar) {
    if (govKalan(c) < 1) return;
    const anahtar = `tazele:${kimlik}`;
    const s = c.hatalar.sayac[anahtar];
    if (c.okunan.has(kunye.kimlik) || (s !== undefined && gunFarki(s.gece, c.bugun) < TAZELEME_GUNU)) continue;
    const g = await metniGetir(c, kunye, kayit);
    if (g.tur === "butce") return;
    if (g.tur === "dustu") kaynakSorunu(c, g.sebep);
    const yazim = g.tur === "metin" ? await metniYaz(c, { ...g.belge, kunye }, g.kaynak) : null;
    if (yazim?.durum === "kota") return;
    if (g.tur !== "metin" || yazim === null) {
      sayaciArtir(c, anahtar);
      continue;
    }
    sayaciSil(c, anahtar);
    c.tazelenen++;
    // Kaynağın değişmesi ya da sayfanın baytlarının oynaması metni değiştirmez: arşivdeki kurulumla karşılaştırılır.
    const degisti = yazim.durum === "guncellendi" && arsivMetni(g.belge.metin, "mevzuat")?.metin !== g.onceki;
    if (degisti) {
      c.guncellenen++;
      yaz(c, "takip_degisen_belge", { kimlik, durum: yazim.durum });
    }
    yaz(c, "takip_tazelendi", { kimlik, kaynak: g.kaynak, degisti });
  }
}

// --- giriş ---------------------------------------------------------------------------------------------------------

/** Takibin ihtiyaç duyduğu kaynaklar: ikisi de `aktif` olmalı (biri kapalıyken gün tüketilirse değişiklikler sonradan yakalanamaz). */
const GEREKLI_KAYNAKLAR = ["resmi_gazete", "bedesten"] as const;

/**
 * Günlük değişiklik takibi (dosya başına bakın). `ab` ve `simdi` test dikişleridir (varsayılan: üretim bağlamı ve onun saati). Hiçbir koşulda istisna fırlatmaz.
 */
export async function gunlukTakip(env: Env, ab?: ArsivBaglami, simdi?: Date, dikis: TakipDikisi = {}): Promise<TakipSonucu> {
  let c: Calisma | null = null;
  try {
    const baglam = ab ?? arsivBaglami(env);
    const manifestler: FederasyonManifestleri = dikis.manifestler ?? paketliManifestler;
    const kapali = GEREKLI_KAYNAKLAR.filter((k) => !(Object.hasOwn(manifestler.kaynaklar, k) && manifestler.kaynaklar[k]!.durum === "aktif"));
    const ctx: FederasyonBaglami = { env, manifestler, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }) };
    const an = simdi ?? baglam.saat();
    const bugun = istanbulGunu(an);
    c = {
      env,
      ab: baglam,
      ctx,
      simdi: an,
      bitis: baglam.saat().getTime() + TAKIP_SURE_AZAMI_MS,
      bugun,
      dun: gunEkle(bugun, -1),
      sinirlar: {
        gunKalem: dikis.sinirlar?.gunKalem ?? GUN_KALEM_AZAMI,
        calismaKalem: dikis.sinirlar?.calismaKalem ?? CALISMA_KALEM_YUMUSAK_AZAMI,
        bekleyen: dikis.sinirlar?.bekleyen ?? TAKIP_BEKLEYEN_AZAMI,
      },
      istek: 0,
      rgIstek: 0,
      rgDurdu: false,
      rgDusen: 0,
      govIstek: 0,
      govDurdu: !(Object.hasOwn(manifestler.kaynaklar, GOV) && manifestler.kaynaklar[GOV]!.durum === "aktif"),
      ayrilan: 0,
      guncellenen: 0,
      tazelenen: 0,
      uyarilar: new Map(),
      durumYazimi: 0,
      rgYazilan: 0,
      baz: null,
      tur: { durum: "alinmadi" },
      yanitli: new Set(),
      supheliler: [],
      bekleyen: [],
      kapanan: new Map(),
      bekleyenDegisti: false,
      hatalar: bosHatalar(),
      hatalarDegisti: false,
      eskiGunler: null,
      eskiKalici: null,
      ikincilBekler: false,
      takipteki: new Set(),
      okunan: new Map(),
      hedefSonucu: new Map(),
      kalemOkunan: new Set(),
      geceninKanunlari: [],
      metinSirasi: null,
      gunIlk: null,
      gunSon: null,
      yetisildi: false,
    };
    if (kapali.length > 0) {
      yaz(c, "takip_kaynak_kapali", { kaynaklar: kapali.join(",") });
      return { istek: 0, guncellenen: 0, uyarilar: ["takip_kaynak_kapali"] };
    }
    await calistir(c);
  } catch {
    if (c === null) return { istek: 0, guncellenen: 0, uyarilar: ["takip_beklenmeyen_hata"] };
    uyar(c, "takip_beklenmeyen_hata"); // hata iletisi yazılmaz (belge metni ya da sorgu taşıyabilir)
    yaz(c, "takip_hata");
  }
  if (c === null) return { istek: 0, guncellenen: 0, uyarilar: ["takip_beklenmeyen_hata"] };
  await ozetiYaz(c);
  return { istek: c.istek, guncellenen: c.guncellenen, uyarilar: [...c.uyarilar.keys()] };
}

/** Son çalıştırmanın özetini saklar (`takip:son_ozet`), D1 yazma sayacını günceller ve günlüğe uyarı ADLARINI yazar. Hiçbir koşulda fırlatmaz. */
async function ozetiYaz(c: Calisma): Promise<void> {
  const uyarilar = Object.fromEntries(c.uyarilar);
  const adlar = [...c.uyarilar].map(([ad, n]) => `${ad}=${n}`).join(",");
  try {
    await durumYaz(c, TAKIP_SON_OZET_ADI, {
      zaman: c.simdi.toISOString(),
      gun_ilk: c.gunIlk,
      gun_son: c.gunSon,
      istek: c.istek,
      guncellenen: c.guncellenen,
      tazelenen: c.tazelenen,
      bekleyen: c.bekleyen.length,
      uyarilar,
      ...(c.eskiKalici === null ? {} : { kural: KURAL_SURUMU, eski_gunler: c.eskiKalici }),
    });
  } catch {
    yaz(c, "takip_ozet_yazilamadi");
  }
  try {
    if (c.durumYazimi > 0) await kotaEkle(c.ab.env.ARSIV_SICAK, "d1_yazilan_satir", c.durumYazimi * 2, c.simdi); // en çok 2 satır/yazım (tablo + birincil anahtar dizini)
  } catch {
    yaz(c, "takip_kota_sayaci_hatasi");
  }
  yaz(c, "takip_ozet", { istek: c.istek, guncellenen: c.guncellenen, tazelenen: c.tazelenen, uyari: c.uyarilar.size, uyarilar: adlar, bekleyen: c.bekleyen.length, gun_ilk: c.gunIlk, gun_son: c.gunSon });
}

async function calistir(c: Calisma): Promise<void> {
  const sonGunKaydi = await durumOku(c, TAKIP_SON_GUN_ADI);
  let sonGun: string | null = null;
  if (sonGunKaydi !== undefined) {
    const gun = sonGunKaydi !== null && typeof sonGunKaydi === "object" ? (sonGunKaydi as { gun?: unknown }).gun : undefined;
    if (gunGecerli(gun)) sonGun = gun;
    else uyar(c, "takip_durum_bozuk");
  }
  const turKaydi = await durumOku(c, TAKIP_TURLER_ADI);
  if (turKaydi !== undefined) {
    c.baz = turDurumuCoz(turKaydi);
    if (c.baz === null) uyar(c, "takip_durum_bozuk");
  }
  const bekleyenKaydi = await durumOku(c, TAKIP_BEKLEYEN_ADI);
  if (bekleyenKaydi !== undefined) {
    const liste = bekleyenKaydi !== null && typeof bekleyenKaydi === "object" ? (bekleyenKaydi as { liste?: unknown }).liste : undefined;
    if (Array.isArray(liste)) {
      c.bekleyen = liste.map(adayCoz).filter((a): a is Aday => a !== null);
      if (c.bekleyen.length !== liste.length) uyar(c, "takip_durum_bozuk");
    } else {
      uyar(c, "takip_durum_bozuk");
    }
  }
  const hataKaydi = await durumOku(c, TAKIP_HATALAR_ADI);
  if (hataKaydi !== undefined) {
    const hatalar = hatalarCoz(hataKaydi);
    if (hatalar === null) uyar(c, "takip_durum_bozuk");
    else c.hatalar = hatalar;
  }

  const { kural, eski_gunler } = Object(await durumOku(c, TAKIP_SON_OZET_ADI)) as Record<string, unknown>;
  try {
    c.eskiGunler = kural === KURAL_SURUMU ? eskiGunCoz(eski_gunler) : sonGun === null ? [] : await eskiGunleriBul(c, sonGun);
    c.eskiKalici = [...c.eskiGunler];
  } catch {
    uyar(c, "takip_eski_gunler_okunamadi"); // sürüm yazılmaz: ertesi gece yeniden denenir
  }

  try {
    c.takipteki = new Set((await c.env.KUNYE_KV.list({ prefix: TAKIP_KAYDI_ONEKI })).keys.map((k) => k.name.slice(TAKIP_KAYDI_ONEKI.length).split("/", 1)[0]!));
  } catch {
    uyar(c, "takip_listesi_okunamadi"); // takiptekiler öne alınamaz; gece sürer
  }

  // Aşama A: RG fihristi (bütçenin önceliği)
  let ilk = true;
  for (let gun = sonGun === null ? TAKIP_BASLANGIC_GUNU : gunEkle(sonGun, 1); gun <= c.dun; gun = gunEkle(gun, 1)) {
    if (rgKalan(c) < 1) break;
    if (!ilk && c.rgYazilan >= c.sinirlar.calismaKalem) break; // alt istek sınırı: yeni gün başlatılmaz
    if ((await gunuOku(c, gun)) === "dur") break;
    await bekleyenYaz(c); // adaylar (ve kesilen/atlanan gün kayıtları) günden ÖNCE kalıcı olur
    await hatalarYaz(c);
    await durumYaz(c, TAKIP_SON_GUN_ADI, { gun });
    ilk = false;
    sonGun = gun;
    c.gunIlk ??= gun;
    c.gunSon = gun;
  }
  c.yetisildi = sonGun !== null && sonGun >= c.dun;
  await bekleyenGunleriOku(c);

  // Aşama B: Bedesten (kalan bütçe; yönetmelik ve tebliğden önce Aşama C'yi de çağırır); Aşama C: kalem metninin kalanı (artan bütçe)
  await bedestenAsamasi(c);
  await kalemMetinleri(c);
  metinListesiniKapat(c);
  await bekleyenYaz(c);
  await hatalarYaz(c);
  c.eskiKalici = c.eskiGunler;

  // Kuyruk kalıcı olduktan sonra: tazelemenin hatası gecenin işini geri almaz
  await tazele(c);
  await hatalarYaz(c);
  if (sureBitti(c)) uyar(c, "takip_sure_bitti");
}
