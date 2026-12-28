# İnceleme: e_ticaret.abonelik.sozlesme_icerigi

- İnceleyen: claude-opus-5-6 (2026-12-28); kuralı yazan: tur 28'in yazar ajanı (inceleyen, kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.11, 15, 48, 52, 73/A, 77; 5326 m.17. 6502'nin 2026-12-28'de alınan güncel metni: bu maddeler tohumla satır satır aynı. Abonelik Sözleşmeleri Yönetmeliği (`tr://yonetmelik/20480`), resmî sitenin metni, 2026-12-28'de alındı, değişiklik notu taşımıyor; tamamı okundu. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi.

Kural-ozeti: e5f561ab3b00602328851740bf36eb323febdd5cf7394aca08ff1bacfb136496

## Tetik ve istisnalar

Tetik `tum[b2c_satis, abonelik_modeli]`; 6502 m.52/1 tüketiciyi ve sürekli ya da düzenli edinmeyi arar. Motorla yürütülen projeler:

| Proje | Sonuç | Hükme göre |
|---|---|---|
| Tüketiciye yazılım aboneliği satan firma | döner | doğru |
| Yalnız işletmelere abonelik satan firma | dönmez | doğru: m.52 tüketici hükmüdür |
| Tek seferlik satış yapan mağaza | dönmez | doğru |
| Aboneliği olmayan pazaryeri, ilan sitesi | dönmez | doğru |
| Dijital cüzdan, banka (abonelik sorulmamış) | koşullu [`abonelik_modeli`] | doğru: m.52 finansal hizmeti dışarıda bırakmaz, abonelik olup olmadığı bilinmiyor |

İstisna alanı boş ve boş olması doğru: kapsam ayrıkları (Yönetmelik m.2/2, 6/2, 6/3) muhatabı değil içeriği daraltır ve metindedir.

## Özet ve parametreler

Her cümle anılan maddeyle karşılaştırıldı:

1. **Sözleşme kurma ve nüsha** (Yönetmelik m.5/1; 6502 m.52/2): nüsha ödevi yazılı ya da mesafeli kurulanla sınırlı yazılmış, doğru. E-posta kalıcı veri saklayıcısı tanımında sayılır (m.4/1-e).
2. **Biçim** (m.5/2): «en az on iki punto». Doğru.
3. **Her abonelikte aranan on bir bent** (m.6/1-a, b, c, ç, d, ğ, h, i, j, l, n): eksiksiz; «varsa» kayıtları korunmuş.
4. **Yer verilmeyebilecek bilgi** (m.6/2): (e), (f), (g), (ı), (k), (m). Altısı da doğru, fazlası yok. Yazılım aboneliğinde toplam fiyat (d), fesih (l) ve başvuru yolu (n) zorunlu kalır; metin bunu «yalnız şu altı bilgi» sözüyle açık tutar.
5. **Toplam fiyat ayrığı** (m.6/3): yalnız elektrik, su ve doğal gaz; elektronik haberleşme girmez. Doğru.
6. **Eksikliğin sonucu** (m.7/1): sözleşme geçerli, ifa durdurulamaz, derhâl ve ek ödemesiz giderilir, giderilmezse bedelsiz fesih. Doğru.
7. **Onaysız süren hizmet** (m.13/2): «açık» talep ya da onay koşulu korunmuş. Doğru.
8. **Uygulanan maddeler** (m.2/2): 5, 6, 7, 8, 13, 22, 23, 24, 25. Liste tam.
9. **Ceza:** 6502 m.77/1-a, 52 nci maddeyi sayar; tutar ve artış doğru.

Parametre yok; on iki punto Yönetmeliktendir ve metindedir.

## Normlar hiyerarşisi

6502 m.52/7 zorunlu içeriği Yönetmeliğe bırakır; çelişki yok. İnternetten kurulan abonelikte ön bilgilendirme listesi (Mesafeli Sözleşmeler Yönetmeliği m.5/1) ayrıca uygulanır ve kural oraya gönderir. Fesih ve iade kuralıyla süre, muhatap ve terim çelişkisi yok.

## İçtihat ve Kurul kararları

Bedesten, Anayasa Mahkemesi ve hakem heyeti kararlarına bakılmadı. Tarama yalnız eldeki mevzuat metinleriyle yapıldığı için `celiski_taramasi: kismi`.

## Doktrin

Bakılmadı.

## Karar: onay

Gerekçe: metin 6502 m.52 ile ve Yönetmeliğin güncel hâliyle tutuyor; yazılım aboneliğinin ayrığı altı bentle sınırlı ve koşuluyla yazılmış; tetik doğru projelere dönüyor. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

1. (k) sözleşmeden çıkarılabilir, ama internetten satışta depozito ve teminat bilgisi ön bilgilendirmede yine verilir (Mesafeli Sözleşmeler Yönetmeliği m.5/1-ı). Bir yarım cümle bunu söyleyebilir.
2. (n) Yönetmeliğin sözüdür; tüketici mahkemesinden önce arabulucuya başvurma şartı (6502 m.73/A) yalnız ön bilgilendirme kuralında yazılıdır.
3. m.8/2 (sunulmayan hizmetin bedeli istenemez, ön ödemeli hizmet hariç) yazılım aboneliğine de uygulanır ve hiçbir kuralda yoktur; kapsam belgesi bunu söylüyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.11, 15, 77; 5326 m.17; 20480 sayılı Yönetmelik m.2, 5–8, 13, 22–25. Bunlar değişirse kuralın parmak izi bunu göstermez.

## Bağımsız yeniden inceleme (surum 2, ikinci tur)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); metni yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- İncelenen özet: `e5f561ab3b00602328851740bf36eb323febdd5cf7394aca08ff1bacfb136496` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Surum 1'deki üç öneri işlenmiş: m.8/2 (ön ödemeli hizmet ayrığıyla), sözleşmeden çıkarılabilse de ön bilgilendirmede kalan depozito ve teminat (Mesafeli Sözleşmeler Yönetmeliği m.5/1-ı), arabuluculuk şartı (m.5/1-k, 6502 m.73/A). Üçü de metinle tutuyor.

Kuralın bütünü 6502 m.52/1–7, 77/1-a ve Abonelik Sözleşmeleri Yönetmeliği m.2, 5–8, 13 ile cümle cümle karşılaştırıldı; on yedi bendin zorunlu ve yer verilmeyebilir ayrımı, «yalnız (d)» ayrığı, m.13/2'nin «açık» talep koşulu doğru.

Tetik (`b2c_satis` ve `abonelik_modeli`, ifade elle yürütüldü): tüketiciye yazılım aboneliği satan firma döner; yalnız işletmelere satan firma ve tek seferlik satan mağaza dönmez; aboneliği olmayan pazaryeri ve ilan sitesi dönmez; aboneliği sorulmamış banka ve cüzdan koşullu döner.

Bloklamayan bulgu (Minor): «O bilgi iki şeyi ayrıca içerir … (k) bendi sözleşmeye yazılmasa da» cümlesindeki «(k)» abonelik listesinin bendidir; hemen önünde 20237 m.5 anıldığı için o maddenin (k)'si sanılabilir.

Bakılan kaynaklar: 6502'nin 2026-12-28'de alınan resmî metni; Abonelik Sözleşmeleri Yönetmeliği (`tr://yonetmelik/20480`, tamamı); Mesafeli Sözleşmeler Yönetmeliği m.2, 5. İçtihat ve Kurul kararı taranmadı; `celiski_taramasi: kismi` yalnız eldeki mevzuat metinleriyle yapılan karşılaştırmadır. Hiçbir siteye gidilmedi.
