// Sahte başarı ve captcha algılayıcıları testleri: `src/kaynak/algila.ts`.
// Python karşılığı: `adapters-tr/tests/test_algila.py` (aynı adlar ve beklentiler).

import { describe, expect, test } from "vitest";

import { captchaVarMi, ENGEL_GOVDE_AZAMI, sahteBasariMi, type AlgilaYaniti } from "../../src/kaynak/algila";
import { CAPTCHA_ISARETLERI } from "../../src/olcum";

function yanit(
  metin = "",
  { url = "https://kaynak.test/ara", icerikTuru = "text/html; charset=utf-8", veri }: { url?: string; icerikTuru?: string | null; veri?: unknown } = {},
): AlgilaYaniti {
  return {
    sonUrl: url,
    basliklar: icerikTuru ? new Headers({ "content-type": icerikTuru }) : new Headers(),
    bayt: new TextEncoder().encode(metin),
    metin,
    json: veri,
  };
}

const F5_SAYFASI =
  "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Please consult with your administrator.<br><br>Your support ID is: 1234567890</body></html>";

describe("200 kodlu engel sayfası (Tur 7 O, I-1)", () => {
  test("bilinen cümle kısa gövdede ya da <title> başında işaret sayılır; büyük/küçük harf fark etmez", () => {
    expect(captchaVarMi(F5_SAYFASI, null, 200)).toEqual(["request rejected", "the requested url was rejected"]);
    expect(captchaVarMi("THE REQUESTED URL WAS REJECTED", null, 200)).toEqual(["the requested url was rejected"]);
    expect(captchaVarMi(`<title> Request Rejected</title>${"x".repeat(ENGEL_GOVDE_AZAMI)}`, null, 200)).toEqual(["request rejected"]); // uzun gövdede yalnız başlık
  });

  test("uzun gövdenin metninde geçen cümle işaret DEĞİLDİR; başlığın ortasında da", () => {
    const uzun = "MADDE 1- (1) hüküm. ".repeat(400);
    expect(captchaVarMi(`${uzun}<p>The requested URL was rejected</p>`, null, 200)).toEqual([]);
    expect(captchaVarMi(`<title>Kurul kararı: Request Rejected iletisi</title>${uzun}`, null, 200)).toEqual([]);
  });
});

describe("sahte başarı", () => {
  test("404_html_yonlendirmesi_ayristirma", () => {
    const y = yanit("<html>Sayfa bulunamadı</html>", { url: "https://www.mevzuat.gov.tr/404.html" });
    expect(sahteBasariMi(y, "html")).toBe("ayristirma");
    expect(sahteBasariMi(y, "json")).toBe("ayristirma");
    expect(sahteBasariMi(y, "bayt")).toBe("ayristirma");
  });

  test("404_html_yalniz_yol_kismina_bakilir", () => {
    expect(sahteBasariMi(yanit("<p>x</p>", { url: "https://k.test/a/404.html?x=1" }), "html")).toBe("ayristirma");
    expect(sahteBasariMi(yanit("<p>x</p>", { url: "https://k.test/a?devam=/404.html" }), "html")).toBeNull();
    expect(sahteBasariMi(yanit("<p>x</p>", { url: "https://k.test/404.htm" }), "html")).toBeNull();
  });

  test("json_beklenirken_html_ayristirma", () => {
    expect(sahteBasariMi(yanit("<!DOCTYPE html><html>hata</html>"), "json")).toBe("ayristirma");
    expect(sahteBasariMi(yanit("  \n<html>hata</html>"), "json")).toBe("ayristirma");
    expect(sahteBasariMi(yanit("\ufeff<html>hata</html>", { icerikTuru: "application/json" }), "json")).toBe("ayristirma");
    // içerik türü html ve gövde ayrıştırılamadıysa da html sayılır
    expect(sahteBasariMi(yanit("Hata oluştu", { icerikTuru: "text/html" }), "json")).toBe("ayristirma");
  });

  test("json_beklenirken_gercek_json_sahte_degildir", () => {
    expect(sahteBasariMi(yanit('{"a": 1}', { icerikTuru: "application/json", veri: { a: 1 } }), "json")).toBeNull();
    // sunucu türü yanlış etiketlese de gövde ayrıştırıldıysa sahte başarı yoktur
    expect(sahteBasariMi(yanit('{"a": 1}', { icerikTuru: "text/html", veri: { a: 1 } }), "json")).toBeNull();
    expect(sahteBasariMi(yanit("[]", { icerikTuru: null, veri: [] }), "json")).toBeNull();
  });

  test("html_ya_da_bayt_beklenirken_html_sahte_degildir", () => {
    expect(sahteBasariMi(yanit("<html>tamam</html>"), "html")).toBeNull();
    expect(sahteBasariMi(yanit("<html>tamam</html>"), "bayt")).toBeNull();
  });

  test("basliklar_duz_dict_olabilir_ve_buyuk_kucuk_harf_ayirmaz", () => {
    const y: AlgilaYaniti = {
      sonUrl: "https://k.test/x",
      basliklar: { "Content-Type": "text/html" },
      bayt: new TextEncoder().encode("Hata"),
      metin: "Hata",
    };
    expect(sahteBasariMi(y, "json")).toBe("ayristirma");
  });

  test("metin boşsa bayttan (ilk 2048) bakılır", () => {
    const y: AlgilaYaniti = { sonUrl: "https://k.test/x", basliklar: null, bayt: new TextEncoder().encode("  <html>hata</html>"), metin: "" };
    expect(sahteBasariMi(y, "json")).toBe("ayristirma");
  });
});

describe("captcha", () => {
  test("isDisplayCaptcha_true_insan_dogrulamasi", () => {
    expect(captchaVarMi("var isDisplayCaptcha: true;", {})).toContain("isDisplayCaptcha: true");
    expect(captchaVarMi('{"isDisplayCaptcha":true,"x":1}', {})).toContain("isDisplayCaptcha: true");
    expect(captchaVarMi('{"isDisplayCaptcha" : "true"}', {})).toContain("isDisplayCaptcha: true");
    expect(captchaVarMi("isdisplaycaptcha = TRUE", {})).toContain("isDisplayCaptcha: true");
    const bulunan = captchaVarMi('<html><p id="isDisplayCaptcha">true</p></html>', {});
    expect(bulunan).toContain('<p id="isDisplayCaptcha">true');
    expect(bulunan).toContain("DisplayCaptcha");
  });

  test("isDisplayCaptcha_false_captcha_degil", () => {
    // Danıştay sayfasında gerçek bayrak `<p id="isDisplayCaptcha">false</p>`: normal sayfa captcha sayılmaz
    expect(captchaVarMi('<p id="isDisplayCaptcha">false</p>', {})).toEqual([]);
    expect(captchaVarMi('<p id="isDisplayCaptcha" class="x">\n  false</p>', {})).toEqual([]);
    expect(captchaVarMi('{"isDisplayCaptcha": false}', {})).toEqual([]);
    expect(captchaVarMi("isDisplayCaptcha = 'false';", {})).toEqual([]);
  });

  test("isDisplayCaptcha_false_ve_true_birlikte_ise_true_bulunur", () => {
    const bulunan = captchaVarMi('{"isDisplayCaptcha": false}<p id="isDisplayCaptcha">true</p>', {});
    expect(bulunan).toContain('<p id="isDisplayCaptcha">true');
    expect(captchaVarMi('{"isDisplayCaptcha": false}<p id="isDisplayCaptcha">false</p>', {})).toEqual([]);
  });

  test("ciplak_DisplayCaptcha_isareti", () => {
    // emsal "FMTE" alanında yalnız `DisplayCaptcha` anahtarı görünür (spec §5.7.6)
    expect(captchaVarMi('{"FMTE": "DisplayCaptcha"}', {})).toEqual(["DisplayCaptcha"]);
    expect(captchaVarMi("window.displaycaptcha()", {})).toEqual(["DisplayCaptcha"]);
  });

  test.each([
    ["<script>reCaptchaTimeout()</script>", "reCaptchaTimeout"],
    ["<DIV DATA-SITEKEY='x'>", "data-sitekey"],
    ["RECAPTCHATIMEOUT", "reCaptchaTimeout"],
  ])("diger_govde_isaretleri: %s", (govde, isaret) => {
    expect(captchaVarMi(govde, {})).toEqual([isaret]);
  });

  test("g_recaptcha_div_data_sitekey_ile_iki_isaret_verir (R3 I-2: g-recaptcha artık işaret)", () => {
    expect(captchaVarMi('<div class="g-recaptcha" data-sitekey="6Lc"></div>', {})).toEqual(["data-sitekey", "g-recaptcha"]);
  });

  test("captcha_basliklari", () => {
    expect(captchaVarMi("", new Headers({ "X-Captcha-Verified": "false" }))).toEqual(["header:x-captcha-verified"]);
    expect(captchaVarMi("", { "x-captcha-token": "t", "X-Captcha-Verified": "f" })).toEqual(["header:x-captcha-token", "header:x-captcha-verified"]);
    expect(captchaVarMi("", { "Content-Type": "text/html" })).toEqual([]);
  });

  test("isaretsiz_govde_ve_basliksiz_cagri", () => {
    expect(captchaVarMi("<html>Normal sayfa; hiçbir işaret yok</html>", {})).toEqual([]);
    expect(captchaVarMi("", null)).toEqual([]);
    expect(captchaVarMi("", new Headers())).toEqual([]);
  });

  test("birden_cok_isaret_sirali_ve_tekrarsiz", () => {
    const govde = 'data-sitekey="x" data-sitekey="y" reCaptchaTimeout isDisplayCaptcha: true <p id="isDisplayCaptcha">true</p>';
    const bulunan = captchaVarMi(govde, {});
    expect(new Set(bulunan).size).toBe(bulunan.length);
    expect(new Set(bulunan)).toEqual(new Set(["isDisplayCaptcha: true", '<p id="isDisplayCaptcha">true', "DisplayCaptcha", "reCaptchaTimeout", "data-sitekey"]));
    // Python'daki sabit sıra: bayrak(metin), bayrak(etiket), çıplak, reCaptchaTimeout, data-sitekey
    expect(bulunan).toEqual(["isDisplayCaptcha: true", '<p id="isDisplayCaptcha">true', "DisplayCaptcha", "reCaptchaTimeout", "data-sitekey"]);
  });
});

// Düşmanca gövde: tarama süresi gövde boyutuyla doğrusal kalmalı (Python'daki `[^>]*` ve örtüşen `\s*["']?\s*` desenleri
// 1 MiB'de dakikalar/saatler sürerdi). Süre sınırı geniş tutulmuştur; ölçülen süre ~100 ms'nin altındadır.
// R3 I-2 + SEC-1 (son inceleme): Cloudflare yönetilen-challenge / Turnstile / yalın reCAPTCHA sayfaları ve `cf-mitigated: challenge` başlığı insan doğrulamasıdır; ANCAK işaretler
// YAPISALDIR. Bir karar/mevzuat metni ("just a moment", "recaptcha", "turnstile" gibi ifadeler) 200 yanıtta kaynak devresini HAKSIZ açamaz (kaynak erişilemez olurdu = hizmet reddi).
describe("captcha: Cloudflare challenge ve ortak işaret listesi (R3 I-2, SEC-1)", () => {
  const TURNSTILE = '<html><body><div class="cf-turnstile"></div></body></html>'; // sitekey'siz
  const YALIN_RECAPTCHA = '<script src="https://www.google.com/recaptcha/api.js"></script>';
  const CF_SAYFASI = '<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={cvId:"3"};</script></body></html>';
  const CF_SADECE_BASLIK = "<html><head><title>Just a moment...</title></head><body>Bekleyin</body></html>";
  const KARAR_METNI =
    "Davacı vekili, davalı tarafın 'just a moment' diyerek süre istediğini; sitedeki recaptcha, turnstile, g-recaptcha, grecaptcha, cf-turnstile ve recaptcha/api anlatımlarının delil olmadığını belirtmiştir.";

  test("sitekeysiz_turnstile_yalniz_recaptcha_scripti_ve_cf_challenge_sayfasi_hata_kodunda_isaret_verir", () => {
    expect(captchaVarMi(TURNSTILE, {}, 403)).toEqual(["cf-turnstile"]);
    expect(captchaVarMi(YALIN_RECAPTCHA, {}, 503)).toEqual(["recaptcha/api"]);
    expect(captchaVarMi(CF_SAYFASI, {}, 503).sort()).toEqual(["_cf_chl_opt", "just a moment"]);
    // durum bilinmiyorsa (araç/eski çağrı biçimi) en temkinli yorum: sayılır
    expect(captchaVarMi(TURNSTILE, {})).toEqual(["cf-turnstile"]);
    expect(captchaVarMi(YALIN_RECAPTCHA, {})).toEqual(["recaptcha/api"]);
  });

  test("N-9: 200 yanıtta PROGRAMATİK Turnstile/reCAPTCHA v3 bilerek işaret değildir (widget varlığı ≠ engelleme); engelleme izi gelirse yakalanır", () => {
    const icerik = "<h1>Karar</h1><p>Davanın kabulüne karar verildi.</p>";
    const v3 = `<html><head><script src="https://www.google.com/recaptcha/api.js?render=6LcORNEK"></script><script>grecaptcha.ready(() => grecaptcha.execute("6LcORNEK", { action: "sayfa" }))</script></head><body>${icerik}</body></html>`;
    const turnstile = `<html><head><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script><script>turnstile.render("#kutu", { sitekey: "0xORNEK" })</script></head><body>${icerik}</body></html>`;
    for (const sayfa of [v3, turnstile]) {
      expect(captchaVarMi(sayfa, {}, 200)).toEqual([]);
      expect(captchaVarMi(sayfa, { "cf-mitigated": "challenge" }, 200)).toContain("header:cf-mitigated");
      expect(captchaVarMi(`${sayfa}<script>window._cf_chl_opt={}</script>`, {}, 200)).toContain("_cf_chl_opt");
    }
    expect(captchaVarMi(v3, {}, 403)).toEqual(["recaptcha/api", "grecaptcha"]);
  });

  test("g_recaptcha_ve_grecaptcha_hata_kodunda_isaret_verir", () => {
    expect(captchaVarMi('<div class="g-recaptcha"></div>', {}, 403)).toEqual(["g-recaptcha"]);
    expect(captchaVarMi("<script>grecaptcha.execute()</script>", {}, 429)).toEqual(["grecaptcha"]);
  });

  test("SEC-1: 200 yanıtta düz metinde bu ifadeleri geçen karar gövdesi captcha DEĞİLDİR (büyük/küçük harf ne olursa olsun)", () => {
    expect(captchaVarMi(KARAR_METNI, {}, 200)).toEqual([]);
    expect(captchaVarMi(KARAR_METNI.toUpperCase(), {}, 200)).toEqual([]);
    expect(captchaVarMi(`<html><body><p>${KARAR_METNI}</p></body></html>`, new Headers({ "content-type": "text/html" }), 200)).toEqual([]);
    expect(captchaVarMi(`{"metin":"${KARAR_METNI}"}`, {}, 200)).toEqual([]);
    // sitekeysiz Turnstile div'i ve yalın reCAPTCHA scripti de 200'de tek başına işaret değildir
    expect(captchaVarMi(TURNSTILE, {}, 200)).toEqual([]);
    expect(captchaVarMi(YALIN_RECAPTCHA, {}, 200)).toEqual([]);
    expect(captchaVarMi('<div class="g-recaptcha"></div><script>grecaptcha.render()</script>', {}, 200)).toEqual([]);
  });

  test("SEC-1: 'just a moment' yalnız <title> içindeyse ve hata kodundaysa (ya da güçlü işaretle birlikte) sayılır; düz metindeki ifade hiçbir kodda sayılmaz", () => {
    expect(captchaVarMi(CF_SADECE_BASLIK, {}, 503)).toEqual(["just a moment"]);
    expect(captchaVarMi(CF_SADECE_BASLIK, {}, 403)).toEqual(["just a moment"]);
    expect(captchaVarMi("<TITLE>  JUST A MOMENT...</TITLE>", {}, 503)).toEqual(["just a moment"]);
    expect(captchaVarMi(CF_SADECE_BASLIK, {}, 200)).toEqual([]); // başlık tek başına 200'de yetmez
    expect(captchaVarMi(CF_SAYFASI, {}, 200).sort()).toEqual(["_cf_chl_opt", "just a moment"]); // güçlü işaretle birlikte
    // başlık dışında (gövde metni, başka etiket) hiçbir kodda sayılmaz
    for (const kod of [200, 403, 503]) {
      expect(captchaVarMi("<p>Just a moment, lütfen bekleyin</p>", {}, kod), String(kod)).toEqual([]);
      expect(captchaVarMi("<title>Karar Metni</title><p>just a moment</p>", {}, kod), String(kod)).toEqual([]);
    }
  });

  test("SEC-1: _cf_chl_opt gövdede her kodda güçlü işarettir; zayıf işaretleri de beraberinde sayar (200 dahil)", () => {
    expect(captchaVarMi('<script>window._cf_chl_opt={}</script>', {}, 200)).toEqual(["_cf_chl_opt"]);
    expect(captchaVarMi('<div class="cf-turnstile"></div><script>window._cf_chl_opt={}</script>', {}, 200)).toEqual(["cf-turnstile", "_cf_chl_opt"]);
  });

  test("SEC-1: data-sitekey gibi eski güçlü işaretle birlikte gelen reCAPTCHA işaretleri 200'de de sayılır", () => {
    expect(captchaVarMi('<div class="g-recaptcha" data-sitekey="6Lc"></div>', {}, 200)).toEqual(["data-sitekey", "g-recaptcha"]);
  });

  test("cf_mitigated_challenge_basligi_her_kodda_tek_basina_yeterlidir", () => {
    expect(captchaVarMi("", new Headers({ "CF-Mitigated": "challenge" }), 200)).toEqual(["header:cf-mitigated"]);
    expect(captchaVarMi("düz karar metni", { "cf-mitigated": "challenge" }, 503)).toEqual(["header:cf-mitigated"]);
    expect(captchaVarMi("", { "cf-mitigated": "Challenge" })).toEqual(["header:cf-mitigated"]); // büyük/küçük harf duyarsız
    // başka değer isaret değildir
    expect(captchaVarMi("", { "cf-mitigated": "block-this" }, 200)).toEqual([]);
    // başlık güçlü işarettir: zayıf gövde işaretleri 200'de onunla birlikte sayılır
    expect(captchaVarMi(TURNSTILE, { "cf-mitigated": "challenge" }, 200)).toEqual(["cf-turnstile", "header:cf-mitigated"]);
  });

  test("x_captcha_basligi_yalniz_403_418_428_429da_isarettir_durum_verilince", () => {
    const b = { "x-captcha-token": "t" };
    for (const kod of [403, 418, 428, 429]) expect(captchaVarMi("", b, kod), String(kod)).toEqual(["header:x-captcha-token"]);
    for (const kod of [200, 404, 503]) expect(captchaVarMi("", b, kod), String(kod)).toEqual([]);
    // durum verilmezse (eski çağrı biçimi) davranış değişmez: başlık sayılır
    expect(captchaVarMi("", b)).toEqual(["header:x-captcha-token"]);
  });

  test("cdn_cgi_challenge_platform_betigi_normal_200_sayfasinda_isaret_degil_hata_kodunda_isarettir", () => {
    // Cloudflare JS algılamaları normal sayfalara da `/cdn-cgi/challenge-platform/scripts/jsd/main.js` ekler: 2xx'te tek başına işaret DEĞİLDİR (aksi hâlde sağlıklı
    // Cloudflare arkası kaynak haksız yere devre açardı: SEC-1 ile aynı sınıf yanlış pozitif). Hata kodunda ya da başka güçlü işaretle birlikte sayılır.
    const sayfa = '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>';
    expect(captchaVarMi(sayfa, {}, 200)).toEqual([]);
    expect(captchaVarMi(sayfa, {}, 403)).toEqual(["/cdn-cgi/challenge-platform"]);
    expect(captchaVarMi(sayfa, {}, 503)).toEqual(["/cdn-cgi/challenge-platform"]);
    expect(captchaVarMi(`${sayfa}<script>window._cf_chl_opt={}</script>`, {}, 200)).toEqual(["_cf_chl_opt", "/cdn-cgi/challenge-platform"]);
  });

  test("ortak_sabit: olcum.ts listesindeki her duz isaret (displaycaptcha haric) canli algilayicida da bulunur (hata kodunda)", () => {
    for (const isaret of CAPTCHA_ISARETLERI) {
      if (isaret === "displaycaptcha") continue; // bayrak mantığıyla ayrıca ele alınır (üst testler)
      expect(captchaVarMi(`<x>${isaret}</x>`, {}, 403).length, isaret).toBeGreaterThan(0);
    }
  });

  test("baslik_taramasi_dogrusal: <title tekrarı ikinci dereceden zaman harcamaz", () => {
    const dusmanca = "<title".repeat(200_000);
    const t0 = performance.now();
    expect(captchaVarMi(dusmanca, {}, 503)).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("düşmanca gövde (doğrusal süre)", () => {
  const MIB = 1024 * 1024;
  const tekrarla = (parca: string, uzunluk: number): string => parca.repeat(Math.ceil(uzunluk / parca.length)).slice(0, uzunluk);
  /** Üç koşunun en iyisi (zamanlayıcı gürültüsüne ve paralel yüke karşı). */
  function enIyiSureMs(govde: string): { ms: number; sonuc: string[] } {
    let ms = Infinity;
    let sonuc: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = performance.now();
      sonuc = captchaVarMi(govde, {});
      ms = Math.min(ms, performance.now() - t);
    }
    return { ms, sonuc };
  }

  // Bu girdi 1 MiB başına tek başına ~100-120 ms sürer (Python deseninin sadık portu; eski ve yeni algılayıcıda aynı). Tam paket paralel koşarken 200 ms sınırı zaman zaman aşılıyordu
  // (227-235 ms): sınır 500 ms'ye çıkarıldı. İkinci dereceden bir geriye dönüş saniyeler/dakikalar sürer; 500 ms yine yakalar.
  test("kapanmayan_isdisplaycaptcha_etiketi_1MiB_500ms_altinda", () => {
    const { ms, sonuc } = enIyiSureMs(tekrarla('id="isdisplaycaptcha" ', MIB));
    expect(ms).toBeLessThan(500);
    expect(sonuc).toEqual(["DisplayCaptcha"]); // bayrak değeri yok: yalnız çıplak işaret (davranış sınırlamadan önceki gibi)
  });

  test("isdisplaycaptcha_esittir_ardindan_1MiB_bosluk_200ms_altinda", () => {
    const { ms, sonuc } = enIyiSureMs("isdisplaycaptcha=" + " ".repeat(MIB));
    expect(ms).toBeLessThan(200);
    expect(sonuc).toEqual(["DisplayCaptcha"]);
  });

  test.each([
    ["etiket tekrarı, > ile", tekrarla('id="isdisplaycaptcha"> ', MIB)],
    ["metin tekrarı", tekrarla("isdisplaycaptcha= ", MIB)],
    ["tırnak ve boşluk", "isdisplaycaptcha=" + tekrarla('" ', MIB)],
    ["id ve boşluk", "id" + " ".repeat(MIB)],
    ["id = tekrarı", tekrarla("id = ", MIB)],
    ["etiket sonrası boşluk", 'id="isdisplaycaptcha">' + " ".repeat(MIB)],
  ])("diger_dusmanca_girdiler_200ms_altinda: %s", (_ad, govde) => {
    expect(enIyiSureMs(govde).ms).toBeLessThan(200);
  });

  test("normal_sayfalarda_hukum_degismez_bosluk_siniri_icinde", () => {
    // `id`'den sonra 256 karaktere kadar öznitelik bulunan gerçek etiketler eskisi gibi bulunur
    const oznitelik = ' class="gizli" style="display:none"' + ' data-x="' + "a".repeat(150) + '"';
    expect(oznitelik.length).toBeLessThan(256);
    expect(captchaVarMi(`<p id="isDisplayCaptcha"${oznitelik}>true</p>`, {})).toContain('<p id="isDisplayCaptcha">true');
    expect(captchaVarMi(`<p id="isDisplayCaptcha"${oznitelik}>false</p>`, {})).toEqual([]);
    expect(captchaVarMi(`<p id='isDisplayCaptcha'${oznitelik}>\n  TRUE</p>`, {})).toContain('<p id="isDisplayCaptcha">true');
    // 256 karakterden uzun öznitelik aralığı bayrak sayılmaz (bilinçli sınır): yalnız çıplak işaret kalır
    const uzun = ' data-x="' + "a".repeat(300) + '"';
    expect(captchaVarMi(`<p id="isDisplayCaptcha"${uzun}>true</p>`, {})).toEqual(["DisplayCaptcha"]);
  });

  test("eski_ve_yeni_desenler_rastgele_girdilerde_ayni_hukmu_verir", () => {
    // Sınırlanmış/yeniden yazılmış desenler (≤256 karakter aralıkta) eski desenlerle aynı bayrak kararını verir.
    const eskiTrueMetin = /isdisplaycaptcha["']?\s*[:=]\s*["']?\s*true/i;
    const eskiTrueEtiket = /id\s*=\s*["']isdisplaycaptcha["'][^>]*>\s*true/i;
    const eskiFalseMetin = /isdisplaycaptcha["']?\s*[:=]\s*["']?\s*false/gi;
    const eskiFalseEtiket = /id\s*=\s*["']isdisplaycaptcha["'][^>]*>\s*false/gi;
    const eskiCiplak = /displaycaptcha/gi;
    const eskiHukum = (govde: string): string[] => {
      const bulunan: string[] = [];
      if (eskiTrueMetin.test(govde)) bulunan.push("isDisplayCaptcha: true");
      if (eskiTrueEtiket.test(govde)) bulunan.push('<p id="isDisplayCaptcha">true');
      const n = (d: RegExp): number => (govde.match(d) ?? []).length;
      if (n(eskiCiplak) > n(eskiFalseMetin) + n(eskiFalseEtiket)) bulunan.push("DisplayCaptcha");
      return bulunan;
    };
    let tohum = 0x9e3779b9;
    const rastgele = (): number => {
      tohum = (tohum + 0x6d2b79f5) | 0;
      let t = Math.imul(tohum ^ (tohum >>> 15), 1 | tohum);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parcalar = ["isDisplayCaptcha", "ISDISPLAYCAPTCHA", "displaycaptcha", "id", "=", ":", '"', "'", " ", "  ", "\n", "\t", "\u00a0", "true", "TRUE", "false", "False", ">", "<p ", "</p>", "x", "class=a", 'id="isDisplayCaptcha"', "id='IsDisplayCaptcha'", "isDisplayCaptcha\":", "isdisplaycaptcha=", ' style="a:b"'];
    for (let i = 0; i < 4000; i++) {
      const n = 2 + Math.floor(rastgele() * 24);
      let govde = "";
      for (let j = 0; j < n; j++) govde += parcalar[Math.floor(rastgele() * parcalar.length)];
      const beklenen = eskiHukum(govde);
      const gercek = captchaVarMi(govde, {}).filter((a) => a === "isDisplayCaptcha: true" || a === '<p id="isDisplayCaptcha">true' || a === "DisplayCaptcha");
      expect(gercek, JSON.stringify(govde)).toEqual(beklenen);
    }
  });
});
