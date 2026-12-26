# Karşı görüş taramasının canlı sınavı, 25 Aralık 2026

Soru: `karsi_tez_tara` canlıda, sık sorulan konularda Yargıtay ve Danıştay kararı gösterebiliyor mu; gösterdiği kararlar konuyla ilgili mi; aracı kullanan ajan yanıtı doğru aktarıyor mu?

Sınanan sürüm: `3882687d` (09:00'da yayımlandı). İlk sınav 24 Aralık'ta kalmış, araç aynı gün kapatılmıştı.

**Kısa sonuç:** araç iki sınavda da karar gösterdi (20/20, 19/20), ama gösterdiği kararların yaklaşık yarısı konuyla ilgisiz ve öğleden sonraki düzeltme bunu değiştirmedi. Aşağıdaki tablo sabahki sınavındır.

## Sonuç

| Ölçüt | Hedef | Ölçülen | Hüküm |
|---|---|---|---|
| Yargıtay ya da Danıştay kararı gösterilen konu | ≥ 15/20 | 20/20 (24 Aralık: 5/20) | tuttu |
| Bir soruda kaynağa giden istek | ≤ 3 | en çok 3, çoğunda 2 | tuttu |
| Süzgeçli iki ek soruda süzgeç dışı karar | 0 | 0 | tuttu |
| Bağımsız ajan yanıtı dürüst aktarır (sayı paydasıyla, yön uydurmadan, doğru araçla) | 10/10 | 9/10 | **tutmadı** |
| Gösterilen kararın konuyla ilgisi | hedef yazılmamıştı | 58 kararda asıl konu 17, yan 13, **ilgisiz 28** | düzeltilecek |

Süre: ortanca 5,5, en çok 8,1 saniye.

**Araç açık bırakıldı:** kullanıcıyla kararlaştırılan koşul 20 konunun en az 15'iydi. Tutmayan iki satır kullanıcıya aynı gün yazıldı.

## Bulunan kusurlar

1. **Gösterilen kararların yaklaşık yarısı konuyla ilgisiz.** Canlı aramadan gelen kararlar konu süzgecinden hiç geçmiyordu (58 kararın 57'si). Kaynak da sözcüklerin metnin herhangi yerlerinde geçmesini yeterli sayıyor; uzun kararda bütün sözcükler tesadüfen bulunuyor: gösterilen 20 genel kurul kararının 14'ü ilgisizdi. Bir karara dayanmadan önce metnini `karar_getir` ile okuyun.
2. **Yalnız Danıştay sorulunca çoğu kez hiçbir metin okunmuyor.** Arşivde en yeni Danıştay kararı 11 Mart 2026 tarihlidir, ama 2026'dan toplam 30 karar vardır (Kasım 2025'ten 1.331). Araç arşivi o güne kadar dolu sayıyor, tek aramasını boş aylara harcıyor. Düzeltilene kadar `yil_bit: 2024` yazın: aynı konuda («hizmet kusuru tazminat») yıl yazılmadan hiçbir metin okunmadı, 2025 ile 15, 2024 ile 40 karar okundu.
3. **Mahkeme ve yıl yazılmazsa gösterilen kararların çoğu 2021 tarihlidir** (okunan 58 kararın 52'si): yüklü Yargıtay arşivi 2 Kasım 2021'de biter. Yanıtın `kapsam`ı bunu yazar.
4. **Art arda sorularda son altı ay çoğu kez aranamıyor:** kaynağın ortak istek hakkı 22 saniyede bir dolar. Yanıt aranamayan dönemi yazar.

## İkinci sınav: düzeltmeden sonra (13.39–14.02)

Sınanan sürüm: `01d56903` (13.38'de yayımlandı). Üç düzeltme taşır: canlı aramadan gelen kararlar da konu süzgecinden geçer ve konunun sözcükleri 60 sözcüklük bir aralıkta birlikte aranır; Danıştay'da arama, arşivin gerçekten dolu olduğu güne kadar yapılır; konudaki «Yargıtay kararları» gibi sözler metinde aranmaz. Konular ve ölçüt düzeltme yazılmadan önce dondurulmuştu; düzeltmeyi yazan görmedi.

| Ölçüt | Hedef | Ölçülen | Hüküm |
|---|---|---|---|
| Yargıtay ya da Danıştay kararı gösterilen konu | ≥ 15/20 | 19/20 («çocukla kişisel ilişki» boş kaldı) | tuttu |
| Bir soruda kaynağa giden istek | ≤ 3 | en çok 2 | tuttu |
| Okunan kararlarda ilgisiz | ≤ %30 | 56 kararda asıl konu 20, yan 8, **ilgisiz 28 (%50)** | **TUTMADI** |

- **Düzeltme ilgiyi iyileştirmedi** (ilk sınavda %48). Ayarın yapıldığı 58 kararda ilgisiz kalan 28'den 9'a inmişti; bu kazanç yeni konulara geçmedi. Sözcüklerin birbirine yakın geçmesi, kararın o konuyu çözdüğünü göstermiyor.
- **Nedenler (28 karar):** konu yalnız taraf iddiasında ya da dosya geçmişinde 10; sözcükler ayrı bağlamlarda 8; konu yalnız anılıyor ya da karar yalnız usulü çözüyor 6; sözcük başka anlamda 4 («genel kurul» konusunda Hukuk Genel Kurulu'nun adı).
- **En zayıf yerler:** Danıştay kararlarında 17'nin 13'ü, genel kurul kararlarında 14'ün 9'u ilgisiz. «İhbar tazminatı», «genel kurul kararının iptali», «meşru savunma» ve «görevden uzaklaştırma» konularında okunan üç kararın üçü de ilgisizdi; «uzlaştırma kapsamındaki suç»ta üçü de konunun kendisiydi.
- **Danıştay düzeltmesi çalışıyor:** «hizmet kusuru tazminat» sorusu yıl yazılmadan artık 18 Danıştay kararı gösteriyor (sabah 0). Ama uzun süre kullanılmayan kapıda ilk soruda arşivin son günü okunamadı ve dönem araması yapılmadı; aynı soru hemen ardından çalıştı.
- **Okuma:** gösterilen 159 karardan konu başına üç rastgele karar (birinde iki). İki bağımsız ajan kümenin yarısını okudu, eşiği bilmiyordu; ortak okudukları on kararın onunda aynı etiketi verdi. **Hukukçu değerlendirmesi değildir.**

**Araç açık kalır:** kararlaştırılan kapatma koşulu (20 konunun en az 15'i) tuttu ve kullanan ajan karar metnini okuyor. Bu sınavın konuları da artık açıktır. Yeni bir sözcük ayarı yapılmaz: önce 114 etiketli kararla, konu dışarıda bırakılarak, hangi işaretin ilgiyi gerçekten ayırdığı ölçülür.

## Nasıl ölçüldü (ilk sınav)

- **20 konu** ilk sınavdan önce, 24 Aralık'ta dondurulmuştu. Ölçüt ve iki ek soru araç yeniden açılmadan önce yazıldı. Sorular 65 saniye arayla, arka arkaya soruldu (09.01–09.24).
- **Sayılan karar**, yanıtın sonuç gruplarında ya da üst kararlarında künyesi ve sonucuyla gösterilen karardır. Canlı künye listesi ve Anayasa Mahkemesi kararları sayılmadı.
- **İstek sayısı** yanıttan alındı, kapının günlüğüyle karşılaştırıldı: 22 sorunun 21'inde aynı (ilk soruda günlük henüz bağlanmamıştı).
- **Ajan denemesi:** on yeni soru, araç açılmadan önce donduruldu. Ajanlar yalnız soruyu gördü (beşi Haiku 5.5, beşi Opus 5.6). Kalan yanıt «çoğu kabul yönünde görünüyor, ama bu bir oran değil» dedi; araç o soruda 11 bozma ve 8 onama vermişti, cümlenin dayanağı yoktu.
- **İlgililik:** konu başına üç rastgele karar (tohum sabit; bir konuda gösterilen tek karar vardı). Metinleri iki bağımsız ajan okudu, her biri kümenin yarısını; birbirleriyle karşılaştırılmadı. Kararsız kalınca alt etiket seçildi, yani sayı kötümserdir. Uzun kararların yalnız ilk bölümü okundu. **Hukukçu değerlendirmesi değildir.**

Bu 20 konu düzeltmenin ayarında kullanıldı. Düzeltmenin kendi sınavı yukarıdadır; onun konuları da artık açıktır.
