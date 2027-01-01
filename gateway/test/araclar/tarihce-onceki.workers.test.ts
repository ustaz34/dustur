// `mevzuat_tarihce` `degisiklikler[].onceki_madde_metni`: R2'deki kanun başına JSON'dan okunur (tasarım 2027-01-01). Kanun metinleri de önceki metinler de uydurmadır.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatTarihce } from "../../src/araclar/tarihce";
import type { FederasyonBaglami } from "../../src/federasyon";
import { manifestler } from "../../src/manifestler";
import type { TarihceSonucu } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { kanun, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const ab = sahteBaglam();
const ctx: FederasyonBaglami = { env, manifestler, arsiv: ab } as unknown as FederasyonBaglami;
const cagir = async (girdi: Record<string, unknown>, baglam = ctx) => {
  const yanit = await mevzuatTarihce(girdi, baglam);
  const metin = (yanit.content[0] as { text: string }).text;
  expect(yanit.isError ?? false).toBe(false);
  const zarf = Zarf.parse(JSON.parse(metin));
  return { zarf, s: zarf.sonuclar[0] as TarihceSonucu, notlar: zarf.sorgu_yorumu.notlar.join("\n"), bayt: new TextEncoder().encode(metin).length };
};
const metinler = (s: TarihceSonucu) => s.kayitlar.flatMap((k) => k.degisiklikler.flatMap((d) => (d.onceki_madde_metni === undefined ? [] : [[k.degistiren.no, d.onceki_madde_metni]])));

const KANUN = [
  "Madde 1 – Amaç.",
  "Madde 2 – Tanım.\n(Ek fıkra: 1/7/2006-5538/18 md.) Birinci ek.",
  "Madde 3 – (Değişik: 15/5/2008-5763/1 md.)\nBildirim altı ay içinde yapılır.\n(Değişik ikinci fıkra: 15/5/2008-5763/2 md.) İkinci fıkra.",
  "Madde 4 – (Mülga: 15/5/2008-5763/3 md.)",
  "Madde 5 – (Değişik: 8/8/2011-KHK-650/1 md.) Beşinci.",
  "Madde 122 – Bu Kanunu Cumhurbaşkanı yürütür.",
].join("\n");

type Kayit = { madde: string; degistiren_tur: "kanun" | "khk"; degistiren_no: string; kabul: string; derleme: string; metin: string };
const kayit = (ek: Partial<Kayit> = {}): Kayit => ({ madde: "3", degistiren_tur: "kanun", degistiren_no: "5763", kabul: "2008-05-15", derleme: "2008-04-01", metin: "Uydurma eski üçüncü madde metni.", ...ek });
const ANAHTAR = "onceki-metin/v1/4857.json";
const dosyaYaz = (kayitlar: readonly Kayit[], anahtar = ANAHTAR) => env.HAM.put(anahtar, JSON.stringify({ surum: 1, kanun: "4857", kayitlar }));
const hamli = (get: (anahtar: string) => Promise<unknown>) => {
  const izleyici = vi.fn(get);
  return { izleyici, ctx: { ...ctx, env: { ...env, HAM: { get: izleyici, list: env.HAM.list.bind(env.HAM) } } } as unknown as FederasyonBaglami };
};
const okunanlar = (i: { mock: { calls: unknown[][] } }) => i.mock.calls.map((c) => c[0]);

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  await temizle();
  const { objects } = await env.HAM.list();
  if (objects.length > 0) await env.HAM.delete(objects.map((o) => o.key));
  await yazBelge(ab, kanun("4857"), KANUN, { vektorle: false });
});

describe("mevzuat_tarihce onceki_madde_metni", () => {
  test("eslesen_degisiklige_yazilir_ve_kaynagi_soylenir", async () => {
    await dosyaYaz([kayit()]);
    const { s, notlar } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(metinler(s)).toEqual([["5763", "Uydurma eski üçüncü madde metni."]]);
    expect(notlar).toContain("resmî metin değildir");
    expect(notlar).toContain("lexifina/turkey-law");
    expect(notlar).toContain("5763 (derleme 2008-04-01)");
    expect(notlar).toContain("Resmî Gazete");
    expect(notlar).toContain("aynı kaydın bütün değişiklikleri için geçerlidir");
    expect(notlar).toContain("Hiçbir değişikliğinde bu alan olmayan kaydın");
    expect(notlar).not.toContain("elde yok");
    expect(notlar).not.toContain("henüz işlenmemişti");
    expect(yasakSozBul(notlar)).toEqual([]);
  });

  test("ayni_kaydin_birden_cok_degisikliginde_yalniz_ilkine", async () => {
    await dosyaYaz([kayit()]);
    const { s } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(s.kayitlar[0]!.degisiklikler.length).toBeGreaterThan(1);
    expect(s.kayitlar[0]!.degisiklikler.map((d) => d.onceki_madde_metni !== undefined)).toEqual([true, ...s.kayitlar[0]!.degisiklikler.slice(1).map(() => false)]);
  });

  test("mulgada_yazilir_ekte_yazilmaz", async () => {
    await dosyaYaz([kayit({ madde: "4", metin: "Kaldırılan dördüncü." }), kayit({ madde: "2", degistiren_no: "5538", kabul: "2006-07-01", metin: "Ekten önceki." })]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "4" })).s)).toEqual([["5763", "Kaldırılan dördüncü."]]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "2" })).s)).toEqual([]);
  });

  test.each<[string, Partial<Kayit>]>([
    ["numara ayrı", { degistiren_no: "5764" }],
    ["gün ayrı", { kabul: "2008-05-16" }],
    ["tür ayrı (KHK)", { degistiren_tur: "khk" }],
    ["madde ayrı", { madde: "3/A" }],
    ["ek madde", { madde: "ek 3" }],
  ])("eslesmeyen_kayit_verilmez: %s", async (_ad, ek) => {
    await dosyaYaz([kayit(ek)]);
    const { s, notlar } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(metinler(s)).toEqual([]);
    expect(notlar).not.toContain("lexifina");
    expect(notlar).not.toContain("bakılamadı");
  });

  test("derleme_gunu_kabulden_sonraysa_nedeni_soylenir", async () => {
    await dosyaYaz([kayit({ derleme: "2008-06-10" })]);
    expect((await cagir({ mevzuat_no: "4857", madde: "3" })).notlar).toContain("5763 (derleme 2008-06-10; değişiklik bu derlemeye henüz işlenmemişti)");
  });

  test("gorunmez_karakter_ajana_gitmez", async () => {
    const gizli = String.fromCodePoint(0xe0079, 0xe006f, 0xe006e);
    await dosyaYaz([kayit({ metin: `Uydurma${gizli} \u202eeski\u202c metin.` })]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "3" })).s)).toEqual([["5763", "Uydurma eski metin."]]);
  });

  test("kabul_gunu_bos_kayit_numarayla_eslesir", async () => {
    await dosyaYaz([kayit({ kabul: "" })]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "3" })).s)).toHaveLength(1);
  });

  test("ayni_numarali_khk_ile_kanun_karismaz", async () => {
    await dosyaYaz([kayit({ madde: "5", degistiren_tur: "kanun", degistiren_no: "650", kabul: "2011-08-08", metin: "Kanunun." }), kayit({ madde: "5", degistiren_tur: "khk", degistiren_no: "650", kabul: "2011-08-08", metin: "Kararnamenin." })]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "5" })).s)).toEqual([["650", "Kararnamenin."]]);
  });

  test("ayni_degisiklige_iki_ayri_metin_varsa_hicbiri_verilmez", async () => {
    await dosyaYaz([kayit({ metin: "Bir." }), kayit({ metin: "İki." })]);
    expect(metinler((await cagir({ mevzuat_no: "4857", madde: "3" })).s)).toEqual([]);
  });

  test.each<[string, string]>([
    ["JSON değil", "{bozuk"],
    ["sürüm ayrı", JSON.stringify({ surum: 2, kanun: "4857", kayitlar: [] })],
    ["başka kanunun dosyası", JSON.stringify({ surum: 1, kanun: "5271", kayitlar: [] })],
    ["yalnız görünmez karakterli metin", JSON.stringify({ surum: 1, kanun: "4857", kayitlar: [kayit({ metin: "\u202e\u202c" })] })],
    ["derleme günü gün değil", JSON.stringify({ surum: 1, kanun: "4857", kayitlar: [kayit({ derleme: "2007 yılı" })] })],
    ["kayıt eksik alanlı", JSON.stringify({ surum: 1, kanun: "4857", kayitlar: [{ madde: "3" }] })],
    ["4 MB'tan büyük", JSON.stringify({ surum: 1, kanun: "4857", kayitlar: [kayit({ metin: "a".repeat(4 * 1024 * 1024) })] })],
  ])("bozuk_dosya_okuma_hatasidir: %s", async (_ad, govde) => {
    await env.HAM.put(ANAHTAR, govde);
    const { s, notlar, zarf } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(metinler(s)).toEqual([]);
    expect(notlar).toContain("önceki madde metinlerine bakılamadı");
  });

  test("okuma_hatasi_yaniti_dusurmez", async () => {
    const h = hamli(() => Promise.reject(new Error("r2")));
    const { s, notlar, zarf } = await cagir({ mevzuat_no: "4857", madde: "3" }, h.ctx);
    expect(zarf.durum).toBe("sonuc_var");
    expect(s.kayitlar.length).toBeGreaterThan(0);
    expect(notlar).toContain("önceki madde metinlerine bakılamadı");
  });

  test("dosya_yoksa_ve_ham_yoksa_bugunku_davranis", async () => {
    const yok = await cagir({ mevzuat_no: "4857", madde: "3" });
    const h = hamli(() => Promise.resolve(null));
    expect((await cagir({ mevzuat_no: "4857", madde: "3" }, h.ctx)).notlar).toBe(yok.notlar);
    expect(okunanlar(h.izleyici)).toContain(ANAHTAR);
    await dosyaYaz([kayit()]);
    const hamsiz = await cagir({ mevzuat_no: "4857", madde: "3" }, { ...ctx, env: { ...env, HAM: undefined } } as unknown as FederasyonBaglami);
    for (const y of [yok, hamsiz]) {
      expect(metinler(y.s)).toEqual([]);
      expect(y.notlar).not.toContain("madde metin");
    }
  });

  test("madde_sorulmadiysa_ve_uygun_degisiklik_yoksa_okunmaz", async () => {
    await dosyaYaz([kayit()]);
    const h = hamli((a) => env.HAM.get(a));
    await cagir({ mevzuat_no: "4857" }, h.ctx);
    await cagir({ mevzuat_no: "4857", madde: "2" }, h.ctx); // yalnız «ek»
    await cagir({ mevzuat_no: "4857", madde: "1" }, h.ctx); // notsuz
    expect(okunanlar(h.izleyici)).toEqual([]);
  });

  test("guncel_seri_olmayan_kanunda_okunmaz", async () => {
    await yazBelge(ab, kanun("765", { tertip: "3", kaynak: "bedesten", kimlik: "bedesten_mevzuat:765" }), "Madde 3 – (Değişik: 15/5/2008-5763/1 md.) Metin.", { vektorle: false });
    await env.HAM.put("onceki-metin/v1/765.json", JSON.stringify({ surum: 1, kanun: "765", kayitlar: [kayit()] }));
    const h = hamli((a) => env.HAM.get(a));
    const { s } = await cagir({ mevzuat_no: "765", madde: "3" }, h.ctx);
    expect(s.tr_uri).toBeNull();
    expect(okunanlar(h.izleyici)).toEqual([]);
  });

  test("sigmayan_uzun_metin_kisalir_kayit_kalir", async () => {
    const uzun = "ğüşiöç ".repeat(1700); // yaklaşık 20 KB
    await dosyaYaz([kayit({ metin: uzun })]);
    const { s, notlar, bayt } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    expect(s.devam_imleci).toBeNull();
    expect(s.kayitlar[0]!.degisiklikler.length).toBe(2);
    const [[, metin]] = metinler(s) as [[string, string]];
    expect(metin.endsWith("…")).toBe(true);
    expect(uzun.startsWith(metin.slice(0, -1))).toBe(true);
    expect(metin.length).toBeGreaterThan(5_000);
    expect(notlar).toContain("onceki_madde_metni kısaltıldı");
    expect(notlar).not.toContain("tanesi verildi");
  });

  test("imlecli_sonraki_sayfada_da_yazilir", async () => {
    const notlu = Array.from({ length: 150 }, (_, i) => `(Değişik fıkra: ${(i % 28) + 1}/${(i % 12) + 1}/${1990 + (i % 30)}-${4000 + i}/1 md.) Fıkra ${i}.`);
    await yazBelge(ab, kanun("4857"), `Madde 7 – Yedinci.\n${notlu.join("\n")}\nMadde 8 – Bu Kanunu Cumhurbaşkanı yürütür.`, { vektorle: false });
    // i = 29: 2019 yılının kaydı; eski_once sırasında sonlardadır, ilk sayfaya sığmaz.
    await dosyaYaz([kayit({ madde: "7", degistiren_no: "4029", kabul: "2019-06-02", metin: "Yedinci maddenin uydurma eski metni." })]);
    const girdi = { mevzuat_no: "4857", madde: "7", sira: "eski_once" };
    let y = await cagir(girdi);
    const ilkSayfa = metinler(y.s);
    const hepsi = [...ilkSayfa];
    let sayfa = 1;
    while (y.s.devam_imleci !== null && sayfa < 20) {
      y = await cagir({ ...girdi, devam_imleci: y.s.devam_imleci });
      expect(y.bayt).toBeLessThanOrEqual(24 * 1024);
      hepsi.push(...metinler(y.s));
      sayfa++;
    }
    expect(sayfa).toBeGreaterThan(1);
    expect(ilkSayfa).toEqual([]);
    expect(hepsi).toEqual([["4029", "Yedinci maddenin uydurma eski metni."]]);
  });
});
