// HCCH uyarlayıcısı (`src/kaynak/adaptorler/hcch.ts`, Tur 18). Ağ sahtedir; devlet satırları uydurmadır, sayfanın biçimi kaydedilen tablonunkidir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { CagriIstegi } from "../../../src/bekci";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { hcchAdaptoru, laheyTarihi, turkiyeDurumu, type TarafSatiri } from "../../../src/kaynak/adaptorler/hcch";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { htmlMetne } from "../../../src/kaynak/html";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import { AramaSonucu, Belge, type ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { html, istemciYap, sahteAg } from "../yardimci";

// Hücre okumaları sayılır; işlev gerçeğidir.
vi.mock(import("../../../src/kaynak/html"), async (asil) => {
  const html = await asil();
  return { ...html, htmlMetne: vi.fn(html.htmlMetne) };
});

beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 12), toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

/** Devlet, imza, onay, tür, yürürlük, uzatma, makam, çekince: sayfadaki sütunlar. */
type Hucreler = [string, string, string, string, string, string, string, string];
const satir = (devlet: string, h: Partial<Record<"imza" | "onay" | "tur" | "yururluk" | "cekince", string>> = {}): Hucreler => [
  devlet, h.imza ?? "", h.onay ?? "", h.tur ?? "", h.yururluk ?? "", "", '<a href="/en/instruments/conventions/status-table/authority/?sid=1&amp;cid=24">1</a>', h.cekince ?? '<span class="alleenprinten"></span>',
];
const TR = satir("Türkiye", { imza: "21-I-1998", onay: "31-V-2000", tur: "R", yururluk: "1-VIII-2000" });
const BASLIKLAR = ["Contracting Party", "S <sup><a>1</a></sup>", "R/A/S<sup><a>2</a></sup>", "Type<sup><a>3</a></sup>", "EIF<sup><a>4</a></sup>", "EXT<sup><a>5</a></sup>", "Auth<sup><a>6</a></sup>", "Res/D/N/DC<sup><a>7</a></sup>"];
/** 2005'ten sonraki sözleşmelerin (cid 98, 131, 137) başlığı: birlik de taraf olabildiği için ilk sütun yıldızlı, onay sütunu `Ap`li. */
const YENI_BASLIKLAR = BASLIKLAR.map((b, i) => (i === 0 ? "Contracting Party*" : i === 2 ? "R/A/Ap/Su<sup><a>2</a></sup>" : b));
const dolgu = (n: number): Hucreler[] => Array.from({ length: n }, (_, i) => satir(`Ornekistan ${i + 1}`, { onay: "4-VI-2002", tur: "A", yururluk: "1-IX-2002" }));
function sayfa(satirlar: Hucreler[], { no = "28", baslikNo = no, basliklar = BASLIKLAR }: { no?: string; baslikNo?: string; basliklar?: string[] } = {}): string {
  const hucre = (h: string): string => `<td class="datum">\n\t\t\t${h}\n\t\t\t</td>`;
  return `<html><head><title>HCCH | #${no} - Status table</title></head><body><h1>Status table</h1><h2>${baslikNo}: Convention on Sample Matters</h2>
<p>Entry into force:\n 1-XII-1983</p><p>Last update:\n\t17-IX-2026\n</p><table class="table"><thead><tr>${basliklar.map((b) => `<th nowrap>${b}</th>`).join("")}</tr></thead>
<tbody>${satirlar.map((s) => `<tr>${s.map(hucre).join("")}</tr>`).join("\n")}</tbody></table><p>1) S = Signature</p></body></html>`;
}
const tablo = (...satirlar: Hucreler[]): Response => html(sayfa([...dolgu(25), ...satirlar]));

const ara = async (yanit: Parameters<typeof istemciYap>[1], govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("hcch", yanit);
  const sonuc = AramaSonucu.parse(await hcchAdaptoru.islemler["ara"]!(istemci, govde));
  return { ...sonuc, ogeler: sonuc.ogeler as ResmiVeri[], ag };
};
const getir = async (yanit: Parameters<typeof istemciYap>[1], kimlik = "hcch:24") => {
  const { istemci, ag } = istemciYap("hcch", yanit);
  const belge = Belge.parse(await hcchAdaptoru.islemler["getir"]!(istemci, { kimlik }));
  return { ...belge, kunye: belge.kunye as ResmiVeri, ag };
};
const hatasi = async (yanit: Parameters<typeof istemciYap>[1], islem: "ara" | "getir", govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("hcch", yanit);
  const hata = await hcchAdaptoru.islemler[islem]!(istemci, govde).then(
    () => null,
    (e: unknown) => e,
  );
  expect(hata).toBeInstanceOf(AdaptorHatasi);
  const { sebep, ayrinti } = hata as AdaptorHatasi;
  return { sebep, ayrinti, istek: ag.cagri };
};
const turkiyesi = async (...satirlar: Hucreler[]): Promise<string> => String((await getir(tablo(...satirlar))).kunye.bilgi["turkiye"]);

describe("lahey_tarihi", () => {
  test.each([
    ["26-VIII-1955", "1955-08-26"],
    ["4-VI-2002", "2002-06-04"],
    [" 1-XII-1983 ", "1983-12-01"],
    ["29-II-2000", "2000-02-29"],
  ])("%j → %s", (s, gun) => expect(laheyTarihi(s)).toBe(gun));

  test.each(["31-II-2000", "4-XIII-2002", "", "4-IIII-2002", "4-VI-02", "4-6-2002", "4-VI-2002 x", "0-I-2000"])("%j tarih değildir", (s) => expect(laheyTarihi(s)).toBeNull());
});

describe("Türkiye'nin durumu", () => {
  test("yürürlükte", async () => {
    const { kunye, metin, uyarilar, ag } = await getir(tablo(TR));
    expect(kunye.bilgi).toMatchObject({ turkiye: "taraf; 2000-08-01 tarihinden beri yürürlükte", turkiye_imza: "1998-01-21", turkiye_onay: "2000-05-31 (R: onay)", turkiye_yururluk: "2000-08-01" });
    expect(metin).toContain("Türkiye: taraf; 2000-08-01 tarihinden beri yürürlükte");
    expect(uyarilar).toEqual([]);
    expect(ag.istekler.map((i) => i.url)).toEqual(["https://www.hcch.net/en/instruments/conventions/status-table/?cid=24"]);
  });

  test("imza_taraf_olmak_degildir", async () => {
    expect(await turkiyesi(satir("Türkiye", { imza: "7-IV-2020" }))).toBe("2020-04-07 tarihinde imzalandı, yürürlükte değil");
    expect(await turkiyesi(satir("Türkiye", { imza: "7-IV-2020", onay: "1-X-2026", tur: "R" }))).toBe("onaylandı ya da katılındı (2026-10-01), yürürlük tarihi yazmıyor: yürürlükte sayılmaz");
    expect(await turkiyesi(satir("Türkiye", { onay: "1-X-2026", tur: "A", yururluk: "1-I-2027" }))).toBe("henüz yürürlükte değil; 2027-01-01 tarihinde yürürlüğe girecek");
    expect(await turkiyesi(satir("Türkiye", { yururluk: "25-XII-2026" }))).toContain("2026-12-25 tarihinden beri yürürlükte");
  });

  test("tarihi yazmayan ya da okunamayan satır yorumlanmaz", async () => {
    expect(await turkiyesi(satir("Türkiye"))).toBe("satırı var ama tarih yazmıyor: durumunu resmî sayfadan doğrulayın");
    const s = await getir(tablo(satir("Türkiye", { imza: "21-I-1998", yururluk: "soon" })));
    expect(s.kunye.bilgi["turkiye"]).toBe("tarihi okunamadı (soon): durumunu resmî sayfadan doğrulayın");
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(s.metin).toContain("Türkiye | 1998-01-21 | – | – | soon | –");
  });

  test("çekilmiş devlet taraf sayılmaz", async () => {
    for (const tur of ["Den", "R, Den", "A*<br>Den", "DEN", "Den*"]) expect(await turkiyesi(satir("Türkiye", { onay: "4-VI-2002", tur, yururluk: "1-IX-2002" })), tur).toBe("çekilme (denunciation) yazıyor: durumunu resmî sayfadan doğrulayın");
  });

  test("lejantta olmayan tür yorumlanmaz", async () => {
    for (const tur of ["D", "?", "X"]) expect(await turkiyesi(satir("Türkiye", { onay: "4-VI-2002", tur, yururluk: "1-IX-2002" })), tur).toBe(`türü tanınmadı (${tur}): durumunu resmî sayfadan doğrulayın`);
    for (const tur of ["", "R", "A", "A*", "A**", "Su", "C"]) expect(await turkiyesi(satir("Türkiye", { onay: "4-VI-2002", tur, yururluk: "1-IX-2002" })), tur).toBe("taraf; 2002-09-01 tarihinden beri yürürlükte");
  });

  test("ortasından kesilmiş tablodan «Türkiye yok» çıkmaz", async () => {
    const kesik = html(sayfa(dolgu(60)));
    for (const islem of ["ara", "getir"] as const) expect(await hatasi(kesik.clone(), islem, { kimlik: "hcch:24" })).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "tablo_kesik" });
    expect((await getir(html(sayfa([...dolgu(25), TR])))).uyarilar).toEqual([]); // Türkiye'nin satırı okunduysa sonrası aranmaz
  });

  test("satiri_olmayan_ulke", async () => {
    const YOK = "Türkiye bu tabloda yok: taraf ya da imzacı görünmüyor";
    const { kunye, metin } = await getir(tablo(satir("Turkmenistan", { onay: "4-VI-2002", tur: "A", yururluk: "1-IX-2002" }), satir("Uruguay", { imza: "4-VI-2002" })));
    expect(kunye.bilgi["turkiye"]).toBe(YOK);
    expect(kunye.bilgi).not.toHaveProperty("turkiye_yururluk");
    expect(metin).toContain(YOK);
  });

  test("ulke_adinin_yazilisi", async () => {
    for (const ad of ["Türkiye", "Turkey", "T&uuml;rkiye", "TÜRKİYE", "Turkiye", "Republic of Türkiye", "The Republic of Türkiye", "Türkiye (Republic of)", "<a href='/x'>Türkiye</a>", "Tu\u0308rkiye"]) expect(await turkiyesi([ad, ...TR.slice(1)] as Hucreler), ad).toContain("2000-08-01 tarihinden beri yürürlükte");
  });

  test("cekince_soylenir", async () => {
    const olan = (cekince: string) => turkiyesi(satir("Türkiye", { yururluk: "1-VIII-2000", cekince }));
    for (const c of ["<a href='/x'>D,Res</a>", "Res", "D, N", "3"]) expect(await olan(c), c).toContain("; çekince ya da beyan var; metni resmî sayfada");
    for (const c of ["D,Res 6,24,26", "D,N 26", "Res 26, 42"]) expect(await olan(c), c).toContain("; çekince ya da beyan var;"); // sayfadaki yazım: tür ve madde
    for (const c of ["N", "DC", "N, DC", "N 26", "N,DC 26,39"]) expect(await olan(c), c).toMatch(/yürürlükte; bildirim var; metni resmî sayfada$/);
    expect(await olan("")).toMatch(/yürürlükte$/);
  });

  test("iki satırı varsa ikisi de söylenir", async () => {
    expect(await turkiyesi(TR, satir("Türkiye", { imza: "7-IV-2020" }))).toBe("taraf; 2000-08-01 tarihinden beri yürürlükte / 2020-04-07 tarihinde imzalandı, yürürlükte değil");
  });

  test("durum günün kendisine bakar", () => {
    const s: TarafSatiri = { devlet: "Türkiye", imza: null, onay: null, onay_turu: null, yururluk: "2026-12-25", cekince: null };
    expect(turkiyeDurumu([s], "2026-12-24")).toContain("henüz yürürlükte değil");
    expect(turkiyeDurumu([s], "2026-12-25")).toContain("yürürlükte");
  });
});

describe("tablo", () => {
  test("kisa_tablo_yok_demez", async () => {
    const kayma = { sebep: "ayristirma_kaymasi", istek: 1 };
    expect(await hatasi(html(sayfa(dolgu(19))), "getir", { kimlik: "hcch:24" })).toMatchObject({ ...kayma, ayrinti: "kisa_tablo" });
    expect(await hatasi(html("<title>HCCH | #28 - Status table</title><p>Under maintenance</p>"), "ara", { kimlik: "hcch:24" })).toMatchObject({ ...kayma, ayrinti: "tablo_yok" });
    expect(await hatasi(html(sayfa([...dolgu(25), satir("")])), "getir", { kimlik: "hcch:24" })).toMatchObject({ ...kayma, ayrinti: "devlet_yok" });
  });

  test("onay sütununun iki yazımı da okunur", async () => {
    for (const ad of ["R/A/S 2", "R/A/Su<sup>2</sup>", "R/A/Su"]) {
      const { kunye } = await getir(html(sayfa([...dolgu(25), TR], { basliklar: BASLIKLAR.map((b, i) => (i === 2 ? ad : b)) })));
      expect(kunye.bilgi["turkiye_onay"], ad).toBe("2000-05-31 (R: onay)");
    }
  });

  test("tanınmayan başlıkta hata hangi sütunun bulunamadığını söyler, sayfanın yazısını taşımaz", async () => {
    for (const basliklar of [BASLIKLAR, YENI_BASLIKLAR]) {
      const ayrinti = async (...degisen: number[]) => {
        const h = await hatasi(html(sayfa([...dolgu(25), TR], { basliklar: basliklar.map((b, i) => (degisen.includes(i) ? "Yeni Sütun" : b)) })), "getir", { kimlik: "hcch:24" });
        expect(h).toMatchObject({ sebep: "ayristirma_kaymasi", istek: 1 });
        return h.ayrinti;
      };
      expect(await ayrinti(0)).toBe("sutun_yok: devlet");
      expect(await ayrinti(1)).toBe("sutun_yok: imza");
      expect(await ayrinti(2)).toBe("sutun_yok: onay");
      expect(await ayrinti(3)).toBe("sutun_yok: tur");
      expect(await ayrinti(4)).toBe("sutun_yok: yururluk");
      expect(await ayrinti(7)).toBe("sutun_yok: cekince");
      expect(await ayrinti(0, 2)).toBe("sutun_yok: devlet, onay");
      expect(await ayrinti(0, 1, 2, 3, 4, 7)).toBe("tablo_yok"); // hiçbiri yoksa taraf tablosu değildir
    }
    // Başlığı tanınan ama satırı kaymış ya da yarım kalmış tabloda sütun suçlanmaz.
    for (const bozuk of [sayfa([...dolgu(25), TR.slice(1) as unknown as Hucreler]), sayfa([...dolgu(25), TR]).split("</tbody>")[0]!]) expect(await hatasi(html(bozuk), "getir", { kimlik: "hcch:24" })).toMatchObject({ ayrinti: "tablo_yok" });
  });

  test("tanınmayan başlıkta da her hücre en çok bir kez okunur", async () => {
    const basliklar = BASLIKLAR.map((b, i) => (i === 3 ? "Yeni Sütun" : b));
    vi.mocked(htmlMetne).mockClear();
    expect((await hatasi(html(sayfa([...dolgu(25), TR], { basliklar })), "getir", { kimlik: "hcch:24" })).ayrinti).toBe("sutun_yok: tur");
    expect(vi.mocked(htmlMetne).mock.calls.length).toBeLessThanOrEqual(27 * BASLIKLAR.length);
  });

  describe("birliğin de taraf olduğu sözleşmeler", () => {
    const BIRLIK = "European Union";
    const TARAFLAR: Record<"Ap" | "A", Hucreler[]> = {
      Ap: [satir(BIRLIK, { imza: "6-IV-2011", onay: "9-IV-2014", tur: "Ap<sup>EU</sup>", yururluk: "1-VIII-2014", cekince: "D,Res,DC Arts 2, 3" }), satir("Ortakya", { tur: "Ap<sup>EU</sup>*", yururluk: "1-VIII-2014", cekince: "D" })],
      A: [satir(BIRLIK, { onay: "29-VIII-2022", tur: "A<sup>EU</sup>", yururluk: "1-IX-2023" }), satir("Ortakya", { onay: "29-VIII-2022", tur: "A<sup>EU</sup>*", yururluk: "1-IX-2023" })],
    };
    const yeni = (no: string, ...satirlar: Hucreler[]): Response => html(sayfa([...dolgu(20), ...satirlar], { no, basliklar: YENI_BASLIKLAR }));
    const UKRAYNA = satir("Ukraine", { imza: "4-VI-2002" });

    test.each([
      ["hcch:98", "37", "Ap"],
      ["hcch:131", "38", "Ap"],
      ["hcch:137", "41", "A"],
    ] as const)("%s: birlik ve üye devlet satırıyla okunur; Türkiye varsa söylenir, yoksa «yok» denir", async (kimlik, no, tur) => {
      const olan = await getir(yeni(no, ...TARAFLAR[tur], TR, UKRAYNA), kimlik);
      expect(olan.uyarilar).toEqual([]);
      expect(olan.kunye).toMatchObject({ kimlik, bilgi: { sozlesme_no: no, turkiye: "taraf; 2000-08-01 tarihinden beri yürürlükte", turkiye_onay: "2000-05-31 (R: onay)" } });
      expect(olan.metin).toContain("Taraf tablosu (24 satır");
      for (const s of tur === "Ap"
        ? ["European Union | 2011-04-06 | 2014-04-09 | ApEU | 2014-08-01 | D,Res,DC Arts 2, 3", "Ortakya | – | – | ApEU* | 2014-08-01 | D"]
        : ["European Union | – | 2022-08-29 | AEU | 2023-09-01 | –", "Ortakya | – | 2022-08-29 | AEU* | 2023-09-01 | –"]) expect(olan.metin).toContain(`\n${s}\n`);

      const olmayan = await getir(yeni(no, ...TARAFLAR[tur], UKRAYNA), kimlik);
      expect(olmayan.kunye.bilgi["turkiye"]).toBe("Türkiye bu tabloda yok: taraf ya da imzacı görünmüyor");
      expect(await hatasi(yeni(no, ...TARAFLAR[tur]), "getir", { kimlik })).toMatchObject({ ayrinti: "tablo_kesik" });
      expect(await hatasi(yeni("28", ...TARAFLAR[tur], UKRAYNA), "getir", { kimlik })).toMatchObject({ ayrinti: "kimlik_uyusmazligi" });
    });

    test("uygun bulma türleri yalnız geçtikleri tabloda açıklanır", async () => {
      const turSatiri = async (yanit: Response) => (await getir(yanit, "hcch:98")).metin.split("\n").find((s) => s.startsWith("Tür: "))!;
      const ortak = await turSatiri(yeni("37", ...TARAFLAR.A, UKRAYNA));
      expect(ortak).toBe(
        "Tür: R: onay; A: katılım; A*: kabul gerektiren katılım; A**: itiraz edilen katılım; AEU: Avrupa Birliği'nin katılımı; AEU*: Avrupa Birliği'nin katılımıyla bağlanan devlet; C: devam; Su: halefiyet; Den: çekilme",
      );
      expect(await turSatiri(yeni("37", ...TARAFLAR.Ap, UKRAYNA))).toBe(`${ortak}; ApEU: Avrupa Birliği'nin uygun bulması; ApEU*: Avrupa Birliği'nin uygun bulmasıyla bağlanan devlet`);
    });

    test("lejantta tek başına olmayan `Ap` yorumlanmaz", async () => {
      const { kunye } = await getir(yeni("37", satir("Türkiye", { onay: "4-VI-2002", tur: "Ap", yururluk: "1-IX-2002" })), "hcch:98");
      expect(kunye.bilgi["turkiye"]).toBe("türü tanınmadı (Ap): durumunu resmî sayfadan doğrulayın");
    });
  });

  test("sozlesme_numarasi_denetlenir", async () => {
    const uyusmaz = { sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi", istek: 1 };
    for (const nolar of [{ no: "29" }, { no: "28", baslikNo: "29" }, { no: "29", baslikNo: "28" }]) expect(await hatasi(html(sayfa([...dolgu(25), TR], nolar)), "getir", { kimlik: "hcch:24" }), JSON.stringify(nolar)).toEqual(uyusmaz);
    expect(await hatasi(html(sayfa(dolgu(25)).replace(/<title>.*?<\/title>|<h2>.*?<\/h2>/g, "")), "getir", { kimlik: "hcch:24" })).toMatchObject({ sebep: "ayristirma_kaymasi", ayrinti: "sozlesme_no_yok" });
    expect((await getir(html(sayfa([...dolgu(25), TR], { no: "12" })), "hcch:41")).kunye.kimlik).toBe("hcch:41");
  });

  test("bütün taraflar metindedir; türün kısaltması açıklanır", async () => {
    const { metin, kunye, mime, ham_b64 } = await getir(
      tablo(TR, satir("Ornekya", { onay: "4-VI-2002", tur: "A<a href='/x'>*</a>", yururluk: "1-IX-2002", cekince: "D, Res" }), satir("Birlik Devleti", { onay: "4-VI-2002", tur: "A<sup>EU</sup>*", yururluk: "1-IX-2002" })),
    );
    expect(metin).toContain("Taraf tablosu (28 satır");
    expect(metin).toContain("Devlet | İmza | Onay ya da katılım | Tür | Yürürlük | Çekince, beyan, bildirim");
    expect(metin).toContain("Ornekya | – | 2002-06-04 | A* | 2002-09-01 | D, Res");
    expect(metin).toContain("Birlik Devleti | – | 2002-06-04 | AEU* | 2002-09-01 | –");
    expect(metin).toContain("A*: kabul gerektiren katılım");
    expect(metin.match(/^Ornekistan /gm)).toHaveLength(25);
    expect(kunye).toMatchObject({
      kimlik: "hcch:24",
      kurum: "Lahey Devletler Özel Hukuku Konferansı (HCCH)",
      veri_turu: "uluslararasi_belge",
      tarih: "1980-10-25",
      baslik: "28 sayılı Lahey Sözleşmesi (1980): Uluslararası Çocuk Kaçırmanın Hukuki Yönlerine Dair Sözleşme",
      metin_durumu: "acilabilir",
      resmi_link: "https://www.hcch.net/en/instruments/conventions/status-table/?cid=24",
    });
    expect(kunye.bilgi).toMatchObject({ sozlesme_no: "28", ingilizce_ad: "Convention on Sample Matters", sozlesme_yururluk: "1983-12-01", tablo_guncelleme: "2026-09-17" });
    expect(kunye.bilgi["ikili_yururluk"]).toContain("Türkiye ile onun arasında yürürlükte olduğunu tek başına göstermez");
    expect([mime, ham_b64]).toEqual(["text/html", null]);
  });

  test("ara {kimlik} aynı künyeyi verir", async () => {
    const s = await ara(tablo(TR), { kimlik: "hcch:24" });
    expect(s).toMatchObject({ toplam: 1, uyarilar: [] });
    expect(s.ogeler).toEqual([(await getir(tablo(TR))).kunye]);
  });

  test("kanarya kaydı: beklenen alanlar kayıttan türeyenle aynı", async () => {
    const { islem, govde, beklenen_en_az } = manifestler.kaynaklar.hcch.kanarya;
    const s = await ara(tablo(TR), govde);
    expect([islem, s.toplam >= beklenen_en_az, s.ag.cagri]).toEqual(["ara", true, 1]);
    expect(kanaryaBeklenenAlanlar("hcch", govde)).toEqual(turetilenAlanlar(s));
  });
});

describe("konu_aramasi", () => {
  test.each([
    ["apostil", [41]],
    ["Apostille", [41]],
    ["tebligat", [17]],
    ["yurt dışına tebligat", [17]],
    ["çocuk kaçırma", [24]],
    ["Türkiye çocuk kaçırma sözleşmesine taraf mı", [24]],
    ["child abduction", [24]],
    ["1980 Lahey Sözleşmesi", [24]],
    ["istinabe", [82]],
    ["evlat edinme", [69]],
    ["velayet", [70]],
    ["nafaka", [131]],
    ["tenfiz", [70, 137]],
    ["yetki şartı", [98]],
  ])("%j → %j, istek atılmaz", async (metin, cidler) => {
    const s = await ara(tablo(), { metin });
    expect(s.ogeler.map((o) => o.kimlik).sort()).toEqual(cidler.map((c) => `hcch:${c}`).sort());
    expect(s.toplam).toBe(cidler.length);
    expect(s.ag.cagri).toBe(0);
  });

  test("sorgusuz: dokuz sözleşme; durum okunmadığını söyler", async () => {
    const s = await ara(tablo(), {});
    expect([s.toplam, s.ogeler.length, s.ag.cagri]).toEqual([9, 9, 0]);
    for (const o of s.ogeler) expect(o).toMatchObject({ metin_durumu: "acilabilir", bilgi: { turkiye: "tablo okunmadı: kimlik ile açın" } });
  });

  test("dokuzun dışındaki konu boş döner; ikinci sayfa yoktur", async () => {
    expect(await ara(tablo(), { metin: "deniz ticareti" })).toMatchObject({ ogeler: [], toplam: 0 });
    expect(await hatasi(tablo(), "ara", { metin: "apostil", sayfa: 2 })).toEqual({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde", istek: 0 });
  });

  test("bağlı olmayan sözleşme ve bozuk kimlik için istek atılmaz", async () => {
    for (const islem of ["ara", "getir"] as const) {
      expect(await hatasi(tablo(), islem, { kimlik: "hcch:29" })).toEqual({ sebep: "http_404", ayrinti: "bagli_olmayan_sozlesme", istek: 0 });
      for (const kimlik of ["hcch:024", "hcch:24&x=1", "24", "cellar:24", 24, null]) expect(await hatasi(tablo(), islem, { kimlik }), String(kimlik)).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_kimlik", istek: 0 });
    }
  });
});

describe("resmi_veri ile", () => {
  async function sor(yanit: Parameters<typeof sahteAg>[0], girdi: Record<string, unknown>) {
    const m = structuredClone(manifestler) as Manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["hcch"]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg(yanit);
    const cagir = async (i: CagriIstegi) =>
      (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
    const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
    const baglam = { env: { KUNYE_KV: kv, HAM: {} }, manifestler: m, bekci: () => ({ cagir, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }), arsiv: null } as unknown as AracBaglami;
    const r = await resmiVeri({ kaynak: "hcch", ...girdi }, baglam);
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    const zarf = Zarf.parse(r.structuredContent);
    return { zarf, notlar: zarf.sorgu_yorumu.notlar.join("\n"), istek: ag.cagri };
  }
  const ATIF = "Atıf: Kaynak: HCCH";

  test("kimlikle tablo açılır, kaynak anılır", async () => {
    const { zarf, notlar, istek } = await sor(tablo(TR), { kimlik: "24" });
    expect(zarf).toMatchObject({ durum: "sonuc_var", toplam: 1, belgeler: [{ kunye: { kimlik: "hcch:24", bilgi: { turkiye: "taraf; 2000-08-01 tarihinden beri yürürlükte" } } }] });
    expect(JSON.stringify(zarf.belgeler)).toContain("Ornekistan 25 | –");
    expect(istek).toBe(1);
    for (const n of [ATIF, "ticari amaçla çoğaltılamaz", "Onayını Resmî Gazete'den doğrulayın."]) expect(notlar).toContain(n);
  });

  test("tabloda devlet aranır", async () => {
    const { zarf } = await sor(tablo(TR), { kimlik: "24", sorgu: "Ornekistan 7" });
    expect(JSON.stringify(zarf.belgeler)).toContain("Ornekistan 7 | – | 2002-06-04 | A | 2002-09-01");
  });

  test("dokuzun dışındaki konu ve bağlı olmayan kimlik bağlı sözleşmeleri söyler", async () => {
    const bos = await sor(tablo(), { sorgu: "deniz ticareti" });
    expect(bos.zarf.uyari).toContain("sorgu_dar_olabilir");
    const yok = await sor(tablo(), { kimlik: "29" });
    expect(yok.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    for (const { notlar, istek } of [bos, yok]) {
      expect(notlar).toContain("Bağlı sözleşmeler (ayraçtaki sayı kimliktir): apostil (41)");
      expect(notlar).toContain(ATIF);
      expect(istek).toBe(0);
    }
  });

  test("bozuk tablo «taraf değil» demez", async () => {
    const { zarf, notlar } = await sor(html(sayfa(dolgu(5))), { kimlik: "24" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
    expect(notlar).not.toMatch(/Türkiye bu tabloda yok/);
  });
});
