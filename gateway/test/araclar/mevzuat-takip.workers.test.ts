// `mevzuat_takip` uçtan uca: yerel KV ve D1 (miniflare), gerçek yazma hattı. Kanun metinleri sentetiktir, notların yazımı kaynağınkidir.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatTakip } from "../../src/araclar/mevzuat-takip";
import { TAKIP_AZAMI, TAKIP_OKUMA_AZAMI } from "../../src/araclar/mevzuat-takip-govde";
import { TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_GUN_ADI } from "../../src/arsiv/takip";
import type { FederasyonBaglami } from "../../src/federasyon";
import { manifestler } from "../../src/manifestler";
import type { TakipSonucu } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { baglamEnv, DB, hataliDb, kanun, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";
import { yasakSozBul } from "../yardimci/yasak-sozler";

const ab = sahteBaglam();
let bugun = "2026-12-26";
const saat = { simdi: () => Date.parse(`${bugun}T09:00:00Z`), bekle: async () => undefined };
const ctx = { env, manifestler, arsiv: ab, saat } as unknown as FederasyonBaglami;
const cagir = async (girdi: Record<string, unknown>, baglam = ctx) => {
  const yanit = await mevzuatTakip(girdi, baglam);
  const metin = (yanit.content[0] as { text: string }).text;
  if (yanit.isError) return { hata: metin, zarf: null as unknown as Zarf, s: null as unknown as TakipSonucu, bayt: 0, notlar: "" };
  const zarf = Zarf.parse(JSON.parse(metin));
  return { hata: null, zarf, s: zarf.sonuclar[0] as TakipSonucu, bayt: new TextEncoder().encode(metin).length, notlar: zarf.sorgu_yorumu.notlar.join("\n") };
};
const durumYaz = (ad: string, deger: unknown) =>
  DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(ad, JSON.stringify(deger), "2026-12-26T00:00:00Z").run();

const ESKI = ["Madde 18 – (Değişik: 15/5/2008-5763/1 md.)\nFesih sebebi.", "Madde 41 – Fazla çalışma.", "Madde 122 – Yürütme."].join("\n");
const YENI = ["Madde 18 – (Değişik: 15/5/2008-5763/1 md.)\nFesih sebebi.\n(Ek fıkra: 18/12/2026-7600/3 md.) Yeni fıkra.", "Madde 41 – (Değişik: 18/12/2026-7600/4 md.)\nFazla çalışma ücreti.", "Madde 122 – Yürütme."].join("\n");
const isKanunu = (metin: string) => yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU" }), metin, { vektorle: false });
const oz = (s: TakipSonucu) => s.degisenler.map((d) => [d.mevzuat_no, d.madde, d.toplam, d.kayitlar.map((k) => `${k.tarih} ${k.degistiren.no} ${k.degisiklikler.map((x) => `${x.madde}:${x.tur}`).join(" ")}`)]);

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  bugun = "2026-12-26";
  await temizle();
  await DB.prepare("DELETE FROM is_durumu").run();
  const { keys } = await env.KUNYE_KV.list();
  await Promise.all(keys.map((k) => env.KUNYE_KV.delete(k.name)));
  await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-25" });
});

describe("mevzuat_takip", () => {
  test("ekle_listele_cikar", async () => {
    await isKanunu(ESKI);
    const e = await cagir({ islem: "ekle", mevzuat_no: "İş Kanunu", madde: "18" });
    expect(e.s).toMatchObject({ islem: "ekle", toplam: 1, bakilan_son_gun: "2026-12-25", takipler: [{ mevzuat_no: "4857", madde: "18", ad: "İŞ KANUNU", tr_uri: "tr://kanun/4857/m18", eklenme: "2026-12-26", son_bakis: "2026-12-26" }] });
    await cagir({ islem: "ekle", tr_uri: "tr://kanun/4857" });
    const l = await cagir({ islem: "listele" });
    expect(l.s.takipler.map((t) => [t.mevzuat_no, t.madde])).toEqual([["4857", null], ["4857", "18"]]);
    expect(l.s.takipler[0]!.metin_gunu).not.toBeNull();
    expect((await cagir({ islem: "cikar", mevzuat_no: "4857", madde: "18" })).s.toplam).toBe(1);
    expect((await cagir({ islem: "listele" })).s.takipler.map((t) => t.madde)).toEqual([null]);
    expect(yasakSozBul([e.notlar, l.notlar].join("\n"))).toEqual([]);
  });

  test("yeniden_ekleme_son_bakisi_sifirlamaz", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await isKanunu(YENI);
    bugun = "2027-01-05";
    const e = await cagir({ islem: "ekle", mevzuat_no: "4857" });
    expect(e.s.takipler[0]).toMatchObject({ eklenme: "2026-12-26", son_bakis: "2026-12-26" });
    expect(e.notlar).toContain("zaten takipte");
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toHaveLength(1);
  });

  test("degisenler_yalniz_yeni_notlari_verir_okundu_ilerletir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "122" });
    const once = await cagir({ islem: "degisenler" });
    expect(once.s).toMatchObject({ toplam: 3, degisenler: [], bakilamayan: [], bakilan_son_gun: "2026-12-25" });
    expect(once.zarf).toMatchObject({ durum: "sonuc_var", toplam: 0, agent_action_hint: "auto_proceed" });
    expect(once.notlar).toContain("2026-12-25 gününe kadar bakıldı");
    expect(once.notlar).toContain("değişiklik olmadığını göstermez");

    await isKanunu(YENI);
    const beklenen = [
      ["4857", null, 1, ["2026-12-18 7600 18:ek 41:degisik"]],
      ["4857", "18", 1, ["2026-12-18 7600 18:ek"]],
    ];
    const ilk = await cagir({ islem: "degisenler" });
    expect(oz(ilk.s)).toEqual(beklenen);
    expect(ilk.s.degisenler[1]!.kayitlar[0]!.degisiklikler[0]!.not_metni).toContain("Ek fıkra: 18/12/2026-7600/3 md.");
    expect(ilk.notlar).toContain("okundu: true verilene kadar");
    bugun = "2026-12-27";
    expect(oz((await cagir({ islem: "degisenler", okundu: true })).s)).toEqual(beklenen);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]);
    expect((await cagir({ islem: "listele" })).s.takipler.map((t) => [t.eklenme, t.son_bakis])).toEqual(Array(3).fill(["2026-12-26", "2026-12-27"])); // m. 122 değişmedi ama bakıldı
    expect(yasakSozBul([once.notlar, ilk.notlar].join("\n"))).toEqual([]);
  });

  test("tek_kanun_sorulursa_yalniz_o_ilerler", async () => {
    await isKanunu(ESKI);
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), "Madde 1 – Metin.", { vektorle: false });
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "6098" });
    await isKanunu(YENI);
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), "Madde 1 – (Değişik: 18/12/2026-7600/9 md.) Metin iki.", { vektorle: false });
    expect(oz((await cagir({ islem: "degisenler", mevzuat_no: "TBK", okundu: true })).s).map((x) => x[0])).toEqual(["6098"]);
    expect(oz((await cagir({ islem: "degisenler" })).s).map((x) => x[0])).toEqual(["4857"]);
  });

  test("metin_degisip_not_yoksa_soylenir_yalniz_yazim_degistiyse_soylenmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "41" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await isKanunu(ESKI.replace("Fazla çalışma.", "Fazla çalışma ücreti ödenir.").replace("Fesih sebebi.", "Fesih  sebebi ."));
    const { s, notlar, zarf } = await cagir({ islem: "degisenler" });
    expect(s.degisenler).toMatchObject([{ madde: "41", toplam: 0, kayitlar: [], notsuz_degisim: true }]);
    expect(notlar).toContain("notsuz_degisim true");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("eski_gunlu_not_gizlenmez_ama_yeni_denmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await isKanunu(ESKI.replace("Fazla çalışma.", "Fazla çalışma. (Ek cümle: 1/7/2006-5538/18 md.) Ek cümle."));
    const { s, notlar } = await cagir({ islem: "degisenler" });
    expect(oz(s)).toEqual([["4857", null, 1, ["2006-07-01 5538 41:ek"]]]);
    expect(notlar).toContain("90 günden eski");
  });

  test("bekleyen_gazete_kalemi_ve_belirsiz_torba_kanun", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const aday = (id: string, hedefler: unknown[], tekrar: unknown[] = []) => ({ id, gun: "2026-12-24", grup: "kanun", durum: "bekliyor", turler: [], hedefler, tekrar, bulundu: false, bul: 0 });
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [
        aday("rg:20261224-1", [{ t: "no", no: "4857" }]),
        aday("rg:20261224-2", [{ t: "no", no: "4857", g: "khk" }]),
        aday("rg:20261224-3", [{ t: "ad", ad: "İş Kanunu", r: "temel", no: "4857" }]),
        aday("rg:20261224-4", [{ t: "ad", ad: "Başka Kanun", no: "4857" }]),
        aday("rg:20261224-5", [], [{ t: "no", no: "6098" }]),
        aday("rg:20261224-6", [{ t: "metin", kalem: {} }]),
        "bozuk",
      ],
    });
    const { s, notlar, zarf } = await cagir({ islem: "degisenler" });
    expect(s.bekleyenler).toEqual(["rg:20261224-1", "rg:20261224-3"].map((rg_kimlik) => ({ mevzuat_no: "4857", rg_gunu: "2026-12-24", rg_kimlik })));
    expect(notlar).toContain("1 Resmî Gazete kaleminin hangi kanunları değiştirdiği daha okunmadı");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("cok_bekleyen_ve_cok_takip_24_kb_i_asmaz", async () => {
    await yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU" }), Array.from({ length: 60 }, (_, i) => `Madde ${i + 1} – Hüküm.`).join("\n"), { vektorle: false });
    for (let i = 1; i <= 60; i++) await cagir({ islem: "ekle", mevzuat_no: "4857", madde: String(i) });
    await yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU" }), Array.from({ length: 60 }, (_, i) => `Madde ${i + 1} – (Değişik: 18/12/2026-7600/${i + 1} md.) ${"Hüküm iki. ".repeat(20)}`).join("\n"), { vektorle: false });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: Array.from({ length: 300 }, (_, i) => ({ id: `rg:20261224-${i}`, gun: "2026-12-24", hedefler: [{ t: "no", no: "4857" }], tekrar: [] })) });
    const { s, bayt, notlar } = await cagir({ islem: "degisenler" });
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    expect(s.bekleyenler).toHaveLength(40);
    expect(notlar).toContain("300 bekleyenin son 40 tanesi");
    expect(s.degisenler.length + s.bakilamayan.length).toBe(60);
    expect(s.degisenler.length).toBeGreaterThan(20);
  });

  test("gece_takibi_geride_ya_da_hic_kosmamissa_soylenir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2026-12-15" });
    const geride = await cagir({ islem: "degisenler" });
    expect(geride.notlar).toContain("2026-12-15 gününe kadar bakıldı");
    expect(geride.notlar).toContain("11 gün geride");
    expect(geride.zarf.agent_action_hint).toBe("proceed_with_caveat");
    await DB.prepare("DELETE FROM is_durumu").run();
    const hic = await cagir({ islem: "degisenler" });
    expect(hic.s.bakilan_son_gun).toBeNull();
    expect(hic.notlar).toContain("bir şey göstermez");
  });

  test("atlanan_gun_ve_birakilan_kalemler_soylenir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const bos = { sayac: {}, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [], mukerrer_yok: [] };
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, gunler_yok: ["2026-12-19"], mukerrer_yok: [{ gun: "2026-12-20", sayi: 1 }], atlanan: ["rg:20261218-4"], bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }], kesilen: ["rg:20261216-9"] });
    const { zarf, notlar } = await cagir({ islem: "degisenler" });
    expect(notlar).toContain("şu günlerin Resmî Gazetesi okunamadı: 2026-12-19, 2026-12-20 (mükerrer)");
    expect(notlar).toContain("3 Resmî Gazete kalemi işlenemeden bırakıldı");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    // Son bakıştan çok önceki boşluk bugünkü yanıtı ilgilendirmez.
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, gunler_yok: ["2026-09-01"], atlanan: ["rg:20260901-4"] });
    const eski = await cagir({ islem: "degisenler" });
    expect(eski.notlar).not.toContain("okunamadı");
    expect(eski.zarf.agent_action_hint).toBe("auto_proceed");
  });

  test("cikar_liste_geciktiginde_de_siler", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const gecikmis = new Proxy(env.KUNYE_KV, { get: (h, ad) => (ad === "list" ? async () => ({ keys: [], list_complete: true, cacheStatus: null }) : (Reflect.get(h, ad) as (...a: unknown[]) => unknown).bind(h)) });
    const { zarf } = await cagir({ islem: "cikar", mevzuat_no: "4857" }, { ...ctx, env: Object.create(env, { KUNYE_KV: { value: gecikmis } }) as typeof env } as FederasyonBaglami);
    expect(zarf.durum).toBe("sonuc_var");
    expect((await env.KUNYE_KV.list()).keys).toEqual([]);
  });

  test("okundu_surerken_cikarilan_takip_geri_yazilmaz", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await isKanunu(YENI);
    const araya = Object.create(DB, {
      prepare: { value: (sql: string) => { const d = DB.prepare(sql); return sql.includes("FROM parca") ? new Proxy(d, { get: (h, ad) => (ad === "bind" ? (...a: unknown[]) => { const b = h.bind(...a); return { all: async () => { await env.KUNYE_KV.delete("takip:v1:sahip:4857/18"); return b.all(); } }; } : Reflect.get(h, ad)) }) : d; } },
    }) as D1Database;
    const { s } = await cagir({ islem: "degisenler", okundu: true }, { ...ctx, arsiv: { ...ab, env: baglamEnv(araya) } } as unknown as FederasyonBaglami);
    expect(s.degisenler).toHaveLength(2);
    expect((await env.KUNYE_KV.list()).keys.map((k) => k.name)).toEqual(["takip:v1:sahip:4857/"]);
  });

  test("okuma_siniri_kalanlar_bakilamayanda_ve_okundu_onlari_ilerletmez", async () => {
    const nolar = Array.from({ length: TAKIP_OKUMA_AZAMI + 2 }, (_, i) => String(6001 + i));
    for (const no of nolar) {
      await yazBelge(ab, kanun(no, { ad: `KANUN ${no}` }), "Madde 1 – Metin.", { vektorle: false });
      await cagir({ islem: "ekle", mevzuat_no: no });
    }
    for (const no of nolar) await yazBelge(ab, kanun(no, { ad: `KANUN ${no}` }), "Madde 1 – (Değişik: 18/12/2026-7600/9 md.) Metin iki.", { vektorle: false });
    const ilk = await cagir({ islem: "degisenler", okundu: true });
    expect(ilk.s.degisenler).toHaveLength(TAKIP_OKUMA_AZAMI);
    expect(ilk.s.bakilamayan).toEqual(nolar.slice(TAKIP_OKUMA_AZAMI));
    const sonra = await cagir({ islem: "degisenler", okundu: true });
    expect(oz(sonra.s).map((x) => x[0])).toEqual(nolar.slice(TAKIP_OKUMA_AZAMI));
    expect(sonra.s.bakilamayan).toEqual([]);
  });

  test("sigmayan_takip_sonraki_cagriya_kalir_24_kb_asilmaz", async () => {
    const metin = (n: number) => Array.from({ length: 60 }, (_, i) => `Madde ${i + 1} – ${n === 0 ? "" : `(Değişik: 18/12/2026-76${String(10 + i)}/${i + 1} md.) `}Hüküm ${n}.`).join("\n");
    for (const no of ["6001", "6002", "6003", "6004"]) {
      await yazBelge(ab, kanun(no, { ad: `KANUN ${no}` }), metin(0), { vektorle: false });
      await cagir({ islem: "ekle", mevzuat_no: no });
      await yazBelge(ab, kanun(no, { ad: `KANUN ${no}` }), metin(1), { vektorle: false });
    }
    const gorulen: string[] = [];
    for (let i = 0; i < 4 && gorulen.length < 4; i++) {
      const { s, bayt } = await cagir({ islem: "degisenler", okundu: true });
      expect(bayt).toBeLessThanOrEqual(24 * 1024);
      expect(s.degisenler.length).toBeGreaterThan(0);
      expect(s.degisenler.length + s.bakilamayan.length).toBe(4 - gorulen.length);
      for (const d of s.degisenler) expect(d.kayitlar).toHaveLength(d.toplam);
      gorulen.push(...s.degisenler.map((d) => d.mevzuat_no));
    }
    expect(gorulen.sort()).toEqual(["6001", "6002", "6003", "6004"]);
  });

  test("yuz_takip_24_kb_a_sigar_yuz_birincisi_reddedilir", async () => {
    const uzunAd = `${"ÇĞİÖŞÜ ".repeat(40)}KANUNU`;
    await yazBelge(ab, kanun("4857", { ad: uzunAd }), Array.from({ length: TAKIP_AZAMI + 1 }, (_, i) => `Geçici Madde ${i + 1} – Hüküm ${i + 1}.`).join("\n"), { vektorle: false });
    for (let i = 1; i <= TAKIP_AZAMI; i++) expect((await cagir({ islem: "ekle", mevzuat_no: "4857", madde: `geçici ${i}` })).hata).toBeNull();
    const { s, bayt } = await cagir({ islem: "listele" });
    expect(s.takipler).toHaveLength(TAKIP_AZAMI);
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    expect((await cagir({ islem: "ekle", mevzuat_no: "4857", madde: `geçici ${TAKIP_AZAMI + 1}` })).hata).toContain("en çok 100 takip");
  });

  test("arsivde_olmayan_kanun_ve_olmayan_madde_takibe_alinmaz", async () => {
    await isKanunu(ESKI);
    const yok = await cagir({ islem: "ekle", mevzuat_no: "6098" });
    expect(yok.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    const madde = await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "999" });
    expect(madde.zarf.durum).toBe("sonuc_yok");
    expect((await cagir({ islem: "listele" })).zarf.durum).toBe("sonuc_yok");
    expect((await cagir({ islem: "degisenler" })).zarf.durum).toBe("sonuc_yok");
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    expect((await cagir({ islem: "cikar", mevzuat_no: "4857" })).notlar).toContain("takipteki maddeleri: 18");
  });

  test("arsiv_okunamazsa_degismedi_denmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const { db } = hataliDb(DB, /is_durumu/);
    const bozuk = { ...ctx, arsiv: { ...ab, env: baglamEnv(db) } } as unknown as FederasyonBaglami;
    expect((await cagir({ islem: "degisenler", okundu: true }, bozuk)).zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "baglanti_kesildi", sonuclar: [] });
    const l = await cagir({ islem: "listele" }, bozuk);
    expect(l.s.takipler).toMatchObject([{ mevzuat_no: "4857", metin_gunu: null }]);
    expect(l.notlar).toContain("okunamadı");
  });

  test("bozuk_kayit_soylenir_ve_cikarilabilir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await env.KUNYE_KV.put("takip:v1:sahip:4857/18", "{}");
    const { s, notlar } = await cagir({ islem: "degisenler" });
    expect(s.bakilamayan).toEqual(["4857 m. 18"]);
    expect(notlar).toContain("takip kaydı okunamadı: 4857 m. 18");
    expect((await cagir({ islem: "cikar", mevzuat_no: "4857", madde: "18" })).s.toplam).toBe(1);
    expect((await cagir({ islem: "listele" })).notlar).not.toContain("okunamadı");
  });

  test.each([
    [{ islem: "ekle" }, "mevzuat_no ya da tr_uri verilmeli"],
    [{ islem: "cikar" }, "mevzuat_no ya da tr_uri verilmeli"],
    [{ islem: "degisenler", madde: "18" }, "madde tek başına verilemez"],
    [{ islem: "listele", okundu: true }, "okundu yalnız degisenler"],
    [{ islem: "sil" }, "islem"],
    [{ islem: "ekle", tr_uri: "tr://yonetmelik/1" }, "tr_uri"],
  ])("girdi_hatasi %j", async (girdi, beklenen) => {
    expect((await cagir(girdi)).hata).toContain(beklenen);
  });

  test("kayitta_soru_ya_da_kisi_bilgisi_yok_d1_e_yazilmaz", async () => {
    await isKanunu(ESKI);
    const say = async () => (await DB.prepare("SELECT (SELECT count(*) FROM is_durumu) + (SELECT count(*) FROM belge) AS n").first<{ n: number }>())!.n;
    const once = await say();
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await cagir({ islem: "degisenler", okundu: true });
    expect(await say()).toBe(once);
    const { keys } = await env.KUNYE_KV.list();
    expect(keys).toEqual([{ name: "takip:v1:sahip:4857/18" }]);
    expect(Object.keys((await env.KUNYE_KV.get<Record<string, unknown>>(keys[0]!.name, "json"))!).sort()).toEqual(["ad", "bakis", "eklenme", "gorulen", "guncelSeri", "kimlik", "ozet", "sha"]);
  });
});
