// `karsi_tez_tara` yürütücüsünün adımları (tur 8, Görev 8, Düzeltme 1): adım fırlatırsa, takılırsa ya da geç dönerse öbür bölümler ne olur, her adıma ne verilir. Adımlar sahtedir, saat sahtedir:
// süreler kesindir. Düz Node: `workers` projesinde `vi.mock` ana modül grafiğindeki yürütücüye yetişmez. Metinler ve künyeler sentetiktir.

import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { KarsiTezGirdisi } from "../../src/araclar/karsi-tez";
import type { ArsivBaglami } from "../../src/arsiv/baglam";
import type { SogukKunye } from "../../src/arsiv/tipler";
import { bedestenTurleri, KararAraGirdisi, yonlendirmeDetayi, type FederasyonBaglami } from "../../src/federasyon";
import { GirdiHatasi } from "../../src/girdi-hatasi";
import { KARSI_TEZ_SURE_MS, karsiTezTara } from "../../src/karsi-tez/yurut";
import type { CanliMetin, CanliSonucu, IstekSayaci } from "../../src/karsi-tez/canli";
import type { ArsivSonu, SicakSonucu, SogukEslesme } from "../../src/karsi-tez/aday";
import type { KararAdayi } from "../../src/karsi-tez/tipler";
import { Kunye, type KarsiTezSonucu } from "../../src/tipler";
import manifestler from "../../src/uretilen/manifestler.json";
import aktifJson from "../manifestler/aktif.json";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const { sahte, kismen } = vi.hoisted(() => {
  const adlar = ["sicakAdaylar", "metinleriOku", "sogukEsle", "sogukSonTarih", "canliAra", "canliMetin", "dayanakEkleri", "maddeleriOku", "doktrinAra", "kunyeKaydet", "kararBozuksa", "etiketBozuksa", "yuklemeBozuksa", "dagilimSuzgeci"] as const;
  const sahte = Object.fromEntries(adlar.map((ad) => [ad, vi.fn()])) as Record<(typeof adlar)[number], ReturnType<typeof vi.fn>>;
  /** Modülün yalnız adı verilen işlevleri sahtedir. */
  const kismen = (...secilen: (typeof adlar)[number][]) => async (asil: () => Promise<unknown>) => ({ ...((await asil()) as object), ...Object.fromEntries(secilen.map((ad) => [ad, sahte[ad]])) });
  return { sahte, kismen };
});
vi.mock("../../src/karsi-tez/aday", kismen("sicakAdaylar", "metinleriOku", "sogukEsle", "sogukSonTarih"));
vi.mock("../../src/karsi-tez/canli", kismen("canliAra", "canliMetin"));
vi.mock("../../src/dayanak/durum", kismen("dayanakEkleri"));
vi.mock("../../src/dayanak/madde-oku", kismen("maddeleriOku"));
vi.mock("../../src/doktrin/ara", kismen("doktrinAra"));
vi.mock("../../src/karsi-tez/dagilim", async (asil) => ({ ...(await asil<object>()), dagilimBolumu: async (_ab: unknown, _m: unknown, suzgec: unknown) => ((sahte.dagilimSuzgeci as unknown as (x: unknown) => void)(suzgec), { bolum: { durum: "yapilamadi", neden: "sentetik: sayım yok", veri: null }, soruldu: false, kapsam: [], soylenemeyen: [] }) }));
vi.mock("../../src/kunye-onbellek", kismen("kunyeKaydet"));
vi.mock("../../src/karsi-tez/grupla", async (asil) => {
  const m = await asil<typeof import("../../src/karsi-tez/grupla")>();
  return { ...m, karariOku: (a: Parameters<typeof m.karariOku>[0]) => ((sahte.kararBozuksa as unknown as (x: unknown) => void)(a), m.karariOku(a)) };
});
vi.mock("../../src/karsi-tez/bolum", async (asil) => {
  const m = await asil<typeof import("../../src/karsi-tez/bolum")>();
  return { ...m, konuYeri: (...a: Parameters<typeof m.konuYeri>) => ((sahte.etiketBozuksa as unknown as (x: unknown) => void)(a[0]), m.konuYeri(...a)) };
});
vi.mock("../../src/karsi-tez/konu-yeri", async (asil) => {
  const m = await asil<typeof import("../../src/karsi-tez/konu-yeri")>();
  return { ...m, konuYeriYukle: async () => ((sahte.yuklemeBozuksa as unknown as () => void)(), m.konuYeriYukle()) };
});

const ONAMA = "hükmün ONANMASINA";
const BOZMA = "hükmün BOZULMASINA";
const metin = (hukum: string, dolgu = ""): string =>
  `MAHKEMESİ : Örnek Mahkemesi\nTARİHİ : 01/02/2015\n\nGereği düşünüldü:\nKiracının tahliye taahhüdü TBK'nın 352 ve 353. maddelerine göre geçerlidir.${dolgu}\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, 15.01.2027 tarihinde oybirliğiyle karar verildi.`;
const kunye = (kimlik: string, no: number, ek: Record<string, unknown> = {}): Kunye =>
  Kunye.parse({
    tip: "karar", kaynak: "bedesten", kimlik, tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: `2024/${no}`, karar_no: `2025/${no}`,
    karar_tarihi: "2027-01-15", resmi_link: `https://ornek.invalid/${no}`, tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [], ...ek,
  });
const canliKunye = (no: number, ek: Record<string, unknown> = {}): Kunye => kunye(`bedesten:${no}`, no, ek);
const sicakKunye = (no: number): Kunye => kunye(`yargitay:S${no}`, no, { kaynak: "yargitay" });
const sogukKayit = (no: number): SogukKunye => ({ corpus_id: `yargitay:${no}`, raw_sha256: String(no) }) as SogukKunye;
const sayilar = (bas: number, adet: number): number[] => Array.from({ length: adet }, (_, i) => bas + i);

const canliSonuc = (kunyeler: Kunye[], ek: Partial<CanliSonucu> = {}): CanliSonucu => ({ toplam: 85, kunyeler, tarih_bas: "2026-09-01", tarih_bit: "2027-03-01", basarisiz: null, uyarilar: [], notlar: [], ...ek });
const sicakSonuc = (kunyeler: Kunye[]): SicakSonucu => ({ kunyeler, basarisiz: null, uyarilar: [], notlar: [], yalnizAnlam: [] });
const eslesme = (nolar: readonly number[]): SogukEslesme => ({ eslesen: new Map(nolar.map((n) => [`bedesten:${n}`, sogukKayit(n)])), belirsiz: [] });
type OkunacakAday = { kunye: Kunye; sicak?: Kunye; soguk?: SogukKunye };

/** Arşivin sonu; yalnız gün verilirse sınırdan yeni karar yoktur. */
const son = (enYeni: string, sinir = enYeni, sonrasi = 0): ArsivSonu => ({ sinir, enYeni, sonrasi });
/** Danıştay arşivinin seyrek kuyruğu (ölçüm 2026-12-25). */
const KUYRUK = son("2026-03-11", "2025-12-16", 77);
const sonlariKur = (yargitay: ArsivSonu | null, danistay: ArsivSonu | null): void => void sahte.sogukSonTarih.mockImplementation(async (_ab: unknown, kaynak: string) => (kaynak === "yargitay" ? yargitay : danistay));

const TAKILI = (): Promise<never> => new Promise(() => undefined);
const gecikmeli = <T>(ms: number, deger: T): Promise<T> => new Promise((coz) => setTimeout(() => coz(deger), ms));

let gunlukler: string[];
// Etiketleyici ilk kullanımda yüklenir; yükleme gerçek zaman alır, sahte saat o sırada soruyu bitirirdi.
beforeAll(async () => void (await (await import("../../src/karsi-tez/konu-yeri")).konuYeriYukle()));
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2027-03-01T09:00:00.000Z") });
  gunlukler = [];
  for (const yontem of ["log", "error", "warn", "info"] as const) vi.spyOn(console, yontem).mockImplementation((...a: unknown[]) => void gunlukler.push(a.map(String).join(" ")));
  // Bütün adımlar yolunda: sıcakta 1, soğukta 3 karar; arşivde olmayan 1 yeni karar. İki canlı arama aynı künyeleri, kendi dönemiyle verir.
  sahte.sicakAdaylar.mockReset().mockImplementation(async () => sicakSonuc([sicakKunye(1)]));
  sahte.canliAra.mockReset().mockImplementation(async (_c: unknown, s: IstekSayaci, { tarih_bas: bas, tarih_bit: bit }: { tarih_bas?: string; tarih_bit?: string }) => {
    s.al();
    return canliSonuc([canliKunye(99), ...sayilar(10, 3).map((n) => canliKunye(n))], { tarih_bas: bas ?? (bit === undefined ? "2026-09-01" : "1900-01-01"), tarih_bit: bit ?? "2027-03-01" });
  });
  sahte.sogukEsle.mockReset().mockImplementation(async () => eslesme(sayilar(10, 3)));
  sahte.sogukSonTarih.mockReset().mockImplementation(async () => son("2026-12-20"));
  sahte.metinleriOku.mockReset().mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[], azami: number): Promise<KararAdayi[]> => adaylar.map(({ kunye: k, sicak }, i) => ({ kunye: k, metin: i < azami ? metin(ONAMA) : null, kol: sicak ? "sicak" : "soguk" })));
  sahte.canliMetin.mockReset().mockImplementation(async (_c: unknown, s: IstekSayaci, k: Kunye): Promise<CanliMetin> => (s.al(), { aday: { kunye: k, metin: metin(BOZMA), kol: "canli" }, basarisiz: null, notlar: [] }));
  sahte.dayanakEkleri.mockReset().mockImplementation(async (_ab: unknown, l: unknown[]) => l.map(() => ({ dayanak_durumu: { maddeler: [], toplam_madde: 0, kesildi: false, aciklama: "Sentetik." }, uyarilar: [], notlar: [] })));
  sahte.maddeleriOku.mockReset().mockImplementation(async () => new Map([["6098/352", { kimlik: "m", tr_uri: null, metin: "Madde 352 – Kiraya veren başvurabilir. Ancak, bu hüküm aile konutunda uygulanmaz.", dipnotlar: null, eksikDipnot: [], kismi: false, metinGunu: null, cokBaslikli: false }]]));
  sahte.doktrinAra.mockReset().mockImplementation(async () => ({ makaleler: [{ baslik: "Tahliye Taahhüdü", yazarlar: [], dergi: "Deneme Dergisi", yil: 2020, cilt: null, sayi: null, doi: null, link: "https://ornek.invalid/m", lisans: null, kaynak: "crossref" }], depo_tarihi: "2027-03-01", basarisiz: null }));
  sahte.kunyeKaydet.mockReset().mockImplementation(async () => undefined);
  sahte.kararBozuksa.mockReset();
  sahte.etiketBozuksa.mockReset();
  sahte.dagilimSuzgeci.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const HEPSI = { konu: "tahliye taahhüdü", maddeler: [{ kanun_no: "6098", madde: "352" }], boyut: 5 };
async function calistir(g: Record<string, unknown> = HEPSI, arsiv: ArsivBaglami | null = {} as ArsivBaglami) {
  const saat = { simdi: () => Date.now(), bekle: (ms: number) => new Promise<void>((coz) => void setTimeout(coz, ms)) };
  const ctx = { env: {}, manifestler: aktifJson, arsiv, saat } as unknown as FederasyonBaglami;
  const bas = Date.now();
  let gecen = -1;
  const soz = karsiTezTara(ctx, KarsiTezGirdisi.parse(g)).finally(() => (gecen = Date.now() - bas));
  soz.catch(() => undefined);
  while (gecen < 0 && Date.now() - bas < 70_000) await vi.advanceTimersByTimeAsync(10);
  const zarf = await soz;
  return { zarf, s: zarf.sonuclar[0] as KarsiTezSonucu, gecen };
}
const grupOzeti = (s: KarsiTezSonucu): Record<string, number> => Object.fromEntries((s.sonuc_gruplari.veri?.gruplar ?? []).map((g) => [g.tur, g.karar_sayisi]));
/** `metinleriOku`ya verilen adaylar. */
const okunacaklar = (): OkunacakAday[] => sahte.metinleriOku.mock.calls[0]![1] as OkunacakAday[];

/** Hiçbir adım boşuna beklemez: saat en çok bir iki kez 10 ms'lik adımla ilerler. */
const HEMEN = 50;

test("konuyla_secilen_kararlarin_ilgisi_dogrulanmadigini_yazar", async () => {
  const SOZCUKLE = "Kararlar metindeki sözcüklerle seçildi, ilgileri doğrulanmadı; aralarında konuyla ilgisiz olanlar bulunabilir: dayanak göstermeden önce karar_getir ile metni okuyun.";
  for (const g of [HEPSI, { konu: HEPSI.konu, bolumler: ["kararlar"] }]) expect((await calistir(g)).s.soylenemeyen[0]).toBe(SOZCUKLE);
  for (const g of [{ maddeler: HEPSI.maddeler }, { konu: HEPSI.konu, bolumler: ["doktrin"] }]) expect((await calistir(g)).s.soylenemeyen, JSON.stringify(g)).not.toContain(SOZCUKLE);
  // Hiç karar gösterilmedi.
  sahte.metinleriOku.mockImplementation(async () => []);
  sahte.canliMetin.mockImplementation(async () => ({ aday: null, basarisiz: "http_404", notlar: [] }));
  expect((await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] })).s.soylenemeyen).not.toContain(SOZCUKLE);
});

describe("konu_yeri", () => {
  const GEREKCE = "Kiracının tahliye taahhüdü geçerlidir.", TARAF = "Davacı vekili, tahliye taahhüdü bulunduğunu ileri sürmüştür.";
  const govde = (cumle: string): string => `MAHKEMESİ : Örnek Mahkemesi\n\nDosya incelendi, gereği düşünüldü:\n${cumle}\nSONUÇ: Yukarıda açıklanan nedenlerle; usul ve kanuna uygun olan hükmün ONANMASINA, 04.03.2015 tarihinde oybirliğiyle karar verildi.`;
  /** Soğuktaki üç kararın en eskisinde konu mahkemenin gerekçesindedir. */
  const kur = (): void => {
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => {
      const enEski = [...adaylar].sort((a, b) => (a.kunye.karar_tarihi ?? "").localeCompare(b.kunye.karar_tarihi ?? "") || a.kunye.kimlik.localeCompare(b.kunye.kimlik)).at(0);
      return adaylar.map((a) => ({ kunye: a.kunye, metin: a === enEski ? govde(GEREKCE) : govde(TARAF), kol: "soguk" }));
    });
    sahte.canliMetin.mockImplementation(async () => ({ aday: null, basarisiz: "http_404", notlar: [] }));
  };

  test("konusu_yalniz_iddiada_gecen_karar_gosterilmez_sayisi_yazar", async () => {
    kur();
    const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari).toMatchObject({ neden: expect.stringContaining("metni okunan 2 karar gösterilmedi (2 Yargıtay dairesi kararında konu yalnız iddiada"), veri: { okunan: 1, okunamayan: 0, gruplar: [{ tur: "onama", karar_sayisi: 1, kararlar: [{ konu_yeri: "degerlendirme", konu_alintisi: GEREKCE }] }] } });
    expect(Object.keys(s.sonuc_gruplari.veri!.gruplar[0]!.kararlar[0]!)).toEqual(["kunye", "tur", "hukum_ozeti", "incelenen_hukum", "karsi_oy", "dayanak_durumu", "konu_yeri", "konu_alintisi"]); // yeni alan sonda
    expect(s.kapsam.filter((c) => c.includes("konu_yeri"))).toHaveLength(1);
    expect(s.kapsam.filter((c) => c.includes("2 karar gösterilmedi"))).toHaveLength(1);
  });

  test("hicbiri_gerekcede_gecmiyorsa_bos_bolum_nedenini_ve_sonraki_adimi_yazar", async () => {
    kur();
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => adaylar.map((a) => ({ kunye: a.kunye, metin: govde(TARAF), kol: "soguk" })));
    const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari).toMatchObject({ veri: { okunan: 0, gruplar: [] } });
    const { neden } = s.sonuc_gruplari;
    for (const soz of ["gerekçesinde geçen Yargıtay dairesi kararı bulunamadı", "metni okunan 3 karar gösterilmedi", 'sonraki adım: mevzuat_ara {"ifade":"tahliye taahhüdü"} ile', 'karar_ara {"metin":"tahliye taahhüdü","boyut":100}']) expect(neden).toContain(soz);
    expect(neden).not.toContain("metni okunan karar yok");
    expect(s.soylenemeyen.join(" ")).toContain("farklı sonuçlu karar olmadığını göstermez");
  });

  test("uzun_konuda_kisa_soz_danistay_konusunda_karar_ara_onerilir", async () => {
    kur();
    const CUMLE = "Davacı vekili, özel usulsüzlük cezası kesilmesinin hukuka aykırı olduğunu ileri sürmüştür.";
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => adaylar.map((a) => ({ kunye: a.kunye, metin: govde(CUMLE), kol: "soguk" })));
    const adim = async (): Promise<string> => (await calistir({ konu: "özel usulsüzlük cezası", bolumler: ["kararlar"] })).s.kapsam[0]!;
    expect(await adim()).toMatch(/^Ana liste \(sonuc_gruplari\) boş: .*gerekçenin tek cümlesinde aranır; daha kısa konuyla yeniden sorun \(örn\. konu: "özel usulsüzlük"; gelen kararda atılan sözcükleri ayrıca arayın: cezası\)/);
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => adaylar.map((a) => ({ kunye: { ...a.kunye, mahkeme: "Danıştay", daire: "Danıştay 4. Daire" }, metin: govde(CUMLE), kol: "soguk" })));
    expect(await adim()).toContain('okunan kararların çoğu Danıştay kararıdır, ana listeye girmez; karar_ara {"metin":"özel usulsüzlük cezası","boyut":100,"alan":["idare"]} ile');
    // Ajanın dönemi ve dışladığı söz öneride kalır; önerilen girdi karar_ara'nın şemasından geçer.
    const onerilen = async (g: Record<string, unknown>): Promise<unknown> => KararAraGirdisi.parse(JSON.parse(/karar_ara (\{[^}]*\})/u.exec((await calistir({ bolumler: ["kararlar"], ...g })).s.kapsam[0]!)![1]!));
    expect(await onerilen({ konu: "özel usulsüzlük cezası -gümrük", yil_bas: 2015, yil_bit: 2018 })).toMatchObject({ metin: "özel usulsüzlük cezası -gümrük", alan: ["idare"], tarih_bas: "2015-01-01", tarih_bit: "2018-12-31" });
    expect(await onerilen({ konu: "özel usulsüzlük cezası", yil_bas: 2015 })).toMatchObject({ tarih_bas: "2015-01-01", tarih_bit: "2027-03-01" }); // tek taraflı tarihi karar_ara almaz
    // Payda okunanların hepsidir: ikisi elenen üç kararın tek Danıştay kararı «çoğu» değildir, konu idari yargıya yollanmaz.
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> =>
      adaylar.map((a, i) => (i === 0 ? { kunye: { ...a.kunye, mahkeme: "Danıştay", daire: "Danıştay 4. Daire" }, metin: govde(CUMLE), kol: "soguk" } : { kunye: a.kunye, metin: govde("Kira bedeli ödenmiştir."), kol: "soguk" })));
    const { s } = await calistir({ konu: "özel usulsüzlük cezası", bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari.neden).toContain("okunan 2 karar sayılmadı");
    expect(JSON.stringify(s)).not.toContain("çoğu Danıştay");
    expect(s.kapsam[0]).toContain('konu: "özel usulsüzlük"');
  });

  test("okunanlarin_hepsi_elenirse_ya_da_aday_yoksa_hangi_arac_hangi_soz_yazar", async () => {
    kur();
    const neden = async (g: Record<string, unknown>): Promise<string> => (await calistir({ bolumler: ["kararlar"], ...g })).s.sonuc_gruplari.neden!;
    const kisa = await neden({ konu: "ziynet alacağı", daire: "2. Hukuk Dairesi", yil_bit: 2024 });
    expect(kisa).toMatch(/^okunan \d+ kararın hiçbiri sayılmadı \(/);
    expect(kisa).toContain('mevzuat_ara {"ifade":"ziynet alacağı"} ile kanundaki sözü ve maddeyi bulup');
    expect(KararAraGirdisi.parse(JSON.parse(/karar_ara (\{[^}]*\})/u.exec(kisa)![1]!))).toMatchObject({ metin: "ziynet alacağı", daire: "2. Hukuk Dairesi", tarih_bas: "1900-01-01", tarih_bit: "2024-12-31" });
    expect(kisa).toContain("bu boşluk farklı sonuçlu karar olmadığını göstermez");
    expect(await neden({ konu: "meslek hastalığı tazminatı davası" })).toContain('konu: "meslek hastalığı"');
    expect(await neden({ konu: "ziynet alacağı", daire: "Yargıtay" })).toContain('"alan":["hukuk","ceza"]');
    // Yalnız madde soruldu: aranacak konu yoktur.
    expect(await neden({ maddeler: [{ kanun_no: "4721", madde: "226" }] })).toMatch(/konu alanına 2–3 sözcük yazarak yeniden sorun ya da .*karar_ara aracına kanunun adıyla madde numarasını/);
    // Aday çıkmadı.
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: 0 }));
    expect(await neden({ konu: "ziynet alacağı" })).toMatch(/^sayılabilecek karar metni okunmadı; sonraki adım: mevzuat_ara /);
    expect(await neden({ konu: "ayıp -araç" })).toContain('mevzuat_ara {"ifade":"ayıp"}');
    // Kaynak düştü: boşluk konunun yazımından gelmez.
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: null, basarisiz: "http_503" }));
    for (const konu of ["ziynet alacağı", "meslek hastalığı tazminatı davası"]) {
      const dustu = await neden({ konu });
      expect(dustu, konu).toMatch(/^sayılabilecek karar metni okunmadı; sonraki adım: aynı konuyu biraz sonra yeniden sorun/);
      expect(dustu, konu).not.toMatch(/mevzuat_ara|daha kısa konuyla/);
    }
  });

  test("gosterilmeyen_kararin_sonucu_farkliysa_yanit_bulunamadi_demez", async () => {
    kur();
    const BOZMA = "HÜKMÜN BOZULMASINA";
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: 0 }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(Array.from({ length: 5 }, (_, i) => kunye(`yargitay:I${i}`, 1000 + i, { kaynak: "yargitay" }))));
    /** İlk iki kararda konu gerekçededir, sonraki üçünde yalnız iddiada. */
    const metinle = (gosterilen: string, gizli: string) => async (_ab: unknown, l: OkunacakAday[]): Promise<KararAdayi[]> => l.map((a) => (Number(a.kunye.kimlik.slice(-1)) < 2 ? { kunye: a.kunye, metin: gosterilen, kol: "sicak" } : { kunye: a.kunye, metin: gizli, kol: "sicak" }));
    const bozulan = govde(TARAF).replace(ONAMA, BOZMA);
    expect(bozulan).toContain(BOZMA);
    sahte.metinleriOku.mockImplementation(metinle(govde(GEREKCE), bozulan));
    const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari.veri!.gruplar.map((g) => [g.tur, g.karar_sayisi])).toEqual([["onama", 2]]);
    expect(s.kapsam.join(" ")).not.toContain("farklı sonuç bulunamadı");
    expect(s.kapsam.join(" ")).toContain("Gösterilmeyen 3 kararın sonuçları: 3 bozma.");
    // Konusu gerekçede geçen karar var ama sonucu okunamadı: «bulunamadı» denmez.
    const okunamayan = govde(GEREKCE).replace(ONAMA, "gereğinin yapılmasına");
    sahte.metinleriOku.mockImplementation(metinle(okunamayan, okunamayan));
    const { s: s2 } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(s2.sonuc_gruplari.veri).toMatchObject({ gruplar: [], okunan: 5, okunamayan: 5 });
    expect(s2.kapsam[0]).toMatch(/^Ana liste \(sonuc_gruplari\) boş: .*geçen 5 Yargıtay dairesi kararı var, hiçbirinin sonucu okunamadı\..*karar_getir ile metinden okuyun\.$/);
    expect(`${s2.sonuc_gruplari.neden} ${s2.kapsam.join(" ")}`).not.toContain("kararı bulunamadı");
  });

  test("gruplara_az_karar_girdiyse_kalan_adaylardan_yalniz_yargitay_daireleri_okunur", async () => {
    kur();
    const DANISTAY = { mahkeme: "Danıştay", tur: "DANISTAYKARAR", daire: "5. Daire" } as const;
    const l = [...Array.from({ length: 40 }, (_, i) => kunye(`yargitay:I${i}`, 1000 + i, { kaynak: "yargitay" })), kunye("danistay:D", 2000, { kaynak: "danistay", ...DANISTAY }), kunye("yargitay:SON", 2001, { kaynak: "yargitay" })];
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: 0 }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(l));
    const metinle = (ilkler: string) => async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => adaylar.map((a, i) => ({ kunye: a.kunye, metin: a.kunye.kimlik === "yargitay:SON" ? govde(GEREKCE) : i < 40 ? govde(ilkler) : null, kol: "sicak" }));
    sahte.metinleriOku.mockReset().mockImplementation(metinle(TARAF));
    const { s, gecen } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(sahte.metinleriOku.mock.calls.map((c) => (c[1] as OkunacakAday[]).map((a) => a.kunye.kimlik)).map((x) => [x.length, x.at(-1)])).toEqual([[42, "yargitay:SON"], [1, "yargitay:SON"]]);
    expect(s.sonuc_gruplari.veri).toMatchObject({ okunan: 1, gruplar: [{ kararlar: [{ kunye: { kimlik: "yargitay:SON" } }] }] });
    expect(gecen).toBeLessThan(45_000);
    // İlk okuma yettiyse ikincisi yapılmaz.
    sahte.metinleriOku.mockReset().mockImplementation(metinle(GEREKCE));
    await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(sahte.metinleriOku).toHaveBeenCalledTimes(1);
  });

  test("gruplar_bosa_yakinsa_en_cok_uc_okuma_daha_yapilir_sure_yetmezse_yapilmaz", async () => {
    kur();
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: 0 }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(Array.from({ length: 200 }, (_, i) => kunye(`yargitay:I${i}`, 1000 + i, { kaynak: "yargitay" }))));
    /** Konu `ilk`inciden başlayarak `adet` kararın gerekçesindedir; bir okuma `ms` sürer. */
    const dene = async (ilk: number, adet: number, ms = 0) => {
      sahte.metinleriOku.mockReset().mockImplementation(async (_ab: unknown, l: OkunacakAday[]): Promise<KararAdayi[]> => {
        if (ms > 0) await new Promise<void>((coz) => void setTimeout(coz, ms));
        return l.map((a, i) => {
          const sira = Number(a.kunye.kimlik.slice("yargitay:I".length));
          return { kunye: a.kunye, metin: i < 40 ? govde(sira >= ilk && sira < ilk + adet ? GEREKCE : TARAF) : null, kol: "sicak" };
        });
      });
      const { s, gecen } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
      return { s, gecen, okumalar: sahte.metinleriOku.mock.calls.map((c) => (c[1] as OkunacakAday[]).length) };
    };
    // İlk ek okuma on ikiye kadar, sonrakiler yalnız üçten azsa: konu ilk okumada 3 kararda bulunduysa bir okuma daha, hiç bulunamadıysa bulunana kadar.
    expect((await dene(0, 3)).okumalar).toEqual([200, 40]);
    expect((await dene(80, 3)).okumalar).toEqual([200, 40, 40]);
    const ucuncude = await dene(120, 1);
    expect(ucuncude.okumalar).toEqual([200, 40, 40, 40]);
    expect(ucuncude.s.sonuc_gruplari.veri).toMatchObject({ okunan: 1, gruplar: [{ kararlar: [{ kunye: { kimlik: "yargitay:I120" } }] }] });
    const hic = await dene(160, 40); // 160 metinden sonrası okunmaz
    expect([hic.okumalar, hic.s.sonuc_gruplari.durum]).toEqual([[200, 40, 40, 40], "bos"]);
    expect(hic.s.kapsam[0]).toMatch(/^Ana liste \(sonuc_gruplari\) boş: /);
    // Ek okumalar yanıtın süresini en çok kendi payları kadar uzatır.
    const yavas = await dene(160, 40, 2_500);
    expect(yavas.okumalar.length).toBeGreaterThan(1);
    expect(yavas.gecen - hic.gecen).toBeLessThanOrEqual(4 * 2_500 + 100);
    expect(yavas.gecen).toBeLessThan(45_000);
    // Canlı arama süreyi tükettiyse ek okuma hiç başlamaz: sonraki adımların payı korunur.
    sahte.canliAra.mockImplementation(async () => {
      await new Promise<void>((coz) => void setTimeout(coz, 60_000));
      return canliSonuc([], { toplam: 0 });
    });
    const gec = await dene(160, 40, 2_900);
    expect(gec.okumalar).toEqual([200]);
    expect(gec.gecen).toBeLessThan(45_000);
  });

  test("etiketleme_hatasi_karari_dusurmez_yalniz_etiketi_yazilmaz", async () => {
    kur();
    sahte.etiketBozuksa.mockImplementation((m: string) => {
      if (m.includes(GEREKCE)) throw new Error("sentetik etiket hatası");
    });
    const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari.veri).toMatchObject({ okunan: 1, okunamayan: 0, gruplar: [{ tur: "onama", karar_sayisi: 1 }] }); // öbür ikisinde konu yalnız iddiadadır
    expect(s.sonuc_gruplari.veri!.gruplar[0]!.kararlar[0]).not.toHaveProperty("konu_yeri");
    // Sessiz kalmaz: yanıt da günlük de sayıyı yazar; metin ve hata sözü günlüğe girmez.
    const SAYI = "Metni okunan 1 kararda konunun yeri bir hata yüzünden okunamadı; o kararda konu_yeri yazılmadı.";
    expect(s.kapsam).toContain(SAYI);
    const satir = gunlukler.filter((g) => g.includes('"adim":"konu_yeri"'));
    expect(satir.map((g) => JSON.parse(g) as unknown)).toEqual([{ olay: "karsi_tez_adim_hatasi", adim: "konu_yeri", adet: 1 }]);
    sahte.etiketBozuksa.mockReset();
    expect((await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] })).s.kapsam.join(" ")).not.toContain("hata yüzünden");
  });

  test("etiketleyici_yuklenemezse_kararlar_sayilir_hicbirine_etiket_yazilmaz", async () => {
    kur();
    sahte.yuklemeBozuksa.mockImplementation(() => {
      throw new Error("sentetik yükleme hatası");
    });
    const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
    sahte.yuklemeBozuksa.mockReset();
    const { okunan, gruplar } = s.sonuc_gruplari.veri!;
    expect([okunan, gruplar[0]!.kararlar.filter((k) => "konu_yeri" in k)]).toEqual([3, []]);
    expect(s.kapsam).toContain("Metni okunan 3 kararda konunun yeri bir hata yüzünden okunamadı; o kararlarda konu_yeri yazılmadı.");
    expect(gunlukler.filter((g) => g.includes('"adim":"konu_yeri"')).map((g) => JSON.parse(g) as unknown)).toEqual([{ olay: "karsi_tez_adim_hatasi", adim: "konu_yeri", adet: 3 }]);
  });

  test("olculmeyen_mahkemenin_karari_ayri_bolumde_belirsiz_ve_nedeniyle_yazar", async () => {
    kur();
    const AYM = { mahkeme: "Anayasa Mahkemesi", kaynak: "yargitay" } as const;
    sahte.canliAra.mockImplementation(async () => canliSonuc([], { toplam: 0 }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([kunye("n:1", 1, { ...AYM, tur: "AYM_NORM", daire: null }), kunye("b:2", 2, { ...AYM, tur: "AYM_BIREYSEL", daire: "Birinci Bölüm" }), kunye("yargitay:S3", 3, { kaynak: "yargitay" })]));
    /** Gerekçe üçünde de aynıdır: etiketi mahkemesi belirler, metni değil. */
    const HUKUMLER: Record<string, string> = { AYM_NORM: "kuralın Anayasa'ya aykırı olduğuna ve İPTALİNE", AYM_BIREYSEL: "mülkiyet hakkının İHLAL EDİLDİĞİNE" };
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]): Promise<KararAdayi[]> => l.map((a) => ({ kunye: a.kunye, metin: `GEREKÇE\n${GEREKCE}\nHÜKÜM\nAçıklanan nedenlerle ${HUKUMLER[a.kunye.tur] ?? ONAMA}, 15.01.2027 tarihinde oybirliğiyle karar verildi.`, kol: "sicak" })));
    const etiketler = async (): Promise<[Record<string, unknown>, string[]]> => {
      const { s } = await calistir({ konu: HEPSI.konu, bolumler: ["kararlar"] });
      const l = [...(s.sonuc_gruplari.veri?.gruplar ?? []).flatMap((g) => g.kararlar), ...(s.ust_kararlar.veri?.kararlar ?? []), ...(s.olculmeyen_kararlar?.veri?.kararlar ?? [])];
      expect((s.olculmeyen_kararlar?.veri?.kararlar ?? []).map((k) => k.kunye.kimlik).filter((k) => k.startsWith("yargitay"))).toEqual([]);
      return [Object.fromEntries(l.map((k) => [k.kunye.kimlik, [k.konu_yeri, k.konu_yeri_nedeni]])), s.kapsam.filter((c) => c.includes("konu_yeri"))];
    };
    const [icinde, aciklama] = await etiketler();
    const YOK = ["belirsiz", "ölçülmedi"];
    expect(icinde).toEqual({ "yargitay:S3": ["degerlendirme", undefined], "n:1": YOK, "b:2": YOK });
    expect(aciklama).toHaveLength(2);
    // Yalnız ölçülmeyen mahkemenin kararı gösterildiyse etiketin payları yazılmaz. Etiketleyici orada hata verirse konunun cümlede geçtiği bilinmez: karar yazılmaz, sayılır.
    sahte.etiketBozuksa.mockImplementation(() => {
      throw new Error("sentetik etiket hatası");
    });
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([kunye("n:1", 1, { ...AYM, tur: "AYM_NORM", daire: null })]));
    expect(await etiketler()).toEqual([{}, []]);
    sahte.etiketBozuksa.mockReset();
    expect(await etiketler()).toEqual([{ "n:1": YOK }, [aciklama[1]]]);
  });

  test("konu_verilmediyse_alan_ve_aciklama_yoktur", async () => {
    kur();
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]): Promise<KararAdayi[]> => adaylar.map((a) => ({ kunye: a.kunye, metin: govde("6098 sayılı Kanunun 352. maddesi uygulanır."), kol: "soguk" })));
    const { s } = await calistir({ maddeler: HEPSI.maddeler, bolumler: ["kararlar"] });
    expect(s.sonuc_gruplari.veri!.okunan).toBe(3);
    expect(JSON.stringify(s)).not.toContain("konu_yeri");
  });
});

test("adimlar_yolundaysa_hepsi_sayilir", async () => {
  const { s, gecen } = await calistir();
  expect(grupOzeti(s)).toEqual({ onama: 4, bozma: 1 });
  for (const b of ["sonuc_gruplari", "canli", "istisnalar", "doktrin"] as const) expect(s[b].durum, b).toBe("tamam");
  expect(gecen).toBeLessThanOrEqual(HEMEN);
  expect(gunlukler.join("\n")).not.toContain("karsi_tez_adim_hatasi");
});

describe("konunun_yanina_yazilan_mahkeme_daire_ve_karar_istegi_aranmaz", () => {
  const FIIL = "tahliye taahhüdü";
  /** Kollara giden istekler. */
  const giden = () => ({
    sicak: sahte.sicakAdaylar.mock.calls.map((c) => c[1] as { ifadeler: string[]; daire?: string; mahkeme?: string }),
    canli: sahte.canliAra.mock.calls.map((c) => c[2] as { ifadeler: string[]; daire?: string; mahkeme?: string }),
    doktrin: sahte.doktrinAra.mock.calls.map((c) => c[1] as string),
    dagilim: sahte.dagilimSuzgeci.mock.calls.map((c) => (c[0] as { daire?: string }).daire),
  });

  test.each<[string, { daire?: string; mahkeme?: string }, string | undefined, string]>([
    [`${FIIL} Yargıtay kararları`, { mahkeme: "yargitay" }, "Yargıtay", "Yargıtay kararları"],
    [`Danıştay ${FIIL}`, { mahkeme: "danistay" }, "Danıştay", "Danıştay"],
    [`Yargıtay 3. Hukuk Dairesi ${FIIL}`, { daire: "3. Hukuk Dairesi" }, "3. Hukuk Dairesi", "Yargıtay 3. Hukuk Dairesi"],
  ])("%s", async (konu, suzgec, daire, soz) => {
    const { zarf, s } = await calistir({ ...HEPSI, konu });
    const g = giden();
    expect(g.sicak.length).toBeGreaterThan(0);
    expect(g.canli.length).toBeGreaterThan(0);
    for (const i of [...g.sicak, ...g.canli]) expect({ ifadeler: i.ifadeler, daire: i.daire, mahkeme: i.mahkeme }).toEqual({ ifadeler: [FIIL], daire: undefined, mahkeme: undefined, ...suzgec });
    expect(g.doktrin).toEqual([FIIL]);
    expect(g.dagilim).toEqual([daire]);
    expect(s.sonuc_gruplari.veri!.okunan).toBeGreaterThan(0); // metinlerde yalnız «tahliye taahhüdü» geçer
    expect(zarf.sorgu_yorumu.notlar).toContain(`konu: «${soz}» aranmadı, süzgeç konudan kuruldu: daire: ${daire}; süzgeci kaldırmak için adı konudan çıkarın`);
    expect(s.kapsam).toContain(`Süzgeç konudan kuruldu: yalnız ${daire} kararlarına bakıldı.`);
    expect(s.kapsam.join(" ")).not.toContain("Daire alanındaki"); // o alan boştu
    expect(JSON.stringify(zarf)).toContain(JSON.stringify(konu).slice(1, -1)); // `sorgu` ajanın yazdığıdır
    for (const c of [...s.kapsam, ...zarf.sorgu_yorumu.notlar]) expect(yasakSozBul(c), c).toEqual([]);
  });

  test("suzgec_kurulmadiysa_kapsam_soylemez_ama_not_soyler", async () => {
    const istek = await calistir({ ...HEPSI, konu: `emsal karar ${FIIL}` });
    expect(giden().canli[0]).toMatchObject({ ifadeler: [FIIL] });
    expect(istek.zarf.sorgu_yorumu.notlar).toContain("konu: «emsal karar» aranmadı; aramak için tırnak içinde yazın");
    expect(istek.s.kapsam.join(" ")).not.toContain("Süzgeç konudan");
    // Mahkeme daire alanında da yazılıysa süzgeç oradandır.
    const alanli = await calistir({ ...HEPSI, konu: `${FIIL} Danıştay kararları`, daire: "Danıştay" });
    expect(alanli.s.kapsam.join(" ")).toContain("Daire alanındaki «Danıştay» mahkeme adı sayıldı");
    expect(alanli.s.kapsam.join(" ")).not.toContain("Süzgeç konudan");
    expect(alanli.zarf.sorgu_yorumu.notlar).toContain("konu: «Danıştay kararları» aranmadı: arama zaten onunla sınırlı");
    // Yalın konuda ve yalnız maddede söylenecek bir şey yoktur.
    for (const g of [HEPSI, { maddeler: HEPSI.maddeler }]) expect((await calistir(g)).zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("konu:"))).toEqual([]);
  });

  test("karar_ve_dagilim_istenmediyse_kapsam_suzgecten_soz_etmez", async () => {
    const { zarf, s } = await calistir({ konu: `${FIIL} Yargıtay kararları`, bolumler: ["doktrin"] });
    expect(giden().doktrin).toEqual([FIIL]);
    expect(s.kapsam.join(" ")).not.toContain("Süzgeç konudan");
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("«Yargıtay kararları» aranmadı");
    const dagilim = await calistir({ konu: `${FIIL} Yargıtay kararları`, maddeler: HEPSI.maddeler, bolumler: ["dagilim"] });
    expect(dagilim.s.kapsam).toContain("Süzgeç konudan kuruldu: yalnız Yargıtay kararlarına bakıldı.");
  });

  test("atif_notu", async () => {
    const ATIF = "Künyelerin bir kısmı OpenAIRE Graph'tandır (CC BY)";
    const makale = (kaynak: string) => ({ baslik: "Tahliye Taahhüdü", yazarlar: [], dergi: "Deneme Dergisi", yil: 2020, cilt: null, sayi: null, doi: null, link: "https://ornek.invalid/makale", lisans: null, kaynak });
    for (const [kaynaklar, beklenen] of [[["crossref", "openaire", "openaire"], [ATIF]], [["crossref", "doaj"], []], [[], []]] as const) {
      sahte.doktrinAra.mockImplementation(async () => ({ makaleler: kaynaklar.map(makale), depo_tarihi: "2027-03-01", basarisiz: null }));
      expect((await calistir(HEPSI)).zarf.sorgu_yorumu.notlar.filter((n) => n.includes("OpenAIRE")), kaynaklar.join()).toEqual(beklenen);
    }
    expect((await calistir({ ...HEPSI, bolumler: ["kararlar"] })).zarf.sorgu_yorumu.notlar.join()).not.toContain("OpenAIRE");
  });

  test("yalniz_tek_nadir_sozle_gelen_makale_soylenir", async () => {
    const makale = { baslik: "Bitki Hastalığı ve Karantina", yazarlar: [], dergi: "Deneme Dergisi", yil: 2020, cilt: null, sayi: null, doi: null, link: "https://ornek.invalid/m", lisans: null, kaynak: "crossref" };
    const neden = async (adet: number): Promise<string | null> => {
      sahte.doktrinAra.mockImplementation(async () => ({ makaleler: [makale, makale], depo_tarihi: "2027-03-01", basarisiz: null, tekSozle: { adet, sozler: ["hastalığı"] } }));
      const { s } = await calistir({ konu: "meslek hastalığı tazminatı", bolumler: ["doktrin"] });
      expect(s.doktrin).toMatchObject({ durum: "tamam", veri: { makaleler: [{}, {}] } });
      return s.doktrin.neden;
    };
    expect(await neden(2)).toBe("makalelerin hepsi konunun yalnız tek sözcüğüyle eşleşti (hastalığı): konusu başka olabilir, başlığına bakın");
    expect(await neden(1)).toBe("son 1 makale konunun yalnız tek sözcüğüyle eşleşti (hastalığı): konusu başka olabilir, başlığına bakın");
  });

  test("deponun_eksigi_makale_varken_de_yokken_de_soylenir", async () => {
    const makale = { baslik: "Tahliye Taahhüdü", yazarlar: [], dergi: "Deneme Dergisi", yil: 2020, cilt: null, sayi: null, doi: null, link: "https://ornek.invalid/m", lisans: null, kaynak: "crossref" };
    const eksik = "makale deposu eksik: 3 derginin son kayıtları alınamadı";
    const bolum = async (yanit: object) => {
      sahte.doktrinAra.mockImplementation(async () => ({ depo_tarihi: "2027-03-01", basarisiz: null, eksik, ...yanit }));
      return (await calistir({ konu: FIIL, bolumler: ["doktrin"] })).s.doktrin;
    };
    expect(await bolum({ makaleler: [makale] })).toMatchObject({ durum: "kismi", neden: eksik, veri: { makaleler: [{}] } }); // eksik bakılan bölüm «tamam» demez
    expect((await bolum({ makaleler: [makale], tekSozle: { adet: 1, sozler: ["tahliye"] } })).neden).toBe(`makalelerin hepsi konunun yalnız tek sözcüğüyle eşleşti (tahliye): konusu başka olabilir, başlığına bakın; ${eksik}`);
    const bos = await bolum({ makaleler: [] });
    expect(bos).toMatchObject({ durum: "kismi", veri: { makaleler: [], arama_sayfalari: [{}, {}] } });
    expect(bos.neden).toMatch(new RegExp(`^depodaki makale başlıklarında konu bulunamadı; .*; ${eksik}$`));
  });

  test("tirnakli_soz_aranir", async () => {
    await calistir({ ...HEPSI, konu: `"${FIIL}" Yargıtay kararları` });
    expect(giden().canli[0]).toMatchObject({ ifadeler: [`"${FIIL}"`], mahkeme: "yargitay" });
    const { zarf } = await calistir({ ...HEPSI, konu: `${FIIL} "Yargıtay kararları"` });
    expect(giden().canli.at(-1)).toMatchObject({ ifadeler: [`${FIIL} "Yargıtay kararları"`] });
    expect(zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith("konu:"))).toEqual([]);
  });

  test("sayilmama_nedeni_ve_oneri_konunun_yazimina_uyar", async () => {
    const kapsami = async (konu: string): Promise<string> => {
      const { s } = await calistir({ konu, bolumler: ["kararlar"] });
      expect(s.sonuc_gruplari.durum, konu).toBe("bos");
      return `${s.sonuc_gruplari.neden} ${s.kapsam.join(" ")}`;
    };
    // Metinlerde bu sözler geçmez; sayılmayanlar canlıdan da geldiği için öneri yazılır.
    const cok = await kapsami("ecrimisil bedeli");
    expect(cok).toContain("(metinde konunun bütün sözcükleri bir arada geçmiyor)");
    expect(cok).toContain("eş anlamlısı aranmaz: başka sözcükle yeniden sorun");
    expect(cok).not.toContain("2–4 sözcükle"); // konu zaten iki sözcük
    expect(await kapsami("ecrimisil bedelinin tahsili")).toContain("en çok 2–4 sözcükle");
    const tek = await kapsami("ecrimisil");
    expect(tek).toContain("(konu metinde geçmiyor)");
    expect(tek).toContain("başka sözcükle yeniden sorun");
    const soz = await kapsami('"ecrimisil bedeli"');
    expect(soz).toContain("(konu metinde geçmiyor)");
    expect(soz).toContain("tırnağı kaldırarak yeniden sorun");
    for (const k of [cok, tek]) expect(k).not.toContain("tırna");
    // Dışlanan söz tırnaklıysa tırnağı kaldırmak önerilmez.
    expect(await kapsami('ecrimisil -"işe iade"')).toContain("(konu metinde geçmiyor ya da dışlanan sözcük geçiyor)");
    expect(await kapsami('ecrimisil -"işe iade"')).not.toContain("tırna");
  });

  test("geriye_konu_kalmiyorsa_hicbir_kol_baslamaz", async () => {
    // Yalnız dışlanan maddeden oluşan konuda «maddesi» aranacak söz değildir.
    for (const konu of ["Yargıtay kararları", "-352. maddesi", "emsal karar -352. maddesi"]) await expect(calistir({ ...HEPSI, konu }), konu).rejects.toBeInstanceOf(GirdiHatasi);
    expect(giden()).toEqual({ sicak: [], canli: [], doktrin: [], dagilim: [] });
  });
});

describe("tek_adim_dusunce_yalniz_kendi_yeri_eksik_kalir", () => {
  // [adım, günlükteki adı, sayılan kararlar, bölümün nedeni, kendi payı]
  const adimlar: ["canliAra" | "sicakAdaylar" | "metinleriOku" | "canliMetin" | "dayanakEkleri", string, Record<string, number>, RegExp, number][] = [
    ["canliAra", "canli_arama", { onama: 1 }, /canlı arama(?:sı)? sonuç vermedi \((.*?)\)/, 38_300],
    ["sicakAdaylar", "sicak_arama", { onama: 3, bozma: 1 }, /sıcak arşivdeki arama tamamlanamadı \((.*?)\)/, 7_000],
    ["metinleriOku", "metinler", { bozma: 1 }, /4 aday kararın metni okunamadı/, 3_000],
    ["canliMetin", "kaynaktan_okuma", { onama: 4 }, /arşivde olmayan en yeni kararın metni kaynaktan alınamadı \((.*?)\)/, 10_000],
    ["dayanakEkleri", "dayanak", { onama: 4, bozma: 1 }, /andığı maddelere bakılamadı \((.*?)\)/, 1_500],
  ];
  const HATA = new Error("tahliye taahhüdü: gizli ileti");
  const bicimler: [string, () => unknown, string][] = [
    ["fırlatır", () => { throw HATA; }, "bağlantı kesildi"],
    ["reddeder", () => Promise.reject(HATA), "bağlantı kesildi"],
    ["takılır", TAKILI, "süre doldu"],
  ];
  test.each(adimlar.flatMap((a) => bicimler.map((b) => [a[0], b[0], a, b] as const)))("%s %s", async (_ad, _bicim, [ad, adim, gruplar, neden, pay], [, bozuk, soz]) => {
    sahte[ad].mockImplementation(bozuk as () => never);
    const { zarf, s, gecen } = await calistir();
    expect(zarf.durum).toBe("sonuc_var");
    expect(s.istisnalar).toMatchObject({ durum: "tamam", veri: [{ madde: "352" }] });
    expect(s.doktrin).toMatchObject({ durum: "tamam", veri: { makaleler: [{ baslik: "Tahliye Taahhüdü" }] } });
    expect(s.doktrin.neden).toBeNull();
    expect(s.canli.durum).toBe(ad === "canliAra" ? "yapilamadi" : "tamam");
    expect(grupOzeti(s)).toEqual(gruplar);
    expect(s.sonuc_gruplari.durum).toBe("kismi");
    const bulunan = neden.exec(s.sonuc_gruplari.neden!)!;
    expect(bulunan, s.sonuc_gruplari.neden!).not.toBeNull();
    if (bulunan[1] !== undefined) expect(bulunan[1]).toBe(soz);
    for (const m of [...s.kapsam, ...s.soylenemeyen, s.sonuc_gruplari.neden!]) expect(yasakSozBul(m), m).toEqual([]);
    // Takılan adım kendi payı kadar bekletir; günlükte yalnız adımın adı vardır.
    expect(gecen).toBeLessThanOrEqual(soz === "süre doldu" ? pay + 400 : HEMEN);
    if (soz !== "süre doldu") expect(gunlukler.join("\n")).toContain(`"adim":"${adim}"`);
    expect(gunlukler.join("\n")).not.toMatch(/tahliye|gizli/);
  });

  test.each([
    ["arşivin dönemi", 0, { durum: "kismi", veri: { toplam: 85 } }, "arşiv döneminin canlı araması sonuç vermedi (bağlantı kesildi)", { onama: 4, bozma: 1 }],
    // Yeni kararlar bilinmiyorsa arşivin dönemindeki künye okunmaz, listede kalır.
    ["yeni kararlar", 1, { durum: "kismi", veri: { toplam: null, kunyeler: [{ kimlik: "bedesten:99" }] } }, "yeni kararların canlı araması sonuç vermedi (bağlantı kesildi)", { onama: 4 }],
  ])("canli_aramalardan_biri_firlatirsa_oburunun_urunu_kalir: %s", async (_ad, sira, canli, neden, gruplar) => {
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => unknown;
    let n = 0;
    sahte.canliAra.mockImplementation((...a: unknown[]) => { if (n++ === sira) throw HATA; return asil(...a); });
    const { s } = await calistir();
    expect(s.canli).toMatchObject(canli);
    expect(s.canli.neden).toContain(neden);
    expect(s.sonuc_gruplari.neden).toContain(neden);
    expect(grupOzeti(s)).toEqual(gruplar);
  });

  test("yeni_arama_duserse_canli_bolumu_hangi_donemin_arandigini_yazar", async () => {
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, i: { tarih_bit?: string }) => {
      const r = await asil(c, s, i);
      return i.tarih_bit === undefined ? { ...r, toplam: null, kunyeler: [], basarisiz: "jeton_yok" } : r;
    });
    const { s, zarf } = await calistir();
    // Künyeler arşiv döneminin aramasındandır; toplam ve tarihler yeni aramanındır ve uydurulmaz.
    expect(s.canli).toMatchObject({ durum: "kismi", veri: { toplam: null, tarih_bas: "2026-09-01", tarih_bit: "2027-03-01", kunyeler: [{ kimlik: "bedesten:99" }] } });
    expect(s.canli.neden).toBe("yeni kararların canlı araması yapılamadı (kaynağın ortak istek sınırı dolu): son altı ay (1 Eylül 2026 – 1 Mart 2027) şimdi aranamadı, yalnız arşivin kapsadığı dönem arandı ve künyeler oradandır; bu, yeni karar olmadığını göstermez; yeni kararlar için karar_ara aracına aynı konuyu ve tarih aralığını yazın");
    expect(s.canli.veri!.not).toContain("Künyeler arşivin kapsadığı dönemdendir, daha yeni kararlar olabilir");
    expect(s.canli.veri!.not).not.toContain("en yeni");
    expect(sahte.canliMetin).not.toHaveBeenCalled(); // arşivin dönemindeki künye «en yeni karar» diye okunmaz
    expect(yasakSozBul(s.canli.neden!)).toEqual([]);
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: null }); // kaynak bir aramaya yanıt verdi
    expect(grupOzeti(s)).toEqual({ onama: 4 });
    expect(s.kapsam.join(" ")).toContain("Yeni kararların canlı araması yapılamadı (kaynağın ortak istek sınırı dolu): son altı ay (1 Eylül 2026 – 1 Mart 2027) şimdi aranamadı, o dönemde karar olabilir; onlar için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2026-09-01, tarih_bit: 2027-03-01, boyut: 100).");
    expect(JSON.stringify(s)).not.toMatch(/en yeni karar(?!ı)/);
  });

  test("bekci_hata_verdiyse_neden_kapinin_kendisidir_ve_kaynak_tamam_gorunmez", async () => {
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (...a: unknown[]) => ({ ...(await asil(...a)), toplam: null, kunyeler: [], basarisiz: "kapi_hatasi" }));
    const { s, zarf } = await calistir();
    expect(s.canli).toMatchObject({ durum: "yapilamadi", neden: expect.stringContaining("canlı arama yapılamadı (kapının kendi hatası, kaynağın değil)") });
    expect(zarf.kaynaklar_durumu).toContainEqual({ kaynak: "bedesten", durum: "erisilemedi", sebep: "ayristirma", toplam: null });
  });

  test("yeni_kararlarin_donemi_yalniz_yil_verilmediyse_son_alti_aydir", async () => {
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    const metinler = async (g: Record<string, unknown>): Promise<string> => {
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...g });
      return [s.canli.neden, ...s.kapsam, ...s.soylenemeyen].join("\n");
    };
    expect(await metinler({})).toContain("Canlı kaynak son altı ay (1 Eylül 2026 – 1 Mart 2027) için 85 karar bildirdi");
    const yilli = await metinler({ yil_bas: 2025 });
    expect(yilli).toContain("1 Mart 2027 dönemi için 85 karar bildirdi");
    expect(yilli).not.toMatch(/son altı ay/i);
    sahte.canliAra.mockImplementation(async (...a: unknown[]) => ({ ...(await asil(...a)), ...((a[2] as { tarih_bit?: string }).tarih_bit === undefined ? { toplam: null, kunyeler: [], basarisiz: "jeton_yok" } : {}) }));
    expect(await metinler({ yil_bas: 2025 })).not.toMatch(/son altı ay/i);
  });

  test("arsivin_donemi_sorulan_mahkemenin_son_tarihine_bakar", async () => {
    const okunamayan = (dusen: string, bozuk: () => Promise<never>): void => void sahte.sogukSonTarih.mockImplementation(async (_ab: unknown, kaynak: string) => (kaynak === dusen ? bozuk() : son("2026-12-20")));
    const danistay = { konu: "tahliye taahhüdü", daire: "Danıştay 6. Daire", bolumler: ["kararlar"] };
    okunamayan("danistay", () => Promise.reject(HATA));
    const eksik = await calistir(danistay);
    expect(sahte.canliAra).toHaveBeenCalledTimes(1);
    expect(eksik.s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining("arşiv döneminin canlı araması yapılamadı (arşivin son karar tarihi okunamadı)") });
    expect(eksik.s.kapsam.join(" ")).toMatch(/en yeni Danıştay kararının tarihi okunamadı/);
    expect(eksik.s.kapsam.join(" ")).toContain("Soğuk arşivin kapsadığı dönem için canlı arama yapılamadı (arşivin son karar tarihi okunamadı)");
    // Sorulmayan mahkemenin tarihi okunamadıysa arşivin dönemi yine aranır; takıldıysa da aramayı bekletmez.
    for (const bozuk of [() => Promise.reject(HATA), TAKILI]) {
      sahte.canliAra.mockClear();
      const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => unknown;
      const anlar: number[] = [];
      const bas = Date.now();
      sahte.canliAra.mockImplementation((...a: unknown[]) => (anlar.push(Date.now() - bas), asil(...a)));
      okunamayan("yargitay", bozuk);
      const tam = await calistir(danistay);
      sahte.canliAra.mockImplementation(asil);
      expect(anlar).toHaveLength(2);
      expect(anlar[0]).toBeLessThan(50);
      expect(tam.s.kapsam.join(" ")).not.toContain("yapılamadı");
    }
  });

  test("tarihsiz_dairesiz_soruda_aranmayan_donem_ve_danistay_arsivi_yazar", async () => {
    const KARARLAR = { konu: "tahliye taahhüdü", bolumler: ["kararlar"] };
    const tarihler = (yargitay: string | null, danistay: string | null): void => sonlariKur(yargitay === null ? null : son(yargitay), danistay === null ? null : son(danistay));
    const arananlar = (): (string | undefined)[] => (sahte.canliAra.mock.calls as [unknown, unknown, { mahkeme?: string }][]).map((c) => c[2].mahkeme);
    const arandi = async (g: Record<string, unknown> = {}): Promise<string> => (await calistir({ ...KARARLAR, ...g })).s.kapsam.find((c) => c.includes("ayrıca arandı"))!;
    const TEMEL = "Soğuk arşivin kapsadığı dönem canlı kaynakta ayrıca arandı";
    const BOSLUK = " 3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun.";
    const danistayi = (gun: string) => ` ${gun} tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde yoktur.`;
    const ALINAN = " Kaynak 1 karar bildirdi, 1 künye alındı (en eskisi 5 Mayıs 2020).";
    const kaynak = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (...a: unknown[]) => ({ ...(await kaynak(...a)), toplam: 1, kunyeler: [canliKunye(10, { karar_tarihi: "2020-05-05" })] }));
    tarihler("2021-11-02", "2026-03-11");
    expect(await arandi()).toBe(`${TEMEL} (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).${ALINAN}${BOSLUK}${danistayi("11 Mart 2026")}`);
    expect(arananlar()).toEqual([undefined, undefined]); // tek istekte iki mahkeme
    // Mahkemesi belli soruda Danıştay önerilmez.
    expect(await arandi({ daire: "3. HD" })).toBe(`${TEMEL} (Yargıtay, 2 Kasım 2021 tarihine kadar).${ALINAN}${BOSLUK}`);
    expect(await arandi({ daire: "Danıştay" })).toBe(`${TEMEL} (Danıştay, 11 Mart 2026 tarihine kadar).${ALINAN} 12 Mart 2026 – 31 Ağustos 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun.`);
    // Yıllar verildiyse iki arama bütün pencereye bakar; yeni olanı düşerse Danıştay arşivinin geri kalanı da aranmamıştır.
    expect(await arandi({ yil_bas: 2015 })).toBe(`${TEMEL} (Yargıtay ve Danıştay, 1 Ocak 2015 – 2 Kasım 2021 dönemi).${ALINAN}`);
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, i: { tarih_bas?: string }) => (i.tarih_bas === "2021-11-03" ? { ...(await asil(c, s, i)), toplam: null, kunyeler: [], tarih_bas: "2021-11-03", basarisiz: "jeton_yok" } : asil(c, s, i)));
    expect(await arandi({ yil_bas: 2015 })).toBe(`${TEMEL} (Yargıtay ve Danıştay, 1 Ocak 2015 – 2 Kasım 2021 dönemi).${ALINAN}${danistayi("11 Mart 2026")}`);
    sahte.canliAra.mockImplementation(asil);
    // Danıştay arşivi aranan son günde ya da daha önce bitiyorsa ayrıca sorulacak bir şey yoktur.
    for (const danistay of ["2021-11-02", "2020-05-05"]) {
      tarihler("2021-11-02", danistay);
      expect(await arandi(), danistay).toBe(`${TEMEL} (Yargıtay ve Danıştay, 2 Kasım 2021 tarihine kadar).${ALINAN}${BOSLUK}`);
    }
    // İki arşiv de son altı aya yetiştiyse aranmayan gün kalmaz.
    tarihler("2026-12-20", "2026-12-20");
    expect(await arandi()).toBe(`${TEMEL} (Yargıtay ve Danıştay, 31 Ağustos 2026 tarihine kadar).${ALINAN}`);
    // Arşivde Yargıtay kararı yoksa dönemi Danıştay'ınki belirler.
    tarihler(null, "2026-03-11");
    expect(await arandi()).toContain(`(Yargıtay ve Danıştay, 11 Mart 2026 tarihine kadar).${ALINAN} 12 Mart 2026`);
  });

  describe("konunun sözcükleri bir arada geçmeyen karar", () => {
    const KARARLAR = { konu: "tahliye taahhüdü", bolumler: ["kararlar"] };
    /** Konunun iki sözcüğü de metindedir ama birbirinden uzaktadır. */
    const DAGINIK = metin(ONAMA, `${" ilgisiz".repeat(200)} taahhüt işi.`).replace("tahliye taahhüdü", "tahliye davası");
    const okuma = (daginik: readonly string[]) => async (_ab: unknown, l: OkunacakAday[], azami: number): Promise<KararAdayi[]> => l.map((a, i) => ({ kunye: a.kunye, metin: i >= azami ? null : daginik.includes(a.kunye.kimlik) ? DAGINIK : metin(ONAMA), kol: a.sicak ? "sicak" : "soguk" }));
    const NEDEN = "metinde konunun bütün sözcükleri bir arada geçmiyor";

    test("hangi_yoldan_gelirse_gelsin_sayilmaz", async () => {
      // Sıcaktan biri yalnız anlam yakınlığıyla, ikisi canlıdan, biri kaynaktan okunarak geldi.
      sahte.sicakAdaylar.mockImplementation(async () => ({ ...sicakSonuc([sicakKunye(1), sicakKunye(2)]), yalnizAnlam: ["yargitay:S2"] }));
      sahte.metinleriOku.mockImplementation(okuma(["yargitay:S2", "bedesten:10", "bedesten:11"]));
      sahte.canliMetin.mockImplementation(async (_c: unknown, s: IstekSayaci, k: Kunye): Promise<CanliMetin> => (s.al(), { aday: { kunye: k, metin: DAGINIK, kol: "canli" }, basarisiz: null, notlar: [] }));
      const { s } = await calistir({ ...KARARLAR, boyut: 5 });
      expect(sahte.canliMetin).toHaveBeenCalledTimes(1);
      expect(grupOzeti(s)).toEqual({ onama: 2 }); // sıcaktan 1, canlıdan 1
      expect(s.sonuc_gruplari).toMatchObject({ durum: "tamam", neden: `okunan 4 karar sayılmadı (${NEDEN})` });
      expect(s.kapsam).toContain(`Metni okunan 4 karar sayılmadı: ${NEDEN}.`);
      expect(s.kapsam.join(" ")).toContain("2 aday karar geldi, 1 tanesi sayılmadı.");
      expect(JSON.stringify(s)).not.toMatch(/ilgisiz(?:dir| karar)/);
    });

    test("yerini_okunan_uygun_karar_alir_okunacaklar_ve_istekler_ayni_kalir", async () => {
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
      const yeniden = sayilar(10, 6).map((n) => canliKunye(n, { karar_tarihi: `2027-01-${40 - n}` })); // 10 en yenidir
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([canliKunye(99, { karar_tarihi: "2027-02-20" }), ...yeniden])));
      sahte.sogukEsle.mockImplementation(async () => eslesme(sayilar(10, 6)));
      const kos = async (daginik: readonly string[]) => {
        for (const ad of ["metinleriOku", "canliAra", "canliMetin"] as const) sahte[ad].mockClear();
        sahte.metinleriOku.mockImplementation(okuma(daginik));
        const { s } = await calistir({ ...KARARLAR, boyut: 3 });
        return {
          gosterilen: s.sonuc_gruplari.veri!.gruplar.flatMap((g) => g.kararlar.map((k) => k.kunye.kimlik)),
          sayi: grupOzeti(s),
          okunacak: okunacaklar().map((a) => a.kunye.kimlik),
          azami: sahte.metinleriOku.mock.calls.map((c) => c[2]),
          istek: [sahte.canliAra.mock.calls.length, sahte.canliMetin.mock.calls.length, s.canli.veri!.istek_sayisi],
        };
      };
      const hepsi = await kos([]);
      expect(hepsi).toMatchObject({ gosterilen: ["bedesten:10", "bedesten:11", "bedesten:12"], sayi: { onama: 6 }, istek: [2, 0, 2] });
      // En yeni dördü elenir: gösterilecek yerler okunan öbür kararlarla dolar, onların yerine kaynaktan karar istenmez.
      const elenen = await kos(["bedesten:10", "bedesten:11", "bedesten:12", "bedesten:13"]);
      expect(elenen).toEqual({ ...hepsi, gosterilen: ["bedesten:14", "bedesten:15"], sayi: { onama: 2 } });
    });
  });

  describe("arşivin seyrek kuyruğu", () => {
    type Hal = { yeniToplam?: number; yeniDustu?: string };
    /** Künyeler dönemin son günündendir; bildirilen toplam arşivin döneminde hep gelen künye sayısıdır. */
    const sor = async (g: Record<string, unknown>, { yeniToplam = 3, yeniDustu }: Hal = {}) => {
      const donemler: (string | undefined)[][] = [];
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci, i: { tarih_bas?: string; tarih_bit?: string }) => {
        s.al();
        donemler.push([i.tarih_bas, i.tarih_bit]);
        const donem = { tarih_bas: i.tarih_bas ?? (i.tarih_bit === undefined ? "2026-09-01" : "1900-01-01"), tarih_bit: i.tarih_bit ?? "2027-03-01" };
        const arsivin = donem.tarih_bit < "2025-12-31";
        if (!arsivin && yeniDustu !== undefined) return canliSonuc([], { ...donem, toplam: null, basarisiz: yeniDustu });
        return canliSonuc(sayilar(arsivin ? 10 : 20, 3).map((n) => canliKunye(n, { karar_tarihi: donem.tarih_bit })), { ...donem, toplam: arsivin ? 3 : yeniToplam });
      });
      sahte.sogukEsle.mockImplementation(async (_ab: unknown, l: Kunye[]) => eslesme(l.map((k) => Number(k.kimlik.split(":")[1])).filter((n) => n < 20)));
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], boyut: 1, ...g });
      return { donemler, kapsam: s.kapsam.join("\n"), eksik: s.soylenemeyen.some((c) => c.startsWith("Arşive eksik bakıldığı için")) };
    };
    const D = { daire: "Danıştay" };

    test("donemler_en_yeni_kararda_degil_sinir_gununde_bolunur", async () => {
      sonlariKur(son("2021-11-02"), KUYRUK);
      const tarihsiz = await sor(D);
      expect(tarihsiz.donemler).toEqual([[undefined, "2025-12-16"], [undefined, undefined]]);
      expect(tarihsiz.kapsam).toContain("ayrıca arandı (Danıştay, 16 Aralık 2025 tarihine kadar). Kaynak 3 karar bildirdi, 3 künye alındı (en eskisi 16 Aralık 2025). 17 Aralık 2025 – 31 Ağustos 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun.");
      expect(tarihsiz.kapsam).toContain("en yeni Danıştay kararı 11 Mart 2026 tarihlidir (Danıştay arşivinde 16 Aralık 2025 tarihinden sonra yalnız 77 karar vardır);");
      expect((await sor({ ...D, yil_bas: 2022 })).donemler).toEqual([["2022-01-01", "2025-12-16"], ["2025-12-17", undefined]]);
      expect((await sor({ ...D, yil_bas: 2022, yil_bit: 2025 })).donemler).toEqual([["2022-01-01", "2025-12-16"], ["2025-12-17", "2025-12-31"]]);
      // Sınırın bir yanında kalan yıllar tek aramadır.
      expect((await sor({ ...D, yil_bit: 2024 })).donemler).toEqual([[undefined, "2024-12-31"]]);
      expect((await sor({ ...D, yil_bas: 2026 })).donemler).toEqual([["2026-01-01", undefined]]);
    });

    test("mahkeme_yazilmayan_aramanin_donemleri_danistayin_sinirina_bakmaz", async () => {
      for (const danistay of [KUYRUK, son("2026-03-11")]) {
        sonlariKur(son("2021-11-02"), danistay);
        const { donemler, kapsam, eksik } = await sor({});
        expect(donemler).toEqual([[undefined, "2021-11-02"], [undefined, undefined]]);
        expect(kapsam).toContain(`3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı: yil_bas ve yil_bit ile sorun. ${danistay === KUYRUK ? "16 Aralık 2025" : "11 Mart 2026"} tarihine kadarki Danıştay kararları için daire alanına Danıştay yazın; sonrası arşivde ${danistay === KUYRUK ? "çok azdır" : "yoktur"}.`);
        expect(eksik).toBe(true);
        expect((await sor({ yil_bas: 2020 })).donemler).toEqual([["2020-01-01", "2021-11-02"], ["2021-11-03", undefined]]);
        // Kuyruğun günlerine bakan tek arama arşive de bakar.
        expect((await sor({ yil_bas: 2026 }, { yeniToplam: 400 })).kapsam).toContain("Arşive eksik bakıldı: yalnız en yeni 3 künye alındı");
      }
    });

    test("sinirdan_yeni_arsiv_kararlarina_bakilmadiysa_arsive_eksik_bakildi_der", async () => {
      sonlariKur(son("2021-11-02"), KUYRUK);
      expect((await sor(D)).eksik).toBe(true); // 17 Aralık 2025 – 11 Mart 2026 aranmadı
      // Yeni arama o günlere eksiksiz baktı.
      for (const g of [{ yil_bas: 2022 }, { yil_bas: 2022, yil_bit: 2025 }, { yil_bas: 2026 }]) expect((await sor({ ...D, ...g })).eksik, JSON.stringify(g)).toBe(false);
      // Baktı ama künyelerin hepsi gelmedi ya da sonuç vermedi.
      expect((await sor({ ...D, yil_bas: 2022 }, { yeniDustu: "http_503" })).eksik).toBe(true);
      const bolunen = await sor({ ...D, yil_bas: 2022 }, { yeniToplam: 400 });
      expect(bolunen.eksik).toBe(true);
      expect(bolunen.kapsam).not.toContain("Arşive eksik bakıldı"); // kalan günlerin çoğu arşivde yoktur
      const tek = await sor({ ...D, yil_bas: 2026 }, { yeniToplam: 400 });
      expect(tek.eksik).toBe(true);
      expect(tek.kapsam).toMatch(/Arşive eksik bakıldı: yalnız en yeni 3 künye alındı .* karar_ara aracına aynı konuyu ve tarih aralığını yazın/);
      // Sorulan yıllar kuyruğa değmiyor.
      for (const g of [{ yil_bit: 2024 }, { yil_bas: 2027 }]) expect((await sor({ ...D, ...g }, { yeniToplam: 400 })).eksik, JSON.stringify(g)).toBe(false);
      // Kuyruk yoksa aranmayan günlerde arşiv kararı da yoktur.
      sonlariKur(son("2021-11-02"), son("2025-12-16"));
      expect((await sor(D)).eksik).toBe(false);
      // Kuyruğun bir bölümü Yargıtay arşivinin günlerindedir: onlara arşivin araması bakar, gerisine yeni arama.
      sonlariKur(son("2021-11-02"), son("2022-03-11", "2020-05-05", 30));
      expect((await sor({ yil_bas: 2015 })).eksik).toBe(false);
      expect((await sor({})).eksik).toBe(true);
      // Sorulmayan mahkemenin kuyruğu sayılmaz; sorulan Yargıtay'ınki sayılır.
      sonlariKur(son("2021-11-02"), KUYRUK);
      expect((await sor({ daire: "Yargıtay" })).eksik).toBe(false);
      sonlariKur(son("2021-11-02", "2021-11-01", 40), KUYRUK);
      expect((await sor({ daire: "3. HD" })).eksik).toBe(true);
    });
  });

  test("tek_kararda_cikan_hata_oburlerini_dusurmez_ve_sayilir", async () => {
    sahte.kararBozuksa.mockImplementation(({ kunye: k }: KararAdayi) => {
      if (k.kimlik === "bedesten:12") throw HATA;
    });
    const { s } = await calistir();
    expect(grupOzeti(s)).toEqual({ onama: 3, bozma: 1 });
    expect(s.sonuc_gruplari).toMatchObject({ durum: "kismi", neden: expect.stringContaining("1 aday kararın metni okunamadı") });
    expect(s.kapsam.join(" ")).toContain("1 aday kararın metni okunamadı; bu kararlar sayılara girmez.");
  });
});

describe("süre payları", () => {
  // Süreyi `dene` tutar: takılan adım tam payı kadar bekletir.
  test.each([
    ["sogukEsle", 5_000], // uyanan D1'i sınır günü kadar bekler
    ["sogukSonTarih", 5_000],
    ["maddeleriOku", 4_000],
    ["doktrinAra", 2_000],
  ] as const)("%s", async (ad, pay) => {
    sahte[ad].mockImplementation(TAKILI);
    const { gecen, zarf } = await calistir();
    expect(zarf.durum).toBe("sonuc_var");
    expect(gecen).toBeGreaterThanOrEqual(pay);
    expect(gecen).toBeLessThanOrEqual(pay + HEMEN);
  });

  test("butun_adimlar_takilirsa_sure_asilmaz", async () => {
    for (const ad of ["sicakAdaylar", "canliAra", "sogukEsle", "sogukSonTarih", "metinleriOku", "canliMetin", "dayanakEkleri", "maddeleriOku", "doktrinAra", "kunyeKaydet"] as const) sahte[ad].mockImplementation(TAKILI);
    expect((await calistir()).gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("canli_kol_takilirsa_biten_kollarin_urunu_kalir", async () => {
    // Sıcak kol 7 sn'de biter, canlı aramalar hiç dönmez: sıcağın kararı okunur, dayanağına bakılır.
    sahte.canliAra.mockImplementation(TAKILI);
    sahte.sicakAdaylar.mockImplementation(() => gecikmeli(6_900, sicakSonuc([sicakKunye(1)])));
    const { s, gecen } = await calistir();
    expect(grupOzeti(s)).toEqual({ onama: 1 });
    expect(s.istisnalar.durum).toBe("tamam");
    expect(s.doktrin.durum).toBe("tamam");
    expect(sahte.dayanakEkleri).toHaveBeenCalledTimes(1);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS - 5_000); // eşleme, metin ve dayanak payı kaldı
  });

  test("canli_aramanin_baslama_siniri_yanita_ve_sonrasina_yer_birakir", async () => {
    // Bekçi isteği sınırın sonunda başlatır, kaynak 6 sn'de yanıtlar, sonraki adımlar paylarının ucundadır: arşivden okunanlar yine yetişir.
    const sinirlar: number[] = [];
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, istek: unknown, ms: number, sinir: number) => {
      sinirlar.push(sinir);
      expect(ms - sinir).toBeGreaterThanOrEqual(10_000);
      return gecikmeli(sinir + 6_000, await asil(c, s, istek));
    });
    sahte.sogukEsle.mockImplementation(() => gecikmeli(950, eslesme(sayilar(10, 3))));
    sahte.metinleriOku.mockImplementation((_ab: unknown, l: OkunacakAday[]) => gecikmeli(2_900, l.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA), kol: "soguk" }))));
    sahte.dayanakEkleri.mockImplementation((_ab: unknown, l: unknown[]) => gecikmeli(1_400, l.map(() => ({ dayanak_durumu: { maddeler: [], toplam_madde: 0, kesildi: false, aciklama: "Sentetik." }, uyarilar: [], notlar: [] }))));
    const { s, gecen } = await calistir();
    expect(sinirlar).toHaveLength(1); // yeni aramanın yanıtına süre kalmadı: gönderilmez ve söylenir
    expect(sinirlar[0]).toBeGreaterThan(22_000); // boş kovada bir jetonun dolumundan uzun
    expect(grupOzeti(s)).toEqual({ onama: 4 });
    expect(s.sonuc_gruplari.neden).toBe("yeni kararların canlı araması yapılamadı (süre kalmadı)");
    expect(s.kapsam.join(" ")).not.toContain("maddelerine bakılamadı");
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("yeni_arama_arsivinki_donunce_gider_ve_jeton_beklemez", async () => {
    const cagrilar: { an: number; bit: string | undefined; ms: number; sinir: number }[] = [];
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    const bas = Date.now();
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, i: { tarih_bit?: string }, ms: number, sinir: number) => {
      cagrilar.push({ an: Date.now() - bas, bit: i.tarih_bit, ms, sinir });
      return gecikmeli(cagrilar.length === 1 ? 8_000 : 1_000, await asil(c, s, i));
    });
    // Eşleme aramayı bekletmez: arşivin künyeleri eşlenirken yeni arama yola çıkar.
    sahte.sogukEsle.mockImplementation(() => gecikmeli(900, eslesme(sayilar(10, 3))));
    const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"] });
    expect(cagrilar.map((c) => c.bit)).toEqual(["2026-08-31", undefined]);
    // Bekçi aynı anda tek istek gönderir: sırada beklerken 4 sn'lik sınır dolar, jeton varken de reddedilirdi.
    expect(cagrilar[1]!.an).toBeGreaterThanOrEqual(8_000);
    expect(cagrilar[1]!.an).toBeLessThan(8_100);
    const aralik = (aktifJson.kaynaklar.bedesten.hiz.saniye / aktifJson.kaynaklar.bedesten.hiz.istek) * 1_000;
    expect(cagrilar[1]!.sinir).toBeGreaterThanOrEqual(aralik); // jeton varken hız aralığı yüzünden «sınır dolu» denmez
    expect(cagrilar[1]!.sinir).toBeLessThanOrEqual(aralik + 1_000); // dolacak jetonu beklemez
    expect(cagrilar[1]!.ms).toBeGreaterThan(29_000); // giden isteğin yanıtı kalan süre boyunca beklenir
    expect(s.canli.durum).toBe("tamam");
  });

  test("yil_verilen_soruda_tek_arama_jetonunu_bekler", async () => {
    const sinirlar = async (g: Record<string, unknown>): Promise<number[]> => {
      sahte.canliAra.mockClear();
      await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...g });
      return (sahte.canliAra.mock.calls as [unknown, unknown, unknown, number, number][]).map((c) => c[4]);
    };
    const [arsivde] = await sinirlar({ yil_bit: 2020 });
    expect(arsivde).toBeGreaterThan(22_000);
    expect((await sinirlar({ yil_bas: 2027 }))[0]).toBeGreaterThan(22_000); // bütünü arşivden yeni: yine tek aramadır
    sahte.sogukSonTarih.mockImplementation(() => Promise.reject(new Error("d1")));
    expect((await sinirlar({ yil_bas: 2015 }))[0]).toBeGreaterThan(22_000); // arşivin son günü bilinmiyor
    expect(await sinirlar({})).toEqual([4_000]);
  });

  test("suresini_kendisi_tutan_adimin_son_anda_donen_kismi_sonucu_kullanilir", async () => {
    // Canlı arama ve metin okuma süreleri dolunca eldekini döner: yürütücünün sınırı onları bir an önce kesmemelidir.
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, istek: unknown, ms: number) => gecikmeli(ms + 100, await asil(c, s, istek)));
    sahte.metinleriOku.mockImplementation((_ab: unknown, adaylar: OkunacakAday[], _azami: number, ms: number) => gecikmeli(ms + 100, adaylar.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA), kol: "soguk" }))));
    const { s, gecen } = await calistir();
    expect(sahte.canliAra).toHaveBeenCalledTimes(1);
    expect(grupOzeti(s)).toEqual({ onama: 4 });
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("sonucu_beklenemeyecek_kaynaktan_okuma_istegi_gitmez", async () => {
    // Tek arama (istenen yılların bütünü arşivde) ve eşleme paylarının ucunda döner: `getir`in yanıtına 6 sn kalmaz.
    sahte.sogukEsle.mockImplementation(() => gecikmeli(990, eslesme([10])));
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, istek: unknown, ms: number) => gecikmeli(ms + 180, await asil(c, s, istek)));
    const { s, gecen } = await calistir({ ...HEPSI, yil_bit: 2020 });
    expect(sahte.canliAra).toHaveBeenCalledTimes(1);
    expect(sahte.canliMetin).not.toHaveBeenCalled();
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toContain("bedesten:99"); // karar künyesiyle yazılır
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("yanitina_alti_saniye_kalmayan_tek_kararlik_okuma_gitmez", async () => {
    // Arşivin araması jetonunu bekledi, yenininki hızlıydı ama sonraki adımlar paylarının ucunda: kalan ≈ 5,9 sn. Sınır eksiye düşseydi bekçi onu «sınır yok» sayar, 45 sn bekletirdi.
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    const kosu = async (eslemeMs: number): Promise<number> => {
      sahte.canliMetin.mockClear();
      sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, i: { tarih_bit?: string }) => gecikmeli(i.tarih_bit === undefined ? 5_200 : 28_000, await asil(c, s, i)));
      sahte.sogukEsle.mockImplementation(() => gecikmeli(eslemeMs, eslesme(sayilar(10, 3))));
      sahte.metinleriOku.mockImplementation((_ab: unknown, l: OkunacakAday[]) => gecikmeli(2_980, l.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA), kol: "soguk" }))));
      const { s } = await calistir();
      expect(s.canli.durum).toBe("tamam");
      return sahte.canliMetin.mock.calls.length;
    };
    expect(await kosu(980)).toBe(0);
    expect(await kosu(500)).toBe(1); // yarım saniye fazlası yeter
    expect((sahte.canliMetin.mock.calls[0] as unknown[])[4]).toBeGreaterThanOrEqual(0);
  });

  test.each([
    [9_000, 1_000, 1],
    [1_000, 9_000, 1],
    [23_000, 1_000, 1], // jetonunu bekleyen arşiv araması kaynağın yavaşlığını göstermez
    [1_000, 12_000, 0],
  ])("kaynak_yavassa_tek_kararlik_okuma_gitmez: arşivin araması %i ms, yenininki %i ms", async (arsivMs, yeniMs, kac) => {
    const asil = sahte.canliAra.getMockImplementation() as (...a: unknown[]) => Promise<CanliSonucu>;
    sahte.canliAra.mockImplementation(async (c: unknown, s: IstekSayaci, i: { tarih_bit?: string }) => gecikmeli(i.tarih_bit === undefined ? yeniMs : arsivMs, await asil(c, s, i)));
    const { s } = await calistir();
    expect(sahte.canliAra).toHaveBeenCalledTimes(2);
    expect(sahte.canliMetin).toHaveBeenCalledTimes(kac);
    expect(s.canli.durum).toBe("tamam");
    if (kac === 0) expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toContain("bedesten:99"); // künyesi listede kalır
  });

  test("dayanak_denetiminin_payindan_atif_cikarma_suresi_dusulur", async () => {
    // Saat işlemcide ilerlemez: 280 bin karakterlik metnin ≈ 0,56 sn'si önceden düşülür. Metin okuması bitince kalan ≈ 1,6 sn'dir.
    const bas = Date.now();
    let kalan = 0;
    const asilDayanak = sahte.dayanakEkleri.getMockImplementation() as (...a: unknown[]) => unknown;
    sahte.dayanakEkleri.mockImplementation((...a: unknown[]) => ((kalan = KARSI_TEZ_SURE_MS - 400 - (Date.now() - bas)), asilDayanak(...a)));
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]) => {
      vi.setSystemTime(bas + KARSI_TEZ_SURE_MS - 2_000);
      return adaylar.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA, " Kira ödenir.".repeat(5_400)), kol: "soguk" }));
    });
    const { gecen } = await calistir();
    const ms = sahte.dayanakEkleri.mock.calls[0]![2] as number;
    expect(kalan).toBeLessThan(1_700);
    expect(ms).toBeGreaterThan(500);
    expect(ms).toBeLessThan(kalan - 500);
    expect(gecen).toBeLessThanOrEqual(KARSI_TEZ_SURE_MS);
  });

  test("kunye_onbellegi_yaniti_bekletmez", async () => {
    sahte.kunyeKaydet.mockImplementation(TAKILI);
    sahte.canliMetin.mockImplementation(async () => ({ aday: null, basarisiz: "http_404", notlar: [] }));
    const { gecen } = await calistir();
    expect(gecen).toBeLessThanOrEqual(2_000 + HEMEN); // kalan 44 sn değil kendi payı
    expect(sahte.kunyeKaydet).toHaveBeenCalledTimes(1);
  });
});

describe("kaynaktan okuma", () => {
  const KARARLAR = { konu: "tahliye taahhüdü", bolumler: ["kararlar"] };
  const arsivden = (sicak: Kunye[], soguk: number[]): void => {
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(sicak));
    sahte.sogukEsle.mockImplementation(async () => eslesme(soguk));
  };
  const aym = (no: number): Kunye => kunye(`aym:${no}`, no, { kaynak: "aym", tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", daire: null });

  test("arsiv_gosterilecek_kadar_karar_verdiyse_jeton_harcanmaz", async () => {
    arsivden([sicakKunye(1)], [10, 11]);
    const { s } = await calistir({ ...KARARLAR, boyut: 3 });
    expect(sahte.canliMetin).not.toHaveBeenCalled();
    expect(s.canli.veri!.istek_sayisi).toBe(2);
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toContain("bedesten:99"); // künyesi listede kalır
    expect(s.sonuc_gruplari.durum).toBe("tamam");
    // Bir eksikse okunur.
    await calistir({ ...KARARLAR, boyut: 4 });
    expect(sahte.canliMetin).toHaveBeenCalledTimes(1);
  });

  test("anayasa_mahkemesi_ve_sayilmayan_karar_yeterli_sayilmaz", async () => {
    arsivden(sayilar(1, 8).map(aym), [10, 11]);
    await calistir({ ...KARARLAR, boyut: 3 });
    expect(sahte.canliMetin).toHaveBeenCalledTimes(1);
    // Üç karar okundu, biri istenen maddeyi anmıyor.
    arsivden([], [10, 11, 12]);
    sahte.canliMetin.mockClear();
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: a.kunye.kimlik === "bedesten:12" ? metin(ONAMA).replace("352 ve 353", "12") : metin(ONAMA), kol: "soguk" })));
    await calistir({ maddeler: HEPSI.maddeler, bolumler: ["kararlar"], boyut: 3 });
    expect(sahte.canliMetin).toHaveBeenCalledTimes(1);
  });

  test("kirk_metin_okunduysa_kaynaktan_istenmez", async () => {
    arsivden(sayilar(1, 40).map(aym), []);
    const { s } = await calistir(KARARLAR);
    expect(sahte.canliMetin).not.toHaveBeenCalled();
    expect(s.kapsam.join(" ")).toContain("Metni okunan 40 karar gösterilmedi (40 karar ilgisi ölçülmeyen mahkemelerden)"); // sonuçları da okunamadı
    arsivden(sayilar(1, 39).map(aym), []);
    const son = await calistir(KARARLAR);
    expect(sahte.canliMetin).toHaveBeenCalledTimes(1);
    expect(son.s.sonuc_gruplari.veri!.okunan).toBe(1);
  });

  test("kaynaktan_okunan_kararin_da_maddelerine_bakilir", async () => {
    const { s } = await calistir({ ...KARARLAR, boyut: 5 });
    expect((sahte.dayanakEkleri.mock.calls[0]![1] as { kimlik: string }[]).map((k) => k.kimlik)).toContain("bedesten:99");
    const kaynaktan = s.sonuc_gruplari.veri!.gruplar.flatMap((g) => g.kararlar).find((k) => k.kunye.kimlik === "bedesten:99");
    expect(kaynaktan?.dayanak_durumu).toMatchObject({ aciklama: expect.any(String) });
    expect(s.kapsam.join(" ")).not.toContain("anılan maddelerine bakılamadı");
  });

  test("jeton_beklemez_yalniz_istek_araligini_bekler", async () => {
    const aralik = (aktifJson.kaynaklar.bedesten.hiz.saniye / aktifJson.kaynaklar.bedesten.hiz.istek) * 1_000;
    await calistir();
    const [, , , ms, sinir] = sahte.canliMetin.mock.calls[0] as [unknown, unknown, unknown, number, number];
    expect(sinir).toBeGreaterThanOrEqual(aralik); // jeton varken hız aralığı yüzünden «jeton yok» denmez
    expect(sinir).toBeLessThanOrEqual(aralik + 1_000); // dolacak jetonu beklemez
    expect(ms - sinir).toBeGreaterThanOrEqual(6_000);
  });
});

describe("okunacak kararlar", () => {
  const YALNIZ_KARARLAR = { konu: "tahliye taahhüdü", bolumler: ["kararlar"], yil_bas: 2015 };

  test("iki_koldaki_karar_kirk_metinlik_sinirda_tek_yer_tutar", async () => {
    // Soğukta 40 ayrı karar, 20'si sıcak aramada da çıktı.
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(1, 40).map((n) => canliKunye(n)))));
    sahte.sogukEsle.mockImplementation(async () => eslesme(sayilar(1, 40)));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(sayilar(1, 20).map(sicakKunye)));
    const { s, zarf } = await calistir(YALNIZ_KARARLAR);
    const l = okunacaklar();
    expect(new Set(l.map((a) => a.kunye.kimlik)).size).toBe(40);
    expect(l).toHaveLength(40);
    expect(l.filter((a) => a.sicak !== undefined && a.soguk !== undefined)).toHaveLength(20);
    // Künye canlıdandır, sıcak kopyanın kimliği eş kimliktir.
    expect(l.find((a) => a.kunye.kimlik === "bedesten:7")).toMatchObject({ kunye: { resmi_link: "https://ornek.invalid/7", es_kimlikler: ["yargitay:S7"] }, sicak: { kimlik: "yargitay:S7" }, soguk: { corpus_id: "yargitay:7" } });
    expect(s.sonuc_gruplari.veri!.okunan).toBe(40);
    expect(s.kapsam.join(" ")).not.toContain("Okuma sınırı");
    expect(zarf.kaynaklar_durumu[0]).toMatchObject({ kaynak: "arsiv", toplam: 40 });
  });

  test("sicakta_bulunan_karar_arsivde_belirsiz_sayilmaz", async () => {
    // Soğuk dizinde hangi kayıt olduğu söylenemeyen iki künyeden biri sıcak aramada da çıktı.
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([1, 2, ...sayilar(10, 5)].map((n) => canliKunye(n)))));
    sahte.sogukEsle.mockImplementation(async () => ({ ...eslesme(sayilar(10, 5)), belirsiz: ["bedesten:1", "bedesten:2"] }));
    const { s } = await calistir(YALNIZ_KARARLAR);
    expect(s.kapsam.join(" ")).toContain("Canlı künyelerin 1 tanesinin arşivde olup olmadığı belirlenemedi");
    expect(s.sonuc_gruplari.veri!.okunan).toBe(6);
  });

  test("arsivin_son_tarihi_bilinmiyorsa_tek_arama_ancak_her_kunye_geldiyse_yeter", async () => {
    sahte.sogukSonTarih.mockImplementation(() => Promise.reject(new Error("d1")));
    const EKSIK = "arşiv döneminin canlı araması yapılamadı";
    const neden = async (toplam: number | null, g: Record<string, unknown> = YALNIZ_KARARLAR) => {
      sahte.canliAra.mockClear();
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([canliKunye(10)], { toplam })));
      const { s } = await calistir(g);
      expect(sahte.canliAra).toHaveBeenCalledTimes(1);
      return s.sonuc_gruplari.neden ?? "";
    };
    expect(await neden(1)).not.toContain(EKSIK); // istenen yılların bütün künyeleri geldi
    expect(await neden(100)).not.toContain(EKSIK); // tek sayfa: gelmeyenlerin künyesi okunamadı, ikinci arama da getirmezdi
    expect(await neden(101)).toContain(EKSIK);
    expect(await neden(null)).toContain(EKSIK);
    expect(await neden(1, { ...YALNIZ_KARARLAR, yil_bas: undefined })).toContain(EKSIK); // son altı ay arşivin dönemi değildir
  });

  test("kaynaktan_okunamayan_karar_canli_listesinin_basindadir", async () => {
    // Üçünün arşivde olup olmadığı belirsiz, üçünün arşivdeki metni okunamadı: altısı da istenen karardan yeni. İstenen, arşivde olmadığı bilinen en yeni karardır.
    const yeni = sayilar(1, 6).map((n) => canliKunye(n, { karar_tarihi: `2027-02-1${n}` }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([...yeni, canliKunye(99), canliKunye(98, { karar_tarihi: "2027-01-10" }), ...sayilar(10, 2).map((n) => canliKunye(n))])));
    sahte.sogukEsle.mockImplementation(async () => ({ ...eslesme([4, 5, 6, 10, 11]), belirsiz: ["bedesten:1", "bedesten:2", "bedesten:3"] }));
    const okunmayan = new Set(["bedesten:4", "bedesten:5", "bedesten:6"]);
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: okunmayan.has(a.kunye.kimlik) ? null : metin(ONAMA), kol: "soguk" })));
    const asil = sahte.canliMetin.getMockImplementation()!;
    sahte.canliMetin.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), { aday: null, basarisiz: "http_503", notlar: [] }));
    const { s } = await calistir(YALNIZ_KARARLAR);
    expect((sahte.canliMetin.mock.calls[0]![2] as Kunye).kimlik).toBe("bedesten:99");
    // Beşlik sınır korunur; öbürleri yeniden eskiye.
    expect(s.canli.veri!.kunyeler.map((k) => k.kimlik)).toEqual(["bedesten:99", "bedesten:6", "bedesten:5", "bedesten:4", "bedesten:3"]);
    expect(s.canli.veri!.not).toContain("kaynaktan istenip okunamayan karar başta");
    // Daha yenileri var: hiçbir cümle ona «en yeni karar» demez.
    expect(s.sonuc_gruplari.neden).toContain("arşivde olmayan en yeni kararın metni kaynaktan alınamadı (kaynak HTTP 503 hatası verdi)");
    expect(s.kapsam).toContain("Arşivde olmayan en yeni kararın metni kaynaktan alınamadı (kaynak HTTP 503 hatası verdi); künyesi canli bölümünün başındadır.");
    // Okunabildiyse listede değildir, sıra tarihledir.
    sahte.canliMetin.mockImplementation(asil);
    expect((await calistir(YALNIZ_KARARLAR)).s.canli.veri!.kunyeler.map((k) => k.kimlik)).toEqual(["bedesten:6", "bedesten:5", "bedesten:4", "bedesten:3", "bedesten:2"]);
  });

  test("soguktan_gelip_elenen_karar_arsivdeki_ilgili_karar_sayilmaz", async () => {
    // Arşivden gelen tek karar maddeyi anmıyor; sayılan karar kaynaktan okundu. Arşiv döneminin araması düştüğü için eksik bakıldı.
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    sahte.sogukEsle.mockImplementation(async () => eslesme([10]));
    const asil = sahte.canliAra.getMockImplementation()!;
    sahte.canliAra.mockImplementationOnce(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([], { toplam: null, basarisiz: "http_503" }))).mockImplementationOnce(asil);
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA).replace("352 ve 353", "12"), kol: "soguk" })));
    const { s } = await calistir({ maddeler: HEPSI.maddeler, bolumler: ["kararlar"] });
    expect(grupOzeti(s)).toEqual({ bozma: 1 });
    expect(s.soylenemeyen).toContain("Arşive eksik bakıldığı için bu yanıt, arşivde ilgili karar olmadığını göstermez.");
  });

  test("okuma_siniri_tek_kolun_kararlariyla_dolmaz", async () => {
    // İki madde sıcak aramada 40 karar getirebilir; soğukta eşleşen 10 karar da okunur.
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(sayilar(100, 40).map(sicakKunye)));
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(1, 10).map((n) => canliKunye(n)))));
    sahte.sogukEsle.mockImplementation(async () => eslesme(sayilar(1, 10)));
    const { s } = await calistir(YALNIZ_KARARLAR);
    expect(okunacaklar().slice(0, 40).filter((a) => a.soguk !== undefined)).toHaveLength(10);
    expect(s.sonuc_gruplari.veri!.okunan).toBe(40);
    expect(s.kapsam.join(" ")).toContain("Okuma sınırı");
  });

  test("soguktaki_kararlar_iki_mahkeme_arasinda_sirayla_okunur", async () => {
    // Künyeler yeniden eskiye gelir: 60 Danıştay kararının arkasındaki 30 Yargıtay kararı 40 metinlik sınıra girmezdi.
    const danistay = sayilar(1, 60).map((n) => canliKunye(n, { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire", karar_tarihi: "2020-02-05" }));
    const yargitay = sayilar(101, 30).map((n) => canliKunye(n, { karar_tarihi: "2018-04-04" }));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([...danistay, ...yargitay], { toplam: 90 })));
    sahte.sogukEsle.mockImplementation(async () => eslesme([...sayilar(1, 60), ...sayilar(101, 30)]));
    const { s } = await calistir(YALNIZ_KARARLAR);
    expect(okunacaklar().slice(0, 6).map((a) => a.kunye.kimlik)).toEqual([101, 1, 102, 2, 103, 3].map((n) => `bedesten:${n}`)); // kendi içinde kaynağın sırası
    expect(okunacaklar()).toHaveLength(90);
    expect(s.kapsam).toContain("Sayılan 23 karar: Yargıtay 20, Danıştay 3.");
    expect(s.kapsam.join(" ")).toContain("Metni okunan 17 karar gösterilmedi (17 karar ilgisi ölçülmeyen mahkemelerden)");
  });

  test("birinden_sayilan_karar_yoksa_nedenini_ve_gerekiyorsa_yolunu_yazar", async () => {
    const mahkeme = (ad: "Yargıtay" | "Danıştay", bas: number, adet: number): Kunye[] => sayilar(bas, adet).map((n) => canliKunye(n, { karar_tarihi: "2020-02-05", ...(ad === "Danıştay" ? { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "6. Daire" } : {}) }));
    const sor = async (kunyeler: Kunye[], toplam: number, eslesen: number[], g: Record<string, unknown> = {}, sicak: Kunye[] = []): Promise<string> => {
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc(sicak));
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(kunyeler, { toplam })));
      sahte.sogukEsle.mockImplementation(async () => eslesme(eslesen));
      return (await calistir({ ...YALNIZ_KARARLAR, ...g })).s.kapsam.join("\n");
    };
    const D3 = mahkeme("Danıştay", 1, 3);
    // Künyelerin bir bölümü gelmedi: Yargıtay kararı geride kalanlarda olabilir.
    const kesik = await sor(D3, 300, [1, 2, 3]);
    expect(kesik).toContain("Sayılan 3 karar: Danıştay 3.");
    expect(kesik).toMatch(/Yargıtay künyesi gelmedi: .*yalnız onlar için daire alanına Yargıtay yazın\./);
    // Künyelerin hepsi geldi: o mahkemeyi ayrıca sormak yeni karar getirmez, önerilmez.
    const tam = await sor(D3, 3, [1, 2, 3]);
    expect(tam).toContain("Kaynak, aranan dönemlerde Yargıtay kararı bildirmedi.");
    expect(tam).not.toContain("daire alanına Yargıtay");
    // Künyesi geldi ama sayılan karar yok: nedeni o mahkemenin künyelerinden okunur.
    const GELDI = "Sayılan Yargıtay kararı yok: canlı aramadan 2 Yargıtay künyesi geldi ama ";
    const Y2 = [...D3, ...mahkeme("Yargıtay", 11, 2)];
    expect(await sor(Y2, 5, [1, 2, 3])).toContain(`${GELDI}metinleri arşivde bulunamadı; canli bölümünde künyesi olanları karar_getir ile okuyun.`);
    const okuma = sahte.metinleriOku.getMockImplementation()!;
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: a.kunye.mahkeme === "Yargıtay" ? null : metin(ONAMA), kol: "soguk" })));
    // Listelenen beş künyenin beşi öbür mahkemenin: `karar_getir` ile okunacak Yargıtay künyesi yok.
    const yeniDanistay = mahkeme("Danıştay", 21, 7).map((k) => ({ ...k, karar_tarihi: "2027-01-05" }));
    expect(await sor([...Y2, ...yeniDanistay], 12, [1, 2, 3])).toContain(`${GELDI}metinleri arşivde bulunamadı; yalnız onlar için daire alanına Yargıtay yazın.`);
    // Metin yalnız sıcak arşivde olsa da arşivde bulunmuştur.
    for (const [soguktaki, sicaktaki] of [[[1, 2, 3, 11, 12], []], [[1, 2, 3], [sicakKunye(11)]]] as const)
      expect(await sor(Y2, 5, [...soguktaki], {}, [...sicaktaki])).toContain(`${GELDI}metinleri okunamadı; yalnız onlar için daire alanına Yargıtay yazın.`);
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: a.kunye.mahkeme === "Yargıtay" ? metin(ONAMA).replace("352 ve 353", "12") : metin(ONAMA), kol: "soguk" })));
    const MADDE = { konu: undefined, maddeler: HEPSI.maddeler };
    expect(await sor(Y2, 5, [1, 2, 3, 11, 12], MADDE)).toContain(`${GELDI}metni okunanlar sayılmadı.`);
    // Öbür mahkemeden elenen karar bu mahkemenin nedeni olmaz.
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: a.kunye.mahkeme === "Yargıtay" ? null : a.kunye.kimlik === "bedesten:1" ? metin(ONAMA).replace("352 ve 353", "12") : metin(ONAMA), kol: "soguk" })));
    expect(await sor(Y2, 5, [1, 2, 3, 11, 12], MADDE)).toContain(`${GELDI}metinleri okunamadı; `);
    // Sıcak arşivden gelip sayılmayan karar canlı aramanın künyesi değildir.
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, l: OkunacakAday[]) => l.map((a) => ({ kunye: a.kunye, metin: a.sicak === undefined ? metin(ONAMA) : metin(ONAMA).replace("tahliye taahhüdü", "kira"), kol: "soguk" })));
    expect(await sor(D3, 3, [1, 2, 3], {}, [sicakKunye(1)])).toContain("Kaynak, aranan dönemlerde Yargıtay kararı bildirmedi.");
    sahte.metinleriOku.mockImplementation(okuma);
    // İkisi de sayıldıysa ya da yalnız biri sorulduysa cümle yoktur.
    const YOK = /künyesi gelmedi|kararı bildirmedi|kararı yok:/;
    expect(await sor(Y2, 300, [1, 2, 3, 11, 12])).not.toMatch(YOK);
    for (const daire of ["Danıştay", "6. Daire"]) expect(await sor(D3, 300, [1, 2, 3], { daire }), daire).not.toMatch(YOK);
  });

  test("aramalardan_biri_dustuyse_ya_da_donem_aranmadiysa_karar_bildirmedi_denmez", async () => {
    // Danıştay'ın 2021 sonrası arşivi doludur; gelen künyelerin hepsi Yargıtay'ındır.
    sonlariKur(son("2021-11-02"), son("2026-03-11"));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    const sor = async (g: Record<string, unknown>, dusen: "arsiv" | "yeni" | null, basarisiz = "http_503"): Promise<string> => {
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci, i: { tarih_bas?: string; tarih_bit?: string }) => {
        s.al();
        const arsivin = i.tarih_bit === "2021-11-02";
        const donem = { tarih_bas: i.tarih_bas ?? (i.tarih_bit === undefined ? "2026-09-01" : "1900-01-01"), tarih_bit: i.tarih_bit ?? "2027-03-01" };
        return (arsivin ? "arsiv" : "yeni") === dusen ? canliSonuc([], { ...donem, toplam: null, basarisiz }) : canliSonuc(sayilar(10, 3).map((n) => canliKunye(n)), { ...donem, toplam: 3 });
      });
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...g });
      return s.kapsam.find((c) => /Danıştay (?:künyesi gelmedi|kararı bildirmedi)/.test(c)) ?? "";
    };
    const YOL = "; yalnız onlar için daire alanına Danıştay yazın";
    const YILLI = { yil_bas: 2020, yil_bit: 2023 };
    for (const neden of ["jeton_yok", "http_503"]) expect(await sor(YILLI, "yeni", neden), neden).toBe(`Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Aralık 2023 dönemi aranamadı${YOL}.`);
    for (const g of [YILLI, {}]) expect(await sor(g, "arsiv"), JSON.stringify(g)).toBe("Danıştay künyesi gelmedi: soğuk arşivin kapsadığı dönem aranamadı.");
    expect(await sor({}, null)).toBe(`Danıştay künyesi gelmedi: 3 Kasım 2021 – 31 Ağustos 2026 dönemi aranmadı${YOL}.`);
    expect(await sor(YILLI, null)).toBe("Kaynak, aranan dönemlerde Danıştay kararı bildirmedi."); // iki arama bütün yıllara baktı
    // Arşivin son günü okunamadıysa o dönem hiç aranamamıştır.
    sahte.sogukSonTarih.mockImplementation(() => Promise.reject(new Error("d1")));
    expect(await sor({}, null)).toBe("Danıştay künyesi gelmedi: soğuk arşivin kapsadığı dönem aranamadı.");
  });

  test("arsiv_yoksa_ya_da_bossa_yalniz_son_alti_ay_aranir_ve_bu_yazar", async () => {
    const sor = async (arsiv: ArsivBaglami | null, g: Record<string, unknown> = {}) => {
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
      sahte.sogukEsle.mockImplementation(async () => eslesme([]));
      sahte.sogukSonTarih.mockImplementation(async () => null);
      sahte.canliAra.mockClear().mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(10, 4).map((n) => canliKunye(n)), { toplam: 4 })));
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...g }, arsiv);
      expect(sahte.canliAra).toHaveBeenCalledTimes(1);
      return { kapsam: s.kapsam, soylenemeyen: s.soylenemeyen };
    };
    const CUMLE = "Canlı kaynakta 31 Ağustos 2026 tarihine kadarki dönem aranmadığı için bu yanıt, o dönemde karar olmadığını göstermez.";
    for (const arsiv of [null, {} as ArsivBaglami]) {
      const r = await sor(arsiv);
      expect(r.kapsam).toContain("Sayılan 1 karar: Yargıtay 1.");
      expect(r.kapsam).toContain("Danıştay künyesi gelmedi: 31 Ağustos 2026 tarihine kadarki dönem aranmadı.");
      expect(r.kapsam.join(" ")).not.toContain("kararı bildirmedi");
      expect(r.soylenemeyen).toContain(CUMLE);
    }
    // Yıl verildiyse tek arama istenen dönemin bütünüdür.
    const yilli = await sor(null, { yil_bas: 2020 });
    expect(yilli.kapsam).toContain("Kaynak, aranan dönemlerde Danıştay kararı bildirmedi.");
    expect(yilli.soylenemeyen.join(" ")).not.toContain("aranmadığı için");
  });

  test("karar_ara_onerisi_canli_kolun_mahkemesini_ve_dairesini_arar", async () => {
    // Öneri olduğu gibi çağrılınca kaynağa giden tür ve birim, bu aracın aramasınınkiyle aynıdır (gerçek manifestle).
    const ctx = { env: {}, manifestler } as unknown as FederasyonBaglami;
    const YARGITAY = bedestenTurleri(ctx, "yargitay");
    const DANISTAY = bedestenTurleri(ctx, "danistay");
    expect([YARGITAY, DANISTAY]).toEqual([["YARGITAYKARARI", "KYB"], ["DANISTAYKARAR"]]);
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc([], { toplam: null, basarisiz: "jeton_yok" })));
    for (const [daire, turler, birim] of [
      [undefined, [...YARGITAY, ...DANISTAY], undefined],
      ["Danıştay", DANISTAY, undefined],
      ["Yargıtay", YARGITAY, undefined],
      ["3. HD", YARGITAY, "3. Hukuk Dairesi"],
      ["Danıştay 6. D.", DANISTAY, "6. Daire"],
    ] as const) {
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...(daire === undefined ? {} : { daire }) });
      const oneri = /karar_ara aracına aynı konuyu ve tarih aralığını yazın \((tarih_bas: [^)]*)\)/.exec(s.kapsam.join(" "))![1]!;
      const cagri = Object.fromEntries([...oneri.matchAll(/(\w+): (\[[^\]]*\]|"[^"]*"|[^,]+)/g)].map(([, ad, deger]) => [ad!, /^\d+$|^["[]/.test(deger!) ? JSON.parse(deger!) : deger!]));
      const { plan } = yonlendirmeDetayi(KararAraGirdisi.parse({ metin: "tahliye taahhüdü", ...cagri }), ctx.manifestler);
      expect(plan, String(daire)).toHaveLength(1);
      expect(plan[0], String(daire)).toMatchObject({ kaynak: "bedesten", parametreler: { turler, boyut: 100, tarih_bas: "2026-09-01", tarih_bit: "2027-03-01" } });
      expect(plan[0]!.parametreler["birim_adi"], String(daire)).toBe(birim);
      // Bölümün nedeni tarihleri kendi alanlarından söyler; mahkemeyi o da yazar.
      const suzgec = /(?:alan|daire): .*$/.exec(oneri)?.[0];
      if (suzgec === undefined) expect(s.canli.neden).not.toMatch(/alan:|daire:/);
      else expect(s.canli.neden).toContain(`karar_ara aracına aynı konuyu ve tarih aralığını yazın (${suzgec})`);
    }
    // Tanınmayan daire yazılmaz: `karar_ara` da onu tanımaz.
    const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], daire: "Örnek Birimi" });
    expect([...s.kapsam, s.canli.neden].join(" ")).not.toMatch(/karar_ara[^.]*daire: /);
  });

  test("atlanan_kunye_daha_eskisi_var_sayilmaz_yuz_birinci_karar_sayilir", async () => {
    const sor = async (toplam: number, gelen: number) => {
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(1, gelen).map((n) => canliKunye(n, { karar_tarihi: "2020-02-05" })), { toplam })));
      sahte.sogukEsle.mockImplementation(async () => eslesme([]));
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], yil_bit: 2020 });
      return { kapsam: s.kapsam.join("\n"), eksik: s.soylenemeyen.join("\n").includes("Arşive eksik bakıldığı için") };
    };
    for (const [toplam, gelen, atlanan] of [[3, 2, 1], [100, 99, 1], [100, 97, 3]] as const) {
      const r = await sor(toplam, gelen);
      expect(r.kapsam, String(toplam)).toContain(`okunan karar sayısı değildir. ${atlanan} kararın künyesi okunamadı.`);
      expect(r.kapsam, String(toplam)).not.toMatch(/en yeni \d+ künye|daha eski/);
      expect(r.eksik, String(toplam)).toBe(true);
    }
    const tam = await sor(100, 100);
    expect(tam.kapsam).not.toMatch(/en yeni \d+ künye|künyesi okunamadı/);
    expect(tam.eksik).toBe(false);
    for (const gelen of [100, 99]) expect((await sor(101, gelen)).kapsam).toContain(`yalnız en yeni ${gelen} künye alındı`);
  });

  test("kirktan_cok_eslesen_kunyede_okunmayanlar_soylenir", async () => {
    const eksik = async (adet: number): Promise<boolean> => {
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(1, adet).map((n) => canliKunye(n)), { toplam: adet })));
      sahte.sogukEsle.mockImplementation(async () => eslesme(sayilar(1, adet)));
      const { s } = await calistir(YALNIZ_KARARLAR);
      expect(s.sonuc_gruplari.veri!.okunan).toBe(40);
      return s.soylenemeyen.includes("Arşive eksik bakıldığı için bu yanıt, arşivde başka karar olmadığını göstermez.");
    };
    expect(await eksik(40)).toBe(false);
    expect(await eksik(41)).toBe(true);
  });

  test("kunyelerin_bir_bolumu_gelmediyse_hangi_gune_kadar_geldigini_yazar", async () => {
    const eskiden = (n: number, tarih: string): Kunye => canliKunye(n, { karar_tarihi: tarih });
    const sor = async (yeniToplam: number, arsivToplam: number, sonlar: [string, string], g: Record<string, unknown> = {}) => {
      sonlariKur(son(sonlar[0]), son(sonlar[1]));
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci, i: { tarih_bas?: string; tarih_bit?: string }) => {
        s.al();
        const arsivin = i.tarih_bit !== undefined && i.tarih_bit <= "2026-08-31";
        const kunyeler = arsivin ? [eskiden(11, "2021-10-20"), eskiden(10, "2021-10-05"), eskiden(12, "2021-10-28")] : [eskiden(21, "2027-02-10"), eskiden(20, "2027-02-03")];
        return canliSonuc(kunyeler, { toplam: arsivin ? arsivToplam : yeniToplam, tarih_bas: i.tarih_bas ?? (i.tarih_bit === undefined ? "2026-09-01" : "1900-01-01"), tarih_bit: i.tarih_bit ?? "2027-03-01" });
      });
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], ...g });
      return { kapsam: s.kapsam.join("\n"), soylenemeyen: s.soylenemeyen.join("\n") };
    };
    const EKSIK = "Arşive eksik bakıldığı için";
    const SONLAR: [string, string] = ["2021-11-02", "2021-10-01"];
    const tam = await sor(2, 3, SONLAR);
    expect(tam.kapsam).toContain("Kaynak 3 karar bildirdi, 3 künye alındı (en eskisi 5 Ekim 2021).");
    expect([tam.kapsam, tam.soylenemeyen].join()).not.toMatch(/en yeni \d+ künye|eksik bakıl/);
    // Arşivin döneminde sınır aşıldı.
    const arsivde = await sor(2, 900, SONLAR);
    expect(arsivde.kapsam).toContain("Arşive eksik bakıldı: kaynak 900 karar bildirdi, yalnız en yeni 3 künye alındı (5 Ekim 2021 – 2 Kasım 2021 dönemi), daha eskilerine bakılmadı. 2020 ve öncesi için yil_bit alanına 2020 yazın; 5 Ekim 2021 ve öncesindeki 2021 kararları için karar_ara aracına aynı konuyu ve tarih aralığını yazın (tarih_bas: 2021-01-01, tarih_bit: 2021-10-05, boyut: 100).");
    // Sorulan ilk yıldan öncesi önerilmez.
    const ilkYil = (await sor(2, 900, SONLAR, { yil_bas: 2021 })).kapsam;
    expect(ilkYil).toContain("daha eskilerine bakılmadı. 5 Ekim 2021 ve öncesindeki 2021 kararları için karar_ara");
    expect(ilkYil).not.toContain("yil_bit alanına");
    expect(arsivde.soylenemeyen).toContain(EKSIK);
    // Yalnız yeni kararlarda aşıldı: arşivin günlerine bakmayan arama arşivi eksiltmez.
    const yenide = await sor(400, 3, SONLAR);
    expect(yenide.kapsam).toContain("için 400 karar bildirdi; bu, kaynağın kendi toplamıdır, okunan karar sayısı değildir. Yalnız en yeni 2 künye alındı (3 Şubat 2027 – 1 Mart 2027 dönemi), daha eskilerine bakılmadı.");
    expect([yenide.kapsam, yenide.soylenemeyen].join()).not.toMatch(/eksik bakıl/);
    // Danıştay arşivi yeni aramanın günlerine uzanıyorsa o arama arşive de bakar; yalnız Yargıtay sorulduysa bakmaz.
    const UZUN: [string, string] = ["2021-11-02", "2026-12-20"];
    const danistayda = await sor(400, 3, UZUN);
    expect(danistayda.kapsam).toContain("Arşive eksik bakıldı: yalnız en yeni 2 künye alındı (3 Şubat 2027 – 1 Mart 2027 dönemi), daha eskilerine bakılmadı.");
    expect(danistayda.soylenemeyen).toContain(EKSIK);
    expect((await sor(400, 3, UZUN, { daire: "Yargıtay" })).soylenemeyen).not.toContain(EKSIK);
    // Son günü arşivin son günü olan pencere arşive bakar.
    expect((await sor(400, 3, ["2021-11-02", "2026-09-01"])).kapsam).toContain("Arşive eksik bakıldı: yalnız");
    expect((await sor(400, 3, ["2021-11-02", "2026-08-31"])).kapsam).not.toContain("Arşive eksik bakıldı: yalnız");
  });

  test("yeni_aramanin_yaninda_arsiv_doneminin_kunyeleri_varsa_not_soyler", async () => {
    const sor = async (yeni: Kunye[]) => {
      sahte.sogukEsle.mockImplementation(async () => eslesme([]));
      sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([sicakKunye(1)]));
      sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci, i: { tarih_bit?: string }) => (s.al(), i.tarih_bit === undefined ? canliSonuc(yeni, { toplam: yeni.length }) : canliSonuc([canliKunye(10, { karar_tarihi: "2019-06-12" }), canliKunye(11, { karar_tarihi: "2019-03-04" })], { toplam: 2, tarih_bas: "1900-01-01", tarih_bit: "2026-08-31" })));
      const { s } = await calistir({ konu: "tahliye taahhüdü", bolumler: ["kararlar"], boyut: 1 }); // tek karar yeter: `getir` gitmez
      expect(s.canli.durum).toBe("tamam");
      return s.canli.veri!;
    };
    const hepsi = await sor([]);
    expect(hepsi).toMatchObject({ toplam: 0, kunyeler: [{ kimlik: "bedesten:10" }, { kimlik: "bedesten:11" }] });
    expect(hepsi.not).toContain("Künyelerin hepsi tarih_bas gününden eskidir: arşivin kapsadığı dönemin aramasından gelir.");
    const YENILER = [canliKunye(99, { karar_tarihi: "2026-09-01" }), canliKunye(98, { karar_tarihi: null })]; // dönemin ilk günü yenidir, tarihsiz künye için söz söylenmez
    expect((await sor(YENILER)).not).toContain("Künyelerin 2 tanesi tarih_bas gününden eskidir");
    sahte.sogukSonTarih.mockImplementation(async () => null); // arşivin dönemi aranmaz
    expect((await sor(YENILER)).not).not.toContain("eskidir");
  });

  test("dayanak_denetimine_giren_metin_sinirlidir_ve_giremeyen_soylenir", async () => {
    sahte.metinleriOku.mockImplementation(async (_ab: unknown, adaylar: OkunacakAday[]) => adaylar.map((a) => ({ kunye: a.kunye, metin: metin(ONAMA, " Kira ödenir.".repeat(8_470)), kol: "soguk" })));
    sahte.sicakAdaylar.mockImplementation(async () => sicakSonuc([]));
    sahte.canliAra.mockImplementation(async (_c: unknown, s: IstekSayaci) => (s.al(), canliSonuc(sayilar(10, 5).map((n) => canliKunye(n)))));
    sahte.sogukEsle.mockImplementation(async () => eslesme(sayilar(10, 5)));
    const { s } = await calistir({ ...YALNIZ_KARARLAR, boyut: 5 });
    expect(sahte.dayanakEkleri.mock.calls[0]![1]).toHaveLength(3); // 110 bin karakterlik beş karar, toplam sınır 400 bin
    expect(s.kapsam.join(" ")).toContain("Gösterilen 2 kararın anılan maddelerine bakılamadı");
  });
});
