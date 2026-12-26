// Ham depo (HAM R2) yazımlarının `r2_bayt` STOK sayacına girmesi (son inceleme R1 M-3) — Workers çalışma zamanında (Miniflare), tamamen yerel: HAM (R2) ve ARSIV_SICAK (D1) yerel benzetimdir.
//
// Kural: yalnız GERÇEKTEN yazılan bayt sayılır (içerik adresli tekrar yazmada çift sayım yok); yazmadan ÖNCE ayrılır, `put` düşerse (yazım yapılmadığı yoklanırsa) iade edilir; tavan doluysa
// hiçbir şey yazılmaz. Veri sorunları (null) sayaca dokunmaz.

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { KALICI_DONEM_BASI } from "../src/arsiv/kota";
import { R2_BAYT_TAVANI } from "../src/arsiv/tipler";
import type { Env } from "../src/env";
import { hamYaz } from "../src/ham-depo";
import { Belge } from "../src/tipler";

// --- yardımcılar ----------------------------------------------------------------------------------

function base64(bayt: Uint8Array): string {
  let ikili = "";
  for (const b of bayt) ikili += String.fromCharCode(b);
  return btoa(ikili);
}

async function shaHex(bayt: Uint8Array): Promise<string> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", bayt as BufferSource));
  return [...ozet].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function belgeYap(icerik: string): Promise<{ belge: Belge; bayt: number }> {
  const bayt = new TextEncoder().encode(icerik);
  const belge = Belge.parse({ kunye: null, mime: "text/html", metin: "Sentetik.", ham_sha256: await shaHex(bayt), ham_b64: base64(bayt) });
  return { belge, bayt: bayt.length };
}

const DB = env.ARSIV_SICAK;

async function r2Bayt(): Promise<number | null> {
  return (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").first<{ kullanilan: number }>())?.kullanilan ?? null;
}

async function sayaciKur(deger: number): Promise<void> {
  await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', ?1, ?2)").bind(KALICI_DONEM_BASI, deger).run();
}

async function kovaBosalt(): Promise<void> {
  let imlec: string | undefined;
  do {
    const liste = await env.HAM.list({ cursor: imlec });
    await Promise.all(liste.objects.map((o) => env.HAM.delete(o.key)));
    imlec = liste.truncated ? liste.cursor : undefined;
  } while (imlec !== undefined);
}

type Ortam = Pick<Env, "HAM" | "ARSIV_SICAK">;
type KovaDavranisi = {
  /** `put` çağrı sayısı. */
  put: number;
  head: number;
  /** Verilirse `put` bu hatayla düşer (`yazarak: true` ise nesne ÖNCE gerçekten yazılır: yanıt kaybı benzetimi). */
  putHatasi?: { hata: Error; yazarak: boolean };
  /** `n`. `head` çağrısından itibaren (1 tabanlı) `head` bu hatayla düşer. */
  headHatasiBaslangic?: number;
  /** Verilirse her `head` bu sayıda çağrı toplanana dek bekler (eşzamanlı yazıcıların `head`i birlikte `null` görmesi için). */
  headEsigi?: { gerekli: number; bekleyen: Array<() => void> };
};

/** Gerçek HAM bağlamasını sarar; ARSIV_SICAK gerçektir. */
function ortam(d: KovaDavranisi): Ortam {
  const HAM = new Proxy(env.HAM, {
    get(hedef, ad) {
      if (ad === "put") {
        return async (...args: Parameters<R2Bucket["put"]>) => {
          d.put++;
          if (d.putHatasi !== undefined) {
            if (d.putHatasi.yazarak) await hedef.put(...args);
            throw d.putHatasi.hata;
          }
          return hedef.put(...args);
        };
      }
      if (ad === "head") {
        return async (...args: Parameters<R2Bucket["head"]>) => {
          d.head++;
          if (d.headHatasiBaslangic !== undefined && d.head >= d.headHatasiBaslangic) throw new Error("R2 head düştü");
          const e = d.headEsigi;
          const sonuc = await hedef.head(...args);
          if (e !== undefined) {
            await new Promise<void>((coz) => {
              e.bekleyen.push(coz);
              if (e.bekleyen.length >= e.gerekli) for (const c of e.bekleyen.splice(0)) c();
            });
          }
          return sonuc;
        };
      }
      const deger = Reflect.get(hedef, ad) as unknown;
      return typeof deger === "function" ? deger.bind(hedef) : deger;
    },
  });
  return { HAM, ARSIV_SICAK: DB };
}

const yeniDavranis = (): KovaDavranisi => ({ put: 0, head: 0 });

beforeEach(async () => {
  await kovaBosalt();
  await DB.prepare("DELETE FROM kota").run();
});

// --- testler --------------------------------------------------------------------------------------

describe("hamYaz: r2_bayt sayacı (R1 M-3)", () => {
  test("gercekten_yazilan_bayt_r2_bayt_sayacina_girer_sonuc_yazildi_ve_bayt_bildirir", async () => {
    const { belge, bayt } = await belgeYap("<p>Sentetik karar metni: çğıöşü</p>");
    expect(await r2Bayt()).toBeNull();
    const s = await hamYaz(ortam(yeniDavranis()), "bedesten", "bedesten:1", belge);
    expect(s).toEqual({ anahtar: `ham/bedesten/bedesten%3A1/${belge.ham_sha256}`, yazildi: true, bayt });
    expect(await r2Bayt()).toBe(bayt); // çözülmüş (R2'deki) bayt boyutu: base64 uzunluğu değil
    expect((await env.HAM.head(s!.anahtar))?.size).toBe(bayt);
  });

  test("ayni_icerik_ikinci_kez_yazilmaz_ve_sayilmaz_cift_sayim_yok", async () => {
    const { belge, bayt } = await belgeYap("<p>Aynı içerik</p>");
    const d = yeniDavranis();
    const o = ortam(d);
    expect((await hamYaz(o, "aym", "aym:1", belge))?.yazildi).toBe(true);
    const ikinci = await hamYaz(o, "aym", "aym:1", belge);
    expect(ikinci).toMatchObject({ yazildi: false, bayt });
    expect(d.put).toBe(1); // ikinci çağrıda put yok
    expect(await r2Bayt()).toBe(bayt); // tek kez sayıldı
    // başka kimlik = başka anahtar: ayrıca sayılır
    expect((await hamYaz(o, "aym", "aym:2", belge))?.yazildi).toBe(true);
    expect(await r2Bayt()).toBe(2 * bayt);
  });

  test("esanli_iki_yazim_ayni_anahtara_yalniz_biri_yazar_sayac_tek_kez_artar", async () => {
    const { belge, bayt } = await belgeYap("<p>Eşzamanlı yazım</p>");
    const d = yeniDavranis();
    d.headEsigi = { gerekli: 2, bekleyen: [] }; // iki çağrı da `head`de nesneyi YOK görür, ikisi de ayırır ve put eder
    const o = ortam(d);
    const [a, b] = await Promise.all([hamYaz(o, "bedesten", "bedesten:9", belge), hamYaz(o, "bedesten", "bedesten:9", belge)]);
    expect(d.put).toBe(2); // ikisi de put denedi
    expect([a!.yazildi, b!.yazildi].sort()).toEqual([false, true]); // koşullu yazım: yalnız biri yazdı
    expect(a!.anahtar).toBe(b!.anahtar);
    expect(await r2Bayt()).toBe(bayt); // kaybeden ayırdığını geri verdi
    expect((await env.HAM.list()).objects).toHaveLength(1);
  });

  test("put_basarisiz_olursa_ayrilan_bayt_iade_edilir_ve_hata_yayilir", async () => {
    const { belge, bayt } = await belgeYap("<p>Yazılamayan</p>");
    const onceki = 777;
    await sayaciKur(onceki);
    const d = yeniDavranis();
    d.putHatasi = { hata: new Error("R2 put başarısız"), yazarak: false };
    await expect(hamYaz(ortam(d), "bedesten", "bedesten:3", belge)).rejects.toThrow("R2 put başarısız");
    expect(d.put).toBe(1);
    expect(await r2Bayt()).toBe(onceki); // ayrılan `bayt` geri verildi
    expect((await env.HAM.list()).objects).toEqual([]);
    // Altyapı düzelince aynı belge yazılır ve yalnız bir kez sayılır (başarısız deneme sayacı şişirmedi).
    const s = await hamYaz(ortam(yeniDavranis()), "bedesten", "bedesten:3", belge);
    expect(s?.yazildi).toBe(true);
    expect(await r2Bayt()).toBe(onceki + bayt);
  });

  test("put_hata_verir_ama_nesne_yazilmissa_yanit_kaybi_iade_edilmez_sayac_gercegin_altina_inmez", async () => {
    const { belge, bayt } = await belgeYap("<p>Yanıtı kaybolan yazım</p>");
    const d = yeniDavranis();
    d.putHatasi = { hata: new Error("yanıt kayboldu"), yazarak: true };
    await expect(hamYaz(ortam(d), "bedesten", "bedesten:4", belge)).rejects.toThrow("yanıt kayboldu");
    expect((await env.HAM.list()).objects).toHaveLength(1); // nesne gerçekten yazıldı
    expect(await r2Bayt()).toBe(bayt); // iade YOK
  });

  test("put_hatasindan_sonra_yoklama_da_dusen_belirsiz_durumda_iade_edilmez", async () => {
    const { belge, bayt } = await belgeYap("<p>Belirsiz</p>");
    const d = yeniDavranis();
    d.putHatasi = { hata: new Error("R2 put başarısız"), yazarak: false };
    d.headHatasiBaslangic = 2; // ilk head (yazmadan önce) çalışır; put sonrası yoklama düşer
    await expect(hamYaz(ortam(d), "bedesten", "bedesten:5", belge)).rejects.toThrow("R2 put başarısız"); // özgün hata yayılır, yoklama hatası değil
    expect(await r2Bayt()).toBe(bayt); // belirsizlikte iade edilmez
  });

  test("iade_dusse_bile_ozgun_put_hatasi_yayilir_ve_sabit_satir_yazilir", async () => {
    const { belge, bayt } = await belgeYap("<p>İade düşer</p>");
    const d = yeniDavranis();
    d.putHatasi = { hata: new Error("R2 put başarısız"), yazarak: false };
    const hatali: Ortam = {
      HAM: ortam(d).HAM,
      ARSIV_SICAK: new Proxy(DB, {
        get(hedef, ad) {
          if (ad === "prepare") {
            return (sql: string) => {
              if (/MAX\(0, kullanilan/.test(sql)) throw new Error("D1 iade düştü");
              return hedef.prepare(sql);
            };
          }
          const deger = Reflect.get(hedef, ad) as unknown;
          return typeof deger === "function" ? deger.bind(hedef) : deger;
        },
      }),
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(hamYaz(hatali, "bedesten", "bedesten:6", belge)).rejects.toThrow("R2 put başarısız");
      expect(spy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "ham_r2_iade_hatasi", bayt }));
    } finally {
      spy.mockRestore();
    }
    expect(await r2Bayt()).toBe(bayt); // iade düştü: sayaç yüksek kalır (güvenli yön)
  });

  test("r2_bayt_tavani_doluysa_hicbir_sey_yazilmaz_null_doner_sayac_degismez", async () => {
    const { belge, bayt } = await belgeYap("<p>Tavan dolu</p>");
    await sayaciKur(R2_BAYT_TAVANI - bayt + 1); // bir bayt eksik yer
    const d = yeniDavranis();
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      expect(await hamYaz(ortam(d), "bedesten", "bedesten:7", belge)).toBeNull();
      expect(spy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "ham_r2_kotasi_dolu", bayt }));
    } finally {
      spy.mockRestore();
    }
    expect(d.put).toBe(0);
    expect((await env.HAM.list()).objects).toEqual([]);
    expect(await r2Bayt()).toBe(R2_BAYT_TAVANI - bayt + 1);
    // Tam sığan yazım geçer (sınır ≤).
    await sayaciKur(R2_BAYT_TAVANI - bayt);
    expect((await hamYaz(ortam(yeniDavranis()), "bedesten", "bedesten:7", belge))?.yazildi).toBe(true);
    expect(await r2Bayt()).toBe(R2_BAYT_TAVANI);
  });

  test("tavan_dolu_olsa_bile_zaten_var_olan_nesne_icin_yazildi_false_doner_ayirma_yapilmaz", async () => {
    const { belge, bayt } = await belgeYap("<p>Önceden var</p>");
    expect((await hamYaz(ortam(yeniDavranis()), "bedesten", "bedesten:8", belge))?.yazildi).toBe(true);
    await sayaciKur(R2_BAYT_TAVANI); // artık hiç yer yok
    const s = await hamYaz(ortam(yeniDavranis()), "bedesten", "bedesten:8", belge);
    expect(s).toMatchObject({ yazildi: false, bayt }); // var olan nesne yazılmış sayılır: ayırma gerekmez
    expect(await r2Bayt()).toBe(R2_BAYT_TAVANI);
  });

  test("veri_sorunlari_null_doner_ve_sayaca_dokunmaz", async () => {
    const { belge } = await belgeYap("<p>Bozuk</p>");
    const o = ortam(yeniDavranis());
    expect(await hamYaz(o, "bedesten", "bedesten:1", { ...belge, ham_b64: null })).toBeNull();
    expect(await hamYaz(o, "bedesten", "bedesten:1", { ...belge, ham_sha256: "0".repeat(64) })).toBeNull();
    expect(await hamYaz(o, "", "bedesten:1", belge)).toBeNull();
    expect(await r2Bayt()).toBeNull(); // satır bile açılmadı
  });

  test("arsiv_d1i_olmayan_ortamda_yalniz_yazar_sayac_yoktur", async () => {
    const { belge } = await belgeYap("<p>Arşivsiz ortam</p>");
    const s = await hamYaz({ HAM: env.HAM }, "bedesten", "bedesten:1", belge);
    expect(s?.yazildi).toBe(true);
    expect(await r2Bayt()).toBeNull();
  });
});
