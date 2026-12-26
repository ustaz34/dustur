// `mevzuat_getir` ve `karar_getir`de `depth` yazılmadığında ne döner (Tur 6, Şerit G): ajan istediği metni ilk çağrıda almalı. Düz Node, sahte Bedesten, ağ yok; metinler sentetiktir.

import { describe, expect, test } from "vitest";

import { kararGetirZarfi } from "../src/araclar/karar";
import { mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import { TAM_METIN_IPUCU } from "../src/araclar/ortak";
import type { CagriIstegi } from "../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import { sha256Hex } from "../src/ozet";
import type { Belge as BelgeTuru, CagriSonucu, MevzuatKunye, Sonuc } from "../src/tipler";
import type { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";
import { belge as mevzuat, kunyeler } from "./sahte-mevzuat";

const M1 = "Amaç\nMADDE 1- Bu Kanunun amacı kiraya veren ile kiracı arasındaki ilişkiyi düzenlemektir.";
const M343 = "I. Genel olarak\nMADDE 343- Kira sözleşmelerinde kira bedeli dışında bir ödeme yükümlülüğü getirilemez.";
const M344 = "II. Belirlenmesi\nMADDE 344- Yenilenen dönemde uygulanacak kira bedelinin tespitini anlaşma yoksa hâkim yapar.";
const M53C = "Ayrık harf\nMADDE 53/Ç- Kosmonot hükmü.";
const KANUN = [M1, "Kapsam\nMADDE 2- Bu Kanun konut kiralarında uygulanır.", M53C, M343, M344, "Yürütme\nMADDE 649- Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n");
const GEREKCE = ["Genel gerekçe: kira ilişkisi düzenlenmiştir.", ...Array.from({ length: 12 }, (_, i) => `MADDE ${i + 1}- Madde gerekçesi ${i + 1}: kira bedelinin tespiti açıklanmıştır.`)].join("\n\n");
const KARAR = ["T.C. YARGITAY", "DAVA", "Davacı kira bedelinin tespitini istemiştir.", "GEREKÇE", "Dosya incelendi, başka bir konu yoktur.", "SONUÇ", "Hükmün ONANMASINA karar verildi."].join("\n\n");

const belgeSonucu = async (metin: string, kunye: Sonuc | null = null): Promise<CagriSonucu> => {
  const veri: BelgeTuru = { kunye, mime: "text/plain", metin, ham_sha256: await sha256Hex(new TextEncoder().encode(metin)), ham_b64: null, uyarilar: [] };
  return { tamam: true, veri };
};

/** Yanıtı `islem`e göre veren sahte bekçi; tanımsız işlem 404 verir. */
function baglam(yanitlar: Record<string, CagriSonucu>): FederasyonBaglami {
  return {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } as unknown as KVNamespace, HAM: { head: async () => ({}), put: async () => ({}) } as unknown as R2Bucket },
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    bekci: () => ({
      cagir: async (istek: CagriIstegi) => yanitlar[istek.islem] ?? ({ tamam: false, sebep: "http_404", ayrinti: "belge_servisi" } as CagriSonucu),
      durum: async () => ({ devre: "kapali", son_kanarya: {} }),
    }),
  };
}

const kanunla = async (o: Partial<MevzuatKunye> = {}, metin = KANUN): Promise<FederasyonBaglami> => {
  const kayitlar = kunyeler([{ ...mevzuat("6098", "TÜRK BORÇLAR KANUNU"), gerekce_id: "G1", ...o }]);
  return baglam({ mevzuat_ara: { tamam: true, veri: { ogeler: kayitlar, toplam: kayitlar.length, uyarilar: [] } }, mevzuat_metni: await belgeSonucu(metin), gerekce_getir: await belgeSonucu(GEREKCE) });
};
const getir = async (girdi: Record<string, unknown>, o: Partial<MevzuatKunye> = {}, metin = KANUN): Promise<Zarf> => mevzuatGetirZarfi(await kanunla(o, metin), girdi);

const KARAR_KUNYESI = {
  tip: "karar", kaynak: "yargitay", kimlik: "yargitay:U1", tur: "YARGITAY", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/2", karar_tarihi: "2025-06-03",
  resmi_link: "https://ornek.invalid/U1", tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [], validity_signal: null, bayatlik: null, consensus_signal: null,
} as Sonuc;
const kararGetir = async (girdi: Record<string, unknown>): Promise<Zarf> => kararGetirZarfi(baglam({ getir: await belgeSonucu(KARAR, KARAR_KUNYESI) }), { kimlik: "yargitay:U1", ...girdi });

const metin = (z: Zarf): string => z.belgeler[0]!.metin;
const derinlik = (z: Zarf): unknown => z.sorgu.depth;
const siradaki = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("mevzuat_getir("));

describe("mevzuat_getir: depth yazılmadıysa", () => {
  test.each([
    ["madde alanı", { mevzuat_no: "6098", madde: "344" }],
    ["maddeli adres", { tr_uri: "tr://kanun/6098/m344" }],
    ["madde + sorgu", { mevzuat_no: "6098", madde: "344", sorgu: "hapis hakkı" }],
    ["madde + fıkra", { mevzuat_no: "6098", madde: "344", fikra: 1 }],
  ])("tek madde isteği metnin kendisini verir: %s", async (_ad, girdi) => {
    const z = await getir(girdi);
    expect(metin(z)).toBe(M344);
    expect(derinlik(z)).toBe("full");
    expect(z.sorgu).toMatchObject(girdi);
    expect(z.sorgu_yorumu.notlar).not.toContain(TAM_METIN_IPUCU);
  });

  test("madde yok, sorgu var: ilgili maddeler", async () => {
    const z = await getir({ mevzuat_no: "6098", sorgu: "kira bedelinin tespiti" });
    expect(metin(z).startsWith(M344)).toBe(true);
    expect(derinlik(z)).toBe("extract");
    expect(z.sorgu_yorumu.notlar).not.toContain(TAM_METIN_IPUCU);
  });

  test.each([{}, { sorgu: "" }, { sorgu: "   " }])("ikisi de yok: künye ve içindekiler, nasıl devam edileceği notta (%j)", async (ek) => {
    const z = await getir({ tr_uri: "tr://kanun/6098", ...ek });
    expect(metin(z)).toMatch(/^Künye: TÜRK BORÇLAR KANUNU/);
    expect(derinlik(z)).toBe("skeleton");
    expect(z.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
  });

  test("açıkça yazılan depth aynen geçerlidir", async () => {
    const iskelet = await getir({ mevzuat_no: "6098", madde: "344", depth: "skeleton" });
    expect([derinlik(iskelet), metin(iskelet).startsWith("Künye: ")]).toEqual(["skeleton", true]);
    expect(iskelet.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
    const tam = await getir({ mevzuat_no: "6098", sorgu: "kira bedeli", depth: "full" });
    expect([derinlik(tam), metin(tam)]).toEqual(["full", KANUN]);
  });

  test("sorgu hiçbir yerde geçmiyorsa iskelet döner: uyarı ve ipucu bunu söyler", async () => {
    const z = await getir({ mevzuat_no: "6098", sorgu: "astronot" });
    expect(z.uyari).toContain("extract_eslesme_yok");
    expect(derinlik(z)).toBe("extract");
    expect(metin(z)).toMatch(/^Künye: /);
    expect(z.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
    expect(siradaki(z)).toEqual([]);
  });

  test("devam_imleci: depth yazılmadan sürer, aynı derinlik çıkar", async () => {
    for (const [girdi, max_tokens, tam] of [
      [{ mevzuat_no: "6098", madde: "344" }, 20, M344],
      [{ mevzuat_no: "6098", sorgu: "kira bedelinin tespiti" }, 30, metin(await getir({ mevzuat_no: "6098", sorgu: "kira bedelinin tespiti" }))],
    ] as const) {
      const ilk = await getir({ ...girdi, max_tokens });
      const imlec = ilk.belgeler[0]!.devam_imleci;
      expect(imlec).not.toBeNull();
      const devam = await getir({ ...girdi, devam_imleci: imlec });
      expect(metin(ilk) + metin(devam)).toBe(tam);
      expect(derinlik(devam)).toBe(derinlik(ilk));
    }
  });

  test("kaynak okunamasa da sorgu.depth kullanılacak derinliği gösterir", async () => {
    const z = await mevzuatGetirZarfi(baglam({}), { mevzuat_no: "6098", madde: "344" });
    expect([z.durum, derinlik(z)]).toEqual(["kaynak_erisilemedi", "full"]);
  });

  test("sıradaki çağrı: extract en ilgili maddenin numarasını ve adresini söyler; adres maddeyi açmıyorsa madde alanı yazılır", async () => {
    const ikiAday = await getir({ mevzuat_no: "6098", sorgu: "kira bedeli" });
    expect(metin(ikiAday)).toBe(`${M343}\n\n${M344}`);
    expect(siradaki(ikiAday)).toEqual(["en ilgili madde 343; dipnotlarıyla tam metni: mevzuat_getir(tr_uri: tr://kanun/6098/m343)"]); // çıktıda ilk duran
    expect(siradaki(await getir({ mevzuat_no: "6098", sorgu: "kira bedelinin tespiti" }))).toEqual([expect.stringMatching(/^en ilgili madde 344; .*mevzuat_getir\(tr_uri: tr:\/\/kanun\/6098\/m344\)$/)]);
    expect(siradaki(await getir({ mevzuat_no: "6098", sorgu: "kosmonot" }))).toEqual([expect.stringMatching(/mevzuat_getir\(tr_uri: tr:\/\/kanun\/6098, madde: 53\/Ç\)$/)]); // adres harfi katlar: m53-c başka maddedir
    expect(siradaki(await getir({ mevzuat_no: "6098", sorgu: "kira bedelinin tespiti" }, { tr_uri: null, tertip: "3" }))).toEqual([expect.stringMatching(/mevzuat_getir\(mevzuat_no: 6098, madde: 344\)$/)]);
    expect(siradaki(await getir({ mevzuat_no: "6098", madde: "344" }))).toEqual([]);
    expect(siradaki(await getir({ mevzuat_no: "6098", madde: "344", depth: "extract", sorgu: "kira bedeli" }))).toEqual([]); // zaten o madde istendi
  });
});

test("mevzuat_getir extract: mülga belgede madde seçilmez, sıradaki çağrı yazılmaz", async () => {
  const z = await getir({ tr_uri: "tr://mulga/6098", sorgu: "kira bedelinin tespiti" }, { tur: "MULGA", tr_uri: "tr://mulga/6098" });
  expect([derinlik(z), metin(z).includes("MADDE 344- ")]).toEqual(["extract", true]);
  expect(siradaki(z)).toEqual([]);
});

describe("mevzuat_getir extract: seçilen maddenin adını taşıyan başka başlık varsa", () => {
  const YURUTME = "Yürütme\nMADDE 9- Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
  const [bir, iki] = ["GEÇİCİ MADDE 1- (Ek: 1/1/2020-85/3 md.) Şoför kadroları iptal edilmiştir.", "GEÇİCİ MADDE 1- (Ek: 1/1/2024-165/9 md.) Göç İdaresi kadroları ihdas edilmiştir."];
  const iste = (metni: string): Promise<Zarf> => getir({ mevzuat_no: "6098", sorgu: "göç idaresi" }, {}, metni);
  const adNotu = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("en ilgili madde"));

  test("numarayla istenince başkası açılacaksa çağrı yazılmaz, eslesme_belirsiz düşer", async () => {
    const z = await iste([M1, bir, iki, YURUTME].join("\n"));
    expect(metin(z).startsWith(iki)).toBe(true);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(adNotu(z)).toEqual([expect.stringContaining("bu adı taşıyan 1 başlık daha var")]);
    expect(siradaki(z)).toEqual([]);
  });

  test("öbürü yürütme maddesinden sonraysa numara kanunun kendi maddesini açar: çağrı yazılır, öbürü anılır", async () => {
    const z = await iste([M1, iki, YURUTME, "KANUNA İŞLENEMEYEN HÜKÜMLER", bir].join("\n"));
    expect(z.uyari).not.toContain("eslesme_belirsiz");
    expect(siradaki(z)).toEqual([expect.stringMatching(/^en ilgili madde geçici 1 \(bu adı taşıyan 1 başlık daha var\); .*mevzuat_getir\(tr_uri: tr:\/\/kanun\/6098\/gecici-m1\)$/)]);
  });
});

test("mevzuat_getir extract: sorgu maddelerden sonraki ekte de geçiyor ama sığmadıysa not bunu söyler", async () => {
  const uzun = `Nispet\nMADDE 2- Kira üzerinden alınan vergi tabloya göredir. ${"Bu hüküm başka konudadır. ".repeat(74).trimEnd()}`;
  const metni = (tablo: string): string => [uzun, "Yürütme\nMADDE 3- Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "(1) SAYILI TABLO", tablo].join("\n");
  const ekNotu = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("ekte de geçiyor"));
  expect(ekNotu(await getir({ mevzuat_no: "6098", sorgu: "kira" }, {}, metni("Kira sözleşmeleri\n(Binde 1,89)")))).toEqual([expect.stringContaining('depth="full"')]);
  expect(ekNotu(await getir({ mevzuat_no: "6098", sorgu: "kira" }, {}, metni("Taahhütnameler\n(Binde 9,48)")))).toEqual([]);
});

describe("mevzuat_getir: gerekçenin derinliği", () => {
  const rol = (z: Zarf, r: string) => z.belgeler.find((b) => b.rol === r)!;

  test("tek madde istemek gerekçenin tamamını istemek değildir: gerekçe özetlenir, not bunu söyler", async () => {
    const z = await getir({ mevzuat_no: "6098", madde: "344", gerekce: true });
    expect(rol(z, "ana").metin).toBe(M344);
    expect(rol(z, "gerekce").metin).toMatch(/^Künye: /);
    expect(derinlik(z)).toBe("full");
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("gerekçe depth="))).toEqual([expect.stringMatching(/^gerekçe depth=skeleton .*depth="full"/)]);
    expect(z.sorgu_yorumu.notlar).not.toContain(TAM_METIN_IPUCU);
  });

  test("sorgu varsa gerekçede paragraf aranır; kanunun maddesi gibi seçilmez", async () => {
    const z = await getir({ mevzuat_no: "6098", madde: "344", gerekce: true, sorgu: "kira" });
    expect(rol(z, "gerekce").metin).toBe(GEREKCE); // her paragrafta geçiyor: genel gerekçe de, madde gerekçeleri de özgün sırayla
    expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("gerekçe depth=extract "))).toBe(true);
    expect(siradaki(z)).toEqual([]);
  });

  test("açık depth gerekçeye de uygulanır, ayrıca not düşmez", async () => {
    const z = await getir({ mevzuat_no: "6098", madde: "344", gerekce: true, depth: "full" });
    expect(rol(z, "gerekce").metin).toBe(GEREKCE);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("gerekçe depth="))).toEqual([]);
  });

  test("gerekçe imleci: depth yazılmadan sürer, sorgu.depth gerekçeninkidir", async () => {
    const girdi = { mevzuat_no: "6098", madde: "344", gerekce: true, sorgu: "kira bedelinin tespiti" };
    const ilk = await getir({ ...girdi, max_tokens: 60 });
    const devam = await getir({ ...girdi, devam_imleci: rol(ilk, "gerekce").devam_imleci! });
    expect(devam.belgeler.map((b) => b.rol)).toEqual(["gerekce"]);
    expect(derinlik(devam)).toBe("extract");
    expect(rol(ilk, "gerekce").metin + rol(devam, "gerekce").metin).toBe(rol(await getir(girdi), "gerekce").metin);
  });
});

describe("karar_getir: depth yazılmadıysa", () => {
  test("sorgu varsa ilgili paragraflar, yoksa özet; açık depth aynen geçerlidir", async () => {
    const ozut = await kararGetir({ sorgu: "kira bedelinin" });
    expect([metin(ozut), derinlik(ozut)]).toEqual(["Davacı kira bedelinin tespitini istemiştir.", "extract"]);
    expect(ozut.sorgu_yorumu.notlar).not.toContain(TAM_METIN_IPUCU);
    const ozet = await kararGetir({});
    expect([metin(ozet).startsWith("Künye: "), derinlik(ozet)]).toEqual([true, "skeleton"]);
    expect(ozet.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
    const bosSorgu = await kararGetir({ sorgu: " " });
    expect(derinlik(bosSorgu)).toBe("skeleton");
    const tam = await kararGetir({ sorgu: "kira", depth: "full" });
    expect([metin(tam), derinlik(tam)]).toEqual([KARAR, "full"]);
  });

  test("sorgu eşleşmiyorsa iskelet döner, ipucu yazılır; imleç depth yazılmadan sürer", async () => {
    const dusen = await kararGetir({ sorgu: "astronot" });
    expect([dusen.uyari.includes("extract_eslesme_yok"), derinlik(dusen)]).toEqual([true, "extract"]);
    expect(dusen.sorgu_yorumu.notlar).toContain(TAM_METIN_IPUCU);
    const ilk = await kararGetir({ sorgu: "kira bedelinin", max_tokens: 5 });
    const devam = await kararGetir({ sorgu: "kira bedelinin", devam_imleci: ilk.belgeler[0]!.devam_imleci! });
    expect(metin(ilk) + metin(devam)).toBe("Davacı kira bedelinin tespitini istemiştir.");
  });
});
