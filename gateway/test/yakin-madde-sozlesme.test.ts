// `yakin_maddeler` ve `kanun_dili` sözleşmesi (tasarım 2026-12-24-konu-aramasi §3, §6): zod ile JSON Şema aynı girdiyi kabul eder ve reddeder.
// Python aynası aynı yer kuralını `adapters-tr/tests/test_zarf_sozlesme.py` içinde sınar.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { expect, test } from "vitest";

import { MEVZUAT_ARA_TANIMI, MevzuatAraGirdisi } from "../src/araclar/mevzuat";
import { YakinMadde } from "../src/tipler";
import { Zarf } from "../src/zarf";

type Json = any;

const SOZLESME = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "contract");
const json = (...yol: string[]): Json => JSON.parse(readFileSync(join(SOZLESME, ...yol), "utf-8"));
const fixture = (ad: string): Json => json("fixtures", "zarf", `${ad}.json`);

const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
const zarfSemasi = json("schemas", "zarf.schema.json");
ajv.addSchema(zarfSemasi);
const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });

/** Zarf iki tarafta da kabul (`true`) ya da iki tarafta da red (`false`). */
function ikiTaraf(zarf: Json, beklenen: boolean, bilgi: string): void {
  expect(Zarf.safeParse(zarf).success, `zod: ${bilgi}`).toBe(beklenen);
  expect(semaKabul(zarf), `şema: ${bilgi}`).toBe(beklenen);
}
const yakinli = (yakin_maddeler: unknown, taban = "gecerli_sonuc_var"): Json => ({ ...fixture(taban), yakin_maddeler });

const ADRES = { tr_uri: "tr://kanun/6098/m344" };
const NUMARA = { kanun: "2004", madde: "62" };

test("yer_kurali", () => {
  const gecerli: Json[] = [
    { neden: "kanun_dili", ...ADRES },
    { neden: "kanun_dili", ...NUMARA },
    { neden: "sozluk", soz: "ödeme emrine itiraz", ...NUMARA, baslik: "b".repeat(60) },
    { neden: "kanun_dili", ...ADRES, kanun: null, madde: null, baslik: null }, // null = yazılmamış
    { neden: "kanun_dili", tr_uri: null, ...NUMARA },
    { neden: "kanun_ici", kanun: "6098", maddeler: "345 Kira bedeli / Dava açma süresi ve kararın etkisi" },
  ];
  for (const oge of gecerli) {
    ikiTaraf(yakinli([oge]), true, JSON.stringify(oge));
    expect(YakinMadde.parse(oge)).toEqual(oge); // ayrıştırma alan eklemez
  }
  const gecersiz: Json[] = [
    { neden: "kanun_dili", ...ADRES, ...NUMARA },
    { neden: "kanun_dili", ...ADRES, kanun: "6098" },
    { neden: "kanun_dili", ...ADRES, madde: "344" },
    { neden: "kanun_dili", kanun: "2004" },
    { neden: "kanun_dili", madde: "62" },
    { neden: "kanun_dili", kanun: "2004", madde: null },
    { neden: "kanun_dili" },
    { neden: "sozluk", soz: "kira tespit" },
    { neden: "sozluk", ...ADRES }, // soz yok
    { neden: "kanun_dili", soz: "kira tespit", ...ADRES }, // soz yalnız sözlükte
    { neden: "kanun_dili", ...ADRES, baslik: "b".repeat(61) },
    { neden: "kanun_dili", ...ADRES, baslik: "" },
    { neden: "kanun_dili", kanun: "2004", madde: "" },
    { neden: "kanun_dili", kanun: "", madde: "62" },
    { neden: "kanun_dili", kanun: "KHK-703", madde: "1" },
    { neden: "sozluk", soz: "kira tespit", kanun: "609812", madde: "344" },
    { neden: "sozluk", soz: "", ...ADRES },
    { neden: "sozluk", soz: "  ", ...ADRES },
    { neden: "kanun_dili", kanun: "2004", madde: "6".repeat(21) },
    { neden: "kanun_dili", tr_uri: "https://ornek.invalid/6098" },
    { neden: "kanun_ici", kanun: "6098", maddeler: "" },
    { neden: "kanun_ici", kanun: "609812", maddeler: "345 Dava açma süresi" },
    { neden: "kanun_ici", kanun: "KHK-703", maddeler: "1 Amaç" },
    { neden: "kanun_ici", kanun: "6098", maddeler: "345 Dava açma süresi", ...ADRES },
    { neden: "eslesti", ...ADRES },
    { ...ADRES },
  ];
  for (const oge of gecersiz) ikiTaraf(yakinli([oge]), false, JSON.stringify(oge));
});

// `\s` her dilde aynı küme değildir: U+FEFF yalnız JS'te, U+0085 yalnız Python ve Rust'ta, U+001C–U+001F yalnız Python `re`de boşluktur. Python testi aynı adı taşır.
test("yalniz_bosluktan_olusan_soz_ve_maddeler_red", () => {
  const ogeler = (metin: string): Json[] => [
    { neden: "sozluk", soz: metin, ...ADRES },
    { neden: "kanun_ici", kanun: "6098", maddeler: metin },
  ];
  for (const bosluk of ["\uFEFF", "\u0085", "\u001C", "\u001F", "\u00A0", "\u3000", " \uFEFF\u0085\n"]) {
    for (const oge of ogeler(bosluk)) ikiTaraf(yakinli([oge]), false, `${oge.neden} ${JSON.stringify(bosluk)}`);
    for (const oge of ogeler(`${bosluk}kira`)) ikiTaraf(yakinli([oge]), true, `${oge.neden} ${JSON.stringify(bosluk)}kira`);
  }
});

test("bos_liste_ve_on_dorduncu_oge_red", () => {
  const ogeler = (n: number) => Array.from({ length: n }, (_, i) => ({ neden: "kanun_dili", tr_uri: `tr://kanun/6098/m${i + 1}` }));
  ikiTaraf(yakinli([]), false, "boş liste");
  ikiTaraf(yakinli(ogeler(1)), true, "1 öge");
  ikiTaraf(yakinli(ogeler(13)), true, "13 öge");
  ikiTaraf(yakinli(ogeler(14)), false, "14 öge");
});

test("alan_yoksa_zarfta_anahtar_yok", () => {
  expect("yakin_maddeler" in Zarf.parse(fixture("gecerli_sonuc_var"))).toBe(false);
});

test("erisilemeyen_kaynakta_alan_bulunmaz_sonuc_yokta_bulunabilir", () => {
  const liste = [{ neden: "sozluk", soz: "kira tespit", ...ADRES }];
  ikiTaraf(yakinli(liste, "gecerli_sonuc_yok"), true, "sonuc_yok");
  ikiTaraf(yakinli(liste, "gecerli_kaynak_erisilemedi"), false, "kaynak_erisilemedi");
  ikiTaraf(yakinli(null, "gecerli_kaynak_erisilemedi"), true, "kaynak_erisilemedi, null");
});

test("kanun_dili_ifadesiz_olmaz", () => {
  const kanun_dili = "mal rejiminin tasfiyesi";
  const red = MevzuatAraGirdisi.safeParse({ mevzuat_no: "6098", kanun_dili });
  expect(red.success).toBe(false);
  expect(red.error!.issues.map((i) => i.path)).toEqual([["kanun_dili"]]);
  expect(MevzuatAraGirdisi.parse({ ifade: "mal paylaşımı", kanun_dili })).toEqual({ ifade: "mal paylaşımı", kanun_dili });
  const kabul = (deger: string): boolean => MevzuatAraGirdisi.safeParse({ ifade: "mal paylaşımı", kanun_dili: deger }).success;
  expect(kabul("m".repeat(250))).toBe(true);
  expect(kabul("m".repeat(251))).toBe(false);
  expect(kabul(" m ")).toBe(false);
  expect(kabul("")).toBe(false);
});

test("aciklama_yakin_maddeleri_dayanak_saymaz", () => {
  const { description } = MEVZUAT_ARA_TANIMI;
  expect(description).toContain(
    "Sıra: adında ifade geçenler (en çok 3), eşleşen maddesi olanlar, öbürleri. " +
      "yakin_maddeler (varsa) konuya yakın olabilecek maddelerdir: eşleşmiş sayılmaz, metnini açmadan dayanak göstermeyin. ",
  );
  expect([...description].length).toBeLessThanOrEqual(2048);
  expect(MevzuatAraGirdisi.shape.kanun_dili.description).toBe("Aynı konunun kanundaki adı (ör. boşanmada mal paylaşımı için: mal rejiminin tasfiyesi). Bilmiyorsanız yazmayın.");
});
