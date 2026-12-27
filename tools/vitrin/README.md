# Tanıtım filmi

81 saniyelik tanıtım filmini kodla üretir: görüntü tuvalde çizilir, müzik ve efektler hesaplanır, kurulu Chrome kodlar (WebCodecs), MP4'ü bu dizin birleştirir. Paket, hazır ses ve ağ kullanılmaz.

```bash
node tools/vitrin/film.mjs --yazi <dizin> --cikti film.mp4          # tam boy, 1920×1080
node tools/vitrin/film.mjs --yazi <dizin> --kare 19 kare.png        # tek kare
node tools/vitrin/film.mjs --yazi <dizin> --levha 14 17 0.2 l.png --olcek 0.33   # zaman levhası
node tools/vitrin/denetle.mjs --film film.mp4 --kareler kareler     # bitmiş dosyayı ölçer
node --test tools/vitrin/film.test.mjs                              # Chrome gerekmez
```

`--yazi` dizininde `BigShoulders-Bold.ttf`, `InstrumentSans-Bold.ttf` ve `InstrumentSans-Regular.ttf` bulunur (ikisi de SIL Open Font License). Yazı tipi ve film depoya girmez.

| Dosya | İş |
|---|---|
| `cizelge.mjs` | Tek zaman çizelgesi: hareketler, yazılar, kamera ve bunlardan türeyen ses olayları |
| `sahne.mjs`, `kitap.mjs` | `ciz(ctx, t)`: raf, ciltler, sayfalar; aynı `t` hep aynı kareyi verir |
| `ses.mjs` | Kanun tınısı (Karplus–Strong), ezgi, efektler, karışım |
| `mp4.mjs` | H.264 ve AAC'yi tek dosyada birleştirir, `moov` başta |
| `chrome.mjs`, `sayfa.mjs` | Başsız Chrome ve içinde çalışan taraf |

Filmdeki tarihler, alıntı, karar numaraları, madde numaraları ve 6698 m. 9'un değişiklik kaydı sunucunun 27 Aralık 2026'da verdiği yanıtlardan alınmıştır. Metin değişirse önce yanıt yeniden alınır.
