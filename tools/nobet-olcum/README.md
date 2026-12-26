# Kaynak nöbeti ölçümü (ağsız)

Kaynak nöbetinin karşılaştırmasını (`gateway/src/uyum/nobet.ts`, `kanunuKarsilastir`) gerçek kanun metinlerinde ölçer. Ağa çıkmaz, bulut kaynağı kullanmaz, kanun metni yazdırmaz. Veri git dışıdır
(`tools/arsiv-olcum/.durum/maddeler.json`); worktree'de bulunmadığı için ana kopyadaki yeri mutlak yolla verilir. Kural ya da karşılaştırma değişince koşulur.

```
node tools/nobet-olcum/alinti.mjs --durum <mutlak tools/arsiv-olcum/.durum yolu>
```

| Satır | Anlamı | 25 Aralık 2026 |
|---|---|---|
| alıntı | dönebilen kuralların alıntılarından, gösterdiği maddede bulunanlar | 277/277 (10 kanun, 67 madde) |
| dipnot kayması | kanunun bütün dipnotları bir kayınca değişmiş görünen madde | 67 maddede 0 (21'inde toplam 45 dipnot var) |
| sayı değişikliği | maddelerdeki her sayı tek tek bir artırılınca izi değişenler | 1156'da 1156 |
| süre | bir kanunun karşılaştırılması; en uzun kanun 6102 (≈ 928 bin karakter) | 5411'de 18 ms; 6102'de 4 maddeyle 33 ms, 14 maddeyle 111 ms |

Dipnot kayması satırı 0'dan büyükse o madde her dipnot eklenişinde boş uyarı verir; maddenin adı yazılır. Kataloğa yeni kanun girince ilk buna bakılır.

Bulunamayan alıntı kural kimliği, madde ve nedeniyle yazılır; o zaman ya da ilk üç satırın biri tutmazsa çıkış kodu 1'dir.

**Göstermediği:** Görüntü 15 Aralık 2026 tarihlidir. Kanunun tam metni maddelerin kenar başlıklarıyla birleştirilmesinden kurulur, kaynağın canlı metni değildir: bölüm başlıkları ve sondaki dipnot listesi yoktur.
Canlı metinle ilk karşılaşma ilk gece turudur.
