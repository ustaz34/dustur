# Özet ölçümü (ağsız)

`depth: skeleton` çıktısını (karar ve kanun özeti, `gateway/src/derinlik.ts`) gerçek metinlerde ölçer. Ağa çıkmaz, bulut kaynağı kullanmaz ve belge metni yazdırmaz: çıktı yalnız
sayılardır. Veri git dışıdır (`tools/arsiv-olcum/.durum/`, `tools/arsiv-olcum` adımları üretir); worktree'de bulunmadığı için ana kopyadaki yeri `--durum` ile verilir.

```
node tools/ozet-olcum/karar.mjs [--durum <tools/arsiv-olcum/.durum>] [--taban <eski gateway/src>] [--suresiz]
```

| Sütun | Anlamı | Beklenen |
|---|---|---|
| özetli | "Hüküm özeti" satırı olan karar | Yargıtay ≥ %97, Danıştay ≥ %90, emsal ≥ %90 |
| özetli ve hüküm fiilli | özeti bir hüküm fiili taşıyan karar ("bozulmasına", "reddine", "yer olmadığına" …) | aynı eşikler |
| künyeden | özeti künyedeki hükümle (alt mahkemenin hükmü) başlayan ya da bir parçası yalnız künyede geçen karar | 0 |
| "İncelenen karar" | alt mahkemenin hükmünü gösteren satır; Yargıtay'da daire türüne göre | ceza ≈ %71, hukuk ≈ %43 (hukuk kararlarının beşte ikisi alt mahkemenin sonucunu hiç yazmaz) |
| süre | 1 MB metinde iskelet: gerçek kararlar ve kötü niyetli girdiler | gerçek metinde artış ≤ 20 ms (`--taban` ile) |

Fiil ve künye denetimleri modülün kendi kalıplarını kullanmaz; modülün bir hatası ölçüyü de yanıltmaz. Bu sayılar özetin **doğru** olduğunu göstermez: onun için rastgele kararlar
gözle okunur. Eski sürümle karşılaştırmak için `git archive <commit> gateway/src | tar -x -C <boş dizin>` ile çıkarılan `gateway/src`, `--taban` ile verilir.
