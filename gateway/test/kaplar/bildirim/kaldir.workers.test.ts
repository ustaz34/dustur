// `kaldir`: projenin bütün izleriyle silinmesi (tasarım 2026-12-27 etkileşimli bağlama §5). Gerçek `Defter`, gerçek SQLite deposu; kapı, programın alıcısı, GitHub'ın imza anahtarı ve alarm sahtedir. Ağa çıkılmaz,
// metinler uydurmadır.
//
// Tablo listesi elle yazılmaz, depodan okunur: yeni bir tablo ya projenindir (`proje` ya da `uc` sütunu) ya da `ORTAK`tadır; ikisi de değilse sınama düşer.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { Defter } from "../../../kaplar/bildirim/src/defter";
import type { SunucuAboneligi } from "../../../kaplar/bildirim/src/esles";
import { httpIsle } from "../../../kaplar/bildirim/src/http";
import { GITHUB_KOKENI } from "../../../kaplar/bildirim/src/oidc";
import { ALARM_AZAMI_MS, PROJE_AZAMI } from "../../../kaplar/bildirim/src/projeler";
import { SINAMA_TAVANI } from "../../../kaplar/bildirim/src/teslimat";
import { type DefterYuzu, RED, type RpcIslemi, type RpcIslemleri, type Yanit } from "../../../kaplar/bildirim/src/yuz";
import type { GazeteKalemi } from "../../../src/gazete/tipler";

const KOKEN = "https://bildirim.ornek.example";
const KVKK = "tr://kanun/6698";
const YONETMELIK = "tr://yonetmelik/12345";
const MAGAZA_ADRESI = "https://magaza.example.com/kanca";
const FABRIKA_ADRESI = "https://fabrika.example.com/kanca";
const D9 = "2026-12-09";
const D10 = "2026-12-10";
/** İstanbul saatiyle bir an. */
const an = (gun: string, saat = "13:10") => Date.parse(`${gun}T${saat}:00+03:00`);

const KANUN = "7601 Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun";
const KANUN_METNI =
  "MADDE 1 – 24/3/2016 tarihli ve 6698 sayılı Kişisel Verilerin Korunması Kanununun 9 uncu maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) Örnek kayıt, örnek şartla aktarılır.”\nMADDE 2 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
/** Gövdesi resim olan karar: konusuyla olası eşleşir, akşamı bekler. */
const RESIM = "Sentetik Elektronik Ticaret Desteklerine İlişkin Karar (Karar Sayısı: 11001)";

const abonelik = (proje: string, ek: Partial<SunucuAboneligi> = {}): SunucuAboneligi => ({ surum: 1, proje, takip: [{ adres: `${KVKK}/m9` }], konular: ["elektronik ticaret"], kurullar: [], ...ek });

/** Bütün projelere ortak tablolar: silmede dokunulmaz. */
const ORTAK = /^(?:okuma_\w+|dizin_\w+|defter_imlec|teslimat_anahtar|teslimat_hata)$/;

type Dokum = Record<string, string[]>;
type Dis = "fihrist" | "kalem" | "madde" | "ad" | "islendiMi" | "imza" | "sinama" | "haber";
type Ortam = {
  d: Defter;
  sql: SqlStorage;
  alarm: { an: number | null };
  /** Gazete günleri: başlık → metin (null: resim). */
  gazete: Map<string, [string, string | null][]>;
  /** Her dış çağrıda, yanıttan önce çalışır; söz dönerse yanıt onu bekler. */
  dis: (tur: Dis, url?: string) => unknown;
  /** Programlara giden istekler, sınama dahil. */
  istekler: { url: string; type: string; id: string }[];
  /** Programın yanıt kodu. */
  kod: number;
  cagir: <K extends RpcIslemi>(islem: K, girdi: RpcIslemleri[K]["girdi"]) => Promise<Yanit<RpcIslemleri[K]["veri"]>>;
  veri: <K extends RpcIslemi>(islem: K, girdi: RpcIslemleri[K]["girdi"]) => Promise<RpcIslemleri[K]["veri"]>;
  kos: (gun: string, saat?: string) => Promise<void>;
  /** Zamanı gelmiş alarmı çalar; kaç kez çaldığını döner. */
  cal: () => Promise<number>;
  tablolar: () => string[];
  dokum: () => Dokum;
  no: (ad?: string) => string;
  ucu: (ad?: string) => string;
};

const asilImza = crypto.subtle.sign.bind(crypto.subtle);
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.useFakeTimers({ toFake: ["Date"], now: an(D9) });
  for (const y of ["log", "error"] as const) vi.spyOn(console, y).mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let depoNo = 0;
function icinde(is: (o: Ortam) => Promise<void>): Promise<void> {
  return runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(`kaldir-${depoNo++}`)), async (_nesne, ctx) => {
    const { sql } = ctx.storage;
    const tabloAdlari = () => sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite~_%' ESCAPE '~' AND name NOT LIKE '~_cf%' ESCAPE '~' ORDER BY name").toArray().map((t) => t.name);
    const yabanci = new Set(tabloAdlari()); // ödünç alınan nesnenin kendi tabloları
    // Ödünç alınan nesnenin alarm işleyicisi yoktur.
    const alarm: Ortam["alarm"] = { an: null };
    Object.defineProperty(ctx.storage, "getAlarm", { value: async () => alarm.an, configurable: true });
    Object.defineProperty(ctx.storage, "setAlarm", { value: async (ms: number) => void (alarm.an = ms), configurable: true });

    const gazete: Ortam["gazete"] = new Map([[D9, []]]);
    const uclar = new Map<string, string>();
    const o = { alarm, sql, gazete, dis: () => undefined, istekler: [], kod: 200 } as unknown as Ortam;
    const KAPI = {
      fihrist: async ({ gun, mukerrer }: { gun: string; mukerrer?: number }) => {
        await o.dis("fihrist");
        const satirlar = mukerrer === undefined ? gazete.get(gun) : undefined;
        if (satirlar === undefined) return { tamam: false, sebep: "bulunamadi" };
        const kalemler = satirlar.map(([baslik], i): GazeteKalemi => ({ gun, mukerrer: null, sira: i + 1, baslik, resmi_link: `https://ornek.invalid/${gun}-${i + 1}.htm`, kaynak_kalemi: { no: i + 1 } }));
        return { tamam: true, veri: { kalemler, mukerrerler: [], sayi: String(33_000 + Number(gun.slice(8))), okunamayan_satir: 0 } };
      },
      kalem: async ({ gun, sira }: GazeteKalemi) => (await o.dis("kalem"), { tamam: true, veri: { metin: gazete.get(gun)![sira - 1]![1], tam: true } }),
      madde: async () => (await o.dis("madde"), { tamam: true, veri: { metin: "Eski metin.", metin_gunu: "2026-12-01", son_degisiklik: "2024-03-12" } }),
      ad: async () => (await o.dis("ad"), { tamam: true, veri: { ad: "Sentetik Satış Yönetmeliği" } }),
      islendiMi: async () => (await o.dis("islendiMi"), { tamam: true, veri: { islendi: false, metin_gunu: null } }),
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (adres, istek) => {
      const url = String(adres);
      const m = JSON.parse(String(istek!.body)) as { type: string; data: { deger?: string } };
      o.istekler.push({ url, type: m.type, id: new Headers(istek!.headers).get("webhook-id")! });
      const sinama = m.type === "takip.sinama";
      await o.dis(sinama ? "sinama" : "haber", url);
      if (o.kod !== 200) return new Response("", { status: o.kod });
      const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uclar.get(url)}.${m.data.deger}`));
      return sinama ? Response.json({ dogrulama: btoa(String.fromCharCode(...new Uint8Array(ozet))) }) : new Response("tamam");
    });
    vi.spyOn(crypto.subtle, "sign").mockImplementation((async (...a: Parameters<SubtleCrypto["sign"]>) => (await o.dis("imza"), asilImza(...a))) as SubtleCrypto["sign"]);

    o.d = new Defter(ctx, { KENDI_KOKENI: KOKEN, KAPI_KOKENI: "https://kapi.ornek.example", KAPI } as never);
    o.cagir = async (islem, girdi) => {
      const y = (await o.d.cagir(islem, girdi)) as Yanit<never>;
      if (islem === "adres_ekle" && y.tamam) uclar.set((girdi as { url: string }).url, (y.veri as { uc: string }).uc);
      return y;
    };
    o.veri = async (islem, girdi) => {
      const y = await o.cagir(islem, girdi);
      if (!y.tamam) throw new Error(`${islem}: ${y.neden}`);
      return y.veri;
    };
    o.cal = async () => {
      let n = 0;
      for (; alarm.an !== null && alarm.an <= Date.now(); n++) {
        if (n === 50) throw new Error("alarm boş yere dönüyor");
        await o.d.alarm();
      }
      return n;
    };
    o.kos = async (gun, saat) => {
      vi.setSystemTime(an(gun, saat));
      await o.d.kos(new Date());
      await o.cal();
    };
    o.tablolar = () => tabloAdlari().filter((t) => !yabanci.has(t));
    o.dokum = () => Object.fromEntries(o.tablolar().map((t) => [t, sql.exec(`SELECT * FROM ${t}`).toArray().map((s) => JSON.stringify(s)).sort()]));
    o.no = (ad = "magaza") => sql.exec<{ no: string }>("SELECT no FROM proje WHERE ad = ?", ad).one().no;
    o.ucu = (ad = "magaza") => sql.exec<{ uc: string }>("SELECT uc FROM teslimat_uc WHERE proje = ?", o.no(ad)).toArray()[0]!.uc;
    await is(o);
  });
}

/** İki proje, ikisinin de programı var; mağazanın GitHub deposu da. Adresler doğrulanmıştır. */
async function kur(o: Ortam): Promise<void> {
  await o.kos(D9);
  for (const [ad, url] of [["magaza", MAGAZA_ADRESI], ["fabrika", FABRIKA_ADRESI]] as const) {
    await o.veri("esitle", { abonelik: abonelik(ad) });
    await o.veri("adres_ekle", { proje: ad, url });
  }
  await o.cal();
  await o.veri("depo_ekle", { proje: "magaza", depo_no: "7", dal: "main" });
  o.gazete.set(D10, [[KANUN, KANUN_METNI], [RESIM, null]]);
}

/** `kimlikler`den biri geçen satırların tabloları. */
const izler = (d: Dokum, kimlikler: readonly string[]): string[] => Object.entries(d).filter(([, s]) => s.some((x) => kimlikler.some((k) => x.includes(k)))).map(([t]) => t);
const izsiz = (d: Dokum, kimlikler: readonly string[]): Dokum => Object.fromEntries(Object.entries(d).map(([t, s]) => [t, s.filter((x) => !kimlikler.some((k) => x.includes(k)))]));

/** Akışın dokunmadığı proje tablolarına da birer satır yazar: her projenin her tablosunda satırı olur. */
function doldur(o: Ortam): string[] {
  const projeninkiler = o.tablolar().filter((t) => !ORTAK.test(t));
  let n = 1_000_000;
  for (const ad of ["magaza", "fabrika"]) {
    const [no, uc] = [o.no(ad), o.ucu(ad)];
    for (const tablo of projeninkiler) {
      if (izler(o.dokum(), [no, uc]).includes(tablo)) continue;
      const sutunlar = o.sql.exec<{ name: string; type: string }>(`PRAGMA table_info(${tablo})`).toArray();
      if (!sutunlar.some((s) => s.name === "proje" || s.name === "uc")) throw new Error(`${tablo}: tablo projenin mi ortak mı belli değil; ortaksa ORTAK'a yazın, projeninse kaldir silmeli`);
      const degerler = sutunlar.map((s) => (s.name === "proje" ? no : s.name === "uc" ? uc : s.type === "TEXT" ? `x${++n}` : ++n));
      o.sql.exec(`INSERT INTO ${tablo} (${sutunlar.map((s) => s.name).join()}) VALUES (${sutunlar.map(() => "?").join()})`, ...degerler);
    }
  }
  return projeninkiler;
}

const HATA_IZI = /dustu|islenemedi|ic_hata|dizinlenemedi|yazilamadi/;

describe("silme", () => {
  test("projenin satırı bulunan her tablo boşalır; öbür projenin ve ortak tabloların hiçbir satırı değişmez", () =>
    icinde(async (o) => {
      await kur(o);
      await o.kos(D10);
      const projeninkiler = doldur(o);
      const [kimlikler, obur] = [[o.no(), o.ucu()], [o.no("fabrika"), o.ucu("fabrika")]];
      const once = o.dokum();
      expect(izler(once, kimlikler)).toEqual(projeninkiler);
      expect(izler(once, obur)).toEqual(projeninkiler);
      expect([once.okuma_olay!.length, once.dizin_degisen!.length, once.teslimat_anahtar!.length].every((n) => n > 0)).toBe(true);

      expect(await o.cagir("kaldir", { proje: "magaza" })).toMatchObject({ tamam: true });
      expect(izler(o.dokum(), kimlikler)).toEqual([]);
      expect(o.dokum()).toEqual(izsiz(once, kimlikler));
    }));

  test("silme bölünmez: hangi tabloda düşerse düşsün hiçbir satır eksilmez, sonra yinelenince silinir", () =>
    icinde(async (o) => {
      await kur(o);
      await o.kos(D10);
      const projeninkiler = doldur(o);
      const kimlikler = [o.no(), o.ucu()];
      const once = o.dokum();
      for (const tablo of projeninkiler) {
        o.sql.exec(`CREATE TRIGGER engel BEFORE DELETE ON ${tablo} BEGIN SELECT RAISE(ABORT, 'depo düştü'); END`);
        expect([tablo, await o.cagir("kaldir", { proje: "magaza" })]).toEqual([tablo, { tamam: false, neden: "ic_hata" }]);
        expect(o.dokum()).toEqual(once);
        o.sql.exec("DROP TRIGGER engel");
      }
      expect(gunluk.join("\n")).not.toContain("depo düştü");
      expect(await o.cagir("kaldir", { proje: "magaza" })).toMatchObject({ tamam: true });
      expect(izler(o.dokum(), kimlikler)).toEqual([]);
    }));

  test("yanıt neyin silindiğini söyler; bilinmeyen ve silinmiş ad «proje yok» alır", () =>
    icinde(async (o) => {
      await kur(o);
      await o.veri("adres_ekle", { proje: "magaza", url: "https://ikinci.example.com/kanca" });
      await o.kos(D10);
      await o.veri("dene", { proje: "magaza" });
      const { n } = o.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM haber WHERE proje = ?", o.no()).one();
      expect(n).toBeGreaterThan(1);
      expect(await o.cagir("kaldir", { proje: "yok" })).toEqual({ tamam: false, neden: RED.proje_yok });
      expect(await o.cagir("kaldir", { proje: " magaza " })).toEqual({ tamam: true, veri: { silinen_haber: n, silinen_uc: 2, depo_no: "7" } });
      expect(await o.cagir("kaldir", { proje: "magaza" })).toEqual({ tamam: false, neden: RED.proje_yok });
      expect((await o.veri("durum", {})).projeler.map((p) => p.proje)).toEqual(["fabrika"]);
      await o.veri("esitle", { abonelik: abonelik("bos", { takip: [{ adres: "tr://kanun/5651" }], konular: [] }) });
      expect(await o.cagir("kaldir", { proje: "bos" })).toEqual({ tamam: true, veri: { silinen_haber: 0, silinen_uc: 0, depo_no: null } });
      for (const girdi of [{}, { proje: "" }, { proje: "fabrika", fazla: 1 }]) expect(await o.d.cagir("kaldir", girdi)).toMatchObject({ tamam: false, neden: RED.girdi });
      expect(gunluk.join("\n")).not.toMatch(/magaza|example\.com/);
    }));

  test("sınır doluyken silinen projenin yeri boşalır", () =>
    icinde(async (o) => {
      for (let i = 0; i < PROJE_AZAMI; i++) await o.veri("depo_ekle", { proje: `p${i}`, depo_no: String(100 + i), dal: "main" });
      expect(await o.cagir("esitle", { abonelik: abonelik("yeni") })).toEqual({ tamam: false, neden: RED.proje_dolu });
      await o.veri("kaldir", { proje: "p3" });
      expect(await o.cagir("esitle", { abonelik: abonelik("yeni") })).toMatchObject({ tamam: true });
      expect(await o.cagir("esitle", { abonelik: abonelik("p3") })).toEqual({ tamam: false, neden: RED.proje_dolu });
    }));

  test("silinen projenin deposu tanınmaz: HTTP'de 401; depo başka projeye bağlanabilir", () =>
    icinde(async (o) => {
      await kur(o);
      const cift = await generateKeyPair("RS256", { extractable: true });
      const anahtarlar = createLocalJWKSet({ keys: [{ ...(await exportJWK(cift.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });
      const sn = Math.floor(Date.now() / 1_000);
      const belge = await new SignJWT({ iss: GITHUB_KOKENI, aud: KOKEN, repository_id: "7", event_name: "schedule", ref: "refs/heads/main", iat: sn, nbf: sn, exp: sn + 300 }).setProtectedHeader({ alg: "RS256", kid: "k1" }).sign(cift.privateKey);
      const headers = { authorization: `Bearer ${belge}`, "content-type": "application/json" };
      const sor = async (defter: DefterYuzu = o.d) => {
        const istekler = [new Request(`${KOKEN}/v1/haberler`, { headers }), new Request(`${KOKEN}/v1/abonelik`, { headers, method: "PUT", body: JSON.stringify(abonelik("magaza")) })];
        const kodlar: number[] = [];
        for (const i of istekler) kodlar.push((await httpIsle(i, { defter, hedefKitle: KOKEN, anahtarlar, an: new Date() })).status);
        return kodlar;
      };
      expect(await sor()).toEqual([200, 200]);
      // Depo tanındıktan sonra, istek deftere dönmeden silinir.
      const depoProjesi = async (no: string) => {
        const p = await o.d.depoProjesi(no);
        await o.cagir("kaldir", { proje: "magaza" });
        return p;
      };
      expect((await sor({ depoProjesi, haberler: (no, sonra) => o.d.haberler(no, sonra), abonelikYaz: (no, a) => o.d.abonelikYaz(no, a), anahtarlar: () => o.d.anahtarlar(), cagir: (i, g) => o.d.cagir(i, g) }))[0]).toBe(401);
      expect(gunluk.filter((s) => HATA_IZI.test(s))).toEqual([]);
      expect(await sor()).toEqual([401, 401]);
      expect((await o.veri("durum", {})).projeler).toHaveLength(1); // 401 alan istek projeyi geri getirmez
      expect(await o.cagir("depo_ekle", { proje: "fabrika", depo_no: "7", dal: "main" })).toMatchObject({ tamam: true });
    }));
});

describe("süren iş silinen projeyi geri getirmez", () => {
  test("okumanın, eşlemenin, teslimatın ve eşitlemenin dışarıyı beklediği her anda: yetim satır, yeni mesaj, hata yok", async () => {
    const genis = (ad: string) => abonelik(ad, { takip: [{ adres: `${KVKK}/m9` }, { adres: KVKK }, { adres: YONETMELIK }] });
    const turler = new Set<string>();
    /** @param sirasi silmenin denk geldiği dış çağrı; 0: silme yok. @returns o çağrıya gelindi mi. */
    const dene = async (sirasi: number): Promise<{ geldi: boolean; fabrika: string[] }> => {
      let geldi = false;
      let fabrika: string[] = [];
      await icinde(async (o) => {
        await o.kos(D9);
        for (const [ad, url] of [["magaza", MAGAZA_ADRESI], ["fabrika", FABRIKA_ADRESI]] as const) {
          await o.veri("esitle", { abonelik: abonelik(ad) });
          await o.veri("adres_ekle", { proje: ad, url }); // sınaması aşağıda, sayım sürerken gider
        }
        o.gazete.set(D10, [[KANUN, KANUN_METNI], [RESIM, null]]);
        const [kimlikler, fabrikaNo] = [[o.no(), o.ucu()], o.no("fabrika")];
        let sayac = 0;
        let silme: Promise<unknown> | undefined;
        let sonrasi = 0;
        o.dis = (tur) => {
          if (++sayac !== sirasi) return;
          geldi = true;
          turler.add(tur);
          silme = o.cagir("kaldir", { proje: "magaza" });
          // Yolda olan istek geri çağrılamaz; bundan sonra o adrese istek çıkmaz.
          sonrasi = o.istekler.length;
          expect(izler(o.dokum(), kimlikler), `${tur} ${sirasi}`).toEqual([]);
        };
        await o.cal();
        await o.kos(D10);
        for (const ad of ["magaza", "fabrika"]) {
          const once = silme;
          const y = await o.cagir("esitle", { abonelik: genis(ad) });
          // Eşitleme sürerken silinen proje «proje yok» alır; daha önce silinmiş ad yeniden kurulur.
          expect(y, `${ad} ${sirasi}`).toEqual(ad === "magaza" && silme !== once ? { tamam: false, neden: RED.proje_yok } : expect.objectContaining({ tamam: true }));
        }
        await o.kos(D10, "23:10");
        o.dis = () => undefined;
        await o.kos("2026-12-11", "07:10");

        if (geldi) {
          expect(await silme, String(sirasi)).toMatchObject({ tamam: true });
          expect(izler(o.dokum(), kimlikler), String(sirasi)).toEqual([]);
          expect(o.istekler.slice(sonrasi).filter((i) => i.url === MAGAZA_ADRESI), String(sirasi)).toEqual([]);
        }
        expect(gunluk.filter((s) => HATA_IZI.test(s)), String(sirasi)).toEqual([]);
        fabrika = o.istekler.filter((i) => i.url === FABRIKA_ADRESI && i.type === "mevzuat.haber").map((i) => i.id.replaceAll(fabrikaNo, "F")).sort();
      });
      return { geldi, fabrika };
    };

    const { fabrika } = await dene(0);
    expect(fabrika).toHaveLength(3); // kesin haber, geniş listenin haberi, akşamın olasısı
    let n = 1;
    for (; ; n++) {
      const y = await dene(n);
      expect(y.fabrika, String(n)).toEqual(fabrika); // öbür projenin haberi eksilmez
      if (!y.geldi) break;
    }
    expect([...turler].sort()).toEqual(["ad", "fihrist", "haber", "imza", "islendiMi", "kalem", "madde", "sinama"]);
    expect(n).toBeGreaterThan(20);
  });

  test.each(["olay", "eşitleme", "işlenme"] as const)("arşiv metni beklenirken silinen projeye %s yazımı hiçbir satır bırakmaz, haber kurulamasa da", (yol) =>
    icinde(async (o) => {
      await kur(o);
      await o.kos(D10);
      const kimlikler = [o.no(), o.ucu()];
      const id = `rg:${D10}/0/1`;
      if (yol === "işlenme") o.sql.exec("INSERT INTO okuma_islenme (olay_id, gun, adres, hal, metin_gunu) VALUES (?, ?, ?, 'eski', ?)", id, D10, KVKK, D10);
      else {
        // Noktalı kimlik haber olamaz: olay haftalık listeye yazılır, haberin kendi denetimleri devreye girmez.
        const { json } = o.sql.exec<{ json: string }>("SELECT json FROM okuma_olay WHERE id = ?", id).one();
        o.sql.exec("DELETE FROM okuma_olay");
        o.sql.exec("INSERT INTO okuma_olay (id, gun, metinli, json) VALUES ('rg.bozuk', ?, 1, ?)", D10, JSON.stringify({ ...(JSON.parse(json) as object), id: "rg.bozuk" }));
      }
      if (yol === "eşitleme") await o.d.alarm(); // olay eski listeyle işlendi; yeni satır için yeniden taranacak
      let silme: Promise<unknown> | undefined;
      o.dis = (tur) => void (tur === "madde" && (silme ??= o.cagir("kaldir", { proje: "magaza" })));
      if (yol === "eşitleme") expect(await o.d.abonelikYaz(o.no(), abonelik("magaza", { takip: [{ adres: KVKK }] }))).toEqual({ tamam: false, neden: RED.proje_yok });
      else await o.d.alarm();
      expect(await silme).toMatchObject({ tamam: true });
      expect(izler(o.dokum(), kimlikler)).toEqual([]);
    }));

  test("silme sırayı beklemez; sırasını bekleyen eşitleme silinen projeyi yeniden kurmaz, sonra gelen istek yeni projeyi kurar", () =>
    icinde(async (o) => {
      await kur(o);
      await o.kos(D10);
      const eski = o.no();
      let birak = () => {};
      o.dis = (tur) => (tur === "ad" ? new Promise<void>((coz) => (birak = coz)) : undefined);
      const fabrika = o.cagir("esitle", { abonelik: abonelik("fabrika", { takip: [{ adres: YONETMELIK }] }) });
      const bekleyen = o.cagir("esitle", { abonelik: abonelik("magaza") }); // fabrikanın kapıyı bekleyen işinin arkasında
      expect(await o.cagir("kaldir", { proje: "magaza" })).toMatchObject({ tamam: true });
      const sonra = o.cagir("depo_ekle", { proje: "magaza", depo_no: "8", dal: "main" });
      birak();
      expect(await bekleyen).toEqual({ tamam: false, neden: RED.proje_yok });
      expect([await fabrika, await sonra]).toMatchObject([{ tamam: true }, { tamam: true }]);
      expect(await o.d.depoProjesi("8")).toEqual({ projeNo: o.no(), dal: "main" });
      expect(o.no()).not.toBe(eski);
    }));

  test("adres eklenirken silinen proje: adres kalmaz, yanıt «proje yok» der", () =>
    icinde(async (o) => {
      await o.veri("esitle", { abonelik: abonelik("magaza") });
      const ekleme = o.cagir("adres_ekle", { proje: "magaza", url: MAGAZA_ADRESI }); // ilk anahtar çifti üretiliyor
      expect(await o.cagir("kaldir", { proje: "magaza" })).toEqual({ tamam: true, veri: { silinen_haber: 0, silinen_uc: 1, depo_no: null } });
      expect(await ekleme).toEqual({ tamam: false, neden: RED.proje_yok });
      await o.cal();
      expect([o.istekler, o.dokum().teslimat_uc, o.dokum().teslimat_is]).toEqual([[], [], []]);
    }));
});

describe("silmeden sonra", () => {
  test("aynı adla kurulan proje temizdir: eski ucu, deposu, imleci yoktur; son 30 günün haberi yeni kimlikle yeniden kurulur", () =>
    icinde(async (o) => {
      await kur(o);
      await o.kos(D10);
      await o.kos(D10, "23:10");
      const [eskiNo, eskiUc] = [o.no(), o.ucu()];
      const ilk = await o.veri("yeni", { proje: "magaza" });
      expect(ilk.haberler.map((h) => h.haber.asama)).toEqual(["yayimlandi", "olasilar"]);
      expect((await o.veri("yeni", { proje: "magaza", okundu: ilk.son })).haberler).toEqual([]);
      const githubSonu = (await o.d.haberler(eskiNo, 0))!.son;
      await o.veri("kaldir", { proje: "magaza" });

      vi.setSystemTime(an("2026-12-11", "10:00"));
      expect(await o.cagir("esitle", { abonelik: abonelik("magaza") })).toMatchObject({ tamam: true, veri: { eklenen: [`${KVKK}/m9`, "konu: elektronik ticaret"], cikan: [] } });
      expect(o.no()).not.toBe(eskiNo);
      const y = await o.veri("yeni", { proje: "magaza" });
      expect(y.haberler.map((h) => [h.haber.asama, h.haber.abonelikten_once, h.haber.olaylar.map((x) => x.olay.id)])).toEqual([
        ["yayimlandi", true, [`rg:${D10}/0/1`]],
        ["olasilar", true, [`rg:${D10}/0/2`]],
      ]);
      expect(y.durum).toMatchObject({ github: null, teslimat: { uclar: [], bugun_yollanan: 0, bugun_sinama: 0 }, abonelik: { kaynak: "mcp" } });
      expect(await o.d.depoProjesi("7")).toBeNull();

      // Aynı depo ve adres yeniden bağlanır: depodaki eski imleç yeni haberi gizlemez, program geçmişi yeni uçla alır.
      await o.veri("depo_ekle", { proje: "magaza", depo_no: "7", dal: "main" });
      expect((await o.d.haberler(o.no(), githubSonu))!.haberler).toHaveLength(2);
      o.istekler.length = 0;
      expect((await o.veri("adres_ekle", { proje: "magaza", url: MAGAZA_ADRESI })).uc).not.toBe(eskiUc);
      await o.cal();
      expect(o.istekler.filter((i) => i.url === MAGAZA_ADRESI && i.type === "mevzuat.haber").map((i) => i.id)).toEqual(y.haberler.map((h) => h.haber.id));
      expect(izler(o.dokum(), [eskiNo, eskiUc])).toEqual([]);
    }));

  test("kaldırıp yeniden kurmak günlük sınama tavanını sıfırlamaz, başka adla da; ertesi gün pay geri gelir", () =>
    icinde(async (o) => {
      const sinamalar = () => o.istekler.filter((i) => i.type === "takip.sinama").length;
      const sinamaDurumu = async (proje: string) => {
        const { bugun_sinama, sinama_tavani_doldu } = (await o.veri("durum", { proje })).projeler[0]!.teslimat;
        return [bugun_sinama, sinama_tavani_doldu];
      };
      const ekle = async (proje: string, url = MAGAZA_ADRESI) => {
        await o.veri("depo_ekle", { proje, depo_no: proje === "duran" ? "9" : "7", dal: "main" });
        const y = await o.cagir("adres_ekle", { proje, url });
        await o.cal();
        return y;
      };
      o.kod = 500; // hiçbir adres doğrulanmaz
      await ekle("duran", FABRIKA_ADRESI);
      await ekle("magaza");
      // Silme yokken her proje yalnız kendi isteğini sayar.
      expect([await sinamaDurumu("duran"), await sinamaDurumu("magaza")]).toEqual([[1, false], [1, false]]);
      await o.veri("kaldir", { proje: "magaza" });
      expect(await sinamaDurumu("duran")).toEqual([2, false]);

      let ret: Yanit<unknown> | undefined;
      for (let i = 0; i < 2 * SINAMA_TAVANI && ret === undefined; i++) {
        const proje = i % 2 === 0 ? "magaza" : `ad${i}`;
        const y = await ekle(proje);
        if (!y.tamam) ret = y;
        await o.veri("kaldir", { proje });
      }
      expect(ret).toEqual({ tamam: false, neden: RED.girdi, hatalar: [{ satir: "url", neden: "bugünün sınama payı doldu (silinen projelerin istekleri de sayılır); yeni adres yarın eklenir" }] });
      expect(sinamalar()).toBe(SINAMA_TAVANI + 1); // biri duran projenin kendi isteği
      // Tavan, önceden eklenmiş adresin yeniden denemesini de tutar.
      expect(await sinamaDurumu("duran")).toEqual([SINAMA_TAVANI + 1, true]);
      vi.setSystemTime(Date.now() + 60_000);
      await o.cal();
      expect(sinamalar()).toBe(SINAMA_TAVANI + 1);

      vi.setSystemTime(an(D10, "00:05"));
      await o.cal();
      expect(sinamalar()).toBe(SINAMA_TAVANI + 2); // duran projenin ertelenen denemesi
      expect(await ekle("magaza")).toMatchObject({ tamam: true });
      expect([await sinamaDurumu("duran"), await sinamaDurumu("magaza")]).toEqual([[1, false], [1, false]]);
      expect(o.sql.exec("SELECT DISTINCT gun FROM teslimat_gun").toArray()).toEqual([{ gun: D10 }]);
    }));

  test("alarm: son iş silinen projeninse boş yere dönmez; başka projenin işi varsa kurulu kalır", () =>
    icinde(async (o) => {
      await kur(o);
      o.kod = 500;
      await o.kos(D10);
      const bekleyen = o.alarm.an!;
      expect(bekleyen).toBeLessThan(Date.now() + 60_000);
      await o.veri("kaldir", { proje: "magaza" });
      expect(o.alarm.an).toBe(bekleyen); // fabrikanın yeniden denemesi
      o.kod = 200;
      o.istekler.length = 0;
      vi.setSystemTime(bekleyen + 1_000);
      await o.cal();
      expect([...new Set(o.istekler.map((i) => i.url))]).toEqual([FABRIKA_ADRESI]);

      o.kod = 500;
      await o.veri("dene", { proje: "fabrika" });
      await o.cal();
      o.istekler.length = 0;
      await o.veri("kaldir", { proje: "fabrika" });
      vi.setSystemTime(o.alarm.an! + 1_000);
      expect(await o.cal()).toBe(1);
      expect([o.alarm.an, o.istekler]).toEqual([Date.now() + ALARM_AZAMI_MS, []]);
    }));
});
