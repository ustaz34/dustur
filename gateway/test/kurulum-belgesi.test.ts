// docs/kurulum.md: alan adısız (workers.dev) kurulum yolunun belgede bulunduğunu doğrular (Task 18); TR işçisi, Tunnel, Workers VPC ve cloudflared bölümleri
// emekli edildi (2026-12-20) ve tek paragrafa indi: eski kurulum adımlarının belgeye geri sızmadığı da burada denetlenir.
//
// Düz Node testi: yalnız dosyayı okur. Komut sözdizimi wrangler 4.176'nın `--help` çıktısı ve Cloudflare belgesine karşı elle doğrulandı
// (bkz. belgedeki «Doğrulama notu»); burada yalnız belgenin kilit parçalarının silinmediği (sürüklenme) denetlenir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { GELISTIRME_ANAHTARI_ASGARI_UZUNLUK } from "../src/erisim";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("docs/kurulum.md: alan adısız yol", () => {
  const belge = readFileSync(join(KOK, "docs", "kurulum.md"), "utf-8");

  test("tr_isci_tunnel_vpc_cloudflared_emekli_notu_tek_paragraf", () => {
    // Emeklilik notu belgede TEK yerde ve tek paragrafta durur (blockquote'un ilk paragrafı).
    expect(belge.match(/emekli \(2026-12-20\)/g)).toHaveLength(1);
    const baslangic = belge.indexOf("> **TR işçisi, Cloudflare Tunnel, Workers VPC ve `cloudflared`: emekli (2026-12-20).**");
    expect(baslangic).toBeGreaterThan(0);
    const paragraf = belge.slice(baslangic, belge.indexOf("\n\n", baslangic));
    expect(paragraf.split("\n").every((satir) => satir.startsWith(">"))).toBe(true); // tek blockquote bloğu (arada boş satır yok)
    // Eski bir kurulumdan geçenler için: işçi secret'larını silme ve VPC/Tunnel'ı kaldırma yönergesi.
    for (const parca of ["TR_ISCI_ANAHTARI", "TR_ISCI_URL", "TR_ISCI_ACCESS_ID", "TR_ISCI_ACCESS_SECRET", "wrangler secret delete", "wrangler vpc service delete", "wrangler tunnel delete"]) {
      expect(paragraf, parca).toContain(parca);
    }
    expect(paragraf).toMatch(/adapters-tr\/`[^.]*çalıştırılmaz/);
  });

  test("eski_kurulum_adimlari_ve_komutlari_belgede_yok", () => {
    // Emekli yolun kurulum komutları ve bölümleri belgeye geri sızmamalı (yalnız emeklilik paragrafı anar).
    for (const komut of ["wrangler vpc service create", "--tunnel-id", "--http-port", "wrangler tunnel create", "wrangler tunnel run", "cloudflared tunnel", "cloudflared service install", "uv tool install", "hukuk-tr\n"]) {
      expect(belge, komut).not.toContain(komut);
    }
    for (const bolum of ["## 1. Gereksinimler", "## 2. İşçiyi kurma", "## 4. Tunnel", "## 5. Erişim", "UDP 7844", "HUKUK_TR_ANAHTARI"]) {
      expect(belge, bolum).not.toContain(bolum);
    }
    expect(belge).not.toContain("wrangler secret put TR_ISCI");
  });

  test("access_yol_bazli_authorize_ve_worker_duzeyi_access_kullanilmaz", () => {
    expect(belge).toContain("/authorize");
    expect(belge).toMatch(/Worker düzeyinde Access.*kullanılmaz|kullanılmaz.*Worker düzeyinde Access/s);
  });

  test("ua_iletisim_kurulumu_belgelenmis", () => {
    const bolum = belge.slice(belge.indexOf("### A.3 "), belge.indexOf("### A.4 "));
    expect(bolum.length).toBeGreaterThan(500);
    expect(bolum).toContain("### A.3 Kaynaklar için iletişim adresi (`UA_ILETISIM`)");
    expect(bolum).toContain("User-Agent: loop-hukuk-altyapi/<sürüm> (+<UA_ILETISIM>)");
    expect(bolum).toMatch(/parantez ve satır sonu içeremez/);
    expect(bolum).toMatch(/HİÇ istek çıkmaz/); // kapalı başarısız
    expect(bolum).toContain("ayristirma");
    expect(bolum).toContain("yapilandirma");
    expect(bolum).toContain("--var UA_ILETISIM:<adres>");
    expect(bolum).toContain("wrangler.yerel.jsonc"); // git dışı yerel kopyada verilebilir
    expect(bolum).toMatch(/\.dev\.vars/);
    // §A.5 değişken tablosunda da yer alır ve sorun giderme tablosu boş UA'yı anar.
    expect(belge).toMatch(/\| `UA_ILETISIM` \|/);
    expect(belge).toMatch(/Araçlar `ayristirma` \/ `yapilandirma` döner/);
  });

  test("alan_adli_kapi_isteye_bagli_olarak_korunur", () => {
    expect(belge).toContain("### A.11 Alan adlı kapı (isteğe bağlı)");
    expect(belge).toMatch(/isteğe bağlı/i);
    expect(belge).toContain('"routes": [{ "pattern": "hukuk.ornek.com", "custom_domain": true }]');
  });

  test("gercek_degerler_git_disi_yerel_yapilandirmada_ve_config_bayragi_ile", () => {
    expect(belge).toContain("wrangler.yerel.jsonc");
    expect(belge).toMatch(/wrangler deploy -c wrangler\.yerel\.jsonc/);
    expect(belge).toContain("git check-ignore");
    expect(belge).toMatch(/izlenen[^.]*wrangler\.jsonc[^.]*YAZMAYIN/s);
    expect(belge).toContain("### A.4 Git dışı yerel yapılandırma kopyası");
  });

  test("kuru_kosu_ve_ilk_canli_denemede_dogrulanacaklar", () => {
    expect(belge).toContain("--dry-run");
    expect(belge).toContain("A.9 İlk canlı denemede doğrulanacaklar");
    const bolum = belge.slice(belge.indexOf("### A.9 "), belge.indexOf("### A.10 "));
    for (const konu of ["UA_ILETISIM", "Cloudflare çıkışı", "Durable Object", "kanarya"]) {
      expect(bolum, konu).toContain(konu);
    }
    // Kuru koşu çıktısı artık VPC bağlamasını listelemez.
    expect(belge).not.toMatch(/env\.TR_ISCI/);
  });
});

describe("docs/kurulum.md: Zero Trust'sız geçici yayın (geliştirme anahtarıyla)", () => {
  const belge = readFileSync(join(KOK, "docs", "kurulum.md"), "utf-8");
  const bolum = belge.slice(belge.indexOf("### A.10 "), belge.indexOf("### A.11 "));

  test("bolum_var_ve_basligi_dogru", () => {
    expect(bolum.length).toBeGreaterThan(500);
    expect(bolum).toContain("### A.10 Zero Trust'sız geçici yayın (geliştirme anahtarıyla)");
  });

  test("anahtar_uretimi_powershell_ve_bash_karsiliklari", () => {
    expect(bolum).toContain("secrets.token_urlsafe(48)");
    expect(bolum).toContain("export GELISTIRME_API_ANAHTARI=");
    expect(bolum).toContain("$env:GELISTIRME_API_ANAHTARI = python");
  });

  test("uretilen_anahtar_asgari_uzunlugu_gecer_ve_belge_siniri_soyler", () => {
    // `secrets.token_urlsafe(N)` N bayttan ceil(4N/3) karakterlik (dolgusuz base64url) metin üretir.
    const bayt = Number(/secrets\.token_urlsafe\((\d+)\)/.exec(bolum)?.[1]);
    expect(Number.isInteger(bayt)).toBe(true);
    expect(Math.ceil((bayt * 4) / 3)).toBeGreaterThanOrEqual(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK);
    expect(bolum).toContain(`**${GELISTIRME_ANAHTARI_ASGARI_UZUNLUK} karakterden kısa**`);
    expect(bolum).toContain("GELISTIRME_ANAHTARI_ASGARI_UZUNLUK");
    expect(bolum).toMatch(/SESSİZCE reddeder/);
    expect(bolum).not.toMatch(/asgari uzunluk zorlamaz/); // eski (artık yanlış) iddia
  });

  test("kisa_anahtar_401_sorun_giderme_satiri_var", () => {
    expect(belge).toMatch(/Geliştirme anahtarıyla 401 \(anahtar doğru görünüyor\) \| `GELISTIRME_API_ANAHTARI` 32 karakterden kısa/);
  });

  test("anahtar_parola_yoneticisinde_saklanir_ve_oturumdan_temizlenir", () => {
    expect(bolum).toMatch(/parola yöneticisine kaydedin/);
    expect(bolum).toContain("Set-Clipboard");
    expect(bolum).toMatch(/Cloudflare secret'ı sonradan okunamaz/);
    // Oturumdan temizleme: bash ve PowerShell karşılıkları (anahtar ve kabul betiğinin belirteci).
    expect(bolum).toContain("unset GELISTIRME_API_ANAHTARI HUKUK_MCP_TOKEN");
    expect(bolum).toContain("Remove-Item Env:GELISTIRME_API_ANAHTARI, Env:HUKUK_MCP_TOKEN");
  });

  test("waf_hiz_siniri_onerisi_alan_adi_kosuluna_baglidir", () => {
    expect(bolum).toMatch(/alan adı\/bölge eklenirse[^|]*WAF hız sınırı kuralı/);
    expect(bolum).toMatch(/alan adı\/bölge olmadan uygulanamaz/);
    expect(bolum).not.toMatch(/WAF'ta `\/mcp` için de bir hız sınırı kuralı tanımlayın/); // eski koşulsuz öneri
  });

  test("secret_stdin_ile_verilir_komut_satirina_yazilmaz", () => {
    expect(bolum).toContain("printf '%s' \"$GELISTIRME_API_ANAHTARI\" | npx wrangler secret put GELISTIRME_API_ANAHTARI");
    expect(bolum).toContain("$env:GELISTIRME_API_ANAHTARI | npx wrangler secret put GELISTIRME_API_ANAHTARI");
  });

  test("deploy_ORTAM_gelistirme_ile_ve_authorize_kapali_kalir", () => {
    expect(bolum).toContain("--var ORTAM:gelistirme");
    expect(bolum).toMatch(/`\/authorize` kapalı kalır/);
    expect(bolum).toMatch(/ACCESS_\*` verilmez/);
  });

  test("anahtar_donduruldugu_ve_paylasilmadigi_yazili", () => {
    expect(bolum).toMatch(/düzenli döndürün/);
    expect(bolum).toMatch(/paylaşmayın/);
    expect(bolum).toMatch(/yalnız kurulum sahibi ve kabul testleri/);
  });

  test("urunlestirme_adimlari_zero_trust_uretim_ve_anahtar_silme", () => {
    expect(bolum).toContain("Zero Trust'ı kurun");
    expect(bolum).toContain("ORTAM=uretim");
    expect(bolum).toContain("npx wrangler secret delete GELISTIRME_API_ANAHTARI");
  });

  test("kabul_betigi_anahtari_ortam_degiskeninden_okur", () => {
    expect(bolum).toContain("HUKUK_MCP_TOKEN");
    expect(bolum).toContain("tools/kabul/kabul.py --mcp-url");
  });

  test("ORTAM_gelistirme_in_actigi_yerler_tablosu_tek_yeri_listeler", () => {
    expect(bolum).toContain("gelistirmeAnahtariGecerliMi");
    // Eski TR işçisi istemcisinin iki yeri (http izni, loopback istisnası) istemciyle birlikte kalktı; tabloda satırları yoktur.
    for (const eski of ["adresKur(", "adresYerelMi", "tr-istemci"]) expect(bolum, eski).not.toContain(eski);
    expect(bolum.match(/^\| [0-9]+ \|/gm)).toHaveLength(1);
    expect(bolum).toMatch(/hata ayrıntısı ya da günlük düzeyini `ORTAM`'a bağlayan \*\*hiçbir\*\* kod yoktur/i);
  });
});
