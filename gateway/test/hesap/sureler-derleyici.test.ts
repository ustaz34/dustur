// Süre dosyaları derleyicisi (`scripts/sureler.mjs`) testleri.
//
// Her test geçici bir kökte uydurma bir `sureler/` ve küçük bir `kurallar.json` kurar; gerçek dosyalara bakmaz (onları Görev 10 sınar). Kanun numarası gerçektir (derleyici tertibi numarayla sınar), alıntılar uydurmadır.
// Betiğin tip bildirimi yoktur; dinamik `import(url)` ile (tip: any) yüklenir.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { stringify } from "yaml";

import { HESAP_SURELERI, type CezaYolu, type HesapSuresi, type SayimKaydi, type SureKatalogu, type SureKaydi, type Takvim } from "../../src/hesap/tipler";
import { DOGRULAMA_TAZELIK_GUN } from "../../src/uyum/motor";
import type { Dayanak } from "../../src/uyum/tipler";
import { yalnizYillar } from "./deneme-takvimi";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BETIK = join(GATEWAY, "scripts", "sureler.mjs");
const { derle, main, TAZELIK_GUN }: {
  derle(s: { kok: string; taslakDahil?: boolean }): { katalog: SureKatalogu | null; hatalar: string[]; uyarilar: string[] };
  main(argumanlar: string[], cikti: { yaz(s: string): void; hata(s: string): void }): number;
  TAZELIK_GUN: number;
} = await import(/* @vite-ignore */ pathToFileURL(BETIK).href);

// Her derleme yirmi dosya yazıp okur; tek başına bir test 1–5 sn sürer. Sınır yalnız asılı kalma korumasıdır, dolu makinede testi düşürmesin.
vi.setConfig({ testTimeout: 180_000 });

// `--hepsi` doğrulamanın yaşına ve bugünün yılına bakar: gün sabitlenmezse testler 2027'de kendiliğinden düşerdi. Yalnız `Date` sahtedir.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T09:00:00Z") }));
afterEach(() => void vi.useRealTimers());

// --- uydurma dosyalar -----------------------------------------------------------------------------------------------

const KURAL_ADRESI = "tr://kanun/2577/m1/f1";
const SURE_ADRESI = "tr://kanun/2577/m2/f1";
const KURALA_BAGLI: readonly HesapSuresi[] = HESAP_SURELERI.slice(0, 7);

const dayanak = (tr_uri = SURE_ADRESI, alinti = "Başvuru süresi, tebliğden itibaren on beş gündür."): Dayanak => ({
  tr_uri,
  tertip: "5",
  alinti,
  metin_sha256: null,
  dogrulama_tarihi: null,
  dogrulama_kaynagi: null,
});
const DAMGA = { metin_sha256: "a".repeat(64), dogrulama_tarihi: "2026-12-15", dogrulama_kaynagi: "arsiv_tohum" } as const;
const sayiKaynagi = (parametre = "sure") => ({ kural: "kvkk.test.sure", parametre, tr_uri: KURAL_ADRESI });

function sureKaydi(sure: HesapSuresi): SureKaydi {
  const temel: SureKaydi = {
    sure,
    surum: 1,
    durum: "taslak",
    ad: "Deneme süresi",
    baslangic_olayi: "Kararın tebliğ edildiği gün.",
    rejim: "kanun_susuyor",
    kosullar: [],
    gecerli_baslangic: "2017-01-01",
    gecerli_baslangic_notu: "Daha eski başlangıç hesaplanmaz.",
    nitelik: null,
    kullanim: "Bu süre başvuranındır.",
    varsayimlar: [],
    kapsamaz: ["İdari izin günleri hesaba katılmaz."],
    dayanaklar: [],
  };
  if (sure === "kvkk_kurula_sikayet") return { ...temel, sayi_kaynagi: sayiKaynagi(), ikinci_sinir: sayiKaynagi("ust_sinir"), kosullar: ["yanit_tarihi"] };
  if (sure === "kvkk_kurul_karari_uygulama") return { ...temel, sayi_kaynagi: sayiKaynagi(), kosullar: ["teblig"] };
  if (KURALA_BAGLI.includes(sure)) return { ...temel, sayi_kaynagi: sayiKaynagi() };
  const sayili: SureKaydi = { ...temel, uzunluk: { deger: 15, birim: "gun", tr_uri: SURE_ADRESI }, dayanaklar: [dayanak()] };
  switch (sure) {
    case "kabahat_cezasina_basvuru":
    case "ceza_indirimli_odeme":
      return { ...sayili, kosullar: ["teblig", "kanun_no"] };
    case "hukuk_cevap_dilekcesi":
    case "hukuk_istinaf_temyiz":
      return { ...sayili, rejim: "hmk", kosullar: ["teblig", "tatilde_gorulur"], nitelik: { soz: "kesin süre", tr_uri: SURE_ADRESI } };
    case "odeme_emrine_itiraz":
      return { ...sayili, rejim: "iik", kosullar: ["teblig"] };
    case "ise_iade_arabuluculuk":
      return { ...sayili, kosullar: ["teblig"] };
    case "ise_iade_davasi":
      return { ...sayili, rejim: "hmk", ara_verme: "uygulanmaz" };
    case "hakem_heyeti_itiraz":
      return { ...sayili, rejim: "hmk", ara_verme: "tartismali", kosullar: ["teblig", "tatilde_gorulur"] };
    case "idari_dava":
      return {
        ...sayili,
        rejim: "iyuk",
        ara_verme: "uygulanir",
        kosullar: ["teblig", "tatilde_gorulur", "mahkeme"],
        uzunluk: { deger: 60, birim: "gun", tr_uri: SURE_ADRESI },
        uzunluk_vergi: { deger: 30, birim: "gun", tr_uri: SURE_ADRESI },
        dayanaklar: [dayanak(SURE_ADRESI, "Dava süresi, idare mahkemelerinde altmış ve vergi mahkemelerinde otuz gündür.")],
      };
    default:
      return { ...sayili, rejim: "iyuk", ara_verme: sure === "tuketici_cezasina_dava" ? "tartismali" : "uygulanir", kosullar: ["teblig", "tatilde_gorulur"] };
  }
}

type Tatil = Takvim & { surum: number; durum: SureKaydi["durum"]; dayanaklar: Dayanak[] };
type Ceza = { surum: number; durum: SureKaydi["durum"]; tarama: { tarih: string; kanun_sayisi: number; kaynak: string }; kanunlar: CezaYolu[] };
type Kural = { kimlik: string; durum: string; parametreler: { ad: string; deger: unknown; birim: string | null; olcum_baslangici: null }[]; dayanaklar: Dayanak[] };

const sayim = (): SayimKaydi => ({
  surum: 1,
  durum: "taslak",
  rejimler: [
    { kod: "hmk", aciklama: "Birinci rejim.", dayanaklar: [dayanak()] },
    { kod: "iyuk", aciklama: "İkinci rejim.", dayanaklar: [dayanak()] },
    { kod: "iik", aciklama: "Üçüncü rejim.", dayanaklar: [dayanak()] },
    { kod: "kanun_susuyor", aciklama: "Kanun yazmıyor.", dayanaklar: [] },
  ],
  elektronik_teblig: { genel: [dayanak()], vergi: [dayanak()] },
});
const tatil = (): Tatil => ({ surum: 1, durum: "taslak", sabit: [{ ay_gun: "01-01", tur: "tatil" }], dini: yalnizYillar(2026, 2027, 2028).dini, kaynak: "deneme", alinma_tarihi: "2026-12-23", dayanaklar: [dayanak()] });
const ceza = (): Ceza => ({
  surum: 1,
  durum: "taslak",
  tarama: { tarih: "2026-12-24", kanun_sayisi: 2, kaynak: "deneme" },
  kanunlar: [
    { kanun_no: "9998", ad: "Deneme Kanunu", yol: "genel", odeme: "genel", madde: null, not: null },
    { kanun_no: "9997", ad: "Başka Kanun", yol: "baska", odeme: "genel", madde: "m.5", not: null },
  ],
});
const kural = (): Kural => ({
  kimlik: "kvkk.test.sure",
  durum: "ajan_incelemeli",
  parametreler: [
    { ad: "sure", deger: 30, birim: "gun", olcum_baslangici: null },
    { ad: "ust_sinir", deger: 60, birim: "gun", olcum_baslangici: null },
  ],
  dayanaklar: [dayanak(KURAL_ADRESI, "Şikâyet, otuz ve her hâlde altmış gün içinde yapılır."), dayanak("tr://kanun/2577/m1/f2", "Bu süre kırk gündür ve uzatılamaz.")].map((d) => ({ ...d, ...DAMGA })), // yayındaki kural doğrulanmıştır
});

// `any`: testler şemanın kabul etmediği alanları da yazar.
type Dosyalar = { yaml: Record<string, any>; notlar: Record<string, string>; kurallar: Kural[] };

const ORTAK = { sayim: "ortak/sayim", tatil: "ortak/tatil-gunleri", ceza: "ortak/ceza-yollari" } as const;

function dosyalar(): Dosyalar {
  const yaml: Record<string, any> = { [ORTAK.sayim]: sayim(), [ORTAK.tatil]: tatil(), [ORTAK.ceza]: ceza() };
  for (const sure of HESAP_SURELERI) yaml[sure] = sureKaydi(sure);
  return { yaml, notlar: {}, kurallar: [kural()] };
}

const gecici: string[] = [];
afterEach(() => {
  for (const dizin of gecici.splice(0)) rmSync(dizin, { recursive: true, force: true });
});

/** Uydurma dosyaları `degistir` ile bozup geçici bir köke yazar; kökü döner. */
function kur(degistir: (d: Dosyalar) => void = () => {}): string {
  const d = dosyalar();
  degistir(d);
  const kok = mkdtempSync(join(tmpdir(), "sureler-"));
  gecici.push(kok);
  mkdirSync(join(kok, "sureler", "ortak"), { recursive: true });
  mkdirSync(join(kok, "gateway", "src", "uretilen"), { recursive: true });
  writeFileSync(join(kok, "sureler", "README.md"), "# deneme\n");
  writeFileSync(join(kok, "gateway", "src", "uretilen", "kurallar.json"), JSON.stringify({ kurallar: d.kurallar }));
  for (const [ad, belge] of Object.entries(d.yaml)) writeFileSync(join(kok, "sureler", `${ad}.yaml`), stringify(belge));
  for (const [ad, not] of Object.entries(d.notlar)) writeFileSync(join(kok, "sureler", `${ad}.inceleme.md`), not);
  return kok;
}

/** Derleyiciden ayrı yazılmış Kural-ozeti: `durum` ile üç doğrulama alanı çıkar, anahtarlar sıralanır, boşluksuz JSON'un sha256'sı alınır. */
function ozet(belge: any): string {
  const sade = (d: any): any =>
    Array.isArray(d)
      ? d.map(sade)
      : d !== null && typeof d === "object"
        ? Object.fromEntries(
            Object.keys(d)
              .filter((k) => !["metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi"].includes(k))
              .sort()
              .map((k) => [k, sade(d[k])]),
          )
        : d;
  const { durum: _durum, ...gerisi } = belge;
  return createHash("sha256").update(JSON.stringify(sade(gerisi))).digest("hex");
}
const onayNotu = (belge: any): string => `# İnceleme\n\n- İnceleyen: deneme\n- Bakılan sürüm: ${belge.surum} (commit deneme); önceki notlar git geçmişindedir\n\nKural-ozeti: ${ozet(belge)}\n\n## Alıntılar\n\nHepsi bulundu.\n\n## Karar: onay\n`;

/** Bir belgenin bütün dayanaklarını doğrulanmış sayar. */
function damgala(deger: any): void {
  if (deger === null || typeof deger !== "object") return;
  if ("alinti" in deger) Object.assign(deger, DAMGA);
  else Object.values(deger).forEach(damgala);
}
/** Dosyaları `ajan_incelemeli` yapar ve onay notlarını yazar; doğrulama alanlarına dokunmaz. */
function terfiEt(d: Dosyalar, ...adlar: string[]): void {
  for (const ad of adlar) {
    d.yaml[ad].durum = "ajan_incelemeli";
    d.notlar[ad] = onayNotu(d.yaml[ad]);
  }
}
/** Doğrulanmış sayıp terfi ettirir. */
function terfi(d: Dosyalar, ...adlar: string[]): void {
  for (const ad of adlar) damgala(d.yaml[ad]);
  terfiEt(d, ...adlar);
}
const HEPSI = [...Object.values(ORTAK), ...HESAP_SURELERI];

const hatalari = (degistir: (d: Dosyalar) => void): string[] => {
  const { katalog, hatalar } = derle({ kok: kur(degistir), taslakDahil: true });
  expect(katalog === null).toBe(hatalar.length > 0); // yarım katalog dönmez
  return hatalar;
};
/** Tek hata çıkar; `dosya` ile başlar ve `parcalar`ı taşır. */
const tekHata = (degistir: (d: Dosyalar) => void, dosya: string, ...parcalar: string[]): void => {
  const hatalar = hatalari(degistir);
  expect(hatalar).toHaveLength(1);
  expect(hatalar[0]).toMatch(new RegExp(`^sureler/${dosya}\\.yaml: `));
  for (const p of parcalar) expect(hatalar[0]).toContain(p);
};
const gomulu = (kok: string, taslakDahil = false): string[] => {
  const { katalog, hatalar } = derle({ kok, taslakDahil });
  expect(hatalar).toEqual([]);
  return katalog!.sureler.map((s) => s.sure);
};

// --- testler --------------------------------------------------------------------------------------------------------

test("her_sure_eksiksiz", () => {
  const { katalog, hatalar, uyarilar } = derle({ kok: kur(), taslakDahil: true });
  expect(hatalar).toEqual([]);
  expect(uyarilar).toEqual([]);
  expect(katalog!.sureler.map((s) => s.sure)).toEqual([...HESAP_SURELERI]);
  expect(katalog!.sureler.find((s) => s.sure === "idari_dava")).toEqual(sureKaydi("idari_dava"));
  expect(katalog!.sayim).toEqual(sayim());
  const { surum: _s, durum: _d, ...takvim } = tatil();
  expect(katalog!.takvim).toEqual(takvim);
  expect(katalog!.ceza_yollari).toEqual(ceza().kanunlar);
  expect(katalog!.surum).toMatch(/^[0-9a-f]{12}$/);

  tekHata((d) => void delete d.yaml.cayma, "cayma", "dosya yok");
  tekHata((d) => void delete d.yaml[ORTAK.sayim], ORTAK.sayim, "dosya yok");
  tekHata((d) => (d.yaml.yeni_sure = sureKaydi("cayma")), "yeni_sure", "tanınmayan");
  tekHata((d) => (d.yaml["ortak/baska"] = {}), "ortak/baska", "tanınmayan");
  tekHata((d) => (d.yaml.cayma.sure = "mal_teslimi"), "cayma", "mal_teslimi");
});

test("kurala_bagli_surede_sayi_reddedilir", () => {
  const uzunluk = { deger: 15, birim: "gun", tr_uri: SURE_ADRESI };
  tekHata((d) => Object.assign(d.yaml.cayma, { uzunluk, dayanaklar: [dayanak()] }), "cayma", "sayi_kaynagi", "uzunluk", "birlikte");
  tekHata((d) => {
    delete d.yaml.cayma.sayi_kaynagi;
    Object.assign(d.yaml.cayma, { uzunluk, dayanaklar: [dayanak()] });
  }, "cayma", "sayi_kaynagi");
  // öbür yön: sayısı dosyada yazan süre kurala bağlanamaz
  tekHata((d) => {
    delete d.yaml.odeme_emrine_itiraz.uzunluk;
    d.yaml.odeme_emrine_itiraz.sayi_kaynagi = sayiKaynagi();
  }, "odeme_emrine_itiraz", "uzunluk");
});

test("kural_bagi_denetlenir", () => {
  tekHata((d) => (d.yaml.cayma.sayi_kaynagi.kural = "kvkk.test.yok"), "cayma", "uyum kuralı yok: kvkk.test.yok");
  tekHata((d) => (d.yaml.cayma.sayi_kaynagi.parametre = "olmayan"), "cayma", "parametre yok: olmayan");
  // otuz, m1/f1'in alıntısındadır; m1/f2'nin alıntısı «kırk» der
  tekHata((d) => (d.yaml.cayma.sayi_kaynagi.tr_uri = "tr://kanun/2577/m1/f2"), "cayma", "30 gun", "tr://kanun/2577/m1/f2", "alıntıda: 40 gun");
  tekHata((d) => (d.yaml.kvkk_kurula_sikayet.ikinci_sinir.parametre = "olmayan"), "kvkk_kurula_sikayet", "ikinci_sinir");
  tekHata((d) => (d.yaml.kvkk_kurula_sikayet.sayi_kaynagi.parametre = "ust_sinir"), "kvkk_kurula_sikayet", "aynı parametre");

  const birimle = (birim: string | null, deger: unknown = 30) =>
    hatalari((d) => {
      d.kurallar[0]!.parametreler.push({ ad: "yeni", deger, birim, olcum_baslangici: null }); // sayı alıntıdakiyle aynı, birimi değil
      d.yaml.cayma.sayi_kaynagi.parametre = "yeni";
    });
  expect(birimle("gun")).toEqual([]);
  expect(birimle("ay")).toEqual([expect.stringContaining("30 ay")]);
  expect(birimle("yil")).toEqual([expect.stringContaining("birim")]);
  expect(birimle(null)).toEqual([expect.stringContaining("birim")]);
  expect(birimle("gun", "otuz")).toEqual([expect.stringContaining("tam sayı")]);

  // taslağa inen uyum kuralı: hata yok, uyarı var; süre gömülür (çalışırken `kural_yayinda_degil` döner)
  for (const durum of ["taslak", "kaynak_dogrulandi"]) {
    const { katalog, hatalar, uyarilar } = derle({ kok: kur((d) => (d.kurallar[0]!.durum = durum)), taslakDahil: true });
    expect(hatalar).toEqual([]);
    expect(katalog!.sureler.map((s) => s.sure)).toContain("cayma");
    expect(uyarilar).toContainEqual(expect.stringMatching(new RegExp(`^sureler/cayma\\.yaml: .*kvkk\\.test\\.sure.*${durum}`)));
  }
});

test("sayi_ve_birim_alintiyla_ayni", () => {
  // terfi etmiş, onay özeti güncel dosyada bile: doğrulayıcının koşup koşmadığını derleyici bilemez
  const terfili = (ad: string, degistir: (belge: any) => void) =>
    hatalari((d) => {
      degistir(d.yaml[ad]);
      terfi(d, ad);
    });
  const uzunluk = (ad: string, yeni: object, alan = "uzunluk") => terfili(ad, (b) => Object.assign(b[alan], yeni));
  expect(uzunluk("idari_dava", { deger: 90 })).toEqual([expect.stringMatching(/^sureler\/idari_dava\.yaml: uzunluk: 90 gun/)]);
  expect(uzunluk("idari_dava", { birim: "ay" })).toEqual([expect.stringContaining("60 ay")]);
  expect(uzunluk("kabahat_cezasina_basvuru", { birim: "is_gunu" })).toEqual([expect.stringContaining("15 is_gunu")]);
  // alıntıda geçen öbür sayı da yanlıştır
  expect(uzunluk("idari_dava", { deger: 30 })).toEqual([expect.stringContaining("uzunluk: 30 gun")]);
  expect(uzunluk("idari_dava", { deger: 60 }, "uzunluk_vergi")).toEqual([expect.stringContaining("uzunluk_vergi: 60 gun")]);
  expect(terfili("odeme_emrine_itiraz", (b) => (b.dayanaklar[0].alinti = "Başvuru süresi, tebliğden itibaren kırk gündür."))).toEqual([expect.stringContaining("alıntıda: 40 gun")]);
});

test("cumledeki_sure_denetlenir", () => {
  tekHata((d) => d.yaml.cayma.varsayimlar.push("Cayma süresi otuz gün sayıldı."), "cayma", "varsayimlar", "30 gun");
  tekHata((d) => (d.yaml.idari_dava.kullanim = "Bu süre 90 gündür."), "idari_dava", "kullanim", "90 gun");
  expect(hatalari((d) => d.yaml.idari_dava.kapsamaz.push("Ödeme emrinde süre 15 gündür (6183 m.58)."))).toEqual([]);
});

test("taslak_gomulmez", () => {
  // hepsi taslak: hiçbir metin gömülmez, katalog yine geçerlidir
  const { katalog } = derle({ kok: kur() });
  expect(katalog).toMatchObject({ sureler: [], ceza_yollari: [], takvim: { sabit: [], dini: {}, dayanaklar: [] }, sayim: { durum: "taslak", rejimler: [], elektronik_teblig: { genel: [], vergi: [] } } });

  expect(gomulu(kur((d) => terfi(d, ...HEPSI)))).toEqual([...HESAP_SURELERI]);
  const caymaTaslak = kur((d) => {
    terfi(d, ...HEPSI);
    d.yaml.cayma.durum = "taslak";
  });
  expect(gomulu(caymaTaslak)).toEqual(HESAP_SURELERI.filter((s) => s !== "cayma"));
  expect(gomulu(caymaTaslak, true)).toEqual([...HESAP_SURELERI]);
  // yalnız `ajan_incelemeli` hesaplanır (tasarım §4.2): ara durum da gömülmez
  const ortadakiler = (ad: string, durum: string) =>
    gomulu(
      kur((d) => {
        terfi(d, ...HEPSI);
        d.yaml[ad].durum = durum;
      }),
    );
  for (const durum of ["taslak", "kaynak_dogrulandi"]) {
    expect(ortadakiler("cayma", durum)).not.toContain("cayma");
    expect(ortadakiler(ORTAK.sayim, durum)).toEqual([]);
    expect(ortadakiler(ORTAK.tatil, durum)).toEqual([]);
    expect(ortadakiler(ORTAK.ceza, durum)).toEqual(HESAP_SURELERI.filter((s) => s !== "kabahat_cezasina_basvuru" && s !== "ceza_indirimli_odeme"));
  }
});

test("ceza_yollari_yoksa_10_ve_11_gomulmez", () => {
  const { katalog, hatalar, uyarilar } = derle({ kok: kur((d) => void delete d.yaml[ORTAK.ceza]), taslakDahil: true });
  expect(hatalar).toEqual([]);
  expect(katalog!.sureler.map((s) => s.sure)).toEqual(HESAP_SURELERI.filter((s) => s !== "kabahat_cezasina_basvuru" && s !== "ceza_indirimli_odeme"));
  expect(katalog!.ceza_yollari).toEqual([]);
  expect(uyarilar).toEqual([expect.stringMatching(/^sureler\/ortak\/ceza-yollari\.yaml: dosya yok/)]);

  tekHata((d) => (d.yaml[ORTAK.ceza].kanunlar[1].madde = null), ORTAK.ceza, "9997", "madde");
  tekHata((d) => (d.yaml[ORTAK.ceza].kanunlar[0].odeme = "kendi"), ORTAK.ceza, "9998", "madde");
  tekHata((d) => (d.yaml[ORTAK.ceza].kanunlar[1].kanun_no = "9998"), ORTAK.ceza, "9998", "iki kez");
});

test("incelemesiz_terfi_reddedilir", () => {
  const notla = (not: (gecerli: string, belge: any) => string | null, ad: string = "cayma") =>
    hatalari((d) => {
      terfi(d, ad);
      const yeni = not(d.notlar[ad]!, d.yaml[ad]);
      if (yeni === null) delete d.notlar[ad];
      else d.notlar[ad] = yeni;
    });
  expect(notla((n) => n)).toEqual([]);
  expect(notla((n) => n.replaceAll("\n", "\r\n"))).toEqual([]);
  for (const ad of ["cayma", ORTAK.sayim, ORTAK.tatil, ORTAK.ceza]) {
    expect(notla(() => null, ad)).toEqual([expect.stringMatching(new RegExp(`^sureler/${ad}\\.yaml: .*inceleme`))]);
    expect(notla((n) => n.replace(/[0-9a-f]{64}/, "0".repeat(64)), ad)).toEqual([expect.stringContaining("Kural-ozeti")]);
  }
  // özet tutsa da karar «onay» değilse, iki karar varsa ya da satır ekranda görünmüyorsa onay yoktur
  expect(notla((n) => n.replace("## Karar: onay", "## Karar:"))).toEqual([expect.stringContaining("Karar")]);
  expect(notla((n) => n.replace("## Karar: onay", "## Karar: düzelt"))).toEqual([expect.stringContaining("Karar")]);
  expect(notla((n) => `${n}\n- Karar (ikinci bakış): düzelt\n`)).toEqual([expect.stringContaining("Karar")]);
  expect(notla((n) => n.replace("## Karar: onay", "```\n## Karar: onay\n```"))).toEqual([expect.stringContaining("kod bloğu")]);
  expect(notla((n) => n.replace("## Karar: onay", "<!--\n## Karar: onay\n-->"))).toEqual([expect.stringContaining("HTML")]);
  expect(notla((n) => `${n}\n<details>\n`)).toEqual([expect.stringContaining("HTML")]);
  expect(notla((n) => `${n}\nKural-ozeti: ${"0".repeat(64)}\n`)).toEqual([expect.stringContaining("Kural-ozeti")]);

  // içerik değişirse eski onay düşer; yalnız durum ve doğrulama alanları değişirse düşmez
  const sonradan = (degistir: (belge: any) => void) =>
    hatalari((d) => {
      terfi(d, "odeme_emrine_itiraz");
      degistir(d.yaml.odeme_emrine_itiraz);
    });
  expect(sonradan((b) => (b.kapsamaz = ["Başka bir cümle."]))).toEqual([expect.stringContaining("Kural-ozeti")]);
  expect(sonradan((b) => (b.dayanaklar[0].resmi_link = "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=2577&MevzuatTur=1&MevzuatTertip=5"))).toEqual([expect.stringContaining("Kural-ozeti")]);
  expect(sonradan((b) => (b.dayanaklar[0].dogrulama_tarihi = "2026-12-14"))).toEqual([]);
});

test("baska_karar_satiri_onayi_dusurur", () => {
  const ekle = (ek: string) =>
    hatalari((d) => {
      terfi(d, "cayma");
      d.notlar.cayma += `\n${ek}\n`;
    });
  // sözün olumlu mu olumsuz mu olduğuna bakılmaz: karar tek satırda, tek biçimde yazılır
  for (const ret of [
    "## Sonuç: düzelt",
    "Sonuç: onaylanamaz",
    "Sonuç: koşullu onay",
    "Sonuç: düzeltilmesi gerekir",
    "Sonuç: onay (ilk turdaki karar: duzelt; I3 (küçük) kapandı)",
    "Sonuç doğru: kural maddeyle aynı.",
    "## Sonuç\n\nSayı ve ayrıklar doğru.",
    "Kalite: onay",
    "KALİTE: DÜZELTME",
    "(tur 2) Karar: düzelt",
    "- Karar: onay",
    "## Karar: onay",
    "## Karar — düzelt",
    "## Karar\n\ndüzelt",
    "## Son karar: düzelt",
    "**Karar** (bu bölüm)**:** düzelt",
    "Karar (tur 2) (I3): düzelt",
    "Karar (tur 2: I3 (küçük)) — düzelt", // ayracın içindeki iki nokta etiketi bitirmez
    "SON KARAR: DÜZELTİLMELİ",
    "Nihai karar: düzelt",
    "Yeni karar: ret",
    "Genel sonuç: düzelt",
    "- **Kalite: DÜZELTME** (0 Critical)",
    "Sonuç: düzelt".normalize("NFD"), // ayrışık yazım
    "Karar, tur 2: düzelt",
    "- [x] Karar: düzelt",
    "## SONUÇ: DÜZELT",
    "1. Hüküm: ret",
    "> Sonuç: **duzelt**",
    "| Karar | düzelt |",
    "## Karar", // değeri yazılmamış ikinci karar
  ]) {
    // ileti satırı gösterir ve ne yapılacağını söyler
    expect(ekle(ret), ret).toEqual([expect.stringMatching(/^sureler\/cayma\.yaml: .*## Karar: onay.*bulunan: .*,.*Önceki karar/)]);
  }
  for (const serbest of [
    "Önceki karar: düzelt",
    "- Önceki karar (sürüm 1): düzelt",
    "Önceki turda sonuç: düzelt",
    "Kararın kesin olup olmadığı: ret hâlinde m.45'e bakılır.",
    "Sonuçları iki kez hesapladım.",
  ]) {
    expect(ekle(serbest), serbest).toEqual([]);
  }
});

test("bakilan_surum_dosyanin_surumudur", () => {
  const surumle = (satir: string | null, surum = 1) =>
    hatalari((d) => {
      d.yaml.cayma.surum = surum;
      terfi(d, "cayma");
      if (satir !== null) d.notlar.cayma = d.notlar.cayma!.replace(/- Bakılan sürüm: .*\n/, satir);
    });
  expect(surumle(null, 5)).toEqual([]);
  // özet ve karar güncel, ama inceleyen eski sürüme bakmış
  expect(surumle("- Bakılan sürüm: 1\n", 2)).toEqual([expect.stringMatching(/Bakılan sürüm.*2/)]);
  expect(surumle("- Bakılan sürüm: 12\n", 1)).toEqual([expect.stringContaining("Bakılan sürüm")]);
  expect(surumle("- Bakılan sürüm:\n")).toEqual([expect.stringContaining("Bakılan sürüm")]);
  expect(surumle("")).toEqual([expect.stringContaining("Bakılan sürüm")]);
  expect(surumle("- Bakılan sürüm: 1\n- Bakılan sürüm: 1\n")).toEqual([expect.stringContaining("Bakılan sürüm")]);
});

test("dogrulanmamis_dayanak_terfi_edemez", () => {
  const terfili = (durum: string, alan: string, deger: unknown) =>
    hatalari((d) => {
      terfi(d, "odeme_emrine_itiraz");
      d.yaml.odeme_emrine_itiraz.durum = durum;
      d.yaml.odeme_emrine_itiraz.dayanaklar[0][alan] = deger;
    });
  for (const durum of ["kaynak_dogrulandi", "ajan_incelemeli"]) {
    for (const alan of ["metin_sha256", "dogrulama_tarihi", "dogrulama_kaynagi"]) expect(terfili(durum, alan, null)).toEqual([expect.stringContaining(`dayanaklar[0].${alan}`)]);
  }
  expect(terfili("ajan_incelemeli", "dogrulama_tarihi", "2026-02-30")).toEqual([expect.stringContaining("takvimde yok")]);
  expect(terfili("ajan_incelemeli", "dogrulama_tarihi", "2999-01-01")).toEqual([expect.stringContaining("gelecekte")]);
  // tohum donuk bir görüntüdür: kendi gününden sonrasını doğrulayamaz
  expect(terfili("ajan_incelemeli", "dogrulama_tarihi", "2026-12-16")).toEqual([expect.stringContaining("2026-12-15")]);
  // bu hatta yalnız tohum doğrular: elle yazılan canlı kaynak, 180 günlük tazeliği kanıtsız uzatırdı
  expect(terfili("ajan_incelemeli", "dogrulama_kaynagi", "bedesten")).toEqual([expect.stringContaining("bedesten")]);
  expect(terfili("taslak", "dogrulama_kaynagi", "mevzuat_gov")).toEqual([expect.stringContaining("mevzuat_gov")]);
  // ortak dosyaların iç içe dayanakları da aynı denetimden geçer
  expect(
    hatalari((d) => {
      terfi(d, ORTAK.sayim);
      d.yaml[ORTAK.sayim].elektronik_teblig.vergi[0].metin_sha256 = null;
    }),
  ).toEqual([expect.stringContaining("elektronik_teblig.vergi[0].metin_sha256")]);
});

test("tertipsiz_dayanak_reddedilir", () => {
  // taslakta da hatadır: tertipsiz dayanağın yanıttaki resmî bağlantısı boş kalırdı
  tekHata((d) => void delete d.yaml.odeme_emrine_itiraz.dayanaklar[0].tertip, "odeme_emrine_itiraz", "dayanaklar[0].tertip", SURE_ADRESI);
  tekHata((d) => void delete d.yaml[ORTAK.sayim].rejimler[1].dayanaklar[0].tertip, ORTAK.sayim, "rejimler[1].dayanaklar[0].tertip");
  tekHata((d) => void delete d.yaml[ORTAK.tatil].dayanaklar[0].tertip, ORTAK.tatil, "dayanaklar[0].tertip");
  // tertip kanununkidir: yanlış tertip bağlantıyı kırar, eski seri kanunun maddesini arşivde buldurmaz
  tekHata((d) => (d.yaml.odeme_emrine_itiraz.dayanaklar[0].tertip = "3"), "odeme_emrine_itiraz", "dayanaklar[0].tertip", "2577", "5");
  const kanunla = (no: string, tertip: string) => hatalari((d) => (d.yaml.odeme_emrine_itiraz.dayanaklar.push({ ...dayanak(`tr://kanun/${no}/m1`), tertip })));
  for (const [no, tertip] of [["213", "4"], ["2004", "3"], ["7201", "3"], ["6698", "5"], ["4857", "5"], ["7036", "5"]] as const) {
    expect(kanunla(no, tertip)).toEqual([]);
    expect(kanunla(no, tertip === "5" ? "4" : "5")).toEqual([expect.stringContaining(no)]);
  }
  expect(kanunla("1234", "5")).toEqual([expect.stringMatching(/1234.*eşleme/)]); // numaradan tertip çıkarılmaz
  // bağlantı başka kanuna gidemez (kurallar-baglanti.mjs)
  tekHata((d) => (d.yaml.odeme_emrine_itiraz.dayanaklar[0].resmi_link = "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=1234&MevzuatTur=1&MevzuatTertip=5"), "odeme_emrine_itiraz", "MevzuatNo");
});

test("gecersiz_alan_reddedilir", () => {
  tekHata((d) => (d.yaml.cayma.aciklama = "x"), "cayma", "bilinmeyen alan: aciklama");
  tekHata((d) => (d.yaml.odeme_emrine_itiraz.uzunluk.birim = "yil"), "odeme_emrine_itiraz", "/uzunluk/birim");
  tekHata((d) => (d.yaml.odeme_emrine_itiraz.uzunluk.deger = 0), "odeme_emrine_itiraz", "/uzunluk/deger");
  tekHata((d) => (d.yaml.cayma.kapsamaz = []), "cayma", "/kapsamaz");
  tekHata((d) => (d.yaml.cayma.gecerli_baslangic = "2016-12-31"), "cayma", "gecerli_baslangic", "2017-01-01");
  tekHata((d) => (d.yaml.cayma.gecerli_baslangic = "2026-02-30"), "cayma", "gecerli_baslangic", "takvimde yok");
  tekHata((d) => (d.yaml.cayma.durum = "hukukcu_onayli"), "cayma", "/durum");
  tekHata((d) => (d.yaml[ORTAK.sayim].durum = "hukukcu_onayli"), ORTAK.sayim, "/durum");
  // sayının ve niteliğin adresi dosyanın kendi dayanaklarında bulunur
  tekHata((d) => (d.yaml.odeme_emrine_itiraz.uzunluk.tr_uri = KURAL_ADRESI), "odeme_emrine_itiraz", "uzunluk.tr_uri", KURAL_ADRESI);
  tekHata((d) => (d.yaml.idari_dava.uzunluk_vergi.tr_uri = KURAL_ADRESI), "idari_dava", "uzunluk_vergi.tr_uri", KURAL_ADRESI);
  tekHata((d) => (d.yaml.hukuk_cevap_dilekcesi.nitelik.tr_uri = KURAL_ADRESI), "hukuk_cevap_dilekcesi", "nitelik.tr_uri");
  // YAML'ın kendisi
  const kok = kur();
  writeFileSync(join(kok, "sureler", "cayma.yaml"), "sure: cayma\nsure: cayma\n");
  expect(derle({ kok, taslakDahil: true }).hatalar).toEqual([expect.stringMatching(/^sureler\/cayma\.yaml: YAML/)]);
  // uyum kataloğu da adıyla söylenir
  for (const bozuk of ["{", "{}", '{"kurallar": 3}']) {
    const kok2 = kur();
    writeFileSync(join(kok2, "gateway", "src", "uretilen", "kurallar.json"), bozuk);
    expect(derle({ kok: kok2 })).toMatchObject({ katalog: null, hatalar: [expect.stringMatching(/^gateway\/src\/uretilen\/kurallar\.json/)] });
  }
});

test("sureye_gore_sabit_alanlar", () => {
  // tasarım §4.3'ün tablosu: rejim, ara verme ve koşullar dosyada değişemez
  const itiraz = "odeme_emrine_itiraz";
  tekHata((d) => (d.yaml.cayma.rejim = "iik"), "cayma", "rejim", "kanun_susuyor");
  tekHata((d) => void delete d.yaml.idari_istinaf_temyiz.ara_verme, "idari_istinaf_temyiz", "ara_verme", "uygulanir");
  tekHata((d) => (d.yaml.tuketici_cezasina_dava.ara_verme = "uygulanir"), "tuketici_cezasina_dava", "ara_verme", "tartismali");
  tekHata((d) => (d.yaml[itiraz].ara_verme = "uygulanir"), itiraz, "ara_verme");
  // yazılmazsa adli tatil uzaması uygulanır ve işçiye geç tarih çıkar
  tekHata((d) => void delete d.yaml.ise_iade_davasi.ara_verme, "ise_iade_davasi", "ara_verme", "uygulanmaz");
  tekHata((d) => void delete d.yaml.hakem_heyeti_itiraz.ara_verme, "hakem_heyeti_itiraz", "ara_verme", "tartismali");
  tekHata((d) => (d.yaml.hukuk_cevap_dilekcesi.ara_verme = "uygulanmaz"), "hukuk_cevap_dilekcesi", "ara_verme", "yazılmaz");
  for (const [ad, kosullar, eksik] of [
    ["hukuk_cevap_dilekcesi", ["teblig"], "tatilde_gorulur"],
    ["idari_dava", ["teblig", "tatilde_gorulur"], "mahkeme"],
    ["kvkk_kurula_sikayet", [], "yanit_tarihi"],
    ["kabahat_cezasina_basvuru", ["teblig"], "kanun_no"],
    ["kvkk_kurul_karari_uygulama", [], "teblig"],
    ["ise_iade_arabuluculuk", [], "teblig"],
  ] as const) {
    tekHata((d) => (d.yaml[ad].kosullar = [...kosullar]), ad, "kosullar", eksik);
  }
  tekHata((d) => (d.yaml[itiraz].kosullar = ["teblig", "tatilde_gorulur"]), itiraz, "kosullar");
  expect(hatalari((d) => d.yaml.idari_dava.kosullar.reverse())).toEqual([]); // sıra önemsizdir
  // niteliği yalnız 6100 m.94/1'e bağlı iki süre yazar; söz yanıta olduğu gibi girer
  tekHata((d) => (d.yaml.hukuk_cevap_dilekcesi.nitelik.soz = "düzenleyici süre"), "hukuk_cevap_dilekcesi", "nitelik", "kesin süre");
  tekHata((d) => (d.yaml.hukuk_istinaf_temyiz.nitelik = null), "hukuk_istinaf_temyiz", "nitelik");
  tekHata((d) => (d.yaml[itiraz].nitelik = { soz: "kesin süre", tr_uri: SURE_ADRESI }), itiraz, "nitelik");
  // ikinci sayılar
  tekHata((d) => (d.yaml[itiraz].uzunluk_vergi = d.yaml.idari_dava.uzunluk_vergi) && (d.yaml[itiraz].dayanaklar = d.yaml.idari_dava.dayanaklar) && (d.yaml[itiraz].uzunluk = d.yaml.idari_dava.uzunluk), itiraz, "uzunluk_vergi");
  tekHata((d) => void delete d.yaml.idari_dava.uzunluk_vergi, "idari_dava", "uzunluk_vergi");
  tekHata((d) => void delete d.yaml.kvkk_kurula_sikayet.ikinci_sinir, "kvkk_kurula_sikayet", "ikinci_sinir");
  tekHata((d) => (d.yaml.cayma.ikinci_sinir = sayiKaynagi("ust_sinir")), "cayma", "ikinci_sinir");
  // dört rejim, birer kez
  tekHata((d) => d.yaml[ORTAK.sayim].rejimler.pop(), ORTAK.sayim, "kanun_susuyor");
  tekHata((d) => (d.yaml[ORTAK.sayim].rejimler[1].kod = "hmk"), ORTAK.sayim, "iyuk");
  tekHata((d) => (d.yaml[ORTAK.sayim].rejimler[0].dayanaklar = []), ORTAK.sayim, "hmk rejiminin dayanağı yok");
});

test("bayram_yilinda_iki_bayram", () => {
  const dini = (gunler: unknown, kaynak: string | null = "deneme", alinma_tarihi: string | null = "2026-12-23") =>
    hatalari((d) => Object.assign(d.yaml[ORTAK.tatil], { dini: gunler, kaynak, alinma_tarihi }));
  const y2026 = { ramazan: "2026-03-20", kurban: "2026-05-27" };
  expect(dini({}, null, null)).toEqual([]);
  expect(dini({ "2026": y2026 })).toEqual([]);
  // eksik yıl hata değildir: araç o yıla taşan hesapta `tatil_listesi_yok` döner
  expect(dini({ "2024": { ramazan: "2024-04-10", kurban: "2024-06-16" }, "2026": y2026 })).toEqual([]);
  expect(dini({ "2026": { ramazan: "2026-03-20" } })).toEqual([expect.stringMatching(/^sureler\/ortak\/tatil-gunleri\.yaml: .*2026.*kurban/)]);
  expect(dini({ "2026": { kurban: "2026-05-27" } })).toEqual([expect.stringContaining("ramazan")]);
  // ilk gün, altında yazıldığı yıldadır
  expect(dini({ "2026": { ...y2026, kurban: "2027-05-16" } })).toEqual([expect.stringContaining("2027-05-16")]);
  expect(dini({ "2026": { ...y2026, ramazan: "2025-03-30" } })).toEqual([expect.stringContaining("2025-03-30")]);
  expect(dini({ "2026": { ramazan: "2027-03-09", kurban: "2027-05-16" } })).toHaveLength(2);
  // yer değiştirme ve bir aylık kayma: Kurban, Ramazan'dan 66–70 gün sonradır
  expect(dini({ "2026": { ramazan: y2026.kurban, kurban: y2026.ramazan } })).toEqual([expect.stringMatching(/2026.*66/)]);
  expect(dini({ "2026": { ...y2026, ramazan: "2026-02-20" } })).toEqual([expect.stringContaining("96")]);
  expect(dini({ "2026": { ...y2026, kurban: "2026-05-24" } })).toEqual([expect.stringContaining("65")]);
  expect(dini({ "2026": { ...y2026, kurban: "2026-05-25" } })).toEqual([]);
  expect(dini({ "2026": { ...y2026, kurban: "2026-05-29" } })).toEqual([]);
  expect(dini({ "2026": { ...y2026, kurban: "2026-05-30" } })).toEqual([expect.stringContaining("71")]);
  expect(dini({ "2026": { ...y2026, ramazan: "2026-02-30" } })).toEqual([expect.stringContaining("2026-02-30")]);
  expect(dini({ "2026": y2026 }, null)).toEqual([expect.stringContaining("kaynak")]);
  expect(dini({ "2026": y2026 }, "deneme", null)).toEqual([expect.stringContaining("alinma_tarihi")]);
  tekHata((d) => d.yaml[ORTAK.tatil].sabit.push({ ay_gun: "02-30", tur: "tatil" }), ORTAK.tatil, "02-30");
  tekHata((d) => d.yaml[ORTAK.tatil].sabit.push({ ay_gun: "01-01", tur: "yarim" }), ORTAK.tatil, "01-01", "iki kez");
});

const kos = (...argumanlar: string[]): { kod: number; cikti: string } => {
  const satirlar: string[] = [];
  const yazdir = (m: string) => void satirlar.push(m);
  return { kod: main(argumanlar, { yaz: yazdir, hata: yazdir }), cikti: satirlar.join("\n") };
};
const ciktiYolu = (kok: string): string => join(kok, "gateway", "src", "uretilen", "sureler.json");
/** Çıktıdaki «gömülü süre» sayısı; `eksik`: gömülmeyenler. */
const gomuluSayisi = (eksik = 0): string => `gömülü süre: ${HESAP_SURELERI.length - eksik}/${HESAP_SURELERI.length}`;

test("kontrol_farki_gosterir", () => {
  const kok = kur((d) => terfi(d, ...HEPSI));
  const cikti = ciktiYolu(kok);
  expect(kos("--kok", kok, "--kontrol")).toMatchObject({ kod: 1, cikti: expect.stringContaining("dosya yok") });
  expect(existsSync(cikti)).toBe(false); // --kontrol yazmaz
  expect(kos("--kok", kok)).toMatchObject({ kod: 0, cikti: expect.stringContaining(gomuluSayisi()) });
  const metin = readFileSync(cikti, "utf-8");
  expect(JSON.parse(metin)).toEqual(derle({ kok }).katalog);
  expect(kos("--kok", kok, "--kontrol").kod).toBe(0);
  writeFileSync(cikti, metin.replaceAll("\n", "\r\n")); // Windows'ta autocrlf dosyayı CRLF bırakabilir
  expect(kos("--kok", kok, "--kontrol").kod).toBe(0);
  writeFileSync(cikti, metin.replace("Deneme süresi", "Eski ad"));
  expect(kos("--kok", kok, "--kontrol")).toMatchObject({ kod: 1, cikti: expect.stringContaining("güncel değil") });

  // hata varken çıktıya dokunulmaz
  rmSync(join(kok, "sureler", "cayma.yaml"));
  expect(kos("--kok", kok)).toMatchObject({ kod: 1, cikti: expect.stringContaining("sureler/cayma.yaml: dosya yok") });
  expect(readFileSync(cikti, "utf-8")).toContain("Eski ad");
  expect(kos("--bilinmeyen").kod).toBe(1);
});

// Dosya pakete metin olarak girer: girinti paketi büyütür. Tek satır da olmaz, diff'te hangi sürenin değiştiği görünmeli.
test("cikti_girintisizdir_ve_her_kayit_kendi_satirindadir", () => {
  const kok = kur((d) => terfi(d, ...HEPSI));
  expect(kos("--kok", kok).kod).toBe(0);
  const metin = readFileSync(ciktiYolu(kok), "utf-8");
  const katalog = derle({ kok }).katalog!;
  expect(JSON.parse(metin)).toEqual(katalog);
  expect(metin).not.toMatch(/^[ \t]/mu);
  expect(metin).toMatch(/[^\n]\n$/u);
  const satirlar = metin.split("\n").map((s) => s.replace(/,$/u, ""));
  for (const kayit of [...katalog.sureler, ...katalog.ceza_yollari]) expect(satirlar.filter((s) => s === JSON.stringify(kayit))).toHaveLength(1);
  // hiçbir süre gömülmediğinde de geçerli JSON'dur
  const bos = kur();
  expect(kos("--kok", bos).kod).toBe(0);
  expect(JSON.parse(readFileSync(ciktiYolu(bos), "utf-8"))).toMatchObject({ sureler: [], ceza_yollari: [] });
});

test("gomulmeyen_sure_nedeniyle_yazilir", () => {
  const CEZALI = ["kabahat_cezasina_basvuru", "ceza_indirimli_odeme"];
  /** Üç koşu: düz, `--kontrol`, `--hepsi`. Gömülmeyenler üçünde de aynı satırlarla yazılır. */
  const kosular = (degistir: (d: Dosyalar) => void = () => {}) => {
    const kok = kur((d) => {
      terfi(d, ...HEPSI);
      degistir(d);
    });
    const [duz, kontrol, hepsi] = [kos("--kok", kok), kos("--kok", kok, "--kontrol"), kos("--kok", kok, "--hepsi")];
    const satirlar = [duz, kontrol, hepsi].map((k) => k.cikti.split("\n").filter((s) => s.includes("gömülmedi:")));
    expect(satirlar[1]).toEqual(satirlar[0]);
    expect(satirlar[2]).toEqual(satirlar[0]);
    return { kodlar: [duz.kod, kontrol.kod, hepsi.kod], satirlar: satirlar[0]!, hepsi: hepsi.cikti };
  };
  expect(kosular()).toMatchObject({ kodlar: [0, 0, 0], satirlar: [], hepsi: expect.stringContaining(gomuluSayisi()) });

  // taslak bilerek taslak olabilir: yalnız `--hepsi` 1 döner
  for (const durum of ["taslak", "kaynak_dogrulandi"]) {
    const tek = kosular((d) => (d.yaml.cayma.durum = durum));
    expect(tek.kodlar).toEqual([0, 0, 1]);
    expect(tek.satirlar).toEqual([expect.stringMatching(new RegExp(`cayma.*'${durum}'`))]);
    // onaylı iki süre, onaysız listeyi bekler: neden, listenin adıdır
    const liste = kosular((d) => (d.yaml[ORTAK.ceza].durum = durum));
    expect(liste.kodlar).toEqual([0, 0, 1]);
    expect(liste.satirlar).toEqual(CEZALI.map((s) => expect.stringMatching(new RegExp(`${s}.*ortak/ceza-yollari\\.yaml.*'${durum}'`))));
  }
  const yok = kosular((d) => {
    delete d.yaml[ORTAK.ceza];
    delete d.notlar[ORTAK.ceza];
  });
  expect(yok.kodlar).toEqual([0, 0, 1]);
  expect(yok.satirlar).toEqual(CEZALI.map((s) => expect.stringMatching(new RegExp(`${s}.*ortak/ceza-yollari\\.yaml.*yok`))));
  for (const ortak of [ORTAK.sayim, ORTAK.tatil]) {
    const hepsi = kosular((d) => (d.yaml[ortak].durum = "taslak"));
    expect(hepsi.kodlar).toEqual([0, 0, 1]);
    expect(hepsi.satirlar).toEqual(HESAP_SURELERI.map((s) => expect.stringMatching(new RegExp(`${s}.*${ortak}`))));
  }
  // iki neden birden yazılır
  expect(kosular((d) => (d.yaml.kabahat_cezasina_basvuru.durum = d.yaml[ORTAK.ceza].durum = "taslak")).satirlar[0]).toMatch(/kabahat.*'taslak'.*ortak\/ceza-yollari/);
  // uyum kuralı yayından inmişse süre gömülür ama hesaplanmaz
  expect(kosular((d) => (d.kurallar[0]!.durum = "taslak"))).toMatchObject({ kodlar: [0, 0, 1], satirlar: [], hepsi: expect.stringContaining("kvkk.test.sure") });
});

test("hepsi_calisirken_durani_sayar", () => {
  // aracın kendi sınırı (`src/uyum/motor.ts`); derleyici TypeScript okumadığı için sayıyı kendisi taşır
  expect(TAZELIK_GUN).toBe(DOGRULAMA_TAZELIK_GUN);

  const kur2 = (degistir: (d: Dosyalar) => void = () => {}) => {
    const kok = kur((d) => {
      terfi(d, ...HEPSI);
      degistir(d);
    });
    expect(kos("--kok", kok).kod).toBe(0);
    return kok;
  };
  /** `--hepsi`nin kodu ve durduran nedenler; CI'daki `--kontrol` günün geçmesiyle değişmez. */
  const hepsi = (kok: string) => {
    expect(kos("--kok", kok, "--kontrol")).toEqual({ kod: 0, cikti: expect.not.stringContaining("uyarı") });
    const { kod, cikti } = kos("--kok", kok, "--hepsi");
    return { kod, nedenler: cikti.split("\n").filter((l) => l.startsWith("uyarı: ")) };
  };
  const bayat = (adres: string) => ({ kod: 1, nedenler: [`uyarı: doğrulaması yok ya da 180 günden eski: ${adres}`] });
  const TEMIZ = { kod: 0, nedenler: [] };

  // damga 15 Aralık 2026: 180. günün sonuna kadar taze, İstanbul'da gün dönünce bayat
  const kok = kur2();
  expect(hepsi(kok)).toEqual(TEMIZ);
  vi.setSystemTime(new Date("2027-06-13T20:59:00Z"));
  expect(hepsi(kok)).toEqual(TEMIZ);
  vi.setSystemTime(new Date("2027-06-13T21:00:00Z"));
  expect(hepsi(kok)).toEqual({ kod: 1, nedenler: [SURE_ADRESI, KURAL_ADRESI, "tr://kanun/2577/m1/f2"].map((a) => bayat(a).nedenler[0]) });
  vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));

  const eski = (d: Dayanak, adres: string) => Object.assign(d, { tr_uri: adres, dogrulama_tarihi: "2026-06-01" });
  const ESKI = "tr://kanun/2577/m9/f1";
  expect(hepsi(kur2((d) => (eski(d.yaml[ORTAK.tatil].dayanaklar[0], ESKI), terfiEt(d, ORTAK.tatil))))).toEqual(bayat(ESKI));
  expect(hepsi(kur2((d) => (eski(d.yaml[ORTAK.sayim].elektronik_teblig.vergi[0], ESKI), terfiEt(d, ORTAK.sayim))))).toEqual(bayat(ESKI));
  expect(hepsi(kur2((d) => (d.yaml.idari_dava.dayanaklar.push(eski({ ...dayanak(), ...DAMGA }, ESKI)), terfiEt(d, "idari_dava"))))).toEqual(bayat(ESKI));
  // uyum kuralının dayanağı: bayat, izi boş, günü boş
  for (const alan of [{ dogrulama_tarihi: "2026-06-01" }, { metin_sha256: null }, { dogrulama_tarihi: null }]) expect(hepsi(kur2((d) => void Object.assign(d.kurallar[0]!.dayanaklar[1]!, alan))), JSON.stringify(alan)).toEqual(bayat("tr://kanun/2577/m1/f2"));
  // yalnız ikinci sınırın bağlı olduğu kural
  const ikinci = (d: Dosyalar) => {
    d.kurallar.push({ ...kural(), kimlik: "kvkk.test.ust" });
    eski(d.kurallar[1]!.dayanaklar[1]!, ESKI);
    d.yaml.kvkk_kurula_sikayet.ikinci_sinir.kural = "kvkk.test.ust";
    terfiEt(d, "kvkk_kurula_sikayet");
  };
  expect(hepsi(kur2(ikinci))).toEqual(bayat(ESKI));
  // hiçbir süreye bağlı olmayan kural kimseyi durdurmaz
  expect(hepsi(kur2((d) => void d.kurallar.push({ ...kural(), kimlik: "kvkk.test.bagsiz", dayanaklar: [dayanak(ESKI)] })))).toEqual(TEMIZ);

  const bayramsiz = (...yillar: number[]) => ({ kod: 1, nedenler: yillar.map((y) => `uyarı: bayram günleri yok: ${y}`) });
  const takvimle = (alanlar: object) => hepsi(kur2((d) => (Object.assign(d.yaml[ORTAK.tatil], alanlar), terfiEt(d, ORTAK.tatil))));
  expect(takvimle({ dini: {}, kaynak: null, alinma_tarihi: null })).toEqual(bayramsiz(2026, 2027));
  expect(takvimle({ dini: yalnizYillar(2025, 2027).dini })).toEqual(bayramsiz(2026));
  expect(takvimle({ dini: yalnizYillar(2025, 2026).dini })).toEqual(bayramsiz(2027));
  expect(takvimle({ dini: yalnizYillar(2026, 2027).dini })).toEqual(TEMIZ);
});

test("hepsi_son_kirk_bes_gunde_kalan_gunu_soyler", () => {
  // damga 15 Aralık 2026: son taze gün 13 Haziran 2027 (İstanbul)
  const kok = kur((d) => terfi(d, ...HEPSI));
  expect(kos("--kok", kok).kod).toBe(0);
  const satirlar = (gun: string, ...kip: string[]) => {
    vi.setSystemTime(new Date(`${gun}T09:00:00Z`));
    const { kod, cikti } = kos("--kok", kok, ...kip);
    return [kod, cikti.split("\n").filter((s) => s.includes("gün kaldı"))];
  };
  const kaldi = (n: number) => [0, [`doğrulama: ${n} gün kaldı (son gün 2027-06-13); yenilenmezse ertesi gün hiçbir süre hesaplanmaz`]];
  expect(satirlar("2027-04-28", "--hepsi")).toEqual([0, []]);
  expect(satirlar("2027-04-29", "--hepsi")).toEqual(kaldi(45));
  expect(satirlar("2027-06-12", "--hepsi")).toEqual(kaldi(1));
  expect(satirlar("2027-06-13", "--hepsi")).toEqual(kaldi(0));
  expect(satirlar("2027-06-14", "--hepsi")).toEqual([1, []]); // artık «uyarı» satırları konuşur
  expect(satirlar("2027-06-12", "--kontrol")).toEqual([0, []]);
});

test("hepsi_yazmaz_ve_guncelligi_de_sinar", () => {
  const kok = kur((d) => terfi(d, ...HEPSI));
  expect(kos("--kok", kok, "--hepsi")).toMatchObject({ kod: 1, cikti: expect.stringContaining("dosya yok") });
  expect(existsSync(ciktiYolu(kok))).toBe(false);
  writeFileSync(ciktiYolu(kok), "{}\n");
  expect(kos("--kok", kok, "--hepsi")).toMatchObject({ kod: 1, cikti: expect.stringContaining("güncel değil") });
  expect(readFileSync(ciktiYolu(kok), "utf-8")).toBe("{}\n");
});

test("komut_satiri_taslagi_gommez", () => {
  // `sureler.json`u üreten yol budur; `--kontrol` da aynı yoldan geçtiği için CI taslağı göremezdi
  const kok = kur((d) => {
    terfi(d, ...HEPSI);
    d.yaml.cayma.durum = "taslak";
  });
  const r = spawnSync(process.execPath, [BETIK, "--kok", kok], { encoding: "utf-8", timeout: 120_000 });
  expect(r).toMatchObject({ status: 0, stdout: expect.stringContaining(gomuluSayisi(1)) });
  const katalog: SureKatalogu = JSON.parse(readFileSync(ciktiYolu(kok), "utf-8"));
  expect(katalog.sureler.map((s) => s.sure)).toEqual(HESAP_SURELERI.filter((s) => s !== "cayma"));
  rmSync(ciktiYolu(kok));
  expect(spawnSync(process.execPath, [BETIK, "--kok", kok, "--kontrol"], { encoding: "utf-8", timeout: 120_000 }).status).toBe(1); // CI çıkış koduna bakar
});

test("ozet_yazdirilir", () => {
  const kok = kur();
  const ozetle = (ad: string) => kos("--ozet", join(kok, "sureler", `${ad}.yaml`));
  expect(ozetle("odeme_emrine_itiraz")).toEqual({ kod: 0, cikti: ozet(sureKaydi("odeme_emrine_itiraz")) });
  expect(ozetle(ORTAK.sayim)).toEqual({ kod: 0, cikti: ozet(sayim()) });
  expect(ozetle("yeni_sure").kod).toBe(1);
});

test("surum_iceriktir", () => {
  const surum = (degistir?: (d: Dosyalar) => void) => derle({ kok: kur(degistir), taslakDahil: true }).katalog!.surum;
  const ilk = surum();
  expect(surum()).toBe(ilk);
  // YAML'daki anahtar sırası içerik değildir
  expect(surum((d) => (d.yaml.cayma = Object.fromEntries(Object.entries(d.yaml.cayma).reverse())))).toBe(ilk);
  const degisenler: ((d: Dosyalar) => void)[] = [
    (d) => (d.yaml.cayma.ad = "Başka ad"),
    (d) => (d.yaml[ORTAK.sayim].rejimler[0].aciklama = "Başka açıklama."),
    (d) => d.yaml[ORTAK.tatil].sabit.push({ ay_gun: "04-23", tur: "tatil" }),
    (d) => (d.yaml[ORTAK.ceza].kanunlar[0].yol = "belirsiz"),
  ];
  expect(new Set([ilk, ...degisenler.map((d) => surum(d))]).size).toBe(5);
});
