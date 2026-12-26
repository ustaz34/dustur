// K-1 kanaryası (docs/kurulum.md §D.4 B.2): denemenin üç ayrı aralığı yeni kodla üç kısmi sürüm olarak sayılır, dağılımları toplanıp denemeyle karşılaştırılır (`tools/sayim-kanarya/karsilastir.mjs`).
// Yerel D1 ve R2 üzerinde; metinler sentetiktir. Belgedeki yük örnekleri de burada kodun şemasından geçer: örneklerin kopyası tutulmaz, belge bozulursa test düşer.

/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";

import kurulumBelgesi from "../../../docs/kurulum.md?raw";
import { araliklar, denemeOku, kanaryaOku, karsilastir, OKUNAN_KANUNLAR, yukler, type DenemePlani, type KanaryaDosyalari } from "../../../tools/sayim-kanarya/karsilastir.mjs";
import { yukuCoz } from "../../src/arsiv/ice-aktarma/karar-sayimi";
import { uyeCoz } from "../../src/arsiv/paket";
import { kovaAdi, KOVA_SAYISI, surumYolu, type SurumOzeti } from "../../src/arsiv/sayim/surum";
import { sayimYaz } from "../../src/arsiv/sayim/toplama";
import { KANUN_ADLARI } from "../../src/kanun-adlari";
import { arsivKur, bayti, esit, isKos, ortam, say, sayimKancalari, tekSayim } from "./sayim-arsivi";

sayimKancalari();

const PAKET_KARARI = 5;
/** Denemenin planı: aralık → adım → paket. `paketler`: aralıkların paket sıraları; künyeler ardışık satırlardadır. */
const planKur = (paketler: readonly (readonly number[])[]): DenemePlani =>
  paketler.map((l) => [l.map((p) => ({ paket: `p${p}`, dilimler: [{ paket: `p${p}`, bas: p * PAKET_KARARI + 1, son: (p + 1) * PAKET_KARARI, satir: PAKET_KARARI }], eksik: false }))]);

async function surumDosyalari(surum: string): Promise<KanaryaDosyalari> {
  const metin = async (ad: string): Promise<string> => new TextDecoder().decode(await bayti(surumYolu(surum, ad)));
  return {
    ozet: JSON.parse(await metin("ozet.json")) as SurumOzeti,
    genel: await uyeCoz(await bayti(surumYolu(surum, "genel.json.gz"))),
    kovalar: await Promise.all(
      Array.from({ length: KOVA_SAYISI }, async (_, kova) => ({ dizin: JSON.parse(await uyeCoz(await bayti(surumYolu(surum, kovaAdi(kova, "json.gz"))))) as KanaryaDosyalari["kovalar"][number]["dizin"], bin: await bayti(surumYolu(surum, kovaAdi(kova, "bin"))) })),
    ),
  };
}

describe("K-1 kanaryası", () => {
  test("uc_aralik_ayri_surumlerle_sayilinca_denemeyle_ayni_cikar", async () => {
    const uyeler = await arsivKur(esit(30, PAKET_KARARI));
    const secilen = [[0, 1], [12], [24, 25]];
    const plan = planKur(secilen);
    const deneme = denemeOku(sayimYaz(tekSayim(secilen.flat().flatMap((p) => uyeler[p]!))));
    expect(yukler(plan)).toEqual([
      { is: "say", surum: "2027-01-kanarya-1a", bas: 1, son: 10 },
      { is: "say", surum: "2027-01-kanarya-1b", bas: 61, son: 65 },
      { is: "say", surum: "2027-01-kanarya-1c", bas: 121, son: 130 },
    ]);
    const surumler: KanaryaDosyalari[] = [];
    for (const yuk of yukler(plan)) {
      const ozet = await isKos(ortam(), yuk);
      expect(ozet).toMatchObject({ kismi: true, durum: "tamam", kunyesiz_uye: 0 });
      surumler.push(await surumDosyalari(yuk.surum));
    }
    expect(karsilastir(araliklar(plan), deneme, kanaryaOku(surumler))).toEqual({ sorunlar: [], karar: 25, artan: {}, eklenen: {} });

    // Planın ilk ve son satırıyla tek sürüm aradaki kararları da sayar: karşılaştırma bunu yakalar.
    await isKos(ortam(), say({ bas: 1, son: 130 }, "2027-01-kanarya-1"));
    const { sorunlar } = karsilastir(araliklar(plan), deneme, kanaryaOku([await surumDosyalari("2027-01-kanarya-1")]));
    expect(sorunlar).toEqual(expect.arrayContaining(["aralık 1–10: bu sınırlarla bitmiş sürüm yok", "sürüm 2027-01-kanarya-1 (1–130) denemenin aralığı değil"]));
  });
});

describe("docs/kurulum.md: sayım yükleri", () => {
  const bolum = kurulumBelgesi.slice(kurulumBelgesi.indexOf("**Karar sayımı (`karar-sayimi`).**"), kurulumBelgesi.indexOf("### D.5 "));
  /** Belgedeki yer tutucular; bilinmeyen yer tutucu olduğu gibi kalır ve yükü bozar. */
  const DEGERLER: Readonly<Record<string, string>> = { "<yıl-ay>": "2027-02", "<yayındaki>": "2027-01", "<sürüm>": "2027-01-kanarya-2" };
  const yuklerBelgede = [...bolum.matchAll(/\{"is":"[^{}\n]*\}/g)].map(([x]) => x);

  test("belgedeki_her_yuk_kodun_semasindan_gecer", () => {
    expect(yuklerBelgede.length).toBeGreaterThanOrEqual(10);
    for (const yuk of new Set(yuklerBelgede)) {
      const dolu = yuk.replace(/<[^<>]+>/g, (x) => DEGERLER[x] ?? x);
      expect.soft(() => yukuCoz(JSON.parse(dolu)), yuk).not.toThrow();
      expect.soft(yukuCoz(JSON.parse(dolu)), yuk).toEqual(JSON.parse(dolu));
    }
  });

  test("k1_uc_kismi_surumdur_ve_degisen_kanunlar_belgede_yazar", () => {
    const k1 = bolum.slice(bolum.indexOf("**K-1"), bolum.indexOf("**K-2"));
    const surumler = yuklerBelgede.map((x) => JSON.parse(x.replace(/<[^<>]+>/g, "2027-01")) as { surum: string; bas?: number; son?: number }).filter((y) => /-kanarya-1/.test(y.surum));
    expect(surumler.map((y) => y.surum)).toEqual(["2027-01-kanarya-1a", "2027-01-kanarya-1b", "2027-01-kanarya-1c"]);
    // Denemenin özetindeki karar sayısı (docs/olcum/2026-12-24-karar-sayimi-denemesi.md).
    expect(surumler.reduce((t, y) => t + y.son! - y.bas! + 1, 0)).toBe(5_084);
    for (const no of OKUNAN_KANUNLAR) expect.soft(k1, no).toMatch(new RegExp(`(?<!\\d)${no}(?!\\d)`));
  });

  // Tabloya yeni satır eklenirse kuralın özeti de değişir (`sayim-surumu.test.ts`); burada yalnız eski kanunların numaraları denetlenir.
  test("degisen_kanunlar_tablodaki_dort_haneli_eski_numaralarla_ayni", () => {
    const kendi = new Set(KANUN_ADLARI.map((k) => k.no));
    const eski = KANUN_ADLARI.flatMap((k) => k.digerNolar ?? []).filter((no) => no.length === 4 && !kendi.has(no));
    expect([...OKUNAN_KANUNLAR].sort()).toEqual([...new Set(["2004", "5253", "5510", ...eski])].sort());
  });
});
