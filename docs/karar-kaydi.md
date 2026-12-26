# Karar kaydı

Projede hukuku ilgilendiren bir karar verildiğinde ajan kısa bir kayıt yazar: ne seçildi, neye dayandı, hangi kuralın hangi sürümüne bakıldı. Kural sonra değişirse hangi kararın gözden geçirileceği buradan bulunur. Kayıt projede durur; sunucu saklamaz.

## Dizin

```
docs/hukuk/
  profil.json              en son kullanılan proje profili
  0001-siparis-kaydi.md    numaralı kayıtlar
  0002-hata-izleme.md
```

- `profil.json`: `uyum_kontrol`e en son verilen profilin kendisi (JSON nesnesi). Profil değişince dosya da değişir.
- Kayıt adı dört haneli numarayla başlar; numara yeniden kullanılmaz. Bir dosyada bir kayıt durur, dosya UTF-8 yazılır.
- Karar değişirse yeni kayıt yazılır. Yerine yenisi yazılan kayıt `docs/hukuk/eski/` altına taşınır; betik orayı okumaz.
- Kural ya da varsayım değişti ama karar aynı kaldıysa aynı kayıtta `surum`, `varsayim`, `katalog` ve `tarih` güncellenir.
- Alt dizinler okunmaz. Adı rakamla başlamayan ve kayıt gibi yazılmamış dosya (README gibi) kayıt sayılmaz.

## Biçim

```
---
no: "0003"
tarih: "2027-01-12"
varsayim: {"yurt_disi_aktarim": false}
kurallar: [{"kimlik": "kvkk.yurt_disi_aktarim.genel_sistem", "surum": 6}]
katalog: "f299c404bf2e"
---
Seçilen yol: Hata izleme Türkiye'deki kendi sunucumuzda.
Dayandığı madde: 6698 m.9
Eldeki belge: sunucu sözleşmesi · Eksik belge: yok
İnsana sorulan: destek ekibi yurt dışından erişecek mi? Yanıt: hayır (ürün sahibi, 2027-01-11)
Kurallar ajan incelemelidir. Bu kayıt hukuki görüş değildir.
```

Üst bölümde her satır `anahtar: <JSON değeri>` biçimindedir ve değer tek satırda yazılır. Beş alanın beşi de zorunludur, başka alan eklenmez.

| Alan | Ne yazılır | Nereden alınır |
|---|---|---|
| `no` | Dosya adının başındaki numara, tırnak içinde | `eski/` altındakiler dâhil son numaranın bir fazlası |
| `tarih` | Kararın günü (YYYY-AA-GG) | Bugün |
| `varsayim` | Kararın dayandığı profil alanları ve değerleri; yoksa `{}` | `profil.json`; yalnız değişirse kararı da değiştirecek alanlar |
| `kurallar` | Dayanılan kuralların kimliği ve sürümü; katalogdaki bir kurala dayanılmadıysa `[]` | `uyum_kontrol` yanıtı: tam kayıtta da özette de `kimlik` ve `surum` |
| `katalog` | 12 haneli katalog sürümü | Aynı yanıtın `katalog_surumu` alanı |

Kural yanıtta yalnız alan grubunda sayıldıysa sürümü görünmez: `uyum_kontrol`ü `kimlikler` ile ve `alanlar` süzgeci olmadan yeniden çağırın. Sürüm tahmin edilmez.

Alttaki beş satır düz metindir; betik onları okumaz, insan okur. Beşi de yazılır: olmayan için `yok`, bilinmeyen için `bilinmiyor`.

## Dikkat

- **Depo herkese açıksa** ajan kaydı yazmadan önce yerini kullanıcıya sorar. «Eksik belge» satırı projenin aleyhine okunabilir; `profil.json` çalışan sayısını ve bilançoyu taşıyabilir.
- İnsan adı, e-posta ya da müşteri adı yazılmaz; görev yazılır («ürün sahibi», «avukat»).
- Kayıt bir hukukçu onayı değildir. Kurallar ajan incelemelidir, hukukçu onayı yok.

## Makineyle okuma

Şema: `contract/schemas/karar-kaydi.schema.json`. Okuyucu: `tools/uyum-proje/kayit.mjs`. Okunamayan ya da numarası yinelenen kayıt atlanmaz, adıyla ve nedeniyle bildirilir. Örnekler: `contract/fixtures/karar-kayitlari/`.
