// TLS köprüsü istek/yanıt doğrulaması (`kaplar/tls-koprusu/ortak/dogrulama.mjs`). Saf modül: ağ yok.
//
// Köprü açık bir vekil (proxy) OLMAMALIDIR: yalnız izin listesindeki ana makinelere, dürüst UA ile, https üzerinden gider. Bu dosya o sınırı tek tek yoklar.

import { describe, expect, test } from "vitest";

import {
  GOVDE_AZAMI_BAYT,
  HATA_DURUMLARI,
  HATA_GOVDE_AZAMI_BAYT,
  ISTEK_BASLIKLARI,
  ISTEK_GOVDE_AZAMI_BAYT,
  ISINMA_PENCERESI_MS,
  IZINLI_HOSTLAR,
  TLS_1_2_HOSTLARI,
  UA_AZAMI_KARAKTER,
  URL_AZAMI_KARAKTER,
  hataGovdesi,
  isinmaHatasiMi,
  istekDogrula,
  yanitBasliklari,
} from "../../../kaplar/tls-koprusu/ortak/dogrulama.mjs";

const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";
const TAMAM = "https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri?page=2";

function red(ham: unknown, izinli?: readonly string[]): { hata: string; ayrinti: string } {
  const d = istekDogrula(ham, izinli);
  if (d.tamam) throw new Error(`kabul edilmemeliydi: ${JSON.stringify(ham)}`);
  return { hata: d.hata, ayrinti: d.ayrinti };
}

describe("izin listesi", () => {
  test("izinli_hostlar_tam_listedir: yalnız KVKK'nın ve BDDK'nın kendi siteleri", () => {
    expect([...IZINLI_HOSTLAR].sort()).toEqual(["kvkk.gov.tr", "www.bddk.gov.tr", "www.bddk.org.tr", "www.kvkk.gov.tr"]);
  });

  test.each(["https://www.bddk.org.tr/Mevzuat/Liste/55", "https://www.bddk.gov.tr/Mevzuat/Liste/55"])("bddk_kabul: %s", (url) => {
    expect(istekDogrula({ url, ua: UA }).tamam).toBe(true);
  });

  test.each(["https://bddk.org.tr/x", "https://ebys.bddk.org.tr/x", "https://www.bddk.org.tr.evil.example/x", "https://www-bddk.org.tr/x"])("bddk_benzeri_reddedilir: %s", (url) => {
    expect(red({ url, ua: UA })).toEqual({ hata: "izinsiz_adres", ayrinti: "host" });
  });

  test("tls_1_2_yalniz_bddk: en düşük sürümü gevşetilen siteler tam listedir ve hepsi izin listesindedir", () => {
    expect([...TLS_1_2_HOSTLARI].sort()).toEqual(["www.bddk.gov.tr", "www.bddk.org.tr"]);
    for (const host of TLS_1_2_HOSTLARI) expect(IZINLI_HOSTLAR).toContain(host);
  });

  test("izinli_adres_kabul: tam adres, UA ve izinli başlıklar kabul edilir; adres olduğu gibi çözülür", () => {
    const d = istekDogrula({ url: TAMAM, ua: UA, basliklar: { Accept: "text/html", "accept-language": "tr" } });
    expect(d.tamam).toBe(true);
    if (!d.tamam) return;
    expect(d.url.href).toBe(TAMAM);
    expect(d.ua).toBe(UA);
    expect(d.basliklar).toEqual({ accept: "text/html", "accept-language": "tr" });
    expect(istekDogrula({ url: "https://kvkk.gov.tr/", ua: UA }).tamam).toBe(true);
  });

  test.each([
    ["http şeması", "http://www.kvkk.gov.tr/x", "sema"],
    ["ftp şeması", "ftp://www.kvkk.gov.tr/x", "sema"],
    ["file şeması", "file:///etc/passwd", "sema"],
    ["port", "https://www.kvkk.gov.tr:8443/x", "port"],
    ["varsayılan olmayan port 80", "https://www.kvkk.gov.tr:80/x", "port"],
    ["kullanıcı bilgisi", "https://kullanici@www.kvkk.gov.tr/x", "kullanici_bilgisi"],
    ["kullanıcı:parola", "https://k:p@www.kvkk.gov.tr/x", "kullanici_bilgisi"],
    ["kullanıcı bilgisiyle host gizleme", "https://www.kvkk.gov.tr@evil.example/x", "kullanici_bilgisi"],
    ["IPv4", "https://127.0.0.1/x", "ip"],
    ["IPv4 (ondalık biçim)", "https://2130706433/x", "ip"],
    ["IPv4 (onaltılık biçim)", "https://0x7f000001/x", "ip"],
    ["IPv6", "https://[::1]/x", "ip"],
    ["metadata adresi", "https://169.254.169.254/latest/meta-data", "ip"],
    ["alt alan eki", "https://www.kvkk.gov.tr.evil.example/x", "host"],
    ["alt alan öneki", "https://evil.www.kvkk.gov.tr/x", "host"],
    ["başka alt alan", "https://cdn.kvkk.gov.tr/x", "host"],
    ["benzer alan adı", "https://www-kvkk.gov.tr/x", "host"],
    ["başka alan adı", "https://www.kvkk.example/x", "host"],
    ["localhost", "https://localhost/x", "host"],
    ["Kiril 'к' benzeri", "https://www.kvkk.gov.tr/x".replace("kvkk", "\u043avkk"), "host"],
  ])("kapi_disi_adres_reddedilir: %s", (_ad, url, ayrinti) => {
    expect(red({ url, ua: UA })).toEqual({ hata: "izinsiz_adres", ayrinti });
  });

  test("sondaki nokta ve büyük harf: WHATWG normalleştirmesi sonrası yalnız tam eşleşme geçer", () => {
    // Büyük harf WHATWG'de küçültülür: aynı ana makinedir, kabul edilir. Sondaki nokta ayrı bir ad olarak kalır ve listede olmadığı için reddedilir.
    const buyuk = istekDogrula({ url: "https://WWW.KVKK.GOV.TR/x", ua: UA });
    expect(buyuk.tamam).toBe(true);
    if (buyuk.tamam) expect(buyuk.url.hostname).toBe("www.kvkk.gov.tr");
    expect(red({ url: "https://www.kvkk.gov.tr./x", ua: UA })).toEqual({ hata: "izinsiz_adres", ayrinti: "host" });
  });

  test("Unicode nokta benzeri (U+3002) WHATWG'de '.' olur: köprü HAM dizgiyi değil normalleşmiş ana makineyi kullanır, yani izinli adresle aynıdır", () => {
    const d = istekDogrula({ url: "https://www.kvkk\u3002gov.tr/x", ua: UA });
    expect(d.tamam).toBe(true);
    if (d.tamam) expect(d.url.hostname).toBe("www.kvkk.gov.tr");
    // Aynı hile izin listesi dışındaki bir ada uygulanırsa yine reddedilir.
    expect(red({ url: "https://www.kvkk\u3002gov\u3002tr.evil.example/x", ua: UA })).toEqual({ hata: "izinsiz_adres", ayrinti: "host" });
  });

  test("özel izin listesi verilirse yalnız o liste geçerlidir", () => {
    expect(istekDogrula({ url: "https://baska.example/x", ua: UA }, ["baska.example"]).tamam).toBe(true);
    expect(red({ url: TAMAM, ua: UA }, ["baska.example"])).toEqual({ hata: "izinsiz_adres", ayrinti: "host" });
  });
});

describe("istek gövdesi", () => {
  test.each([
    ["null", null],
    ["dizi", [TAMAM]],
    ["dizgi", TAMAM],
    ["sayı", 5],
  ])("nesne olmayan gövde reddedilir: %s", (_ad, ham) => {
    expect(red(ham)).toEqual({ hata: "gecersiz_istek", ayrinti: "govde_nesne_degil" });
  });

  test("bilinmeyen alan reddedilir (yöntem, gövde, başlık ezme girişimleri dahil)", () => {
    for (const alan of ["method", "yontem", "body", "govde", "headers", "redirect", "ca", "tls", "host", "port"]) {
      expect(red({ url: TAMAM, ua: UA, [alan]: "x" }), alan).toEqual({ hata: "gecersiz_istek", ayrinti: "bilinmeyen_alan" });
    }
  });

  test.each([
    ["yok", undefined],
    ["boş", ""],
    ["sayı", 5],
    ["boşluklu", `${TAMAM} `],
    ["satır sonlu", `${TAMAM}\n`],
    ["sekme", `${TAMAM}\t`],
    ["boşluk içeren", "https://www.kvkk.gov.tr/a b"],
    ["denetim karakteri", "https://www.kvkk.gov.tr/a\x00b"],
    ["ayrıştırılamaz", "bu bir adres değil"],
    ["çok uzun", `https://www.kvkk.gov.tr/${"a".repeat(URL_AZAMI_KARAKTER)}`],
  ])("geçersiz url reddedilir: %s", (_ad, url) => {
    expect(red({ url, ua: UA })).toEqual({ hata: "gecersiz_istek", ayrinti: "url" });
  });

  test("tam sınırdaki uzunlukta url kabul edilir", () => {
    const taban = "https://www.kvkk.gov.tr/";
    expect(istekDogrula({ url: taban + "a".repeat(URL_AZAMI_KARAKTER - taban.length), ua: UA }).tamam).toBe(true);
    expect(istekDogrula({ url: taban + "a".repeat(URL_AZAMI_KARAKTER - taban.length + 1), ua: UA }).tamam).toBe(false);
  });
});

describe("kullanıcı aracısı (dürüst UA)", () => {
  test.each([
    ["yok", undefined],
    ["boş", ""],
    ["tarayıcı kimliği", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36"],
    ["başka ürün", "curl/8.4.0"],
    ["önek ortada", `Mozilla ${UA}`],
    ["büyük harfli önek", UA.replace("loop", "Loop")],
    ["satır sonu", `${UA}\r\nX-Enjekte: 1`],
    ["ASCII dışı", `${UA} ğ`],
    ["denetim karakteri", `${UA}\x01`],
    ["çok uzun", UA + "a".repeat(UA_AZAMI_KARAKTER)],
    ["sayı", 7],
  ])("reddedilir: %s", (_ad, ua) => {
    expect(red({ url: TAMAM, ua })).toEqual({ hata: "gecersiz_ua", ayrinti: "ua" });
  });
});

describe("istek başlıkları", () => {
  test("izin verilenler dışındaki her başlık reddedilir (çerez, yetkilendirme, host, ezme girişimleri)", () => {
    expect([...ISTEK_BASLIKLARI]).toEqual(["accept", "accept-language"]);
    for (const ad of ["cookie", "authorization", "host", "user-agent", "x-forwarded-for", "referer", "origin", "accept-encoding", "content-length", "proxy-authorization"]) {
      expect(red({ url: TAMAM, ua: UA, basliklar: { [ad]: "x" } }), ad).toEqual({ hata: "izinsiz_baslik", ayrinti: "baslik_adi" });
    }
  });

  test.each([
    ["boş", ""],
    ["satır sonu", "text/html\r\nX: 1"],
    ["ASCII dışı", "tr-TR,ğ"],
    ["çok uzun", "a".repeat(201)],
    ["sayı", 5],
    ["dizi", ["text/html"]],
  ])("geçersiz başlık değeri reddedilir: %s", (_ad, deger) => {
    expect(red({ url: TAMAM, ua: UA, basliklar: { accept: deger } })).toEqual({ hata: "izinsiz_baslik", ayrinti: "baslik_degeri" });
  });

  test("başlıklar nesne olmalı", () => {
    for (const b of [null, "accept: text/html", ["accept"], 5]) {
      expect(red({ url: TAMAM, ua: UA, basliklar: b }), JSON.stringify(b)).toEqual({ hata: "gecersiz_istek", ayrinti: "basliklar" });
    }
  });
});

describe("yanıt başlıkları (alt küme)", () => {
  test("yalnız izinli başlıklar geçer; set-cookie ve gövde başlıkları geçmez", () => {
    const s = yanitBasliklari([
      ["Content-Type", "text/html; charset=utf-8"],
      ["Set-Cookie", "oturum=gizli"],
      ["Content-Encoding", "gzip"],
      ["Content-Length", "10"],
      ["Transfer-Encoding", "chunked"],
      ["Location", "/yeni"],
      ["Retry-After", "30"],
      ["X-Captcha-Required", "1"],
      ["Server", "nginx"],
      ["Strict-Transport-Security", "max-age=1"],
    ]);
    expect(s).toEqual({ "content-type": "text/html; charset=utf-8", location: "/yeni", "retry-after": "30", "x-captcha-required": "1" });
  });

  test("cf-mitigated başlığı iletilir: kapı Cloudflare challenge yanıtını (R3 I-2) köprü üzerinden de tanır", () => {
    expect(yanitBasliklari([["CF-Mitigated", "challenge"], ["CF-Ray", "abc"]])).toEqual({ "cf-mitigated": "challenge" });
  });

  test("düz nesne girdisi (Node IncomingMessage.headers) ve dizi değerleri: ilk değer", () => {
    expect(yanitBasliklari({ "content-type": ["text/html", "text/plain"], etag: "abc", "set-cookie": ["a=1"] })).toEqual({ "content-type": "text/html", etag: "abc" });
  });

  test("aşırı uzun ve satır sonu içeren değerler atılır; yineleneen başlıkta ilki kalır", () => {
    const s = yanitBasliklari([
      ["etag", "x".repeat(2049)],
      ["location", "/a\r\nSet-Cookie: x=1"],
      ["content-type", "text/html"],
      ["Content-Type", "text/plain"],
    ]);
    expect(s).toEqual({ "content-type": "text/html" });
  });
});

describe("boyut tavanları (MUTLAK değerler: sabite göreli sınamalar tavanı yükseltmeyi yakalamaz)", () => {
  test("istek_gövdesi_8_KiB_cevap_gövdesi_8_MiB_hata_gövdesi_1_MiB", () => {
    expect(ISTEK_GOVDE_AZAMI_BAYT).toBe(8 * 1024);
    expect(GOVDE_AZAMI_BAYT).toBe(8 * 1024 * 1024);
    expect(HATA_GOVDE_AZAMI_BAYT).toBe(1024 * 1024);
    // Kapı istemcisinin gövde sınırından (20 MiB) ve HTML sınırından küçüktür: köprü tavanı kapıdakinin altında kalır.
    expect(GOVDE_AZAMI_BAYT).toBeLessThan(20 * 1024 * 1024);
  });
});

describe("hata gövdesi", () => {
  test("her köprü hata kodunun HTTP durumu vardır; bilinmeyen kod ic_hata (500) olur", () => {
    for (const [kod, durum] of Object.entries(HATA_DURUMLARI)) expect(hataGovdesi(kod).durum).toBe(durum);
    expect(hataGovdesi("uydurma").durum).toBe(500);
    expect(hataGovdesi("tls", "CERT_HAS_EXPIRED")).toEqual({ durum: 502, govde: { hata: "tls", ayrinti: "CERT_HAS_EXPIRED" } });
    expect(hataGovdesi("yok")).toEqual({ durum: 404, govde: { hata: "yok", ayrinti: null } });
  });

  test("ag_yok (Container'ın kendi ağ hatası) 503'tür: kaynağın 502 `baglanti`sinden ayrı bir sınıftır", () => {
    expect(HATA_DURUMLARI.ag_yok).toBe(503);
    expect(hataGovdesi("ag_yok", "ENOTFOUND")).toEqual({ durum: 503, govde: { hata: "ag_yok", ayrinti: "ENOTFOUND" } });
    expect(HATA_DURUMLARI.baglanti).toBe(502);
  });
});

describe("ısınma hatası (R3 I-5: soğuk başlangıç penceresindeki bağlantı hatası ≥ 30 dk devre AÇMAMALI)", () => {
  test("isinma 503'tür ve kaynağın 502 `baglanti`sinden ayrı bir koddur", () => {
    expect(HATA_DURUMLARI.isinma).toBe(503);
    expect(hataGovdesi("isinma", "ilk_cagri")).toEqual({ durum: 503, govde: { hata: "isinma", ayrinti: "ilk_cagri" } });
    expect(HATA_DURUMLARI.baglanti).toBe(502);
  });

  test("pencere mutlak 30 sn (Container soğuk başlangıcı ~9 sn + hazır bekleme 14 sn + ilk istek)", () => {
    expect(ISINMA_PENCERESI_MS).toBe(30_000);
  });

  test("yalnız `baglanti` ve yalnız Container başlatıldıktan sonraki pencere içinde ısınma sayılır", () => {
    const t0 = 1_000_000;
    expect(isinmaHatasiMi("baglanti", t0, t0)).toBe(true);
    expect(isinmaHatasiMi("baglanti", t0, t0 + ISINMA_PENCERESI_MS)).toBe(true);
    expect(isinmaHatasiMi("baglanti", t0, t0 + ISINMA_PENCERESI_MS + 1)).toBe(false);
    // Başka hata kodları ısınma değildir (tls, zaman aşımı, ag_yok kendi eşlemelerini korur).
    for (const kod of ["tls", "zaman_asimi", "ag_yok", "govde_cok_buyuk", "isinma", "ic_hata", undefined, null, 5]) expect(isinmaHatasiMi(kod, t0, t0 + 1), String(kod)).toBe(false);
  });

  test("başlatma anı bilinmiyorsa ya da saat geriye giderse ısınma sayılmaz (kapalı başarısız: gerçek bağlantı hatası devre açar)", () => {
    expect(isinmaHatasiMi("baglanti", undefined, 5)).toBe(false);
    expect(isinmaHatasiMi("baglanti", Number.NaN, 5)).toBe(false);
    expect(isinmaHatasiMi("baglanti", 10, 5)).toBe(false);
  });
});

