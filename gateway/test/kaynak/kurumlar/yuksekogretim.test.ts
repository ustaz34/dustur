// YÖK usul ve esasları uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve belgeler uydurmadır.

import { expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";
import { aracDuzeni, notlar } from "./arac-duzeni";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("yuksekogretim", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("yuksekogretim", yanit);
  return { sonuc: adaptorBul("yuksekogretim")!.islemler[islem]!(istemci, govde), ag };
}

const KOK = "https://www.yok.gov.tr/documents/documents/";
const satir = (dosya: string, ad: string): string => `<p style="text-align:justify"><span style="font-size:16px"><a href="${KOK}${dosya}" target="_blank">${ad}</a></span></p>\n`;
const sayfa = (...satirlar: string[]): Response =>
  html(
    `<!DOCTYPE html><html><body><ul><li><a href="${KOK}0a1b2c3d4e5f6.pdf" target="_blank">Örnek Aydınlatma Metni</a></li><li><a href="https://www.yok.gov.tr/tr/page/ornek-usul-ve-esaslar">Usul ve Esaslar</a></li></ul>` +
      `<div class="icerik">${satirlar.join("")}</div><footer><a href="${KOK}0a1b2c3d4e5f6.pdf">Örnek Aydınlatma Metni</a></footer></body></html>`,
  );

test("yok_listesi: sonunda görünmez karakter olan satır da girer; kimlik 13 onaltılı hanedir", async () => {
  const s = (await cagir(
    "ara",
    sayfa(
      satir("65f0a1b2c3d4e.pdf", "A&ccedil;ık&ouml;ğretim &Ouml;rnek Programlarına İlişkin Usul ve Esaslar\u200b"),
      satir("65f0a1b2c3d4f.pdf", "Örnek Kurul Usul ve Esasları&#8203; "),
      satir("65f0a1b2c3d50.pdf", "Örnek Kılavuzu"),
      satir("65f0a1b2c3d51.pdf", "ÖRNEK DEĞİŞİM PROGRAMI USUL VE ESASLARI"),
      satir("65f0a1b2c3d52.pdf", "Örnek Enstitü Yönetmeliği"),
      satir("65f0a1b2c3d53.pdf", "Örnek Kurul Tüzüğü"),
    ),
  ).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    {
      tip: "kurum_belgesi",
      kurum: "Yükseköğretim Kurulu",
      tur: "YOK_USUL_VE_ESASLARI",
      kimlik: "yuksekogretim:b65f0a1b2c3d4e",
      sayi: null,
      tarih: null,
      baslik: "Açıköğretim Örnek Programlarına İlişkin Usul ve Esaslar",
      metin_durumu: "acilabilir",
      resmi_link: `${KOK}65f0a1b2c3d4e.pdf`,
      tr_uri: "tr://kurul/yuksekogretim/b65f0a1b2c3d4e",
    },
    { kimlik: "yuksekogretim:b65f0a1b2c3d4f", baslik: "Örnek Kurul Usul ve Esasları" },
    { kimlik: "yuksekogretim:b65f0a1b2c3d51" },
    { kimlik: "yuksekogretim:b65f0a1b2c3d52" },
    { kimlik: "yuksekogretim:b65f0a1b2c3d53" },
  ]);
  expect([s.ogeler.length, s.uyarilar]).toEqual([5, []]);
});

test("alınmayan belgenin olduğunu her yanıt söyler", async () => {
  const z = await aracDuzeni("yuksekogretim", () => sayfa(satir("65f0a1b2c3d4e.pdf", "Örnek Programlara İlişkin Usul ve Esaslar"), satir("65f0a1b2c3d50.pdf", "Örnek Yönergesi"))).ara();
  expect(z.sonuclar).toHaveLength(1);
  expect(notlar(z)).toContain("yuksekogretim: yalnız usul ve esaslar, tüzük ve yönetmelikler alınır; yönerge, ilke ve kılavuz gibi öbür belgeler resmî sayfadadır");
});

test("belgenin metni bütün verilir, kişisel numara maskelenir", async () => {
  const adres = `${KOK}65f0a1b2c3d4e.pdf`;
  const { sonuc, ag } = cagir("getir", bayt(pdfKur([{ metin: [[50, 780, "ÖRNEK USUL VE ESASLAR"], [50, 766, "MADDE 1- Örnek hüküm, ornek@ornek.test"]] }])), { adres });
  const b = (await sonuc) as Belge;
  expect(b.metin).toBe("ÖRNEK USUL VE ESASLAR\nMADDE 1- Örnek hüküm, [EPOSTA]");
  expect([b.kunye, b.ham_b64, b.uyarilar]).toEqual([null, null, []]);
  expect(ag.istekler.map((i) => i.url)).toEqual([adres]);
});
