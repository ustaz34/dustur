# Makale araması ölçümü (K6), 25 Aralık 2026

Soru: Toplanan künye listesinde, sık sorulan hukuk konularına ilgili makale çıkıyor mu? Ölçüt ölçümden önce yazılmıştı: 20 konunun en az 15'inde ilk 5'te ilgili makale; saklanan hiçbir kayıtta özet yok.

## Sonuç

| Ölçüt | Hedef | Ölçülen | Hüküm |
|---|---|---|---|
| İlk 5'te ilgili makalesi olan konu | ≥ 15/20 | 19/20 | tuttu |
| Özet taşıyan kayıt | 0 | 0 / 11.034 | tuttu |

İlk sıradaki makale 18 konuda ilgili. Dönen 74 makalenin 55'i ilgili.

## Nasıl ölçüldü

- **Liste canlı depo değildir.** Kapının toplama kodu (`57573c87`) bir geliştirme makinesinde gerçek Crossref ve DOAJ'a karşı koşuldu: 155 saniye, 11.034 kayıt, 56 dergi, eksik dergi yok. Düzeltilmiş sürüm (`f1a9cbf1`) 139 saniyede kayıt kaydına aynı listeyi verdi. Canlıda o gün depo yoktu.
- **Arama** kapının kendi koduyla yapıldı (`gateway/src/doktrin/ara.ts`).
- **Konular** 24 Aralık'ta, liste oluşmadan önce donduruldu; sonuca bakıp konu ya da ayar değiştirilmedi.
- **Puanlama** bağımsız bir ajanındır: yalnız başlıkları gördü, hedef sayıyı bilmiyordu, kararsız kaldığını ilgisiz saydı. Hukukçu değerlendirmesi değildir.

## Boş kalan konu

«Ziynet alacağı» hiç makale döndürmedi. Listede başlığında «ziynet» geçen iki makale var; arama iki sözcüklü konuda başlıkta iki ayrı eşleşme istediği için onları vermedi. Değişiklik bu 20 konuyla ayarlanmaz, yeni bir konu kümesi ister.
