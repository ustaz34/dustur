# Proje aboneliği: değişiklik okuyucusunun ölçümü (27–28 Aralık 2026)

Abonelik, Resmî Gazete'de çıkan bir metinden «hangi düzenlemenin hangi maddesi değişti» sorusunun yanıtını okur. Bu belge o okumanın ne kadar doğru olduğunu yazar. Kaynak kod: `gateway/src/gazete/`; bildirim Worker'ı: `gateway/kaplar/bildirim/`.

## Nasıl ölçüldü

- **Kapalı küme.** Metinler sabit bir tohumla seçildi. Doğru yanıtları, kodu ve kodun sonucunu görmeyen iki okuyucu birbirinden ayrı çıkardı; ayrıldıkları yer metinden çözüldü. Okuyucular yapay zekâ ajanıdır, hukukçu değildir.
- **Bir kez.** Her küme bir kez koşuldu. Sonucu görülen küme açılmış sayılır: onarım ondan sonra yapılırsa yeni bir kümeyle ölçülür.
- **«Sessiz kaçan».** Değişen madde haberde yoksa ve haber «madde anlaşılamadı» da demiyorsa. En kötü hata budur, kabul sınırı sıfırdır.

## Birinci küme: 12 değiştiren kanun, 30 Anayasa Mahkemesi kararı

| Ölçüt | Sınır | Sonuç |
|---|---|---|
| Değişen kanunların bulunması | tamamı | 90/90 |
| Değişen maddeler | en az %98, sessiz kaçan 0 | 194/196; biri «anlaşılamadı», **biri sessiz kaçtı** |
| Değişmediği hâlde bildirilen kanun | en çok %5 | 0 |
| İptal kararlarının yakalanması | tamamı | 10/10 |
| İptalden etkilenen düzenlemeler | tamamı | 14/14, **fazladan 1** |
| İptal edilen maddeler | sessiz kaçan 0 | 24/25; **biri sessiz kaçtı** |
| Ret kararından yanlış alarm (20 karar) | 0 | 0 |

**Tutmadı:** iki madde sessizce kaçtı, bir kararda da yanlış kanun yazıldı. Okuyucular onarıldı, ikinci bir küme kuruldu.

## İkinci küme: başka 8 değiştiren kanun, başka 30 Anayasa Mahkemesi kararı

Kararlar 27 Aralık'ta, kanunlar 28 Aralık'ta 00.06'da koşuldu. Kanunlarda iki okuyucu 200 madde kaydının 200'ünde aynı yanıtı verdi. **İki yarı da tuttu.**

| Ölçüt | Sınır | Sonuç |
|---|---|---|
| Değişen kanunların bulunması | tamamı | 65/65 |
| Değişen maddeler | en az %98, sessiz kaçan 0 | 200/200, sessiz kaçan 0 |
| Değişmediği hâlde bildirilen kanun | en çok %5 | 0 |
| İptal kararlarının yakalanması | tamamı | 14/14 |
| İptalden etkilenen düzenlemeler | tamamı | 20/20, fazladan 0 |
| İptal edilen maddeler | sessiz kaçan 0 | 26/28; kalan ikisi (ek cetvel) «madde anlaşılamadı» diye bildirildi, sessiz kaçan 0 |
| Ret kararından yanlış alarm (16 karar) | 0 | 0 |

## Kaç «ilgili olabilir» kaydı çıkar

Örnek bir e-ticaret aboneliği (KVKK m.9, elektronik ticaret kanunu, Mesafeli Sözleşmeler Yönetmeliği, iki konu, bir kurul) Aralık 2026'nın arşivdeki 216 kaleminin **başlıklarıyla** denendi: 2 olası kayıt, 0 kesin. Sınır ayda 5'tir. Metinler okununca, izlenen kanuna dayanan yönetmelik ve tebliğler de eklenir; sayı artabilir.

## Gazete listesinin yanlış alarmı

Bir günün listesinde tanınmayan bağlantı varsa gün «eksik okundu» sayılır. 28 Aralık'ta sekiz gerçek sayı okundu (18 Aralık 2026, 28 Aralık 2026, 8 Mayıs 2023 ile mükerreri, 31 Aralık 2025 ile üç mükerreri; 95 kalem): hiçbirinde boş yere uyarı çıkmadı.

## Bilinen eksikler

- Yönetmelik, tebliğ ve kurul kararlarının gerçek metinlerle baştan sona ölçümü (Aralık 2026'dan önceden seçilmiş 10 gün, 86 metin) bitmedi. O güne kadar bu türlerin haberini deneme sayın.
- Yalnız başlığı okunabilen (gövdesi resim olan) kalemde değişen madde bilinmez; haber «metni okunamadı» der.
- Değişiklik yönetmeliği çoğu kez dayandığı kanunu yazmaz. İzlemek istediğiniz yönetmeliği adıyla ayrıca ekleyin.
- Anayasa Mahkemesi okuyucusunda iki ender cümle kalıbı yanlış okunur: aynı bentte hem ret hem, başka bir düzenlemenin adını anan sınırlı iptal; «… maddesinde öngörülen …, … maddesinden yararlanan … yönünden» biçiminde iki kanunlu sınır. Elle okunan 36 kararın hiçbirinde görülmediler.
- Haber alıntıdır. İşlem yapmadan önce resmî bağlantıdaki metni okuyun.
