// Üç kurumun kayıtlı uyarlayıcısı (`adaptorler/{reklam,rekabet,spk}.ts`) uçtan uca: gerçek manifest, sahte istemci. Sayfalar ve belgeler sentetiktir; adlar uydurmadır.
// Ortak davranış `liste-belge.test.ts`te, belgelerin kuralları `../reklam-bulteni.test.ts` ve `../rekabet-karari.test.ts`tedir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { bultenBolumleri } from "../../../src/kaynak/bulten";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Belge, KurumBelgesi, Kunye } from "../../../src/tipler";
import { docxYap } from "../../yardimci/docx-yap";
import { pdfKur } from "../pdf-kur";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import "../../yardimci/reklam-metni";
import "../../yardimci/spk-metni";
import { bayt, html, istemciYap } from "../yardimci";

type Kurum = "reklam" | "rekabet" | "spk";
const D = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "kurullar");
const sayfa = (kurum: Kurum): string => readFileSync(join(D, `${kurum}-liste.html`), "utf8");
const SAYFA: Record<Kurum, string> = { reklam: sayfa("reklam"), rekabet: sayfa("rekabet"), spk: sayfa("spk") };

function cagir(kurum: Kurum, islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown>) {
  expect(govdeGecerliMi(kurum, islem, govde), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag, gunluk } = istemciYap(kurum, yanit);
  return { sonuc: adaptorBul(kurum)!.islemler[islem]!(istemci, govde), ag, gunluk };
}
const ara = <K extends Kurum>(kurum: K, sayfa: string, govde: Record<string, unknown> = {}) =>
  cagir(kurum, "ara", html(sayfa), govde).sonuc as Promise<Omit<AramaSonucu, "ogeler"> & { ogeler: (K extends "rekabet" ? Kunye : KurumBelgesi)[] }>;
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("reklam", () => {
  const karar = (no: number, taraf: string | null, gerekce: string): string[] => [
    `${no})`,
    `Dosya No: 2026/${1000 + no}`,
    ...(taraf === null ? [] : [`Şikayet Edilen: ${taraf}`]),
    "Şikayet Edilen Reklam: Örnek tanıtımlar",
    "Tespitler: Denemead Uydurmacık'ın paylaşımı.",
    `Değerlendirme/Karar: ${gerekce} Reklamların durdurulmasına karar verilmiştir.`,
  ];
  const bulten = (sayi: string | null, ...kararlar: string[][]): Response =>
    bayt(docxYap(["Reklam Kurulu Başkanlığı", "BASIN BÜLTENİ", "Toplantı Tarihi : 12.08.2025", ...(sayi === null ? [] : [`Toplantı Sayısı : ${sayi}`]), ...kararlar.flat()]));
  /** Listeden seçilen bültenin adresiyle, zincirin yaptığı gibi. */
  const getir = async (sayi: string, belge: Response) => {
    const kunye = (await ara("reklam", SAYFA.reklam)).ogeler.find((o) => o.sayi === sayi)!;
    return { kunye, ...cagir("reklam", "getir", belge, { adres: kunye.resmi_link, sayi }) };
  };
  const VERILMEDI = "metni verilmedi, bültene bakın";

  test("ham_ad_adaptorden_cikmaz: listeden bültene; karardan yalnız süzülmüş gerekçe, verilmeyen karar bültende yazar", async () => {
    const { kunye, sonuc, ag, gunluk } = await getir(
      "336",
      bulten(
        "336",
        karar(1, "Örnek Gıda A.Ş.", "Ürünün, Örnekad Uydurmasoy isimli kişi ile @uydurmahesap hesabında tanıtıldığı tespit edilmiştir."),
        karar(2, "Denemead UYDURMACIK", "Denemead Uydurmacık'ın paylaşımı ve instagram.com/denemeaduydurmacik adresi; T.C. 10000000146, ornek@ornek.test."),
        karar(3, null, "Etiketsizad Uydurmaoğlu tarafından yapılan paylaşım."),
        karar(4, "Aralıkad UYDURMAKİŞİ", "Görselde U Y D U R M A K İ Ş İ yazmaktadır."),
      ),
    );
    expect(kunye).toMatchObject({ kimlik: "reklam:336", metin_durumu: "acilabilir" });
    const b = (await sonuc) as Belge;
    expect(ag.istekler.map((i) => i.url)).toEqual([kunye.resmi_link]);
    expect([b.kunye, b.ham_b64]).toEqual([null, null]);
    const bolumler = bultenBolumleri(b.metin);
    expect(bolumler.map((x) => x.baslik)).toEqual(["2026/1001", "2026/1002", "2026/1003", "2026/1004"]);
    expect(bolumler.map((x) => x.govde === VERILMEDI)).toEqual([false, false, true, false]);
    expect(bolumler[0]!.govde).toBe("[…] isimli kişi ile […] hesabında tanıtıldığı tespit edilmiştir. Reklamların durdurulmasına karar verilmiştir.");
    expect(JSON.stringify([b, gunluk])).not.toMatch(/uydurma|u y d u r m a|örnekad|denemead|etiketsizad|aralıkad|10000000146|ornek@/i);
  });

  test("başka toplantının bülteni verilmez; numarası okunamayan bülten ilk bölümünde uyarıyla verilir", async () => {
    const tek = karar(1, "Örnek Gıda A.Ş.", "Ürün tanıtılmıştır.");
    expect(await hata((await getir("336", bulten("373", tek))).sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    const bolumler = bultenBolumleri(((await (await getir("336", bulten(null, tek))).sonuc) as Belge).metin);
    expect(bolumler.map((b) => b.baslik)).toEqual(["Bülten numarası doğrulanmadı", "2026/1001"]);
    expect(bolumler[0]!.govde).toBe("Bu bültenin toplantı numarası metinde okunamadı; istenen numarayla (336) eşleştiği doğrulanmadı, resmî belgeden denetleyin.");
    expect(bultenBolumleri(((await (await getir("336", bulten("336", tek))).sonuc) as Belge).metin)).toHaveLength(1);
  });

  test("kararlara bölünemeyen bültenin metni verilmez", async () => {
    const { sonuc, gunluk } = await getir("336", bulten("336", ["Örnekad Uydurmasoy hakkında karar"]));
    expect(await hata(sonuc)).toEqual(["ayristirma_kaymasi", "karar_siniri_yok"]);
    expect(JSON.stringify(gunluk)).not.toMatch(/uydurma/i);
  });
});

describe("rekabet", () => {
  const ADRES = "https://www.rekabet.gov.tr/Karar?kararId=11111111-2222-3333-4444-555555555501";
  const SAYI = "26-32/939-397";
  const KARAR = ["REKABET KURULU KARARI", `Karar Sayısı : ${SAYI}`, "Karar Tarihi : 03.10.2026", "Başkan : Örnek ÜYE", "Başvuran: T.C. 10000000146, ornek@ornek.test", SAYI, "2/2", "J. SONUÇ"];

  test("liste: karar künyeleri ve sayfanın yazdığı toplam", async () => {
    const s = await ara("rekabet", SAYFA.rekabet.replace("</body>", "<div>Toplam : 10585</div></body>"));
    expect(s.ogeler.map((o) => [o.tip, o.kimlik, o.tr_uri])).toEqual([
      ["karar", "rekabet:26-32-939-397", "tr://kurul/rekabet/26-32-939-397"],
      ["karar", "rekabet:26-31-900-380", "tr://kurul/rekabet/26-31-900-380"],
    ]);
    expect(s.ogeler[1]).toMatchObject({ daire: "Muafiyet: Örnek Dağıtım Ltd. Şti. muafiyet başvurusu", karar_no: "26-31/900-380", karar_tarihi: "2026-09-24" });
    expect([s.toplam, s.uyarilar]).toEqual([10_585, []]);
  });

  test("numarası okunamayan karar listede kalır", async () => {
    const s = await ara("rekabet", SAYFA.rekabet.replace(`<td>${SAYI}</td>`, "<td>26-32/939</td>"));
    expect(s.ogeler.map((o) => o.kimlik)).toEqual(["rekabet:k11111111-2222-3333-4444-555555555501", "rekabet:26-31-900-380"]);
  });

  test("boş arama: sayfa «Toplam : 0» yazıyorsa sonuç yoktur; toplam yazmıyorsa kayma olabilir", async () => {
    const bos = { ogeler: [], toplam: 0 };
    expect(await ara("rekabet", "<div>Toplam : 0</div>", { metin: "örnek" })).toEqual({ ...bos, uyarilar: [] });
    expect(await ara("rekabet", "<div>Kayıt yok</div>", { metin: "örnek" })).toEqual({ ...bos, uyarilar: ["ayristirma_kaymasi_olasi"] });
    expect(await hata(ara("rekabet", "<div>Toplam : 7</div>", { metin: "örnek" }))).toEqual(["ayristirma_kaymasi", "liste_bos"]);
  });

  test("kanarya alanları kayıtlı çıktıdan türer", async () => {
    const s = await ara("rekabet", SAYFA.rekabet);
    const alanlar = kanaryaBeklenenAlanlar("rekabet", {});
    expect(alanlar).toEqual(["mahkeme", "daire", "karar_no", "karar_tarihi", "tr_uri"]);
    expect(turetilenAlanlar(s)).toEqual(alanlar);
    expect(kanaryaSonucuNedenli("rekabet", 2, { tamam: true, veri: s }, 0, alanlar).neden).toBeNull();
  });

  test("ham_ad_adaptorden_cikmaz: kararın metni; kimlik no ve e-posta yanıtta yok, üye adı var", async () => {
    const { sonuc, ag, gunluk } = cagir("rekabet", "getir", bayt(docxYap(KARAR)), { adres: ADRES, sayi: SAYI });
    const b = (await sonuc) as Belge;
    expect(b.metin).toBe(["REKABET KURULU KARARI", `Karar Sayısı : ${SAYI}`, "Karar Tarihi : 03.10.2026", "Başkan : Örnek ÜYE", "Başvuran: T.C. [TCKN], [EPOSTA]", "J. SONUÇ"].join("\n"));
    expect([b.kunye, b.ham_b64]).toEqual([null, null]);
    expect(JSON.stringify([b, gunluk])).not.toMatch(/10000000146|ornek@ornek/);
    expect(ag.istekler.map((i) => i.url)).toEqual([ADRES]);
  });

  test("başka kararın belgesi verilmez", async () => {
    const { sonuc } = cagir("rekabet", "getir", bayt(docxYap(KARAR)), { adres: ADRES, sayi: "26-31/900-380" });
    expect(await hata(sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
  });
});

describe("spk", () => {
  const ADRES = "https://spk.gov.tr/data/6b00000000000000000000b1/2026-92.pdf";

  test("metin kapalıyken yalnız künye: listede metnin verilmediği yazar", async () => {
    const s = await ara("spk", SAYFA.spk);
    expect(s.ogeler.map((o) => [o.tip, o.kimlik, o.resmi_link])).toEqual([
      ["kurum_belgesi", "spk:2026-92", ADRES],
      ["kurum_belgesi", "spk:2026-91", "https://spk.gov.tr/data/6b00000000000000000000b2/2026-91.pdf"],
    ]);
    expect(s.ogeler.map((o) => o.metin_durumu)).toEqual(["verilmiyor", "verilmiyor"]);
  });

  test("ham_ad_adaptorden_cikmaz: getir istek atmadan metin_verilmiyor", async () => {
    const { sonuc, ag } = cagir("spk", "getir", bayt(docxYap(["Örnek KİŞİ hakkında işlem yasağı"])), { adres: ADRES, sayi: "2026/92" });
    expect(await hata(sonuc)).toEqual(["ayristirma", "metin_verilmiyor"]);
    expect(ag.cagri).toBe(0);
  });

  test("metin açıldığında süzülmüş bülten döner; numarası başka olan belge verilmez", async () => {
    const satirlar = ["2026/92 22/12/2026", "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER", "1. Örnek KİŞİ hakkında 6362 sayılı Sermaye Piyasası Kanunu’nun 101 inci maddesi uyarınca işlem yasağı uygulanmasına karar verilmiştir."];
    const ayar = listeAyari("spk", manifestler)!;
    const onceki = ayar.metin;
    ayar.metin = "tam";
    try {
      const { sonuc } = cagir("spk", "getir", bayt(docxYap(satirlar)), { adres: ADRES, sayi: "2026/92" });
      const { metin } = (await sonuc) as Belge;
      expect(metin).toMatch(/^## C\.1 · Yaptırımlar: işlem yasağı\n\[…\] hakkında 6362 sayılı Sermaye Piyasası Kanunu’nun 101 inci maddesi uyarınca işlem yasağı/);
      expect(metin).not.toMatch(/Örnek|KİŞİ/);
      expect(await hata(cagir("spk", "getir", bayt(docxYap(satirlar)), { adres: ADRES, sayi: "2026/91" }).sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    } finally {
      ayar.metin = onceki;
    }
  });

  test("yazısı bol sayfadaki büyük resim de sayılır: başlığı resimde kalmış olabilecek tablo verilmez", async () => {
    const satirlar = ["2026/92 22/12/2026", "A. HALKA ARZ VE İHRAÇ BELGESİ", "1. Borçlanma Araçları", "İhraççı", "Örnekad Holding AŞ 1.000.000", "Deneme Holding AŞ 2.000.000", ...Array.from({ length: 12 }, () => "Kurulun kararı ile yatırım kuruluşlarının işlemlerine ilişkin esaslar belirlenmiştir ve ilan edilmiştir.")];
    const yazi = { metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) };
    const ayar = listeAyari("spk", manifestler)!;
    const onceki = ayar.metin;
    ayar.metin = "tam";
    try {
      const oku = async (pdf: Uint8Array): Promise<Belge> => (await cagir("spk", "getir", bayt(pdf), { adres: ADRES, sayi: "2026/92" }).sonuc) as Belge;
      const resimli = await oku(pdfKur([{ ...yazi, resimler: [["Govde", 40, 60, 515, 700]] }], { Govde: { en: 1937, boy: 2600 } }));
      expect(resimli.uyarilar).toContain("govde_resim_olabilir");
      expect(resimli.metin).not.toMatch(/[12]\.000\.000/);
      expect((await oku(pdfKur([yazi]))).metin).toMatch(/1\.000\.000/);
    } finally {
      ayar.metin = onceki;
    }
  });

  test("ayar: izinli başlık yok; payda notu neyin gizlendiğini söyler", () => {
    expect(listeAyari("spk", manifestler)!.izinli_basliklar).toEqual([]);
    expect(manifestler.kaynaklar.spk.payda_notu).toMatch(/kişi ve şirket adları gizlidir, kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez/);
  });
});
