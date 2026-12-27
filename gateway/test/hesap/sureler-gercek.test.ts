// Gerçek süre dosyalarının sınavı: `sureler/` derleyiciden geçer, alıntılar kanun metninde aranır (K4), derlenmiş katalogda kesin söz yoktur (K5) ve sürelerin hepsi tarih verir.
//
// Bozma testleri, dosyaların geçici kopyasını bozup derler: derleyicinin göremediği ama bir süreyi sessizce susturan yanlış burada yakalanmalıdır.
// Onaylı dosyada içerik değişikliğini önce `Kural-ozeti` durdurur; bozulan dosya bu yüzden `taslak`a çekilir, özetin durdurduğu ayrıca sınanır.
// Alıntı sınavı git'e girmeyen kanun metni dosyasını ister (`gateway/.tohum-onbellek/`); yoksa atlanır, ağdan indirilmez.
// Betiklerin tip bildirimi yoktur; dinamik `import(url)` ile (tip: any) yüklenir.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { HESAP_SURELERI, type HesapGirdisi, type SureKatalogu } from "../../src/hesap/tipler";
import { sureHesapla } from "../../src/hesap/yurut";
import { trKucuk } from "../../src/turkce";
import { yasakSozBul } from "../yardimci/yasak-sozler";
import { BUGUN, gercekKurallar, sureDosyasi } from "./ornek-katalog";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const betik = (ad: string): Promise<any> => import(/* @vite-ignore */ pathToFileURL(join(KOK, "gateway", "scripts", ad)).href);
type Derleme = { katalog: SureKatalogu | null; hatalar: string[]; uyarilar: string[]; gomulmeyen: { sure: string; neden: string }[] };
const { derle, DOSYALAR }: { derle(s: { kok: string; taslakDahil?: boolean }): Derleme; DOSYALAR: string[] } = await betik("sureler.mjs");
const { main: dogrula } = await betik("sureler-dogrula.mjs");
const { ONBELLEK_DIZINI, TOHUM } = await betik("kural-dogrula/tohum.mjs");
const TOHUM_VAR = existsSync(join(ONBELLEK_DIZINI, `maddeler-${TOHUM.commit.slice(0, 12)}.parquet`));

vi.setConfig({ testTimeout: 180_000 });

beforeAll(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});

// --- bozulacak kopya ------------------------------------------------------------------------------------------------

const gecici: string[] = [];
afterEach(() => {
  for (const dizin of gecici.splice(0)) rmSync(dizin, { recursive: true, force: true });
});

/** Gerçek dosyaların geçici kopyasında verilen süre dosyalarını bozar ve `durum`larını yazar; kökü döner. Bir şey değiştirmeyen bozma hatadır. */
function bozukKok(adlar: readonly string[], boz: (yaml: string) => string, durum: "taslak" | "ajan_incelemeli" = "taslak"): string {
  const kok = mkdtempSync(join(tmpdir(), "sureler-gercek-"));
  gecici.push(kok);
  cpSync(join(KOK, "sureler"), join(kok, "sureler"), { recursive: true });
  const uretilen = join("gateway", "src", "uretilen");
  mkdirSync(join(kok, uretilen), { recursive: true });
  cpSync(join(KOK, uretilen, "kurallar.json"), join(kok, uretilen, "kurallar.json"));
  for (const ad of adlar) {
    const yol = join(kok, "sureler", `${ad}.yaml`);
    const eski = readFileSync(yol, "utf-8");
    const yeni = boz(eski);
    expect(yeni, ad).not.toBe(eski);
    expect(yeni.match(/^durum: \S+$/gmu), ad).toHaveLength(1);
    writeFileSync(yol, yeni.replace(/^durum: \S+$/mu, `durum: ${durum}`));
  }
  return kok;
}

// --- derleme ----------------------------------------------------------------------------------------------------------

const TEMIZ = { hatalar: [], uyarilar: [], gomulmeyen: [] };
const gercek = derle({ kok: KOK, taslakDahil: true });
const katalog = gercek.katalog!;

test("sureler_gercek: bütün süreler ve üç ortak dosya hatasız, uyarısız derlenir", () => {
  expect(gercek).toMatchObject(TEMIZ);
  expect(katalog.sureler.map((s) => s.sure)).toEqual(HESAP_SURELERI);
  // resmî takvim: deneme verisi değil
  expect(katalog.takvim.kaynak).toMatch(/Diyanet/u);
  expect(Object.keys(katalog.takvim.dini)).toEqual(expect.arrayContaining(["2024", "2025", "2026", "2027", "2028"]));
});

/** İncelemesi biten dosyalar; taslağın notunda `Kural-ozeti` yoktur. */
const ONAYLILAR = DOSYALAR.filter((ad) => sureDosyasi<{ durum: string }>(ad).durum === "ajan_incelemeli");

// İnceleme notları kopyada olduğu gibi durur: her dosyanın yalnız bir cümlesi değişir, sayı ve alıntı değişmez.
test("bozma: onaylı dosyanın içeriği değişip `Kural-ozeti` yenilenmezse derleyici durur, onaylı dosyaların hepsinde", () => {
  const kok = bozukKok(ONAYLILAR, (y) => y.replace(/^( *(?:kullanim|aciklama|kaynak): ")/mu, "$1Değişti: "), "ajan_incelemeli");
  const OZET = /: inceleme notunda tek 'Kural-ozeti: ([0-9a-f]{64})' satırı olmalı \(bulunan: "Kural-ozeti: ([0-9a-f]{64})"\)/u;
  for (const taslakDahil of [false, true]) {
    const { katalog: k, hatalar } = derle({ kok, taslakDahil });
    expect(k).toBeNull();
    expect(hatalar.map((h) => h.split(OZET)[0])).toEqual(ONAYLILAR.map((ad) => `sureler/${ad}.yaml`));
    for (const h of hatalar) expect(OZET.exec(h)![1], h).not.toBe(OZET.exec(h)![2]);
  }
  expect(DOSYALAR).toHaveLength(HESAP_SURELERI.length + 3);
  expect(ONAYLILAR.length).toBeGreaterThanOrEqual(19); // ilk on altı süre ve üç ortak dosya taslağa dönmemeli
});

test("derlenmiş katalogda kesin söz yok (K5)", () => {
  const dizgeler = (deger: unknown): string[] =>
    typeof deger === "string" ? [deger] : deger === null || typeof deger !== "object" ? [] : Object.entries(deger).flatMap(([alan, v]) => (alan === "alinti" ? [] : dizgeler(v)));
  const metinler = dizgeler(katalog);
  expect(metinler.length).toBeGreaterThan(1_000);
  const KESIN = /son gün(?:ü)? şudur|süreniz doldu|kaçırmadınız|son gününüz/u;
  // «mahkemenin kararı kesindir» kullanıcının süresini değil, kararın niteliğini söyler (ceza yolları notları)
  const kusurlu = metinler.filter((m) => KESIN.test(trKucuk(m)) || yasakSozBul(m.replace(/(karar[ıi]?) kesindir/gu, "$1")).length > 0);
  expect(kusurlu).toEqual([]);
});

// --- her süre hesaplanır ------------------------------------------------------------------------------------

/** Her süreye bugün başlayan sorular. Burada yalnız tarih çıkıp çıkmadığına bakılır; günlerin kendisi `ornekler.test.ts`tedir. */
const EKLER: Partial<Record<HesapGirdisi["sure"], Partial<HesapGirdisi>[]>> = {
  kvkk_kurula_sikayet: [{ yanit_tarihi: "yok" }, { yanit_tarihi: BUGUN }],
  kabahat_cezasina_basvuru: [{ kanun_no: "5326" }],
  ceza_indirimli_odeme: [{ kanun_no: "5326" }],
  idari_dava: [{ mahkeme: "idare" }, { mahkeme: "vergi" }],
  idari_para_cezasi: [{ kanun_no: "5326" }, { kanun_no: "6698" }, { kanun_no: "6502" }],
};
const SORULAR = [...HESAP_SURELERI, "idari_para_cezasi" as const].flatMap((sure) => (EKLER[sure] ?? [{}]).map((ek): HesapGirdisi => ({ sure, baslangic: BUGUN, ...ek })));

/** Tarih vermeyen sorular, nedeniyle. Boş liste: hepsi hesaplanıyor. */
async function susanlar(k: SureKatalogu): Promise<string[]> {
  const liste: string[] = [];
  for (const g of SORULAR) {
    const { sonuc } = await sureHesapla(g, { katalog: k, kurallar: gercekKurallar(), bugun: BUGUN, ab: null });
    const tarihli = ["tek_tarih", "iki_tarih"].includes(sonuc.durum) && sonuc.en_erken !== null && sonuc.en_gec !== null;
    if (!tarihli) liste.push(`${g.sure}: ${sonuc.neden}`);
  }
  return liste;
}

describe("her süre hesaplanır", () => {
  test("gerçek katalogla her süre tarih verir", async () => {
    expect(new Set(SORULAR.map((g) => g.sure)).size).toBe(HESAP_SURELERI.length + 1);
    expect(await susanlar(katalog)).toEqual([]);
  });

  test.each([
    ["yol", ["kabahat_cezasina_basvuru: kanun_bilinmiyor", "idari_para_cezasi: kanun_bilinmiyor"]],
    ["odeme", ["ceza_indirimli_odeme: kanun_bilinmiyor"]],
  ])("bozma: ceza yolları listesinde `%s: genel` kalmazsa derleyici susar, sınav yakalar", async (alan, beklenen) => {
    const bozuk = derle({ kok: bozukKok(["ortak/ceza-yollari"], (y) => y.replaceAll(`${alan}: genel`, `${alan}: belirsiz`)), taslakDahil: true });
    expect(bozuk).toMatchObject(TEMIZ);
    expect(await susanlar(bozuk.katalog!)).toEqual(beklenen);
  });

  test("bozma: ileri bir `gecerli_baslangic`ı derleyici görmez, sınav her sürede yakalar", async () => {
    const bozuk = derle({ kok: bozukKok(HESAP_SURELERI, (y) => y.replace(/^gecerli_baslangic: [0-9-]+/mu, "gecerli_baslangic: 2027-01-01")), taslakDahil: true });
    expect(bozuk).toMatchObject(TEMIZ);
    expect(await susanlar(bozuk.katalog!)).toEqual(SORULAR.map((g) => `${g.sure}: kural_o_tarihte_yoktu`));
  });
});

// --- K4 ------------------------------------------------------------------------------------------------------------------

describe("alıntı ve sayı (K4)", () => {
  const SEKIZ_GUN = (y: string) => y.replace("deger: 7,", "deger: 8,");
  const SEKIZ_GUN_ALINTISI = (y: string) => y.replace("yedi gün içinde", "sekiz gün içinde");
  const itiraz = (boz: (y: string) => string) => bozukKok(["odeme_emrine_itiraz"], boz);

  test("bozma: sayı ile alıntının sayısı ayrılırsa dosya derlenmez", () => {
    for (const boz of [SEKIZ_GUN, SEKIZ_GUN_ALINTISI]) {
      const { katalog: k, hatalar } = derle({ kok: itiraz(boz), taslakDahil: true });
      expect(k).toBeNull();
      expect(hatalar.join("\n")).toMatch(/odeme_emrine_itiraz\.yaml: .*uzunluk/u);
    }
  });

  /** @returns doğrulayıcının çıkış kodu ve satırları */
  async function dogrulayici(kok: string): Promise<{ kod: number; satirlar: string[]; hatalar: string[] }> {
    const satirlar: string[] = [];
    const hatalar: string[] = [];
    const kod = await dogrula([], { kok, bugun: () => BUGUN, cikti: { yaz: (s: string) => satirlar.push(s), hata: (s: string) => hatalar.push(s) } });
    return { kod, satirlar, hatalar };
  }

  test.skipIf(!TOHUM_VAR)("sürelerin ve iki ortak dosyanın her alıntısı kanun metninde birebir geçer", async () => {
    const { kod, satirlar, hatalar } = await dogrulayici(KOK);
    expect(hatalar).toEqual([]);
    expect(kod).toBe(0);
    const tamam = satirlar.flatMap((s) => /^(\S+)\.yaml: tamam \((\d+) alıntı\)$/u.exec(s)?.slice(1) ?? []);
    expect(tamam.filter((_, i) => i % 2 === 0)).toEqual([...HESAP_SURELERI, "ortak/sayim", "ortak/tatil-gunleri"]);
    expect(tamam.filter((_, i) => i % 2 === 1)).not.toContain("0");
  });

  test.skipIf(!TOHUM_VAR)("bozma: sayı ve alıntı birlikte uydurulursa derlenir, doğrulayıcı yakalar", async () => {
    const kok = itiraz((y) => SEKIZ_GUN(SEKIZ_GUN_ALINTISI(y)));
    expect(derle({ kok, taslakDahil: true })).toMatchObject(TEMIZ);
    const { kod, hatalar } = await dogrulayici(kok);
    expect(kod).toBe(1);
    expect(hatalar).toEqual(["odeme_emrine_itiraz.yaml: dayanaklar[0]: alıntı metinde birebir geçmiyor"]);
  });
});
