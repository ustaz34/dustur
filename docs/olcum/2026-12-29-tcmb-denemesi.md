# TCMB mevzuat sayfaları: erişim ölçümü (2026-12-29)

Cloudflare çıkışından `www.tcmb.gov.tr` adresine 15 istek gitti (`robots.txt`, on üç bölüm sayfası, bir PDF); hepsi 200 döndü, engel sayfası ya da CAPTCHA görülmedi.

`robots.txt`: 41 bayt, tek kural: `User-agent: *` için `Disallow: */search+results`.

## Bölüm sayfaları

Sayfalar düz HTML'dir: her belge aynı adrese iki bağlantıyla yazılır (simge ve ad). Aşağıdaki sayılar kayıtlı yanıtlar uyarlayıcıdan ağsız geçirilerek alındı; on üç sayfanın hiçbirinde atlanan bağlantı yoktur.

| Bölüm | HTML | Belge | Atlanan | Tür | Dosya |
|---|---|---|---|---|---|
| Ödeme Sistemleri | 267 KB | 197 | 0 | kanun 1, yönetmelik 9, tebliğ 13, talimat 28, genelge 1, karar 125, rehber 18, belge 2 | PDF 190, DOCX 2, ZIP 4, sayfa 1 |
| 6493 | 45 KB | 1 | 0 | kanun 1 | PDF 1 |
| Kambiyo | 51 KB | 5 | 0 | yönetmelik 1, genelge 4 | PDF 5 |
| Bankacılık | 71 KB | 21 | 0 | tebliğ 10, karar 1, talimat 10 | PDF 20, ZIP 1 |
| Dış Ticaret | 51 KB | 4 | 0 | talimat 1, genelge 3 | PDF 4 |
| Emisyon | 66 KB | 18 | 0 | yönetmelik 1, tebliğ 1, talimat 13, belge 3 | PDF 18 |
| İşçi Dövizleri | 49 KB | 2 | 0 | genelge 2 | PDF 2 |
| Piyasalar | 77 KB | 32 | 0 | yönetmelik 1, tebliğ 1, talimat 30 | PDF 30, XLSX 2 |
| İstatistik | 50 KB | 4 | 0 | talimat 4 | ZIP 4 |
| Operasyon | 56 KB | 7 | 0 | tebliğ 1, talimat 6 | PDF 7 |
| Tarife Cetveli | 45 KB | 1 | 0 | belge 1 | PDF 1 |
| TCMB Kanunu | 45 KB | 1 | 0 | kanun 1 | PDF 1 |
| TCMB Esas Mukavelesi | 45 KB | 1 | 0 | belge 1 | PDF 1 |

İstatistik sayfasında PDF yoktur: dört belgenin dördü de ZIP'tir; yalnız künyesi ve bağlantısı verilir.

## Belge

Bir yönetmelik PDF'i istendi: 1.783.459 bayt, `application/pdf`, yönlendirme yok, metin katmanı var (76.217 karakter), en az bir sayfasında resim uyarısı. Başında Resmî Gazete günü ve sayısı, ekinin kapağında «Hizmete Özel» damgası yazıyor. Bu yüzden başında Resmî Gazete günü ve sayısı yazan belge, damga söylenerek ve kişisel numaraları maskelenerek verilir; öbür damgalı belgenin ya da damgası görülemeyen belgenin metni verilmez.

Ölçülen tek PDF budur: öbür belgelerin boyu, metin katmanı ve damgası bilinmiyor.
Ham yanıtlar git dışındadır; bu rapora kişi adı alınmadı.
