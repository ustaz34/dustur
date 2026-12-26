# Kaynak politikası ölçümü: runbook (2026-12-21)

Bu belge **canlı adımdan önceki hazırlıktır**: hedefler, sıra, aralıklar ve sonucun nereye yazılacağı. Hiçbir ölçüm sonucu içermez; sonuçlar `docs/olcum/2026-12-21-politika.json` ve `docs/izinler/<kimlik>-2026-12-21.taslak.md` dosyalarına yazılır.

Ölçülen şey kaynak API'si değildir: yalnız her aday kaynağın `robots.txt` dosyası ve (varsa) kurum gizlilik/KVKK sayfasıdır. Hedefler `tools/olcum/hedefler.yaml` içinde `politika_` önekiyle durur (12 hedef).

## 1. Değişmez kurallar

- **Kaynak sitelere bu makineden (ev IP'si) HİÇ istek atılmaz**: ne betik, ne tarayıcı, ne `curl`, ne `probe.py`. Cumhurbaşkanlığı siteleri bu IP'yi kesti (ölçüm raporu, 4. tur). Her temas Cloudflare çıkışından (`wrangler dev --remote`) yapılır. `tools/olcum/probe.py` bu görevde ÇALIŞTIRILMAZ.
- **Her URL için tek GET.** Yeniden deneme yok; yönlendirme izlenmez (Worker `redirect: "manual"`; 3xx kodu ve `Location` kaydedilir, takip eden istek yalnız §5'teki yedek hedeflerle).
- TLS doğrulaması kapatılmaz; CAPTCHA/WAF aşılmaz; çerez ve `Origin` gönderilmez; User-Agent dürüsttür (`loop-hukuk-altyapi/<sürüm> (+<iletişim>)`).
- İletişim adresi ortam değişkeninden (`HUKUK_TR_UA_ILETISIM`) gelir. **Hiçbir dosyaya, rapora, commit iletisine ya da bu belgeye yazılmaz.** `.env` / `.dev.vars` dosyalarına dokunulmaz. (`wrangler dev` konsolu `--var` değerlerini yazdırır: o çıktıyı dosyaya yönlendirmeyin.)
- Ham yanıt metni (`govde_metni`) commit edilmez. Kayda yalnız durum kodu, içerik türü, süre, CAPTCHA işareti ve elle yazılmış 1–3 cümlelik özet girer.
- Bu görevde hiçbir manifestin `durum` alanı değişmez; deploy yapılmaz.

## 2. URL tablosu

Koşullar/gizlilik URL'leri bu makineden kaynak sitelere gidilmeden, arama motoru sonuçlarından bulundu (2026-12-21). Sayfaların içeriği ve kapsamı **henüz okunmadı**; arama özetlerindeki ifadeler doğrulanmış sayılmaz.

| Kaynak (kimlik) | robots.txt hedefi | Koşullar / gizlilik hedefi | Not |
|---|---|---|---|
| Bedesten (`bedesten`) | `https://bedesten.adalet.gov.tr/robots.txt` (`politika_bedesten_robots`)<br>`https://mevzuat.adalet.gov.tr/robots.txt` (`politika_bedesten_mevzuat_adalet_robots`) | **bulunamadı** (Bedesten'e özel kullanım koşulları ya da KVKK sayfası yok). En yakın aday: `https://uyap.gov.tr/gizlilik-politikasi` (`politika_bedesten_uyap_gizlilik`), UYAP Bilişim Sistemi gizlilik politikası; Bedesten'i kapsadığı doğrulanmadı | `uyap.gov.tr` manifest `izinli_hostlar`'ında değildir ve eklenmez (yalnız belge okuma). Aranan: Bedesten/UYAP Emsal/mevzuat.adalet.gov.tr + "kullanım koşulları / gizlilik / KVKK aydınlatma"; Adalet Bakanlığı ve BİGM sayfalarında yalnız çağrı merkezi aydınlatma metni çıktı (alakasız). |
| AYM (`aym`) | `https://kararlarbilgibankasi.anayasa.gov.tr/robots.txt` (`politika_aym_robots`)<br>`https://normkararlarbilgibankasi.anayasa.gov.tr/robots.txt` (`politika_aym_norm_robots`) | **kullanım koşulları bulunamadı**. Mahkemenin KVKK sayfası: `https://anayasa.gov.tr/tr/iletisim/kvkk` (`politika_aym_kvkk`); aydınlatma metni PDF'i `https://www.anayasa.gov.tr/media/9205/aym-aydinlatma-metni.pdf` (hedef DEĞİL: Worker PDF metni çıkarmaz; yalnız adres kaydı) | `anayasa.gov.tr` `izinli_hostlar`'da değildir ve eklenmez. Karar sayfalarında "metin editöryal düzeltmelere tabi tutulmuş olabilir" notu görüldü (arama özeti). |
| mevzuat.gov.tr (`mevzuat_gov`) | `https://www.mevzuat.gov.tr/robots.txt` (`politika_mevzuat_gov_robots`) | `https://mevzuat.gov.tr/privacy` (`politika_mevzuat_gov_gizlilik`; yedek `https://www.mevzuat.gov.tr/privacy`: `politika_mevzuat_gov_gizlilik_www`). Bu bir **gizlilik** sayfasıdır; ayrı "kullanım koşulları" **bulunamadı** | Adres arama sonucunda www'suz göründü; yedek yalnız birincil 3xx/404 verirse. |
| Resmî Gazete (`resmi_gazete`) | `https://www.resmigazete.gov.tr/robots.txt` (`politika_resmi_gazete_robots`) | `https://resmigazete.gov.tr/privacy` (`politika_resmi_gazete_gizlilik`; yedek `https://www.resmigazete.gov.tr/privacy`: `politika_resmi_gazete_gizlilik_www`). **Gizlilik** sayfası; ayrı "kullanım koşulları" **bulunamadı** | İlan portalı için ayrı bir telif notu görüldü (arama özeti; yalnız ilan portalı, `eskiler/` için doğrulanmadı). |

Aramalar (hepsi arama motoru; kaynak sitelerine gidilmedi): her kaynak için "kullanım koşulları / gizlilik politikası / KVKK aydınlatma / yasal uyarı / telif" kombinasyonları, `allowed_domains` ile kaynak alan adlarına kısıtlı ve kısıtsız. Hiçbir kaynakta ayrı bir **kullanım koşulları** sayfası çıkmadı; bu yüzden dört kaynakta da `kosullar` büyük olasılıkla `bilinmiyor` kalır ve `durum: aktif` kullanıcı onayı (`docs/izinler/`) ister (§7).

## 3. Zamanlama ve kovalar

| Kova | Hostlar | Hedefler | En erken |
|---|---|---|---|
| `bedesten` | bedesten.adalet.gov.tr, mevzuat.adalet.gov.tr, uyap.gov.tr | 3 | hemen |
| `aym` | kararlarbilgibankasi / normkararlarbilgibankasi.anayasa.gov.tr, anayasa.gov.tr | 3 | hemen |
| `cumhurbaskanligi` | www.mevzuat.gov.tr, mevzuat.gov.tr, www.resmigazete.gov.tr, resmigazete.gov.tr | 4 (+2 yedek) | **2026-12-21 10:30 UTC (13:30 İstanbul) veya sonrası** |

- `cumhurbaskanligi` kovası için **son kayıtlı ölçüm: 2026-12-20 ~10:2x UTC** (`docs/olcum/2026-12-20-worker.json`, `rg_fihrist`…`kaysis_ana`, 6 istek; saat dakika düzeyinde kayıtlı olduğundan 10:30'a yuvarlandı). 24 saat kuralı bu saatten sayılır. O günden sonra aynı kovaya (RG, mevzuat.gov.tr, KAYSIS) başka bir temas yapıldıysa (kabul, kanarya, adaptör denemesi, elle bakış) son tarih ondan sayılır: **başlamadan önce denetleyici bunu teyit eder.** Bu runbook'un kendi isteği de kovanın son ölçümü olur; sonraki ölçüm ≥24 saat sonra.
- Aralık: her istekten sonra **≥ 5 sn** bekleyin (zorunlu alt sınır 3,5 sn: Worker aynı host'a daha sık gelen isteği 429 `hiz_siniri` ile reddeder; `cumhurbaskanligi` kovasında hostlar arası ≥3 sn). Bekleme önceki isteğin bitişinden sayılır. Eşzamanlılık 1: komutlar ardışık, paralel değil.
- Engel belirtisi (§6) görülürse o kova bu oturumda durdurulur ve en az 24 saat dokunulmaz.

## 4. Ön koşullar (başlamadan)

1. **Worker gövde metni döndürmeli.** Mevcut `gateway/src/olcum.ts` yalnız `{http_kodu, sure_ms, icerik_turu, captcha_isaretleri, hata}` döner; kaynağın içeriğini ASLA dönmez. Bu haliyle `robots.txt`'te yalnız 404 → `yok_404` ayırt edilebilir; 200 yanıtının *kuralları* ve gizlilik sayfasının *metni* okunamaz. Politika okuması için `politika_` hedeflerinde `govde_metni` döndüren küçük bir Worker değişikliği gerekir. **Uygulanmadıysa canlı adıma BAŞLAMAYIN**, özellikle `cumhurbaskanligi` kovasını ona harcamayın: tek isteklik 24 saatlik pencere yanar.
2. Hedef listesi güncel: `cd gateway && npm run olcum-hedefleri -- --kontrol` → "güncel".
3. `HUKUK_TR_UA_ILETISIM` ortam değişkeni tanımlı (değeri yazdırmayın): PowerShell'de `if (-not $env:HUKUK_TR_UA_ILETISIM) { throw "HUKUK_TR_UA_ILETISIM yok" }`.
4. `npx wrangler login` yapılmış (`docs/kurulum.md` §A.2).
5. Ham yanıt dizini (commit dışı): `$out = Join-Path $env:TEMP "t12-politika"; New-Item -ItemType Directory -Force $out | Out-Null`.

## 5. Adımlar (PowerShell)

### 5.1 Ölçüm Worker'ını başlat (Faz 1: bedesten ve aym; `OLCUM_CUMHURBASKANLIGI` bayrağı KAPALI)

`gateway` dizininden, **arka plan görevi** olarak (durdurmak için görevi TaskStop ile durdurun; süreç PID'iyle sonlandırmayın). Hazır olunca konsol `Ready on http://…:8787` yazar; adres farklıysa `$U`'yu ona göre ayarlayın.

```powershell
cd gateway
npx wrangler dev --remote -c wrangler.olcum.jsonc --var OLCUM_ACIK:1 --var "OLCUM_UA_ILETISIM:$($env:HUKUK_TR_UA_ILETISIM)"
```

### 5.2 Tek istek yardımcısı

Başka bir PowerShell penceresinde. Yerel Worker'a tek POST atar, yanıtı zaman damgasıyla basar; yerel 4xx/5xx gövdesini de yakalar (Windows PowerShell 5.1 uyumlu).

```powershell
$U = "http://localhost:8787/__olcum"
function Sor([string]$kimlik) {
  $govde = (@{ hedef_kimligi = $kimlik } | ConvertTo-Json -Compress)
  try {
    $y = Invoke-RestMethod -Method Post -Uri $U -ContentType "application/json" -Body $govde
  } catch {
    $y = [pscustomobject]@{ yerel_http = [int]$_.Exception.Response.StatusCode; ayrinti = "$($_.ErrorDetails.Message)" }
  }
  [pscustomobject]@{ kimlik = $kimlik; zaman_utc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"); yanit = $y } | ConvertTo-Json -Depth 6
}
# Durma kuralı (§6): $true dönerse döngü kırılır.
function Engel($r) {
  $y = ($r | ConvertFrom-Json).yanit
  return [bool]($y.yerel_http -or $y.hata -or ($y.http_kodu -in 403,418,428,429) -or ($y.http_kodu -ge 500) -or ($y.captcha_isaretleri.Count -gt 0))
}
```

### 5.3 Faz 1: `bedesten` ve `aym` (hemen yapılabilir)

Önce **ön kontrol**: ilk istek `govde_metni` alanını getirmiyorsa DUR (§4.1: yama uygulanmamış).

```powershell
$faz1 = "politika_bedesten_robots","politika_bedesten_mevzuat_adalet_robots","politika_bedesten_uyap_gizlilik",
        "politika_aym_robots","politika_aym_norm_robots","politika_aym_kvkk"
foreach ($k in $faz1) {
  $r = Sor $k
  $r | Out-File (Join-Path $out "$k.json") -Encoding utf8
  $r
  $y = ($r | ConvertFrom-Json).yanit
  if ($y.http_kodu -and ($null -eq $y.PSObject.Properties["govde_metni"])) { "DUR: Worker govde_metni dönmüyor (§4.1)"; break }
  if (Engel $r) { "DUR: $k engel belirtisi"; break }
  Start-Sleep -Seconds 5
}
```

404 (örn. `politika_bedesten_robots`) engel belirtisi DEĞİLDİR; döngü devam eder. Bayrak kapalıyken `cumhurbaskanligi` hedefleri Worker'dan `403 kova_kapali` alır (kaynağa gidilmez): Faz 1'de o hedefleri denemeyin. Yalnız `bedesten`/`aym` kovaları için bir hata görülürse o kovanın kalanını atlayıp diğerine geçilebilir; neden kayda yazılır.

### 5.4 Faz 2: `cumhurbaskanligi` (yalnız §3'teki en erken saatten sonra)

Faz 1 Worker'ını TaskStop ile durdurun; **kova bayrağıyla** yeniden başlatın (yalnız bu faz için), başka hiçbir kovaya geçmeyin:

```powershell
cd gateway
npx wrangler dev --remote -c wrangler.olcum.jsonc --var OLCUM_ACIK:1 --var OLCUM_CUMHURBASKANLIGI:1 --var "OLCUM_UA_ILETISIM:$($env:HUKUK_TR_UA_ILETISIM)"
```

```powershell
# Önce robots, sonra gizlilik; iki host dönüşümlü. En çok 4 istek.
$faz2 = "politika_resmi_gazete_robots","politika_mevzuat_gov_robots","politika_resmi_gazete_gizlilik","politika_mevzuat_gov_gizlilik"
foreach ($k in $faz2) {
  $r = Sor $k
  $r | Out-File (Join-Path $out "$k.json") -Encoding utf8
  $r
  $y = ($r | ConvertFrom-Json).yanit
  if ($y.http_kodu -and ($null -eq $y.PSObject.Properties["govde_metni"])) { "DUR: Worker govde_metni dönmüyor (§4.1)"; break }
  if (Engel $r) { "DUR: $k engel belirtisi: kova en az 24 saat dokunulmaz"; break }
  Start-Sleep -Seconds 5
}
```

**Yedek hedefler** (`*_gizlilik_www`): yalnız ilgili birincil gizlilik hedefi **3xx ya da 404** döndürdüyse ve başka engel belirtisi yoksa, 5 sn sonra TEK kez:

```powershell
Start-Sleep -Seconds 5; Sor "politika_resmi_gazete_gizlilik_www"   # ya da politika_mevzuat_gov_gizlilik_www
```

En kötü durumda `cumhurbaskanligi` kovasına toplam 6 istek gider (12-20 oturumuyla aynı büyüklük, ban görülmedi). `politika_*_robots` 3xx döndürürse takip edilmez: `Location` kaydedilir, `robots: bilinmiyor` olur (KVKK emsali: 302 → `bilinmiyor`).

### 5.5 Bitiş

Worker görevini TaskStop ile durdurun. Deploy edilen bir şey yoktur; temizlenecek kaynak yoktur.

## 6. Durma kuralları (kova bu oturumda durur)

- Bağlantı sıfırlanması / zaman aşımı / `hata` alanı dolu (`hata` TLS, DNS, `ECONNRESET`…), HTTP 403, 418, 428, 429, herhangi bir 5xx ya da 522/526, `captcha_isaretleri` boş değil, Worker 429 `hiz_siniri` (kaynağa gitmeyen yerel bir reddir; aralığı kısalttığınız demektir: döngü durur, ≥ 5 sn bekleyip kalan hedeften elle sürdürün).
- 404 ve 3xx engel değildir: yalnız sonuçtur.
- `cumhurbaskanligi` kovasında engel belirtisi: 24 saat boyunca o kovaya hiçbir şey gönderilmez; sonuç "ölçülemedi: <belirti>" diye kaydedilir.

## 7. Sonucu kaydetme

1. **Ham kayıt** `docs/olcum/2026-12-21-politika.json`: `[{kimlik, zaman_utc, yanit: {http_kodu, sure_ms, icerik_turu, captcha_isaretleri, hata}, ozet}]` (`docs/olcum/2026-12-20-worker.json` biçimi). `govde_metni` ve iletişim adresi girmez; `ozet` elle yazılır.
2. **Manifestler** (`sources/<kimlik>.yaml`; yalnız bu alanlar): `robots`, `kosullar`, `olcum.tarih: "2026-12-21"`, `olcum.rapor: docs/olcum/2026-12-21-politika.json`; üstteki yorum satırlarındaki eski "robots okunamadı" notları (mevzuat_gov, resmi_gazete) güncellenir. **`durum` bu adımda değişmez.**

   `robots` eşlemesi (bizim UA belirteci `loop-hukuk-altyapi`):

   | Worker sonucu | `robots` |
   |---|---|
   | 404 / 410 | `yok_404` |
   | 200 `text/plain`; bizi kapsayan (`User-agent: *` ya da `loop-hukuk-altyapi`) grup yok ya da `Disallow:` boş ya da kapsamın dışında | `izinli` |
   | 200 `text/plain`; adaptörün kullandığı yollardan en az biri bizi kapsayan grupta `Disallow` | `kisitli` |
   | 200 `text/plain`; bizi kapsayan grupta `Disallow: /` | `yasak` (aktif olamaz, istisna yok) |
   | 200 `text/html` (SPA'ya düşme), 3xx, 401/403/429, 5xx, `hata`, ölçülemedi | `bilinmiyor` |

   Adaptörün kullandığı yollar: bedesten `/emsal-karar/…`, `/mevzuat/…`; aym `/api/core/public/search`; mevzuat_gov `/Anasayfa/MevzuatDatatable`, `/anasayfa/MevzuatFihristDetayIframe`, `/MevzuatMetin/`; resmi_gazete `/eskiler/…`. `Crawl-delay` varsa manifest `hiz` ile karşılaştırılır (yavaş olan geçerlidir) ve izin dosyasına yazılır.

   `kosullar` eşlemesi (gizlilik/KVKK metni içerik **kullanım koşulu değildir**; yalnız o sayfa bulunduysa `bilinmiyor` değişmez):

   | Sayfa ne diyor | `kosullar` |
   |---|---|
   | Sayfa yok / okunamadı / yalnız kişisel veri aydınlatması | `bilinmiyor` |
   | Yeniden kullanıma ya da otomatik erişime açıkça izin veriyor ya da açık lisans (örn. CC0/CC-BY) | `izinli` |
   | Kullanım için şart/sınır koyuyor (kaynak gösterme, ticari yasak, oran sınırı), yasaklamıyor | `kisitli` |
   | Çoğaltma / otomatik erişim için yazılı izin istiyor | `yazili_izin_gerekli` |

3. **İzin dosyaları** `docs/izinler/{bedesten,aym,mevzuat_gov,resmi_gazete}-2026-12-21.taslak.md` (taslaklar hazır): her `<<DOLDUR…>>` yer tutucusu doldurulur (`git grep -n "<<DOLDUR" -- docs/izinler` boş dönmeli), §7 Karar'ı **yalnız kullanıcı** verir. Dikkat: `hukuk_tr.manifest.izin_dosyasi_var_mi` yalnız `<kimlik>-<tarih>.md` adının VARLIĞINA bakar, içeriğe bakmaz; tam adlı bir dosya (boş taslak bile) aktif-politika denetimini geçirir ve `adapters-tr/tests/test_manifest_politika.py::test_dogrula_hepsi_hatalari_toplar` ile `adapters-tr/tests/test_servis.py::test_onay_dosyasi_olan_gri_kaynak_aktif_olabilir_ama_dosya_yoksa_acilmaz` testlerini bozar. Bu yüzden taslaklar `.taslak.md` ile biter. Kullanıcı kararı §7'ye yazıldıktan SONRA onaylı ada çevrilir: `git mv docs/izinler/<kimlik>-2026-12-21.taslak.md docs/izinler/<kimlik>-2026-12-21.md` (içindeki `TASLAK` bandı da silinir) ve ancak ondan sonra `durum: aktif` yapılır.
4. **Doğrulama** (kayıt sonrası): 
   ```powershell
   uv run --project adapters-tr python sources/validate.py
   cd gateway; npm run manifest; npm run manifest -- --kontrol
   cd ..\adapters-tr; uv run --locked pytest -q
   ```
   `robots: yasak` olan kaynak aktif olamaz; `robots`/`kosullar` `izinli`/`yok_404` değilse `durum: aktif` için izin dosyası şarttır (`adapters-tr/hukuk_tr/manifest.py` `politika_hatalari`).
5. **Commit kapsamı** (denetleyici): `sources/` + `docs/izinler/` + `docs/olcum/2026-12-21-politika.json` + üretilen `gateway/src/uretilen/manifestler.json`; Task 11'den park edilen `docs/olcum/2026-12-20-sunucu.json` ve `2026-12-20-worker.json` dosyalarının commit'i ve manifestlerdeki `olcum` göndermeleri de burada yapılır.

## 8. Bu belgenin kapsamadığı

- "Her kaynağın kendi arayüzünde elle kanarya" (`kanarya.elle_dogrulandi`): ev IP'sinden tarayıcı gerektirir; kullanıcıya sorulur, bu runbook'un parçası değildir.
- `durum: aktif` kararı ve kuruma yazılı soru (izin dosyası §6 seçenek B): kullanıcının kararıdır.
- Kaynak API işlevleri (arama, metin): Task 13 canlı kabulüdür.
