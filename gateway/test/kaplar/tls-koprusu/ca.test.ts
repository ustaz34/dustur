// TLS köprüsü güven deposu ve sabitleme (`kaplar/tls-koprusu/sunucu/ca.mjs`).
//
// İki katman: (1) gerçek sabitlenmiş ara sertifika dosyasının kaydı (`ca/KAYNAK.md`) ve parmak iziyle tutarlılığı; (2) eksik ara sertifika sorununun
// YAPAY bir zincirle gerçek TLS el sıkışmasında yeniden üretilmesi: yerel `127.0.0.1` sunucusu yalnız yaprağı sunar (kvkk.gov.tr gibi), güven listesine ara
// sertifika eklenince doğrulama geçer. TLS doğrulaması her denemede AÇIKTIR; ağa çıkılmaz.

import { X509Certificate, createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import https from "node:https";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { SABIT_SERTIFIKALAR, guvenDeposuKur, pemBloklari, sabitSertifikalariDenetle } from "../../../kaplar/tls-koprusu/sunucu/ca.mjs";
import { httpsTasima, koprulemeIsle } from "../../../kaplar/tls-koprusu/sunucu/tasima.mjs";

const BU_DIZIN = dirname(fileURLToPath(import.meta.url));
const oku = (...yol: string[]): string => readFileSync(join(BU_DIZIN, ...yol), "utf8");
const GERCEK = oku("..", "..", "..", "kaplar", "tls-koprusu", "ca", "globalsign-gcc-r46-ov-tls-ca-2025.pem");
const KAYNAK_KAYDI = oku("..", "..", "..", "kaplar", "tls-koprusu", "ca", "KAYNAK.md");
const KOK = oku("..", "..", "fixtures", "tls-koprusu", "kok.pem");
const ARA = oku("..", "..", "fixtures", "tls-koprusu", "ara.pem");
const YAPRAK = oku("..", "..", "fixtures", "tls-koprusu", "yaprak.pem");
const YAPRAK_ANAHTAR = oku("..", "..", "fixtures", "tls-koprusu", "yaprak.key.pem");

const parmakIzi = (pem: string): string => new X509Certificate(pem).fingerprint256.replaceAll(":", "").toLowerCase();
const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";

describe("sabitlenmiş gerçek ara sertifika", () => {
  test("kayit_ile_tutarli: tek blok, CA, beklenen konu/veren, geçerlilik, SAHİP parmak izleri KAYNAK.md ile aynı", () => {
    expect(pemBloklari(GERCEK)).toHaveLength(1);
    const c = new X509Certificate(GERCEK);
    expect(c.ca).toBe(true);
    expect(c.subject).toContain("GlobalSign GCC R46 OV TLS CA 2025");
    expect(c.issuer).toContain("GlobalSign Root R46");
    expect(new Date(c.validFrom).toISOString().slice(0, 10)).toBe("2025-09-17");
    expect(new Date(c.validTo).toISOString().slice(0, 10)).toBe("2029-06-23");

    const sertifikaSha = parmakIzi(GERCEK);
    const spkiSha = createHash("sha256").update(c.publicKey.export({ type: "spki", format: "der" })).digest("hex");
    expect(Object.keys(SABIT_SERTIFIKALAR)).toEqual([sertifikaSha]);
    expect(sertifikaSha).toBe("d160e2de4e56cb10b66c1cb0adcb79cf93c78dcd9db30c2018220262c04063f9");
    expect(spkiSha).toBe("9d9e10b16c62bc172eb85908f1d5e07dad0f6f6a35b2367c84ac7a87eef6f71c");
    // Kaynak kaydı (insan okur) kodla aynı değerleri söylüyor.
    expect(KAYNAK_KAYDI).toContain(sertifikaSha);
    expect(KAYNAK_KAYDI).toContain(spkiSha);
  });

  test("kaynak_kaydi_sabitleme_sozcugu_dogru: sabitlenen şey bütün sertifikanın DER SHA-256'sıdır, SPKI yalnız bilgi amaçlıdır (R3 M-9)", () => {
    // Eski sözcük ("Sabitleme, SPKI sha256 değeriyle …") yanlıştı: kod SPKI'yı değil bütün sertifikanın parmak izini karşılaştırır.
    expect(KAYNAK_KAYDI).not.toMatch(/Sabitleme,? SPKI/i);
    expect(KAYNAK_KAYDI).toMatch(/Sabitlenen[^\n]*bütün sertifikanın DER SHA-256/i);
    expect(KAYNAK_KAYDI).toMatch(/SPKI[^\n]*(?:yalnız )?bilgi amaçlı/i);
    // Aynı anahtarla yeniden düzenlenen (yeniden imzalanan) sertifika SPKI'yı korur ama DER parmak izi değişir: başlangıçta hata verir (kapalı başarısız).
    expect(KAYNAK_KAYDI).toMatch(/aynı anahtarla yeniden düzenlenen/i);
    expect(KAYNAK_KAYDI).toMatch(/kapalı başarısız/i);
  });

  test("sabitleme_listesi_gercek_dosyayi_kabul_eder", () => {
    expect(sabitSertifikalariDenetle(GERCEK)).toEqual(pemBloklari(GERCEK));
  });
});

describe("sabitSertifikalariDenetle (kapalı başarısız)", () => {
  test("listede olmayan sertifika reddedilir (yapay ara, yapay kök, yaprak)", () => {
    for (const pem of [ARA, KOK, YAPRAK]) expect(() => sabitSertifikalariDenetle(pem)).toThrowError(/sabitlenmemiş sertifika/);
  });

  test("sertifikasız dosya reddedilir", () => {
    for (const metin of ["", "merhaba", "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----"]) {
      expect(() => sabitSertifikalariDenetle(metin), metin).toThrowError(/sertifika yok/);
    }
  });

  test("bir bloğu bile sabit değilse tüm dosya reddedilir (kabul edilen sertifikanın yanına başkasını gizleme)", () => {
    expect(() => sabitSertifikalariDenetle(`${GERCEK}\n${ARA}`)).toThrowError(/sabitlenmemiş sertifika/);
    expect(() => sabitSertifikalariDenetle(`${ARA}\n${GERCEK}`)).toThrowError(/sabitlenmemiş sertifika/);
  });

  test("listede olsa bile CA olmayan sertifika reddedilir", () => {
    expect(() => sabitSertifikalariDenetle(YAPRAK, { [parmakIzi(YAPRAK)]: "yaprak" })).toThrowError(/CA değil/);
  });

  test("özel sabit listesi: yalnız o parmak izi kabul edilir", () => {
    expect(sabitSertifikalariDenetle(ARA, { [parmakIzi(ARA)]: "yapay ara" })).toEqual(pemBloklari(ARA));
    expect(() => sabitSertifikalariDenetle(GERCEK, { [parmakIzi(ARA)]: "yapay ara" })).toThrowError(/sabitlenmemiş/);
  });

  test("bozuk PEM açık hata verir (sessizce atlanmaz)", () => {
    expect(() => sabitSertifikalariDenetle("-----BEGIN CERTIFICATE-----\nbozuk\n-----END CERTIFICATE-----")).toThrow();
  });
});

describe("guvenDeposuKur", () => {
  const dizin = mkdtempSync(join(tmpdir(), "kopru-ca-test-"));
  const sistem = join(dizin, "sistem.pem");
  writeFileSync(sistem, KOK);

  function araDizini(dosyalar: Record<string, string>): string {
    const d = mkdtempSync(join(tmpdir(), "kopru-ara-"));
    for (const [ad, icerik] of Object.entries(dosyalar)) writeFileSync(join(d, ad), icerik);
    return d;
  }

  test("sistem kökleri + sabit ara sertifikalar birleşir; yalnız .pem dosyaları okunur", () => {
    const ca = guvenDeposuKur({
      sistemPaketi: sistem,
      araDizini: araDizini({ "b.pem": GERCEK, "not.txt": "sertifika değil", "a.crt": ARA }),
    });
    expect(ca).toEqual([...pemBloklari(KOK), ...pemBloklari(GERCEK)]);
  });

  test("ara dizininde .pem yoksa ya da sistem paketi boşsa hata (kapalı başarısız)", () => {
    expect(() => guvenDeposuKur({ sistemPaketi: sistem, araDizini: araDizini({ "not.txt": "x" }) })).toThrowError(/bulunamadı/);
    const bos = join(dizin, "bos.pem");
    writeFileSync(bos, "");
    expect(() => guvenDeposuKur({ sistemPaketi: bos, araDizini: araDizini({ "a.pem": GERCEK }) })).toThrowError(/sistem kök paketi boş/);
    expect(() => guvenDeposuKur({ sistemPaketi: join(dizin, "yok.pem"), araDizini: araDizini({ "a.pem": GERCEK }) })).toThrow();
  });

  test("ara dizinindeki sabitlenmemiş sertifika güven deposuna GİREMEZ", () => {
    expect(() => guvenDeposuKur({ sistemPaketi: sistem, araDizini: araDizini({ "ara.pem": ARA }) })).toThrowError(/sabitlenmemiş sertifika/);
  });
});

describe("eksik ara sertifika: gerçek TLS el sıkışması (yerel yapay zincir)", () => {
  let sunucu: https.Server;
  let port = 0;

  beforeAll(async () => {
    // Yalnız YAPRAK sunulur (ara sertifika gönderilmez): kvkk.gov.tr'nin davranışı.
    sunucu = https.createServer({ key: YAPRAK_ANAHTAR, cert: YAPRAK }, (_istek, yanit) => {
      yanit.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      yanit.end("<p>yapay kvkk</p>");
    });
    await new Promise<void>((coz) => sunucu.listen(0, "127.0.0.1", coz));
    port = (sunucu.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((coz) => sunucu.close(() => coz())));

  /** Ana makine adı (SNI + sertifika adı denetimi) KORUNUR; yalnız TCP bağlantısı yerel sunucuya yönlendirilir. */
  const yerele = ((secenek: https.RequestOptions, geri: (y: import("node:http").IncomingMessage) => void) =>
    https.request({ ...secenek, hostname: "127.0.0.1", port }, geri)) as unknown as typeof https.request;

  /** `yerele` gibi, başka bir yerel bağlantı noktasına. */
  const portaGiden = (p: number) =>
    ((secenek: https.RequestOptions, geri: (y: import("node:http").IncomingMessage) => void) => https.request({ ...secenek, hostname: "127.0.0.1", port: p }, geri)) as unknown as typeof https.request;

  const istek = { url: "https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri", ua: UA };
  const yapayAraSabit = { [parmakIzi(ARA)]: "yapay ara" };
  /** Debian `ca-certificates.crt` yerine geçen yapay sistem paketi (yalnız yapay kök); ara sertifikalardan AYRI dizinde. */
  const SISTEM_PAKETI = join(mkdtempSync(join(tmpdir(), "kopru-sistem-")), "sistem.pem");
  writeFileSync(SISTEM_PAKETI, KOK);

  function arasizDepo(): string[] {
    return pemBloklari(KOK);
  }
  function araliDepo(): string[] {
    const d = mkdtempSync(join(tmpdir(), "kopru-ara-"));
    writeFileSync(join(d, "ara.pem"), ARA);
    return guvenDeposuKur({ sistemPaketi: SISTEM_PAKETI, araDizini: d, sabit: yapayAraSabit });
  }

  test("ara_sertifikasiz_dogrulama_basarisiz_tls: sertifika zinciri doğrulanamaz ve sayfa ALINMAZ", async () => {
    const tasima = httpsTasima({ ca: arasizDepo(), istekFn: yerele });
    await expect(tasima(new URL(istek.url), { ua: UA, basliklar: {} })).rejects.toMatchObject({ code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" });
    const y = await koprulemeIsle(istek, { tasima });
    expect(y.durum).toBe(502);
    expect(y.govde).toEqual({ hata: "tls", ayrinti: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" });
  });

  test("sabit_ara_sertifikayla_dogrulama_gecer: aynı sunucu, doğrulama AÇIK, sayfa alınır", async () => {
    const tasima = httpsTasima({ ca: araliDepo(), istekFn: yerele });
    const y = await koprulemeIsle(istek, { tasima });
    expect(y.durum).toBe(200);
    const g = y.govde as { durum: number; govde: string; basliklar: Record<string, string> };
    expect(g.durum).toBe(200);
    expect(Buffer.from(g.govde, "base64").toString("utf8")).toBe("<p>yapay kvkk</p>");
    expect(g.basliklar["content-type"]).toBe("text/html; charset=utf-8");
  });

  test("ara sertifika eklemek ana makine adı denetimini GEVŞETMEZ: sertifikada olmayan ad reddedilir", async () => {
    const tasima = httpsTasima({ ca: araliDepo(), istekFn: yerele });
    await expect(tasima(new URL("https://baska.example/x"), { ua: UA, basliklar: {} })).rejects.toMatchObject({ code: "ERR_TLS_CERT_ALTNAME_INVALID" });
    // Apex alan adı sertifikanın SAN listesinde var ve geçer.
    const y = await koprulemeIsle({ ...istek, url: "https://kvkk.gov.tr/" }, { tasima });
    expect(y.durum).toBe(200);
  });

  test("TLS 1.2'ye düşen sunucu varsayılan (TLS ≥ 1.3) taşımayla reddedilir; yalnız açıkça gevşetilirse geçer", async () => {
    const eski = https.createServer({ key: YAPRAK_ANAHTAR, cert: YAPRAK, maxVersion: "TLSv1.2" }, (_i, y) => y.end("eski"));
    await new Promise<void>((coz) => eski.listen(0, "127.0.0.1", coz));
    const eskiPort = (eski.address() as AddressInfo).port;
    const eskiye = ((secenek: https.RequestOptions, geri: (y: import("node:http").IncomingMessage) => void) =>
      https.request({ ...secenek, hostname: "127.0.0.1", port: eskiPort }, geri)) as unknown as typeof https.request;
    try {
      const katı = httpsTasima({ ca: araliDepo(), istekFn: eskiye });
      const red = await koprulemeIsle(istek, { tasima: katı });
      expect(red.durum).toBe(502);
      expect(red.govde).toMatchObject({ hata: "tls" });
      const gevsek = httpsTasima({ ca: araliDepo(), istekFn: eskiye, enDusukTls: "TLSv1.2" });
      expect((await koprulemeIsle(istek, { tasima: gevsek })).durum).toBe(200);
    } finally {
      await new Promise<void>((coz) => eski.close(() => coz()));
    }
  });

  test("zaman_asimi_evresi gerçek soketle: ad çözümü, TLS, başlık ve gövde takılması ayrıntıda görünür", async () => {
    const soketler = new Set<Socket>();
    const izle = (s: Socket) => {
      soketler.add(s);
      s.on("error", () => undefined);
    };
    const sessiz = createServer(izle); // TCP kabul eder, TLS'i hiç yanıtlamaz
    const takilan = https.createServer({ key: YAPRAK_ANAHTAR, cert: YAPRAK }, (gelen, y) => {
      if (gelen.url !== "/govde") return; // başlık da gönderilmez
      y.writeHead(200, { "content-length": "1000" });
      y.write("yarım");
    });
    takilan.on("connection", izle);
    await new Promise<void>((coz) => sessiz.listen(0, "127.0.0.1", coz));
    await new Promise<void>((coz) => takilan.listen(0, "127.0.0.1", coz));
    const evre = async (istekFn: typeof https.request, yol = "/") => {
      const tasima = httpsTasima({ ca: araliDepo(), istekFn, zamanAsimiMs: 600 });
      return koprulemeIsle({ ...istek, url: `https://www.kvkk.gov.tr${yol}` }, { tasima });
    };
    const cozulmeyen = ((secenek: https.RequestOptions, geri: (y: import("node:http").IncomingMessage) => void) =>
      https.request({ ...secenek, lookup: () => undefined }, geri)) as unknown as typeof https.request;
    const beklenen = (ayrinti: string) => ({ durum: 504, govde: { hata: "zaman_asimi", ayrinti } });
    try {
      const takilanaGiden = portaGiden((takilan.address() as AddressInfo).port);
      expect(await evre(cozulmeyen)).toEqual(beklenen("dns"));
      expect(await evre(portaGiden((sessiz.address() as AddressInfo).port))).toEqual(beklenen("tls"));
      expect(await evre(takilanaGiden, "/baslik")).toEqual(beklenen("yanit"));
      expect(await evre(takilanaGiden, "/govde")).toEqual(beklenen("govde"));
    } finally {
      for (const s of soketler) s.destroy();
      await new Promise<void>((coz) => sessiz.close(() => coz()));
      await new Promise<void>((coz) => takilan.close(() => coz()));
    }
  });

  // Son inceleme 1 M-1: yanıt başladıktan sonra düşen bağlantıyı Node'un HANGİ nesnede (istek mi, yanıt mı) bildirdiği sahte taşımadan görülmez; burada gerçek soketle sınanır.
  test("yarıda kalan hata yanıtı gerçek soketle: durum ve retry-after kapıya ulaşır; kapanma ve TCP sıfırlaması `kesildi`, takılma değil", async () => {
    const hamSoketler = new Set<Socket>();
    const dusen = https.createServer({ key: YAPRAK_ANAHTAR, cert: YAPRAK }, (gelen, y) => {
      y.writeHead(503, { "content-type": "text/html", "retry-after": "3600", "content-length": "1000" });
      y.write("yarım");
      if (gelen.url === "/kapanir") setTimeout(() => y.destroy(), 40);
      if (gelen.url === "/sifirlanir") setTimeout(() => hamSoketler.forEach((s) => s.resetAndDestroy()), 40);
    });
    dusen.on("connection", (s: Socket) => {
      hamSoketler.add(s);
      s.on("error", () => undefined);
      s.on("close", () => hamSoketler.delete(s));
    });
    dusen.on("tlsClientError", () => undefined);
    await new Promise<void>((coz) => dusen.listen(0, "127.0.0.1", coz));
    try {
      const tasima = httpsTasima({ ca: araliDepo(), istekFn: portaGiden((dusen.address() as AddressInfo).port), zamanAsimiMs: 20_000, hataGovdeBeklemeMs: 1_500 });
      const tel = { durum: 503, basliklar: { "content-type": "text/html", "retry-after": "3600" }, govde: Buffer.from("yarım").toString("base64"), govde_bayt: 6 };
      const al = (yol: string) => koprulemeIsle({ ...istek, url: `https://www.kvkk.gov.tr${yol}` }, { tasima });
      expect(await al("/kapanir")).toEqual({ durum: 200, govde: { ...tel, kesildi: true } });
      expect(await al("/sifirlanir")).toEqual({ durum: 200, govde: { ...tel, kesildi: true } });
      const basladi = performance.now();
      expect(await al("/takilir")).toEqual({ durum: 200, govde: tel });
      expect(performance.now() - basladi).toBeLessThan(10_000); // gövde beklemesi (1,5 sn) dolunca döndü, toplam süre (20 sn) dolunca değil (S3-M1)
    } finally {
      dusen.closeAllConnections();
      await new Promise<void>((coz) => dusen.close(() => coz()));
    }
  });
});
