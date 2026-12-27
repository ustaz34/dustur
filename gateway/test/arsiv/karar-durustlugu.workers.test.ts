// `karar_ara` neyi aradığını, neyi kestiğini ve neden boş döndüğünü söyler (genel denetim, 27 Aralık 2026). Workers çalışma zamanında, tamamen yerel.
//
// SAHTE olan yalnız dışa açılan dikişlerdir (bekçi, gömme/Vectorize, zaman); D1 ve KV yerel gerçektir (miniflare). Ağ yoktur. Künyeler ve metinler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kararAraZarfi } from "../../src/araclar/karar";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { ADAY_SAYISI } from "../../src/arsiv/ara";
import { arsivKararAra, METIN_SICAKTA_NOTU } from "../../src/arsiv/karar-kolu";
import { donemBasi } from "../../src/arsiv/kota";
import { daireNormal } from "../../src/arsiv/soguk";
import { D1_OKUMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { ARSIV_YOK_NOTU, ARSIVDEN_GELMEDI, SUZGECLE_ARANAMADI } from "../../src/nereden";
import type { CagriSonucu, Sonuc } from "../../src/tipler";
import type { Zarf } from "../../src/zarf";
import gercekManifestler from "../../src/uretilen/manifestler.json";
import aktifJson from "../manifestler/aktif.json";
import { baglamEnv, DB, hataliDb, karar, SAAT, sahteBaglam, temizle, yazBelge } from "./sicak-ortak";

const SOGUK = env.ARSIV_SOGUK;
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });

let istekler: CagriIstegi[];
let canli: Sonuc[];
const bekleyenler: Promise<unknown>[] = [];
const ab = sahteBaglam();

beforeEach(async () => {
  [istekler, canli] = [[], []];
  await temizle();
  await SOGUK.prepare("DELETE FROM kunye").run();
  for (const { name } of (await env.KUNYE_KV.list()).keys) await env.KUNYE_KV.delete(name);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(async () => {
  await Promise.all(bekleyenler.splice(0));
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

/** Kaynak sağlıklıdır; canlı kol `canli`yı döner (yazılmadıysa boş). */
function baglam(arsiv: ArsivBaglami | null = ab, manifestler: FederasyonBaglami["manifestler"] = aktifJson): FederasyonBaglami {
  return {
    env,
    manifestler,
    bekci: () => ({
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => (istekler.push(istek), istek.kaynak === "bedesten" ? arama(canli) : arama([])),
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: { simdi: () => SAAT.getTime(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv,
  };
}
const ara = (g: Record<string, unknown>, arsiv?: ArsivBaglami | null): Promise<Zarf> => kararAraZarfi(baglam(arsiv), g);
const notlari = (z: Zarf): readonly string[] => z.sorgu_yorumu.notlar;
const notu = (z: Zarf, parca: string | RegExp): string | undefined => notlari(z).find((n) => (typeof parca === "string" ? n.includes(parca) : parca.test(n)));

/** Soğuk künyeler (metinleri okunmaz). */
async function sogukYaz(kayitlar: { daire: string; esas: string; karar: string; tarih: string; kaynak?: string }[]): Promise<void> {
  await SOGUK.batch(
    kayitlar.map(({ daire, esas, karar: kararNo, tarih, kaynak = "yargitay" }, i) =>
      SOGUK.prepare(
        "INSERT INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 10, 0, 'p', 0, 1, ?8)",
      ).bind(`${kaynak}:${9000 + i}`, kaynak, daire, daireNormal(daire), esas, kararNo, tarih, "a".repeat(64)),
    ),
  );
}
/** 14 ayrı dairenin aynı esas numaralı kararı. */
const ondortDaire = () => sogukYaz(Array.from({ length: 14 }, (_, i) => ({ daire: `${i + 1}. Hukuk Dairesi`, esas: "2019/512", karar: `2019/${700 + i}`, tarih: "2019-05-06" })));
const NUMARAYLA = { esas_no: "2019/512", tarih_bas: "2019-01-01", tarih_bit: "2019-12-31", alan: ["hukuk", "ceza"] };
const sonGun = (mahkeme: string, gun: string): Promise<void> =>
  env.KUNYE_KV.put(`s1:${mahkeme}`, JSON.stringify({ sinir: gun, enYeni: gun, sonrasi: 0 }), { metadata: { y: Math.floor(SAAT.getTime() / 1000) } });
const KESILDI = "arsiv_kolu_kesildi/boyut";
const kotayiDoldur = () => DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK).run();
const sicakKarar = (i: number, metin: string) => yazBelge(ab, karar({ kimlik: `yargitay:s${i}`, daire: "3. Hukuk Dairesi", esas_no: `2020/${100 + i}`, karar_no: `2021/${200 + i}`, karar_tarihi: "2021-02-03" }), metin, { vektorle: false });

// --- kesilen liste ------------------------------------------------------------------------------------------------------------

describe("gösterilenden çok eşleşme", () => {
  test.each([
    [{}, 10, "14 karardan 10 tanesi", true],
    [{ boyut: 3 }, 3, "14 karardan 3 tanesi", true],
    [{ boyut: 20 }, 14, null, false],
    [{ nereden: "arsiv" }, 10, "14 karardan 10 tanesi", true],
    [{ nereden: "arsiv", boyut: 20 }, 14, null, false],
  ] as const)("numarayla aranan 14 karar, %j", async (ek, gosterilen, soz, kesildi) => {
    await ondortDaire();
    const z = await ara({ ...NUMARAYLA, ...ek });
    expect(z.sonuclar).toHaveLength(gosterilen);
    expect(z.uyari.includes(KESILDI)).toBe(kesildi);
    if (soz === null) expect(notu(z, "tanesi gösterildi")).toBeUndefined();
    else expect(notu(z, soz)).toContain("boyut: 20");
    if (kesildi) expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("toplam yalnız gösterileni sayar ve bunu söyler; yalnız arşive bakan yanıtta sayı da sözü de yoktur", async () => {
    await ondortDaire();
    const z = await ara(NUMARAYLA);
    expect(z.toplam).toBe(10);
    expect(notu(z, /^toplam, /)).toContain("arşivin gösterilmeyen kararları toplamda yoktur");
    expect(notu(await ara({ ...NUMARAYLA, boyut: 20 }), /^toplam, /)).not.toContain("gösterilmeyen");
    const yalniz = await ara({ ...NUMARAYLA, nereden: "arsiv" });
    expect(yalniz.toplam).toBeNull();
    expect(notu(yalniz, /toplam/)).toBeUndefined();
  });

  test("dizinden 20'den çok kayıt geldiyse sayı kesin verilmez", async () => {
    await sogukYaz(Array.from({ length: 23 }, (_, i) => ({ daire: `${i + 1}. Hukuk Dairesi`, esas: "2019/512", karar: `2019/${700 + i}`, tarih: "2019-05-06" })));
    const on = await ara(NUMARAYLA);
    expect(on.uyari).toEqual(expect.arrayContaining(["arsiv_kolu_kesildi/soguk", KESILDI]));
    expect(notu(on, "tanesi gösterildi")).toContain("en az 20 karardan 10 tanesi");
    const yirmi = await ara({ ...NUMARAYLA, boyut: 20 });
    expect(yirmi.sonuclar).toHaveLength(20);
    expect(yirmi.uyari).toEqual(["arsiv_kolu_kesildi/soguk"]);
    const not = notu(yirmi, "20 karar gösterildi");
    expect(not).toContain("başka kararlar olabilir");
    expect(not).not.toContain("boyut");
  });

  test("aynı kararın iki katmandaki kopyası bir sayılır ve sayfada yer tutmaz", async () => {
    await ondortDaire();
    await yazBelge(ab, karar({ kimlik: "yargitay:kopya", daire: "1. Hukuk Dairesi", esas_no: "2019/512", karar_no: "2019/700", karar_tarihi: "2019-05-06" }), "Kira tespiti.", { vektorle: false });
    const z = await ara({ ...NUMARAYLA, metin: "kira tespiti" });
    expect(z.sonuclar).toHaveLength(10);
    expect(notu(z, "tanesi gösterildi")).toContain("14 karardan 10 tanesi");
  });

  test("konu araması: yalnız arşive bakılınca uyarı ve not; iki kol birlikteyken yalnız toplam notu söyler", async () => {
    for (let i = 0; i < 24; i++) await sicakKarar(i, `Kira tespiti ${i}.`);
    const yalniz = await ara({ metin: "kira tespiti", nereden: "arsiv", boyut: 20 });
    expect(yalniz.sonuclar).toHaveLength(20);
    expect(yalniz.uyari).toContain(KESILDI);
    expect(notu(yalniz, "tanesi gösterildi")).toContain("24 karardan 20 tanesi");
    canli = [karar({ kimlik: "bedesten:c1", kaynak: "bedesten", tur: "YARGITAYKARARI", daire: "3. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/1" })];
    const ikisi = await ara({ metin: "kira tespiti" });
    expect(ikisi.uyari).toEqual([]); // listeyi canlı kol taşır; arşivden gelenler yakınlık sırasıyla eklenen birkaç karardır
    expect(ikisi.agent_action_hint).toBe("auto_proceed");
    expect(notu(ikisi, /^toplam, /)).toContain("gösterilmeyen");
  });

  test("konu aramasında aday sınırı dolduysa sayı alt sınırdır", async () => {
    for (let i = 0; i < ADAY_SAYISI + 3; i++) await sicakKarar(i, `Kira tespiti ${i}.`);
    expect(notu(await ara({ metin: "kira tespiti", nereden: "arsiv", boyut: 20 }), "tanesi gösterildi")).toContain(`en az ${ADAY_SAYISI} karardan 20 tanesi`);
  });

  test("havuzu az sayıda uzun karar doldurduysa sayı kesin verilmez; hepsi gösterilse de başka karar olabileceği söylenir", async () => {
    const dolgu = "Dosya kapsamındaki sentetik açıklama metni. ".repeat(45);
    for (let u = 0; u < 8; u++)
      await yazBelge(ab, karar({ kimlik: `yargitay:uzun${u}`, daire: "3. Hukuk Dairesi", esas_no: `2017/${u + 1}`, karar_no: `2018/${u + 1}`, karar_tarihi: "2018-02-03" }), Array.from({ length: 70 }, (_, n) => `${n + 1}. ${"Kira alacağı. ".repeat(6)}${dolgu}`).join("\n\n"), { vektorle: false });
    for (let i = 0; i < 12; i++) await sicakKarar(i, `${dolgu} Kira alacağı. ${dolgu}`);
    const uyan = (await ara({ metin: "kira alacağı", nereden: "arsiv", boyut: 20 })).sonuclar.length;
    expect(uyan).toBeLessThan(20); // 20 kararın hepsi uyuyor, havuza bu kadarı sığdı
    const bes = await ara({ metin: "kira alacağı", nereden: "arsiv", boyut: 5 });
    expect(notu(bes, "tanesi gösterildi")).toContain(`en az ${uyan} karardan 5 tanesi`);
    const yirmi = await ara({ metin: "kira alacağı", nereden: "arsiv", boyut: 20 });
    expect(yirmi.uyari).toContain(KESILDI);
    expect(notu(yirmi, `${uyan} karar gösterildi`)).toContain("başka kararlar olabilir");
    // İki kol birlikteyken uyarı düşmez, toplam notu söyler.
    const ikisi = await ara({ metin: "kira alacağı", boyut: 20 });
    expect(ikisi.uyari).not.toContain(KESILDI);
    expect(notu(ikisi, /^toplam, /)).toContain("gösterilmeyen");
  });

  test("numarayla aramada süzgeç notu dizinin sınırını yazar; sözle aramada aday sayısını", async () => {
    await ondortDaire();
    await sicakKarar(1, "Kira tespiti.");
    expect(notu(await ara({ ...NUMARAYLA, alan: ["ceza"], nereden: "arsiv" }), "arşiv kolu süzgeçleri")).toContain("en çok 20'şer");
    expect(notu(await ara({ metin: "kira tespiti", alan: ["ceza"], nereden: "arsiv" }), "arşiv kolu süzgeçleri")).toContain(`en çok ${ADAY_SAYISI}'şer`);
  });

  test("karşı görüş taraması kendi sınırını kendi anlatır: uyarı almaz", async () => {
    for (let i = 0; i < 6; i++) await sicakKarar(i, `Kira tespiti ${i}.`);
    const kol = await arsivKararAra(ab, { metin: "kira tespiti", isabetAzami: 4 });
    expect([kol.ogeler.length, kol.uyarilar]).toEqual([4, []]);
  });
});

// --- sözün nerede arandığı ----------------------------------------------------------------------------------------------------

describe("arşivde sözün nerede arandığı", () => {
  test("metinle aranan yüksek yargı kararlarında söylenir; yalnız arşive bakılınca «son gün» notundan önce durur", async () => {
    await ondortDaire();
    await sicakKarar(1, "Kira tespiti.");
    await sonGun("yargitay", "2021-11-02");
    expect(notlari(await ara({ metin: "kira tespiti" }))).toContain(METIN_SICAKTA_NOTU);
    const notlar = notlari(await ara({ metin: "kira tespiti", nereden: "arsiv", tarih_bas: "2019-01-01", tarih_bit: "2021-12-31" }));
    expect(notlar.filter((n) => n.includes(METIN_SICAKTA_NOTU) || n.includes("arşivin son günü"))).toEqual([`${METIN_SICAKTA_NOTU}; arşivin son günü: yargitay 2 Kasım 2021, danistay okunamadı`]);
  });

  test("dolu konu aramasında yalnız arşivden sonuç geldiyse ya da liste azsa yazılır: her aramada yinelenen not okunmaz", async () => {
    const liste = (n: number) => Array.from({ length: n }, (_, i) => karar({ kimlik: `bedesten:c${i}`, kaynak: "bedesten", tur: "YARGITAYKARARI", daire: "3. Hukuk Dairesi", esas_no: `2024/${i + 1}`, karar_no: `2025/${i + 1}`, karar_tarihi: "2025-03-04" }));
    canli = liste(10);
    expect(notlari(await ara({ metin: "kira tespiti" }))).not.toContain(METIN_SICAKTA_NOTU);
    canli = liste(9);
    expect(notlari(await ara({ metin: "kira tespiti" }))).toContain(METIN_SICAKTA_NOTU);
    expect(notlari(await ara({ metin: "kira tespiti", boyut: 5 }))).not.toContain(METIN_SICAKTA_NOTU);
    canli = liste(10);
    await sicakKarar(1, "Kira tespiti.");
    expect(notlari(await ara({ metin: "kira tespiti" }))).toContain(METIN_SICAKTA_NOTU);
  });

  test.each([
    ["numara da yazıldı", { metin: "kira tespiti", esas_no: "2019/512", daire: "1. Hukuk Dairesi" }],
    ["metin yok", { esas_no: "2019/512", daire: "1. Hukuk Dairesi" }],
    ["yüksek yargı istenmedi: AYM kararlarının hepsinde söz aranır", { metin: "kira tespiti", mahkeme_duzeyi: ["anayasa"] }],
    ["arşive hiç sorulmadı", { metin: "kira tespiti", nereden: "canli" }],
    ["arşivin aranmadığı sayfa", { metin: "kira tespiti", sayfa: 2 }],
  ])("%s: not düşmez", async (_ad, g) => {
    await ondortDaire();
    expect(notlari(await ara(g))).not.toContain(METIN_SICAKTA_NOTU);
  });
});

// --- boş arama ----------------------------------------------------------------------------------------------------------------

describe("boş arama", () => {
  test("numarayla ve daireyle: yokluk kanıtı olmadığı, kunye_dogrula ve arşivin son günü yazar", async () => {
    await sonGun("yargitay", "2021-11-02");
    const z = await ara({ esas_no: "2023/99999", daire: "9. Hukuk Dairesi" });
    expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(notu(z, "karar olmadığını göstermez")).toMatch(/Yargıtay'ın son .* eksik.*kunye_dogrula/);
    expect(notu(z, "arsiv_sonu: ")).toContain("Yargıtay kararları 2021-11-02 gününe kadar");
  });

  test.each([
    ["konu", { metin: "zürafa çiftliği" }],
    ["konu, eski dönem", { metin: "zürafa çiftliği", tarih_bas: "2019-01-01", tarih_bit: "2019-12-31" }],
    ["konu, istinafla birlikte", { metin: "zürafa çiftliği", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }],
    ["numara", { esas_no: "2023/99999" }],
    ["tanınmayan daire", { metin: "kira", daire: "Ceza" }],
  ])("asıl söz başta durur, bir kez söylenir ve en çok altı not vardır: %s", async (_ad, g) => {
    await sonGun("yargitay", "2021-11-02");
    await sonGun("danistay", "2025-12-30");
    const z = await kararAraZarfi(baglam(ab, gercekManifestler as unknown as FederasyonBaglami["manifestler"]), g); // Yargıtay'ın kendi sitesi kapalıdır
    expect(z.durum).toBe("sonuc_yok");
    expect(notlari(z)[0]).toMatch(/^bos_arama: 0 sonuç böyle bir karar olmadığını göstermez/);
    expect(notlari(z).join("\n").match(/olmadığını göstermez|«karar yok» demek değildir/g)).toHaveLength(1);
    expect(notlari(z).length, notlari(z).join("\n")).toBeLessThanOrEqual(6);
    // Tanınmayan daire bütün düzeylerde sorulur: sitenin ilk derece kararları için genel söz kalır.
    expect([notlari(z)[0]!.includes("Yargıtay'ın kendi sitesi sorulmadı"), notlari(z).some((n) => n.startsWith("kapsam_disi: yargitay"))]).toEqual("daire" in g ? [false, true] : [true, false]);
  });

  test("sözün nerede arandığı ile arşivin son günü tek nottur", async () => {
    await sonGun("yargitay", "2021-11-02");
    const arsivinki = notlari(await ara({ metin: "zürafa çiftliği" })).filter((n) => /daha önce açılmış|gününe kadar/.test(n));
    expect(arsivinki).toHaveLength(1);
    expect(arsivinki[0]).toMatch(/^arsiv_sonu: arşivde Yargıtay kararları 2021-11-02 gününe kadar; sonrası arşivde eksiktir; /);
    expect(arsivinki[0]).toContain(METIN_SICAKTA_NOTU);
  });

  test("canlıya özel aramada da asıl söz başta durur", async () => {
    const z = await ara({ metin: "zürafa çiftliği", nereden: "canli" });
    expect(notlari(z)[0]).toMatch(/^bos_arama: /);
    expect(notlari(z)[1]).toContain("arşive bakılmadı");
  });

  test("KYB araması Yargıtay aramasıdır: eksik aylar söylenir; Danıştay araması için söylenmez", async () => {
    expect(notu(await ara({ metin: '"zürafa"', bedesten_turler: ["KYB"] }), /^bos_arama: /)).toContain("Yargıtay'ın son 6 aydaki kararlarını eksik taşır");
    expect(notu(await ara({ metin: '"zürafa"', bedesten_turler: ["DANISTAYKARAR"] }), /^bos_arama: /)).not.toContain("eksik taşır");
  });

  test("arşiv okunamadıysa bu söylenir, son günü yazılmaz", async () => {
    await sonGun("yargitay", "2021-11-02");
    const z = await ara({ metin: "zürafa çiftliği" }, sahteBaglam({ env: baglamEnv(hataliDb(DB, /parca_fts/).db) }));
    expect(z).toMatchObject({ durum: "sonuc_yok", uyari: expect.arrayContaining(["arsiv_kolu_hata/fts"]) });
    expect(notlari(z)[0]).toContain("arşive tam bakılamadı, karar orada olabilir");
    expect(notlari(z).join("\n")).not.toMatch(/gününe kadar|arsiv_sonu/);
  });

  test("aralık son ayları ve arşivin sonrasını kapsamıyorsa ikisi de yazılmaz; yokluk cümlesi durur", async () => {
    await sonGun("yargitay", "2021-11-02");
    const z = await ara({ esas_no: "2019/99999", daire: "9. Hukuk Dairesi", tarih_bas: "2019-01-01", tarih_bit: "2019-12-31" });
    expect(z.durum).toBe("sonuc_yok");
    expect(notu(z, "karar olmadığını göstermez")).not.toContain("Yargıtay'ın son");
    expect(notu(z, "arsiv_sonu: ")).toBeUndefined();
  });

  test("istinaf ve ilk derece: arşivde yüklü olmadığı yazar; Yargıtay sözü ve kunye_dogrula önerisi yazılmaz", async () => {
    const z = await ara({ esas_no: "2019/4521", mahkeme_duzeyi: ["istinaf", "ilk_derece"], tarih_bas: "2019-01-01", tarih_bit: "2019-12-31" });
    expect(z.durum).toBe("sonuc_yok");
    expect(notu(z, "arşivde istinaf ve ilk derece kararları yüklü değil")).toContain("yalnız canlı kaynağa soruldu");
    expect(notlari(z).join("\n")).not.toMatch(/Yargıtay'ın son|kunye_dogrula|arsiv_sonu/);
  });

  test("arşiv bu süzgeçle aranamadıysa son günü değil bunu söyler", async () => {
    await sonGun("yargitay", "2021-11-02");
    const z = await ara({ esas_no: "2023/99999" });
    expect(z).toMatchObject({ durum: "sonuc_yok", uyari: expect.arrayContaining(["arsiv_kolu_atlandi/soguk_desteklenmiyor"]) });
    expect(notlari(z)).toContain(SUZGECLE_ARANAMADI);
    expect(notu(z, "arsiv_sonu: ")).toBeUndefined();
  });

  test("arşiv aranmadıysa yalnız arşive bakan yanıt da son günü yazmaz", async () => {
    await sonGun("yargitay", "2021-11-02");
    for (const g of [{ esas_no: "2023/99999" }, { metin: "kira", sayfa: 2 }, { metin: "kira", bedesten_turler: ["KYB"] }]) expect(notu(await ara({ ...g, nereden: "arsiv" }), "arşivin son günü"), JSON.stringify(g)).toBeUndefined();
    expect(notu(await ara({ metin: "zürafa", nereden: "arsiv" }), "arşivin son günü")).toBeDefined();
    await kotayiDoldur();
    expect(notu(await ara({ metin: "zürafa", nereden: "arsiv" }), "arşivin son günü")).toBeUndefined();
  });

  test("yokluk cümlesini başka not söylediyse yinelenmez", async () => {
    const z = await ara({ metin: "zürafa çiftliği" });
    expect(z.durum).toBe("sonuc_yok");
    expect(notlari(z).filter((n) => /karar olmadığını göstermez/.test(n))).toHaveLength(1);
    expect(notu(z, "Yargıtay'ın son")).toBeDefined();
  });

  test("Anayasa Mahkemesi araması da yokluk kanıtı olmadığını söyler", async () => {
    const z = await ara({ metin: '"zürafa çiftliği"', mahkeme_duzeyi: ["anayasa"] });
    expect(z.durum).toBe("sonuc_yok");
    expect(notu(z, "karar olmadığını göstermez")).toBeDefined();
  });

  test("sonuç varsa hiçbiri yazılmaz", async () => {
    canli = [karar({ kimlik: "bedesten:1", kaynak: "bedesten", tur: "YARGITAYKARARI", daire: "9. Hukuk Dairesi", esas_no: "2023/99999", karar_no: "2024/1" })];
    const z = await ara({ esas_no: "2023/99999", daire: "9. Hukuk Dairesi" });
    expect(z.durum).toBe("sonuc_var");
    expect(notlari(z).join("\n")).not.toMatch(/olmadığını göstermez|arsiv_sonu/);
  });
});

// --- arşive bakılamadı ----------------------------------------------------------------------------------------------------------

describe("arşive bakılamadı", () => {
  test("aylık okuma hakkı doluysa not yazar, arşivin son günü yazılmaz", async () => {
    await sonGun("yargitay", "2021-11-02");
    await kotayiDoldur();
    const z = await ara({ esas_no: "2023/99999", daire: "9. Hukuk Dairesi" });
    expect(z).toMatchObject({ durum: "sonuc_yok", uyari: ["arsiv_kolu_atlandi/okuma_kotasi"] });
    expect(notu(z, "arşive tam bakılamadı")).toContain("aylık okuma hakkı doldu");
    expect(notu(z, "arsiv_sonu: ")).toBeUndefined();
  });

  test.each([{}, { nereden: "arsiv" }])("okuma hakkı doluyken istinaf için «orada olabilir» ile «yüklü değil» yan yana yazılmaz (%j)", async (ek) => {
    await kotayiDoldur();
    const z = await ara({ metin: "zürafa", mahkeme_duzeyi: ["istinaf"], ...ek });
    expect(notlari(z).filter((n) => /arşive tam bakılamadı|yüklü değil/.test(n))).toEqual([expect.stringContaining("arşive tam bakılamadı")]);
  });

  test("arşivi olmayan kurulum: arızalı gibi görünmez, «bu kurulumda arşiv yok» der", async () => {
    const z = await ara({ metin: "kira tespiti", nereden: "arsiv" }, null);
    expect(istekler).toEqual([]);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kaynak: "arsiv", agent_action_hint: "proceed_with_caveat" });
    expect(notlari(z)[0]).toBe(ARSIV_YOK_NOTU);
    expect(notlari(z).join("\n")).not.toMatch(/okunamadı|yalnız arşivde arandı/);
    expect(notlari(z)).not.toContain(ARSIVDEN_GELMEDI);
  });

  test("yalnız arşivde istinaf arandıysa yüksek yargının son günü yazılmaz, istinafın yüklü olmadığı yazar", async () => {
    await sonGun("yargitay", "2021-11-02");
    const z = await ara({ metin: "kira tespiti", mahkeme_duzeyi: ["istinaf"], nereden: "arsiv" });
    expect(notu(z, "arşivin son günü")).toBeUndefined();
    expect(notu(z, "arşivde istinaf ve ilk derece kararları yüklü değil")).not.toContain("canlı kaynağa soruldu");
  });
});
