# Kaynak nöbeti ölçümü (ağsız)

Kaynak nöbetinin karşılaştırmasını (`gateway/src/uyum/nobet.ts`, `kanunuKarsilastir`) gerçek kanun metinlerinde ölçer. Ağa çıkmaz, bulut kaynağı kullanmaz, kanun metni yazdırmaz. Veri git dışıdır
(`tools/arsiv-olcum/.durum/maddeler.json`); worktree'de bulunmadığı için ana kopyadaki yeri mutlak yolla verilir. Kural ya da karşılaştırma değişince koşulur.

```
node tools/nobet-olcum/alinti.mjs --durum <mutlak tools/arsiv-olcum/.durum yolu>
```

| Satır | Anlamı | 27 Aralık 2026 |
|---|---|---|
| alıntı | dönebilen kuralların ve süre dosyalarının alıntılarından, gösterdiği maddede bulunanlar | 321/321 (19 kanun, 98 madde; 44 alıntı ve 31 madde süre dosyalarının) |
| ilk okuma | metni, kuralın yazıldığı metin (`metin_sha256`) olan maddeler | 98 maddenin 98'i |
| ilk okuma, dipnotlar kaymış | kanunun bütün dipnotları nöbet onu ilk kez karşılaştırmadan önce bir kaymışsa aynı kalanlar | 98 maddenin 95'i (kalan üçü uyum kurallarının: 5651 m.6 ve m.8, 6102 m.65) |
| sonraki okuma, dipnotlar kaymış | aynı kayma ilk karşılaştırmadan sonra olursa aynı kalanlar | 98 maddenin 98'i |
| sayı değişikliği | maddelerdeki her sayı tek tek bir artırılınca izi değişenler | 1702'de 1702 |
| satır | bütün kanunlar okunduktan sonraki D1 satırı | işaretsiz 21,4 KB, her kural her maddesiyle işaretliyken 36,0 KB (D1'in satır sınırı 2 MB) |
| süre | bir kanunun karşılaştırılması; en uzun kanun 6102 (≈ 928 bin karakter) | 19 kanunun hepsi 100 ms'nin altında; 6102'de 14 maddeyle 270 ms (makine yüklüyken) |

Farklı görünen madde adıyla yazılır. «İlk okuma» satırında çıkan madde ilk gece boş yere işaretlenir, ona dayanan süre için `hesapla` tarih vermez; «sonraki okuma» satırında çıkan madde her dipnot eklenişinde boş uyarı verir. Kataloğa yeni
kanun girince ilk bunlara bakılır. Dipnotların ilk karşılaştırmadan önce kaymış olması ayrı satırdır: yerinde kaldırılmış bir sayı durabilecek dipnot (`(…)[18] kişi`) bilerek kaymış sayılmaz (`gateway/src/hesap/madde-izi.ts`).

Bulunamayan alıntı kural kimliği, madde ve nedeniyle yazılır. Alıntı, ilk okuma, sonraki okuma ya da sayı değişikliği tutmazsa çıkış kodu 1'dir.

**Göstermediği:** Görüntü 15 Aralık 2026 tarihlidir. Kanunun tam metni maddelerin kenar başlıklarıyla birleştirilmesinden kurulur, kaynağın canlı metni değildir: bölüm başlıkları ve sondaki dipnot listesi yoktur.
Canlı metinle ilk karşılaşma ilk gece turudur.
