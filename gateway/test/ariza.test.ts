// Arıza kaydı (tasarım 2026-12-29 arıza haberi §1, §2): yenileme, okuma, yönerge satırı, bakım takvimi. Düz Node; bekçi ve KV bellektedir, ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { arizaBelleginiBosalt, arizalariOku, arizaNotu, ARIZA_ANAHTARI, OKUMA_SINIRI_MS, yonergeyeEkle, type Ariza, type ArizaKaydi } from "../src/ariza";
import { arizalariYenile, BILDIRIM_SINIRI_MS } from "../src/ariza-yenile";
import { bakimTakvimi, hatirlatmalar } from "../src/bakim-takvimi";
import { kaynakSaglikZarfi } from "../src/araclar/kaynak-saglik";
import type { BekciDurumu, KanaryaSonucu, Saat } from "../src/bekci";
import type { Env } from "../src/env";
import { istanbulZamani } from "../src/tipler";
import { GECE_CRONU, KANARYA_CRONU, zamanlanmisKur } from "../src/zamanlanmis";
import aktifJson from "./manifestler/aktif.json";

const GUN_MS = 86_400_000;
/** 2027-01-10 09:20 İstanbul. */
const BAS = Date.UTC(2027, 0, 10, 6, 20, 0);

class SahteKv {
  veri = new Map<string, string>();
  okuma: "yanit" | "askida" | "hata" = "yanit";
  okumaSayisi = 0;
  async get(ad: string): Promise<string | null> {
    this.okumaSayisi++;
    if (this.okuma === "hata") throw new Error("KV gizli ayrıntı");
    if (this.okuma === "askida") return new Promise<never>(() => undefined);
    return this.veri.get(ad) ?? null;
  }
  async put(ad: string, deger: string): Promise<void> {
    this.veri.set(ad, deger);
  }
}

/** Ayrı kovada her kaynak; kanaryanın günü `simdi`dir. */
function dunya(kaynakSayisi = 3, verilen?: string[]) {
  const adlar = verilen ?? Array.from({ length: kaynakSayisi }, (_, i) => `kaynak_${String(i).padStart(2, "0")}`);
  const ornek = (aktifJson as { kaynaklar: Record<string, object> }).kaynaklar.aym!;
  const manifestler = { kaynaklar: Object.fromEntries(adlar.map((a) => [a, { ...ornek, kova: a, durum: "aktif" }])) } as never;
  const kv = new SahteKv();
  const d = {
    adlar,
    kv,
    simdi: BAS,
    bozuk: new Set<string>(),
    /** Bekçisi okunamayan kaynaklar. */
    durumsuz: new Set<string>(),
    /** Kanaryanın ölçüldüğü an; null: her yenilemede taze. */
    olcum: null as number | null,
    env: { KUNYE_KV: kv } as unknown as Env,
    async yenile(ek: Partial<Env> = {}): Promise<void> {
      const saat: Saat = { simdi: () => d.simdi, bekle: () => new Promise<void>(() => undefined) };
      const bekci = (kova: string) => ({
        cagir: async () => ({ tamam: false as const, sebep: "ayristirma" as const }),
        durum: async (): Promise<BekciDurumu> => {
          if (d.durumsuz.has(kova)) throw new Error("bekçi yok");
          const durum: KanaryaSonucu["durum"] = d.bozuk.has(kova) ? "bozuk" : "saglikli";
          const zaman = istanbulZamani(d.olcum ?? d.simdi - 3_600_000);
          return { devre: "kapali", son_kanarya: { [kova]: { kaynak: kova, zaman, durum, toplam: 5 } } };
        },
      });
      await arizalariYenile({ ...d.env, ...ek } as Env, { manifestler, bekci, saat });
    },
    kayit: (): ArizaKaydi => JSON.parse(kv.veri.get(ARIZA_ANAHTARI)!) as ArizaKaydi,
    kodlar: (): string[] => d.kayit().arizalar.filter((a) => a.tur === "ariza").map((a) => a.kod),
    ertesi: () => void (d.simdi += GUN_MS),
  };
  return d;
}

beforeEach(() => {
  arizaBelleginiBosalt();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("gürültü kuralı", () => {
  test("ilk gün susar, ertesi gün hâlâ duruyorsa söyler, düzelince siler", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
    expect(d.kayit().dusen).toEqual({ "kaynak:kaynak_01": "2027-01-10" });
    d.ertesi();
    await d.yenile();
    expect(d.kayit().arizalar).toEqual([expect.objectContaining({ kod: "kaynak", ilk_gun: "2027-01-10", tur: "ariza", ne: expect.stringContaining("kaynak_01") })]);
    d.bozuk.clear();
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
    expect(d.kayit().dusen).toEqual({});
  });

  test("aynı günün ikinci yenilemesi söylemez", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    await d.yenile();
    d.simdi += 3_600_000;
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
  });

  test("gece yenilemesi dünkü kanaryayı yeni ölçüm saymaz; kanarya yeniden düşerse söyler", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    d.olcum = d.simdi;
    await d.yenile();
    d.simdi += 18 * 3_600_000; // ertesi gün 03:20, ölçüm aynı
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
    d.simdi += 6 * 3_600_000;
    d.olcum = d.simdi;
    await d.yenile();
    expect(d.kodlar()).toEqual(["kaynak"]);
  });

  test("kanaryası hiç yenilenmeyen bozuk kaynak da sonunda söylenir", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    d.olcum = d.simdi;
    await d.yenile();
    d.ertesi();
    d.ertesi();
    await d.yenile();
    expect(d.kodlar()).toEqual(["kaynak"]);
  });

  test("10 kaynak aynı turda düşerse beklenmez; 9 kaynak bekler", async () => {
    const dokuz = dunya(12);
    dokuz.adlar.slice(0, 9).forEach((a) => dokuz.bozuk.add(a));
    await dokuz.yenile();
    expect(dokuz.kodlar()).toEqual([]);
    arizaBelleginiBosalt();
    const on = dunya(12);
    on.adlar.slice(0, 10).forEach((a) => on.bozuk.add(a));
    await on.yenile();
    expect(on.kodlar()).toEqual(["kaynak"]);
    expect(on.kayit().arizalar[0]!.ne).toBe("10 kaynak çalışmıyor (kaynak_00, kaynak_01, kaynak_02, kaynak_03, kaynak_04 ve 5 kaynak daha)");
  });

  test("kalem adlarını taşır; uygunsuz ad atılır; yönerge satırı değişmez", async () => {
    const d = dunya(12);
    d.adlar.slice(0, 10).forEach((a) => d.bozuk.add(a));
    await d.yenile();
    expect(d.kayit().arizalar[0]!.adlar).toEqual(d.adlar.slice(0, 10));
    arizaBelleginiBosalt();
    const satir = (await arizaNotu(d.kv as unknown as KVNamespace, d.simdi))!;
    expect(satir).toBe(`Sunucu notu (2027-01-10): ${d.kayit().arizalar[0]!.ne}. Kullanıcıya bir kez söyleyin; ayrıntı: kaynak_saglik().`);
    const karisik = dunya(2, ["iyi_1", "Kötü Ad"]);
    karisik.adlar.forEach((a) => karisik.bozuk.add(a));
    await karisik.yenile();
    karisik.ertesi();
    await karisik.yenile();
    expect(karisik.kayit().arizalar[0]!.adlar).toEqual(["iyi_1"]);
  });

  test("güncel olmayan kanarya ertesi gün söylenir", async () => {
    const d = dunya(1);
    d.olcum = d.simdi - 2 * GUN_MS;
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
    d.ertesi();
    await d.yenile();
    expect(d.kodlar()).toEqual(["kanarya_eski"]);
  });

  test("metinlerde yalnız sabit cümleler ve kaynağın adı vardır: kanaryanın sebebi ve nedeni girmez", async () => {
    const d = dunya(1);
    d.bozuk.add("kaynak_00");
    await d.yenile();
    d.ertesi();
    await d.yenile();
    expect(JSON.stringify(d.kayit().arizalar)).not.toMatch(/ayristirma|http|:\/\//);
  });

  test("KV yoksa hiçbir şey yapılmaz; KV okunamazsa eski kayıt ezilmez", async () => {
    const d = dunya();
    await d.yenile({ KUNYE_KV: undefined } as never);
    expect(d.kv.veri.size).toBe(0);
    d.kv.veri.set(ARIZA_ANAHTARI, "eski");
    d.kv.okuma = "hata";
    await d.yenile();
    expect(d.kv.veri.get(ARIZA_ANAHTARI)).toBe("eski");
  });

  test("bozuk JSON'lu kayıt yok sayılır ve üzerine yazılır", async () => {
    const d = dunya();
    d.kv.veri.set(ARIZA_ANAHTARI, "{kesik");
    d.bozuk.add("kaynak_01");
    await d.yenile();
    expect(d.kayit().dusen).toEqual({ "kaynak:kaynak_01": "2027-01-10" });
  });
});

describe("sık sık düşen", () => {
  /** `gunler[i]` doğruysa o gün bozuk; her gün bir yenileme. */
  async function oynat(d: ReturnType<typeof dunya>, gunler: string): Promise<string[]> {
    const sonuc: string[] = [];
    for (const g of gunler) {
      d.bozuk.clear();
      if (g === "x") d.bozuk.add("kaynak_01");
      await d.yenile();
      sonuc.push(d.kodlar().join("+"));
      d.ertesi();
    }
    return sonuc;
  }

  test("7 günde 3 ayrı gün düşen kaynak haber olur, son düşmeden 7 gün geçince çıkar", async () => {
    const d = dunya();
    const sonuc = await oynat(d, "x.x.x.......");
    expect(sonuc).toEqual(["", "", "", "", ...Array(7).fill("sik_kaynak"), ""]);
    expect(d.kayit().gunler).toEqual({});
  });

  /** 14 günlük takvim: o günün yenilemesinden sonra söylenen kod (`-`: hiçbiri). */
  test.each([
    ["üç gün art arda düşüp düzelen", "xxx...........", "- k k - - - - - - - - - - -"],
    ["altı gün art arda düşüp düzelen", "xxxxxx........", "- k k k k k - - - - - - - -"],
    ["iki ayrı uzun kesinti", "xxx.xxx.......", "- k k - - k k - - - - - - -"],
    ["üç ayrı kesinti", "xx.xx.xx......", "- k - - k - s k s s s s s s"],
  ])("14 gün: %s", async (_ad, gunler, beklenen) => {
    const d = dunya();
    const sonuc = await oynat(d, gunler);
    expect(sonuc.map((k) => (k === "" ? "-" : k === "kaynak" ? "k" : k === "sik_kaynak" ? "s" : k)).join(" ")).toBe(beklenen);
  });

  test("sözü «sık sık çalışmıyor» der", async () => {
    const d = dunya();
    await oynat(d, "x.x.x");
    expect(d.kayit().arizalar[0]).toMatchObject({ kod: "sik_kaynak", ne: "kaynak_01 kaynağı sık sık çalışmıyor", ilk_gun: "2027-01-10" });
  });

  test("7 günde 2 düşen söylenmez", async () => {
    const d = dunya();
    expect((await oynat(d, "x.x.....x.x")).join("")).toBe("");
  });

  test("aynı ölçüm iki yenilemede iki gün sayılmaz", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    d.olcum = d.simdi;
    await d.yenile();
    d.simdi += 18 * 3_600_000;
    await d.yenile();
    expect(d.kayit().gunler).toEqual({ "kaynak:kaynak_01": ["2027-01-10"] });
  });

  test("güncel olmayan kanarya için de sayılır", async () => {
    const d = dunya(1);
    for (let i = 0; i < 5; i++) {
      d.olcum = i % 2 === 0 ? d.simdi - 2 * GUN_MS : null;
      await d.yenile();
      d.ertesi();
    }
    expect(d.kayit().arizalar.map((a) => a.kod)).toEqual(["sik_kanarya_eski"]);
  });
});

describe("durumu okunamayan kaynak", () => {
  test("«çalışmıyor» denmez; 10 kaynak kuralına sayılmaz; ertesi gün söylenir", async () => {
    const d = dunya(12);
    d.durumsuz = new Set(d.adlar.slice(0, 11));
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
    d.ertesi();
    await d.yenile();
    expect(d.kayit().arizalar).toEqual([expect.objectContaining({ kod: "durum_okunamadi", ne: "11 kaynağın durumu okunamıyor (kaynak_00, kaynak_01, kaynak_02, kaynak_03, kaynak_04 ve 6 kaynak daha)" })]);
  });

  test("durumu okunamayan kaynağın önceki arızası «düzeldi» sayılmaz", async () => {
    const d = dunya();
    d.bozuk.add("kaynak_01");
    await d.yenile();
    d.ertesi();
    await d.yenile();
    d.durumsuz = new Set(["kaynak_01"]);
    await d.yenile();
    expect(d.kodlar()).toEqual(["kaynak"]);
  });
});

describe("bildirim defteri", () => {
  const proje = (o: { gazete?: boolean; sessiz?: boolean }) => ({ proje: "gizli-proje-adi", gazete: { takip_calismiyor: o.gazete ?? false }, github: { sessiz: o.sessiz ?? false } });
  const bagla = (veri: () => unknown) => ({ BILDIRIM: { cagir: async (islem: string) => (islem === "durum" ? veri() : null) } }) as unknown as Partial<Env>;

  test("duran gazete takibi ve susan GitHub işi ertesi gün girer; proje adı girmez", async () => {
    const d = dunya();
    const env = bagla(() => ({ tamam: true, veri: { projeler: [proje({ gazete: true }), proje({ sessiz: true })] } }));
    await d.yenile(env);
    expect(d.kodlar()).toEqual([]);
    d.ertesi();
    await d.yenile(env);
    expect(d.kodlar().sort()).toEqual(["gazete_duran", "github_susan"]);
    expect(d.kv.veri.get(ARIZA_ANAHTARI)).not.toContain("gizli-proje-adi");
  });

  test("defter yanıt vermezse önceki bulgu silinmez; 10 saniyede bırakılır", async () => {
    const d = dunya();
    const env = bagla(() => ({ tamam: true, veri: { projeler: [proje({ sessiz: true })] } }));
    await d.yenile(env);
    d.ertesi();
    await d.yenile(env);
    await d.yenile(bagla(() => ({ tamam: false, neden: "ic_hata" })));
    expect(d.kodlar()).toEqual(["github_susan"]);
    vi.useFakeTimers();
    const is = d.yenile({ BILDIRIM: { cagir: () => new Promise(() => undefined) } } as never);
    await vi.advanceTimersByTimeAsync(BILDIRIM_SINIRI_MS);
    await is;
    expect(d.kodlar()).toEqual(["github_susan"]);
  });

  test("bağ yoksa hiçbir şey söylenmez", async () => {
    const d = dunya();
    await d.yenile();
    d.ertesi();
    await d.yenile();
    expect(d.kodlar()).toEqual([]);
  });

  test("bağ var ama yanıt vermiyorsa ertesi gün söylenir", async () => {
    const d = dunya();
    const env = bagla(() => ({ tamam: false, neden: "ic_hata" }));
    await d.yenile(env);
    expect(d.kodlar()).toEqual([]);
    d.ertesi();
    await d.yenile(env);
    expect(d.kayit().arizalar).toEqual([expect.objectContaining({ kod: "bildirim_okunamadi", ne: "Mevzuat takip sunucusu yanıt vermiyor" })]);
  });
});

describe("okuma ve yönerge satırı", () => {
  const ariza = (kod: string, ne: string): Ariza => ({ kod, ne, ne_yapmali: "Bakın.", ilk_gun: "2027-01-09", tur: "ariza" });
  const yaz = (kv: SahteKv, arizalar: Ariza[], zaman = BAS): void => void kv.veri.set(ARIZA_ANAHTARI, JSON.stringify({ zaman: new Date(zaman).toISOString(), dusen: {}, arizalar }));
  const oku = (kv: SahteKv, simdi = BAS) => (arizaBelleginiBosalt(), arizalariOku(kv as unknown as KVNamespace, simdi));

  test("kayıt yoksa arıza değildir; satır yok", async () => {
    const kv = new SahteKv();
    expect(await oku(kv)).toEqual({ gun: "2027-01-10", arizalar: [] });
    expect(await arizaNotu(kv as unknown as KVNamespace, BAS)).toBeNull();
    expect(await arizaNotu(undefined, BAS)).toBeNull();
  });

  test("36 saatten eski kayıt tek arıza üretir: günlük denetim çalışmıyor", async () => {
    const kv = new SahteKv();
    yaz(kv, [ariza("kaynak", "A")], BAS - 36 * 3_600_000);
    expect((await oku(kv))!.arizalar).toEqual([ariza("kaynak", "A")]);
    yaz(kv, [ariza("kaynak", "A")], BAS - 36 * 3_600_000 - 1);
    expect((await oku(kv))!.arizalar).toEqual([expect.objectContaining({ kod: "denetim_calismiyor", ne: expect.stringContaining("Günlük denetim çalışmıyor") })]);
  });

  test("bayat kayıtta hatırlatmalar kalır", async () => {
    const kv = new SahteKv();
    const hatirlatma: Ariza = { ...ariza("aym_iptali", "H"), tur: "hatirlatma" };
    yaz(kv, [ariza("kaynak", "A"), hatirlatma], BAS - 40 * 3_600_000);
    expect((await oku(kv))!.arizalar.map((a) => a.kod)).toEqual(["denetim_calismiyor", "aym_iptali"]);
  });

  test("en çok iki arıza, en çok 300 karakter; kaynak_saglik'a yönlendirir", async () => {
    const kv = new SahteKv();
    yaz(kv, [ariza("a", "Birinci " + "x".repeat(400)), ariza("b", "İkinci " + "y".repeat(400)), ariza("c", "Üçüncü")]);
    arizaBelleginiBosalt();
    const satir = (await arizaNotu(kv as unknown as KVNamespace, BAS))!;
    expect(satir.length).toBeLessThanOrEqual(300);
    expect(satir).toMatch(/^Sunucu notu \(2027-01-10\): Birinci .*İkinci .*\. Kullanıcıya bir kez söyleyin; ayrıntı: kaynak_saglik\(\)\.$/);
    expect(satir).not.toContain("Üçüncü");
    expect(satir).not.toContain("\n");
  });

  test("satır yönergenin ikinci satırı olur", () => {
    expect(yonergeyeEkle("bir\niki", "NOT")).toBe("bir\nNOT\niki");
    expect(yonergeyeEkle("bir\niki", null)).toBe("bir\niki");
  });

  test("askıdaki KV 500 ms'de bırakılır: satır yok", async () => {
    vi.useFakeTimers();
    const kv = new SahteKv();
    kv.okuma = "askida";
    let sonuc: string | null | undefined;
    void arizaNotu(kv as unknown as KVNamespace, BAS).then((s) => (sonuc = s));
    await vi.advanceTimersByTimeAsync(OKUMA_SINIRI_MS - 1);
    expect(sonuc).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(sonuc).toBeNull();
    expect(OKUMA_SINIRI_MS).toBe(500);
  });

  test("okuma hatası ve bozuk kayıt: satır yok, okunamadığı bilinir", async () => {
    const kv = new SahteKv();
    for (const bozuk of ["{kesik", '{"zaman":1}', '{"zaman":"dün","dusen":{},"arizalar":[]}']) {
      kv.veri.set(ARIZA_ANAHTARI, bozuk);
      expect(await oku(kv)).toBeNull();
    }
    kv.okuma = "hata";
    expect(await oku(kv)).toBeNull();
  });

  test("60 saniye bellekte tutulur", async () => {
    arizaBelleginiBosalt();
    const kv = new SahteKv();
    for (const simdi of [BAS, BAS + 59_000]) await arizalariOku(kv as unknown as KVNamespace, simdi);
    expect(kv.okumaSayisi).toBe(1);
    await arizalariOku(kv as unknown as KVNamespace, BAS + 61_000);
    expect(kv.okumaSayisi).toBe(2);
  });
});

describe("kaynak_saglik notları", () => {
  const ctx = (kv: SahteKv) => ({ env: { KUNYE_KV: kv } as unknown as Env, manifestler: { kaynaklar: {} }, saat: { simdi: () => BAS, bekle: async () => undefined } });
  const kayit = JSON.stringify({ zaman: new Date(BAS).toISOString(), dusen: {}, arizalar: [{ kod: "kaynak", ne: "A çalışmıyor", ne_yapmali: "Bakın.", ilk_gun: "2027-01-09", tur: "ariza" }] });

  test("özetin ilk notu arıza kaydıdır; öbür görünümlerde yoktur; okunamazsa söylenir", async () => {
    const kv = new SahteKv();
    kv.veri.set(ARIZA_ANAHTARI, kayit);
    expect((await kaynakSaglikZarfi(ctx(kv), {})).sorgu_yorumu.notlar[0]).toBe("Arıza (ilk gün 2027-01-09): A çalışmıyor. Bakın.");
    expect((await kaynakSaglikZarfi(ctx(kv), { kaynak: "hepsi" })).sorgu_yorumu.notlar.join()).not.toContain("Arıza (");
    arizaBelleginiBosalt();
    kv.okuma = "hata";
    expect((await kaynakSaglikZarfi(ctx(kv), {})).sorgu_yorumu.notlar).toContain("Arıza kaydı okunamadı.");
  });
});

describe("bakım takvimi", () => {
  const is = { kod: "x", gun: "2027-03-02", once_gun: 45, ne: "İptal yürürlüğe giriyor", ne_yapmali: "Güncelleyin." };
  const soz = (bugun: string) => hatirlatmalar(bugun, [is]).map((a) => a.ne);

  test("45 gün önce başlar, gününde söyler, geçince «geçti» diye kalır", () => {
    expect(soz("2027-01-15")).toEqual([]);
    expect(soz("2027-01-16")).toEqual(["İptal yürürlüğe giriyor: 2027-03-02 (45 gün kaldı)"]);
    expect(soz("2027-03-02")).toEqual(["İptal yürürlüğe giriyor: 2027-03-02 (bugün)"]);
    expect(soz("2027-03-03")).toEqual(["İptal yürürlüğe giriyor: 2027-03-02 (günü geçti)"]);
    expect(hatirlatmalar("2027-03-03", [is])[0]).toMatchObject({ kod: "x", tur: "hatirlatma", ilk_gun: "2027-01-16" });
  });

  test("gününde söylenen iş önceden söylenmez", () => {
    const kasim = bakimTakvimi().find((i) => i.kod === "ceza_tebligleri")!;
    expect(hatirlatmalar("2027-10-31", [kasim])).toEqual([]);
    expect(hatirlatmalar("2027-11-01", [kasim])).toHaveLength(1);
  });

  test("elle yazılan günler; doğrulamanın son günü veriden türetilir", () => {
    const isler = Object.fromEntries(bakimTakvimi().map((i) => [i.kod, [i.gun, i.once_gun]]));
    expect(isler).toEqual({
      aym_iptali: ["2027-03-02", 45],
      node22: ["2027-04-30", 45],
      dogrulama: ["2027-06-13", 45],
      ceza_tebligleri: ["2027-11-01", 0],
      bayram_gunleri: ["2027-12-31", 45],
      ara_sertifika: ["2029-06-23", 90],
    });
  });

  test("yenileme hatırlatmayı kayda koyar ve arıza saymaz", async () => {
    const d = dunya();
    d.simdi = Date.UTC(2027, 0, 16, 6, 20);
    await d.yenile();
    expect(d.kayit().arizalar).toEqual([expect.objectContaining({ kod: "aym_iptali", tur: "hatirlatma" })]);
    expect(d.kayit().dusen).toEqual({});
  });
});

describe("zamanlanmış işler", () => {
  test.each([
    ["kanarya turu", KANARYA_CRONU],
    ["gece adımı", GECE_CRONU],
  ])("%s sonunda kayıt yazılır", async (_ad, cron) => {
    const d = dunya(1);
    const saat: Saat = { simdi: () => BAS, bekle: async () => undefined };
    const bekci = () => ({ cagir: async () => ({ tamam: false as const, sebep: "ayristirma" as const }), durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) });
    const bekleyenler: Promise<unknown>[] = [];
    const ctx = { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s) } as unknown as ExecutionContext;
    await zamanlanmisKur({ manifestler: { kaynaklar: {} } as never, bekci, saat })({ cron } as ScheduledController, d.env, ctx);
    await Promise.all(bekleyenler);
    expect(d.kayit().zaman).toBe(new Date(BAS).toISOString());
  });
});
