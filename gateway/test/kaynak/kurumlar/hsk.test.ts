// HSK ilke kararları uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı (tırnaksız öznitelikler, kapanmayan öğeler) 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve
// belgeler uydurmadır.

import { expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("hsk", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("hsk", yanit);
  return { sonuc: adaptorBul("hsk")!.islemler[islem]!(istemci, govde), ag };
}

const sayfa = (...satirlar: string[]): Response =>
  html(
    `<!DOCTYPE html><html><body><ul><li><a href=/ornek-kararlar>Kararlar</a><li><a href=https://www.hsk.gov.tr/Eklentiler/150120261010ornek-ilke-listesi.pdf target=_blank>2026 Örnek Listesi</a></ul>` +
      `<div class=baslik>İlke Kararları <span style=float:right>25.12.2026</span></div><div class=icerik><p><a href=/ornek-ilke-kararlari target=_blank>Örnek İlke Kararları</a>${satirlar.join("")}</div></body></html>`,
  );
const satir = (dosya: string, ad: string): string => `<p><a href=/Eklentiler/${dosya} target=_blank>${ad}</a>`;

test("hsk_listesi: tırnaksız adres; numara ve tarih yok; ilke kararı olmayan belge girmez", async () => {
  const s = (await cagir(
    "ara",
    sayfa(
      satir("120120261405hakim-ve-savcilarin-ornek-ilke-karari.pdf", "Hâkim ve Savcıların Örnek İlke Kararı"),
      satir("120120261406ornek-atama-kararnamesi.pdf", "Örnek Atama Kararnamesi"),
      satir("120120261407ilke-karari-duyurusu.pdf", "Örnek Duyuru"),
      `<p><a href=https://www.hsk.gov.tr/Eklentiler/130120260900ornek-inceleme-ilke-karari.pdf target=_blank>&#214;rnek &#304;nceleme &#304;lke Karar&#305;</a>`,
    ),
  ).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    {
      tip: "kurum_belgesi",
      kurum: "Hâkimler ve Savcılar Kurulu",
      tur: "HSK_ILKE_KARARI",
      kimlik: "hsk:b120120261405hakim-ve-savcilarin",
      sayi: null,
      tarih: null,
      baslik: "Hâkim ve Savcıların Örnek İlke Kararı",
      metin_durumu: "acilabilir",
      resmi_link: "https://www.hsk.gov.tr/Eklentiler/120120261405hakim-ve-savcilarin-ornek-ilke-karari.pdf",
      tr_uri: "tr://kurul/hsk/b120120261405hakim-ve-savcilarin",
    },
    { kimlik: "hsk:b130120260900ornek-inceleme-ilke", sayi: null, tarih: null, baslik: "Örnek İnceleme İlke Kararı" },
  ]);
  expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([2, 2, []]);
  // Adı ilke kararını yalnız anan belge de girmez; ilke kararı olabileceği için uyarı düşer.
  const anan = [satir("120120261408ornek-ilke-karari.pdf", "Örnek İlke Kararı"), satir("120120261409ornek.pdf", "İlke Kararı Hakkında Duyuru")];
  const a = (await cagir("ara", sayfa(...anan)).sonuc) as Liste;
  expect([a.ogeler.map((o) => o.baslik), a.uyarilar]).toEqual([["Örnek İlke Kararı"], ["ayristirma_kaymasi_olasi"]]);
});

test("ayni_dakikada_yuklenen_iki_belge_ayri_kimlik_alir", async () => {
  const s = (await cagir(
    "ara",
    sayfa(satir("300420261636hakim-ve-savcilar-ornek-ilke-karari.pdf", "Hâkim ve Savcılar İlke Kararı"), satir("300420261636adli-yargi-ornek-ilke-karari.pdf", "Adli Yargı İlke Kararı")),
  ).sonuc) as Liste;
  expect(s.ogeler.map((o) => o.kimlik)).toEqual(["hsk:b300420261636hakim-ve-savcilar", "hsk:b300420261636adli-yargi-ornek"]);
  expect(s.uyarilar).toEqual([]);
});

test("belgenin metni bütün verilir, kişisel numara maskelenir", async () => {
  const adres = "https://www.hsk.gov.tr/Eklentiler/120120261405hakim-ve-savcilarin-ornek-ilke-karari.pdf";
  const pdf = bayt(pdfKur([{ metin: [[50, 780, "Örnek İlke Kararı"], [50, 766, "MADDE 1- Örnek hüküm, ornek@ornek.test"]] }, { metin: [[50, 780, "MADDE 2- Yürürlük"]] }]));
  const { sonuc, ag } = cagir("getir", pdf, { adres });
  const b = (await sonuc) as Belge;
  expect(b.metin).toBe("Örnek İlke Kararı\nMADDE 1- Örnek hüküm, [EPOSTA]\nMADDE 2- Yürürlük");
  expect([b.kunye, b.ham_b64, b.uyarilar]).toEqual([null, null, []]);
  expect(ag.istekler.map((i) => i.url)).toEqual([adres]);
});
