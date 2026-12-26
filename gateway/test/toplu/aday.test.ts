// Tutmayan atıfın adayları (`src/toplu/aday.ts`): nerede ve kaç istekle aranır, ne zaman aranmadan `kalanlar`a kalır, ilk adayın metni ne zaman gelir. Hangi atıfa aday aranacağını `kunyeDogrulaDetay` söyler
// (`aday-isareti.test.ts`); ikisinin birleştiği yer `yurut.test.ts`tedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Atif } from "../../src/atif-ayikla";
import { ADAY_SOZU, adayAramasi, adaylariAra, type AdayIstegi } from "../../src/toplu/aday";
import { payKur, type CagriPayi } from "../../src/toplu/pay";
import type { Kunye, MevzuatKunye } from "../../src/tipler";
import { arama, arsivKanunu, arsivSahtesi, durul, duzen, hata, kanunKunyesi, kararKunyesi, type Duzen, type Karar } from "./duzen";

vi.mock("../../src/arsiv/mevzuat-kolu", async (asil) => ({ ...(await asil<object>()), arsivMevzuatAra: (...a: Parameters<typeof arsivSahtesi.simdiki.mevzuatKolu>) => arsivSahtesi.simdiki.mevzuatKolu(...a) }));
vi.mock("../../src/arsiv/karar-kolu", async (asil) => ({ ...(await asil<object>()), arsivKararAra: (...a: Parameters<typeof arsivSahtesi.simdiki.kararKolu>) => arsivSahtesi.simdiki.kararKolu(...a) }));

beforeEach(() => {
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const KANUN_ATFI: Atif = { tur: "kanun", no: "6098", madde: "950" };
const kararAtfi = (daire = "3. Hukuk Dairesi", mahkeme: "Yargıtay" | "Danıştay" = "Yargıtay"): Atif => ({ tur: "karar", mahkeme, daire, esas_no: "2020/1234", karar_no: "2021/567" });
const KONU = "kira bedelinin tespiti";
const istek = (o: Partial<AdayIstegi> = {}): AdayIstegi => ({ ad: "a1", atif: KANUN_ATFI, konu: KONU, ...o });
const kararlar = (n: number, konu = KONU): Karar[] => Array.from({ length: n }, (_, i) => ({ daire: "3. Hukuk Dairesi", esas: `2019/${i + 1}`, karar: `2020/${i + 1}`, konular: [konu] }));

function kos(d: Duzen, istekler: AdayIstegi[], once: (pay: CagriPayi) => void = () => undefined) {
  const pay = payKur(d.ctx);
  once(pay);
  return adaylariAra(pay, d.ctx, istekler);
}
/** Payın `n` isteğini tutan iş. */
const tut = (toplam: number, karar = 0) => (pay: CagriPayi) => {
  expect(pay.ayir({ toplam, karar, okuma: 0 }, []).tamam).toBe(true);
};

describe("nerede aranır", () => {
  test("kanun_adayi_arsivden_sifir_istek", async () => {
    const d = duzen();
    d.arsiv.mevzuat.set(KONU, { ogeler: [arsivKanunu("6098", "TÜRK BORÇLAR KANUNU", "344", "345")] });
    const [a] = await kos(d, [istek()]);
    expect(d.bekci.izler).toEqual([]);
    expect(d.arsiv.istekler).toEqual([KONU]);
    expect(a!.liste).toMatchObject({ arama: "tam", kayitlar: [{ mevzuat_no: "6098", eslesen_maddeler: [{ madde_no: "344" }, { madde_no: "345" }] }] });
    expect(a!.kalan).toBeNull();
    expect(a!.notlar).toEqual(["adaylar yalnız arşivde arandı, canlı kaynağa sorulmadı"]);
  });

  test("arsiv_bossa_bir_kez_canli", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/mevzuat_ara", ({ govde }) => ((govde as { ad?: string }).ad === undefined ? arama([]) : arama([kanunKunyesi({ no: "6570", ad: "KİRA BEDELİNİN TESPİTİ HAKKINDA KANUN" })])));
    const [a] = await kos(d, [istek()]);
    expect(d.bekci.izler).toEqual(["bedesten/mevzuat_ara"]);
    expect(a!.liste).toMatchObject({ arama: "tam", kayitlar: [{ mevzuat_no: "6570" }] });
    expect(a!.notlar).toEqual([]); // canlıya soruldu
  });

  test("karar_adayi_tirnakli_ve_alanli", async () => {
    for (const [atif, alan] of [
      [kararAtfi(), ["hukuk"]],
      [kararAtfi("Hukuk Genel Kurulu"), ["hukuk"]],
      [kararAtfi("12. Ceza Dairesi"), ["ceza"]],
      [kararAtfi("6. Daire", "Danıştay"), ["idare"]],
    ] as const) {
      expect(adayAramasi(atif, KONU)).toEqual({ arac: "karar_ara", girdi: { metin: `"${KONU}"`, alan } });
    }
    expect(adayAramasi(kararAtfi("Bilinmeyen Birim"), ` "${KONU}" `)).toEqual({ arac: "karar_ara", girdi: { metin: `"${KONU}"` } }); // ajanın tırnağı ikilenmez, bilinmeyen alan süzülmez

    const d = duzen({ kararlar: kararlar(1) });
    const [a] = await kos(d, [istek({ atif: kararAtfi() })], tut(11));
    expect(d.bekci.izler).toEqual(["bedesten/ara"]);
    expect((d.bekci.giden[0]!.istek.govde as { phrase: string }).phrase).toContain(`"${KONU}"`);
    expect(a!.liste).toMatchObject({ arama: "tam", kayitlar: [{ esas_no: "2019/1" }] });
  });
});

describe("ilk adayın metni", () => {
  test("ilk_adayin_bolumu_gelir", async () => {
    const [ilk, ...oburleri] = kararlar(3);
    const metin = `Davacı alacağını istemiştir.\n\nMahkemece ${KONU} istemi değerlendirilmiştir.\n\nHüküm onanmıştır.`;
    const d = duzen({ kararlar: [{ ...ilk!, metin }, ...oburleri] });
    const [a] = await kos(d, [istek({ atif: kararAtfi() })]);
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/getir"]);
    expect(a!.belge!.metin).toContain(`${KONU} istemi`);
    expect((a!.belge!.kunye as Kunye).kimlik).toBe((a!.liste!.kayitlar[0] as Kunye).kimlik);
    expect(a!.zarflar).toHaveLength(2);
  });

  test("konu_metinde_gecmiyorsa_soylenir", async () => {
    const d = duzen({ kararlar: [{ ...kararlar(1)[0]!, metin: "Hüküm onanmıştır." }] });
    const [a] = await kos(d, [istek({ atif: kararAtfi() })]);
    expect(a!.notlar.join(" ")).toContain("ilk adayın metni: konu olduğu gibi geçmiyor");
  });

  test("metnin_payi_yoksa_aday_yine_durur", async () => {
    const d = duzen({ kararlar: kararlar(2) });
    const [a] = await kos(d, [istek({ atif: kararAtfi() })], tut(2, 2)); // karar payından bir istek kaldı: arama yapılır, metin istenmez
    expect(d.bekci.izler).toEqual(["bedesten/ara"]);
    expect([a!.liste!.arama, a!.liste!.kayitlar.length, a!.belge, a!.kalan, a!.neden]).toEqual(["tam", 2, null, null, null]);
  });

  // Metin önce istenseydi üç karar isteğinden ikisi ilk atıfa gider, ikinci atıf adaysız kalırdı.
  test("once_butun_aramalar_sonra_metinler", async () => {
    const d = duzen({ kararlar: [...kararlar(1), ...kararlar(1, "tahliye taahhüdü").map((k) => ({ ...k, esas: "2018/9" }))] });
    const s = await kos(d, [istek({ atif: kararAtfi() }), istek({ ad: "a2", atif: kararAtfi(), konu: "tahliye taahhüdü" })]);
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/ara", "bedesten/getir"]);
    expect(s.map((a) => [a.liste!.arama, a.liste!.kayitlar.length, a.belge !== null])).toEqual([
      ["tam", 1, true],
      ["tam", 1, false],
    ]);
  });
});

describe("sınırlar", () => {
  test("pay_yoksa_aday_kalanlara_gider", async () => {
    const d = duzen({ kararlar: kararlar(1) });
    const [k, m] = await kos(d, [istek({ atif: kararAtfi() }), istek({ ad: "a2" })], tut(12, 3));
    expect(d.bekci.izler).toEqual([]);
    for (const a of [k!, m!]) expect([a.liste!.arama, a.liste!.kayitlar, a.neden]).toEqual(["yapilamadi", [], "istek_payi"]);
    expect(k!.kalan).toEqual({ atif: "a1", arac: "karar_ara", girdi: { metin: `"${KONU}"`, alan: ["hukuk"] } });
    expect(m!.kalan).toEqual({ atif: "a2", arac: "mevzuat_ara", girdi: { ifade: KONU } }); // arşivde eşleşen madde yoktu, canlıya sorulamadı
  });

  test("uc_adaydan_cogu_yok", async () => {
    const d = duzen({ kararlar: kararlar(6) });
    const [a] = await kos(d, [istek({ atif: kararAtfi() })]);
    expect(a!.liste!.kayitlar).toEqual(kararlar(3).map((k) => expect.objectContaining({ kimlik: kararKunyesi(k).kimlik })));
  });

  test("altinci_atif_kalanlara_gider", async () => {
    const d = duzen();
    const konular = Array.from({ length: 6 }, (_, i) => `sentetik konu ${"abcdef"[i]}bc`);
    for (const k of konular) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("6098", "TÜRK BORÇLAR KANUNU", "344")] });
    const s = await kos(d, konular.map((konu, i) => istek({ ad: `a${i + 1}`, konu })));
    expect(s.map((a) => a.liste!.arama)).toEqual(["tam", "tam", "tam", "tam", "tam", "yapilamadi"]);
    expect(s[5]).toMatchObject({ neden: "istek_payi", kalan: { atif: "a6", arac: "mevzuat_ara", girdi: { ifade: konular[5] } } });
    expect(d.arsiv.istekler).toHaveLength(5);
    expect(d.arsiv.enCokAcik).toBe(3); // arşive aynı anda en çok üç arama
  });

  // Aranmayan atıf, aynı konulu öbür atıfın adaylarını da almaz: aldığı hâlde `kalanlar`da kalsaydı döküm «tam» derken iş eksik görünürdü.
  test("altinci_atif_konusu_ayniysa_da_kalanlara_gider", async () => {
    const d = duzen();
    const konular = [..."abcdea"].map((h) => `sentetik konu ${h}bc`);
    for (const k of konular) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("6098", "TÜRK BORÇLAR KANUNU", "344")] });
    const s = (await kos(d, konular.map((konu, i) => istek({ ad: `a${i + 1}`, konu })))).at(-1)!;
    expect([s.liste, s.neden, s.kalan?.atif]).toEqual([{ arama: "yapilamadi", soz: ADAY_SOZU, kayitlar: [] }, "istek_payi", "a6"]);
  });

  test("canli_aday_aramalari_sirayla", async () => {
    const d = duzen({ kararlar: kararlar(1) });
    await kos(d, [istek({ atif: kararAtfi() }), istek({ ad: "a2" }), istek({ ad: "a3", konu: "başka sentetik konu" }), istek({ ad: "a4", atif: kararAtfi(), konu: "üçüncü sentetik konu" })]);
    expect(d.bekci.enCokAcik["bedesten"]).toBe(1);
    const sira = d.bekci.izler;
    expect(sira[0]).toBe("bedesten/ara");
    expect(sira.lastIndexOf("bedesten/mevzuat_ara")).toBeLessThan(sira.indexOf("bedesten/ara", 1)); // dördüncü atıf öncekileri bekler
  });

  // Kalan yedi istek üç aramaya sırayla yeter (üç ayrılır, bir harcanır); arşivde biten adayların arkasındakiler birlikte başlasaydı üçüncüsüne yetmezdi.
  test("arsivde_biten_aday_canli_sirasini_bozmaz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/mevzuat_ara", async () => (await durul(100), arama([kanunKunyesi({ no: "6098", ad: "TÜRK BORÇLAR KANUNU" })])));
    for (const k of ["arşivdeki konu", "arşivdeki söz"]) d.arsiv.mevzuat.set(k, { ogeler: [arsivKanunu("6098", "TÜRK BORÇLAR KANUNU", "344")] });
    const s = await kos(d, ["canlı konu", "arşivdeki konu", "canlı söz", "arşivdeki söz", "canlı ifade"].map((konu, i) => istek({ ad: `a${i + 1}`, konu })), tut(5, 0));
    expect([s.map((a) => a.liste!.arama), d.bekci.giden.length]).toEqual([["tam", "tam", "tam", "tam", "tam"], 3]);
  });

  test("ayni_konu_bir_kez_aranir", async () => {
    const d = duzen({ kararlar: kararlar(1) });
    const s = await kos(d, [istek({ atif: kararAtfi() }), istek({ ad: "a2", atif: kararAtfi("9. Hukuk Dairesi") })]);
    expect(d.bekci.izler).toEqual(["bedesten/ara", "bedesten/getir"]);
    expect(s[1]!.liste).toEqual(s[0]!.liste);
    expect(s[1]!.belge).toBe(s[0]!.belge); // metin yanıtta iki kez yazılmasın
  });

  test("kaynak_dusunce_aday_yapilamadi", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("http_500"));
    const [a] = await kos(d, [istek({ atif: kararAtfi() })]);
    expect([a!.liste!.arama, a!.neden, a!.kalan!.arac]).toEqual(["yapilamadi", "kaynak_engeli", "karar_ara"]);
  });
});

describe("söz", () => {
  test("aday_sozu_sabit", async () => {
    const d = duzen({ kararlar: kararlar(1) });
    d.arsiv.mevzuat.set(KONU, { ogeler: [arsivKanunu("6098", "TÜRK BORÇLAR KANUNU", "344")] });
    const s = await kos(d, [istek(), istek({ ad: "a2", atif: kararAtfi() }), istek({ ad: "a3", atif: kararAtfi(), konu: "karşılığı gelmeyen konu" })]);
    expect(ADAY_SOZU).toBe("aday; sözünüzü desteklediği doğrulanmadı, metnini okuyun");
    for (const a of s) expect(a.liste!.soz).toBe(ADAY_SOZU);
    expect((s[0]!.liste!.kayitlar[0] as MevzuatKunye).tr_uri).toBe("tr://kanun/6098");
  });

  // Konusu aranabilir bir söz olmayan atıf `kalanlar`a yazılmaz: aynı girdi her çağrıda yine geçersiz olurdu.
  test("aranamayan_konu_aranmaz", async () => {
    const d = duzen();
    for (const [atif, konu] of [
      [KANUN_ATFI, "k"],
      [KANUN_ATFI, '""'],
      [kararAtfi(), "***"],
    ] as const) {
      const [a] = await kos(d, [istek({ atif, konu })]);
      expect([a!.liste, a!.kalan, a!.neden], konu).toEqual([null, null, null]);
    }
    expect([d.bekci.izler, d.arsiv.istekler]).toEqual([[], []]);
  });
});
