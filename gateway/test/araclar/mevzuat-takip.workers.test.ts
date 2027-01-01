// `mevzuat_takip` uçtan uca: yerel KV ve D1 (miniflare), gerçek yazma hattı. Kanun metinleri sentetiktir, notların yazımı kaynağınkidir.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MEVZUAT_TAKIP_TANIMI, mevzuatTakip } from "../../src/araclar/mevzuat-takip";
import { TAKIP_AZAMI, TAKIP_OKUMA_AZAMI } from "../../src/araclar/mevzuat-takip-govde";
import { degisiklikTemeli, TAKIP_BEKLEYEN_ADI, TAKIP_HATALAR_ADI, TAKIP_SON_GUN_ADI, TAKIP_SON_OZET_ADI } from "../../src/arsiv/takip";
import type { FederasyonBaglami } from "../../src/federasyon";
import { manifestler } from "../../src/manifestler";
import type { TakipSonucu } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { baglamEnv, DB, hataliDb, kanun, rgKalemiYaz, sahteBaglam, temizle, yazBelge } from "../arsiv/sicak-ortak";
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
    const aday = (id: string, hedefler: unknown[], tekrar: unknown[] = []) => ({ id, gun: "2026-12-24", grup: "kanun", durum: "bekliyor", turler: [], hedefler, tekrar, bulundu: false, bul: 0, okundu: true });
    await durumYaz(TAKIP_BEKLEYEN_ADI, {
      liste: [
        aday("rg:20261224-1", [{ t: "no", no: "4857" }]),
        aday("rg:20261224-2", [{ t: "no", no: "4857", g: "khk" }]),
        aday("rg:20261224-3", [{ t: "ad", ad: "İş Kanunu", r: "temel", no: "4857" }]),
        aday("rg:20261224-4", [{ t: "ad", ad: "Başka Kanun", no: "4857" }]),
        aday("rg:20261224-5", [], [{ t: "no", no: "6098" }]),
        { ...aday("rg:20261224-6", [{ t: "metin", kalem: {} }]), okundu: undefined },
        "bozuk",
      ],
    });
    const { s, notlar, zarf } = await cagir({ islem: "degisenler" });
    expect(s.bekleyenler).toEqual(["rg:20261224-1", "rg:20261224-3"].map((rg_kimlik) => ({ mevzuat_no: "4857", rg_gunu: "2026-12-24", rg_kimlik })));
    expect(notlar).toContain("1 Resmî Gazete kaleminin takipteki kanunları değiştirip değiştirmediği daha bilinmiyor");
    expect(notlar).toContain('resmi_gazete_ara(tarih: "2026-12-24")');
    expect(notlar).toContain("tr://rg/2026-12-24/3");
    expect(notlar).not.toContain("resmi_gazete aracı"); // öyle bir araç yok
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("adiyla_yazilan_degisiklik_takipteki_kanunla_eslesir_eslesmeyen_belirsizdir", async () => {
    await isKanunu(ESKI);
    await yazBelge(ab, kanun("7223", { ad: "ÜRÜN GÜVENLİĞİ VE TEKNİK DÜZENLEMELER KANUNU" }), "Madde 1 – Metin.", { vektorle: false });
    for (const no of ["4857", "7223"]) await cagir({ islem: "ekle", mevzuat_no: no });
    // Hedefi gece takibinin kendi kuralı kurar: başlık numara söylemediğinden `no` yoktur.
    const aday = (id: string, baslik: string, grup = "kanun") => ({ id, gun: "2026-12-24", grup, durum: "hazir", turler: [], hedefler: [{ t: "ad", ad: baslik }, { t: "ad", ad: degisiklikTemeli(baslik)!, r: "temel" }], tekrar: [], bulundu: false, bul: 0 });
    const sor = async (...liste: unknown[]) => {
      await durumYaz(TAKIP_BEKLEYEN_ADI, { liste });
      const { s, notlar, zarf } = await cagir({ islem: "degisenler" });
      return { bekleyen: s.bekleyenler.map((b) => [b.mevzuat_no, b.rg_kimlik]), belirsiz: /(\d+) Resmî Gazete kaleminin takipteki/.exec(notlar)?.[1] ?? null, ipucu: zarf.agent_action_hint };
    };
    expect(await sor(aday("rg:20261224-1", "İş Kanununda Değişiklik Yapılmasına Dair Kanun"), aday("rg:20261224M2-5", "Ürün Güvenliği ve Teknik Düzenlemeler Kanununda Değişiklik Yapılmasına Dair Kanun"))).toEqual({
      bekleyen: [["4857", "rg:20261224-1"], ["7223", "rg:20261224M2-5"]],
      belirsiz: null,
      ipucu: "proceed_with_caveat",
    });
    expect((await cagir({ islem: "degisenler" })).notlar).toContain("tr://rg/2026-12-24/M2/5");
    // Numarası bilinen başka bir kanun takiptekilerden değildir; adı tanınmayan kanun ise takipteki de olabilir.
    expect(await sor(aday("rg:20261224-1", "Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun"))).toEqual({ bekleyen: [], belirsiz: null, ipucu: "auto_proceed" });
    expect(await sor(aday("rg:20261224-1", "Örnek Kanununda Değişiklik Yapılmasına Dair Kanun"))).toEqual({ bekleyen: [], belirsiz: "1", ipucu: "proceed_with_caveat" });
    // Yönetmelik değişikliği kanun değiştirmez.
    expect(await sor(aday("rg:20261224-1", "Yıllık Ücretli İzin Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik", "yonetmelik"))).toEqual({ bekleyen: [], belirsiz: null, ipucu: "auto_proceed" });
  });

  test("metni_okunmamis_torbanin_basliginda_adi_gecen_takip_bekleyendir", async () => {
    await isKanunu(ESKI);
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), "Madde 1 – Metin.", { vektorle: false });
    for (const no of ["4857", "6098"]) await cagir({ islem: "ekle", mevzuat_no: no });
    const baslik = "7600 İş Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
    const sor = async (baslik: string) => {
      await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id: "rg:20261224-1", gun: "2026-12-24", grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "ad", ad: baslik }, { t: "metin", kalem: { baslik } }], tekrar: [], bulundu: false, bul: 0, kanun_no: "7600" }] });
      return cagir({ islem: "degisenler" });
    };
    const { s, notlar, zarf } = await sor(baslik);
    expect(s.bekleyenler).toEqual([{ mevzuat_no: "4857", rg_gunu: "2026-12-24", rg_kimlik: "rg:20261224-1" }]);
    expect(notlar).toContain("1 Resmî Gazete kaleminin takipteki kanunları değiştirip değiştirmediği daha bilinmiyor"); // 6098'i de değiştirmiş olabilir
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect((await sor("Deniz İş Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun")).s.bekleyenler).toEqual([]); // başka kanundur
  });

  test("torba_kanunda_disarida_kalan_takip_bekleyenlerde_adiyla_soylenir", async () => {
    const yaz = (metin: string, gun: string) => yazBelge(ab, kanun("4857", { ad: "İŞ KANUNU" }), metin, { vektorle: false, alinma_zamani: `${gun}T01:00:00.000Z` });
    await yaz(ESKI, "2026-12-20");
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await durumYaz(TAKIP_HATALAR_ADI, { disarida: [{ id: "rg:20261224-1", gun: "2026-12-24", nolar: ["5237", "4857"] }, { id: "rg:20261205-1", gun: "2026-12-05", nolar: ["4857"] }, { id: "rg:20261223-1", gun: "2026-12-23", nolar: ["5237"] }, "bozuk", { id: 1 }] });
    const { s, notlar, zarf } = await cagir({ islem: "degisenler" });
    const bekleyen = [{ mevzuat_no: "4857", rg_gunu: "2026-12-24", rg_kimlik: "rg:20261224-1" }];
    // 5 Aralık günlü torbadan on beş gün sonra metin yeniden okunmuş: o artık bekleyen değildir.
    expect(s.bekleyenler).toEqual(bekleyen);
    expect(notlar).toContain("4857 İŞ KANUNU");
    expect(notlar).toContain("takiptekiler öne alınır");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(yasakSozBul(notlar)).toEqual([]);
    // Ertesi gün de dört gün sonra da okunan metin değişikliği daha taşımayabilir.
    for (const gun of ["2026-12-25", "2026-12-28"]) {
      await yaz(ESKI, gun);
      expect((await cagir({ islem: "degisenler" })).s.bekleyenler).toEqual(bekleyen);
    }
    await yaz(YENI, "2027-01-08");
    const sonra = await cagir({ islem: "degisenler" });
    expect(sonra.s.bekleyenler).toEqual([]);
    expect(sonra.s.degisenler).toHaveLength(2);
    expect(sonra.notlar).not.toContain("4857 İŞ KANUNU");
  });

  test("metni_degisikligi_tasimayan_kanun_bakis_gunu_gelmese_de_bekleyenlerdedir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id: "rg:20261218-1", gun: "2026-12-18", grup: "kanun", durum: "hazir", turler: ["KANUN"], hedefler: [{ t: "no", no: "4857", yeniden: "2027-01-01" }], tekrar: [], bulundu: true, bul: 0, kanun_no: "7600" }] });
    const { s, zarf } = await cagir({ islem: "degisenler" });
    expect(s.bekleyenler).toEqual([{ mevzuat_no: "4857", rg_gunu: "2026-12-18", rg_kimlik: "rg:20261218-1" }]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("kaynagin_yenilemedigi_kanun_adiyla_soylenir_metin_degisince_duser", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const { ham_sha256: sha } = (await DB.prepare("SELECT ham_sha256 FROM belge WHERE kimlik = 'tr://kanun/4857'").first<{ ham_sha256: string }>())!;
    bugun = "2027-01-20";
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2027-01-19" });
    const kayit = { id: "rg:20261218-1", gun: "2026-12-18", no: "4857", sha };
    await durumYaz(TAKIP_HATALAR_ADI, { islenmeyen: [kayit, { ...kayit, id: "rg:20261218-2", g: "khk" }, { ...kayit, id: "rg:20261218-3", no: "5237" }, { ...kayit, id: "rg:20261001-1", gun: "2026-10-01" }, "bozuk", { id: 1 }] });
    const ilk = await cagir({ islem: "degisenler", okundu: true });
    expect(ilk.s.bekleyenler).toEqual([{ mevzuat_no: "4857", rg_gunu: "2026-12-18", rg_kimlik: "rg:20261218-1" }]);
    expect(ilk.notlar).toContain("kaynak kanunun metnini yenilemedi");
    expect(ilk.notlar).toContain("4857 İŞ KANUNU");
    expect(ilk.zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(yasakSozBul(ilk.notlar)).toEqual([]);
    expect((await cagir({ islem: "degisenler" })).s.bekleyenler).toHaveLength(1); // okundu sayılınca da kaybolmaz
    await isKanunu(YENI);
    const sonra = await cagir({ islem: "degisenler" });
    expect(sonra.s.bekleyenler).toEqual([]);
    expect(sonra.notlar).not.toContain("yenilemedi");
    expect(sonra.s.degisenler).toHaveLength(1);
  });

  test("islenip_islenmedigi_anlasilamayan_degisiklik_bekleyenlerdedir_metin_degisince_duser", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const { ham_sha256: sha } = (await DB.prepare("SELECT ham_sha256 FROM belge WHERE kimlik = 'tr://kanun/4857'").first<{ ham_sha256: string }>())!;
    bugun = "2027-01-20";
    await durumYaz(TAKIP_SON_GUN_ADI, { gun: "2027-01-19" });
    const kayit = { id: "rg:20261218-1", gun: "2026-12-18", acilis: "2027-01-17", no: "4857", sha, degistiren: "191" };
    await durumYaz(TAKIP_HATALAR_ADI, { anlasilamayan: [kayit, { ...kayit, id: "rg:20261218-2", g: "cbk" }, "bozuk"] });
    const ilk = await cagir({ islem: "degisenler" });
    expect(ilk.s.bekleyenler).toEqual([{ mevzuat_no: "4857", rg_gunu: "2026-12-18", rg_kimlik: "rg:20261218-1" }]);
    expect(ilk.notlar).toContain("değişikliğin metne işlenip işlenmediği anlaşılamadı");
    expect(ilk.notlar).not.toContain("yenilemedi");
    expect(ilk.zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(yasakSozBul(ilk.notlar)).toEqual([]);
    await isKanunu(YENI);
    expect((await cagir({ islem: "degisenler" })).s.bekleyenler).toEqual([]);
  });

  test("yalniz_cizelgeye_dusen_iptal_takipte_gorunur_ve_kaybolmaz", async () => {
    // 492'nin çizelgesi: iptal kararının maddede notu yok, yalnız çizelgede satırı var.
    const BASLIK = "4857 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE\n5763\n18\n26/5/2008";
    const KARAR = "Anayasa Mahkemesinin 10/12/2026 tarihli ve E: 2026/11, K: 2026/157 sayılı Kararı\n41\n24/9/2027";
    await isKanunu(`${ESKI}\n${BASLIK}`);
    for (const madde of [undefined, "18", "41"]) await cagir({ islem: "ekle", mevzuat_no: "4857", ...(madde === undefined ? {} : { madde }) });
    await isKanunu(`${ESKI}\n${BASLIK}\n${KARAR}`);
    const { s, notlar, zarf } = await cagir({ islem: "degisenler", okundu: true });
    expect(s.degisenler.map((d) => [d.madde, d.toplam, d.notsuz_degisim])).toEqual([[null, 1, false], ["41", 1, false]]);
    expect(s.degisenler[1]!.kayitlar).toMatchObject([{ tarih: "2026-12-10", tarih_turu: "karar", degistiren: { tur: "aym", no: "E. 2026/11, K. 2026/157" }, degisiklikler: [], yururluk: [{ gun: "2027-09-24", maddeler: "41" }] }]);
    expect(notlar).toContain("yalnız kanunun sonundaki yürürlük çizelgesinde");
    expect(notlar).not.toContain("yalnız kaynağın yazımı da değişmiş olabilir");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(yasakSozBul(notlar)).toEqual([]);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]); // okundu sayılan karar yinelenmez
    // Kayıt eklenirken çizelgede duran karar yeni sayılmaz.
    await cagir({ islem: "cikar", mevzuat_no: "4857", madde: "41" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "41" });
    await isKanunu(`${ESKI.replace("Fazla çalışma.", "Fazla  çalışma .")}\n${BASLIK}\n${KARAR}`);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]);
  });

  test("notuyla_gorulmus_duzenleme_madde_yeniden_yazilinca_cizelgeden_yeni_diye_gelmez", async () => {
    const BASLIK = "4857 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE\n5763\n18\n26/5/2008";
    await isKanunu(`${ESKI}\n${BASLIK}`);
    for (const madde of [undefined, "18"]) await cagir({ islem: "ekle", mevzuat_no: "4857", ...(madde === undefined ? {} : { madde }) });
    // 7600 maddeyi baştan yazdı: 5763'ün notu silindi, çizelgedeki satırı kaldı.
    await isKanunu(`${ESKI.replace("(Değişik: 15/5/2008-5763/1 md.)\nFesih sebebi.", "(Değişik: 18/12/2026-7600/3 md.)\nYeni metin.")}\n${BASLIK}`);
    const { s } = await cagir({ islem: "degisenler", okundu: true });
    expect(oz(s)).toEqual([["4857", null, 1, ["2026-12-18 7600 18:degisik"]], ["4857", "18", 1, ["2026-12-18 7600 18:degisik"]]]);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]);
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

  test("ekle_ve_listele_gece_takibinin_gecikmesini_soyler", async () => {
    await isKanunu(ESKI);
    const zamaninda = await cagir({ islem: "ekle", mevzuat_no: "4857" });
    expect(zamaninda.notlar).not.toContain("gece takibi");
    expect(zamaninda.zarf.agent_action_hint).toBe("auto_proceed");
    for (const [durum, soz] of [[{ gun: "2026-12-19" }, "gece takibi 7 gün geride"], [{}, "gece takibi bu arşivde daha hiçbir günü tamamlamadı"]] as const) {
      await durumYaz(TAKIP_SON_GUN_ADI, durum);
      for (const girdi of [{ islem: "ekle", mevzuat_no: "4857", madde: "18" }, { islem: "listele" }]) {
        const { notlar, zarf } = await cagir(girdi);
        expect(notlar, girdi.islem).toContain(soz);
        expect(zarf.agent_action_hint, girdi.islem).toBe("proceed_with_caveat");
      }
      await cagir({ islem: "cikar", mevzuat_no: "4857", madde: "18" });
    }
  });

  test("okunamayan_gun_bakildi_sayilmaz", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    // İmleç bu günleri geçti; her gece yeniden denenirler. Eski gün de hâlâ bekliyordur: son bakıştan çok önce diye gizlenmez.
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: [{ gun: "2026-12-22" }, { gun: "2026-12-23", sayi: 3 }, { gun: "2026-09-01" }, { gun: 5 }, "bozuk"] });
    for (const islem of ["degisenler", "listele"]) {
      const { notlar, zarf } = await cagir({ islem });
      expect(notlar, islem).toContain("şu günlere henüz bakılamadı, yeniden denenecek: 2026-09-01, 2026-12-22, 2026-12-23 (3. mükerrer)");
      expect(notlar, islem).toContain("2026-12-25 gününe kadar bakıldı (bu gün dâhil, aşağıda yazılı günler dışında)");
      expect(zarf.agent_action_hint, islem).toBe("proceed_with_caveat");
      expect(yasakSozBul(notlar)).toEqual([]);
    }
    await durumYaz(TAKIP_HATALAR_ADI, { gunler_okunamadi: [] });
    const { notlar, zarf } = await cagir({ islem: "degisenler" });
    expect(notlar).not.toContain("henüz bakılamadı");
    expect(notlar).toContain("gününe kadar bakıldı (bu gün dâhil);");
    expect(zarf.agent_action_hint).toBe("auto_proceed");
  });

  test("eski_kurallarla_okunmus_yeniden_okunacak_gunler_soylenir_ozet_bozuksa_yanit_dusmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [{ gun: "2026-12-10", bilinen: [] }, { gun: "2026-12-04", sayi: 1, bilinen: [] }, { gun: 5 }, "bozuk"] });
    for (const islem of ["degisenler", "listele"]) {
      const { notlar, zarf } = await cagir({ islem });
      expect(notlar.split("\n"), islem).toContain("şu günler eski kurallarla okundu, yeniden okunacak; o günlerin değiştirdiği bir kanun gözden kaçmış olabilir: 2026-12-04 (1. mükerrer), 2026-12-10");
      expect(notlar, islem).toContain("2026-12-25 gününe kadar bakıldı (bu gün dâhil, aşağıda yazılı günler dışında)");
      expect(zarf.agent_action_hint, islem).toBe("proceed_with_caveat");
      expect(yasakSozBul(notlar)).toEqual([]);
    }
    for (const ozet of [{ kural: 2, eski_gunler: [] }, { eski_gunler: "bozuk" }, [], 5]) {
      await durumYaz(TAKIP_SON_OZET_ADI, ozet);
      const { notlar, zarf } = await cagir({ islem: "degisenler" });
      expect(notlar, JSON.stringify(ozet)).not.toContain("eski kurallarla");
      expect(zarf.agent_action_hint, JSON.stringify(ozet)).toBe("auto_proceed");
    }
    await DB.prepare("UPDATE is_durumu SET deger_json = '{' WHERE ad = ?1").bind(TAKIP_SON_OZET_ADI).run();
    expect((await cagir({ islem: "degisenler" })).zarf.durum).toBe("sonuc_var");
  });

  test("kismen_okunan_gun_okunamayandan_ayri_soylenir_ozetlenen_eksikler_de", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const eksik = { eksik: 1, bilinen: ["rg:20261222-1"], okuma: { n: 2, gece: "2026-12-25" } };
    const KISMEN = "şu günler kısmen okundu, eksikleri yeniden denenecek: 2026-12-22, 2026-12-23 (1. mükerrer)";
    const OZET = "2026-12-02 – 2026-12-20 arasında 50 sayfa kısmen okundu, eksikleri artık denenmiyor";
    const gunler_okunamadi = [{ gun: "2026-12-22", ...eksik }, { gun: "2026-12-23", sayi: 1, ...eksik }];
    const eksik_ozet = { sayfa: 50, ilk: "2026-12-02", son: "2026-12-20" };
    for (const [hatalar, sozler] of [[{ gunler_okunamadi }, [KISMEN]], [{ gunler_okunamadi: [], eksik_ozet }, [OZET]], [{ gunler_okunamadi: [...gunler_okunamadi, { gun: "2026-12-24" }], eksik_ozet }, [KISMEN, OZET, "şu günlere henüz bakılamadı, yeniden denenecek: 2026-12-24"]]] as const) {
      await durumYaz(TAKIP_HATALAR_ADI, hatalar);
      for (const islem of ["degisenler", "listele"]) {
        const { notlar, zarf } = await cagir({ islem });
        for (const soz of sozler) expect(notlar.split("\n"), islem).toContain(soz);
        expect(notlar.includes("henüz bakılamadı"), islem).toBe(sozler.length === 3);
        expect(notlar, islem).toContain("2026-12-25 gününe kadar bakıldı (bu gün dâhil, aşağıda yazılı günler dışında)");
        expect(zarf.agent_action_hint, islem).toBe("proceed_with_caveat");
        expect(yasakSozBul(notlar)).toEqual([]);
      }
    }
  });

  test("metni_okunamayip_birakilan_kanun_kuyrukta_durdukca_bir_kez_soylenir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const [id, gun, ad] = ["rg:20261224-1", "2026-12-24", "7599 Örnek Kanun ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"];
    await rgKalemiYaz(id, ad);
    await durumYaz(TAKIP_HATALAR_ADI, { bulunamayan: [{ id, gun }] });
    await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id, gun, grup: "kanun", durum: "hazir", kanun_no: "7599", turler: [], hedefler: [{ t: "ad", ad }], tekrar: [], bulundu: false, bul: 0 }] });
    const { notlar, zarf } = await cagir({ islem: "degisenler" });
    expect(notlar).toContain("1 Resmî Gazete kaleminin takipteki kanunları değiştirip değiştirmediği daha bilinmiyor");
    expect(notlar).not.toContain("işlenemeden bırakıldı");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("metni_okunmamis_kanun_numarasi_ve_adresiyle_soylenir_okunan_ve_istisna_adlar_soylenmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const sor = async (hedefler: unknown[], ek: Record<string, unknown> = {}, hatalar: unknown = {}) => {
      await durumYaz(TAKIP_HATALAR_ADI, hatalar);
      await durumYaz(TAKIP_BEKLEYEN_ADI, { liste: [{ id: "rg:20261224-1", gun: "2026-12-24", grup: "kanun", durum: "hazir", turler: [], hedefler, tekrar: [], bulundu: false, bul: 0, ...ek }] });
      const { notlar, zarf } = await cagir({ islem: "degisenler" });
      expect(yasakSozBul(notlar)).toEqual([]);
      return { not: notlar.split("\n").filter((n) => n.includes("daha bilinmiyor")), ipucu: zarf.agent_action_hint };
    };
    const OKUNMADI = (no: string) => ({ not: [`1 Resmî Gazete kaleminin takipteki kanunları değiştirip değiştirmediği daha bilinmiyor; metni okunmamış yeni kanun: ${no} sayılı Kanun (tr://rg/2026-12-24/1)`], ipucu: "proceed_with_caveat" });
    const SUSAR = { not: [], ipucu: "auto_proceed" };
    const IKLIM = [{ t: "ad", ad: "İklim Kanunu", no: "7600" }];
    const kendi = { bulunamayan: [{ id: "rg:20261224-1", gun: "2026-12-24", kendi: true }] };
    for (const hatalar of [{}, kendi]) {
      expect(await sor(IKLIM, {}, hatalar)).toEqual(OKUNMADI("7600"));
      expect(await sor(IKLIM, { okundu: true }, hatalar)).toEqual(SUSAR);
    }
    const ASKERLIK = [{ t: "ad", ad: "Askerlik Kanunu ile Diğer Bazı Kanunlarda ve 663 Sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun" }, { t: "no", no: "663", g: "khk" }];
    expect(await sor(ASKERLIK, { kanun_no: "7601" })).toEqual(OKUNMADI("7601"));
    for (const ad of ["Örnek Anlaşmasının Onaylanmasının Uygun Bulunduğuna Dair Kanun", "2027 Yılı Merkezî Yönetim Bütçe Kanunu", "2025 Yılı Merkezî Yönetim Kesin Hesap Kanunu"]) expect(await sor([{ t: "ad", ad, no: "7602" }]), ad).toEqual(SUSAR);
  });

  test("bozuk_kuyruk_bos_sayilmaz", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    for (const deger of [null, [], {}, { liste: "bozuk" }]) {
      await durumYaz(TAKIP_BEKLEYEN_ADI, deger);
      expect((await cagir({ islem: "degisenler" })).zarf, JSON.stringify(deger)).toMatchObject({ durum: "kaynak_erisilemedi", toplam: null });
      expect((await cagir({ islem: "listele" })).zarf.agent_action_hint, JSON.stringify(deger)).toBe("proceed_with_caveat");
    }
  });

  test("arsivsiz_kurulumda_takip_bos_degil_kapalidir", async () => {
    for (const girdi of [{ islem: "listele" }, { islem: "degisenler" }, { islem: "ekle", mevzuat_no: "4857" }]) {
      const { zarf, notlar } = await cagir(girdi, { ...ctx, arsiv: null } as unknown as FederasyonBaglami);
      expect(zarf, girdi.islem).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", toplam: null });
      expect(notlar, girdi.islem).toContain("bu kurulumda arşiv yok");
    }
  });

  test("atlanan_gun_ve_birakilan_kalemler_soylenir", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const bos = { sayac: {}, atlanan: [], bulunamayan: [], kesilen: [], gunler_yok: [], mukerrer_yok: [] };
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, gunler_yok: ["2026-12-19"], mukerrer_yok: [{ gun: "2026-12-20", sayi: 1 }], atlanan: ["rg:20261218-4"], bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }], kesilen: ["rg:20261216-9"] });
    const { zarf, notlar } = await cagir({ islem: "degisenler" });
    expect(notlar).toContain("şu günlerin Resmî Gazetesi okunamadı: 2026-12-19, 2026-12-20 (mükerrer)");
    expect(notlar).toContain("kanun olan ya da başlığı okunamayan 3 Resmî Gazete kalemi işlenemeden bırakıldı");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    // Başlığı arşivde duran yönetmelik ve tebliğ sayılmaz; başlığı takipteki kanunu anan bekleyendir.
    await rgKalemiYaz("rg:20261218-4", "Örnek Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik");
    await rgKalemiYaz("rg:20261216-9", "Örnek Tebliğ (No: 1)");
    const kanunlar = await cagir({ islem: "degisenler" });
    expect(kanunlar.notlar).toContain("okunamayan 1 Resmî Gazete kalemi");
    expect(kanunlar.s.bekleyenler).toEqual([]);
    await rgKalemiYaz("rg:20261217-2", "İş Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun");
    await DB.prepare("UPDATE belge SET alinma_zamani = '2026-12-20T01:00:00.000Z' WHERE kimlik = 'tr://kanun/4857'").run(); // metin kalemden iki hafta geçmeden okunmuş
    expect((await cagir({ islem: "degisenler" })).s.bekleyenler).toEqual([{ mevzuat_no: "4857", rg_gunu: "2026-12-17", rg_kimlik: "rg:20261217-2" }]);
    // Yalnız yeni kanunun kendisi bulunamadıysa değiştirdikleri bellidir.
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17", kendi: true }] });
    expect((await cagir({ islem: "degisenler" })).zarf.agent_action_hint).toBe("auto_proceed");
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, gunler_yok: ["2026-12-19"], mukerrer_yok: [{ gun: "2026-12-20", sayi: 1 }], atlanan: ["rg:20261218-4"], bulunamayan: [{ id: "rg:20261217-2", gun: "2026-12-17" }], kesilen: ["rg:20261216-9"] });
    // Son bakıştan çok önceki boşluk bugünkü yanıtı ilgilendirmez.
    await durumYaz(TAKIP_HATALAR_ADI, { ...bos, gunler_yok: ["2026-09-01"], atlanan: ["rg:20260901-4"] });
    const eski = await cagir({ islem: "degisenler" });
    expect(eski.notlar).not.toContain("okunamadı");
    expect(eski.zarf.agent_action_hint).toBe("auto_proceed");
  });

  /** `KUNYE_KV`nin bir işlevi başka davranan bağlam. */
  const kvIle = (ad: "list" | "get", is: (...a: unknown[]) => unknown): FederasyonBaglami => {
    const kv = new Proxy(env.KUNYE_KV, { get: (h, x) => (x === ad ? is : (Reflect.get(h, x) as (...a: unknown[]) => unknown).bind(h)) });
    return { ...ctx, env: Object.create(env, { KUNYE_KV: { value: kv } }) as typeof env } as FederasyonBaglami;
  };
  const gecikmisListe = () => kvIle("list", async () => ({ keys: [], list_complete: true, cacheStatus: null }));

  test("cikar_liste_geciktiginde_de_siler", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    const { zarf } = await cagir({ islem: "cikar", mevzuat_no: "4857" }, gecikmisListe());
    expect(zarf.durum).toBe("sonuc_var");
    expect((await env.KUNYE_KV.list()).keys).toEqual([]);
  });

  test("ekle_liste_geciktiginde_duran_kaydi_ezmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await isKanunu(YENI);
    bugun = "2027-01-05";
    const e = await cagir({ islem: "ekle", mevzuat_no: "4857" }, gecikmisListe());
    expect(e.s).toMatchObject({ toplam: 1, takipler: [{ eklenme: "2026-12-26", son_bakis: "2026-12-26" }] });
    expect(e.notlar).toContain("zaten takipte");
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toHaveLength(1);
  });

  test("okundu_sayilamayan_takip_soylenir_yanit_dusmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    await isKanunu(YENI);
    const okuma = (metinle: (adlar: string[]) => unknown) => kvIle("get", (...a) => (a[1] === "text" ? metinle(a[0] as string[]) : (env.KUNYE_KV.get as (...x: unknown[]) => unknown)(...a)));
    // Kayıtların durup durmadığı okunamıyor.
    const hata = await cagir({ islem: "degisenler", okundu: true }, okuma(() => Promise.reject(new Error("kv"))));
    expect(hata.hata).toBeNull();
    expect(hata.s.degisenler).toHaveLength(2);
    expect(hata.notlar).toContain("2 takip okundu sayılamadı");
    expect(hata.notlar).not.toContain("bakılanlar okundu sayıldı");
    // Biri yerinde görünmüyor.
    const eksik = await cagir({ islem: "degisenler", okundu: true }, okuma(async (adlar) => new Map(adlar.map((ad) => [ad, ad.endsWith("/18") ? null : "{}"]))));
    expect(eksik.notlar).toContain("1 takip okundu sayılamadı");
    expect(yasakSozBul(eksik.notlar)).toEqual([]);
    const kalan = await cagir({ islem: "degisenler", okundu: true });
    expect(oz(kalan.s).map((x) => x[1])).toEqual(["18"]);
    expect(kalan.notlar).toContain("bakılanlar okundu sayıldı");
  });

  test("kv_hatasi_yaniti_dusurmez_ve_takip_yok_denmez", async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await isKanunu(YENI);
    const patlayan = (hangi: (ad: string, tur: unknown) => boolean): FederasyonBaglami => {
      const kv = new Proxy(env.KUNYE_KV, { get: (h, ad) => (...a: unknown[]) => (hangi(String(ad), a[1]) ? Promise.reject(new Error("kv")) : (Reflect.get(h, ad) as (...b: unknown[]) => unknown).apply(h, a)) });
      return { ...ctx, env: Object.create(env, { KUNYE_KV: { value: kv } }) as typeof env } as FederasyonBaglami;
    };
    const d = await cagir({ islem: "degisenler", okundu: true }, patlayan((ad, tur) => ad === "get" && tur === "text"));
    expect(d.s.degisenler).toHaveLength(1);
    expect(d.notlar).toContain("takip okundu sayılamadı");
    expect(d.notlar).not.toContain("bakılanlar okundu sayıldı");
    for (const islem of ["listele", "degisenler"]) {
      const { zarf, notlar } = await cagir({ islem }, patlayan((ad) => ad === "list"));
      expect([zarf.durum, zarf.sebep], islem).toEqual(["kaynak_erisilemedi", "baglanti_kesildi"]);
      expect(notlar, islem).toContain("takip listesi okunamadı");
    }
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

  test("tek_basina_sigmayan_takipte_okundu_yalniz_gosterilenleri_ilerletir", async () => {
    const N = 330;
    const metin = (n: number) => Array.from({ length: N }, (_, i) => `Madde ${i + 1} – ${n === 0 ? "" : `(Değişik: 18/12/2026-${7100 + i}/${i + 1} md.) `}Hüküm ${n}.`).join("\n");
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin(0), { vektorle: false });
    await cagir({ islem: "ekle", mevzuat_no: "6001" });
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin(1), { vektorle: false });
    const gorulen: string[] = [];
    for (let i = 0; i < 12 && gorulen.length < N; i++) {
      const { s, bayt, notlar } = await cagir({ islem: "degisenler", okundu: true });
      expect(bayt).toBeLessThanOrEqual(24 * 1024);
      const [d] = s.degisenler;
      expect(d!.toplam).toBe(N - gorulen.length);
      expect(d!.kayitlar.length).toBeGreaterThan(0);
      gorulen.push(...d!.kayitlar.map((k) => k.degistiren.no!));
      if (gorulen.length < N) expect(notlar).toContain("kalanı okundu: true verildikten sonraki çağrıda gelir");
      expect(yasakSozBul(notlar)).toEqual([]);
    }
    expect(new Set(gorulen).size).toBe(N);
    expect(gorulen).toHaveLength(N);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]);
  });

  test("tek_kayit_bile_sigmazsa_degisikligi_kisaltilir_ve_soylenir", async () => {
    const metin = (n: number) => Array.from({ length: 600 }, (_, i) => `Madde ${i + 1} – ${n === 0 ? "" : `(Değişik: 18/12/2026-7600/${i + 1} md.) `}Hüküm ${n}.`).join("\n");
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin(0), { vektorle: false });
    await cagir({ islem: "ekle", mevzuat_no: "6001" });
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin(1), { vektorle: false });
    const { s, bayt, notlar } = await cagir({ islem: "degisenler", okundu: true });
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    const n = s.degisenler[0]!.kayitlar[0]!.degisiklikler.length;
    expect(n).toBeGreaterThan(100);
    expect(notlar).toContain(`600 değişikliğinden ilk ${n} tanesi verildi; hepsi mevzuat_tarihce'de`);
    expect((await cagir({ islem: "degisenler" })).s.degisenler).toEqual([]);
  });

  test("cok_maddede_yururluk_sozu_olan_karar_takipte_de_sigar", async () => {
    const metin = (not: string) => Array.from({ length: 200 }, (_, i) => `Madde ${i + 1} – ${not}`).join("\n");
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin("Hüküm."), { vektorle: false });
    await cagir({ islem: "ekle", mevzuat_no: "6001" });
    await yazBelge(ab, kanun("6001", { ad: "KANUN 6001" }), metin("(İptal: Anayasa Mahkemesinin 7/12/2026 tarihli ve E.: 2018/117, K.: 2026/212 sayılı Kararı ile. İptal hükmü, Kararın Resmî Gazete’de yayımlandığı 14/12/2026 tarihinden başlayarak oniki ay sonra (14/12/2027) yürürlüğe girer.)"), { vektorle: false });
    const { s, bayt, notlar } = await cagir({ islem: "degisenler" });
    expect(bayt).toBeLessThanOrEqual(24 * 1024);
    const [k] = s.degisenler[0]!.kayitlar;
    expect(k!.yururluk.length).toBeGreaterThan(20);
    expect(notlar).toContain(`200 değişikliğinden ilk ${k!.degisiklikler.length}, 200 yürürlük satırından ilk ${k!.yururluk.length} tanesi verildi; hepsi mevzuat_tarihce'de`);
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
    expect(l.zarf.agent_action_hint).toBe("proceed_with_caveat"); // takibin geride olup olmadığı bilinmiyor
  });

  test("bos_okunan_takip_sessizce_atlanmaz", async () => {
    // KV, az önce olmayan anahtarın yanıtını bir dakika saklar: listede görünen kayıt boş okunabilir.
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
    await cagir({ islem: "ekle", mevzuat_no: "4857", madde: "18" });
    const bosOkuyan = (bos: readonly string[]) => {
      const { KUNYE_KV: kv } = env;
      const get = async (a: string | string[], tur: "json") => (Array.isArray(a) ? new Map([...(await kv.get(a, tur))].map(([ad, d]) => [ad, bos.includes(ad.split(":").at(-1)!) ? null : d])) : kv.get(a, tur));
      return { ...ctx, env: { ...env, KUNYE_KV: { list: kv.list.bind(kv), put: kv.put.bind(kv), delete: kv.delete.bind(kv), get } } } as unknown as FederasyonBaglami;
    };
    const biri = bosOkuyan(["4857/18"]);
    const { s, notlar, zarf } = await cagir({ islem: "degisenler", okundu: true }, biri);
    expect(s.bakilamayan).toEqual(["4857 m. 18"]);
    expect(notlar).toContain("takip kaydı okunamadı: 4857 m. 18; az önce ekleyip çıkardıysanız bir dakika sonra yeniden sorun");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    const eksikListe = await cagir({ islem: "listele" }, biri);
    expect(eksikListe.notlar).toContain("takip kaydı okunamadı: 4857 m. 18");
    expect(eksikListe.zarf.agent_action_hint).toBe("proceed_with_caveat"); // liste eksik: sayısı kesinmiş gibi sunulmaz
    // Hiçbiri okunamadıysa «takipte kanun yok» denmez.
    const hicbiri = bosOkuyan(["4857/18", "4857/"]);
    for (const girdi of [{ islem: "degisenler" }, { islem: "listele" }, { islem: "degisenler", mevzuat_no: "4857", madde: "18" }]) {
      const y = await cagir(girdi, hicbiri);
      expect(y.notlar).toContain("4857 m. 18");
      expect(y.notlar).not.toMatch(/takipte (?:kanun yok|değil)/);
      expect(y.zarf.durum).toBe("kaynak_erisilemedi");
    }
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

describe("ek açıklama", () => {
  test("cikar_kayit_sildigi_icin_yikici_isaretlidir", () => {
    expect(MEVZUAT_TAKIP_TANIMI.anotasyonlar).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe("askıda kalan KV ya da D1", () => {
  const asili = <T,>(): Promise<T> => new Promise<T>(() => undefined);
  const kvAskida = (...islemler: string[]): KVNamespace =>
    new Proxy(env.KUNYE_KV, {
      get: (hedef, ad) => {
        if (islemler.includes(ad as string)) return () => asili();
        const deger = Reflect.get(hedef, ad) as unknown;
        return typeof deger === "function" ? deger.bind(hedef) : deger;
      },
    });
  /** Araç bütçesi 500 ms'ye küçültülür; yanıt bütçe + 2 sn içinde gelmelidir. */
  const kisitli = async (girdi: Record<string, unknown>, ek: Record<string, unknown>) => {
    const basla = Date.now();
    const s = await cagir(girdi, { ...ctx, sonAn: saat.simdi() + 500, ...ek } as unknown as FederasyonBaglami);
    expect(Date.now() - basla).toBeLessThan(2_500);
    return s;
  };
  const kvIle = (...islemler: string[]) => ({ env: { ...env, KUNYE_KV: kvAskida(...islemler) } });
  const ekle = async () => {
    await isKanunu(ESKI);
    await cagir({ islem: "ekle", mevzuat_no: "4857" });
  };

  test.each(["list", "get"])("KV %s yanıt vermezse «okunamadı, boş demek değildir»", { timeout: 20_000 }, async (islem) => {
    await ekle();
    for (const girdi of [{ islem: "listele" }, { islem: "degisenler" }, { islem: "cikar", mevzuat_no: "4857" }, { islem: "ekle", mevzuat_no: "4857" }]) {
      const s = await kisitli(girdi, kvIle(islem));
      expect([girdi.islem, s.zarf.durum, s.zarf.sebep]).toEqual([girdi.islem, "kaynak_erisilemedi", "zaman_asimi"]);
      expect(s.notlar).toContain("takip listesi okunamadı, boş demek değildir");
    }
  });

  test("yazma süresinde bitmezse «yazıldı mı bilinmiyor»", { timeout: 20_000 }, async () => {
    await isKanunu(ESKI);
    const e = await kisitli({ islem: "ekle", mevzuat_no: "4857" }, kvIle("put"));
    expect(e.zarf.durum).toBe("kaynak_erisilemedi");
    expect(e.notlar).toContain("yazıldı mı bilinmiyor");
    expect(e.notlar).toContain("listele");
    expect(e.notlar).not.toContain("yazılmadı");
    await ekle();
    const c = await kisitli({ islem: "cikar", mevzuat_no: "4857" }, kvIle("delete"));
    expect(c.notlar).toContain("silindi mi bilinmiyor");
    expect(c.notlar).toContain("listele");
    await isKanunu(YENI);
    const d = await kisitli({ islem: "degisenler", okundu: true }, kvIle("put"));
    expect(d.s.degisenler).toHaveLength(1);
    expect(d.notlar).toContain("yazıldı mı bilinmiyor");
    expect(d.notlar).not.toContain("okundu sayıldı");
  });

  test("D1 yanıt vermezse bütün işlemler bütçe içinde döner", { timeout: 30_000 }, async () => {
    await ekle();
    const asiliDeyim: Record<string, unknown> = { bind: () => asiliDeyim, all: asili, first: asili, run: asili };
    const sicak = { prepare: () => asiliDeyim, batch: asili } as unknown as D1Database;
    const ek = { arsiv: { ...ab, env: { ...ab.env, ARSIV_SICAK: sicak } } };
    expect((await kisitli({ islem: "listele" }, ek)).s.takipler).toHaveLength(1);
    expect((await kisitli({ islem: "degisenler" }, ek)).zarf.durum).toBe("kaynak_erisilemedi");
    expect((await kisitli({ islem: "ekle", mevzuat_no: "4857", madde: "18" }, ek)).zarf.durum).toBe("kaynak_erisilemedi");
    expect((await cagir({ islem: "listele" })).s.takipler.map((t) => t.madde)).toEqual([null]);
  });
});
