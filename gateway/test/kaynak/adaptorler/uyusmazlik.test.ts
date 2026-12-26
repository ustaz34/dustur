// Uyuşmazlık Mahkemesi uyarlayıcısı (`src/kaynak/adaptorler/uyusmazlik.ts`): liste, form araması, belge. Sayfa ve belgeler sentetiktir (düzeni kayıtlı sayfanınki gibi, numaralar uydurma); ağ yok.

import { describe, expect, test } from "vitest";

import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { erisimKodsuz, uyusmazlikAdaptoru } from "../../../src/kaynak/adaptorler/uyusmazlik";
import { belgeMetni } from "../../../src/kaynak/belge-metni";
import type { AramaSonucu, Belge } from "../../../src/tipler";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { pdfKur, type Sayfa } from "../pdf-kur";
import { bayt, bos, html, istemciYap, yonlendir, type SahteIsleyici } from "../yardimci";

const SITE = "https://kararlar.uyusmazlik.gov.tr/";
/** `+`, `/` ve `=` form gövdesinde kodlanmazsa sunucu durumu okuyamaz. */
const GIZLI: Readonly<Record<string, string>> = { __VIEWSTATE: "dDwx+Mj/Mz==", __VIEWSTATEGENERATOR: "AB12CD34", __EVENTVALIDATION: "eV+9/a=" };

type Satir = readonly [esas: string, karar: string, tarih: string, dosya?: string];
const satirYaz = ([esas, karar, tarih, dosya = `Uploads/${esas.replace("/", "-")}.pdf`]: Satir): string =>
  `<tr>\n<td>${esas}</td><td>${karar}</td><td>${tarih}</td><td>\n <a href='${dosya}' class="grid-link" target="_blank">Görüntüle</a>\n |\n <a href='${dosya}' download class="grid-link">İndir</a>\n</td>\n</tr>`;
const SAYFALAMA = `<tr class="simple-pager" align="center"><td colspan="4"><table><tr><td class="current-page"><span>1</span></td><td><a href="javascript:__doPostBack(&#39;GridView1&#39;,&#39;Page$2&#39;)">2</a></td></tr></table></td></tr>`;

function sayfa(satirlar: readonly Satir[], o: { sayfalama?: boolean; gizli?: Readonly<Record<string, string>>; durum?: string; disi?: string } = {}): string {
  const gizli = Object.entries(o.gizli ?? GIZLI).map(([ad, deger]) => `<input type="hidden" name="${ad}" id="${ad}" value="${deger}" />`);
  const tablo = `<table class="grid-view" id="GridView1"><tr><th scope="col"><a href="javascript:__doPostBack(&#39;GridView1&#39;,&#39;Sort$EsasNo&#39;)">Esas Numarası</a></th><th scope="col">Karar Numarası</th><th scope="col">Karar Tarihi</th><th scope="col">İşlemler</th></tr>${satirlar.map(satirYaz).join("")}${o.sayfalama === true ? SAYFALAMA : ""}</table>`;
  return `<!DOCTYPE html><html><head><title>Karar Arama</title></head><body><form method="post" action="./" id="form1">${gizli.join("\n")}<input name="txtSearch" type="text" maxlength="255" /><span id="lblSearchStatus">${o.durum ?? ""}</span>${satirlar.length === 0 ? "" : tablo}</form><div id="howToUseModal">Nasıl Kullanılır? ${o.disi ?? ""}</div></body></html>`;
}
const satirlar = (n: number, bas = 900): Satir[] => Array.from({ length: n }, (_, i) => [`2026/${bas - i}`, `2026/${bas - 100 - i}`, "03/02/2026"]);

async function ara(yanit: SahteIsleyici | Response, govde: Record<string, unknown> = {}) {
  const t = istemciYap("uyusmazlik", yanit);
  const sonuc = (await uyusmazlikAdaptoru.islemler["ara"]!(t.istemci, govde)) as AramaSonucu;
  return { ...t, sonuc };
}
/** GET'e dolu liste, POST'a `yanit`. */
const arama = (yanit: string): SahteIsleyici => ({ yontem }) => html(yontem === "GET" ? sayfa(satirlar(20), { sayfalama: true }) : yanit);
const formu = (govde: Uint8Array | null): Record<string, string> => Object.fromEntries(new URLSearchParams(new TextDecoder().decode(govde!)));
const numaralar = (s: AramaSonucu): string[] => s.ogeler.map((o) => (o.tip === "karar" ? o.esas_no : "?"));

describe("liste_ve_arama", () => {
  test("liste tek GET'tir: 20 satır, 20 karar; ardı olduğundan sonuc_tavani_kesildi", async () => {
    const { sonuc, ag } = await ara(html(sayfa(satirlar(20), { sayfalama: true })));
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", SITE]]);
    expect(sonuc.ogeler).toHaveLength(20);
    expect(sonuc).toMatchObject({ toplam: 20, uyarilar: ["sonuc_tavani_kesildi"] });
    expect(sonuc.ogeler[0]).toMatchObject({
      tip: "karar",
      kaynak: "uyusmazlik",
      kimlik: "uyusmazlik:2026-900:2026-800",
      tur: "UYUSMAZLIK_KARARI",
      mahkeme: "Uyuşmazlık Mahkemesi",
      daire: null,
      esas_no: "2026/900",
      karar_no: "2026/800",
      karar_tarihi: "2026-02-03",
      resmi_link: `${SITE}Uploads/2026-900.pdf`,
      tr_uri: null,
    });
  });

  test("kanarya: dolu liste sağlıklıdır, beklenen alanlar gerçekten doldurulanlardır", async () => {
    const { sonuc } = await ara(html(sayfa(satirlar(20), { sayfalama: true })));
    const alanlar = uyusmazlikAdaptoru.kanaryaAlanlari!({});
    expect(alanlar).toEqual(turetilenAlanlar(sonuc));
    expect(kanaryaSonucuNedenli("uyusmazlik", 20, { tamam: true, veri: sonuc }, 0, alanlar)).toMatchObject({ neden: null, sonuc: { durum: "saglikli" } });
  });

  test.each([
    ["metin", "görev, yargı yolu", "All"],
    ["esas_no", "2026/701", "EsasNo"],
    ["karar_no", "2026/601", "KararNo"],
  ])("%s: önce GET, 5 sn sonra POST; gövdede üç gizli alan, sorgu ve kapsam (%s → %s)", async (alan, deger, kapsam) => {
    const { sonuc, ag, saat } = await ara(arama(sayfa([["2026/701", "2026/601", "05/08/2026"]])), { [alan]: deger });
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", SITE], ["POST", SITE]]);
    expect(ag.istekler[1]!.basliklar.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(formu(ag.istekler[1]!.govde)).toEqual({ ...GIZLI, txtSearch: deger, btnSearch: "Ara", rblSearchScope: kapsam });
    expect(saat.bekler).toEqual([5000]);
    expect(numaralar(sonuc)).toEqual(["2026/701"]);
    expect(sonuc).toMatchObject({ toplam: 1, uyarilar: [] });
  });

  test("sayfalama varsa satır az da olsa sonuç kesiktir", async () => {
    expect((await ara(arama(sayfa(satirlar(5), { sayfalama: true })), { metin: "görev" })).sonuc).toMatchObject({ toplam: 5, uyarilar: ["sonuc_tavani_kesildi"] });
    expect((await ara(arama(sayfa(satirlar(5))), { metin: "görev" })).sonuc).toMatchObject({ toplam: 5, uyarilar: [] });
  });
});

describe("numara araması yalnız istenen numarayı döndürür", () => {
  // Sitenin numarayı tam mı, içinde geçiyor mu diye aradığı ölçülmedi: `2026/851` ararken `2026/8510` gelirse başka karardır.
  test.each([
    ["esas_no", "2026/851", [["2026/8510", "2026/3", "03/02/2026"], ["2026/851", "2026/4", "03/02/2026"]], ["2026/851"]],
    ["karar_no", "2026/4", [["2026/8510", "2026/40", "03/02/2026"], ["2026/851", "2026/4", "03/02/2026"]], ["2026/851"]],
    ["esas_no", "2026/851", [["2026/8510", "2026/851", "03/02/2026"]], []],
  ] as [string, string, Satir[], string[]][])("%s %s", async (alan, deger, donen, beklenen) => {
    const { sonuc } = await ara(arama(sayfa(donen)), { [alan]: deger });
    expect(numaralar(sonuc)).toEqual(beklenen);
    expect(sonuc).toMatchObject({ toplam: beklenen.length, uyarilar: [] });
  });

  test("dolu sayfada numara bulunsa da bulunmasa da ardına bakılmadığı söylenir", async () => {
    const dolu = sayfa(satirlar(20), { sayfalama: true });
    expect((await ara(arama(dolu), { esas_no: "2026/9" })).sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: ["istemci_tarafi_suzme"] });
    expect((await ara(arama(dolu), { esas_no: "2026/900" })).sonuc).toMatchObject({ toplam: 1, uyarilar: ["istemci_tarafi_suzme"] });
    expect((await ara(arama(sayfa(satirlar(19))), { esas_no: "2026/900" })).sonuc).toMatchObject({ toplam: 1, uyarilar: [] });
  });
});

// Site aramayı işlemezse liste sayfasını verir: son kararlar, konuyla ilgisi olmadan «sonuç» gibi görünür.
describe("süzülmemiş liste aranmış gibi dönmez", () => {
  const LISTE = satirlar(20);
  const ayni = sayfa(LISTE, { sayfalama: true });
  const UYGULANMADI = ["ayristirma_kaymasi_olasi", "filtre_yok_sayildi", "sonuc_tavani_kesildi"];
  const uyarilar = async (metin: string, yanit = ayni): Promise<string[]> => [...(await ara(arama(yanit), { metin })).sonuc.uyarilar].sort();

  test.each([301, 302, 303, 307, 308])("arama %i ile listeye yönlendirilirse hatadır, liste okunmaz", async (kod) => {
    const t = istemciYap("uyusmazlik", ({ yontem }) => (yontem === "GET" ? html(ayni) : yonlendir(kod, "/")));
    await expect(uyusmazlikAdaptoru.islemler["ara"]!(t.istemci, { metin: "görev" })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "cok_fazla_yonlendirme" });
    expect(t.ag.istekler.map((i) => i.yontem)).toEqual(["GET", "POST"]);
  });

  test("az önceki listenin aynısı dönerse aramanın uygulanmamış olabileceği söylenir", async () => {
    expect(await uyarilar("görev")).toEqual(UYGULANMADI);
    // Bir sözcüğün (yıl) her satırda geçmesi öbürünün arandığını göstermez; numaranın tek satırda geçmesi de.
    expect(await uyarilar("görev, 2026")).toEqual(UYGULANMADI);
    expect(await uyarilar("2026/900")).toEqual(UYGULANMADI);
  });

  test("liste değiştiyse ya da her satır aranan sözlerin hepsini kendisi taşıyorsa uyarı yoktur", async () => {
    expect(await uyarilar("görev", sayfa(satirlar(20, 899), { sayfalama: true }))).toEqual(["sonuc_tavani_kesildi"]);
    expect(await uyarilar("görev", sayfa(LISTE.slice(0, 3)))).toEqual([]);
    expect(await uyarilar("2026")).toEqual(["sonuc_tavani_kesildi"]);
  });

  test("numara aramasında kısa liste aynen dönerse istenen numaranın yokluğu kanıt değildir", async () => {
    const { sonuc } = await ara(html(sayfa(satirlar(5))), { esas_no: "2026/3" });
    expect(sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: ["istemci_tarafi_suzme"] });
  });
});

describe("form_durumu_okunamazsa_yok_denmez", () => {
  test.each(Object.keys(GIZLI).flatMap((ad) => [[ad, "yok"], [ad, "boş"]]))("%s %s: POST atılmaz", async (ad, hal) => {
    const gizli = hal === "boş" ? { ...GIZLI, [ad]: "" } : Object.fromEntries(Object.entries(GIZLI).filter(([k]) => k !== ad));
    const t = istemciYap("uyusmazlik", html(sayfa(satirlar(20), { gizli })));
    await expect(uyusmazlikAdaptoru.islemler["ara"]!(t.istemci, { metin: "görev" })).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "form_durumu_yok" });
    expect(t.ag.istekler.map((i) => i.yontem)).toEqual(["GET"]);
  });

  test("arama yanıtında tablo yoksa: site «bulunamadı» diyorsa 0 sonuç, demiyorsa kayma olasıdır", async () => {
    expect((await ara(arama(sayfa([], { durum: "Kayıt bulunamadı." })), { metin: "görev" })).sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: [] });
    expect((await ara(arama(sayfa([])), { metin: "görev" })).sonuc).toMatchObject({ ogeler: [], toplam: 0, uyarilar: ["ayristirma_kaymasi_olasi"] });
    // Söz yalnız formun içindeyse aramanın sonucudur; yardım metninde ya da hata sayfasında geçmesi bir şey söylemez.
    expect((await ara(arama(sayfa([], { disi: "Sonuç bulunamadı ise sözcüğü değiştirin." })), { metin: "görev" })).sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    // Site aranan sözü kutuda geri yazar.
    const kutuda = sayfa([]).replace('maxlength="255" />', 'maxlength="255" value="bulunamadı" />');
    expect(kutuda).toContain('value="bulunamadı"');
    expect((await ara(arama(kutuda), { metin: "bulunamadı" })).sonuc.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test.each([["boş gövde", ""], ["hata sayfası", "<html><body>Sayfa bulunamadı</body></html>"], ["bakım sayfası", "<html><body><h1>Bakım</h1></body></html>"]])("arama formu olmayan yanıt (%s) sonuç değildir, hatadır", async (_ad, yanit) => {
    await expect(ara(arama(yanit), { metin: "görev" })).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "arama_formu_yok" });
  });

  test("yarıda kesilen sayfa tam sayılmaz", async () => {
    const tam = sayfa(satirlar(5, 700));
    const kesik = tam.slice(0, tam.indexOf("<tr>\n<td>2026/697"));
    for (const sonuc of [(await ara(arama(kesik), { metin: "görev" })).sonuc, (await ara(html(kesik))).sonuc]) expect(sonuc).toMatchObject({ toplam: 3, uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("satırı ya da belge bağlantısı olan ama hiçbir kararı okunamayan sayfa ve boş liste hatadır", async () => {
    const bozuk = sayfa(satirlar(3)).replaceAll("<td>2026/", "<td>E. 2026/");
    const tablosuz = `<ul>${satirlar(3).map(([esas]) => `<li>${esas} <a href='Uploads/${esas.replace("/", "-")}.pdf'>Görüntüle</a></li>`).join("")}</ul>`;
    for (const s of [bozuk, bozuk.replaceAll(/Uploads\/[^']*/g, "Default?x=1"), sayfa([]).replace("</form>", `${tablosuz}</form>`)]) await expect(ara(arama(s), { metin: "görev" })).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_ogeleri_okunamadi" });
    await expect(ara(html(sayfa([])))).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "liste_bos" });
  });
});

describe("satırlar", () => {
  test("yazmayan karar numarası null'dır; okunamayan numara ve tarih null olur, kayma söylenir", async () => {
    const oku = async (s: Satir): Promise<unknown[]> => {
      const { sonuc } = await ara(html(sayfa([s])));
      const o = sonuc.ogeler[0] as { karar_no: unknown; karar_tarihi: unknown };
      return [o.karar_no, o.karar_tarihi, sonuc.uyarilar];
    };
    expect(await oku(["2026/7", "&nbsp;", ""])).toEqual([null, null, []]);
    expect(await oku(["2026/7", "K-7", "03/02/2026"])).toEqual([null, "2026-02-03", ["ayristirma_kaymasi_olasi"]]);
    expect(await oku(["2026/7", "2026/8", "31/02/2026"])).toEqual(["2026/8", null, ["ayristirma_kaymasi_olasi"]]);
    expect(await oku(["2026/7", "2026/8", "Eylül"])).toEqual(["2026/8", null, ["ayristirma_kaymasi_olasi"]]);
  });

  test("esas numarası okunamayan satır atlanır, komşusu kalır, kayma söylenir", async () => {
    for (const dosya of ["Uploads/x.pdf", "Default?x=1"]) {
      const { sonuc } = await ara(html(sayfa([["-", "2026/8", "03/02/2026", dosya], ["2026/6", "2026/9", "03/02/2026"]])));
      expect(numaralar(sonuc), dosya).toEqual(["2026/6"]);
      expect(sonuc, dosya).toMatchObject({ toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
    }
  });

  test("tablonun dışında kalan belge kayıp satırdır: okunan satırlar kalır, kayma söylenir", async () => {
    const { sonuc } = await ara(html(sayfa([["2026/7", "2026/8", "03/02/2026"]]).replace("</form>", "<a href='Uploads/2026-6.pdf'>Görüntüle</a></form>")));
    expect(sonuc).toMatchObject({ toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
  });

  test("numara sayı olarak okunur: 2026/0851 ile 2026/851 aynı karardır", async () => {
    const { sonuc } = await ara(html(sayfa([["2026/0851", "2026/008", "03/02/2026"]])));
    expect(sonuc.ogeler[0]).toMatchObject({ kimlik: "uyusmazlik:2026-851:2026-8", esas_no: "2026/851", karar_no: "2026/8", resmi_link: `${SITE}Uploads/2026-0851.pdf` });
  });

  test("bağlantı satırın yazdığıdır; sitenin belgesine benzemeyen bağlantı yerine esas numarasından kurulan adres verilir", async () => {
    const link = async (dosya: string): Promise<string> => ((await ara(html(sayfa([["2026/7", "2026/8", "03/02/2026", dosya]])))).sonuc.ogeler[0] as { resmi_link: string }).resmi_link;
    expect(await link("Uploads/2026-7-1.pdf")).toBe(`${SITE}Uploads/2026-7-1.pdf`);
    // Belgenin adresi yalnız yoldur: sitenin eklediği kod, parça ve kullanıcı bilgisi yanıta girmez.
    for (const ek of ["?kod=aB3dE5f", "?kod=aB3dE5f&amp;t=1#sayfa=2", "#kod=aB3dE5f"]) expect(await link(`Uploads/2026-7.pdf${ek}`), ek).toBe(`${SITE}Uploads/2026-7.pdf`);
    expect(await link("https://ad:parola@kararlar.uyusmazlik.gov.tr/Uploads/2026-7.pdf")).toBe(`${SITE}Uploads/2026-7.pdf`);
    for (const dosya of ["https://baska.example.com/Uploads/2026-7.pdf", "javascript:void(0)", "Default?x=1"]) expect(await link(dosya), dosya).toBe(`${SITE}Uploads/2026-7.pdf`);
  });

  test("aynı esas numarası iki kararda: ikisi de kalır, eslesme_belirsiz", async () => {
    const { sonuc } = await ara(html(sayfa([["2026/7", "2026/8", "03/02/2026"], ["2026/7", "2026/9", "04/02/2026"]])));
    expect(sonuc).toMatchObject({ toplam: 2, uyarilar: ["eslesme_belirsiz"] });
  });
});

describe("belge_kimligi", () => {
  const yaz = (metinler: readonly string[]): Sayfa => ({ metin: metinler.map((t, i) => [40, 800 - 20 * i, t] as const) });
  const BASLIK = ["T.C.", "UYUŞMAZLIK MAHKEMESİ", "ESAS NO : 2026/8510", "KARAR NO : 2026/8478", "KARAR TR : 03/02/2026", "ÖZET: Tazminat davası.", "K A R A R", "Davacı : A. B."];
  /** Metnin verilmesi için gereken bölümler. */
  const BOLUMLER = ["I. DAVA KONUSU OLAY", "Davacı tazminat istemiyle dava açmıştır.", "II. İNCELEME VE GEREKÇE", "Davanın çözümünde adli yargı görevlidir.", "III. HÜKÜM", "Başvurunun reddine KESİN OLARAK karar verildi.", "Başkan Uydurmaad Örneksoy"];
  const degis = (eski: string, yeni: string): string[] => [...BASLIK, ...BOLUMLER].map((s) => (s === eski ? yeni : s)).filter((s) => s !== "");
  const getir = async (yanit: Response, esas_no = "2026/8510") => {
    const t = istemciYap("uyusmazlik", yanit);
    return { ...t, belge: (await uyusmazlikAdaptoru.islemler["getir"]!(t.istemci, { esas_no })) as Belge };
  };

  test("adres esas numarasından kurulur, tek istektir; künye belgenin başından okunur, ham bayt dönmez", async () => {
    const { belge, ag } = await getir(bayt(pdfKur([yaz([...BASLIK, ...BOLUMLER])])));
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", `${SITE}Uploads/2026-8510.pdf`]]);
    expect(belge).toMatchObject({
      mime: "application/pdf",
      ham_b64: null,
      uyarilar: [],
      kunye: { kimlik: "uyusmazlik:2026-8510:2026-8478", esas_no: "2026/8510", karar_no: "2026/8478", karar_tarihi: "2026-02-03", mahkeme: "Uyuşmazlık Mahkemesi", daire: null, tr_uri: null, resmi_link: `${SITE}Uploads/2026-8510.pdf` },
    });
    expect(belge.metin).toBe(
      "## Özet\nTazminat davası.\n\n## Olay\nDavacı tazminat istemiyle dava açmıştır.\n\n## İnceleme ve gerekçe\nDavanın çözümünde adli yargı görevlidir.\n\n## Sonuç\nBaşvurunun reddine KESİN OLARAK karar verildi.",
    );
  });

  test("bölümleri ayrılamayan belgenin metni verilmez; bir sayfası resimse resimden denir", async () => {
    await expect(getir(bayt(pdfKur([yaz(BASLIK)])))).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "bolumler_okunamadi" });
    await expect(getir(bayt(pdfKur([yaz(BASLIK), { resimler: [["Govde", 40, 60, 515, 700]] }], { Govde: { en: 1700, boy: 2300 } })))).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "metin_resimde_olabilir" });
  });

  test("bağlantı başka bir esasın dosyasıysa kayma söylenir; sıfırla ya da ekle yazılmış kendi dosyası söylenmez", async () => {
    const uyarilari = async (dosya: string): Promise<string[]> => (await ara(html(sayfa([["2026/7", "2026/8", "03/02/2026", dosya]])))).sonuc.uyarilar;
    for (const dosya of ["Uploads/2026-7.pdf", "Uploads/2026-007.pdf", "Uploads/2026-7-1.pdf", "Uploads/2026-7_ek.pdf"]) expect(await uyarilari(dosya), dosya).toEqual([]);
    for (const dosya of ["Uploads/2025-111.pdf", "Uploads/2026-71.pdf", "Uploads/x.pdf"]) expect(await uyarilari(dosya), dosya).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("karar numarası okunamayan satırın kimliği yalnız esası taşır", async () => {
    const { sonuc } = await ara(html(sayfa([["2026/7", "K-8", "03/02/2026"], ["2026/6", "", "03/02/2026"]])));
    expect(sonuc.ogeler.map((o) => (o.tip === "karar" ? [o.kimlik, o.karar_no] : []))).toEqual([["uyusmazlik:2026-7", null], ["uyusmazlik:2026-6", null]]);
  });

  test("belge başka bir esasın kararıysa kimlik_uyusmazligi", async () => {
    await expect(getir(bayt(pdfKur([yaz(degis("ESAS NO : 2026/8510", "ESAS NO : 2026/8511"))])))).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" });
    await expect(getir(bayt(pdfKur([yaz(BASLIK)])), "2026/851")).rejects.toMatchObject({ ayrinti: "kimlik_uyusmazligi" });
  });

  test("404 http_404'tür; PDF yerine gelen sayfa belge sayılmaz", async () => {
    await expect(getir(bos(404))).rejects.toMatchObject({ sebep: "http_404" });
    await expect(getir(html("<!DOCTYPE html><html><body>Oturum</body></html>"))).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "belge_html" });
  });

  test("başlığı okunamayan belge ancak istenen numarayı taşıyorsa ve belirsizliği söylenerek verilir; okunamayan künye alanı null'dır", async () => {
    const etiketsiz = [...degis("ESAS NO : 2026/8510", ""), "2026/8510 esas sayılı dosyada"];
    expect((await getir(bayt(pdfKur([yaz(etiketsiz)])))).belge).toMatchObject({ uyarilar: ["eslesme_belirsiz"], kunye: { kimlik: "uyusmazlik:2026-8510:2026-8478", karar_no: "2026/8478" } });
    await expect(getir(bayt(pdfKur([yaz(degis("ESAS NO : 2026/8510", ""))])))).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "kimlik_dogrulanamadi" });
    const { belge } = await getir(bayt(pdfKur([yaz([...BASLIK, ...BOLUMLER].filter((s) => !s.startsWith("KARAR ")))])));
    expect(belge.kunye).toMatchObject({ karar_no: null, karar_tarihi: null });
  });

  test("gövdede anılan başka dosyanın numarası künyeye geçmez", async () => {
    const govde = [...BASLIK.filter((s) => !s.startsWith("KARAR ")), ...BOLUMLER.slice(0, 4), ...Array.from({ length: 12 }, () => "Örnek gerekçe satırı, yalnız yer tutar."), "KARAR NO : 2019/1", "KARAR TR : 01/02/2019", ...BOLUMLER.slice(4)];
    expect((await getir(bayt(pdfKur([yaz(govde)])))).belge.kunye).toMatchObject({ karar_no: null, karar_tarihi: null });
  });

  test("birlikte görülen dosyaların her birinin numarasıyla açılır", async () => {
    const { belge } = await getir(bayt(pdfKur([yaz(degis("ESAS NO : 2026/8510", "ESAS NO : 2026/8509, 2026/8510"))])));
    expect(belge.kunye).toMatchObject({ kimlik: "uyusmazlik:2026-8510:2026-8478", esas_no: "2026/8510" });
  });

  test("taranmış belge: metin resimde kalmıştır; bir sayfası resim olan belge uyarı taşır", async () => {
    const resim = { Govde: { en: 1700, boy: 2300 } };
    const resimli: Sayfa = { resimler: [["Govde", 40, 60, 515, 700]] };
    await expect(getir(bayt(pdfKur([resimli], resim)))).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "metin_resimde_olabilir" });
    await expect(getir(bayt(pdfKur([yaz(["T.C."]), resimli], resim)))).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "numara_resimde_olabilir" });
    expect((await getir(bayt(pdfKur([yaz([...BASLIK, ...BOLUMLER]), resimli], resim)))).belge.uyarilar).toEqual(["govde_resim_olabilir"]);
  });

  test("kişisel numara da kişi adı da verilmez", async () => {
    const { belge } = await getir(bayt(pdfKur([yaz(degis("Davacı tazminat istemiyle dava açmıştır.", "Davacı Uydurmaad Örneksoy (T.C. Kimlik No: 10000000146) dava açmıştır."))])));
    expect(belge.metin).toMatch(/## Olay\nDavacı \[…\].* dava açmıştır\./u);
    expect(belge.metin).not.toMatch(/uydurmaad|örneksoy|10000000146/iu);
  });

  // Kod uydurmadır; biçimi ölçülendir (on kararın 73 sayfasında 7-7-7-6 harf ve "=").
  describe("UYAP erişim kodu metinden atılır", () => {
    const KOD = "aB3dE5f - gH/jK9m - nP+qR3s - tU5vW7=";
    const BAS = "UYAP Bilişim Sistemindeki bu dokümana http://vatandas.uyap.gov.tr adresinden";
    const SATIR = `${BAS} ${KOD} ile erişebilirsiniz.`;
    const GOVDE = ["Dava dosyası UYAP", "kayıtları ile gönderilmiştir. UYAP üzerinden", "gelen belgeye göre bu dokümana itiraz edilmiştir."];
    /** Sayfa geniştir: PDF.js sayfadan taşan harfi vermez. */
    const pdf = (...sayfalar: (readonly string[])[]): Response => bayt(pdfKur(sayfalar.map((s) => ({ ...yaz(s), boy: [1200, 842] }))));
    /** Süzgeçten önceki metin: yalnız kod cümlesinin atıldığı hâl. */
    const metni = async (...sayfalar: (readonly string[])[]): Promise<string> => erisimKodsuz((await belgeMetni(new Uint8Array(await pdf(...sayfalar).arrayBuffer()), [])).metin);

    test("her sayfadaki satır gider, başka hiçbir satır değişmez", async () => {
      const kodsuz = await metni(["1", ...BASLIK], ["2", ...GOVDE], ["3", "Son satır."]);
      expect(await metni(["1", SATIR, ...BASLIK], ["2", "Örnek", SATIR, ...GOVDE], ["3", "Son satır.", SATIR])).toBe(kodsuz.replace("2\n", "2\nÖrnek\n"));
      expect(kodsuz).toContain(GOVDE.join("\n")); // kararın kendi UYAP cümlesi durur
    });

    test.each<[string, string[]]>([
      ["kod sonraki satıra taşmış", [`${BAS} aB3dE5f - gH/jK9m -`, "nP+qR3s - tU5vW7= ile erişebilirsiniz."]],
      ["kodun parçası ortadan bölünmüş", [`${BAS} aB3dE5f - gH/j`, "K9m - nP+qR3s - tU5vW7=", "ile erişebilirsiniz."]],
      ["kodun içine boşluk girmiş", [`${BAS} aB3 dE5f-gH/jK 9m  -  nP+qR3s - tU5v W7 = ile erişebilirsiniz.`]],
      ["sözlerin içine boşluk girmiş", [`UY AP Bilişim Sistemindeki bu dokü mana http://vatandas. uyap.gov.tr adresinden ${KOD} ile eriş ebilirsiniz .`]],
      ["cümle dört satıra dağılmış", ["UYAP Bilişim Sistemindeki", "bu dokümana http://vatandas.uyap.gov.tr", "adresinden", `${KOD} ile`, "erişebilirsiniz."]],
      ["cümlenin sonu yok", [`${BAS} ${KOD}`]],
      ["kod başka biçimde", [`${BAS} 1234567890 ile erişebilirsiniz.`]],
      ["kod cümleden ayrı düşmüş", ["UYAP Bilişim Sistemindeki bu dokümana erişebilirsiniz.", KOD]],
      ["yalnız kod var", [KOD]],
    ])("%s", async (_ad, satirlar) => {
      const metin = await metni([...BASLIK, "Dosya UYAP", ...satirlar, "Kararın sonraki cümlesi."]);
      expect(metin).toBe([...BASLIK, "Dosya UYAP", "Kararın sonraki cümlesi."].join("\n"));
    });

    test("kararın kendi cümlesi kod satırına bitişikse de durur", async () => {
      const cumle = "UYAP kaydındaki bu dokümana itiraz yok.";
      expect(await metni([...BASLIK, cumle, SATIR, cumle, KOD, cumle])).toBe([...BASLIK, cumle, cumle, cumle].join("\n"));
      const kisa = "UYAP kaydı bu doküman."; // ardından kısa kodlu satır: iki cümle birlikte de uzunluk sınırına sığar
      expect(await metni([...BASLIK, kisa, `${BAS} 1234567890 ile erişebilirsiniz.`, cumle])).toBe([...BASLIK, kisa, cumle].join("\n"));
    });

    test("satırın ortasındaki cümle, yanındaki sözleri ve satırları birbirine yapıştırmaz", async () => {
      expect(await metni([...BASLIK, `Önceki söz ${SATIR} sonraki söz`])).toMatch(/\nÖnceki söz\s+sonraki söz$/);
      expect(await metni([...BASLIK, `Önceki söz.${SATIR}Sonraki söz`])).toMatch(/\nÖnceki söz\. Sonraki söz$/);
      expect(await metni([...BASLIK, `Önceki satır. ${SATIR}`, "Sonraki satır."])).toMatch(/\nÖnceki satır\. *\nSonraki satır\.$/);
    });

    // Kodun verildiği adres metinde kaldıysa kod da kalmış sayılır; harf boyuna bakılmaz.
    test.each<[string, string[]]>([
      ["kodun yarısı", [`${BAS} aB3dE5f - gH/jK9m`]],
      ["büyük harfli cümle, eşittirsiz kod", [`UYAP BİLİŞİM SİSTEMİNDEKİ BU DOKÜMANA HTTP://VATANDAS.UYAP.GOV.TR ADRESİNDEN ${KOD.replace("=", "")} İLE ERİŞEBİLİRSİNİZ.`]],
      ["başka sözle, eşittirsiz kod", [`Bu belge vatandas.uyap.gov.tr adresinde ${KOD.replace("=", "")} kodu ile sorgulanabilir.`]],
    ])("cümlesi ya da kodu tanınmadıysa metin verilmez: %s", async (_ad, satirlar) => {
      await expect(getir(pdf([...BASLIK, ...satirlar, "Kararın sonraki cümlesi."]))).rejects.toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "erisim_kodu_ayrilamadi" });
    });

    test("tireyle ve eşittirle yazılmış karar sözü kod sanılmaz", async () => {
      const satir = "davacı - idare - mahkeme - toplam = 500 TL";
      expect(await metni([...BASLIK, satir])).toContain(satir);
    });
  });
});
