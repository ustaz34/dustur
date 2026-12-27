// docs/kurulum.md: alan adısız (workers.dev) kurulum yolunun belgede bulunduğunu doğrular (Task 18); TR işçisi, Tunnel, Workers VPC ve cloudflared bölümleri
// emekli edildi (2026-12-20) ve tek paragrafa indi: eski kurulum adımlarının belgeye geri sızmadığı da burada denetlenir.
//
// Düz Node testi: yalnız dosyayı okur. Komut sözdizimi wrangler 4.176'nın `--help` çıktısı ve Cloudflare belgesine karşı elle doğrulandı
// (bkz. belgedeki «Doğrulama notu»); burada yalnız belgenin kilit parçalarının silinmediği (sürüklenme) denetlenir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { TAKIP_BASLANGIC_GUNU, TAKIP_ISTEK_AZAMI, TAKIP_RG_AZAMI } from "../src/arsiv/takip";
import { ISTEK_AZAMI } from "../src/doktrin/openaire-topla";
import { GELISTIRME_ANAHTARI_ASGARI_UZUNLUK } from "../src/erisim";
import { DOGRULAMA_TAZELIK_GUN } from "../src/uyum/motor";
import { NOBET_ISTEK_AZAMI } from "../src/uyum/nobet";
import { DOKTRIN_CRONU, DOLDURMA_CRONU, GECE_CRONU, KANARYA_CRONU } from "../src/zamanlanmis";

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

// Sayılar kodun sabitleriyle karşılaştırılır: sabit değişince belge burada kırılır.
describe("belgelerin söylediği sayılar kodla aynıdır", () => {
  const oku = (...yol: string[]): string => readFileSync(join(KOK, ...yol), "utf-8");
  const kurulum = oku("docs", "kurulum.md");
  const readme = oku("README.md");
  const notlar = oku("docs", "yayin-notlari.md");
  const kisa = kurulum.slice(kurulum.indexOf("## En kısa yol"), kurulum.indexOf("## Kurulum sırası"));
  const a4 = kurulum.slice(kurulum.indexOf("### A.4 "), kurulum.indexOf("### A.5 "));
  const gunAdi = (gun: string): string => new Date(`${gun}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  test("dört Cron'un tablosu: kime gider, en çok kaç istek", () => {
    const satir = (cron: string): string => a4.split("\n").find((s) => s.startsWith(`| \`${cron}\` `)) ?? "";
    expect(satir(KANARYA_CRONU)).toContain("etkin her kaynağa bir deneme sorgusu");
    expect(satir(GECE_CRONU)).toContain(`en çok ${TAKIP_ISTEK_AZAMI} istek, en çok ${TAKIP_RG_AZAMI}'i Resmî Gazete'ye`);
    expect(satir(GECE_CRONU)).toContain(`Bedesten'e en çok ${NOBET_ISTEK_AZAMI} istek`);
    expect(satir(DOLDURMA_CRONU)).toContain("kaynak sitelere istek yok");
    expect(satir(DOKTRIN_CRONU)).toMatch(/Crossref.*DOAJ/);
    expect(satir(DOKTRIN_CRONU)).toContain(`OpenAIRE'ye en çok ${ISTEK_AZAMI} istek`);
  });

  test("günlük denemenin dakikası: kısa kurulum seçer, tam kurulumda kuran yazar", () => {
    expect(kisa).not.toMatch(/09[.:]17/); // o, ana kurulumun saatidir
    expect(kisa).toMatch(/deneme[^.]*rastgele/);
    expect(a4).toContain("kendi dakikanızı yazın");
    // Yer tutucu verilir, hazır örnek verilmez: kopyalanan örnek yeni ortak dakika olurdu.
    expect(a4).toMatch(/`<dakika> <saat> \* \* \*`[^;]*0–59 arası kendi sayınız/);
    const gunluk = [kurulum, readme, notlar].flatMap((b) => b.match(/\b\d{1,2} \d{1,2} \* \* \*/g) ?? []);
    expect(new Set(gunluk)).toEqual(new Set([KANARYA_CRONU, GECE_CRONU, DOKTRIN_CRONU]));
  });

  test("geç kuran, takibin nereden başladığını ve ne kadar geride kaldığını bilir", () => {
    expect(a4).toContain(`${gunAdi(TAKIP_BASLANGIC_GUNU)}'dan başlar`);
    expect(a4).toMatch(/altı ay sonra[^.]*gecede yetişir/);
  });

  test("süre hesabının durduğu gün, kurulumu anlatan iki belgede de yazılıdır", () => {
    const gunler = [...readFileSync(join(KOK, "gateway", "src", "uretilen", "sureler.json"), "utf-8").matchAll(/"dogrulama_tarihi":\s*"([\d-]{10})"/g)].map((e) => e[1]!).sort();
    const son = new Date(Date.parse(`${gunler[0]}T00:00:00Z`) + DOGRULAMA_TAZELIK_GUN * 86_400_000).toISOString().slice(0, 10);
    const guncelleme = kisa.slice(kisa.indexOf("**Güncelleme.**"), kisa.indexOf("**Kaldırma.**"));
    for (const metin of [guncelleme, a4, readme]) expect(metin).toContain(`${gunAdi(son)}'ye kadar güncelleyin`);
  });

  test("konuyla madde araması kanun tohumu ister: README, sıra tablosu ve §D.4 söyler", () => {
    const d4 = kurulum.slice(kurulum.indexOf("### D.4 "), kurulum.indexOf("### D.5 "));
    const adim15 = kurulum.split("\n").find((s) => s.startsWith("| 15 |"));
    for (const metin of [readme, adim15, d4]) expect(metin).toMatch(/konu[^.|]*`mevzuat-tohum`/);
  });

  test("kısa kurulumda kaynak nöbeti yoktur ve tablo bunu söyler", () => {
    expect(kisa).toMatch(/^\| Kaynak nöbeti[^|]*\| .*`nobet_guncel_degil`.*\|$/m);
  });

  test("kayıt ve belirteç isteğinin gövde sınırı", () => {
    const kib = /OAUTH_GOVDE_AZAMI_BAYT = (\d+) \* 1024;/.exec(oku("gateway", "src", "index.ts"))![1];
    expect(kurulum).toContain(`gövdesi ${kib} KiB'ı aşan istek \`413\` alır`);
  });

  test("yayın notlarının «canlı» sözü ana kurulumu anlatır; tam sayımın süresi iki belgede aynıdır", () => {
    expect(notlar.slice(0, 1_200)).toMatch(/«canlı» sözü ana kurulumu anlatır[^.]*arşiviniz boş başlar/);
    const sure = /Hesap: (\S+ saat)/.exec(oku("docs", "karar-sayimi.md"))![1]!;
    expect(notlar.split("\n").find((s) => s.startsWith("- **Bütün arşivin karar sayımı"))).toContain(`hesap ${sure}`);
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
    const uretim = `node -p "require('crypto').randomBytes(48).toString('base64url')"`;
    expect(bolum).toContain(`export GELISTIRME_API_ANAHTARI="$(${uretim})"`);
    expect(bolum).toContain(`$env:GELISTIRME_API_ANAHTARI = ${uretim}`);
  });

  test("uretilen_anahtar_asgari_uzunlugu_gecer_ve_belge_siniri_soyler", () => {
    const bayt = Number(/randomBytes\((\d+)\)\.toString\('base64url'\)/.exec(bolum)?.[1]);
    expect(Number.isInteger(bayt)).toBe(true);
    expect(Buffer.alloc(bayt).toString("base64url").length).toBeGreaterThanOrEqual(GELISTIRME_ANAHTARI_ASGARI_UZUNLUK);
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
