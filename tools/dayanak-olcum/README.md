# Dayanak ölçümü (ağsız)

Madde metnindeki değişiklik notlarının (`gateway/src/dayanak/degisiklik-notu.ts`) doğru okunup okunmadığına elle bakmak için. Ağa çıkmaz; mevzuat metni kamuya açık olduğu için basılır, karar metni
okunmaz. Veri git dışıdır (`tools/arsiv-olcum/.durum/maddeler.json`); worktree'de bulunmadığı için ana kopyadaki yeri `--durum` ile verilir.

```
node tools/dayanak-olcum/k3.mjs --tohum <tam sayı> [--durum <tools/arsiv-olcum/.durum>] [--adet 40] [--dipnotlar <json>]
```

- Rastgele 40 kanun ya da KHK maddesinden birer not basar: okunan tarih, tür, kapsam ve numara; altında metnin çevresi (`◆` notun başıdır). Aynı tohum aynı maddeleri verir.
- **Eşik (K3):** 40 notun en az 36'sında tarih, tür ve kapsam doğru. Tutmazsa kural düzeltilir ve **yeni** tohumla yeniden bakılır.
- Kapsamı `belirsiz` olan not ancak metinden gerçekten anlaşılmıyorsa doğru sayılır; sayısı ayrıca yazılır.

**Dipnotlar.** Yerel tohumda dipnot imleri var, tanımları yok. Tanımlar arşivin `belge.kaynak_veri` alanındadır; `--dipnotlar` ile verilince `--adet` kadar dipnot notu da basılır (yarısı ilk notunu
dipnottan alan maddelerden; altında im ve tanım durur) ve iki sayı yazılır: ilk notunu dipnottan alan madde, metnindeki nota ek not alan madde. Dosya `[{"mevzuat_id": "…", "dipnotlar": "…"}]` ya da şu
sorgunun `wrangler d1 execute … --json` çıktısıdır:

```sql
SELECT json_extract(kaynak_veri, '$.mevzuat_id') AS mevzuat_id, json_extract(kaynak_veri, '$.dipnotlar') AS dipnotlar
FROM belge WHERE json_extract(kaynak_veri, '$.dipnotlar') IS NOT NULL
```
