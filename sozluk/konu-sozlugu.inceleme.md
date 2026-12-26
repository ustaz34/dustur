# İnceleme: konu sözlüğü (`konu-sozlugu.yaml`)

## Karar: onay

- Okuyan: claude-opus-5-6 (24 Aralık 2026). Girişleri yazan ajan değildir; yazarın raporunu ve taslaklarını okumadı.
- Okunan metin: yerel kanun metni, 15 Aralık 2026 günlü (`npm run konu-sozlugu -- --oku <kanun no>`). Girişlerin gösterdiği 183 ayrı maddenin hepsi okundu; kuşkulu adlar bütün kanunların metninde ve başlıklarında arandı.
- Her sözde iki soru soruldu: ad, halk ya da uygulama dilinde bu maddeyi mi anlatıyor; madde konuyu düzenliyor mu, yoksa yalnız anıyor mu? Kuşkulu olan silindi.
- İlk okuma: 168 giriş, 265 söz, 183 ayrı maddeden 162 giriş, 238 söz, 177 ayrı madde kaldı. Bu okumada düzeltme ve ekleme yapılmadı.
- Ek okuma (aynı gün): yazarın eklediği 10 giriş okundu, hepsi onaylandı (aşağıda).
- Yazım eki (aynı gün): «izale-i şuyu» girişine aynı adın dört yazımı eklendi (izale-i şüyu, izalei şüyu, izaleişüyu, izaleişuyu); maddeleri ve kanıtları değişmediği için yeniden okunmadı.
- Üçüncü okuma (aynı gün): başka rejimin süresini ya da merciini vermesin diye değişen 122 giriş okundu; 115'i onaylandı, 7'si taslak kaldı.
- Dördüncü okuma (aynı gün): o 7 giriş düzeltildi, bölündü ve komşuları eklendi; değişen ya da yeni 28 girişin **28'i de onaylandı**.
- Son: 224 giriş, 422 söz, 249 ayrı madde; hepsi `ajan_incelemeli`, taslak yok.
- Dördüncü okuma daha önce onaylanmış sekiz girişte de kusur buldu; beşi `yalin`, üçü `haric` sözcüğü aldı, söz ve madde değişmedi (aşağıda «Yayından önce düzelenler»). Okuyan bu hâli denedi ve onayladı.

Hukukçu onayı yoktur.

YAML-sha256: 60b6de610c92ff0e0453110e596eb34f7e3b1283fadf87b83e035f2fdf936e9c

(Özet, dosyanın LF satır sonlu hâlinindir; YAML değişirse yeniden okunur ve bu satır yenilenir.)

## Silinen girişler

| Sözler | Madde | Neden |
|---|---|---|
| kötü niyet tazminatı | 4857/17 | 2004/67 aynı adı itirazın iptali davasındaki başka bir tazminat için kullanıyor. |
| değer artış payı; katkı payı alacağı | 4721/227 | 3194/ek 8 «değer artış payı»nı imar planı değişikliğinde alınan bedel için kullanıyor; katkı payı alacağı mal ayrılığından doğan başka bir istem (4721/249 da ayrı bir katkı hakkı düzenliyor). |
| hile nedeniyle iptal | 6098/36 | Aldatma yüzünden açılan iptal davasını 4721/150 (evlenme) düzenliyor; 6098/36 iptalden söz etmiyor. |
| iade-i muhakeme; iadei muhakeme | 6100/375 | Ad ceza yargılaması için de kullanılıyor (5271/311); hukuk ile ceza yolu karışıyor. |
| rüçhan hakkı | 6102/461 | 6769/12, 62, 93 ve 5042/34'ün başlığı da bu ad; oradaki konu başvuru önceliği. |
| imza sirküleri; temsil ve ilzam | 6102/370 | Temsile yetkilileri gösteren noter onaylı kararı 6102/373 düzenliyor; «temsil ve ilzam» 5362/54 ve 4562/11'in başlığı. |

## Silinen sözler (giriş kaldı)

| Söz | Madde | Neden |
|---|---|---|
| ücret bordrosu | 4857/37 | Bu adla düzenleyen madde 213/238; 4857/37 hesap pusulasını düzenliyor. |
| bonservis | 4857/28 | 5894/ek 2'de futbolcunun transfer bedeli. |
| esaslı değişiklik | 4857/22 | 3194/23, 2942/25 ve 4734/ek 2 başka konularda kullanıyor. |
| erken tahliye | 6098/325 | Cezaevinden erken tahliye ile karışıyor. |
| devre mülk | 6502/50 | Madde devre mülkü ayrı tutuyor; düzenleyen 634/57-65. |
| borca batıklık | 6102/376 | Tereke için de kullanılıyor (2004/68, 4721/265). |
| patent süresi | 6769/101 | Patentte başka süreler de var (itiraz, 6769/99); «patent koruma süresi» kaldı. |
| icra taahhüdü | 2004/340 | Taahhüdü 2004/111 düzenliyor, 340 yalnız ihlalin cezasını. |
| mal kaçırma davası | 2004/277 | Mirastan mal kaçırma (muris muvazaası) davasının da adı. |
| icranın geri bırakılması | 2004/36 | 2004/33'ün başlığı bu ad; sebebi başka (itfa, imhal, zamanaşımı). |
| çekişmeli boşanma | 4721/166 | Bir boşanma sebebi değil; 166 anlaşmalı boşanmayı da düzenliyor. |
| olağanüstü zamanaşımı | 4721/713 | 4721/493 ve 6102/1000'in de başlığı; cezada dava zamanaşımı için kullanılıyor. |
| zorunlu avukat | 5271/150 | Şirketlerin avukat bulundurma zorunluluğu 1136/35'te. |
| örtülü kazanç | 5520/13 | 6362/21 «örtülü kazanç aktarımı yasağı» başka bir konu. |
| vergi borcu yapılandırma | 6183/48 | Madde tecili düzenliyor; yapılandırma ayrı kanunlarla yapılıyor. |
| dava şartları | 6100/114 | «Dava şartı olarak arabuluculuk» dört kanunda ayrı düzenlenmiş (6102/5-A, 6325/18-A, 6502/73-A, 7036/3). |
| temlikname | 6098/183 | Yazılı şekli 6098/184 düzenliyor. |
| intihal | 5846/35 | Madde izin verilen alıntıyı düzenliyor; kaynaksız alıntı 5846/71'de. |

## Silinen madde (giriş kaldı)

| Sözler | Madde | Neden |
|---|---|---|
| cezai şart | 6098/181 | Kısmi ifanın yanmasını düzenliyor; ceza koşuluna yalnız gönderme yapıyor. |

## Ek okuma

Yazarın eki ilk okumanın gösterdiği eksikleri kapatır. Okuyan aynı ajandır; ölçüt aynıdır.

| Sözler | Okunan madde | Karar |
|---|---|---|
| görevden uzaklaştırma kararı | 657/137, 5393/47 | Onay. Yeni söz; memuru 657/137, belediye organlarını 5393/47 düzenliyor. |
| taksirle adam öldürme | 5237/85 | Onay. Yeni giriş. |
| ölüme bağlı tasarrufun iptali | 4721/557 | Onay. Yeni giriş. |
| hapis cezasının infazının ertelenmesi | 5275/16, 17 | Onay. Yeni giriş; 16 hastalık ve gebelik, 17 hükümlünün istemi. |
| babalık izni | 4857/ek 2, 657/104 | Onay. Memur maddesi eklendi (B fıkrası). |
| süt izni | 4857/74, 657/104 | Onay. Memur maddesi eklendi (D fıkrası). |
| fazla mesai | 4857/41, 657/178 | Onay. Memur maddesi eklendi. |
| engelli kotası | 4857/30, 657/53 | Onay. Memur maddesi eklendi. |
| engelli işçi çalıştırma | 4857/30 | Onay. Ayrı giriş oldu: söz işçiyi anlatıyor. |
| sıra cetveli itiraz | 2004/142, 235 | Onay. İflas maddesi eklendi. |

- 5393/47'yi yazar önerdi, okuyan metinden doğrulayıp ekledi: madde adı kendi metninde kullanıyor ve düzenliyor. Söz bunun için «memurun açığa alınması; açığa alınma» girişinden ayrıldı; o sözler yalnız memuru anlatıyor.

## Üçüncü okuma: başka rejim

51 yeni girişin adresi, kanıtı, süresi ve mercii metne uyuyordu. Yedi girişte kusur, sözün başka rejimi soran sorguda da tutmasıydı: idari para cezası, gizli ayıp zamanaşımı, ayıplı mal ihbarı, davaya cevap (iki giriş), idari temyiz, idari davaya cevap. Yedisi de düzeldi.

## Dördüncü okuma: `yalin`

Rejimi açık uçlu olan sözde `haric` listesi tamamlanamıyor; her okuma yeni bir özel kanun buluyordu. `yalin: true` taşıyan girişte, sorguda girişin kendi sözcükleri, 30 genel soru sözcüğü ve durak sözcükleri dışında tek sözcük varsa sözlük susar. 23 girişte var:

| Giriş (ilk söz) | Madde |
|---|---|
| genel kurul kararının iptali | 6102/445 |
| tasarrufun iptali davası süresi | 2004/284 |
| temyiz süresi hukuk | 6100/361 |
| idari temyiz süresi | 2577/46 |
| cevap dilekçesi süresi | 6100/127 |
| idari davaya cevap süresi | 2577/16 |
| istinafa cevap süresi | 6100/347 |
| temyize cevap süresi | 6100/366, 347 |
| davaya cevap süresi iş günü | 6100/127, 317 |
| ayıplı mal ihbarı | 6502/8, 6102/23, 6098/223 |
| gizli ayıp zamanaşımı | 6098/231 |
| konutta gizli ayıp zamanaşımı | 6098/244, 6502/12 |
| on yıllık zamanaşımı | 6098/146 |
| ihbar süresi | 4857/17 |
| ödeme emrine itiraz | 2004/62 |
| uzaklaştırma kararına itiraz | 6284/9 |
| koruyucu tedbir kararına itiraz | 6284/9 |
| idari para cezasına itiraz | 5326/27 |
| mirasın reddi süre | 4721/606 |
| sgk idari para cezasına itiraz | 5510/102 |
| çevre idari para cezasına itiraz | 2872/25 |
| gümrük idari para cezasına itiraz | 4458/242 |
| kvkk idari para cezasına itiraz | 6698/18 |

Bedeli: tanımadığı sözcükte doğru sorgu da yanıtsız kalır. Örnek: «tapu iptal davasına cevap süresi», «araçta gizli ayıp zamanaşımı», «6 aylık işçi ihbar süresi», «kocama uzaklaştırma kararına itiraz». Susan sorgu yanlış madde göstermez; arama sözlüksüz sürer.

Üçüncü okumada yanlış süre ya da merci veren 33 sorgunun hepsi artık doğru yanıt veriyor ya da susuyor.

## Yayından önce düzelenler

| Giriş | Yanlış yanıt verdiği sorgu (artık vermiyor) | Kanunun söylediği | Çare |
|---|---|---|---|
| **mirasın reddi süre; reddi miras süre** (4721/606: üç ay) | «mirasın hükmen reddi süresi», «borca batık tereke mirasın reddi süresi» | Ödemeden aciz açıkça belliyse miras reddedilmiş sayılır (4721/605); üç aylık süre bunun için değil | `yalin: true` |
| (aynı giriş) | «mirasın reddinin iptali davası süresi» | Altı ay (4721/617) | aynı |
| **çevre idari para cezasına itiraz** (2872/25: 30 gün, idare mahkemesi) | «çevreyi kirletme idari para cezasına itiraz», «çevre temizlik idari para cezasına itiraz» | Kabahatler Kanunu'ndaki çevreyi kirletme (5326/41): 15 gün, sulh ceza (5326/27) | `haric: [imar]` yerine `yalin: true` |
| (aynı giriş) | «çevre idari para cezası ödeme emrine itiraz» | 15 gün (6183/58) | aynı |
| sgk; gümrük; kvkk idari para cezasına itiraz (5510/102; 4458/242; 6698/18) | «… idari para cezası ödeme emrine itiraz» | 6183/58 (SGK'de ayrıca 5510/88) | `yalin: true` |
| kamu alacağı ödeme emrine itiraz (6183/58) | «kamu bankası alacağı ödeme emrine itiraz» | Genel icra: 2004/62, yedi gün | `haric: [banka]` |
| zımni ret (2577/10, 11) | «ihale şikayet zımni ret» | On gün içinde itirazen şikâyet (4734/55) | `haric: [ihale]` |
| sınır dışı kararına itiraz (6458/53) | «deport giriş yasağı kararına itiraz» | Giriş yasağı ayrı bir karar (6458/9) | `haric`e `yasak` |

## Bilerek bırakılanlar

Giriş onaylı ve yalın sorguda doğru. Şu sorgularda yanlış ya da eksik kalır:

- idari davaya cevap süresi (2577/16): «idarenin cevabına karşı idari dava süresi» 30 gün gösteriyor; idare mahkemesinde dava açma süresi 60 gün (2577/7). «Dava açma süresi» yazılınca susuyor. Sebep genel sözcüklerdeki «karşı»; çıkarılırsa «ödeme emrine karşı itiraz» gibi olağan sorgular da susar.
- cevap dilekçesi süresi (6100/127): «cevaba cevap dilekçesi süresi» 6100/136'da; süre aynı, iki hafta
- ödeme emrine itiraz (2004/62): kambiyo takibinde itiraz icra mahkemesine, beş gün (2004/168); sorguda yalnız «icra mahkemesi» yazılırsa ayrılmıyor
- kira artış, kira tespit (6098/344): SGK taşınmazı (5502/35), belediye toptancı hali (5957/11)
- mola: `haric` «sürücü»yü tanıyor, «şoför»ü tanımıyor (2918/49)
- takdiri indirim (5237/62): fazla mesai ya da tazminatta indirim
- mobbing (6098/417): sorguda «memur» yerine «kamuda», «öğretmene» yazılırsa
- uzaklaştırma kararı (6284/5): lise, yurt, işten uzaklaştırma. Karara itiraz sorgusu susuyor.
- görevden uzaklaştırma kararı: il özel idaresi (5302/34), genel kolluk (7068/28)
- hapis cezasının infazının ertelenmesi: çocuğu hasta kadın hükümlü (5275/16-A), mahkemece erteleme (5275/17-A)
- kamulaştırmasız el atma: 2942/geçici 6 yalnız 9/10/1956 – 4/11/1983 arasını kapsar

`haric` şu sorgularda doğru yanıtı da susturur:

- haczedilemeyen mal: `kamu`. 2004/82 Devlet mallarını da sayıyor.
- iş mahkemesinde cevap süresi: `günü` («cevap süresinin son günü»)
