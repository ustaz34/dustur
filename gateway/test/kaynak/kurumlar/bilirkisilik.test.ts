// Bilirkişilik genelgeleri uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve belgeler uydurmadır.
// Kimlik denetiminin kuralları `cigm.test.ts`tedir.

import { expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("bilirkisilik", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("bilirkisilik", yanit);
  return { sonuc: adaptorBul("bilirkisilik")!.islemler[islem]!(istemci, govde), ag };
}

const satir = (dosya: string, ad: string): string =>
  `<div class="row"><div class="col-sm-12"><i class="fas fa-file-pdf"></i> <a href="/Resimler/SayfaDokuman/${dosya}"> ${ad}</a></div></div>\n`;
const SAYFA = html(
  `<!DOCTYPE html><html><body><a href="/Resimler/SayfaDokuman/02012026100000%C3%96rnek%20Sicil.pdf">Örnek Sicil Listesi</a><div class="panel-default">${[
    satir("02012026110001180 Nolu Bakanl&#305;k Genelgesi.pdf", "&#214;rnek Listelerin Haz&#305;rlanmas&#305;na &#304;li&#351;kin 180 Nolu Bakanl&#305;k Genelgesi"),
    satir("02012026110002%C3%96rnek.pdf", "Örnek Usul ve Esaslar 2025/1 Nolu Bakanlık Genelgesi"),
    satir("02012026110003.pdf", "ÖRNEK LİSTELERİN HAZIRLANMASINA İLİŞKİN 181 NOLU BAKANLIK GENELGESİ"),
  ].join("")}</div></body></html>`,
);

test("bilirkisilik_listesi: numara adın içinden; sicil ve kişi listesi girmez", async () => {
  const s = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    { tip: "kurum_belgesi", tur: "BILIRKISILIK_GENELGESI", kimlik: "bilirkisilik:180", sayi: "180", tarih: null, tr_uri: "tr://kurul/bilirkisilik/180" },
    { kimlik: "bilirkisilik:2025-1", sayi: "2025/1", tarih: null },
    { kimlik: "bilirkisilik:181", sayi: "181" },
  ]);
  expect([s.ogeler.length, s.uyarilar]).toEqual([3, []]);
});

test("belgesi başka genelgeyse metin verilmez", async () => {
  const { ogeler } = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  const adres = ogeler[1]!.resmi_link!;
  const belge = (no: string): Response => bayt(pdfKur([{ metin: [[50, 780, "GENELGE"], [50, 766, no], [50, 752, "Örnek metin"]] }]));
  await expect(cagir("getir", belge("No: 180"), { adres, sayi: "2025/1" }).sonuc).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" });
  const uyarilar = async (no: string) => ((await cagir("getir", belge(no), { adres, sayi: "2025/1" }).sonuc) as Belge).uyarilar;
  expect(await uyarilar("No : 2025-1")).toEqual([]);
  expect(await uyarilar("Örnek konu")).toEqual(["kimlik_dogrulanamadi"]);
});
