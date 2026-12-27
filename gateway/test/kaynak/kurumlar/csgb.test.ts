// Kamu toplu sözleşmeleri (ÇSGB) uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, KurumBelgesi } from "../../../src/tipler";
import { html, istemciYap } from "../yardimci";
import { aracDuzeni, notlar } from "./arac-duzeni";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("csgb", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("csgb", yanit);
  return { sonuc: adaptorBul("csgb")!.islemler[islem]!(istemci, govde), ag };
}

/** Bağlantının metni boştur (yalnız simge); belgenin adı ve biçim açıklaması önündedir. */
const satir = (baslik: string, ad: string, dosya: string): string =>
  `<li class="list-group-item"><div class="col-12"><!--baslik--><h5><strong>${baslik}</strong></h5><p class="mb-1"><i>${ad}</i></p><small><!DOCTYPE html><html><head></head><body></body></html></small>` +
  `<small>*.XLS excel dosyası, *.DOC word dosyası, *.PDF acrobat dosyası</small><br /><small>*Örnek açıklama.</small></div><div class="col-1"><a href="/Media/${dosya}" class="mt-1" title="Dosya Tipi: .pdf , Boyut(bayt): 1234567" download><img src="/img/pdf.png" class="img-fluid"></a></div></li>\n`;
const SAYFA = html(
  `<!DOCTYPE html><html><body><ul class="list-group">${[
    satir("4688 Sayılı &#214;rnek Kanunu", "&#214;rnek Kanun metni", "aaaa1111/ornek-kanun.pdf"),
    satir("2026 - 2027 D&#246;nemi", "Kamu &#214;rnek 2026 ve 2027 Yıllarını Kapsayan 8. D&#246;nem Toplu S&#246;zleşme", "bbbb2222/&#246;rnek-toplu-s&#246;zleşme.pdf"),
    satir("&#214;rnek Yönetmeliği", "2024 - 2025 yıllarına ilişkin örnek yönetmelik", "cccc3333/ornek-yonetmelik.pdf"),
    satir("2024 - 2025 Dönemi", "Kamu Örnek Toplu Sözleşme", "dddd4444/ornek-7.pdf"),
    satir("2024/5 Sayılı Genelge", "Toplu Sözleşme uygulamasına ilişkin örnek genelge", "eeee5555/ornek-genelge.pdf"),
    satir("2022 - 2023 Dönemi", "Örnek Kurul Kararı", "ffff6666/ornek-karar.pdf"),
  ].join("")}</ul></body></html>`,
);

test("csgb_listesi: boş bağlantı metni, adreste HTML varlığı; kanun, yönetmelik ve genelge girmez", async () => {
  const s = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    {
      tip: "kurum_belgesi",
      kurum: "Çalışma ve Sosyal Güvenlik Bakanlığı",
      tur: "KAMU_TOPLU_SOZLESMESI",
      kimlik: "csgb:2026-2027",
      sayi: "2026-2027",
      tarih: null,
      baslik: "2026-2027 Dönemi Kamu Örnek 2026 ve 2027 Yıllarını Kapsayan 8. Dönem Toplu Sözleşme",
      metin_durumu: "verilmiyor",
      resmi_link: "https://www.csgb.gov.tr/Media/bbbb2222/%C3%B6rnek-toplu-s%C3%B6zle%C5%9Fme.pdf",
      tr_uri: "tr://kurul/csgb/2026-2027",
    },
    { kimlik: "csgb:2024-2025", sayi: "2024-2025", tarih: null, baslik: "2024-2025 Dönemi Kamu Örnek Toplu Sözleşme" },
  ]);
  expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([2, 2, []]);
});

test("csgb_belgesi_hic_istenmez: listeden seçilen adres için istek atılmaz", async () => {
  const { ogeler } = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  const { sonuc, ag } = cagir("getir", html("istenmemeli"), { adres: ogeler[0]!.resmi_link, sayi: "2026-2027" });
  await expect(sonuc).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

test("listede ne olmadığını ve neden metin verilmediğini her yanıt söyler", async () => {
  const z = await aracDuzeni("csgb", () => SAYFA.clone()).ara();
  expect(z.sonuclar).toHaveLength(2);
  expect(notlar(z)).toContain(listeAyari("csgb", manifestler)!.sabit_not);
  expect(notlar(z)).toMatch(/2020–2021 dönemi.*hakem kurulu kararları listeye alınmaz.*metni verilmez/);
});
