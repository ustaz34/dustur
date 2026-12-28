// Vektör kuyruğunun gün içinde doldurulması (`vektorKuyrugunuDoldur`, Tur 7 R) — Workers çalışma zamanında (Miniflare).
//
// D1 gerçek yerel sürümdür; gömme, Vectorize ve KUYRUK sahtedir. Sahte kuyruk ack edilmemiş iletileri sayar (`metrics().backlogCount`) ve onları gerçek tüketiciyle (`arsivKuyruguIsle`) işler:
// 4 teslimatta (`max_retries: 3`) başarısız kalan ileti kuyruktan düşer (DLQ).

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { DOLDURMA_BASARISIZ_AZAMI, DOLDURMA_KOTA_PAYI, DOLDURMA_SQL, GECE_HATALARI_ADI, GECE_SAYAC_AZAMI, arsivKuyruguIsle, geceYenidenKuyrukla, vektorKuyrugunuDoldur } from "../../src/arsiv/kuyruk";
import { donemBasi } from "../../src/arsiv/kota";
import { BELGE_PARCA_AZAMI } from "../../src/arsiv/parcala";
import { GOMME_PARCA_TAVANI_AYLIK, VEKTOR_TAVANI, type ArsivMesaji } from "../../src/arsiv/tipler";
import { BEKLEYEN_AZAMI } from "../../src/arsiv/vektor";
import type { Env } from "../../src/env";
import { DOLDURMA_CRONU, GECE_CRONU, zamanlanmisKur } from "../../src/zamanlanmis";
import { DB, SAAT, sahteBaglam, temizle, type SahteBaglam } from "./sicak-ortak";

class SahteKuyruk {
  /** Kuyrukta duran (ack edilmemiş) belge kimlikleri. */
  bekleyen: string[] = [];
  /** Şimdiye dek gönderilen bütün kimlikler, sırayla. */
  readonly gonderilen: string[] = [];
  readonly dlq: string[] = [];
  olcu: () => unknown = () => ({ backlogCount: this.bekleyen.length, backlogBytes: 0 });
  /** n. `sendBatch` çağrısı ve sonrası düşer (1 tabanlı). */
  dusmeSirasi = Number.POSITIVE_INFINITY;
  #sira = 0;
  metrics = async (): Promise<unknown> => this.olcu();
  sendBatch = async (iletiler: Iterable<{ body: ArsivMesaji }>): Promise<void> => {
    if (++this.#sira >= this.dusmeSirasi) throw new Error("sahte_kuyruk_hatasi");
    for (const { body } of iletiler) {
      const { kimlik } = body as { kimlik: string };
      this.bekleyen.push(kimlik);
      this.gonderilen.push(kimlik);
    }
  };
  /** Baştaki `adet` iletiyi gerçek tüketiciyle bitirir. */
  async isle(ab: SahteBaglam, adet = this.bekleyen.length): Promise<void> {
    for (const kimlik of this.bekleyen.splice(0, adet)) {
      let bitti = false;
      for (let attempts = 1; attempts <= 4 && !bitti; attempts++) {
        const ileti = { id: "x", timestamp: SAAT, body: { islem: "vektorle", kimlik }, attempts, ack: () => void (bitti = true), retry: () => undefined };
        await arsivKuyruguIsle({ queue: "ustaz-arsiv-ici", messages: [ileti] } as unknown as MessageBatch<ArsivMesaji>, env, ab);
      }
      if (!bitti) this.dlq.push(kimlik);
    }
  }
}

const ortam = (kuyruk: SahteKuyruk): Env => Object.create(env, { ARSIV_KUYRUK: { value: kuyruk, enumerable: true } }) as Env;

const ad = (onek: string, i: number): string => `${onek}:${String(i).padStart(4, "0")}`;

/** `vektor_bekliyor` belgeler; `parcali` değilse vektörleme HER ZAMAN `hata` döner (parçası yok: kalıcı başarısızlık). */
async function bekleyenler(onek: string, adet: number, o: { tur?: "karar" | "mevzuat"; parcali?: boolean; kol?: string; zaman?: string } = {}): Promise<void> {
  for (let bas = 0; bas < adet; bas += 250) {
    const deyimler: D1PreparedStatement[] = [];
    for (let i = bas; i < Math.min(bas + 250, adet); i++) {
      deyimler.push(
        DB.prepare(
          "INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici) VALUES (?1, ?2, 'x', ?3, '{}', 'tam', ?4, 'vektor_bekliyor', 'x')",
        ).bind(ad(onek, i), o.tur ?? "karar", o.kol ?? "arsiv_soguk", o.zaman ?? "2026-12-20T00:00:00.000Z"),
      );
      if (o.parcali !== false) deyimler.push(DB.prepare("INSERT INTO parca (belge_kimlik, sira, ham, normal, kok) VALUES (?1, 0, 'metin', 'metin', 'metin')").bind(ad(onek, i)));
    }
    await DB.batch(deyimler);
  }
}

const bekleyenSayisi = async (): Promise<number> => (await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE indeks_durumu = 'vektor_bekliyor'").first<{ n: number }>())!.n;
const kayit = async (): Promise<{ sayac: Record<string, number>; atlanan: string[] } | null> => {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(GECE_HATALARI_ADI).first<{ deger_json: string }>();
  return s === null ? null : (JSON.parse(s.deger_json) as { sayac: Record<string, number>; atlanan: string[] });
};
const kotaKur = (kalem: "gomme_parca_aylik" | "vektor_saklanan", kullanilan: number): Promise<unknown> =>
  DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, ?3)").bind(kalem, donemBasi(kalem, SAAT), kullanilan).run();

let ab: SahteBaglam;
let kuyruk: SahteKuyruk;
let logSpy: MockInstance<typeof console.log>;
let errSpy: MockInstance<typeof console.error>;
const doldur = (): Promise<number | string> => vektorKuyrugunuDoldur(ortam(kuyruk), ab);
const gece = (): Promise<number | string> => geceYenidenKuyrukla(ortam(kuyruk), ab);
const olaylar = (olay: string): Array<Record<string, unknown>> => logSpy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>).filter((o) => o.olay === olay);

beforeEach(async () => {
  await temizle();
  ab = sahteBaglam();
  kuyruk = new SahteKuyruk();
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("vektorKuyrugunuDoldur: kuyruk boşaldıkça dolar", () => {
  test("birikim_tek_gecede_biter_her_belge_bir_kez_gomulur_sonra_kendiliginden_durur", async () => {
    await bekleyenler("karar", 1200);
    await bekleyenler("kanun", 3, { tur: "mevzuat" }); // en son yüklendi, yine de önde
    const turlar: (number | string)[] = [];
    for (let i = 0; i < 20 && (await bekleyenSayisi()) > 0; i++) {
      turlar.push(await doldur());
      expect(kuyruk.bekleyen.length).toBeLessThanOrEqual(BEKLEYEN_AZAMI);
      await kuyruk.isle(ab, 700); // on dakikada işlenen
    }
    expect(turlar).toEqual([1000, 203]);
    expect(kuyruk.gonderilen.slice(0, 4)).toEqual(["kanun:0000", "kanun:0001", "kanun:0002", "karar:0000"]);
    expect(await bekleyenSayisi()).toBe(0);
    expect(new Set(kuyruk.gonderilen).size).toBe(1203);
    expect(kuyruk.gonderilen).toHaveLength(1203); // hiçbir belge ikinci kez atılmadı
    expect(ab.gomulenler).toHaveLength(1203); // iki kez gömme yok
    expect(await doldur()).toBe(0);
  }, 120_000);

  test("bekleyen_belge_yoksa_kuyruk_olculmez_kayit_yazilmaz", async () => {
    kuyruk.olcu = () => {
      throw new Error("ölçülmemeli");
    };
    expect(await doldur()).toBe(0);
    expect(logSpy).not.toHaveBeenCalled();
    expect(await kayit()).toBeNull();
  });

  test("kuyruktaki_belge_yeniden_atilmaz_yeni_gelen_belge_atilir", async () => {
    await bekleyenler("karar", 5);
    expect(await doldur()).toBe(5);
    expect(await doldur()).toBe(0); // beşi de kuyrukta
    await bekleyenler("kanun", 1, { tur: "mevzuat" });
    expect(await doldur()).toBe(1);
    expect(kuyruk.gonderilen.at(-1)).toBe("kanun:0000");
  });

  test("kuyruk_doluysa_ya_da_olcu_okunamazsa_atilmaz", async () => {
    await bekleyenler("karar", 5);
    kuyruk.olcu = () => ({ backlogCount: BEKLEYEN_AZAMI });
    expect(await doldur()).toBe(0);
    const bozuk: Array<() => unknown> = [
      () => {
        throw new Error("ölçü yok");
      },
      () => null,
      () => ({}),
      () => ({ backlogCount: "0" }),
      () => ({ backlogCount: -1 }),
    ];
    for (const olcu of bozuk) {
      kuyruk.olcu = olcu;
      expect(await doldur()).toBe("kuyruk_olculemedi"); // 0 değil: 0 başarıdır, iş izine başarı yazılırdı
      expect(await gece()).toBe("kuyruk_olculemedi"); // gece işi de ölçüsüz atmaz
    }
    expect(kuyruk.gonderilen).toEqual([]);
    expect(olaylar("vektor_doldurma_atlandi").map((o) => o.neden)).toEqual(bozuk.map(() => "kuyruk_olculemedi"));
    expect(olaylar("gece_yeniden_kuyruk_atlandi").map((o) => o.neden)).toEqual(bozuk.map(() => "kuyruk_olculemedi"));
  });

  // Tüketici tümüyle durursa ölçü «dolu» görünür, iki iş de 0 (başarı) dönerdi: duruş ölü iletide de iş izinde de görünmezdi.
  test("bir_gunden_eski_ileti_varsa_kuyruk_ilerlemiyordur_basari_sayilmaz", async () => {
    await bekleyenler("karar", 5);
    const yasli = (saat: number, sayi = BEKLEYEN_AZAMI): (() => unknown) => () => ({ backlogCount: sayi, oldestMessageTimestamp: new Date(SAAT.getTime() - saat * 3_600_000) });
    for (const sayi of [1, BEKLEYEN_AZAMI]) {
      kuyruk.olcu = yasli(24.1, sayi);
      expect(await doldur()).toBe("kuyruk_ilerlemiyor");
      expect(await gece()).toBe("kuyruk_ilerlemiyor");
    }
    expect(kuyruk.gonderilen).toEqual([]); // duran kuyruğa yenisi atılmaz
    expect(olaylar("vektor_doldurma_atlandi").at(-1)).toMatchObject({ neden: "kuyruk_ilerlemiyor", kuyrukta: BEKLEYEN_AZAMI });
    expect(olaylar("gece_yeniden_kuyruk_atlandi").at(-1)).toMatchObject({ neden: "kuyruk_ilerlemiyor", kuyrukta: BEKLEYEN_AZAMI });
    // Platform zamanı sayı ya da metin de verebilir.
    for (const an of [SAAT.getTime() - 25 * 3_600_000, new Date(SAAT.getTime() - 25 * 3_600_000).toISOString()]) {
      kuyruk.olcu = () => ({ backlogCount: 3, oldestMessageTimestamp: an });
      expect(await gece(), String(an)).toBe("kuyruk_ilerlemiyor");
    }
  });

  test("bir_gunden_yeni_ya_da_zamani_okunamayan_ileti_durmus_sayilmaz", async () => {
    await bekleyenler("karar", 5);
    for (const an of [new Date(SAAT.getTime() - 23.9 * 3_600_000), undefined, null, 0, "biçimsiz", new Date(Number.NaN), new Date(0)]) {
      kuyruk.olcu = () => ({ backlogCount: BEKLEYEN_AZAMI, oldestMessageTimestamp: an });
      expect(await doldur(), String(an)).toBe(0);
      expect(await gece(), String(an)).toBe(0);
    }
    kuyruk.olcu = () => ({ backlogCount: 0, oldestMessageTimestamp: new Date(SAAT.getTime() - 99 * 3_600_000) }); // boş kuyrukta eski zaman bir şey söylemez
    expect(await gece()).toBe(5);
  });

  test("kuyruk_bine_tamamlanir_dolu_kuyruga_atilmaz_kuyruktakiler_basarisiz_sayilmaz", async () => {
    await bekleyenler("karar", 1600, { parcali: false });
    expect(await doldur()).toBe(1000);
    kuyruk.olcu = () => ({ backlogCount: BEKLEYEN_AZAMI + 1 }); // dolu kuyruğa bir canlı okuma da girdi: eksi `LIMIT` SQLite'ta sınırsızdır
    expect(await doldur()).toBe(0);
    kuyruk.olcu = () => ({ backlogCount: 600 }); // atılmış 1000 belgenin 600'ü hâlâ kuyrukta: başarısız sayısı 400, doldurma sürer
    expect(await doldur()).toBe(400);
    expect(new Set(kuyruk.gonderilen).size).toBe(1400);
    expect(olaylar("vektor_doldurma").at(-1)).toMatchObject({ adet: 400, kuyrukta: 600, basarisiz: 400 });
  }, 60_000);

  test("gonderim_yarida_duserse_kuyruga_giren_belgeler_sonraki_turda_yeniden_atilmaz", async () => {
    await bekleyenler("karar", 350);
    kuyruk.dusmeSirasi = 3;
    await expect(doldur()).rejects.toThrow();
    expect(kuyruk.gonderilen).toHaveLength(200);
    kuyruk.dusmeSirasi = Number.POSITIVE_INFINITY;
    expect(await doldur()).toBe(150);
    expect(new Set(kuyruk.gonderilen).size).toBe(350);
  });

  test("gece_gonderimi_yarida_duserse_giren_belgeler_kayda_gecer_gun_ici_tur_onlari_atmaz", async () => {
    await bekleyenler("karar", 350);
    kuyruk.dusmeSirasi = 3;
    await expect(gece()).rejects.toThrow();
    expect(Object.keys((await kayit())!.sayac)).toHaveLength(200);
    kuyruk.dusmeSirasi = Number.POSITIVE_INFINITY;
    expect(await doldur()).toBe(150);
    expect(new Set(kuyruk.gonderilen).size).toBe(350);
  });

  test("canlidan_az_once_okunan_belge_beklenir_vektorunu_kendi_iletisi_uretir", async () => {
    await bekleyenler("taze", 1, { kol: "canli", zaman: new Date(SAAT.getTime() - 5 * 60_000).toISOString() });
    await bekleyenler("eski", 1, { kol: "canli", zaman: new Date(SAAT.getTime() - 2 * 3_600_000).toISOString() });
    await bekleyenler("tohum", 1, { kol: "arsiv_tohum", zaman: SAAT.toISOString() }); // toplu yüklemenin iletisi yoktur: beklenmez
    expect(await doldur()).toBe(2);
    expect(kuyruk.gonderilen).toEqual(["eski:0000", "tohum:0000"]);
  });

  test("sorgu_yalniz_bekleyen_belgeleri_okur", async () => {
    await bekleyenler("bitmis", 400, { parcali: false });
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam'").run();
    await bekleyenler("karar", 30, { parcali: false });
    const r = await DB.prepare(DOLDURMA_SQL).bind("[]", SAAT.toISOString(), 1000).all();
    expect(r.results).toHaveLength(30);
    expect(r.meta.rows_read).toBeLessThan(4 * 30);
  });
});

describe("vektorKuyrugunuDoldur: başarısız belge", () => {
  test("gun_ici_turlar_deneme_hakki_yakmaz_basarisiz_belge_ancak_gece_yeniden_denenir", async () => {
    await bekleyenler("karar", 1);
    ab.gomme.hata = true; // geçici Workers AI kesintisi
    for (let i = 0; i < 6; i++) {
      await doldur();
      await kuyruk.isle(ab);
    }
    expect(kuyruk.gonderilen).toHaveLength(1); // altı kısa turda bir kez
    expect(await kayit()).toEqual({ sayac: { "karar:0000": 1 }, atlanan: [] });
    ab.gomme.hata = false;
    expect(await gece()).toBe(1);
    await kuyruk.isle(ab);
    expect(await bekleyenSayisi()).toBe(0);
  });

  test("surekli_basarisiz_belge_uc_kez_denenir_sonra_kalici_atlanir", async () => {
    await bekleyenler("bozuk", 1, { parcali: false });
    for (let gun = 0; gun < 6; gun++) {
      for (let i = 0; i < 5; i++) {
        await doldur();
        await kuyruk.isle(ab);
      }
      await gece();
      await kuyruk.isle(ab);
    }
    expect(kuyruk.gonderilen).toHaveLength(3);
    expect(await kayit()).toEqual({ sayac: {}, atlanan: ["bozuk:0000"] });
  });

  test("dolum_bitince_kayit_temizlenir_ayni_gun_yeniden_yuklenen_belgeler_basarisiz_sayilmaz", async () => {
    const yenidenYukle = (): Promise<unknown> => DB.prepare("UPDATE belge SET indeks_durumu = 'vektor_bekliyor', alinma_zamani = '2026-12-21T00:00:00.000Z' WHERE kimlik LIKE 'karar:%'").run();
    const biter = (): Promise<unknown> => DB.prepare("UPDATE belge SET indeks_durumu = 'tamam' WHERE kimlik LIKE 'karar:%'").run();
    const adet = DOLDURMA_BASARISIZ_AZAMI + 100;
    await bekleyenler("karar", adet, { parcali: false });
    expect(await doldur()).toBe(adet);
    await biter();
    kuyruk.bekleyen = [];
    expect(await doldur()).toBe(0); // bekleyen kalmadı
    expect(await kayit()).toEqual({ sayac: {}, atlanan: [] });
    await yenidenYukle();
    expect(await doldur()).toBe(adet);

    // Kalıcı bozuk bir belge hep bekliyorsa «bekleyen yok» yoluna hiç girilmez: kayıt atılacak aday kalmayınca da temizlenir.
    await bekleyenler("bozuk", 1, { parcali: false });
    kuyruk.bekleyen = [];
    await biter();
    expect(await doldur()).toBe(1);
    kuyruk.bekleyen = [];
    await yenidenYukle();
    expect(await doldur()).toBe(adet);
    await biter();
    kuyruk.bekleyen = [];
    expect(await doldur()).toBe(0);
    expect(await kayit()).toEqual({ sayac: { "bozuk:0000": 1 }, atlanan: [] });
    await yenidenYukle();
    expect(await doldur()).toBe(adet);
    expect(olaylar("vektor_doldurma_atlandi")).toEqual([]);
  }, 60_000);

  test("kesintide_basarisizlar_birikince_doldurma_durur_sayac_tasmaz", async () => {
    await bekleyenler("karar", 2600);
    for (let i = 0; i < 4; i++) {
      await doldur();
      kuyruk.bekleyen = []; // dört teslimatı da başarısız: iletiler DLQ'da, belgeler hâlâ bekliyor
    }
    expect(kuyruk.gonderilen).toHaveLength(BEKLEYEN_AZAMI); // ilk dilim başarısız oldu, ikincisi hiç atılmadı
    expect(olaylar("vektor_doldurma_atlandi").at(-1)).toMatchObject({ neden: "basarisiz_birikti", basarisiz: BEKLEYEN_AZAMI });
    expect(await doldur()).toBe("basarisiz_birikti");
    // Tur içinde sayaçtan belge düşmez: düşen belge «hiç atılmamış» sayılıp aynı gün yeniden gömülürdü.
    expect(DOLDURMA_BASARISIZ_AZAMI + BEKLEYEN_AZAMI).toBeLessThanOrEqual(GECE_SAYAC_AZAMI);
  }, 120_000);
});

describe("vektorKuyrugunuDoldur: tavanlar", () => {
  test("gomme_ya_da_vektor_tavanina_pay_kalmadiysa_atilmaz", async () => {
    await bekleyenler("karar", 2);
    await kotaKur("gomme_parca_aylik", GOMME_PARCA_TAVANI_AYLIK - DOLDURMA_KOTA_PAYI + 1);
    expect(await doldur()).toBe("kota:gomme_parca_aylik");
    await kotaKur("gomme_parca_aylik", 0);
    await kotaKur("vektor_saklanan", VEKTOR_TAVANI - DOLDURMA_KOTA_PAYI + 1);
    expect(await doldur()).toBe("kota:vektor_saklanan");
    expect(olaylar("vektor_doldurma_atlandi").map((o) => o.neden)).toEqual(["gomme_kotasi", "vektor_kotasi"]);
    expect(await kayit()).toBeNull();
    await kotaKur("vektor_saklanan", VEKTOR_TAVANI - DOLDURMA_KOTA_PAYI);
    expect(await doldur()).toBe(2);
    // Tek belge tavana ancak kalan yer kendi parça sayısından azken çarpar: o an pay çoktan yenmiştir, sonraki tur durur. Zarar en çok bir kuyruk dolusu belgedir.
    expect(DOLDURMA_KOTA_PAYI).toBeGreaterThan(BELGE_PARCA_AZAMI);
  });
});

describe("gece işi ve gün içi doldurma", () => {
  test("kuyruk_bos_degilse_gece_isi_atmaz_belgeler_kuyrukta", async () => {
    await bekleyenler("kanun", 3, { tur: "mevzuat" });
    expect(await doldur()).toBe(3);
    expect(await gece()).toBe(0);
    expect(kuyruk.gonderilen).toHaveLength(3);
    expect(olaylar("gece_yeniden_kuyruk_atlandi")).toEqual([expect.objectContaining({ neden: "kuyruk_bos_degil", kuyrukta: 3 })]);
  });

  test("cron_ifadesi_yalniz_doldurmayi_calistirir_hatasi_sabit_satirdir", async () => {
    expect(DOLDURMA_CRONU).not.toBe(GECE_CRONU);
    await bekleyenler("karar", 2);
    const kos = async (): Promise<void> => {
      const isler: Promise<unknown>[] = [];
      const ctx = { waitUntil: (s: Promise<unknown>) => void isler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext;
      const bekci = vi.fn(() => {
        throw new Error("kaynağa gidilmemeli");
      });
      await zamanlanmisKur({ bekci, arsiv: sahteBaglam({ env: ortam(kuyruk) }) })({ cron: DOLDURMA_CRONU, scheduledTime: 0 } as unknown as ScheduledController, ortam(kuyruk), ctx);
      expect(isler).toHaveLength(1);
      await isler[0]; // düşen tur fırlatmaz
      expect(bekci).not.toHaveBeenCalled();
    };
    kuyruk.dusmeSirasi = 1;
    await kos();
    expect(errSpy.mock.calls.map((c) => String(c[0]))).toEqual(['{"olay":"vektor_doldurma_hatasi"}']);
    kuyruk.dusmeSirasi = Number.POSITIVE_INFINITY;
    await kos();
    expect(kuyruk.gonderilen).toEqual(["karar:0000", "karar:0001"]);
  });
});
