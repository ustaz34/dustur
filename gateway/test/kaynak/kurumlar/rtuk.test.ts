// RTÜK Üst Kurul kararları: kayıtlı uyarlayıcı (`adaptorler/rtuk.ts`) gerçek manifestle, sahte istemciyle. Sayfanın etiket yapısı 24 Aralık 2026'da kaydedilen listeninkidir; içerik ve numaralar
// uydurmadır. Ortak davranış `../adaptorler/liste-belge.test.ts`tedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { rtukAramaAlanlari } from "../../../src/kaynak/adaptorler/rtuk";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Kunye } from "../../../src/tipler";
import { html, istemciYap } from "../yardimci";

const LISTE = "https://www.rtuk.gov.tr/ust-kurul-kararlari";
/** Aramayla hep giden alanlar, manifestten. */
const SABIT = listeAyari("rtuk", manifestler)!.arama!.sabit;

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown>) {
  expect(govdeGecerliMi("rtuk", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("rtuk", yanit);
  return { sonuc: adaptorBul("rtuk")!.islemler[islem]!(istemci, govde), ag };
}
const ara = (yanit: Response, govde: Record<string, unknown>) => {
  const { sonuc, ag } = cagir("ara", yanit, govde);
  return { sonuc: sonuc as Promise<AramaSonucu>, ag };
};
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

const satir = (toplanti: string, tarih: string, karar: number, no: number, konu: string): string =>
  `<div class="row"><div><div class="row"><div><b>Toplantı No :</b> ${toplanti}</div> <div><b>Toplantı Tarihi :</b> ${tarih}</div> <div><b>Karar No :</b> ${karar}</div></div></div>` +
  `<div><p><a href="/UstKurulKarar/Detay/${no}">${konu}</a></p></div></div>`;
const sayfa = (satirlar: string): Response =>
  html(
    `<html><body><nav><a href="/kurumsal">Kurumsal</a></nav><form method="post" action="/ust-kurul-kararlari"><label>Toplantı No</label><input name="ToplantiNo"><label>Karar No</label><input type="number" name="KararNo">` +
      `<input type="date" name="ToplantiBaslangic"></form>${satirlar}<a href="/ust-kurul-kararlari?page=2">2</a><footer>Alt bilgi</footer></body></html>`,
  );
const TEK = satir("2026/45", "08.10.2026", 5, 1, "Örnek Kanal hakkında karar");

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("rtuk_listesi", async () => {
  // İki toplantının kararları: aynı karar numarası iki toplantıda da vardır.
  const satirlar = Array.from({ length: 30 }, (_, i) => (i < 20 ? satir("2026/45", "08.10.2026", 20 - i, 100 - i, `Örnek konu ${20 - i}`) : satir("2026/44", "1.10.2026", 30 - i, 100 - i, `Önceki örnek konu ${30 - i}`)));
  const { sonuc, ag } = ara(sayfa(satirlar.join("")), {});
  const s = await sonuc;
  const kararlar = s.ogeler as Kunye[];
  expect(ag.istekler.map((i) => [i.yontem, i.url, i.govde])).toEqual([["GET", LISTE, null]]);
  expect(kararlar).toHaveLength(30);
  expect(new Set(kararlar.map((k) => k.kimlik)).size).toBe(30);
  expect(kararlar[15]).toEqual({
    ...kararlar[15],
    tip: "karar",
    kaynak: "rtuk",
    kimlik: "rtuk:2026-45-5",
    tur: "RTUK_KARARI",
    mahkeme: "RTÜK",
    daire: "Örnek konu 5",
    esas_no: "",
    karar_no: "2026/45-5",
    karar_tarihi: "2026-10-08",
    resmi_link: "https://www.rtuk.gov.tr/UstKurulKarar/Detay/85",
    tr_uri: "tr://kurul/rtuk/2026-45-5",
  });
  expect(kararlar[25]).toMatchObject({ kimlik: "rtuk:2026-44-5", karar_tarihi: "2026-10-01", daire: "Önceki örnek konu 5" });
  expect([s.toplam, s.uyarilar]).toEqual([30, ["sonuc_tavani_kesildi"]]); // dolu sayfa: arkasında başka sayfa var
});

describe("rtuk_form_govdesi", () => {
  test("yedi alan; doldurulmayan boş gider, KararTip hep 1 (Karar)", () => {
    expect(SABIT).toEqual({ ToplantiNo: "", KararNo: "", KararTip: "1", KararKonu: "", KararMetin: "", ToplantiBaslangic: "", ToplantiBitis: "" });
  });

  test.each<[Record<string, unknown>, Record<string, string>]>([
    [{ sayi: "2026/45-5" }, { ToplantiNo: "2026/45", KararNo: "5" }],
    [{ sayi: "2026-45-5" }, { ToplantiNo: "2026/45", KararNo: "5" }],
    [{ sayi: "rtuk:2026-45-5" }, { ToplantiNo: "2026/45", KararNo: "5" }],
    [{ sayi: "2026/045-05" }, { ToplantiNo: "2026/45", KararNo: "5" }],
    // Yalnız toplantı: bütün kararları. Sitenin yazdığı biçimde gider.
    [{ sayi: "2026/45" }, { ToplantiNo: "2026/45" }],
    [{ sayi: "2026-45" }, { ToplantiNo: "2026/45" }],
    [{ sayi: " 2026 / 045 " }, { ToplantiNo: "2026/45" }],
    [{ sayi: "45" }, { ToplantiNo: "45" }], // tanınmayan yazım olduğu gibi gider
    [{ tarih_bas: "2026-01-01", tarih_bit: "2026-03-31" }, { ToplantiBaslangic: "2026-01-01", ToplantiBitis: "2026-03-31" }],
    [{ metin: "örnek söz", tarih_bas: "2026-01-01" }, { KararMetin: "örnek söz", ToplantiBaslangic: "2026-01-01" }],
    [{ baslik: "örnek konu", tarih_bit: "2026-03-31" }, { KararKonu: "örnek konu", ToplantiBitis: "2026-03-31" }],
    [{ sayi: "2026/45-5", tarih_bas: "2026-01-01" }, { ToplantiNo: "2026/45", KararNo: "5", ToplantiBaslangic: "2026-01-01" }],
  ])("%j", async (govde, dolu) => {
    const { sonuc, ag } = ara(sayfa(TEK), govde);
    expect((await sonuc).ogeler).toHaveLength(1);
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["POST", LISTE]]);
    expect(Object.fromEntries(new URLSearchParams(new TextDecoder().decode(ag.istekler[0]!.govde!)))).toEqual({ ...SABIT, ...dolu });
  });

  test("yalnız kendi alanlarını yazar", () => {
    expect(rtukAramaAlanlari({ metin: "örnek", baslik: "örnek", sayfa: 1, yil: 2026 })).toEqual({});
    expect(rtukAramaAlanlari({ sayi: "2026/45-5", tarih_bas: "2026-01-01", tarih_bit: "2026-03-31" })).toEqual({ ToplantiNo: "2026/45", KararNo: "5", ToplantiBaslangic: "2026-01-01", ToplantiBitis: "2026-03-31" });
  });
});

// Sitenin aramasında sayfa yoktur: `POST ?page=2` aynı ilk 30 kararı ikinci sayfa diye döndürebilir.
describe("aramanın ikinci sayfası istenmez", () => {
  test.each<Record<string, unknown>>([{ metin: "örnek" }, { baslik: "örnek" }, { sayi: "2026/45" }, { sayi: "2026/45-5" }, { tarih_bas: "2026-01-01" }, { tarih_bit: "2026-01-01" }])("%j", async (govde) => {
    for (const no of [2, 3]) {
      const { sonuc, ag } = ara(sayfa(TEK), { ...govde, sayfa: no });
      expect(await hata(sonuc)).toEqual(["ayristirma", "arama_tek_sayfa_sorguyu_daraltin"]);
      expect(ag.cagri).toBe(0);
    }
    expect((await ara(sayfa(TEK), { ...govde, sayfa: 1 }).sonuc).ogeler).toHaveLength(1);
  });

  // Formla gelen sayfanın altındaki numaralar aramasız listenindir: sonucun kesildiğini göstermez.
  test("arama sonucundaki sayfa bağlantısı tavan uyarısı düşürmez, aramasız listedeki düşürür", async () => {
    for (const govde of [{ metin: "örnek" }, { sayi: "2026/45-5" }, { tarih_bas: "2026-01-01" }]) expect((await ara(sayfa(TEK), govde).sonuc).uyarilar).toEqual([]);
    expect((await ara(sayfa(TEK), {}).sonuc).uyarilar).toEqual(["sonuc_tavani_kesildi"]);
  });

  test("aramasız listenin sayfaları kalır", async () => {
    const { sonuc, ag } = ara(sayfa(TEK), { sayfa: 2 });
    expect((await sonuc).ogeler).toHaveLength(1);
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `${LISTE}?page=2`]]);
  });
});

describe("bos_donen_form_karar_yok_demez", () => {
  test.each<Record<string, unknown>>([{ metin: "örnek" }, { baslik: "örnek" }, { sayi: "2026/45-5" }, { tarih_bas: "2026-01-01" }])("arama %j: sıfır sonuç uyarısız dönmez", async (govde) => {
    const s = await ara(sayfa(""), govde).sonuc;
    expect([s.ogeler, s.toplam, s.uyarilar]).toEqual([[], 0, ["ayristirma_kaymasi_olasi"]]);
  });

  test("aramasız liste boş dönerse hatadır", async () => {
    expect(await hata(ara(sayfa(""), {}).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
  });
});

test("rtuk_metni_istenmez", async () => {
  const { sonuc, ag } = cagir("getir", html("<p>Karar metni</p>"), { adres: "https://www.rtuk.gov.tr/UstKurulKarar/Detay/1", sayi: "2026/45-5" });
  expect(await hata(sonuc)).toEqual(["ayristirma", "metin_verilmiyor"]);
  expect(ag.cagri).toBe(0);
});
