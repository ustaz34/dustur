---
name: atif-denetimi
description: Dilekçe, mütalaa, makale ya da yapay zekâ çıktısı bir taslaktaki kanun ve karar atıflarını tek tek denetleme planı. Kullanıcı bir hukuk metninin kontrolünü istediğinde ya da size atıflı bir metin verildiğinde kullanın.
---

# Taslakta atıf denetimi

## Ne zaman

Elde atıf taşıyan hazır bir metin varken. Metni siz yazıyorsanız ve teslim ediyorsanız `son-kontrol` yeteneği bunu da kapsar. Yeni dayanak aranıyorsa `emsal-karar` ya da `hukuk-arastirma` kullanın.

## Önce sorun

- Metin nereye verilecek, hangi tarafın metni?
- Metindeki olay ne zaman geçiyor? Eski hükme yapılan atıf olay tarihine göre doğru olabilir.
- Yalnız atıflar mı denetlenecek, gerekçe de mi? Söylenmediyse yalnız atıfları denetleyin.

## Düşünme sırası

1. Her atfı, desteklediği cümleyle eşleyin. Denetlenecek olan bu çifttir.
2. Atıf var mı: numara, daire, madde gerçekten böyle mi?
3. Var olan kaynak bugün yürürlükte mi, olay tarihinde hangi metin geçerliydi?
4. Kaynak, cümlenin söylediğini söylüyor mu? Cümle kaynaktan daha geniş ya da daha kesin mi?
5. Alıntı mahkemenin görüşü mü, tarafın iddiası ya da karşı oy mu?
6. Karşı taraf bu atfa ne der: olay farklı mı, karar aşılmış mı?
7. Yanlış atfın yerine ne konabilir ve bu değişiklik savı ayakta tutuyor mu?

## Araç sırası

- Adım 2: `kunye_dogrula(metin:"… TBK m. 344 uyarınca … Yargıtay 3. HD 2024/1234 E., 2024/5678 K. …")`. Metni olduğu gibi verin, atıfları kendiniz ayıklamayın. `butce_asildi` alanlar işlenmemiştir, onları yeniden sorun. `ayiklanamayan_atif_olasi` uyarısı varsa kalan atıfları («aynı Kanunun … maddesi») bulup açık biçimde sorun.
- Adım 2, sonuç: `var` ve `kunye_eslesir` ikisi de `true` ise kaynak vardır. Biri `false` ise atıf yanlıştır, nedeni `hata_kodu` alanındadır. `bilinmiyor` ne «var» ne «yok» demektir.
- Adım 3: `yururlukte` değeri `mulga` ise hüküm kalkmıştır; `bilinmiyor` ise yürürlükte olduğu doğrulanmamıştır, maddenin metnini açın. Olay eskiyse `mevzuat-degisikligi` planına geçin.
- Adım 4: `toplu_sorgu(belgeler:[{ad:"m344",tr_uri:"tr://kanun/6098/m344"},{ad:"karar1",kimlik:"bedesten:123456789",sorgu:"kira bedeli"}])`. Adresin sonuna fıkra da yazılırsa (tr://kanun/6698/m9/f5) madde yine tam döner, not o fıkranın metnini verir; fıkra yoksa `fikra_yok` uyarısı gelir. Fıkraları numarasız kanunda (TBK, TMK) sayım kesin değildir, metinden siz bakın.
- Adım 5: `kunye_dogrula(atiflar:[{tur:"karar",mahkeme:"Yargıtay",daire:"3. Hukuk Dairesi",esas_no:"2024/1234",karar_no:"2024/5678",alinti:"alıntının kendisi"}])`. `alinti_eslesir` sözün metinde geçtiğini gösterir, kimin sözü olduğunu göstermez.
- Adım 7: `mevzuat_ara(ifade:"kira bedelinin belirlenmesi")` ve `karar_ara(metin:"\"kira tespit davası\"")`. Bulduğunuz «önerilen»dir; metnini okumadan taslağa koymayın.

## Son denetim

- Metindeki atıf sayısı ile çizelgenizdeki satır sayısı aynı mı?
- «Destekliyor» dediğiniz her kaynağın metnini açtınız mı?
- Önerdiğiniz yeni atıflar da `kunye_dogrula` aracından geçti mi?
- `dogrulama_kaynagi` değeri `arsiv` olan sonuç için canlıda doğrulanmadığı yazıldı mı?
- Kullanıcının gerekçesini ve istemini değiştirmediğinizden emin misiniz?

## Çıktı

1. Kısa sonuç, paydasıyla: kaç atıftan kaçı doğrulandı, kaçı yanlış, kaçı doğrulanamadı.
2. Çizelge, sorunlular üstte: atıf, durum, cümleyi destekliyor mu (evet, kısmen, hayır, okunmadı), yapılacak iş, `resmi_link`.
3. Önerilen düzeltmeler, eski ve yeni cümle yan yana.
4. Karşı tarafın saldırabileceği atıflar.
5. Emin olunmayanlar: istinaf, ilk derece, içtihadı birleştirme ve kurul kararı atıfları bu araçla doğrulanmaz, `karar_ara` ya da `kurum_karari_ara` ile ayrıca aranır. Kitap ve makale atfı «denetlenmedi» diye yazılır.
6. «Bu denetim hukukçu incelemesinden geçmedi.»
