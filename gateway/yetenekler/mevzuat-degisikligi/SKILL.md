---
name: mevzuat-degisikligi
description: Bir kanun, yönetmelik ya da tebliğ hükmünün bugünkü hâlini, ne zaman ve nasıl değiştiğini, olay tarihinde hangi metnin geçerli olduğunu araştırma ve hükmü takibe alma planı. Yürürlük, eski metin, mülga hüküm ve Resmî Gazete takibi için kullanın.
---

# Mevzuat değişikliği

## Ne zaman

«Bugün ne yazıyor», «ne zaman değişti», «olay tarihinde ne yazıyordu», «değişirse haberim olsun» sorularında. Dördü ayrı sorudur, birinin yanıtını öbürünün yerine vermeyin. Hükmün anlamı soruluyorsa `hukuk-arastirma` kullanın.

## Önce sorun

- Olay, işlem ya da sözleşme hangi gün oldu?
- Hangi hüküm? Kullanıcı yalnız konuyu biliyorsa maddeyi önce siz bulun.
- Dava ya da başvuru sürüyor mu, hangi aşamada?
- Tek seferlik bilgi mi, sürekli takip mi isteniyor?

Tarih verilmediyse yalnız bugünkü metni araştırdığınızı yazın.

## Düşünme sırası

1. Hükmü adresleyin: aynı numarayı taşıyan eski ve yeni kanunu, asıl madde ile ek ve geçici maddeyi karıştırmayın.
2. Bugünkü metni okuyun, içindeki değişiklik notlarını ayırın.
3. Değişiklikleri sıraya dizin: hangi gün, hangi düzenleme, hangi fıkra, ne değişti?
4. Kabul, yayım ve yürürlük günlerini ayırın. Üçü aynı olmayabilir.
5. Geçiş hükmünü arayın: yeni metin eski olaya uygulanır mı, bunu kim söylüyor?
6. İptal ve mülga durumunu ayrıca sorun: madde yerinde dursa da bir sözü kalkmış olabilir.
7. Karşı taraf hangi tarihteki metne dayanır? Sonuç iki metinde de aynı mı?

## Araç sırası

- Adım 1: `mevzuat_ara(ifade:"mesafeli sözleşmeler yönetmeliği")`; sonuçtaki `tr_uri` adresini kullanın.
- Adım 2: `mevzuat_getir(mevzuat_no:"6098",madde:"344")`; ek, geçici ve mükerrer madde adıyla istenir: `mevzuat_getir(mevzuat_no:"6098",madde:"geçici 1")`. `metin_eski_olabilir` ya da `bayat_veri` uyarısı varsa nottaki günden sonrasını tarayın. Resmî sitedeki metni istemek için: `mevzuat_getir(mevzuat_no:"6098",madde:"344",nereden:"canli")`.
- Adım 3: `mevzuat_tarihce(mevzuat_no:"6098",madde:"344")`. Bütün kanun için `madde` alanını yazmayın. Değişen söz `eski_metin`, maddenin arşivde duran önceki hâlleri `onceki_surumler` alanındadır; oradaki `okunma_gunu` metnin okunduğu gündür, değişikliğin günü değildir. Bu alanlar yalnız `madde` yazılınca dolar. İkisi de boşsa uydurmayın, değiştiren kanunu verin. Yönetmelik ve tebliğde bu araç çalışmaz, metnin içindeki notlara bakın.
- Adım 4: geçmişteki `tarih` kabul ya da karar günüdür, yürürlük `yururluk` alanındadır; boşsa bilinmiyor demektir.
- Adım 4 ve 5: değiştiren kanunu açın: geçmişteki `degistiren` alanının `tr_uri` adresini `mevzuat_getir` aracına verin. Nedeni soruluyorsa `mevzuat_getir(mevzuat_no:"6098",madde:"344",gerekce:true)`.
- Adım 4, yayım: `resmi_gazete_ara(tarih:"2026-12-19")`; `mukerrer_sayi_var` uyarısında `resmi_gazete_ara(tarih:"2026-12-19",mukerrer:1)`. Kısa aralık: `resmi_gazete_ara(tarih_bas:"2026-12-01",tarih_bit:"2026-12-14")`. Fihrist yalnız başlık verir; metni sonuçtaki `tr_uri` adresini (tr://rg/2026-12-19/2) MCP kaynağı olarak okuyarak alın, uzunsa künyedeki `sonraki_bolum` adresleriyle sürdürün. İstemci kaynak okuyamıyorsa `resmi_link` verin.
- Adım 6: yürürlükten kalkan kanun `mevzuat_getir(tr_uri:"tr://mulga/818/m60")`; iptal için `karar_ara(metin:"\"6098 sayılı\" iptal",mahkeme_duzeyi:["anayasa"])`.
- Adım 7, eski karar: `karar_getir(kimlik:"bedesten:123456789",depth:"full")` yanıtındaki `dayanak_durumu` alanı.
- Takip, yalnız kanun için: `mevzuat_takip(islem:"ekle",mevzuat_no:"6098",madde:"344")`, sonraki oturumda `mevzuat_takip(islem:"degisenler")`. Kullanıcıya aktardıktan sonra `mevzuat_takip(islem:"degisenler",okundu:true)` ile görülmüş sayın. Haber kendiliğinden gelmez, sorulunca gelir. `bakilan_son_gun` gününü iletin, sonrasına bakılmamıştır. `bakilamayan` ya da `bekleyenler` doluysa veya `notsuz_degisim` varsa «değişmedi» demeyin.

## Son denetim

- Bugünkü metin bu oturumda kaynaktan mı alındı, hangi güne ait?
- Eski metin ile yeni metnin ikisi de kaynaktan mı? Birini öbüründen geriye doğru kurmayın.
- Değiştiren düzenlemenin numarası ve maddesi `kunye_dogrula` aracından geçti mi?
- Yürürlük günü bir hükme mi dayanıyor, yayım gününden mi tahmin edildi?
- Tarayamadığınız gün aralığı yazıldı mı?

## Çıktı

1. Kısa sonuç: olay tarihinde geçerli görünen metin ve bugünkü metin aynı mı?
2. Bugünkü hüküm, aynen alıntı ve bağlantısıyla.
3. Değişiklik çizelgesi: gün, değiştiren düzenleme, dokunduğu fıkra, ne değişti, yürürlük günü.
4. Karşı görüş: öbür metnin uygulanacağını savunan neye dayanır?
5. Emin olunmayanlar: notlardan çıkarılan eski metnin çıkarım olduğu, bugüne kadar taranmayan Resmî Gazete günleri, görülemeyen iptal. Boş arama «değişmedi» demek değildir.
6. «Bu çalışma hukukçu incelemesinden geçmedi; olaya hangi metnin uygulanacağını hukukçuya doğrulatın.»
