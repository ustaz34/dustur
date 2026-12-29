# Katkı

Hata bildirimi, düzeltme ve yeni kaynak önerisi için teşekkürler. Belgeler, kod yorumları ve commit iletileri Türkçedir.

## Kurulum ve testler

Node.js 24.15.0 (`.nvmrc`) gerekir; Python testleri için [uv](https://docs.astral.sh/uv/).

```sh
cd gateway
npm ci
npm test                          # tip denetimi ve vitest

cd ../adapters-tr
uv sync --locked
uv run --locked pytest
uv run --locked python ../sources/validate.py
```

Tek dosya koşturmak için: `gateway/` içinde `npx vitest run test/<ad>.test.ts`, `adapters-tr/` içinde `uv run --locked pytest tests/<ad>.py`. Kabul betiğinin testleri: `uv run --locked pytest ../tools/kabul`.

Testler hiçbir canlı siteye istek atmaz; yeni test de atmamalıdır. Test verisi yapaydır ya da kişisel veriden arındırılmıştır (`docs/kurulum.md` §C.2).

`gateway/src/uretilen/` ve `contract/araclar.json` elle düzenlenmez. Kaynağını değiştirince üreten komutu koşturup sonucu da commit edin: `npm run manifest`, `npm run kurallar`, `npm run sureler`, `npm run uyum-proje`, `npm run araclar-sozlesme`. CI güncel olup olmadıklarına bakar.

## Yeni kaynak

Kod yazmadan önce bir konu (issue) açın ve şunları yazın:

1. `robots.txt` okuyacağımız yolu yasaklıyor mu? Yasaklıyorsa kaynak eklenmez.
2. Sitenin kullanım koşulu ne diyor? Giriş, e-imza ya da CAPTCHA isteyen site eklenmez.
3. Site kaç saniyede bir isteği rahat kaldırır? Hız manifeste yazılır.
4. Sayfalarda kişi adı ya da başka kişisel veri var mı?

Sonra `sources/<kimlik>.yaml` manifesti `durum: olculecek` ile eklenir. Kaynak ancak ölçüm raporu (`docs/olcum/`) ve onaylı izin belgesiyle (`docs/izinler/`) `aktif` olur; `sources/validate.py` bunu denetler.

## Yeni uyum kuralı

Kural `kurallar/` altında bir YAML dosyasıdır; biçimi [`kurallar/README.md`](kurallar/README.md) anlatır. Dayanağı maddesiyle yazılır, alıntı resmî metinden birebir alınır, yanına bağımsız inceleme notu konur. Kaynağı gösterilemeyen kural eklenmez.

## PR göndermeden önce

- Küçük ve tek konulu tutun; değişen davranışın testini ekleyin.
- Anahtar, hesap kimliği, kendi `workers.dev` adresiniz, e-posta ya da gerçek kişi adı koymayın.
- TLS doğrulamasını kapatan hiçbir ayar kabul edilmez; CI tarar.

Kod yorumlarında ve manifestlerde `superpowers` dizinine giden yollar görürsünüz: projenin yayımlanmayan iç tasarım notlarıdır, bu depoda yoktur ve gerekmez.

Katkınız deponun lisansıyla ([PolyForm Noncommercial 1.0.0](LICENSE)) yayımlanır.
