// Aracın kesin söz vermediği (tasarım §2, K5): kodun, örnek kataloğun ve süre dosyalarının cümleleri ile üretilen yanıtlar taranır. Kanundan alıntı taranmaz.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, test, vi } from "vitest";

import { SURE_BILGISI } from "../../src/hesap/metinler";
import { HESAP_SURELERI, type HesapGirdisi, type SureKaydi, type Teblig, type UcDeger } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import { trKucuk } from "../../src/turkce";
import { yasakSozBul } from "../yardimci/yasak-sozler";
import { BUGUN, dosya, gercekKatalog, gercekKurallar, ornekKatalog, sureDosyasi, SURELER_DIZINI } from "./ornek-katalog";

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

/** Kullanıcıya kesin gün ya da kesin hüküm bildiren sözler. */
const KESIN_SOZLER = [/son gün(?:ü)? şudur/u, /süreniz (?:doldu|bitti|geçti)/u, /süre (?:doldu|kaçtı)/u, /kaçır(?:dınız|madınız)/u, /son gününüz/u, /yetişti(?:niz|rdiniz)/u, /hukukçu onaylı(?!\s*değil)/u];
const kesinSozler = (metin: string): string[] => [...KESIN_SOZLER.flatMap((k) => k.exec(trKucuk(metin))?.[0] ?? []), ...yasakSozBul(metin)];

/** Nesnedeki bütün dizgeler; `alinti` dışında. */
function dizgeler(deger: unknown): string[] {
  if (typeof deger === "string") return [deger];
  if (deger === null || typeof deger !== "object") return [];
  return Object.entries(deger).flatMap(([alan, v]) => (alan === "alinti" ? [] : dizgeler(v)));
}

/** `src/hesap/` dosyasının yorumları atılmış kodu. */
const yorumsuz = (ad: string): string => dosya(`../../src/hesap/${ad}.ts`).replace(/\/\*[\s\S]*?\*\//gu, "").replace(/(^|\s)\/\/.*$/gmu, "");

test("tarayıcı arananı bulur", () => {
  for (const kotu of ["Son gün şudur: 4 Ocak.", "SÜRENİZ DOLDU.", "Süreyi kaçırmadınız.", "Son gününüz 4 Ocak.", "Bu gün kesindir."]) expect(kesinSozler(kotu), kotu).not.toEqual([]);
  expect(kesinSozler("En geç tarih geçmeden sürenin bittiğini varsaymayın; ajan incelemeli, hukukçu onaylı değil.")).toEqual([]);
});

test("metinler.ts ve örnek katalog", () => {
  const kod = yorumsuz("metinler");
  expect(kod.length).toBeGreaterThan(5_000);
  expect(kesinSozler(kod)).toEqual([]);
  expect(dizgeler(ornekKatalog()).flatMap(kesinSozler)).toEqual([]);
});

test("cümleler yalnız metinler.ts'tedir", () => {
  for (const ad of ["yurut", "katalog"]) {
    const dizgeListesi = [...yorumsuz(ad).matchAll(/"[^"\n]*"|`[^`]*`/gu)].map((m) => m[0].slice(1, -1));
    expect(dizgeListesi.length, ad).toBeGreaterThan(5);
    // iki sözcükten uzun dizge cümledir
    expect(dizgeListesi.filter((d) => d.split(/\s+/u).length > 2), ad).toEqual([]);
  }
});

test("süre dosyaları", () => {
  const adlar = ["", "ortak/"].flatMap((alt) => readdirSync(join(SURELER_DIZINI, alt)).filter((d) => d.endsWith(".yaml")).map((d) => `${alt}${d.replace(".yaml", "")}`));
  expect(adlar).toHaveLength(HESAP_SURELERI.length + 3); // üç ortak dosya
  // «mahkemenin kararı kesindir» aracın sözü değil, kanunun mahkeme kararına verdiği niteliktir (ceza yolları notları)
  const temizle = (m: string): string => m.replace(/(karar[ıi]?) kesindir/gu, "$1");
  for (const ad of adlar) expect(dizgeler(sureDosyasi(ad)).map(temizle).flatMap(kesinSozler), ad).toEqual([]);
});

test("süre yayında değilken yazılan ad ve madde, süre dosyasındakiyle aynıdır", () => {
  for (const sure of HESAP_SURELERI) {
    const { ad, uzunluk, sayi_kaynagi } = sureDosyasi<SureKaydi>(sure);
    expect(SURE_BILGISI[sure], sure).toEqual({ ad, tr_uri: (uzunluk ?? sayi_kaynagi)!.tr_uri });
  }
});

test("üretilen yanıtlar: her süre, her koşul", async () => {
  const b = { katalog: gercekKatalog(), kurallar: gercekKurallar(), bugun: BUGUN, ab: null };
  const TEBLIGLER: (Teblig | undefined)[] = [undefined, "elektronik", "fiziki"];
  const TATIL: UcDeger[] = ["evet", "hayir", "bilinmiyor"];
  const girdiler: HesapGirdisi[] = [...HESAP_SURELERI, "idari_para_cezasi" as const].flatMap((sure) =>
    ["2024-03-01", "2025-07-05", "2026-06-15", "2026-08-14", "2026-10-13", "2026-10-21"].flatMap((baslangic) =>
      TEBLIGLER.flatMap((teblig) => TATIL.map((tatilde_gorulur): HesapGirdisi => ({ sure, baslangic, tatilde_gorulur, mahkeme: "vergi", yanit_tarihi: "yok", ...(!sure.endsWith("_dava") && { kanun_no: "5326" }), ...(teblig && { teblig }) }))),
    ),
  );
  // tarih verilmeyen ceza soruları: genel yol, kendi yolu, belirsiz, taranmamış, kendi süresi olan iki kanun
  for (const sure of ["kvkk_cezasina_dava", "tuketici_cezasina_dava", "idari_dava", "kabahat_cezasina_basvuru", "ceza_indirimli_odeme"] as const)
    for (const kanun_no of ["2918", "4854", "3194", "9999", "6698", "6502", "213"]) girdiler.push({ sure, baslangic: "2026-10-13", kanun_no });
  const metinler = new Set<string>();
  const hesaplanan = new Set<string>();
  for (const g of girdiler) {
    const y = await sureHesapla(g, b);
    if (y.sonuc.neden === null) hesaplanan.add(y.sonuc.sure);
    for (const m of dizgeler(y)) metinler.add(m);
  }
  // hiç hesaplanmayan sürenin cümleleri taranmamış olurdu
  expect(hesaplanan).toEqual(new Set(HESAP_SURELERI));
  expect(metinler.size).toBeGreaterThan(300);
  for (const m of metinler) {
    expect(kesinSozler(m), m).toEqual([]);
    expect(m, m).not.toMatch(/undefined|null|NaN|\[object|\s{2}|\.\.|(?<!\d)\.(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü])|^\s|^yarım/u);
  }
});
