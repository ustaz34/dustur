// TÜFE tablosu (Tur 43). Tablonun yapısı 29 Aralık 2026'da TCMB'nin tüketici fiyatları sayfasından kaydedilenindir; sayılar kurgudur ve elle doğrulanır.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, test } from "vitest";

import { araclariKaydet } from "../../../src/araclar";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { AracBaglami } from "../../../src/araclar/baglam";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { GERCEK_SAAT } from "../../../src/saat";
import { mevzuatGetirZarfi } from "../../../src/araclar/mevzuat";
import type { CagriIstegi } from "../../../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../../src/federasyon";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { manifestler } from "../../../src/manifestler";
import { sha256Hex } from "../../../src/ozet";
import type { CagriSonucu } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import aktifJson from "../../manifestler/aktif.json";
import { belge as mevzuat, kunyeler } from "../../sahte-mevzuat";
import { html, sahteAg } from "../yardimci";
import { aracDuzeni, cagir, notlar } from "./duzen";

type Satir = [ay: number, yillik: string, aylik: string];
/** Ayın sıra numarası: 2026-11 → 2026 * 12 + 10. */
const no = (yil: number, ay: number): number => yil * 12 + ay - 1;
const yazim = (n: number): string => `${String((n % 12) + 1).padStart(2, "0")}-${Math.floor(n / 12)}`;
const BASLIKLAR = ["Ay-Yıl", "TÜFE (Yıllık % Değişim)", "TÜFE (Aylık % Değişim)"];
const sayfa = (satirlar: readonly Satir[], basliklar: readonly string[] = BASLIKLAR, ek = ""): Response =>
  html(
    `<html><body><div id="tcmbMainContent"><h2>Fiyat Endeksi (Tüketici Fiyatları) (2025=100)</h2><table><thead><tr>${basliklar.map((b) => `<th scope="col">${b}</th>`).join("")}</tr></thead><tbody>` +
      `${satirlar.map(([n, y, a]) => `<tr>\n<td style="width: 120px;">${yazim(n)}</td>\n<td style="text-align: center;">${y}</td>\n<td style="text-align: center;">${a}</td>\n</tr>`).join("")}${ek}</tbody></table></div></body></html>`,
  );

const SON = no(2026, 11);
/**
 * 24 ay, 2024-12 … 2026-11. Tek hareket 2025-06'da endeksin iki katına çıkması: 2025-12 … 2026-05 yıllık %100, 2026-06 … 2026-11 yıllık %0. Ağırlık on iki ay önceki endekstir (ilk altıda 100, son altıda 200):
 * (6 × 100 × 100) / (6 × 100 + 6 × 200) = %33,33. Düz ortalama %50 verirdi.
 */
const ikiKat = (): Satir[] =>
  Array.from({ length: 24 }, (_, i): Satir => {
    const n = SON - i;
    return [n, n >= no(2025, 12) && n <= no(2026, 5) ? "100.00" : "0.00", n === no(2025, 6) ? "100.00" : "0.00"];
  });
/** Her ay %1: yıllık 1,01¹² − 1 = %12,68 ve on iki aylık ortalama da odur. `adet` ay, 2026-11'den geriye. */
const duzenli = (adet: number): Satir[] => Array.from({ length: adet }, (_, i): Satir => [SON - i, "12.68", "1.00"]);

const BUGUN = "2026-12-29T12:00:00+03:00";
const duzen = (satirlar: readonly Satir[], basliklar?: readonly string[], ek?: string, simdi: string = BUGUN) => aracDuzeni("tufe", () => sayfa(satirlar, basliklar, ek), simdi);
const bilgiler = (z: Zarf): Record<string, string>[] => z.sonuclar.map((o) => (o as unknown as { bilgi: Record<string, string> }).bilgi);
const aylar = (z: Zarf): string[] => bilgiler(z).map((b) => b["ay"]!);
const ADRES = "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari";

describe("on iki aylık ortalama", () => {
  test("yirmi dört aydan elle doğrulanan değer: ağırlık on iki ay önceki endekstir", async () => {
    const d = duzen(ikiKat());
    const z = await d.sor();
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar[0]).toMatchObject({
      kimlik: "tufe:2026-11",
      baslik: "TÜFE Kasım 2026 (Aralık 2026 kira artış oranı olarak anılır): yıllık %0,00, aylık %0,00, on iki aylık ortalama %33,33 (hesaplanan)",
      tarih: null,
      resmi_link: ADRES,
      veri_turu: "istatistik",
      metin_durumu: "verilmiyor",
      bilgi: { ay: "2026-11", kira_ayi: "2026-12", yillik_degisim: "0,00", aylik_degisim: "0,00", on_iki_aylik_ortalama: "33,33", on_iki_aylik_ortalama_turu: "hesaplanan" },
    });
    // Yirmi dördüncü aydan öncesi olmayan ayda oran yoktur.
    expect(bilgiler(z)[1]).not.toHaveProperty("on_iki_aylik_ortalama");
    expect(bilgiler(z)[1]!["on_iki_aylik_ortalama_notu"]).toContain("24 ay");
    expect(notlar(z)).toContain("hesaplanmadı");
    expect(d.adresler()).toEqual([ADRES]);
  });

  test("eksik ay: ona ihtiyaç duyan ayların oranı hesaplanmaz, öbürleri hesaplanır", async () => {
    const eksik = no(2025, 1);
    const z = await duzen(duzenli(48).filter(([n]) => n !== eksik)).sor();
    // 2026-11'in penceresi 2024-12'de başlar; 2025-01 içindedir.
    expect(bilgiler(z)[0]).not.toHaveProperty("on_iki_aylik_ortalama");
    expect(bilgiler(z)[0]!["on_iki_aylik_ortalama_notu"]).toBe("gerekli 24 ay tabloda kesintisiz yok (2025-01 eksik)");
    expect(notlar(z)).toContain("2025-01 eksik");
    // 2024-12'nin penceresi 2023-01 … 2024-12'dir: boşluktan önce biter.
    const onceki = await duzen(duzenli(48).filter(([n]) => n !== eksik)).sor({ sorgu: "2024-12" });
    expect(bilgiler(onceki)[0]!["on_iki_aylik_ortalama"]).toBe("12,68");
  });

  test("yıllık değer zincirle 0,1 puandan fazla ayrılırsa o ay penceresinde oran hesaplanmaz ve kuşku yazılır", async () => {
    const satirlar = duzenli(48);
    satirlar[3] = [satirlar[3]![0], "12.90", "1.00"]; // 2026-08
    const z = await duzen(satirlar).sor();
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(bilgiler(z)[0]).not.toHaveProperty("on_iki_aylik_ortalama");
    expect(bilgiler(z)[0]!["on_iki_aylik_ortalama_notu"]).toContain("2026-08");
    expect(bilgiler(z)[4]!["on_iki_aylik_ortalama"]).toBe("12,68"); // 2026-07: pencere 2026-07'de biter
  });

  test("0,1 puan içindeki fark yuvarlamadır", async () => {
    const satirlar = duzenli(48);
    satirlar[3] = [satirlar[3]![0], "12.75", "1.00"];
    const z = await duzen(satirlar).sor();
    expect(z.uyari).not.toContain("ayristirma_kaymasi_olasi");
    expect(bilgiler(z)[0]!["on_iki_aylik_ortalama"]).toBe("12,69"); // (11 × 12,68 + 12,75 ağırlıklı) ≈ 12,686
  });
});

describe("sayfa kayması: yanlış sütun okunmaz", () => {
  test.each([
    ["ters sütun başlığı", () => duzen(duzenli(30), [BASLIKLAR[0]!, BASLIKLAR[2]!, BASLIKLAR[1]!])],
    ["başlık başka", () => duzen(duzenli(30), ["Ay-Yıl", "ÜFE (Yıllık % Değişim)", "ÜFE (Aylık % Değişim)"])],
    ["virgüllü sayı", () => duzen([...duzenli(29), [no(2024, 6), "12,68", "1.00"]])],
    ["ay biçimi başka", () => duzen(duzenli(30), undefined, "<tr><td>2024/05</td><td>12.68</td><td>1.00</td></tr>")],
    ["on üçüncü ay", () => duzen(duzenli(30), undefined, "<tr><td>13-2023</td><td>12.68</td><td>1.00</td></tr>")],
    ["boş hücre", () => duzen(duzenli(30), undefined, "<tr><td>05-2024</td><td></td><td>1.00</td></tr>")],
    ["yinelenen ay", () => duzen([...duzenli(30), duzenli(1)[0]!])],
    ["yirmi dörtten az ay", () => duzen(duzenli(23))],
  ])("%s", async (_ad, kur) => {
    const z = await kur().sor();
    expect([z.durum, z.sebep, z.sonuclar]).toEqual(["kaynak_erisilemedi", "ayristirma_kaymasi", []]);
    expect(notlar(z)).toContain(ADRES);
  });
});

describe("liste, sorgu ve kimlik", () => {
  test("en yeni ay başta, yirmişer; kanarya bütün listeyi görür", async () => {
    const s = await cagir("tufe", sayfa(duzenli(263))).ara();
    expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([263, 263, []]);
    const z = await duzen(duzenli(263)).sor();
    expect([z.sonuclar.length, z.toplam, aylar(z)[0], aylar(z)[19]]).toEqual([20, 263, "2026-11", "2025-04"]);
    expect(notlar(z)).toContain("tufe: 263 ögeden 1–20 arası verildi; sonrası için sayfa: 2");
    const iki = await duzen(duzenli(263)).sor({ sayfa: 2 });
    expect(aylar(iki)[0]).toBe("2025-03");
    const ote = await duzen(duzenli(30)).sor({ sayfa: 3 });
    expect([ote.durum, ote.sebep]).toEqual(["kaynak_erisilemedi", "http_400"]);
    expect(kanaryaBeklenenAlanlar("tufe", {})).toEqual(["baslik"]);
  });

  test.each([
    ["2026-03", ["2026-03"]],
    ["3/2026", ["2026-03"]],
    ["03.2026", ["2026-03"]],
    ["Mart 2026", ["2026-03"]],
    ["2026 mart", ["2026-03"]],
    ["KASIM 2025", ["2025-11"]],
    ["kasim 2025 ve ağustos 2026 TÜFE oranı", ["2026-08", "2025-11"]],
    ["2025", ["2025-12", "2025-11", "2025-10", "2025-09", "2025-08", "2025-07", "2025-06", "2025-05", "2025-04", "2025-03", "2025-02", "2025-01"]],
    ["şubat", ["2026-02", "2025-02", "2024-02"]],
  ])("sorgu «%s»", async (sorgu, beklenen) => {
    const z = await duzen(duzenli(36)).sor({ sorgu });
    expect(aylar(z)).toEqual(beklenen);
    expect(z.uyari).not.toContain("filtre_yok_sayildi");
  });

  test.each(["Ocak 2004", "2004 ve 2027"])("tabloda olmayan ay «%s»: yok denmez, tablonun nerede bittiği yazar", async (sorgu) => {
    const z = await duzen(duzenli(36)).sor({ sorgu });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
    expect(notlar(z)).toContain("tufe: tablo 2023-12 ile 2026-11 arasını kapsar; tablo 2026-11'de bitiyor");
    expect(z.uyari.join(" ")).not.toContain("tablo_araligi");
  });

  test.each([
    [{ sorgu: "2027-01" }, "2027-01 verisi daha açıklanmadı"],
    [{ sorgu: "2027" }, "istenen ayların verisi daha açıklanmadı; ilki 2027-01, Şubat 2027 başında açıklanır"],
    [{ sorgu: "2030" }, "istenen ayların verisi daha açıklanmadı; ilki 2030-01, Şubat 2030 başında açıklanır"],
    [{ sorgu: "Ocak 2027 ve Şubat 2027 kira" }, "istenen ayların verisi daha açıklanmadı; ilki 2026-12, Ocak 2027 başında açıklanır"],
    [{ sorgu: "Ocak 2027 - Mart 2027 kira" }, "istenen ayların verisi daha açıklanmadı; ilki 2026-12, Ocak 2027 başında açıklanır"],
    [{ sorgu: "2027 kira" }, "istenen ayların verisi daha açıklanmadı; ilki 2027-01, Şubat 2027 başında açıklanır"],
    [{ sorgu: "Ocak 2027 kira" }, "Aralık 2026 verisidir, Ocak 2027 başında açıklanır"],
    [{ kimlik: "tufe:2026-12" }, "2026-12 verisi daha açıklanmadı (Ocak 2027 başında açıklanır)"],
  ])("daha açıklanmamış ay %j: kaynak okundu, sonuç yok ve nedeni yazar", async (girdi, soz) => {
    const z = await duzen(duzenli(36)).sor(girdi);
    expect([z.durum, z.toplam, z.sonuclar]).toEqual(["sonuc_yok", 0, []]);
    expect(notlar(z)).toContain(soz);
    expect(notlar(z)).toContain("2026-11'de bitiyor");
    expect(notlar(z)).not.toContain("kaynakta olmadığı anlamına gelmez");
    expect(notlar(z).split("başında açıklanır").length - 1, "bir kez yazar").toBe(1);
  });

  test.each([{ sorgu: "2026-12" }, { sorgu: "Ocak 2027 kira" }, { kimlik: "tufe:2026-12" }])("açıklanmış olabilecek ay %j: «daha açıklanmadı» ve «yok» denmez", async (girdi) => {
    const z = await duzen(duzenli(36), undefined, undefined, "2027-01-04T12:00:00+03:00").sor(girdi);
    expect(z.durum).not.toBe("sonuc_yok");
    expect(notlar(z)).not.toContain("daha açıklanmadı");
  });

  test.each(["kira artış oranı", "2026-13"])("anlaşılamayan sorgu «%s» süzmez ve bunu söyler", async (sorgu) => {
    const z = await duzen(duzenli(36)).sor({ sorgu });
    expect([z.sonuclar.length, z.toplam]).toEqual([20, 36]);
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toContain("ay ve yıl anlaşılamadı: liste süzülmeden, en yeniden başlayarak verildi");
  });

  test("«güncel» uyarısız en yeni satırları verir", async () => {
    const z = await duzen(duzenli(36)).sor({ sorgu: "güncel kira artış oranı" });
    expect([aylar(z)[0], z.uyari]).toEqual(["2026-11", []]);
  });

  test("kira ayı bir önceki ayın verisidir; anlaşılan yazılır", async () => {
    const z = await duzen(duzenli(36)).sor({ sorgu: "Ocak 2026 kira artış oranı" });
    expect([aylar(z), bilgiler(z)[0]!["kira_ayi"]]).toEqual([["2025-12"], "2026-01"]);
    expect(z.sonuclar[0]).toMatchObject({ baslik: expect.stringContaining("TÜFE Aralık 2025 (Ocak 2026 kira artış oranı olarak anılır): ") });
    expect(notlar(z)).toContain("sorgudan anlaşılan: veri ayı 2025-12 (Ocak 2026 kira artış oranı)");
    const son = await duzen(duzenli(36)).sor({ sorgu: "Aralık 2026 kira" });
    expect(aylar(son)).toEqual(["2026-11"]);
  });

  test("tablonun sonundan bir sonraki ay niyetsiz sorulursa son satır açıklamasıyla verilir", async () => {
    const z = await duzen(duzenli(36)).sor({ sorgu: "Aralık 2026" });
    expect([z.durum, aylar(z)]).toEqual(["sonuc_var", ["2026-11"]]);
    expect(notlar(z)).toContain("Aralık 2026 verisi tabloda yok (Ocak 2027 başında açıklanır); Aralık 2026 kira artış oranı Kasım 2026 verisidir, o satır verildi");
    expect(z.uyari).toContain("eslesme_belirsiz");
    // Kimlik veri ayıdır: başka ayın satırı verilmez.
    const kimlik = await duzen(duzenli(36)).sor({ kimlik: "tufe:2026-12" });
    expect([kimlik.durum, kimlik.sonuclar]).toEqual(["sonuc_yok", []]);
  });

  test("henüz olmayan kira ayında satır verilmez", async () => {
    const z = await duzen(duzenli(36)).sor({ sorgu: "Ocak 2027 kira" });
    expect([z.durum, z.sebep, z.sonuclar]).toEqual(["sonuc_yok", null, []]);
    expect(notlar(z)).toContain("Ocak 2027 kira artış oranı Aralık 2026 verisidir, Ocak 2027 başında açıklanır; tablo 2026-11'de bitiyor");
  });

  test("istenen ayların bir kısmı henüz yoksa söylenir", async () => {
    const z = await duzen(duzenli(36)).sor({ sorgu: "ocak 2026 ve ocak 2027 kira" });
    expect(aylar(z)).toEqual(["2025-12"]);
    expect(notlar(z)).toContain("tablo 2026-11'de bitiyor; sorulan daha sonraki aylar henüz yok");
  });

  test("atlanmış ay: kayma uyarısı ve sorulduğunda adı", async () => {
    const satirlar = duzenli(36).filter(([n]) => n !== no(2025, 1));
    const z = await duzen(satirlar).sor({ sorgu: "2025-01" });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
    expect(notlar(z)).toContain("2025-01 tabloda atlanmış");
    // Atlanan ay gelecekle birlikte sorulursa da «yok» denmez.
    expect((await duzen(satirlar).sor({ sorgu: "2025-01 ve 2027-03" })).durum).toBe("kaynak_erisilemedi");
    expect((await duzen(satirlar).sor()).uyari).toContain("ayristirma_kaymasi_olasi");
  });

  test.each([
    ["2026-12-29T12:00:00+03:00", 3, true],
    ["2026-12-11T12:00:00+03:00", 1, true],
    ["2026-12-29T12:00:00+03:00", 0, false],
    ["2026-12-05T12:00:00+03:00", 1, false],
  ])("%s günü tablo %i ay geriyse eskidiği söylenir: %s", async (simdi, geri, soylenir) => {
    const satirlar = duzenli(36).slice(geri);
    const z = await duzen(satirlar, undefined, undefined, simdi).sor();
    expect(notlar(z).includes("daha yeni ay eksik görünüyor")).toBe(soylenir);
    if (soylenir) expect(notlar(z)).toContain(`tablo ${aylar(z)[0]}'`);
  });

  test("dört sütunlu tablo okunmaz", async () => {
    const z = await duzen(duzenli(30), [...BASLIKLAR, "Ek"], "").sor();
    const d = aracDuzeni("tufe", () => html(`<table><tr>${[...BASLIKLAR, "Ek"].map((b) => `<th>${b}</th>`).join("")}</tr>${duzenli(30).map(([n, y, a]) => `<tr><td>${yazim(n)}</td><td>${y}</td><td>${a}</td><td>1</td></tr>`).join("")}</table>`), BUGUN);
    expect([(await d.sor()).sebep, z.sebep]).toEqual(["ayristirma_kaymasi", "ayristirma_kaymasi"]);
  });

  test("kimlik tek ayı verir", async () => {
    for (const kimlik of ["tufe:2026-10", "2026-10"]) {
      const z = await duzen(duzenli(36)).sor({ kimlik });
      expect([z.durum, aylar(z), z.toplam], kimlik).toEqual(["sonuc_var", ["2026-10"], 1]);
    }
    const yok = await duzen(duzenli(36)).sor({ kimlik: "tufe:2026-12" });
    expect([yok.durum, yok.sebep]).toEqual(["sonuc_yok", null]);
    expect(notlar(yok)).toContain("tablo 2026-11'de bitiyor");
  });

  test("her yanıtta TBK m.344 notu, hesaplanan uyarısı ve atıf vardır; «tarihi yazmıyor» notu yoktur", async () => {
    for (const z of [await duzen(duzenli(36)).sor(), await duzen(duzenli(36)).sor({ sorgu: "2027" }), await duzen(duzenli(3)).sor()]) {
      const n = notlar(z);
      expect(n).toContain("tr://kanun/6098/m344");
      expect(n).toContain("yıllık oran tavan değildir");
      for (const soz of ["konut ve çatılı işyeri", "beş yıl", "yabancı parayla", "bilgi.kira_ayi"]) expect(n, soz).toContain(soz);
      expect(n).toContain("0,01");
      expect(n).toContain("Atıf: Kaynak: TÜİK, Tüketici Fiyat Endeksi (TCMB tablosundan)");
      expect(n).not.toContain("tarihi kaynağın listesinde yazmıyor");
    }
  });

  test("araç açıklaması kaynağı tanımıyla sayar ve sınırı aşmaz", async () => {
    const server = new McpServer({ name: "loop-hukuk", version: "0.1.0" });
    araclariKaydet(server, { env: {} as never, manifestler });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const istemci = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(a), istemci.connect(b)]);
    const arac = (await istemci.listTools()).tools.find((t) => t.name === "resmi_veri")!;
    await istemci.close();
    const kaynak = (arac.inputSchema as { properties: Record<string, { description: string }> }).properties["kaynak"]!.description;
    expect(kaynak).toContain("tufe (TÜFE yıllık, aylık ve on iki aylık ortalama değişim (kira artış oranı))");
    expect([...arac.description!].length).toBeLessThanOrEqual(2_048);
  });
});

describe("liste önbelleği", () => {
  /** KV'si gerçek gibi yazıp okuyan düzen; `tablo` kaynağın o anki sayfasıdır. */
  function duzenKv(tablo: () => readonly Satir[] | null, saat: () => string = () => BUGUN) {
    const kv = new Map<string, { value: string; metadata: unknown }>();
    let istek = 0;
    const m = structuredClone(manifestler) as typeof manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["tufe"]!, { hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const bekleyen: Promise<unknown>[] = [];
    const ctx = {
      env: {
        KUNYE_KV: {
          getWithMetadata: async (k: string) => kv.get(k) ?? { value: null, metadata: null },
          get: async () => null,
          put: async (k: string, value: string, o?: { metadata?: unknown }) => void kv.set(k, { value, metadata: o?.metadata }),
        },
        HAM: { head: async () => null, put: async () => ({}) },
      },
      manifestler: m,
      bekci: () => ({
        cagir: async (i: CagriIstegi) => {
          istek++;
          const t = tablo();
          if (t === null) return { tamam: false, sebep: "zaman_asimi" };
          const ag = sahteAg(() => sayfa(t));
          return (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
        },
        durum: async () => ({ devre: "kapali", son_kanarya: {} }),
      }),
      arkaPlan: (p: Promise<unknown>) => void bekleyen.push(p),
      arsiv: null,
      saat: { ...GERCEK_SAAT, simdi: () => Date.parse(saat()) },
    } as unknown as AracBaglami;
    const sor = async (girdi: Record<string, unknown>): Promise<Zarf> => {
      const r = await resmiVeri({ kaynak: "tufe", ...girdi }, ctx);
      await Promise.all(bekleyen.splice(0));
      return Zarf.parse(r.structuredContent);
    };
    return { sor, istek: () => istek };
  }

  test("tek liste saklanır: başka sorgu ve kimlik kaynağa gitmez", async () => {
    const d = duzenKv(() => duzenli(36));
    await d.sor({});
    const z = await d.sor({ sorgu: "mart 2026" });
    await d.sor({ kimlik: "tufe:2026-02" });
    await d.sor({ sorgu: "Ocak 2026 kira" });
    expect([aylar(z), d.istek()]).toEqual([["2026-03"], 1]);
    expect(notlar(z)).toContain("tufe: liste önbellekten");
  });

  const OCAK = "2027-01-04T09:00:00Z";
  test.each([{ sorgu: "Ocak 2027 kira" }, { sorgu: "Aralık 2026" }, { kimlik: "tufe:2026-12" }, { sorgu: "kira artış oranı" }, {}])("ay değiştiyse saklanan liste canlıdan tazelenir: %j", async (girdi) => {
    let [adet, saat] = [36, "2027-01-04T06:00:00Z"];
    const d = duzenKv(() => Array.from({ length: adet }, (_, i): Satir => [SON + (adet - 36) - i, "12.68", "1.00"]), () => saat);
    await d.sor({});
    [adet, saat] = [37, OCAK]; // 2026-12 yayımlandı
    const z = await d.sor(girdi);
    expect([aylar(z)[0], d.istek()]).toEqual(["2026-12", 2]);
    expect(notlar(z)).not.toContain("saklanan liste");
  });

  test.each([{ sorgu: "2026" }, { sorgu: "Aralık 2026" }, { sorgu: "Ocak 2027 kira" }])("yeni ay daha yayımlanmış olamazsa saklanan liste yeter: %j", async (girdi) => {
    const d = duzenKv(() => duzenli(36));
    await d.sor({});
    await d.sor(girdi);
    expect(d.istek()).toBe(1);
  });

  test("tazelenemezse saklanan liste verilir", async () => {
    let tablo: readonly Satir[] | null = duzenli(36);
    const d = duzenKv(() => tablo, () => OCAK);
    await d.sor({});
    tablo = null;
    const z = await d.sor({ sorgu: "Aralık 2026 kira" });
    expect([z.durum, aylar(z), d.istek()]).toEqual(["sonuc_var", ["2026-11"], 2]);
    expect(notlar(z)).toContain("tufe: liste önbellekten");
    expect(notlar(z)).toContain("yeni ay çıkmış olabilir, kaynak şu an okunamadı: saklanan liste verildi");
  });
});

describe("mevzuat_getir TBK m.344 yönlendirmesi", () => {
  const NOT = 'TÜFE oranı: resmi_veri(kaynak:"tufe", sorgu:"<yenileme ayı ve yılı> kira")';
  const METIN = "I. Genel olarak\nMADDE 343- Kira sözleşmelerinde başka ödeme getirilemez.\nII. Belirlenmesi\nMADDE 344- Yenilenen dönemde uygulanacak kira bedeli belirlenir.";

  async function getir(girdi: Record<string, unknown>, durum = "aktif", kanun = "6098", metinVar = true): Promise<Zarf> {
    const kayitlar = kunyeler([{ ...mevzuat(kanun, "ÖRNEK KANUN") }]);
    const yanitlar: Record<string, CagriSonucu> = {
      mevzuat_ara: { tamam: true, veri: { ogeler: kayitlar, toplam: kayitlar.length, uyarilar: [] } },
      mevzuat_metni: { tamam: true, veri: { kunye: null, mime: "text/plain", metin: METIN, ham_sha256: await sha256Hex(new TextEncoder().encode(METIN)), ham_b64: null, uyarilar: [] } },
    };
    if (!metinVar) delete yanitlar["mevzuat_metni"];
    const m = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, object> };
    m.kaynaklar["tufe"] = { ...(manifestler.kaynaklar as unknown as Record<string, object>)["tufe"], durum };
    return mevzuatGetirZarfi(
      {
        env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined }, HAM: { head: async () => ({}), put: async () => ({}) } },
        manifestler: m as unknown as FederasyonManifestleri,
        bekci: () => ({ cagir: async (i: CagriIstegi) => yanitlar[i.islem] ?? { tamam: false, sebep: "http_404" }, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }),
      } as unknown as FederasyonBaglami,
      girdi,
    );
  }

  test.each([{ mevzuat_no: "6098", madde: "344" }, { tr_uri: "tr://kanun/6098/m344" }])("madde verilince tek satır not: %j", async (girdi) => {
    const z = await getir(girdi);
    expect(z.durum).toBe("sonuc_var");
    expect(z.sorgu_yorumu.notlar.filter((n) => n === NOT)).toHaveLength(1);
  });

  test("madde bulunamazsa not çıkmaz", async () => {
    const z = await getir({ mevzuat_no: "6098", madde: "344" }, "aktif", "6098", false);
    expect(z.durum).not.toBe("sonuc_var");
    expect(z.sorgu_yorumu.notlar).not.toContain(NOT);
  });

  test.each([
    ["başka madde", { mevzuat_no: "6098", madde: "343" }, "aktif", "6098"],
    ["maddesiz istek", { mevzuat_no: "6098" }, "aktif", "6098"],
    ["başka kanun", { mevzuat_no: "4721", madde: "344" }, "aktif", "4721"],
    ["kaynak kapalı", { mevzuat_no: "6098", madde: "344" }, "olculecek", "6098"],
  ])("%s: not çıkmaz", async (_ad, girdi, durum, kanun) => {
    const z = await getir(girdi, durum, kanun);
    expect(z.durum).toBe("sonuc_var");
    expect(z.sorgu_yorumu.notlar).not.toContain(NOT);
  });
});
