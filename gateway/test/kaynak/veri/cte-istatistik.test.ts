// Ceza infaz ve denetimli serbestlik istatistikleri (Tur 18). Sayfanın öğe yapısı 25 Aralık 2026'da kaydedilen sayfanınkidir; adlar uydurmadır.

import { describe, expect, test } from "vitest";

import { html } from "../yardimci";
import { aracDuzeni, cagir, notlar } from "./duzen";

const DAMGA = "20261203095724519";
const satir = (dosya: string, ad: string): string => `<a href="/Resimler/Dokuman/${dosya}">  <i class="fas fa-file-alt"></i>    ${ad}</a>\n`;
const sayfa = (...satirlar: string[]): Response => html(`<html><body><ul><li><a href="/Home/Iletisim">Örnek</a></li></ul><div class="icerik-yazi"><div class="document-baslik">Örnek Grup</div><div class="document">${satirlar.join("")}</div></div><footer><a href="/Home">Örnek</a></footer></body></html>`);
const GUN_NOTU = "cte_istatistik: verinin günü listede yazmıyor; dosya adındaki damga yükleme anıdır, günü belgeden okuyun. Metin verilmez: açılan dosya «hizmete özel» hazırlandığını, Resmî İstatistik Programı kapsamında olmadığını yazıyor; tablonun sütunları da metinde karışıyor";

describe("liste", () => {
  test("dosya_damgasi_tarih_sanilmaz", async () => {
    const d = aracDuzeni("cte_istatistik", () => sayfa(satir(`${DAMGA}1- &#214;rnek Mevcutlar.pdf`, "1- &#214;rnek Mevcutlar")));
    for (const girdi of [{}, { sorgu: "mevcut" }]) {
      const z = await d.sor(girdi);
      expect(z.sonuclar).toMatchObject([{ kimlik: `cte_istatistik:${DAMGA}`, tarih: null, veri_turu: "istatistik" }]);
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["Hukuki dayanak değildir; istatistik verisidir.", "1 ögenin tarihi kaynağın listesinde yazmıyor; belgeye bakın", GUN_NOTU]));
    }
  });

  test("gün notu erişilemeyen kaynakta da yazar", async () => {
    const z = await aracDuzeni("cte_istatistik", () => html("<p>Bakım</p>")).sor();
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain(GUN_NOTU);
  });

  test.each([
    ["bağlantının metni; sıra atılır", `${DAMGA}ornek.pdf`, "1- &#214;rnek Yaş Dağılımı", "Örnek Yaş Dağılımı"],
    ["adi_dosya_adindan: damga ve sıra atılır, HTML varlıkları çözülür", `${DAMGA}3- &#214;rnek Kurum Stat&#252;s&#252;.pdf`, "", "Örnek Kurum Statüsü"],
    ["sırasız dosya adı, alt çizgiler", `${DAMGA}Denetimli_Örnek_İstatistik.pdf`, "<b> </b>", "Denetimli Örnek İstatistik"],
    ["belgeyi adlandırmayan bağlantı", `${DAMGA}2- Örnek.pdf`, "İndir", "Örnek"],
    ["yüzde kodlu ad", `${DAMGA}%C3%96rnek%20Tablo.pdf`, "", "Örnek Tablo"],
    ["bozuk yüzde kodu listeyi düşürmez", `${DAMGA}Artis%20%zz.pdf`, "", "Artis%20%zz"],
    ["yalnız damga", `${DAMGA}.pdf`, "", "ceza infaz istatistikleri"],
    ["sıra sanılmayan sayılar", `${DAMGA}a.pdf`, "18-24 Yaş, 2026 Örnek", "18-24 Yaş, 2026 Örnek"],
  ])("%s", async (_ad, dosya, metin, baslik) => {
    const s = await cagir("cte_istatistik", sayfa(satir(dosya, metin))).ara();
    expect(s.ogeler.map((o) => [o.kimlik, o.baslik, o.tarih])).toEqual([[`cte_istatistik:${DAMGA}`, baslik, null]]);
    expect(s.uyarilar).toEqual([]);
  });
});

test("bağlantısı kalıba uymayan dosya söylenir ve sayılır", async () => {
  const [ilk, ikinci] = [satir(`${DAMGA}ornek.pdf`, "1- Örnek Mevcutlar"), satir("20261203095724520baska.pdf", "2- Başka Örnek")];
  for (const bozuk of [satir("20270103095724519yeni.xlsx", "3- Yeni Örnek"), satir("yeni.pdf", "3- Yeni Örnek"), satir("", "3- Yeni Örnek").replace("/Resimler/Dokuman/", "/Home/Dokuman/5")]) {
    const s = await cagir("cte_istatistik", sayfa(ilk, bozuk, ikinci)).ara();
    expect([s.ogeler.length, s.uyarilar, s.okunamayan_satir], bozuk).toEqual([2, ["ayristirma_kaymasi_olasi"], 1]);
    const z = await aracDuzeni("cte_istatistik", () => sayfa(ilk, bozuk, ikinci)).sor();
    expect(notlar(z)).toContain("listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: https://cte.adalet.gov.tr/Home/BilgiDetay/22");
  }
  // Satır ikonundan sayılmaz: ikonu başka ya da hiç olmayan dosya da okunmuştur. İkinci grup da listedendir.
  for (const ikon of ['<i class="fas fa-file-pdf"></i>', ""]) {
    const s = await cagir("cte_istatistik", sayfa(ilk, `</div><div class="document-baslik">Başka Grup</div><div class="document">`, ikinci.replace('<i class="fas fa-file-alt"></i>', ikon))).ara();
    expect([s.ogeler.length, s.uyarilar, s.okunamayan_satir], ikon).toEqual([2, [], undefined]);
  }
  const yinelenen = await cagir("cte_istatistik", sayfa(ilk, ikinci, ilk)).ara();
  expect([yinelenen.uyarilar, yinelenen.okunamayan_satir]).toEqual([[], undefined]);
});

test("istatistik_tablosu: sayılar verilmez, dosya hiç istenmez; künye ve bağlantı döner", async () => {
  const d = aracDuzeni("cte_istatistik", () => sayfa(satir(`${DAMGA}1- Örnek.pdf`, "1- Örnek")));
  const z = await d.sor({ kimlik: `cte_istatistik:${DAMGA}`, sorgu: "örnek" });
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ baslik: "Örnek", tarih: null, metin_durumu: "verilmiyor", resmi_link: `https://cte.adalet.gov.tr/Resimler/Dokuman/${DAMGA}1-%20%C3%96rnek.pdf` }] });
  expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["metni verilmiyor; resmî bağlantıdan açın", "belgenin metninde arama yapılmadı"]));
  expect(notlar(await d.sor({ kimlik: `cte_istatistik:${DAMGA}` }))).not.toContain("arama yapılmadı");
  expect(notlar(z)).toContain(GUN_NOTU);
  expect(new Set(d.adresler())).toEqual(new Set(["https://cte.adalet.gov.tr/Home/BilgiDetay/22"]));
});
