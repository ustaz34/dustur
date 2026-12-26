# İnceleme: kvkk.veri_guvenligi.teknik_idari_tedbirler

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 7b2ba96741702627aac08c5ba11cdffb91b56a068882b67d26c4bf273ce35619

## Kapsam ve tetik

Tetik `kisisel_veri: true`: doğru. m.12/1 ve /3 veri sorumlusunu yükümlü kılar; veri işleyen m.12/2 (müşterek sorumluluk) ve m.12/4 üzerinden ve Kurul uygulamasında fiilen aynı tedbirlerle bağlıdır; bu yüzden rol ile daraltılmamalı (evrensel tetik doğru). m.28/1'in "veri güvenliğine ilişkin yükümlülüklere uyulmak kaydıyla" şartı (m.28/1-a, ev/aile faaliyeti) m.12'nin istisna kapsamında bile geçerli kaldığını gösterir; giriş kurallarındaki istisna paketi bu nüansı taşır. Başka kanuni istisna yok.

## Özet ve parametreler

Seed m.12/1 ve m.12/3 ile karşılaştırıldı: "Veri sorumlusu; a) hukuka aykırı işlenmeyi önlemek, b) hukuka aykırı erişimi önlemek, c) muhafazayı sağlamak amacıyla uygun güvenlik düzeyini temin etmeye yönelik gerekli her türlü teknik ve idari tedbirleri almak zorundadır" ve m.12/3 denetim yükümlülüğü: özet birebir. Parametre yok; doğru ("uygun güvenlik düzeyi" risk temelli bir genel ölçüt; sayısal eşik kanunda yoktur).

**Kapsam boşluğu (kuralın hatası değil):** (i) m.12/5 — kanuni olmayan yollarla verinin başkalarınca elde edilmesi hâlinde ilgiliye ve Kurula "en kısa sürede" bildirim (Kurul'un 24/1/2019 tarihli, 2019/10 sayılı ihlal bildirimi kararının 72 saat ölçütü; bu bilgi bu oturumda doğrulanmadı, 8c kapsamında kaynaktan teyit edilmeli); (ii) somut tedbir içeriği: Kişisel Veri Güvenliği Rehberi (Teknik ve İdari Tedbirler; Ocak 2018, sonraki baskılar) ve Kurul kararları — yazılım için parola/kimlik doğrulama, erişim yetkilendirme, kayıt (log) tutma, şifreleme, sızma testi/zafiyet yönetimi, yedekleme; kuralda hiçbiri yazılı değil, yani ajan "gerekli her türlü tedbir"in içeriğini bu kuraldan öğrenemez. Ayrı kural(lar) önerilir (özet dosyasında).

## Normlar hiyerarşisi

Kanun m.12 esas; Kişisel Veri Güvenliği Rehberi bağlayıcı değil, Kurul'un denetimde esas aldığı ölçüttür (soft law); Kurul kararları m.12 ihlallerinde idari para cezası verir (m.18/1-b). Özel nitelikli veride Kurul kararı 2018/10 bağlayıcı alt düzenlemedir (ayrı kural). Yaptırım: m.18/1-b (15.000–1.000.000 TL; her yıl yeniden değerleme ile güncellenir, kuralda yer almaması doğru).

## İçtihat ve Kurul kararları

- tr://aym/bireysel/2020-32193 (Viennalife, Genel Kurul, 27/1/2026; RG 16/6/2026-33282; tek ikincil kaynak, doğrulanmadı): m.18/1-b uyarınca m.12/1-a ihlali nedeniyle verilen idari para cezası, Kurul'un m.5/2-d "alenileştirme amacı" sınırını yalnız Kurum rehberine dayanarak uygulaması nedeniyle Anayasa m.38 (kanunilik) bakımından ihlal bulundu; dosya yeniden yargılama için sulh ceza hâkimliğine gönderildi. m.12 yükümlülüğünün kendisini sorgulamaz; yaptırımın öngörülebilirliğine ilişkindir. Kuralla çelişmez; yalnız kuralın "gerekli her türlü tedbir" ifadesinin yaptırım bağlamında somut ölçütlerle desteklenmesi gerektiğini gösterir.
- Bedesten/kapı: bakılmadı (Kurul'un m.12'ye ilişkin çok sayıdaki kararı için kapı taraması önerilir).

## Doktrin

- Yazılım/veri güvenliği tedbir listeleri için ikincil rehber niteliğinde kaynaklar: Kişisel Veri Güvenliği Rehberi (KVKK, Ocak 2018) kopyası: https://kvkk.kastamonu.edu.tr/images/REHBERLER/Kisisel%20Veri%20Guvenligi%20Rehberi%20Teknik%20ve%20Idari%20Tedbirler.pdf (üniversite barındırması; açılmadı, arama sonucu). Akademik makale künyesi çıkarılamadı.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.12 ve m.18 ("Ek/Değişik: 2/3/2024-7499/35"); `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2026/06/16/kvkk-cezasinda-anayasa-mahkemesinden-onemli-iptal-karari/ (erişim 2026-12-21)
- https://aydinaydin.net/7499-sayili-kanun-ile-6698-sayili-kisisel-verilerin-korunmasi-kanununda-yapilan-degisiklikler-hakkinda/ (m.18 değişikliği)
- Arama sonucu özeti (açılmadı): https://kvkk.kastamonu.edu.tr/images/REHBERLER/Kisisel%20Veri%20Guvenligi%20Rehberi%20Teknik%20ve%20Idari%20Tedbirler.pdf , https://sosocad.com/kutuphane/kvkk-kisisel-veri-guvenligi-rehberi-2025/ , https://konsorsiyumlegal.com/kavramlar/teknik-tedbirler/

## Karar: onay

Gerekçe: Alıntılar m.12/1 ve m.12/3'ü eksiksiz ve doğru yansıtıyor; özet sadık; tetik doğru; çelişen karar yok. Kapsam boşlukları (m.12/5 ihlal bildirimi, rehber/Kurul kararlarındaki somut tedbirler) kuralın hatası değil, katalog eksikliğidir; özet dosyasında listelendi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 2'den sonra değişen yerler: iki yükümlülük cümlesinin birleştirilmesi ve eklenen üç söz (veri işleyenin müşterek sorumluluğu, idari para cezası, disiplin işlemi). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `7b2ba96741702627aac08c5ba11cdffb91b56a068882b67d26c4bf273ce35619` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Birleşen cümlede unsur düşmedi.** m.12/1'in üç amacı (hukuka aykırı işlenmeyi önlemek, hukuka aykırı erişilmeyi önlemek, muhafazayı sağlamak), "uygun güvenlik düzeyi" ölçütü ve m.12/3'ün denetim yükümlülüğü duruyor.
2. **Veri işleyen cümlesi Kanuna uyuyor.** m.12/2 müşterek sorumluluğu birinci fıkradaki tedbirler için kurar; metin de "bu tedbirlerden" der, denetim yükümlülüğünü buna katmaz.
3. **Ceza, tutar ve muhatap doğru.** m.18/1-b: 15.000–1.000.000 TL; m.18/2 bu bentte yalnız veri sorumlusunu sayar; 5326 m.17/7 tutarı her takvim yılı başında yeniden değerleme oranında artırır; m.18/4 kamu kurumunda ve kamu kurumu niteliğindeki meslek kuruluşunda disiplin hükümlerini işletir.
4. **Önceki bölümle fark.** Bu notun önceki bölümü tutarın kuralda yer almamasını doğru bulmuştu. Bugünkü metin tutarı "Kanunda yazan tutar" kaydıyla ve yıllık artışıyla yazdığı için güncel tutar sanılmaz. Uygulanan güncel tutar yerelde yoktur.

Metinde anılan ama dayanaklarda olmayan maddeler: m.18 ve 5326 m.17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.12, 18; 5326 m.17. Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları ve rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
