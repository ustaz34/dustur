// KVKK Kurul karar özetleri adaptörü testleri: `src/kaynak/adaptorler/kvkk.ts` (+ `src/kurul-kvkk.ts`).
//
// Hiçbir test ağa çıkmaz: `fetch` her zaman enjekte edilen sahte işlevdir; global `fetch` her testte patlatılır. Fixture'lar `gateway/test/fixtures/kvkk/` altındadır ve
// TLS köprüsü üzerinden (Cloudflare Container, 2026-12-20) alınmış gerçek sayfalardır (kisisel_veri: dusuk; Kurul kararları anonimleştirilmiş özetlerdir).
// Ev IP'sinden kvkk.gov.tr'ye istek atılmaz; bu dosya da atmaz.
//
// Kapsam: liste/arama ayrıştırması (başlık varyantları, sayfalama, toplam, sıralama), karar sayfası metni ve künyesi, hata yolları (kayma, boş, PDF, kimlik uyuşmazlığı, girdi
// denetimi), kapı (`kaynakCagirAyrintili`: aktif değilken ağ yok, `kap` çıkışı + köprü bağlaması) ve kayıt.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Env } from "../../../src/env";
import {
  ARAMA_YOLU,
  BOLUM_KIMLIGI,
  HOST,
  LISTE_YOLU,
  SORGU_AZAMI_KARAKTER,
  ara,
  baslikKararNo,
  baslikKonusu,
  getir,
  kvkkAdaptoru,
  listeAyristir,
  makaleKutusu,
  PDF_METIN_AZAMI_KARAKTER,
  tarihCikar,
} from "../../../src/kaynak/adaptorler/kvkk";
import "../../../src/kaynak/adaptorler/index";
import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucu, kanaryaSonucuNedenli, type KanaryaBozukNedeni } from "../../../src/kanarya-sonucu";
import { manifestler } from "../../../src/manifestler";
import { AramaSonucu, Belge, Kunye } from "../../../src/tipler";
import { pdfMetne } from "../../../src/kaynak/pdf";
import { PDF_ORNEKLERI } from "../altin/pdf-ornek";
import { pdfKur as resimliPdf } from "../pdf-kur";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { UA, bayt, html, istemciYap, sahteAg } from "../yardimci";

// `pdfMetne` varsayılan olarak GERÇEK çıkarımdır; yalnız metin tavanı testi tek seferlik büyük bir sonuç döndürür (8 milyon karakterlik gerçek PDF üretmek gerekmesin).
vi.mock("../../../src/kaynak/pdf", async (orijinal) => {
  const gercek = await orijinal<typeof import("../../../src/kaynak/pdf")>();
  return { ...gercek, pdfMetne: vi.fn(gercek.pdfMetne) };
});

const D = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "kvkk");
const LISTE = readFileSync(join(D, "kurul-karar-ozetleri.liste.html"), "utf8");
const KARAR_BAYT = new Uint8Array(readFileSync(join(D, "karar-8870-2024-2196.html")));
const KARAR = readFileSync(join(D, "karar-8870-2024-2196.html"), "utf8");

const LISTE_ADRESI = `https://${HOST}${LISTE_YOLU}`;
const KARAR_ADRESI = `https://${HOST}/Icerik/8870/2024-2196`;
const ENV = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;

// --- sentetik sayfa kurucuları -------------------------------------------------------------------------------------------

const oge = (yol: string, baslik: string): string =>
  `<div class="members__item d-flex justify-content-between"><div class="members__item-meta w-100"><h2>${baslik}</h2><a href="https://${HOST}${yol}" class="read-more">Devamını Gör</a></div></div>`;
const sonSayfaBagi = (n: number): string =>
  `<ul class="pagination"><li class="page-item"><a class="page-link" title="Son Sayfa" href="https://${HOST}${LISTE_YOLU}?page=${n}">»</a></li></ul>`;
const liste = (ogeler: string[], son?: number): string =>
  `<html><body><section class="members"><div class="row"><div class="col-lg-8">${ogeler.join("\n")}</div></div></section>${son === undefined ? "" : sonSayfaBagi(son)}</body></html>`;
const baslikOf = (konu: string, tarih: string, no: string): string => `&quot;${konu}” hakkında Kişisel Verileri Koruma Kurulunun ${tarih} tarihli ve ${no} sayılı Karar Özeti`;
/** Gerçek sayfadaki künye tablosu biçimi: `<tr><td><strong>Etiket</strong></td><td>:</td><td>Değer</td></tr>`. */
const kunyeTablosu = (satirlar: Record<string, string>): string =>
  `<table><tbody>${Object.entries(satirlar)
    .map(([e, d]) => `<tr><td><strong>${e}</strong></td><td>:</td><td>${d}</td></tr>`)
    .join("")}</tbody></table>`;
const makale = (icerik: string): string => `<html><body><div class="aside">YAN SUTUN</div><div class="news__detail-article">${icerik}</div><div class="alt">ALT</div></body></html>`;

function hata(f: () => Promise<unknown>): Promise<AdaptorHatasi> {
  return f().then(
    () => {
      throw new Error("hata bekleniyordu");
    },
    (e: unknown) => {
      expect(e).toBeInstanceOf(AdaptorHatasi);
      return e as AdaptorHatasi;
    },
  );
}

let globalFetch: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  globalFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});
afterEach(async () => {
  await istemcileriKapat();
  expect(globalFetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// ========================================================================================================================
// Ayrıştırma yardımcıları
// ========================================================================================================================

describe("başlık ayrıştırma", () => {
  test.each([
    ["Kişisel Verileri Koruma Kurulunun 26/12/2024 tarihli ve 2024/2196 sayılı Karar Özeti", "2024-12-26"],
    ["Kurulunun 07/11/2024 tarih ve 2024/1899 sayılı Karar Özeti", "2024-11-07"],
    ["Kurulunun 07.11.2024 tarih ve 2024/1899 sayılı Karar Özeti", "2024-11-07"],
    ["Kurulunun 10.06.2026 Tarihli ve 2026/1183 Sayılı Karar Özeti", "2026-06-10"],
    ["Kurulunun 1 / 2 / 2025 tarihli ve 2025/9 sayılı", "2025-02-01"],
  ])("tarih_cikarilir %s", (metin, beklenen) => {
    expect(tarihCikar(metin)).toBe(beklenen);
  });

  test.each([["tarihsiz başlık"], ["31/02/2024 tarihli"], ["99/99/2024"], [""], ["26/12/1850"]])("tarih_cikarilamazsa_null %s", (metin) => {
    expect(tarihCikar(metin)).toBeNull();
  });

  test.each([
    ["26/12/2024 tarihli ve 2024/2196 sayılı Karar Özeti", { yil: 2024, sira: 2196 }],
    ["10.06.2026 Tarihli ve 2026/1183 Sayılı Karar Özeti", { yil: 2026, sira: 1183 }],
    ["tarih ve 2024 / 592 sayılı", { yil: 2024, sira: 592 }],
  ])("karar_no_cikarilir %s", (metin, beklenen) => {
    expect(baslikKararNo(metin)).toStrictEqual(beklenen);
  });

  test.each([["numara yok"], ["1850/12 sayılı"], ["2024/2196 karar"]])("karar_no_cikarilamazsa_null %s", (metin) => {
    expect(baslikKararNo(metin)).toBeNull();
  });

  test.each([
    ["\"Konu A” hakkında Kişisel Verileri Koruma Kurulunun 26/12/2024 tarihli", "Konu A"],
    ["\"Konu B\" hakkında Kişisel Verileri Koruma Kurulunun 26/12/2024 tarihli", "Konu B"],
    ["“Konu C hakkında” Kişisel Verileri Koruma Kurulunun 10.06.2026", "Konu C"],
    ["Konu D ile ilgili Kişisel Verileri Koruma Kurulunun 10.06.2026", "Konu D"],
  ])("baslik_konusu %s", (baslik, beklenen) => {
    expect(baslikKonusu(baslik)).toBe(beklenen);
  });

  test("baslik_konusu_kalip_yoksa_null_baslik_konu_sayilmaz", () => {
    expect(baslikKonusu("Başlıkta kalıp yok")).toBeNull();
    expect(baslikKonusu("hakkında Kişisel Verileri Koruma Kurulunun")).toBeNull();
  });

  test("baslik_konusu_en_cok_200_karakter", () => {
    const uzun = "a".repeat(500);
    const konu = baslikKonusu(`${uzun} hakkında Kişisel Verileri Koruma Kurulunun 26/12/2024`);
    expect([...konu!].length).toBeLessThanOrEqual(200);
  });
});

describe("liste ayrıştırma", () => {
  test("members__item_kardes_sinifi_oge_basi_sayilmaz", () => {
    // `members__item-meta` tire nedeniyle `\b` ile eşleşirdi: 10 öğe 20 blok sayılır ve her seferinde ayrıştırma kayması uyarısı çıkardı.
    const l = listeAyristir(LISTE);
    expect(l.ogeler).toHaveLength(10);
    expect(l.atlanan).toBe(0);
    expect(l.sonSayfa).toBe(36);
  });

  test("bolum_yoksa_ayristirma_kaymasi", () => {
    expect(() => listeAyristir("<html><body><div class=\"members\">x</div></body></html>")).toThrow(AdaptorHatasi);
    try {
      listeAyristir("<html><body>yok</body></html>");
    } catch (e) {
      expect(e).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_bolumu_yok" });
    }
  });

  test("tekrar_eden_baglanti_bir_kez_sayilir", () => {
    const o = oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"));
    const l = listeAyristir(liste([o, o]));
    expect(l.ogeler).toHaveLength(1);
    expect(l.atlanan).toBe(1);
  });

  test("oge_tavani_50", () => {
    const ogeler = Array.from({ length: 60 }, (_, i) => oge(`/Icerik/${i + 1}/2024-${i + 1}`, baslikOf("K", "01/01/2024", `2024/${i + 1}`)));
    expect(listeAyristir(liste(ogeler)).ogeler).toHaveLength(50);
  });

  test("sayfalama_baglantisi_yalniz_liste_adreslerinden_okunur", () => {
    const sayfa = `${liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))])}<a href="https://${HOST}/baska?page=99">x</a><a href="https://${HOST}${LISTE_YOLU}?page=7">7</a>`;
    expect(listeAyristir(sayfa).sonSayfa).toBe(7);
  });
});

// ========================================================================================================================
// ara
// ========================================================================================================================

describe("ara", () => {
  test("ara_liste_ayristirilir", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    const sonuc = await ara(istemci, {});
    AramaSonucu.parse(sonuc);
    expect(ag.cagri).toBe(1);
    expect(ag.istekler[0]!.yontem).toBe("GET");
    expect(ag.istekler[0]!.url).toBe(LISTE_ADRESI);
    expect(ag.istekler[0]!.basliklar.get("user-agent")).toBe(UA);

    expect(sonuc.ogeler).toHaveLength(10);
    expect(sonuc.toplam).toBe(351); // 36 sayfa: (36 − 1) × 10 + 1 alt sınır
    expect(sonuc.uyarilar).toStrictEqual(["sonuc_tavani_kesildi"]);
    for (const k of sonuc.ogeler) {
      expect(k.tip).toBe("karar");
      if (k.tip !== "karar") continue;
      Kunye.parse(k);
      expect(k).toMatchObject({ kaynak: "kvkk", tur: "KVKK_KURUL_KARARI", mahkeme: "Kişisel Verileri Koruma Kurulu", esas_no: "" });
      expect(k.kimlik).toMatch(/^kvkk:(?:19|20)[0-9]{2}-[0-9]{1,6}$/);
      expect(k.resmi_link).toMatch(/^https:\/\/www\.kvkk\.gov\.tr\/Icerik\/[0-9]+\/(?:19|20)[0-9]{2}-[0-9]+$/);
      expect(k.tr_uri).toBe(`tr://kurul/kvkk/${k.kimlik.slice("kvkk:".length)}`);
      expect(k.karar_tarihi).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
      expect(k.daire).not.toBeNull();
    }
    const k = sonuc.ogeler.find((o) => o.tip === "karar" && o.kimlik === "kvkk:2024-2196");
    expect(k).toMatchObject({
      karar_no: "2024/2196",
      karar_tarihi: "2024-12-26",
      resmi_link: KARAR_ADRESI,
      tr_uri: "tr://kurul/kvkk/2024-2196",
    });
    expect((k as { daire: string }).daire).toMatch(/^Plastik ev gereçleri ve temizlik ürünleri üretimi yapan veri sorumlusu/);
  });

  test("baslik_varyantlari_tarih_ve_numarayi_verir", async () => {
    const { istemci } = istemciYap("kvkk", html(LISTE));
    const sonuc = await ara(istemci, {});
    const haritasi = new Map(sonuc.ogeler.flatMap((o) => (o.tip === "karar" ? [[o.kimlik, o.karar_tarihi] as const] : [])));
    expect(haritasi.get("kvkk:2026-1183")).toBe("2026-06-10"); // "10.06.2026 Tarihli ve 2026/1183 Sayılı"
    expect(haritasi.get("kvkk:2024-1899")).toBe("2024-11-07"); // "07/11/2024 tarih ve"
    expect(haritasi.get("kvkk:2024-592")).toBe("2024-04-18");
    // Kapanış tırnağı "hakkında”" biçiminde (tırnak hakkında'dan SONRA) olan başlıkta da konu çıkar.
    const ilk = sonuc.ogeler.find((o) => o.tip === "karar" && o.kimlik === "kvkk:2026-1183");
    expect((ilk as { daire: string }).daire).toMatch(/^Bir tasarruf finansman şirketi/);
  });

  test("sonuclar_sayfa_icinde_tarihe_gore_azalan_liste_sirasi_tarih_sirasi_degil", async () => {
    const ozgun = listeAyristir(LISTE).ogeler.map((o) => tarihCikar(o.baslik)!);
    expect([...ozgun]).not.toStrictEqual([...ozgun].sort().reverse()); // kaynak listesi tarih sırasında DEĞİL
    const { istemci } = istemciYap("kvkk", html(LISTE));
    const sonuc = await ara(istemci, {});
    const tarihler = sonuc.ogeler.map((o) => (o.tip === "karar" ? o.karar_tarihi! : ""));
    expect(tarihler).toStrictEqual([...tarihler].sort().reverse());
    expect(sonuc.ogeler[0]).toMatchObject({ kimlik: "kvkk:2026-1183" });
  });

  test("sayfa_2_adresi_ve_toplam_alt_siniri", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    const sonuc = await ara(istemci, { sayfa: 2 });
    expect(ag.istekler[0]!.url).toBe(`${LISTE_ADRESI}?page=2`);
    expect(sonuc.toplam).toBe(351);
    expect(sonuc.uyarilar).toContain("sonuc_tavani_kesildi");
  });

  test("son_sayfada_toplam_kesin_ve_tavan_uyarisi_yok", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE)); // son sayfa bağlantısı ?page=36
    const sonuc = await ara(istemci, { sayfa: 36 });
    expect(ag.istekler[0]!.url).toBe(`${LISTE_ADRESI}?page=36`);
    expect(sonuc.toplam).toBe(35 * 10 + 10);
    expect(sonuc.uyarilar).toStrictEqual([]);
  });

  test("tek_sayfalik_arama_sonucunun_toplami_oge_sayisidir", async () => {
    const { istemci } = istemciYap("kvkk", html(liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5")), oge("/Icerik/2/2024-6", baslikOf("B", "02/01/2024", "2024/6"))])));
    const sonuc = await ara(istemci, { sorgu: "açık rıza" });
    expect(sonuc.ogeler).toHaveLength(2);
    expect(sonuc.toplam).toBe(2);
    expect(sonuc.uyarilar).toStrictEqual([]);
  });

  test("sorgu_sitenin_arama_adresine_gider", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    await ara(istemci, { sorgu: "veri ihlali & şikâyet" });
    const url = new URL(ag.istekler[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe(`https://${HOST}${ARAMA_YOLU}`);
    expect(url.searchParams.get("parent")).toBe(BOLUM_KIMLIGI);
    expect(url.searchParams.get("q")).toBe("veri ihlali & şikâyet");
    expect(url.searchParams.has("page")).toBe(false);
  });

  test("sorgu_ve_sayfa_birlikte", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    await ara(istemci, { sorgu: "kamera", sayfa: 3 });
    const url = new URL(ag.istekler[0]!.url);
    expect(url.searchParams.get("q")).toBe("kamera");
    expect(url.searchParams.get("page")).toBe("3");
  });

  test("bos_ya_da_bosluk_sorgu_listeye_gider", async () => {
    for (const sorgu of ["", "   ", null]) {
      const { istemci, ag } = istemciYap("kvkk", html(LISTE));
      await ara(istemci, { sorgu });
      expect(ag.istekler[0]!.url, JSON.stringify(sorgu)).toBe(LISTE_ADRESI);
    }
  });

  test("yil_ve_tarih_suzgeci_yalniz_getirilen_sayfada_istemci_tarafi", async () => {
    const { istemci } = istemciYap("kvkk", html(LISTE));
    const yil = await ara(istemci, { yil: 2024 });
    expect(yil.ogeler.length).toBe(9);
    expect(yil.ogeler.every((o) => o.tip === "karar" && o.karar_tarihi!.startsWith("2024-"))).toBe(true);
    expect(yil.uyarilar).toContain("istemci_tarafi_suzme");
    expect(yil.uyarilar).toContain("sonuc_tavani_kesildi");
    expect(yil.toplam).toBe(351); // toplam süzgeçten ETKİLENMEZ (sitedeki sayım)

    const aralik = await ara(istemciYap("kvkk", html(LISTE)).istemci, { tarih_bas: "2024-08-01", tarih_bit: "2024-11-30" });
    expect(aralik.ogeler.map((o) => (o.tip === "karar" ? o.kimlik : ""))).toStrictEqual([
      "kvkk:2024-1899",
      "kvkk:2024-1898",
      "kvkk:2024-1393",
      "kvkk:2024-1361",
      "kvkk:2024-1359",
      "kvkk:2024-1350",
    ]);
  });

  test("suzgec_hicbir_oge_birakmazsa_bos_ogeler_toplam_korunur", async () => {
    const { istemci } = istemciYap("kvkk", html(LISTE));
    const sonuc = await ara(istemci, { yil: 2010 });
    expect(sonuc.ogeler).toStrictEqual([]);
    expect(sonuc.toplam).toBe(351);
    expect(sonuc.uyarilar).toContain("istemci_tarafi_suzme");
  });

  test("bos_sorgulu_sonuc_sessiz_degil_kayma_uyarisi_tasir", async () => {
    // Kanıtsız boş bölümde "sonuç yok" ile kayma tek yanıttan ayırt edilemez → boş sonuç ama açık uyarıyla (asla sessiz `{ogeler:[], toplam:0}`).
    const { istemci, ag } = istemciYap("kvkk", html(liste([])));
    const sonuc = await ara(istemci, { sorgu: "olmayan bir ifade" });
    expect(sonuc).toStrictEqual({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(ag.cagri).toBe(1);
  });

  test("bos_sorgusuz_ilk_sayfa_liste_bos_kaymasi", async () => {
    // Canlı liste 36 sayfadır: sorgusuz ilk sayfa asla boş olmaz. Kanıt olmasa da boş bölüm kaymadır.
    const { istemci } = istemciYap("kvkk", html(liste([])));
    expect(await hata(() => ara(istemci, {}))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_bos" });
  });

  test("bos_sonuc_ikinci_sayfada_sayfa_toplamin_otesinde", async () => {
    const { istemci } = istemciYap("kvkk", html(liste([])));
    const h = await hata(() => ara(istemci, { sayfa: 2 }));
    expect(h).toMatchObject({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde" });
  });

  test("bozuk_sayfa_ayristirma_hatasi", async () => {
    // 1) Bölüm hiç yok (site biçimi değişti / hata sayfası 200 ile döndü).
    const bolumsuz = await hata(() => ara(istemciYap("kvkk", html("<html><body><p>Bir şey oldu</p></body></html>")).istemci, {}));
    expect(bolumsuz).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_bolumu_yok" });
    // 2) Öğe blokları var, hiçbiri okunamıyor (başlık/bağlantı yok): boş sonuç DEĞİL, kayma.
    const okunamaz = `<html><body><section class="members"><div class="members__item"><span>x</span></div><div class="members__item"><span>y</span></div></section></body></html>`;
    const bozuk = await hata(() => ara(istemciYap("kvkk", html(okunamaz)).istemci, {}));
    expect(bozuk).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
  });

  test("kismen_okunamayan_oge_atlanir_ve_kayma_uyarisi_verilir", async () => {
    const iyi = oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"));
    const kotu = `<div class="members__item"><div class="members__item-meta"><span>başlıksız</span></div></div>`;
    const { istemci } = istemciYap("kvkk", html(liste([kotu, iyi])));
    const sonuc = await ara(istemci, {});
    expect(sonuc.ogeler).toHaveLength(1);
    expect(sonuc.uyarilar).toStrictEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("numarasi_okunamayan_baslik_sayfa_kimligiyle_kunye_ve_tr_uri_uyarisi", async () => {
    const { istemci } = istemciYap("kvkk", html(liste([oge("/Icerik/777/karar-ozeti", "Numarasız bir başlık")])));
    const sonuc = await ara(istemci, {});
    expect(sonuc.ogeler[0]).toMatchObject({ kimlik: "kvkk:s777", karar_no: null, tr_uri: null, karar_tarihi: null, daire: null });
    expect(sonuc.uyarilar).toContain("tr_uri_uretilemedi");
  });

  test("kaynak_hatalari_olduklari_gibi_gecer", async () => {
    const { istemci } = istemciYap("kvkk", html("hata", 503));
    const h = await hata(() => ara(istemci, {}));
    expect(h.sebep).toMatch(/^(?:http_503|kaynak_kapali|tr_isci_cevrimdisi|baglanti_kesildi)$/);
  });

  test.each([
    [{ sorgu: 5 }, "gecersiz_sorgu"],
    [{ sorgu: "a".repeat(SORGU_AZAMI_KARAKTER + 1) }, "gecersiz_sorgu"],
    [{ yil: 1899 }, "gecersiz_yil"],
    [{ yil: 2101 }, "gecersiz_yil"],
    [{ yil: 2024.5 }, "gecersiz_yil"],
    [{ yil: "2024" }, "gecersiz_yil"],
    [{ tarih_bas: "2024-12-31", tarih_bit: "2024-01-01" }, "gecersiz_tarih"],
    [{ tarih_bas: "2024-02-30" }, "gecersiz_tarih"],
    [{ sayfa: 0 }, "gecersiz_sayfalama"],
    [{ sayfa: 1.5 }, "gecersiz_sayfalama"],
    [{ sayfa: 201 }, "gecersiz_sayfalama"],
  ])("gecersiz_girdi_istek_atilmadan_reddedilir %j", async (govde, ayrinti) => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    const h = await hata(() => ara(istemci, govde as Record<string, unknown>));
    expect(h).toMatchObject({ sebep: "ayristirma", ayrinti });
    expect(ag.cagri).toBe(0);
  });

  test("sorgu_sinirinda_kabul_edilir", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    await ara(istemci, { sorgu: "a".repeat(SORGU_AZAMI_KARAKTER) });
    expect(ag.cagri).toBe(1);
  });
});

// ========================================================================================================================
// getir
// ========================================================================================================================

describe("getir", () => {
  const yanit = (): Response => html(KARAR);

  test("getir_html_metin", async () => {
    const { istemci, ag } = istemciYap("kvkk", () => new Response(KARAR_BAYT, { status: 200, headers: { "content-type": "text/html; charset=UTF-8" } }));
    const belge = await getir(istemci, { yol: "/Icerik/8870/2024-2196" });
    Belge.parse(belge);
    expect(ag.cagri).toBe(1);
    expect(ag.istekler[0]!.url).toBe(KARAR_ADRESI);
    expect(belge.mime).toBe("text/html");
    expect(belge.uyarilar).toStrictEqual([]);
    // Metin: karar özeti kutusunun içeriği; sayfa gezinmesi/yan sütun DEĞİL.
    expect(belge.metin).toContain("Karar Tarihi : 26/12/2024");
    expect(belge.metin).toContain("Karar No : 2024/2196");
    expect(belge.metin).toMatch(/Konu Özeti : Plastik ev gereçleri/);
    expect(belge.metin).toContain("idari para cezası uygulanmasına karar verilmiştir.");
    expect(belge.metin).not.toContain("Anasayfa");
    expect(belge.metin).not.toContain("Başkanın Mesajı");
    expect(belge.metin).not.toMatch(/<\/?[a-z][^>]*>/i);
    expect(belge.metin).not.toContain("function(");
    // Ham: sayfanın baytları (sha256 ve base64 tutarlı).
    expect(belge.ham_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(belge.ham_b64).not.toBeNull();
    expect(Buffer.from(belge.ham_b64!, "base64").equals(Buffer.from(KARAR_BAYT))).toBe(true);
    // Künye.
    const k = belge.kunye!;
    expect(k.tip).toBe("karar");
    if (k.tip !== "karar") return;
    expect(k).toMatchObject({
      kaynak: "kvkk",
      kimlik: "kvkk:2024-2196",
      tur: "KVKK_KURUL_KARARI",
      mahkeme: "Kişisel Verileri Koruma Kurulu",
      esas_no: "",
      karar_no: "2024/2196",
      karar_tarihi: "2024-12-26",
      resmi_link: KARAR_ADRESI,
      tr_uri: "tr://kurul/kvkk/2024-2196",
    });
    expect(k.daire).toMatch(/^Plastik ev gereçleri ve temizlik ürünleri üretimi yapan veri sorumlusu/);
  });

  test("getir_tam_adresle_ayni_sonuc", async () => {
    const a = await getir(istemciYap("kvkk", yanit).istemci, { yol: "/Icerik/8870/2024-2196" });
    const b = await getir(istemciYap("kvkk", yanit).istemci, { yol: ` ${KARAR_ADRESI} ` });
    expect(b).toStrictEqual(a);
  });

  test("getir_karar_no_ile_once_arama_sonra_sayfa", async () => {
    const { istemci, ag, saat } = istemciYap("kvkk", (_istek, sira) => (sira === 0 ? html(LISTE) : html(KARAR)));
    const belge = await getir(istemci, { karar_no: "2024/2196" });
    expect(ag.cagri).toBe(2);
    const arama = new URL(ag.istekler[0]!.url);
    expect(`${arama.origin}${arama.pathname}`).toBe(`https://${HOST}${ARAMA_YOLU}`);
    expect(arama.searchParams.get("q")).toBe("2024/2196");
    expect(ag.istekler[1]!.url).toBe(KARAR_ADRESI);
    expect(saat.bekler.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(5000 - 1); // 1 istek / 5 sn
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196" });
  });

  test("getir_karar_no_tire_biciminde_de_calisir", async () => {
    const { istemci, ag } = istemciYap("kvkk", (_i, sira) => (sira === 0 ? html(LISTE) : html(KARAR)));
    await getir(istemci, { karar_no: " 2024-2196 " });
    expect(new URL(ag.istekler[0]!.url).searchParams.get("q")).toBe("2024/2196");
  });

  test("getir_karar_no_eslesmezse_karar_bulunamadi", async () => {
    // Arama yanıtı TEK sayfa (sayfalama yok) ve okunabilir: yokluk söylenebilir.
    const tek = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5")), oge("/Icerik/2/2024-6", baslikOf("B", "02/01/2024", "2024/6"))]);
    const { istemci, ag } = istemciYap("kvkk", html(tek));
    const h = await hata(() => getir(istemci, { karar_no: "2024/9999" }));
    expect(h).toMatchObject({ sebep: "http_404", ayrinti: "karar_bulunamadi" });
    expect(ag.cagri).toBe(1);
  });

  test("getir_karar_no_birden_cok_sayfaya_denk_gelirse_karar_belirsiz", async () => {
    const iki = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5")), oge("/Icerik/2/baska-ad", baslikOf("B", "02/01/2024", "2024/5"))]);
    const { istemci, ag } = istemciYap("kvkk", html(iki));
    const h = await hata(() => getir(istemci, { karar_no: "2024/5" }));
    expect(h).toMatchObject({ sebep: "ayristirma", ayrinti: "karar_belirsiz" });
    expect(ag.cagri).toBe(1);
  });

  test("getir_ayni_kararin_iki_bagi_tek_eslesme_sayilir", async () => {
    const ayni = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5")), oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))]);
    const { istemci, ag } = istemciYap("kvkk", (_i, sira) => (sira === 0 ? html(ayni) : html(makale(`<h2 class="news__detail-article-title">${baslikOf("A", "01/01/2024", "2024/5")}</h2><p>Karar metni.</p>`))));
    const belge = await getir(istemci, { karar_no: "2024/5" });
    expect(ag.istekler[1]!.url).toBe(`https://${HOST}/Icerik/1/2024-5`);
    expect(belge.metin).toContain("Karar metni.");
  });

  test("getir_kimlik_uyusmazligi_baska_kararin_metni_donmez", async () => {
    const { istemci } = istemciYap("kvkk", yanit); // sayfa 2024/2196'dır
    const h = await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2197" }));
    expect(h).toMatchObject({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" });
  });

  test("getir_makale_kutusu_yoksa_ayristirma_kaymasi", async () => {
    const { istemci } = istemciYap("kvkk", html("<html><body><div class=\"icerik\">başka biçim</div></body></html>"));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "makale_kutusu_yok" });
  });

  test("getir_kirpilmis_sayfada_kutu_kapanmiyorsa_ayristirma_kaymasi", async () => {
    const { istemci } = istemciYap("kvkk", html('<html><body><div class="news__detail-article"><div><p>yarım'));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "makale_kutusu_yok" });
  });

  test("getir_bos_makale_karar_metni_bos", async () => {
    const { istemci } = istemciYap("kvkk", html(makale("  <!-- bos -->  ")));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "karar_metni_bos" });
  });

  test("getir_tablo_yoksa_baslikten_tarih_ve_konu", async () => {
    const sayfa = makale(`<h2 class="news__detail-article-title">${baslikOf("Konu X", "07.11.2024", "2024/1899")}</h2><p>Sadece metin.</p>`);
    const belge = await getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/9000/2024-1899" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-1899", karar_no: "2024/1899", karar_tarihi: "2024-11-07", daire: "Konu X" });
  });

  test("getir_adres_numarasiz_ama_sayfada_numara_varsa_kimlik_sayfadan", async () => {
    const sayfa = makale(kunyeTablosu({ "Karar Tarihi": "05/03/2023", "Karar No": "2023/321", "Konu Özeti": "Bir konu" }));
    const belge = await getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/555/karar-ozeti" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2023-321", karar_tarihi: "2023-03-05", daire: "Bir konu", tr_uri: "tr://kurul/kvkk/2023-321" });
    expect(belge.uyarilar).toStrictEqual([]);
  });

  test.each([
    [{}, "yol_ya_da_karar_no"],
    [{ yol: "", karar_no: "" }, "yol_ya_da_karar_no"],
    [{ yol: "/Icerik/1/2024-5", karar_no: "2024/5" }, "yol_ya_da_karar_no"],
    [{ yol: 5 }, "gecersiz_yol"],
    [{ karar_no: 2024 }, "gecersiz_karar_no"],
    [{ yol: "https://evil.example.com/Icerik/1/2024-5" }, "gecersiz_yol"],
    [{ yol: "http://www.kvkk.gov.tr/Icerik/1/2024-5" }, "gecersiz_yol"],
    [{ yol: "https://www.kvkk.gov.tr:8443/Icerik/1/2024-5" }, "gecersiz_yol"],
    [{ yol: "//www.kvkk.gov.tr/Icerik/1/2024-5" }, "gecersiz_yol"],
    [{ yol: "/Icerik/1/2024-5?x=1" }, "gecersiz_yol"],
    [{ yol: "/Icerik/1/2024-5#a" }, "gecersiz_yol"],
    [{ yol: "/Icerik/1/../2" }, "gecersiz_yol"],
    [{ yol: "/Icerik/1/.." }, "gecersiz_yol"],
    [{ yol: "/Icerik/1/." }, "gecersiz_yol"],
    [{ yol: "https://www.kvkk.gov.tr/Icerik/1/..." }, "gecersiz_yol"],
    [{ yol: "/Icerik/abc/2024-5" }, "gecersiz_yol"],
    [{ yol: "/search-decision?parent=5406" }, "gecersiz_yol"],
    [{ karar_no: "abc" }, "gecersiz_karar_no"],
    [{ karar_no: "1850/12" }, "gecersiz_karar_no"],
    [{ karar_no: "2024/" }, "gecersiz_karar_no"],
    [{ karar_no: "2024/1234567" }, "gecersiz_karar_no"],
  ])("gecersiz_girdi_istek_atilmadan_reddedilir %j", async (govde, ayrinti) => {
    const { istemci, ag } = istemciYap("kvkk", yanit);
    const h = await hata(() => getir(istemci, govde as Record<string, unknown>));
    expect(h).toMatchObject({ sebep: "ayristirma", ayrinti });
    expect(ag.cagri).toBe(0);
  });

  test("makale_kutusu_ic_ice_divleri_sayar", () => {
    const sayfa = '<div class="news__detail-article"><div><div>a</div>b</div>c</div><div>dışarıda</div>';
    expect(makaleKutusu(sayfa)).toBe("<div><div>a</div>b</div>c");
    expect(makaleKutusu('<div class="news__detail-article-baska">x</div>')).toBeNull();
    expect(makaleKutusu("<p>yok</p>")).toBeNull();
  });
});

// ========================================================================================================================
// Düzeltme turu 1 — I-1: liste ayrıştırma kayması sessiz boş sonuç vermez (gerçek liste fixture'ı + mutasyonlu kopyalar)
// ========================================================================================================================

/** Gerçek liste sayfasından üretilen mutasyonlu kopyalar (her biri sitenin olası bir biçim değişikliğini temsil eder). */
const OGE_ILK = LISTE.indexOf('<div class="members__item');
const SAYFALAMA_ILK = LISTE.indexOf('<nav aria-label="Page navigation example">');
const SAYFALAMA_SON = LISTE.indexOf("</nav>", SAYFALAMA_ILK) + "</nav>".length;
const MUTASYONLAR = {
  // 1) Öğe sınıfı yeniden adlandı: bölüm, bağlantılar ve sayfalama yerinde.
  oge_sinifi_yeniden_adlandi: LISTE.replaceAll("members__item", "uyeler__oge"),
  // 2) Öğeler yok ama bölümde sayfalama duruyor (sayfa sonuç gösteriyor, öğe düğümleri okunamıyor).
  bolum_bos_sayfalama_var: LISTE.slice(0, OGE_ILK) + LISTE.slice(SAYFALAMA_ILK),
  // 3) Başlık etiketi değişti (h2 → h3): öğe blokları var, başlık yok.
  baslik_etiketi_degisti: LISTE.replaceAll("<h2>", "<h3>").replaceAll("</h2>", "</h3>"),
  // 4) Karar bağlantıları başka bir yola taşındı: öğe blokları var, geçerli bağlantı yok.
  baglanti_yolu_degisti: LISTE.replaceAll("/Icerik/", "/Sayfa/"),
} as const;
/** Öğeler VE sayfalama yok: sayfanın sonuç gösterdiğine dair hiçbir iz kalmaz. */
const KANITSIZ_BOS = LISTE.slice(0, OGE_ILK) + LISTE.slice(SAYFALAMA_SON);

describe("liste kayması (I-1)", () => {
  test("mutasyon_kopyalari_gercekten_degismis_ve_gercek_sayfa_okunur", () => {
    expect(listeAyristir(LISTE).ogeler).toHaveLength(10);
    for (const m of Object.values(MUTASYONLAR)) expect(m).not.toBe(LISTE);
    expect(MUTASYONLAR.bolum_bos_sayfalama_var).toContain("title=\"Son Sayfa\"");
    expect(MUTASYONLAR.bolum_bos_sayfalama_var).not.toContain("members__item");
    expect(KANITSIZ_BOS).not.toContain("title=\"Son Sayfa\"");
    expect(KANITSIZ_BOS).toContain('<section class="members">');
  });

  test.each(Object.keys(MUTASYONLAR) as Array<keyof typeof MUTASYONLAR>)("listeAyristir_kaymayi_firlatir %s", (ad) => {
    expect(() => listeAyristir(MUTASYONLAR[ad])).toThrow(AdaptorHatasi);
    try {
      listeAyristir(MUTASYONLAR[ad]);
    } catch (e) {
      expect(e).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    }
  });

  test.each(Object.keys(MUTASYONLAR) as Array<keyof typeof MUTASYONLAR>)("ara_sorgusuz_kaymada_sessiz_bos_degil_hata %s", async (ad) => {
    const { istemci, ag } = istemciYap("kvkk", html(MUTASYONLAR[ad]));
    expect(await hata(() => ara(istemci, {}))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    expect(ag.cagri).toBe(1);
  });

  test.each(Object.keys(MUTASYONLAR) as Array<keyof typeof MUTASYONLAR>)("ara_sorgulu_kaymada_da_hata_uyari_degil %s", async (ad) => {
    const { istemci } = istemciYap("kvkk", html(MUTASYONLAR[ad]));
    expect(await hata(() => ara(istemci, { sorgu: "veri ihlali" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
  });

  test.each(Object.keys(MUTASYONLAR) as Array<keyof typeof MUTASYONLAR>)("getir_karar_no_liste_kaydiysa_karar_bulunamadi_DENMEZ %s", async (ad) => {
    const { istemci, ag } = istemciYap("kvkk", html(MUTASYONLAR[ad]));
    const h = await hata(() => getir(istemci, { karar_no: "2024/2196" }));
    expect(h).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    expect(h.ayrinti).not.toBe("karar_bulunamadi");
    expect(ag.cagri).toBe(1); // sayfa isteği atılmadı
  });

  test("kanitsiz_bos_bolum_sorgusuz_ilk_sayfada_liste_bos_kaymasi", async () => {
    expect(() => listeAyristir(KANITSIZ_BOS)).not.toThrow(); // ayrıştırıcı kanıt görmedi: karar çağırandadır
    expect(await hata(() => ara(istemciYap("kvkk", html(KANITSIZ_BOS)).istemci, {}))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_bos" });
  });

  test("kanitsiz_bos_bolum_sorgulu_aramada_bos_sonuc_ve_kayma_uyarisi", async () => {
    const sonuc = await ara(istemciYap("kvkk", html(KANITSIZ_BOS)).istemci, { sorgu: "veri ihlali" });
    expect(sonuc).toStrictEqual({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("getir_karar_no_bos_aramada_yok_denmez_dogrulanamadi", async () => {
    const { istemci, ag } = istemciYap("kvkk", html(KANITSIZ_BOS));
    const h = await hata(() => getir(istemci, { karar_no: "2024/2196" }));
    expect(h).toMatchObject({ sebep: "indeks_yok", ayrinti: "bolumde_cikmadi/0" });
    expect(ag.cagri).toBe(1);
  });

  test("getir_karar_no_bazi_ogeler_okunamadiysa_yok_denmez", async () => {
    const kotu = `<div class="members__item"><div class="members__item-meta"><span>başlıksız</span></div></div>`;
    const iyi = oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"));
    const { istemci } = istemciYap("kvkk", html(liste([kotu, iyi])));
    expect(await hata(() => getir(istemci, { karar_no: "2024/9999" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "arama_sonucu_dogrulanamadi" });
  });

  test("getir_karar_no_okunabilir_tek_sayfa_sonuc_var_ama_eslesme_yoksa_karar_bulunamadi_kalir", async () => {
    const tek = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))]);
    const { istemci } = istemciYap("kvkk", html(tek));
    expect(await hata(() => getir(istemci, { karar_no: "2024/9999" }))).toMatchObject({ sebep: "http_404", ayrinti: "karar_bulunamadi" });
  });

  test("sayfa_icindeyse_bos_bolum_sayfalamayla_kayma_sayfa_toplamin_otesindeyse_sinir", async () => {
    // Sayfalama 5 sayfa diyor: 2. sayfa var olmalı → boş bölüm kayma; 9. sayfa toplamın ötesinde.
    const bos5 = liste([], 5);
    expect(await hata(() => ara(istemciYap("kvkk", html(bos5)).istemci, { sayfa: 2 }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    expect(await hata(() => ara(istemciYap("kvkk", html(bos5)).istemci, { sayfa: 5 }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    expect(await hata(() => ara(istemciYap("kvkk", html(bos5)).istemci, { sayfa: 9 }))).toMatchObject({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde" });
  });

  test("sonuc_kaniti_okunamayan_karar_baglantisi_ve_devam_baglantisi_ve_sayili_baslik", () => {
    // Öğe sınıfı hiç yok; yalnız (a) numaralı karar bağlantısı, (b) `read-more` bağlantısı ya da (c) "<yıl>/<no> sayılı" başlığı kalmış.
    const bolum = (icerik: string): string => `<html><body><section class="members">${icerik}</section></body></html>`;
    const a = bolum(`<div class="satir"><a href="https://${HOST}/Icerik/12/2024-5">x</a></div>`);
    const b = bolum(`<div class="satir"><a href="https://${HOST}/Icerik/777/karar-ozeti" class="devam read-more">Devamını Gör</a></div>`);
    const c = bolum(`<div class="satir"><h2>${baslikOf("A", "01/01/2024", "2024/5")}</h2></div>`);
    for (const sayfa of [a, b, c]) expect(() => listeAyristir(sayfa)).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" }));
  });

  test("kenar_cubugu_haber_baglantilari_sonuc_kaniti_degildir", () => {
    // Gerçek sayfanın kenar çubuğu gibi: `/Icerik/<n>/<haber-adı>` bağlantıları yalnız. Kanıt yok → ayrıştırıcı kayma görmez.
    const sayfa = `<html><body><section class="members"><div class="sidebar-widget__item"><a href="https://${HOST}/Icerik/9297/avrupa-vaka-cozumleme-calistayi" title="x"><h5>Haber</h5></a></div></section></body></html>`;
    expect(listeAyristir(sayfa).ogeler).toStrictEqual([]);
  });

  test("ic_ice_section_bolumu_erken_kesmez", () => {
    const sayfa = `<html><body><section class="members"><section class="ic">x</section>${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}</section><section class="baska">${oge("/Icerik/2/2024-6", baslikOf("B", "01/01/2024", "2024/6"))}</section></body></html>`;
    const l = listeAyristir(sayfa);
    expect(l.ogeler.map((o) => o.yol)).toStrictEqual(["/Icerik/1/2024-5"]); // iç section kesmez; kardeş section'a taşmaz
  });

  test("members_ile_baslayan_baska_sinif_bolum_sayilmaz", () => {
    const sayfa = `<html><body><section class="members-banner">${oge("/Icerik/9/2024-9", baslikOf("Z", "01/01/2024", "2024/9"))}</section><section class="members">${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}</section></body></html>`;
    expect(listeAyristir(sayfa).ogeler.map((o) => o.yol)).toStrictEqual(["/Icerik/1/2024-5"]);
  });
});

// ========================================================================================================================
// Düzeltme turu 1 — I-2: kimlik kanıtı zorunlu (keyfi /Icerik/<n>/<ad> sayfası karar etiketi almaz)
// ========================================================================================================================

describe("getir: kimlik kanıtı (I-2)", () => {
  const duyuru = makale(`<h2 class="news__detail-article-title">Kamuoyu Duyurusu</h2><p>Duyuru metni. Önceki 2020/5 sayılı karar anımsatılır.</p>`);

  test("numarasiz_adres_ve_numarasiz_sayfa_karar_sayfasi_degil", async () => {
    for (const yol of ["/Icerik/123/herhangi-bir-sayfa", "/Icerik/9999/kamuoyu-duyurusu"]) {
      const { istemci, ag } = istemciYap("kvkk", html(duyuru));
      expect(await hata(() => getir(istemci, { yol }))).toMatchObject({ sebep: "ayristirma", ayrinti: "karar_sayfasi_degil" });
      expect(ag.cagri).toBe(1);
    }
  });

  test("duz_metindeki_baska_numara_kimlik_kaniti_degildir", async () => {
    // "2020/5 sayılı" gövde metninde geçer ama ne "Karar No :" tablosu ne de başlıktır.
    const { istemci } = istemciYap("kvkk", html(duyuru));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/9999/kamuoyu-duyurusu" }))).toMatchObject({ ayrinti: "karar_sayfasi_degil" });
  });

  test("adreste_numara_var_ama_sayfada_yoksa_kimlik_dogrulanamadi", async () => {
    const { istemci } = istemciYap("kvkk", html(duyuru));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/9999/2024-77" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
  });

  test("karar_no_ile_gelen_istekte_sayfada_numara_yoksa_kimlik_dogrulanamadi", async () => {
    const ikiliste = liste([oge("/Icerik/9999/kamuoyu-duyurusu", baslikOf("A", "01/01/2024", "2024/5"))]);
    const { istemci, ag } = istemciYap("kvkk", (_i, sira) => (sira === 0 ? html(ikiliste) : html(duyuru)));
    expect(await hata(() => getir(istemci, { karar_no: "2024/5" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
    expect(ag.cagri).toBe(2);
  });

  test("tanidik_karar_sayfalari_degismeden_calisir_gercek_fixture", async () => {
    const belge = await getir(istemciYap("kvkk", html(KARAR)).istemci, { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(belge.uyarilar).toStrictEqual([]);
  });

  test("sayfada_numara_var_adres_numarasizsa_kimlik_sayfadan_gelir", async () => {
    const sayfa = makale(kunyeTablosu({ "Karar Tarihi": "05/03/2023", "Karar No": "2023/321" }));
    const belge = await getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/555/karar-ozeti" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2023-321" });
  });
});

// ========================================================================================================================
// Düzeltme turu 1 — PDF kararları metne çevrilir (`pdfMetne`); boyut tavanları korunur
// ========================================================================================================================

/** `pdf_yardimci.metinli_pdf` karşılığı (ASCII, Helvetica): her sayfada bir satır metin; `null` sayfa metinsizdir. */
function pdfKur(sayfalar: Array<string | null>): Uint8Array {
  const enc = new TextEncoder();
  const nesneler: string[] = [];
  const sayfaNo = (i: number): number => 4 + 2 * i;
  nesneler.push("<< /Type /Catalog /Pages 2 0 R >>");
  nesneler.push(`<< /Type /Pages /Count ${sayfalar.length} /Kids [${sayfalar.map((_, i) => `${sayfaNo(i)} 0 R`).join(" ")}] >>`);
  nesneler.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  sayfalar.forEach((metin, i) => {
    nesneler.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${sayfaNo(i) + 1} 0 R >>`);
    const akis = metin === null ? "" : `BT /F1 10 Tf 10 100 Td (${metin.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj ET`;
    nesneler.push(`<< /Length ${akis.length} >>\nstream\n${akis}\nendstream`);
  });
  let cikti = "%PDF-1.4\n";
  const ofsetler: number[] = [];
  nesneler.forEach((govde, i) => {
    ofsetler.push(cikti.length);
    cikti += `${i + 1} 0 obj\n${govde}\nendobj\n`;
  });
  const xref = cikti.length;
  cikti += `xref\n0 ${nesneler.length + 1}\n0000000000 65535 f \n${ofsetler.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  cikti += `trailer\n<< /Size ${nesneler.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc.encode(cikti);
}
const pdfYanit = (icerik: Uint8Array, tur = "application/pdf"): Response => bayt(icerik, 200, { "content-type": tur });
const ornekPdf = (ad: string): Uint8Array => {
  const o = PDF_ORNEKLERI.find((x) => x.ad === ad);
  if (!o) throw new Error(`örnek yok: ${ad}`);
  return Uint8Array.from(atob(o.base64), (c) => c.charCodeAt(0));
};
const KARAR_PDF_SAYFALARI = [
  "Kisisel Verileri Koruma Kurulunun 26/12/2024 tarihli ve 2024/2196 sayili Karar Ozeti",
  "Karar Tarihi : 26/12/2024",
  "Karar No : 2024/2196",
];

describe("getir: PDF karar (spec: pdfMetne)", () => {
  test("getir_pdf_metin", async () => {
    const pdf = pdfKur(KARAR_PDF_SAYFALARI);
    const { istemci, ag } = istemciYap("kvkk", () => pdfYanit(pdf));
    const belge = await getir(istemci, { yol: "/Icerik/8870/2024-2196" });
    Belge.parse(belge);
    expect(ag.cagri).toBe(1);
    expect(belge.mime).toBe("application/pdf");
    expect(belge.metin).toContain("Karar Ozeti");
    expect(belge.metin).toContain("Karar No : 2024/2196");
    expect(belge.metin.split("\n")).toHaveLength(3); // üç sayfa → üç satır (pdfMetne sayfaları "\n" ile birleştirir)
    expect(belge.metin).not.toMatch(/%PDF|endobj|stream/);
    // Ham: PDF'in baytları.
    expect(belge.ham_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Buffer.from(belge.ham_b64!, "base64").equals(Buffer.from(pdf))).toBe(true);
    // Künye: numara/tarih PDF metninden (adres slug'ıyla da tutarlı).
    expect(belge.kunye).toMatchObject({
      tip: "karar",
      kaynak: "kvkk",
      kimlik: "kvkk:2024-2196",
      tur: "KVKK_KURUL_KARARI",
      karar_no: "2024/2196",
      karar_tarihi: "2024-12-26",
      tr_uri: "tr://kurul/kvkk/2024-2196",
    });
    // PDF biçimi canlıda hiç görülmedi: künye (tarih/konu) düşük güvenli işaretlenir (kayıtlı `ayristirma_kaymasi_olasi`), yetkili gibi sunulmaz.
    expect(belge.uyarilar).toStrictEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("govdesi_resim_olan_pdf_kunyeyi_verir_metni_eksik_isaretler", async () => {
    const satirlar = KARAR_PDF_SAYFALARI.map((t, i) => [50, 780 - 20 * i, t] as const);
    const pdf = resimliPdf([{ metin: satirlar, resimler: [["G", 50, 200, 495, 480]] }], { G: { en: 2000, boy: 1900 } });
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdf));
    const belge = await getir(istemci, { yol: "/Icerik/8870/2024-2196" });
    expect(belge.uyarilar).toStrictEqual(["govde_resim_olabilir", "ayristirma_kaymasi_olasi"]);
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", karar_tarihi: "2024-12-26" });
  });

  test("pdf_metninden_konu_ve_tarih_kunyeye_gecer", async () => {
    // Test PDF'i ASCII'dir; Türkçe karakterli gerçekçi metin `pdfMetne` çıktısı olarak verilir (ayrıştırma metin üzerinde çalışır).
    vi.mocked(pdfMetne).mockResolvedValueOnce(
      `${baslikOf("Bir veri ihlali", "07.11.2024", "2024/1899")}\nKarar Tarihi : 07/11/2024\nKarar No : 2024/1899\nKonu Özeti : Veri ihlal bildirimi\nKurul kararı metni.`,
    );
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI)));
    const belge = await getir(istemci, { yol: "/Icerik/9000/2024-1899" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-1899", karar_no: "2024/1899", karar_tarihi: "2024-11-07", daire: "Veri ihlal bildirimi" });
  });

  test("pdf_imzasi_icerik_turu_html_olsa_da_taninir", async () => {
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI), "text/html; charset=UTF-8"));
    expect((await getir(istemci, { yol: "/Icerik/8870/2024-2196" })).mime).toBe("application/pdf");
  });

  test("adres_numarasiz_pdf_numarayi_metinden_alir", async () => {
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI)));
    const belge = await getir(istemci, { yol: "/Icerik/8870/karar-ozeti-pdf" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196" });
  });

  test("pdf_kimlik_uyusmazligi_baska_kararin_metni_donmez", async () => {
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI)));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2197" }))).toMatchObject({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" });
  });

  test("numarasiz_pdf_karar_sayilmaz", async () => {
    const pdf = pdfKur(["Kamuoyu duyurusu metni ve baska bir sey."]);
    expect(await hata(() => getir(istemciYap("kvkk", () => pdfYanit(pdf)).istemci, { yol: "/Icerik/8870/duyuru" }))).toMatchObject({ sebep: "ayristirma", ayrinti: "karar_sayfasi_degil" });
    expect(await hata(() => getir(istemciYap("kvkk", () => pdfYanit(pdf)).istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
  });

  test("karar_no_ile_gelen_istekte_pdf_sayfasi_da_cozulur", async () => {
    const { istemci, ag } = istemciYap("kvkk", (_i, sira) => (sira === 0 ? html(LISTE) : pdfYanit(pdfKur(KARAR_PDF_SAYFALARI))));
    const belge = await getir(istemci, { karar_no: "2024/2196" });
    expect(ag.cagri).toBe(2);
    expect(belge.mime).toBe("application/pdf");
  });

  test.each([
    ["metin_katmani_yok", pdfKur([null]), "metin_katmani_yok"],
    ["bozuk", new TextEncoder().encode("%PDF-1.4\nbu bir pdf degil"), "bozuk"],
    ["sifreli", ornekPdf("sifreli_kullanici_parolali"), "sifreli"],
  ])("pdf_donusturulemezse_acik_hata %s", async (_ad, pdf, ayrinti) => {
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdf));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti });
  });

  test("pdf_metni_tavani_asilirsa_pdf_metni_cok_buyuk", async () => {
    vi.mocked(pdfMetne).mockResolvedValueOnce("x".repeat(PDF_METIN_AZAMI_KARAKTER + 1));
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI)));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/8870/2024-2196" }))).toMatchObject({ sebep: "ayristirma", ayrinti: "pdf_metni_cok_buyuk" });
  });

  test("pdf_metni_tavanin_tam_sinirinda_kabul_edilir", async () => {
    // Sınır dahildir: tam `PDF_METIN_AZAMI_KARAKTER` karakter geçer (numara başta olmalı: kimlik kanıtı).
    const metin = `${KARAR_PDF_SAYFALARI[0]!} `.padEnd(PDF_METIN_AZAMI_KARAKTER, "y");
    vi.mocked(pdfMetne).mockResolvedValueOnce(metin);
    const { istemci } = istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI)));
    const belge = await getir(istemci, { yol: "/Icerik/8870/2024-2196" });
    expect(belge.metin).toHaveLength(PDF_METIN_AZAMI_KARAKTER);
  });

  test("pdf_tavani_html_tavaniyla_ayni_8_milyon_karakter", () => {
    expect(PDF_METIN_AZAMI_KARAKTER).toBe(8_000_000);
  });

  test("html_karar_pdf_degilse_pdfMetne_cagrilmaz", async () => {
    vi.mocked(pdfMetne).mockClear();
    await getir(istemciYap("kvkk", html(KARAR)).istemci, { yol: "/Icerik/8870/2024-2196" });
    expect(pdfMetne).not.toHaveBeenCalled();
  });
});

// ========================================================================================================================
// Düzeltme turu 2 — I-R1, M-R2, kısmi kayma, göreli sayfalama, M-R1 (PDF künyesi düşük güven)
// ========================================================================================================================

const OGE_BASI_DIZGESI = '<div class="members__item d-flex justify-content-between">';
/** Gerçek liste sayfasında yalnız `hangileri(i)` olan öğelerin sınıfını yeniden adlandırır (kısmi kayma). */
function ogeSiniflariniAdlandir(hangileri: (i: number) => boolean): string {
  let i = -1;
  return LISTE.replaceAll(OGE_BASI_DIZGESI, (m) => {
    i += 1;
    return hangileri(i) ? m.replace("members__item", "uyeler__oge") : m;
  });
}

describe("getir karar_no: çok sayfalı arama yanıtı yokluk kanıtı değildir (I-R1)", () => {
  test.each(["2024/9999", "2019/1"])("gercek_36_sayfalik_liste_arama_yaniti_olarak_%s_karar_bulunamadi_DENMEZ", async (no) => {
    const { istemci, ag } = istemciYap("kvkk", html(LISTE));
    const h = await hata(() => getir(istemci, { karar_no: no }));
    expect(h).toMatchObject({ sebep: "indeks_yok", ayrinti: "bolumde_cikmadi/10+" });
    expect(h.ayrinti).not.toBe("karar_bulunamadi");
    expect(ag.cagri).toBe(1);
  });

  test("iki_sayfalik_arama_yaniti_ilk_sayfada_eslesme_yoksa_dogrulanamadi", async () => {
    const iki = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))], 2);
    expect(await hata(() => getir(istemciYap("kvkk", html(iki)).istemci, { karar_no: "2024/9999" }))).toMatchObject({ sebep: "indeks_yok", ayrinti: "bolumde_cikmadi/1+" });
  });

  test("cok_sayfali_yanitta_ilk_sayfada_tek_eslesme_varsa_cozulur", async () => {
    const { istemci, ag } = istemciYap("kvkk", (_i, sira) => (sira === 0 ? html(LISTE) : html(KARAR)));
    const belge = await getir(istemci, { karar_no: "2024/2196" });
    expect(ag.cagri).toBe(2);
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196" });
  });

  test("sayfalamasi_tanimsiz_aramada_da_yokluk_soylenmez", async () => {
    // Sayfalama işaretleri var ama okunamıyor: kaç sayfa olduğu bilinmiyor.
    const belirsiz = `<html><body><section class="members">${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}</section><ul class="pagination"><li class="page-item"><a class="page-link" href="?p=2">2</a></li></ul></body></html>`;
    expect(await hata(() => getir(istemciYap("kvkk", html(belirsiz)).istemci, { karar_no: "2024/9999" }))).toMatchObject({ ayrinti: "bolumde_cikmadi/1+" });
  });
});

// Karar özetleri bölümünün dışında duran kararlar (27 Aralık 2026): adres elle yazılı listeden gelir, sayfa yine kendini kanıtlar. Sayfalar uydurmadır.
describe("getir: karar özetleri bölümünün dışındaki kararlar", () => {
  const DUYURU = (cumle: string) => makale(`<h2 class="news__detail-article-title">Veri İhlali Bildirimi</h2><p>Sentetik giriş.</p><p>${cumle}</p>`);
  const CUMLE = "Kurulun 24.01.2019 tarih ve 2019/10 sayılı Kararına ilişkin sentetik duyuru.";

  test("listedeki_numara_aramaya_gitmeden_acilir", async () => {
    for (const [karar_no, yol, tarih, sayfa] of [
      ["2019/10", "/Icerik/5362/Veri-Ihlali-Bildirimi", "2019-01-24", DUYURU(CUMLE)],
      ["2019-271", "/Icerik/5547/2019-271", "2019-09-18", makale(`<h2 class="news__detail-article-title">Sentetik konu hakkında Kişisel Verileri Koruma Kurulunun 18/09/2019 tarihli ve 2019/271 sayılı Kararı</h2><p>Sentetik metin.</p>`)],
    ] as const) {
      const { istemci, ag } = istemciYap("kvkk", html(sayfa));
      const belge = await getir(istemci, { karar_no });
      expect([ag.cagri, new URL(String(ag.istekler[0]!.url)).pathname], karar_no).toEqual([1, yol]);
      expect(belge.kunye, karar_no).toMatchObject({ kimlik: `kvkk:${karar_no.replace("/", "-")}`, karar_no: karar_no.replace("-", "/"), karar_tarihi: tarih, resmi_link: `https://www.kvkk.gov.tr${yol}` });
      expect(belge.uyarilar).toEqual([]);
    }
  });

  test("ayni_sayfa_adresiyle_de_o_karardir", async () => {
    for (const yol of ["/Icerik/5362/Veri-Ihlali-Bildirimi", "/Icerik/5362/veri-ihlali-bildirimi"]) {
      const belge = await getir(istemciYap("kvkk", html(DUYURU(CUMLE))).istemci, { yol }); // sayfayı numarası belirler
      expect(belge.kunye, yol).toMatchObject({ kimlik: "kvkk:2019-10", karar_tarihi: "2019-01-24" });
    }
  });

  test("numarasi_ve_tarihi_birlikte_dogrulanmayan_sayfa_verilmez", async () => {
    for (const cumle of ["Numarasız metin.", "24.01.2019 tarihinde duyuruldu; 2019/10 sayılı karar anılır.", CUMLE.replace("24.01.2019", "25.01.2019"), CUMLE.replace("2019/10 ", "2019/101 "), CUMLE.replace("2019/10 ", "2019/11 ")]) {
      const h = await hata(() => getir(istemciYap("kvkk", html(DUYURU(cumle))).istemci, { karar_no: "2019/10" }));
      expect(h, cumle).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
    }
    const baska = makale(`<h2 class="news__detail-article-title">Kurulun 18/09/2019 tarihli ve 2019/272 sayılı Kararı</h2><p>Metin.</p>`);
    expect(await hata(() => getir(istemciYap("kvkk", html(baska)).istemci, { karar_no: "2019/271" }))).toMatchObject({ ayrinti: "kimlik_uyusmazligi" });
  });
});

describe("getir: karar numarası yalnız künye/başlık alanında aranır (M-R2)", () => {
  const baslikli = (baslik: string, govde: string): string => makale(`<h2 class="news__detail-article-title">${baslik}</h2>${govde}`);

  test("gövde_metninde_alintilanan_Karar_No_kimlik_kaniti_degildir", async () => {
    const sayfa = baslikli("Kamuoyu Duyurusu", "<p>Karar No : 2020/5</p><p>Karar Tarihi : 01/02/2020</p>");
    const { istemci } = istemciYap("kvkk", html(sayfa));
    expect(await hata(() => getir(istemci, { yol: "/Icerik/9999/kamuoyu-duyurusu" }))).toMatchObject({ sebep: "ayristirma", ayrinti: "karar_sayfasi_degil" });
  });

  test("adreste_numara_var_gövdede_baska_numara_alintiliysa_kimlik_dogrulanamadi_degil_uyusmazlik_yok", async () => {
    // Slug 2020-5 ama sayfada künye yok; gövdedeki "Karar No : 2020/5" yalnız düz metindir.
    const sayfa = baslikli("Duyuru", "<p>Karar No : 2020/5</p>");
    expect(await hata(() => getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/9999/2020-5" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
  });

  test("makale_ortasindaki_tablo_baslik_künyesi_degildir", async () => {
    // İlk `<table>` bir paragraftan SONRA gelir: künye tablosu değil gövde tablosudur.
    const sayfa = baslikli("Duyuru", `<p>Giriş metni.</p>${kunyeTablosu({ "Karar No": "2020/5" })}`);
    expect(await hata(() => getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/9999/duyuru" }))).toMatchObject({ ayrinti: "karar_sayfasi_degil" });
  });

  test("tablo_hucresi_tam_numara_degilse_numara_sayilmaz", async () => {
    const sayfa = baslikli("Duyuru", kunyeTablosu({ "Karar No": "2020/5 ve 2020/6 sayılı kararlar" }));
    expect(await hata(() => getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/9999/duyuru" }))).toMatchObject({ ayrinti: "karar_sayfasi_degil" });
  });

  test("basligi_baska_karardan_soz_eden_duyuru_karar_etiketi_almaz", async () => {
    // "<yıl>/<no> sayılı" geçiyor ama "<tarih> tarihli ve <yıl>/<no> sayılı" Kurul kararı başlığı biçiminde DEĞİL.
    const sayfa = baslikli("Kurulun 2019/10 sayılı Kararına İlişkin Kamuoyu Duyurusu", "<p>Duyuru metni.</p>");
    expect(await hata(() => getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/9999/duyuru" }))).toMatchObject({ ayrinti: "karar_sayfasi_degil" });
  });

  test("gercek_kunye_tablosu_ve_basligi_calismaya_devam_eder", async () => {
    const belge = await getir(istemciYap("kvkk", html(KARAR)).istemci, { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", karar_no: "2024/2196", karar_tarihi: "2024-12-26" });
  });

  test("tarih_ve_konu_da_tablodan_gövde_metninden_degil", async () => {
    const sayfa = baslikli("Kamuoyu Duyurusu", `${kunyeTablosu({ "Karar No": "2023/321" })}<p>Karar Tarihi : 01/01/1999</p><p>Konu Özeti : Gövdede geçen konu</p>`);
    const belge = await getir(istemciYap("kvkk", html(sayfa)).istemci, { yol: "/Icerik/555/karar-ozeti" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2023-321", karar_tarihi: null, daire: null });
  });
});

describe("liste kısmi kayması: okunamayan öğe sessizce düşmez", () => {
  test("10_ogeden_9u_adlandirilmis_ilk_ogeyle_okunan_doner_ve_9_atlanan_sayilir", () => {
    const l = listeAyristir(ogeSiniflariniAdlandir((i) => i > 0));
    expect(l.ogeler).toHaveLength(1);
    expect(l.atlanan).toBe(9);
  });

  test("10_ogeden_yalniz_sonuncusu_adlandirilmis_9_okunan_1_atlanan", () => {
    const l = listeAyristir(ogeSiniflariniAdlandir((i) => i === 9));
    expect(l.ogeler).toHaveLength(9);
    expect(l.atlanan).toBe(1);
  });

  test("sapmasiz_gercek_sayfada_atlanan_0_ve_sayfalama_belirsiz_degil", () => {
    const l = listeAyristir(LISTE);
    expect([l.atlanan, l.sayfalamaBelirsiz, l.sonSayfa]).toEqual([0, false, 36]);
  });

  test.each([
    ["9_adlandirilmis", (i: number) => i > 0, 1],
    ["yalniz_sonuncu", (i: number) => i === 9, 9],
  ])("ara_okunani_doner_ve_acik_kayma_uyarisi_verir %s", async (_ad, secici, beklenenOge) => {
    const { istemci } = istemciYap("kvkk", html(ogeSiniflariniAdlandir(secici)));
    const sonuc = await ara(istemci, {});
    expect(sonuc.ogeler).toHaveLength(beklenenOge);
    expect(sonuc.uyarilar).toContain("ayristirma_kaymasi_olasi");
    expect(sonuc.toplam).toBe(351); // sayfalama sağlam: toplam alt sınırı değişmez
  });

  test("sapmasiz_gercek_sayfa_kayma_uyarisi_tasimaz", async () => {
    const sonuc = await ara(istemciYap("kvkk", html(LISTE)).istemci, {});
    expect(sonuc.uyarilar).toStrictEqual(["sonuc_tavani_kesildi"]);
  });

  test("getir_karar_no_hedef_okunan_ogelerde_yoksa_ve_bazilari_okunamadiysa_yok_denmez", async () => {
    // 2024/2196 ilk (okunan) öğedir; hedef son öğeyse ve o adlandırılmışsa okunan listede yoktur → `karar_bulunamadi` DEĞİL.
    const sayfa = ogeSiniflariniAdlandir((i) => i === 9);
    const { istemci } = istemciYap("kvkk", html(sayfa));
    expect(await hata(() => getir(istemci, { karar_no: "2024/592" }))).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "arama_sonucu_dogrulanamadi" });
  });

  test("basligi_olmayan_ama_baglantisi_olan_blok_tek_atlanan_sayilir", () => {
    // Blok öğe başı olarak tanındı (atlanan 1); bağlantısı bir de "tanınmayan öğe" olarak İKİNCİ KEZ sayılmaz.
    const baslıksız = `<div class="members__item"><div class="members__item-meta"><a href="https://${HOST}/Icerik/9/2024-9" class="read-more">Devamını Gör</a></div></div>`;
    const iyi = oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"));
    const l = listeAyristir(liste([baslıksız, iyi]));
    expect([l.ogeler.length, l.atlanan]).toEqual([1, 1]);
  });

  test("kenar_cubugundaki_haber_baglantilari_atlanan_sayilmaz", () => {
    const sayfa = `<html><body><section class="members">${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}<div class="sidebar-widget__item"><a href="https://${HOST}/Icerik/9297/haber-adi">x</a></div></section></body></html>`;
    expect(listeAyristir(sayfa).atlanan).toBe(0);
  });
});

describe("sayfalama bağlantıları: göreli adresler çözülür, okunamayan sayfalama uyarı verir", () => {
  const GOSTERIM = `https://${HOST}${LISTE_YOLU}?page=`;

  test("goreli_page_baglantilari_sayfa_adresine_gore_cozulur_toplam_dogru", async () => {
    const goreli = LISTE.replaceAll(GOSTERIM, "?page=");
    expect(goreli).not.toBe(LISTE);
    expect(goreli).not.toContain(GOSTERIM);
    const l = listeAyristir(goreli);
    expect(l.sonSayfa).toBe(36);
    expect(l.sayfalamaBelirsiz).toBe(false);
    const sonuc = await ara(istemciYap("kvkk", html(goreli)).istemci, {});
    expect(sonuc.toplam).toBe(351);
    expect(sonuc.uyarilar).toStrictEqual(["sonuc_tavani_kesildi"]);
  });

  test("kok_goreli_ve_yol_goreli_adresler_de_cozulur", () => {
    for (const on of [`${LISTE_YOLU}?page=`, "kurul-karar-ozetleri?page="]) {
      expect(listeAyristir(LISTE.replaceAll(GOSTERIM, on)).sonSayfa, on).toBe(36);
    }
  });

  test("arama_sayfasinda_goreli_page_baglantisi_arama_adresine_gore_cozulur", async () => {
    const sayfa = `<html><body><section class="members">${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}</section><a href="?page=4">4</a></body></html>`;
    const sonuc = await ara(istemciYap("kvkk", html(sayfa)).istemci, { sorgu: "veri" });
    expect(sonuc.toplam).toBe(31); // (4 − 1) × 10 + 1
    expect(sonuc.uyarilar).toContain("sonuc_tavani_kesildi");
  });

  test("arama_sayfasinda_yol_goreli_adres_arama_adresine_gore_cozulur_liste_adresine_gore_degil", async () => {
    // `search-decision?…&page=3` (yol-göreli): arama adresine göre `/search-decision`, liste adresine göre `/Icerik/5406/search-decision` olurdu.
    const sayfa = `<html><body><section class="members">${oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))}</section><a href="search-decision?parent=5406&amp;q=veri&amp;page=3">3</a></body></html>`;
    const sonuc = await ara(istemciYap("kvkk", html(sayfa)).istemci, { sorgu: "veri" });
    expect(sonuc.toplam).toBe(21); // (3 − 1) × 10 + 1
    expect(sonuc.uyarilar).toStrictEqual(["sonuc_tavani_kesildi"]);
  });

  test("liste_disi_yola_giden_page_baglantisi_sayfalama_izidir_ve_okunmus_sayfalamayla_birlikte_yoksayilir", () => {
    const disi = `<a href="https://${HOST}/baska/yol?page=2">2</a>`;
    const tek = liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))]);
    expect(listeAyristir(`${tek}${disi}`)).toMatchObject({ sonSayfa: null, sayfalamaBelirsiz: true });
    expect(listeAyristir(`${liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))], 7)}${disi}`)).toMatchObject({ sonSayfa: 7, sayfalamaBelirsiz: false });
  });

  test("tanimsiz_sayfalama_bicimi_toplami_10_sanmak_yerine_uyari_verir", async () => {
    // `page` parametresi yok (`?p=2`): sayfalama VAR (page-item) ama okunamıyor → `toplam` 10 olarak sessizce kesinleşmez.
    const gercek = LISTE.replaceAll("?page=", "?p=");
    const l = listeAyristir(gercek);
    expect([l.sonSayfa, l.sayfalamaBelirsiz]).toEqual([null, true]);
    const sonuc = await ara(istemciYap("kvkk", html(gercek)).istemci, {});
    expect(sonuc.toplam).toBe(10);
    expect(sonuc.uyarilar).toStrictEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("baska_ana_makinenin_page_baglantisi_sayfalama_sayilmaz", () => {
    const sayfa = `${liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))])}<a href="https://evil.example${LISTE_YOLU}?page=99">x</a>`;
    expect(listeAyristir(sayfa).sonSayfa).toBeNull();
  });

  // Sorgusuz liste 36 sayfadır: sayfa bağlantısı kalmadıysa sayfalamanın yapısı değişmiştir, 10 karar listenin tamamı değildir. Aramanın tek sayfası olağandır.
  test("sayfalama_hic_yoksa_sorgusuz_listede_kaymadir_aramada_degil", async () => {
    const tek = () => istemciYap("kvkk", html(liste([oge("/Icerik/1/2024-5", baslikOf("A", "01/01/2024", "2024/5"))]))).istemci;
    const sorgusuz = await ara(tek(), {});
    expect(sorgusuz).toMatchObject({ toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(kanaryaSonucuNedenli("kvkk", 1, { tamam: true, veri: sorgusuz }, 0).neden).toBe("kayma_uyarisi");
    expect(await ara(tek(), { sorgu: "açık rıza" })).toMatchObject({ toplam: 1, uyarilar: [] });
  });
});

describe("getir: PDF künyesi düşük güvenli (M-R1)", () => {
  const pdfIstemci = () => istemciYap("kvkk", () => pdfYanit(pdfKur(KARAR_PDF_SAYFALARI))).istemci;
  const sahteMetin = (metin: string) => vi.mocked(pdfMetne).mockResolvedValueOnce(metin);

  test("her_pdf_belgesi_kayitli_dusuk_guven_uyarisi_tasir_html_tasimaz", async () => {
    expect((await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" })).uyarilar).toStrictEqual(["ayristirma_kaymasi_olasi"]);
    expect((await getir(istemciYap("kvkk", html(KARAR)).istemci, { yol: "/Icerik/8870/2024-2196" })).uyarilar).toStrictEqual([]);
  });

  test("baslik_oncesi_baska_tarih_karar_tarihi_olmaz_tarih_basliktaki_sayili_cumleden_gelir", async () => {
    sahteMetin(`Yazdirma tarihi: 03/01/2025\n${baslikOf("Bir konu", "26/12/2024", "2024/2196")}\nMetin.`);
    const belge = await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ karar_no: "2024/2196", karar_tarihi: "2024-12-26" });
  });

  test("karar_cumlesinin_hemen_onundeki_pencerede_birden_cok_tarih_varsa_en_yakin_olan_alinir", async () => {
    sahteMetin("Basvuru 12/05/2020 ve 26/12/2024 tarihli ve 2024/2196 sayılı Karar Özeti");
    expect((await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" })).kunye).toMatchObject({ karar_tarihi: "2024-12-26" });
  });

  test("karar_cumlesinin_onunde_tarih_yoksa_uzaktaki_tarih_alinmaz", async () => {
    // Cümlenin hemen önünde tarih yok; 100+ karakter geride bir yazdırma tarihi var: karar tarihi olarak ALINMAZ.
    sahteMetin(`Yazdirma tarihi: 03/01/2025 ${"x".repeat(100)} Kurulunun tarihli ve 2024/2196 sayılı Karar Özeti`);
    const belge = await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", karar_tarihi: null });
  });

  test("etiket_ve_sayili_cumle_yoksa_tarih_null_ilk_rastlanan_tarih_alinmaz", async () => {
    sahteMetin("Karar No : 2024/2196\nKurum yazisi 03/01/2025 tarihlidir.");
    const belge = await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", karar_tarihi: null });
  });

  test("etiketli_Karar_Tarihi_satiri_basliktaki_cumleden_once_gelir", async () => {
    sahteMetin(`${baslikOf("K", "26/12/2024", "2024/2196")}\nKarar Tarihi : 27/12/2024\nKarar No : 2024/2196`);
    expect((await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" })).kunye).toMatchObject({ karar_tarihi: "2024-12-27" });
  });

  test("satirsiz_cikarimda_Konu_Ozeti_gövde_metnini_yakalamaz_daire_null", async () => {
    // Satır sonu yok: "Konu Özeti :" ardından gelen 300 karakterlik gövde `daire` OLMAZ.
    sahteMetin(`${baslikOf("", "26/12/2024", "2024/2196").replace(/^&quot;”? ?hakkında /, "")} Konu Özeti : ${"gövde ".repeat(60)}`);
    const belge = await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" });
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", daire: null });
  });

  test("etiket_ayri_satirdaysa_konu_alinir_ve_en_cok_200_karakter", async () => {
    sahteMetin(`${baslikOf("K", "26/12/2024", "2024/2196")}\nKonu Özeti : ${"a".repeat(300)}\nGövde.`);
    const k = (await getir(pdfIstemci(), { yol: "/Icerik/8870/2024-2196" })).kunye;
    expect(k?.tip === "karar" ? k.daire : null).toBe("a".repeat(200));
  });

  test("pdf_Karar_No_ayni_satirda_baska_metinle_birlikteyse_etiket_sayilmaz_basliga_bakilir", async () => {
    sahteMetin("Karar No : 2024/2196 ve devami baska seyler\nDuyuru.");
    expect(await hata(() => getir(pdfIstemci(), { yol: "/Icerik/8870/duyuru" }))).toMatchObject({ ayrinti: "karar_sayfasi_degil" });
  });
});

// ========================================================================================================================
// Kapı (kaynakCagirAyrintili): kayıt, aktif değilken ağ yok, köprü bağlaması
// ========================================================================================================================

type ManifestKopyasi = { kaynaklar: Record<string, { durum: string }> };
function durumlu(durum: string): CagirManifestleri {
  const kopya = structuredClone(manifestler) as unknown as ManifestKopyasi;
  kopya.kaynaklar["kvkk"]!.durum = durum;
  return kopya as unknown as CagirManifestleri;
}

/** Köprü Worker'ının tel biçimini taklit eden servis bağlaması: `POST {url, ua, basliklar}` → `{durum, basliklar, govde(base64), govde_bayt}`. */
function sahteKopru(yanitla: (url: string) => { durum: number; tur: string; bayt: Uint8Array }) {
  const istekler: Array<{ url: string; ua: string; basliklar: Record<string, string> | undefined }> = [];
  const baglama = {
    fetch: async (_girdi: string, init: RequestInit = {}): Promise<Response> => {
      const govde = JSON.parse(String(init.body)) as { url: string; ua: string; basliklar?: Record<string, string> };
      istekler.push({ url: govde.url, ua: govde.ua, basliklar: govde.basliklar });
      const y = yanitla(govde.url);
      return new Response(JSON.stringify({ durum: y.durum, basliklar: { "content-type": y.tur }, govde: Buffer.from(y.bayt).toString("base64"), govde_bayt: y.bayt.byteLength }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  };
  return { baglama, istekler };
}

describe("kapı ve kayıt", () => {
  test("kurum_karari_kvkk_baglandi_adaptor_kayitli_ve_manifestle_ayni", () => {
    const adaptor = adaptorBul("kvkk");
    expect(adaptor).toBe(kvkkAdaptoru);
    const m = (manifestler.kaynaklar as unknown as Record<string, { islemler: string[]; durum: string; egress: string }>)["kvkk"]!;
    expect(Object.keys(adaptor!.islemler).sort()).toStrictEqual([...m.islemler].sort());
    expect(m).toMatchObject({ durum: "aktif", egress: "kap" });
  });

  test.each(["olculecek", "izin_bekliyor", "kapali"])("aktif_degilken_istek_yok %s", async (durum) => {
    const ag = sahteAg(html(LISTE));
    const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html", bayt: KARAR_BAYT }));
    const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
    for (const [islem, govde] of [
      ["ara", {}],
      ["getir", { yol: "/Icerik/8870/2024-2196" }],
      ["kanarya", {}],
    ] as const) {
      const y = await kaynakCagirAyrintili(env, "kvkk", islem, govde, { manifestler: durumlu(durum), fetchFn: ag.fetchFn, gunluk: () => undefined });
      expect(y.sonuc, `${durum}/${islem}`).toMatchObject({ tamam: false, sebep: durum === "izin_bekliyor" ? "izin_bekliyor" : "kaynak_aktif_degil" });
    }
    expect(ag.cagri).toBe(0);
    expect(kopru.istekler).toHaveLength(0);
  });

  test("kopru_baglamasi_yoksa_acik_hata_duz_fetch_yok", async () => {
    const y = await kaynakCagirAyrintili(ENV, "kvkk", "ara", {}, { gunluk: () => undefined });
    expect(y.sonuc).toMatchObject({ tamam: false, sebep: "ayristirma", ayrinti: "kopru_yok" });
    // `globalFetch` afterEach'te çağrılmadığını doğrular.
  });

  test("kopru_baglamasiyla_ara_ucdan_uca", async () => {
    const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html; charset=UTF-8", bayt: new TextEncoder().encode(LISTE) }));
    const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
    const y = await kaynakCagirAyrintili(env, "kvkk", "ara", { yil: 2024 }, { gunluk: () => undefined });
    expect(y.sonuc.tamam).toBe(true);
    if (!y.sonuc.tamam) return;
    const veri = AramaSonucu.parse(y.sonuc.veri);
    expect(veri.ogeler.length).toBe(9);
    expect(kopru.istekler).toHaveLength(1);
    expect(kopru.istekler[0]!.url).toBe(LISTE_ADRESI);
    expect(kopru.istekler[0]!.ua).toMatch(/^loop-hukuk-altyapi\//);
    expect(Object.keys(kopru.istekler[0]!.basliklar ?? {}).sort()).toStrictEqual(["accept"]);
  });

  test("kopru_baglamasiyla_getir_ucdan_uca", async () => {
    const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html; charset=UTF-8", bayt: KARAR_BAYT }));
    const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
    const y = await kaynakCagirAyrintili(env, "kvkk", "getir", { yol: "/Icerik/8870/2024-2196" }, { gunluk: () => undefined });
    expect(y.sonuc.tamam).toBe(true);
    if (!y.sonuc.tamam) return;
    const belge = Belge.parse(y.sonuc.veri);
    expect(belge.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(kopru.istekler.map((i) => i.url)).toStrictEqual([KARAR_ADRESI]);
  });

  test("kanarya_kopru_uzerinden_beklenen_en_az_sonuc", async () => {
    const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html; charset=UTF-8", bayt: new TextEncoder().encode(LISTE) }));
    const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
    const y = await kaynakCagirAyrintili(env, "kvkk", "kanarya", {}, { gunluk: () => undefined });
    expect(y.sonuc.tamam).toBe(true);
    if (!y.sonuc.tamam) return;
    expect(AramaSonucu.parse(y.sonuc.veri).ogeler.length).toBeGreaterThanOrEqual(1);
    // Sağlık ölçütü (`kanarya-sonucu.ts`): toplam VE dönen öğe sayısı ≥ beklenen_en_az, kayma uyarısı yok ve adaptörün bildirdiği künye alanları dolu → gerçek adaptör çıktısı "saglikli" sayılır
    // (kayma uyarılı sayfa bozuk olurdu).
    const alanlar = kanaryaBeklenenAlanlar("kvkk", manifestler.kaynaklar.kvkk.kanarya.govde);
    expect(kanaryaSonucu("kvkk", manifestler.kaynaklar.kvkk.kanarya.beklenen_en_az, y.sonuc, 0, alanlar).durum).toBe("saglikli");
  });

  describe("kanarya künye alanları (inceleme B-I1)", () => {
    const govde = manifestler.kaynaklar.kvkk.kanarya.govde;
    const alanlar = kanaryaBeklenenAlanlar("kvkk", govde);

    /** `sayfa` HTML'iyle kapıdan kanarya çalıştırır ve değerlendirir. */
    async function degerlendir(sayfa: string, beklenen: readonly string[] = alanlar) {
      const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html; charset=UTF-8", bayt: new TextEncoder().encode(sayfa) }));
      const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
      const y = await kaynakCagirAyrintili(env, "kvkk", "kanarya", {}, { gunluk: () => undefined });
      expect(y.sonuc.tamam).toBe(true);
      if (!y.sonuc.tamam) throw new Error("kanarya çağrısı başarısız");
      return { veri: AramaSonucu.parse(y.sonuc.veri), ...kanaryaSonucuNedenli("kvkk", manifestler.kaynaklar.kvkk.kanarya.beklenen_en_az, y.sonuc, 0, beklenen) };
    }

    // Kurul karar özetlerinde esas numarası YOKTUR (`esas_no` bilerek boş): beklenen kümede olmamalı; gerçek kayıtlı sayfa (10 öğe) kümeyi tam doldurur.
    test("bildirilen alan kümesi kayıtlı sayfanın künyelerinden türetilenle eşittir (esas_no yok: bilerek boş)", async () => {
      const { veri, sonuc, neden } = await degerlendir(LISTE);
      expect(veri.ogeler.length).toBeGreaterThanOrEqual(2);
      expect(alanlar).toEqual(turetilenAlanlar(veri));
      expect(alanlar).toEqual(["mahkeme", "daire", "karar_no", "karar_tarihi", "tr_uri"]);
      expect([sonuc.durum, neden]).toEqual(["saglikli", null]);
    });

    // Tek tuhaf satır (tarihi yok) 10 öğede 1: alan kaybı sayılmaz (oran kuralı). Sistematik kayıp (tüm başlıklarda tarih/konu kalıbı yok): alarm.
    const TARIH = /\b\d{2}[./]\d{2}[./]\d{4}\b/g;
    const KONU = /hakkında Kişisel Verileri Koruma Kurulunun/g;

    test("tek satırın tarihi yok (10 öğede 1): alan kaybı sayılmaz", async () => {
      let sayac = 0;
      const sayfa = LISTE.replace(TARIH, (m) => (sayac++ === 0 ? "" : m));
      expect(sayfa).not.toBe(LISTE);
      const { veri, sonuc, neden } = await degerlendir(sayfa);
      expect(veri.ogeler.filter((o) => o.tip === "karar" && o.karar_tarihi === null)).toHaveLength(1);
      expect([sonuc.durum, neden]).toEqual(["saglikli", null]);
    });

    // Bilinen, KABUL EDİLMİŞ davranış (inceleme B-M1): uyarılar öğe sayısı taşımaz; adaptör tek okunamayan satırda bile `ayristirma_kaymasi_olasi` yazar ve kanarya o gün `bozuk` olur.
    // Fail-safe yöndedir (`kurum_karari_ara` boş sonucu `sonuc_yok` yerine `ayristirma_kaymasi` döner; sonraki günlük kanaryaya kadar en çok 24 saat). Oranlı eşik uyarıya sayı taşımayı
    // (sabit alan kümesi: sözleşme kaydı) gerektirir; davranış değişirse bu test bilerek güncellenir.
    test("tek okunamayan satır (10 öğede 1) kayma uyarısı yazar: kanarya o gün bozuk (kabul edilmiş fail-safe)", async () => {
      const sayfa = LISTE.replace(/<h2>[\s\S]*?<\/h2>/, "<h2></h2>");
      expect(sayfa).not.toBe(LISTE);
      const { veri, sonuc, neden } = await degerlendir(sayfa);
      expect(veri.ogeler).toHaveLength(9);
      expect(veri.uyarilar).toContain("ayristirma_kaymasi_olasi");
      expect([sonuc.durum, neden]).toEqual(["bozuk", "kayma_uyarisi"]);
    });

    test.each<[string, RegExp, string, KanaryaBozukNedeni]>([
      ["tüm başlıklarda tarih kalıbı yok (karar_tarihi boşalır, uyarı yok)", TARIH, "", "alan_kaybi"],
      ["tüm başlıklarda konu kalıbı değişti (daire = konu boşalır, uyarı yok)", KONU, "hk. KVK Kurulu", "alan_kaybi"],
    ])("sistematik alan kaybı → bozuk: %s", async (_ad, desen, yerine, beklenenNeden) => {
      const sayfa = LISTE.replace(desen, yerine);
      expect(sayfa).not.toBe(LISTE);
      const { veri, sonuc, neden } = await degerlendir(sayfa);
      expect(veri.uyarilar.filter((u) => u === "ayristirma_kaymasi_olasi")).toEqual([]); // uyarı yok: yalnız alan denetimi yakalar
      expect([sonuc.durum, neden]).toEqual(["bozuk", beklenenNeden]);
      expect((await degerlendir(sayfa, [])).sonuc.durum).toBe("saglikli"); // alan listesi olmadan görünmezdi
    });
  });

  test.each([
    ["ara", { yil: 1800 }],
    ["ara", { sayfa: 0 }],
    ["ara", { bilinmeyen: 1 }],
    ["ara", { tarih_bas: "bugün" }],
    ["getir", {}],
    ["getir", { yol: "/Icerik/1/2024-5", karar_no: "2024/5" }],
    ["getir", { karar_no: "karar" }],
  ])("gecersiz_govde_kapida_reddedilir_ag_yok %s %j", async (islem, govde) => {
    const kopru = sahteKopru(() => ({ durum: 200, tur: "text/html", bayt: KARAR_BAYT }));
    const env = { UA_ILETISIM: "ornek@ornek.test", TLS_KOPRUSU: kopru.baglama } as unknown as Env;
    const y = await kaynakCagirAyrintili(env, "kvkk", islem, govde, { gunluk: () => undefined });
    expect(y.sonuc).toMatchObject({ tamam: false, sebep: "ayristirma" });
    expect(kopru.istekler).toHaveLength(0);
  });
});
