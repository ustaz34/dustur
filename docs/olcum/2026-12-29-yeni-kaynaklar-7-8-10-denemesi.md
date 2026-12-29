# Yeni kaynaklar: yedinci, sekizinci ve onuncu deneme (2026-12-29)

Soru: kullanıcının 29 Aralık 2026'da yalnız kendi kullanımı için onayladığı beş kaynak (AİHM, Merkez Bankası, BDDK, CEPEJ, ICSID) ve «kapalı» görünen kurumlardan dördü Cloudflare çıkışından açılıyor mu, okunacak düzgün bir yolları var mı?

**Sonuç.** On siteden altısı açıldı. AİHM, BTK, Merkez Bankası ve Sayıştay kapıya bağlanır; CEPEJ ve ICSID açılıyor, bağlanması sonraki tura kaldı. BDDK'nın sertifika zinciri KVKK'nınki gibi eksiktir, TLS köprüsü ister. Kamu Denetçiliği, Kamu İhale Kurumu ve Sigorta Tahkim Komisyonu açılmadı ve yolları zorlanmadı.

**Yöntem.** Ölçüm Worker'ı, Cloudflare çıkışı; koşucu `tools/olcum/deneme-kaynak-acma.mjs`, kümeler `yeni-kaynaklar-7` (02.19–02.21, Türkiye saati), `yeni-kaynaklar-8` (03.23–03.24) ve `yeni-kaynaklar-10` (04.47–04.50). İstekler arası en az 6 saniye; robots.txt önce okundu, durma işareti veren sitede ikinci istek atılmadı. Giriş, captcha ya da güvenlik duvarı aşılmadı. Ham yanıtlar git dışındadır; bu belgeye kişi adı alınmadı.

| Kaynak, ana makine | Ne geldi | robots.txt | Karar |
|---|---|---|---|
| AİHM, `hudoc.echr.coe.int` | arama ucu, başvuru numarasıyla arama (35 kayıt), konu araması, karar metni (35 KB HTML); hepsi 200 | ayrı dosya yok, uygulama sayfası dönüyor | **bağlanır**, metin verilir (`docs/olcum/2026-12-29-hudoc-denemesi.md`) |
| BTK Kurul kararları, `www.btk.gov.tr` | liste, ikinci sayfa, sitenin kendi araması, karar PDF'i; hepsi 200 | `/api/` ve `/_next/` yasak; kullanılan yollar serbest | **bağlanır**, metin verilir (`docs/olcum/2026-12-29-btk-denemesi.md`) |
| Merkez Bankası | ödeme sistemleri mevzuatı (≈190 belge) ve kambiyo mevzuatı (5 belge) sayfaları; 200 | arama yolu (`search+results`) yasak; mevzuat sayfaları serbest | **bağlanır** (ayrı belge) |
| Sayıştay daire kararları, `www.sayistay.gov.tr` | form sayfası ve sitenin «Ara» isteği (518 kayıt); 200 | yalnız `Sitemap:` satırı | **bağlanır**, yalnız künye: metin sorumluların adını taşıyabilir (`docs/olcum/2026-12-29-sayistay-denemesi.md`) |
| CEPEJ, `www.coe.int`, `rm.coe.int` | istatistik sayfası, ülke profili (HTML), rapor PDF'i (8,1 MB); 200 | `www.coe.int`: kullanılan sayfalar serbest; `rm.coe.int`: dosya yok | sonraki tur |
| ICSID, `icsid.worldbank.org` | dava sayfası ve sayfanın betiği; 200. Betiğin kullandığı veri ucu istenmedi | veri ucu yasak listede geçmiyor | sonraki tur |
| BDDK, `www.bddk.org.tr` | 526: sunucu ara sertifikasını göndermiyor | okunamadı | TLS köprüsünden yeniden denenecek (sertifikanın vereni KVKK'nınkiyle aynı) |
| Kamu Denetçiliği Kurumu | 522, üçüncü kez | okunamadı | **kapalı kalır**, yeniden denenmez |
| Kamu İhale Kurumu, `www.ihale.gov.tr` | 406: istemci reddedildi | okunamadı | **kapalı kalır**; kararlar e-imzayla açılıyor |
| Sigorta Tahkim Komisyonu | karar dergisinin PDF'i 404 | dosya yok (404) | **kapalı kalır**: karar dergisinin geçerli adresi bilinmiyor |

**Onuncu deneme: uyarlayıcıların ölçülmeyen yanları** (18 istek, hepsi 200, durma işareti yok).

| Soru | Yanıt |
|---|---|
| Sayıştay ilam numarasıyla süzüyor mu? | evet: 409 için 7 satır, hepsi o ilam |
| Sayıştay karar numarasıyla süzüyor mu? | **hayır**: 35815 yazılınca 22.298 kararın hepsi dönüyor. Araç karar numarasıyla aramaz, bunu söyler |
| Sayıştay'da 2. sayfa ve yıl süzgeci? | ikisi de çalışıyor |
| Merkez Bankası'nın PDF'i okunuyor mu? | evet: 1,8 MB, metin katmanı var, yönlendirme yok |
| Merkez Bankası'nın kalan on bölümü? | hepsi açılıyor (`docs/olcum/2026-12-29-tcmb-denemesi.md`) |
| BTK karar numarasını buluyor mu? | evet: 2026/DK-YED/289 için tek sonuç |
| BTK'da aramanın 2. sayfası ve sonuçsuz arama? | ikisi de beklendiği gibi |

**Ölçülmeyenler.** BDDK'nın sayfaları; ICSID'in veri ucu; Sayıştay'ın karar sayfası. Bağlanan kaynaklar canlıda ilk kez yayından sonra denenir.
