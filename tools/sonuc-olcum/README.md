# Sonuç türü ölçümü (ağsız)

`gateway/src/sonuc-turu.ts` etiketini gerçek kararlarda ölçer (kabul ölçütü K1: daha önce bakılmamış 100 kararda yanlış ≤ 5, doğru ≥ 90; kalanı `okunamadi`). Ağa çıkmaz, bulut
kaynağı kullanmaz; ekrana karar metni yazmaz, yalnız sayı ve kimlik basar. Veri git dışıdır (`tools/arsiv-olcum/.durum/`).

```
node tools/sonuc-olcum/ornek.mjs --durum <.durum dizininin mutlak yolu> --tohum 20261225 --adet 100 --bakilmis <dosya | kimlik,kimlik…> [--cikti <dizin>]
node tools/sonuc-olcum/ornek.mjs --tohum 20261225 --karsilastir [--cikti <dizin>]
node tools/sonuc-olcum/ornek.mjs --durum <…> --dagilim
```

1. **Seçim.** Mahkemeye göre sabit pay (`PAY`), mahkeme içinde yıla göre orantılı; aynı tohum hep aynı kararları seçer. `--bakilmis` kararları dışarıda bırakır (birden çok kez
   verilebilir): kural geliştirilirken bakılan karar ölçüme giremez. Yeni kural yazacaksanız önce örneği seçin, kuralı örneğin dışındaki kararlarda geliştirin.
2. **Dosyalar** (`--cikti`, varsayılan `tools/arsiv-olcum/.durum/karsi-gorus/k1/`, git dışı): `<tohum>-kesit.txt` okunacak hüküm kesitleri (kişi adlarının çoğu ◼; yaygın bir sözcükle aynı
   yazılan ad açık kalabilir), `<tohum>-etiket.txt` betiğin etiketleri, `<tohum>-kimlik.txt` sıra no, kimlik ve katman. Kesit gerçek karardır: rapora, teste, sohbete kopyalanmaz. `--cikti`
   yalnız bir `tools/arsiv-olcum/.durum/` dizininin altında olabilir (git'in yok saydığı tek yer; bağlar çözülerek bakılır), `--tohum` yalnız rakamdır. Denetimin testi:
   `node --test tools/sonuc-olcum/ornek.test.mjs`. Kesitin altında, kesitin dışında kalan büyük harfli hüküm sözleri (en çok son 12'si) kısa bağlamıyla yazılır: gövdede ayrı bir hüküm
   onanmış ya da reddedilmiş olabilir; aktarılan önceki kararın sözü ise sayılmaz.
3. **Okuma.** `etiket.txt` açılmadan bütün kesitler okunur ve `<tohum>-elle.txt`ye satır başına `<sıra no> <tür>` yazılır.
4. **Karşılaştırma.** Aynıysa doğru; betik `okunamadi` dediyse okunamadı; değilse yanlış.

**Okuma kuralı** modülün başındaki tür tanımlarıdır. Karışabilecek yerler:

- Türü olmayan sonuç (ilk derecenin kabulü ve kısmen kabulü) elle `kabul` yazılır; betiğin `okunamadi`sı bu durumda «doğru» değil «okunamadı» sayılır.
- Bir hüküm onanıp ya da temyizi esastan reddedilip öbürü bozulduysa `karma`; istemi süre, kesinlik ya da yetki yüzünden reddedilen taraf sonucu değiştirmez.
- Yargıtay kararı bozup davayı kendisi bitirdiyse, yönü ne olursa olsun `karma` (davanın reddi de, feshin geçersizliği ve işe iade de).
- Ek kararın bozularak kaldırılması, asıl hüküm hakkında bir sonuç varsa sayılmaz: yalnız o sonuç yazılır.
- Dosyanın geri çevrilmesi ve iadesi `usul`dür; «iade edilmek üzere … gönderilmesine / tevdiine» ve «geri gönderilmesine» yazımı da. Başka bir yere gönderme ve tevdi `gonderme`dir.
  Görüş eksiği için ek tebliğname düzenlensin diye Başsavcılığa yollanan dosya da `gonderme`dir («iadesi» Daireye dönüştür); tebliğ ya da dilekçe eksiği için mahalline dönen dosya, ek
  tebliğname de istense, `usul`dür.
- Esasa girilmeden verilen ret AYM norm denetiminde `usul`, ilk derecede ve Danıştay'da `ret`tir (görevsizlik `gonderme`).

`--dagilim` yerel verinin bütününde katman başına etiket dağılımını ve karar başına süreyi basar. Yerel veri arşivin rastgele bir örneği değildir: yüzdeler yalnız bu verinindir. Bölge idare
mahkemesi ve bölge adliye mahkemesi ceza dairesi kararı yerel veride yoktur; o kurallar gerçek kararda ölçülmedi.

Bu ölçümü ajan okur; hukukçu onayı değildir.
