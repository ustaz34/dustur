# İnceleme: kvkk.imha.periyodik_imha

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Durum: kural `taslak` (bilerek; `dayanak_kaynagi_bekleniyor` ve `periyodik_imha_azami_suresi: 6` Kanun alıntısında bulunmadığı için doğrulanamaz). Bu not `taslak`ın metin ve çerçevesini inceler; terfi için gerekenler en altta.
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 01e3c762db6aef3d0c6c54c0e4e91c278b30ec40008f0d17479562b07e0552e4

## Kapsam ve tetik

Tetik `kisisel_veri: true` VE rol≠isleyen. Yönetmelik m.11 "veri sorumlusu"na yazılı (lexpera konsolide metin; ikincil); saf işleyen dışarıda: doğru.

**Asıl sorun: kural periyodik imhayı herkesin yükümlülüğü gibi ve yalnız politikaya bağlı yazıyor.** Yönetmelik m.11 (ikincil; lexpera, alıntılar özetleyici araçtan geldi) iki ayrı süre koyar:

- m.11/1–2: "Kişisel veri saklama ve imha politikası hazırlamış olan veri sorumlusu, kişisel verileri silme, yok etme veya anonim hale getirme yükümlülüğünün ortaya çıktığı tarihi takip eden ilk periyodik imha işleminde, kişisel verileri siler, yok eder veya anonim hale getirir." Periyodik imhanın zaman aralığı politikada belirlenir; "Bu süre her halde altı ayı geçemez."
- m.11/3: "Kişisel veri saklama ve imha politikası hazırlama yükümlülüğü olmayan veri sorumlusu, … yükümlülüğünün ortaya çıktığı tarihi takip eden **üç ay** içinde, kişisel verileri siler, yok eder veya anonim hale getirir."
- m.11/4: Kurul, telafisi güç veya imkânsız zararların doğması ve açıkça hukuka aykırılık hâlinde bu süreleri kısaltabilir.

Kural yalnız ilkini ("politikada belirlenen aralıklarla … altı ayı geçemez") yazıyor ve ikincisini (üç ay) hiç içermiyor. Katalogda yükümlüleri ayıran bir tetik yok (kayıt yükümlüsü olup olmamak profil alanıyla ifade edilemiyor); kural tüm veri sorumlularına dönecek. Politika yükümlüsü olmayan (çoğunluk; küçük işletmeler) bir proje bu metinden "azami altı ay" sonucunu çıkarır; oysa onun için süre **üç aydır**. Yani kural bu kitle için *daha gevşek* bir süre bildiriyor; yanlış yönlendirme yönü, gevşek tarafa (ihlale yol açan tarafa) doğrudur. Bu yüzden `duzelt`.

Başka noktalar:

- "İlgili kişinin talebi beklenmeden … resen" doğru: Kanun m.7/1 "resen veya ilgili kişinin talebi üzerine"; Yönetmelik m.7/1 ve m.4/(ğ) periyodik imhayı "işlenme şartlarının tamamının ortadan kalkması hâlinde, politikada belirtilen tekrar eden aralıklarla resen" yapılan imha olarak tanımlar. İlgili kişi başvurusu ayrı yoldur (Kanun m.13/2 otuz gün; Yönetmelik m.12; `kvkk.ilgili_kisi.*` kuralları).
- Kural "işlemeyi gerektiren sebeplerin ortadan kalktığı hâllerde" diyor (Kanun lafzı); Yönetmelik "işlenme şartlarının *tamamının* ortadan kalkması" der. "Tamamı" önemli: bir şart (ör. kanuni saklama süresi, m.4/2-d / m.5/2-a) sürdükçe imha yükümlülüğü doğmaz. Yükümlülük metni "tamamı" sözcüğünü taşımalı.
- m.28/1 giriş kurallarında; m.28/2 uygulanmaz; `istisnalar` boş: doğru.

## Özet ve parametreler

Dayanaklar (m.7/1; m.7/3) tohumla birebir (koruma parametresi çıkarılmış scratch kopyada DOĞRULANDI). Parametre `periyodik_imha_azami_suresi: 6 ay` doğru: Yönetmelik m.11/2 "Bu süre her halde altı ayı geçemez" (lexpera; ikinci bir ikincil kaynak, KVKK'nın kendi Yönetmelik sayfası özeti, aynı cümleyi veriyor; açılmadı). Doğrulanması gereken: `olcum_baslangici: null` — bu bir *aralık üst sınırıdır*, bir olaydan sonra geçen süre değil; null doğru. Ancak "altı ay" ile "her sebebin ortadan kalktığı tarihten altı ay" farklı şeylerdir (m.11/1: yükümlülük doğduktan sonraki *ilk periyodik imha* işleminde; aralık ≤ 6 ay olduğundan en kötü hâlde gecikme bir aralık kadardır); kuralın metni bunu "aralıklarla" diye doğru taşıyor.

Başlıktaki "azami altı aylık aralıklarla" doğru, ama üç aylık kolu yok.

Ezberden yazılan iki değer (koordinatör sorusu): **6 ay doğrulandı** (ikincil, konsolide metin); **üç ay** kuralda hiç yok ve doğrulandı (ikincil). İkisi de kapıdan (`tr://yonetmelik/…`) alıntıyla bağlanana kadar `taslak`ta kalmalı: tohum Yönetmelik içermiyor.

Yönetmelik m.7/3 (imha işlemlerinin kaydı ve kayıtların en az üç yıl saklanması), m.11/4 (Kurul'un süreleri kısaltabilmesi) kuralda yok; ikincisi yükümlülüğün sınırını değiştirdiği için eklenmeli.

## Normlar hiyerarşisi

Kanun m.7/1 (resen silme; süre yok) ve m.7/3 (yetki) > Yönetmelik m.11 (süreler; RG 28/10/2017-30224, yürürlük 1/1/2018; 28/4/2019-30758 sayılı değişiklik m.4/1-(e), m.7/4, m.12/1'e dokundu, m.11'e dokunmadı; ikincil) > Kurul kararı (m.11/4 kısaltma). Sayısal sürelerin hepsi Yönetmelikte; Kanun "resen" der ve süre vermez. Kural bu ilişkiyi "Yönetmeliğe göre" diye doğru atfediyor.

Hiyerarşi gerilimi (kayda geçsin): periyodik imha ve üç ay yükümlülüğü Kanunda değil yalnız Yönetmeliktedir; Kanun m.7/3 "usul ve esaslar" yetkisi verir. Bu sürelerin bu yetkinin sınırında kalıp kalmadığı tartışılabilir; Yönetmeliğin bağlayıcılığına karşı bir görüş ya da karar bulamadım, Kurul'un bu sürelere aykırılığı hangi bentle yaptırıma bağladığını da doğrulayamadım.

## İçtihat ve Kurul kararları

Kapı/Bedesten bakılmadı. İkincil künyeler (arama özetinden; kvkk.gov.tr açılmadı): 2018/142 (5/12/2018; muhafaza ilkesi gereği silinmemesi), 2018/118, 2021/670, 2021/847. Periyodik imha süresine özgü karar bulunamadı. `tr_uri` listesi boş.

## Doktrin

- Bilişim Hukuku Dergisi, 2019/2 makalesi (silme/yok etme/anonim hâle getirme ve düzeltme; Yönetmelik ve AB karşılaştırması): https://dergipark.org.tr/en/download/article-file/952233 (arama özetinden; PDF metne çevrilemedi; yazar doğrulanamadı; açılmadı).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.7. HEAD kopyasında `kural-dogrula` (kapısız): BAŞARISIZ — `parametreler[0]`, `parametreler[1]`: `parametre_alintida_yok` (beklenen: 6 ve koruma metni Kanun alıntılarında yok). Parametresiz scratch kopyasında alıntılar DOĞRULANDI.
- https://www.lexpera.com.tr/mevzuat/yonetmelikler/kisisel-verilerin-silinmesi-yok-edilmesi-veya-anonim-hale-getirilmesi-hakkinda-yonetmelik (m.5/1–3, m.7/3, m.11/1–4; erişim 2026-12-21; ikincil, alıntılar özetleyici araçtan)
- https://www.alomaliye.com/2017/10/28/kisisel-verilerin-silinmesi-yok-edilmesi (m.4/ğ tanımı, m.11 özeti, değişiklik künyesi; ikincil)
- https://mihci.av.tr/kisisel-verilerin-silinmesi-yok-edilmesi-veya-anonim-hale-getirilmesi/ (açıldı; m.11/3'ü "politika yükümlülüğü sonradan doğarsa" diye bulanık aktarıyor; lexpera'daki lafızla çeliştiği için kullanılmadı)
- Arama sonucu özeti (açılmadı): https://www.kvkk.gov.tr/Icerik/5441/KISISEL-VERILERIN-SILINMESI-YOK-EDILMESI-VEYA-ANONIM-HALE-GETIRILMESI-HAKKINDA-YONETMELIK (devlet sitesi), https://kpmgvergi.com/yayinlar/mali-bultenler/vergi/kisisel-verilerin-silinmesi-yok-edilmesi-veya-anonim-hale-getirilmesi-hakkinda-yonetmelik-yayimlandi/255 (üç ay), https://www.dunya.com/kose-yazisi/bir-yukumluluk-olarak-kisisel-verilerin-imhasi/456090
- Doğrulanamadı: Yönetmeliğin güncel konsolide hâli (özellikle 2019 sonrası değişiklik), m.11'in birebir resmî metni.

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik o turun kaydıdır ve `cf435f8` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (cf435f8)`).

`taslak` kalır; düzeltme yazıma ve parametre setine dairdir (`surum: 2`). Yeni alıntı gerekmiyor (Kanun dayanakları aynen kalır); eklenen Yönetmelik cümleleri tohumda bulunmadığından `kural-dogrula` ile doğrulanamaz, kapıdan alınmadan dayanak olarak eklenmemeli:

```yaml
baslik: "Resen imha süreleri: periyodik imha aralığı (azami altı ay) ve saklama ve imha politikası bulunmayan veri sorumlusu için üç ay"
yukumluluk: >
  Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmeliğe göre, kişisel
  verileri işleme şartlarının tamamının ortadan kalkması hâlinde ilgili kişinin talebi beklenmeden kişisel
  veriler resen silinir, yok edilir veya anonim hâle getirilir. Saklama ve imha politikası hazırlamış olan veri
  sorumlusu bunu, yükümlülüğün ortaya çıktığı tarihi takip eden ilk periyodik imha işleminde yapar; periyodik
  imhanın zaman aralığı politikada belirlenir ve her hâlde altı ayı geçemez. Politika hazırlama yükümlülüğü
  bulunmayan veri sorumlusu ise yükümlülüğün ortaya çıktığı tarihi takip eden üç ay içinde yapar. Kurul,
  telafisi güç veya imkânsız zararların doğması ve açıkça hukuka aykırılık olması hâlinde bu süreleri
  kısaltabilir. Silme, yok etme ve anonim hâle getirme işlemleri kayıt altına alınır.
parametreler:
  - { ad: periyodik_imha_azami_suresi, deger: 6, birim: ay, olcum_baslangici: null }
  - { ad: politikasiz_imha_suresi, deger: 3, birim: ay, olcum_baslangici: imha_yukumlulugunun_ortaya_ciktigi_tarih }
  - { ad: dayanak_kaynagi_bekleniyor, deger: "Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik m.5, m.7 ve m.11 (kaynak bekleniyor)", birim: null, olcum_baslangici: null }
```

Terfi koşulları: (1) Yönetmelik m.11 (ve m.4/ğ, m.5/3, m.7/3) `tr://yonetmelik/…` dayanağı olarak kapıdan birebir alıntıyla bağlanır; "altı ay" ve "üç ay" değerleri bu alıntılarda doğrulanır; (2) `dayanak_kaynagi_bekleniyor` ancak o zaman silinir; (3) `kvkk.imha.saklama_ve_imha_politikasi` ile birlikte terfi edilir (politika yükümlüsü kim, üç ay kimin için).

## Yeniden inceleme (cf435f8)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `cf435f8`'in bu kurala getirdiği değişiklik). Kural `taslak` kalır.

Yöntem: `git show cf435f8` okundu; HEAD'den (`cf435f8`) `git archive` ile yeni scratch kopya çıkarıldı. `kurallar.mjs --ozet` ile özet yenilendi. `kural-dogrula` kapısız: kural BAŞARISIZ (`parametreler[0]`, `[1]`, `[2]`: `parametre_alintida_yok`; beklenen). Parametresiz scratch kopyada iki Kanun dayanağı (m.7/1, m.7/3) tohumla birebir DOĞRULANDI (dayanaklar değişmedi). Yalnız koruma parametresi çıkarılmış ikinci scratch kopyada kural yine BAŞARISIZ kaldı (`6` ve `3` Kanun alıntılarında yok): yani sayılar koruma parametresinden bağımsız ikinci bir kilit. Devlet sitelerine gidilmedi; yaml ve `kurallar.json` değiştirilmedi; ek dış kaynak kullanılmadı.

Karşılaştırma (istenen değişiklik → uygulanış):

1. Başlık ve yükümlülük: m.11/1 ("ilk periyodik imha işleminde"), m.11/2 (aralık politikada, en çok altı ay), m.11/3 (politika yükümlülüğü olmayan için üç ay), m.11/4 (Kurul kısaltabilir), "işleme şartlarının *tamamı*", işlemlerin kaydı → UYGULANDI; yükümlülük metni önerdiğim metinle aynı, başlık da aynı. Asıl hata (çoğunluğa gevşek süre bildirmek) giderildi.
2. Parametreler: `periyodik_imha_azami_suresi: 6 ay` (korundu; `olcum_baslangici: null`), yeni `politikasiz_imha_suresi: 3 ay` (`olcum_baslangici: imha_yukumlulugunun_ortaya_ciktigi_tarih`), `dayanak_kaynagi_bekleniyor` metni "Yönetmelik m.5, m.7 ve m.11" → UYGULANDI; parametre adları tekil.
3. Dosya yorumu: "altı ay" ve "üç ay" değerleri "EZBERDEN / İKİNCİL kaynaktandır… lexpera konsolide metin… resmî metinle KARŞILAŞTIRILMAMIŞTIR" → doğru ve dürüst; terfi koşulu (kapıdan alıntı) açık yazılmış.

Yeni bir hata: yok. Küçük not: "Silme, yok etme ve anonim hâle getirme işlemleri kayıt altına alınır" cümlesi eksik ama yanlış değil (kayıtların en az üç yıl saklanması Yönetmelik m.7/3'te; sayı yazılmaması doğru, kapıdan doğrulanmadı). Doğrulanamayan öğe: m.11'in resmî metni ve güncel konsolide hâli.

Önerilerin değerlendirmesi: (a) `celiski_taramasi: kismi` + `celiski_notu` bu kural için gerekli değil: kural `taslak`, terfi `kaynak_dogrulandi`ye olacak ve `kismi` yalnız `ajan_incelemeli` için şart. (b) m.4/2-d, m.13/2 ve m.22/1-(f) alıntıları bu üç kuralın hiçbirinde gerekli değil: m.4/2-d ve m.13/2 yalnız `kvkk.imha.sebeplerin_ortadan_kalkmasi` için isteğe bağlı iyileştirmeydi (muhafaza ilkesi ve ilgili kişi talebi ilişkisi; onayı etkilemiyor, kapsam dışı tutulması makul; o notun içeriğine bu turda dokunulmadı); m.22/1-(f) hiçbir kurala dayanak olarak önerilmemişti, yalnız hiyerarşi notunda (ihlal kuralı) anılmıştı. Bu kuralda "tamamı" kaydı için m.4/2-d eklenebilir, ama doğru kaynak Yönetmelik m.4/(ğ) ve m.7/1 olduğundan (kapıdan) zorunlu değil.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `01e3c762db6aef3d0c6c54c0e4e91c278b30ec40008f0d17479562b07e0552e4` (nottaki `Kural-ozeti` satırı güncellendi).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21
