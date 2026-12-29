// Kabul betiğinin (`tools/kabul`) testleri kapının zarfını elle taklit etmez: Bedesten'in bir `karar_ara` yanıtında olabileceği her durum, arşiv kolu boşken ve doluyken, burada kapının kendi
// birleştirmesiyle (`zarflariBirlestir`) üretilir ve `tools/kabul/kapi_zarflari.json`da durur. Arşiv sonuç verdiyse zarfın `durum`u Bedesten düşmüş olsa da `sonuc_var`dır: betik Bedesten'in durumunu
// yalnız `kaynaklar_durumu` satırından ve künyenin `kaynak_kolu` alanından öğrenebilir. Betiğin sorgularının hangi kaynaklara gittiği de kapının kendi planlayıcısına sorulur.
//
// Biçim değişirse bu test düşer: `npx vitest run --project=node test/kabul-zarflari.test.ts -u` ile dosyayı yenileyin, ardından `tools/kabul` testlerini koşun (betik yeni biçimi okuyor mu?).

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { yonlendir, type KararAraGirdisi } from "../src/federasyon";
import { MAHKEME_DUZEYLERI } from "../src/karar-sabitleri";
import { manifestler } from "../src/manifestler";
import { Kunye, type KaynakSonucu, type Sebep } from "../src/tipler";
import { zarflariBirlestir, type ArsivKolu, type Zarf } from "../src/zarf";
import { ornekOge } from "./yardimci/kunye-ornek";

const DOSYA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tools", "kabul", "kapi_zarflari.json");
const SIMDI = Date.UTC(2026, 11, 22, 9, 0, 0);

const kunye = (no: number, ek: Record<string, unknown> = {}) =>
  Kunye.parse({ ...ornekOge("bedesten", no), karar_tarihi: "2021-03-15", esas_no: `2020/${no}`, karar_no: `2021/${no}`, tr_uri: `tr://yargitay/9-hukuk-dairesi/2020-${no}/2021-${no}`, ...ek });
const tamam = (ogeler: Kunye[], toplam: number): KaynakSonucu => ({ kaynak: "bedesten", tamam: true, ogeler, toplam, uyarilar: [] });
const hata = (sebep: Sebep, ayrinti?: string): KaynakSonucu => ({ kaynak: "bedesten", tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });

/** Bedesten'in durumu. `acik_devre`: bekçi açan sebebi ayrıntısız döner; `kaynak_429`: kaynağın kendi yanıtı; `jeton_yok`/`kuyruk_dolu`: bekçinin reddi; `arac_butcesi`: kapı yanıtı daha fazla beklemedi. */
const CANLI = {
  tamam: tamam([kunye(1)], 3470),
  bos: tamam([], 0),
  jeton_yok: hata("hiz_siniri", "jeton_yok"),
  kuyruk_dolu: hata("hiz_siniri", "kuyruk_dolu"),
  kaynak_429: hata("hiz_siniri", "HTTP 429"),
  acik_devre: hata("hiz_siniri"),
  tls: hata("tls"),
  arac_butcesi: hata("zaman_asimi", "arac_butcesi"),
};
/** K7'nin sorgusu AYM'ye (norm denetimi ve bireysel başvuru, iki parça), AİHM'e ve Uyuşmazlık Mahkemesi'ne de gider. */
const AYM: KaynakSonucu = { kaynak: "aym", tamam: true, ogeler: [], toplam: 0, uyarilar: [] };
const UYUSMAZLIK: KaynakSonucu = { ...AYM, kaynak: "uyusmazlik" };
const HUDOC: KaynakSonucu = { ...AYM, kaynak: "hudoc" };
/** Arşivin ilk künyesi canlıyla aynı karardır (canlı kopya kazanır: `kaynak_kolu: canli`), ikincisi yalnız arşivdedir. */
const ARSIV: Record<string, ArsivKolu> = {
  arsiv_bos: { ogeler: [], uyarilar: [], notlar: [], basarisiz: null },
  arsiv_dolu: {
    ogeler: [
      kunye(1, { kaynak_kolu: "arsiv_sicak", alinma_zamani: "2026-12-21T10:00:00+03:00", arsiv_skoru: 0.0328, tamlik: "tam" }),
      kunye(2, { kaynak_kolu: "arsiv_soguk", tamlik: "tam" }),
    ],
    uyarilar: [],
    notlar: [],
    basarisiz: null,
  },
};

describe("kabul betiğinin zarfları", () => {
  const birlestir = (parcalar: KaynakSonucu[], arsiv: ArsivKolu) => zarflariBirlestir(parcalar, {}, new Set(), { simdi: SIMDI, arsiv });
  const zarflar: Record<string, Record<string, Zarf>> = Object.fromEntries(
    Object.entries(CANLI).map(([durum, parca]) => [
      durum,
      { ...Object.fromEntries(Object.entries(ARSIV).map(([ad, arsiv]) => [ad, birlestir([parca], arsiv)])), k7: birlestir([AYM, AYM, parca, HUDOC, UYUSMAZLIK], ARSIV.arsiv_bos!) },
    ]),
  );

  test("tools/kabul/kapi_zarflari.json kapının ürettiği zarflarla aynı", async () => {
    await expect(`${JSON.stringify(zarflar, null, 1)}\n`).toMatchFileSnapshot(DOSYA);
  });

  test("arşiv doluyken zarf hep sonuc_var; Bedesten'in durumu yalnız kendi satırında", () => {
    for (const [durum, { arsiv_bos, arsiv_dolu }] of Object.entries(zarflar)) {
      expect(arsiv_dolu!.durum, durum).toBe("sonuc_var");
      expect(arsiv_dolu!.kaynaklar_durumu.map((d) => d.kaynak), durum).toEqual(["bedesten", "arsiv"]);
      expect(arsiv_dolu!.kaynaklar_durumu[0], durum).toEqual(arsiv_bos!.kaynaklar_durumu[0]);
    }
    const kollar = (durum: string) => zarflar[durum]!.arsiv_dolu!.sonuclar.map((s) => ("kaynak_kolu" in s ? s.kaynak_kolu : undefined));
    expect(kollar("tamam")).toEqual(["canli", "arsiv_soguk"]);
    expect(kollar("jeton_yok")).toEqual(["arsiv_sicak", "arsiv_soguk"]);
  });

  test("K5'in sorgusu yalnız Bedesten'e, K7'ninki karar_ara'nın bütün aktif kaynaklarına gider", () => {
    // Uyuşmazlık Mahkemesi burada etkin sayılır; kapalıyken kapı onu plana almaz, betik de beklemez (`k7_kaynaklari`).
    const m = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
    m.kaynaklar["uyusmazlik"]!.durum = "aktif";
    const plan = (g: KararAraGirdisi) => yonlendir(g, m as unknown as typeof manifestler).map((p) => p.kaynak);
    expect(plan({ metin: "kira", bedesten_turler: ["YARGITAYKARARI"], boyut: 1 })).toEqual(["bedesten"]);
    expect(plan({ metin: "zq0123456789abcdef", mahkeme_duzeyi: [...MAHKEME_DUZEYLERI] })).toEqual(["aym", "aym", "bedesten", "hudoc", "uyusmazlik"]); // `k7` zarflarının parçaları
    expect(plan({ metin: "zq0123456789abcdef" })).toEqual(["bedesten"]); // düzey yazılmazsa AYM, AİHM ve Uyuşmazlık Mahkemesi sorulmaz: K7 bu yüzden bütün düzeyleri yazar
  });
});
