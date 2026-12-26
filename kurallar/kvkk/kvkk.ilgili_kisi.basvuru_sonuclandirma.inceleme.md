# İnceleme: kvkk.ilgili_kisi.basvuru_sonuclandirma

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 84cd0f9bbdbdcfdc8d04d6e47ee98f0074c56cac3313b2062b4f803f5df18bcb

## Kapsam ve tetik

Tetik `kisisel_veri: true`. Yükümlü veri sorumlusudur; ancak ilgili kişi başvurusunun karşılanması için sistemi kuran işleyen yönü de olduğundan evrensel tetik makul. m.28/2 m.11 hakkını belirli hâllerde kaldırdığı için başvuru yükümlülüğü o hâllerde (zararın giderilmesi hariç) konusuz kalabilir; bu istisna `kvkk.ilgili_kisi.haklar`'da taşınır, burada tekrar gerekmez. Başka istisna yok.

## Özet ve parametreler

Seed m.13 ile karşılaştırıldı: m.13/1 (yazılı veya Kurulca belirlenen yöntemler), m.13/2 ("talebin niteliğine göre en kısa sürede ve en geç otuz gün içinde ücretsiz"; işlem ayrıca maliyet gerektirirse Kurulca belirlenen tarifedeki ücret), m.13/3 (kabul/gerekçeli ret; yazılı ya da elektronik bildirim; kabulde gereği yapılır; veri sorumlusunun hatasından doğan başvuruda ücret iadesi). Hepsi doğru. Parametre `basvuru_sonuclandirma_suresi: 30 gun` metindeki "otuz gün" ile aynı. `olcum_baslangici: basvuru_tarihi`: Veri Sorumlusuna Başvuru Tebliği'ne göre yazılı başvuruda başvuru tarihi evrakın veri sorumlusuna tebliğ edildiği, diğer yöntemlerde başvurunun veri sorumlusuna ulaştığı tarihtir (arama özetinden; Tebliğ m.5) — "basvuru_tarihi" bu tanıma uygun, ek düzeltme gerekmez. "Gün" takvim günüdür (kanun "iş günü" demiyor); `birim: gun` doğru.

## Normlar hiyerarşisi

Kanun m.13 esas; Başvuru Tebliği (RG 10/3/2018-30356) m.5 (başvuru yöntemleri: yazılı, KEP, güvenli elektronik imza, mobil imza, kayıtlı e-posta adresi, başvuru amaçlı yazılım/uygulama; zorunlu unsurlar), m.6 (cevap, süre) ve m.7 (ücret: yazılı cevapta 10 sayfaya kadar ücretsiz, sonrası sayfa başına belirlenen tutar; kayıt ortamında ortamın maliyeti) kanunu uygulama düzeyinde somutlar; kanunla çelişmez. Kanundaki "Kurulca belirlenen tarife" Tebliğ'deki ücret düzenlemesidir. Yazılım projeleri için pratik sonuç: başvuru kanalı Tebliğ m.5 yöntemlerinden en az birini sağlamalı (kapsam boşluğu olarak özet dosyasında).

## İçtihat ve Kurul kararları

tr_uri listesi boş: başvuru süresi/ret gerekçesi konusunda doğrulanabilir bir Kurul kararı bu oturumda bulunamadı. Bedesten/kapı: bakılmadı.

## Doktrin

- Evren, A. G. (2023), Kişisel Verileri Koruma Dergisi 5(2), 39–64: https://dergipark.org.tr/tr/pub/kvkd/article/1406457 — ilgili kişi başvurusu ve GDPR karşılaştırması (genel).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.13; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- Arama sonucu özeti (Tebliğ m.5–7; açılmadı): https://www.lexpera.com.tr/resmi-gazete/metin/veri-sorumlusuna-basvuru-usul-ve-esaslari-hakkinda-teblig-30356 , https://www.hukukihaber.net/veri-sorumlusuna-basvuru-usul-ve-esaslari-hakkinda-teblig , https://www.kvkkarar.com/karar/kanun_maddesi/veri-sorumlusuna-basvuru-usul-ve-esaslari-hakkinda-teblig/
- https://dergipark.org.tr/tr/pub/kvkd/article/1406457

## Karar: onay

Gerekçe: Üç fıkra eksiksiz ve doğru özetlenmiş; otuz gün parametresi ve ölçüm başlangıcı kanun/Tebliğ ile uyumlu; çelişen karar bulunmadı. Öneri (şart değil): yukumluluğa Tebliğ m.5 başvuru yöntemleri (kanal yükümlülüğü) kaynağı kataloğa girince eklenmesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Önce kural ile Tebliğin metni okundu, sonra denetim raporu; bu turun yazım kararları baştan biliniyordu. Yazarın gerekçesi (commit iletisi ve testteki açıklama) karardan sonra okundu, karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: ilk cümlede "Kurulun belirleyeceği diğer yöntemlerle" sözünün yerine yöntemlerin kendisi geldi, başvuru tarihi eklendi; cevabın içeriğini anlatan cümle eklendi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `84cd0f9bbdbdcfdc8d04d6e47ee98f0074c56cac3313b2062b4f803f5df18bcb` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yöntemler Tebliğ m.5/1 ile aynı ve eksiksiz:** yazılı başvuru, KEP, güvenli elektronik imza, mobil imza, önceden bildirilmiş ve sistemde kayıtlı e-posta adresi, başvuru için geliştirilmiş yazılım. Kanun m.13/1 öbür yöntemleri Kurula bırakır; Tebliğ bu belirlemedir.
2. **Başvuru tarihi m.5/4–5'tir:** yazılı başvuruda evrakın tebliğ edildiği, öbür yollarda başvurunun ulaştığı tarih. Otuz günün başlangıcı olan `basvuru_tarihi` parametresiyle uyuşuyor.
3. **Cevabın içeriği m.6/4'ün dört bendidir:** veri sorumlusu ya da temsilcisinin bilgileri, başvuranın kimlik ve iletişim bilgileri, talep konusu, açıklamalar.
4. **Süre, ücret ve iade değişmedi;** 6698 m.13/2–3 ile aynı, Tebliğ m.6/5 de aynısını söylüyor.

Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: Tebliğ m.5, 6. Tebliğ değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.11, 13; Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ (`tr://teblig/24455`, 2026-12-22'de kapıdan alınan metin, değişiklik izi yok; tamamı okundu). Kuralın 4 alıntısının hepsi m.13'te birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
