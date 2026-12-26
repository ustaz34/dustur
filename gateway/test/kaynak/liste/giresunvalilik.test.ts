// Giresun Valiliği genel emirleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Kutuların yapısı (bağlantının içinde başlık) ve numaranın yerleri 25 Aralık 2026'da kaydedilen sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { istemciYap } from "../yardimci";
import { arac, kimlikler, listele, notlar, sayac, sayacOgeyeEsit, YASAK_YOL, YURURLUK_NOTU } from "./duzen";

const KURUM = "giresunvalilik";
const LISTE = "https://www.giresun.gov.tr/genel-emirler";
const KLASOR = "/kurumlar/giresun.gov.tr/docs/genelgeler";

const kutu = (ad: string, href: string): string => `<div class="col-lg-4 col-md-4 col-12"> <a class="link-card" href="${href}"> <div class="title">${ad}</div> </a> </div>`;
const emir = (ad: string, dosya: string): string => kutu(ad, `${KLASOR}/${dosya}`);
const sayfa = (...kutular: string[]): string =>
  `<!DOCTYPE html><html><body><nav><ul><li><a href="/genel-emirler">Genel Emirler</a></li><li><a href="/kurumlar/giresun.gov.tr/merkezi_icerik/ornek_yonerge.pdf">Örnek Yönerge 2026</a></li></ul></nav><div style="display:none;"><div class="row">${kutular.join(" ")}</div></div><a href="/iletisim">İletişim</a></body></html>`;
const UC = [emir("Genel Emir (Örnek Yerlerde Satış) - 2026/04", "genelemir4.pdf"), emir("Genel Emir(Örnek/Konu)2026/02", "genel_emir_2026_2.pdf"), emir("Genel Emir (2021-01) Örnek ve 2.nci Konu (02.03.2022 tarihinde kaldırılmıştır.)", "emir2021.pdf")];

test("liste: numara addan, tarih boş; menüdeki belge emir değildir", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(s.ogeler[0]).toMatchObject({
    tip: "kurum_belgesi",
    kurum: "Giresun Valiliği",
    tur: "GIRESUN_GENEL_EMRI",
    kimlik: "giresunvalilik:2026-4",
    sayi: "2026/4",
    tarih: null,
    baslik: "Genel Emir (Örnek Yerlerde Satış) - 2026/04",
    metin_durumu: "verilmiyor",
    resmi_link: `https://www.giresun.gov.tr${KLASOR}/genelemir4.pdf`,
    tr_uri: "tr://kurul/giresunvalilik/2026-4",
  });
  // Adın içindeki başka tarih ne numara ne emrin tarihidir.
  expect(s.ogeler.map((o) => [o.sayi, o.tarih])).toEqual([["2026/4", null], ["2026/2", null], ["2021/1", null]]);
});

test("emir_numarasinin_yazilisi: üç yazım da aynı kimliktir", async () => {
  for (const no of ["2026/04", "2026-4", "2026 / 4"]) expect((await listele(KURUM, sayfa(emir(`Genel Emir (Örnek) - ${no}`, "x.pdf")))).ogeler.map((o) => [o.kimlik, o.sayi]), no).toEqual([["giresunvalilik:2026-4", "2026/4"]]);
});

test("eski_emir_numarasiz: yılsız sayı, yalnız yıl ve gün adı numara sayılmaz, satır düşmez", async () => {
  const adlar = ["Genel Emir-2024-Örnek Denetimi", "Örnek Davranış (Genel Emir-3)", "Genel Emir (1)", "GENEL EMİR 2020-19 Mayıs Örneği", "Genel Emir (Örnek Hk.)"];
  const s = await sayacOgeyeEsit(KURUM, sayfa(UC[0]!, ...adlar.map((ad, i) => emir(ad, `eski_${i}.pdf`))), 6);
  expect(s.ogeler.slice(1).map((o) => [o.sayi, o.baslik])).toEqual(adlar.map((ad) => [null, ad]));
  expect(new Set(s.ogeler.map((o) => o.kimlik)).size).toBe(6);
  const d = arac(KURUM, sayfa(UC[0]!, ...adlar.map((ad, i) => emir(ad, `eski_${i}.pdf`))));
  expect(await d.getir(s.ogeler[2]!.kimlik)).toMatchObject({ durum: "sonuc_var", sonuclar: [{ baslik: adlar[1] }] });
  expect(await d.getir("2024/1")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" }); // numarası yazmayan emir o olabilir
});

test("il_adiyla_ve_yilla_sorulan_emir: numara başlıkta `2026/02` yazar; yılı yazmayan emir varken «yok» denmez", async () => {
  const YILLI = "Genel Emir-2024-Örnek Denetimi";
  const d = arac(KURUM, sayfa(...UC, emir(YILLI, "a.pdf"), emir("Örnek Davranış (Genel Emir-3)", "b.pdf"), emir("Genel Emir (Örnek Hk.)", "c.pdf")));
  for (const sorgu of ["Giresun Valiliği 2026/2 sayılı genel emri", "Giresun 2026/2", "2026/2 nolu emir"]) for (const z of [await d.ara({ sorgu }), await d.getir(sorgu)]) expect(kimlikler(z), sorgu).toEqual(["giresunvalilik:2026-2"]);
  for (const sorgu of ["2026 yılı genel emirleri", "Giresun 2026"]) {
    const z = await d.ara({ sorgu });
    expect(kimlikler(z), sorgu).toEqual(["giresunvalilik:2026-4", "giresunvalilik:2026-2"]);
    expect(notlar(z), sorgu).toContain("3 emrin yılı listede kesin yazmıyor");
  }
  expect((await d.ara({ sorgu: "2024 genel emirleri" })).sonuclar).toMatchObject([{ baslik: YILLI }]);
  const z = await d.ara({ sorgu: "2025 genel emirleri" });
  expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
  expect(notlar(z)).toContain("3 emrin yılı listede kesin yazmıyor");
});

test("ayractaki_donem_ve_atif_numara_degildir", async () => {
  const adlar = ["Genel Emir (2025-26) Av Sezonu", "Genel Emir (Örnek Sezonu) - 2025/26", "Genel Emir (Örnek) (2021/01 sayılı emir kaldırılmıştır)"];
  const s = await sayacOgeyeEsit(KURUM, sayfa(UC[0]!, ...adlar.map((ad, i) => emir(ad, `d${i}.pdf`)), emir("Genel Emir (2025-25)", "e.pdf")), 5);
  expect(s.ogeler.map((o) => o.sayi)).toEqual(["2026/4", null, null, null, "2025/25"]);
});

test("dusen_satir_soylenir: bağlantısı ya da adı bozulan kutu sayılır", async () => {
  const bozuklar = ["", "#", "/ornek-sayfa", "https://ornek.invalid/kurumlar/x.pdf"].map((href) => kutu("Genel Emir (Kayıp) - 2026/03", href));
  for (const bozuk of [...bozuklar, emir("Valilik Kararı 2026/03", "x.pdf")]) {
    const metin = sayfa(UC[0]!, bozuk, UC[1]!);
    expect(sayac(KURUM, metin)).toBe(3);
    const s = await listele(KURUM, metin);
    expect(s, bozuk).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(s.ogeler.map((o) => o.sayi)).toEqual(["2026/4", "2026/2"]);
    const z = await arac(KURUM, metin).ara({ sorgu: "örnek" });
    expect(z.sonuclar).toHaveLength(2);
    expect(notlar(z)).toContain(`listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
  }
});

test("kutusu_degisen_satir_uyarir: sayacın görmediği, emre benzeyen belge de sessizce düşmez", async () => {
  const kutusuz = (ad: string): string => `<a href="${KLASOR}/x.pdf">${ad}</a>`;
  for (const ad of ["Valilik Kararı 2026/03", "Örnek Yerlere Giriş Yasağı", "Emir 2026/03"]) {
    const metin = sayfa(UC[0]!, kutusuz(ad), UC[1]!);
    expect(sayac(KURUM, metin)).toBe(2);
    expect((await listele(KURUM, metin)).uyarilar, ad).toEqual(["ayristirma_kaymasi_olasi"]);
  }
  expect((await listele(KURUM, sayfa(UC[0]!, kutusuz("Örnek Yönerge"), UC[1]!))).uyarilar).toEqual([]);
});

test("yasak_yola_istek_gitmez ve emrin_yururlugu_soylenmez: yanıt yalnız liste sayfasından, iki söz de her yanıtta", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const acilanlar = [await d.getir("2026/4"), await d.getir("2026/4 sayılı genel emir")];
  for (const z of acilanlar) expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "giresunvalilik:2026-4", resmi_link: expect.stringMatching(YASAK_YOL) }] });
  expect(kimlikler(await d.ara({ sorgu: "Giresun yerlerde satış genel emri" }))).toEqual(["giresunvalilik:2026-4"]);
  for (const z of [...acilanlar, await d.ara(), await d.ara({ sorgu: "2026/2" }), await d.ara({ sorgu: "olmayan söz" }), await d.getir("2019/9"), await arac(KURUM, "<html></html>").ara()]) {
    expect(notlar(z)).toContain(YURURLUK_NOTU);
    expect(notlar(z)).toContain("belge robots.txt ile kapalı, resmî bağlantıdan okuyun");
  }
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: `https://www.giresun.gov.tr${KLASOR}/genelemir4.pdf` })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});
