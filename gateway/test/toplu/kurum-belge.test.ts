// `toplu_sorgu` ile listesi canlı okunan kurumlar (Tur 13, Görev 8; Tur 17, Görev 7): bülten taraması işin payını ve süresini aşmaz, bitmeyen tarama «sonuç yok» demez. Düz Node, ağ yok (`duzen.ts`); bültenler sentetiktir.
// Manifest gerçektir, yalnız kurumların `durum`u burada açıkça yazılır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BULTEN_TARAMA } from "../../src/araclar/kurum-belge";
import { BULTEN_400 } from "../../src/bekci-reddi";
import { bultenMetni, type BultenBolumu } from "../../src/kaynak/bulten";
import { reklamBulteni } from "../../src/kaynak/reklam-bulteni";
import { LISTE_ISTEGI_AZAMI } from "../../src/kurum-getir";
import { LISTE_KURUMLARI, listeAyari, type ListeKurumu } from "../../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../../src/manifestler";
import type { KurumBelgesi } from "../../src/tipler";
import { aramaCoz, belgeCoz } from "../../src/toplu/coz";
import { BULTEN_PAYI, ISTEK_PAYI, payKur } from "../../src/toplu/pay";
import { topluYurut } from "../../src/toplu/yurut";
import type { Zarf } from "../../src/zarf";
import { arama, belge, denetle, dokumu, duzen, hata, kararKunyesi, nefes, satiri, satirlari, type Duzen } from "./duzen";
import "../yardimci/reklam-metni";

type Json = any;
const acik = (spkMetni: "yok" | "izinli_bolumler" = "yok"): Manifestler => {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; genel_adaptor: { metin: string } }> };
  for (const kurum of ["reklam", "rekabet", "spk"]) m.kaynaklar[kurum]!.durum = "aktif";
  m.kaynaklar["spk"]!.genel_adaptor.metin = spkMetni;
  return m as unknown as Manifestler;
};
const ACIK = acik();

const bulten = (kurum: "reklam" | "spk", sayi: string, tarih = "2026-10-08"): KurumBelgesi => ({
  tip: "kurum_belgesi",
  kaynak: kurum,
  kimlik: `${kurum}:${sayi.replace("/", "-")}`,
  kurum: kurum === "reklam" ? "Reklam Kurulu" : "Sermaye Piyasası Kurulu",
  tur: "BULTEN",
  sayi,
  tarih,
  baslik: `${sayi} sayılı bülten`,
  metin_durumu: kurum === "reklam" ? "acilabilir" : "verilmiyor",
  resmi_link: `https://${kurum}.invalid/${sayi}.pdf`,
  tr_uri: `tr://kurul/${kurum}/${sayi.replace("/", "-")}`,
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
});
const inen = (bas: number, son: number): number[] => Array.from({ length: bas - son + 1 }, (_, i) => bas - i);
const GIDA: BultenBolumu = { baslik: "2026/1 · Örnek Ticaret A.Ş. · gıda takviyesi", govde: "Sentetik gerekçe." };
const KOZMETIK: BultenBolumu = { baslik: "2026/2 · Örnek Ticaret A.Ş. · kozmetik ürün", govde: "Sentetik gerekçe." };

/** 374–360 sayılı bültenler; yalnız `gidali` olanlar gıda kararı taşır, kozmetik kararı hepsinde vardır. */
function reklamDuzeni(gidali: readonly string[] = ["374"]): Duzen {
  const d = duzen();
  d.ctx.manifestler = ACIK;
  d.bekci
    .yanit("reklam/ara", arama(inen(374, 360).map((n) => bulten("reklam", String(n), n >= 373 ? "2026-10-08" : "2026-03-08"))))
    .yanit("reklam/getir", ({ govde }) => belge(bultenMetni(gidali.includes((govde as { sayi: string }).sayi) ? [KOZMETIK, GIDA] : [KOZMETIK])));
  return d;
}
const okunan = (d: Duzen): string[] => d.bekci.giden.filter(({ istek }) => istek.islem === "getir").map(({ istek }) => (istek.govde as { sayi: string }).sayi);
const isi = (ad: string, girdi: Json): Json => ({ ad, arac: "kurum_karari_ara", girdi });

async function kos(d: Duzen, g: Json): Promise<Zarf> {
  const z = await topluYurut(d.ctx, g);
  denetle(z, g);
  expect(d.bekci.giden.length).toBeLessThanOrEqual(ISTEK_PAYI);
  expect(okunan(d).length).toBeLessThanOrEqual(BULTEN_PAYI);
  expect(new Set(okunan(d)).size).toBe(okunan(d).length); // hiçbir bülten iki kez okunmaz
  return z;
}

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("çözme", () => {
  const ihtiyaci = (girdi: Json, m = ACIK) => {
    const is = aramaCoz("kurum_karari_ara", girdi, m);
    return is.tamam ? [is.ihtiyac.toplam, is.kovalar] : is.aciklama;
  };

  test("arama payı tablodaki istek sayısıdır, kova manifesttendir", () => {
    expect(ihtiyaci({ kurum: "reklam" })).toEqual([1, ["ticaret"]]);
    expect(ihtiyaci({ kurum: "reklam", sorgu: "374" })).toEqual([1, ["ticaret"]]);
    expect(ihtiyaci({ kurum: "reklam", sorgu: "gıda takviyesi" })).toEqual([1 + BULTEN_TARAMA, ["ticaret"]]);
    expect(ihtiyaci({ kurum: "rekabet" })).toEqual([1, ["rekabet"]]);
    expect(ihtiyaci({ kurum: "rekabet", sorgu: "gıda" })).toEqual([2, ["rekabet"]]);
    expect(ihtiyaci({ kurum: "rekabet", sorgu: "gıda", sayfa: 2 })).toEqual([3, ["rekabet"]]);
    expect(ihtiyaci({ kurum: "rekabet", sorgu: "bilgi değişimi" })).toEqual([3, ["rekabet"]]); // tam ifade, sözcükler, başlık
    expect(ihtiyaci({ kurum: "rekabet", sorgu: "bilgi değişimi", sayfa: 2 })).toEqual([3, ["rekabet"]]);
    expect(ihtiyaci({ kurum: "spk", sorgu: "halka arz" })).toEqual([1, ["spk"]]); // metin: yok, liste döner
    expect(ihtiyaci({ kurum: "spk", sayfa: 2 })).toEqual([2, ["spk"]]);
    expect(ihtiyaci({ kurum: "spk", sayfa: 2, tarih_bitis: "2026-10-01" })).toEqual([1, ["spk"]]);
    expect(ihtiyaci({ kurum: "spk", sorgu: "halka arz" }, acik("izinli_bolumler"))).toEqual([1 + BULTEN_TARAMA, ["spk"]]);
    for (const ek of [{}, { sayfa: 2 }, { tarih_bitis: "2026-10-01" }]) expect(ihtiyaci({ kurum: "spk", sorgu: "2026/40", ...ek }), JSON.stringify(ek)).toEqual([LISTE_ISTEGI_AZAMI, ["spk"]]); // numaranın sayfası aranır
    const kapali = structuredClone(ACIK) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar["reklam"]!.durum = "olculecek";
    expect(ihtiyaci({ kurum: "reklam", sorgu: "gıda" }, kapali as unknown as Manifestler)).toEqual([0, []]); // kapalı kuruma istek gitmez
  });

  test("belge kendi kovasından istenir", () => {
    for (const [oge, kova] of [
      [{ kimlik: "reklam:374" }, "ticaret"],
      [{ tr_uri: "tr://kurul/reklam/374" }, "ticaret"],
      [{ kimlik: "rekabet:26-32-939-397" }, "rekabet"],
      [{ tr_uri: "tr://kurul/spk/2026-92" }, "spk"],
      [{ tr_uri: "tr://kurul/kvkk/2024-2196" }, "kvkk"],
    ] as const) {
      expect(belgeCoz({ ad: "b1", ...oge }, ACIK), JSON.stringify(oge)).toMatchObject({ tamam: true, arac: "karar_getir", ihtiyac: { karar: 0 }, kovalar: [kova] });
    }
  });
});

describe("yürütme", () => {
  test("SPK'da numaranın sayfası aranırken siteye giden istek işin payını aşmaz", async () => {
    const tam = inen(92, 1);
    const eksikli = tam.filter((n) => n < 33 || n > 62); // 30 numara atlanmış: hesap ileri kaçar
    const siteler: [string, (sayfa: number) => number[]][] = [
      ["tam", (s) => tam.slice((s - 1) * 30, s * 30)],
      ["eksikli", (s) => eksikli.slice((s - 1) * 30, s * 30)],
      ["sayfa numarasını yok sayan", () => tam.slice(0, 30)],
    ];
    const gidenler: number[] = [];
    for (const [ad, sayfasi] of siteler)
      for (const no of ["2026/92", "2026/40", "SPK 2026/32", "2026/3", "2026/200"]) {
        const d = duzen();
        d.ctx.manifestler = ACIK;
        d.bekci.yanit("spk/ara", ({ govde }) => {
          const satirlar = sayfasi((govde as { sayfa?: number }).sayfa ?? 1).map((n) => bulten("spk", `2026/${n}`));
          return satirlar.length === 0 ? hata("http_400", "sayfa_toplamin_otesinde") : arama(satirlar, satirlar.length, satirlar.length === 30 ? ["sonuc_tavani_kesildi"] : []);
        });
        const girdi = { kurum: "spk", sorgu: no };
        await kos(d, { aramalar: [isi("s", girdi)] });
        const is = aramaCoz("kurum_karari_ara", girdi, ACIK);
        expect(d.bekci.giden.length, `${ad} ${no}`).toBeLessThanOrEqual(is.tamam ? is.ihtiyac.toplam : 0);
        gidenler.push(d.bekci.giden.length);
      }
    expect(Math.max(...gidenler)).toBe(LISTE_ISTEGI_AZAMI); // pay boşuna ayrılmaz
  });

  test("bülten satırda kayıttır: eşleşen başlıkları, bakılan bültenleri ve gizlilik uyarısı yazar", async () => {
    const d = reklamDuzeni();
    d.bekci.yanit("spk/ara", arama([bulten("spk", "2026/92")]));
    const z = await kos(d, { aramalar: [isi("r", { kurum: "reklam", sorgu: "gıda takviyesi" }), isi("s", { kurum: "spk", sorgu: "halka arz" })] });
    expect(satiri(z, "r")).toMatchObject({ kosu: "tam", durum: "sonuc_var", gosterilen: 1, kayitlar: [{ kimlik: "reklam:374", eslesen_bolumler: [GIDA.baslik] }] });
    expect(satiri(z, "r").notlar.join("\n")).toContain("arandı: 374, 373, 372. Daha eskileri için sayfa: 2.");
    expect(z.uyari).toContain("ucuncu_kisi_adi_kalabilir");
    expect(satiri(z, "s")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik: "spk:2026-92" }] });
    expect(z.kalanlar).toBeNull();
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("aynı bülten iki aramada ve belgede bir kez okunur", async () => {
    const d = reklamDuzeni();
    const z = await kos(d, { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" }), isi("b", { kurum: "reklam", sorgu: "kozmetik" })], belgeler: [{ ad: "c", kimlik: "reklam:374", sorgu: "gıda" }] });
    expect(okunan(d)).toEqual(["374", "373", "372"]);
    expect(satirlari(z).map((s) => [s.ad, s.kosu, s.gosterilen])).toEqual([["a", "tam", 1], ["b", "tam", 3], ["c", "tam", 0]]);
    expect(z.belgeler[0]!.metin).toBe(bultenMetni([GIDA]));
    expect(z.kalanlar).toBeNull();
  });

  test("bülten payı biterse sığmayan iş kalanlardadır, «sonuç yok» denmez", async () => {
    const d = reklamDuzeni([]);
    const g = { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" }), isi("b", { kurum: "reklam", sorgu: "gıda", sayfa: 2 })], belgeler: [{ ad: "c", kimlik: "reklam:365" }, { ad: "e", kimlik: "reklam:373" }] };
    const z = await kos(d, g);
    expect(okunan(d)).toEqual(["374", "373", "372"]);
    expect(satirlari(z).map((s) => s.ad)).toEqual(["a", "e"]); // 373 okunmuştu
    expect(z.kalanlar).toEqual({ aramalar: [g.aramalar[1]], belgeler: [g.belgeler[0]] });
    expect(z.dokum).toMatchObject({ tam: 2, yapilamayan: 2 });
    for (const ad of ["b", "c"]) expect(dokumu(z)).not.toMatch(new RegExp(`${ad}: koştu`));
  });

  test("payın yettiği kadarı okunan arama yarımdır: eşleşme varsa kaydı durur, yoksa iş yapılamamıştır", async () => {
    const girdiler = [isi("yeni", { kurum: "reklam", sorgu: "gıda", tarih_baslangic: "2026-10-01" }), isi("eski", { kurum: "reklam", sorgu: "gıda", tarih_bitis: "2026-09-30" })];
    const eslesen = reklamDuzeni(["372"]);
    const z = await kos(eslesen, { aramalar: girdiler });
    expect(okunan(eslesen)).toEqual(["374", "373", "372"]);
    expect(satiri(z, "eski")).toMatchObject({ kosu: "yarim", neden: "istek_payi", kayitlar: [{ kimlik: "reklam:372" }] });
    expect(satiri(z, "eski").notlar.join("\n")).toContain("371, 370 okunmadı");
    expect(z.kalanlar).toEqual({ aramalar: [girdiler[1]] });

    const bos = reklamDuzeni([]);
    const y = await kos(bos, { aramalar: girdiler });
    expect([y.durum, y.dokum!.yapilamayan]).toEqual(["kaynak_erisilemedi", 1]);
    expect(y.kalanlar).toEqual({ aramalar: [girdiler[1]] });
  });

  test("süre biterse iş yarımdır ve kalanlardadır; eşleşme yoksa da «sonuç yok» denmez", async () => {
    for (const [gidali, beklenen] of [[["374"], ["yarim", 1, 0]], [[], [undefined, 0, 1]]] as const) {
      const d = reklamDuzeni(gidali);
      d.bekci.yanit("reklam/getir", ({ govde }) => {
        d.saat.now += 21_000; // kalan 24 sn: yeni bülten açılmaz
        return belge(bultenMetni(gidali.some((n) => n === (govde as { sayi: string }).sayi) ? [GIDA] : [KOZMETIK]));
      });
      const g = { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" })] };
      const z = await kos(d, g);
      expect(okunan(d)).toEqual(["374"]);
      expect([satiri(z, "a")?.kosu, z.dokum!.yarim, z.dokum!.yapilamayan]).toEqual(beklenen);
      expect(z.durum).not.toBe("sonuc_yok");
      expect(z.kalanlar).toEqual(g);
      expect(dokumu(z)).toMatch(/süre/);
    }
  });

  test("okunamayan bülten payı tüketir ama aramayı durdurmaz; yeniden göndermek işe yaramaz", async () => {
    const d = reklamDuzeni([]);
    d.bekci.yanit("reklam/getir", ({ govde }) => ((govde as { sayi: string }).sayi === "373" ? hata("pdf_donusturulemedi") : belge(bultenMetni([KOZMETIK]))));
    const z = await kos(d, { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" }), isi("b", { kurum: "reklam", sorgu: "kozmetik" })] });
    expect(okunan(d)).toEqual(["374", "373", "372"]); // düşen belge ikinci işte yeniden istenmez
    expect(satiri(z, "b")).toMatchObject({ gosterilen: 2 });
    expect(z.durum).toBe("sonuc_var");
  });

  test("bu çağrıda okunmuş bülten süre azalınca da kullanılır", async () => {
    const d = reklamDuzeni(["374", "373"]);
    d.kv.getWithMetadata = async () => ({ value: null, metadata: null }); // önbelleğe yazılan henüz görünmüyor
    d.bekci.yanit("reklam/getir", ({ govde }) => {
      d.saat.now += 7_000;
      return belge(bultenMetni(["374", "373"].includes((govde as { sayi: string }).sayi) ? [KOZMETIK, GIDA] : [KOZMETIK]));
    });
    const z = await kos(d, { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" }), isi("b", { kurum: "reklam", sorgu: "kozmetik" })] });
    expect(satirlari(z).map((s) => [s.ad, s.kosu, s.gosterilen])).toEqual([["a", "tam", 2], ["b", "tam", 3]]);
    expect(z.kalanlar).toBeNull();
  });

  describe("metni verilmeyen ya da okunamayan belge", () => {
    const VERILMIYOR = "metni verilmiyor, resmî bağlantısı satırında.";
    const OKUNAMADI = "metni okunamadı, resmî bağlantısı satırında.";
    const spkDuzeni = (): Duzen => {
      const d = reklamDuzeni();
      d.bekci.yanit("spk/ara", arama(inen(92, 63).map((n) => bulten("spk", `2026/${n}`)), 30, ["sonuc_tavani_kesildi"]));
      return d;
    };

    test("künyesi satırın kaydıdır; dosyası okunamayan bültende de öyledir", async () => {
      const d = spkDuzeni();
      d.bekci.yanit("reklam/getir", ({ govde }) => ((govde as { sayi: string }).sayi === "373" ? hata("pdf_donusturulemedi") : belge(bultenMetni([GIDA]))));
      const z = await kos(d, { belgeler: [{ ad: "s", kimlik: "spk:2026-92" }, { ad: "r", kimlik: "reklam:373" }, { ad: "t", kimlik: "reklam:374", depth: "full" }] });
      expect(z.dokum!.satirlar).toEqual(expect.arrayContaining([`s: ${VERILMIYOR}`, `r: ${OKUNAMADI}`]));
      expect(satirlari(z).map((s) => [s.ad, s.kosu, s.gosterilen, s.belge_sirasi])).toEqual([["s", "tam", 1, null], ["r", "tam", 1, null], ["t", "tam", 0, 0]]);
      expect(satiri(z, "s").kayitlar).toMatchObject([{ kimlik: "spk:2026-92", metin_durumu: "verilmiyor", resmi_link: "https://spk.invalid/2026/92.pdf" }]);
      expect(satiri(z, "r").kayitlar).toMatchObject([{ kimlik: "reklam:373", metin_durumu: "okunamadi", resmi_link: "https://reklam.invalid/373.pdf" }]);
      expect([z.durum, z.kalanlar, z.uyari.includes("toplu_eksik")]).toEqual(["sonuc_var", null, false]);
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
    });

    test("aynı belgeyi isteyen ikinci iş aslını söyler, künyeyi yinelemez", async () => {
      const z = await kos(spkDuzeni(), { belgeler: [{ ad: "s", kimlik: "spk:2026-92" }, { ad: "e", kimlik: "spk:2026-92" }] });
      expect(z.dokum!.satirlar).toEqual([`s: ${VERILMIYOR}`, "e: s ile aynı iş; sayıları toplamayın."]);
      expect(satiri(z, "e").kayitlar).toEqual([]);
      expect(z.kalanlar).toBeNull();
    });

    test("on belge tek listeyle biter: sayfası okunmuş bültenin künyesi istek payı bitince de gelir", async () => {
      const d = spkDuzeni();
      const g = { belgeler: inen(92, 83).map((n) => ({ ad: `s${n}`, kimlik: `spk:2026-${n}` })) };
      const z = await kos(d, g);
      expect(d.bekci.izler).toEqual(["spk/ara"]);
      expect(satirlari(z).map((s) => (s.kayitlar[0] as Json).kimlik)).toEqual(g.belgeler.map((b) => b.kimlik));
      expect(z.kalanlar).toBeNull();
      expect(z.dokum!.satirlar).toEqual([`s92, s91, s90, s89, s88, s87, s86, s85, s84, s83: ${VERILMIYOR}`]);
    });

    test("listesi alınamayan belgenin künyesi yoktur: yeniden gönderilir", async () => {
      const d = spkDuzeni();
      d.bekci.yanit("spk/ara", hata("http_503"));
      const g = { belgeler: [{ ad: "s", kimlik: "spk:2026-92" }] };
      const z = await kos(d, g);
      expect(z.dokum!.satirlar[0]).toBe("s: YAPILAMADI (kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz). Bu belgelerde «yok» denemez.");
      expect(z.kalanlar).toEqual(g);
    });
  });

  test("Rekabet kararı ve başka kaynaklar bülten payına girmez", async () => {
    const d = reklamDuzeni();
    d.bekci.yanit("rekabet/ara", arama([{ ...kararKunyesi({ daire: "3. Hukuk Dairesi", esas: "2024/1", karar: "2024/2" }), kaynak: "rekabet", kimlik: "rekabet:26-32-939-397", tr_uri: "tr://kurul/rekabet/26-32-939-397" }]));
    d.bekci.yanit("rekabet/getir", await belge("Sentetik karar metni."));
    const z = await topluYurut(d.ctx, { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" })], belgeler: [{ ad: "k", kimlik: "rekabet:26-32-939-397", depth: "full" }] } as Json);
    expect(d.bekci.izler.filter((i) => i.endsWith("/getir"))).toEqual(["reklam/getir", "reklam/getir", "reklam/getir", "rekabet/getir"]);
    expect(z.kalanlar).toBeNull();
  });
});

// Ajan `kalanlar`ı aynen geri yollar: iş sonlu çağrıda bitmeli, her çağrı kaynağa boş istek göndermemelidir.
describe("kalanlar yeniden yollanınca iş biter", () => {
  /** Çağrı başına giden istekler: bültenin sayısı, listenin `liste`si. Sekiz çağrıda bitmeyen iş testi düşürür. */
  async function bosalt(d: Duzen, g: Json): Promise<{ turlar: string[][]; son: Zarf }> {
    const turlar: string[][] = [];
    for (let kalan = g; ; ) {
      const once = d.bekci.giden.length;
      const son = await topluYurut(d.ctx, kalan);
      await nefes(1); // önbelleğin yazımı arka plandadır
      turlar.push(d.bekci.giden.slice(once).map(({ istek }) => (istek.govde as { sayi?: string }).sayi ?? "liste"));
      if (son.kalanlar === null) return { turlar, son };
      expect(turlar.length, dokumu(son)).toBeLessThan(8);
      kalan = son.kalanlar;
      d.saat.now += 180_000;
    }
  }
  /** `bozuk`: hep 400 veren bültenler. `gecici`: ilk istekte 500 veren. */
  function bozukDuzen(bozuk: readonly string[], bolum: BultenBolumu, gecici?: string): Duzen {
    const d = reklamDuzeni();
    let dustu = false;
    d.bekci.yanit("reklam/getir", ({ govde }) => {
      const { sayi } = govde as { sayi: string };
      if (sayi === gecici && !dustu) {
        dustu = true;
        return hata("http_500");
      }
      return bozuk.includes(sayi) ? hata("http_400") : belge(bultenMetni([bolum]));
    });
    return d;
  }
  const GIDA_ISI = { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" })] };

  test("hep 400 veren bir, iki ya da üç bülten: tek çağrı, her bülten bir kez istenir", async () => {
    for (const bozuk of [["373"], ["373", "372"], ["374", "373", "372"]]) {
      for (const bolum of [GIDA, KOZMETIK]) {
        const { turlar, son } = await bosalt(bozukDuzen(bozuk, bolum), GIDA_ISI);
        expect(turlar, bozuk.join()).toEqual([["liste", "374", "373", "372"]]);
        const okunanlar = ["374", "373", "372"].filter((n) => !bozuk.includes(n));
        expect(dokumu(son)).toContain(okunanlar.length === 0 ? "a: hiçbir bültenin metni okunamadı, konu aranmadı." : `a: yalnız ${okunanlar.join(", ")} sayılı`);
        expect(son.durum).not.toBe("sonuc_yok");
        for (const n of bozuk) expect(satiri(son, "a")?.notlar.join("\n") ?? son.sorgu_yorumu.notlar.join("\n")).toContain(`${n} okunamadı (http_400)`);
      }
    }
  });

  test("araya geçici 500 girerse yalnız kalan istenir", async () => {
    expect((await bosalt(bozukDuzen(["373", "372"], GIDA, "374"), GIDA_ISI)).turlar).toEqual([["liste", "374"], ["374", "373", "372"]]);
    expect((await bosalt(bozukDuzen(["373", "372"], GIDA, "372"), GIDA_ISI)).turlar).toEqual([["liste", "374", "373", "372"], ["373", "372"]]);
  });

  test("400 veren bültenin belgesi de bir kez istenir, notu doğru söyler", async () => {
    const { turlar, son } = await bosalt(bozukDuzen(["373"], GIDA), { ...GIDA_ISI, belgeler: [{ ad: "b", kimlik: "reklam:373" }] });
    expect(turlar).toEqual([["liste", "374", "373", "372"]]);
    expect(satiri(son, "b")).toMatchObject({ kosu: "yarim", neden: "kayit_gelmedi" });
    expect(satiri(son, "b").notlar.join("\n")).toContain(BULTEN_400);
    expect(JSON.stringify(son)).not.toContain("iki kez");
  });

  // Kanaryası bozuk ya da az önce engelleyen kaynaktan gelen saklanmaz: taşınan bültenin listesi her çağrıda yeniden istenir, dördüncü isteğe hiç sıra gelmezdi.
  test("bülten taşınmış, yenisi saklanamıyorsa taşınan atlanır, öbürleri okunur", async () => {
    for (const durum of [null, "kanarya", "engel"]) {
      const d = reklamDuzeni();
      await topluYurut(d.ctx, { aramalar: [isi("on", { kurum: "reklam" })] } as Json);
      await nefes(1);
      d.saat.now += 3_600_000;
      const YENI = "https://reklam.invalid/yeni.pdf";
      d.bekci
        .yanit("reklam/ara", arama([{ ...bulten("reklam", "374"), resmi_link: YENI }, ...inen(373, 360).map((n) => bulten("reklam", String(n)))]))
        .yanit("reklam/getir", ({ govde }) => ((govde as { sayi: string }).sayi === "374" && (govde as { adres: string }).adres !== YENI ? hata("http_404") : belge(bultenMetni([GIDA]))));
      const bozuk = () => (durum === "kanarya" ? { son_kanarya: { reklam: { durum: "bozuk" } } } : { son_kanarya: {}, son_engel_zamani: new Date(d.saat.now - 60_000).toISOString() });
      if (durum !== null) d.ctx.bekci = (kova) => ({ ...d.bekci.ucu(kova), durum: async () => ({ devre: "kapali", ...bozuk() }) as never });
      const { turlar, son } = await bosalt(d, GIDA_ISI);
      expect(turlar, String(durum)).toEqual(durum === null ? [["374", "liste", "374", "373"], ["372"]] : [["374", "373", "372"]]);
      expect(dokumu(son)).toContain(durum === null ? "yalnız 374, 373, 372 sayılı" : "yalnız 373, 372 sayılı");
    }
  });

  /** Rekabet'te tırnaklı metin, tırnaksız metin ve başlık araması ayrı listelerdir; istek başına 5 sn (kovanın aralığı). */
  function rekabetDuzeni(metinde: number, baslikta: number, sure = 5_000, ifadede = metinde): Duzen {
    const d = reklamDuzeni();
    d.bekci.yanit("rekabet/ara", ({ govde }) => {
      d.saat.now += sure;
      const { metin, sayfa = 1 } = govde as { metin?: string; sayfa?: number };
      const [on, sayi] = metin === undefined ? [30, baslikta] : metin.startsWith('"') ? [10, ifadede] : [20, metinde];
      const ogeler = inen(sayi, 1).slice((sayfa - 1) * 10, sayfa * 10);
      if (ogeler.length === 0 && sayfa > 1) return hata("http_400", "sayfa_toplamin_otesinde");
      return arama(ogeler.map((n) => ({ ...kararKunyesi({ daire: "3. Hukuk Dairesi", esas: "2024/1", karar: "2024/2" }), kaynak: "rekabet", kimlik: `rekabet:${on}-1-${n}-1`, tr_uri: `tr://kurul/rekabet/${on}-1-${n}-1` })), sayi);
    });
    return d;
  }
  const yediKonu = { aramalar: inen(7, 1).map((n) => isi(`k${n}`, { kurum: "rekabet", sorgu: `gıda${n}`, sayfa: 2 })) };
  const yediIfade = (sayfa: number) => ({ aramalar: inen(7, 1).map((n) => isi(`k${n}`, { kurum: "rekabet", sorgu: `bilgi değişimi${n}`, sayfa })) });
  const boylari = (turlar: string[][]): number[] => turlar.map((t) => t.length);

  test("yedi Rekabet konusunun 2. sayfası tek çağrı ve yedi istektir", async () => {
    const { turlar, son } = await bosalt(rekabetDuzeni(25, 25), yediKonu);
    expect(boylari(turlar)).toEqual([7]);
    expect(satirlari(son).map((s) => [s.kosu, (s.kayitlar[0] as Json).kimlik])).toEqual(inen(7, 1).map(() => ["tam", "rekabet:20-1-15-1"]));
  });

  test("metin araması sonuç vermeyen ya da sayfası olmayan konular da sonlu çağrıda biter", async () => {
    const baslikta = await bosalt(rekabetDuzeni(0, 25), yediKonu); // konu başına üç istek
    expect(boylari(baslikta.turlar)).toEqual([9, 9, 8, 3]); // çağrının 45 saniyesine dokuz istek sığar, iki konu biter
    const otesi = await bosalt(rekabetDuzeni(8, 25), yediKonu); // konu başına iki istek
    expect(boylari(otesi.turlar)).toEqual([9, 6]);
    expect(dokumu(otesi.son)).not.toMatch(/sonucu boş/);
  });

  test("birden çok sözcüklü yedi konu: tam ifade varsa konu başına bir istek; yoksa üçe kadar istekle sonlu çağrıda biter", async () => {
    for (const sayfa of [1, 2]) {
      const bulunan = await bosalt(rekabetDuzeni(90, 25, 5_000, 25), yediIfade(sayfa));
      expect(boylari(bulunan.turlar), String(sayfa)).toEqual([7]);
      expect(satirlari(bulunan.son).map((s) => [s.kosu, (s.kayitlar[0] as Json).kimlik])).toEqual(inen(7, 1).map(() => ["tam", `rekabet:10-1-${sayfa === 1 ? 25 : 15}-1`]));
    }
    const genis = await bosalt(rekabetDuzeni(25, 25, 5_000, 0), yediIfade(2)); // konu başına üç istek
    expect(boylari(genis.turlar)).toEqual([9, 9, 8, 3]);
    const son = satirlari(genis.son)[0]!;
    expect(son).toMatchObject({ kosu: "tam", uyari: ["sorgu_genisletildi"], kayitlar: [{ kimlik: "rekabet:20-1-15-1" }] });
    expect(son.notlar.join("\n")).toContain("tam ifade olarak bulunamadı; tırnaksız arandı: sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir");
    expect(dokumu(genis.son)).toContain("sorgu_genisletildi"); // ajan önce dökümü okur
  });

  test("istek 21 sn sürse de metinlerde bulunmayan konu aynı çağrıda başlıkta aranır", async () => {
    const { turlar, son } = await bosalt(rekabetDuzeni(0, 5, 21_000), { aramalar: [isi("a", { kurum: "rekabet", sorgu: "gıda" })] });
    expect(boylari(turlar)).toEqual([2]);
    expect(satiri(son, "a")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik: "rekabet:30-1-5-1" }] });
  });
});

// Yönerge ajana önce dökümü okutur: üç bültenlik tarama «sonucu boş» ya da «kaynakta 3» görünürse ajan bunu bütün kurumun sonucu sanır.
describe("neye bakıldığı", () => {
  const YOK_DENEMEZ = "Bu konularda «yok» denemez.";
  const spkListesi = (d: Duzen): void => void d.bekci.yanit("spk/ara", arama(inen(92, 63).map((n) => bulten("spk", `2026/${n}`)), 30, ["sonuc_tavani_kesildi"]));

  test("döküm taranan bültenleri ve konunun aranmadığını yazar; «sonucu boş» ve «kaynakta N» yazmaz", async () => {
    const d = reklamDuzeni([]);
    spkListesi(d);
    const z = await kos(d, {
      aramalar: [isi("r", { kurum: "reklam", sorgu: "gıda takviyesi" }), isi("k", { kurum: "reklam", sorgu: "kozmetik" }), isi("t", { kurum: "reklam", sorgu: "gıda", tarih_bitis: "2020-01-01" }), isi("s", { kurum: "spk", sorgu: "halka arz" })],
    });
    expect(z.dokum!.satirlar).toEqual(
      expect.arrayContaining([
        `r: yalnız 374, 373, 372 sayılı bültenlerde arandı, eşleşme çıkmadı. ${YOK_DENEMEZ}`,
        `k: yalnız 374, 373, 372 sayılı bültenlerde arandı. ${YOK_DENEMEZ}`,
        `t: tarih süzgecine uyan bülten gelmedi, konu aranmadı. ${YOK_DENEMEZ}`,
        `s: konu aranmadı, yalnız bülten listesi verildi. ${YOK_DENEMEZ}`,
      ]),
    );
    expect(dokumu(z)).not.toMatch(/sonucu boş|kaynakta/);
  });

  test("içeriksiz yanıtta iş notlarının ilki neye bakıldığıdır", async () => {
    const z = await kos(reklamDuzeni([]), { aramalar: [isi("r", { kurum: "reklam", sorgu: "gıda" })] });
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar[0]).toBe("r: reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373, 372. Daha eskileri için sayfa: 2.");
  });

  test("yanıt kısalırken önce karar başlıkları azalır; neye bakıldığını söyleyen not her satırda kalır", async () => {
    const konular = ["gıda", "kozmetik", "sağlık", "indirim", "örtülü", "çocuk"];
    const uzun = (boy: number): BultenBolumu[] =>
      konular.flatMap((k, i) => Array.from({ length: 12 }, (_, j) => ({ baslik: `2026/${i}${String(j).padStart(2, "0")} · Örnek Ticaret A.Ş. · ${k} ${"ürünlerine ilişkin sentetik tanıtım ".repeat(boy)}${j}`, govde: "Sentetik gerekçe." })));
    for (const boy of [4, 6, 18]) {
      const d = reklamDuzeni();
      d.bekci.yanit("reklam/getir", () => belge(bultenMetni(uzun(boy))));
      spkListesi(d);
      const z = await kos(d, { aramalar: [...konular.map((k, i) => isi(`r${i}`, { kurum: "reklam", sorgu: k })), isi("bos", { kurum: "reklam", sorgu: "sigorta" }), isi("s", { kurum: "spk", sorgu: "halka arz" })] });
      expect(z.uyari).toContain("yanit_kirpildi");
      expect(satirlari(z).map((s) => s.ad)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5", "bos", "s"]);
      for (const s of satirlari(z)) {
        expect(s.notlar[0], s.ad).toBe(s.ad === "s" ? "spk: bültenlerin metni verilmiyor; konu aranmadı" : "reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373, 372. Daha eskileri için sayfa: 2.");
        for (const k of s.kayitlar as Json[]) expect((k.eslesen_bolumler ?? []).length, s.ad).toBeLessThanOrEqual(3);
      }
      expect(satiri(z, "r0").notlar.join("\n")).toMatch(/yer yetmedi: 21 karar başlığı düştü; bu aramayı tek başına sorun/);
      expect(satiri(z, "r0").kayitlar).toHaveLength(3); // başlıklar azalınca künyeler sığar
      expect(satiri(z, "r0").notlar.join("\n").includes("kurum_karari_getir'e")).toBe(boy < 18); // uzun başlıklarda öbür notlar da düşer
      expect(dokumu(z)).not.toMatch(/sonucu boş|kaynakta/);
      expect(dokumu(z)).toContain("r0–r5: yalnız 374, 373, 372 sayılı bültenlerde arandı.");
      expect(dokumu(z)).toContain("s: konu aranmadı, yalnız bülten listesi verildi.");
      expect(satiri(z, "r0").notlar.join("\n")).not.toMatch(/ilk 10 başlık/); // satırda üç başlık kaldı
    }
  });

  test("SPK listesi gelmediyse verildi denmez", async () => {
    for (const [yanit, ek] of [[arama(inen(92, 63).map((n) => bulten("spk", `2026/${n}`)), 30, ["sonuc_tavani_kesildi"]), { tarih_bitis: "2026-01-02" }], [hata("http_404"), {}]] as const) {
      const d = duzen();
      d.ctx.manifestler = ACIK;
      d.bekci.yanit("spk/ara", yanit);
      const z = await kos(d, { aramalar: [isi("s", { kurum: "spk", sorgu: "halka arz", ...ek })] });
      expect(z.dokum!.satirlar).toContain(`s: konu aranmadı. ${YOK_DENEMEZ}`);
      expect(dokumu(z)).not.toContain("listesi verildi");
    }
  });
});

// Not kişi adını korur, bir işin değil çağrınındır: satırda dursaydı kısalan yanıtta ilk düşenlerden olurdu. Eşleşmeye bağlı değildir, yoksa gizlenen adı doğrulardı.
describe("üçüncü kişi ve gizlenen ad notu", () => {
  const sayisi = (z: Zarf): number => JSON.stringify(z).split("bunlar aranamaz").length - 1;
  const cagridaBirKez = (z: Zarf): void => {
    expect(sayisi(z)).toBe(1);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("reklam: kararların yalnız gerekçesi verilir;"))).toHaveLength(1);
  };
  const KONULAR = ["gıda", "kozmetik", "sağlık", "indirim", "örtülü", "çocuk", "ilaç", "turizm", "eğitim"];

  test("Reklam'a sorulan her çağrıda bir kez yazar: eşleşme olsun olmasın, yanıt kısalsın kısalmasın", async () => {
    for (const gidali of [["374"], []]) cagridaBirKez(await kos(reklamDuzeni(gidali), { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" }), isi("b", { kurum: "reklam", sorgu: "gıda", tarih_bitis: "2020-01-01" })] }));
    cagridaBirKez(await kos(reklamDuzeni(), { belgeler: [{ ad: "b", kimlik: "reklam:374" }] }));
    const dusen = reklamDuzeni();
    dusen.bekci.yanit("reklam/ara", hata("http_503"));
    cagridaBirKez(await kos(dusen, { aramalar: [isi("a", { kurum: "reklam", sorgu: "gıda" })] }));

    for (const boy of [2, 6, 18, 60]) {
      const d = reklamDuzeni();
      const bolumler = KONULAR.flatMap((k, i) => Array.from({ length: 12 }, (_, j) => ({ baslik: `2026/${i}${j} · Örnek Ticaret A.Ş. · ${k} ${"ürünlerine ilişkin sentetik tanıtım ".repeat(boy)}${j}`, govde: "Sentetik gerekçe." })));
      d.bekci.yanit("reklam/getir", () => belge(bultenMetni(bolumler)));
      const z = await kos(d, { aramalar: [isi("kisi", { kurum: "reklam", sorgu: "Uydurmacan Zırtapozoğlu" }), ...KONULAR.map((k, i) => isi(`k${i}`, { kurum: "reklam", sorgu: k }))] });
      expect(z.uyari).toContain("yanit_kirpildi");
      cagridaBirKez(z);
    }
  });

  test("Reklam'a sorulmayan çağrıda yazmaz", async () => {
    const d = reklamDuzeni();
    d.bekci.yanit("spk/ara", arama([bulten("spk", "2026/92")]));
    expect(sayisi(await kos(d, { aramalar: [isi("s", { kurum: "spk", sorgu: "halka arz" })] }))).toBe(0);
  });

  test("gizlenen ad bültende geçse de geçmese de toplu yanıt aynıdır", async () => {
    const ham = (taraf: string): string =>
      ["Reklam Kurulu Başkanlığı", "BASIN BÜLTENİ", "Toplantı Tarihi : 08.10.2026", "Toplantı Sayısı : 374", "1)", "Dosya No: 2026/1001", `Şikayet Edilen: ${taraf}`, "Şikayet Edilen Reklam: gıda takviyesi tanıtımları", "Tespitler: Sentetik tespit.", `Değerlendirme/Karar: ${taraf} hakkında idari para cezası verilmiştir.`].join("\n");
    const dolgu = bultenMetni(Array.from({ length: 12 }, (_, j) => ({ baslik: `2026/9${j} · ${KONULAR.join(" ")} ${"uzun sentetik başlık ".repeat(12)}${j}`, govde: "Sentetik gerekçe." })));
    for (const uzun of [false, true]) {
      const [gecen, gecmeyen] = await Promise.all(
        ["Uydurmacan Zırtapozoğlu", "Hayalişan Denemeyıldız"].map((taraf) => {
          const d = reklamDuzeni();
          d.bekci.yanit("reklam/getir", () => belge(`${reklamBulteni(ham(taraf), { sayi: "374", eksik: false })}${uzun ? `\n\n${dolgu}` : ""}`));
          return kos(d, { aramalar: [isi("kisi", { kurum: "reklam", sorgu: "Uydurmacan Zırtapozoğlu" }), ...(uzun ? KONULAR.map((k, i) => isi(`k${i}`, { kurum: "reklam", sorgu: k })) : [])] });
        }),
      );
      expect(gecen).toEqual(gecmeyen);
      expect(gecen!.uyari.includes("yanit_kirpildi")).toBe(uzun);
      cagridaBirKez(gecen!);
    }
  });
});

describe("toplu_pay: ikinci dilim", () => {
  const HEPSI = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
  for (const kurum of LISTE_KURUMLARI) HEPSI.kaynaklar[kurum]!.durum = "aktif";
  const m = HEPSI as unknown as Manifestler;
  const genelge = (sayi: string): KurumBelgesi => ({ ...bulten("reklam", sayi), kaynak: "cigm", kimlik: `cigm:${sayi}`, kurum: "Ceza İşleri Genel Müdürlüğü", tur: "GENELGE", tarih: null, baslik: `${sayi} Nolu Genelge`, resmi_link: `https://cigm.invalid/${sayi}.pdf`, tr_uri: `tr://kurul/cigm/${sayi}` });

  test("numara 2, siteli konu 2, listeli konu ve sorgusuz liste 1 istek", () => {
    const ihtiyac = (girdi: Json): Json => {
      const is = aramaCoz("kurum_karari_ara", girdi, m);
      return is.tamam ? [is.ihtiyac, is.kovalar] : is.aciklama;
    };
    const kova = (kurum: string): string => (m.kaynaklar as Record<string, { kova: string }>)[kurum]!.kova;
    for (const [kurum, sorgu, toplam] of [
      ["tbb", "2026/907", 2],
      ["rtuk", "2026/45-5", 2],
      ["cigm", "169", 2],
      ["hsk", "hsk:b202610081201ornek-ilke-karari", 2],
      ["tbb", "ücret sözleşmesi", 3], // tbb bitişik arar: asıl arama ve iki kısa söz
      ["rtuk", "şiddet", 2],
      ["cigm", "adli kontrol", 1],
      ["yuksekogretim", "yatay geçiş", 1],
      ["tbb", undefined, 1],
      ["higm", undefined, 1],
    ] as const) expect(ihtiyac({ kurum, ...(sorgu === undefined ? {} : { sorgu }) }), `${kurum} ${sorgu}`).toEqual([{ toplam, karar: 0, okuma: 0 }, [kova(kurum)]]);
  });

  test("numara başka kararın esas numarasıysa iş «sorunsuz» sayılmaz", async () => {
    const d = duzen();
    d.ctx.manifestler = m;
    const karar = (no: string, esas: string) => ({ ...kararKunyesi({ daire: "Örnek konu", esas, karar: no }), kaynak: "tbb", kimlik: `tbb:${no.replace("/", "-")}`, tr_uri: `tr://kurul/tbb/${no.replace("/", "-")}`, resmi_link: `https://tbb.invalid/${no}` });
    d.bekci.yanit("tbb/ara", arama([karar("2026/40", "2026/115"), karar("2026/115", "2025/9")]));
    const z = await kos(d, { aramalar: [isi("t", { kurum: "tbb", sorgu: "2026/115" })] });
    expect(satiri(z, "t")).toMatchObject({ kosu: "tam", kayitlar: [{ kimlik: "tbb:2026-115" }] });
    expect(satiri(z, "t").uyari).toContain("eslesme_belirsiz");
    expect(satiri(z, "t").notlar.join("\n")).toContain("2026/115 aynı zamanda tbb:2026-40 kararının esas numarası");
    expect(dokumu(z)).toContain("eslesme_belirsiz");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("eşleşme olmadan verilen kısa liste sonuç sanılmaz: not satırda kalır", async () => {
    const d = duzen();
    d.ctx.manifestler = m;
    d.bekci.yanit("cigm/ara", arama(["169", "170"].map(genelge)));
    const z = await kos(d, { aramalar: [isi("c", { kurum: "cigm", sorgu: "tazminat" })] });
    expect(satiri(z, "c").notlar[0]).toContain("liste kısa olduğundan tamamı (2 belge) verildi, eşleşme sayılmaz");
    expect(dokumu(z)).toContain("c: konu hiçbir başlıkta bulunmadı, listenin tamamı verildi.");
    expect(dokumu(z)).not.toContain("bülten");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("arabuluculuk belgesinde ücret cetvelinin resimde olduğu satırda yazar", async () => {
    const d = duzen();
    d.ctx.manifestler = m;
    const NOT = listeAyari("arabuluculuk", m)!.sabit_not!;
    expect(NOT).toContain("resim olarak durabilir");
    const tarife = (sayi: string): KurumBelgesi => ({ ...genelge(sayi), kaynak: "arabuluculuk", kimlik: `arabuluculuk:${sayi}`, tur: "ARABULUCULUK_UCRET_TARIFESI", tr_uri: `tr://kurul/arabuluculuk/${sayi}`, resmi_link: `https://arabuluculuk.invalid/${sayi}.pdf` });
    d.bekci.yanit("arabuluculuk/ara", arama(["2026", "2025"].map(tarife))).yanit("arabuluculuk/getir", ({ govde }) => ((govde as { sayi: string }).sayi === "2026" ? belge("Sentetik tarife metni.") : hata("pdf_donusturulemedi")));
    const z = await kos(d, { belgeler: [{ ad: "t", kimlik: "arabuluculuk:2026", sorgu: "tarife" }, { ad: "r", tr_uri: "tr://kurul/arabuluculuk/2025" }] });
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]!.metin).toContain("Sentetik tarife metni.");
    for (const ad of ["t", "r"]) expect(satiri(z, ad).notlar.filter((n) => n === NOT), ad).toHaveLength(1);
  });

  test("cigm belgesi bülten sayılmaz: dört genelge aynı çağrıda açılır", async () => {
    const d = duzen();
    d.ctx.manifestler = m;
    const nolar = ["169", "170", "171", "172"];
    d.bekci.yanit("cigm/ara", arama(nolar.map(genelge))).yanit("cigm/getir", ({ govde }) => belge(`Sentetik genelge metni ${(govde as { sayi: string }).sayi}.`));
    const z = await topluYurut(d.ctx, { belgeler: nolar.map((no) => ({ ad: `g${no}`, kimlik: `cigm:${no}`, depth: "full" })) } as Json);
    expect(okunan(d)).toEqual(nolar);
    expect(nolar.length).toBeGreaterThan(BULTEN_PAYI);
    expect(z.belgeler.map((b) => b.metin)).toEqual(nolar.map((no) => `Sentetik genelge metni ${no}.`));
    expect(z.kalanlar).toBeNull();
  });
});

describe("Uyuşmazlık Mahkemesi'nin payı", () => {
  const istek = (islem: string, govde: Json, anahtar = JSON.stringify([islem, govde])): Json => ({ kaynak: "uyusmazlik", islem, govde, anahtar });
  const kur = async (toplam: number) => {
    const d = duzen();
    d.bekci.yanit("uyusmazlik/ara", arama([])).yanit("uyusmazlik/getir", await belge("Sentetik karar metni."));
    const pay = payKur(d.ctx);
    const is = pay.ayir({ toplam, karar: 0, okuma: 0 }, ["uyusmazlik"]);
    if (!is.tamam) throw new Error(is.neden);
    return { d, pay, bekci: is.pay.ctx.bekci!("uyusmazlik") };
  };

  test("arama iki istek düşer (form durumu ve arama), getirme bir", async () => {
    const { pay, bekci } = await kur(2);
    await bekci.cagir(istek("ara", { metin: "görev uyuşmazlığı" }));
    expect(pay.sayim()).toMatchObject({ istek: 2, karar: 0 });
    await bekci.cagir(istek("getir", { esas_no: "2026/510" }));
    expect(pay.sayim().istek).toBe(3);
    await bekci.cagir(istek("ara", {}));
    expect(pay.sayim().istek).toBe(4);
  });

  test("payda tek istek kaldıysa arama gönderilmez, getirme gider", async () => {
    const { d, pay, bekci } = await kur(ISTEK_PAYI);
    for (let i = 1; i < ISTEK_PAYI; i++) await bekci.cagir(istek("getir", { esas_no: `2026/${i}` }));
    const giden = d.bekci.giden.length;
    expect(await bekci.cagir(istek("ara", { metin: "görev" }))).toEqual({ tamam: false, sebep: "hiz_siniri", ayrinti: "istek_payi" });
    expect(d.bekci.giden).toHaveLength(giden);
    expect((await bekci.cagir(istek("getir", { esas_no: "2026/510" }))).tamam).toBe(true);
    expect(pay.sayim().istek).toBe(ISTEK_PAYI);
  });
});

test("pay ile tarama aynı sayıdır", () => {
  expect(BULTEN_PAYI).toBe(BULTEN_TARAMA);
  const kurumlar: ListeKurumu[] = ["reklam", "rekabet", "spk"];
  expect(kurumlar.every((k) => k in ACIK.kaynaklar)).toBe(true);
});
