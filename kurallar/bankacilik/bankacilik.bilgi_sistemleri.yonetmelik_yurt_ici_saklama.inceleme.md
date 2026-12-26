# İnceleme: bankacilik.bilgi_sistemleri.yonetmelik_yurt_ici_saklama

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi

Kural-ozeti: 894a70baf78c3224932a01021819fe934a22f178d9f03a5e69a2a04d517830f6

Bu kural `taslak`tır ve `dayanak_kaynagi_bekleniyor` parametresiyle bilerek doğrulanamaz bırakılmıştır; inceleme, yükümlülüğün içeriği ve taslak tasarımı üzerinedir. Terfi önerilmez.

## Kapsam ve tetik

**Koruma tasarımı çalışıyor.** `kural-dogrula` (kapısız, scratch kopya) bu kural için "BAŞARISIZ (taslak kalır) — parametreler[0]: parametre_alintida_yok" verir; dayanak (m.73/f3 son yetki cümlesi) tohumda birebir bulunur (yalnız bilgi satırı `fikra_daraltilamadi`). Yani parametre metni hiçbir alıntıda geçmediği için otomatik terfi gerçekten engellenmiş; `taslak` yanıtta dönmez. Tasarım bu yönüyle doğru.

**Tetik `sektor: bankacilik`** ve `veri_yeri_etkisi: yurt_ici_zorunlu`: Yönetmeliğin muhatabı bankalardır; bankaya dış hizmet/bulut veren satıcı yönetmeliğin m.25/5'i üzerinden etkilenir (bankanın birincil/ikincil sistemleri için aldığı dış hizmetin sağlayıcısı sistemlerini ve yedeklerini yurt içinde tutmalıdır; ikincil kaynak, aşağıda). Rol tartışması `bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi` notundadır.
- Yayına alınırken kapsam yazılmazsa aşırı kapsama olur: m.25/1 yalnız **birincil ve ikincil sistemler** için emirdir; bankacılık faaliyeti taşımayan sistemler (banka içi mesajlaşma, piyasa izleme) sır/hassas veri işlenmemek koşuluyla kapsam dışıdır (m.25/3). `sektor: bankacilik` her projeyi `yurt_ici_zorunlu` ve `require_human_review`a götürür; yukumluluk kapsamı (hangi sistem, hangi veri, dış hizmet ve bulut) açıkça yazılmalıdır. `yurt_ici_zorunlu` değerinin kendisi bankanın çekirdek sistemleri için doğrudur; kapsam metne yazıldıktan sonra korunabilir.
- **Görünmezlik riski.** Bu kural taslak kaldığı sürece motor bankacılık veri yerini `kosullu` verir (bkz. `yurt_ici_kurul_yetkisi` notu); bilinen (ikincil kaynaklı) sert bir kural kullanıcıdan saklanmış olur. Bu yüzden kaynağın kapıdan alınması bu katalogdaki en öncelikli doğrulama işlerindendir.

## Özet ve parametreler

1. **Hatalı/doğrulanmamış hukuki dayanak ifadesi.** `yukumluluk`: "Kurulun yurt içinde bulundurmaya ilişkin düzenlemesi (Bankacılık Kanunu m.73 yetkisine dayanan Kurul yönetmeliği) uygulanır." Alomaliye'deki yayım metni özetine göre Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik m.2 uyarınca 5411 m.93'e dayanır; m.73'ü dayanak olarak anmaz. Aynı yükümlülük İç Sistemler ve İçsel Sermaye Yeterliliği Değerlendirme Süreci Hakkında Yönetmelik m.11/4'te de var (Kaya derlemesi). Yönetmelik dayanağı tek tek doğrulanmadan "m.73 yetkisine dayanan" denmemeli.
2. **YAML başlık yorumundaki "adı ve madde numarası doğrulanmadı" artık bilinebilir** (ikincil kaynaklarla; bkz. kaynaklar): Yönetmeliğin adı Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik, Resmî Gazete 15/3/2020, sayı 31069 (yürürlük m.46: m.13, 29, 34/13 ve 15, 37/8, 40 ve 42 için 1/7/2020, diğerleri 1/1/2021; 20/6/2020 tarihli değişiklik m.46'ya dokunmuş görünüyor — arama sonucu, açılmadı). İlgili maddeler m.25 (birincil ve ikincil sistemler), m.29/10–11 (dış hizmet, bulut), m.10 (verilerin paylaşılması).
3. Parametre `dayanak_kaynagi_bekleniyor` (metin değeri): tasarım amacına uygun; kaynak gelince silinmeli.
4. Yönetmelik düzeyindeki alıntılar için `tr://yonetmelik/<mevzuat_no>/m25` biçimi gerekir (kapı yönetmelik çözücüsü); mevzuat numarası bu incelemede doğrulanamadı (mevzuat.gov.tr'ye gidilmedi). `kural-dogrula` yönetmeliği yalnız `--kapi` ile sınayabilir.

Kapıdan birebir alınıp doğrulanacak **hedef alıntılar** (ikincil: Kaya derlemesinden; PDF çıkarımındaki boşluk bozuklukları düzeltilerek yazıldı; resmî metinle birebir olup olmadığı BİLİNMİYOR):
- m.25/1: "Bankaların birincil ve ikincil sistemlerini yurt içinde bulundurmaları zorunludur."
- m.25/2: "Birincil sistemlerin kaçıncı yedeği olduğuna bakılmaksızın birincil sistemlerin her türlü yedeği ikincil sistemler olarak kabul edilir ve birinci fıkra hükmüne tabidir."
- m.25/5: "Birincil veya ikincil sistemler kapsamında olan bir faaliyet için dış hizmet ya da bulut bilişim hizmeti alınması halinde, dış hizmet sağlayıcının sunduğu hizmete ilişkin faaliyetleri yürütmede kullandığı bilgi sistemleri ve bunların yedekleri de birincil ve ikincil sistemler kapsamında ele alınır ve yurt içinde bulundurulur."
- m.29/11 (bulut), ilk iki cümle: "Banka, bir dış hizmet olarak bulut bilişim hizmetlerini kullanabilir. Birincil veya ikincil sistemler için bulut hizmeti tek bir bankaya tahsis edilmiş donanım ve yazılım kaynakları üzerinden özel bulut hizmet modeliyle alınabilir." (Topluluk bulutu için Kurul izni ayrıca.)
- m.25/3 (kapsam dışı sistemler) ve m.25/4 (yurt dışı bağlantı kesintisinde yurt içi sistemlerle faaliyet) da yukumluluk kapsamı için okunmalı.

## Normlar hiyerarşisi

Kanun m.73/3 (yetki) ve m.93 → Bilgi Sistemleri Yönetmeliği m.25, m.29 → (varsa) Kurul kararları. İç Sistemler Yönetmeliği m.11/4 aynı emri yinelediği için iki yönetmelik arasında tekrar/çelişki kontrolü gerekir; 2010'daki eski İç Sistemler Yönetmeliği m.4/4 de aynı hükmü taşıyordu (arama sonucu, açılmadı). Bu nedenle uygulama, 7222 (2020) ile Kanuna eklenen açık yetkiden önce de vardı. Çelişen üst norm görülmedi.

## İçtihat ve Kurul kararları

Bu hükme ilişkin Yargıtay, Danıştay, AYM ya da Kurul kararı bulunamadı; Bedesten/kapı yok, bakılmadı. `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

Kaya, Mehmet Bedii, veri lokalizasyonu derlemesi (BDDK, SPK, TCMB ve Genelge hükümlerini tablolaştırır; sektörel yerelleştirme hükümlerinin 6698 m.9 serbestleşmesinden etkilenmediğini belirtir): https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5411 m.73; kural-dogrula (kapısız, scratch): dayanak tamam, parametre `parametre_alintida_yok` → taslak kalır (2026-12-21).
- Kaya derlemesi PDF (doğrudan okundu; Bilgi Sistemleri Yön. m.25, m.29/11; İç Sistemler Yön. m.11/4): https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf (erişim 2026-12-21)
- alomaliye, Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik, RG 15/3/2020 (WebFetch özeti; m.2 dayanak, m.25, m.29/9–11, m.46): https://www.alomaliye.com/2020/03/15/bankalarin-bilgi-sistemleri-ve-elektronik-bankacilik (erişim 2026-12-21)
- Arama sonucu özetleri (açılmadı): KPMG, "Bankacılığın yeni çağına hazır mısınız" (2020); 20/6/2020 değişikliği (resmigazete.gov.tr arşivi; açılmadı); 2010 İç Sistemler Yönetmeliği değişikliği (alomaliye).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Taslak koruması doğru çalışıyor ve kural yayına alınmadığı için kullanıcıya zarar vermiyor. Ancak (1) "m.73 yetkisine dayanan" ifadesi doğrulanamıyor ve yönetmeliğin kendi dayanağıyla (m.93) çelişiyor; (2) yönetmeliğin adı, sayısı ve ilgili maddeleri artık ikincil kaynaklardan biliniyor ve kaynak toplama işini yapacak ajana verilmeli; (3) kapsam (yalnız birincil/ikincil sistemler; dış hizmet ve bulut sağlayıcısı) yazılmazsa yayın sonrası aşırı kapsama olur.

Somut değişiklik (`surum: 2`; `durum: taslak` ve `dayanak_kaynagi_bekleniyor` korunur):
1. YAML başlık yorumundaki "adı ve madde numarası doğrulanmadı" cümlesi şu bilgiyle güncellenir: "Yönetmelik: Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (RG 15/3/2020-31069), m.25, m.29/10–11; aynı hüküm İç Sistemler Yönetmeliği m.11/4'te; ikincil kaynaklardan bilinir, kapıdan birebir alınmalıdır."
2. `yukumluluk` içindeki "(Bankacılık Kanunu m.73 yetkisine dayanan Kurul yönetmeliği)" ifadesi "(Kurul düzenlemesi; Bankacılık Kanunu m.73/3 yetkisi ve yönetmelik dayanak maddeleri doğrulanmamıştır)" ile değiştirilir; geri kalan taslak uyarısı korunur.
3. Kaynak gelince: yukarıdaki hedef alıntılar `tr://yonetmelik/<no>/m25` ve `/m29` ile eklenir; `yukumluluk` birincil/ikincil sistem, yedek, dış hizmet/bulut sağlayıcısı ve istisna (m.25/3) kapsamıyla yeniden yazılır; `veri_yeri_etkisi: yurt_ici_zorunlu` o zaman kapsam metniyle birlikte korunur; `dayanak_kaynagi_bekleniyor` silinir; `surum` artırılır; kural-dogrula (--kapi) ve yeni bağımsız inceleme.
4. Önceliklendirme: bu kuralın kaynağı, `kamu` Genelgesi kuralından önce (o kuralın boru hattında desteklenmiyor, bkz. kendi notu) kapıdan alınmalı.

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu** (kural `taslak` kalır; bu karar tasarım ve koruma içindir, terfi değil)

1. "m.73 yetkisine dayanan" ifadesi: DÜZELTİLDİ. `yukumluluk` artık "Kurul düzenlemesi; Bankacılık Kanunu m.73/3 yetkisi ve yönetmelik dayanak maddeleri doğrulanmamıştır" diyor; başlık yorumu yönetmeliğin kendi dayanağının ikincil özete göre 5411 m.93 olduğunu ve "m.73'e dayanır" denmeden önce doğrulanması gerektiğini yazıyor (doğru: yönetmeliğin dayanak maddeleri bu katalogda doğrulanmadı).
2. Yönetmelik adı/sayısı/maddeleri: UYGULANDI (Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik, RG 15/3/2020-31069; m.25, m.29/10–11, m.10; İç Sistemler Yönetmeliği m.11/4 ile çakışma kontrolü; "ikincil kaynaklardan bilinir; kapıdan birebir doğrulanmadı").
3. Kapsam (yalnız birincil/ikincil sistemler; dış hizmet/bulut sağlayıcısı; bankacılık faaliyeti taşımayan sistemler m.25/3): YAZILDI (başlık yorumunda; terfide `yukumluluk`a taşınacağı belirtilmiş).
4. Taslak koruması: `dayanak_kaynagi_bekleniyor` korunmuş, kural-dogrula BAŞARISIZ (`parametre_alintida_yok`; beklenen). Kural hiçbir yanıtta dönmez; doğru.

**Terfi öncesi bir uyarı (kural taslakken zararsız):** başlık yorumu "`veri_yeri_etkisi: yurt_ici_zorunlu` kapsam metniyle birlikte korunur" diyor. `veri_yeri_etkisi` makine tarafından okunan TEK bir değerdir; metindeki kapsam sınırı (m.25/3: bankacılık faaliyeti taşımayan sistemler sır/hassas veri işlenmemek koşuluyla kapsam dışıdır) bu değere taşınmaz. Yurt içi zorunluluğu bankanın her sistemine yayacak bir `yurt_ici_zorunlu`, kapsam dışı sistemler için aşırıdır. Terfide ya `kosullu` seçilmeli (Genelge kuralındaki gerekçeyle aynı) ya da tetik, birincil/ikincil sistemi ayıran bir alanla daraltılmalıdır.

**Satıcı kitlesi:** kural bankaya yönelir; bulut/dış hizmet satıcısı m.25 uyarınca dolaylı etkilenir (başlık yorumundaki "Tetik notu" doğru). Ş4 burada da geçerli: terfi eden kural `herhangi: [sektor: bankacilik, banka_hizmet_saglayicisi: true]` ile tetiklenmelidir; aksi hâlde yönetmeliğin asıl etkilediği satıcı, tam da en sert sonucun (yurt dışı barındırma) muhatabıyken sessiz kalır.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Karar: onay

Gerekçe: Taslak koruması korunmuş (`dayanak_kaynagi_bekleniyor`, kural hiçbir yanıtta dönmez); "m.73 yetkisine dayanan" ifadesi kalktı, yönetmelik adı ve maddeleri ikincil kaynak olarak işaretli, kapsam sınırı yazıldı. Bu onay TASARIM ve KORUMA içindir; kural yönetmelik metni kapıdan alınmadan terfi edemez ve terfide `veri_yeri_etkisi` uyarısı (yukarıda) ele alınmalıdır.
