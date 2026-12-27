// BEDK karar kitabı: kayıtlı uyarlayıcı (`adaptorler/bedk.ts`) gerçek manifestle, sahte `fetch`le. Sayfanın öğe yapısı ve tek cümlesi 25 Aralık 2026'da kaydedilen sayfanınkidir; adresler uydurmadır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import "../../../src/kaynak/adaptorler/index";
import type { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu } from "../../../src/tipler";
import { html, istemciYap } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const LISTE = "https://bedk.adalet.gov.tr/SayfaDetay/kararlar13072021121109";
const DOSYALAR = "https://bedk.adalet.gov.tr/Resimler/SayfaDokuman";
const KITAP = `${DOSYALAR}/20260101101112999ornek%20kitap.pdf`;
const AD = "BEDK Kararları Işığında Bilgi Edinme Hakkı Kanunu";

const sayfa = (adres = KITAP, cumle = `BEDK emsal kararlarının yayımlanması, &quot;${AD}&quot; isimli yayınımız i&ccedil;erisinde yapılmaktadır.`): string =>
  `<html><body><ul><li><a href='${DOSYALAR}/2932021122437ornek%20ingilizce.pdf'>&nbsp; English </a></li><li><a href="/Kararlar">Kararlar</a></li></ul><div class="sayfa-baslik">Kararlar</div>` +
  `<div class="icerik-yazi"><p><span>${cumle}</span><br /><a href="${adres}"><img alt="" src="/Resimler/Galeri/a.jpg" /></a></p></div><footer>T.C. Örnek © Tüm Hakları Saklıdır.</footer></body></html>`;

function cagir(islem: "ara" | "getir", y: Response, g: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("bedk", islem, g, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("bedk", y);
  return { sonuc: adaptorBul("bedk")!.islemler[islem]!(istemci, g), ag };
}
const ara = async (y: string): Promise<AramaSonucu> => (await cagir("ara", html(y)).sonuc) as AramaSonucu;
const hata = (s: Promise<unknown>): Promise<unknown> => s.then(() => "hata yok", (e: AdaptorHatasi) => [e.sebep, e.ayrinti]);

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("bedk_tek_kunye", () => {
  test("yalnız kitabın künyesi; menüdeki dosya girmez, yıl uydurulmaz", async () => {
    const s = await ara(sayfa());
    expect(s).toMatchObject({
      ogeler: [
        {
          tip: "kurum_belgesi",
          kaynak: "bedk",
          kimlik: "bedk:b20260101101112999",
          kurum: "Bilgi Edinme Değerlendirme Kurulu",
          tur: "BEDK_KARAR_KITABI",
          sayi: null,
          tarih: null,
          baslik: AD,
          metin_durumu: "verilmiyor",
          resmi_link: KITAP,
          tr_uri: "tr://kurul/bedk/b20260101101112999",
        },
      ],
      toplam: 1,
      uyarilar: [],
    });
    const alanlar = kanaryaBeklenenAlanlar("bedk", {});
    expect(alanlar).toEqual(["baslik", "tr_uri"]);
    expect(kanaryaSonucuNedenli("bedk", 1, { tamam: true, veri: s }, 0, alanlar).neden).toBeNull();
  });

  test("cümlesi değişen ya da kitabı kalkan sayfa hatadır, boş liste değildir", async () => {
    expect(await hata(ara(sayfa(KITAP, "Kararlar yeni yayınımızdadır.")))).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
    // Kitabın adı duruyor ama dosyası başka sitede: satır görülür, okunamaz.
    for (const [adres, ayrinti] of [["https://ornek.test/kitap.pdf", "liste_ogeleri_okunamadi"], ["/Kitap", "liste_bos"]] as const) expect(await hata(ara(sayfa(adres))), adres).toEqual(["ayristirma_kaymasi", ayrinti]);
  });

  test("kitabın dosyası hiç istenmez", async () => {
    const { sonuc, ag } = cagir("getir", html("istenmemeli"), { adres: KITAP });
    expect(await hata(sonuc)).toEqual(["ayristirma", "metin_verilmiyor"]);
    expect(ag.cagri).toBe(0);
  });

  test("araç: konu ve numara sorana kararların tek tek yayımlanmadığı ve kitap söylenir", async () => {
    const d = aracDuzeni("bedk", () => html(sayfa()));
    const NOT = "bedk: kararlar tek tek değil, yalnız bu kitapta yayımlanıyor";
    for (const g of [{}, { sorgu: "ticari sır" }, { sorgu: "bilgi edinme" }, { sorgu: "2026/15" }]) {
      const z = await d.ara(g);
      expect(kimlikler(z), JSON.stringify(g)).toEqual(["bedk:b20260101101112999"]);
      expect(notlar(z)).toContain(NOT);
    }
    expect(notlar(await d.ara({ sorgu: "ticari sır" }))).toContain("eşleşme sayılmaz");
    const z = await d.getir("bedk:b20260101101112999");
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ resmi_link: KITAP }] });
    expect(notlar(z)).toContain(NOT);
    expect(new Set(d.istekler().map((i) => i.url))).toEqual(new Set([LISTE]));
  });
});
