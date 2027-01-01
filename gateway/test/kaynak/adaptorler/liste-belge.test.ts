// Ortak liste uyarlayıcısı (`src/kaynak/adaptorler/liste-belge.ts`) ve on iki kurumun manifest kalıpları. Ağ yoktur; sayfalar (`test/fixtures/kurullar/`) ve belgeler sentetiktir:
// öğe yapısı 23 Aralık 2026'da kaydedilen sayfalarınkidir, içerik uydurmadır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Env } from "../../../src/env";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { duzMetin, kararKunyesi, listeBelgeAdaptoru, satirlariOku, satirYerleri, sonrakiSayfaVarMi, trTarihOku, veriListesiAdaptoru, yaridaKesik, type KurumEki, type ListeSatiri } from "../../../src/kaynak/adaptorler/liste-belge";
import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari, type ListeBelgeAyari, type ListeKurumu, type SatirSayaci } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { VeriAyari } from "../../../src/resmi-veri/kaynaklar";
import { AramaSonucu, Belge, KurumBelgesi, ResmiVeri } from "../../../src/tipler";
import { docxYap } from "../../yardimci/docx-yap";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { pdfKur, satirlar as satirYaz, type Sayfa } from "../pdf-kur";
import { bayt, bos, html, istemciYap, manifestAl, sahteAg, yonlendir, type SahteIsleyici } from "../yardimci";
import "../../yardimci/reklam-metni";
import "../../yardimci/spk-metni";
import { spkAdaptoru, spkSayfasiDuzelt } from "../../../src/kaynak/adaptorler/spk";

const D = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "kurullar");
type IlkDilim = "reklam" | "rekabet" | "spk";
const SAYFA: Record<IlkDilim, string> = {
  reklam: readFileSync(join(D, "reklam-liste.html"), "utf8"),
  rekabet: readFileSync(join(D, "rekabet-liste.html"), "utf8"),
  spk: readFileSync(join(D, "spk-liste.html"), "utf8"),
};
const ayar = (kurum: ListeKurumu, ek: Partial<ListeBelgeAyari> = {}): ListeBelgeAyari => ({ ...listeAyari(kurum, manifestler)!, ...ek });
/** Bugün hiçbir kurum izinli bölüm vermiyor; ortak uyarlayıcı destekler. */
const IZINLI: Partial<ListeBelgeAyari> = { metin: "izinli_bolumler", izinli_basliklar: ["^A"] };
const satirlar = (kurum: ListeKurumu, sayfa = SAYFA[kurum as IlkDilim], ek: Partial<ListeBelgeAyari> = {}) => satirlariOku(kurum, sayfa, ayar(kurum, ek), ayar(kurum).adres);

/** `eski`nin ilk geçtiği yeri değiştirir. Sayfada yoksa test boşa geçmesin diye fırlatır. */
function degis(sayfa: string, eski: string | RegExp, yeni: string): string {
  const sonuc = sayfa.replace(eski, () => yeni);
  if (sonuc === sayfa) throw new Error(`örnek sayfada yok: ${String(eski)}`);
  return sonuc;
}
/** SPK sayfası; ilk bültenin bağlantısı sonda bir kez daha vardır. */
const YINELENEN = degis(SAYFA.spk, /<\/div>\s*<footer>/, `${/<a class="link".*<\/a>/.exec(SAYFA.spk)![0]}</div><footer>`);

type Yanitlar = SahteIsleyici | Response | readonly Response[];
function ara(kurum: ListeKurumu, yanit: Yanitlar, govde: Record<string, unknown> = {}, ek?: KurumEki, ayarEki: Partial<ListeBelgeAyari> = {}) {
  expect(govdeGecerliMi(kurum, "ara", govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap(kurum, yanit);
  const sonuc = listeBelgeAdaptoru(kurum, ayar(kurum, ayarEki), ek).islemler["ara"]!(istemci, govde) as Promise<AramaSonucu>;
  return { sonuc, ag };
}
function getir(kurum: ListeKurumu, yanit: Yanitlar, govde: Record<string, unknown>, ek?: KurumEki, ayarEki: Partial<ListeBelgeAyari> = {}) {
  const { istemci, ag } = istemciYap(kurum, yanit);
  const sonuc = listeBelgeAdaptoru(kurum, ayar(kurum, ayarEki), ek).islemler["getir"]!(istemci, govde) as Promise<Belge>;
  return { sonuc, ag };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

let saatiGeriAl: () => void;
const saat = (iso: string): void => {
  saatiGeriAl();
  saatiGeriAl = saatKaynaginiAyarla(() => new Date(iso));
};
beforeEach(() => {
  saatiGeriAl = saatKaynaginiAyarla(() => new Date("2026-12-24T12:00:00Z"));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(async () => {
  saatiGeriAl();
  await istemcileriKapat();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("trTarihOku", () => {
  test.each([
    ["08 Ekim 2026", "2026-10-08"],
    ["3.10.2026", "2026-10-03"],
    ["22 Aralık 2026 Salı", "2026-12-22"],
    ["1 KASIM 2025", "2025-11-01"],
    ["9 AĞUSTOS 2025", "2025-08-09"],
    [" 29.02.2024", "2024-02-29"],
    ["1 Ocak 2026", "2026-01-01"],
    ["1 Şubat 2026", "2026-02-01"],
    ["1 Mart 2026", "2026-03-01"],
    ["1 Nisan 2026", "2026-04-01"],
    ["1 Mayıs 2026", "2026-05-01"],
    ["1 Haziran 2026", "2026-06-01"],
    ["1 Temmuz 2026", "2026-07-01"],
    ["1 Eylül 2026", "2026-09-01"],
    ["1.1.1900", "1900-01-01"],
    ["31.12.2100", "2100-12-31"],
  ])("%s", (metin, beklenen) => expect(trTarihOku(metin)).toBe(beklenen));

  test.each([["29.02.2026"], ["31 Kasım 2026"], ["8 Foo 2026"], ["0.1.2026"], ["1.13.2026"], ["8 Ekim 20261"], ["Ekim 2026"], ["tarih 8 Ekim 2026"], ["2026-10-08"], ["3.10.0226"], ["31.12.1899"], ["1 Ocak 2101"], [""]])("okunamayan: %j", (metin) => expect(trTarihOku(metin)).toBeNull());
});

// SPK 2026/93'ü listesine «206/93» diye yazdı (1 Ocak 2027); dosyanın adı `2026-93.pdf`.
describe("SPK: yılı yanlış yazılmış bülten numarası", () => {
  const spkAra = async (sayfa: string) => {
    const { istemci } = istemciYap("spk", html(sayfa));
    const s = (await spkAdaptoru.islemler["ara"]!(istemci, {})) as AramaSonucu;
    return [s.ogeler.map((o) => (o as { baslik: string }).baslik.split(" ")[0]), s.uyarilar.includes("ayristirma_kaymasi_olasi")];
  };
  test.each(["206/92", "20226/92", " 226 / 92"])("dosya adı sırayı doğruluyorsa yıl ondan okunur: %s", async (yazilan) => {
    expect(await spkAra(degis(SAYFA.spk, "Bülten No : 2026/92", `Bülten No : ${yazilan}`))).toEqual([["2026/92", "2026/91"], false]);
  });
  test("sıra tutmuyorsa yazılana dokunulmaz, satırın okunamadığı söylenir", async () => {
    expect(await spkAra(degis(SAYFA.spk, "Bülten No : 2026/92", "Bülten No : 206/93"))).toEqual([["2026/91"], true]);
  });
  test("dört haneli yıl ve öbür satırın numarası değiştirilmez", () => {
    for (const sayfa of [degis(SAYFA.spk, "Bülten No : 2026/92", "Bülten No : 2025/92"), degis(degis(SAYFA.spk, "Bülten No : 2026/92", "Bülten"), "Bülten No : 2026/91", "Bülten No : 206/92"), SAYFA.spk]) expect(spkSayfasiDuzelt(sayfa)).toBe(sayfa);
  });
});

describe("satırlar", () => {
  test("uc_kurumun_satiri", () => {
    const reklam = satirlar("reklam");
    expect(reklam.uyarilar).toEqual([]);
    expect(reklam.satirlar.map((s) => [s.sayi, s.tarih, s.konu])).toEqual([
      ["374", "2026-10-08", null],
      ["373", "2026-09-10", null],
      ["336", "2025-08-12", null],
      ["226", "2014-06-10", null],
      ["197", null, null],
    ]);
    expect(satirlar("spk")).toEqual({
      satirlar: [
        { sayi: "2026/92", esas: null, tarih: "2026-12-22", konu: null, adres: "https://spk.gov.tr/data/6b00000000000000000000b1/2026-92.pdf", metin: "Bülten No : 2026/92 Yayımlanma : 22 Aralık 2026 Salı" },
        { sayi: "2026/91", esas: null, tarih: "2026-12-17", konu: null, adres: "https://spk.gov.tr/data/6b00000000000000000000b2/2026-91.pdf", metin: "Bülten No : 2026/91 Yayımlanma : 17 Aralık 2026 Perşembe" },
      ],
      uyarilar: [],
    });
    // İlk satırın önünde arama formunun aynı etiketleri vardır; değeri bozmazlar.
    expect(satirlar("rekabet")).toEqual({
      satirlar: [
        { sayi: "26-32/939-397", esas: null, tarih: "2026-10-03", konu: "Birleşme ve Devralma", adres: "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501", metin: "Örnek Çimento A.Ş. devralma başvurusu" },
        { sayi: "26-31/900-380", esas: null, tarih: "2026-09-24", konu: "Muafiyet", adres: "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555502", metin: "Örnek Dağıtım Ltd. Şti. muafiyet başvurusu" },
      ],
      uyarilar: [],
    });
  });

  test("satırdan önce başka numara ve tarih yazıyorsa bağlantıya en yakın olan okunur", () => {
    const s = satirlar("rekabet", degis(SAYFA.rekabet, "<table class=", "<p>Karar Sayısı : 20-01/1-1 Karar Tarihi : 2.1.2020</p><table class="));
    expect(s.satirlar[0]).toMatchObject({ sayi: "26-32/939-397", tarih: "2026-10-03" });
    expect([s.satirlar.length, s.uyarilar]).toEqual([2, ["ayristirma_kaymasi_olasi"]]); // satırsız kalan numara: bağlantısı okunamayan bir satır olabilir
    const ayni = satirlar("rekabet", degis(SAYFA.rekabet, "<table class=", "<p>Karar Sayısı : 26-32/939-397</p><table class="));
    expect(ayni.uyarilar).toEqual([]); // sayfa aranan numarayı yinelemiş
  });

  test("etiketin harf büyüklüğü fark etmez", () => {
    expect(satirlar("reklam", degis(SAYFA.reklam, "tarihli 373 Sayılı", "Tarihli 373 sayılı")).satirlar[1]).toMatchObject({ sayi: "373", tarih: "2026-09-10" });
  });

  test("numara_dosya_adindan_okunmaz", () => {
    const s = satirlar("reklam").satirlar[3]!;
    expect(s.adres).toMatch(/0f3ac329be7d4c1e9a5b66d0c2e18f74\.doc$/);
    expect(s.sayi).toBe("226");
    // Numara yalnız dosya adındaysa satır numarasızdır.
    expect(satirlar("reklam", '<a href="/data/a/374 Sayılı Reklam Kurulu.pdf">Kararlar</a>')).toEqual({ satirlar: [], uyarilar: [] });
  });

  test("adres yüzde kodlanır ve getir şemasından geçer", () => {
    const adresler = satirlar("reklam").satirlar.map((s) => s.adres);
    expect(adresler[0]).toBe("https://ticaret.gov.tr/data/6a00000000000000000000b1/374%20Say%C4%B1l%C4%B1%20Bas%C4%B1n%20B%C3%BClteni.pdf");
    for (const kurum of ["reklam", "rekabet", "spk"] as const) for (const s of satirlar(kurum).satirlar) expect(govdeGecerliMi(kurum, "getir", { adres: s.adres, sayi: s.sayi }), s.adres).toBe(true);
  });

  test("menu_belgesi_listeye_girmez", () => {
    for (const kurum of ["reklam", "spk"] as const) {
      expect(satirlar(kurum).satirlar.some((s) => /5[ab]0+a[12]/.test(s.adres)), kurum).toBe(false);
      expect(satirlar(kurum).uyarilar, kurum).toEqual([]);
    }
  });

  test.each([
    ["bağlantı metni", '<a href="/data/a/x.pdf">Reklam Kurulu Basın Bülteni</a>'],
    ["büyük harf", '<a href="/data/a/x.pdf">REKLAM KURULU BASIN BÜLTENİ</a>'],
    ["ayrışık ü", '<a href="/data/a/x.pdf">Basın Bu\u0308lteni</a>'],
    ["dosya adı", '<a href="/data/a/Basın Bülteni.pdf">Ekim</a>'],
    ["ASCII dosya adı", '<a href="/data/a/basin_bulteni%ZZ.pdf">Ekim</a>'],
    ["bağlantının önündeki metin", '5 Kasım 2026 tarihli 375 numaralı toplantının basın bülteni için <a href="/data/a/x.pdf">tıklayınız.</a>'],
    ["rakamı uzun numara", '1374 Sayılı Reklam Kurulu Toplantısı Basın Bülteni için <a href="/data/a/x.pdf">tıklayınız.</a>'], // 374 okunmaz
  ])("numarasiz_bulten_kaymadir: %s", (_ad, satir) => {
    const s = satirlar("reklam", degis(SAYFA.reklam, "</table>", `</table><p>${satir}</p>`));
    expect(s.satirlar).toHaveLength(5);
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("aynı numara iki ayrı belgedeyse ikisi de kalır; aynı belgenin yinelenen bağlantısı tek satırdır", () => {
    const iki = satirlar("spk", degis(SAYFA.spk, "2026/91", "2026/92"));
    expect(iki.satirlar.map((x) => [x.sayi, x.tarih])).toEqual([
      ["2026/92", "2026-12-22"],
      ["2026/92", "2026-12-17"],
    ]);
    expect(iki.uyarilar).toEqual(["eslesme_belirsiz"]);
    expect(satirlar("spk", YINELENEN)).toEqual({ satirlar: satirlar("spk").satirlar, uyarilar: [] });
    // Belgenin adresi aynı, numarası başkaysa iki satırdır: hangi numaranın yanlış olduğu bilinmez.
    const tekAdres = satirlar("spk", degis(SAYFA.spk, "b2/2026-91.pdf", "b1/2026-92.pdf"));
    expect([tekAdres.satirlar.map((x) => x.sayi), tekAdres.uyarilar]).toEqual([["2026/92", "2026/91"], []]);
  });

  test("başka siteye giden bağlantı satır değildir", () => {
    const baska = SAYFA.rekabet.replaceAll('href="/Karar', 'href="https://rekabet.ornek.test/Karar');
    expect(satirlar("rekabet", baska).satirlar).toEqual([]);
    expect(satirlar("rekabet", baska, { baglanti: "/Karar\\?kararId=[0-9a-f-]{36}$" }).satirlar).toEqual([]); // kalıpta ana makine yazmasa da
    expect(satirlar("rekabet", SAYFA.rekabet.replaceAll('href="/Karar', 'href="http://[/Karar')).satirlar).toEqual([]); // çözülemeyen adres
  });

  test.each([
    ["kullanıcı bilgisi", "https://kisi:gizli@www.rekabet.gov.tr/Karar?kararId="],
    ["başka yol", "/tr/Karar?kararId="],
    ["başka siteyi gösteren parametre", "/git?u=https://ornek.test/Karar?kararId="],
  ])("Rekabet listesi `getir`in reddedeceği adresi vermez: %s", (_ad, adres) => {
    const s = satirlar("rekabet", SAYFA.rekabet.replaceAll('href="/Karar?kararId=', `href="${adres}`));
    expect(s.satirlar).toEqual([]);
  });

  describe("bağlantısı okunamayan satır sessizce kaybolmaz, numarası başka belgeye geçmez", () => {
    const mutlak = (kurum: ListeKurumu, href: string): string => new URL(href, ayar(kurum).adres).href;
    // `null`: bağlantının `href`i yoktur.
    const BOZMALAR: Record<string, (kurum: IlkDilim, href: string) => string | null> = {
      "parametre sonda": (_k, h) => h + (h.includes("?") ? "&amp;v=1" : "?v=1"),
      "parametre başta": (_k, h) => (h.includes("?") ? h.replace("?", "?v=1&amp;") : `${h}?v=1&amp;w=2`),
      "http:": (k, h) => mutlak(k, h).replace("https:", "http:"),
      "www.": (k, h) => (k === "rekabet" ? mutlak(k, h).replace("//www.", "//") : mutlak(k, h).replace("//", "//www.")),
      parça: (_k, h) => `${h}#sayfa=1`,
      "çözülemeyen adres": () => "http://[",
      "başka uzantı": (k, h) => (k === "rekabet" ? `/Karar/${h.slice(-36)}.pdf` : h.replace(/\.[a-z]+$/i, ".rar")),
      "#": () => "#",
      "javascript:": () => "javascript:void(0)",
      "belgeye benzemeyen yol": () => "/detay/12",
      "href yok": () => null,
    };
    const HREF: Record<IlkDilim, RegExp> = { reklam: /href="([^"]*\/data\/6a[^"]*)"/g, rekabet: /href="(\/Karar\?[^"]*)"/g, spk: /href="(\/data\/6b[^"]*)"/g };

    test.each((["reklam", "rekabet", "spk"] as const).flatMap((k) => Object.keys(BOZMALAR).map((b): [IlkDilim, string] => [k, b])))("%s, %s", (kurum, bozma) => {
      const asil = satirlar(kurum).satirlar;
      const hrefler = [...SAYFA[kurum].matchAll(HREF[kurum])].map((e) => e[1]!);
      expect(hrefler).toHaveLength(asil.length);
      hrefler.forEach((href, i) => {
        const bozuk = BOZMALAR[bozma]!(kurum, href);
        const s = satirlar(kurum, degis(SAYFA[kurum], `href="${href}"`, bozuk === null ? "" : `href="${bozuk}"`));
        expect(s.satirlar, `${i}. satır`).toEqual(asil.filter((_, j) => j !== i));
        expect(s.uyarilar, `${i}. satır`).toEqual(["ayristirma_kaymasi_olasi"]);
      });
    });

    test("numara taşımayan belge bağlantısı uyarı vermez", () => {
      const s = satirlar("reklam", degis(SAYFA.reklam, "<h1>", '<p><a href="/data/tarife.xlsx">Tarife</a> <a href="https://ornek.test/rehber.pdf">Rehber</a></p><h1>'));
      expect([s.satirlar.length, s.uyarilar]).toEqual([5, []]);
    });

    test("son satırdan sonra belge bağlantısı olmasa da uyarı düşer", () => {
      for (const kurum of ["reklam", "spk"] as const) {
        const sayfa = degis(SAYFA[kurum], /<footer>.*<\/footer>/, "<p>Alt bilgi</p>");
        expect(satirlar(kurum, sayfa), kurum).toEqual(satirlar(kurum));
        const son = [...sayfa.matchAll(HREF[kurum])].at(-1)![0];
        expect(satirlar(kurum, degis(sayfa, son, 'href="#"')), kurum).toEqual({ satirlar: satirlar(kurum).satirlar.slice(0, -1), uyarilar: ["ayristirma_kaymasi_olasi"] });
      }
    });

    test("tarihsiz satır, önündeki okunamayan satırların tarihini almaz", () => {
      const sayfa = degis(degis(SAYFA.reklam, /href="[^"]*bulten\.docx"/, 'href="#"'), /href="[^"]*\.doc"/, 'href="#"'); // 336 ve 226
      expect(satirlar("reklam", sayfa).satirlar.map((x) => [x.sayi, x.tarih])).toEqual([
        ["374", "2026-10-08"],
        ["373", "2026-09-10"],
        ["197", null],
      ]);
    });

    test("önceki satırın bağlantısı da bu satırın tarihi de okunamıyorsa önceki satırın tarihi yazılmaz", () => {
      const rekabet = degis(degis(SAYFA.rekabet, 'href="/Karar?', 'href="#'), "24.09.2026", "belirsiz");
      expect(satirlar("rekabet", rekabet).satirlar).toEqual([{ ...satirlar("rekabet").satirlar[1]!, tarih: null }]);
      const spk = degis(degis(SAYFA.spk, /href="[^"]*2026-92\.pdf"/, 'href="#"'), "17 Aralık 2026", "belirsiz");
      expect(satirlar("spk", spk).satirlar.map((x) => [x.sayi, x.tarih])).toEqual([["2026/91", null]]);
    });

    test("numarası iki kez yazan satırın tarihi okunur", () => {
      const reklam = degis(SAYFA.reklam, "Toplantısı Basın Bülteni için", "Toplantısı: 374 Sayılı Reklam Kurulu Basın Bülteni için");
      expect(satirlar("reklam", reklam)).toEqual(satirlar("reklam"));
      const rekabet = degis(degis(SAYFA.rekabet, 'href="/Karar?', 'href="#'), "<td>Muafiyet</td><td>", "<td>Karar Sayısı : 26-31/900-380 Karar Türü : Muafiyet</td><td>");
      expect(satirlar("rekabet", rekabet).satirlar).toEqual([satirlar("rekabet").satirlar[1]]); // önünde bağlantısız satır da var
    });

    test("listede okunan numaranın başka yerde anılması uyarı vermez; okunmamış numara verir", () => {
      const anma = (sayi: string): string => `<p>${sayi} Sayılı Reklam Kurulu toplandı.</p>`;
      for (const yer of ["<h1>", "<footer>", "</body>"]) {
        expect(satirlar("reklam", degis(SAYFA.reklam, yer, anma("373") + yer)), yer).toEqual(satirlar("reklam"));
        expect(satirlar("reklam", degis(SAYFA.reklam, yer, anma("375") + yer)), yer).toEqual({ satirlar: satirlar("reklam").satirlar, uyarilar: ["ayristirma_kaymasi_olasi"] });
      }
    });

    test("numara anıldığı yerden başka belgeye yazılsa da bağlantısı bozuk satırı örtmez", () => {
      const reklam = degis(SAYFA.reklam, "<h1>", '<p>374 Sayılı Reklam Kurulu toplandı. <a href="/data/a/rehber.pdf">Rehber</a></p><h1>');
      expect(satirlar("reklam", degis(reklam, "374 Sayılı Basın Bülteni.pdf", "374.pdf?v=1")).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
      const rekabet = degis(SAYFA.rekabet, "<table class=", '<p>Karar Sayısı : 26-32/939-397 <a href="/Karar?kararId=11111111-2222-3333-4444-555555555509">Duyuru</a></p><table class=');
      expect(satirlar("rekabet", degis(rekabet, "555555555501\">Örnek", "555555555501&amp;v=1\">Örnek")).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
      // Okunan numara, belgeye benzeyen bir bağlantıdan uzakta anılıyorsa o bağlantının değildir.
      const uzak = degis(degis(SAYFA.reklam, "<footer>", "<footer><p>373 Sayılı Reklam Kurulu toplandı.</p>"), '"/data/5a00000000000000000000a2/yonetmelik.pdf"', '"https://ornek.test/rehber.pdf"');
      expect(satirlar("reklam", uzak)).toEqual(satirlar("reklam"));
    });

    test("numara belgelerin çoğunda bağlantının içindeyse önünde kalan numara o belgeye yazılmaz", () => {
      const bitisik = degis(degis(SAYFA.spk, /<footer><p>.*<\/p>/, "<footer>"), /href="[^"]*2026-91\.pdf"/, 'href="#"');
      expect(satirlar("spk", bitisik)).toEqual({ satirlar: satirlar("spk").satirlar.slice(0, 1), uyarilar: ["ayristirma_kaymasi_olasi"] });
      // Tek satırın biçimi değişince öbür satırlar düşmez.
      const karisik = degis(SAYFA.reklam, /(<strong>08 Ekim.*?)(<a [^>]*>)/, "").replace("tıklayınız.</a><br>", '<a href="/data/a/374.pdf">8 Ekim 2026 tarihli 374 Sayılı Reklam Kurulu Basın Bülteni</a><br>');
      const s = satirlar("reklam", karisik);
      expect([s.satirlar.map((x) => [x.sayi, x.tarih]), s.uyarilar]).toEqual([satirlar("reklam").satirlar.map((x) => [x.sayi, x.tarih]), []]);
    });

    test("numara bağlantıdan en çok 120 karakter önce biter", () => {
      const sayfa = (uzaklik: number): string => `<p>8 Ekim 2026 tarihli 374 Sayılı Reklam Kurulu ${"x".repeat(uzaklik - 1)} <a href="/data/a/x.pdf">aç</a></p>`;
      expect(satirlar("reklam", sayfa(120))).toMatchObject({ satirlar: [{ sayi: "374", tarih: "2026-10-08" }], uyarilar: [] });
      expect(satirlar("reklam", sayfa(121))).toEqual({ satirlar: [], uyarilar: ["ayristirma_kaymasi_olasi"] });
    });

    test("SPK belgesinin klasörü 24 hanedir: başka klasördeki belge satır olmaz", () => {
      const s = satirlar("spk", degis(SAYFA.spk, "/data/6b00000000000000000000b1/", "/data/6b/"));
      expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["2026/91"], ["ayristirma_kaymasi_olasi"]]);
    });
  });

  test("görünmez karakterler atılır", () => {
    const sayfa = degis(SAYFA.reklam, "tarihli 373 Sayılı Reklam Kurulu", "tarihli\u200b 3\u200b7\u00ad3\ufeff Sa\u2060yılı \u200b Reklam\u200c \u200dKurulu");
    expect(satirlar("reklam", sayfa)).toEqual(satirlar("reklam"));
    const konu = degis(SAYFA.rekabet, "Birleşme ve Devralma</td>", "Birleşme ve Devralma \u200b</td>");
    expect(satirlar("rekabet", konu)).toEqual(satirlar("rekabet"));
    const metin = degis(SAYFA.rekabet, "Örnek Çimento", "Örnek\u200b \u200bÇimento");
    expect(satirlar("rekabet", metin)).toEqual(satirlar("rekabet"));
  });

  test("numara künyedeki biçimiyle okunur: 2026/09 ile 2026/9 aynı numaradır", () => {
    const sayfa = degis(degis(SAYFA.spk, "2026/92", "2026/09"), "2026/91", "2026/9");
    const s = satirlar("spk", sayfa);
    expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["2026/9", "2026/9"], ["eslesme_belirsiz"]]);
  });

  test("tarih, numaranın tarihidir: satırdaki başka tarih okunmaz", () => {
    const sayfa = degis(SAYFA.reklam, "373 Sayılı Reklam Kurulu Toplantısı", "373 Sayılı Reklam Kurulu Toplantısı (yayım 25 Eylül 2026)");
    expect(satirlar("reklam", sayfa).satirlar[1]).toMatchObject({ sayi: "373", tarih: "2026-09-10" });
  });
});

describe("ara", () => {
  test("künyeler: sayfa sırasıyla, metin durumu uzantıdan ve ayardan", async () => {
    const { sonuc, ag } = ara("reklam", html(SAYFA.reklam));
    const s = await sonuc;
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", "https://ticaret.gov.tr/tuketici/ticari-reklamlar/reklam-kurulu-kararlari"]]);
    expect(ag.istekler[0]!.basliklar.get("accept")).toContain("text/html");
    expect([s.toplam, s.uyarilar]).toEqual([5, []]);
    expect(s.ogeler[0]).toEqual(
      KurumBelgesi.parse({
        tip: "kurum_belgesi",
        kaynak: "reklam",
        kimlik: "reklam:374",
        kurum: "Reklam Kurulu",
        tur: "REKLAM_KURULU_BULTENI",
        sayi: "374",
        tarih: "2026-10-08",
        baslik: "374 sayılı Reklam Kurulu toplantısı basın bülteni",
        metin_durumu: "acilabilir",
        resmi_link: "https://ticaret.gov.tr/data/6a00000000000000000000b1/374%20Say%C4%B1l%C4%B1%20Bas%C4%B1n%20B%C3%BClteni.pdf",
        tr_uri: "tr://kurul/reklam/374",
      }),
    );
    expect(s.ogeler.map((o) => (o as KurumBelgesi).metin_durumu)).toEqual(["acilabilir", "acilabilir", "acilabilir", "okunamadi", "okunamadi"]); // pdf, PDF, docx, doc, zip
  });

  test("metni kapalı kurumda .doc ve .zip de «verilmiyor»dur: denenmemiş metin okunamamış sayılmaz", async () => {
    const s = await ara("reklam", html(SAYFA.reklam), {}, undefined, { metin: "yok" }).sonuc;
    expect(s.ogeler.map((o) => (o as KurumBelgesi).metin_durumu)).toEqual(Array(5).fill("verilmiyor"));
  });

  test("tarihsiz_satir", async () => {
    const s = await ara("reklam", html(SAYFA.reklam)).sonuc;
    expect(s.ogeler[4]).toMatchObject({ kimlik: "reklam:197", tarih: null });
    expect(s.uyarilar).toEqual([]);
  });

  test("yılı yanlış yazılmış tek tarih listeyi düşürmez", async () => {
    for (const [kurum, tarih, bozuk] of [["reklam", "10.9.2026", "10.9.0226"], ["rekabet", "3.10.2026", "3.10.0226"], ["spk", "22 Aralık 2026", "22 Aralık 0226"]] as const) {
      const asil = (await ara(kurum, html(SAYFA[kurum])).sonuc).ogeler as KurumBelgesi[];
      const s = await ara(kurum, html(degis(SAYFA[kurum], tarih, bozuk))).sonuc;
      const i = kurum === "reklam" ? 1 : 0;
      expect(s.ogeler, kurum).toEqual(asil.map((o, j) => (j === i ? { ...o, tarih: null } : o)));
      expect(s.uyarilar, kurum).toEqual([]);
    }
  });

  test("spk: yıl sayfası, 2. sayfa; metin durumu ayardan", async () => {
    const { sonuc, ag } = ara("spk", html(SAYFA.spk));
    expect((await sonuc).ogeler[0]).toMatchObject({ kimlik: "spk:2026-92", sayi: "2026/92", metin_durumu: "verilmiyor", tr_uri: "tr://kurul/spk/2026-92" });
    expect((await ara("spk", html(SAYFA.spk), {}, undefined, IZINLI).sonuc).ogeler[0]).toMatchObject({ metin_durumu: "izinli_bolumler" });
    expect(ag.istekler[0]!.url).toBe("https://spk.gov.tr/spk-bultenleri/2026-yili-spk-bultenleri");
    const iki = ara("spk", html(SAYFA.spk), { yil: 2025, sayfa: 2 });
    expect((await iki.sonuc).toplam).toBe(32); // 30 + 2
    expect(iki.ag.istekler[0]!.url).toBe("https://spk.gov.tr/spk-bultenleri/2025-yili-spk-bultenleri?s=2");
  });

  test("göreli bağlantı, yönlendirmeden sonraki sayfanın adresine göre çözülür", async () => {
    const goreli = SAYFA.spk.replaceAll('href="/data/', 'href="data/');
    const { sonuc, ag } = ara("spk", [yonlendir(302, "https://spk.gov.tr/"), html(goreli)]);
    expect((await sonuc).ogeler.map((o) => (o as KurumBelgesi).resmi_link)).toEqual(satirlar("spk").satirlar.map((s) => s.adres));
    expect(ag.cagri).toBe(2);
  });

  test("rekabet_arama_adresi", async () => {
    const { sonuc, ag } = ara("rekabet", html(SAYFA.rekabet), { metin: "akaryakıt dağıtım", sayfa: 2 });
    await sonuc;
    const url = ag.istekler[0]!.url;
    expect(url).toContain("PdfText=akaryak%C4%B1t+da%C4%9F%C4%B1t%C4%B1m");
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ sayfaAdi: "", YayinlanmaTarihi: "", PdfText: "akaryakıt dağıtım", KararTuruID: "", KararSayisi: "", KararTarihi: "", page: "2" });
    const sayiyla = ara("rekabet", html(SAYFA.rekabet), { sayi: "26-32/939-397" });
    await sayiyla.sonuc;
    expect(new URL(sayiyla.ag.istekler[0]!.url).searchParams.get("KararSayisi")).toBe("26-32/939-397");
    const baslikla = ara("rekabet", html(SAYFA.rekabet), { baslik: "çimento" });
    await baslikla.sonuc;
    expect(new URL(baslikla.ag.istekler[0]!.url).searchParams.get("sayfaAdi")).toBe("çimento");
    const duz = ara("rekabet", html(SAYFA.rekabet));
    await duz.sonuc;
    expect(duz.ag.istekler[0]!.url).toBe(ayar("rekabet").adres); // 1. sayfada sayfa parametresi yazılmaz
  });

  test("toplam: dolu sayfada alt sınır; atılan satır sayfayı eksik göstermez; kurumun okuduğu toplam geçerlidir", async () => {
    const dolu = await ara("spk", html(SAYFA.spk), { sayfa: 3 }, undefined, { sayfa_satiri: 2 }).sonuc;
    expect([dolu.toplam, dolu.uyarilar]).toEqual([6, ["sonuc_tavani_kesildi"]]);
    const yinelenen = await ara("spk", html(YINELENEN), {}, undefined, { sayfa_satiri: 3 }).sonuc;
    expect([yinelenen.ogeler.length, yinelenen.toplam, yinelenen.uyarilar]).toEqual([2, 2, ["sonuc_tavani_kesildi"]]);
    const ayniNumara = await ara("spk", html(degis(SAYFA.spk, "2026/91", "2026/92")), {}, undefined, { sayfa_satiri: 3 }).sonuc;
    expect([ayniNumara.toplam, ayniNumara.uyarilar]).toEqual([2, ["eslesme_belirsiz"]]); // iki satır sayılır, sayfa dolu değil
    const numarasiz = await ara("spk", html(degis(SAYFA.spk, "Bülten No : 2026/91", "Bülten")), {}, undefined, { sayfa_satiri: 2 }).sonuc;
    expect([numarasiz.toplam, numarasiz.uyarilar]).toEqual([1, ["ayristirma_kaymasi_olasi", "sonuc_tavani_kesildi"]]);
    const bagsiz = await ara("spk", html(degis(SAYFA.spk, "2026-92.pdf", "2026-92.pdf?v=1")), {}, undefined, { sayfa_satiri: 2 }).sonuc;
    expect([bagsiz.toplam, bagsiz.uyarilar]).toEqual([1, ["ayristirma_kaymasi_olasi", "sonuc_tavani_kesildi"]]);
    const yazan = await ara("rekabet", html(SAYFA.rekabet), {}, { toplam: () => 10_585 }, { sayfa_satiri: 2 }).sonuc;
    expect([yazan.toplam, yazan.uyarilar]).toEqual([10_585, []]);
    // Okunamayan ya da satır sayısından küçük toplam yok sayılır.
    for (const toplam of [null, 0, 1]) {
      const s = await ara("rekabet", html(SAYFA.rekabet), {}, { toplam: () => toplam }, { sayfa_satiri: 2 }).sonuc;
      expect([s.toplam, s.uyarilar], String(toplam)).toEqual([2, ["sonuc_tavani_kesildi"]]);
    }
    expect((await ara("rekabet", html(SAYFA.rekabet), {}, { toplam: () => 2 }).sonuc).toplam).toBe(2);
  });

  // Sayfa beklenenden az satırla gelse de site sonraki sayfaya bağlıyorsa liste orada bitmemiştir.
  describe("sonraki sayfanın bağlantısı", () => {
    const SPK = "/spk-bultenleri/2026-yili-spk-bultenleri";
    const sayfali = (...adresler: string[]): string => `${SAYFA.spk}<nav>${adresler.map((a) => `<a href="${a}">Örnek</a>`).join("")}</nav>`;
    const uyarilar = async (govde: string, g: Record<string, unknown> = {}): Promise<string[]> => (await ara("spk", html(govde), g).sonuc).uyarilar;
    beforeEach(() => saat("2026-12-27T12:00:00Z"));

    test.each([
      ["sonraki sayfa", {}, [`${SPK}?s=2`]],
      ["göreli, son sayfaya atlayan", {}, ["?s=4"]],
      ["tam adres, ikinci sayfadan", { sayfa: 2 }, [`${SPK}?s=1`, `https://spk.gov.tr${SPK}?s=3`]],
      ["başka parametreyle, HTML varlığıyla", {}, [`${SPK}?sira=1&amp;s=2`]],
    ])("tavan uyarısı düşer: %s", async (_ad, g, adresler) => {
      expect(await uyarilar(sayfali(...adresler), g)).toEqual(["sonuc_tavani_kesildi"]);
    });

    test.each([
      ["bağlantı yok", {}, []],
      ["son sayfa: yalnız önceki sayfalar ve kendisi", { sayfa: 4 }, [`${SPK}?s=1`, `${SPK}?s=3`, `${SPK}?s=4`]],
      ["başka yılın sayfası", {}, ["/spk-bultenleri/2025-yili-spk-bultenleri?s=2"]],
      ["başka site", {}, [`https://ornek.test${SPK}?s=2`]],
      ["başka parametre", {}, [`${SPK}?p=2`]],
      ["sayı değil", {}, [`${SPK}?s=son`, `${SPK}?s=`, "http://[bozuk?s=2"]],
    ])("düşmez: %s", async (_ad, g, adresler) => {
      expect(await uyarilar(sayfali(...adresler), g)).not.toContain("sonuc_tavani_kesildi");
    });

    test("aramada yalnız aynı aramanın sayfasına bakılır", () => {
      const acilan = "https://ornek.test/kararlar?konu=%C3%BCcret&yil=0&page=2";
      const bak = (adres: string): boolean => sonrakiSayfaVarMi(`<a class=x href="${adres}">3</a>`, acilan, "page", 2);
      expect(["/kararlar?konu=ücret&amp;yil=0&amp;page=3", "?yil=0&page=9&konu=%C3%BCcret"].map(bak)).toEqual([true, true]);
      expect(["/kararlar?page=3", "/kararlar?konu=vekalet&yil=0&page=3", "/kararlar?konu=ücret&yil=0&page=2"].map(bak)).toEqual([false, false, false]);
    });
  });

  test("kurumun künyesi: numarası okunamayan satır atılmaz", async () => {
    const sayfa = degis(SAYFA.rekabet, "26-31/900-380", "26-31/900");
    const gelen: (string | null)[] = [];
    const tarihler: (string | null)[] = [];
    const kunye: KurumEki["kunye"] = (s, a) => {
      gelen.push(s.sayi);
      tarihler.push(s.tarih, s.konu);
      return KurumBelgesi.parse({ tip: "kurum_belgesi", kaynak: "rekabet", kimlik: `x:${s.sayi}`, kurum: a.kurum, tur: a.belge_turu, baslik: s.metin, metin_durumu: "acilabilir", resmi_link: s.adres });
    };
    const s = await ara("rekabet", html(sayfa), {}, { kunye }).sonuc;
    expect([gelen, s.ogeler.length, s.uyarilar]).toEqual([["26-32/939-397", null], 2, []]);
    expect(tarihler).toEqual(["2026-10-03", "Birleşme ve Devralma", "2026-09-24", "Muafiyet"]); // numarası okunmasa da kendi tarihi ve konusu
    // Aynı belgenin ikinci bağlantısı ("Kararı aç") numarasız ikinci satır olmaz.
    gelen.length = 0;
    const ikinci = SAYFA.rekabet.replace(/(<a href="\/Karar\?[^>]*>)[^<]*<\/a>/g, "$&$1Kararı aç</a>");
    expect(ikinci).not.toBe(SAYFA.rekabet);
    const t = await ara("rekabet", html(ikinci), {}, { kunye }, { sayfa_satiri: 4 }).sonuc;
    expect([gelen, t.toplam, t.uyarilar]).toEqual([["26-32/939-397", "26-31/900-380"], 2, []]);
    expect((await ara("rekabet", html(sayfa)).sonuc).ogeler).toHaveLength(1);
  });

  test("kurumun künyesi: numarası uzakta kalan karar listede kalır; numara, tarih ve konu verilmez", async () => {
    const sayfa = degis(SAYFA.rekabet, "<td>Muafiyet</td>", `<td>Muafiyet ${"a".repeat(80)}</td>`);
    const gelen: ListeSatiri[] = [];
    const kunye: KurumEki["kunye"] = (s, a) => {
      gelen.push(s);
      return KurumBelgesi.parse({ tip: "kurum_belgesi", kaynak: "rekabet", kimlik: `x:${s.sayi}`, kurum: a.kurum, tur: a.belge_turu, baslik: s.metin, metin_durumu: "acilabilir", resmi_link: s.adres });
    };
    const s = await ara("rekabet", html(sayfa), {}, { kunye }, { sayfa_satiri: 3 }).sonuc;
    const [ilk, ikinci] = satirlar("rekabet").satirlar;
    expect(gelen).toEqual([ilk, { ...ikinci, sayi: null, tarih: null, konu: null }]);
    expect([s.ogeler.length, s.uyarilar]).toEqual([2, ["ayristirma_kaymasi_olasi", "sonuc_tavani_kesildi"]]); // numaranın asıl satırı atlanan sayılır
  });

  test("numarası kurumun biçiminde olmayan satır kaymadır", async () => {
    const s = await ara("reklam", html(degis(SAYFA.reklam, "373 Sayılı", "073 Sayılı"))).sonuc;
    expect([s.ogeler.length, s.uyarilar]).toEqual([4, ["ayristirma_kaymasi_olasi"]]);
  });

  test("boş liste: aramasızda kayma, 2. sayfada toplamın ötesi, aramada uyarılı boş sonuç", async () => {
    const BOS = "<html><body><p>Kayıt yok</p></body></html>";
    const NUMARASIZ = '<a href="/data/6b00000000000000000000b1/x.pdf">SPK Bülteni</a>';
    expect(await hata(ara("reklam", html(BOS)).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
    expect(await hata(ara("spk", html(NUMARASIZ)).sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
    expect(await hata(ara("spk", html(NUMARASIZ), { sayfa: 2 }).sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
    expect(await hata(ara("spk", html(SAYFA.spk.replaceAll(/href="[^"]*\.pdf"/g, 'href="#"'))).sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]); // bağlantıların hiçbiri tanınmıyor
    expect(await hata(ara("spk", html(BOS), { sayfa: 2 }).sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
    expect(await ara("rekabet", html(BOS), { metin: "yok" }).sonuc).toEqual({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(await ara("rekabet", html(BOS), { metin: "yok" }, { toplam: () => 0 }).sonuc).toEqual({ ogeler: [], toplam: 0, uyarilar: [] }); // sayfa "0 sonuç" yazıyor
    expect(await hata(ara("rekabet", html(BOS), { metin: "var" }, { toplam: () => 7 }).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
    const bicimsiz = SAYFA.rekabet.replaceAll(/26-3[12]\/9/g, "26-32/9999999"); // satırlar var, hiçbirinin numarası kurumun biçiminde değil
    expect(await hata(ara("rekabet", html(bicimsiz), { metin: "çimento" }).sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
  });

  describe("yilbasinda_onceki_yil_okunur", () => {
    const YIL = (y: number): string => `https://spk.gov.tr/spk-bultenleri/${y}-yili-spk-bultenleri`;
    const yeniYil =
      (ilk: () => Response): SahteIsleyici =>
      (istek) =>
        istek.url.includes("2027-yili") ? ilk() : html(SAYFA.spk);
    const YOK = (): Response => bos(404);
    const BOS = (): Response => html("<p>2027 bültenleri</p>");
    beforeEach(() => saat("2026-12-31T21:30:00Z")); // Türkiye'de 1 Ocak 2027, 00.30

    test.each([
      ["sayfa yok", YOK],
      ["sayfa boş", BOS],
    ])("%s", async (_ad, ilk) => {
      const { sonuc, ag } = ara("spk", yeniYil(ilk));
      expect((await sonuc).ogeler[0]).toMatchObject({ sayi: "2026/92" });
      expect(ag.istekler.map((i) => i.url)).toEqual([YIL(2027), YIL(2026)]);
    });

    /** SPK olmayan sayfayı 200 kodlu `/404.html`e yönlendirir (25 Aralık 2026'da 2031 listesinde görüldü). */
    const YONLENEN: SahteIsleyici = (istek) => (istek.url.endsWith("/404.html") ? html("<h1>Sayfa Bulunamadı</h1>") : istek.url.includes("2027-yili") ? yonlendir(302, "/404.html") : html(SAYFA.spk));

    test("404 sayfasına yönlenen yıl sayfası yok sayılır: önceki yıl okunur; yıl yazıldıysa http_404'tür", async () => {
      const { sonuc, ag } = ara("spk", YONLENEN);
      expect((await sonuc).ogeler[0]).toMatchObject({ sayi: "2026/92" });
      expect(ag.istekler.map((i) => i.url)).toEqual([YIL(2027), "https://spk.gov.tr/404.html", YIL(2026)]);
      expect(await hata(ara("spk", YONLENEN, { yil: 2027 }).sonuc)).toEqual(["http_404", null]);
      // Yılsız listenin adresi değişmiş olabilir: kaynağın kendi sorunudur, olduğu gibi kalır.
      expect(await hata(ara("reklam", (istek) => (istek.url.endsWith("/404.html") ? html("yok") : yonlendir(302, "/404.html"))).sonuc)).toEqual(["ayristirma", "sahte_basari"]);
    });

    test("boş sayfa önceki yılın bültenini anıyorsa yedek okunur; yeni yılın okunamayan numarası yedeğe düşmez", async () => {
      const eski = ara("spk", yeniYil(() => html("<p>2027 bültenleri</p><p>Son bülten: Bülten No : 2026/92</p>")));
      expect((await eski.sonuc).ogeler[0]).toMatchObject({ sayi: "2026/92" });
      expect(eski.ag.istekler.map((i) => i.url)).toEqual([YIL(2027), YIL(2026)]);
      const yeni = ara("spk", yeniYil(() => html("<p>Bülten No : 2027/1</p>")));
      expect(await hata(yeni.sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
      expect(yeni.ag.cagri).toBe(1);
    });

    test("kanarya yılbaşında sağlıklıdır: sayfa yokken, boşken ve yalnız ilk bülten varken", async () => {
      const ILK = (): Response => html(SAYFA.spk.replaceAll("2026/92", "2027/1").replace(/<a class="link" href="[^"]*2026-91\.pdf">[^]*?<\/a>/, ""));
      for (const [an, ilk] of [["2027-01-01T03:17:00Z", YOK], ["2027-01-05T03:17:00Z", BOS], ["2027-01-12T03:17:00Z", () => html(SAYFA.spk.replaceAll("2026/", "2027/"))], ["2027-01-10T03:17:00Z", ILK]] as const) {
        saat(an);
        const s = await ara("spk", yeniYil(ilk)).sonuc;
        expect(kanaryaSonucuNedenli("spk", manifestler.kaynaklar.spk.kanarya, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar("spk", {})), an).toMatchObject({ neden: null, sonuc: { durum: "saglikli" } });
      }
    });

    test("yıl açıkça verilirse yedek yok", async () => {
      const yok = ara("spk", yeniYil(YOK), { yil: 2027 });
      expect((await hata(yok.sonuc))[0]).toBe("http_404");
      const bosSayfa = ara("spk", yeniYil(BOS), { yil: 2027 });
      expect(await hata(bosSayfa.sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
      expect([yok.ag.cagri, bosSayfa.ag.cagri]).toEqual([1, 1]);
    });

    test("yeni yılın sayfasında satır varsa ikinci istek yok; okunamayan satır ve başka hata yedeğe düşmez", async () => {
      const dolu = ara("spk", yeniYil(() => html(SAYFA.spk.replaceAll("2026/", "2027/"))));
      expect((await dolu.sonuc).ogeler[0]).toMatchObject({ sayi: "2027/92" });
      const kayma = ara("spk", yeniYil(() => html('<a href="/data/6b00000000000000000000b1/x.pdf">SPK Bülteni</a>')));
      expect(await hata(kayma.sonuc)).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
      const sunucu = ara("spk", yeniYil(() => bos(500)));
      expect((await hata(sunucu.sonuc))[0]).toBe("http_500");
      expect([dolu.ag.cagri, kayma.ag.cagri, sunucu.ag.cagri]).toEqual([1, 1, 1]);
    });

    test("2. sayfa: yılın sayfası yoksa önceki yılınki, yalnız boşsa toplamın ötesi", async () => {
      const yok = ara("spk", yeniYil(YOK), { sayfa: 2 });
      await yok.sonuc;
      expect(yok.ag.istekler.map((i) => i.url)).toEqual([`${YIL(2027)}?s=2`, `${YIL(2026)}?s=2`]);
      expect(await hata(ara("spk", yeniYil(BOS), { sayfa: 2 }).sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
    });

    test("ocaktan sonra eksik sayfa gizlenmez; yılsız adreste yedek yok", async () => {
      const reklam = ara("reklam", bos(404));
      expect((await hata(reklam.sonuc))[0]).toBe("http_404");
      expect(reklam.ag.cagri).toBe(1);
      saat("2027-02-01T12:00:00Z");
      const subat = ara("spk", yeniYil(YOK));
      expect((await hata(subat.sonuc))[0]).toBe("http_404");
      expect(subat.ag.cagri).toBe(1);
    });
  });
});

describe("getir", () => {
  test("yonlendirmesiz: dosyada yönlendirme yalnız o ayarla izlenmez, öbür kaynaklarda izlenir", async () => {
    const adresler = async (ek: KurumEki): Promise<[number, unknown]> => {
      const { sonuc, ag } = getir("reklam", (i) => (i.url === ADRES ? yonlendir(302, "/data/yeni/336.docx") : belge()), { adres: ADRES, sayi: "336" }, { ...AYNEN, ...ek });
      const s = await sonuc.then(() => "metin", (e: unknown) => (e as AdaptorHatasi).ayrinti);
      return [ag.cagri, s];
    };
    expect(await adresler({})).toEqual([2, "metin"]);
    expect(await adresler({ yonlendirmesiz: true })).toEqual([1, "cok_fazla_yonlendirme"]);
  });

  const ADRES = "https://ticaret.gov.tr/data/6a00000000000000000000b3/bulten.docx";
  const SPK_ADRES = "https://spk.gov.tr/data/6b00000000000000000000b1/2026-92.pdf";
  const belge = (): Response => bayt(docxYap(["Birinci satır", "İkinci satır"]));
  const AYNEN: KurumEki = { isle: (m) => m };

  test("belge metni; künye ve ham bayt yok", async () => {
    const { sonuc, ag } = getir("reklam", belge(), { adres: ADRES, sayi: "336" }, AYNEN);
    const b = await sonuc;
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", ADRES]]);
    expect(Belge.parse(b)).toEqual(b);
    expect([b.kunye, b.ham_b64, b.metin]).toEqual([null, null, "Birinci satır\nİkinci satır"]);
    expect(b.mime).toContain("wordprocessingml");
    expect(b.ham_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("kurumun süzgeci belge metnini, numarayı ve ayarı alır; yalnız onun verdiği döner", async () => {
    const isle = vi.fn((_metin: string, _b: { sayi: string | null; ayar: ListeBelgeAyari; eksik: boolean; mime: string }) => "## Bölüm\nmetin");
    const b = await getir("spk", belge(), { adres: SPK_ADRES, sayi: "2026/92" }, { isle }, IZINLI).sonuc;
    expect(isle.mock.calls).toEqual([["Birinci satır\nİkinci satır", { sayi: "2026/92", ayar: ayar("spk", IZINLI), eksik: false, mime: b.mime }]]);
    expect(b.metin).toBe("## Bölüm\nmetin");
    await getir("spk", belge(), { adres: SPK_ADRES }, { isle }, IZINLI).sonuc;
    expect(isle.mock.calls[1]![1].sayi).toBeNull();
  });

  describe("bir sayfası resim olan PDF", () => {
    const YAZI: Sayfa = { metin: [[50, 780, "Birinci sayfanin yazisi"]] };
    const pdf = (...sayfalar: Sayfa[]): Response => bayt(pdfKur(sayfalar, { Govde: { en: 1937, boy: 2600 } }));
    const EKSIK = (): Response => pdf(YAZI, { resimler: [["Govde", 40, 60, 515, 700]] });

    test("süzgeç eksiği bilir, uyarı onun verdiği metinle döner", async () => {
      const isle = vi.fn((_metin: string, _b: { eksik: boolean }) => "verilen kısım");
      expect(await getir("reklam", EKSIK(), { adres: ADRES }, { isle }).sonuc).toMatchObject({ metin: "verilen kısım", uyarilar: ["govde_resim_olabilir"], ham_b64: null });
      expect(await getir("reklam", pdf(YAZI), { adres: ADRES }, { isle }).sonuc).toMatchObject({ metin: "verilen kısım", uyarilar: [] });
      expect(isle.mock.calls.map(([metin, b]) => [metin, b.eksik])).toEqual([["Birinci sayfanin yazisi", true], ["Birinci sayfanin yazisi", false]]);
    });

    test("karma sayfa yalnız her sayfaya bakan kurumda eksik sayılır", async () => {
      const karma = (): Response => pdf({ metin: satirYaz(16), resimler: [["Govde", 40, 60, 515, 400]] }, YAZI);
      for (const [resimHerSayfada, eksik] of [[undefined, false], [false, false], [true, true]] as const) {
        const isle = vi.fn((_metin: string, _b: { eksik: boolean }) => "verilen kısım");
        expect((await getir("reklam", karma(), { adres: ADRES }, { isle, resimHerSayfada }).sonuc).uyarilar).toEqual(eksik ? ["govde_resim_olabilir"] : []);
        expect(isle.mock.calls[0]![1].eksik).toBe(eksik);
      }
    });

    test.each([
      ["resimli belgede beklenen satır yoksa belge okunamamıştır", EKSIK, new AdaptorHatasi("ayristirma_kaymasi", "karar_siniri_yok"), ["pdf_donusturulemedi", "metin_resimde_olabilir"]],
      ["resimsiz belgede biçim değişmiştir", () => pdf(YAZI), new AdaptorHatasi("ayristirma_kaymasi", "karar_siniri_yok"), ["ayristirma_kaymasi", "karar_siniri_yok"]],
      ["resimli belgede başka numara okunduysa kendi numarası resimde kalmış olabilir", EKSIK, new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi"), ["pdf_donusturulemedi", "numara_resimde_olabilir"]],
      ["resimli belgede numara hiç okunamadıysa da öyledir", EKSIK, new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi"), ["pdf_donusturulemedi", "numara_resimde_olabilir"]],
      ["resimsiz belgede numara okunamadıysa biçim değişmiştir", () => pdf(YAZI), new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi"), ["ayristirma_kaymasi", "kimlik_dogrulanamadi"]],
      ["resimsiz belge başka belgedir", () => pdf(YAZI), new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi"), ["ayristirma", "kimlik_uyusmazligi"]],
    ])("%s", async (_ad, yanit, firlatilan, beklenen) => {
      const isle = (): string => {
        throw firlatilan;
      };
      expect(await hata(getir("reklam", yanit(), { adres: ADRES }, { isle }).sonuc)).toEqual(beklenen);
    });

    test.each([
      ["taranmış PDF", pdf({ resimler: [["Govde", 40, 60, 515, 700]] }), "metin_resimde_olabilir"],
      ["boş sayfalı PDF", pdf({}), "metin_katmani_yok"],
      ["bozuk PDF", bayt(new TextEncoder().encode("%PDF-1.7 bozuk")), "bozuk"],
    ])("hiç yazısı okunamayan belgede ayrıntı resim olup olmadığını söyler: %s", async (_ad, yanit, ayrinti) => {
      expect(await hata(getir("reklam", yanit, { adres: ADRES }, AYNEN).sonuc)).toEqual(["pdf_donusturulemedi", ayrinti]);
    });
  });

  test.each<[ListeKurumu, unknown]>([
    ["reklam", "https://ticaret.gov.tr/data/a/liste.html"],
    ["reklam", "https://ticaret.gov.tr/data/../giris?dosya=x.pdf"],
    ["reklam", "https://ticaret.gov.tr/data/../x.pdf"], // çözülünce /x.pdf
    ["reklam", "https://ornek.test/data/a/x.pdf"],
    ["reklam", "http://ticaret.gov.tr/data/a/x.pdf"],
    ["reklam", "/data/a/x.pdf"],
    ["reklam", undefined],
    ["spk", "https://ws.spk.gov.tr/data/6b00000000000000000000b1/x.pdf"],
    ["rekabet", "https://rekabet.ornek.test/Karar?kararId=11111111-2222-3333-4444-555555555501"],
    ["rekabet", "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501&v=1"], // belgeye benzer, kalıba uymaz
    ["rekabet", "https://www.rekabet.gov.tr/Karar?kararId=1"],
  ])("getir_yalniz_kendi_belgesini_acar: %s %s", async (kurum, adres) => {
    const { sonuc, ag } = getir(kurum, belge(), { adres }, AYNEN);
    expect(await hata(sonuc)).toEqual(["ayristirma", "gecersiz_adres"]);
    expect(ag.cagri).toBe(0);
  });

  test("metin_yoksa_istek_yok", async () => {
    const { sonuc, ag } = getir("reklam", belge(), { adres: ADRES }, AYNEN, { metin: "yok" });
    expect(await hata(sonuc)).toEqual(["ayristirma", "metin_verilmiyor"]);
    expect(ag.cagri).toBe(0);
  });

  test.each<[ListeKurumu, ListeBelgeAyari["metin"], string]>([
    ["spk", "izinli_bolumler", SPK_ADRES],
    ["reklam", "tam", ADRES],
    ["rekabet", "tam", "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501"],
  ])("suzgecsiz_izinli_bolum_metin_vermez, süzgeçsiz tam metin de: %s, %s", async (kurum, metin, adres) => {
    const { sonuc, ag } = getir(kurum, belge(), { adres }, undefined, { metin });
    expect(await hata(sonuc)).toEqual(["ayristirma", "bolum_suzgeci_yok"]);
    expect(ag.cagri).toBe(0);
  });

  test("belge yerine sayfa gelirse metin dönmez", async () => {
    expect(await hata(getir("reklam", html("<html><body>Oturum</body></html>"), { adres: ADRES }, AYNEN).sonuc)).toEqual(["ayristirma", "belge_html"]);
  });
});

// Tur 17: dokuz kurumun getirdiği yetenekler. Kalıplar manifesttekilerdir; sayfalar ve adlar uydurmadır.
describe("ikinci dilimin ekleri", () => {
  const belge = (href: string, onceki: string, metin = "Aç"): string => `<li>${onceki} <a href="${href}">${metin}</a></li>`;
  /** HİGM'in satırı `document-baslik` kutusundadır (`satir_sayaci`); öbür dairelerde kutu etkisizdir. */
  const genelge = (sayi: string, no: number, ad = `${sayi} Nolu Genelge`): string => `<div class="document-baslik">${belge(`/Resimler/SayfaDokuman/2026010112000${no}.pdf`, "", ad)}</div>`;
  const rtukSatiri = (toplanti: string, karar: string, no: number, konu = "Örnek Kanal hakkında karar"): string =>
    belge(`/UstKurulKarar/Detay/${no}`, `Toplantı No : ${toplanti} Toplantı Tarihi : 08.10.2026 Karar No : ${karar}`, konu);
  const tbbSatiri = (esas: string, karar: string, no: number, konu: string): string => belge(`/disiplin-kararlari/${no}`, `Tarih : 8 Ekim 2026 Esas No : ${esas} Karar No : ${karar} ${konu}`, "Karar metni");
  const kimlikler = (s: AramaSonucu) => s.ogeler.map((o) => ("kimlik" in o ? o.kimlik : null));

  test("alinan_disi_satir_listeye_girmez", async () => {
    const sayfa = genelge("169", 1) + belge("/Resimler/SayfaDokuman/20260101120002.pdf", "", "77 Nolu Ek Çizelge") + genelge("5/2", 3);
    const s = await ara("cigm", html(sayfa)).sonuc;
    expect(s.ogeler.map((o) => [("kimlik" in o && o.kimlik) || null, "baslik" in o ? o.baslik : null])).toEqual([["cigm:169", "169 Nolu Genelge"], ["cigm:5-2", "5/2 Nolu Genelge"]]);
    expect([s.toplam, s.uyarilar]).toEqual([2, []]);
    // Numarası olmayan alınmayan belge de, sayfanın sonundaki de uyarı vermez; numarası sonraki satıra geçmez.
    const numarasizKomsu = satirlar("cigm", belge("/Resimler/SayfaDokuman/20260101120002.pdf", "", "77 Nolu Ek Çizelge") + belge("/Resimler/SayfaDokuman/20260101120004.pdf", "", "Nolu Genelge"));
    expect(numarasizKomsu).toEqual({ satirlar: [], uyarilar: ["ayristirma_kaymasi_olasi"] }); // alınan ama numarası okunamayan satır söylenir
  });

  test("alınan satırın bağlantısı bozuksa numarası kayıptır", () => {
    const sayfa = genelge("169", 1) + belge("https://baska.ornek.invalid/170.pdf", "", "170 Nolu Genelge");
    expect(satirlar("cigm", sayfa)).toMatchObject({ satirlar: [{ sayi: "169" }], uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("numara_uzakligi_ayardan", () => {
    const konu = "örnek ".repeat(200).trim(); // ≈ 1.200 karakter
    const sayfa = tbbSatiri("2026/11", "2026/907", 1, konu);
    expect(satirlar("tbb", sayfa, { numara_uzakligi: 1500 })).toEqual({
      satirlar: [{ sayi: "2026/907", esas: "2026/11", tarih: "2026-10-08", konu, adres: "https://www.barobirlik.org.tr/disiplin-kararlari/1", metin: "Karar metni" }],
      uyarilar: [],
    });
    expect(satirlar("tbb", sayfa, { numara_uzakligi: 120 })).toEqual({ satirlar: [], uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("esas, tarih ve konu önceki satırdan alınmaz: başlık alanı eksik satır listeye girmez, uyarı düşer", () => {
    const sayfa = tbbSatiri("2026/11", "2026/907", 1, "Örnek konu bir") + belge("/disiplin-kararlari/2", "Karar No : 2026/908 Örnek konu iki", "Karar metni");
    expect(satirlar("tbb", sayfa)).toMatchObject({ satirlar: [{ sayi: "2026/907", esas: "2026/11", tarih: "2026-10-08", konu: "Örnek konu bir" }], uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("numarasiz_belge_adresten_kimlik_alir", async () => {
    const yok = (parca: string, ad = "Örnek Usul ve Esaslar"): string => belge(`/documents/documents/${parca}.pdf`, "", ad);
    const s = await ara("yuksekogretim", html(yok("0123456789ABC"))).sonuc;
    expect(s.ogeler).toMatchObject([{ tip: "kurum_belgesi", kimlik: "yuksekogretim:b0123456789abc", sayi: null, tarih: null, baslik: "Örnek Usul ve Esaslar", tr_uri: "tr://kurul/yuksekogretim/b0123456789abc" }]);
    expect(s.uyarilar).toEqual([]);
    // Aynı kimlik iki adreste: ikisi de kalır. Aynı adres iki kez: tek satır.
    const ikili = await ara("yuksekogretim", html(yok("0123456789abc") + yok("0123456789ABC", "Başka Usul ve Esaslar") + yok("0123456789abc"))).sonuc;
    expect(kimlikler(ikili)).toEqual(["yuksekogretim:b0123456789abc", "yuksekogretim:b0123456789abc"]);
    expect(ikili.uyarilar).toEqual(["eslesme_belirsiz"]);
  });

  describe("yarıda kesilen sayfa", () => {
    // Küçültülmüş sayfa: isteğe bağlı kapanışlar (`</li>`, `</body>`, `</html>`) yazılmaz, sayfa betikle biter. HSK'nınki böyledir.
    const BAS = '<!doctype html><title>Genelgeler</title><div class=ust><ul><li><a href=/>Ana Sayfa</a></ul></div><div class=govde>';
    const satir = (sayi: string, no: number): string => `<li><a href=/Resimler/SayfaDokuman/2026010112000${no}.pdf>${sayi} Nolu Genelge</a>`;
    const LISTE = `<ul>${satir("169", 1)}${satir("170", 2)}${satir("5/2", 3)}</ul>`;
    const SON = '</div><!-- <div> --><div class=son>Örnek</div><script>document.write("<div><ul>")</script>';
    const uyarilar = async (sayfa: string): Promise<string[]> => (await ara("cigm", html(sayfa)).sonuc).uyarilar;

    test("listenin ortasında biten sayfa: okunan satırlar kalır, eksik liste söylenir", async () => {
      const tam = BAS + LISTE + SON;
      const kesik = tam.slice(0, tam.indexOf("<li><a href=/Resimler/SayfaDokuman/20260101120003"));
      const s = await ara("cigm", html(kesik)).sonuc;
      expect(kimlikler(s)).toEqual(["cigm:169", "cigm:170"]);
      expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
      // Yorumun ve betiğin içindeki kapanış sayılmaz. `</ul>`: liste kapanmış, onu saran bölüm kapanmamış; ardında başka bir liste olabilir.
      for (const son of ["<!-- </ul></div>", '<script>document.write("</ul></div>")', "</ul>"]) expect(await uyarilar(kesik + son), son).toEqual(["ayristirma_kaymasi_olasi"]);
      expect(await uyarilar(`${kesik}</ul></div><div class=son>Örn`)).toEqual([]); // liste bitmiş, sayfanın altı kesilmiş
    });

    test("`</html>` yazmayan tam sayfa yarım sayılmaz", async () => {
      expect(await uyarilar(BAS + LISTE + SON)).toEqual([]);
      expect(await uyarilar(`${BAS}<div><b>${LISTE}</div>${SON}`)).toEqual([]);
      expect(await uyarilar(`${BAS}${LISTE}${SON}<div class=alt>`)).toEqual([]); // listeden sonra açılan bölüm listeyi eksik göstermez
      expect(await uyarilar(`${BAS}<section><ul>${satir("169", 1)}</section>${SON}`)).toEqual([]); // dıştaki kapanınca içteki de kapanır
    });

    test("`</html>` yazan sayfada kapanmayan bölüm kusurlu yazımdır, yarım sayılmaz", async () => {
      for (const son of ["", "\n<!-- 0,2 sn --><script>olc()</script>\n"]) expect(await uyarilar(`<html><body><div><div>${LISTE}</div></body></html>${son}`)).toEqual([]);
    });

    test("satırın içine gömülmüş belgenin `</html>`i sayfayı bitirmez", async () => {
      // ÇSGB'nin satırlarında düzenleyiciden kalma boş belgeler durur.
      const gomulu = "<p><!DOCTYPE html><html><head></head><body></body></html></p>";
      expect(await uyarilar(`<html><body><div><ul>${satir("169", 1)}${gomulu}${satir("170", 2)}`)).toEqual(["ayristirma_kaymasi_olasi"]);
      expect(await uyarilar(`<html><body><div><ul>${satir("169", 1)}${gomulu}${satir("170", 2)}</ul></div></body></html>`)).toEqual([]);
    });
  });

  test("numarası yalnız bazı satırlarda olan kurum: numaralı numarasıyla, öbürü adresiyle", async () => {
    const s = await ara("higm", html(genelge("169", 1) + genelge("", 2, "Örnek konulu genelge"))).sonuc;
    expect(s.ogeler).toMatchObject([{ kimlik: "higm:169", sayi: "169" }, { kimlik: "higm:b20260101120002", sayi: null }]);
    expect(s.uyarilar).toEqual([]);
  });

  test("numarasız belgenin adresi kimlik vermiyorsa satır kaymadır, liste düşmez", async () => {
    const s = await ara("higm", html(genelge("169", 1) + belge("/Resimler/SayfaDokuman/ornek.pdf", "", "Örnek konulu genelge"))).sonuc;
    expect(kimlikler(s)).toEqual(["higm:169"]);
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("cok_gruplu_numara", async () => {
    const s = await ara("rtuk", html(rtukSatiri("2026/45", "5", 1) + rtukSatiri("2026/45", "6", 2)), {}, { kunye: kararKunyesi }).sonuc;
    expect(satirlar("rtuk", rtukSatiri("2026/45", "5", 1)).satirlar[0]).toMatchObject({ sayi: "2026/45-5", esas: null, tarih: "2026-10-08", konu: null });
    expect(kimlikler(s)).toEqual(["rtuk:2026-45-5", "rtuk:2026-45-6"]);
    expect(s.uyarilar).toEqual([]);
  });

  test("karar künyesi: konu satırdan, yoksa bağlantının metninden; numarasız satır listeyi düşürmez", async () => {
    const rtuk = await ara("rtuk", html(rtukSatiri("2026/45", "5", 1) + belge("/UstKurulKarar/Detay/2", "Toplantı No : okunamadı", "Örnek")), {}, { kunye: kararKunyesi }).sonuc;
    expect(rtuk.ogeler).toEqual([
      expect.objectContaining({ tip: "karar", kaynak: "rtuk", kimlik: "rtuk:2026-45-5", tur: "RTUK_KARARI", mahkeme: "RTÜK", daire: "Örnek Kanal hakkında karar", esas_no: "", karar_no: "2026/45-5", karar_tarihi: "2026-10-08", tr_uri: "tr://kurul/rtuk/2026-45-5" }),
    ]);
    expect(rtuk.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    const uzun = "örnek ".repeat(100).trim();
    const tbb = await ara("tbb", html(tbbSatiri("2026/11", "2026/907", 1, uzun)), {}, { kunye: kararKunyesi }).sonuc;
    const daire = (tbb.ogeler[0] as { daire: string }).daire;
    expect(tbb.ogeler).toMatchObject([{ esas_no: "2026/11", karar_no: "2026/907" }]);
    expect(daire.length).toBeLessThanOrEqual(400);
    expect(daire.startsWith("örnek örnek")).toBe(true);
    expect(() => kararKunyesi({ sayi: null, esas: null, tarih: null, konu: null, adres: "https://www.rtuk.gov.tr/UstKurulKarar/Detay/2", metin: "x" }, ayar("rtuk"), "rtuk")).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "satir_kimligi_yok" }));
  });

  test("kurum belgesinin başlığı: {konu}, {metin}; hiçbiri yazmıyorsa kurumun adı", async () => {
    const donem = (ad: string): string => belge("/Media/ornek.pdf", `2026 - 2027 Dönemi ${ad} *.XLS`, "");
    const s = await ara("csgb", html(donem("Örnek Kamu Toplu Sözleşme"))).sonuc;
    expect(s.ogeler).toMatchObject([{ kimlik: "csgb:2026-2027", sayi: "2026-2027", tarih: null, baslik: "2026-2027 Dönemi Örnek Kamu Toplu Sözleşme", metin_durumu: "verilmiyor" }]);
    const adsiz = await ara("higm", html(genelge("", 2, " ")), {}).sonuc;
    expect(adsiz.ogeler).toMatchObject([{ baslik: "Hukuk İşleri Genel Müdürlüğü" }]);
  });

  test("post_arama", async () => {
    const BOS = { ToplantiNo: "", KararNo: "", KararTip: "1", KararKonu: "", KararMetin: "", ToplantiBaslangic: "", ToplantiBitis: "" };
    const sayfa = html(rtukSatiri("2026/45", "5", 1));
    const form = (i: { govde: Uint8Array | null }) => Object.fromEntries(new URLSearchParams(new TextDecoder().decode(i.govde!)));
    const { sonuc, ag } = ara("rtuk", sayfa, { metin: "şiddet & çocuk", sayfa: 2 }, { kunye: kararKunyesi });
    await sonuc;
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["POST", "https://www.rtuk.gov.tr/ust-kurul-kararlari?page=2"]]);
    expect(ag.istekler[0]!.basliklar.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(form(ag.istekler[0]!)).toEqual({ ...BOS, KararMetin: "şiddet & çocuk" });

    const liste = ara("rtuk", sayfa, {}, { kunye: kararKunyesi });
    await liste.sonuc;
    expect(liste.ag.istekler.map((i) => [i.yontem, i.url, i.govde])).toEqual([["GET", "https://www.rtuk.gov.tr/ust-kurul-kararlari", null]]);

    // Kurumun kendi eşlemesi manifestinkinin yerine geçer; tarih yalnız onunla aranır.
    const ekli = ara("rtuk", sayfa, { sayi: "2026/45-5", tarih_bas: "2026-01-01" }, { kunye: kararKunyesi, aramaAlanlari: (g) => ({ ToplantiNo: "2026/45", KararNo: "5", ToplantiBaslangic: String(g["tarih_bas"]) }) });
    await ekli.sonuc;
    expect(form(ekli.ag.istekler[0]!)).toEqual({ ...BOS, ToplantiNo: "2026/45", KararNo: "5", ToplantiBaslangic: "2026-01-01" });
  });

  test("get_arama: alanlar adresin kendi parametrelerine eklenir", async () => {
    const { sonuc, ag } = ara("tbb", html(tbbSatiri("2026/11", "2026/907", 1, "Örnek")), { metin: "ihtar", sayfa: 3 }, { kunye: kararKunyesi });
    await sonuc;
    expect(ag.istekler.map((i) => [i.yontem, i.url, i.govde])).toEqual([["GET", "https://www.barobirlik.org.tr/disiplin-kararlari?yil=0&arama=ihtar&page=3", null]]);
  });

  test.each<[ListeKurumu, Record<string, unknown>]>([
    ["hsk", { metin: "örnek" }],
    ["cigm", { sayi: "169" }],
    ["csgb", { tarih_bas: "2026-01-01" }],
    ["tbb", { baslik: "örnek" }], // sitenin araması var, başlık alanı yok
    ["rtuk", { tarih_bit: "2026-01-01" }], // eşlemesi olmayan tarih süzülmemiş liste vermez
  ])("aramasiz_kaynakta_arama_reddedilir: %s %j", async (kurum, govde) => {
    const { sonuc, ag } = ara(kurum, html(""), govde);
    expect(await hata(sonuc)).toEqual(["ayristirma", "aramasiz_kaynak"]);
    expect(ag.cagri).toBe(0);
  });

  test("tek sayfalık listenin 2. sayfası istek atılmadan toplamın ötesidir", async () => {
    const { sonuc, ag } = ara("cigm", html(genelge("169", 1)), { sayfa: 2 });
    expect(await hata(sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
    expect(ag.cagri).toBe(0);
  });

  test("kanarya_alanlari_ayardan", async () => {
    const beklenen: Partial<Record<ListeKurumu, readonly string[]>> = {
      reklam: ["sayi", "tarih", "baslik", "tr_uri"],
      spk: ["sayi", "tarih", "baslik", "tr_uri"],
      rtuk: ["mahkeme", "daire", "karar_no", "karar_tarihi", "tr_uri"],
      tbb: ["mahkeme", "daire", "esas_no", "karar_no", "karar_tarihi", "tr_uri"],
      hsk: ["baslik", "tr_uri"],
      csgb: ["sayi", "baslik", "tr_uri"],
      cigm: ["sayi", "baslik", "tr_uri"],
      higm: ["baslik", "tr_uri"],
      arabuluculuk: ["sayi", "baslik", "tr_uri"],
      bilirkisilik: ["sayi", "baslik", "tr_uri"],
      yuksekogretim: ["baslik", "tr_uri"],
      tihek: ["mahkeme", "daire", "karar_no", "tr_uri"],
      kgk: ["tarih", "baslik", "tr_uri"],
      bedk: ["baslik", "tr_uri"],
      bursabelediye: ["sayi", "tarih", "baslik", "tr_uri"],
      kayseribelediye: ["baslik", "tr_uri"],
      gaziantepbelediye: ["baslik", "tr_uri"],
      denizlibelediye: ["baslik", "tr_uri"],
      sanliurfavalilik: ["baslik", "tr_uri"],
      mersinvalilik: ["tarih", "baslik", "tr_uri"],
      giresunvalilik: ["baslik", "tr_uri"],
    };
    for (const [kurum, alanlar] of Object.entries(beklenen)) expect(kanaryaBeklenenAlanlar(kurum, {}), kurum).toEqual(alanlar);
    // Tarihi olmayan liste kanaryayı kızartmaz.
    const s = await ara("higm", html(genelge("169", 1) + genelge("", 2, "Örnek konulu genelge"))).sonuc;
    expect(kanaryaSonucuNedenli("higm", 2, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar("higm", {})).neden).toBeNull();
  });

  describe("html_belge", () => {
    const ADRES = "https://www.barobirlik.org.tr/disiplin-kararlari/907";
    const DUZ: KurumEki = { isle: duzMetin };
    /** TBB'nin metni bugün verilmiyor; gövde kuralı metin açılınca işler. */
    const METINLI = { metin: "tam" } as const;
    const govde = '<article class="dk-doc" id="x"><h1>Örnek karar</h1><p>Karar metni; T.C. 10000000146.</p></article>';
    const sayfa = (icerik: string): Response => html(`<html><body><nav><article>Menü yazısı</article></nav>${icerik}<footer>Alt bilgi yazısı</footer></body></html>`);

    test("yalnız iki işaretin arası metin olur", async () => {
      const { sonuc, ag } = getir("tbb", sayfa(govde), { adres: ADRES, sayi: "2026/907" }, DUZ, METINLI);
      const b = await sonuc;
      expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", ADRES]]);
      expect(b).toMatchObject({ kunye: null, mime: "text/html", ham_b64: null, uyarilar: [] });
      expect(b.metin).toContain("Örnek karar");
      expect(b.metin).toContain("Karar metni");
      expect(b.metin).not.toMatch(/Menü|Alt bilgi|dk-doc|10000000146/);
    });

    test.each([
      ["baş işareti yok", "<article><p>Örnek</p></article>"],
      ["son işareti yok", '<article class="dk-doc"><p>Örnek</p>'],
      ["son işareti yalnız baştan önce", '</article><article class="dk-doc"><p>Örnek</p>'],
      ["gövde boş", '<article class="dk-doc">  </article>'],
    ])("%s", async (_ad, icerik) => {
      expect(await hata(getir("tbb", sayfa(icerik), { adres: ADRES }, DUZ, METINLI).sonuc)).toEqual(["ayristirma_kaymasi", "belge_govdesi_yok"]);
    });

    test("iç içe gövde bütün verilir: kapanış, baş işaretinin açtığı öğeninkidir", async () => {
      for (const ic of ["<article>Alıntı</article>", '<ARTICLE class="x">Alıntı</article >', "<article><article>Alıntı</article></article>", "Alıntı<!-- </article> -->", "Alıntı<!-- <article> -->"]) {
        const b = await getir("tbb", sayfa(`<article class="dk-doc"><p>GEREKÇE</p>${ic}<p>SONUÇ</p></article><article>Benzer kararlar</article>`), { adres: ADRES }, DUZ, METINLI).sonuc;
        expect(b.metin.split(/\s+/), ic).toEqual(["GEREKÇE", "Alıntı", "SONUÇ"]);
      }
      // Gövdeden sonraki ya da adı yalnız benzeyen öğe engel değildir.
      const b = await getir("tbb", sayfa('<article class="dk-doc"><articles>GEREKÇE</articles> SONUÇ</article><article>Benzer kararlar</article>'), { adres: ADRES }, DUZ, METINLI).sonuc;
      expect(b.metin).toMatch(/GEREKÇE\s*SONUÇ/);
      expect(b.metin).not.toContain("Benzer");
    });

    test("kapanışı kayan gövde sayfanın kalanını taşımaz", async () => {
      const kayan = (ardi: string): string => `<main><article class="dk-doc"><article>Alıntı<p>SONUÇ</p></article>${ardi}</article></main>`;
      for (const ardi of ["<nav>Menü</nav>", "<footer>Adres</footer>", "<script>$()</script><p>Adres</p>", "<FOOTER>Adres</FOOTER>", "<aside>Duyuru</aside>"])
        expect(await hata(getir("tbb", sayfa(kayan(ardi)), { adres: ADRES }, DUZ, METINLI).sonuc), ardi).toEqual(["ayristirma_kaymasi", "belge_govdesi_tasti"]);
      expect(await hata(getir("tbb", sayfa('<article class="dk-doc"><article>Alıntı</article><p>SONUÇ</p>'), { adres: ADRES }, DUZ, METINLI).sonuc)).toEqual(["ayristirma_kaymasi", "belge_govdesi_yok"]);
      // Baş işareti iki kez yazıyorsa hangisinin belge olduğu bilinmez.
      expect(await hata(getir("tbb", sayfa(govde + govde), { adres: ADRES }, DUZ, METINLI).sonuc)).toEqual(["ayristirma_kaymasi", "belge_govdesi_belirsiz"]);
    });

    test("gövdenin kapanışını aramak doğrusaldır", async () => {
      for (const parca of ["<article>", "<article ", "<!--", "</articl", "<articles>"]) {
        const t = performance.now();
        expect(await hata(getir("tbb", html(`<article class="dk-doc">${parca.repeat(100_000)}`), { adres: ADRES }, DUZ, METINLI).sonuc), parca).toEqual(["ayristirma_kaymasi", "belge_govdesi_yok"]);
        expect(performance.now() - t, parca).toBeLessThan(2_000);
      }
    });
  });

  test("duzMetin: ortak maskenin tanımadığı telefon ve kimlik no yazımları da maskelenir", () => {
    const TELEFON = ["532 123 45 67", "90 532 123 45 67", "905321234567", "0532/123 45 67", "0532 / 123 45 67", "(312) 291 44 44", "(0312) 291 44 44", "0 (312) 291 44 44", "0532 123 45\n67", "0532\u00a0123\u00a045\u00a067", "0532–123–45–67", "0532  123  45  67"];
    for (const t of TELEFON) expect(duzMetin(`Tel.${t}, faks`), t).toBe("Tel.[TELEFON], faks");
    // Sağlaması tutmayan numara ancak yanında kimlik numarası olduğu yazıyorsa.
    for (const [g, m] of [["T.C. Kimlik No: 100 000 001 46", "T.C. Kimlik No: [TCKN]"], ["TCKN 1 0 0 0 0 0 0 0 1 4 6", "TCKN [TCKN]"], ["T.C. KİMLİK NUMARASI: 12345678901.", "T.C. KİMLİK NUMARASI: [TCKN]."]] as const) expect(duzMetin(g)).toBe(m);
  });

  test("duzMetin: esas ve karar numarası, tutar, tarih, vergi numarası ve tablo satırı maskelenmez", () => {
    const KALAN = [
      "E. 2016/57111, K. 2017/53212",
      "2024/0532 E., 2025/1234567 K.",
      "0532/2024 sayılı",
      "5.321.234.567 TL",
      "532.123.456,78 TL",
      "05.12.2024 ve 15/05/2025",
      "vergi no 5321234567",
      "Vergi kimlik no: 1234567890 1 Ocak",
      "312 291 44 44",
      "12345678901 sayılı yazı",
      "TR 100 000 001 46",
      "6098 sayılı Kanun m. 50 100 20 30",
      "(212) 34567 sayılı karar",
    ];
    for (const g of KALAN) expect(duzMetin(g)).toBe(g);
  });

  test("duzMetin: metin bölünmez, kişisel numara maskelenir", () => {
    expect(duzMetin("MADDE 1 – Örnek.\n\nBaşvuru: 10000000146")).toMatch(/^MADDE 1 – Örnek\.\n\nBaşvuru: (?!10000000146)/);
  });

  // İnceleme turu 1. Eklenen satırlar uydurmadır; kalıplar manifestinkilerdir.
  describe("yazımı değişen satır sessizce düşmez", () => {
    const tarife = (ad: string): string => belge(`/Resimler/SayfaDokuman/${ad.length}.pdf`, "", ad);
    const ilke = (ad: string): string => belge(`/Eklentiler/20270108120${ad.length % 10}ornek-ilke-karari.pdf`, "", ad);
    const usul = (ad: string): string => belge("/documents/documents/fedcba9876543.pdf", "", ad);
    const KAYMA = "ayristirma_kaymasi_olasi";
    // Son sütun: satırın kimliği (listeye girer, uyarı yok) ya da `KAYMA` (girmez, uyarı düşer) ya da `null` (kurumun belgesi değildir: girmez, uyarı da yok).
    test.each<[ListeKurumu, string, string, string | null]>([
      ["arabuluculuk", "2027 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ", tarife("2027 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ"), "arabuluculuk:2027"],
      ["arabuluculuk", "sonda (PDF)", tarife("2027 Yılı Arabuluculuk Asgari Ücret Tarifesi (PDF)"), KAYMA],
      ["arabuluculuk", "başka belge", tarife("Örnek Başvuru Formu"), null],
      ["cigm", "No'lu", genelge("", 9, "999 No'lu Genelge"), "cigm:999"],
      ["cigm", "No’lu", genelge("", 9, "999 No’lu Genelge"), "cigm:999"],
      ["cigm", "No.lu", genelge("", 9, "999 No.lu Genelge"), "cigm:999"],
      ["cigm", "Sayılı", genelge("", 9, "999 Sayılı Genelge"), "cigm:999"],
      ["cigm", "SAYILI", genelge("", 9, "999 SAYILI GENELGE"), "cigm:999"],
      ["cigm", "Numaralı", genelge("", 9, "999 Numaralı Genelge"), "cigm:999"],
      ["cigm", "başka sıra", genelge("", 9, "Genelge No: 999"), KAYMA],
      ["cigm", "başka belge", genelge("", 9, "999 Nolu Ek Çizelge"), null],
      ["hsk", "BÜYÜK HARF", ilke("ÖRNEK KONULU İLKE KARARI"), "hsk:b202701081204ornek-ilke-karari"],
      ["hsk", "küçük harf", ilke("Örnek konulu ilke kararı"), "hsk:b202701081204ornek-ilke-karari"],
      ["hsk", "çoğul", ilke("Örnek Konulu İlke Kararları"), KAYMA],
      ["hsk", "sonda (2027)", ilke("Örnek Konulu İlke Kararı (2027)"), KAYMA],
      ["hsk", "başka belge", ilke("Örnek Faaliyet Raporu"), null],
      ["yuksekogretim", "YÖNETMELİĞİ", usul("ÖRNEK YÖNETMELİĞİ"), "yuksekogretim:bfedcba9876543"],
      ["yuksekogretim", "sonda (Güncel)", usul("Örnek Usul ve Esaslar (Güncel)"), KAYMA],
      ["yuksekogretim", "başka belge", usul("Örnek Kılavuz"), null],
      ["csgb", "DÖNEMİ", belge("/Media/2.pdf", "2028 - 2029 DÖNEMİ ÖRNEK TOPLU SÖZLEŞME *.XLS", ""), "csgb:2028-2029"],
      ["csgb", "boşluksuz dönem", belge("/Media/2.pdf", "2028-2029 Dönemi Örnek Toplu Sözleşme *.XLS", ""), "csgb:2028-2029"],
      ["csgb", "uzun çizgili dönem", belge("/Media/2.pdf", "2028 – 2029 Dönemi Örnek Toplu Sözleşme *.XLS", ""), "csgb:2028-2029"],
      ["csgb", "bağlantı metni boş: önündeki metin", belge("/Media/2.pdf", "2028 - 2029 Dönemi Örnek Toplu Sözleşme *.PDF", ""), KAYMA],
      ["csgb", "sözleşme uzakta anılıyor", belge("/Media/2.pdf", `Toplu Sözleşme ${"x".repeat(120)}`, ""), null],
      ["higm", "Nolu", genelge("", 9, "Örnek Konulu 109 Nolu Bakanlık Genelgesi"), "higm:109"],
      ["higm", "No'lu", genelge("", 9, "109 No'lu Genelge"), "higm:109"],
      ["higm", "No’lu, genelge sözü yok", genelge("", 9, "109 No’lu"), "higm:109"],
      ["higm", "Sayılı", genelge("", 9, "109 Sayılı Genelge"), "higm:109"],
      ["higm", "kanun numarası genelge numarası değildir", genelge("", 9, "9999 Sayılı Örnek Kanununa Dair Genelge"), "higm:b20260101120009"],
      ["bilirkisilik", "arada sözcük", genelge("", 9, "Örnek Usul ve Esaslara Dair 999 Nolu Bakanlık Genelgesi"), "bilirkisilik:999"],
      ["bilirkisilik", "numarasız", genelge("", 9, "Örnek Genelge"), KAYMA],
      ["bilirkisilik", "sayfa başlığı Genelgeler, belge duyuru", genelge("", 9, "2027/1 Nolu Duyuru"), null],
    ])("%s, %s", async (kurum, _ad, satir, beklenen) => {
      const s = satirlar(kurum, `<h1>Genelgeler</h1>${satir}`);
      expect(s.uyarilar).toEqual(beklenen === KAYMA ? [KAYMA] : []);
      const girer = beklenen !== null && beklenen !== KAYMA;
      expect(s.satirlar).toHaveLength(girer ? 1 : 0);
      if (girer) expect(kimlikler(await ara(kurum, html(`<h1>Genelgeler</h1>${satir}`)).sonuc)).toEqual([beklenen]);
    });

    // [başlık, belgenin kendi numarası]. Kendi numarasını yazmayan başlıktan numara uydurulmaz: higm'de kimlik adresten gelir, öbürlerinde satır okunamamış sayılır.
    describe.each(["cigm", "higm", "bilirkisilik"] as const)("%s: anılan genelgenin ya da kanunun numarası belgenin numarası olmaz", (kurum) => {
      test.each<[string, string | null]>([
        ["99 Nolu Genelgede Değişiklik Yapılmasına Dair 170 Nolu Genelge", "170"],
        ["99 Nolu Genelgenin Yürürlükten Kaldırılmasına Dair 170 Nolu Genelge", "170"],
        ["99 NOLU GENELGEDE DEĞİŞİKLİK YAPILMASINA DAİR 170 NOLU GENELGE", "170"],
        ["99 Nolu Bakanlık Genelgesinde Değişiklik Yapılmasına Dair 170 Nolu Bakanlık Genelgesi", "170"],
        ["6284 Sayılı Kanun'un Uygulanmasına Dair 170 Sayılı Genelge", "170"],
        ["170 Nolu Genelge - 99 Nolu Genelge’nin Yürürlükten Kaldırılması", "170"],
        ["170 Nolu Genelge - 6284 Sayılı Kanun Uygulaması", "170"],
        ["99 Nolu Genelgede Değişiklik Yapılmasına Dair Genelge", null],
        ["99 Nolu Genelgenin Yürürlükten Kaldırılmasına Dair Genelge", null],
        ["99 Nolu Genelge'nin Yürürlükten Kaldırılmasına Dair Genelge", null],
        ["99 Nolu Genelge Değişikliği Hakkında Genelge", null],
        ["99 Nolu Bakanlık Genelgesinin Yürürlükten Kaldırılmasına Dair Genelge", null],
        ["6284 Sayılı Kanun Genelgesi", null],
        ["6284 Nolu Kanun Genelgesi", null],
        ["6284 SAYILI KANUN GENELGESİ", null],
        ["6284 Sayılı Kanuna İlişkin Genelge", null],
        ["5 Sayılı Tebliğ Genelgesi", null],
        ["2026/5 Sayılı Cumhurbaşkanlığı Genelgesi", null],
      ])("%s: %s", async (baslik, sayi) => {
        const s = await ara(kurum, html(genelge("5/2", 1) + genelge("", 9, baslik) + genelge("171", 3))).sonuc;
        const kimlik = sayi !== null ? [`${kurum}:${sayi}`] : kurum === "higm" ? ["higm:b20260101120009"] : [];
        expect(kimlikler(s)).toEqual([`${kurum}:5-2`, ...kimlik, `${kurum}:171`]);
        expect(s.uyarilar).toEqual(kimlik.length === 0 ? [KAYMA] : []);
      });

      test("iki ayrı numara yazan başlık: hangisinin belgenin olduğu bilinmez", async () => {
        const s = await ara(kurum, html(genelge("5/2", 1) + genelge("", 9, "99 Nolu Genelge - 170 Nolu Genelge") + genelge("99", 3) + genelge("170", 4))).sonuc;
        expect(kimlikler(s)).toEqual([`${kurum}:5-2`, ...(kurum === "higm" ? ["higm:b20260101120009"] : []), `${kurum}:99`, `${kurum}:170`]);
        expect(s.uyarilar).toEqual([KAYMA]);
      });
    });

    // Bağlantının metni belgenin adı değilse ad önündeki yazıdadır.
    const DISARIDA = (href: string, ad: string): string[] => [
      `<li>${ad} <a href="${href}">İndir</a></li>`,
      `<li>${ad} için <a href="${href}">tıklayınız</a></li>`,
      `<table><tr><td>${ad}</td><td><a href="${href}">PDF</a></td></tr></table>`,
      `<p>${ad}: <a href="${href}">İndirmek için tıklayınız.</a></p>`,
      `<p>${ad} <a href="${href}"><img src="/pdf.png"></a></p>`,
    ];
    test.each<[ListeKurumu, string, string]>([
      ["cigm", "/Resimler/SayfaDokuman/20260101120009.pdf", "170 Nolu Genelge"],
      ["bilirkisilik", "/Resimler/SayfaDokuman/20260101120009.pdf", "Örnek Usul ve Esaslara Dair 170 Nolu Bakanlık Genelgesi"],
      ["hsk", "/Eklentiler/202701081204ornek.pdf", "Örnek Konulu İlke Kararı"],
      ["arabuluculuk", "/Resimler/SayfaDokuman/9.pdf", "2027 Yılı Arabuluculuk Asgari Ücret Tarifesi"],
      ["yuksekogretim", "/documents/documents/fedcba9876543.pdf", "Örnek Yönetmeliği"],
    ])("%s: adı bağlantının dışında yazan belge listeye girer ya da uyarı verir", (kurum, href, ad) => {
      for (const satir of DISARIDA(href, ad)) {
        const s = satirlar(kurum, satir);
        expect([s.satirlar.length, s.uyarilar], satir).toEqual(s.satirlar.length === 1 ? [1, []] : [0, [KAYMA]]);
      }
      // Boş söz, belgeye benzemeyen yazının ardında uyarı vermez; kendi adını yazan belge de önündeki yazıya bakılarak uyarı vermez.
      expect(satirlar(kurum, `<p>Örnek Çizelge <a href="${href}">İndir</a></p>`), kurum).toEqual({ satirlar: [], uyarilar: [] });
      expect(satirlar(kurum, `<h4>${ad} ve ekleri</h4><p><a href="${href}">Örnek Çizelge</a></p>`).satirlar, kurum).toEqual([]);
      expect(satirlar(kurum, `<h4>Usul, Esas, İlke Kararı, Tarife, Genelge</h4><p><a href="${href}">Örnek Çizelge</a></p>`), kurum).toEqual({ satirlar: [], uyarilar: [] });
    });

    test.each(["cigm", "bilirkisilik"] as const)("%s: bağlantısı bozuk satırın numarası sessizce kaybolmaz", (kurum) => {
      const ad = (no: number): string => (kurum === "cigm" ? `${no} Nolu Genelge - Örnek Konu` : `Örnek Usul ve Esaslara Dair ${no} Nolu Bakanlık Genelgesi`);
      const s = satirlar(kurum, genelge("", 1, ad(170)).replace(/href="[^"]*"/, 'href="#"') + genelge("", 2, ad(171)));
      expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["171"], [KAYMA]]);
      const sonda = satirlar(kurum, genelge("", 2, ad(171)) + genelge("", 1, ad(170)).replace(/href="[^"]*"/, 'href="#"') + "<footer>Örnek adres</footer>");
      expect([sonda.satirlar.map((x) => x.sayi), sonda.uyarilar]).toEqual([["171"], [KAYMA]]);
    });

    test("arabuluculuk: değiştirilen tarifenin yılı belgenin yılı olmaz", () => {
      const s = satirlar("arabuluculuk", tarife("2026 Yılı Arabuluculuk Asgari Ücret Tarifesinde Değişiklik Yapan 2027 Yılı Arabuluculuk Asgari Ücret Tarifesi"));
      expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["2027"], []]);
    });

    test("belge olmayan bağlantının metni benzeri kalıbına uysa da uyarı vermez", () => {
      const menu = `<nav><a href="/genelgeler">Genelgeler</a><a href="/Resimler/a.jpg">Genelge</a></nav><a href="https://baska.ornek.invalid/a.pdf">Genelge Arşivi</a>`;
      expect(satirlar("cigm", menu + genelge("169", 1))).toMatchObject({ satirlar: [{ sayi: "169" }], uyarilar: [] });
    });

    test("uyarı kanaryayı kızartır; satırı zaten okunan belgenin ikinci bağlantısı uyarı vermez", async () => {
      const s = await ara("cigm", html(genelge("169", 1) + genelge("", 9, "Genelge No: 999"))).sonuc;
      expect([kimlikler(s), s.toplam]).toEqual([["cigm:169"], 1]);
      expect(kanaryaSonucuNedenli("cigm", 1, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar("cigm", {})).neden).not.toBeNull();
      for (const sayfa of [genelge("169", 1) + genelge("", 1, "Genelgeyi indir"), genelge("", 1, "Genelgeyi indir") + genelge("169", 1)]) expect(satirlar("cigm", sayfa)).toMatchObject({ satirlar: [{ sayi: "169" }], uyarilar: [] });
    });

    test("benzeri yazılmamış ayarda alınmayan belge uyarı vermez", () => {
      expect(satirlar("cigm", genelge("", 9, "Genelge No: 999"), { benzeri: undefined })).toEqual({ satirlar: [], uyarilar: [] });
    });

    test("alinan ve benzeri uzun bağlantı metninde de doğrusal sürer", () => {
      const olc = (n: number, ek: Partial<ListeBelgeAyari>): number => {
        const bas = performance.now();
        satirlar("csgb", `<a href="/Media/x.pdf">${"2026 - 2027 Dönemi Toplu Sözleşme ".repeat(n / 34)}</a>`, ek);
        return performance.now() - bas;
      };
      for (const ek of [{}, { alinan: "^yok$", benzeri: "Dönemi .*Toplu Sözleşme \\*" }]) {
        olc(10_000, ek);
        expect(olc(200_000, ek)).toBeLessThan(1_000); // pencere yokken 4 saniyeyi aşar
      }
    }, 60_000);
  });

  describe("satırın kendi başlık alanı, konudaki anmaya yenilmez", () => {
    const kendi = { sayi: "2026/907", esas: "2026/11", tarih: "2026-10-08" };
    test.each([
      ["esas", "Örnek itiraz (Esas No : 2019/5 dosyası)"],
      ["karar", "Örnek itiraz (Karar No : 2020/1 ile aynı)"],
      ["tarih", "Örnek itiraz (Tarih : 3 Ocak 2019)"],
      ["üçü birden", "Örnek itiraz (Esas No : 2019/5, Karar No : 2020/1, Tarih : 3 Ocak 2019)"],
      ["esas ve karar yan yana", "Örnek itiraz (Esas No : 2019/5 Karar No : 2020/1)"],
    ])("tbb: %s", (_ad, konu) => {
      expect(satirlar("tbb", tbbSatiri("2026/11", "2026/907", 1, konu))).toMatchObject({ satirlar: [{ ...kendi, konu }], uyarilar: [] });
      // Önceki satırın bağlantısı bozuksa onun konusundaki anma da bu satıra geçmez.
      const bozuk = tbbSatiri("2026/10", "2026/906", 2, konu).replace('href="/disiplin-kararlari/2"', 'href="#"');
      expect(satirlar("tbb", bozuk + tbbSatiri("2026/11", "2026/907", 1, "Örnek konu"))).toMatchObject({ satirlar: [{ ...kendi, konu: "Örnek konu" }], uyarilar: ["ayristirma_kaymasi_olasi"] });
    });

    test("tbb: konu başlık alanının tamamını anarsa da satırın kendi başlığı okunur, uyarı düşer", () => {
      const konu = "Örnek (Tarih : 3 Ocak 2019 Esas No : 2019/5 Karar No : 2019/6) konu";
      const beklenen = { satirlar: [{ ...kendi, konu }], uyarilar: ["ayristirma_kaymasi_olasi"] };
      const satir = tbbSatiri("2026/11", "2026/907", 1, konu);
      expect(satirlar("tbb", satir)).toMatchObject(beklenen);
      expect(satirlar("tbb", `<table>${satir.replace("<li>", "<TR class=x><td>").replace("</li>", "</td></TR>")}</table>`)).toMatchObject(beklenen);
      // Önceki satırın bağlantısı bozuk ya da hiç yok: onun numarası bu belgeye geçmez.
      const onceki = tbbSatiri("2026/10", "2026/906", 2, "Örnek konu");
      for (const bozuk of [onceki.replace('href="/disiplin-kararlari/2"', 'href="#"'), onceki.replace(/<a.*<\/a>/, "")]) {
        expect(satirlar("tbb", bozuk + satir)).toMatchObject(beklenen);
        expect(satirlar("tbb", bozuk + tbbSatiri("2026/11", "2026/907", 1, "Örnek konu"))).toMatchObject({ satirlar: [{ ...kendi, konu: "Örnek konu" }], uyarilar: ["ayristirma_kaymasi_olasi"] });
      }
    });

    test("rtuk: konusu başka kararın başlık alanını anan satırda numara uydurulmaz", async () => {
      const s = await ara("rtuk", html(rtukSatiri("2026/45", "5", 1) + rtukSatiri("2026/45", "6", 2, "Toplantı No : 2026/44 Toplantı Tarihi : 01.10.2026 Karar No : 3 kararının düzeltilmesi")), {}, { kunye: kararKunyesi }).sonuc;
      expect(kimlikler(s)).toEqual(["rtuk:2026-45-5"]);
      expect(s.uyarilar).toContain("ayristirma_kaymasi_olasi");
    });

    test("tbb: başlık alanı eksik satır, konudaki anmayla tamamlanmaz", () => {
      const eksik = belge("/disiplin-kararlari/1", "Tarih : 8 Ekim 2026 Karar No : 2026/907 Örnek (Esas No : 2019/5 dosyası)", "Karar metni");
      expect(satirlar("tbb", eksik)).toEqual({ satirlar: [], uyarilar: ["ayristirma_kaymasi_olasi"] });
    });

    test("rtuk: üç haneden uzun karar numarası kırpılmaz", () => {
      expect(satirlar("rtuk", rtukSatiri("2026/45", "1234", 1))).toEqual({ satirlar: [], uyarilar: ["ayristirma_kaymasi_olasi"] });
    });

    test("cigm: bağlantının metninde anılan başka genelge numara olmaz", () => {
      const s = satirlar("cigm", genelge("", 1, "170 Nolu Genelge (99 Nolu Genelgenin yerine)") + genelge("171", 2));
      expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["170", "171"], []]);
      const bozuk = satirlar("cigm", belge("https://baska.ornek.invalid/1.pdf", "", "170 Nolu Genelge (99 Nolu Genelgenin yerine)") + genelge("171", 2));
      expect([bozuk.satirlar.map((x) => x.sayi), bozuk.uyarilar]).toEqual([["171"], ["ayristirma_kaymasi_olasi"]]);
    });
  });

  // İlk dilimin yanıtları sabittir (plan, Global Constraints): yeni okuma kuralı onlara uygulanmaz.
  test("Tur 13'ün kurumlarında tablo satırının ilk değil, bağlantıya en yakın numarası okunur", () => {
    const reklam = '<ul><li>370 Sayılı Reklam Kurulu Basın Bülteni, 371 Sayılı Reklam Kurulu Basın Bülteni <a href="/data/a/x.pdf">Aç</a></li></ul>';
    const rekabet = '<table><tr><td>Karar Sayısı : 26-32/901-1 Karar Sayısı : 26-32/902-2 <a href="/Karar?kararId=11111111-2222-3333-4444-555555555599">Örnek</a></td></tr></table>';
    for (const [kurum, sayfa, sayi] of [["reklam", reklam, "371"], ["rekabet", rekabet, "26-32/902-2"]] as const) {
      const s = satirlar(kurum, sayfa);
      expect([s.satirlar.map((x) => x.sayi), s.uyarilar], kurum).toEqual([[sayi], ["ayristirma_kaymasi_olasi"]]);
    }
  });

  test("Tur 13'ün kurumlarında bağlantının metnindeki son numara okunur", () => {
    const s = satirlar("spk", degis(SAYFA.spk, "Bülten No : 2026/92", "Bülten No : 2026/92 Bülten No : 2026/80"));
    expect([s.satirlar.map((x) => x.sayi), s.uyarilar]).toEqual([["2026/80", "2026/91"], ["ayristirma_kaymasi_olasi"]]);
  });

  test("Rekabet'in numarasız, bülten demeyen satırı bugünkü gibi uyarısız atlanır; öbür karar kurumlarında satır kaybıdır", () => {
    const numarasiz = belge("/Karar?kararId=11111111-2222-3333-4444-555555555599", "", "Örnek karar");
    expect(satirlar("rekabet", degis(SAYFA.rekabet, "</body>", `${numarasiz}</body>`)).uyarilar).toEqual(satirlar("rekabet").uyarilar);
    expect(satirlar("tbb", belge("/disiplin-kararlari/9", "", "Örnek karar")).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  describe("yönlendirilen arama süzülmemiş liste vermez", () => {
    const LISTE = html(rtukSatiri("2026/45", "5", 1) + tbbSatiri("2026/11", "2026/907", 1, "Örnek"));

    test.each([301, 302, 303, 307, 308])("post: %i izlenmez", async (kod) => {
      const { sonuc, ag } = ara("rtuk", [yonlendir(kod, "/ust-kurul-kararlari"), LISTE], { metin: "zzz" }, { kunye: kararKunyesi });
      expect(await hata(sonuc)).toEqual(["ayristirma", "cok_fazla_yonlendirme"]);
      expect(ag.cagri).toBe(1);
    });

    test.each([
      ["alan düştü", { metin: "zzz" }, "/disiplin-kararlari?yil=0"],
      ["alan boşaldı", { metin: "zzz" }, "/disiplin-kararlari?yil=0&arama="],
      ["alan değişti", { metin: "zzz" }, "/disiplin-kararlari?yil=0&arama=baska"],
      ["aramada sayfa düştü", { metin: "zzz", sayfa: 3 }, "/disiplin-kararlari?yil=0&arama=zzz"],
      ["aramada yil=0 düştü", { metin: "zzz" }, "/disiplin-kararlari?arama=zzz"],
      ["listede sayfa düştü", { sayfa: 3 }, "/disiplin-kararlari?yil=0"],
      ["listede sayfa değişti", { sayfa: 3 }, "/disiplin-kararlari?yil=0&page=1"],
      ["listede yil=0 düştü", {}, "/disiplin-kararlari"],
    ])("get, %s: hata", async (_ad, govde, konum) => {
      expect(await hata(ara("tbb", [yonlendir(302, konum), LISTE], govde, { kunye: kararKunyesi }).sonuc)).toEqual(["ayristirma", "arama_yonlendirildi"]);
    });

    test("get: istenen adresin bütün parametrelerini taşıyan yönlendirme izlenir", async () => {
      const s = await ara("tbb", [yonlendir(302, "/disiplin-kararlari?arama=ihtar%20cezas%C4%B1&yil=0&dil=tr"), LISTE], { metin: "ihtar cezası" }, { kunye: kararKunyesi }).sonuc;
      expect(kimlikler(s)).toEqual(["tbb:2026-907"]);
      expect(kimlikler(await ara("tbb", [yonlendir(302, "/disiplin-kararlari/?yil=0"), LISTE], {}, { kunye: kararKunyesi }).sonuc)).toEqual(["tbb:2026-907"]);
      // Adresinde parametre olmayan liste.
      expect(kimlikler(await ara("cigm", [yonlendir(302, "/Home/SayfaDetay/genelgeler"), html(genelge("169", 1))]).sonuc)).toEqual(["cigm:169"]);
    });

    test("yönlendirme yokken kodlanamayan arama metni yönlendirme sayılmaz", async () => {
      expect(kimlikler(await ara("tbb", LISTE, { metin: "a\ud800" }, { kunye: kararKunyesi }).sonuc)).toEqual(["tbb:2026-907"]);
    });

    test.each<[IlkDilim, Record<string, unknown>, string]>([
      ["rekabet", { metin: "zzz" }, "/tr/Kararlar"],
      ["rekabet", { sayi: "26-32/939-397" }, "/tr/Kararlar"],
      ["spk", { yil: 2025, sayfa: 2 }, "/spk-bultenleri/2025-yili-spk-bultenleri"],
    ])("%s %j: Tur 13'ün kurumunda da hata", async (kurum, govde, konum) => {
      expect(await hata(ara(kurum, [yonlendir(302, konum), html(SAYFA[kurum])], govde).sonuc)).toEqual(["ayristirma", "arama_yonlendirildi"]);
    });

    test("Rekabet: aramayı taşıyan yönlendirme izlenir", async () => {
      const { sonuc, ag } = ara("rekabet", (i) => (new URL(i.url).pathname === "/tr/Kararlar" ? yonlendir(302, `/tr/Kararlar/${new URL(i.url).search}`) : html(SAYFA.rekabet)), { metin: "ihtar cezası" });
      expect((await sonuc).ogeler).toHaveLength(2);
      expect(ag.cagri).toBe(2);
    });
  });

  test("kurumun eşlemesinin taşımadığı alan reddedilir", async () => {
    const bosEsleme: KurumEki = { kunye: kararKunyesi, aramaAlanlari: () => ({}) };
    const tarihli: KurumEki = { kunye: kararKunyesi, aramaAlanlari: (g): Record<string, string> => (typeof g["tarih_bas"] === "string" ? { bas: g["tarih_bas"] } : {}) };
    for (const [ek, govde] of [[bosEsleme, { baslik: "x" }], [bosEsleme, { tarih_bas: "2026-01-01" }], [tarihli, { baslik: "x", tarih_bas: "2026-01-01" }], [tarihli, { metin: "x", tarih_bit: "2026-01-01" }]] as const) {
      const { sonuc, ag } = ara("tbb", html(""), govde, ek);
      expect(await hata(sonuc), JSON.stringify(govde)).toEqual(["ayristirma", "aramasiz_kaynak"]);
      expect(ag.cagri).toBe(0);
    }
    const { sonuc, ag } = ara("tbb", html(tbbSatiri("2026/11", "2026/907", 1, "Örnek")), { metin: "x", tarih_bas: "2026-01-01" }, tarihli);
    await sonuc;
    expect(ag.istekler[0]!.url).toBe("https://www.barobirlik.org.tr/disiplin-kararlari?yil=0&arama=x&bas=2026-01-01");
  });

  // Yılı yalnız adresinde `{yil}` olan liste seçer; öbürlerinde bütün yıllar o yılınmış gibi dönerdi.
  describe("yılı seçemeyen listede yıl reddedilir", () => {
    test.each<[ListeKurumu, Record<string, unknown>]>([
      ["tbb", { yil: 2019 }],
      ["tbb", { yil: 2019, sayfa: 2 }],
      ["tbb", { yil: 2019, metin: "x" }],
      ["rtuk", { yil: 2019 }],
      ["cigm", { yil: 2019 }],
    ])("%s %j", async (kurum, govde) => {
      const { sonuc, ag } = ara(kurum, html(""), govde, { kunye: kararKunyesi });
      expect(await hata(sonuc)).toEqual(["ayristirma", "aramasiz_kaynak"]);
      expect(ag.cagri).toBe(0);
    });

    test("adresinde {yil} olan listede o yılın sayfası açılır", async () => {
      const { sonuc, ag } = ara("cigm", html(genelge("169", 1)), { yil: 2019 }, undefined, { adres: "https://cigm.adalet.gov.tr/{yil}/genelgeler" });
      expect((await sonuc).ogeler).toHaveLength(1);
      expect(ag.istekler.map((i) => i.url)).toEqual(["https://cigm.adalet.gov.tr/2019/genelgeler"]);
    });

    // SPK'nın adresi yıllıdır; öbür ikisinde yıl uyarlayıcıya hiç varmaz.
    test("Reklam ve Rekabet'in gövde şemasında yıl yoktur", () => {
      expect([govdeGecerliMi("reklam", "ara", { yil: 2019 }), govdeGecerliMi("rekabet", "ara", { yil: 2019 })]).toEqual([false, false]);
    });
  });

  // Kayıtlı uyarlayıcı (`adaptorler/<kurum>.ts`) kanaryadan geçer: künyesi, süzgeci ve gövde şeması bağlıdır.
  const HSK = (no: number): string => belge(`/Eklentiler/20261008120${no}ornek-ilke-karari.pdf`, "", "Örnek Konulu İlke Kararı");
  test.each<[ListeKurumu, string]>([
    ["rtuk", rtukSatiri("2026/45", "5", 1)],
    ["tbb", tbbSatiri("2026/11", "2026/907", 1, "Örnek konu")],
    ["hsk", `<div class=icicerik>${HSK(1)}${HSK(2)}<div class=temizle></div></div>`],
    ["csgb", belge("/Media/ornek.pdf", "2026 - 2027 Dönemi Örnek Kamu Toplu Sözleşme *.XLS", "")],
    ["cigm", genelge("169", 1)],
    ["higm", genelge("169", 1)],
    ["arabuluculuk", belge("/Resimler/SayfaDokuman/1.pdf", "", "2026 Yılı Arabuluculuk Asgari Ücret Tarifesi")],
    ["bilirkisilik", genelge("5/2", 1)],
    ["yuksekogretim", belge("/documents/documents/0123456789abc.pdf", "", "Örnek Usul ve Esaslar")],
    ["bursabelediye", `<li data-hizmet-oge>${belge("/yonetmelikler/dosya/A002.Y.001", "", "Örnek Yönetmelik A002.Y.001 · 11.03.2010")}</li>`],
    ["kayseribelediye", `<tr><td>Örnek Yönetmelik<div class="table-column column-action">${belge("uploads/yonetmelikler/ornek.pdf", "", "Dosyayı İndir")}</div></td></tr>`],
    ["gaziantepbelediye", `<li>PDF <span class="min-w-0 leading-snug">Örnek Yönetmelik</span> ${belge("https://dosya.gaziantep.bel.tr/uploads/ornek.pdf", "", "Görüntüle")}</li>`],
    ["denizlibelediye", '<li><a target="_blank" rel="noopener noreferrer nofollow" href="http://www.denizli.bel.tr/userfiles/file/ornek.pdf?v11">Örnek Müdürlüğü</a></li>'],
    ["sanliurfavalilik", belge("//www.sanliurfa.gov.tr/ornek-genel-emir-2026-5", '<div class="announce-date">08 Eki</div>', "Örnek Genel Emir (2026-5)")],
    ["mersinvalilik", `<tr>${belge("/kurumlar/ornek/1.pdf", "2026/2 15.05.2026", "Örnek Yasak")}</tr>`],
    ["giresunvalilik", belge("/kurumlar/ornek/1.pdf", "", '<div class="title">Genel Emir (Örnek) - 2026/04</div>')],
  ])("%s: kaynak açılınca kanarya künye verir", async (kurum, sayfa) => {
    const acik = { kaynaklar: { [kurum]: { ...manifestler.kaynaklar[kurum], durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } } } };
    const ag = sahteAg(html(sayfa));
    const { sonuc } = await kaynakCagirAyrintili({ UA_ILETISIM: "ornek@ornek.test" } as unknown as Env, kurum, "kanarya", {}, { fetchFn: ag.fetchFn, manifestler: acik as unknown as CagirManifestleri, gunluk: () => {} });
    const s = AramaSonucu.parse(sonuc.tamam ? sonuc.veri : null);
    expect(s.uyarilar).toEqual([]);
    expect(kanaryaSonucuNedenli(kurum, 1, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar(kurum, {})).neden).toBeNull();
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", ayar(kurum).adres]]);
  });
});

describe("belge ana makinesi, dosya adından kimlik, satır sayacı (Tur 18)", () => {
  const sayac = (bas: string, ek: Partial<SatirSayaci> = {}): SatirSayaci => ({ bas, son: null, iceren: null, icermeyen: null, ...ek });
  /** Kalıp bilerek gevşektir: ana makineyi kalıp değil `belge_ana_makineleri` seçer. */
  const BELEDIYE: Partial<ListeBelgeAyari> = {
    kurum: "Örnek Büyükşehir Belediyesi",
    tanim: "belediye yönetmelikleri",
    belge_turu: "ORNEK_YONETMELIK",
    sinif: "yonetmelik",
    baslik: "{metin}",
    adres: "https://www.x.bel.tr/yonetmelikler",
    baglanti: "/[^?#]+\\.(?:pdf|docx)(?:\\?[^#]*)?$",
    belge_ana_makineleri: ["dosya.x.bel.tr"],
    satir_sayaci: sayac('<li class="satir">'),
    alinan: null,
    benzeri: null,
    kimlik_kalibi: null,
    kimlik_dosya_adindan: true,
    alanlar: { sayi: null, esas: null, tarih: null, konu: null },
  };
  const MANIFEST = { ...manifestAl("hsk"), izinli_hostlar: ["www.x.bel.tr", "dosya.x.bel.tr"], devre_kesici_sn: 120, hiz: { istek: 1, saniye: 5, eszamanli: 1 } };
  const duzen = (yanit: Yanitlar, ek: Partial<ListeBelgeAyari> = {}, kurum: ListeKurumu = "hsk") => {
    const { istemci, ag, saat: s } = istemciYap("hsk", yanit, { manifest: MANIFEST });
    const { islemler } = listeBelgeAdaptoru(kurum, ayar(kurum, { ...BELEDIYE, ...ek }), { isle: duzMetin });
    return { ara: (g = {}) => islemler["ara"]!(istemci, g) as Promise<AramaSonucu>, getir: (adres: string) => islemler["getir"]!(istemci, { adres }) as Promise<Belge>, ag, saat: s };
  };
  const satir = (href: string, ad: string): string => `<li class="satir"><b>${ad}</b> <a href="${href}">${ad}</a></li>`;
  const D = "https://dosya.x.bel.tr/belge";
  const adresler = (s: AramaSonucu) => s.ogeler.map((o) => ("resmi_link" in o ? o.resmi_link : null));
  const kimlikler = (s: AramaSonucu) => s.ogeler.map((o) => ("kimlik" in o ? o.kimlik : null));

  describe("belge_baska_ana_makinede", () => {
    test("tam adıyla yazılan ana makinedeki belge ögedir", async () => {
      const s = await duzen(html(satir(`${D}/zabita.pdf`, "Zabıta Yönetmeliği") + satir("/belge/imar.pdf", "İmar Yönetmeliği"))).ara();
      expect(adresler(s)).toEqual([`${D}/zabita.pdf`, "https://www.x.bel.tr/belge/imar.pdf"]);
      expect(s).toMatchObject({ toplam: 2, uyarilar: [] });
      expect(s).not.toHaveProperty("okunamayan_satir");
    });

    test.each([
      ["alt alan adı", "https://a.dosya.x.bel.tr/belge/b.pdf"],
      ["benzer ad", "https://dosya.x.bel.tr.example.com/belge/b.pdf"],
      ["başka port", "https://dosya.x.bel.tr:8443/belge/b.pdf"],
      ["şifresiz", "http://dosya.x.bel.tr/belge/b.pdf"],
      ["listede olmayan ad", "https://www2.x.bel.tr/belge/b.pdf"],
      ["kullanıcı adı", "https://kisi@dosya.x.bel.tr/belge/b.pdf"],
      ["kullanıcı adı ve parola", "https://kisi:parola@www.x.bel.tr/belge/b.pdf"],
    ])("%s öge olmaz, okunamayan satır sayılır; belgesi de istenmez", async (_ad, kotu) => {
      const d = duzen(html(satir(`${D}/a.pdf`, "Birinci Yönetmelik") + satir(kotu, "İkinci Yönetmelik")));
      const s = await d.ara();
      expect(adresler(s)).toEqual([`${D}/a.pdf`]);
      expect(s).toMatchObject({ okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(await hata(d.getir(kotu))).toEqual(["ayristirma", "gecersiz_adres"]);
      expect(d.ag.cagri).toBe(1);
    });

    test("ayarda yazmayan kurumda öbür ana makine bugünkü gibi reddedilir", async () => {
      const s = await duzen(html(satir("/belge/a.pdf", "Birinci Yönetmelik") + satir(`${D}/b.pdf`, "İkinci Yönetmelik")), { belge_ana_makineleri: null, satir_sayaci: null }).ara();
      expect(adresler(s)).toEqual(["https://www.x.bel.tr/belge/a.pdf"]);
    });

    test("yonlendirme_ayni_kurala_uyar: izinli olmayan ada yönlenen belge istenmez", async () => {
      for (const konum of ["https://a.dosya.x.bel.tr/b.pdf", "https://dosya.x.bel.tr:8443/b.pdf", "http://dosya.x.bel.tr/b.pdf"]) {
        const d = duzen([yonlendir(302, konum), bayt(docxYap(["Gelmemeli"]))]);
        expect(await hata(d.getir(`${D}/a.docx`)), konum).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
        expect(d.ag.istekler.map((i) => i.url), konum).toEqual([`${D}/a.docx`]);
      }
    });

    test("iki_ana_makine_tek_kova: liste ile belge isteği arasında kovanın süresi geçer", async () => {
      const d = duzen([html(satir(`${D}/a.docx`, "Birinci Yönetmelik")), bayt(docxYap(["Madde 1"]))]);
      const [adres] = adresler(await d.ara());
      expect((await d.getir(adres!)).metin).toBe("Madde 1");
      expect(d.ag.istekler.map((i) => new URL(i.url).hostname)).toEqual(["www.x.bel.tr", "dosya.x.bel.tr"]);
      expect(d.saat.bekler).toEqual([5000]);
    });
  });

  describe("http_duzelt", () => {
    const LISTE = satir("http://www.x.bel.tr/belge/a.pdf?v=3", "Birinci Yönerge") + satir("http://dosya.x.bel.tr/belge/b.pdf", "İkinci Yönerge") + satir("http://www.x.bel.tr:8080/belge/c.pdf", "Üçüncü Yönerge");

    test("yalnız listenin kendi ana makinesindeki http bağlantısı https okunur; sorgu bağlantıda durur, kimliğe girmez", async () => {
      const s = await duzen(html(LISTE), { http_duzelt: true }).ara();
      expect(adresler(s)).toEqual(["https://www.x.bel.tr/belge/a.pdf?v=3"]);
      expect(s.okunamayan_satir).toBe(2);
      const https = await duzen(html(satir("https://www.x.bel.tr/belge/a.pdf", "Birinci Yönerge"))).ara();
      expect(kimlikler(s)).toEqual(kimlikler(https));
    });

    test("yazılmayan kurumda http bağlantısı öge olmaz", async () => {
      const s = await duzen(html(satir("/belge/z.pdf", "Yönerge") + LISTE)).ara();
      expect([adresler(s), s.okunamayan_satir]).toEqual([["https://www.x.bel.tr/belge/z.pdf"], 3]);
    });
  });

  describe("kimlik_dosya_adindan", () => {
    test("satırlar ters dizilince her belgenin kimliği aynı kalır; aynı adlı iki dosya ayrıdır", async () => {
      const liste = [satir(`${D}/1/yonetmelik.pdf`, "Zabıta Yönetmeliği"), satir(`${D}/2/yonetmelik.pdf`, "İmar Yönetmeliği"), satir(`${D}/${encodeURIComponent("Çevre Yönetmeliği.pdf")}?v=2`, "Çevre Yönetmeliği")];
      const [duz, ters] = [await duzen(html(liste.join(""))).ara(), await duzen(html([...liste].reverse().join(""))).ara()];
      expect(duz.uyarilar).toEqual([]);
      expect(new Set(kimlikler(duz)).size).toBe(3);
      expect(kimlikler(ters).reverse()).toEqual(kimlikler(duz));
      expect(duz.ogeler).toMatchObject([{ sayi: null, tarih: null, baslik: "Zabıta Yönetmeliği", metin_durumu: "acilabilir" }, {}, {}]);
    });

    test("numarasiz_emir_kayip_sayilmaz: alınan, numarasız satır uyarısız ögedir", async () => {
      const EMIR: Partial<ListeBelgeAyari> = { sinif: "genel_emir", alinan: "Genel Emir", alanlar: { sayi: "([0-9]{4}/[0-9]{1,2})", esas: null, tarih: null, konu: null } };
      const liste = satir(`${D}/a.pdf`, "2026/2 Genel Emir") + satir(`${D}/orman.pdf`, "Orman Yasağı Genel Emir") + satir(`${D}/b.pdf`, "2026/3 Genel Emir");
      const s = await duzen(html(liste), EMIR, "higm").ara();
      expect(s.uyarilar).toEqual([]);
      expect(s.ogeler.map((o) => ("sayi" in o ? o.sayi : null))).toEqual(["2026/2", null, "2026/3"]);
      expect(kimlikler(s)).toEqual(["higm:2026-2", expect.stringMatching(/^higm:borman-[a-z0-9]{8}$/), "higm:2026-3"]);
      // Dosya adına bakılmayan kurumda aynı satır kayıptır (bugünkü kural).
      const bugun = await duzen(html(liste), { ...EMIR, kimlik_dosya_adindan: null, satir_sayaci: null }, "higm").ara();
      expect([bugun.ogeler.length, bugun.uyarilar]).toEqual([2, ["ayristirma_kaymasi_olasi"]]);
      expect(satirlariOku("higm", liste, ayar("higm", { ...BELEDIYE, ...EMIR }), BELEDIYE.adres!)).toMatchObject({ satirlar: [{ sayi: "2026/2" }, { sayi: null }, { sayi: "2026/3" }], uyarilar: [] });
      // Numara her satırda beklenmez: numarasız emirler kanaryayı kızartmaz.
      expect(listeBelgeAdaptoru("higm", ayar("higm", { ...BELEDIYE, ...EMIR })).kanaryaAlanlari!({})).toEqual(["baslik", "tr_uri"]);
    });
  });

  describe("satir_sayaci", () => {
    const LISTE = [1, 2, 3, 4, 5].map((n) => satir(`${D}/${n}.pdf`, `${n}. Örnek Yönetmelik`));
    /** Üçüncü satırın bağlantısı belge gibi görünmüyor: bağlantıya bakan hiçbir kural bu satırı göremez. */
    const BOZUK = html(LISTE.with(2, satir("javascript:ac(3)", "3. Örnek Yönetmelik")).join(""));

    test("dusen_satir_soylenir: 5 satır, bir bozuk bağlantı", async () => {
      const s = await duzen(BOZUK.clone()).ara();
      expect(s).toMatchObject({ toplam: 4, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(s.ogeler).toHaveLength(4);
      expect(AramaSonucu.parse(s)).toEqual(s);
      expect(kanaryaSonucuNedenli("hsk", 3, { tamam: true, veri: s }, 0, ["baslik"]).neden).toBe("kayma_uyarisi");
      // Sayacı olmayan kurumda aynı satır bugünkü gibi sessizce düşer.
      expect(await duzen(BOZUK.clone(), { satir_sayaci: null }).ara()).toEqual({ ogeler: s.ogeler, toplam: 4, uyarilar: [] });
    });

    test("hiçbir satır düşmediyse alan yazılmaz; sayaç HTML'deki satır başına bir sayar", async () => {
      for (const sayfa of [LISTE.join(""), LISTE.join("").replaceAll("<li", "<LI")]) {
        const s = await duzen(html(sayfa)).ara();
        expect(s).toEqual({ ogeler: s.ogeler, toplam: 5, uyarilar: [] });
      }
    });

    test("okunandan az satır sayan sayaç sayfaya uymuyordur: sayı uydurulmaz, uyarı düşer", async () => {
      const EKSIK = html(LISTE.with(2, satir("javascript:ac(3)", "3. Örnek Yönetmelik")).join("") + '<ul><li class="baska">1</li></ul>');
      for (const [bas, sayfa, kalan] of [['<li class="baska">', html(LISTE.join("")), 5], ['<li class="baska">', EKSIK, 4]] as const) {
        const s = await duzen(sayfa, { satir_sayaci: sayac(bas) }).ara();
        expect(s).toEqual({ ogeler: s.ogeler, toplam: kalan, uyarilar: ["ayristirma_kaymasi_olasi", "satir_sayaci_uyusmuyor"] });
        expect(kanaryaSonucuNedenli("hsk", 3, { tamam: true, veri: s }, 0, ["baslik"]).neden).toBe("kayma_uyarisi");
      }
    });

    test("satır: bas'tan son'a kadar, iceren geçen, icermeyen geçmeyen parça; harf büyüklüğüne bakılmaz", () => {
      const sayfa = "<table><tr><th>Ad</th></tr><tr><td>İMAR 01.02.2026</td></tr>\n<TR><td>Kanun 03.04.2026 baska.gov.tr</td></tr><tr><td>İki</td></tr></table><p>05.06.2026</p>";
      const say = (ek: Partial<SatirSayaci>, bas = "<tr"): number => satirYerleri(sayac(bas, ek), sayfa).length;
      expect(say({})).toBe(4);
      expect(say({ iceren: ".20" })).toBe(3); // son parça sayfanın sonuna uzanır
      expect(say({ iceren: ".20", son: "</tr>" })).toBe(2);
      expect(say({ iceren: ".20", son: "</tr>", icermeyen: "BASKA.gov.tr" })).toBe(1);
      expect(say({ iceren: "imar" })).toBe(1);
      expect(say({}, "İMAR")).toBe(1);
      expect(say({}, "yok")).toBe(0);
      // Yer, sayfanın özgün metnindedir: `İ` küçültülünce boy değişmez.
      expect(satirYerleri(sayac("<tr", { iceren: "iki" }), sayfa)).toEqual([sayfa.indexOf("<tr><td>İki")]);
    });

    test("alan: yalnız alan_bas ile alan_son arasında sayılır; orada boşluk, &nbsp; ve etiket sözü bölmez", () => {
      const SATIRLAR = "<a>Örnek  Söz</a><a><b>Örnek</b>&nbsp;Söz</a><a>Örnek\nSözlük</a><a>Örnek</a>";
      const sayfa = `<nav><a>Örnek Söz</a></nav><div id=liste>${SATIRLAR}</div><p><a>Örnek Söz</a></p>`;
      const say = (ek: Partial<SatirSayaci>, s = sayfa): number => satirYerleri(sayac("<a>", { son: "</a>", ...ek }), s).length;
      const ALAN = { alan_bas: "<div id=liste>", alan_son: "</div>" };
      expect(say(ALAN)).toBe(4);
      expect(say({ ...ALAN, alan_son: null })).toBe(5);
      expect(say({ ...ALAN, iceren: "örnek söz" })).toBe(3);
      expect(say({ ...ALAN, iceren: "örnek söz", icermeyen: "örnek sözlük" })).toBe(2);
      expect(say(ALAN, sayfa + sayfa)).toBe(8); // alan birden çok kez açılabilir
      expect(say(ALAN, sayfa.replace("id=liste", "id=baska"))).toBe(0); // alanı bulunmayan sayfada satır sayılmaz: uyuşmazlık söylenir
      expect(satirYerleri(sayac("<a>", ALAN), sayfa)[0]).toBe(sayfa.indexOf(SATIRLAR));
      // Alansız sayaçta etiket sözü böler. Harfin ardındaki boşluk ve `&nbsp;` tek boşluktur, rakamın ardındaki olduğu gibi kalır (ankara_bim yinelenen satırı bununla ayırır).
      expect(say({ iceren: "örnek söz" })).toBe(4);
      const RAPORLAR = "<a>2026 Yılı&nbsp;Faaliyet&nbsp;Raporu</a><a>2026&nbsp;Faaliyet Raporu</a><a>2020 Faaliyet Raporu</a>";
      expect(say({ iceren: " faaliyet raporu" }, RAPORLAR)).toBe(2);
    });

    test("aynı belgeyi yazan ikinci satır okunmuştur; aynı satırdaki ikinci bağlantı satır değildir", async () => {
      const ikili = (n: number): string => `<li class="satir"><a href="${D}/${n}.pdf">${n}. Örnek Yönetmelik</a> <a href='${D}/${n}.pdf'>İndir</a></li>`;
      const [bozuk, yinelenen] = [satir("javascript:ac(3)", "3. Örnek Yönetmelik"), satir(`${D}/1.pdf`, "1. Örnek Yönetmelik")];
      for (const [ad, satirlar, toplam, okunamayan] of [
        ["yinelenen satır", [...LISTE, yinelenen], 5, undefined],
        ["yinelenen ve bozuk satır", [...LISTE.with(2, bozuk), yinelenen], 4, 1],
        ["iki bozuk satır", LISTE.with(2, bozuk).with(3, bozuk), 3, 2],
        // Başka satırın bağlantısı yapıştırılmış: adı farklı satır yinelenen değildir, belgesi listede yoktur.
        ["yanlış yapıştırılmış bağlantı", LISTE.with(4, satir(`${D}/1.pdf`, "5. Örnek Yönetmelik")), 4, 1],
        ["satırda iki bağlantı", [1, 2, 3].map(ikili), 3, undefined],
        ["satırda iki bağlantı, bir bozuk", [ikili(1), ikili(2), bozuk], 2, 1],
        ["listeden önce menüde de yazan belge, bir bozuk", [`<p><a href="${D}/1.pdf">Birinci Yönetmelik</a></p>`, ...LISTE.with(2, bozuk)], 4, 1],
      ] as const) {
        const s = await duzen(html(satirlar.join(""))).ara();
        expect([s.toplam, s.okunamayan_satir, s.uyarilar], ad).toEqual([toplam, okunamayan, okunamayan === undefined ? [] : ["ayristirma_kaymasi_olasi"]]);
      }
      // İki numara aynı dosyayı gösteriyor: ikisi de ögedir, okunamayan satırın yerine geçmez.
      const EMIR: Partial<ListeBelgeAyari> = { alanlar: { sayi: "([0-9]{4}/[0-9]{1,2})", esas: null, tarih: null, konu: null } };
      const s = await duzen(html(satir(`${D}/a.pdf`, "2026/2 Genel Emir") + satir(`${D}/a.pdf`, "2026/3 Genel Emir") + bozuk), EMIR, "higm").ara();
      expect([s.toplam, s.okunamayan_satir]).toEqual([2, 1]);
    });

    test("kimliği adresten okunan listede konu yalnız belgenin kendi satırından okunur", async () => {
      const tr = (ad: string, bag: string): string => `<tr><td>${ad}</td><td><a href="${bag}">Dosyayı İndir</a></td></tr>`;
      const sayfa = `<h1>Yönetmelikler</h1><p>- A +</p><table>${tr("Örnek İmar Yönetmeliği", `${D}/1.pdf`)}${tr("Örnek Sığınak Yönetmeliği", "https://www.baska.gov.tr/x?No=1")}${tr("Örnek Zabıta Yönetmeliği", `${D}/2.pdf`)}</table>`;
      const s = await duzen(html(sayfa), { satir_sayaci: null, baslik: "{konu}", alanlar: { sayi: null, esas: null, tarih: null, konu: "^(.+)$" } }).ara();
      expect(s.ogeler.map((o) => (o as KurumBelgesi).baslik)).toEqual(["Örnek İmar Yönetmeliği", "Örnek Zabıta Yönetmeliği"]);
    });

    test("bozuk satırın yanında listede duran bir belgeye bağlantı varsa satır yine okunamamıştır", async () => {
      const eski = `<a href="${D}/1.pdf">1. Örnek Yönetmelik</a>`;
      const bozukSatir = (bag: string, ek = ""): string => `<li class="satir"><a href="${bag}">3. Örnek Yönetmelik</a>${ek}</li>`;
      const SONDA = `${LISTE.with(4, satir("javascript:ac(5)", "5. Örnek Yönetmelik")).join("")}</ul><p>Çok okunan: ${eski}</p>`;
      const ortada = (s: string): string => LISTE.with(2, s).join("");
      const sonuclar: [string, ...unknown[]][] = [];
      for (const [ad, sayfa, ek] of [
        ["son satır bozuk, altbilgide atıf", SONDA, {}],
        ["son satır bozuk, altbilgide atıf, satırın sonu yazılı", SONDA, { satir_sayaci: sayac('<li class="satir">', { son: "</li>" }) }],
        ["bozuk satırda atıf", ortada(bozukSatir("javascript:ac(3)", ` (bkz. ${eski})`)), {}],
        ["bozuk bağlantı başka ana makinede, satırda atıf", ortada(bozukSatir("https://www.baska.bel.tr/belge/3.pdf", ` (bkz. ${eski})`)), {}],
        ["bozuk satırın yorumunda eski bağlantı", ortada(bozukSatir("javascript:ac(3)", `<!-- ${eski} -->`)), {}],
        // Yinelenen satırda başka bir bağlantı da varsa satır okunamamış sayılır: yanlış alarm sessizlikten iyidir.
        ["yinelenen satırda paylaş bağlantısı", ortada(`<li class="satir">${eski} <a href="https://paylas.test/?u=1">Paylaş</a></li>`), {}],
      ] as const) {
        const s = await duzen(html(sayfa), ek).ara();
        sonuclar.push([ad, s.toplam, s.okunamayan_satir, s.uyarilar]);
      }
      expect(sonuclar).toEqual(sonuclar.map(([ad]) => [ad, 4, 1, ["ayristirma_kaymasi_olasi"]]));
    });

    test("I, ı, İ ve i sayaçta aynı harftir: büyük harfle yazılan satır listeye girmese de sayılır", async () => {
      const sayfa = "<p>İ i\u0307</p><LI>2019 YILI FAALİYET RAPORU</LI><li>2020 yılı faaliyet raporu</li><li>2021 Yılı Faaliyet Raporu</li>";
      for (const bas of ["yılı faaliyet rapor", "YILI FAALİYET RAPOR"]) {
        // Yer, sayfanın özgün metnindedir: hiçbir harf çevrilirken boy değiştirmez.
        expect(satirYerleri(sayac(bas), sayfa), bas).toEqual([sayfa.indexOf("YILI"), sayfa.indexOf("yılı"), sayfa.indexOf("Yılı")]);
      }
      expect(satirYerleri(sayac("<li", { son: "</li>", iceren: "YILI", icermeyen: "2020" }), sayfa)).toEqual([sayfa.indexOf("<LI>"), sayfa.lastIndexOf("<li>")]);

      const rapor = (yil: number, ad: string): string => `<p><a href="${D}/${yil}.pdf">${yil} ${ad}</a></p>`;
      const s = await duzen(html(rapor(2019, "yılı faaliyet raporu") + rapor(2020, "YILI FAALİYET RAPORU") + rapor(2021, "yılı faaliyet raporu")), { alinan: "yılı faaliyet rapor", satir_sayaci: sayac("yılı faaliyet rapor") }).ara();
      expect(s).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    });

    test("2 MB bozuk sayfada Tur 18 listelerinin hiçbir sayacı 200 ms'yi aşmaz", () => {
      const SAYACLAR: [string, SatirSayaci][] = [
        ["öznitelikli <li>", sayac("<li data-hizmet-oge")],
        ["işlem hücresi", sayac('<div class="table-column column-action">', { son: "</td>", icermeyen: "mevzuat.gov.tr" })],
        ["başlık öğesi", sayac("min-w-0 leading-snug", { son: "</span>", iceren: "yönetmeli" })],
        ["bağlantı öğesi", sayac('<li><a target="_blank" rel="noopener noreferrer nofollow"')],
        ["tarih kutusu", sayac('<div class="announce-date">')],
        ["tarihli tablo satırı", sayac("<tr", { son: "</tr>", iceren: ".20" })],
        ["başlık kutusu", sayac('<div class="title">')],
        ["kalın hücre", sayac('<td class="fw-bolder">')],
        ["rapor adı", sayac("yılı faaliyet rapor")],
        ["alandaki bağlantı", sayac("<a ", { alan_bas: "icicerik", alan_son: "temizle", son: "</a>", iceren: "ilke kararı" })],
        ["alansız kalan sayfa", sayac("<a ", { alan_bas: '<div class="document">', alan_son: "</div>", son: "</a>" })],
      ];
      const BOY = 2_000_000;
      for (const [ad, s] of SAYACLAR) {
        // Yarım kalan söz, kapanmayan satır, satırda yinelenen söz, tek uzun satır.
        for (const birim of [s.bas, s.bas.slice(0, -1), `${s.bas} ${s.iceren ?? "x"} `, `${s.alan_bas ?? ""}${s.bas}`, `${s.alan_bas ?? ""}${s.alan_son ?? ""}`, "&nbsp;", " ", `${s.bas}${(s.son ?? "<").slice(0, -1)}`, s.iceren ?? s.icermeyen ?? "<", "<"]) {
          if (birim === "") continue;
          const sayfa = ((s.alan_bas ?? "") + s.bas + birim.repeat(Math.ceil(BOY / birim.length))).slice(0, BOY);
          let sure = Infinity;
          for (let deneme = 0; deneme < 3 && sure >= 200; deneme++) {
            const bas = performance.now();
            satirYerleri(s, sayfa);
            sure = Math.min(sure, performance.now() - bas);
          }
          expect(sure, `${ad}: ${birim}`).toBeLessThan(200);
        }
      }
    });

    test("satırların hiçbiri okunamadıysa liste boş değil, okunamamıştır", async () => {
      const hepsiBozuk = LISTE.map((_, i) => satir(`javascript:ac(${i})`, "Örnek Yönetmelik")).join("");
      expect(await hata(duzen(html(hepsiBozuk)).ara())).toEqual(["ayristirma_kaymasi", "liste_ogeleri_okunamadi"]);
      expect(await hata(duzen(html(hepsiBozuk), { satir_sayaci: null }).ara())).toEqual(["ayristirma_kaymasi", "liste_bos"]);
      expect(await hata(duzen(html("<p>Kayıt yok</p>")).ara())).toEqual(["ayristirma_kaymasi", "liste_bos"]);
    });

    test("sayfalı listede düşen satır dolu sayfayı son sayfa göstermez", async () => {
      const s = await duzen(BOZUK.clone(), { sayfa_parametresi: "sayfa", sayfa_satiri: 5 }).ara();
      expect(s).toMatchObject({ toplam: 4, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi", "sonuc_tavani_kesildi"] });
    });
  });
});

describe("resmî veri listesi (`veri` bloğu olan kaynak, Tur 18)", () => {
  const VERI: VeriAyari = { tur: "uluslararasi_belge", tanim: "örnek antlaşmalar", kimlik: "^ornek_antlasma:[a-z0-9-]{3,40}$", ornek: "ornek_antlasma:dostluk-1", sorgu: "istege_bagli", atif: null };
  const AYAR: Partial<ListeBelgeAyari> = {
    kurum: "Örnek Arşiv",
    tanim: "örnek antlaşmalar",
    belge_turu: undefined,
    tip: "resmi_veri",
    sinif: null,
    baslik: "{metin}",
    adres: "https://arsiv.example.com/files/x/liste.html",
    baglanti: "^https://arsiv\\.example\\.com/[^?#]+\\.pdf$",
    alinan: null,
    benzeri: null,
    satir_sayaci: null,
    kimlik_kalibi: "/([^/]+)\\.pdf$",
    alanlar: { sayi: null, esas: null, tarih: "\\(([0-9]{1,2} \\p{L}+ [0-9]{4})\\)", konu: null },
  };
  const MANIFEST = { ...manifestAl("hsk"), izinli_hostlar: ["arsiv.example.com"], hiz: { istek: 1000, saniye: 1, eszamanli: 1 } };
  const duzen = (yanit: Yanitlar, ek: Partial<ListeBelgeAyari> = {}, veri: Partial<VeriAyari> = {}) => {
    const { istemci, ag } = istemciYap("hsk", yanit, { manifest: MANIFEST });
    const adaptor = veriListesiAdaptoru("ornek_antlasma", { kaynaklar: { ornek_antlasma: { veri: { ...VERI, ...veri }, genel_adaptor: ayar("hsk", { ...AYAR, ...ek }) } } });
    const { islemler } = adaptor;
    return { adaptor, ag, ara: (g: Record<string, unknown> = {}) => islemler["ara"]!(istemci, g) as Promise<AramaSonucu>, getir: (g: Record<string, unknown>) => islemler["getir"]!(istemci, g) as Promise<Belge> };
  };
  const baglanti = (href: string, ad: string): string => `<li><a href="${href}">${ad}</a></li>`;
  const KOK = "https://arsiv.example.com";
  const adresler = (s: AramaSonucu) => s.ogeler.map((o) => ("resmi_link" in o ? o.resmi_link : null));

  test("satır resmi_veri ögesidir: kimlik adresten, tr:// adresi yok, yazmayan tarih null", async () => {
    const s = await duzen(html(baglanti("/a/Dostluk_1.pdf", "Dostluk Antlaşması (5 Mart 1925)") + baglanti("/a/sinir.pdf", "Sınır Protokolü (Temmuz 1936)"))).ara();
    expect(s).toEqual({
      ogeler: [
        { tip: "resmi_veri", kaynak: "ornek_antlasma", kimlik: "ornek_antlasma:dostluk-1", kurum: "Örnek Arşiv", veri_turu: "uluslararasi_belge", tarih: "1925-03-05", baslik: "Dostluk Antlaşması (5 Mart 1925)", metin_durumu: "acilabilir", resmi_link: `${KOK}/a/Dostluk_1.pdf`, bilgi: {} },
        { tip: "resmi_veri", kaynak: "ornek_antlasma", kimlik: "ornek_antlasma:sinir", kurum: "Örnek Arşiv", veri_turu: "uluslararasi_belge", tarih: null, baslik: "Sınır Protokolü (Temmuz 1936)", metin_durumu: "acilabilir", resmi_link: `${KOK}/a/sinir.pdf`, bilgi: {} },
      ],
      toplam: 2,
      uyarilar: [],
    });
    for (const o of s.ogeler) expect(ResmiVeri.safeParse(o).success).toBe(true);
  });

  describe("taban_ile_cozulur", () => {
    const LISTE = html(baglanti("files/x/a-1.pdf", "Birinci"));
    test("göreli adres tabana göre çözülür; adresi yazılan belge açılır", async () => {
      const d = duzen([LISTE.clone(), bayt(docxYap(["Madde 1"]))], { taban: `${KOK}/` });
      expect(adresler(await d.ara())).toEqual([`${KOK}/files/x/a-1.pdf`]);
      expect((await d.getir({ kimlik: "ornek_antlasma:a-1", adres: `${KOK}/files/x/a-1.pdf` })).metin).toBe("Madde 1");
    });

    test.each([[null], [undefined]])("taban %s: sayfanın adresine göre", async (taban) => {
      expect(adresler(await duzen(LISTE.clone(), { taban }).ara())).toEqual([`${KOK}/files/x/files/x/a-1.pdf`]);
    });

    test("satır sayacı da tabana göre çözer: yinelenen satır eksik sayılmaz", async () => {
      const sayfa = [["files/x/a-1.pdf", "Birinci"], ["files/x/b-1.pdf", "İkinci"], ["files/x/a-1.pdf", "Birinci"]].map(([h, a]) => baglanti(h!, a!)).join("");
      const s = await duzen(html(sayfa), { taban: `${KOK}/`, satir_sayaci: { bas: "<li>", son: null, iceren: null, icermeyen: null } }).ara();
      expect([s.ogeler.length, s.uyarilar, s.okunamayan_satir]).toEqual([2, [], undefined]);
    });
  });

  describe("bos_metinli_ilk_baglanti", () => {
    const cift = (ilk: string, ikinci: string): string => `<div><a href="/a/dostluk-1.pdf">${ilk}</a><a href="/a/dostluk-1.pdf">${ikinci}</a></div>`;
    test.each([["<img src='x.png'>"], [""], ["İndir"], ["PDF"]])("ilk bağlantı ad taşımıyor (%s): başlık ve tarih ikincisinden, tek öge", async (ilk) => {
      const s = await duzen(html(cift(ilk, "Dostluk Antlaşması (5 Mart 1925)") + baglanti("/a/sinir.pdf", "Sınır"))).ara();
      expect(s).toMatchObject({ ogeler: [{ baslik: "Dostluk Antlaşması (5 Mart 1925)", tarih: "1925-03-05" }, { baslik: "Sınır", tarih: null }], toplam: 2, uyarilar: [] });
    });

    test("komşu satırın bağlantıdan sonra yazan tarihi bu ögeye geçmez", async () => {
      const satir = (dosya: string, ad: string, ardi: string): string => `<div><a href="/a/${dosya}"><img src='x.png'></a><a href="/a/${dosya}">${ad}</a>${ardi}</div>`;
      const ilk = satir("dostluk-1.pdf", "Birinci Ad", " (3 Mart 1925)");
      const ikincisi = async (html_: string) => (await duzen(html(html_)).ara()).ogeler[1];
      expect(await ikincisi(ilk + satir("sinir.pdf", "İkinci Ad (5 Mayıs 1936)", ""))).toMatchObject({ baslik: "İkinci Ad (5 Mayıs 1936)", tarih: "1936-05-05" });
      // Kendi tarihi yazmayan öge: satırı belliyse komşununki alınmaz.
      expect(await ikincisi(`<ul><li>${ilk}</li><li>${satir("sinir.pdf", "İkinci Ad", "")}</li></ul>`)).toMatchObject({ baslik: "İkinci Ad", tarih: null });
      expect(await ikincisi(`<ul><li>${ilk}</li><li>(5 Mayıs 1936) ${satir("sinir.pdf", "İkinci Ad", "")}</li></ul>`)).toMatchObject({ tarih: "1936-05-05" });
    });

    test("adı olan ilk bağlantı ikinciye yenilmez", async () => {
      expect((await duzen(html(cift("Dostluk Antlaşması", "Fransızca metin (5 Mart 1925)"))).ara()).ogeler).toMatchObject([{ baslik: "Dostluk Antlaşması", tarih: null }]);
      expect((await duzen(html(cift("Dostluk Antlaşması", "İndir"))).ara()).ogeler).toMatchObject([{ baslik: "Dostluk Antlaşması" }]);
    });

    test("kurumlarda kural uygulanmaz: başlık ilk bağlantıdandır", async () => {
      const s = await ara("hsk", html(`<a href="/Eklentiler/202610081201ornek-ilke.pdf"> </a><a href="/Eklentiler/202610081201ornek-ilke.pdf">Örnek İlke Kararı</a>`), {}, { isle: duzMetin }, { alinan: null, benzeri: null }).sonuc;
      expect(s.ogeler).toMatchObject([{ baslik: "Hâkimler ve Savcılar Kurulu" }]);
    });
  });

  test("kimlik kalıbına uymayan satır öge olmaz, uyarı düşer", async () => {
    const s = await duzen(html(baglanti("/a/ab.pdf", "Kısa adlı") + baglanti("/a/sinir.pdf", "Sınır"))).ara();
    expect([s.ogeler.map((o) => ("kimlik" in o ? o.kimlik : null)), s.uyarilar]).toEqual([["ornek_antlasma:sinir"], ["ayristirma_kaymasi_olasi"]]);
  });

  test("dosya adından kimlik `b` ile başlar; metni verilmeyen kaynakta öge yalnız künyedir", async () => {
    const s = await duzen(html(baglanti("/a/Dostluk.pdf", "Dostluk")), { kimlik_kalibi: null, kimlik_dosya_adindan: true, metin: "yok" }).ara();
    expect(s.ogeler).toMatchObject([{ kimlik: expect.stringMatching(/^ornek_antlasma:bdostluk-[a-z0-9]{8}$/), metin_durumu: "verilmiyor" }]);
  });

  test("yazan numara kimlikte ve bilgidedir", async () => {
    const s = await duzen(html(baglanti("/a/x.pdf", "2026/14 sayılı karar")), { alanlar: { sayi: "([0-9]{4}/[0-9]+) sayılı", esas: null, tarih: null, konu: null } }).ara();
    expect(s.ogeler).toMatchObject([{ kimlik: "ornek_antlasma:2026-14", bilgi: { sayi: "2026/14" } }]);
  });

  test.each([
    ["kimlik", { kimlik: "ornek_antlasma:sinir" }],
    ["metin", { metin: "dostluk" }],
  ])("liste aranamaz: ara {%s} istek atılmadan reddedilir", async (_ad, govde) => {
    const d = duzen(html(baglanti("/a/sinir.pdf", "Sınır")));
    expect(await hata(d.ara(govde))).toEqual(["ayristirma", "aramasiz_kaynak"]);
    expect(d.ag.cagri).toBe(0);
  });

  test.each([
    ["başka belgenin kimliği", { kimlik: "ornek_antlasma:sinir", adres: `${KOK}/a/dostluk-1.pdf` }, "gecersiz_adres"],
    ["adres yok", { kimlik: "ornek_antlasma:sinir" }, "gecersiz_adres"],
    ["başka ana makine", { kimlik: "ornek_antlasma:sinir", adres: "https://kotu.example.com/a/sinir.pdf" }, "gecersiz_adres"],
  ])("getir, %s: istek atılmaz", async (_ad, govde, ayrinti) => {
    const d = duzen(bayt(docxYap(["Gelmemeli"])));
    expect(await hata(d.getir(govde))).toEqual(["ayristirma", ayrinti]);
    expect(d.ag.cagri).toBe(0);
  });

  test("getir: numarası satırdan okunan kaynakta kimlik adresten denetlenemez, belge açılır", async () => {
    const d = duzen(bayt(docxYap(["Madde 1"])), { alanlar: { sayi: "([0-9]{4}/[0-9]+) sayılı", esas: null, tarih: null, konu: null } });
    expect((await d.getir({ kimlik: "ornek_antlasma:2026-14", adres: `${KOK}/a/x.pdf` })).metin).toBe("Madde 1");
  });

  test("kanaryada beklenen alanlar: tarih yalnız kalıbı yazan kaynakta", () => {
    expect(duzen(bos(200)).adaptor.kanaryaAlanlari!({})).toEqual(["tarih", "baslik"]);
    expect(duzen(bos(200), { alanlar: { sayi: null, esas: null, tarih: null, konu: null } }).adaptor.kanaryaAlanlari!({})).toEqual(["baslik"]);
  });

  test("veri bloğu ya da ayarı olmayan kaynak kurulmaz", () => {
    expect(() => veriListesiAdaptoru("yok", { kaynaklar: {} })).toThrow(/yok/);
    expect(() => veriListesiAdaptoru("hsk", manifestler)).toThrow(/hsk/);
  });

  describe("üç kaynağın kalıpları (sayfanın öğe yapısı gerçek, içeriği uydurma)", () => {
    const LISTELER: Record<string, { sayfa: string; beklenen: [string, string, string | null][]; alanlar: string[] }> = {
      ab_baskanligi: {
        sayfa: `<ul><li><a href="files/ardb/evt/1_avrupa_birligi/1_3_antlasmalar/ornek_antlasma.pdf">Alınmayan</a></li>
          <li><a href="files/ardb/evt/2_turkiye_ab_iliskileri/2_1_ortaklik_iliskileri/2_1_2_okk/1980_1_80_ornek_tr.pdf">1/80 Sayılı Örnek Karar</a></li>
          <li><a href="files/ardb/evt/2_turkiye_ab_iliskileri/2_2_adaylik_sureci/2_2_1_ornek_raporlar/Ornek_Rapor_2004.pdf">2004 Örnek Raporu</a></li>
          <li><a href="files/ardb/evt/2_turkiye_ab_iliskileri/2_2_adaylik_sureci/2_2_4_baska/ornek_baska.pdf">Alınmayan</a></li></ul>`,
        beklenen: [["ab_baskanligi:1980-1-80-ornek-tr", "1/80 Sayılı Örnek Karar", null], ["ab_baskanligi:ornek-rapor-2004", "2004 Örnek Raporu", null]],
        alanlar: ["baslik"],
      },
      disisleri_arsiv: {
        sayfa: ["1771000001|Örnek Antlaşma (24 Temmuz 1923)", "1771000002|Örnek Sözleşme (Temmuz 1936)", "1771000003|Örnek Protokol (5 Haziran 1926)"]
          .map((x) => x.split("|") as [string, string])
          .map(([no, ad]) => `<div class="card"><a href="https://dagm.mfa.gov.tr/storage/content/file-groups/kurucu-antlasmalar-${no}.pdf"><img src="/a.jpg"></a><h5><a href="https://dagm.mfa.gov.tr/storage/content/file-groups/kurucu-antlasmalar-${no}.pdf">${ad}</a></h5></div>`)
          .join(""),
        beklenen: [["disisleri_arsiv:1771000001", "Örnek Antlaşma (24 Temmuz 1923)", "1923-07-24"], ["disisleri_arsiv:1771000002", "Örnek Sözleşme (Temmuz 1936)", null], ["disisleri_arsiv:1771000003", "Örnek Protokol (5 Haziran 1926)", "1926-06-05"]],
        alanlar: ["tarih", "baslik"],
      },
      cte_istatistik: {
        sayfa: `<div class="document"><a href="/Resimler/Dokuman/20261203095724519ornek.pdf"><i class="fas fa-file-alt"></i>Örnek Yaş Dağılımı</a><a href="/Resimler/Dokuman/20261203095801001.pdf"><i class="fas fa-file-alt"></i>Örnek Öğrenim Durumu</a></div><p><a href="/Resimler/baska.pdf">Alınmayan</a></p>`,
        beklenen: [["cte_istatistik:20261203095724519", "Örnek Yaş Dağılımı", null], ["cte_istatistik:20261203095801001", "Örnek Öğrenim Durumu", null]],
        alanlar: ["baslik"],
      },
    };

    test.each(Object.keys(LISTELER))("%s", async (kaynak) => {
      const { sayfa, beklenen, alanlar } = LISTELER[kaynak]!;
      const m = (manifestler.kaynaklar as unknown as Record<string, { genel_adaptor: ListeBelgeAyari; veri: VeriAyari }>)[kaynak]!;
      const { istemci, ag } = istemciYap(kaynak as Parameters<typeof istemciYap>[0], html(sayfa));
      const s = (await veriListesiAdaptoru(kaynak, manifestler).islemler["ara"]!(istemci, {})) as AramaSonucu;
      expect(s.ogeler.map((o) => (o.tip === "resmi_veri" ? [o.kimlik, o.baslik, o.tarih] : null))).toEqual(beklenen);
      expect([s.uyarilar, ag.istekler.map((i) => i.url)]).toEqual([[], [m.genel_adaptor.adres]]);
      for (const o of s.ogeler) expect("kimlik" in o && o.kimlik).toMatch(new RegExp(m.veri.kimlik));
      expect([turetilenAlanlar(s), kanaryaBeklenenAlanlar(kaynak, {})]).toEqual([alanlar, alanlar]);
    });
  });
});

describe("kayıt ve kanarya", () => {
  // Rekabet'in künyesi karar biçimindedir: `kurullar.test.ts`.
  test("kanarya_alanlari_kayitli_ciktidan_turer", async () => {
    for (const kurum of ["reklam", "spk"] as const) {
      const s = await ara(kurum, html(SAYFA[kurum])).sonuc;
      expect(turetilenAlanlar(s), kurum).toEqual(["sayi", "tarih", "baslik", "tr_uri"]);
      expect(kanaryaBeklenenAlanlar(kurum, {}), kurum).toEqual(["sayi", "tarih", "baslik", "tr_uri"]);
      expect(kanaryaSonucuNedenli(kurum, 2, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar(kurum, {})).neden, kurum).toBeNull();
    }
    expect(listeBelgeAdaptoru("rekabet", ayar("rekabet"), { kanaryaAlanlari: ["karar_no"] }).kanaryaAlanlari!({})).toEqual(["karar_no"]);
  });

  test.each(["reklam", "rekabet", "spk"] as const)("%s: kaynak açılınca kanarya kapıdan geçer", async (kurum) => {
    const acik = { kaynaklar: { [kurum]: { ...manifestler.kaynaklar[kurum], durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } } } };
    const ag = sahteAg(html(SAYFA[kurum]));
    const { sonuc } = await kaynakCagirAyrintili({ UA_ILETISIM: "ornek@ornek.test" } as unknown as Env, kurum, "kanarya", {}, { fetchFn: ag.fetchFn, manifestler: acik as unknown as CagirManifestleri, gunluk: () => {} });
    expect(AramaSonucu.parse(sonuc.tamam ? sonuc.veri : null).ogeler.length).toBeGreaterThan(1);
    expect(ag.istekler.map((i) => i.url)).toEqual([ayar(kurum).adres.replace("{yil}", "2026")]);
  });
});

describe("kalıpların süresi", () => {
  // Her kalıbın en çok geri izlediği satırlar. Boy iki katına çıkınca süre de en çok ≈ 2 katına çıkmalı (karesel: 4 kat).
  const SALDIRI: [ListeKurumu, string, string, string][] = [
    ["reklam", "rakam dizisi", "", "1"],
    ["reklam", "numara başları", "", "123 . "],
    ["reklam", "numaralar", "", "123 Sayılı Reklam Kurulu "],
    ["reklam", "görünmez karakterler", "", "1 \u200b "],
    ["reklam", "tarih başları", "", "1 a "],
    ["reklam", "uzun ay adı", "1 ", "a"],
    ["rekabet", "sayı başları", "", "Karar Sayısı : 26-32/9"],
    ["rekabet", "uzun sayı", "Karar Sayısı : 26-32/", "9"],
    ["rekabet", "tarih başları", "", "Karar Tarihi : 1 a "],
    ["rekabet", "tür başları", "", "Karar Türü : a "],
    ["rekabet", "uzun tür", "Karar Türü : ", "a "],
    ["spk", "numara başları", "", "Bülten No : 2026/"],
    ["spk", "tarih başları", "", "Yayımlanma : 1 a"],
    ["rtuk", "numara başları", "", "Toplantı No : 2026/45 Toplantı Tarihi : "],
    ["rtuk", "uzun tarih", "Toplantı No : 2026/45 Toplantı Tarihi : ", "1."],
    ["tbb", "tarihler", "", "Tarih : 8 Ekim 2026 "],
    ["tbb", "başlık alanının başları", "", "Tarih : 8 Ekim 2026 Esas No : 2026/11 "],
    ["tbb", "başlık alanları", "", "Tarih : 8 Ekim 2026 Esas No : 2026/11 Karar No : 2026/9 "],
    ["tbb", "uzun esas no", "Tarih : 8 Ekim 2026 Esas No : 2026/", "1"],
    ["tbb", "uzun ay adı", "Tarih : 1 ", "a"],
    ["csgb", "dönemler", "", "2026 - 2027 Dönemi "],
    ["csgb", "dönemler ve sözleşmeler", "", "2026 - 2027 Dönemi Toplu Sözleşme *.X "],
    ["csgb", "sözleşmeden sonra dönemler", "2026 - 2027 Dönemi Örnek Toplu Sözleşme *.XLS ", "2026 - 2027 Dönemi "], // penceresiz karesel
    ["cigm", "rakam dizisi", "", "1"],
    ["cigm", "numara başları", "", "5/2 Nolu "],
    ["higm", "numara başları", "", "5/2 Sayılı "],
    ["higm", "uzun sözcük", "5/2 Sayılı ", "a"],
    ["bilirkisilik", "numara başları", "", "5/2 Nolu Bakanlık "],
    ["bilirkisilik", "uzun sözcük", "5/2 Nolu ", "a"],
    ["hsk", "adlar", "", "İlke Kararı "],
    ["arabuluculuk", "yıllar", "", "2026 Yılı Arabuluculuk Asgari Ücret "],
    ["yuksekogretim", "boşluklar", "Usul ve Esaslar", " \u200b"],
    ["yuksekogretim", "adlar", "", "Usul ve Esasları "],
    ["kgk", "tarihler", "", "18 ARA. 2026 "],
    ["kgk", "uzun başlık", "18 ARA. 2026 ", "duyur "],
    ["kgk", "standart adları", "", "18 ARA. 2026 TFRS 1 "],
    ["kgk", "uzun standart adı", "18 ARA. 2026 TFRS 1", " a"],
    ["bedk", "adlar", "", "\"BEDK Kararları Işığında "],
    ["bedk", "uzun ad", "\"BEDK Kararları Işığında", "a"],
    ["bursabelediye", "harf dizisi", "", "A"],
    ["bursabelediye", "numara başları", "", "A002.Y.001 · 11."],
    ["bursabelediye", "numaralar", "", "A002.Y.001 · 11.03.2010 "],
    ["kayseribelediye", "adlar", "", "Örnek Yönetmeliği Dosyayı İndir "],
    ["gaziantepbelediye", "uzantılar", "", "PDF "],
    ["gaziantepbelediye", "adlar", "", "PDF Örnek Yönetmeliği "],
    ["gaziantepbelediye", "uzun ad", "PDF ", "yönetmeli"],
    ["sanliurfavalilik", "numara başları", "", "(2026-"],
    ["sanliurfavalilik", "boşluklar", "(2026", " "],
    ["mersinvalilik", "numara başları", "", "2026/2 "],
    ["mersinvalilik", "numaralar", "", "2026/2 15.05.2026 "],
    ["mersinvalilik", "tarihler", "", "15.05.2026 "],
    ["mersinvalilik", "uzun yıl", "2026/2 15.05.2026", "1"],
    ["mersinvalilik", "atıflar", "15.05.2026 ", "1.2.2026 tarihli "],
    ["mersinvalilik", "uzak tarih", "15.05.2026 ", "1.2.20 "],
    ["mersinvalilik", "bozuk yıllar", "", "15.05.20261 "],
    ["sanliurfavalilik", "dönemler", "", "(2025-26) "],
    ["giresunvalilik", "dönemler", "Genel Emir ", "(2025-26) "],
    ["giresunvalilik", "numara başları", "Genel Emir ", "2026/04 "],
    ["giresunvalilik", "numaralar", "Genel Emir ", "(2026-04) Örnek Konu "],
    ["giresunvalilik", "boşluklar", "Genel", " \u200b"],
    ["giresunvalilik", "adlar", "", "Genel Emirler "],
  ];
  const HREFLER: Partial<Record<ListeKurumu, string>> = {
    reklam: "/data/a/x.pdf",
    rekabet: "/Karar?kararId=11111111-2222-3333-4444-555555555501",
    spk: "/data/6b00000000000000000000b1/x.pdf",
    rtuk: "/UstKurulKarar/Detay/1",
    tbb: "/disiplin-kararlari/1",
    csgb: "/Media/x.pdf",
    hsk: "/Eklentiler/202610081201ornek.pdf",
    cigm: "/Resimler/SayfaDokuman/1.pdf",
    higm: "/Resimler/SayfaDokuman/1.pdf",
    bilirkisilik: "/Resimler/SayfaDokuman/1.pdf",
    arabuluculuk: "/Resimler/SayfaDokuman/1.pdf",
    yuksekogretim: "/documents/documents/0123456789abc.pdf",
    kgk: "/ContentAssignmentDetail/1/x",
    bedk: "/Resimler/SayfaDokuman/20260101101112999.pdf",
    bursabelediye: "/yonetmelikler/dosya/A002.Y.001",
    kayseribelediye: "/uploads/yonetmelikler/ornek.pdf",
    gaziantepbelediye: "https://dosya.gaziantep.bel.tr/uploads/ornek.pdf",
    sanliurfavalilik: "/ornek-genel-emir-1",
    mersinvalilik: "/kurumlar/x.pdf",
    giresunvalilik: "/kurumlar/x.pdf",
  };
  const sure = (is: () => unknown): number => {
    const bas = performance.now();
    is();
    return performance.now() - bas;
  };
  /**
   * Girdi 4 katına çıkınca süre 8 katına çıkmaz: doğrusal ≈ 4, karesel ≈ 16. Makinedeki başka iş süreyi yalnız uzatır: her boyun en kısa koşusu alınır, boylar sırayla koşar (anlık yük tek boya binmesin) ve sınırı
   * aşan ölçüm iki kez daha yinelenir. Karesel kalıp üçünde de aşar. `esik`: küçük boyu bundan kısa süren kalıbın oranı gürültüdür, bakılmaz.
   */
  function dogrusalOlmali(olc: (n: number) => number, boy: number, { azami, esik }: { azami: number; esik: number }): void {
    const oranlar: number[] = [];
    do {
      let kucuk = olc(boy);
      expect(kucuk).toBeLessThan(azami); // ağır karesel kalıbın dört katı dakikalar sürer: hiç koşulmaz
      let buyuk = olc(4 * boy);
      kucuk = Math.min(kucuk, olc(boy));
      buyuk = Math.min(buyuk, olc(4 * boy));
      kucuk = Math.min(kucuk, olc(boy));
      expect(buyuk).toBeLessThan(azami);
      oranlar.push(kucuk > esik ? buyuk / kucuk : 0);
    } while (oranlar.at(-1)! >= 8 && oranlar.length < 3);
    expect(oranlar.at(-1), `oranlar: ${oranlar.map((o) => o.toFixed(1)).join(", ")}`).toBeLessThan(8);
  }

  test.each(SALDIRI)("%s, metin: %s", (kurum, _ad, bas, birim) => {
    const HREF = HREFLER[kurum];
    const olc = (n: number): number => sure(() => satirlar(kurum, `<p>${bas}${birim.repeat(n / birim.length)}!</p><a href="${HREF}">x</a>`));
    dogrusalOlmali(olc, 950_000, { azami: 5_000, esik: 25 });
  }, 60_000);

  test.each<[ListeKurumu, string, string, string]>([
    ["reklam", "/data/", ".pdf", "x"],
    ["reklam", "/data/", ".doc/", ""],
    ["reklam", "/data/x.pdf?", "a=1&", ""],
    ["rekabet", "/", "Karar?kararId=", "x"],
    ["spk", "/data/6b00000000000000000000b1/", ".pdf", "x"],
    ["kgk", "/Portalv2Uploads/files/Duyurular/", ".pdf", "x"],
    ["bursabelediye", "/yonetmelikler/dosya/", "A.Y.001", "x"],
    ["kayseribelediye", "/", ".pdf", "x"],
    ["gaziantepbelediye", "https://dosya.gaziantep.bel.tr/", ".doc", "x"],
    ["denizlibelediye", "/x", ".pdf?", "#"],
    ["sanliurfavalilik", "/", "genel-emir-", "_"],
    ["sanliurfavalilik", "/", "a-", ""],
    ["mersinvalilik", "/kurumlar/", ".pdf", "x"],
    ["giresunvalilik", "/kurumlar/", ".pdf", "x"],
  ])("%s, adres: %s%s…%s", (kurum, bas, birim, son) => {
    const olc = (n: number): number => sure(() => satirlar(kurum, `<a href="${bas}${birim.repeat(n / birim.length)}${son}">x</a>`));
    dogrusalOlmali(olc, 250_000, { azami: 5_000, esik: 100 }); // tek etiket en çok 1 MiB'tır
  }, 60_000);

  test.each([
    ["açılan bölümler", "<div>"],
    ["kapanmayan yorumlar", "<!-- "],
    ["kapanmayan betikler", "<script>"],
    ["yarım etiketler", "<div "],
    ["yarım bağlantılar", "<a x "],
    ["karşılığı olmayan kapanışlar", "</table>"],
  ])("yarıda kesilen sayfanın ölçütü: %s", (_ad, birim) => {
    const olc = (n: number): number => sure(() => yaridaKesik("<div>".repeat(n / 10) + birim.repeat(n / birim.length), () => true));
    dogrusalOlmali(olc, 1_000_000, { azami: 5_000, esik: 100 });
  }, 60_000);

  test("çok satırlı en büyük sayfa", () => {
    const satir = (i: number): string => `<li>Bülten No : ${1000 + (i % 9000)}/${i % 1000} <a href="/data/6b00000000000000000000b1/${i}.pdf">Yayımlanma : 1.1.2026</a></li>`;
    const sayfa = Array.from({ length: 60_000 }, (_, i) => satir(i)).join("");
    expect(sayfa.length).toBeGreaterThan(6_000_000);
    expect(sure(() => satirlar("spk", sayfa))).toBeLessThan(15_000);
  }, 60_000);

  test("çok satırlı en büyük sayfa, satır başları işaretlenen kurumda", () => {
    const satir = (i: number): string => `<li>Tarih : 8 Ekim 2026 Esas No : 2026/${i} Karar No : 2026/${i} Örnek konu <a href="/disiplin-kararlari/${i}">Aç</a></li>`;
    const sayfa = Array.from({ length: 55_000 }, (_, i) => satir(i + 1)).join("");
    expect(sayfa.length).toBeGreaterThan(6_000_000);
    expect(sure(() => expect(satirlar("tbb", sayfa).satirlar).toHaveLength(55_000))).toBeLessThan(15_000);
    // Tek satırda çok numara, tek bağlantının önünde çok satır başı.
    for (const birim of ["Tarih : 8 Ekim 2026 Esas No : 2026/1 Karar No : 2026/9 ", "<li>"]) expect(sure(() => satirlar("tbb", `<li>${birim.repeat(6_000_000 / birim.length)}<a href="/disiplin-kararlari/1">Aç</a>`)), birim).toBeLessThan(15_000);
  }, 60_000);
});
