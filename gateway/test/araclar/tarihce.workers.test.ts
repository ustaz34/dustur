// `mevzuat_tarihce` uçtan uca: yerel D1 ve R2 (miniflare), gerçek göç ve yazma hattı. Kanun metinleri sentetiktir, notların yazımı kaynağınkidir.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatTarihce } from "../../src/araclar/tarihce";
import type { FederasyonBaglami } from "../../src/federasyon";
import { hamYaz } from "../../src/ham-depo";
import { manifestler } from "../../src/manifestler";
import type { TarihceSonucu } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { DB, eskiSeriKanunYaz, kanun, sahteBaglam, sha256Hex, temizle, yazBelge } from "../arsiv/sicak-ortak";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const ab = sahteBaglam();
const ctx: FederasyonBaglami = { env, manifestler, arsiv: ab } as unknown as FederasyonBaglami;
const cagir = async (girdi: Record<string, unknown>, baglam = ctx) => {
  const yanit = await mevzuatTarihce(girdi, baglam);
  const metin = (yanit.content[0] as { text: string }).text;
  if (yanit.isError) return { hata: metin, zarf: null as unknown as Zarf, s: null as unknown as TarihceSonucu, bayt: 0 };
  const zarf = Zarf.parse(JSON.parse(metin));
  return { hata: null, zarf, s: zarf.sonuclar[0] as TarihceSonucu, bayt: new TextEncoder().encode(metin).length };
};
const oz = (s: TarihceSonucu) => s.kayitlar.map((k) => [k.tarih, k.degistiren.no, k.degisiklikler.map((d) => `${d.madde}:${d.tur}`).join(" ")]);

const IS_KANUNU = [
  "Madde 2 – İşveren tanımı.\n(Ek fıkra: 1/7/2006-5538/18 md.) Birinci ek.",
  "Madde 3 – (Değişik: 15/5/2008-5763/1 md.)\nBildirim altı ay içinde yapılır.[1]",
  "Madde 20 – (1) Fesih.\n(2) (İptal: Anayasa Mahkemesinin 19/10/2005 tarihli ve E.: 2003/66, K.: 2005/72 sayılı Kararı ile.)",
  "Madde 122 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
].join("\n");
const DIPNOTLAR = "[1] 10/9/2014 tarihli ve 6552 sayılı Kanunun 5 inci maddesiyle, bu maddede yer alan “üç ay” ibaresi “altı ay” şeklinde değiştirilmiştir.";
const tohum = (ek: Record<string, string>) => ({ kaynak: "tohum", kaynak_kolu: "arsiv_tohum" as const, vektorle: false, kaynak_veri: JSON.stringify({ veri_seti: "ornek", goruntu_tarihi: "2026-12-15", ...ek }) });

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  await temizle();
  const { objects } = await env.HAM.list();
  if (objects.length > 0) await env.HAM.delete(objects.map((o) => o.key));
});

describe("mevzuat_tarihce", () => {
  test("butun_kanun_yeniden_eskiye_ad_ve_adresle", async () => {
    await yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU" }), IS_KANUNU, tohum({ dipnotlar: DIPNOTLAR, degisiklik_tablosu: "5763\n3\n26/5/2008\n6552\n3\n11/9/2014" }));
    await yazBelge(ab, kanun("5763", { ad: "İŞ KANUNU VE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN" }), "Madde 1 – Metin.", { vektorle: false });
    const { s, zarf } = await cagir({ mevzuat_no: "İş Kanunu" });
    expect(oz(s)).toEqual([
      ["2014-09-10", "6552", "3:degisik"],
      ["2008-05-15", "5763", "3:degisik"],
      ["2006-07-01", "5538", "2:ek"],
      ["2005-10-19", "E. 2003/66, K. 2005/72", "20:iptal"],
    ]);
    expect(s).toMatchObject({
      mevzuat_no: "4857",
      ad: "İŞ KANUNU",
      tr_uri: "tr://kanun/4857",
      madde: null,
      metin_gunu: "2026-12-15",
      sayim: { toplam: 4, ilk: "2005-10-19", son: "2014-09-10", suzulen: 4 },
      eksikler: { okunamayan_not: 0, tanimsiz_dipnot: 0, yalniz_cizelgede: 0, cizelge: "okundu" },
      devam_imleci: null,
    });
    expect(s.kayitlar.map((k) => k.degistiren)).toEqual([
      { tur: "kanun", no: "6552", ad: null, tr_uri: "tr://kanun/6552" },
      { tur: "kanun", no: "5763", ad: "İŞ KANUNU VE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASI HAKKINDA KANUN", tr_uri: "tr://kanun/5763" },
      { tur: "kanun", no: "5538", ad: null, tr_uri: "tr://kanun/5538" },
      { tur: "aym", no: "E. 2003/66, K. 2005/72", ad: null, tr_uri: "tr://aym/norm/2003-66" },
    ]);
    expect(s.kayitlar.map((k) => k.yururluk.map((y) => y.gun))).toEqual([["2014-09-11"], ["2008-05-26"], [], []]);
    expect(s.kayitlar[0]!.degisiklikler[0]).toEqual({ madde: "3", tur: "degisik", yer: null }); // sözler yalnız tek maddede
    expect(zarf).toMatchObject({ durum: "sonuc_var", kaynak: "arsiv", toplam: 4, agent_action_hint: "auto_proceed" });
    expect(yasakSozBul(zarf.sorgu_yorumu.notlar.join("\n"))).toEqual([]);
  });

  test("tek_maddenin_zinciri_eski_ve_yeni_sozle", async () => {
    await yazBelge(ab, kanun("4857"), IS_KANUNU, tohum({ dipnotlar: DIPNOTLAR }));
    const { s, zarf } = await cagir({ tr_uri: "tr://kanun/4857/m3", sira: "eski_once" });
    expect(s).toMatchObject({ madde: "3", tr_uri: "tr://kanun/4857/m3", sayim: { toplam: 2 }, onceki_surumler: [] });
    expect(s.kayitlar.flatMap((k) => k.degisiklikler)).toEqual([
      { madde: "3", tur: "degisik", yer: "maddenin bütünü", not_metni: "Değişik: 15/5/2008-5763/1 md.", eski_metin: null, yeni_metin: null },
      { madde: "3", tur: "degisik", yer: null, not_metni: DIPNOTLAR.slice(4), eski_metin: "üç ay", yeni_metin: "altı ay" },
    ]);
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("eski metin bu kaynakta yok");
  });

  test("tarih_suzgeci_sayimi_degistirmez", async () => {
    await yazBelge(ab, kanun("4857"), IS_KANUNU, { vektorle: false });
    const { s, zarf } = await cagir({ mevzuat_no: "4857", bas: "2006-01-01", bit: "2008-05-15" });
    expect(oz(s).map(([t]) => t)).toEqual(["2008-05-15", "2006-07-01"]);
    expect(s.sayim).toEqual({ toplam: 3, ilk: "2005-10-19", son: "2008-05-15", suzulen: 2 });
    expect(zarf.toplam).toBe(2);
    expect(s.eksikler.tanimsiz_dipnot).toBe(1); // canlı metinde tanım bloğu yok
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("metnin_gununden_sonrasi_sorulunca_bakilamadigi_soylenir", async () => {
    await yazBelge(ab, kanun("4857"), IS_KANUNU, tohum({ dipnotlar: DIPNOTLAR, degisiklik_tablosu: "5763\n3\n26/5/2008\n6552\n3\n11/9/2014" })); // metin 15 Aralık 2026 günlü
    const sor = async (aralik: Record<string, unknown>) => {
      const { zarf } = await cagir({ mevzuat_no: "4857", ...aralik });
      const notlar = zarf.sorgu_yorumu.notlar.join("\n");
      expect(yasakSozBul(notlar)).toEqual([]);
      return { toplam: zarf.toplam, ipucu: zarf.agent_action_hint, sonrasi: notlar.includes("2026-12-15 sonrasına bakılamadı"), bos: notlar.includes("verilen aralıkta değişiklik notu bulunamadı: bu, değişiklik olmadığını göstermez") };
    };
    const CEKINCE = "proceed_with_caveat";
    expect(await sor({ bas: "2026-12-16" })).toEqual({ toplam: 0, ipucu: CEKINCE, sonrasi: true, bos: true });
    expect(await sor({ bas: "2026-12-16", bit: "2026-12-20" })).toEqual({ toplam: 0, ipucu: CEKINCE, sonrasi: true, bos: true });
    expect(await sor({ bas: "2014-01-01" })).toEqual({ toplam: 1, ipucu: CEKINCE, sonrasi: true, bos: false }); // bugüne kadar demektir
    expect(await sor({ bas: "2015-01-01", bit: "2016-01-01" })).toEqual({ toplam: 0, ipucu: CEKINCE, sonrasi: false, bos: true });
    expect(await sor({ bas: "2006-01-01", bit: "2026-12-15" })).toEqual({ toplam: 3, ipucu: "auto_proceed", sonrasi: false, bos: false });
    expect(await sor({})).toEqual({ toplam: 4, ipucu: "auto_proceed", sonrasi: false, bos: false });
  });

  test("onceki_ham_surum_birebir_doner_ayni_metin_yinelenmez", async () => {
    const html = (soz: string, dipnot = "") => `<html><body><p>Madde 1 – Amaç.</p><p>Madde 3 – Bildirim ${soz} içinde yapılır.${dipnot}</p><p>Madde 4 – Bu Kanunu Cumhurbaşkanı yürütür.</p></body></html>`;
    const kunye = kanun("4857", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:103054" });
    const yazHam = async (govde: string) => {
      const sha = await sha256Hex(govde);
      await hamYaz({ HAM: env.HAM }, "bedesten", "bedesten_mevzuat:103054", { kunye, mime: "text/html", metin: "x", ham_sha256: sha, ham_b64: btoa(String.fromCharCode(...new TextEncoder().encode(govde))), uyarilar: [] });
      return sha;
    };
    await yazHam(html("üç ay"));
    await yazHam(html("altı ay", "[1]"));
    await yazBelge(ab, kunye, "Madde 1 – Amaç.\nMadde 3 – Bildirim altı ay içinde yapılır.\nMadde 4 – Bu Kanunu Cumhurbaşkanı yürütür.", { vektorle: false });
    const { s } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(s.onceki_surumler).toEqual([{ okunma_gunu: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), metin: expect.stringContaining("üç ay içinde") }]);
    expect((await cagir({ mevzuat_no: "4857" })).s.onceki_surumler).toEqual([]);
  });

  test("arsivdeki_metinden_yeni_ham_onceki_surum_sayilmaz", async () => {
    const kunye = kanun("4857", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:103054" });
    const govde = "<html><body><p>Madde 1 – Amaç.</p><p>Madde 3 – Bildirim dokuz ay içinde yapılır.</p></body></html>";
    await hamYaz({ HAM: env.HAM }, "bedesten", "bedesten_mevzuat:103054", { kunye, mime: "text/html", metin: "x", ham_sha256: await sha256Hex(govde), ham_b64: btoa(String.fromCharCode(...new TextEncoder().encode(govde))), uyarilar: [] });
    await yazBelge(ab, kunye, "Madde 1 – Amaç.\nMadde 3 – Bildirim altı ay içinde yapılır.", { ...tohum({ dipnotlar: "" }), kaynak_veri: JSON.stringify({ goruntu_tarihi: "2020-01-15" }) });
    const { s, zarf } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(s).toMatchObject({ metin_gunu: "2020-01-15", onceki_surumler: [] });
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toMatch(/\d{4}-\d\d-\d\d günü okunmuş daha yeni bir metin var/);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("okunamayan_not_ve_ikinci_metin_maddede_soylenir", async () => {
    await yazBelge(ab, kanun("5510"), "Madde 1 – Amaç.\nMadde 17 – (Ek: 1/7/2006-5538/18 md.; Mülga: 31/2/2010-6000/1 md.) Metin.\nGeçici Madde 79 – Birinci metin.\nGeçici Madde 79 – (Ek:6/12/2019-7196/62 md.) İkinci metin.", { vektorle: false });
    const m17 = await cagir({ mevzuat_no: "5510", madde: "17" });
    expect(m17.s.eksikler.okunamayan_not).toBe(1);
    expect(m17.zarf.sorgu_yorumu.notlar.join("\n")).toContain("bu maddede okunamayan 1 değişiklik notu var");
    expect(m17.zarf.sorgu_yorumu.notlar.join("\n")).toContain("resmî metne bakın");
    expect(m17.zarf.agent_action_hint).toBe("proceed_with_caveat");
    const g79 = await cagir({ mevzuat_no: "5510", madde: "geçici 79" });
    expect(g79.zarf.sorgu_yorumu.notlar.join("\n")).toContain("yalnız ilk metnin notları okundu");
    expect(g79.zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect((await cagir({ mevzuat_no: "5510", madde: "1" })).zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("ilk metnin");
  });

  test("topluca_baslikli_ikinci_metin_aradaki_maddede_de_soylenir", async () => {
    // 6802'nin ek 1–5 başlığı
    await yazBelge(ab, kanun("6802"), "Madde 1 – Amaç.\nEk Madde 1 – 5 – (Mülga: 16/5/2006-5502/43 md.)\nEk Madde 1 – 5 – (Ek:6/12/2019-7196/62 md.) İkinci metin.\nEk Madde 6 – Hüküm.", { vektorle: false });
    const not = async (madde: string) => (await cagir({ mevzuat_no: "6802", madde })).zarf.sorgu_yorumu.notlar.join("\n");
    expect(await not("ek 3")).toContain("yalnız ilk metnin notları okundu: ek 1–5");
    expect(await not("ek 1")).toContain("yalnız ilk metnin notları okundu");
    expect(await not("ek 6")).not.toContain("ilk metnin");
    expect(await not("1")).not.toContain("ilk metnin");
  });

  test("dipnottaki_yururluk_sozu_yok_sayilmaz", async () => {
    const tanim = `[1] 12/6/2014 tarihli ve E.: 2013/1, K.: 2014/2 sayılı Anayasa Mahkemesi Kararı ile bu maddenin ${"uzun bir gerekçe ".repeat(10)}iptal edilmiştir. Kararın Resmî Gazete’de yayımlandığı 13/3/2015 tarihinden başlayarak altı ay sonra yürürlüğe girer.`;
    await yazBelge(ab, kanun("4857"), "Madde 1 – Amaç.\nMadde 3 – Metin.[1]", tohum({ dipnotlar: tanim }));
    const { s, zarf } = await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(s.kayitlar[0]!.yururluk).toEqual([{ gun: null, metin: "Kararın Resmî Gazete’de yayımlandığı 13/3/2015 tarihinden başlayarak altı ay sonra yürürlüğe girer", maddeler: "3" }]);
    expect(s.kayitlar[0]!.resmi_gazete).toEqual({ gun: "2015-03-13", sayi: null });
    expect(s.kayitlar[0]!.degisiklikler[0]!.not_metni).toContain("altı ay sonra yürürlüğe girer");
    const notlar = zarf.sorgu_yorumu.notlar.join("\n");
    expect(notlar).not.toContain("bu kaynakta yoktur");
    expect(notlar).toContain("dipnotta yazıyor olabilir");
    expect(notlar).toContain("yururluk.gun null");
  });

  test("yeniden_yururluk_notu_turu_aciklar", async () => {
    await yazBelge(ab, kanun("1632"), "Madde 147 – (Mülga: 11/12/1935-2862/14 md.; Yeniden Yürürlük: 29/1/1936-2908/1 md.) Metin.\nMadde 148 – (Yeniden düzenleme: 5/5/2015-6600/4 md.) Metin.", { vektorle: false });
    const { s, zarf } = await cagir({ mevzuat_no: "1632" });
    expect(oz(s)[1]).toEqual(["1936-01-29", "2908", "147:yeniden_duzenleme"]);
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("«yeniden yürürlük» ya da «ihya»");
    expect((await cagir({ mevzuat_no: "1632", madde: "148" })).zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("ihya");
  });

  test("yalniz_cizelgede_duran_iptal_tek_maddede_de_gorunur", async () => {
    // 492 m.28: metinde notu kalmamış, karar yalnız çizelgede.
    const metin = "Madde 1 – Amaç.\nMadde 28 – Harcın ödenme zamanı.\nMadde 29 – Bu Kanunu Cumhurbaşkanı yürütür.\n492 SAYILI KANUNDA DEĞİŞİKLİK YAPAN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHLERİNİ GÖSTERİR LİSTE\nAnayasa Mahkemesinin 17/10/2012 tarihli ve E: 2012/70, K: 2012/157 sayılı Kararı\n28/a\n13/2/2013 tarihinden başlayarak altı ay sonra (13/8/2013)\n6217\n28\n14/4/2011";
    await yazBelge(ab, kanun("492"), metin, { vektorle: false });
    const { s, zarf } = await cagir({ mevzuat_no: "492", madde: "28" });
    expect(s.kayitlar.map((k) => [k.tarih, k.degistiren.tur, k.degistiren.no, k.degisiklikler, k.yururluk.map((y) => [y.gun, y.maddeler])])).toEqual([
      ["2012-10-17", "aym", "E. 2012/70, K. 2012/157", [], [["2013-08-13", "28/a"]]],
      [null, "kanun", "6217", [], [["2011-04-14", "28"]]],
    ]);
    expect(s.eksikler.yalniz_cizelgede).toBe(2);
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("2 kayıt bu madde için yalnız kanunun sonundaki yürürlük çizelgesinde var");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect((await cagir({ mevzuat_no: "492", madde: "1" })).s.kayitlar).toEqual([]);
  });

  test("cizelgenin_andigi_madde_notu_olmasa_da_soylenir", async () => {
    // 492: 2588'in notu m.1'de, çizelge satırı «1, 5».
    const cizelge = "492 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE\n2588\n1, 5\n1/3/1982\n5763\n7\n26/5/2008";
    await yazBelge(ab, kanun("492"), `Madde 1 – (Değişik: 21/1/1982-2588/1 md.) Konu.\nMadde 5 – Mükellef.\nMadde 7 – (Değişik: 15/5/2008-5763/3 md.) Oran.\nMadde 9 – Yürürlük.\n${cizelge}`, { vektorle: false });
    const m5 = await cagir({ mevzuat_no: "492", madde: "5" });
    expect(m5.s.kayitlar).toMatchObject([{ tarih: "1982-01-21", tarih_turu: "kabul", degistiren: { no: "2588" }, degisiklikler: [], yururluk: [{ gun: "1982-03-01", maddeler: "1, 5" }] }]);
    expect(m5.s.eksikler.yalniz_cizelgede).toBe(1);
    const notlar = m5.zarf.sorgu_yorumu.notlar.join("\n");
    expect(notlar).not.toContain("değişiklik notu bulunamadı");
    expect(notlar).toContain("1 kayıt bu madde için yalnız kanunun sonundaki yürürlük çizelgesinde var");
    expect(m5.zarf.agent_action_hint).toBe("proceed_with_caveat");
    const m1 = await cagir({ mevzuat_no: "492", madde: "1" });
    expect([m1.s.kayitlar.length, m1.s.eksikler.yalniz_cizelgede]).toEqual([1, 0]);
    expect((await cagir({ mevzuat_no: "492", madde: "9" })).s.kayitlar).toEqual([]);
    expect((await cagir({ mevzuat_no: "492" })).s.eksikler.yalniz_cizelgede).toBe(0);
  });

  test("canli_metnin_eski_duzen_cizelgesi_uydurma_kayit_vermez_gunsuzler_sondadir", async () => {
    const metin = [
      "Madde 3 – (Değişik: 15/5/2008-5763/1 md.) Bildirim.",
      "Madde 108 – (Değişik: 1/7/2006-5538/18 md.) İdari para cezası.",
      "Madde 122 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
      "4857 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE",
      "Sıra No | Yürürlüğe Giriş Tarihi | Anayasa Mahkemesi Kararının Numarası | 4857 Sayılı Kanunun Değiştirilen Maddeleri",
      "1. | 4884 | 17/6/2003 | 17/6/2003 | 3",
      "2. | 5378 | 7/7/2005 | 7/7/2005 | 108",
      "3. | 5763 | 26/5/2008 | 26/5/2008 | 3",
    ].join("\n");
    await yazBelge(ab, kanun("4857"), metin, { vektorle: false });
    const gorunum = (s: TarihceSonucu) => s.kayitlar.map((k) => [k.tarih, k.degistiren.no, k.yururluk]);
    const satir = (gun: string, yazilan: string, maddeler: string) => [{ gun, metin: yazilan, maddeler }];
    const { s } = await cagir({ mevzuat_no: "4857" });
    expect(gorunum(s)).toEqual([
      ["2008-05-15", "5763", satir("2008-05-26", "26/5/2008", "3")],
      ["2006-07-01", "5538", []],
      [null, "5378", satir("2005-07-07", "7/7/2005", "108")],
      [null, "4884", satir("2003-06-17", "17/6/2003", "3")],
    ]);
    expect(s.eksikler).toMatchObject({ yalniz_cizelgede: 2, okunamayan_not: 0, cizelge: "okundu" });
    expect((await cagir({ mevzuat_no: "4857", sira: "eski_once" })).s.kayitlar.map((k) => k.degistiren.no)).toEqual(["5538", "5763", "4884", "5378"]);
  });

  test("1940_ta_degistiren_kanuna_bugunku_adresi_verilmez", async () => {
    await yazBelge(ab, kanun("2004"), "Madde 4 – (Değişik: 3/7/1940-3890/1 md.) Metin.\nMadde 5 – Bu Kanunu Cumhurbaşkanı yürütür.", { vektorle: false });
    await yazBelge(ab, kanun("3890", { ad: "BUGÜNKÜ 3890" }), "Madde 1 – Metin.", { vektorle: false });
    const { s } = await cagir({ mevzuat_no: "2004" });
    expect(s.kayitlar[0]!.degistiren).toEqual({ tur: "kanun", no: "3890", ad: null, tr_uri: null });
  });

  test("uzun_gecmis_24_kb_i_asmaz_imlecle_eksiksiz_surer", async () => {
    const maddeler = Array.from({ length: 600 }, (_, i) => `Madde ${i + 1} – (Değişik: ${(i % 28) + 1}/${(i % 12) + 1}/${1990 + (i % 30)}-${4000 + i}/1 md.) Metin.\n(Ek fıkra: 5/5/2020-7000/${i + 1} md.) Ek.`);
    await yazBelge(ab, kanun("4857"), [...maddeler, "Madde 901 – Bu Kanunu Cumhurbaşkanı yürütür."].join("\n"), { vektorle: false });
    const gorulen: string[] = [];
    let imlec: string | null = null;
    let sayfa = 0;
    do {
      const y = await cagir({ mevzuat_no: "4857", ...(imlec === null ? {} : { devam_imleci: imlec }) });
      expect(y.hata).toBeNull();
      expect(y.bayt).toBeLessThanOrEqual(24 * 1024);
      const buyuk = y.s.kayitlar.find((k) => k.degistiren.no === "7000"); // 600 maddeye dokunuyor, tek başına sığmaz: kısaltıldığı söylenir
      if (buyuk !== undefined) expect([buyuk.degisiklikler.length, y.zarf.sorgu_yorumu.notlar.join()]).toEqual([300, expect.stringContaining("600 değişikliğinden ilk 300 tanesi verildi")]);
      gorulen.push(...y.s.kayitlar.map((k) => k.degistiren.no!));
      imlec = y.s.devam_imleci;
      sayfa++;
    } while (imlec !== null && sayfa < 40);
    expect(gorulen).toHaveLength(601);
    expect(new Set(gorulen).size).toBe(601);
    const ilk = await cagir({ mevzuat_no: "4857" });
    expect((await cagir({ mevzuat_no: "4857", sira: "eski_once", devam_imleci: ilk.s.devam_imleci! })).hata).toContain("bu sorguya ait değil");
  });

  test("cok_maddede_yururluk_sozu_olan_karar_24_kb_a_sigar", async () => {
    const maddeler = Array.from({ length: 200 }, (_, i) => `Madde ${i + 1} – (İptal: Anayasa Mahkemesinin 7/12/2023 tarihli ve E.: 2018/117, K.: 2023/212 sayılı Kararı ile. İptal hükmü, Kararın Resmî Gazete’de yayımlandığı 4/6/2024 tarihinden başlayarak oniki ay sonra (4/6/2025) yürürlüğe girer.)`);
    await yazBelge(ab, kanun("4857"), [...maddeler, "Madde 901 – Bu Kanunu Cumhurbaşkanı yürütür."].join("\n"), { vektorle: false });
    const { s, zarf, bayt } = await cagir({ mevzuat_no: "4857" });
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    const [k] = s.kayitlar;
    expect(k!.yururluk.length).toBeGreaterThan(20);
    expect(k!.yururluk[0]).toMatchObject({ gun: "2025-06-04", maddeler: "1" });
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain(`200 değişikliğinden ilk ${k!.degisiklikler.length}, 200 yürürlük satırından ilk ${k!.yururluk.length} tanesi verildi`);
  });

  test("itibariyla_gununun_duzenlemesi_yazilmamissa_okunamadi_denir", async () => {
    await yazBelge(ab, kanun("3332"), "Madde 5 – (Mülga: 31/12/1989 tarih itibarı ile)\nMadde 6 – Yürütme.", { vektorle: false });
    const { s, zarf } = await cagir({ mevzuat_no: "3332" });
    expect(s.kayitlar).toMatchObject([{ tarih: "1989-12-31", tarih_turu: null }]);
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("değiştiren düzenleme de burada okunamadı");
  });

  test("arsivde_olmayan_kanun_degismemis_sayilmaz", async () => {
    const { zarf } = await cagir({ mevzuat_no: "4857" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], toplam: null });
    expect(zarf.sorgu_yorumu.notlar.join()).toContain("değişmediğini göstermez");
  });

  test("bulunmayan_madde_ve_notsuz_kanun", async () => {
    await yazBelge(ab, kanun("4857"), "Madde 1 – Metin.\nMadde 2 – Bu Kanunu Cumhurbaşkanı yürütür.", { vektorle: false });
    expect((await cagir({ mevzuat_no: "4857", madde: "77" })).zarf).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" });
    const { s, zarf } = await cagir({ mevzuat_no: "4857" });
    expect(s.sayim).toEqual({ toplam: 0, ilk: null, son: null, suzulen: 0 });
    expect(zarf.sorgu_yorumu.notlar.join()).toContain("hiç değişmediğini göstermez");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test.each<[string, Record<string, unknown>, string]>([
    ["kanun yok", {}, "mevzuat_no ya da tr_uri verilmeli"],
    ["yönetmelik", { tr_uri: "tr://yonetmelik/20237" }, "yalnız kanunlar (tr://kanun"],
    ["ters aralık", { mevzuat_no: "4857", bas: "2020-01-01", bit: "2019-01-01" }, "bas, bit'ten sonra olamaz"],
    ["çelişen madde", { tr_uri: "tr://kanun/4857/m3", madde: "4" }, "madde ile tr_uri çelişiyor"],
  ])("girdi hatası: %s", async (_ad, girdi, ileti) => {
    expect((await cagir(girdi)).hata).toContain(ileti);
  });

  test("koruma_oncesi_yazilmis_eski_seri_kanun_sunulmaz", async () => {
    await eskiSeriKanunYaz(ab, "4857", "3", IS_KANUNU, { vektorle: false });
    expect((await cagir({ mevzuat_no: "4857" })).zarf.durum).toBe("kaynak_erisilemedi");
  });

  test("d1_e_ve_r2_ye_yazmaz", async () => {
    await yazBelge(ab, kanun("4857"), IS_KANUNU, { vektorle: false });
    const kota = async () => JSON.stringify((await DB.prepare("SELECT * FROM kota ORDER BY kalem").all()).results);
    const once = await kota();
    await cagir({ mevzuat_no: "4857" });
    await cagir({ mevzuat_no: "4857", madde: "3" });
    expect(await kota()).toBe(once);
    expect((await env.HAM.list()).objects).toEqual([]);
  });
});
