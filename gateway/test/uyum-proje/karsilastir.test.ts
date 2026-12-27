// Karar kayıtlarını bugünkü kurallarla karşılaştıran betik (`tools/uyum-proje/karsilastir.mjs`). Düz Node, ağ yok; kayıtlar, profiller ve kural kimlikleri uydurmadır.
// Kapıya giden yol ve gerçek araç yanıtı `kapi.test.ts`tedir.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { afterEach, describe, expect, test } from "vitest";

import { calistir, istekleriKur, karsilastir } from "../../../tools/uyum-proje/karsilastir.mjs";
import type { KararKaydi, VarsayimDegeri } from "../../../tools/uyum-proje/kayit.mjs";
import { Zarf } from "../../src/zarf";
import { betikIhlalleri } from "../yardimci/betik-izinleri";
import { uyumYasakSozBul } from "../yardimci/uyum-yasak-sozler";

type Json = any;
const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const BETIK = join(KOK, "tools", "uyum-proje", "uyum-karsilastir.mjs");
const ornek = (ad: string): Json => JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "uyum-karsilastirma", ad), "utf-8"));

const ISLEM = "e_ticaret.test.islem_kaydi";
const YURT_DISI = "kvkk.test.yurt_disi_sistem";
const PROFIL = ornek("kaynagi-degisen.json").sonuclar[0].profil as Record<string, unknown>;
const SIMDI = Date.UTC(2027, 0, 20, 12);
const GUN = 86_400_000;

const kayit = (no: string, kurallar: Record<string, number>, varsayim: Record<string, VarsayimDegeri> = {}): KararKaydi => ({
  no,
  tarih: "2027-01-12",
  varsayim,
  kurallar: Object.entries(kurallar).map(([kimlik, surum]) => ({ kimlik, surum })),
  katalog: "f299c404bf2e",
});
const ozetOrnegi = ornek("kaynagi-degisen.json").sonuclar[0].yukumlulukler_ozeti[0];
type YanitSecenegi = { surumler?: Record<string, number>; gruplar?: { sayi: number; kimlikler: string[] }[]; istenen?: string[]; uyari?: string[]; nobet?: Json; sonuc?: Json; zarf?: Json };
/** `uyum_kontrol` yanıtı: verilen kurallar özette, gruplar koşullu gruplarda. Sözleşmeye uyduğu her kuruluşta sınanır. */
function yanit({ surumler = {}, gruplar = [], istenen, uyari = [], nobet, sonuc = {}, zarf = {} }: YanitSecenegi): Json {
  const z = ornek("kaynagi-degisen.json");
  z.uyari = ["hukuki_gorus_degildir", ...uyari];
  z.sorgu = istenen === undefined ? {} : { kimlikler: istenen };
  Object.assign(z.sonuclar[0], {
    yukumlulukler_ozeti: Object.entries(surumler).map(([kimlik, surum]) => ({ ...ozetOrnegi, kimlik, surum })),
    kosullu_gruplari: gruplar.map((g) => ({ alan: "kvkk", netlestiren_alanlar: [], ...g })),
    kaynak_nobeti: nobet === undefined ? { durum: "guncel", son_denetim: "2027-01-17", degisen: [] } : nobet,
    ...sonuc,
  });
  Object.assign(z, zarf);
  expect(Zarf.safeParse(z).error?.issues ?? []).toEqual([]);
  return z;
}
const durumlar = (kayitlar: KararKaydi[], yanitlar: Json[], profil: Json = PROFIL) => karsilastir(kayitlar, profil, yanitlar).bulgular.map((b) => [b.no, b.kimlik, b.durum]);

const dizinler: string[] = [];
afterEach(() => {
  for (const yol of dizinler.splice(0)) rmSync(yol, { recursive: true, force: true });
});
const metni = (k: KararKaydi): string => `---\n${Object.entries(k).map(([a, d]) => `${a}: ${JSON.stringify(d)}`).join("\n")}\n---\nSeçilen yol: Örnek.\n`;
function proje(kayitlar: KararKaydi[], profil: Json = PROFIL, ek: Record<string, string> = {}): string {
  const yol = mkdtempSync(join(tmpdir(), "uyum-karsilastir-"));
  dizinler.push(yol);
  mkdirSync(join(yol, "hukuk"));
  for (const k of kayitlar) writeFileSync(join(yol, "hukuk", `${k.no}-ornek.md`), metni(k));
  if (profil !== null) writeFileSync(join(yol, "hukuk", "profil.json"), JSON.stringify(profil));
  for (const [ad, metin] of Object.entries(ek)) writeFileSync(join(yol, ad), metin);
  return yol;
}
/** Betiği süreç açmadan koşar; `yanitlar` dosyaya yazılıp `--yanit` ile verilir. */
async function kos(yol: string, argumanlar: string[], yanitlar: Json[] = [], simdi = SIMDI) {
  const cikti: string[] = [];
  const hata: string[] = [];
  const dosyalar = yanitlar.map((y, i) => {
    const d = join(yol, `yanit-${i + 1}.json`);
    writeFileSync(d, typeof y === "string" ? y : JSON.stringify(y));
    return d;
  });
  const kod = await calistir(["--dizin", join(yol, "hukuk"), ...argumanlar, ...(dosyalar.length > 0 ? ["--yanit", ...dosyalar] : [])], {
    ortam: {},
    getir: () => Promise.reject(new Error("test ağa çıkamaz")),
    saat: { simdi: () => simdi, bekle: async () => undefined },
    yaz: (s: string) => void cikti.push(s),
    hataYaz: (s: string) => void hata.push(s),
  });
  const hepsi = [...cikti, ...hata].join("\n");
  expect(uyumYasakSozBul(hepsi), hepsi).toEqual([]);
  expect(hepsi).not.toMatch(/değişiklik yok/i);
  return { kod, cikti: cikti.join("\n"), hata: hata.join("\n") };
}

describe("karsilastir", () => {
  test("ornek_yanitlar_sozlesmeye_uyar", () => {
    for (const ad of ["kaynagi-degisen.json", "kirpilmis.json", "donmeyen.json"]) expect(Zarf.safeParse(ornek(ad)).error?.issues ?? [], ad).toEqual([]);
  });

  test("surumu_artan_her_kural_bulunur", () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 4, [YURT_DISI]: 6 }), kayit("0003", { [YURT_DISI]: 6 }), kayit("0004", { "kvkk.test.imha": 1 })];
    const { bulgular } = karsilastir(kayitlar, PROFIL, [yanit({ surumler: { [ISLEM]: 4, [YURT_DISI]: 7, "kvkk.test.imha": 2 } })]);
    expect(bulgular).toEqual([
      { no: "0001", kimlik: YURT_DISI, durum: "yeni_surum", ayrinti: "kayıtta sürüm 6, bugün 7" },
      { no: "0003", kimlik: YURT_DISI, durum: "yeni_surum", ayrinti: "kayıtta sürüm 6, bugün 7" },
      { no: "0004", kimlik: "kvkk.test.imha", durum: "yeni_surum", ayrinti: "kayıtta sürüm 1, bugün 2" },
    ]);
  });

  test("ayni_surumde_bulgu_yok", () => {
    const s = karsilastir([kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: true })], PROFIL, [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(s).toEqual({ bulgular: [], son_denetim: "2027-01-17" });
  });

  test("ozetteki_surum_yeter: tam, koşullu ve iki özet listesi aynı sayılır", () => {
    const tam = JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "zarf", "gecerli_uyum.json"), "utf-8")).sonuclar[0].yukumlulukler[0];
    const listeler: Json[] = [
      { yukumlulukler: [{ ...tam, kimlik: ISLEM, surum: 5 }] },
      { kosullu: [{ ...tam, kimlik: ISLEM, surum: 5, netlestiren_alanlar: [], tetik: {} }] },
      { yukumlulukler_ozeti: [{ ...ozetOrnegi, surum: 5 }] },
      { kosullu_ozeti: [{ ...ozetOrnegi, surum: 5 }] },
    ];
    for (const sonuc of listeler) expect(durumlar([kayit("0001", { [ISLEM]: 4 })], [yanit({ sonuc })]), Object.keys(sonuc)[0]).toEqual([["0001", ISLEM, "yeni_surum"]]);
  });

  test("kaynagi_degisen_isaretlenir: madde ve neden yazılır, sürüm bulgusunu örtmez", () => {
    const y = ornek("kaynagi-degisen.json");
    expect(karsilastir([kayit("0001", { [ISLEM]: 4 }), kayit("0002", { "kvkk.test.imha": 2 })], PROFIL, [y]).bulgular).toEqual([
      { no: "0001", kimlik: ISLEM, durum: "kaynagi_degisti", ayrinti: "dayandığı kaynak değişti (6563 m.11): madde metni farklı; kural henüz düzeltilmedi" },
    ]);
    expect(durumlar([kayit("0001", { [ISLEM]: 3 })], [y])).toEqual([["0001", ISLEM, "yeni_surum"], ["0001", ISLEM, "kaynagi_degisti"]]);
    // yalnız uyarıda yazan değişiklik de atlanmaz
    expect(durumlar([kayit("0001", { [ISLEM]: 4 })], [yanit({ surumler: { [ISLEM]: 4 }, uyari: [`kaynagi_degisti:${ISLEM}`] })])).toEqual([["0001", ISLEM, "kaynagi_degisti"]]);
    // kapının beklenmedik değerleri çıktıya geçmez: kaçış dizisi taşıyan madde, bilinmeyen neden
    y.sonuclar[0].kaynak_nobeti.degisen[0] = { kimlik: ISLEM, maddeler: ["6563 m.11", "\u001b[2J", "a\n::error::b"], neden: "constructor", ilk_gorulme: "2027-01-17" };
    expect(karsilastir([kayit("0001", { [ISLEM]: 4 })], PROFIL, [y]).bulgular[0]!.ayrinti).toBe("dayandığı kaynak değişti (6563 m.11): nedeni bilinmiyor; kural henüz düzeltilmedi");
    for (const [neden, parca] of [["alinti_yok", "alıntı maddede bulunamadı"], ["madde_yok", "madde bulunamadı"]]) {
      y.sonuclar[0].kaynak_nobeti.degisen[0].neden = neden;
      expect(karsilastir([kayit("0001", { [ISLEM]: 4 })], PROFIL, [y]).bulgular[0]!.ayrinti).toContain(parca);
    }
  });

  test("bayat_kural_bulgudur: yalnız kayıttaki kural için, sürüm bulgusunu örtmez", () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 4, [YURT_DISI]: 6 })];
    const uyari = [`bayat_kural:${ISLEM}`, `bayat_kural:${YURT_DISI}`, "bayat_kural:kvkk.test.kayitta_olmayan"];
    const { bulgular } = karsilastir(kayitlar, PROFIL, [yanit({ surumler: { [ISLEM]: 4, [YURT_DISI]: 7 }, uyari })]);
    const BAYAT = { no: "0001", durum: "bayat_kural", ayrinti: "kapıdaki doğrulaması eski: dayandığı madde o günden sonra değişmiş olabilir" };
    expect(bulgular).toEqual([{ ...BAYAT, kimlik: ISLEM }, { no: "0001", kimlik: YURT_DISI, durum: "yeni_surum", ayrinti: "kayıtta sürüm 6, bugün 7" }, { ...BAYAT, kimlik: YURT_DISI }]);
  });

  test("gruba_dusen_gorulemedi: grup listesinde yazan da yalnız sayıda duran da", () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 4, "kvkk.test.grupta": 1, "kvkk.test.gizli_bir": 1, "kvkk.test.gizli_iki": 1 })];
    expect(durumlar(kayitlar, [ornek("kirpilmis.json")])).toEqual([["0001", "kvkk.test.grupta", "gorulemedi"], ["0001", "kvkk.test.gizli_bir", "gorulemedi"], ["0001", "kvkk.test.gizli_iki", "gorulemedi"]]);
    // yükümlülük grupları da sayılır: gizli kural varken yokluk kesin değildir
    for (const g of [{ sayi: 1, kimlikler: [ISLEM] }, { sayi: 5, kimlikler: [] }]) {
      const y = yanit({ sonuc: { yukumlulukler_gruplari: [{ alan: "e_ticaret", netlestiren_alanlar: [], ...g }] } });
      expect(durumlar([kayit("0001", { [ISLEM]: 4 })], [y]), String(g.sayi)).toEqual([["0001", ISLEM, "gorulemedi"]]);
    }
    // sürümü yazmayan özet (eski kapı) kuralın dönmediğini göstermez
    const eski = yanit({ surumler: { [ISLEM]: 4 } });
    delete eski.sonuclar[0].yukumlulukler_ozeti[0].surum;
    expect(durumlar([kayit("0001", { [ISLEM]: 4 })], [eski])).toEqual([["0001", ISLEM, "gorulemedi"]]);
  });

  test("donmeyen_kural_artik_donmuyor: yalnız kesinse", () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 4, "e_ticaret.test.kaldirilan": 2 })];
    expect(durumlar(kayitlar, [ornek("donmeyen.json")])).toEqual([["0001", "e_ticaret.test.kaldirilan", "artik_donmuyor"]]);
    // gizli kural bırakmayan yanıtta da kesindir
    expect(durumlar(kayitlar, [yanit({ surumler: { [ISLEM]: 4 }, gruplar: [{ sayi: 1, kimlikler: ["kvkk.test.grupta"] }] })])).toEqual([["0001", "e_ticaret.test.kaldirilan", "artik_donmuyor"]]);
    // istenmemiş kural kırpılmış yanıtta görünmüyorsa ve görünmeyen iki kuraldan hangisinin dönmediği belli değilse: kesin değil
    const istenmemis = yanit({ surumler: { [ISLEM]: 4 }, gruplar: [{ sayi: 5, kimlikler: [] }], istenen: [ISLEM], uyari: ["yanit_kirpildi"] });
    const ikiGorunmeyen = yanit({ surumler: { [ISLEM]: 4 }, gruplar: [{ sayi: 5, kimlikler: [] }], istenen: ["e_ticaret.test.kaldirilan", "kvkk.test.imha"], uyari: ["filtre_yok_sayildi", "yanit_kirpildi"] });
    // kapı «yok sayıldı» demediyse görünmeyen tek kural da kırpılmıştır, dönmüyor değildir
    const uyarisiz = yanit({ surumler: { [ISLEM]: 4 }, gruplar: [{ sayi: 5, kimlikler: [] }], istenen: [ISLEM, "e_ticaret.test.kaldirilan"], uyari: ["yanit_kirpildi"] });
    for (const y of [istenmemis, ikiGorunmeyen, uyarisiz]) expect(durumlar(kayitlar, [y])).toEqual([["0001", "e_ticaret.test.kaldirilan", "gorulemedi"]]);
    expect(durumlar(kayitlar, [])).toContainEqual(["0001", ISLEM, "gorulemedi"]);
  });

  test("kayittaki_surum_bugunkunden_buyukse_gorulemedi", () => {
    expect(karsilastir([kayit("0001", { [ISLEM]: 5 })], PROFIL, [yanit({ surumler: { [ISLEM]: 4 } })]).bulgular).toEqual([
      { no: "0001", kimlik: ISLEM, durum: "gorulemedi", ayrinti: "kayıtta sürüm 5, yanıtta 4" },
    ]);
  });

  test("varsayim_profille_uyusmazsa: değer yazılmaz, alanın adı yazılır", () => {
    const y = [yanit({})];
    const bak = (varsayim: Record<string, VarsayimDegeri>, profil: Json = PROFIL) => karsilastir([kayit("0005", {}, varsayim)], profil, y).bulgular;
    expect(bak({ yurt_disi_aktarim: false })).toEqual([{ no: "0005", kimlik: null, durum: "varsayim_degisti", ayrinti: "«yurt_disi_aktarim» varsayımı profil.json ile aynı değil" }]);
    expect(bak({ sektor: "saas" })).toEqual([{ no: "0005", kimlik: null, durum: "varsayim_degisti", ayrinti: "«sektor» varsayımı profil.json'da yok" }]);
    expect(bak({ calisan_sayisi: 12, kisisel_veri: true }).map((b) => b.ayrinti)).toEqual(["«calisan_sayisi» varsayımı profil.json ile aynı değil"]);
    expect(bak({ sektor: "bilinmiyor" })).toEqual([]); // yazılmamış alan bilinmiyor demektir
    expect(bak({ yurt_disi_aktarim: "bilinmiyor" })).toHaveLength(1);
    const ulkeli = { ...PROFIL, sunucu_ulkeleri: ["TR", "DE"] };
    expect(bak({ sunucu_ulkeleri: ["DE", "TR"] }, ulkeli)).toEqual([]);
    for (const ulkeler of [["TR"], ["TR", "DE", "US"], ["TR", "US"], []]) expect(bak({ sunucu_ulkeleri: ulkeler }, ulkeli), ulkeler.join()).toHaveLength(1);
    for (const [a, b] of [[["TR", "TR"], ["TR", "DE"]], [["TR", "DE"], ["TR", "TR"]]]) expect(bak({ sunucu_ulkeleri: a! }, { ...PROFIL, sunucu_ulkeleri: b }), a!.join()).toHaveLength(1);
    expect(bak({ yurt_disi_aktarim: false }, null)).toEqual([]); // profil yoksa karşılaştırılamaz; çıktı bunu ayrıca yazar
  });

  test("nobet_guncel_degilse_hep_yazar: başka bulgu olmasa da", () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 4 })];
    const bak = (nobet: Json) => karsilastir(kayitlar, PROFIL, [yanit({ surumler: { [ISLEM]: 4 }, nobet })]);
    expect(bak({ durum: "guncel_degil", son_denetim: "2026-12-01", degisen: [] })).toEqual({
      bulgular: [{ no: null, kimlik: null, durum: "nobet_guncel_degil", ayrinti: "kaynak nöbeti güncel değil: kanun maddelerinin aynı kaldığı söylenemez" }],
      son_denetim: "2026-12-01",
    });
    for (const nobet of [null, { durum: "guncel_degil", son_denetim: null, degisen: [] }]) {
      expect(bak(nobet).bulgular.map((b) => b.durum)).toEqual(["nobet_guncel_degil"]);
      expect(bak(nobet).son_denetim).toBeNull();
    }
    const bozukTarih = yanit({ surumler: { [ISLEM]: 4 } });
    bozukTarih.sonuclar[0].kaynak_nobeti.son_denetim = "2027-13-45";
    expect(karsilastir(kayitlar, PROFIL, [bozukTarih])).toMatchObject({ bulgular: [{ durum: "nobet_guncel_degil" }], son_denetim: null });
    // yanıtlardan biri eskiyse o esas alınır
    const iki = [yanit({ surumler: { [ISLEM]: 4 } }), yanit({ nobet: { durum: "guncel", son_denetim: "2027-01-10", degisen: [] } })];
    expect(karsilastir(kayitlar, PROFIL, iki)).toEqual({ bulgular: [], son_denetim: "2027-01-10" });
    expect(karsilastir(kayitlar, PROFIL, [...iki, yanit({ nobet: null })])).toMatchObject({ bulgular: [{ durum: "nobet_guncel_degil" }], son_denetim: null });
  });
});

describe("istekleriKur", () => {
  const kimlikler = (n: number): string[] => Array.from({ length: n }, (_, i) => `kvkk.test.k${String(i + 1).padStart(2, "0")}`);
  const kayitli = (adlar: string[]): KararKaydi => kayit("0001", Object.fromEntries(adlar.map((a) => [a, 1])));

  test("on_ucuncu_kimlik_ikinci_istege_gecer: tekil ve sıralı", () => {
    const adlar = kimlikler(13);
    const kayitlar = [kayitli([...adlar].reverse()), { ...kayitli(adlar.slice(0, 3)), no: "0002" }];
    expect(istekleriKur(kayitlar, PROFIL)).toEqual([{ profil: PROFIL, kimlikler: adlar.slice(0, 12) }, { profil: PROFIL, kimlikler: adlar.slice(12) }]);
    expect(istekleriKur([kayitli(adlar.slice(0, 12))], PROFIL)).toHaveLength(1);
    expect(istekleriKur([kayit("0004", {})], PROFIL)).toEqual([]);
  });

  test("gorunmeyen_kural_kucuk_istekle_yeniden_sorulur: 12, 4, 1; tek başına sorulan bir daha sorulmaz", () => {
    const adlar = kimlikler(12);
    const kayitlar = [kayitli(adlar)];
    const kirpik = (istenen: string[], gorunen: string[] = []) =>
      yanit({ surumler: Object.fromEntries(gorunen.map((a) => [a, 1])), istenen, gruplar: [{ sayi: 30, kimlikler: [] }], uyari: ["yanit_kirpildi"] });
    const ilk = kirpik(adlar, adlar.slice(0, 7));
    const ikinci = istekleriKur(kayitlar, PROFIL, [ilk]).map((i) => i.kimlikler);
    expect(ikinci).toEqual([adlar.slice(7, 11), adlar.slice(11)]);
    const yanitlar = [ilk, kirpik(ikinci[0]!, ikinci[0]!.slice(0, 2)), kirpik(ikinci[1]!)];
    const ucuncu = istekleriKur(kayitlar, PROFIL, yanitlar).map((i) => i.kimlikler);
    expect(ucuncu).toEqual([[adlar[9]], [adlar[10]]]); // 12. kural tek başına soruldu
    expect(istekleriKur(kayitlar, PROFIL, [...yanitlar, ...ucuncu.map((k) => kirpik(k))])).toEqual([]);
    expect(durumlar(kayitlar, yanitlar).map(([, k]) => k)).toEqual(adlar.slice(9));
  });
});

describe("betik", () => {
  test("on_kayit_okunur", async () => {
    const kayitlar = Array.from({ length: 10 }, (_, i) => kayit(String(i + 1).padStart(4, "0"), { [ISLEM]: i === 9 ? 3 : 4 }));
    const s = await kos(proje(kayitlar), [], [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain("Bakılan: 10 kayıt, 1 kural, 0 varsayım.");
    expect(s.cikti).toContain(`- Kayıt 0010: ${ISLEM}: kayıtta sürüm 3, bugün 4`);
    expect(s.cikti).toMatch(/^Bulgu: 1$/m);
  });

  test("bulgu_yoksa_neye_bakildigini_ve_bakilmadigini_yazar", async () => {
    const s = await kos(proje([kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: true }), kayit("0004", {})]), ["--bulguda-dur"], [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toMatch(/^Bulgu: 0$/m);
    expect(s.cikti).toContain("Bakılan: 2 kayıt, 1 kural, 1 varsayım.");
    expect(s.cikti).toContain("Son kaynak denetimi: 2027-01-17 (3 gün önce)");
    expect(s.cikti).toContain("Bakılmayan:");
    for (const parca of ["Kayıtlarda geçmeyen kurallar", "yönetmelik, tebliğ, Kurul kararı, içtihat ve ileri tarihli değişiklik", "Projenin kodu", "0004", "hukuki görüş değildir", "hukukçu onayı yok"]) expect(s.cikti, parca).toContain(parca);
  });

  test("sonuc_cumlesi_bakilana_uyar: görülemeyende «fark görülmedi» yok; hiçbir şey karşılaştırılmadıysa söylenir", async () => {
    const FARK_YOK = "fark görülmedi";
    const bak = async (kayitlar: KararKaydi[], y: Json, ek: Record<string, string> = {}) => (await kos(proje(kayitlar, PROFIL, ek), [], [y])).cikti;
    const artan = await bak([kayit("0001", { [ISLEM]: 3 })], yanit({ surumler: { [ISLEM]: 4 } }));
    expect(artan).not.toContain(FARK_YOK);
    const gorulemeyen = await bak([kayit("0001", { [ISLEM]: 4, "kvkk.test.gizli_bir": 1 })], ornek("kirpilmis.json"));
    expect(gorulemeyen).toContain("aynı kaldığı söylenemez");
    expect(gorulemeyen).not.toContain(FARK_YOK);
    const nobetsiz = await bak([kayit("0001", { [ISLEM]: 4 })], yanit({ surumler: { [ISLEM]: 4 }, nobet: null }));
    expect(nobetsiz).toContain(FARK_YOK);
    expect(nobetsiz).toContain("Son kaynak denetimi: bilinmiyor.");
    const bos = await bak([], yanit({}), { "hukuk/0002-bozuk.md": "---\nno: 2\n---\n" });
    expect(bos).toContain("Karşılaştırılacak kural ya da varsayım yoktu.");
    expect(bos).not.toContain(FARK_YOK);
    // karşılaştırılmayan şey anılmaz: profil yoksa varsayım, kural yoksa sürüm
    const profilsiz = await kos(proje([kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: false })], null), [], [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(profilsiz.cikti).toContain("Bakılan sürümlerde fark görülmedi.");
    expect(await bak([kayit("0001", {}, { yurt_disi_aktarim: true })], yanit({}))).toContain("Bakılan varsayımlarda fark görülmedi.");
    expect(await bak([kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: true })], yanit({ surumler: { [ISLEM]: 4 } }))).toContain("Bakılan sürüm ve varsayımlarda fark görülmedi.");
  });

  test("okunmayan_dizin_ve_dosya_adiyla_yazar: eski/ dışındaki alt dizinde kayıt varsa durdurur", async () => {
    const guncel = yanit({ surumler: { [ISLEM]: 4 } });
    const yol = proje([kayit("0001", { [ISLEM]: 4 })], PROFIL, { "hukuk/0002-b.mdx": "x" });
    for (const d of ["2027", "eski", "ekler"]) mkdirSync(join(yol, "hukuk", d));
    writeFileSync(join(yol, "hukuk", "eski", "0003-c.md"), metni(kayit("0003", { [ISLEM]: 1 })));
    const s = await kos(yol, ["--bulguda-dur"], [guncel]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain("- eski/: yerine yenisi yazılan kayıtlar.");
    expect(s.cikti).toContain("- Okunmayan alt dizin: 2027/, ekler/.");
    expect(s.cikti).toContain("- Kayıt sayılmayan dosya: 0002-b.mdx (kayıt dosyasının adı .md ile biter).");
    writeFileSync(join(yol, "hukuk", "2027", "0002-b.md"), metni(kayit("0002", { [ISLEM]: 1 })));
    const k = await kos(yol, ["--bulguda-dur"], [guncel]);
    expect(k.kod).toBe(3);
    expect(k.cikti).toContain("- 2027/: alt dizin okunmaz, içinde kayıt var ya da dizin açılamadı; kayıtları");
    expect(k.cikti).toContain("- Okunmayan alt dizin: ekler/.");
    expect((await kos(yol, [], [guncel])).kod).toBe(0);
    expect((await kos(yol, ["--istek"])).cikti).toContain("- 2027/: alt dizin okunmaz, içinde kayıt var");
  });

  test("alt_dizindeki_siradan_belge_durdurmaz: tarihli ad ve ön bölüm kayıt işareti değildir, dizinin adı yazılır", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 })]);
    mkdirSync(join(yol, "hukuk", "sozlesmeler"));
    writeFileSync(join(yol, "hukuk", "sozlesmeler", "2026-01-sunucu.md"), "# Sunucu sözleşmesi özeti\n");
    writeFileSync(join(yol, "hukuk", "sozlesmeler", "yedek.md"), "---\ntitle: Yedek\n---\nMetin\n");
    const s = await kos(yol, ["--bulguda-dur"], [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain("- Okunmayan alt dizin: sozlesmeler/.");
  });

  test("bulguda_dur_3_varsayilan_0: okunamayan kayıt ve eksik profil de durdurur", async () => {
    const guncel = yanit({ surumler: { [ISLEM]: 4 } });
    const eski = proje([kayit("0001", { [ISLEM]: 3 })]);
    expect((await kos(eski, [], [guncel])).kod).toBe(0);
    expect((await kos(eski, ["--bulguda-dur"], [guncel])).kod).toBe(3);
    const bozuk = proje([kayit("0001", { [ISLEM]: 4 })]);
    writeFileSync(join(bozuk, "hukuk", "0002-bozuk.md"), "---\nno: 2\n---\n");
    const s = await kos(bozuk, ["--bulguda-dur"], [guncel]);
    expect(s.kod).toBe(3);
    expect(s.cikti).toContain("Okunamayan: 1");
    expect(s.cikti).toMatch(/- 0002-bozuk\.md: /);
    expect((await kos(proje([kayit("0001", { [ISLEM]: 4 })], null), ["--bulguda-dur"], [guncel])).kod).toBe(3);
  });

  test("istek_girdiyi_yazar_profilin_icerigini_yazmaz", async () => {
    const profil = { ...PROFIL, calisan_sayisi: 987654 };
    const s = await kos(proje([kayit("0001", { [ISLEM]: 4 }), kayit("0002", { [YURT_DISI]: 6 })], profil), ["--istek"]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain(`1. kimlikler: ["${ISLEM}","${YURT_DISI}"]`);
    expect(s.cikti).toMatch(/profil: .*profil\.json/);
    expect(s.cikti).toContain("alanlar");
    expect(s.cikti).toContain("depoya eklemeyin"); // yanıt profili geri taşır
    expect(s.cikti).not.toContain("987654");
    expect((await kos(proje([kayit("0004", {})]), ["--istek"])).cikti).toContain("Kayıtlarda kural yok");
    const bozuk = proje([kayit("0001", { [ISLEM]: 4 })], PROFIL, { "hukuk/0002-bozuk.md": "x" });
    expect((await kos(bozuk, ["--istek"])).cikti).toMatch(/^- 0002-bozuk\.md: üst bölüm yok/m);
  });

  test("gorunmeyen_kurallar_icin_sonraki_istegi_yazar", async () => {
    const s = await kos(proje([kayit("0001", { [ISLEM]: 4, "kvkk.test.gizli_bir": 1 })]), [], [ornek("kirpilmis.json")]);
    expect(s.cikti).toContain('1. kimlikler: ["kvkk.test.gizli_bir"]');
    expect(s.cikti).toContain("öncekilerle birlikte");
  });

  test("kayit_yoksa_ne_yapilacagini_soyler", async () => {
    for (const argumanlar of [["--istek"], ["--kapi", "https://ornek.invalid/mcp"]]) {
      const s = await kos(proje([]), argumanlar);
      expect(s.kod, argumanlar[0]).toBe(0);
      expect((await kos(proje([], null, { "hukuk/README.md": "# Kayıtlar\n" }), [...argumanlar, "--bulguda-dur"])).kod, argumanlar[0]).toBe(3);
      for (const parca of ["karar kaydı yok", "karşılaştırılmadı", "uyum_kontrol", "0001-", "anlamına gelmez", "Depo herkese açıksa"]) expect(s.cikti, parca).toContain(parca);
    }
    const tasinmis = proje([]);
    mkdirSync(join(tasinmis, "hukuk", "eski"));
    writeFileSync(join(tasinmis, "hukuk", "eski", "0001-a.md"), metni(kayit("0001", { [ISLEM]: 1 })));
    const t = await kos(tasinmis, ["--istek", "--bulguda-dur"]);
    expect(t.kod).toBe(3);
    expect(t.cikti).toContain("- eski/: yerine yenisi yazılan kayıtlar.");
    const yok = proje([]);
    rmSync(join(yok, "hukuk"), { recursive: true });
    const s = await kos(yok, ["--istek", "--bulguda-dur"]);
    expect(s.kod).toBe(2);
    expect(s.hata).toContain("dizin okunamadı");
    expect(s.cikti).toContain("0001-");
  });

  test("profil_yoksa_is_durmaz_ajandan_istenir_kapida_2_doner", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 3 }, { yurt_disi_aktarim: false })], null);
    const s = await kos(yol, [], [yanit({ surumler: { [ISLEM]: 4 } })]);
    expect(s.kod).toBe(0);
    expect(s.cikti).toContain("bugün 4");
    expect(s.cikti).toMatch(/profil\.json yok: varsayımlar karşılaştırılmadı/);
    expect((await kos(yol, ["--istek"])).cikti).toMatch(/profil\.json yok: /);
    const k = await kos(yol, ["--kapi", "https://ornek.invalid/mcp"]);
    expect(k.kod).toBe(2);
    expect(k.hata).toMatch(/profil\.json yok/);
    // okunamayan profilin nedeni yazılır, içeriği yazılmaz; okunamayan kayıtlar bu yolda da listelenir
    const bozuk = proje([kayit("0001", { [ISLEM]: 3 })], null, { "hukuk/profil.json": '{"calisan_sayisi": 555555, "calisan_sayisi": 6}', "hukuk/0002-bozuk.md": "x" });
    const b = await kos(bozuk, ["--kapi", "https://ornek.invalid/mcp"]);
    expect(b.kod).toBe(2);
    expect(b.hata).toContain("profil.json okunamadı (bir anahtar birden çok kez yazılmış)");
    expect(b.hata).toMatch(/^- 0002-bozuk\.md: üst bölüm yok/m);
    expect(b.hata).not.toContain("555555");
    // profil yokken iki yanıt birbirinin profilini tutmalı
    const iki = [yanit({ surumler: { [ISLEM]: 3 } }), yanit({ surumler: { [ISLEM]: 3 }, sonuc: { profil: { ...PROFIL, calisan_sayisi: 555555 } } })];
    const f = await kos(yol, [], iki);
    expect(f.kod).toBe(2);
    expect(f.hata).toMatch(/farklı profillerle alınmış/);
    expect(f.hata).not.toContain("555555");
  });

  test("karsilastirilamayan_yanit_reddedilir: nedeni ve dosyası yazılır, içeriği yazılmaz", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 })]);
    const iyi = { surumler: { [ISLEM]: 4 } };
    const suzgecli = yanit(iyi);
    /** Sözleşmeye uymayan yanıt: kapı ya da dosya bozulmuş. */
    const ham = (boz: (z: Json) => void): Json => {
      const z = yanit(iyi);
      boz(z);
      return z;
    };
    suzgecli.sorgu = { alanlar: ["kvkk"] };
    const baskaArac = JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "zarf", "gecerli_sonuc_var.json"), "utf-8"));
    const ornekler: [string, Json[], RegExp][] = [
      ["süzgeçli", [suzgecli], /yanit-1\.json: alanlar süzgeciyle alınmış/],
      ["başka profil", [yanit({ ...iyi, sonuc: { profil: { ...PROFIL, calisan_sayisi: 555555 } } })], /yanit-1\.json: profil\.json'un bugünkü içeriğiyle alınmamış/],
      ["profilde fazla alan", [yanit({ ...iyi, sonuc: { profil: { ...PROFIL, odeme_alma: true } } })], /yanit-1\.json: profil\.json'un bugünkü içeriğiyle alınmamış/],
      ["profilde eksik alan", [yanit({ ...iyi, sonuc: { profil: { kisisel_veri: true } } })], /yanit-1\.json: profil\.json'un bugünkü içeriğiyle alınmamış/],
      ["gelecek tarihli", [yanit({ ...iyi, zarf: { olcum_zamani: "2099-01-12T11:00:00+03:00" } })], /yanit-1\.json: tarihi/],
      ["tarihi okunamayan", [ham((z) => (z.olcum_zamani = "gizli-icerik"))], /yanit-1\.json: tarihi/],
      ["tarihte kaçış dizisi", [ham((z) => (z.olcum_zamani = "(\u001b[2J555555) 20 Jan 2027 12:00:00 +0300"))], /yanit-1\.json: tarihi/],
      ["katalogda satır", [ham((z) => (z.sonuclar[0].katalog_surumu = "\n::error title=x::555555"))], /yanit-1\.json: katalog sürümü okunamıyor/],
      ["eski", [yanit({ ...iyi, zarf: { olcum_zamani: "2027-01-12T11:00:00+03:00" } })], /yanit-1\.json: tarihi 7 günden eski, gelecekte ya da okunamıyor/],
      ["iki katalog", [yanit(iyi), yanit({ ...iyi, sonuc: { katalog_surumu: "ba9876543210" } })], /farklı katalog sürümlerinden/],
      ["başka araç", [baskaArac], /yanit-1\.json: uyum_kontrol yanıtı değil/],
      ["JSON değil", ["gizli-icerik {"], /yanit-1\.json: okunamadı/],
      ["boş nesne", [{}], /yanit-1\.json: uyum_kontrol yanıtı değil/],
      ["null", ["null"], /yanit-1\.json: uyum_kontrol yanıtı değil/],
    ];
    for (const [ad, yanitlar, neden] of ornekler) {
      const s = await kos(yol, [], yanitlar);
      expect(s.kod, ad).toBe(2);
      expect(s.hata, ad).toMatch(neden);
      expect(s.cikti, ad).toBe("");
      expect(s.hata, ad).not.toMatch(/555555|gizli-icerik|::error|\u001b/);
    }
    expect((await kos(yol, ["--yanit", join(yol, "yok.json")])).hata).toMatch(/yok\.json: okunamadı/);
    // biçimi beklenmedik yanıtta yalnız hatanın türü yazılır, iletisi yazılmaz
    const bozuk = yanit(iyi);
    bozuk.uyari = [555555];
    const s = await kos(yol, [], [bozuk]);
    expect([s.kod, s.cikti]).toEqual([2, ""]);
    expect(s.hata).toBe("beklenmeyen hata (TypeError)\nKarar kayıtları için karşılaştırma yapılmadı.");
  });

  test("yanit_bicimleri: aracın sonucu, içerik dizisi ve BOM'lu dosya okunur", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 3 })]);
    const z = yanit({ surumler: { [ISLEM]: 4 } });
    const icerik = [{ type: "text", text: JSON.stringify(z) }];
    for (const y of [z, { content: icerik, structuredContent: z }, { content: icerik }, icerik, `\uFEFF${JSON.stringify(z)}`]) expect((await kos(yol, [], [y])).cikti).toContain("bugün 4");
  });

  test("kullanim_hatasi_2_doner_ve_argumani_yansitmaz", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 })]);
    for (const a of [[], ["--istek", "--kapi", "https://ornek.invalid/mcp"], ["--kapi"], ["--yanit"], ["--anahtar", "gizli-deger"], ["gizli-deger", "--istek"], ["--istek", "--dizin"]]) {
      const s = await kos(yol, a);
      expect(s.kod, a.join(" ")).toBe(2);
      expect(s.hata).toContain("Kullanım:");
      expect(s.hata).toContain("kayıt yoksa");
      expect(s.hata).not.toContain("gizli-deger");
    }
  });
});

describe("öğütler", () => {
  const SURER = "bu bulgu sürer";
  const guncel = (surumler: Record<string, number> = { [ISLEM]: 4 }, ek: YanitSecenegi = {}): Json => yanit({ surumler, ...ek });
  const yazK = (yol: string, k: KararKaydi): void => writeFileSync(join(yol, "hukuk", `${k.no}-ornek.md`), metni(k));
  const ogutler = (cikti: string): string[] => /Ne yapılır:\n((?:- .*\n?)+)/.exec(cikti)![1]!.trimEnd().split("\n");
  const basliklar = (cikti: string): string[] => ogutler(cikti).map((o) => o.slice(2).split(":")[0]!);
  /** Tek öğüt satırı döner: bulgu türü başına bir cümle. */
  const ogut = (cikti: string): string => {
    expect(ogutler(cikti)).toHaveLength(1);
    return ogutler(cikti)[0]!;
  };
  /** Bulgu var → öğüde uyulur → yeniden koşulur → bulgu yok. */
  async function kapanir(yol: string, once: Json[], uy: (ogut: string, cikti: string) => Json[] | void): Promise<void> {
    const a = await kos(yol, ["--bulguda-dur"], once);
    expect(a.kod).toBe(3);
    const sonra = uy(ogut(a.cikti), a.cikti) ?? once;
    const b = await kos(yol, ["--bulguda-dur"], sonra);
    expect(b.cikti).toMatch(/^Bulgu: 0$/m);
    expect(b.cikti).not.toContain("Ne yapılır:");
    expect(b.kod).toBe(0);
  }

  test("yeni_surum: sürüm güncellenir ya da yeni kayıt yazılır", async () => {
    const eski = kayit("0001", { [ISLEM]: 3 });
    const yol = proje([eski]);
    await kapanir(yol, [guncel()], (o) => {
      expect(o).toContain("kayıtta surum, katalog ve tarih güncellenir");
      yazK(yol, { ...kayit("0001", { [ISLEM]: 4 }), katalog: "0123456789ab", tarih: "2027-01-20" });
    });
    const yeni = proje([eski]);
    await kapanir(yeni, [guncel()], (o) => {
      expect(o).toContain("yeni kayıt yazılır ve eskisi eski/ altına taşınır");
      mkdirSync(join(yeni, "hukuk", "eski"));
      renameSync(join(yeni, "hukuk", "0001-ornek.md"), join(yeni, "hukuk", "eski", "0001-ornek.md"));
      yazK(yeni, kayit("0002", { [ISLEM]: 4 }));
    });
  });

  test("varsayim_degisti: önce profile bakılır; varsayim güncellenir, eksik alana bugünkü değer yazılır", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: false })]);
    await kapanir(yol, [guncel()], (o) => {
      expect(o).toContain("kayıtta varsayim ve tarih güncellenir");
      yazK(yol, kayit("0001", { [ISLEM]: 4 }, { yurt_disi_aktarim: true }));
    });
    const eksik = proje([kayit("0001", { [ISLEM]: 4 }, { sektor: "saas" })]);
    await kapanir(eksik, [guncel()], (o) => {
      expect(o).toContain("eksik alana projenin bugünkü değeri yazılır, kayıttaki eski değer değil");
      const profil = { ...PROFIL, sektor: "saas" };
      writeFileSync(join(eksik, "hukuk", "profil.json"), JSON.stringify(profil));
      return [guncel(undefined, { sonuc: { profil } })];
    });
  });

  test("artik_donmuyor: profil yanlışsa düzeltilir ve kayda dokunulmaz; doğruysa kural listeden çıkarılır", async () => {
    const kaldirilan = "e_ticaret.test.kaldirilan";
    const kayitlar = [kayit("0001", { [ISLEM]: 4, [kaldirilan]: 2 })];
    const yol = proje(kayitlar);
    await kapanir(yol, [guncel()], (o) => {
      expect(o).toContain("profil doğruysa ve karar kurala bağlı değilse kural kayıttaki kurallar listesinden çıkarılır");
      yazK(yol, kayit("0001", { [ISLEM]: 4 }));
    });
    const yanlis = { ...PROFIL, yurt_disi_aktarim: false };
    const duzelen = proje(kayitlar, yanlis);
    await kapanir(duzelen, [guncel(undefined, { sonuc: { profil: yanlis } })], (o) => {
      expect(o).toContain("yanlışsa düzeltip yeniden sorun");
      writeFileSync(join(duzelen, "hukuk", "profil.json"), JSON.stringify(PROFIL));
      return [guncel({ [ISLEM]: 4, [kaldirilan]: 2 })];
    });
  });

  test("buyuk_surum: kapının eski olabileceği söylenir, metin okunmadan sürüm yazdırılmaz", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 7 })]);
    await kapanir(yol, [guncel()], (o) => {
      expect(o).toMatch(/^- Kayıttaki sürümü büyük kural: kapı eski olabilir ya da sürüm yanlış yazılmıştır; kuralın bugünkü metnini okuyun, karar aynı kalıyorsa kayda yanıttaki surum ve katalog yazılır/);
      expect(o).toContain("değişiyorsa yeni kayıt yazılır");
      yazK(yol, kayit("0001", { [ISLEM]: 4 }));
    });
    // görülemeyen kuralın öğüdüyle karışmaz
    const s = await kos(proje([kayit("0001", { [ISLEM]: 7, "kvkk.test.gizli_bir": 1 })]), [], [ornek("kirpilmis.json")]);
    expect(basliklar(s.cikti)).toEqual(["Kayıttaki sürümü büyük kural", "Görülemeyen kural"]);
    expect(durumlar([kayit("0001", { [ISLEM]: 7 })], [guncel()])).toEqual([["0001", ISLEM, "gorulemedi"]]); // bulgu türü planın kapalı kümesinde kalır
  });

  test("kanitsiz_guncelleme_ogudu_yok: kaydı değiştiren her öğüt önce kuralın metnini ya da profili okutur", async () => {
    const kayitlar = [kayit("0001", { [ISLEM]: 3, [YURT_DISI]: 9, "e_ticaret.test.kaldirilan": 1, "kvkk.test.grupta": 1 }, { yurt_disi_aktarim: false })];
    const y = guncel({ [ISLEM]: 4, [YURT_DISI]: 7 }, { nobet: null, gruplar: [{ sayi: 1, kimlikler: ["kvkk.test.grupta"] }], uyari: [`kaynagi_degisti:${ISLEM}`] });
    const s = await kos(proje(kayitlar), [], [y]);
    expect(basliklar(s.cikti)).toEqual(["Sürümü artan kural", "Kayıttaki sürümü büyük kural", "Değişen varsayım", "Artık dönmeyen kural", "Kaynağı değişen kural", "Görülemeyen kural", "Kaynak nöbeti"]);
    let degistiren = 0;
    for (const o of ogutler(s.cikti)) {
      const degisiklik = o.search(/güncellenir|yazılır|çıkarılır/);
      if (degisiklik === -1) continue;
      degistiren++;
      const kanit = o.search(/metnini okuyun|profil\.json'un projenin bugünkü hâlini anlattığına bakın/);
      expect(kanit, o).toBeGreaterThan(-1);
      expect(kanit, o).toBeLessThan(degisiklik);
    }
    expect(degistiren).toBe(4);
  });

  test("gorulemedi: yazılan çağrıyla yeniden sorulur", async () => {
    const gizli = "kvkk.test.gizli_bir";
    const ilk = ornek("kirpilmis.json");
    await kapanir(proje([kayit("0001", { [ISLEM]: 4, [gizli]: 1 })]), [ilk], (o, cikti) => {
      expect(o).toContain("uyum_kontrol'e yeniden sorun");
      const istenen = JSON.parse(/^1\. kimlikler: (.*)$/m.exec(cikti)![1]!) as string[];
      expect(istenen).toEqual([gizli]);
      return [ilk, guncel({ [gizli]: 1 }, { istenen })];
    });
  });

  test("kaynagi_degisen_ve_eski_nobet: bulgunun süreceği söylenir", async () => {
    const kaynak = await kos(proje([kayit("0001", { [ISLEM]: 4 })]), [], [ornek("kaynagi-degisen.json")]);
    expect(ogut(kaynak.cikti)).toMatch(/maddeyi kaynağından okuyup.*kural kapıda düzeltilene kadar bu bulgu sürer/);
    const nobet = await kos(proje([kayit("0001", { [ISLEM]: 4 })]), [], [guncel(undefined, { nobet: null })]);
    expect(ogut(nobet.cikti)).toMatch(/projede yapılacak bir şey yoktur.*bu bulgu sürer/);
    const artan = await kos(proje([kayit("0001", { [ISLEM]: 3 })]), [], [guncel()]);
    expect(artan.cikti).not.toContain(SURER);
  });

  test("bayat_kural: maddeyi okutur, kapı yenileyene kadar süreceğini söyler, kapıda durdurur", async () => {
    const s = await kos(proje([kayit("0001", { [ISLEM]: 4 })]), ["--bulguda-dur"], [guncel(undefined, { uyari: [`bayat_kural:${ISLEM}`] })]);
    expect(s.kod).toBe(3);
    expect(s.cikti).toMatch(/^Bulgu: 1$/m);
    expect(ogut(s.cikti)).toMatch(/^- Doğrulaması eskiyen kural: maddeyi kaynağından okuyup.*kural kapıda yeniden doğrulanana kadar bu bulgu sürer/);
  });

  test("birden_cok_turde_her_turun_ogudu_bir_kez", async () => {
    const s = await kos(proje([kayit("0001", { [ISLEM]: 3 }, { yurt_disi_aktarim: false }), kayit("0002", { [ISLEM]: 3 })]), [], [guncel(undefined, { nobet: null })]);
    expect(basliklar(s.cikti)).toEqual(["Sürümü artan kural", "Değişen varsayım", "Kaynak nöbeti"]);
  });

  test("kontrol_karakteri_ciktiya_gecmez_ve_en_eski_yanit_tarihi_yazilir", async () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 })]);
    const s = await kos(yol, [], [guncel(undefined, { zarf: { olcum_zamani: "2027-01-19T12:00:00+03:00" } }), guncel(undefined, { zarf: { olcum_zamani: "2027-01-15T12:00:00+03:00" } })]);
    expect(s.cikti).toContain("Yanıt tarihi 2027-01-15, katalog 0123456789ab.");
    const kirli = await kos(yol, ["--yanit", "yok\u001b[2J\n::error::x.json"]);
    expect(kirli.kod).toBe(2);
    expect(kirli.hata).toContain("yok?[2J?::error::x.json: okunamadı");
    // görünmez ve yön değiştiren karakter, Unicode satır ayırıcıları
    for (const k of ["\u202e", "\u200b", "\u2066", "\u2028", "\u2029", "\u0085"]) expect((await kos(yol, ["--yanit", `a${k}b.json`])).hata, k.codePointAt(0)!.toString(16)).toMatch(/^a\?b\.json: okunamadı/);
    // dizin adı da tek satırda kalır
    for (const ek of ["", "/yok"]) {
      const d = await kos(yol, ["--dizin", join(yol, "hukuk") + ek + "\n::error::sahte", "--istek"]);
      expect(d.kod).toBe(2);
      expect(`${d.cikti}\n${d.hata}`).not.toMatch(/^::error/m);
      expect(d.cikti).toContain("?::error::sahte");
    }
  });
});

describe("üretilen betik", () => {
  test("sabit_metinlerde_yasak_soz_yok", async () => {
    const { code } = await transform(readFileSync(BETIK, "utf-8"), { minifyWhitespace: true, legalComments: "none", charset: "utf8", loader: "js" });
    expect(code).toContain("Bakılmayan");
    expect(uyumYasakSozBul(code)).toEqual([]);
    expect(code).not.toMatch(/değişiklik yok/i);
  });

  // Tarayan betiğin izin listesi gevşetilmez: bu betiğin ondan fazlası burada tek tek yazılıdır.
  test("izin_listesinden_fazlasi_yalniz_ag_bekleme_ve_ortam", async () => {
    expect(await betikIhlalleri(readFileSync(BETIK, "utf-8"))).toEqual(["genel ad: AbortSignal", "genel ad: fetch", "genel ad: setTimeout", "process.env"]);
  });

  test("kopyalandigi_projede_tek_basina_calisir: bağlı dizinden de", () => {
    const yol = proje([kayit("0001", { [ISLEM]: 4 })]);
    mkdirSync(join(yol, "betik"));
    writeFileSync(join(yol, "betik", "uyum-karsilastir.mjs"), readFileSync(BETIK));
    symlinkSync(join(yol, "betik"), join(yol, "bag"), "junction");
    for (const dizin of ["betik", "bag"]) {
      const calis = (...a: string[]) => spawnSync(process.execPath, [join(yol, dizin, "uyum-karsilastir.mjs"), ...a], { cwd: yol, encoding: "utf-8", timeout: 30_000, env: {} });
      const s = calis("--dizin", "hukuk", "--istek");
      expect(s.status, s.stderr).toBe(0);
      expect(s.stdout).toContain(`["${ISLEM}"]`);
      expect(calis().status, dizin).toBe(2); // içe aktarma sanılıp sessizce 0 dönmez
    }
  });
});
