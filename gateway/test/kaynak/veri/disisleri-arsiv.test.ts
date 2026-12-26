// Türkiye'nin kurucu antlaşmaları (Tur 18). Sayfanın öğe yapısı 25 Aralık 2026'da kaydedilen sayfanınkidir; adlar uydurmadır.

import { describe, expect, test } from "vitest";

import { html } from "../yardimci";
import { aracDuzeni, cagir, notlar } from "./duzen";

const adres = (no: string): string => `https://dagm.mfa.gov.tr/storage/content/file-groups/kurucu-antlasmalar-${no}.pdf`;
const kart = (no: string, ad: string): string => `<div class="card"><a href="${adres(no)}" target="_blank"><img src="/a.jpg"></a><h5><a href="${adres(no)}" target="_blank">${ad}</a></h5></div>`;
const sayfa = (...adlar: string[]): Response => html(`<html><body>${adlar.map((ad, i) => kart(`177100000${i}`, ad)).join("")}</body></html>`);

describe("liste", () => {
  test.each([
    ["Örnek Anlaşması (24 Temmuz 1923) - Fransızca", "Örnek Anlaşması (24 Temmuz 1923)", "1923-07-24", "Fransızca"],
    ["Örnek Anlaşması (Temmuz 1936) - Fransızca", "Örnek Anlaşması (Temmuz 1936)", null, "Fransızca"],
    ["Örnek Hattının Tayini (23 Ocak 1932) – Türkçe-Fransızca Matbu", "Örnek Hattının Tayini (23 Ocak 1932) – Matbu", "1932-01-23", "Türkçe-Fransızca"],
    ["Örnek Hattının Tayini (23 Ocak 1932) – Fransızca Protokol", "Örnek Hattının Tayini (23 Ocak 1932) – Protokol", "1932-01-23", "Fransızca"],
    ["1926 Örnek Anlaşması – Anlaşma ve Onay Metni (18 Haziran 1926) – Fransızca, Arapça", "1926 Örnek Anlaşması – Anlaşma ve Onay Metni (18 Haziran 1926)", "1926-06-18", "Fransızca, Arapça"],
    ["Örnek Anlaşması (2 Aralık 1920) - Osmanlıca ve İngilizce", "Örnek Anlaşması (2 Aralık 1920)", "1920-12-02", "Osmanlıca ve İngilizce"],
    ["Örnek Anlaşması – Ek Protokol (5 Haziran 1926)", "Örnek Anlaşması – Ek Protokol (5 Haziran 1926)", "1926-06-05", undefined],
    ["Fransızca Örnek Metin", "Fransızca Örnek Metin", null, undefined],
  ])("antlasma_tarihi ve dili: %s", async (ad, baslik, tarih, dil) => {
    const s = await cagir("disisleri_arsiv", sayfa(ad)).ara();
    expect(s.ogeler).toMatchObject([{ kimlik: "disisleri_arsiv:1771000000", baslik, tarih, veri_turu: "uluslararasi_belge", resmi_link: adres("1771000000") }]);
    expect(s.ogeler[0]!.bilgi).toEqual(dil === undefined ? {} : { dil });
    expect(s.uyarilar).toEqual([]);
  });

  test("tarihi yazmayan antlaşma söylenir, dosya adındaki sayı tarih sayılmaz", async () => {
    const z = await aracDuzeni("disisleri_arsiv", () => sayfa("Örnek Anlaşması (Temmuz 1936) - Fransızca", "Öbür Anlaşma (24 Temmuz 1923) - Fransızca")).sor();
    expect(z.sonuclar).toMatchObject([{ tarih: null }, { tarih: "1923-07-24" }]);
    expect(notlar(z)).toContain("1 ögenin tarihi kaynağın listesinde yazmıyor; belgeye bakın");
  });
});

test("taranmis_antlasma_kunyeyle_doner: dosya hiç istenmez", async () => {
  const d = aracDuzeni("disisleri_arsiv", () => sayfa("Örnek Anlaşması (24 Temmuz 1923) - Fransızca"));
  const z = await d.sor({ kimlik: "disisleri_arsiv:1771000000" });
  expect(z).toMatchObject({
    durum: "sonuc_var",
    belgeler: [],
    sonuclar: [{ baslik: "Örnek Anlaşması (24 Temmuz 1923)", tarih: "1923-07-24", metin_durumu: "verilmiyor", resmi_link: adres("1771000000"), bilgi: { dil: "Fransızca" } }],
  });
  expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
  expect(d.adresler()).toEqual(["https://dagm.mfa.gov.tr/kurucu-antlasmalar"]);
  for (const y of [z, await d.sor()]) expect(notlar(y)).toContain("disisleri_arsiv: metin verilmez: bakılan iki dosya büyük taramaydı");
});
