// Federasyon uçtan uca testleri (Task 14) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// Burada SAHTE yok: gerçek `KovaBekcisi` (Durable Object), gerçek `KUNYE_KV` ve `HAM` (R2) kullanılır. Ağ yoktur: bekçilere `kaynakCagir` alanından
// sahte bir kaynak çağırıcısı verilir (üretimde süreç içi `kaynakCagirAyrintili`; desen test/bekci.workers.test.ts ile aynıdır) ve yanıtı test belirler;
// global `fetch` casusu bir güvencedir: çağrılırsa testi düşürür. Bekçinin hız aralıkları hızlı test manifestleriyle kısaltılır (1 ms), saat gerçektir.
// Düz Node'daki mantık testleri (`federasyon.test.ts`) sahte bekçiyle koşar; burası yalnız bağlantıyı sınar.

import { abortAllDurableObjects, listDurableObjectIds, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { bekciReddiNotu } from "../src/bekci-reddi";
import type { KovaBekcisi } from "../src/bekci";
import { federasyonAra, kararGetir, type FederasyonBaglami, type FederasyonManifestleri, type KararAraGirdisi } from "../src/federasyon";
import type { kaynakCagirAyrintili, TrIsciYaniti } from "../src/kaynak/cagir";
import { kunyeDogrula } from "../src/kunye-dogrula";
import { kunyeBul, kunyeKaydet } from "../src/kunye-onbellek";
import { sha256Hex } from "../src/ozet";
import type { Belge, Kunye, MevzuatKunye, Sebep } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";

// --- sahte kaynak çağırıcısı -----------------------------------------------------------------------------------------------

type IstekKaydi = { kaynak: string; islem: string; govde: Record<string, unknown> };
let istekler: IstekKaydi[];
let beklenmeyen: string[];
let yanitlayici: (istek: IstekKaydi) => TrIsciYaniti | Promise<TrIsciYaniti>;

const sonuc = (veri: unknown): TrIsciYaniti => ({ sonuc: { tamam: true, veri }, retryAfterSn: null });
/** `ayrinti` yoksa (ya da null ise) anahtar hiç yazılmaz: gerçek çağırıcının hata yanıtıyla aynı biçim. */
const kaynakHatasi = (sebep: string, ayrinti: string | null = null): TrIsciYaniti => ({
  sonuc: ayrinti === null ? { tamam: false, sebep: sebep as Sebep } : { tamam: false, sebep: sebep as Sebep, ayrinti },
  retryAfterSn: null,
});

/** Bekçilere `kaynakCagir` alanından verilen sahte çağırıcı: isteği kaydeder, yanıtı `yanitlayici` belirler. */
const sahteCagirici: typeof kaynakCagirAyrintili = async (_env, kaynak, islem, govde) => {
  const kayit: IstekKaydi = { kaynak, islem, govde: govde as Record<string, unknown> };
  istekler.push(kayit);
  return yanitlayici(kayit);
};

beforeEach(async () => {
  for (const kimlik of await listDurableObjectIds(env.BEKCI)) {
    await runInDurableObject(env.BEKCI.get(kimlik), (_b: KovaBekcisi, durum) => durum.storage.deleteAll());
  }
  await abortAllDurableObjects();
  istekler = [];
  beklenmeyen = [];
  yanitlayici = () => sonuc({ ogeler: [], toplam: 0, uyarilar: [] });
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  // Hermetik güvence: kaynak çağrıları sahte çağırıcıdan geçer; bir `fetch` çıkarsa bu bir sızıntıdır ve test düşer.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    beklenmeyen.push(new URL(adres).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  expect(beklenmeyen).toEqual([]);
});

// --- düzen -----------------------------------------------------------------------------------------------------------------

/** Bekçiler ve federasyon aynı test manifestlerini kullanır; bekçide hız aralıkları 1 ms'ye indirilir. */
function hizliManifestler() {
  const kopya = structuredClone(aktifJson);
  for (const k of Object.values(kopya.kaynaklar)) k.hiz = { eszamanli: 1, istek: 1000, saniye: 1 };
  return kopya;
}

async function bekciHazirla(...kovalar: string[]): Promise<void> {
  const hizli = hizliManifestler();
  for (const kova of kovalar) {
    await runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(kova)), (b: KovaBekcisi) => {
      b.manifestler = hizli;
      b.kaynakCagir = sahteCagirici; // üretimdeki çağırıcı süreç içi `kaynakCagirAyrintili`'dir
    });
  }
}

const bekleyenler: Promise<unknown>[] = [];
function baglam(manifestler: FederasyonManifestleri = aktifJson): FederasyonBaglami {
  // Saat dikişi: 50 sn'lik zamanlayıcı kurulmaz (gerçek bekçi ve gerçek `Date.now()` korunur).
  return {
    env,
    manifestler,
    saat: { simdi: () => Date.now(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    // Görev 12a: bu dosyanın testleri CANLI zinciri sınar; arşiv kolu `test/arsiv/karar-araclari.workers.test.ts`te (ve aşağıdaki ek blokta) sınanır.
    arsiv: null,
  };
}
async function arkaPlanBitti(): Promise<void> {
  await Promise.all(bekleyenler.splice(0));
}

let sayac = 0;
const benzersiz = (onek: string) => `${onek}${Date.now().toString(36)}${++sayac}`;

function yargitayKunye(uuid: string, o: Partial<Kunye> = {}): Kunye {
  return {
    tip: "karar",
    kaynak: "yargitay",
    kimlik: `yargitay:${uuid}`,
    tur: "YARGITAY",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2024/512",
    karar_no: "2025/880",
    karar_tarihi: "2025-06-03",
    resmi_link: `https://karararama.yargitay.gov.tr/${uuid}`,
    tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880",
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...o,
  };
}
const bedestenKunye = (id: string, o: Partial<Kunye> = {}): Kunye =>
  yargitayKunye("x", { kaynak: "bedesten", kimlik: `bedesten:${id}`, tur: "YARGITAYKARARI", resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`, ...o });

async function belgeUret(metin = "Mahkeme gerekçeli kararı: kira bedelinin tespiti."): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  let ikili = "";
  for (const b of ham) ikili += String.fromCharCode(b);
  return { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: btoa(ikili), uyarilar: [] };
}

/** Yargıtay REST'e iki parça gider: kaynağın tamamı ve ilk derece mahkeme türleri (varsayılan düzey yalnız yüksek yargıdır, tek parça). */
const IKI_YARGITAY_PARCASI = { mahkeme_duzeyi: ["yuksek_yargi", "ilk_derece"] } satisfies KararAraGirdisi;

// --- testler ----------------------------------------------------------------------------------------------------------------------

describe("federasyonAra: gerçek bekçi + sahte kaynak çağırıcısı + gerçek KV", () => {
  test("iki kaynak birleşir, Yargıtay tercih edilir, künyeler KV'ye yazılır", async () => {
    await bekciHazirla("bedesten", "yargitay");
    const benzer = yargitayKunye(benzersiz("U"));
    const bedesten = bedestenKunye(benzersiz("B"));
    yanitlayici = (i) =>
      i.kaynak === "bedesten"
        ? sonuc({ ogeler: [bedesten], toplam: 1, uyarilar: [] })
        : sonuc({ ogeler: i.govde["mahkeme_turu_adlari"] === undefined ? [benzer] : [], toplam: i.govde["mahkeme_turu_adlari"] === undefined ? 1 : 0, uyarilar: [] });

    const z = await federasyonAra(baglam(), { metin: "kira bedeli", tarih_bas: "2020-01-01", tarih_bit: "2024-12-31", ...IKI_YARGITAY_PARCASI });
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar).toHaveLength(1);
    expect((z.sonuclar[0] as Kunye).kimlik).toBe(benzer.kimlik);
    expect((z.sonuclar[0] as Kunye).es_kimlikler).toEqual([bedesten.kimlik]);
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([
      ["bedesten", "tamam"],
      ["yargitay", "tamam"],
      ["yargitay", "tamam"],
    ]);

    // Kaynak çağırıcısına giden gövdeler: Bedesten'e önce tam ifade, sayfa dolmadığından ardından her sözcüğü zorunlu ifade, ikisinde de iki tarih; Yargıtay'a özgün metin ve `tarih_min/max`.
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`).sort()).toEqual(["bedesten/ara", "bedesten/ara", "yargitay/ara", "yargitay/ara"]);
    const ortak = { tarih_bas: "2020-01-01", tarih_bit: "2024-12-31", sayfa: 1, boyut: 10 };
    expect(istekler.filter((i) => i.kaynak === "bedesten").map((i) => i.govde)).toEqual([expect.objectContaining({ phrase: '+"kira bedeli"', ...ortak }), expect.objectContaining({ phrase: "+kira +bedeli", ...ortak })]);
    expect(istekler.filter((i) => i.kaynak === "yargitay").every((i) => i.govde["metin"] === "kira bedeli" && i.govde["tarih_min"] === "2020-01-01" && i.govde["tarih_max"] === "2024-12-31")).toBe(true);

    // Arka plan: tekilleştirme öncesi bütün künyeler gerçek KV'de.
    await arkaPlanBitti();
    expect((await kunyeBul(env, bedesten.kimlik))?.kimlik).toBe(bedesten.kimlik);
    expect((await kunyeBul(env, benzer.kimlik))?.kimlik).toBe(benzer.kimlik);
  });

  test("kaynaklara ulaşılamıyor: tr_isci_cevrimdisi sonucu erisilemedi olur, boş sonuç gibi görünmez", async () => {
    await bekciHazirla("bedesten", "yargitay");
    yanitlayici = () => kaynakHatasi("tr_isci_cevrimdisi", "ag"); // eski işçi hattının sebebi (sözleşmede kalır)
    const baslangic = Date.now();
    const z = await federasyonAra(baglam(), { metin: "kira" });
    expect(Date.now() - baslangic).toBeLessThan(5000); // uzun bir zaman aşımı beklenmez (Review Focus 4)
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("tr_isci_cevrimdisi");
    expect(z.sonuclar).toEqual([]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("429: devre açılır; ikinci çağrıda kaynağa gidilmez ve boş sonuç `sonuc_yok` olmaz", async () => {
    await bekciHazirla("bedesten", "yargitay");
    yanitlayici = (i) => (i.kaynak === "yargitay" ? kaynakHatasi("hiz_siniri", "http_429") : sonuc({ ogeler: [], toplam: 0, uyarilar: [] }));
    const z1 = await federasyonAra(baglam(), { metin: "kira", ...IKI_YARGITAY_PARCASI });
    expect(z1.kaynaklar_durumu.filter((k) => k.kaynak === "yargitay")).toHaveLength(2);
    expect([z1.durum, z1.sebep]).toEqual(["kaynak_erisilemedi", "hiz_siniri"]);
    expect(z1.kaynaklar_durumu.find((k) => k.kaynak === "bedesten")?.durum).toBe("tamam");
    const yargitayIstegi = istekler.filter((i) => i.kaynak === "yargitay").length;
    expect(yargitayIstegi).toBe(1); // ikinci Yargıtay parçası kuyrukta devre açılınca gönderilmeden çözüldü

    const durum = await env.BEKCI.get(env.BEKCI.idFromName("yargitay")).durum();
    expect(durum.devre).toBe("acik");
    expect(durum.acan_sebep).toBe("hiz_siniri");
    expect(typeof durum.son_engel_zamani).toBe("string");

    istekler.length = 0;
    const z2 = await federasyonAra(baglam(), { metin: "kira" });
    expect([z2.durum, z2.sebep]).toEqual(["kaynak_erisilemedi", "hiz_siniri"]);
    expect(istekler.filter((i) => i.kaynak === "yargitay")).toEqual([]);
  });

  test("kaynak şemaya uymayan gövde verirse parça ayristirma olur (işlem başına doğrulama)", async () => {
    await bekciHazirla("bedesten", "yargitay");
    yanitlayici = (i) => (i.kaynak === "bedesten" ? sonuc({ foo: "bar" }) : sonuc({ ogeler: [], toplam: 0, uyarilar: [] }));
    const z = await federasyonAra(baglam(), { metin: "kira" });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.bedesten: isci_sonuc_semasi");
  });

  test("bozuk kanarya: bekçinin son kanaryası bozuksa parça ayristirma_kaymasi olur", async () => {
    await bekciHazirla("bedesten", "yargitay");
    // Gerçek bekçi kanaryayı kendisi çalıştırır: kaynak beklenen_en_az'ın altında (0) sonuç döner → `bozuk`.
    yanitlayici = () => sonuc({ ogeler: [], toplam: 0, uyarilar: [] });
    const stub = env.BEKCI.get(env.BEKCI.idFromName("yargitay"));
    await stub.cagir({ kaynak: "yargitay", islem: "kanarya", govde: {}, anahtar: benzersiz("kanarya") });
    expect((await stub.durum()).son_kanarya["yargitay"]?.durum).toBe("bozuk");
    yanitlayici = (i) => (i.kaynak === "yargitay" ? sonuc({ ogeler: "bozuk" }) : sonuc({ ogeler: [], toplam: 0, uyarilar: [] }));
    const z = await federasyonAra(baglam(), { metin: "kira" });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma_kaymasi"]);
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
  });
});

describe("kararGetir: gerçek bekçi + sahte kaynak çağırıcısı + gerçek KV ve R2", () => {
  test("Bedesten metin servisi 404: künye KV'den, Yargıtay REST'te tam eşleşme, metin Yargıtay'dan, ham belge R2'ye", async () => {
    await bekciHazirla("bedesten", "yargitay");
    const bId = benzersiz("B");
    const uuid = benzersiz("U");
    await kunyeKaydet(env, [bedestenKunye(bId)]);
    const belge = await belgeUret(`Karar ${uuid}`);
    yanitlayici = (i) => {
      if (i.kaynak === "bedesten" && i.islem === "getir") return kaynakHatasi("http_404", "belge_servisi");
      if (i.kaynak === "yargitay" && i.islem === "ara") return sonuc({ ogeler: [yargitayKunye(uuid), yargitayKunye(benzersiz("D"), { esas_no: "2024/513" })], toplam: 2, uyarilar: ["istemci_tarafi_suzme"] });
      if (i.kaynak === "yargitay" && i.islem === "getir") return sonuc(belge);
      throw new Error(`beklenmeyen çağrı ${i.kaynak}/${i.islem}`);
    };

    const { zarf, belge: donen } = await kararGetir(baglam(), { kimlik: `bedesten:${bId}` });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toBe(belge.metin);
    expect((zarf.belgeler[0]!.kunye as Kunye).kimlik).toBe(`yargitay:${uuid}`);
    expect(zarf.uyari).toContain("bedesten_metin_servisi_yok");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(donen?.ham_b64).toBeNull();
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`)).toEqual(["bedesten/getir", "yargitay/ara", "yargitay/getir"]);
    expect(istekler[1]!.govde).toMatchObject({ esas_yil: 2024, esas_sira: 512, karar_yil: 2025, karar_sira: 880, daire_adlari: ["9. Hukuk Dairesi"] });

    // `http_404` devreyi açmaz: bedesten bekçisi hâlâ kapalı.
    expect((await env.BEKCI.get(env.BEKCI.idFromName("bedesten")).durum()).devre).toBe("kapali");

    // Ham belge gerçek R2'de (içerik adresli anahtar).
    await arkaPlanBitti();
    const nesne = await env.HAM.get(`ham/yargitay/${encodeURIComponent(`yargitay:${uuid}`)}/${belge.ham_sha256}`);
    expect(nesne).not.toBeNull();
    expect(await nesne!.text()).toBe(`<p>${belge.metin}</p>`);
  });

  test("tr_uri künye araması: önbellek boş, iki kaynakta aranır, eşleşen Yargıtay kaydının metni gelir", async () => {
    await bekciHazirla("bedesten", "yargitay");
    const uuid = benzersiz("U");
    const esas = 3000 + (++sayac % 900);
    const uri = `tr://yargitay/9-hukuk-dairesi/${esas}-512/${esas}-880`; // başka testlerin KV kayıtlarıyla çakışmaz
    const belge = await belgeUret(`Metin ${uuid}`);
    const k = yargitayKunye(uuid, { esas_no: `${esas}/512`, karar_no: `${esas}/880`, tr_uri: uri });
    yanitlayici = (i) => {
      if (i.islem === "getir") return sonuc(belge);
      return sonuc({ ogeler: i.kaynak === "yargitay" ? [k] : [], toplam: i.kaynak === "yargitay" ? 1 : 0, uyarilar: [] });
    };
    const { zarf } = await kararGetir(baglam(), { tr_uri: uri });
    expect(zarf.durum).toBe("sonuc_var");
    expect((zarf.belgeler[0]!.kunye as Kunye).kimlik).toBe(`yargitay:${uuid}`);
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`).sort()).toEqual(["bedesten/ara", "yargitay/ara", "yargitay/getir"]);
    await arkaPlanBitti();
    expect((await kunyeBul(env, uri))?.kimlik).toBe(`yargitay:${uuid}`);
  });

  test("Aşama 2 adresi kaynak çağırıcısına hiç gitmez", async () => {
    const { zarf } = await kararGetir(baglam(), { tr_uri: "tr://kurul/kvkk/2020-1" });
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
    expect(istekler).toEqual([]);
  });

  test("varsayılan saat dikişi gerçektir (dikişsiz çağrı çalışır; üretim yolu)", async () => {
    await bekciHazirla("yargitay");
    const belge = await belgeUret();
    yanitlayici = () => sonuc(belge);
    // `saat` ve `arkaPlan` verilmez: gerçek saat (50 sn'lik tek zamanlayıcı) ve "bekle-ve-yut" varsayılanı.
    const { zarf } = await kararGetir({ env, manifestler: aktifJson }, { kimlik: `yargitay:${benzersiz("U")}` });
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toBe(belge.metin);
  });
});

// --- bekçinin kendi reddi (C5) --------------------------------------------------------------------------------------------------------

describe("yanıt önbelleği (Tur 5 Ö): gerçek bekçi + gerçek KV", () => {
  test("devre açıldıktan sonra, kaldırıldığı görülmüş madde ve kanun önbellekten uyarısız doğrulanmaz; yürürlükteki madde doğrulanır", async () => {
    await bekciHazirla("bedesten");
    const kayit = (id: string, no: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye => ({
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: `bedesten_mevzuat:${id}`,
      mevzuat_no: no,
      ad: `${no} SAYILI DENEME KANUNU`,
      tur: "KANUN",
      tertip: "5",
      rg_tarihi: "2011-02-04",
      rg_sayisi: "27836",
      gerekce_id: null,
      resmi_link: `https://mevzuat.invalid/${id}`,
      tr_uri: `tr://kanun/${no}`,
      validity_signal: null,
      bayatlik: null,
      consensus_signal: null,
      ...o,
    });
    const kayitlar = [kayit("61", "6098"), kayit("62", "818", { tur: "MULGA", tr_uri: "tr://mulga/818" })];
    const metinler: Record<string, string> = { "61": "MADDE 5 – (Mülga: 1/2/2024-7500/3 md.)\nMADDE 7 – (1) Sentetik hüküm.", "62": "MADDE 5 – (1) Eski hüküm." };
    const kaynak = async ({ islem, govde }: IstekKaydi): Promise<TrIsciYaniti> => {
      if (islem === "mevzuat_metni") return sonuc(await belgeUret(metinler[String(govde["mevzuat_id"])]));
      const ogeler = islem === "mevzuat_ara" ? kayitlar.filter((k) => k.mevzuat_no === govde["mevzuat_no"]) : [];
      return sonuc({ ogeler, toplam: ogeler.length, uyarilar: [] });
    };
    const sor = async () => {
      const z = await kunyeDogrula(baglam(), { atiflar: [["6098", "5"], ["818", "5"], ["6098", "7"]].map(([no, madde]) => ({ tur: "kanun", no, madde })) });
      await arkaPlanBitti();
      return z;
    };
    yanitlayici = kaynak;
    expect((await sor()).sonuclar).toMatchObject([{ var: true, yururlukte: "mulga" }, { var: true, yururlukte: "mulga" }, { var: true, yururlukte: "bilinmiyor" }]);

    // Başka bir istek 429 alır.
    yanitlayici = () => kaynakHatasi("hiz_siniri", "http_429");
    const stub = env.BEKCI.get(env.BEKCI.idFromName("bedesten"));
    await stub.cagir({ kaynak: "bedesten", islem: "mevzuat_metni", govde: { mevzuat_id: "63" }, anahtar: benzersiz("engel") });
    expect((await stub.durum()).devre).toBe("acik");

    yanitlayici = kaynak;
    istekler.length = 0;
    const z = await sor();
    expect(z.sonuclar).toMatchObject([
      { var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" },
      { var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" },
      { var: true, kunye_eslesir: true, hata_kodu: null },
    ]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(istekler).toEqual([]); // üçüncü atıf önbellekten geldi, ilk ikisini bekçi geri çevirdi
  });
});

describe("jeton kovası boşken", () => {
  test("karar_ara ve karar_getir kaynağa gitmeden döner; ikisi de aynı notla ne yapılacağını söyler", async () => {
    await bekciHazirla("bedesten");
    await runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName("bedesten")), (b: KovaBekcisi) => {
      const m = hizliManifestler();
      m.kaynaklar.bedesten.hiz = { ...m.kaynaklar.bedesten.hiz, jeton: { islemler: ["ara", "getir"], kapasite: 1, dolum_sn: 3600 } };
      b.manifestler = m;
    });
    const yalnizBedesten = structuredClone(aktifJson);
    yalnizBedesten.kaynaklar.yargitay.durum = "kapali";
    const ctx = baglam(yalnizBedesten);
    expect((await federasyonAra(ctx, { metin: "kira" })).durum).toBe("sonuc_yok"); // tek jeton harcandı

    const arama = await federasyonAra(ctx, { metin: "tahliye" });
    const { zarf: metin } = await kararGetir(ctx, { kimlik: `bedesten:${benzersiz("B")}` });

    const beklenen = ["ayrinti.bedesten: jeton_yok", bekciReddiNotu("bedesten", { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" })];
    for (const z of [arama, metin]) {
      expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "hiz_siniri"]);
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(beklenen));
    }
    expect(istekler).toHaveLength(1);
  });
});

// --- arşiv kolu: kapalı/açık (Görev 12a ek bloklar) -----------------------------------------------------------------------------------

describe("arşiv kolu (Görev 12a)", () => {
  test("arsiv null: karar_ara ve karar_getir arşiv kaynağı üretmez; korpus kimliği kaynak_aktif_degil; gerçek bekçiye giden istekler değişmez", async () => {
    await bekciHazirla("bedesten", "yargitay");
    const k = yargitayKunye(benzersiz("U"));
    yanitlayici = (i) => sonuc({ ogeler: i.kaynak === "yargitay" ? [k] : [], toplam: i.kaynak === "yargitay" ? 1 : 0, uyarilar: [] });
    const z = await federasyonAra(baglam(), { metin: "kira", ...IKI_YARGITAY_PARCASI });
    expect(z.kaynaklar_durumu.map((x) => x.kaynak)).not.toContain("arsiv");
    expect(z.uyari.filter((u) => u.startsWith("arsiv_"))).toEqual([]);
    expect(istekler.map((i) => `${i.kaynak}/${i.islem}`).sort()).toEqual(["bedesten/ara", "yargitay/ara", "yargitay/ara"]);

    const { zarf } = await kararGetir(baglam(), { kimlik: "korpus:yargitay:1234" });
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
    expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "arsiv", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
    await arkaPlanBitti();
  });

  test("arşiv açıkken (boş sıcak/soğuk) canlı sonuçlar aynen gelir ve karar_getir canlıya düşer", async () => {
    await bekciHazirla("bedesten", "yargitay");
    const uuid = benzersiz("U");
    const k = yargitayKunye(uuid, { tr_uri: `tr://yargitay/9-hukuk-dairesi/${new Date().getFullYear()}-${++sayac}/2025-880`, esas_no: `${new Date().getFullYear()}/${sayac}` });
    const belge = await belgeUret(`Metin ${uuid}`);
    yanitlayici = (i) => (i.islem === "getir" ? sonuc(belge) : sonuc({ ogeler: i.kaynak === "yargitay" ? [k] : [], toplam: i.kaynak === "yargitay" ? 1 : 0, uyarilar: [] }));
    const { arsivBaglami } = await import("../src/arsiv/baglam");
    const acik = { ...baglam(), arsiv: { ...arsivBaglami(env), embed: async () => { throw new Error("testte_gomme_yok"); } } }; // gömme sahte: AI bağlamasına gidilmez
    const kapali = await federasyonAra(baglam(), { metin: "kira bedeli" });
    const z = await federasyonAra(acik, { metin: "kira bedeli" });
    expect(z.sonuclar).toEqual(kapali.sonuclar); // arşiv boş/kısmen hatalı: canlı sonuçlar AYNEN
    const g = await kararGetir(acik, { kimlik: k.kimlik });
    expect(g.zarf.durum).toBe("sonuc_var");
    expect(g.zarf.kaynak).toBe("yargitay"); // arşivde yok → canlı
    await arkaPlanBitti();
  });
});
