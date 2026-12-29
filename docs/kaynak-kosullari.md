# Kaynak koşulları: kurmadan önce okuyun

Bu deponun lisansı (PolyForm Noncommercial 1.0.0; ticari kullanım yasak) yalnız kodu ve belgeleri kapsar. Kapının okuduğu siteler kendi koşullarına tabidir ve o koşullara uymak **kurulumu yapan kişinin** sorumluluğudur.

Kaynakları açma kararını bu projenin ilk kurulum sahibi, yalnız kendi kullanımı için verdi. Kararlar ve gerekçeleri [`docs/izinler/`](izinler/) altındadır; oradaki «kullanıcı» o kişidir. **O kararlar size izin vermez.** Kurumların izni değildir, hukuki görüş de değildir; hiçbirini bir hukukçu incelemedi. Kendi kurulumunuz için siz okur, siz karar verirsiniz.

Aşağıdaki durumlar 20–25 Aralık 2026 kayıtlarındandır. Siteler koşullarını değiştirebilir.

## Yazılı koşulu olan kaynaklar

| Kaynak | Site | Koşul |
|---|---|---|
| `hcch` | `www.hcch.net` | Ticari amaçla çoğaltılamaz, kaynak anılır |
| `untc` | `treaties.un.org` | Yalnız kişisel ve ticari olmayan kullanım; satılamaz, yeniden dağıtılamaz, derlenemez |
| `clout` | `uncitral.un.org` | `untc` ile aynı (Birleşmiş Milletler'in genel koşulu) |
| `izmir_acik_veri` | `acikveri.bizizmir.com` | CC BY 4.0, aksi belirtilmedikçe; kaynak anılır |

`cellar` (AB Yayın Ofisi) CC BY 4.0 diye bilinir; lisans metni okunmadığı için manifestte `kosullar: bilinmiyor` yazar.

Kapıyı başkalarına sunacaksanız ya da işinizde ticari olarak kullanacaksanız `hcch`, `untc` ve `clout` kaynaklarını kapatın ya da önce izin alın.

## Hak saklama satırı olan kurumlar

Bu sitelerin altında «Tüm hakları saklıdır» ya da benzeri bir satır var. Yalnız kendi kullanımı için açıldılar; başkasına sunulmadan önce kurumdan izin istenmesi koşuldur:

`arabuluculuk`, `bedk`, `bilirkisilik`, `bursabelediye`, `cigm`, `csgb`, `cte_istatistik`, `denizlibelediye`, `gaziantepbelediye`, `higm`, `hsk`, `kayseribelediye`, `reklam`, `rekabet`, `spk`, `tbb`, `tihek`

Şunlarda böyle bir satır görülmedi, ama aynı koşulla açıldılar: `kgk`, `rtuk`, `uyusmazlik`, `yuksekogretim`.

## Geri kalanlar

Öbür kaynakların çoğunda koşul yazmıyor ya da koşul sayfası okunamadı (`kosullar: bilinmiyor`). Bir sözün görülmemesi izin değildir. Kanun, yönetmelik ve mahkeme kararı gibi resmî metinler için dayanılan hüküm 5846 sayılı Kanunun 31. maddesidir; açık kalan noktalar [`THIRD-PARTY.md`](../THIRD-PARTY.md) §2'dedir.

Başkasına sunmak, toplu indirmek ve ham kopya saklamak hiçbir kaynakta karar kapsamında değildir; her biri için ayrıca bakmanız gerekir.

## Bir kaynağı kapatmak

1. `sources/<kimlik>.yaml` dosyasında `durum: aktif` satırını `durum: olculecek` yapın.
2. `gateway/test/etkin-kaynaklar.json` listesinden kaynağın satırını silin.
3. `gateway/` dizininde `npm run manifest` ve `npm run araclar-sozlesme` koşturun.
4. Kapıyı yeniden yayımlayın.

Kapalı kaynağa istek gitmez; önbellekteki yanıtları en çok 12 saat içinde silinir. Ayrıntı: [`kurulum.md`](kurulum.md) §B.

## Kapatmasanız da geçerli olanlar

- `robots.txt` yasağı, CAPTCHA, giriş ve WAF aşılmaz.
- Hız sınırları manifesttedir; yükseltmeyin, birden çok kurulumla katlamayın.
- Her istek sizin iletişim adresinizi taşır (`UA_ILETISIM`): kurum bir sorun görürse size yazar.
