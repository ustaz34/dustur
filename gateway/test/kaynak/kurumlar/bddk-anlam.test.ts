// `kurum: bddk` aramasının anlam kolu. AI sahtedir: hiçbir sınama ağa çıkmaz. Veriler uydurmadır.

import { describe, expect, test } from "vitest";

import { baslikAnlami } from "../../../src/araclar/baslik-anlami";
import { html } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const BAS = Date.UTC(2026, 11, 26, 6, 0, 0);
const satir = (baslik: string, id: number): string => `<tr><td><a class="mevzuatBaslik" href="/Mevzuat/DokumanGetir/${id}" data-detayTuru="dokuman">${baslik}</a></td></tr>`;
const sayfa = (satirlar: readonly string[]): string => `<html><body><table><tbody>${satirlar.join("")}</tbody></table></body></html>`;

/** Sahte gömme: aynı kümeden söz taşıyan metinler aynı yöndedir. */
const YONLER = [/rating|derecelendirme/iu, /sigorta/iu, /faktoring/iu];
const vektor = (metin: string): number[] => Array.from({ length: 256 }, (_, i) => (i < YONLER.length ? (YONLER[i]!.test(metin) ? 1 : 0) : i === 255 ? 0.1 : 0));

const HEDEF = satir("Örnek Derecelendirme Kuruluşları Yönetmeliği", 7);
const OBURLERI = [satir("Örnek Sigorta Şirketi Rehberi", 1), satir("Örnek Faktoring Şirketi Rehberi", 2)];

function duzen({ satirlar = [...OBURLERI, HEDEF], ai = "calisir" as "calisir" | "bozuk" | "yok" } = {}) {
  const listeler: Record<string, string[]> = { "50": satirlar, "55": [satir("Örnek Zeta Kurul Kararı", 100)], "56": [satir("Örnek Zeta Kurul Kararı", 101)] };
  const d = aracDuzeni("bddk", ({ url }) => {
    const l = listeler[/Liste\/([0-9]+)$/.exec(url)?.[1] ?? ""];
    return l === undefined ? new Response("hata", { status: 500 }) : html(sayfa(l));
  });
  const gomulen: string[] = [];
  const arkada: Promise<unknown>[] = [];
  const kv = d.baglam.env.KUNYE_KV as unknown as { get: (k: string) => Promise<string | null>; put: (k: string, v: string, s?: { expiration?: number }) => Promise<void> };
  const yazilan: { anahtar: string; deger: string; bitis: number | undefined }[] = [];
  const asil = kv.put;
  kv.put = async (k, v, s) => {
    if (k.startsWith("a1:")) yazilan.push({ anahtar: k, deger: v, bitis: s?.expiration });
    await asil(k, v);
  };
  const baglam = d.baglam as unknown as { arsiv: unknown; arkaPlan: (s: Promise<unknown>) => void };
  baglam.arkaPlan = (s) => void arkada.push(s);
  baglam.arsiv =
    ai === "yok"
      ? null
      : {
          embed: async (metinler: string[]) => {
            gomulen.push(...metinler);
            if (ai === "bozuk") throw new Error("ai_hatasi");
            return metinler.map(vektor);
          },
        };
  const bekle = async (): Promise<void> => void (await Promise.all(arkada.splice(0)));
  const sorgular = () => gomulen.filter((m) => m.startsWith("task: search result"));
  return { ...d, kv, gomulen, yazilan, bekle, sorgular, listeler };
}

const SORGU = "rating şirketi";
type Kayit = { bas: number; m: string; v: Record<string, string> };

describe("bddk anlam kolu", () => {
  test("soğukta söz koluyla yanıtlanır, başlıklar arkada gömülür; sonraki aramada anlamca yakın başlık öne gelir", async () => {
    const d = duzen();
    const ilk = await d.ara({ sorgu: SORGU });
    expect(kimlikler(ilk)).not.toContain("bddk:d7");
    expect(d.sorgular()).toEqual([]);
    expect(notlar(ilk)).toContain("anlam sıralaması henüz hazır değil");
    await d.bekle();
    expect(d.gomulen).toContain("title: none | text: Örnek Derecelendirme Kuruluşları Yönetmeliği");
    const once = d.gomulen.length;
    const ikinci = await d.ara({ sorgu: SORGU });
    expect(kimlikler(ikinci)[0]).toBe("bddk:d7");
    expect(notlar(ikinci)).toContain("anlamca en yakın");
    expect(ikinci.uyari).toContain("eslesme_belirsiz"); // uyarı söz koluna göredir
    expect(d.gomulen.slice(once)).toEqual(["task: search result | query: rating şirketi"]);
  });

  test("sorgu gömmeye kırpılmış ve maskeli gider: T.C. kimlik no ve IBAN AI'ye ulaşmaz", async () => {
    const d = duzen();
    const sorgu = "  rating şirketi 10000000146 TR330006100519786457841326  ";
    await d.ara({ sorgu });
    await d.bekle();
    await d.ara({ sorgu });
    expect(d.sorgular()).toEqual(["task: search result | query: rating şirketi [TCKN] [IBAN]"]);
    await d.ara({ sorgu: "rating şirketi 5321234567" });
    expect(d.sorgular().at(-1)).toBe("task: search result | query: rating şirketi [TELEFON]");
    expect(d.gomulen.join("\n")).not.toMatch(/10000000146|TR330006100519786457841326/);
  });

  test("tam eşleşen belge önde kalır", async () => {
    const d = duzen({ satirlar: [...OBURLERI, HEDEF, satir("Örnek Rating Tebliği", 8)] });
    await d.ara({ sorgu: "rating tebliği" });
    await d.bekle();
    expect(kimlikler(await d.ara({ sorgu: "rating tebliği" })).slice(0, 2)).toEqual(["bddk:d8", "bddk:d7"]);
  });

  test("tam eşleşen çoksa, numara ve liste sorgusunda AI çağrılmaz", async () => {
    const d = duzen({ satirlar: [1, 2, 3, 4, 5, 6].map((n) => satir(`Örnek Gama Rehberi ${n}`, n)) });
    for (const sorgu of ["gama rehberi", "banka", "11601 sayılı karar", ""]) await d.ara({ sorgu });
    await d.bekle();
    expect(d.gomulen).toEqual([]);
  });

  test("vektör 12 saatten uzun durmaz; yeni başlık eklenince süre uzamaz ve yalnız yenisi gömülür", async () => {
    const d = duzen();
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    expect(d.yazilan.at(-1)!.bitis).toBe(BAS / 1000 + 12 * 3600);
    expect(d.yazilan.at(-1)!.deger).not.toContain("Derecelendirme"); // başlık metni saklanmaz
    d.listeler["50"]!.push(satir("Örnek Yeni Sigorta Tebliği", 9));
    d.baglam.saat!.simdi = () => BAS + 3_600_000;
    const once = d.gomulen.length;
    await d.ara({ sorgu: "banka: rating şirketi" });
    await d.bekle();
    expect(d.gomulen.slice(once)).toEqual(["title: none | text: Örnek Yeni Sigorta Tebliği"]);
    expect(d.yazilan.at(-1)!.bitis).toBe(BAS / 1000 + 12 * 3600);
  });

  test("AI yok ise söz koluyla yanıtlanır ve söylenir", async () => {
    const d = duzen({ ai: "yok" });
    const z = await d.ara({ sorgu: "faktoring zulu yankee" });
    expect(kimlikler(z)).toEqual(["bddk:d2"]);
    expect(notlar(z)).toContain("anlam sıralaması çalışmadı");
  });

  test.each(["ai", "kv"] as const)("arkadaki gömme %s yüzünden düştüyse sonraki arama «çalışmadı» der ve iki dakika yeniden denemez", async (ne) => {
    const d = duzen({ ai: ne === "ai" ? "bozuk" : "calisir" });
    if (ne === "kv") {
      const asil = d.kv.put;
      d.kv.put = async (k, v, s) => {
        if (k.startsWith("a1:")) throw new Error("kv_hatasi");
        await asil(k, v, s);
      };
    }
    const ilk = await d.ara({ sorgu: SORGU });
    expect(notlar(ilk)).toContain("anlam sıralaması henüz hazır değil");
    expect(notlar(ilk)).not.toContain("az sonra");
    await d.bekle();
    const once = d.gomulen.length;
    for (const sorgu of [SORGU, "faktoring şirketi"]) {
      const z = await d.ara({ sorgu });
      await d.bekle();
      expect(notlar(z), sorgu).toContain("anlam sıralaması çalışmadı");
      expect(notlar(z), sorgu).not.toContain("henüz hazır değil");
    }
    expect(d.gomulen.length).toBe(once);
    d.baglam.saat!.simdi = () => BAS + 3 * 60_000;
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    expect(d.gomulen.length).toBeGreaterThan(once);
  });

  test("sorguda numarası tam yazılan belge anlam koluyla geriye düşmez", async () => {
    const digerleri = [1, 2, 3, 4, 5, 6].map((n) => satir(`Örnek Derecelendirme ${n} Duyurusu`, 10 + n));
    const d = duzen({ satirlar: [...digerleri, satir("2007/21 sayılı Örnek Genelge", 21), satir("12007/2 sayılı Örnek Genelge", 22), satir("2007/2 sayılı Örnek Sigorta Genelge", 2)] });
    const sorgu = "rating 2007 yılı 2 numaralı genelgesi";
    await d.ara({ sorgu });
    await d.bekle();
    const z = await d.ara({ sorgu });
    expect(notlar(z)).toContain("anlam yakınlığı da katıldı");
    expect(kimlikler(z)[0]).toBe("bddk:d2");
    expect(new Set(kimlikler(z)).size).toBe(kimlikler(z).length);
  });

  test("numara hiçbir başlıkta yoksa sıralama değişmez", async () => {
    const d = duzen();
    await d.ara({ sorgu: "rating 1999/7" });
    await d.bekle();
    expect(kimlikler(await d.ara({ sorgu: "rating 1999/7" }))[0]).toBe("bddk:d7");
  });

  test("hiçbir sözü başlıkta geçmeyen sorguya anlamca en yakın en çok 5 belge verilir ve söylenir", async () => {
    const d = duzen({ satirlar: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => satir(`Örnek Sigorta Rehberi ${n}`, n)) });
    await d.ara({ sorgu: "qqqzzz wwwxxx" });
    await d.bekle();
    const z = await d.ara({ sorgu: "qqqzzz wwwxxx" });
    expect(z.sonuclar).toHaveLength(5);
    expect(notlar(z)).toContain("sözü hiçbir başlıkta geçmiyor");
    expect(z.uyari).toContain("eslesme_belirsiz");
  });

  test("tam eşleşen, anlamca uzak olsa da önde kalır", async () => {
    const d = duzen({ satirlar: [satir("Örnek Rating Rehberi", 1), satir("Örnek Derecelendirme Rehberi", 2), satir("Örnek Rating Tebliği: sigorta ve faktoring", 8)] });
    await d.ara({ sorgu: "rating tebliği" });
    await d.bekle();
    expect(kimlikler(await d.ara({ sorgu: "rating tebliği" }))[0]).toBe("bddk:d8");
  });

  test("anlam kolu yıl süzgecinden geçmiş adayları dizer", async () => {
    const karar = (gun: string, id: number, konu: string): string => satir(`(${gun} - ${id}) ${konu}`, id);
    const d = duzen();
    d.listeler["55"] = [karar("01.01.2019", 31, "Örnek Derecelendirme Kurul Kararı"), karar("01.01.2020", 32, "Örnek Sigorta Kurul Kararı")];
    d.listeler["56"] = [];
    d.listeler["50"] = [];
    await d.ara({ sorgu: "2020 yılı rating sigorta" });
    await d.bekle();
    const z = await d.ara({ sorgu: "2020 yılı rating sigorta" });
    expect(notlar(z)).toContain("2020 yıl süzgeci");
    expect(kimlikler(z)).toEqual(["bddk:d32"]);
  });

  test.each([
    ["sorgu gömmesi", 8_000],
    ["KV okuması", 1_000],
  ] as const)("asılı kalan %s aramayı bekletmez", async (ne, ms) => {
    const d = duzen();
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    const asili = <T>(): Promise<T> => new Promise<T>(() => undefined);
    let takildi = false;
    if (ne === "KV okuması") {
      const asil = d.kv.get;
      d.kv.get = (k) => (k.startsWith("a1:") ? ((takildi = true), asili()) : asil(k));
    } else
      (d.baglam as unknown as { arsiv: { embed: () => Promise<number[][]> } }).arsiv.embed = () => ((takildi = true), asili());
    d.baglam.saat!.bekle = (sure) => (takildi && sure === ms ? Promise.resolve() : asili());
    const z = await d.ara({ sorgu: SORGU });
    expect(takildi).toBe(true);
    expect(kimlikler(z)).not.toContain("bddk:d7");
  });

  test("aynı anda iki arama başlıkları bir kez gömer", async () => {
    const d = duzen();
    // Gömme iki arama bitene dek asılı kalır: ikincisi KV'de henüz vektör görmez.
    let ac = (): void => undefined;
    const kapi = new Promise<void>((r) => (ac = r));
    const arsiv = (d.baglam as unknown as { arsiv: { embed: (m: string[]) => Promise<number[][]> } }).arsiv;
    const asil = arsiv.embed;
    arsiv.embed = async (m) => {
      const v = await asil(m);
      await kapi;
      return v;
    };
    await Promise.all([d.ara({ sorgu: SORGU }), d.ara({ sorgu: SORGU })]);
    ac();
    await d.bekle();
    expect(d.gomulen.length).toBe(new Set(d.gomulen).size);
  });

  test.each([
    ["kısa vektör", (k: Kayit) => void (k.v[Object.keys(k.v)[0]!] = "AAAA")],
    ["base64 olmayan vektör", (k: Kayit) => void (k.v[Object.keys(k.v)[0]!] = "***")],
    ["v yok", (k: Kayit) => void delete (k as Partial<Kayit>).v],
    ["v null", (k: Kayit) => void ((k as { v: unknown }).v = null)],
    ["başka model", (k: Kayit) => void (k.m = "eski")],
  ])("bozuk ya da eski KV kaydı (%s) yeniden gömülür", async (_ad, boz) => {
    const d = duzen();
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    const kayit = JSON.parse((await d.kv.get("a1:bddk"))!) as Kayit;
    boz(kayit);
    await d.kv.put("a1:bddk", JSON.stringify(kayit));
    const basliklar = () => d.gomulen.filter((m) => m.startsWith("title:")).length;
    const once = basliklar();
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    expect(basliklar()).toBeGreaterThan(once);
    const z = await d.ara({ sorgu: SORGU });
    expect(kimlikler(z)[0]).toBe("bddk:d7");
    expect(notlar(z)).toContain("anlamca en yakın");
  });
});

describe("sorgunun gömülmesine tanınan süre", () => {
  test.each([
    ["5 sn süren gömme anlamı katar", 5_000, 30_000, false],
    ["8 sn'yi aşan katmaz", 9_000, 30_000, true],
    ["kalan süreyi aşan katmaz", 5_000, 3_000, true],
  ])("%s", async (_ad, gomme, kalan, duser) => {
    const d = duzen();
    await d.ara({ sorgu: SORGU });
    await d.bekle();
    // Ölçekli saat: her sanal saniye 20 ms.
    d.baglam.saat!.bekle = (ms) => new Promise<void>((bitti) => void setTimeout(bitti, ms / 50));
    (d.baglam as unknown as { arsiv: unknown }).arsiv = { embed: async (m: string[]) => new Promise((bitti) => setTimeout(() => bitti(m.map(vektor)), gomme / 50)) };
    const sonuc = await baslikAnlami(d.baglam as never, ["Örnek Derecelendirme Kuruluşları Yönetmeliği"], "rating", kalan);
    expect(sonuc === "calismadi").toBe(duser);
  });
});
