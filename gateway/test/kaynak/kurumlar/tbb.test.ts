// Türkiye Barolar Birliği disiplin kararları: kayıtlı uyarlayıcı (`adaptorler/tbb.ts`) gerçek manifestle, sahte istemciyle. Sayfaların etiket yapısı 24 ve 25 Aralık 2026'da kaydedilen
// sayfalarınkidir; içerik, numara ve adlar uydurmadır. Ortak davranış `../adaptorler/liste-belge.test.ts`tedir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { KOPYA_NOTU, KOPYA_YASAGI } from "../../../src/kaynak/kopya-uyarisi";
import { okunamadiNotu } from "../../../src/kurum-getir";

import "../../../src/kaynak/adaptorler/index";
import { kararKunyesi, listeBelgeAdaptoru } from "../../../src/kaynak/adaptorler/liste-belge";
import { tbbBolumleri, tbbMetni } from "../../../src/kaynak/adaptorler/tbb";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import { Belge, type AramaSonucu, type Kunye } from "../../../src/tipler";
import { html, istemciYap, yonlendir } from "../yardimci";

function cagir(islem: "ara" | "getir", yanit: Response | readonly Response[], govde: Record<string, unknown>) {
  expect(govdeGecerliMi("tbb", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("tbb", yanit);
  return { sonuc: adaptorBul("tbb")!.islemler[islem]!(istemci, govde), ag };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

type Karar = { no: number; tarih?: string; esas: string; karar: string; konu: string };
const satir = ({ no, tarih = "7 Kasım 2026", esas, karar, konu }: Karar): string =>
  `<tr><td class="dk-tek"><div><b>Tarih:</b> <time datetime="x">${tarih}</time></div> <div><b>Esas No:</b> ${esas}</div> <div><b>Karar No:</b> ${karar}</div></td> ` +
  `<td class="dk-konu"><span>${konu}</span> <strong class="dk-law-reference">(Örnek Kanun m. 1)</strong> <a class="dk-btn" href="/disiplin-kararlari/${no}">Kararı görüntüle<i aria-hidden="true"></i></a></td></tr>`;
const liste = (...kararlar: Karar[]): Response =>
  html(
    `<html><body><nav><a href="/mevzuat/ornek.html">Mevzuat</a></nav><form method="get" action="/disiplin-kararlari"><input type="hidden" name="yil" value="0"><input name="arama" placeholder="Konu, karar no veya esas no ara…"></form>` +
      `<table>${kararlar.map(satir).join("")}</table><a href="/disiplin-kararlari?page=2&amp;yil=0">2</a><footer>Alt bilgi</footer></body></html>`,
  );
const [ITIRAZ, BARO, GEREKCE, GEREGI, SONUC] = [
  "İtiraz eden şikâyetli Uydurmaad Örneksoy, tanık Düzmece’nin dinlenmediğini bildirmiştir.",
  "Hayalkent Barosu Disiplin Kurulunca kınama cezası verilmesine karar verilmiştir.",
  "Şikâyetli Uydurmaad Örneksoy’un (T.C. kimlik numarası 10000000146) eylemi Avukatlık Kanunu’nun 34. maddesine aykırıdır.",
  "Gereği düşünüldü:",
  "İtirazın reddine, Baro Disiplin Kurulu kararının onanmasına oybirliği ile karar verildi.",
];
const GOVDE = [ITIRAZ, BARO, GEREKCE, GEREGI, SONUC];
const belge = ({ tarih = "7 Kasım 2026", esas, karar, konu }: Omit<Karar, "no">, ek: { ozet?: boolean; kunye?: boolean } = {}): Response =>
  html(
    `<html><body><nav>Menü yazısı</nav><article class="dk-doc" tabindex="0"><h2>Örnek Disiplin Kurulu Kararı</h2>` +
      (ek.ozet === false ? "" : `<span class="sr-only">Karar tarihi: ${tarih}. Esas numarası: ${esas}. Karar numarası: ${karar}. Konu: ${konu}.</span>`) +
      (ek.kunye === false ? "" : `<div class="dk-doc-meta"><span><b>Tarih:</b> <time>${tarih}</time></span> <span><b>Esas No:</b> ${esas}</span> <span><b>Karar No:</b> ${karar}</span></div>`) +
      `<div class="dk-doc-metin"><p><strong>Konu:</strong> ${konu}</p>${GOVDE.map((p) => `<p>${p}</p>`).join("")}</div></article><footer>Alt bilgi yazısı</footer></body></html>`,
  );
/** `n` karakterlik uydurma konu. */
const uzunKonu = (n: number): string => "Örnek konu sözleri ".repeat(Math.ceil(n / 19)).slice(0, n - 1) + "x";

const ADRES = "https://www.barobirlik.org.tr/disiplin-kararlari/42";
const KARAR = { esas: "2026/115", karar: "2026/907", konu: "Örnek konu" };

let saatiGeriAl: () => void;
beforeEach(() => {
  saatiGeriAl = saatKaynaginiAyarla(() => new Date("2026-12-25T12:00:00Z"));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  saatiGeriAl();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("liste", () => {
  test("tbb_listesi", async () => {
    const s = (await cagir(
      "ara",
      liste(
        { no: 3, esas: "2026/115", karar: "2026/907", konu: uzunKonu(900) },
        { no: 2, tarih: "24 Ekim 2026", esas: "2026/907", karar: "2026/880", konu: "Örnek kısa konu" }, // esas numarası komşusunun karar numarasıdır
        { no: 1, tarih: "3 Ekim 2026", esas: "2025/1204", karar: "2026/879", konu: "Başka örnek konu" },
      ),
      {},
    ).sonuc) as AramaSonucu;
    const kararlar = s.ogeler as Kunye[];
    expect(kararlar.map((k) => [k.kimlik, k.esas_no, k.karar_no, k.karar_tarihi, k.resmi_link, k.tr_uri])).toEqual([
      ["tbb:2026-907", "2026/115", "2026/907", "2026-11-07", "https://www.barobirlik.org.tr/disiplin-kararlari/3", "tr://kurul/tbb/2026-907"],
      ["tbb:2026-880", "2026/907", "2026/880", "2026-10-24", "https://www.barobirlik.org.tr/disiplin-kararlari/2", "tr://kurul/tbb/2026-880"],
      ["tbb:2026-879", "2025/1204", "2026/879", "2026-10-03", "https://www.barobirlik.org.tr/disiplin-kararlari/1", "tr://kurul/tbb/2026-879"],
    ]);
    expect(kararlar[0]).toMatchObject({ tip: "karar", kaynak: "tbb", tur: "TBB_DISIPLIN_KARARI", mahkeme: "Türkiye Barolar Birliği Disiplin Kurulu" });
    expect(kararlar[0]!.daire!.length).toBeLessThanOrEqual(400);
    expect(kararlar[0]!.daire).toMatch(/^\[…\] konu sözleri .*…$/); // konu da süzülür
    expect(kararlar[1]!.daire).toBe("[…] konu ([…] m. 1)");
    expect([s.toplam, s.uyarilar]).toEqual([3, ["sonuc_tavani_kesildi"]]); // sayfa 10 satırdan azıyla gelse de ikinci sayfaya bağlıyor
  });

  // Parametresiz sayfa içinde bulunulan yılı açar: 1 Ocak'ta boştur.
  test.each<[Record<string, unknown>, string]>([
    [{}, "?yil=0"],
    [{ sayfa: 2 }, "?yil=0&page=2"],
    [{ metin: "vekâlet ücreti" }, "?yil=0&arama=vek%C3%A2let+%C3%BCcreti"],
    [{ metin: "ihtar", sayfa: 2 }, "?yil=0&arama=ihtar&page=2"],
    [{ sayi: "2026/907" }, "?yil=0&arama=2026%2F907"],
  ])("yilbasinda_liste_bos_kalmaz: %j", async (govde, sorgu) => {
    saatiGeriAl();
    saatiGeriAl = saatKaynaginiAyarla(() => new Date("2027-01-01T06:00:00Z"));
    const { sonuc, ag } = cagir("ara", liste({ no: 1, ...KARAR }), govde);
    expect(((await sonuc) as AramaSonucu).ogeler).toHaveLength(1);
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `https://www.barobirlik.org.tr/disiplin-kararlari${sorgu}`]]);
  });
});

test("liste yıla bölünmemiştir: yıl istenirse siteye gidilmeden reddedilir", async () => {
  const { sonuc, ag } = cagir("ara", liste({ no: 1, ...KARAR }), { yil: 2026 });
  await expect(sonuc).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "aramasiz_kaynak" });
  expect(ag.cagri).toBe(0);
});

// Kişi adı denetiminde açık ad çıktı (izin belgesi §6): metin verilmez.
// Metni açan ya da kapatan yalnız manifestin `metin` satırıdır; iki hâl de yayımlanan değere bakmadan sınanır.
const uyarlayici = (metin: "tam" | "yok") => listeBelgeAdaptoru("tbb", { ...listeAyari("tbb", manifestler)!, metin }, { kunye: kararKunyesi, isle: tbbMetni });

test("metin_yok: metin kapalıyken kararın sayfası hiç istenmez", async () => {
  const { istemci, ag } = istemciYap("tbb", belge(KARAR));
  expect(await hata(uyarlayici("yok").islemler["getir"]!(istemci, { adres: ADRES, sayi: "2026/907" }))).toEqual(["ayristirma", "metin_verilmiyor"]);
  expect(ag.cagri).toBe(0);
});

describe("tbb_belgesi", () => {
  const metinli = uyarlayici("tam");
  const getir = (yanit: Response | readonly Response[], sayi?: string) => {
    const { istemci, ag } = istemciYap("tbb", yanit);
    return { sonuc: metinli.islemler["getir"]!(istemci, { adres: ADRES, ...(sayi === undefined ? {} : { sayi }) }), ag };
  };

  test("yalnız kararın yazısı metin olur, kişisel numara maskelenir", async () => {
    const { sonuc, ag } = getir(belge(KARAR), "2026/907");
    const b = Belge.parse(await sonuc);
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", ADRES]]);
    expect(b.metin).toContain("kararının onanmasına oybirliği ile karar verildi.");
    expect(b.metin).toBe(
      "## Konu\n[…] konu\n\n## Gerekçe\n[…] Barosu Disiplin Kurulunca kınama cezası verilmesine karar verilmiştir.\nŞikâyetli […] kimlik numarası […]) eylemi Avukatlık Kanunu’nun 34. maddesine aykırıdır.\n\n" +
        "## Sonuç\nİtirazın reddine, Baro Disiplin Kurulu kararının onanmasına oybirliği ile karar verildi.",
    );
    expect([b.kunye, b.ham_b64, b.uyarilar]).toEqual([null, null, []]);
  });

  test("başka kararın sayfası verilmez; istenen numara onun esas numarası olsa da", async () => {
    expect(await hata(getir(belge({ ...KARAR, karar: "2026/908" }), "2026/907").sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(await hata(getir(belge({ ...KARAR, esas: "2026/907", karar: "2026/911" }), "2026/907").sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
  });

  test("site başka karara yönlendirirse onun metni verilmez", async () => {
    const baska = "https://www.barobirlik.org.tr/disiplin-kararlari/1";
    const { sonuc, ag } = getir([yonlendir(302, "/disiplin-kararlari/1"), belge({ ...KARAR, karar: "2026/1" })], "2026/907");
    expect(await hata(sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(ag.istekler.map((i) => i.url)).toEqual([ADRES, baska]); // yönlendirme izlendi: metni durduran, sayfadaki numaradır
    const ayni = getir([yonlendir(302, "/disiplin-kararlari/1"), belge(KARAR)], "2026/907");
    expect(((await ayni.sonuc) as Belge).metin).toContain("kararının onanmasına oybirliği ile karar verildi.");
  });

  test("karar numarası yazmayan sayfa doğrulanamaz, numara sorulmasa da", async () => {
    const numarasiz = (): Response => belge(KARAR, { ozet: false, kunye: false });
    expect(await hata(getir(numarasiz(), "2026/907").sonuc)).toEqual(["ayristirma_kaymasi", "kimlik_dogrulanamadi"]);
    expect(await hata(getir(numarasiz()).sonuc)).toEqual(["ayristirma_kaymasi", "kimlik_dogrulanamadi"]);
    expect(((await getir(belge(KARAR)).sonuc) as Belge).metin).toContain("kararının onanmasına oybirliği ile karar verildi.");
  });

  // Sayfa künyeyi iki kez yazar; ilkinin (ekranda görünmeyen özetin) ardından konunun tamamı gelir ve `Karar No` satırını aşağı iter.
  test("uzun konu numarayı saklamaz", async () => {
    expect(((await getir(belge({ ...KARAR, konu: uzunKonu(1500) }), "2026/907").sonuc) as Belge).metin).toContain("kararının onanmasına oybirliği ile karar verildi.");
    expect(await hata(getir(belge({ ...KARAR, karar: "2026/908", konu: uzunKonu(1500) }), "2026/907").sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
  });

  test("konuda anılan başka kararın numarası belgenin sanılmaz", async () => {
    const anan = { ...KARAR, konu: "Karar No: 2019/77 sayılı örnek kararın anıldığı konu" };
    for (const ek of [{}, { ozet: false }, { kunye: false }]) {
      expect(((await getir(belge(anan, ek), "2026/907").sonuc) as Belge).metin, JSON.stringify(ek)).toContain("kararının onanmasına oybirliği ile karar verildi.");
      expect(await hata(getir(belge(anan, ek), "2019/77").sonuc), JSON.stringify(ek)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    }
  });
});

describe("tbbBolumleri", () => {
  const kur = (...govde: string[]): string => ["Örnek Disiplin Kurulu Kararı", "Karar No : 2026/907", "Konu: Örnek konu", ...govde].join("\n");
  const bol = (metin: string): Record<string, string> => Object.fromEntries(tbbBolumleri(metin));

  test("gerekçe baronun kararından başlar: itirazın, şikâyetin ve savunmanın anlatımı verilmez", () => {
    const anlatim = [ITIRAZ, "Şikâyetçi Uydurmaad, Baro Disiplin Kuruluna başvurmuştur.", "Savunmada Baro Disiplin Kurulu kararı anılmıştır."];
    expect(bol(kur(...anlatim, BARO, GEREKCE, GEREGI, SONUC))).toEqual({ Konu: "Örnek konu", Gerekçe: `${BARO}\n${GEREKCE}`, Sonuç: SONUC });
  });

  test("kopyalama uyarısı taşıyan kararın metni verilmez", () => {
    const metin = kur(BARO, GEREKCE, GEREGI, SONUC, "Bu kararın izinsiz çoğaltılması ve", "dağıtılması yasaktır.");
    expect(() => tbbMetni(metin, { sayi: "2026/907" })).toThrow(expect.objectContaining({ sebep: "pdf_donusturulemedi", ayrinti: KOPYA_YASAGI }));
    expect(okunamadiNotu(KOPYA_YASAGI)).toBe(KOPYA_NOTU);
  });

  test.each<[string, string[], string]>([
    ["sonucun tamamı", [`Gereği düşünüldü: ${SONUC}`], SONUC],
    ["sonucun başı", ["GEREĞİ GÖRÜŞÜLÜP DÜŞÜNÜLDÜ; İtirazın kabulüne, kınama cezasının kaldırılmasına,", "oybirliği ile karar verildi."], "İtirazın kabulüne, kınama cezasının kaldırılmasına,\noybirliği ile karar verildi."],
  ])("«Gereği düşünüldü» satırındaki sonuç atılmaz: %s", (_ad, son, beklenen) => {
    expect(bol(kur(BARO, GEREKCE, ...son))["Sonuç"]).toBe(beklenen);
  });

  describe("«Gereği düşünüldü» yazmayan eski karar", () => {
    const ANLATIM = "Şikâyetli avukat hakkında, örnek iddiayla kovuşturma açılmıştır.";
    const ESKI_BARO = "Baro Disiplin Kurulu, eylemin disiplin suçu olduğuna karar vermiştir.";
    const ESKI_SONUC = "Sonuç olarak, itirazın kabulü ile kararın kaldırılmasına oybirliği ile karar verildi.";

    const ESKI_ITIRAZ = "Baro Disiplin Kurulu kararına karşı şikâyetli, örnek savunmayla itiraz etmiştir.";
    const INCELEME = "Dosyanın incelenmesinden örnek gerekçe.";

    test("gerekçe kurulun incelemesinden başlar, sonuç son «Sonuç olarak» satırıdır; taraf anlatımı verilmez", () => {
      const b = bol(kur(ANLATIM, ESKI_BARO, ESKI_ITIRAZ, INCELEME, "Sonuç olarak eylem sabittir.", ESKI_SONUC));
      expect(b).toEqual({ Konu: "Örnek konu", Gerekçe: `${INCELEME}\nSonuç olarak eylem sabittir.`, Sonuç: ESKI_SONUC });
    });

    test("«Gereği düşünüldü» varsa «Sonuç olarak» gerekçede kalır", () => {
      const b = bol(kur(ESKI_BARO, "Gereği düşünüldü:", ESKI_SONUC));
      expect([b["Gerekçe"], b["Sonuç"]]).toEqual([ESKI_BARO, ESKI_SONUC]);
    });

    test.each([
      ["kurulun incelemesi bulunamazsa metin verilmez", [ESKI_SONUC]],
      ["karar sözü olmayan satır sonuç sayılmaz", [INCELEME, "Sonuç olarak dosya incelendi."]],
      ["satır ortasındaki söz sonuç değildir", [INCELEME, "Kurul sonuç olarak itirazın reddine oybirliği ile karar verdi."]],
      ["ardından gerekçe süren satır sonuç değildir", [INCELEME, ESKI_SONUC, ...Array.from({ length: 4 }, () => "Örnek gerekçe sürüyor.")]],
      ["tarafın istemi sonuç değildir", [INCELEME, "Sonuç olarak kararın kaldırılmasını talep etmiştir."]],
      ["karşı oyun cümlesi sonuç değildir", [INCELEME, "Sonuç olarak itirazın reddi gerektiğinden oyçokluğu ile verilen karara katılmıyorum."]],
      ["«karşıyım» da karşı oydur", [INCELEME, "Sonuç olarak oyçokluğu ile verilen ret kararına karşıyım."]],
      ["«Dosya incelenmeden» kurulun incelemesi değildir", ["Dosya incelenmeden karar verildiğini ileri sürmüştür.", ESKI_SONUC]],
    ])("%s", (_ad, son) => {
      expect(() => bol(kur(ESKI_BARO, ESKI_ITIRAZ, ...son))).toThrow(expect.objectContaining({ ayrinti: "bolumler_okunamadi" }));
    });
  });

  test("baro kararını anan satır yoksa gerekçe konudan sonra başlar", () => {
    expect(bol(kur(GEREKCE, GEREGI, SONUC))["Gerekçe"]).toBe(GEREKCE);
  });

  test.each<[string, string]>([
    ["«Gereği düşünüldü» yok", kur(BARO, GEREKCE, SONUC)],
    ["ardında sonuç yok", kur(BARO, GEREKCE, GEREGI)],
    ["ardında yalnız imza var", kur(BARO, GEREKCE, GEREGI, "Başkan", "Uydurmaad Örneksoy")],
    ["konu yok", kur(BARO, GEREKCE, GEREGI, SONUC).replace("Konu: ", "")],
  ])("%s: metin verilmez", (_ad, metin) => {
    expect(() => tbbMetni(metin, { sayi: "2026/907" })).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "bolumler_okunamadi" }));
  });
});

describe("tbbMetni", () => {
  const metin = (onceki: string, etiket = "Karar No : 2026/907"): string => `${onceki}${etiket}\nKonu: Örnek konu\nGereği düşünüldü:\nİtirazın reddine karar verildi.`;

  test("numara ilk 1.000 karakterde aranır", () => {
    expect(tbbMetni(metin("x".repeat(900) + " "), { sayi: "2026/907" })).toContain("İtirazın reddine karar verildi.");
    expect(() => tbbMetni(metin("x".repeat(1000) + " "), { sayi: "2026/907" })).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" }));
  });

  test("numaranın ortasına düşen sınır onu kısaltmaz", () => {
    // Metin 1.000. karakterde kesilseydi `2026/90` okunur, doğru karar «başka karar» diye reddedilirdi.
    expect(tbbMetni(metin("x".repeat(981) + " "), { sayi: "2026/907" })).toContain("İtirazın reddine karar verildi.");
  });

  test("ilk karar numarası okunamıyorsa konuda anılan numara belgenin sanılmaz", () => {
    for (const bas of ["Karar No: 2020-5 ", "Karar numarası: yok. ", "Karar No: "]) {
      for (const sayi of ["2026/907", null]) {
        expect(() => tbbMetni(metin(bas, "Konu: Karar No: 2026/907 sayılı örnek karar"), { sayi }), bas).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" }));
      }
    }
  });

  test("künyeden önceki benzer söz karar numarası değildir", () => {
    expect(tbbMetni(metin("Karar notları ve karar normu. ", "Karar No : 2026/907"), { sayi: "2026/907" })).toContain("İtirazın reddine karar verildi.");
  });

  test.each(["Karar No : 2026/907", "Karar No: 2026/907", "KARAR NO: 2026/0907", "Karar numarası: 2026/907."])("numaranın yazımı: %s", (etiket) => {
    expect(tbbMetni(metin("Esas No : 2026/115 ", etiket), { sayi: "2026/907" })).toContain("İtirazın reddine karar verildi.");
  });
});
