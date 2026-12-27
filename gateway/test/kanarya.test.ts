// Kanarya çalıştırıcısı testleri (Task 17) — düz Node, sahte bekçi.
//
// `kanaryaCalistir(env, dikis)`: yalnız `durum: aktif` manifestler için bekçiye `{kaynak, islem:"kanarya", govde:{}, anahtar}` gönderir ve her kaynağın
// sonucunu `KanaryaSonucu` olarak toplar. Gerçek bekçi üzerinden (kova kuyruğu, saklama) yol `kanarya.workers.test.ts`'te sınanır.
// Eşzamanlı bekçi çağrılarının SIRASI belirsizdir: testler çağrıları kaynak adına göre sıralayarak karşılaştırır.

import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { cagriAnahtari } from "../src/cagri-anahtari";
import type { Env } from "../src/env";
import { KANARYA_YENIDEN_DENEME_BEKLEME_MS, kanaryaCalistir, type KanaryaManifestleri } from "../src/kanarya";
import { istanbulZamani, ZAMAN_KALIBI, type CagriSonucu } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";
import { ornekArama } from "./yardimci/kunye-ornek";

const ENV = {} as Env; // sahte bekçi verildiği için bağlamalara dokunulmaz

/** `AramaSonucu` biçimli kanarya yanıtı verisi: `n` öğe, `toplam` (varsayılan `n`), `uyarilar`. Sağlık ölçütü `toplam`a, dönen öğe sayısına ve kayma uyarısına bakar (`kanarya-sonucu.ts`). */
const aramaVerisi = (n: number, toplam = n, uyarilar: string[] = [], kaynak?: string) => ornekArama(kaynak, n, toplam, uyarilar);

type DegistirilebilirManifest = { durum: string; kova: string; kanarya: { beklenen_en_az: number }; [k: string]: unknown };

/** `aktif.json` kopyası; `durumlar` ile kaynakların durumu değiştirilir. */
function manifestler(durumlar: Record<string, string> = {}): KanaryaManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, DegistirilebilirManifest> };
  for (const [kaynak, durum] of Object.entries(durumlar)) kopya.kaynaklar[kaynak]!.durum = durum;
  return kopya as unknown as KanaryaManifestleri;
}

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 3, 17, 0); // 2026-12-19 06:17 İstanbul
  simdi(): number {
    return this.now;
  }
  /** `bekle` çağrılarının süreleri (gerçekte beklenmez). */
  bekler: number[] = [];
  bekle(ms: number): Promise<void> {
    this.bekler.push(ms);
    return Promise.resolve();
  }
}

type Yanitlayici = (istek: CagriIstegi, kova: string) => CagriSonucu | Promise<CagriSonucu>;

class SahteBekci {
  cagrilar: { kova: string; istek: CagriIstegi }[] = [];
  yanit: Yanitlayici = (istek) => ({ tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) });
  /** Kaynak → çağrı reddedilsin (DO sıfırlandı/aşırı yük). */
  reddedilen = new Set<string>();
  /** Kaynak → bekçi bu ham değeri döner (sözleşme dışı yanıt). */
  hamYanit = new Map<string, unknown>();

  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      await new Promise<void>((coz) => setTimeout(coz, 1));
      if (this.reddedilen.has(istek.kaynak)) throw new Error("Durable Object sıfırlandı");
      if (this.hamYanit.has(istek.kaynak)) return this.hamYanit.get(istek.kaynak) as CagriSonucu;
      return this.yanit(istek, kova);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });

  /** Çağrılan kaynaklar (sıralı: eşzamanlı çağrıların sırası belirsizdir). */
  get kaynaklar(): string[] {
    return this.cagrilar.map((c) => c.istek.kaynak).sort();
  }
}

let bekci: SahteBekci;
let saat: SahteSaat;
let gunluk: MockInstance<(...args: unknown[]) => void>;

beforeEach(() => {
  bekci = new SahteBekci();
  saat = new SahteSaat();
  gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const calistir = (m: KanaryaManifestleri = manifestler()) => kanaryaCalistir(ENV, { manifestler: m, bekci: bekci.ucu, saat });
const gunlukSatirlari = (): Record<string, unknown>[] => gunluk.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);

describe("kanaryaCalistir", () => {
  test("test_kanarya_yalniz_aktif_kaynaklarda_calisir", async () => {
    const sonuc = await calistir(manifestler({ bedesten: "olculecek", mevzuat_gov: "izin_bekliyor", resmi_gazete: "kapali" }));

    expect(bekci.kaynaklar).toEqual(["aym", "yargitay"]);
    expect(Object.keys(sonuc).sort()).toEqual(["aym", "yargitay"]);

    // Her çağrı `{kaynak, islem:"kanarya", govde:{}, anahtar}`; anahtar tek uçuş anahtarıdır; kova manifestten.
    for (const { kova, istek } of bekci.cagrilar) {
      expect(Object.keys(istek).sort()).toEqual(["anahtar", "govde", "islem", "kaynak"]);
      expect(istek.islem).toBe("kanarya");
      expect(istek.govde).toEqual({});
      expect(istek.anahtar).toBe(await cagriAnahtari(istek.kaynak, "kanarya", {}));
      expect(kova).toBe(istek.kaynak); // aym → aym, yargitay → yargitay
    }
  });

  test("hiç aktif kaynak yoksa bekçiye gidilmez ve sonuç boş kayıttır", async () => {
    const sonuc = await calistir(manifestler({ aym: "olculecek", bedesten: "olculecek", mevzuat_gov: "olculecek", resmi_gazete: "olculecek", yargitay: "olculecek" }));
    expect(sonuc).toEqual({});
    expect(bekci.cagrilar).toEqual([]);
  });

  test("aynı kovadaki kaynaklar aynı bekçiye gider (kova = manifest.kova, kaynak adı değil)", async () => {
    await calistir();
    const kovalar = Object.fromEntries(bekci.cagrilar.map((c) => [c.istek.kaynak, c.kova]));
    expect(kovalar).toEqual({ aym: "aym", bedesten: "bedesten", mevzuat_gov: "cumhurbaskanligi", resmi_gazete: "cumhurbaskanligi", yargitay: "yargitay" });
  });

  test("test_kanarya_0_sonuc_bozuk_isaretler", async () => {
    bekci.yanit = (istek) => ({ tamam: true, veri: aramaVerisi(istek.kaynak === "yargitay" ? 0 : 5, undefined, [], istek.kaynak) });
    const sonuc = await calistir();
    expect(sonuc.yargitay).toMatchObject({ kaynak: "yargitay", durum: "bozuk", toplam: 0 });
    expect(sonuc.yargitay).not.toHaveProperty("sebep");
    // 0 sonuç yalnız o kaynağı bozuk işaretler.
    for (const k of ["aym", "bedesten", "mevzuat_gov", "resmi_gazete"]) expect(sonuc[k]).toMatchObject({ durum: "saglikli", toplam: 5 });
  });

  test.each([
    ["eşiğin altı (resmi_gazete beklenen ≥ 2)", "resmi_gazete", aramaVerisi(1, 1, [], "resmi_gazete"), "bozuk", 1],
    ["eşiğe eşit", "resmi_gazete", aramaVerisi(2, 2, [], "resmi_gazete"), "saglikli", 2],
    // Bedesten `itemType` olayı: kaynak toplam bildirir, adaptör hiçbir öğeyi ayrıştıramaz ve kayma uyarısı yazar; yalnız `toplam`a bakan ölçüt "saglikli" derdi.
    ["toplam dolu, 0 öğe, ayristirma_kaymasi_olasi", "bedesten", aramaVerisi(0, 3470, ["ayristirma_kaymasi_olasi"]), "bozuk", 3470],
    ["toplam dolu, 0 öğe, uyarı yok", "bedesten", aramaVerisi(0, 3470), "bozuk", 3470],
    ["öğe yeterli ama kayma uyarısı (eksik_esas_no)", "aym", aramaVerisi(1, 389, ["eksik_esas_no"]), "bozuk", 389],
    ["öğe sayısı eşiğin altı, toplam yeterli (resmi_gazete beklenen ≥ 2)", "resmi_gazete", aramaVerisi(1, 12, [], "resmi_gazete"), "bozuk", 12],
    ["kayma olmayan uyarı kanaryayı bozmaz", "bedesten", aramaVerisi(1, 3470, ["boyut_kirpildi", "tr_uri_uretilemedi"]), "saglikli", 3470],
    // İnceleme B-I1: kanarya örneklemi küçüktür (aym/bedesten 3 kayıt); numara biçimi ve tanınmayan tür adı kaymadır (kardeş hata: bedesten itemType olayı).
    ["numara biçimi kayması (esas_no_bicimi)", "bedesten", aramaVerisi(1, 3470, ["esas_no_bicimi"]), "bozuk", 3470],
    ["tanınmayan tür adı (bilinmeyen_tur:)", "bedesten", aramaVerisi(1, 3470, ["bilinmeyen_tur:YENITUR"]), "bozuk", 3470],
    ["ogeler yok (toplam var)", "aym", { toplam: 5, uyarilar: [] }, "bozuk", 5],
    ["toplam yok", "aym", {}, "bozuk", null],
    ["toplam negatif", "aym", { toplam: -1 }, "bozuk", null],
    ["toplam kesirli", "aym", { toplam: 1.5 }, "bozuk", null],
    ["toplam metin", "aym", { toplam: "5" }, "bozuk", null],
    ["gövde nesne değil", "aym", "bozuk", "bozuk", null],
  ] as const)("kanarya değerlendirmesi: %s", async (_ad, kaynak, veri, durum, toplam) => {
    bekci.yanit = () => ({ tamam: true, veri });
    const sonuc = await calistir();
    expect(sonuc[kaynak]).toMatchObject({ kaynak, durum, toplam });
  });

  test("işçi hatası erisilemedi olur; sebep taşınır; toplam null", async () => {
    bekci.yanit = (istek) => (istek.kaynak === "bedesten" ? { tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" } : { tamam: true, veri: aramaVerisi(3, 3, [], istek.kaynak) });
    const sonuc = await calistir();
    expect(sonuc.bedesten).toMatchObject({ kaynak: "bedesten", durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" });
    expect(sonuc.aym).toMatchObject({ durum: "saglikli", toplam: 3 });
  });

  test("bekçi RPC'si reddedilirse yalnız o kaynak erisilemedi olur; hiçbir şey fırlatmaz", async () => {
    bekci.reddedilen.add("aym");
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ kaynak: "aym", durum: "erisilemedi", toplam: null, sebep: "tr_isci_cevrimdisi" });
    expect(Object.keys(sonuc).sort()).toEqual(["aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"]);
    for (const k of ["bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"]) expect(sonuc[k]!.durum).toBe("saglikli");
  });

  test("sözleşme dışı bekçi yanıtı erisilemedi olur", async () => {
    bekci.hamYanit.set("aym", null);
    bekci.hamYanit.set("yargitay", { tamam: false, sebep: "uydurma_sebep" });
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "tr_isci_cevrimdisi" }); // nesne olmayan yanıt: RPC hatası gibi
    expect(sonuc.yargitay).toMatchObject({ durum: "erisilemedi", toplam: null, sebep: "ayristirma" });
  });

  test("bekçi kurulamazsa (BEKCI bağlaması yok) hiçbir şey fırlatmaz: hepsi erisilemedi", async () => {
    const sonuc = await kanaryaCalistir(ENV, {
      manifestler: manifestler(),
      saat,
      bekci: () => {
        throw new Error("BEKCI bağlaması yok");
      },
    });
    expect(Object.values(sonuc).map((s) => s.durum)).toEqual(["erisilemedi", "erisilemedi", "erisilemedi", "erisilemedi", "erisilemedi"]);
    expect(Object.values(sonuc).every((s) => s.sebep === "tr_isci_cevrimdisi")).toBe(true);
  });

  test("sonuç zamanı İstanbul saatindedir (saat dikişinden)", async () => {
    const sonuc = await calistir();
    for (const s of Object.values(sonuc)) {
      expect(s.zaman).toMatch(ZAMAN_KALIBI);
      expect(s.zaman).toBe(istanbulZamani(saat.now));
    }
  });

  test("tek uçuş anahtarı kaynağa özgüdür ve kararlıdır", async () => {
    await calistir();
    const ilk = Object.fromEntries(bekci.cagrilar.map((c) => [c.istek.kaynak, c.istek.anahtar]));
    expect(new Set(Object.values(ilk)).size).toBe(5);
    bekci.cagrilar = [];
    await calistir();
    expect(Object.fromEntries(bekci.cagrilar.map((c) => [c.istek.kaynak, c.istek.anahtar]))).toEqual(ilk);
  });
});

describe("günlük", () => {
  const IZINLI_ALANLAR = new Set(["zaman", "kova", "kaynak", "islem", "olay", "sure_ms", "sebep", "neden", "yeniden_deneme"]);

  test("yalnız Global Constraints alanları yazılır; gövde, anahtar, sorgu ve sonuç sayıları yazılmaz", async () => {
    bekci.yanit = (istek) => (istek.kaynak === "aym" ? { tamam: false, sebep: "zaman_asimi" } : { tamam: true, veri: aramaVerisi(istek.kaynak === "yargitay" ? 0 : 7, undefined, [], istek.kaynak) });
    await calistir();
    const satirlar = gunlukSatirlari();
    expect(satirlar).toHaveLength(5);
    for (const s of satirlar) {
      expect(Object.keys(s).filter((a) => !IZINLI_ALANLAR.has(a))).toEqual([]);
      expect(s.islem).toBe("kanarya");
      expect(s.zaman).toMatch(ZAMAN_KALIBI);
      expect(typeof s.sure_ms).toBe("number");
    }
    const olaylar = Object.fromEntries(satirlar.map((s) => [s.kaynak as string, [s.olay, s.sebep]]));
    expect(olaylar).toEqual({
      aym: ["kanarya_erisilemedi", "zaman_asimi"],
      bedesten: ["kanarya_saglikli", undefined],
      mevzuat_gov: ["kanarya_saglikli", undefined],
      resmi_gazete: ["kanarya_saglikli", undefined],
      yargitay: ["kanarya_bozuk", undefined],
    });
    expect(JSON.stringify(satirlar)).not.toMatch(/"(?:anahtar|govde|toplam)":/); // alan adı olarak yok (neden kodu `esik_toplam` metin değeridir)
    // `neden` yalnız bozuk satırda (sabit, metinsiz kod); `sebep` yalnız erişilemedi satırında.
    const nedenler = Object.fromEntries(satirlar.map((s) => [s.kaynak as string, s.neden]));
    expect(nedenler).toEqual({ aym: undefined, bedesten: undefined, mevzuat_gov: undefined, resmi_gazete: undefined, yargitay: "esik_toplam" });
    for (const s of satirlar) expect(s.olay === "kanarya_bozuk", s.kaynak as string).toBe(s.neden !== undefined);
  });

  // Bozuk nedeni her biçimde günlüğe sabit kodla yazılır (B-M3); saklanan sonuçta (KanaryaSonucu) ve `kaynak_saglik` çıktısında YOKTUR.
  test.each<[string, string, unknown, string]>([
    ["kayma uyarısı", "bedesten", aramaVerisi(0, 3470, ["ayristirma_kaymasi_olasi"]), "kayma_uyarisi"],
    ["öğe sayısı eşiği", "bedesten", aramaVerisi(0, 3470), "esik_oge"],
    ["toplam eşiği", "aym", aramaVerisi(0, 0), "esik_toplam"],
    ["yanıt biçimi", "aym", { toplam: 5 }, "yanit_bicimi"],
    ["alan kaybı (birimAdi yeniden adlandırıldı: daire ve tr_uri boş)", "bedesten", { ...aramaVerisi(1, 3470, [], "bedesten"), ogeler: [{ ...aramaVerisi(1, 1, [], "bedesten").ogeler[0], daire: null, tr_uri: null }] }, "alan_kaybi"],
  ])("bozuk nedeni günlüğe kodla yazılır: %s", async (_ad, kaynak, veri, beklenenNeden) => {
    bekci.yanit = (istek) => (istek.kaynak === kaynak ? { tamam: true, veri } : { tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) });
    const sonuc = await calistir();
    const satir = gunlukSatirlari().find((s) => s.kaynak === kaynak)!;
    expect(satir).toMatchObject({ islem: "kanarya", olay: "kanarya_bozuk", neden: beklenenNeden });
    expect(Object.keys(sonuc[kaynak]!).sort()).toEqual(["durum", "kaynak", "toplam", "zaman"]); // çıkış alanları değişmez: neden saklanan sonuca girmez
  });
});

// Manifestin kanarya bloğu değerlendirmeye bütün geçer: yalnız en az öge sayısı geçseydi bu yanıtlar sağlıklı görünürdü.
test.each([
  ["toplam, beklenen_toplam'ın altında", 900, {}, "esik_toplam"],
  ["tarih, sorulan aralığın dışında", 3470, { tarih_bas: "2026-01-01", tarih_bit: "2026-12-31" }, "aralik_disi"],
  ["toplam yeterli, tarih aralıkta", 3470, {}, undefined],
] as const)("günlük kanarya manifestteki ölçütlerin hepsine bakar: %s", async (_ad, toplam, govde, neden) => {
  const m = manifestler();
  const { kanarya } = (m as unknown as { kaynaklar: Record<string, { kanarya: { govde: object } }> }).kaynaklar.bedesten!;
  Object.assign(kanarya, { beklenen_toplam: 1700, govde: { ...kanarya.govde, ...govde } });
  bekci.yanit = (istek) => ({ tamam: true, veri: istek.kaynak === "bedesten" ? aramaVerisi(5, toplam, [], "bedesten") : aramaVerisi(5, 5, [], istek.kaynak) });
  expect((await calistir(m)).bedesten!.durum).toBe(neden === undefined ? "saglikli" : "bozuk");
  expect(gunlukSatirlari().find((s) => s.kaynak === "bedesten")!.neden).toBe(neden);
});

// R3 M-5: geçici hata ≤ 24 saat `erisilemedi` göstermesin: başarısız kanarya BİR KEZ gecikmeli yeniden denenir (devre açan/kalıcı hatalarda denenmez).
describe("geçici hatada tek yeniden deneme (R3 M-5)", () => {
  /** `aym` ilk `n` çağrıda `ilk` sonucunu, sonra sağlıklı yanıt verir; diğer kaynaklar hep sağlıklı. */
  function ilkBasarisiz(ilk: CagriSonucu, n = 1): void {
    const sayac = new Map<string, number>();
    bekci.yanit = (istek) => {
      const k = (sayac.get(istek.kaynak) ?? 0) + 1;
      sayac.set(istek.kaynak, k);
      return istek.kaynak === "aym" && k <= n ? ilk : { tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) };
    };
  }
  const aymCagrilari = () => bekci.cagrilar.filter((c) => c.istek.kaynak === "aym").length;

  test("bekleme süresi mutlak 60 sn (cron waitUntil'in içinde kalır)", () => {
    expect(KANARYA_YENIDEN_DENEME_BEKLEME_MS).toBe(60_000);
  });

  test.each<[string, CagriSonucu]>([
    ["zaman_asimi", { tamam: false, sebep: "zaman_asimi", ayrinti: "islem_suresi" }],
    ["tr_isci_cevrimdisi", { tamam: false, sebep: "tr_isci_cevrimdisi", ayrinti: "kopru_isinma" }],
    ["http_500", { tamam: false, sebep: "http_500" }],
    ["http_502", { tamam: false, sebep: "http_502" }],
    ["http_503", { tamam: false, sebep: "http_503" }],
    ["http_504", { tamam: false, sebep: "http_504" }],
    // Kapının kendi reddi: istek kaynağa gitmedi, devre açılmadı; beklerken yer açılır (C5).
    ["hiz_siniri/jeton_yok", { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" }],
    ["hiz_siniri/kuyruk_dolu", { tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" }],
  ])("geçici hata (%s) bir kez gecikmeli yeniden denenir; ikinci deneme başarılıysa saglikli", async (_ad, ilk) => {
    ilkBasarisiz(ilk);
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "saglikli", toplam: 5 });
    expect(aymCagrilari()).toBe(2);
    expect(saat.bekler).toEqual([KANARYA_YENIDEN_DENEME_BEKLEME_MS]); // yalnız aym beklemiştir
    const satir = gunlukSatirlari().find((s) => s.kaynak === "aym")!;
    expect(satir).toMatchObject({ olay: "kanarya_saglikli", yeniden_deneme: true });
    expect(satir).not.toHaveProperty("neden"); // ilk denemenin ret kodu sağlıklı sonuca yazılmaz
    expect(gunlukSatirlari().filter((s) => s.kaynak === "aym")).toHaveLength(1); // kaynak başına tek günlük satırı (son sonuç)
    expect(gunlukSatirlari().filter((s) => s.yeniden_deneme !== undefined)).toHaveLength(1);
  });

  test("ikinci deneme de başarısızsa erisilemedi (ikinci sonucun sebebiyle) ve ÜÇÜNCÜ deneme yok", async () => {
    ilkBasarisiz({ tamam: false, sebep: "zaman_asimi" }, 5);
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", sebep: "zaman_asimi" });
    expect(aymCagrilari()).toBe(2);
    expect(saat.bekler).toEqual([KANARYA_YENIDEN_DENEME_BEKLEME_MS]);
    expect(gunlukSatirlari().find((s) => s.kaynak === "aym")).toMatchObject({ olay: "kanarya_erisilemedi", sebep: "zaman_asimi", yeniden_deneme: true });
  });

  test("bekçi RPC'si reddedilirse (tr_isci_cevrimdisi/bekci_rpc) de bir kez yeniden denenir; hiçbir şey fırlatmaz", async () => {
    bekci.reddedilen.add("aym");
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", sebep: "tr_isci_cevrimdisi" });
    expect(aymCagrilari()).toBe(2);
  });

  test.each<[string, CagriSonucu]>([
    // devre açanlar: bekçi devre açıkken aynı sonucu verir, 60 sn sonra denemek anlamsız
    ["insan_dogrulamasi", { tamam: false, sebep: "insan_dogrulamasi" }],
    ["http_403", { tamam: false, sebep: "http_403" }],
    ["http_418", { tamam: false, sebep: "http_418" }],
    ["http_428", { tamam: false, sebep: "http_428" }],
    ["hiz_siniri: kaynağın kendi 429'u", { tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" }],
    ["hiz_siniri: açık devre (ayrıntı yok)", { tamam: false, sebep: "hiz_siniri" }],
    ["baglanti_kesildi", { tamam: false, sebep: "baglanti_kesildi" }],
    // kalıcı/kaynak biçimi hataları
    ["http_404", { tamam: false, sebep: "http_404" }],
    ["http_429", { tamam: false, sebep: "http_429" }],
    ["tls", { tamam: false, sebep: "tls" }],
    ["ayristirma", { tamam: false, sebep: "ayristirma" }],
    ["ayristirma_kaymasi", { tamam: false, sebep: "ayristirma_kaymasi" }],
    ["kaynak_aktif_degil", { tamam: false, sebep: "kaynak_aktif_degil" }],
  ])("yeniden denenmez: %s", async (_ad, ilk) => {
    ilkBasarisiz(ilk, 5);
    const sonuc = await calistir();
    expect(sonuc.aym!.durum).toBe("erisilemedi");
    expect(aymCagrilari()).toBe(1);
    expect(saat.bekler).toEqual([]);
    expect(gunlukSatirlari().some((s) => s.yeniden_deneme !== undefined)).toBe(false);
  });

  // C5: kapının kendi reddi kaynağın ölçümü değildir; günlük bunu kaynağın 429'undan ayırır.
  test.each(["jeton_yok", "kuyruk_dolu"])("iki deneme de kapıda reddedilirse (%s) sonuç erisilemedi/hiz_siniri olur, bozuk değil; nedeni günlükte yazar", async (kod) => {
    ilkBasarisiz({ tamam: false, sebep: "hiz_siniri", ayrinti: kod }, 5);
    const sonuc = await calistir();
    expect(sonuc.aym).toStrictEqual({ kaynak: "aym", zaman: istanbulZamani(saat.now), durum: "erisilemedi", toplam: null, sebep: "hiz_siniri" }); // `neden` sonuca girmez
    expect(aymCagrilari()).toBe(2);
    expect(gunlukSatirlari().find((s) => s.kaynak === "aym")).toMatchObject({ olay: "kanarya_erisilemedi", sebep: "hiz_siniri", neden: kod, yeniden_deneme: true });
  });

  test("kaynağın kendi 429'unda günlükte neden yoktur", async () => {
    ilkBasarisiz({ tamam: false, sebep: "hiz_siniri", ayrinti: "HTTP 429" });
    await calistir();
    const satir = gunlukSatirlari().find((s) => s.kaynak === "aym")!;
    expect(satir).toMatchObject({ olay: "kanarya_erisilemedi", sebep: "hiz_siniri" });
    expect(satir).not.toHaveProperty("neden");
  });

  test("ilk deneme kaynakta başarısız oldu, ikincisi kapıda reddedildi: elde kaynağın tek yanıtı vardır, sonuç odur", async () => {
    let sira = 0;
    saat.bekle = async (ms) => void (saat.now += ms); // `sure_ms` denemenin süresidir, beklemeyi içermez
    bekci.yanit = (istek) => {
      if (istek.kaynak !== "aym") return { tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) };
      if (++sira === 2) return { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" };
      saat.now += 30_000;
      return { tamam: false, sebep: "zaman_asimi" };
    };
    const sonuc = await calistir();
    expect(aymCagrilari()).toBe(2);
    expect(sonuc.aym).toMatchObject({ durum: "erisilemedi", sebep: "zaman_asimi" });
    const satir = gunlukSatirlari().find((s) => s.kaynak === "aym")!;
    expect(satir).toMatchObject({ olay: "kanarya_erisilemedi", sebep: "zaman_asimi", sure_ms: 30_000, yeniden_deneme: true });
    expect(satir).not.toHaveProperty("neden");
  });

  test("yeniden denemede yalnız düşen gün sorulur; istek hakkı bittiyse hiç denenmez", async () => {
    for (const [kanaryaSirasi, ikinci] of [[1, { sira: 1 }], [0, { sira: 0 }], [undefined, {}], [null, undefined], ["1", {}], [7.5, {}]] as const) {
      bekci = new SahteBekci();
      let n = 0;
      bekci.yanit = (istek) => (istek.kaynak === "resmi_gazete" && ++n === 1 ? ({ tamam: false, sebep: "http_503", ...(kanaryaSirasi === undefined ? {} : { kanaryaSirasi }) } as CagriSonucu) : { tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) });
      const sonuc = await calistir();
      const govdeler = bekci.cagrilar.filter((c) => c.istek.kaynak === "resmi_gazete").map((c) => c.istek.govde);
      expect(govdeler, String(kanaryaSirasi)).toEqual(ikinci === undefined ? [{}] : [{}, ikinci]);
      expect(sonuc.resmi_gazete!.durum, String(kanaryaSirasi)).toBe(ikinci === undefined ? "erisilemedi" : "saglikli");
    }
  });

  // N-3 (yeniden inceleme 1): geçici hata + kaynağın `Retry-After`'ı. Kural "Retry-After'a uy": kaynak bizden 60 sn'den UZUN beklememizi istiyorsa otomatik ikinci istek atılmaz.
  test.each<[string, CagriSonucu]>([
    ["503 + Retry-After 3600 (bakım)", { tamam: false, sebep: "http_503", retryAfterSn: 3600 }],
    ["503 + Retry-After 61 (bekleme süremizden bir saniye uzun)", { tamam: false, sebep: "http_503", retryAfterSn: 61 }],
    ["502 + Retry-After 120", { tamam: false, sebep: "http_502", retryAfterSn: 120 }],
    ["500 + Retry-After 86400 (üst sınır)", { tamam: false, sebep: "http_500", retryAfterSn: 86_400 }],
    ["zaman_asimi + Retry-After 300", { tamam: false, sebep: "zaman_asimi", retryAfterSn: 300 }],
  ])("N-3: kaynak bekleme süremizden UZUN Retry-After bildirdiyse yeniden denenmez: %s", async (_ad, ilk) => {
    ilkBasarisiz(ilk, 5);
    const sonuc = await calistir();
    expect(sonuc.aym!.durum).toBe("erisilemedi");
    expect(aymCagrilari()).toBe(1);
    expect(saat.bekler).toEqual([]); // 60 sn'lik bekleme de başlamaz
    expect(gunlukSatirlari().some((s) => s.yeniden_deneme !== undefined)).toBe(false);
  });

  test.each<[string, CagriSonucu]>([
    ["Retry-After 60 (tam bekleme süremiz)", { tamam: false, sebep: "http_503", retryAfterSn: 60 }],
    ["Retry-After 30", { tamam: false, sebep: "http_503", retryAfterSn: 30 }],
    ["Retry-After 0", { tamam: false, sebep: "http_503", retryAfterSn: 0 }],
    ["Retry-After yok", { tamam: false, sebep: "http_503" }],
  ])("N-3: Retry-After bekleme süremize sığıyorsa (ya da yoksa) bir kez yeniden denenir: %s", async (_ad, ilk) => {
    ilkBasarisiz(ilk);
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "saglikli" });
    expect(aymCagrilari()).toBe(2);
    expect(saat.bekler).toEqual([KANARYA_YENIDEN_DENEME_BEKLEME_MS]);
  });

  test.each<[string, unknown]>([
    ["negatif", -5],
    ["sonsuz", Number.POSITIVE_INFINITY],
    ["NaN", Number.NaN],
    ["metin", "3600"],
    ["null", null],
  ])("N-3: geçersiz retryAfterSn (%s) bekçi yanıtından ayıklanır ve yeniden deneme bundan etkilenmez", async (_ad, deger) => {
    ilkBasarisiz({ tamam: false, sebep: "http_503", retryAfterSn: deger } as unknown as CagriSonucu);
    const sonuc = await calistir();
    expect(sonuc.aym).toMatchObject({ durum: "saglikli" });
    expect(aymCagrilari()).toBe(2);
  });

  test("bozuk (çağrı tamam, içerik eşiğin altında) yeniden denenmez: bu geçici ağ hatası değil", async () => {
    bekci.yanit = (istek) => (istek.kaynak === "aym" ? { tamam: true, veri: aramaVerisi(0, 0, [], "aym") } : { tamam: true, veri: aramaVerisi(5, 5, [], istek.kaynak) });
    const sonuc = await calistir();
    expect(sonuc.aym!.durum).toBe("bozuk");
    expect(aymCagrilari()).toBe(1);
    expect(saat.bekler).toEqual([]);
  });

  test("bir kaynağın beklemesi diğerlerini geciktirmez: sağlıklı kaynaklar tek çağrıyla biter", async () => {
    ilkBasarisiz({ tamam: false, sebep: "zaman_asimi" });
    await calistir();
    for (const k of ["bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"]) expect(bekci.cagrilar.filter((c) => c.istek.kaynak === k), k).toHaveLength(1);
  });
});

